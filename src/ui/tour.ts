// 标题画面和校园取景共用一组地点。只有取景模式把地点与机位记在地址栏里。
import { parseVista, type Viewfinder } from '../game/vistas';
import { hhmm } from '../game/state';

export interface TourControls {
  view: Viewfinder;
  show: (index: number, angle?: number) => void;
}

export const icon = (d: string) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

export const viewButtons = `
  <div class="views" role="group" aria-label="切换校园风景">
    <span aria-live="polite">${icon('M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0ZM14.4 10a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0Z')}<b></b><time></time></span>
    <button class="prev" aria-label="上一处风景" title="上一处风景（←）">${icon('M14.5 5 7.5 12l7 7')}</button>
    <button class="forward" aria-label="下一处风景" title="下一处风景（→）">${icon('M9.5 5 16.5 12l-7 7')}</button>
    <button class="open-tour" title="展开校园取景（V）">${icon('M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5')}看校园</button>
  </div>
  <div class="panorama">
    <button class="back-title" title="返回主菜单（Esc）">${icon('M10 5 3 12l7 7m-7-7h18')}主菜单</button>
    <div class="lens-bar" role="group" aria-label="调整焦距">
      <button class="minus" aria-label="缩小" title="缩小（−）">${icon('M5 12h14')}</button>
      <button class="reset-view" aria-label="复位镜头" title="复位镜头（双击或按 0）">1×</button>
      <button class="plus" aria-label="放大" title="放大（+）">${icon('M5 12h14M12 5v14')}</button>
    </div>
    <div class="angles" role="group" aria-label="切换取景机位"></div>
  </div>`;

export function mountTour(root: HTMLElement, { view, show }: TourControls, click: () => void) {
  const button = (key: string) => root.querySelector<HTMLButtonElement>('.'+key)!;
  const angles = root.querySelector<HTMLElement>('.angles')!;
  let touring = false;
  const zoom = (value = 1) => {
    view.magnify(value);
    button('reset-view').textContent = Number(view.zoom.toFixed(1))+'×';
    button('minus').disabled = view.zoom <= 1;
    button('plus').disabled = view.zoom >= 4;
  };
  const reset = () => { view.reset(); zoom(); };
  function render() {
    root.classList.toggle('touring',touring);
    root.querySelector('.views b')!.textContent = view.place.name;
    root.querySelector('time')!.textContent = hhmm(view.shot.hour);
    if (angles.dataset.place !== view.place.id) {
      angles.dataset.place = view.place.id;
      angles.replaceChildren(...view.place.shots.map((shot,i) => {
        const b = document.createElement('button');
        b.textContent = shot.label;
        b.title = shot.label + '（' + (i+1) + '）';
        b.onclick = () => choose(i);
        return b;
      }));
    }
    for (let i=0;i<angles.children.length;i++) {
      angles.children[i].setAttribute('aria-pressed',String(i === view.angle));
    }
    zoom();
    if (touring || parseVista(location.hash)) {
      history.replaceState(history.state, '', location.pathname + location.search + (touring ? view.hash : ''));
    }
  }
  function choose(angle: number) {
    if (view.place.shots[angle] && view.angle !== angle) {
      show(view.index, angle);
      render();
      click();
    } else reset();
  }
  function change(delta: number) {
    show(view.index + delta, touring ? 0 : undefined);
    render();
    click();
  }
  const toggle = () => {
    touring = !touring;
    reset();
    render();
    button(touring ? 'back-title' : 'open-tour').focus({preventScroll:true});
    click();
  };
  const fromHash = () => {
    const key = parseVista(location.hash);
    touring = !!key;
    if (key && (view.index !== key.index || view.angle !== key.shot)) show(key.index, key.shot);
    reset();
    render();
  };
  button('prev').onclick = () => change(-1);
  button('forward').onclick = () => change(1);
  button('open-tour').onclick = button('back-title').onclick = toggle;
  button('minus').onclick = () => zoom(.8);
  button('plus').onclick = () => zoom(1.25);
  button('reset-view').onclick = reset;

  // 仅在画面上接管拖动和双指缩放，按键区保留原生点击与键盘焦点。
  const fingers = new Map<number,{x:number; y:number}>();
  const gap = () => {
    const [a,b] = Array.from(fingers.values());
    return Math.hypot(a.x-b.x, a.y-b.y);
  };
  root.onpointerdown = e => {
    if (!touring || e.button !== 0 || e.target !== root || fingers.size >= 2) return;
    fingers.set(e.pointerId, {x:e.clientX,y:e.clientY});
    root.setPointerCapture(e.pointerId);
    root.classList.add('panning');
  };
  root.onpointermove = e => {
    const p = fingers.get(e.pointerId);
    if (!touring || !p) return;
    const before = fingers.size === 2 ? gap() : 0;
    const dx = e.clientX-p.x, dy = e.clientY-p.y;
    p.x=e.clientX; p.y=e.clientY;
    if (before) zoom(Math.max(1,gap()) / before);
    else {
      const unit = view.shot.fov * Math.PI / (180 * root.clientHeight);
      view.pan(dx*unit,dy*unit);
    }
  };
  root.onlostpointercapture = e => {
    fingers.delete(e.pointerId);
    if (!fingers.size) root.classList.remove('panning');
  };
  root.onwheel = e => {
    if (!touring || e.ctrlKey) return;
    e.preventDefault();
    zoom(Math.exp(-.0018*e.deltaY*(e.deltaMode ? 16 : 1)));
  };
  root.ondblclick = e => { if (touring && e.target === root) reset(); };
  addEventListener('hashchange',fromHash);
  fromHash();

  return {
    dispose() { removeEventListener('hashchange',fromHash); },
    key(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return false;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') change(e.key === 'ArrowLeft' ? -1 : 1);
      else if (e.code === 'KeyV' || (touring && e.key === 'Escape')) toggle();
      else if (touring && ['+','=','-','0','1','2','3'].includes(e.key)) {
        if (e.key === '0') reset();
        else if (e.key === '-') zoom(.8);
        else if (e.key === '+' || e.key === '=') zoom(1.25);
        else choose(Number(e.key)-1);
      } else return false;
      return true;
    },
    get touring() { return touring; },
  };
}

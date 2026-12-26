import { buildingAt, crossingAt, pinAt, routeMetres, walkRoute, type Destination, type MapPlace } from '../game/navigation';
import type { Campus } from '../world/campus';
import { listIcon, svgIcon } from './mapIcons';
import { drawMap, MapView, type MapOrigin } from './mapView';

export interface MapOptions {
  origin: MapOrigin;
  yaw: number;
  marks: Destination[];
  places: MapPlace[];
  selected: Destination | null;
  remaining?: [number, number, number][];
  automatic: Destination | null;
  rollCall: boolean;
  commit: (target: Destination | null) => void;
}

const locate = 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v4M12 18v4M2 12h4M18 12h4M12 11v2';
const map = 'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15M15 6v15';
const routeIcon = 'M6 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6M9 19h7a4 4 0 0 0 0-8H8a3 3 0 0 1 0-6h11M16 2l3 3-3 3';

export function mountMap(root: HTMLElement, campus: Campus, base: HTMLCanvasElement, options: MapOptions,
  pointer: { x: number; y: number } | null, close: () => void) {
  const { origin, yaw, places, marks, automatic } = options;
  root.innerHTML = `
    <canvas aria-label="校园地图，点击地点导航"></canvas>
    <aside class="side">
      <h2>${svgIcon(map)}校园地图</h2>
      <section class="map-route" aria-live="polite">
        <button class="map-fit" title="查看全程">${svgIcon(routeIcon)}<span><small></small><b></b></span><strong></strong></button>
        <div><button class="map-all">查看全程</button><button class="map-clear">清除目的地</button></div>
      </section>
      <div class="map-list"></div>
      <p>点击地点导航 · 拖动平移 · 滚轮缩放</p>
    </aside>
    <button class="map-toggle" aria-expanded="false">${svgIcon(map)}地点</button>
    <button class="close">关闭 <kbd>M</kbd></button>
    <div class="map-tools">
      <button class="map-locate" title="我的位置" aria-label="我的位置">${svgIcon(locate)}</button>
      <button class="map-in" title="放大" aria-label="放大">${svgIcon('M5 12h14M12 5v14')}</button>
      <button class="map-out" title="缩小" aria-label="缩小">${svgIcon('M5 12h14')}</button>
    </div>
    <div class="map-aim" hidden></div>
    <div class="map-readout" hidden>${svgIcon('M3 3l17 7-7 3-3 7z')}<span></span><output aria-live="off"></output></div>
    <div class="map-notice" role="status" hidden></div>
    <span class="credit">地图数据 © OpenStreetMap 贡献者（ODbL）</span>`;

  const get = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const cv = get<HTMLCanvasElement>('canvas'), g = cv.getContext('2d')!;
  const view = new MapView(campus.bounds);
  const aim = get('.map-aim'), readout = get('.map-readout'), coords = get('output'), hoverName = get('.map-readout span');
  const list = get('.map-list'), routeBox = get('.map-route'), toggle = get('.map-toggle'), notice = get('.map-notice');
  const buttons = new Map<string, HTMLButtonElement>();
  let selected = options.selected, target = selected ?? automatic;
  let route = options.remaining ?? (target ? walkRoute(campus, origin, target.p) : []);
  let hit: (x: number, y: number) => Destination | undefined;
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  let frame = 0, noticeTimer = 0;
  const narrow = () => toggle.offsetWidth > 0;
  const drawer = (open: boolean) => {
    root.classList.toggle('expanded', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  function message(text: string) {
    clearTimeout(noticeTimer);
    notice.textContent = text;
    notice.hidden = !text;
    if (text) noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 2800);
  }

  function showRoute() {
    routeBox.hidden = !target;
    if (target) {
      get('.map-fit small').textContent = selected ? '正在导航' : '自动指引';
      get('.map-fit b').textContent = target.name;
      get('.map-fit strong').textContent = route.length ? `${routeMetres(origin, route)} 米` : '暂无路线';
      get('.map-clear').hidden = !selected;
    }
    for (const [name, button] of buttons) button.setAttribute('aria-pressed', String(name === selected?.name));
  }

  // 先命中图标和排版后的文字，再查实际楼体。悬停只更新鼠标图层，不重绘地图或寻路。
  function placeAt(a: number, b: number) {
    return hit(a, b) ?? buildingAt(places, ...view.at(a, b));
  }
  function point(overCanvas = false) {
    const over = overCanvas || (pointer && document.elementFromPoint(pointer.x, pointer.y) === cv);
    aim.hidden = readout.hidden = !over || !!drag?.moved;
    if (!pointer || aim.hidden) return;
    const { x: a, y: b } = pointer, [x, z] = view.at(a, b), place = placeAt(a, b);
    cv.classList.toggle('over-place', !!place);
    aim.style.transform = `translate(${a}px,${b}px)`;
    hoverName.textContent = place?.name ?? crossingAt(x, z, origin)?.name ?? '';
    coords.textContent = `X ${Math.round(x)}　Z ${Math.round(z)}`;
  }
  function draw() {
    frame = 0;
    hit = drawMap(g, base, view, origin, yaw, places, marks, target, route);
    point();
  }
  function refresh() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function fitMap() {
    const home = places.find(p => p.icon === 'home');
    view.fit(origin, home && !selected ? [...route, home.p] : route, selected ? 'route' : 'overview');
  }
  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    view.width = cv.clientWidth; view.height = cv.clientHeight;
    view.left = narrow() ? 0 : get('.side').getBoundingClientRect().right + 12;
    if (!narrow()) drawer(false);
    cv.width = Math.round(view.width * dpr); cv.height = Math.round(view.height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    fitMap();

    if (frame) cancelAnimationFrame(frame);
    draw();
  }
  function choose(destination: Destination | null) {
    const next = destination ?? automatic;
    const path = next === options.selected && options.remaining
      ? options.remaining : next ? walkRoute(campus, origin, next.p) : [];
    if (destination && !path.length) { message('此处没有可达路线，请选择附近道路'); return; }
    selected = destination;
    target = next;
    route = path;
    drawer(false);
    showRoute();
    if (destination) view.fit(origin, route, 'select');
    else fitMap();
    message(destination && options.rollCall ? '请先回教室答到，之后继续导航' :
      destination?.name === '附近道路' ? '此处不可通行，已定位到附近道路' :
      !destination && automatic ? '已恢复自动指引' : '');
    refresh();
  }

  let section = '';
  for (const place of places) {
    const title = place.icon ? '常用地点' : '其他地点';
    if (section !== title) {
      const heading = document.createElement('h3');
      heading.textContent = section = title;
      list.append(heading);
    }
    const button = document.createElement('button');
    button.innerHTML = place.icon ? listIcon(place.icon) : svgIcon('M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0');
    button.append(place.name);
    if (place.icon === 'home') {
      const badge = document.createElement('small');
      badge.textContent = '我的宿舍'; button.append(badge);
    }
    button.onclick = () => choose(place);
    list.append(button);
    buttons.set(place.name, button);
  }

  function focusRoute() {
    drawer(false);
    view.fit(origin, route, 'route');
    refresh();
  }
  get('.map-clear').onclick = () => choose(null);
  get('.map-fit').onclick = get('.map-all').onclick = focusRoute;
  get('.close').onclick = close;
  toggle.onclick = () => drawer(!root.classList.contains('expanded'));
  get('.map-locate').onclick = () => {
    view.x = origin.x; view.z = origin.z; view.scale = Math.max(1, view.scale); refresh();
  };
  const zoom = (factor: number) => {
    view.zoom(...view.project(view.x, view.z), factor);
    refresh();
  };
  get('.map-in').onclick = () => zoom(1.3);
  get('.map-out').onclick = () => zoom(1 / 1.3);
  cv.onwheel = e => {
    e.preventDefault();
    view.zoom(e.clientX, e.clientY, 1.16 ** -Math.sign(e.deltaY));
    refresh();
  };

  cv.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    if (root.classList.contains('expanded')) { drawer(false); return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    cv.setPointerCapture(e.pointerId);
  };
  function move(e: PointerEvent) {
    pointer = { x: e.clientX, y: e.clientY };
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    drag.x = e.clientX; drag.y = e.clientY;
    cv.classList.add('dragging');
    view.pan(dx, dy);
    refresh();
  }
  cv.onpointermove = e => { if (e.isPrimary) { move(e); point(true); } };
  cv.onpointerenter = e => { pointer = { x: e.clientX, y: e.clientY }; point(); };
  cv.onpointerleave = () => { pointer = null; point(); };
  cv.onlostpointercapture = cv.onpointercancel = () => {
    drag = null; cv.classList.remove('dragging'); point();
  };
  cv.onpointerup = e => {
    if (!drag || drag.id !== e.pointerId) return;
    move(e);
    const click = !drag.moved;
    drag = null; cv.classList.remove('dragging');
    if (!click) return;
    // 连续滚轮、点击发生在同一帧时也要使用新视野的命中区域。
    if (frame) { cancelAnimationFrame(frame); draw(); }
    const dest = placeAt(e.clientX, e.clientY) ?? pinAt(campus, ...view.at(e.clientX, e.clientY), origin);
    if (!dest) { message('此处超出导航范围，请选择校园内的地点'); return; }
    choose(dest);
  };

  showRoute();
  resize();
  window.addEventListener('resize', resize);
  return () => {
    removeEventListener('resize', resize);
    clearTimeout(noticeTimer);
    cancelAnimationFrame(frame);
    if (selected !== options.selected) options.commit(selected);
  };
}

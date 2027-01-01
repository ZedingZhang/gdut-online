// 界面层：HUD、对话、菜单、手机、地图、标题与设置。只负责显示和取回玩家的选择，不改游戏数值。
import type { Input } from '../engine/input';
import type { Audio } from '../audio/audio';
import type { Campus } from '../world/campus';
import { MAP_S, drawCampusMap, toMap } from './map';
import { mountMap, type MapOptions } from './campusMap';
import type { MapPlace } from '../game/navigation';
import { drawIcon } from './mapIcons';
import { drawDormMap } from './dormMap';
import type { DormPosition, EastDorm } from '../interior/eastDorm';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
export interface Opt { text: string; note?: string; off?: boolean }
export interface HudData { time: string; date: string; next: { text: string; hot: boolean } | null; quest: { title: string; step: string; dist: string } | null; sat: number; energy: number; mood: number; money: number; stamina: number; exhausted: boolean; keys: string }
export interface MapMark { x: number; z: number; icon: string; col: string; label?: string }

interface DialogueLine { who: string; text: string }

export class UI {
  private root = document.getElementById('ui')!; private hudEl: HTMLElement; private q: Record<string, HTMLElement> = {}; private mini: HTMLCanvasElement; private base: HTMLCanvasElement | null = null; private stack: { el: HTMLElement; key: (e: KeyboardEvent) => void; dialogue?: DialogueLine }[] = []; private toasts: HTMLElement; private fadeEl: HTMLElement; private gameEl: HTMLElement | null = null; private lastHud = '';
  onModal: (open: boolean) => void = () => {};
  constructor(private input: Input, private audio: Audio) {
    this.hudEl = el('div', 'hud off', `<div class="clock"><b></b><span></span><br><div class="next"></div></div><div class="quest"><h4></h4><p></p><small></small></div>
      <div class="needs"><span>饱食</span><div class="bar"><i data-k="sat"></i></div><em data-n="sat"></em><span>精力</span><div class="bar"><i data-k="energy"></i></div><em data-n="energy"></em><span>心情</span><div class="bar"><i data-k="mood"></i></div><em data-n="mood"></em><div class="cash"></div></div>
      <div class="mini"><canvas width="372" height="372"></canvas><div></div></div><div class="stam bar"><i></i></div><div class="prompt"></div><div class="keys"></div>`);
    for (const k of ['clock b', 'clock span', 'next', 'quest', 'quest h4', 'quest p', 'quest small', 'cash', 'stam', 'stam i', 'prompt', 'keys', 'mini div']) this.q[k] = this.hudEl.querySelector('.' + k)!; this.mini = this.hudEl.querySelector('canvas')!; this.toasts = el('div', 'toasts'); this.fadeEl = el('div', 'fade'); this.root.append(this.hudEl, this.toasts, this.fadeEl);
    addEventListener('keydown', (e) => { const t = this.stack[this.stack.length - 1]; if (!t || e.repeat || (e.target instanceof HTMLInputElement && e.key !== 'Escape' && e.key !== 'Enter')) return; if (!this.mapOpen && ['Tab', 'Escape', 'Space', 'Enter'].includes(e.code)) e.preventDefault(); e.stopImmediatePropagation(); t.key(e); }, true);
  }
  setCampus(c: Campus) { this.base = drawCampusMap(c); this.campus = c; } private campus!: Campus;
  private mapIcons: MapPlace[] = [];
  setMapPlaces(places: MapPlace[]) { this.mapIcons = places.filter(p => p.icon); }
  get busy() { return this.stack.length > 0; }
  get mapOpen() { return this.stack.at(-1)?.el.classList.contains('bigmap') ?? false; }
  get dialogue() { return this.stack.at(-1)?.dialogue; }
  private push(e: HTMLElement, key: (e: KeyboardEvent) => void, dialogue?: DialogueLine) { if (!this.stack.length) { this.input.enabled = false; this.input.keys.clear(); this.input.unlock(); this.onModal(true); } this.stack.push({ el: e, key, dialogue }); this.root.insertBefore(e, this.fadeEl); }
  private pop(e: HTMLElement) { e.remove(); this.stack = this.stack.filter((s) => s.el !== e); if (!this.stack.length) { this.input.enabled = true; this.input.lock(); this.onModal(false); } }

  // ---------------------------------------------------------------- 加载与转场
  private loadEl = this.root.querySelector<HTMLElement>('.load')!;
  loading(label: string, p: number) {
    const percent = Math.round(p * 100) + '%';
    this.loadEl.querySelector<HTMLElement>('.bar i')!.style.width = percent;
    this.loadEl.querySelector('span')!.textContent = label;
    this.loadEl.querySelector('b')!.textContent = percent;
  }
  loaded() {
    this.loading('校园已就绪', 1);
    this.loadEl.classList.add('gone');
    setTimeout(() => this.loadEl.remove(), 700);
  }
  /** 黑场：淡出 → 执行 → 淡入 */
  async fade(text: string, mid: () => void | Promise<void>, hold = 250) { this.fadeEl.textContent = text; this.fadeEl.classList.add('on'); this.input.enabled = false; await this.wait(380); await mid(); await this.wait(hold); this.fadeEl.classList.remove('on'); if (!this.stack.length) this.input.enabled = true; }
  wait(ms: number) { return new Promise<void>((r) => setTimeout(r, ms)); }

  // ---------------------------------------------------------------- HUD
  showHud(on: boolean) { this.hudEl.classList.toggle('off', !on); }
  hud(d: HudData) {
    this.q['stam'].classList.toggle('on', d.stamina < 0.99); this.q['stam'].classList.toggle('out', d.exhausted); this.q['stam i'].style.width = `${d.stamina * 100}%`; const key = JSON.stringify({ ...d, stamina: 0, sat: Math.round(d.sat), energy: Math.round(d.energy), mood: Math.round(d.mood) }); if (key === this.lastHud) return; this.lastHud = key; const q = this.q;
    q['clock b'].textContent = d.time; q['clock span'].textContent = d.date; q['next'].textContent = d.next?.text ?? ''; q['next'].hidden = !d.next; q['next'].classList.toggle('hot', !!d.next?.hot); q['quest'].style.display = d.quest ? '' : 'none'; if (d.quest) { q['quest h4'].textContent = d.quest.title; q['quest p'].textContent = d.quest.step; q['quest small'].textContent = d.quest.dist; }
    for (const [k, col] of [['sat', '#e9a45b'], ['energy', '#7fc6e8'], ['mood', '#f0889a']] as const) { const v = d[k], b = this.hudEl.querySelector(`[data-k=${k}]`) as HTMLElement; b.style.width = `${v}%`; b.style.background = v < 20 ? '#ff5a4a' : col; b.classList.toggle('low', v < 20); this.hudEl.querySelector(`[data-n=${k}]`)!.textContent = String(Math.round(v)); }
    q['cash'].textContent = `校园卡 ¥${d.money.toFixed(1)}`; q['keys'].innerHTML = d.keys;
  }
  prompt(key: string | null, text = '') { const p = this.q['prompt']; if (!key) { p.classList.remove('on'); return; } const h = `<kbd>${key}</kbd>${esc(text)}`; if (p.dataset.h !== h) { p.dataset.h = h; p.innerHTML = h; } p.classList.add('on'); }
  toast(msg: string, kind: '' | 'good' | 'bad' = '') { const t = el('div', 'toast ' + kind); t.textContent = msg; this.toasts.append(t); while (this.toasts.children.length > 5) this.toasts.firstChild!.remove(); setTimeout(() => { t.classList.add('gone'); setTimeout(() => t.remove(), 420); }, 3600 + msg.length * 45); }
  banner(big: string, small = '') { this.root.querySelectorAll('.banner').forEach((b) => b.remove()); const b = el('div', 'banner', `<b>${esc(big)}</b><span>${esc(small)}</span>`); this.root.append(b); setTimeout(() => { b.classList.add('gone'); setTimeout(() => b.remove(), 700); }, 2600); }
  gameHud(cells: [string, string][] | null) { if (!cells) { this.gameEl?.remove(); this.gameEl = null; return; } if (!this.gameEl) { this.gameEl = el('div', 'game'); this.root.append(this.gameEl); } const h = cells.map(([a, b]) => `<div>${esc(a)}<b>${esc(b)}</b></div>`).join(''); if (this.gameEl.dataset.h !== h) { this.gameEl.dataset.h = h; this.gameEl.innerHTML = h; } }
  /** 教室里的字幕：不打断操作；传 null 收起 */
  private cap: HTMLElement | null = null; private capT = 0;
  caption(who: string | null, text = '', sec = 4) { clearTimeout(this.capT); this.cap?.remove(); this.cap = null; if (!who) return; const e = (this.cap = this.overlay('caption', `<b>${esc(who)}</b><span>${esc(text)}</span>`)); this.capT = window.setTimeout(() => { e.classList.add('gone'); setTimeout(() => e.remove(), 350); }, sec * 1000); }
  /** 老师此刻在看哪 */
  private eye: HTMLElement | null = null;
  watch(w: { k: 'green' | 'amber' | 'red'; text: string } | null) { if (!w) { this.eye?.remove(); this.eye = null; return; } this.eye ??= this.overlay('watch', ''); const h = w.k + w.text; if (this.eye.dataset.h !== h) { this.eye.dataset.h = h; this.eye.className = 'watch ' + w.k; this.eye.textContent = w.text; } }
  /** 点名倒计时 */
  private due: HTMLElement | null = null;
  countdown(c: { left: number; where: string } | null) { if (!c) { this.due?.remove(); this.due = null; return; } this.due ??= this.overlay('due', '<small>距离点到你还有</small><b></b><span></span>'); const s = Math.ceil(c.left); this.due.querySelector('b')!.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; this.due.querySelector('span')!.textContent = c.where; this.due.classList.toggle('hot', s <= 60); }
  /** 微信消息：一条条冒出来 */
  private note: HTMLElement | null = null;
  message(from: string, texts: string[]) { this.note?.remove(); const e = (this.note = this.overlay('vx', `<header><i>${esc(from[0])}</i><b>${esc(from)}</b><small>微信 · 刚刚</small></header>`)); texts.forEach((t, i) => setTimeout(() => { const p = el('p'); p.textContent = t; e.append(p); if (i) this.audio.click(); }, i * 1100)); setTimeout(() => { e.classList.add('gone'); setTimeout(() => e.remove(), 400); }, 6500 + texts.length * 1400); }
  overlay(cls: string, html: string): HTMLElement { const e = el('div', cls, html); this.root.insertBefore(e, this.fadeEl); return e; }

  dormMap(access:EastDorm,p:DormPosition,camYaw:number,yaw:number) {
    this.q['mini div'].textContent=access.location(p);
    drawDormMap(this.mini.getContext('2d')!,access,p,camYaw,yaw);
  }

  /** 朝镜头方向旋转的小地图 */
  minimap(x: number, z: number, camYaw: number, yaw: number, marks: MapMark[], route: [number, number, number][], label: string) {
    if (!this.base) return; const cv = this.mini, g = cv.getContext('2d')!, S = cv.width, k = 1.35, [mx, mz] = toMap(this.campus, x, z); this.q['mini div'].textContent = label; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#dfe3d3'; g.fillRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 7); g.clip();
    const rot = camYaw - Math.PI; g.translate(S / 2, S / 2); g.rotate(rot); g.scale(k, k); g.translate(-mx, -mz); const r = S / k / 1.3; g.drawImage(this.base, mx - r, mz - r, r * 2, r * 2, mx - r, mz - r, r * 2, r * 2);
    if (route.length > 1) { g.strokeStyle = 'rgba(196,40,58,.9)'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(mx, mz); for (const p of route) { const [a, b] = toMap(this.campus, p[0], p[2]); g.lineTo(a, b); } g.stroke(); } g.restore();
    const c = Math.cos(rot), s = Math.sin(rot), R = S / 2 - 16;
    // 图标保持正向，仅显示视野内的常用地点。边缘留给导航和任务标记。
    for (const { icon, p } of this.mapIcons) {
      const dx = (p[0] - x) * MAP_S * k, dz = (p[2] - z) * MAP_S * k;
      const d2 = dx * dx + dz * dz;
      if (!icon || d2 < 30 ** 2 || d2 > (R - 12) ** 2 || marks.some(m => Math.hypot(m.x - p[0], m.z - p[2]) < 12)) continue;
      drawIcon(g, icon, S / 2 + dx * c - dz * s, S / 2 + dx * s + dz * c, icon === 'home' ? 18 : 15);
    }
    for (const m of marks) { const [a, b] = toMap(this.campus, m.x, m.z); let px = ((a - mx) * c - (b - mz) * s) * k, py = ((a - mx) * s + (b - mz) * c) * k; const d = Math.hypot(px, py); if (d > R) { if (!m.label) continue; px *= R / d; py *= R / d; } g.fillStyle = m.col; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(S / 2 + px, S / 2 + py, m.label ? 13 : 10, 0, 7); g.fill(); g.stroke(); if (m.icon) { g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m.icon, S / 2 + px, S / 2 + py + 1); } }
    g.save(); g.translate(S / 2, S / 2); g.rotate(rot - yaw + Math.PI); g.fillStyle = '#1762b7'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 13); g.lineTo(0, 7); g.lineTo(-12, 13); g.closePath(); g.stroke(); g.fill(); g.restore();
    g.fillStyle = '#23262b'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const nx = S / 2 + Math.sin(rot) * (S / 2 - 18), ny = S / 2 - Math.cos(rot) * (S / 2 - 18); g.fillText('北', nx, ny);
  }

  // ---------------------------------------------------------------- 对话
  /** 逐句显示；最后一句可带选项。返回选中的下标（无选项为 0） */
  async talk(who: string, lines: string[], opts: Opt[] = [], layout: 'center' | 'side' = 'center'): Promise<number> {
    let r = 0;
    for (let i = 0; i < lines.length; i++) r = await this.line(who, lines[i], i === lines.length - 1 ? opts : [], layout);
    return r;
  }
  private line(who: string, text: string, opts: Opt[], layout: 'center' | 'side'): Promise<number> {
    return new Promise((res) => {
      const e = el('div', 'talk', `${who ? `<div class="who">${esc(who)}</div>` : ''}<div class="box"><p></p><div class="opts"></div><span class="go"></span></div>`), p = e.querySelector('p')!, os = e.querySelector('.opts') as HTMLElement, go = e.querySelector('.go')!; let n = 0, done = false; this.audio.open(); os.style.display = 'none';
      if (layout === 'side') e.classList.add('side');
      const tick = setInterval(() => { n += 2; p.textContent = text.slice(0, n); if (n >= text.length) finish(); }, 28), born = performance.now();
      const finish = () => { clearInterval(tick); if (done) return; done = true; p.textContent = text; if (opts.length) { os.style.display = ''; opts.forEach((o, i) => { const b = el('button', '', `<i>${i + 1}</i><span>${esc(o.text)}</span>${o.note ? `<em>${esc(o.note)}</em>` : ''}`); b.disabled = !!o.off; b.onclick = (ev) => { ev.stopPropagation(); close(i); }; os.append(b); }); } else go.textContent = '空格 / 点击 继续'; };
      const close = (i: number) => { if (opts[i]?.off) return; clearInterval(tick); this.audio.click(); this.pop(e); res(i); }, adv = () => { if (performance.now() - born < 120) return; if (!done) finish(); else if (!opts.length) close(0); }; e.onclick = adv;
      this.push(e, (k) => { const d = Number(k.key); if (done && d >= 1 && d <= opts.length) close(d - 1); else if (['Space', 'Enter', 'KeyE'].includes(k.code)) adv(); else if (k.code === 'Escape' && done && opts.length) close(opts.length - 1); }, { who, text });
    });
  }
  /** 随堂测的一道题：限时、立刻告诉对错 */
  quiz(title: string, q: string, options: string[], right: number, seconds: number): Promise<boolean> {
    return new Promise((res) => {
      const e = el('div', 'talk', `<div class="who">${esc(title)}</div><div class="box"><div class="bar" style="background:#e8e1d3;margin:-4px 0 14px"><i style="width:100%;background:var(--gold);transition:none"></i></div><p>${esc(q)}</p><div class="opts" style="grid-template-columns:1fr 1fr"></div></div>`), os = e.querySelector('.opts')!, bar = e.querySelector('.bar i') as HTMLElement, t0 = performance.now(); let over = false;
      const btn = options.map((o, i) => { const b = el('button', '', `<i>${i + 1}</i><span>${esc(o)}</span>`); b.onclick = () => choose(i); os.append(b); return b; });
      const tm = setInterval(() => { const k = 1 - (performance.now() - t0) / 1000 / seconds; bar.style.width = `${Math.max(0, k * 100)}%`; if (k <= 0) choose(-1); }, 60);
      const choose = (i: number) => { if (over) return; over = true; clearInterval(tm); btn[right].classList.add('right'); if (i !== right && i >= 0) btn[i].classList.add('wrong'); if (i === right) this.audio.good(); else this.audio.bad(); setTimeout(() => { this.pop(e); res(i === right); }, i === right ? 750 : 1500); };
      this.push(e, (k) => { const d = Number(k.key); if (d >= 1 && d <= options.length) choose(d - 1); });
    });
  }

  // ---------------------------------------------------------------- 窗口
  /** 通用窗口，返回关闭函数；esc 触发 onClose */
  window(title: string, sub: string, body: HTMLElement, o: { small?: boolean; footer?: HTMLElement; keys?: string[]; closable?: boolean; onClose?: () => void } = {}): () => void {
    const v = el('div', 'veil'), w = el('div', 'win' + (o.small ? ' s' : ''), `<header><h2>${esc(title)}</h2><small>${esc(sub)}</small>${o.closable === false ? '' : '<button class="x">关闭 Esc</button>'}</header>`), can = o.closable !== false; w.append(body); if (o.footer) w.append(o.footer); v.append(w); let open = true; const close = () => { if (!open) return; open = false; this.pop(v); o.onClose?.(); }; if (can) (w.querySelector('.x') as HTMLElement).onclick = close; v.onmousedown = (e) => { if (e.target === v && can) close(); };
    this.audio.open(); this.push(v, (k) => { if (can && (k.code === 'Escape' || o.keys?.includes(k.code))) close(); }); return close;
  }
  /** 选一项（点菜、购物）；取消返回 -1 */
  menu(title: string, sub: string, items: { name: string; note: string; right: string; off?: boolean }[]): Promise<number> {
    return new Promise((res) => { let r = -1; const b = el('div', 'body'), m = el('div', 'menu'); b.append(m); const close = this.window(title, sub, b, { small: true, onClose: () => res(r) }); items.forEach((it, i) => { const k = el('button', '', `<span>${esc(it.name)}</span><small>${esc(it.note)}</small><em>${esc(it.right)}</em>`); k.disabled = !!it.off; k.onclick = () => { this.audio.click(); r = i; close(); }; m.append(k); }); });
  }
  confirm(title: string, text: string, yes = '确定', no = '取消'): Promise<boolean> { return new Promise((res) => { let r = false; const b = el('div', 'body'); b.textContent = text; const f = el('footer'), n = el('button', 'btn'), y = el('button', 'btn p'); n.textContent = no; y.textContent = yes; f.append(n, y); const close = this.window(title, '', b, { small: true, footer: f, onClose: () => res(r) }); n.onclick = close; y.onclick = () => { r = true; close(); }; }); }

  /** 手机：左侧标签，右侧内容由回调生成 */
  phone(tabs: { id: string; name: string; render: (s: HTMLElement, refresh: () => void) => void }[], start: string, sub: string, onClose: () => void) {
    const b = el('div', 'phone'), nav = el('nav'), sec = el('section'); b.append(nav, sec); let cur = start; const show = () => { nav.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.id === cur)); sec.innerHTML = ''; tabs.find((t) => t.id === cur)!.render(sec, show); };
    for (const t of tabs) { const k = el('button'); k.dataset.id = t.id; k.textContent = t.name; k.onclick = () => { cur = t.id; this.audio.click(); show(); }; nav.append(k); } show(); return this.window('手机', sub, b, { keys: ['Tab'], onClose });
  }

  // ---------------------------------------------------------------- 大地图
  bigmap(options: MapOptions) {
    const v = el('div', 'bigmap');
    const close = () => { unmount(); this.pop(v); };
    this.push(v, e => { if (e.code === 'Escape' || e.code === 'KeyM') close(); });
    const unmount = mountMap(v, this.campus, this.base!, options, this.input.pointer, close);
    this.audio.open();
  }

  // ---------------------------------------------------------------- 标题
  title(save: string | null, credit: string, scene: (delta: number) => { name: string; time: string }): Promise<'new' | 'load' | 'settings'> {
    return new Promise(resolve => {
      const icon = (d: string) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
      const t = el('div','title',`
        <div class="in">
          <div class="campus-name"><i></i>广东工业大学 · 大学城校区</div>
          <h1>广工一日</h1>
          <div class="actions">
            <button class="play">${save ? '继续游戏' : '开始报到'} ${icon('M3 12h17m-6-6 6 6-6 6')}</button>
            ${save ? '<div class="saved"></div><button class="new">新的开始</button>' : ''}
            <button class="settings">${icon('M9.7 3h4.6l.4 2.2 2.1 1.2 2.1-.7 2.3 4-1.7 1.5v2.4l1.7 1.5-2.3 4-2.1-.7-2.1 1.2-.4 2.2H9.7l-.4-2.2-2.1-1.2-2.1.7-2.3-4 1.7-1.5v-2.4L2.8 9.7l2.3-4 2.1.7 2.1-1.2L9.7 3ZM15.1 12.4a3.1 3.1 0 1 1-6.2 0 3.1 3.1 0 1 1 6.2 0')}设置</button>
          </div>
        </div>
        <div class="foot">${esc(credit)}<br>非学校官方作品，人物、课程与菜价均为虚构。</div>
        <div class="views" role="group" aria-label="切换校园风景">
          <span aria-live="polite">${icon('M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0ZM14.4 10a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0Z')}<b></b><time></time></span>
          <button class="prev" aria-label="上一处风景" title="上一处风景（←）">${icon('M14.5 5 7.5 12l7 7')}</button>
          <button class="forward" aria-label="下一处风景" title="下一处风景（→）">${icon('M9.5 5 16.5 12l-7 7')}</button>
        </div>`);
      const button = (key: string) => t.querySelector<HTMLButtonElement>('.'+key)!;
      const start = (r: 'new' | 'load' | 'settings') => {
        this.audio.start(); this.audio.click();
        this.pop(t);
        resolve(r);
      };
      const change = (delta: number) => {
        const view = scene(delta);
        t.querySelector('.views b')!.textContent = view.name;
        t.querySelector('time')!.textContent = view.time;
        if (delta) this.audio.click();
      };
      if (save) {
        t.querySelector('.saved')!.textContent = save;
        button('new').onclick = () => start('new');
      }
      button('play').onclick = () => start(save ? 'load' : 'new');
      button('settings').onclick = () => start('settings');
      button('prev').onclick = () => change(-1);
      button('forward').onclick = () => change(1);
      change(0);
      this.push(t, e => {
        const focused = document.activeElement;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') change(e.key === 'ArrowLeft' ? -1 : 1);
        if (e.code === 'Tab') {
          const list = Array.from(t.querySelectorAll('button'));
          if (e.shiftKey) list.reverse();
          const current = list.findIndex(k => k === focused);
          list[(current+1) % list.length].focus();
        }
        if (e.code === 'Enter' || e.code === 'Space') {
          (focused instanceof HTMLButtonElement && t.contains(focused) ? focused : button('play')).click();
        }
      });
    });
  }
}

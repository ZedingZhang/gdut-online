import type { MapPlace, Destination } from '../game/navigation';
import type { Campus } from '../world/campus';
import { clamp } from '../util/math';
import { MAP_S } from './map';
import { drawIcon } from './mapIcons';

type Point = [number, number, number];
type XY = [number, number];
type Rect = [number, number, number, number];
interface Hit { box: Rect; place: Destination }
export interface MapOrigin { x: number; y: number; z: number }

/** 用 CSS 像素处理绘制、命中和缩放，物理像素比只在 canvas 外层应用一次。 */
export class MapView {
  width = 0; height = 0; left = 0;
  x = 0; z = 0; scale = 1;
  private get midX() { return (this.width + this.left) / 2; }
  private get midY() { return this.height / 2; }
  constructor(readonly bounds: Campus['bounds']) {}

  project(x: number, z: number): XY {
    return [this.midX + (x - this.x) * this.scale, this.midY + (z - this.z) * this.scale];
  }
  at(a: number, b: number): XY {
    return [this.x + (a - this.midX) / this.scale, this.z + (b - this.midY) / this.scale];
  }
  zoom(a: number, b: number, factor: number) {
    const [x, z] = this.at(a, b);
    this.scale = clamp(this.scale * factor, .12, 4.8);
    this.x = x - (a - this.midX) / this.scale;
    this.z = z - (b - this.midY) / this.scale;
    this.pan(0, 0);
  }
  pan(dx: number, dy: number) {
    const [x0, z0, x1, z1] = this.bounds;
    this.x = clamp(this.x - dx / this.scale, x0, x1);
    this.z = clamp(this.z - dy / this.scale, z0, z1);
  }
  fit(origin: MapOrigin, points: Point[], mode: 'overview' | 'select' | 'route' = 'overview') {
    let { x: x0, z: z0 } = origin, x1 = x0, z1 = z0;
    for (const [x, , z] of points) {
      x0 = Math.min(x, x0); z0 = Math.min(z, z0); x1 = Math.max(x, x1); z1 = Math.max(z, z1);
    }
    const w = this.width - this.left, h = this.height, padX = Math.min(108, w * .21), padY = Math.min(this.left ? 88 : 108, h * .32);
    const [l, t] = this.project(x0, z0), [r, b] = this.project(x1, z1);
    const span = Math.hypot(x1 - x0, z1 - z0);
    if (mode === 'select' && span * this.scale >= 60 && l > this.left + 26 &&
        t > (this.left ? 70 : 102) && r < this.width - 60 && b < h - 62) return;
    // 近处的落点也要在玩家箭头外露出一段路线。
    const near = Math.min(4.8, 96 / Math.max(1, span));
    const cap = mode === 'overview' ? 1.1 : Math.max(near, mode === 'select' ? this.scale : 1.1);
    this.scale = clamp(Math.min((w - 2 * padX) / (x1 - x0 || 1), (h - 2 * padY) / (z1 - z0 || 1)), .12, cap);
    // 宽屏尽量多露出校园，避免把可用空间留给校外的空白。
    const center = (lo: number, hi: number, min: number, max: number, size: number, pad: number) => {
      const half = size / (2 * this.scale), room = Math.max((hi - lo) / 2, half - pad / this.scale);
      const ideal = 2 * half >= max - min ? (min + max) / 2 : clamp((lo + hi) / 2, min + half, max - half);
      return clamp(ideal, hi - room, lo + room);
    };
    this.x = center(x0, x1, this.bounds[0], this.bounds[2], w, padX);
    this.z = center(z0, z1, this.bounds[1], this.bounds[3], h, padY);
  }
}

function drawPath(g: CanvasRenderingContext2D, view: MapView, start: XY, route: Point[]) {
  let [x, y] = start, next = 44;
  const arrows: XY[] = [], segments: Rect[] = [];
  g.beginPath(); g.moveTo(x, y);
  for (const p of route) {
    const [a, b] = view.project(p[0], p[2]), dx = a - x, dy = b - y, length = Math.hypot(dx, dy);
    g.lineTo(a, b);
    segments.push([Math.min(x, a) - 4, Math.min(y, b) - 4, Math.max(x, a) + 4, Math.max(y, b) + 4]);
    while (next < length) {
      const u = dx / length, v = dy / length, px = x + u * next, py = y + v * next;
      arrows.push([px - 2 * u - 1.6 * v, py - 2 * v + 1.6 * u], [px + u, py + v], [px - 2 * u + 1.6 * v, py - 2 * v - 1.6 * u]);
      next += 72;
    }
    next -= length;
    x = a; y = b;
  }
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.stroke();
  g.strokeStyle = '#c52b41'; g.lineWidth = 5; g.stroke();
  g.beginPath();
  for (let i = 0; i < arrows.length; i += 3) {
    g.moveTo(...arrows[i]); g.lineTo(...arrows[i + 1]); g.lineTo(...arrows[i + 2]);
  }
  g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.stroke();
  return segments;
}

function player(g: CanvasRenderingContext2D, [x, y]: XY, yaw: number) {
  g.save();
  g.translate(x, y); g.rotate(Math.PI - yaw);
  g.beginPath(); g.arc(0, 0, 18, 0, Math.PI * 2);
  g.fillStyle = 'rgba(30,102,201,.19)'; g.fill();
  g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(0, 6); g.lineTo(-9, 10); g.closePath();
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineJoin = 'round'; g.stroke();
  g.fillStyle = '#1762b7'; g.fill(); g.restore();
}

export function drawMap(g: CanvasRenderingContext2D, base: HTMLCanvasElement, view: MapView,
  origin: MapOrigin, yaw: number, places: MapPlace[], marks: Destination[], target: Destination | null, route: Point[]) {
  const { width, height, scale, bounds } = view;
  g.fillStyle = '#e4e9db'; g.fillRect(0, 0, width, height);
  g.drawImage(base, ...view.project(bounds[0], bounds[1]), base.width * scale / MAP_S, base.height * scale / MAP_S);
  const me = view.project(origin.x, origin.z);
  const segments = route.length ? drawPath(g, view, me, route) : [];

  const hits: Hit[] = [], labels: { x: number; y: number; place: MapPlace; r: number; active: boolean }[] = [];
  const box = (x: number, y: number, r: number): Rect => [x - r, y - r, x + r, y + r];
  const occupied: Rect[] = [box(...me, 15), [view.left ? width - 116 : 0, 0, width, view.left ? 64 : 58],
    [width - 66, height - 170, width, height]];
  const free = ([l, t, r, b]: Rect) => !occupied.some(q => l < q[2] && r > q[0] && t < q[3] && b > q[1]);
  const visible = (x: number, y: number) => x > -24 && x < width + 24 && y > -24 && y < height + 24;
  const active = target && places.find(p => p.name === target.name ||
    p.p[0] === target.p[0] && p.p[1] === target.p[1] && p.p[2] === target.p[2]);
  const home = places.find(p => p.icon === 'home');
  // 先给起终点、宿舍和任务图标留位置，再按优先级排布其余图标和文字。
  function marker(place: MapPlace, selected: boolean) {
    const { icon, building, p } = place;
    const [x, y] = selected || !building ? view.project(p[0], p[2]) : view.project(building.cx, building.cz);
    if (!visible(x, y)) return;
    if (!selected && !icon) {
      if (scale > .73 && (scale > 1.18 || !/栋$|大教室|公寓/.test(place.name))) labels.push({ x, y, place, r: 0, active: false });
      return;
    }
    const r = selected || icon === 'home' ? 15 : scale > .65 ? 13 : 12;
    let cy = selected ? y - 25 : y;
    if (!free(box(x, cy, r + 2))) {
      if (selected || icon === 'home') {
        const sign = y < me[1] ? -1 : 1;
        cy = [sign * 36, -sign * 36, 55, -55].map(d => y + d).find(v => free(box(x, v, r + 2))) ?? y;
      }
      else return;
    }
    if (cy !== y) {
      g.strokeStyle = '#fff'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(x, cy); g.lineTo(x, y); g.stroke();
      g.strokeStyle = '#af1c33'; g.lineWidth = 3; g.stroke();
    }
    if (selected) {
      g.beginPath(); g.arc(x, y, 4, 0, 2 * Math.PI);
      g.fillStyle = '#b21e36'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = '#b21e36'; g.beginPath(); g.arc(x, cy, r + 3, 0, Math.PI * 2); g.fill();
    }
    drawIcon(g, icon ?? 'pin', x, cy, r);
    const bounds = box(x, cy, r + 2);
    occupied.push(bounds); hits.push({ box: bounds, place });
    labels.push({ x, y: cy, place, r, active: selected });
  }
  if (target) marker(active || target, true);
  if (home && home !== active) marker(home, false);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 14px sans-serif';
  for (const place of marks) {
    const [x, y] = view.project(place.p[0], place.p[2]);
    if (!visible(x, y) || !free(box(x, y, 11))) continue;
    g.beginPath(); g.arc(x, y, 11, 0, 2 * Math.PI);
    g.fillStyle = '#bd811f'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#fff'; g.fillText('!', x, y + .5);
    const bounds = box(x, y, 12);
    occupied.push(bounds); hits.push({ box: bounds, place });
  }
  for (const p of places) if (p !== active && p !== home) marker(p, false);
  g.lineJoin = 'round';
  // 避免文字把路线拦腰盖住，尤其是教学区并排的几栋楼。
  occupied.push(...segments);
  for (const { x, y, place, r, active } of labels) {
    const important = active || place.icon === 'home';
    if (!important && scale < .42 && place.icon === 'school') continue;
    const name = place.icon === 'home' ? place.name + ' · 宿舍' : place.name;
    g.font = `${important ? 700 : 600} ${important ? 14 : 13}px "Microsoft YaHei", sans-serif`;
    const half = Math.ceil(g.measureText(name).width / 2) + (important ? 8 : 3);
    const dx = r + 3 + half, dy = r + 15;
    const candidates: XY[] = r ? [[x + dx, y], [x - dx, y], [x, y - dy], [x, y + dy], [x + dx, y - dy], [x - dx, y - dy]] : [[x, y]];
    for (const [a, b] of candidates) {
      const bounds: Rect = [a - half, b - 11, a + half, b + 11];
      if (bounds[0] < view.left || bounds[2] > width || b < 12 || b > height - 12 || !free(bounds)) continue;
      if (important) {
        g.beginPath(); g.roundRect(a - half, b - 12, 2 * half, 24, 6);
        g.fillStyle = '#a41a30'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#fff';
      } else {
        g.strokeStyle = 'rgba(255,255,255,.96)'; g.lineWidth = 4; g.strokeText(name, a, b);
        g.fillStyle = r ? '#263749' : '#503c37';
      }
      g.fillText(name, a, b);
      hits.push({ box: bounds, place }); occupied.push(bounds); break;
    }
  }
  player(g, me, yaw);
  return (x: number, y: number) => hits.find(({ box: [l, t, r, b] }) => x >= l && x <= r && y >= t && y <= b)?.place;
}

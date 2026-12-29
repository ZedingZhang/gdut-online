// 教职工公寓的外挑阳台、体育馆屋盖和各类楼房的屋顶设备。开间划分与立面着色器、近景窗格共用。
import { outward, type ColoredMesher } from './geo';
import type { Building } from './campus';

const NOMINAL = 3.8, DEPTH = 1.3;
export const flatBays = (length: number) => Math.max(1, Math.floor(length / NOMINAL + .5));
/** 长边每三个开间挑出一处阳台，山墙只开窗 */
export const flatBalcony = (length: number, i: number) => length > 11 && i % 3 === 1;
export const hasBalconies = (b: Building) => b.kind === 'apart' && b.levels >= 5;

type Tone = [number, number, number];
/** 女儿墙与外墙涂料同色。数值乘在混凝土贴图上，补回贴图偏灰的亮度 */
const PARAPET: Record<string, Tone> = {
  canteen: [2.1, 2.14, 2.24], gym: [2.05, 2.28, 2.65], apart: [1.95, 1.98, 2.02], city: [1.8, 1.85, 1.9],
  misc: [1.75, 1.72, 1.7], eng: [1.46, 1.47, 1.5], teach: [1.5, 1.52, 1.56],
};
export const parapetTone = (kind: string): Tone => PARAPET[kind] ?? [1, 1, 1];

export function buildBalconies(b: Building, m: ColoredMesher) {
  for (const s of b.slabs) for (const p of s.polys) for (const e of outward(p[0], false)) {
    const n = flatBays(e.L), w = e.L / n, rot = Math.atan2(e.nx, e.nz);
    const box = (along: number, out: number, y0: number, y1: number, sx: number, sz: number, hidden?: { back?: boolean }) =>
      m.box(e.ax + e.nz * along + e.nx * out, e.az - e.nx * along + e.nz * out, y0, y1, sx, sz, rot, 3, true, hidden);
    for (let i = 0; i < n; i++) {
      if (!flatBalcony(e.L, i)) continue;
      const x = (i + .5) * w, width = w - .3;
      for (let y = Math.max(b.fh, s.y0); y < s.y1 - 1; y += b.fh) {
        // 楼板、前沿矮墙、两侧矮墙和不锈钢扶手，底面留出滴水线
        m.tone(1.8, 1.84, 1.9); box(x, DEPTH / 2, y - .13, y, width, DEPTH, { back: true });
        m.tone(1.98, 2, 2.04); box(x, DEPTH - .05, y, y + .86, width, .1);
        for (const k of [-1, 1]) box(x + k * (width / 2 - .05), DEPTH / 2 - .05, y, y + .86, .1, DEPTH - .1, { back: true });
        m.tone(1.05, 1.12, 1.24); box(x, DEPTH - .05, y + 1.02, y + 1.075, width, .055);
        for (const k of [-1, -.34, .34, 1]) box(x + k * (width / 2 - .05), DEPTH - .05, y + .86, y + 1.02, .04, .04);
      }
      // 顶层阳台上方的雨篷
      m.tone(1.8, 1.84, 1.9); box(x, DEPTH / 2 + .08, s.y1 - .16, s.y1, width + .2, DEPTH + .16, { back: true });
    }
  }
}

/** 楼梯间、不锈钢水箱、成排的空调外机和排风管。fits 判断占地是否落在屋面内 */
export function buildRooftop(b: Building, m: ColoredMesher, random: () => number, fits: (x: number, z: number, margin: number) => boolean) {
  if (b.kind === 'station' || b.kind === 'stand') return;
  const [x0, z0, x1, z1] = b.box, small = (x1 - x0) * (z1 - z0) < 500, y = b.h, wall = parapetTone(b.kind);
  const taken: [number, number, number][] = [];
  const place = (radius: number, add: (x: number, z: number) => void) => {
    for (let k = 0; k < 7; k++) {
      const x = x0 + (x1 - x0) * (.12 + .76 * random()), z = z0 + (z1 - z0) * (.15 + .7 * random());
      if (!fits(x, z, radius) || taken.some(([a, c, r]) => Math.hypot(a - x, c - z) < r + radius)) continue;
      taken.push([x, z, radius]); add(x, z); return;
    }
  };
  const stairs = (x: number, z: number) => {
    m.tone(...wall); m.box(x, z, y, y + 2.55, 2.9, 3.8, 0, 3);
    m.tone(1.5, 1.52, 1.55); m.box(x, z, y + 2.55, y + 2.72, 3.4, 4.3, 0, 3, true);
    m.tone(.3, .36, .4); m.box(x, z + 1.91, y + .12, y + 2.1, 1, .05); m.box(x + 1.46, z, y + 1.5, y + 2.1, .05, 1.5);
  };
  const tanks = (x: number, z: number) => {
    m.tone(.5, .52, .55); m.box(x, z, y + .1, y + .34, 4, 1.7);
    for (const k of [-1, 1]) {
      const cx = x + k * .98;
      m.tone(1.7, 1.85, 2.1);
      m.rod([cx, y + .34, z], [cx, y + 1.95, z], .78, 14); m.rod([cx, y + 1.95, z], [cx, y + 2.18, z], .78, 14, .18);
      m.disc(cx, z, .18, y + 2.18, 1, 8);
      m.tone(1.2, 1.3, 1.5); for (const h of [.72, 1.16, 1.6]) m.rod([cx, y + h, z], [cx, y + h + .04, z], .8, 14);
    }
    m.tone(1.5, 1.55, 1.6); m.rod([x - 1.7, y + .16, z + .95], [x + 1.7, y + .16, z + .95], .05, 6);
  };
  const units = (x: number, z: number) => {
    for (let i = 0; i < 4; i++) {
      const cx = x + (i - 1.5) * 1.2;
      m.tone(1.75, 1.8, 1.85); m.box(cx, z, y + .16, y + 1.6, 1, .85);
      m.tone(.24, .27, .3); m.disc(cx, z, .36, y + 1.61, 1, 12); m.box(cx, z + .43, y + .3, y + 1.35, .82, .02);
      m.tone(.6, .6, .6); m.box(cx, z, y, y + .16, 1.05, .2);
    }
  };
  const duct = (x: number, z: number) => {
    m.tone(1.45, 1.55, 1.7); m.box(x, z, y + .5, y + 1.15, 5.4, .75, 0, 3, true);
    m.rod([x - 2.3, y + 1.1, z], [x - 2.3, y + 2.35, z], .34, 12); m.rod([x - 2.3, y + 2.5, z], [x - 2.3, y + 2.75, z], .56, 12, .08);
    m.tone(.6, .62, .65); for (const k of [-2.2, 0, 2.2]) m.box(x + k, z, y, y + .5, .12, .7);
  };
  place(2.6, stairs);
  if (small) return;
  place(2.4, tanks); place(2.6, units); place(2.6, units);
  if (b.kind === 'canteen') { place(3, duct); place(3, duct); } else place(2.6, stairs);
}

/** 屋面轮廓内最大的轴对齐矩形，按 3 米网格搜索。返回 x0, z0, x1, z1 */
export function hallBounds(b: Building, fits: (x: number, z: number, margin: number) => boolean): [number, number, number, number] | null {
  const [x0, z0, x1, z1] = b.box, step = 3, nx = Math.floor((x1 - x0) / step), nz = Math.floor((z1 - z0) / step);
  const run = new Array<number>(nx).fill(0);
  let best: [number, number, number, number] | null = null, area = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) run[i] = fits(x0 + (i + .5) * step, z0 + (j + .5) * step, step * .5 + .3) ? run[i] + 1 : 0;
    // run 是每列向上连续可用的格数，以各列为左端向右扩展
    for (let i = 0; i < nx; i++) for (let k = i, h = Infinity; k < nx && run[k]; k++) {
      h = Math.min(h, run[k]);
      if (h * (k - i + 1) <= area) continue;
      area = h * (k - i + 1);
      best = [x0 + i * step, z0 + (j + 1 - h) * step, x0 + (k + 1) * step, z0 + (j + 1) * step];
    }
  }
  return best;
}

/** 体育馆大厅的四坡金属屋面：矮墙、出檐、直立锁边和屋脊通风器 */
export function buildHallRoof(b: Building, m: ColoredMesher, fits: (x: number, z: number, margin: number) => boolean) {
  const r = hallBounds(b, fits);
  if (!r) return;
  const [x0, z0, x1, z1] = r, y = b.h + 1.6, long = x1 - x0 > z1 - z0, half = Math.min(x1 - x0, z1 - z0) / 2, top = y + half * .17;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, reach = Math.max(x1 - x0, z1 - z0) / 2 - half;
  const ridge = (s: number) => long ? [cx + s * reach, top, cz] : [cx, top, cz + s * reach];
  m.tone(...parapetTone('gym')); m.box(cx, cz, b.h, y, x1 - x0, z1 - z0, 0, 3);
  m.tone(1.5, 1.62, 1.8); m.box(cx, cz, y - .3, y, x1 - x0 + 1.4, z1 - z0 + 1.4, 0, 3, true);
  const a = [x0 - .7, y, z0 - .7], c = [x1 + .7, y, z0 - .7], d = [x1 + .7, y, z1 + .7], e = [x0 - .7, y, z1 + .7], p = ridge(-1), q = ridge(1);
  const slopes = long ? [[e, d, q, p], [c, a, p, q], [a, e, p, p], [d, c, q, q]] : [[d, c, p, q], [a, e, q, p], [c, a, p, p], [e, d, q, q]];
  for (const [k, l, n, o] of slopes) {
    const u = [l[0] - k[0], 0, l[2] - k[2]], len = Math.hypot(u[0], u[2]), nx = -u[2] / len, nz = u[0] / len, tilt = Math.hypot(.17, 1);
    const seams = Math.floor(len / 2.4);
    m.tone(1.35, 1.52, 1.72); m.quad(k, l, n, o, [-nx * .17 / tilt, 1 / tilt, -nz * .17 / tilt], [0, 0, len / 4, half / 4]);
    m.tone(1.05, 1.2, 1.38);
    for (let i = 1; i < seams; i++) {
      const along = i / seams * len, rise = Math.min(along, len - along, half + .7), s = along / len, w = rise / (half + .7);
      const from = [k[0] + u[0] * s, y + .03, k[2] + u[2] * s];
      m.rod(from, [from[0] + nx * -rise, y + .03 + (top - y) * w, from[2] + nz * -rise], .05, 4);
    }
  }
  m.tone(1.7, 1.8, 1.95); m.box(cx, cz, top - .1, top + .7, long ? reach * 2 : 1.6, long ? 1.6 : reach * 2, 0, 3);
}

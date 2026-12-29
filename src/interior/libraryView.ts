// 图书馆的陈设：双面书架、靠墙书柜、阅览桌、服务台、还书车与绿植。座位、过道和服务台位置由 Room 决定。
import { ColoredMesher } from '../world/geo';
import type { Rng } from '../util/math';
import { books, plant, slab } from './furniture';

const LEVELS = 5, PITCH = .41;
/** 竖板的木纹沿高度走 */
function upright(m: ColoredMesher, col: number, x: number, z: number, y0: number, y1: number, sx: number, sz: number) {
  const n = m.uv.length; m.color(col).box(x, z, y0, y1, sx, sz);
  for (let i = n; i < m.uv.length; i += 2) { const u = m.uv[i]; m.uv[i] = m.uv[i + 1] + x; m.uv[i + 1] = u + z; }
}

/** 双面书架。wood 走木纹材质，vol 是书 */
export function stacks(at: { x: number; z: number; L: number }[], r: Rng) {
  const wood = new ColoredMesher(), vol = new ColoredMesher(), steel = new ColoredMesher(); let count = 0;
  for (const { x, z, L } of at) {
    const bays = 4, w = L / bays;
    wood.color(0x7d5a39).box(x, z, 0, .1, L - .04, .5); wood.color(0xb58a58).box(x, z, 2.168, 2.21, L + .06, .66, 0, 1, true);
    for (let s = 0; s <= bays; s++) { const e = s % bays === 0; upright(wood, e ? 0xb98d5a : 0xa57c4e, x - L / 2 + s * w + (s ? s === bays ? -.018 : 0 : .018), z, 0, 2.17, e ? .036 : .024, e ? .64 : .6); }
    wood.color(0x9a7449).box(x, z, .1, 2.17, L - .04, .012);
    for (let lv = 0; lv < LEVELS; lv++) {
      const y = .135 + lv * PITCH; wood.color(0xb08553).box(x, z, y - .026, y, L - .04, .58, 0, 1, true);
      for (const face of [-1, 1] as const) {
        steel.color(0xd9dcd8).box(x, z + face * .292, y - .024, y - .002, L - .1, .003);
        for (let b = 0; b < bays; b++) {
          const a = x - L / 2 + b * w + .04; if (r() < .03) continue;
          count += books(vol, a, a + w - .08 - (r() < .3 ? r() * .4 : 0), y, z + face * .272, face, .2, PITCH - .03, r);
          steel.color(0xf4f2ea).box(a + .16 + r() * .5, z + face * .2945, y - .021, y - .004, .085, .002);
        }
      }
    }
  }
  return { wood, vol, steel, count };
}

/** 靠墙的高书柜，书脊朝 +z */
export function wallCase(wood: ColoredMesher, vol: ColoredMesher, x0: number, x1: number, back: number, top: number, r: Rng) {
  const n = Math.round((x1 - x0) / 1.05), w = (x1 - x0) / n, D = .34, z = back + D / 2, cx = (x0 + x1) / 2, L = x1 - x0;
  wood.color(0x8b6640).box(cx, back + .012, 0, top, L, .02); wood.color(0x7d5a39).box(cx, z - .02, 0, .1, L, D - .04); wood.color(0xb58a58).box(cx, z + .015, top - .004, top + .05, L + .06, D + .05, 0, 1, true);
  for (let i = 0; i <= n; i++) upright(wood, 0xb08553, x0 + i * w, z, 0, top, .03, D);
  const levels = Math.floor((top - .12) / .38);
  for (let lv = 0; lv < levels; lv++) {
    const y = .13 + lv * .38; wood.color(0xb08553).box(cx, z, y - .024, y, L, D - .01, 0, 1, true);
    for (let i = 0; i < n; i++) { if (r() < .04) continue; const a = x0 + i * w + .03; books(vol, a, a + (w - .06) * (r() < .3 ? .5 + r() * .4 : 1), y, back + D - .045, 1, .2, .34, r); }
  }
}

/** 六人阅览桌：木台面、磨砂隔板、桌面插座和一对条形灯架 */
export function readingTable(wood: ColoredMesher, steel: ColoredMesher, glass: ColoredMesher, x: number, z: number) {
  slab(wood, x, z, .727, .76, 3.2, 1.3, .035, 0xc99a63, 0x9a7044);
  steel.color(0x33383c);
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) steel.box(x + s * 1.42, z + d * .5, 0, .727, .045, .045);
    steel.box(x + s * 1.42, z, .68, .727, .04, 1.0); steel.box(x + s * 1.42, z, .07, .1, .035, .98);
  }
  for (const d of [-1, 1]) steel.box(x, z + d * .5, .68, .72, 2.8, .035);
  glass.color(0xdfe8e8).box(x, z, .775, 1.03, 3.0, .012); steel.color(0xb6bcbf).box(x, z, .76, .778, 3.02, .03);
  for (const s of [-1, 1]) {
    steel.color(0x3a3f43); for (const d of [-.36, .36]) steel.rod([x + s * .8 + d, .775, z], [x + s * .8 + d, 1.13, z], .0085, 8); steel.box(x + s * .8, z, 1.12, 1.142, .78, .085);
    for (const f of [-1, 1]) { steel.color(0xe8eae8).box(x + s * .8, z + f * .055, .76, .772, .2, .06); for (const q of [-.05, .05]) steel.color(0x4a4f54).box(x + s * .8 + q, z + f * .055, .772, .7725, .03, .022); }
  }
}

/** 服务台与旁边的还书车 */
export function serviceDesk(wood: ColoredMesher, steel: ColoredMesher, vol: ColoredMesher, x: number, z: number, r: Rng) {
  steel.color(0x2f3337).box(x, z, 0, .09, 4.86, .58);
  wood.color(0xa9794a).box(x, z, .09, 1.05, 5, .68);
  // 正面竖向木格栅，朝向读者
  for (let i = 0; i < 62; i++) wood.color(i % 3 ? 0xc59660 : 0xb68752).box(x - 2.44 + i * .08, z - .352, .11, 1.03, .042, .024);
  slab(wood, x, z, 1.05, 1.1, 5.2, .85, .05, 0xe9e2d2, 0xb39468);
  const mon = (u: number, tilt: number) => { steel.color(0x24272b).box(u, z + .06, 1.1, 1.112, .22, .16, tilt); steel.box(u, z + .05, 1.112, 1.25, .035, .025, tilt); steel.box(u, z + .06, 1.2, 1.53, .54, .026, tilt); steel.color(0x8fb6cc).box(u, z + .075, 1.22, 1.51, .5, .002, tilt); steel.color(0x3a3f44).box(u, z + .27, 1.1, 1.115, .4, .13, tilt); };
  mon(x - .75, .1); mon(x + 1.3, -.08);
  steel.color(0xe6e6e2).box(x + .3, z - .12, 1.1, 1.13, .16, .11); steel.color(0x2a2e32).box(x + .3, z - .12, 1.13, 1.2, .1, .02);
  vol.color(0xf6f3ea).box(x - 1.7, z + .02, 1.1, 1.135, .3, .22, .12);
  for (let i = 0; i < 4; i++) vol.color([0x2f4560, 0x8c7446, 0x6f2f30, 0x3f5b4b][i]).box(x + 2.05 + .01 * i, z + .04, 1.1 + i * .034, 1.13 + i * .034, .18, .25, i * .13);
  // 还书车靠墙停着
  const tx = x + 3.9, tz = z + .6; steel.color(0x6a8088);
  for (const s of [-1, 1]) { steel.box(tx + s * .42, tz, .14, 1.02, .025, .4); for (const d of [-.15, .15]) { steel.color(0x24272b).rod([tx + s * .4 - .015, .05, tz + d], [tx + s * .4 + .015, .05, tz + d], .05, 12); steel.color(0x6a8088); } }
  for (const y of [.2, .62]) { steel.box(tx, tz, y - .02, y, .84, .38); books(vol, tx - .39, tx + .3, y, tz - .16, -1, .2, .36, r); }
}

export function greenery(m: ColoredMesher, at: [number, number, number][], r: Rng) { for (const [x, z, h] of at) plant(m, x, z, h, r); }

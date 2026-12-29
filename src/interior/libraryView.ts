// 图书馆的陈设：双面书架、靠墙书柜、阅览桌、服务台、还书车。座位、过道和服务台位置由 Room 决定。
import { ColoredMesher } from '../world/geo';
import type { Rng } from '../util/math';
import { books, slab } from './furniture';

const LEVELS = 5, PITCH = .41;
/** 竖板的木纹沿高度走 */
function upright(m: ColoredMesher, col: number, x: number, z: number, y0: number, y1: number, sx: number, sz: number) {
  const n = m.uv.length; m.color(col).box(x, z, y0, y1, sx, sz);
  for (let i = n; i < m.uv.length; i += 2) { const u = m.uv[i]; m.uv[i] = m.uv[i + 1] + x; m.uv[i + 1] = u + z; }
}

const MAHOGANY = 0x7c4031, BEIGE = 0xd5cfbc;
/** 双面钢书架：米色层板与立柱，两端深红木侧板，顶上压一条木檐。wood 走木纹材质，vol 是书 */
export function stacks(at: { x: number; z: number; L: number }[], r: Rng) {
  const wood = new ColoredMesher(), vol = new ColoredMesher(), steel = new ColoredMesher(); let count = 0;
  for (const { x, z, L } of at) {
    const bays = 8, w = L / bays;
    wood.color(0x5c261d).box(x, z, 0, .1, L - .04, .54); wood.color(MAHOGANY).box(x, z, 2.165, 2.2, L - .02, .6, 0, 1, true);
    for (const s of [-1, 1]) upright(wood, MAHOGANY, x + s * (L / 2 - .02), z, 0, 2.24, .04, .66);
    for (let s = 1; s < bays; s++) { steel.color(0xc6c0ac).box(x - L / 2 + s * w, z, .1, 2.165, .028, .05); for (const face of [-1, 1]) steel.box(x - L / 2 + s * w, z + face * .27, .1, 2.165, .022, .035); }
    steel.color(0xb9b3a0).box(x, z, .1, 2.165, L - .08, .008);
    for (let lv = 0; lv < LEVELS; lv++) {
      const y = .135 + lv * PITCH; steel.color(BEIGE).box(x, z, y - .032, y, L - .08, .56, 0, 1, true);
      for (const face of [-1, 1] as const) for (let b = 0; b < bays; b++) {
        const a = x - L / 2 + b * w + .035; if (r() < .07) continue;
        count += books(vol, a, a + (w - .07) * (r() < .45 ? .45 + r() * .5 : 1), y, z + face * .262, face, .2, PITCH - .04, r);
        steel.color(0xf6f4ec).box(a + .1 + r() * .5, z + face * .2815, y - .028, y - .006, .1, .003);
      }
    }
  }
  return { wood, vol, steel, count };
}

/** 靠墙的深红木格柜：一格只零散放着几套书 */
export function wallCase(wood: ColoredMesher, vol: ColoredMesher, x0: number, x1: number, back: number, top: number, r: Rng) {
  const n = Math.round((x1 - x0) / .8), w = (x1 - x0) / n, D = .34, z = back + D / 2, cx = (x0 + x1) / 2, L = x1 - x0;
  wood.color(0x5a261d).box(cx, back + .012, 0, top, L, .02); wood.color(0x5c261d).box(cx, z - .01, 0, .1, L, D - .02); wood.color(MAHOGANY).box(cx, z + .005, top - .004, top + .03, L + .03, D + .02, 0, 1, true);
  for (let i = 0; i <= n; i++) upright(wood, MAHOGANY, x0 + i * w, z, 0, top, .028, D);
  const levels = Math.floor((top - .12) / .4);
  for (let lv = 0; lv < levels; lv++) {
    const y = .13 + lv * .4; wood.color(MAHOGANY).box(cx, z, y - .026, y, L, D - .01, 0, 1, true);
    for (let i = 0; i < n; i++) { vol.color(0xf2efe6).box(x0 + (i + .5) * w, back + D - .003, y - .022, y - .004, .09, .003); if (r() < .3) continue; const a = x0 + i * w + .03 + (r() < .3 ? r() * .25 : 0); books(vol, a, a + (w - .06) * (.22 + r() * .5), y, back + D - .06, 1, .2, .36, r); }
  }
}

/** 六人阅览桌：两张深红木台面拼成一张，灰钢方腿，中间一道挡板 */
export function readingTable(wood: ColoredMesher, steel: ColoredMesher, x: number, z: number) {
  for (const s of [-1, 1]) slab(wood, x + s * .801, z, .722, .76, 1.598, 1.3, .015, 0x8d4b39, 0x552a20);
  steel.color(0x9aa0a3);
  for (const s of [-1, 0, 1]) { for (const d of [-1, 1]) steel.box(x + s * 1.5, z + d * .5, 0, .722, .05, .075); steel.box(x + s * 1.5, z, .66, .722, .05, 1.0); steel.box(x + s * 1.5, z, .1, .14, .04, .95); }
  for (const d of [-1, 1]) steel.box(x, z + d * .5, .672, .722, 2.96, .03);
  wood.color(0x4a1f17).box(x, z, .28, .7, 2.94, .02);
}

/** 服务台与旁边的还书车 */
export function serviceDesk(wood: ColoredMesher, steel: ColoredMesher, vol: ColoredMesher, x: number, z: number, r: Rng) {
  steel.color(0x2f3337).box(x, z, 0, .09, 4.86, .58);
  wood.color(0xc49a66).box(x, z, .09, 1.05, 5, .68);
  // 正面竖向木格栅，朝向读者
  for (let i = 0; i < 62; i++) upright(wood, i % 3 ? 0xd9b27c : 0xcfa56d, x - 2.44 + i * .08, z - .352, .11, 1.03, .042, .024);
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

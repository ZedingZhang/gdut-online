// 图书馆阅览区的公共设施：柱、梁、入口感应门、检索机、自助借还机、沙发区、报刊架、新书架。位置让开桌椅和书架过道。
import { makeRng } from '../util/math';
import { Hall, type Piece } from './fit';
import { books, plant, slab } from './furniture';
import { COVERS, LIBRARY_CELLS } from './hallArt';
import type { Seat } from './room';

const DARK = 0x2f3437, OAK = 0xb98a58, DEEP = 0x8d623a;
export const LIBRARY_COLUMNS: [number, number][] = [[-6, -4.6], [-6, 4.4], [.6, -4.6], [.6, 4.4]];

/** 对开木框玻璃门，门外是走廊。贴在墙面上，宽 1.8 米 */
export function doubleDoor(p: Piece, wood = 0x7e392b, frame = 0x5c281e) {
  p.paint.color(0xaebfc2).box(0, .01, .02, 2.62, 1.8, .02); p.paint.color(0x8fa2a6).box(0, .021, .02, .9, 1.7, .002); p.paint.color(0xd6e0df).box(.2, .022, 1.7, 2.2, 1.1, .002);
  for (const s of [-1, 1]) { p.wood.color(frame).box(s * .93, .05, 0, 2.7, .1, .12); } p.wood.color(frame).box(0, .05, 2.6, 2.7, 1.96, .12, 0, 1, true); p.wood.box(0, .05, 2.2, 2.28, 1.8, .1, 0, 1, true);
  for (const s of [-1, 1]) {
    const c = s * .44; for (const e of [-1, 1]) p.wood.color(wood).box(c + e * .375, .06, .02, 2.19, .11, .045); p.wood.box(c, .06, .02, .3, .66, .045); p.wood.box(c, .06, 2.05, 2.19, .66, .045, 0, 1, true);
    p.steel.color(0xc4cacd).box(c, .085, .04, .24, .82, .006); p.glass.color(0xe3eeee).box(c, .06, .3, 2.05, .66, .008); p.paint.color(0x2c6a94).box(c, .066, 1.3, 1.34, .66, .003);
    p.steel.color(0xd4d9db).rod([s * .13, .85, .14], [s * .13, 1.5, .14], .014, 10); for (const y of [.92, 1.43]) p.steel.rod([s * .13, y, .08], [s * .13, y, .14], .009, 7);
    for (const y of [.3, 1.1, 1.95]) p.steel.rod([s * .875, y, .09], [s * .875, y + .1, .09], .011, 7);
  }
  p.paint.color(0x6f6a60).box(0, .5, .003, .012, 1.7, .8);
}
function sofa(p: Piece, w: number, hex: number, pillow: number) {
  const n = Math.max(1, Math.round((w - .3) / .66)), c = (w - .34) / n; for (const a of [-1, 1]) for (const b of [-1, 1]) p.wood.color(0x5d3d24).rod([a * (w / 2 - .1), 0, b * .28], [a * (w / 2 - .12), .14, b * .27], .018, 8, .024);
  p.cushion(hex, 0, .22, 0, w - .04, .18, .76); p.cushion(hex, 0, .56, -.32, w - .1, .62, .2); for (const s of [-1, 1]) p.cushion(hex, s * (w / 2 - .09), .4, .02, .18, .44, .78);
  for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * c; p.cushion(hex, u, .38, .06, c - .012, .17, .64); p.cushion(hex, u, .64, -.2, c - .02, .4, .17); }
  if (pillow) p.cushion(pillow, -w / 2 + .38, .61, -.06, .38, .34, .14); p.solid(0, 0, w, .8, .8);
}
function lowTable(p: Piece) {
  p.wood.color(DEEP).rod([0, .37, 0], [0, .405, 0], .46, 32); slabDisc(p, .46, .405, 0xc79a66); for (let i = 0; i < 3; i++) { const a = i * 2.094 + .4; p.wood.color(DEEP).rod([Math.cos(a) * .34, 0, Math.sin(a) * .34], [Math.cos(a) * .24, .37, Math.sin(a) * .24], .016, 8, .02); }
  p.sheet('cover10', -.12, .4125, .06, .2, .275, Math.PI / 2); p.paint.color(0xe9e4d8).box(-.12, .06, .405, .412, .204, .279); p.paint.color(0x8a5a40).rod([.2, .405, -.1], [.2, .49, -.1], .033, 14, .04); p.food.color(0x3a2013).disc(.2, -.1, .035, .478, 1, 14); p.solid(0, 0, .8, .8, .42);
}
const slabDisc = (p: Piece, r: number, y: number, hex: number) => p.wood.color(hex).disc(0, 0, r, y, 1, 32);
/** 斜面陈列架：几层斜搁板，封面朝外 */
function display(p: Piece, w: number, tiers: number, cols: number, head: string, first: number, step: number, seed: number) {
  const r = makeRng(seed), d = .4, top = .34 + tiers * .33; for (const s of [-1, 1]) p.paint.color(0xd5cfbc).box(s * (w / 2 + .012), 0, 0, top + .01, .024, d); p.paint.color(0xb9b3a0).box(0, -.02, 0, .09, w, d - .06); p.paint.box(0, -d / 2 + .01, .09, top, w, .02); p.wood.color(0x7a3529).box(0, 0, top + .005, top + .035, w + .07, d + .03, 0, 1, true);
  for (let i = 0; i < tiers; i++) {
    const y = .16 + i * .33, back = -.05, L = .3, a = .32; p.paint.color(0xd5cfbc).box(0, .06, y - .02, y, w, .25, 0, 1, true); p.paint.color(0xc6c0ac).box(0, .183, y, y + .028, w, .012);
    p.paint.color(0xcac4b0).quad([-w / 2, y, .16], [w / 2, y, .16], [w / 2, y + L * Math.cos(a), .16 - L * Math.sin(a)], [-w / 2, y + L * Math.cos(a), .16 - L * Math.sin(a)], [0, Math.sin(a), Math.cos(a)]);
    for (let j = 0; j < cols; j++) { if (r() < .08) continue; const u = (j - (cols - 1) / 2) * w / cols, v = .172 - .13 * Math.sin(a), cy = y + .13 * Math.cos(a) + .006; p.sheet('cover' + (first + (i * step + j) % (COVERS - first)), u + (r() - .5) * .012, cy, v, .18, .247, a); } void back;
  }
  p.paint.color(DARK).box(0, -d / 2 + .04, top + .03, top + .24, w * .72 + .03, .03, 0, 1, true); p.sheet(head, 0, top + .135, -d / 2 + .056, w * .72, Math.min(.19, w * .135)); p.solid(0, 0, w + .05, d, 1.25);
}
function borrowMachine(p: Piece) {
  p.paint.color(DARK).box(0, 0, 0, .08, .56, .44); p.cushion(0xeef1f2, 0, .55, 0, .62, .95, .5, p.paint, .1); p.paint.color(0x2b7cab).box(0, .252, .12, .16, .5, .004); p.paint.color(0xdfe4e6).box(0, .2, 1.02, 1.05, .62, .3, 0, 1, true); p.paint.color(0x3a4247).box(.02, .24, 1.05, 1.054, .34, .2);
  p.cushion(0xe4e8ea, 0, 1.36, -.08, .62, .62, .12, p.paint, .3); p.paint.color(0x121518).box(0, -.014, 1.12, 1.55, .54, .012); p.sheet('borrowUI', 0, 1.335, -.0072, .5, .375); p.paint.color(DARK).box(0, -.1, 1.7, 1.86, .66, .04, 0, 1, true); p.sheet('borrow', 0, 1.78, -.079, .64, .12);
  p.paint.color(0x24292c).box(.2, .256, .82, .92, .12, .01); p.paint.color(0x6fc6a4).box(.2, .262, .86, .88, .08, .003); p.solid(0, 0, .64, .52, 1.25);
}
function terminals(p: Piece) {
  slab(p.wood, 0, 0, .72, .75, 1.5, .55, .04, 0xc9a06c, DEEP); for (const s of [-1, 1]) p.steel.color(DARK).box(s * .66, 0, 0, .72, .04, .46); p.wood.color(OAK).box(0, -.22, .3, .72, 1.28, .02);
  for (const s of [-1, 1]) { const u = s * .36; p.paint.color(0x1c2023).box(u, -.08, .75, .762, .22, .16); p.paint.box(u, -.11, .76, .92, .04, .03); p.paint.box(u, -.085, .87, 1.2, .54, .03, 0, 1, true); p.sheet('opacUI', u, 1.035, -.0692, .5, .3125); p.paint.color(0x2b3034).box(u, .1, .75, .766, .4, .13); for (let i = 0; i < 4; i++) p.paint.color(0x4a5156).box(u, .055 + i * .03, .766, .769, .37, .022); p.paint.color(0x2b3034).box(u + .26, .11, .75, .772, .055, .09); }
  p.paint.color(DARK).box(0, -.2, 1.36, 1.56, 1.02, .03, 0, 1, true); for (const s of [-1, 1]) p.steel.color(0x8b9398).rod([s * .46, .75, -.2], [s * .46, 1.37, -.2], .011, 8); p.sheet('opac', 0, 1.46, -.184, 1.0, .1875); p.solid(0, 0, 1.5, .56, 1.25);
}
function gate(p: Piece) {
  p.paint.color(0x3b4348).box(0, 0, 0, .04, .16, .66); p.cushion(0xe6eaeb, 0, .78, 0, .055, 1.46, .56, p.paint, .4); p.paint.color(0x2b7cab).box(0, 0, 1.34, 1.38, .058, .4); for (const s of [-1, 1]) p.paint.color(0xb9c3c7).box(s * .0282, 0, .28, 1.2, .002, .36); p.solid(0, 0, .16, .66, 1.25, .3);
}
function stool(p: Piece) { p.paint.color(0x33607d).rod([0, .03, 0], [0, .33, 0], .2, 22, .155); p.paint.color(0x24282b).rod([0, 0, 0], [0, .05, 0], .205, 22); p.paint.color(0x2d3236).rod([0, .33, 0], [0, .36, 0], .16, 22); p.paint.disc(0, 0, .16, .36, 1, 22); p.solid(0, 0, .36, .36, .36, .3); }
function cart(p: Piece) {
  const r = makeRng(29); for (const s of [-1, 1]) { p.steel.color(0x6d8790).box(s * .42, 0, .13, 1.0, .025, .42); for (const d of [-.16, .16]) p.paint.color(0x22272a).rod([s * .4 - .015, .05, d], [s * .4 + .015, .05, d], .05, 12); }
  for (const y of [.24, .64]) { p.steel.color(0x7d969e).box(0, 0, y - .02, y, .84, .4, 0, 1, true); books(p.food, -.39, .32, y, .17, 1, .16, .34, r); books(p.food, -.39, .3, y, -.17, -1, .16, .34, r); } p.solid(0, 0, .88, .44, 1.0);
}
/** 方柱：米白挂板、灰色横带，四角包不锈钢条，柱顶一圈薄檐，面向过道的一侧挂着小屏 */
function column(p: Piece, H: number, screen: number) {
  const h = .36, faces: [number, number, number, number, number, number][] = [[-h, h, h, h, 0, 1], [h, h, h, -h, 1, 0], [h, -h, -h, -h, 0, -1], [-h, -h, -h, h, -1, 0]];
  for (const [ax, az, bx, bz, nx, nz] of faces) p.tile.quad([ax, 0, az], [bx, 0, bz], [bx, H, bz], [ax, H, az], [nx, 0, nz], [.08, 0, .38, H / 4.4]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.steel.color(0xc9cdcf).box(a * (h - .012), b * (h - .012), 0, H, .034, .034);
  p.paint.color(0xf6f4ee).box(0, 0, H - .07, H, 1.06, 1.06, 0, 1, true); p.solid(0, 0, .72, .72, 9, .7);
  if (screen) { p.paint.color(0x191b1d).box(screen * (h + .02), 0, 1.62, 1.98, .04, .58, 0, 1, true); p.paint.color(0xb3261e).box(screen * (h + .041), 0, 1.65, 1.95, .002, .53); p.paint.color(0xf6d9a8).box(screen * (h + .0425), 0, 1.85, 1.885, .001, .34); p.paint.color(0xeec7b0).box(screen * (h + .0425), 0, 1.76, 1.775, .001, .42); p.paint.box(screen * (h + .0425), 0, 1.71, 1.725, .001, .36); }
}
/** 立式饮水机：不锈钢机身，黑色出水格 */
function water(p: Piece) {
  p.paint.color(DARK).box(0, 0, 0, .06, .5, .34); p.steel.color(0xc6ccd0).box(0, 0, .06, 1.42, .54, .38, 0, 1, true); p.paint.color(0x17191b).box(0, .192, .84, 1.16, .44, .006); p.paint.box(0, .192, 1.2, 1.37, .46, .004); p.paint.color(0x6fc6e4).box(-.1, .195, 1.26, 1.32, .14, .002); p.paint.color(0xd8453a).disc(.12, .2, .001, 1.3, 1, 6);
  for (const u of [-.12, .12]) p.steel.color(0xe4e8ea).rod([u, 1.1, .21], [u, 1.03, .215], .011, 8); p.steel.color(0x9aa3a8).box(0, .24, .82, .84, .46, .12); p.steel.color(0xa7aeb2).box(0, .192, .12, .76, .46, .004); p.solid(0, 0, .56, .44, 1.42);
}
/** 过道上方的白色纵向格栅，夹着两对贯通的灯带 */
export const BAND = { x0: -1.1, x1: 2.3, lamps: [-.62, -.3, 1.5, 1.82] };
function baffles(p: Piece, D: number, H: number) {
  const { x0, x1, lamps } = BAND, n = Math.round((x1 - x0) / .16); p.paint.color(0xb9b8b2).box((x0 + x1) / 2, 0, H - .02, H - .008, x1 - x0, D - .02, 0, 1, true);
  for (let i = 0; i <= n; i++) { const x = x0 + i * .16; p.paint.color(0xf7f5ef).box(x, 0, H - (i % n ? .17 : .2), H - .01, i % n ? .035 : .06, D - .02, 0, 1, true); }
  for (const x of lamps) p.glow.box(x, 0, H - .178, H - .15, .07, D - .3, 0, 1, true);
}
function hanging(p: Piece, name: string, w: number, drop: number) { p.paint.color(0x24405a).box(0, 0, 0, .3, w, .05, 0, 1, true); p.sheet(name, 0, .15, .0265, w - .04, .28); for (const s of [-1, 1]) p.steel.color(0xb8bfc2).rod([s * w * .4, .3, 0], [s * w * .4, .3 + drop, 0], .006, 6); }

export function libraryHall(W: number, D: number, H: number, seats: Seat[]) {
  const h = new Hall(LIBRARY_CELLS), hd = D / 2, back = Math.PI, east = -Math.PI / 2;
  for (const [x, z] of LIBRARY_COLUMNS) h.put(x, z, 0, p => column(p, H, x > 0 ? -1 : 0)); h.put(0, 0, 0, p => baffles(p, D, H)); h.put(11.78, 7.4, east, water);
  for (const s of [-1, 1]) h.put(-2 + s * .8, 8.3, 0, gate);
  h.put(-4.75, hd - .22, back, p => display(p, 1.7, 4, 7, 'mags', 9, 5, 5)); h.put(.35, hd - .28, back, borrowMachine); h.put(1.85, hd - .3, back, terminals); h.put(11.74, 3.95, east, p => display(p, 1.5, 3, 6, 'newbook', 0, 4, 9));
  // 靠窗的沙发区，铺一块地毯
  h.put(-9.55, 6.75, 0, p => { p.cloth.color(0x666a66).box(0, 0, .002, .013, 4.1, 3.3); p.cloth.color(0xb7ab92).box(0, 0, .0125, .0145, 3.8, 3.0); p.cloth.color(0x7b7f78).box(0, 0, .014, .016, 3.7, 2.9); });
  h.put(-9.4, 5.5, 0, p => sofa(p, 1.75, 0x8a9a8e, 0xc98a4a)); h.put(-9.4, 8.05, back, p => sofa(p, 1.75, 0x8a9a8e, 0x3f6276)); h.put(-11.05, 6.78, Math.PI / 2, p => sofa(p, .94, 0xb79468, 0)); h.put(-9.4, 6.78, 0, lowTable);
  h.put(8.5, -4.95, .4, stool); h.put(4.2, -.6, 0, stool); h.put(1.75, 1.6, Math.PI / 2, cart);
  // 服务台背后的木格栅墙
  h.put(6.8, hd, back, p => { const w = 5.7, n = 40; p.wood.color(0xa87b4a).box(0, .01, 0, 3.4, w, .02); for (let i = 0; i < n; i++) p.upright(i % 3 ? 0xdcb680 : 0xd2a971, (i - (n - 1) / 2) * w / n, .036, .1, 3.36, w / n - .042, .032, 0, 1, true); p.wood.color(DEEP).box(0, .03, 0, .1, w, .06); p.wood.color(DEEP).box(0, .035, 3.36, 3.42, w + .06, .08, 0, 1, true); });
  for (const [x, z, name] of [[-1.95, 3.55, 'areaA'], [5.8, 4.1, 'areaB']] as const) { h.put(x, z, 0, p => hanging(p, name, 1.95, H - 3.2 - .3), 3.2); h.put(x, z, back, p => p.sheet(name, 0, .15, .0265, 1.91, .28), 3.2); }
  h.put(-.55, hd, back, p => { p.paint.color(0x2a3034).box(0, .03, -.01, .19, .74, .06, 0, 1, true); p.sheet('exit', 0, .09, .0615, .7, .175); }, 2.3);
  // 每个座位右前方一枚座位号
  seats.slice(0, 36).forEach((s, i) => h.put(s.x, s.z, s.rot + Math.PI, p => p.sheet('seat' + i, .4, .7612, -.37, .075, .033, Math.PI / 2)));
  h.put(0, 0, 0, p => { const r = makeRng(6); for (const [x, z, k] of [[-11.35, 9.35, 1.25], [3.35, 9.4, 1.05], [11.4, 5.35, 1.15]]) { plant(p.food, x, z, k, r); p.solids.push([x, z, .4, .4, .9]); p.blobs.push([x, z, .9, .9]); } });
  return h;
}

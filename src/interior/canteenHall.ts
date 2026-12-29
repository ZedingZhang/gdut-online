// 饭堂大厅的公共设施：柱、梁、餐具台、例汤、饮料柜、洗手台、餐盘回收、地贴。位置让开住户的行走路线和座位。
import { makeRng } from '../util/math';
import { dishAt, PANS } from './canteenView';
import { chunk } from './dishes';
import { Hall, type Piece } from './fit';
import { plant } from './furniture';
import { CANTEEN_CELLS } from './hallArt';

const STEEL = 0xc6ccd0, SEAM = 0x868d92, DARK = 0x33383c, TRAY = 0xa9bbc2;
export const CANTEEN_COLUMNS: [number, number][] = [[-5.1, 1.55], [4.3, 1.55]];

/** 不锈钢柜体：内收踢脚、门缝、拉手、台面 */
function cabinet(p: Piece, w: number, d: number, h: number, doors: number) {
  p.paint.color(DARK).box(0, -.02, 0, .1, w - .06, d - .08); p.steel.color(STEEL).box(0, 0, .1, h - .04, w, d); p.steel.color(0xd8dde0).box(0, 0, h - .04, h, w + .04, d + .04, 0, 1, true);
  for (let i = 0; i <= doors; i++) p.steel.color(SEAM).box(-w / 2 + .01 + i * (w - .02) / doors, d / 2 + .001, .12, h - .06, .008, .006);
  for (let i = 0; i < doors; i++) p.steel.color(0xe2e6e8).rod([-w / 2 + (i + .5) * w / doors - .06, h - .13, d / 2 + .025], [-w / 2 + (i + .5) * w / doors + .06, h - .13, d / 2 + .025], .007, 7);
}
function trays(p: Piece, u: number, v: number, y: number, n: number) { for (let i = 0; i < n; i++) { const o = .004 * Math.sin(i * 7.3); p.steel.color(i % 2 ? TRAY : 0x94a8b0).box(u + o, v - o, y + i * .021, y + .013 + i * .021, .426, .298); } const t = y + n * .021 - .008; for (const s of [-1, 1]) { p.steel.color(0xc7d2d4).box(u + s * .207, v, t, t + .014, .012, .298); p.steel.box(u, v + s * .143, t, t + .014, .414, .012); } p.steel.box(u + .05, v, t, t + .012, .009, .28); }
function bowls(p: Piece, u: number, v: number, y: number, n: number, R = .075) { for (let i = 0; i < n; i++) p.paint.color(i % 2 ? 0xefece4 : 0xfaf8f2).rod([u, y + i * .019, v], [u, y + .034 + i * .019, v], R * .62, 14, R); p.paint.color(0xe2ddd0).disc(u, v, R * .8, y + .02 + (n - 1) * .019, 1, 14); }
/** 立杆撑起的横牌 */
function header(p: Piece, name: string, w: number, h: number, y: number, v: number, foot: number) { for (const s of [-1, 1]) p.steel.color(0xaeb5b9).rod([s * (w / 2 - .06), foot, v], [s * (w / 2 - .06), y, v], .013, 8); p.paint.color(0x3a4146).box(0, v, y - .02, y + h + .02, w + .04, .04, 0, 1, true); p.sheet(name, 0, y + h / 2, v + .0215, w, h); }

function trayStation(p: Piece) {
  const r = makeRng(3); cabinet(p, 1.7, .56, .88, 3); trays(p, -.56, .02, .88, 11); trays(p, -.08, .02, .88, 7);
  for (const [u, kind] of [[.3, 0], [.48, 1], [.66, 0]] as const) {
    for (const s of [-1, 1]) { p.steel.color(STEEL).box(u + s * .078, .02, .88, 1.02, .006, .3); p.steel.box(u, .02 + s * .15, .88, 1.02, .16, .006); }
    for (let i = 0; i < 26; i++) { const x = u + (r() - .5) * .12, z = .02 + (r() - .5) * .22, l = .12 + r() * .03; if (kind) p.paint.color(i % 2 ? 0x8a5a38 : 0x6f4528).rod([x, .9, z], [x + (r() - .5) * .03, .9 + l + .08, z + .03], .0036, 5); else { p.steel.color(0xe4e8ea).rod([x, .9, z], [x + (r() - .5) * .03, .9 + l, z + .02], .004, 5); p.steel.rod([x + .005, .9 + l, z + .02], [x + .01, .93 + l, z + .026], .012, 7, .006); } }
  }
  header(p, 'tray', 1.24, .23, 1.62, -.22, .88); p.solid(0, 0, 1.74, .6, 1.2);
}
function soup(p: Piece) {
  cabinet(p, 1.15, .56, .8, 2);
  p.steel.color(0xc2c8cc).rod([-.2, .8, 0], [-.2, 1.2, 0], .2, 26); p.steel.color(0x8d959a).rod([-.2, 1.18, 0], [-.2, 1.205, 0], .21, 26); p.steel.disc(-.2, 0, .21, 1.205, 1, 26); p.food.color(0xc99a4e).disc(-.2, 0, .185, 1.2065, 1, 24);
  const r = makeRng(8); for (let i = 0; i < 34; i++) { const a = r() * 6.3, d = .16 * Math.sqrt(r()); chunk(p.food, -.2 + Math.cos(a) * d, 1.208, Math.sin(a) * d, .024, .006, .015, [0x4f7f36, 0xe07a30, 0xf0e0b0, 0xe9c65a][i % 4], r, .4); }
  for (const s of [-1, 1]) { p.steel.color(0xaab1b5).rod([-.2 + s * .2, 1.06, -.05], [-.2 + s * .245, 1.06, -.05], .008, 7); p.steel.rod([-.2 + s * .2, 1.06, .05], [-.2 + s * .245, 1.06, .05], .008, 7); p.steel.rod([-.2 + s * .245, 1.06, -.055], [-.2 + s * .245, 1.06, .055], .009, 7); }
  p.steel.color(0xdfe3e5).rod([-.16, 1.2, .05], [-.02, 1.42, .16], .007, 7); bowls(p, .22, .08, .8, 12); bowls(p, .4, .08, .8, 9); bowls(p, .31, -.1, .8, 14);
  header(p, 'soup', 1.0, .19, 1.66, -.23, .8); p.solid(0, 0, 1.2, .6, 1.2); p.steam.push([-.2, 1.2, 0, .34]);
}
function fridge(p: Piece, k: number) {
  const w = .72, d = .64, h = 1.96, r = makeRng(50 + k); p.paint.color(0xdfe4e6);
  for (const s of [-1, 1]) p.paint.box(s * (w / 2 - .02), 0, .06, h, .04, d); p.paint.box(0, -d / 2 + .02, .06, h, w, .04); p.paint.box(0, 0, .06, .3, w, d, 0, 1, true); p.paint.box(0, 0, h - .26, h, w, d, 0, 1, true); p.paint.color(DARK).box(0, 0, 0, .06, w - .06, d - .06);
  for (let i = 0; i < 7; i++) p.paint.color(0x99a1a6).box(0, d / 2 + .002, .1 + i * .024, .11 + i * .024, w - .14, .004);
  p.sheet('drink', 0, h - .13, d / 2 + .003, w - .03, .125); for (const s of [-1, 1]) p.glow.box(s * (w / 2 - .055), d / 2 - .06, .34, h - .3, .018, .018);
  const hue = [0xb8352b, 0xe39a2e, 0x4f8f4a, 0x9fc3d6, 0x3f6f9e, 0xe8e2d2, 0x7a4630, 0xd9c44a];
  for (let s = 0; s < 5; s++) {
    const y = .33 + s * .272; p.steel.color(0xe8ecee).box(0, 0, y - .012, y, w - .08, d - .1, 0, 1, true); p.paint.color(0xf6f2e6).box(0, d / 2 - .048, y - .03, y, w - .1, .003);
    for (let i = 0; i < 8; i++) { const c = hue[(Math.floor(i / 2) + s * 3 + k * 5) % 8], can = (s + k) % 3 === 2; for (const z of [.2, .1]) { if (z < .2 && r() < .3) continue; const u = -.273 + i * .078; if (can) { p.food.color(c).rod([u, y, z], [u, y + .115, z], .03, 9); p.steel.color(0xdadfe1).rod([u, y + .115, z], [u, y + .122, z], .03, 9, .025); p.steel.disc(u, z, .026, y + .12, 1, 9); } else { p.food.color(c).rod([u, y, z], [u, y + .13, z], .03, 9); p.food.rod([u, y + .13, z], [u, y + .172, z], .03, 9, .013); p.paint.color(0xf3f0e8).rod([u, y + .05, z], [u, y + .1, z], .0306, 9); p.paint.color(i % 3 ? 0xf4f4f2 : 0x2f5f86).rod([u, y + .17, z], [u, y + .194, z], .014, 7); p.paint.disc(u, z, .014, y + .194, 1, 7); } } }
  }
  const f = d / 2 + .012; for (const s of [-1, 1]) p.steel.color(0x3b4247).box(s * (w / 2 - .02), f, .3, h - .26, .035, .024); for (const y of [.3, h - .295]) p.steel.box(0, f, y, y + .035, w, .024, 0, 1, true); p.glass.color(0xdceaee).box(0, f, .33, h - .29, w - .06, .006); p.steel.color(0xd5dadd).rod([w / 2 - .06, .85, f + .04], [w / 2 - .06, 1.25, f + .04], .011, 8);
  p.solid(0, 0, w, d + .02, 1.2);
}
function sinks(p: Piece) {
  const w = 3, d = .5; p.tile.box(0, -.02, .1, .72, w, d - .06, 0, .8); p.paint.color(DARK).box(0, -.04, 0, .1, w - .04, d - .1);
  p.steel.color(0xcfd5d8).box(0, d / 2 - .02, .7, .86, w + .04, .04); p.steel.box(0, -d / 2 + .05, .7, .86, w + .04, .1); for (const s of [-1, 1]) p.steel.box(s * w / 2, 0, .7, .86, .04, d); p.steel.color(0x9aa3a8).box(0, 0, .7, .735, w, d - .06);
  for (let i = 0; i < 4; i++) {
    const u = -1.12 + i * .747; p.steel.color(0xe6eaec).rod([u, .86, -.17], [u, 1.08, -.17], .013, 9); p.steel.rod([u, 1.08, -.17], [u, 1.1, -.04], .012, 9); p.steel.rod([u, 1.1, -.04], [u, 1.05, -.03], .013, 9); p.steel.rod([u + .03, .97, -.17], [u + .08, .985, -.17], .008, 7); p.paint.color(0x2b3034).disc(u, 0, .028, .7365, 1, 10);
    if (i < 3) { const q = u + .37; p.paint.color(0xeef1ee).box(q, -.18, .86, .98, .06, .05); p.paint.color(0x6fae9a).box(q, -.155, .88, .94, .045, .003); p.steel.color(0xc9ced1).rod([q, .98, -.18], [q, 1.02, -.15], .006, 6); }
  }
  p.steel.color(0x8b9398).box(0, -.238, 1.2, 1.96, w, .02); p.steel.color(0xdfeaec).box(0, -.226, 1.22, 1.94, w - .04, .006); for (const s of [-.75, 0, .75]) p.steel.color(0x8b9398).box(s, -.222, 1.2, 1.96, .012, .004);
  p.sheet('wash', 0, 2.16, -.236, 1.5, .28); p.paint.color(0xf1f1ee).box(1.68, -.17, 1.2, 1.5, .26, .14); p.paint.color(0xffffff).box(1.68, -.12, 1.16, 1.21, .18, .012);
  bin(p, 1.72, 0, 0x5a6a72); p.solid(0, 0, w + .06, d, 1.1);
}
function bin(p: Piece, u: number, v: number, hex: number) { p.paint.color(hex).rod([u, 0, v], [u, .52, v], .14, 18, .17); p.paint.color(0x2c3236).rod([u, .52, v], [u, .56, v], .176, 18); p.paint.disc(u, v, .15, .545, 1, 18); p.paint.color(0xe7ebec).rod([u, .5, v], [u, .525, v], .172, 18, .176); }
/** 餐盘回收台。正面与旧台面同位置，住户放盘的高度不变 */
function giveBack(p: Piece) {
  const w = 2.2, d = .8; p.paint.color(DARK).box(0, -.02, 0, .1, w - .06, d - .08); p.steel.color(STEEL).box(0, 0, .1, .94, w, d); p.steel.color(0xd8dde0).box(0, .02, .94, .99, w + .07, d + .08, 0, 1, true);
  for (let i = 0; i <= 4; i++) p.steel.color(SEAM).box(-w / 2 + .01 + i * (w - .02) / 4, d / 2 + .001, .12, .92, .008, .006);
  // 残渣口：胶圈围着的圆洞
  p.paint.color(0x1d2022).disc(-.68, .1, .15, .9915, 1, 22); p.paint.color(0x3d4347); for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, b = a + Math.PI / 10; p.paint.rod([-.68 + .16 * Math.cos(a), .998, .1 + .16 * Math.sin(a)], [-.68 + .16 * Math.cos(b), .998, .1 + .16 * Math.sin(b)], .016, 6); }
  p.sheet('slop', -.68, .72, d / 2 + .006, .44, .083); trays(p, .68, -.02, .99, 7); bowls(p, .22, -.2, .99, 8, .07); bowls(p, .05, -.18, .99, 5, .07);
  for (const s of [-1, 1]) { p.steel.color(0xaeb5b9).box(s * (w / 2 - .03), -.34, .99, 2.36, .05, .05); } p.paint.color(0x2d5556).box(0, -.34, 2.0, 2.36, w, .07, 0, 1, true); p.sheet('back', 0, 2.18, -.303, 1.72, .323);
  // 台后是洗碗间，门口垂着透明软帘
  p.paint.color(0x59646a).box(0, -.74, .99, 2.0, w - .56, .02); for (let i = 0; i < 13; i++) p.glass.color(i % 2 ? 0xd2e2e4 : 0xbfd6da).box(-w / 2 + .12 + i * .163, -.36 - (i % 2) * .012, 1.14, 2.0, .15, .005, (i % 3 - 1) * .06);
  p.solid(0, 0, w, d, 1.3, .6);
}
function rack(p: Piece) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) { p.steel.color(0xb4bbbf).box(a * .26, b * .2, .1, 1.62, .025, .025); p.paint.color(0x2a2e31).rod([a * .26 - .014, .05, b * .2], [a * .26 + .014, .05, b * .2], .05, 12); }
  for (let i = 0; i < 9; i++) { const y = .22 + i * .155; for (const s of [-1, 1]) p.steel.color(0x9da5aa).box(s * .235, 0, y - .01, y, .03, .4); if (i % 4 !== 2) trays(p, 0, .01, y, 1 + (i * 5) % 3); }
  p.steel.color(0xb4bbbf).box(0, 0, 1.6, 1.625, .545, .425, 0, 1, true); p.solid(0, 0, .56, .44, 1.62);
}
/** 包橡木的方柱，四角嵌通高的灯条，高处挂电视，正面贴提示 */
function column(p: Piece, H: number) {
  const h = .29, top = H - .16; p.steel.color(0xaab1b5).box(0, 0, 0, .12, .56, .56);
  p.upright(0xe0b67a, 0, 0, .12, top, h * 2, h * 2 - .1); p.upright(0xe0b67a, 0, 0, .12, top, h * 2 - .1, h * 2);
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.glow.box(a * (h - .028), b * (h - .028), .16, top, .046, .046);
  for (const y of [1.16, 2.24, 3.3]) p.wood.color(0x9a7142).box(0, 0, y, y + .008, h * 2 + .002, h * 2 - .1); p.paint.color(0xf6f4ee).box(0, 0, top - .02, H, .74, .74, 0, 1, true); p.solid(0, 0, .58, .58, 9, .7); face(p, 'save');
}
/** 柱子的一面：提示牌在下，电视在上 */
function face(p: Piece, card: string) {
  p.paint.color(0x6d6256).box(0, .297, 1.34, 1.92, .4, .012); p.sheet(card, 0, 1.63, .3045, .37, .555);
  p.paint.color(0x15181b).box(0, .36, 2.46, 3.06, 1.02, .05, 0, 1, true); p.paint.box(0, .32, 2.66, 2.86, .24, .06); p.sheet('menu', 0, 2.76, .3865, .97, .545);
}
/** 柱旁的立式空调 */
function cabinetAir(p: Piece) {
  p.paint.color(0x9da3a6).box(0, 0, 0, .05, .46, .34); p.cushion(0xf3f4f2, 0, .95, 0, .52, 1.8, .38, p.paint, .12); p.paint.color(0x23272a).box(0, .191, 1.42, 1.7, .4, .004); for (let i = 0; i < 6; i++) p.paint.color(0xe2e4e2).box(0, .196, 1.445 + i * .043, 1.457 + i * .043, .39, .014);
  p.paint.color(0x1a1d1f).box(0, .191, 1.24, 1.32, .2, .003); p.paint.color(0x7fe0c4).box(0, .193, 1.265, 1.295, .07, .002); for (let i = 0; i < 9; i++) p.paint.color(0xb7bcbd).box(0, .191, .2 + i * .045, .212 + i * .045, .38, .003); p.solid(0, 0, .54, .42, 1.85);
}
/** 圆角矩形，逆时针 */
const round = (x: number, z: number, hx: number, hz: number, r: number) => { const o: number[] = []; for (const [a, b, k] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 6; i++) { const t = (k + i / 6) * Math.PI / 2; o.push(x + a * (hx - r) + Math.cos(t) * r, z + b * (hz - r) + Math.sin(t) * r); } return Float32Array.from(o); };
/** 吊顶：黑色凹槽把白色石膏板分成一块块，每块中间一张圆角发光膜，四角有筒灯。灯位同时交给地面倒影 */
export const CEILING = { px: 4.7, ox: -.4, sx: 1.55, pz: 3.9, oz: -.4, sz: .72 };
function ceiling(p: Piece, W: number, D: number, H: number) {
  const { px, ox, sx, pz, oz, sz } = CEILING, front = -6.92, hw = W / 2, hd = D / 2, y = H - .16, m = .3;
  p.paint.color(0x1b1c1e).box(0, (front + hd) / 2, H - .012, H - .002, W - .02, hd - front - .02, 0, 1, true);
  const slabAt = (x0: number, x1: number, z0: number, z1: number) => { if (x1 - x0 > .05 && z1 - z0 > .05) p.paint.color(0xffffff).box((x0 + x1) / 2, (z0 + z1) / 2, y, H - .01, x1 - x0, z1 - z0, 0, 1, true); };
  for (let i = -3; i <= 3; i++) for (let j = -2; j <= 3; j++) {
    const x = ox + i * px, z = oz + j * pz; slabAt(Math.max(-hw, x - px / 2 + m), Math.min(hw, x + px / 2 - m), Math.max(front, z - pz / 2 + m), Math.min(hd, z + pz / 2 - m));
    if (Math.abs(x) + sx > hw || z - sz < front || z + sz > hd) continue;
    p.paint.color(0xc9c8c2).flat([round(x, z, sx + .035, sz + .035, .335)], y - .002, 1, false); p.glow.flat([round(x, z, sx, sz, .3)], y - .005, 1, false);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { p.steel.color(0xd9dcdd).disc(x + a * 1.86, z + b * 1.2, .075, y - .003, -1, 14); p.glow.flat([round(x + a * 1.86, z + b * 1.2, .05, .05, .05)], y - .006, 1, false); }
  }
}
/** 木格栅里嵌着的标语 */
function slogan(p: Piece) {
  p.wood.color(0x7a4b2c).box(0, .02, 0, 1.02, 6.6, .04, 0, 1, true); p.sheet('slogan', 0, .51, .0415, 5.2, .82); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) p.wood.color(0xb98150).box(s * (2.72 + i * .11), .055, .03, .99, .06, .04, 0, 1, true); for (const y of [0, 1.0]) p.wood.color(0x9a6338).box(0, .05, y, y + .03, 6.66, .1, 0, 1, true); p.glow.box(0, .085, 1.034, 1.046, 6.3, .02);
}
function television(p: Piece) { p.paint.color(0x15181b).box(0, .04, 0, .74, 1.27, .05, 0, 1, true); p.paint.box(0, .01, .25, .5, .3, .05); p.sheet('menu', 0, .37, .0665, 1.21, .68); }

export function canteenHall(W: number, D: number, H: number) {
  const h = new Hall(CANTEEN_CELLS), hw = W / 2, hd = D / 2;
  CANTEEN_COLUMNS.forEach(([x, z]) => { h.put(x, z, Math.PI, p => column(p, H)); h.put(x, z, 0, p => face(p, 'hygiene')); h.put(x + .6, z, 0, cabinetAir); });
  h.put(0, 0, 0, p => ceiling(p, W, D, H));
  const east = -Math.PI / 2; h.put(12.2, -4.5, east, giveBack); h.put(12.66, -2.86, east, rack); h.put(12.68, -1.2, east, trayStation); h.put(12.68, .55, east, soup); h.put(12.64, 1.95, east, p => fridge(p, 0)); h.put(12.64, 2.71, east, p => fridge(p, 1));
  h.put(hw, 1.0, east, slogan, 2.2); h.put(hw, 5.6, east, television, 1.6); h.put(-5, hd - .26, Math.PI, sinks);
  h.put(0, 0, 0, p => { bin(p, 6.7, hd - .24, 0x4f7f8a); bin(p, 7.1, hd - .24, 0x7a8a52); const r = makeRng(4); plant(p.food, 12.34, 8.42, 1.2, r); plant(p.food, -12.4, 8.4, 1.15, r); p.blobs.push([12.34, 8.42, .9, .9], [-12.4, 8.4, .9, .9], [6.9, hd - .24, .9, .5]); p.solids.push([12.45, 8.45, .4, .4, .9], [-12.4, 8.4, .4, .4, .9], [6.9, hd - .24, .8, .36, .56]); });
  h.put(2.35, hd, Math.PI, p => { p.paint.color(0x2a3034).box(0, .03, -.01, .19, .74, .06, 0, 1, true); p.sheet('exit', 0, .09, .0615, .7, .175); }, 2.4);
  // 菜盆前的价签，夹在防护玻璃上
  PANS.forEach((n, i) => { for (let t = 0; t < n; t++) h.put(-9 + i * 5.6 - 2 + t * .8, -6.588, 0, p => { p.paint.color(0xd9dddf).box(0, 0, 1.325, 1.335, .06, .02); p.sheet('tag' + dishAt(i, t), 0, 1.27, .004, .22, .11); }); });
  // 排队地贴，朝着档口走时正着读
  for (let i = 0; i < 4; i++) h.put(-9 + i * 5.6, -5.42, 0, p => p.sheet('queue', 0, .006, 0, 1.7, .255, Math.PI / 2));
  return h;
}

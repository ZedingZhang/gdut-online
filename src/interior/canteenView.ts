// 饭堂的陈设：档口、保温菜盆、煮面炉、烧腊橱窗、砂锅蒸笼、后厨墙、餐桌上的筷筒和纸巾。座位和取餐位置由 Room 决定。
import { ColoredMesher } from '../world/geo';
import { makeRng, type Rng } from '../util/math';
import { bird, charSiu, claypot, crispyPork, dish, dishCount, noodleTop, steamer } from './dishes';

/** 各档口的菜盆数。粉面档、烧腊档和风味档右侧让给煮面炉、烧腊橱窗和砂锅蒸笼 */
export const PANS = [3, 3, 6, 3];
export const dishAt = (stall: number, pan: number) => (stall * 2 + pan) % dishCount;
export interface Stall { x: number; z: number; L: number; accent: number }

export function serveStalls(stalls: Stall[], H: number, back: number) {
  const body = new ColoredMesher(), steel = new ColoredMesher(), glass = new ColoredMesher(), food = new ColoredMesher(), wood = new ColoredMesher(), steam: { x: number; y: number; z: number; w: number }[] = [], r = makeRng(61);
  for (const [stall, { x, z, L, accent }] of stalls.entries()) {
    const front = z + .4, pans = PANS[stall % 4], end = pans < 6 ? x - 2 + pans * .8 - .4 : x + L / 2;
    // 台体：踢脚内收、不锈钢面板分缝、一条主色
    body.color(0x3b3f43).box(x, z, 0, .1, L - .06, .68);
    steel.color(0xc3c8cb).box(x, z, .1, .9, L, .8);
    for (let i = 0; i <= 5; i++) steel.color(0x8b9196).box(x - L / 2 + .02 + i * (L - .04) / 5, front + .003, .12, .88, .012, .008);
    body.color(accent).box(x, front + .006, .5, .74, L - .01, .012); body.color(0xf1ece0).box(x, front + .007, .47, .497, L - .01, .012);
    // 台面在菜盆四周留边
    steel.color(0xd7dbdd).box(x, z + .36, .9, .955, L + .04, .24); steel.box(x, z - .4, .9, .955, L + .04, .16);
    for (let t = 0; t <= pans; t++) steel.box(x - 2.4 + t * .8, z - .04, .9, .955, t % 6 ? .13 : .24, .56);
    if (pans < 6) steel.box((end + x + L / 2 + .02) / 2, z - .04, .9, .955, x + L / 2 + .02 - end, .56);
    for (let t = 0; t < pans; t++) {
      const px = x - 2 + t * .8;
      steel.color(0xeef0f1);
      for (const s of [-1, 1]) { steel.box(px + s * .33, z - .04, .952, .966, .022, .58); steel.box(px, z - .04 + s * .28, .952, .966, .66, .022); }
      body.color(0x6f767a).box(px, z - .04, .86, .872, .66, .56);
      dish(food, dishAt(stall, t), px, z - .04, .63, .53, .905, r); if (t % 2 === 0) steam.push({ x: px, y: .97, z: z - .06, w: .42 });
      // 勺子搁在盆沿
      const s = t % 2 ? 1 : -1;
      steel.color(0xdfe3e5).rod([px + s * .12, .945, z - .02], [px + s * .2, 1.07, z - .4], .007, 6); steel.rod([px + s * .12, .93, z - .02], [px + s * .12, .955, z - .02], .034, 10, .046);
    }
    // 托盘滑轨
    steel.color(0xd4d8da);
    for (const d of [.1, .17, .24]) steel.rod([x - L / 2 + .05, .845, front + d], [x + L / 2 - .05, .845, front + d], .011, 8);
    for (let i = 0; i < 4; i++) { const u = x - L / 2 + .3 + i * (L - .6) / 3; steel.box(u, front + .13, .805, .835, .025, .27); }
    // 防护玻璃与上层搁板，立柱落在台面上
    const zf = z + .4, zb = z + .1, top = 1.44, g0 = x - L / 2 + .06, g1 = pans < 6 ? end - .02 : x + L / 2 - .06, gl = g1 - g0, gn = pans < 6 ? 2 : 3;
    for (let i = 0; i <= gn; i++) { const u = g0 + i * gl / gn; steel.color(0xc9ced1).rod([u, .955, zf], [u, top, zf], .012, 8); steel.rod([u, top, zf], [u, top, zb], .01, 8); }
    steel.rod([g0, top, zf], [g1, top, zf], .011, 8);
    glass.color(0xffffff).box((g0 + g1) / 2, zf - .005, 1.0, top - .02, gl - .02, .008); glass.box((g0 + g1) / 2, (zf + zb) / 2, top + .008, top + .016, gl + .02, .34, 0, 1, true);
    if (stall % 4 === 0) boiler(steel, body, food, steam, x + 1.1, z - .02, r); else if (stall % 4 === 1) roast(steel, body, food, glass, wood, x + 1.1, z, r); else if (stall % 4 === 3) clayAndBamboo(steel, body, food, wood, steam, x + 1.1, z - .02, r);
    // 刷卡机
    body.color(0x24272b).box(x + L / 2 - .3, z + .38, .955, 1.0, .13, .16); body.box(x + L / 2 - .3, z + .36, 1.0, 1.13, .15, .035); body.color(0x7fd0b4).box(x + L / 2 - .3, z + .379, 1.03, 1.1, .11, .003);
    // 灯箱下的保温灯
    for (const d of pans < 6 ? [-1.6, -.4] : [-1.6, 0, 1.6]) { steel.color(0x74797d).rod([x + d, 2.55, z - .05], [x + d, 2.06, z - .05], .006, 6); steel.color(0xb0774a).rod([x + d, 1.95, z - .05], [x + d, 2.07, z - .05], .11, 16, .03); body.color(0xfff1cf).disc(x + d, z - .05, .001, 1.95, 1, 6); }
    // 后厨：置物架、碗碟、锅、调料
    const w = back + .16;
    for (const y of [1.42, 1.0]) {
      steel.color(0xc2c7ca).box(x, w, y, y + .022, L - .5, .3, 0, 1, true);
      let u = x - L / 2 + .45;
      while (u < x + L / 2 - .45) {
        const k = r();
        if (k < .34) { for (let i = 0, n = 4 + Math.floor(r() * 7); i < n; i++) body.color(i % 2 ? 0xf0eee8 : 0xdedbd2).rod([u, y + .022 + i * .017, w], [u, y + .037 + i * .017, w], .06, 14, .088); u += .23; }
        else if (k < .6) { const q = .09 + r() * .05; steel.color(0xaeb4b8).rod([u, y + .022, w], [u, y + .022 + q * 1.5, w], q, 16); steel.color(0x8e959a).rod([u, y + .022 + q * 1.5, w], [u, y + .035 + q * 1.5, w], q + .006, 16, q * .8); steel.disc(u, w, q * .8, y + .035 + q * 1.5, 1, 16); steel.rod([u, y + .035 + q * 1.5, w], [u, y + .06 + q * 1.5, w], .014, 8); u += q * 2 + .1; }
        else if (k < .82) { for (let i = 0; i < 3; i++) { body.color([0x5a2d1c, 0xc28a3a, 0xa53227][i]).rod([u + i * .085, y + .022, w], [u + i * .085, y + .19, w], .03, 10); body.color(0xe8e4da).rod([u + i * .085, y + .19, w], [u + i * .085, y + .235, w], .013, 8); } u += .32; }
        else u += .16;
      }
    }
    steel.color(0xbcc2c5).box(x, w + .05, .82, .86, L - .3, .42); for (const s of [-1, 0, 1]) steel.box(x + s * (L / 2 - .2), w + .05, 0, .82, .045, .4); steel.box(x, w + .05, .2, .225, L - .3, .4);
    for (let i = 0; i < 3; i++) { const u = x - 1.5 + i * 1.5; steel.color(0xaab0b4).rod([u, .86, w + .04], [u, .97, w + .04], .15, 18); }
  }
  // 档口之间的隔墙，连同招牌上方的吊墙，把后厨与餐厅分开
  const xs = [...stalls.slice(1).map((s, i) => (s.x + stalls[i].x) / 2), stalls[0].x - 2.95, stalls[stalls.length - 1].x + 2.95], z = stalls[0].z;
  for (const x of xs) { body.color(0x4a4542).box(x, (back + z - .1) / 2, 0, H, .26, z - .1 - back); body.color(0x3a3532).box(x, z - .09, 0, 2.55, .28, .02); }
  return { geo: { body: body.build(), steel: steel.build(), glass: glass.build(), food: food.build(), wood: wood.build() }, steam };
}
type M = ColoredMesher; type Puffs = { x: number; y: number; z: number; w: number }[];
/** 煮面炉：两口沸水、长柄笊篱、一锅汤底，旁边备着碗和面饼 */
function boiler(steel: M, body: M, food: M, steam: Puffs, x: number, z: number, r: Rng) {
  steel.color(0xc9ced1).box(x - .28, z, .955, 1.16, .92, .5); steel.color(0xdde1e3).box(x - .28, z, 1.16, 1.175, .95, .53, 0, 1, true);
  for (const s of [-1, 1]) {
    const u = x - .28 + s * .22; steel.color(0xeef1f2).rod([u, 1.172, z + .02], [u, 1.185, z + .02], .185, 22); body.color(0x8f9a94).disc(u, z + .02, .172, 1.187, 1, 22); body.color(0x2b2f32).rod([u, 1.05, z + .25], [u, 1.05, z + .275], .024, 12); body.color(0x4a5054).rod([u, 1.05, z + .275], [u, 1.05, z + .2765], .024, 12, .001); body.color(0xe8e4da).box(u, z + .278, 1.05, 1.07, .004, .003);
    for (const q of [-1, 1]) { const a = u + q * .075; steel.color(0xb4bbbf).rod([a, 1.15, z + .02], [a, 1.225, z + .02], .058, 12, .066); food.color(0xeed9a2).disc(a, z + .02, .056, 1.2, 1, 12); for (let i = 0; i < 5; i++) { const t = r() * 6.3; food.color(0xf5e6b8).rod([a + Math.cos(t) * .04, 1.202, z + .02 + Math.sin(t) * .04], [a + Math.cos(t + 2) * .035, 1.208, z + .02 + Math.sin(t + 2) * .035], .004, 4); } steel.color(0xd7dcde).rod([a, 1.225, z - .04], [a, 1.4, z - .33], .006, 6); body.color(0x6b4528).rod([a, 1.36, z - .264], [a, 1.43, z - .38], .012, 7); }
    steam.push({ x: u, y: 1.2, z: z + .02, w: .5 });
  }
  const p = x + .42; steel.color(0xbfc6ca).rod([p, .955, z - .04], [p, 1.3, z - .04], .17, 24); steel.color(0x8f979c).rod([p, 1.29, z - .04], [p, 1.31, z - .04], .178, 24); steel.disc(p, z - .04, .178, 1.31, 1, 24); food.color(0xd6b56e).disc(p, z - .04, .158, 1.3115, 1, 20); steel.color(0xe3e7e9).rod([p + .05, 1.3, z], [p + .16, 1.56, z + .1], .008, 7); steam.push({ x: p, y: 1.31, z: z - .04, w: .42 });
  // 出好的一碗粉放在台沿
  const b = x + .82; body.color(0xf4f1ea).rod([b, .957, z + .22], [b, 1.02, z + .22], .055, 18, .1); body.color(0x3d6f9a).rod([b, 1.012, z + .22], [b, 1.02, z + .22], .0995, 18, .102); food.color(0xb4662c).disc(b, z + .22, .093, 1.012, 1, 18); noodleTop(food, b, z + .22, 1.014, r);
  for (let i = 0; i < 9; i++) body.color(i % 2 ? 0xf4f1ea : 0xe3ded2).rod([b, .955 + i * .022, z - .12], [b, .995 + i * .022, z - .12], .058, 16, .098);
}
/** 烧腊橱窗：钩上挂着烧鸭、白切鸡、叉烧和烧肉，下面是砧板 */
function roast(steel: M, body: M, food: M, glass: M, wood: M, x: number, z: number, r: Rng) {
  const w = 1.9, y0 = .955, y1 = 1.96, zf = z + .36, zb = z - .26, zm = z + .06;
  for (const s of [-1, 1]) for (const q of [zf, zb]) steel.color(0xd3d8da).box(x + s * w / 2, q, y0, y1, .028, .028);
  steel.color(0xd9dddf).box(x, (zf + zb) / 2, y1, y1 + .07, w + .04, zf - zb + .04, 0, 1, true); steel.box(x, zf, y0, y0 + .03, w, .028); body.color(0xffe2ad).box(x, zf - .06, y1 - .014, y1 - .002, w - .1, .03, 0, 1, true);
  glass.color(0xffffff).box(x, zf, y0 + .03, y1, w - .03, .006); for (const s of [-1, 1]) glass.box(x + s * w / 2, (zf + zb) / 2, y0, y1, .006, zf - zb - .03);
  steel.color(0xe6eaec).rod([x - w / 2, y1 - .075, zm], [x + w / 2, y1 - .075, zm], .011, 9);
  const hang = (u: number, drop = .06) => { steel.color(0xdfe3e5).rod([u, y1 - .064, zm], [u, y1 - .075 - drop, zm], .0035, 5); return y1 - .075 - drop; };
  [-.8, -.58, -.36].forEach((d, i) => bird(food, x + d, zm, hang(x + d), i % 2 ? 0xc9772c : 0xb8621f, 0x743410, r)); [-.12, .1].forEach(d => bird(food, x + d, zm, hang(x + d), 0xecca7c, 0xd4a24e, r));
  for (let i = 0; i < 5; i++) { const u = x + .28 + i * .078; charSiu(food, u, zm, hang(u, .04), r); } for (const d of [.73, .87]) { const u = x + d - .02; if (d < .8) crispyPork(food, u + .04, zm, hang(u + .04, .04), r); }
  wood.color(0xb98a55).rod([x - .45, y0, zm], [x - .45, y0 + .07, zm], .19, 26); wood.color(0xd0a670).disc(x - .45, zm, .19, y0 + .0705, 1, 26); steel.color(0xcdd3d6).box(x - .4, zm + .02, y0 + .071, y0 + .078, .2, .1, .5); body.color(0x2a2320).box(x - .29, zm - .045, y0 + .071, y0 + .092, .11, .026, .5);
  for (let i = 0; i < 9; i++) food.color(i % 2 ? 0xb8621f : 0x8a4416).box(x - .54 + (i % 5) * .028, zm - .05 + Math.floor(i / 5) * .05, y0 + .071, y0 + .092, .02, .07, .15);
  steel.color(0xe4e8ea).box(x + .4, zm + .02, y0, y0 + .012, .8, .34); for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) food.color(k === 1 ? i % 2 ? 0xe9c677 : 0xf3e0b0 : i % 2 ? 0xb5411f : 0x943015).box(x + .13 + k * .27 + (i % 5) * .03 - .06, zm - .04 + Math.floor(i / 5) * .09, y0 + .012, y0 + .034, .022, .08, .12);
}
/** 砂锅与蒸笼 */
function clayAndBamboo(steel: M, body: M, food: M, wood: M, steam: Puffs, x: number, z: number, r: Rng) {
  steel.color(0x4a5054).box(x - .42, z, .955, 1.03, .98, .54); for (let i = 0; i < 6; i++) { const u = x - .74 + (i % 3) * .32, v = z + (i < 3 ? .13 : -.13); body.color(0x1f2224).rod([u, 1.03, v], [u, 1.045, v], .1, 14); claypot(body, food, u, v, 1.045, r); if (i % 2 === 0) steam.push({ x: u, y: 1.11, z: v, w: .3 }); }
  steamer(wood, food, x + .32, z, .957, 3, true, r); steamer(wood, food, x + .7, z, .957, 5, false, r); steam.push({ x: x + .32, y: 1.2, z, w: .42 }, { x: x + .7, y: 1.42, z, w: .34 });
}

/** 橡木弯板台面：四角圆，两端微微下弯，侧边露出层板 */
function bentTop(m: ColoredMesher, x: number, z: number, y: number, hx: number, hz: number, th: number, top: number, edge: number) {
  const st: [number, number, number][] = [], R = .1, n = 8;
  const at = (u: number) => { const e = Math.max(0, (Math.abs(u) - (hx - R)) / R), b = Math.max(0, (Math.abs(u) - (hx - .2)) / .2); st.push([u, hz - R * (1 - Math.sqrt(Math.max(0, 1 - e * e))), y - .03 * b * b]); };
  for (let i = 0; i <= n; i++) at(-hx + .2 * (1 - Math.cos(i / n * Math.PI / 2))); for (let i = n; i >= 0; i--) at(hx - .2 * (1 - Math.cos(i / n * Math.PI / 2)));
  for (let i = 1; i < st.length; i++) {
    const [a, p, h] = st[i - 1], [b, q, k] = st[i], L = Math.hypot(b - a, k - h), nx = -(k - h) / L, ny = (b - a) / L, w = q - p, e = Math.hypot(b - a, w);
    m.color(top).quad([x + a, h, z + p], [x + b, k, z + q], [x + b, k, z - q], [x + a, h, z - p], [nx, ny, 0], [x + a, z + p, x + b, z - p]);
    m.color(edge).quad([x + a, h - th, z - p], [x + b, k - th, z - q], [x + b, k - th, z + q], [x + a, h - th, z + p], [-nx, -ny, 0], [a, 0, b, p]);
    m.quad([x + a, h - th, z + p], [x + b, k - th, z + q], [x + b, k, z + q], [x + a, h, z + p], [-w / e, 0, (b - a) / e], [a, 0, b, th]); m.quad([x + b, k - th, z - q], [x + a, h - th, z - p], [x + a, h, z - p], [x + b, k, z - q], [-w / e, 0, -(b - a) / e], [a, 0, b, th]);
  }
  for (const s of [-1, 1]) { const [u, p, h] = st[s < 0 ? 0 : st.length - 1]; m.quad([x + u, h - th, z + s * p], [x + u, h - th, z - s * p], [x + u, h, z - s * p], [x + u, h, z + s * p], [s, 0, 0], [0, 0, p, th]); }
}
/** 连体餐桌：橡木台面，白色圆管从台下弯到地面，再接到两侧座椅的前腿；中间放筷筒、纸巾和辣椒罐 */
export function diningTables(at: [number, number][], tops: number[]) {
  const wood = new ColoredMesher(), steel = new ColoredMesher(), bits = new ColoredMesher(), r = makeRng(17);
  at.forEach(([x, z], k) => {
    bentTop(wood, x, z, .75, .95, .4, .026, tops[k % tops.length], 0xb98a50);
    steel.color(0xe3e9eb);
    for (const u of [-.672, -.288, .288, .672]) for (const s of [-1, 1]) {
      const pts = [[.1, .712], [.2, .69], [.25, .6], [.29, .16], [.33, .055], [.4, .022], [.51, .022], [.555, .05]];
      for (let i = 1; i < pts.length; i++) steel.rod([x + u, pts[i - 1][1], z + s * pts[i - 1][0]], [x + u, pts[i][1], z + s * pts[i][0]], .0155, 8);
      if (s > 0) steel.rod([x + u, .712, z - .1], [x + u, .712, z + .1], .0155, 8);
    }
    for (const s of [-1, 1]) steel.rod([x - .672, .69, z + s * .2], [x + .672, .69, z + s * .2], .014, 8);
    const y = .75, c = x + (r() - .5) * .1;
    steel.color(0xc6cbce).rod([c - .1, y, z], [c - .1, y + .13, z], .04, 14, .043);
    for (let i = 0; i < 11; i++) { const a = i * 2.4, q = .026 * Math.sqrt(i / 11); bits.color(i % 3 ? 0xc99a62 : 0xb5834c).rod([c - .1 + q * .6 * Math.cos(a), y + .02, z + q * .6 * Math.sin(a)], [c - .1 + q * 1.5 * Math.cos(a), y + .235 + (i % 4) * .004, z + q * 1.5 * Math.sin(a)], .0033, 5); }
    bits.color(0x3c5f63).box(c + .04, z, y, y + .085, .13, .09); bits.color(0xf4f2ec).box(c + .04, z, y + .085, y + .11, .07, .012, .3); bits.color(0x274449).box(c + .04, z, y + .085, y + .0856, .09, .03);
    bits.color(0xa92f1d).rod([c + .16, y, z], [c + .16, y + .062, z], .032, 14); bits.color(0xd8d9d6).rod([c + .16, y + .062, z], [c + .16, y + .078, z], .034, 14); bits.disc(c + .16, z, .034, y + .078, 1, 14);
  });
  return { wood: wood.build(), steel: steel.build(), bits: bits.build() };
}

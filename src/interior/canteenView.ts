// 饭堂的陈设：档口、保温菜盆、防护玻璃、后厨墙、餐桌上的筷筒和纸巾。座位和取餐位置由 Room 决定。
import { ColoredMesher } from '../world/geo';
import { makeRng } from '../util/math';
import { heap, mound, slab } from './furniture';

const FOODS: [number[], number][] = [
  [[0x9c3a1e, 0xb5492a, 0x7d2c18, 0xc4683a], .05], [[0xd9a53c, 0xe6bb58, 0xc98a2c, 0xc94a2e], .045], [[0x4e7f35, 0x638f3f, 0x3c682c, 0x86a85a], .055],
  [[0xe9dfc6, 0xf3ecd9, 0xddd0b2], .06], [[0x6b3520, 0x7f452a, 0x54281a, 0x93603a], .045], [[0xc7662e, 0xd98343, 0xa84f22, 0x5d8238], .05], [[0xcfc3a2, 0xb8ab84, 0x86a05a], .045],
];
export interface Stall { x: number; z: number; L: number; accent: number }

export function serveStalls(stalls: Stall[], H: number, back: number) {
  const body = new ColoredMesher(), steel = new ColoredMesher(), glass = new ColoredMesher(), r = makeRng(61);
  for (const { x, z, L, accent } of stalls) {
    const front = z + .4;
    // 台体：踢脚内收、不锈钢面板分缝、一条主色
    body.color(0x3b3f43).box(x, z, 0, .1, L - .06, .68);
    steel.color(0xc3c8cb).box(x, z, .1, .9, L, .8);
    for (let i = 0; i <= 5; i++) steel.color(0x8b9196).box(x - L / 2 + .02 + i * (L - .04) / 5, front + .003, .12, .88, .012, .008);
    body.color(accent).box(x, front + .006, .5, .74, L - .01, .012); body.color(0xf1ece0).box(x, front + .007, .47, .497, L - .01, .012);
    // 台面在菜盆四周留边
    steel.color(0xd7dbdd).box(x, z + .36, .9, .955, L + .04, .24); steel.box(x, z - .4, .9, .955, L + .04, .16);
    for (let t = 0; t <= 6; t++) steel.box(x - 2.4 + t * .8, z - .04, .9, .955, t % 6 ? .13 : .24, .56);
    for (let t = 0; t < 6; t++) {
      const px = x - 2 + t * .8, [cols, h] = FOODS[Math.floor(r() * FOODS.length)];
      steel.color(0xeef0f1);
      for (const s of [-1, 1]) { steel.box(px + s * .33, z - .04, .952, .966, .022, .58); steel.box(px, z - .04 + s * .28, .952, .966, .66, .022); }
      body.color(0x6f767a).box(px, z - .04, .86, .872, .66, .56);
      heap(body, px, z - .04, .63, .53, .92, h, cols, r, 13, 10);
      // 面上散着大小不一的肉块和菜叶
      for (let q = 0; q < 17; q++) mound(body, px + (r() - .5) * .52, z - .04 + (r() - .5) * .42, .915 + h * .8, .024 + r() * .022, .014 + r() * .016, [cols[q % cols.length], cols[(q + 1) % cols.length]], r, .55, 6, 2);
      // 勺子搁在盆沿
      const s = t % 2 ? 1 : -1;
      steel.color(0xdfe3e5).rod([px + s * .12, .945, z - .02], [px + s * .2, 1.07, z - .4], .007, 6); steel.rod([px + s * .12, .93, z - .02], [px + s * .12, .955, z - .02], .034, 10, .046);
    }
    // 托盘滑轨
    steel.color(0xd4d8da);
    for (const d of [.1, .17, .24]) steel.rod([x - L / 2 + .05, .845, front + d], [x + L / 2 - .05, .845, front + d], .011, 8);
    for (let i = 0; i < 4; i++) { const u = x - L / 2 + .3 + i * (L - .6) / 3; steel.box(u, front + .13, .805, .835, .025, .27); }
    // 防护玻璃与上层搁板，立柱落在台面上
    const zf = z + .4, zb = z + .1, top = 1.44;
    for (let i = 0; i <= 3; i++) { const u = x - L / 2 + .06 + i * (L - .12) / 3; steel.color(0xc9ced1).rod([u, .955, zf], [u, top, zf], .012, 8); steel.rod([u, top, zf], [u, top, zb], .01, 8); }
    steel.rod([x - L / 2 + .06, top, zf], [x + L / 2 - .06, top, zf], .011, 8);
    glass.color(0xffffff).box(x, zf - .005, 1.0, top - .02, L - .14, .008); glass.box(x, (zf + zb) / 2, top + .008, top + .016, L - .1, .34, 0, 1, true);
    // 刷卡机
    body.color(0x24272b).box(x + L / 2 - .3, z + .38, .955, 1.0, .13, .16); body.box(x + L / 2 - .3, z + .36, 1.0, 1.13, .15, .035); body.color(0x7fd0b4).box(x + L / 2 - .3, z + .379, 1.03, 1.1, .11, .003);
    // 灯箱下的保温灯
    for (const d of [-1.6, 0, 1.6]) { steel.color(0x74797d).rod([x + d, 2.55, z - .05], [x + d, 2.06, z - .05], .006, 6); steel.color(0xb0774a).rod([x + d, 1.95, z - .05], [x + d, 2.07, z - .05], .11, 16, .03); body.color(0xfff1cf).disc(x + d, z - .05, .001, 1.95, 1, 6); }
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
  for (const x of xs) { body.color(0xeae5d8).box(x, (back + z - .1) / 2, 0, H, .26, z - .1 - back); body.color(0xb9b2a2).box(x, z - .09, 0, 2.55, .28, .02); }
  return { body: body.build(), steel: steel.build(), glass: glass.build() };
}

/** 餐桌：圆角台面、钢脚，中间放筷筒、纸巾和辣椒罐 */
export function diningTables(at: [number, number][], tops: number[]) {
  const wood = new ColoredMesher(), steel = new ColoredMesher(), bits = new ColoredMesher(), r = makeRng(17);
  at.forEach(([x, z], k) => {
    slab(wood, x, z, .722, .75, 1.9, .8, .055, tops[k % tops.length], 0x6d5a45);
    steel.color(0x8f969b);
    for (const s of [-1, 1]) {
      steel.rod([x + s * .62, .02, z], [x + s * .62, .715, z], .032, 12); steel.box(x + s * .62, z, .7, .722, .1, .62);
      steel.color(0x6d7479).box(x + s * .62, z, 0, .028, .085, .6); steel.color(0x8f969b);
    }
    steel.box(x, z, .67, .7, 1.2, .045);
    const y = .75, c = x + (r() - .5) * .1;
    steel.color(0xc6cbce).rod([c - .1, y, z], [c - .1, y + .13, z], .04, 14, .043);
    for (let i = 0; i < 11; i++) { const a = i * 2.4, q = .026 * Math.sqrt(i / 11); bits.color(i % 3 ? 0xc99a62 : 0xb5834c).rod([c - .1 + q * .6 * Math.cos(a), y + .02, z + q * .6 * Math.sin(a)], [c - .1 + q * 1.5 * Math.cos(a), y + .235 + (i % 4) * .004, z + q * 1.5 * Math.sin(a)], .0033, 5); }
    bits.color(0x3c5f63).box(c + .04, z, y, y + .085, .13, .09); bits.color(0xf4f2ec).box(c + .04, z, y + .085, y + .11, .07, .012, .3); bits.color(0x274449).box(c + .04, z, y + .085, y + .0856, .09, .03);
    bits.color(0xa92f1d).rod([c + .16, y, z], [c + .16, y + .062, z], .032, 14); bits.color(0xd8d9d6).rod([c + .16, y + .062, z], [c + .16, y + .078, z], .034, 14); bits.disc(c + .16, z, .034, y + .078, 1, 14);
  });
  return { wood: wood.build(), steel: steel.build(), bits: bits.build() };
}

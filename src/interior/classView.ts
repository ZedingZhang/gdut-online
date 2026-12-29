// 教室里的细部：课桌方凳、窗帘与玻璃、门扇、走廊墙的展板与线槽、清洁角、吸音板。只产出几何。
import { ColoredMesher, type Mesher } from '../world/geo';
import { sheet, slab } from './furniture';
import { textbook } from './classroom';
import type { Kit } from './room';

const FRAME = 0x29343b, STEEL = 0xb9bfc2;

/** 单人木桌和方凳：圆角封边桌面、斗内杂物。桌面、斗板和凳面的高度与坐姿、碰撞一致 */
export function deskAndStool(k: Kit, wood: ColoredMesher, x: number, z: number, w: number, choice: number) {
  const color = [0xbe8954, 0xc99559, 0xaa7449, 0xb88755][choice % 4], edge = [0x7f5430, 0x8b6038, 0x6f4727, 0x7a5231][choice % 4];
  const leg = w / 2 - .056;
  slab(wood, x, z, .717, .755, w - .028, .437, .016, color, edge);
  wood.color(color).box(x, z + .201, .47, .722, w - .07, .024, 0, 1, true);
  wood.color(0x805436).box(x, z + .009, .488, .506, w - .083, .357, 0, 1, true);
  for (const s of [-1, 1]) {
    const u = x + s * leg;
    k.box(u, z, .675, .717, .034, .39, FRAME);
    for (const dz of [-.164, .164]) { k.box(u, z + dz, .02, .7, .03, .034, FRAME); k.box(u, z + dz, 0, .022, .038, .042, 0x15181a); }
    k.box(u, z, .102, .129, .024, .33, FRAME);
    wood.color(color).box(u, z + .014, .505, .713, .017, .362, 0, 1, true);
    for (const dz of [-.115, .115]) { k.box(x + s * .155, z - .5 + dz, .018, .424, .028, .028, FRAME); k.box(x + s * .155, z - .5 + dz, 0, .02, .036, .036, 0x15181a); }
    k.box(x + s * .155, z - .5, .157, .18, .022, .23, FRAME);
    k.box(x, z - .5 + s * .115, .398, .424, .31, .022, FRAME);
  }
  k.box(x, z - .61, .153, .182, .31, .024, FRAME);
  slab(wood, x, z - .5, .424, .46, .402, .32, .022, choice % 3 ? 0x864f32 : 0x9a6644, 0x5e3620);
  // 约三分之一的桌斗里落着东西：课本、草稿纸、纸巾
  if (choice % 9 === 2) { textbook(k, x - .06, z - .01, .506, 0x3f5f7c, .12); textbook(k, x - .05, z, .532, 0x86463f, -.2); }
  else if (choice % 9 === 5) for (let i = 0; i < 3; i++) k.box(x + .04 + i * .012, z - .03 + i * .008, .506 + i * .0016, .5074 + i * .0016, .21, .29, [0xf4f1e8, 0xe6ebee, 0xf7f4ec][i], .1 - i * .13);
  else if (choice % 9 === 7) { k.box(x + .1, z - .05, .506, .546, .17, .09, 0x7fb0c4, .2); k.box(x + .1, z - .05, .546, .553, .06, .028, 0xf5f4f0, .2); }
}

/** 一幅收拢的窗帘：顶端打褶挂在轨道上，腰部束起，下摆散开。沿 z 展开，挂在 x 处 */
export function drape(m: ColoredMesher, x: number, z: number, y0: number, y1: number, w: number, tint: number, side: number, tie = true) {
  const folds = 5.5, waist = y0 + (y1 - y0) * .36;
  m.color(tint);
  sheet(m, 44, 12, (u, v) => {
    const y = y0 + (y1 - y0) * v, pinch = tie ? Math.exp(-(((y - waist) / .3) ** 2)) : 0;
    const wide = w * (1 - .5 * pinch), amp = .034 * (1 - .45 * pinch) * (.72 + .28 * v), q = u * folds * Math.PI * 2;
    return [x + amp * Math.sin(q + .5 * Math.sin(v * 5)) + .006 * Math.sin(q * 2.3 + v * 3), y + .006 * Math.sin(q) * (1 - v), z + side * (w * .5 - wide * .5) + (u - .5) * wide];
  }, .003);
  if (tie) m.color(0xe7e3d6).box(x, z + side * w * .25, waist - .022, waist + .022, .066, w * .52, 0, 1, true);
}

/** 沿窗墙挂一排窗帘和轨道，窗格数为 n，每根窗柱两侧各一幅 */
export function drapes(m: ColoredMesher, k: Kit, x: number, D: number, n: number, y0: number, y1: number, tint: number) {
  const w = D / n;
  k.rod([x, y1 + .02, -D / 2 + .06], [x, y1 + .02, D / 2 - .06], .014, 0xc6cacb, 8);
  for (let i = 0; i <= n; i++) {
    const z = -D / 2 + i * w;
    k.box(x - .11, z + (i === n ? -.09 : i ? 0 : .09), y1 + .005, y1 + .04, .23, .03, 0xc6cacb);
    for (const s of [-1, 1]) if (!(i === 0 && s < 0) && !(i === n && s > 0)) drape(m, x, z + s * .33, y0, y1, .34, tint, -s);
  }
}

/** 推拉窗：每格两扇，下轨、搭扣和一层玻璃。窗框在 x 处 */
export function sashes(k: Kit, glass: Mesher, x: number, D: number, n: number, y0: number, y1: number, frame: number) {
  const w = D / n;
  k.box(x + .02, 0, y0, y0 + .03, .11, D, frame);
  for (let i = 0; i < n; i++) {
    const z = -D / 2 + (i + .5) * w, half = w / 2 - .21;
    for (const s of [-1, 1]) {
      const c = z + s * half / 2, off = x + (s > 0 ? .034 : .006);
      glass.box(off, c, y0 + .05, y1 - .04, .006, half - .03, 0, 1, true);
      k.box(off + .02, z + s * .045, y0 + .92, y0 + 1.06, .018, .024, STEEL);
      for (const e of [.02, half - .02]) k.box(off, z + s * e, y0 + .03, y1 - .03, .026, .034, frame);
      for (const h of [y0 + .032, y1 - .066]) k.box(off, c, h, h + .034, .026, half, frame);
    }
  }
}

/** 门扇细部：门套、两块压型芯板、观察窗、踢脚板和执手。face 为门内侧表面，out 指向室内 */
export function doorTrim(k: Kit, face: number, z: number, y: number, out: number, col: number, frame: number, hinge = 1) {
  const at = (d: number, w: number, dz: number, y0: number, y1: number, t: number, c: number) => k.box(face + out * d, z + dz, y + y0, y + y1, t, w, c);
  for (const s of [-1, 1]) at(.014, .07, s * .69, 0, 2.27, .07, frame);
  at(.014, 1.45, 0, 2.2, 2.27, .07, frame);
  const line = 0xffffff & (((col >> 1) & 0x7f7f7f) + 0x303030);
  for (const [a, b] of [[.34, .86], [1.12, 1.98]]) {
    for (const s of [-1, 1]) at(.004, .012, s * .46, a, b, .008, line);
    for (const h of [a, b]) at(.004, .93, 0, h - .006, h + .006, .008, line);
  }
  at(.006, 1.2, 0, .02, .2, .01, 0xaeb4b6);
  at(.012, .24, -hinge * .2, 1.36, 1.86, .02, frame); at(.019, .19, -hinge * .2, 1.39, 1.83, .012, 0x9db7c0);
  const h = z + hinge * .53;
  k.box(face + out * .012, h, y + .92, y + 1.13, .018, .052, STEEL);
  k.rod([face + out * .02, y + 1.045, h], [face + out * .068, y + 1.045, h], .011, STEEL);
  k.rod([face + out * .064, y + 1.045, h + hinge * .012], [face + out * .064, y + 1.045, h - hinge * .125], .0105, STEEL);
  for (const q of [.3, 1.1, 1.9]) k.rod([face + out * .02, y + q, z - hinge * .648], [face + out * .02, y + q + .1, z - hinge * .648], .011, STEEL);
}

/** 垃圾桶、扫把、拖把和簸箕，靠在 +x 墙边 */
export function cleaning(k: Kit, x: number, z: number, y = 0) {
  k.rod([x, y, z], [x, y + .42, z], .125, 0x3f6f8f, 20, .155); k.rod([x, y + .4, z], [x, y + .43, z], .164, 0x335c78, 20);
  k.m.disc(x, z, .148, y + .426, 1, 20); k.paint(0x16191b);
  k.rod([x, y + .415, z], [x, y + .44, z], .158, 0xdfe3e4, 20, .166); // 套着垃圾袋的桶口
  const broom = (dz: number, head: number, pole: number, wet: boolean) => {
    const a = [x - .09, y + .13, z + dz], b = [x + .115, y + 1.28, z + dz + .02];
    k.rod(a, b, .011, pole, 8);
    if (wet) for (let i = 0; i < 9; i++) k.rod([a[0], a[1] + .03, a[2]], [a[0] - .05 + .1 * (i % 3) / 2, y + .008, a[2] - .09 + .18 * i / 8], .013, i % 2 ? head : 0xcfcabd, 5);
    else { k.box(a[0], a[2], y + .11, y + .15, .05, .3, 0x2f5f86); for (let i = 0; i < 12; i++) k.rod([a[0], y + .115, a[2] - .135 + i * .0245], [a[0] - .014, y + .004, a[2] - .165 + i * .03], .009, head, 5); }
  };
  broom(.4, 0x9a4238, 0x8fa9b5, false); broom(.72, 0xe3ded0, 0xb5884f, true);
  k.box(x + .02, z + 1.02, y + .01, y + .03, .24, .28, 0x4c8a63); for (const s of [-1, 1]) k.box(x + .02, z + 1.02 + s * .135, y + .02, y + .1, .24, .012, 0x4c8a63);
  k.rod([x + .13, y + .06, z + 1.02], [x + .17, y + .72, z + 1.02], .011, 0xd9dcdc, 8);
}

/** 沿走廊墙的线槽、插座与面板。x 为墙面，向 -x 突出 */
export function wallLines(k: Kit, x: number, z0: number, z1: number, sockets: number[]) {
  k.box(x - .011, (z0 + z1) / 2, .3, .34, .022, Math.abs(z1 - z0), 0xe9e8e2);
  for (const z of sockets) {
    k.box(x - .016, z, .27, .37, .032, .1, 0xf6f5f1); k.box(x - .0335, z, .335, .347, .002, .02, 0x4a4d50);
    for (const s of [-1, 1]) k.box(x - .0335, z + s * .012, .296, .314, .002, .006, 0x4a4d50, 0);
  }
}

/** 阶梯教室侧墙的木条吸音板 */
export function acoustic(k: Kit, wood: ColoredMesher, x: number, z: number, y0: number, y1: number, w: number) {
  k.box(x - .012, z, y0, y1, .024, w, 0x86643f);
  const n = Math.round(w / .09);
  for (let i = 0; i < n; i++) wood.color(i % 3 ? 0xc79a66 : 0xbd8f5c).box(x - .036, z - w / 2 + (i + .5) * w / n, y0 + .01, y1 - .01, .026, w / n - .016, 0, 1, true);
  for (const y of [y0, y1]) k.box(x - .03, z, y - .014, y + .014, .05, w + .03, 0x8d6a42);
}

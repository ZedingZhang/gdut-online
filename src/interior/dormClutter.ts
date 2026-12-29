// 四人间里的生活痕迹：蚊帐、毛巾、挂包、桌面与桌下的零碎、墙上的线槽、阳台的清洁用品。
// 只加看得见的小件，不改动床桌、通道和碰撞。座位前方 40 厘米留给手和键盘。
import type { Kit } from './room';
import type { DormParts } from './dormFurniture';
import { sheet } from './furniture';

const white = 0xeeeee8, steel = 0xabb8bf, dark = 0x2c3136;

/** 搭在横杆上的毛巾：两面垂下，长短不一，下沿有织带。杆沿 z 方向 */
function towel(p: DormParts, x: number, y: number, z: number, w: number, front: number, back: number, r: number, tint: number, band: number) {
  const half = Math.PI * r, L = front + back + half;
  const at = (u: number, v: number): [number, number, number] => {
    const s = v * L, wave = .006 * Math.sin(u * 13 + v * 3) + .004 * Math.sin(u * 29);
    const q = z + (u - .5) * w * (1 - .05 * Math.sin(v * 9));
    if (s < front) return [x - r - wave * (1 - s / front), y - front + s, q];
    if (s < front + half) { const a = (s - front) / r; return [x - r * Math.cos(a), y + r * Math.sin(a), q]; }
    return [x + r + wave * ((s - front - half) / back), y - (s - front - half), q];
  };
  p.cloth.color(tint); sheet(p.cloth, 12, 26, at, .006);
  p.cloth.color(band); sheet(p.cloth, 12, 1, (u, v) => { const q = at(u, .05 + v * .035); return [q[0] - .0042, q[1], q[2]]; }, .002);
}

/** 纱帐：靠墙、两头和顶面的细纱，四周带褶，用半透明材质绘制 */
export function net(p: DormParts, s: number, e: number) {
  const m = p.net, inner = 1.802 * s, outer = .885 * s, z0 = .1 * e, z1 = 2.06 * e, top = 2.782, low = 1.84;
  m.color(0xf6f8f6);
  const hang = (ax: number, az: number, bx: number, bz: number, n: number) => {
    const L = Math.hypot(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L;
    sheet(m, n, 5, (u, v) => {
      const b = .017 * Math.sin(u * L * 34) * (1 - .8 * v) + .012 * Math.sin(u * L * 11 + v * 4);
      return [ax + (bx - ax) * u + nx * b, low + (top - low) * v, az + (bz - az) * u + nz * b];
    }, .001);
  };
  hang(inner, z0, inner, z1, 52); hang(inner, z1, outer, z1, 26); hang(inner, z0, outer, z0, 26);
  // 顶纱在四边之间略微下坠
  sheet(m, 6, 12, (u, v) => [inner + (outer - inner) * u, top - .034 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), z0 + (z1 - z0) * v], .001);
}

/** 挂在床头立柱外侧的书包 */
function backpack(p: DormParts, x: number, y: number, z: number, e: number, tint: number, trim: number) {
  p.cushion(x, y, z, .29, .4, .13, tint);
  p.cushion(x, y - .075, z + e * .07, .23, .2, .06, trim);
  p.k.box(x, z + e * .102, y - .03, y - .022, .17, .003, 0xc9cdcd);
  for (const a of [-.085, .085]) p.tube(dark, .009, [x + a, y - .15, z - e * .066], [x + a * .9, y + .1, z - e * .078], [x + a * .35, y + .225, z - e * .05], [x, y + .248, z - e * .04]);
}

function pair(p: DormParts, x: number, z: number, yaw: number, tint: number, sole: number, slipper: boolean) {
  const c = Math.cos(yaw), n = Math.sin(yaw);
  for (const d of [-.056, .056]) {
    const at = (a: number, b: number) => [x + a * c + b * n, z - a * n + b * c];
    const [cx, cz] = at(d, slipper ? d * .3 : 0), [tx, tz] = at(d, slipper ? .055 + d * .3 : .004);
    const along = Math.abs(c) > .7;
    p.cushion(cx, .013, cz, along ? .09 : .26, .026, along ? .26 : .09, sole);
    if (slipper) { p.cushion(tx, .042, tz, along ? .092 : .1, .045, along ? .1 : .092, tint); continue; }
    // 鞋面低而长，后半截是高起的鞋口，中间一道鞋舌
    p.cushion(tx, .044, tz, along ? .084 : .246, .046, along ? .246 : .084, tint);
    const [hx, hz] = at(d, -.055), [lx, lz] = at(d, .02);
    p.cushion(hx, .064, hz, along ? .078 : .13, .062, along ? .13 : .078, tint);
    p.cushion(lx, .076, lz, along ? .04 : .07, .03, along ? .07 : .04, sole);
  }
}

/** 每个床位的个人物品。s、e 为床位所在的左右与前后 */
export function belongings(p: DormParts, s: number, e: number, i: number, east: boolean) {
  const { k } = p, rod = (a: number[], b: number[], r: number, c: number, n = 12, end = r) => k.rod(a, b, r, c, n, end);
  // 桌下：插线板、充电线和垃圾桶，鞋子靠墙放
  k.box(1.69 * s, 1.02 * e, .004, .038, .055, .27, white);
  for (let j = 0; j < 4; j++) k.box(1.69 * s, (.93 + j * .055) * e, .038, .04, .03, .032, 0xcfd3d2);
  k.box(1.69 * s, .93 * e, .04, .07, .034, .036, dark);
  p.tube(dark, .0035, [1.69 * s, .07, .93 * e], [1.72 * s, .3, .9 * e], [1.745 * s, .72, .86 * e]);
  p.tube(white, .004, [1.69 * s, .02, 1.155 * e], [1.72 * s, .01, 1.3 * e], [1.79 * s, .02, 1.42 * e]);
  const bin = [1.52 * s, .8 * e], tone = [0x6f8f9b, 0xb8836f, 0x4a5258, 0x86a487][i];
  rod([bin[0], .003, bin[1]], [bin[0], .25, bin[1]], .082, tone, 16, .105);
  rod([bin[0], .235, bin[1]], [bin[0], .262, bin[1]], .107, 0xe9ecec, 16, .111);
  k.m.disc(bin[0], bin[1], .1, .244, 1, 16); k.paint(0x33393c);
  pair(p, 1.6 * s, 1.31 * e, Math.PI / 2, [0xe5e6e2, 0x3c4a5c, 0x23272c, 0xa85f4c][i], 0xf1f0ea, false);
  // 梯子内侧的拖鞋，不伸进过道
  pair(p, .945 * s, .335 * e, Math.PI / 2 + (i % 2 ? .08 : -.1), [0x3e6280, 0x57766a, 0x33373c, 0xc48f86][i], [0x2f4d66, 0x465f55, 0x282b2f, 0xab766d][i], true);
  // 桌面靠墙一角
  const x = 1.69 * s, z = 1.075 * e, y = .76;
  if (i === 0) {
    k.box(1.4 * s, 1.915 * e, y, y + .075, .12, .21, 0x8fb7c6, .06 * s); k.box(1.4 * s, 1.915 * e, y + .075, y + .1, .035, .07, white, .4);
    rod([x, y, z], [x, y + .205, z], .032, 0xc9dfe4, 14); rod([x, y + .205, z], [x, y + .23, z], .018, 0x3d6f9c, 12); rod([x, y + .06, z], [x, y + .135, z], .0325, 0x3d7fb0, 14);
  } else if (i === 1) {
    k.box(1.42 * s, 1.9 * e, y, y + .07, .115, .2, 0xe4dcc8, -.05); k.box(1.42 * s, 1.9 * e, y + .07, y + .094, .03, .065, white, .3);
    // 校园卡和一串钥匙
    k.box(1.33 * s, 1.72 * e, y, y + .0015, .054, .086, 0xb32a31, .5); k.box(1.33 * s, 1.72 * e, y + .0015, y + .002, .03, .03, 0xf2efe6, .5);
    p.tube(steel, .002, ...Array.from({ length: 9 }, (_, j) => [1.4 * s + .014 * Math.cos(j * Math.PI / 4), y + .003, 1.735 * e + .014 * Math.sin(j * Math.PI / 4)]));
    for (const a of [.2, 1.1]) k.box(1.4 * s + .034 * Math.cos(a), 1.735 * e + .034 * Math.sin(a), y, y + .003, .044, .011, 0xc4b27a, -a);
  } else if (i === 2) {
    // 头戴耳机、易拉罐和开了口的薯片
    const hx = 1.44 * s, hz = 1.89 * e;
    p.tube(dark, .009, ...Array.from({ length: 11 }, (_, j) => { const a = j * Math.PI / 10; return [hx + .012, y + .045 + .1 * Math.sin(a) * .9, hz + .078 * Math.cos(a)]; }));
    for (const d of [-1, 1]) p.cushion(hx + .012, y + .036, hz + d * .074, .068, .07, .034, 0x3a4046);
    rod([x, y, z], [x, y + .118, z], .031, 0xb8342e, 16); rod([x, y + .118, z], [x, y + .123, z], .031, steel, 16, .026);
    p.cushion(1.63 * s, y + .024, 1.72 * e, .13, .048, .2, 0xe0a23a);
  } else {
    // 小盆多肉、马克杯和眼镜
    rod([x, y, z], [x, y + .06, z], .034, 0xc9825c, 14, .045);
    for (let j = 0; j < 13; j++) { const a = j * 2.4, r = .012 + .026 * (j / 13); rod([x + r * .4 * Math.cos(a), y + .058, z + r * .4 * Math.sin(a)], [x + r * 1.5 * Math.cos(a), y + .1 - r * .5, z + r * 1.5 * Math.sin(a)], .0075, j % 3 ? 0x6f9a72 : 0x8bb08a, 6, .002); }
    const mx = 1.42 * s, mz = 1.88 * e; rod([mx, y, mz], [mx, y + .092, mz], .037, 0xe9e2d2, 18, .04); k.m.disc(mx, mz, .036, y + .082, 1, 16); k.paint(0x5a3a24);
    p.tube(0xe9e2d2, .005, ...Array.from({ length: 7 }, (_, j) => { const a = -Math.PI / 2 + j * Math.PI / 6; return [mx, y + .046 + .027 * Math.sin(a), mz + .038 + .024 * Math.cos(a)]; }));
  }
  // 书架上层：收纳盒、纸箱和闹钟
  const top = 1.362, box = [0xd8cbb0, 0x7e9aa6, 0xa9b0b4, 0xcaa98f][i];
  k.box(1.655 * s, 1.88 * e, top, top + .15, .2, .27, box); k.box(1.655 * s, 1.88 * e, top + .15, top + .168, .212, .282, white);
  k.box(1.553 * s, 1.88 * e, top + .05, top + .1, .004, .1, 0xf5f2e8);
  if (i % 2 === 0) { k.box(1.62 * s, 1.52 * e, top, top + .062, .05, .115, i ? 0x35424c : 0xe8e4da); k.box(1.594 * s, 1.52 * e, top + .012, top + .05, .003, .095, 0x182022); for (const d of [-.028, -.01, .014, .032]) k.box(1.592 * s, (1.52 + d) * e, top + .02, top + .042, .002, .01, 0x8fd0b0); }
  if (i === 0 || i === 2) towel(p, .878 * s, 2.1, 1.5 * e, .33, s < 0 ? .19 : .25, s < 0 ? .25 : .19, .021, i ? 0x8ea2ad : 0xd98f7e, 0xf1ece0);
  if (i === 0) backpack(p, -1.13, 1.3, 2.225, 1, 0x3b4c63, 0x4d617b);
  if (i === 2 && !east) backpack(p, 1.13, 1.42, 2.225, 1, 0x4c5a4c, 0x647564);
  // 床边墙上的插座、充电线和手机袋
  const wall = 1.852 * s, wz = 1.42 * e;
  k.box(wall, wz, 2.02, 2.106, .014, .086, white); k.box(1.84 * s, wz, 2.05, 2.08, .024, .03, dark);
  p.tube(white, .003, [1.83 * s, 2.052, wz], [1.8 * s, 1.95, wz - .05], [1.72 * s, 1.9, wz - .14 * e]);
}

/** 房间里公用的小件：线槽、烟感、门后挂钩与扫把、阳台清洁用品 */
export function shared(p: DormParts, H: number) {
  const { k } = p;
  for (const s of [-1, 1]) {
    k.box(1.85 * s, .1, 2.86, 2.885, .02, 5.5, 0xeceae2);
    k.box(1.85 * s, .02, 1.72, 2.86, .02, .025, 0xeceae2);
  }
  k.rod([.32, H - .034, -.62], [.32, H, -.62], .05, white, 20, .058); k.rod([.32, H - .046, -.62], [.32, H - .034, -.62], .026, 0xd6d8d6, 16, .034);
  // 吸顶灯管与线槽之间的明敷线
  k.box(.93, -1.43, H - .016, H, 1.8, .02, 0xeceae2);
  // 阳台：洗衣液、洗衣粉、水瓢放在池下，拖把靠在冲凉房墙角
  const y = .004;
  k.box(-1.22, -3.765, y, y + .2, .13, .085, 0x2f6fa8, .2); k.rod([-1.25, y + .2, -3.765], [-1.25, y + .238, -3.765], .021, white, 12); k.box(-1.186, -3.73, y + .06, y + .15, .1, .006, 0xf1efe4, .2);
  p.cushion(-1.4, y + .1, -3.79, .15, .2, .08, 0xd9c14c);
  const mx = .715, mz = -4.42;
  k.rod([mx, .15, mz], [.772, 1.27, mz - .1], .0115, 0x9db4be, 8); k.rod([mx, .13, mz], [mx, .19, mz], .03, 0x4b7f9c, 10, .02);
  for (let i = 0; i < 14; i++) { const a = i * Math.PI / 7; k.rod([mx + .012 * Math.cos(a), .15, mz + .012 * Math.sin(a)], [mx + .07 * Math.cos(a), .006, mz + .075 * Math.sin(a)], .0125, i % 3 ? 0xdcd8cb : 0xb8c4c6, 5); }
  // 晾衣杆上的夹子和多夹晒架
  for (const x of [-1.52, -1.44, .04, .13]) { k.box(x, -4.251, 2.452, 2.502, .011, .03, [0xe0b04a, 0x6aa0c4, 0xd98080][Math.abs(Math.round(x * 50)) % 3]); }
  const cx = .22, cz = -4.251, ring = Array.from({ length: 13 }, (_, j) => [cx + .15 * Math.cos(j * Math.PI / 6), 2.31, cz + .12 * Math.sin(j * Math.PI / 6)]);
  p.tube(0x7fa9c4, .006, ...ring); p.tube(0x7fa9c4, .004, [cx, 2.36, cz], [cx, 2.505, cz]);
  for (let j = 0; j < 4; j++) p.tube(0x7fa9c4, .0025, ring[j * 3], [cx, 2.4, cz]);
  for (let j = 0; j < 8; j++) {
    const [x, , z] = ring[Math.floor(j * 1.5)]; k.box(x, z, 2.266, 2.306, .009, .012, 0xe9ecec);
    if (j % 4 !== 3) { p.cloth.color([0xe8e8e4, 0x4a5563, 0xb9c0c6][j % 3]); sheet(p.cloth, 3, 7, (u, v) => [x + (u - .5) * .075 + (v < .3 ? .035 * (1 - v / .3) : 0), 2.275 - (1 - v) * .2, z + .008 * Math.sin(v * 7 + u * 3)], .008); }
  }
}

/** 墙上的照片串和贴画，画面取自房间图集 */
export type Pin = [x: number, y: number, z: number, w: number, h: number, yaw: number];
export const PHOTOS: Pin[] = [[1.852, 2.36, 1.9, .2, .2, -Math.PI / 2], [1.852, 2.39, 1.64, .2, .2, -Math.PI / 2], [1.852, 2.36, 1.12, .24, .24, -Math.PI / 2]];
/** 照片背后的麻绳 */
export function string(k: Kit) { for (let i = 0; i < 8; i++) { const z = .95 + i * .15, y = (t: number) => 2.5 - .05 * Math.sin((t - .95) / 1.2 * Math.PI); k.rod([1.85, y(z), z], [1.85, y(z + .15), z + .15], .003, 0xb99c6e, 5); } }

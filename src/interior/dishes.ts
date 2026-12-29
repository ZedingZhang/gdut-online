// 饭菜的造型：菜盆里的八样菜、烧腊、砂锅、蒸笼和汤粉。只产出几何。
import * as THREE from 'three';
import { ColoredMesher } from '../world/geo';
import { pick, type Rng } from '../util/math';
import { sheet } from './furniture';

const col = new THREE.Color(), shade = (m: ColoredMesher, hex: number, k: number) => { col.setHex(hex).multiplyScalar(k); m.tone(col.r, col.g, col.b); };
const quat = new THREE.Quaternion(), turn = new THREE.Euler(), a = new THREE.Vector3(), b = new THREE.Vector3();

/** 一块食材：随意翻转的小方块，法线向外圆化，看上去没有硬棱 */
export function chunk(m: ColoredMesher, x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: number, r: Rng, tip = 1) {
  quat.setFromEuler(turn.set((r() - .5) * tip, r() * 6.3, (r() - .5) * tip)); shade(m, hex, .82 + r() * .34);
  const h = [sx / 2, sy / 2, sz / 2];
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const o = m.count, u = (i + 1) % 3, w = (i + 2) % 3;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const v = [0, 0, 0]; v[i] = s; v[u] = p; v[w] = q;
      a.set(v[0] * h[0], v[1] * h[1], v[2] * h[2]); b.copy(a).normalize(); b.setComponent(i, b.getComponent(i) + s * .7).normalize(); a.applyQuaternion(quat); b.applyQuaternion(quat);
      m.v(x + a.x, y + a.y, z + a.z, b.x, b.y, b.z, 0, 0);
    }
    if (s > 0) m.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); else m.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
}
/** 菜叶：窄长、中间凹、尖端翘起 */
function leaf(m: ColoredMesher, x: number, y: number, z: number, L: number, w: number, dir: number, hex: number, r: Rng) {
  shade(m, hex, .8 + r() * .4); const c = Math.cos(dir), s = Math.sin(dir), lift = .012 + r() * .02;
  sheet(m, 2, 3, (u, v) => { const q = u * 2 - 1, k = w * Math.sin(Math.PI * (.2 + .68 * v)) ** .7, d = (v - .5) * L; return [x + c * d - s * q * k, y + lift * (v - .4) ** 2 * 4 + Math.abs(q) * k * .5, z + s * d + c * q * k]; }, .0015);
}
/** 沿竖轴旋出的形体。profile 是 [半径, 高度]，法线连续；flat 压扁 z 方向 */
export function lathe(m: ColoredMesher, x: number, z: number, profile: number[][], tint: (t: number) => number, seg = 14, flat = 1, wob?: (i: number, j: number) => number) {
  const n = profile.length, o = m.count;
  for (let j = 0; j < n; j++) {
    const p = profile[Math.max(0, j - 1)], q = profile[Math.min(n - 1, j + 1)], dr = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dr, dy) || 1, dir = Math.sign(profile[n - 1][1] - profile[0][1]) || 1;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), k = profile[j][0] * (wob ? wob(i % seg, j) : 1); a.set(dy / L * dir * c, -dr / L * dir, dy / L * dir * s / flat).normalize();
      m.color(tint(j / (n - 1))).v(x + c * k, profile[j][1], z + s * k * flat, a.x, a.y, a.z, i / seg, j / n);
      if (i && j) { const e = o + j * (seg + 1) + i, d = e - seg - 1; if (dir > 0) m.idx.push(d - 1, e - 1, e, d - 1, e, d); else m.idx.push(d - 1, e, e - 1, d - 1, d, e); }
    }
  }
}
/** 盆里铺底的一层：带汤汁的起伏表面，法线连续 */
function bed(m: ColoredMesher, x: number, z: number, sx: number, sz: number, y: number, h: number, hex: number, r: Rng) {
  const nx = 10, nz = 8, H: number[] = [], o = m.count;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const e = Math.min(1, 3 * Math.min(i / nx, 1 - i / nx, j / nz, 1 - j / nz)); H.push(y + h * e ** .5 * (.6 + r() * .35)); }
  const at = (i: number, j: number) => H[Math.max(0, Math.min(nz, j)) * (nx + 1) + Math.max(0, Math.min(nx, i))];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    a.set((at(i - 1, j) - at(i + 1, j)) * nx / sx / 2, 1, (at(i, j - 1) - at(i, j + 1)) * nz / sz / 2).normalize(); shade(m, hex, .8 + r() * .35);
    m.v(x + (i / nx - .5) * sx, at(i, j), z + (j / nz - .5) * sz, a.x, a.y, a.z, 0, 0);
    if (i && j) { const e = o + j * (nx + 1) + i, d = e - nx - 1; m.idx.push(d - 1, e - 1, e, d - 1, e, d); }
  }
}

type Bits = [number, number[], [number, number, number] | 'leaf' | 'stem' | 'shred', number?];
/** 每样菜：汤汁颜色、堆高、各种食材的份数、颜色和尺寸 */
const DISHES: [number, number, Bits[]][] = [
  [0x35602a, .035, [[34, [0x4c8a33, 0x6aa043, 0x2f6526, 0x3d7a2c], 'leaf'], [16, [0xc9dca0, 0xb4cf86], 'stem'], [12, [0xf1e6c4], [.012, .008, .01]]]],
  [0x4a1d0e, .04, [[52, [0x8a3a1c, 0x6d2a13, 0xa9532b, 0xc98a5a], [.05, .036, .046]], [16, [0x5f9a3c], [.014, .004, .008]]]],
  [0xc4481f, .04, [[34, [0xf2c53d, 0xf7d768, 0xe9b02f], [.075, .028, .058], .8], [22, [0xd23a20, 0xb92c18], [.055, .024, .03]], [12, [0x5f9a3c], [.012, .004, .008]]]],
  [0x9c2f12, .035, [[52, [0xf6ecd4, 0xf0e2c2, 0xe8cda6], [.036, .034, .036], .5], [36, [0x5a2412, 0x74331a], [.013, .011, .012]], [18, [0x5f9a3c], [.014, .004, .008]]]],
  [0xcdb264, .045, [[110, [0xf0dc94, 0xe6cc78, 0xf5e6ae], 'shred'], [14, [0x4f8f34], 'shred'], [12, [0xc0341e], 'shred']]],
  [0xb8741a, .04, [[26, [0xd9a04a, 0xc07f33, 0xb8702a], [.06, .034, .044]], [18, [0xf0cf72, 0xe6bd58], [.04, .036, .04]], [14, [0xe0702a, 0xd45f1e], [.03, .026, .03]]]],
  [0x45260f, .04, [[36, [0x6b3823, 0x7d4630, 0x5a2d1a], [.06, .01, .038], .9], [28, [0x4f8f34, 0x6fae45, 0x3f7a2a], [.052, .008, .03], .9], [8, [0xc0341e], [.045, .008, .022], .9]]],
  [0xb8421c, .03, [[30, [0xf6efe2, 0xf0e4d2], [.066, .014, .044], .8], [26, [0xc9261a, 0xa81d12], 'shred'], [18, [0xe4dcae, 0xd8d09a], 'stem']]],
];
export const dishCount = DISHES.length;
export function dish(m: ColoredMesher, k: number, x: number, z: number, sx: number, sz: number, y: number, r: Rng) {
  const [base, h, parts] = DISHES[k % DISHES.length]; bed(m, x, z, sx, sz, y, h, base, r);
  for (const [n, cols, size, tip = .9] of parts) for (let i = 0; i < n; i++) {
    const p = x + (r() - .5) * (sx - .09), q = z + (r() - .5) * (sz - .09), t = y + h * .78 + r() * .016, c = pick(cols, r);
    if (size === 'leaf') leaf(m, p, t, q, .085 + r() * .045, .024 + r() * .014, r() * 6.3, c, r);
    else if (size === 'stem' || size === 'shred') { const d = r() * 6.3, L = size === 'stem' ? .035 : .045 + r() * .02, w = size === 'stem' ? .006 : .0026; shade(m, c, .85 + r() * .3); m.rod([p - Math.cos(d) * L, t + .004 + r() * .008, q - Math.sin(d) * L], [p + Math.cos(d) * L, t + r() * .012, q + Math.sin(d) * L], w, 4); }
    else { const s = .75 + r() * .5; chunk(m, p, t, q, size[0] * s, size[1] * s, size[2] * s, c, r, tip); }
  }
}

/** 餐盘里的一格菜：同样的食材，切得小一些，中间略高 */
export function helping(m: ColoredMesher, k: number, x: number, z: number, y: number, sx: number, sz: number, r: Rng) {
  const [base, , parts] = DISHES[k]; shade(m, base, 1); m.box(x, z, y - .004, y + .004, sx * .86, sz * .86);
  for (const [n, cols, size, tip = .9] of parts) for (let i = 0; i < Math.ceil(n * .55); i++) {
    const u = (r() - .5) * .8, v = (r() - .5) * .8, p = x + u * sx, q = z + v * sz, t = y + .005 + .018 * (1 - Math.max(Math.abs(u), Math.abs(v)) * 2) + r() * .006, c = pick(cols, r);
    if (size === 'leaf') leaf(m, p, t, q, .038 + r() * .016, .013 + r() * .006, r() * 6.3, c, r);
    else if (size === 'stem' || size === 'shred') { const d = r() * 6.3; shade(m, c, 1); m.rod([p - Math.cos(d) * .014, t, q - Math.sin(d) * .014], [p + Math.cos(d) * .014, t + .003, q + Math.sin(d) * .014], .003, 4); }
    else { const s = (.42 + r() * .2); chunk(m, p, t, q, size[0] * s, size[1] * s, size[2] * s, c, r, tip); }
  }
}

/** 一团米饭：圆润的饭堆，表面撒着看得出颗粒的饭粒 */
export function rice(m: ColoredMesher, x: number, z: number, y: number, rad: number, h: number, r: Rng) {
  const at = (t: number) => [rad * Math.cos(t * Math.PI / 2), y + h * Math.sin(t * Math.PI / 2)];
  lathe(m, x, z, [0, .22, .45, .68, .87, 1].map(at), () => 0xf3ecdd, 18, 1, () => .97 + r() * .06);
  for (let i = 0; i < 46; i++) {
    const [k, v] = at(.1 + r() * .86), q = r() * 6.3, d = r() * 6.3, u = x + Math.cos(q) * k, w = z + Math.sin(q) * k;
    m.color(i % 3 ? 0xfffaf0 : 0xe6dcc8).rod([u - Math.cos(d) * .0032, v, w - Math.sin(d) * .0032], [u + Math.cos(d) * .0032, v + .0008, w + Math.sin(d) * .0032], .0014, 4);
  }
}

/** 挂在钩上的烧鸭或白切鸡：细颈、鼓腹、收尾，外加两片翅膀 */
export function bird(m: ColoredMesher, x: number, z: number, top: number, hex: number, dark: number, r: Rng) {
  const p = [[.004, 0], [.014, -.01], [.016, -.05], [.017, -.1], [.03, -.135], [.066, -.175], [.086, -.235], [.093, -.3], [.084, -.36], [.056, -.41], [.026, -.44], [.004, -.452]].map(([q, y]) => [q, top + y]);
  const c0 = new THREE.Color(hex), c1 = new THREE.Color(dark), c = new THREE.Color();
  lathe(m, x, z, p, t => c.copy(c0).lerp(c1, Math.abs(t - .5) * 1.5 + (r() - .5) * .12).getHex(), 14, .78, i => 1 + .05 * Math.sin(i * 2.7));
  for (const s of [-1, 1]) { lathe(m, x + s * .082, z + .012, [[.003, top - .17], [.02, top - .2], [.022, top - .26], [.012, top - .31], [.003, top - .32]], t => t > .6 ? dark : hex, 8, .7); lathe(m, x + s * .036, z + .01, [[.003, top - .4], [.017, top - .42], [.013, top - .47], [.007, top - .51], [.002, top - .515]], () => dark, 7); }
}
/** 一条叉烧：边缘焦黑，表面挂着蜜汁 */
export function charSiu(m: ColoredMesher, x: number, z: number, top: number, r: Rng) {
  const L = .27 + r() * .06, n = 8, p = Array.from({ length: n + 1 }, (_, j) => [(j === 0 || j === n ? .004 : .026 + .007 * Math.sin(j * 2.1 + r() * 3)), top - L * j / n]);
  lathe(m, x, z, p, t => t < .12 || t > .86 ? 0x43130a : pick([0xb5411f, 0x9a3216, 0xc4531f], r), 8, .62);
}
/** 脆皮烧肉：金黄的皮，下面肥瘦相间 */
export function crispyPork(m: ColoredMesher, x: number, z: number, top: number, r: Rng) {
  let q = z + .03; for (const [w, c] of [[.012, 0xc98434], [.016, 0xeccfa6], [.012, 0xb06a42], [.012, 0xe8c79c], [.018, 0x9a5230]] as const) { m.color(c).box(x, q - w / 2, top - .3, top - .02, .15, w, 0, 1, true); q -= w; }
  for (let i = 0; i < 16; i++) chunk(m, x + (r() - .5) * .13, top - .04 - r() * .24, z + .031, .02, .006, .016, 0xdc9c46, r, 3);
}

/** 汤碗里的面：细面盘成几圈，铺上肉片、青菜和葱花。碗口半径 .1，汤面在 y */
export function noodleTop(m: ColoredMesher, x: number, z: number, y: number, r: Rng) {
  for (let i = 0; i < 20; i++) {
    const q = r() * 6.3, R = .022 + r() * .034, ox = x + (r() - .5) * .05, oz = z + (r() - .5) * .05, span = 1.5 + r(), n = 3; m.color(i % 3 ? 0xf2dfae : 0xe6cd92);
    for (let k = 0; k < n; k++) { const f = q + span * k / n, g = q + span * (k + 1) / n, w = (t: number) => y - .001 + .005 * Math.sin((t - q) / span * Math.PI); m.rod([ox + R * Math.cos(f), w(f), oz + R * Math.sin(f)], [ox + R * Math.cos(g), w(g), oz + R * Math.sin(g)], .0026, 4); }
  }
  for (let i = 0; i < 5; i++) chunk(m, x - .03 + (i % 3) * .024, y + .008, z + .012 + Math.floor(i / 3) * .024, .034, .006, .026, i % 2 ? 0x7c4028 : 0x935137, r, .6);
  for (let i = 0; i < 4; i++) leaf(m, x + .02 + r() * .025, y + .007, z - .035 + r() * .03, .055, .013, r() * 6.3, i % 2 ? 0x4c8a33 : 0x79ab4d, r);
  for (let i = 0; i < 12; i++) chunk(m, x + (r() - .5) * .11, y + .006, z + (r() - .5) * .11, .007, .003, .005, 0x5f9a3c, r, .5);
}
/** 砂锅饭：黑陶锅、米饭、腊味和青菜 */
export function claypot(clay: ColoredMesher, m: ColoredMesher, x: number, z: number, y: number, r: Rng) {
  lathe(clay, x, z, [[.06, y], [.088, y + .025], [.098, y + .055], [.1, y + .07], [.092, y + .072], [.088, y + .056]], t => t > .6 ? 0x4a3a30 : 0x2e2420, 16);
  clay.color(0x2e2420).rod([x + .09, y + .052, z], [x + .17, y + .066, z], .011, 7, .009);
  m.color(0xf4eee0).disc(x, z, .09, y + .058, 1, 16);
  for (let i = 0; i < 22; i++) chunk(m, x + (r() - .5) * .12, y + .06, z + (r() - .5) * .12, .01, .006, .006, 0xfaf6ea, r, 1);
  for (let i = 0; i < 8; i++) chunk(m, x - .03 + (i % 4) * .019, y + .066, z - .03 + Math.floor(i / 4) * .026, .027, .006, .018, i % 3 ? 0x9e2f22 : 0xc9654a, r, .5);
  for (let i = 0; i < 3; i++) leaf(m, x + .03, y + .066, z + .028 + i * .008, .07, .013, .5 + i * .3, 0x4c8a33, r);
}
/** 竹蒸笼：几层叠起，最上面一屉敞着，露出包子 */
export function steamer(wood: ColoredMesher, m: ColoredMesher, x: number, z: number, y: number, tiers: number, open: boolean, r: Rng) {
  const R = .165;
  for (let i = 0; i < tiers; i++) { const h = y + i * .085; wood.color(i % 2 ? 0xcda262 : 0xd8b074).rod([x, h, z], [x, h + .085, z], R, 22); for (const q of [.004, .07]) wood.color(0xa87c42).rod([x, h + q, z], [x, h + q + .012, z], R + .005, 22); }
  const t = y + tiers * .085;
  if (open) { wood.color(0xb98d50).disc(x, z, R - .01, t - .03, 1, 20); wood.color(0xd8b074).rod([x, t - .03, z], [x, t + .002, z], R, 22); for (let i = 0; i < 7; i++) { const a = i * Math.PI / 3, d = i < 6 ? .095 : 0; lathe(m, x + Math.cos(a) * d, z + Math.sin(a) * d, [[.004, t + .036], [.02, t + .03], [.04, t + .012], [.043, t - .006], [.036, t - .026]], () => 0xf8f3e8, 10, 1, k => 1 + .03 * (k % 2)); } }
  else { lathe(wood, x, z, [[R + .004, t], [R, t + .012], [R * .7, t + .034], [R * .3, t + .044], [.004, t + .046]], q => Math.floor(q * 9) % 2 ? 0xcda262 : 0xdab780, 22); wood.color(0xa87c42).rod([x - .02, t + .055, z], [x + .02, t + .055, z], .007, 7); }
  void r;
}

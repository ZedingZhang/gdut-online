// 人物外形：头脸、发型、衣着、背包，全部按参数生成一张蒙皮网格。模型朝 +z，脚底在 y=0。
import * as THREE from 'three';
import { clamp, lerp, makeRng, smooth } from '../util/math';
import { K, Mesher, table, type Lod, type Ring, type V3, type W } from './mesher';

export interface Look {
  skin: number; hair: number; hairStyle: 0 | 1 | 2 | 3 | 4; // 0 短碎 1 寸头 2 中长 3 马尾 4 丸子
  top: 'tee' | 'hoodie' | 'shirt' | 'camo'; topCol: number; topCol2: number;
  bottom: 'pants' | 'shorts' | 'skirt' | 'camo'; botCol: number; shoe: number; bag: number | null; glasses: boolean; height: number; slim: number;
  /** 0~1，决定五官的宽窄高低；缺省为标准脸 */ face?: number;
  /** 食堂工作服：白帽、口罩和围裙 */ kitchen?: boolean;
}
/** 前 17 根参与动作并烘焙给远处人群，其后仅用于近景表情、头发和背包。 */
export const B = { root: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, legL: 11, shinL: 12, footL: 13, legR: 14, shinR: 15, footR: 16, eye: 17, lash: 18, tail: 19, iris: 20, mouth: 21, pack: 22,
  knuckleL: 23, tipL: 24, knuckleR: 25, tipR: 26,
};
const CHIN = 1.545, EYE = 0.114, FACE_BONE_Y = 1.555;
export const REST: [number, number, number, number][] = [ // 父骨骼, 局部偏移
  [-1, 0, 0.93, 0], [0, 0, 0.11, 0], [1, 0, 0.2, 0], [2, 0, 0.23, -0.005], [3, 0, 0.085, 0.01],
  [2, 0.178, 0.165, -0.005], [5, 0.012, -0.265, 0], [6, 0, -0.245, 0], [2, -0.178, 0.165, -0.005], [8, -0.012, -0.265, 0], [9, 0, -0.245, 0],
  [0, 0.092, -0.03, 0], [11, 0, -0.415, 0.004], [12, 0, -0.415, -0.012], [0, -0.092, -0.03, 0], [14, 0, -0.415, 0.004], [15, 0, -0.415, -0.012],
  [4, 0, CHIN + EYE - 0.0015 - FACE_BONE_Y, 0.08], [4, 0, CHIN + EYE - 0.0015 - FACE_BONE_Y, 0.08], [4, 0, CHIN + 0.185 - FACE_BONE_Y, -0.115],
  [B.eye, 0, 0, 0], [B.head, 0, CHIN + 0.05 - FACE_BONE_Y, 0.07], [B.chest, 0, 0.16, -0.115],
  [B.handL, -0.002, -0.081, 0], [B.knuckleL, 0, -0.034, 0],
  [B.handR, 0.002, -0.081, 0], [B.knuckleR, 0, -0.034, 0],
];
const WORLD: THREE.Vector3[] = []; REST.forEach(([p, x, y, z], i) => { WORLD[i] = new THREE.Vector3(x, y, z); if (p >= 0) WORLD[i].add(WORLD[p]); });

// ---------------------------------------------------------------- 颜色
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
const shade = (c: number, k: number) => { tmp.set(c); return tmp.setRGB(clamp(tmp.r * k), clamp(tmp.g * k), clamp(tmp.b * k)).getHex(); };
const mix = (a: number, b: number, t: number) => tmp.set(a).lerp(tmp2.set(b), t).getHex();
const lum = (c: number) => { tmp.set(c); return tmp.r * 0.3 + tmp.g * 0.59 + tmp.b * 0.11; };

// ---------------------------------------------------------------- 头型。y 从下巴算起
const SKULL = [ // y, 半宽, 前, 后
  [-0.005, 0.017, 0.06, 0.02], [0, 0.03, 0.077, 0.012], [0.008, 0.041, 0.0865, 0.002], [0.02, 0.0535, 0.09, -0.012], [0.035, 0.0645, 0.0925, -0.028], [0.05, 0.0722, 0.093, -0.046], [0.068, 0.0775, 0.0945, -0.066], [0.09, 0.0818, 0.0955, -0.087],
  [0.115, 0.0845, 0.096, -0.1], [0.14, 0.0865, 0.0965, -0.107], [0.165, 0.0865, 0.0955, -0.109], [0.19, 0.0825, 0.09, -0.105], [0.212, 0.073, 0.079, -0.094], [0.23, 0.0575, 0.063, -0.077], [0.243, 0.039, 0.043, -0.055], [0.25, 0.02, 0.023, -0.033],
], N = 2.12;
/** 下颌收窄的程度，每次建模前按体型设定 */
let jaw = 0;
/** 五官的个体差异。同一个种子总得到同一张脸 */
const PLAIN = { nose: 1, wing: 1, eye: 1, brow: 1, browY: 0, mouth: 1, cheek: 0, jaw: 0, lip: 1 };
let F = PLAIN;
export function faceOf(seed?: number) {
  if (seed === undefined) return PLAIN;
  const q = (k: number) => { const s = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  return { nose: 1 + .2 * q(1), wing: 1 + .13 * q(2), eye: 1 + .13 * q(3), brow: 1 + .24 * q(4), browY: .0014 * q(5), mouth: 1 + .09 * q(6), cheek: .5 * q(7), jaw: .055 * q(8), lip: 1 + .2 * q(9) };
}
const skull = (y: number) => { const hw = table(SKULL, y, 1, true) * (1 - jaw * smooth(0.085, 0, y)), f = table(SKULL, y, 2, true), k = table(SKULL, y, 3, true), zc = f - (f - k) * 0.55; return { hw, zc, f: f - zc, k: zc - k }; };
const bump = (x: number, s: number) => Math.exp(-(x / s) * (x / s));
/** 脸部起伏：眉弓、眼窝、鼻、颧、唇、下巴 */
function relief(x: number, y: number) {
  const ax = Math.abs(x), t = clamp((0.127 - y) / 0.046);
  const nose = (0.0032 + 0.0118 * F.nose * t ** 1.35) * smooth(0.151, 0.117, y) * smooth(0.063, 0.0805, y);
  // 法令纹从鼻翼斜向嘴角，泪沟贴着下眼睑，都只有不到一毫米深
  const smile = bump(ax - 0.0165 - (0.078 - y) * 0.52, 0.0036) * smooth(0.049, 0.06, y) * smooth(0.083, 0.074, y);
  return nose * bump(x, lerp(0.0074, 0.0096, t)) + 0.0047 * bump(ax - 0.0118 * F.wing, 0.0043) * bump(y - 0.0755, 0.0052)
    + 0.0021 * bump(x, 0.0068) * bump(y - 0.0805, 0.0055) - 0.0013 * bump(x, 0.003) * bump(y - 0.064, 0.0045)
    - 0.0056 * bump(ax - 0.031, 0.0185) * bump(y - EYE - 0.002, 0.0145)
    + 0.0042 * bump(ax - 0.034, 0.0122) * bump(y - EYE, 0.0078)
    + 0.0013 * bump(ax - 0.035, 0.0135) * bump(y - EYE - 0.0112, 0.0032)
    - 0.0008 * bump(ax - 0.03, 0.013) * bump(y - EYE + 0.0125, 0.0026)
    + 0.0027 * bump(ax - 0.033, 0.021) * bump(y - 0.1385, 0.0075)
    - 0.0011 * smile - 0.0019 * bump(ax - 0.052, 0.014) * bump(y - 0.058, 0.016)
    + 0.0035 * (1 + F.cheek) * bump(ax - 0.048, 0.02) * bump(y - 0.09, 0.015) + bump(x, 0.0185) * (0.0026 * bump(y - 0.0565, 0.0042) + 0.0034 * bump(y - 0.0475, 0.0045) - 0.0014 * bump(y - 0.052, 0.0016) - 0.0018 * bump(y - 0.039, 0.005)) + 0.0026 * bump(x, 0.021) * bump(y - 0.018, 0.012);
}
/** 脸的正面：给定 x、y 求 z */
const faceZ = (x: number, y: number) => { const s = skull(y); return s.zc + s.f * Math.max(0, 1 - Math.min(1, Math.abs(x) / s.hw) ** N) ** (1 / N) + relief(x, y); };
const HC = { y: 0.135, z: -0.008 };
/** 从颅心出发、与头顶夹角 th、方位 a（0 为正前）的头皮点，向外抬 off */
function scalp(th: number, a: number, off: number): V3 {
  const dx = Math.sin(th) * Math.sin(a), dy = Math.cos(th), dz = Math.sin(th) * Math.cos(a); let lo = 0, hi = 0.2;
  for (let i = 0; i < 14; i++) { const r = (lo + hi) / 2, y = HC.y + dy * r; let inside = y > -0.005 && y < 0.2515; if (inside) { const s = skull(y), z = HC.z + dz * r - s.zc; inside = (Math.abs(dx * r) / s.hw) ** N + (Math.abs(z) / (z > 0 ? s.f : s.k)) ** N < 1; } if (inside) lo = r; else hi = r; }
  const r = lo + off; return [dx * r, CHIN + HC.y + dy * r, HC.z + dz * r];
}
/** 方位 a 上高度为 y（下巴起算）处的夹角 */
function angleAt(a: number, y: number) {
  // 直接在给定高度的超椭圆截面求半径，避免每次二分都再次沿球面射线求交。
  const s = skull(y), dx = Math.sin(a) / s.hw, dz = Math.cos(a);
  let lo = 0, hi = 0.16;
  for (let i = 0; i < 13; i++) {
    const r = (lo + hi) * 0.5, z = HC.z + dz * r - s.zc;
    if (Math.abs(dx * r) ** N + (Math.abs(z) / (z > 0 ? s.f : s.k)) ** N < 1) lo = r;
    else hi = r;
  }
  return Math.atan2((lo + hi) * 0.5, y - HC.y);
}
const outward = (p: V3): V3 => { const v = new THREE.Vector3(p[0], p[1] - CHIN - HC.y, p[2] - HC.z).normalize(); return [v.x, v.y, v.z]; };

function buildHead(b: Mesher, L: Look, fem: boolean) {
  const lod = b.lod, H: W = [B.head, B.head], base = new THREE.Color(L.skin), warm = new THREE.Color(L.skin).multiply(new THREE.Color(1.08, 0.64, 0.62)), c = new THREE.Color(); b.kind = K.skin;
  const ys = b.closeUp ? [-0.005, 0, 0.007, 0.015, 0.024, 0.033, 0.04, 0.0445, 0.0482, 0.0515, 0.0555, 0.0595, 0.064, 0.068, 0.071, 0.074, 0.077, 0.08, 0.083, 0.0865, 0.091, 0.096, 0.101, 0.105, 0.109, 0.113, 0.117, 0.121, 0.125, 0.129, 0.134, 0.139, 0.145, 0.153, 0.165, 0.182, 0.2, 0.22, 0.24, 0.25] : lod === 0 ? [-0.005, 0, 0.007, 0.015, 0.024, 0.033, 0.04, 0.0445, 0.0482, 0.052, 0.0555, 0.0595, 0.064, 0.0685, 0.071, 0.0745, 0.078, 0.081, 0.084, 0.088, 0.095, 0.102, 0.107, 0.111, 0.116, 0.12, 0.125, 0.131, 0.14, 0.151, 0.165, 0.182, 0.2, 0.22, 0.24, 0.25] : lod === 1 ? [-0.005, 0.01, 0.045, 0.08, 0.12, 0.17, 0.215, 0.25] : [-0.005, 0.03, 0.1, 0.18, 0.25], nu = b.closeUp ? 58 : lod === 0 ? 48 : lod === 1 ? 12 : 8;
  const head = b.grid(nu, ys.length - 1, (u, v) => { // 正面的经线更密，五官才立得住
    const q = u * 2 - 1, a = Math.PI * (lod ? q : 0.36 * q + 0.64 * q ** 3), y = ys[Math.round(v * (ys.length - 1))], s = skull(y), sa = Math.sin(a), ca = Math.cos(a), x = Math.sign(sa) * Math.abs(sa) ** (2 / N) * s.hw, z = s.zc + Math.sign(ca) * Math.abs(ca) ** (2 / N) * (ca > 0 ? s.f : s.k); return [x, CHIN + y, z + (ca > 0 && !lod ? relief(x, y) * smooth(0, 0.3, ca) : 0)];
  }, H, (u, v) => { const q = u * 2 - 1, a = Math.PI * (lod ? q : 0.36 * q + 0.64 * q ** 3), y = ys[Math.round(v * (ys.length - 1))], x = Math.sin(a) * 0.085; if (Math.cos(a) < 0) return base;
    const cheek = bump(Math.abs(x) - 0.047, 0.024) * bump(y - 0.091, 0.013);
    const orbit = bump(Math.abs(x) - 0.032, 0.022) * bump(y - 0.122, 0.014);
    const fringe = L.hairStyle === 1 || L.top === 'camo' ? 0.183 : 0.154 + Math.cos(x * 160) * 0.003;
    const ao = 1 - 0.23 * orbit - 0.31 * smooth(fringe - 0.021, fringe + 0.017, y)
      - 0.21 * smooth(0.025, -0.005, y) - 0.12 * smooth(0.063, 0.084, Math.abs(x))
      - 0.075 * bump(x, 0.011) * bump(y - 0.07, 0.0035)
      - 0.09 * bump(x, 0.015) * bump(y - 0.041, 0.004);
    const flush = 0.34 * cheek + 0.24 * bump(x, 0.012) * bump(y - 0.078, 0.008) + 0.17 * orbit + 0.1 * bump(x, 0.02) * bump(y - 0.015, 0.012);
    return c.copy(base).lerp(warm, flush * (fem ? 1 : 0.79)).multiplyScalar(ao);
  });
  // 脖子
  const nk = fem ? 0.9 : 1, dn = L.skin; // 胸锁乳突肌从耳后斜向锁骨窝，男生多一处喉结
  const throat = (a: number, y: number) => {
    const f = Math.abs(Math.atan2(Math.cos(a), Math.sin(a))), t = clamp((y - 1.44) / 0.12);
    return 0.0034 * bump(f - lerp(0.42, 1.45, t), 0.24) - 0.0022 * bump(f, 0.3) * smooth(1.49, 1.45, y)
      + (fem ? 0 : 0.0036 * bump(f, 0.2) * bump(y - 1.503, 0.012));
  };
  const nape = b.loft([{ c: [0, 1.43, -0.012], rx: 0.058 * nk, rz: 0.056, w: [2, 3, 0.4], col: L.skin, lod: 1 }, { c: [0, 1.475, -0.006], rx: 0.053 * nk, rz: 0.052, w: [2, 3, 0.7], col: L.skin }, { c: [0, 1.49, -0.004], rx: 0.0525 * nk, rz: 0.0515, w: [2, 3, 0.8], col: L.skin, lod: 0 }, { c: [0, 1.504, -0.002], rx: 0.052 * nk, rz: 0.051, w: [2, 3, 0.9], col: L.skin, lod: 0 }, { c: [0, 1.52, 0], rx: 0.051 * nk, rz: 0.05, w: [3, 3], col: dn, lod: 1 }, { c: [0, 1.555, 0.004], rx: 0.052 * nk, rz: 0.052, w: [3, 4, 0.6], col: dn }, { c: [0, 1.6, 0], rx: 0.056 * nk, rz: 0.055, w: [4, 4], col: dn, lod: 1 }], b.closeUp ? 26 : 14, { disp: throat });
  // 下巴的遮挡只落在颈前，颈后与发际线下的皮肤连成一片
  for (let i = nape[0]; i < nape[1]; i++) {
    const y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2], k = 1 - 0.36 * smooth(1.478, 1.524, y) * smooth(-0.036, 0.03, z);
    for (let j = 0; j < 3; j++) b.col[i * 3 + j] *= k;
  }
  b.weld(head, nape, 0.026);
  if (lod === 2) return;
  const on = (off: number) => (x: number, y: number): V3 => [x, CHIN + y, faceZ(x, y) + off + (lod ? 0.005 : 0)], ex = 0.0335, hc = lum(L.hair) > 0.12 ? shade(L.hair, 0.6) : L.hair, brow = mix(hc, L.skin, fem ? 0.22 : 0.08);
  if (lod === 1) { b.kind = K.hard; for (const s of [-1, 1]) { b.patch([[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => [s * ex + x * 0.0135, EYE + 0.001 + y * 0.0072]), [s * ex, EYE], on(0.001), H, 0x2a1c16); b.patch([[0.018, 0], [0, 0.004], [-0.018, 0], [0, -0.003]].map(([x, y]) => [s * 0.035 + x, 0.14 + y]), [s * 0.035, 0.14], on(0.001), H, brow); } return; }
  // 眼睛：杏仁形眼白、虹膜、瞳孔和高光，上睫毛单独一根骨骼以便眨眼
  const E: W = [B.eye, B.eye], A: W = [B.lash, B.lash], ew = (fem ? 0.0168 : 0.0162) * (0.6 + 0.4 * F.eye), hu = (fem ? 0.0077 : 0.0064) * F.eye, hl = (fem ? 0.0054 : 0.0047) * F.eye, up = (t: number) => hu * Math.max(0, 1 - Math.abs(t) ** 2.3) ** 0.8, low = (t: number) => -hl * Math.max(0, 1 - Math.abs(t) ** 2.2) ** 0.85;
  for (const s of [-1, 1]) {
    const Y = (t: number, y: number) => EYE + y + t * 0.0012;
    // 杏仁形眼球表面沿着眼窝起伏，眼角和眼睑下方留一点暖灰色。
    b.kind = K.hard;
    b.grid(16, 4, (u, v) => {
      const t = s * (2 * u - 1);
      return on(0.0013)(s * (ex + t * ew), Y(t, lerp(low(t), up(t), v)));
    }, E, (u, v) => {
      const edge = Math.abs(u * 2 - 1);
      return shade(mix(0xd3cac1, 0xa8655c, 0.62 * edge ** 3), 1 - 0.46 * v ** 3 - 0.2 * edge * edge);
    });
    // 虹膜只用一层几何体。复用顶点色 RG 保存圆盘坐标，交给材质绘制瞳孔和眼神光。
    const ir = fem ? 0.0074 : 0.0068, cx = s * (ex - 0.001), cy = EYE + 0.0014;
    const uv = new THREE.Color();
    b.kind = K.iris;
    b.grid(18, 4, (u, v) => {
      const a = (u - 0.5) * Math.PI, x = cx + Math.sin(a) * ir, t = (s * x - ex) / ew;
      const h = Math.cos(a) * ir;
      const y = lerp(Math.max(cy - h, Y(t, low(t))), Math.min(cy + h, Y(t, up(t))), v);
      uv.setRGB(0.5 + (x - cx) / (2 * ir), 0.5 + (y - cy) / (2 * ir), 0);
      return on(0.0023)(x, y);
    }, [B.iris, B.iris], () => uv);
    b.kind = K.hard;
    // 上睫毛线、双眼皮褶、下眼线、眉毛
    const band = (n: number, f: (t: number) => [number, number, number], off: number, skin: W, col: number, both = false) => {
      // 眉毛分三排，毛流从眉头朝外上方，上下边缘和眉尾疏开
      const brows = b.kind === K.hair;
      b.grid(n, brows ? 4 : 1, (u, v) => { const t = s > 0 ? u : 1 - u, [x, y, h] = f(t); return on(off)(s * x, y + h * (v - 0.5)); }, skin, col, both,
        brows ? (u, v) => { const t = s > 0 ? u : 1 - u; return [t * 0.024 - v * 0.004 * (1 - t * 1.6), 0.5 + 0.42 * Math.max(Math.abs(v * 2 - 1) ** 1.5, smooth(0.16, 0, t), smooth(0.8, 1, t))]; } : undefined);
    };
    band(16, (q) => {
      const t = q * (fem ? 2.16 : 2.03) - 1.02;
      const h = (fem ? 0.0028 : 0.0019) * (0.16 + 0.84 * smooth(0, 0.65, q)) * (1 - smooth(0.9, 1.02, q));
      return [ex + t * ew, Y(t, up(clamp(t, -1, 1))) + h * 0.28 + Math.max(0, t - 0.94) * 0.014, h];
    }, 0.003, A, 0x291a1c, true);
    b.kind = K.skin;
    band(12, (q) => {
      const t = q * 1.82 - 0.88, taper = Math.sin(q * Math.PI);
      return [ex + t * ew, Y(t, up(t)) + 0.0028, 0.0008 * taper];
    }, 0.0014, H, mix(L.skin, 0xa15249, 0.59));
    band(10, (q) => {
      const t = q * 1.61 - 0.68;
      return [ex + t * ew, Y(t, low(t)) - 0.00025, 0.00035 + 0.00075 * q];
    }, 0.0018, E, mix(L.skin, 0x8d4537, 0.73));
    band(9, (q) => {
      const t = q * 1.4 - 0.64;
      return [ex + t * ew, Y(t, low(t)) - 0.0018, 0.0016 * Math.sin(Math.PI * q)];
    }, 0.00085, H, shade(L.skin, 1.13));
    b.kind = K.hair;
    band(14, (q) => [
      lerp(0.0145, 0.0525, q), 0.1345 + F.browY + 0.0052 * Math.sin(q * 2.58) - q * q * 0.0021,
      (fem ? 0.0056 : 0.0078) * F.brow * (1 - q ** 2.2) ** 0.85 * lerp(0.42, 1, smooth(-0.05, 0.25, q)) + 0.00025,
    ], 0.0013, H, brow);
    // 耳朵
    b.kind = K.skin; const ear = new THREE.SphereGeometry(1, 12, 10), p = ear.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * s, y = p.getY(i), z = p.getZ(i), r = Math.hypot(y, z), rim = smooth(0.45, 0.8, r); p.setXYZ(i, s * (x > 0 ? x * (0.35 + 0.65 * rim) : x), y * (y < 0 ? 0.92 : 1), z * (y < 0 ? 0.72 : 1)); } ear.computeVertexNormals();
    b.geo(ear, H, mix(L.skin, 0xd9705c, 0.13), new THREE.Matrix4().compose(new THREE.Vector3(s * 0.0845, CHIN + 0.108, -0.006), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, s * -0.42, s * -0.1)), new THREE.Vector3(0.0095, 0.029, 0.0185)));
    // 耳轮和耳甲，沿侧面包住耳廓。
    const earPoint = (x: number, y: number, z: number): V3 =>
      [s * (0.0845 + x + y * .11 - z * .4), CHIN + .108 + y + z * .17, -.006 + z + x * .42 - y * .18];
    const helix: V3[] = [], widths: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = -1.65 + i * .403;
      helix.push(earPoint(.006, Math.sin(a) * .021, -Math.cos(a) * .013));
      widths.push(.0012 + .0015 * Math.sin(i * Math.PI / 12));
    }
    b.sweep(helix, helix.map(() => [s, 0, .4]), widths, widths, H, shade(L.skin, 1.015), { seg: 5 });
    b.sweep([earPoint(.005, -.012, .002), earPoint(.006, -.003, -.005), earPoint(.006, .007, -.003), earPoint(.005, .012, .004)],
      Array<V3>(4).fill([s, 0, .4]), [.001, .004, .003, .001], [.001, .0016, .0013, .001], H, mix(L.skin, 0x9c4432, .54), { seg: 5 });
  }
  // 嘴唇
  b.kind = K.skin; const lip = mix(L.skin, 0xb04a45, fem ? 0.5 : 0.36), mw = (fem ? 0.0205 : 0.0228) * F.mouth, line = (t: number) => 0.0514 + 0.0026 * t * t + 0.00045 * Math.sin(t * 4.1), lipBand = (f: (t: number) => [number, number], col: number, off: number, jaw = false) => b.grid(14, 2, (u, v) => { const t = u * 2 - 1, [lo, hi] = f(t); return on(off + 0.0016 * Math.sin(v * Math.PI) * edge(t))(t * mw, lerp(lo, hi, v)); }, (u) => [B.head, B.mouth, jaw ? edge(u * 2 - 1) : 0], col), edge = (t: number) => Math.max(0, 1 - Math.abs(t) ** 2.4);
  lipBand((t) => [line(t), line(t) + edge(t) * F.lip * (0.0052 - 0.0014 * bump(t, 0.16))], lip, 0.001);
  lipBand((t) => [line(t) - edge(t) * 0.0064 * F.lip, line(t)], mix(lip, 0xffb0a0, 0.19), 0.001, true);
  b.grid(14, 1, (u, v) => {
    const t = u * 2 - 1;
    return on(0.0016)(t * mw, line(t) + (v - 0.5) * (0.0014 * edge(t) + 0.0002));
  }, (u, v) => [B.head, B.mouth, (1 - v) * edge(u * 2 - 1)], mix(lip, 0x3a120e, 0.79));
  for (const s of [-1, 1]) b.patch([[1, 0], [0.5, 0.8], [-0.5, 0.8], [-1, 0], [-0.5, -0.8], [0.5, -0.8]].map(([x, y]) => [s * 0.0065 + x * 0.00192, 0.0712 + y * 0.00082 + s * x * 0.00028]), [s * 0.0065, 0.0712], on(0.0011), H, mix(L.skin, 0x6d211d, 0.49));
  if (L.glasses) {
    b.kind = K.hard; const fr = 0x222226, gz = faceZ(ex, EYE) + 0.0125, loop: V3[] = [], n: V3[] = []; for (let i = 0; i < 22; i++) { const q = (i / 22) * Math.PI * 2, e = 0.82; loop.push([Math.sign(Math.cos(q)) * Math.abs(Math.cos(q)) ** e * 0.0235, Math.sign(Math.sin(q)) * Math.abs(Math.sin(q)) ** e * 0.0195, 0]); n.push([0, 0, 1]); }
    for (const s of [-1, 1]) { b.sweep(loop.map(([x, y]): V3 => [s * 0.0345 + x, CHIN + EYE - 0.001 + y, gz - Math.max(0, x * s) * 0.22]), n, loop.map(() => 0.0014), loop.map(() => 0.0016), H, fr, { seg: 5, closed: true }); b.sweep([[s * 0.0575, CHIN + EYE + 0.006, gz - 0.005], [s * 0.072, CHIN + EYE + 0.007, gz - 0.022], [s * 0.0885, CHIN + EYE + 0.009, 0.02], [s * 0.0905, CHIN + EYE + 0.007, -0.02]], [[s, 0, 0.6], [s, 0, 0.4], [s, 0, 0], [s, 0, 0]], [0.0022, 0.0022, 0.002, 0.002], [0.0011, 0.0011, 0.0011, 0.0011], H, fr, { seg: 4 }); }
    b.sweep([[-0.0115, CHIN + EYE + 0.002, gz], [0, CHIN + EYE + 0.0045, gz + 0.0015], [0.0115, CHIN + EYE + 0.002, gz]], [[0, 0, 1], [0, 0, 1], [0, 0, 1]], [0.0013, 0.0013, 0.0013], [0.0014, 0.0014, 0.0014], H, fr, { seg: 5 });
  }
}

// ---------------------------------------------------------------- 发型
const LINE = { // 发际线：方位 → 高度
  crop: [[0, 0.202], [0.45, 0.199], [0.8, 0.188], [1.0, 0.158], [1.12, 0.122], [1.3, 0.116], [1.42, 0.136], [1.75, 0.139], [1.95, 0.112], [2.3, 0.078], [2.7, 0.056], [3.1416, 0.05]],
  long: [[0, 0.204], [0.45, 0.2], [0.8, 0.186], [1.02, 0.155], [1.2, 0.132], [1.42, 0.137], [1.75, 0.137], [1.95, 0.108], [2.3, 0.07], [2.7, 0.048], [3.1416, 0.042]],
};
function buildHair(b: Mesher, L: Look) {
  const lod = b.lod, H: W = [B.head, B.head], hc = mix(L.hair, 0x453444, 0.14), r = makeRng(L.hairStyle * 7 + 3), st = L.top === 'camo' || L.kitchen ? 1 : L.hairStyle, line = st < 2 ? LINE.crop : LINE.long; b.kind = K.hair;
  const vol = st === 1 ? [0.0072, 0.0026] : st === 0 ? [0.023, 0.009] : st === 2 ? [0.019, 0.015] : [0.014, 0.0085], thick = (th: number) => lerp(vol[1], vol[0], smooth(1.45, 0.55, th)); // 顶部、两侧的厚度
  const nu = lod === 0 ? 40 : lod === 1 ? 14 : 8, nv = lod === 0 ? 10 : lod === 1 ? 5 : 3, ends: number[] = []; for (let i = 0; i <= nu; i++) ends.push(angleAt(((i / nu) * 2 - 1) * Math.PI, table(line, Math.abs((i / nu) * 2 - 1) * Math.PI, 1) + (lod ? 0 : 0.0032 * Math.sin((i % nu) * 2.4) * Math.sin((i % nu) * 0.93 + 1)) - (lod === 2 && st !== 1 ? 0.018 * smooth(1, 0.5, Math.abs((i / nu) * 2 - 1) * Math.PI) : 0)));
  /** 寸头从发际往上逐渐变密，鬓角和后颈推得更高 */
  const fade = (u: number, v: number) => { const side = smooth(0.7, 1.25, Math.abs(u * 2 - 1) * Math.PI); return smooth(0.13 + 0.3 * side, 0, v); };
  b.grid(nu, nv, (u, v) => { const a = (u * 2 - 1) * Math.PI, end = ends[Math.round(u * nu)], th = end * (1 - v), e = 1 - v, clump = st === 1 || lod ? 0 : 0.0022 * Math.sin(a * 13 + Math.sin(th * 4) * 1.6) * Math.sin(Math.min(1, e * 1.3) * Math.PI); return scalp(th, a, e > 0.999 ? (lod ? 0.003 : -0.001) : thick(th) * Math.min(1, ((1 - e) / 0.16) ** 0.5) + clump); }, H, (u, v) => st === 1 && !lod ? mix(hc, L.skin, 0.4 * fade(u, v)) : v < 0.01 ? shade(hc, 0.85) : hc, false, (u, v) => st === 1 ? [-1, fade(u, v)] : [(u * 2 - 1) * 0.27, v < 0.01 ? 0.98 : v < 0.11 ? 0.42 : 0]);
  if (st === 1) return;
  /** 贴着头皮的一缕：从 (a0,th0) 到 (a1,th1)，两端离头皮 l0、l1 */
  const lock = (a0: number, t0: number, a1: number, t1: number, l0: number, l1: number, w: number, t: number, k = 1, bend = 0) => {
    const fine = w < 0.006, n = lod ? 3 : !b.closeUp ? 5 : fine || t1 - t0 < 0.82 ? 6 : 9;
    const p: V3[] = [], ns: V3[] = [], ws: number[] = [], ts: number[] = [];
    for (let i = 0; i <= n; i++) {
      const q = i / n, arc = Math.sin(q * Math.PI);
      const a = lerp(a0, a1, q ** 1.25) + bend * arc * (0.45 + q);
      const pt = scalp(lerp(t0, t1, q), a, lerp(l0, l1, q) + arc * (fine ? 0.008 : 0.0055));
      p.push(pt); ns.push(outward(pt));
      const f = (0.58 + 0.42 * smooth(0, 0.37, q)) * (1 - smooth(0.41, 1, q)) ** 0.63;
      ws.push(w * f + 0.00035); ts.push(t * f + 0.00024);
    }
    const root = shade(hc, k * 0.77), mid = shade(hc, k * 1.09), tip = shade(hc, k * 0.89);
    b.sweep(p, ns, ws, ts, H, i => i < 2 ? root : i > n - 2 ? tip : mid, { seg: fine || lod ? 4 : b.closeUp ? 6 : 5 });
  };
  const fall = (a: number, bottom: number, w: number, t: number, off: number, k: number, curl: number) => { // 长发：先贴头皮，过了耳朵垂直落下
    const p: V3[] = [], n: V3[] = [], ws: number[] = [], ts: number[] = [], t1 = angleAt(a, 0.125), A = lod ? 2 : 5, D = lod ? 2 : 5, e = scalp(t1, a, off); for (let i = 0; i <= A; i++) { const q = i / A, pt = scalp(lerp(0.32, t1, q), a, lerp(thick(0.3) - 0.003, off, q)); p.push(pt); n.push(outward(pt)); ws.push(w * lerp(0.55, 1, q)); ts.push(t); }
    const l = Math.hypot(e[0], e[2] + 0.01), d: V3 = [e[0] / l, 0, (e[2] + 0.01) / l]; for (let i = 1; i <= D; i++) { const q = i / D, o = Math.sin(q * 2.4) * 0.006 - curl * q * q; p.push([e[0] + d[0] * o + d[2] * q * (0.005 - 0.009 * q), lerp(e[1], CHIN + bottom, q), e[2] + d[2] * o - d[0] * q * (0.005 - 0.009 * q)]); n.push(d); const f = (1 - smooth(0.38, 1, q)) ** 0.51; ws.push(w * f + 0.0008); ts.push(t * f + 0.0006); } b.sweep(p, n, ws, ts, H, shade(hc, k), { seg: 6, feather: 0.34 }); };
  // 左右分缝处露出额头，随发流逐渐加长，两侧鬓角贴颊。
  const fringe = () => {
    if (lod === 2) return;
    const dir = st === 4 ? -1 : 1, part = st === 2 ? -0.09 : -0.46;
    if (lod) {
      for (const a of [-0.78, -0.28, 0.22, 0.72]) {
        lock(dir * (a * 0.6 + part * 0.4), 0.46, dir * a, angleAt(a, 0.15), 0.013, 0.006, 0.036, 0.007);
      }
      return;
    }
    // 每束的末端方位、离下巴高度、半宽（毫米）。相邻发束以不同弧度交叠。
    const cuts = st === 2
      ? [[-1.04, 116, 14], [-0.91, 134, 16], [-0.66, 151, 19], [-0.52, 142, 16], [-0.25, 149, 18],
         [-0.09, 156, 14], [0.12, 146, 18], [0.33, 140, 17], [0.51, 151, 19], [0.76, 141, 20], [0.93, 131, 14]]
      : [[-1.04, 122, 15], [-0.91, 142, 18], [-0.76, 145, 19], [-0.54, 161, 17],
         [-0.31, 146, 16], [-0.14, 154, 20], [0.13, 161, 23], [0.34, 143, 19], [0.54, 149, 21],
         [0.82, 132, 19], [0.91, 148, 15], [1.07, 122, 14]];
    for (const [i, [end, mm, width]] of cuts.entries()) {
      const side = end < part ? -dir : dir, root = dir * lerp(part, end, st === 2 ? 0.51 : 0.36);
      const y = mm / 1000 + (st < 2 ? 0 : 0.003), lift = 0.006 + (i % 3) * 0.002;
      const t = 0.34 + r() * 0.22, bend = -side * (0.09 + r() * 0.09);
      lock(root, t, dir * end, angleAt(end, y), thick(t) - 0.005, lift, width / 1000, 0.0054, 0.86 + r() * 0.26, bend);
      if (b.closeUp && i % 3 !== 0) {
        const a = dir * end + side * (0.055 + r() * 0.055);
        lock(root + side * 0.07, t + 0.14, a, angleAt(a, y - 0.006 + r() * 0.014),
          thick(t), lift + 0.003, 0.0025 + r() * 0.0024, 0.0017, 1.2 + r() * 0.29, bend * 1.07);
      }
    }
  };
  if (st === 0) {
    fringe(); if (lod) return;
    // 从发旋梳向鬓角和后脑，末端收进底层，避免头顶出现游离的三角片。
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, t = 0.08 + r() * 0.32;
      lock(a - 0.36, t, a + 0.38, 0.93 + r() * 0.42, 0.019, 0.01 + r() * 0.003, 0.015 + r() * 0.005, 0.005, 0.91 + r() * 0.28, -0.07);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const a = s * (1.1 + i * 0.106);
      lock(a - 0.19 * s, 0.74, a, angleAt(a, [0.109, 0.102, 0.123, 0.13, 0.136][i]), 0.015, 0.003, 0.011, 0.0038, 0.86 + r() * 0.2, 0.08 * s);
    }
    for (let i = -6; i <= 6; i++) {
      const a = Math.PI + i * 0.19, y = 0.038 + i * i * 0.0016 + r() * 0.009;
      lock(a - 0.24, 0.93, a, angleAt(a, y), 0.012, 0.0025, 0.015, 0.0045, 0.86 + r() * 0.23, 0.09);
    }
  } else if (st === 2) {
    const n = lod === 0 ? 10 : lod === 1 ? 4 : 2; for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = lerp(1.0, 3.02, n > 1 ? i / (n - 1) : 0); fall(s * a, -0.048 + 0.03 * smooth(1.5, 0.95, a) + (lod ? 0 : r() * 0.012), lod ? 0.034 : 0.0215, lod ? 0.014 : 0.0095, 0.0155 + (lod ? 0 : (i % 2) * 0.003), 0.88 + r() * 0.24, 0.016); }
    b.grid(lod ? 8 : 18, 2, (u, v) => { const a = lerp(1.15, Math.PI * 2 - 1.15, u), p = scalp(angleAt(a, 0.115), a, 0.009), k = lerp(0.9, 1, v); return [p[0] * k, lerp(CHIN - 0.03, p[1] + 0.02, v), p[2] * k]; }, H, shade(hc, 0.7), true, (u, v) => [u * 0.32, v ? 0.35 : 0.97]); // 内层，挡住脖子后面的空隙
    fringe();
  } else {
    fringe();
    if (!lod) { for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const a = s * (1.0 + i * 0.1), e = scalp(angleAt(a, 0.135), a, 0.006), p: V3[] = [scalp(0.75, a * 0.9, 0.012), scalp(angleAt(a, 0.165), a, 0.009), e, [e[0] * 1.02, CHIN + 0.095, e[2] + 0.004], [e[0] * 0.99, CHIN + 0.056 + i * 0.012, e[2] + 0.007]]; b.sweep(p, p.map(outward), [0.006, 0.009, 0.0075, 0.005, 0.0008], [0.004, 0.004, 0.0035, 0.003, 0.0006], H, shade(hc, 0.95 + i * 0.12), { seg: 6 }); }
      for (let i = 0; i < 16; i++) { const a = 0.5 + (i / 15) * (Math.PI * 2 - 1), bk = st === 3 ? 0.95 : 0.42, e = Math.PI + (a - Math.PI) * 0.12, t1 = Math.min(angleAt(a, table(line, a > Math.PI ? Math.PI * 2 - a : a, 1) + 0.014), 1.9), p0 = scalp(t1, a, 0.004), p2 = scalp(bk, e, 0.013), p: V3[] = [], n: V3[] = []; for (let k = 0; k <= 5; k++) { const q = k / 5, v = new THREE.Vector3(...p0).lerp(new THREE.Vector3(...p2), q), d = v.clone().sub(new THREE.Vector3(0, CHIN + HC.y, HC.z)), th = Math.acos(clamp(d.y / d.length(), -1, 1)), pt = scalp(th, Math.atan2(d.x, d.z), lerp(0.004, 0.0135, Math.min(1, q * 2))); p.push(pt); n.push(outward(pt)); } b.sweep(p, n, [0.001, 0.011, 0.014, 0.014, 0.011, 0.006], [0.001, 0.003, 0.0035, 0.0035, 0.004, 0.004], H, shade(hc, 0.9 + (i % 3) * 0.1), { seg: 6 }); } } // 向后梳拢的发束
    if (st === 3) {
      const Tl: W = lod && !b.shadowOnly ? H : [B.tail, B.tail], ty = CHIN + 0.187, strands = lod ? 1 : 6; if (!lod) { b.kind = K.cloth; b.geo(new THREE.TorusGeometry(0.0165, 0.0065, 7, 14), H, 0xc23a4a, new THREE.Matrix4().compose(new THREE.Vector3(0, ty, -0.126), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 0, 0)), new THREE.Vector3(1, 1, 1.2))); b.kind = K.hair; }
      for (let i = 0; i < strands; i++) { const q = (i / strands) * Math.PI * 2, ox = lod ? 0 : Math.cos(q), oz = lod ? 0 : Math.sin(q), ln = 0.235 - (lod ? 0 : (i % 3) * 0.018), k = lod ? 2.1 : 1, prof = [[0, 0, 0.35], [0.016, 0.026, 0.75], [-0.022, 0.047, 1], [-0.08, 0.052, 1.1], [-0.15, 0.043, 0.95], [-ln, 0.034, 0.12]].filter((_, j) => !lod || j % 2 === 1 || j === 0); b.sweep(prof.map(([y, z, f]): V3 => [ox * 0.0145 * f, ty + y, -0.122 - z + oz * 0.012 * f]), prof.map((): V3 => (lod ? [0, 0.3, -1] : [ox * 0.6, 0.2, oz - 0.4])), prof.map((v) => 0.0165 * v[2] * k), prof.map((v) => 0.0105 * v[2] * k), Tl, shade(hc, 0.9 + (i % 3) * 0.11), { seg: 7, feather: 0.4 }); }
    } else {
      const c = new THREE.Vector3(0, CHIN + 0.268, -0.055), R = 0.043; b.geo(lod ? new THREE.SphereGeometry(R, 6, 4) : new THREE.SphereGeometry(R * 0.93, 14, 10), H, hc, new THREE.Matrix4().makeScale(1.08, 0.86, 1.08).setPosition(c)); if (lod) return;
      for (let i = 0; i < 5; i++) { const p: V3[] = [], n: V3[] = [], ph = i * 1.257; for (let k = 0; k <= 9; k++) { const q = k / 9, e = lerp(-0.75, 1.2, q), a = ph + q * 3.4, d = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e) * 0.82, Math.sin(a) * Math.cos(e)); p.push([c.x + d.x * R * 1.06, c.y + d.y * R, c.z + d.z * R * 1.06]); n.push([d.x, d.y, d.z]); } b.sweep(p, n, p.map((_, k) => 0.0125 * Math.sin((k / 9) * Math.PI) ** 0.5 + 0.0005), p.map((_, k) => 0.005 * Math.sin((k / 9) * Math.PI) ** 0.5 + 0.0005), H, shade(hc, 0.88 + (i % 3) * 0.13), { seg: 6 }); }
      b.kind = K.cloth; b.geo(new THREE.TorusGeometry(0.031, 0.006, 6, 16).rotateX(Math.PI / 2), H, 0x2f3a52, new THREE.Matrix4().setPosition(0, c.y - 0.029, c.z + 0.002));
    }
  }
}
function buildCap(b: Mesher) { // 作训帽
  const H: W = [B.head, B.head], c = 0x66743f, y = CHIN; b.kind = K.camo;
  b.loft([{ c: [0, y + 0.166, -0.006], rx: 0.0965, rz: 0.108, rb: 0.112, w: H, col: c, lod: 0 }, { c: [0, y + 0.17, -0.006], rx: 0.0995, rz: 0.1115, rb: 0.1155, w: H, col: c }, { c: [0, y + 0.194, -0.006], rx: 0.0995, rz: 0.111, rb: 0.115, w: H, col: c, lod: 0 }, { c: [0, y + 0.196, -0.006], rx: 0.0975, rz: 0.109, rb: 0.113, w: H, col: c, lod: 0 }, { c: [0, y + 0.25, -0.01], rx: 0.1, rz: 0.106, rb: 0.112, w: H, col: c }, { c: [0, y + 0.263, -0.012], rx: 0.0965, rz: 0.101, rb: 0.108, w: H, col: c, lod: 1 }, { c: [0, y + 0.269, -0.012], rx: 0.085, rz: 0.088, rb: 0.095, w: H, col: c, lod: 0 }], 26, { capB: true });
  b.grid(b.lod ? 5 : 16, b.lod ? 1 : 3, (u, v) => { const a = (u * 2 - 1) * 1.12, k = 1 - v, reach = 0.058 * Math.cos(a * 1.28) ** 0.8 * k; return [Math.sin(a) * (0.098 + reach * 0.35), y + 0.176 - k * 0.017 - (a * a) * 0.011, -0.006 + Math.cos(a) * 0.11 + reach]; }, H, c, true);
  if (!b.lod) { b.kind = K.hard; b.patch([...Array(10)].map((_, i): [number, number] => { const q = Math.PI / 2 + (i / 10) * Math.PI * 2, r = i % 2 ? 0.0046 : 0.011; return [Math.cos(q) * r, 0.222 + Math.sin(q) * r]; }), [0, 0.222], (x, yy) => [x, y + yy, 0.1035 - (x * x) * 6], H, 0xc22a2a); }
}

// 简化为校门轮廓的刺绣章，贴合衣料或背包的曲面，不用独立贴图或材质。
function crest(b: Mesher, w: W, surface: (x: number, y: number, depth: number) => V3, color: number) {
  const border: [number, number][] = [[0, -1.15], [0.72, -0.61], [0.92, -0.19], [1, 0.82], [0, 1.05], [-1, 0.82], [-0.92, -0.19], [-0.72, -0.61]];
  b.patch(border, [0, 0], (x, y) => surface(x, y, 0), w, 0xead5a3);
  b.patch(border, [0, 0], (x, y) => surface(x * 0.9, y * 0.9, 0.0007), w, color);
  const bar = (x: number, y: number, width: number, height: number) => b.grid(2, 1,
    (u, v) => surface(x + (u - 0.5) * width, y + (v - 0.5) * height, 0.0015), w, 0xfff6df);
  bar(0, 0.47, 0.78, 0.1); bar(0, 0.25, 1.32, 0.14);
  for (const x of [-0.49, -0.22, 0.22, 0.49]) bar(x, -0.05, 0.13, 0.54);
  bar(0, -0.41, 0.94, 0.1);
}

// ---------------------------------------------------------------- 衣着
type Body = (y: number) => { x: number; f: number; k: number; c: number };
const TORSO = [ // y, 半宽, 前, 后
  [0.845, 0.171, 0.118, 0.123], [0.9, 0.168, 0.117, 0.121], [0.96, 0.155, 0.111, 0.109], [1.03, 0.142, 0.107, 0.095], [1.1, 0.141, 0.108, 0.095], [1.18, 0.146, 0.112, 0.101], [1.26, 0.153, 0.115, 0.107], [1.33, 0.158, 0.112, 0.109], [1.38, 0.158, 0.104, 0.106], [1.415, 0.151, 0.092, 0.1], [1.442, 0.133, 0.079, 0.089], [1.464, 0.105, 0.066, 0.075], [1.482, 0.073, 0.056, 0.062],
];
function buildClothes(b: Mesher, L: Look, fem: boolean) {
  const lod = b.lod, S = L.slim, nk = fem ? 0.89 : 1, hood = L.top === 'hoodie', camo = L.top === 'camo', shirt = L.top === 'shirt', tc = L.topCol, bulk = hood ? 1.1 : camo ? 1.05 : shirt ? 1.02 : 1, cloth = camo ? K.camo : K.cloth, trim = hood ? shade(tc, 0.82) : L.topCol2 === tc ? 0xf4f4f0 : L.topCol2, ringer = L.top === 'tee' && (L.topCol2 >> 3) % 3 !== 0, sd = (L.topCol2 & 255) * 0.13;
  const body: Body = (y) => { const w = fem ? 1 - 0.07 * bump(y - 1.07, 0.09) + 0.035 * bump(y - 0.88, 0.07) : 1, up = smooth(1.49, 1.44, y), g = lerp(1, bulk, up); return { x: table(TORSO, y, 1, true) * lerp(nk, S, up) * w * g, f: table(TORSO, y, 2, true) * g * lerp(nk, fem ? 0.98 : 1, up), k: table(TORSO, y, 3, true) * g * lerp(nk, 1, up), c: y > 1.4 ? (y - 1.4) * -0.05 : 0.003 }; };
  const tw = (y: number): W => (y < 0.94 ? [0, 0] : y < 1.12 ? [0, 1, smooth(0.94, 1.12, y)] : y < 1.32 ? [1, 2, smooth(1.12, 1.32, y)] : y < 1.45 ? [2, 2] : [2, 3, clamp((y - 1.45) * 6, 0, 0.25)]), TILT = -0.32, tilt = (y: number) => TILT * smooth(1.4, 1.48, y);
  const ring = (y: number, col: number, l?: Lod, k = 1, d = 0): Ring => { const q = body(y); return { c: [0, y, q.c], rx: q.x * k + d, rz: q.f * k + d, rb: q.k * k + d, w: tw(y), col, pow: lerp(0.88, 1, smooth(1.36, 1.46, y)), lod: l, tilt: tilt(y) }; };
  const folds = (a: number, y: number) => {
    const side = Math.abs(Math.cos(a));
    const waist = 0.0048 * bump(y - 1.005 - 0.054 * Math.sin(a * 2 + sd), 0.056);
    return (0.0024 * Math.sin(a * 5 + y * 26 + sd) + 0.0018 * Math.sin(a * 3 - y * 41 + sd * 2)) * smooth(1.42, 1.2, y)
      + 0.0033 * Math.sin(a * 7 + sd) * smooth(0.99, 0.86, y)
      + waist * side * Math.sin(y * 101 - 3.4 * Math.sin(a * 2) + sd)
      + 0.0026 * bump(side - 0.56, 0.24) * Math.sin(y * 58 + Math.cos(a) * 8 + sd) * smooth(1.37, 1.22, y) * smooth(0.95, 1.04, y)
      - 0.004 * bump(side - 0.67, 0.14) * bump(y - 1.265, 0.18) * (L.bag !== null ? 1 : 0);
  };
  /** 躯干表面上的点：给定 x、y，前或后 */
  const on = (x: number, y: number, off = 0.003, back = false): V3 => { const q = body(y), e = 2 / lerp(0.88, 1, smooth(1.36, 1.46, y)), z = (1 - Math.min(0.98, Math.abs(x) / q.x) ** e) ** (1 / e) * (back ? -q.k : q.f); return [x, y + tilt(y) * z, q.c + z + (back ? -off : off)]; };
  b.kind = cloth; const hem = hood ? 0.872 : shirt ? 0.838 : camo ? 0.85 : 0.852;
  const lower: Ring[] = hood ? [ring(hem + 0.02, trim, 0, 0.88), ring(hem, trim, undefined, 0.93), ring(hem + 0.045, trim, 0, 0.94), ring(hem + 0.045, tc, 0, 0.945), ring(hem + 0.062, tc, 1, 1.03)] : [ring(hem + 0.03, shade(tc, 0.55), 0, 0.95), ring(hem + 0.002, shade(tc, 0.8), 0, 0.98), ring(hem, tc, undefined, 1, 0.002), ring(hem + 0.012, shade(tc, 0.93), 0, 1, 0.002), ring(hem + 0.014, tc, 0, 1, 0.001)];
  const neck: Ring[] = [ring(1.464, tc, 1), ring(1.48, tc)]; const torso = b.loft([...lower, ...[0.95, 0.97, 0.99, 1.01, 1.03, 1.05, 1.08, 1.13, 1.18, 1.23, 1.28, 1.33, 1.37, 1.4, 1.42, 1.442].map(y =>
    ring(y, tc, y === 1.03 || y === 1.28 || y === 1.4 ? undefined : y === 1.18 || y === 1.37 || y === 1.442 ? 1 : 0)), ...neck], b.closeUp ? 36 : 28, { disp: folds, capB: lod > 0 });
  if (!lod && !camo && !shirt) {
    crest(b, tw(1.341), (x, y, d) => on((0.055 + x * 0.021) * S, 1.341 + y * 0.021, 0.0055 + d), 0x9e2032);
  }
  // 领口
  if (!lod && (L.top === 'tee' || hood)) {
    const nc = ringer ? trim : shade(tc, 0.85);
    const R = (y: number, r: number, col = nc): Ring => ({
      c: [0, y, -0.005], rx: r * nk, rz: r * 0.94 * nk, rb: r * 0.94 * nk, w: tw(1.48), col, tilt: TILT,
    });
    b.loft([R(1.47, 0.085, shade(nc, 0.62)), R(1.472, 0.0855), R(1.481, 0.078), R(1.486, 0.074, shade(nc, 1.25)),
      R(1.49, 0.069), R(1.49, 0.064), R(1.475, 0.059, shade(nc, 0.36))], 32);
  }
  if (shirt || camo) { // 翻领、门襟和纽扣
    const cc = shirt ? shade(tc, 1.06) : tc, gap = .19;
    const prof = [[1.462, .069], [1.5, .0625], [1.508, .0645], [1.506, .0705], [1.482, .082]];
    const collar = (u: number, v: number): V3 => {
      const a = lerp(gap, Math.PI * 2 - gap, u), j = lod ? [0, 2, 4][Math.round(v * 2)] : Math.round(v * 4);
      const front = Math.min(a, 2 * Math.PI - a) - gap;
      const tip = j === 4 ? Math.max(0, 1 - front / 1.25) ** 1.52 : 0;
      const r = (prof[j][1] + tip * .038) * nk, z = Math.cos(a) * r * .92;
      const x = Math.sin(a) * r + Math.sign(.5 - u) * tip * .014;
      return [x, prof[j][0] - tip * .047 + TILT * z * 1.05, z - .003];
    };
    if (lod < 2) b.grid(lod ? 7 : 32, lod ? 2 : 4, collar, tw(1.47), (_, v) => v === 1 ? shade(cc, .74) : cc, true);
    if (!lod && shirt && b.closeUp) {
      // 翻领外沿的明线和领尖的暗边。
      for (const side of [0, 1]) {
        const edge: V3[] = [];
        for (let i = 0; i <= 8; i++) {
          const [x, y, z] = collar(Math.abs(side - i / 32), 1);
          edge.push([x, y, z]);
        }
        b.sweep(edge, edge.map(([x, , z]) => [x, .04, z]), edge.map(() => .0014), edge.map(() => .0015),
          tw(1.47), shade(tc, .55), { seg: 4 });
      }
    }
    if (!lod) { b.grid(2, 16, (u, v) => { const y = lerp(hem + 0.004, 1.462, v), a = Math.PI / 2; return on((0.5 - u) * -0.03, y, 0.0024 + folds(a, y) * 0.9 + (u === 0.5 ? 0.0006 : 0)); }, (_, v) => tw(lerp(hem, 1.462, v)), shade(tc, 1.05)); b.kind = K.hard; for (let i = 0; i < 6; i++) { const y = 0.9 + i * 0.098; b.geo(new THREE.SphereGeometry(0.0052, 8, 5), tw(y), camo ? 0x3a4028 : lum(tc) > 0.6 ? 0xd9d5cc : 0xf6f4ee, new THREE.Matrix4().makeScale(1, 1, 0.45).setPosition(...on(0, y, 0.0045 + folds(Math.PI / 2, y)))); } b.kind = cloth;
      const pk = (cx: number, cy: number, w: number, h: number, off: number, col: number) => b.grid(6, 5, (u, v) => { const x = cx + (u - 0.5) * w, y = cy + (v - 0.5) * h, a = Math.atan2(0.1, x); return on(x, y, (v === 0 || v === 1 || u === 0 || u === 1 ? 0 : off) + 0.0008 + folds(a, y)); }, (_, v) => tw(cy + (v - 0.5) * h), col);
      pk(0.07 * S, 1.29, 0.075, 0.088, 0.0045, shade(tc, 0.97)); if (camo) { pk(-0.07 * S, 1.29, 0.075, 0.088, 0.0045, tc); for (const s of [-1, 1]) pk(s * 0.07 * S, 1.325, 0.082, 0.026, 0.008, tc); } }
  }
  if (camo) { b.kind = K.cloth; const bt = (y: number, l?: Lod): Ring => ({ ...ring(y, 0x2f2a1c, l, 1, 0.005), pow: 0.88 }); b.loft([bt(0.955), bt(0.958, 0), bt(0.993, 0), bt(0.996)], 24); if (!lod) { b.kind = K.hard; b.geo(new THREE.BoxGeometry(0.052, 0.036, 0.007), [0, 1, 0.2], 0xb89a48, new THREE.Matrix4().setPosition(...on(0, 0.9755, 0.007))); } }
  if (hood) {
    const p: V3[] = [], n: V3[] = [], w: number[] = [], t: number[] = [], M = lod === 0 ? 22 : 5; for (let i = 0; i <= M; i++) { const a = lerp(0.42, Math.PI * 2 - 0.42, i / M), bk = smooth(1.2, Math.PI, a > Math.PI ? Math.PI * 2 - a : a), r = 0.073 + bk * 0.028; p.push([Math.sin(a) * r, 1.468 + 0.011 * Math.sin(Math.min(1, bk * 1.3) * Math.PI) - 0.022 * bk + (1 - bk) * -0.016 * Math.max(0, Math.cos(a)), Math.cos(a) * r * 0.86 - 0.006]); n.push([Math.sin(a) * 0.75, 0.75, Math.cos(a) * 0.75]); w.push(lerp(0.013, 0.04, bk)); t.push(lerp(0.0105, 0.024, bk)); }
    b.sweep(p, n, w, t, [2, 2], (i) => shade(tc, i % 2 || lod ? 0.97 : 0.94), { seg: 10 });
    if (!lod) {
      b.grid(10, 5, (u, v) => { const y = lerp(0.935, 1.055, v), x = (u * 2 - 1) * lerp(0.105, u < 0.001 || u > 0.999 ? 0.062 : 0.068, smooth(0.25, 1, v)) * S; return on(x, y, (u === 0 || u === 1 || v === 0 ? 0.0015 : v === 1 ? 0.004 : 0.011) + folds(Math.atan2(0.1, x), y)); }, (_, v) => tw(lerp(0.935, 1.055, v)), shade(tc, 0.94));
      for (const s of [-1, 1]) {
        const end = 1.31 + s * .008, q: V3[] = [on(s * .028, 1.448, .012), on(s * .032, 1.42, .009),
          on(s * .033, 1.36, .007), on(s * .03, end + .013, .008), on(s * .029, end, .008)];
        const cord = lum(tc) > .57 ? shade(tc, .68) : 0xeae6d9;
        b.sweep(q, q.map(() => [0, 0, 1]), [.003, .0028, .0028, .0029, .0032],
          [.003, .0028, .0028, .0029, .0032], [2, 2], i => i === 4 ? 0x4e5160 : cord, { seg: 5 });
        if (b.closeUp) {
          b.kind = K.metal;
          b.geo(new THREE.TorusGeometry(.005, .0016, 5, 12), [2, 2], 0x868684,
            new THREE.Matrix4().makeRotationY(s * .21).setPosition(...q[0]));
          b.sweep(q.slice(3), [[0, 0, 1], [0, 0, 1]], [.0037, .0034], [.0037, .0034], [2, 2], 0x818590, { seg: 6 });
          b.kind = cloth;
        }
      }
    }
  }
  if (L.top === 'tee' && !lod && (L.topCol2 >> 2) % 2 && L.bag === null) for (const [y0, h, w] of [[1.296, 0.03, 0.13], [1.262, 0.008, 0.13], [1.245, 0.008, 0.085]]) b.grid(8, 2, (u, v) => { const x = (u - 0.5) * w, y = y0 + (v - 0.5) * h; return on(x, y, 0.0024 + folds(Math.atan2(0.1, x), y)); }, tw(y0), trim); // 胸前印花

  // 手臂与手
  const long = L.top !== 'tee', am = fem ? 0.89 : 1, inset = (1 - S) * 0.2; for (const [s, u, f, h] of [[1, B.armL, B.foreL, B.handL], [-1, B.armR, B.foreR, B.handR]] as const) {
    const sh = WORLD[u], el = WORLD[f], wr = WORLD[h], X = (x: number) => s * (Math.abs(x) - inset), at = (a: THREE.Vector3, c: THREE.Vector3, t: number): V3 => [X(lerp(a.x, c.x, t)), lerp(a.y, c.y, t), lerp(a.z, c.z, t)], side: [number, number] = [s, 0], sl = hood ? 1.13 : camo ? 1.08 : 1;
    const cap: Ring[] = ([[0, 0.1, 1.392, 0.05, 0.064, 0.1, 0], [22, 0.138, 1.393, 0.0535, 0.0655, 0.32, 2], [35, 0.151, 1.3895, 0.0548, 0.0653, 0.46, 0], [36.5, 0.1525, 1.389, 0.0538, 0.0645, 0.475, 0], [38, 0.154, 1.3885, 0.0552, 0.0654, 0.49, 0], [48, 0.163, 1.384, 0.0555, 0.0645, 0.6, 1], [70, 0.177, 1.363, 0.0555, 0.062, 0.82, 0], [88, 0.183, 1.332, 0.0545, 0.06, 0.96, 2]] as const).map(([d, x, y, rx, rz, w, l]) => { const q = (d * Math.PI) / 180; return { c: [X(x), y, -0.004], rx: rx * am * sl, rz: rz * am * sl, w: [2, u, w], col: d === 36.5 ? shade(tc, 0.72) : tc, u: [s * Math.sin(q), Math.cos(q)], lod: l as Lod }; });
    const sf = (a: number, y: number) => 0.0022 * Math.sin(a * 3 + y * 55 + sd) * smooth(1.36, 1.24, y); let sleeve: [number, number]; b.kind = cloth;
    if (!long) { const e = at(sh, el, 0.62), hc2 = ringer ? trim : shade(tc, 0.92), R = (dy: number, k: number, col: number, l?: Lod): Ring => ({ c: [e[0], e[1] + dy, e[2]], rx: 0.061 * am * k, rz: 0.0665 * am * k, w: [u, u], col, u: side, lod: l }); sleeve = b.loft([...cap, { c: at(sh, el, 0.42), rx: 0.0565 * am, rz: 0.062 * am, w: [u, u], col: tc, u: side, lod: 0 }, R(0.027, 0.987, tc, 0), R(0.027, 0.988, hc2, 0), R(0.023, 0.991, hc2, 0), R(0.023, 0.992, tc, 0), R(0.016, 0.995, tc, 1), R(0.016, 1, hc2, 1), R(0, 1.02, lod === 2 ? tc : hc2), R(0.001, 0.96, shade(hc2, 0.8), 0), R(0.03, 0.88, shade(tc, 0.5), 0)], 18, { disp: sf }); }
    else {
      const cf = hood ? trim : shirt ? shade(tc, 1.04) : tc, A = (t: number, r: number, k: number, l?: Lod): Ring => ({ c: at(sh, el, t), rx: r * am * sl, rz: r * 1.08 * am * sl, w: [u, f, k], col: tc, u: side, lod: l }), F = (t: number, r: number, k: number, l?: Lod, col = tc): Ring => ({ c: at(el, wr, t), rx: r * am * sl, rz: r * 1.12 * am * sl, w: k < 1 ? [u, f, k] : [f, f], col, u: side, lod: l }), c0 = hood ? 0.029 : 0.0325;
      sleeve = b.loft([...cap, A(0.42, 0.0515, 0, 0), A(0.6, 0.049, 0, 1), A(0.78, 0.0475, 0.12, 0), A(0.9, 0.0465, 0.3, 0), A(1, 0.046, 0.5), F(0.09, 0.046, 0.7, 0), F(0.2, 0.0455, 0.88, 0), F(0.4, 0.0425, 1, 1), F(0.62, 0.0395, 1, 0), F(0.78, hood ? 0.0395 : 0.036, 1, 0), F(0.83, c0 * 1.08, 1, 0), F(0.83, c0 * 1.09, 1, 0, cf), F(0.985, c0, 1, undefined, cf), F(0.985, c0 * 0.88, 1, 0, shade(cf, 0.75)), F(0.9, c0 * 0.8, 1, 0, shade(cf, 0.5))], 18, { disp: (a, y) => sf(a, y) + 0.0028 * bump(y - el.y, 0.05) * Math.sin(y * 130 + a * 2) });
    }
    b.weld(torso, sleeve, 0.045); b.kind = K.skin; const sk = L.skin, q = (c: V3, rx: number, rz: number, w: W, l?: Lod): Ring => ({ c, rx: rx * am, rz: rz * am, w, col: sk, u: side, lod: l });
    const move = (c: V3, out: number, front: number): V3 => [c[0] + s * out * am, c[1], c[2] + front * am];
    const hx = X(wr.x), hy = (d: number) => wr.y - d, HW: W = [h, h], arm: Ring[] = long ? [q(at(el, wr, 0.86), 0.022, 0.028, [f, f], 0)] : [ // 肱二头肌略向前鼓，肘部收紧后移，前臂最粗处在肘下四分之一，再一路收到腕部
      q(at(sh, el, 0.45), 0.0425, 0.047, [u, u]), q(move(at(sh, el, 0.62), 0, 0.004), 0.0408, 0.0462, [u, f, 0.03], 0),
      q(at(sh, el, 0.8), 0.0372, 0.0405, [u, f, 0.15], 0), q(move(at(sh, el, 0.93), 0, -0.004), 0.0348, 0.0372, [u, f, 0.38], 0),
      q(move(at(el, wr, 0.04), 0, -0.003), 0.036, 0.0385, [u, f, 0.62], 1), q(move(at(el, wr, 0.14), 0.002, 0), 0.0377, 0.0406, [u, f, 0.82], 0),
      q(move(at(el, wr, 0.26), 0.003, 0.002), 0.0373, 0.0412, [u, f, 0.95], 0), q(move(at(el, wr, 0.42), 0.002, 0.002), 0.0334, 0.0378, [f, f], 1),
      q(at(el, wr, 0.6), 0.0284, 0.0338, [f, f], 0), q(at(el, wr, 0.78), 0.0232, 0.0292, [f, f], 0)];
    b.loft([...arm, q(at(el, wr, 0.93), 0.02, 0.0265, [f, h, 0.2]), q([hx, hy(0.008), wr.z + 0.001], 0.0185, 0.0265, [f, h, 0.7], 0), q([hx, hy(0.028), wr.z + 0.003], 0.0175, 0.032, HW, 0), q([hx - s * 0.001, hy(0.055), wr.z + 0.003], 0.0165, 0.0385, HW), q([hx - s * 0.002, hy(0.079), wr.z + 0.002], 0.0135, 0.039, HW, 0), q([hx - s * 0.003, hy(0.09), wr.z + 0.002], 0.009, 0.035, HW, 0), ...(lod ? [q([hx - s * 0.012, hy(0.155), wr.z + 0.002], 0.008, 0.024, HW)] : [])], 14, { capB: true });
    if (!lod) {
      const knuckle = s > 0 ? B.knuckleL : B.knuckleR, tip = s > 0 ? B.tipL : B.tipR;
      const finger = (j: number): W => j === 0 ? HW : j === 1 ? [h, knuckle, 0.7] :
        j === 2 ? [knuckle, tip, 0.12] : [knuckle, tip, j === 3 ? 0.87 : 1];
      ([[0.0275, 0.06, 0.0079], [0.0095, 0.068, 0.0082], [-0.0085, 0.063, 0.0078], [-0.0255, 0.049, 0.0069]] as const).forEach(([z, ln, r], i) => { const c = 1 + i * 0.12, pts = [[0, 0.076], [0.001, 0.09], [0.0035 * c, 0.09 + ln * 0.36], [0.0095 * c, 0.09 + ln * 0.7], [0.0165 * c, 0.09 + ln * 0.95], [0.0185 * c, 0.09 + ln]]; b.sweep(pts.map(([x, d]): V3 => [hx - s * (0.002 + x), hy(d), wr.z + 0.002 + z * am * (1 - d * 0.6)]), pts.map((): V3 => [s, 0, 0]), [1.02, 1.05, 1, 0.94, 0.8, 0.32].map((k) => k * r * am), [0.95, 1, 0.96, 0.9, 0.75, 0.3].map((k) => k * r * am), finger, (j) => (j > 3 ? mix(sk, 0xe08a78, 0.16) : sk), { seg: 6 }); });
      const th = [[0.002, 0.02, 0.018], [0.007, 0.042, 0.036], [0.012, 0.064, 0.0455], [0.016, 0.083, 0.047], [0.017, 0.09, 0.046]]; b.sweep(th.map(([x, d, z]): V3 => [hx - s * x, hy(d), wr.z + z * am]), th.map((): V3 => [s, 0, 0.5]), [0.0125, 0.0115, 0.0098, 0.0085, 0.0035].map((v) => v * am), [0.0125, 0.0112, 0.0092, 0.0075, 0.003].map((v) => v * am), HW, sk, { seg: 6 });
    }
  }
  buildLegs(b, L, fem);
  if (L.kitchen) buildKitchen(b, L, on, body, fem);
  if (L.bag !== null) b.bagStart = b.idx.length;
  if (L.bag !== null) buildBag(b, L.bag, (x, y, off, back) => on(x * S, y, off, back), body, hood || shirt || camo, S);
}

// 食堂师傅的围裙、工作帽和口罩。围裙下摆在胯部以下自然垂直。
function buildKitchen(b: Mesher, L: Look, on: (x: number, y: number, off?: number, back?: boolean) => V3, body: Body, fem: boolean) {
  const H: W = [B.head, B.head], white = 0xeef0ee, apron = L.topCol2, dark = shade(apron, 0.72), y0 = 0.63, y1 = 1.35;
  const w = (y: number): W => y < 0.98 ? [0, 0] : y < 1.14 ? [0, 1, smooth(0.98, 1.14, y)] : [1, 2, smooth(1.14, 1.32, y)];
  b.kind = K.cloth;
  const half = (y: number) => lerp(0.158, 0.098, smooth(1.1, 1.24, y)) * L.slim;
  const cloth = (u: number, v: number, off = 0): V3 => {
    const y = lerp(y0, y1, v), p = on((u * 2 - 1) * half(y), y, 0.0145 + off), drop = smooth(0.88, y0, y);
    return [p[0] * (1 + 0.08 * drop), y, p[2] + 0.006 * drop * Math.sin(u * 19 + 1) - 0.01 * drop];
  };
  b.grid(b.lod ? 6 : 20, b.lod ? 6 : 26, cloth, (_, v) => w(lerp(y0, y1, v)), (u, v) => u < 0.03 || u > 0.97 || v < 0.02 || v > 0.975 ? dark : apron, true);
  b.grid(8, 5, (u, v) => cloth(0.32 + u * 0.36, 0.37 + v * 0.16, u === 0 || u === 1 || v === 0 ? 0.0006 : 0.005), (_, v) => w(lerp(y0, y1, 0.37 + v * 0.16)), (_, v) => v > 0.9 ? dark : shade(apron, 0.93));
  const belt = (y: number, d: number): Ring => { const q = body(y); return { c: [0, y, q.c], rx: q.x + d, rz: q.f + d, rb: q.k + d, w: w(y), col: dark, pow: 0.9 }; };
  b.loft([belt(1.062, 0.002), belt(1.064, 0.0065), belt(1.084, 0.0065), belt(1.086, 0.002)], 28);
  for (const s of [-1, 1]) {
    const p: V3[] = [cloth(s > 0 ? 0.96 : 0.04, 0.985, 0.001), on(s * 0.088, 1.4, 0.01), on(s * 0.082, 1.44, 0.011), [s * 0.079, 1.474, 0.004], [s * 0.06, 1.487, -0.05], [0, 1.488, -0.077]];
    b.sweep(p, p.map(([x, , z], i) => i < 2 ? [0, 0.2, 1] : [x * 8, 1, z * 3]), p.map(() => 0.0085), p.map(() => 0.002), [2, 2], dark, { seg: 4 });
  }
  // 帽子：帽墙贴额，帽顶鼓起
  const cap = (y: number, r: number, lod?: Lod): Ring => ({ c: [0, CHIN + y, -0.007], rx: 0.0965 * r, rz: 0.108 * r, rb: 0.113 * r, w: H, col: y < 0.2 ? shade(white, 0.95) : white, lod });
  b.loft([cap(0.163, 0.985, 0), cap(0.165, 1.015), cap(0.198, 1.02, 0), cap(0.2, 1.0, 0), cap(0.215, 1.07), cap(0.245, 1.1, 0), cap(0.27, 0.98), cap(0.284, 0.7), cap(0.288, 0.3, 0)], 30,
    { capB: true, disp: (a, y) => 0.0032 * Math.sin(a * 17) * smooth(0.198, 0.23, y - CHIN) });
  if (b.lod) return;
  // 口罩沿鼻梁和脸颊起伏，两侧耳绳绕到耳后
  const mask = 0xc9dde6;
  b.grid(18, 9, (u, v) => {
    const x = (u * 2 - 1) * lerp(fem ? 0.05 : 0.055, 0.064, Math.sin(v * 2.6)), y = lerp(0.008, 0.088 - 0.007 * Math.abs(u * 2 - 1), v);
    return [x, CHIN + y, faceZ(x, y) + 0.0035 + 0.0055 * (1 - (u * 2 - 1) ** 2) * Math.sin(v * Math.PI)];
  }, H, (_, v) => shade(mask, v < 0.06 || v > 0.94 ? 0.84 : Math.round(v * 9) % 3 === 0 ? 0.92 : 1), true);
  b.kind = K.hard;
  for (const s of [-1, 1]) for (const y of [0.022, 0.078]) {
    const x = s * (y > 0.05 ? 0.058 : 0.054), p: V3[] = [[x, CHIN + y, faceZ(x, y) + 0.003], [s * 0.079, CHIN + lerp(y, 0.1, 0.45), 0.034], [s * 0.0885, CHIN + 0.1 + (y - 0.05) * 0.5, 0.004], [s * 0.088, CHIN + 0.108 + (y - 0.05) * 0.4, -0.014]];
    b.sweep(p, p.map(() => [s, 0, 0.4]), p.map(() => 0.0011), p.map(() => 0.0011), H, 0xf2f4f4, { seg: 4 });
  }
}

// 鞋面、鞋舌和鞋带共用同一组横截面，宽窄脚型都沿鞋面贴合。
// 依次为离地高度、前后端、半宽、截面方圆指数。
const UPPER = [
  [0.027, 0.175, -0.074, 0.0445, 0.83], [0.04, 0.17, -0.0745, 0.044, 0.85],
  [0.052, 0.153, -0.0745, 0.043, 0.9], [0.064, 0.129, -0.0745, 0.0415, 0.96],
  [0.079, 0.098, -0.073, 0.04, 1], [0.092, 0.07, -0.07, 0.038, 1],
  [0.104, 0.056, -0.064, 0.0365, 1], [0.11, 0.05, -0.061, 0.0345, 1],
];
function buildSneaker(b: Mesher, L: Look, fem: boolean, x: number, s: number, ft: number, sh: number) {
  const F: W = [ft, ft], ankle: W = [ft, sh, 0.15], hw = fem ? 0.93 : 1;
  const light = lum(L.shoe) > 0.6, sole = light ? 0xe0ded8 : 0xf2f0ea;
  const up = shade(L.shoe, 0.96), acc = light ? 0x52627a : mix(up, 0xc3bec3, 0.22);
  const tape = mix(up, acc, 0.52), trim = mix(acc, 0x21253a, 0.42);
  const warp = (px: number, pz: number): [number, number] => {
    const q = clamp((pz + 0.12) / 0.24);
    return [px * lerp(0.84, 1.04, smooth(0.1, 0.65, q)) * hw + s * 0.004 * Math.sin(q * Math.PI), pz];
  };
  const Z = (y: number, zf: number, zb: number, w: number, col: number, lod?: Lod, pow = 0.84, sk = F): Ring =>
    ({ c: [x, y, (zf + zb) / 2], rx: w, rz: (zf - zb) / 2, w: sk, col, pow, lod });
  b.kind = K.hard;
  const seg = b.closeUp ? 28 : 18;
  b.loft([
    Z(b.closeUp ? 0.00045 : 0, 0.164, -0.07, 0.041, b.lod ? sole : 0x30313c), Z(0.005, 0.175, -0.076, 0.0456, 0x363640, 0),
    Z(0.008, 0.177, -0.077, 0.046, 0x414452, 0), Z(0.009, 0.178, -0.078, 0.0465, sole, 0),
    Z(0.021, 0.179, -0.078, 0.047, sole, 1), Z(0.023, 0.178, -0.078, 0.0462, shade(sole, 0.69), 0),
    Z(0.026, 0.178, -0.078, 0.0465, sole, 0), Z(0.031, 0.176, -0.076, 0.046, sole),
    Z(0.03, 0.171, -0.073, 0.0425, shade(sole, 0.68), 0),
  ], seg, { capA: true, warp });
  b.kind = K.cloth;
  const upper = UPPER.map(([y, f, k, w, pow], i) =>
    Z(y, f, k, w, i >= 6 ? acc : i < 2 ? tape : up, i === 0 ? 2 : i === 2 || i === 5 ? 1 : 0, pow, i >= 6 ? ankle : F));
  b.loft([...upper, Z(0.089, 0.045, -0.055, 0.027, shade(acc, 0.46), 2, 1, ankle)], seg, { warp, capB: true });
  if (b.lod) return;
  const surface = (a: number, y: number, extra = 0.001): V3 => {
    const f = table(UPPER, y, 1), k = table(UPPER, y, 2), w = table(UPPER, y, 3), pow = table(UPPER, y, 4);
    const dx = Math.sin(a), dz = Math.cos(a), z = Math.sign(dz) * Math.abs(dz) ** pow * (f - k) * 0.5;
    const [px] = warp(Math.sign(dx) * Math.abs(dx) ** pow * w, z);
    return [x + px + dx * extra, y + Math.max(0, dz) * extra, z + (f + k) * 0.5 + dz * extra];
  };
  // 鞋舌、包头和后跟提环
  b.grid(8, 5, (u, v) => surface((u - 0.5) * 1.16, 0.056 + v * 0.049, 0.0018 + Math.sin(u * Math.PI) * 0.0017),
    F, (_, v) => v > 0.85 ? acc : tape);
  b.grid(8, 2, (u, v) => surface(Math.PI + (u - 0.5) * 1.84, 0.033 + 0.046 * v - 0.011 * Math.abs(2 * u - 1)),
    F, (_, v) => v === 1 ? trim : acc);
  b.grid(4, 4, (u, v) => surface(Math.PI + (u - 0.5) * 0.5, 0.054 + v * 0.057, 0.003),
    ankle, (_, v) => v > 0.67 ? 0xdf8c52 : 0xe7e2d8);
  for (const o of [-1, 1]) {
    const line = (coords: number[][], col: number, depth = 0.002) =>
      b.sweep(coords.map(([a, y]) => surface(o * a, y, depth)), coords.map(([a]): V3 => [o * Math.sin(a), 0.5, Math.cos(a)]),
        coords.map(row => row[2]), coords.map(() => 0.0018), F, col, { seg: 4 });
    line([[0.54, 0.055, 0.005], [0.94, 0.049, 0.006], [1.46, 0.068, 0.008], [1.89, 0.085, 0.003]], acc);
    line([[0.95, 0.031, 0.004], [1.14, 0.046, 0.005], [1.27, 0.054, 0.004], [1.39, 0.061, 0.002]], 0xdf8c52, 0.003);
    line([[0.54, 0.054, 0.005], [0.62, 0.068, 0.006], [0.68, 0.09, 0.006], [0.74, 0.1, 0.005]], tape);
  }
  const lace = (i: number, o: number) => {
    const points: V3[] = [];
    for (let j = 0; j <= 6; j++) {
      const u = j / 6, a = o * (u - 0.5) * 1.32;
      points.push(surface(a, 0.058 + (i + u) * 0.0087, 0.0024 + Math.sin(Math.PI * u) * (o > 0 ? 0.0044 : 0.0063)));
    }
    b.sweep(points, points.map(() => [0, 1, 0.5]), points.map(() => 0.0025), points.map(() => 0.0014), F, 0xfffbf3, { seg: 4 });
  };
  for (let i = 0; i < 4; i++) {
    lace(i, 1);
    if (b.closeUp) lace(i, -1);
  }
  if (b.closeUp) {
    // 深色鞋眼衬出交叉鞋带，下底压槽在蹬地露底时可见。
    b.kind = K.hard;
    for (const o of [-1, 1]) for (let i = 0; i < 5; i++) {
      const p = surface(o * 0.66, 0.058 + i * 0.0087, 0.002);
      b.geo(new THREE.SphereGeometry(0.0034, 6, 4), F, trim, new THREE.Matrix4().setPosition(...p));
    }
    for (let i = 0; i < 8; i++) {
      const z = -0.051 + 0.0275 * i, width = (i === 0 || i === 7 ? 0.044 : 0.062) * hw;
      b.grid(2, 1, (u, v) => [x + (u - 0.5) * width, 0, z + v * 0.006 - Math.abs(u - 0.5) * 0.015], F, acc);
    }
  }
}

function buildLegs(b: Mesher, L: Look, fem: boolean) {
  const lod = b.lod, S = L.slim, full = L.bottom === 'pants' || L.bottom === 'camo', skirt = L.bottom === 'skirt', bc = L.botCol, cloth = L.bottom === 'camo' ? K.camo : skirt ? K.cloth : K.pants, g = fem ? 0.94 : 1, hip = fem ? 1.04 : 1; b.kind = cloth;
  const P = (y: number, rx: number, rz: number, rb: number, l?: Lod): Ring => ({ c: [0, y, -0.002], rx: rx * S * hip, rz, rb, w: [0, 0], col: skirt ? shade(bc, 0.45) : bc, pow: 0.9, lod: l }), pelvis = b.loft([P(0.985, 0.128, 0.09, 0.084), P(0.93, 0.138, 0.095, 0.094, 0), P(0.88, 0.147, 0.098, 0.1), P(0.845, 0.144, 0.094, 0.098, 1), P(0.815, 0.12, 0.08, 0.084, 0), P(0.795, 0.07, 0.052, 0.056)], 24, { capB: true });
  for (const [s, t, sh, ft] of [[1, B.legL, B.shinL, B.footL], [-1, B.legR, B.shinR, B.footR]] as const) {
    const x = s * 0.09, xt = s * (S < 1 ? 0.081 : 0.087), ky = WORLD[sh].y, u: [number, number] = [s, 0], R = (y: number, rx: number, rz: number, rb: number, w: W, col: number, l?: Lod, cx = x): Ring => ({ c: [cx, y, y < 0.5 ? -0.004 : 0], rx, rz, rb, w, col, u, lod: l }); let leg: [number, number] | null = null; b.kind = cloth;
    if (full) {
      const fold = (a: number, y: number) => {
        const knee = bump(y - ky, 0.082), calf = smooth(0.27, 0.11, y);
        return 0.0048 * calf * Math.sin(y * 118 + Math.sin(a) * 1.9)
          + 0.0036 * knee * Math.sin(y * 94 + a * 2)
          + 0.0025 * Math.sin(a * 3 + y * 17 + s) * smooth(0.9, 0.75, y)
          - 0.003 * bump(Math.sin(a) + 0.88, 0.14) * knee;
      };
      leg = b.loft([R(0.875, 0.063, 0.082, 0.085, [0, t, 0.3], bc, 2, xt), R(0.83, 0.075, 0.091, 0.096, [0, t, 0.6], bc, 1, xt), R(0.78, 0.0785 * g, 0.09, 0.094, [0, t, 0.88], bc, 0, xt), R(0.72, 0.0755 * g, 0.085, 0.087, [t, t], bc, 0), R(0.64, 0.071 * g, 0.079, 0.08, [t, t], bc, 1), R(0.57, 0.066 * g, 0.073, 0.073, [t, sh, 0.08], bc, 0), R(0.525, 0.0635 * g, 0.071, 0.069, [t, sh, 0.25], bc, 0), R(ky, 0.062 * g, 0.07, 0.066, [t, sh, 0.5], bc), R(0.445, 0.0605 * g, 0.066, 0.066, [t, sh, 0.75], bc, 0), R(0.4, 0.0595 * g, 0.062, 0.067, [t, sh, 0.92], bc, 0), R(0.33, 0.0575 * g, 0.059, 0.066, [sh, sh], bc, 1), R(0.25, 0.0545 * g, 0.057, 0.062, [sh, sh], bc, 0),
        R(0.21, 0.051 * g, 0.055, 0.06, [sh, sh], bc, 0),
        R(0.185, 0.053 * g, 0.057, 0.061, [sh, sh], bc, 0),
        R(0.166, 0.052 * g, 0.054, 0.057, [sh, sh], shade(bc, 0.9), 0),
        R(0.147, 0.055 * g, 0.057, 0.058, [sh, ft, 0.06], bc, 0),
        R(0.126, 0.05 * g, 0.056, 0.061, [sh, ft, 0.18], bc, 0),
        R(0.118, 0.0505 * g, 0.056, 0.062, [sh, ft, 0.24], shade(bc, 0.76), 0),
        R(0.115, 0.051 * g, 0.057, 0.062, [sh, ft, 0.26], bc, 0),
        R(0.098, 0.052 * g, 0.06, 0.063, [sh, ft, 0.4], bc),
        R(0.099, 0.046 * g, 0.055, 0.058, [sh, ft, 0.4], shade(bc, 0.6), 0),
        R(0.14, 0.036 * g, 0.051, 0.046, [sh, ft, 0.2], shade(bc, 0.4), 0)], 18, { disp: fold });
    } else {
      if (!skirt) { const fold = (a: number, y: number) => 0.003 * Math.sin(a * 3 + y * 30 + s) * smooth(0.86, 0.6, y); leg = b.loft([R(0.875, 0.063, 0.082, 0.085, [0, t, 0.3], bc, 2, xt), R(0.83, 0.076, 0.092, 0.096, [0, t, 0.6], bc, 1, xt), R(0.78, 0.081, 0.093, 0.096, [0, t, 0.88], bc, 0, xt), R(0.7, 0.0815, 0.09, 0.091, [t, t], bc, 1), R(0.62, 0.082, 0.09, 0.09, [t, t], bc, 0), R(0.565, 0.083, 0.091, 0.09, [t, sh, 0.04], bc, 0), R(0.548, 0.0835, 0.0915, 0.0905, [t, sh, 0.06], shade(bc, 0.92), 0), R(0.53, 0.0835, 0.0915, 0.0905, [t, sh, 0.08], bc), R(0.531, 0.079, 0.087, 0.086, [t, sh, 0.08], shade(bc, 0.7), 0), R(0.6, 0.07, 0.078, 0.078, [t, t], shade(bc, 0.35), 0)], 18, { disp: fold }); }
      else if (!lod) { const dk = shade(bc, 0.45); leg = b.loft([R(0.875, 0.06, 0.078, 0.08, [0, t, 0.3], dk, 2, xt), R(0.83, 0.07, 0.081, 0.086, [0, t, 0.6], dk, 2, xt), R(0.77, 0.069 * g, 0.076, 0.078, [0, t, 0.9], dk), R(0.69, 0.063 * g, 0.074, 0.074, [t, t], dk), R(0.688, 0.055 * g, 0.064, 0.064, [t, t], dk)], 16); } // 裙下的安全裤
      b.kind = K.skin; const k = L.skin, sock = 0xf0efea; b.loft([skirt ? R(0.74, 0.056 * g, 0.064, 0.064, [t, t], k) : R(0.8, 0.064 * g, 0.074, 0.078, [0, t, 0.92], k), R(0.7, (skirt ? 0.057 : 0.062) * g, 0.069, 0.069, [t, t], k, 0), R(0.6, 0.0555 * g, 0.063, 0.063, [t, t], k, 1), R(0.53, 0.0505 * g, 0.057, 0.053, [t, sh, 0.2], k, 0), R(0.5, 0.0495 * g, 0.0575, 0.049, [t, sh, 0.42], k), R(0.47, 0.048 * g, 0.056, 0.047, [t, sh, 0.62], k, 0), R(0.435, 0.0465 * g, 0.05, 0.05, [t, sh, 0.85], k, 0), R(0.37, 0.0475 * g, 0.046, 0.061, [sh, sh], k, 1), R(0.31, 0.0455 * g, 0.043, 0.058, [sh, sh], k, 0), R(0.23, 0.037 * g, 0.038, 0.045, [sh, sh], k, 0), R(0.16, 0.0305 * g, 0.034, 0.037, [sh, sh], k)], 16);
      b.kind = K.cloth; b.loft([R(0.158, 0.032 * g, 0.0355, 0.0385, [sh, sh], sock), R(0.15, 0.0325 * g, 0.036, 0.039, [sh, ft, 0.05], sock, 0), R(0.11, 0.032 * g, 0.036, 0.038, [sh, ft, 0.3], sock, 0), R(0.075, 0.035 * g, 0.045, 0.043, [sh, ft, 0.6], sock)], 14);
    }
    if (leg) b.weld(pelvis, leg, 0.04);
    buildSneaker(b, L, fem, x, s, ft, sh);
  }
  if (skirt) { // 百褶裙：左右两半分别跟着大腿走
    b.kind = K.cloth; const rows = lod === 0 ? 6 : lod === 1 ? 3 : 2, n = lod === 0 ? 64 : lod === 1 ? 10 : 6, pt = (u: number, v: number): V3 => { const a = (u * 2 - 1) * Math.PI, d = 1 - v, sa = Math.sin(a), ca = Math.cos(a), e = smooth(0.1, 1.15, d) * 0.4 + clamp((d - 0.12) / 0.88) * 0.6, pl = lod ? 0 : 0.0065 * smooth(0.12, 0.9, d) * (Math.abs(((u * 16) % 1) - 0.375) < 0.2 ? 1 : -1); const tuck = 1 - 0.09 * smooth(0.2, 0, d); return [sa * tuck * (lerp(0.139 * S * hip, 0.205, e) + pl), lerp(0.985, 0.585, d), ca * tuck * (lerp(ca > 0 ? 0.1 : 0.103, ca > 0 ? 0.128 : 0.165, e) + pl)]; };
    b.grid(n, rows, pt, (u, v) => { const p = pt(u, v), t = smooth(0.93, 0.79, p[1]) * (p[2] < 0 ? lerp(1, 0.6, clamp(-p[2] / 0.13)) : 1), k = smooth(-0.1, 0.1, p[0]); return lod ? [0, k > 0.5 ? B.legL : B.legR, t * Math.abs(k * 2 - 1)] : [0, B.legL, t * k, B.legR, t * (1 - k)]; }, (u, v) => (lod ? bc : shade(bc, (Math.abs(((u * 16) % 1) - 0.375) < 0.2 ? 1.04 : 0.8) * (v < 0.01 ? 0.92 : 1))), lod === 0);
  }
}

function buildBag(b: Mesher, bg: number, on: (x: number, y: number, off: number, back: boolean) => V3, body: Body, wideCollar: boolean, slim: number) {
  const lod = b.lod, bone = lod && !b.shadowOnly ? B.chest : B.pack, C: W = [bone, bone], back = -body(1.25).k - 0.005;
  const dk = shade(bg, 0.64), binding = mix(bg, 0x908794, 0.22), web = 0x2c2d38, steel = 0xc3c8cb;
  b.kind = K.cloth;
  const box = (list: number[][], front: number, x: number, dep: number, col: number) => b.loft(list.map(([y, w, d, l]): Ring => ({ c: [0, y, front - (dep * d) / 2], rx: x * w, rz: (dep * d) / 2, w: C, col: !lod && y <= 1.045 ? web : col, pow: 0.5, lod: l as Lod })), lod ? 12 : 28, { capA: true, capB: true });
  const pack = [[1.012, 0.72, 0.6, 1], [1.022, 0.9, 0.86, 0], [1.045, 0.985, 0.98, 2], [1.12, 1, 1.03, 0], [1.24, 0.99, 1, 1], [1.33, 0.95, 0.92, 0], [1.385, 0.87, 0.8, 2], [1.42, 0.72, 0.64, 0], [1.437, 0.5, 0.45, 1]];
  box(pack, back, 0.142, 0.135, bg);
  const pocket = [[1.04, 0.86, 0.7, 1], [1.05, 0.97, 0.95, 0], [1.1, 1, 1, 1], [1.17, 0.98, 0.95, 0], [1.205, 0.9, 0.7, 1], [1.215, 0.8, 0.4, 0]];
  if (lod < 2) box(pocket, back - 0.115, 0.108, 0.062, shade(bg, 0.88));
  const strap = (p: V3[], n: V3[], w: number, t: number, col: number) => b.sweep(p, n, p.map(() => w), p.map(() => t), C, col, { seg: 4 });
  if (!lod) {
    const curve = (pts: V3[], radius: number, col: number) =>
      strap(pts, pts.map((): V3 => [0, 0, -1]), radius, radius, col);
    // 使用背包同样的超椭圆截面定位拉链和包边，转到侧面也能贴紧袋面。
    const surface = (x: number, y: number, off = 0.002, small = false): V3 => {
      const rows = small ? pocket : pack;
      const w = table(rows, y, 1) * (small ? 0.108 : 0.142), d = table(rows, y, 2) * (small ? 0.062 : 0.135);
      const depth = 0.5 * d * (1 + Math.max(0, 1 - (x / w) ** 4) ** 0.25);
      return [x, y, back - (small ? 0.115 : 0) - depth - off];
    };
    const outline = (half: number[][], small = false, off = 0.002) =>
      [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => surface(x, y, off, small));
    const seam = outline([[-0.131, 1.194], [-0.128, 1.268], [-0.121, 1.32], [-0.107, 1.354],
      [-0.087, 1.377], [-0.063, 1.388], [-0.033, 1.395], [0, 1.397]]);
    const zip = outline([[-0.094, 1.166], [-0.079, 1.181], [-0.054, 1.186], [0, 1.187]], true);
    const zipper = (path: V3[], width: number) => {
      strap(path, path.map(() => [0, 0, -1]), width, 0.0035, web);
      curve(path.map(([x, y, z]) => [x, y, z - 0.0032]), 0.0014, 0x93959c);
      if (!b.closeUp) return;
      for (let i = 1; i < path.length; i++) {
        const [x0, y0, z0] = path[i - 1], [x, y, z] = path[i];
        const length = Math.hypot(x - x0, y - y0), n = Math.round(length / 0.007);
        const tx = (x - x0) / length, ty = (y - y0) / length;
        for (let j = 0; j < n; j++) b.grid(1, 1, (u, v) => {
          const q = (j + 0.5) / n, du = (0.5 - u) * 0.0026, dv = (v - 0.5) * 0.004;
          return [lerp(x0, x, q) + tx * du - ty * dv, lerp(y0, y, q) + ty * du + tx * dv, lerp(z0, z, q) - 0.0048];
        }, C, steel);
      }
    };
    zipper(seam, 0.007); zipper(zip, 0.006);
    const handle: V3[] = [[-0.046, 1.424, back - 0.03], [-0.038, 1.446, back - 0.032], [-0.027, 1.462, back - 0.034],
      [0, 1.466, back - 0.034], [0.027, 1.462, back - 0.034], [0.038, 1.446, back - 0.032], [0.046, 1.424, back - 0.03]];
    strap(handle, handle.map(() => [0, 0, -1]), 0.0065, 0.009, web);
    strap(handle.slice(1, -1), handle.slice(1, -1).map(() => [0, 0, -1]), 0.0075, 0.0096, binding);
    crest(b, C, (x, y, d) => surface(-x * 0.036, 1.301 + y * 0.036, 0.0036 + d), 0x343445);
    if (b.closeUp) {
      curve(outline([[-0.113, 1.063], [-0.114, 1.179], [-0.105, 1.248], [-0.09, 1.259], [-0.06, 1.247], [0, 1.238]]), 0.0025, binding);
      curve(outline([[-0.069, 1.047], [-0.09, 1.058], [-0.096, 1.077], [-0.096, 1.127], [-0.093, 1.156],
        [-0.086, 1.167], [-0.068, 1.171], [0, 1.174]], true), 0.0024, binding);
      for (const sign of [-1, 1]) {
        const pts = [[1.042, 0.138], [1.12, 0.143], [1.26, 0.14], [1.33, 0.135], [1.385, 0.124], [1.42, 0.103]];
        const sideLine = pts.map(([y, w]): V3 => [sign * w, y, back - 0.05]);
        strap(sideLine, sideLine.map(() => [sign, 0, 0]), 0.006, 0.002, dk);
      }
      // 左右各一段反光织带，中间是加固的竖向挂环。
      for (const sign of [-1, 1]) b.grid(6, 1, (u, v) =>
        surface((0.5 - u) * 0.066 + sign * 0.05, 1.071 + 0.009 * v + 0.003 * (u - 0.5) * sign, 0.003, true), C, 0xd9d7c8);
      for (let i = 0; i < 2; i++) {
        b.grid(2, 4, (u, v) => surface((0.5 - u) * 0.019, 1.062 + i * 0.037 + v * 0.036, 0.004 + Math.sin(v * Math.PI) * 0.004, true),
          C, (_, v) => v === 0 || v === 1 ? binding : web);
      }
    }
    // 网兜、收口和随行杯
    for (const s of [-1, 1]) {
      const side = (y: number, r: number, col: number): Ring =>
        ({ c: [s * 0.141, y, back - 0.073], rx: r, rz: r * 1.4, pow: 0.65, w: C, col });
      b.loft([side(1.04, 0.015, web), side(1.065, 0.03, dk), side(1.18, 0.035, dk),
        side(1.181, 0.036, web), side(1.184, 0.036, binding), side(1.187, 0.036, web), side(1.196, 0.036, web)], 12, { capA: true, capB: true });
      if (b.closeUp) {
        // 斜交的弹力绳压住侧袋，留出取水杯的位置。
        for (let j = 0; j < 3; j++) {
          const y = 1.078 + j * 0.033, pts: V3[] = [];
          for (let k = 0; k <= 8; k++) {
            const u = k / 8, h = y + 0.016 * Math.sin(Math.PI * u * 2 + j * Math.PI);
            const r = 0.03 + 0.005 * (h - 1.065) / 0.115;
            const a = (u - 0.5) * 2.32;
            pts.push([s * (0.141 + r * Math.cos(a) ** 0.65 + 0.0006), h,
              back - 0.073 + 1.4 * r * Math.sign(a) * Math.abs(Math.sin(a)) ** 0.65]);
          }
          strap(pts, pts.map(() => [s, 0, 0]), 0.0021, 0.0018, j === 1 ? binding : web);
        }
      }
    }
    b.kind = K.metal;
    const cup = (y: number, r: number, col: number): Ring => ({ c: [0.145, y, back - 0.073], rx: r, rz: r, w: C, col });
    b.loft([cup(1.19, 0.029, 0x62788a), cup(1.22, 0.029, 0x83a1b2), cup(1.221, 0.0295, steel), cup(1.227, 0.0295, steel), cup(1.23, 0.029, 0x7395aa), cup(1.25, 0.029, 0x7395aa), cup(1.266, 0.021, steel),
      cup(1.271, 0.021, steel), cup(1.273, 0.023, web), cup(1.294, 0.023, web), cup(1.297, 0.02, steel)], 12, { capB: true });
    for (const [x, y, z] of [zip[1], seam[seam.length - 4]]) {
      b.geo(new THREE.BoxGeometry(0.015, 0.011, 0.009), C, steel, new THREE.Matrix4().setPosition(x, y, z - 0.006));
      curve([[x, y, z - 0.008], [x + 0.005, y - 0.014, z - 0.016], [x + 0.01, y - 0.035, z - 0.023]], 0.0035, steel);
      b.geo(new THREE.BoxGeometry(0.011, 0.022, 0.005), C, 0xcc8844,
        new THREE.Matrix4().makeRotationZ(0.22).setPosition(x + 0.01, y - 0.036, z - 0.024));
    }
    b.kind = K.cloth;
  }
  // 包身跟随步子轻微晃动，肩带固定在胸骨。
  const anchor: W = [B.chest, B.chest];
  if (lod < 2) for (const s of [-1, 1]) { // 肩带：扁带贴着后背、肩头和前胸
    const f = (x: number, y: number, o = 0.0055) => on(s * x, y, o, false);
    // 肩顶沿衣服截面寻找支撑点，使用与衣领相同的倾斜和身形缩放。
    const top = (x: number, z: number): V3 => {
      let lo = 1.4, hi = 1.48;
      for (let i = 0; i < 9; i++) {
        const y = (lo + hi) / 2, q = body(y), e = 2 / lerp(.88, 1, smooth(1.36, 1.46, y));
        const r = (z - q.c) / (z > q.c ? q.f : q.k);
        if ((x * slim / q.x) ** e + Math.abs(r) ** e < 1) lo = y;
        else hi = y;
      }
      return [s * x * slim, lo + .005 - .32 * smooth(1.4, 1.48, lo) * (z - body(lo).c), z];
    };
    const p: V3[] = [[s * .062, 1.355, back - .013], on(s * .068, 1.414, .009, true),
      on(s * (wideCollar ? .09 : .078), 1.44, .007, true), top(wideCollar ? .1 : .084, -.045),
      top(wideCollar ? .108 : .09, -.012), top(wideCollar ? .109 : .094, .022), top(wideCollar ? .107 : .095, .046),
      f(wideCollar ? .105 : .096, 1.415, .008), f(.099, 1.375), f(.104, 1.32), f(.11, 1.26),
      f(.117, 1.2), f(.126, 1.14), f(.138, 1.09, .004)];
    const sx = p[p.length - 1][0];
    p.push([sx * 1.09, 1.062, .005], [sx * .98, 1.05, -.07], [sx * .9, 1.045, back - .02]);
    const n: V3[] = p.map(([x, , z], i) => i < 3 ? [s * .39, .18, -1] :
      i < 7 ? [s * .49, 1, z * 12] : i < 14 ? [x * 4, .05, .8] : [s, 0, z * 3]);
    // 近景在肩头插入 Catmull–Rom 中点，带面和滚边使用同一条平滑曲线。
    const keep = lod ? [0, 2, 4, 7, 10, 13, 15, 16] : p.flatMap((_, i) =>
      b.closeUp && i > 0 && i <= 7 ? [i, i + .5] : [i]);
    const along = (path: V3[], t: number): V3 => {
      if (Number.isInteger(t)) return path[t];
      const i = Math.floor(t);
      const mid = (k: number) => (9 * (path[i][k] + path[i + 1][k]) - path[i - 1][k] - path[i + 2][k]) / 16;
      return [mid(0), mid(1), mid(2)];
    };
    const ribbon = keep.map(i => along(p, i)), normals = keep.map(i => along(n, i));
    const mount = (i: number): W => i === 0 || i === p.length - 1 ? C : anchor;
    b.sweep(ribbon, normals, keep.map(i => i < 11 ? .0225 : i < 13 ? .017 : .0095),
      keep.map(i => i < 12 ? .0055 : .0025), i => mount(keep[i]), i => keep[i] > 12 ? dk : shade(bg, .94), { seg: 6 });
    if (!lod) {
      if (b.closeUp) {
        // 肩带外缘的滚边随带子弯曲，连接肩部和调节扣。
        const edgeEnd = keep.indexOf(11);
        for (const side of [-1, 1]) {
          const piping = ribbon.slice(1, edgeEnd).map(([x, y, z], j): V3 => {
            const tangent = new THREE.Vector3(...ribbon[j + 2]).sub(new THREE.Vector3(...ribbon[j])).normalize();
            const normal = new THREE.Vector3(...normals[j + 1]);
            normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
            const offset = tangent.cross(normal).multiplyScalar(side * 0.0168).addScaledVector(normal, 0.003);
            return [x + offset.x, y + offset.y, z + offset.z];
          });
          b.sweep(piping, normals.slice(1, edgeEnd), piping.map(() => 0.0017), piping.map(() => 0.0012), anchor, binding, { seg: 4 });
        }
      }
      const [x, y, z] = p[9], yaw = s * 0.48;
      b.kind = K.hard;
      const buckle = (dy: number, width: number, height: number, depth: number, col: number) =>
        b.geo(new THREE.BoxGeometry(width, height, 0.009), anchor, col,
          new THREE.Matrix4().makeRotationY(yaw).setPosition(x + s * (depth * 0.5 - dy * 0.1), y + dy, z + depth));
      buckle(0, 0.044, 0.032, 0.006, web);
      buckle(0, 0.032, 0.019, 0.011, dk);
      buckle(0.001, 0.044, 0.005, 0.014, 0x646269);
      buckle(-0.059, 0.021, 0.008, 0.006, 0xc9c5b7);
      b.kind = K.cloth;
    }
  }
}

/** 主角和可交互角色在近景保留鞋带、织带和五金小件。普通行人与远景复用轮廓。 */
export function buildHumanGeometry(L: Look, lod: Lod = 0, closeUp = lod === 0): THREE.BufferGeometry {
  return figure(L, new Mesher(lod, closeUp && lod === 0));
}

/** 投影保留马尾、背包的独立骨骼，省掉材质数据和毫米级装饰。 */
export function buildHumanShadow(L: Look) {
  return figure(L, new Mesher(1, false, true));
}

function figure(L: Look, b: Mesher) {
  const fem = L.slim < 0.97;
  F = faceOf(L.face);
  jaw = (fem ? 0.1 : 0) + F.jaw;
  buildHead(b, L, fem);
  buildHair(b, L);
  if (L.top === 'camo') buildCap(b);
  buildClothes(b, L, fem);
  return b.build();
}

/** 坐下时卸掉书包：与原网格共用顶点，只少画最后一段面片。 */
export function withoutBag(g: THREE.BufferGeometry) {
  const start = g.userData.bagStart as number | undefined;
  if (start === undefined) return g;
  const out = new THREE.BufferGeometry();
  for (const k in g.attributes) out.setAttribute(k, g.attributes[k]);
  out.setIndex(new THREE.BufferAttribute(g.index!.array.slice(0, start), 1));
  return out;
}
/** 单独取出书包，挂到椅背（底部离地约 46 厘米）。肩带向包身收拢，套过椅背。 */
export function looseBag(g: THREE.BufferGeometry) {
  const start = g.userData.bagStart as number | undefined;
  if (start === undefined) return null;
  const from = g.index!.array, map = new Map<number, number>(), idx: number[] = [];
  for (let i = start; i < from.length; i++) { let k = map.get(from[i]); if (k === undefined) map.set(from[i], (k = map.size)); idx.push(k); }
  const out = new THREE.BufferGeometry(), keys = [...map.keys()];
  for (const name of ['position', 'normal', 'color', 'kind', 'strand']) {
    const a = g.attributes[name]; if (!a) continue;
    const data = new Float32Array(keys.length * a.itemSize);
    keys.forEach((v, i) => { for (let j = 0; j < a.itemSize; j++) data[i * a.itemSize + j] = a.array[v * a.itemSize + j]; });
    out.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  const p = out.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) - 0.55); if (z > -0.11) p.setZ(i, -0.11 + (z + 0.11) * 0.38); }
  out.setIndex(idx);
  return out;
}

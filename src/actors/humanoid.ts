// 程序化人物：放样生成的蒙皮网格（一人一次绘制）+ 程序动画。模型朝 +z，脚底在 y=0。
import * as THREE from 'three';
import { clamp, damp, lerp, makeRng, pick, type Rng } from '../util/math';

export interface Look {
  skin: number; hair: number; hairStyle: 0 | 1 | 2 | 3 | 4; // 0 短碎 1 寸头 2 中长 3 马尾 4 丸子
  top: 'tee' | 'hoodie' | 'shirt' | 'camo'; topCol: number; topCol2: number;
  bottom: 'pants' | 'shorts' | 'skirt' | 'camo'; botCol: number; shoe: number; bag: number | null; glasses: boolean; height: number; slim: number;
}
const B = { root: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, legL: 11, shinL: 12, footL: 13, legR: 14, shinR: 15, footR: 16 };
const REST: [number, number, number, number][] = [ // 父骨骼, 局部偏移
  [-1, 0, 0.93, 0], [0, 0, 0.11, 0], [1, 0, 0.2, 0], [2, 0, 0.23, -0.005], [3, 0, 0.085, 0.01],
  [2, 0.178, 0.165, -0.005], [5, 0.012, -0.265, 0], [6, 0, -0.245, 0], [2, -0.178, 0.165, -0.005], [8, -0.012, -0.265, 0], [9, 0, -0.245, 0],
  [0, 0.092, -0.03, 0], [11, 0, -0.415, 0.004], [12, 0, -0.415, -0.012], [0, -0.092, -0.03, 0], [14, 0, -0.415, 0.004], [15, 0, -0.415, -0.012],
];
const WORLD: THREE.Vector3[] = []; REST.forEach(([p, x, y, z], i) => { WORLD[i] = new THREE.Vector3(x, y, z); if (p >= 0) WORLD[i].add(WORLD[p]); });

type W = [number, number, number?]; // 骨骼 a, 骨骼 b, a→b 权重
interface RingDef { c: [number, number, number]; rx: number; rz: number; w: W; col: number; pow?: number }
class Body {
  pos: number[] = []; col: number[] = []; si: number[] = []; sw: number[] = []; idx: number[] = []; private c = new THREE.Color();
  /** 材质种类：0 皮肤 1 布料 2 头发 */
  lod = 0; kind: number[] = []; skins = new Set<number>(); hair = false;
  vert(x: number, y: number, z: number, w: W, col: number, shade = 1) { this.kind.push(this.skins.has(col) ? 0 : this.hair ? 2 : 1); this.pos.push(x, y, z); this.c.set(col); this.col.push(this.c.r * shade, this.c.g * shade, this.c.b * shade); const t = w[2] ?? 0; this.si.push(w[0], w[1], 0, 0); this.sw.push(1 - t, t, 0, 0); return this.pos.length / 3 - 1; }
  /** 沿一串椭圆环放样；环中心可任意，截面在 xz 平面 */
  loft(rings: RingDef[], seg = 12, capA = true, capB = true, noise?: (x: number, y: number, z: number) => number) {
    const k: number[] = []; if (this.lod) seg = this.lod > 1 ? 4 : Math.max(5, Math.round(seg * 0.34)); if (this.lod > 1 && rings.length > 4) rings = rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1);
    for (const r of rings) { k.push(this.pos.length / 3); for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, e = r.pow ?? 1, ca = Math.cos(a), sa = Math.sin(a), x = r.c[0] + Math.sign(ca) * Math.pow(Math.abs(ca), e) * r.rx, z = r.c[2] + Math.sign(sa) * Math.pow(Math.abs(sa), e) * r.rz; this.vert(x, r.c[1], z, r.w, noise ? noise(x, r.c[1], z) : r.col); } }
    const down = rings[0].c[1] > rings[rings.length - 1].c[1];
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) { const a = k[j] + i, b = k[j + 1] + i; if (down) this.idx.push(a, a + 1, b, b, a + 1, b + 1); else this.idx.push(a, b, a + 1, b, b + 1, a + 1); }
    for (const [end, on] of [[0, capA], [rings.length - 1, capB]] as const) { if (!on) continue; const r = rings[end], c = this.vert(r.c[0], r.c[1], r.c[2], r.w, noise ? noise(...r.c) : r.col), top = (end === 0) === down; for (let i = 0; i < seg; i++) { const a = k[end] + i; if (top) this.idx.push(c, a + 1, a); else this.idx.push(c, a, a + 1); } }
  }
  geo(g: THREE.BufferGeometry, bone: number, col: number, m?: THREE.Matrix4) {
    if (this.lod) { // 远景版：小零件省掉，圆的东西少分几段
      const a = (g as THREE.BufferGeometry & { parameters?: Record<string, number> }).parameters ?? {}, e = m ? Math.cbrt(Math.abs(m.determinant())) : 1;
      if (this.lod > 1 && (e < 0.03 || g.type === 'ConeGeometry' || g.type === 'TubeGeometry')) { if (g.type !== 'CapsuleGeometry' || a.radius < 0.02) return; }
      if (g.type === 'SphereGeometry') { if (e < 0.009) return; g = new THREE.SphereGeometry(a.radius, e < 0.03 ? 5 : 9, e < 0.03 ? 3 : 5, a.phiStart, a.phiLength, a.thetaStart, a.thetaLength); } else if (g.type === 'TorusGeometry' && a.tube < 0.01) return; else if (g.type === 'CapsuleGeometry' && a.radius < 0.011) return; else if (g.type === 'CapsuleGeometry' && a.radius < 0.2) g = new THREE.CapsuleGeometry(a.radius, a.height, 1, 5); else if (g.type === 'ConeGeometry') g = new THREE.ConeGeometry(a.radius, a.height, 3, 1, true);
    }
    const q = g.clone(); if (m) q.applyMatrix4(m); const o = WORLD[bone], k = this.pos.length / 3, p = q.attributes.position; for (let i = 0; i < p.count; i++) this.vert(p.getX(i) + o.x, p.getY(i) + o.y, p.getZ(i) + o.z, [bone, bone], col); if (q.index) for (let i = 0; i < q.index.count; i++) this.idx.push(k + q.index.getX(i)); else for (let i = 0; i < p.count; i++) this.idx.push(k + i); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(this.kind, 1)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); g.setIndex(this.idx); g.computeVertexNormals(); seamNormals(g); return g; }
}
/** 合并同位置顶点的法线，消除放样接缝 */
function seamNormals(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal, map = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`; const a = map.get(k); if (a) a.push(i); else map.set(k, [i]); }
  const v = new THREE.Vector3(), s = new THREE.Vector3(); for (const a of map.values()) { if (a.length < 2) continue; s.set(0, 0, 0); for (const i of a) s.add(v.fromBufferAttribute(n, i)); s.normalize(); for (const i of a) if (v.fromBufferAttribute(n, i).dot(s) > 0.3) n.setXYZ(i, s.x, s.y, s.z); }
}
const shadeCol = (c: number, k: number) => { const q = new THREE.Color(c); q.r = clamp(q.r * k); q.g = clamp(q.g * k); q.b = clamp(q.b * k); return q.getHex(); };
const M4 = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

export function buildHumanGeometry(L: Look, lod: 0 | 1 | 2 = 0): THREE.BufferGeometry {
  const b = new Body(); b.lod = lod; const S = L.slim, camo = (x: number, y: number, z: number) => { const v = Math.sin(x * 31 + y * 17) + Math.sin(y * 29 - z * 23 + 1.3) + Math.sin((x + z) * 41 + y * 11); return v > 0.9 ? 0x3e4a2a : v > 0 ? 0x66743f : v > -1 ? 0x8a8b5a : 0x4d3f2a; };
  const long = L.top !== 'tee', tc = L.topCol, topN = L.top === 'camo' ? camo : undefined, botN = L.bottom === 'camo' ? camo : undefined, bulk = L.top === 'hoodie' ? 1.12 : L.top === 'camo' ? 1.06 : 1, hem = L.top === 'hoodie' ? 0.885 : 0.848; for (const k of [1, 0.9, 0.88, 0.94]) b.skins.add(k === 1 ? L.skin : shadeCol(L.skin, k));
  // 躯干
  b.loft([
    { c: [0, hem, 0], rx: 0.17 * S * bulk, rz: 0.125 * bulk, w: [0, 0], col: L.top === 'hoodie' ? L.topCol2 : tc }, { c: [0, hem + 0.016, 0], rx: 0.174 * S * bulk, rz: 0.128 * bulk, w: [0, 0], col: L.top === 'hoodie' ? L.topCol2 : tc }, { c: [0, hem + 0.07, 0], rx: 0.17 * S * bulk, rz: 0.124 * bulk, w: [0, 1, 0.15], col: tc }, { c: [0, 1.05, 0.003], rx: 0.15 * S * bulk, rz: 0.108 * bulk, w: [0, 1, 0.8], col: tc },
    { c: [0, 1.15, 0.006], rx: 0.152 * S * bulk, rz: 0.108 * bulk, w: [1, 2, 0.25], col: tc }, { c: [0, 1.26, 0.008], rx: 0.17 * S * bulk, rz: 0.116 * bulk, w: [1, 2, 0.8], col: tc }, { c: [0, 1.36, 0.0], rx: 0.183 * S * bulk, rz: 0.113 * bulk, w: [2, 2], col: tc },
    { c: [0, 1.42, -0.004], rx: 0.168 * S * bulk, rz: 0.1, w: [2, 2], col: tc }, { c: [0, 1.458, -0.006], rx: 0.112 * S, rz: 0.078, w: [2, 2], col: tc }, { c: [0, 1.475, -0.004], rx: 0.066, rz: 0.062, w: [2, 3, 0.4], col: L.top === 'shirt' || L.top === 'hoodie' ? L.topCol2 : shadeCol(tc, 0.85) },
  ], 24, true, true, topN);
  b.loft([{ c: [0, 1.44, -0.004], rx: 0.052, rz: 0.054, w: [2, 3, 0.5], col: L.skin }, { c: [0, 1.5, 0.002], rx: 0.049, rz: 0.052, w: [3, 3], col: shadeCol(L.skin, 0.9) }, { c: [0, 1.565, 0.012], rx: 0.053, rz: 0.058, w: [3, 4, 0.7], col: shadeCol(L.skin, 0.88) }], 12, false, false);
  // 头：下颌收窄、后脑饱满
  const H = 1.545, hs: [number, number, number, number][] = [[0, 0.02, 0.022, 0.05], [0.012, 0.043, 0.05, 0.036], [0.035, 0.064, 0.076, 0.022], [0.065, 0.08, 0.094, 0.012], [0.1, 0.09, 0.104, 0.004], [0.14, 0.094, 0.109, 0.0], [0.175, 0.092, 0.107, -0.003], [0.21, 0.081, 0.095, -0.006], [0.238, 0.058, 0.07, -0.008], [0.255, 0.028, 0.034, -0.008]];
  b.loft(hs.map(([y, x, z, o]) => ({ c: [0, H + y, o + 0.012], rx: x, rz: z, w: [4, 4], col: L.skin })), 20);
  const hd = (g: THREE.BufferGeometry, col: number, m: THREE.Matrix4) => b.geo(g, B.head, col, m), sp = new THREE.SphereGeometry(1, 14, 10), oy = H - WORLD[4].y; // 头骨局部坐标
  for (const s of [-1, 1]) {
    hd(sp, 0xfbfaf6, M4(s * 0.036, oy + 0.112, 0.098, 0, s * 0.3, 0, 0.0185, 0.0165, 0.012)); hd(sp, 0x2a1c14, M4(s * 0.0355, oy + 0.111, 0.1045, 0, s * 0.25, 0, 0.0118, 0.0138, 0.0085)); hd(sp, 0xffffff, M4(s * 0.0355 + 0.004, oy + 0.117, 0.1118, 0, 0, 0, 0.0032));
    hd(new THREE.BoxGeometry(1, 1, 1), shadeCol(L.hair, 0.8), M4(s * 0.037, oy + 0.143, 0.1025, 0, s * 0.32, s * -0.015, 0.034, 0.005, 0.008)); hd(new THREE.BoxGeometry(1, 1, 1), 0x1c1512, M4(s * 0.0365, oy + 0.1275, 0.1045, 0.2, s * 0.3, s * 0.01, 0.034, 0.004, 0.008));
    hd(sp, shadeCol(L.skin, 0.94), M4(s * 0.094, oy + 0.105, 0.0, 0, s * 0.3, 0, 0.012, 0.027, 0.018));
    if (L.glasses) { hd(new THREE.TorusGeometry(0.0245, 0.0025, 5, 18), 0x26262a, M4(s * 0.036, oy + 0.111, 0.1175, 0, s * 0.2, 0)); hd(new THREE.BoxGeometry(0.003, 0.004, 0.11), 0x26262a, M4(s * 0.083, oy + 0.114, 0.056, 0, s * 0.18, 0)); }
  }
  if (L.glasses) hd(new THREE.BoxGeometry(0.018, 0.003, 0.003), 0x26262a, M4(0, oy + 0.114, 0.122));
  hd(sp, L.skin, M4(0, oy + 0.084, 0.1115, 0.25, 0, 0, 0.0085, 0.0135, 0.0115)); hd(new THREE.TorusGeometry(0.02, 0.0022, 5, 12, 1.3).rotateZ(-Math.PI / 2 - 0.65), 0xa24e44, M4(0, oy + 0.066, 0.1138, 0.18, 0, 0));
  // 头发
  b.hair = true; const hc = L.hair, cap = (t: number, sx: number, sy: number, sz: number, y: number, z: number, tilt: number) => hd(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, t), hc, M4(0, oy + y, z, tilt, 0, 0, sx, sy, sz)), r = makeRng(L.hairStyle * 7 + 3);
  if (L.top === 'camo') { hd(new THREE.CylinderGeometry(0.105, 0.112, 0.085, 18), 0x5c6839, M4(0, oy + 0.215, 0.002, -0.05)); hd(new THREE.CylinderGeometry(0.095, 0.1, 0.012, 18, 1, false, -0.9, 1.8), 0x4d5830, M4(0, oy + 0.178, 0.072, 0.18, 0, 0, 1, 1, 1)); cap(1.75, 0.099, 0.1, 0.114, 0.13, -0.006, -0.35); }
  else {
    cap(L.hairStyle === 1 ? 1.45 : 1.66, 0.107, L.hairStyle === 1 ? 0.142 : 0.15, L.hairStyle === 1 ? 0.12 : 0.126, 0.128, -0.007, L.hairStyle === 1 ? -0.34 : -0.4);
    if (L.hairStyle !== 1) cap(1.5, 0.106, 0.149, 0.1255, 0.128, -0.006, -0.2); else cap(1.32, 0.106, 0.143, 0.131, 0.127, 0.002, -0.08); // 前额再盖一层，接住刘海；寸头压到发际线
    cap(L.hairStyle === 1 ? 1.0 : 1.16, 0.102, 0.142, L.hairStyle === 1 ? 0.117 : 0.121, 0.126, -0.006, -1.5); // 后脑到发际线，向两侧收窄
    if (L.hairStyle < 2) for (const s of [-1, 1]) hd(new THREE.CapsuleGeometry(0.011, 0.045, 4, 6), shadeCol(hc, 0.95), M4(s * 0.0935, oy + 0.112, 0.022, 0.1, 0, s * 0.05, 0.6, 1, 1.5));
    if (L.hairStyle !== 1) { const n = L.hairStyle === 0 ? 9 : 7; for (let i = 0; i < n; i++) { const a = ((i / (n - 1)) - 0.5) * 2.1, q = 0.9 + r() * 0.3; hd(new THREE.ConeGeometry(0.024, 0.075 * q, 6), shadeCol(hc, 0.92 + r() * 0.2), M4(Math.sin(a) * 0.092, oy + 0.185 - Math.abs(a) * 0.012, 0.012 + Math.cos(a) * 0.097, Math.PI - 0.32, a, (r() - 0.5) * 0.5, 1, 1, 0.5)); } }
    if (L.hairStyle === 0) for (let i = 0; i < 14; i++) { const a = r() * 6.28, e = 0.25 + r() * 0.9; hd(new THREE.ConeGeometry(0.024, 0.06, 5), shadeCol(hc, 0.9 + r() * 0.25), M4(Math.cos(a) * Math.cos(e) * 0.09, oy + 0.145 + Math.sin(e) * 0.11, -0.008 + Math.sin(a) * Math.cos(e) * 0.105, Math.sin(a) * (1.3 - e), 0, -Math.cos(a) * (1.3 - e))); }
    if (L.hairStyle >= 2) for (const s of [-1, 1]) hd(new THREE.CapsuleGeometry(0.017, L.hairStyle === 2 ? 0.13 : 0.07, 4, 8), hc, M4(s * 0.091, oy + (L.hairStyle === 2 ? 0.085 : 0.115), 0.034, 0, 0, s * 0.06, 1, 1, 1.4));
    if (L.hairStyle === 2) hd(new THREE.CapsuleGeometry(0.078, 0.12, 6, 14), hc, M4(0, oy + 0.075, -0.052, 0.08, 0, 0, 1.12, 1, 0.72));
    if (L.hairStyle === 3) { hd(sp, 0xc23a4a, M4(0, oy + 0.172, -0.117, 0, 0, 0, 0.02)); hd(new THREE.CapsuleGeometry(0.03, 0.2, 5, 10), hc, M4(0, oy + 0.052, -0.16, 0.2, 0, 0, 1, 1, 0.85)); }
    if (L.hairStyle === 4) hd(sp, hc, M4(0, oy + 0.262, -0.05, 0, 0, 0, 0.047));
  }
  b.hair = false;
  // 手臂
  for (const [s, u, f, h] of [[1, B.armL, B.foreL, B.handL], [-1, B.armR, B.foreR, B.handR]] as const) {
    const sh = WORLD[u], el = WORLD[f], wr = WORLD[h], sl = long ? tc : L.skin, k = (long ? 1.16 : 1) * (L.top === 'hoodie' ? 1.1 : 1), P = (a: THREE.Vector3, c: THREE.Vector3, t: number): [number, number, number] => [lerp(a.x, c.x, t), lerp(a.y, c.y, t), lerp(a.z, c.z, t)];
    b.loft([[-0.056, 0.05, 0.012, 0.02, 0.2], [-0.046, 0.047, 0.028, 0.036, 0.3], [-0.03, 0.038, 0.041, 0.048, 0.42], [-0.015, 0.022, 0.05, 0.057, 0.55], [-0.004, 0.0, 0.055, 0.061, 0.7]].map(([x, y, rx, rz, w]): RingDef => ({ c: [sh.x + s * x, sh.y + y, sh.z], rx: rx * bulk, rz: rz * bulk, w: [2, u, w], col: tc })).concat({ c: P(sh, el, 0.14), rx: 0.057 * bulk, rz: 0.061 * bulk, w: [2, u, 0.85], col: tc }, { c: P(sh, el, 0.5), rx: long ? 0.049 * k : 0.06, rz: long ? 0.05 * k : 0.062, w: [u, u], col: tc }), 16, true, !long, topN);
    b.loft([{ c: P(sh, el, 0.42), rx: 0.044 * k, rz: 0.046 * k, w: [u, u], col: sl }, { c: P(sh, el, 0.8), rx: 0.04 * k, rz: 0.041 * k, w: [u, f, 0.2], col: sl }, { c: P(sh, el, 1), rx: 0.039 * k, rz: 0.04 * k, w: [u, f, 0.5], col: sl }, { c: P(el, wr, 0.2), rx: 0.039 * k, rz: 0.04 * k, w: [u, f, 0.85], col: sl }, { c: P(el, wr, 0.6), rx: 0.034 * k, rz: 0.035 * k, w: [f, f], col: sl }, { c: P(el, wr, 0.93), rx: 0.029 * k, rz: 0.03 * k, w: [f, f], col: L.top === 'hoodie' ? L.topCol2 : sl }], 14, false, true, long ? topN : undefined); b.loft([{ c: P(el, wr, 0.88), rx: 0.024, rz: 0.028, w: [f, f], col: L.skin }, { c: P(el, wr, 1.0), rx: 0.0205, rz: 0.0265, w: [f, h, 0.5], col: L.skin }, { c: P(el, wr, 1.1), rx: 0.021, rz: 0.031, w: [h, h], col: L.skin }], 12, false, false);
    b.geo(new THREE.SphereGeometry(1, 10, 8), h, L.skin, M4(0, -0.045, 0.004, 0, 0, 0, 0.026, 0.048, 0.034)); for (let i = 0; i < 4; i++) b.geo(new THREE.CapsuleGeometry(0.0078, [0.036, 0.046, 0.042, 0.03][i], 2, 6), h, L.skin, M4(-s * 0.004, -0.1 + [0.004, 0, 0.001, 0.008][i], 0.026 - i * 0.0152, 0.06 - i * 0.04, 0, -s * 0.16)); b.geo(new THREE.CapsuleGeometry(0.0095, 0.03, 3, 6), h, L.skin, M4(-s * 0.016, -0.042, 0.036, -0.6, 0, 0));
  }
  // 腿
  const bc = L.bottom === 'skirt' ? L.skin : L.botCol, full = L.bottom === 'pants' || L.bottom === 'camo';
  b.loft([{ c: [0, 0.99, 0], rx: 0.143 * S, rz: 0.1, w: [0, 0], col: L.botCol }, { c: [0, 0.93, 0], rx: 0.155 * S, rz: 0.112, w: [0, 0], col: L.botCol }, { c: [0, 0.875, -0.004], rx: 0.164 * S, rz: 0.113, w: [0, 0], col: L.botCol }, { c: [0, 0.84, -0.004], rx: 0.155 * S, rz: 0.1, w: [0, 0], col: L.botCol }, { c: [0, 0.808, -0.003], rx: 0.085 * S, rz: 0.06, w: [0, 0], col: L.botCol }], 16, false, true, botN);
  for (const [s, t, sh, ft] of [[1, B.legL, B.shinL, B.footL], [-1, B.legR, B.shinR, B.footR]] as const) {
    const x = s * 0.09, hy = 0.9, ky = WORLD[sh].y, ay = WORLD[ft].y, k = full ? 1.13 : 1;
    if (L.bottom !== 'skirt') b.loft([{ c: [x * 0.92, hy, 0], rx: 0.081 * S, rz: 0.096, w: [0, t, 0.45], col: bc }, { c: [x, 0.78, 0], rx: 0.084, rz: 0.095, w: [0, t, 0.9], col: bc }, { c: [x, 0.62, 0.002], rx: 0.07, rz: 0.077, w: [t, t], col: bc }, { c: [x, 0.53, 0.004], rx: full ? 0.064 : 0.077, rz: full ? 0.069 : 0.083, w: [t, sh, full ? 0.15 : 0.05], col: bc }], 12, false, !full, botN);
    const lc = full ? bc : L.skin; if (!full) b.loft([{ c: [x, 0.8, 0], rx: 0.07, rz: 0.077, w: [0, t, 0.9], col: L.skin }, { c: [x, 0.55, 0.003], rx: 0.055, rz: 0.06, w: [t, sh, 0.1], col: L.skin }], 12, false, false);
    b.loft([{ c: [x, 0.555, 0.004], rx: 0.055 * k, rz: 0.06 * k, w: [t, sh, 0.12], col: lc }, { c: [x, ky, 0.008], rx: 0.049 * k, rz: 0.053 * k, w: [t, sh, 0.5], col: lc }, { c: [x, ky - 0.09, -0.004], rx: 0.047 * k, rz: 0.055 * k, w: [t, sh, 0.9], col: lc }, { c: [x, ky - 0.2, -0.008], rx: 0.043 * k, rz: 0.05 * k, w: [sh, sh], col: lc }, { c: [x, ay + 0.1, -0.008], rx: full ? 0.046 : 0.033, rz: full ? 0.052 : 0.037, w: [sh, sh], col: lc }, { c: [x, ay + (full ? 0.005 : 0.03), -0.006], rx: full ? 0.047 : 0.032, rz: full ? 0.055 : 0.036, w: [sh, ft, 0.4], col: full ? lc : 0xf2f2f0 }], 12, false, true, botN);
    // 鞋
    const y0 = 0.0; b.loft([{ c: [x, y0, 0.052], rx: 0.045, rz: 0.128, w: [ft, ft], col: 0xf4f4f2, pow: 0.75 }, { c: [x, y0 + 0.028, 0.052], rx: 0.047, rz: 0.13, w: [ft, ft], col: 0xf4f4f2, pow: 0.75 }], 14); b.loft([{ c: [x, y0 + 0.026, 0.05], rx: 0.044, rz: 0.124, w: [ft, ft], col: L.shoe, pow: 0.8 }, { c: [x, y0 + 0.055, 0.036], rx: 0.042, rz: 0.106, w: [ft, ft], col: L.shoe }, { c: [x, y0 + 0.085, 0.008], rx: 0.038, rz: 0.068, w: [ft, ft], col: L.shoe }, { c: [x, y0 + 0.108, -0.006], rx: 0.037, rz: 0.047, w: [ft, sh, 0.3], col: shadeCol(L.shoe, 0.8) }], 14);
  }
  if (L.bottom === 'skirt') b.loft([{ c: [0, 0.97, 0], rx: 0.146 * S, rz: 0.106, w: [0, 0], col: L.botCol }, { c: [0, 0.8, 0], rx: 0.192, rz: 0.158, w: [0, 0], col: L.botCol }, { c: [0, 0.6, 0.006], rx: 0.222, rz: 0.196, w: [0, 0], col: shadeCol(L.botCol, 0.94) }], 22, false, true);
  if (L.top === 'hoodie') { b.geo(new THREE.TorusGeometry(0.072, 0.034, 8, 16, Math.PI * 1.25).rotateX(Math.PI / 2 - 0.35).rotateY(Math.PI * 0.625 + Math.PI / 2 + Math.PI), 2, tc, M4(0, 0.225, -0.035)); b.geo(new THREE.BoxGeometry(0.19, 0.095, 0.02), 1, shadeCol(tc, 0.9), M4(0, 0.04, 0.115)); }
  if (L.top === 'shirt') for (const y of [0.05, 0.13, 0.21]) b.geo(sp, 2, 0xffffff, M4(0, y - 0.06, 0.119 - y * 0.03, 0, 0, 0, 0.0055));
  if (L.top === 'camo') { b.loft([{ c: [0, 0.955, 0], rx: 0.166 * S, rz: 0.122, w: [0, 0], col: 0x3a2d1c }, { c: [0, 0.99, 0], rx: 0.166 * S, rz: 0.122, w: [0, 0], col: 0x3a2d1c }], 16, true, true); b.geo(new THREE.BoxGeometry(0.05, 0.04, 0.012), 0, 0xc8a84a, M4(0, 0.045, 0.124)); }
  if (L.bag !== null) {
    const bg = L.bag, box = (w: number, h: number, d: number) => { const g = lod ? new THREE.CapsuleGeometry(0.5, 0.35, 2, 6) : new THREE.CapsuleGeometry(0.5, 0.35, 6, 14); g.scale(w, h / 1.35, d); return g; };
    b.geo(box(0.29, 0.4, 0.17), 2, bg, M4(0, -0.02, -0.17)); b.geo(box(0.22, 0.19, 0.08), 2, shadeCol(bg, 0.82), M4(0, -0.1, -0.248)); for (const s of [-1, 1]) { // 背带贴着肩和前胸走
      const pts = [[0.075, 0.12, -0.11], [0.085, 0.215, -0.055], [0.09, 0.228, 0.01], [0.098, 0.165, 0.088], [0.108, 0.06, 0.105], [0.13, -0.04, 0.092], [0.16, -0.12, 0.025], [0.135, -0.16, -0.08]].map((p) => new THREE.Vector3(p[0] * s * S * (bulk > 1.05 ? 1.04 : 1), p[1], p[2] * bulk + (p[2] > 0 ? 0.004 : 0)));
      b.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), lod ? 8 : 22, 0.0125, lod ? 3 : 5), 2, shadeCol(bg, 0.72));
    }
  }
  return b.build();
}

export type Action = 'move' | 'sit' | 'ride' | 'talk' | 'wave' | 'phone' | 'cheer' | 'shoot' | 'read' | 'pet' | /* 课堂 */ 'raise' | 'nap' | 'write' | 'point' | 'list';
let sharedMat: THREE.MeshStandardMaterial | null = null;
/** 一份材质画皮肤、布料和头发：布料有褶皱和织纹，皮肤在明暗交界处透红，头发带发丝明暗 */
export function humanMaterial(plain = false) { // plain：给远处人群用，省掉隔远了看不见的织纹和衣褶
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind; varying float vK; varying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = kind; vB = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK; varying vec3 vB;
        float hh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float hn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(hh(i), hh(i+vec3(1,0,0)), f.x), mix(hh(i+vec3(0,1,0)), hh(i+vec3(1,1,0)), f.x), f.y), mix(mix(hh(i+vec3(0,0,1)), hh(i+vec3(1,0,1)), f.x), mix(hh(i+vec3(0,1,1)), hh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cloth = step(.5, vK) * step(vK, 1.5), hairK = step(1.5, vK), hw = fwidth(vB.y), fine = 1. - smoothstep(.0008, .004, hw); vec3 q0 = vB + 7.;
        ${plain ? '' : `diffuseColor.rgb *= mix(1., .9 + .2 * hn(q0 * vec3(420., 300., 420.)), cloth * fine); diffuseColor.rgb *= mix(1., .55 + .9 * hn(q0 * vec3(150., 14., 150.)), hairK * (1. - smoothstep(.002, .012, hw)));`} if (hairK > .5) diffuseColor.rgb = diffuseColor.rgb * 1.15 + .006;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.52, .86, cloth); roughnessFactor = mix(roughnessFactor, .42, hairK);')
      .replace('#include <normal_fragment_maps>', plain ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
        if (cloth > .5) { // 衣褶：斜向拉伸的噪声当高度，按屏幕导数扰动法线
          vec3 w = q0 + (hn(q0 * 5.) - .5) * .12; float hgt = (hn(w * vec3(11., 26., 11.) + w.yxz * 6.) * .62 + hn(w * vec3(30., 46., 30.)) * .2) * .011 * (1. - smoothstep(.003, .014, hw));
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float dt = dot(px, r1); normal = normalize(abs(dt) * normal - sign(dt) * (dFdx(hgt) * r1 + dFdy(hgt) * r2)); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        if (vK < .5) { float nl = dot(normal, directionalLights[0].direction); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.55, .16, .09) * directLight.color * smoothstep(-.35, .05, nl) * smoothstep(.55, .05, nl) * .16; }
        #endif`);
  };
  return m;
}
/** 走一整个步态周期前进的距离 */
export const strideOf = (speed: number) => lerp(1.35, 3.0, clamp((speed - 2.4) / 2.2));
export class Human {
  group = new THREE.Group(); mesh: THREE.SkinnedMesh; bones: THREE.Bone[] = []; action: Action = 'move'; phase = 0; private t = Math.random() * 20; private cur = new Float32Array(17 * 3); private tgt = new Float32Array(17 * 3); private py = 0.93; private pz = 0; pedal = 0; lookYaw = 0; lookPitch = 0; /** 由剧情驱动的人物的行走速度 */ pace = 0; air = 0; seatY = 0.46; /** 1 撑伞 2 双手抱箱子 */ hold: 0 | 1 | 2 = 0; private prev: Action = 'move';
  constructor(geo: THREE.BufferGeometry, height = 1) {
    sharedMat ??= humanMaterial();
    REST.forEach(([p, x, y, z]) => { const b = new THREE.Bone(); b.position.set(x, y, z); b.rotation.order = 'YXZ'; this.bones.push(b); if (p >= 0) this.bones[p].add(b); });
    this.mesh = new THREE.SkinnedMesh(geo, sharedMat); this.mesh.add(this.bones[0]); this.mesh.bind(new THREE.Skeleton(this.bones)); /* 绑定之后再放大头部、压短脖子 */ this.bones[B.head].scale.setScalar(1.13); this.bones[B.neck].position.y -= 0.018; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6); this.group.add(this.mesh); this.group.scale.setScalar(height); const g = this.group, up = g.updateMatrixWorld; g.updateMatrixWorld = (f) => { if (g.visible) up.call(g, f); }; // 隐藏的路人不必更新骨骼
  }
  private set(b: number, x: number, y = 0, z = 0) { this.tgt[b * 3] = x; this.tgt[b * 3 + 1] = y; this.tgt[b * 3 + 2] = z; }
  /** speed：实际水平速度（米/秒），决定走/跑混合与步频 */
  update(dt: number, speed: number) {
    this.t += dt; const t = this.t, S = (b: number, x: number, y = 0, z = 0) => this.set(b, x, y, z), breathe = Math.sin(t * 1.7) * 0.018; let k = 16, baseY = -1, pz = 0;
    if (this.action === 'move' || this.action === 'phone') {
      const w = clamp(speed / 1.2), run = clamp((speed - 2.4) / 2.2), stride = strideOf(speed); this.phase += (speed / stride) * Math.PI * 2 * dt; const p = this.phase, s = Math.sin(p), A = w * lerp(0.46, 0.88, run);
      const leg = (q: number, th: number, sh: number, ft: number) => { const sn = Math.sin(q), sw = Math.max(0, Math.cos(q + 0.25)); const hip = -A * sn - 0.12 * run - 0.02 * w, kn = 0.05 + w * (lerp(0.1, 0.32, run) + Math.pow(sw, 1.3) * lerp(0.78, 1.5, run)); S(th, hip); S(sh, kn); S(ft, clamp(-(hip + kn) * 0.75 + w * Math.max(0, -sn) * 0.45, -0.5, 0.7)); return 0.415 * Math.cos(hip) + 0.415 * Math.cos(hip + kn); };
      const a = leg(p, B.legL, B.shinL, B.footL), b = leg(p + Math.PI, B.legR, B.shinR, B.footR); baseY = Math.max(a, b) + 0.1 + run * w * 0.05 * Math.abs(Math.cos(p));
      S(B.root, 0.02 * w + 0.12 * run, -s * 0.1 * w, Math.cos(p) * 0.025 * w); S(B.spine, 0.02 + breathe * 0.5 + 0.05 * run, s * 0.09 * w); S(B.chest, breathe + 0.03 * run, s * 0.12 * w); S(B.neck, -0.04 * run); S(B.head, -0.02 - 0.1 * run + this.lookPitch, this.lookYaw - s * 0.08 * w);
      const as = w * lerp(0.42, 0.85, run), el = lerp(0.16, 1.45, run) * w + 0.12; S(B.armL, as * s + 0.04 - 0.1 * run, 0, 0.09 + 0.06 * run); S(B.foreL, -el - Math.max(0, -s) * 0.25 * w); S(B.armR, -as * s + 0.04 - 0.1 * run, 0, -0.09 - 0.06 * run); S(B.foreR, -el - Math.max(0, s) * 0.25 * w); S(B.handL, 0); S(B.handR, 0);
      if (w < 0.05) { const id = Math.sin(t * 0.5) * 0.03; S(B.root, 0, 0, id * 0.5); S(B.legL, 0.0, 0, 0.035 - id * 0.5); S(B.legR, 0.0, 0, -0.035 - id * 0.5); baseY = 0.93; S(B.head, this.lookPitch + Math.sin(t * 0.7) * 0.03, this.lookYaw + Math.sin(t * 0.37) * 0.12); }
      if (this.air > 0.05) { const q = clamp(this.air * 2); S(B.legL, -0.75 * q); S(B.shinL, 1.0 * q); S(B.legR, 0.15 * q); S(B.shinR, 0.75 * q); S(B.armL, -0.5 * q, 0, 0.7 * q); S(B.armR, -0.5 * q, 0, -0.7 * q); baseY = 0.93; }
      if (this.action === 'phone') { S(B.armR, -0.75, 0, 0.12); S(B.foreR, -1.45); S(B.handR, -0.2, 0.4); S(B.head, 0.42, -0.08); }
      if (this.hold === 1) { S(B.armR, -0.02, 0, 0.1); S(B.foreR, -2.25); S(B.handR, 0.3); } else if (this.hold === 2) for (const b of [0, 1]) { S(b ? B.armR : B.armL, -0.55, 0, b ? -0.12 : 0.12); S(b ? B.foreR : B.foreL, -1.0, b ? 0.25 : -0.25); }
      k = w > 0.05 ? 26 : 11;
    } else if (this.action === 'sit' || this.action === 'read' || this.action === 'raise' || this.action === 'nap') {
      baseY = this.seatY + 0.1; pz = 0; S(B.root, -0.06); S(B.spine, 0.06 + breathe); S(B.chest, 0.04); S(B.legL, -1.5, 0.1, 0.05); S(B.shinL, 1.42); S(B.legR, -1.5, -0.1, -0.05); S(B.shinR, 1.42); S(B.footL, 0.06); S(B.footR, 0.06);
      if (this.action === 'read') { S(B.armL, -0.72, 0.25, 0.1); S(B.foreL, -1.0); S(B.armR, -0.72 + Math.sin(t * 5) * 0.012, -0.25, -0.1); S(B.foreR, -1.0 + Math.sin(t * 6.3) * 0.03); S(B.head, 0.38, Math.sin(t * 0.6) * 0.09); } else if (this.action === 'nap') { S(B.spine, 0.5 + breathe * 2); S(B.chest, 0.42); S(B.head, 0.25, 0.75); S(B.armL, -1.5, 0.5, 0.1); S(B.foreL, -1.1, 0.5); S(B.armR, -1.5, -0.5, -0.1); S(B.foreR, -1.1, -0.5); } else if (this.action === 'raise') { S(B.armL, -0.72, 0.25, 0.1); S(B.foreL, -1.0); S(B.armR, -0.25, 0, -2.75); S(B.foreR, -0.2, 0, 0.12); S(B.head, -0.06, this.lookYaw); } else { S(B.armL, -0.45, 0, 0.08); S(B.foreL, -0.8); S(B.armR, -0.45, 0, -0.08); S(B.foreR, -0.8); S(B.head, 0.02 + this.lookPitch, this.lookYaw + Math.sin(t * 0.4) * 0.25); }
    } else if (this.action === 'ride') {
      baseY = 1.02; pz = -0.17; const ped = (q: number, th: number, sh: number, ft: number, s: number) => { // 两段骨骼反解到踏板
        const fy = 0.34 + Math.cos(q) * 0.17 + 0.1, fz = -0.05 + Math.sin(q) * 0.17 - pz - 0.04, dy = 0.99 - fy, d = clamp(Math.hypot(dy, fz), 0.3, 0.825), kn = Math.PI - Math.acos(clamp((0.415 * 0.415 * 2 - d * d) / (2 * 0.415 * 0.415), -1, 1)), hip = -(Math.atan2(fz, dy) + kn / 2); S(th, hip - 0.2, 0, s * 0.03); S(sh, kn); S(ft, -(hip + kn) + 0.1); };
      ped(this.pedal, B.legL, B.shinL, B.footL, 1); ped(this.pedal + Math.PI, B.legR, B.shinR, B.footR, -1); S(B.root, 0.2); S(B.spine, 0.16); S(B.chest, 0.1); S(B.head, -0.32 + this.lookPitch, this.lookYaw); S(B.armL, -1.12, 0, 0.1); S(B.foreL, -0.42); S(B.armR, -1.12, 0, -0.1); S(B.foreR, -0.42); k = 24;
    } else {
      baseY = 0.93; S(B.root, 0); S(B.spine, breathe); S(B.chest, breathe); for (const b of [B.legL, B.legR]) S(b, 0, 0, b === B.legL ? 0.04 : -0.04); for (const b of [B.shinL, B.shinR, B.footL, B.footR]) S(b, 0); S(B.head, Math.sin(t * 1.3) * 0.05 + this.lookPitch, this.lookYaw + Math.sin(t * 0.8) * 0.06);
      if (this.action === 'talk') { const g = Math.sin(t * 2.3), h = Math.sin(t * 1.7 + 1); S(B.armR, -0.42 - 0.16 * g, 0, -0.16); S(B.foreR, -1.12 - 0.3 * h); S(B.handR, 0, 0.3 * g); S(B.armL, -0.12, 0, 0.1); S(B.foreL, -0.3 - Math.max(0, h) * 0.6); S(B.chest, breathe, 0.06 * h); }
      else if (this.action === 'wave') { S(B.armR, -0.2, 0, -2.55); S(B.foreR, -0.25, 0, Math.sin(t * 9) * 0.42 - 0.1); S(B.armL, 0.03, 0, 0.1); S(B.foreL, -0.15); }
      else if (this.action === 'cheer') { const j = Math.abs(Math.sin(t * 6)); baseY = 0.93 + j * 0.16; S(B.armL, -0.1, 0, 2.6 - j * 0.2); S(B.armR, -0.1, 0, -2.6 + j * 0.2); S(B.foreL, -0.4); S(B.foreR, -0.4); }
      else if (this.action === 'shoot') { S(B.armR, -2.15, 0, -0.08); S(B.foreR, -1.1); S(B.armL, -1.95, 0, 0.12); S(B.foreL, -1.1); S(B.head, -0.2); S(B.legL, -0.25); S(B.shinL, 0.42); S(B.legR, -0.2); S(B.shinR, 0.4); S(B.footL, -0.17); S(B.footR, -0.2); baseY = 0.89; }
      else if (this.action === 'pet') { baseY = 0.52; pz = -0.05; S(B.root, 0.3); S(B.spine, 0.3); S(B.chest, 0.2); S(B.legL, -1.75, 0, 0.1); S(B.shinL, 2.1); S(B.legR, -1.05, 0, -0.05); S(B.shinR, 2.2); S(B.footL, -0.5); S(B.footR, -0.9); S(B.armR, -1.2 + Math.sin(t * 5) * 0.12, 0.2); S(B.foreR, -0.3); S(B.armL, -0.8); S(B.foreL, -1.1); S(B.head, 0.15); }
      else if (this.action === 'write') { S(B.armR, -1.95 + Math.sin(t * 7) * 0.05, 0, -0.12 + Math.sin(t * 4.1) * 0.08); S(B.foreR, -0.5 + Math.sin(t * 9) * 0.09); S(B.handR, -0.3); S(B.armL, 0.02, 0, 0.1); S(B.foreL, -0.35); S(B.head, -0.12, -0.12); }
      else if (this.action === 'point') { S(B.armR, -1.42 + Math.sin(t * 6) * 0.05, 0.08, -0.05); S(B.foreR, -0.08); S(B.armL, 0.35, 0, 0.75); S(B.foreL, -1.5, -0.6); S(B.chest, 0.06); }
      else if (this.action === 'list') { S(B.armL, -0.6, 0.2, 0.05); S(B.foreL, -1.25); S(B.armR, -0.5, -0.2, -0.05); S(B.foreR, -1.2 + Math.sin(t * 3) * 0.04); S(B.head, 0.28 - Math.max(0, Math.sin(t * 1.4)) * 0.3, Math.sin(t * 0.7) * 0.2); }
      k = 10;
    }
    if (this.prev !== this.action) this.prev = this.action;
    for (let i = 0; i < 51; i++) this.cur[i] = damp(this.cur[i], this.tgt[i], k, dt); for (let i = 0; i < 17; i++) this.bones[i].rotation.set(this.cur[i * 3], this.cur[i * 3 + 1], this.cur[i * 3 + 2]);
    this.py = damp(this.py, baseY, Math.max(k, 14), dt); this.pz = damp(this.pz, pz, 14, dt); this.bones[0].position.set(0, this.py, this.pz);
  }
  boneWorld(name: keyof typeof B, v = new THREE.Vector3()) { this.bones[B[name]].updateWorldMatrix(true, false); return v.setFromMatrixPosition(this.bones[B[name]].matrixWorld); }
}

const SKINS = [0xf3cfb3, 0xeabf9e, 0xe2b08c, 0xf6d8c0, 0xd49f7a], HAIRS = [0x17130f, 0x241a14, 0x1d1916, 0x3a261a, 0x4b3020], TOPS = [0xf4f4f0, 0x26282c, 0x9c1c2c, 0x35608f, 0x6fa58c, 0xe6b84d, 0xb8c7d8, 0xd98a8a, 0x5a5f86, 0x8a9a6a, 0xe9ddc9, 0x404a3c], BOTS = [0x2b3140, 0x1e1f23, 0x4d5c75, 0x6a6257, 0x8b8577, 0x3a3f36], SHOES = [0xf2f2f0, 0x222326, 0xb0303a, 0x3c5a8a, 0xc9c1b0], BAGS = [0x2a3346, 0x8b1e2d, 0x3f5b4a, 0x222326, 0x9aa7b5, 0xd8a24a];
export function randomLook(r: Rng, camo = 0): Look {
  const long = r() < 0.48, hs = (long ? pick([2, 3, 3, 4, 2], r) : pick([0, 0, 1, 0], r)) as Look['hairStyle'], c = r() < camo;
  return { skin: pick(SKINS, r), hair: pick(HAIRS, r), hairStyle: hs, top: c ? 'camo' : pick(['tee', 'tee', 'tee', 'hoodie', 'shirt'] as const, r), topCol: pick(TOPS, r), topCol2: pick(TOPS, r), bottom: c ? 'camo' : long && r() < 0.4 ? 'skirt' : pick(['pants', 'pants', 'shorts'] as const, r), botCol: pick(BOTS, r), shoe: pick(SHOES, r), bag: !c && r() < 0.6 ? pick(BAGS, r) : null, glasses: r() < 0.36, height: long ? 0.92 + r() * 0.06 : 0.98 + r() * 0.08, slim: long ? 0.92 : 1 };
}

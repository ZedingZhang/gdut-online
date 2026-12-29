// 图书馆和饭堂共用的家具零件：圆角台面、弯曲薄板、椅子、书列、绿植、堆起的饭菜。只产出几何，不依赖画布。
import * as THREE from 'three';
import { ColoredMesher } from '../world/geo';
import { pick, type Rng } from '../util/math';

/** 圆角矩形台面，带一圈封边 */
export function slab(m: ColoredMesher, x: number, z: number, y0: number, y1: number, sx: number, sz: number, r: number, top: number, edge = top) {
  const pts: number[] = [], hx = sx / 2 - r, hz = sz / 2 - r, n = 5;
  for (const [cx, cz, a0] of [[hx, hz, 0], [-hx, hz, 1], [-hx, -hz, 2], [hx, -hz, 3]])
    for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; pts.push(x + cx + Math.cos(a) * r, z + cz + Math.sin(a) * r); }
  const k = pts.length / 2;
  m.color(edge);
  let u = 0;
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k, ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    m.quad([bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz], [(bz - az) / L, 0, (ax - bx) / L], [u, y0, u + L, y1]); u += L;
  }
  m.color(top);
  const c = m.count; m.v(x, y1, z, 0, 1, 0, x, z);
  for (let i = 0; i <= k; i++) { const j = i % k; m.v(pts[j * 2], y1, pts[j * 2 + 1], 0, 1, 0, pts[j * 2], pts[j * 2 + 1]); if (i) m.idx.push(c, c + i + 1, c + i); }
}

type P3 = [number, number, number];
/** 双面薄板：f 给出曲面，两侧各偏移一半厚度，法线由相邻点求出 */
export function sheet(m: ColoredMesher, nu: number, nv: number, f: (u: number, v: number) => P3, thick: number) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), e = 1e-3, rows: { p: P3; n: P3 }[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    a.set(...f(Math.min(1, u + e), v)).sub(b.set(...f(Math.max(0, u - e), v))); n.set(...f(u, Math.min(1, v + e))).sub(b.set(...f(u, Math.max(0, v - e))));
    n.copy(a.cross(n)).normalize(); rows.push({ p: f(u, v), n: [n.x, n.y, n.z] });
  }
  for (const s of [1, -1]) {
    const k = m.count, w = nu + 1;
    for (const { p, n: q } of rows) m.v(p[0] + q[0] * s * thick / 2, p[1] + q[1] * s * thick / 2, p[2] + q[2] * s * thick / 2, q[0] * s, q[1] * s, q[2] * s, p[0], p[2]);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const o = k + j * w + i; if (s > 0) m.idx.push(o, o + 1, o + w, o + 1, o + w + 1, o + w); else m.idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); }
  }
}

/** 沿剖面折线平滑取点 */
const along = (p: number[][], t: number) => { const x = t * (p.length - 1), i = Math.min(p.length - 2, Math.floor(x)), k = x - i, a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; return b.map((q, j) => .5 * (2 * q + (c[j] - a[j]) * k + (2 * a[j] - 5 * q + 4 * c[j] - d[j]) * k * k + (3 * q - a[j] - 3 * c[j] + d[j]) * k ** 3)); };

/** 注塑椅：坐面和靠背一体弯成。坐面离地 0.46 米，人朝 +z */
export function plasticChair() {
  const shell = new ColoredMesher(), frame = new ColoredMesher();
  // [z, y, 半宽, 两侧翘起]
  const side = [[.215, .438, .19, 0], [.17, .457, .205, .004], [.02, .452, .212, .012], [-.12, .449, .21, .016], [-.19, .478, .205, .016], [-.218, .57, .2, .014], [-.236, .72, .198, .012], [-.252, .87, .178, .008]];
  shell.color(0xffffff);
  sheet(shell, 8, 18, (u, v) => { const [z, y, w, lift] = along(side, v), q = u * 2 - 1, back = Math.min(1, Math.max(0, (y - .48) / .1)); return [-q * w * (v > .93 && Math.abs(q) > .8 ? .96 : 1), y + lift * q * q * (1 - back), z + back * lift * 1.8 * q * q]; }, .009);
  frame.color(0x9aa1a6);
  for (const s of [-1, 1]) {
    frame.rod([s * .16, .444, .15], [s * .195, 0, .19], .0105, 8); frame.rod([s * .16, .444, -.14], [s * .195, 0, -.2], .0105, 8);
    frame.rod([s * .16, .441, .16], [s * .16, .441, -.15], .0095, 6); frame.rod([s * .1, .47, -.205], [s * .12, .8, -.254], .008, 6);
    frame.color(0x2b2e32); for (const z of [.19, -.2]) frame.rod([s * .195, 0, z], [s * .1935, .02, z], .0145, 8); frame.color(0x9aa1a6);
  }
  frame.rod([-.16, .441, .1], [.16, .441, .1], .0085, 6); frame.rod([-.16, .441, -.1], [.16, .441, -.1], .0085, 6);
  return { shell: shell.build(), frame: frame.build() };
}

/** 阅览室木椅：圆角坐板、弧形靠背条 */
export function woodChair() {
  const m = new ColoredMesher(), body = 0xa9713f, dark = 0x8d5b31;
  slab(m, 0, .005, .434, .458, .42, .41, .035, 0xb67c47, dark);
  for (const s of [-1, 1]) {
    m.color(body).rod([s * .185, 0, .175], [s * .18, .447, .16], .015, 8, .0185);
    m.rod([s * .185, 0, -.215], [s * .178, .45, -.18], .015, 8, .0185); m.rod([s * .178, .45, -.18], [s * .172, .875, -.245], .0185, 8, .014);
    m.color(dark).box(s * .18, -.01, .395, .438, .02, .33); m.box(s * .183, -.02, .17, .192, .016, .36);
  }
  m.color(dark).box(0, .16, .395, .438, .34, .02); m.box(0, -.182, .395, .438, .34, .02);
  m.color(body);
  for (const [y, h, z] of [[.79, .088, -.241], [.64, .042, -.216], [.55, .034, -.203]]) sheet(m, 8, 1, (u, v) => { const q = u * 2 - 1; return [-q * .172, y + (v - .5) * h, z - .03 * (1 - q * q) - (v - .5) * h * .15]; }, .016);
  return m.build();
}

const SPINES = [0x6f2f30, 0x2f4560, 0x3f5b4b, 0x8c7446, 0x55485e, 0xb3a98f, 0x2c2f34, 0x84553a, 0x55717f, 0xc8c1b0, 0x7a7d76, 0x9a4b3a];
/** 一格书：同一套书颜色和高矮相近，偶尔留空，靠边的书会歪。书脊朝 face（z 方向） */
export function books(m: ColoredMesher, x0: number, x1: number, y: number, spine: number, face: 1 | -1, depth: number, room: number, r: Rng) {
  let x = x0, seen = 0;
  const c = new THREE.Color();
  while (x < x1 - .03) {
    const n = 2 + Math.floor(r() * 8), col = pick(SPINES, r), w0 = .018 + r() * .032, h0 = Math.min(room - .03, .185 + r() * .115), set = r() < .45, tag = r() < .8, band = pick([0xd8c48e, 0xe6e1d3, 0x24262a], r), back = r() * .02;
    for (let i = 0; i < n; i++) {
      const w = set ? w0 : w0 * (.7 + r() * .7), h = set ? h0 : Math.min(room - .02, h0 * (.88 + r() * .2)), last = i === n - 1 && r() < .16, lean = last ? .05 + r() * .03 : 0;
      if (x + w + lean > x1) return seen;
      const z = spine - face * (back + (set ? 0 : r() * .008)), inner = spine - face * depth, a = x, b = x + w - .0012, k = .84 + r() * .3;
      c.setHex(set ? col : r() < .5 ? pick(SPINES, r) : col).multiplyScalar(k); m.tone(c.r, c.g, c.b);
      const quad = (u0: number, u1: number, v0: number, v1: number, off: number) => {
        const s0 = lean * v0 / h, s1 = lean * v1 / h, p = [[u0 + s0, y + v0, z + face * off], [u1 + s0, y + v0, z + face * off], [u1 + s1, y + v1, z + face * off], [u0 + s1, y + v1, z + face * off]];
        if (face < 0) p.reverse(); m.quad(p[0], p[1], p[2], p[3], [0, 0, face]);
      };
      quad(a, b, 0, h, 0);
      if (i === n - 1 || lean) m.quad([b, y, Math.max(z, inner)], [b, y, Math.min(z, inner)], [b + lean, y + h, Math.min(z, inner)], [b + lean, y + h, Math.max(z, inner)], [1, 0, 0]);
      if (i === 0) m.quad([a, y, Math.min(z, inner)], [a, y, Math.max(z, inner)], [a, y + h, Math.max(z, inner)], [a, y + h, Math.min(z, inner)], [-1, 0, 0]);
      m.color(0xd9d0ba).quad([a + lean, y + h, Math.max(z, inner)], [b + lean, y + h, Math.max(z, inner)], [b + lean, y + h, Math.min(z, inner)], [a + lean, y + h, Math.min(z, inner)], [0, 1, 0]);
      if (tag && w > .016) { m.color(0xe9e6dc); quad(a + w * .12, b - w * .12, .022, .05, .0007); }
      if (w > .02) { m.color(band); quad(a + w * .24, b - w * .24, h * .5, h * (.72 + .1 * (set ? 1 : r())), .0007); }
      x += w + lean; seen++;
    }
    if (r() < .22) x += .04 + r() * .16;
  }
  return seen;
}

/** 盆栽：花盆、土和向外垂开的长叶 */
export function plant(m: ColoredMesher, x: number, z: number, h: number, r: Rng) {
  m.color(0xd9d6cd).rod([x, 0, z], [x, .36, z], .135, 18, .18); m.color(0xc7c3b8).rod([x, .33, z], [x, .37, z], .188, 18); m.color(0x4a3a2c).disc(x, z, .172, .352, 1, 16);
  const n = 15;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r() * .3, len = h * (.62 + r() * .42), out = .14 + .34 * (i / n) + r() * .08, w = .035 + r() * .022, c = Math.cos(a), s = Math.sin(a);
    m.color(pick([0x3f6b3a, 0x4d7a41, 0x35592f, 0x5b8447], r));
    sheet(m, 2, 7, (u, v) => { const q = u * 2 - 1, k = w * Math.sin(Math.PI * Math.min(1, .1 + v * .9)) ** .7, d = .03 + out * v ** 1.7 * h, y = .35 + len * (v - .42 * v ** 3.2 * out * 1.9); return [x + c * d - s * q * k, y + Math.abs(q) * k * .4, z + s * d + c * q * k]; }, .002);
  }
}

/** 份数盆里的菜：起伏的一堆，逐块换色 */
export function heap(m: ColoredMesher, x: number, z: number, sx: number, sz: number, y: number, h: number, cols: number[], r: Rng, nx = 10, nz = 7) {
  const H: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const e = Math.min(1, 3.2 * Math.min(i / nx, 1 - i / nx, j / nz, 1 - j / nz)); H.push(y + h * (e ** .6 * (.62 + r() * .5))); }
  const at = (i: number, j: number): P3 => [x + (i / nx - .5) * sx, H[j * (nx + 1) + i], z + (j / nz - .5) * sz];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const p = [at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j)];
    a.set(...p[1]).sub(b.set(...p[3])); const t = new THREE.Vector3(...p[2]).sub(b.set(...p[0])); a.cross(t).normalize();
    m.color(pick(cols, r)).quad(p[0], p[1], p[2], p[3], [a.x, a.y, a.z]);
  }
}
/** 餐盘格子里的一小份：圆鼓鼓的一团 */
export function mound(m: ColoredMesher, x: number, z: number, y: number, rad: number, h: number, cols: number[], r: Rng, rough = .16, seg = 12, n = 4) {
  const rows: P3[][] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let j = 0; j <= n; j++) { const t = j / n; rows.push(Array.from({ length: seg }, (_, i) => { const q = (i + j * .5) / seg * Math.PI * 2, k = rad * Math.cos(t * Math.PI / 2 * .96) * (1 + (r() - .5) * rough); return [x + Math.cos(q) * k, y + h * Math.sin(t * Math.PI / 2) * (1 + (r() - .5) * rough), z + Math.sin(q) * k] as P3; })); }
  for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) {
    const k = (i + 1) % seg, p = [rows[j][k], rows[j][i], rows[j + 1][i], rows[j + 1][k]];
    a.set(...p[2]).sub(c.set(...p[0])); b.set(...p[3]).sub(c.set(...p[1])); a.cross(b).normalize();
    // 面法线与整团的圆弧法线各取一半，块面柔和但仍看得出是一块块的
    m.color(pick(cols, r)); const o = m.count;
    for (const q of p) { b.set(q[0] - x, q[1] - y + h * .25, q[2] - z).normalize().lerp(a, .42).normalize(); m.v(q[0], q[1], q[2], b.x, b.y, b.z, 0, 0); }
    m.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
}

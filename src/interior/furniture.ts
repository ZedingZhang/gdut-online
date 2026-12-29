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

/** 饭堂的连体椅：橡木弯板坐面、短靠背，白色圆钢管从坐面下弯上去托住靠背。坐面离地 0.46 米，人朝 +z */
export function bentChair() {
  const shell = new ColoredMesher(), frame = new ColoredMesher(), oak = 0xe2ba7c, white = 0xe3e9eb;
  // [z, y, 半宽]：前沿往下卷，后沿略翘
  const side = [[.222, .398, .192], [.212, .44, .197], [.16, .461, .2], [.02, .459, .2], [-.12, .457, .2], [-.18, .468, .196]];
  shell.color(oak); sheet(shell, 6, 14, (u, v) => { const [z, y, w] = along(side, v), q = u * 2 - 1; return [-q * w, y + .004 * q * q, z]; }, .014);
  sheet(shell, 8, 5, (u, v) => { const q = u * 2 - 1, t = v * 2 - 1; return [-q * .178 * (1 - .05 * t ** 4), .725 + t * .082, -.212 - .022 * (1 - q * q) - t * .012]; }, .013);
  frame.color(white);
  for (const s of [-1, 1]) {
    const pts: P3[] = [[s * .196, .73, -.232], [s * .196, .56, -.226], [s * .19, .475, -.205], [s * .178, .436, -.15], [s * .176, .434, .1]];
    for (let i = 1; i < pts.length; i++) frame.rod(pts[i - 1], pts[i], .0155, 9);
    frame.rod([s * .176, .434, .1], [s * .186, .39, .15], .0155, 9); frame.rod([s * .186, .39, .15], [s * .192, .03, .165], .0155, 9);
    frame.color(0x3a4044).rod([s * .192, 0, .165], [s * .192, .03, .165], .019, 9); frame.color(white);
  }
  frame.rod([-.196, .715, -.245], [.196, .715, -.245], .0165, 9); frame.rod([-.176, .434, -.06], [.176, .434, -.06], .012, 7);
  return { shell: shell.build(), frame: frame.build() };
}

/** 阅览室的深红木椅：条板坐面、三道横条靠背 */
export function woodChair() {
  const m = new ColoredMesher(), body = 0x74402f, dark = 0x582e22;
  m.color(body); for (let i = 0; i < 7; i++) { const c = (i - 3) * .06; sheet(m, 1, 4, (u, v) => { const z = .2 - v * .385; return [c - (u - .5) * .047, .452 - .006 * Math.sin(Math.PI * v), z]; }, .016); }
  for (const s of [-1, 1]) {
    m.color(body).rod([s * .19, 0, .18], [s * .186, .444, .168], .018, 8, .021);
    m.rod([s * .19, 0, -.22], [s * .186, .45, -.185], .018, 8, .021); m.rod([s * .186, .45, -.185], [s * .18, .88, -.25], .021, 8, .017);
    m.color(dark).box(s * .186, -.005, .39, .441, .024, .35); m.box(s * .188, -.02, .16, .19, .018, .37);
  }
  m.color(dark).box(0, .172, .39, .441, .35, .024); m.box(0, -.184, .39, .441, .35, .024); m.box(0, -.02, .165, .185, .37, .018);
  m.color(body);
  for (const [y, h, z] of [[.835, .078, -.246], [.72, .036, -.229], [.63, .036, -.215], [.54, .036, -.202]]) sheet(m, 8, 1, (u, v) => { const q = u * 2 - 1; return [-q * .182, y + (v - .5) * h, z - .026 * (1 - q * q) - (v - .5) * h * .15]; }, .017);
  return m.build();
}

const SPINES = [0xe6e2d6, 0xc9d5dc, 0x3f78a8, 0x2a5a8c, 0x86aec6, 0xa8382f, 0xd2a13c, 0x4c8564, 0xd6cfba, 0x7d3a4c, 0x35455a, 0xcf7238, 0xefece4, 0x5a6b9a];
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

// 图书馆：深色立方体架在白色柱列和二层平台上，外墙随机挑出带橙/黄/白侧板的盒子窗。
import * as THREE from 'three';
import type { Campus } from './campus';
import { Mesher, outward } from './geo';
import { makeRng } from '../util/math';
import * as T from '../engine/textures';

export function buildLibrary(c: Campus, facade: THREE.Material): THREE.Group {
  const g = new THREE.Group(), b = c.building('图书馆'), [low, mid, cube] = b.slabs, r = makeRng(1958);
  const f = new Mesher().attr('aB', 4), white = new Mesher(), dark = new Mesher(), cols: Record<string, Mesher> = { o: new Mesher(), y: new Mesher(), w: new Mesher() };
  const face = (m: Mesher, style: number, y0: number, y1: number, e: ReturnType<typeof outward>[0]) => { m.quad([e.ax, y0, e.az], [e.bx, y0, e.bz], [e.bx, y1, e.bz], [e.ax, y1, e.az], [e.nx, 0, e.nz], [0, y0, e.L, y1]); for (let i = 0; i < 4; i++) m.ex('aB', style, 4.2, e.L, 19.5); };
  for (const p of low.polys) p.forEach((q, i) => outward(q, i > 0).forEach((e) => face(f, 8, low.y0, low.y1, e)));
  for (const p of mid.polys) p.forEach((q, i) => outward(q, i > 0).forEach((e) => face(f, 9, mid.y0, mid.y1, e)));
  for (const p of cube.polys) {
    white.flat(p, cube.y0, 4, false); dark.flat(p, cube.y1, 4);
    p.forEach((q, i) => { for (const e of outward(q, i > 0)) {
      face(f, 2, cube.y0, cube.y1 + 1.1, e);
      if (e.L < 6) continue;
      // 柱列
      const n = Math.round(e.L / 7.6), rot = Math.atan2(e.nx, e.nz), ux = (e.bx - e.ax) / e.L, uz = (e.bz - e.az) / e.L;
      for (let k = 0; k <= n; k++) { const t = (k / n) * (e.L - 2) + 1, x = e.ax + ux * t - e.nx * 1.1, z = e.az + uz * t - e.nz * 1.1; white.box(x, z, 0, cube.y0, 1.0, 1.3, rot, 3); white.box(x, z, cube.y0 - 0.48, cube.y0, 1.5, 1.8, rot, 3, true); dark.box(x, z, 0, 0.32, 1.14, 1.44, rot, 3); c.collider.addCircle(x, z, 0.7, cube.y0); }
      // 盒子窗：在 9 列 × 5 层的格子里随机挑，互不重叠
      const cw = e.L / 9;
      for (let row = 0; row < 5; row++) for (let col = 0; col < 9; col++) {
        if (r() > 0.3) continue;
        const span = r() < 0.4 && col < 8 ? 1.75 : 0.9, w = cw * span, u = (col + 0.5 * Math.max(1, span)) * cw, y = cube.y0 + 0.7 + row * 4.2, h = 2.7, d = 1.1 + r() * 1.2;
        if (u + w / 2 > e.L - 0.8) continue;
        const cx = e.ax + ux * u + e.nx * (d / 2), cz = e.az + uz * u + e.nz * (d / 2), key = r() < 0.42 ? 'o' : r() < 0.55 ? 'y' : 'w', m = cols[key];
        m.box(cx, cz, y, y + 0.22, w, d, rot, 2, true); m.box(cx, cz, y + h, y + h + 0.22, w, d, rot, 2, true);
        for (const s of [-1, 1]) m.box(cx + ux * s * (w / 2 - 0.1), cz + uz * s * (w / 2 - 0.1), y + 0.2, y + h, 0.2, d, rot, 2);
        // 彩色挑窗共用主楼材质。玻璃只用一个面，外框、气窗和窗台使用独立的实体截面。
        const width = w - 0.4, px = cx + e.nx * (d / 2 - 0.28), pz = cz + e.nz * (d / 2 - 0.28);
        const point = (t: number, v: number) => [px + ux * t, y + v, pz + uz * t];
        const a = width / 2;
        f.quad(point(-a, 0.22), point(a, 0.22), point(a, h), point(-a, h), [e.nx, 0, e.nz], [0, 0, width, h - 0.22]);
        for (let i = 0; i < 4; i++) f.ex('aB', 10, h - 0.22, width, row * 13 + col + 0.5);
        const panels = Math.max(1, Math.round(width / 1.48));
        for (let j = 0; j <= panels; j++) {
          const offset = (j / panels - 0.5) * (width - 0.07);
          dark.box(px + ux * offset + e.nx * 0.04, pz + uz * offset + e.nz * 0.04, y + 0.21, y + h, 0.078, 0.13, rot, 2);
        }
        for (const v of [0.22, h - 0.61, h - 0.08]) dark.box(px + e.nx * 0.05, pz + e.nz * 0.05, y + v, y + v + 0.08, width, 0.14, rot, 2, true);
        white.box(px + e.nx * 0.16, pz + e.nz * 0.16, y + 0.22, y + 0.26, width, 0.35, rot, 2, true);
        if (span > 1) col++;
      }
    } });
  }
  // 屋顶的白、橙色小屋与花架
  const [x0, z0, x1, z1] = b.box;
  for (let i = 0; i < 9; i++) { const x = x0 + 8 + (x1 - x0 - 16) * r(), z = z0 + 8 + (z1 - z0 - 16) * r(); (r() < 0.4 ? cols.o : cols.w).box(x, z, cube.y1, cube.y1 + 2.4 + r() * 1.4, 5 + r() * 6, 4 + r() * 5, 0, 3); }
  for (const [x, z, s] of [[x0 + 5, (z0 + z1) / 2, 1], [x1 - 5, (z0 + z1) / 2, 1]] as const) for (let k = -7; k <= 7; k++) { white.box(x, z + k * 3.6, cube.y1 + 3.2, cube.y1 + 3.5, 7 * s, 0.25, 0, 3, true); if (k % 2) for (const q of [-3.2, 3.2]) white.box(x + q, z + k * 3.6, cube.y1, cube.y1 + 3.2, 0.25, 0.25, 0, 3); }
  const con = T.concreteTex(), M = (col: number, rough = 0.8) => new THREE.MeshStandardMaterial({ map: con.map, color: col, roughness: rough });
  const put = (m: Mesher, mat: THREE.Material) => { if (!m.count) return; const me = new THREE.Mesh(m.build(), mat); me.castShadow = me.receiveShadow = true; g.add(me); };
  put(f, facade); put(white, M(0xfaf7f0)); put(dark, M(0x3c4350)); put(cols.o, M(0xf07a34)); put(cols.y, M(0xf2c23e)); put(cols.w, M(0xffffff));
  return g;
}

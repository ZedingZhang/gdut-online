// 二、三层连廊平台、立柱、栏杆和台阶。
import * as THREE from 'three';
import type { Campus } from './campus';
import { Mesher } from './geo';
import * as T from '../engine/textures';

export function buildDecks(c: Campus): THREE.Group {
  const g = new THREE.Group(), top = new Mesher(), side = new Mesher(), under = new Mesher(), bars = new Mesher(), hand = new Mesher();
  for (const d of c.decks) {
    for (const p of d.polys) { top.flat(p, d.y + 0.02, 3); under.flat(p, d.y - 0.45, 4, false); p.forEach((r, i) => side.wall(r, d.y - 0.45, d.y + 0.02, i > 0, 3)); }
    for (const r of d.rails) {
      let u = 0;
      for (let i = 2; i < r.length; i += 2) {
        const ax = r[i - 2], az = r[i - 1], bx = r[i], bz = r[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue; const nx = -(bz - az) / L, nz = (bx - ax) / L;
        bars.quad([ax, d.y, az], [bx, d.y, bz], [bx, d.y + 1.02, bz], [ax, d.y + 1.02, az], [nx, 0, nz], [u, 0, u + L, 1]); u += L;
        hand.box((ax + bx) / 2, (az + bz) / 2, d.y + 1.0, d.y + 1.07, L + 0.05, 0.09, Math.atan2(nx, nz), 1, true);
      }
    }
  }
  const step = new Mesher();
  for (const s of c.stairs) {
    const p = s.pts; let base = Math.min(...s.y); base = base < 0.1 ? 0 : base;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
      const ya = s.y[i / 2 - 1], yb = s.y[i / 2], ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux, h = s.w / 2, n = Math.max(1, Math.round(Math.abs(yb - ya) / 0.165)), up = yb >= ya ? 1 : -1;
      const P = (t: number, w: number, y: number) => [ax + ux * t + nx * w, y, az + uz * t + nz * w];
      for (let k = 0; k < n; k++) {
        const t0 = (L * k) / n, t1 = (L * (k + 1)) / n, y0 = ya + ((yb - ya) * k) / n, y1 = ya + ((yb - ya) * (k + 1)) / n, y = Math.max(y0, y1);
        // 踏面朝上；从上方看 +n 侧在行进方向右手边
        step.quad(P(t0, h, y), P(t1, h, y), P(t1, -h, y), P(t0, -h, y), [0, 1, 0], [t0 / 2, 0, t1 / 2, s.w / 2]);
        if (Math.abs(y1 - y0) > 0.01) { const t = up > 0 ? t0 : t1, lo = Math.min(y0, y1); if (up > 0) step.quad(P(t, -h, lo), P(t, h, lo), P(t, h, y), P(t, -h, y), [-ux, 0, -uz], [0, 0, s.w / 2, 0.08]); else step.quad(P(t, h, lo), P(t, -h, lo), P(t, -h, y), P(t, h, y), [ux, 0, uz], [0, 0, s.w / 2, 0.08]); }
      }
      const thick = s.lib ? 99 : 0.5, lo = (y: number) => Math.max(base, y - thick);
      for (const e of [-1, 1]) { // 侧墙（图书馆是实心台阶）
        const q = e > 0 ? [[0, ya], [L, yb]] : [[L, yb], [0, ya]];
        side.quad(P(q[0][0], e * h, lo(q[0][1])), P(q[1][0], e * h, lo(q[1][1])), P(q[1][0], e * h, q[1][1] + 0.16), P(q[0][0], e * h, q[0][1] + 0.16), [nx * e, 0, nz * e], [0, 0, L / 3, 0.3]);
        bars.quad(P(0, e * (h - 0.05), ya + 0.1), P(L, e * (h - 0.05), yb + 0.1), P(L, e * (h - 0.05), yb + 1.1), P(0, e * (h - 0.05), ya + 1.1), [nx, 0, nz], [0, 0, L, 1]);
      }
      if (!s.lib) under.quad(P(0, -h, ya - 0.5), P(L, -h, yb - 0.5), P(L, h, yb - 0.5), P(0, h, ya - 0.5), [0, -1, 0], [0, 0, L / 4, 1]);
    }
  }
  const dk = T.deckTex(), con = T.concreteTex();
  const mats: [Mesher, THREE.Material, boolean][] = [
    [top, new THREE.MeshStandardMaterial({ map: dk.map, normalMap: dk.normalMap, roughness: 0.88 }), true],
    [side, new THREE.MeshStandardMaterial({ map: con.map, color: 0xe2ddd2, roughness: 0.88, side: THREE.DoubleSide }), true],
    [under, new THREE.MeshStandardMaterial({ map: con.map, color: 0xcfcabf, roughness: 0.95, side: THREE.DoubleSide }), false],
    [step, new THREE.MeshStandardMaterial({ map: con.map, normalMap: con.normalMap, color: 0xdcd6ca, roughness: 0.9 }), true],
    [bars, new THREE.MeshStandardMaterial({ map: T.railTex(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.4 }), true],
    [hand, new THREE.MeshStandardMaterial({ color: 0xa8abac, roughness: 0.35, metalness: 0.7 }), false],
  ];
  for (const [m, mt, sh] of mats) { if (!m.count) continue; const me = new THREE.Mesh(m.build(), mt); me.castShadow = sh; me.receiveShadow = true; g.add(me); }
  const cg = new THREE.BoxGeometry(0.42, 1, 0.42).translate(0, 0.5, 0), im = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ map: con.map, color: 0xe8e3d8, roughness: 0.85 }), c.columns.length), M = new THREE.Matrix4();
  c.columns.forEach(([x, z, y], i) => im.setMatrixAt(i, M.makeScale(1, y - 0.45 - (y > 5 ? 0 : 0), 1).setPosition(x, 0, z))); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im);
  return g;
}

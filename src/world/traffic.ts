// 环岛车流：小车与公交沿真实的单行主干道行驶，前方有人或前车时减速。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Campus } from './campus';
import { damp, hash2 } from '../util/math';

const tint = (g: THREE.BufferGeometry, col: number) => { const c = new THREE.Color(col), q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
function carGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape(); s.moveTo(-2.2, 0.35); s.lineTo(2.2, 0.35); s.quadraticCurveTo(2.3, 0.7, 2.1, 0.78); s.lineTo(1.15, 0.92); s.lineTo(0.45, 1.42); s.lineTo(-1.05, 1.45); s.lineTo(-1.75, 0.98); s.lineTo(-2.2, 0.92); s.closePath();
  const ex = (sh: THREE.Shape, w: number) => new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -w / 2).rotateY(-Math.PI / 2);
  const w = new THREE.Shape(); w.moveTo(0.98, 0.96); w.lineTo(0.42, 1.36); w.lineTo(-1.0, 1.39); w.lineTo(-1.55, 1.0); w.closePath();
  const parts = [tint(ex(s, 1.68), 0xffffff), tint(ex(w, 1.72), 0x14181c), tint(new THREE.BoxGeometry(1.5, 0.42, 0.05).rotateX(-0.95).translate(0, 1.18, 0.86), 0x14181c), tint(new THREE.BoxGeometry(1.45, 0.5, 0.05).rotateX(0.98).translate(0, 1.22, -1.46), 0x14181c)];
  for (const [x, z] of [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]]) { parts.push(tint(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14).rotateZ(Math.PI / 2).translate(x, 0.33, z), 0x17181a), tint(new THREE.CylinderGeometry(0.19, 0.19, 0.24, 10).rotateZ(Math.PI / 2).translate(x, 0.33, z), 0x9a9da0)); }
  return mergeGeometries(parts)!;
}
function busGeo(): THREE.BufferGeometry {
  const p = [tint(new THREE.BoxGeometry(2.45, 2.55, 10.6).translate(0, 1.75, 0), 0xffffff), tint(new THREE.BoxGeometry(2.5, 0.95, 9.2).translate(0, 2.05, -0.3), 0x182026), tint(new THREE.BoxGeometry(2.2, 1.3, 0.08).translate(0, 1.95, 5.3), 0x182026), tint(new THREE.BoxGeometry(2.0, 0.7, 0.08).translate(0, 2.1, -5.3), 0x182026), tint(new THREE.BoxGeometry(2.0, 0.16, 6).translate(0, 3.1, -0.5), 0xd8d8d8)];
  for (const [x, z] of [[-1.12, 3.4], [1.12, 3.4], [-1.12, -3], [1.12, -3]]) p.push(tint(new THREE.CylinderGeometry(0.48, 0.48, 0.28, 16).rotateZ(Math.PI / 2).translate(x, 0.48, z), 0x17181a)); return mergeGeometries(p)!;
}
interface Car { lane: number; s: number; v: number; vmax: number; bus: boolean; i: number; x: number; z: number; a: number; len: number }
export class Traffic {
  group = new THREE.Group(); cars: Car[] = []; private cum: Float32Array[]; private body: THREE.InstancedMesh; private bus: THREE.InstancedMesh; private lamp: THREE.InstancedMesh; private lampM: THREE.MeshBasicMaterial;
  constructor(private c: Campus) {
    this.cum = c.lanes.map((l) => { const o = new Float32Array(l.length / 2); for (let i = 1; i < o.length; i++) o[i] = o[i - 1] + Math.hypot(l[i * 2] - l[i * 2 - 2], l[i * 2 + 1] - l[i * 2 - 1]); return o; });
    let nc = 0, nb = 0; c.lanes.forEach((_, l) => { const L = this.cum[l][this.cum[l].length - 1], n = Math.round(L / 95); for (let i = 0; i < n; i++) { const bus = hash2(l, i) < 0.16; this.cars.push({ lane: l, s: (L * (i + hash2(i, l) * 0.6)) / n, v: 10, vmax: bus ? 8.5 : 10 + hash2(i, 5) * 4.5, bus, i: bus ? nb++ : nc++, x: 0, z: 0, a: 0, len: bus ? 6 : 2.4 }); } });
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35 }), pal = [0xf2f2f2, 0xe8e8ea, 0x23262a, 0x8c9298, 0x9c1f28, 0x2b4f86, 0xd8dadb, 0x47a28a, 0x3a3d42];
    this.body = new THREE.InstancedMesh(carGeo(), m, Math.max(1, nc)); this.bus = new THREE.InstancedMesh(busGeo(), m, Math.max(1, nb)); for (let i = 0; i < nc; i++) this.body.setColorAt(i, new THREE.Color(pal[(hash2(i, 77) * pal.length) | 0])); for (let i = 0; i < nb; i++) this.bus.setColorAt(i, new THREE.Color([0x57a86b, 0x4f9ad0, 0xe07a4a][i % 3]));
    this.lampM = new THREE.MeshBasicMaterial({ color: 0xffffff }); const lg = mergeGeometries([[-0.62, 1], [0.62, 1], [-0.62, -1], [0.62, -1]].map(([x, z]) => { const g = new THREE.BoxGeometry(0.34, 0.13, 0.06).translate(x, 0.72, z * 2.24), q = tint(g, z > 0 ? 0xfff0d0 : 0xff2418); return q; }))!; this.lampM.vertexColors = true; this.lamp = new THREE.InstancedMesh(lg, this.lampM, this.cars.length);
    for (const i of [this.body, this.bus, this.lamp]) { i.frustumCulled = false; i.castShadow = i !== this.lamp; i.receiveShadow = true; this.group.add(i); }
  }
  private at(l: number, s: number): [number, number, number] { const p = this.c.lanes[l], cu = this.cum[l]; let a = 0, b = cu.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (cu[m] <= s) a = m; else b = m; } const t = (s - cu[a]) / (cu[b] - cu[a] || 1); return [p[a * 2] + (p[b * 2] - p[a * 2]) * t, p[a * 2 + 1] + (p[b * 2 + 1] - p[a * 2 + 1]) * t, 0]; }
  /** 返回是否有车对玩家鸣笛（距离很近且被迫停车） */
  update(dt: number, px: number, py: number, pz: number, night: number): boolean {
    const m = new THREE.Matrix4(); let honk = false; this.lampM.color.setScalar(0.5 + night * 3.5);
    for (const k of this.cars) {
      const L = this.cum[k.lane][this.cum[k.lane].length - 1], f = this.at(k.lane, Math.min(L, k.s + k.len)), b = this.at(k.lane, Math.max(0, k.s - k.len)); k.x = (f[0] + b[0]) / 2; k.z = (f[1] + b[1]) / 2; k.a = Math.atan2(f[0] - b[0], f[1] - b[1]);
      const off = k.bus ? 1.9 : (k.i % 2 ? 1.9 : -1.7), ox = -Math.cos(k.a) * off, oz = Math.sin(k.a) * off, X = k.x + ox, Z = k.z + oz; let want = k.vmax;
      if (py < 1.5) { const dx = px - X, dz = pz - Z, fw = dx * Math.sin(k.a) + dz * Math.cos(k.a), sd = Math.abs(dx * Math.cos(k.a) - dz * Math.sin(k.a)); if (fw > 0 && fw < 17 && sd < 2.1) { want = Math.max(0, (fw - k.len - 2.2) * 0.9); if (fw < k.len + 4.5 && k.v > 1.5) honk = true; } }
      for (const o of this.cars) if (o !== k && o.lane === k.lane && o.bus === k.bus && (o.i + k.i) % 2 === 0) { const g = (o.s - k.s + L) % L; if (g < 17 + k.len) want = Math.min(want, Math.max(0, (g - k.len - o.len - 2.5) * 0.8)); }
      k.v = damp(k.v, want, want < k.v ? 3.5 : 0.7, dt); k.s += k.v * dt; if (k.s > L - 3) k.s = 3;
      m.makeRotationY(k.a).setPosition(X, 0, Z); (k.bus ? this.bus : this.body).setMatrixAt(k.i, m); if (k.bus) m.makeRotationY(k.a).multiply(new THREE.Matrix4().makeScale(1.35, 1.2, 2.38)).setPosition(X, 0, Z); this.lamp.setMatrixAt(this.cars.indexOf(k), m); k.x = X; k.z = Z;
    }
    this.body.instanceMatrix.needsUpdate = this.bus.instanceMatrix.needsUpdate = this.lamp.instanceMatrix.needsUpdate = true; return honk;
  }
  collide(p: { x: number; z: number }, y: number, r: number) { if (y > 2.5) return; for (const k of this.cars) { const dx = p.x - k.x, dz = p.z - k.z; if (dx * dx + dz * dz > 80) continue; const c = Math.cos(k.a), s = Math.sin(k.a); let lx = dx * c - dz * s, lz = dx * s + dz * c; const hx = (k.bus ? 1.3 : 0.95) + r, hz = (k.bus ? 5.4 : 2.3) + r; if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue; if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = Math.sign(lx || 1) * hx; else lz = Math.sign(lz || 1) * hz; p.x = k.x + lx * c + lz * s; p.z = k.z - lx * s + lz * c; } }
}

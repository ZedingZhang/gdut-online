// 环岛车流：零星几辆小车沿真实的单行主干道行驶，前方有人时减速。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Campus } from './campus';
import { grade, onBridge, upper } from './crossing';
import { damp, hash2 } from '../util/math';
import { models, type ModelLibrary } from '../engine/models';
import { frontAngle, Vehicles } from './vehicles';

const tint = (g: THREE.BufferGeometry, col: number) => { const c = new THREE.Color(col), q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
function carGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape(); s.moveTo(-2.2, 0.35); s.lineTo(2.2, 0.35); s.quadraticCurveTo(2.3, 0.7, 2.1, 0.78); s.lineTo(1.15, 0.92); s.lineTo(0.45, 1.42); s.lineTo(-1.05, 1.45); s.lineTo(-1.75, 0.98); s.lineTo(-2.2, 0.92); s.closePath();
  const ex = (sh: THREE.Shape, w: number) => new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -w / 2).rotateY(-Math.PI / 2);
  const w = new THREE.Shape(); w.moveTo(0.98, 0.96); w.lineTo(0.42, 1.36); w.lineTo(-1.0, 1.39); w.lineTo(-1.55, 1.0); w.closePath();
  const parts = [tint(ex(s, 1.68), 0xffffff), tint(ex(w, 1.72), 0x14181c), tint(new THREE.BoxGeometry(1.5, 0.42, 0.05).rotateX(-0.95).translate(0, 1.18, 0.86), 0x14181c), tint(new THREE.BoxGeometry(1.45, 0.5, 0.05).rotateX(0.98).translate(0, 1.22, -1.46), 0x14181c)];
  for (const [x, z] of [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]]) { parts.push(tint(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14).rotateZ(Math.PI / 2).translate(x, 0.33, z), 0x17181a), tint(new THREE.CylinderGeometry(0.19, 0.19, 0.24, 10).rotateZ(Math.PI / 2).translate(x, 0.33, z), 0x9a9da0)); }
  return mergeGeometries(parts)!;
}
interface Car { lane: number; s: number; v: number; vmax: number; i: number; x: number; y: number; z: number; a: number; steer: number; len: number; leader?: Car }
export class Traffic {
  group = new THREE.Group(); cars: Car[] = []; private cum: Float32Array[]; private body: THREE.InstancedMesh; private lamp: THREE.InstancedMesh; private lampM: THREE.MeshBasicMaterial;
  private pitch = new THREE.Matrix4();
  private transform = new THREE.Matrix4();
  private front = new THREE.Vector2();
  private rear = new THREE.Vector2();
  private nearby: Car[] = [];
  private colors: THREE.Color[];
  private detail?: Vehicles;
  constructor(private c: Pick<Campus,'lanes'>, assets: ModelLibrary | undefined = models) {
    this.cum = c.lanes.map((l) => { const o = new Float32Array(l.length / 2); for (let i = 1; i < o.length; i++) o[i] = o[i - 1] + Math.hypot(l[i * 2] - l[i * 2 - 2], l[i * 2 + 1] - l[i * 2 - 1]); return o; });
    c.lanes.forEach((points, lane) => {
      if (lane === 2) return;
      const cu = this.cum[lane], length = cu[cu.length-1];
      // 经过桥面的两条单行线长约五公里，按里程错开车流。校内不增车。
      const bridge = cu.findIndex((_, i) => onBridge(points[i*2], points[i*2+1]));
      const count = bridge < 0 ? 1 : Math.max(2, 2 * Math.round(length / 400));
      const start = bridge < 0 ? length * hash2(2, lane) * .6 : cu[bridge] + 115;
      const first = this.cars.length;
      for (let j = 0; j < count; j++) {
        const i = this.cars.length, s = (start + length * j / count) % length;
        this.cars.push({ lane, s, v: 10, vmax: 10 + hash2(i, 5)*3, i, x: 0, y: 0, z: 0, a: 0, steer: 0, len: 2.4 });
      }
      // 奇偶分车道，顺序不变，每辆车只需查询本车道的下一辆车。
      if (count > 2) for (let j = 0; j < count; j++) this.cars[first+j].leader = this.cars[first+(j+2)%count];
    });
    if (assets) {
      this.detail = new Vehicles(assets,this.cars.length);
      this.group.add(this.detail.group);
    }
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35 }), pal = [0xf2f2f2, 0xe8e8ea, 0x23262a, 0x8c9298, 0x9c1f28, 0x2b4f86, 0xd8dadb, 0x47a28a, 0x3a3d42];
    this.body = new THREE.InstancedMesh(carGeo(), m, this.cars.length);
    this.colors = this.cars.map(k => new THREE.Color(pal[Math.floor(hash2(k.i, 77)*pal.length)]));
    this.lampM = new THREE.MeshBasicMaterial({ color: 0xffffff }); const lg = mergeGeometries([[-0.62, 1], [0.62, 1], [-0.62, -1], [0.62, -1]].map(([x, z]) => { const g = new THREE.BoxGeometry(0.34, 0.13, 0.06).translate(x, 0.72, z * 2.24), q = tint(g, z > 0 ? 0xfff0d0 : 0xff2418); return q; }))!; this.lampM.vertexColors = true; this.lamp = new THREE.InstancedMesh(lg, this.lampM, this.cars.length);
    for (const i of [this.body, this.lamp]) { i.frustumCulled = false; i.castShadow = i !== this.lamp; i.receiveShadow = true; this.group.add(i); }
  }
  private at(l: number, s: number, out: THREE.Vector2) {
    const p = this.c.lanes[l], cu = this.cum[l];
    let a = 0, b = cu.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (cu[m] <= s) a = m; else b = m;
    }
    const t = (s - cu[a]) / (cu[b] - cu[a] || 1);
    return out.set(p[a*2] + (p[b*2] - p[a*2])*t, p[a*2+1] + (p[b*2+1] - p[a*2+1])*t);
  }
  /** 返回是否有车对玩家鸣笛（距离很近且被迫停车） */
  update(dt: number, px: number, py: number, pz: number, night: number, rain = 0): boolean {
    this.detail?.begin(night,rain);
    const m = this.transform; let honk = false, count = 0; this.lampM.color.setScalar(0.5 + night * 3.5);
    this.nearby.length = 0;
    for (const k of this.cars) {
      const L = this.cum[k.lane][this.cum[k.lane].length - 1];
      const f = this.at(k.lane, Math.min(L,k.s+k.len), this.front);
      const b = this.at(k.lane, Math.max(0,k.s-k.len), this.rear);
      const heading = Math.atan2(f.x-b.x, f.y-b.y);
      k.steer = damp(k.steer,frontAngle(k.a,heading,k.v*dt),7,dt);
      k.a = heading;
      const off = k.i % 2 ? 1.9 : -1.7, ox = -Math.cos(k.a) * off, oz = Math.sin(k.a) * off;
      const X = (f.x+b.x)/2 + ox, Z = (f.y+b.y)/2 + oz;
      let want = k.vmax*(1-.14*rain);
      const over = onBridge(X, Z);
      k.y = over ? grade(upper, X, Z) : 0;
      if (Math.abs(py - k.y) < 1.5) { const dx = px - X, dz = pz - Z, fw = dx * Math.sin(k.a) + dz * Math.cos(k.a), sd = Math.abs(dx * Math.cos(k.a) - dz * Math.sin(k.a)); if (fw > 0 && fw < 17 && sd < 2.1) { want = Math.min(want, Math.max(0, (fw - k.len - 2.2) * 0.9)); if (fw < k.len + 4.5 && k.v > 1.5) honk = true; } }
      const o = k.leader;
      if (o) { const gap = (o.s - k.s + L) % L; want = Math.min(want, Math.max(0, (gap - k.len - o.len - 2.5) * .8)); }
      const braking = k.v>want+.26 || want<.6;
      k.v = damp(k.v, want, want < k.v ? 3.5 : 0.7, dt); k.s += k.v * dt; if (k.s > L - 3) k.s = 3;
      k.x = X; k.z = Z;
      const distance2 = (X-px)**2 + (Z-pz)**2;
      if (distance2 > 300**2) continue;
      if (distance2 < 20**2) this.nearby.push(k);
      m.makeRotationY(k.a);
      if (over) {
        const rise = grade(upper, f.x+ox, f.y+oz) - grade(upper, b.x+ox, b.y+oz);
        m.multiply(this.pitch.makeRotationX(-Math.atan2(rise, 2*k.len)));
      }
      m.setPosition(X, k.y, Z);
      if (this.detail && distance2<86**2) {
        this.detail.add(m,this.colors[k.i],k.s,k.steer,braking);
        continue;
      }
      this.body.setMatrixAt(count, m); this.lamp.setMatrixAt(count, m);
      this.body.setColorAt(count++, this.colors[k.i]);
    }
    this.detail?.finish();
    this.body.count = this.lamp.count = count;
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    this.body.instanceMatrix.needsUpdate = this.lamp.instanceMatrix.needsUpdate = true; return honk;
  }
  collide(p: { x: number; z: number }, y: number, r: number) { for (const k of this.nearby) { if (Math.abs(y - k.y) > 1.5) continue; const dx = p.x - k.x, dz = p.z - k.z; if (dx * dx + dz * dz > 80) continue; const c = Math.cos(k.a), s = Math.sin(k.a); let lx = dx * c - dz * s, lz = dx * s + dz * c; const hx = 0.95 + r, hz = 2.3 + r; if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue; if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = Math.sign(lx || 1) * hx; else lz = Math.sign(lz || 1) * hz; p.x = k.x + lx * c + lz * s; p.z = k.z - lx * s + lz * c; } }
}

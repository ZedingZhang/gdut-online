// 校园猫：蹲坐姿态，头跟随玩家，尾巴慢慢摆。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, wrapPi } from '../util/math';

const paint = (g: THREE.BufferGeometry, hex: number, shade?: (x: number, y: number, z: number) => number | null) => {
  const c = new THREE.Color(hex), d = new THREE.Color(), p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const s = shade?.(p.getX(i), p.getY(i), p.getZ(i)); if (s != null) d.set(s); else d.copy(c); a.set([d.r, d.g, d.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g;
};
const ball = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0) => new THREE.SphereGeometry(1, 14, 10).scale(sx, sy, sz).rotateX(rx).translate(x, y, z);

export class Cat {
  group = new THREE.Group(); private head = new THREE.Group(); private tail: THREE.Object3D[] = []; private t = Math.random() * 9; happy = 0;
  constructor(main: number, belly: number, stripes = false) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), st = (x: number, y: number, z: number) => (z > 0.05 && y < 0.2 && Math.abs(x) < 0.05 ? belly : stripes && Math.sin(y * 90 + Math.abs(x) * 30) > 0.45 ? new THREE.Color(main).multiplyScalar(0.55).getHex() : null);
    const body = mergeGeometries([paint(ball(0, 0.12, -0.05, 0.1, 0.12, 0.13), main, st), paint(ball(0, 0.2, 0.02, 0.075, 0.13, 0.08, 0.35), main, st), paint(ball(-0.07, 0.07, -0.02, 0.045, 0.07, 0.09), main, st), paint(ball(0.07, 0.07, -0.02, 0.045, 0.07, 0.09), main, st), paint(new THREE.CapsuleGeometry(0.02, 0.15, 4, 8).translate(-0.035, 0.1, 0.095), main), paint(new THREE.CapsuleGeometry(0.02, 0.15, 4, 8).translate(0.035, 0.1, 0.095), main), paint(ball(-0.035, 0.016, 0.115, 0.024, 0.016, 0.034), belly), paint(ball(0.035, 0.016, 0.115, 0.024, 0.016, 0.034), belly)])!;
    const hd = [paint(ball(0, 0, 0, 0.072, 0.062, 0.064), main, (x, y, z) => (z > 0.03 && y < -0.005 && Math.abs(x) < 0.04 ? belly : stripes && y > 0.02 && Math.sin(x * 160) > 0.3 ? new THREE.Color(main).multiplyScalar(0.55).getHex() : null)), paint(ball(0, -0.018, 0.055, 0.028, 0.02, 0.02), belly), paint(ball(0, -0.008, 0.074, 0.007, 0.005, 0.005), 0xd98a86)];
    for (const s of [-1, 1]) { hd.push(paint(new THREE.ConeGeometry(0.026, 0.05, 4).rotateY(Math.PI / 4).translate(s * 0.042, 0.066, -0.004), main), paint(ball(s * 0.029, 0.012, 0.055, 0.0125, 0.0145, 0.008), 0xd9c34a), paint(ball(s * 0.029, 0.012, 0.0615, 0.0045, 0.011, 0.004), 0x14100c)); for (const a of [-0.12, 0.12]) hd.push(paint(new THREE.BoxGeometry(0.06, 0.0012, 0.0012).rotateZ(a * s).translate(s * 0.052, -0.017 + a * 0.05, 0.06), 0xf5f5f0)); }
    const b = new THREE.Mesh(body, mat), h = new THREE.Mesh(mergeGeometries(hd)!, mat); b.castShadow = h.castShadow = true; this.head.add(h); this.head.position.set(0, 0.35, 0.065); this.group.add(b, this.head);
    let par: THREE.Object3D = this.group; for (let i = 0; i < 6; i++) { const s = new THREE.Group(); s.position.set(0, i ? 0 : 0.04, i ? -0.05 : -0.15); const m = new THREE.Mesh(paint(new THREE.CapsuleGeometry(0.018 - i * 0.0012, 0.05, 3, 7).rotateX(Math.PI / 2).translate(0, 0, -0.025), i === 5 ? belly : main), mat); m.castShadow = true; s.add(m); par.add(s); par = s; this.tail.push(s); }
    this.group.scale.setScalar(1.15);
  }
  update(dt: number, px: number, pz: number) {
    this.t += dt; this.happy = Math.max(0, this.happy - dt); const g = this.group, d = Math.hypot(px - g.position.x, pz - g.position.z), a = d < 9 ? clamp(wrapPi(Math.atan2(px - g.position.x, pz - g.position.z) - g.rotation.y), -1.1, 1.1) : Math.sin(this.t * 0.3) * 0.5;
    this.head.rotation.y = damp(this.head.rotation.y, a, 4, dt); this.head.rotation.x = damp(this.head.rotation.x, this.happy > 0 ? 0.25 : d < 3 ? -0.35 : 0, 4, dt); this.head.rotation.z = this.happy > 0 ? Math.sin(this.t * 6) * 0.14 : 0;
    this.tail.forEach((s, i) => { s.rotation.y = i ? 0.32 + Math.sin(this.t * 1.6 - i * 0.6) * 0.2 : 0.4; s.rotation.x = i === 5 ? 0.2 + Math.sin(this.t * 2.2) * 0.2 : 0; });
  }
}

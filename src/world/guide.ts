// 地面上的导航箭头与目标光标。
import * as THREE from 'three';
import type { Campus } from './campus';

export class Guide {
  group = new THREE.Group(); private im: THREE.InstancedMesh; private beam: THREE.Mesh; private ring: THREE.Mesh; private N = 26;
  constructor(private c: Campus) {
    const s = new THREE.Shape(); s.moveTo(0, 0.34); s.lineTo(0.34, -0.06); s.lineTo(0.34, -0.3); s.lineTo(0, 0.1); s.lineTo(-0.34, -0.3); s.lineTo(-0.34, -0.06); s.closePath(); const g = new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
    this.im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xe23a4c, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), this.N); this.im.frustumCulled = false; this.im.renderOrder = 5;
    const col = new THREE.CylinderGeometry(0.55, 0.55, 26, 20, 1, true).translate(0, 13, 0); this.beam = new THREE.Mesh(col, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying float h; void main(){ h = position.y / 26.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying float h; void main(){ gl_FragColor = vec4(1., .3, .34, .42 * pow(1. - h, 2.)); }' })); this.beam.renderOrder = 6;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe23a4c, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })); this.ring.renderOrder = 6; this.group.add(this.im, this.beam, this.ring);
  }
  update(time: number, route: [number, number, number][], px: number, py: number, pz: number, target: [number, number, number] | null) {
    this.group.visible = !!target; if (!target) return; this.beam.position.set(...target); this.ring.position.set(target[0], target[1] + 0.05, target[2]); const k = 1 + Math.sin(time * 3) * 0.12; this.ring.scale.set(k, 1, k); this.beam.visible = Math.hypot(target[0] - px, target[2] - pz) > 2.5;
    const gap = 1.7, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1); let n = 0, next = gap - ((time * 1.4) % gap) + 1.2, acc = 0, [ax, ay, az] = route.length && Math.hypot(route[0][0] - px, route[0][2] - pz) < 3 ? route[0] : [px, py, pz]; // 就在路边时箭头直接沿路画，离得远才先指向路
    for (const p of route) { const L = Math.hypot(p[0] - ax, p[2] - az); if (L > 0.01) { while (next < acc + L && n < this.N) { const t = (next - acc) / L, x = ax + (p[0] - ax) * t, z = az + (p[2] - az) * t, yy = ay + (p[1] - ay) * t, h = this.c.heightAt(x, z, yy + 0.2); q.setFromAxisAngle(up, Math.atan2(p[0] - ax, p[2] - az)); const s = Math.min(1, (this.N - n) / 6) * Math.min(1, next / 3); one.setScalar(s); m.compose(new THREE.Vector3(x, h + 0.07, z), q, one); this.im.setMatrixAt(n++, m); next += gap; } } acc += L; [ax, ay, az] = p; if (n >= this.N) break; }
    this.im.count = n; this.im.instanceMatrix.needsUpdate = true;
  }
}

// 路人：在玩家周围的步行网络上生成、行走、消失；也会坐长椅、打球。
import * as THREE from 'three';
import { Human, buildHumanGeometry, randomLook, type Action } from './humanoid';
import { RideBike } from './bike';
import type { Campus } from '../world/campus';
import type { Props } from '../world/props';
import { clamp, damp, dampAngle, hash2, makeRng } from '../util/math';

const GEO = 22, CAMO = 6; let geos: { g: THREE.BufferGeometry; h: number }[] = [];
/** 路人几何体只做一批，大家共用 */
export function crowdLooks() { if (!geos.length) for (let i = 0; i < GEO + CAMO; i++) { const l = randomLook(makeRng(i * 977 + 31), i >= GEO ? 1 : 0); geos.push({ g: buildHumanGeometry(l), h: l.height }); } return geos; }
let umbGeo: THREE.BufferGeometry | null = null; const umbMats = [0x2f5a88, 0xb0303a, 0x2b2f36, 0x4f8a6a, 0xe0b84a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide }));
/** 举在右手上方的伞 */
export function umbrella(i: number) { umbGeo ??= new THREE.ConeGeometry(0.58, 0.26, 8, 1, true).translate(0, 0.13, 0); const g = new THREE.Group(), top = new THREE.Mesh(umbGeo, umbMats[i % umbMats.length]), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.85, 6), umbMats[2]); top.position.y = 0.85; rod.position.y = 0.55; top.castShadow = true; g.add(top, rod); g.position.set(-0.2, 1.05, 0.16); return g; }

type Mode = 'off' | 'walk' | 'ride' | 'bench' | 'court';
interface Walker { h: Human; mode: Mode; path: [number, number, number][]; i: number; x: number; y: number; z: number; yaw: number; speed: number; v: number; off: number; bike: RideBike | null; umb: THREE.Group; camo: boolean; seed: number; act: number; hello: number; spot: number; pause: number }

/** 一天中的人流强度 */
export function density(hour: number, day: number, rain: boolean) {
  const K: [number, number][] = [[0, 0.04], [5.8, 0.04], [6.8, 0.35], [7.7, 0.95], [8.5, 1], [8.8, 0.4], [10, 0.45], [10.2, 0.95], [10.6, 0.45], [11.8, 0.6], [12.1, 1], [13, 0.6], [13.6, 0.95], [14.1, 0.45], [15.4, 0.8], [16, 0.55], [17.3, 1], [18.6, 0.85], [19, 0.55], [22, 0.6], [23, 0.25], [24, 0.05]];
  let i = 0; while (i < K.length - 2 && K[i + 1][0] <= hour) i++; const t = clamp((hour - K[i][0]) / (K[i + 1][0] - K[i][0])); let d = K[i][1] + (K[i + 1][1] - K[i][1]) * t; if (day === 0 && hour > 8 && hour < 19) d = Math.max(d, 0.85); return d * (rain ? 0.6 : 1);
}

export class Crowd {
  group = new THREE.Group(); list: Walker[] = []; private hot: number[] = []; private cool = 0; private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private n = 0; enabled = true; camoShare = 0.3;
  constructor(private c: Campus, private props: Props, max: number) {
    const L = crowdLooks(); for (const b of c.buildings) if (b.campus) for (const d of b.doors) { const n = c.nearestNode(d.x + d.nx * 1.5, d.z + d.nz * 1.5, d.y, 30); if (n >= 0) this.hot.push(n); }
    for (let i = 0; i < max; i++) { const camo = i % 4 === 3, k = camo ? GEO + ((i >> 2) % CAMO) : (i * 7) % GEO, h = new Human(L[k].g, L[k].h * (0.97 + hash2(i, 5) * 0.06)); h.group.visible = false; const umb = umbrella(i); umb.visible = false; h.group.add(umb); this.group.add(h.group); this.list.push({ h, mode: 'off', path: [], i: 0, x: 0, y: 0, z: 0, yaw: 0, speed: 1.4, v: 0, off: 0.5, bike: null, umb, camo, seed: i, act: 0, hello: 0, spot: -1, pause: 0 }); }
  }
  setMax(n: number) { this.n = Math.min(n, this.list.length); this.list.forEach((w, i) => { if (i >= this.n) this.off(w); }); }
  private off(w: Walker) { w.mode = 'off'; w.h.group.visible = false; if (w.bike) w.bike.group.visible = false; w.spot = -1; }
  clear() { this.list.forEach((w) => this.off(w)); }

  private place(w: Walker, px: number, pz: number, first: boolean, hour: number, rain: boolean) {
    const g = this.c.gn, near: number[] = [], r = Math.random;
    // 长椅与球场
    if (!rain && hour > 7 && hour < 22 && r() < 0.16) { const bs = this.props.benches; for (let t = 0; t < 12; t++) { const i = Math.floor(r() * bs.length), b = bs[i], d = Math.hypot(b.x - px, b.z - pz); if (d < 28 || d > 95 || this.list.some((o) => o.spot === i && o.mode === 'bench')) continue; this.off(w); w.mode = 'bench'; w.spot = i; w.x = b.x; w.y = b.y; w.z = b.z; w.yaw = b.rot; w.h.seatY = 0.45; w.h.action = r() < 0.4 ? 'read' : 'sit'; w.h.group.visible = true; w.h.group.position.set(b.x, b.y, b.z); w.h.group.rotation.set(0, b.rot, 0); return true; } }
    if (!rain && hour > 15.5 && hour < 22.2 && !w.camo && r() < 0.3) { const hs = this.props.hoops; for (let t = 0; t < 10; t++) { const i = Math.floor(r() * hs.length), h = hs[i], d = Math.hypot(h.x - px, h.z - pz); if (d < 24 || d > 95 || this.list.filter((o) => o.spot === i && o.mode === 'court').length >= 3) continue; this.off(w); w.mode = 'court'; w.spot = i; const a = (r() - 0.5) * 2, q = 2.5 + r() * 3.5; w.x = h.x + h.dx * q + h.dz * a * 2.2; w.z = h.z + h.dz * q - h.dx * a * 2.2; w.y = 0; w.yaw = Math.atan2(h.x - w.x, h.z - w.z); w.act = r() * 4; w.h.group.visible = true; return true; } }
    for (let i = 0; i < g.length / 3; i++) { const d = (g[i * 3] - px) ** 2 + (g[i * 3 + 2] - pz) ** 2; if (d > (first ? 100 : 1600) && d < 10000) near.push(i); } if (!near.length) return false;
    for (let t = 0; t < 6; t++) {
      const n = near[Math.floor(r() * near.length)], p = new THREE.Vector3(g[n * 3], g[n * 3 + 1] + 1, g[n * 3 + 2]), d = Math.hypot(p.x - px, p.z - pz); if (!first && d < 75 && this.frustum.containsPoint(p)) continue;
      const cand = this.hot.filter((h) => { const q = Math.hypot(g[h * 3] - p.x, g[h * 3 + 2] - p.z); return q > 40 && q < 420; }), to = cand.length && r() < 0.8 ? cand[Math.floor(r() * cand.length)] : near[Math.floor(r() * near.length)], path = this.c.path(n, to); if (path.length < 2) continue;
      this.off(w); const flat = path.every((q) => Math.abs(q[1] - path[0][1]) < 0.3 && q[1] < 1); w.path = path; w.i = 1; [w.x, w.y, w.z] = path[0]; w.yaw = Math.atan2(path[1][0] - w.x, path[1][2] - w.z); w.off = 0.35 + r() * 0.75; w.pause = 0;
      const ride = flat && !rain && r() < 0.16; w.mode = ride ? 'ride' : 'walk'; w.speed = ride ? 3.8 + r() * 1.6 : 1.15 + r() * 0.5; const rush = !ride && ((hour > 8.2 && hour < 8.6) || (hour > 13.55 && hour < 13.95)) && r() < 0.3; if (rush) w.speed = 3 + r(); if (r() < 0.05 && !ride) w.speed = 2.9;
      w.h.action = ride ? 'ride' : !rush && r() < 0.16 ? 'phone' : 'move'; if (ride) { if (!w.bike) { w.bike = new RideBike([0x2f7fd6, 0xf2b632, 0x46b06a, 0xe8e8e8][w.seed % 4]); w.h.group.add(w.bike.group); } w.bike.group.visible = true; } w.h.group.visible = true; w.h.update(0.5, w.speed); return true;
    }
    return false;
  }
  /** 重新铺满玩家周围（传送、睡醒之后） */
  populate(px: number, pz: number, hour: number, day: number, rain: boolean) { this.clear(); const k = Math.round(this.n * density(hour, day, rain) * 0.7); for (let i = 0; i < k; i++) this.place(this.list[(i * 7) % this.n], px, pz, true, hour, rain); }

  update(dt: number, px: number, py: number, pz: number, cam: THREE.Camera, hour: number, day: number, rain: boolean) {
    if (!this.enabled) return; this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const want = Math.round(this.n * density(hour, day, rain)); let on = 0; for (const w of this.list) if (w.mode !== 'off') on++;
    this.cool -= dt; if (on < want && this.cool <= 0) { this.cool = 0.12; const w = this.list.slice(0, this.n).find((q) => q.mode === 'off'); if (w) this.place(w, px, pz, false, hour, rain); }
    for (const w of this.list) {
      if (w.mode === 'off') continue; const dx = w.x - px, dz = w.z - pz, d = Math.hypot(dx, dz), g = w.h.group; if (d > 125 || (on > want + 2 && d > 60 && !this.frustum.containsPoint(new THREE.Vector3(w.x, w.y + 1, w.z)))) { this.off(w); on--; continue; }
      w.umb.visible = rain && w.mode === 'walk' && this.c.ceilingAt(w.x, w.z, w.y) === Infinity && w.seed % 5 !== 0; w.h.hold = w.umb.visible ? 1 : 0; w.hello = Math.max(0, w.hello - dt); const lod = d > 55 ? 3 : d > 28 ? 2 : 1; w.act += dt;
      if (w.mode === 'bench') { if (d < 60) { w.h.lookYaw = d < 4 ? clamp(Math.atan2(-dx, -dz) - w.yaw, -0.9, 0.9) : 0; w.h.update(dt, 0); } if (rain || hour > 22.5) this.off(w); continue; }
      if (w.mode === 'court') { const p = w.act % 4.2; w.h.action = p < 1 ? 'shoot' : p < 1.3 ? 'cheer' : 'move'; g.position.set(w.x, w.y, w.z); g.rotation.y = w.yaw; if (d < 70) w.h.update(dt, 0); if (rain || hour > 22.4) this.off(w); continue; }
      if (w.hello > 0) { w.v = damp(w.v, 0, 10, dt); w.yaw = dampAngle(w.yaw, Math.atan2(-dx, -dz), 7, dt); w.h.action = 'wave'; w.h.update(dt, 0); g.position.set(w.x, w.y, w.z); g.rotation.y = w.yaw; if (w.hello - dt <= 0) w.h.action = 'move'; continue; }
      // 沿路线走，靠右；避开玩家
      const a = w.path[w.i - 1], b = w.path[w.i], sx = b[0] - a[0], sz = b[2] - a[2], L = Math.hypot(sx, sz) || 1, ox = (-sz / L) * w.off, oz = (sx / L) * w.off, steep = Math.abs(b[1] - a[1]) > 0.3, k = steep ? 0.4 : 1; let tx = b[0] + ox * k - w.x, tz = b[2] + oz * k - w.z; const tl = Math.hypot(tx, tz);
      if (tl < Math.max(0.5, w.v * 0.2) || (w.x - a[0]) * sx + (w.z - a[2]) * sz > L * L) { if (++w.i >= w.path.length) { this.off(w); continue; } }
      if (d < 2.4 && Math.abs(w.y - py) < 1.5) { const f = (2.4 - d) * 0.9; tx += (dx / (d || 1)) * f + (-tz / (tl || 1)) * f * 0.6; tz += (dz / (d || 1)) * f + (tx / (tl || 1)) * f * 0.6; }
      const block = d < 0.75 && Math.abs(w.y - py) < 1.5, dir = Math.atan2(tx, tz); w.yaw = dampAngle(w.yaw, dir, w.mode === 'ride' ? 3.5 : 6, dt); w.v = damp(w.v, block ? 0 : w.speed * (steep ? 0.75 : 1), 3, dt); w.x += Math.sin(w.yaw) * w.v * dt; w.z += Math.cos(w.yaw) * w.v * dt;
      const t = clamp(((w.x - a[0]) * sx + (w.z - a[2]) * sz) / (L * L)), yy = a[1] + (b[1] - a[1]) * t; w.y = d < 45 ? damp(w.y, this.c.heightAt(w.x, w.z, yy + 0.1), 14, dt) : yy; if (Math.abs(w.y - yy) > 1.2) w.y = yy;
      g.position.set(w.x, w.y, w.z); g.rotation.y = w.yaw; if (w.bike && w.mode === 'ride') { w.h.pedal += w.v * dt * 1.35; w.bike.spin(w.v * dt, w.h.pedal); }
      if ((this.frame + w.seed) % lod === 0) w.h.update(dt * lod, w.v);
    }
    this.frame++;
  }
  private frame = 0;
  /** 离玩家最近、可以搭话的人 */
  nearest(x: number, y: number, z: number, r: number): Walker | null { let b: Walker | null = null, bd = r; for (const w of this.list) { if (w.mode === 'off' || w.mode === 'ride' || Math.abs(w.y - y) > 1.2) continue; const d = Math.hypot(w.x - x, w.z - z); if (d < bd) { bd = d; b = w; } } return b; }
  collide(p: { x: number; z: number }, y: number, r: number) { for (const w of this.list) { if (w.mode === 'off' || Math.abs(w.y - y) > 1.3) continue; const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz), R = r + 0.22; if (d < R && d > 1e-3) { p.x += (dx / d) * (R - d) * 0.5; p.z += (dz / d) * (R - d) * 0.5; } } }
}
export type { Walker };
export const idleActs: Action[] = ['move', 'talk', 'phone'];

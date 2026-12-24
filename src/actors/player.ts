// 玩家控制与跟随镜头。
import * as THREE from 'three';
import { Human, buildHumanGeometry, type Look } from './humanoid';
import { RideBike } from './bike';
import type { Space } from '../world/campus';
import type { Input } from '../engine/input';
import { clamp, damp, dampAngle, wrapPi } from '../util/math';

export class Player {
  pos = new THREE.Vector3(); yaw = 0; vy = 0; grounded = true; speed = 0; human: Human; bike = new RideBike(); riding = false; frozen = false; stamina = 1; exhausted = false; energyFactor = 1; walked = 0; stepAcc = 0; private airT = 0; private lean = 0; pedal = 0;
  onStep: (run: boolean) => void = () => {}; onLand: () => void = () => {}; extraCollide: ((p: { x: number; z: number }, y: number, r: number) => void) | null = null;
  constructor(public space: Space, look: Look) { this.human = new Human(buildHumanGeometry(look), look.height); this.bike.group.visible = false; this.human.group.add(this.bike.group); }
  place(x: number, y: number, z: number, yaw = this.yaw) { this.pos.set(x, y, z); this.yaw = yaw; this.vy = 0; this.speed = 0; this.sync(); }
  sync() { this.human.group.position.copy(this.pos); this.human.group.rotation.set(0, this.yaw, this.lean); }
  setRiding(on: boolean) { this.riding = on; this.bike.group.visible = on; this.human.action = on ? 'ride' : 'move'; if (on) this.speed = Math.min(this.speed, 4); }

  update(dt: number, input: Input, camYaw: number) {
    const [ax, ay] = this.frozen ? [0, 0] : input.axis(), moving = ax !== 0 || ay !== 0, sprintKey = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight'), slow = input.keys.has('KeyC') || input.keys.has('ControlLeft'); let vx = 0, vz = 0;
    const L = Math.hypot(ax, ay) || 1, dir = Math.atan2((-ax / L) * Math.cos(camYaw) + (ay / L) * Math.sin(camYaw), (ax / L) * Math.sin(camYaw) + (ay / L) * Math.cos(camYaw));
    if (this.riding) {
      const top = (sprintKey && !this.exhausted ? 10.5 : 7.2) * (0.7 + 0.3 * this.energyFactor); const d = moving ? wrapPi(dir - this.yaw) : 0, back = moving && Math.abs(d) > 2.5 && this.speed < 1;
      this.speed = moving ? damp(this.speed, back ? -1.4 : top * clamp(1.15 - Math.abs(d) * 0.55, 0.25, 1), 0.9, dt) : damp(this.speed, 0, 1.1, dt); if (moving && Math.abs(d) > 2.2 && this.speed > 1.5) this.speed = damp(this.speed, 0, 3, dt);
      const turn = back ? 0 : clamp(d * 2.6, -2.1, 2.1) * clamp(Math.abs(this.speed) / 2.5, 0.25, 1); this.yaw += turn * dt; this.lean = damp(this.lean, clamp(-turn * this.speed * 0.032, -0.32, 0.32), 6, dt); vx = Math.sin(this.yaw) * this.speed; vz = Math.cos(this.yaw) * this.speed;
      if (moving && !back) this.pedal += this.speed * dt * 1.35; this.human.pedal = this.pedal; this.bike.spin(this.speed * dt, this.pedal);
    } else {
      this.lean = damp(this.lean, 0, 10, dt); const run = sprintKey && !this.exhausted && moving, tgt = moving ? (slow ? 1.45 : run ? 6.3 : 3.7) * (0.72 + 0.28 * this.energyFactor) : 0; this.speed = damp(this.speed, tgt, tgt > this.speed ? 7 : 11, dt); if (moving) this.yaw = dampAngle(this.yaw, dir, 12, dt); vx = Math.sin(this.yaw) * this.speed; vz = Math.cos(this.yaw) * this.speed;
      if (!this.frozen && input.enabled && input.hit('Space') && this.grounded) { this.vy = 4.7; this.grounded = false; }
    }
    // 冲刺体力条
    const sprinting = sprintKey && moving && Math.abs(this.speed) > 4; this.stamina = clamp(this.stamina + (sprinting ? -dt / (this.riding ? 26 : 15) : dt / 8)); if (this.stamina <= 0) this.exhausted = true; else if (this.stamina > 0.3) this.exhausted = false;
    this.move(vx * dt, vz * dt); const g = this.space.heightAt(this.pos.x, this.pos.z, this.pos.y);
    if (this.grounded) { if (g < this.pos.y - 0.7) this.grounded = false; else this.pos.y = damp(this.pos.y, g, 18, dt); } if (!this.grounded) { this.vy -= 13.5 * dt; this.pos.y += this.vy * dt; this.airT += dt; if (this.pos.y <= g && this.vy <= 0) { this.pos.y = g; this.grounded = true; if (this.airT > 0.25) this.onLand(); this.airT = 0; this.vy = 0; } }
    this.human.air = this.grounded ? 0 : this.airT; const d = Math.abs(this.speed) * dt; if (this.grounded) this.walked += d;
    if (!this.riding && this.grounded && this.speed > 0.5) { this.stepAcc += d; const st = this.speed > 3 ? 1.35 : 0.72; if (this.stepAcc > st) { this.stepAcc = 0; this.onStep(this.speed > 4.4); } }
    this.human.update(dt, Math.abs(this.speed)); this.sync();
  }
  private move(dx: number, dz: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12)), r = this.riding ? 0.42 : 0.3; const x0 = this.pos.x, z0 = this.pos.z;
    for (let i = 0; i < n; i++) {
      const p = { x: this.pos.x + dx / n, z: this.pos.z + dz / n }; this.space.collider.resolve(p, this.pos.y, r); this.extraCollide?.(p, this.pos.y, r);
      // 在高处时不允许走空：依次尝试沿单轴滑动
      if (this.grounded && this.pos.y > 0.9) { const ok = (x: number, z: number) => this.space.heightAt(x, z, this.pos.y) > this.pos.y - 0.7; if (!ok(p.x, p.z)) { if (ok(p.x, this.pos.z)) p.z = this.pos.z; else if (ok(this.pos.x, p.z)) p.x = this.pos.x; else { p.x = this.pos.x; p.z = this.pos.z; } } }
      this.pos.x = p.x; this.pos.z = p.z; if (this.grounded) { const h = this.space.heightAt(p.x, p.z, this.pos.y); if (h > this.pos.y - 0.7) this.pos.y = h > this.pos.y ? Math.min(h, this.pos.y + 0.09) : Math.max(h, this.pos.y - 0.09); }
    }
    const want = Math.hypot(dx, dz), got = Math.hypot(this.pos.x - x0, this.pos.z - z0); if (want > 1e-4 && got < want * 0.6) this.speed *= this.riding ? 0.86 : 0.9;
  }
}

export class FollowCam {
  yaw = 0; pitch = 0.2; dist = 4.6; private cd = 4.6; private f = new THREE.Vector3(); private init = false; shoulder = 0.35; fov = 58; idle = 0;
  constructor(readonly cam: THREE.PerspectiveCamera) {}
  snap() { this.init = false; }
  /** 转到某个朝向；背后太挤时改从斜侧看 */
  face(yaw: number, p: Player, need = 3) { let best = yaw, bd = -1; const y = p.pos.y + 1.5; for (const o of [0, 0.6, -0.6, 1.1, -1.1, 1.5, -1.5]) { const a = yaw + o, t = p.space.collider.ray(p.pos.x, y, p.pos.z, p.pos.x - Math.sin(a) * 5, y, p.pos.z - Math.cos(a) * 5) * 5; if (t > bd + 0.4) { bd = t; best = a; } if (bd >= need) break; } this.yaw = best; this.snap(); }
  update(dt: number, input: Input, p: Player, maxDist = 9) {
    const s = 0.0024 * input.sensitivity; if (input.enabled) { this.yaw -= input.dx * s; this.pitch = clamp(this.pitch + input.dy * s, -0.72, 1.25); this.dist = clamp(this.dist * Math.pow(1.13, input.wheel), 1.5, maxDist); if (input.dx || input.dy) this.idle = 0; else this.idle += dt; if (input.keys.has('KeyQ')) this.yaw += 1.8 * dt; if (input.keys.has('KeyE') && !p.frozen) this.yaw -= 0 * dt; }
    if (p.riding && this.idle > 1.2 && Math.abs(p.speed) > 2) this.yaw = dampAngle(this.yaw, p.yaw, 1.3, dt); // 骑车时镜头缓慢回正
    const sit = p.human.action === 'sit' || p.human.action === 'read', hy = sit ? 1.15 : 1.5 * p.human.group.scale.y, k = this.init ? 1 - Math.exp(-(p.riding ? 14 : 20) * dt) : 1, sx = Math.cos(this.yaw) * -this.shoulder, sz = Math.sin(this.yaw) * this.shoulder;
    this.f.lerp(new THREE.Vector3(p.pos.x, p.pos.y + hy, p.pos.z), k); const dist = Math.min(this.dist + (p.riding ? 1.2 : 0), maxDist), cp = Math.cos(this.pitch), dx = -Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = -Math.cos(this.yaw) * cp, f = this.f; const X = f.x + sx, Z = f.z + sz;
    // 先保证肩部偏移点不穿墙，再从该点向后找镜头位置
    const st = p.space.collider.ray(f.x, f.y, f.z, X, f.y, Z), ox = f.x + sx * st * 0.8, oz = f.z + sz * st * 0.8; let want = dist; const t = p.space.collider.ray(ox, f.y, oz, ox + dx * dist, f.y + dy * dist, oz + dz * dist); if (t < 1) want = Math.max(0.35, t * dist - 0.28);
    const ceil = Math.min(p.space.ceilingAt(ox, oz, p.pos.y), p.space.ceilingAt(ox + dx * want, oz + dz * want, p.pos.y)); if (f.y + dy * want > ceil - 0.22 && dy > 0.01) want = Math.max(0.35, Math.min(want, (ceil - 0.22 - f.y) / dy));
    this.cd = !this.init || want < this.cd ? want : damp(this.cd, want, 4, dt); this.init = true; const c = this.cam.position; c.set(ox + dx * this.cd, f.y + dy * this.cd, oz + dz * this.cd); const gy = p.space.heightAt(c.x, c.z, p.pos.y + 0.4) + 0.22; if (c.y < gy) c.y = gy;
    this.cam.lookAt(ox, f.y + 0.05, oz); const fv = this.fov + clamp((Math.abs(p.speed) - 4) * 1.3, 0, 9); if (Math.abs(this.cam.fov - fv) > 0.05) { this.cam.fov = damp(this.cam.fov, fv, 4, dt); this.cam.updateProjectionMatrix(); } p.human.group.visible = this.cd > 0.7;
  }
}

// 玩家控制与跟随镜头。
import * as THREE from 'three';
import { Human, buildHumanGeometry, type Look } from './humanoid';
import { Footing } from './footing';
import { Luggage } from './luggage';
import { models } from '../engine/models';
import { buildHumanShadow, looseBag, withoutBag } from './figure';
import { AXLES, FENDER_RADIUS, keepBikeOffSteps, RideBike, WHEELBASE } from './bike';
import { Surf, type Space } from '../world/campus';
import type { Input } from '../engine/input';
import { clamp, damp, dampAngle, lerp, smooth, wrapPi } from '../util/math';

const GRAVITY = 13.5, JUMP_SPEED = 4.7, DROP = 0.7;

export class Player {
  private readonly luggage = models && new Luggage(models);
  pos = new THREE.Vector3(); yaw = 0; vy = 0; grounded = true; speed = 0; human: Human; bike = new RideBike(); riding = false; frozen = false; stamina = 1; exhausted = false; energyFactor = 1; walked = 0; pedal = 0;
  private airT = 0;
  private jumpBuffer = 0;
  private lean = 0;
  private pitch = 0;
  private steer = 0;
  private readonly shadow: THREE.SkinnedMesh;
  private footing = new Footing();
  private candidate = { x: 0, z: 0 };
  private wheel = { x: 0, z: 0 };
  onStep: (run: boolean) => void = () => {}; onLand: () => void = () => {}; extraCollide: ((p: { x: number; z: number }, y: number, r: number) => void) | null = null;
  constructor(public space: Space, look: Look) {
    this.human = new Human(buildHumanGeometry(look), look.height);
    this.shadow = this.human.attachShadow(buildHumanShadow(look));
    this.bike.group.visible = false;
    this.bike.group.traverse((o) => o.layers.enable(1));
    this.human.group.add(this.bike.group);
    if (this.luggage) this.human.group.add(this.luggage.group);
  }

  setLook(look: Look) {
    this.unpack(false);
    const body = buildHumanGeometry(look), shadow = buildHumanShadow(look);
    this.human.mesh.geometry.dispose(); this.shadow.geometry.dispose();
    this.human.mesh.geometry = body; this.shadow.geometry = shadow;
    this.human.group.scale.setScalar(look.height);
  }

  private packed?: { worn: THREE.BufferGeometry; bare: THREE.BufferGeometry; bag: THREE.Mesh | null };
  /** 坐下时卸下书包。hang 为真时挂在椅背上，否则塞进桌肚 */
  unpack(off: boolean, hang = false) {
    const h = this.human, was = this.packed;
    if (was) {
      h.mesh.geometry = was.worn; was.bare.dispose();
      was.bag?.removeFromParent(); was.bag?.geometry.dispose();
      this.packed = undefined;
    }
    const worn = h.mesh.geometry, loose = off ? looseBag(worn) : null;
    if (!loose) return;
    const bare = h.mesh.geometry = withoutBag(worn), scale = h.group.scale.y;
    let bag: THREE.Mesh | null = null;
    if (hang) {
      bag = new THREE.Mesh(loose, h.mesh.material);
      bag.scale.setScalar(1 / scale); bag.position.z = -.135 / scale; bag.castShadow = true; h.group.add(bag);
    }
    this.packed = { worn, bare, bag };
  }

  place(x: number, y: number, z: number, yaw = this.yaw) {
    this.pos.set(x, y, z); this.yaw = yaw;
    this.vy = this.speed = this.airT = this.jumpBuffer = 0;
    this.human.resetMotion();
    this.lean = this.pitch = this.steer = this.human.steer = 0;
    this.grounded = true;
    this.sync();
  }
  sync() {
    this.human.group.position.copy(this.pos);
    this.human.group.rotation.set(this.pitch, this.yaw, this.lean, 'YXZ');
  }
  setRiding(on: boolean) {
    this.human.resetMotion();
    this.riding = this.bike.group.visible = on;
    this.human.action = on ? 'ride' : 'move';
    this.speed = on ? clamp(this.speed, 0, 4) : 0;
    this.lean = this.pitch = this.steer = this.human.steer = this.jumpBuffer = 0;
    this.bike.spin(0, this.pedal);
  }

  update(dt: number, input: Input, camYaw: number, wet = 0) {
    const initialYaw = this.yaw;
    const active = !this.frozen && input.enabled;
    const [ax, ay] = active ? input.axis() : [0, 0], moving = ax !== 0 || ay !== 0;
    const dir = moving ? camYaw + Math.atan2(-ax, ay) : this.yaw;
    const sprint = moving && !this.exhausted && (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight'));
    const slow = input.keys.has('KeyC') || input.keys.has('ControlLeft');
    const brake = this.riding && active && input.keys.has('Space');
    // 梯段按行进方向的实际坡度计入爬升成本，横穿平台和平地不减速。
    const stairs = !this.riding && this.grounded && moving ? this.space.flightAt?.(this.pos.x, this.pos.z, this.pos.y) : undefined;
    const slope = stairs ? stairs.rise * (stairs.dx * Math.sin(dir) + stairs.dz * Math.cos(dir)) / (stairs.length ** 2) : 0;
    const paceScale = 1 / Math.sqrt(1 + 9 * slope * slope);
    if (!active) { this.speed = 0; this.jumpBuffer = 0; }
    if (!this.riding && active && input.hit('Space')) this.jumpBuffer = 0.12;

    let rough = false;
    if (this.riding) {
      const surface = this.space.surfaceAt(this.pos.x, this.pos.z, this.pos.y);
      rough = surface === Surf.Grass || surface === Surf.Forest;
      this.followSlope(dt);
    }
    // 每步最多 1/120 秒，满速骑行也不超过 9 厘米。输入边沿和骨骼只在外层更新一次。
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
    let distance = 0, rolling = 0;
    for (let i = 0; i < steps; i++) {
      if (this.grounded && this.jumpBuffer > 0) {
        this.vy = JUMP_SPEED; this.grounded = false; this.jumpBuffer = 0;
      }
      this.jumpBuffer = Math.max(0, this.jumpBuffer - h);
      const v0 = this.speed, yaw0 = this.yaw;
      if (this.riding) {
        this.ride(h, moving, dir, sprint, brake, rough, wet);
      } else {
        const target = moving ? (slow ? 1.45 : sprint ? 6.3 : 3.7) * (0.72 + 0.28 * this.energyFactor) * paceScale : 0;
        this.speed = damp(this.speed, target, target > this.speed ? 7 : 11, h);
        if (moving) this.yaw = dampAngle(this.yaw, dir, this.grounded ? 12 : 5, h);
      }
      const travel = (v0 + this.speed) * 0.5 * h, heading = (yaw0 + this.yaw) * 0.5;
      const moved = this.move(travel, heading, h);
      distance += moved;
      rolling += Math.sign(travel) * moved;
      if (this.grounded && !this.riding) this.walked += moved;
    }

    const pace = dt > 0 ? distance / dt : 0;
    const sprinting = sprint && !brake && pace > 4;
    this.stamina = clamp(this.stamina + (sprinting ? -dt / (this.riding ? 26 : 15) : dt / 8));
    if (this.stamina <= 0) this.exhausted = true;
    else if (this.stamina > 0.3) this.exhausted = false;
    if (this.riding) {
      const local = rolling / this.human.group.scale.y;
      if (moving && !brake && rolling > 0) this.pedal += local * 1.35;
      this.human.pedal = this.pedal; this.human.steer = this.steer;
      this.bike.spin(local, this.pedal, this.steer);
    }
    const phase = this.human.phase;
    this.human.air = this.airT;
    this.human.verticalSpeed = this.vy;
    this.human.yawRate = dt > 0 && !this.riding ? wrapPi(this.yaw - initialYaw) / dt : 0;
    if (this.human.towing && !this.riding) {
      // 身体能通过的窄门，左侧未必还放得下箱子。用碰撞推力在横向的分量收肘。
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      let tuck = 0;
      for (const back of [.08,.47,.84]) {
        const x = this.pos.x+.255*c-back*s, z = this.pos.z-.255*s-back*c;
        const point = this.candidate;
        point.x = x; point.z = z;
        if (this.space.collider.resolve(point, this.pos.y, .435)) {
          tuck = Math.max(tuck,clamp(((x-point.x)*c-(z-point.z)*s)/.34));
        }
      }
      const h = this.human;
      h.towTuck = damp(h.towTuck, tuck, tuck > h.towTuck ? 23 : 7, dt);
    } else this.human.towTuck = 0;
    const probe = this.grounded && !this.riding ? this.footing.sample(this.space, this.pos, this.yaw, this.human.group.scale.y) : undefined;
    this.human.update(dt, pace, probe); this.sync();
    this.luggage?.update(dt, this);
    // 两脚分别在相位 0 和 π 着地，音效直接跟随动画，跳跃和停步不会积攒错拍。
    if (this.grounded && !this.riding && pace > 0.5 && Math.floor(phase / Math.PI) !== Math.floor(this.human.phase / Math.PI))
      this.onStep(pace > 4.4);
  }

  private followSlope(dt: number) {
    const half = WHEELBASE * 0.5 * this.human.group.scale.y;
    const dx = Math.sin(this.yaw) * half, dz = Math.cos(this.yaw) * half, p = this.pos;
    const a = this.space.heightAt(p.x + dx, p.z + dz, p.y), b = this.space.heightAt(p.x - dx, p.z - dz, p.y);
    const angle = this.grounded && Math.abs(a - b) < DROP ? Math.atan2(b - a, 2 * half) : 0;
    this.pitch = damp(this.pitch, angle, 15, dt);
  }

  private ride(dt: number, moving: boolean, dir: number, sprint: boolean, brake: boolean, rough: boolean, wet: number) {
    const delta = moving ? wrapPi(dir - this.yaw) : 0;
    const reverse = Math.abs(delta) > 2.6;
    const grip = (rough ? 0.82 : 1) * (1 - wet * 0.26);
    if (brake || (reverse && this.speed > 0)) {
      const decel = 8.5 * grip * dt;
      this.speed -= clamp(this.speed, -decel, decel);
    } else if (moving) {
      const top = (sprint ? 10.5 : 7.2) * (0.7 + 0.3 * this.energyFactor) * (rough ? 0.72 : 1);
      const target = reverse ? -1.4 : top * clamp(1.15 - Math.abs(delta) * 0.55, 0.28, 1);
      this.speed = damp(this.speed, target, reverse ? 3 : target < this.speed ? 1.8 : 0.95, dt);
    } else {
      const drag = (rough ? 1.4 : 0.55) + Math.abs(this.speed) * (rough ? 0.85 : 0.48);
      this.speed -= clamp(this.speed, -drag * dt, drag * dt);
    }
    if (!brake && Math.abs(this.speed) > 0.1) this.speed = clamp(this.speed + 9.81 * Math.sin(this.pitch) * dt, -1.6, 11.5);

    // 自行车模型：轴距及前轮偏角决定角速度，侧向加速度受地面抓地力限制。
    const wheelbase = WHEELBASE * this.human.group.scale.y, v = Math.abs(this.speed);
    const cap = Math.min(2.1, 9 * grip / Math.max(1, v));
    const rate = reverse ? 0 : clamp(delta * 3, -cap, cap);
    const steer = clamp(Math.atan2(rate * wheelbase, Math.max(1, v)), -0.62, 0.62);
    this.steer = damp(this.steer, steer, 12, dt);
    const turn = clamp(this.speed * Math.tan(this.steer) / wheelbase, -cap, cap);
    this.yaw += turn * dt;
    this.lean = damp(this.lean, clamp(-Math.atan(turn * this.speed / 9.81) * 0.6, -0.36, 0.36), 8, dt);
  }

  private move(travel: number, heading: number, dt: number) {
    const { x, y, z } = this.pos, p = this.candidate, space = this.space;
    const sx = Math.sin(heading), sz = Math.cos(heading);
    p.x = x + sx * travel; p.z = z + sz * travel;
    // 先让开动态物体，再约束到可走区域，防止被车或人群推过墙。
    this.extraCollide?.(p, y, this.riding ? 0.42 : 0.3);
    if (this.riding) keepBikeOffSteps(space, p, y, this.yaw, this.human.group.scale.y);
    space.collider.resolve(p, y, 0.3);
    if (this.riding) {
      const scale = this.human.group.scale.y, w = this.wheel;
      for (const axle of AXLES) {
        const offset = axle * scale;
        w.x = p.x + offset * sx; w.z = p.z + offset * sz;
        if (space.collider.resolve(w, y, FENDER_RADIUS * scale)) {
          p.x = w.x - offset * sx; p.z = w.z - offset * sz;
        }
      }
    }
    let ground = space.heightAt(p.x, p.z, y);
    if (this.grounded && y > 0.9 && ground < y - DROP) {
      // 高架边缘按轴滑动，仍然走空时退回原位。
      if (space.heightAt(p.x, z, y) >= y - DROP) p.z = z;
      else if (space.heightAt(x, p.z, y) >= y - DROP) p.x = x;
      else { p.x = x; p.z = z; }
      ground = space.heightAt(p.x, p.z, y);
    }
    this.pos.x = p.x; this.pos.z = p.z;
    if (this.grounded) {
      if (ground < y - DROP) this.grounded = false;
      else this.pos.y = y + clamp(ground - y, -6 * dt, 6 * dt);
    }
    if (!this.grounded) {
      this.airT += dt;
      this.pos.y += (this.vy - GRAVITY * dt * 0.5) * dt;
      this.vy -= GRAVITY * dt;
      // 顺着楼梯向下跑跳时，斜顶下降的速度可能快过处于下落阶段的角色。
      if (this.vy > 0 || space.flightAt?.(p.x, p.z, ground)) {
        const limit = space.ceilingAt(p.x, p.z, ground) - 1.8 * this.human.group.scale.y;
        if (this.pos.y > limit) {
          this.pos.y = Math.max(ground, limit);
          this.vy = Math.min(this.vy, 0);
        }
      }
      if (this.pos.y <= ground && this.vy <= 0) {
        this.pos.y = ground; this.grounded = true;
        const impact = -this.vy;
        this.vy = 0;
        if (this.airT > 0.25) { this.human.land(impact); this.onLand(); }
        this.airT = 0;
      }
    }
    // 只把玩家主动走过的距离计入步幅和车轮转角，碰撞推出的位移不算。
    const wanted = Math.abs(travel), moved = Math.min(wanted, Math.hypot(p.x - x, p.z - z));
    if (wanted > 1e-6 && moved < wanted * 0.6) this.speed *= moved / wanted;
    return moved;
  }
}

export class FollowCam {
  private focus = new THREE.Vector3();
  private partner?: THREE.Object3D;
  private framing = 0;
  private grade = 0;
  private lastYaw = 0;
  private offset = 0;
  yaw = 0; pitch = 0.2; dist = 4.6; private cd = 4.6; private f = new THREE.Vector3(); private init = false; shoulder = 0.35; fov = 58; idle = 0;
  constructor(readonly cam: THREE.PerspectiveCamera) {}
  snap() { this.init = false; this.partner = undefined; this.framing = 0; }
  /** 转到某个朝向；背后太挤时改从斜侧看 */
  face(yaw: number, p: Player, need = 3) { let best = yaw, bd = -1; const y = p.pos.y + 1.5; for (const o of [0, 0.6, -0.6, 1.1, -1.1, 1.5, -1.5]) { const a = yaw + o, t = p.space.collider.ray(p.pos.x, y, p.pos.z, p.pos.x - Math.sin(a) * 5, y, p.pos.z - Math.cos(a) * 5) * 5; if (t > bd + 0.4) { bd = t; best = a; } if (bd >= need) break; } this.yaw = best; this.snap(); }
  update(dt: number, input: Input, p: Player, maxDist = 9, speaker?: THREE.Object3D) {
    const s = 0.0024 * input.sensitivity; if (input.enabled) { this.yaw -= input.dx * s; this.pitch = clamp(this.pitch + input.dy * s, -0.72, 1.25); this.dist = clamp(this.dist * Math.pow(1.13, input.wheel), 1.5, maxDist); if (input.dx || input.dy) this.idle = 0; else this.idle += dt; if (input.keys.has('KeyQ')) { this.yaw += 1.8 * dt; this.idle = 0; } }
    if (p.riding && this.idle > 1.2 && Math.abs(p.speed) > 2) this.yaw = dampAngle(this.yaw, p.yaw, 1.3, dt); // 骑车时镜头缓慢回正
    const sit = p.human.action === 'sit' || p.human.action === 'read' || p.human.action === 'type' || p.human.action === 'deskRead';
    const hy = sit ? 1.15 : 1.5 * p.human.group.scale.y;
    const k = this.init ? 1 - Math.exp(-(p.riding ? 14 : 20) * dt) : 1;
    let yaw = this.yaw, pitch = this.pitch, shoulder = this.shoulder;
    let dist = Math.min(this.dist + (p.riding ? 1.2 : 0), maxDist);
    let fv = this.fov + clamp((Math.abs(p.speed) - 4) * 1.3, 0, 9);
    this.focus.set(p.pos.x, p.pos.y + hy, p.pos.z);

    // 两人连线与视线重合时，向较近的一侧移开。保留原本的自由视角，退出对话再平滑拉回。
    if (speaker && speaker !== this.partner) {
      const x = speaker.position.x - p.pos.x, z = speaker.position.z - p.pos.z;
      const angle = wrapPi(yaw - Math.atan2(x, z));
      this.offset = (angle < 0 ? -1 : 1) * clamp(Math.abs(angle), .73, Math.PI - .73) - angle;
      this.partner = speaker;
    }
    if (this.partner) {
      this.framing = clamp(this.framing + dt * (speaker ? 1.75 : -2.25));
      const w = smooth(0, 1, this.framing), q = this.partner.position;
      const x = q.x - p.pos.x, z = q.z - p.pos.z, a = yaw + this.offset;
      const span = Math.abs(x * Math.cos(a) - z * Math.sin(a));
      const depth = Math.abs(x * Math.sin(a) + z * Math.cos(a));
      const fov = 36, half = Math.tan(fov * Math.PI / 360);
      // 留出肩宽和两人纵向距离，窄窗口下相应后退。视点稍低，脸部避开下方对话框。
      const fit = Math.max(1.72, (span + 1.05) / (2 * half * this.cam.aspect)) + depth * .5;
      dist = lerp(dist, clamp(fit, 2.21, maxDist), w);
      fv = lerp(fv, fov, w);
      yaw += this.offset * w;
      pitch = lerp(pitch, .08, w);
      shoulder *= 1 - w;
      this.focus.x += x * .5 * w;
      this.focus.z += z * .5 * w;
      // 以较高一方的眼睛留出头顶空间，兼容身高差、发髻和轻微地势起伏。
      const eyes = Math.max(p.pos.y + 1.63 * p.human.group.scale.y, q.y + 1.63 * this.partner.scale.y);
      this.focus.y = lerp(this.focus.y, eyes - .267, w);
      if (this.framing === 0) this.partner = undefined;
    }
    // 室内折返梯上相机跟着坡度抬头或俯视，给背后更高的踏步和头顶的斜板留空间。
    const grade = p.space.cameraGrade?.(p.pos.x, p.pos.z, p.pos.y, yaw) ?? 0;
    this.grade = this.init ? damp(this.grade, grade, 10, dt) : grade;
    if (Math.abs(this.grade) > .001) {
      pitch = clamp(pitch - Math.atan(this.grade) * .48, -.72, 1.25);
      dist = Math.min(dist, lerp(maxDist, 2.06, clamp(Math.abs(this.grade) * 2)));
    }
    const sx = -Math.cos(yaw) * shoulder, sz = Math.sin(yaw) * shoulder;
    const cp = Math.cos(pitch), dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const f = this.f.lerp(this.focus, k), X = f.x + sx, Z = f.z + sz;
    // 先保证肩部偏移点不穿墙，再从该点向后找镜头位置
    const wall = p.space.collider, st = wall.ray(f.x, f.y, f.z, X, f.y, Z);
    const ox = f.x + sx * st * 0.8, oz = f.z + sz * st * 0.8;
    let want = dist;
    // 镜头近裁剪面有宽度，中心射线之外也要检查两侧，防止擦过柱子时穿模。
    const edge = this.cam.near * Math.tan(this.cam.fov * Math.PI / 360) * this.cam.aspect;
    for (let i = -1; i <= 1; i++) {
      const x = ox + Math.cos(yaw) * edge * i, z = oz - Math.sin(yaw) * edge * i;
      const t = wall.ray(x, f.y, z, x + dx * dist, f.y + dy * dist, z + dz * dist);
      if (t < 1) want = Math.min(want, Math.max(0.12, t * dist - 0.18));
    }
    // 预判转角处的扶栏和门框。只探测转向一侧的近裁面边缘，
    // 预判到的遮挡让镜头逐渐靠近，当前视线上的硬限制仍立即生效。
    if (maxDist <= 3 && this.init && want > .75 && dt > 0) {
      const step = clamp(wrapPi(yaw - this.lastYaw) * .06 / dt, -.135, .135);
      if (Math.abs(step) > .006) {
        const offset = shoulder * .8 + Math.sign(step) * edge;
        const limit = Math.max(.75, this.cd - 6.2 * dt);
        for (let i = 1; i <= 5 && want > limit; i++) {
          const a = yaw + step * i, sin = Math.sin(a), cos = Math.cos(a);
          const x = f.x - cos * offset, z = f.z + sin * offset;
          const t = wall.ray(x, f.y, z, x - sin * cp * dist, f.y + dy * dist, z - cos * cp * dist);
          if (t < 1) want = Math.min(want, Math.max(limit, t * dist - .18 + .084 * i));
        }
      }
    }
    this.lastYaw = yaw;
    // 快速进入桥下时，平滑后的观察点还在桥外。大俯角也要按角色当前的位置限高。
    if (dy > .01) {
      const ceil = Math.min(p.space.ceilingAt(p.pos.x, p.pos.z, p.pos.y),
        p.space.ceilingAt(ox, oz, p.pos.y), p.space.ceilingAt(ox + dx * want, oz + dz * want, p.pos.y));
      want = Math.max(.12, Math.min(want, (ceil - .22 - f.y) / dy));
    }
    this.cd = !this.init || want < this.cd ? want : damp(this.cd, want, 4, dt); this.init = true; const c = this.cam.position; c.set(ox + dx * this.cd, f.y + dy * this.cd, oz + dz * this.cd); const gy = p.space.heightAt(c.x, c.z, p.pos.y + 0.4) + 0.22; if (c.y < gy) c.y = gy;
    this.cam.lookAt(ox, f.y + 0.05, oz);
    if (Math.abs(this.cam.fov - fv) > 0.05) {
      this.cam.fov = damp(this.cam.fov, fv, this.partner ? 13 : 4, dt);
      this.cam.updateProjectionMatrix();
    }
    p.human.group.visible = this.partner ? (c.x - p.pos.x) ** 2 + (c.z - p.pos.z) ** 2 > .45 ** 2 : this.cd > .7;
  }
}

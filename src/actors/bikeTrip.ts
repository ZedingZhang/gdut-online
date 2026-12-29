import type { Walker } from './crowd';
import { AISLE, PARK_HEIGHT, SLOT_WIDTH, WALK_SIDE, setSlotBike, type BikeSlot, type ParkedBike, type Rack } from '../world/parking';
import { clamp, damp, dampAngle, wrapPi } from '../util/math';

type Phase = 'collect' | 'beside' | 'unlock' | 'reverse' | 'turnOut' | 'road' | 'approach' | 'align' | 'dock' | 'lock' | 'stepOff' | 'leave';

/** 路网只负责车道部分。车位两端分别接入骑行通道和楼前步行通道。 */
export class BikeTrip {
  phase: Phase;
  private pause = 0;
  private constructor(readonly bike: ParkedBike, readonly speed: number, private pickup: BikeSlot | null, readonly drop: BikeSlot) {
    this.phase = pickup ? 'collect' : 'road';
    if (pickup) pickup.reserved = true;
    drop.reserved = true;
  }

  static book(from: Rack[] | undefined, to: Rack[], path: number[], speed: number, bike: ParkedBike) {
    const find = (rows: Rack[], access: number, take: boolean) => {
      for (const r of rows) if (r.access === access) {
        const slot = r.slots.find(s => !s.reserved && !!s.bike === take);
        if (slot) return slot;
      }
      return null;
    };
    const pickup = from ? find(from, path[1], true) : null;
    if (from && !pickup) return null;
    const drop = find(to, path[path.length - 2], false);
    if (!drop) return null;
    return new BikeTrip(pickup?.bike ?? bike, speed, pickup, drop);
  }

  /** 路人被回收时只解除预约，不清空已经停好的车。 */
  cancel() {
    if (this.pickup) this.pickup.reserved = false;
    this.drop.reserved = false;
  }

  private change(w: Walker, riding: boolean) {
    w.mode = riding ? 'ride' : 'walk';
    w.act = riding ? 'ride' : 'move';
    w.v = w.jam = w.shift = 0;
    w.speed = riding ? this.speed : 1.25 + .35 * w.lat;
    if (w.rig) {
      w.rig.h.action = w.act;
      w.rig.h.resetMotion();
    }
  }

  /** 横跨车架的进度，取车与还车反向使用同一段动作。 */
  stepAcross(w: Walker) {
    if (this.phase !== 'stepOff' && this.phase !== 'unlock') return;
    const s = this.pickup ?? this.drop;
    return clamp(Math.hypot(w.x - s.x, w.z - s.z) / (SLOT_WIDTH * .5));
  }

  /** 仅在车位附近接管移动，返回 false 时继续沿路网走。 */
  step(w: Walker, dt: number, nodes: Float32Array): boolean {
    if (this.phase === 'road') {
      if (w.i !== w.path.length - 1) return false;
      this.phase = 'approach';
    }
    const slot = this.pickup ?? this.drop, { door, rot } = slot.rack;
    const { nx, nz } = door;
    // 偏向车位一侧的空隙下车，先离开车把和前轮，再转身走向楼门。
    const side = SLOT_WIDTH * .5;
    const move = (along: number, out: number, speed: number, facing?: number) => {
      const dx = slot.x + nz * along + nx * out - w.x, dz = slot.z - nx * along + nz * out - w.z;
      const distance = Math.hypot(dx, dz);
      const heading = facing ?? Math.atan2(dx, dz);
      const turn = this.phase === 'approach' ? clamp(1.2 - Math.abs(wrapPi(heading - w.yaw)) * .5, .18, 1) : 1;
      const target = Math.min(speed * turn, w.fixed ? speed : w.cap, Math.sqrt(5 * distance));
      w.v = damp(w.v, target, target < w.v ? 10 : 5, dt);
      const step = Math.min(distance, w.v * dt);
      const fraction = distance < .001 ? 1 : step / distance;
      w.x += dx * fraction; w.z += dz * fraction;
      if (distance > .02 || facing !== undefined)
        w.yaw = dampAngle(w.yaw, heading, 8, dt);
      return fraction === 1;
    };
    switch (this.phase) {
      case 'collect':
        if (move(side, WALK_SIDE, w.speed)) { w.fixed = true; this.phase = 'beside'; }
        break;
      case 'beside':
        if (move(side, 0, 1)) this.phase = 'unlock';
        break;
      case 'unlock':
        if (move(0, 0, .75, rot)) {
          w.yaw = rot; setSlotBike(slot,null);
          this.change(w, true);
          this.phase = 'reverse';
        }
        break;
      case 'reverse':
        if (move(0, AISLE, 1.15, rot)) {
          w.v = 0; this.phase = 'turnOut';
        }
        break;
      case 'turnOut': {
        const n = slot.rack.access * 3;
        const angle = Math.atan2(nodes[n] - w.x, nodes[n + 2] - w.z);
        w.yaw += clamp(wrapPi(angle - w.yaw), -3.5 * dt, 3.5 * dt);
        if (Math.abs(wrapPi(angle - w.yaw)) < .02) {
          slot.reserved = false; this.pickup = null;
          w.fixed = false; this.phase = 'road';
        }
        break;
      }
      case 'approach':
        if (move(0, AISLE, Math.min(3.6, w.speed))) {
          w.fixed = true; w.v = 0; this.phase = 'align';
        }
        break;
      case 'align':
        w.yaw += clamp(wrapPi(rot - w.yaw), -3.5 * dt, 3.5 * dt);
        if (Math.abs(wrapPi(rot - w.yaw)) < .02) { w.yaw = rot; this.phase = 'dock'; }
        break;
      case 'dock':
        if (move(0, 0, 1.25, rot)) { w.v = 0; this.phase = 'lock'; }
        break;
      case 'lock':
        this.pause += dt;
        if (this.pause >= .45) {
          setSlotBike(slot,this.bike);
          this.change(w, false);
          this.phase = 'stepOff';
        }
        break;
      case 'stepOff':
        if (move(side, 0, .8, rot)) this.phase = 'leave';
        break;
      case 'leave':
        if (move(side, WALK_SIDE, w.speed, rot)) {
          this.drop.reserved = false;
          w.fixed = false;
          w.trip = null;
        }
        break;
    }
    const depth = Math.abs((w.x - slot.x) * nx + (w.z - slot.z) * nz);
    w.y = PARK_HEIGHT * clamp((1.4 - depth) / .5);
    return true;
  }
}

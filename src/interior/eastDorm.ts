// 沿用 416 的室内局部坐标，四楼地面为 0。一楼到七楼共用同一场景和连续的高度场。
import { Collider, stairCount, type Flight } from '../world/campus';
import { BAY } from '../world/dormPlan';
import { clamp, smooth } from '../util/math';
import type { RoomSpot } from './room';

export const LEVEL = 3.3, HOME = 4, ROOF = 7;
export const floorY = (floor: number) => (floor - HOME) * LEVEL;
export const LEFT = -3.5 * BAY, RIGHT = 2.5 * BAY, RAIL = 5.08, WALL = 3.04;
export const LOBBY = { x: (LEFT + RIGHT) / 2, half: BAY, door: -4.68 };
export const STAIRS = {
  // 从走廊进入整层平台，沿靠天井的一跑向 -x 上楼，半层折返后向 +x 到达上一层。
  start: LEFT - 1.92, run: 3, landing: 1.87, inner: 1.8, mid: (1.8 + RAIL) / 2,
};
export const TURN = STAIRS.start - STAIRS.run, END = TURN - STAIRS.landing;
export const LEAF = { x: -.504, z: 2.944, width: 1.008, height: 2.066 };
// 住户、可动门、房间模型和碰撞共用房号。115 和 116 的位置是一楼门厅。
export const NEIGHBOURS = [113, 214, 217, 315, 318, 414, 415, 417, 418, 513, 516, 614, 718];
export const roomX = (id: number) => (id % 100 - 16) * BAY;
export const roomFloor = (id: number) => Math.floor(id / 100);
const HALF = LEVEL / 2, STEPS = stairCount(0, HALF);
const flights: Flight[] = Array.from({length: (ROOF - 1) * 2}, (_, i) => {
  const back = i % 2 === 1;
  return {
    ax: back ? TURN : STAIRS.start, az: (STAIRS.mid + (back ? STAIRS.inner : RAIL)) / 2,
    dx: back ? STAIRS.run : -STAIRS.run, dz: 0, length: STAIRS.run, half: (RAIL - STAIRS.mid) / 2,
    start: floorY(1) + i * HALF, rise: HALF, steps: STEPS, solid: true,
  };
});
export const floorFlights = (n: number) => flights.slice((n-1)*2, n*2);
export const floorNumber = (y: number) => clamp(HOME + Math.round(y / LEVEL), 1, ROOF);
export type DormPosition = { x: number; y: number; z: number };

// 落脚面允许半米的跨步余量。跑跳下楼时，脚底能短暂高于本跑 1.65 米，
// 不能按四舍五入把正在下落的角色吸到头顶那一跑。
const STEP_UP = .52;
const below = (y: number) => clamp(HOME + Math.floor((y + STEP_UP) / LEVEL), 1, ROOF);

function doorStop(open: boolean) {
  const col = new Collider(), { x, z, width, height } = LEAF;
  col.addSeg(x, z, open ? x : x + width, open ? z - width : z, 0, height);
  return col;
}
const closedStop = doorStop(false), openStop = doorStop(true);

export class EastDorm extends Collider {
  readonly spawn = { x: LOBBY.x, y: floorY(1), z: LOBBY.door + 2.68, yaw: 0 };
  private readonly privateDoors = new Collider();
  constructor() {
    super();
    for (const id of NEIGHBOURS) {
      const x = roomX(id), y = floorY(roomFloor(id));
      this.privateDoors.addSeg(x - .56, LEAF.z, x + .56, LEAF.z, y, y + 2.12);
    }
  }
  private phase = 0;
  private opening = false;
  private entered = false;
  private visited = false;
  get returning() { return this.visited; }
  get open() { return this.phase === 1; }
  get pushProgress() { return this.opening && !this.open ? this.phase : 0; }
  get angle() { return smooth(.18, 1, this.phase) * Math.PI / 2; }
  private get stop() { return this.open ? openStop : closedStop; }

  override resolve(p: {x: number; z: number}, y: number, r: number) {
    const wall = super.resolve(p, y, r);
    return this.stop.resolve(p, y, r) || this.privateDoors.resolve(p, y, r) || wall;
  }
  override ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    return Math.min(super.ray(ax,ay,az,bx,by,bz), this.stop.ray(ax,ay,az,bx,by,bz),
      this.privateDoors.ray(ax,ay,az,bx,by,bz));
  }
  /** 住户只能穿过自己的、已经全部打开的门。玩家和室友的 416 独立处理。 */
  resolveResident(p: {x: number; z: number}, y: number, r: number, id: number, open: boolean) {
    const hit = super.resolve(p, y, r);
    if (p.z > WALL + r) return hit;
    const x = roomX(id);
    if (open && Math.abs(y - floorY(roomFloor(id))) < .01 && Math.abs(p.x - x) < .55) {
      if (p.z < LEAF.z + r && p.x < x + LEAF.x + r + .04) {
        p.x = x + LEAF.x + r + .04;
        return true;
      }
      return hit;
    }
    return closedStop.resolve(p, y, r) || this.privateDoors.resolve(p, y, r) || hit;
  }

  canOpen(p: DormPosition) {
    return !this.opening && Math.abs(p.y) < .35 && p.z > LEAF.z && Math.hypot(p.x,p.z-LEAF.z) < 1.48;
  }
  unlock(p: DormPosition) {
    if (!this.canOpen(p)) return false;
    this.opening = true;
    return true;
  }
  /** 门向寝室内开。穿过门槛才触发室友剧情，退回走廊并远离门扇后再闭门。 */
  stepDoor(dt: number, p: DormPosition) {
    if (!this.opening && this.phase === 0) return false;
    this.phase = clamp(this.phase + (this.opening ? 1 : -1) * dt / .47);
    if (!this.open) return false;
    if (!this.entered && this.inRoom(p) && p.z < LEAF.z - .37) {
      this.entered = this.visited = true;
      return true;
    }
    if (!this.inRoom(p) && ((this.entered && p.z > LEAF.z + .63) || Math.abs(p.x) > 2.2 || Math.abs(p.y) > 1.1)) {
      this.opening = this.entered = false;
    }
    return false;
  }
  inRoom(p: DormPosition) {
    return floorNumber(p.y) === HOME && p.z < LEAF.z && Math.abs(p.x) < 1.86;
  }
  active(spot: RoomSpot, p: DormPosition) {
    if (spot.act === 'door416') return this.canOpen(p);
    if (spot.act === 'exit') return floorNumber(p.y) === 1;
    return this.inRoom(p);
  }
  location(p: DormPosition) {
    if (this.inRoom(p)) return '东区五栋 416';
    const y = this.heightAt(p.x,p.z,p.y);
    const n = floorNumber(y);
    if (p.x < STAIRS.start && Math.abs(y-floorY(n)) > .17) {
      const lower = HOME + Math.floor(y / LEVEL);
      return `东五 · ${lower}–${lower+1} 楼楼梯`;
    }
    return n === 1 && p.z < WALL ? '东区五栋 · 一楼门厅' : `东区五栋 · ${n} 楼外廊`;
  }

  // 多跑楼梯在水平面上重叠。按当前脚底高度选择最近的一跑，跳跃不会突然吸附到上一层。
  private spanAt(x: number, z: number, y: number) {
    const back = z < STAIRS.mid;
    const u = clamp((STAIRS.start - x) / STAIRS.run);
    const relative = (back ? 2-u : u) * HALF;
    const n = clamp(below(y - relative), 1, ROOF - 1);
    return flights[(n-1)*2 + Number(back)];
  }
  heightAt(x: number, z: number, y: number, treads = false) {
    if (x >= STAIRS.start) return floorY(below(y));
    if (x <= TURN) return floorY(clamp(below(y-HALF), 1, ROOF-1)) + HALF;
    const f = this.spanAt(x,z,y);
    const u = clamp((x - f.ax) / f.dx);
    return f.start + f.rise * (treads ? Math.ceil(u * f.steps) / f.steps : u);
  }
  flightAt(x: number, z: number, y: number) {
    if (x < TURN - .54 || x > STAIRS.start + .54 || z < STAIRS.inner || z > RAIL) return;
    const f = this.spanAt(x,z,y);
    const u = clamp((x-f.ax)/f.dx);
    if (Math.abs(f.start + u*f.rise - y) < .035) return f;
  }
  ceilingAt(x: number, z: number, y: number) {
    // 相机从玩家肩膀向后看时，身后的台阶可能比脚下高出一米多。限高按最近的楼板取值。
    const floor = this.heightAt(x,z,y+HALF-STEP_UP);
    if (x < STAIRS.start && x > TURN) return floor + LEVEL - .26;
    if (x > LEFT && Math.abs(x) < .56 && Math.abs(z-LEAF.z) < .16 && Math.abs(floor)<.01) return 2.1;
    return floor + LEVEL - .2;
  }
}

import { hash2 } from '../util/math';
import { Collider, pointInPoly, Surf, type Campus, type Door } from './campus';

// 每个车位只有一份状态。预约取车不隐藏原车，预约还车也不会提前画车。
export interface ParkedBike { color: number; scale: number }
export interface BikeSlot {
  x: number; z: number; rack: Rack;
  bike: ParkedBike | null;
  reserved: boolean;
  redraw?: () => void;
}
export interface Rack {
  x: number; z: number; rot: number;
  door: Door; access: number; slots: BikeSlot[];
}
export const SLOT_WIDTH = 1.1, PARK_HEIGHT = .035, AISLE = 2.45;
export const WALK_SIDE = -1.6;

/** 车头朝楼。沿车位向外是倒车，右手边是上下车的空隙。 */
export function atSlot(s: BikeSlot, out: number, side = 0) {
  const {nx,nz}=s.rack.door;
  return {x:s.x+nx*out+nz*side, z:s.z+nz*out-nx*side};
}

/** 车位和骑手交接时同帧重画停车区，约车本身不改变画面。 */
export function setSlotBike(slot: BikeSlot, bike: ParkedBike | null) {
  slot.bike=bike;
  slot.redraw?.();
}
const colors = [0x2f7fd6, 0xf2b632, 0x46b06a, 0xeeeeee, 0x2f7fd6, 0xf2b632];

/** 接入路网和楼门的短路径不能横穿绿化、台阶、其他车位或另一层的道路。 */
function passage(c: Campus, pads: Collider, x: number, z: number, toX: number, toZ: number, radius: number) {
  const dx = toX - x, dz = toZ - z, steps = Math.ceil(Math.hypot(dx, dz) / .5);
  const p = { x, z };
  for (let i = 0; i <= steps; i++) {
    const t = i / (steps || 1);
    p.x = x + dx * t; p.z = z + dz * t;
    // 栅格道路边缘会混色成水面，只有落在水域多边形内才拦截。
    if ((c.groundSurface(p.x, p.z) === Surf.Water && c.water.some(poly => pointInPoly(p.x, p.z, poly))) || Math.abs(c.heightAt(p.x, p.z, 0)) > .15 ||
        c.collider.resolve(p, 0, radius) || pads.resolve(p, 0, 1.1 + radius)) return false;
  }
  return true;
}

/** 车头朝楼，靠路一侧留出转向通道，靠楼一侧留出步行通道。 */
function row(c: Campus, pads: Collider, routes: Collider, door: Door, along: number, out: number, count: number, reach: number): Rack | undefined {
  const { nx, nz } = door;
  const x = door.x + nz * along + nx * out, z = door.z - nx * along + nz * out;
  const half = count * SLOT_WIDTH / 2;
  const clear = (a: number, b: number, radius: number) => {
    const p = { x: x + nz * a + nx * b, z: z - nx * a + nz * b };
    const s = c.groundSurface(p.x, p.z);
    if (s === Surf.Water || s === Surf.Building || s === Surf.Track || s === Surf.Pitch) return false;
    if (Math.abs(b) < 1.2 && (s === Surf.Road || routes.resolve(p, 0, .85))) return false;
    return Math.abs(c.heightAt(p.x, p.z, 0)) < .05 && !c.collider.resolve(p, 0, radius) && !pads.resolve(p, 0, 1.1 + radius);
  };
  for (let i = 0; i <= count; i++) {
    const a = i * SLOT_WIDTH - half;
    if (!clear(a, 0, .72) || !clear(a, -.95, .65) || !clear(a, .95, .65) ||
        !clear(a, AISLE, .55) || !clear(a, -1.6, .5)) return;
  }
  // 路口和拐点必须仍能到达。
  if (c.nearestNode(x, z, 0, half + 2.5, (px, y, pz) => Math.abs(y) < .5 &&
      Math.abs((px - x)*nx + (pz - z)*nz) < 1.9 && Math.abs((px - x)*nz - (pz - z)*nx) < half + 1.2) >= 0) return;
  const rack: Rack = { x, z, rot: Math.atan2(-nx, -nz), door, access: -1, slots: [] };
  const dx = door.x + nx * 1.3, dz = door.z + nz * 1.3;
  for (let i = 0; i < count; i++) {
    const a = (i + .5) * SLOT_WIDTH - half;
    const sx = x + nz * a, sz = z - nx * a;
    if (!passage(c, pads, sx + nz*SLOT_WIDTH/2 - nx*1.6, sz - nx*SLOT_WIDTH/2 - nz*1.6, dx, dz, .3)) return;
    const color = colors[Math.floor(hash2(z, i) * colors.length)];
    rack.slots.push({ x: sx, z: sz, rack, reserved: false, bike: i % 2 === 0 ? { color, scale: 1 } : null });
  }
  const access = c.nearestNode(x + nx * AISLE, z + nz * AISLE, 0, reach, (px, y, pz) =>
    Math.abs(y) < .15 && (px - x) * nx + (pz - z) * nz > 1.95 &&
    !c.doorsNear(px, pz)?.some(d => Math.hypot(d.x - px, d.z - pz) < 4) &&
    rack.slots.every(s => passage(c, pads, px, pz, s.x + nx*AISLE, s.z + nz*AISLE, .45)));
  if (access < 0) return;
  rack.access = access;
  // 后续停车区也得避开已布置好的车位和进出路线。这两份索引只在加载时使用。
  pads.addSeg(x - nz*half, z + nx*half, x + nz*half, z - nx*half, 0, 1);
  for (const s of rack.slots) {
    routes.addSeg(s.x + nz*SLOT_WIDTH/2 - nx*1.6, s.z - nx*SLOT_WIDTH/2 - nz*1.6, dx, dz, 0, 1);
    routes.addSeg(s.x + nx*AISLE, s.z + nz*AISLE, c.gn[3*access], c.gn[3*access+2], 0, 1);
  }
  return rack;
}

export function buildRacks(c: Campus): Rack[] {
  const racks: Rack[] = [], pads = new Collider(), routes = new Collider();
  const sizes = [[7.5, 8], [6.4, 6], [5.5, 4], [8.5, 4], [10, 6], [9, 3], [5.5, 3], [7.5, 3], [10, 3], [12, 4], [4.5, 2], [8, 2], [14.5, 3]];
  // 先给每个门口找一排，再尝试另一侧；窄处可缩短一排。
  for (const pass of [0, 1]) for (const b of c.buildings) {
    if (!b.campus || !['dorm', 'canteen', 'teach', 'eng', 'gym'].includes(b.kind)) continue;
    for (const door of b.doors) {
      const first = pass === 1 ? racks.find(r => r.door === door) : undefined;
      if (door.y !== 0 || (pass === 1 && !first)) continue;
      search: for (const reach of [23, 65]) for (const out of [3.25, 5, 2.65, 8, 10, 12.5, 15]) for (const [along, count] of sizes) for (const sign of [1, -1]) {
        if (first && ((first.x - door.x) * door.nz - (first.z - door.z) * door.nx) * sign > 0) continue;
        const rack = row(c, pads, routes, door, sign * along, out, count, reach);
        if (rack) { racks.push(rack); break search; }
      }
    }
  }
  // 教六西北侧的公共停车排。用连廊柱线作步行端，避免增加虚构的教室入口。
  if (c.buildings.some(b => b.campus && b.short==='教六')) {
    for (const [x,z,count] of [[47.43,-302.2,8],[42.33,-286.7,8],[42.33,-273.6,7]]) {
      const rack = row(c,pads,routes,{x,z,y:0,nx:-1,nz:0},0,3.25,count,23);
      if (!rack) continue;
      // 课间车排较密，柱间仍留出空车位和取车通道。
      for (let i=1;i<count;i+=2) if (i!==3) {
        rack.slots[i].bike = {color:i===5 ? 0x3ca8be : 0xf2b632,scale:.96};
      }
      racks.push(rack);
    }
  }
  return racks;
}

/** 路过的行人和骑手绕开整排车，正在取还车的路人使用自己的车位通道。 */
export class ParkingRows {
  private cells = new Map<number, Rack[]>();
  private key(x: number, z: number) { return Math.floor(x / 24) * 4096 + Math.floor(z / 24); }
  constructor(racks: Rack[]) {
    for (const rack of racks) {
      // 半排车加转弯余量小于半格，登记四个角即可覆盖所有相交格子。
      for (const dx of [-10, 10]) for (const dz of [-10, 10]) {
        const key = this.key(rack.x + dx, rack.z + dz), cell = this.cells.get(key);
        if (!cell) this.cells.set(key, [rack]);
        else if (!cell.includes(rack)) cell.push(rack);
      }
    }
  }

  avoid(p: { x: number; z: number; y: number }, ride: boolean, target?: { x: number; z: number }, lane = false) {
    if (Math.abs(p.y) > 1.4) return;
    const rows = this.cells.get(this.key(p.x, p.z));
    if (!rows) return;
    for (const r of rows) {
      const dx = p.x - r.x, dz = p.z - r.z;
      if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue;
      const { nx, nz } = r.door, x = dx*nz - dz*nx, z = dx*nx + dz*nz;
      const half = r.slots.length * SLOT_WIDTH / 2 + (ride ? .8 : .22), depth = ride ? 1.95 : 1.4;
      // 规划骑行路线时把整段中线压到车排外侧，避免车道在相邻采样点之间穿过车排。
      if (lane && Math.abs(x)<half+1.2 && z>-2.4 && z<depth+.61) {
        p.x+=nx*(depth+.61-z); p.z+=nz*(depth+.61-z);
        continue;
      }
      const sx = Math.sign(x) || 1, sz = Math.sign(z) || 1;
      if (!target) {
        const side = half - Math.abs(x), out = depth - Math.abs(z);
        if (side <= 0 || out <= 0) continue;
        if (side < out) { p.x += nz*sx*side; p.z -= nx*sx*side; }
        else { p.x += nx*sz*out; p.z += nz*sz*out; }
        continue;
      }
      // 当前目标连线穿过车位时，暂时改瞄准能绕过去的端角。
      const tx = (target.x-r.x)*nz - (target.z-r.z)*nx, tz = (target.x-r.x)*nx + (target.z-r.z)*nz;
      const across = Math.abs(x) - half, ahead = Math.abs(z) - depth;
      let a: number, b: number;
      if (across > ahead && sx*tx < half) {
        const t = Math.max(0, across) / (Math.abs(x) - sx*tx || 1);
        if (Math.abs(z + (tz-z)*t) >= depth) continue;
        // 单车从靠路的一侧绕行，车排后方只给行人留了通道。
        a = sx * (half + .45);
        b = (ride ? 1 : Math.abs(tz) < depth ? sz : Math.sign(tz)) * (depth + .45);
      } else if (sz*tz < depth) {
        const t = Math.max(0, ahead) / (Math.abs(z) - sz*tz || 1);
        if (Math.abs(x + (tx-x)*t) >= half) continue;
        a = (Math.abs(tx) < half ? sx : Math.sign(tx)) * (half + .45);
        b = sz * (depth + .45);
        // 楼门和车排端头之间只够车身纵向通过，提前转向，别把车头顶在台阶上。
        if (ride && sz < 0 && tz > depth && Math.abs(a - x) < 1.2) b = depth + .45;
      } else continue;
      target.x = r.x + nz*a + nx*b; target.z = r.z - nx*a + nz*b;
    }
  }
}

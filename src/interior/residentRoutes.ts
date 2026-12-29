// 外景和室内共用同一对门。法线始终从门指向当前场景的可见一侧。
import type { Campus, Door } from '../world/campus';
import { DINING, EAST, TEACHING, VENUES } from '../world/residentStops';
import { AISLE, atSlot, ParkingRows, type Rack, type BikeSlot } from '../world/parking';
import { BikeLanes, distance } from './bikeLanes';
import { floorY, LOBBY, type DormPosition } from './eastDorm';

export { DINING, EAST, TEACHING, VENUES };
export const OUTSIDE = '校道';
export type Venue = typeof VENUES[number];
export type Place = Venue | typeof OUTSIDE;
export const isDining = (v: Venue) => v === DINING[0] || v === DINING[1];
export const vestibule = 1.56, pocket = .74, approach = 1.07, lane = .54;

export function atDoor(d: Door, depth: number, side = 0): DormPosition {
  return {x:d.x+d.nx*depth+d.nz*side, y:d.y, z:d.z+d.nz*depth-d.nx*side};
}

export function insideDoor(v: Venue): Door {
  if (v === EAST) return {x:LOBBY.x, y:floorY(1), z:LOBBY.door, nx:0, nz:1};
  if (isDining(v)) return {x:4, y:0, z:9, nx:0, nz:-1};
  return {x:5.5, y:0, z:3.15, nx:-1, nz:0};
}

export class Passage {
  readonly inner: Door;
  readonly outer: Door;
  user?: number;
  inside = 0;
  outside = 0;

  constructor(readonly venue: Venue, readonly door: Door) {
    this.inner = insideDoor(venue);
    this.outer = {...door, ...atDoor(door,vestibule)};
  }
}

// 只选过道旁的空座。排号、桌号按 Room 建模的循环顺序计算，不占主角的预留座位。
export function seatFor(v: Venue, index: number) {
  const row = Math.floor(index/2);
  if (!isDining(v)) return {seat:row*11+10, x:2.77, z:1.6-row, yaw:0, aisle:4.05};
  const i = row % 2 ? 4 : 3, j = Math.floor(row/2), side = row % 3 ? -1 : 1;
  const center = -9.8 + i*4.7;
  return { seat:(i*4+j)*4+(side>0?2:0), x:center-.48, z:-2.8+j*2.9+side*.72,
    yaw:side>0?Math.PI:0, aisle:center-2.35 };
}

export type Walk = {points: DormPosition[]; length: number};

/** 只向校园路网查询一次各建筑间的路径。房间未加载时也沿同一条路走。 */
export class ResidentRoutes {
  readonly gates = new Map<Venue,Passage>();
  readonly rows: ParkingRows;
  readonly bikes: BikeLanes;
  readonly slots = new Map<Venue,BikeSlot[]>();
  private paths = new Map<string,Walk>();
  constructor(readonly campus: Campus, racks: Rack[] = []) {
    this.rows = new ParkingRows(racks);
    this.bikes=new BikeLanes(campus,this.rows);
    for (const v of VENUES) {
      const gate=new Passage(v,campus.building(v).doors[0]);
      this.gates.set(v,gate);
      // 倒出停车线后必须还有转动车头的空间，排除紧贴树池、立柱的空位。
      const slots=racks.filter(r=>r.door===gate.door && r.access>=0).flatMap(r=>r.slots)
        .filter(s=>!campus.collider.resolve(atSlot(s,AISLE),0,.96))
        .sort((a,b)=>distance(a,gate.outer)-distance(b,gate.outer));
      this.slots.set(v,slots);
    }
  }

  passage(door: Door) {
    for (const g of this.gates.values()) if (g.door===door) return g;
  }

  path(a: Venue, b: Venue) {
    const key = a+'>'+b, saved = this.paths.get(key);
    if (saved) return saved;
    const from = this.gates.get(a)!, to = this.gates.get(b)!;
    const node = (d: Door) => this.campus.nearestNode(d.x+d.nx*1.3,d.z+d.nz*1.3,d.y);
    const route = this.campus.path(node(from.door),node(to.door));
    if (!route.length) throw new Error('住户路线不可达 '+key);
    const points = route.slice(1,-1).map(([x,y,z])=>({x,y,z}));
    // 门前的图节点在雨棚下。把端点接到台阶外，沿楼面走的边也不能斜穿门亭。
    const connect = (g: Passage) => {
      const [p,q] = points, d = g.outer;
      if (g.venue === EAST && q && Math.hypot(q.x-p.x,q.z-p.z)>80) {
        // 东五只有一个端点接入长直路。朝西时直接接到同一条边的垂足，避免原路折返百米。
        const dx=q.x-p.x, dz=q.z-p.z, t=((d.x-p.x)*dx+(d.z-p.z)*dz)/(dx*dx+dz*dz);
        if (t>0 && t<1) points[0] = {x:p.x+dx*t, y:p.y, z:p.z+dz*t};
      }
      while (points.length && Math.hypot(points[0].x-d.x,points[0].z-d.z)<2.2) points.shift();
      if (g.venue === EAST && points[0]===p) {
        points.unshift(atDoor(d,8.93));
      }
      const t = points[0];
      if (t && (t.x-d.x)*d.nx+(t.z-d.z)*d.nz < 1.8) {
        const sign = Math.sign((t.x-d.x)*d.nz-(t.z-d.z)*d.nx);
        points.unshift(atDoor(d,approach,1.92*sign), atDoor(d,.012,3.18*sign));
      }
      points.unshift(atDoor(d,approach+.83,g===from ? -lane : lane));
    };
    connect(from);
    points.reverse();
    connect(to);
    points.reverse();
    points.push(atDoor(to.outer,approach,lane));
    let length = 0;
    for (let i=1;i<points.length;i++) {
      const p=points[i-1], q=points[i];
      length += Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
    }
    const result = {points,length};
    this.paths.set(key,result);
    return result;
  }
}

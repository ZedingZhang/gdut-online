// 校园地图数据：解码、空间查询（高度 / 碰撞 / 地表类型）和步行寻路。
import { addBridgeColliders, DECK, grade, lower, onBridge, SOFFIT, underBridge, upper } from './crossing';
import { clamp, hash2 } from '../util/math';
import { addLandmarkColliders, gateFootprints, gateStair, nameStone, roadWidth } from './landmarks';
import { fitLibrary, libraryColumns } from './libraryPlan';
import { dormPlan, entryApron, entryWall, FASCIA, type DormPlan } from './dormPlan';

export type Ring = Float32Array; // x0,z0,x1,z1,...
export type Poly = Ring[]; // [外环, 内环...]
export interface RainRoof { height: number; poly: Poly }
export const canopyHeight = (k: { n: string; lv: number }) => k.n.includes('站') ? 4.4 : 3.9 * Math.max(1, k.lv);
export interface Door { x: number; z: number; nx: number; nz: number; y: number; porch?: number }
/** 无论普通入口还是双门门厅，导航都落在门外的平地上。 */
export function doorPoint(d: Door): [number,number,number] {
  const gap=(d.porch??0)+1.4;
  return [d.x+d.nx*gap,d.y,d.z+d.nz*gap];
}
// 以门中心为原点，沿门外法线量距。台阶网格和单车碰撞共用尺寸。
export const DOOR_STEP = { halfWidth: 1.91, front: 1.66, back: -0.06 };
export interface Slab { y0: number; y1: number; polys: Poly[] }
export interface Building {
  name: string; short: string; kind: string; h: number; fh: number; levels: number; campus: boolean;
  slabs: Slab[]; dorm?: DormPlan; roof?: Poly[]; ledge?: Poly[]; doors: Door[]; cx: number; cz: number; box: [number, number, number, number];
}
export interface Road { bridge?: boolean; kind: string; w: number; pts: Ring; crossing: boolean; sidewalk: boolean; name: string }
export interface Area { kind: string; polys: Poly[]; name: string; sport: string }
export interface Stair { w: number; pts: Ring; y: number[]; lib: boolean }
export const solidStair = (s: Stair) => s.lib || gateStair(s.pts[0], s.pts[1]);
export const stairCount = (a: number, b: number) => Math.max(1, Math.round(Math.abs(b - a) / .165));
export interface Flight {
  ax: number; az: number; dx: number; dz: number; length: number;
  half: number; start: number; rise: number; steps: number;
  solid: boolean;
  innerStart?: boolean; innerEnd?: boolean;
}

/** 宽梯的上下端来自测绘底图。图书馆分两跑，正门分三跑，水平休息平台不计入步数。
 * 碰撞、可视踏面、读档和人物步态使用同样的段长和高程。 */
export function stairRuns(s: Stair): Flight[] {
  const solid = solidStair(s), runs: Flight[] = [];
  for (let i=2;i<s.pts.length;i+=2) {
    const x = s.pts[i-2], z = s.pts[i-1], u = s.pts[i]-x, v = s.pts[i+1]-z;
    const length = Math.hypot(u,v);
    if (length<.05) continue;
    const a = s.y[i/2-1], b = s.y[i/2], height = b-a;
    const wide = solid && s.w>10 && length>15;
    const flights = wide ? (s.lib ? 2 : 3) : 1;
    const steps = flights===2 ? 2*stairCount(a,(a+b)*.5) : stairCount(a,b);
    const landing = (s.lib ? 3.4 : 2.6)/length;
    const run = (1-(flights-1)*landing)/steps;
    const split = (lo: number,hi: number,k: number,n: number) => {
      runs.push({ax:x+u*lo, az:z+v*lo, dx:u*(hi-lo), dz:v*(hi-lo), length:length*(hi-lo),
        half:s.w/2, start:a+height*k/steps, rise:height*n/steps, steps:Math.max(n,1), solid,
        innerStart:lo>0, innerEnd:hi<1-1e-6});
    };
    for (let j=0;j<flights;j++) {
      const k = Math.round(steps*j/flights), next = Math.round(steps*(j+1)/flights);
      const t = j*landing+run*next;
      split(j*landing+run*k,t,k,next-k);
      if (j+1<flights) split(t,t+landing,next,0);
    }
  }
  return runs;
}

const gridSize = 32;
function progress(s: Flight, x: number, z: number) {
  const a = x - s.ax, b = z - s.az;
  if (Math.abs(a - s.dx / 2) > Math.abs(s.dx) / 2 + s.half + .5 ||
      Math.abs(b - s.dz / 2) > Math.abs(s.dz) / 2 + s.half + .5) return -1;
  const along = (a * s.dx + b * s.dz) / s.length;
  if (along < (s.innerStart ? -1e-6 : -.85) || along > s.length + (s.innerEnd ? 1e-6 : .85) || Math.abs(a * s.dz - b * s.dx) > s.half * s.length) return -1;
  return clamp(along / s.length);
}
export interface MapPoint { k: 'bus' | 'metro' | 'shop'; x: number; z: number; n: string }
export interface Hill { x0: number; z0: number; nx: number; nz: number; cell: number; h: Float32Array }

export const enum Surf { Grass = 0, Road = 1, Pave = 2, Pitch = 3, Water = 4, Forest = 5, Building = 6, Track = 7 }

const ring = (a: number[]): Ring => Float32Array.from(a, (v) => v / 100);
const polys = (p: number[][][]): Poly[] => p.map((rs) => rs.map(ring));

export function pointInRing(x: number, z: number, r: Ring): boolean {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const zi = r[i + 1], zj = r[j + 1];
    if (zi > z !== zj > z && x < ((r[j] - r[i]) * (z - zi)) / (zj - zi) + r[i]) c = !c;
  }
  return c;
}
export function pointInPoly(x: number, z: number, p: Poly): boolean {
  if (!pointInRing(x, z, p[0])) return false;
  for (let i = 1; i < p.length; i++) if (pointInRing(x, z, p[i])) return false;
  return true;
}
export const boxOf = (r: Ring): [number, number, number, number] => {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); }
  return [a, b, c, d];
};

const CELL = 16;
/** 线段 + 圆柱的二维碰撞网格，每个障碍带高度区间 */
export class Collider {
  /** 能整体撤走的临时设施，切换日期时不改动静态空间索引。 */
  temporary?: Collider & {
    roofs?: RainRoof[];
    ceilingAt(x: number, z: number, y: number): number;
    restore(x: number, z: number): { x: number; y: number; z: number } | undefined;
    detour(a: [number,number,number], b: [number,number,number]): [number,number,number][];
  };
  private segs: number[] = []; // x0 z0 x1 z1 y0 y1
  private see: boolean[] = []; // 该线段是否可以被镜头看穿（栏杆、护岸）
  private circ: number[] = []; // x z r y1
  private gs = new Map<number, number[]>();
  private gc = new Map<number, number[]>();
  private key(cx: number, cz: number) { return (cx + 2048) * 4096 + cz + 2048; }
  private put(g: Map<number, number[]>, k: number, i: number) { const a = g.get(k); if (a) a.push(i); else g.set(k, [i]); }
  addSeg(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, see = false) {
    const i = this.segs.length; this.segs.push(x0, z0, x1, z1, y0, y1); this.see.push(see);
    // 按网格列裁剪，登记穿过的每个格子。等距采样会漏掉只擦过格角的斜墙。
    if (x0 > x1) { [x0, x1] = [x1, x0]; [z0, z1] = [z1, z0]; }
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      const a = x0 === x1 ? z0 : z0 + (z1 - z0) * clamp((cx * CELL - x0) / (x1 - x0));
      const b = x0 === x1 ? z1 : z0 + (z1 - z0) * clamp(((cx + 1) * CELL - x0) / (x1 - x0));
      for (let cz = Math.floor(Math.min(a, b) / CELL); cz <= Math.floor(Math.max(a, b) / CELL); cz++) this.put(this.gs, this.key(cx, cz), i);
    }
  }
  addRing(r: Ring, y0: number, y1: number) { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) this.addSeg(r[j], r[j + 1], r[i], r[i + 1], y0, y1); }
  addLine(r: Ring, y0: number, y1: number, see = false) { for (let i = 2; i < r.length; i += 2) this.addSeg(r[i - 2], r[i - 1], r[i], r[i + 1], y0, y1, see); }
  addCircle(x: number, z: number, r: number, y1 = 3) {
    const i = this.circ.length; this.circ.push(x, z, r, y1);
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) this.put(this.gc, this.key(cx, cz), i);
  }

  /** 把半径 r 的圆柱推出所有障碍，返回是否发生碰撞 */
  resolve(p: { x: number; z: number }, y: number, r: number): boolean {
    let hit = false;
    for (let it = 0; it < 4; it++) {
      let moved = false;
      const cx0 = Math.floor((p.x - r) / CELL), cx1 = Math.floor((p.x + r) / CELL), cz0 = Math.floor((p.z - r) / CELL), cz1 = Math.floor((p.z + r) / CELL);
      for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
        const k = this.key(cx, cz), sl = this.gs.get(k), cl = this.gc.get(k), s = this.segs, c = this.circ;
        if (sl) for (const i of sl) {
          if (y + 1.65 < s[i + 4] || y + 0.35 > s[i + 5]) continue;
          const ax = s[i], az = s[i + 1], dx = s[i + 2] - ax, dz = s[i + 3] - az, L2 = dx * dx + dz * dz;
          const t = L2 > 0 ? clamp(((p.x - ax) * dx + (p.z - az) * dz) / L2) : 0;
          const ox = p.x - ax - dx * t, oz = p.z - az - dz * t, d2 = ox * ox + oz * oz;
          if (d2 < r * r) {
            const d = Math.sqrt(d2);
            if (d > 1e-5) { p.x += (ox / d) * (r - d + 1e-4); p.z += (oz / d) * (r - d + 1e-4); } else { const L = Math.sqrt(L2) || 1; p.x += (-dz / L) * r; p.z += (dx / L) * r; }
            moved = hit = true;
          }
        }
        if (cl) for (const i of cl) {
          if (y > c[i + 3]) continue;
          const ox = p.x - c[i], oz = p.z - c[i + 1], R = r + c[i + 2], d2 = ox * ox + oz * oz;
          if (d2 < R * R) {
            const d = Math.sqrt(d2);
            if (d < 1e-6) p.x = c[i] + R + 1e-4;
            else { p.x += (ox / d) * (R - d + 1e-4); p.z += (oz / d) * (R - d + 1e-4); }
            moved = hit = true;
          }
        }
      }
      if (!moved) break;
    }
    return this.temporary?.resolve(p, y, r) || hit;
  }
  /** 从 a 到 b 的首个墙面或柱体交点参数 t（0..1，无遮挡为 1） */
  ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    let best = 1;
    const s = this.segs, rx = bx - ax, rz = bz - az, len2 = rx * rx + rz * rz;
    for (let cx = Math.floor(Math.min(ax, bx) / CELL); cx <= Math.floor(Math.max(ax, bx) / CELL); cx++)
      for (let cz = Math.floor(Math.min(az, bz) / CELL); cz <= Math.floor(Math.max(az, bz) / CELL); cz++) {
        const key = this.key(cx, cz), cl = this.gc.get(key), c = this.circ;
        if (cl && len2 > 1e-8) for (const i of cl) {
          const dx = c[i] - ax, dz = c[i + 1] - az, dot = dx * rx + dz * rz;
          const disc = dot * dot - len2 * (dx * dx + dz * dz - c[i + 2] ** 2);
          if (disc < 0 || dot <= 0) continue;
          const t = Math.max(0, (dot - Math.sqrt(disc)) / len2);
          if (t < best && ay + (by - ay) * t <= c[i + 3]) best = t;
        }
        const sl = this.gs.get(key); if (!sl) continue;
        for (const i of sl) {
          if (this.see[i / 6]) continue;
          const sx = s[i + 2] - s[i], sz = s[i + 3] - s[i + 1], den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) continue;
          const qx = s[i] - ax, qz = s[i + 1] - az, t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
          if (t < 0 || t >= best || u < 0 || u > 1) continue;
          const y = ay + (by - ay) * t;
          if (y >= s[i + 4] && y <= s[i + 5]) best = t;
        }
      }
    return Math.min(best, this.temporary?.ray(ax, ay, az, bx, by, bz) ?? 1);
  }
}

/** 角色所处环境的统一接口：校园和室内房间都实现它 */
export interface Space {
  collider: Collider;
  doorsNear?(x: number, z: number): readonly Door[] | undefined;
  heightAt(x: number, z: number, yRef: number, treads?: boolean): number;
  flightAt?(x: number, z: number, y: number): Flight | undefined;
  /** 狭窄楼梯随视线方向调整相机俯仰，不修改玩家设置的滚轮距离。 */
  cameraGrade?(x: number, z: number, y: number, yaw: number): number;
  ceilingAt(x: number, z: number, y: number): number;
  surfaceAt(x: number, z: number, y: number): Surf;
}

export class Campus implements Space {
  bounds!: [number, number, number, number];
  floor = 4.2;
  ground!: Poly[]; water!: Poly[];
  banks!: { p: Ring; rail: boolean }[];
  areas!: Area[]; roads!: Road[]; buildings!: Building[]; stairs!: Stair[];
  decks!: { y: number; polys: Poly[]; boxes: [number, number, number, number][]; rails: Ring[] }[];
  canopies!: { polys: Poly[]; lv: number; ly: number; n: string }[];
  columns!: [number, number, number][]; trees!: [number, number, number, number][];
  hill!: Hill; lanes!: Ring[]; points!: MapPoint[]; outline!: Ring[];
  tracks!: { name: string; mid: Ring; lanes: Ring[] }[];
  collider = new Collider();
  gn!: Float32Array; adj!: number[][]; // 导航图：节点 xyz / 邻接 [节点, 类型, ...]
  private surf!: Uint8Array; private sw = 0; private sh = 0;
  private bridgeRoads: Road[] = [];
  private byName = new Map<string, Building>();
  private nodeGrid = new Map<number, number[]>();
  private doorGrid = new Map<number, Door[]>();
  private stairGrid = new Map<number, Flight[]>();

  static async load(url: string): Promise<Campus> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`地图数据加载失败 (${res.status})`);
    const c = new Campus(); c.decode(await res.json()); return c;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private decode(d: any) {
    this.bounds = d.bounds; this.floor = d.floor;
    this.ground = polys(d.ground); this.water = polys(d.water);
    this.banks = d.banks.map((b: { p: number[]; r?: number }) => ({ p: ring(b.p), rail: !!b.r }));
    this.areas = d.areas.map((a: { k: string; p: number[][][]; n?: string; sp?: string }) => ({ kind: a.k, polys: polys(a.p), name: a.n ?? '', sport: a.sp ?? '' }));
    this.roads = d.roads.map((r: { k: string; w: number; p: number[]; x?: number; sw?: number; n?: string; bridge?: number }) => ({ bridge: !!r.bridge, kind: r.k, w: r.w / 100, pts: ring(r.p), crossing: !!r.x, sidewalk: !!r.sw, name: r.n ?? '' }));
    for (const road of this.roads) road.w = roadWidth(road);
    this.decks = d.decks.map((k: { y: number; p: number[][][]; rails: number[][] }) => { const p = polys(k.p); return { y: k.y / 100, polys: p, boxes: p.map((q) => boxOf(q[0])), rails: k.rails.map(ring) }; });
    this.stairs = d.stairs.map((s: { w: number; p: number[]; y: number[]; lib?: number }) => ({ w: s.w / 100, pts: ring(s.p), y: s.y.map((v) => v / 100), lib: !!s.lib }));
    this.canopies = d.canopies.map((c: { p: number[][][]; lv: number; ly: number; n?: string }) => ({ polys: polys(c.p), lv: c.lv, ly: c.ly, n: c.n ?? '' }));
    this.columns = d.columns.map((c: number[]) => [c[0] / 100, c[1] / 100, c[2] / 100]);
    this.trees = d.trees.map((t: number[]) => [t[0] / 100, t[1] / 100, t[2], t[3] / 100]);
    this.trees = this.trees.filter(([x, z]) => { const dx = x + 300, dz = z - 273, r = Math.hypot(dx, dz); return !(r < 17 || (r < 75 && (dx - dz) / (r * Math.SQRT2) > 0.86)); }); // 黄岗山顶留一块空地，朝东北（校园方向）开一道视野
    this.bridgeRoads = this.roads.filter(r => r.bridge && r.kind === 'primary');
    this.trees = this.trees.filter(([x, z]) => !onBridge(x, z, 1.5));
    this.hill = { ...d.hill, h: Float32Array.from(d.hill.h as number[], (v) => v / 100) };
    this.lanes = d.lanes.map(ring);
    this.tracks = d.tracks.map((t: { n: string; mid: number[]; ln: number[][] }) => ({ name: t.n, mid: ring(t.mid), lanes: t.ln.map(ring) }));
    this.points = d.points.map((p: MapPoint) => ({ ...p, x: p.x / 100, z: p.z / 100, n: p.n ?? '' }));
    this.outline = d.campus.map(ring);
    this.buildings = d.buildings.map((b: Record<string, never>) => {
      const r = b as unknown as { k: string; h: number; fh: number; lv: number; c?: number; n?: string; s?: string; sl: { y: number[]; p: number[][][] }[]; rf?: number[][][]; lg?: number[][][]; d?: number[][] };
      const slabs = r.sl.map((s) => ({ y0: s.y[0] / 100, y1: s.y[1] / 100, polys: polys(s.p) }));
      let box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
      for (const p of slabs[slabs.length - 1].polys) { const q = boxOf(p[0]); box = [Math.min(box[0], q[0]), Math.min(box[1], q[1]), Math.max(box[2], q[2]), Math.max(box[3], q[3])]; }
      const o: Building = {
        name: (r.n ?? '').replace('广东工业大学大学城校区', '').replace('广东工业大学', ''), short: r.s ?? '', kind: r.k, h: r.h / 100, fh: r.fh / 100, levels: r.lv, campus: !!r.c, slabs,
        roof: r.rf && polys(r.rf), ledge: r.lg && polys(r.lg), box, cx: (box[0] + box[2]) / 2, cz: (box[1] + box[3]) / 2,
        doors: (r.d ?? []).map((q) => ({ x: q[0] / 100, z: q[1] / 100, nx: q[2] / 1000, nz: q[3] / 1000, y: q[4] / 100 })),
      };
      if (o.campus && o.kind === 'library') fitLibrary(o);
      if (o.campus && o.kind === 'dorm') o.dorm = dormPlan(o);
      return o;
    });
    for (const b of this.buildings) {
      if (b.name && b.campus) this.byName.set(b.name, b);
      if (b.campus && b.kind==='library') {
        const [x0,z0,x1,z1]=b.box;
        this.areas.push({kind:'plaza',sport:'',name:'图书馆架空层',polys:[[
          Float32Array.of(x0-4,z0-4,x1+4.5,z0-4,x1+4.5,z1+4,x0-4,z1+4),
        ]]});
      }
      if (b.campus && b.short==='教六') {
        // 教六北侧连廊下的铺装，东面紧贴林带，南端接挑战路的步行区。
        this.areas.push({kind:'plaza',sport:'',name:'教六连廊下',polys:[[
          Float32Array.of(41.52,-308.2,51.79,-308.2,51.82,-292.31,62,-292.34,
            62,-288.88,48,-288.88,48,-295,41.56,-295),
        ]]});
      }
      if (b.dorm) this.areas.push({ kind: 'plaza', sport: '', name: b.name, polys: b.doors.map(d => entryApron(d, this.roads, this.trees)) });
    }
    // 导航图
    const n = d.graph.n as number[][]; this.gn = new Float32Array(n.length * 3); this.adj = n.map(() => []);
    n.forEach((p, i) => { this.gn.set([p[0] / 100, p[2] / 100, p[1] / 100], i * 3); const k = this.nkey(p[0] / 100, p[1] / 100); const a = this.nodeGrid.get(k); if (a) a.push(i); else this.nodeGrid.set(k, [i]); });
    for (const [a, b, w] of d.graph.e as number[][]) { this.adj[a].push(b, w); this.adj[b].push(a, w); }
    this.indexStairs(); this.buildColliders(); this.rasterSurfaces();
  }
  private nkey(x: number, z: number) { return (Math.floor(x / gridSize) + 512) * 1024 + Math.floor(z / gridSize) + 512; }

  building(name: string): Building { const b = this.byName.get(name); if (!b) throw new Error('地图里没有建筑：' + name); return b; }
  hasBuilding(name: string) { return this.byName.has(name); }

  /** 候选入口覆盖周围 9 米，骑手只需查所在格。 */
  doorsNear(x: number, z: number) { return this.doorGrid.get(this.nkey(x, z)); }

  private buildColliders() {
    const c = this.collider;
    addBridgeColliders(c);
    addLandmarkColliders(this);
    if (this.hasBuilding('图书馆')) {
      const cube = this.building('图书馆').slabs.at(-1)!;
      for (const p of cube.polys) for (const [x,z] of libraryColumns(p[0])) c.addCircle(x,z,.7,cube.y0);
    }
    for (const b of this.buildings) {
      const slabs = b.dorm ? [{ polys: b.dorm.ground, y0: 0, y1: b.fh }, { polys: b.dorm.upper, y0: b.fh, y1: b.h }] : b.slabs;
      for (const s of slabs) for (const p of s.polys) for (const r of p) c.addRing(r, s.y0, s.y1);
    }
    for (const b of this.buildings) for (const d of b.doors) {
      if (b.dorm) c.addRing(entryWall(d), 0, b.fh - FASCIA);
      const x = d.x + d.nx * .25, z = d.z + d.nz * .25;
      c.addSeg(x + d.nz * 1.4, z - d.nx * 1.4, x - d.nz * 1.4, z + d.nx * 1.4, d.y - .1, d.y + 2.8);
      const x0 = Math.floor((d.x - 9) / gridSize), x1 = Math.floor((d.x + 9) / gridSize);
      const z0 = Math.floor((d.z - 9) / gridSize), z1 = Math.floor((d.z + 9) / gridSize);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const key = this.nkey(i * gridSize, j * gridSize), doors = this.doorGrid.get(key);
        if (doors) doors.push(d);
        else this.doorGrid.set(key, [d]);
      }
    }
    for (const b of this.banks) c.addLine(b.p, -3, 1.25, true); // 跳跃最高点也不能越过湖岸
    for (const d of this.decks) for (const r of d.rails) c.addLine(r, d.y - 0.3, d.y + 1.25, true);
    for (const [x, z, y] of this.columns) c.addCircle(x, z, 0.26, y - 0.6);
    for (const [x, z, k, s] of this.trees) c.addCircle(x, z, (k === 1 ? 0.55 : 0.24) * s, this.hillAt(x, z) + (k === 2 ? 8 : 3) * s);
    for (const s of this.stairs) {
      const base = Math.min(...s.y), solid = solidStair(s);
      const runs = stairRuns(s);
      for (const [i,span] of runs.entries()) {
        const {ax,az,dx,dz,length:L,start:ya,half} = span;
        const bx=ax+dx, bz=az+dz, yb=ya+span.rise;
        const nx=-dz/L*half, nz=dx/L*half, n=Math.max(1,Math.round(L));
        if (solid && Math.max(ya,yb)>=Math.max(...s.y)-.001) {
          // 图书馆与工大广场外梯为实心基座，平台下方要挡住背墙，同时保留楼上的通道。
          const x = ya > yb ? ax : bx, z = ya > yb ? az : bz;
          c.addSeg(x - nx, z - nz, x + nx, z + nz, base - .2, Math.max(ya, yb) - .45);
        }
        for (let k = 0; k < n; k++) {
          if (!solid && n > 2 && ((i === 0 && k === 0) || (i === runs.length - 1 && k === n - 1))) continue;
          const t0 = k / n, t1 = (k + 1) / n, y = ya + (yb - ya) * (t0 + t1) * 0.5, y0 = solid || y - base < 2.1 ? base - 0.2 : y - 0.4;
          for (const e of [-1, 1]) {
            const rail = (q: number, low: number) => c.addSeg(
              ax + (bx - ax) * t0 + nx * q, az + (bz - az) * t0 + nz * q,
              ax + (bx - ax) * t1 + nx * q, az + (bz - az) * t1 + nz * q, low, y + 1.0, true);
            rail(e,y0);
            if (solid && s.w>10 && span.rise!==0 && k>0 && k<n-1) rail(e*.5,y-.2);
          }
        }
      }
    }
  }

  /** 旧存档可能落在新花坡、校名石内或拓宽后的实心楼梯下。仅在改造区重新贴地。 */
  restorePosition(x: number, y: number, z: number) {
    const safe = this.collider.temporary?.restore(x,z);
    if (safe) return safe;
    // 门厅加深前保存的位置可能在两扇门之间，沿外法线回到同一入口。
    for (const b of this.buildings) for (const d of b.doors) {
      if (!d.porch || Math.abs(y-d.y)>1.4) continue;
      const dx=x-d.x,dz=z-d.z,along=dx*d.nx+dz*d.nz;
      if (along>=0 && along<d.porch+.48 && Math.abs(dx*d.nz-dz*d.nx)<1.76) {
        const [u,v,w]=doorPoint(d);
        return {x:u,y:v,z:w};
      }
    }
    const gate = x>280 && x<383 && z>337 && z<441;
    const library = x>69 && x<198 && z>-60 && z<43;
    const crossing = onBridge(x,z) || grade(lower,x,z)!==0;
    const avenue = x>-2 && x<99 && z>-310 && z<-110;
    const admin = x>186 && x<257 && z>326 && z<381;
    const field = x>-344 && x<-215 && z>-345 && z<-163;
    if (!gate && !library && !crossing && !avenue && !admin && !field) return { x,y,z };
    if (gate) {
      const { stone,beds } = gateFootprints(this.stairs);
      if (pointInRing(x,z,stone)) z = nameStone.z+2.4;
      // 花坡最上沿与原有平台在平面上重合。先确认存档所在层，避免把楼上的人送到坡脚。
      if (this.heightAt(x,z,y)<this.floor) {
        for (const bed of beds) if (pointInRing(x,z,bed)) z = Math.max(bed[5],bed[7])+1;
      }
    }
    const at = { x,z };
    // 楼梯拓宽时仅把埋在实心梯段内的旧位置抬高。架空平台下仍能在首层行走。
    let floor = this.heightAt(x,z,y);
    if (library || gate) {
      const upper = this.heightAt(x,z,this.floor);
      if (upper>floor && this.supportAt(x,z,upper)?.solid) floor=upper;
    }
    this.collider.resolve(at,floor,.35);
    return { ...at, y:this.heightAt(at.x,at.z,floor) };
  }

  hillAt(x: number, z: number): number {
    if (z < lower.bounds[3] && z > lower.bounds[1]) return grade(lower, x, z);
    const h = this.hill, u = (x - h.x0) / h.cell, v = (z - h.z0) / h.cell, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= h.nx - 1 || j >= h.nz - 1) return 0;
    const f = u - i, g = v - j, H = h.h, k = j * h.nx + i;
    return (H[k] * (1 - f) + H[k + 1] * f) * (1 - g) + (H[k + h.nx] * (1 - f) + H[k + h.nx + 1] * f) * g;
  }
  // 身体、镜头和左右脚每帧都会多次采样高度，只查所在格的梯段。边界包含两端的接坡区。
  private indexStairs() {
    this.stairGrid.clear();
    for (const stair of this.stairs) for (const span of stairRuns(stair)) {
      const { ax,az,dx,dz,half } = span, pad = half + .85;
      const x0 = Math.floor((Math.min(ax, ax+dx) - pad) / gridSize), x1 = Math.floor((Math.max(ax, ax+dx) + pad) / gridSize);
      const z0 = Math.floor((Math.min(az, az+dz) - pad) / gridSize), z1 = Math.floor((Math.max(az, az+dz) + pad) / gridSize);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const key = this.nkey(x * gridSize, z * gridSize), cell = this.stairGrid.get(key);
        if (cell) cell.push(span);
        else this.stairGrid.set(key, [span]);
      }
    }
  }

  /** 身体和镜头走连续坡面。鞋底与接触阴影取同一支撑面上渲染出的实际踏步高度。 */
  heightAt(x: number, z: number, yRef: number, treads = false): number {
    if (onBridge(x, z) && (!underBridge(x, z) || yRef + .65 >= DECK)) return grade(upper, x, z);
    let best = this.hillAt(x, z);
    let surface = best;
    const lim = yRef + 0.65;
    for (const d of this.decks) {
      if (d.y > lim || d.y <= best) continue;
      for (let i = 0; i < d.polys.length; i++) { const b = d.boxes[i]; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pointInPoly(x, z, d.polys[i])) { best = d.y; surface = d.y + .02; break; } }
    }
    const flights = this.stairGrid.get(this.nkey(x, z));
    if (flights) for (const s of flights) {
      const t = progress(s, x, z);
      if (t < 0) continue;
      const y = s.start + s.rise * t;
      // 草坡上的梯段和坡面基本等高，仍需抬脚。平台端点则保留铺砖厚度。
      const bankStep = treads && y < 0 && y >= best - .005;
      if (y > lim || (y <= best && !bankStep)) continue;
      best = Math.max(y, best);
      if (!treads) continue;
      const k = s.rise > 0 ? Math.ceil(t * s.steps) : Math.floor(t * s.steps);
      surface = s.start + s.rise * k / s.steps;
    }
    return treads ? surface : best;
  }
  /** 只匹配脚下那一层，不能让桥下的人吸附到头顶的楼梯。 */
  flightAt(x: number, z: number, y: number) {
    const run = this.supportAt(x,z,y);
    if (run && Math.abs(run.rise)>.05) return run;
  }
  private supportAt(x: number, z: number, y: number) {
    const flights = this.stairGrid.get(this.nkey(x, z));
    if (flights) for (const s of flights) {
      const t = progress(s, x, z);
      if (t >= 0 && Math.abs(s.start + t * s.rise - y) < .035) return s;
    }
  }
  /** 头顶最近的楼板高度（没有则为无穷大），给镜头避让和雨声遮挡用 */
  ceilingAt(x: number, z: number, y: number): number {
    if (y < SOFFIT && underBridge(x, z)) return SOFFIT;
    let c = this.collider.temporary?.ceilingAt(x,z,y) ?? Infinity;
    for (const k of this.canopies) {
      const soffit = canopyHeight(k)-.35;
      if (soffit>y+1.5 && soffit<c && k.polys.some(p=>pointInPoly(x,z,p))) c=soffit;
    }
    for (const d of this.decks) {
      if (d.y < y + 1.7 || d.y > c) continue;
      for (let i = 0; i < d.polys.length; i++) { const b = d.boxes[i]; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pointInPoly(x, z, d.polys[i])) { c = d.y - 0.45; break; } }
    }
    for (const b of this.buildings) {
      if (b.dorm) {
        const soffit = Math.ceil((y + 1.5 + FASCIA) / b.fh) * b.fh - FASCIA;
        if (soffit < c && soffit < b.h && x > b.box[0] - 2 && x < b.box[2] + 2 && z > b.box[1] - 2 && z < b.box[3] + 2 &&
            b.dorm.deck.some(p => pointInPoly(x, z, p))) c = soffit;
        continue;
      }
      if (b.campus && b.ledge && (b.name==='行政楼' || b.name==='教学六号楼') &&
        x>b.box[0]-4 && x<b.box[2]+1 && z>b.box[1]-1 && z<b.box[3]+1) {
        const soffit = Math.ceil((y+1.84)/b.fh)*b.fh-.34;
        if (soffit<c && soffit<b.h && b.ledge.some(p=>pointInPoly(x,z,p))) c=soffit;
      }
      if (x < b.box[0] || x > b.box[2] || z < b.box[1] || z > b.box[3]) continue;
      for (const s of b.slabs) if (s.y0 > y + 1.5 && s.y0 < c && s.polys.some((p) => pointInPoly(x, z, p))) c = s.y0;
    }
    return c;
  }
  private rasterSurfaces() {
    const [x0, z0, x1, z1] = this.bounds; this.sw = x1 - x0; this.sh = z1 - z0;
    const cv = document.createElement('canvas'); cv.width = this.sw; cv.height = this.sh;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    const trace = (r: Ring) => { for (let i = 0; i < r.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, r[i] - x0, r[i + 1] - z0); };
    const col = (s: Surf) => { g.fillStyle = g.strokeStyle = `rgb(${s * 30},0,0)`; };
    const fill = (ps: Poly[], s: Surf) => { col(s); g.beginPath(); for (const p of ps) for (const r of p) { trace(r); g.closePath(); } g.fill('evenodd'); };
    g.fillStyle = '#000'; g.fillRect(0, 0, this.sw, this.sh);
    const A = (k: string, s: Surf) => { for (const a of this.areas) if (a.kind === k) fill(a.polys, s); };
    A('forest', Surf.Forest); A('plaza', Surf.Pave); A('apron', Surf.Pave); A('parking', Surf.Road);
    g.lineCap = g.lineJoin = 'round';
    for (const r of this.roads) {
      if (r.bridge) {
        g.save(); g.beginPath(); g.rect(0, 0, this.sw, this.sh);
        g.rect(upper.bounds[0] - x0, upper.bounds[1] - z0, upper.bounds[2] - upper.bounds[0], upper.bounds[3] - upper.bounds[1]);
        g.clip('evenodd');
      }
      col(['footway', 'pedestrian', 'cycleway', 'steps', 'path'].includes(r.kind) ? Surf.Pave : Surf.Road); g.lineWidth = r.w + 0.6; g.beginPath(); trace(r.pts); g.stroke();
      if (r.bridge) g.restore();
    }
    A('track', Surf.Track); A('pitch', Surf.Pitch); fill(this.water, Surf.Water);
    for (const b of this.buildings) {
      if (b.dorm) fill(b.dorm.deck, Surf.Pave);
      fill(b.dorm?.ground ?? b.slabs[0].polys, Surf.Building);
    }
    const px = g.getImageData(0, 0, this.sw, this.sh).data; this.surf = new Uint8Array(this.sw * this.sh);
    for (let i = 0; i < this.surf.length; i++) this.surf[i] = Math.round(px[i * 4] / 30);
  }
  groundSurface(x: number, z: number): Surf {
    const i = Math.floor(x - this.bounds[0]), j = Math.floor(z - this.bounds[1]);
    return i < 0 || j < 0 || i >= this.sw || j >= this.sh ? Surf.Building : this.surf[j * this.sw + i];
  }
  /** 新铺的停车位不再长草，也不会对车轮施加草地阻力。 */
  pave(x: number, z: number) {
    const i = Math.floor(x - this.bounds[0]), j = Math.floor(z - this.bounds[1]);
    const s = this.groundSurface(x, z);
    if (s === Surf.Grass || s === Surf.Forest) this.surf[j * this.sw + i] = Surf.Pave;
  }
  surfaceAt(x: number, z: number, y: number): Surf {
    if (onBridge(x, z) && (!underBridge(x, z) || y >= SOFFIT)) {
      // 桥面用原道路的中心线和宽度单独判定，避免覆盖桥下的地表栅格。
      for (const { pts, w } of this.bridgeRoads) for (let i = 2; i < pts.length; i += 2) {
        const a = x - pts[i-2], b = z - pts[i-1];
        const dx = pts[i] - pts[i-2], dz = pts[i+1] - pts[i-1];
        const t = clamp((a*dx + b*dz) / (dx*dx + dz*dz || 1));
        if ((a-t*dx)**2 + (b-t*dz)**2 <= w*w/4) return Surf.Road;
      }
      return Surf.Pave;
    }
    return y > 1 && this.hillAt(x, z) < y - 0.5 ? Surf.Pave : this.groundSurface(x, z);
  }

  nearestNode(x: number, z: number, y = 0, maxR = 200, allowed?: (x: number, y: number, z: number) => boolean): number {
    let best = -1, bd = maxR * maxR; const cx = Math.floor(x / gridSize), cz = Math.floor(z / gridSize);
    for (let r = 0; r <= Math.ceil(maxR / gridSize); r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (const n of this.nodeGrid.get((cx + i + 512) * 1024 + cz + j + 512) ?? []) {
          const dy = (this.gn[n * 3 + 1] - y) * 5, d = (this.gn[n * 3] - x) ** 2 + (this.gn[n * 3 + 2] - z) ** 2 + dy * dy;
          if (d < bd && (!allowed || allowed(this.gn[n * 3], this.gn[n * 3 + 1], this.gn[n * 3 + 2]))) { bd = d; best = n; }
        }
      }
      if (best >= 0 && r * gridSize > Math.sqrt(bd)) break;
    }
    return best;
  }
  private flows = new Map<number, { next: Int32Array; dist: Float32Array }>();
  /** 全图到某节点的最短路树（按需计算并缓存）：next[n] 是下一步。骑车允许缓坡、尽量走车道；taste 不同，偏爱的岔路也不同 */
  flowTo(to: number, bike = false, taste = 0) {
    const key = (to * 2 + (bike ? 1 : 0)) * 8 + taste, hit = this.flows.get(key); if (hit) return hit;
    const N = this.adj.length, g = this.gn, dist = new Float32Array(N).fill(Infinity), next = new Int32Array(N).fill(-1), hn = new Int32Array(N * 4), hd = new Float64Array(N * 4); let len = 0;
    const push = (d: number, n: number) => { let i = len++; while (i > 0) { const p = (i - 1) >> 1; if (hd[p] <= d) break; hd[i] = hd[p]; hn[i] = hn[p]; i = p; } hd[i] = d; hn[i] = n; };
    dist[to] = 0; push(0, to);
    while (len) {
      const d0 = hd[0], n = hn[0]; len--; if (len) { const d = hd[len], q = hn[len]; let i = 0; for (;;) { let m = i * 2 + 1; if (m >= len) break; if (m + 1 < len && hd[m + 1] < hd[m]) m++; if (hd[m] >= d) break; hd[i] = hd[m]; hn[i] = hn[m]; i = m; } hd[i] = d; hn[i] = q; }
      if (d0 > dist[n] + 1e-3) continue; const a = this.adj[n];
      for (let k = 0; k < a.length; k += 2) {
        const m = a[k], dx = g[m*3] - g[n*3], dy = g[m*3+1] - g[n*3+1], dz = g[m*3+2] - g[n*3+2];
        if (bike) {
          if (Math.abs(dy) > .3 && dy*dy > .01 * (dx*dx + dz*dz)) continue;
          if (g[m*3+1] > .8 && !onBridge(g[m*3], g[m*3+2])) continue;
        }
        const d = dist[n] + Math.hypot(dx, dy*1.5, dz) * (bike ? (a[k + 1] ? 1 : 1.25) : a[k + 1] ? 1.15 : 1) * (taste ? 0.8 + hash2(Math.round((g[m * 3] + g[n * 3]) / 70) + taste * 991, Math.round((g[m * 3 + 2] + g[n * 3 + 2]) / 70)) * 0.7 : 1);
        if (d < dist[m]) { dist[m] = d; next[m] = n; push(d, m); }
      }
    }
    const f = { next, dist }; this.flows.set(key, f); return f;
  }
  /** A* 步行寻路，返回 [x,y,z] 序列 */
  path(from: number, to: number): [number, number, number][] {
    if (from < 0 || to < 0) return [];
    const N = this.adj.length, g = this.gn, cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap: [number, number][] = [];
    const h = (n: number) => Math.hypot(g[n * 3] - g[to * 3], g[n * 3 + 2] - g[to * 3 + 2]);
    const push = (f: number, n: number) => { let i = heap.push([f, n]) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = i * 2 + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    cost[from] = 0; push(h(from), from);
    while (heap.length) {
      const [f, n] = pop(); if (n === to) break; if (f > cost[n] + h(n) + 1e-3) continue;
      const a = this.adj[n];
      for (let k = 0; k < a.length; k += 2) {
        const m = a[k], d = Math.hypot(g[m * 3] - g[n * 3], (g[m * 3 + 1] - g[n * 3 + 1]) * 1.5, g[m * 3 + 2] - g[n * 3 + 2]) * (a[k + 1] ? 1.15 : 1), c = cost[n] + d;
        if (c < cost[m]) { cost[m] = c; prev[m] = n; push(c + h(m), m); }
      }
    }
    if (prev[to] < 0 && from !== to) return [];
    const out: [number, number, number][] = []; for (let n = to; n >= 0; n = prev[n]) out.push([g[n * 3], g[n * 3 + 1], g[n * 3 + 2]]);
    return out.reverse();
  }
}

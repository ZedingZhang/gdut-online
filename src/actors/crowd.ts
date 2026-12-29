// 路人：按课表和饭点在宿舍、教学楼、饭堂之间流动；上下课时人和单车最多。也会坐长椅、打球。
// 离得近的用完整骨骼模型，其余交给 CrowdMesh 批量画。
import * as THREE from 'three';
import { looseBag, withoutBag } from './figure';
import { Human, buildHumanGeometry, randomLook, strideOf, type Action } from './humanoid';
import { Footing } from './footing';
import { CLIP, CrowdMesh, shadowGeometry } from './crowdmesh';
import { Avoid, passCyclists, pushRider, type Body } from './avoid';
import { BikeTrip } from './bikeTrip';
import { keepBikeOffSteps } from './bike';
import { ParkingRows, type Rack } from '../world/parking';
import { DOOR_STEP, Surf, type Campus, type Door } from '../world/campus';
import type { Props } from '../world/props';
import { SLOTS } from '../game/data';
import { clamp, damp, dampAngle, hash2, makeRng, wrapPi } from '../util/math';

const GEO = 22, CAMO = 6;
type CrowdLook = { g: THREE.BufferGeometry; h: number; lod: THREE.BufferGeometry; shadow: THREE.BufferGeometry; seated?: { g: THREE.BufferGeometry; lod: THREE.BufferGeometry; bag: THREE.BufferGeometry | null } };
const geos: CrowdLook[] = [], lods: THREE.BufferGeometry[] = [], fars: THREE.BufferGeometry[] = [];
/** 路人几何体只做一批，大家共用 */
export function crowdLooks() {
  if (!geos.length) for (let i = 0; i < GEO + CAMO; i++) {
    const l = randomLook(makeRng(i * 977 + 31), i >= GEO ? 1 : 0);
    const g = buildHumanGeometry(l, 0, false), lod = buildHumanGeometry(l, 1);
    geos.push({ g, h: l.height, lod, shadow: shadowGeometry(lod) });
    lods.push(lod);
    fars.push(buildHumanGeometry(l, 2));
  }
  return geos;
}
/** 坐下的同学不背包。网格按需拆一次，全场共用。 */
export const seatedLook = (q: CrowdLook) => (q.seated ??= { g: withoutBag(q.g), lod: withoutBag(q.lod), bag: looseBag(q.g) });
const rodGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.85, 6);
let umbGeo: THREE.BufferGeometry | null = null; const umbMats = [0x2f5a88, 0xb0303a, 0x2b2f36, 0x4f8a6a, 0xe0b84a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide }));
/** 举在右手上方的伞 */
export function umbrella(i: number) { umbGeo ??= new THREE.ConeGeometry(0.58, 0.26, 8, 1, true).translate(0, 0.13, 0); const g = new THREE.Group(), top = new THREE.Mesh(umbGeo, umbMats[i % umbMats.length]), rod = new THREE.Mesh(rodGeo, umbMats[2]); top.position.y = 0.85; rod.position.y = 0.55; top.castShadow = true; g.add(top, rod); g.position.set(-0.2, 1.05, 0.16); return g; }

const UMB = [0x2f5a88, 0xb0303a, 0x2b2f36, 0x4f8a6a, 0xe0b84a], BIKES = [0xffc725, 0xf2b632, 0x46b06a, 0xe8e8e8, 0x2f7fd6, 0xffce23, 0x23262a];

type Mode = 'off' | 'walk' | 'ride' | 'bench' | 'court';
interface Walker extends Body { k: number; s: number; rig: Rig | null; phase: number; act: Action; mode: Mode; trip: BikeTrip | null; path: number[]; i: number; lat: number; wide: number; camo: boolean; t: number; spot: number; d: number }
interface Rig { h: Human; shadow: THREE.SkinnedMesh; travel: number; w: Walker | null }
type Kind = 'dorm' | 'teach' | 'canteen' | 'library';
type Flow = [Kind, Kind, number];

const curve = (K: [number, number][], h: number) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] <= h) i++; const t = clamp((h - K[i][0]) / (K[i + 1][0] - K[i][0])); return K[i][1] + (K[i + 1][1] - K[i][1]) * t; };
/** 离上下课有多近：before 是赶去上课，after 是刚下课，都在 0~1 */
export function rush(hour: number, day: number): { before: number; after: number } {
  let before = 0, after = 0; if (day % 7 === 0 || day % 7 === 6) return { before, after };
  for (const s of SLOTS) { before = Math.max(before, curve([[s.start - 0.55, 0], [s.start - 0.3, 1], [s.start, 1], [s.start + 0.12, 0]], hour)); after = Math.max(after, curve([[s.end - 0.01, 0], [s.end + 0.02, 1], [s.end + 0.3, 1], [s.end + 0.55, 0]], hour)); }
  return { before, after };
}
/** 一天中的人流强度：平时三三两两，上下课前后涨到 1（人山人海） */
export function density(hour: number, day: number, rain: boolean) {
  const base = curve([[0, 0.02], [5.8, 0.02], [6.8, 0.12], [8, 0.2], [9, 0.13], [11.4, 0.16], [12.2, 0.34], [13, 0.18], [16, 0.17], [17.6, 0.36], [18.6, 0.28], [20, 0.18], [22, 0.2], [23, 0.08], [24, 0.02]], hour), off = day % 7 === 0 || day % 7 === 6, r = rush(hour, day);
  return Math.max((off ? base * 1.35 : base) * 0.5, r.before * 0.95, r.after) * (rain ? 0.75 : 1);
}
/** 此刻大家从哪儿往哪儿去 */
function flows(hour: number, day: number): Flow[] {
  const r = rush(hour, day), next = SLOTS.some((s) => s.start > hour && s.start - hour < 0.5), meal = (hour > 11.3 && hour < 13.1) || (hour > 16.8 && hour < 18.8);
  if (r.before > 0.25 && r.after > 0.25) return [['teach', 'teach', 6], ['teach', 'library', 1], ['teach', 'dorm', 1.5], ['dorm', 'teach', 2]]; // 课间换教室
  if (r.after > 0.1 && !next) return hour > 19.5 ? [['teach', 'dorm', 8], ['teach', 'canteen', 1], ['library', 'dorm', 1]] : [['teach', 'canteen', 5], ['teach', 'dorm', 5]];
  if (r.before > 0.1) return [['dorm', 'teach', 8], ['canteen', 'teach', 2]];
  if (meal) return [['dorm', 'canteen', 4], ['canteen', 'dorm', 4], ['library', 'canteen', 1]];
  return [['dorm', 'library', 2], ['library', 'dorm', 2], ['dorm', 'teach', 1], ['teach', 'dorm', 1], ['teach', 'library', 1], ['canteen', 'dorm', 1]];
}

export class Crowd {
  private footing = new Footing();
  private doorNodes = new Map<number, Door>();
  private parking = new Map<number, Rack[]>();
  private rows: ParkingRows;
  private waypoint = { x: 0, z: 0 };
  private rigShadows: THREE.BufferGeometry[];
  private distantShadows: THREE.BufferGeometry[];
  group = new THREE.Group(); list: Walker[] = []; private hot: Record<Kind, number[]> = { dorm: [], teach: [], canteen: [], library: [] }; private rigs: Rig[] = []; private mesh: CrowdMesh; private cool = 0; private bindT = 0; private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private n = 0; private rigN = 0; enabled = true; private frame = 0; private avoid: Avoid; private me: Body = { x: 0, y: 0, z: 0, yaw: 0, v: 0, speed: 0, mode: 'me', seed: -1, hello: 0, cap: 0, shift: 0, jam: 0, fixed: true };
  private bounds = new THREE.Sphere();
  private readonly lanes: Float32Array;
  visitors: Body[] = [];
  constructor(private c: Campus, private props: Props, max: number, rigMax: number,
      managedDoors: readonly Door[] = [], visitors=0) {
    this.rows = new ParkingRows(props.racks);
    // 教四门前的校道路口和门厅重叠。把路过的车流、人流引到门垫外沿，
    // 保留玩家导航和进楼住户使用的原始路网及节点编号。
    this.lanes=managedDoors.length ? c.gn.slice() : c.gn;
    for (const d of managedDoors) {
      const edge=(d.porch ?? 0)+4.55;
      for (let i=0;i<this.lanes.length;i+=3) {
        if (Math.abs(this.lanes[i+1]-d.y)>1) continue;
        const x=this.lanes[i]-d.x, z=this.lanes[i+2]-d.z;
        const out=x*d.nx+z*d.nz;
        if (out<0 || out>=edge || Math.abs(x*d.nz-z*d.nx)>4) continue;
        this.lanes[i]+=d.nx*(edge-out);
        this.lanes[i+2]+=d.nz*(edge-out);
      }
    }
    const L = crowdLooks(), kind = (k: string): Kind | null => (k === 'eng' || k === 'teach' ? 'teach' : k === 'dorm' || k === 'canteen' || k === 'library' ? k : null);
    for (const b of c.buildings) {
      const k = kind(b.kind); if (!k || !b.campus) continue;
      for (const d of b.doors) {
        // 有常驻住户通行的门不能再作为临时人群的生成或回收点。
        if (managedDoors.includes(d)) continue;
        const x = d.x + d.nx * 1.5, z = d.z + d.nz * 1.5, n = c.nearestNode(x, z, d.y, 30);
        if (n < 0) continue;
        this.doorNodes.set(n, d);
        const rows = props.racks.filter(r => r.door === d);
        const distance = (r: Rack) => Math.hypot(r.x - d.x, r.z - d.z);
        this.parking.set(n, rows.sort((a, b) => distance(a) - distance(b)));
        for (let i = b.kind === 'teach' ? 2 : 1; i > 0; i--) this.hot[k].push(n);
      }
    }
    this.rigShadows = L.map(look => look.shadow);
    this.distantShadows = fars.map(shadowGeometry);
    const caps = L.map(() => 0); this.avoid = new Avoid(max + visitors + 1);
    for (let i = 0; i < max; i++) { const camo = i % 7 === 3, k = camo ? GEO + (Math.floor(i / 7) % CAMO) : (i * 7) % GEO; caps[k]++; this.list.push({ k, s: L[k].h * (0.97 + hash2(i, 5) * 0.06), rig: null, phase: hash2(i, 8) * 6.28, act: 'move', mode: 'off', trip: null, path: [], i: 0, x: 0, y: 0, z: 0, yaw: 0, speed: 1.4, v: 0, lat: 0.5, wide: 1, camo, seed: i, t: 0, hello: 0, spot: -1, d: 0, cap: 9, shift: 0, jam: 0 }); }
    for (let i = 0; i < rigMax; i++) {
      const h = new Human(L[i % GEO].g, 1);
      const shadow = h.attachShadow(this.rigShadows[i % GEO]);
      h.group.visible = false; this.group.add(h.group);
      this.rigs.push({ h, shadow, travel: 0, w: null });
    }
    this.mesh = new CrowdMesh(lods, fars, caps, max, rigMax, L[0].g); this.group.add(this.mesh.group);
  }
  setMax(n: number, rigs: number) { this.n = Math.min(n, this.list.length); this.rigN = Math.min(rigs, this.rigs.length); this.list.forEach((w, i) => { if (i >= this.n) this.off(w); }); this.rigs.forEach((r, i) => { if (i >= this.rigN && r.w) { if (r.w.mode === 'bench' || r.w.mode === 'court') this.off(r.w); else this.unbind(r.w); } }); }
  private off(w: Walker) {
    w.trip?.cancel(); w.trip = null; w.fixed = false;
    this.unbind(w); w.mode = 'off'; w.spot = -1; w.hello = 0;
  }
  clear() { this.list.forEach((w) => this.off(w)); }

  // ---------------------------------------------------------------- 骨骼模型的借还
  private unbind(w: Walker) { const r = w.rig; if (!r) return; w.phase = w.mode === 'ride' ? r.h.pedal : r.h.phase; r.h.group.visible = false; r.w = null; w.rig = null; }
  private bind(w: Walker): boolean {
    let r: Rig | undefined; for (let i = 0; i < this.rigN; i++) if (!this.rigs[i].w) { r = this.rigs[i]; break; } if (!r) return false;
    r.w = w; w.rig = r; const h = r.h; h.mesh.geometry = geos[w.k].g; r.shadow.geometry = this.rigShadows[w.k]; h.group.scale.setScalar(w.s); h.action = w.act; h.hold = 0; h.lookYaw = 0; h.phase = h.pedal = w.phase; h.group.visible = true;
    r.travel = 0;
    h.resetMotion(w.v);
    // 预热平滑器时退回半秒的相位，使切换当帧的支撑脚与实例动画一致。
    h.phase -= w.v * Math.PI / (w.s * strideOf(w.v));
    h.update(0.5, w.v); h.phase = h.pedal = w.phase; return true;
  }
  /** 把有限的骨骼模型分给离玩家最近的人 */
  private assign() {
    const near = this.list.filter((w) => (w.mode === 'walk' || w.mode === 'ride') && w.d < (w.rig ? 17 : 13)).sort((a, b) => a.d - (a.rig ? 2 : 0) - b.d + (b.rig ? 2 : 0)); let fixed = 0; for (let i = 0; i < this.rigN; i++) { const m = this.rigs[i].w?.mode; if (m === 'bench' || m === 'court') fixed++; }
    const keep = new Set(near.slice(0, Math.max(0, this.rigN - fixed))); for (const w of this.list) if (w.rig && (w.mode === 'walk' || w.mode === 'ride') && !keep.has(w)) this.unbind(w); for (const w of keep) if (!w.rig) this.bind(w);
  }

  // ---------------------------------------------------------------- 出现
  private rest(w: Walker, px: number, pz: number, hour: number): boolean {
    const r = Math.random, cnt = (m: Mode) => this.list.reduce((a, o) => a + (o.mode === m ? 1 : 0), 0), lim = Math.floor(this.rigN * 0.22);
    if (hour > 7 && hour < 22 && r() < 0.16 && cnt('bench') < lim) { const bs = this.props.benches; for (let t = 0; t < 12; t++) { const i = Math.floor(r() * bs.length), b = bs[i], d = Math.hypot(b.x - px, b.z - pz); if (d < 28 || d > 95 || this.list.some((o) => o.spot === i && o.mode === 'bench')) continue; Object.assign(w, { mode: 'bench', spot: i, x: b.x, y: b.y, z: b.z, yaw: b.rot, v: 0, act: r() < 0.4 ? 'read' : 'sit' }); if (!this.bind(w)) { this.off(w); return false; } const h = w.rig!.h; h.seatY = 0.45; h.group.position.set(b.x, b.y, b.z); h.group.rotation.set(0, b.rot, 0); h.update(0.5, 0); return true; } }
    if (hour > 15.5 && hour < 22.2 && !w.camo && r() < 0.3 && cnt('court') < lim) { const hs = this.props.hoops; for (let t = 0; t < 10; t++) { const i = Math.floor(r() * hs.length), h = hs[i], d = Math.hypot(h.x - px, h.z - pz); if (d < 24 || d > 95 || this.list.filter((o) => o.spot === i && o.mode === 'court').length >= 3) continue; const a = (r() - 0.5) * 2, q = 2.5 + r() * 3.5, x = h.x + h.dx * q + h.dz * a * 2.2, z = h.z + h.dz * q - h.dx * a * 2.2; Object.assign(w, { mode: 'court', spot: i, x, z, y: 0, v: 0, yaw: Math.atan2(h.x - x, h.z - z), t: r() * 4, act: 'move' }); if (!this.bind(w)) { this.off(w); return false; } return true; } }
    return false;
  }
  private access(door: number, take: boolean) {
    return this.parking.get(door)?.find(r => r.slots.some(s => !s.reserved && !!s.bike === take))?.access ?? -1;
  }
  /** 取一条从某栋楼到另一栋楼、且经过玩家附近的路线；没有就在附近随便走走 */
  private route(px: number, pz: number, first: boolean, fl: Flow[], bike: boolean, peak: number): { path: number[]; at: number } | null {
    const g = this.lanes, r = Math.random, by = r() < peak * 0.85 ? 26 : 999; let sum = 0; for (const f of fl) sum += f[2]; // 高峰时大多数人会从玩家身边经过
    for (let t = 0; t < 16; t++) {
      let q = r() * sum, f = fl[0]; for (const e of fl) { f = e; if ((q -= e[2]) <= 0) break; }
      const A = this.hot[f[0]], C = this.hot[f[1]]; if (!A.length || !C.length) continue;
      const a = A[Math.floor(r() * A.length)], b = C[Math.floor(r() * C.length)];
      const from = bike ? this.access(a, true) : a, to = bike ? this.access(b, false) : b;
      if (a === b || from < 0 || to < 0 || from === to) continue;
      const tree = this.c.flowTo(to, bike, Math.floor(r() * (bike ? 6 : 3))), len = tree.dist[from]; if (len > 1500 || len < 40) continue;
      let pass = 999, last = 0; const reach = t < 12 ? by : 999, path: number[] = [], ok: number[] = []; for (let n = from; n >= 0 && path.length < 900; n = tree.next[n]) {
        const d = Math.hypot(g[n * 3] - px, g[n * 3 + 2] - pz), i = path.length; path.push(n); if (d < pass) { pass = d; last = i; } if (d > 120 || tree.next[n] < 0) continue;
        if (first ? d > 3 : i === 0 ? d > 9 : d > 95 || (d > (bike ? 32 : 45) && !this.seen(n))) ok.push(i); // 平时只从楼门口、远处或镜头外冒出来
      }
      if (ok[ok.length-1] === path.length-1) ok.pop(); // 长路径截断时，起点仍要有下一段。
      if (pass > reach) continue; if (reach < 999 && !first) { while (ok.length > 1 && ok[ok.length - 1] > last) ok.pop(); } // 走向玩家，而不是背离
      if (!ok.length || path[path.length - 1] !== to) continue;
      let at: number;
      if (first) {
        // 首次进入场景时按路段长度投放。弯道的 OSM 节点非常密，逐节点等概率会使单车扎堆。
        let total = 0;
        const ends = ok.map(i => {
          const a = path[i]*3, b = path[i+1]*3;
          total += Math.min(32, Math.hypot(g[b]-g[a],g[b+2]-g[a+2]));
          return total;
        });
        const sample = r()*total;
        at = ok[ends.findIndex(d => d>=sample)];
      } else at = ok[0] === 0 && r() < 0.6 ? 0 : ok[Math.floor(r() * ok.length)];
      if (bike) {
        // 路途中刷新的骑手已经有车；从楼里出发的同学必须先走到车位取车。
        if (!first && !at) {
          const distance = Math.hypot(g[a*3] - px, g[a*3+2] - pz);
          if (distance < 4.5 || distance > 120) continue;
          path.unshift(a);
        }
        path.push(b);
      }
      return { path, at };
    }
    if (r() > 0.35) return null; const near: number[] = []; for (let i = 0; i < g.length / 3; i++) { const d = Math.hypot(g[i * 3] - px, g[i * 3 + 2] - pz); if (d < 100 && d > (first ? 10 : 45) && (!bike || g[i * 3 + 1] < 0.8)) near.push(i); } if (!near.length) return null;
    const n = near[Math.floor(r() * near.length)]; if (!first && this.seen(n)) return null;
    const all = [...this.hot.dorm, ...this.hot.teach, ...this.hot.canteen], b = all[Math.floor(r() * all.length)], to = bike ? this.access(b, false) : b;
    if (to < 0 || (bike && this.doorNodes.has(n))) return null;
    const tree = this.c.flowTo(to, bike); if (!Number.isFinite(tree.dist[n]) || tree.next[n] < 0) return null;
    const path: number[] = [];
    for (let k = n; k >= 0 && path.length < 200; k = tree.next[k]) path.push(k);
    if (path[path.length - 1] !== to) return null;
    if (bike) path.push(b);
    return { path, at: 0 };
  }
  private seen(n: number) { const g = this.lanes; return this.frustum.containsPoint(this.v.set(g[n * 3], g[n * 3 + 1] + 1, g[n * 3 + 2])); }
  private v = new THREE.Vector3();
  private place(w: Walker, px: number, pz: number, first: boolean, hour: number, day: number, rain: boolean, foot = false): boolean {
    const r = Math.random, k = rush(hour, day), peak = Math.max(k.before, k.after); if (!rain && r() > peak * 0.8 && this.rest(w, px, pz, hour)) return true;
    let on = 0, bikes = 0; for (const q of this.list) if (q.mode === 'walk') on++; else if (q.mode === 'ride') bikes++; const part = rain ? 0.12 : 0.22 + peak * 0.36, ride = !foot && !w.camo && r() < (on + bikes < 20 ? part * 1.15 : bikes < part * (on + bikes) ? 0.98 : 0.1), // 盯着比例补，门口挤也不会只剩走路的
      fl = flows(hour, day); const no = () => ride && this.place(w, px, pz, first, hour, day, rain, true); let rt = this.route(px, pz, first, fl, ride, peak); if (!rt) return no(); // 单车没处出现就改成走路，名额不空着
    const late = k.before > 0 && SLOTS.some((s) => hour > s.start - 0.1 && hour < s.start + 0.15), run = !ride && r() < (late ? 0.4 : 0.03);
    let fraction: number;
    for (let t = 0; ; t++) { // 门口还有人没走开，就换个地方出现
      fraction = first || rt.at > 0 ? r() : 0;
      if (!this.start(w, rt.path, rt.at, fraction, ride ? 'ride' : 'walk', ride ? 3.6 + r() * 1.6 + (late ? 0.8 : 0) : run ? 2.9 + r() * 0.9 : 1.15 + r() * 0.5, r())) return no();
      this.side(w);
      if (!this.taken(w)) break;
      this.off(w);
      if (t >= (first ? 3 : 10)) return no();
      rt = this.route(px, pz, first, fl, ride, peak); if (!rt) return no();
    }
    if (!ride && !run && !rain && r() < .13) w.act = 'phone';
    if (!run && r() < .4) {
      const o = this.list.find((q, i) => i < this.n && q.mode === 'off');
      if (o && !(ride && o.camo) && this.start(o, w.path, w.i - 1, fraction, ride ? 'ride' : 'walk',
        w.trip?.speed ?? w.speed, w.lat > .5 ? w.lat - .5 : w.lat + .5)) {
        this.side(o);
        if (this.taken(o,w)) this.off(o);
      }
    }
    return true;
  }
  private start(w: Walker, path: number[], at: number, t: number, mode: 'walk' | 'ride', speed: number, lat: number) {
    if (mode === 'ride') {
      const from = at === 0 ? this.parking.get(path[0]) : undefined;
      const to = this.parking.get(path[path.length - 1]);
      if (!to) return false;
      w.trip = BikeTrip.book(from, to, path, speed, { color: BIKES[w.seed % BIKES.length], scale: w.s });
      if (!w.trip) return false;
      if (from) { mode = 'walk'; speed = 1.25 + lat * .35; t = 0; }
    }
    w.act = mode === 'ride' ? 'ride' : 'move';
    const g = this.lanes, a = path[at], b = path[Math.min(at + 1, path.length - 1)]; w.mode = mode; w.path = path; w.i = at + 1; w.x = g[a * 3] + (g[b * 3] - g[a * 3]) * t; w.y = g[a * 3 + 1] + (g[b * 3 + 1] - g[a * 3 + 1]) * t; w.z = g[a * 3 + 2] + (g[b * 3 + 2] - g[a * 3 + 2]) * t; w.yaw = Math.atan2(g[b * 3] - g[a * 3], g[b * 3 + 2] - g[a * 3 + 2]); w.speed = w.v = speed; w.lat = lat; w.hello = w.shift = w.jam = 0; w.d = 99; this.measure(w);
    return true;
  }
  /** 走在车行道上可以散开，人行道和楼梯上靠拢 */
  private measure(w: Walker) { const g = this.lanes, a = w.path[w.i - 1], b = w.path[Math.min(w.i, w.path.length - 1)], y = Math.max(g[a * 3 + 1], g[b * 3 + 1]); w.wide = y < 0.8 && this.c.groundSurface((g[a * 3] + g[b * 3]) / 2, (g[a * 3 + 2] + g[b * 3 + 2]) / 2) === Surf.Road ? 2.3 : Math.abs(g[a * 3 + 1] - g[b * 3 + 1]) > 0.3 ? 1 : 1.9; }
  /** 离路中线多远（靠右为正）：单车走内侧，行人走外侧 */
  private offset(w: Walker) {
    const road = w.wide > 2, tight = w.wide < 1.2, o = w.mode === 'ride' ? (road ? 0.45 + w.lat * 1.35 : 0.4 + w.lat * 0.7) : tight ? w.lat : road ? 1.7 + w.lat : 1.05 + w.lat * 1.15;
    const lane = clamp(o + w.shift, 0.1, tight ? 1.1 : w.wide + 0.7);
    // 出门的第一段可能几乎平行于外墙，直接套用道路偏移会把人生成在玻璃门内。
    const door = w.i === 1 && this.doorNodes.get(w.path[0]);
    if (!door) return lane;
    const out = (w.x - door.x) * door.nx + (w.z - door.z) * door.nz;
    const start = (w.lat - .5) * 1.2;
    return start + (lane - start) * clamp((out - DOOR_STEP.front) / 3);
  }
  private side(w: Walker) {
    const o = this.offset(w); w.x -= Math.cos(w.yaw) * o; w.z += Math.sin(w.yaw) * o;
    this.clearance(w);
  }
  private clearance(w: Walker) {
    this.rows.avoid(w, w.mode === 'ride');
    if (w.mode === 'ride') keepBikeOffSteps(this.c, w, w.y, w.yaw, w.trip!.bike.scale);
  }
  private taken(w: Walker, companion?: Walker) {
    const occupied = (q: Body) => q !== w && q !== companion && (q.mode === 'walk' || q.mode === 'ride') && Math.abs(q.y - w.y) < 1 &&
      Math.hypot(q.x - w.x, q.z - w.z) < (w.mode === 'ride' ? 1 : .55) + (q.mode === 'ride' ? .8 : 0);
    return this.visitors.some(occupied) || this.list.some(occupied);
  }
  private moving: Body[] = [];
  private bodies(px: number, py: number, pz: number): Body[] {
    this.moving.length = 0;
    for (const w of this.list) if (w.mode === 'walk' || w.mode === 'ride') {
      this.moving.push(w);
    }
    for (const v of this.visitors) this.moving.push(v);
    this.me.x = px; this.me.y = py; this.me.z = pz;
    this.moving.push(this.me);
    return this.moving;
  }
  /** 重新铺满玩家周围（传送、睡醒之后） */
  populate(px: number, pz: number, hour: number, day: number, rain: boolean) { this.clear(); const k = Math.round(this.n * density(hour, day, rain) * 0.85); let on = 0; for (let i = 0; i < k * 2 && on < k; i++) { const w = this.list[(i * 7) % this.n]; if (w.mode === 'off') this.place(w, px, pz, true, hour, day, rain); if (i % 8 === 7) on = this.count(); } this.avoid.begin(this.bodies(px, 0, pz)); this.avoid.settle(40, 3); for (const w of this.list) w.d = Math.hypot(w.x - px, w.z - pz); this.assign(); }
  count() { let n = 0; for (const w of this.list) if (w.mode !== 'off') n++; return n; }

  private followPath(w: Walker, dt: number, dx: number, dz: number, ms: number, mc: number) {
    const g = this.lanes, m = this.me, py = m.y;
    // 沿路线走，靠右；避开玩家
    const door = w.i === w.path.length - 1 ? this.doorNodes.get(w.path[w.i]) : undefined;
    const a = w.path[w.i - 1] * 3, b = w.path[w.i] * 3, sx = g[b] - g[a], sz = g[b + 2] - g[a + 2];
    const L = Math.hypot(sx, sz) || 1, steep = Math.abs(g[b + 1] - g[a + 1]) > 0.3;
    const merge = w.trip && w.i === w.path.length - 2;
    let tx: number, tz: number;
    if (door) {
      // 进楼必须步行到门前。两扇门均可通行，玩家站在门中间时从旁边进。
      const x = w.x - door.x, z = w.z - door.z, out = x * door.nx + z * door.nz;
      const side = x * door.nz - z * door.nx;
      if (w.mode === 'walk' && Math.abs(w.y - door.y) < 1.5 && Math.abs(side) < 1.25 && out >= 0 && out <= DOOR_STEP.front) {
        return false;
      }
      const lane = (w.lat - .5) * 1.2;
      tx = door.nx * .7 + door.nz * lane - x;
      tz = door.nz * .7 - door.nx * lane - z;
    } else {
      // 进入停车区前逐渐回到接入点，避免沿车道偏移抄近路擦过树干。
      const o = this.offset(w) * (merge ? clamp((Math.hypot(w.x - g[b], w.z - g[b + 2]) - 1) / 6) : 1);
      tx = g[b] - (sz / L) * o - w.x; tz = g[b + 2] + (sx / L) * o - w.z;
    }
    let tl = Math.hypot(tx, tz);
    const near = steep || g[b + 1] > 0.8 ? 0.5 : w.jam > 1.5 ? 5 : w.cap < w.speed * 0.8 ? 2.6 : 0.9;
    const reach = merge && w.jam < 1.5 ? .45 : Math.max(near, w.v * .2);
    if (!door && (tl < reach || (w.x - g[a]) * sx + (w.z - g[a + 2]) * sz > L * L)) {
      if (++w.i >= w.path.length) return false;
      this.measure(w);
    }
    const target = this.waypoint;
    target.x = w.x + tx; target.z = w.z + tz;
    this.rows.avoid(w, w.mode === 'ride', target);
    tx = target.x - w.x; tz = target.z - w.z;
    tl = Math.hypot(tx, tz);
    const q = m.mode === 'ride' ? clamp(dx * ms + dz * mc, -0.65, 0.65) : 0, ex = dx - ms * q, ez = dz - mc * q, e = Math.hypot(ex, ez); // 玩家骑车时，按离车身最近的地方算
    if (e < 2.4 && Math.abs(w.y - py) < 1.5) { const f = (2.4 - e) * (door && w.mode === 'walk' ? .4 : .9); tx += (ex / (e || 1)) * f + (-tz / (tl || 1)) * f * 0.6; tz += (ez / (e || 1)) * f + (tx / (tl || 1)) * f * 0.6; }
    const block = e < (w.mode === 'ride' ? 1.2 : 0.75) && -ex * Math.sin(w.yaw) - ez * Math.cos(w.yaw) > e * 0.7 && Math.abs(w.y - py) < 1.5 && w.jam < 2, /* 玩家挡在正前方才停；挡久了就绕 */ dir = Math.atan2(tx, tz); w.yaw = dampAngle(w.yaw, dir, w.mode === 'ride' ? 3.5 : 6, dt); { const to = block ? 0 : Math.min(w.cap, w.speed * (steep ? 0.75 : 1)); w.v = damp(w.v, to, to < w.v ? 9 : 2.5, dt); } w.x += Math.sin(w.yaw) * w.v * dt; w.z += Math.cos(w.yaw) * w.v * dt;
    if (steep || g[b + 1] > .8) {
      const l = ((w.x - g[a]) * -sz + (w.z - g[a + 2]) * sx) / L;
      let over = l - clamp(l, -1.5, 1.5);
      // 楼梯和连廊有栏杆，桥下坡道却是宽路。弯前已经切到下一段路线时逐步并线。
      if (Math.min(g[a + 1], g[b + 1]) < -.05) over = clamp(over, -1.5 * dt, 1.5 * dt);
      w.x += (sz / L) * over;
      w.z -= (sx / L) * over;
    }
    const t = clamp(((w.x - g[a]) * sx + (w.z - g[a + 2]) * sz) / (L * L));
    const yy = g[a + 1] + (g[b + 1] - g[a + 1]) * t;
    // 近处脚底与台阶同帧对齐。只在远处用插值代替地形采样。
    const ground = w.rig ? this.c.heightAt(w.x, w.z, yy + .1) : yy;
    w.y = w.rig && Math.abs(ground - yy) < .7 ? ground : damp(w.y, yy, 14, dt);
    if (Math.abs(w.y - yy) > 1.2) w.y = yy;
    passCyclists(w,this.visitors,dt);
    this.clearance(w);
    return true;
  }

  /** 告诉路人玩家是走路还是骑车、朝哪边、多快 */
  setPlayer(yaw: number, v: number, riding: boolean) { const m = this.me; m.yaw = yaw; m.v = m.speed = v; m.mode = riding ? 'ride' : 'me'; }
  update(dt: number, px: number, py: number, pz: number, cam: THREE.Camera, hour: number, day: number, rain: boolean, light: THREE.Vector3) {
    if (!this.enabled) return; this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const want = Math.round(this.n * density(hour, day, rain)); let on = this.count();
    this.cool -= dt; if (on < want && this.cool <= 0) { this.cool = 0.05; for (let q = on < want * 0.7 ? 4 : 2; q > 0; q--) { const w = this.list.find((o, i) => i < this.n && o.mode === 'off'); if (w) this.place(w, px, pz, false, hour, day, rain); } }
    this.bindT -= dt; if (this.bindT <= 0) { this.bindT = 0.2; this.assign(); } this.mesh.begin(); this.avoid.begin(this.bodies(px, py, pz)); this.avoid.steer(dt); this.avoid.settle(4, 1.6 * dt);
    const m = this.me, ms = Math.sin(m.yaw), mc = Math.cos(m.yaw);
    // 把身高（含伞）投到地面上，包围球沿阴影方向延伸。正午不再绘制整圈屏外路人。
    const k = 1.16/Math.max(.12,light.y), shadowX = -light.x*k, shadowZ = -light.z*k;
    const shadowRadius = 2+Math.hypot(shadowX,shadowZ);
    for (const w of this.list) {
      if (w.mode === 'off') continue; const dx = w.x - px, dz = w.z - pz, d = (w.d = Math.hypot(dx, dz)), rig = w.rig; if (d > 125 || (on > want + 2 && d > 60 && !this.frustum.containsPoint(this.v.set(w.x, w.y + 1, w.z)))) { this.off(w); on--; continue; }
      w.hello = Math.max(0, w.hello - dt); w.t += dt; const lod = d > 55 ? 3 : d > 32 ? 2 : 1;
      if (rig) {
        // 保留完整的动作和交互，只按镜头距离切换网格。两个阈值避免临界处反复切换。
        const m = rig.h.mesh, full = geos[w.k].g;
        const dist2 = this.v.set(w.x, w.y + 1, w.z).distanceToSquared(cam.position);
        m.geometry = dist2 < (m.geometry === full ? 8.8 ** 2 : 7.2 ** 2) ? full : lods[w.k];
        rig.shadow.geometry = m.geometry===full ? this.rigShadows[w.k] : this.distantShadows[w.k];
      }
      if (w.mode === 'bench') { const h = rig!.h; if (d < 60) { h.lookYaw = d < 4 ? clamp(Math.atan2(-dx, -dz) - w.yaw, -0.9, 0.9) : 0; h.update(dt, 0); } if (rain || hour > 22.5) this.off(w); continue; }
      if (w.mode === 'court') { const h = rig!.h, p = w.t % 4.2; h.action = p < 0.35 ? 'holdBall' : p < 1 ? 'shoot' : p < 1.45 ? 'release' : 'move'; h.group.position.set(w.x, w.y, w.z); h.group.rotation.y = w.yaw; if (d < 70) h.update(dt, 0); if (rain || hour > 22.4) this.off(w); continue; }
      // 屏外仍按路线走、避让和推进动作，只省去实例提交。近景留出斜照时影子的余量。
      const far = d > 58;
      this.bounds.center.set(w.x+(far ? 0 : shadowX), w.y + 1, w.z+(far ? 0 : shadowZ));
      this.bounds.radius = far ? 1.9 : shadowRadius;
      const visible = this.frustum.intersectsSphere(this.bounds);
      if (rig) rig.h.group.visible = visible;
      if (w.hello > 0 && rig) { w.v = damp(w.v, 0, 10, dt); w.yaw = dampAngle(w.yaw, Math.atan2(-dx, -dz), 7, dt); rig.h.action = 'wave'; rig.h.update(dt, 0); rig.h.group.position.set(w.x, w.y, w.z); rig.h.group.rotation.y = w.yaw; if (w.hello - dt <= 0) rig.h.action = w.act; continue; }
      const lastHeading = w.yaw;
      if (!w.trip?.step(w, dt, this.lanes) && !this.followPath(w, dt, dx, dz, ms, mc)) {
        this.off(w); on--; continue;
      }
      const um = visible && rain && w.mode === 'walk' && !w.fixed && w.seed % 5 !== 0 && this.c.ceilingAt(w.x, w.z, w.y) === Infinity; if (um) this.mesh.addUmbrella(w.x, w.y, w.z, w.yaw, w.s, UMB[w.seed % UMB.length]); if (rig) rig.h.hold = um ? 1 : 0;
      if (rig) {
        const h = rig.h;
        h.group.position.set(w.x, w.y, w.z); h.group.rotation.y = w.yaw;
        h.yawRate = dt > 0 ? wrapPi(w.yaw - lastHeading) / dt : 0;
        if (w.mode === 'ride') {
          const bike = w.trip!.bike;
          const travel = w.v * dt / bike.scale * (w.trip!.phase === 'reverse' ? -1 : 1);
          if (travel > 0) h.pedal += travel * 1.35;
          rig.travel += travel;
          if (visible) this.mesh.addRiderBike(w.x, w.y, w.z, w.yaw, bike.scale, bike.color, h.pedal, rig.travel);
        }
        if ((this.frame + w.seed) % lod === 0) {
          const probe = w.mode === 'walk' && (w.wide < 1.2 || w.y > 0) ? this.footing.sample(this.c, w, w.yaw, w.s) : undefined;
          h.update(dt * lod, w.v, probe, w.trip?.stepAcross(w));
        }
      }
      else { const ride = w.mode === 'ride'; w.phase = (w.phase + (ride ? w.v * dt * 1.35 / w.s : (w.v / (w.s * strideOf(w.v))) * Math.PI * 2 * dt)) % (Math.PI * 2); if (!visible) continue; this.mesh.person(w.k, far, w.x, w.y, w.z, w.yaw, w.s, ride ? CLIP.ride : um ? CLIP.umbrella : w.v > 2.4 ? CLIP.run : w.act === 'phone' ? CLIP.phone : CLIP.walk, w.phase); if (ride) this.mesh.addBike(far, w.x, w.y, w.z, w.yaw, w.trip!.bike.scale, w.trip!.bike.color); }
    }
    this.mesh.end(); this.frame++;
  }
  /** 离玩家最近、可以搭话的人 */
  nearest(x: number, y: number, z: number, r: number): Walker | null { let b: Walker | null = null, bd = r; for (const w of this.list) { if (w.mode === 'off' || w.trip || Math.abs(w.y - y) > 1.2) continue; const d = Math.hypot(w.x - x, w.z - z); if (d < bd) { bd = d; b = w; } } return b; }
  collide(p: { x: number; z: number }, y: number, r: number, yaw: number, riding: boolean) { for (const w of this.list) { if (w.mode === 'off' || Math.abs(w.y - y) > 1.3) continue; const dx = p.x - w.x, dz = p.z - w.z; if (dx * dx + dz * dz > 4) continue; if (riding) { pushRider(p, yaw, w); continue; } const d = Math.hypot(dx, dz), R = r + 0.22; if (d < R && d > 1e-3) { p.x += (dx / d) * (R - d) * 0.5; p.z += (dz / d) * (R - d) * 0.5; } } }
}
export type { Walker };
export const idleActs: Action[] = ['move', 'talk', 'phone'];

// 人群避让：先看前方，跟车减速、错身让路；再把仍然挨着的人和车推开。
// 行人按圆、单车按车身长度的胶囊来算，所以车不会骑进别人的车里。
import { clamp, damp } from '../util/math';

export interface Body {
  x: number; y: number; z: number; yaw: number; v: number; speed: number; mode: string; seed: number; hello: number;
  /** 本帧允许的最高速度 / 为错身而偏离原路线的距离（右为正）/ 被堵住多久 */
  cap: number; shift: number; jam: number;
  /** 玩家自己：别人要让开，但不会被人群推着走 */
  fixed?: boolean;
}
const CELL = 2.2, HN = 4096, HALF = 0.65, R = 0.25; // HALF 是前后轮心到车身中心的距离，R 是人和车的半宽
const PAD = (CELL - 2 * (HALF + R)) * .5; // 0.2 米，两台单车相向移动也不会越出一圈邻格

let NX = 0, NZ = 0;
/** 两个人（或两辆车）最近处的距离，方向从 b 指向 a，写进 NX/NZ */
function gapOf(dx: number, dz: number, sa: number, ca: number, ha: number, sb: number, cb: number, hb: number) {
  let u = 0, v = 0;
  if (!ha) v = clamp(dx * sb + dz * cb, -hb, hb);
  else if (!hb) u = clamp(-dx * sa - dz * ca, -ha, ha);
  else {
    // 先求两条轴线的交点，再限制到前后轮之间。若交点超出另一辆车，
    // 把最近的轮心再投影回来。近乎平行时也能得到对称的车身间距。
    const det = sa * cb - ca * sb;
    u = clamp(Math.abs(det) > 1e-7 ? (dz * sb - dx * cb) / det : -dx * sa - dz * ca, -ha, ha);
    v = clamp((dx + sa * u) * sb + (dz + ca * u) * cb, -hb, hb);
    u = clamp((sb * v - dx) * sa + (cb * v - dz) * ca, -ha, ha);
  }
  NX = dx + sa * u - sb * v; NZ = dz + ca * u - cb * v; return Math.hypot(NX, NZ);
}
/** 用两轮间的线段量距离，迎面单车可以并排错身，不能让前轮穿过行人。 */
export function bodyGap(a: {x:number; z:number}, yaw: number, riding: boolean,
  b: {x:number; z:number}, facing=0, bike=false) {
  return gapOf(a.x-b.x,a.z-b.z,Math.sin(yaw),Math.cos(yaw),riding?HALF:0,
    Math.sin(facing),Math.cos(facing),bike?HALF:0);
}
/** 玩家可以步行或骑车。根据最近轮轴段修正位置，车头车尾也参与碰撞。 */
export function pushBody(p: {x:number; z:number}, yaw:number | undefined, b:{x:number; z:number},
  facing:number | undefined, gap:number) {
  const d=bodyGap(p,yaw ?? 0,yaw!==undefined,b,facing,facing!==undefined);
  if (d>=gap || d<1e-4) return;
  p.x+=NX*(gap/d-1);
  p.z+=NZ*(gap/d-1);
}
/** 把骑车的玩家（位置 p、朝向 yaw）从某个人或某辆车里推出来 */
export function pushRider(p: { x: number; z: number }, yaw: number, b: { x: number; z: number; yaw: number; mode: string }) {
  pushBody(p,yaw,b,b.mode==='ride' ? b.yaw : undefined,R*2);
}

/** 常驻住户按自己的路线和时钟移动。校道人流按相对速度预判交会，
 * 在长直路上也能及时侧让，不必等下一个路网节点。 */
export function passCyclists(w:Body, visitors:readonly Body[], dt:number) {
  if (w.fixed) return;
  const riding=w.mode==='ride';
  for (const b of visitors) {
    if (b.mode!=='ride' || Math.abs(w.y-b.y)>1) continue;
    const dx=w.x-b.x, dz=w.z-b.z;
    if (Math.abs(dx)>11 || Math.abs(dz)>11) continue;
    const s=Math.sin(w.yaw), c=Math.cos(w.yaw), bs=Math.sin(b.yaw), bc=Math.cos(b.yaw);
    const vx=s*w.v-bs*b.v, vz=c*w.v-bc*b.v, closing=Math.hypot(vx,vz);
    if (closing>.6) {
      const t=-(dx*vx+dz*vz)/(closing*closing);
      if (t>0 && t<.86) {
        // 沿相对运动的法线留出侧向净空。横穿时还要算上车身投影。
        const nx=-vz/closing, nz=vx/closing, side=nx*dx+nz*dz;
        const target=.76+HALF*(Math.abs(nx*bs+nz*bc)+(riding ? Math.abs(nx*s+nz*c) : 0));
        const step=clamp((target-Math.abs(side))/Math.max(.23,t-.12),0,riding ? 1.75 : 1.35)*dt;
        const shift=side<-.001 ? -step : step;
        w.x+=nx*shift;
        w.z+=nz*shift;
      }
    }
    // 常规人群的分离发生在移动之前，刚过弯时在本帧落脚处再核对车轮。
    if (dx*dx+dz*dz<4) pushBody(w,riding ? w.yaw : undefined,b,b.yaw,2*R);
  }
}

export class Avoid {
  private head = new Int32Array(HN);
  private next: Int32Array;
  private s: Float32Array;
  private c: Float32Array;
  private x0: Float64Array;
  private z0: Float64Array;
  private near: Uint8Array;
  private A: Body[] = [];
  private time = 0;
  // 避让时顺手收集碰撞对。两方各留 PAD 的移动余量，四轮解算只查一次邻格。
  private pairs: number[] = [];
  private pairCount = 0;
  private ready = false;
  private gx: Float64Array;
  private gz: Float64Array;
  constructor(max: number) {
    this.next = new Int32Array(max);
    this.s = new Float32Array(max); this.c = new Float32Array(max);
    this.x0 = new Float64Array(max); this.z0 = new Float64Array(max);
    this.gx = new Float64Array(max); this.gz = new Float64Array(max);
    this.near = new Uint8Array(max);
  }

  // 邻域内的格子不会散列到同一个桶，远处同桶的人仍按实际距离排除。
  private key(i: number, j: number) { return (i + j * 131) & (HN - 1); }
  private grid() {
    this.head.fill(-1);
    this.ready = false;
    for (let i = 0; i < this.A.length; i++) {
      const { x, z } = this.A[i];
      this.gx[i] = x; this.gz[i] = z;
      const k = this.key(Math.floor(x / CELL), Math.floor(z / CELL));
      this.next[i] = this.head[k]; this.head[k] = i;
    }
  }
  begin(A: Body[]) {
    this.A = A;
    for (let i = 0; i < A.length; i++) { this.s[i] = Math.sin(A[i].yaw); this.c[i] = Math.cos(A[i].yaw); }
    this.grid();
  }
  private addPair(i: number, j: number, dx: number, dz: number, extent: number) {
    const max = extent + (this.A[j].mode === 'ride' ? HALF : 0) + R + 2 * PAD;
    if (dx * dx + dz * dz > max * max) return;
    this.pairs[this.pairCount++] = i;
    this.pairs[this.pairCount++] = j;
  }

  /** 看前方有没有人：同向的跟着走或从左边超过去，对向的各自靠右，横穿时南北向和东西向轮流先走 */
  steer(dt: number) {
    this.pairCount = 0; this.ready = true;
    const A = this.A, turn = (this.time += dt) % 11 < 5.5, last = A.length - 1;
    const me = last >= 0 && A[last].fixed && A[last].mode === 'ride' && A[last].v > 1 ? A[last] : null;
    const ms = me ? this.s[last] : 0, mc = me ? this.c[last] : 0;
    for (let i = 0; i < A.length; i++) {
      const a = A[i];
      if (a.fixed && i === last) continue;
      const ride = a.mode === 'ride', s = this.s[i], c = this.c[i], look = ride ? 4.2 : 1.8;
      const ea = ride ? HALF + R : R, first = Math.abs(s) > Math.abs(c) === turn;
      let cap = a.speed, push = 0;
      const ci = Math.floor(a.x / CELL), cj = Math.floor(a.z / CELL), n = ride ? 2 : 1;
      for (let p = -n; p <= n; p++) for (let q = -n; q <= n; q++) for (let j = this.head[this.key(ci + p, cj + q)]; j >= 0; j = this.next[j]) {
        if (j === i) continue;
        const b = A[j], dx = b.x - a.x, dz = b.z - a.z;
        if (Math.abs(a.y - b.y) > 1) continue;
        if (j > i) this.addPair(i, j, dx, dz, ea);
        const f = dx * s + dz * c;
        if (f <= 0 || f > look + 1 || a.fixed) continue;
        const cos = this.s[j] * s + this.c[j] * c, sin = Math.abs(this.s[j] * c - this.c[j] * s), hb = b.mode === 'ride' ? HALF : 0, l = -dx * c + dz * s, gap = f - ea - Math.abs(cos) * hb - R; if (gap > look || Math.abs(l) > R * 2 + 0.08 + sin * hb) continue;
        const g = Math.max(0, gap), k = 1 - g / look, away = l > 0 ? -1 : 1;
        if (b.fixed && Math.abs(b.v) < 0.4) { cap = Math.min(cap, a.speed * 0.35 + g * 1.4); push += away * k; }
        else if (cos < -0.3) { cap = Math.min(cap, a.speed * 0.4 + g); push += k; }
        else if (cos > 0.5) { cap = Math.min(cap, Math.max(0, b.v * cos + (gap - (ride ? 0.6 : 0.15)) * 1.5)); if (b.speed < a.speed * 0.85) push -= k * 0.8; }
        else cap = Math.min(cap, first ? g * 2 : Math.max(0, g - 0.4) * 1.3);
      }
      if (a.fixed) continue;
      if (me && Math.abs(a.y - me.y) < 1) { // 玩家的车从后面或侧面过来，提前往两边让
        const dx = a.x - me.x, dz = a.z - me.z, f = dx * ms + dz * mc, l = -dx * mc + dz * ms, far = 1.5 + me.v * 0.9; if (f > 0 && f < far && Math.abs(l) < 1.1) push += (l < 0 ? -1 : 1) * (mc * c + ms * s) * 1.6 * (1 - f / far);
      }
      a.jam = a.v < a.speed * 0.25 ? a.jam + dt : Math.max(0, a.jam - dt * 2); if (a.jam > 5) cap = Math.max(cap, a.speed * 0.45); // 堵久了就慢慢往前蹭，免得互相等死
      a.cap = cap; a.shift = damp(a.shift, clamp(push, -1, 1) * 0.9, push ? 3 : 0.8, dt);
    }
  }
  // 初次生成、传送和密集连锁挤压可能没有可复用的碰撞对。
  private collect() {
    this.pairCount = 0;
    const A = this.A;
    for (let i = 0; i < A.length; i++) {
      const a = A[i], ea = a.mode === 'ride' ? HALF + R : R;
      const ci = Math.floor(a.x / CELL), cj = Math.floor(a.z / CELL);
      for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
        // 格子按编号倒序链接，只需遍历到自己的编号。
        for (let j = this.head[this.key(ci + p, cj + q)]; j > i; j = this.next[j]) {
          const b = A[j];
          if (Math.abs(a.y - b.y) <= 1) this.addPair(i, j, b.x - a.x, b.z - a.z, ea);
        }
      }
    }
    this.ready = true;
  }

  private move(i: number, dx: number, dz: number, reach: number) {
    const a = this.A[i], limit = this.near[i] ? reach * 2 : reach;
    // 每次纠正都限制实际位移，不能先推开远处的人、等解算结束再把自己拉回来。
    const x = a.x + dx - this.x0[i], z = a.z + dz - this.z0[i], d2 = x * x + z * z;
    const t = d2 > limit * limit ? limit / Math.sqrt(d2) : 1;
    a.x = this.x0[i] + x * t; a.z = this.z0[i] + z * t;
    if (limit <= PAD) return;
    // 刷新人群时允许更大位移。本轮不越出候选余量，下一轮重新查格。
    const ux = a.x - this.gx[i], uz = a.z - this.gz[i], delta = ux * ux + uz * uz;
    if (delta <= PAD * PAD) return;
    const scale = PAD / Math.sqrt(delta);
    a.x = this.gx[i] + ux * scale; a.z = this.gz[i] + uz * scale;
    this.ready = false;
  }

  /** 推开重叠的人和车；reach 是每个人这次最多挪多远，被玩家顶到的可以快一倍 */
  settle(rounds: number, reach: number) {
    const A = this.A, S = this.s, C = this.c;
    for (let i = 0; i < A.length; i++) { this.x0[i] = A[i].x; this.z0[i] = A[i].z; this.near[i] = 0; }
    if (!this.ready) this.collect();
    for (let r = 0; r < rounds; r++) {
      let hit = false;
      if (!this.ready) { this.grid(); this.collect(); }
      for (let k = 0; k < this.pairCount; k += 2) {
        const i = this.pairs[k], j = this.pairs[k + 1], a = A[i], b = A[j];
        const dx = a.x - b.x, dz = a.z - b.z;
        const ha = a.mode === 'ride' ? HALF : 0, hb = b.mode === 'ride' ? HALF : 0, far = ha + hb + R * 2;
        if (dx * dx + dz * dz >= far * far) continue;
        let d = gapOf(dx, dz, S[i], C[i], ha, S[j], C[j], hb), nx = NX, nz = NZ;
        if (d >= R * 2) continue;
        const wa = a.fixed || a.hello > 0 ? 0 : ha ? 0.6 : 1, wb = b.fixed || b.hello > 0 ? 0 : hb ? 0.6 : 1;
        const w = wa + wb;
        if (!w) continue;
        hit = true;
        if (b.fixed || this.near[j]) this.near[i] = 1;
        if (a.fixed || this.near[i]) this.near[j] = 1;
        const o = R * 2 - d;
        if (d < 0.02) { // 完全叠在一起时往侧面分开
          const m = dx * -C[i] + dz * S[i] >= 0 ? 1 : -1;
          nx = -C[i] * m; nz = S[i] * m; d = 1;
        }
        const scale = o / (d * w);
        if (wa) this.move(i, nx * scale * wa, nz * scale * wa, reach);
        if (wb) this.move(j, -nx * scale * wb, -nz * scale * wb, reach);
      }
      if (!hit) break;
    }
  }
}

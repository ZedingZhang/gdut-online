// 人群避让：先看前方，跟车减速、错身让路；再把仍然挨着的人和车推开。
// 行人按圆、单车按车身长度的胶囊来算，所以车不会骑进别人的车里。
import { clamp, damp } from '../util/math';

export interface Body {
  x: number; y: number; z: number; yaw: number; v: number; speed: number; mode: string; seed: number; hello: number;
  /** 本帧允许的最高速度 / 为错身而偏离原路线的距离（右为正）/ 被堵住多久 */
  cap: number; shift: number; jam: number;
}
const CELL = 2.2, HN = 4096, HALF = 0.65, R = 0.25; // HALF 是前后轮心到车身中心的距离，R 是人和车的半宽

export class Avoid {
  private head = new Int32Array(HN); private next: Int32Array; private s: Float32Array; private c: Float32Array; private x0: Float32Array; private z0: Float32Array; private A: Body[] = []; private time = 0;
  constructor(max: number) { this.next = new Int32Array(max); this.s = new Float32Array(max); this.c = new Float32Array(max); this.x0 = new Float32Array(max); this.z0 = new Float32Array(max); }
  private key(i: number, j: number) { return (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (HN - 1); }
  private grid() { const A = this.A; this.head.fill(-1); for (let i = 0; i < A.length; i++) { const k = this.key(Math.floor(A[i].x / CELL), Math.floor(A[i].z / CELL)); this.next[i] = this.head[k]; this.head[k] = i; } }
  begin(A: Body[]) { this.A = A; for (let i = 0; i < A.length; i++) { this.s[i] = Math.sin(A[i].yaw); this.c[i] = Math.cos(A[i].yaw); } this.grid(); }

  /** 看前方有没有人：同向的跟着走或从左边超过去，对向的各自靠右，横穿时南北向和东西向轮流先走 */
  steer(dt: number) {
    const A = this.A, turn = (this.time += dt) % 11 < 5.5; for (let i = 0; i < A.length; i++) {
      const a = A[i]; if (a.speed <= 0) continue; const ride = a.mode === 'ride', s = this.s[i], c = this.c[i], look = ride ? 4.2 : 1.8, ea = ride ? HALF + R : R, first = Math.abs(s) > Math.abs(c) === turn; let cap = a.speed, push = 0; const ci = Math.floor(a.x / CELL), cj = Math.floor(a.z / CELL), n = ride ? 2 : 1;
      for (let p = -n; p <= n; p++) for (let q = -n; q <= n; q++) for (let j = this.head[this.key(ci + p, cj + q)]; j >= 0; j = this.next[j]) {
        if (j === i) continue; const b = A[j], dx = b.x - a.x, dz = b.z - a.z, f = dx * s + dz * c; if (f <= 0 || f > look + 1 || Math.abs(a.y - b.y) > 1) continue;
        const cos = this.s[j] * s + this.c[j] * c, sin = Math.abs(this.s[j] * c - this.c[j] * s), hb = b.mode === 'ride' ? HALF : 0, l = -dx * c + dz * s, gap = f - ea - Math.abs(cos) * hb - R; if (gap > look || Math.abs(l) > R * 2 + 0.08 + sin * hb) continue;
        const g = Math.max(0, gap), k = 1 - g / look, away = l > 0 ? -1 : 1;
        if (b.speed <= 0) { cap = Math.min(cap, a.speed * 0.35 + g * 1.4); push += away * k; }
        else if (cos < -0.3) { cap = Math.min(cap, a.speed * 0.4 + g); push += k; }
        else if (cos > 0.5) { cap = Math.min(cap, Math.max(0, b.v * cos + (gap - (ride ? 0.6 : 0.15)) * 1.5)); if (b.speed < a.speed * 0.85) push -= k * 0.8; }
        else cap = Math.min(cap, first ? g * 2 : Math.max(0, g - 0.4) * 1.3);
      }
      a.jam = a.v < a.speed * 0.25 ? a.jam + dt : Math.max(0, a.jam - dt * 2); if (a.jam > 5) cap = Math.max(cap, a.speed * 0.45); // 堵久了就慢慢往前蹭，免得互相等死
      a.cap = cap; a.shift = damp(a.shift, clamp(push, -1, 1) * 0.9, push ? 3 : 0.8, dt);
    }
  }
  /** 推开重叠的人和车；reach 是每个人这次最多挪多远 */
  settle(rounds: number, reach: number) {
    const A = this.A, S = this.s, C = this.c; for (let i = 0; i < A.length; i++) { this.x0[i] = A[i].x; this.z0[i] = A[i].z; }
    for (let r = 0; r < rounds; r++) {
      let hit = false; if (r && r % 4 === 0) this.grid();
      for (let i = 0; i < A.length; i++) {
        const a = A[i], ha = a.mode === 'ride' ? HALF : 0, ci = Math.floor(a.x / CELL), cj = Math.floor(a.z / CELL);
        for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (let j = this.head[this.key(ci + p, cj + q)]; j >= 0; j = this.next[j]) {
          if (j <= i) continue; const b = A[j], dx = a.x - b.x, dz = a.z - b.z, hb = b.mode === 'ride' ? HALF : 0, far = ha + hb + R * 2; if (dx * dx + dz * dz > far * far || Math.abs(a.y - b.y) > 1) continue;
          let u = 0, v = 0; if (ha || hb) for (let k = 0; k < 4; k++) { u = clamp((S[j] * v - dx) * S[i] + (C[j] * v - dz) * C[i], -ha, ha); v = clamp((dx + S[i] * u) * S[j] + (dz + C[i] * u) * C[j], -hb, hb); }
          let nx = dx + S[i] * u - S[j] * v, nz = dz + C[i] * u - C[j] * v, d = Math.hypot(nx, nz); if (d >= R * 2) continue; hit = true;
          const o = R * 2 - d; if (d < 0.02) { const m = dx * -C[i] + dz * S[i] >= 0 ? 1 : -1; nx = -C[i] * m; nz = S[i] * m; d = 1; } nx /= d; nz /= d; // 完全叠在一起时往侧面分开
          const wa = a.speed <= 0 || a.hello > 0 ? 0 : ha ? 0.6 : 1, wb = b.speed <= 0 || b.hello > 0 ? 0 : hb ? 0.6 : 1, w = wa + wb; if (!w) continue; a.x += (nx * o * wa) / w; a.z += (nz * o * wa) / w; b.x -= (nx * o * wb) / w; b.z -= (nz * o * wb) / w;
        }
      }
      if (!hit) break;
    }
    for (let i = 0; i < A.length; i++) { const a = A[i], dx = a.x - this.x0[i], dz = a.z - this.z0[i], d = Math.hypot(dx, dz); if (d > reach) { a.x = this.x0[i] + (dx / d) * reach; a.z = this.z0[i] + (dz / d) * reach; } }
  }
}

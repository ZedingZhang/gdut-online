// 车行道的路缘石、井盖、雨水篦和沥青补丁。位置都从路网几何算出，不依赖浏览器里的地表栅格。
import type { Area, Campus, Ring, Road } from './campus';
import { pointInPoly } from './campus';
import { onBridge } from './crossing';
import { Mesher } from './geo';
import { hash2, makeRng } from '../util/math';

const CARS = new Set(['primary', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'service']);
export const isCarRoad = (r: Road) => CARS.has(r.kind);
export const KERB = { width: 0.14, height: 0.1, ramp: 0.7 };

/** 路段的空间索引：查一点落在哪些道路的铺面以内。 */
export class RoadIndex {
  private cells = new Map<string, [Road, number][]>();
  private static size = 24;
  constructor(roads: Road[]) {
    const S = RoadIndex.size;
    for (const r of roads) for (let i = 2; i < r.pts.length; i += 2) {
      const p = r.pts, pad = r.w / 2 + 1;
      for (let x = Math.floor((Math.min(p[i - 2], p[i]) - pad) / S); x <= Math.floor((Math.max(p[i - 2], p[i]) + pad) / S); x++)
        for (let z = Math.floor((Math.min(p[i - 1], p[i + 1]) - pad) / S); z <= Math.floor((Math.max(p[i - 1], p[i + 1]) + pad) / S); z++) {
          const k = x + ',' + z, a = this.cells.get(k);
          if (a) a.push([r, i]); else this.cells.set(k, [[r, i]]);
        }
    }
  }
  /** pad 向外放宽（负数为收窄），最多 1 米。test 收到道路和该段的单位方向。 */
  covers(x: number, z: number, pad: number, test: (r: Road, ux: number, uz: number) => boolean): boolean {
    const S = RoadIndex.size;
    for (const [r, i] of this.cells.get(Math.floor(x / S) + ',' + Math.floor(z / S)) ?? []) {
      const p = r.pts, ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, L2 = dx * dx + dz * dz;
      if (L2 < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), h = r.w / 2 + pad;
      if (h <= 0 || (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 >= h * h) continue;
      const L = Math.sqrt(L2);
      if (test(r, dx / L, dz / L)) return true;
    }
    return false;
  }
}

type AreaBox = { a: Area; box: [number, number, number, number]; i: number };
/** 停车场、广场和球场与道路平接，边上没有路缘石。 */
function flushAreas(c: Campus): (x: number, z: number) => boolean {
  const list: AreaBox[] = [];
  for (const a of c.areas) if (['parking', 'plaza', 'apron', 'track', 'pitch'].includes(a.kind)) a.polys.forEach((p, i) => {
    const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
    for (let k = 0; k < p[0].length; k += 2) { box[0] = Math.min(box[0], p[0][k]); box[1] = Math.min(box[1], p[0][k + 1]); box[2] = Math.max(box[2], p[0][k]); box[3] = Math.max(box[3], p[0][k + 1]); }
    list.push({ a, box, i });
  });
  return (x, z) => list.some(({ a, box, i }) => x > box[0] && x < box[2] && z > box[1] && z < box[3] && pointInPoly(x, z, a.polys[i]));
}
/** 挑战路和教六路口另有专门的铺装，桥头接坡处由挡墙收边。 */
export const custom = (x: number, z: number) => x > -34 && x < 62 && z > -424 && z < -108;

/** 一段连续的路缘石：靠路一侧的折线，法线指向路外。 */
export interface KerbRun { pts: number[]; nx: number[]; nz: number[]; road: Road; /** 两端是否与另一段石条拼角 */ joined: [boolean, boolean] }
export function kerbRuns(c: Campus, index = new RoadIndex(c.roads)): KerbRun[] {
  const flush = flushAreas(c), out: KerbRun[] = [];
  const doors = c.buildings.flatMap((b) => b.doors);
  for (const r of c.roads) {
    if (!isCarRoad(r) || r.bridge || r.crossing) continue;
    const n = r.pts.length / 2;
    for (const side of [-1, 1]) {
      const off = (r.w / 2 + 0.01) * side, line: [number, number, number, number][] = [];
      // 折角处取角平分线，保证内外侧的石条等宽。
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), p = r.pts;
        let ux = p[i * 2] - p[a * 2], uz = p[i * 2 + 1] - p[a * 2 + 1], vx = p[b * 2] - p[i * 2], vz = p[b * 2 + 1] - p[i * 2 + 1];
        const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
        if (lu > 1e-3) { ux /= lu; uz /= lu; } if (lv > 1e-3) { vx /= lv; vz /= lv; }
        if (lu <= 1e-3) { ux = vx; uz = vz; } if (lv <= 1e-3) { vx = ux; vz = uz; }
        let mx = -(uz + vz), mz = ux + vx; const m = Math.hypot(mx, mz) || 1; mx /= m; mz /= m;
        const k = 1 / Math.max(0.5, mx * -uz + mz * ux);
        line.push([p[i * 2] + mx * off * k, p[i * 2 + 1] + mz * off * k, mx * side * k, mz * side * k]);
      }
      const blocked = (x: number, z: number, nx: number, nz: number) => {
        const qx = x + nx * KERB.width / 2, qz = z + nz * KERB.width / 2, L = Math.hypot(nx, nz) || 1, tx = -nz / L, tz = nx / L;
        return custom(x, z) || onBridge(x, z, 1) || Math.abs(c.hillAt(x, z)) > 0.001 || flush(qx, qz) ||
          index.covers(qx, qz, 0.12, (o, ux, uz) => o !== r && !o.bridge && (isCarRoad(o) || Math.abs(ux * tx + uz * tz) < 0.8)) ||
          index.covers(qx, qz, -0.03, (o) => o === r) ||
          doors.some((d) => (d.x - x) ** 2 + (d.z - z) ** 2 < 9);
      };
      let run: KerbRun | null = null;
      const push = (q: [number, number, number, number]) => { run ??= { pts: [], nx: [], nz: [], road: r, joined: [false, false] }; run.pts.push(q[0], q[1]); run.nx.push(q[2]); run.nz.push(q[3]); };
      const close = () => {
        if (run) { let L = 0; const p = run.pts; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (L > 1.8) out.push(run); }
        run = null;
      };
      const at = (i: number, t: number) => line[i - 1].map((v, k) => v + (line[i][k] - v) * t) as [number, number, number, number];
      let open = !blocked(...line[0]); if (open) push(line[0]);
      for (let i = 1; i < n; i++) {
        const L = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (L < 0.01) continue;
        const steps = Math.max(1, Math.ceil(L / 0.8));
        for (let s = 1; s <= steps; s++) {
          const q = at(i, s / steps), free = !blocked(...q);
          if (free !== open) { // 二分出断口的准确位置
            let lo = (s - 1) / steps, hi = s / steps;
            for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (!blocked(...at(i, m)) === open) lo = m; else hi = m; }
            push(at(i, open ? lo : hi)); if (open) close();
            open = free;
          }
        }
        if (open) push(line[i]);
      }
      close();
    }
  }
  // 路口拐角处两条路的石条相接，保持原高；只有通行的断口才降坡。
  const ends = out.flatMap((run) => [0, 1].map((e) => ({ run, e, x: e ? run.pts[run.pts.length - 2] : run.pts[0], z: e ? run.pts[run.pts.length - 1] : run.pts[1] })));
  const grid = new Map<string, typeof ends>(), cell = (v: number) => Math.floor(v / 4);
  for (const q of ends) { const k = cell(q.x) + ',' + cell(q.z), a = grid.get(k); if (a) a.push(q); else grid.set(k, [q]); }
  for (const q of ends) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of grid.get(cell(q.x) + i + ',' + (cell(q.z) + j)) ?? [])
    if ((o.run !== q.run || o.e !== q.e) && (o.x - q.x) ** 2 + (o.z - q.z) ** 2 < 0.36) q.run.joined[q.e] = true;
  return out;
}

/** 断口两端各有一段降坡，人和车从平口通过。 */
export function buildKerbs(runs: KerbRun[]): Mesher {
  const m = new Mesher(), { width: w, height: h, ramp } = KERB;
  for (const run of runs) {
    const p: number[][] = []; let total = 0;
    for (let i = 0; i < run.nx.length; i++) {
      if (i) { const d = Math.hypot(run.pts[i * 2] - run.pts[i * 2 - 2], run.pts[i * 2 + 1] - run.pts[i * 2 - 1]); if (d < 1e-3) continue; total += d; }
      p.push([run.pts[i * 2], run.pts[i * 2 + 1], run.nx[i], run.nz[i], total]);
    }
    const lift = (s: number) => h * (0.14 + 0.86 * Math.min(1, Math.min(run.joined[0] ? ramp : s, run.joined[1] ? ramp : total - s) / ramp));
    const rows: number[][] = [];
    for (let i = 0; i < p.length; i++) {
      if (i) for (const cut of [ramp, total - ramp]) if (cut > p[i - 1][4] + 0.02 && cut < p[i][4] - 0.02) {
        const t = (cut - p[i - 1][4]) / (p[i][4] - p[i - 1][4]); rows.push(p[i - 1].map((v, k) => v + (p[i][k] - v) * t));
      }
      rows.push(p[i]);
    }
    const P = (r: number[], o: number, y: number) => [r[0] + r[2] * o, y, r[1] + r[3] * o];
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i], ha = lift(a[4]), hb = lift(b[4]), L = Math.hypot(b[2] + a[2], b[3] + a[3]) || 1, nx = (a[2] + b[2]) / L, nz = (a[3] + b[3]) / L;
      const u0 = a[4] / 2, u1 = b[4] / 2, flip = (b[0] - a[0]) * nz - (b[1] - a[1]) * nx < 0;
      const face = (o0: number, y0: number, o1: number, y1: number, n: number[], v0: number, v1: number) => {
        const q = [P(a, o0, y0 * ha), P(b, o0, y0 * hb), P(b, o1, y1 * hb), P(a, o1, y1 * ha)];
        if (flip) m.quad(q[0], q[1], q[2], q[3], n, [u0, v0, u1, v1]); else m.quad(q[1], q[0], q[3], q[2], n, [u1, v0, u0, v1]);
      };
      face(0, 0, 0.012, 0.8, [-nx, 0.12, -nz], 0, 0.36);
      face(0.012, 0.8, 0.034, 1, [-nx * 0.6, 0.8, -nz * 0.6], 0.36, 0.46);
      face(0.034, 1, w, 1, [0, 1, 0], 0.46, 0.9);
      face(w, 1, w, 0, [nx, 0, nz], 0.9, 1);
    }
  }
  return m;
}

/** 沿路缘和车道中部布置铸铁件与补丁，返回贴地的平面。 */
export function roadDetails(c: Campus, runs: KerbRun[]) {
  const iron = new Mesher(), patches = new Mesher(), index = new RoadIndex(c.roads.filter((r) => isCarRoad(r) && !r.bridge));
  const flat = (m: Mesher, x: number, z: number, ux: number, uz: number, l: number, w: number, uv?: [number, number, number, number]) => {
    const P = (a: number, b: number) => [x + ux * a * l / 2 - uz * b * w / 2, 0, z + uz * a * l / 2 + ux * b * w / 2], q = [P(-1, -1), P(-1, 1), P(1, 1), P(1, -1)];
    if (uv) m.quad(q[0], q[1], q[2], q[3], [0, 1, 0], uv);
    else { const k = m.count; for (const v of q) m.v(v[0], 0, v[2], 0, 1, 0, v[0] / 4, v[2] / 4); m.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  };
  // 雨水篦紧贴路缘，约每 28 米一处
  for (const run of runs) {
    let next = 6 + hash2(Math.round(run.pts[0] * 10), Math.round(run.pts[1] * 10)) * 14, s = 0;
    for (let i = 1; i < run.nx.length; i++) {
      const ax = run.pts[i * 2 - 2], az = run.pts[i * 2 - 1], dx = run.pts[i * 2] - ax, dz = run.pts[i * 2 + 1] - az, L = Math.hypot(dx, dz);
      for (; next < s + L; next += 28) {
        const t = (next - s) / L, l = Math.hypot(run.nx[i], run.nz[i]) || 1;
        flat(iron, ax + dx * t - run.nx[i] / l * 0.2, az + dz * t - run.nz[i] / l * 0.2, dx / L, dz / L, 0.62, 0.36, [0.5, 0, 1, 1]);
      }
      s += L;
    }
  }
  for (const r of c.roads) {
    if (!isCarRoad(r) || r.bridge || r.crossing) continue;
    const rng = makeRng(Math.abs(Math.round(r.pts[0] * 100 + r.pts[1] * 37)) + 7); let hole = 12 + rng() * 25, patch = 20 + rng() * 60, s = 0;
    for (let i = 2; i < r.pts.length; i += 2) {
      const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, L = Math.hypot(dx, dz); if (L < 0.01) continue;
      const ux = dx / L, uz = dz / L, spot = (d: number, o: number) => [ax + ux * (d - s) - uz * o, az + uz * (d - s) + ux * o];
      for (; hole < s + L; hole += 34 + rng() * 22) {
        const [x, z] = spot(hole, r.w * (rng() < 0.5 ? -0.24 : 0.24)); if (custom(x, z)) continue;
        flat(iron, x, z, ux, uz, 0.72, 0.72, [0, 0, 0.5, 1]);
      }
      for (; patch < s + L; patch += 45 + rng() * 90) {
        const l = 1.4 + rng() * 4.5, w = 0.8 + rng() * 1.5, [x, z] = spot(patch, (rng() - 0.5) * (r.w - w - 0.6)); if (custom(x, z)) continue;
        // 补丁的四角都要落在路面里，弯道和路口边上不铺
        if ([-1, 1].every((a) => [-1, 1].every((b) => index.covers(x + ux * a * l / 2 - uz * b * w / 2, z + uz * a * l / 2 + ux * b * w / 2, -0.05, () => true)))) flat(patches, x, z, ux, uz, l, w);
      }
      s += L;
    }
  }
  return { iron, patches };
}

/** 斑马线只画在车行道和非机动车道上，两头的引道铺人行道砖。 */
export function crossingStripes(c: Campus, index = new RoadIndex(c.roads)): Ring[] {
  const out: Ring[] = [];
  for (const r of c.roads) if (r.crossing) for (let i = 2; i < r.pts.length; i += 2) {
    const p = r.pts, ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    for (let t = 0.5; t < L - 0.2; t += 0.95) {
      const x = ax + ux * t, z = az + uz * t;
      if ([-1.7, 0, 1.7].every((o) => index.covers(x - uz * o, z + ux * o, -0.2, (q) => !q.crossing && (isCarRoad(q) || q.kind === 'cycleway')))) out.push(Float32Array.of(x - uz * 1.8, z + ux * 1.8, x + uz * 1.8, z - ux * 1.8));
    }
  }
  return out;
}

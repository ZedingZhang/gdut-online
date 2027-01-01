// 保留原始 OSM 平面供地图选楼。碰撞、遮雨和三维模型共用细化后的轮廓。
import type { Building, Door, Poly, Ring, Road } from './campus';
import { outward, type Edge } from './geo';

export interface DormPlan { ground: Poly[]; upper: Poly[]; deck: Poly[] }
export const FASCIA = .36;
export const BAY = 3.6;
export const balcony = (e: Edge) => Math.abs(e.nz) > .94 && e.L >= 12;
// 一组是两间敞开的生活阳台和一段前凸的设备间，外端以窗封边。
export const bayCount = (length: number) => Math.max(1, Math.round((length / 2.95 - 1) / 3)) * 3 + 1;
export const openBay = (i: number) => i % 3 !== 0;
export const endWindow = (i: number, count: number) => i === 0 || i === count - 1 || (count > 22 && i % 12 === 0);
export const hallCount = (length: number) => Math.max(1, Math.round(length / 3.7));
export const at = (e: Edge, x: number, out: number): [number, number] =>
  [e.ax + e.nz * x + e.nx * out, e.az - e.nx * x + e.nz * out];

// 一段直墙常被测绘节点切成数段。只合并贴在线段上的点，保留凹角和门洞位置。
function simplify(r: Ring): Ring {
  const a = Array.from(r);
  for (let i = a.length - 2; i >= 0 && a.length > 6; i -= 2) {
    const j = (i + a.length - 2) % a.length, k = (i + 2) % a.length;
    const x = a[k] - a[j], z = a[k + 1] - a[j + 1], u = a[i] - a[j], v = a[i + 1] - a[j + 1];
    const dot = x * u + z * v;
    if (dot >= 0 && dot <= x * x + z * z && Math.abs(x * v - z * u) <= .045 * Math.hypot(x, z)) a.splice(i, 2);
  }
  return Float32Array.from(a);
}

function insetWalls(r: Ring, cuts: (e: Edge, inset: (a: number, b: number, depth: number) => void) => void) {
  const edges = outward(simplify(r), false), result: number[] = [];
  // outward 统一每条边的朝向，但保留原数组的边序。
  if (edges[0].bx !== edges[1].ax || edges[0].bz !== edges[1].az) edges.reverse();
  for (const e of edges) {
    result.push(e.ax, e.az);
    cuts(e, (a, b, depth) => result.push(...at(e, a, 0), ...at(e, a, -depth), ...at(e, b, -depth), ...at(e, b, 0)));
  }
  return Float32Array.from(result);
}

// 个别楼门在转角，或挑出底层外墙约 0.37 米。门禁和公告栏后要有实体背墙。
export function entryWall(d: Door): Ring {
  const pt = (x: number, z: number) => [d.x + d.nz * x + d.nx * z, d.z - d.nx * x + d.nz * z];
  return Float32Array.of(...pt(-2.53, .048), ...pt(2.53, .048), ...pt(2.53, -.59), ...pt(-2.53, -.59));
}

// 只铺到门前最近的路缘。坐标取门的切向和外法向，沿用广场铺装和地表查询。
export function entryApron(d: Door, roads: Road[], trees: number[][]): Poly {
  let end = Infinity;
  for (const r of roads) {
    if (r.bridge) continue;
    const p = r.pts;
    for (let i = 2; i < p.length; i += 2) {
      const x = p[i-2] - d.x, z = p[i-1] - d.z, dx = p[i] - p[i-2], dz = p[i+1] - p[i-1];
      const across = dx * d.nz - dz * d.nx;
      if (Math.abs(across) < .01) continue;
      const t = (z * d.nx - x * d.nz) / across;
      if (t < 0 || t > 1) continue;
      const out = (x + t*dx)*d.nx + (z + t*dz)*d.nz;
      if (out > 0 && out < 19) end = Math.min(end, out - r.w * .5 * Math.hypot(dx,dz) / Math.abs(across) + .18);
    }
  }
  end = Number.isFinite(end) ? Math.max(2.17, end) : 2.4;
  // 移开草地上的少量挡路树，保留树种、索引和法向距离，渲染与碰撞共用新位置。
  for (const t of trees) {
    const x = t[0] - d.x, z = t[1] - d.z;
    const along = x * d.nz - z * d.nx, out = x * d.nx + z * d.nz;
    if (out <= 0 || out > end || Math.abs(along) > 2.32) continue;
    const shift = (along < 0 ? -3.1 : 3.1) - along;
    t[0] += d.nz * shift;
    t[1] -= d.nx * shift;
  }
  const pt = (x: number, z: number) => [d.x + d.nz*x + d.nx*z, d.z - d.nx*x + d.nz*z];
  return [Float32Array.of(...pt(-2.23, 0), ...pt(2.23, 0), ...pt(2.23, 1.87),
    ...pt(1.57, 2.12), ...pt(1.57, end), ...pt(-1.57, end), ...pt(-1.57, 2.12), ...pt(-2.23, 1.87))];
}

function arcade(p: Poly, doors: Door[]): Poly[] {
  const piers: Poly[] = [];
  const wall = insetWalls(p[0], (e, inset) => {
    if (!balcony(e)) return;
    // 柱廊向原墙内退，柱脚也完全落在旧轮廓内，避开门前台阶、单车位和校道。
    const run = (a: number, b: number) => {
      if (b - a < 8) return;
      inset(a, b, 2.85);
      const n = Math.max(2, Math.round((b - a) / (2 * BAY)));
      for (let i = 1; i < n; i++) {
        const x = a + (b - a) * i / n;
        piers.push([Float32Array.of(...at(e, x - .25, -.14), ...at(e, x + .25, -.14),
          ...at(e, x + .25, -.64), ...at(e, x - .25, -.64))]);
      }
    };
    let start = 2.1;
    const entrances = doors.filter(d => Math.abs((d.x - e.ax) * e.nx + (d.z - e.az) * e.nz) < 3.5)
      .map(d => (d.x - e.ax) * e.nz - (d.z - e.az) * e.nx).sort((a, b) => a - b);
    for (const x of entrances) {
      run(start, Math.min(x - 3.6, e.L - 2.1));
      start = Math.max(start, x + 3.6);
    }
    run(start, e.L - 2.1);
  });
  return [[wall, ...p.slice(1)], ...piers];
}

export function wingBounds(r: Ring) {
  let left = Infinity, right = -Infinity, near = -Infinity, far = Infinity;
  for (let i = 0; i < r.length; i += 2) {
    left = Math.min(left, r[i]); right = Math.max(right, r[i]);
    far = Math.min(far, r[i + 1]); near = Math.max(near, r[i + 1]);
  }
  return { left, right, z: (near + far) / 2, depth: near - far };
}

// 东区三栋的一端为斜切角。以天井两侧墙线的共同跨度为准，给楼端留出完整楼梯间。
function courtSpan(r: Ring, z: number) {
  const edges = outward(r, false);
  const span = (row: number) => {
    const xs = edges.filter(e => (e.az > row) !== (e.bz > row))
      .map(e => e.ax + (e.bx - e.ax) * (row - e.az) / (e.bz - e.az));
    return [Math.min(...xs), Math.max(...xs)];
  };
  const a = span(z - 3.45), b = span(z + 3.45);
  return [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
}

export function dormPlan(b: Building): DormPlan {
  const bases = b.slabs[0].polys.map(p => arcade(p, b.doors));
  const wings = b.slabs[b.slabs.length - 1].polys, deck = (b.ledge ?? wings).map(p => p.map(simplify));
  const upper = wings.map((p, i) => {
    // 短边中段退进楼梯平台，转角外廊和上方楼板保持通长。
    const wall = insetWalls(p[0], (e, inset) => {
      if (Math.abs(e.nx) > .96 && e.L > 18) inset(e.L / 2 - 3.05, e.L / 2 + 3.05, 1.95);
    });
    if (p.length > 1) return [wall, ...p.slice(1)];
    // 东区轮廓没有天井数据。按每个独立楼翼估算采光井，楼端及井间保留楼梯和跨廊。
    const { z, depth } = wingBounds(wall);
    const [left, right] = courtSpan(simplify(p[0]), z), length = right - left;
    const result = [wall];
    if (length < 30 || depth < 19 || !deck[i]) return result;
    const count = Math.max(1, Math.round((length - 12) / 31)), gap = 5.8;
    const width = (length - 17.6 - gap * (count - 1)) / count;
    for (let k = 0; k < count; k++) {
      const x = left + 8.8 + k * (width + gap);
      const court = (d: number) => Float32Array.of(x + d, z - 3.45 + d, x + d, z + 3.45 - d,
        x + width - d, z + 3.45 - d, x + width - d, z - 3.45 + d);
      const hole = court(0);
      result.push(hole); deck[i].push(court(1.1));
      // 底层多边形的排列顺序有时与上层不同。
      const base = bases.find(([p]) => {
        const bounds = wingBounds(p[0]);
        return x > bounds.left && x + width < bounds.right && Math.abs(bounds.z - z) < 3;
      });
      if (base) base[0].push(hole);
    }
    return result;
  });
  return { ground: bases.flat(), upper, deck };
}

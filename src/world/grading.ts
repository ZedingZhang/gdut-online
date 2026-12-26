import { value, type Plane, type Profile } from './crossing';
import type { Mesher } from './geo';

type Vertex = [number, number, number, number]; // x z u v

/** 凸多边形沿直线一分为二。交点按原三角形插值，路面与标线共用坡折，纹理不跳变。 */
function split(poly: Vertex[], plane: Plane) {
  const inside: Vertex[] = [], outside: Vertex[] = [];
  let a = poly[poly.length - 1], da = value(plane, a[0], a[1]);
  for (const b of poly) {
    const db = value(plane, b[0], b[1]);
    if (da * db < 0) {
      const t = da / (da - db);
      const p: Vertex = [a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1]), a[2]+t*(b[2]-a[2]), a[3]+t*(b[3]-a[3])];
      inside.push(p); outside.push(p);
    }
    if (db >= 0) inside.push(b);
    if (db <= 0) outside.push(b);
    a = b; da = db;
  }
  return [inside, outside];
}

/** 只在建图时处理与立交相交的平面三角形。先裁出坡脚，再按各坡面交线切分。 */
export function fitRoad(m: Mesher, profile: Profile, start = 0) {
  const { bounds: [x0,z0,x1,z1], planes, rise } = profile;
  const { idx, pos, uv } = m;
  const vertex = (i: number): Vertex => [pos[i*3], pos[i*3+2], uv[i*2], uv[i*2+1]];
  const emit = (poly: Vertex[], p: Plane = [0,0,0]) => {
    if (poly.length < 3) return;
    const nx = -rise*p[0], nz = -rise*p[1], l = Math.hypot(nx, 1, nz), k = m.count;
    for (const [x,z,u,v] of poly) m.v(x, rise*value(p,x,z), z, nx/l, 1/l, nz/l, u, v);
    for (let i = 2; i < poly.length; i++) idx.push(k, k+i-1, k+i);
  };
  const end = idx.length;
  let keep = start;
  for (let i = start; i < end; i += 3) {
    const a = idx[i]*3, b = idx[i+1]*3, c = idx[i+2]*3;
    if (Math.max(pos[a], pos[b], pos[c]) <= x0 || Math.min(pos[a], pos[b], pos[c]) >= x1 ||
        Math.max(pos[a+2], pos[b+2], pos[c+2]) <= z0 || Math.min(pos[a+2], pos[b+2], pos[c+2]) >= z1) {
      idx[keep++] = idx[i]; idx[keep++] = idx[i+1]; idx[keep++] = idx[i+2];
      continue;
    }
    let poly = [vertex(idx[i]), vertex(idx[i+1]), vertex(idx[i+2])];
    for (let j = 1; j < planes.length && poly.length >= 3; j++) {
      const [inner, outer] = split(poly, planes[j]);
      emit(outer); poly = inner;
    }
    // 每个顶点取最浅的坡面。对于某一面 p，只保留 p <= q 的部分。
    for (const p of planes) {
      let part = poly;
      for (const q of planes) {
        if (part.length < 3) break;
        if (q !== p) part = split(part, [q[0]-p[0], q[1]-p[1], q[2]-p[2]])[0];
      }
      emit(part, p);
    }
  }
  if (keep < end) {
    idx.copyWithin(keep, end);
    idx.length -= end - keep;
  }
}

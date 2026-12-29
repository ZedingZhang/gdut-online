// 网格拼装小工具：把大量多边形/线段合并成单个 BufferGeometry。
import * as THREE from 'three';
import type { Poly, Ring } from './campus';

export interface Edge { ax: number; az: number; bx: number; bz: number; L: number; nx: number; nz: number }
/** 遍历多边形的边，法线统一朝实体外侧，从外面看 a 在左、b 在右 */
export function outward(r: Ring, hole: boolean): Edge[] {
  let s = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) s += (r[i] - r[j]) * (r[i + 1] + r[j + 1]);
  const flip = s < 0 !== hole, out: Edge[] = [];
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    let ax = r[j], az = r[j + 1], bx = r[i], bz = r[i + 1]; const L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue;
    if (flip) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; }
    out.push({ ax, az, bx, bz, L, nx: -(bz - az) / L, nz: (bx - ax) / L });
  }
  return out;
}

export class Mesher {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; idx: number[] = [];
  extra: Record<string, { size: number; data: number[] }> = {};
  get count() { return this.pos.length / 3; }
  attr(name: string, size: number) { this.extra[name] = { size, data: [] }; return this; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number): number { this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, w); return this.pos.length / 3 - 1; }
  ex(name: string, ...v: number[]) { this.extra[name].data.push(...v); }
  /** 四边形，a→b→c→d 逆时针朝向法线 */
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], uv: [number, number, number, number] = [0, 0, 1, 1]): number {
    const i = this.count;
    this.v(a[0], a[1], a[2], n[0], n[1], n[2], uv[0], uv[1]); this.v(b[0], b[1], b[2], n[0], n[1], n[2], uv[2], uv[1]);
    this.v(c[0], c[1], c[2], n[0], n[1], n[2], uv[2], uv[3]); this.v(d[0], d[1], d[2], n[0], n[1], n[2], uv[0], uv[3]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); return i;
  }
  /** 水平多边形；up=false 时朝下。uv = 世界坐标 / s */
  flat(p: Poly, y: number, s = 1, up = true) {
    const toV = (r: Ring) => { const o: THREE.Vector2[] = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i], r[i + 1])); return o; };
    const c = toV(p[0]), hs = p.slice(1).map(toV); if (c.length < 3) return;
    const tri = THREE.ShapeUtils.triangulateShape(c, hs), all = [c, ...hs].flat(), b = this.count;
    for (const q of all) this.v(q.x, y, q.y, 0, up ? 1 : -1, 0, q.x / s, q.y / s);
    for (const [i, j, k] of tri) {
      const A = all[i], B = all[j], C = all[k], cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      // 屏幕 xz 平面里 cr<0 才是朝上的逆时针
      if (cr < 0 === up) this.idx.push(b + i, b + j, b + k); else this.idx.push(b + i, b + k, b + j);
    }
  }
  /** 沿折线铺宽 w 的水平带，拐角补圆 */
  ribbon(r: Ring, w: number, y: number, s = 1, round = true) {
    const hw = w / 2, segments = w > 5 ? 16 : 10;
    // 直线段已经覆盖内角，仅在外角补扇形，首尾各补半圆。
    const arc = (x: number, z: number, start: number, delta: number) => {
      if (Math.abs(delta) < 1e-6) return;
      const steps = Math.ceil(Math.abs(delta) * segments / (Math.PI * 2));
      const k = this.v(x, y, z, 0, 1, 0, x / s, z / s);
      for (let j = 0; j <= steps; j++) {
        const a = start + delta * j / steps, px = x + hw * Math.cos(a), pz = z + hw * Math.sin(a);
        const i = this.v(px, y, pz, 0, 1, 0, px / s, pz / s);
        if (j) {
          if (delta > 0) this.idx.push(k, i, i - 1);
          else this.idx.push(k, i - 1, i);
        }
      }
    };
    let previous: number | undefined, lastX = 0, lastZ = 0;
    for (let i = 2; i < r.length; i += 2) {
      const ax = r[i - 2], az = r[i - 1], bx = r[i], bz = r[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue;
      if (round) {
        const heading = Math.atan2(bz - az, bx - ax);
        if (previous === undefined) arc(ax, az, heading + Math.PI / 2, Math.PI);
        else {
          const turn = Math.atan2(Math.sin(heading - previous), Math.cos(heading - previous));
          arc(ax, az, previous - Math.sign(turn) * Math.PI / 2, turn);
        }
        previous = heading; lastX = bx; lastZ = bz;
      }
      const nx = (-(bz - az) / L) * hw, nz = ((bx - ax) / L) * hw, k = this.count;
      for (const [x, z] of [[ax - nx, az - nz], [ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz]]) this.v(x, y, z, 0, 1, 0, x / s, z / s);
      this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    if (previous !== undefined) arc(lastX, lastZ, previous - Math.PI / 2, Math.PI);
  }
  disc(x: number, z: number, rad: number, y: number, s = 1, seg = 12) {
    const k = this.count; this.v(x, y, z, 0, 1, 0, x / s, z / s);
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad; this.v(px, y, pz, 0, 1, 0, px / s, pz / s); if (i) this.idx.push(k, k + i + 1, k + i); }
  }
  /** 两端接入其他构件的圆杆；相邻侧面共用顶点，纹理沿杆的长度展开。 */
  rod(a: number[], b: number[], radius: number, sides = 8, endRadius = radius) {
    const axis = new THREE.Vector3(b[0]-a[0], b[1]-a[1], b[2]-a[2]), len = axis.length();
    if (len < .001) return;
    axis.divideScalar(len);
    const u = new THREE.Vector3(0, 0, 1);
    if (Math.abs(axis.z) > .95) u.set(1, 0, 0);
    u.crossVectors(axis, u).normalize();
    const v = new THREE.Vector3().crossVectors(u, axis), n = new THREE.Vector3();
    for (let k = 0; k <= sides; k++) {
      const t = k / sides, phi = t * Math.PI * 2, i = this.count;
      n.copy(u).multiplyScalar(Math.cos(phi)).addScaledVector(v, Math.sin(phi));
      this.v(a[0]+n.x*radius, a[1]+n.y*radius, a[2]+n.z*radius, n.x,n.y,n.z, t,0);
      this.v(b[0]+n.x*endRadius, b[1]+n.y*endRadius, b[2]+n.z*endRadius, n.x,n.y,n.z, t,len/3);
      if (k) this.idx.push(i-2, i-1, i, i, i-1, i+1);
    }
  }
  /** 轴对齐或绕 y 旋转的长方体（中心 x,z，底 y0，顶 y1） */
  box(x: number, z: number, y0: number, y1: number, sx: number, sz: number, rot = 0, s = 1, bottom = false,
      hidden?: { back?: boolean; ends?: boolean }) {
    const c = Math.cos(rot), n = Math.sin(rot), hx = sx / 2, hz = sz / 2;
    const P = (a: number, b: number, y: number) => [x + a * c + b * n, y, z - a * n + b * c], N = (a: number, b: number) => [a * c + b * n, 0, -a * n + b * c];
    const w = sx / s, d = sz / s, h0 = y0 / s, h1 = y1 / s;
    this.quad(P(-hx, hz, y0), P(hx, hz, y0), P(hx, hz, y1), P(-hx, hz, y1), N(0, 1), [0, h0, w, h1]);
    if (!hidden?.back) this.quad(P(hx, -hz, y0), P(-hx, -hz, y0), P(-hx, -hz, y1), P(hx, -hz, y1), N(0, -1), [0, h0, w, h1]);
    if (!hidden?.ends) {
      this.quad(P(hx, hz, y0), P(hx, -hz, y0), P(hx, -hz, y1), P(hx, hz, y1), N(1, 0), [0, h0, d, h1]);
      this.quad(P(-hx, -hz, y0), P(-hx, hz, y0), P(-hx, hz, y1), P(-hx, -hz, y1), N(-1, 0), [0, h0, d, h1]);
    }
    this.quad(P(-hx, hz, y1), P(hx, hz, y1), P(hx, -hz, y1), P(-hx, -hz, y1), [0, 1, 0], [0, 0, w, d]);
    if (bottom) this.quad(P(-hx, -hz, y0), P(hx, -hz, y0), P(hx, hz, y0), P(-hx, hz, y0), [0, -1, 0], [0, 0, w, d]);
  }
  /** 沿闭合环拉起竖墙。outward 以多边形内部为参照 */
  wall(r: Ring, y0: number, y1: number, hole: boolean, s = 1) {
    let u = 0;
    for (const e of outward(r, hole)) { this.quad([e.ax, y0, e.az], [e.bx, y0, e.bz], [e.bx, y1, e.bz], [e.ax, y1, e.az], [e.nx, 0, e.nz], [u / s, y0 / s, (u + e.L) / s, y1 / s]); u += e.L; }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const k in this.extra) g.setAttribute(k, new THREE.Float32BufferAttribute(this.extra[k].data, this.extra[k].size));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1)); return g;
  }
}

/** 同一种表面上不同颜色的构件共用材质与绘制调用。 */
export class ColoredMesher extends Mesher {
  private currentColor = new THREE.Color();
  constructor() { super(); this.attr('color', 3); }
  color(hex: number) { this.currentColor.setHex(hex); return this; }
  /** 线性空间的乘数，可以大于 1，用来抵消贴图自身的灰度 */
  tone(r: number, g: number, b: number) { this.currentColor.setRGB(r, g, b); return this; }
  override v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    this.ex('color', this.currentColor.r, this.currentColor.g, this.currentColor.b);
    return super.v(x, y, z, nx, ny, nz, u, w);
  }
}

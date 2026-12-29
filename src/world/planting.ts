// 建筑墙根的修剪绿篱、草坪上的球形灌木。位置避开门窗通道、步行路网和已有构件，按块实例化。
import * as THREE from 'three';
import { Surf, type Campus } from './campus';
import { onBridge } from './crossing';
import { outward } from './geo';
import { RoadIndex } from './kerbs';
import { hash2, makeRng } from '../util/math';
import * as T from '../engine/textures';

export interface Plant { x: number; z: number; rot: number; s: number; kind: 'hedge' | 'ball' }
export const HEDGE = { length: 1, depth: 0.72, height: 0.62 };

/** 离步行路网的最近距离（只看地面层），超过 max 时返回 max。 */
export function graphClearance(c: Campus, max = 3) {
  const S = 16, cells = new Map<string, number[]>(), g = c.gn;
  c.adj.forEach((a, n) => {
    if (g[n * 3 + 1] > 1.5) return;
    for (let k = 0; k < a.length; k += 2) {
      const m = a[k]; if (m < n || g[m * 3 + 1] > 1.5) continue;
      const ax = g[n * 3], az = g[n * 3 + 2], bx = g[m * 3], bz = g[m * 3 + 2];
      for (let x = Math.floor((Math.min(ax, bx) - max) / S); x <= Math.floor((Math.max(ax, bx) + max) / S); x++)
        for (let z = Math.floor((Math.min(az, bz) - max) / S); z <= Math.floor((Math.max(az, bz) + max) / S); z++) {
          const key = x + ',' + z, q = cells.get(key); if (q) q.push(ax, az, bx, bz); else cells.set(key, [ax, az, bx, bz]);
        }
    }
  });
  return (x: number, z: number) => {
    const q = cells.get(Math.floor(x / S) + ',' + Math.floor(z / S)); let best = max * max; if (!q) return max;
    for (let i = 0; i < q.length; i += 4) {
      const dx = q[i + 2] - q[i], dz = q[i + 3] - q[i + 1], t = Math.max(0, Math.min(1, ((x - q[i]) * dx + (z - q[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, (x - q[i] - t * dx) ** 2 + (z - q[i + 1] - t * dz) ** 2);
    }
    return Math.sqrt(best);
  };
}

/** extra：路灯、长椅、停车架等后加构件的占位圆 */
export function layPlants(c: Campus, extra: [x: number, z: number, r: number][] = []): Plant[] {
  const out: Plant[] = [], taken = new Map<string, [number, number, number][]>(), roads = new RoadIndex(c.roads), clear = graphClearance(c);
  const key = (x: number, z: number) => Math.floor(x / 8) + ',' + Math.floor(z / 8);
  const occupy = (x: number, z: number, r: number) => { const k = key(x, z), a = taken.get(k); if (a) a.push([x, z, r]); else taken.set(k, [[x, z, r]]); };
  for (const [x, z, r] of extra) occupy(x, z, r);
  for (const [x, z, kind, s] of c.trees) occupy(x, z, (kind === 1 ? 0.75 : 0.4) * s);
  for (const b of c.buildings) for (const d of b.doors) for (let k = 0; k < 6; k++) occupy(d.x + d.nx * k * 1.8, d.z + d.nz * k * 1.8, 2.6);
  for (const s of c.stairs) for (let i = 0; i < s.pts.length; i += 2) occupy(s.pts[i], s.pts[i + 1], s.w / 2 + 1);
  const free = (x: number, z: number, r: number, path: number) => {
    if (onBridge(x, z, 2) || Math.abs(c.hillAt(x, z)) > 0.02 || c.groundSurface(x, z) !== Surf.Grass) return false;
    if (roads.covers(x, z, Math.min(1, r + 0.3), () => true) || clear(x, z) < path) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, b, q] of taken.get(key(x + i * 8, z + j * 8)) ?? []) if ((a - x) ** 2 + (b - z) ** 2 < (q + r) ** 2) return false;
    const p = { x, z }; return !c.collider.resolve(p, 0, r * 0.8);
  };
  const grass = (x: number, z: number) => c.groundSurface(x, z) === Surf.Grass;
  // 墙根绿篱：整段连续才种，零碎的一两格不要。
  for (const b of c.buildings) {
    if (!b.campus || !b.slabs[0]) continue;
    for (const poly of b.dorm?.ground ?? b.slabs[0].polys) for (const [ri, ring] of poly.entries()) for (const e of outward(ring, ri > 0)) {
      if (e.L < 6) continue;
      const ux = (e.bx - e.ax) / e.L, uz = (e.bz - e.az) / e.L, rot = Math.atan2(-uz, ux); let run: Plant[] = [];
      const flush = () => { if (run.length >= 4) for (const p of run) { out.push(p); occupy(p.x, p.z, 0.45); } run = []; };
      for (let t = 1.2; t < e.L - 0.8; t += HEDGE.length) {
        const o = 1.15, x = e.ax + ux * t + e.nx * o, z = e.az + uz * t + e.nz * o;
        if (grass(x + e.nx * 0.9, z + e.nz * 0.9) && free(x, z, 0.45, 1.5)) run.push({ x, z, rot, s: 0.94 + hash2(Math.round(x * 10), Math.round(z * 10)) * 0.12, kind: 'hedge' }); else flush();
      }
      flush();
    }
  }
  // 草坪上三五成组的球形灌木，沿步道两侧错落
  const [x0, z0, x1, z1] = c.bounds;
  for (const r of c.roads) {
    if (!['footway', 'pedestrian', 'service', 'residential'].includes(r.kind) || r.crossing || r.bridge) continue;
    const rng = makeRng(Math.abs(Math.round(r.pts[0] * 91 + r.pts[1] * 53)) + 5); let next = 8 + rng() * 22, s = 0;
    for (let i = 2; i < r.pts.length; i += 2) {
      const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, L = Math.hypot(dx, dz); if (L < 0.1) continue;
      for (; next < s + L; next += 20 + rng() * 34) {
        const side = rng() < 0.5 ? -1 : 1, t = (next - s) / L, base = r.w / 2 + 1.7 + rng() * 1.6, n = 2 + Math.floor(rng() * 3);
        for (let k = 0; k < n; k++) {
          const o = (base + (k % 2) * 0.95) * side, l = (k - (n - 1) / 2) * 1.18, scale = 0.78 + rng() * 0.5, rot = rng() * 6.28;
          const x = ax + dx * t + (dx / L) * l - (dz / L) * o, z = az + dz * t + (dz / L) * l + (dx / L) * o;
          if (x < x0 + 2 || z < z0 + 2 || x > x1 - 2 || z > z1 - 2 || !free(x, z, 0.5 * scale, 1.2)) continue;
          out.push({ x, z, rot, s: scale, kind: 'ball' }); occupy(x, z, 0.44 * scale);
        }
      }
      s += L;
    }
  }
  return out;
}

/** 一圈向外的叶片裹住暗色内核。内核不透光，近看叶缝里是深绿的阴影。 */
export function plantGeometry(kind: Plant['kind'], detail: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], shade: number[] = [], idx: number[] = [], r = makeRng(kind === 'ball' ? 61 : 67), A = T.ATLAS_CELL;
  const { depth: D, height: H, length: W } = HEDGE, core = kind === 'ball' ? new THREE.IcosahedronGeometry(0.46, detail ? 2 : 1).scale(1, 0.9, 1).translate(0, 0.42, 0) : new THREE.BoxGeometry(W * 1.02, H - 0.05, D - 0.08, 1, 1, 1).translate(0, (H - 0.05) / 2, 0);
  const cp = core.getAttribute('position'), cn = core.getAttribute('normal'), ci = core.index;
  for (let i = 0; i < cp.count; i++) {
    pos.push(cp.getX(i), Math.max(-0.02, cp.getY(i)), cp.getZ(i)); nor.push(cn.getX(i), cn.getY(i), cn.getZ(i));
    // 内核取图集里叶片最密的中心一小块，不透明
    uv.push(A * 1.5 + (cp.getX(i) + cp.getZ(i)) * 0.09, 1 - A * 0.5 + (cp.getY(i) - 0.35) * 0.09); shade.push(2 + (detail ? 0.42 : 0.72) * (0.55 + 0.6 * cp.getY(i) / H)); // 加 2 标记为内核，着色器里不做镂空
  }
  if (ci) for (let i = 0; i < ci.count; i++) idx.push(ci.getX(i)); else for (let i = 0; i < cp.count; i++) idx.push(i);
  if (detail) {
    const n = kind === 'ball' ? 66 : 44, size = kind === 'ball' ? 0.33 : 0.38, X = new THREE.Vector3(), Y = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      if (kind === 'ball') { const y = 1 - (1.62 * (i + 0.5)) / n, w = Math.sqrt(1 - y * y), a = i * 2.39996; N.set(Math.cos(a) * w, y, Math.sin(a) * w); P.set(N.x * 0.47, 0.42 + N.y * 0.42, N.z * 0.47); }
      else {
        const f = i % 10, u = (r() - 0.5) * W, v = r(); // 顶面四成，前后各三成
        if (f < 4) { N.set(0, 1, 0); P.set(u, H - 0.03, (v - 0.5) * (D - 0.08)); } else { const s = f < 7 ? 1 : -1; N.set(0, 0.1, s).normalize(); P.set(u, 0.08 + v * (H - 0.12), s * (D / 2 - 0.05)); }
      }
      // 叶片贴着表面微微翘起，修剪过的轮廓保持平整
      N.x += (r() - 0.5) * 0.9; N.y += (r() - 0.5) * 0.9; N.z += (r() - 0.5) * 0.9; N.normalize();
      X.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(N).normalize(); Y.crossVectors(N, X);
      const k = pos.length / 3, s = size * (0.8 + r() * 0.4) / 2, cx = 0.3 + r() * 0.4, cy = 0.3 + r() * 0.4;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const y = Math.max(0.01, P.y + (X.y * a + Y.y * b) * s); pos.push(P.x + (X.x * a + Y.x * b) * s, y, P.z + (X.z * a + Y.z * b) * s);
        nor.push(N.x, N.y + 0.25, N.z); uv.push(A + A * (cx + a * 0.27), 1 - A * (cy - b * 0.27)); shade.push(0.62 + 0.55 * y / H);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  core.dispose(); const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1)); g.setIndex(idx); g.normalizeNormals(); return g;
}

const TILE = 64;
export class Planting {
  group = new THREE.Group(); readonly plants: Plant[];
  private tiles: { mesh: THREE.InstancedMesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] = [];
  constructor(c: Campus, extra: [number, number, number][]) {
    this.plants = layPlants(c, extra);
    const mat = new THREE.MeshStandardMaterial({ map: T.foliageAtlas(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 }); mat.alphaToCoverage = true; mat.envMapIntensity = 0.45;
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade; varying float vShade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nif (vShade > 1.6) diffuseColor.a = 1.;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat sh = clamp(vShade > 1.6 ? vShade - 2. : vShade, 0., 1.1); reflectedLight.directDiffuse *= .35 + .65 * sh; reflectedLight.indirectDiffuse *= sh; reflectedLight.directSpecular *= .3 * sh; reflectedLight.indirectSpecular *= .5 * sh;');
    };
    const cells = new Map<string, Plant[]>();
    for (const p of this.plants) { const k = `${p.kind},${Math.floor(p.x / TILE)},${Math.floor(p.z / TILE)}`, a = cells.get(k); if (a) a.push(p); else cells.set(k, [p]); }
    const geo = { hedge: [plantGeometry('hedge', true), plantGeometry('hedge', false)], ball: [plantGeometry('ball', true), plantGeometry('ball', false)] };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    for (const list of cells.values()) {
      const [near, far] = geo[list[0].kind], mesh = new THREE.InstancedMesh(near, mat, list.length);
      list.forEach((p, i) => {
        sc.set(p.kind === 'hedge' ? 1 : p.s, p.s, p.s); mesh.setMatrixAt(i, m.compose(v.set(p.x, 0, p.z), q.setFromAxisAngle(up, p.rot), sc));
        const h = hash2(Math.round(p.x * 7), Math.round(p.z * 7)), tint = p.kind === 'hedge' ? 0 : h; mesh.setColorAt(i, col.setRGB(1.05 + tint * 0.4, 1.12 + h * 0.18, 0.82 + (1 - tint) * 0.2));
        c.collider.addCircle(p.x, p.z, p.kind === 'hedge' ? 0.4 : 0.42 * p.s, 0.6);
      });
      mesh.computeBoundingSphere(); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); this.tiles.push({ mesh, near, far });
    }
  }
  update(cam: THREE.Vector3, range: number) {
    const near = Math.min(34, 12 + range * 0.13);
    for (const t of this.tiles) {
      const s = t.mesh.boundingSphere!, d = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) - s.radius;
      t.mesh.visible = d < 40 + range * 0.8; if (t.mesh.visible) t.mesh.geometry = d < near ? t.near : t.far; t.mesh.castShadow = d < 60;
    }
  }
}

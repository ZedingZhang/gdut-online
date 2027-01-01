// 树木按空间格选择四档模型，按树种和精度合批。草丛跟随玩家动态铺设。
import * as THREE from 'three';
import { Surf, type Campus } from './campus';
import { hash2, makeRng } from '../util/math';
import * as T from '../engine/textures';
import { models } from '../engine/models';

type V3 = [number, number, number];
const GN = 'float gh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }';
class TreeGeo {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; sway: number[] = []; ao: number[] = []; idx: number[] = [];
  private bark(cell: number): [number, number] { return [992 / 1024, 1 - (cell * 256 + 128) / 1024]; }
  limb(a: V3, b: V3, r0: number, r1: number, cell: number, seg = 6) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(1, 0, 0); if (Math.abs(d.x) > 0.8) u.set(0, 0, 1);
    const s = u.clone().cross(d).normalize(), t = d.clone().cross(s), k = this.pos.length / 3, [bu, bv] = this.bark(cell);
    for (let i = 0; i <= seg; i++) {
      const q = (i / seg) * Math.PI * 2, n = s.clone().multiplyScalar(Math.cos(q)).addScaledVector(t, Math.sin(q));
      for (const [p, r] of [[a, r0], [b, r1]] as const) {
        // 分叉处的两段沿轴线交叠，弯折时也能遮住切口。
        const pad = (p === a ? -0.37 : 0.37) * r;
        this.pos.push(p[0] + n.x * r + d.x * pad, p[1] + n.y * r + d.y * pad, p[2] + n.z * r + d.z * pad);
        this.nor.push(n.x, n.y, n.z);
        this.uv.push(bu + (Math.abs((i / seg) * 2 - 1) - 0.5) * 0.05, bv + (p === a ? -0.11 : 0.11));
        this.sway.push(0);
        this.ao.push(r0 < 0.1 && p !== a ? 0.4 : p === a ? 0.85 : 0.61);
      }
    }
    for (let i = 0; i < seg; i++) { const q = k + i * 2; this.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  /** 用连续截面塑造树根、树瘤和分枝处，沿树干的沟槽逐渐变浅。 */
  stem(kind: number, height: number, radius: number) {
    const rings = [[-0.2, 1.72, 0.38], [0.075, 1.44, 0.53], [0.21, 1.13, 0.75],
      [0.47, 1, 0.86], [0.66, 0.92, 0.8], [0.86, 1.05, 0.72], [1, 1.08, 0.59], [1.13, 0.58, 0.49]];
    const seg = kind === 1 ? 20 : 14, [u, v] = this.bark(kind);
    for (let j = 0; j < rings.length; j++) {
      const [f, width, shade] = rings[j], index = this.pos.length / 3;
      const y = f < 0 ? f : f * height, twist = f * 0.32;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * 2 * Math.PI, n = a * 5 + twist, groove = Math.cos(n) * 0.11 + Math.sin(a * 3 + twist) * 0.09;
        const r = radius * width * (1 + groove * (j < 3 ? 1.5 : 0.75));
        this.pos.push(r * Math.cos(a) + f * 0.08, y, r * Math.sin(a) + 0.05 * Math.sin(f * 6.8));
        const normal = a + Math.sin(n) * .26;
        this.nor.push(Math.cos(normal), j < 3 ? 0.32 : 0.03, Math.sin(normal));
        const barkU = 0.5 - Math.abs(Math.abs((i / seg) * 4 - 2) - 1);
        this.uv.push(u + barkU * 0.05, v + (f - 0.45) * 0.17);
        this.sway.push(0); this.ao.push(shade * (1 + groove));
        if (j > 0 && i < seg) {
          const k = index + i;
          this.idx.push(k, k + 1, k - seg - 1, k + 1, k - seg, k - seg - 1);
        }
      }
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + kind, len = radius * (2.1 + hash2(i, kind) * 1.2);
      const knee: V3 = [Math.cos(a) * len * .54, radius * .32, Math.sin(a) * len * .54];
      this.limb([Math.cos(a) * radius * .48, radius * 1.62, Math.sin(a) * radius * .48], knee, radius * .275, radius * .39, kind);
      this.limb(knee, [Math.cos(a + .15) * len, -.07, Math.sin(a + .15) * len], radius * .39, radius * .13, kind);
    }
  }
  /** 一张叶簇卡片，法线取自树冠球心方向，整体明暗更柔和 */
  card(c: V3, size: number, center: V3, cell: number, rot: THREE.Euler, h = size, occ = 1, clump?: Clump) {
    const m = new THREE.Matrix4().makeRotationFromEuler(rot), k = this.pos.length / 3, A = T.ATLAS_CELL, u0 = (cell % 2) * A, v1 = 1 - (cell >> 1) * A;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = new THREE.Vector3((a * size) / 2, (b * h) / 2, 0).applyMatrix4(m), x = c[0] + p.x, y = c[1] + p.y, z = c[2] + p.z, n = new THREE.Vector3(x - center[0], (y - center[1]) * 1.1 + 0.5, z - center[2]).normalize();
      // 以所在叶团为主、整个树冠为辅，每一团都有自己的受光面和背光面。
      if (clump) n.multiplyScalar(0.62).add(new THREE.Vector3(x - clump.c[0], (y - clump.c[1]) * 1.15, z - clump.c[2]).divideScalar(clump.r)).normalize();
      this.pos.push(x, y, z); this.nor.push(n.x, n.y, n.z); this.uv.push(u0 + (a * 0.488 + 0.5) * A, v1 - A + (b * 0.488 + 0.5) * A); this.sway.push(1); this.ao.push(occ);
    }
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 1)); g.setAttribute('ao', new THREE.Float32BufferAttribute(this.ao, 1)); g.setIndex(this.idx); return g; }
}
interface Clump { c: V3; r: number }
interface Habit { th: number; cy: number; R: number; ry: number; n: number; s: number; tr: number; ring: number; top: number }
/** 同一树种的两种株型：开展或直立。棕榈单独建模。 */
const HABITS: (Habit[] | null)[] = [
  [{ th: 3.1, cy: 5.75, R: 2.95, ry: 2.35, n: 92, s: 1.5, tr: 0.2, ring: 6, top: 2 }, { th: 3.4, cy: 6.5, R: 2.35, ry: 3.15, n: 88, s: 1.42, tr: 0.18, ring: 5, top: 3 }],
  [{ th: 2.5, cy: 5.5, R: 4.5, ry: 2.35, n: 128, s: 1.86, tr: 0.46, ring: 8, top: 3 }, { th: 2.8, cy: 6.1, R: 3.85, ry: 2.9, n: 120, s: 1.8, tr: 0.42, ring: 7, top: 3 }],
  null,
  [{ th: 2.1, cy: 4.2, R: 2.45, ry: 1.75, n: 68, s: 1.3, tr: 0.15, ring: 5, top: 2 }, { th: 1.8, cy: 4.4, R: 2.1, ry: 2.1, n: 62, s: 1.26, tr: 0.13, ring: 4, top: 2 }],
];
/** 树冠由若干叶团拼成：一圈高低错落的侧团、顶上几团，中间一团填住透光的空洞。 */
export function crownClumps(kind: number, form: number): Clump[] {
  const h = HABITS[kind]![form], r = makeRng(kind * 577 + form * 91 + 13), out: Clump[] = [];
  for (let i = 0; i < h.ring; i++) {
    const a = ((i + (r() - 0.5) * 0.55) / h.ring) * Math.PI * 2, d = h.R * (0.52 + r() * 0.17);
    out.push({ c: [Math.cos(a) * d, h.cy + h.ry * (r() * 0.72 - 0.46), Math.sin(a) * d], r: h.R * (0.36 + r() * 0.13) });
  }
  for (let i = 0; i < h.top; i++) {
    const a = (i / h.top) * Math.PI * 2 + r() * 1.4, d = h.R * (0.16 + r() * 0.18);
    out.push({ c: [Math.cos(a) * d, h.cy + h.ry * (0.42 + r() * 0.24), Math.sin(a) * d], r: h.R * (0.38 + r() * 0.1) });
  }
  out.push({ c: [0, h.cy - h.ry * 0.05, 0], r: h.R * 0.5 });
  return out;
}
/** kind: 0 阔叶 1 榕树 2 棕榈 3 紫荆；form 选株型 */
export function treeGeo(kind: number, lod: number, form = 0): THREE.BufferGeometry {
  const g = new TreeGeo(), r = makeRng(100 + kind + form * 37);
  if (kind === 2) {
    const n = [8, 4, 1, 1][lod]; let p: V3 = [0, -0.12, 0];
    for (let i = 1; i <= n; i++) { const t = i / n, q: V3 = [Math.sin(t * 1.4) * 0.25, t * 8.2, 0]; g.limb(p, q, 0.24 - 0.05 * (i - 1) / n + (i === 1 ? 0.05 : 0), 0.24 - (0.05 * i) / n, 2, [12, 6, 4, 3][lod]); p = q; }
    const N = [18, 13, 7, 6][lod];
    for (let i = 0; i < N; i++) {
      const a = (i/N)*Math.PI*2 + r()*.31, el = .85 - (i%3)*.57 + r()*.12;
      const L = 3.6 + r()*.61, k = g.pos.length/3, S = [6,4,2,1][lod];
      const cuts = lod < 2 ? [-1,0,1] : [-1,1], cos = Math.cos(a), sin = Math.sin(a);
      for (let s=0;s<=S;s++) {
        const t = s/S, d = t*L, y = 8.2+Math.sin(el)*d-t*t*2.05, h = Math.cos(el*.75)*d;
        const slope = Math.sin(el)-t*4.1/L;
        for (const w of cuts) {
          const W = (lod>=2 ? 1.14 : .88)*w;
          g.pos.push(p[0]+cos*h-sin*W, y-Math.abs(w)*(.12+.31*t), sin*h+cos*W);
          g.nor.push(-cos*slope-sin*w*.38,1,-sin*slope+cos*w*.38);
          g.uv.push(.006+t*.455,1-T.ATLAS_CELL*1.5+w*.225);
          g.sway.push(t*1.6); g.ao.push(.55+.45*t);
          const v = g.pos.length/3 - 1, n = cuts.length;
          if (v>=k+n && w!==-1) g.idx.push(v-n-1,v-n,v-1,v-1,v-n,v);
        }
      }
    }
    return g.build();
  }
  const cfg = HABITS[kind]![form], C: V3 = [0, cfg.cy, 0], clumps = crownClumps(kind, form);
  if (lod === 0) g.stem(kind, cfg.th, cfg.tr);
  else g.limb([0, -0.2, 0], [0.08, lod > 1 ? cfg.cy - 0.35 : cfg.th, 0.05], cfg.tr * 1.25, cfg.tr * 0.85, kind, [0, 7, 4, 3][lod]);
  if (lod < 2) {
    const twig = makeRng(kind * 431 + 27 + form), base: V3 = [0.08, cfg.th - 0.18, 0.05];
    // 每根主枝伸进一个叶团，从团底穿入，在团内分成细枝。
    for (const { c, r: cr } of clumps.slice(0, -1)) {
      const tip: V3 = [c[0] * 0.94, c[1] - cr * 0.12, c[2] * 0.94], side = Math.hypot(c[0], c[2]) > cfg.R * 0.4;
      if (lod === 1) { if (side) g.limb(base, tip, cfg.tr * 0.5, cfg.tr * 0.14, kind, 4); continue; }
      const k = 0.3 + twig() * 0.16;
      const fork: V3 = [tip[0] * 0.5, cfg.th + (tip[1] - cfg.th) * k, tip[2] * 0.5], w = side ? 1 : 0.8;
      g.limb(base, fork, cfg.tr * 0.68 * w, cfg.tr * 0.4 * w, kind, 8);
      g.limb(fork, tip, cfg.tr * 0.425 * w, cfg.tr * 0.09, kind);
      for (let j = 0; j < 2; j++) {
        const a = Math.atan2(c[2], c[0]) + (j ? -1 : 1) * (0.6 + twig() * 0.7), q = 0.45 + twig() * 0.3;
        const from: V3 = [fork[0] + (tip[0] - fork[0]) * q, fork[1] + (tip[1] - fork[1]) * q, fork[2] + (tip[2] - fork[2]) * q];
        g.limb(from, [c[0] + Math.cos(a) * cr * 0.8, c[1] + cr * (twig() * 0.5 - 0.35), c[2] + Math.sin(a) * cr * 0.8], cfg.tr * 0.2, 0.014, kind, 4);
      }
    }
  if (kind === 1) for (let i = 0; i < 7; i++) {
      const a = r() * 6.28, R = 0.5 + r() * 1.7, x = Math.cos(a) * R, z = Math.sin(a) * R;
      const top: V3 = [x * .91, cfg.cy - .64, z * .91], bottom: V3 = [x, i % 3 === 0 ? 1.5 + twig() : -.085, z];
      if (lod === 1) g.limb(bottom, top, 0.032, 0.038, 1, 3);
      else {
        const bend: V3 = [x + .12 * Math.sin(a), 3.3, z - .055];
        g.limb(bend, top, .038, .069, 1, 5);
        g.limb(bottom, bend, i % 3 === 0 ? .009 : .052, .034, 1, 5);
        for (let j = 0; j < 3; j++)
          g.limb([x + .25 * (twig() - .5), .68 + twig() * 2.6, z + .28 * (twig() - .5)], top, .005, .021, 1, 3);
      }
    }
  }
  const area = clumps.reduce((sum, q) => sum + q.r * q.r, 0), full = lod < 2;
  clumps.forEach((q, index) => {
    if (lod === 3 && index % 2 && index < clumps.length - 1) return;
    // 斐波那契球面布点。埋在相邻叶团里的叶片看不见，不必画。
    const n = full ? Math.ceil((cfg.n * [1.45, 1.1][lod] * q.r * q.r) / area) : lod === 2 ? 2 : 1;
    const s = full ? cfg.s * [1, 1.14][lod] : q.r * [0, 0, 2.7, 3.7][lod];
    for (let i = 0; i < n; i++) {
      const y = full ? 1 - (2 * (i + 0.5)) / n : 0, w = Math.sqrt(1 - y * y), a = i * 2.39996 + index * 1.7 + r() * 0.5, d = q.r * (full ? (i % 5 ? 0.72 + r() * 0.22 : 0.4) : 0);
      const p: V3 = [q.c[0] + Math.cos(a) * w * d, q.c[1] + y * d * 0.86, q.c[2] + Math.sin(a) * w * d];
      if (full && clumps.some((o) => o !== q && Math.hypot(p[0] - o.c[0], p[1] - o.c[1], p[2] - o.c[2]) < o.r * 0.56)) continue;
      const out = Math.min(1, Math.hypot(p[0] / cfg.R, (p[1] - cfg.cy) / cfg.ry, p[2] / cfg.R)), high = (p[1] - cfg.cy) / cfg.ry;
      const occ = full ? (0.4 + 0.6 * out) * (0.76 + 0.2 * y + 0.12 * high) : 0.62 + 0.24 * out + 0.16 * high;
      const tilt = full ? 1.7 : 0.9;
      g.card(p, s * (0.82 + r() * 0.36), C, kind, new THREE.Euler((r() - 0.5) * tilt, full ? r() * 6.28 : (i / Math.max(1, n)) * Math.PI + r(), (r() - 0.5) * tilt), undefined, Math.max(0.24, Math.min(1, occ)), q); // 冠内、团底更暗
    }
  });
  return g.build();
}

const TREE_CELL = 32;
/** 树种与株型的组合，各占四档批次 */
const SPECIES: [kind: number, form: number][] = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1]];
const speciesOf = (kind: number, id: number) => { const all = SPECIES.flatMap(([k], i) => (k === kind ? [i] : [])); return all[Math.floor(hash2(id, 21) * all.length)]; };
const WIND = `
  vec2 ip = instanceMatrix[3].xz;
  float ph = dot(ip, vec2(.13,.17));
  float wv = sin(uTime * 1.3 + ph + position.y * .35) * .6 + sin(uTime * 3.1 + ph * 2. + position.x * 1.7 + position.z) * .25;
  transformed.xz += vec2(.88,.44) * wv * uWind * .066 * (sway + max(position.y,0.) * .048);`;

interface Grove {
  kind: number; bounds: THREE.Sphere; matrices: Float32Array; colors: Float32Array;
  batch: number;
}
export class Trees {
  group = new THREE.Group();
  private chunks: Grove[] = [];
  private batches: THREE.InstancedMesh[] = [];
  private dirty = new Uint8Array(SPECIES.length * 4);
  private frustum = new THREE.Frustum();
  private vp = new THREE.Matrix4();
  private lastPosition = new THREE.Vector3();
  private lastRotation = new THREE.Quaternion();
  private projection = new THREE.Matrix4();
  private lastRange = -1;
  readonly uTime = { value: 0 }; readonly uWind = { value: 1 }; range = 150;
  constructor(c: Campus) {
    const mat = this.material(), depth = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.42, side: THREE.DoubleSide,
    });
    depth.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.uTime; s.uniforms.uWind = this.uWind;
      s.vertexShader = 'attribute float sway; uniform float uTime, uWind;\n' +
        s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND);
    };
    const species = c.trees.map((t, i) => speciesOf(t[2], i));
    for (let k = 0; k < SPECIES.length; k++) {
      const [kind, form] = SPECIES[k], count = species.filter((v) => v === k).length;
      for (let lod = 0; lod < 4; lod++) {
        const palm = kind === 2 && !lod && models?.Palm;
        const im = new THREE.InstancedMesh(palm || treeGeo(kind, lod, form), palm ? this.palmMaterial() : mat, count);
        im.count = 0; im.visible = im.frustumCulled = false;
        im.castShadow = im.receiveShadow = lod < 2;
        if (!palm) im.customDepthMaterial = depth;
        else {
          const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side:THREE.DoubleSide });
          shadow.onBeforeCompile = im.material.onBeforeCompile;
          im.customDepthMaterial = shadow;
        }
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
        this.group.add(im); this.batches.push(im);
      }
    }
    const map = new Map<string, number[]>();
    c.trees.forEach(([x, z], i) => {
      const k = `${Math.floor(x / TREE_CELL)},${Math.floor(z / TREE_CELL)},${species[i]}`;
      const a = map.get(k); if (a) a.push(i); else map.set(k, [i]);
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
    for (const ids of map.values()) {
      const matrices = new Float32Array(ids.length * 16), colors = new Float32Array(ids.length * 3);
      const bounds = new THREE.Sphere();
      ids.forEach((id, i) => {
        const [x, z, , s] = c.trees[id], h = hash2(id, 3), h2 = hash2(id, 9), width = s * (0.92 + h2 * 0.16);
        pos.set(x, c.hillAt(x, z), z);
        scale.set(width, s * (0.88 + h * 0.34), width);
        m.compose(pos, q.setFromAxisAngle(up, h * 6.28), scale).toArray(matrices, i * 16);
        const v = 1 + h2 * 0.42; // 株间有老叶的深绿，也有新叶的黄绿
        col.setRGB(v * (0.92 + h * 0.3), v, v * (0.9 + h2 * 0.22)).toArray(colors, i * 3);
        // 同时包围树冠、风摆和水中的镜像，俯视山坡时不会漏掉靠近画面边缘的倒影。
        pos.y += 11 * scale.y;
        bounds.expandByPoint(pos); pos.y *= -1; bounds.expandByPoint(pos);
      });
      bounds.radius += 9;
      this.chunks.push({ kind: species[ids[0]], matrices, colors, bounds, batch: -1 });
    }
  }
  /** 近处改用独立的羽状小叶。树干不动，叶尖离树心越远摆幅越大。 */
  private palmMaterial() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide, roughness:.78 });
    mat.onBeforeCompile = s => {
      s.uniforms.uTime = this.uTime; s.uniforms.uWind = this.uWind;
      s.vertexShader = 'uniform float uTime, uWind;\n' +
        s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float sway = smoothstep(.25,3.85,length(position.xz - vec2(.24,0.))) * 1.65;
          ${WIND}
          transformed.y += wv * uWind * .058 * sway;`);
    };
    return mat;
  }
  private material() {
    const m = new THREE.MeshStandardMaterial({ map: T.foliageAtlas(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 }); m.alphaToCoverage = true; m.envMapIntensity = 0.5;
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.uTime; s.uniforms.uWind = this.uWind;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway, ao; uniform float uTime, uWind; varying float vSw, vAo; varying float vCamD; varying vec3 vBark;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vSw = sway; vAo = ao; vBark = position + vec3(0., instanceMatrix[3].x * 3.7, 0.); ${WIND}`)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvCamD = -mvPosition.z;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSw, vAo; varying float vCamD; varying vec3 vBark;' + GN)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vSw < .01) { // 叶色的株间差异不该染到树皮上；近处补上纵裂和地衣
            float l = dot(diffuseColor.rgb, vec3(.3,.59,.11)); diffuseColor.rgb = mix(l * vec3(1.05,1.,.9), diffuseColor.rgb, .42);
            float near = 1. - smoothstep(9., 22., vCamD);
            if (near > .01) {
              float a = atan(vBark.z, vBark.x), c = abs(gn(vec2(a * 5.5 + gn(vBark.yy * 2.3) * .8, vBark.y * 1.7)) - .5) * 2., f = gn(vec2(a * 19., vBark.y * 9.));
              diffuseColor.rgb *= mix(1., (.62 + .5 * smoothstep(.02, .3, c)) * (.84 + .32 * f), near);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33,.36,.28) * (.7 + .5 * f), near * .5 * smoothstep(.62, .8, gn(vec2(a * 1.6 + 5., vBark.y * 1.9))));
            }
          }`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;')
        .replace('#include <alphatest_fragment>', `if (vSw > .5 && vCamD < 2.6) { float dz = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.98, 78.23))) * 43758.5); if (dz > smoothstep(.7, 2.6, vCamD)) discard; }
          #include <alphatest_fragment>`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { float back = pow(max(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.), 2.); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.15,1.2,.55) * directLight.color * back * .30 * step(.5, vSw) * vAo; }
          #endif
          reflectedLight.indirectDiffuse *= vAo * 1.25; reflectedLight.indirectSpecular *= vAo * vAo; reflectedLight.directDiffuse *= mix(.6, 1.12, vAo); reflectedLight.directSpecular *= vAo;`);
    };
    return m;
  }
  update(camera: THREE.Camera, time: number, rain: number) {
    this.uTime.value = time;
    this.uWind.value = (1 + rain * 0.9) * (1 + 0.19 * Math.sin(time * 0.77));
    const cam = camera.position, near = Math.min(37, 13 + this.range * .15);
    // 视野边缘留了 3 米余量。原地呼吸和小幅移动时仅更新风，避免重新扫描全校的树。
    if (this.lastRange === this.range && this.lastPosition.distanceToSquared(cam) < 0.25 &&
        Math.abs(this.lastRotation.dot(camera.quaternion)) > 0.99999998 &&
        this.projection.equals(camera.projectionMatrix)) return;
    this.lastRange = this.range;
    this.lastPosition.copy(cam); this.lastRotation.copy(camera.quaternion);
    this.projection.copy(camera.projectionMatrix);
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.dirty.fill(0);
    let changed = false;
    for (const c of this.chunks) {
      const dx = cam.x - c.bounds.center.x, dz = cam.z - c.bounds.center.z;
      const d2 = dx * dx + dz * dz, old = c.batch < 0 ? 4 : c.batch % 4;
      // 离开阈值比进入阈值稍远，避免在边界来回切换。近树保留背向相机的投影。
      let lod = 0;
      if (d2 > (near + (old === 0 ? 5 : 0)) ** 2) {
        if (d2 < (this.range + (old <= 1 ? 10 : 0)) ** 2) lod = 1;
        else if (this.frustum.intersectsSphere(c.bounds)) lod = d2 < (old <= 2 ? 400 : 380) ** 2 ? 2 : 3;
        else lod = -1;
      }
      const next = lod < 0 ? -1 : c.kind * 4 + lod;
      if (next === c.batch) continue;
      if (c.batch >= 0) this.dirty[c.batch] = 1;
      if (next >= 0) this.dirty[next] = 1;
      c.batch = next; changed = true;
    }
    if (!changed) return;
    for (let i = 0; i < this.batches.length; i++) if (this.dirty[i]) this.batches[i].count = 0;
    for (const c of this.chunks) {
      if (c.batch < 0 || !this.dirty[c.batch]) continue;
      const m = this.batches[c.batch];
      m.instanceMatrix.array.set(c.matrices, m.count * 16);
      m.instanceColor!.array.set(c.colors, m.count * 3);
      m.count += c.colors.length / 3;
    }
    for (let i = 0; i < this.batches.length; i++) {
      if (!this.dirty[i]) continue;
      const m = this.batches[i];
      m.visible = m.count > 0;
      if (!m.visible) continue;
      for (const attr of [m.instanceMatrix, m.instanceColor!]) {
        attr.clearUpdateRanges(); attr.addUpdateRange(0, m.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }
}

/** 玩家周围的草地：固定大小的环形格网，走动时只重算新露出的行列；叶片形态和摇摆都在顶点着色器里算 */
export class Grass {
  mesh: THREE.Mesh; readonly uTime = { value: 0 }; private readonly uP = { value: new THREE.Vector3() }; private readonly uR = { value: 30 };
  private n = 0; private cs = 0.3; private cx = 1e9; private cz = 1e9; private inst!: THREE.InstancedBufferAttribute; private readonly tuft: THREE.BufferGeometry;
  private cells!: Float32Array;
  private view = new THREE.Frustum();
  private vp = new THREE.Matrix4();
  private cameraPos = new THREE.Vector3();
  private cameraRot = new THREE.Quaternion();
  private fov = 0;
  private aspect = 0;
  private tuftBounds = new THREE.Sphere();
  constructor(private c: Campus) {
    const p: number[] = [], nr: number[] = [], h: number[] = [], idx: number[] = [], r = makeRng(3);
    for (let i = 0; i < 7; i++) { // 一簇七片细叶，分段弯曲
      const a = r() * 6.28, d = Math.sqrt(r()) * 0.17, w = 0.0065 + r() * 0.0055, H = 0.055 + r() * 0.075, x = Math.cos(a) * d, z = Math.sin(a) * d, b = r() * 6.28, bx = Math.cos(b), bz = Math.sin(b), k = p.length / 3, ln = H * (0.25 + r() * 0.7);
      for (const [t, wk] of [[0, 1], [0.55, 0.8]]) for (const s of [-1, 1]) { p.push(x + bx * w * wk * s - bz * ln * t * t, H * t, z + bz * w * wk * s + bx * ln * t * t); nr.push(-bz * 0.3 + bx * s * 0.18, 0.94, bx * 0.3 + bz * s * 0.18); h.push(t); }
      p.push(x - bz * ln, H * 0.94, z + bx * ln); nr.push(-bz * 0.3, 0.95, bx * 0.3); h.push(1); idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
    }
    const g = (this.tuft = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); g.setAttribute('ht', new THREE.Float32BufferAttribute(h, 1)); g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.7 }); m.envMapIntensity = 0.5;
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.uTime; s.uniforms.uP = this.uP; s.uniforms.uR = this.uR;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float ht; attribute vec4 inst; uniform float uTime, uR; uniform vec3 uP; varying float vHt; varying vec4 vG; ${GN}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat rq = fract(inst.w) * 6.2832, rc = cos(rq), rs = sin(rq); objectNormal.xz = mat2(rc, rs, -rs, rc) * objectNormal.xz;')
        .replace('#include <begin_vertex>', `float S = floor(inst.w) * .01; vec2 dp = inst.xz - uP.xz; float pd = length(dp), far = smoothstep(uR, uR * .72, pd);
          vec3 transformed = vec3(mat2(rc, rs, -rs, rc) * position.xz * S * mix(1.5, 1., far), 0.).xzy; float tall = .55 + 1.15 * gn(inst.xz * .16) * gn(inst.xz * .9 + 5.); transformed.y = position.y * S * tall * far;
          vec2 wind = vec2(sin(uTime * 1.7 + inst.x * .35 + inst.z * .2), cos(uTime * 1.3 + inst.z * .4)) * .5 + sin(uTime * 4.1 + inst.x * 2.3 + inst.z * 1.7) * .25; transformed.xz += wind * ht * ht * .022;
          float tr = smoothstep(.55, .12, pd); transformed.xz += dp / max(pd, .01) * ht * .07 * tr; transformed.y *= 1. - .6 * tr; transformed += inst.xyz; vHt = ht; vG = vec4(inst.xz, fract(inst.w * 7.13), far);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vHt; varying vec4 vG; ${GN}`).replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float vH = clamp(vHt, 0., 1.); // 压扁的叶片在多重采样下会外推插值，过曝成白点
          float mac = gn(vG.xy * .045) * .6 + gn(vG.xy * .21) * .4, dry = smoothstep(.5, .85, gn(vG.xy * .09 + 31.) * .6 + vG.z * .4); vec3 tip = mix(vec3(.215,.325,.078), vec3(.36,.36,.15), dry * .8), root = vec3(.115,.175,.046);
          diffuseColor.rgb = mix(root, tip, vH * vH * .75 + vH * .25) * (.8 + .4 * vG.z) * (1. + (mac - .5) * .7);
          diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3,.59,.11))) * vec3(1.08,1.,.72), diffuseColor.rgb, .8);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1,1.15,.5) * directLight.color * min(pow(max(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.), 3.), .5) * .2 * vH * clamp(vG.w, 0., 1.); reflectedLight.directSpecular *= .25; reflectedLight.indirectSpecular *= .4;
          #endif`);
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
  }
  /** 密度 1 约为每平方米 11 簇 */
  setDensity(d: number) {
    const R = d >= 1 ? 27 : 22; this.cs = 0.3 / Math.sqrt(d); this.n = Math.ceil((2 * R) / this.cs); this.uR.value = R; const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'ht']) g.setAttribute(k, this.tuft.getAttribute(k)); g.setIndex(this.tuft.index);
    this.cells = new Float32Array(this.n * this.n * 4);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(this.cells.length), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('inst', this.inst); g.instanceCount = 0; if (this.mesh.geometry !== this.tuft) this.mesh.geometry.dispose(); this.mesh.geometry = g; this.cx = 1e9;
  }
  private cell(gx: number, gz: number) {
    const n = this.n, a = this.cells, o = ((((gz % n) + n) % n) * n + (((gx % n) + n) % n)) * 4, x = (gx + hash2(gz, gx)) * this.cs, z = (gz + hash2(gx + 7, gz)) * this.cs, s = this.c.groundSurface(x, z), k = hash2(gx, gz), ok = (s === Surf.Grass || (s === Surf.Forest && k < 0.5)) && this.edge(x, z);
    if (!ok) { a[o + 3] = 0; return; }
    a[o] = x; a[o + 1] = this.c.hillAt(x, z); a[o + 2] = z; a[o + 3] = Math.floor(75 + k * 70) + hash2(gz + 3, gx) * 0.999;
  }
  /** 贴着路缘的半格不种，免得草叶穿到路面上 */
  private edge(x: number, z: number) { const G = (s: Surf) => s === Surf.Grass || s === Surf.Forest; return G(this.c.groundSurface(x + 0.3, z)) && G(this.c.groundSurface(x - 0.3, z)) && G(this.c.groundSurface(x, z + 0.3)) && G(this.c.groundSurface(x, z - 0.3)); }
  update(p: THREE.Vector3, time: number, cam: THREE.PerspectiveCamera) {
    this.uTime.value = time; this.uP.value.copy(p);
    const x = Math.floor(p.x / this.cs), z = Math.floor(p.z / this.cs);
    const dx = x - this.cx, dz = z - this.cz, n = this.n, h = n >> 1;
    const shifted = Math.abs(dx) >= 3 || Math.abs(dz) >= 3;
    if (!shifted && this.cameraPos.distanceToSquared(cam.position) < 1 &&
        Math.abs(this.cameraRot.dot(cam.quaternion)) > 0.9994 &&
        this.aspect === cam.aspect && Math.abs(this.fov - cam.fov) < 1) return;
    this.cameraPos.copy(cam.position); this.cameraRot.copy(cam.quaternion);
    this.aspect = cam.aspect; this.fov = cam.fov;
    this.view.setFromProjectionMatrix(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    if (shifted) this.shift(x, z, dx, dz, n, h);
    // 只上传视野内可能看见的草。余量包含叶片宽度、1 米平移、约 4° 转动与变焦。
    const a = this.cells, out = this.inst.array, radius = this.uR.value + 4.25 * this.cs;
    const sphere = this.tuftBounds;
    sphere.radius = 1.6 + 0.1 * (radius + p.distanceTo(cam.position));
    let j = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (!a[i + 3] || (a[i] - p.x) ** 2 + (a[i + 2] - p.z) ** 2 > radius * radius) continue;
      sphere.center.fromArray(a, i);
      if (!this.view.intersectsSphere(sphere)) continue;
      out[j++] = a[i]; out[j++] = a[i + 1]; out[j++] = a[i + 2]; out[j++] = a[i + 3];
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = j / 4;
    this.inst.clearUpdateRanges();
    if (j) { this.inst.addUpdateRange(0, j); this.inst.needsUpdate = true; }
  }

  private shift(x: number, z: number, dx: number, dz: number, n: number, h: number) {
    const all = Math.abs(dx) >= n || Math.abs(dz) >= n, x0 = x - h, z0 = z - h; this.cx = x; this.cz = z;
    if (all) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.cell(x0 + i, z0 + j);
    else { for (let k = 0; k < Math.abs(dx); k++) { const gx = dx > 0 ? x0 + n - 1 - k : x0 + k; for (let j = 0; j < n; j++) this.cell(gx, z0 + j); } for (let k = 0; k < Math.abs(dz); k++) { const gz = dz > 0 ? z0 + n - 1 - k : z0 + k; for (let i = 0; i < n; i++) this.cell(x0 + i, gz); } }
  }
}

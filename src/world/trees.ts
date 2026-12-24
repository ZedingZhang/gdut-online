// 树木：叶簇卡片 + 实例化，按块做视锥剔除和两级细节；草丛跟随玩家动态铺设。
import * as THREE from 'three';
import { Surf, type Campus } from './campus';
import { hash2, makeRng } from '../util/math';
import * as T from '../engine/textures';

type V3 = [number, number, number];
class TreeGeo {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; sway: number[] = []; idx: number[] = [];
  private bark(cell: number): [number, number] { return [992 / 1024, 1 - (cell * 256 + 128) / 1024]; }
  limb(a: V3, b: V3, r0: number, r1: number, cell: number, seg = 6) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(1, 0, 0); if (Math.abs(d.x) > 0.8) u.set(0, 0, 1);
    const s = u.clone().cross(d).normalize(), t = d.clone().cross(s), k = this.pos.length / 3, [bu, bv] = this.bark(cell);
    for (let i = 0; i <= seg; i++) { const q = (i / seg) * Math.PI * 2, n = s.clone().multiplyScalar(Math.cos(q)).addScaledVector(t, Math.sin(q)); for (const [p, r] of [[a, r0], [b, r1]] as const) { this.pos.push(p[0] + n.x * r, p[1] + n.y * r, p[2] + n.z * r); this.nor.push(n.x, n.y, n.z); this.uv.push(bu + ((i % 4) - 1.5) * 0.008, bv); this.sway.push(0); } }
    for (let i = 0; i < seg; i++) { const q = k + i * 2; this.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  /** 一张叶簇卡片，法线取自树冠球心方向，整体明暗更柔和 */
  card(c: V3, size: number, center: V3, cell: number, rot: THREE.Euler, h = size) {
    const m = new THREE.Matrix4().makeRotationFromEuler(rot), k = this.pos.length / 3, A = T.ATLAS_CELL, u0 = (cell % 2) * A, v1 = 1 - (cell >> 1) * A;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = new THREE.Vector3((a * size) / 2, (b * h) / 2, 0).applyMatrix4(m), x = c[0] + p.x, y = c[1] + p.y, z = c[2] + p.z, n = new THREE.Vector3(x - center[0], (y - center[1]) * 1.1 + 0.5, z - center[2]).normalize();
      this.pos.push(x, y, z); this.nor.push(n.x, n.y, n.z); this.uv.push(u0 + (a * 0.488 + 0.5) * A, v1 - A + (b * 0.488 + 0.5) * A); this.sway.push(1);
    }
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 1)); g.setIndex(this.idx); return g; }
}
/** kind: 0 阔叶 1 榕树 2 棕榈 3 紫荆 */
function treeGeo(kind: number, lod: number): THREE.BufferGeometry {
  const g = new TreeGeo(), r = makeRng(100 + kind);
  if (kind === 2) {
    const n = lod ? 1 : 5; let p: V3 = [0, 0, 0];
    for (let i = 1; i <= n; i++) { const t = i / n, q: V3 = [Math.sin(t * 1.4) * 0.25, t * 8.2, 0]; g.limb(p, q, 0.24 - 0.05 * (i - 1) / n + (i === 1 ? 0.05 : 0), 0.22 - (0.05 * i) / n, 2, lod ? 4 : 8); p = q; }
    const N = lod ? 7 : 15;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + r() * 0.3, el = 0.5 - (i % 3) * 0.42, L = 3.7, k = g.pos.length / 3, S = lod ? 2 : 4;
      for (let s = 0; s <= S; s++) { const t = s / S, d = t * L, y = 8.2 + Math.sin(el) * d - t * t * 1.9, h = Math.cos(el * 0.7) * d; for (const w of [-1, 1]) { const W = 0.85 * w; g.pos.push(p[0] + Math.cos(a) * h - Math.sin(a) * W, y - Math.abs(w) * 0.18, Math.sin(a) * h + Math.cos(a) * W); g.nor.push(Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3); g.uv.push(0.006 + t * 0.455, 1 - T.ATLAS_CELL * 1.5 + w * 0.225); g.sway.push(t * 1.6); } }
      for (let s = 0; s < S; s++) { const q = k + s * 2; g.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    return g.build();
  }
  const cfg = [{ th: 3.1, cy: 5.9, R: 2.7, ry: 2.5, n: 34, s: 2.7, tr: 0.2 }, { th: 2.5, cy: 5.7, R: 4.1, ry: 2.6, n: 46, s: 3.2, tr: 0.46 }, null, { th: 2.1, cy: 4.3, R: 2.35, ry: 1.9, n: 28, s: 2.4, tr: 0.15 }][kind]!;
  const C: V3 = [0, cfg.cy, 0];
  g.limb([0, -0.2, 0], [0.08, cfg.th, 0.05], cfg.tr * 1.25, cfg.tr * 0.85, kind, lod ? 4 : 8);
  if (!lod) {
    const nb = kind === 1 ? 6 : 4;
    for (let i = 0; i < nb; i++) { const a = (i / nb) * 6.28 + r(), R = cfg.R * 0.62; g.limb([0.08, cfg.th - 0.1, 0.05], [Math.cos(a) * R, cfg.cy + (r() - 0.3) * 1.2, Math.sin(a) * R], cfg.tr * 0.55, cfg.tr * 0.16, kind, 5); }
    if (kind === 1) for (let i = 0; i < 7; i++) { const a = r() * 6.28, R = 0.4 + r() * 1.9; g.limb([Math.cos(a) * R, 0, Math.sin(a) * R], [Math.cos(a) * R * 0.9, cfg.cy - 1, Math.sin(a) * R * 0.9], 0.035, 0.03, 1, 3); } // 气根
  }
  const n = lod ? 9 : cfg.n, s = lod ? cfg.s * 1.75 : cfg.s;
  for (let i = 0; i < n; i++) { // 斐波那契球面布点，内外两层
    const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996 + r() * 0.5, d = lod ? 0.62 : i % 3 ? 0.86 : 0.45, yy = y < -0.3 ? y * 0.6 : y;
    g.card([Math.cos(a) * q * cfg.R * d, cfg.cy + yy * cfg.ry * d, Math.sin(a) * q * cfg.R * d], s * (0.85 + r() * 0.35), C, kind, new THREE.Euler((r() - 0.5) * 1.5, r() * 6.28, (r() - 0.5) * 1.5));
  }
  return g.build();
}

export class Trees {
  group = new THREE.Group(); private chunks: { cx: number; cz: number; hi: THREE.InstancedMesh; lo: THREE.InstancedMesh }[] = [];
  readonly uTime = { value: 0 }; readonly uWind = { value: 1 }; range = 150; private mat: THREE.MeshStandardMaterial;
  constructor(c: Campus) {
    this.mat = this.material(); const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.mat.map, alphaTest: 0.42, side: THREE.DoubleSide });
    const geos = [0, 1, 2, 3].map((k) => [treeGeo(k, 0), treeGeo(k, 1)]), S = 150, map = new Map<string, number[]>();
    c.trees.forEach((t, i) => { const k = `${Math.floor(t[0] / S)},${Math.floor(t[1] / S)},${t[2]}`; const a = map.get(k); if (a) a.push(i); else map.set(k, [i]); });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    for (const [k, ids] of map) {
      const [a, b, kind] = k.split(',').map(Number), mk = (l: number) => {
        const im = new THREE.InstancedMesh(geos[kind][l], this.mat, ids.length);
        ids.forEach((id, i) => { const [x, z, , s] = c.trees[id], h = hash2(id, 3), h2 = hash2(id, 9); m.compose(new THREE.Vector3(x, c.hillAt(x, z), z), q.setFromAxisAngle(up, h * 6.28), new THREE.Vector3(s * (0.92 + h2 * 0.16), s * (0.9 + h * 0.25), s * (0.92 + h2 * 0.16))); im.setMatrixAt(i, m); const v = 0.82 + h2 * 0.32; im.setColorAt(i, col.setRGB(v * (0.96 + h * 0.12), v, v * (0.9 + h * 0.1))); });
        im.computeBoundingSphere(); im.receiveShadow = l === 0; im.castShadow = l === 0; im.customDepthMaterial = depth; this.group.add(im); return im;
      };
      this.chunks.push({ cx: (a + 0.5) * S, cz: (b + 0.5) * S, hi: mk(0), lo: mk(1) });
    }
  }
  private material() {
    const m = new THREE.MeshStandardMaterial({ map: T.foliageAtlas(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 }); m.alphaToCoverage = true; m.envMapIntensity = 0.5;
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.uTime; s.uniforms.uWind = this.uWind;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform float uTime, uWind; varying float vSw; varying float vCamD;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vSw = sway; vec3 ip = (instanceMatrix * vec4(0.,0.,0.,1.)).xyz; float ph = ip.x * .13 + ip.z * .17;
          float wv = sin(uTime * 1.3 + ph + position.y * .35) * .6 + sin(uTime * 3.1 + ph * 2. + position.x * 1.7 + position.z) * .25;
          transformed.xz += wv * uWind * .055 * (sway + position.y * .06);`)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvCamD = -mvPosition.z;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSw; varying float vCamD;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;')
        .replace('#include <alphatest_fragment>', `if (vSw > .5 && vCamD < 2.6) { float dz = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.98, 78.23))) * 43758.5); if (dz > smoothstep(.7, 2.6, vCamD)) discard; }
          #include <alphatest_fragment>`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { float back = pow(max(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.), 2.); reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * back * .11 * step(.5, vSw); }
          #endif`);
    };
    return m;
  }
  update(cam: THREE.Vector3, time: number) {
    this.uTime.value = time;
    for (const c of this.chunks) { const d = Math.max(Math.abs(cam.x - c.cx), Math.abs(cam.z - c.cz)) - 75, hi = d < this.range; c.hi.visible = hi; c.lo.visible = !hi; }
  }
}

/** 玩家周围的草丛与小野花 */
export class Grass {
  mesh: THREE.InstancedMesh; private last = new THREE.Vector2(1e9, 1e9); private readonly N = 9000; density = 1; readonly uTime = { value: 0 }; private readonly uP = { value: new THREE.Vector3() };
  constructor(private c: Campus) {
    const p: number[] = [], n: number[] = [], h: number[] = [], idx: number[] = [], r = makeRng(3);
    for (let i = 0; i < 6; i++) { const a = r() * 6.28, d = r() * 0.16, w = 0.012 + r() * 0.012, H = 0.09 + r() * 0.13, x = Math.cos(a) * d, z = Math.sin(a) * d, b = r() * 6.28, bx = Math.cos(b), bz = Math.sin(b), k = p.length / 3, ln = 0.05 + r() * 0.1; p.push(x - bx * w, 0, z - bz * w, x + bx * w, 0, z + bz * w, x - bx * w * 0.7 - bz * ln * 0.4, H * 0.55, z - bz * w * 0.7 + bx * ln * 0.4, x + bx * w * 0.7 - bz * ln * 0.4, H * 0.55, z + bz * w * 0.7 + bx * ln * 0.4, x - bz * ln, H, z + bx * ln); for (let q = 0; q < 5; q++) n.push(0, 1, 0); h.push(0, 0, 0.55, 0.55, 1); idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('ht', new THREE.Float32BufferAttribute(h, 1)); g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9 });
    m.onBeforeCompile = (s) => { s.uniforms.uTime = this.uTime; s.uniforms.uP = this.uP; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ht; uniform float uTime; uniform vec3 uP; varying float vH;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vH = ht; vec3 ip = (instanceMatrix * vec4(0.,0.,0.,1.)).xyz; transformed.xz += ht * ht * vec2(sin(uTime*1.8 + ip.x*.6 + ip.z*.4), cos(uTime*1.5 + ip.z*.7)) * .035;
        vec2 dp = ip.xz - uP.xz; float pd = length(dp); transformed.xz += (dp / max(pd, .01)) * ht * .16 * smoothstep(.8, .1, pd); transformed.y *= mix(.35, 1., smoothstep(.1, .7, pd)) * smoothstep(34., 24., pd);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(.11,.155,.05), vec3(.27,.34,.12), vH);'); };
    this.mesh = new THREE.InstancedMesh(g, m, this.N); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  update(p: THREE.Vector3, time: number) {
    this.uTime.value = time; this.uP.value.copy(p);
    if (Math.hypot(p.x - this.last.x, p.z - this.last.y) < 3) return; this.last.set(p.x, p.z);
    const m = this.mesh.instanceMatrix.array as Float32Array, cs = 0.62 / Math.sqrt(this.density), R = Math.ceil(33 / cs), cx = Math.round(p.x / cs), cz = Math.round(p.z / cs); let k = 0;
    for (let i = -R; i <= R && k < this.N; i++) for (let j = -R; j <= R && k < this.N; j++) {
      const d2 = (i * i + j * j) * cs * cs; if (d2 > 33 * 33) continue; const gx = cx + i, gz = cz + j, a = hash2(gx, gz); if (a > 0.95 - Math.sqrt(d2) * 0.014) continue;
      const x = (gx + hash2(gz, gx)) * cs, z = (gz + hash2(gx + 7, gz)) * cs, s = this.c.groundSurface(x, z); if (s !== Surf.Grass && s !== Surf.Forest) continue;
      const S = 0.7 + a * 0.95, q = a * 40, co = Math.cos(q) * S, si = Math.sin(q) * S, o = k * 16; m[o] = co; m[o + 1] = 0; m[o + 2] = -si; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = S; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = si; m[o + 9] = 0; m[o + 10] = co; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = this.c.hillAt(x, z); m[o + 14] = z; m[o + 15] = 1; k++;
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

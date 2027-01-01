// 地面：在立交处按道路层级分坡。建筑之后，从标线到草地只着色最上层，避免反复覆盖和远处闪面。
import * as THREE from 'three';
import { Surf, pointInPoly, type Campus, type Poly, type Ring } from './campus';
import { EAST, edgeZ, lower, onBridge, upper, WEST } from './crossing';
import { fitRoad } from './grading';
import { campusPaving } from './paving';
import { sprintLines } from './track';
import { teachingLane, nameStone } from './landmarks';
import { Mesher } from './geo';
import { spatialMesh } from './visibility';
import * as T from '../engine/textures';
import type { Water } from './water';
import { buildKerbs, crossingStripes, custom, kerbRuns, RoadIndex, roadDetails } from './kerbs';
import type { GroundMask } from './groundMask';
import { NEAR_SHADOW } from '../engine/layers';
import { coverGLSL, type RainCover } from './rainCover';

type GroundUniforms = Water['puddles'] & RainCover['uniforms'] & GroundMask & { uWet: { value: number }; uNightK: { value:number } };

export const groundNoiseGLSL = /* glsl */ `
float gh(vec2 p){ p = mod(p, 1024.); vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }
float puddle(vec2 p){ return smoothstep(.48, .72, gn(p * .33) * .7 + gn(p * 1.1) * .3); }
`;
// 落叶：每格至多一片，朝向、大小和枯黄程度各异。像素大于叶片时淡成底色。
const LITTER = /* glsl */ `
void litter(inout vec3 col, vec2 p, float amount, float px){
  float vis = 1. - smoothstep(.012, .05, px); if (amount * vis < .01) return;
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (i == 0 ? 5.2 : 6.7) + float(i) * 17.3, c = floor(q); float h = gh(c + 3.); if (h > amount) continue;
    vec2 d = fract(q) - .5 - (vec2(gh(c + 11.), gh(c + 29.)) - .5) * .4; float a = gh(c + 47.) * 6.283, s = .2 + .13 * gh(c + 61.);
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; d.y *= 2.1 + 1.2 * abs(d.x) / s;
    float r = length(d) / s, m = 1. - smoothstep(.82, 1., r), k = gh(c + 83.);
    vec3 leaf = mix(vec3(.23,.12,.045), vec3(.4,.27,.075), k); if (k > .8) leaf = vec3(.17,.21,.06);
    col = mix(col, leaf * (.75 + .4 * smoothstep(.0, .12, abs(d.y))), m * vis * .92);
  }
}`;
// 用与遮雨判定相同的桥缘界线，在桥口逐渐衰减积水与天光。
const limits = (x: number) => `vec2(${edgeZ(x,1).toFixed(3)}, ${edgeZ(x,2).toFixed(3)})`;
/** 地表材质：贴图 + 大尺度明暗斑驳 + 雨天湿润 */
function surfaceMat(p: T.Pbr, o: { color?: number; rough?: number; macro?: number; uniforms: GroundUniforms; overlay?: boolean; ns?: number; worn?: boolean }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normalMap ?? null, color: o.color ?? 0xffffff, roughness: o.rough ?? 0.95, metalness: 0 });
  if (p.normalMap) m.normalScale.set(o.ns ?? 0.7, o.ns ?? 0.7);
  if (o.overlay) {
    m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.NotEqualStencilFunc;
    m.stencilZPass = THREE.ReplaceStencilOp;
  }
  const soft = p === T.grassTex() || p === T.forestTex() || p === T.turfTex(); // 草地渗水，不积水
  const wild = soft && p !== T.turfTex(), tar = p === T.asphaltTex(), worn = !!o.worn;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.uniforms);
    s.uniforms.uMacro = { value: o.macro ?? .25 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform float uWet, uMacro; uniform sampler2D uMask; uniform vec4 uMaskBox;${coverGLSL}${groundNoiseGLSL}${LITTER}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float mac = gn(vWP.xz * .045) * .6 + gn(vWP.xz * .21) * .4;
        ${soft ? `vec3 tb = texture2D(map, vMapUv * .37 + .31).rgb, tc = texture2D(map, vMapUv * mat2(.8,.6,-.6,.8) * 1.63).rgb; diffuseColor.rgb = diffuse * mix(mix(sampledDiffuseColor.rgb, tc, .4), tb, .3 + .4 * gn(vWP.xz * .5)); // 三种尺度混合，看不出重复
        float dry = smoothstep(.5, .85, gn(vWP.xz * .09 + 31.) * .75 + gn(vWP.xz * 1.3) * .25); diffuseColor.rgb *= mix(vec3(1.), vec3(1.42,1.08,.78), dry * .7);
        // 混播草坪一片偏黄一片偏蓝，整体比纯绿沉一些
        diffuseColor.rgb *= mix(vec3(.9,.97,1.05), vec3(1.06,1.,.88), smoothstep(.3,.7,gn(vWP.xz * .023 + 7.)));
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3,.59,.11))) * vec3(1.08,1.,.72), diffuseColor.rgb, .78) * .94;`
        : `float gw = max(fwidth(vWP.x), fwidth(vWP.z)), dk = 1. - smoothstep(.003, .03, gw), sp = gn(vWP.xz * 61.) * .55 + gn(vWP.xz * 137.) * .45, stain = smoothstep(.42, .8, gn(vWP.xz * 1.7) * .5 + gn(vWP.xz * .37 + 9.) * .5);
        diffuseColor.rgb *= (1. + (sp - .5) * .34 * dk) * (1. - .16 * stain);
        ${tar ? `// 贴近时看得出骨料：深色沥青里嵌着浅色石子
        float px = 1. - smoothstep(.0025, .009, gw), ag = gn(vWP.xz * 173.) * .5 + gn(vWP.xz * 311.) * .5;
        diffuseColor.rgb *= 1. + px * ((ag - .5) * .8 + .55 * smoothstep(.68, .8, ag));
        // 细裂缝只出现在老化的路段；近处才看得见
        float old = smoothstep(.5, .72, gn(vWP.xz * .06 + 3.)), near = 1. - smoothstep(.006, .035, gw);
        if (old * near > .01) {
          vec2 cq = vWP.xz * .8 + (vec2(gn(vWP.xz * 2.1), gn(vWP.xz * 2.1 + 40.)) - .5) * 1.1;
          float cw = min(abs(gn(cq) - .5), abs(gn(cq * 1.7 + 19.) - .5) * 1.3);
          diffuseColor.rgb *= 1. - .55 * old * near * (1. - smoothstep(.004, .016 + gw * .8, cw));
        }` : ''}
        ${worn ? `// 标线被车轮磨掉一部分，露出底下的沥青
        float rub = smoothstep(.5, .74, gn(vWP.xz * 2.3) * .42 + gn(vWP.xz * 19.) * .34 + gn(vWP.xz * 71.) * .24 + (gn(vWP.xz * .31) - .5) * .3);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09), rub * mix(.35, .78, dk));` : ''}`}
        ${soft && !wild ? '' : `vec3 gm = texture2D(uMask, (vWP.xz - uMaskBox.xy) * uMaskBox.zw).rgb;
        ${wild ? `if (gm.r + gm.g + gm.b > .02) { float ns = gn(vWP.xz * 1.9) * .5 + gn(vWP.xz * 7.3) * .32 + gn(vWP.xz * 23.) * .18;
        float bare = smoothstep(.5, .8, max(gm.r, max(gm.g * .82, gm.b * .72)) + (ns - .5) * 1.05);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.135,.098,.06) * (.7 + .6 * gn(vWP.xz * 31.)), bare * .8); }`
        : `diffuseColor.rgb *= mix(vec3(1.), vec3(.74,.71,.65), clamp(gm.g * .75 + gm.r * .5 * (.4 + stain), 0., .85));`}
        litter(diffuseColor.rgb, vWP.xz, gm.r * ${wild ? '.62' : '.3'}, max(fwidth(vWP.x), fwidth(vWP.z)));`}
        diffuseColor.rgb *= 1. + (mac - .5) * 2. * uMacro;
        float roof = 0.;
        if (vWP.y <= 0. && vWP.x > ${WEST}. && vWP.x < ${EAST}.) {
          vec2 edge = vWP.x < 0. ? mix(${limits(0)}, ${limits(WEST)}, vWP.x / ${WEST}.)
                                : mix(${limits(0)}, ${limits(EAST)}, vWP.x / ${EAST}.);
          roof = smoothstep(-1., 5., min(vWP.z - edge.x, edge.y - vWP.z));
        }
        float wet = uWet < .01 ? 0. : uWet*(1.-max(roof,coverAt(vWP)));
        diffuseColor.rgb *= mix(1., .64, roof) * mix(1., .62, wet);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float pud = ${soft ? '0.' : 'wet < .01 ? 0. : puddle(vWP.xz)'};
        roughnessFactor = mix(roughnessFactor, mix(${soft ? '.78' : '.42'}, .06, pud), wet); diffuseColor.rgb *= 1. - .45 * pud * wet;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), pud * wet * .94));`);
    if (!soft) s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tMirror;
        uniform mat4 uMirrorVP;
        uniform float uMirrorY, uMirror, uTime, uRain, uNightK;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uNightK>.001 && vWP.x>158. && vWP.x<196. && vWP.z<24. && vWP.z>-57.) {
          vec2 bay = vec2((vWP.x-167.)*.137, (fract((vWP.z+20.)/8.5)-.5)*1.51);
          float wash = exp(-dot(bay,bay));
          totalEmissiveRadiance += vec3(1.,.69,.283)*uNightK*diffuseColor.rgb*wash*.87;
        }
        // 校名石地灯的漫射光池和湿砖上的宽高光。
        vec2 slab = abs(vWP.xz-vec2(${nameStone.x},${nameStone.z}));
        if (uNightK>.001 && slab.x<10. && slab.y<10.) {
          vec2 delta = slab-vec2(2.63,1.73);
          float pool = exp(-dot(delta,delta)*.56);
          float sheen = exp(-dot(delta*vec2(3.,.65),delta*vec2(3.,.65)));
          float bounce = exp(-.088*dot(slab,slab));
          totalEmissiveRadiance += vec3(1.,.53,.24)*uNightK*((pool*.98+bounce*.31)*diffuseColor.rgb+sheen*(.16+.46*wet));
        }
        // 场灯投在跑道和草坪上的漫射光，用场地坐标衰减，避免给全校增加四盏实时灯。
        vec2 field = abs(vWP.xz - vec2(-269.5,-254.));
        if (uNightK>.001 && field.x<54. && field.y<95.) {
          float fade = (1.-smoothstep(47.,54.,field.x)) * (1.-smoothstep(83.,95.,field.y));
          vec2 beam = (field - vec2(28.,47.))/vec2(34.,41.);
          totalEmissiveRadiance += uNightK*fade*diffuseColor.rgb*(${soft ? '.58+.77' : '.14+.26'}*exp(-dot(beam,beam)));
        }`)
      .replace('#include <opaque_fragment>', `// 雨点的圆波固定在世界坐标，每格一圈，远处淡出以免闪烁。
        if (wet > .01 && pud > .01) {
          vec3 eye = cameraPosition - vWP;
          float dist = length(eye), facing = clamp(eye.y / max(dist, .01), 0., 1.);
          vec2 ripple = vec2(0.);
          if (uRain > .01 && dist < 15.) {
            vec2 cell = vWP.xz * 1.85, key = floor(cell);
            vec2 d = fract(cell) - .5 + (vec2(gh(key + 7.), gh(key - 9.)) - .5) * .34;
            float age = fract(uTime * 1.55 + gh(key)), radius = length(d);
            float wave = (radius - .31 * age) * 40.;
            float weight = (1. - age) * uRain * (1. - smoothstep(6., 15., dist)) * exp(-wave * wave * .55);
            ripple = d / max(.001, radius) * wave * weight;
            outgoingLight += vec3(.32, .38, .44) * weight * pud * wet * (.05 + dot(outgoingLight, vec3(.333)));
          }
          if (uMirror > .001 && dist < 75. && abs(vWP.y) < .01) {
            vec4 q = uMirrorVP * vec4(vWP.x, 2. * uMirrorY, vWP.z, 1.);
            vec2 uv = q.xy / max(.001, q.w);
            vec2 border = smoothstep(vec2(0.), vec2(.055), min(uv, 1. - uv));
            vec2 jitter = (vec2(gn(vWP.xz * 7.), gn(vWP.xz * 11.)) - .5) * .011 + ripple * .042;
            uv += jitter * vec2(.5, 1.);
            vec2 blur = vec2(.0008, .0025) * (2. - pud);
            vec3 mirror = (texture2D(tMirror, uv).rgb * 2. + texture2D(tMirror, uv + blur).rgb + texture2D(tMirror, uv - blur).rgb) * .25;
            float fresnel = .18 + .62 * pow(1. - facing, 3.);
            outgoingLight = mix(outgoingLight, mirror, border.x * border.y * fresnel * pud * uMirror * (1. - smoothstep(25., 75., dist)));
          }
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'surf' + soft + wild + tar + worn;
  return m;
}

const lineOff = (r: Ring, d: number): Ring => {
  const n = r.length / 2, o = new Float32Array(r.length);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = r[b * 2] - r[a * 2], dz = r[b * 2 + 1] - r[a * 2 + 1], L = Math.hypot(dx, dz) || 1;
    o[i * 2] = r[i * 2] - (dz / L) * d; o[i * 2 + 1] = r[i * 2 + 1] + (dx / L) * d;
  }
  return o;
};
function dashes(m: Mesher, r: Ring, w: number, on: number, off: number) {
  let acc = 0;
  for (let i = 2; i < r.length; i += 2) {
    const ax = r[i - 2], az = r[i - 1], dx = r[i] - ax, dz = r[i + 1] - az, L = Math.hypot(dx, dz); if (L < 0.01) continue;
    let t = 0;
    while (t < L) { const ph = acc % (on + off), step = Math.min(L - t, (ph < on ? on : on + off) - ph + 1e-3); if (ph < on) m.ribbon(Float32Array.of(ax + (dx * t) / L, az + (dz * t) / L, ax + (dx * (t + step)) / L, az + (dz * (t + step)) / L), w, 0, 1, false); t += step; acc += step; }
  }
}
/** 最小面积外接矩形 */
export function obb(r: Ring): { cx: number; cz: number; ax: number; az: number; w: number; h: number } {
  let best = { cx: 0, cz: 0, ax: 1, az: 0, w: 1, h: 1 }, ba = Infinity;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    let ux = r[i] - r[j], uz = r[i + 1] - r[j + 1]; const L = Math.hypot(ux, uz); if (L < 2) continue; ux /= L; uz /= L;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let k = 0; k < r.length; k += 2) { const p = r[k] * ux + r[k + 1] * uz, q = -r[k] * uz + r[k + 1] * ux; a = Math.min(a, p); b = Math.max(b, p); c = Math.min(c, q); d = Math.max(d, q); }
    const A = (b - a) * (d - c);
    if (A < ba) { ba = A; const p = (a + b) / 2, q = (c + d) / 2; best = { cx: p * ux - q * uz, cz: p * uz + q * ux, ax: ux, az: uz, w: b - a, h: d - c }; }
  }
  if (best.h > best.w) best = { ...best, w: best.h, h: best.w, ax: -best.az, az: best.ax };
  return best;
}
export interface Court { sport: string; x: number; z: number; ax: number; az: number; L: number; W: number }

export function buildGround(c: Campus, uniforms: GroundUniforms): { group: THREE.Group; courts: Court[] } {
  const group = new THREE.Group(); let order = 8;
  const add = (m: Mesher, mat: THREE.Material) => { if (!m.count) return; const me = spatialMesh(m, mat, 1); me.receiveShadow = true; me.renderOrder = order; order -= 0.125; me.matrixAutoUpdate = false; group.add(me); };
  const S = (p: T.Pbr, o: Partial<Parameters<typeof surfaceMat>[1]> = {}) => surfaceMat(p, { uniforms, overlay: true, ...o });
  const [x0, z0, x1, z1] = c.bounds;

  // 底：带湖面开口的草地，边界外再接一圈远处地面
  const base = new Mesher(); for (const p of c.ground) base.flat(p, 0, 4);
  const far = 4200, bx0 = x0 - 160, bz0 = z0 - 160, bx1 = x1 + 160, bz1 = z1 + 160;
  for (const [a, b, d, e] of [[-far, -far, far, bz0], [-far, bz1, far, far], [-far, bz0, bx0, bz1], [bx1, bz0, far, bz1]]) base.flat([Float32Array.of(a, b, d, b, d, e, a, e)], 0, 4);
  fitRoad(base, lower);
  add(base, S(T.grassTex(), { color: 0xdad6c4, macro: 0.3 }));

  const areaMesh = (k: string, s: number) => { const m = new Mesher(); for (const a of c.areas) if (a.kind === k) for (const p of a.polys) m.flat(p, 0, s); fitRoad(m, lower); return m; };
  add(areaMesh('grass', 4), S(T.grassTex(), { color: 0xd2dcc0, macro: 0.22 }));
  add(areaMesh('forest', 5), S(T.forestTex(), { macro: 0.32 }));

  const kinds = (ks: string[]) => c.roads.filter((r) => ks.includes(r.kind));
  const rib = (rs: typeof c.roads, extra: number, s: number) => {
    const m = new Mesher();
    for (const r of rs) {
      const first = m.idx.length;
      m.ribbon(r.pts, r.w + extra, 0, s);
      fitRoad(m, r.bridge ? upper : lower, first);
    }
    return m;
  };
  const curb = S(T.concreteTex(), { color: 0xc9c5bb, macro: 0.1 });
  const asphalt = S(T.asphaltTex(), { macro: 0.16, rough: 0.92, ns: 0.42 });

  add(areaMesh('apron', 4), S(T.courtTex(), { color: 0x277f70, macro: .15 }));
  add(areaMesh('parking', 4), S(T.asphaltTex(), { color: 0xd5d8da, macro: 0.12 }));
  const cars = kinds(['primary', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'service']);
  add(rib(cars, 0.34, 3), curb);
  const walks = kinds(['footway', 'pedestrian', 'path', 'steps']); // 过街处的引道也铺砖，车行道会盖在上面
  add(rib(walks, 0.3, 3), curb);
  const plaza = new Mesher(), court = new Mesher();
  for (const a of c.areas) if (a.kind==='plaza') for (const p of a.polys) {
    if (a.name==='工大广场' || pointInPoly(nameStone.x,nameStone.z,p)) court.flat(p,0,3.02);
    else plaza.flat(p,0,4);
  }
  fitRoad(plaza,lower);
  add(plaza, S(T.plazaTex(), { macro:.14 }));
  add(court, S(T.forecourtTex(), { macro:.18, rough:.64 }));
  add(rib(walks, 0, 2.2), S(T.pavingTex(), { macro: 0.16 }));
  const white = new Mesher(), yellow = new Mesher();
  const road = rib(cars, 0, 4);
  const paving = campusPaving(c, road, white, yellow);
  const paint = (col: number, worn = false) => S(T.courtTex(), { color: col, macro: 0.1, rough: 0.7, worn });
  add(paving.bands, S(T.plazaTex(), { color: 0xb7bbc2, macro: .14 }));
  add(rib(kinds(['cycleway']).filter(r => !teachingLane(r)), 0, 4), S(T.asphaltTex(), { color: 0xf0a894, macro: 0.12 }));
  add(paving.blue, paint(0x109cd4));
  add(paving.red, paint(0xc56653));
  add(road, asphalt);
  const runs = kerbRuns(c), index = new RoadIndex(c.roads), { iron, patches } = roadDetails(c, runs);
  add(patches, S(T.asphaltTex(), { color: 0x8d9096, macro: 0.05 }));
  add(paving.squares, S(T.grassTex(), { color: 0xb5be92, macro: .19 }));

  // 标线
  for (const r of cars) {
    const wi = white.idx.length, yi = yellow.idx.length;
    if (r.kind === 'primary') { dashes(white, r.pts, 0.15, 4, 6); white.ribbon(lineOff(r.pts, r.w / 2 - 0.35), 0.14, 0, 1, false); yellow.ribbon(lineOff(r.pts, -(r.w / 2 - 0.35)), 0.14, 0, 1, false); }
    else if (r.kind === 'secondary') { yellow.ribbon(lineOff(r.pts, 0.12), 0.11, 0, 1, false); yellow.ribbon(lineOff(r.pts, -0.12), 0.11, 0, 1, false); }
    else if (r.kind === 'tertiary') dashes(yellow, r.pts, 0.13, 2.5, 4);
    fitRoad(white, r.bridge ? upper : lower, wi);
    fitRoad(yellow, r.bridge ? upper : lower, yi);
  }
  const crossings = white.idx.length;
  for (const s of crossingStripes(c, index)) white.ribbon(s, 0.46, 0, 1, false); // 斑马线：条纹平行于车行方向
  fitRoad(white, lower, crossings);
  add(white, paint(0xe8e8e4, true)); add(yellow, paint(0xd9a92e, true));
  fitRoad(iron, lower); add(iron, S(T.ironTex(), { macro: 0.05, rough: 0.62, ns: 1 }));
  // 铺装上的树留出方形树池：石条围边，中间是露土和落叶
  const soil = new Mesher(), pits = new Mesher();
  for (const [x, z, kind, s] of c.trees) {
    if (c.groundSurface(x, z) !== Surf.Pave || Math.abs(c.hillAt(x, z)) > 0.001 || custom(x, z) || onBridge(x, z, 2)) continue;
    const h = (kind === 1 ? 1.15 : 0.62) * Math.max(0.9, s), near = c.roads.some((r) => !r.crossing && r.kind !== 'steps' && r.w < 5 && Math.abs(r.pts[0] - x) + Math.abs(r.pts[1] - z) < 400 && index.covers(x, z, 0.2, (o) => o === r));
    if (near) continue; // 贴着窄步道的树不围，免得石条伸进路中
    soil.flat([Float32Array.of(x - h, z - h, x + h, z - h, x + h, z + h, x - h, z + h)], 0, 5);
    for (const t of [-1, 1]) { pits.box(x, z + t * (h + 0.06), 0, 0.09, 2 * h + 0.24, 0.12, 0, 2); pits.box(x + t * (h + 0.06), z, 0, 0.09, 0.12, 2 * h, 0, 2); }
  }
  add(soil, S(T.forestTex(), { macro: 0.2 }));
  if (pits.count) { const mesh = spatialMesh(pits, new THREE.MeshStandardMaterial({ map: T.concreteTex().map, color: 0xd6d1c6, roughness: 0.9 })); mesh.receiveShadow = mesh.castShadow = true; mesh.matrixAutoUpdate = false; mesh.name = 'kerbs'; group.add(mesh); }
  const kerbMat = new THREE.MeshStandardMaterial({ ...T.kerbTex(), roughness: 0.9 }), kerbs = spatialMesh(buildKerbs(runs), kerbMat);
  kerbs.receiveShadow = true; kerbs.castShadow = true; kerbs.layers.enable(NEAR_SHADOW); kerbs.matrixAutoUpdate = false; kerbs.name = 'kerbs'; group.add(kerbs);

  // 运动场
  const courts: Court[] = [];
  add(areaMesh('track', 3), S(T.rubberTex(), { macro: 0.1 }));
  const turf = new Mesher(), blue = new Mesher(), green = new Mesher(), clay = new Mesher(), lines = new Mesher(), inner = new Mesher();
  for (const t of c.tracks) {
    const main = t.name.includes('中心体育场');
    for (const r of t.lanes) lines.ribbon(Float32Array.of(...r, r[0], r[1]), main ? .094 : .06, 0, 1, false);
    if (main) sprintLines(lines);
  }
  for (const a of c.areas) {
    if (a.kind !== 'pitch') continue;
    const target = /soccer|cricket/.test(a.sport) ? turf : a.sport.includes('basketball') ? green : a.sport.includes('tennis') && !a.sport.includes('table') ? blue : a.sport === 'fitness' ? clay : green;
    for (const p of a.polys) { target.flat(p, 0, 5); layCourts(a.sport, p, courts); }
  }
  for (const k of courts) courtLines(k, lines, inner);
  add(turf, S(T.turfTex(), { macro: 0.12 })); add(green, paint(0x3f7d5c)); add(blue, paint(0x3b6fa0)); add(clay, paint(0xb0705a)); add(inner, paint(0xa8543f)); add(lines, paint(0xf2f2ec));

  // 黄岗：独立的立体网格，正常参与深度测试
  const h = c.hill, hg = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j < h.nz; j++) for (let i = 0; i < h.nx; i++) { const x = h.x0 + i * h.cell, z = h.z0 + j * h.cell, y = h.h[j * h.nx + i]; pos.push(x, y > 0.02 ? y : -0.3, z); uv.push(x / 5, z / 5); }
  for (let j = 0; j < h.nz - 1; j++) for (let i = 0; i < h.nx - 1; i++) { const a = j * h.nx + i, q = [a, a + 1, a + h.nx, a + h.nx + 1]; if (q.every((k) => h.h[k] < 0.02)) continue; idx.push(q[0], q[2], q[1], q[1], q[2], q[3]); }
  hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); hg.setIndex(idx); hg.computeVertexNormals();
  const hm = new THREE.Mesh(hg, S(T.forestTex(), { overlay: false, macro: 0.35 })); hm.receiveShadow = true; hm.castShadow = true; group.add(hm);
  return { group, courts };
}

const SIZE: Record<string, [number, number, number, number]> = { // 长 宽 长向间距 宽向间距
  basketball: [28, 15, 4, 3], tennis: [23.77, 10.97, 10, 5], badminton: [13.4, 6.1, 2.5, 2], soccer: [0, 0, 0, 0],
};
function layCourts(sport: string, p: Poly, out: Court[]) {
  const key = Object.keys(SIZE).find((k) => sport.split(';')[0] === k); if (!key) return;
  const o = obb(p[0]);
  if (key === 'soccer') { if (o.w > 30) out.push({ sport: key, x: o.cx, z: o.cz, ax: o.ax, az: o.az, L: o.w - 5, W: o.h - 5 }); return; }
  const [L, W, gl, gw] = SIZE[key]; let best: Court[] = [];
  for (const turn of [false, true]) {
    const ux = turn ? -o.az : o.ax, uz = turn ? o.ax : o.az, w = turn ? o.h : o.w, h = turn ? o.w : o.h;
    const nx = Math.max(w >= L ? 1 : 0, Math.floor((w + gl) / (L + gl))), nz = Math.max(h >= W ? 1 : 0, Math.floor((h + gw) / (W + gw))), cur: Court[] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = ((i + 0.5) / nx - 0.5) * w, b = ((j + 0.5) / nz - 0.5) * h, x = o.cx + a * ux - b * uz, z = o.cz + a * uz + b * ux;
      let ok = true; for (const s of [-1, 1]) for (const t of [-1, 1]) if (!inside(x + (s * L * ux) / 2 - (t * W * uz) / 2, z + (s * L * uz) / 2 + (t * W * ux) / 2, p[0])) ok = false;
      if (ok) cur.push({ sport: key, x, z, ax: ux, az: uz, L, W });
    }
    if (cur.length > best.length) best = cur;
  }
  out.push(...best);
}
function inside(x: number, z: number, r: Ring) { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; }

function courtLines(k: Court, m: Mesher, inner: Mesher) {
  const P = (a: number, b: number): [number, number] => [k.x + a * k.ax - b * k.az, k.z + a * k.az + b * k.ax];
  const seg = (a: number, b: number, c: number, d: number, w = 0.06) => m.ribbon(Float32Array.of(...P(a, b), ...P(c, d)), w, 0, 1, false);
  const rect = (a: number, b: number, c: number, d: number, w = 0.06) => { seg(a, b, c, b, w); seg(c, b, c, d, w); seg(c, d, a, d, w); seg(a, d, a, b, w); };
  const arc = (cx: number, cz: number, r: number, a0: number, a1: number, w = 0.06) => { const n = 28, o: number[] = []; for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n; o.push(...P(cx + Math.cos(t) * r, cz + Math.sin(t) * r)); } m.ribbon(Float32Array.from(o), w, 0, 1, false); };
  const L = k.L / 2, W = k.W / 2;
  if (k.sport === 'basketball') {
    const q = [P(-L, -W), P(L, -W), P(L, W), P(-L, W)].flat(); inner.flat([Float32Array.from(q)], 0, 3);
    rect(-L, -W, L, W, 0.08); seg(0, -W, 0, W); arc(0, 0, 1.8, 0, Math.PI * 2);
    for (const s of [-1, 1]) { rect(s * L, -2.45, s * (L - 5.8), 2.45); arc(s * (L - 5.8), 0, 1.8, 0, Math.PI * 2); const c = s > 0 ? Math.PI : 0; arc(s * (L - 1.575), 0, 6.75, c - 1.36, c + 1.36); for (const t of [-1, 1]) seg(s * L, t * 6.6, s * (L - 2.99), t * 6.6); }
  } else if (k.sport === 'tennis') {
    rect(-L, -W, L, W, 0.08); for (const t of [-1, 1]) { seg(-L, t * 4.115, L, t * 4.115); seg(t * 6.4, -4.115, t * 6.4, 4.115); } seg(-6.4, 0, 6.4, 0);
  } else if (k.sport === 'badminton') { rect(-L, -W, L, W); for (const t of [-1, 1]) { seg(-L, t * 2.59, L, t * 2.59); seg(t * 1.98, -W, t * 1.98, W); seg(t * 1.98, 0, t * L, 0); } }
  else if (k.sport === 'soccer') { rect(-L, -W, L, W, 0.12); seg(0, -W, 0, W, 0.12); arc(0, 0, Math.min(9.15, W * 0.4), 0, Math.PI * 2, 0.12); const pw = Math.min(20.15, W * 0.7), pd = Math.min(16.5, L * 0.3); for (const s of [-1, 1]) { rect(s * L, -pw, s * (L - pd), pw, 0.12); rect(s * L, -pw * 0.45, s * (L - pd * 0.33), pw * 0.45, 0.12); } }
}

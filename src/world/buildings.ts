// 建筑：几何来自 OSM 轮廓，立面图案在着色器里按"层 × 开间"逐像素生成，因此近看窗框依然锐利。
import * as THREE from 'three';
import type { Building, Campus, Poly } from './campus';
import { Mesher, outward } from './geo';
import { hash2, makeRng } from '../util/math';
import * as T from '../engine/textures';

/** 立面样式编号（与着色器里的 st 对应） */
const STYLE: Record<string, number> = { eng: 0, teach: 1, library: 2, dorm: 3, gym: 4, canteen: 5, city: 6, misc: 7, plain: 8, station: 9, apart: 6, stand: 8 };

const FACADE = /* glsl */ `
varying vec2 vF; flat varying vec4 vB; // vF: 米制 uv；vB: 样式 层高 边长 种子
uniform float uLit; uniform float uNightK;
float fh(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec2 gW; // 屏幕像素对应的墙面尺寸；直接对连续的 vF 求导，避免开间边界处导数跳变
float bandX(float a, float b, float x){ float w = gW.x; return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
float bandY(float a, float b, float y){ float w = gW.y; return smoothstep(a - w, a + w, y) * (1. - smoothstep(b - w, b + w, y)); }
vec3 fCol; float fRough; vec3 fEmi; float fMetal;
void glass(float m, vec2 id, vec3 tint){ // m: 玻璃遮罩
  float r = fh(id + vB.w), on = step(fh(id * 1.7 + vB.w + 9.), uLit * (.35 + .65 * fh(vec2(vB.w, id.y)))) * uNightK;
  vec3 g = mix(tint, tint * 1.7 + .03, r * r); g = mix(g, vec3(.62,.6,.55), step(.84, r) * .55);
  fCol = mix(fCol, g, m); fRough = mix(fRough, .08 + .12 * r, m); fMetal = mix(fMetal, .35, m);
  vec3 warm = mix(vec3(1.,.78,.46), vec3(.86,.93,1.), step(.45, fh(id + 3.)));
  fEmi += m * on * warm * (.18 + .34 * fh(id + 5.)) * (.72 + .5 * smoothstep(.8, 3., mod(vF.y, vB.y)));
}
void facade(){
  float st = vB.x, H = vB.y, L = vB.z; vec2 p = vF; gW = fwidth(vF) * .7 + 1e-4; float fl = floor(p.y / H + .001), y = p.y - fl * H;
  float n = fh(floor(p * 3.) + vB.w); fRough = .88; fMetal = 0.; fEmi = vec3(0.);
  float ao = mix(.62, 1., smoothstep(0., 2.6, p.y)); // 贴地处压暗，充当接触阴影
  if (st < 1.5) { // 工学馆 / 教学楼：混凝土横向楼板 + 通长窗 + 木色与橙黄色板
    float bay = L / max(1., floor(L / 4.2 + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; vec2 id = vec2(bx, fl);
    fCol = st < .5 ? vec3(.70,.685,.645) : vec3(.745,.73,.69);
    float par = bandY(0., 1.02, y); fCol *= mix(1., .93, par);
    float win = bandY(1.02, H - .75, y) * bandX(.18, bay - .18, x);
    float rnd = fh(id + vB.w * 3.1);
    vec3 acc = rnd < .10 ? vec3(.80,.42,.16) : rnd < .17 ? vec3(.86,.66,.24) : rnd < .30 ? vec3(.52,.36,.22) : vec3(0.);
    float isAcc = step(.01, acc.r) * bandX(.18, bay * .5, x);
    fCol = mix(fCol, acc, win * isAcc);
    float mul = 1. - max(bandX(bay*.5-.035, bay*.5+.035, x), max(bandX(bay*.25-.025,bay*.25+.025,x), max(bandX(bay*.75-.025,bay*.75+.025,x), bandY(H-1.55,H-1.49,y))));
    fCol = mix(fCol, vec3(.33,.33,.32), win * (1.-isAcc) * (1. - mul));
    glass(win * (1. - isAcc) * mul, vec2(bx * 2. + step(bay*.5, x), fl), vec3(.075,.105,.12));
    fCol = mix(fCol, vec3(.60,.585,.55), bandY(H-.75, H-.68, y)); fCol *= mix(.55, 1., smoothstep(H, H - 1.3, y) * .6 + .4); // 挑板下方的阴影
  } else if (st < 2.5) { // 图书馆：深蓝黑色金属百叶
    float s = fract(p.y / .3); fCol = mix(vec3(.028,.036,.056), vec3(.062,.076,.108), smoothstep(.1,.9,s));
    float v = bandX(.0,.06,fract(p.x/1.2)*1.2); fCol = mix(fCol, vec3(.10,.12,.16), v*.6); fRough = .46; fMetal = .4;
    float bay = 3.; vec2 id = floor(vec2(p.x / bay, p.y / 4.2)); float w = step(.82, fh(id + vB.w)); vec2 q = vec2(mod(p.x, bay), mod(p.y, 4.2));
    glass(w * bandX(.12, bay-.12, q.x) * bandY(1.4, 3.1, q.y), id, vec3(.05,.07,.09)); ao = 1.;
  } else if (st < 3.5) { // 宿舍：白灰墙 + 赭橙色外廊栏板
    float bay = L / max(1., floor(L / 3.6 + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; vec2 id = vec2(bx, fl);
    float side = step(L, 24.); fCol = mix(vec3(.80,.785,.75), vec3(.73,.40,.26), side * step(.5, fract(fl * .5)) * .0);
    float door = bandX(.35, 1.25, x) * bandY(0., 2.25, y), win = bandX(1.6, bay - .35, x) * bandY(1.0, 2.45, y);
    fCol = mix(fCol, mix(vec3(.30,.42,.50), vec3(.42,.36,.30), step(.5, fh(vec2(vB.w)))), door * (1. - side));
    float fr = 1. - bandX(bay*.5+.55, bay*.5+.6, x); fCol = mix(fCol, vec3(.75), win * (1.-fr));
    glass(win * fr * (1. - side * step(.4, fh(id))), id, vec3(.09,.12,.14));
    float cl = step(.62, fh(id + 21.)) * (1.-side) * bandX(1.5, bay - .6, x) * bandY(1.55, 2.3, y); // 晾着的衣服
    vec3 cc = .5 + .5 * cos(6.283 * (fh(vec2(floor(x / .45), bx + fl * 7.) + vB.w) + vec3(0.,.33,.67))); fCol = mix(fCol, mix(cc, vec3(.85), .35), cl * step(.12, fract(x / .45)) * .85);
    fCol *= mix(.6, 1., smoothstep(H, H - 1.1, y) * .5 + .5);
  } else if (st < 4.5) { // 体育馆：白色金属板 + 竖条高窗
    fCol = vec3(.80,.82,.83); fCol *= .96 + .04 * step(.04, fract(p.x / 1.5)); fRough = .42; fMetal = .25;
    float bay = 6.; vec2 id = vec2(floor(p.x / bay), 0.); glass(bandY(.6, bay-.6, mod(p.x,bay)) * bandY(1.0, 4.4, p.y) * (1.-bandY(bay*.5-.05,bay*.5+.05,mod(p.x,bay))), id, vec3(.10,.17,.22));
    fCol = mix(fCol, vec3(.60,.10,.13), bandY(5.2, 5.9, p.y));
  } else if (st < 5.5) { // 饭堂：米白墙 + 大玻璃 + 砖红饰带
    float bay = L / max(1., floor(L / 5. + .5)), bx = floor(p.x / bay), x = p.x - bx * bay;
    fCol = vec3(.84,.80,.73); fCol = mix(fCol, vec3(.66,.25,.18), bandY(H - .7, H - .15, y));
    float m = bandX(.35, bay-.35, x) * bandY(.45, H-1.1, y) * (1. - bandX(bay*.5-.04, bay*.5+.04, x)) * (1. - bandY(2.35, 2.42, y)); glass(m, vec2(bx, fl), vec3(.11,.14,.15));
    fEmi = m * smoothstep(.42, .6, uLit) * uNightK * vec3(1.,.80,.52) * (.20 + .10 * fh(vec2(bx, fl + 7.)) + .22 * smoothstep(1.2, H - 1.2, y)); // 营业时间整层亮灯
  } else if (st < 6.5) { // 公寓 / 周边住宅
    float bay = L / max(1., floor(L / 3.8 + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; vec2 id = vec2(bx, fl); float t = fh(vec2(vB.w, 2.));
    fCol = t < .4 ? vec3(.78,.74,.67) : t < .7 ? vec3(.72,.66,.58) : vec3(.80,.79,.77); fCol = mix(fCol, fCol * vec3(.86,.72,.62), step(.5, fract(bx * .5)) * step(.5, t) * .7);
    glass(bandX(.7, bay-.7, x) * bandY(.95, H-.65, y) * (1.-bandX(bay*.5-.03,bay*.5+.03,x)), id, vec3(.10,.13,.15)); fCol = mix(fCol, vec3(.9), bandX(.55, bay-.55, x) * bandY(.8,.95,y));
  } else if (st < 7.5) { // 村屋 / 小建筑
    float bay = L / max(1., floor(L / 3. + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; float t = fh(vec2(vB.w, 4.));
    fCol = t < .3 ? vec3(.74,.70,.63) : t < .55 ? vec3(.66,.52,.44) : t < .8 ? vec3(.72,.74,.73) : vec3(.55,.42,.36); fCol *= .93 + .07 * step(.08, fract(p.y * 5.)) ;
    glass(bandX(.8, bay-.8, x) * bandY(1.0, 2.35, y), vec2(bx, fl), vec3(.11,.13,.14));
  } else if (st < 8.5) { fCol = vec3(.74,.725,.69) * (.96 + .04 * step(.03, fract(p.x / 2.4))); }
  else { fCol = vec3(.76,.79,.81); fRough = .4; float x = mod(p.x, 2.4); glass(bandX(.05,2.35,x) * bandY(.4, 4.2, y), vec2(floor(p.x/2.4), fl), vec3(.12,.18,.22)); }
  fCol *= ao * (.985 + .03 * n);
}`;

export function facadeMaterial(u: { uLit: { value: number }; uNightK: { value: number } }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLit = u.uLit; s.uniforms.uNightK = u.uNightK;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aB; flat varying vec4 vB; varying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = aB; vF = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FACADE)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfacade(); diffuseColor.rgb = fCol;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fEmi;');
  };
  m.defines = { USE_UV: '' };
  return m;
}

/** 立面竖墙：uv 为米制，附带样式属性 */
function wallFacade(m: Mesher, polys: Poly[], y0: number, y1: number, style: number, fh: number, seed: number) {
  for (const p of polys) p.forEach((r, i) => {
    for (const e of outward(r, i > 0)) {
      const st = e.L < 2.2 && style !== 2 ? STYLE.plain : style;
      m.quad([e.ax, y0, e.az], [e.bx, y0, e.bz], [e.bx, y1, e.bz], [e.ax, y1, e.az], [e.nx, 0, e.nz], [0, y0, e.L, y1]);
      for (let k = 0; k < 4; k++) m.ex('aB', st, fh, e.L, seed);
    }
  });
}
/** 环形挑板：外圈 outer，厚度 [y0,y1]，只画外侧面和上下底 */
function plate(m: Mesher, polys: Poly[], y0: number, y1: number, s = 3) { for (const p of polys) { m.flat(p, y1, s); m.flat(p, y0, s, false); p.forEach((r, i) => m.wall(r, y0, y1, i > 0, s)); } }

export function buildBuildings(c: Campus): { group: THREE.Group; uniforms: { uLit: { value: number }; uNightK: { value: number } } } {
  const group = new THREE.Group(), uniforms = { uLit: { value: 0 }, uNightK: { value: 0 } }, fm = facadeMaterial(uniforms);
  const con = T.concreteTex(), concrete = new THREE.MeshStandardMaterial({ map: con.map, normalMap: con.normalMap, color: 0xe6e0d4, roughness: 0.9 }); concrete.normalScale.set(0.5, 0.5);
  const roofM = new THREE.MeshStandardMaterial({ map: con.map, color: 0xb9b2a6, roughness: 0.95 });
  const orange = new THREE.MeshStandardMaterial({ map: con.map, color: 0xd08a5c, roughness: 0.85 });
  const deckRail = new THREE.MeshStandardMaterial({ color: 0xd8b45a, roughness: 0.45, metalness: 0.5 });
  // 按 320 米分块合并，兼顾合批和视锥剔除
  const chunks = new Map<string, { f: Mesher; c: Mesher; r: Mesher; o: Mesher; y: Mesher }>();
  const chunk = (b: Building) => { const k = `${Math.floor(b.cx / 320)},${Math.floor(b.cz / 320)}`; let v = chunks.get(k); if (!v) chunks.set(k, (v = { f: new Mesher().attr('aB', 4), c: new Mesher(), r: new Mesher(), o: new Mesher(), y: new Mesher() })); return v; };

  c.buildings.forEach((b, bi) => {
    const k = chunk(b), seed = Math.floor(hash2(bi, 7) * 97) + 0.5, style = STYLE[b.kind] ?? 7;
    if (b.kind === 'library') return; // 见 library.ts
    const rnd = makeRng(bi * 31 + 5);
    b.slabs.forEach((s, i) => {
      wallFacade(k.f, s.polys, s.y0, s.y1, style, b.fh, seed);
      const last = i === b.slabs.length - 1;
      for (const p of s.polys) { k.r.flat(p, s.y1, 3); if (s.y0 > 0.1) k.r.flat(p, s.y0, 3, false); if (last) p.forEach((r, q) => { // 女儿墙
        const t = b.kind === 'station' ? 0.3 : 1; k.c.wall(r, s.y1 - 0.02, s.y1 + t, q > 0, 3); for (const e of outward(r, q > 0)) { const w = 0.3; k.c.quad([e.ax, s.y1 + t, e.az], [e.bx, s.y1 + t, e.bz], [e.bx - e.nx * w, s.y1 + t, e.bz - e.nz * w], [e.ax - e.nx * w, s.y1 + t, e.az - e.nz * w], [0, 1, 0]); k.c.quad([e.bx - e.nx * w, s.y1, e.bz - e.nz * w], [e.ax - e.nx * w, s.y1, e.az - e.nz * w], [e.ax - e.nx * w, s.y1 + t, e.az - e.nz * w], [e.bx - e.nx * w, s.y1 + t, e.bz - e.nz * w], [-e.nx, 0, -e.nz]); }
      }); }
    });
    const box = b.box, small = (box[2] - box[0]) * (box[3] - box[1]) < 500;
    // 屋顶机房、水箱、空调
    for (let i = 0; i < (small ? 1 : 5); i++) { const x = box[0] + (box[2] - box[0]) * (0.15 + 0.7 * rnd()), z = box[1] + (box[3] - box[1]) * (0.15 + 0.7 * rnd()); if (inside(b, x, z, 2.5) && b.kind !== 'station' && b.kind !== 'stand') k.c.box(x, z, b.h, b.h + 1 + rnd() * 2, 1.6 + rnd() * 3, 1.6 + rnd() * 2.4, 0, 3); }

    if (b.ledge && (b.kind === 'eng' || b.kind === 'teach')) {
      for (let f = 1; f <= b.levels && f * b.fh <= b.h + 0.1; f++) { const y = f * b.fh; plate(k.c, b.ledge, y - 0.34, y - 0.06); }
      // 竖向遮阳片
      const top = b.slabs[b.slabs.length - 1];
      for (const p of top.polys) p.forEach((r, i) => { for (const e of outward(r, i > 0)) { if (e.L < 8) continue; const n = Math.max(1, Math.round(e.L / 8.4)); for (let q = 0; q <= n; q++) { const t = q / n, x = e.ax + (e.bx - e.ax) * t + e.nx * 0.55, z = e.az + (e.bz - e.az) * t + e.nz * 0.55; k.c.box(x, z, Math.max(top.y0, 0), b.h + (b.roof ? 3.4 : 0), 0.4, 0.75, Math.atan2(e.nx, e.nz), 3); } } });
    }
    if (b.roof) { // 大屋顶：架在柱子上的平板，中庭上方是格栅
      const y = b.h + 3.4; plate(k.c, b.roof, y, y + 0.55, 4);
      for (const p of b.slabs[b.slabs.length - 1].polys) for (const h of p.slice(1)) { let a = 1e9, d = 1e9, e = -1e9, f = -1e9; for (let i = 0; i < h.length; i += 2) { a = Math.min(a, h[i]); e = Math.max(e, h[i]); d = Math.min(d, h[i + 1]); f = Math.max(f, h[i + 1]); } for (let x = a + 2; x < e; x += 3.2) k.c.box(x, (d + f) / 2, y + 0.1, y + 0.45, 0.28, f - d, 0, 3, true); }
    }
    if (b.ledge && b.kind === 'dorm') for (let f = 1; f < b.levels; f++) {
      const y = f * b.fh; plate(k.c, b.ledge, y - 0.16, y, 3);
      for (const p of b.ledge) p.forEach((r, i) => { k.o.wall(r, y - 0.16, y + 0.78, i > 0, 3); for (const e of outward(r, i > 0)) { const w = 0.14; k.o.quad([e.bx - e.nx * w, y, e.bz - e.nz * w], [e.ax - e.nx * w, y, e.az - e.nz * w], [e.ax - e.nx * w, y + 0.78, e.az - e.nz * w], [e.bx - e.nx * w, y + 0.78, e.bz - e.nz * w], [-e.nx, 0, -e.nz]); k.o.quad([e.ax, y + 0.78, e.az], [e.bx, y + 0.78, e.bz], [e.bx - e.nx * w, y + 0.78, e.bz - e.nz * w], [e.ax - e.nx * w, y + 0.78, e.az - e.nz * w], [0, 1, 0]); if (e.L > 1) k.y.box((e.ax + e.bx) / 2 - e.nx * 0.07, (e.az + e.bz) / 2 - e.nz * 0.07, y + 1.05, y + 1.12, e.L, 0.07, Math.atan2(e.nx, e.nz)); } });
    }
    if (b.kind === 'gym' && b.name === '体育馆') { // 体育馆的大坡屋盖
      const [x0, z0, x1, z1] = b.box, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, y = b.h + 1, q = [[x0 - 3, z0 - 3], [x1 + 3, z0 - 3], [x1 + 3, z1 + 3], [x0 - 3, z1 + 3]];
      for (let i = 0; i < 4; i++) { const a = q[(i + 1) % 4], d = q[i], n = new THREE.Vector3().crossVectors(new THREE.Vector3(d[0] - a[0], 0, d[1] - a[1]), new THREE.Vector3(cx - a[0], 9, cz - a[1])).normalize(); if (n.y < 0) n.negate(); const I = k.r.count; k.r.v(a[0], y, a[1], n.x, n.y, n.z, 0, 0); k.r.v(d[0], y, d[1], n.x, n.y, n.z, 20, 0); k.r.v(cx, y + 9, cz, n.x, n.y, n.z, 10, 20); k.r.idx.push(I, I + 1, I + 2); k.c.quad([d[0], y - 1.2, d[1]], [a[0], y - 1.2, a[1]], [a[0], y, a[1]], [d[0], y, d[1]], [0, 0, 1]); }
    }
  });
  for (const v of chunks.values()) for (const [m, mt] of [[v.f, fm], [v.c, concrete], [v.r, roofM], [v.o, orange], [v.y, deckRail]] as const) {
    if (!m.count) continue; const me = new THREE.Mesh(m.build(), mt); me.castShadow = me.receiveShadow = true; me.matrixAutoUpdate = false; group.add(me);
  }
  return { group, uniforms };
}
function inside(b: Building, x: number, z: number, m: number) { const t = b.slabs[b.slabs.length - 1]; return [[0, 0], [m, m], [-m, m], [m, -m], [-m, -m]].every(([a, d]) => t.polys.some((p) => { let c = false; p.forEach((r) => { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z + d !== r[j + 1] > z + d && x + a < ((r[j] - r[i]) * (z + d - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; }); return c; })); }

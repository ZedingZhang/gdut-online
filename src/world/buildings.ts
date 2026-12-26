// 建筑：几何来自 OSM 轮廓，立面图案在着色器里按"层 × 开间"逐像素生成，因此近看窗框依然锐利。
import * as THREE from 'three';
import type { Building, Campus, Poly } from './campus';
import { Mesher, outward } from './geo';
import { hash2, makeRng } from '../util/math';
import * as T from '../engine/textures';

/** 立面样式编号（与着色器里的 st 对应） */
const STYLE: Record<string, number> = { eng: 0, teach: 1, library: 2, dorm: 3, gym: 4, canteen: 5, city: 6, misc: 7, plain: 8, station: 9, apart: 6, stand: 8 };

const FACADE = /* glsl */ `
varying vec2 vF; flat varying vec4 vB; varying vec3 vFN, vFP; // vF: 米制 uv；vB: 样式 层高 边长 种子；vFN/vFP: 世界法线与位置
uniform float uLit, uNightK, uDay; uniform vec3 uSunD;
float fh(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1,1)),f.x),f.y); }
vec2 gW; // 屏幕像素对应的墙面尺寸；直接对连续的 vF 求导，避免开间边界处导数跳变
float bandX(float a, float b, float x){ float w = gW.x; return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
float bandY(float a, float b, float y){ float w = gW.y; return smoothstep(a - w, a + w, y) * (1. - smoothstep(b - w, b + w, y)); }
vec3 fCol; float fRough; vec3 fEmi; float fMetal, fGl, fK; vec3 fT, fS; vec2 fTilt; // fT: 视线在墙面坐标系里的方向（z 朝室内）；fS: 太阳方向（z 朝室外）；fK: 近处为 1，远处退回平面画法
/** 有进深的窗洞：r 是洞口矩形，视线落在侧壁上就画侧壁，否则 h 是玻璃面上的点；lit 是窗框投影后的受光 */
float recess(vec2 q, vec4 r, float dep, out vec2 h, out float lit){
  float m = bandX(r.x, r.z, q.x) * bandY(r.y, r.w, q.y), d = dep * fK; h = q + fT.xy / max(fT.z, .15) * d;
  float g = step(r.x, h.x) * step(h.x, r.z) * step(r.y, h.y) * step(h.y, r.w); vec2 e = h + fS.xy / max(fS.z, .12) * d;
  lit = mix(.85, smoothstep(r.x - .03, r.x + .03, e.x) * (1. - smoothstep(r.z - .03, r.z + .03, e.x)) * smoothstep(r.y - .03, r.y + .03, e.y) * (1. - smoothstep(r.w - .03, r.w + .03, e.y)), fK * step(.02, fS.z)); lit = mix(.32, 1., lit);
  fCol *= mix(1., h.y > r.w ? .42 : h.y < r.y ? .96 : .66, m * (1. - g)); return m * g;
}
/** 玻璃：m 遮罩，q 玻璃面坐标，room 房间开间与层高。近处按视线与房间盒子求交，画出墙、天花、灯和桌柜 */
void glass(float m, vec2 id, vec3 tint, vec2 q, vec2 room, float lit){
  if (m < .001) return;
  float reading = step(9.5, vB.x);
  float r = fh(id + vB.w), on = step(fh(id * 1.7 + vB.w + 9.), uLit * mix(.35 + .65 * fh(vec2(vB.w, id.y)), 1.12, reading)) * uNightK;
  float cur = (1. - reading) * max(step(.86, r), step(.6, r) * step(q.x, room.x * (.12 + .3 * fh(id + 41.)))); vec3 g = mix(tint, tint * 1.6 + .02, r * r) * .8;
  vec3 cc = mix(vec3(.66,.63,.56), vec3(.46,.55,.60), step(.5, fh(id + 51.))) * (.82 + .18 * sin(q.x * 38. + sin(q.y * 2.) * .6)); g = mix(g, cc * lit * .8, cur * .72);
  fCol = mix(fCol, g, m); fRough = mix(fRough, .05 + .07 * r + cur * .1, m); fMetal = mix(fMetal, .38 * (1. - cur * .8), m); fGl = max(fGl, m); fTilt += (vec2(fh(id + 31.), fh(id + 33.)) - .5) * .045 * m;
  vec3 warm = mix(vec3(1.,.71,.39), vec3(.85,.93,1.), step(.45, fh(id + 3.))); float glow = .18 + .31 * fh(id + 5.);
  vec3 flat_ = on * warm * glow * (.72 + .5 * smoothstep(.8, 3., q.y)), ins = flat_;
  if (fK > .01) {
    // 使平行于房间壁面的视线也有有限的交点。
    vec2 slope = (step(0., fT.xy) * 2. - 1.) * max(abs(fT.xy), vec2(.0001));
    vec3 o = vec3(clamp(q, vec2(.01), room - .01), 0.), D = vec3(room, 4.5 + 2.5 * fh(id + 2.)), dir = vec3(slope, max(fT.z, .08)), tt = (step(0., dir) * D - o) / dir; float t = min(tt.x, min(tt.y, tt.z)); vec3 p = o + dir * t;
    vec3 wall = mix(vec3(.74,.71,.64), vec3(.60,.66,.66), fh(id + 11.)), ic; float lamp = 0.;
    if (t == tt.y) { ic = dir.y > 0. ? vec3(.80) : vec3(.44,.37,.30); float f = fract(p.z / 2.3); lamp = dir.y > 0. ? step(.42, f) * step(f, .56) * step(.2, p.x / room.x) * step(p.x / room.x, .8) : 0.; }
    else { ic = t == tt.z ? wall : wall * .78; float u = t == tt.z ? p.x : p.z, c = fh(vec2(floor(u / .9), id.x + id.y * 7.)); ic = mix(ic, mix(vec3(.30,.21,.14), vec3(.36,.40,.42), c), step(p.y, .75 + 1.2 * step(.7, c)) * step(.3, c)); }
    float hitY = step(tt.y, min(tt.z, tt.x));
    float coving = smoothstep(room.y - .55, room.y, p.y);
    float wash = (.68 + .32 * coving) * (.74 + .26 * cos(2.73 * p.z - 3.08));
    // 图书馆窗后增加木色书架、隔板和书脊，使用已经求出的室内交点。
    if (reading > .5 && hitY < .5 && p.y < 2.18) {
      float x = t == tt.z ? p.x : p.z;
      float shelf = fract(p.y / .39), book = fh(vec2(floor(x * 8.), floor(p.y / .39)));
      vec3 cover = mix(vec3(.18,.28,.37), vec3(.65,.29,.11), book);
      ic = shelf < .1 ? vec3(.65,.47,.31) : shelf < .68 + .28 * book ? cover : vec3(.13,.10,.08);
    }
    ins = ic * uDay * (.03 + .17 * exp(-p.z * .42)) + on * warm * (ic * glow * 1.92 * wash + lamp * 1.65);
    ins = mix(ins, flat_ * .8 + uDay * .02, cur * .85);
    ins = mix(flat_, ins, fK);
  }
  // 玻璃的天光随视角和时段变化。窗框下沿有一条柔和的接触阴影。
  float grazing = pow(1. - clamp(fT.z, 0., 1.), 3.);
  float sky = smoothstep(-.12, .32, fT.y + .05 * (r - .5));
  vec3 reflection = mix(vec3(.037,.062,.055), vec3(.125,.225,.34), sky);
  float shade = 1. - .27 * fK * smoothstep(.75, 1., q.y / room.y);
  fEmi += m * shade * (ins + reflection * (uDay * (.45 + .88 * grazing) + .025) * (1. - .58 * cur));
}
void facade(){
  float st = vB.x, H = vB.y, L = vB.z; vec2 p = vF; gW = fwidth(vF) * .7 + 1e-4; float fl = floor(p.y / H + .001), y = p.y - fl * H;
  vec3 N = normalize(vFN), U = vec3(N.z, 0., -N.x), I = normalize(vFP - cameraPosition); fT = vec3(dot(I, U), I.y, -dot(I, N)); fS = vec3(dot(uSunD, U), uSunD.y, dot(uSunD, N)); fK = 1. - smoothstep(.02, .11, max(gW.x, gW.y));
  float n = fh(floor(p * 3.) + vB.w); fRough = .88; fMetal = 0.; fEmi = vec3(0.); fGl = 0.; fTilt = vec2(0.);
  float ao = mix(.72, 1., smoothstep(0., 2.2, p.y)), lit, g; vec2 h; // 贴地处压暗，充当接触阴影
  if (st < 1.5) { // 工学馆 / 教学楼：混凝土横向楼板 + 通长窗 + 木色与橙黄色板
    float bay = L / max(1., floor(L / 4.2 + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; vec2 id = vec2(bx, fl);
    fCol = st < .5 ? vec3(.70,.685,.645) : vec3(.745,.73,.69);
    float par = bandY(0., 1.02, y); fCol *= mix(1., .93, par); fCol *= 1. - .22 * bandY(.98, 1.02, y);
    fCol = mix(fCol, vec3(.60,.585,.55), bandY(H-.75, H-.68, y)); fCol *= mix(.55, 1., smoothstep(H, H - 1.3, y) * .6 + .4); // 挑板下方的阴影
    float rnd = fh(id + vB.w * 3.1);
    vec3 acc = rnd < .10 ? vec3(.80,.42,.16) : rnd < .17 ? vec3(.86,.66,.24) : rnd < .30 ? vec3(.52,.36,.22) : vec3(0.);
    vec4 r = vec4(.18, 1.02, bay - .18, H - .75); g = recess(vec2(x, y), r, .3, h, lit);
    float isAcc = step(.01, acc.r) * step(h.x, bay * .5);
    fCol = mix(fCol, acc * lit * (.9 + .1 * step(.06, fract(h.x / .3))), g * isAcc);
    float mul = 1. - max(bandX(bay*.5-.035, bay*.5+.035, h.x), max(bandX(bay*.25-.025,bay*.25+.025,h.x), max(bandX(bay*.75-.025,bay*.75+.025,h.x), max(bandY(H-1.55,H-1.49,h.y), max(1. - bandX(r.x+.05, r.z-.05, h.x), 1. - bandY(r.y+.05, r.w-.05, h.y))))));
    fCol = mix(fCol, vec3(.36,.36,.35) * lit, g * (1.-isAcc) * (1. - mul));
    glass(g * (1. - isAcc) * mul, vec2(bx * 2. + step(bay*.5, h.x), fl), vec3(.075,.105,.12), vec2(mod(h.x, bay*.5), h.y), vec2(bay*.5, H - .35), lit);
  } else if (st < 2.5) { // 图书馆：深蓝黑色金属百叶
    float s = fract(p.y / .3), sk = 1. - smoothstep(.06, .2, gW.y); fCol = mix(vec3(.045,.056,.082), mix(vec3(.028,.036,.056), vec3(.066,.08,.112), smoothstep(.1,.9,s)) * mix(1., .45, smoothstep(.12, 0., s)), sk);
    float v = bandX(.0,.06,fract(p.x/1.2)*1.2); fCol = mix(fCol, vec3(.10,.12,.16), v*.6); fRough = .42; fMetal = .4; fTilt.y = (s - .5) * .35 * sk;
    float bay = 3.; vec2 id = floor(vec2(p.x / bay, p.y / 4.2)); float w = step(.82, fh(id + vB.w)); vec2 q = vec2(mod(p.x, bay), mod(p.y, 4.2));
    if (w > .5) { g = recess(q, vec4(.12, 1.4, bay-.12, 3.1), .25, h, lit); fTilt *= 1. - g; glass(g, id, vec3(.05,.07,.09), h, vec2(bay, 3.6), lit); } ao = 1.;
  } else if (st < 3.5) { // 宿舍：白灰墙 + 赭橙色外廊栏板
    float bay = L / max(1., floor(L / 3.6 + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; vec2 id = vec2(bx, fl), q = vec2(x, y);
    float side = step(L, 24.); fCol = vec3(.80,.785,.75); fCol *= mix(.6, 1., smoothstep(H, H - 1.1, y) * .5 + .5); fCol = mix(fCol, vec3(.52,.55,.55), bandY(0., .14, y) * (1. - side)); // 踢脚
    vec3 dc = mix(vec3(.25,.35,.42), vec3(.38,.31,.25), step(.5, fh(vec2(vB.w))));
    if (side < .5) { g = recess(q, vec4(.35, 0., 1.25, 2.55), .14, h, lit); float tr = bandY(2.16, 2.22, h.y); fCol = mix(fCol, dc * lit * (1. - .3 * bandX(.52, .55, h.x) - .3 * bandX(1.05, 1.08, h.x)), g); fCol = mix(fCol, vec3(.75,.7,.5), g * bandX(1.08, 1.13, h.x) * bandY(.95, 1.1, h.y)); glass(g * bandY(2.22, 2.5, h.y) * bandX(.42, 1.18, h.x), id + 70., vec3(.09,.12,.14), h, vec2(bay, H - .2), lit); fCol = mix(fCol, dc * .8, g * tr); }
    vec4 r = vec4(1.6, 1.0, bay - .35, 2.45); g = recess(q, r, .16, h, lit) * (1. - side * step(.4, fh(id)));
    float fr = (1. - bandX(bay*.5+.55, bay*.5+.6, h.x)) * bandX(r.x+.05, r.z-.05, h.x) * bandY(r.y+.05, r.w-.05, h.y); fCol = mix(fCol, vec3(.78) * lit, g * (1.-fr));
    glass(g * fr, id, vec3(.09,.12,.14), h, vec2(bay, H - .2), lit);
    // 晾在外廊里的衣服：上端平齐、长短不一
    float slot = floor(x / .42), cx = fract(x / .42), hs = fh(vec2(slot + bx * 13., fl * 7. + vB.w)), len = .45 + .35 * fh(vec2(hs * 91., 3.)), cl = step(.66, fh(id + 21.)) * (1.-side) * bandX(1.5, bay - .5, x) * step(.25, hs) * step(1., fl) * smoothstep(.08, .14, cx) * smoothstep(.95, .88, cx) * bandY(2.3 - len, 2.3, y) * step(abs(cx - .5) * 2., 1. - .35 * step(y, 2.12) * step(.5, hs));
    vec3 cc = hs < .4 ? vec3(.80,.80,.78) : hs < .52 ? vec3(.16,.18,.24) : hs < .64 ? vec3(.30,.40,.55) : hs < .74 ? vec3(.62,.20,.20) : hs < .84 ? vec3(.62,.60,.52) : hs < .92 ? vec3(.35,.46,.38) : vec3(.72,.56,.30);
    float km = cl * .95; fCol = mix(fCol, cc * (.86 + .14 * sin(cx * 19. + hs * 9.)), km); fEmi *= 1. - km; fGl *= 1. - km; fRough = mix(fRough, .9, km); fMetal *= 1. - km;
  } else if (st < 4.5) { // 体育馆：白色金属板 + 竖条高窗
    fCol = vec3(.80,.82,.83); float rb = fract(p.x / .5); fCol *= .93 + .07 * smoothstep(0., .12, rb) * smoothstep(1., .88, rb); fRough = .42; fMetal = .25;
    float bay = 6., x = mod(p.x, bay); vec2 id = vec2(floor(p.x / bay), 0.); g = recess(vec2(x, p.y), vec4(.6, 1., bay - .6, 4.4), .3, h, lit); float mu = (1. - bandX(bay*.5-.05,bay*.5+.05,h.x)) * (1. - bandY(2.68, 2.75, h.y)); fCol = mix(fCol, vec3(.4), g * (1. - mu)); glass(g * mu, id, vec3(.10,.17,.22), h, vec2(bay, 5.), lit);
    fCol = mix(fCol, vec3(.60,.10,.13), bandY(5.2, 5.9, p.y));
  } else if (st < 5.5) { // 饭堂：米白墙 + 大玻璃 + 砖红饰带
    float bay = L / max(1., floor(L / 5. + .5)), bx = floor(p.x / bay), x = p.x - bx * bay;
    fCol = vec3(.84,.80,.73); fCol = mix(fCol, vec3(.66,.25,.18), bandY(H - .7, H - .15, y));
    g = recess(vec2(x, y), vec4(.35, .45, bay - .35, H - 1.1), .28, h, lit); float mu = (1. - bandX(bay*.5-.04, bay*.5+.04, h.x)) * (1. - bandY(2.35, 2.42, h.y)), m = g * mu; fCol = mix(fCol, vec3(.42,.40,.37) * lit, g * (1. - mu));
    vec3 e0 = fEmi; glass(m, vec2(bx, fl), vec3(.11,.14,.15), h, vec2(bay, H - .3), lit); float open = smoothstep(.42, .6, uLit) * uNightK;
    fEmi = mix(fEmi, e0 + m * vec3(1.,.80,.52) * (.20 + .10 * fh(vec2(bx, fl + 7.)) + .22 * smoothstep(1.2, H - 1.2, h.y)) + m * fEmi * .5, open / 1.25); // 营业时间整层亮灯
  } else if (st < 6.5) { // 公寓 / 周边住宅
    float bay = L / max(1., floor(L / 3.8 + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; vec2 id = vec2(bx, fl); float t = fh(vec2(vB.w, 2.));
    fCol = t < .4 ? vec3(.78,.74,.67) : t < .7 ? vec3(.72,.66,.58) : vec3(.80,.79,.77); fCol = mix(fCol, fCol * vec3(.86,.72,.62), step(.5, fract(bx * .5)) * step(.5, t) * .7);
    fCol = mix(fCol, vec3(.88), bandX(.55, bay-.55, x) * bandY(.8,.95,y)); g = recess(vec2(x, y), vec4(.7, .95, bay - .7, H - .65), .18, h, lit); float mu = 1.-bandX(bay*.5-.03,bay*.5+.03,h.x); fCol = mix(fCol, vec3(.7) * lit, g * (1. - mu)); glass(g * mu, id, vec3(.10,.13,.15), h, vec2(bay, H - .2), lit);
  } else if (st < 7.5) { // 村屋 / 小建筑：面砖墙
    float bay = L / max(1., floor(L / 3. + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; float t = fh(vec2(vB.w, 4.));
    fCol = t < .3 ? vec3(.74,.70,.63) : t < .55 ? vec3(.66,.52,.44) : t < .8 ? vec3(.72,.74,.73) : vec3(.55,.42,.36); vec2 tl = p * vec2(5., 10.); tl.x += step(.5, fract(tl.y * .5)) * .5; fCol *= mix(1., (.88 + .2 * fh(floor(tl))) * (.86 + .14 * step(.07, fract(tl.x)) * step(.1, fract(tl.y))), fK);
    g = recess(vec2(x, y), vec4(.8, 1., bay - .8, 2.35), .16, h, lit); float mu = 1. - bandX(bay*.5-.03, bay*.5+.03, h.x); fCol = mix(fCol, vec3(.62) * lit, g * (1. - mu)); glass(g * mu, vec2(bx, fl), vec3(.11,.13,.14), h, vec2(bay, H - .2), lit);
  } else if (st < 8.5) { fCol = vec3(.74,.725,.69) * (.96 + .04 * step(.03, fract(p.x / 2.4))); }
  else if (st < 9.5) { fCol = vec3(.76,.79,.81); fRough = .4; float x = mod(p.x, 2.4); g = recess(vec2(x, y), vec4(.05, .4, 2.35, 4.2), .1, h, lit); glass(g, vec2(floor(p.x/2.4), fl), vec3(.12,.18,.22), h, vec2(2.4, 4.6), lit); }
  else { // 图书馆的突出窗，局部 UV 覆盖整个阅读间
    fCol = vec3(.05,.07,.08);
    glass(1., vec2(vB.w, 0.), vec3(.062,.117,.165), p + vec2(0., .68), vec2(L, H + .84), 1.);
    vec2 edge = min(p, vec2(L, H) - p);
    fCol *= mix(.52, 1., smoothstep(0., .19, min(edge.x, edge.y)));
    return;
  }
  // 雨痕、水渍与细颗粒，只落在墙面上
  if (fGl > .999) return;
  float wall = 1. - fGl, dirt = smoothstep(.48, .95, fn(vec2(p.x * 1.9 + vB.w, p.y * .2))) * .17 + smoothstep(.42, .9, fn(p * .37 + vB.w * 3.)) * .12 + (1. - smoothstep(0., 1.1, p.y + fn(vec2(p.x * 1.4, vB.w)) * .7)) * .16;
  fCol *= mix(1., (1. - dirt * (1. - step(abs(st - 2.), .5))) * (.965 + .07 * fn(p * 11.) * fK), wall); fCol *= ao * (.985 + .03 * n);
}`;

export interface FacadeUniforms { uLit: { value: number }; uNightK: { value: number }; uDay: { value: number }; uSunD: { value: THREE.Vector3 } }
export function facadeMaterial(u: FacadeUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aB; flat varying vec4 vB; varying vec2 vF; varying vec3 vFN, vFP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = aB; vF = uv; vFN = normal; vFP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FACADE)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfacade(); diffuseColor.rgb = fCol;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec3 fU = vec3(vFN.z, 0., -vFN.x); normal = normalize(normal + (viewMatrix * vec4(fU * fTilt.x + vec3(0., fTilt.y, 0.), 0.)).xyz); }')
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

export function buildBuildings(c: Campus) {
  const group = new THREE.Group(), uniforms: FacadeUniforms = { uLit: { value: 0 }, uNightK: { value: 0 }, uDay: { value: 1 }, uSunD: { value: new THREE.Vector3(0, 1, 0) } }, fm = facadeMaterial(uniforms);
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
  return { group, uniforms, facade: fm };
}
function inside(b: Building, x: number, z: number, m: number) { const t = b.slabs[b.slabs.length - 1]; return [[0, 0], [m, m], [-m, m], [m, -m], [-m, -m]].every(([a, d]) => t.polys.some((p) => { let c = false; p.forEach((r) => { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z + d !== r[j + 1] > z + d && x + a < ((r[j] - r[i]) * (z + d - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; }); return c; })); }

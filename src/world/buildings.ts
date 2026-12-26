// 建筑：几何来自 OSM 轮廓，立面图案在着色器里按"层 × 开间"逐像素生成，因此近看窗框依然锐利。
import * as THREE from 'three';
import type { Building, Campus, Poly } from './campus';
import { Mesher, outward } from './geo';
import { buildStadium, centralStand } from './stadium';
import { galleries } from './galleries';
import { spatialMesh } from './visibility';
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
  float foyer = step(12.5,vB.x);
  float reading = max(step(9.5, vB.x)-foyer, 1. - step(.25,abs(vB.x-2.)));
  float r = fh(id + vB.w);
  float on = step(fh(id * 1.7 + vB.w + 9.), uLit * mix(.43 + .57 * fh(vec2(vB.w, id.y)), 1.12, reading)) * uNightK;
  float cur = (1. - reading - foyer) * max(step(.89, r), step(.59, r) * step(q.x, room.x * (.14 + .27 * fh(id + 41.))));
  float school = 1. - step(1.5, vB.x);
  float blinds = (1. - cur) * school * step(.69, fh(id + 24.)) * bandY(room.y * (.38 + .39 * r), room.y, q.y);
  float covered = max(cur, blinds);
  vec3 g = mix(tint * .53, tint * .91 + .013, r * r);
  vec3 cc = mix(vec3(.59,.56,.47), vec3(.35,.45,.49), step(.5, fh(id + 51.)));
  float pleat = .77 + fK * (.17 * cos(q.x * 33. + sin(1.3 * q.y) * .69) + .04 * sin(q.x * 69.));
  float slat = .77 + .23 * cos(q.y * 62.) * (1. - smoothstep(.008, .046, gW.y));
  g = mix(g, cc * lit * mix(pleat, slat, blinds) * .75, covered * .82);
  fCol = mix(fCol, g, m);
  fRough = mix(fRough, .13 + .085 * r + covered * .14, m);
  fMetal = mix(fMetal, .29 * (1. - covered * .76), m);
  fGl = max(fGl, m);
  fTilt += (vec2(fh(id + 31.), fh(id + 33.)) - .5) * .034 * m;
  vec3 warm = mix(vec3(1.,.645,.326), vec3(.81,.89,1.), smoothstep(.37,.81,fh(id + 3.)));
  float glow = .17 + .25 * fh(id + 5.);
  vec3 flat_ = on * warm * glow * (.61 + .46 * smoothstep(.8, 3., q.y)), ins = flat_;
  if (fK > .01) {
    // 局部空间里从玻璃面发射一条射线，按最近的平面确定可见的墙、地面或天花。
    vec2 slope = (step(0., fT.xy) * 2. - 1.) * max(abs(fT.xy), vec2(.0001));
    vec3 o = vec3(clamp(q, vec2(.01), room - .01), 0.), D = vec3(room, 4.5 + 2.5 * fh(id + 2.));
    vec3 dir = vec3(slope, max(fT.z, .08)), tt = (step(0., dir) * D - o) / dir;
    float t = min(tt.x, min(tt.y, tt.z)); vec3 p = o + dir * t;
    vec3 wall = mix(vec3(.70,.67,.57), vec3(.53,.64,.67), fh(id + 11.)), ic;
    float lamp = 0., occ = 1.;
    float along = t == tt.z ? p.x : p.z;
    if (t == tt.y) {
      // 天花龙骨、成排的灯管和邻近的柔光。视角变化时遮挡关系跟随真实交点。
      bool ceiling = dir.y > 0.;
      ic = ceiling ? vec3(.76,.765,.72) : vec3(.35,.31,.265);
      vec2 tile = abs(fract(p.xz / vec2(.62, .64)) - .5);
      ic *= 1. - .17 * smoothstep(.443,.499,max(tile.x,tile.y));
      if (ceiling) {
        float spans = max(1., floor(room.x / 2.1 + .5));
        vec2 s = abs(fract(vec2(p.x / room.x * spans, p.z / 2.4)) - .5);
        float mount = (1. - smoothstep(.29,.305,s.x)) * (1. - smoothstep(.084,.095,s.y));
        ic *= 1. - mount * .41;
        lamp = mount * (1. - smoothstep(.026,.043,abs(s.y - .04))) * (1. - smoothstep(.24,.27,s.x));
        lamp += .31 * exp(-12. * dot(s,s));
      }
    } else {
      ic = t == tt.z ? wall : wall * .75;
      float c = fh(vec2(floor(along / .92), id.x + id.y * 7.));
      ic = mix(ic, mix(vec3(.27,.155,.08),vec3(.22,.30,.33),c), step(p.y,.84 + 1.18 * step(.72,c)) * step(.31,c));
      // 黑板、木边和讲台，侧墙上则是分块的吸音板。
      if (school > .5) {
        float end = t == tt.z ? room.x : D.z;
        vec2 edge = abs(vec2(along / end - .5, p.y - 1.88));
        float board = max(edge.x / .394, edge.y / .69);
        if (board < 1.) {
          vec3 slate = mix(vec3(.043,.14,.116),vec3(.16,.28,.30),r);
          float writing = step(.72, fh(floor(vec2(along * 4., p.y * 7.)))) * step(.75, fract(p.y * 7.));
          ic = board < .934 ? slate + writing * .13 : vec3(.48,.38,.25);
        }
        ic *= .78 + .22 * smoothstep(.04,.095,abs(fract(along * .65) - .5));
      }
      if (reading > .5 && p.y < 2.18) {
        // 分层书架和书脊。仅在近处显示索书号、书缝和高光，远看融成色块。
        float row = floor(p.y * 2.33), shelf = fract(p.y * 2.33);
        float col = along * (13.3 + 3.2 * fh(vec2(row, id.x))) + row * .46;
        vec2 key = vec2(floor(col), row + id.x * 5.);
        float book = fh(key), height = .65 + .3 * fh(key + 2.31);
        vec3 cover = mix(vec3(.095,.215,.24), vec3(.602,.228,.114), book);
        cover = mix(cover, vec3(.59,.52,.353), step(.75, fh(key + 3.3)));
        float detail = 1. - smoothstep(.005,.035,max(gW.x,gW.y) * (1. + .27 * p.z));
        float spine = abs(fract(col) - .5);
        cover *= 1. - detail * (.38 * smoothstep(.31,.5,spine) + .32 * (1. - smoothstep(.12,.28,shelf)));
        float label = (1. - smoothstep(.047,.062,abs(shelf - .275))) * (1. - smoothstep(.25,.36,spine));
        cover += vec3(.37,.36,.295) * label * detail;
        ic = shelf < .09 || fract(along / .89) < .047 ? vec3(.48,.327,.202) :
          mix(vec3(.096,.075,.053), cover, 1. - smoothstep(height - .03,height + .01,shelf));
      }
      occ *= .52 + .48 * smoothstep(0.,.36,min(p.y, room.y - p.y));
    }
    float coving = smoothstep(room.y - .65, room.y, p.y);
    float wash = (.66 + .34 * coving) * (.82 - .18 * cos(2.618 * p.z));
    // 窗边的课桌、椅背独立于后墙；从连廊俯视时能看到两层视差。
    if (school + reading > .5 && p.z > 1.05 && q.y < 2.4) {
      vec2 seat = q + dir.xy * (1.05 / dir.z);
      float u = abs(fract(seat.x / .88) - .5);
      if (seat.y < .83 || (seat.y < 1.19 && u < .28)) {
        ic = seat.y > .83 ? vec3(.18,.142,.11) : seat.y > .72 ? vec3(.65,.42,.21) : vec3(.23,.16,.14);
        lamp = 0.; occ = .81; p.z = 1.05;
      }
    }
    ins = ic * occ * (uDay * (.088 + .23 * exp(-p.z * .47)) + on * warm * glow * 1.53 * wash);
    ins += lamp * (warm * on * .89 + vec3(.074) * uDay);
    ins = mix(ins, (flat_ * .93 + uDay * .024) * mix(pleat, slat, blinds), covered * .87);
    ins = mix(flat_, ins, fK);
  }
  // 朝向环境的反射带。倾斜观察时天光增强，正对窗户时保留室内层次。
  float grazing = pow(1. - clamp(fT.z, 0., 1.), 3.);
  float elevation = fT.y + .044 * (r - .5);
  float sky = smoothstep(-.05, .21, elevation);
  vec3 reflection = mix(vec3(.028,.056,.041), vec3(.094,.21,.328), sky);
  if (fK > .01) {
    float direction = fT.x + .012 * (r - .5);
    float ridge = .019 + .085 * fn(vec2(direction * 13. + vB.w, .5));
    float trees = 1. - smoothstep(ridge - .023, ridge + .015, elevation);
    reflection = mix(reflection, vec3(.024,.058,.044), fK * trees * .8);
    float veil = exp(-7. * abs(elevation - .18)) * (.72 + .28 * fn(vec2(direction * 6., elevation * 17.)));
    reflection += fK * veil * mix(vec3(.105,.114,.121), vec3(.39,.177,.065), 4. * uDay * (1. - uDay));
  }
  float shade = 1. - .22 * fK * smoothstep(.79, 1., q.y / room.y);
  fEmi += m * shade * (ins + reflection * (uDay * (.57 + 1.14 * grazing) + .017) * (1. - .69 * covered));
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
    fCol = mix(fCol, vec3(.60,.585,.55), bandY(H-.75, H-.68, y));
    fCol *= .73 + .27 * (1. - smoothstep(H - 1.3, H, y));
    float joint = bandY(.25, .272, mod(y,.34)) + bandX(.01, .036, mod(x, bay * .5));
    fCol *= 1. - .19 * fK * par * min(joint, 1.);
    fCol *= 1. - .19 * smoothstep(.58,.96,y) * par * fK;
    float rnd = fh(id + vB.w * 3.1);
    vec3 acc = rnd < .10 ? vec3(.80,.42,.16) : rnd < .17 ? vec3(.86,.66,.24) : rnd < .30 ? vec3(.52,.36,.22) : vec3(0.);
    bool lake = st < -.5;
    vec4 r = lake ? vec4(.043,.43,bay-.043,H-.29) : vec4(.18, 1.02, bay - .18, H - .75);
    g = recess(vec2(x, y), r, .153, h, lit);
    float isAcc = st<0. ? 0. : step(.01, acc.r) * step(h.x, bay * .5);
    float slats = fract(h.x / .205);
    float groove = (1. - smoothstep(.01, .045, gW.x)) * (1. - smoothstep(.01,.105,slats));
    fCol = mix(fCol, acc * lit * (.93 + .07 * fh(vec2(floor(h.x / .205), fl)) - .32 * groove), g * isAcc);
    fTilt.x += g * isAcc * groove * .41;
    float mul = 1. - max(bandX(bay*.5-.035, bay*.5+.035, h.x), max(bandX(bay*.25-.025,bay*.25+.025,h.x), max(bandX(bay*.75-.025,bay*.75+.025,h.x), max(bandY(H-1.55,H-1.49,h.y), max(1. - bandX(r.x+.05, r.z-.05, h.x), 1. - bandY(r.y+.05, r.w-.05, h.y))))));
    fCol = mix(fCol, (st<0. ? vec3(.045,.061,.063) : vec3(.36,.36,.35)) * lit, g * (1.-isAcc) * (1. - mul));
    glass(g * (1. - isAcc) * mul, id, st<0. ? vec3(.035,.065,.074) : vec3(.064,.097,.131), h, vec2(bay, H - .35), lit);
    if (st<0.) fEmi *= .73;
    float spill = exp(-3.2 * min(y, H - y)) * (.74 + .26 * cos(6.283 * (x / bay - .5)));
    fEmi += vec3(.059,.043,.023) * spill * uNightK * (1. - g);
  } else if (st < 2.5) { // 图书馆：深色金属网外屏后透出成排的阅览窗
    float bay = L / max(1.,floor(L/4.2+.5)), x = mod(p.x,bay);
    vec2 id = vec2(floor(p.x/bay),fl);
    float slat = mod(p.y,.156);
    float detail = 1. - smoothstep(.015,.112,gW.y);
    float face = mix(.51, smoothstep(.018,.15,slat),detail);
    float frame = max(bandX(0.,.08,mod(x,bay*.5)),bandY(0.,.085,mod(y,H*.5)));
    float pane = bandX(.068,bay-.065,x) * bandY(1.15,H-.97,y);
    pane *= (1. - bandX(0.,.066,mod(x,bay/3.))) * (1. - bandY(H-1.91,H-1.82,y));
    float openness = pane*(.38+.31*face);
    vec3 metal = mix(vec3(.021,.029,.033),vec3(.065,.082,.092),face);
    fCol = metal*(.91+.12*fh(id)) * (.71+.29*smoothstep(0.,.52,y));
    fRough = .47; fMetal = .42;
    glass(openness,id,vec3(.038,.079,.088),vec2(x,y),vec2(bay,H),.72);
    float reading = step(fh(vec2(floor(id.x*.5),id.y)+vB.w),.16+.88*uLit);
    float louvers = .71+.29*face;
    float shelves = .41+.37*bandY(.22,1.08,mod(y,1.13))+.19*smoothstep(1.1,3.7,y);
    fEmi *= mix(.73,.28,uNightK*.8);
    fEmi += uNightK*openness*reading*vec3(.38,.33,.205)*(.35+.61*fh(id+21.));
    fEmi *= louvers*shelves*(.54+.46*reading);
    fCol = mix(fCol,vec3(.064,.082,.089),frame*.91);
    fEmi *= 1.-.85*frame;
    fTilt.y = (face-.5)*.37*detail;
    ao = 1.;
  } else if (st < 3.5) { // 宿舍：白灰墙 + 赭橙色外廊栏板
    float bay = L / max(1., floor(L / 3.6 + .5)), bx = floor(p.x / bay), x = p.x - bx * bay; vec2 id = vec2(bx, fl), q = vec2(x, y);
    float side = step(L, 24.);
    fCol = vec3(.78,.762,.706) * (.96 + .073 * fh(vec2(fl, vB.w)));
    fCol *= 1. - .29 * smoothstep(H - 1.34, H, y);
    fCol = mix(fCol, vec3(.42,.465,.48), bandY(0., .16, y) * (1. - side));
    fCol *= 1. - .085 * fK * bandY(.192,.212,mod(y,.25));
    vec3 dc = mix(vec3(.25,.35,.42), vec3(.38,.31,.25), step(.5, fh(vec2(vB.w))));
    if (side < .5) { g = recess(q, vec4(.35, 0., 1.25, 2.55), .14, h, lit); float tr = bandY(2.16, 2.22, h.y); fCol = mix(fCol, dc * lit * (1. - .3 * bandX(.52, .55, h.x) - .3 * bandX(1.05, 1.08, h.x)), g); fCol = mix(fCol, vec3(.75,.7,.5), g * bandX(1.08, 1.13, h.x) * bandY(.95, 1.1, h.y)); glass(g * bandY(2.22, 2.5, h.y) * bandX(.42, 1.18, h.x), id + 70., vec3(.09,.12,.14), h, vec2(bay, H - .2), lit); fCol = mix(fCol, dc * .8, g * tr); }
    vec4 r = vec4(1.6, 1.0, bay - .35, 2.45); g = recess(q, r, .16, h, lit) * (1. - side * step(.4, fh(id)));
    float fr = (1. - bandX(bay*.5+.55, bay*.5+.6, h.x)) * bandX(r.x+.05, r.z-.05, h.x) * bandY(r.y+.05, r.w-.05, h.y); fCol = mix(fCol, vec3(.78) * lit, g * (1.-fr));
    glass(g * fr, id, vec3(.09,.12,.14), h, vec2(bay, H - .2), lit);
    // 晾在外廊里的衣服：上端平齐、长短不一
    float slot = floor(x / .42), cx = fract(x / .42), hs = fh(vec2(slot + bx * 13., fl * 7. + vB.w)), len = .45 + .35 * fh(vec2(hs * 91., 3.)), cl = step(.66, fh(id + 21.)) * (1.-side) * bandX(1.5, bay - .5, x) * step(.25, hs) * step(1., fl) * smoothstep(.08, .14, cx) * (1.-smoothstep(.88, .95, cx)) * bandY(2.3 - len, 2.3, y) * step(abs(cx - .5) * 2., 1. - .35 * step(y, 2.12) * step(.5, hs));
    vec3 cc = hs < .4 ? vec3(.80,.80,.78) : hs < .52 ? vec3(.16,.18,.24) : hs < .64 ? vec3(.30,.40,.55) : hs < .74 ? vec3(.62,.20,.20) : hs < .84 ? vec3(.62,.60,.52) : hs < .92 ? vec3(.35,.46,.38) : vec3(.72,.56,.30);
    float km = cl * .95; fCol = mix(fCol, cc * (.86 + .14 * sin(cx * 19. + hs * 9.)), km); fEmi *= 1. - km; fGl *= 1. - km; fRough = mix(fRough, .9, km); fMetal *= 1. - km;
    // 外廊壁灯的漫反射和灯罩，利用开间坐标计算，不给每个房间分配点光源。
    if (side < .5 && fl > 0.) {
      vec2 pL = vec2(x - 1.54, y - 2.71);
      float cone = exp(-2.41 * abs(pL.y) - 2.9 * pL.x * pL.x / (1. + abs(pL.y)));
      float light = bandX(1.37,1.71,x) * bandY(2.63,2.73,y);
      fCol = mix(fCol, vec3(.83,.77,.64),light);
      float power = (.036 + .13 * step(.28,fh(id + 9.))) * uNightK;
      fEmi += vec3(1.,.685,.401) * power * (cone + 4.7 * light) * (1. - fGl);
    }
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
  else if (st > 11.5 && st < 12.5) { // 图书馆基座的石材嵌板与通风百叶
    float bay = L / max(1., floor(L / 3.3 + .5)), x = mod(p.x, bay);
    float gap = bandX(.013,bay - .013,x) * bandY(.008,.596,mod(y,.605));
    fCol = mix(vec3(.348,.336,.309), vec3(.52,.491,.433), .73 * gap + .24 * fh(floor(p / vec2(bay,.605))));
    fCol *= .58 + .42 * smoothstep(.31,1.51,y);
    float vent = bandX(.26, bay - .26, x) * bandY(2.28,3.12,y);
    float fins = smoothstep(.01,.067,mod(y,.091));
    float visible = 1. - smoothstep(.012,.078,gW.y);
    fCol = mix(fCol, mix(vec3(.031,.043,.049),vec3(.137,.152,.161),mix(.41,fins,visible)),vent);
    fTilt.y = vent * .32 * visible * (fins - .56);
    float down = max(0.,2.13 - y), side = (x - bay * .5) / (.19 + .455 * down);
    float pool = exp(-side * side - 1.31 * down) * (1. - smoothstep(2.12,2.2,y));
    fEmi += vec3(.327,.214,.105) * uNightK * pool * (1. - mod(floor(p.x / bay),2.));
    ao = .57 + .25 * (1. - smoothstep(2.45,3.04,y));
  }
  else if (st > 10.5) { // 二层阅览廊和看台玻璃门厅，磨砂带和局部暖光
    float bay = L / max(1., floor(L / (st>12.5 ? 2.53 : 2.34) + .5)), bx = floor(p.x / bay);
    float x = p.x - bx * bay;
    vec2 q = vec2(x,y);
    fCol = vec3(.247,.256,.251);
    g = recess(q, vec4(.035,.42,bay-.035,3.9),.061,h,lit);
    float pane = (1. - bandY(3.,3.07,h.y)) * (1. - bandX(bay*.5-.018,bay*.5+.018,h.x));
    glass(g * pane, vec2(bx,1.), vec3(.072,.106,.124), h, vec2(bay,3.95), lit);
    float film = g * (bandY(1.02,1.21,h.y) + bandY(1.25,1.273,h.y));
    if (st>12.5 && L>100.) {
      float door = bandY(.93,1.76,h.y)*step(.5,mod(bx,3.))*step(mod(bx,3.),1.5);
      fCol = mix(fCol,vec3(.59,.61,.59),door*bandX(.063,.12,abs(h.x-bay*.5)));
      fCol *= 1. - .21*bandY(3.1,3.83,h.y);
    }
    fCol = mix(fCol, vec3(.62,.655,.65),film * .57);
    fEmi += vec3(.081,.056,.033) * uNightK * film;
    fEmi *= .84 + .16 * smoothstep(.45,.87,y);
    ao = .83;
  }
  else { // 图书馆露台内的玻璃，局部 UV 覆盖整个阅读间
    fCol = vec3(.05,.07,.08);
    glass(1., vec2(vB.w, 0.), vec3(.062,.117,.165), p + vec2(0., .68), vec2(L, H + .84), 1.);
    fEmi *= .47;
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

export function buildBuildings(c: Campus, uNightK: { value:number }) {
  const group = new THREE.Group(), uniforms: FacadeUniforms = { uLit: { value: 0 }, uNightK, uDay: { value: 1 }, uSunD: { value: new THREE.Vector3(0, 1, 0) } }, fm = facadeMaterial(uniforms);
  const con = T.concreteTex(), concrete = new THREE.MeshStandardMaterial({ map: con.map, normalMap: con.normalMap, color: 0xe6e0d4, roughness: 0.9 }); concrete.normalScale.set(0.5, 0.5);
  const roofM = new THREE.MeshStandardMaterial({ map: con.map, color: 0xb9b2a6, roughness: 0.95 });
  const orange = new THREE.MeshStandardMaterial({ map: con.map, color: 0xd08a5c, roughness: 0.85 });
  // 外廊的横向陶砖和金属滴水线。只在可辨识的像素尺度显示勾缝。
  orange.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 brick = vMapUv * vec2(8.3333, 20.);
      brick.x += .5 * mod(floor(brick.y), 2.);
      vec2 d = abs(fract(brick) - .5), pixel = fwidth(vMapUv) * vec2(8.3333, 20.);
      vec2 grout = smoothstep(vec2(.479,.465) - pixel * .44, vec2(.48,.466) + pixel * .44, d);
      float pattern = 1. - smoothstep(.24,1.41,max(pixel.x,pixel.y));
      float tone = fract(dot(floor(brick),vec2(.7463,.3438)));
      diffuseColor.rgb *= 1. + pattern * ((tone - .5) * .194 + .37 * max(grout.x,grout.y));
    `);
  };
  const deckRail = new THREE.MeshStandardMaterial({ color: 0xd8b45a, roughness: 0.45, metalness: 0.5 });
  const k = { f: new Mesher().attr('aB', 4), c: new Mesher(), r: new Mesher(), o: new Mesher(), y: new Mesher() };
  c.buildings.forEach((b, bi) => {
    const office = b.campus && b.name==='行政楼';
    const seed = Math.floor(hash2(bi, 7) * 97) + 0.5;
    const style = office ? -1 : b.campus && b.kind==='teach' ? -.25 : STYLE[b.kind] ?? 7;
    if (b.kind === 'library') return; // 见 library.ts
    if (centralStand(b)) {
      group.add(buildStadium(b,fm,uniforms.uNightK));
      return;
    }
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
      const y = b.h + 3.4; plate(k.c, office && b.ledge ? b.ledge : b.roof, y, y + 0.55, 4);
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
  for (const [m, mt] of [[k.f, fm], [k.c, concrete], [k.r, roofM], [k.o, orange], [k.y, deckRail]] as const) {
    if (!m.count) continue;
    const me = spatialMesh(m, mt);
    me.castShadow = me.receiveShadow = true; me.matrixAutoUpdate = false; group.add(me);
  }
  group.add(galleries(c,uNightK));
  return { group, uniforms, facade: fm };
}
function inside(b: Building, x: number, z: number, m: number) { const t = b.slabs[b.slabs.length - 1]; return [[0, 0], [m, m], [-m, m], [m, -m], [-m, -m]].every(([a, d]) => t.polys.some((p) => { let c = false; p.forEach((r) => { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z + d !== r[j + 1] > z + d && x + a < ((r[j] - r[i]) * (z + d - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; }); return c; })); }

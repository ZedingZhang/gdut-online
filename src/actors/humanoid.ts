// 人物的骨骼、材质与程序动画；外形在 figure.ts。模型朝 +z，脚底在 y=0。
import * as THREE from 'three';
import { clamp, damp, lerp, pick, smooth, type Rng } from '../util/math';
import { B, REST, type Look } from './figure';
import { Mesher as PropMesh } from '../world/geo';
import type { Flight } from '../world/campus';
import type { Footing } from './footing';
import { CRANK, HANDLE } from './bike';
import { NEAR_SHADOW } from '../engine/layers';
export { buildHumanGeometry, type Look } from './figure';

export type Action = 'move' | 'sit' | 'type' | 'deskRead' | 'eat' | 'notes' | 'ride' | 'talk' | 'wave' | 'phone' | 'cheer' | 'holdBall' | 'shoot' | 'release' | 'read' | 'pet' | /* 课堂 */ 'raise' | 'nap' | 'write' | 'point' | 'list' | /* 坐着看手机、聊天 */ 'browse' | 'chat';
// 对话框允许快进，角色按短句节奏开合嘴和做手势，标点和句尾留出停顿。
export function speechAt(text: string, seconds: number) {
  const at = Math.floor(seconds * 6.5);
  return at < 0 || at >= text.length || /[\s，、。？！；：…,.?!:;]/.test(text[at]) ? 0 : 1;
}

let sharedMat: THREE.MeshStandardMaterial | null = null;
/** 迷彩四色（线性空间） */
const CAMO = [0x3b4629, 0x66743f, 0x8d8c60, 0x4a3c28].map((c) => { const q = new THREE.Color(c); return `vec3(${q.r.toFixed(4)}, ${q.g.toFixed(4)}, ${q.b.toFixed(4)})`; });
/** 一份材质画全身，按 kind 区分皮肤、布料、头发、硬质件和迷彩：布料有褶皱和织纹，皮肤在明暗交界处透红，头发有发丝 */
export function humanMaterial(plain = false) { // plain：给远处人群用，省掉隔远了看不见的织纹、衣褶和发丝
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
  m.alphaToCoverage = !plain; // 发梢和眉毛边缘按多重采样的覆盖率逐根收尖，不需要透明排序
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float kind; varying float vK; varying vec3 vB;${plain ? '' : ' attribute vec2 strand; varying vec2 vS;'}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvK = kind; vB = position;${plain ? '' : ' vS = strand;'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK; varying vec3 vB;${plain ? '' : ' varying vec2 vS;'}
        float hh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float hn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(hh(i), hh(i+vec3(1,0,0)), f.x), mix(hh(i+vec3(0,1,0)), hh(i+vec3(1,1,0)), f.x), f.y), mix(mix(hh(i+vec3(0,0,1)), hh(i+vec3(1,0,1)), f.x), mix(hh(i+vec3(0,1,1)), hh(i+vec3(1,1,1)), f.x), f.y), f.z); }
        vec3 bumped(vec3 n, float h){ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, n), r2 = cross(n, px); float dt = dot(px, r1); return normalize(abs(dt) * n - sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float camoK = step(3.5, vK) * step(vK, 4.5), cloth = max(step(.5, vK) * step(vK, 1.5), camoK), hairK = step(1.5, vK) * step(vK, 2.5), hardK = step(2.5, vK) * step(vK, 3.5), hw = fwidth(vB.y); vec3 q0 = vB + 7.;
        ${plain ? '' : `float sparkle = 0.;
        if (vK > 4.5 && vK < 5.5) {
          vec2 p = diffuseColor.rg * 2. - 1.;
          float d = length(p), aa = max(.025, fwidth(d) * .6);
          float grain = sin(atan(p.y,p.x) * 22. + d * 4.) * .07 * (1. - smoothstep(.04, .16, aa));
          float warm = smoothstep(-.22, .86, -p.y) * (1. + grain);
          vec3 iris = mix(vec3(.04,.017,.012), vec3(.2,.082,.034), warm);
          iris = mix(iris, vec3(.019,.009,.016), smoothstep(.74-aa,.91+aa,d));
          iris = mix(vec3(.009,.005,.013),iris,smoothstep(.445-aa,.52+aa,length(p-vec2(0.,.06))));
          diffuseColor.rgb = iris;
          float primary = length((p-vec2(.27,.3)) * vec2(.965,1.1));
          sparkle = 1. - smoothstep(.105-aa,.15+aa,primary);
          sparkle += .2 * (1. - smoothstep(.045-aa,.1+aa,length(p+vec2(.4,.31))));
          sparkle += .12 * smoothstep(.2,.8,-p.y) * (1. - smoothstep(.035,.13,abs(d-.67)));
        }`}
        if (camoK > .5) { vec3 c = floor(q0 * 110.) / 110.; float n = hn(c * vec3(13., 17., 13.)) * .7 + hn(c * 37. + 5.) * .3; diffuseColor.rgb = n < .36 ? ${CAMO[0]} : n < .53 ? ${CAMO[1]} : n < .67 ? ${CAMO[2]} : ${CAMO[3]}; }
        ${plain ? '' : `diffuseColor.rgb *= mix(1., .9 + .2 * hn(q0 * vec3(420., 300., 420.)), cloth * (1. - smoothstep(.0008, .004, hw)));
        float strand = 0., relief = 0., skinFine = .5;
        if (hairK > .5 && vS.x < -.5) {
          // 寸头：一根根立着的短发茬，靠近发际逐渐稀疏，露出头皮
          float nearHair = 1. - smoothstep(.0007, .0026, hw), dots = mix(.5, hn(q0 * 1150.) * .55 + hn(q0 * 2300.) * .45, nearHair), ed = vS.y;
          strand = .08 + .3 * dots; relief = dots * .0006 * nearHair;
          diffuseColor.rgb *= .62 + .8 * dots;
          diffuseColor.a = 1. - smoothstep(-.14, .14, ed - .3 - dots * .95);
        } else if (hairK > .5) {
          // 横跨发束的坐标切出发丝，沿长度方向拉长。发梢处越细的发丝越早结束。
          float sw = fwidth(vS.x), fade = 1. - smoothstep(.0004, .0019, sw);
          float coarse = hn(vec3(vS.x * 620. + 40., vS.y * 3.1, 3.)), thin = hn(vec3(vS.x * 1900. + 90., vS.y * 4.7, 11.));
          strand = mix(.5, coarse * .55 + thin * .45, fade);
          relief = coarse * .00075 * fade * fade;
          diffuseColor.rgb *= .58 + 1.05 * strand;
          float cut = (vS.y - .52) / .5, tuft = mix(.5, .35 * coarse + .65 * thin, fade);
          diffuseColor.a = 1. - smoothstep(-.16, .16, cut - .14 - tuft * .86);
        } else if (vK < .5) {
          // 肤色有大片的深浅与血色变化，近看才显出毛孔和细纹。
          float near = 1. - smoothstep(.0005, .0021, hw), tone = hn(q0 * vec3(41., 47., 41.)) - .5;
          skinFine = hn(q0 * 640.);
          relief = (skinFine * .6 + hn(q0 * 1430.) * .4) * .00009 * near;
          diffuseColor.rgb *= 1. + tone * vec3(.045, .1, .095) + (hn(q0 * 230.) - .5) * vec3(.02, .045, .045) * near;
        } else if (vK > 1.1 && vK < 1.4) {
          // 裤装：斜纹、外侧缝、斜插袋和后贴袋。缝份鼓起，明线压出浅沟。
          float ax = abs(vB.x), near = 1. - smoothstep(.0008, .0045, hw), twill = 1. - smoothstep(.0003, .0011, hw);
          float side = abs(vB.z + .002) + step(vB.y, .17) + step(ax, .105);
          float slant = abs((ax - .152) + (vB.y - .752) * .46) + step(vB.z, .005) + step(vB.y, .752) + step(.862, vB.y);
          vec2 pocket = abs(vec2(ax - .088, vB.y - .765)) - vec2(.037, .057);
          float patchLine = abs(max(pocket.x, pocket.y)) + step(-.02, vB.z);
          float line = min(side, min(slant, patchLine)), seam = (1. - smoothstep(.0008, .0026, line)) * near;
          float stitch = (1. - smoothstep(.0004, .0013, abs(line - .0052))) * step(.35, fract(vB.y * 260.)) * near;
          relief = (.0011 * (1. - smoothstep(.001, .0055, line)) - .0016 * seam) * near;
          diffuseColor.rgb *= 1. - .42 * seam + .16 * stitch + .07 * twill * sin((vB.x + vB.y + vB.z) * 4100.);
          diffuseColor.rgb *= 1. + .13 * smoothstep(.06, .1, vB.z) * smoothstep(.36, .5, vB.y);
        }`}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(${plain ? '.56' : 'mix(.47, .63, skinFine)'}, .9, cloth); roughnessFactor = mix(roughnessFactor, ${plain ? '.55' : '.72 - .3 * strand'}, hairK); roughnessFactor = mix(roughnessFactor, .5, hardK); if (vK > 4.5) roughnessFactor = .32;`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = .55 * step(5.5, vK);')
      .replace('#include <normal_fragment_maps>', plain ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
        if (hairK > .5 || vK < .5 || (vK > 1.1 && vK < 1.4)) normal = bumped(normal, relief);
        if (cloth > .5) { // 衣褶：斜向拉伸的噪声当高度，按屏幕导数扰动法线
          vec3 w = q0 + (hn(q0 * 5.) - .5) * .12; normal = bumped(normal, (hn(w * vec3(11., 26., 11.) + w.yxz * 6.) * .62 + hn(w * vec3(30., 46., 30.)) * .2) * .0085 * (1. - smoothstep(.003, .014, hw))); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // 半球光随昼夜变化。发丝的带状反光、眼神光和皮肤边缘散射共用这一份光照。
        vec3 skyLight = irradiance * RECIPROCAL_PI;
        float rim = 1. - saturate(dot(normal, geometryViewDir));
        ${plain ? '' : `// 夜间近景补一层柔和反射光，保留月光的冷色轮廓。亮处和远景自动退去。
        float closeFill = (1. - smoothstep(3., 8., vViewPosition.z)) * (1. - smoothstep(.05, .12, skyLight.g));
        float softKey = saturate(.52 + .48 * dot(normal, vec3(.51,.55,.64)));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.084,.073,.062) * closeFill * (.32 + .68 * softKey);
        reflectedLight.indirectSpecular += closeFill * skyLight * rim * rim * .31;`}
        if (vK < .5) {
          float wrap = .5 + .5 * normal.y;
          // 模拟天光从上侧漫反射，脸部背光处也保留颧骨和眼窝的起伏。
          float bounce = smoothstep(-.45, .78, dot(normal, vec3(-.48,.76,.43)));
          reflectedLight.indirectDiffuse *= vec3(1.19, 1.08, 1.035) * (.81 + .21 * wrap + .23 * bounce);
          reflectedLight.directSpecular *= .75;
          reflectedLight.indirectSpecular += skyLight * vec3(.29, .145, .113) * rim * rim;
        }
        ${plain ? '' : `if (vK > 4.5 && vK < 5.5) {
          reflectedLight.indirectSpecular += (skyLight + vec3(.07,.058,.045) * closeFill) * (2.7 * sparkle + vec3(.022,.037,.058));
        }`}
        ${plain ? '' : `if (hairK > .5) {
          float band = dot(normal, normalize(geometryViewDir + vec3(-.34, .58, 0.)));
          float sheen = pow(saturate(band), 12.) * (.032 + strand * .115) + rim * rim * .205;
          float horizon = 1. - smoothstep(.0, .43, abs(normal.y - .41 + .16 * normal.x));
          sheen += horizon * horizon * (.012 + .041 * strand);
          reflectedLight.indirectSpecular += skyLight * vec3(.79, .78, .89) * sheen;
        }`}
        #if NUM_DIR_LIGHTS > 0
        if (vK < .5) { float nl = dot(normal, directionalLights[0].direction); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.55, .16, .09) * directLight.color * smoothstep(-.32, .05, nl) * (1. - smoothstep(.05, .5, nl)) * .11; }
        #endif`);
  };
  return m;
}
/** 走一整个步态周期前进的距离 */
// 随速度连续加长步幅。标准身高慢走约 125 步/分、慢跑约 174 步/分、冲刺约 195 步/分。
export const strideOf = (speed: number) => clamp(1.39 + 0.41 * (speed - 1.45) + 0.15 * Math.max(0, speed - 2.2), 1.12, 3.88);
// 沿梯段慢走一步一级，跑步跨两级，冲刺跨三级。横穿和宽平台渐变回平地步幅。
function stepLength(speed: number, scale: number, probe?: Footing) {
  const flat = strideOf(speed);
  if (!probe?.flight) return flat;
  const depth = probe.depth / Math.max(.01, Math.abs(probe.nz));
  const rate = speed / (depth * scale);
  const steps = 1 + smooth(3.1, 5.3, rate) + smooth(7.2, 9.7, rate);
  return lerp(flat, clamp(2 * steps * depth, .43, flat), smooth(.14, .46, probe.rise / depth));
}
// 骑姿的躯干角度固定。沿静止骨架把肩关节变换到车身坐标系，所有骑手共用。
const RIDE = { y: 1.02, z: -0.17, root: 0.2, spine: 0.16, chest: 0.1 };
const chestPitch = RIDE.root + RIDE.spine + RIDE.chest;
function riderShoulder() {
  const shoulder = new THREE.Vector3(0, RIDE.y, RIDE.z);
  const axis = new THREE.Vector3(1, 0, 0);
  for (const [bone, pitch] of [[B.spine, RIDE.root], [B.chest, RIDE.root + RIDE.spine], [B.armL, chestPitch]]) {
    const [, x, y, z] = REST[bone];
    shoulder.add(new THREE.Vector3(x, y, z).applyAxisAngle(axis, pitch));
  }
  return shoulder;
}
const shoulder = riderShoulder(), chestCos = Math.cos(chestPitch), chestSin = Math.sin(chestPitch);

// 以鞋跟和前掌为轴滚动。支撑时先锁定脚掌，再根据骨盆的位置反求踝关节。
const ankle = REST[B.root][2] + REST[B.legL][2] + REST[B.shinL][2] + REST[B.footL][2];
const thighLength = -REST[B.shinL][2], shinTilt = Math.atan2(REST[B.shinL][3], thighLength);
const footTilt = Math.atan2(REST[B.footL][3], -REST[B.footL][2]);
const femur = Math.hypot(thighLength, REST[B.shinL][3]);
const tibia = Math.hypot(REST[B.footL][2], REST[B.footL][3]);
const cycle = 2 * Math.PI;
const stance = (stride: number, run: number) => Math.min(0.57, (0.727 + 0.041 * run) / stride);

class Footfall {
  x = 0; y = ankle; z = 0; pitch = 0;
  ground = 0;
  private tread = -1;
  flight?: Flight;
  target(phase: number, stride: number, run: number, weight: number, hipZ: number, dx: number, track: number, probe?: Footing) {
    // 支撑期以地速向后移动。快跑缩短支撑期，腾出双脚离地的时间。
    const grade = probe?.flight ? clamp(probe.rise / probe.depth * 1.8) * Math.abs(probe.nz) : 0;
    const contact = stance(stride, run) * (1 - .12 * grade) - .084 * run * grade;
    // 跑步时落点更靠近重心，后蹬更长。避免摆动腿在触地前过伸、锁膝。
    const offset = 0.143 * run * (1 - .68 * grade), toe = 0.45 + 0.49 * run;
    // 下楼先以前掌试探下一级，膝盖先屈曲承重，再把整只脚放平。
    const descending = probe && probe.nz < 0 ? grade : 0;
    const heel = lerp(-.21 + .19 * run, .36, descending);
    let z: number, pitch: number, lift = 0, release = 0, swing = 0, pass = 0;
    if (phase < contact) {
      const t = phase / contact;
      z = (0.5 * contact - phase) * stride;
      pitch = heel * (1 - smooth(0, 0.24, t)) + toe * smooth(0.64, 1, t);
    } else {
      const t = (phase - contact) / (1 - contact), arc = Math.sin(Math.PI * t);
      if (probe?.flight) {
        const window = Math.min(1, 1.6 / stride), edge = Math.min(t, 1 - t) / window;
        const stepping = smooth(.04, .56, weight);
        swing = smooth(0, .19, edge) * stepping;
        pass = smooth(.14, .39, edge) * stepping;
      } else if (probe) swing = arc * weight;
      const span = contact * stride;
      const endSpeed = (1 - contact) * stride * t * (1 - t) * (1 - 2 * t) ** 7;
      z = span * (t * t * (3 - 2 * t) - 0.5) - endSpeed;
      // 摆动腿可以离地，不能为了够到前方的落点提前把骨盆向下拉。
      release = 0.13 * smooth(0, 0.09, t) * smooth(1, 0.91, t);
      pitch = lerp(toe, heel, smooth(0.13, 0.79, t)) + 0.33 * run * arc * (1.3 - t);
      lift = arc * arc * (0.075 + 0.177 * run) * (1 + 0.82 * Math.cos(Math.PI * t));
      // 飞行末段让小腿向前摆出，保留触地前的下降速度，避免脚尖在最大伸展处二次上挑。
      lift += run * 1.04 * (1 - t) * t ** 6;
    }
    this.x = dx;
    this.pitch = pitch * weight;
    const pivot = pitch > 0 ? 0.176 : -0.062;
    let travel = (z - offset) * weight;
    this.ground = 0;
    if (probe?.flight) {
      const { along, nx, nz, bottom, depth, rise, steps } = probe;
      // 按下一次着地时的预期位置选踏面。支撑时锁在踏面内部，迈过中点时才切换落点。
      const next = phase > .5 * (1 + contact);
      const plant = ((.5 * contact - phase + (next ? 1 : 0)) * stride - offset) * weight;
      const u = (along + nx * track + nz * (plant + .057)) / depth;
      const bias = .22 * grade * weight * Math.min(1, .31 / depth);
      if (probe.flight !== this.flight || Math.abs(u - this.tread - .5) > 1.07 || pass > .99) this.tread = Math.floor(u + bias);
      const onStair = this.tread >= 0 && this.tread < steps;
      const center = (this.tread + .5 - u) * depth;
      // 窄梯优先让鞋避开上方立板，允许鞋跟（下楼时是脚尖）越过低侧边缘。
      const shoe = .135 * Math.abs(nz) + .05 * Math.abs(nx);
      const margin = .5 * depth - shoe;
      const offsetOnTread = margin > 0 ? clamp(-center, -margin, margin) : margin;
      const adjust = onStair ? clamp(center + offsetOnTread, -.31, .31) * (1 - pass) : 0;
      this.x += adjust * nx;
      // 先提脚再跨过立板，落脚时反过来，防止鞋尖和鞋跟扫过台阶棱。
      travel = lerp(plant, travel, pass) + adjust * nz;
      const support = bottom + rise * clamp(this.tread + 1, 0, steps);
      const progress = (along + nx * track + nz * (travel + .057)) / depth;
      const overhang = shoe / depth;
      const clearance = bottom + rise * clamp(progress + 1.22 + overhang, 0, steps + .24);
      this.ground = clamp(lerp(support, clearance, swing), -.29, .60);
      this.pitch *= 1 - (this.pitch > 0 ? 0 : .44) * grade * (1 - swing);
    } else if (probe) {
      // 一般斜坡按前后掌高度差调整踝关节。
      const cs = Math.cos(this.pitch);
      const back = probe.height(track, travel + pivot * (1 - cs) - .062 * cs);
      const front = probe.height(track, travel + pivot * (1 - cs) + .176 * cs);
      if (back || front) {
        this.pitch += clamp(Math.atan2(back - front, .238), -.26, .26) * (1 - swing);
        const sn = Math.sin(this.pitch);
        this.ground = Math.max(back - .062 * sn, front + .176 * sn) - pivot * sn;
      }
    }
    this.flight = probe?.flight;
    const sn = Math.sin(this.pitch), cs = Math.cos(this.pitch);
    this.y = ankle * cs + pivot * sn + this.ground + lift * weight;
    this.z = travel - hipZ + ankle * sn + pivot * (1 - cs);
    // 双支撑时同时约束两条腿，留一点膝弯，避免关节锁死。
    return release + this.y - REST[B.legL][2] + Math.sqrt(Math.max(0, 0.828 ** 2 - this.z ** 2 - this.x ** 2));
  }
}

/** 阻尼振子的解析解。即使低帧率或复用骨架时预热半秒，也不会积累能量。 */
class Sway {
  value = 0;
  private velocity = 0;
  reset() { this.value = this.velocity = 0; }
  follow(target: number, frequency: number, drag: number, dt: number) {
    const offset = this.value - target, decay = Math.exp(-drag * dt);
    const c = Math.cos(frequency * dt), s = Math.sin(frequency * dt) / frequency;
    this.value = target + decay * (offset * (c + drag * s) + this.velocity * s);
    this.velocity = decay * (this.velocity * (c - drag * s) - offset * (frequency * frequency + drag * drag) * s);
    return this.value;
  }
}

// 看手机时让设备随手腕运动。近景人物共用网格和材质，收手时移出渲染队列。
let phone: THREE.Mesh | undefined;
function heldPhone() {
  if (!phone) {
    const geo = new PropMesh().attr('color', 3), c = new THREE.Color();
    const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) => {
      const start = geo.count;
      geo.box(x, z, y - h / 2, y + h / 2, w, d, 0, 1, true);
      c.set(color);
      for (let i = start; i < geo.count; i++) geo.ex('color', c.r, c.g, c.b);
    };
    part(0, 0, 0, 0.068, 0.14, 0.009, 0x303748);
    part(0, 0, 0.0047, 0.062, 0.13, 0.001, 0x83c7db);
    part(0, -0.034, 0.0053, 0.049, 0.019, 0.001, 0xeaf7fc);
    part(0.013, -0.054, -0.005, 0.03, 0.022, 0.003, 0x151523);
    phone = new THREE.Mesh(geo.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28 }));
    phone.position.set(0.025, -0.093, 0.001);
    phone.rotation.set(-0.12, 0.12, 0.05);
    phone.receiveShadow = true;
  }
  return phone.clone();
}

export class Human {
  towing = false;
  towTuck = 0;
  private phone?: THREE.Mesh;
  private packSwing = new Sway();
  private tailPitch = new Sway();
  private tailRoll = new Sway();
  private left = new Footfall();
  private right = new Footfall();
  private turn = 0;
  private moving = 0;
  private running = 0;
  private gaitSpeed = 0;
  private momentum = 0;
  private lateral = 0;
  private grade = 0;
  private leadLeft = true;
  private impactTime = 1;
  private impact = 0;
  private groundedBlend = 0;
  private curl = 0;
  /** 每次摆好姿势后更新手里和桌上的东西 */ dress?: () => void;
  verticalSpeed = 0;
  yawRate = 0;
  doorReach = 0;
  pullDoor = false;
  land(speed: number) { this.impactTime = 0; this.impact = clamp(speed / 6); }
  resetMotion(speed = 0) {
    this.left.flight = this.right.flight = undefined;
    this.air = this.verticalSpeed = this.yawRate = this.doorReach = this.turn = this.moving = this.running = this.impact = 0;
    this.pullDoor = false;
    this.impactTime = 1;
    this.gaitSpeed = speed;
    this.momentum = this.lateral = this.grade = 0;
    this.packSwing.reset(); this.tailPitch.reset(); this.tailRoll.reset();
    this.leadLeft = true;
    this.groundedBlend = 0;
  }
  group = new THREE.Group(); mesh: THREE.SkinnedMesh; bones: THREE.Bone[] = []; action: Action = 'move'; phase = 0; private t = Math.random() * 20; private cur = new Float32Array(17 * 3); private tgt = new Float32Array(17 * 3); private py = 0.93; private pz = 0; pedal = 0; steer = 0; lookYaw = 0; lookPitch = 0; /** 由剧情驱动的人物的行走速度 */ pace = 0; air = 0; seatY = 0.46; /** 1 撑伞 2 双手抱箱子 3 端餐盘 */ hold: 0 | 1 | 2 | 3 = 0; /** 眨眼倒计时、眼皮开合、马尾摆动 */ private blinkT = 1 + Math.random() * 4; private lid = 1;
  speech = 1;
  /** 车位里的单车尺寸固定，换骑手后将车座、握把和脚踏换算到当前骨骼的局部尺寸。 */
  rideScale = 1;
  rideSupport = 0;
  rideTravel = 0;
  bikeReach = 0;
  constructor(geo: THREE.BufferGeometry, height = 1) {
    sharedMat ??= humanMaterial();
    REST.forEach(([p, x, y, z]) => { const b = new THREE.Bone(); b.position.set(x, y, z); b.rotation.order = 'YXZ'; this.bones.push(b); if (p >= 0) this.bones[p].add(b); });
    this.mesh = new THREE.SkinnedMesh(geo, sharedMat); this.mesh.add(this.bones[0]); this.mesh.bind(new THREE.Skeleton(this.bones)); /* 头模偏宽，绑定后按七头身收窄，脖子略微压短 */ this.bones[B.head].scale.set(0.955, 1.035, 1.015); this.bones[B.neck].position.y -= 0.027; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6); this.group.add(this.mesh); this.group.scale.setScalar(height); const g = this.group, up = g.updateMatrixWorld; g.updateMatrixWorld = (f) => { if (g.visible) up.call(g, f); }; // 隐藏的路人不必更新骨骼
  }
  /** 共用同一份骨骼、绑定矩阵和包围球，无需再解算一次动作。 */
  attachShadow(geometry: THREE.BufferGeometry) {
    const shadow = new THREE.SkinnedMesh(geometry, this.mesh.material);
    shadow.bind(this.mesh.skeleton, this.mesh.bindMatrix);
    shadow.boundingSphere = this.mesh.boundingSphere;
    shadow.layers.set(NEAR_SHADOW); shadow.castShadow = true;
    this.mesh.castShadow = false;
    this.group.add(shadow);
    return shadow;
  }
  private set(b: number, x: number, y = 0, z = 0) { this.tgt[b * 3] = x; this.tgt[b * 3 + 1] = y; this.tgt[b * 3 + 2] = z; }
  /** 坐姿下把手腕放到人物局部坐标的一点。躯干的俯仰须先写入本帧目标。 */
  private reach(side: number, x: number, y: number, z: number, base: number) {
    const arm = side > 0 ? B.armL : B.armR, fore = arm + 1;
    let pitch = 0, py = base, pz = 0;
    for (const [from, bone] of [[B.root, B.spine], [B.spine, B.chest], [B.chest, arm]]) {
      pitch += this.tgt[from * 3];
      const [, , ry, rz] = REST[bone], c = Math.cos(pitch), s = Math.sin(pitch);
      py += ry * c - rz * s; pz += ry * s + rz * c;
    }
    const c = Math.cos(pitch), s = Math.sin(pitch), dy = y - py, dz = z - pz;
    const down = -(dy * c + dz * s), forward = dz * c - dy * s, dx = x - REST[arm][1], elbowX = REST[fore][1];
    const flat = Math.sqrt(Math.max(0, dx * dx + forward * forward - elbowX * elbowX));
    const a = -REST[fore][2], b = -REST[fore + 1][2];
    const elbow = Math.acos(clamp((down * down + flat * flat - a * a - b * b) / (2 * a * b), -1, 1));
    this.set(arm, Math.atan2(b * Math.sin(elbow), a + b * Math.cos(elbow)) - Math.atan2(flat, down), Math.atan2(dx, forward) - Math.atan2(elbowX, flat));
    this.set(fore, -elbow);
  }
  /** 掌心朝下放平。tilt 为正时指尖上翘。 */
  private palm(side: number, tilt = 0, turn = 1.36) {
    const arm = side > 0 ? B.armL : B.armR, t = this.tgt;
    const total = t[0] + t[B.spine * 3] + t[B.chest * 3] + t[arm * 3] + t[(arm + 1) * 3];
    const bend = clamp(-Math.PI / 2 - total - tilt, -.95, .95);
    this.set(arm + 2, 0, -side * turn, -side * bend);
  }
  /** 把旋转后的握把变换到肩关节坐标系，反解上臂和前臂。 */
  private grip(side: number, arm: number, fore: number, hand: number, baseY: number, pz: number) {
    const c = Math.cos(this.steer), s = Math.sin(this.steer), dz = HANDLE.z - HANDLE.pivot;
    const scale = this.rideScale;
    const x = (side * HANDLE.x * c + dz * s) * scale - side * shoulder.x;
    const y = HANDLE.y * scale - shoulder.y - (baseY - RIDE.y);
    const z = (HANDLE.pivot + dz * c - side * HANDLE.x * s) * scale - shoulder.z - (pz - RIDE.z);
    const down = -y * chestCos - z * chestSin, forward = z * chestCos - y * chestSin;
    const elbowX = REST[fore][1];
    const reach = Math.sqrt(Math.max(0, x * x + forward * forward - elbowX * elbowX));
    const yaw = Math.atan2(x, forward) - Math.atan2(elbowX, reach);
    const a = -REST[fore][2], b = 0.06 - REST[hand][2]; // 前臂延长至掌心
    const elbow = Math.acos(clamp((down * down + reach * reach - a * a - b * b) / (2 * a * b), -1, 1));
    this.set(arm, Math.atan2(b * Math.sin(elbow), a + b * Math.cos(elbow)) - Math.atan2(reach, down), yaw);
    this.set(fore, -elbow);
    this.set(hand, 0.16, 0, -side * 0.1);
  }
  private solveLeg(leg: number, foot: Footfall, pelvis: number, twist: number) {
    // 在髋关节的局部坐标中解三维腿链。摆动腿超出可达范围时允许鞋底上抬。
    const { x, z } = foot;
    const down = Math.min(pelvis + REST[leg][2] - foot.y, Math.sqrt(Math.max(0, 0.828 ** 2 - z * z - x * x)));
    const reach2 = down * down + x * x + z * z;
    const bend = Math.acos(clamp((reach2 - femur * femur - tibia * tibia) / (2 * femur * tibia), -1, 1));
    const knee = bend + footTilt - shinTilt;
    const localY = thighLength + tibia * Math.cos(bend - shinTilt);
    const localZ = REST[B.shinL][3] - tibia * Math.sin(bend - shinTilt);
    const roll = Math.asin(clamp(x / Math.max(0.001, localY), -1, 1));
    const hip = Math.atan2(localZ, localY * Math.cos(roll)) - Math.atan2(z, down);
    this.set(leg, hip, -twist, roll);
    this.set(leg + 1, knee);
    // 踝关节抵消髋和膝的旋转，再叠加脚跟/脚尖的滚动。按 YXZ 直接分解，无临时矩阵。
    const a = foot.pitch - hip, sa = Math.sin(a), ca = Math.cos(a);
    const sk = Math.sin(knee), ck = Math.cos(knee), sr = Math.sin(roll), cr = Math.cos(roll);
    this.set(leg + 2, Math.asin(clamp(ck * cr * sa - sk * ca, -1, 1)),
      Math.atan2(-sr * sa, sk * cr * sa + ck * ca), Math.atan2(-ck * sr, ck * cr * ca + sk * sa));
  }
  /** speed：实际水平速度（米/秒），决定走/跑混合与步频 */
  update(dt: number, speed: number, probe?: Footing, bikeStep?: number) {
    this.tgt.fill(0); // 清掉上一动作独有的手腕、颈部和脚踝偏转
    this.t += dt; const t = this.t, S = (b: number, x: number, y = 0, z = 0) => this.set(b, x, y, z), breathe = Math.sin(t * 1.7) * 0.018; let k = 16, baseY = -1, pz = 0, px = 0;
    const walking = bikeStep === undefined && (this.action === 'move' || this.action === 'phone');
    if (!walking) {
      this.gaitSpeed = this.momentum = 0;
      this.moving = damp(this.moving, 0, 14, dt);
      this.running = damp(this.running, 0, 11, dt);
      this.turn = damp(this.turn, 0, 12, dt);
    }
    const readingPhone = (this.action === 'phone' || this.action === 'browse') && !this.hold && !this.air;
    if (readingPhone && !this.phone) {
      this.phone = heldPhone();
      this.bones[B.handR].add(this.phone);
    }
    if (this.phone) this.phone.visible = readingPhone;
    this.impactTime += dt;
    this.groundedBlend = walking && this.air === 0 ? clamp(this.groundedBlend + dt * 6) : 0;
    if (bikeStep !== undefined) {
      // 向车身右侧下车，右脚先支撑，左膝抬高跨过车架，最后松开车把。
      const lift = 1 - smooth(.28, .88, bikeStep), lean = 1 - smooth(.38, 1, bikeStep);
      baseY = .912 + .05 * (1 - smooth(0, .24, bikeStep));
      pz = .045 * lean;
      S(B.spine, .17 * lean, 0, -.065 * lean); S(B.head, .2 * lean, -.18 * lift);
      S(B.legL, -.16 - lift * 2.04, -.13 * lift, .045 + lift * .16);
      S(B.shinL, .31 + lift * 2.18); S(B.footL, -.15 - lift * .22);
      S(B.legR, -.16, 0, -.04 - lean * .19); S(B.shinR, .3); S(B.footR, -.14, 0, .18 * lean);
      S(B.armL, -.08 - .84 * lean, 0, .08 + .26 * lean); S(B.foreL, -.12 - .73 * lean);
      S(B.armR, -.08 - .58 * lift, 0, -.12 - .21 * lift); S(B.foreR, -.12 - .84 * lift);
      k = 21;
    } else if (walking) {
      // 以真实位移推进步相，步幅和身体惯性则滞后一点，急停不会瞬间切回站姿。
      const lastSpeed = this.gaitSpeed;
      this.gaitSpeed = damp(this.gaitSpeed, speed, 9, dt);
      this.momentum = damp(this.momentum, clamp((speed - this.gaitSpeed) * 0.46, -1, 1), 15, dt);
      const scale = this.group.scale.y, stride = stepLength(this.gaitSpeed, scale, probe);
      // 帧中央的步幅积分，减小同一段加速在高低帧率下的步相偏差。
      this.phase += (this.pullDoor ? -speed : speed) * dt * cycle / (stepLength((lastSpeed + this.gaitSpeed) * 0.5, scale, probe) * scale);
      this.moving = damp(this.moving, smooth(0.045, probe?.flight ? .55 : 1.08, speed), 17, dt);
      this.running = damp(this.running, smooth(1.66, 4.62, speed), 10, dt);
      this.turn = damp(this.turn, clamp(this.yawRate / 5.5, -1, 1), 10, dt);
      const w = this.moving, run = this.running, p = this.phase, step = p / cycle - Math.floor(p / cycle);
      const swing = Math.cos(p - 0.065) * w, twist = -(0.102 + 0.026 * run) * swing;
      const support = Math.cos(p - Math.PI * stance(stride, run));
      const lift = -Math.cos(2 * p - 1.36 * run), shift = support * w;
      const shock = this.impact * Math.sin(Math.PI * clamp(this.impactTime / 0.31) ** 0.65);
      const rest = (1 - w) * Math.sin(t * 0.73), lean = this.turn * w;
      const drive = this.momentum, brake = Math.max(0, -drive);
      px = (0.034 - 0.019 * run) * shift + 0.022 * rest + 0.015 * lean;
      const hipWidth = REST[B.legL][1], side = 0.026 - 0.044 * w - 0.012 * run + hipWidth * (1 - Math.cos(twist));
      const hipZ = hipWidth * Math.sin(twist);
      const track = hipWidth * Math.cos(twist) + side;
      const a = this.left.target(step, stride, run, w, -hipZ, side - px, track, probe);
      const b = this.right.target((step + 0.5) % 1, stride, run, w, hipZ, -side - px, -track, probe);
      let floor = clamp(Math.min(this.left.ground, this.right.ground), -.08, .085);
      if (probe?.flight) floor = lerp(floor, .012 + .028 * Math.min(probe.nz, 0), w);
      baseY = Math.max(.741, Math.min(a, b, 0.924 + floor - w * (0.038 - 0.008 * run - (0.028 + 0.012 * run) * lift)))
        - 0.091 * shock - 0.035 * brake - 0.014 * Math.abs(lean);
      if (probe?.flight && this.groundedBlend === 1) baseY = damp(this.py, baseY, 21, dt);
      S(B.root, 0, twist);
      this.solveLeg(B.legL, this.left, baseY, twist);
      this.solveLeg(B.legR, this.right, baseY, twist);
      // 脊柱随加速、落地前倾，肩胯反扭。头颈抵消步态的俯仰，视线先转向弯内。
      const sway = shift * 0.036 + rest * 0.042;
      // 上阶时重心向前，下阶时躯干略收、视线落在前面的踏步。进出平台渐变。
      const slope = probe?.flight ? probe.nz * probe.rise / probe.depth : 0;
      this.grade = damp(this.grade, clamp(1.75 * slope, -1, 1) * w, 10, dt);
      const up = Math.max(this.grade, 0), down = Math.max(-this.grade, 0);
      const hinge = 0.023 + 0.142 * run + 0.22 * drive + 0.19 * shock + .13 * up - .05 * down;
      S(B.spine, hinge + breathe * 0.55, -twist * 0.76, sway * 0.64 - lean * 0.16);
      S(B.chest, 0.025 * w + breathe + 0.091 * run + 0.019 * w * lift + brake * 0.075,
        0.158 * swing + 0.115 * lean + 0.027 * rest, -sway * 1.24 - lean * 0.092);
      S(B.neck, -0.37 * hinge, -0.046 * swing + 0.105 * this.turn, sway * 0.37 + lean * 0.075);
      S(B.head, this.lookPitch - 0.019 - 0.128 * run - 0.077 * drive - 0.026 * w * lift + 0.023 * rest + .08 * up + .255 * down,
        this.lookYaw + 0.134 * Math.sin(t * 0.37) * (1 - w) - 0.078 * swing + 0.224 * this.turn, 0.078 * lean - 0.025 * rest);
      // 后摆时打开肘关节，回摆越过身体时屈肘，并让手腕略微滞后。
      const arm = w * lerp(0.34, 0.78, run) * Math.cos(p + 0.17);
      const elbow = 0.19 + (0.18 + run * 1.15) * w + .15 * up;
      const spread = 0.11 + run * 0.092 + shock * 0.19 + brake * 0.083 + .105 * down;
      const lag = 0.119 * Math.sin(p - 0.46) * w;
      const reach = 0.074 + run * 0.096 - 0.09 * drive - 0.125 * shock;
      S(B.armL, reach + arm - 0.031 * rest, 0.073 + 0.119 * run, spread + 0.105 * lean - lag * 0.29);
      S(B.armR, reach - arm + 0.031 * rest, -0.073 - 0.119 * run, -spread + 0.105 * lean - lag * 0.29);
      S(B.foreL, -elbow + lag + arm * 0.29, -0.061 * w);
      S(B.foreR, -elbow - lag - arm * 0.29, 0.061 * w);
      S(B.handL, -0.046 + lag, -0.068 * w, -0.08 - lag * 0.37);
      S(B.handR, -0.046 - lag, 0.068 * w, 0.08 - lag * 0.37);
      if (this.air === 0) this.leadLeft = Math.cos(p + 0.86) >= 0;
      else {
        // 保留离地时在前方的腿，腾空后收膝，下落时分腿准备落地。
        const tuck = smooth(-4.6, 0.3, this.verticalSpeed);
        const lead = this.leadLeft ? B.legL : B.legR, rear = this.leadLeft ? B.legR : B.legL;
        const side = this.leadLeft ? 1 : -1;
        S(lead, -0.22 - 0.77 * tuck, 0, side * 0.073); S(lead + 1, 0.38 + 0.83 * tuck); S(lead + 2, -0.12 + 0.14 * tuck);
        S(rear, -0.09 + 0.25 * tuck, 0, -side * 0.047); S(rear + 1, 0.25 + 0.93 * tuck); S(rear + 2, -0.105 - 0.58 * tuck);
        const back = this.leadLeft ? B.armL : B.armR, front = this.leadLeft ? B.armR : B.armL;
        S(back, -0.34 + 0.52 * tuck, 0, side * (0.87 - 0.48 * tuck));
        S(front, -0.38 - 0.76 * tuck, 0, -side * (0.86 - 0.42 * tuck));
        S(back + 1, -0.48); S(front + 1, -0.76);
        S(B.spine, 0.085 + 0.12 * tuck, -side * 0.068, -lean * 0.08);
        S(B.head, this.lookPitch - 0.16 * tuck + 0.14 * (1 - tuck), this.lookYaw + this.turn * 0.16);
        baseY = 0.923; px *= 0.25;
      }
      if (readingPhone) {
        S(B.armR, -0.62 + 0.023 * shift, -0.035, 0.12);
        S(B.foreR, -1.66 - 0.028 * shift);
        S(B.handR, -0.08 + 0.032 * Math.sin(t * 3.2), 0.32);
        S(B.head, 0.39 + 0.023 * Math.sin(t * 2.1) - 0.29 * smooth(0.84, 1, Math.cos(t * 1.16)), -0.117);
      } else if (this.bikeReach > 0) {
        // 人站在车身右侧，先用左手抓稳近侧握把。
        const scale = this.rideScale;
        S(B.chest, .085, .08);
        this.reach(1, this.bikeReach - HANDLE.x * scale, HANDLE.y * scale, HANDLE.z * scale, baseY);
        this.palm(1);
      } else if (this.doorReach > 0 && !this.hold && !this.air) {
        // 外推用右手，从室内拉门时左手握同一把手并后退。
        const lift = this.doorReach, side = this.pullDoor ? -1 : 1;
        S(this.pullDoor ? B.armL : B.armR, .074 - 1.12 * lift, -.073 * side, -.11 * side);
        S(this.pullDoor ? B.foreL : B.foreR, -.19 - .58 * lift);
        S(this.pullDoor ? B.handL : B.handR, -.046 + .22 * lift);
        S(B.chest, breathe + .08 * lift, .065 * lift * side);
      }
      if (this.hold === 1) { S(B.armR, -0.02, 0, 0.1); S(B.foreR, -2.25); S(B.handR, 0.3); } else if (this.hold === 2) for (const b of [0, 1]) { S(b ? B.armR : B.armL, -0.55, 0, b ? -0.12 : 0.12); S(b ? B.foreR : B.foreL, -1.0, b ? 0.25 : -0.25); }
      if (this.towing) {
        // 让左手留在身体外侧，拖箱时略向后摆，右手仍可举伞。
        const close = this.towTuck;
        S(B.armL, .35 + .16*w + .055*drive + .61*close, .035,
          .395 + .055*w - (.588+.055*w)*close);
        S(B.foreL, -.31 - .07*w, -.055);
        S(B.handL, -.12, -.19, -.25);
      }
      if (this.hold===3) {
        // 端盘时压低肩膀的摆动，手掌从两侧托住盘沿。
        for (const side of [-1,1]) {
          S(side>0?B.armL:B.armR,-.386,.029*side,.033*side);
          S(side>0?B.foreL:B.foreR,-1.026,-.082*side);
          S(side>0?B.handL:B.handR,-.16,.052*side,.5*side);
        }
      }
      k = w > 0.05 ? 26 : 11;
    } else if (this.action === 'sit' || this.action === 'type' || this.action === 'deskRead' || this.action === 'eat' || this.action === 'notes' || this.action === 'read' || this.action === 'raise' || this.action === 'nap' || this.action === 'browse' || this.action === 'chat') {
      baseY = this.seatY + 0.1; pz = 0; S(B.root, -0.06); S(B.spine, 0.06 + breathe); S(B.chest, 0.04); S(B.legL, -1.5, 0.1, 0.05); S(B.shinL, 1.42); S(B.legR, -1.5, -0.1, -0.05); S(B.shinR, 1.42); S(B.footL, 0.06); S(B.footR, 0.06);
      if (this.action==='eat' || this.action==='notes') {
        const meal=this.action==='eat';
        const beat=Math.sin(t*1.69+.29*Math.sin(t*.79));
        const bite=meal ? smooth(-.37,.82,beat) : 0;
        const glance=meal?0:smooth(.11,.85,Math.sin(t*.63));
        const scribble=meal?0:(1-glance)*Math.sin(13*t);
        const lift=(1/this.group.scale.y-1)*.63;
        S(B.spine,.112+breathe+.073*bite-.065*glance);
        S(B.head,.37-.243*glance-.16*bite+.024*beat,.046*Math.sin(.72*t)-.054*bite);
        // 低位勺头在餐盘内，抬手时手肘内收、手腕转向嘴边。另一手留在桌沿。
        S(B.armL,-.71-lift-(meal?.047+.135*bite:0),-.17,.05); S(B.foreL,-.84); S(B.handL,.08);
        S(B.armR,-.67-lift+.071*bite,.32+.59*bite,-.086-.03*bite+.038*scribble);
        S(B.foreR,-.933-1.505*bite+.021*scribble,-.07*bite);
        S(B.handR,.02+.47*bite+.056*scribble,.087);
      } else if (this.action === 'type' || this.action === 'deskRead') {
        // 宿舍桌面高 76 厘米。左右手落在同一副键盘或摊开的书上。
        const reading = this.action === 'deskRead';
        const lift = (1 / this.group.scale.y - 1) * .62 + breathe * .8;
        const beat = Math.max(0, Math.sin(t * 1.86));
        const page = Math.max(0, Math.sin(t * .88)) ** 8;
        S(B.spine, .126 + breathe);
        S(B.head, reading ? .428 : .253 + .082 * beat, .06 * Math.sin(.78 * t));
        for (const side of [-1, 1]) {
          const tap = reading ? 0 : .016 * beat * Math.sin(13 * t + side * 1.59);
          const turn = reading && side < 0 ? page : 0;
          const yaw = reading ? -.161 - .22 * turn : -.255;
          S(side > 0 ? B.armL : B.armR, -.716 - lift, yaw * side, .075 * side);
          S(side > 0 ? B.foreL : B.foreR, -.88 + tap - turn * .132);
          S(side > 0 ? B.handL : B.handR, .018 + tap * 3 + turn * .13);
        }
      } else if (this.action === 'read') {
        // 一手按住书页，另一手压着书角，隔一阵翻一页
        const desk = .786 / this.group.scale.y, page = Math.max(0, Math.sin(t * .37)) ** 24;
        S(B.spine, .13 + breathe); S(B.head, .4 - .05 * page, Math.sin(t * .6) * .09);
        this.reach(1, .235, desk, .38, baseY); this.palm(1, .02);
        this.reach(-1, -.215 + .14 * page, desk + .05 * page, .4, baseY); this.palm(-1, .02 + .2 * page);
      } else if (this.action === 'browse') {
        const desk = .786 / this.group.scale.y;
        S(B.spine, .1 + breathe); S(B.head, .4 + .02 * Math.sin(t * 2.1), -.1);
        this.reach(1, .13, desk, .33, baseY); this.palm(1, .02, 1.1);
        S(B.armR, -.66, -.035, .1); S(B.foreR, -1.5); S(B.handR, -.08 + .03 * Math.sin(t * 3.2), .32);
      } else if (this.action === 'chat') {
        const desk = .79 / this.group.scale.y, k = smooth(-.2, .7, Math.sin(t * .47)), g = Math.sin(t * 2.6) * k;
        S(B.spine, .05 + breathe); S(B.chest, .04 + .02 * g, .06 * Math.sin(t * .47));
        S(B.head, .05 + .05 * g, this.lookYaw + .34 * Math.sin(t * .31), .03 * g);
        this.reach(1, .15, desk, .32, baseY); this.palm(1, .02);
        this.reach(-1, -.17 - .03 * g, desk + .1 * k + .03 * g, .33, baseY); this.palm(-1, .1 + .3 * k, 1.36 - .8 * k);
      } else if (this.action === 'nap') { S(B.spine, 0.5 + breathe * 2); S(B.chest, 0.42); S(B.head, 0.25, 0.75); S(B.armL, -1.5, 0.5, 0.1); S(B.foreL, -1.1, 0.5); S(B.armR, -1.5, -0.5, -0.1); S(B.foreR, -1.1, -0.5); } else if (this.action === 'raise') { this.reach(1, .15, .786 / this.group.scale.y, .34, baseY); this.palm(1); S(B.armR, -0.25, 0, -2.75); S(B.foreR, -0.2, 0, 0.12); S(B.head, -0.06, this.lookYaw); } else {
        // 两手自然搭在大腿上
        for (const side of [-1, 1]) { this.reach(side, side * (.105 + .012 * side), baseY + .098, .25 + .015 * side, baseY); this.palm(side, -.05, 1.2); }
        S(B.head, 0.02 + this.lookPitch, this.lookYaw + Math.sin(t * 0.4) * 0.25);
      }
    } else if (this.action === 'ride') {
      const scale = this.rideScale, support = this.rideSupport;
      // 倒车和停车时离开车座，在车架两侧交替蹬地。两手随重心前移，仍握住车把。
      const stride = clamp(speed / 1.12), phase = this.rideTravel * 2 * Math.PI / 1.05;
      baseY = lerp(RIDE.y + (scale - 1) * (RIDE.y - .09), .909, support);
      pz = lerp(RIDE.z * scale, -.018, support);
      const ped = (q: number, th: number, sh: number, ft: number, s: number) => {
        const lift = Math.max(0, -s * Math.cos(phase)) * stride;
        const push = -s * Math.sin(phase) * stride;
        const fy = lerp((CRANK.y + Math.cos(q) * CRANK.radius) * scale + .1, .076 + .092 * lift, support);
        const fz = lerp((CRANK.z + Math.sin(q) * CRANK.radius) * scale - pz - .04, .035 + .148 * push, support);
        const dy = baseY + REST[th][2] - fy, len = -REST[sh][2];
        const kn = 2 * Math.acos(clamp(Math.hypot(dy, fz) / (2 * len)));
        const hip = -(Math.atan2(fz, dy) + kn / 2);
        S(th, hip - RIDE.root, 0, s * (.03 + .132 * support)); S(sh, kn); S(ft, -(hip + kn) + .1 * (1-support));
      };
      ped(this.pedal, B.legL, B.shinL, B.footL, 1); ped(this.pedal + Math.PI, B.legR, B.shinR, B.footR, -1);
      S(B.root, RIDE.root); S(B.spine, RIDE.spine); S(B.chest, RIDE.chest);
      S(B.neck, 0.014 * Math.sin(this.pedal * 2) + breathe * 0.7, 0.19 * this.steer);
      S(B.head, -0.32 + this.lookPitch, this.lookYaw + 0.41 * this.steer, 0.12 * this.steer);
      this.grip(1, B.armL, B.foreL, B.handL, baseY, pz);
      this.grip(-1, B.armR, B.foreR, B.handR, baseY, pz);
      k = 24;
    } else {
      baseY = 0.93; S(B.root, 0); S(B.spine, breathe); S(B.chest, breathe); for (const b of [B.legL, B.legR]) S(b, 0, 0, b === B.legL ? 0.04 : -0.04); for (const b of [B.shinL, B.shinR, B.footL, B.footR]) S(b, 0); S(B.head, Math.sin(t * 1.3) * 0.05 + this.lookPitch, this.lookYaw + Math.sin(t * 0.8) * 0.06);
      if (this.action === 'talk') {
        const g = Math.sin(t * 2.3), h = Math.sin(t * 1.7 + 1), k = this.speech;
        const beat = k * (.5 + .5 * Math.sin(t * 5.6 + .7 * g));
        S(B.armR, .03 - k * (.4 + .13 * g) - .08 * beat, .08 * g * k, -.1 - .1 * k);
        S(B.foreR, -.18 - (.83 + .23 * h) * k - .16 * beat);
        S(B.handR, -.07 * beat, .35 * g * k, .14 * beat);
        S(B.armL, -.09 * k, 0, .1 + .05 * beat);
        S(B.foreL, -.18 - (.12 + .56 * Math.max(0, h)) * k);
        S(B.chest, breathe + .022 * beat, .051 * h * k);
        S(B.head, this.lookPitch + .028 * g + .053 * beat, this.lookYaw - .04 * h * k, -.034 * h);
      }
      else if (this.action === 'wave') { S(B.armR, -0.2, 0, -2.55); S(B.foreR, -0.25, 0, Math.sin(t * 9) * 0.42 - 0.1); S(B.armL, 0.03, 0, 0.1); S(B.foreL, -0.15); }
      else if (this.action === 'cheer') { const j = Math.abs(Math.sin(t * 6)); baseY = 0.93 + j * 0.16; S(B.armL, -0.1, 0, 2.6 - j * 0.2); S(B.armR, -0.1, 0, -2.6 + j * 0.2); S(B.foreL, -0.4); S(B.foreR, -0.4); }
      else if (this.action === 'holdBall' || this.action === 'shoot' || this.action === 'release') {
        const ready = this.action === 'holdBall', release = this.action === 'release';
        // 屈膝举球，伸展时右腕下压、辅助手提前放松。
        const bend = ready ? 0.14 : release ? 0.025 : 0.335;
        for (const side of [1, -1]) {
          const left = side === 1;
          S(left ? B.legL : B.legR, -bend + side * 0.065);
          S(left ? B.shinL : B.shinR, 2 * bend);
          S(left ? B.footL : B.footR, -bend - side * 0.065);
          S(left ? B.armL : B.armR, ready ? -0.66 : release ? (left ? -2.05 : -2.36) : -1.86,
            -side * .06, -side * (release && left ? -0.1 : 0.106));
          S(left ? B.foreL : B.foreR, ready ? -1.51 : release ? -0.37 : -1.22, -side * 0.065);
          S(left ? B.handL : B.handR, release && !left ? 0.87 : 0.04, side * 0.15);
        }
        S(B.head, ready ? -0.18 : -0.24);
        S(B.chest, ready ? 0.07 : -0.04);
        baseY = 0.93 - 0.83 * (1 - Math.cos(bend));
      }
      else if (this.action === 'pet') { baseY = 0.52; pz = -0.05; S(B.root, 0.3); S(B.spine, 0.3); S(B.chest, 0.2); S(B.legL, -1.75, 0, 0.1); S(B.shinL, 2.1); S(B.legR, -1.05, 0, -0.05); S(B.shinR, 2.2); S(B.footL, -0.5); S(B.footR, -0.9); S(B.armR, -1.2 + Math.sin(t * 5) * 0.12, 0.2); S(B.foreR, -0.3); S(B.armL, -0.8); S(B.foreL, -1.1); S(B.head, 0.15); }
      else if (this.action === 'write') { S(B.armR, -1.95 + Math.sin(t * 7) * 0.05, 0, -0.12 + Math.sin(t * 4.1) * 0.08); S(B.foreR, -0.5 + Math.sin(t * 9) * 0.09); S(B.handR, -0.3); S(B.armL, 0.02, 0, 0.1); S(B.foreL, -0.35); S(B.head, -0.12, -0.12); }
      else if (this.action === 'point') { S(B.armR, -1.42 + Math.sin(t * 6) * 0.05, 0.08, -0.05); S(B.foreR, -0.08); S(B.armL, 0.35, 0, 0.75); S(B.foreL, -1.5, -0.6); S(B.chest, 0.06); }
      else if (this.action === 'list') { S(B.armL, -0.6, 0.2, 0.05); S(B.foreL, -1.25); S(B.armR, -0.5, -0.2, -0.05); S(B.foreR, -1.2 + Math.sin(t * 3) * 0.04); S(B.head, 0.28 - Math.max(0, Math.sin(t * 1.4)) * 0.3, Math.sin(t * 0.7) * 0.2); }
      k = this.action === 'release' ? 19 : 10;
    }
    // 上车时平滑过渡，坐稳后让手脚直接跟随车把和曲柄，避免高速下滞后半拍。
    const seated = this.action === 'ride' && Math.abs(this.pz - pz) < 0.008;
    const blend = 1 - Math.exp(-k * dt);
    // 与地面接触后直接应用足部解，避免随帧率不同出现的相位滞后。
    const contactBlend = lerp(blend, 1, this.groundedBlend);
    for (let i = 0; i < this.cur.length; i++) this.cur[i] = seated && i >= B.armL * 3 ? this.tgt[i] : lerp(this.cur[i], this.tgt[i], i < 3 || i >= B.legL * 3 ? contactBlend : blend);
    for (let i = 0; i < 17; i++) this.bones[i].rotation.set(this.cur[i * 3], this.cur[i * 3 + 1], this.cur[i * 3 + 2]);
    this.py = lerp(this.py, baseY, lerp(1 - Math.exp(-Math.max(k, 14) * dt), 1, this.groundedBlend)); this.pz = damp(this.pz, pz, 14, dt); this.lateral = lerp(this.lateral, px, contactBlend);
    this.bones[0].position.set(this.lateral, this.py, this.pz);
    // 眨眼：眼白压扁，睫毛翻成向下的弧；打瞌睡时一直闭着
    this.blinkT -= dt;
    if (this.blinkT < -0.183) this.blinkT = 1.6 + Math.random() * 4.2;
    const close = smooth(0, 0.061, -this.blinkT) * smooth(0.183, 0.077, -this.blinkT);
    this.lid = this.action === 'nap' ? damp(this.lid, 0, 8, dt) : 1 - close;
    this.bones[B.eye].scale.y = Math.max(0.015, this.lid);
    this.bones[B.lash].scale.y = lerp(-0.42, 1, this.lid);
    // 短暂移开视线再回到注视点。虹膜继承眨眼的缩放，嘴角在说话时保持闭合。
    const glance = Math.sin(Math.floor(t * 0.82) * 17.2) * 0.00085 + clamp(this.lookYaw + this.turn * 1.35, -1, 1) * 0.00076;
    const iris = this.bones[B.iris], mouth = this.bones[B.mouth];
    iris.position.x = damp(iris.position.x, glance, 20, dt);
    iris.position.y = damp(iris.position.y, readingPhone ? -0.0011 : clamp(-this.lookPitch * 0.001, -0.0006, 0.0006), 19, dt);
    const speak = this.action === 'talk' || this.action === 'chat' || this.action === 'list' || this.action === 'point';
    const vowel = speak ? this.speech * Math.max(0, 0.52 + 0.37 * Math.sin(t * 19) + 0.32 * Math.sin(t * 12)) : 0;
    const jaw = damp(REST[B.mouth][2] - mouth.position.y, 0.005 * vowel, 30, dt);
    mouth.position.y = REST[B.mouth][2] - jaw; mouth.position.z = REST[B.mouth][3] + jaw * 0.4;
    const pack = this.bones[B.pack];
    const drop = this.impact * Math.exp(-this.impactTime * 11);
    const bob = walking ? this.moving * Math.sin(this.phase * 2 - 0.67) : 0;
    const swing = this.packSwing.follow(bob * (0.016 + 0.019 * this.running) + this.momentum * 0.054 - 0.125 * drop, 20, 14, dt);
    pack.rotation.x = swing;
    pack.position.y = REST[B.pack][2] + swing * 0.092 - drop * 0.009;
    pack.rotation.z = damp(pack.rotation.z, walking ? -0.034 * this.moving * Math.cos(this.phase) - 0.06 * this.turn : 0, 11, dt);
    // 四指共用两节关节，握把、跑动和挥手时连续收放。
    const grip = this.action==='eat' || this.action==='notes' ? .75 : this.action === 'ride' ? 1 : this.action === 'holdBall' || this.action === 'shoot' ? 0.35 : walking ? 0.1 + 0.75 * this.running : 0.08;
    this.curl = damp(this.curl, grip, 14, dt);
    const right = readingPhone || this.hold === 1 ? Math.max(0.8, this.curl) : this.curl;
    const left = this.towing ? 1 : this.curl;
    this.bones[B.knuckleL].rotation.z = -0.72 * left;
    this.bones[B.tipL].rotation.z = -0.95 * left;
    this.bones[B.knuckleR].rotation.z = 0.72 * right;
    this.bones[B.tipR].rotation.z = 0.95 * right;
    // 马尾跟着步子
    const wag = clamp(this.gaitSpeed / 3.7);
    const pitch = this.cur[0] + this.cur[3] + this.cur[6] + this.cur[9] + this.cur[12];
    const trail = 0.27 * wag + 0.11 * bob + 0.12 * this.momentum + 0.23 * drop;
    const tx = this.tailPitch.follow(clamp(-pitch * 0.69 + trail, -0.37, 0.56), 14, 8, dt);
    const tz = this.tailRoll.follow(0.22 * wag * Math.sin(this.phase - 0.36) + 0.29 * this.turn, 12, 8, dt);
    this.bones[B.tail].rotation.set(tx, 0, tz);
    this.dress?.();
  }
  boneWorld(name: keyof typeof B, v = new THREE.Vector3()) { this.bones[B[name]].updateWorldMatrix(true, false); return v.setFromMatrixPosition(this.bones[B[name]].matrixWorld); }
}

const SKINS = [0xf3cfb3, 0xeabf9e, 0xe2b08c, 0xf6d8c0, 0xd49f7a], HAIRS = [0x17130f, 0x241a14, 0x1d1916, 0x3a261a, 0x4b3020], TOPS = [0xf4f4f0, 0x26282c, 0x9c1c2c, 0x35608f, 0x6fa58c, 0xe6b84d, 0xb8c7d8, 0xd98a8a, 0x5a5f86, 0x8a9a6a, 0xe9ddc9, 0x404a3c], BOTS = [0x2b3140, 0x1e1f23, 0x4d5c75, 0x6a6257, 0x8b8577, 0x3a3f36], SHOES = [0xf2f2f0, 0x222326, 0xb0303a, 0x3c5a8a, 0xc9c1b0], BAGS = [0x2a3346, 0x8b1e2d, 0x3f5b4a, 0x222326, 0x9aa7b5, 0xd8a24a];
export function randomLook(r: Rng, camo = 0): Look {
  const long = r() < 0.48, hs = (long ? pick([2, 3, 3, 4, 2], r) : pick([0, 0, 1, 0], r)) as Look['hairStyle'], c = r() < camo;
  return { skin: pick(SKINS, r), hair: pick(HAIRS, r), hairStyle: hs, top: c ? 'camo' : pick(['tee', 'tee', 'tee', 'hoodie', 'shirt'] as const, r), topCol: pick(TOPS, r), topCol2: pick(TOPS, r), bottom: c ? 'camo' : long && r() < 0.4 ? 'skirt' : pick(['pants', 'pants', 'shorts'] as const, r), botCol: pick(BOTS, r), shoe: pick(SHOES, r), bag: !c && r() < 0.6 ? pick(BAGS, r) : null, glasses: r() < 0.36, height: long ? 0.92 + r() * 0.06 : 0.98 + r() * 0.08, slim: long ? 0.92 : 1, face: r() };
}

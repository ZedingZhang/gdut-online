// 人物的骨骼、材质与程序动画；外形在 figure.ts。模型朝 +z，脚底在 y=0。
import * as THREE from 'three';
import { clamp, damp, lerp, pick, smooth, type Rng } from '../util/math';
import { B, REST, type Look } from './figure';
import { CRANK, HANDLE } from './bike';
export { buildHumanGeometry, type Look } from './figure';

export type Action = 'move' | 'sit' | 'ride' | 'talk' | 'wave' | 'phone' | 'cheer' | 'holdBall' | 'shoot' | 'release' | 'read' | 'pet' | /* 课堂 */ 'raise' | 'nap' | 'write' | 'point' | 'list';
let sharedMat: THREE.MeshStandardMaterial | null = null;
/** 迷彩四色（线性空间） */
const CAMO = [0x3b4629, 0x66743f, 0x8d8c60, 0x4a3c28].map((c) => { const q = new THREE.Color(c); return `vec3(${q.r.toFixed(4)}, ${q.g.toFixed(4)}, ${q.b.toFixed(4)})`; });
/** 一份材质画全身，按 kind 区分皮肤、布料、头发、硬质件和迷彩：布料有褶皱和织纹，皮肤在明暗交界处透红，头发有发丝 */
export function humanMaterial(plain = false) { // plain：给远处人群用，省掉隔远了看不见的织纹、衣褶和发丝
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind; varying float vK; varying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = kind; vB = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK; varying vec3 vB;
        float hh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float hn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(hh(i), hh(i+vec3(1,0,0)), f.x), mix(hh(i+vec3(0,1,0)), hh(i+vec3(1,1,0)), f.x), f.y), mix(mix(hh(i+vec3(0,0,1)), hh(i+vec3(1,0,1)), f.x), mix(hh(i+vec3(0,1,1)), hh(i+vec3(1,1,1)), f.x), f.y), f.z); }
        vec3 bumped(vec3 n, float h){ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, n), r2 = cross(n, px); float dt = dot(px, r1); return normalize(abs(dt) * n - sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float camoK = step(3.5, vK) * step(vK, 4.5), cloth = max(step(.5, vK) * step(vK, 1.5), camoK), hairK = step(1.5, vK) * step(vK, 2.5), hardK = step(2.5, vK) * step(vK, 3.5), hw = fwidth(vB.y); vec3 q0 = vB + 7.;
        if (camoK > .5) { vec3 c = floor(q0 * 110.) / 110.; float n = hn(c * vec3(13., 17., 13.)) * .7 + hn(c * 37. + 5.) * .3; diffuseColor.rgb = n < .36 ? ${CAMO[0]} : n < .53 ? ${CAMO[1]} : n < .67 ? ${CAMO[2]} : ${CAMO[3]}; }
        ${plain ? '' : `diffuseColor.rgb *= mix(1., .9 + .2 * hn(q0 * vec3(420., 300., 420.)), cloth * (1. - smoothstep(.0008, .004, hw)));
        float strand = 0.; if (hairK > .5) { float ang = atan(vB.x, vB.z + .03) - 1.68 * vB.y; strand = hn(vec3(cos(ang) * 46. + 60., sin(ang) * 46. + 60., vB.y * 9.)) * .6 + hn(vec3(cos(ang) * 120. + 150., sin(ang) * 120. + 150., vB.y * 14.)) * .4; strand = mix(strand, .5, smoothstep(.0012, .006, hw)); diffuseColor.rgb *= .65 + 1.1 * strand; }`}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(.56, .88, cloth); roughnessFactor = mix(roughnessFactor, ${plain ? '.55' : '.74 - .36 * strand'}, hairK); roughnessFactor = mix(roughnessFactor, .5, hardK); if (vK > 4.5) roughnessFactor = .32;`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = .55 * step(5.5, vK);')
      .replace('#include <normal_fragment_maps>', plain ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
        if (cloth > .5) { // 衣褶：斜向拉伸的噪声当高度，按屏幕导数扰动法线
          vec3 w = q0 + (hn(q0 * 5.) - .5) * .12; normal = bumped(normal, (hn(w * vec3(11., 26., 11.) + w.yxz * 6.) * .62 + hn(w * vec3(30., 46., 30.)) * .2) * .0085 * (1. - smoothstep(.003, .014, hw))); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // 半球光随昼夜变化。发丝的带状反光、眼神光和皮肤边缘散射共用这一份光照。
        vec3 skyLight = irradiance * RECIPROCAL_PI;
        float rim = 1. - saturate(dot(normal, geometryViewDir));
        if (vK < .5) {
          reflectedLight.indirectDiffuse *= vec3(1.15, 1.075, 1.05);
          reflectedLight.indirectSpecular += skyLight * vec3(.24, .116, .085) * rim * rim;
        }
        if (vK > 4.5 && vK < 5.5) reflectedLight.indirectSpecular += skyLight * 2.4;
        ${plain ? '' : `if (hairK > .5) {
          float band = dot(normal, normalize(geometryViewDir + vec3(-.25, .5, 0.)));
          float sheen = pow(saturate(band), 10.) * (.035 + strand * .12) + rim * rim * .14;
          reflectedLight.indirectSpecular += skyLight * vec3(.79, .78, .89) * sheen;
        }`}
        #if NUM_DIR_LIGHTS > 0
        if (vK < .5) { float nl = dot(normal, directionalLights[0].direction); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.55, .16, .09) * directLight.color * smoothstep(-.35, .05, nl) * (1. - smoothstep(.05, .55, nl)) * .16; }
        #endif`);
  };
  return m;
}
/** 走一整个步态周期前进的距离 */
export const strideOf = (speed: number) => lerp(1.35, 3.0, clamp((speed - 2.4) / 2.2));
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

// 鞋底在静止骨架中从 z=-.070 到 .168，踝点略靠后。以脚跟或前掌为轴滚动。
const ankle = REST[B.root][2] + REST[B.legL][2] + REST[B.shinL][2] + REST[B.footL][2];
const thighLength = -REST[B.shinL][2], shinTilt = Math.atan2(REST[B.shinL][3], thighLength);
const footTilt = Math.atan2(REST[B.footL][3], -REST[B.footL][2]);
const cycle = 2 * Math.PI;
class Footfall {
  y = ankle; z = 0; pitch = 0;
  target(phase: number, stride: number, run: number, weight: number, hipZ: number) {
    // 支撑期以地速向后移动。快跑缩短支撑期，腾出双脚离地的时间。
    const contact = Math.min(0.56, (0.735 + 0.04 * run) / stride);
    const toe = 0.42 + 0.38 * run, heel = -0.19 + 0.15 * run;
    let z: number, pitch: number, lift = 0, release = 0;
    if (phase < contact) {
      const t = phase / contact;
      z = (0.5 * contact - phase) * stride;
      pitch = heel * (1 - smooth(0, 0.24, t)) + toe * smooth(0.64, 1, t);
    } else {
      const t = (phase - contact) / (1 - contact), arc = Math.sin(Math.PI * t);
      const span = contact * stride;
      const endSpeed = (1 - contact) * stride * t * (1 - t) * (1 - 2 * t) ** 7;
      z = span * (t * t * (3 - 2 * t) - 0.5) - endSpeed;
      // 摆动腿可以离地，不能为了够到前方的落点提前把骨盆向下拉。
      release = 0.13 * smooth(0, 0.09, t) * smooth(1, 0.91, t);
      pitch = lerp(toe, heel, smooth(0.17, 0.84, t)) + 0.26 * run * arc;
      lift = arc * arc * (0.063 + 0.205 * run) * (1 + 0.62 * Math.cos(Math.PI * t));
    }
    this.pitch = pitch * weight;
    const pivot = pitch > 0 ? 0.176 : -0.062, sn = Math.sin(this.pitch), cs = Math.cos(this.pitch);
    this.y = ankle * cs + pivot * sn + lift * weight;
    this.z = z * weight - hipZ + ankle * sn + pivot * (1 - cs);
    // 双支撑时同时约束两条腿，留一点膝弯，避免关节锁死。
    return release + this.y - REST[B.legL][2] + Math.sqrt(Math.max(0, 0.828 ** 2 - this.z ** 2));
  }
}

export class Human {
  private left = new Footfall();
  private right = new Footfall();
  private turn = 0;
  private moving = 0;
  private running = 0;
  private impactTime = 1;
  private impact = 0;
  private groundedBlend = 0;
  private curl = 0;
  verticalSpeed = 0;
  yawRate = 0;
  land(speed: number) { this.impactTime = 0; this.impact = clamp(speed / 6); }
  resetMotion() {
    this.air = this.verticalSpeed = this.yawRate = this.turn = this.moving = this.running = this.impact = 0;
    this.impactTime = 1;
    this.groundedBlend = 0;
  }
  group = new THREE.Group(); mesh: THREE.SkinnedMesh; bones: THREE.Bone[] = []; action: Action = 'move'; phase = 0; private t = Math.random() * 20; private cur = new Float32Array(17 * 3); private tgt = new Float32Array(17 * 3); private py = 0.93; private pz = 0; pedal = 0; steer = 0; lookYaw = 0; lookPitch = 0; /** 由剧情驱动的人物的行走速度 */ pace = 0; air = 0; seatY = 0.46; /** 1 撑伞 2 双手抱箱子 */ hold: 0 | 1 | 2 = 0; /** 眨眼倒计时、眼皮开合、马尾摆动 */ private blinkT = 1 + Math.random() * 4; private lid = 1; private tx = 0; private tz = 0;
  constructor(geo: THREE.BufferGeometry, height = 1) {
    sharedMat ??= humanMaterial();
    REST.forEach(([p, x, y, z]) => { const b = new THREE.Bone(); b.position.set(x, y, z); b.rotation.order = 'YXZ'; this.bones.push(b); if (p >= 0) this.bones[p].add(b); });
    this.mesh = new THREE.SkinnedMesh(geo, sharedMat); this.mesh.add(this.bones[0]); this.mesh.bind(new THREE.Skeleton(this.bones)); /* 绑定之后再放大头部、压短脖子 */ this.bones[B.head].scale.setScalar(1.13); this.bones[B.neck].position.y -= 0.018; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6); this.group.add(this.mesh); this.group.scale.setScalar(height); const g = this.group, up = g.updateMatrixWorld; g.updateMatrixWorld = (f) => { if (g.visible) up.call(g, f); }; // 隐藏的路人不必更新骨骼
  }
  private set(b: number, x: number, y = 0, z = 0) { this.tgt[b * 3] = x; this.tgt[b * 3 + 1] = y; this.tgt[b * 3 + 2] = z; }
  /** 把旋转后的握把变换到肩关节坐标系，反解上臂和前臂。 */
  private grip(side: number, arm: number, fore: number, hand: number) {
    const c = Math.cos(this.steer), s = Math.sin(this.steer), dz = HANDLE.z - HANDLE.pivot;
    const x = side * HANDLE.x * c + dz * s - side * shoulder.x;
    const y = HANDLE.y - shoulder.y;
    const z = HANDLE.pivot + dz * c - side * HANDLE.x * s - shoulder.z;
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
  private solveLeg(leg: number, foot: Footfall, pelvis: number, splay: number, twist: number) {
    const down = Math.min(pelvis + REST[leg][2] - foot.y, Math.sqrt(Math.max(0, 0.828 ** 2 - foot.z ** 2)));
    const knee = 2 * Math.acos(clamp(Math.hypot(down, foot.z) / (2 * thighLength)));
    const hip = -Math.atan2(foot.z, down) - knee * 0.5;
    // 抵消骨盆偏航，避免支撑脚在地面横扫。
    this.set(leg, hip + shinTilt, -twist, splay);
    this.set(leg + 1, knee + footTilt - shinTilt);
    this.set(leg + 2, foot.pitch - hip - knee - footTilt, 0, -splay);
  }
  /** speed：实际水平速度（米/秒），决定走/跑混合与步频 */
  update(dt: number, speed: number) {
    this.tgt.fill(0); // 清掉上一动作独有的手腕、颈部和脚踝偏转
    this.t += dt; const t = this.t, S = (b: number, x: number, y = 0, z = 0) => this.set(b, x, y, z), breathe = Math.sin(t * 1.7) * 0.018; let k = 16, baseY = -1, pz = 0;
    const walking = this.action === 'move' || this.action === 'phone';
    this.impactTime += dt;
    this.groundedBlend = walking && this.air === 0 ? clamp(this.groundedBlend + dt * 6) : 0;
    if (walking) {
      const stride = strideOf(speed);
      this.phase += speed * dt * cycle / (stride * this.group.scale.y);
      this.moving = damp(this.moving, smooth(0.04, 1.15, speed), 18, dt);
      this.running = damp(this.running, clamp((speed - 2.4) / 2.2), 12, dt);
      this.turn = damp(this.turn, clamp(this.yawRate / 6, -1, 1), 9, dt);
      const w = this.moving, run = this.running, p = this.phase, step = p / cycle - Math.floor(p / cycle);
      const swing = Math.cos(p - 0.1) * w, twist = -0.112 * swing;
      const lift = Math.sin(p * 2 - 1.2 - 1.12 * run), shift = Math.sin(p - 0.1) * w;
      const shock = this.impact * Math.sin(Math.PI * clamp(this.impactTime / 0.31) ** 0.65);
      const a = this.left.target(step, stride, run, w, -0.092 * Math.sin(twist));
      const b = this.right.target((step + 0.5) % 1, stride, run, w, 0.092 * Math.sin(twist));
      baseY = Math.min(a, b, 0.925 - w * (0.039 + 0.002 * run - (0.027 + 0.018 * run) * lift)) - 0.095 * shock;
      const lean = this.turn * w, sway = shift * 0.036 + (1 - w) * Math.sin(t * 0.73) * 0.026;
      S(B.root, 0, twist);
      this.solveLeg(B.legL, this.left, baseY, 0.032 - 0.028 * w, twist);
      this.solveLeg(B.legR, this.right, baseY, -0.032 + 0.028 * w, twist);
      S(B.spine, 0.017 + breathe * 0.6 + 0.102 * run + 0.14 * shock, -twist, -sway - lean * 0.13);
      S(B.chest, 0.024 * w + breathe + 0.06 * run, 0.127 * swing + 0.09 * lean, -lean * 0.085);
      S(B.neck, -0.055 * run - shock * 0.04, 0, sway * 0.65);
      S(B.head, this.lookPitch - 0.02 - 0.10 * run + 0.018 * Math.sin(t * 0.7) * (1 - w) - 0.014 * w * lift,
        this.lookYaw + 0.12 * Math.sin(t * 0.37) * (1 - w) - 0.1 * swing + 0.18 * lean, 0.07 * lean);
      const arm = w * lerp(0.37, 0.79, run) * Math.cos(p - 0.32);
      const elbow = (0.15 + run * 0.99) * w + 0.13, spread = 0.105 + run * 0.1 + shock * 0.16;
      const lag = 0.15 * Math.sin(p - 0.52) * w;
      S(B.armL, 0.05 + arm + run * 0.11, 0.14 * run, spread);
      S(B.armR, 0.05 - arm + run * 0.11, -0.14 * run, -spread);
      S(B.foreL, -elbow + lag + Math.min(0, arm) * 0.38);
      S(B.foreR, -elbow - lag - Math.max(0, arm) * 0.38);
      S(B.handL, -0.07 + lag, 0, -0.08); S(B.handR, -0.07 - lag, 0, 0.08);
      if (this.air > 0) {
        // 起跳时抬膝，下降时伸腿迎接地面。落点由碰撞决定，不假设固定滞空时间。
        const tuck = smooth(-4.6, 0.3, this.verticalSpeed);
        S(B.legL, -0.20 - 0.74 * tuck); S(B.shinL, 0.34 + 0.83 * tuck); S(B.footL, 0.04);
        S(B.legR, 0.08 * tuck); S(B.shinR, 0.17 + 0.98 * tuck); S(B.footR, -0.61 * tuck);
        S(B.armL, -0.34 + 0.38 * tuck, 0, 0.87 - 0.48 * tuck);
        S(B.armR, -0.38 - 0.76 * tuck, 0, -0.86 + 0.42 * tuck);
        S(B.foreL, -0.48); S(B.foreR, -0.76); baseY = 0.923;
      }
      if (this.action === 'phone') { S(B.armR, -0.75, 0, 0.12); S(B.foreR, -1.45); S(B.handR, -0.2, 0.4); S(B.head, 0.42, -0.08); }
      if (this.hold === 1) { S(B.armR, -0.02, 0, 0.1); S(B.foreR, -2.25); S(B.handR, 0.3); } else if (this.hold === 2) for (const b of [0, 1]) { S(b ? B.armR : B.armL, -0.55, 0, b ? -0.12 : 0.12); S(b ? B.foreR : B.foreL, -1.0, b ? 0.25 : -0.25); }
      k = w > 0.05 ? 26 : 11;
    } else if (this.action === 'sit' || this.action === 'read' || this.action === 'raise' || this.action === 'nap') {
      baseY = this.seatY + 0.1; pz = 0; S(B.root, -0.06); S(B.spine, 0.06 + breathe); S(B.chest, 0.04); S(B.legL, -1.5, 0.1, 0.05); S(B.shinL, 1.42); S(B.legR, -1.5, -0.1, -0.05); S(B.shinR, 1.42); S(B.footL, 0.06); S(B.footR, 0.06);
      if (this.action === 'read') { S(B.armL, -0.72, 0.25, 0.1); S(B.foreL, -1.0); S(B.armR, -0.72 + Math.sin(t * 5) * 0.012, -0.25, -0.1); S(B.foreR, -1.0 + Math.sin(t * 6.3) * 0.03); S(B.head, 0.38, Math.sin(t * 0.6) * 0.09); } else if (this.action === 'nap') { S(B.spine, 0.5 + breathe * 2); S(B.chest, 0.42); S(B.head, 0.25, 0.75); S(B.armL, -1.5, 0.5, 0.1); S(B.foreL, -1.1, 0.5); S(B.armR, -1.5, -0.5, -0.1); S(B.foreR, -1.1, -0.5); } else if (this.action === 'raise') { S(B.armL, -0.72, 0.25, 0.1); S(B.foreL, -1.0); S(B.armR, -0.25, 0, -2.75); S(B.foreR, -0.2, 0, 0.12); S(B.head, -0.06, this.lookYaw); } else { S(B.armL, -0.45, 0, 0.08); S(B.foreL, -0.8); S(B.armR, -0.45, 0, -0.08); S(B.foreR, -0.8); S(B.head, 0.02 + this.lookPitch, this.lookYaw + Math.sin(t * 0.4) * 0.25); }
    } else if (this.action === 'ride') {
      baseY = RIDE.y; pz = RIDE.z;
      const ped = (q: number, th: number, sh: number, ft: number, s: number) => {
        const fy = CRANK.y + Math.cos(q) * CRANK.radius + 0.1;
        const fz = CRANK.z + Math.sin(q) * CRANK.radius - pz - 0.04;
        const dy = baseY + REST[th][2] - fy, len = -REST[sh][2];
        const kn = 2 * Math.acos(clamp(Math.hypot(dy, fz) / (2 * len)));
        const hip = -(Math.atan2(fz, dy) + kn / 2);
        S(th, hip - RIDE.root, 0, s * 0.03); S(sh, kn); S(ft, -(hip + kn) + 0.1);
      };
      ped(this.pedal, B.legL, B.shinL, B.footL, 1); ped(this.pedal + Math.PI, B.legR, B.shinR, B.footR, -1);
      S(B.root, RIDE.root); S(B.spine, RIDE.spine); S(B.chest, RIDE.chest); S(B.head, -0.32 + this.lookPitch, this.lookYaw);
      this.grip(1, B.armL, B.foreL, B.handL);
      this.grip(-1, B.armR, B.foreR, B.handR);
      k = 24;
    } else {
      baseY = 0.93; S(B.root, 0); S(B.spine, breathe); S(B.chest, breathe); for (const b of [B.legL, B.legR]) S(b, 0, 0, b === B.legL ? 0.04 : -0.04); for (const b of [B.shinL, B.shinR, B.footL, B.footR]) S(b, 0); S(B.head, Math.sin(t * 1.3) * 0.05 + this.lookPitch, this.lookYaw + Math.sin(t * 0.8) * 0.06);
      if (this.action === 'talk') { const g = Math.sin(t * 2.3), h = Math.sin(t * 1.7 + 1); S(B.armR, -0.42 - 0.16 * g, 0, -0.16); S(B.foreR, -1.12 - 0.3 * h); S(B.handR, 0, 0.3 * g); S(B.armL, -0.12, 0, 0.1); S(B.foreL, -0.3 - Math.max(0, h) * 0.6); S(B.chest, breathe, 0.06 * h); }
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
    this.py = lerp(this.py, baseY, lerp(1 - Math.exp(-Math.max(k, 14) * dt), 1, this.groundedBlend)); this.pz = damp(this.pz, pz, 14, dt); this.bones[0].position.set(0, this.py, this.pz);
    // 眨眼：眼白压扁，睫毛翻成向下的弧；打瞌睡时一直闭着
    this.blinkT -= dt; if (this.blinkT < -0.16) this.blinkT = 1.6 + Math.random() * 4.2; const open = this.action === 'nap' ? 0 : this.blinkT < 0 ? Math.abs(this.blinkT + 0.08) / 0.08 : 1; this.lid = this.action === 'nap' ? damp(this.lid, 0, 8, dt) : clamp(open); this.bones[B.eye].scale.y = Math.max(0.02, this.lid); this.bones[B.lash].scale.y = lerp(-0.42, 1, this.lid);
    // 短暂移开视线再回到注视点。虹膜继承眨眼的缩放，嘴角在说话时保持闭合。
    const glance = Math.sin(Math.floor(t * 0.82) * 17.2) * 0.00085 + clamp(this.lookYaw, -1, 1) * 0.0005;
    const iris = this.bones[B.iris], mouth = this.bones[B.mouth];
    iris.position.x = damp(iris.position.x, glance, 20, dt);
    const speak = this.action === 'talk' || this.action === 'list' || this.action === 'point';
    const vowel = speak ? Math.max(0, 0.52 + 0.37 * Math.sin(t * 19) + 0.32 * Math.sin(t * 12)) : 0;
    const jaw = damp(REST[B.mouth][2] - mouth.position.y, 0.005 * vowel, 30, dt);
    mouth.position.y = REST[B.mouth][2] - jaw; mouth.position.z = REST[B.mouth][3] + jaw * 0.4;
    const pack = this.bones[B.pack];
    pack.rotation.x = damp(pack.rotation.x, walking ? 0.048 * this.running * Math.sin(this.phase * 2 - 0.7) : 0, 18, dt);
    pack.rotation.z = damp(pack.rotation.z, walking ? -0.034 * this.moving * Math.cos(this.phase) - 0.06 * this.turn : 0, 11, dt);
    // 四指共用两节关节，握把、跑动和挥手时连续收放。
    const grip = this.action === 'ride' ? 1 : this.action === 'holdBall' || this.action === 'shoot' ? 0.35 : walking ? 0.1 + 0.75 * this.running : 0.08;
    this.curl = damp(this.curl, grip, 14, dt);
    const right = this.action === 'phone' || this.hold === 1 ? Math.max(0.8, this.curl) : this.curl;
    this.bones[B.knuckleL].rotation.z = -0.72 * this.curl;
    this.bones[B.tipL].rotation.z = -0.95 * this.curl;
    this.bones[B.knuckleR].rotation.z = 0.72 * right;
    this.bones[B.tipR].rotation.z = 0.95 * right;
    // 马尾跟着步子
    const wag = clamp(speed / 3.7), pitch = this.cur[0] + this.cur[3] + this.cur[6] + this.cur[9] + this.cur[12]; this.tx = damp(this.tx, clamp(-pitch * 0.7, -0.45, 0.1) + wag * (0.22 + 0.1 * Math.cos(this.phase * 2)), 9, dt); this.tz = damp(this.tz, wag * 0.34 * Math.sin(this.phase - 0.6), 11, dt); this.bones[B.tail].rotation.set(this.tx, 0, this.tz);
  }
  boneWorld(name: keyof typeof B, v = new THREE.Vector3()) { this.bones[B[name]].updateWorldMatrix(true, false); return v.setFromMatrixPosition(this.bones[B[name]].matrixWorld); }
}

const SKINS = [0xf3cfb3, 0xeabf9e, 0xe2b08c, 0xf6d8c0, 0xd49f7a], HAIRS = [0x17130f, 0x241a14, 0x1d1916, 0x3a261a, 0x4b3020], TOPS = [0xf4f4f0, 0x26282c, 0x9c1c2c, 0x35608f, 0x6fa58c, 0xe6b84d, 0xb8c7d8, 0xd98a8a, 0x5a5f86, 0x8a9a6a, 0xe9ddc9, 0x404a3c], BOTS = [0x2b3140, 0x1e1f23, 0x4d5c75, 0x6a6257, 0x8b8577, 0x3a3f36], SHOES = [0xf2f2f0, 0x222326, 0xb0303a, 0x3c5a8a, 0xc9c1b0], BAGS = [0x2a3346, 0x8b1e2d, 0x3f5b4a, 0x222326, 0x9aa7b5, 0xd8a24a];
export function randomLook(r: Rng, camo = 0): Look {
  const long = r() < 0.48, hs = (long ? pick([2, 3, 3, 4, 2], r) : pick([0, 0, 1, 0], r)) as Look['hairStyle'], c = r() < camo;
  return { skin: pick(SKINS, r), hair: pick(HAIRS, r), hairStyle: hs, top: c ? 'camo' : pick(['tee', 'tee', 'tee', 'hoodie', 'shirt'] as const, r), topCol: pick(TOPS, r), topCol2: pick(TOPS, r), bottom: c ? 'camo' : long && r() < 0.4 ? 'skirt' : pick(['pants', 'pants', 'shorts'] as const, r), botCol: pick(BOTS, r), shoe: pick(SHOES, r), bag: !c && r() < 0.6 ? pick(BAGS, r) : null, glasses: r() < 0.36, height: long ? 0.92 + r() * 0.06 : 0.98 + r() * 0.08, slim: long ? 0.92 : 1 };
}

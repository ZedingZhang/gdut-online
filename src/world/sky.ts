// 天空、太阳/月亮、昼夜光照、云、雨。
import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../util/math';
import type { Atmo } from '../engine/renderer';
import { coverGLSL, type RainCover } from './rainCover';
import { NEAR_SHADOW } from '../engine/layers';

export type Weather = 'sunny' | 'cloudy' | 'rain';
interface Key { t: number; top: number; mid: number; hor: number; sun: number; si: number; hemiS: number; hemiG: number; hi: number; exp: number }
// 时刻关键帧：颜色 + 强度（广州，六点出头日出，十八点半日落）
const KEYS: Key[] = [
  { t: 0, top: 0x060d1a, mid: 0x0c1a2c, hor: 0x1c2f42, sun: 0xa4bede, si: 0.95, hemiS: 0x52708f, hemiG: 0x23262f, hi: 1.75, exp: 1.3 },
  { t: 5.3, top: 0x0f1a3a, mid: 0x2a3763, hor: 0x6d5a78, sun: 0x8fa8e0, si: 0.7, hemiS: 0x55699f, hemiG: 0x262830, hi: 1.1, exp: 1.2 },
  { t: 6.3, top: 0x35588f, mid: 0x86a0c4, hor: 0xf2b58c, sun: 0xffb27a, si: 1.5, hemiS: 0x93a8cc, hemiG: 0x5b5348, hi: 1.0, exp: 1.02 },
  { t: 8, top: 0x2367b0, mid: 0x6ba6db, hor: 0xd3e1ea, sun: 0xffe3bd, si: 3.4, hemiS: 0xb4d0ec, hemiG: 0x7c7660, hi: 1.15, exp: 0.95 },
  { t: 12, top: 0x225fab, mid: 0x5fa2dc, hor: 0xc4dcec, sun: 0xfff4de, si: 4.1, hemiS: 0xbcd8f2, hemiG: 0x8a836a, hi: 1.2, exp: 0.9 },
  { t: 16, top: 0x3a72b8, mid: 0x80aed6, hor: 0xe3dcc8, sun: 0xffe2b0, si: 3.6, hemiS: 0xb8cfe6, hemiG: 0x857a60, hi: 1.12, exp: 0.94 },
  { t: 17.8, top: 0x285497, mid: 0x889cc3, hor: 0xffb77b, sun: 0xffa45c, si: 2.4, hemiS: 0xa5aecb, hemiG: 0x6e5c4a, hi: 1.0, exp: 1.02 },
  { t: 18.7, top: 0x1b3368, mid: 0x59598c, hor: 0xf28760, sun: 0xff7a48, si: 0.6, hemiS: 0x8488b8, hemiG: 0x4a4246, hi: 1.15, exp: 1.2 },
  { t: 19.5, top: 0x0b1830, mid: 0x1b3049, hor: 0x4a4a58, sun: 0x9ab4d8, si: 0.7, hemiS: 0x587492, hemiG: 0x25272f, hi: 1.7, exp: 1.28 },
  { t: 24, top: 0x060d1a, mid: 0x0c1a2c, hor: 0x1c2f42, sun: 0xa4bede, si: 0.95, hemiS: 0x52708f, hemiG: 0x23262f, hi: 1.75, exp: 1.3 },
];
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop, uMid, uHor, uSunCol, uSun, uMoon; uniform float uTime, uCloud, uNight, uSunVis, uEnv; varying vec3 vD;
float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
const mat2 M = mat2(1.6,1.2,-1.2,1.6);
float fbm(vec2 p, int o){ float a=.5,s=0.; for(int i=0;i<7;i++){ if(i>=o) break; s+=a*n(p); p=M*p; a*=.5; } return s; }
float cumulus(vec2 p, int o){ vec2 w = vec2(n(p*.9+3.1), n(p*.9+8.7)) - .5; return fbm(p + w*.55, o); }
void main(){
  vec3 d = normalize(vD); float y = max(d.y, 0.);
  vec3 c = mix(uHor, uMid, 1. - exp(-y * 7.5)); c = mix(c, uTop, smoothstep(.08, .8, y));
  float sd = clamp(dot(d, uSun), 0., 1.), low = 1. - smoothstep(.05, .5, uSun.y);
  c += uSunCol * (pow(sd, 5.) * mix(.07, .16, low) * exp(-y * 1.6) + pow(sd, 48.) * .22 + pow(sd, 700.) * .9) * uSunVis;
  c += uSunCol * smoothstep(.99975, .99994, sd) * 18. * uSunVis;
  float clearNight = uNight * (1.-smoothstep(.42, .98, uCloud));
  float md = max(dot(d, uMoon), 0.); c += vec3(.75,.82,1.) * (smoothstep(.99965,.9998,md) * 1.6 + pow(md, 220.) * .12) * clearNight;
  if (clearNight > .01) { vec2 sp = d.xz / (abs(d.y) + .35) * 90.; vec2 si = floor(sp); float r = h(si), st = step(.985, r); vec2 so = fract(sp) - .5; c += st * (1.-smoothstep(0.,.22,length(so))) * clearNight * (0.55 + .45 * sin(uTime * 2. + h(si + 3.) * 40.)) * smoothstep(.03, .3, d.y) * (.3 + 60. * (r - .985)); }
  if (d.y > .008) {
    // 云底的尺度随俯仰角缩短。高空薄云和低空积云采用不同的风速。
    vec2 wind = vec2(-1.,-.34);
    vec2 q = d.xz / (d.y + .18) * vec2(1.75, 5.2) + wind*uTime*.0028;
    float wisps = fbm(q+n(q*.47)*1.27,5);
    float ci = smoothstep(.425,.87,wisps) * (1.-uCloud) * smoothstep(.02,.28,d.y);
    c = mix(c, (uHor + .41*uSunCol*uSunVis) * mix(1.,.21,uNight), ci*.47);

    vec2 cp = d.xz/(d.y+.19)*1.84 + wind*uTime*.0062 + vec2(.35,-.82);
    vec2 sv = normalize(uSun.xz+.0001) * mix(.095,.29,low);
    float cov = mix(.55,.305,uCloud);
    float f = cumulus(cp,7);
    float den = smoothstep(cov-.028,cov+mix(.093,.225,uCloud),f);
    if (den > .001) {
      // 沿光线估计云层厚度。朝阳处透光，厚处受天光，薄边保留逆光轮廓。
      float g = cumulus(cp+sv*.42,5);
      float g2 = cumulus(cp+sv*1.43,4);
      float thick = smoothstep(cov-.04,cov+.265,f);
      float depth = max(0., g-cov)*4.2 + max(0.,g2-cov)*2.76;
      float rim = smoothstep(-.025,.121,f-g);
      float lit = exp(-depth*1.85) * (.59+.48*rim);
      float silver = (.09 + .83*pow(sd,9.)) * (1.-thick);
      vec3 amb = mix(uMid, uHor, .28) * mix(.97,.64,thick);
      vec3 color = amb + uSunVis * uSunCol * (mix(1.46,1.13,low)*lit + silver);
      color = mix(color, (amb+.055)*mix(.76,1.25,lit),uCloud*.53);
      color *= mix(1.,.14,uNight);
      float haze = exp(-d.y*9.6)*.68;
      c = mix(c, mix(color,uHor,haze), den*smoothstep(.008,.117,d.y)*.97);
    }
  }
  if (uEnv > 0.) c = mix(c, vec3(dot(c, vec3(.3, .59, .11))) * vec3(1.03, 1., .95), uEnv); // 环境光里混入地面与建筑的反弹，背阴处不至于发蓝
  gl_FragColor = vec4(c, 1.);
}`;

const FAR_RANGE = 400;
export class Sky {
  scene: THREE.Scene; sun = new THREE.DirectionalLight(0xffffff, 3); hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  /** 远处阴影级：只画阴影、不发光；静态为主，走远或太阳移动后才重画 */
  private sunFar = new THREE.DirectionalLight(0xffffff, 1); private farPos = new THREE.Vector3(1e9, 0, 0); private farDir = new THREE.Vector3();
  readonly atmo: Atmo = { sun: new THREE.Vector3(0, 1, 0), sunCol: new THREE.Color(), scatter: 0, shaft: 0, mist: 0, mistCol: new THREE.Color() };
  dome: THREE.Mesh; mat: THREE.ShaderMaterial; fog = new THREE.FogExp2(0xffffff, 0.0011);
  exposure = 1; night = 0; sunDir = new THREE.Vector3(0, 1, 0); /** 当前主光（太阳或月亮）方向 */ lightDir = new THREE.Vector3(0, 1, 0); wet = { uWet: { value: 0 } };
  weather: Weather = 'sunny'; private cloud = 0.1; rain = 0;
  private rainMesh: THREE.LineSegments; private rainMat: THREE.ShaderMaterial;
  private pm: THREE.PMREMGenerator; private envScene = new THREE.Scene(); private envRT: THREE.WebGLRenderTarget | null = null; private envKey = '';
  readonly far = new THREE.Group();
  /** 两三公里外的楼群：隔着霭气，白天隐约看得出窗带，入夜亮起零星灯火 */
  private farMat = new THREE.ShaderMaterial({ uniforms: { uHaze: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() }, uThick: { value: 0.7 }, uNight: { value: 0 } },
    vertexShader: `varying vec3 vN, vP; varying float vId; void main(){ mat4 M = modelMatrix; vId = .5;
      #ifdef USE_INSTANCING
      M = modelMatrix * instanceMatrix; vId = fract(sin(dot(instanceMatrix[3].xz, vec2(12.98, 78.23))) * 437.58);
      #endif
      vec4 p = M * vec4(position, 1.); vN = normalize(mat3(M) * normal); vP = p.xyz - modelMatrix[3].xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform vec3 uHaze, uAmb, uSunCol, uSun; uniform float uThick, uNight; varying vec3 vN, vP; varying float vId;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec3 n = normalize(vN); float u = abs(n.x) > abs(n.z) ? vP.z : vP.x, y = vP.y, up = step(.5, n.y);
        vec2 w = vec2(u / (6. + 3. * vId), y / 7.), f = abs(fract(w) - .5), px = fwidth(w); float seen = 1. - smoothstep(.35, .9, max(px.x, px.y));
        float glass = (1. - smoothstep(.26, .4, f.y)) * (.6 + .4 * (1. - smoothstep(.3, .42, f.x))) * (1. - up);
        vec3 base = mix(vec3(.62, .58, .53), vec3(.44, .5, .57), step(.55, vId)) * (.8 + .4 * fract(vId * 7.3)); base *= 1. - .42 * mix(.45, glass, seen);
        vec3 c = base * (uAmb + uSunCol * max(dot(n, uSun), 0.));
        float haze = clamp(uThick + .26 * exp(-max(y, 0.) / 70.), 0., .97); c = mix(c, uHaze, haze);
        float lit = step(.76, h2(floor(w) + floor(vId * 90.))) * (1. - up); c += mix(vec3(1., .72, .4), vec3(.75, .86, 1.), step(.75, h2(floor(w) + 9.))) * mix(.2, lit * (1. - smoothstep(.3, .45, f.y)), seen) * uNight * .13;
        gl_FragColor = vec4(c, 1.); }` });

  constructor(scene: THREE.Scene, private r: THREE.WebGLRenderer, readonly cover: RainCover) {
    this.scene = scene;
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }', fragmentShader: SKY_FRAG,
      uniforms: { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSun: { value: this.sunDir }, uMoon: { value: new THREE.Vector3(0.3, 0.6, -0.7).normalize() }, uTime: { value: 0 }, uCloud: { value: 0 }, uNight: { value: 0 }, uSunVis: { value: 1 }, uEnv: { value: 0 } } });
    // 天空写在远平面，不透明物体先写深度，遮住的区域就能跳过云层噪声计算。
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(50, 4), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = 100; scene.add(this.dome);
    this.envScene.add(new THREE.Mesh(this.dome.geometry, this.mat));
    const g = new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: 0x5a5f4c })); this.envScene.add(g);
    scene.fog = this.fog; scene.add(this.sun, this.sun.target, this.sunFar, this.sunFar.target, this.hemi);
    const s = this.sun.shadow; this.sun.castShadow = true; s.mapSize.set(4096, 4096); s.bias = -0.00025; s.normalBias = 0.035; s.radius = 1.2; s.camera.near = 1; s.camera.far = 700;
    s.camera.layers.enable(NEAR_SHADOW);
    const f = this.sunFar.shadow, fc = f.camera; this.sunFar.castShadow = true; f.autoUpdate = false; f.bias = -0.0005; f.normalBias = 0.3; f.radius = 1.2; fc.near = 1; fc.far = 1500; fc.left = fc.bottom = -FAR_RANGE; fc.right = fc.top = FAR_RANGE; fc.updateProjectionMatrix(); fc.layers.set(1); // 第 1 层：建筑、树、连廊等大件
    this.pm = new THREE.PMREMGenerator(r);
    this.rainMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...cover.uniforms, uTime: { value: 0 }, uC: { value: new THREE.Vector3() }, uA: { value: 0 }, uCol: { value: new THREE.Color(0xb8c8d8) } },
      vertexShader: `uniform float uTime; uniform vec3 uC; attribute float e;
        varying float vA; varying vec3 vP;
        void main() {
          float r = fract(dot(position.xz,vec2(.282,.533)));
          float speed = 11.6+6.1*r;
          // 雨丝在世界空间下落，移动镜头时只在外围循环补充。
          vec3 p = position;
          p.y = mod(p.y - uTime*speed - uC.y + 9.,24.) + uC.y - 9.;
          vec2 wind = vec2(.114,.043) * speed;
          p.xz = mod(p.xz + wind*uTime - uC.xz,36.) + uC.xz - 18.;
          p += vec3(wind.x,-speed,wind.y) * (e*.036);
          float dist = length(p-uC);
          vA = (1.-.85*e) * smoothstep(.36,2.,dist) * (1.-smoothstep(13.,20.,dist)) * (.61+.53*r);
          vP = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
        }`,
      fragmentShader: `uniform float uA; uniform vec3 uCol;
        varying float vA; varying vec3 vP;
        ${coverGLSL}
        void main() {
          gl_FragColor = vec4(uCol, uA*vA*.38*(1.-coverAt(vP)));
        }` });
    const n = 5200, pos = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = Math.random() * 36, y = Math.random() * 24, z = Math.random() * 36; pos.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.rainMesh = new THREE.LineSegments(rg, this.rainMat); this.rainMesh.frustumCulled = false; this.rainMesh.renderOrder = 50; this.rainMesh.visible = false; scene.add(this.rainMesh);
    this.farMat.uniforms.uSun.value = this.sunDir; this.skyline();
  }
  // 预览和读档时直接落到目标天气。正常游戏中的天气仍随时间渐变。
  setWeather(weather: Weather) {
    this.weather = weather;
    this.cloud = weather === 'rain' ? 1 : weather === 'cloudy' ? .72 : .12;
    this.wet.uWet.value = this.rain = weather === 'rain' ? 1 : 0;
  }
  setShadows(size: number, d: number, far: number) {
    const s = this.sun.shadow, c = s.camera, f = this.sunFar; c.left = c.bottom = -d; c.right = c.top = d; c.updateProjectionMatrix(); s.mapSize.set(size, size); s.map?.dispose(); s.map = null;
    // 偏移按世界空间每个阴影像素的尺寸换算，近景脚底和窗檐保持接触。
    const footprint = (2 * d) / size;
    s.bias = -0.74 * footprint / (c.far - c.near);
    s.normalBias = 0.65 * footprint;
    f.visible = f.castShadow = far > 0;
    f.shadow.map?.dispose(); f.shadow.map = null;
    if (far) { f.shadow.mapSize.set(far, far); this.farPos.x = 1e9; }
  }
  /** 阴影相机按纹素对齐，避免移动时边缘闪动 */
  private aim(L: THREE.DirectionalLight, dir: THREE.Vector3, focus: THREE.Vector3, back: number) {
    const sh = L.shadow.camera, texel = (sh.right - sh.left) / L.shadow.mapSize.x, m = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), q = focus.clone().applyMatrix4(m.clone().invert());
    q.x = Math.round(q.x / texel) * texel; q.y = Math.round(q.y / texel) * texel; q.applyMatrix4(m); L.target.position.copy(q); L.position.copy(q).addScaledVector(dir, back); L.target.updateMatrixWorld(); L.updateMatrixWorld();
  }

  /** 远处城市天际线与广州塔剪影（方位：校区西北） */
  private skyline() {
    const mat = this.farMat;
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), n = 190, im = new THREE.InstancedMesh(geo, mat, n * 2), m = new THREE.Matrix4(); let count = n;
    for (let i = 0; i < n; i++) { const a = -Math.PI * 0.5 + (i / n - 0.5) * Math.PI * 1.5 + Math.sin(i * 7.1) * 0.02; if (Math.abs(a + 2.302) < 0.06) { im.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; } // 给广州塔留出空隙
      const R = 2300 + ((i * 97) % 700), h = 60 + Math.pow(((i * 53) % 100) / 100, 2.5) * 330 * (0.5 + 0.5 * Math.exp(-Math.pow((a + 2.0) * 2.2, 2) * 1)), w = 34 + ((i * 31) % 50); m.makeScale(w, h, w).setPosition(Math.cos(a) * R, -10, Math.sin(a) * R); im.setMatrixAt(i, m);
      if (h > 120) { const k = 0.5 + ((i * 17) % 30) / 100; m.makeScale(w * k, h * (1.05 + ((i * 11) % 14) / 100), w * k).setPosition(Math.cos(a) * R, -10, Math.sin(a) * R); im.setMatrixAt(count++, m); } } // 高楼顶部收进一段
    im.count = count;
    im.frustumCulled = false; this.far.add(im);
    const pts: THREE.Vector2[] = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector2(9 + 17 * Math.pow(Math.abs(t - 0.62) / 0.62, 1.6), t * 454)); }
    const tower = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), mat), mast = new THREE.Mesh(new THREE.CylinderGeometry(1, 3.5, 146, 6).translate(0, 454 + 73, 0), mat);
    const T = new THREE.Group(); T.add(tower, mast); T.position.set(-1750, -10, -1950); this.far.add(T);
    this.far.traverse((o) => { o.renderOrder = 90; (o as THREE.Mesh).castShadow = false; }); this.scene.add(this.far);
  }

  /** hour: 0..24 */
  update(hour: number, dt: number, time: number, camPos: THREE.Vector3, focus: THREE.Vector3, indoors = false) {
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].t <= hour) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((hour - a.t) / (b.t - a.t)), C = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), t), u = this.mat.uniforms;
    const tc = this.weather === 'rain' ? 1 : this.weather === 'cloudy' ? 0.72 : 0.12; this.cloud = damp(this.cloud, tc, 0.5, dt); this.rain = damp(this.rain, this.weather === 'rain' ? 1 : 0, 0.6, dt);
    const g = smooth(0.3, 1, this.cloud), grey = (c: THREE.Color, k: number) => { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; return c.lerp(new THREE.Color(l * 0.86, l * 0.92, l), k * g); };
    this.night = 1 - smooth(5.4, 6.6, hour) + smooth(18.3, 19.6, hour);
    // 太阳：6:10 升、18:40 落，偏南
    const p = ((hour - 6.15) / 12.5) * Math.PI, isDay = hour > 6 && hour < 18.8;
    this.sunDir.set(Math.cos(p) * 0.92, Math.max(Math.sin(p), -0.4) * 0.95, 0.38 + 0.12 * Math.cos(p)).normalize();
    u.uTop.value.copy(grey(C(a.top, b.top), 0.75)); u.uMid.value.copy(grey(C(a.mid, b.mid), 0.8)); u.uHor.value.copy(grey(C(a.hor, b.hor), 0.7));
    const sc = C(a.sun, b.sun); u.uSunCol.value.copy(sc); u.uTime.value = time; u.uCloud.value = this.cloud; u.uNight.value = this.night; u.uSunVis.value = (isDay ? 1 : 0) * (1 - g * 0.95);
    const L = this.sun; L.color.copy(sc); L.intensity = lerp(a.si, b.si, t) * (1 - g * 0.78);
    const dir = isDay ? this.sunDir.clone() : (u.uMoon.value as THREE.Vector3).clone(); if (dir.y < 0.13) { dir.y = 0.13; dir.normalize(); }
    this.lightDir.copy(dir); this.aim(L, dir, focus, 330);
    if (this.sunFar.visible && (this.farPos.distanceToSquared(focus) > 144 || this.farDir.dot(dir) < 0.999992)) { this.farPos.copy(focus); this.farDir.copy(dir); this.aim(this.sunFar, dir, focus, 750); this.sunFar.shadow.needsUpdate = true; }
    const calm = (c: THREE.Color, k: number) => { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; return c.lerp(new THREE.Color(l, l, l), k); }; this.hemi.color.copy(calm(grey(C(a.hemiS, b.hemiS), 0.6), 0.6)); this.hemi.groundColor.copy(calm(C(a.hemiG, b.hemiG), 0.7)).multiplyScalar(1 + (1 - this.night) * (1 - g * 0.6) * 0.8); // 日照下地面反光照亮檐底
    this.hemi.intensity = lerp(a.hi, b.hi, t) * (1 + g * 0.35);
    this.exposure = lerp(a.exp, b.exp, t);
    this.fog.color.copy(u.uHor.value).lerp(u.uMid.value, 0.35); this.fog.density = 0.00085 + g * 0.0007 + this.rain * 0.0009;
    const fm = this.farMat.uniforms; fm.uHaze.value.copy(u.uHor.value).lerp(u.uMid.value, 0.3); fm.uSunCol.value.copy(sc).multiplyScalar(isDay ? lerp(a.si, b.si, t) * 0.28 * (1 - g * 0.8) : 0.02); fm.uAmb.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * 0.3 * (1 - this.night * 0.85)); fm.uThick.value = 0.66 + g * 0.2; fm.uNight.value = this.night; this.far.position.set(camPos.x * 0.85, 0, camPos.z * 0.85);
    this.wet.uWet.value = damp(this.wet.uWet.value, this.rain > 0.3 ? 1 : 0, this.rain > 0.3 ? 0.25 : 0.06, dt);
    if (!indoors && (this.rain>.02 || this.wet.uWet.value>.01)) this.cover.update(camPos);
    this.rainMesh.visible = this.rain > 0.03 && !indoors; if (this.rainMesh.visible) { const w = this.rainMat.uniforms; w.uTime.value = time; w.uC.value.copy(camPos); w.uA.value = this.rain * (1 - this.night * 0.45); w.uCol.value.copy(u.uHor.value).multiplyScalar(1.15); }
    // 环境反射贴图：光照明显变化时才重算
    const key = `${Math.round(hour * 5)}|${Math.round(this.cloud * 5)}`;
    if (key !== this.envKey) { this.envKey = key; u.uEnv.value = 0.42; const rt = this.pm.fromScene(this.envScene, 0.02, 0.1, 100); this.scene.environment = rt.texture; this.envRT?.dispose(); this.envRT = rt; u.uEnv.value = 0; }
    this.scene.environmentIntensity = 0.5;
    // 空气透视、晨雾与光束：清晨和傍晚更明显
    const low = 1 - smooth(0.12, 0.6, this.sunDir.y), A = this.atmo, dawn = Math.max(0, 1 - Math.abs(hour - 6.9) / 1.7); A.sun.copy(this.sunDir); A.sunCol.copy(sc); A.scatter = (isDay ? 1 : 0) * (1 - g * 0.9) * (0.1 + 0.34 * low); A.shaft = u.uSunVis.value * (0.1 + 0.3 * low);
    A.mist = 0.0006 + dawn * 0.0045 * (1 - g * 0.4) + this.rain * 0.0035 + this.night * 0.0006; A.mistCol.copy(this.fog.color).multiplyScalar(1 - this.night * 0.35);
    void this.r;
  }
}

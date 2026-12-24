// 天空、太阳/月亮、昼夜光照、云、雨。
import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../util/math';

export type Weather = 'sunny' | 'cloudy' | 'rain';
interface Key { t: number; top: number; mid: number; hor: number; sun: number; si: number; hemiS: number; hemiG: number; hi: number; exp: number }
// 时刻关键帧：颜色 + 强度（广州，六点出头日出，十八点半日落）
const KEYS: Key[] = [
  { t: 0, top: 0x070b1c, mid: 0x0d1530, hor: 0x1c2744, sun: 0x9fb4ea, si: 0.95, hemiS: 0x4f66a8, hemiG: 0x23262f, hi: 1.75, exp: 1.3 },
  { t: 5.3, top: 0x0f1a3a, mid: 0x2a3763, hor: 0x6d5a78, sun: 0x8fa8e0, si: 0.7, hemiS: 0x55699f, hemiG: 0x262830, hi: 1.1, exp: 1.2 },
  { t: 6.3, top: 0x35588f, mid: 0x86a0c4, hor: 0xf2b58c, sun: 0xffb27a, si: 1.5, hemiS: 0x93a8cc, hemiG: 0x5b5348, hi: 1.0, exp: 1.02 },
  { t: 8, top: 0x3a74bd, mid: 0x7fb0dd, hor: 0xd3e1ea, sun: 0xffe3bd, si: 3.4, hemiS: 0xb4d0ec, hemiG: 0x7c7660, hi: 1.15, exp: 0.95 },
  { t: 12, top: 0x2f6fc2, mid: 0x6fabe0, hor: 0xc4dcec, sun: 0xfff4de, si: 4.1, hemiS: 0xbcd8f2, hemiG: 0x8a836a, hi: 1.2, exp: 0.9 },
  { t: 16, top: 0x3a72b8, mid: 0x80aed6, hor: 0xe3dcc8, sun: 0xffe2b0, si: 3.6, hemiS: 0xb8cfe6, hemiG: 0x857a60, hi: 1.12, exp: 0.94 },
  { t: 17.8, top: 0x3c5f9a, mid: 0x9a9fbb, hor: 0xffb070, sun: 0xffa45c, si: 2.4, hemiS: 0xa5aecb, hemiG: 0x6e5c4a, hi: 1.0, exp: 1.02 },
  { t: 18.7, top: 0x253a6e, mid: 0x6a5f8c, hor: 0xe87f5c, sun: 0xff7a48, si: 0.6, hemiS: 0x8488b8, hemiG: 0x4a4246, hi: 1.15, exp: 1.2 },
  { t: 19.5, top: 0x0d1532, mid: 0x232b52, hor: 0x4d4060, sun: 0x8fa8e0, si: 0.7, hemiS: 0x566aa8, hemiG: 0x25272f, hi: 1.7, exp: 1.28 },
  { t: 24, top: 0x070b1c, mid: 0x0d1530, hor: 0x1c2744, sun: 0x9fb4ea, si: 0.95, hemiS: 0x4f66a8, hemiG: 0x23262f, hi: 1.75, exp: 1.3 },
];
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop, uMid, uHor, uSunCol, uSun, uMoon; uniform float uTime, uCloud, uNight, uSunVis; varying vec3 vD;
float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<6;i++){ s+=a*n(p); p=m*p; a*=.5; } return s; }
void main(){
  vec3 d = normalize(vD); float y = max(d.y, 0.);
  vec3 c = mix(uHor, uMid, smoothstep(0., .22, y)); c = mix(c, uTop, smoothstep(.12, .75, y));
  float sd = max(dot(d, uSun), 0.);
  c += uSunCol * (pow(sd, 6.) * .10 + pow(sd, 60.) * .22) * uSunVis;
  c += uSunCol * smoothstep(.99945, .9998, sd) * 14. * uSunVis;
  float md = max(dot(d, uMoon), 0.); c += vec3(.75,.82,1.) * (smoothstep(.99965,.9998,md) * 1.6 + pow(md, 220.) * .12) * uNight;
  if (uNight > .01) { vec2 sp = d.xz / (abs(d.y) + .35) * 90.; vec2 si = floor(sp); float st = step(.985, h(si)); vec2 so = fract(sp) - .5; c += st * smoothstep(.22, 0., length(so)) * uNight * (0.55 + .45 * sin(uTime * 2. + h(si + 3.) * 40.)) * smoothstep(.03, .3, d.y) * .8; }
  if (d.y > .008) {
    vec2 cp = d.xz / (d.y + .12) * 1.15 + vec2(uTime * .0032, uTime * .0012);
    float f = fbm(cp), g = fbm(cp + uSun.xz * .13 + .02);
    float cov = mix(.60, .30, uCloud), den = smoothstep(cov, cov + .27, f), lit = clamp(.62 + (f - g) * 2.6, .15, 1.25);
    vec3 cc = mix(uHor, vec3(1.), .5) * mix(.55, 1.08, lit) * mix(1., .72, uCloud); cc = mix(cc, cc * (uSunCol * .5 + .42), .55) * mix(1., .16, uNight);
    c = mix(c, cc, den * smoothstep(.008, .14, d.y) * mix(.86, .97, uCloud));
  }
  gl_FragColor = vec4(c, 1.);
}`;

export class Sky {
  scene: THREE.Scene; sun = new THREE.DirectionalLight(0xffffff, 3); hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  dome: THREE.Mesh; mat: THREE.ShaderMaterial; fog = new THREE.FogExp2(0xffffff, 0.0011);
  exposure = 1; night = 0; sunDir = new THREE.Vector3(0, 1, 0); wet = { uWet: { value: 0 } };
  weather: Weather = 'sunny'; private cloud = 0.1; rain = 0;
  private rainMesh: THREE.LineSegments; private rainMat: THREE.ShaderMaterial;
  private pm: THREE.PMREMGenerator; private envScene = new THREE.Scene(); private envRT: THREE.WebGLRenderTarget | null = null; private envKey = '';
  private far = new THREE.Group();

  constructor(scene: THREE.Scene, private r: THREE.WebGLRenderer) {
    this.scene = scene;
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }', fragmentShader: SKY_FRAG,
      uniforms: { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSun: { value: this.sunDir }, uMoon: { value: new THREE.Vector3(0.3, 0.6, -0.7).normalize() }, uTime: { value: 0 }, uCloud: { value: 0 }, uNight: { value: 0 }, uSunVis: { value: 1 } } });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(50, 4), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = -200; scene.add(this.dome);
    this.envScene.add(new THREE.Mesh(this.dome.geometry, this.mat));
    const g = new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: 0x5a5f4c })); this.envScene.add(g);
    scene.fog = this.fog; scene.add(this.sun, this.sun.target, this.hemi);
    const s = this.sun.shadow; this.sun.castShadow = true; s.mapSize.set(4096, 4096); s.bias = -0.0004; s.normalBias = 0.06; s.camera.near = 1; s.camera.far = 700; this.setShadowRange(120);
    this.pm = new THREE.PMREMGenerator(r);
    this.rainMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Vector3() }, uA: { value: 0 }, uCol: { value: new THREE.Color(0xb8c8d8) } },
      vertexShader: `uniform float uTime; uniform vec3 uC; attribute float e; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y - uTime * 21., 24.); p.xz = mod(p.xz - uC.xz, 36.) - 18.; p.xz += uC.xz; p.y += uC.y - 9.; p.y -= e * .85; p.x += e * .06; vA = 1. - e * .8; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: 'uniform float uA; uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, uA * vA * .34); }' });
    const n = 5200, pos = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = Math.random() * 36, y = Math.random() * 24, z = Math.random() * 36; pos.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.rainMesh = new THREE.LineSegments(rg, this.rainMat); this.rainMesh.frustumCulled = false; this.rainMesh.renderOrder = 50; this.rainMesh.visible = false; scene.add(this.rainMesh);
    this.skyline();
  }
  setShadowRange(d: number) { const c = this.sun.shadow.camera; c.left = c.bottom = -d; c.right = c.top = d; c.updateProjectionMatrix(); }
  get rainObject() { return this.rainMesh; }

  /** 远处城市天际线与广州塔剪影（方位：校区西北） */
  private skyline() {
    const mat = new THREE.MeshBasicMaterial({ color: 0x8fa3b8, fog: false, transparent: true, opacity: 0.55, depthWrite: false }); this.far.userData.mat = mat;
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), n = 190, im = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const a = -Math.PI * 0.5 + (i / n - 0.5) * Math.PI * 1.5 + Math.sin(i * 7.1) * 0.02, R = 2300 + ((i * 97) % 700), h = 60 + Math.pow(((i * 53) % 100) / 100, 2.5) * 330 * (0.5 + 0.5 * Math.exp(-Math.pow((a + 2.0) * 2.2, 2) * 1)), w = 34 + ((i * 31) % 50); m.makeScale(w, h, w).setPosition(Math.cos(a) * R, -10, Math.sin(a) * R); im.setMatrixAt(i, m); }
    im.frustumCulled = false; this.far.add(im);
    const pts: THREE.Vector2[] = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector2(9 + 17 * Math.pow(Math.abs(t - 0.62) / 0.62, 1.6), t * 454)); }
    const tower = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), mat), mast = new THREE.Mesh(new THREE.CylinderGeometry(1, 3.5, 146, 6).translate(0, 454 + 73, 0), mat);
    const T = new THREE.Group(); T.add(tower, mast); T.position.set(-1750, -10, -1950); this.far.add(T);
    this.far.traverse((o) => { o.renderOrder = -150; (o as THREE.Mesh).castShadow = false; }); this.scene.add(this.far);
  }

  /** hour: 0..24 */
  update(hour: number, dt: number, time: number, camPos: THREE.Vector3, focus: THREE.Vector3, sheltered: boolean) {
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
    // 阴影相机按纹素对齐，避免移动时边缘闪动
    const sh = L.shadow.camera, texel = (sh.right - sh.left) / L.shadow.mapSize.x, m = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), inv = m.clone().invert(), q = focus.clone().applyMatrix4(inv);
    q.x = Math.round(q.x / texel) * texel; q.y = Math.round(q.y / texel) * texel; q.applyMatrix4(m); L.target.position.copy(q); L.position.copy(q).addScaledVector(dir, 330); L.target.updateMatrixWorld();
    this.hemi.color.copy(grey(C(a.hemiS, b.hemiS), 0.6)); this.hemi.groundColor.copy(C(a.hemiG, b.hemiG)); this.hemi.intensity = lerp(a.hi, b.hi, t) * (1 + g * 0.35);
    this.exposure = lerp(a.exp, b.exp, t);
    this.fog.color.copy(u.uHor.value).lerp(u.uMid.value, 0.35); this.fog.density = 0.00085 + g * 0.0007 + this.rain * 0.0009;
    const fm = this.far.userData.mat as THREE.MeshBasicMaterial; fm.color.copy(u.uHor.value).lerp(u.uTop.value, 0.42); fm.opacity = 0.62 - g * 0.35; this.far.position.set(camPos.x * 0.85, 0, camPos.z * 0.85);
    this.wet.uWet.value = damp(this.wet.uWet.value, this.rain > 0.3 ? 1 : 0, this.rain > 0.3 ? 0.25 : 0.06, dt);
    this.rainMesh.visible = this.rain > 0.03 && !sheltered; if (this.rainMesh.visible) { const w = this.rainMat.uniforms; w.uTime.value = time; w.uC.value.copy(camPos); w.uA.value = this.rain * (1 - this.night * 0.45); w.uCol.value.copy(u.uHor.value).multiplyScalar(1.15); }
    // 环境反射贴图：光照明显变化时才重算
    const key = `${Math.round(hour * 5)}|${Math.round(this.cloud * 5)}`;
    if (key !== this.envKey) { this.envKey = key; const rt = this.pm.fromScene(this.envScene, 0.02, 0.1, 100); this.scene.environment = rt.texture; this.envRT?.dispose(); this.envRT = rt; }
    this.scene.environmentIntensity = 0.42;
    void this.r;
  }
}

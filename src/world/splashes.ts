import * as THREE from 'three';
import { clamp, makeRng, smooth } from '../util/math';
import { Surf } from './campus';
import { groundNoiseGLSL } from './ground';

const CAPACITY = 192;
const vertex = /* glsl */ `
  attribute vec4 origin, motion;
  uniform float uTime;
  varying vec2 vLocal;
  varying float vFade, vRing;
  ${groundNoiseGLSL}
  void main(){
    float t = uTime - origin.w;
    bool ring = motion.w < 0.;
    if (t < 0. || t >= abs(motion.w)) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    float age = t / abs(motion.w);
    float water = puddle(origin.xz);
    vLocal = position.xy;
    vRing = ring ? 1. : 0.;
    vFade = (1. - age * age) * mix(.42, 1., water);
    vec4 view;
    if (ring) {
      vec3 p = origin.xyz;
      float radius = .05 + motion.x * (1. - pow(1. - age, 2.)) * mix(.66,1.,water);
      p.xz += position.xy * radius;
      view = viewMatrix * vec4(p,1.);
      vFade *= (.22 + water * .28) * (1. - age);
    } else {
      vec3 p = origin.xyz + motion.xyz * t;
      p.y -= 4.905 * t*t;
      view = viewMatrix * vec4(p,1.);
      vec2 dir = (mat3(viewMatrix) * (motion.xyz - vec3(0.,9.81*t,0.))).xy;
      float len = length(dir);
      vec2 axis = dir / max(.001, len);
      float size = mix(.006,.015,fract(origin.w * 13. + motion.y * 19.));
      view.xy += size * (vec2(axis.y,-axis.x) * position.x + axis * position.y * (1. + len * .66));
    }
    gl_Position = projectionMatrix * view;
  }`;
const fragment = /* glsl */ `
  varying vec2 vLocal;
  varying float vFade, vRing;
  uniform float uLight;
  void main(){
    float radius = length(vLocal);
    vec3 color = vec3(.75,.88,1.);
    float alpha;
    if(vRing > .5){
      float wave = min(abs(radius-.83), abs(radius-.59)*1.7);
      alpha = 1. - smoothstep(.016,.053+min(.12, fwidth(radius)),wave);
      color *= mix(.23,1.2,smoothstep(.6,.83,radius));
    } else {
      alpha = (1. - smoothstep(.34,1.,radius)) * .73;
      color *= 1. + vLocal.y * .48;
    }
    gl_FragColor = vec4(color * uLight, alpha * vFade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** 水滴和涟漪在一次绘制中完成。寿命的正负区分两者，只在产生新水花时写实例缓冲。 */
export class Splashes {
  private origin = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private motion = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private clock = { value: 0 };
  private light = { value: 1 };
  private rng = makeRng(823);
  private next = 0;
  private until = -Infinity;
  private tires = [new THREE.Vector3(), new THREE.Vector3()];
  private track = false;
  private feet = 0;
  private strength = 0;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2), geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index); geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('origin', this.origin); geo.setAttribute('motion', this.motion);
    geo.instanceCount = CAPACITY;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: this.clock, uLight: this.light },
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.material.forceSinglePass = true;
    this.mesh.visible = this.mesh.frustumCulled = false;
  }

  step(phase: number) { this.feet |= 1 << (Math.floor(phase / Math.PI) & 1); }
  land() { this.feet = 3; }

  update(time: number, wet: number, night: number, riding: boolean) {
    this.clock.value = time;
    this.light.value = 0.84 - 0.62 * night;
    this.strength = smooth(0.27, 0.93, wet);
    this.mesh.visible = time < this.until;
    if (!riding || !this.strength) this.track = false;
    if (riding || !this.strength) this.feet = 0;
  }

  contact(i: number, p: THREE.Vector3, riding: boolean, speed: number, yaw: number, surface: Surf) {
    if (!this.strength) return;
    let power = this.strength * (0.6 + 0.4 * clamp(Math.abs(speed) / 6));
    if (riding) {
      // 按轮胎实际行程触发，刹停和传送都不会留下水线。
      const tire = this.tires[i], d2 = tire.distanceToSquared(p);
      if (this.track && d2 < 0.25 ** 2) return;
      tire.copy(p);
      const moving = this.track && d2 < 1.6 ** 2 && Math.abs(speed) > 0.8;
      if (i === 1) this.track = true;
      if (!moving) return;
      power *= i ? 0.75 : 1;
    } else {
      if (!(this.feet & (1 << i))) return;
      if (this.feet === 3) power = this.strength;
      this.feet &= ~(1 << i);
    }
    if (surface !== Surf.Pave && surface !== Surf.Road && surface !== Surf.Track && surface !== Surf.Pitch) return;
    const time = this.clock.value, count = Math.ceil(power * (riding ? 7 : 18));
    const rand = this.rng, sx = Math.sin(yaw), sz = Math.cos(yaw);
    this.origin.setXYZW(this.next, p.x, p.y, p.z, time);
    this.motion.setXYZW(this.next, (riding ? 0.22 : 0.38) * power, 0, 0, -0.47);
    this.next = (this.next + 1) % CAPACITY;
    for (let j = 0; j < count; j++) {
      const angle = rand() * Math.PI * 2, radius = 0.03 + rand() * 0.07;
      const x = Math.sin(angle), z = Math.cos(angle);
      const spread = (0.5 + rand() * 1.28) * power, back = riding ? Math.abs(speed) * .24 : .25;
      const vy = (.55 + rand() * (riding ? 1.2 : 1.56)) * power;
      this.origin.setXYZW(this.next, p.x + x * radius, p.y, p.z + z * radius, time);
      this.motion.setXYZW(this.next, x * spread - sx * back, vy, z * spread - sz * back, 2 * vy / 9.81);
      this.next = (this.next + 1) % CAPACITY;
    }
    this.until = time + 0.47;
    this.origin.needsUpdate = this.motion.needsUpdate = true;
    this.mesh.visible = true;
  }
}

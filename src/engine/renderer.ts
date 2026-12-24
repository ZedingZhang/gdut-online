import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { setAnisotropy } from './textures';

export type Quality = 'low' | 'medium' | 'high';
export const QUALITY: Record<Quality, { dpr: number; shadow: number; shadowRange: number; msaa: number; bloom: boolean; reflect: boolean; grass: number; treeRange: number; crowd: number; label: string }> = {
  low: { dpr: 0.85, shadow: 1536, shadowRange: 70, msaa: 0, bloom: false, reflect: false, grass: 0, treeRange: 40, crowd: 26, label: '流畅' },
  medium: { dpr: 1, shadow: 3072, shadowRange: 100, msaa: 4, bloom: true, reflect: true, grass: 0.6, treeRange: 90, crowd: 48, label: '均衡' },
  high: { dpr: 1.5, shadow: 4096, shadowRange: 130, msaa: 4, bloom: true, reflect: true, grass: 1, treeRange: 160, crowd: 72, label: '精细' },
};
/** 收尾调色：轻微暗角 + 饱和度 + 睡觉/转场时的整体淡出 */
const Grade = { uniforms: { tDiffuse: { value: null }, uFade: { value: 0 }, uSat: { value: 1.07 }, uVig: { value: 0.2 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'uniform sampler2D tDiffuse; uniform float uFade, uSat, uVig; varying vec2 v; void main(){ vec3 c = texture2D(tDiffuse, v).rgb; float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, uSat); c = mix(c, c*c*(3.-2.*c), .16); vec2 q = v - .5; c *= 1. - uVig * smoothstep(.25, .85, length(q) * 1.25); gl_FragColor = vec4(c * (1. - uFade), 1.); }' };

export class Engine {
  renderer: THREE.WebGLRenderer; camera = new THREE.PerspectiveCamera(58, 1, 0.08, 6000); quality: Quality = 'high';
  private composer!: EffectComposer; private pass!: RenderPass; private bloom!: UnrealBloomPass; readonly grade: ShaderPass; onResize: (w: number, h: number) => void = () => {};
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    const r = this.renderer; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.info.autoReset = false; setAnisotropy(Math.min(16, r.capabilities.getMaxAnisotropy()));
    this.grade = new ShaderPass(Grade); this.build(); addEventListener('resize', () => this.resize());
  }
  private build() {
    const q = QUALITY[this.quality]; this.composer?.dispose();
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.msaa })); this.pass = new RenderPass(new THREE.Scene(), this.camera); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.65, 1.05); this.bloom.enabled = q.bloom;
    this.composer.addPass(this.pass); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass()); this.composer.addPass(this.grade); this.resize();
  }
  setQuality(q: Quality) { this.quality = q; this.build(); }
  resize() { const w = innerWidth || 1280, h = innerHeight || 720, d = Math.min(devicePixelRatio || 1, QUALITY[this.quality].dpr); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(d); this.composer.setSize(w, h); this.onResize(w * d, h * d); }
  render(scene: THREE.Scene, exposure: number, night: number) { this.renderer.info.reset(); this.renderer.toneMappingExposure = exposure; this.pass.scene = scene; this.bloom.strength = 0.2 + night * 0.14; this.composer.render(); }
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BASKET } from '../game/basketball';

export function basketball() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xe36d26, roughness: 0.82 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vBall;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBall = normal;`);
    shader.fragmentShader = 'varying vec3 vBall;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 b = normalize(vBall);
      float line = min(min(abs(b.y), abs(b.x)), abs(abs(b.x) - .37 - .34*b.z*b.z));
      float aa = max(.002, fwidth(line));
      float seam = 1. - smoothstep(.026-aa*.55, .026+aa*.55, line);
      float grain = sin(b.x*235.) * sin(b.y*235.) * sin(b.z*235.);
      diffuseColor.rgb *= 1. + .14 * grain * (1.-smoothstep(.01,.028,aa));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018,.012,.009), seam);`);
  };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BASKET.ball, 32, 20), mat);
  ball.castShadow = ball.receiveShadow = true;
  return ball;
}

/** 按颜色合并为一个实例网格。篮架局部 +Z 指向球场，原点在端线。 */
export function basketFrame(detail: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const color = new THREE.Color(hex), rgb = new Float32Array(3 * g.attributes.position.count);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    parts.push(g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)));
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, angle = 0) =>
    paint(new THREE.BoxGeometry(w, h, d).rotateX(angle).translate(x, y, z), color);
  const teal = 0x176b70, dark = 0x16454e, white = 0xf2f6f3, red = 0xc22928, orange = 0xff5c18;
  const { offset, height, radius, tube, board } = BASKET;
  const back = offset + board.z, front = back + board.depth / 2;
  const mid = (board.bottom + board.top) / 2, tall = board.top - board.bottom;
  box(0, 0.17, -0.9, 0.96, 0.34, 1.4, dark);
  box(0, 1.77, -0.9, 0.23, 3.1, 0.27, teal);
  box(0, 3.25, 0.08, 0.21, 0.17, 2.2, teal);
  box(0, mid, back, board.width, tall, board.depth, white);
  if (detail) {
    box(0, 1.12, -0.9, 0.35, 1.55, 0.39, 0x216487);
    for (const y of [0.48, 1.74]) box(0, y, -0.9, 0.36, 0.048, 0.4, white);
    for (const s of [-1, 1]) {
      box(0.127 * s, 2.71, -0.17, 0.062, 0.09, 1.82, dark, -0.69);
      box(0.1 * s, 3.49, 0.78, 0.06, 0.072, 0.89, teal, -0.57);
      box(0.1 * s, 3.42, 1.14, 0.09, 0.8, 0.075, dark);
      box(0.28 * s, 3.285, front + 0.002, 0.044, 0.44, 0.005, red);
      box(0.888 * s, mid, back, 0.03, tall, 0.077, dark);
      box(0.85 * s, mid, front + 0.002, 0.032, tall - 0.065, 0.005, red);
      box(0, mid + 0.492 * s, back, 1.78, 0.067, 0.084, dark);
      box(0, mid + 0.44 * s, front + 0.002, 1.67, 0.032, 0.005, red);
    }
    for (const y of [3.065, 3.505]) box(0, y, front + 0.002, 0.604, 0.044, 0.005, red);
    box(0, 3.028, front + 0.018, 0.195, 0.17, 0.03, orange);
    for (const x of [-0.07, 0.07]) {
      for (const y of [2.98, 3.075]) paint(new THREE.CylinderGeometry(0.012, 0.012, 0.015, 6)
        .rotateX(Math.PI / 2).translate(x, y, front + 0.04), dark);
      box(x, 3.005, front + 0.096, 0.012, 0.024, 0.159, orange, -0.55);
    }
    box(0, height - 0.014, front + 0.08, 0.15, 0.023, 0.148, orange);
  }
  paint(new THREE.TorusGeometry(radius, tube, detail ? 8 : 4, detail ? 36 : 12)
    .rotateX(Math.PI / 2).translate(0, height, offset), orange);
  return mergeGeometries(parts);
}

export function basketNet(pulse: { value: THREE.Vector3 }) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  for (let i = -4; i < 17; i++) {
    const x = i * 512 / 12;
    for (const side of [-1, 1]) {
      ctx.moveTo(x, 0);
      for (let j = 1; j <= 7; j++) ctx.lineTo(x + side * j * 512 / 24, j * 256 / 7);
    }
  }
  ctx.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.forceSinglePass = true;
  material.onBeforeCompile = (s) => {
    s.uniforms.uNet = pulse;
    s.vertexShader = 'uniform vec3 uNet;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 center = vec2(0., ${BASKET.offset});
      if (uNet.z < 1. && distance((instanceMatrix * vec4(center.x, 0., center.y, 1.)).xz, uNet.xy) < .1) {
        float t = uNet.z, freeEnd = 1. - uv.y;
        float wave = exp(-4.8*t) * sin(24.*t);
        transformed.xz += (position.xz-center) * .68 * freeEnd * wave;
        transformed.y -= .092 * freeEnd * wave;
        transformed.z -= .14 * freeEnd * exp(-4.*t) * sin(16.*t);
      }`);
  };
  const profile = [0.143, 0.135, 0.14, 0.15, 0.164, 0.185, 0.21, BASKET.radius]
    .map((r, i) => new THREE.Vector2(r, BASKET.height - 0.455 + i * 0.064));
  return { geometry: new THREE.LatheGeometry(profile, 24).translate(0, 0, BASKET.offset), material };
}

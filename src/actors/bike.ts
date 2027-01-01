// 单车模型朝 +z。停放点合并为一张网格，骑行者共用几何体，单独控制前叉、车轮和脚踏。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DOOR_STEP, type Space } from '../world/campus';
import { models, surfaceMaterial } from '../engine/models';

const R = 0.33, REAR = -0.52, FRONT = 0.55, DARK = 0x202329, SIL = 0xbec6cd, W = 0xffffff;
export const HANDLE = { pivot: 0.4, x: 0.235, y: 1.1, z: 0.32 };
export const CRANK = { x: 0.14, y: 0.34, z: -0.05, radius: 0.17 };
export const WHEELBASE = FRONT - REAR;
export const AXLES = [REAR, FRONT] as const;
export const FENDER_RADIUS = R + 0.037 + 0.027;

/** 把两轮投影到门的法线和切线上，沿台阶前沿或侧边滑动。玩家和路人共用。 */
export function keepBikeOffSteps(space: Space, p: { x: number; z: number }, y: number, yaw: number, scale: number) {
  const doors = space.doorsNear?.(p.x, p.z);
  if (!doors) return;
  const sx = Math.sin(yaw), sz = Math.cos(yaw);
  const mid = (AXLES[0] + AXLES[1]) * .5 * scale, half = WHEELBASE * .5 * scale, r = FENDER_RADIUS * scale;
  for (const d of doors) {
    if (Math.abs(d.y - y) > 1.5) continue;
    const x = p.x + sx * mid - d.x, z = p.z + sz * mid - d.z;
    const out = x * d.nx + z * d.nz, side = x * d.nz - z * d.nx;
    if (out < -.5) continue;
    // 双门门厅外还要给刚刚走出门的住户留一个身位。
    const front = d.porch ? d.porch + 1.67 : DOOR_STEP.front;
    const forward = front + r + half * Math.abs(sx * d.nx + sz * d.nz) - out;
    const across = DOOR_STEP.halfWidth + r + half * Math.abs(sx * d.nz - sz * d.nx) - Math.abs(side);
    if (forward <= 0 || across <= 0) continue;
    if (forward <= across) {
      p.x += d.nx * forward; p.z += d.nz * forward;
    } else {
      const shift = side < 0 ? -across : across;
      p.x += d.nz * shift; p.z -= d.nx * shift;
    }
  }
}

type Point = [number, number, number];

function paint(g: THREE.BufferGeometry, col: number) {
  const c = new THREE.Color(col), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
}
function tube(a: Point, b: Point, r: number, col: number, seg = 6) {
  const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), col);
}
const box = (size: Point, at: Point, col: number) => paint(new THREE.BoxGeometry(...size).translate(...at), col);

// 白色顶点代表可换色的车漆，保留轮胎、车筐、金属件和反光片的原色。
export function bikeMaterial(tint = new THREE.Color()) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.32 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uPaint = { value: tint };
    s.vertexShader = 'uniform vec3 uPaint;\n' + s.vertexShader.replace('#include <color_vertex>', `
      vColor = vec4(color, 1.);
      if (all(equal(color, vec3(1.)))) {
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = instanceColor;
        #else
          vColor.rgb = uPaint;
        #endif
      }`);
  };
  return mat;
}

function wheel() {
  const parts = [
    paint(new THREE.TorusGeometry(R - 0.024, 0.024, 7, 32).rotateY(Math.PI / 2), DARK),
    paint(new THREE.TorusGeometry(R - 0.05, 0.01, 5, 28).rotateY(Math.PI / 2), SIL),
    tube([-0.05, 0, 0], [0.05, 0, 0], 0.028, SIL, 8),
    box([0.014, 0.058, 0.025], [0, 0.21, 0], 0xffac19),
  ];
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    parts.push(tube([i % 2 ? 0.032 : -0.032, 0, 0], [0, Math.sin(a) * 0.28, Math.cos(a) * 0.28], 0.0035, SIL, 3));
  }
  return mergeGeometries(parts)!;
}

function fender(z: number, start: number) {
  return paint(new THREE.TorusGeometry(R + 0.037, 0.027, 5, 18, 2.65)
    .rotateZ(start).rotateY(-Math.PI / 2).translate(0, R, z), W);
}

function frame() {
  const hub: Point = [0, CRANK.y, CRANK.z], head: Point = [0, 0.78, HANDLE.pivot];
  const parts = [
    tube(hub, [0, 0.76, -0.17], 0.025, W), tube([0, 0.74, -0.16], [0, 0.89, -0.2], 0.017, SIL),
    tube(hub, [0, 0.42, 0.15], 0.04, W), tube([0, 0.42, 0.15], head, 0.04, W),
    tube([0, 0.55, -0.11], head, 0.014, W), tube([0, 0.71, 0.4], [0, 0.89, 0.4], 0.038, W),
    paint(new THREE.SphereGeometry(1, 12, 6).scale(0.101, 0.039, 0.126).translate(0, 0.89, -0.205), DARK),
    paint(new THREE.SphereGeometry(1, 8, 4).scale(0.045, 0.025, 0.096).translate(0, 0.887, -0.104), DARK),
    tube([-0.096, 0.34, -0.05], [0.096, 0.34, -0.05], 0.035, SIL),
    paint(new THREE.CylinderGeometry(0.085, 0.085, 0.018, 16).rotateZ(Math.PI / 2).translate(-0.076, 0.34, -0.05), DARK),
    tube([-0.076, 0.424, -0.05], [-0.076, 0.38, REAR], 0.012, SIL),
    tube([-0.076, 0.26, -0.05], [-0.076, 0.29, REAR], 0.006, DARK),
    fender(REAR, 0.56), box([0.135, 0.052, 0.04], [0, 0.67, -0.7], DARK),
    box([0.11, 0.036, 0.015], [0, 0.674, -0.725], 0xe52b24),
  ];
  for (const s of [-1, 1]) {
    const axle: Point = [s * 0.055, R, REAR];
    parts.push(tube(axle, hub, 0.015, W), tube(axle, [0, 0.74, -0.16], 0.014, W),
      tube(axle, [s * 0.053, 0.67, -0.7], 0.006, SIL));
  }
  return mergeGeometries(parts)!;
}

function fork() {
  const { pivot, x, y, z } = HANDLE, parts = [
    tube([0, 0.78, pivot], [0, y, pivot], 0.021, SIL), fender(FRONT, -0.2),
    box([0.31, 0.016, 0.22], [0, 0.76, 0.58], DARK),
    box([0.09, 0.05, 0.04], [0, 0.756, 0.696], 0xf5e7bf),
  ];
  for (const s of [-1, 1]) {
    const bend: Point = [s * 0.14, y, z];
    parts.push(tube([0, 0.78, pivot], [s * 0.05, R, FRONT], 0.016, W),
      tube([0, y, pivot], bend, 0.016, SIL), tube(bend, [s * (x + 0.07), y, z], 0.021, DARK),
      tube([s * 0.17, y, z], [s * 0.26, y - 0.037, z + 0.045], 0.008, SIL),
      tube([0, 0.86, pivot], [s * 0.1, 0.76, 0.57], 0.011, DARK));
    // 上宽下窄的金属丝车筐
    for (const h of [0.86, 0.97]) {
      const a = h === 0.97 ? 0.18 : 0.166, b = a - 0.04;
      parts.push(tube([-a, h, 0.58 + s * b], [a, h, 0.58 + s * b], 0.007, DARK, 4),
        tube([s * a, h, 0.58 - b], [s * a, h, 0.58 + b], 0.007, DARK, 4));
    }
    for (let i = -4; i <= 4; i++) {
      const t = i / 4;
      parts.push(tube([t * 0.15, 0.76, 0.58 + s * 0.11], [t * 0.18, 0.97, 0.58 + s * 0.14], 0.004, DARK, 3));
      if (i % 2 === 0) parts.push(tube([s * 0.15, 0.76, 0.58 + t * 0.11], [s * 0.18, 0.97, 0.58 + t * 0.14], 0.004, DARK, 3));
    }
  }
  return mergeGeometries(parts)!.translate(0, 0, -pivot);
}

const wheelGeo = wheel(), bodyGeo = frame(), forkGeo = fork();
const crankGeo = mergeGeometries([1, -1].map((s) => tube([0.093 * s, 0, 0], [0.093 * s, CRANK.radius * s, 0], 0.013, SIL)))!;
const pedalGeo = box([0.105, 0.022, 0.078], [0, 0, 0], DARK);

/** 近景路人共用车架，车轮、曲柄和脚踏按骑手的步相单独实例化。 */
export function riderParts(source = models) {
  const body = source?.CycleFrame ?? bodyGeo;
  const fork = source?.CycleFork ?? forkGeo;
  const frame = mergeGeometries([body, fork.clone().translate(0, 0, HANDLE.pivot)])!;
  return {
    frame, wheel: source?.CycleWheel ?? wheelGeo, crank: source?.CycleCrank ?? crankGeo,
    pedal: source?.CyclePedal ?? pedalGeo, radius: R, material: source ? surfaceMaterial() : bikeMaterial(),
  };
}

export function bikeGeometry() {
  return mergeGeometries([bodyGeo, forkGeo.clone().translate(0, 0, HANDLE.pivot),
    wheelGeo.clone().translate(0, R, REAR), wheelGeo.clone().translate(0, R, FRONT),
    crankGeo.clone().translate(0, CRANK.y, CRANK.z),
    ...[-1, 1].map(s => pedalGeo.clone().translate(s * CRANK.x, CRANK.y + s * CRANK.radius, CRANK.z))])!;
}

/** 停车点和中远景骑行者共用的简化模型 */
export function bikeLodGeometry() {
  const parts = [
    tube([0, 0.34, -0.05], [0, 0.9, -0.2], 0.025, W, 4), tube([0, 0.34, -0.05], [0, 0.8, 0.4], 0.037, W, 4),
    tube([0, R, REAR], [0, 0.34, -0.05], 0.018, W, 4), tube([0, R, REAR], [0, 0.74, -0.16], 0.016, W, 4),
    tube([0, HANDLE.y, 0.4], [0, R, FRONT], 0.02, W, 4), tube([-0.3, HANDLE.y, HANDLE.z], [0.3, HANDLE.y, HANDLE.z], 0.016, DARK, 4),
    box([0.17, 0.06, 0.25], [0, 0.89, -0.2], DARK), box([0.32, 0.2, 0.26], [0, 0.86, 0.58], 0x40444a),
  ];
  for (const z of AXLES) parts.push(paint(new THREE.TorusGeometry(R - 0.024, 0.024, 4, 16).rotateY(Math.PI / 2).translate(0, R, z), DARK));
  return mergeGeometries(parts)!;
}

let distantBike: THREE.BufferGeometry | undefined;
export class RideBike {
  group = new THREE.Group();
  private tint = new THREE.Color();
  private distant?: THREE.Mesh;
  private material = models ? surfaceMaterial(this.tint) : bikeMaterial(this.tint);
  private simpleMaterial?: THREE.MeshStandardMaterial;
  private steering = new THREE.Group();
  private rear: THREE.Mesh;
  private front: THREE.Mesh;
  private crank: THREE.Mesh;
  constructor(color = 0x2f7fd6) {
    const m = this.material;
    this.setColor(color);
    const rim = models?.CycleWheel ?? wheelGeo;
    this.rear = new THREE.Mesh(rim, m); this.rear.position.set(0, R, REAR);
    this.front = new THREE.Mesh(rim, m); this.front.position.set(0, R, FRONT - HANDLE.pivot);
    this.steering.position.z = HANDLE.pivot;
    this.steering.add(new THREE.Mesh(models?.CycleFork ?? forkGeo, m), this.front);
    this.crank = new THREE.Mesh(models?.CycleCrank ?? crankGeo, m); this.crank.position.set(0, CRANK.y, CRANK.z);
    for (const s of [-1, 1]) {
      const pedal = new THREE.Mesh(models?.CyclePedal ?? pedalGeo, m);
      pedal.position.set(s * CRANK.x, s * CRANK.radius, 0); this.crank.add(pedal);
    }
    this.group.add(new THREE.Mesh(models?.CycleFrame ?? bodyGeo, m), this.rear, this.steering, this.crank);
    this.group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  }
  /** 远处只绘制一次，保留车漆与尺寸。近景零件仍跟踪轮相，切回时不会重置。 */
  setDistant(far: boolean) {
    if (!!this.distant?.visible === far) return;
    if (!this.distant) {
      this.simpleMaterial = bikeMaterial(this.tint);
      this.distant = new THREE.Mesh(distantBike ??= bikeLodGeometry(), this.simpleMaterial);
      this.group.add(this.distant);
    }
    for (const part of this.group.children) part.visible = (part === this.distant) === far;
  }
  dispose() {
    this.group.removeFromParent();
    this.material.dispose(); // 车架、前叉和车轮的几何由所有车共用
    this.simpleMaterial?.dispose();
  }
  setColor(c: number) { this.tint.set(c); }
  spin(dist: number, phase: number, steer = 0) {
    this.steering.rotation.y = steer;
    this.rear.rotation.x += dist / R;
    this.front.rotation.x += dist / (R * Math.cos(steer));
    this.crank.rotation.x = phase;
    for (const pedal of this.crank.children) pedal.rotation.x = -phase;
  }
}

import * as THREE from 'three';
import { Mesher } from './geo';
import { DOOR_STEP, type Door } from './campus';

// 入口只有一套模型。沿本地 +z 看向门外，玻璃后方是带透视的门厅。
const paint = 0x46535b, steel = 0xb3b7b7, sill = 0xd0ccc3, edge = 0x202b34, trim = 0xbd945e;
const METAL = 1, GLASS = 2, LIGHT = 3;
export function entranceGeometry() {
  const m = new Mesher().attr('color', 3).attr('finish', 1), c = new THREE.Color();
  const fill = (start: number, col: number, finish: number) => {
    c.set(col);
    for (let i = start; i < m.count; i++) {
      m.ex('color', c.r, c.g, c.b);
      m.ex('finish', finish);
    }
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, col: number, finish = METAL) => {
    const start = m.count;
    m.box(x, z, y, y + h, w, d, 0, 1, true);
    fill(start, col, finish);
  };
  const panel = (x: number, y: number, z: number, w: number, h: number, col: number, finish = 0) => {
    const a = x - w / 2, b = x + w / 2;
    fill(m.quad([a, y, z], [b, y, z], [b, y + h, z], [a, y + h, z], [0, 0, 1]), col, finish);
  };
  // 门槛压条和防滑嵌条均在通行高度以下。
  const { halfWidth, front, back } = DOOR_STEP;
  box(0, 0, (front + back) / 2, 2 * halfWidth, 0.062, front - back, sill, 0);
  for (const z of [1.42, 1.51, 1.6]) box(0, 0.061, z, 3.71, 0.005, 0.034, 0x77736b, 0);
  box(0, 0.06, 0.22, 2.75, 0.016, 0.12, steel);
  panel(0, 0.11, 0.131, 2.57, 2.48, 0x466277, GLASS);
  box(0, 0.06, 0.153, 0.069, 2.57, 0.091, edge);
  for (const h of [0.238, 2.16, 2.536]) box(0, h, 0.145, 2.57, 0.065, 0.084, paint);
  box(0, 2.591, 0.146, 2.82, 0.109, 0.27, paint);
  for (const s of [-1, 1]) {
    box(s * 1.298, 0.06, 0.128, 0.104, 2.54, 0.182, paint);
    box(s * 1.412, 0.06, 0.141, 0.119, 2.68, 0.32, sill, 0);
    box(s * 1.415, 0.06, 0.154, 0.14, 0.24, 0.357, 0x716e66, 0);
    box(s * 0.642, 0.075, 0.144, 1.203, 0.169, 0.057, 0x788892);
    box(s * 0.642, 1.215, 0.139, 1.203, 0.072, 0.012, 0xe0e5e1, 0);
    panel(s * 0.642, 1.16, 0.143, 1.203, 0.021, 0xc03638);
    for (let i = 0; i < 5; i++) panel(s * (0.414 + i * 0.124), 1.237, 0.15, 0.065, 0.024, 0x62747d);
    for (const h of [0.27, 1.26, 1.97]) box(s * 1.237, h, 0.201, 0.052, 0.135, 0.063, steel);
    for (const h of [0.827, 1.56]) box(s * 0.182, h, 0.211, 0.066, 0.052, 0.156, paint);
    box(s * 0.182, 0.715, 0.291, 0.042, 1.027, 0.047, steel);
    box(s * 0.182, 0.853, 0.291, 0.046, 0.685, 0.051, trim);
    box(s * 1.067, 2.058, 0.195, 0.293, 0.087, 0.079, steel);
  }
  // 金属包边、连续底板、肋梁、灯槽和滴水边。
  box(0, 2.771, 0.91, 4.88, 0.196, 1.88, 0x383f43);
  box(0, 2.962, 0.92, 4.98, 0.064, 1.953, sill, 0);
  box(0, 2.795, 1.859, 4.87, 0.035, 0.033, trim);
  for (const x of [-2.24, -1.4, 0, 1.4, 2.24]) box(x, 2.672, 0.847, 0.115, 0.103, 1.685, paint);
  for (const x of [-1.82, -0.72, 0.72, 1.82]) {
    box(x, 2.735, 1.586, 0.68, 0.051, 0.185, edge);
    box(x, 2.724, 1.587, 0.63, 0.018, 0.108, 0xffedd2, LIGHT);
  }
  // 带压边的公告栏，内嵌几张不同尺寸的纸页。
  box(1.951, 0.702, 0.172, 0.921, 1.456, 0.166, paint);
  panel(1.951, 0.753, 0.259, 0.811, 1.118, 0x797673);
  for (const [x, y, w, h, col] of [[1.768, 1.378, 0.35, 0.43, 0xf9f3e9], [2.151, 1.332, 0.296, 0.446, 0xd8e8e9],
    [1.811, 0.862, 0.396, 0.453, 0xeee6ca], [2.188, 0.881, 0.257, 0.304, 0xf7f3eb]]) {
    panel(x, y, 0.264, w, h, col);
    panel(x, y + h * 0.79, 0.267, w * 0.77, 0.039, x < 2 ? 0x9a3c40 : 0x476884);
    for (let i = 1; i <= 4; i++) panel(x, y + h * i * 0.147, 0.267, w * 0.71, 0.014, 0x839092);
  }
  return m.build();
}

function entryMaterial(night: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = shader => {
    shader.uniforms.uDoorNight = night;
    const attrs = 'varying vec3 vEntryP, vEntryView; flat varying float vFinish;';
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float finish; ' + attrs)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFinish = finish; vEntryP = position;
        mat4 entry = modelMatrix * instanceMatrix;
        vEntryView = transpose(mat3(entry)) * (cameraPosition - entry[3].xyz) - position;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDoorNight; ' + attrs)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish < .5 ? .82 : vFinish < 1.5 ? .47 : .21;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish > .5 && vFinish < 1.5 ? .39 : .04;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vFinish > 2.5) {
          totalEmissiveRadiance = vec3(1.,.739,.434) * uDoorNight * 2.1;
        } else if (vFinish > 1.5) {
          vec3 V = normalize(vEntryView);
          vec2 hall = vEntryP.xy - V.xy * (2.78 / max(.21, V.z));
          vec2 cell = abs(fract(hall * vec2(.368,.40)) - .5);
          float opening = (1. - smoothstep(.39,.42,cell.x)) * (1. - smoothstep(.34,.37,cell.y));
          float beam = 1. - smoothstep(.025,.05,abs(hall.y - 2.39));
          float shade = .65 + .35 * smoothstep(.02,.75,vEntryP.y);
          float sky = smoothstep(-.25,.12,-V.y);
          float rim = pow(1. - max(.0,V.z), 3.);
          float horizon = .22 + .52 * sky + rim * .32;
          vec3 outdoor = vec3(.068,.134,.176) * horizon + vec3(.043,.053,.059) * opening;
          vec3 lobby = vec3(.99,.729,.421) * (.19 + .11 * opening + .34 * beam + .13 * smoothstep(.54,2.29,hall.y));
          totalEmissiveRadiance = mix(outdoor, lobby, uDoorNight) * shade;
          diffuseColor.rgb *= .69 - uDoorNight * .26;
        }`);
  };
  return m;
}

export class Entrances {
  mesh: THREE.InstancedMesh;
  private frustum = new THREE.Frustum();
  private bounds = new THREE.Sphere(new THREE.Vector3(), 3.45);
  private matrix = new THREE.Matrix4();
  private lastView = new THREE.Matrix4();
  private night = { value: 0 };
  constructor(private doors: Door[]) {
    const m = this.mesh = new THREE.InstancedMesh(entranceGeometry(), entryMaterial(this.night), doors.length);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
  }
  update(cam: THREE.Camera, on: number) {
    this.night.value = on;
    const view = this.matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.lastView.equals(view)) return;
    this.lastView.copy(view);
    this.frustum.setFromProjectionMatrix(view);
    const m = this.mesh;
    m.count = 0;
    for (const { x, y, z, nx, nz } of this.doors) {
      const dx = cam.position.x - x, dz = cam.position.z - z;
      if (dx * dx + dz * dz > 190 ** 2 || dx * nx + dz * nz < -3) continue;
      this.bounds.center.set(x + nx * 0.85, y + 1.5, z + nz * 0.85);
      if (!this.frustum.intersectsSphere(this.bounds)) continue;
      this.matrix.set(nz, 0, nx, x, 0, 1, 0, y, -nx, 0, nz, z, 0, 0, 0, 1);
      m.setMatrixAt(m.count++, this.matrix);
    }
    m.visible = m.count > 0;
    if (!m.visible) return;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, m.count * 16);
    m.instanceMatrix.needsUpdate = true;
  }
}

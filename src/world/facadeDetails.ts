// 只在近景补充能形成剪影和投影的构件。远景、倒影继续用整面墙的程序材质。
import * as THREE from 'three';
import type { Building, Campus } from './campus';
import { Mesher, outward, type Edge } from './geo';
import type { Quality } from '../engine/renderer';

type Part = 'teaching' | 'dorm' | 'rail' | 'canteen';
const widths: Record<Part, number> = { teaching: 4.2, dorm: 3.6, rail: 3.6, canteen: 5 };
const distance: Record<Quality, number> = { high: 82, medium: 58, low: 32 };
const aluminum = 0xbfc4c5, graphite = 0x4b5860, stone = 0xe7e1d3, brass = 0xc49856;

function moduleGeometry(kind: Part) {
  const m = new Mesher().attr('color', 3), color = new THREE.Color();
  // 原点在左下角，+z 指向墙外。
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number) => {
    const start = m.count;
    m.box(x, z, y, y + h, w, d, 0, 1, true);
    color.set(tint);
    for (let i = start; i < m.count; i++) m.ex('color', color.r, color.g, color.b);
  };
  if (kind === 'rail') {
    // 沿挑板轮廓排列，包含短边和转角。
    for (const x of [0.05, 1.2, 2.4]) box(x, 0.76, -0.07, 0.055, 0.32, 0.055, graphite);
    box(1.8, 0.865, -0.07, 3.6, 0.035, 0.04, brass);
    box(1.8, 0.74, -0.065, 3.6, 0.066, 0.195, stone);
    box(0.05, -0.15, 0.01, 0.06, 0.89, 0.045, 0x904e38);
  } else if (kind === 'dorm') {
    // 落水管及箍圈、门牌、金属窗台，门上方留出换气格栅。
    box(0.135, 0, 0.075, 0.105, 3.3, 0.11, aluminum);
    for (const y of [0.46, 2.66]) box(0.135, y, 0.07, 0.136, 0.075, 0.16, graphite);
    box(1.43, 1.63, 0.035, 0.22, 0.14, 0.08, 0x315a70);
    box(1.43, 1.68, 0.08, 0.14, 0.032, 0.02, stone);
    box(2.42, 0.92, 0.1, 1.83, 0.095, 0.245, aluminum);
    box(2.42, 2.45, 0.14, 1.83, 0.07, 0.32, stone);
    box(0.81, 2.66, 0.08, 1.03, 0.39, 0.225, stone);
    box(0.74, 2.705, 0.202, 0.78, 0.3, 0.024, graphite);
    for (let i = 0; i < 4; i++) box(0.74, 2.73 + i * 0.074, 0.23, 0.76, 0.025, 0.05, aluminum);
  } else {
    const school = kind === 'teaching', w = widths[kind], a = school ? 0.16 : 0.34;
    const y = school ? 1.02 : 0.45, top = school ? 3.45 : 3.7, mid = school ? 2.68 : 2.38;
    box(w / 2, y - 0.109, 0.112, w - 2 * a + 0.15, 0.115, 0.27, stone);
    box(w / 2, y - 0.04, 0.237, w - 2 * a + 0.16, 0.04, 0.05, graphite);
    box(w / 2, mid - 0.035, 0.056, w - 2 * a, 0.07, 0.135, graphite);
    box(w / 2, y, 0.064, 0.085, top - y, 0.15, aluminum);
    for (const x of [a, w - a]) {
      box(x, y, 0.1, 0.095, top - y, 0.235, stone);
      box(x, top - 0.41, 0.265, 0.07, 0.42, 0.55, graphite);
    }
    // 悬挑遮阳板，两道窄叶片之间保留透光缝隙。
    box(w / 2, top, 0.115, w - 2 * a + 0.18, 0.075, 0.27, graphite);
    for (const z of [0.35, 0.555]) box(w / 2, top - z * 0.12, z, w - 2 * a + 0.18, 0.075, 0.158, school ? aluminum : brass);
  }
  return m.build();
}

interface Bay {
  x: number; z: number; nx: number; nz: number; width: number;
  bottom: number; height: number; floors: number;
}
class Bays {
  private bays: Bay[] = [];
  private capacity = 0;
  private mesh!: THREE.InstancedMesh;
  private matrix = new THREE.Matrix4();
  private bounds = new THREE.Sphere(new THREE.Vector3(), 5);
  constructor(private kind: Part) {}
  add(b: Building, e: Edge, y0: number, y1: number) {
    const rail = this.kind === 'rail';
    if (e.L < (rail ? 1 : this.kind === 'dorm' ? 24 : 3)) return;
    const nominal = widths[this.kind], count = Math.round(e.L / nominal) || 1, w = e.L / count;
    const height = b.fh, top = Math.floor((y1 + 0.01) / height) * height;
    for (let i = 0; i < count; i++) {
      const x = e.ax + e.nz * w * i, z = e.az - e.nx * w * i;
      const cx = x + e.nz * w * 0.5, cz = z - e.nx * w * 0.5;
      let bottom = Math.ceil((y0 - 0.01) / height) * height;
      if (!rail && b.doors.some(d => Math.abs(d.y - bottom) < 1 && (d.x - cx) ** 2 + (d.z - cz) ** 2 < (w * 0.5 + 1.65) ** 2)) bottom += height;
      const floors = Math.round((top - bottom) / height);
      if (floors < 1) continue;
      this.bays.push({ x, z, nx: e.nx, nz: e.nz, width: w / nominal, bottom, height, floors });
      this.capacity += floors;
    }
  }
  build(group: THREE.Group, material: THREE.Material) {
    const m = this.mesh = new THREE.InstancedMesh(moduleGeometry(this.kind), material, this.capacity);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false; m.visible = false;
    group.add(m);
  }
  update(cam: THREE.Vector3, frustum: THREE.Frustum, range: number) {
    const m = this.mesh, bounds = this.bounds;
    m.count = 0;
    for (const b of this.bays) {
      const w = b.width * widths[this.kind] * 0.5;
      const cx = b.x + b.nz * w, cz = b.z - b.nx * w;
      const dx = cam.x - cx, dz = cam.z - cz, dist2 = dx * dx + dz * dz;
      if (dist2 > range * range || dx * b.nx + dz * b.nz < -2) continue;
      // 在距离阈值之前将附墙件逐步收回，栏杆沿挑板布置，不能向墙内平移。
      const inset = this.kind === 'rail' ? 0 : Math.max(0, Math.sqrt(dist2) - range + 9) * 0.075;
      for (let i = 0; i < b.floors; i++) {
        const y = b.bottom + b.height * i;
        bounds.center.set(cx, y + b.height * 0.5, cz);
        if (!frustum.intersectsSphere(bounds)) continue;
        const { nx, nz, width } = b;
        this.matrix.set(nz * width, 0, nx, b.x - nx * inset, 0, 1, 0, y, -nx * width, 0, nz, b.z - nz * inset, 0, 0, 0, 1);
        m.setMatrixAt(m.count++, this.matrix);
      }
    }
    m.visible = m.count > 0;
    if (m.visible) {
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
    }
  }
}

export class FacadeDetails {
  group = new THREE.Group();
  private sets = { teaching: new Bays('teaching'), canteen: new Bays('canteen'), dorm: new Bays('dorm'), rail: new Bays('rail') };
  private batches = Object.values(this.sets);
  private view = new THREE.Matrix4();
  private projected = new THREE.Matrix4();
  private frustum = new THREE.Frustum();
  private range = 0;
  constructor(c: Campus) {
    for (const b of c.buildings) {
      if (!b.campus) continue;
      const set = b.kind === 'teach' || b.kind === 'eng' ? this.sets.teaching :
        b.kind === 'dorm' ? this.sets.dorm : b.kind === 'canteen' ? this.sets.canteen : null;
      if (!set) continue;
      for (const slab of b.slabs) for (const poly of slab.polys) poly.forEach((ring, i) => {
        for (const e of outward(ring, i > 0)) set.add(b, e, slab.y0, slab.y1);
      });
      if (b.kind === 'dorm' && b.ledge) for (const poly of b.ledge) poly.forEach((ring, i) => {
        for (const e of outward(ring, i > 0)) this.sets.rail.add(b, e, b.fh, b.h);
      });
    }
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.13 });
    for (const set of this.batches) set.build(this.group, material);
  }
  update(cam: THREE.Camera, quality: Quality) {
    const matrix = this.view;
    const range = distance[quality];
    const view = this.projected.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.range === range && matrix.equals(view)) return;
    this.range = range; matrix.copy(view);
    this.frustum.setFromProjectionMatrix(view);
    for (const set of this.batches) set.update(cam.position, this.frustum, range);
  }
}

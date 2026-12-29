// 只在近景补充能形成剪影和投影的构件。远景、倒影继续用整面墙的程序材质。
import * as THREE from 'three';
import type { Building, Campus } from './campus';
import { Mesher, outward, type Edge } from './geo';
import type { Quality } from '../engine/renderer';
import { hash2 } from '../util/math';
import { balcony, bayCount, openBay, BAY } from './dormPlan';
import { PIPE, RAIL_BARS, RAIL_POSTS, railRadius } from './dorms';
import { facadeTrim, type Trim } from './facadeTrim';
import { flatBalcony, flatBays, hasBalconies } from './apartments';

type Part = 'teaching' | 'dorm' | 'rail' | 'canteen' | 'apart';
const widths: Record<Part, number> = { teaching: 4.2, dorm: BAY, rail: BAY, canteen: 5, apart: 3.8 };
const anchors: Record<Trim, [number, number, number]> = {
  awning: [2.65, 3.38, .073], louver: [.65, 1.82, 0], condenser: [2.83, 2.31, 0],
  shirts: [1.38, 2.52, .68], trousers: [1.38, 2.52, .68],
  flowers: [.73, .8, -.03], linen: [2.72, 1.1, -.07],
  ledge: [3.8, 1, 0], cage: [1.9, 1.7, 0], downpipe: [.12, 2.4, 0],
};
const distance: Record<Quality, number> = { high: 82, medium: 58, low: 32 };
const aluminum = 0xbfc4c5, graphite = 0x4b5860, stone = 0xe7e1d3, brass = 0xc49856;
const cloth = [0xf0d1b4, 0x7499be, 0xe2b85f, 0xbe5750, 0x9bb7a2, 0xe9e5e0, 0x74758f].map(tint => new THREE.Color(tint));

function moduleGeometry(kind: Part) {
  const m = new Mesher().attr('color', 3), color = new THREE.Color();
  // 原点在左下角，+z 指向墙外。
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number) => {
    const start = m.count;
    // 紧贴墙的背面和通长构件的拼接面不用生成，外挑栏杆则保留两侧。
    m.box(x, z, y, y + h, w, d, 0, 1, true, {
      back: kind !== 'rail' && z <= d / 2,
      ends: kind === 'rail' && w === widths.rail,
    });
    color.set(tint);
    for (let i = start; i < m.count; i++) m.ex('color', color.r, color.g, color.b);
  };
  if (kind === 'rail') {
    color.setHex(PIPE);
    for (const h of RAIL_BARS) {
      const start = m.count;
      m.rod([0, h, -.07], [BAY, h, -.07], railRadius(h), 6);
      for (let i = start; i < m.count; i++) m.ex('color', color.r, color.g, color.b);
    }
    for (const x of RAIL_POSTS) {
      box(x, .08, -.07, .064, 1.04, .067, PIPE);
      box(x, .09, -.07, .103, .064, .112, graphite);
    }
    box(1.8, .072, -.045, 3.6, .041, .148, 0xd6d1bf);
    box(1.8, -.364, -.035, 3.6, .034, .112, 0xb2917f);
  } else if (kind === 'dorm') {
    // 门框、落水管、管箍与吊装晾衣杆。机位避开门扇，衣架悬在杆上。
    for (const x of [.29, 2.47]) box(x, .1, .045, .066, 2.56, .11, graphite);
    box(1.38, 2.62, .04, 2.24, .07, .114, graphite);
    box(3.37, .09, .15, .108, 2.86, .11, 0xc8c8bf);
    for (const y of [.45, 2.55]) box(3.37, y, .109, .143, .056, .227, graphite);
    box(1.38, 2.496, .68, 2.45, .044, .045, aluminum);
    for (const x of [.35, 2.4]) box(x, 2.52, .68, .03, .435, .03, aluminum);
  } else if (kind === 'apart') {
    // 窗套、外挑窗台、窗楣和推拉窗的铝框
    box(1.9, .82, .09, 2.62, .11, .24, stone);
    box(1.9, 2.67, .15, 2.72, .09, .36, stone);
    for (const x of [.655, 3.145]) box(x, .93, .045, .09, 1.74, .15, stone);
    for (const x of [.72, 1.87, 3.08]) box(x, .95, .012, .05, 1.7, .05, aluminum);
    for (const y of [.95, 2.6]) box(1.9, y, .012, 2.4, .05, .05, aluminum);
  } else {
    const school = kind === 'teaching', w = widths[kind], a = school ? 0.16 : 0.34;
    const y = school ? 1.02 : 0.45, top = school ? 3.45 : 3.7, mid = school ? 2.68 : 2.38;
    box(w / 2, y - 0.109, 0.112, w - 2 * a + 0.15, 0.115, 0.27, stone);
    box(w / 2, y - 0.04, 0.237, w - 2 * a + 0.16, 0.04, 0.05, graphite);
    box(w / 2, mid - 0.035, 0.056, w - 2 * a, 0.07, 0.135, graphite);
    box(w / 2, y, 0.064, 0.085, top - y, 0.15, aluminum);
    for (const x of [w / 4, w * 0.75]) box(x, y, 0.026, 0.045, top - y, 0.067, aluminum);
    for (const x of [a, w - a]) {
      box(x, y, 0.1, 0.095, top - y, 0.235, stone);
      box(x, top - 0.177, 0.265, 0.07, 0.187, 0.635, graphite);
    }
    // 悬挑遮阳板，两道窄叶片之间保留透光缝隙。
    box(w / 2, top, 0.115, w - 2 * a + 0.18, 0.075, 0.27, graphite);
    for (const z of [0.35, 0.555]) box(w / 2, top - z * 0.12, z, w - 2 * a + 0.18, 0.075, 0.158, school ? aluminum : brass);
  }
  return m.build();
}

const tileSize = 48, margin = 10;
interface Bay {
  cx: number; cz: number;
  x: number; z: number; nx: number; nz: number; width: number;
  bottom: number; height: number; floors: number; seed: number;
  /** 公寓：阳台开间没有窗套，只晾衣物；ledge 表示右侧窗间墙放得下外机 */ bare?: boolean; ledge?: boolean;
}

class Batch {
  mesh: THREE.InstancedMesh;
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, group: THREE.Group, capacity: number, shadow = false) {
    const m = this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = shadow; m.receiveShadow = true;
    m.frustumCulled = false; m.visible = false; m.count = 0;
    group.add(m);
  }
  add(matrix: THREE.Matrix4, color?: THREE.Color) {
    const m = this.mesh;
    if (color) m.setColorAt(m.count, color);
    m.setMatrixAt(m.count++, matrix);
  }
  finish() {
    const m = this.mesh;
    m.visible = m.count > 0;
    if (!m.visible) return;
    for (const attr of [m.instanceMatrix, m.instanceColor]) {
      if (!attr) continue;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, m.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}

class Bays {
  private tiles = new Map<string, Bay[]>();
  private nearby: Bay[] = [];
  private origin = new THREE.Vector3();
  private range = 0;
  private capacity = 0;
  private base!: Batch;
  private extras: Partial<Record<Trim, Batch>> = {};
  private batches: Batch[] = [];
  private matrix = new THREE.Matrix4();
  private scale = new THREE.Vector3();
  private bounds = new THREE.Sphere(new THREE.Vector3(), 4.2);
  constructor(private kind: Part) {}
  add(b: Building, e: Edge, y0: number, y1: number) {
    const rail = this.kind === 'rail';
    const dorm = this.kind === 'dorm';
    if (dorm ? !balcony(e) : e.L < (rail ? 1 : 3)) return;
    const nominal = widths[this.kind], flat = this.kind === 'apart', count = dorm ? bayCount(e.L) : flat ? flatBays(e.L) : Math.round(e.L / nominal) || 1, w = e.L / count;
    const height = b.fh, top = Math.floor((y1 + 0.01) / height) * height;
    for (let i = 0; i < count; i++) {
      if (dorm && !openBay(i)) continue;
      const x = e.ax + e.nz * w * i, z = e.az - e.nx * w * i;
      const cx = x + e.nz * w * 0.5, cz = z - e.nx * w * 0.5;
      let bottom = Math.ceil((y0 - 0.01) / height) * height;
      if (!rail && b.doors.some(d => Math.abs(d.y - bottom) < 1 && (d.x - cx) ** 2 + (d.z - cz) ** 2 < (w * 0.5 + 1.65) ** 2)) bottom += height;
      const balconies = flat && hasBalconies(b), bare = balconies && flatBalcony(e.L, i);
      if (bare) bottom = Math.max(bottom, height);
      const floors = Math.round((top - bottom) / height);
      if (floors < 1) continue;
      const seed = Math.floor(hash2(cx * 16, cz * 16) * 1000000);
      const key = Math.floor(cx / tileSize) + ',' + Math.floor(cz / tileSize);
      let tile = this.tiles.get(key);
      if (!tile) this.tiles.set(key, tile = []);
      tile.push({ x, z, cx, cz, nx: e.nx, nz: e.nz, width: w / nominal, bottom, height, floors, seed, bare,
        ledge: flat && i < count - 1 && !(balconies && (flatBalcony(e.L, i) || flatBalcony(e.L, i + 1))) });
      this.capacity += floors;
    }
  }
  private trim(b: Bay, i: number): Trim | undefined {
    const k = hash2(b.seed, i);
    if (this.kind === 'teaching') return k < 0.24 ? 'awning' : k > 0.86 ? 'louver' : undefined;
    if (this.kind === 'dorm') return k < 0.69 ? 'condenser' : undefined;
    if (this.kind === 'apart') return b.ledge && k < .8 ? 'ledge' : undefined;
    if (this.kind === 'canteen') return hash2(b.seed, 71) < .42 ? 'downpipe' : undefined;
    if (this.kind === 'rail' && b.width > 0.72) return k < 0.045 ? 'flowers' : k > 0.9 ? 'linen' : undefined;
    return undefined;
  }
  private laundry(b: Bay, i: number): Trim | undefined {
    if (this.kind === 'apart') {
      const k = hash2(b.seed, i + 35);
      return b.bare ? k < .34 ? 'shirts' : k < .6 ? 'trousers' : undefined : k < .3 ? 'cage' : undefined;
    }
    if (this.kind !== 'dorm') return;
    const k = hash2(b.seed, i + 35);
    return k < .42 ? 'shirts' : k < .74 ? 'trousers' : undefined;
  }
  build(group: THREE.Group, material: THREE.Material) {
    this.base = new Batch(moduleGeometry(this.kind), material, group, this.capacity, this.kind !== 'rail');
    this.batches.push(this.base);
    const counts = new Map<Trim, number>();
    for (const tile of this.tiles.values()) for (const b of tile) for (let i = 0; i < b.floors; i++) {
      for (const kind of [this.trim(b, i), this.laundry(b, i)]) {
        if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1);
      }
    }
    for (const [kind, count] of counts) {
      const batch = new Batch(facadeTrim(kind), material, group, count);
      batch.mesh.name = kind;
      this.batches.push(batch);
      this.extras[kind] = batch;
    }
  }
  // 按开间中心分区。近景候选留有移动余量，转头和短距离行走时只做精确视锥和距离测试。
  private select(cam: THREE.Vector3, range: number) {
    if (range === this.range && (cam.x - this.origin.x) ** 2 + (cam.z - this.origin.z) ** 2 <= margin * margin) return;
    this.range = range;
    this.origin.copy(cam);
    this.nearby.length = 0;
    const r = range + margin;
    const x1 = Math.floor((cam.x + r) / tileSize), z1 = Math.floor((cam.z + r) / tileSize);
    for (let x = Math.floor((cam.x - r) / tileSize); x <= x1; x++) {
      for (let z = Math.floor((cam.z - r) / tileSize); z <= z1; z++) {
        const tile = this.tiles.get(x + ',' + z);
        if (tile) for (const b of tile) this.nearby.push(b);
      }
    }
  }
  update(cam: THREE.Vector3, frustum: THREE.Frustum, range: number) {
    const bounds = this.bounds, rail = this.kind === 'rail', range2 = range * range;
    const trimRange = this.kind === 'dorm' || this.kind === 'apart' ? range - 9 : Math.min(40, range * .56);
    for (const batch of this.batches) batch.mesh.count = 0;
    this.select(cam, range);
    for (const b of this.nearby) {
      const { cx, cz } = b;
      const dx = cam.x - cx, dz = cam.z - cz, dist2 = dx * dx + dz * dz;
      if (dist2 > range2 || dx * b.nx + dz * b.nz < -2) continue;
      const { nx, nz, width } = b;
      for (let i = 0; i < b.floors; i++) {
        const y = b.bottom + b.height * i, cy = y + (rail ? 0.56 : b.height * 0.5);
        const d2 = dist2 + (cam.y - cy) ** 2;
        if (d2 > range2) continue;
        bounds.center.set(cx, cy, cz);
        if (!frustum.intersectsSphere(bounds)) continue;
        // 在距离阈值之前将附墙件逐步收回，栏杆沿挑板布置，不能向墙内平移。
        const d = Math.sqrt(d2), inset = rail ? 0 : Math.max(0, d - range + 9) * 0.075;
        this.matrix.set(nz * width, 0, nx, b.x - nx * inset, 0, 1, 0, y, -nx * width, 0, nz, b.z - nz * inset, 0, 0, 0, 1);
        if (!b.bare) this.base.add(this.matrix);
        if (d >= trimRange) continue;
        const kind = this.trim(b, i), clothes = this.laundry(b, i);
        const size = Math.min(1, (trimRange - d) / 4);
        if (kind) this.attach(kind, b, i, y, size);
        if (clothes) this.attach(clothes, b, i, y, size);
      }
    }
    for (const batch of this.batches) batch.finish();
  }
  // 各附件围绕自己的挂点收起，同一开间可以同时挂空调和衣物。
  private attach(kind: Trim, b: Bay, i: number, y: number, size: number) {
    const { nx, nz, width } = b, [tx, ty, tz] = anchors[kind];
    const laundry = kind === 'shirts' || kind === 'trousers';
    const shift = laundry ? (hash2(b.seed, i + 29) - .5) * .33 : 0;
    const drop = laundry ? size * (.74 + hash2(b.seed, i + 42) * .48) : size;
    const x = (tx * (1 - size) + shift) * width, z = tz * (1 - size);
    this.matrix.set(nz * width, 0, nx, b.x + nz * x + nx * z, 0, 1, 0, y + ty * (1 - drop),
      -nx * width, 0, nz, b.z - nx * x + nz * z, 0, 0, 0, 1);
    if (size < 1 || laundry) this.matrix.scale(this.scale.set(size, drop, size));
    const tint = laundry || kind === 'linen' ? cloth[Math.floor(hash2(b.seed, i + 13) * cloth.length)] : undefined;
    this.extras[kind]!.add(this.matrix, tint);
  }
}

export class FacadeDetails {
  group = new THREE.Group();
  private sets = { teaching: new Bays('teaching'), canteen: new Bays('canteen'), apart: new Bays('apart'), dorm: new Bays('dorm'), rail: new Bays('rail') };
  private batches = Object.values(this.sets);
  private view = new THREE.Matrix4();
  private projected = new THREE.Matrix4();
  private frustum = new THREE.Frustum();
  private range = 0;
  constructor(c: Campus) {
    for (const b of c.buildings) {
      if (!b.campus) continue;
      if (b.dorm) {
        for (const [r] of b.dorm.upper) for (const e of outward(r, false)) this.sets.dorm.add(b, e, b.fh, b.h);
        for (const [r] of b.dorm.deck) for (const e of outward(r, false)) this.sets.rail.add(b, e, b.fh, b.h);
        continue;
      }
      const set = b.kind === 'teach' || b.kind === 'eng' ? this.sets.teaching :
        b.kind === 'canteen' ? this.sets.canteen : b.kind === 'apart' ? this.sets.apart : null;
      if (!set) continue;
      for (const slab of b.slabs) for (const poly of slab.polys) poly.forEach((ring, i) => {
        for (const e of outward(ring, i > 0)) set.add(b, e, slab.y0, slab.y1);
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
    for (const set of this.batches) {
      // 远处已有镂空横栏，先省下重复圆管。低画质仍能看清对面楼上的空调和衣物。
      const reach = set === this.sets.rail ? range * .75 : set === this.sets.dorm ? Math.max(46, range) : range;
      set.update(cam.position, this.frustum, reach);
    }
  }
}

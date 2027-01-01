// 场景道具：路灯、长椅、大门格栅与校名石、建筑门牌、地铁口与雨棚、球场设施、单车停放点。
import * as THREE from 'three';
import { models, surfaceMaterial } from '../engine/models';
import { Gate } from './gate';
import { avenueSeats } from './landmarks';
import { canopyHeight, Surf, type Campus } from './campus';
import { paveStops } from './residentStops';
import { buildRacks, PARK_HEIGHT, SLOT_WIDTH, type Rack } from './parking';
import { approachLamps, grade, LIGHT_ROWS, LIGHT_Z, lower, onBridge, SOFFIT, streetLights, underBridge } from './crossing';
import { ColoredMesher, Mesher, outward } from './geo';
import { Entrances } from './entrances';
import type { Court } from './ground';
import { BASKET, type Hoop } from '../game/basketball';
import { basketFrame, basketNet } from './basket';
import { hash2 } from '../util/math';
import { bikeGeometry, bikeLodGeometry, bikeMaterial } from '../actors/bike';
import * as T from '../engine/textures';

export interface Bench { x: number; z: number; y: number; rot: number }
export type { Hoop };

export class Props {
  group = new THREE.Group(); benches: Bench[] = []; racks: Rack[] = []; hoops: Hoop[] = [];
  lamps: [number, number][] = []; readonly bins: [number, number][] = []; private lampMat: THREE.MeshStandardMaterial; private pool: THREE.InstancedMesh; private lights: THREE.PointLight[] = []; private entrances!: Entrances; private signMat!: THREE.MeshStandardMaterial; private gate: Gate; private tiles: THREE.InstancedMesh[] = [];

  private furniture = new Map<THREE.InstancedMesh, {
    near: THREE.BufferGeometry; far: THREE.BufferGeometry; material: THREE.Material;
  }>();
  private finish = surfaceMaterial();
  private doorLights: [number, number, number][] = [];
  private rackDetail = bikeGeometry();
  private rackSimple = bikeLodGeometry();
  private basketDetail = basketFrame(true);
  private basketSimple = basketFrame(false);
  private netPulse = { value: new THREE.Vector3(0, 0, 1) };
  private hoopNet = basketNet(this.netPulse);
  private netStart = -Infinity;
  swish(h: Hoop, time: number) {
    this.netPulse.value.set(h.x, h.z, 0);
    this.netStart = time;
  }

  constructor(private c: Campus, courts: Court[]) {
    const con = T.concreteTex(), metal = new THREE.MeshStandardMaterial({ color: 0x4a4e52, roughness: 0.5, metalness: 0.6 }), white = new THREE.MeshStandardMaterial({ map: con.map, color: 0xf6f3ea, roughness: 0.8 });
    const add = (m: Mesher | THREE.BufferGeometry, mat: THREE.Material, sh = true) => { const g = m instanceof Mesher ? m.build() : m, me = new THREE.Mesh(g, mat); me.castShadow = sh; me.receiveShadow = true; this.group.add(me); return me; };
    const inst = (g: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], sh = true) => { const im = new THREE.InstancedMesh(g, mat, Math.max(1, ms.length)); im.count = ms.length; ms.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = sh; im.receiveShadow = true; im.frustumCulled = false; this.group.add(im); return im; };
    const RY = (x: number, y: number, z: number, r: number, s = 1) => new THREE.Matrix4().makeRotationY(r).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z);
    const col = c.collider, free = (x: number, z: number) => { if (onBridge(x, z, 1.6) || grade(lower,x,z) !== 0) return false; const s = c.groundSurface(x, z); return s === Surf.Grass || s === Surf.Forest; };

    // ------- 路灯：沿路两侧交替
    const used = new Set<string>(), lm: THREE.Matrix4[] = [];
    const entries = c.buildings.filter(b => b.campus).flatMap(b => b.doors).filter(d => d.y < 1);
    for (const r of c.roads) {
      if (r.crossing || ['steps', 'path', 'cycleway'].includes(r.kind)) continue; const gap = r.kind === 'primary' ? 32 : 24; let acc = gap / 2, side = 1;
      for (let i = 2; i < r.pts.length; i += 2) {
        const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, L = Math.hypot(dx, dz); if (L < 0.1) continue;
        for (; acc < L; acc += gap) { side = -side; const o = (r.w / 2 + 0.7) * side, x = ax + (dx * acc) / L - (dz / L) * o, z = az + (dz * acc) / L + (dx / L) * o, k = `${Math.round(x / 17)},${Math.round(z / 17)}`; if (used.has(k) || !free(x, z) || c.hillAt(x, z) > 0.1) continue;
          // 门前已有雨棚灯，避免把路灯放进楼牌或贴着玻璃产生极亮的反射。
          if (entries.some(d => (d.x - x) ** 2 + (d.z - z) ** 2 < 4.3 ** 2)) continue;
          used.add(k); this.lamps.push([x, z]); lm.push(RY(x, 0, z, Math.atan2(dz * side, dx * -0) + (side > 0 ? 0 : Math.PI))); col.addCircle(x, z, 0.12, 4); }
        acc -= L;
      }
    }

    // 坡道路灯跟随坡面落地，平面光斑只用于平路和桥下的平坦段。
    const pools = lm.slice();
    for (const [x,z] of approachLamps) lm.push(RY(x,grade(lower,x,z),z,0));
    for (const x of LIGHT_ROWS) for (const z of LIGHT_Z) {
      const glow = RY(x,grade(lower,x,z),z,0,.88);
      // 两侧灯带下的铺装随横坡抬升，光斑也沿同一切面铺开。
      glow.elements[1] = .88 * (grade(lower,x+.5,z) - grade(lower,x-.5,z));
      pools.push(glow);
    }
    // 庭院灯：法兰底座、套筒、收分灯杆，灯罩上大下小，四根细肋托住伞形灯帽。
    const pole = new Mesher(), turned = (m: Mesher, rings: [number, number][], sides: number) => { for (let i = 1; i < rings.length; i++) m.rod([0, rings[i - 1][0], 0], [0, rings[i][0], 0], rings[i - 1][1], sides, rings[i][1]); };
    turned(pole, [[0, 0.17], [0.05, 0.17], [0.07, 0.1], [0.52, 0.088], [0.56, 0.1], [0.6, 0.062], [3.98, 0.043], [4.02, 0.07], [4.06, 0.05], [4.17, 0.165], [4.185, 0.12]], 10);
    turned(pole, [[4.585, 0.2], [4.595, 0.29], [4.62, 0.29], [4.7, 0.13], [4.74, 0.035], [4.82, 0.012]], 12);
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; pole.rod([Math.cos(a) * 0.158, 4.17, Math.sin(a) * 0.158], [Math.cos(a) * 0.205, 4.6, Math.sin(a) * 0.205], 0.011, 4); }
    this.tile(pole.build(), metal, lm, true, models?.Lantern);
    const head = new Mesher(); turned(head, [[4.18, 0.145], [4.59, 0.19]], 14); this.lampMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 }); inst(head.build(), this.lampMat, lm, false);
    const pg = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2).translate(0, 0.05, 0), pm = new THREE.MeshBasicMaterial({ map: T.glowTex(), color: 0xffc67c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); this.pool = inst(pg, pm, pools, false); this.pool.renderOrder = 3; this.pool.receiveShadow = false;
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffc988, 0, 22, 1.7); this.lights.push(l); this.group.add(l); }

    // ------- 长椅
    const bm: THREE.Matrix4[] = [];
    const seats = new ColoredMesher();
    for (const { x,z,color } of avenueSeats) {
      seats.color(0x565753).box(x,z,0,.1,.5,1.82);
      seats.color(color).box(x,z,.1,.46,.68,2.14);
    }
    const seatsMesh = new THREE.Mesh(seats.build(),new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.62 }));
    seatsMesh.castShadow = seatsMesh.receiveShadow = true;
    this.group.add(seatsMesh);
    for (const r of c.roads) {
      if (!['footway', 'pedestrian'].includes(r.kind) || r.crossing) continue; let acc = 19;
      for (let i = 2; i < r.pts.length; i += 2) { const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, L = Math.hypot(dx, dz); if (L < 0.1) continue; for (; acc < L; acc += 46) { const s = hash2(ax * 10, acc) < 0.5 ? 1 : -1, o = (r.w / 2 + 0.75) * s, x = ax + (dx * acc) / L - (dz / L) * o, z = az + (dz * acc) / L + (dx / L) * o; if (!free(x, z) || !free(x - (dz / L) * s * 0.8, z + (dx / L) * s * 0.8) || c.hillAt(x, z) > 0.1 || this.benches.some((b) => Math.hypot(b.x - x, b.z - z) < 22)) continue; const rot = Math.atan2((dz / L) * s, (-dx / L) * s); this.benches.push({ x, z, y: 0, rot }); bm.push(RY(x, 0, z, rot)); } acc -= L; }
    }
    // 远处的椅面和支架也合用一批，近景替换整张椅子。
    const bench = new ColoredMesher();
    bench.color(0xA67243);
    for (let i = 0; i < 4; i++) bench.box(0, -.17 + i * .12, .42, .46, 1.7, .1, 0, 1, true);
    for (let i = 0; i < 3; i++) bench.box(0, -.27, .56 + i * .13, .66 + i * .13, 1.7, .035);
    bench.color(0x40474B);
    for (const side of [-.7, .7]) {
      bench.box(side, 0, 0, .42, .07, .44);
      bench.box(side, -.27, .4, .95, .06, .05);
    }
    this.tile(bench.build(), new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.72 }), bm, true, models?.Bench);
    for (const b of this.benches) col.addCircle(b.x, b.z, 0.42, 0.9);
    for (const { x,z,rot } of avenueSeats) this.benches.push({ x,z,rot,y:0 });


    // 分类垃圾桶：隔一张长椅放一组，与椅子同向
    const bin = new ColoredMesher(), bins: THREE.Matrix4[] = [];
    bin.color(0x3a3f42).box(0, 0, 0, 0.09, 1.02, 0.4); for (const s of [-0.5, 0, 0.5]) bin.box(s, 0, 0.09, 1.02, 0.035, 0.42);
    for (const [s, body, lid] of [[-0.25, 0x5e666a, 0x474e52], [0.25, 0x1f5f9c, 0x184a7a]]) {
      bin.color(body).box(s, 0, 0.09, 0.74, 0.45, 0.38); bin.color(0x14181a).box(s, 0, 0.74, 0.9, 0.43, 0.3); bin.color(lid).box(s, 0, 0.9, 0.96, 0.46, 0.4);
      bin.color(0x9aa2a5).box(s + 0.17, 0.193, 0.36, 0.5, 0.02, 0.02);
    }
    // 桶面图标：左为带盖的桶，右为三角循环标志
    bin.color(0xe6ebec).box(-0.27, 0.191, 0.42, 0.53, 0.09, 0.006); bin.box(-0.27, 0.191, 0.545, 0.562, 0.12, 0.006);
    for (let i = 0; i < 3; i++) { const P = (k: number) => { const a = Math.PI / 2 + (k * Math.PI * 2) / 3; return [0.23 + Math.cos(a) * 0.075, 0.475 + Math.sin(a) * 0.075, 0.192]; }, a = P(i), b = P(i + 1); bin.rod(a, b.map((v, k) => a[k] + (v - a[k]) * 0.78), 0.011, 4); }
    bin.color(0x3a3f42).box(0, 0, 1.02, 1.06, 1.12, 0.52, 0, 1, true);
    this.benches.slice(0, bm.length).forEach((b, i) => {
      if (i % 2) return; const s = i % 4 ? 1.62 : -1.62, x = b.x + Math.cos(b.rot) * s, z = b.z - Math.sin(b.rot) * s;
      if (!free(x, z) || c.trees.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 1.4)) return;
      bins.push(RY(x, 0, z, b.rot)); this.bins.push([x, z]); col.addCircle(x, z, 0.46, 1.05);
    });
    this.tile(bin.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }), bins, true, models?.LitterBin);

    this.gate = new Gate(c);
    this.group.add(this.gate);
    this.buildDoors(add, metal); this.buildCourts(courts, add, white, RY); this.buildCanopies(add, metal, white);
    this.buildParking();
  }

  private buildDoors(add: (m: Mesher | THREE.BufferGeometry, mat: THREE.Material, sh?: boolean) => THREE.Mesh, metal: THREE.Material) {
    const frame = new Mesher(), sign = new Mesher(), buildings = this.c.buildings.filter(b => b.campus && b.doors.length);
    this.entrances = new Entrances(buildings.flatMap(b => b.doors));
    this.group.add(this.entrances.mesh);
    const sub: Record<string, string> = { teach: 'TEACHING BUILDING', eng: 'ENGINEERING', library: 'LIBRARY',
      canteen: 'DINING HALL', gym: 'SPORTS CENTRE' };
    const items = buildings.map(b => ({ text: b.name, bg: b.kind === 'dorm' ? '#f4efe4' : '#8f1220',
      fg: b.kind === 'dorm' ? '#8f1220' : '#fff4dc', sub: sub[b.kind] }));
    const office = items.push({ text: '值班室', bg: '#315363', fg: '#fff9e6', sub: '' }) - 1;
    const notice = items.push({ text: '信息公告栏', bg: '#315363', fg: '#fff9e6', sub: 'NOTICE BOARD' }) - 1;
    const push = items.push({ text: '推', bg: '#743038', fg: '#fff9e6', sub: 'PUSH' }) - 1;
    const levels = Math.max(0, ...buildings.filter(b => b.dorm).map(b => b.levels));
    const numbers = Array.from({ length: levels }, (_, i) =>
      items.push({ text: String(i + 1), bg: '#243b50', fg: '#ffcf7b', sub: '' }) - 1);
    const at = T.signAtlas(items);
    buildings.forEach((b, i) => b.doors.forEach(d => {
      const rot = Math.atan2(d.nx, d.nz), tx = d.nz, tz = -d.nx;
      const P = (a: number, o: number): [number, number] => [d.x + tx * a + d.nx * o, d.z + tz * a + d.nz * o];
      const label = (index: number, offset: number, center: number, y: number, width: number, h: number) => {
        const [sx, sz] = P(center, offset), hx = tx * width / 2, hz = tz * width / 2, u = at.uv[index];
        sign.quad([sx - hx, y, sz - hz], [sx + hx, y, sz + hz], [sx + hx, y + h, sz + hz],
          [sx - hx, y + h, sz - hz], [d.nx, 0, d.nz], [u.u0, u.v0, u.u1, u.v1]);
      };
      const school = b.kind === 'eng' || b.kind === 'teach', dorm = b.kind === 'dorm';
      const offset = school ? 1.02 : dorm ? 1.71 : 0.39;
      const sy = d.y + (dorm ? 3.09 : school ? 4.02 : 3.13);
      const h = dorm ? 0.72 : b.kind === 'library' ? 0.72 : 1.05, w = Math.min(h * at.uv[i].ar, 9);
      const [ox, oz] = P(0, offset - 0.084);
      const hasTitle = b.kind === 'library' && d.nx>0;
      if (!hasTitle) frame.box(ox, oz, sy - 0.058, sy + h + 0.058, w + 0.116, 0.131, rot, 1, true);
      for (const s of [-1, 1]) {
        const [x, z] = P(s * Math.min(w * 0.32, 1.2), offset - 0.083);
        if (!hasTitle) frame.box(x, z, d.y + 2.99, sy, 0.082, 0.08, rot, 1, true);
        label(push, 0.16, s * 0.315, d.y + 1.399, 0.117, 0.133);
      }
      if (!hasTitle) label(i, offset, 0, sy, w, h);
      if (dorm) label(office, .185, -2, d.y + 1.968, .58, .235);
      label(notice, 0.262, 1.951, d.y + 1.875, 0.814, 0.235);
      const [lx, lz] = P(0, 1.45);
      this.doorLights.push([lx, lz, d.y + 2.48]);
    }));
    // 楼梯平台处的圆形层号沿用楼牌图集。编号标的是楼板上方的楼层。
    for (const b of buildings) if (b.dorm) for (const [r] of b.dorm.deck) {
      for (const e of outward(r, false)) {
        if (e.L < 18 || Math.abs(e.nx) < .94) continue;
        const x = (e.ax + e.bx) / 2 + e.nx * .016, z = (e.az + e.bz) / 2 + e.nz * .016;
        for (let i = 1; i < b.levels; i++) {
          const u = at.uv[numbers[i]], y = b.fh * i - .133, first = sign.count;
          for (let k = 0; k < 12; k++) {
            const a = Math.cos(k * Math.PI / 6), h = Math.sin(k * Math.PI / 6);
            sign.v(x + .185 * e.nz*a, y + .185*h, z - .185 * e.nx*a, e.nx, 0, e.nz,
              (u.u0 + u.u1) * .5 + (u.u1-u.u0) * .46*a, (u.v0 + u.v1) * .5 + (u.v1-u.v0) * .46*h);
            if (k >= 2) sign.idx.push(first, first + k - 1, first + k);
          }
        }
      }
    }
    add(frame, metal);
    this.signMat = new THREE.MeshStandardMaterial({ map: at.tex, roughness: 0.68,
      emissive: 0xffffff, emissiveMap: at.tex, emissiveIntensity: 0 });
    add(sign, this.signMat, false);
  }

  private buildParking() {
    this.racks = buildRacks(this.c);
    const pads = new ColoredMesher(), tiles = new Map<string, Rack[]>();
    paveStops(this.c,this.racks,pads);
    for (const rack of this.racks) {
      const { x, z, rot, door: { nx, nz }, slots } = rack;
      const width = SLOT_WIDTH * slots.length;
      pads.color(0x737e80).box(x, z, 0, PARK_HEIGHT, width + .18, 2.42, rot);
      const stripe = (a: number, b: number, w: number, h: number, color = 0xf4eed6) =>
        pads.color(color).box(x + nz*a + nx*b, z - nx*a + nz*b, PARK_HEIGHT, PARK_HEIGHT + .005, w, h, rot);
      stripe(0, -1.09, width, .06);
      stripe(0, 1.09, width, .085, 0xf6be4d);
      for (let i = 0; i <= slots.length; i++) stripe(i * SLOT_WIDTH - width / 2, 0, .045, 2.15);
      for (let a = -width / 2; a <= width / 2; a += .4) for (let b = -1.2; b <= 1.2; b += .4)
        this.c.pave(x + nz*a + nx*b, z - nx*a + nz*b);
      const key = Math.floor(x/90) + ',' + Math.floor(z/90);
      const tile = tiles.get(key);
      if (tile) tile.push(rack); else tiles.set(key, [rack]);
    }
    const ground = new THREE.Mesh(pads.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 }));
    ground.receiveShadow = true;
    this.group.add(ground);
    const mat = bikeMaterial(), matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), color = new THREE.Color();
    for (const racks of tiles.values()) {
      const slots = racks.flatMap(r => r.slots);
      const mesh = new THREE.InstancedMesh(this.rackDetail, mat, slots.length);
      mesh.castShadow = mesh.receiveShadow = true;
      // 剔除范围包含所有空位。取还车时只重写所在分块，不新建模型，也不等下一帧。
      slots.forEach((s, i) => mesh.setMatrixAt(i, matrix.makeRotationY(s.rack.rot).scale(scale.setScalar(1.15)).setPosition(s.x, PARK_HEIGHT, s.z)));
      mesh.computeBoundingSphere();
      const redraw = () => {
        mesh.count = 0;
        for (const s of slots) if (s.bike) {
          mesh.setMatrixAt(mesh.count, matrix.makeRotationY(s.rack.rot).scale(scale.setScalar(s.bike.scale)).setPosition(s.x, PARK_HEIGHT, s.z));
          mesh.setColorAt(mesh.count++, color.setHex(s.bike.color));
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      };
      for (const s of slots) s.redraw = redraw;
      redraw();
      this.group.add(mesh); this.tiles.push(mesh);
    }
  }

  /** 实例化小物件，按 90 米分块，镜头和阴影都能单独剔除 */
  private tile(g: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], sh = true, near?: THREE.BufferGeometry) {
    const map = new Map<string, number[]>(), size = near ? 42 : 90;
    ms.forEach((m, i) => {
      const k = Math.floor(m.elements[12] / size) + ',' + Math.floor(m.elements[14] / size);
      const a = map.get(k);
      if (a) a.push(i); else map.set(k, [i]);
    });
    for (const ids of map.values()) {
      const im = new THREE.InstancedMesh(g, mat, ids.length);
      ids.forEach((id, i) => im.setMatrixAt(i, ms[id]));
      im.computeBoundingSphere();
      im.castShadow = sh;
      im.receiveShadow = true;
      this.group.add(im);
      this.tiles.push(im);
      if (near) this.furniture.set(im, { near, far:g, material:mat });
    }
  }

  private buildCourts(courts: Court[], add: (m: Mesher | THREE.BufferGeometry, mat: THREE.Material, sh?: boolean) => THREE.Mesh, white: THREE.Material, RY: (x: number, y: number, z: number, r: number, s?: number) => THREE.Matrix4) {
    const hm: THREE.Matrix4[] = [], nets = new Mesher(), posts = new Mesher();
    for (const k of courts) {
      if (k.sport === 'basketball') for (const s of [-1, 1]) { const ex = k.x + (k.ax * s * k.L) / 2, ez = k.z + (k.az * s * k.L) / 2, dx = -k.ax * s, dz = -k.az * s; hm.push(RY(ex, 0, ez, Math.atan2(dx, dz))); this.hoops.push({ x: ex + dx * BASKET.offset, y: BASKET.height, z: ez + dz * BASKET.offset, dx, dz }); this.c.collider.addCircle(ex - dx * 0.9, ez - dz * 0.9, 0.35, 3); }
      else if (k.sport === 'tennis' || k.sport === 'badminton') { const h = k.sport === 'tennis' ? 1 : 1.55, w = k.W / 2 + 0.6, nx = -k.az * w, nz = k.ax * w; nets.quad([k.x - nx, h - (k.sport === 'tennis' ? 1 : 0.76), k.z - nz], [k.x + nx, h - (k.sport === 'tennis' ? 1 : 0.76), k.z + nz], [k.x + nx, h, k.z + nz], [k.x - nx, h, k.z - nz], [k.ax, 0, k.az], [0, 0, w * 2, 1]); for (const s of [-1, 1]) posts.box(k.x + nx * s, k.z + nz * s, 0, h + 0.05, 0.09, 0.09); if (k.sport === 'tennis') this.c.collider.addSeg(k.x - nx, k.z - nz, k.x + nx, k.z + nz, 0, 1); }
      else if (k.sport === 'soccer') for (const s of [-1,1]) {
        // 网架上浅下深，四片球网共用原有的球场网纹材质。
        const dx=k.ax*s, dz=k.az*s, ex=k.x+dx*k.L/2, ez=k.z+dz*k.L/2;
        const P = (side:number,y:number,d:number) => [ex+dz*3.66*side+dx*d,y,ez-dx*3.66*side+dz*d];
        for (const t of [-1,1]) {
          const post=P(t,0,0), top=P(t,2.44,0), near=P(t,2.4,.85), far=P(t,.04,1.56);
          posts.rod(post,top,.063,8);
          posts.rod(top,near,.04,6); posts.rod(near,far,.041,6);
          posts.rod(P(t,.04,0),far,.042,6);
          this.c.collider.addCircle(post[0],post[2],.1,2.44);
          nets.quad(post,far,near,top,[dz*t,0,-dx*t],[0,0,1.34,2.4]);
        }
        posts.rod(P(-1,2.44,0),P(1,2.44,0),.063,8);
        posts.rod(P(-1,.04,1.56),P(1,.04,1.56),.04,6);
        nets.quad(P(-1,.04,1.56),P(1,.04,1.56),P(1,2.4,.85),P(-1,2.4,.85),
          [.958*dx,.288,.958*dz],[0,0,7.32,2.46]);
        nets.quad(P(-1,2.4,.85),P(1,2.4,.85),P(1,2.44,0),P(-1,2.44,0),[0,1,0],[0,0,7.32,.85]);
      }
    }
    this.tile(this.basketDetail, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.49, metalness: 0.12 }), hm);
    const net = this.hoopNet;
    this.tile(net.geometry, net.material, hm, false);
    const nt = document.createElement('canvas'); nt.width = nt.height = 64; const g = nt.getContext('2d')!; g.strokeStyle = 'rgba(245,245,240,.95)'; g.lineWidth = 2; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 8, 0); g.lineTo(i * 8, 64); g.moveTo(0, i * 8); g.lineTo(64, i * 8); g.stroke(); }
    const tx = new THREE.CanvasTexture(nt); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; const nm = new THREE.MeshStandardMaterial({ map: tx, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 });
    add(nets, nm, false); add(posts, white);
  }

  private buildCanopies(add: (m: Mesher | THREE.BufferGeometry, mat: THREE.Material, sh?: boolean) => THREE.Mesh, metal: THREE.Material, white: THREE.Material) {
    const c = this.c, fr = new Mesher(), rf = new Mesher(), sg = new Mesher();
    const at = T.signAtlas(c.canopies.filter((q) => q.n).map((q) => ({ text: q.n, bg: '#2a3a63', fg: '#ffffff', sub: 'Higher Education Mega Center South' }))); let si = 0;
    for (const k of c.canopies) for (const p of k.polys) {
      const y = canopyHeight(k); rf.flat(p, y, 3); rf.flat(p, y - 0.35, 3, false); p.forEach((r, i) => rf.wall(r, y - 0.35, y, i > 0, 3)); const r = p[0]; let cx = 0, cz = 0; for (let i = 0; i < r.length; i += 2) { cx += r[i]; cz += r[i + 1]; } cx /= r.length / 2; cz /= r.length / 2;
      for (let i = 0; i < r.length; i += 2) { const x = r[i] + (cx - r[i]) * 0.08, z = r[i + 1] + (cz - r[i + 1]) * 0.08; fr.box(x, z, 0, y - 0.35, 0.26, 0.26); c.collider.addCircle(x, z, 0.25, y); }
      if (k.n) { const u = at.uv[si++]; let bi = 0, bl = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); if (L > bl) { bl = L; bi = i; } } void bi; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); if (L < 5) continue; let nx = -(r[i + 1] - r[j + 1]) / L, nz = (r[i] - r[j]) / L; const mx = (r[i] + r[j]) / 2, mz = (r[i + 1] + r[j + 1]) / 2; if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; } const h = 0.9, w = Math.min(h * u.ar, L), tx = nz, tz = -nx, ox = mx + nx * 0.08, oz = mz + nz * 0.08; sg.quad([ox - (tx * w) / 2, y - 0.6, oz - (tz * w) / 2], [ox + (tx * w) / 2, y - 0.6, oz + (tz * w) / 2], [ox + (tx * w) / 2, y + 0.3, oz + (tz * w) / 2], [ox - (tx * w) / 2, y + 0.3, oz - (tz * w) / 2], [nx, 0, nz], [u.u0, u.v0, u.u1, u.v1]); } }
    }
    add(fr, metal); add(rf, white); add(sg, new THREE.MeshStandardMaterial({ map: at.tex, emissive: 0xffffff, emissiveMap: at.tex, emissiveIntensity: 0.12, roughness: 0.5 }), false);
  }

  /** 灌木要让开的构件：[x, z, 半径] */
  footprints(): [number, number, number][] {
    return [...this.lamps.map(([x, z]): [number, number, number] => [x, z, 0.4]), ...this.bins.map(([x, z]): [number, number, number] => [x, z, 1.1]),
      ...this.benches.flatMap((b): [number, number, number][] => [[b.x, b.z, 1.2], [b.x + Math.sin(b.rot) * 1.1, b.z + Math.cos(b.rot) * 1.1, 1.2]]),
      ...this.racks.flatMap((r) => r.slots.map((s): [number, number, number] => [s.x, s.z, 1.7]))];
  }

  update(p: THREE.Vector3, night: number, time: number, cam: THREE.Camera) {
    this.netPulse.value.z = Math.min(1, time - this.netStart);
    for (const t of this.tiles) {
      const s = t.boundingSphere!, d2 = (s.center.x - p.x) ** 2 + (s.center.z - p.z) ** 2;
      t.visible = d2 < (s.radius + 260) ** 2;
      const asset = this.furniture.get(t);
      if (asset) {
        const close = d2 < (s.radius + 32) ** 2;
        t.geometry = close ? asset.near : asset.far;
        t.material = close ? this.finish : asset.material;
      }
      if (t.geometry === this.basketDetail || t.geometry === this.basketSimple) t.geometry = d2 < (s.radius + 45) ** 2 ? this.basketDetail : this.basketSimple;
      if (t.geometry === this.hoopNet.geometry) t.visible = d2 < (s.radius + 60) ** 2;
      if (t.geometry === this.rackDetail || t.geometry === this.rackSimple) t.geometry = d2 < (s.radius + 42) ** 2 ? this.rackDetail : this.rackSimple;
    }
    const on = THREE.MathUtils.smoothstep(night, 0.22, 0.96);
    this.entrances.update(cam, on);
    this.lampMat.emissiveIntensity = on * 2.55;
    this.gate.update(time, on, cam.position);
    (this.pool.material as THREE.MeshBasicMaterial).opacity = on * 0.29;
    this.pool.visible = on > 0.01;
    this.signMat.emissiveIntensity = 0.05 + on * 0.48;
    if (on > 0) {
      const near: [x: number, z: number, d2: number, height: number, range: number, strength: number][] = [];
      for (const [x, z] of this.lamps) {
        const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d2 < 2600) near.push([x, z, d2, 4.1, 22, 31 * (1 - d2 / 2600)]);
      }
      // 按玩家所在层分配既有的六个点光源，桥上、桥下不相互漏光。
      if (p.x > -150 && p.x < 180 && p.z > -475 && p.z < -300) {
        if (!underBridge(p.x,p.z) || p.y < SOFFIT) {
          for (const [x,z] of approachLamps) {
            const d2 = (x-p.x)**2 + (z-p.z)**2;
            if (d2 < 900) near.push([x,z,d2,grade(lower,x,z)+4.1,22,34*(1-d2/900)]);
          }
          for (const x of LIGHT_ROWS) for (const z of LIGHT_Z) {
            const d2 = (x-p.x)**2 + (z-p.z)**2;
            if (d2 < 440) near.push([x,z,d2,SOFFIT-.55,13,26*(1-d2/440)]);
          }
        }
        if (onBridge(p.x,p.z) && p.y > 0) for (const {x,y,z} of streetLights) {
          const d2 = (x-p.x)**2 + (z-p.z)**2;
          if (d2 < 1600) near.push([x,z,d2,y+7.1,26,88*(1-d2/1600)]);
        }
      }
      for (const [x, z, y] of this.doorLights) {
        const d2 = (x - p.x) ** 2 + (z - p.z) ** 2 + (y - p.y) ** 2;
        if (d2 < 400) near.push([x, z, d2, y, 7, 8.6 * (1 - d2 / 400)]);
      }
      near.sort((a, b) => a[2] - b[2]);
      this.lights.forEach((l, i) => {
        const n = near[i];
        if (!n) { l.intensity = 0; return; }
        l.position.set(n[0], n[3], n[1]);
        l.distance = n[4];
        l.intensity = on * n[5];
      });
    } else for (const l of this.lights) l.intensity = 0;
  }
}

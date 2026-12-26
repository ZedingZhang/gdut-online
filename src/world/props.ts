// 场景道具：路灯、长椅、大门格栅与校名石、建筑门牌、地铁口与雨棚、球场设施、单车停放点。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Surf, type Campus, type Door } from './campus';
import { approachLamps, grade, LIGHT_ROWS, LIGHT_Z, lower, onBridge, SOFFIT, streetLights, underBridge } from './crossing';
import { Mesher } from './geo';
import { Entrances } from './entrances';
import type { Court } from './ground';
import { BASKET, type Hoop } from '../game/basketball';
import { basketFrame, basketNet } from './basket';
import { hash2, makeRng } from '../util/math';
import { bikeGeometry, bikeLodGeometry, bikeMaterial } from '../actors/bike';
import * as T from '../engine/textures';

export interface Bench { x: number; z: number; y: number; rot: number }
export interface Rack { x: number; z: number; rot: number }
export type { Hoop };

export class Props {
  group = new THREE.Group(); benches: Bench[] = []; racks: Rack[] = []; hoops: Hoop[] = [];
  lamps: [number, number][] = []; private lampMat: THREE.MeshStandardMaterial; private pool: THREE.InstancedMesh; private lights: THREE.PointLight[] = []; private flags: THREE.Mesh[] = []; private entrances!: Entrances; private signMat!: THREE.MeshStandardMaterial; private gate!: THREE.MeshStandardMaterial; private upMat!: THREE.MeshStandardMaterial; private gateLights: THREE.SpotLight[] = []; private tiles: THREE.InstancedMesh[] = [];

  private doorLights: [number, number, number][] = [];
  private flowerBed!: THREE.BufferGeometry;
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
    const pole = new Mesher(); pole.box(0, 0, 0, 0.35, 0.26, 0.26); pole.box(0, 0, 0.35, 4.6, 0.11, 0.11); pole.box(0, 0, 4.6, 4.68, 0.5, 0.5); this.tile(pole.build(), metal, lm);
    const head = new Mesher(); head.box(0, 0, 4.18, 4.6, 0.3, 0.3); this.lampMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 }); inst(head.build(), this.lampMat, lm, false);
    const pg = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2).translate(0, 0.05, 0), pm = new THREE.MeshBasicMaterial({ map: T.glowTex(), color: 0xffc67c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); this.pool = inst(pg, pm, pools, false); this.pool.renderOrder = 3; this.pool.receiveShadow = false;
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffc988, 0, 22, 1.7); this.lights.push(l); this.group.add(l); }

    // ------- 长椅
    const bm: THREE.Matrix4[] = [];
    for (const r of c.roads) {
      if (!['footway', 'pedestrian'].includes(r.kind) || r.crossing) continue; let acc = 19;
      for (let i = 2; i < r.pts.length; i += 2) { const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, L = Math.hypot(dx, dz); if (L < 0.1) continue; for (; acc < L; acc += 46) { const s = hash2(ax * 10, acc) < 0.5 ? 1 : -1, o = (r.w / 2 + 0.75) * s, x = ax + (dx * acc) / L - (dz / L) * o, z = az + (dz * acc) / L + (dx / L) * o; if (!free(x, z) || !free(x - (dz / L) * s * 0.8, z + (dx / L) * s * 0.8) || c.hillAt(x, z) > 0.1 || this.benches.some((b) => Math.hypot(b.x - x, b.z - z) < 22)) continue; const rot = Math.atan2((dz / L) * s, (-dx / L) * s); this.benches.push({ x, z, y: 0, rot }); bm.push(RY(x, 0, z, rot)); } acc -= L; }
    }
    const bw = new Mesher(), bf = new Mesher(); for (let i = 0; i < 4; i++) bw.box(0, -0.17 + i * 0.12, 0.42, 0.46, 1.7, 0.1, 0, 1, true); for (let i = 0; i < 3; i++) bw.box(0, -0.27, 0.56 + i * 0.13, 0.66 + i * 0.13, 1.7, 0.035); for (const s of [-0.7, 0.7]) { bf.box(s, 0, 0, 0.42, 0.07, 0.44); bf.box(s, -0.27, 0.4, 0.95, 0.06, 0.05); }
    this.tile(bw.build(), new THREE.MeshStandardMaterial({ color: 0x9a6a42, roughness: 0.75 }), bm); this.tile(bf.build(), metal, bm); for (const b of this.benches) col.addCircle(b.x, b.z, 0.42, 0.9);


    this.buildDoors(add, metal); this.buildGate(add, white, metal); this.buildCourts(courts, add, white, RY); this.buildCanopies(add, metal, white);
  }

  private buildDoors(add: (m: Mesher | THREE.BufferGeometry, mat: THREE.Material, sh?: boolean) => THREE.Mesh, metal: THREE.Material) {
    const frame = new Mesher(), sign = new Mesher(), buildings = this.c.buildings.filter(b => b.campus && b.doors.length);
    this.entrances = new Entrances(buildings.flatMap(b => b.doors));
    this.group.add(this.entrances.mesh);
    const sub: Record<string, string> = { teach: 'TEACHING BUILDING', eng: 'ENGINEERING', library: 'LIBRARY',
      dorm: 'RESIDENCE HALL', canteen: 'DINING HALL', gym: 'SPORTS CENTRE' };
    const items = buildings.map(b => ({ text: b.name, bg: b.kind === 'dorm' ? '#f4efe4' : '#8f1220',
      fg: b.kind === 'dorm' ? '#8f1220' : '#fff4dc', sub: sub[b.kind] }));
    const notice = items.push({ text: '信息公告栏', bg: '#315363', fg: '#fff9e6', sub: 'NOTICE BOARD' }) - 1;
    const push = items.push({ text: '推', bg: '#743038', fg: '#fff9e6', sub: 'PUSH' }) - 1;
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
      const offset = school ? 1.02 : dorm ? 1.24 : 0.39;
      const sy = d.y + (dorm ? 3.16 : school ? 4.02 : 3.13);
      const h = dorm ? 0.85 : b.kind === 'library' ? 0.72 : 1.05, w = Math.min(h * at.uv[i].ar, 9);
      const [ox, oz] = P(0, offset - 0.084);
      frame.box(ox, oz, sy - 0.058, sy + h + 0.058, w + 0.116, 0.131, rot, 1, true);
      for (const s of [-1, 1]) {
        const [x, z] = P(s * Math.min(w * 0.32, 1.2), offset - 0.083);
        frame.box(x, z, d.y + 2.99, sy, 0.082, 0.08, rot, 1, true);
        label(push, 0.16, s * 0.315, d.y + 1.399, 0.117, 0.133);
      }
      label(i, offset, 0, sy, w, h);
      label(notice, 0.262, 1.951, d.y + 1.875, 0.814, 0.235);
      const [lx, lz] = P(0, 1.45);
      this.doorLights.push([lx, lz, d.y + 2.48]);
      if (!d.y && ['dorm', 'canteen', 'library', 'teach', 'eng', 'gym'].includes(b.kind)) this.rack(d, dorm ? 5.5 : 6.5);
    }));
    add(frame, metal);
    this.signMat = new THREE.MeshStandardMaterial({ map: at.tex, roughness: 0.68,
      emissive: 0xffffff, emissiveMap: at.tex, emissiveIntensity: 0 });
    add(sign, this.signMat, false);
  }

  private rack(d: Door, along: number) { for (const s of [1, -1]) { const x = d.x + d.nz * along * s + d.nx * 3, z = d.z - d.nx * along * s + d.nz * 3; const sf = this.c.groundSurface(x, z); if (sf === Surf.Building || sf === Surf.Water || sf === Surf.Road || this.racks.some((r) => Math.hypot(r.x - x, r.z - z) < 25)) continue; const p = { x, z }; if (this.c.collider.resolve(p, 0, 1.6)) continue; this.racks.push({ x, z, rot: Math.atan2(d.nx, d.nz) }); return; } }

  /** 实例化小物件，按 90 米分块，镜头和阴影都能单独剔除 */
  private tile(g: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], sh = true, cols?: number[]) { const map = new Map<string, number[]>(); ms.forEach((m, i) => { const k = `${Math.floor(m.elements[12] / 90)},${Math.floor(m.elements[14] / 90)}`, a = map.get(k); if (a) a.push(i); else map.set(k, [i]); }); for (const ids of map.values()) { const im = new THREE.InstancedMesh(g, mat, ids.length); ids.forEach((id, i) => { im.setMatrixAt(i, ms[id]); if (cols) im.setColorAt(i, new THREE.Color(cols[id])); }); im.computeBoundingSphere(); im.castShadow = sh; im.receiveShadow = true; this.group.add(im); this.tiles.push(im); } }

  private buildGate(add: (m: Mesher | THREE.BufferGeometry, mat: THREE.Material, sh?: boolean) => THREE.Mesh, white: THREE.Material, metal: THREE.Material) {
    const g = new Mesher(), col = this.c.collider;
    // 正门上空的白色格栅顶棚，跨在行政楼与大讲堂之间
    const y = 23.6, x0 = 283.5, x1 = 364, z0 = 383, z1 = 431;
    for (let i = 0; i <= 10; i++) g.box(x0 + ((x1 - x0) * i) / 10, (z0 + z1) / 2, y, y + 0.9, 0.45, z1 - z0, 0, 3, true); for (let i = 0; i <= 6; i++) g.box((x0 + x1) / 2, z0 + ((z1 - z0) * i) / 6, y + 0.05, y + 0.85, x1 - x0, 0.45, 0, 3, true); for (let i = 0; i < 40; i++) g.box(x0 + ((x1 - x0) * (i + 0.5)) / 40, (z0 + z1) / 2, y + 0.9, y + 1.12, 0.16, z1 - z0, 0, 3, true);
    for (const x of [307, 340]) for (const z of [388, 407, 426]) { g.box(x, z, 0, y, 1.1, 1.1, 0, 3); col.addCircle(x, z, 0.75, y); }
    // 校名石：收分基座、压顶、圆角花岗岩与两侧花槽。
    const nx = 330, nz = 452, trim = new Mesher();
    g.box(nx, nz, 0, 0.13, 21, 2.2, 0, 3);
    trim.box(nx, nz, 0.13, 0.21, 20.8, 2.02);
    g.box(nx, nz, 0.21, 0.47, 20.6, 1.98, 0, 3);
    trim.box(nx, nz, 0.47, 0.51, 20.55, 1.94);
    for (const side of [-1, 1]) g.box(nx, nz + side * 0.99, 0.45, 0.55, 20.65, 0.095, 0, 3);
    add(g, white); add(trim, metal);
    const stone = new RoundedBoxGeometry(19, 2.85, 0.9, 2, 0.105).translate(nx, 1.935, nz);
    add(stone, new THREE.MeshStandardMaterial({ ...T.graniteTex(), roughness: 0.52 }));
    for (const [w, d, y] of [[10.5, 1.1, 0.55], [9.5, 0.48, 3.36]]) {
      col.addRing(Float32Array.of(nx - w, nz - d, nx + w, nz - d, nx + w, nz + d, nx - w, nz + d), 0, y);
    }
    const m = new Mesher(), letters = T.gateLetters();
    for (const s of [-1, 1]) {
      const z = nz + 0.51 * s, x = 7.4 * s, v = s > 0 ? 0.5 : 0;
      m.quad([nx - x, 0.97, z], [nx + x, 0.97, z], [nx + x, 3.07, z], [nx - x, 3.07, z], [0, 0, s], [0, v, 1, v + 0.5]);
    }
    this.gate = new THREE.MeshStandardMaterial({ map: letters, alphaTest: 0.4, roughness: 0.7, emissive: 0xffffff, emissiveMap: letters, emissiveIntensity: 0 });
    add(m, this.gate);
    this.flowers(nx, nz);
    // 校名石前后的地埋灯，入夜把石面照亮
    const up = new Mesher(); for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) up.box(nx + i * 2.8, nz + s * 1.75, 0, 0.06, 0.34, 0.2); this.upMat = new THREE.MeshStandardMaterial({ color: 0x555555, emissive: 0xffd9a0, emissiveIntensity: 0 }); add(up, this.upMat, false);
    for (const s of [-1, 1]) for (const i of [-1, 1]) { const l = new THREE.SpotLight(0xffcf94, 0, 16, 1.15, 0.9, 1.2); l.position.set(nx + i * 5, 0.2, nz + s * 4.2); l.target.position.set(nx + i * 4.6, 1.9, nz); this.group.add(l, l.target); this.gateLights.push(l); }
    // 旗杆
    const fp = new Mesher(); for (let i = 0; i < 3; i++) { const x = 392 + i * 5; fp.box(x, 447, 0, i === 1 ? 14 : 12.5, 0.14, 0.14); fp.box(x, 447, 0, 0.4, 1, 1); col.addCircle(x, 447, 0.5, 2); } add(fp, metal);
    const cols = [0x9e1626, 0xd22222, 0x9e1626];
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.PlaneGeometry(2.9, 1.9, 14, 6).translate(1.5, 0, 0);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let j = 0; j < pos.count; j++) pos.setY(j, pos.getY(j) - pos.getX(j) ** 2 * .03);
      pos.setUsage(THREE.DynamicDrawUsage);
      (geo.attributes.normal as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
      geo.computeBoundingSphere(); geo.boundingSphere!.radius += .45;
      const f = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: cols[i], side: THREE.DoubleSide, roughness: 0.8 }));
      f.position.set(392 + i * 5, i === 1 ? 12.9 : 11.4, 447);
      f.castShadow = true;
      this.flags.push(f); this.group.add(f);
    }
  }

  private flowers(nx: number, nz: number) {
    const bed = new Mesher().attr('color', 3), r = makeRng(1958), matrices: THREE.Matrix4[] = [];
    // 叶片从根到尖渐亮，花簇和叶片共用一个实例。
    for (let i = 0; i < 32; i++) {
      const a = i * 2.4, x = Math.cos(a), z = Math.sin(a), h = 0.11 + r() * 0.15, w = 0.055;
      bed.quad([0, 0, 0], [x * 0.1 + z * w, h * 0.7, z * 0.1 - x * w], [x * 0.19, h, z * 0.19], [x * 0.1 - z * w, h * 0.7, z * 0.1 + x * w], [x * 0.6, 0.8, z * 0.6]);
      for (const t of [0.15, 0.52, 1, 0.68]) bed.ex('color', 0.12 * t, 0.26 * t, 0.028 * t);
    }
    for (let i = 0; i < 4; i++) {
      const x = r() * 0.2 - 0.1, z = r() * 0.18 - 0.09, h = 0.21 + r() * 0.065;
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * 0.4, dx = Math.cos(a) * 0.046, dz = Math.sin(a) * 0.046;
        bed.quad([x, h, z], [x + dx * 0.6 + dz * 0.4, h + 0.03, z + dz * 0.6 - dx * 0.4], [x + dx, h + 0.04, z + dz], [x + dx * 0.6 - dz * 0.4, h + 0.03, z + dz * 0.6 + dx * 0.4], [0, 1, 0]);
        for (const t of [0.5, 0.82, 1, 0.82]) bed.ex('color', t, i === 0 ? t * 0.47 : 0.026, 0.045);
      }
    }
    for (const side of [-1, 1]) for (let i = 0; i < 105; i++) for (const row of [-1, 1]) {
      const k = 0.84 + r() * 0.36;
      matrices.push(new THREE.Matrix4().makeRotationY(r() * 6.28).scale(new THREE.Vector3(k, k, k))
        .setPosition(nx + (i - 52) * 0.19 + row * 0.045, 0.5, nz + side * (0.73 + row * 0.115)));
    }
    this.flowerBed = bed.build();
    this.tile(this.flowerBed, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.86 }), matrices, false);
  }

  private buildCourts(courts: Court[], add: (m: Mesher | THREE.BufferGeometry, mat: THREE.Material, sh?: boolean) => THREE.Mesh, white: THREE.Material, RY: (x: number, y: number, z: number, r: number, s?: number) => THREE.Matrix4) {
    const hm: THREE.Matrix4[] = [], nets = new Mesher(), posts = new Mesher();
    for (const k of courts) {
      if (k.sport === 'basketball') for (const s of [-1, 1]) { const ex = k.x + (k.ax * s * k.L) / 2, ez = k.z + (k.az * s * k.L) / 2, dx = -k.ax * s, dz = -k.az * s; hm.push(RY(ex, 0, ez, Math.atan2(dx, dz))); this.hoops.push({ x: ex + dx * BASKET.offset, y: BASKET.height, z: ez + dz * BASKET.offset, dx, dz }); this.c.collider.addCircle(ex - dx * 0.9, ez - dz * 0.9, 0.35, 3); }
      else if (k.sport === 'tennis' || k.sport === 'badminton') { const h = k.sport === 'tennis' ? 1 : 1.55, w = k.W / 2 + 0.6, nx = -k.az * w, nz = k.ax * w; nets.quad([k.x - nx, h - (k.sport === 'tennis' ? 1 : 0.76), k.z - nz], [k.x + nx, h - (k.sport === 'tennis' ? 1 : 0.76), k.z + nz], [k.x + nx, h, k.z + nz], [k.x - nx, h, k.z - nz], [k.ax, 0, k.az], [0, 0, w * 2, 1]); for (const s of [-1, 1]) posts.box(k.x + nx * s, k.z + nz * s, 0, h + 0.05, 0.09, 0.09); if (k.sport === 'tennis') this.c.collider.addSeg(k.x - nx, k.z - nz, k.x + nx, k.z + nz, 0, 1); }
      else if (k.sport === 'soccer') for (const s of [-1, 1]) { const ex = k.x + (k.ax * s * k.L) / 2, ez = k.z + (k.az * s * k.L) / 2, nx = -k.az * 3.66, nz = k.ax * 3.66, r = Math.atan2(k.ax, k.az); for (const t of [-1, 1]) { posts.box(ex + nx * t, ez + nz * t, 0, 2.44, 0.12, 0.12); this.c.collider.addCircle(ex + nx * t, ez + nz * t, 0.1, 2.4); } posts.box(ex, ez, 2.38, 2.5, 7.4, 0.12, r, 1, true); nets.quad([ex - nx, 0, ez - nz], [ex + nx, 0, ez + nz], [ex + nx + k.ax * s * 0, 2.4, ez + nz], [ex - nx, 2.4, ez - nz], [k.ax, 0, k.az], [0, 0, 7, 2.4]); }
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
      const y = k.n.includes('站') ? 4.4 : 3.9 * Math.max(1, k.lv); rf.flat(p, y, 3); rf.flat(p, y - 0.35, 3, false); p.forEach((r, i) => rf.wall(r, y - 0.35, y, i > 0, 3)); const r = p[0]; let cx = 0, cz = 0; for (let i = 0; i < r.length; i += 2) { cx += r[i]; cz += r[i + 1]; } cx /= r.length / 2; cz /= r.length / 2;
      for (let i = 0; i < r.length; i += 2) { const x = r[i] + (cx - r[i]) * 0.08, z = r[i + 1] + (cz - r[i + 1]) * 0.08; fr.box(x, z, 0, y - 0.35, 0.26, 0.26); c.collider.addCircle(x, z, 0.25, y); }
      if (k.n) { const u = at.uv[si++]; let bi = 0, bl = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); if (L > bl) { bl = L; bi = i; } } void bi; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const L = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); if (L < 5) continue; let nx = -(r[i + 1] - r[j + 1]) / L, nz = (r[i] - r[j]) / L; const mx = (r[i] + r[j]) / 2, mz = (r[i + 1] + r[j + 1]) / 2; if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; } const h = 0.9, w = Math.min(h * u.ar, L), tx = nz, tz = -nx, ox = mx + nx * 0.08, oz = mz + nz * 0.08; sg.quad([ox - (tx * w) / 2, y - 0.6, oz - (tz * w) / 2], [ox + (tx * w) / 2, y - 0.6, oz + (tz * w) / 2], [ox + (tx * w) / 2, y + 0.3, oz + (tz * w) / 2], [ox - (tx * w) / 2, y + 0.3, oz - (tz * w) / 2], [nx, 0, nz], [u.u0, u.v0, u.u1, u.v1]); } }
    }
    add(fr, metal); add(rf, white); add(sg, new THREE.MeshStandardMaterial({ map: at.tex, emissive: 0xffffff, emissiveMap: at.tex, emissiveIntensity: 0.12, roughness: 0.5 }), false);
    // 单车
    const ms: THREE.Matrix4[] = [], cs: number[] = [], pal = [0x2f7fd6, 0xf2b632, 0x46b06a, 0xeeeeee, 0x2f7fd6, 0xf2b632]; for (const r of this.racks) for (let i = 0; i < 6; i++) { if (hash2(r.x + i, r.z) < 0.2) continue; const a = (i - 2.5) * 0.62; ms.push(new THREE.Matrix4().makeRotationY(r.rot + 0.12).setPosition(r.x + Math.cos(r.rot) * a, 0, r.z - Math.sin(r.rot) * a)); cs.push(pal[(hash2(r.z, i) * pal.length) | 0]); }
    this.tile(this.rackDetail, bikeMaterial(), ms, true, cs);
  }

  update(p: THREE.Vector3, night: number, time: number, cam: THREE.Camera) {
    this.netPulse.value.z = Math.min(1, time - this.netStart);
    for (const t of this.tiles) {
      const s = t.boundingSphere!, d2 = (s.center.x - p.x) ** 2 + (s.center.z - p.z) ** 2;
      t.visible = d2 < (s.radius + (t.geometry === this.flowerBed ? 100 : 260)) ** 2;
      if (t.geometry === this.basketDetail || t.geometry === this.basketSimple) t.geometry = d2 < (s.radius + 45) ** 2 ? this.basketDetail : this.basketSimple;
      if (t.geometry === this.hoopNet.geometry) t.visible = d2 < (s.radius + 60) ** 2;
      if (t.geometry === this.rackDetail || t.geometry === this.rackSimple) t.geometry = d2 < (s.radius + 42) ** 2 ? this.rackDetail : this.rackSimple;
    }
    const on = THREE.MathUtils.smoothstep(night, 0.22, 0.96);
    this.entrances.update(cam, on);
    this.lampMat.emissiveIntensity = on * 2.55;
    this.gate.emissiveIntensity = on * 0.35; this.upMat.emissiveIntensity = on * 3.4;
    for (const l of this.gateLights) l.intensity = on * 22;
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
    for (const f of this.flags) {
      if ((f.position.x - p.x) ** 2 + (f.position.z - p.z) ** 2 > 260 ** 2) continue;
      // 主波由旗杆传向旗尾，斜向小波随阵风起伏。用曲面的偏导直接求光照法线。
      const { position, normal } = f.geometry.attributes;
      const t = time - (f.position.x - 392) * .08, gust = .025 + .01 * Math.sin(t * 1.4);
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i);
        const a = x * 2.4 + y * .35 - t * 5, b = x * 4.3 - y * .6 - t * 7.45;
        const z = .11 * Math.sin(a) + gust * Math.sin(b), u = .11 * Math.cos(a), v = gust * Math.cos(b);
        const dx = z + x * (2.4 * u + 4.3 * v), dy = x * (.35 * u - .6 * v);
        const k = 1 / Math.sqrt(1 + dx * dx + dy * dy);
        position.setZ(i, x * z);
        normal.setXYZ(i, -dx * k, -dy * k, k);
      }
      position.needsUpdate = normal.needsUpdate = true;
    }
  }
}

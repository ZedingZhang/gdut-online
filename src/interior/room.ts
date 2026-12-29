// 室内房间：每间都是独立场景，实现 Space 接口，角色和镜头可直接复用。
import * as THREE from 'three';
import { NEAR_SHADOW } from '../engine/layers';
import { Collider, Surf, type Space } from '../world/campus';
import { ColoredMesher, Mesher } from '../world/geo';
import * as T from '../engine/textures';
import { makeRng, type Rng } from '../util/math';
import { buildDormRoom } from './dorm';
import { ART_SIZE, dormArt, type DormCard } from './dormArt';
import { dressDorm, dressLevels } from './dormView';
import { EastDorm, NEIGHBOURS } from './eastDorm';
import type { DormLife } from './dormLife';
import { isDining, seatFor, type Passage } from './residentRoutes';
import { classroom, diningHall } from './residentSchedule';
import { dressPassage } from './passageView';
import { drawSigns, SIGN_SIZE } from './dormSigns';
import { ceilingUnits, courtyard } from './classroom';
import { acoustic, cleaning, deskAndStool, doorTrim, drapes, sashes, wallLines } from './classView';
import { worn } from './wear';
import { CANTEENS } from '../game/data';
import { diningTables, serveStalls } from './canteenView';
import { canteenHall, CEILING } from './canteenHall';
import type { Hall } from './fit';
import { Gloss } from './gloss';
import { canteenArt, HALL_ART, libraryArt } from './hallArt';
import { BAND, doubleDoor, libraryHall } from './libraryHall';
import { readingTable, serviceDesk, stacks, wallCase } from './libraryView';
import { steam } from './steam';
import { bentChair, slab, woodChair } from './furniture';
import { ceilingPanel, cladding, gridCeiling, lightBox, menuBoard, polishedFloor, poster, shelfTag, stallSign, stripeFloor, wallTile } from './roomart';
import { bulletin, chalkGround, classMural, hallMural, ledClock, notices, slide } from './classart';

export interface Seat { x: number; y: number; z: number; rot: number; h: number; taken?: boolean }
export interface RoomSpot { x: number; z: number; r: number; label: string; act: string }
export type RoomKind = 'class' | 'hall' | 'library' | 'canteen' | 'dorm';

/** 按顶点着色合并的盒子拼装器 */
export class Kit {
  m = new Mesher().attr('color', 3); private c = new THREE.Color();
  constructor(readonly col: Collider) {}
  private fill(n0: number, hex: number, k = 1) { this.c.set(hex); for (let i = n0; i < this.m.count; i++) this.m.ex('color', this.c.r * k, this.c.g * k, this.c.b * k); }
  box(x: number, z: number, y0: number, y1: number, sx: number, sz: number, hex: number, rot = 0) { const n = this.m.count; this.m.box(x, z, y0, y1, sx, sz, rot, 1, true); this.fill(n, hex); return this; }
  quad(a: number[], b: number[], c: number[], d: number[], nrm: number[], hex: number) { const n = this.m.count; this.m.quad(a, b, c, d, nrm); this.fill(n, hex); }
  /** 圆杆与圆柱 */
  rod(a: number[], b: number[], r: number, hex: number, sides = 6, end = r) { const n = this.m.count; this.m.rod(a, b, r, sides, end); this.fill(n, hex); return this; }
  /** 给直接加进网格、还没有颜色的顶点补色 */
  paint(hex: number) { this.fill(this.m.extra.color.data.length / 3, hex); }
  /** 家具碰撞框（镜头可穿过） */
  solid(x: number, z: number, sx: number, sz: number, y1: number, y0 = 0) { const a = x - sx / 2, b = x + sx / 2, c = z - sz / 2, d = z + sz / 2; this.col.addLine(Float32Array.of(a, c, b, c, b, d, a, d, a, c), y0, y1, true); }
  mesh(mat = worn(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }), 'paint')) { const g = new THREE.Mesh(this.m.build(), mat); g.castShadow = g.receiveShadow = true; return g; }
}
const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.room = true; return t; };
/** 可平铺的画布贴图 */
const repeat = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const t = canvasTex(w, h, draw); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
/** 清漆木纹，叠在顶点色上 */
const grainTex = (strength = 1) => {
  const t = canvasTex(512,256,g => {
    g.fillStyle = '#f3efe9'; g.fillRect(0,0,512,256);
    const r = makeRng(41);
    for (let i=0;i<460;i++) {
      const y = r()*256, bow = r()*3;
      g.strokeStyle = r()<.7 ? '#724626' : '#fff8d8';
      g.globalAlpha = (.034+r()*.15)*strength;
      g.lineWidth = .34+r()*.98;
      g.beginPath(); g.moveTo(0,y);
      g.bezierCurveTo(115,y+bow,283,y-bow,512,y); g.stroke();
    }
    for (let i=0;i<65;i++) {
      const x=r()*512, y=r()*256;
      g.globalAlpha = (.12+r()*.25)*strength;
      g.lineWidth = .54;
      g.strokeStyle = r()<.4 ? '#835430' : '#fffef7';
      g.beginPath(); g.moveTo(x,y); g.lineTo(x+2+r()*26,y+r()*12-6); g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
/** 家具脚下的柔和接触阴影 */
const blobTex = () => canvasTex(64, 64, (g) => { const k = g.createRadialGradient(32, 32, 4, 32, 32, 32); k.addColorStop(0, 'rgba(0,0,0,.55)'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); });

export class Room implements Space {
  readonly access?: EastDorm;
  readonly collider: Collider;
  private kit: Kit;
  scene = new THREE.Scene(); seats: Seat[] = []; spots: RoomSpot[] = []; spawn: {x:number; y?:number; z:number; yaw:number} = { x: 0, z: 0, yaw: 0 }; bed: Seat | null = null; teacher: { x: number; y: number; z: number; rot: number } | null = null; staff: { x: number; z: number; rot: number }[] = []; me: Seat | null = null; /** 后门：进来时站的位置 */ back: { x: number; z: number; yaw: number } | null = null; /** 教室里前后走动的过道 */ aisle: number[] = []; /** 每排座位两端能站人的 x；排间太窄，起身时直接走到这里 */ ends: number[] = [];
  private steps: { z0: number; z1: number; y: number }[] = []; private sun = new THREE.DirectionalLight(0xfff0d8, 2.4); private hemi = new THREE.HemisphereLight(0xffffff, 0xd2cec6, 1.5); private lamps: THREE.MeshStandardMaterial; private windowMat: THREE.MeshBasicMaterial; private blobs: THREE.Matrix4[] = []; private fans: THREE.Object3D[] = []; private screen: THREE.Mesh | null = null; private r: Rng;
  maxCam = 4.2; /** 黑板宽度 */ boardW = 5.6; private clock: THREE.Mesh | null = null; private clockMin = -1; private slides: THREE.Mesh[] = []; private slideKey = ''; private dayMats: { m: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; c: THREE.Color; night: number; day: number }[] = [];

  life?: DormLife;
  /** 收走就座同学的随身物品，这些造型由各个房间共用 */ clear?: () => void;
  /** 座位号对应东五住户的固定序号，建模和安排其他同学时共用。 */
  readonly reserved = new Map<number,number>();
  private slideDoor?: () => void;

  constructor(readonly kind: RoomKind, readonly title: string, readonly H = 3.5, seed = 1, card?: DormCard,
      readonly passage?: Passage) {
    if (kind==='dorm' && title.startsWith('东区五栋')) this.access=new EastDorm();
    if (passage) {
      this.slideDoor=dressPassage(this.scene,passage);
      const venue=passage.venue, visit=isDining(venue)?diningHall:classroom;
      NEIGHBOURS.forEach((_,i)=>{
        if (visit(i)===venue) this.reserved.set(seatFor(venue,i).seat,i);
      });
    }
    this.collider=this.access ?? new Collider();
    this.kit=new Kit(this.collider);
    this.r = makeRng(seed); const s = this.scene; s.background = new THREE.Color(0x20242a); s.add(this.hemi, this.sun, this.sun.target);
    this.lamps = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e6, emissiveIntensity: 1.6 }); this.windowMat = new THREE.MeshBasicMaterial({ color: 0xbfe0ff });
    const sh = this.sun.shadow; this.sun.castShadow = true; sh.mapSize.set(2048, 2048); sh.bias = -0.0006; sh.normalBias = 0.03; const c = sh.camera; c.left = c.bottom = -17; c.right = c.top = 17; c.near = 1; c.far = 60;
    c.layers.enable(NEAR_SHADOW);
    ({ class: () => this.classroom(false), hall: () => this.classroom(true), library: () => this.library(), canteen: () => this.canteen(), dorm: () => this.dorm(card) })[kind]();
    if (this.lightPanels.count) s.add(new THREE.Mesh(this.lightPanels.build(),this.lamps));
    const interior = this.dormView?.bedroom ?? s;
    interior.add(this.kit.mesh()); const bt = new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.55 }), im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bt, Math.max(1, this.blobs.length)); im.count = this.blobs.length; this.blobs.forEach((m, i) => im.setMatrixAt(i, m)); im.frustumCulled = false; im.renderOrder = 1; interior.add(im);
  }
  private blob(x: number, z: number, sx: number, sz: number, y = 0) { this.blobs.push(new THREE.Matrix4().makeScale(sx, 1, sz).setPosition(x, y + 0.012, z)); }

  /** 四面墙 + 地板 + 天花 + 一侧整排窗。x 从 -W/2 到 W/2，z 从 -D/2 到 D/2；窗在 -x 一侧 */
  private shell(W: number, D: number, floor: { tex: T.Pbr; s: number; col: number; gloss?: Gloss }, wall: number, skirt: number, win: { y0: number; y1: number; n: number; frame?: number; blind?: number } | null, wallTop = wall) {
    const H = this.H, k = this.kit, hw = W / 2, hd = D / 2, f = new Mesher(); f.flat([Float32Array.of(-hw, -hd, hw, -hd, hw, hd, -hw, hd)], 0, floor.s); const mat = new THREE.MeshStandardMaterial({ map: floor.tex.map, normalMap: floor.tex.normalMap, color: floor.col, roughness: 0.34 }), fm = new THREE.Mesh(f.build(), floor.gloss?.apply(mat, 'floor', floor.s / 4) ?? mat); fm.receiveShadow = true; this.scene.add(fm);
    const panel = (a: number[], b: number[], n: number[], y0: number, y1: number, c: number) => k.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, c), side = (a: number[], b: number[], n: number[]) => { panel(a, b, n, 0, 1.1, skirt); panel(a, b, n, 1.1, H, wallTop); };
    side([-hw, -hd], [hw, -hd], [0, 0, 1]);
    // 开真实门洞，保留整圈碰撞供玩家按 E 进出，住户则由门厅驱动穿过。
    const door=this.passage?.inner;
    if (door?.nx) {
      const a=[hw,door.z-.76], b=[hw,door.z+.76], n=[-1,0,0];
      side([hw,-hd],a,n); side(b,[hw,hd],n); panel(a,b,n,2.18,H,wallTop);
    } else side([hw,-hd],[hw,hd],[-1,0,0]);
    if (door?.nz) {
      const a=[door.x+.76,hd], b=[door.x-.76,hd], n=[0,0,-1];
      side([hw,hd],a,n); side(b,[-hw,hd],n); panel(a,b,n,2.18,H,wallTop);
    } else side([hw,hd],[-hw,hd],[0,0,-1]);
    if (!win) side([-hw, hd], [-hw, -hd], [1, 0, 0]);
    else { // 窗墙：下墙、上梁、窗间柱，外面是发光的天空面
      panel([-hw, hd], [-hw, -hd], [1, 0, 0], 0, win.y0, skirt); panel([-hw, hd], [-hw, -hd], [1, 0, 0], win.y1, H, wallTop); const w = D / win.n;
      for (let i = 0; i <= win.n; i++) k.box(-hw - 0.08, -hd + i * w, win.y0, win.y1, 0.24, 0.42, wallTop); for (let i = 0; i < win.n; i++) { const z = -hd + (i + 0.5) * w; k.box(-hw - 0.1, z, win.y0, win.y1, 0.05, 0.05, win.frame ?? 0xd8dcdf); k.box(-hw - 0.1, z, (win.y0 + win.y1) * 0.62, (win.y0 + win.y1) * 0.62 + 0.05, 0.05, w, win.frame ?? 0xd8dcdf); k.box(-hw + 0.06, z, win.y0 - 0.05, win.y0, 0.3, w, 0xe8e6e0); }
      if (win.frame !== undefined) { const f = win.frame, h = win.y1 - win.y0; for (let i = 0; i < win.n; i++) { const z = -hd + (i + 0.5) * w; for (const q of [-0.25, 0.25]) k.box(-hw - 0.1, z + q * w, win.y0, win.y1, 0.05, 0.04, f); for (const y of [win.y0, win.y0 + h * 0.3, win.y1 - 0.06]) k.box(-hw - 0.1, z, y, y + 0.06, 0.06, w, f); } }
      if (win.blind !== undefined) { const b = new Kit(this.collider), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }); for (let i = 0; i < win.n; i++) for (const q of [-0.25, 0.25]) { const drop = (win.y1 - win.y0) * (0.16 + 0.5 * this.r() * this.r()), z = -hd + (i + 0.5 + q) * w; b.box(-hw - 0.02, z, win.y1 - drop, win.y1, 0.012, w / 2 - 0.24 * (w > 1.5 ? 1 : 0.6), win.blind); b.box(-hw - 0.02, z, win.y1 - drop - 0.03, win.y1 - drop, 0.03, w / 2 - 0.26, 0xf0f0ee); } const bm = b.mesh(m); this.scene.add(bm); this.dayMats.push({ m, c: new THREE.Color(win.blind), night: 0, day: 0.42 }); }
      const glass = new Mesher(); sashes(k, glass, -hw - .13, D, win.n, win.y0, win.y1, win.frame ?? 0xd8dcdf);
      this.add(glass.build(), new THREE.MeshStandardMaterial({ color: 0xcfe3e6, transparent: true, opacity: .09, roughness: .06, depthWrite: false }), false);
      const view = courtyard(this.scene,W,D,this.windowMat);
      this.leaves = view.leaves; this.outside = view.update;
    }
    k.quad([-hw, H, hd], [-hw, H, -hd], [hw, H, -hd], [hw, H, hd], [0, -1, 0], 0xf2f1ec);
    // 屋面与天花隔开一段，阴影偏移不会在墙顶和梁边漏出一线日光
    k.box(0, 0, H + .14, H + .3, W + .12, D + .6, 0x8c8f90);
    this.collider.addRing(Float32Array.of(-hw, -hd, hw, -hd, hw, hd, -hw, hd), -1, H + 2);
    this.sun.position.set(-hw - 9, 11, 5); this.sun.target.position.set(0, 0, 0);
  }
  private lightPanels = new Mesher();
  private leaves?: THREE.MeshStandardMaterial;
  private outside?: (day: number) => void;
  private light(x: number, z: number, sx: number, sz: number, y = this.H - 0.02) {
    this.lightPanels.box(x,z,y-.025,y+.025,sx,sz,0,1,true);
  }
  /** 嵌在吊顶里的格栅灯：白色边框压住灯板，中间一道隔条 */
  private troffer(x: number, z: number, sx: number, sz: number) {
    const k = this.kit, h = this.H, long = sx > sz; this.light(x, z, sx, sz, h - .012);
    for (const s of [-1, 1]) { k.box(x + s * (sx / 2 + .02), z, h - .055, h, .04, sz + .08, 0xe4e5e1); k.box(x, z + s * (sz / 2 + .02), h - .055, h, sx, .04, 0xe4e5e1); }
    if (long) k.box(x, z, h - .048, h - .03, sx, .016, 0xd9dad6); else k.box(x, z, h - .048, h - .03, .016, sz, 0xd9dad6);
  }
  private gloss?: Gloss; private puffs?: ReturnType<typeof steam>;
  /** 并入大厅陈设：各材质一次绘制，登记碰撞、接触阴影和热气 */
  private furnish(h: Hall, M: ReturnType<Room['surfaces']>, art: (g: CanvasRenderingContext2D) => void, cloth = false) {
    this.add(h.paint.build(), worn(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), 'paint')); this.add(h.wood.build(), M.wood); this.add(h.steel.build(), M.steel); this.add(h.glass.build(), M.glass, false); this.add(h.food.build(), M.food);
    if (cloth) this.add(h.cloth.build(), worn(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), 'cloth'));
    const t = canvasTex(HALL_ART, HALL_ART, art); this.add(h.print.build(), new THREE.MeshStandardMaterial({ map: t, roughness: .55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .16 }), false);
    const p = this.lightPanels, o = p.count; p.pos.push(...h.glow.pos); p.nor.push(...h.glow.nor); p.uv.push(...h.glow.uv); for (const i of h.glow.idx) p.idx.push(o + i);
    // 顶到天花的柱子连镜头一起挡住，矮家具只挡人
    for (const s of h.solids) if (s.y1 > this.H) this.collider.addRing(Float32Array.of(s.x - s.sx / 2, s.z - s.sz / 2, s.x + s.sx / 2, s.z - s.sz / 2, s.x + s.sx / 2, s.z + s.sz / 2, s.x - s.sx / 2, s.z + s.sz / 2), 0, this.H + 1); else this.kit.solid(s.x, s.z, s.sx, s.sz, s.y1);
    for (const b of h.blobs) this.blob(b.x, b.z, b.sx + .3, b.sz + .3);
  }
  private fan(x: number, z: number, col = 0xe9ecee, drop = 0.48) { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 14), m)); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.012, 0.13).translate(0.4, 0, 0), m); b.rotation.y = (i * Math.PI * 2) / 3; b.rotation.x = 0.1; g.add(b); } const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, drop, 6), m); rod.position.set(x, this.H - drop / 2, z); this.scene.add(rod); g.position.set(x, this.H - drop, z); this.fans.push(g); this.scene.add(g); }
  /** 挂在横梁上的摇头扇 */
  private wallFan(x: number, y: number, z: number, turn: number) {
    const m = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: 0.45 }), blade = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, roughness: 0.5, side: THREE.DoubleSide }), h = new THREE.Group(), g = new THREE.Group();
    for (const [r, dy] of [[0.21, 0], [0.21, 0.09], [0.13, 0.11], [0.05, 0.12]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 5, 22).rotateX(Math.PI / 2), m); t.position.y = dy; h.add(t); } for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.006, 0.006), m); s.position.y = 0.115; s.rotation.y = (i * Math.PI) / 6; h.add(s); }
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.006, 0.12).translate(0.1, 0, 0), blade); b.rotation.set(0.25, (i * Math.PI * 2) / 3, 0, 'YXZ'); g.add(b); } g.position.y = 0.05; h.add(g); const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.16, 12), m); motor.position.y = -0.09; h.add(motor);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.05), m); arm.position.set(x, y + 0.14, z); h.position.set(x, y, z); h.rotation.set(-2.05, 0, turn, 'YXZ'); this.scene.add(arm, h); this.fans.push(g);
  }
  private sign(tex: THREE.Texture, x: number, y: number, z: number, w: number, h: number, ry: number, glow = 0.35) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow })); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; this.scene.add(m); return m; }
  private doorAt(x: number, z: number, axis: 'x' | 'z', inward: number, label = '离开', col = 0x7a4a2c) {
    const k = this.kit;
    if (!this.passage && axis === 'x') { k.box(x, z, 0, 2.2, 0.1, 1.3, col); doorTrim(k, x + inward * .05, z, 0, inward, col, 0x565b5e); }
    const px = axis === 'x' ? x + inward * 0.75 : x, pz = axis === 'z' ? z + inward * 0.75 : z; this.spots.push({ x: px, z: pz, r: 1.1, label, act: 'exit' }); this.spawn = { x: axis === 'x' ? x + inward * 2.5 : x, z: axis === 'z' ? z + inward * 2.5 : z, yaw: axis === 'x' ? (inward * Math.PI) / 2 : inward > 0 ? 0 : Math.PI }; }

  // ---------------------------------------------------------------- 教室
  private classroom(tier: boolean) {
    const W = tier ? 17 : 11, D = tier ? 16 : 12.5, H = this.H, k = this.kit, front = D / 2, wood = new Kit(this.collider), desk = new ColoredMesher(), sw = 0.58, rows = tier ? 9 : 7, pitch = tier ? 1.02 : 1, z0 = tier ? 3 : 2.1, rise = 0.15;
    const blocks = tier ? [[-5.5, 5], [0, 8], [5.5, 5]] : [[-2.98, 5], [1.32, 6]], aisles = tier ? [[-3.18, 1.7], [3.18, 1.7], [-7.75, 1.5], [7.75, 1.5]] : [[-0.98, 1.1]], floor = 0x74777a, dark = 0x3a3e43, white = 0xf3f2ee, black = 0x23272b, kind = [...this.title].reduce((a, c) => a + c.charCodeAt(0), 0) % 3;
    const seatCol = tier ? 0xd08846 : 0x7a3422, deskCol = tier ? 0xd9a062 : 0xa87a56, panelCol = tier ? 0xd38f4a : 0x7c3a24;
    this.shell(W, D, { tex: T.tileTex(), s: 2.4, col: tier ? 0x8c9094 : 0x747570 }, white, white, { y0: .9, y1: tier ? 4.1 : H-.38, n: tier ? 5 : 3, frame: black, blind: tier ? 0xd3d6d4 : undefined }); // 前墙在 +z
    // 讲台：深灰地砖，边缘贴黄色防滑条
    k.box(0, front - 1.1, 0, 0.18, W, 2.2, floor); const paving = new Mesher(), pave = (z0: number, z1: number, y: number) => paving.flat([Float32Array.of(-W / 2, z0, W / 2, z0, W / 2, z1, -W / 2, z1)], y + .003, 2.4); pave(front - 2.2, front, .18); this.steps.push({ z0: front - 2.2, z1: front, y: 0.18 }); const edge = (x: number, z: number, y: number, w: number) => { k.box(x, z + 0.035, y, y + 0.006, w, 0.07, 0xe3b818); k.box(x, z - 0.003, y - 0.05, y, w, 0.008, 0xe3b818); }; edge(0, front - 2.2, 0.18, W * 0.96);
    for (const s of [-1, 1]) k.box((s * W) / 2 - s * 0.012, front - 1.1, 0.18, 0.28, 0.024, 2.2, dark); k.box(0, front - 0.012, 0.18, 0.28, W, 0.024, dark); if (!tier) { k.box(0, -front + 0.012, 0, 0.1, W, 0.024, dark); for (const s of [-1, 1]) k.box((s * W) / 2 - s * 0.012, -1.1, 0, 0.1, 0.024, D - 2.2, dark); }
    // 黑板
    const bw = (this.boardW = tier ? 7.6 : 5.2); k.box(0, front - 0.05, 1, 2.4, bw + 0.1, 0.06, 0xc4c8ca); const bb = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.3).rotateY(Math.PI), new THREE.MeshStandardMaterial({ map: canvasTex(1536, 360, g => chalkGround(g, 1536, 360)), roughness: 0.9 })); bb.position.set(0, 1.7, front - 0.09); this.scene.add(bb); this.screen = bb; k.box(0, front - 0.13, 0.97, 1, bw, 0.12, 0xb4b8ba);
    for (const x of [0.28, 0.4, bw * 0.3]) k.box(x, front - 0.13, 1, 1.02, 0.07, 0.018, 0xf6f4ec); k.box(-bw * 0.32, front - 0.13, 1, 1.05, 0.16, 0.06, 0x2f5a9a); for (const s of [-1, 1]) k.box((s * bw) / 4, front - 0.088, 1.05, 2.35, 0.012, 0.012, 0x8d9496);
    // 投影幕：平时收起，上课放下
    const sm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.42 }), sW = tier ? 3.3 : 2.1, sH = sW * 0.7, top = tier ? 3.7 : 2.95;
    for (const x of tier ? [-6.15, 6.15] : [-4.18]) { k.box(x, front - 0.2, top, top + 0.13, sW + 0.2, 0.13, 0xe9eae8); const s = new THREE.Mesh(new THREE.PlaneGeometry(sW, sH).rotateY(Math.PI), sm), rim = new THREE.Mesh(new THREE.PlaneGeometry(sW + 0.1, sH + 0.16).rotateY(Math.PI), new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.9 })); s.position.set(x, top - sH / 2 - 0.08, front - 0.21); rim.position.set(0, 0, 0.004); s.add(rim); s.visible = false; this.slides.push(s); this.scene.add(s);
      const pz = front - (tier ? 5.6 : 4.4), py = H - (tier ? 1.15 : 0.75); k.box(x * 0.94, pz, py, py + 0.15, 0.44, 0.34, 0xeceeee); k.box(x * 0.94 + 0.1, pz + 0.175, py + 0.04, py + 0.11, 0.09, 0.02, 0x15181c); k.box(x * 0.94, pz, py + 0.15, H, 0.04, 0.04, 0xd5d8d9); }
    // 前墙设备：电子钟、音箱、告示、展示台
    this.clock = this.sign(canvasTex(384, 144, () => {}), tier ? 0 : 3.95, tier ? 2.95 : 2.72, front - 0.06, 0.66, 0.25, Math.PI, 0.75); k.box(tier ? 0 : 3.95, front - 0.03, tier ? 2.81 : 2.58, tier ? 3.09 : 2.86, 0.7, 0.05, 0x101012);
    for (const s of [-1, 1]) { const x = s * (W / 2 - 0.3), y = tier ? 3.95 : 3.12; k.box(x, front - 0.16, y, y + 0.34, 0.24, 0.2, 0xf1f1ef, s * 0.35); k.box(x - s * 0.036, front - 0.262, y + 0.04, y + 0.3, 0.18, 0.012, 0xb9bdbf, s * 0.35); }
    if (!tier) { this.sign(canvasTex(640, 400, (g) => notices(g, 640, 400)), 4.28, 1.75, front - 0.02, 1.9, 1.19, Math.PI, 0.05); k.box(2.98, front - 0.07, 1.02, 2.02, 0.42, 0.12, 0x191b1e); k.box(2.98, front - 0.135, 1.5, 1.94, 0.34, 0.012, 0x33383d); k.box(2.98, front - 0.2, 1.02, 1.05, 0.4, 0.26, 0x22262a); }
    // 多媒体讲台
    { const x = tier ? -4.4 : -2.97, z = front - 1.35, g = 0xb9bdbe; k.box(x, z, 0.18, 0.76, 1.02, 0.5, g); k.box(x, z, 0.76, 1.06, 1.24, 0.66, 0xc3c7c8); k.box(x, z, 1.06, 1.1, 1.3, 0.72, 0xd0d3d3); for (const s of [-1, 1]) wood.box(x + s * 0.64, z, 0.98, 1.15, 0.06, 0.74, 0xc4782f); for (const s of [-1, 1]) k.box(x + s * 0.215, z - 0.255, 0.26, 0.72, 0.42, 0.012, 0x26366e); k.box(x + 0.03, z - 0.265, 0.47, 0.53, 0.012, 0.012, 0xc9cdd0);
      k.box(x - 0.15, z + 0.04, 1.1, 1.108, 0.52, 0.34, 0x15181c); k.box(x + 0.3, z + 0.08, 1.1, 1.107, 0.2, 0.14, 0x2c57a8); k.box(x + 0.48, z - 0.12, 1.1, 1.104, 0.16, 0.22, 0x3f9a62); k.box(x + 0.22, z - 0.2, 1.1, 1.13, 0.09, 0.09, 0x202327); k.box(x + 0.22, z - 0.2, 1.13, 1.42, 0.012, 0.012, 0x202327); k.box(x + 0.22, z - 0.17, 1.41, 1.45, 0.03, 0.09, 0x202327);
      const e = this.sign(canvasTex(128, 128, (c) => { c.fillStyle = '#c3272b'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 50, 0, 7); c.stroke(); c.fillStyle = '#fff'; c.font = `bold 58px ${T.FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('工', 64, 68); }), x, 0.91, z - 0.336, 0.24, 0.24, Math.PI, 0.05); e.geometry.dispose(); (e as THREE.Mesh).geometry = new THREE.CircleGeometry(0.12, 32);
      k.solid(x, z, 1.34, 0.78, 1.15); this.blob(x, z, 1.9, 1.3, 0.18); this.bench(wood, k, x + 0.1, front - 0.55, 0.18, 1, 0xc0894c, Math.PI);
      // 显示器、翻开的教案和水杯
      k.box(x - .34, z - .06, 1.1, 1.115, .2, .16, 0x202327); k.box(x - .34, z - .09, 1.11, 1.22, .04, .03, 0x202327); k.box(x - .34, z - .11, 1.19, 1.47, .46, .03, 0x17191c); k.box(x - .34, z - .093, 1.205, 1.455, .43, .006, 0x35506e);
      k.rod([x + .5, 1.1, z + .2], [x + .5, 1.21, z + .2], .036, 0x7fa3a0, 14); k.rod([x + .5, 1.21, z + .2], [x + .5, 1.225, z + .2], .038, 0x2c3338, 14); this.teacher = { x: 0.6, y: 0.18, z: front - 1.2, rot: Math.PI }; }
    // 阶梯教室保留联排椅，普通教室放独立木桌与方凳。两种布局共用座位与出入逻辑。
    for (let i = 0; i < rows; i++) { const y = tier ? i * rise : 0, z = z0 - i * pitch; if (tier && i) { k.box(0, z - 0.12, 0, y, W, pitch, floor); pave(z - .12 - pitch / 2, z - .12 + pitch / 2, y); this.steps.push({ z0: z - 0.12 - pitch / 2, z1: z - 0.12 + pitch / 2, y }); for (const [ax, aw] of aisles) edge(ax, z - 0.12 + pitch / 2 - 0.07, y, aw); }
      for (const [bx, n] of blocks) {
        const w = n*sw;
        if (tier) {
          slab(desk, bx, z + .02, y + .725, y + .755, w, .36, .018, deskCol, 0x8a5a30); for (let s = 0; s < n; s++) { const sx = bx - w / 2 + (s + .5) * sw; k.box(sx, z + .188, y + .757, y + .7595, .07, .018, 0xd9d3c0); if (s % 2) { k.box(sx - sw / 2, z + .17, y + .755, y + .764, .13, .05, 0x2b2f33); for (const q of [-.03, .03]) k.box(sx - sw / 2 + q, z + .17, y + .764, y + .7645, .034, .03, 0xd9dcdd); } } k.box(bx, z + 0.04, y + 0.56, y + 0.575, w - 0.06, 0.26, dark); if (!i) { wood.box(bx, z + 0.215, y + 0.14, y + 0.79, w + 0.04, 0.03, panelCol); } else k.box(bx, z + 0.2, y + 0.6, y + 0.72, w - 0.04, 0.02, dark);
        for (let s = 0; s <= n; s += n > 5 ? n / 3 : n / 2) { const x = bx - w / 2 + s * sw + (s ? (s >= n - 0.01 ? -0.03 : 0) : 0.03); k.box(x, z + 0.08, y, y + 0.72, 0.045, 0.09, dark); k.box(x, z + 0.02, y, y + 0.03, 0.06, 0.4, dark); }
          this.bench(wood,k,bx,z-.5,y,n,seatCol,0);
        } else {
          for (let j=0;j<n;j++) deskAndStool(k,desk,bx-w/2+(j+.5)*sw,z+((j*5+i*3)%7-3)*.004,sw,(j*7+i*3+kind)%9);
        }
        k.solid(bx,z+.03,w,.4,y+.8,y);
        this.blob(bx,z-.25,w+.4,1,y);
        for (let s = 0; s < n; s++) { const x = bx - w / 2 + (s + 0.5) * sw; this.seats.push({ x, y, z: z - 0.5, rot: 0, h: 0.46 }); }
        k.solid(bx, z - 0.55, w - 0.1, 0.42, y + 0.85, y); } }
    if (tier) { const last = this.steps[this.steps.length - 1]; k.box(0, last.z0 - (last.z0 + D / 2) / 2, 0, last.y, W, last.z0 + D / 2, floor); pave(-D / 2, last.z0, last.y); this.steps.push({ z0: -D / 2, z1: last.z0, y: last.y }); }
    // 天花：白色横梁、平板灯、外露风管、风扇
    const bays = tier ? 5 : 4, bd = tier ? 0.5 : 0.36; for (let i = 1; i < bays; i++) k.box(0, -D / 2 + (D * i) / bays, H - bd, H, W, 0.28, 0xeeeeea); for (let i = 0; i < bays; i++) for (const x of tier ? [-6, -2, 2, 6] : [-3.6, 0, 3.6]) { const lz = -D / 2 + (D * (i + 0.5)) / bays + 0.35; this.light(x, lz, 1.12, 0.27, H - .05); for (const s of [-1, 1]) { k.box(x, lz + s * .15, H - .085, H, 1.2, .025, 0xe9eae6); k.box(x + s * .59, lz, H - .085, H, .025, .3, 0xe9eae6); } for (let q = -4; q <= 4; q++) k.box(x + q * .125, lz, H - .083, H - .076, .008, .27, 0xd2d5d2); }
    if (!tier) ceilingUnits(k,W,D,H);
    const dy = H - bd - 0.44, dz = -D / 2 + 0.34; k.box(0, dz, dy, dy + 0.4, W - 0.7, 0.46, 0xe2e4e2); for (let x = -W / 2 + 1.4; x < W / 2 - 1; x += tier ? 2.35 : 2.05) { k.box(x, dz + 0.236, dy + 0.1, dy + 0.3, 0.56, 0.02, 0x44494d); for (let q = 0; q < 4; q++) k.box(x, dz + 0.25, dy + 0.12 + q * 0.05, dy + 0.135 + q * 0.05, 0.56, 0.02, 0xb9bdbe); k.box(x + 1, dz, dy - 0.012, dy + 0.412, 0.04, 0.485, 0xcfd2d0); } for (const s of [-1, 1]) k.box(s * (W / 2 - 0.62), dz + D * 0.17, dy + 0.06, dy + 0.34, 0.34, D * 0.34, 0xe2e4e2);
    if (tier) for (const z of [-4.8, -1.6, 1.6]) for (const x of [-4, 4]) this.fan(x, z, 0x2c8a78, 0.95); else for (const i of [1, 2, 3]) for (const s of [-1, 1]) this.wallFan(s * 3.3, H - bd - 0.29, -D / 2 + (D * i) / bays, s * 0.35);
    // 后墙文化墙
    const last = tier ? this.heightAt(0, -D / 2 + 0.1) : 0, y0 = last + (tier ? 0 : 0.1), y1 = dy + (tier ? 0.05 : 0.2), mh = y1 - y0, tw = 2048, th = Math.round((tw * mh) / W); this.sign(canvasTex(tw, th, (g) => (tier ? hallMural : classMural)(g, tw, th, kind)), 0, (y0 + y1) / 2, -D / 2 + 0.012, W, mh, 0, 0.04);
    // 走廊一侧：高窗、门框
    const cy0 = tier ? 3.95 : 2.7, cy1 = tier ? 4.55 : 3.3, cm = new THREE.MeshBasicMaterial({ color: 0xffffff }); const cp = new THREE.Mesh(new THREE.PlaneGeometry(D - 1.2, cy1 - cy0).rotateY(-Math.PI / 2), cm); cp.position.set(W / 2 - 0.012, (cy0 + cy1) / 2, 0); this.scene.add(cp); this.dayMats.push({ m: cm, c: new THREE.Color(0xb9cbc6), night: 0.05, day: 0.75 }); for (const y of [cy0, cy1]) k.box(W / 2 - 0.02, 0, y - 0.03, y + 0.03, 0.05, D - 1.2, black); for (let z = -D / 2 + 0.6; z <= D / 2 - 0.55; z += (D - 1.2) / 10) k.box(W / 2 - 0.02, z, cy0, cy1, 0.05, 0.05, black);
    const cream = 0xd6d3bf, bz = -D / 2 + (tier ? 0.85 : 0.7), by = tier ? this.heightAt(0, bz) : 0; for (const [z, y] of [[bz, by], [front - 3.1, 0]]) { if (this.passage && z>0) continue; for (const s of [-1, 1]) k.box(W / 2 - 0.04, z + s * 0.69, y, y + 2.27, 0.1, 0.08, 0x565b5e); k.box(W / 2 - 0.04, z, y + 2.2, y + 2.28, 0.1, 1.46, 0x565b5e); }
    k.box(W / 2 - 0.05, bz, by, by + 2.2, 0.1, 1.3, cream); doorTrim(k, W / 2 - .1, bz, by, -1, cream, 0x565b5e); this.sign(canvasTex(128, 64, (g) => { g.fillStyle = '#22543d'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff'; g.font = `bold 36px ${T.FONT}`; g.textAlign = 'center'; g.fillText('后门', 64, 45); }), W / 2 - 0.03, by + 2.44, bz, 0.5, 0.25, -Math.PI / 2, 0.6);
    k.box(W / 2 - 0.02, front - (this.passage?4.81:4.05), 1.25, 1.38, 0.03, 0.24, 0xf4f4f2); // 门边的灯控开关
    this.spots.push({ x: W / 2 - 0.8, z: bz, r: 1.15, label: '从后门离开', act: 'back' }); this.back = { x: W / 2 - 1.2, z: bz, yaw: -Math.PI / 2 }; this.aisle = tier ? [-3.18, 3.18] : [-0.98]; this.ends = blocks.flatMap(([bx, n]) => [bx - (n * sw) / 2 - 0.42, bx + (n * sw) / 2 + 0.42]);
    const timber = worn(new THREE.MeshStandardMaterial({ vertexColors: true, map: grainTex(.72), roughness: 0.42 }), 'wood');
    const tile = T.tileTex(); this.add(paving.build(), new THREE.MeshStandardMaterial({ map: tile.map, normalMap: tile.normalMap, color: 0x83868a, roughness: .4 }), false);
    const hw = W / 2;
    if (tier) {
      // 侧墙吸音板在前门与后门之间，下沿随台阶抬高
      for (let i = 0; i < 4; i++) { const z = 3.1 - i * 2.35; acoustic(k, desk, hw, z, Math.max(1.05, this.heightAt(0, z - 1) + 1), 3.72, 1.86); }
      wallLines(k, hw, 4, -6.2, []);
    } else {
      const cloth = new ColoredMesher(); drapes(cloth, k, -hw + .26, D, 3, .72, H - .34, [0x8ea6b4, 0xb9b3a0, 0x7f9c96][kind]);
      this.add(cloth.build(), worn(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide }), 'cloth'));
      // 走廊一侧：展板、两幅招贴、插座线槽、清洁角
      const by0 = 1.12, bh = 1.2, bw = 2.5, wz = -.9; this.sign(canvasTex(1200, 576, g => bulletin(g, 1200, 576)), hw - .034, by0 + bh / 2, wz, bw, bh, -Math.PI / 2, 0);
      k.box(hw - .014, wz, by0 - .03, by0 + bh + .03, .028, bw + .06, 0xb9bdbf); for (const h of [by0 - .015, by0 + bh + .015]) k.box(hw - .024, wz, h - .015, h + .015, .048, bw + .06, 0xc6cacb); for (const s of [-1, 1]) k.box(hw - .024, wz + s * (bw / 2 + .015), by0, by0 + bh, .048, .03, 0xc6cacb);
      this.posters([[hw, 1.15, 5, true], [hw, -3.1, 4, true]], 1.75);
      wallLines(k, hw, -4.7, 2, [-3.6, -1, 1.4]); cleaning(k, hw - .2, -4.55); k.solid(hw - .2, -4.2, .36, 1.1, 1);
      k.box(hw - .02, 1.85, 1.28, 1.42, .04, .12, 0xf4f4f2); k.box(hw - .042, 1.85, 1.35, 1.395, .004, .07, 0x9fb7a4);
    }
    this.scene.add(wood.mesh(timber)); this.add(desk.build(), timber);
    this.doorAt(W / 2 - 0.05, front - 3.1, 'x', -1, '离开', cream); const free = this.seats[Math.floor(this.seats.length * 0.3)]; free.taken = true; this.me = free; this.maxCam = tier ? 5 : 3.6;
  }
  /** 一排 n 座条纹靠背木椅，中心在 (x, z)，朝向 rot（0 或 π） */
  private bench(w: Kit, k: Kit, x: number, z: number, y: number, n: number, col: number, rot: number) {
    const f = rot ? -1 : 1, sw = 0.58, dark = 0x3a3e43; for (let i = 0; i < n; i++) { const cx = x + (i - (n - 1) / 2) * sw, bz = z - f * 0.24; w.box(cx, z + f * 0.02, y + 0.425, y + 0.46, 0.5, 0.4, col); w.box(cx, bz, y + 0.5, y + 0.56, 0.52, 0.03, col); w.box(cx, bz, y + 0.81, y + 0.885, 0.53, 0.034, col); w.box(cx, bz, y + 0.885, y + 0.91, 0.36, 0.034, col); for (let s = 0; s < 7; s++) w.box(cx + (s - 3) * 0.077, bz, y + 0.56, y + 0.81, s % 6 ? 0.044 : 0.056, 0.024, col); }
    for (let i = 0; i <= n; i++) { const cx = x + (i - n / 2) * sw + (i ? (i === n ? -0.03 : 0) : 0.03); k.box(cx, z - f * 0.14, y, y + 0.44, 0.045, 0.07, dark); k.box(cx, z - f * 0.05, y, y + 0.03, 0.06, 0.42, dark); k.box(cx, z - f * 0.215, y + 0.4, y + 0.62, 0.03, 0.03, dark); }
  }
  private bg: HTMLCanvasElement | null = null;
  /** 黑板写字；shown 为已经写出的字数，省略则整页写完 */
  board(lines: string[], shown = 1e9) { if (!this.screen) return; this.project(lines); const m = this.screen.material as THREE.MeshStandardMaterial; let bg = this.bg; if (!bg) { bg = this.bg = document.createElement('canvas'); bg.width = 1536; bg.height = 360; const g = bg.getContext('2d')!; chalkGround(g, 1536, 360); }
    const draw = (g: CanvasRenderingContext2D) => { g.drawImage(bg, 0, 0); g.fillStyle = 'rgba(245,248,240,.94)'; g.textAlign = 'left'; let n = shown; lines.forEach((l, i) => { g.font = `${i ? '54px' : '600 92px'} "KaiTi","STKaiti",${T.FONT}`; const x = 768 - g.measureText(l).width / 2; if (n > 0) g.fillText(l.slice(0, n), x, i ? 222 + (i - 1) * 78 : 128); n -= l.length; }); };
    if (m.map) { draw((m.map.image as HTMLCanvasElement).getContext('2d')!); m.map.needsUpdate = true; } else { m.map = canvasTex(1536, 360, draw); m.color.set(0xffffff); m.needsUpdate = true; } }

  // ---------------------------------------------------------------- 图书馆与饭堂共用
  private add(g: THREE.BufferGeometry, m: THREE.Material, cast = true) { const q = new THREE.Mesh(g, m); q.castShadow = cast; q.receiveShadow = true; this.scene.add(q); return q; }
  private surfaces() {
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
    const steel = std({ roughness: .36, metalness: .32 });
    return { wood: std({ map: grainTex(.62), roughness: .46 }), paint: std({ roughness: .62 }), steel: this.gloss?.apply(steel, 'steel') ?? steel, food: std({ roughness: .34 }),
      glass: std({ transparent: true, opacity: .15, roughness: .06, depthWrite: false }) };
  }
  /** 每个座位一把椅子，按座位的位置和朝向摆 */
  private chairs(g: THREE.BufferGeometry, m: THREE.Material, tint?: number[]) {
    const im = new THREE.InstancedMesh(g, m, this.seats.length), q = new THREE.Matrix4(), c = new THREE.Color();
    this.seats.forEach((s, i) => { im.setMatrixAt(i, q.makeRotationY(s.rot).setPosition(s.x, s.y, s.z)); if (tint) im.setColorAt(i, c.setHex(tint[Math.floor(i / 4) % tint.length])); });
    im.castShadow = im.receiveShadow = true; this.scene.add(im);
  }
  /** 60 厘米见方的吊顶板，龙骨压出细缝；空调出风口嵌在其中 */
  private panelCeiling(W: number, D: number, vents: [number, number][], draw = ceilingPanel) {
    const m = new Mesher(), y = this.H - .004, t = repeat(256, 256, g => draw(g, 256));
    m.quad([-W / 2, y, D / 2], [-W / 2, y, -D / 2], [W / 2, y, -D / 2], [W / 2, y, D / 2], [0, -1, 0], [0, 0, D / .6, W / .6]);
    this.add(m.build(), new THREE.MeshStandardMaterial({ map: t, roughness: .95 }), false);
    for (const [x, z] of vents) {
      const k = this.kit, h = this.H; k.box(x, z, h - .035, h, .96, .96, 0xe9e9e4); k.box(x, z, h - .04, h - .034, .5, .5, 0xc9cac5);
      for (let i = -3; i <= 3; i++) k.box(x + i * .066, z, h - .046, h - .039, .03, .48, 0x8f938f);
      for (const s of [-1, 1]) { k.box(x + s * .36, z, h - .042, h - .034, .06, .72, 0x3a3e40); k.box(x, z + s * .36, h - .042, h - .034, .72, .06, 0x3a3e40); }
    }
  }
  /** 带细边框的海报。ry 为 π 时挂在 +z 墙，-π/2 时挂在 +x 墙 */
  private posters(at: [number, number, number, boolean?][], y: number) {
    for (const [x, z, k, side] of at) {
      const w = .84, h = 1.16;
      if (side) this.kit.box(x - .012, z, y - h / 2 - .03, y + h / 2 + .03, .024, w + .06, 0x4a4540); else this.kit.box(x, z - .012, y - h / 2 - .03, y + h / 2 + .03, w + .06, .024, 0x4a4540);
      this.sign(canvasTex(420, 580, g => poster(g, 420, 580, k)), side ? x - .026 : x, y, side ? z : z - .026, w, h, side ? -Math.PI / 2 : Math.PI, 0);
    }
  }

  // ---------------------------------------------------------------- 图书馆
  private library() {
    const W = 24, D = 20, k = this.kit, r = this.r; this.gloss = new Gloss({ W, D, H: this.H, px: 3, ox: 1.5, sx: .27, pz: 3.6, oz: -.2, sz: .56, win: { y0: .5, y1: this.H - .5, n: 7 }, polish: 1.35, strips: BAND.lamps.map(x => [x, .04]), gap: [-2.4, 3.2] }); const M = this.surfaces();
    this.shell(W, D, { tex: { map: repeat(1024, 1024, g => stripeFloor(g, 1024)) }, s: 2.4, col: 0xffffff, gloss: this.gloss }, 0xece8de, 0xece8de, { y0: .5, y1: this.H - .5, n: 7, frame: 0x33302e });
    const at = Array.from({ length: 6 }, (_, i) => ({ x: 6.6, z: -D / 2 + 1.8 + i * 2.15, L: 8 })), { wood, vol, steel } = stacks(at, r);
    at.forEach(({ x, z, L }, i) => {
      this.collider.addRing(Float32Array.of(x - L / 2, z - 0.33, x + L / 2, z - 0.33, x + L / 2, z + 0.33, x - L / 2, z + 0.33), 0, 2.2); this.blob(x, z, L + 0.8, 1.6);
      // 侧板上的橙色分类牌，两角各一枚架号
      const [code, name, ...lines] = [['TP', '自动化技术', 'TP2 自动化技术及设备', 'TP3 计算技术、计算机', 'TP7 遥感技术'], ['TH', '机械工业', 'TH11 机械学', 'TH12 机械设计', 'TH16 机械制造'], ['TM', '电工技术', 'TM1 电工基础理论', 'TM3 电机', 'TM7 输配电工程'], ['O', '数理科学', 'O1 数学', 'O3 力学', 'O4 物理学'], ['I', '文学', 'I2 中国文学', 'I3 亚洲文学', 'I7 美洲文学'], ['K', '历史地理', 'K2 中国史', 'K8 传记', 'K9 地理']][i];
      this.sign(canvasTex(320, 320, (g) => shelfTag(g, 320, code, name, lines)), x - L / 2 - .008, 1.58, z, .32, .32, -Math.PI / 2, .05);
      for (const s of [-1, 1]) steel.color(0xf6f4ec).box(x - L / 2 - .003, z + s * .26, 2.02, 2.08, .006, .1);
    });
    wallCase(wood, vol, -11.6, 1.2, -D / 2, 2.6, r); k.solid(-5.2, -D / 2 + .18, 12.8, .36, 2.6); this.blob(-5.2, -D / 2 + .3, 13.6, 1.1);
    this.spots.push({ x: 2, z: -3.6, r: 1.9, label: '在书架上找一本书', act: 'book' });
    for (const [tx, tz] of [[-8.6, -6.6], [-8.6, -2.6], [-8.6, 1.4], [-3.4, -6.6], [-3.4, -2.6], [-3.4, 1.4]]) {
      readingTable(wood, steel, tx, tz); k.solid(tx, tz, 3.2, 1.3, 0.8); this.blob(tx, tz, 4.2, 3);
      for (const a of [-1, 0, 1]) for (const s of [-1, 1]) this.seats.push({ x: tx + a * 1.0, y: 0, z: tz + s * 0.95, rot: s < 0 ? 0 : Math.PI, h: 0.46 });
    }
    this.chairs(woodChair(), M.wood);
    serviceDesk(wood, steel, vol, 6.8, 7.2, r); k.solid(6.8, 7.2, 5.2, 0.85, 1.2); this.blob(6.8, 7.2, 6, 1.8); this.staff.push({ x: 6.8, z: 8.2, rot: Math.PI }); this.spots.push({ x: 6.8, z: 6.2, r: 1.4, label: '和图书管理员说话', act: 'librarian' });
    const hall = libraryHall(W, D, this.H, this.seats); hall.put(-2, D / 2, Math.PI, p => doubleDoor(p)); this.furnish(hall, M, libraryArt, true);
    for (let i = 0; i < 5; i++) for (const x of [-10.5, -7.5, -4.5, 4.5, 7.5, 10.5]) this.troffer(x, -7.4 + i * 3.6, .54, 1.12);
    this.panelCeiling(W, D, [[-9, -2], [-9, 5.2], [-3, 1.6], [6, -2], [6, 5.2]], gridCeiling);
    this.add(wood.build(), M.wood); this.add(vol.build(), M.paint); this.add(steel.build(), M.steel);
    // 墙面挂板
    const H = this.H, panels = hall.tile, wall = (ax: number, az: number, bx: number, bz: number, n: number[]) => panels.quad([ax, 0, az], [bx, 0, bz], [bx, H, bz], [ax, H, az], n, [0, 0, Math.hypot(bx - ax, bz - az) / 2.4, H / 4.4]);
    wall(-W / 2, -D / 2 + .006, W / 2, -D / 2 + .006, [0, 0, 1]); wall(W / 2 - .006, -D / 2, W / 2 - .006, D / 2, [-1, 0, 0]); wall(W / 2, D / 2 - .006, -W / 2, D / 2 - .006, [0, 0, -1]);
    this.add(panels.build(), new THREE.MeshStandardMaterial({ map: repeat(768, 1408, g => cladding(g, 768, 1408)), roughness: .3 }), false);
    // 窗外的米色百叶与护栏
    for (let i = 0; i < 7; i++) k.box(-W / 2 - .5, 0, 2.86 + i * .16, 2.88 + i * .16, .15, D, 0xd9cfb8);
    for (let i = 0; i <= 14; i++) k.box(-W / 2 - .5, -D / 2 + i * D / 14, .3, i % 2 ? 1.05 : 4, .035, .035, i % 2 ? 0x6a6c6c : 0xcfc5ae); for (const y of [.45, .75, 1.05]) k.box(-W / 2 - .5, 0, y, y + .03, .03, D, 0x6a6c6c);
    this.posters([[-9.4, D / 2, 4], [-7.9, D / 2, 5], [-6.4, D / 2, 7], [W / 2, 6.3, 6, true]], 1.95);
    this.sign(canvasTex(1024, 160, (g) => { g.fillStyle = '#16202e'; g.fillRect(0, 0, 1024, 160); g.fillStyle = '#f3efe6'; g.font = `bold 72px ${T.FONT}`; g.textAlign = 'center'; g.fillText('图 书 馆 · 三 楼 阅 览 区', 512, 104); }), 6.8, 2.75, D / 2 - 0.07, 5.4, 0.85, Math.PI, 0.12);
    this.wallClock(-2, 2.98, D / 2);
    this.sign(canvasTex(1536, 160, (g) => { g.fillStyle = '#6b2c22'; g.fillRect(0, 0, 1536, 160); g.fillStyle = '#f0dcae'; g.font = `600 104px "KaiTi","STKaiti",${T.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; ['博 学', '审 问', '慎 思', '明 辨', '笃 行'].forEach((s, i) => g.fillText(s, 160 + i * 304, 84)); }), -2.7, 3.35, -D / 2 + .012, 6, .625, 0, 0);
    this.doorAt(-2, D / 2 - 0.05, 'z', -1); this.me = this.seats[26]; this.me.taken = true; this.maxCam = 5;
  }
  /** 门上方的电子钟 */
  private wallClock(x: number, y: number, z: number) { this.kit.box(x, z - .025, y - .14, y + .14, .7, .05, 0x101012); this.clock = this.sign(canvasTex(384, 144, () => {}), x, y, z - .054, .66, .25, Math.PI, .75); }

  // ---------------------------------------------------------------- 饭堂
  private canteen() {
    const W = 26, D = 18, H = this.H, k = this.kit; this.gloss = new Gloss({ W, D, H, ...CEILING, win: { y0: .9, y1: H - .6, n: 6 }, polish: 1.7 }); const M = this.surfaces(), back = -D / 2 + .25, z = -D / 2 + 2, accents = [0xb8402f, 0xc67a2e, 0x3c7a62, 0x38638a];
    this.shell(W, D, { tex: { map: repeat(1024, 1024, g => polishedFloor(g, 1024)) }, s: 3.2, col: 0xffffff, gloss: this.gloss }, 0xf4f1ea, 0xe3dccd, { y0: 0.9, y1: H - 0.6, n: 6, frame: 0x54595c });
    const stalls = accents.map((accent, i) => ({ x: -9 + i * 5.6, z, L: 5, accent })), names = ['粉面档', '烧腊档', '盖饭档', '风味档'], foods = (CANTEENS[this.title] ?? CANTEENS['第一饭堂']).main;
    const { geo: kitchen, steam: puffs } = serveStalls(stalls, H, back); this.add(kitchen.body, M.paint); this.add(kitchen.steel, M.steel); this.add(kitchen.glass, M.glass, false); this.add(kitchen.food, M.food); this.add(kitchen.wood, M.wood);
    stalls.forEach(({ x, L, accent }, i) => {
      k.solid(x, z, L, 0.95, 1.1); this.blob(x, z + .3, L + .5, 1.5); const css = `#${accent.toString(16).padStart(6, '0')}`;
      k.box(x, z - 0.2, 2.55, 3.15, 5.6, 0.12, 0x2a2220); this.lightPanels.box(x, z - .32, 2.53, 2.552, L - .1, .06, 0, 1, true);
      this.sign(canvasTex(1024, 120, (g) => stallSign(g, 1024, 120, names[i], css)), x, 2.85, z - 0.138, L + .3, .59, 0, .62);
      this.sign(canvasTex(1536, 258, (g) => menuBoard(g, 1536, 258, foods.map((_, q) => foods[(q + i) % foods.length]), css, i)), x, 2.12, back + .045, 4.3, .72, 0, .42); k.box(x, back + .02, 1.73, 2.51, 4.4, .04, 0x2a2826);
      this.staff.push({ x, z: z - 1, rot: 0 }); this.spots.push({ x, z: z + 1.1, r: 1.5, label: `看看${names[i]}有什么`, act: 'order' });
    });
    // 招牌上沿的暖金灯带、档口之间的灯箱
    this.sign(canvasTex(16, 128, (g) => { const c = g.createLinearGradient(0, 0, 0, 128); c.addColorStop(0, '#a8742c'); c.addColorStop(.6, '#f2bd58'); c.addColorStop(1, '#ffe7a6'); g.fillStyle = c; g.fillRect(0, 0, 16, 128); }), -.6, 3.34, z - .138, 22.7, .34, 0, .75);
    { const t = canvasTex(128, 384, g => lightBox(g, 128, 384)); for (const x of [-6.2, -.6, 5]) { k.box(x, z - .03, 1.02, 2.5, .5, .12, 0x2a2220); this.sign(t, x, 1.76, z + .032, .44, 1.32, 0, .7); } }
    // 后厨墙、招牌上方的吊墙和两端封墙
    k.box(0, -D / 2 + 0.2, 0, H, W, 0.1, 0xe9e2d4); k.box(-.6, z - .2, 3.15, H, 22.7, .1, 0x35302d);
    for (const [a, b] of [[-W / 2, -11.95], [10.75, W / 2]]) k.box((a + b) / 2, z - .12, 0, H, b - a, .1, 0xeae5d8);
    k.box(11.9, z - .06, 0, 2.1, .95, .03, 0xb9bfc2); k.box(11.55, z - .035, .98, 1.06, .1, .03, 0x5e6468); k.solid(0, (z - D / 2) / 2 - .05, W, D / 2 + z - .1, 3);
    // 墙面釉面砖：后厨整面，餐厅到腰线
    const tiles = new Mesher(), tt = canvasTex(256, 256, g => wallTile(g, 256)); tt.wrapS = tt.wrapT = THREE.RepeatWrapping;
    const face = (a: number[], b: number[], n: number[], y1: number) => tiles.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, [0, 0, Math.hypot(b[0] - a[0], b[1] - a[1]) / .8, y1 / .8]);
    face([-W / 2, back + .006], [W / 2, back + .006], [0, 0, 1], 3.2); face([W / 2 - .008, z], [W / 2 - .008, D / 2], [-1, 0, 0], 1.1); face([-W / 2 + .008, D / 2], [-W / 2 + .008, z], [1, 0, 0], .86);
    for (const [a, b] of this.passage ? [[W / 2, 4.76], [3.24, -W / 2]] : [[W / 2, -W / 2]]) { face([a, D / 2 - .008], [b, D / 2 - .008], [0, 0, -1], 1.1); k.box((a + b) / 2, D / 2 - .012, 1.1, 1.145, a - b, .024, 0xc27a45); }
    k.box(W / 2 - .012, 1, 1.1, 1.145, .024, 16, 0xc27a45);
    const hall = canteenHall(W, D, H); if (!this.passage) hall.put(4, D / 2, Math.PI, p => doubleDoor(p, 0x8f979b, 0x5e676c)); this.furnish(hall, M, canteenArt); this.puffs = steam([...puffs, ...hall.steam]); this.scene.add(this.puffs.mesh);
    { const o = tiles.count, t = hall.tile; tiles.pos.push(...t.pos); tiles.nor.push(...t.nor); tiles.uv.push(...t.uv); for (const i of t.idx) tiles.idx.push(o + i); }
    this.add(tiles.build(), new THREE.MeshStandardMaterial({ map: tt, color: 0xf2e9d8, roughness: .24 }), false);
    const spots: [number, number][] = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
      const x = -9.8 + i * 4.7, zz = -2.8 + j * 2.9; spots.push([x, zz]); k.solid(x, zz, 1.9, 0.8, 0.8); this.blob(x, zz, 2.8, 2.6);
      for (const s of [-1, 1]) for (const a of [-0.48, 0.48]) this.seats.push({ x: x + a, y: 0, z: zz + s * 0.72, rot: s < 0 ? 0 : Math.PI, h: 0.46 });
    }
    const tube = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3 });
    const set = diningTables(spots, [0xe6c088, 0xdfb67b]), chair = bentChair(); this.add(set.wood, M.wood); this.add(set.steel, tube); this.add(set.bits, M.paint);
    this.chairs(chair.shell, M.wood); this.chairs(chair.frame, tube);
    for (const [x, z] of [[-9.8, 1.55], [-.4, 1.55], [9, 1.55], [-5.1, 5.45], [4.3, 5.45], [-5.1, -2.35], [4.3, -2.35]]) this.fan(x, z, 0xe9ecee, .72);
    this.posters([[-9.6, D / 2, 0], [-8.1, D / 2, 1], [-1.4, D / 2, 2], [8.2, D / 2, 3], [9.7, D / 2, 0]], 1.98); this.wallClock(4, 2.98, D / 2);
    this.doorAt(4,D/2-.05,'z',-1);
    // 最后一排椅背在 z=6.62，进场时落在门内横向过道，避开取餐队伍和就坐者。
    if (this.passage) this.spawn={x:5.68,z:7.44,yaw:Math.PI};
    this.me = this.seats[37]; this.me.taken = true; this.maxCam = 5.2;
  }

  // ---------------------------------------------------------------- 宿舍（上床下桌）
  private dormView?: ReturnType<typeof dressDorm>;
  private levelView?: ReturnType<typeof dressLevels>;
  get residentsVisible() { return this.dormView?.bedroom.visible ?? true; }
  private dorm(card?: DormCard) {
    const room=buildDormRoom(this.kit,this.H,this.access,this.r,this.lightPanels);
    this.spawn=room.spawn; this.seats=room.seats; this.me=room.me; this.bed=room.bed; this.spots=room.spots;
    this.maxCam=2.65;
    this.fan(0,0,0xe1e3de,.324);
    for (const seat of this.seats) {
      this.blob(seat.x*1.43,seat.z,1.98,2.418);
      this.blob(seat.x,seat.z,.91,.94);
      this.blob(seat.x*1.33,Math.sign(seat.z)*.361,1.754,1.234);
    }
    this.blob(-1.17,2.658,1.64,.96);
    this.blob(1.236,2.665,1.64,.96);
    this.blob(-1.461,-3.789,1.644,2.1);
    const art=canvasTex(ART_SIZE,ART_SIZE,g=>dormArt(g,this.title,card));
    this.dormView=dressDorm(this.scene,room.p,room.floor,grainTex(.215),art,
      this.windowMat.color,this.sun,this.hemi,this.lamps);
    this.dormView.bedroom.add(...this.fans);
    if (this.access && room.levels) {
      this.levelView=dressLevels(this.scene,this.access,room.levels,canvasTex(SIGN_SIZE,SIGN_SIZE,drawSigns),
        this.lamps,this.sun,this.dormView);
    }
  }

  // ---------------------------------------------------------------- Space 接口
  /** 投影：换页时重画幻灯片；没上课时幕布是收起来的 */
  private project(lines: string[]) {
    const key = lines.join('|'); if (!this.slides.length || key === this.slideKey) return; this.slideKey = key; const m = this.slides[0].material as THREE.MeshStandardMaterial, draw = (g: CanvasRenderingContext2D) => slide(g, 1024, 720, lines);
    if (m.map) { draw((m.map.image as HTMLCanvasElement).getContext('2d')!); m.map.needsUpdate = true; } else { m.map = m.emissiveMap = canvasTex(1024, 720, draw); m.needsUpdate = true; } for (const s of this.slides) s.visible = true;
  }
  /** 墙上的电子钟，按游戏时间走 */
  private setClock(hour: number) { const min = Math.floor(hour * 60 + 1e-6); if (!this.clock || min === this.clockMin) return; this.clockMin = min; const t = (this.clock.material as THREE.MeshStandardMaterial).map!; ledClock((t.image as HTMLCanvasElement).getContext('2d')!, 384, 144, min); t.needsUpdate = true; }
  heightAt(x: number, z: number, y=0, treads=false): number {
    if (this.access) return this.access.heightAt(x,z,y,treads);
    for (const s of this.steps) if (z >= s.z0 && z < s.z1) return s.y;
    return 0;
  }
  flightAt(x: number, z: number, y: number) { return this.access?.flightAt(x,z,y); }
  cameraGrade(x:number, z:number, y:number, yaw:number) {
    const f=this.flightAt(x,z,y);
    if(!f) return 0;
    const u=(x-f.ax)/f.dx;
    const a=Math.max(0, Math.min(1, 1+Math.min(u,1-u)*f.length/.54));
    return Math.sin(yaw)*f.rise/f.dx*a;
  }
  ceilingAt(x=0, z=0, y=0) { return this.access?.ceilingAt(x,z,y) ?? this.H; }
  surfaceAt(): Surf { return Surf.Building; }
  /** 日夜随外面的时间变化 */
  update(dt: number, hour: number, night: number, env: THREE.Texture | null, sky: THREE.Color, overcast: number, viewer: THREE.Vector3, reflectFrom?: THREE.Camera) {
    this.setClock(hour);
    this.scene.environment = env; this.scene.environmentIntensity = 0.25; const day = 1 - night;
    this.windowMat.color.copy(sky).multiplyScalar(0.35 + day * 1.25); this.sun.intensity = day * 2.6 * (1 - overcast * 0.8); this.hemi.intensity = 1.15 + day * 0.65; this.lamps.emissiveIntensity = 1.2 + night * 0.9; for (const q of this.dayMats) { const v = q.night + (q.day - q.night) * day; if (q.m instanceof THREE.MeshStandardMaterial) q.m.emissive.copy(q.c).multiplyScalar(v); else q.m.color.copy(q.c).multiplyScalar(v); } for (const f of this.fans) f.rotation.y += dt * 9;
    this.dormView?.update(dt,hour,day,overcast,reflectFrom);
    this.slideDoor?.();
    this.levelView?.(viewer,day,this.life);
    if (this.leaves) {
      // 在本地房间坐标里将日照方向转向窗墙，随课表时间移动斜影。阴天保留天光。
      const elevation = Math.max(0,Math.sin((hour-6)*Math.PI/12));
      const clear = day*(1-overcast);
      const warmth = (1-elevation)*clear;
      this.sun.position.set(-15,3.4+10.8*elevation,Math.cos((hour-6)*Math.PI/12)*10);
      this.sun.color.setRGB(1,.97-warmth*.38,.87-warmth*.54);
      this.sun.intensity = clear*(3.36+warmth*1.64);
      // 图书馆和饭堂进深大，靠成排的顶灯补光
      const deep = this.kind==='library' || this.kind==='canteen' ? .62 : 0;
      this.hemi.intensity = 1.28+deep+.2*day-.65*warmth;
      this.scene.environmentIntensity = .16;
      // 逆光树叶透光只随白天和晴朗度变化，熄灯后窗外保持暗色。
      this.outside?.(day);
      this.leaves.emissiveIntensity = .19*day+.43*warmth;
      // 饭堂是大面积发光膜，亮度压低，免得泛光漫成一片
      this.lamps.emissiveIntensity = this.kind==='canteen' ? .78-clear*.18 : 1.64-clear*(deep ? .5 : 1.22);
      this.gloss?.update((.12+.88*(1-overcast*.5))*day*1.5,.35+(this.kind==='canteen' ? 1.1 : this.lamps.emissiveIntensity)*.75);
      this.puffs?.update(dt,.75+.2*day);
    }
  }
  dispose() {
    this.clear?.();
    this.dormView?.dispose();
    const materials = new Set<THREE.Material>();
    this.scene.traverse(o => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) materials.add(m);
    });
    for (const m of materials) {
      // 瓷砖和树叶图集由室外场景共享。仅回收本房间生成的画布。
      const tex = (m as THREE.MeshStandardMaterial).map;
      if (tex?.userData.room) tex.dispose();
      m.dispose();
    }
    this.sun.shadow.dispose();
  }
}

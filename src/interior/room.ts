// 室内房间：每间都是独立场景，实现 Space 接口，角色和镜头可直接复用。
import * as THREE from 'three';
import { Collider, Surf, type Space } from '../world/campus';
import { Mesher } from '../world/geo';
import * as T from '../engine/textures';
import { makeRng, pick, type Rng } from '../util/math';

export interface Seat { x: number; y: number; z: number; rot: number; h: number; taken?: boolean }
export interface RoomSpot { x: number; z: number; r: number; label: string; act: string }
export type RoomKind = 'class' | 'hall' | 'library' | 'canteen' | 'dorm';

/** 按顶点着色合并的盒子拼装器 */
class Kit {
  m = new Mesher().attr('color', 3); private c = new THREE.Color();
  constructor(readonly col: Collider) {}
  private fill(n0: number, hex: number, k = 1) { this.c.set(hex); for (let i = n0; i < this.m.count; i++) this.m.ex('color', this.c.r * k, this.c.g * k, this.c.b * k); }
  box(x: number, z: number, y0: number, y1: number, sx: number, sz: number, hex: number, rot = 0) { const n = this.m.count; this.m.box(x, z, y0, y1, sx, sz, rot, 1, true); this.fill(n, hex); return this; }
  quad(a: number[], b: number[], c: number[], d: number[], nrm: number[], hex: number) { const n = this.m.count; this.m.quad(a, b, c, d, nrm); this.fill(n, hex); }
  /** 家具碰撞框（镜头可穿过） */
  solid(x: number, z: number, sx: number, sz: number, y1: number, y0 = 0) { const a = x - sx / 2, b = x + sx / 2, c = z - sz / 2, d = z + sz / 2; this.col.addLine(Float32Array.of(a, c, b, c, b, d, a, d, a, c), y0, y1, true); }
  mesh() { const g = new THREE.Mesh(this.m.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 })); g.castShadow = g.receiveShadow = true; return g; }
}
const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
/** 家具脚下的柔和接触阴影 */
const blobTex = () => canvasTex(64, 64, (g) => { const k = g.createRadialGradient(32, 32, 4, 32, 32, 32); k.addColorStop(0, 'rgba(0,0,0,.55)'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); });

export class Room implements Space {
  scene = new THREE.Scene(); collider = new Collider(); seats: Seat[] = []; spots: RoomSpot[] = []; spawn = { x: 0, z: 0, yaw: 0 }; bed: Seat | null = null; teacher: { x: number; y: number; z: number; rot: number } | null = null; staff: { x: number; z: number; rot: number }[] = []; me: Seat | null = null; /** 后门：进来时站的位置 */ back: { x: number; z: number; yaw: number } | null = null; /** 教室里前后走动的过道 */ aisle: number[] = []; /** 每排座位两端能站人的 x；排间太窄，起身时直接走到这里 */ ends: number[] = [];
  private steps: { z0: number; z1: number; y: number }[] = []; private kit = new Kit(this.collider); private sun = new THREE.DirectionalLight(0xfff0d8, 2.4); private hemi = new THREE.HemisphereLight(0xffffff, 0xd2cec6, 1.5); private lamps: THREE.MeshStandardMaterial; private windowMat: THREE.MeshBasicMaterial; private blobs: THREE.Matrix4[] = []; private fans: THREE.Object3D[] = []; private screen: THREE.Mesh | null = null; private r: Rng;
  maxCam = 4.2; private clock: THREE.Mesh | null = null; private clockMin = -1;

  constructor(readonly kind: RoomKind, readonly title: string, readonly H = 3.5, seed = 1) {
    this.r = makeRng(seed); const s = this.scene; s.background = new THREE.Color(0x20242a); s.add(this.hemi, this.sun, this.sun.target);
    this.lamps = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e6, emissiveIntensity: 1.6 }); this.windowMat = new THREE.MeshBasicMaterial({ color: 0xbfe0ff });
    const sh = this.sun.shadow; this.sun.castShadow = true; sh.mapSize.set(2048, 2048); sh.bias = -0.0006; sh.normalBias = 0.03; const c = sh.camera; c.left = c.bottom = -17; c.right = c.top = 17; c.near = 1; c.far = 60;
    ({ class: () => this.classroom(false), hall: () => this.classroom(true), library: () => this.library(), canteen: () => this.canteen(), dorm: () => this.dorm() })[kind]();
    s.add(this.kit.mesh()); const bt = new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.55 }), im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bt, Math.max(1, this.blobs.length)); im.count = this.blobs.length; this.blobs.forEach((m, i) => im.setMatrixAt(i, m)); im.frustumCulled = false; im.renderOrder = 1; s.add(im);
  }
  private blob(x: number, z: number, sx: number, sz: number, y = 0) { this.blobs.push(new THREE.Matrix4().makeScale(sx, 1, sz).setPosition(x, y + 0.012, z)); }

  /** 四面墙 + 地板 + 天花 + 一侧整排窗。x 从 -W/2 到 W/2，z 从 -D/2 到 D/2；窗在 -x 一侧 */
  private shell(W: number, D: number, floor: { tex: T.Pbr; s: number; col: number }, wall: number, skirt: number, win: { y0: number; y1: number; n: number } | null, wallTop = wall) {
    const H = this.H, k = this.kit, hw = W / 2, hd = D / 2, f = new Mesher(); f.flat([Float32Array.of(-hw, -hd, hw, -hd, hw, hd, -hw, hd)], 0, floor.s); const fm = new THREE.Mesh(f.build(), new THREE.MeshStandardMaterial({ map: floor.tex.map, normalMap: floor.tex.normalMap, color: floor.col, roughness: 0.34 })); fm.receiveShadow = true; this.scene.add(fm);
    const panel = (a: number[], b: number[], n: number[], y0: number, y1: number, c: number) => k.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, c), side = (a: number[], b: number[], n: number[]) => { panel(a, b, n, 0, 1.1, skirt); panel(a, b, n, 1.1, H, wallTop); };
    side([-hw, -hd], [hw, -hd], [0, 0, 1]); side([hw, -hd], [hw, hd], [-1, 0, 0]); side([hw, hd], [-hw, hd], [0, 0, -1]);
    if (!win) side([-hw, hd], [-hw, -hd], [1, 0, 0]);
    else { // 窗墙：下墙、上梁、窗间柱，外面是发光的天空面
      panel([-hw, hd], [-hw, -hd], [1, 0, 0], 0, win.y0, skirt); panel([-hw, hd], [-hw, -hd], [1, 0, 0], win.y1, H, wallTop); const w = D / win.n;
      for (let i = 0; i <= win.n; i++) k.box(-hw - 0.08, -hd + i * w, win.y0, win.y1, 0.24, 0.42, wallTop); for (let i = 0; i < win.n; i++) { const z = -hd + (i + 0.5) * w; k.box(-hw - 0.1, z, win.y0, win.y1, 0.05, 0.05, 0xd8dcdf); k.box(-hw - 0.1, z, (win.y0 + win.y1) * 0.62, (win.y0 + win.y1) * 0.62 + 0.05, 0.05, w, 0xd8dcdf); k.box(-hw + 0.06, z, win.y0 - 0.05, win.y0, 0.3, w, 0xe8e6e0); }
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(D + 4, win.y1 - win.y0 + 1).rotateY(Math.PI / 2), this.windowMat); sky.position.set(-hw - 0.5, (win.y0 + win.y1) / 2, 0); this.scene.add(sky);
    }
    k.quad([-hw, H, hd], [-hw, H, -hd], [hw, H, -hd], [hw, H, hd], [0, -1, 0], 0xf2f1ec);
    this.collider.addRing(Float32Array.of(-hw, -hd, hw, -hd, hw, hd, -hw, hd), -1, H + 2);
    this.sun.position.set(-hw - 9, 11, 5); this.sun.target.position.set(0, 0, 0);
  }
  private light(x: number, z: number, sx: number, sz: number, y = this.H - 0.02) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.05, sz), this.lamps); m.position.set(x, y, z); this.scene.add(m); }
  private fan(x: number, z: number) { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xe9ecee, roughness: 0.4 }); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 14), m)); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.012, 0.13).translate(0.4, 0, 0), m); b.rotation.y = (i * Math.PI * 2) / 3; b.rotation.x = 0.1; g.add(b); } const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 6), m); rod.position.set(x, this.H - 0.22, z); this.scene.add(rod); g.position.set(x, this.H - 0.48, z); this.fans.push(g); this.scene.add(g); }
  private sign(tex: THREE.Texture, x: number, y: number, z: number, w: number, h: number, ry: number, glow = 0.35) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow })); m.position.set(x, y, z); m.rotation.y = ry; this.scene.add(m); return m; }
  private doorAt(x: number, z: number, axis: 'x' | 'z', inward: number, label = '离开') { const k = this.kit; if (axis === 'x') { k.box(x, z, 0, 2.2, 0.1, 1.3, 0x7a4a2c); k.box(x + inward * 0.06, z, 0.95, 1.05, 0.06, 0.14, 0xd0d3d6); } else { k.box(x, z, 0, 2.2, 1.3, 0.1, 0x7a4a2c); k.box(x + 0.4, z + inward * 0.06, 0.95, 1.05, 0.14, 0.06, 0xd0d3d6); } const px = axis === 'x' ? x + inward * 0.75 : x, pz = axis === 'z' ? z + inward * 0.75 : z; this.spots.push({ x: px, z: pz, r: 1.1, label, act: 'exit' }); this.spawn = { x: axis === 'x' ? x + inward * 2.5 : x, z: axis === 'z' ? z + inward * 2.5 : z, yaw: axis === 'x' ? (inward * Math.PI) / 2 : inward > 0 ? 0 : Math.PI }; }
  private chair(x: number, z: number, y: number, rot: number, col: number, h = 0.46) { const k = this.kit, s = Math.sin(rot), c = Math.cos(rot); k.box(x, z, y + h - 0.05, y + h, 0.42, 0.42, col, rot); k.box(x - s * 0.21, z - c * 0.21, y + h, y + h + 0.42, 0.42, 0.04, col, rot); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(x + c * a * 0.18 + s * b * 0.18, z - s * a * 0.18 + c * b * 0.18, y, y + h - 0.04, 0.03, 0.03, 0x4a4e54, rot); }

  // ---------------------------------------------------------------- 教室
  private classroom(tier: boolean) {
    const W = tier ? 17 : 11, D = tier ? 16 : 12.5, k = this.kit, rows = tier ? 8 : 6, z0 = D / 2 - (tier ? 5 : 4.4), pitch = tier ? 1.28 : 1.32, blocks = tier ? [[-5.4, 4], [0, 6], [5.4, 4]] : [[-3.3, 3], [0.7, 4]]; this.shell(W, D, { tex: T.tileTex(), s: 2.4, col: 0xe8e2d6 }, 0xf1efe8, 0x9fc4b4, { y0: 0.95, y1: 2.85, n: tier ? 6 : 4 }); // 前墙在 +z
    const wood = 0xcfa877, front = D / 2; k.box(0, front - 1.1, 0, 0.18, W * 0.72, 2.2, 0xa98d6b); this.steps.push({ z0: front - 2.2, z1: front, y: 0.18 });
    const bw = tier ? 8 : 5.6; k.box(0, front - 0.05, 0.98, 2.42, bw + 0.16, 0.06, 0xb08a5a); const bb = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.3).rotateY(Math.PI), new THREE.MeshStandardMaterial({ color: 0x2d4a40, roughness: 0.9 })); bb.position.set(0, 1.7, front - 0.09); this.scene.add(bb); this.screen = bb; k.box(0, front - 0.14, 0.95, 0.99, bw, 0.12, 0xb08a5a);
    k.box(-W * 0.27, front - 1.35, 0.18, 1.2, 1.1, 0.55, 0x8d6a45); k.box(-W * 0.27, front - 1.33, 1.2, 1.24, 1.2, 0.62, wood); k.box(-W * 0.27 - 0.2, front - 1.3, 1.24, 1.5, 0.42, 0.03, 0x24272b); k.solid(-W * 0.27, front - 1.35, 1.2, 0.7, 1.3); this.teacher = { x: 0.6, y: 0.18, z: front - 1.2, rot: Math.PI };
    for (let i = 0; i < rows; i++) { const y = tier ? i * 0.16 : 0, z = z0 - i * pitch; if (tier && i) { k.box(0, z - 0.12, 0, y, W, pitch, 0xc9c1b2); this.steps.push({ z0: z - 0.12 - pitch / 2, z1: z - 0.12 + pitch / 2, y }); }
      for (const [bx, n] of blocks) { const w = n * 0.62; k.box(bx, z, y + 0.72, y + 0.76, w, 0.42, wood); k.box(bx, z + 0.19, y + 0.3, y + 0.72, w, 0.03, 0xb99a70); for (const s of [-1, 1]) k.box(bx + (s * w) / 2 - s * 0.03, z, y, y + 0.72, 0.04, 0.38, 0x5b636c); k.solid(bx, z, w, 0.42, y + 0.8, y); this.blob(bx, z - 0.2, w + 0.5, 1.2, y);
        for (let s = 0; s < n; s++) { const x = bx - w / 2 + (s + 0.5) * 0.62; this.chair(x, z - 0.5, y, 0, 0x3f7fb0); this.seats.push({ x, y, z: z - 0.5, rot: 0, h: 0.46 }); if (this.r() < 0.35) k.box(x + 0.05, z - 0.02, y + 0.76, y + 0.785, 0.19, 0.26, pick([0xf5f2ea, 0xc7563f, 0x3d6fa5, 0xe0b84a], this.r), this.r() * 0.6 - 0.3); }
        k.solid(bx, z - 0.5, w - 0.1, 0.36, y + 0.6, y); } }
    if (tier) { const last = this.steps[this.steps.length - 1]; k.box(0, last.z0 - (last.z0 + D / 2) / 2, 0, last.y, W, last.z0 + D / 2, 0xc9c1b2); this.steps.push({ z0: -D / 2, z1: last.z0, y: last.y }); }
    for (let i = 0; i < 3; i++) for (const x of tier ? [-5, 0, 5] : [-2.6, 2.6]) this.light(x, -D / 2 + (D * (i + 0.5)) / 3, 0.22, 1.5); if (!tier) for (const z of [-2.5, 1.6]) this.fan(0, z);
    this.sign(canvasTex(512, 128, (g) => { g.fillStyle = '#9e1626'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.font = `bold 58px ${T.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('勤学 · 善思', 256, 66); }), 0, this.H - 0.5, -D / 2 + 0.03, 3, 0.75, 0, 0.1);
    this.clock = this.sign(canvasTex(256, 256, () => {}), W / 2 - 1.2, 2.9, front - 0.04, 0.4, 0.4, Math.PI, 0.1); this.clock.geometry.dispose(); this.clock.geometry = new THREE.CircleGeometry(0.2, 48);
    const bz = -D / 2 + (tier ? 0.85 : 0.7), by = tier ? this.heightAt(0, bz) : 0; k.box(W / 2 - 0.05, bz, by, by + 2.2, 0.1, 1.2, 0x7a4a2c); k.box(W / 2 - 0.11, bz + 0.42, by + 0.95, by + 1.05, 0.06, 0.14, 0xd0d3d6); k.box(W / 2 - 0.09, bz, by + 1.45, by + 1.85, 0.05, 0.3, 0xbfd6de); this.sign(canvasTex(128, 64, (g) => { g.fillStyle = '#22543d'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff'; g.font = `bold 36px ${T.FONT}`; g.textAlign = 'center'; g.fillText('后门', 64, 45); }), W / 2 - 0.03, by + 2.42, bz, 0.5, 0.25, -Math.PI / 2, 0.6); this.spots.push({ x: W / 2 - 0.8, z: bz, r: 1.15, label: '从后门离开', act: 'back' }); this.back = { x: W / 2 - 1.2, z: bz, yaw: -Math.PI / 2 }; this.aisle = tier ? [-3, 3] : [-1.45]; this.ends = blocks.flatMap(([bx, n]) => [bx - n * 0.31 - 0.42, bx + n * 0.31 + 0.42]);
    this.doorAt(W / 2 - 0.05, front - 3.1, 'x', -1); const free = this.seats[Math.floor(this.seats.length * 0.3)]; free.taken = true; this.me = free; this.maxCam = tier ? 5 : 3.6;
  }
  private bg: HTMLCanvasElement | null = null;
  /** 黑板写字；shown 为已经写出的字数，省略则整页写完 */
  board(lines: string[], shown = 1e9) { if (!this.screen) return; const m = this.screen.material as THREE.MeshStandardMaterial; let bg = this.bg; if (!bg) { bg = this.bg = document.createElement('canvas'); bg.width = 1536; bg.height = 360; const g = bg.getContext('2d')!; g.fillStyle = '#2d4a40'; g.fillRect(0, 0, 1536, 360); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; g.fillRect(Math.random() * 1536, Math.random() * 360, 300, 26); } }
    const draw = (g: CanvasRenderingContext2D) => { g.drawImage(bg, 0, 0); g.fillStyle = 'rgba(245,248,240,.94)'; g.textAlign = 'left'; let n = shown; lines.forEach((l, i) => { g.font = `${i ? '54px' : '600 92px'} "KaiTi","STKaiti",${T.FONT}`; const x = 768 - g.measureText(l).width / 2; if (n > 0) g.fillText(l.slice(0, n), x, i ? 222 + (i - 1) * 78 : 128); n -= l.length; }); };
    if (m.map) { draw((m.map.image as HTMLCanvasElement).getContext('2d')!); m.map.needsUpdate = true; } else { m.map = canvasTex(1536, 360, draw); m.color.set(0xffffff); m.needsUpdate = true; } }

  // ---------------------------------------------------------------- 图书馆
  private library() {
    const W = 24, D = 20, k = this.kit, r = this.r; this.shell(W, D, { tex: T.tileTex(), s: 3.2, col: 0xd9c9b2 }, 0xf2efe8, 0xd8c4a4, { y0: 0.4, y1: this.H - 0.5, n: 7 });
    const book = [0x9c2b2f, 0x2f5a88, 0x3e7a57, 0xd6a441, 0x6b4a7c, 0xc9c1ae, 0x2b2f36, 0xb5643a, 0x5d8aa8];
    for (let i = 0; i < 6; i++) { const z = -D / 2 + 1.8 + i * 2.15, x = 6.6, L = 8; k.box(x, z, 0, 0.12, L, 0.62, 0x6d5238); k.box(x, z, 2.18, 2.24, L, 0.62, 0x8a6847); for (let s = 0; s <= 4; s++) k.box(x - L / 2 + (s * L) / 4, z, 0, 2.2, 0.05, 0.62, 0x8a6847); k.box(x, z, 0.1, 2.2, L, 0.03, 0x7a5c3f); this.collider.addRing(Float32Array.of(x - L / 2, z - 0.33, x + L / 2, z - 0.33, x + L / 2, z + 0.33, x - L / 2, z + 0.33), 0, 2.2); this.blob(x, z, L + 0.8, 1.6);
      for (let lv = 0; lv < 5; lv++) { const y = 0.14 + lv * 0.41; k.box(x, z, y - 0.03, y, L, 0.58, 0x8a6847); for (const side of [-1, 1]) for (let q = -L / 2 + 0.08; q < L / 2 - 0.1;) { const w = 0.05 + r() * 0.09, h = 0.22 + r() * 0.12; if (r() < 0.93) k.box(x + q + w / 2, z + side * 0.15, y, y + h, w * 0.94, 0.22, pick(book, r)); q += w; } }
      this.sign(canvasTex(256, 96, (g) => { g.fillStyle = '#22324a'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#fff'; g.font = `bold 40px ${T.FONT}`; g.textAlign = 'center'; g.fillText(['TP 计算机', 'TH 机械', 'TM 电工', 'O 数理', 'I 文学', 'K 历史'][i], 128, 62); }), x - L / 2 - 0.04, 1.75, z, 0.62, 0.23, -Math.PI / 2, 0.2); }
    this.spots.push({ x: 2, z: -3.6, r: 1.9, label: '在书架上找一本书', act: 'book' });
    for (const [tx, tz] of [[-8.6, -6.6], [-8.6, -2.6], [-8.6, 1.4], [-3.4, -6.6], [-3.4, -2.6], [-3.4, 1.4]]) { k.box(tx, tz, 0.71, 0.76, 3.2, 1.3, 0xc99b63); for (const a of [-1, 1]) k.box(tx + a * 1.35, tz, 0, 0.71, 0.08, 1.0, 0x3f444a); k.box(tx, tz, 0.76, 1.12, 3.1, 0.025, 0x9fb3bd); k.solid(tx, tz, 3.2, 1.3, 0.8); this.blob(tx, tz, 4.2, 3); for (const a of [-1, 1]) { k.box(tx + a * 0.8, tz, 1.12, 1.15, 0.7, 0.1, 0x2a2e33); const l = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.015, 0.07), this.lamps); l.position.set(tx + a * 0.8, 1.11, tz); this.scene.add(l); }
      for (const a of [-1, 0, 1]) for (const s of [-1, 1]) { const rot = s < 0 ? 0 : Math.PI, x = tx + a * 1.0, z = tz + s * 0.95; this.chair(x, z, 0, rot, 0x8d5a34); this.seats.push({ x, y: 0, z, rot, h: 0.46 }); if (r() < 0.4) k.box(x, z - s * 0.5, 0.76, 0.8, 0.2, 0.27, pick(book, r), r() * 0.5); } }
    k.box(6.8, 7.2, 0, 1.05, 5, 0.7, 0xa87b4c); k.box(6.8, 7.2, 1.05, 1.1, 5.2, 0.85, 0xefe9dc); k.box(6.2, 7.3, 1.1, 1.45, 0.5, 0.04, 0x23262b); k.solid(6.8, 7.2, 5.2, 0.85, 1.2); this.blob(6.8, 7.2, 6, 1.8); this.staff.push({ x: 6.8, z: 8.2, rot: Math.PI }); this.spots.push({ x: 6.8, z: 6.2, r: 1.4, label: '和图书管理员说话', act: 'librarian' });
    for (let i = 0; i < 4; i++) for (const x of [-8.5, -3.2, 3, 8.5]) this.light(x, -7.5 + i * 5, 0.3, 2.6);
    this.sign(canvasTex(1024, 160, (g) => { g.fillStyle = '#16202e'; g.fillRect(0, 0, 1024, 160); g.fillStyle = '#f3efe6'; g.font = `bold 72px ${T.FONT}`; g.textAlign = 'center'; g.fillText('图 书 馆 · 三 楼 阅 览 区', 512, 104); }), 6.8, 2.9, D / 2 - 0.04, 5.4, 0.85, Math.PI, 0.35);
    this.doorAt(-2, D / 2 - 0.05, 'z', -1); this.me = this.seats[26]; this.me.taken = true; this.maxCam = 5;
  }

  // ---------------------------------------------------------------- 饭堂
  private canteen() {
    const W = 26, D = 18, k = this.kit, r = this.r; this.shell(W, D, { tex: T.tileTex(), s: 2.4, col: 0xf0e4d2 }, 0xf6f1e6, 0xd98f4e, { y0: 0.9, y1: this.H - 0.6, n: 6 });
    const names = ['粉面档', '烧腊档', '盖饭档', '风味档'], z = -D / 2 + 2; for (let i = 0; i < 4; i++) { const x = -9 + i * 5.6, L = 5; k.box(x, z, 0, 0.92, L, 0.8, 0xd9dde0); k.box(x, z + 0.42, 0.1, 0.86, L, 0.03, pick([0xc3392f, 0xd67a2a, 0x2f8f6a, 0x2f6fa8], r)); k.box(x, z, 0.92, 0.97, L, 0.95, 0xeef1f2); for (let t = 0; t < 6; t++) { k.box(x - 2 + t * 0.8, z - 0.08, 0.97, 1.0, 0.62, 0.46, 0xb9bfc4); k.box(x - 2 + t * 0.8, z - 0.08, 1.0, 1.03, 0.54, 0.38, pick([0xb5472a, 0xd9a441, 0x5b8f3a, 0xe8dcc0, 0x7a3b22, 0xd8703a], r)); } k.solid(x, z, L, 0.95, 1.1);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(L, 0.55, 0.02), new THREE.MeshStandardMaterial({ color: 0xcfe6ee, transparent: true, opacity: 0.25, roughness: 0.05 })); gl.position.set(x, 1.35, z + 0.3); this.scene.add(gl); k.box(x, z - 0.2, 2.55, 3.15, L + 0.2, 0.12, 0x9e1626);
      this.sign(canvasTex(512, 96, (g) => { g.fillStyle = '#9e1626'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#ffe9c4'; g.font = `bold 56px ${T.FONT}`; g.textAlign = 'center'; g.fillText(names[i], 256, 68); }), x, 2.85, z - 0.13, 3.2, 0.58, 0, 0.7); this.staff.push({ x, z: z - 1, rot: 0 }); this.spots.push({ x, z: z + 1.1, r: 1.5, label: `看看${names[i]}有什么`, act: 'order' }); }
    k.box(0, -D / 2 + 0.2, 0, this.H, W, 0.1, 0xe9e2d4);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const x = -9.8 + i * 4.7, zz = -2.8 + j * 2.9; k.box(x, zz, 0.7, 0.75, 1.9, 0.8, pick([0xf0a24a, 0x5fb0a8, 0xf0a24a], r)); k.box(x, zz, 0, 0.7, 0.1, 0.1, 0x6a7178); k.box(x, zz, 0.02, 0.07, 1.3, 0.5, 0x6a7178); k.solid(x, zz, 1.9, 0.8, 0.8); this.blob(x, zz, 2.8, 2.6); for (const s of [-1, 1]) for (const a of [-0.48, 0.48]) { const rot = s < 0 ? 0 : Math.PI; this.chair(x + a, zz + s * 0.72, 0, rot, 0xe7e3da); this.seats.push({ x: x + a, y: 0, z: zz + s * 0.72, rot, h: 0.46 }); if (r() < 0.25) { k.box(x + a, zz + s * 0.18, 0.75, 0.77, 0.38, 0.27, 0xc7ccd0); k.box(x + a, zz + s * 0.18, 0.77, 0.8, 0.16, 0.16, 0xf2ead8); } } }
    for (let i = 0; i < 4; i++) for (const x of [-9, -3, 3, 9]) this.light(x, -6 + i * 4.4, 1.2, 0.3); for (const x of [-7, 0, 7]) this.fan(x, 1.5);
    this.sign(canvasTex(1024, 128, (g) => { g.fillStyle = '#f6f1e6'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#9e1626'; g.font = `bold 64px ${T.FONT}`; g.textAlign = 'center'; g.fillText('一粥一饭 当思来处不易', 512, 86); }), W / 2 - 0.04, 2.7, 0, 6, 0.75, -Math.PI / 2, 0.15);
    k.box(W / 2 - 0.8, -4.5, 0, 1.3, 0.8, 2.2, 0x9aa4ab); k.solid(W / 2 - 0.8, -4.5, 0.8, 2.2, 1.3);
    this.doorAt(4, D / 2 - 0.05, 'z', -1); this.me = this.seats[37]; this.me.taken = true; this.maxCam = 5.2;
  }

  // ---------------------------------------------------------------- 宿舍（上床下桌）
  private dorm() {
    const W = 4.6, D = 8.2, k = this.kit, r = this.r; this.shell(W, D, { tex: T.tileTex(), s: 2.4, col: 0xf0ece2 }, 0xf4f2ec, 0xe3e8e4, null);
    const white = 0xeceff0, sheet = [0x5c86a8, 0xb05b5b, 0x7aa58a, 0xd0b35e];
    [[-1, -1.9], [-1, 0.55], [1, -1.9], [1, 0.55]].forEach(([s, z], i) => { const x = s * (W / 2 - 0.47), rot = s < 0 ? -Math.PI / 2 : Math.PI / 2; void rot;
      k.box(x, z, 1.66, 1.76, 0.92, 2.05, white); k.box(x, z, 1.76, 1.9, 0.86, 1.96, sheet[i]); k.box(x, z - 0.78, 1.9, 2.0, 0.6, 0.34, 0xfafaf5); k.box(x, z + 0.25, 1.88, 1.96, 0.88, 1.3, sheet[(i + 1) % 4]); k.box(x - s * 0.45, z + 0.2, 1.95, 2.1, 0.03, 1.6, 0xb9c0c5); k.box(x - s * 0.45, z, 1.76, 1.8, 0.03, 2.05, 0xb9c0c5);
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(x + a * 0.44, z + b * 1.0, 0, 2.1, 0.05, 0.05, 0xb9c0c5); k.box(x, z - 0.25, 0.72, 0.76, 0.62, 1.4, 0xd8b98a); k.box(x + s * 0.28, z - 0.25, 1.1, 1.13, 0.26, 1.4, 0xd8b98a); k.box(x + s * 0.4, z - 0.25, 0.76, 1.6, 0.03, 1.4, 0xe6e2d8); for (let q = 0; q < 9; q++) k.box(x + s * 0.28, z - 0.85 + q * 0.09, 1.13, 1.3 + r() * 0.08, 0.17, 0.06, pick([0x9c2b2f, 0x2f5a88, 0x3e7a57, 0xd6a441, 0xf0ede4], r));
      k.box(x, z + 0.74, 0, 1.64, 0.72, 0.5, 0xdfe4e2); k.box(x - s * 0.37, z + 0.74, 0.8, 1.0, 0.02, 0.03, 0x8d959b); k.box(x + s * 0.05, z - 0.3, 0.76, 0.78, 0.26, 0.36, 0x3a3f45); k.box(x + s * 0.2, z - 0.3, 0.78, 1.02, 0.02, 0.36, 0x23262b); for (let q = 0; q < 5; q++) k.box(x - s * 0.5, z + 1.06, 0.3 + q * 0.33, 0.33 + q * 0.33, 0.05, 0.34, 0xb9c0c5);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.2), new THREE.MeshBasicMaterial({ color: pick([0x5fa8e0, 0x86c08a, 0xe6c06a], r) })); scr.position.set(x + s * 0.185, 0.91, z - 0.3); scr.rotation.y = (-s * Math.PI) / 2; this.scene.add(scr);
      this.collider.addRing(Float32Array.of(x - 0.4, z + 0.48, x + 0.4, z + 0.48, x + 0.4, z + 1.05, x - 0.4, z + 1.05), 0, 2); k.solid(x + s * 0.12, z - 0.25, 0.66, 1.4, 1); const cx = x - s * 0.42; this.chair(cx, z - 0.3, 0, (s * Math.PI) / 2, 0x4a5058); this.seats.push({ x: cx, y: 0, z: z - 0.3, rot: (s * Math.PI) / 2, h: 0.46 }); this.blob(x, z, 1.5, 2.6); });
    // 阳台门与窗
    const hd = D / 2; const sky = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.05).rotateY(Math.PI), this.windowMat); sky.position.set(0, 1.15, hd - 0.03); this.scene.add(sky); for (const x of [-1.5, -0.5, 0.5, 1.5]) k.box(x, hd - 0.05, 0.1, 2.2, 0.07, 0.06, 0xd8dcdf); k.box(0, hd - 0.05, 2.15, 2.25, 3.1, 0.07, 0xd8dcdf); k.box(0, hd - 0.05, 0, 0.12, 3.1, 0.07, 0xd8dcdf); for (const s of [-1, 1]) k.box(s * 1.75, hd - 0.12, 0.05, 2.4, 0.45, 0.1, 0x7fa3b8);
    this.sun.position.set(2, 7, hd + 9); this.light(0, -1.4, 0.16, 1.2); this.light(0, 1.6, 0.16, 1.2); this.fan(0, 0.1);
    this.sign(canvasTex(256, 360, (g) => { g.fillStyle = '#22324a'; g.fillRect(0, 0, 256, 360); g.fillStyle = '#e8b04b'; g.beginPath(); g.arc(128, 130, 70, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `bold 44px ${T.FONT}`; g.textAlign = 'center'; g.fillText('不挂科', 128, 270); g.font = `24px ${T.FONT}`; g.fillText('全宿舍的共同信仰', 128, 316); }), 1.5, 1.75, -hd + 0.03, 0.6, 0.85, 0, 0.12);
    k.box(-1.6, -hd + 0.3, 0, 0.6, 0.45, 0.45, 0xc0c6c9); this.me = this.seats[1]; this.me.taken = true; this.bed = { x: -W / 2 + 0.47, y: 1.9, z: 0.55, rot: 0, h: 0 };
    this.doorAt(0, -hd + 0.05, 'z', 1, '出门'); this.spots.push({ x: -1.05, z: 1.75, r: 0.75, label: '爬上床睡觉', act: 'sleep' }, { x: -1.15, z: 0.25, r: 0.85, label: '坐到书桌前', act: 'desk' }, { x: 0, z: hd - 0.6, r: 0.9, label: '到阳台吹风', act: 'balcony' }); this.maxCam = 3;
  }

  // ---------------------------------------------------------------- Space 接口
  /** 墙上的挂钟，按游戏时间走，每分钟重画一次 */
  private setClock(hour: number) {
    const min = Math.floor(hour * 60 + 1e-6); if (!this.clock || min === this.clockMin) return; this.clockMin = min; const t = (this.clock.material as THREE.MeshStandardMaterial).map!, g = (t.image as HTMLCanvasElement).getContext('2d')!;
    g.fillStyle = '#222'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineCap = 'round';
    const line = (a: number, r0: number, r1: number, w: number) => { g.lineWidth = w; g.beginPath(); g.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0); g.lineTo(128 + Math.sin(a) * r1, 128 - Math.cos(a) * r1); g.stroke(); };
    for (let i = 0; i < 12; i++) line((i * Math.PI) / 6, i % 3 ? 96 : 88, 103, i % 3 ? 6 : 10); line((min / 720) * Math.PI * 2, -12, 56, 13); line((min / 60) * Math.PI * 2, -16, 84, 8); g.fillStyle = '#b3182b'; g.beginPath(); g.arc(128, 128, 9, 0, 7); g.fill(); t.needsUpdate = true;
  }
  heightAt(x: number, z: number): number { void x; for (const s of this.steps) if (z >= s.z0 && z < s.z1) return s.y; return 0; }
  ceilingAt(): number { return this.H; }
  surfaceAt(): Surf { return Surf.Building; }
  /** 日夜随外面的时间变化 */
  update(dt: number, hour: number, night: number, env: THREE.Texture | null, sky: THREE.Color, overcast: number) {
    this.setClock(hour);
    this.scene.environment = env; this.scene.environmentIntensity = 0.25; const day = 1 - night;
    this.windowMat.color.copy(sky).multiplyScalar(0.35 + day * 1.25); this.sun.intensity = day * 2.6 * (1 - overcast * 0.8); this.hemi.intensity = 1.15 + day * 0.65; this.lamps.emissiveIntensity = 1.2 + night * 0.9; for (const f of this.fans) f.rotation.y += dt * 9;
  }
  dispose() { this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); this.sun.shadow.map?.dispose(); }
}

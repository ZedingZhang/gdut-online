// 就座同学的随身物品：餐盘、笔记、电脑、书本，以及挂在椅背上的书包。
// 桌上的静物按造型合批，手里的勺和笔跟着手骨走。
import * as THREE from 'three';
import { B } from '../actors/figure';
import type { seatedLook } from '../actors/crowd';
import type { Action, Human } from '../actors/humanoid';
import { ColoredMesher } from '../world/geo';
import { pick, type Rng } from '../util/math';
import type { Room, RoomKind, Seat } from './room';
import { tableware } from './residentProps';

const COVERS = [0x7d3f3b, 0x34536f, 0x4d6b57, 0xb39a63, 0x5c5566, 0xc8c2b2];

/** 一本合上的书，底面在 y */
function closed(m: ColoredMesher, x: number, z: number, y: number, col: number, rot: number, h: number) {
  const c = Math.cos(rot), s = Math.sin(rot);
  m.color(col).box(x, z, y, y + .002, .178, .25, rot);
  m.color(0xefe8d6).box(x + .002 * c, z - .002 * s, y + .002, y + h, .17, .242, rot);
  m.color(col).box(x, z, y + h, y + h + .002, .178, .25, rot);
  m.color(col).box(x - .088 * c, z + .088 * s, y, y + h + .002, .004, .25, rot);
  m.color(0xe9e4d6).box(x - .02 * s, z - .02 * c, y + h + .002, y + h + .0026, .1, .05, rot);
}

/** 摊开的书：两页从书脊鼓起再落到书口，页面上有成段的文字 */
function open(cover: number, seed: number) {
  const m = new ColoredMesher(), n = 7, W = .172, D = .245;
  m.color(cover).box(0, 0, 0, .003, W * 2 + .012, D + .01);
  const top = (t: number) => .006 + .019 * Math.sin(Math.PI * Math.min(1, t * 1.2 + .1)) * (1 - t * .55);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, x0 = s * a * W, x1 = s * b * W, y0 = top(a), y1 = top(b), L = Math.hypot(x1 - x0, y1 - y0);
    const nx = -s * (y1 - y0) / L, ny = Math.abs(x1 - x0) / L, face = (z0: number, z1: number, off: number) => {
      const p = [[x0, y0 + off, z0], [x1, y1 + off, z0], [x1, y1 + off, z1], [x0, y0 + off, z1]];
      if (s > 0) p.reverse();
      m.quad(p[0], p[1], p[2], p[3], [nx, ny, 0]);
    };
    m.color(i ? 0xf3ecda : 0xd8cfba); face(-D / 2, D / 2, 0);
    m.color(0xe2d9c4);
    for (const z of [-D / 2, D / 2]) {
      const p = [[x0, .003, z], [x1, .003, z], [x1, y1, z], [x0, y0, z]];
      if ((z > 0) !== (s > 0)) p.reverse();
      m.quad(p[0], p[1], p[2], p[3], [0, 0, Math.sign(z)]);
    }
    if (i < 1 || i === n - 1) continue;
    for (let l = 0; l < 15; l++) {
      // 段末留短行，其中一页上方留一幅插图
      if ((l * 7 + seed) % 6 === 5 && i > 3) continue;
      const z = D / 2 - .028 - l * .0135;
      if (s > 0 && seed % 2 && l > 8) { m.color(l % 2 ? 0x9fb4bd : 0xb7c6c4); face(z - .0135, z, .0006); }
      else { m.color(0x8d8a84); face(z - .0045, z, .0006); }
    }
  }
  return m.build();
}

function laptop(shell: number, seed: number) {
  const m = new ColoredMesher(), tilt = .32, c = Math.cos(tilt), s = Math.sin(tilt), hinge = .112;
  m.color(shell).box(0, 0, .001, .013, .326, .224);
  m.color(0x24272b).box(0, .026, .013, .0138, .286, .108);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 13; i++) m.color(0x3b4046).box(-.132 + i * .022, -.013 + j * .0205, .0138, .0156, .0185, .0165);
  m.color(0x8f969b).box(0, -.066, .013, .0135, .105, .062);
  // 屏幕绕转轴后仰，u 向右、v 沿屏幕向上
  const at = (u: number, v: number, w: number) => [u, .012 + v * c + w * s, hinge + v * s - w * c];
  const panel = (u0: number, u1: number, v0: number, v1: number, w: number, front: boolean) => {
    const p = [at(u0, v0, w), at(u1, v0, w), at(u1, v1, w), at(u0, v1, w)];
    if (front) p.reverse();
    m.quad(p[0], p[1], p[2], p[3], front ? [0, s, -c] : [0, -s, c]);
  };
  m.color(shell); panel(-.163, .163, 0, .215, -.003, false); panel(-.163, .163, 0, .215, .003, true);
  m.color(0x16181b); panel(-.16, .16, .006, .212, .0036, true);
  m.color(seed ? 0x22303e : 0xe8ecee); panel(-.152, .152, .016, .204, .0042, true);
  m.color(seed ? 0x31485c : 0x49708f); panel(-.152, .152, .19, .204, .0046, true);
  // 人坐在 -z 一侧，看到的左边是 +x
  for (let l = 0; l < 13; l++) {
    const v = .176 - l * .012, w = .05 + .13 * (((l * 37 + seed * 11) % 10) / 10), x = .108 - (seed ? (l % 4) * .012 : 0);
    m.color(seed ? [0x9ec7b0, 0xc9a86c, 0x86a9cf, 0xb9c2c8][l % 4] : l % 5 ? 0x9aa1a6 : 0x4e565c); panel(x - w, x, v, v + .005, .0047, true);
  }
  m.color(seed ? 0x2a3a49 : 0xd3dade); panel(.114, .152, .016, .188, .0046, true);
  return m.build();
}

function bottle(body: number, cap: number) {
  const m = new ColoredMesher();
  m.color(body).rod([0, 0, 0], [0, .172, 0], .033, 14); m.rod([0, .172, 0], [0, .188, 0], .033, 14, .025);
  m.color(cap).rod([0, .186, 0], [0, .222, 0], .026, 14); m.disc(0, 0, .026, .222, 1, 14);
  m.color(0xe7e9e8).rod([0, .07, 0], [0, .115, 0], .0334, 14);
  return m.build();
}

/** 汤粉：大碗、汤面、面条和浇头 */
function noodles() {
  const m = new ColoredMesher();
  m.color(0xe9e6de).rod([-.05, .02, 0], [-.05, .036, 0], .045, 16); m.rod([-.05, .03, 0], [-.05, .088, 0], .052, 18, .1);
  m.color(0xf4f1ea).rod([-.05, .088, 0], [-.05, .09, 0], .1, 18, .096);
  m.color(0xb4662c).disc(-.05, 0, .092, .08, 1, 18);
  for (let i = 0; i < 16; i++) { const a = i * 2.4, r = .02 + .05 * ((i * 7 % 10) / 10), b = a + 1.1; m.color(i % 3 ? 0xf0dcae : 0xe4cb95).rod([-.05 + r * Math.cos(a), .081, r * Math.sin(a)], [-.05 + r * Math.cos(b), .084, r * Math.sin(b)], .0042, 5); }
  for (let i = 0; i < 7; i++) m.color(i % 2 ? 0x8c4a2e : 0x54823c).box(-.075 + (i % 3) * .022, -.025 + Math.floor(i / 3) * .02, .081, .09, .026, .015, i * 1.3);
  m.color(0xf3efe4).rod([.12, .02, -.05], [.12, .048, -.05], .03, 12, .045); m.color(0xcfae6a).disc(.12, -.05, .04, .044, 1, 12);
  m.color(0x8a5a38).rod([.09, .042, .08], [.2, .042, -.1], .0032, 5); m.rod([.1, .042, .085], [.206, .042, -.096], .0032, 5);
  return m.build();
}

function build() {
  const [tray, meal, spoon, pen, notes] = tableware();
  const stack = [0, 1, 2].map(k => {
    const m = new ColoredMesher(); let y = 0;
    for (let i = 0; i <= k; i++) { const h = .012 + .008 * ((i * 5 + k * 3) % 3); closed(m, .006 * Math.sin(i * 9 + k), .005 * i, y, COVERS[(i * 2 + k) % COVERS.length], .16 * Math.sin(i * 4.1 + k * 2), h); y += h + .004; }
    return m.build();
  });
  return { tray, meal, noodles: noodles(), spoon, pen, notes, stack, open: [open(0x34536f, 1), open(0x7d3f3b, 2)],
    laptop: [laptop(0xb9bec2, 0), laptop(0x4a4f55, 1)], bottle: [bottle(0x5d8a9c, 0x2c3338), bottle(0xd5d0c4, 0x7c4238)] };
}
let shared: { geo: ReturnType<typeof build>; mat: THREE.MeshStandardMaterial } | undefined;
const goods = () => (shared ??= { geo: build(), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }) });

/** 桌面离地高度和书本中心到座位的距离 */
const DESK: Record<RoomKind, number> = { class: .756, hall: .756, library: .761, canteen: .752, dorm: .76 };
/** 有椅背可挂书包的场所 */
const HANG = new Set<RoomKind>(['library', 'canteen']);

/** 按场所挑一件正在做的事 */
export function pastime(kind: RoomKind, r: Rng): Action {
  const q = r();
  if (kind === 'canteen') return q < .68 ? 'eat' : q < .82 ? 'browse' : 'chat';
  if (kind === 'library') return q < .3 ? 'notes' : q < .66 ? 'read' : q < .84 ? 'type' : q < .94 ? 'browse' : 'sit';
  return q < .46 ? 'notes' : q < .68 ? 'read' : q < .78 ? 'type' : q < .88 ? 'browse' : 'sit';
}

export interface Guest { h: Human; seat: Seat; look: ReturnType<typeof seatedLook> }

/** 摆好所有人的东西。返回的 dispose 只收回合批，造型留给下一间房。 */
export function layTables(room: Room, guests: Guest[], r: Rng) {
  const { geo, mat } = goods(), group = new THREE.Group(), kind = room.kind, y = DESK[kind];
  const lots = new Map<THREE.BufferGeometry, { m: THREE.Matrix4[]; mat: THREE.Material }>(), base = new THREE.Matrix4(), local = new THREE.Matrix4();
  const put = (g: THREE.BufferGeometry, s: Seat, x: number, h: number, z: number, turn = 0, material: THREE.Material = mat) => {
    let lot = lots.get(g); if (!lot) lots.set(g, (lot = { m: [], mat: material }));
    base.makeRotationY(s.rot).setPosition(s.x, s.y, s.z);
    lot.m.push(base.multiply(local.makeRotationY(turn).setPosition(x, h, z)).clone());
  };
  const taken = new Set(guests.map(q => q.seat));
  for (const { h, seat, look } of guests) {
    const a = h.action;
    if (kind === 'canteen') { put(geo.tray, seat, 0, y, .517); put(r() < .3 ? geo.noodles : geo.meal, seat, 0, y, .517); }
    else if (a === 'type') put(pick(geo.laptop, r), seat, 0, y, .535);
    else if (a === 'notes' || a === 'browse') put(geo.notes, seat, 0, y, .507);
    else if (a !== 'nap') put(pick(geo.open, r), seat, 0, y, .53, (r() - .5) * .1);
    if (kind !== 'canteen') {
      // 左手边最多放一摞书或一只水杯，不越过自己的桌面
      const wide = kind === 'library';
      if (wide && r() < .5) put(pick(geo.stack, r), seat, .33, y, .5, (r() - .5) * .5);
      if (r() < (wide ? .45 : .2)) put(pick(geo.bottle, r), seat, wide ? -.36 : -.235, y, wide ? .56 : .6);
    }
    if (look.bag && HANG.has(kind)) put(look.bag, seat, 0, 0, -.135, 0, h.mesh.material as THREE.Material);
  }
  // 有人占了座还没回来：桌上留着书和水杯
  if (kind !== 'canteen') room.seats.forEach((s, i) => {
    if (taken.has(s) || s === room.me || room.reserved.has(i) || r() > (kind === 'library' ? .24 : .08)) return;
    put(pick(geo.stack, r), s, .02, y, .53, (r() - .5) * .8);
    if (r() < .4) put(pick(geo.bottle, r), s, .2, y, .58);
  });
  for (const [g, lot] of lots) {
    const im = new THREE.InstancedMesh(g, lot.mat, lot.m.length);
    lot.m.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = im.receiveShadow = true;
    group.add(im);
  }
  // 手骨的矩阵由上一帧渲染算好，坐着动作慢，差一帧看不出来
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const [g, action] of [[geo.spoon, 'eat'], [geo.pen, 'notes']] as const) {
    if (!guests.length) break;
    const im = new THREE.InstancedMesh(g, mat, guests.length);
    im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    guests.forEach(({ h }, i) => {
      const before = h.dress;
      h.dress = () => { before?.(); im.setMatrixAt(i, h.action === action ? h.bones[B.handR].matrixWorld : none); im.instanceMatrix.needsUpdate = true; };
      im.setMatrixAt(i, none);
    });
    group.add(im);
  }
  room.scene.add(group);
  return () => { group.removeFromParent(); for (const q of group.children) (q as THREE.InstancedMesh).dispose(); for (const { h } of guests) h.dress = undefined; };
}

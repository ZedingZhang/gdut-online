import * as THREE from 'three';
import { Collider, type Campus } from './campus';
import { surfaceMaterial, type ModelLibrary } from '../engine/models';
import { FONT } from '../engine/textures';
import { buildHumanGeometry, buildHumanShadow, type Look } from '../actors/figure';
import { Human, randomLook, type Action } from '../actors/humanoid';
import { makeRng } from '../util/math';
import { umbrella } from '../actors/umbrella';

const stalls = [355.9, 359.46];
const row = 452.35;
const students = [
  { x: 355.35, z: 454.08, yaw: 3.02, act: 'move' },
  { x: 359.1, z: 454.15, yaw: 2.91, act: 'talk' },
  { x: 360.13, z: 454.63, yaw: -2.48, act: 'phone' },
  { x: 363.46, z: 453.26, yaw: 1.9, act: 'talk' },
  { x: 364.58, z: 453.1, yaw: -1.38, act: 'move' },
] as const;
const bags = [[354.93, 454.24, .37], [359.56, 454.42, -.18], [363.4, 453.72, -.48]];
const boardX = 353.48, boardZ = 454.36;
type Point = [number,number,number];

// 牌子两侧、棚内通道、等候队伍和两排支柱外的转折点，均在广场平地上。
const corners: Point[] = [
  [352.45,455.25],[354.16,455.25],[356.53,455.44],[358.52,455.44],[360.64,455.56],
  [358.32,453.86],[360.42,453.86],[360.73,454.2],[360.9,454.77],
  [355.9,451.54],[359.46,451.54],[352.54,453.4],[353.53,453.4],[353.59,451.42],[357.67,451.42],[361.78,451.42],
  [353.59,449.95],[361.78,449.95],[361.78,453.36],[361.78,455.11],
  [362.54,452.14],[365.44,452.21],[365.44,454.58],[362.6,454.58],
].map(([x,z]) => [x,0,z]);

/** 只在报到日启用。桌面、椅背和牌子不遮挡跟随镜头。 */
export class WelcomeArea extends Collider {
  readonly desks = stalls.map(x => ({x, z:row+1}));
  readonly roofs = stalls.map(x => ({
    height: 3.44,
    poly: [Float32Array.of(x-1.7,row-1.7,x+1.7,row-1.7,x+1.7,row+1.7,x-1.7,row+1.7)],
  }));
  constructor() {
    super();
    for (const x of stalls) {
      this.addSeg(x-.81,row-.15,x+.81,row-.15,0,1.35,true);
      for (const side of [-1,1]) {
        for (const z of [-1.598,1.598]) this.addCircle(x+side*1.598, row+z, .06, 2.55);
        this.addSeg(x-1.15,row+.67+side*.33,x+1.15,row+.67+side*.33,0,.82,true);
        this.addSeg(x+side*1.15,row+.34,x+side*1.15,row+1,0,.82,true);
      }
    }
    for (const { x,z } of students) this.addCircle(x,z,.23,1.65);
    for (const [x,z] of bags) this.addSeg(x-.17,z,x+.17,z,0,.64,true);
    this.addSeg(boardX-.43,boardZ,boardX+.43,boardZ,0,1.75,true);
  }

  // 老存档可能停在新搭起来的桌椅之间，将它移到同一侧的空地。
  restore(x: number, z: number) {
    const inTable = Math.abs(z-row-.67) < .33 && stalls.some(u => Math.abs(u-x)<1.15);
    if (inTable || this.resolve({x,z},0,.2999)) return { x, y:0, z:z < row ? row-3 : row+3.6 };
  }

  // 镜头能穿过桌沿，行人不能。只检测穿过服务站附近的那段路，给身体留 30 厘米半径。
  private clear([x,y,z]: Point, [u,h,v]: Point) {
    if (Math.min(y,h) > 2.6) return true;
    const dx = u-x, dz = v-z, length = Math.hypot(dx,dz);
    if (length < .001) return true;
    const mid = ((359-x)*dx+(452.5-z)*dz)/length;
    if (Math.abs((359-x)*dz-(452.5-z)*dx) > length*8) return true;
    const p = {x,z};
    const end = Math.min(length,mid+8);
    for (let d = Math.max(0,mid-8); d <= end; d += .08) {
      p.x = x+dx*d/length;
      p.z = z+dz*d/length;
      if (this.resolve(p, y+(h-y)*d/length, .3)) return false;
    }
    return true;
  }

  /** 临时设施不写入永久路网。遇阻时在周围可直达的转折点间找最短路。 */
  detour(a: Point, b: Point) {
    const via: Point[] = [];
    if (this.clear(a,b)) return via;
    const nodes = [a,b,...corners];
    const cost = nodes.map(() => Infinity), prev = nodes.map(() => -1);
    const visited = new Set<number>();
    cost[0] = 0;
    while (true) {
      let i = -1;
      for (let j=0; j<nodes.length; j++) {
        if (!visited.has(j) && cost[j] < (i < 0 ? Infinity : cost[i])) i = j;
      }
      if (i < 0 || i === 1) break;
      visited.add(i);
      for (let j=1; j<nodes.length; j++) {
        if (visited.has(j)) continue;
        const d = cost[i]+Math.hypot(nodes[i][0]-nodes[j][0], nodes[i][2]-nodes[j][2]);
        if (d >= cost[j] || !this.clear(nodes[i],nodes[j])) continue;
        cost[j] = d;
        prev[j] = i;
      }
    }
    for (let i=prev[1]; i>0; i=prev[i]) via.unshift(nodes[i]);
    return via;
  }

  ceilingAt(x: number, z: number, y: number) {
    return y < 2.4 && Math.abs(z-row) < 1.7 && stalls.some(cx => Math.abs(x-cx) < 1.7)
      ? 2.54 : Infinity;
  }
}

function sign(text: string, width: number, height: number, board = false) {
  const canvas = document.createElement('canvas');
  canvas.width = board ? 512 : 1536;
  canvas.height = board ? 1024 : 128;
  const g = canvas.getContext('2d')!;
  const label = (msg: string, size: number, y: number, color: string) => {
    g.font = 'bold ' + size + 'px ' + FONT;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(msg, canvas.width/2, y, canvas.width*.94);
  };
  if (board) {
    g.fillStyle = '#fcf4e6'; g.fillRect(0,0,512,1024);
    g.fillStyle = '#a3182c'; g.fillRect(0,0,512,214); g.fillRect(0,890,512,134);
    label('广东工业大学',55,82,'#fffcf7');
    label('大 学 城 校 区',32,150,'#ffdbb2');
    label('新生报到',94,337,'#a3182c');
    label('行政楼',68,468,'#32333b');
    g.fillStyle = '#a3182c';
    g.beginPath();
    for (const [x,y] of [[238,566],[238,650],[415,650],[415,732],[238,732],[238,815],[102,692]]) g.lineTo(x,y);
    g.closePath(); g.fill();
    label('欢迎新同学',46,957,'#fffbf5');
  } else {
    label(text,94,68,'#fffbf5');
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({
    map, roughness:.78, alphaTest:.36, emissiveMap:map, emissive:0xffffff, emissiveIntensity:.13,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width,height), mat);
}

/** 两顶迎新棚留在校名石东南侧，不占从出生点到学姐和广场楼梯的通道。 */
export class Welcome {
  readonly group = new THREE.Group();
  private readonly area = new WelcomeArea();
  private readonly crew: Human[] = [];
  private readonly shades: THREE.Group[] = [];

  constructor(private campus: Campus, assets: ModelLibrary) {
    this.group.name = '迎新服务站';
    const fabric = surfaceMaterial(undefined, true), metal = surfaceMaterial();
    const add = (g: THREE.BufferGeometry, x: number, z: number, mat = metal) => {
      const m = new THREE.Mesh(g, mat);
      m.position.set(x,0,z);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    const rng = makeRng(902);
    const person = (x: number,z: number,yaw: number, action: Action, staff = false) => {
      const look: Look = randomLook(rng);
      if (staff) Object.assign(look, { top:'tee', topCol:0xa71a30, topCol2:0xfff6e8, bag:null });
      const h = new Human(buildHumanGeometry(look,0,false), look.height);
      h.attachShadow(buildHumanShadow(look));
      h.group.position.set(x,0,z);
      h.group.rotation.y = yaw;
      h.seatY = .456 / look.height;
      h.action = action;
      this.group.add(h.group);
      this.crew.push(h);
      if (!staff) {
        const shade = umbrella(this.crew.length);
        shade.visible = false;
        h.group.add(shade);
        this.shades.push(shade);
      }
    };
    for (const [i,x] of stalls.entries()) {
      add(assets.Canopy,x,row,fabric);
      add(assets.Reception,x,row+.67,fabric);
      const heading = sign(i ? '广东工业大学    校园咨询' : '广东工业大学    迎新服务站',3.12,.246);
      heading.position.set(x,2.376,row+1.72);
      this.group.add(heading);
      for (const side of [-1,1]) {
        const sx = x+side*.59;
        add(assets.FoldingChair,sx,row-.06);
        person(sx,row-.06,side*-.084, side < 0 ? 'notes' : 'chat', true);
      }
    }
    const panel = sign('',.86,1.72,true);
    panel.position.set(boardX,.934,boardZ+.037);
    this.group.add(panel);
    add(new THREE.BoxGeometry(.89,1.76,.061).translate(0,.934,0),boardX,boardZ,
      new THREE.MeshStandardMaterial({color:0x5c5051}));
    add(new THREE.BoxGeometry(.94,.07,.41).translate(0,.035,0),boardX,boardZ,
      new THREE.MeshStandardMaterial({color:0x383937}));
    for (const p of students) person(p.x,p.z,p.yaw,p.act);
    for (const [i,[x,z,yaw]] of bags.entries()) {
      const shade = surfaceMaterial(new THREE.Color([0xd0a764,0x465363,0x668f8c][i]));
      const bag = add(assets.Case,x,z,shade);
      bag.rotation.y = yaw;
      const handle = new THREE.Mesh(assets.Grip,metal), bars = new THREE.Mesh(assets.TowBar,metal);
      handle.position.set(0,.9,.073);
      bars.position.set(0,.606,.073);
      bars.scale.y = .294;
      bag.add(handle,bars);
    }
    this.group.visible = false;
  }

  get desks() {
    return this.campus.collider.temporary === this.area ? this.area.desks : undefined;
  }

  setTime(day: number, hour: number) {
    this.setOpen(day === 0 && hour >= 7 && hour < 21);
  }

  setOpen(open: boolean) {
    this.campus.collider.temporary = open ? this.area : undefined;
  }

  update(dt: number, time: number, camera: THREE.Vector3, rain: number) {
    const distance = (camera.x-357)**2 + (camera.z-row)**2;
    this.group.visible = !!this.desks && distance < 175**2;
    if (!this.group.visible) return;
    for (const [i, h] of this.crew.entries()) {
      h.group.visible = distance < 85**2;
      if (!h.group.visible) continue;
      if (i>=4) {
        const wet = rain>.4;
        this.shades[i-4].visible = wet;
        h.action = wet ? 'move' : students[i-4].act;
        h.hold = wet ? 1 : 0;
      }
      if (i < 4 && h.action === 'chat') h.lookYaw = Math.sin(time*.73+i)*.27;
      if (distance < 46**2 || h.group.matrixWorld.elements[12] === 0) h.update(dt,0);
    }
  }
}

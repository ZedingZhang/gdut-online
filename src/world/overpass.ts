import * as THREE from 'three';
import { concreteTex } from '../engine/textures';
import { DECK, EAST, edgeZ, forkSign, grade, LIGHT_ROWS, LIGHT_Z, lower, PIER_RADIUS, PIER_X, PIER_Z, sections, SOFFIT, streetLights, upper, WEST } from './crossing';
import { Mesher } from './geo';
import { spatialMesh } from './visibility';

// 同一批次里用顶点色区分混凝土、金属、反光条，远景共用分区剔除。
class Parts extends Mesher {
  private tint = new THREE.Color();
  constructor() { super(); this.attr('color', 3); }
  color(hex: number) { this.tint.setHex(hex); return this; }
  override v(...p: Parameters<Mesher['v']>) {
    this.ex('color', this.tint.r, this.tint.g, this.tint.b);
    return super.v(...p);
  }
  // 沿桥边线放样，接缝保持同一截面。
  beam(a: number, b: number, side: 1 | 2, offset: number, width: number, bottom: number, top: number) {
    const start = this.pos.length;
    this.box((a+b)/2, offset, bottom, top, b-a, width, 0, 3, true, { ends: true });
    for (let i = start; i < this.pos.length; i += 3) {
      const x = this.pos[i], z = edgeZ(x, side);
      this.pos[i+1] += grade(upper, x, z);
      this.pos[i+2] += z;
    }
  }
  column(x: number, z: number, y: number, top: number, radius: number, cap = radius) {
    const count = 16;
    const point = (i: number, h: number, r: number) => [x + r*Math.sin(i*Math.PI/8), h, z + r*Math.cos(i*Math.PI/8)];
    for (let i = 0; i < count; i++) {
      const angle = (i+.5)*Math.PI/8;
      this.quad(point(i,y,radius), point(i+1,y,radius), point(i+1,top,cap), point(i,top,cap),
        [Math.sin(angle),0,Math.cos(angle)], [i/8,y/3,(i+1)/8,top/3]);
    }
  }
}

export function bridgeStructure() {
  const body = new Parts(), trim = new Parts(), lit = new Mesher();
  for (let i = 1; i < sections.length; i++) {
    const [a,n,s] = sections[i-1], [b,m,t] = sections[i];
    const h = grade(upper,a,n), k = grade(upper,b,m);
    const span = a >= WEST && b <= EAST;
    // 路面及车道线由 ground 沿原始道路铺设，底板在面层以下，封住两侧路堤。
    body.color(0xc9c7bd).quad([a,h-.035,s],[b,k-.035,t],[b,k-.035,m],[a,h-.035,n],
      [(h-k)/(b-a),1,0],[a/4,0,b/4,14]);
    if (span) {
      const y = DECK - .68;
      body.color(0xb3b3ac).quad([a,y,n],[b,y,m],[b,y,t],[a,y,s],[0,-1,0],[a/4,0,b/4,14]);
    }
    for (const side of [1,2] as const) {
      const z = edgeZ(a,side), v = edgeZ(b,side), dir = side === 1 ? -1 : 1;
      const y = span ? DECK - .68 : lower.rise - .1;
      body.color(0xe0ded5).quad([a,y,z],[b,y,v],[b,k-.03,v],[a,h-.03,z],
        [(z-v)/(b-a),0,1],[a/3,0,b/3,(h-y)/3]);
      body.color(0xe7e4da).beam(a,b,side,0,.48,-.32,.27);
      trim.color(0x396368).beam(a,b,side,dir*.08,.39,-.28,-.12);
      trim.color(0x41545a).beam(a,b,side,0,.12,.54,.61);
      trim.beam(a,b,side,0,.12,.82,.88);
      trim.color(0x65797e).beam(a,b,side,0,.16,1.06,1.18);
      const count = Math.ceil((b-a)/2.4);
      for (let j = 0; j < count; j++) {
        const x = a + (b-a)*j/count, u = edgeZ(x,side), top = grade(upper,x,u);
        trim.color(0x4c6267).box(x,u,top+.23,top+1.1,.12,.14);
        if (!span && j % 2 === 0 && top > .4) body.color(0xbcbdb7).box(x,u,-.15,top-.3,.21,.14);
      }
    }
  }
  for (const x of [WEST,EAST]) {
    const z = edgeZ(x,1), v = edgeZ(x,2);
    body.color(0xc6c5bf).box(x,(z+v)/2,lower.rise-.1,DECK-.045,.12,v-z,0,4);
  }
  // 纵向箱梁、横向盖梁、支座和圆墩。中间留出完整的车道、自行车道与人行道。
  for (let i = 0; i < 14; i++) {
    const z = -409.4+i*3.86;
    body.color(0xc0bfb9).box(17,z,SOFFIT+.35,DECK-.67,EAST-WEST,2.4,0,3,true);
    body.color(0xceccc5).box(17,z,SOFFIT+.23,SOFFIT+.36,EAST-WEST,2.72,0,3,true);
  }
  for (const x of PIER_X) {
    const n = edgeZ(x,1)+.55, s = edgeZ(x,2)-.55;
    body.color(0xd4d2ca).box(x,(s+n)/2,SOFFIT-.15,SOFFIT+.28,2.2,s-n,0,3,true);
    for (const z of PIER_Z) {
      const base = grade(lower,x,z);
      body.color(0xd7d5ca).column(x,z,base-.14,SOFFIT-.78,PIER_RADIUS);
      body.color(0xb9bbb5).column(x,z,SOFFIT-.78,SOFFIT-.14,PIER_RADIUS,1.09);
      trim.color(0x455054).column(x,z,base-.1,base+.82,.812);
      for (const h of [.22,.58]) trim.color(0xffbf43).column(x,z,base+h,base+h+.16,.819);
    }
  }
  for (const x of LIGHT_ROWS) for (const z of LIGHT_Z) {
    trim.color(0x465055).box(x,z,SOFFIT+.14,SOFFIT+.24,1.86,.45,0,1,true);
    lit.box(x,z,SOFFIT+.11,SOFFIT+.145,1.72,.32,0,1,true);
  }
  for (const {x,y,z} of streetLights) {
    body.color(0xbab8ab).box(x,z,y-.06,y+.42,.48,.5);
    trim.color(0x506269).box(x,z,y+.41,y+6.85,.18,.18);
    for (const dir of [-1,1]) {
      const start = trim.pos.length;
      trim.box(x,z+dir*1.9,y+6.65,y+6.8,.13,3.8,0,1,true);
      for (let k = start; k < trim.pos.length; k += 3) trim.pos[k+1] += Math.abs(trim.pos[k+2]-z)*.23;
      trim.box(x,z+dir*4.25,y+7.48,y+7.66,.55,1.42,0,1,true);
      lit.box(x,z+dir*4.25,y+7.44,y+7.49,.44,1.24,0,1,true);
    }
  }
  const { x, z, width, bottom, top } = forkSign;
  trim.color(0x4b4946).box(x,z,bottom,top,width,.12,0,1,true);
  for (const dx of [-2.3,2.3]) {
    const base = grade(lower,x+dx,z);
    trim.box(x+dx,z,base-.08,bottom,.12,.12);
    body.color(0xb6b1a3).box(x+dx,z,base-.1,base+.21,.32,.32);
  }
  return { body, trim, lit };
}

function directionSigns() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 384;
  const g = cv.getContext('2d')!, signs = new Mesher();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const side of [1,2] as const) {
    const row = (side-1)*128;
    g.fillStyle = '#0a625f'; g.fillRect(0,row,1024,128);
    g.strokeStyle = '#fafcf5'; g.lineWidth = 4; g.strokeRect(6,row+6,1012,116);
    g.fillStyle = '#fafcf5'; g.font = 'bold 68px "Microsoft YaHei", sans-serif';
    g.fillText(side === 2 ? '↑  东区生活区' : '↑  教学区', 277,row+66);
    g.fillRect(548,row+23,3,82);
    g.font = 'bold 45px "Microsoft YaHei", sans-serif';
    g.fillText('大学城中环西路', 782,row+46);
    g.font = 'bold 27px Arial'; g.fillText('ZHONGHUAN  WEST  RD', 782,row+91);
    const dir = side === 2 ? 1 : -1;
    const p = (d: number,h: number) => [16.4+dir*d,h,edgeZ(16.4+dir*d,side)+dir*.31];
    signs.quad(p(-5,3.08),p(5,3.08),p(5,4.33),p(-5,4.33),[0,0,dir],[0,1-(row+128)/cv.height,1,1-row/cv.height]);
  }
  // 出桥时从车道中央就能读到左右两个方向，牌子落在步道外侧的草坡上。
  g.fillStyle = '#8b262c'; g.fillRect(0,256,1024,128);
  g.strokeRect(6,262,1012,116);
  g.fillStyle = '#fff8e9'; g.font = 'bold 63px "Microsoft YaHei", sans-serif';
  g.fillText('←  第二饭堂', 255,320);
  g.fillRect(511,280,3,80);
  g.fillText('东区五栋  →', 768,320);
  const { x, z, width, bottom, top } = forkSign, a = x-width/2, b = x+width/2;
  signs.quad([a,bottom,z+.07],[b,bottom,z+.07],[b,top,z+.07],[a,top,z+.07],[0,0,1],[0,0,1,1/3]);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return new THREE.Mesh(signs.build(),new THREE.MeshBasicMaterial({ map }));
}

export function buildOverpass() {
  const group = new THREE.Group(), { body, trim, lit } = bridgeStructure();
  const slab = spatialMesh(body, new THREE.MeshStandardMaterial({
    map: concreteTex().map, vertexColors: true, roughness: .93, side: THREE.DoubleSide,
  }));
  slab.castShadow = slab.receiveShadow = true;
  const rails = spatialMesh(trim,new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .58, metalness: .24 }));
  rails.receiveShadow = true;
  group.add(slab, rails, new THREE.Mesh(lit.build(),new THREE.MeshBasicMaterial({ color: 0xffedd1 })), directionSigns());
  return group;
}

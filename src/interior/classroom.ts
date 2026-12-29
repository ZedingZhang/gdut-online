// 普通教室靠窗一侧，参考教学一号楼的课桌、外露管线与窗格。走廊对面只搭镜头能看见的部分。
import * as THREE from 'three';
import { foliageAtlas } from '../engine/textures';
import { treeGeo } from '../world/trees';
import { ColoredMesher } from '../world/geo';
import { makeRng } from '../util/math';
import type { Kit } from './room';

export function courtyard(scene: THREE.Scene, width: number, depth: number, sky: THREE.Material) {
  const half = width/2, r = makeRng(306);
  // 树冠和远楼分别有真实进深，玩家靠窗和横向走动时会看到不同的遮挡关系。
  const far = new THREE.Mesh(new THREE.PlaneGeometry(230,92).rotateY(Math.PI/2),sky);
  far.position.set(-half-34,8,0);
  scene.add(far);
  const atlas = foliageAtlas();
  const leaves = new THREE.MeshStandardMaterial({ map:atlas, alphaTest:.42,
    color:0xb5cb8c,side:THREE.DoubleSide,roughness:.84,
    emissive:0xffedb2,emissiveMap:atlas,emissiveIntensity:0 });
  leaves.alphaToCoverage = true;
  const trees = new THREE.InstancedMesh(treeGeo(0,1),leaves,10);
  for (let i=0;i<trees.count;i++) {
    const s = .95+r()*.44;
    const mat = new THREE.Matrix4().makeRotationY(5*r()).scale(new THREE.Vector3(s,s,s));
    trees.setMatrixAt(i,mat.setPosition(-half-5.5-r()*5.2,-5.82-r()*1.97,(i-4.5)*(depth/3.3)+r()));
  }
  trees.receiveShadow = trees.castShadow = true;
  scene.add(trees);
  const wall = new ColoredMesher(), x = -half-22;
  wall.color(0x788857).box(x/2,0,-7,-6.8,Math.abs(x),150);
  wall.color(0x7a999d).box(x,0,-6.8,6.76,.42,95);
  for (let i=-1;i<=2;i++) {
    const y = i*4.2-1.75;
    wall.color(0xd4d1bc).box(x+.65,0,y,y+.58,2.1,95);
    for (const h of [.91,1.24,1.57]) wall.color(0xbabeb7).box(x+1.6,0,y+h,y+h+.095,.13,95);
  }
  for (let j=-12;j<=12;j++) {
    wall.color(0x3d5453).box(x+.29,j*3.8,-6.8,6.56,.11,.14);
    if (!(j%2)) wall.color(0xe0d8bf).box(x+1.33,j*3.8,-6.8,6.56,.49,.53);
  }
  const facade = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.73});
  scene.add(new THREE.Mesh(wall.build(),facade));
  // 入夜后对面楼零散亮着灯
  const panes = new ColoredMesher();
  for (let i=-1;i<=2;i++) for (let j=-12;j<12;j++) if (r()<.42) {
    const y = i*4.2-1.1, z = j*3.8;
    panes.color([0xffe2ae,0xfff0cf,0xdfeaf0][Math.floor(r()*3)]).quad([x+.24,y,z+3.6],[x+.24,y,z+.2],[x+.24,y+2.9,z+.2],[x+.24,y+2.9,z+3.6],[1,0,0]);
  }
  const lit = new THREE.MeshBasicMaterial({vertexColors:true,color:0});
  const windows = new THREE.Mesh(panes.build(),lit);
  scene.add(windows);
  const green = leaves.color.clone();
  return { leaves, update(day: number) {
    leaves.color.copy(green).multiplyScalar(.12+.88*day);
    facade.color.setScalar(.09+.91*day);
    windows.visible = day<.6;
    lit.color.setScalar(.85*Math.max(0,1-day*1.6));
  } };
}

/** 封面、书脊和略微内收的纸芯，都并入桌椅的同一个几何体。 */
export function textbook(k: Kit, x: number, z: number, y: number, color: number, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  k.box(x,z,y,y+.002,.191,.26,color,angle);
  k.box(x,z,y+.002,y+.023,.183,.251,0xfff7df,angle);
  k.box(x,z,y+.023,y+.025,.191,.26,color,angle);
  k.box(x+.092*c,z-.092*s,y+.002,y+.023,.007,.26,color,angle);
  k.box(x-.051*s,z-.051*c,y+.025,y+.026,.116,.012,0xefe6ce,angle);
}

export function deskAndStool(k: Kit,wood: Kit,x: number,z: number,w: number,choice: number) {
  const frame = 0x29343b, color = [0xbe8954,0xc99559,0xaa7449,0xb88755][choice%4];
  const leg = w/2-.056;
  wood.box(x,z,.717,.755,w-.028,.437,color);
  wood.box(x,z+.201,.47,.722,w-.07,.028,color);
  wood.box(x,z+.009,.488,.51,w-.083,.357,0x805436);
  for (const s of [-1,1]) {
    const u = x+s*leg;
    k.box(u,z,.675,.718,.034,.39,frame);
    for (const dz of [-.164,.164]) k.box(u,z+dz,.012,.7,.035,.037,frame);
    k.box(u,z,.102,.129,.026,.355,frame);
    wood.box(u,z+.014,.505,.713,.019,.362,color);
    // 小方凳与人物落座高度一致，不在走道里增加碰撞。
    for (const dz of [-.115,.115]) k.box(x+s*.155,z-.5+dz,0,.424,.034,.032,frame);
    k.box(x+s*.155,z-.5,.157,.18,.026,.25,frame);
  }
  k.box(x,z-.61,.153,.182,.34,.028,frame);
  wood.box(x,z-.5,.422,.46,.402,.32,choice%3 ? 0x864f32 : 0x9a6644);
}

export function ceilingUnits(k: Kit, width: number, depth: number, h: number) {
  const caseColor = 0xe6e5dc, shadow = 0x545859, rail = 0xa3a49f;
  for (const s of [-1,1]) {
    const x = width*.172*s;
    for (let j=0;j<2;j++) {
      const z = (j-.5)*depth*.44;
      // 四点吊杆、风口格栅、回风板。
      for (const dx of [-.41,.41]) for (const dz of [-.38,.38]) k.box(x+dx,z+dz,h-.58,h,.021,.021,rail);
      k.box(x,z,h-.673,h-.345,1.09,1.04,caseColor);
      k.box(x,z,h-.694,h-.654,1.18,1.14,caseColor);
      k.box(x,z,h-.707,h-.695,1,.98,shadow);
      k.box(x,z,h-.715,h-.705,.787,.79,caseColor);
      for (let i=-5;i<=5;i++) k.box(x+i*.064,z,h-.722,h-.714,.038,.69,rail);
      k.box(x+.64*s,z,h-.542,h-.481,.29,.16,rail);
    }
    for (const dx of [.7,.8]) {
      k.box(x+s*dx,-.94,h-.485,h-.429,.054,depth-.94,rail);
      for (let j=0;j<5;j++) k.box(x+s*dx,depth*(j/5-.43),h-.46,h,.024,.023,rail);
    }
    // 沿梁明敷的金属线槽和前墙的入线。
    k.box(x+s*.39,depth*.33,h-.452,h-.384,.81,.081,caseColor);
    k.box(x,depth*.41,h-.44,h-.39,.067,depth*.16,rail);
    k.box(x,depth*.5-.03,h-.44,h-.16,.048,.052,rail);
  }
}

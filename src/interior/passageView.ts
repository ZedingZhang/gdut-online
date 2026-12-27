import * as THREE from 'three';
import { ColoredMesher } from '../world/geo';
import { atDoor, vestibule, type Passage, type ResidentRoutes } from './residentRoutes';

const frame=0x39474d, glass=0x627f8c, trim=0xc3cdcd, enamel=0xe3e7db, red=0xb62b30;
const half=1.42;

/** 封闭的短门厅把两端独立的场景隔开。磨砂门扇、侧壁和顶板均不透明，
 * 因此关门时即使从侧面看，也看不到正要换坐标系的住户。 */
export function dressPassage(scene: THREE.Scene, gate: Passage, outside=false) {
  const root=new THREE.Group(), d=outside?gate.outer:gate.inner;
  root.position.set(d.x,d.y+(outside?.062:0),d.z);
  root.rotation.y=Math.atan2(d.nx,d.nz);
  const shell=new ColoredMesher(), leaf=new ColoredMesher();
  const box=(m: ColoredMesher,c:number,x:number,z:number,a:number,b:number,w:number,depth:number) =>
    m.color(c).box(x,z,a,b,w,depth,0,1,true);
  // 两侧门套、门槛、防滑地砖和门禁感应器
  box(shell,0x8d9493,0,-.75,-.066,.004,half*2,1.53);
  box(shell,0x5d6260,0,-.665,.004,.008,1.47,1.24);
  box(shell,trim,0,.026,.004,.019,2*half,.128);
  box(shell,frame,0,-.706,2.195,2.32,2*half,1.58);
  box(shell,0xdee7df,0,-.64,2.179,2.195,.89,.153);
  box(shell,frame,0,.065,2.154,2.315,2*half,.177);
  box(shell,0x1f282f,0,.174,2.176,2.262,.237,.083);
  box(shell,0x79cfa9,0,.217,2.198,2.218,.085,.007);
  box(shell,0x425765,0,-1.43,.001,2.26,2*half,.084);
  box(shell,frame,0,-1.378,0,2.19,.061,.043);
  for (const side of [-1,1]) {
    box(shell,frame,side*(half-.044),-.68,0,2.307,.088,1.62);
    box(shell,0xb9c2bb,side*(half-.095),-.75,.18,2.187,.019,1.378);
    box(shell,glass,side*1.048,-.018,.012,2.212,.67,.086);
    box(shell,frame,side*.722,.016,0,2.2,.066,.105);
    box(shell,trim,side*1.364,.097,0,2.246,.058,.122);
    box(shell,enamel,side*1.05,.032,.987,1.076,.609,.016);
    box(shell,red,side*1.05,.043,.969,.995,.609,.013);
    box(shell,trim,side*.647,-1.38,.986,1.068,1.23,.021);
    box(shell,red,side*.647,-1.366,.969,.993,1.23,.009);
    box(shell,trim,side*.132,-1.351,.81,1.492,.03,.044);
  }
  box(leaf,glass,0,.089,.016,2.2,.713,.049);
  for (const x of [-.341,.341]) box(leaf,frame,x,.115,.009,2.196,.037,.055);
  for (const y of [.016,2.107]) box(leaf,frame,0,.12,y,y+.083,.705,.05);
  box(leaf,trim,0,.122,.105,.181,.645,.026);
  box(leaf,enamel,0,.121,.987,1.076,.646,.015);
  box(leaf,red,0,.13,.969,.995,.646,.011);
  for (const x of [-.209,-.126,-.043,.04,.123,.206]) box(leaf,frame,x,.135,1.02,1.04,.047,.008);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.48});
  const body=new THREE.Mesh(shell.build(),material), left=new THREE.Mesh(leaf.build(),material), right=left.clone();
  for (const mesh of [body,left,right]) {
    mesh.castShadow=mesh.receiveShadow=true;
    root.add(mesh);
  }
  scene.add(root);
  const update=()=>{
    right.position.x=.353+.661*(outside?gate.outside:gate.inside);
    left.position.x=-right.position.x;
  };
  update();
  return update;
}

export function exteriorPassages(scene: THREE.Scene, routes: ResidentRoutes) {
  const updates: (()=>void)[]=[];
  for (const gate of routes.gates.values()) {
    gate.door.porch=vestibule;
    updates.push(dressPassage(scene,gate,true));
    // 保持 E 键进出。玩家、单车和跟随相机都不能进入换景用的门斗。
    const ring=[];
    for (const [depth,x] of [[-1.4,-half],[.15,-half],[.15,half],[-1.4,half]]) {
      const p=atDoor(gate.outer,depth,x);
      ring.push(p.x,p.z);
    }
    routes.campus.collider.addRing(new Float32Array(ring),gate.door.y,gate.door.y+2.4);
  }
  return () => { for (const update of updates) update(); };
}

// 引路箭头贴地。目的地用一个小标记，交互距离内收起，避免挡住对话人物。
import * as THREE from 'three';
import type { Campus } from './campus';
import { clamp } from '../util/math';

function marker() {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 144;
  const g = canvas.getContext('2d')!;
  g.beginPath();
  g.moveTo(64,130);
  g.bezierCurveTo(50,110,19,85,19,57);
  g.arc(64,57,45,Math.PI,2*Math.PI);
  g.bezierCurveTo(109,85,78,110,64,130);
  g.closePath();
  g.shadowColor = 'rgba(50,18,12,.65)'; g.shadowBlur = 9; g.shadowOffsetY = 4;
  g.fillStyle = '#b51f34'; g.fill();
  g.shadowColor = 'transparent'; g.lineWidth = 6; g.strokeStyle = '#fffae9'; g.stroke();
  g.fillStyle = '#fff9e8'; g.beginPath(); g.arc(64,57,17,0,2*Math.PI); g.fill();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite:false, depthTest:false, fog:false }));
  sprite.renderOrder = 7;
  sprite.center.set(.5,0);
  return sprite;
}

export class Guide {
  group = new THREE.Group();
  private pin = marker();
  private ring: THREE.Mesh;
  private readonly arrows: THREE.InstancedMesh;
  private readonly limit = 26;
  private matrix = new THREE.Matrix4();
  private point = new THREE.Vector3();
  private rotation = new THREE.Quaternion();
  private scale = new THREE.Vector3();

  constructor(private c: Campus) {
    const s = new THREE.Shape();
    s.moveTo(0,.27); s.lineTo(.26,-.035); s.lineTo(.26,-.19);
    s.lineTo(0,.11); s.lineTo(-.26,-.19); s.lineTo(-.26,-.035); s.closePath();
    const g = new THREE.ShapeGeometry(s).rotateX(Math.PI/2);
    this.arrows = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({
      color:0xca2639,transparent:true,opacity:.77,side:THREE.DoubleSide,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
    }), this.limit);
    this.arrows.frustumCulled = false;
    this.arrows.renderOrder = 5;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.53,.575,48).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({ color:0xfaca67,transparent:true,opacity:.87,depthWrite:false }));
    this.ring.renderOrder = 6;
    this.group.add(this.arrows,this.pin,this.ring);
  }

  update(time: number, route: [number,number,number][], px: number, py: number, pz: number,
    target: [number,number,number] | null) {
    this.group.visible = !!target;
    if (!target) return;
    const d = Math.hypot(target[0]-px,target[2]-pz);
    const size = clamp(.037*(d+4),.28,28);
    this.pin.position.set(target[0],target[1]+2.04+.045*Math.sin(time*2.7),target[2]);
    this.pin.scale.set(size,size*1.125,1);
    this.pin.visible = d > 2.3;
    this.ring.position.set(target[0],target[1]+.05,target[2]);
    const k = 1 + Math.sin(time*2.7)*.07;
    this.ring.scale.set(k,1,k);
    const gap = 2.1;
    let n = 0, next = gap - ((time*1.4) % gap) + 1.2, acc = 0;
    let [ax,ay,az] = route.length && Math.hypot(route[0][0]-px,route[0][2]-pz)<3 ? route[0] : [px,py,pz];
    for (const [bx,by,bz] of route) {
      const len = Math.hypot(bx-ax,bz-az);
      if (len > .01) {
        this.rotation.setFromAxisAngle(this.group.up,Math.atan2(bx-ax,bz-az));
        while (next < acc+len && n < this.limit) {
          const t = (next-acc)/len, x = ax+(bx-ax)*t, z = az+(bz-az)*t;
          const h = this.c.heightAt(x,z,ay+(by-ay)*t+.2);
          this.scale.setScalar(Math.min(1,(this.limit-n)/6,next/3));
          this.matrix.compose(this.point.set(x,h+.07,z),this.rotation,this.scale);
          this.arrows.setMatrixAt(n++,this.matrix);
          next += gap;
        }
        acc += len;
      }
      ax = bx; ay = by; az = bz;
      if (n >= this.limit) break;
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
  }
}

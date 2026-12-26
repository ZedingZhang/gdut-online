// 金色立体字。题字与楼号使用系统字体，不把实拍中的标识、人物或照片打进游戏。
import * as THREE from 'three';
import { BRUSH, FONT } from '../engine/textures';
import { Mesher } from './geo';

let atlas: THREE.CanvasTexture | undefined;
function goldAtlas() {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i=0;i<=6;i++) {
    const x = i ? (i-1)%2*512+256 : 512, y = Math.ceil(i/2)*256+128;
    ctx.font = i ? `bold 202px ${FONT}` : `222px ${BRUSH}`;
    const text = i ? '教'+i : '图书馆';
    const gold = ctx.createLinearGradient(0,y-105,0,y+105);
    gold.addColorStop(0,'#fadc7d'); gold.addColorStop(.35,'#fff2a2');
    gold.addColorStop(.54,'#f4b335'); gold.addColorStop(1,'#ffda71');
    [...text].forEach((letter,j) => {
      const u = x+(j-(text.length-1)*.5)*(i ? 228 : 333);
      ctx.strokeStyle = '#492e0e'; ctx.lineWidth = 8; ctx.strokeText(letter,u+5,y+9);
      ctx.strokeStyle = '#ad6922'; ctx.lineWidth = 5; ctx.strokeText(letter,u+3,y+4);
      ctx.strokeStyle = '#fff2a9'; ctx.lineWidth = 2; ctx.strokeText(letter,u,y);
      ctx.fillStyle = gold; ctx.fillText(letter,u,y);
    });
  }
  atlas = new THREE.CanvasTexture(canvas); atlas.colorSpace = THREE.SRGBColorSpace;
  return atlas;
}

export class Inscriptions extends Mesher {
  /** 0 为图书馆，其余为教一至教六。坐标取字面正中心。 */
  sign(i: number, x: number,y: number,z: number, nx: number,nz: number,h: number) {
    const u = i ? (i-1)%2*.5 : 0, v = 1-Math.ceil(i/2)*.25;
    const w = (i ? 1 : 2)*h;
    const p = (a: number,b: number) => [x+nz*w*a,y+b*h/2,z-nx*w*a];
    this.quad(p(-1,-1),p(1,-1),p(1,1),p(-1,1),[nx,0,nz],[u+.005,v-.246,u+(i?.495:.995),v-.004]);
  }

  mesh(night: { value: number }) {
    const map = goldAtlas();
    const mt = new THREE.MeshStandardMaterial({ map, alphaTest:.26, roughness:.31,
      metalness:.34, emissive:0xffce74, emissiveMap:map });
    const mesh = new THREE.Mesh(this.build(),mt);
    mesh.onBeforeRender = () => { mt.emissiveIntensity = .17+night.value*.78; };
    return mesh;
  }
}

import { FONT } from '../engine/textures';
import type { Mesher } from '../world/geo';
import { decal } from './dormArt';
import { HOME, ROOF } from './eastDorm';

// 楼层牌、房号与导视共用一张图集。按牌面比例分区，房号无需占用大块正方形纹理。
export const SIGN_SIZE = 1024;
const blue = '#17485b', jade = '#176659', red = '#982b39', cream = '#fff8e8';
const directions = [
  ['东区五栋', red], ['值 班 室',blue], ['公告栏',blue], ['出 口  ↓',jade],
  ['楼梯  →',jade], ['↑  楼梯',jade], ['上楼  →',jade], ['←  下楼',blue],
  ['413 – 418  →',red], ['↑  416',red], ['公共卫生间',blue], ['消火栓',red],
  ['配电间',blue], ['天台',blue], ['请刷卡',red], ['←  出口',jade],
] as const;
type Direction = typeof directions[number][0];
type Patch = [number, number, number, number];
function region(name: Direction | number): Patch {
  if (typeof name === 'number') {
    if (!Number.isInteger(name)) return [(Math.floor(name)-1)*160,392,160,56];
    if (name <= ROOF) return [(name-1)*144, 448, 144, 192];
    return [(name%100-13)*160, (Math.floor(name/100)-1)*56, 160, 56];
  }
  const i = directions.findIndex(([label])=>label===name);
  return [i%4*256, 640+Math.floor(i/4)*96, 256, 96];
}
export function sign(m: Mesher, id: Direction | number, x: number, y: number, z: number,
    w: number, h: number, yaw = 0) {
  const [u,v,a,b]=region(id), d=SIGN_SIZE;
  decal(m,x,y,z,w,h,yaw,[(u+1)/d,1-(v+b-1)/d,(u+a-1)/d,1-(v+1)/d]);
}
export function drawSigns(g: CanvasRenderingContext2D) {
  const panel = (id: Direction | number, bg: string, text: string, size: number) => {
    const [x,y,w,h] = region(id);
    g.fillStyle=bg; g.fillRect(x,y,w,h);
    g.fillStyle=cream;
    g.font='bold '+size+'px '+FONT;
    g.fillText(text,x+w/2,y+h/2+1,w-15);
  };
  g.textAlign='center'; g.textBaseline='middle';
  for (let n=1;n<=ROOF;n++) {
    for (let j=13;j<=18;j++) {
      const id=n*100+j;
      panel(id,id===416?red:blue,String(id),48);
    }
    if(n<ROOF) panel(n+.5,blue,n+'F – '+(n+1)+'F',37);
    const [x,y,w,h]=region(n);
    panel(n,n===HOME?red:blue,String(n),114);
    g.font='bold 23px '+FONT;
    g.fillText('东区五栋',x+w/2,y+24);
    g.font='bold 18px '+FONT;
    g.fillText(n===1?'门 厅':n+'13 — '+n+'18',x+w/2,y+h-21);
  }
  for (const [name,bg] of directions) panel(name,bg,name,54);
}

// 东五的平面图沿用室外小地图的朝向和颜色，墙线、楼梯与门口直接取自三维场景。
import { BAY } from '../world/dormPlan';
import {
  type DormPosition, type EastDorm, END, floorNumber, floorY, HOME, LEAF, LEFT, LOBBY, RAIL, RIGHT, STAIRS, TURN, WALL,
} from '../interior/eastDorm';

type Point=[number,number];
const landing=(LEFT+STAIRS.start)/2, turn=(TURN+END)/2;
const up=(RAIL+STAIRS.mid)/2, down=(STAIRS.inner+STAIRS.mid)/2;
const hall=(RAIL+WALL)/2;
const home:Point=[0,LEAF.z], exit:Point=[LOBBY.x,LOBBY.door];
const red='#b31e37', green='#136856';

// 只画当下要走的一段。折返到上一跑之后，不再显示脚下那一跑的线。
export function dormRoute(access:EastDorm,p:DormPosition) {
  const y=access.heightAt(p.x,p.z,p.y), n=floorNumber(y);
  const path:Point[]=[];
  if(access.inRoom(p)) return {n,path,goal:home,label:'416'};
  path.push([p.x,p.z]);
  const dest=access.returning?1:HOME;
  if(Math.abs(y-floorY(dest))<.04) {
    if(dest===HOME) {
      if(p.x<LEFT) path.push([landing,p.z]);
      path.push([Math.max(landing,p.x),hall],[0,hall],home);
      return {n,path,goal:home,label:'416'};
    }
    if(p.z>WALL || p.x<LOBBY.x-LOBBY.half) path.push([p.x,up],[LOBBY.x,up]);
    else path.push([LOBBY.x,p.z]);
    path.push(exit);
    return {n,path,goal:exit,label:'出口'};
  }
  const rising=y<floorY(dest);
  const first=rising?up:down, last=rising?down:up;
  if(p.x>LEFT) {
    if(n===1 && p.z<WALL) path.push([LOBBY.x,p.z],[LOBBY.x,up]);
    else path.push([p.x,hall]);
  }
  if (p.x>=STAIRS.start) path.push([landing,p.x>LEFT?hall:p.z],[landing,first]);
  const returningRun=p.x<STAIRS.start && (rising?p.z<STAIRS.mid:p.z>STAIRS.mid);
  if(!returningRun) {
    if(p.x<STAIRS.start) path.push([p.x,first]);
    path.push([turn,first],[turn,last]);
  } else path.push([p.x,last]);
  path.push([landing,last]);
  const goal:Point=returningRun?[landing+2.4,last]:[turn-2.4,STAIRS.mid];
  return {n,path,goal,label:(rising?'↑ ':'↓ ')+dest+'F'};
}

export function drawDormMap(g:CanvasRenderingContext2D, access:EastDorm,p:DormPosition, camYaw:number,yaw:number) {
  const {n,path,goal,label}=dormRoute(access,p);
  const size=g.canvas.width, radius=size/2, scale=size/20, a=camYaw-Math.PI;
  const c=Math.cos(a), s=Math.sin(a);
  const point=(x:number,z:number):Point=>[(x-p.x)*scale*c-(z-p.z)*scale*s,(z-p.z)*scale*c+(x-p.x)*scale*s];
  g.save();
  g.setTransform(1,0,0,1,radius,radius);
  g.fillStyle='#e6ddd0'; g.fillRect(-radius,-radius,size,size);
  g.save();
  g.rotate(a); g.scale(scale,scale); g.translate(-p.x,-p.z);
  function rect(color:string,x:number,z:number,w:number,d:number) {
    g.fillStyle=color; g.fillRect(x,z,w,d);
  }
  const tile='#fffaf1',wall='#ada397';
  rect('#cadbb3',LEFT,RAIL,RIGHT-LEFT,6.91);
  rect(wall,END-.13,STAIRS.inner-.13,LEFT-END+.26,RAIL-STAIRS.inner+.26);
  rect(tile,END,STAIRS.inner,LEFT-END,RAIL-STAIRS.inner);
  rect(wall,LEFT,WALL-.13,RIGHT-LEFT+.13,RAIL-WALL+.26);
  rect(tile,LEFT-.02,WALL,RIGHT-LEFT+.02,RAIL-WALL);
  for(let j=-3;j<=2;j++) {
    const x=j*BAY;
    rect('#ecd0b3',x-BAY/2+.079,LOBBY.door,BAY-.158,WALL-LOBBY.door-.13);
    rect(wall,x-.534,WALL-.172,1.068,.18);
    if(j%2===0) rect(wall,x+BAY/2-.19,RAIL-.388,.38,.389);
  }
  if(n===1) {
    rect(tile,LOBBY.x-LOBBY.half,LOBBY.door,2*LOBBY.half,WALL-LOBBY.door+.02);
    rect(green,LOBBY.x-1.15,LOBBY.door,2.3,.16);
    for(const x of [LOBBY.x-LOBBY.half,LOBBY.x+LOBBY.half-.65]) rect(wall,x,WALL-.54,.65,.54);
  } else if(n===HOME) {
    rect(tile,-1.8,LOBBY.door,3.6,WALL-LOBBY.door-.14);
    for(const d of [-1.756,.708]) rect('#bfdbd4',d,-2.48,1.048,4.951);
    rect(access.open?tile:red,-.537,WALL-.194,1.074,.212);
  }
  rect('#d7e1e0',TURN,STAIRS.inner,STAIRS.run,RAIL-STAIRS.inner);
  for(let i=0;i<=10;i++) rect('#a7b9b7',TURN+i*STAIRS.run/10,STAIRS.inner,.057,RAIL-STAIRS.inner);
  rect('#718683',TURN,STAIRS.mid-.068,STAIRS.run,.136);
  g.restore();
  g.lineJoin='round'; g.lineCap='round';
  if(path.length>1) {
    g.beginPath();
    for(const [x,z] of path) g.lineTo(...point(x,z));
    g.lineWidth=9; g.strokeStyle='#fff'; g.stroke();
    g.lineWidth=5; g.strokeStyle=red; g.stroke();
    // 两跑相距很近，箭头标清每一跑的前进方向。
    for(let i=1;i<path.length;i++) {
      const [ax,az]=point(...path[i-1]), [bx,bz]=point(...path[i]);
      if(Math.hypot(ax-bx,az-bz)<58) continue;
      g.save();
      g.translate((ax+bx)/2,(az+bz)/2);
      g.rotate(Math.atan2(bz-az,bx-ax));
      g.beginPath(); g.moveTo(9,0); g.lineTo(-6,-9); g.lineTo(-6,9); g.closePath();
      g.fillStyle=red; g.fill(); g.restore();
    }
  }
  // 目标过远时贴边，靠近时让出中央的玩家箭头。
  let [x,z]=point(...goal);
  const len=Math.hypot(x,z), r=radius-43;
  if(len>r) {
    // 沿可走的路线找与地图边界的交点，避免门厅转角处的标注落到相邻寝室。
    let ax=0, az=0;
    for(const q of path) {
      const [bx,bz]=point(...q);
      if(Math.hypot(bx,bz)>r) {
        const dx=bx-ax, dz=bz-az, dot=ax*dx+az*dz, d2=dx*dx+dz*dz;
        const t=(Math.sqrt(dot*dot+d2*(r*r-ax*ax-az*az))-dot)/d2;
        x=ax+t*dx; z=az+t*dz;
        break;
      }
      ax=bx; az=bz;
    }
    if(Math.hypot(x,z)>r+1) { x*=r/len; z*=r/len; }
  }
  if(Math.hypot(x,z)<67) z=z<0?-66:66;
  g.fillStyle='#866548'; g.font='bold 19px sans-serif'; g.textAlign='center'; g.textBaseline='middle';
  for(let i=-3;i<=2;i++) {
    if((n===1 && (i===-1 || i===0)) || (n===HOME && i===0)) continue;
    const [u,v]=point(i*BAY,WALL-1.5);
    if(Math.abs(u-x)>55 || Math.abs(v-z)>30) g.fillText(String(100*n+16+i),u,v);
  }
  g.fillStyle=label==='416'?red:green;
  g.beginPath(); g.roundRect(x-35,z-19,70,38,12); g.fill();
  g.strokeStyle='#fff'; g.lineWidth=3; g.stroke();
  g.fillStyle='#fff'; g.font='bold 23px sans-serif';
  g.fillText(label,x,z+1);
  g.rotate(camYaw-yaw);
  g.beginPath(); g.moveTo(0,-18); g.lineTo(13,14); g.lineTo(0,8); g.lineTo(-13,14); g.closePath();
  g.stroke(); g.fillStyle='#1762b7'; g.fill();
  g.restore();
}

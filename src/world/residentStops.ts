// 住户往返的楼栋。停车区的铺装和骑行路线共用同一个接入点。
import type { Campus } from './campus';
import type { ColoredMesher } from './geo';
import { AISLE, SLOT_WIDTH, type Rack } from './parking';

export const EAST='东区五栋';
export const DINING=['第一饭堂','第二饭堂'] as const;
export const TEACHING=['教学四号楼','教学六号楼'] as const;
export const VENUES=[EAST,...DINING,...TEACHING] as const;

type Point={x:number;z:number};
function front(r:Rack,depth:number):Point {
  return {x:r.x+r.door.nx*depth,z:r.z+r.door.nz*depth};
}

/** 教四和教六之间有一条横向步道。沿停车线接到步道中段，比对角穿过庭院更近。 */
export function sideAccess(c:Campus,r:Rack) {
  const p=front(r,AISLE), g=c.gn;
  if (Math.hypot(p.x-g[r.access*3],p.z-g[r.access*3+2])<16) return;
  for (const a of [r.access,...c.adj[r.access].filter((_,i)=>i%2===0)]) {
    const adj=c.adj[a];
    for (let j=0;j<adj.length;j+=2) {
      const b=adj[j], x=g[a*3], z=g[a*3+2], dx=g[b*3]-x, dz=g[b*3+2]-z;
      const along=dx*r.door.nx+dz*r.door.nz;
      if (Math.abs(along)<18 || Math.abs(g[a*3+1])+Math.abs(g[b*3+1])>.2) continue;
      const t=((p.x-x)*r.door.nx+(p.z-z)*r.door.nz)/along;
      if (t<=0 || t>=1) continue;
      const q={x:x+t*dx,z:z+t*dz};
      if (Math.hypot(q.x-p.x,q.z-p.z)<16) return {a,b,q};
    }
  }
}

export function paveStops(c:Campus,racks:Rack[],pads:ColoredMesher) {
  const doors=VENUES.map(v=>c.building(v).doors[0]);
  // 与车位合并绘制。地表栅格同步改为硬地，避免铺装上长草或生成绿篱。
  function strip(a:Point,b:Point,width:number,y:number) {
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    if (length<.1) return;
    const rot=Math.atan2(dx,dz), sx=dx/length, sz=dz/length;
    const rows=Math.ceil(length/1.2), cols=Math.round(width/SLOT_WIDTH);
    const tile=length/rows, w=width/cols;
    for (let i=0;i<rows;i++) for (let j=0;j<cols;j++) {
      const u=(i+.5)*tile, v=(j+.5)*w-width/2;
      pads.color((i+j)%2 ? 0xa5a49c : 0x9f9e96)
        .box(a.x+u*sx+v*sz,a.z+u*sz-v*sx,0,y,w-.012,tile-.012,rot);
    }
    for (let u=0;u<=length;u+=.4) for (let v=-width/2;v<=width/2;v+=.4)
      c.pave(a.x+u*sx+v*sz,a.z+u*sz-v*sx);
  }
  for (const rack of racks) {
    if (!doors.includes(rack.door)) continue;
    const home=rack.door===doors[0], width=SLOT_WIDTH*rack.slots.length;
    strip(front(rack,1.2),front(rack,home ? 5.9 : 3.54),width,.023);
    if (home) continue;
    const access=sideAccess(c,rack)?.q ?? {x:c.gn[3*rack.access],z:c.gn[3*rack.access+2]};
    const p=front(rack,AISLE);
    if (Math.hypot(p.x-access.x,p.z-access.z)<22) strip(p,access,SLOT_WIDTH*2,.018);
  }
}

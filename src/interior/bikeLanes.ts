// 单车只在车位外侧接入骑行路网，楼门和车位内侧之间是步行路线。
import { sideAccess } from '../world/residentStops';
import type { Campus } from '../world/campus';
import { AISLE, atSlot, type BikeSlot, type ParkingRows } from '../world/parking';
import { lerp, wrapPi } from '../util/math';
import { keepBikeOffSteps } from '../actors/bike';

export type Point = {x:number; z:number};
export const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.z-b.z);
const bearing = (a:Point,b:Point) => Math.atan2(b.x-a.x,b.z-a.z);
const between = (a:Point,b:Point,t:number) => ({x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t)});
export type LanePoint = Point & { yaw:number; limit:number; at:number; left?:number; right?:number };
export type BikeLane = { points:LanePoint[]; length:number };

/** 路口按实际可用宽度修圆。按弯道半径限速，并把减速点提到转弯之前。 */
function profile(raw:Point[]): BikeLane {
  let length=0;
  const points:LanePoint[]=[];
  for (let i=0;i<raw.length;i++) {
    const b=raw[i], a=points.at(-1);
    if (a) {
      const d=distance(a,b);
      if (d<.08 && i+1<raw.length) continue;
      length+=d;
    }
    points.push({...b,at:length,limit:6.1,yaw:0});
  }
  for (let i=points.length-1;i>=0;i--) {
    const p=points[i], a=points[i-1], b=points[i+1];
    if (!b) {
      p.yaw=bearing(a,p);
      p.limit=0;
      continue;
    }
    const after=bearing(p,b), before=a ? bearing(a,p) : after;
    const turn=wrapPi(after-before);
    p.yaw=before+turn*.5;
    const radius=(b.at-(a?.at ?? 0))*.5/Math.max(.001,Math.abs(turn));
    p.limit=Math.min(p.limit,Math.sqrt(b.limit*b.limit+5*(b.at-p.at)),Math.sqrt(2.7*radius));
    if (p.at<4 || length-p.at<4) p.limit=Math.min(p.limit,2.25);
  }
  return {points,length};
}

export class BikeLanes {
  private cache = new Map<BikeSlot,Map<BikeSlot,BikeLane | null>>();
  constructor(private c: Campus, private rows: ParkingRows) {}

  between(a:BikeSlot,b:BikeSlot) {
    let from=this.cache.get(a);
    if (!from) this.cache.set(a,from=new Map());
    if (!from.has(b)) from.set(b,this.plan(a,b));
    return from.get(b)!;
  }

  /** 提前在窄段前并回中线，沿行进方向逐段收窄可用宽度。 */
  allowedOffset(points:LanePoint[], i:number, progress:number, desired:number) {
    if (!desired) return 0;
    const sign=Math.sign(desired);
    let width=Math.abs(desired);
    for (let j=i;j<points.length && points[j-1].at<progress+4.4;j++) {
      const room=this.room(points[j-1],points[j],sign);
      width=Math.min(width,room+Math.max(0,points[j-1].at-progress-.6)*.29);
    }
    return sign*width;
  }

  // 只量一次通道两侧的净宽，不能绕到栏杆或树池的另一边。
  private room(a:LanePoint,b:LanePoint,sign:number) {
    const key=sign>0 ? 'right' : 'left';
    if (a[key]!==undefined) return a[key];
    let width=0;
    for (const step of [.32,.64,.96,1.28]) {
      const x=-Math.cos(a.yaw)*step*sign, z=Math.sin(a.yaw)*step*sign;
      if (!this.clearance({x:a.x+x,z:a.z+z},{x:b.x+x,z:b.z+z})) break;
      width=step;
    }
    a[key]=width;
    return width;
  }

  // 校园路网早于车棚和门厅生成。把靠墙、贴车排的点移到通道内。
  private clear(p:Point,yaw:number) {
    const q={x:p.x,y:0,z:p.z};
    keepBikeOffSteps(this.c,q,0,yaw,1.06);
    this.rows.avoid(q,true,undefined,true);
    this.c.collider.resolve(q,0,.82);
    p.x=q.x; p.z=q.z;
  }

  // 东五门口长直路的路网节点只在两端。把车位接到路面上的投影，
  // 比较两个方向的总路程，不沿草坪斜骑几十米，也不先到路口再原路折返。
  private links(slot:BikeSlot) {
    const c=this.c, access=slot.rack.access, p=atSlot(slot,AISLE);
    const node=(i:number)=>({x:c.gn[i*3],z:c.gn[i*3+2]});
    const direct=distance(p,node(access));
    const cross=sideAccess(c,slot.rack);
    if (cross && this.clearance(p,cross.q)) {
      const {a,b,q}=cross;
      return [a,b].map(id=>({id,via:[q],cost:distance(p,q)+distance(q,node(id))}));
    }
    if (direct>28) {
      const near=[access,...c.adj[access].filter((_,i)=>i%2===0)];
      for (const start of near) {
        const adj=c.adj[start];
        for (let i=0;i<adj.length;i+=2) {
          if (!adj[i+1]) continue;
          const end=adj[i], a=node(start), b=node(end), length=distance(a,b);
          if (length<40 || Math.abs(c.gn[start*3+1])+Math.abs(c.gn[end*3+1])>.2) continue;
          const along=((p.x-a.x)*(b.x-a.x)+(p.z-a.z)*(b.z-a.z))/length;
          for (const offset of [0,1,-1,2,-2,3,-3,4,-4]) {
            const t=(along+offset)/length;
            if (t<=0 || t>=1) continue;
            const q=between(a,b,t);
            if (distance(p,q)>12) continue;
            const via:Point[]=[];
            if (!this.clearance(p,q)) {
              // 有长椅或垃圾桶时先沿车排平移，绕出障碍后再接入车道。
              const corner={x:p.x+(b.x-a.x)*offset/length,z:p.z+(b.z-a.z)*offset/length};
              if (!offset || !this.clearance(p,corner) || !this.clearance(corner,q)) continue;
              via.push(corner);
            }
            via.push(q);
            return [start,end].map(id=>({id,via,cost:distance(p,q)+distance(q,node(id))}));
          }
        }
      }
    }
    return [{id:access,via:[] as Point[],cost:direct}];
  }

  private plan(from:BikeSlot,to:BikeSlot): BikeLane | null {
    const c=this.c;
    if (from.rack.access<0 || to.rack.access<0) return null;
    const starts=this.links(from), ends=this.links(to);
    let first=starts[0], last=ends[0], best=Infinity;
    for (const b of ends) {
      const flow=c.flowTo(b.id,true);
      for (const a of starts) {
        const cost=a.cost+flow.dist[a.id]+b.cost;
        if (cost<best) { best=cost; first=a; last=b; }
      }
    }
    if (!Number.isFinite(best)) return null;
    const flow=c.flowTo(last.id,true), path:Point[]=[atSlot(from,AISLE)];
    path.push(...first.via);
    for (let i=first.id;i>=0;i=flow.next[i]) {
      const p={x:c.gn[i*3],z:c.gn[i*3+2]};
      for (const d of c.doorsNear(p.x,p.z) ?? []) {
        if (!d.porch) continue;
        const x=p.x-d.x, z=p.z-d.z, out=x*d.nx+z*d.nz;
        if (out<0 || out>d.porch+3.9 || Math.abs(x*d.nz-z*d.nx)>3.1) continue;
        p.x+=d.nx*(d.porch+3.9-out);
        p.z+=d.nz*(d.porch+3.9-out);
      }
      path.push(p);
      if (i===last.id) break;
    }
    path.push(...last.via.slice().reverse());
    path.push(atSlot(to,AISLE));
    const samples:Point[]=[path[0]];
    for (let i=1;i<path.length;i++) {
      const a=path[i-1], b=path[i], steps=Math.ceil(distance(a,b)/1.45);
      for (let j=1;j<=steps;j++) samples.push(between(a,b,j/steps));
    }
    if (samples.length<3) return null;
    for (let round=0;round<7;round++) {
      for (let i=1;i<samples.length-1;i++) {
        const a=samples[i-1], p=samples[i], b=samples[i+1];
        p.x+=(a.x+b.x-2*p.x)*.29;
        p.z+=(a.z+b.z-2*p.z)*.29;
        this.clear(p,bearing(a,b));
      }
    }
    for (let i=1;i<samples.length;i++) {
      if (this.clearance(samples[i-1],samples[i])) continue;
      if (!this.detour(samples,i)) return null;
    }
    return profile(samples);
  }

  // 连排树池可能把相邻两个点推向不同方向。在碰撞段两侧寻找整条可通过的弧线。
  private detour(points:Point[],i:number) {
    const lo=Math.max(0,i-5), hi=Math.min(points.length-1,i+4);
    const a=points[lo], b=points[hi], length=distance(a,b);
    if (length<1) return false;
    const count=Math.ceil(length);
    for (let side=.6;side<=6;side+=.6) for (const offset of [side,-side]) {
      const arc:Point[]=[];
      for (let j=1;j<=count;j++) {
        const t=j/count, p=between(a,b,t), w=offset*Math.sin(Math.PI*t)**2/length;
        p.x-=(b.z-a.z)*w; p.z+=(b.x-a.x)*w;
        if (!this.clearance(arc.at(-1) ?? a,p)) break;
        arc.push(p);
      }
      if (arc.length===count) {
        points.splice(lo+1,hi-lo,...arc);
        return true;
      }
    }
    return false;
  }

  private clearance(a:Point,b:Point) {
    const count=Math.ceil(distance(a,b)/.42), yaw=bearing(a,b);
    for (let j=0;j<=count;j++) {
      const p=between(a,b,j/(count || 1)), q={...p,y:0};
      const y=this.c.heightAt(p.x,p.z,.1);
      if (this.c.flightAt(p.x,p.z,y) || this.c.collider.resolve(q,y,.52)) return false;
      this.rows.avoid(q,true);
      keepBikeOffSteps(this.c,q,y,yaw,1);
      if (distance(p,q)>.12) return false;
    }
    return true;
  }
}

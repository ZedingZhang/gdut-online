// 一次出门只借一辆车。车留在原车位、骑手身下或某一站的车位上，和当前渲染场景无关。
import { bodyGap } from '../actors/avoid';
import { keepBikeOffSteps, WHEELBASE } from '../actors/bike';
import { clamp, damp, dampAngle, lerp, smooth, wrapPi } from '../util/math';
import { AISLE, atSlot, PARK_HEIGHT, setSlotBike, SLOT_WIDTH, WALK_SIDE, type BikeSlot, type ParkedBike } from '../world/parking';
import { distance, type BikeLane, type Point } from './bikeLanes';
import type { PlayerPose, Resident } from './dormLife';
import { approach, atDoor, EAST, lane, OUTSIDE, type Passage, type ResidentRoutes, type Venue } from './residentRoutes';
import { hours, type Visit } from './residentSchedule';

type Leg = { from:BikeSlot; to:BikeSlot; route:BikeLane };
type Phase = 'beside' | 'unlock' | 'mount' | 'reverse' | 'turn' | 'ride' |
  'align' | 'dock' | 'lock' | 'stepOff' | 'leave' | 'parked';
const side=SLOT_WIDTH/2;
// 等候点留在窄道和转弯之前，刚倒出的车可以先把车头摆正。
const approachLength=11, waitingLine=approachLength+1.24;

export class ResidentRide {
  phase:Phase='parked';
  readonly bike:ParkedBike;
  readonly speed:number;
  readonly delay:number;
  private held=new Set<BikeSlot>();
  private index=0;
  private time=0;
  private startYaw=0;
  private progress=0;
  private segment=1;
  private velocity=0;
  private offset=0;
  private yielding=0;
  private candidate={x:0,y:0,z:0};
  travel=0;
  shuffle=0;
  pedal=0;
  pitch=0;
  roll=0;
  steer=0;

  private constructor(private routes:ResidentRoutes, private legs:Leg[], r:Resident, visits:Visit[]) {
    this.bike=legs[0].from.bike!;
    this.speed=4.6+(r.pace-1.3)*3.4;
    // 折返同一个车位，提前留出每一站的空位，进楼期间仍由本人保管。
    for (const {from} of legs) {
      this.held.add(from);
      from.reserved=true;
    }
    let saved=0, origin:Venue=EAST;
    for (let i=0;i<visits.length-1;i++) {
      const v=visits[i], leg=legs[i];
      const onFoot=routes.path(origin,v.venue).length/r.pace;
      const atBothEnds=(distance(leg.from,leg.from.rack.door)+distance(leg.to,leg.to.rack.door))/r.pace+18;
      saved+=onFoot-atBothEnds-leg.route.length/this.speed*1.13;
      if (v.until) break;
      origin=v.venue;
    }
    // 先吃饭再上课的同学能省下两段步行时间，避免提前一小时到教室空等。
    const allowance=visits[1]?.until ? 1.7 : visits[0].until ? 1.05 : .68;
    this.delay=clamp(saved*hours-.09,0,allowance);
  }

  static book(routes:ResidentRoutes, r:Resident, visits:Visit[]) {
    const stops=visits.slice(0,-1).map(v=>routes.slots.get(v.venue)!.filter(s=>!s.bike && !s.reserved));
    if (!stops.length || stops.some(row=>!row.length)) return;
    const home=routes.slots.get(EAST)!.filter(s=>s.bike && !s.reserved);
    const next=stops[0][0];
    home.sort((a,b)=>distance(a,next)-distance(b,next));
    // 只考虑完整可达的往返行程。一处转弯被挡就换个位置试，不留下部分预约。
    const legs:Leg[]=[];
    const connect=(from:BikeSlot,source:BikeSlot):boolean=>{
      const last=legs.length===stops.length;
      for (const to of last ? [source] : stops[legs.length]) {
        const route=routes.bikes.between(from,to);
        if (!route) continue;
        legs.push({from,to,route});
        if (last || connect(to,source)) return true;
        legs.pop();
      }
      return false;
    };
    for (const source of home) if (connect(source,source)) return new ResidentRide(routes,legs,r,visits);
  }

  get leg() { return this.legs[this.index]; }
  get mounted() {
    return this.phase==='reverse' || this.phase==='turn' || this.phase==='ride' ||
      this.phase==='align' || this.phase==='dock' || this.phase==='lock';
  }
  get stepAcross() {
    if (this.phase==='mount') return 1-smooth(0,.83,this.time);
    if (this.phase==='stepOff') return smooth(0,.83,this.time);
  }

  /** 从同一条楼前步行通道取车和离开，始终走到车身侧面再跨上车。 */
  footpath(gate:Passage,take:boolean,player?:PlayerPose):Point[] {
    const s=take ? this.leg.from : this.leg.to;
    const p=atSlot(s,WALK_SIDE,side), d=gate.outer;
    const sign=Math.sign((p.x-d.x)*d.nz-(p.z-d.z)*d.nx);
    const rear=atDoor(d,-.18,sign*2.45);
    if (!take) return [rear,atDoor(d,approach+1.42,sign*2.17),atDoor(d,approach+.83,lane),atDoor(d,approach,lane)];
    // 从门扇和进楼等候线之间绕到对侧，不横穿在门口排队的人。
    const walk:Point[]=sign<0 ? [atDoor(d,approach,-1.38),atDoor(d,.86,-2.17)] :
      player && distance(player,d)<1.55 ? [atDoor(d,approach+.66,-lane),atDoor(d,1.66,2.17)] :
      [atDoor(d,.51,-.25),atDoor(d,.51,2.17)];
    // 紧贴楼面的车排只剩窄通道，去取车的人沿墙走，把靠车排的一侧留给刚下车的人。
    if ((s.x-d.x)*d.nx+(s.z-d.z)*d.nz<2.25) {
      walk.push(atDoor(d,-.78,sign*2.45),atSlot(s,WALK_SIDE-.72,side));
    } else walk.push(rear);
    return [...walk,p];
  }

  private release(slot:BikeSlot) {
    if (this.held.delete(slot)) slot.reserved=false;
  }

  // 只用于重开游戏或取消还没出发的行程。切换视角和进出建筑不能调用。
  cancel() {
    const home=this.legs[0].from;
    for (const slot of this.held) {
      if (slot.bike===this.bike && slot!==home) setSlotBike(slot,null);
      this.release(slot);
    }
    if (home.bike!==this.bike) setSlotBike(home,this.bike);
  }

  private change(phase:Phase,r:Resident) {
    this.phase=phase;
    this.startYaw=r.yaw;
    this.time=0;
  }
  begin(r:Resident) {
    this.progress=this.velocity=this.offset=this.yielding=0;
    this.segment=1;
    this.travel=this.shuffle=this.pedal=0;
    this.change('beside',r);
  }
  parked() {
    this.phase='parked';
    this.index++;
    if (this.index===this.legs.length) this.release(this.legs[0].from);
  }

  /** 车位内的动作由位移驱动。有人挡在车后时停在当前帧，不抢先取还车。 */
  step(r:Resident,dt:number,all:Resident[],player?:PlayerPose):boolean {
    const {from,to,route}=this.leg;
    if (this.phase==='ride') {
      this.cycle(r,dt,route,all,player);
      return false;
    }
    const taking=this.phase==='beside' || this.phase==='unlock' || this.phase==='mount' ||
      this.phase==='reverse' || this.phase==='turn';
    const slot=taking ? from : to, rot=slot.rack.rot;
    const t=this.time+dt;
    let along=0, out=0, yaw=rot, duration=0, then:Phase;
    switch(this.phase) {
      case 'beside':
        duration=1.82; then='unlock'; along=side;
        out=WALK_SIDE*(1-smooth(0,1.56,t));
        yaw=this.startYaw+wrapPi(rot+Math.PI-this.startYaw)*smooth(0,.45,t)+Math.PI*smooth(.81,duration,t);
        break;
      case 'unlock': duration=.5; then='mount'; along=side; break;
      case 'mount':
        duration=.83; then='reverse'; along=side*(1-smooth(0,duration,t));
        break;
      case 'reverse':
        duration=2.55; then='turn'; out=AISLE*smooth(.32,duration,t);
        break;
      case 'turn': case 'align': {
        const turn=wrapPi((taking ? route.points[0].yaw : rot)-this.startYaw);
        duration=Math.max(.23,Math.abs(turn)*.52);
        yaw=this.startYaw+turn*smooth(0,duration,t);
        then=taking ? 'ride' : 'dock'; out=AISLE;
        break;
      }
      case 'dock':
        duration=2.52; then='lock'; out=AISLE*(1-smooth(0,duration,t));
        break;
      case 'lock': duration=.56; then='stepOff'; break;
      case 'stepOff':
        duration=.83; then='leave'; along=side*smooth(0,duration,t);
        break;
      case 'leave':
        duration=1.79; then='parked'; along=side; out=WALK_SIDE*smooth(0,duration,t);
        break;
      default: return false;
    }
    if (this.phase==='unlock' && t>=duration && all.some(q=>{
      if (q===r || q.place!==OUTSIDE) return false;
      const b=q.outing?.ride;
      if (!b?.mounted && b?.phase!=='mount') return false;
      // 同一排的还车人已在外侧等候，不能又让出发的人等他。
      if (b.leg.to.rack===from.rack && b.phase==='ride' && b.leg.route.length-b.progress>=approachLength) return false;
      return distance(q,route.points[0])<8;
    })) return false;
    const p=atSlot(slot,out,along);
    if (this.blocked(r,p,all,player,yaw)) return false;
    if (this.mounted) this.travel+=distance(r,p)*(taking ? -1 : 1);
    if (this.phase==='turn' || this.phase==='align') {
      const delta=wrapPi(yaw-r.yaw);
      this.shuffle+=.32*delta;
      this.steer=clamp(delta/dt*.18,-.5,.5);
      if (t>=duration) this.steer=0;
    }
    this.time=t;
    r.x=p.x; r.z=p.z;
    r.y=PARK_HEIGHT*smooth(1.4,.9,Math.abs(out));
    r.yaw=yaw;
    if (t<duration) return false;
    if (then==='reverse') setSlotBike(from,null);
    if (then==='ride' && this.index>0) this.release(from);
    if (then==='stepOff') setSlotBike(to,this.bike);
    this.change(then,r);
    return then==='parked';
  }

  // 倒车、调头和对正车位共用车排前的窄道。先进入的车驶离之后才放下一辆。
  get parking() {
    if (this.phase==='parked') return;
    if (this.progress<approachLength) return this.leg.from.rack;
    if (this.leg.route.length-this.progress<approachLength) return this.leg.to.rack;
  }

  private get aisle() {
    if (!this.mounted && this.phase!=='mount') return;
    if (this.progress<3) return this.leg.route.points[0];
    if (this.leg.route.length-this.progress<6) return this.leg.route.points.at(-1);
  }

  private blocked(r:Resident,p:Point,all:Resident[],player?:PlayerPose,facing=r.yaw) {
    for (let k=-1;k<all.length;k++) {
      const q=k<0 ? player : all[k];
      if (!q || q===r || (k>=0 && all[k].place!==OUTSIDE) || Math.abs(q.y-r.y)>1) continue;
      if (Math.abs(p.x-q.x)>2 || Math.abs(p.z-q.z)>2) continue;
      const yaw=k>=0 ? all[k].yaw : player?.bikeYaw;
      const bike=k>=0 ? all[k].outing?.ride?.mounted : player?.bikeYaw!==undefined;
      const gap=bodyGap(p,facing,this.mounted,q,yaw,bike);
      if (gap<.51 && gap<bodyGap(r,r.yaw,this.mounted,q,yaw,bike)-1e-5) return true;
    }
    return false;
  }

  /** 根据前方路况、交会和车排占用决定目标速度和偏移。 */
  private traffic(r:Resident,route:BikeLane,all:Resident[],player?:PlayerPose) {
    const {points,length}=route, left=length-this.progress;
    const next=points[this.segment], prev=points[this.segment-1];
    const t=clamp((this.progress-prev.at)/(next.at-prev.at || 1));
    // 在车排前收油制动，最后一段不插值到零速，确保能精确停在转向点。
    let cap=Math.min(this.speed,Math.sqrt(4.5*left),lerp(prev.limit,next.limit || prev.limit,t));
    const ux=Math.sin(r.yaw), uz=Math.cos(r.yaw);
    // 校道靠右行驶，空出中间给步行人流；出入车排时收回到停车线。
    let shift=.94*smooth(4,10,Math.min(this.progress,left));
    let waiting=false;
    for (let k=-1;k<all.length;k++) {
      const b=k<0 ? player : all[k];
      if (!b || b===r) continue;
      if (k>=0 && left<waitingLine+8 && left>=approachLength && all[k].outing?.parking===this.leg.to.rack) {
        waiting=true;
        // 多位同学回同一排的不同车位时，等候线也可能正对着出车口。
        // 给从窄道出来的车多留一辆车的转弯距离，已经停下的骑手用脚倒退。
        const q=all[k], ride=q.outing?.ride;
        if (ride?.mounted && distance(q,r)<3.7) {
          const extra=Math.min(4.5,left-waitingLine+2.3);
          this.yielding=Math.max(this.yielding,extra);
        }
      }
      if ((k>=0 && all[k].place!==OUTSIDE) || Math.abs(b.y-r.y)>1) continue;
      const dx=b.x-r.x, dz=b.z-r.z;
      if (Math.abs(dx)>18 || Math.abs(dz)>18) continue;
      const other=k<0 ? undefined : all[k].outing?.ride;
      if ((other?.mounted || other?.phase==='mount') && !this.aisle) {
        const aisle=other.aisle;
        if (aisle) {
          const x=aisle.x-r.x, z=aisle.z-r.z, ahead=x*ux+z*uz;
          if (ahead>2.8 && Math.abs(z*ux-x*uz)<3.1)
            cap=Math.min(cap,Math.max(0,ahead-4.15)*1.5);
        }
      }
      if (Math.abs(dx)>6 || Math.abs(dz)>6) continue;
      const ahead=dx*ux+dz*uz, across=dz*ux-dx*uz, lateral=across+this.offset;
      if (ahead< -1.62 || Math.abs(lateral)>2.44) continue;
      const ride=k<0 ? player?.bikeYaw!==undefined : other?.mounted;
      const follow=other?.mounted && Math.cos(all[k].yaw-r.yaw)>.6;
      if (!follow) {
        // 来车可能走的是另一条路网边。相对车身让出通道，不能假定双方共用一条中线。
        const gap=ride ? 1.13 : .96;
        const side=ahead<2.75 && Math.abs(across)>.16 ? -Math.sign(across) : lateral<.39 ? 1 : -1;
        const target=side>0 ? Math.max(shift,lateral+gap) : Math.min(shift,lateral-gap);
        shift=lerp(shift,target,smooth(6,2.7,ahead));
      }
      if (ahead>0 && Math.abs(across)<(ride ? .82 : .69)) {
        const room=ahead-(ride ? 2.05 : 1.29);
        // 有横向净空时可以推行速度错身，不能把并排的两辆车同时刹停。
        const creep=Math.abs(across)>.54 ? .83 : 0;
        cap=Math.min(cap,Math.max(creep,room*(follow ? 1.34 : 1.9)));
      }
    }
    if (waiting) {
      cap=Math.min(cap,Math.max(-.87,(left-waitingLine-this.yielding)*1.55));
      if (cap<0) shift=this.offset;
    } else this.yielding=0;
    return {cap,shift};
  }

  private clear(p:typeof this.candidate, yaw:number, radius:number) {
    const {x,y,z}=p, c=this.routes.campus;
    this.routes.rows.avoid(p,true);
    keepBikeOffSteps(c,p,y,yaw,this.bike.scale);
    return p.x===x && p.z===z && !c.collider.resolve(p,y,radius);
  }

  private cycle(r:Resident,dt:number,route:BikeLane,all:Resident[],player?:PlayerPose) {
    const {points,length}=route, left=length-this.progress;
    const ux=Math.sin(r.yaw), uz=Math.cos(r.yaw);
    const {cap,shift}=this.traffic(r,route,all,player);
    const speed=clamp(cap,this.velocity-4.4*dt,this.velocity+2.17*dt);
    const progress=clamp(this.progress+(left<.03 ? Math.max(.24,speed) : speed)*dt,0,length);
    let i=this.segment;
    while (i>1 && points[i-1].at>progress) i--;
    while (i<points.length-1 && points[i].at<progress) i++;
    const a=points[i-1], b=points[i], u=clamp((progress-a.at)/(b.at-a.at || 1));
    const yaw=a.yaw+wrapPi(b.yaw-a.yaw)*u;
    const edge=smooth(0,3,Math.min(progress,length-progress));
    const desired=this.routes.bikes.allowedOffset(points,i,progress,clamp(shift,-1.27,1.27)*edge);
    let offset=this.offset+clamp(desired-this.offset,-dt*1.85,dt*1.85);
    const p=this.candidate, c=this.routes.campus;
    // 路线中线已经检查过净空。错车时只在可通行的宽度内偏移，遇树池则收窄。
    const x0=lerp(a.x,b.x,u), z0=lerp(a.z,b.z,u), limit=(this.speed+.48)*dt;
    for (;;) {
      p.x=x0-Math.cos(yaw)*offset;
      p.z=z0+Math.sin(yaw)*offset;
      p.y=r.y;
      if (!offset || this.clear(p,yaw,.4)) break;
      offset=Math.abs(offset)<.12 ? 0 : offset*.72;
    }
    // 沿原路面行驶，不吸到旁边高出路面的楼梯。限制回正时的横向速度。
    const step=distance(r,p);
    if (step>limit) {
      p.x=lerp(r.x,p.x,limit/step);
      p.z=lerp(r.z,p.z,limit/step);
      if (c.collider.resolve(p,r.y,.32)) {
        this.velocity=0;
        return;
      }
    }
    p.y=c.heightAt(p.x,p.z,r.y-.46);
    let facing=dampAngle(r.yaw,yaw,14,dt);
    if (this.blocked(r,p,all,player,facing)) {
      // 与人并排时暂缓回正，先沿当前方向通过，再并回路线。
      p.x=r.x+ux*(progress-this.progress);
      p.z=r.z+uz*(progress-this.progress);
      offset=this.offset;
      facing=r.yaw;
      p.y=c.heightAt(p.x,p.z,r.y-.46);
      if (this.blocked(r,p,all,player) || !this.clear(p,facing,.36)) {
        this.velocity=0;
        return;
      }
    }
    if (Math.abs(r.y-p.y)>.2) {
      this.velocity=0;
      return;
    }
    const turn=clamp(wrapPi(yaw-r.yaw)/dt,-2.5,2.5);
    this.steer=damp(this.steer,clamp(Math.atan2(turn*WHEELBASE,Math.max(1,speed)),-.57,.57)*edge,10,dt);
    this.roll=damp(this.roll,-clamp(Math.atan2(speed*turn,9.81),-.28,.28)*edge,7,dt);
    const half=WHEELBASE*.5, x=ux*half, z=uz*half;
    const dy=c.heightAt(p.x-x,p.z-z,p.y-.46)-c.heightAt(p.x+x,p.z+z,p.y-.46);
    this.pitch=damp(this.pitch,clamp(Math.atan2(dy,WHEELBASE),-.24,.24)*edge,12,dt);
    const travel=distance(r,p);
    this.travel+=speed<0 ? -travel : travel;
    if (left>4) this.pedal+=travel*1.35*smooth(.4,1.6,speed);
    else this.pedal+=wrapPi(-this.pedal)*clamp(travel/Math.max(.01,left));
    this.progress=progress; this.segment=i; this.velocity=speed; this.offset=offset;
    r.x=p.x; r.z=p.z; r.y=p.y; r.yaw=facing;
    if (progress>=length && offset===0 && distance(r,b)<.001) {
      this.pedal=this.steer=this.roll=this.pitch=0;
      this.change('align',r);
    }
  }
}

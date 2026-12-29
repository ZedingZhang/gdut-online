// 一次出楼行程持续使用原住户。门、过道、餐盘、座位都由模拟驱动，场景只读取状态。
import { bodyGap, pushBody } from '../actors/avoid';
import { clamp, damp, dampAngle, hash2, lerp, smooth } from '../util/math';
import type { Rack } from '../world/parking';
import type { PlayerPose, Resident } from './dormLife';
import {
  approach, atDoor, EAST, isDining, lane, OUTSIDE, pocket, seatFor,
  type Passage, type Place, type ResidentRoutes, type Venue,
} from './residentRoutes';
import { hours, schedule, type Trip, type Visit } from './residentSchedule';
import { ResidentRide } from './residentRide';

type Point = {x: number; z: number};
type Phase = 'home' | 'queue' | 'through' | 'emerge' | 'pickup' | 'cycle' | 'road' | 'counter' | 'order' |
  'chair' | 'sit' | 'eat' | 'class' | 'stand' | 'returnTray' | 'drop' | 'exit';

const slideTime=.42, walkTime=1.56, crossing=slideTime*2+walkTime;
const mealLane=.34;
const distance = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.z-b.z);
const point = (x:number,z:number) => ({x,z});

export class Outing {
  ride?:ResidentRide;
  place: Place = EAST;
  phase: Phase = 'home';
  private day = -1;
  private pending: Trip[] = [];
  private visits: Visit[] = [];
  private gate!: Passage;
  private clock = 0;
  private wait = 0;
  private chair!: ReturnType<typeof seatFor>;
  private path: Point[] = [];
  private next = 0;
  private parkedAt?:Rack;
  private speed = 0;
  private target = {x:0,z:0};
  private candidate = {x:0,y:0,z:0};

  constructor(private routes: ResidentRoutes, readonly index: number) {}

  // 只在实际出门取车或停车离开时占用窄通道。吃饭、上课期间仍可用同一排的其他车位。
  get parking() {
    if (this.phase==='road' && this.next<2) return this.parkedAt;
    if (this.phase==='pickup' || (this.phase==='through' && this.place!==OUTSIDE) ||
        (this.phase==='emerge' && this.place===OUTSIDE)) return this.ride?.leg.from.rack;
    return this.ride?.parking;
  }

  get destination() { return this.visits[0]?.venue; }
  get lecture() { return !!this.visits[0]?.lecture; }
  get seated() {
    return this.phase==='eat' || this.phase==='class' ||
      (this.phase==='sit' && this.clock>.51) || (this.phase==='stand' && this.clock<.28);
  }
  get tray() {
    if (this.place===OUTSIDE || !isDining(this.place)) return false;
    return this.phase==='chair' || this.phase==='sit' || this.phase==='eat' ||
      this.phase==='stand' || this.phase==='returnTray' || this.phase==='drop' ||
      (this.phase==='order' && this.clock>this.wait-.7);
  }
  get counter() {
    if (this.phase==='order') return 1-smooth(this.wait-.7,this.wait-.09,this.clock);
    if (this.phase==='drop') return smooth(.23,1.4,this.clock);
    return 0;
  }
  get desk() {
    if (this.phase==='sit') return smooth(.47,1.04,this.clock);
    if (this.phase==='stand') return 1-smooth(.02,.55,this.clock);
    return this.phase==='eat' || this.phase==='class' ? 1 : 0;
  }
  get elapsed() { return this.clock; }

  /** 等在自己寝室时才读下一张出行单。楼下堵门或前一趟延迟，不截断进行中的行程。 */
  intent(now: number, r: Resident) {
    const day=Math.floor(now/24);
    if (day!==this.day) {
      this.cancelRide();
      this.day=day;
      this.pending=schedule(this.routes,day,this.index,r.floor,r.pace);
    }
    while (this.pending.length && this.pending[0].at<now-1) {
      this.cancelRide();
      this.pending.shift();
    }
    const trip=this.pending[0];
    if (trip?.byBike && now>=trip.at) {
      trip.byBike=false;
      this.ride=ResidentRide.book(this.routes,r,trip.visits);
      if (this.ride) trip.at+=this.ride.delay;
    }
    const left=(this.pending[0]?.at ?? Infinity)-now;
    if (left<=0) return 'leave';
    const hour=now-day*24;
    // 早班集中下楼时，留出窄梯给赶早课和早餐的同学。
    return this.ride || hour<7.6 || hour>22.7 || left<.52 ? 'wait' : 'visit';
  }

  cancelRide() {
    this.ride?.cancel();
    this.ride=undefined;
  }

  depart() {
    this.visits=this.pending.shift()!.visits;
    this.queue(EAST);
  }
  private start(phase: Phase, path: Point[] = []) {
    this.phase=phase;
    this.parkedAt=undefined;
    this.clock=this.next=0;
    this.path=path;
    if (!path.length) this.speed=0;
  }
  private queue(v: Venue) {
    this.gate=this.routes.gates.get(v)!;
    this.start('queue');
  }

  // 同一门亭内只有一人。第一道门完全合上之后再换坐标系，第二道门从全闭开始。
  private blocked(r: Resident, p: Point, all: Resident[], player?: PlayerPose) {
    for (let i=-1;i<all.length;i++) {
      const b=i<0?player:all[i];
      if (!b || b===r || (i>=0 && all[i].place!==r.place) || Math.abs(r.y-b.y)>1) continue;
      const gap=i<0?.51:.486;
      const bike=i<0 ? player?.bikeYaw : all[i].outing?.ride?.mounted ? all[i].yaw : undefined;
      if (Math.abs(p.x-b.x)>1.2 || Math.abs(p.z-b.z)>1.2) continue;
      if (bike!==undefined) {
        const d=bodyGap(p,0,false,b,bike,true);
        if (d<gap && d<bodyGap(r,0,false,b,bike,true)-1e-5) return true;
      } else {
        const d=distance(p,b);
        if (d<gap && d<distance(r,b)-1e-5) return true;
      }
    }
    return false;
  }

  private pass(r: Resident, dt: number, all: Resident[], player?: PlayerPose) {
    const g=this.gate, out=this.place===OUTSIDE, d=out?g.outer:g.inner;
    const arriving=this.phase==='through';
    const dir=this.phase==='emerge'?1:-1;
    const yaw=Math.atan2(dir*d.nx,dir*d.nz);
    if (this.phase==='queue') {
      r.yaw=dampAngle(r.yaw,Math.atan2(-d.nx,-d.nz),9,dt);
      if (g.user===undefined) {
        // 先让从门口横过的人走完窄道，再从另一侧开门。
        if (all.some(q=>{
          const a=q.outing;
          if (a?.gate!==g || a.next>=2) return false;
          return a.phase==='pickup' || (a.phase==='road' && !a.parkedAt && distance(q,g.outer)<2.12);
        })) return;
        const take=!out && this.ride?.leg.from.rack;
        if (take && all.some(q=>q!==r && q.outing?.parking===take)) return;
        // 楼梯错峰时前一位可能还在门垫上等候。另一侧有位置才放行。
        const landing=atDoor(out?g.inner:g.outer,approach,-lane);
        if (all.some(q=>q.place===(out?g.venue:OUTSIDE) && Math.abs(q.y-landing.y)<.8 && distance(q,landing)<.68)) return;
        g.user=r.id;
        this.start('through');
      }
      return;
    }
    const t=this.clock;
    // 出来后继续往前走，门在身后合上，不站在门垫上等门关。
    const close=arriving?crossing:crossing-slideTime;
    const opening=smooth(0,slideTime,t)*(1-smooth(close-slideTime,close,t));
    const u=clamp((t-slideTime)/walkTime);
    // 起步和收步各留一小段加减速，走进门洞时回到中线，出来后靠另一侧通行。
    const progress=u-Math.sin(2*Math.PI*u)*.064;
    const depth=lerp(-pocket,approach,arriving?1-progress:progress);
    const side=-dir*lane*smooth(-.46,.64,depth);
    const next=atDoor(d,depth,side);
    if (this.blocked(r,next,all,player)) {
      this.clock-=dt;
      return;
    }
    const heading=distance(r,next)>.001 ? Math.atan2(next.x-r.x,next.z-r.z) : yaw;
    r.yaw=dampAngle(r.yaw,heading,10,dt);
    if (out) g.outside=opening;
    else g.inside=opening;
    r.x=next.x; r.z=next.z;
    r.y=d.y+(out?.062*smooth(.48,.04,depth):0);
    if (t<close+(arriving?.12:0)) return;
    if (arriving) {
      const other=out?g.inner:g.outer;
      this.place=out?g.venue:OUTSIDE;
      const p=atDoor(other,-pocket);
      r.x=p.x; r.y=p.y+(out?0:.062); r.z=p.z;
      r.yaw=Math.atan2(other.nx,other.nz);
      this.start('emerge');
      return;
    }
    g.user=undefined;
    if (!out) this.enterBuilding(g);
    else if (this.ride) this.start('pickup',this.ride.footpath(g,true,player));
    else this.start('road',this.routes.path(g.venue,this.destination).points);
  }

  private enterBuilding(g: Passage) {
    if (g.venue===EAST) {
      this.visits=[];
      this.start('home');
      return;
    }
    const seat=this.chair=seatFor(g.venue,this.index);
    if (!isDining(g.venue)) {
      this.takeSeat(false);
      return;
    }
    // 桌间通道分两侧。去窗口和送餐盘走一侧，端着热饭回座位走另一侧。
    const x=seat.aisle, counter=x+(Math.floor(this.index/4)-1.5)*.97+(x>5?1.15:.23);
    this.start('counter',[point(x+mealLane,7.55),point(x+mealLane,-4.69),point(counter,-5.19),point(counter,-6.03)]);
  }

  private takeSeat(meal:boolean) {
    const {aisle,x,z}=this.chair;
    // 教室右侧通道同样分流，下课队伍靠课桌一侧，进教室的人贴墙。
    const line=meal ? aisle-mealLane : aisle+.4;
    const path=[point(line,z),point(x+(meal?-.84:.76),z)];
    if (meal) path.unshift(point(line,-4.78));
    this.start('chair',path);
  }
  private leaveTable() {
    const {aisle,z}=this.chair;
    const meal=isDining(this.gate.venue), line=meal ? aisle+mealLane : aisle-.4;
    const path=[point(line,z)];
    if (meal) {
      path.push(point(line,-4.68),point(10.55,-4.68),point(11.2,-4.52));
      this.start('returnTray',path);
    } else {
      const door=atDoor(this.gate.inner,approach,lane);
      path.push(point(line,door.z),door);
      this.start('exit',path);
    }
  }

  private settle(r: Resident,dt: number,all: Resident[],player?: PlayerPose) {
    const {x,z,yaw}=this.chair, meal=isDining(this.gate.venue);
    const sitting=this.phase==='sit', a=smooth(.04,1.02,this.clock);
    r.yaw=dampAngle(r.yaw,yaw,9,dt);
    const p=this.candidate;
    p.x=x+(meal?-.84:.76)*(sitting?1-a:a);
    p.z=z;
    if (this.blocked(r,p,all,player)) {
      this.clock-=dt;
      return;
    }
    r.x=p.x; r.z=p.z;
    if (this.clock<1.12) return;
    if (!sitting) this.leaveTable();
    else {
      this.start(meal?'eat':'class');
      this.wait=(.24+hash2(r.id,r.trip)*.154)/hours;
    }
  }

  private walk(r: Resident, dt: number, all: Resident[], player?: PlayerPose): boolean {
    const road=this.place===OUTSIDE;
    const goal=this.path[this.next], last=this.next===this.path.length-1;
    const remaining=distance(goal,r);
    const pickup=this.phase==='pickup';
    const tolerance=pickup ? (last ? .001 : .085) : last ? .021 : road ? .27 : .115;
    if (remaining<tolerance) {
      if (last) return true;
      this.next++;
      return this.walk(r,dt,all,player);
    }
    const doorway=this.phase==='road' || this.phase==='exit';
    if (road && doorway && this.next===this.path.length-2 && remaining<1.04) {
      // 车排出来的人和校道来的人在等候线汇合。给已经进入路口的人留出前进空间。
      for (const q of all) {
        const a=q.outing;
        if (q===r || q.place!==OUTSIDE || a?.phase!=='road' || a.destination!==this.destination ||
            a.next<a.path.length-2) continue;
        const d=distance(q,goal);
        if (d<1.04 && (a.next===a.path.length-1 || d<remaining || (d===remaining && q.id<r.id))) {
          this.speed=0;
          return false;
        }
      }
    }
    if (last && doorway) {
      const g=road?this.routes.gates.get(this.destination)!:this.gate;
      // 饭堂的出门路线会横过进门通道，在交叉口前等到门厅空出来。
      if (!road && isDining(g.venue) && g.user!==undefined && r.x>g.inner.x+1.3) {
        this.speed=0;
        return false;
      }
      // 门垫是单人通道。先到者通过后，下一位才越过等候线，排队者不能绕到门扇前。
      for (const q of all) {
        if (q===r || q.place!==this.place || !q.outing) continue;
        const b=q.outing, d=distance(q,goal);
        if (d>1.28) continue;
        if ((g.user===q.id && d<.96) || (b.gate===g && b.phase==='queue') ||
            (b.phase===this.phase && b.destination===this.destination && b.next===b.path.length-1 &&
            (d<remaining || (d===remaining && q.id<r.id)))) {
          this.speed=0;
          return false;
        }
      }
    }
    const target=this.target;
    target.x=goal.x; target.z=goal.z;
    if (road) {
      // 长边可能超过百米。错身后瞄准眼前的道路中线，避免贴着墙一直斜走到下个路口。
      // 合流前的两人要瞄准同一个等候点，否则各自追逐中线的垂足会互相截停。
      const merging=doorway && this.next>=this.path.length-2 && remaining<10;
      if (this.next && remaining>2.1 && !merging) {
        const prev=this.path[this.next-1], dx=goal.x-prev.x, dz=goal.z-prev.z;
        const length=Math.hypot(dx,dz);
        if (length>2.1) {
          const progress=((r.x-prev.x)*dx+(r.z-prev.z)*dz)/length;
          const t=clamp((progress+1.85)/length);
          target.x=prev.x+t*dx;
          target.z=prev.z+t*dz;
        }
      }
      this.routes.rows.avoid(r,false,target);
    }
    const len=distance(target,r)||1;
    const ux=(target.x-r.x)/len, uz=(target.z-r.z)/len;
    let speed=r.pace*(road?1:.89), side=0;
    let nearbyBike=false;
    if (last) speed=Math.min(speed,Math.sqrt(5*remaining));
    // 同向留出跟随距离，迎面时各向右侧绕开。另一扇门背后、另一层的人不参与。
    for (let i=-1;i<all.length;i++) {
      const other=i<0?undefined:all[i], b=other ?? player;
      if (!b || b===r || (other && other.place!==this.place) || Math.abs(b.y-r.y)>1) continue;
      let dx=b.x-r.x, dz=b.z-r.z;
      if (Math.abs(dx)>2.52 || Math.abs(dz)>2.52) continue;
      const bike=other ? other.outing?.ride?.mounted ? other.yaw : undefined : player?.bikeYaw;
      if (bike!==undefined) {
        if (road && this.phase==='road' && !this.parkedAt && this.next<this.path.length-2 &&
            remaining<1.72 && distance(goal,b)<1.36) {
          // 路口的中间点被车占着时沿下一条边绕过，不和车头争同一点。
          this.next++;
          return false;
        }
        nearbyBike=true;
        // 以最近的轮轴为避让点，行人走到车头前时也能提前侧身。
        const sx=Math.sin(bike), sz=Math.cos(bike), t=clamp(-sx*dx-sz*dz,-.65,.65);
        dx+=sx*t; dz+=sz*t;
      }
      if (last && remaining<.28 && distance(b,goal)>.532) continue;
      const queue=doorway && this.next>=this.path.length-2 &&
        other?.outing?.phase===this.phase && other.outing.destination===this.destination;
      if (queue && (last || remaining<distance(b,goal))) continue;
      const ahead=dx*ux+dz*uz, across=dz*ux-dx*uz;
      if (ahead<0 || ahead>1.86 || Math.abs(across)>.72) continue;
      if (!last && remaining<(other?.57:1) && distance(b,goal)<.55 && !queue) {
        this.next++;
        return false;
      }
      const follow=queue || (bike===undefined && other && other.speed>.22 && Math.cos(other.yaw-r.yaw)>.76);
      if (!follow && (!last || distance(b,goal)>.5)) {
        const sign=across<-.093?1:-1;
        side+=sign*smooth(1.86,.56,ahead)*smooth(.72,.18,Math.abs(across));
      }
      if (Math.abs(across)<.55) {
        const gap=ahead-Math.sqrt(.55**2-across**2);
        speed=Math.min(speed,Math.max(0,gap*(follow?2.6:4.8)));
      }
    }
    this.speed=damp(this.speed,speed,8,dt);
    const step=Math.min(remaining,this.speed*dt), shift=clamp(side,-1,1)*dt;
    const p=this.candidate;
    p.x=r.x+ux*step-uz*shift;
    p.z=r.z+uz*step+ux*shift;
    p.y=r.y;
    if (road) {
      if (nearbyBike) {
        for (const q of all) if (q.place===OUTSIDE && q.outing?.ride?.mounted &&
            Math.abs(q.y-r.y)<1 && distance(q,p)<1.2) pushBody(p,undefined,q,q.yaw,.5);
      }
      this.routes.rows.avoid(p,false);
      const c=this.routes.campus;
      c.collider.resolve(p,r.y,.26);
      // 路网的零标高不包含桥下下凹的校道。始终采脚下地面，不能直接插值到桥面。
      p.y=c.heightAt(p.x,p.z,r.y+.12);
    }
    if (Math.hypot(p.x-r.x,p.z-r.z)>2.23*dt+.001 || Math.abs(p.y-r.y)>.21) return false;
    if (this.blocked(r,p,all,player)) return false;
    r.x=p.x; r.z=p.z; r.y=p.y;
    r.yaw=dampAngle(r.yaw, Math.atan2(ux-uz*side*.57,uz+ux*side*.57),9,dt);
    return false;
  }

  step(r: Resident, dt: number, now: number, all: Resident[], player?: PlayerPose) {
    this.clock+=dt;
    switch(this.phase) {
      case 'queue': case 'through': case 'emerge':
        this.pass(r,dt,all,player);
        break;
      case 'pickup':
        if (this.walk(r,dt,all,player)) {
          this.ride!.begin(r);
          this.start('cycle');
        }
        break;
      case 'cycle': {
        const ride=this.ride!;
        if (ride.step(r,dt,all,player)) {
          this.start('road',ride.footpath(this.routes.gates.get(this.destination)!,false));
          this.parkedAt=ride.leg.to.rack;
          ride.parked();
          if (this.destination===EAST) this.ride=undefined;
        }
        break;
      }
      case 'road':
        if (this.walk(r,dt,all,player)) this.queue(this.destination);
        break;
      case 'counter':
        if (this.walk(r,dt,all,player)) {
          this.start('order');
          this.wait=3.6+hash2(r.id,r.trip)*3;
        }
        break;
      case 'order':
        r.yaw=dampAngle(r.yaw,Math.PI,7,dt);
        if (this.clock>this.wait) this.takeSeat(true);
        break;
      case 'chair':
        if (this.walk(r,dt,all,player)) this.start('sit');
        break;
      case 'sit': case 'stand':
        this.settle(r,dt,all,player);
        break;
      case 'eat':
        if (this.clock>=this.wait) this.start('stand');
        break;
      case 'class':
        if (now>=this.visits[0].until! && this.clock>4) this.start('stand');
        break;
      case 'returnTray':
        if (this.walk(r,dt,all,player)) this.start('drop');
        break;
      case 'drop':
        r.yaw=dampAngle(r.yaw,Math.PI/2,7,dt);
        if (this.clock>1.68) this.start('exit',[point(11.1,7.48),point(5.66,7.57),atDoor(this.gate.inner,approach,lane)]);
        break;
      case 'exit':
        if (this.walk(r,dt,all,player)) {
          this.visits.shift();
          this.queue(this.gate.venue);
        }
        break;
    }
  }
}

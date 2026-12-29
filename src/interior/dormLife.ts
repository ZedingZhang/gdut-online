// 每个住户从自己的床位出发，开门、出行、停留再沿可行走的路线回房。
// 位置、门角和行程不依赖相机或楼层的绘制状态。
import { pushBody } from '../actors/avoid';
import { clamp, damp, dampAngle, hash2, lerp, smooth, wrapPi } from '../util/math';
import {
  type DormPosition, type EastDorm, END, floorY, LEAF, LEFT, LOBBY, NEIGHBOURS,
  RAIL, ROOF, roomFloor, roomX, STAIRS, TURN, WALL,
} from './eastDorm';
import { Outing } from './outing';
import { approach, EAST, lane as exitLane, type Place, type ResidentRoutes } from './residentRoutes';
import { hours } from './residentSchedule';

export type PlayerPose = DormPosition & { bikeYaw?: number };
type Point = { x: number; z: number };
type Stop = Point & { floor: number; yaw: number; phone: boolean; exit?: boolean };
const { start } = STAIRS;
const onLanding = (x: number) => x > start-.29 && x < LEFT+.51;
const onHalf = (x: number) => x < TURN+.29;
const leftLane = 3.63, rightLane = 4.23;
const lane = .318, radius = .26;
const viewpoints = [-9.15, -.98, -4.53, 4.9, -6.27, 6.24];
const lobbyStops = [-1.76, -1.08, -.4, .28];
const stairOuter = (STAIRS.mid + RAIL) / 2, stairInner = (STAIRS.mid + STAIRS.inner) / 2;

// 分散在不同的目的地，避免大家在值班窗前原地排队。
function destination(id: number, trip: number): Stop {
  const index = NEIGHBOURS.indexOf(id);
  const goLobby = roomFloor(id) <= 5 && (index + trip) % 3 === 1 && roomFloor(id) !== 1;
  if (goLobby) {
    const desk = (index + trip) % 2 === 0;
    return { floor: 1, x: LOBBY.x + (desk ? 2.51 : -2.94), z: lobbyStops[index % lobbyStops.length],
      yaw: (desk ? 1 : -1) * Math.PI / 2, phone: false };
  }
  const n = roomFloor(id);
  const dir = n === 1 || (n < ROOF && (index + trip) % 2 === 0) ? 1 : -1;
  const floor = clamp(n + dir * (1 + Number((index + 2*trip) % 5 === 2)), 1, ROOF);
  const x = viewpoints[(index + 2 * trip) % viewpoints.length];
  return { floor, x, z: RAIL - .322, yaw: 0, phone: (index + trip) % 3 !== 0 };
}

// 上下楼分道。半层上行走内圈，整层下行走外圈，换向只能在平台上完成。
function route(id: number, stop: Stop, back: boolean) {
  const path: Point[] = [];
  const add = (x: number, z: number) => path.push({x,z});
  const from = back ? stop.floor : roomFloor(id), to = back ? roomFloor(id) : stop.floor;
  const door = roomX(id) + .074, lobby = stop.z < WALL;
  const aisle = stop.exit ? LOBBY.x + (back ? -1.06 : .98) : LOBBY.x + (stop.x > LOBBY.x ? 1.27 : -1.39) + (back ? -.49 : .49);
  if (!back) {
    add(door, WALL + .36);
    add(door, leftLane);
  } else if (lobby) {
    add(aisle,stop.z);
    add(aisle,leftLane);
  } else add(stop.x,leftLane);

  const up = from < to, step = up ? 1 : -1;
  const enter = (up ? stairOuter : stairInner) - lane;
  const leave = (up ? stairInner : stairOuter) + lane;
  const full = start + (up ? .59 : 1.31), half = TURN - (up ? .59 : 1.28);
  if (from!==to) {
    add(LEFT+.56,leftLane);
    if (!up) add(full,leftLane);
    add(full,enter);
    for (let n = from; n !== to; n += step) {
      add(half,enter);
      add(half,leave);
      add(full,leave);
      if (n + step !== to) add(full,enter);
    }
    if (up) add(full,rightLane);
    add(LEFT+.39,rightLane);
  }
  if (back) {
    add(door,rightLane);
    add(door,LEAF.z+.478);
  } else if (lobby) {
    add(aisle,rightLane);
    add(aisle,stop.z);
    add(stop.x,stop.z);
  } else {
    add(stop.x,rightLane);
    add(stop.x,stop.z);
  }

  // 削去折线的尖角，转身时仍踩在平台，不切过中间扶栏。
  const rounded: Point[] = [];
  for (let i=0;i<path.length;i++) {
    const a=path[i-1], b=path[i], c=path[i+1];
    if (a && c) {
      const u = Math.min(.33, .27/Math.hypot(a.x-b.x,a.z-b.z));
      const v = Math.min(.33, .27/Math.hypot(c.x-b.x,c.z-b.z));
      rounded.push({ x: lerp(b.x,a.x,u), z: lerp(b.z,a.z,u) },
        { x: lerp(b.x,c.x,v), z: lerp(b.z,c.z,v) });
    } else rounded.push(b);
  }
  return rounded;
}

// 住户的行进线要绕过停在转角的主角。在平台横向换道前，先选一条
// 能走到平台另一侧的直线。限在同一跑和平台内，不会因错身漏走楼梯。
function passAt(value: number, obstacle: number, low: number, high: number) {
  if (Math.abs(value-obstacle)>.63) return value;
  const positive = obstacle-low < .58 || (high-obstacle >= .58 && value > obstacle);
  return clamp(obstacle+(positive?.65:-.65),low,high);
}
function aroundPlayer(target: Point, goal: Point, player: DormPosition, x: number) {
  const half = goal.x < TURN, full = goal.x > start && goal.x < LEFT;
  if ((!half && !full) || Math.abs(goal.x-player.x) > 1.48) return goal;
  const a = half ? END : start, b = half ? TURN : LEFT;
  target.x = passAt(goal.x,player.x,a+.306,b-.306);
  target.z = goal.z;
  // 直行的梯段保持上下行分道，接近平台才向侧面让开。
  if (Math.abs(goal.z-STAIRS.mid)>.39 && (half ? x<TURN+.23 : x>start-.23)) {
    const low=goal.z<STAIRS.mid?STAIRS.inner:STAIRS.mid;
    target.z=passAt(goal.z,player.z,low+.268,low+RAIL-STAIRS.mid-.268);
  }
  return target;
}

type Activity = 'home' | 'approach' | 'pull' | 'out' | 'stay' | 'back' | 'push' | 'enter' | 'away';

export class Resident implements DormPosition {
  readonly outing?: Outing;
  get place(): Place { return this.outing?.place ?? EAST; }
  readonly floor: number;
  readonly pace: number;
  readonly look: number;
  x: number;
  y: number;
  z = .46;
  yaw = 0;
  yawRate = 0;
  speed = 0;
  activity: Activity = 'home';
  leaf = 0;
  reach = 0;
  trip = 0;
  stop: Stop;
  private clock = 0;
  private wait: number;
  private points: Point[] = [];
  private next = 0;
  private velocity = 0;
  private pullFrom = 0;
  private blockedExit = false;
  private readonly detour = { x: 0, z: 0 };
  private readonly candidate = { x: 0, z: 0 };

  constructor(readonly id: number, index: number, routes?: ResidentRoutes) {
    if (routes) this.outing=new Outing(routes,index);
    this.look = (index * 7 + 4) % 22;
    this.pace = 1.31 + .34 * hash2(id,3);
    this.floor = roomFloor(id);
    this.x = roomX(id) + .074;
    this.y = floorY(this.floor);
    this.stop = destination(id,0);
    this.wait = (index * 17 % 47) + 1;
  }
  get angle() { return this.leaf * Math.PI / 2; }
  get phone() { return this.activity === 'stay' && this.stop.phone && this.clock > .48; }
  get behindDoor() { return this.activity!=='away' && this.leaf === 0 && this.z < LEAF.z && this.activity !== 'stay' && this.activity !== 'back' && this.activity !== 'out'; }

  /** 到达转角前先看向下一段路，伸手时转向锁舌，停在公告栏前会左右扫视。 */
  get lookYaw() {
    if (this.activity==='away') return this.speed<.09 ? .085*Math.sin(this.clock+this.id) : 0;
    if (this.reach) return (this.activity==='pull' ? .32 : -.32) * this.reach;
    if (this.activity==='stay') return .19*Math.sin(this.clock*.83+this.id);
    const a=this.points[this.next], b=this.points[this.next+1];
    if (!b) return 0;
    const lead=smooth(1.21,.29,Math.hypot(a.x-this.x,a.z-this.z));
    return lead*clamp(wrapPi(Math.atan2(b.x-a.x,b.z-a.z)-this.yaw),-.42,.42);
  }

  private start(activity: Activity, points: Point[] = []) {
    this.activity = activity;
    this.clock = this.next = 0;
    this.points = points;
  }

  private taken(stop: Stop, all: Resident[]) {
    return all.some(r=>r!==this && r.activity!=='home' && stop.floor===r.stop.floor &&
      Math.hypot(stop.x-r.stop.x,stop.z-r.stop.z)<.86);
  }

  // 玩家先到了公告栏或天井边，就改选同一侧的空位。只调整末段路线，不挪动住户。
  private freeSpot(all: Resident[], player: DormPosition) {
    const s=this.stop;
    if (Math.abs(player.y-floorY(s.floor))>.91 || Math.abs(this.y-player.y)>.91 ||
        Math.hypot(s.x-player.x,s.z-player.z)>.615 || Math.hypot(s.x-this.x,s.z-this.z)>5) return;
    const lobby=s.z<WALL;
    let nearest: Stop | undefined, best=Infinity;
    for (const a of lobby ? lobbyStops : viewpoints) {
      const p = lobby ? {...s,z:a} : {...s,x:a};
      const d = Math.hypot(p.x-this.x,p.z-this.z);
      if (d>=best || Math.hypot(p.x-player.x,p.z-player.z)<.64 || this.taken(p,all)) continue;
      best=d;
      nearest=p;
    }
    if (!nearest) return;
    this.stop=nearest;
    this.points=route(this.id,nearest,false);
    this.next=Math.min(this.next,this.points.length-3);
  }

  /** 窄梯错峰。行程重叠且方向相反的住户，先在房里或休息点等一等，
   * 同向可以跟行。经过的楼层立即让出，不把队伍堆在转角或门口。 */
  private canLeave(all: Resident[], floor: number) {
    // 门垫长期被占用时，新出发的人留在寝室等候，避免队尾一直排到外廊。
    if (this.activity==='home' && this.stop.exit) {
      let line=0;
      for (const r of all) {
        if (r.stop.exit && r.activity==='out' && r.y===floorY(1) && r.z<WALL && ++line>=3) return false;
      }
    }
    const target = floorY(floor), up = target > this.y;
    if (Math.abs(target-this.y)<.01) return true;
    for (const r of all) {
      if (r===this || r.activity==='away') continue;
      const home = r.activity==='home', stay = r.activity==='stay';
      if ((home || stay) && r.clock-r.wait<=this.clock-this.wait) continue;
      const to = floorY(stay || r.activity==='back' ? r.floor : r.stop.floor);
      if (r.activity==='enter' || r.activity==='push' || Math.abs(to-r.y)<.01 || (to>r.y)===up) continue;
      if (up ? target>to && this.y<r.y : target<to && this.y>r.y) return false;
    }
    return true;
  }

  /** 仅在通道内横向避让。门洞内保持直行，门口有人时先等对方让开。 */
  private walk(dt: number, world: EastDorm, all: Resident[], player?: DormPosition): boolean {
    const point = this.points[this.next], last = this.next === this.points.length - 1;
    if (this.stop.exit && this.activity==='out' && this.z<WALL && this.y===floorY(1) && this.x>LOBBY.x) {
      // 进入门厅后单列跟行。前面有人刷卡或玩家挡着门时，保持间距，不能挤到门内。
      const waiting=player && Math.abs(player.y-this.y)<.91 &&
        Math.hypot(player.x-this.stop.x,player.z-this.stop.z)<.65 && this.z-this.stop.z<1.05;
      if (waiting || all.some(q=>q!==this && q.place===EAST && q.stop.exit &&
          (q.activity==='out' || q.outing?.phase==='queue' || q.outing?.phase==='through') &&
          Math.abs(q.y-this.y)<.91 && q.z<=this.z && this.z-q.z<.8 &&
          (q.z<this.z || q.id<this.id) && Math.abs(q.x-this.x)<1.4)) {
        this.velocity=0;
        return false;
      }
    }
    let goal = player && Math.abs(this.y-player.y)<1.85
      ? aroundPlayer(this.detour,point,player,this.x) : point;
    // 回来时有人站在锁前，贴门边等候，给外廊留出通道。
    const waiting = last && this.activity==='back' && player && Math.abs(player.y-this.y)<.91 &&
      Math.hypot(point.x-player.x,point.z-player.z)<.656;
    if (waiting) {
      goal = this.detour;
      // 绕开天井边的休息点，让停靠的人能回到靠墙一侧。
      goal.x = point.x - (viewpoints.some(x=>Math.abs(point.x-.92-x)<.64) ? 1.68 : .92);
      goal.z = WALL + .426;
      if (Math.hypot(goal.x-this.x,goal.z-this.z)<.09) {
        this.yaw = dampAngle(this.yaw,1.82,7,dt);
        this.velocity = 0;
        return false;
      }
    }
    const dx = goal.x - this.x, dz = goal.z - this.z;
    const length = Math.hypot(dx,dz);
    // 并排行走被挤过外廊的引导点时，继续向前，不折返去抢同一个点。
    const passed = !last && length<.54 && !this.leaf && this.x>LEFT && goal.z>WALL &&
      goal.x>LEFT && (this.points[this.next+1].x-goal.x)*dx<0 && Math.abs(dx)>.087;
    if (passed || length < (last ? .025 : .078)) {
      this.next++;
      // 不在每个引导点空等一帧，尤其是连续折返时要保持步频。
      return last || this.walk(dt,world,all,player);
    }
    // 主角站在折返点时，允许跳过被占住的转角引导点。必须先踏上平台，
    // 也不能在还没绕过中间栏杆时提前进到下一跑。
    if (!last && length < .84 && player && Math.abs(this.y-player.y) < .88 &&
        Math.hypot(goal.x-player.x,goal.z-player.z) < .72) {
      const next = this.points[this.next+1];
      const landing = (this.x < TURN-.25 && goal.x < TURN) ||
        (this.x > start+.25 && goal.x > start);
      const aligned = (next.x > start && this.x > start) || (next.x < TURN && this.x < TURN) ||
        ((next.z > STAIRS.mid) === (this.z > STAIRS.mid) && Math.abs(this.z-STAIRS.mid) > .35);
      if (landing && aligned && (this.x < LEFT || (this.z > WALL-.09 && !this.leaf))) {
        this.next++;
        return false;
      }
    }
    const ux = dx / length, uz = dz / length;
    const stairs = world.flightAt(this.x, this.z, this.y);
    const entering = (this.x > start && goal.x < TURN) || (this.x < TURN && goal.x > start);
    const gate = Math.abs(this.x-roomX(this.id)) < .6 && this.z < WALL+.52 && this.leaf === 1;
    const flight = this.x > TURN && this.x < start;
    let pace = this.pace * (stairs ? .665 : 1), aside = 0, queued = false;
    if (last) pace = Math.min(pace, Math.sqrt(5 * length));
    // 留出跟随间隔，靠右错身。用脚下高度排除另一层同一平面坐标的住户。
    for (let i = -1; i < all.length; i++) {
      const b = i < 0 ? player : all[i];
      if (!b || b === this || (i>=0 && all[i].place!==EAST) || Math.abs(this.y-b.y) > .91) continue;
      // 整层平台上有六种交叉方向。先到的人走完再放行，等候者停在平台外沿。
      if (i>=0 && onHalf(b.x) && !onHalf(this.x) && ux < 0) {
        pace = Math.min(pace, Math.max(0,this.x-TURN-.613)*3);
        queued = true;
      }
      if (i>=0 && onLanding(b.x)) {
        if (this.x <= start-.29 && ux > 0) {
          pace = Math.min(pace, Math.max(0,start-.613-this.x)*3);
          queued = true;
        }
        if (this.x >= LEFT+.51 && ux < 0) {
          pace = Math.min(pace, Math.max(0,this.x-LEFT-1.06)*3);
          queued = true;
        }
      }
      const x = b.x-this.x, z = b.z-this.z, along = x*ux+z*uz, side = z*ux-x*uz;
      // 同一跑同向行走时只排单列，即使为了给玩家让路而偏离了原先的行进线。
      if (i>=0 && flight && b.x > TURN && b.x < start && x*ux > 0 &&
          (b.z < STAIRS.mid) === (this.z < STAIRS.mid) &&
          ((all[i].points[all[i].next]?.x ?? b.x)-b.x)*ux > 0) {
        pace = Math.min(pace,Math.max(0,Math.abs(x)-.913)*3);
      }
      if (along < 0 || along > 1.61 || Math.abs(side) > .68) continue;
      const other = i < 0 ? undefined : all[i];
      if (other && this.x > LEFT && other.x > LEFT && this.z > WALL && other.z > WALL) {
        // 到了门把手跟前的人先完成开门，其余人在门框外等候。
        const door = roomX(other.id);
        if (other.activity==='back' && other.next===other.points.length-1 &&
            Math.abs(other.x-door)<.56 && Math.abs(ux)>.8 && (door-this.x)*ux>.56 &&
            (!player || Math.hypot(door-player.x,other.y-player.y,LEAF.z+.478-player.z)>.59)) {
          pace = Math.min(pace,Math.max(0,Math.abs(door-this.x)-.79)*4);
        }
        // 转入房门或停靠栏杆前，先让横穿路线上的人通过。
        const here = this.points.at(-1)!;
        const crossing = (this.activity==='back' || this.activity==='out') && here.z > WALL;
        if (crossing && !last && ux>.8 && here.x-this.x>.4 &&
            Math.abs(other.x-here.x)<.73 && other.z<rightLane-.25) {
          pace = Math.min(pace,Math.max(0,here.x-this.x-.87)*3.5);
        }
      }
      const follow = other && other.speed > .21 && Math.cos(other.yaw-this.yaw) > .68;
      if (!gate && i < 0 && (!last || length > .36) &&
          !(last && this.activity==='back' && Math.hypot(b.x-goal.x,b.z-goal.z)<.48)) {
        let sign = side > .03 ? -1 : 1;
        if (Math.abs(ux) > .8) {
          const inner = (entering ? goal.z : this.z) < STAIRS.mid;
          const low = stairs || entering ? (inner ? STAIRS.inner : STAIRS.mid) : WALL;
          const high = (stairs || entering) && inner ? STAIRS.mid : RAIL;
          if (!stairs && !entering && this.x>LEFT+1.36 && this.z>WALL && b.z>WALL)
            sign = b.z < (WALL+RAIL)/2 ? Math.sign(ux) : -Math.sign(ux);
          else if (b.z - low < .801) sign = Math.sign(ux);
          else if (high - b.z < .801) sign = -Math.sign(ux);
        }
        aside += sign * smooth(1.61,.54,along) * smooth(.68,.17,Math.abs(side));
      }
      const gap = i < 0 ? .53 : .51;
      if (Math.abs(side) < gap) {
        const d = along - Math.sqrt(gap*gap-side*side);
        pace = Math.min(pace,Math.max(other && !follow ? .59 : 0,d * (follow ? 2.6 : 4.7)));
      }
    }
    // 在梯口外等候时把另一道留给迎面的人，不能为了绕开远处的玩家堵住出口。
    if (queued && player && Math.hypot(player.x-this.x,player.z-this.z)>.7) aside=0;
    this.velocity = damp(this.velocity,pace,9,dt);
    const travel = Math.min(length,this.velocity*dt), side = clamp(aside,-1,1)*dt;
    const p = this.candidate;
    p.x = this.x + ux*travel - uz*side;
    p.z = this.z + uz*travel + ux*side;
    if (!aside && (entering || (flight && this.velocity < .64))) {
      // 侧让后先回到自己的行进线，保证另一侧有足够的下行净宽。
      p.z += clamp(dz,-dt*.72,dt*.72);
    }
    if (queued && this.x > LEFT && this.x < LEFT+1.36) {
      // 外廊等候者退到近门一侧，给从楼梯出来的住户留出转角宽度。
      p.x = Math.max(p.x,this.x+clamp(LEFT+1.06-this.x,-dt,dt*.62));
      p.z = this.z+clamp(leftLane-this.z,-dt*.75,dt*.75);
    }
    if (player && Math.abs(this.y-player.y) < .91) {
      const dx=p.x-player.x, dz=p.z-player.z, dist=Math.hypot(dx,dz);
      if (dist<.528 && dist>.001) {
        const k=.528/dist-1;
        p.x+=dx*k; p.z+=dz*k;
      }
    }
    for (const other of all) {
      if (other===this || other.place!==EAST || Math.abs(other.y-this.y)>.91) continue;
      if ((onLanding(other.x) && !onLanding(this.x) && onLanding(p.x)) ||
          (onHalf(other.x) && !onHalf(this.x) && onHalf(p.x))) p.x = this.x;
      const x=p.x-other.x,z=p.z-other.z,d2=x*x+z*z;
      if (d2<.495**2 && d2>1e-8) {
        const k=.495/Math.sqrt(d2)-1;
        p.x+=x*k; p.z+=z*k;
      }
    }
    // 平台绕人时也要对准正确的梯段入口，不能被挤到另一跑。
    if (entering) {
      const side = Math.sign(goal.z-STAIRS.mid);
      const occupied = player && Math.abs(this.y-player.y)<.91 && Math.abs(player.x-this.x)<1.64 &&
        Math.abs(player.z-goal.z)<1.09;
      if (occupied && (this.z-STAIRS.mid)*side>.237 && (p.z-STAIRS.mid)*side < radius) {
        p.z=STAIRS.mid+side*Math.min(radius,Math.abs(this.z-STAIRS.mid)+.7*dt);
      } else if ((p.z-STAIRS.mid)*side < .256 || (!occupied && Math.abs(p.z-goal.z) > .104)) {
        if (goal.x < TURN) p.x = Math.max(p.x, Math.min(this.x,start+.32));
        else p.x = Math.min(p.x, Math.max(this.x,TURN-.32));
      }
    }
    world.resolveResident(p,this.y,radius,this.id,this.leaf===1);
    if (Math.hypot(p.x-this.x,p.z-this.z) > 2.2*dt+.002) return false;
    if (player && Math.abs(this.y-player.y)<.91) {
      const d = Math.hypot(player.x-p.x, player.z-p.z);
      if (d < .502 && d < Math.hypot(player.x-this.x,player.z-this.z)) return false;
    }
    const y = world.heightAt(p.x,p.z,this.y);
    if (Math.abs(y-this.y) > .09) return false;
    this.x = p.x; this.z = p.z; this.y = y;
    this.yaw = dampAngle(this.yaw, Math.atan2(ux,uz), 10, dt);
    return false;
  }

  step(dt: number, now: number, world: EastDorm, all: Resident[], player?: PlayerPose) {
    const x=this.x, z=this.z, yaw=this.yaw, door=roomX(this.id)+.074, place=this.place;
    this.clock+=dt;
    this.reach=0;
    switch (this.activity) {
      case 'home': {
        // 同一位玩家仍站在门洞前时，先留在屋里，避免反复开门。
        if (this.blockedExit && player && Math.abs(player.y-this.y)<.91 &&
            Math.abs(player.x-door)<.56 && Math.abs(player.z-LEAF.z)<1.13) {
          this.clock = 0;
          break;
        }
        this.blockedExit = false;
        const plan=this.outing?.intent(now,this);
        if (plan==='wait') this.clock=0;
        if (plan==='leave') {
          // 到点出门优先于还没开始的楼内闲逛，不继承上一趟的休息倒计时。
          this.wait=0;
          // 一楼的 113 直接穿过门厅，其余人走原来的折返梯。
          this.stop={floor:1,x:LOBBY.x+exitLane,z:LOBBY.door+approach,yaw:Math.PI,phone:false,exit:true};
          if (this.canLeave(all,1)) this.start('approach',[{x:door,z:LEAF.z-.481}]);
        } else if (this.clock >= this.wait) {
          if (this.stop.exit) this.stop=destination(this.id,this.trip);
          // 公告栏、值班窗或天井边有人要去时，改选另一个空位，避免两人占同一点。
          for (let i=1;i<=all.length;i++) {
            if (!this.taken(this.stop,all)) break;
            this.stop = destination(this.id,this.trip+i);
          }
          if (this.canLeave(all,this.stop.floor)) this.start('approach',[{x:door,z:LEAF.z-.481}]);
        }
        break;
      }
      case 'approach':
        if (this.walk(dt,world,all,player)) {
          this.pullFrom = this.z;
          this.start('pull');
        }
        break;
      case 'pull': {
        const t = clamp(this.clock/1.42);
        this.yaw = dampAngle(yaw,0,12,dt);
        // 门向内开。先抓内把手，再后退半步让开门扇的扫掠范围。
        this.leaf = smooth(.31,1,t);
        this.z = this.pullFrom - .824*Math.sin(this.angle);
        this.reach = smooth(0,.21,t)*(1-smooth(.46,.78,t));
        if (t === 1) this.start('out',route(this.id,this.stop,false));
        break;
      }
      case 'out':
        // 长时间堵门就退回寝室，释放原本要走的楼梯，不能让整栋楼等在原地。
        if (this.leaf===1 && this.clock>6 && Math.abs(this.x-door)<.23) {
          this.blockedExit = true;
          this.start('enter',[{x:door,z:.46}]);
          break;
        }
        if (this.leaf && (this.z > LEAF.z+.59 || Math.abs(this.x-door) > .82)) {
          this.leaf = Math.max(0,this.leaf - dt*1.43);
        }
        if (player && !this.stop.exit) this.freeSpot(all,player);
        if (this.walk(dt,world,all,player)) {
          if (this.stop.exit) {
            this.outing!.depart();
            this.start('away');
          } else {
            this.start('stay');
            this.wait = 5 + hash2(this.id,this.trip+31)*11;
          }
        }
        break;
      case 'away':
        this.outing!.step(this,dt,now,all,player);
        if (this.outing!.phase==='home') {
          this.stop={...this.stop,x:LOBBY.x-exitLane,yaw:0};
          this.start('stay');
          this.wait=.12;
        }
        break;
      case 'stay':
        this.yaw = dampAngle(yaw,this.stop.yaw,6,dt);
        if (this.clock >= this.wait && this.canLeave(all,this.floor)) this.start('back',route(this.id,this.stop,true));
        break;
      case 'back':
        if (this.walk(dt,world,all,player)) this.start('push');
        break;
      case 'push': {
        const t=clamp(this.clock/.94);
        this.yaw = dampAngle(yaw,Math.PI,13,dt);
        this.reach = smooth(.02,.255,t)*(1-smooth(.47,.84,t));
        this.leaf = smooth(.31,1,t);
        if (t === 1) this.start('enter',[{x:door,z:.46}]);
        break;
      }
      case 'enter':
        if (this.blockedExit && this.clock<.44) {
          this.yaw = dampAngle(yaw,Math.PI,10,dt);
          break;
        }
        if (this.z < LEAF.z-1.36) this.leaf = Math.max(0,this.leaf - dt*1.32);
        if (this.walk(dt,world,all,player)) {
          this.start('home');
          if (!this.blockedExit) this.trip++;
          this.stop = destination(this.id,this.trip);
          const hour=now%24;
          this.wait = this.blockedExit ? 3 : (hour>=23 || hour<6 ? 83 : this.outing ? 58 : 12) + 27*hash2(this.id,this.trip+8);
        }
        break;
    }
    // 两个坐标系之间没有可用于步态和转身的位移。
    if (place!==this.place) {
      this.speed=this.yawRate=0;
      return;
    }
    this.speed = Math.hypot(this.x-x,this.z-z)/dt;
    this.yawRate = wrapPi(this.yaw-yaw)/dt;
    if (!this.points.length) this.velocity = 0;
  }
}

/** 一局游戏共用同一批住户。初次入楼前按真实路线错峰出发，以后进出楼栋沿用当时的状态。 */
export class DormLife {
  readonly people: Resident[];
  private now: number;
  constructor(private readonly world: EastDorm, hour: number, readonly routes?: ResidentRoutes, day=0) {
    this.people=NEIGHBOURS.map((id,i)=>new Resident(id,i,routes));
    const elapsed=routes ? Math.max(0,hour-6)/hours : 75;
    this.now=day*24+hour-elapsed*hours;
    this.update(elapsed,hour);
  }
  update(dt: number, hour: number, player?: PlayerPose, place: Place=EAST) {
    const steps=Math.ceil(dt*(this.routes && dt>.5 ? 18 : 30));
    const step=dt/steps;
    for(let i=0;i<steps;i++) {
      this.now+=step*hours;
      for(const r of this.people) {
        r.step(step,this.routes?this.now:hour,this.world,this.people,r.place===place ? player : undefined);
      }
    }
  }
  dispose() {
    for (const r of this.people) r.outing?.cancelRide();
  }
  collide(p: Point, y: number, r: number, place: Place=EAST, bikeYaw?: number) {
    for (const person of this.people) {
      if (person.place!==place || Math.abs(y-person.y) > 1.04 || person.behindDoor) continue;
      if (Math.abs(p.x-person.x)>2 || Math.abs(p.z-person.z)>2) continue;
      const yaw=person.outing?.ride?.mounted ? person.yaw : undefined;
      pushBody(p,bikeYaw,person,yaw,bikeYaw===undefined ? r+radius-.035 : .51);
    }
  }
}

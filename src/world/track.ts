// 中心场的跑道、分道线和校运会共用尺寸与起点。单位米，游戏里按第二道中心线计距。
import type { Mesher } from './geo';
import { clamp, lerp } from '../util/math';

export const track = {
  cx: -267.46, cz: -252.7, radius: 35, stride: 1.22, lanes: 8, steps: 64,
  get runR() { return this.radius+1.5*this.stride; },
  // 以折线实际弦长配平一圈，避免两圈后计时尚未结束。
  get half() { return (400-this.steps*2*this.runR*Math.sin(Math.PI/this.steps))/4; },
  get start() { return { x:this.cx-this.runR, z:this.cz+40, yaw:0 }; },
};

/** 西侧直道延长至百米起点，两道线之间喷上白色道次。 */
export function sprintLines(m: Mesher) {
  const { cx,cz,radius,lanes,stride,start,half } = track;
  const line = (x0:number,z0:number,x1:number,z1:number,w=.09) =>
    m.ribbon(Float32Array.of(x0,z0,x1,z1),w,0,1,false);
  const inside = cx-radius, outside = inside-lanes*stride;
  for (let i=0;i<=lanes;i++) {
    const x = inside-i*stride;
    line(x,cz-66,x,cz-half);
    line(x,cz+half,x,cz+65);
  }
  line(inside,start.z,outside,start.z,.14);
  line(inside,start.z-100,outside,start.z-100,.12);
  // 观察者朝 +z 跑，画面右边为 -x。
  const strokes = ['bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg'];
  for (let i=0;i<lanes;i++) {
    const x=inside-(i+.5)*stride, z=start.z-1.1, mask=strokes[i];
    for (const [j,ch] of ['a','g','d'].entries()) if (mask.includes(ch)) {
      const v = z+(1-j)*.52;
      line(x-.23,v,x+.23,v,.115);
    }
    for (const [j,ch] of ['f','b','e','c'].entries()) if (mask.includes(ch)) {
      const u = x+(j%2 ? -.232 : .232);
      line(u,z+(j<2 ? .54 : -.54),u,z,.116);
    }
  }
}

/** 闭合跑道上按弧长找位置。相邻线段共用顶点切线，外道选手过弯时不会突然横移。 */
export class RunningLoop {
  readonly p: [number,number][] = [];
  readonly s: number[] = [];
  readonly tangents: [number,number][] = [];
  readonly L: number;

  constructor(mid: Float32Array) {
    const { p,s } = this;
    let area = 0, len = 0;
    for (let i=0;i<mid.length;i+=2) {
      if (i && mid[i]===mid[i-2] && mid[i+1]===mid[i-1]) continue;
      p.push([mid[i],mid[i+1]]);
      const j = (i+2)%mid.length;
      area += mid[i]*mid[j+1]-mid[i+1]*mid[j];
    }
    if (p[0][0]===p[p.length-1][0] && p[0][1]===p[p.length-1][1]) p.pop();
    if (area>0) p.reverse(); // 内场在左手边
    const n = p.length;
    p.push(p[0]);
    for (let i=0;i<=n;i++) {
      const [x,z] = p[i], a = p[(i+n-1)%n], b = p[(i+1)%n];
      const da = Math.hypot(x-a[0],z-a[1]), db = Math.hypot(b[0]-x,b[1]-z);
      if (i) len += da;
      s.push(len);
      // 长直道与弯道相切，交点取直道方向。
      if (da>2*db) this.tangents.push([2*(x-a[0])/da,2*(z-a[1])/da]);
      else if (db>2*da) this.tangents.push([2*(b[0]-x)/db,2*(b[1]-z)/db]);
      else this.tangents.push([(x-a[0])/da+(b[0]-x)/db,(z-a[1])/da+(b[1]-z)/db]);
    }
    this.L = len;
  }

  at(distance: number, off=0): [number,number,number] {
    const { p,s,tangents,L } = this, d = ((distance%L)+L)%L;
    let i = 1;
    while (i<s.length-1 && s[i]<d) i++;
    const t = (d-s[i-1])/(s[i]-s[i-1]);
    const a=p[i-1], b=p[i], u=tangents[i-1], v=tangents[i];
    const dx=lerp(u[0],v[0],t), dz=lerp(u[1],v[1],t), k=off/Math.hypot(dx,dz);
    return [lerp(a[0],b[0],t)-dz*k, lerp(a[1],b[1],t)+dx*k, Math.atan2(dx,dz)];
  }

  project(x: number, z: number): [number,number] {
    const { p,s } = this;
    let along = 0, nearest = Infinity;
    for (let i=1;i<p.length;i++) {
      const [ax,az] = p[i-1], dx = p[i][0]-ax, dz = p[i][1]-az;
      const t = clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz));
      const d2 = (x-ax-dx*t)**2+(z-az-dz*t)**2;
      if (d2<nearest) { nearest=d2; along=lerp(s[i-1],s[i],t); }
    }
    return [along,Math.sqrt(nearest)];
  }
}

// 教学楼的开间。窗墙放在地图墙线上，阳台、楼号和通风棚分别沿挑板和大屋顶装配。
import { models } from '../engine/models';
import { pointInPoly, type Building, type Campus } from './campus';
import { Mesher, type Edge, type ColoredMesher, outward } from './geo';
import type { Assemblies } from './architecture';
import { hash2 } from '../util/math';

export function academicNumber(b:Building) {
  return b.campus && b.kind==='teach' && /^教[一二三四五六]$/.test(b.short)
    ? '〇一二三四五六'.indexOf(b.short[1]) : 0;
}

export function courseWall(b:Building,e:Edge) {
  return !!models && academicNumber(b)>0 && !!b.roof && e.L>7;
}

// 教六面向挑战路的长边以大段实墙为主。北侧沿连廊排布深色窗格，转角有落水管。
function bayKind(b:Building,e:Edge,x:number,z:number,i:number,k:number) {
  if (k===0 && b.doors.some(d=>(x-d.x)**2+(z-d.z)**2<20)) return 'entrance';
  if (b.short==='教六') {
    if (e.nx<-.91 && e.ax<53) {
      const t=z+291;
      if (t<4.6) return k===1 ? 'door' : 'wall';
      if (t<22) return k===1 && t>14 ? 'grid' : 'wall';
      if (t<39) return i%5===0 && k>0 ? 'door' : 'grid';
      if (t<50) return 'wall';
      return i%4===1 ? 'door' : i%4===3 ? 'grid' : 'wall';
    }
    if (e.nz<-.91 && e.az<-280) {
      if (x<50) return k===0 ? 'grid' : 'wall';
      if (x<68) return 'grid';
    }
  }
  const n=Math.round((i+Math.abs(e.ax+e.az)*.16))%9;
  if (n===0 || n===4 && Math.abs(e.nx)>.8) return 'wall';
  if (n===8 && k>0) return 'door';
  return 'grid';
}

/** 朝外的长墙只生成一次。实墙后没有透光窗，楼梯洞也不再覆盖整幅立面。 */
export function courseFacade(m:Mesher,parts:Assemblies,b:Building,e:Edge,y0:number,y1:number,seed:number) {
  const {ax,az,nx,nz,L} = e, yaw = Math.atan2(nx,nz), fh=b.fh;
  const at = (t:number,d=0) => [ax+nz*t+nx*d,az-nx*t+nz*d] as const;
  const P = (t:number,h:number) => { const [x,z]=at(t); return [x,h,z]; };
  const count=Math.max(2,Math.round(L/4.2)), w=L/count;
  const upper=y1===b.h && (nx<-.87 || nz<-.87) && L>14;
  for (let y=y0;y<y1+(upper?3:0)-.02;y+=fh) {
    const k=Math.round(y/fh), attic=y>b.h-.02, h=attic ? 3.4 : Math.min(y1-y,fh);
    for (let i=0;i<count;i++) {
      const a=i*w, t=a+w*.5, [x,z]=at(t);
      const kind=bayKind(b,e,x,z,i,k);
      if (attic && b.short==='教六' && nx<-.91 && ax<47 && (i===1 || i===2)) {
        if (i===1) {
          const [u,v]=at(a+w);
          parts.put('AcademicStair',u,y,v,yaw,w*2/7.81,.97);
        }
        continue;
      }
      const style=kind==='entrance' ? -.25 : kind==='grid' ? -1.75 : -2.75;
      m.quad(P(a,y),P(a+w,y),P(a+w,y+h),P(a,y+h),[nx,0,nz],[0,0,w,h]);
      for (let j=0;j<4;j++) m.ex('aB',style,h,w,seed+i*.629+k*5.13);
      const sy=h/fh;
      if (kind==='grid') {
        parts.put('AcademicWindow',x,y,z,yaw,w/4.2,sy);
        const rnd=hash2(Math.floor(x*9+z),k);
        if (rnd<.29) {
          const [u,v]=at(t+(rnd<.14 ? -1 : 1)*w*.184,.136);
          parts.put('UpperSash',u,y+3.566*sy,v,yaw,w/4.2,sy);
        }
      }
      if (kind==='door') parts.put('AcademicDoor',x,y,z,yaw,1,sy);
      if (kind!=='entrance' && (i%5===0 || i===count-1)) {
        const [u,v]=at(a+w*.017,.035);
        parts.put('RainLeader',u,y,v,yaw,1,sy);
      }
    }
  }
}

function corner(b:Building) {
  const r=b.roof![0][0];
  let x=Infinity,z=Infinity;
  for(let i=0;i<r.length;i+=2) if (r[i]+r[i+1]<x+z) { x=r[i];z=r[i+1]; }
  return {x,z};
}

/** 从挑板向外探测半米。当这一层接了天桥，连续的护栏在桥口终止。 */
export function walkwaySpans(e:Edge,y:number,c:Campus) {
  if (y>2*c.floor+.05) return [[0,e.L]];
  const count=Math.ceil(e.L/.29), w=e.L/count, spans:number[][]=[];
  let from=0;
  for (let i=0;i<=count;i++) {
    const t=(i+.5)*w, x=e.ax+e.nz*t+e.nx*.34,z=e.az-e.nx*t+e.nz*.34;
    if (i<count && c.heightAt(x,z,y)<y-.05) continue;
    if (i*w>from+.08) spans.push([from,i*w]);
    from=(i+1)*w;
  }
  return spans;
}

export function academicGalleries(b:Building,c:Campus,trim:ColoredMesher,parts:Assemblies) {
  const {x,z}=corner(b), index=academicNumber(b), y=b.h+3.4;
  const number=(['Numeral1','Numeral2','Numeral3','Numeral4','Numeral5','Numeral6'] as const)[index-1];
  parts.put('AcademicCorner',x,y,z);
  if (b.short==='教六') {
    parts.put('IncubatorSign',x+11.79,y+.39,z-.244,Math.PI);
    parts.put('CollegeSign',x+1.41,y-1.574,z+39.22,-Math.PI/2);
  }
  for (const n of [0,1]) {
    const offset=n ? -Math.PI/2 : Math.PI, u=n ? 1.48 : 3.93, v=n ? 3.93 : 1.48;
    parts.put('TeachLetter',x+(n ? -.219 : u),y+.21,z+(n ? u : -.219),offset);
    parts.put(number,x+(n ? -.219 : v),y+.205,z+(n ? v : -.219),offset);
  }
  for (const poly of b.ledge!) for (const e of outward(poly[0],false)) {
    if (e.L<.15) continue;
    const yaw=Math.atan2(e.nx,e.nz);
    for (let k=1;k<=b.levels;k++) {
      const h=k*b.fh;
      for (const [a,d] of walkwaySpans(e,h,c)) {
        const count=Math.max(1,Math.round((d-a)/8.4)), w=(d-a)/count;
        for (let i=0;i<count;i++) {
          const t=a+(i+.5)*w, u=e.ax+e.nz*t, v=e.az-e.nx*t;
          const color=k===1 ? 0xb6ae86 : k===2 ? 0xc6bf99 : e.nx<-.8 && i%3===0 ? 0xa1babb : 0xc5ba8a;
          parts.put('AcademicGallery',u,h,v,yaw,w/8.4,1,1,color);
          if (w>4.8 && i%2===0) parts.put('GalleryLight',u-e.nx*.64,h-.346,v-e.nz*.64,yaw);
        }
      }
    }
  }
  // 屋顶转角之外的薄边和栏杆，避开中庭和高区通风口。
  for (const poly of b.roof!) for (const e of outward(poly[0],false)) {
    if (e.L<.12) continue;
    const n=Math.max(1,Math.round(e.L/8.4));
    const w=e.L/n,yaw=Math.atan2(e.nx,e.nz);
    for (let i=0;i<n;i++) {
      const a=(i+.5)*w, u=e.ax+e.nz*a, v=e.az-e.nx*a;
      parts.put('AcademicGallery',u,y+.823,v,yaw,w/8.4,1,1,0xb1ab82);
      trim.color(e.nx<-.8 ? 0x9eaa99 : 0xb9b189).box(u,v,y-.287,y+.49,w,.316,yaw,2,true);
    }
  }
  for (const [u,v,angle] of [[8.4,6.45,0],[27.6,6.5,0],[6.12,24.45,Math.PI/2],[6.15,47.8,Math.PI/2]]) {
    const t=x+u,s=z+v;
    if (roofFits(b,t,s)) parts.put('AcademicLantern',t,y+.55,s,angle);
  }
}

function roofFits(b:Building,x:number,z:number) {
  return [[-4,-4],[4,-4],[-4,4],[4,4]].every(([a,d]) =>
    b.roof!.some(p=>pointInPoly(x+a,z+d,p)));
}

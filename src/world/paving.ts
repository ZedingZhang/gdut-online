// 广工影协的教六路口俯拍：柏油路、红色铺装、蓝色非机动车道、外侧步道。
import type { Campus } from './campus';
import { lower } from './crossing';
import { Mesher } from './geo';
import { fitRoad } from './grading';
import { avenueX, librarySquare, palmOffset, palmStops, teachingLane } from './landmarks';

const line = (mesh: Mesher, width: number, ...coords: number[]) =>
  mesh.ribbon(Float32Array.from(coords), width, 0, 3, false);

function bicycle(m: Mesher, x: number, z: number, dir: number, turn = false) {
  const point = (a: number,b: number) => turn ? [x+b*dir,z-a*dir] : [x+a*dir,z+b*dir];
  for (const a of [-.58,.58]) {
    const rim = [];
    for (let i=0;i<=16;i++) rim.push(...point(a+.32*Math.cos(i*Math.PI/8),.18+.32*Math.sin(i*Math.PI/8)));
    line(m,.082,...rim);
  }
  line(m,.082,...point(-.58,.18),...point(-.24,-.24),...point(.32,-.24),...point(.01,.18),...point(-.58,.18));
  line(m,.082,...point(.01,.18),...point(-.28,-.39));
  line(m,.082,...point(-.44,-.39),...point(-.14,-.39));
  line(m,.082,...point(.58,.18),...point(.21,-.49),...point(.47,-.49));
}

// 弯道中心虚线在路口留白，每个象限单独收口。
function junction(road: Mesher, white: Mesher, yellow: Mesher, blue: Mesher) {
  const cx=16, cz=-319.2;
  // 内侧填至机动车道边缘，外侧用实测路网的自行车弯道收边。柏油路的模板优先。
  blue.flat([Float32Array.of(
    -14,-325, -9.6,-329.4, 4.8,-327.1, 7.7,-329.6, 7.7,-336.2,
    24.2,-336.2, 24.6,-329.7, 27.2,-325.3, 29.6,-324, 38.4,-323.4,
    46.6,-316.7, 41.5,-311.7, 35.7,-311.6, 32.6,-310.6, 29.2,-306.8,
    5.6,-306.8, 5.5,-309.4, 3.4,-313.7, 1.4,-315.8, -2,-317.2, -11.2,-319.1,
  )],0,3);
  // 西边这条路一直连到校园西端，只在进入路口前逐渐展宽。
  const west = [-25.8,-326.5,-16.9,-325,-10.1,-323.9,-2,-322.7,7,-321.3,16,-319.2];
  for (let i=1;i<west.length/2;i++) {
    const edge = (k: number,s: number) => [west[k*2],0,west[k*2+1]+s*(k ? 3.8 : 2.5)];
    road.quad(edge(i-1,1),edge(i,1),edge(i,-1),edge(i-1,-1),[0,1,0],[0,0,2,1.9]);
  }
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    const turn: number[] = [];
    for (let i=0;i<=12;i++) {
      const f = i*Math.PI/24, dx = sx*11*(1-Math.cos(f));
      const x = cx+dx, z = cz+sz*11*(1-Math.sin(f))+dx*.2;
      turn.push(x,z);
      if (i===4 || i===8) line(yellow,.123,...turn.slice(-6));
    }
    road.ribbon(Float32Array.from(turn),8.4,0,4);
  }
  for (const s of [-1,1]) {
    // 东、西、北入口有减速条与白色斑马线。西侧车道随环教北路斜向接入。
    const x = s > 0 ? 34.3 : -2, z = s > 0 ? -316.65 : -322.7;
    const p = (u: number,t: number) => [x+s*u,z+t+(s>0 ? 0 : -u*.152)];
    for (let j=-6;j<=6;j++) line(white,.33,...p(-1.95,j*.55),...p(1.95,j*.55));
    for (let j=-4;j<=4;j++) line(yellow,.42,...p(2.64,j*.82),...p(3.94,j*.82+.31));
    line(white,.23,...p(2.13,-3.68),...p(2.13,3.68));
    for (let j=0;j<3;j++) line(yellow,.115,...p(5+j*4,0),...p(7+j*4,0));
    line(white,.18,16+s*.1,-306.6,16+s*4.18,-306.6);
  }
  for (let j=-7;j<=7;j++) line(white,.32,cx+j*.56,-338.5,cx+j*.56,-334);
  for (let j=-5;j<=5;j++) line(yellow,.45,cx+j*.77,-340.4,cx+j*.77+.37,-339);
  line(white,.21,11.78,-338.68,20.28,-338.68);
  for (let i=-342;i>-414;i-=5) line(yellow,.135,16.06,i,16.06,i-2.4);
}

/** 分批生成地面，再使用同一套坡面裁切。全部交给 ground 的模板遮挡，避免用不同高度叠面。 */
export function campusPaving(c: Campus, road: Mesher, white: Mesher, yellow: Mesher) {
  const blue = new Mesher(), red = new Mesher(), squares = new Mesher(), bands = new Mesher();
  const start = road.idx.length, wi = white.idx.length, yi = yellow.idx.length;
  junction(road,white,yellow,blue);
  for (const r of c.roads) {
    if (!teachingLane(r)) continue;
    blue.ribbon(r.pts,r.w,0,3);
  }
  // 两侧树池正对，横穿人流多的两处路口铺回灰砖。
  for (const s of [-1,1]) {
    for (const [a,b] of [[-306.6,-265.5],[-259,-228.3],[-221.7,-116]]) {
      const strip = (m: Mesher,k: number,w: number) =>
        line(m,w,avenueX(a)+s*k,a,avenueX(b)+s*k,b);
      strip(red,6.84,5.28);
      strip(blue,10.95,3.37);
      for (const k of [4.4,5.87,9.25]) strip(yellow,k,.092);
    }
    for (const [i,z] of palmStops.entries()) {
      const u = avenueX(z)+s*palmOffset;
      line(squares,1.55,u,z-.8,u,z+.8);
      for (const off of [-.84,.84]) {
        line(white,.072,u+off,z-.84,u+off,z+.84);
        line(white,.072,u-.84,z+off,u+.84,z+off);
      }
      if (!(i%2)) {
        const x = avenueX(z)+s*14.9;
        line(squares,2.33,x,z-1.44,x,z+1.44);
      }
    }
    for (const z of [-297,-267,-233,-200,-165,-126]) bicycle(white,avenueX(z)+(s>0 ? 12.1 : -11.1),z,s);
    bicycle(white,s>0?24.2:7.7,-343,s);
    bicycle(white,s>0?34.1:-5.1,s>0?-323.6:-328.6,s,true);
  }
  for (let z=-304;z<-115;z+=5.75) {
    if (Math.abs(z+261)<5 || Math.abs(z+224)<5) continue;
    line(yellow,.13,avenueX(z),z,avenueX(z+2.6),z+2.6);
  }
  for (const z of [-280,-240,-184,-139]) for (const dz of [-.58,0,.58]) {
    line(yellow,.17,avenueX(z)-4.22,z+dz,avenueX(z)+4.22,z+dz);
  }
  fitRoad(road,lower,start);
  fitRoad(white,lower,wi);
  fitRoad(yellow,lower,yi);
  fitRoad(blue,lower);
  // 图书馆门前宽窄相间的灰石铺装带。三条主带正对三组外梯。
  const { west,east,north,south } = librarySquare;
  for (const z of [-39.5,-20.4,-.8]) line(bands,10.5,west,z,east,z);
  for (let i=0;i<24;i++) {
    const x = 176+i*4;
    line(bands,1.66,x,north,x,-44.74);
    line(bands,1.66,x,4.46,x,south);
  }
  for (const z of [-51,-44,-35,-27,-13,-5,4,12]) line(squares,1.6,268.9,z-.82,268.9,z+.82);
  return { blue, red, squares, bands };
}

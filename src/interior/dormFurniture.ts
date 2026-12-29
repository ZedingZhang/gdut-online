// 床长方向为 z。两端是学习区，两副衣柜和各自的爬梯在房间中部相邻。
import { Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ColoredMesher, Mesher } from '../world/geo';
import { pick, type Rng } from '../util/math';
import { textbook } from './classroom';
import type { Kit, Seat } from './room';
import { print } from './dormArt';
import { sheet, slab } from './furniture';
import { belongings, net } from './dormClutter';

const frame = 0xc6cabe, trim = 0x929e9b, birch = 0xeac39c, oak = 0xc78a58;
const sheets = [0x65809a, 0x5f988f, 0x6d7394, 0xc6985a];
const books = [0x953f3f, 0x425e78, 0x82947e, 0xe2ba5c, 0xefe4ca, 0x54848e];

export class DormParts {
  steel = new ColoredMesher();
  wood = new ColoredMesher();
  cloth = new ColoredMesher();
  atrium = new ColoredMesher();
  tiles = new Mesher();
  tubes = new Mesher();
  glass = new Mesher();
  paper = new Mesher();
  screens = new Mesher();
  net = new ColoredMesher();
  constructor(readonly k: Kit, readonly lights: Mesher, readonly rng: Rng) {}

  /** 用同一批次画圆管、弯头和五金件。 */
  tube(color: number, r: number, ...points: number[][]) {
    const m = this.steel.color(color);
    if (points.length===2) return m.rod(points[0],points[1],r);
    // 相邻管段共用转角截面。独立拼接圆柱会在梯子弯折处留下细缝。
    const spine=points.map(q=>new Vector3().fromArray(q)), u=new Vector3(), v=new Vector3(), n=new Vector3();
    const axis=(i:number,j:number)=>new Vector3().subVectors(spine[j],spine[i]).normalize();
    for(let j=0;j<spine.length;j++) {
      const tangent=j===0?axis(0,1):axis(j-1,j);
      if(j>0 && j<spine.length-1) tangent.add(axis(j,j+1)).normalize();
      if(!j) Math.abs(tangent.z)<.9 ? u.set(0,0,1) : u.set(1,0,0);
      u.addScaledVector(tangent,-u.dot(tangent)).normalize();
      v.crossVectors(u,tangent);
      const c=spine[j], base=m.count;
      for(let i=0;i<8;i++) {
        const angle=i*Math.PI/4;
        n.copy(u).multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle));
        m.v(c.x+n.x*r,c.y+n.y*r,c.z+n.z*r,n.x,n.y,n.z,i/8,j);
        const a=base+i,b=base+(i+1)%8;
        if(j) m.idx.push(a-8,a,b-8,b-8,a,b);
      }
    }
  }
  /** 软包压圆边缘后并入布料网格，枕头和薄被都有完整的侧面。 */
  cushion(x: number, y: number, z: number, width: number, height: number, depth: number, tint: number) {
    const g = new RoundedBoxGeometry(width, height, depth, 1, height*.45);
    const { position:p, normal:n } = g.attributes, m = this.cloth.color(tint);
    for (let i=0; i<p.count; i++) {
      const px=p.getX(i), py=p.getY(i), pz=p.getZ(i);
      m.idx.push(m.v(x+px,y+py,z+pz,n.getX(i),n.getY(i),n.getZ(i),px,pz+py));
    }
    g.dispose();
  }
  /** 有束带的褶帘。上沿搭在杆上，腰部收拢，底边散开。 */
  curtain(x: number, z: number, y: number, top: number, width: number, tint: number, alongZ: boolean) {
    const m = this.cloth.color(tint), count=24;
    const at = (u: number, v: number) => {
      const fold = Math.sin(u*10*Math.PI+.32*v);
      const a = (u-.5)*width*(.44+Math.abs(v-.45)*1.18);
      const b = (.019*fold+.009*Math.cos(23*u))*(.58+Math.abs(v-.45));
      return [x+(alongZ?b:a),y+(top-y)*v+.009*fold*(1-v),z+(alongZ?a:b)];
    };
    for (const [lo,hi] of [[0,.45],[.45,1]]) for (let i=0;i<count;i++) {
      const a=at(i/count,lo), b=at((i+1)/count,lo);
      const dx=b[0]-a[0], dz=b[2]-a[2], l=Math.hypot(dx,dz);
      m.quad(a,b,at((i+1)/count,hi),at(i/count,hi),[-dz/l,0,dx/l]);
    }
    const h=y+(top-y)*.45;
    this.k.box(x,z,h-.015,h+.015,alongZ?.05:width*.48,alongZ?width*.48:.05,0xe5dfcc);
  }
}

/** 薄被的边沿收进床垫，靠枕一端向上翻折。相邻采样点共用法线，侧光下能看到褶皱。 */
function quilt(p:DormParts, x:number, end:number, i:number) {
  const tint=sheets[i], m=p.cloth;
  if (i===2) {
    for (let j=0;j<3;j++) p.cushion(x+.015*(j%2),1.89+.07*j,.493,.738,.082,.551,j===1?0x949dbb:tint);
    return;
  }
  const cols=16, rows=30, length=[1.28,1.406,0,1.172][i], start=1.556-length;
  const top=(u:number,v:number)=>{
    const edge=Math.max(0,1-Math.min(u,cols-u,v,rows-v)*.64);
    const crease=Math.sin(u*1.49+v*.42+i)+.7*Math.cos(v*1.21-u*.55);
    const fold=Math.max(0,1-Math.abs(v-26)*.27);
    return 1.917+.008*crease+.033*fold*(1-edge)-.113*edge*edge;
  };
  const n=new Vector3(), dx=.844/cols, dz=length/rows;
  for (let v=0;v<=rows;v++) for (let u=0;u<=cols;u++) {
    const a=(u-cols/2)*dx, b=start+v*dz;
    n.set((top(u-.5,v)-top(u+.5,v))/dx,1,end*(top(u,v-.5)-top(u,v+.5))/dz).normalize();
    const accent=i===1 ? 0xb2d6c6 : i===0 ? 0xb4c5d2 : 0xe5cca3;
    const trim=v>=26 || (i===1 && (v===5 || v===7)) || (i===0 && u%5===3);
    const j=m.color(trim?accent:tint).v(x+a+.012*Math.sin(b*6),top(u,v),
      end*(b+.016*Math.sin(a*9+i)+.009*Math.cos(v*.62+a*7)),n.x,n.y,n.z,a,b);
    if (u && v) {
      const prev=j-cols-1;
      if (end>0) m.idx.push(prev-1,j-1,j,prev-1,j,prev);
      else m.idx.push(prev-1,j,j-1,prev-1,prev,j);
    }
  }
}

/** 浅灰钢架，床板下能看到木条。爬梯从外沿弯下来，护栏只在梯口断开。 */
function frameAndBedding(p: DormParts, s: number, end: number, i: number) {
  const {steel:m, wood:w}=p, x=1.35*s, z=1.08*end, rail=.878*s;
  for (const a of [.88,1.81]) {
    for (const b of [.06,2.1]) p.tube(frame,.024,[a*s,0,b*end],[a*s,1.76,b*end]);
    m.color(frame).box(a*s,z,1.68,1.77,.043,2.09,0,1,true);
  }
  for (const a of [.065,.74,1.42,2.1]) m.color(trim).box(x,a*end,1.68,1.756,.92,.044,0,1,true);
  for (let j=0;j<9;j++) w.color(j%2?birch:0xd7a878).box(x,end*(.174+j*.226),1.742,1.77,.91,.218,0,1,true);
  // 梯子和床沿通过弧形过渡连接，顶端不悬空。
  for (const z of [.134*end,.538*end]) {
    const arc = Array.from({length:6},(_,j) => [s*(.876-.104*Math.cos(j*Math.PI/10)),1.636+.104*Math.sin(j*Math.PI/10),z]);
    p.tube(frame,.021,[.772*s,0,z],...arc,[1.01*s,1.74,z]);
    p.tube(0x484e50,.025,[.772*s,.003,z],[.772*s,.054,z]);
  }
  for (let j=1;j<6;j++) p.tube(frame,.018,[.772*s,.308*j,.134*end],[.772*s,.308*j,.538*end]);
  const bar = (d: number, y: number) => [rail,y,end*d];
  p.tube(frame,.016,bar(.63,1.73),bar(.63,2.032),bar(.64,2.065),bar(.67,2.094),
    bar(.705,2.10),bar(1.98,2.10),bar(2.022,2.088),bar(2.05,2.061),bar(2.06,2.02),bar(2.06,1.73));
  for (const a of [1.1,1.58]) p.tube(frame,.012,bar(a,1.74),bar(a,2.1));
  p.tube(trim,.012,bar(.63,1.946),bar(2.06,1.946));
  print(p.paper,(['bed0','bed1','bed2','bed3'] as const)[i],.853*s,1.722,1.014*end,.249,.062,-s*Math.PI/2);
  p.cushion(x,1.81,z,.884,.083,1.99,i%2?0xe1e6dd:0xc1ced9);
  p.cushion(x,1.929,end*1.805,.63,.16,.366,i===1?0xfff4dd:0xebedee);
  quilt(p,x,end,i);
  // 挂蚊帐的细支架，部分床位只留床架。
  if (i===2) return;
  for (const d of [.08,2.08]) p.tube(0xe3e4db,.009,bar(d,1.76),bar(d,2.79),[1.81*s,2.79,d*end],[1.81*s,1.76,d*end]);
  p.tube(0xe3e4db,.009,bar(.08,2.79),bar(2.08,2.79));
  p.curtain(.858*s,end*1.924,1.623,2.79,.37,i===1?0xabd1c7:0xe1e3e0,true);
  if (i===0 || i===3) p.curtain(.858*s,end*.218,1.795,2.79,.33,i===0?0x849eb5:0xe8cdac,true);
}

/** 门板、抽屉和键盘托有实际厚度。桌椅的中心也是坐姿锚点。 */
function studyUnit(p: DormParts, seat: Seat, i: number, blue: boolean) {
  const {k,wood:w,steel:m,rng}=p, s=Math.sign(seat.x), e=Math.sign(seat.z), z=seat.z;
  const veneer = blue?0xeff1ee:birch, door=blue?0x599fc6:0xeec69e;
  const board = (x:number,d:number,y0:number,y1:number,a:number,b:number,color=veneer) =>
    blue && (color===veneer || color===door || color===0xc2cac9)
      ? k.box(s*x,e*d,y0,y1,a,b,color)
      : w.color(color).box(s*x,e*d,y0,y1,a,b,0,1,true);
  board(1.465,.376,.04,1.68,.69,.606,blue?0xb6bebd:0xbc885d);
  board(1.46,.38,.005,.075,.65,.56,0x846143);
  for (const a of [.224,.529]) {
    board(1.105,a,.075,1.67,.03,.299,door);
    const dz=e*(a<.3?.34:.409);
    p.tube(0x7f8075,.008,[1.088*s,.84,dz],[1.056*s,.86,dz],[1.056*s,.966,dz],[1.088*s,.988,dz]);
    m.color(trim).box(1.085*s,dz,.786,.819,.012,.028);
  }
  print(p.paper,(['sticker0','sticker1','sticker2','sticker3'] as const)[i],1.087*s,1.285,.525*e,.226,.282,-s*Math.PI/2);
  board(1.79,1.383,.744,1.67,.032,1.409,blue?0xc2cac9:0xd8b28e);
  board(1.506,1.385,.726,.76,.63,1.41,0xebb77b);
  board(1.186,1.385,.724,.761,.008,1.41,0xa9713f);
  board(1.47,2.066,.01,1.668,.6,.029);
  board(1.474,1.883,.044,.72,.56,.339,0x996d49);
  for (let j=0;j<3;j++) {
    const h=.062+j*.219;
    board(1.188,1.88,h,h+.208,.025,.331,door);
    k.box(1.163*s,1.88*e,h+.124,h+.146,.03,.11,trim);
  }
  board(1.345,1.195,.659,.686,.416,.794);
  board(1.65,1.379,1.338,1.362,.266,1.374);
  board(1.655,1.64,.76,1.678,.246,.022);
  board(1.649,1.856,1.042,1.063,.259,.39);
  const bookRun = (d:number,y:number,n:number) => {
    for (let j=0;j<n;j++) {
      const width=.022+rng()*.024, h=.174+rng()*.09;
      const bz=e*(d+width/2);
      k.box(1.654*s,bz,y,y+h,.164,width-.002,pick(books,rng));
      k.box(1.571*s,bz,y+.03,y+.038,.004,width-.005,0xf9efd7);
      if (j%3===0) k.box(1.571*s,bz,y+h-.059,y+h-.023,.004,width*.5,0xfff8e7);
      d+=width;
    }
  };
  bookRun(.707,1.362,7+i*2); bookRun(1.669,1.063,7);
  for (let j=0;j<3;j++) textbook(k,1.64*s,1.855*e,.76+j*.026,books[(j+i)%books.length],(rng()-.5)*.21);
  // 留出主角坐下时背包占用的空间，前腿和键盘的相对位置不变。
  const front=Math.abs(seat.x)+.162, back=Math.abs(seat.x)-(i===1?.343:.173);
  const middle=(front+back)/2, depth=front-back;
  slab(w,s*middle,z,.424,.46,depth+.041,.404,.03,oak,0x9d673c);
  board(middle,Math.abs(z)-.17,.375,.424,depth-.03,.018,oak); board(middle,Math.abs(z)+.17,.375,.424,depth-.03,.018,oak);
  for (const a of [-.17,.17]) {
    w.color(oak).rod([s*front,.004,z+e*a],[s*front,.426,z+e*a],.0165,10,.0195);
    w.rod([s*back,.004,z+e*a],[s*back,.44,z+e*a],.0165,10,.0195);
    w.rod([s*back,.43,z+e*a],[s*(back-.022),.82,z+e*a],.0195,10,.015);
    w.disc(s*(back-.022),z+e*a,.015,.82,1,10);
    board(middle,Math.abs(z)+a,.187,.212,depth-.018,.022,oak);
  }
  // 靠背横条向后微弯，贴合后背
  for (const [a,h] of [[.625,.05],[.71,.092]]) {
    w.color(oak);
    sheet(w,8,1,(u,v)=>{const q=u*2-1,y=a+v*h;return [s*(back-.012-(y-.44)*.03-.02*(1-q*q)),y,z+q*.168];},.016);
  }
  return back-.019;
}

function desktop(p: DormParts, seat: Seat, i: number) {
  const {k}=p, s=Math.sign(seat.x), e=Math.sign(seat.z), z=seat.z;
  const dz=z-e*.024, ink=0x282e38;
  if (i===2) {
    // 阿哲的显示器、底座与分体键盘。
    k.box(1.57*s,dz,.76,.775,.15,.24,ink);
    k.box(1.62*s,dz,.76,1.081,.064,.056,ink);
    k.box(1.565*s,dz,.875,1.21,.044,.535,ink);
    print(p.screens,'game',1.54*s,1.048,dz,.51,.29,-s*Math.PI/2);
    k.box(1.36*s,dz,.76,.777,.132,.39,ink);
  } else if (i!==3) {
    k.box(1.422*s,dz,.76,.773,.227,.355,0x596270);
    k.box(1.527*s,dz,.77,.999,.016,.355,ink);
    k.box(1.45*s,dz,.773,.775,.128,.317,ink);
    k.box(1.352*s,dz,.773,.775,.055,.109,0x7c8d92);
    print(p.screens,i===1?'campus':'code',1.517*s,.886,dz,.335,.201,-s*Math.PI/2);
  }
  if (i!==3) {
    for (let j=0;j<5;j++) k.box((i===2?1.31+j*.024:1.401+j*.024)*s,dz,.775,.78,.014,.292,0x49515c);
    p.cushion(1.358*s,.779,z+s*.241,.092,.04,.064,ink);
  } else {
    for (const a of [-1,1]) {
      k.box(1.423*s,z+.096*a,.76,.78,.254,.19,0xfff3d7);
      for (let j=0;j<9;j++) k.box((1.353+j*.019)*s,z+.092*a,.78,.781,.003,.138,0xa6977b);
    }
  }
  if (i!==3) textbook(k,1.415*s,.889*e,.76,books[(i+2)%books.length],Math.PI/2+.04);
  // 插座、桌面走线、笔筒与细杆台灯。
  k.box(1.765*s,.837*e,.865,.975,.024,.154,0xf4eddf);
  k.box(1.738*s,.816*e,.886,.935,.039,.04,0x475255);
  p.tube(0x555454,.004,[1.734*s,.905,.816*e],[1.719*s,.785,.817*e],[1.619*s,.764,.911*e],[1.516*s,.764,dz]);
  if (i===1 || i===3) {
    // 常用的水杯。和同排书脊错开。
    const x=1.642*s, z=1.455*e;
    p.tube(i===1?0x8ba999:0x7593b5,.045,[x,1.36,z],[x,1.575,z]);
    p.tube(0xededea,.046,[x,1.575,z],[x,1.607,z]);
    p.steel.color(0xededea).disc(x,z,.046,1.607);
  }
  p.tube(sheets[i],.044,[1.683*s,.76,.895*e],[1.683*s,.856,.895*e]);
  for (const a of [-.025,0,.024]) p.tube(a?ink:0x952325,.004,[1.683*s,.82,.895*e],[1.683*s+a,.956,(.895+a)*e]);
  const lampZ=1.554*e;
  k.box(1.639*s,lampZ,.76,.783,.119,.11,0xe8e9df);
  p.tube(0xe2e6e1,.012,[1.639*s,.78,lampZ],[1.687*s,1.019,lampZ],[1.51*s,1.263,lampZ]);
  k.box(1.49*s,1.486*e,1.25,1.279,.071,.307,0xf8f3e8);
  p.lights.box(1.49*s,1.486*e,1.242,1.25,.048,.281,0,1,true);
  if (i===1) print(p.paper,'schedule',1.771*s,1.159,1.076*e,.407,.281,-s*Math.PI/2);
  else for (let j=0;j<3;j++) k.box(1.748*s,(1.05+j*.106)*e,1.105+j%2*.044,1.188+j%2*.044,.012,.083,[0xf9da75,0x98c5ba,0xf5df98][j]);
}

/** 东五 416 的窗边窄车、床尾挂袋和半拉开的格纹床帘。 */
export function eastStorage(p: DormParts) {
  const {k,steel,cloth}=p, white=0xe9ece6, dark=0x45484b;
  // 放在桌侧板与窗台之间，抽屉和座椅前仍能通行。
  const x=-.992,z=-2.339;
  k.solid(x,z,.493,.287,1.24);
  for(const a of [-.211,.211]) {
    for(const b of [-.106,.106]) {
      p.tube(dark,.034,[x+a-.014,.036,z+b],[x+a+.014,.036,z+b]);
      k.box(x+a,z+b,.039,.103,.02,.022,trim);
    }
    p.tube(white,.012,[x+a,.071,z-.106],[x+a,.869,z-.106],[x+a,.901,z-.074],
      [x+a,.901,z+.074],[x+a,.869,z+.106],[x+a,.071,z+.106]);
  }
  for (const y of [.091,.367,.65]) {
    k.box(x,z,y,y+.016,.491,.286,white);
    for (const d of [-1,1]) {
      k.box(x,z+d*.137,y+.016,y+.095,.491,.013,white);
      k.box(x+d*.237,z,y+.016,y+.095,.017,.26,white);
    }
  }
  for (let i=0;i<3;i++) p.cushion(x-.066,.14+.056*i,z,.276,.055,.225,[0xb7c3d5,0xd0dbdb,0xe1c994][i]);
  k.box(x-.044,z,.386,.49,.301,.222,0x87a69d);
  k.box(x-.044,z,.49,.502,.306,.224,0xb9ccc8);
  for(let i=0;i<4;i++) {
    const a=x-.16+.101*i, b=z+(i%2?.043:-.052), y=.821+i%2*.067;
    const color=[0xe5be88,0x8ebad4,0xeae5d9,0x89aca3][i];
    p.tube(color,.041,[a,.667,b],[a,y,b]);
    p.tube(white,.024,[a,y,b],[a,y+.033,b]);
    steel.color(white).disc(a,b,.024,y+.033);
    k.box(a,b+.04,.747,.806,.048,.006,white);
  }

  // 鞋架上方是有挂钩的横条，另一只帆布袋挂在靠门的床尾横梁上。
  k.box(-1.182,2.866,1.167,1.217,.919,.039,trim);
  for (const a of [-1.54,-1.306,-1.072,-.838])
    p.tube(white,.009,[a,1.189,2.854],[a,1.163,2.804],[a,1.203,2.777]);
  for (const [a,b,top,c] of [[-1.306,2.779,1.188,0x5a7076],[1.14,2.202,1.758,0xe4d2b2]]) {
    if(a>0) p.tube(trim,.009,[a,1.721,2.098],[a,1.779,2.098],[a,1.765,b],[a,1.725,b]);
    for (const side of [-1,1]) p.tube(c,.012,[a+side*.105,top-.24,b],[a+side*.091,top-.129,b],
      [a+side*.027,top-.019,b],[a,top,b]);
    p.cushion(a,top-.413,b,.342,.381,.105,c);
    p.cushion(a,top-.44,b-.048,.236,.146,.034,a>0?0xb49872:0x74918e);
    k.box(a,b-.069,top-.446,top-.418,.081,.006,white);
  }

  const point=(u:number,v:number)=>[.837+.018*Math.cos(11*Math.PI*u),1.826+.962*v-.018*Math.sin(Math.PI*u)*(1-v),-1.89+u*.865];
  for(let i=0;i<20;i++) {
    const u=i/20, u1=(i+1)/20;
    const slope=(point(u1,0)[0]-point(u,0)[0])/.04325, len=Math.hypot(1,slope);
    if(i%3===0) p.tube(white,.007,[.857,2.799,point(u,0)[2]],point(u,.98));
    for(let j=0;j<16;j++) {
      const v=j/16, v1=(j+1)/16;
      const c=[0xc2ced2,0x9fadb7,0x748593][Number(j%4===0)+Number(i%4===0)];
      cloth.color(c).quad(point(u,v),point(u1,v),point(u1,v1),point(u,v1),[-1/len,0,slope/len]);
    }
  }
}

export function loft(p:DormParts, side:number, end:number, index:number, blue:boolean, eastRoom:boolean) {
  const seat: Seat = { x:.905*side, z:1.364*end, y:0, rot:side*Math.PI/2, h:.46 };
  frameAndBedding(p,side,end,index);
  const chairEdge=studyUnit(p,seat,index,blue);
  desktop(p,seat,index);
  belongings(p,side,end,index,blue || index===2 && eastRoom);
  if (index!==2) net(p,side,end);
  return {seat,chairEdge};
}

// 东五靠近 416 的一翼。每层按材质合批，整层平台和半层平台与物理共用同一套尺寸。
import { ColoredMesher, Mesher } from '../world/geo';
import { BAY } from '../world/dormPlan';
import { RAIL_BARS } from '../world/dorms';
import type { Flight } from '../world/campus';
import {
  type EastDorm, END, floorFlights, floorY, HOME, LEAF, LEFT, LEVEL, LOBBY, NEIGHBOURS, RAIL, RIGHT, ROOF, STAIRS, TURN, WALL,
} from './eastDorm';
import { sign } from './dormSigns';

const trim=0x465659, enamel=0xdce3db, jade=0x327067, plaster=0xece8dc, skirting=0x818b88;
const beam=0xe4c78a, mint=0x84b7aa, hand=1.046, bars=[.312,.556,.8,hand];
const steel=0xa5b4b5, door=0xa9babb, brass=0xd29a4f, red=0xa13238;
const h=LEVEL-.2, width=RIGHT-LEFT, cx=LOBBY.x, pi=Math.PI;
const {start,inner,mid}=STAIRS;

class Storey {
  readonly m=new ColoredMesher();
  readonly tiles=new ColoredMesher();
  readonly signs=new Mesher();
  readonly lights=new Mesher();
  readonly glass=new Mesher();
  readonly y: number;
  constructor(readonly n:number, readonly col:EastDorm) { this.y=floorY(n); }

  // 此层的立墙与家具用相对高度，梯段跨层，使用 Flight 的绝对高度。
  box(color:number, x:number, z:number, a:number, b:number, w:number, d:number, yaw=0) {
    this.m.color(color).box(x,z,this.y+a,this.y+b,w,d,yaw,1,true);
  }
  tile(x:number, z:number, a:number, b:number, w:number, d:number, scale=.34) {
    this.tiles.color(0xffffff).box(x,z,this.y+a,this.y+b,w,d,0,scale,true);
  }
  // 墙根和栏板遮住两边的天光。按到边缘的距离烘入顶点色，格缝使用连续的世界坐标。
  walkway() {
    const m=this.tiles, y=this.y, z0=WALL-.14;
    const bands=[[z0,0xaaaaaa],[WALL+.036,0xbfbfbf],[WALL+.175,0xe7e7e7],
      [WALL+.513,0xfafafa],[RAIL-.46,0xffffff],[RAIL-.191,0xeeeeee],[RAIL,0xa1a1a1]];
    for (const [z,color] of bands) {
      const i=m.count;
      for(const x of [LEFT,RIGHT]) m.color(color).v(x,y,z,0,1,0,(x-LEFT)/1.68,(RAIL-z)/1.68);
      if(z>z0) m.idx.push(i,i+1,i-1,i,i-1,i-2);
    }
    const low=y-.2;
    m.color(0xebebeb).quad([LEFT,low,z0],[RIGHT,low,z0],[RIGHT,low,RAIL],[LEFT,low,RAIL],
      [0,-1,0],[0,0,width/1.68,(RAIL-z0)/1.68]);
    this.box(plaster,RIGHT+.0175,(z0+RAIL)/2,-.2,0,.035,RAIL-z0);
  }
  lamp(x:number,z:number,base=h,yaw=0) {
    this.box(steel,x,z,base-.048,base,1.06,.18,yaw);
    this.lights.box(x,z,this.y+base-.076,this.y+base-.047,.984,.133,yaw,1,true);
  }
  wall(x:number,z:number,x1:number,z1:number,a=0,b=h) {
    this.col.addSeg(x,z,x1,z1,this.y+a,this.y+b);
  }
  barrier(x:number,z:number,w:number,d:number,top=h) {
    const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2;
    this.col.addRing(Float32Array.of(a,c,b,c,b,e,a,e),this.y,this.y+top);
  }
}

// 楼梯踏步、面层和防滑条。底部用连续斜板封住，避免从下一层仰看时透出缝隙。
function flight(m:ColoredMesher, f:Flight) {
  const dx=f.dx/f.steps, rise=f.rise/f.steps, w=f.half*2, z=f.az, end=f.ax+f.dx;
  const lower=f.start-.201, upper=lower+f.rise;
  for(let j=0;j<f.steps;j++) {
    const x=f.ax+(j+.5)*dx, y=f.start+(j+1)*rise;
    m.color(0xadada5).box(x,z,y-rise,y-.022,Math.abs(dx),w);
    m.color(0xd7d4c8).box(x,z,y-.023,y,Math.abs(dx)+.008,w);
    m.color(j===0 || j===f.steps-1 ? brass : 0x6e7a79)
      .box(x-.35*dx,z,y,y+.003,.047,w-.04);
  }
  const a=f.ax, b=end, l=z-Math.sign(dx)*f.half, r=z+Math.sign(dx)*f.half;
  const nx=f.rise/Math.hypot(f.dx,f.rise)*Math.sign(dx), ny=-Math.sqrt(1-nx*nx);
  m.color(0xc0bfb2).quad([a,lower,l],[b,upper,l],[b,upper,r],[a,lower,r],[nx,ny,0]);
  // 两侧都能从天井看见。浅黄色斜梁与走廊边梁相接，中央留窄缝和双扶手。
  for (const side of [-1,1]) {
    const face=z+side*f.half, rail=face-side*.092, center=Math.abs(rail-mid)<.16;
    const lip=center?0:.116, edge=face+side*.002;
    const strip=[[a,lower-lip,edge],[b,upper-lip,edge],[b,f.start+f.rise,edge],[a,f.start,edge]];
    if(side*dx<0) strip.reverse();
    m.color(center?0xb9b9ae:beam).quad(strip[0],strip[1],strip[2],strip[3],[0,0,side]);
    if (!center) {
      const inset=edge-side*.122;
      const band=[[a,lower-lip,inset],[b,upper-lip,inset],[b,upper,inset],[a,lower,inset]];
      if(side*dx>0) band.reverse();
      m.color(beam).quad(band[0],band[1],band[2],band[3],[0,0,-side]);
      const bottom=[[a,lower-lip,edge],[b,upper-lip,edge],[b,upper-lip,inset],[a,lower-lip,inset]];
      if(side*dx>0) bottom.reverse();
      m.color(beam).quad(bottom[0],bottom[1],bottom[2],bottom[3],[nx,ny,0]);
    }
    for(const v of bars) {
      const cap=v===hand;
      m.color(center&&cap?jade:steel).rod([a,f.start+v,rail],[b,f.start+f.rise+v,rail],cap?.038:.017,cap?8:6);
    }
    for(let j=0;j<=4;j++) {
      const x=a+f.dx*j/4,y=f.start+f.rise*j/4;
      m.color(center?trim:steel).rod([x,y-.02,rail],[x,y+hand,rail],.024,7);
    }
  }
}

// 平台护栏沿边连续收口，栏杆外侧的方柱不挤占走路、错身的宽度。
function balustrade(s:Storey, x:number,z:number,x1:number,z1:number,height:number) {
  const y=s.y+height, m=s.m;
  for (const v of bars) m.color(steel).rod([x,y+v,z],[x1,y+v,z1],v===hand?.038:.017,7);
  const count=Math.ceil(Math.hypot(x1-x,z1-z)/1.19);
  for(let i=0;i<=count;i++){
    const a=x+(x1-x)*i/count, b=z+(z1-z)*i/count;
    m.color(steel).rod([a,y,b],[a,y+hand,b],.023,7);
    s.box(trim,a,b,height,height+.062,.082,.082);
  }
}

function stairs(s:Storey) {
  const {n,y,m,signs}=s, center=(END+LEFT)/2, length=LEFT-END, depth=RAIL-inner;
  const x0=(start+LEFT)/2, x1=(END+TURN)/2, half=LEVEL/2;
  // 东区天井旁的开敞梯间。外围防护与镜头边界不随栏杆的镂空而改变。
  const loZ=inner+.092, hiZ=RAIL-.092, endX=END+.092;
  for(const z of [loZ,hiZ]) {
    const edge=z===loZ?inner:RAIL;
    for (const x of [END,LEFT]) s.box(plaster,x,edge,-.2,h,.364,.36);
    s.box(beam,x0,edge,-.48,.017,LEFT-start,.213);
    balustrade(s,start,z,LEFT,z,0);
    if(n<ROOF) {
      s.box(beam,x1,edge,half-.47,half+.016,TURN-END,.204);
      balustrade(s,endX,z,TURN,z,half);
    }
  }
  s.box(plaster,LEFT+.07,(inner+WALL)/2,0,h,.14,WALL-inner);
  // 封住寝室侧山墙，面向楼梯的端部加雨水立管和管箍。
  s.box(plaster,LEFT+.04,(inner+LOBBY.door)/2,-.2,h,.152,inner-LOBBY.door);
  m.color(0xc4cbc5).rod([LEFT-.152,y-.2,.917],[LEFT-.152,y+h,.917],.084,10);
  for (const a of [.58,2.73]) s.box(steel,LEFT-.131,.917,a,a+.04,.249,.192);
  s.tile(x0,mid,-.2,0,LEFT-start,depth,1.77);
  s.lamp(x0,mid,h,pi/2);
  if (n===1) {
    const lo=y-.2, hi=floorY(ROOF)+LEVEL, c=s.col;
    c.addLine(Float32Array.of(LEFT,WALL,LEFT,inner,END,inner,END,RAIL,start,RAIL,LEFT,RAIL),lo,hi);
    c.addSeg(TURN,mid,start,mid,lo,hi);
    s.box(skirting,(END+start)/2,mid,-.2,0,start-END,depth);
  }
  // 导向小牌固定在扶栏的双立杆上。
  sign(signs,n,LEFT-.004,y+1.988,(inner+WALL)/2,.66,.88,-pi/2);
  for(const up of [false,true]) {
    if(up?n===ROOF:n===1) continue;
    const z=up?hiZ:loZ;
    for (const d of [-.316,.316]) s.box(steel,x0+d,z,0,1.738,.036,.034);
    s.box(trim,x0,z,1.46,1.814,.942,.061);
    sign(signs,up?'上楼  →':'←  下楼',x0,y+1.637,z+(up?-.033:.033),.894,.306,up?pi:0);
  }
  if(n===HOME) sign(signs,'413 – 418  →',LEFT-.005,y+1.347,(inner+WALL)/2,.978,.285,-pi/2);
  if(n===1) sign(signs,'出 口  ↓',LEFT-.005,y+1.347,(inner+WALL)/2,.812,.28,-pi/2);
  const za=(mid+RAIL)/2, zb=(mid+inner)/2;
  if(n<ROOF) {
    floorFlights(n).forEach(f=>flight(m,f));
    s.tile(x1,mid,half-.2,half,TURN-END,depth,1.77);
    s.box(beam,END,mid,half-.47,half+.016,.213,depth);
    s.lamp(x1,mid,h+half,pi/2);
    if(n===ROOF-1) s.box(plaster,x1,mid,h+half,LEVEL+half,TURN-END,depth);
    const y0=y+half+hand;
    m.color(jade).rod([TURN,y0,mid-.093],[TURN,y0,mid+.093],.041);
    balustrade(s,endX,loZ,endX,hiZ,half);
    for(const d of [-.254,.254]) s.box(steel,endX,mid+d,half,half+1.747,.036,.039);
    s.box(trim,endX,mid,half+1.525,half+1.834,.061,.804);
    sign(signs,n+.5,endX+.033,y+half+1.68,mid,.756,.265,pi/2);
  } else {
    s.box(plaster,center,mid,h,LEVEL,length,depth);
    for (const z of [inner,RAIL]) s.box(beam,center,z,h-.168,LEVEL,length+.354,.227);
  }
  if(n>1 && n<ROOF) m.color(jade).rod([start,y+hand,mid-.093],[start,y+hand,mid+.093],.043);
  // 一楼没有下行楼梯，最高层也不能继续往上爬。
  if(n===1 || n===ROOF) {
    const z=n===1?zb:za;
    s.wall(start,z-depth/4,start,z+depth/4);
    s.box(plaster,start-.075,z,0,h,.15,depth/2);
    s.box(trim,start+.017,z,0,2.16,.036,1.07);
    s.box(door,start+.041,z,.012,2.102,.03,.961);
    sign(signs,n===1?'配电间':'天台',start+.059,y+1.585,z,.619,.216,pi/2);
  }
  // 进梯方向画在地坪上，避免悬挂物挡住坡道上的跟随相机。
  for (const z of [za,zb]) {
    if((n===ROOF && z===za) || (n===1 && z===zb)) continue;
    for(const d of [-1,1]) s.box(z===za?jade:trim,start+.551,z+.113*d,.002,.005,.306,.068,-d*.813);
  }
}

// 每层外廊。
function corridor(s:Storey) {
  const {n,m,signs,y}=s;
  // 两侧铺小方砖，主动留出每扇能推开的门洞。门板后是可见的床位和过道。
  function section(a: number, b: number) {
    if (b <= a) return;
    s.tile((a+b)/2,WALL-.07,0,h,b-a,.14);
    s.box(skirting,(a+b)/2,WALL+.009,0,.107,b-a,.018);
    s.wall(a,WALL,b,WALL);
    s.wall(a,WALL-.14,b,WALL-.14);
  }
  let edge=LEFT;
  for (let i=-3;i<=2;i++) {
    const x=i*BAY, id=n*100+i+16;
    if (n===1 && i===-1) {
      section(edge,cx-LOBBY.half);
      edge=cx+LOBBY.half;
      continue;
    }
    if (id!==416 && !NEIGHBOURS.includes(id)) continue;
    section(edge,x-.56);
    edge=x+.56;
    // 门框倒角把斜向前进的角色引入门洞。
    for (const side of [-1,1]) {
      s.wall(x+side*.754,WALL+.102,x+side*LEAF.width/2,LEAF.z,0,2.1);
      s.wall(x+side*.754,WALL,x+side*.754,WALL+.102,0,2.1);
      s.wall(x+side*LEAF.width/2,WALL-.14,x+side*LEAF.width/2,LEAF.z,0,2.1);
    }
    s.tile(x,WALL-.07,2.101,h,1.12,.14);
    s.wall(x-.56,LEAF.z,x+.56,LEAF.z,2.1);
    s.box(steel,x,LEAF.z,0,.014,1.045,.141);
    // 止口压住门缝。关紧时不会透过缝隙看见另一侧的室外背景。
    for(const d of [-.5,.5]) s.box(trim,x+d,LEAF.z+.047,.01,2.08,.044,.029);
    s.box(trim,x,LEAF.z+.047,2.047,2.091,1.046,.029);
  }
  section(edge,RIGHT);
  // 同一块楼板既是本层地面也是下层的天花。
  s.walkway();
  s.box(beam,cx,RAIL-.021,-.61,.014,width,.188);
  s.box(0xc4a26d,cx,RAIL-.021,-.632,-.61,width,.179);
  if(n===ROOF) s.box(plaster,cx,4,h,LEVEL,width,2.23);
  s.box(plaster,cx,RAIL-.063,0,.104,width,.151);
  s.wall(LEFT,RAIL,RIGHT,RAIL);
  for (const a of RAIL_BARS) {
    const r=a>1?.041:.029;
    m.color(mint).rod([LEFT,y+a,RAIL-.064],[RIGHT,y+a,RAIL-.064],r,8);
    for(const x of [LEFT,RIGHT]) m.rod([x,y+a,RAIL-.064],[x,y+a,RAIL+.128],r,8);
  }
  for (let i=-3;i<=2;i++) {
    const x=i*BAY, id=n*100+i+16;
    if(i%2===0) {
      s.box(plaster,x+BAY/2,RAIL-.106,0,h,.388,.416);
      s.barrier(x+BAY/2,RAIL-.106,.388,.416);
      s.box(skirting,x+BAY/2,RAIL-.106,0,.151,.414,.44);
      s.lamp(x,4.021);
    } else {
      // 两根细立杆托住每跨中段的四道浅绿圆管。
      for(const a of [-.072,.072]) {
        const u=x+BAY/2+a;
        m.color(mint).rod([u,y+.1,RAIL-.105],[u,y+1.123,RAIL-.105],.019,7);
        s.box(steel,u,RAIL-.105,.103,.132,.073,.076);
      }
    }
    if(n===1 && (i===-1 || i===0)) continue;
    // 三格深色铝高窗，上沿铰链、下沿窗扣和浅窗台。
    s.box(0x303c40,x,3.058,2.269,2.728,2.75,.059);
    s.box(enamel,x,3.077,2.235,2.27,2.81,.126);
    for (const a of [-.899,0,.899]) {
      const open=(n+i)%4===0 && a<=0;
      s.box(open?0xa7b5ad:0x677c83,x+a,3.089,2.313,2.684,.849,.025);
      s.box(0x303c40,x+a,3.11,2.304,2.33,.857,.036);
      s.box(steel,x+a,3.131,2.302,2.358,.081,.022);
      for (const j of [-.352,.352]) s.box(steel,x+a+j,3.098,2.68,2.702,.1,.035);
    }
    for (const d of [-.543,.543]) {
      s.box(steel,x+d,2.972,0,2.117,.059,.201);
      s.box(0x6a7a7b,x+d,3.063,.005,2.08,.025,.03);
    }
    s.box(steel,x,2.972,2.077,2.218,1.142,.202);
    if(id!==416 && !NEIGHBOURS.includes(id)) {
      s.box(0x525d60,x,3.061,0,2.096,1.065,.059);
      s.box((n+i)%3?door:0xacbcb8,x,3.101,.012,2.073,1.03,.047);
      s.box(trim,x+.421,3.14,.899,1.067,.078,.042);
      m.color(steel).rod([x+.421,y+.994,3.14],[x+.421,y+.994,3.221],.024,7);
      m.rod([x+.423,y+.994,3.221],[x+.284,y+.994,3.221],.021,7);
      for(let j=0;j<6;j++) s.box(skirting,x,3.131,.168+.047*j,.193+.047*j,.699,.024);
    } else if (id===416) {
      // 门牌和门套固定在墙上，开门时只旋转门扇。
      s.box(red,x+.704,3.068,1.266,1.444,.109,.061);
      s.box(enamel,x+.704,3.104,1.32,1.368,.061,.012);
      s.box(0x64625a,x,3.406,.001,.011,.953,.561);
      for(let j=0;j<7;j++) s.box(0x968568,x,3.181+j*.074,.011,.014,.889,.04);
    }
    if (id!==416 && (n+i)%3===0) {
      s.box((n+i)%2?0x526c69:0x9a7256,x,3.352,.001,.009,.813,.49);
      for (const d of [-.34,.34]) s.box(0xb7a586,x+d,3.352,.009,.012,.038,.47);
    }
    s.box(trim,x,3.09,2.055,2.233,.492,.049);
    sign(signs,id,x,y+2.144,3.117,.461,.159);
  }

  const f=n===1?-6.942:-2.071;
  s.box(0xae3531,f,3.149,.445,1.464,.748,.218);
  s.box(0x832b27,f,3.269,.501,1.411,.678,.026);
  sign(signs,'消火栓',f,y+1.021,3.286,.536,.19);
  s.barrier(f,3.161,.778,.294,1.463);
  s.wall(RIGHT,WALL,RIGHT,RAIL);
  s.box(plaster,RIGHT+.085,4.058,0,h,.17,2.158);
  s.box(trim,RIGHT-.036,4.066,0,2.169,.072,1.142);
  s.box(door,RIGHT-.086,4.066,.015,2.117,.066,1.046);
  for(let j=0;j<8;j++) s.box(steel,RIGHT-.126,4.066,.164+j*.056,.204+j*.056,.029,.736);
  s.box(trim,RIGHT-.141,3.666,.958,1.003,.105,.147);
  sign(signs,'公共卫生间',RIGHT-.133,y+1.674,4.066,.796,.271,-pi/2);
  // 面朝外廊的楼层标和引导牌。在四楼转身即可看见 416 所在的房号区间。
  const x=LEFT+.356;
  s.box(trim,x,4.028,2.629,2.978,.052,1.33);
  for (const z of [3.512,4.541]) s.box(steel,x,z,2.978,h,.017,.017);
  sign(signs,'↑  楼梯',x+.029,y+2.803,4.028,1.302,.322,pi/2);
  if(n===HOME || n===1) sign(signs,n===HOME?'↑  416':'←  出口',x-.029,y+2.803,4.028,1.302,.322,-pi/2);
}

function lobby(s:Storey) {
  const {y,m,signs}=s, z=LOBBY.door, d=WALL-.14-z, a=cx-LOBBY.half, b=cx+LOBBY.half;
  s.tile(cx,z+d/2,-.2,0,2*LOBBY.half,d,2.24);
  s.box(plaster,cx,z+d/2,h,LEVEL,2*LOBBY.half,d);
  for(const x of [a-.085,b+.085]) {
    s.tile(x,z+d/2,0,1.31,.17,d);
    s.box(plaster,x,z+d/2,1.31,h,.17,d);
    s.box(jade,x,z+d/2,1.272,1.336,.199,d);
    s.box(skirting,x,z+d/2,0,.116,.207,d);
    s.wall(x<cx?a:b,z,x<cx?a:b,WALL);
    for(const off of [1.69,5.719]) s.lamp((x+cx)/2,z+off,h,pi/2);
  }
  // 刷卡大门与门厅地垫
  s.wall(a,z,b,z);
  // 入口留出通透的铝框玻璃窗。双扇门、横向磨砂带和门外雨篷共用外景的朝向。
  s.box(plaster,cx,z-.071,2.67,h,b-a,.142);
  for (const dir of [-1,1]) {
    s.box(plaster,cx+dir*2.725,z-.071,0,2.67,1.75,.142);
    s.box(trim,cx+dir*1.815,z+.035,0,2.67,.106,.096);
    s.box(trim,cx+dir*1.134,z+.035,0,2.67,.071,.096);
    s.box(plaster,cx+dir*2.24,z-1.361,-.21,2.77,.392,.392);
    s.box(skirting,cx+dir*2.24,z-1.361,-.21,.391,.411,.411);
  }
  s.box(trim,cx,z+.035,0,2.67,.071,.096);
  for (const [base,top] of [[0,.361],[2.152,2.236],[2.571,2.672]]) s.box(trim,cx,z+.035,base,top,3.724,.096);
  s.box(plaster,cx,z-1.061,2.734,2.998,5.526,2.143);
  s.box(0xb4b2a8,cx,z-1.065,-.211,0,4.823,2.16);
  s.box(0x9e9f98,cx,z-2.304,-.211,-.101,4.838,.32);
  s.box(0xaead9f,cx,z-4.882,-.21,-.167,3.567,4.892);
  s.glass.box(cx,z+.033,y+.349,y+2.597,3.587,.013);
  for(const dir of [-1,1]) {
    const x=cx+dir*.568;
    for(const q of [x,cx+dir*1.47]) {
      const w=q===x?1.07:.604;
      s.box(enamel,q,z+.101,.988,1.082,w,.032);
      s.box(red,q,z+.108,.975,1.009,w,.032);
    }
    const px=cx+dir*.175;
    for(const v of [.853,1.381]) m.color(steel).rod([px,y+v,z+.098],[px,y+v,z+.197],.017);
    m.color(0xc8b388).rod([px,y+.759,z+.196],[px,y+1.478,z+.196],.026);
  }
  s.box(0x444c4e,cx,z+.711,.002,.014,2.701,1.267);
  for(let j=-7;j<=7;j++) s.box(0x616866,cx,z+.711+.075*j,.014,.017,2.594,.043);
  sign(signs,'出 口  ↓',cx,y+2.43,z+.116,1.035,.311);
  s.box(trim,cx+2.09,z+.051,1.162,1.469,.195,.102);
  s.box(0x88cdb2,cx+2.09,z+.111,1.35,1.421,.13,.022);
  sign(signs,'请刷卡',cx+2.09,y+1.588,z+.023,.409,.145);

  // 入楼视线正前方留出通往天井的敞口，两边收成方柱和过梁。
  for(const x of [a+.324,b-.324]) {
    s.box(plaster,x,WALL-.27,0,h,.65,.54);
    s.box(skirting,x,WALL-.27,0,.132,.674,.569);
    s.barrier(x,WALL-.27,.664,.555);
  }
  s.box(plaster,cx,WALL-.27,2.326,h,b-a,.54);
  s.box(jade,cx,WALL-.552,2.318,2.399,b-a,.032);
  sign(signs,'东区五栋',cx,y+2.739,WALL-.548,1.694,.509,pi);
  sign(signs,'楼梯  →',cx-2.136,y+2.747,WALL-.549,1.569,.458,pi);
  sign(signs,1,b-.321,y+1.666,WALL-.549,.474,.632,pi);
  sign(signs,'出 口  ↓',cx,y+2.695,WALL+.011,1.384,.444);

  // 值班室的玻璃推窗、柜台、登记簿和钥匙格。
  const cz=-.718;
  s.box(trim,b-.064,cz,.922,2.462,.14,3.516);
  for(let i=-1;i<=1;i++) s.box(0x779098,b-.15,cz+1.139*i,.99,2.4,.036,1.067);
  s.box(steel,b-.178,cz,2.061,2.107,.037,3.433);
  s.box(0xc7b591,b-.266,cz,.884,.956,.566,3.624);
  s.box(0x586463,b-.266,cz,.839,.883,.562,3.562);
  s.box(red,b-.36,cz-.39,.959,.994,.301,.436);
  s.box(enamel,b-.36,cz-.408,.994,1.008,.286,.399);
  s.box(trim,b-.396,cz-.422,1.008,1.02,.014,.179,.2);
  s.barrier(b-.266,cz,.566,3.624,1.28);
  sign(signs,'值 班 室',b-.022,y+2.697,cz,1.115,.326,-pi/2);
  s.box(0x7e7365,b-.212,cz+1.109,1.126,1.91,.092,.904);
  for(let i=0;i<4;i++) for(let j=0;j<4;j++) {
    const zz=cz+.79+i*.211,base=1.174+j*.182;
    s.box(0xc9b99a,b-.266,zz,base,base+.151,.025,.189);
    s.box(trim,b-.29,zz,base+.08,base+.105,.023,.069);
  }
  // 带玻璃罩的公告栏和各色通知
  s.box(trim,a+.067,cz,.828,2.367,.14,3.65);
  s.box(0x396a67,a+.145,cz,.882,2.315,.03,3.54);
  for(let i=0;i<6;i++) {
    const zz=cz+(i-2.5)*.538,t=1.182+.08*Math.cos(i*3);
    s.box([0xefeada,0xe4d9bc,0xd6e8e7][i%3],a+.164,zz,t,t+.752,.01,.466);
    s.box(i%2?trim:red,a+.172,zz,t+.6,t+.647,.011,.353);
    for(let j=0;j<6;j++) s.box(0x9e998d,a+.172,zz,t+.132+j*.067,t+.144+j*.067,.01,j===5?.249:.356);
  }
  sign(signs,'公告栏',a+.174,y+2.139,cz,.911,.258,pi/2);
  for(const x of [a+.866,b-.866]) {
    const zz=1.809;
    m.color(0xa66042).rod([x,y,zz],[x,y+.427,zz],.187,12,.257);
    m.color(0x574634).disc(x,zz,.241,y+.429,1,12);
    for (let j=0;j<14;j++) {
      const angle=j*2.4, dx=Math.cos(angle), dz=Math.sin(angle), v=.551+j%4*.126;
      const tip=[x+dx*.318,y+v+.21,zz+dz*.318];
      m.color([0x478053,0x65975d,0x315f44][j%3]).rod([x,y+.405,zz],tip,.066,5,.008);
    }
    s.barrier(x,zz,.501,.501,1.28);
  }
}

// 门轴在左门框，门扇及两侧执手沿局部 +x 排列，由渲染器绕门轴转动。
export function roomDoor() {
  const m=new ColoredMesher(), {width:w,height}=LEAF;
  m.color(door).box(w/2,0,.009,height,w,.063,0,1,true);
  for (const d of [-1,1]) {
    m.color(0x778c90).box(w/2,d*.034,.115,.529,.759,.011);
    for(let j=0;j<8;j++) m.color(0xbeccca).box(w/2,d*.041,.139+j*.046,.17+j*.046,.722,.018);
    m.color(trim).box(w-.112,d*.043,.852,1.105,.087,.027);
    m.color(steel).rod([w-.112,.992,d*.049],[w-.112,.992,d*.109],.026);
    m.color(steel).rod([w-.112,.992,d*.11],[w-.279,.992,d*.11],.021);
    m.color(0x273335).rod([w/2,1.566,0],[w/2,1.566,d*.045],.017);
    m.color(trim).box(w/2,d*.045,1.558,1.575,.018,.004);
  }
  for (const v of [.224,1.751]) m.color(steel).rod([0,v,0],[0,v+.139,0],.027);
  return m;
}

export function buildLevels(col:EastDorm) {
  return Array.from({length:ROOF},(_,i)=>{
    const s=new Storey(i+1,col);
    corridor(s);
    stairs(s);
    if(i===0) lobby(s);
    return s;
  });
}

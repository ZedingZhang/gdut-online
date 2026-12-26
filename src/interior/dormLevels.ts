// 东五靠近 416 的一翼。每层按材质合批，整层平台和半层平台与物理共用同一套尺寸。
import { ColoredMesher, Mesher } from '../world/geo';
import { BAY } from '../world/dormPlan';
import { PIPE, railRadius, RAIL_BARS } from '../world/dorms';
import type { Flight } from '../world/campus';
import {
  type EastDorm, END, floorFlights, floorY, HOME, LEAF, LEFT, LEVEL, LOBBY, RAIL, RIGHT, ROOF, STAIRS, TURN, WALL,
} from './eastDorm';
import { sign } from './dormSigns';

const trim=0x465659, enamel=0xdce3db, jade=0x327067, plaster=0xece8dc, skirting=0x818b88;
const steel=0x98a5a3, door=0x9bb1b5, brass=0xd29a4f, red=0xa13238;
const h=LEVEL-.2, width=RIGHT-LEFT, cx=LOBBY.x, pi=Math.PI;
const {start,inner,mid}=STAIRS;

class Storey {
  readonly m=new ColoredMesher();
  readonly tiles=new Mesher();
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
    this.tiles.box(x,z,this.y+a,this.y+b,w,d,0,scale,true);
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
  // 中间双扶手在半层接成 U 形，靠墙一侧为连续的靠墙扶手。
  for (const side of [-1,1]) {
    const rail=z+side*(f.half-.092), center=Math.abs(rail-mid)<.16;
    const from=[a,f.start+1.014,rail],to=[b,f.start+f.rise+1.014,rail];
    const face=z+side*f.half;
    if(center) {
      // 侧面封边连接连续的梯板底面与一级级踏步，避免从相邻一跑看到锯齿状空洞。
      const edge=face+side*.002;
      const strip=[[a,lower,edge],[b,upper,edge],[b,f.start+f.rise,edge],[a,f.start,edge]];
      if(side*dx<0) strip.reverse();
      m.color(0xb9b9ae).quad(strip[0],strip[1],strip[2],strip[3],[0,0,side]);
    } else {
      // 楼梯间的浅绿墙裙沿斜向延伸，与两端平台收口齐平。
      const edge=face-side*.012;
      for(const [base,height,color] of [[0,1.047,0xb1c8be],[1.043,1.087,jade]]) {
        const band=[[a,f.start+base,edge],[b,f.start+f.rise+base,edge],
          [b,f.start+f.rise+height,edge],[a,f.start+height,edge]];
        if(side*dx>0) band.reverse();
        m.color(color).quad(band[0],band[1],band[2],band[3],[0,0,-side]);
      }
      for(const [x,v] of [from,to]) m.color(steel).rod([x,v,rail],[x,v,face],.042,9);
    }
    m.color(center?jade:steel).rod(from,to,.042,9);
    if(center) m.color(steel).rod([a,f.start+.49,rail],[b,f.start+f.rise+.49,rail],.019,7);
    for(let i=0;i<=f.steps;i+=center?2:5) {
      const x=a+dx*i,y=f.start+rise*i;
      m.color(trim).rod([x,y+1.012,rail],center?[x,y,rail]:[x,y+.946,rail+side*.099],center?.024:.018,7);
    }
  }
}

function stairs(s:Storey) {
  const {n,y,m,signs}=s, center=(END+LEFT)/2, length=LEFT-END, depth=RAIL-inner;
  const x0=(start+LEFT)/2, x1=(END+TURN)/2, half=LEVEL/2;
  // 两边及尽头的墙围合楼梯井，整层平台只向本层外廊开口。
  for(const z of [inner-.08,RAIL+.08]) {
    s.box(plaster,center,z,0,LEVEL,length,.16);
    s.box(0xb1c8be,x0,z+(z<mid?.087:-.087),0,1.047,LEFT-start,.018);
    s.box(jade,x0,z+(z<mid?.087:-.087),1.043,1.087,LEFT-start,.021);
  }
  s.box(plaster,END-.08,mid,0,LEVEL,.16,depth+.32);
  s.box(plaster,LEFT+.07,(inner+WALL)/2,0,h,.14,WALL-inner);
  s.tile(x0,mid,-.2,0,LEFT-start,depth,1.77);
  s.lamp(x0,mid,h,pi/2);
  if (n===1) {
    const lo=y-.2, hi=floorY(ROOF)+LEVEL, c=s.col;
    c.addLine(Float32Array.of(LEFT,WALL,LEFT,inner,END,inner,END,RAIL,start,RAIL,LEFT,RAIL),lo,hi);
    c.addSeg(TURN,mid,start,mid,lo,hi);
    s.box(skirting,(END+start)/2,mid,-.2,0,start-END,depth);
  }
  // 楼层编号在上完下半跑、沿梯向上看和走出走廊时均可见。
  sign(signs,n,LEFT-.004,y+1.988,(inner+WALL)/2,.66,.88,-pi/2);
  if(n>1) sign(signs,'←  下楼',x0,y+1.637,inner+.014,.894,.306);
  if(n<ROOF) sign(signs,'上楼  →',x0,y+1.637,RAIL-.014,.894,.306,pi);
  if(n===HOME) sign(signs,'413 – 418  →',LEFT-.005,y+1.347,(inner+WALL)/2,.978,.285,-pi/2);
  if(n===1) sign(signs,'出 口  ↓',LEFT-.005,y+1.347,(inner+WALL)/2,.812,.28,-pi/2);
  const za=(mid+RAIL)/2, zb=(mid+inner)/2;
  if(n<ROOF) {
    const pair=floorFlights(n);
    pair.forEach(f=>flight(m,f));
    s.tile(x1,mid,half-.2,half,TURN-END,depth,1.77);
    s.lamp(x1,mid,h+half,pi/2);
    if(n===ROOF-1) s.box(plaster,x1,mid,h+half,LEVEL+half,TURN-END,depth);
    for(const z of [inner+.011,RAIL-.011]) {
      s.box(0xb1c8be,x1,z,half,half+1.047,TURN-END,.022);
      s.box(jade,x1,z,half+1.043,half+1.087,TURN-END,.024);
    }
    const y0=y+half+1.014;
    m.color(jade).rod([TURN,y0,mid-.093],[TURN,y0,mid+.093],.043);
    // 楼梯间尽头是带铝框和防护栏的磨砂采光窗。
    s.box(trim,END+.034,mid,half+.743,half+2.687,.078,2.711);
    for (const z of [mid-.865,mid,mid+.865]) {
      s.box(0xc2dce0,END+.079,z,half+.818,half+2.613,.017,.8);
      s.box(steel,END+.093,z,half+2.14,half+2.185,.025,.807);
    }
    s.box(enamel,END+.06,mid,half+.685,half+.752,.217,2.874);
    for(const a of [.872,1.073]) m.color(trim).rod([END+.15,y+half+a,mid-1.36],[END+.15,y+half+a,mid+1.36],.021);
    for(const d of [-1.315,0,1.315]) s.box(trim,END+.15,mid+d,half+.735,half+1.094,.033,.033);
    // 半层平台同时标出两层，避免下楼时把折返点误认成整层。
    sign(signs,n+.5,END+.107,y+half+1.68,mid,.756,.265,pi/2);
  } else {
    s.box(plaster,center,mid,h,LEVEL,length,depth);
  }
  if(n>1 && n<ROOF) m.color(jade).rod([start,y+1.014,mid-.093],[start,y+1.014,mid+.093],.043);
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

// 每层外廊。只在一楼门厅和四楼 416 切开墙体，其他门有实体门板。
function corridor(s:Storey) {
  const {n,m,signs,y}=s;
  const gap=n===1?LOBBY.half:n===HOME?.56:0;
  const anchor=n===1?cx:0;
  const sections=gap?[[LEFT,anchor-gap],[anchor+gap,RIGHT]]:[[LEFT,RIGHT]];
  for(const [a,b] of sections) {
    s.tile((a+b)/2,WALL-.07,0,h,b-a,.14);
    s.box(skirting,(a+b)/2,WALL+.009,0,.107,b-a,.018);
    if(n===HOME) {
      // 门框外沿略作倒角，斜着进门时碰撞法线把角色引向门洞，不在直角处原地打滑。
      const side=a===LEFT?-1:1;
      s.wall(side*.754,WALL+.102,side*LEAF.width/2,LEAF.z,0,2.1);
      s.wall(side*.754,WALL,side*.754,WALL+.102,0,2.1);
      s.wall(side*.754,WALL,a===LEFT?a:b,WALL);
      s.wall(side*LEAF.width/2,WALL,side*.754,WALL,2.1);
    } else s.wall(a,WALL,b,WALL);
    if(gap) s.wall(a,WALL-.14,b,WALL-.14);
  }
  if(n===HOME) {
    s.box(plaster,0,2.97,2.101,h,1.12,.14);
    s.wall(-.56,LEAF.z,.56,LEAF.z,2.1);
    s.box(steel,0,LEAF.z,0,.014,1.045,.141);
  }
  // 同一块楼板既是本层地面也是下层的天花。
  s.tile(cx,(WALL+RAIL)/2-.07,-.2,0,width,RAIL-WALL+.14,1.68);
  s.box(0xd6b174,cx,RAIL-.027,-.341,-.016,width,.139);
  if(n===ROOF) s.box(plaster,cx,4,h,LEVEL,width,2.23);
  s.box(plaster,cx,RAIL-.063,0,.104,width,.151);
  s.wall(LEFT,RAIL,RIGHT,RAIL);
  for (const a of RAIL_BARS) m.color(PIPE).rod([LEFT,y+a,RAIL-.064],[RIGHT,y+a,RAIL-.064],railRadius(a));
  for (let i=-3;i<=2;i++) {
    const x=i*BAY, id=n*100+i+16;
    if(i%2===0) {
      s.box(plaster,x+BAY/2,RAIL-.106,0,h,.388,.416);
      s.barrier(x+BAY/2,RAIL-.106,.388,.416);
      s.lamp(x,4.021);
    }
    if(n===1 && (i===-1 || i===0)) continue;
    s.box(trim,x,3.061,2.289,2.752,2.8,.069);
    for (const a of [-.91,0,.91]) s.box((n+i)%4===0?0x99a699:0x647881,x+a,3.094,2.332,2.707,.854,.038);
    for (const d of [-.543,.543]) s.box(steel,x+d,2.972,0,2.117,.059,.201);
    s.box(steel,x,2.972,2.077,2.218,1.142,.202);
    if(id!==416) {
      s.box(0x525d60,x,3.061,0,2.096,1.065,.059);
      s.box((n+i)%3?door:0xacbcb8,x,3.101,.012,2.073,1.03,.047);
      s.box(trim,x+.421,3.14,.932,1.067,.078,.042);
      s.box(steel,x+.368,3.183,.977,1.013,.173,.057);
      for(let j=0;j<6;j++) s.box(skirting,x,3.131,.168+.047*j,.193+.047*j,.699,.024);
    } else {
      // 门牌和门套固定在墙上，开门时只旋转门扇。
      s.box(red,x+.704,3.068,1.266,1.444,.109,.061);
      s.box(enamel,x+.704,3.104,1.32,1.368,.061,.012);
      s.box(0x64625a,x,3.406,.001,.011,.953,.561);
      for(let j=0;j<7;j++) s.box(0x968568,x,3.181+j*.074,.011,.014,.889,.04);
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
  s.box(trim,x,4.028,2.294,2.669,.052,1.33);
  for (const z of [3.512,4.541]) s.box(steel,x,z,2.663,h,.017,.017);
  sign(signs,'↑  楼梯',x+.029,y+2.481,4.028,1.302,.349,pi/2);
  if(n===HOME || n===1) sign(signs,n===HOME?'↑  416':'←  出口',x-.029,y+2.481,4.028,1.302,.349,-pi/2);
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

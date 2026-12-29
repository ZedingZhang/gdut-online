// 大学城生活东区四人间。进门朝 -z，左手靠阳台是主角的床位。
// 走道、梯口、坐姿和互动点共享同一组坐标，避免调整家具后提示留在原处。
import { Mesher } from '../world/geo';
import { PIPE, railRadius, RAIL_BARS } from '../world/dorms';
import type { Rng } from '../util/math';
import type { Kit, RoomSpot, Seat } from './room';
import { DormParts, eastStorage, loft } from './dormFurniture';
import { atrium, westGallery } from './dormGallery';
import { type EastDorm, LEAF, LOBBY } from './eastDorm';
import { buildLevels } from './dormLevels';
import { print } from './dormArt';
import { PHOTOS, shared, string } from './dormClutter';

const half=1.86, entrance=2.9, partition=-2.7, edge=-4.68;
const plaster=0xf3f1e9, black=0x373938, steel=0xabb8bf, white=0xf1f3f1;
const jambL=-.37, jambR=.79;
// 低矮家具不作为可落脚地面。碰撞上沿超过跳跃顶点加上角色 35 厘米的跨步余量。
const minBarrier=1.24;
export const MIRROR = {x:-1.807,y:1.579,z:-3.985,w:.583,h:.608};

function shell(p:DormParts, H:number) {
  const {k,tubes,wood}=p;
  const floor = new Mesher();
  floor.box(0,.1,-.06,0,half*2,entrance-partition,0,2.24);
  floor.box(0,(edge+partition)/2,-.06,0,half*2,partition-edge,0,1.32);
  k.col.addLine(Float32Array.of(-half,entrance,-half,edge,half,edge,half,entrance),0,H);
  for (const s of [-1,1]) {
    k.box(s*(half+.07),.1,0,H,.14,entrance-partition,plaster);
    k.box(s*(half-.006),.1,0,.1,.012,entrance-partition,0xc2b9ab);
    p.tiles.box(s*(half+.07),(edge+partition)/2,0,H,.14,partition-edge,0,.29,true);
  }
  k.box(0,(entrance+edge)/2,H,H+.12,2*half+.22,entrance-edge,plaster);
  // 上层楼板挡住日光，墙顶不漏光
  k.box(0,(entrance+edge)/2,H+.14,H+.18,2*half+.26,entrance-edge,plaster);
  // 走廊侧整排高窗，灰白铁门和寝室值日表。
  k.box(0,2.861,2.269,2.728,2.75,.076,black);
  for(const x of [-.899,0,.899]) {
    k.box(x,2.816,2.313,2.684,.849,.034,0xb8c6c5);
    k.box(x,2.796,2.304,2.33,.857,.032,black);
    k.box(x,2.763,2.291,2.372,.033,.042,steel);
    for(const d of [-.352,.352]) k.box(x+d,2.802,2.679,2.704,.1,.049,steel);
  }
  print(p.paper,'duty',.904,1.56,2.887,.478,.56,Math.PI);
  print(p.paper,'motto',-1.131,1.585,2.887,.42,.535,Math.PI);
  for (const x of [.603,.705]) {
    k.box(x,2.876,1.21,1.3,.088,.03,white);
    k.box(x,2.851,1.229,1.285,.038,.023,0xd3d7d3);
  }
  // 进门的换鞋架、行李箱和饮水机，给门口留出转身空间。
  for (const y of [.05,.263,.47]) wood.color(0xc59866).box(-1.172,2.655,y,y+.023,1.08,.361,0,1,true);
  for (const x of [-1.69,-.656]) k.box(x,2.655,.003,.471,.028,.352,0x616a6a);
  for (let i=0;i<3;i++) for (const s of [-1,1]) {
    const x=-1.506+i*.331+s*.064;
    p.cushion(x,.092,2.647,.114,.038,.275,0xf3ede0);
    p.cushion(x,.137,2.672,.111,.083,.208,[0x374455,0x933847,0x778477][i]);
    k.box(x,2.625,.169,.178,.071,.03,white);
  }
  k.solid(-1.17,2.658,1.08,.385,minBarrier);
  k.box(1.491,2.6,0,.83,.318,.335,white);
  k.box(1.491,2.426,.409,.708,.269,.027,0x697781);
  for(const s of [-1,1]) k.box(1.491+s*.068,2.385,.608,.656,.036,.059,s>0?0xce554d:0x527bae);
  p.steel.color(0x71abc5).rod([1.491,.85,2.6],[1.491,1.174,2.6],.136,16);
  for (const y of [.826,.88,1.138,1.174]) p.tube(0x82b6cd,.141,[1.491,y,2.6],[1.491,y+.018,2.6]);
  p.steel.color(0x82b6cd).disc(1.491,2.6,.14,1.192,1,16);
  p.cushion(.949,.349,2.686,.452,.599,.239,0x476476);
  for (const x of [.798,1.1]) {
    k.box(x,2.689,.014,.074,.043,.061,black);
    k.box(x,2.563,.107,.593,.017,.015,0x365266);
    k.box(x,2.68,.61,.78,.02,.03,steel);
  }
  k.box(.949,2.68,.769,.799,.334,.044,black);
  k.solid(1.236,2.665,1.09,.47,minBarrier);
  for (const z of [-1.43,1.43]) {
    k.box(0,z,H-.055,H,.198,1.156,0xb8bfbc);
    for (const x of [-.046,.046]) tubes.box(x,z,H-.088,H-.053,.038,1.075,0,1,true);
  }
  return floor;
}

function balconyDoor(p: DormParts,H:number) {
  const {k,glass}=p, z=partition;
  // 黑铝窗，门扇向外折靠窗侧，玻璃通透，窗台本身挡住人物和相机。
  k.box(0,z,2.48,H,half*2,.15,plaster);
  k.box(1.325,z,0,2.48,1.07,.15,plaster);
  k.box(-1.729,z,0,2.48,.262,.15,plaster);
  k.box(-.984,z,0,.857,1.228,.15,plaster);
  k.box(-.984,z,.838,.883,1.24,.242,0xdadbd5);
  for (const x of [-1.58,jambL,jambR]) k.box(x,z,x<-1?.85:0,2.496,.058,.132,black);
  for (const y of [2.039,2.451]) k.box(-.395,z,y,y+.058,2.421,.125,black);
  k.box(-.978,z,.88,.932,1.23,.114,black);
  k.box(-.99,z,.914,2.06,.04,.08,black);
  k.box(.21,z,0,.014,1.122,.121,black);
  glass.box(-.98,z,.924,2.05,1.175,.01);
  glass.box(-.397,z,2.088,2.458,2.303,.01);
  for (const x of [-1.452,-.386]) k.box(x,-2.82,0,2.048,.044,.052,black);
  k.box(-.919,-2.82,.023,.896,1.066,.05,black);
  k.box(-.919,-2.82,1.994,2.048,1.066,.05,black);
  glass.box(-.919,-2.82,.895,2,1.061,.014);
  k.box(-1.378,-2.88,.926,.948,.126,.064,steel);
  k.col.addLine(Float32Array.of(-half,z+.08,jambL+.029,z+.08,jambL+.029,z-.098,-half,z-.098),0,H);
  k.col.addLine(Float32Array.of(half,z+.08,jambR-.029,z+.08,jambR-.029,z-.09,half,z-.09),0,H);
  k.col.addLine(Float32Array.of(jambL,z,jambR,z),2.04,H);
  p.tube(steel,.014,[-1.684,2.524,-2.555],[-.315,2.524,-2.555]);
  p.curtain(-1.422,-2.548,.381,2.524,.446,0x4b7697,false);
  // 梁下分体空调，百叶、回风缝、插座和穿墙管。
  k.box(0,-2.528,2.618,2.956,1.03,.213,white);
  k.box(0,-2.407,2.711,2.937,1.022,.055,0xf3f6f5);
  k.box(0,-2.414,2.644,2.703,.902,.034,0x414b53);
  for(const y of [2.647,2.671]) k.box(0,-2.379,y,y+.008,.877,.059,0xc4cdcb);
  for(let i=0;i<8;i++) k.box(.336+i*.012,-2.376,2.754,2.827,.011,.01,i<4?0x8db397:0x5f909c);
  p.tube(0xd4d2c7,.04,[.47,2.685,-2.513],[.736,2.58,-2.492],[1.028,2.58,-2.652]);
  k.box(-.694,-2.595,2.673,2.77,.1,.074,white);
  p.tube(0x9da5a4,.008,[-.694,2.71,-2.554],[-.69,2.525,-2.53],[-.51,2.641,-2.531]);
}

/** 杯子和桶口沿的截面从外侧转入内侧，俯视时能看到内壁和底。 */
function vessel(p:DormParts, x:number, z:number, y:number, h:number, radius:number, color:number) {
  const m=p.steel.color(color), count=radius>.1 ? 18 : 12;
  // 相对半径、离底高度、径向法线和垂直法线
  const rim=radius*.063;
  const profile=[[.77,0,1,0],[1,h-rim,1,0],[1.04,h,1,0],[1,h+rim*.27,0,1],
    [.953,h,0,1],[.95,h-rim,-1,0],[.74,rim,-1,0]];
  for(const [i,[r,dy,n,ny]] of profile.entries()) {
    const base=m.count;
    for(let j=0;j<count;j++) {
      const a=j*2*Math.PI/count, dx=Math.cos(a), dz=Math.sin(a);
      const b=m.v(x+dx*r*radius,y+dy,z+dz*r*radius,n*dx,ny,n*dz,j/count,dy);
      const c=base+(j+1)%count;
      if(i) m.idx.push(b-count,b,c-count,c-count,b,c);
    }
  }
  m.disc(x,z,.741*radius,y+rim,1,count);
}

function bucket(p:DormParts, x:number, z:number, color:number, h:number) {
  vessel(p,x,z,.004,h,.173,color);
  const arc=Array.from({length:13},(_,i)=>{
    const a=i*Math.PI/12;
    return [x+.167*Math.sin(a),h-.03-.077*Math.sin(a),z+.174*Math.cos(a)];
  });
  p.tube(steel,.005,...arc);
  p.tube(white,.011,...arc.slice(5,8));
}

function washstand(p:DormParts,H:number) {
  const {k,tiles:t,steel:m}=p, blue=0x3386b0;
  // 东区实拍的砌筑长池，前后挡水沿、下部支腿与两个排水孔。
  const tile=(x:number,z:number,y0:number,y1:number,w:number,d:number)=>t.box(x,z,y0,y1,w,d,0,.29,true);
  for (const z of [-3.074,-4.479]) tile(-1.46,z,0,.849,.8,.116);
  tile(-1.451,-3.776,.516,.59,.818,1.29);
  tile(-1.098,-3.776,.52,.849,.112,1.292);
  tile(-1.756,-3.776,.58,.844,.208,1.292);
  for (const z of [-3.442,-4.13]) {
    m.color(0x738087).disc(-1.416,z,.037,.591);
    p.tube(0xd0cfc1,.032,[-1.416,.52,z],[-1.416,.459,z],[-1.458,.418,z],[-1.775,.418,z]);
    p.tube(white,.04,[-1.416,.512,z],[-1.416,.475,z]);
    p.tube(blue,.019,[-1.701,.84,z],[-1.701,1.041,z]);
    p.tube(steel,.021,[-1.701,1.03,z],[-1.55,1.03,z],[-1.529,1.013,z],[-1.529,.974,z]);
    p.tube(steel,.014,[-1.664,1.03,z],[-1.664,1.093,z]);
    p.tube(steel,.012,[-1.664,1.09,z-.055],[-1.664,1.09,z+.055]);
  }
  p.tube(0xd0cfc1,.041,[-1.764,.419,-4.13],[-1.764,.419,-3.08],[-1.76,.376,-2.92]);
  bucket(p,-1.286,-3.423,0x6295b6,.311);
  bucket(p,-1.316,-4.105,0xdd9184,.267);
  for(const [x,r,c] of [[-1.746,.047,0xe9dfc2],[-1.636,.02,blue]]) {
    p.tube(c,r,[x,.01,-2.916],[x,H,-2.916]);
    for (let i=0;i<3;i++) p.tube(steel,r+.005,[x,.68+i,-2.916],[x,.71+i,-2.916]);
  }
  // 浅色镜框和冷色镜面，沿窗台排开的洗漱杯、牙刷和泵瓶。
  k.box(-1.839,-3.985,1.254,1.906,.038,.625,steel);
  m.color(0x9cb7b8).box(MIRROR.x-.009,MIRROR.z,MIRROR.y-MIRROR.h/2,MIRROR.y+MIRROR.h/2,.012,MIRROR.w);
  for(let i=0;i<4;i++) {
    const z=-3.052-i*.083;
    vessel(p,-1.714,z,.844,.105,.038,[0xa65652,0x638b91,0xe7ae51,0x7983b8][i]);
    p.tube(white,.006,[-1.714,.876,z],[-1.67,.999,z+.021]);
    k.box(-1.663,z+.021,.984,1.014,.016,.009,0x65aacf);
  }
  for (const z of [-4.445,-4.351]) {
    k.box(-1.73,z,.85,1,.084,.071,z< -4.4?0xe4be82:0x88a991);
    k.box(-1.73,z,1,1.036,.026,.024,white);
    k.box(-1.713,z,1.033,1.044,.067,.016,white);
  }
  k.col.addRing(Float32Array.of(-half,-2.92,-1.04,-2.92,-1.04,-4.541,-half,-4.541),0,minBarrier);
}

function shower(p: DormParts,H:number,east:boolean) {
  const {k,tiles:t}=p;
  t.box(1.344,-4.61,0,H,1.04,.143,0,.31,true);
  t.box(.87,-4.249,0,H,.132,.611,0,.31,true);
  t.box(.87,-2.878,0,H,.132,.251,0,.31,true);
  t.box(.87,-3.478,2.103,H,.132,.964,0,.31,true);
  // 门洞保留 90 cm 左右的净宽。隔断向里收在靠窗的一侧。
  for(const z of [-3.009,-3.944]) k.box(.867,z,0,2.117,.152,.044,steel);
  k.box(.867,-3.474,2.062,2.113,.159,.963,steel);
  for (let i=0;i<5;i++) k.box(1.028+i*.164,-3.985,.03,2.043,.16,.046,0xc9d5d2);
  k.box(1.685,-3.93,.853,.922,.065,.104,steel);
  k.col.addRing(Float32Array.of(.795,-3.912,half,-3.912,half,edge,.795,edge),0,H);
  k.col.addRing(Float32Array.of(.795,partition,.795,-3.032,.946,-3.032,.946,partition),0,H);
  k.col.addLine(Float32Array.of(.86,-3.032,.86,-3.912),2.063,H);
  // 墙面支座、手持花洒、自然垂下的软管。
  p.tube(steel,.018,[1.788,1.122,-3.55],[1.788,2.028,-3.55]);
  for (const y of [1.122,2.028]) p.tube(steel,.032,[1.861,y,-3.55],[1.782,y,-3.55]);
  p.tube(steel,.029,[1.788,1.826,-3.55],[1.669,1.826,-3.55]);
  p.tube(white,.022,[1.724,1.707,-3.55],[1.598,2.019,-3.55]);
  const spray=(t:number)=>[1.598-t*.82,2.019-t*.572,-3.55];
  p.steel.color(steel).rod(spray(-.025),spray(.017),.028,16,.076);
  p.steel.color(white).rod(spray(.017),spray(.03),.076,16,.071);
  p.steel.color(0x596c73).rod(spray(.03),spray(.033),.071,16,.001);
  const hose=Array.from({length:13},(_,i)=>{
    const a=i*Math.PI/12;
    return [1.694-.027*Math.sin(a),.692-.145*Math.sin(a),-3.466+.143*Math.cos(a)];
  });
  p.tube(0x89979e,.011,[1.715,.952,-3.45],[1.706,.852,-3.362],[1.696,.79,-3.33],...hose,
    [1.709,.876,-3.608],[1.746,1.432,-3.568],[1.724,1.727,-3.55]);
  // 沿墙排水立管、热水表与角架。
  p.tube(0xd9d8c9,.058,[1.762,0,-3.81],[1.762,H,-3.81]);
  for (const y of [.21,1.796]) p.tube(steel,.064,[1.762,y,-3.81],[1.762,y+.033,-3.81]);
  k.box(1.804,-3.114,1.21,1.488,.107,.193,0xdee5e5);
  k.box(1.746,-3.114,1.349,1.446,.013,.153,0x203940);
  k.box(1.737,-3.114,1.386,1.422,.01,.081,0x6ca595);
  p.tube(steel,.012,[1.809,1.224,-3.108],[1.809,.924,-3.108],[1.809,.924,-3.45]);
  k.box(1.466,-3.86,1.254,1.278,.419,.071,steel);
  for(const [x,h,color] of [[1.374,.22,0x587888],[1.52,.184,0xf2e6c8]]) {
    k.box(x,-3.86,1.277,1.277+h,.079,.052,color);
    k.box(x,-3.86,1.277+h,1.311+h,.036,.028,0xb0c5bd);
  }
  k.box(1.792,-3.45,.924,1.038,.138,.26,steel);
  for (const z of [-3.378,-3.522]) k.box(1.706,z,.958,1.027,.067,.048,white);
  k.box(1.633,-3.752,.002,.009,.135,.125,steel);
  for(let j=0;j<5;j++) k.box(1.633,-3.793+j*.021,.009,.011,.095,.009,black);
  if (!east) {
    // 西六栋的四人存档保留各自卫浴。东五的厕所在公共区域。
    k.box(1.393,-3.485,.003,.026,.55,.655,white);
    k.box(1.393,-3.485,.026,.03,.213,.449,0x899393);
    k.box(1.393,-3.781,.026,.136,.422,.134,white);
  }
}

function railing(p:DormParts,H:number) {
  const z=edge+.047;
  p.tiles.box(-.517,z,0,.102,2.68,.104,0,.29,true);
  for (const x of [-1.813,.757]) p.tube(PIPE,.036,[x,.098,z],[x,1.123,z]);
  for (const y of RAIL_BARS) p.tube(PIPE,railRadius(y),[-half,y,z],[.866,y,z]);
  for (const x of [-1.627,.587]) p.tube(steel,.015,[x,H,-4.251],[x,2.48,-4.251]);
  p.tube(steel,.018,[-1.703,2.482,-4.251],[.664,2.482,-4.251]);
  // 衣架在外栏内侧，留出头部空间。
  for (const dx of [-.61,0,.61]) {
    const x=-.946+dx*.78;
    p.tube(0x667379,.006,[x,2.435,-4.262],[x,2.496,-4.276],[x,2.511,-4.24],[x,2.474,-4.221]);
  }
  const x=.419;
  p.tube(0x596776,.007,[x,2.45,-4.224],[x,2.509,-4.25],[x,2.484,-4.284],[x,2.377,-4.26],
      [x-.2,2.278,-4.26],[x+.2,2.278,-4.26],[x,2.377,-4.26]);
}

export function buildDormRoom(k:Kit,H:number,access:EastDorm | undefined,rng:Rng,lights:Mesher) {
  const east=!!access;
  const p=new DormParts(k,lights,rng);
  const floor=shell(p,H);
  balconyDoor(p,H);
  washstand(p,H);
  shower(p,H,east);
  railing(p,H);
  const seats:Seat[]=[];
  for (const s of [-1,1]) {
    // 墙到衣柜之间走不进去。床板以上挡住相机，书桌和椅背之间给坐姿留位置。
    k.col.addLine(Float32Array.of(.848*s,-2.128,.848*s,2.128),1.68,2.8);
    k.col.addRing(Float32Array.of(.746*s,-.696,half*s,-.696,half*s,.696,.746*s,.696),0,1.69);
    for (const e of [1,-1]) {
      const mine=s<0 && e<0;
      const {seat,chairEdge}=loft(p,s,e,seats.length,east && mine,east);
      seats.push(seat);
      k.col.addRing(Float32Array.of(1.211*s,.693*e,half*s,.693*e,half*s,2.106*e,1.211*s,2.106*e),0,1.684);
      if (mine) k.solid((chairEdge+.5)*s,seat.z,1,.716,1.46);
      // 对床有人时相机止于椅背。自己的椅背下沿放行坐姿视线，站立时仍会挡住镜头。
      const back=(mine?chairEdge:.57)*s;
      k.col.addLine(Float32Array.of(back,.695*e,back,2.116*e,half*s,2.116*e),mine?1.352:0,2.81);
    }
  }
  if (east) eastStorage(p);
  shared(p,H);
  string(k);
  PHOTOS.forEach(([x,y,z,w,h,yaw],i)=>print(p.paper,(['campus','sticker0','game'] as const)[i],x,y,z,w,h,yaw));
  const me=seats[1]; me.taken=true;
  const bed:Seat={ x:-1.35, y:1.852, z:-1.08, rot:0, h:0 };
  const spawn=access?.spawn ?? { x:0,y:0,z:.172,yaw:Math.PI };
  const spots:RoomSpot[]=[
    {x:-.494,z:-.336,r:.643,label:'爬上床睡觉',act:'sleep'},
    {x:me.x*.58,z:me.z,r:.68,label:'坐到书桌前',act:'desk'},
    {x:-.114,z:edge+.52,r:.668,label:'在阳台吹风',act:'balcony'},
  ];
  atrium(p,east);
  if (access) {
    spots.push({x:LOBBY.x,z:LOBBY.door+.12,r:1.35,label:'离开东区五栋',act:'exit'},
      {x:0,z:LEAF.z,r:1.48,label:'打开 416 宿舍门',act:'door416'});
  } else {
    spots.push({x:0,z:entrance-.496,r:.882,label:'直接下楼出门',act:'exit'});
    westGallery(p,floor,H,spots);
  }
  const levels=access ? buildLevels(access) : undefined;
  return {p,floor,spawn,seats,me,bed,spots,levels};
}

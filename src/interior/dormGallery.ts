// 东五一个天井的局部外廊。游戏楼体的开口约 21.65 m × 6.91 m。
// 天井对侧按 3.3 m 层高合并。东五的近侧由 dormLevels 建成可通行的多层结构。
import { PIPE, RAIL_BARS, railRadius } from '../world/dorms';
import { BAY } from '../world/dormPlan';
import type { Mesher } from '../world/geo';
import type { RoomSpot } from './room';
import type { DormParts } from './dormFurniture';
import { print } from './dormArt';

const left=-3.5*BAY, right=2.5*BAY, width=right-left, cx=(left+right)/2;
const inside=2.9, outside=3.04, rail=5.08, across=rail+6.91, height=3.3;
const frame=0x333738, door=0xa9bac0, pale=0xe5dfd5, yellow=0xe4c78a, grey=0xa6b1b5;

export function atrium(p: DormParts, east: boolean) {
  const m=p.atrium;
  m.color(0x76815a).box(cx,8.53,-10.05,-9.97,width+3,9);
  if (east) {
    // 天井底部的散水、排水沟和分段花池，从一楼能看见池沿，楼上能看清平面。
    m.color(0xb5b4a5).box(cx,8.53,-9.971,-9.929,width,6.91);
    for(const z of [5.42,11.64]) m.color(0x595e5a).box(cx,z,-9.929,-9.922,width,.121);
    for(const x of [cx-7,cx,cx+7]) {
      m.color(0xab8260).box(x,8.53,-9.93,-9.605,6.07,4.21);
      m.color(0xe1cead).box(x,8.53,-9.605,-9.524,6.138,4.28);
      m.color(0x657c49).box(x,8.53,-9.524,-9.497,5.831,3.964);
      for(const a of [-2.52,2.52]) m.color(0x89975d).box(x+a,8.53,-9.497,-9.215,.66,3.77);
    }
  }
  m.color(0xb8b6aa).box(cx,across+2.05,-10,13.22,width+4,.16);
  for(const x of [left-2.02,right+2.02]) {
    m.color(0xa8a9a1).box(x,east ? 9.56 : 9.11,-10,13.22,.18,east ? 8.77 : 9.67);
    for(const z of [5.08,8.52,11.93]) m.color(0xdbd8cc).box(x<0?left:right,z,-10,13.22,.335,.365);
  }
  if (east) {
    // 从五到七楼会看到对翼的檐底和连廊转角，补齐屋面，落水管沿两侧山墙下接排水沟。
    m.color(pale).box(cx,across+1,12.94,13.2,width+4,2.14,0,1,true);
    m.color(yellow).box(cx,across-.105,12.64,13.22,width,.164,0,1,true);
    for (const x of [left-.98,right+.98]) {
      m.color(pale).box(x,8.54,12.94,13.2,2.11,6.92,0,1,true);
      const px=x-Math.sign(x)*.91;
      m.color(0xc3c7bc).rod([px,-9.94,11.671],[px,13.02,11.671],.074,8);
    }
  }
  for(let i=-3;i<=3;i++) {
    const y=i*height;
    m.color(0xd8d8cd).box(cx,across+1,y-.32,y,width,2.11,0,1,true);
    m.color(yellow).box(cx,across-.105,y-(east?.61:.399),y-.015,width,.164,0,1,true);
    for(const h of RAIL_BARS) {
      const r=east?(h>1?.04:.029):.042;
      m.color(east?0x84b7aa:PIPE).box(cx,across,y+h-r,y+h+r,width,r*2);
    }
    if(east) {
      m.color(0xb49360).box(cx,across-.105,y-.638,y-.61,width,.15,0,1,true);
      m.color(0xaaa89e).box(cx,across+.044,y,y+.094,width,.162);
      m.color(0x757e79).box(cx,across+1.948,y,y+.111,width,.062);
    }
    for(let n=-3;n<=2;n++) {
      const x=n*BAY;
      m.color(0x696e6b).box(x,across+1.916,y,y+2.211,1.076,.112);
      m.color(0x92a3a6).box(x,across+1.838,y,y+2.137,.989,.056);
      m.color(0x4b5352).box(x-.345,across+1.788,y+.951,y+1.01,.164,.067);
      if(!east) m.color(0x414f57).box(x,across+1.821,y+2.141,y+2.219,.326,.061);
      else {
        m.color(0x275e51).box(x,across+1.821,y+2.125,y+2.258,.422,.061);
        // 对面门上通风百叶、执手底板和高窗扣件只做朝向天井的一面。
        const face=(c:number,dx:number,z:number,h:number,w:number,t:number)=>{
          const l=x+dx-w/2, r=l+w, b=y+h;
          m.color(c).quad([r,b,z],[l,b,z],[l,b+t,z],[r,b+t,z],[0,0,-1]);
        };
        face(0x4a5559,-.405,across+1.798,.869,.083,.227);
        face(0x617271,0,across+1.803,.111,.702,.414);
        for(let j=0;j<5;j++) face(0xaebfbb,0,across+1.796,.146+.074*j,.674,.044);
        for(const a of [-.87,0,.87]) face(0xa4b0ad,a,across+1.846,2.372,.046,.091);
        if(n%2===0) {
          m.color(0x929c96).box(x,across+1,y+2.917,y+2.984,1.051,.201,0,1,true);
          p.lights.box(x,across+1,y+2.897,y+2.918,.944,.132,0,1,true);
        }
      }
      if((n+3*i)%4===0) {
        m.color(0xb04635).box(x+1.204,across+1.854,y+.491,y+1.327,.611,.249);
        m.color(0xebd2a8).box(x+1.204,across+1.72,y+.924,y+.999,.306,.023);
      }
      m.color(0x364145).box(x,across+1.928,y+2.336,y+2.761,2.662,.099);
      for(const a of [-.87,0,.87]) m.color((i+n)%3 ? 0x51666d : 0xd6bb8c)
        .box(x+a,across+1.87,y+2.381,y+2.716,.797,.025);
      if(n%2===0) m.color(pale).box(x+.5*BAY,across,y,y+height,.383,.414);
      else if(east) for(const a of [-.072,.072]) m.color(0x84b7aa).box(x+.5*BAY+a,across,y,y+1.123,.036,.06);
    }
    for (const x of [left-.98,right+.98]) {
      m.color(pale).box(x,8.54,y-.37,y,2,east ? 6.91 : 7.354,0,1,true);
      m.color(yellow).box(x,8.54,y-(east?.61:.394),y-.018,2.112,6.92,0,1,true);
      const sign=x>0?1:-1;
      m.color(0x858c89).box(x+.84*sign,8.531,y+.105,y+2.318,.193,2.058);
      if(east) {
        m.color(0x818986).box(x-.91*sign,11.671,y+.79,y+.838,.16,.171);
        m.color(0x818986).box(x-.91*sign,11.671,y+2.45,y+2.496,.16,.171);
        for(const d of [-1.776,1.776]) for(const a of [-.072,.072])
          m.color(0x84b7aa).box(x-sign,8.54+d+a,y,y+1.123,.06,.036);
      }
      const r=east?.036:.047;
      for(const h of RAIL_BARS) m.color(east ? 0x84b7aa : grey).box(x-sign,8.54,y+h-r,y+h+r,2*r,6.92);
    }
    // 上、下层外廊的背墙也会在俯视、仰视时入镜。
    if(east || i===0) continue;
    m.color(0xb6b4a8).box(cx,3.01,y,y+height,width,.064);
    m.color(yellow).box(cx,rail-.064,y-.369,y,width,.173);
    m.color(pale).box(cx,rail-1.02,y-.3,y,width,2.044,0,1,true);
  }
  // 顶部梁下背光，楼层之间形成明暗层次。
  const colors=m.extra.color.data;
  for(let i=0;i<m.count;i++) {
    const h=(m.pos[3*i+1]+.04)/height;
    const shade=m.nor[3*i+1]<-.5?.57:1-(h-Math.floor(h))*.36;
    for(let j=0;j<3;j++) colors[3*i+j]*=shade;
  }
  if(!east) for (let i=-2;i<=2;i++) p.lights.box(i*BAY,across+1.05,2.885,2.973,.711,.124,0,1,true);
}

function landing(p: DormParts, spots:RoomSpot[]) {
  const {k}=p;
  // 转角可以看到上、下两跑。与室外切换仍在平台处完成。
  k.box(left-3.545,4.052,-1.98,4.961,.176,2.462,pale);
  k.box(left-2.885,4.052,1.452,1.65,1.16,2.242,0xc5bcb0);
  k.box(left-2.885,4.052,-1.84,-1.65,1.16,2.242,0xc5bcb0);
  k.box(left-3.399,4.052,2.803,4.555,.118,1.697,frame);
  for(const z of [3.646,4.464]) k.box(left-3.319,z,2.86,4.492,.05,.759,0xc4d7d9);
  for (const z of [2.963,5.174]) k.box(left-1.737,z,-1.98,4.961,3.495,.145,pale);
  for(let i=0;i<10;i++) {
    const x=left-.119-i*.231, y=(i+1)*height/20;
    for(const s of [-1,1]) {
      const z=4.066-s*.514;
      k.box(x,z,s*y-.23,s*y,.232,.988,0xc5bcb0);
      k.box(x+.082,z,s*y,s*y+.003,.025,.988,0x788385);
      if (i%2===0) p.tube(grey,.023,[x,s*y,4.066],[x,s*y+.992,4.066]);
    }
  }
  for(const s of [-1,1]) p.tube(grey,.039,[left,.963,4.066],[left-2.286,.963+s*1.647,4.066]);
  // 回折梯段在休息平台同高处相接。
  for(let j=0;j<10;j++) {
    const x=left-2.19+j*.231, y=1.65+(j+1)*height/20;
    k.box(x,4.58,y-.23,y,.232,.988,0xc5bcb0);
  }
  k.box(left+1.075,4.089,2.36,2.646,.063,.875,frame);
  print(p.paper,'stairs',left+1.11,2.502,4.089,.844,.268,Math.PI/2);
  for(const z of [3.741,4.44]) p.tube(grey,.01,[left+1.075,2.64,z],[left+1.075,3.1,z]);
  k.box(right+.085,4.066,0,3.14,.17,2.139,pale);
  k.box(right-.036,4.066,0,2.169,.072,1.142,frame);
  k.box(right-.086,4.066,.015,2.117,.066,1.046,door);
  for(let i=0;i<8;i++) k.box(right-.126,4.066,.164+i*.056,.204+i*.056,.029,.736,grey);
  k.box(right-.141,3.666,.958,1.003,.105,.147,frame);
  print(p.paper,'stairs',right-.132,1.674,4.066,.78,.272,-Math.PI/2);
  spots.push({x:left+.591,z:4.057,r:1.189,act:'exit',label:'从楼梯下楼'});
  spots.push({x:right-.591,z:4.057,r:1.189,act:'exit',label:'从楼梯下楼'});
}

export function westGallery(p: DormParts, floor:Mesher, H:number, spots:RoomSpot[]) {
  const {k,tiles:t}=p;
  floor.box(cx,4,-.08,0,width,2.2,0,1.68);
  k.box(cx,4.058,H,H+.135,width,2.307,pale);
  // 416 门扇向外贴墙。跨过门槛可走进外廊，也可以在原来的出门点直接下楼。
  for (const [a,b] of [[left,-.56],[.56,right]]) {
    t.box((a+b)/2,2.97,-.045,2.21,b-a,.14,0,.337,true);
    k.box((a+b)/2,3.049,.001,.082,b-a,.019,0xa7a49a);
    k.col.addLine(Float32Array.of(a,inside,b,inside,b,outside,a,outside,a,inside),0,H);
  }
  k.box(0,2.97,2.21,H+.04,BAY,.14,0xf3f1e9);
  k.col.addLine(Float32Array.of(-.56,2.974,.56,2.974),2.107,H);
  k.col.addLine(Float32Array.of(left,inside,left,rail,right,rail,right,inside),-2,H+1);
  for(let n=-3;n<=2;n++) {
    const x=n*BAY;
    if(n) t.box(x,2.97,2.21,H,BAY,.14,0,.337);
    k.box(x,3.061,2.284,2.738,2.806,.078,frame);
    for(const a of [-.91,0,.91]) k.box(x+a,3.097,2.333,2.687,.856,.037,0x647781);
    for (const s of [-1,1]) k.box(x+s*.543,2.971,0,2.14,.059,.211,grey);
    k.box(x,2.971,2.099,2.212,1.137,.216,grey);
    const dx=n===0?-1.023:x;
    k.box(dx,3.101,.012,2.083,1.038,.07,door);
    k.box(dx+.398,3.158,.909,1.064,.073,.064,0x5f696a);
    k.box(dx+.354,3.206,.984,1.016,.148,.058,grey);
    print(p.paper,(['413','414','415','416','417','418'] as const)[n+3],x,2.155,3.086,.409,.119,0);
    if(n%2===0) {
      k.box(x+BAY/2,rail-.106,.002,H,.39,.416,0xf3eae2);
      k.col.addRing(Float32Array.of(x+1.594,rail-.334,x+2,rail-.334,x+2,rail,x+1.594,rail),-1,H);
      p.lights.box(x,4.018,H-.085,H,.92,.148,0,1,true);
    }
  }
  k.box(cx,rail-.065,0,.107,width,.145,pale);
  for (const h of RAIL_BARS) p.tube(0x75a99a,railRadius(h),[left,h,rail-.064],[right,h,rail-.064]);
  k.box(-2.071,3.149,.445,1.464,.748,.218,0xae3531);
  k.box(-2.071,3.269,.501,1.411,.678,.026,0x832b27);
  print(p.paper,'hydrant',-2.071,1.021,3.285,.536,.217,0);
  k.solid(-2.071,3.161,.778,.294,1.463);
  landing(p,spots);
}

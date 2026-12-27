// 从走廊透过门洞看到的四人间。走道与回房路线重合，门后留出内拉门和转身的位置。
// 四个床位共用一套几何，床品、柜面和桌面陈设按房间区分。
import { ColoredMesher } from '../world/geo';
import { RAIL_BARS } from '../world/dorms';
import { LEVEL } from './eastDorm';

export function neighbourRoom(style: number) {
  const m=new ColoredMesher(), lit=new ColoredMesher();
  const frame=0xd1d8cd, metal=0x78918d, plaster=0xe6e1d6, black=0x344349;
  const timber=style===0 ? 0xb57548 : 0xd2a266;
  const cabinet=style===1 ? 0x3f86ac : style===2 ? 0xc39263 : 0xa6714d;
  const linen=[0x79949e,0x7999bd,0x57799f,0xc7ba99,0x779589,0x657487];
  const box=(c:number,x:number,z:number,y:number,top:number,w:number,d:number) =>
    m.color(c).box(x,z,y,top,w,d,0,1,true);
  const rod=(c:number,x:number,z:number,y:number,top:number,r=.019) =>
    m.color(c).rod([x,y,z],[x,top,z],r,6);
  box(0xcac6b9,0,-.86,-.087,0,3.42,7.54);
  box(plaster,0,-.86,LEVEL-.2,LEVEL-.12,3.42,7.54);
  for(let i=-4;i<=4;i++) box(0xb3afa7,0,i*.56,0,.002,3.38,.009);
  for(const s of [-1,1]){
    box(plaster,s*1.7,.12,0,3.1,.094,5.56);
    box(0xaca79e,s*1.65,.12,0,.1,.018,5.56);
    box(0xa69880,s*1.15,0,.002,.008,1.045,4.32);
    // 两张床之间的对开柜和并排爬梯。
    box(0xe3e3da,s*1.21,0,.05,1.697,.836,1.312);
    for (const e of [-1,1]) {
      const x=s*1.203, z=e*1.095, plate=linen[(style*2+(e>0?1:0)+(s>0?2:0))%linen.length];
      box(cabinet,s*.777,e*.319,.103,1.651,.05,.604);
      box(metal,s*.743,e*.105,.853,1.025,.039,.037);
      for (const b of [-1,1]) {
        const a=e*.354+b*.231;
        rod(frame,s*.672,a,.014,1.976,.025);
        m.color(frame).rod([s*.672,1.975,a],[s*.79,2.047,a],.026,6);
      }
      for(let j=0;j<5;j++) m.color(metal).rod([s*.672,.29+j*.306,e*.354-.231],[s*.672,.29+j*.306,e*.354+.231],.02,6);
      // 床板、圆管护栏、床单、枕头和折起的被子。
      box(frame,x,z,1.66,1.763,.938,2.186);
      box(0xa7825a,x,z,1.658,1.674,.822,2.057);
      box(0xedeadb,x,z,1.765,1.854,.904,2.126);
      box(plate,x,z,1.849,1.872,.918,2.15);
      box(0xe6ded1,x,e*1.858,1.873,1.989,.659,.336);
      for(let k=0;k<2;k++)box(plate,x,e*(.346+k*.013),1.88+k*.121,1.997+k*.121,.732,.523);
      for(const a of [.748,1.326,1.98]) rod(frame,.751*s,e*a,1.727,2.14);
      m.color(frame).rod([.751*s,2.14,e*.748],[.751*s,2.14,e*1.98],.021);
      rod(frame,.751*s,e*2.178,0,1.766,.029);
      // 下桌、键盘托、分格书架、抽屉和木椅。
      box(timber,s*1.32,e*1.414,.727,.784,.666,1.479);
      box(0xb68c61,s*1.245,e*1.419,.635,.686,.59,.619);
      box(timber,s*1.31,e*2.1,0,.736,.669,.038);
      box(0xe0d1b9,s*1.514,e*1.406,1.393,1.438,.28,1.399);
      box(0xe0d1b9,s*1.5,e*1.012,.78,1.662,.32,.031);
      box(0xe0d1b9,s*1.5,e*.836,1.039,1.07,.32,.346);
      for(let j=0;j<5;j++)box([plate,0xb45d51,0xf0e0bb,black,0xe2a155][j],
        s*1.498,e*(.727+j*.047),1.07,1.27+j%2*.05,.213,.038);
      box(timber,s*.951,e*1.52,.407,.456,.421,.41);
      box(timber,s*.747,e*1.52,.614,.823,.042,.42);
      for (const b of [-1,1]) for(const a of [-1,1])
        box(timber,s*(.954+b*.183),e*1.52+a*.175,.004,b<0?.825:.419,.043,.046);
      if(e===-1 || s===1) {
        box(black,s*1.474,e*1.57,.946,1.274,.056,.484);
        box(style===2?0x546582:0x252d38,s*1.443,e*1.57,.967,1.253,.016,.449);
        rod(black,s*1.486,e*1.57,.785,.948,.032);
        box(black,s*1.179,e*1.58,.785,.811,.167,.388);
      }
      rod(plate,s*1.217,e*1.169,.785,.996,.047);
    }
    if(s===1 || style===1) {
      box(style===2?0x92abae:0x647d9e,s*1.214,2.636,.048,.682,.5,.278);
      for(const d of [-.174,.174]) rod(metal,s*1.214+d,2.669,.68,.84);
      box(black,s*1.214,2.669,.833,.867,.382,.039);
    }
    box(0xadb1ad,0,s*1.411,3.024,3.096,.21,1.22);
    lit.color(0xfff7d7).box(0,s*1.411,2.992,3.047,.176,1.096,0,1,true);
  }
  // 分体空调下是窗、蓝帘和黑铝门，外侧有晾衣杆、衣物和阳台栏杆。
  box(plaster,0,-2.674,2.475,3.1,3.34,.108);
  box(plaster,-1.02,-2.674,0,.911,1.337,.109);
  box(plaster,1.212,-2.674,0,2.49,.964,.109);
  box(black,.178,-2.674,.016,.892,1.063,.087);
  for (const x of [-1.567,-.348,.712]) box(black,x,-2.681,.87,2.481,.069,.132);
  for (const h of [.864,2.047,2.427]) box(black,-.419,-2.671,h,h+.063,2.317,.123);
  for(let j=0;j<7;j++)box(j%2?0x416e97:0x5c86aa,-1.47+j*.063,-2.525+j%2*.045,.39,2.543,.077,.086);
  box(0xe8e6dd,0,-2.493,2.621,2.962,1.056,.243);
  box(black,0,-2.366,2.644,2.693,.931,.024);
  box(0xd5d8d1,1.161,-3.603,0,2.738,1.04,1.804);
  box(0xc7d6cf,-1.206,-3.549,0,.871,.746,1.714);
  box(metal,-.28,-4.143,2.381,2.416,2.399,.047);
  for (const h of RAIL_BARS) box(0x75a99a,0,-4.481,h-.037,h+.037,3.36,.079);
  for (let i=0;i<3;i++) {
    const c=linen[style+i], x=-1.17+i*.535;
    box(c,x,-4.122,1.41+i*.111,2.253,.334,.064);
    box(c,x,-4.12,2.01,2.153,.49,.071);
    rod(metal,x,-4.144,2.254,2.408,.011);
  }
  return { m, lit };
}

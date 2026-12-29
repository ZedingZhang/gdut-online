import * as THREE from 'three';
import { B } from '../actors/figure';
import type { Human } from '../actors/humanoid';
import { ColoredMesher } from '../world/geo';
import { lerp, makeRng } from '../util/math';
import { mound, sheet } from './furniture';
import type { Outing } from './outing';

/** 餐盘、饭菜、勺子、笔和摊开的笔记本。住户、玩家和就座的同学用同一套造型。 */
export function tableware() {
  const steel=0xc7d2d4, tray=new ColoredMesher(), food=new ColoredMesher();
  tray.color(0x82939b).box(0,0,0,.019,.426,.298);
  for (const s of [-1,1]) {
    tray.color(steel).box(s*.207,0,.019,.036,.013,.298);
    tray.box(0,s*.143,.019,.036,.414,.012);
    tray.box(s*.056,0,.019,.035,.009,.281);
  }
  tray.box(.13,-.012,.019,.033,.14,.009);
  // 米饭、炒青菜、红烧肉、番茄炒蛋，各占一格
  const rng=makeRng(23);
  mound(food,-.131,0,.02,.066,.05,[0xf6f0e2,0xfffaf0,0xece4d2],rng,.1,16);
  mound(food,0,0,.02,.047,.03,[0x4f7f36,0x6b9545,0x3b672b,0x8fae62],rng,.3);
  mound(food,.001,-.078,.02,.04,.026,[0x4f7f36,0x7fa04f,0xc9742f],rng,.34);
  mound(food,.001,.078,.02,.04,.026,[0x5d8a3c,0x3b672b,0x9dbb70],rng,.34);
  mound(food,.131,.062,.02,.056,.034,[0x7a3018,0x93411f,0x5f2412,0xb0592c],rng,.26);
  mound(food,.131,-.078,.02,.052,.03,[0xe3b24a,0xf0c869,0xc4472a,0xd9973a],rng,.3);
  const spoon=new ColoredMesher(), pen=new ColoredMesher();
  spoon.color(steel).rod([-.014,.022,-.014],[.012,-.123,.001],.005);
  // 勺头前端略尖，中间凹下去
  spoon.color(0xe6ebee);
  sheet(spoon,6,7,(u,v)=>{
    const q=u*2-1, w=.0185*Math.sin(Math.PI*(.1+.86*v))**.6, dip=.007*(1-q*q)*Math.sin(Math.PI*v);
    return [.012+q*w,-.117-.046*v,.001+dip-.006*v];
  },.0016);
  pen.color(0x294569).rod([-.018,-.034,.124],[.004,-.094,-.002],.005);
  pen.color(steel).rod([.004,-.094,-.002],[.006,-.10,-.017],.005,6,.001);
  const paper=new ColoredMesher();
  paper.color(0x33627d).box(0,0,0,.008,.337,.226);
  for(const s of [-1,1]) {
    paper.color(0xfff8e8).box(.081*s,0,.008,.019,.158,.217);
    for(let j=0;j<8;j++) paper.color(j===0?0x91574e:0x7a8b95)
      .box(.082*s,.076-j*.019,.019,.0198,j%3?.116:.084,.004);
  }
  return [tray,food,spoon,pen,paper].map(m=>m.build());
}

/** 驱动道具所需的状态，住户的行程本身就满足 */
export type Serving = Pick<Outing,'tray'|'phase'|'desk'|'counter'>;

// 同一副餐具从窗口端到桌边，用餐后送去回收台。所有住户复用几何与材质。
export function residentProps() {
  const geo=tableware();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.54});
  const hand=new THREE.Vector3(), grip=new THREE.Vector3();
  function attach(h: Human) {
    const [dish,meal,scoop,pencil,book]=geo.map(g=>new THREE.Mesh(g,material));
    dish.add(meal);
    h.group.add(dish,book);
    h.bones[B.handR].add(scoop,pencil);
    dish.visible=book.visible=scoop.visible=pencil.visible=false;
    return (a:Serving) => {
      const scale=h.group.scale.y;
      dish.visible=a.tray;
      scoop.visible=h.action==='eat';
      pencil.visible=book.visible=h.action==='notes';
      if (book.visible) {
        book.position.set(0,.757/scale,.507/scale);
        book.scale.setScalar(1/scale);
      }
      if (!dish.visible) return;
      meal.visible=a.phase!=='returnTray' && a.phase!=='drop' && a.phase!=='stand';
      // 动作起伏时取左右掌心中点，坐下则把餐盘稳稳搁在桌面上。
      h.bones[B.handR].localToWorld(hand.set(0,-.063,0));
      h.bones[B.handL].localToWorld(grip.set(0,-.063,0));
      h.group.worldToLocal(hand.lerp(grip,.5));
      const t=a.desk, back=a.counter;
      dish.position.set(hand.x*(1-t),lerp(lerp(hand.y,.995/scale,back),.752/scale,t),
        lerp(lerp(hand.z,.725/scale,back),.517/scale,t));
      dish.scale.setScalar(lerp(1,1/scale,t));
    };
  }
  return {attach,dispose(){ for (const g of geo) g.dispose(); material.dispose(); }};
}

import * as THREE from 'three';
import { B } from '../actors/figure';
import type { Human } from '../actors/humanoid';
import { ColoredMesher } from '../world/geo';
import { lerp } from '../util/math';
import type { Outing } from './outing';

// 同一副餐具从窗口端到桌边，用餐后送去回收台。所有住户复用几何与材质。
export function residentProps() {
  const steel=0xc7d2d4, tray=new ColoredMesher(), food=new ColoredMesher();
  tray.color(0x82939b).box(0,0,0,.019,.426,.298);
  for (const s of [-1,1]) {
    tray.color(steel).box(s*.207,0,.019,.036,.013,.298);
    tray.box(0,s*.143,.019,.036,.414,.012);
    tray.box(s*.056,0,.019,.035,.009,.281);
  }
  tray.box(.13,-.012,.019,.033,.14,.009);
  for (const [x,z,r,col] of [[-.128,.004,.063,0xfff2d9],[0,.013,.045,0x769545],[.133,.063,.052,0xb45729],
    [.138,-.084,.046,0xeebb5c],[.008,-.069,.03,0x3a7732]]) {
    food.color(col).rod([x,.02,z],[x,.061,z],r,10,r*.69);
    food.disc(x,z,r*.69,.061,1,10);
  }
  for(let j=0;j<10;j++) food.color(j%3?0x438140:0xce6e2c).box(.029*Math.sin(j*2.3),j*.019-.102,.047,.069,.038,.023,j);
  const spoon=new ColoredMesher(), pen=new ColoredMesher();
  spoon.color(steel).rod([-.014,.022,-.014],[.012,-.123,.001],.005);
  spoon.color(0xe6ebee).box(.012,.001,-.141,-.112,.028,.005,-.09);
  pen.color(0x294569).rod([-.018,-.034,.124],[.004,-.094,-.002],.005);
  pen.color(steel).rod([.004,-.094,-.002],[.006,-.10,-.017],.005,6,.001);
  const paper=new ColoredMesher();
  paper.color(0x33627d).box(0,0,0,.008,.337,.226);
  for(const s of [-1,1]) {
    paper.color(0xfff8e8).box(.081*s,0,.008,.019,.158,.217);
    for(let j=0;j<8;j++) paper.color(j===0?0x91574e:0x7a8b95)
      .box(.082*s,.076-j*.019,.019,.0198,j%3?.116:.084,.004);
  }
  const geo=[tray,food,spoon,pen,paper].map(m=>m.build());
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.54});
  const hand=new THREE.Vector3(), grip=new THREE.Vector3();
  function attach(h: Human) {
    const [dish,meal,scoop,pencil,book]=geo.map(g=>new THREE.Mesh(g,material));
    dish.add(meal);
    h.group.add(dish,book);
    h.bones[B.handR].add(scoop,pencil);
    dish.visible=book.visible=scoop.visible=pencil.visible=false;
    return (a:Outing) => {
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

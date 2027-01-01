// 使用网页实际下载的压缩包以及实际地图，覆盖 Blender ↔ Three.js 的单位、转轴与实例化约定。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport('./src/'+name+'.ts')).module;
const { parseModels, parts } = await load('engine/models');
const { Campus, Collider, Surf, pointInPoly } = await load('world/campus');
const { nameStone } = await load('world/landmarks');
const { WelcomeArea } = await load('world/welcome');
const { RainCover } = await load('world/rainCover');
const { waterPlants, ponds, paddle, Lakeside } = await load('world/lakeside');
const { Traffic } = await load('world/traffic');
const { frontAngle } = await load('world/vehicles');
const { Player } = await load('actors/player');
const { Luggage } = await load('actors/luggage');
const { AXLES, riderParts } = await load('actors/bike');
const { walkRoute } = await load('game/navigation');
const { newSave } = await load('game/state');
const { DEFAULT_LOOK } = await load('game/start');
const { frameVista, vistas } = await load('game/vistas');

const file = readFileSync(new URL('../src/assets/campus.glb',import.meta.url));
const assets = await parseModels(file.buffer.slice(file.byteOffset,file.byteOffset+file.length));
const c = new Campus();
c.rasterSurfaces = () => {};
c.decode(JSON.parse(readFileSync(new URL('../public/campus.json',import.meta.url),'utf8')));
const near = (v,w,e=.001) => assert.ok(Math.abs(v-w)<=e, v+' ≠ '+w);
function box(key) {
  const g = assets[key];
  g.computeBoundingBox();
  return g.boundingBox;
}

test('发布用 GLB 可解码，所有部件均有有效的索引、顶点漆、法线和表面属性', async () => {
  assert.equal(Object.keys(assets).length, new Set(parts).size);
  const normal = new Vector3();
  for (const key of parts) {
    const geometry = assets[key];
    const { position, color, uv, normal:n } = geometry.attributes;
    assert.ok(geometry.index.count>0 && geometry.index.count%3===0,key);
    assert.ok(geometry.index.array.every(i=>i<position.count),key);
    for (const a of [color,uv,n]) assert.equal(a.count,position.count,key);
    for (let i=0;i<position.count;i++) {
      assert.ok(Number.isFinite(position.getX(i)+position.getY(i)+position.getZ(i)),key);
      assert.ok(Number.isFinite(color.getX(i)+color.getY(i)+color.getZ(i)),key);
      near(normal.fromBufferAttribute(n,i).length(),1,.01);
      if (key!=='Granite') {
        assert.ok(uv.getX(i)>0 && uv.getX(i)<=1,key);
        assert.ok(uv.getY(i)>=0 && uv.getY(i)<=1,key);
      }
    }
  }
  await assert.rejects(parseModels(new ArrayBuffer(8)));
});

test('转轴是模型原点，车轮落地，校名石、柜台、行李和伞以米为单位', () => {
  const bike = riderParts(assets);
  assert.equal(bike.frame.index.count, assets.CycleFrame.index.count+assets.CycleFork.index.count);
  assert.equal(bike.wheel,assets.CycleWheel);
  assert.equal(bike.pedal,assets.CyclePedal);
  near(box('Granite').max.y,nameStone.height,.02);
  near(box('Case').min.y,0,.003);
  near(box('TowBar').min.y,0);
  near(box('TowBar').max.y,1);
  near(box('Reception').max.x,1.15);
  near(box('Umbrella').max.y,2.19,.01);
  near(box('CarShell').max.z,2.28,.01);
  for (const name of ['CycleWheel','CarWheel']) {
    const b = box(name);
    for (const k of ['y','z']) { near(b.min[k],-.33,.003); near(b.max[k],.33,.003); }
  }
  near(AXLES[1]-AXLES[0],1.07);
  assert.ok(box('CycleCrank').min.y<-.17 && box('CycleCrank').max.y>.17);
  assert.ok(box('Duck').min.y<0 && box('Duck').max.y>0);
  assert.ok(box('EgretWing').max.x>.63);
});

test('报到时学姐面前的通路畅通，撤棚时碰撞、遮雨和镜头遮挡一起撤掉', () => {
  const [x,y,z,yaw] = newSave('同学',DEFAULT_LOOK,'cs','东区五栋').pos;
  const reserved = new Collider(), area = new WelcomeArea();
  reserved.temporary=area;
  const at = { x:355.9,z:453.4 };
  assert.equal(y,0);
  for (let d=0;d<=14;d+=.12) {
    const p={ x:x+Math.sin(yaw)*d, z:z+Math.cos(yaw)*d };
    assert.ok(!c.collider.resolve(p,0,.34) && !reserved.resolve(p,0,.34));
  }
  assert.ok(reserved.resolve({...at},0,.34));
  assert.equal(reserved.ray(355.9,.6,455,355.9,.6,452.5),1);
  assert.equal(area.ceilingAt(355.9,452,0),2.54);
  assert.equal(area.ceilingAt(355.9,456,0),Infinity);
  reserved.temporary=undefined;
  assert.ok(!reserved.resolve({...at},0,.34));
});

test('迎新柜台到行政楼、共享单车和学姐的路线能容纳行人，旧存档不会卡进桌椅', () => {
  const campus = Object.create(c);
  campus.collider = new Collider();
  const area = campus.collider.temporary = new WelcomeArea();
  for (const [x,z] of [[355.9,453.02],[359.46,452.11],[353.48,454.36],[359.1,454.15]]) {
    const p = campus.restorePosition(x,0,z);
    assert.ok(Math.hypot(x-p.x,z-p.z) < 4);
    assert.ok(!area.resolve({...p},0,.30));
    assert.ok(!area.restore(p.x,p.z));
  }
  const starts = [[356.56,454.6],[358.45,454.3],[352.4,470],[361.5,455],[359.77,453.96]];
  for (const [x,z] of starts) {
    assert.deepEqual(campus.restorePosition(x,0,z),{x,y:0,z});
    for (const goal of [[352,0,455],[266.8586,0,326.88],[426.4,0,347.55]]) {
      const path = walkRoute(campus,{x,y:0,z},goal);
      assert.deepEqual(path.at(-1),goal);
      for (let i=1; i<path.length; i++) {
        const [ax,,az] = path[i-1], [bx,,bz] = path[i];
        if (Math.max(az,bz)<449) continue;
        const n = Math.ceil(Math.hypot(bx-ax,bz-az)/.04);
        for (let j=0; j<n; j++) {
          const p = { x:ax+(bx-ax)*j/n,z:az+(bz-az)*j/n };
          assert.ok(!area.resolve(p,0,.30), '路线穿过了迎新棚的障碍物');
        }
      }
    }
  }
  campus.collider.temporary = undefined;
  assert.deepEqual(campus.restorePosition(355.9,0,453.02),{x:355.9,y:0,z:453.02});
  assert.equal(walkRoute(campus,{x:355.9,y:0,z:455},[355.9,0,450]).length,2);
});

function height(map,x,z) {
  const { uCorner:{value:pos},tCover:{value:t} } = map.uniforms;
  const i = Math.floor((x-pos.x)*4), j = Math.floor((z-pos.y)*4);
  return t.image.data[j*t.image.width+i]*.25;
}

test('桥下与桥面使用同一高程，迎新棚收起时原地失效，镜头小幅移动复用遮雨图', () => {
  const world = { ...c, collider:new Collider() };
  const cover = new RainCover(world);
  cover.update(new Vector3(16,-2.6,-383));
  near(height(cover,16,-380),4.15,.125);
  assert.equal(height(cover,16,-354),0);
  const eye = new Vector3(356,1.7,452);
  cover.update(eye);
  assert.equal(height(cover,355.9,452),0);
  world.collider.temporary=new WelcomeArea();
  cover.update(eye);
  near(height(cover,355.9,452),box('Canopy').max.y,.125);
  assert.equal(height(cover,352,455),0);
  const version=cover.uniforms.tCover.value.version;
  cover.update(eye.addScalar(1));
  assert.equal(cover.uniforms.tCover.value.version,version);
  world.collider.temporary=undefined;
  cover.update(eye);
  assert.equal(height(cover,355.9,452),0);
});

test('多层雨棚保留最高屋面，内院露天，负坐标与跨格刷新对齐', () => {
  const poly = (x,z,r)=>Float32Array.of(x-r,z-r,x+r,z-r,x+r,z+r,x-r,z+r);
  const map = new RainCover({
    decks:[{ y:5, polys:[[poly(-11,-13,11),poly(-11,-13,4)]] }],
    buildings:[],canopies:[{n:'',lv:2,polys:[[poly(-3,-6,2)]]}],collider:new Collider(),
  });
  for (const x of [-9,-2,-19]) {
    map.update(new Vector3(x,0,-12));
    assert.equal(height(map,-10,-13),0);
    assert.equal(height(map,-4,-13),5);
    near(height(map,-3,-6),7.8,.125);
  }
});

test('拖箱与手掌的距离不随身高、转身和步相漂移，骑车、就座时隐藏', () => {
  const space={ collider:new Collider(),heightAt:()=>0,ceilingAt:()=>Infinity,surfaceAt:()=>Surf.Pave };
  for (const height of [.92,1,1.06]) {
    const p=new Player(space,{...DEFAULT_LOOK,height});
    const bag=new Luggage(assets);
    p.human.group.add(bag.group);
    p.human.towing=true;
    let forward=0;
    const input={ enabled:true,keys:new Set(),hit:()=>false,axis:()=>[0,forward] };
    for (let i=0;i<116;i++) {
      forward = +(i>12 && i<89);
      p.update(1/60,input,i*.016);
      bag.update(1/60,p);
      assert.equal(bag.group.visible,true);
      const handle=bag.grip.getWorldPosition(new Vector3());
      assert.ok(handle.distanceTo(p.human.boneWorld('knuckleL'))<.023);
      assert.ok(bag.bar.scale.y>0 && bag.bar.scale.y<.7);
      const wheel=bag.group.localToWorld(new Vector3(0,.028,.072));
      near(wheel.y,.028*height,.003);
    }
    p.setRiding(true); bag.update(.02,p);
    assert.equal(bag.group.visible,false);
    p.setRiding(false); p.human.action='notes'; bag.update(.02,p);
    assert.equal(bag.group.visible,false);
  }
});

test('贴墙行走时左臂往后收，离开墙边重新侧拉，几种身高和朝向都能通过', () => {
  for (const [height,yaw] of [[.95,0],[1,.7],[1.06,-2.78]]) {
    const space = {collider:new Collider(),heightAt:()=>0,ceilingAt:()=>Infinity,surfaceAt:()=>Surf.Pave};
    const p = new Player(space,{ ...DEFAULT_LOOK,height });
    const bag = new Luggage(assets);
    p.human.group.add(bag.group);
    p.place(0,0,0,yaw);
    p.human.towing = true;
    const input = {enabled:true,keys:new Set(['ShiftLeft']),hit:()=>false,axis:()=>[0,1]};
    const c = Math.cos(yaw), s = Math.sin(yaw), width = .301;
    space.collider.addSeg(c*width-s*10,-s*width-c*10,c*width+s*7,-s*width+c*7,0,2);
    for (let i=0; i<195; i++) {
      p.update(1/60,input,yaw);
      bag.update(1/60,p);
      if (i<25 || i>70) continue;
      const edge = bag.group.localToWorld(new Vector3(.2,.31,0));
      assert.ok(edge.x*c-edge.z*s < width);
      assert.ok(bag.grip.getWorldPosition(new Vector3()).distanceTo(p.human.boneWorld('knuckleL')) < .023);
    }
    assert.ok(p.human.towTuck<.02);
    assert.ok(bag.group.position.x>.31);
  }
});

test('水草只在水侧生成，鸭群绕开岸线和水草，朝向与移动方向一致', () => {
  const water = (x,z) => c.water.some(poly=>pointInPoly(x,z,poly));
  const plants = waterPlants(c);
  assert.ok(plants.length>0 && plants.every(p=>water(p.x,p.z)));
  assert.deepEqual(plants,waterPlants(c));
  for (const pond of ponds) {
    const nearPlants = plants.filter(p=>Math.abs(p.x-pond[0])<pond[2]+2 && Math.abs(p.z-pond[1])<pond[3]+2);
    const a = new Vector4(), b = new Vector4();
    for (let t=0;t<216;t+=.76) for (let i=0;i<4;i++) {
      const {x,y:z} = paddle(pond,i,t,a);
      assert.ok(water(x,z));
      assert.equal(c.ceilingAt(x,z,-.75),Infinity);
      assert.ok(nearPlants.every(p=>(p.x-x)**2+(p.z-z)**2>.9**2));
      near(Math.hypot(a.z,a.w),1);
      paddle(pond,i,t+.005,b);
      const dx=b.x-x,dz=b.y-z;
      assert.ok((dx*a.z+dz*a.w)/Math.hypot(dx,dz)>.9999);
      if (i) {
        paddle(pond,i-1,t,b);
        assert.ok(Math.hypot(x-b.x,z-b.y)>.55);
      }
    }
  }
});

test('鸭身、头和尾波共用位置，离开湖区清空批次，大雨收起白鹭', () => {
  const wakes=Array.from({length:8},()=>new Vector4());
  const u={ uWakeCount:{value:0},uWakes:{value:wakes} };
  const lake=new Lakeside(c,assets,{mat:{uniforms:u}});
  const camera=new Vector3(211,1,109);
  lake.update(4,camera,170,0,0);
  assert.ok(lake.birds.some(b=>b.body.visible));
  assert.equal(lake.ducks.count,lake.heads.count);
  assert.ok(lake.ducks.count>=4 && u.uWakeCount.value>=4);
  const m = new Matrix4();
  for (let i=0;i<4;i++) {
    lake.ducks.getMatrixAt(i,m);
    near(m.elements[12],wakes[i].x); near(m.elements[14],wakes[i].y);
  }
  lake.update(5,camera,170,0,1);
  assert.ok(lake.birds.every(b=>!b.body.visible));
  lake.update(6,camera.set(-660,1.5,-701),40,0,0);
  assert.equal(u.uWakeCount.value,0);
  assert.equal(lake.ducks.count,0);
  assert.ok(Object.values(lake.batches).every(b=>b.count===0 && !b.visible));
});

test('近车保留四轮，跨越角度零点时转向连续，雨天限速，遇行人制动亮灯', () => {
  near(frontAngle(0,0,0),0);
  near(frontAngle(Math.PI-.003,-Math.PI+.003,.5),frontAngle(0,.006,.5));
  const road = { lanes:[Float32Array.of(0,40,0,300)] };
  const t = new Traffic(road,assets), k=t.cars[0], batch=t.detail;
  t.update(0,2,0,155,0);
  const x=k.x,z=k.z;
  t.update(.05,x-4,0,z,0);
  const off=batch.rear.instanceColor.getX(0);
  assert.equal(batch.wheel.count,4);
  const m = new Matrix4();
  for (let i=0;i<4;i++) {
    batch.wheel.getMatrixAt(i,m);
    near(m.elements[13],.33);
    near(Math.abs(m.elements[12]-x),.795);
    near(Math.abs(m.elements[14]-z),1.35);
    near(m.determinant(),1);
  }
  const speed=k.v;
  assert.equal(t.update(.05,k.x,0,k.z+4,0),true);
  assert.ok(k.v<speed && batch.rear.instanceColor.getX(0)>off);
  assert.equal(batch.light.count,0);
  t.update(0,k.x-8,0,k.z,1);
  assert.equal(batch.light.count,1);
  for (let j=0;j<160;j++) t.update(.05,k.x+8,0,k.z,0,1);
  assert.ok(k.v<k.vmax*.88);
  t.update(.05,k.x+100,0,k.z,0);
  assert.equal(batch.wheel.count,0);
  assert.equal(t.body.count,1);
});

test('使用 Blender 车辆时也只有桥上行人才触发桥面鸣笛和碰撞', () => {
  const t=new Traffic(c,assets);
  t.update(0,16,-2.65,-380,0);
  const car=t.cars.find(k=>k.y>4 && Math.abs(k.x)<50);
  assert.ok(car);
  const x=car.x+4*Math.sin(car.a),z=car.z+4*Math.cos(car.a);
  assert.equal(t.update(0,x,-2.65,z,0),false);
  assert.equal(t.update(0,x,car.y,z,0),true);
  const p={x:car.x,z:car.z};
  t.collide(p,-2.65,.3);
  near(Math.hypot(p.x-car.x,p.z-car.z),0);
  t.collide(p,car.y,.3);
  assert.ok(Math.hypot(p.x-car.x,p.z-car.z)>1);
});

test('四个开场镜头以相同的米制坐标对准地标，宽窄屏均可投影', () => {
  assert.equal(new Set(vistas.map(v=>v.name)).size,vistas.length);
  for (const v of vistas) for (const aspect of [16/9,4/3,9/16]) for (const t of [0,20,60]) {
    const camera=new PerspectiveCamera(58,aspect,.1,1200);
    frameVista(camera,v,t);
    camera.updateMatrixWorld();
    const point=new Vector3(...v.target).project(camera);
    near(point.x,0); near(point.y,0);
    assert.ok(point.z>=-1 && point.z<1 && camera.fov>=45 && camera.fov<80);
    assert.ok(camera.position.distanceTo(new Vector3(...v.eye))<4);
  }
});

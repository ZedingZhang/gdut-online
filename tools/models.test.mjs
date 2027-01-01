// 使用网页实际下载的压缩包以及实际地图，覆盖 Blender ↔ Three.js 的单位、转轴与实例化约定。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Group, Mesh, MeshStandardMaterial, Raycaster, Matrix4, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport('./src/'+name+'.ts')).module;
const { parseModels, parts } = await load('engine/models');
const { Campus, Collider, Surf, pointInPoly, stairRuns } = await load('world/campus');
const { librarySides, libraryBay } = await load('world/libraryPlan');
const { FacadeDetails } = await load('world/facadeDetails');
const { buildDorm, shelterSites } = await load('world/dorms');
const { academicGalleries, academicNumber, walkwaySpans } = await load('world/academic');
const { Assemblies, buildingDetail } = await load('world/architecture');
const { Mesher, ColoredMesher, outward } = await load('world/geo');
const { nameStone, portico } = await load('world/landmarks');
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
const { frameVista, vistas, parseVista, Viewfinder } = await load('game/vistas');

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

test('实景构件用米制局部坐标，金字背靠檐边，教室前窗和楼梯朝向相反', () => {
  near(box('PorticoPier').min.y,0);
  assert.ok(box('PorticoPier').max.y >= portico.height + box('PorticoGrid').min.y);
  near(box('PorticoGrid').max.x,-box('PorticoGrid').min.x,.03);
  assert.ok(box('FloodHead').max.y < .34);
  for (const name of ['TeachLetter','Numeral1','Numeral2','Numeral3','Numeral4','Numeral5','Numeral6']) {
    const b = box(name);
    assert.ok(b.min.z > -.01 && b.max.z > .1 && b.max.z < .2, name);
  }
  assert.ok(box('AcademicWindow').max.z > .3 && box('AcademicWindow').min.z > -.1);
  assert.ok(box('AcademicStair').min.z < -3 && box('AcademicStair').max.z < .2);
  near(box('LibraryScreen').max.y,5.25,.01);
  near(box('LibraryPier').max.y,3*c.floor,.01);
  assert.ok(box('LibraryName').max.z>.15);
});

test('六组宽梯的休息平台与相邻踏步精确衔接，平台全长为同一地面高度', () => {
  const wide=c.stairs.filter(s=>s.w>10);
  assert.equal(wide.length,6);
  for(const stair of wide) {
    const runs=stairRuns(stair);
    assert.equal(runs.length,stair.lib ? 3 : 5);
    const steps=runs.filter(f=>f.rise).map(f=>f.steps);
    assert.deepEqual(steps,stair.lib ? [13,13] : [8,9,8]);
    for (let i=1;i<runs.length;i++) {
      const p=runs[i-1], f=runs[i];
      near(p.ax+p.dx,f.ax);
      near(p.az+p.dz,f.az);
      near(p.start+p.rise,f.start);
      if (i%2) {
        near(f.rise,0);
        near(f.length,stair.lib ? 3.4 : 2.6);
        for (const t of [.02,.5,.98]) near(c.heightAt(f.ax+t*f.dx,f.az+t*f.dz,f.start),f.start);
      }
    }
  }
});

test('图书馆主立面九跨连续，馆名正对中梯，只有北翼三跨降至 8.4 米', () => {
  const b=c.building('图书馆'), [,mid,drop,cube]=b.slabs;
  near(cube.y1,b.h);
  near(cube.y0,drop.y1);
  near(mid.y1,cube.y0);
  const sides=librarySides(cube.polys[0][0]), east=sides.find(s=>s.east);
  let titles=0;
  for (const s of sides) for (let j=-1;j<4;j++) {
    let last=0;
    for (let k=0;k<9;k++) {
      const bay=libraryBay(s,j,k);
      if (!bay) {
        assert.equal(j,-1);
        continue;
      }
      if (j>=0) near(bay.a,last);
      assert.ok(bay.w>4.35);
      last=bay.b;
      if (bay.title) {
        titles++;
        assert.equal(s,east);
        assert.equal(bay.lip,'white');
        near(s.at(bay.mid,0)[1],-20.26);
      }
    }
    if (j>=0) near(last,s.e.L);
  }
  assert.equal(titles,1);
  for(let k=0;k<9;k++) {
    const [x,z]=east.at(libraryBay(east,0,k).mid,1.9);
    assert.equal(!!libraryBay(east,-1,k),k>=6);
    assert.equal(pointInPoly(x,z,drop.polys[0]),k>=6);
    near(c.ceilingAt(x,z,c.floor), k>=6 ? 8.4 : 12.6);
  }
});

test('六座教学楼的双面楼号与屋面共用转角，教六北侧连廊留出通行口', () => {
  const blocks=c.buildings.filter(academicNumber);
  assert.equal(blocks.length,6);
  for(const b of blocks) {
    const parts=new Assemblies(), group=new Group();
    academicGalleries(b,c,new ColoredMesher(),parts);
    parts.install(group,assets,new MeshStandardMaterial());
    const glyph=group.getObjectByName('TeachLetter'), number=group.getObjectByName('Numeral'+academicNumber(b));
    assert.equal(glyph.count,2);
    assert.equal(number.count,2);
    assert.ok(group.getObjectByName('AcademicLantern').count>=1);
    for (const name of ['IncubatorSign','CollegeSign']) {
      const board=group.getObjectByName(name);
      assert.equal(!!board,b.short==='教六');
      if (board) {
        assert.equal(board.count,1);
        const bounds=box(name);
        assert.ok(bounds.max.x>5.6 && bounds.min.z<-.235 && bounds.max.z>.065);
      }
    }
    for(let i=0;i<2;i++) {
      const matrix=new Matrix4();
      glyph.getMatrixAt(i,matrix);
      const dir=new Vector3(0,0,1).transformDirection(matrix);
      near(dir.x,i===1?-1:0); near(dir.z,i===1?0:-1);
      near(matrix.elements[13],b.h+3.61,.01);
    }
  }
  const line=outward(c.building('教学六号楼').ledge[0][0],false).find(e=>e.nz<-.97 && e.az<-285 && e.ax>49 && e.bx<49);
  const runs=walkwaySpans(line,c.floor,c);
  assert.equal(runs.length,2);
  assert.ok(runs[1][0]-runs[0][1]>3);
  for (const [a,d] of runs) assert.ok(49>line.ax-a || 49<line.ax-d);
});

test('宿舍屋顶楼梯开口位于实体楼板内，68 座楼梯棚都避开天井', () => {
  const blocks=c.buildings.filter(b=>b.dorm);
  const stairs=[];
  for (const b of blocks) for (const p of b.dorm.upper) {
    const sites=shelterSites(p);
    assert.equal(sites.length,2,b.name);
    for (const {x,z,hatch} of sites) {
      const q=b.dorm.deck.find(poly=>pointInPoly(x,z,poly));
      assert.ok(q,b.name);
      for(let i=0;i<hatch.length;i+=2) assert.ok(pointInPoly(hatch[i],hatch[i+1],q),b.name);
      for(const dx of [-2.8,2.8]) for(const dz of [-2.85,2.85]) assert.ok(pointInPoly(x+dx,z+dz,q));
      stairs.push([x,z]);
    }
  }
  assert.equal(stairs.length,68);
  const b=c.building('东区五栋'), shells=new ColoredMesher(), parts=new Assemblies();
  const n=b.dorm.deck.map(p=>p.length);
  buildDorm(b,b.dorm,0,new Mesher().attr('aB',4),shells,new Mesher(),parts);
  assert.deepEqual(b.dorm.deck.map(p=>p.length),n);
  const group=new Group(), finish=new MeshStandardMaterial();
  parts.install(group,assets,finish);
  const roof=new Mesh(shells.build(),finish);
  for (const {x,z} of shelterSites(b.dorm.upper[0])) {
    const hit = dx => new Raycaster(new Vector3(x+dx,b.h+1,z+.4),new Vector3(0,-1,0),0,2).intersectObject(roof);
    assert.equal(hit(0).length,0);
    assert.ok(hit(2).length>0);
  }
  assert.equal(group.getObjectByName('ResidencePavilion').count,2);
  assert.ok(box('ResidencePavilion').min.y < -3 && box('ResidencePavilion').max.y > 3.95);
});

test('宿舍近景使用实际压缩件，镜像后共用隔墙，衣钩与吊杆相交，转头时整批剔除', () => {
  const building = c.building('东区五栋');
  const details = new FacadeDetails({buildings:[building]}, {value:0}, assets);
  const cam = new PerspectiveCamera(58,16/9,.1,200);
  cam.position.set(135,11,-526);
  cam.lookAt(120,14,-510); cam.updateMatrixWorld();
  details.update(cam,'high');
  const group = details.group;
  for (const name of ['LaundryBay','LaundryBayRight','HeatPumpRight','condenser','ResidenceRail',
                      'ServiceLouvre','ResidenceWindow','shirts','trousers']) {
    const mesh=group.getObjectByName(name);
    assert.ok(mesh.visible && mesh.count>0 && mesh.count<=mesh.instanceMatrix.count,name);
    const matrix=new Matrix4();
    for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix);
      assert.ok(matrix.determinant()>0,name);
    }
  }
  assert.equal(group.getObjectByName('condenser').geometry,assets.HeatPump);
  assert.equal(group.getObjectByName('shirts').geometry,assets.DryingTee);
  assert.equal(group.getObjectByName('trousers').geometry,assets.DryingPants);
  const right=group.getObjectByName('HeatPumpRight').geometry;
  right.computeBoundingBox();
  near(right.boundingBox.min.x,3.6-box('HeatPump').max.x);
  assert.ok(box('HeatPump').min.x>3 && right.boundingBox.max.x<.6);
  for(const key of ['DryingTee','DryingPants']) {
    const b=box(key);
    assert.ok(b.min.y>1.23 && b.max.y>2.52 && b.min.z<.68 && b.max.z>.68);
  }
  const left=group.getObjectByName('LaundryBay').geometry, paired=group.getObjectByName('LaundryBayRight').geometry;
  for (let i=0;i<left.index.count;i+=3) {
    assert.equal(left.index.getX(i),paired.index.getX(i+1));
    assert.equal(left.index.getX(i+1),paired.index.getX(i));
  }
  cam.lookAt(135,11,-590); cam.updateMatrixWorld();
  details.update(cam,'high');
  assert.ok(group.children.every(m=>m.count===0 && !m.visible));
});

test('远处柱廊和楼梯棚保留轮廓，放大取景或走近时切回原网格', () => {
  const parts = new Assemblies(), group = new Group(), camera = new PerspectiveCamera(58,16/9,.1,2000);
  const profiles = ['PorticoPier','AcademicGallery','AcademicDoor','ResidencePavilion'];
  for (const name of [...profiles,'AcademicWindow','RainLeader','LibraryName']) parts.put(name,0,0,0);
  parts.install(group,assets,new MeshStandardMaterial());
  group.updateMatrixWorld();
  const update = buildingDetail(group), find = name => group.getObjectByName(name);
  camera.position.set(0,2,870);
  update(camera,'high');
  for (const name of profiles) {
    const mesh = find(name);
    assert.ok(mesh.visible && mesh.geometry.index.count < assets[name].index.count,name);
    const uv = mesh.geometry.getAttribute('uv');
    assert.ok(uv.count>0 && uv.count===mesh.geometry.getAttribute('color').count);
    near(uv.getX(0),.71); near(uv.getY(0),.03);
  }
  assert.ok(!find('AcademicWindow').visible && !find('RainLeader').visible);
  assert.ok(find('LibraryName').visible && find('LibraryName').geometry===assets.LibraryName);
  camera.position.z = 297;
  camera.fov = 15;
  camera.updateProjectionMatrix();
  update(camera,'high');
  assert.ok(group.children.every(o => o.visible && o.geometry===assets[o.name]));
  camera.fov = 58;
  camera.updateProjectionMatrix();
  update(camera,'low');
  assert.equal(find('AcademicWindow').visible,false);
  camera.position.z = 32;
  update(camera,'low');
  assert.ok(group.children.every(o => o.visible && o.geometry===assets[o.name]));
});

test('每个取景机位的直达地址唯一，宽窄屏对准目标，切换时复位变焦和拖动', () => {
  const view = new Viewfinder(), hashes=new Set();
  assert.equal(new Set(vistas.map(v=>v.name)).size,vistas.length);
  for (const id of ['#gate','#library','#teaching','#dorm']) assert.ok(parseVista(id));
  for (const bad of ['','#','#/gate','#library/no-such-shot','#dorm/night/2','#gate/__proto__']) {
    assert.equal(parseVista(bad),undefined);
  }
  for (const [index,place] of vistas.entries()) for (const [shot,v] of place.shots.entries()) {
    view.select(index,shot);
    assert.equal(view.zoom,1);
    assert.equal(view.yaw,0);
    assert.equal(view.pitch,0);
    assert.deepEqual(parseVista(view.hash),{index,shot});
    assert.ok(!hashes.has(view.hash));
    hashes.add(view.hash);
    for (const aspect of [16/9,4/3,9/16]) for (const t of [0,20,60]) {
      const camera=new PerspectiveCamera(58,aspect,.1,1200);
      frameVista(camera,view,t);
      camera.updateMatrixWorld();
      const point=new Vector3(...(aspect<.58 && v.portrait || v.target)).project(camera);
      near(point.x,0); near(point.y,0);
      assert.ok(point.z>=-1 && point.z<1 && camera.fov>=30 && camera.fov<80);
      assert.ok(camera.position.distanceTo(new Vector3(...v.eye))<4);
    }
    view.magnify(30);
    view.pan(10,-10);
    assert.equal(view.zoom,4);
    assert.ok(view.yaw>0 && view.pitch<0);
  }
  assert.equal(hashes.size,16);
  view.select(-1);
  assert.equal(view.index,vistas.length-1);
  view.select(vistas.length);
  assert.equal(view.index,0);
});

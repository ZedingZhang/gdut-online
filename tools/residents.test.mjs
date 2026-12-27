import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Scene, Texture, Vector3 } from 'three';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport('./src/'+name+'.ts')).module;
const { Campus, doorPoint, Surf }=await load('world/campus');
const { buildRacks }=await load('world/parking');
const { EAST, OUTSIDE, DINING, TEACHING, VENUES, atDoor, approach, lane, pocket, seatFor, ResidentRoutes }=await load('interior/residentRoutes');
const { diningHall, classroom }=await load('interior/residentSchedule');
const { NEIGHBOURS, EastDorm, floorY, roomX }=await load('interior/eastDorm');
const { buildLevels }=await load('interior/dormLevels');
const { DormLife }=await load('interior/dormLife');
const { dressResidents }=await load('interior/dormResidents');
const { exteriorPassages, dressPassage }=await load('interior/passageView');
const { walkRoute }=await load('game/navigation');
const { Crowd }=await load('actors/crowd');
const { keepBikeOffSteps }=await load('actors/bike');

const campus=new Campus();
campus.rasterSurfaces=()=>{};
campus.decode(JSON.parse(readFileSync(new URL('../public/campus.json',import.meta.url),'utf8')));
campus.groundSurface=()=>Surf.Grass;
const racks=buildRacks(campus);
const dorm=new EastDorm();
buildLevels(dorm);
const routes=new ResidentRoutes(campus,racks);
exteriorPassages(new Scene(),routes);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' ≠ '+b);

test('东五、两座饭堂和两座教学楼的导航、存档落点都在门厅外，玩家不能挤进门扇',()=>{
  assert.equal(routes.gates.size,5);
  for (const {door,outer} of routes.gates.values()) {
    const [x,y,z]=doorPoint(door);
    assert.equal(campus.collider.resolve({x,z},y,.35),false);
    const old=atDoor(door,1.4);
    const back=campus.restorePosition(old.x,old.y,old.z);
    near(dist(back,{x,y,z}),0);
    const entered=atDoor(outer,.25);
    assert.ok(campus.collider.resolve(entered,y,.35));
    assert.ok(dist(entered,outer)>.47);
    const path=walkRoute(campus,{x:0,y:0,z:0},[x,y,z]);
    assert.ok(path.length>3);
    assert.deepEqual(path.at(-1),[x,y,z]);
  }
});

test('五个门厅留出进出通道，过路车流绕到门前外侧，玩家导航仍保留原节点',()=>{
  const doors=VENUES.map(v=>routes.gates.get(v).door);
  const original=campus.gn.slice();
  const crowd=new Crowd(campus,{racks},8,1,doors,NEIGHBOURS.length);
  assert.deepEqual(campus.gn,original);
  for(const door of doors){
    const node=campus.nearestNode(door.x+door.nx*1.5,door.z+door.nz*1.5,door.y);
    assert.equal(crowd.doorNodes.has(node),false);
    const x=crowd.lanes[node*3]-door.x, z=crowd.lanes[node*3+2]-door.z;
    assert.ok(x*door.nx+z*door.nz>door.porch+3);
    for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2]){
      const p=atDoor(door,door.porch+.4);
      keepBikeOffSteps(campus,p,door.y,angle,1);
      const out=(p.x-door.x)*door.nx+(p.z-door.z)*door.nz;
      assert.ok(out>door.porch+approach+.7);
    }
  }
});

test('饭堂和教室各有不重叠的靠边座位，避开主角座位',()=>{
  const booked=new Set();
  for(let i=0;i<NEIGHBOURS.length;i++) {
    for(const v of [diningHall(i),classroom(i)]) {
      const s=seatFor(v,i), meal=DINING.includes(v), key=v+'-'+s.seat;
      assert.ok(!booked.has(key));
      booked.add(key);
      assert.notEqual(s.seat,meal?37:23);
      if (meal) {
        const table=Math.floor(s.seat/4);
        assert.ok(s.seat<80 && s.seat%2===0);
        near(s.x,-9.8+4.7*Math.floor(table/4)-.48);
        near(s.z,-2.8+2.9*(table%4)+(s.seat%4===0?-.72:.72));
        assert.ok(s.aisle<s.x-1.6);
      } else {
        assert.ok(s.seat<77 && s.seat%11===10);
        near(s.x,1.32+2.5*.58);
        near(s.z,1.6-Math.floor(s.seat/11));
        assert.ok(s.aisle>s.x+1);
      }
    }
  }
});

test('完整工作日逐帧跟踪，固定住户从各自寝室走到饭堂和教室再回原房，只有门闭合后才换景',()=>{
  const life=new DormLife(dorm,6,routes,1), dt=1/30;
  const log=life.people.map(r=>({r,look:r.look,x:r.x,y:r.y,z:r.z,place:r.place,phase:'home',
    events:[],stairs:0,home:0,door:0}));
  let road=0, grade=0, transfers=0;
  for(let i=0;i<18*300/dt;i++){
    life.update(dt,6+i*dt/300);
    for(const item of log){
      const {r}=item, a=r.outing;
      if (r.place!==item.place) {
        const leaving=r.place===OUTSIDE;
        assert.equal(item.place===OUTSIDE,!leaving);
        const g=routes.gates.get(leaving?item.place:r.place);
        assert.equal(g.user,r.id);
        assert.equal(g.inside,0); assert.equal(g.outside,0);
        assert.equal(a.phase,'emerge');
        assert.equal(item.phase,'through');
        const before=leaving?g.inner:g.outer, after=leaving?g.outer:g.inner;
        near((item.x-before.x)*before.nx+(item.z-before.z)*before.nz,-pocket);
        near((r.x-after.x)*after.nx+(r.z-after.z)*after.nz,-pocket);
        transfers++;
      } else if (dist(r,item)>.091) assert.fail(r.id+' 位置跳变 '+dist(r,item));
      if (r.look!==item.look) assert.fail('途中替换了人物');
      if (a.phase==='road') {
        road++;
        near(r.y,campus.heightAt(r.x,r.z,r.y));
        if (r.y<-1.7) grade++;
        const p={x:r.x,y:r.y,z:r.z};
        routes.rows.avoid(p,false);
        if (dist(p,r)>.002) assert.fail('走进停车区 '+r.id);
        if (campus.collider.resolve(p,r.y,.245)) assert.fail('穿入建筑 '+r.id);
      }
      if (r.place===EAST && r.activity!=='away') {
        if (Math.abs(item.y-r.y)>.001 && item.place===EAST) item.stairs++;
        if (r.leaf) item.door++;
        if (r.activity==='home' && item.events.at(-1)==='emerge') {
          item.home++;
          near(r.x,roomX(r.id)+.074);
          near(r.y,floorY(r.floor));
          assert.equal(r.leaf,0);
          item.events.push('returned');
        }
      }
      if (a.phase!==item.phase) {
        if (a.phase!=='home') item.events.push(a.phase);
        if (a.phase==='eat' || a.phase==='class') {
          const meal=a.phase==='eat', place=meal?diningHall(a.index):classroom(a.index);
          assert.equal(r.place,place);
          assert.ok(a.seated);
          assert.equal(a.tray,meal);
          if (!meal) assert.ok(a.lecture);
          const s=seatFor(place,a.index);
          near(r.x,s.x); near(r.z,s.z);
        }
        item.phase=a.phase;
      }
      item.place=r.place; item.x=r.x; item.y=r.y; item.z=r.z;
    }
  }
  assert.ok(road>10000 && grade>100 && transfers>=NEIGHBOURS.length*6);
  let chain=0;
  for(const {r,stairs,door,home,events} of log){
    assert.equal(r.place,EAST);
    assert.equal(r.activity,'home');
    assert.ok(door>50 && (r.floor===1 || stairs>80));
    assert.ok(home>=1,r.id+' 没有走回寝室');
    const meal=events.indexOf('eat'), lesson=events.indexOf('class');
    assert.ok(meal>0 && lesson>0);
    assert.deepEqual(events.slice(meal-4,meal+5),['counter','order','chair','sit','eat','stand','returnTray','drop','exit']);
    assert.deepEqual(events.slice(lesson-2,lesson+3),['chair','sit','class','stand','exit']);
    if (lesson>meal && !events.slice(meal,lesson).includes('returned')) chain++;
  }
  assert.ok(chain>0,'缺少吃完饭直接去上课的同学');
});

function waitFor(life,check,limit=1200) {
  for(let i=0;i<limit*5;i++){
    if (check()) return;
    life.update(.2,0);
  }
  assert.fail('住户在限定时间内未走到指定位置');
}

test('换景时复用原骨骼，人物、脚影和碰撞只保留在所在场景，视角切换不影响过门',()=>{
  const life=new DormLife(dorm,6,routes,1);
  const road={scene:new Scene(),campus}, gate=routes.gates.get(EAST);
  const hall={scene:new Scene(),access:dorm,passage:gate,
    heightAt:dorm.heightAt.bind(dorm),flightAt:dorm.flightAt.bind(dorm)};
  const view=dressResidents(road,life,new Texture());
  const door=dressPassage(hall.scene,gate);
  const groups=road.scene.children.filter(o=>o.isGroup);
  const watcher=new Vector3();
  waitFor(life,()=>life.people.some(r=>r.place===EAST && r.outing.phase==='through'));
  const r=life.people.find(r=>r.outing.phase==='through'), group=groups[life.people.indexOf(r)];
  const mesh=group.children.find(m=>m.isSkinnedMesh), rig=mesh.skeleton;
  const frame=(stage,visible)=>{
    const prev={...r};
    view.attach(stage);
    view.pose(1/60,watcher.copy(r));
    assert.equal(group.parent,stage.scene);
    assert.equal(group.visible,visible);
    assert.equal(mesh.skeleton,rig);
    assert.equal(dist(r,prev),0);
    assert.equal(dist(group.position,r),0);
    const p={x:r.x+.2,z:r.z};
    life.collide(p,r.y,.32,stage===road?OUTSIDE:EAST);
    assert.equal(p.x>r.x+.45,visible);
    const shadows=stage.scene.children.find(o=>o.isInstancedMesh);
    assert.ok(shadows && shadows.count===2*groups.filter(o=>o.visible).length);
  };
  let opened=false,closed=false;
  for(let i=0;i<180;i++){
    life.update(1/30,0); door();
    if(gate.inside>.99) opened=true;
    if(opened && !gate.inside && r.place===EAST) closed=true;
    if(i%7===0) {
      frame(hall,r.place===EAST);
      frame(road,r.place===OUTSIDE);
    }
  }
  assert.ok(opened && closed);
  assert.equal(r.place,OUTSIDE);
  assert.equal(r.outing.phase,'road');
  frame(road,true);
  assert.equal(hall.scene.children.filter(o=>o.isGroup).length,1);
  view.dispose();
  assert.ok(groups.every(o=>o.parent===null));
  // 接下来的用餐、听课和回寝无需相机或任一室内场景存活。
  life.update(18*300,0);
  assert.equal(r.place,EAST);
  assert.equal(r.activity,'home');
});

test('玩家在门垫和校道入口驻足时住户能错身，堵住一侧时先等待再接着走',()=>{
  const life=new DormLife(dorm,6,routes,1);
  const gate=routes.gates.get(EAST);
  waitFor(life,()=>gate.user!==undefined && gate.inside>.8);
  const r=life.people.find(r=>r.id===gate.user);
  const blocker=atDoor(gate.outer,approach,-lane);
  life.update(12,0,blocker,OUTSIDE);
  assert.equal(r.place,OUTSIDE);
  assert.equal(r.outing.phase,'emerge');
  assert.equal(gate.user,r.id);
  assert.ok(dist(r,blocker)>=.50);
  const center=atDoor(gate.outer,.9);
  life.update(3,0,center,OUTSIDE);
  assert.equal(r.outing.phase,'road');
  const visited=new Set();
  for(let i=0;i<16*300;i++){
    life.update(1,0,center,OUTSIDE);
    for (const q of life.people) {
      if(q.place===OUTSIDE) assert.ok(dist(q,center)>.5);
      if(q.outing.phase==='class') visited.add(q.id);
    }
  }
  assert.equal(visited.size,NEIGHBOURS.length);
  life.update(2*300,0);
  assert.ok(life.people.every(q=>q.place===EAST && q.activity==='home'));
});

test('东五门内长时间被玩家占用，午间排队的人等玩家离开后依次出门，夜里能回原寝室',()=>{
  const life=new DormLife(dorm,6,routes,1);
  const {inner}=routes.gates.get(EAST), player=atDoor(inner,approach,lane);
  life.update(5.55*300,0);
  let peak=0;
  for(let i=0;i<2.45*300;i++){
    life.update(1,0,player,EAST);
    let line=0;
    for (const r of life.people) {
      if (r.place!==EAST) continue;
      const gap=dist(r,player);
      assert.ok(gap>.49);
      if (gap<3 && r.stop.exit) line++;
    }
    peak=Math.max(peak,line);
  }
  assert.ok(peak>=3);
  const waiting=life.people.filter(r=>r.place===EAST && r.stop.exit && r.activity==='out');
  assert.ok(waiting.length>=2);
  waitFor(life,()=>waiting.every(r=>r.place===OUTSIDE),75);
  life.update(10*300,0);
  for(const r of life.people){
    assert.equal(r.place,EAST);
    assert.equal(r.activity,'home');
    near(r.x,roomX(r.id)+.074);
  }
});

test('周末照常进食和自习，快进及跨日不会重选住户，也不会把住户拉回已关闭的场景',()=>{
  const life=new DormLife(dorm,8.2,routes,6);
  const people=life.people.slice(), seen=new Set();
  assert.ok(people.some(r=>r.place!==EAST));
  for(let i=0;i<58;i++){
    life.update(75,0);
    for (const q of people) if (q.outing.phase==='class') {
      assert.equal(q.outing.lecture,false);
      seen.add(q.id);
    }
  }
  assert.equal(seen.size,NEIGHBOURS.length);
  life.update(9.5*300,0);
  assert.ok(people.every((r,i)=>life.people[i]===r));
  assert.ok(people.some(r=>r.place!==EAST));
  life.update(17*300,0);
  assert.ok(people.every(r=>r.place===EAST && r.activity==='home' && r.leaf===0));
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MeshStandardMaterial, PerspectiveCamera, Scene, Texture, Vector3 } from 'three';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport('./src/world/'+name+'.ts')).module;
const { Campus, Collider, solidStair, pointInPoly } = await load('campus');
const { grade, lower } = await load('crossing');
const { Mesher, ColoredMesher } = await load('geo');
const { entryWall, FASCIA } = await load('dormPlan');
const { FacadeDetails } = await load('facadeDetails');
const { buildDorm, guardMaterial } = await load('dorms');
const { buildBalconies, buildHallRoof, buildRooftop, flatBalcony, flatBays, hallBounds, hasBalconies } = await load('apartments');
const { buildKerbs, crossingStripes, isCarRoad, KERB, kerbRuns, RoadIndex, roadDetails } = await load('kerbs');
const { graphClearance, layPlants, plantGeometry } = await load('planting');
const { crownClumps, treeGeo } = await load('trees');
const { gateFootprints, nameStone, balconyColumns, floodlights } = await load('landmarks');
const { graniteGeometry } = await load('gate');
const { librarySides, libraryColumns } = await load('libraryPlan');
const { campusPaving } = await load('paving');
const { buildStadium, centralStand } = await load('stadium');
const { RunningLoop, track, sprintLines } = await load('track');
const { Player, FollowCam } = (await runnerImport('./src/actors/player.ts')).module;
const { DEFAULT_LOOK } = (await runnerImport('./src/game/start.ts')).module;
const { Game } = (await runnerImport('./src/game/game.ts')).module;
const { Places } = (await runnerImport('./src/game/places.ts')).module;
const { Kit, Room } = (await runnerImport('./src/interior/room.ts')).module;
const { buildDormRoom } = (await runnerImport('./src/interior/dorm.ts')).module;
const { EastDorm, LEAF, LOBBY, STAIRS, TURN, LEFT, floorFlights, floorY, NEIGHBOURS, roomX } = (await runnerImport('./src/interior/eastDorm.ts')).module;
const { DormLife } = (await runnerImport('./src/interior/dormLife.ts')).module;
const { dressResidents } = (await runnerImport('./src/interior/dormResidents.ts')).module;
const { neighbourRoom } = (await runnerImport('./src/interior/neighbourRoom.ts')).module;
const { dormRoute } = (await runnerImport('./src/ui/dormMap.ts')).module;
const { roomDoor } = (await runnerImport('./src/interior/dormLevels.ts')).module;
const { makeRng } = (await runnerImport('./src/util/math.ts')).module;

const campus = new Campus();
campus.rasterSurfaces = () => {}; // 不依赖浏览器，直接采样楼板、坡面和碰撞。
campus.decode(JSON.parse(readFileSync(new URL('../public/campus.json',import.meta.url),'utf8')));

const near = (a,b,tolerance=.001) => assert.ok(Math.abs(a-b)<tolerance, a+' ≠ '+b);
function validate(geometry) {
  const { position } = geometry.attributes;
  assert.ok(position.count > 0);
  for (const [key,attr] of Object.entries(geometry.attributes)) {
    assert.equal(attr.count,position.count,key+' 顶点数量');
    assert.ok(attr.array.every(Number.isFinite),key+' 有无效数值');
  }
  if (geometry.index) {
    assert.equal(geometry.index.count%3,0);
    assert.ok(geometry.index.array.every(i => i<position.count));
  }
}

// 每 10 cm 查询一次实际玩家使用的支撑面和碰撞，连同平台端点一起走。
function walk(points,y) {
  for (let n=1;n<points.length;n++) {
    const [ax,az] = points[n-1], [bx,bz] = points[n];
    const count = Math.ceil(10*Math.hypot(bx-ax,bz-az));
    for (let i=0;i<=count;i++) {
      const p = { x:ax+(bx-ax)*i/count, z:az+(bz-az)*i/count };
      const next = campus.heightAt(p.x,p.z,y);
      near(next,y,.14);
      assert.equal(campus.collider.resolve(p,next,.35),false,'路线碰撞 '+JSON.stringify(p));
      y = next;
    }
  }
  return y;
}

test('校名石与花坡会挡住人物，读档时不会困在新模型里', () => {
  const { x,z,height } = nameStone, stone = graniteGeometry();
  validate(stone);
  stone.computeBoundingBox();
  near(stone.boundingBox.max.y,height,.03);
  assert.ok(campus.collider.ray(x,1.6,z+6,x,1.6,z-3)<.8);
  assert.equal(campus.collider.ray(x,height+1,z+6,x,height+1,z-3),1);
  const { beds } = gateFootprints(campus.stairs);
  assert.equal(beds.length,3);
  for (const ring of beds) {
    const u = (ring[0]+ring[2]+ring[4]+ring[6])/4, v = (ring[1]+ring[3]+ring[5]+ring[7])/4;
    const p = campus.restorePosition(u,0,v);
    assert.ok(p.z>Math.max(ring[5],ring[7]));
    assert.equal(campus.collider.resolve(p,p.y,.34),false);
  }
  assert.ok(campus.restorePosition(x,0,z).z>z+1.5);
});

test('正门与图书馆六组宽梯，从左右两侧和中间都可双向走上平台', () => {
  const stairs = campus.stairs.filter(s=>solidStair(s) && s.w>10);
  assert.equal(stairs.length,6);
  for (const s of stairs) {
    const [x,z,u,v] = s.pts, len = Math.hypot(u-x,v-z);
    const dx = (u-x)/len, dz = (v-z)/len;
    for (const offset of [-.38*s.w,-1,0,1,.38*s.w]) {
      const path = [-.5,len+.5].map(t=>[x+dx*t-dz*offset,z+dz*t+dx*offset]);
      near(walk(path,s.y[0]),s.y[1]);
      near(walk(path.reverse(),s.y[1]),s.y[0]);
    }
    near(campus.restorePosition((x+u)/2,0,(z+v)/2).y,campus.floor/2);
  }
});

test('图书馆外屏每面九跨，主入口和东侧中梯同轴', () => {
  const outline = campus.building('图书馆').slabs.at(-1).polys[0][0];
  const walls = librarySides(outline);
  assert.equal(walls.length,4);
  for (const w of walls) {
    assert.equal(w.stops.length,10);
    assert.ok(w.stops.slice(1).every((n,i)=>n-w.stops[i]>6));
  }
  const east = walls.find(w=>w.east), [x,z] = east.at(east.center,0);
  const front = campus.stairs.find(s=>s.lib && s.w>13);
  near(z,front.pts[1],.01);
  assert.ok(front.pts[0]-x>3);
  const columns = libraryColumns(outline);
  assert.equal(columns.length,36);
  for (const [x,z] of columns) assert.ok(campus.collider.resolve({x,z},campus.floor,.32));
});

test('旧存档停在架空层或桥下时不会被送到顶层，新柱子会将人移到外侧', () => {
  for (const [x,z] of [[154,-45],[323,403],[44,-281],[190,333]]) {
    assert.ok(campus.ceilingAt(x,z,0)>3 && campus.ceilingAt(x,z,0)<4);
    assert.equal(campus.restorePosition(x,0,z).y,0);
  }
  assert.ok(campus.restorePosition(16,0,-380).y<-2);
  assert.ok(campus.restorePosition(16,4.2,-380).y>4);
  for (const {x,z} of [...balconyColumns,...floodlights]) {
    const p = campus.restorePosition(x,0,z);
    assert.ok(Math.hypot(p.x-x,p.z-z)>.7,'柱位 '+x+' '+z);
  }
  assert.deepEqual(campus.restorePosition(541,2.1,18),{x:541,y:2.1,z:18});
});

test('校门花坡顶沿与平台重叠时，存档保留楼层及所在位置', () => {
  for (const x of [309,339,374]) {
    const z = 405.18;
    near(campus.heightAt(x,z,campus.floor),campus.floor);
    const p = campus.restorePosition(x,campus.floor,z);
    near(p.y,campus.floor); near(p.x,x); near(p.z,z);
    assert.ok(campus.restorePosition(x,0,z).z>419);
  }
});

test('挑战路彩色车道、单车图标与路口标线贴合桥下坡面', () => {
  const road=new Mesher(), white=new Mesher(), yellow=new Mesher();
  const { red,blue,squares,bands } = campusPaving(campus,road,white,yellow);
  for (const m of [road,white,yellow,blue,red,squares,bands]) {
    validate(m.build());
    for (const i of new Set(m.idx)) {
      const [x,y,z] = m.pos.slice(3*i,3*i+3);
      near(y,grade(lower,x,z));
    }
  }
});

test('贴着 416 门框开门后可走进宿舍，领取快递奖励时放下双手，出门再进不重复交付', async()=>{
  const {r,player,input}=eastWalk(), p=player.pos;
  const handed=[];
  let parcel=1;
  const g={
    player, room:r, parcel:{}, card:{}, s:{d:{}}, audio:{open(){}}, ui:{talk:async()=>{}},
    questStep:id=>id==='parcel'?parcel:undefined, exec:fn=>fn(),
    advance:id=>{handed.push(id); parcel=99; Game.prototype.refreshCarry.call(g);},
  };
  const places=g.places=new Places(g);
  Game.prototype.refreshCarry.call(g);
  assert.equal(player.human.hold,2);
  for(const x of [-.6,.59]) {
    player.place(x,0,4.1,Math.PI);
    for(let i=0;i<24;i++) player.update(1/24,input,Math.PI);
    assert.ok(p.z>LEAF.z+.29);
    await places.roomAct('door416');
    for(let i=0;i<56 && p.z>1.35;i++) {
      player.update(1/24,input,Math.PI);
      places.update(1/24);
      if(p.z>=LEAF.z) assert.equal(g.parcel.visible,x<0);
    }
    await Promise.resolve();
    assert.ok(p.z<=1.35);
    assert.deepEqual(handed,['parcel']);
    assert.equal(g.parcel.visible,false);
    assert.equal(player.human.hold,0);
    r.access.stepDoor(.016,{x:0,y:0,z:4});
    r.access.stepDoor(.52,{x:0,y:0,z:4});
    near(r.access.angle,0);
  }
});

test('中心场看台七个膜顶完整，前排通道和两侧外梯连通', () => {
  const stands = campus.buildings.filter(centralStand);
  assert.equal(stands.length,1);
  const model = buildStadium(stands[0],new MeshStandardMaterial(),{value:1});
  let peaks = 0;
  for (const m of model.children) {
    validate(m.geometry);
    const p = m.geometry.attributes.position;
    for (let i=0;i<p.count;i++) if (Math.abs(p.getY(i)-22.78)<.01) peaks++;
  }
  assert.equal(peaks,7);
  const path = [[-320,-254.9],[-320.08,-263.8],[-322,-264.1],[-322.18,-239.1],[-320.05,-238.6],[-320.08,-248]];
  for (const points of [path,[...path].reverse()]) {
    near(walk(points.slice(0,3),0),campus.floor);
    near(walk(points.slice(2,4),campus.floor),campus.floor);
    near(walk(points.slice(3),campus.floor),0);
  }
});

test('800 米起跑线、比赛和道次吻合，两圈连续，过弯不跳道', () => {
  const main = campus.tracks.find(t=>t.name.includes('中心体育场'));
  assert.equal(main.lanes.length,track.lanes+1);
  assert.deepEqual(main.mid.slice(0,2),main.mid.slice(-2));
  const loop = new RunningLoop(main.mid);
  near(loop.L,400,.03);
  const {x,z} = track.start, [start,drift] = loop.project(x,z);
  near(drift,0);
  const m = new Mesher();
  sprintLines(m);
  validate(m.build());
  assert.ok(m.pos.some((v,i)=>i%3===2 && Math.abs(v-z)<.08));
  for (const lane of [-1,0,1,2,6]) {
    const off = lane*track.stride;
    const [u,v,yaw] = loop.at(start,off);
    near(u,x-off); near(v,z); near(yaw,0);
    // 每个折点前后各取一毫米，防止沿外道运动时突然横移。
    for (const d of loop.s) {
      const [ax,az] = loop.at(d-.001,off), [bx,bz] = loop.at(d+.001,off);
      assert.ok(Math.hypot(ax-bx,az-bz)<.004);
    }
    for (let step=0;step<=800;step++) {
      const d=start+step*loop.L/400, [u,v] = loop.at(d,off);
      const [s,error] = loop.project(u,v);
      near(error,Math.abs(off),.03);
      if (!lane) near((s-d)/loop.L,Math.round((s-d)/loop.L));
      assert.ok(error<8);
      assert.equal(campus.collider.resolve({x:u,z:v},0,.35),false);
    }
  }
});

test('宿舍门厅和铺装衔接，柱廊可通行且避雨，柱脚有碰撞', () => {
  const dorms = campus.buildings.filter(b => b.campus && b.kind === 'dorm');
  assert.equal(dorms.length, 31);
  for (const b of dorms) {
    const { ground, deck } = b.dorm;
    for (const d of b.doors) {
      assert.ok(pointInPoly(d.x - .3*d.nx, d.z - .3*d.nz, [entryWall(d)]), b.name);
      const [walk] = campus.areas.find(a => a.kind === 'plaza' && a.name === b.name).polys[0];
      const end = (walk[8]-d.x)*d.nx + (walk[9]-d.z)*d.nz;
      assert.ok(end > 1.66, b.name);
      for (let distance = .8; distance < end; distance += .25) {
        const x = d.x + d.nx*distance, z = d.z + d.nz*distance;
        assert.ok(pointInPoly(x,z,[walk]), b.name);
        assert.ok(!campus.collider.resolve({ x, z }, 0, .29), b.name);
        if (distance === .8) near(campus.ceilingAt(x, z, 0), b.fh - FASCIA);
      }
    }
    const columns = ground.filter(([r]) => r.length === 8 && Math.hypot(r[2]-r[0],r[3]-r[1]) < 1);
    assert.ok(columns.length, b.name);
    for (const [r] of columns) {
      const x = (r[0]+r[4])/2, z = (r[1]+r[5])/2;
      assert.ok(deck.some(p => pointInPoly(x,z,p)), b.name);
      assert.ok(b.slabs[0].polys.some(p => pointInPoly(x,z,p)), b.name);
      assert.ok(campus.collider.resolve({ x, z }, 0, .3), b.name);
    }
  }
  // 东区五栋门右的柱廊，沿廊穿过多根柱子之间的连续空档。
  for (let x=132; x<167; x+=.25) {
    assert.ok(!campus.collider.resolve({ x, z:-509.7 }, 0, .31));
    near(campus.ceilingAt(x,-509.7,0), 3.3-FASCIA);
  }
});

test('宿舍各楼翼的天井贯通，屋面和近远景横栏保留开口', () => {
  const facade = new Mesher().attr('aB',4), concrete = new ColoredMesher(), rail = new Mesher();
  for (const b of campus.buildings.filter(b => b.dorm)) {
    const plan = b.dorm;
    assert.equal(plan.upper.length, plan.deck.length);
    for (const p of plan.deck) {
      assert.ok(p.length > 1, b.name);
      for (const r of p.slice(1)) {
        const x = (r[0]+r[4])/2, z = (r[1]+r[5])/2;
        for (const polys of [plan.ground, plan.upper, plan.deck]) {
          assert.ok(!polys.some(q => pointInPoly(x,z,q)), b.name);
        }
        assert.equal(campus.ceilingAt(x,z,0), Infinity, b.name);
      }
    }
    const start = rail.pos.length;
    buildDorm(b, plan, 3, facade, concrete, rail);
    // 每座楼梯棚四面都有扶栏。仅统计超过主屋面两米的顶棚。
    const top = rail.pos.slice(start).filter((v,i) => i%3===1 && v>b.h+2);
    assert.equal(top.length, plan.upper.length * 2 * 4 * 4, b.name);
  }
  for (const m of [facade, concrete, rail]) validate(m.build());
  const mat = guardMaterial(), { data, width, height } = mat.map.image;
  const alpha = y => data[4*(y*width+Math.floor(width/4))+3];
  const bars = Array.from({ length:height }, (_,i) => i).filter(i => alpha(i) && !alpha(i-1));
  assert.equal(bars.length, 4);
  mat.map.dispose(); mat.dispose();
});

test('对面人行道低画质仍可见阳台衣物和外机，转身后剔除', () => {
  const building = campus.building('东区五栋'), detail = new FacadeDetails({ buildings: [building] });
  const cam = new PerspectiveCamera(56, 16/9, .1, 240);
  cam.position.set(139, 6.6, -532.5);
  cam.lookAt(120, 10, -510);
  cam.updateMatrixWorld();
  const count = quality => {
    detail.update(cam, quality);
    const batches = detail.group.children.filter(m => ['shirts', 'trousers', 'condenser'].includes(m.name));
    assert.equal(batches.length, 3);
    for (const m of batches) {
      assert.ok(m.count > 0 && m.count <= m.instanceMatrix.count);
      validate(m.geometry);
    }
    return batches.reduce((sum, m) => sum + m.count, 0);
  };
  const low = count('low'), medium = count('medium'), high = count('high');
  assert.ok(low < medium && medium < high);
  cam.lookAt(139, 6, -600);
  cam.updateMatrixWorld();
  detail.update(cam, 'high');
  assert.ok(detail.group.children.every(m => !m.visible && m.count === 0));
});

function dormRoom(east=true) {
  const access=east?new EastDorm():undefined;
  const collider=access ?? new Collider();
  return { collider, ...buildDormRoom(new Kit(collider),3.1,access,makeRng(19),new Mesher()) };
}

test('416 四套床桌均可就坐，主角位于从门口看向阳台时的左手边', () => {
  for(const east of [true,false]) {
    const {collider,seats,me,bed,spawn,spots}=dormRoom(east);
    assert.equal(seats.length,4);
    assert.equal(new Set(seats.map(s=>s.x+','+s.z)).size,4);
    assert.deepEqual(seats.filter(s=>s.taken),[me]);
    assert.ok(me.x<0 && bed.x<me.x && bed.z<0 && me.z<0);
    near(Math.cos(spawn.yaw),east?1:-1);
    near(spawn.y,east?floorY(1):0);
    assert.equal(collider.resolve({...spawn},spawn.y,.35),false);
    for(const s of seats) {
      assert.equal(collider.resolve({...s},0,.3),false,'坐下后不应被桌板或椅背推走');
      assert.ok(Math.sin(s.rot)*s.x>0);
    }
    const doors=east?[['door416',0,LEAF.z+1],['exit',LOBBY.x,LOBBY.door+.85,floorY(1)]]:[['exit',0,2.36],['exit',-12,4.08]];
    for(const [act,x,z,y=0] of [['desk',-.24,me.z],['sleep',-.33,-.36],['balcony',0,-4.12],...doors]) {
      assert.equal(collider.resolve({x,z},y,.3),false);
      const active=spots.filter(s=>Math.hypot(s.x-x,s.z-z)<s.r && (!east || collider.active(s,{x,y,z})));
      assert.deepEqual(active.map(s=>s.act),[act]);
    }
    assert.ok(!spots.some(s=>Math.hypot(s.x-spawn.x,s.z-spawn.z)<s.r));
    // 柜门、上铺和对面室友不能挡在肩后相机与玩家之间。
    assert.ok(collider.ray(-.24,1.5,me.z,1.72,1.79,me.z)<.5);
    assert.equal(collider.ray(me.x,1.15,me.z,.5,1.42,-2.38),1);
  }
});

test('东五从外廊到生活阳台、长池及冲凉房双向通行，挡住窗台、立柱和两侧护栏', () => {
  const {collider}=dormRoom();
  const outside={x:0,z:4.02,y:0};
  assert.ok(collider.unlock(outside));
  collider.stepDoor(.5,outside);
  const path=[[-12,4.02],[8.38,4.02],[0,4.02],[0,-4.19],[-.64,-4.19],[-.64,-3.47],[1.44,-3.47]];
  const walk=(route)=>{
    for(let j=1;j<route.length;j++) {
      const [x,z]=route[j-1], dx=route[j][0]-x, dz=route[j][1]-z;
      const steps=Math.ceil(Math.hypot(dx,dz)*20);
      for(let i=1;i<=steps;i++) {
        const p={x:x+dx*i/steps,z:z+dz*i/steps};
        assert.equal(collider.resolve(p,0,.3),false,'通道被挡 '+JSON.stringify(p));
      }
    }
  };
  walk(path); walk([...path].reverse());
  for (const [x,z] of [[-.85,-2.6],[.91,-2.5],[-.95,-3.63],[1.8,4.55],[-.65,-.34],[.41,1.36],[0,4.97],[0,-4.57]]) {
    assert.ok(collider.resolve({x,z},0,.3),'遗漏障碍 '+[x,z]);
  }
  // 角色在跳跃顶点不能翻到天井，也不能落进未设置可站立面的鞋架、洗漱池。
  for (const [x,z] of [[0,4.97],[0,-4.57],[-.93,-3.63],[-.563,2.615],[.6,2.638]]) {
    assert.ok(collider.resolve({x,z},.82,.3),'跳跃时穿过障碍 '+[x,z]);
  }
});

test('宿舍各批次的索引、法线、顶点色和贴图坐标有效', () => {
  const { p, floor, levels }=dormRoom();
  const shell=levels.flatMap(s=>[s.m,s.tiles,s.signs,s.lights]);
  const flats=[0,1,2].flatMap(i=>Object.values(neighbourRoom(i)));
  for (const m of [...flats,...shell,levels[0].glass,roomDoor(),p.k.m,p.steel,p.wood,p.cloth,p.lights,p.tubes,p.tiles,p.glass,p.atrium,p.paper,p.screens,floor]) {
    const geo=m.build();
    validate(geo);
    geo.dispose();
  }
  for (const m of [p.paper,p.screens,...levels.map(s=>s.signs)]) assert.ok(m.uv.every(v=>v>=0 && v<=1));
});
function eastWalk() {
  const plan=dormRoom();
  // 跳过需要浏览器画布的材质创建，保留真实的 Room、Player 与碰撞实现。
  const r=Object.assign(Object.create(Room.prototype),plan,{kind:'dorm',access:plan.collider,H:3.1});
  const player=new Player(r,DEFAULT_LOOK);
  const input={enabled:true,axis:()=>[0,1],keys:new Set(),hit:()=>false,dx:0,dy:0,sensitivity:1,wheel:0};
  const {x,y,z,yaw}=r.spawn;
  player.place(x,y,z,yaw);
  return {r,player,input};
}

test('东五住户按实际梯段双向行走，只在自己的门完全打开后进出，关门后仍在屋内',()=>{
  const {collider:col}=dormRoom(), life=new DormLife(col,10), people=life.people.slice();
  assert.deepEqual(people.map(r=>r.id),NEIGHBOURS);
  assert.equal(new Set(people.map(r=>r.look)).size,people.length);
  assert.ok(!NEIGHBOURS.includes(416));
  const up=new Set(), down=new Set(), entered=new Set(), exited=new Set(), pulled=new Set(), pushed=new Set();
  const prev=people.map(r=>({x:r.x,y:r.y,z:r.z,leaf:r.leaf}));
  const dt=1/30;
  for(let i=0;i<420/dt;i++) {
    life.update(dt,10);
    for(let j=0;j<people.length;j++) {
      const r=life.people[j], a=prev[j], door=roomX(r.id), y=floorY(r.floor);
      assert.equal(r,people[j]);
      assert.ok(Math.hypot(r.x-a.x,r.z-a.z)<2.3*dt && Math.abs(r.y-a.y)<.08);
      assert.ok(Math.abs(r.leaf-a.leaf)<.09 && r.leaf>=0 && r.leaf<=1);
      assert.ok(Math.abs(r.y-col.heightAt(r.x,r.z,a.y))<1e-6);
      if(Math.abs(a.y-r.y)>1e-6){
        assert.ok(Math.max(a.x,r.x)>TURN && Math.min(a.x,r.x)<STAIRS.start);
        assert.ok((r.z-STAIRS.mid)*(a.z-STAIRS.mid)>0);
        (r.y>a.y?up:down).add(r.id);
      }
      if(r.reach>.52) {
        assert.ok(Math.abs(r.x-door)<.22 && Math.abs(r.z-LEAF.z)<1.41 && Math.abs(r.y-y)<.01);
        (r.activity==='pull'?pulled:pushed).add(r.id);
      }
      if(r.x>LEFT && (r.z<LEAF.z)!==(a.z<LEAF.z)) {
        // 一楼门厅有一整段敞口，不是宿舍门。
        if(Math.abs(r.y-floorY(1))>.01 || Math.abs(r.x-LOBBY.x)>LOBBY.half) {
          assert.equal(r.leaf,1);
          assert.equal(a.leaf,1);
          assert.ok(Math.abs(r.x-door)<.23 && Math.abs(r.y-y)<.01);
          (r.z<LEAF.z?entered:exited).add(r.id);
          assert.ok(col.resolve({x:door,z:LEAF.z+.1},y,.3),'邻居开门不授予玩家通行权');
        }
      }
      if(r.behindDoor || r.leaf>0) {
        assert.ok(Math.abs(r.x-door)<1.7 && Math.abs(r.y-y)<.01);
        if(r.behindDoor) assert.ok(r.z<LEAF.z-.3 && !r.leaf);
      }
      a.x=r.x; a.y=r.y; a.z=r.z; a.leaf=r.leaf;
    }
  }
  for(const seen of [up,down,entered,exited,pulled,pushed]) assert.deepEqual(seen,new Set(NEIGHBOURS));
  assert.ok(people.every(r=>r.trip>=2));
  assert.ok(!col.open && !col.returning);
});

test('住户在相机远处和其他楼层仍有同一副骨骼，只有在自己关紧的房门后才隐藏',()=>{
  const {r}=eastWalk(), life=new DormLife(r.access,10), observer=new Vector3();
  const attach=()=>{
    r.scene=new Scene();
    const view=dressResidents(r,life,new Texture());
    const rigs=r.scene.children.filter(o=>o.isGroup);
    assert.equal(rigs.length,life.people.length);
    return {view,rigs};
  };
  const {view,rigs}=attach();
  const skeletons=rigs.map(g=>g.children.find(o=>o.isSkinnedMesh).skeleton);
  let otherFloor=0, movingDoor=0, closed=0;
  for(let j=0;j<200;j++){
    life.update(.25,10);
    observer.set(0,floorY(j%2===0 ? 1 : 7),4);
    view.pose(1/30,observer);
    life.people.forEach((a,i)=>{
      const g=rigs[i];
      assert.equal(g.parent,r.scene);
      assert.equal(g.children.find(o=>o.isSkinnedMesh).skeleton,skeletons[i]);
      assert.ok(g.position.distanceTo(a)<1e-5);
      if(!g.visible) {
        closed++;
        assert.equal(a.leaf,0);
        assert.ok(a.z<LEAF.z && Math.abs(a.x-roomX(a.id))<.3 && a.y===floorY(a.floor));
      } else {
        if(Math.abs(a.y-observer.y)>4) otherFloor++;
        if(a.leaf>0 && a.leaf<1) movingDoor++;
      }
    });
  }
  assert.ok(otherFloor && movingDoor && closed);
  view.dispose();
  assert.ok(rigs.every(g=>!g.parent));
  life.update(17,10);
  const positions=life.people.map(a=>[a.x,a.y,a.z]);
  const resumed=attach();
  assert.deepEqual(resumed.rigs.map(g=>g.position.toArray()),positions);
  resumed.view.dispose();
});

test('主角在平台停留时住户会绕行，堵在房门前时先等候、让开后再走出门',()=>{
  const {collider:col}=dormRoom();
  for(const [x,y,z] of [[-13.93,0,2.9],[-18.42,-1.65,4.26],[-15.91,-.7645,2.62]]) {
    const life=new DormLife(col,10), player={x,y,z};
    life.update(320,10,player);
    assert.ok(life.people.every(r=>r.trip>=1),'平台拥堵 '+[x,y,z]);
  }
  const life=new DormLife(col,10), r=life.people.find(a=>a.id===415);
  const player={x:roomX(415),y:0,z:3.41};
  for(let j=0;j<600 && r.leaf<1;j++) life.update(.1,10,player);
  life.update(2,10,player);
  assert.equal(r.leaf,1);
  assert.ok(r.z<LEAF.z && !r.behindDoor);
  assert.ok(Math.hypot(r.x-player.x,r.z-player.z)>.49);
  const trip=r.trip;
  life.update(425,10,player);
  assert.equal(r.trip,trip,'没出门不算一趟行程');
  assert.ok(r.behindDoor && r.z<LEAF.z-1);
  assert.ok(life.people.every(a=>a===r || a.trip>=2),'堵住一扇门不影响其他住户上下楼');
  life.update(276,10);
  assert.ok(r.trip>trip);
});

test('主角占用值班窗或天井边的目标位置时，住户走到同一侧的空位',()=>{
  const {collider:col}=dormRoom();
  for(const id of [516,418]) {
    const life=new DormLife(col,10), a=life.people.find(r=>r.id===id);
    const {x,z,floor}=a.stop, p={x,y:floorY(floor),z};
    for(let i=0;i<90*30 && a.activity!=='stay';i++) {
      const last={x:a.x,y:a.y,z:a.z};
      life.update(1/30,10,p);
      assert.ok(Math.hypot(a.x-last.x,a.y-last.y,a.z-last.z)<.08);
      assert.ok(Math.hypot(a.x-x,a.y-p.y,a.z-z)>.49);
    }
    assert.equal(a.activity,'stay');
    near(a.y,p.y);
    if (floor===1) near(a.x,p.x,.03);
    else near(a.z,p.z,.03);
    assert.ok(Math.hypot(a.x-x,a.z-z)>.6);
  }
});

test('有住户迎面通行时主角仍能从门厅步行到七楼再返回',()=>{
  const {r,player,input}=eastWalk(), p=player.pos, life=new DormLife(r.access,10);
  let encounters=0;
  player.extraCollide=(point,y,radius)=>life.collide(point,y,radius);
  const tick=yaw=>{
    const y=p.y;
    player.update(1/30,input,yaw);
    life.update(1/30,10,p);
    assert.ok(player.grounded && Math.abs(p.y-y)<.12);
    for(const a of life.people) {
      if(Math.abs(a.y-p.y)>.91 || a.behindDoor) continue;
      const d=Math.hypot(a.x-p.x,a.z-p.z);
      assert.ok(d>.46,'穿过住户 '+a.id);
      if(d<.74) encounters++;
    }
  };
  const walk=(x,z)=>{
    for(let i=0;i<330;i++){
      if(Math.hypot(x-p.x,z-p.z)<.115) {
        input.enabled=false; tick(0); input.enabled=true;
        return;
      }
      tick(Math.atan2(x-p.x,z-p.z));
    }
    assert.fail('拥堵 '+p.toArray()+' → '+[x,z]);
  };
  walk(LOBBY.x,4.26); walk(-13.52,4.26);
  for(let n=2;n<=7;n++) {
    walk(-18.42,4.26); walk(-18.42,2.62); walk(-13.52,2.62); walk(-13.52,4.26);
    near(p.y,floorY(n));
  }
  walk(0,4.1); walk(-13.52,4.26);
  for(let n=6;n>=1;n--) {
    walk(-13.52,2.62); walk(-18.42,2.62); walk(-18.42,4.26); walk(-13.52,4.26);
    near(p.y,floorY(n));
  }
  walk(LOBBY.x,4.26); walk(LOBBY.x,LOBBY.door+.86);
  assert.ok(encounters>0);
});

test('侧身停在 416 外时转身推门，开门动作结束后收手并留在原处', async () => {
  const {r,player}=eastWalk();
  const places=new Places({room:r,player,audio:{open(){}}});
  player.place(0,0,4,Math.PI/2);
  const at=player.pos.clone();
  await places.roomAct('door416');
  for(let i=0;i<10;i++) places.update(1/60);
  assert.ok(player.human.doorReach>.9 && !r.access.open);
  for(let i=10;i<30;i++) places.update(1/60);
  assert.ok(Math.cos(player.yaw)<-.98 && r.access.open);
  assert.ok(at.equals(player.pos));
  assert.equal(player.human.doorReach,0);
  assert.equal(r.access.returning,false);
});

test('经过四楼外廊和转向 416 时，扶栏端点与立柱不会引起镜头跳变',()=>{
  const {player,input}=eastWalk();
  const cam=new PerspectiveCamera(58,16/9,.08,60), follow=new FollowCam(cam);
  for(const fps of [24,30,60,120]){
    for(const [x,z,yaw] of [[-13.53,4.1,0],[0,3.96,Math.PI/2]]){
      player.place(x,0,z,yaw);
      follow.snap(); follow.pitch=.193;
      const frames=Math.round(.68*fps);
      for(let i=0;i<=frames;i++){
        const t=i/frames, before=cam.position.clone();
        follow.yaw=yaw+Math.PI/2*t*t*(3-2*t);
        follow.update(1/fps,input,player,2.65);
        if(i) assert.ok(cam.position.distanceTo(before)<Math.max(.24,12/fps),'转角镜头跳变 '+[x,z,fps,i]);
      }
    }
  }
  player.place(-11,0,4.08,Math.PI/2);
  follow.snap(); follow.yaw=Math.PI/2;
  for(let i=0;i<76;i++){
    const before=cam.position.clone();
    player.update(1/30,input,follow.yaw);
    follow.update(1/30,input,player,2.65);
    if(i) assert.ok(cam.position.distanceTo(before)<.24,'直行镜头跳变 '+player.pos.toArray());
  }
});

test('刷卡后从一楼走到四楼，416 门锁拦住人和视线，进寝室才报到，原路步行下楼', async () => {
  const {r,player,input}=eastWalk(), p=player.pos, col=r.access;
  const events=[];
  const g={
    player, room:r, audio:{open(){}}, ui:{talk:async()=>events.push('talk')}, s:{d:{name:'新生'}},
    questStep:id=>id==='enrol'?2:undefined, advance:id=>events.push(id), exec:fn=>fn(),
  };
  const places=g.places=new Places(g), acts=()=>Game.prototype.roomActs.call(g);
  const tick=yaw=>{
    const last=p.y;
    player.update(1/60,input,yaw);
    places.update(1/60);
    assert.ok(player.grounded && Math.abs(last-p.y)<.09,'意外跳层 '+p.toArray());
  };
  function walk(x,z) {
    for(let i=0;i<600;i++) {
      if(Math.hypot(x-p.x,z-p.z)<.105) {
        input.enabled=false; tick(0); input.enabled=true;
        return;
      }
      tick(Math.atan2(x-p.x,z-p.z));
    }
    assert.fail('通道被挡 '+p.toArray()+' → '+[x,z]);
  }

  const guide=label=>assert.equal(dormRoute(col,p).label,label);
  guide('↑ 4F');
  assert.equal(r.spots.filter(s=>s.act==='exit').length,1);
  assert.deepEqual(acts(),[]);
  near(p.y,floorY(1));
  walk(LOBBY.x,4.26);
  walk(-13.52,4.26);
  for(let n=2;n<=4;n++) {
    walk(-18.42,4.26); near(p.y,floorY(n)-1.65);
    walk(-18.42,2.62); walk(-13.52,2.62); near(p.y,floorY(n));
    walk(-13.52,4.26);
    guide(n===4?'416':'↑ 4F');
    assert.deepEqual(acts(),[]);
  }
  walk(0,4.10);
  for(let i=0;i<80;i++) tick(Math.PI);
  near(p.z,LEAF.z+.3);
  assert.ok(col.ray(0,1.5,4,0,1.5,2)<1);
  assert.deepEqual(acts().map(s=>s.label),['打开 416 宿舍门']);
  const at=p.clone();
  await acts()[0].run();
  assert.ok(at.equals(p));
  for(let i=0;i<14;i++) tick(Math.PI);
  assert.ok(col.angle>0 && col.angle<Math.PI/2);
  near(p.z,LEAF.z+.3);
  assert.deepEqual(events,[]);
  walk(0,-1.13);
  await Promise.resolve();
  assert.deepEqual(events,['talk','enrol']);
  assert.equal(col.ray(0,1.5,4,0,1.5,2),1);
  assert.ok(acts().some(s=>s.label==='坐到书桌前'));
  walk(0,4.1);
  walk(-13.52,4.26);
  near(col.angle,0);
  guide('↓ 1F');
  for(let n=3;n>=1;n--) {
    walk(-13.52,2.62); walk(-18.42,2.62);
    walk(-18.42,4.26); walk(-13.52,4.26);
    near(p.y,floorY(n));
  }
  walk(LOBBY.x,4.26); walk(LOBBY.x,LOBBY.door+.86);
  guide('出口');
  assert.deepEqual(acts().map(s=>s.label),['离开东区五栋']);
  assert.deepEqual(events,['talk','enrol']);
});

test('东五各层分别采样脚下踏步，平台不能抄近路穿过中间扶栏，其他楼层没有 416 互动',()=>{
  const {collider:col,spots}=dormRoom();
  for(let n=1;n<=7;n++) {
    const y=floorY(n);
    for(const x of [-12,-6,0,5.9]) assert.equal(col.resolve({x,z:4.05},y,.3),false);
    if(n!==4) {
      assert.ok(!col.unlock({x:0,y,z:4.02}));
      for(const s of spots.filter(s=>s.act!=='exit')) assert.equal(col.active(s,{x:s.x,y,z:s.z}),false);
    }
    if(n===7) continue;
    for(const f of floorFlights(n)) {
      for(let i=0;i<f.steps;i++) {
        const u=(i+.5)/f.steps, x=f.ax+u*f.dx, z=f.az;
        const level=f.start+u*f.rise;
        near(col.heightAt(x,z,level),level);
        near(col.heightAt(x,z,level,true),f.start+(i+1)*f.rise/f.steps);
        near(col.flightAt(x,z,level).start,f.start);
        assert.ok(col.resolve({x,z:STAIRS.mid+.17},level+.82,.3));
      }
    }
  }
  assert.ok(col.resolve({x:STAIRS.start+.1,z:2.62},floorY(1),.3));
  assert.ok(col.resolve({x:STAIRS.start+.1,z:4.26},floorY(7),.3));
});

test('折返梯跑跳下楼不会吸到上层或穿进斜顶，跟随镜头上下行均留出肩后视野',()=>{
  const {r,player,input}=eastWalk();
  const cam=new PerspectiveCamera(58,16/9,.08,60), follow=new FollowCam(cam);
  for(const f of floorFlights(3)) {
    for(const dir of [-1,1]) {
      const yaw=Math.sign(f.dx)*dir*Math.PI/2;
      player.place(f.ax+f.dx*.5,f.start+f.rise*.5,f.az,yaw);
      follow.snap(); follow.yaw=yaw; follow.pitch=.18;
      follow.update(1/60,input,player,2.65);
      assert.ok(Math.abs(cam.position.x-player.pos.x)>1.5,'镜头应留在人物身后');
      assert.ok(cam.position.y<r.ceilingAt(cam.position.x,cam.position.z,player.pos.y)-.1);
    }
    for(const fps of [24,60]) {
      const yaw=-Math.sign(f.dx)*Math.PI/2;
      player.place(f.ax+f.dx,f.start+f.rise,f.az,yaw);
      input.keys.add('ShiftLeft');
      player.speed=6.3;
      for(let i=0;i<fps;i++) {
        input.hit=k=>k==='Space' && i===0;
        player.update(1/fps,input,yaw);
        const {x,y}=player.pos;
        const ground=f.start+Math.max(0,Math.min(1,(x-f.ax)/f.dx))*f.rise;
        assert.ok(y>=ground-.01 && y+1.8<=ground+3.11);
      }
      assert.ok(player.grounded);
      near(player.pos.y,f.start);
    }
  }
});

test('体育馆屋盖落在不规则轮廓以内，出檐不悬空', () => {
  const b = campus.building('体育馆'), top = b.slabs.at(-1).polys, m = new ColoredMesher();
  const fits = (x, z, r) => [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]].every(([a, c]) => top.some(p => pointInPoly(x + a, z + c, p)));
  const [x0, z0, x1, z1] = hallBounds(b, fits);
  assert.ok((x1 - x0) * (z1 - z0) > 1500);
  for (let x = x0 + .1; x < x1; x += 1) for (let z = z0 + .1; z < z1; z += 1) assert.ok(top.some(p => pointInPoly(x, z, p)));
  buildHallRoof(b, m, fits);
  validate(m.build());
  for (let i = 0; i < m.count; i++) {
    assert.ok(m.pos[i * 3] > x0 - .8 && m.pos[i * 3] < x1 + .8 && m.pos[i * 3 + 2] > z0 - .8 && m.pos[i * 3 + 2] < z1 + .8);
  }
});

test('公寓阳台与立面开间对齐，外机不与阳台相撞，屋顶设备不出屋面', () => {
  const b = campus.building('教师公寓B'), m = new ColoredMesher(), roof = new ColoredMesher();
  assert.ok(hasBalconies(b) && !hasBalconies(campus.building('校医院')));
  buildBalconies(b, m);
  validate(m.build());
  const [x0, z0, x1, z1] = b.box;
  for (let i = 0; i < m.count; i++) {
    const [x, y, z] = m.pos.slice(i * 3, i * 3 + 3);
    assert.ok(x > x0 - 1.6 && x < x1 + 1.6 && z > z0 - 1.6 && z < z1 + 1.6);
    assert.ok(y > b.fh - .2 && y < b.h + .01); // 首层留给通行，不挑阳台
  }
  for (const length of [6, 11, 38, 52]) for (let i = 0; i < flatBays(length); i++) {
    assert.ok(!(flatBalcony(length, i) && flatBalcony(length, i + 1)));
    if (length <= 11) assert.ok(!flatBalcony(length, i));
  }
  const inside = (x, z, r) => x > x0 + r && x < x1 - r && z > z0 + r && z < z1 - r;
  buildRooftop(b, roof, makeRng(7), inside);
  validate(roof.build());
  for (let i = 0; i < roof.count; i++) {
    assert.ok(inside(roof.pos[i * 3], roof.pos[i * 3 + 2], -.5) && roof.pos[i * 3 + 1] >= b.h);
  }
  const detail = new FacadeDetails({ buildings: [b] }), cam = new PerspectiveCamera(60, 1.5, .1, 240);
  cam.position.set(-92, 6, -752); cam.lookAt(-90, 10, -779); cam.updateMatrixWorld();
  detail.update(cam, 'high');
  for (const name of ['ledge', 'cage', 'shirts']) {
    const batch = detail.group.children.find(q => q.name === name);
    assert.ok(batch.count > 0 && batch.count <= batch.instanceMatrix.count, name);
    validate(batch.geometry);
  }
});

test('路缘石沿车行道外缘铺设，路口和过街处断开，拐角等高、通行口降坡', () => {
  const index = new RoadIndex(campus.roads), runs = kerbRuns(campus, index);
  assert.ok(runs.length > 200);
  for (const { pts, nx, nz, road } of runs) for (let i = 1; i < nx.length; i++) {
    const x = (pts[i*2] + pts[i*2-2]) / 2 + nx[i]*.07, z = (pts[i*2+1] + pts[i*2-1]) / 2 + nz[i]*.07;
    assert.ok(!index.covers(x, z, -.25, r => r !== road && !r.bridge && isCarRoad(r)), '石条横在路口 ' + [x, z]);
  }
  const mesh = buildKerbs(runs); validate(mesh.build());
  for (let i = 0; i < mesh.count; i++) assert.ok(mesh.pos[i*3+1] >= 0 && mesh.pos[i*3+1] <= KERB.height + 1e-6);
  // 面的绕向与法线一致，任何一侧看过去都不会漏面
  const P = i => new Vector3().fromArray(mesh.pos, i*3);
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const [a, b, c] = mesh.idx.slice(t, t + 3), n = P(b).sub(P(a)).cross(P(c).sub(P(a)));
    if (n.length() > 1e-5) assert.ok(n.dot(new Vector3().fromArray(mesh.nor, a*3)) > 0);
  }
  const single = join => { const m = buildKerbs([{ pts: [0,0,10,0], nx: [0,0], nz: [1,1], road: campus.roads[0], joined: [join, false] }]); let y = 0; for (let i = 0; i < m.count; i++) if (m.pos[i*3] === 0) y = Math.max(y, m.pos[i*3+1]); return y; };
  near(single(true), KERB.height); assert.ok(single(false) < .02);
  const { iron, patches } = roadDetails(campus, runs);
  for (const m of [iron, patches]) { validate(m.build()); assert.ok(m.nor.every((v, i) => v === (i%3 === 1 ? 1 : 0))); }
});

test('斑马线只画在行车道内，不铺到草地上', () => {
  const index = new RoadIndex(campus.roads), stripes = crossingStripes(campus, index);
  assert.ok(stripes.length > 200);
  const lane = r => !r.crossing && (isCarRoad(r) || r.kind === 'cycleway');
  for (const s of stripes) for (const t of [.05, .5, .95]) assert.ok(index.covers(s[0]+(s[2]-s[0])*t, s[1]+(s[3]-s[1])*t, 0, lane));
});

test('绿篱和灌木让开步行路网、楼门、树干与灯具，网格有效', () => {
  const c = Object.create(campus), index = new RoadIndex(campus.roads);
  const solid = campus.buildings.map(b => ({ box: b.box, polys: b.dorm ? [...b.dorm.deck, ...b.dorm.ground] : b.slabs[0].polys }));
  c.groundSurface = (x, z) => solid.some(({ box, polys }) => x > box[0]-3 && x < box[2]+3 && z > box[1]-3 && z < box[3]+3 && polys.some(p => pointInPoly(x, z, p))) ? 6
    : campus.water.some(p => pointInPoly(x, z, p)) ? 4 : index.covers(x, z, .3, () => true) ? 2 : 0;
  const lamp = [170, -221, .4], plants = layPlants(c, [lamp]), clear = graphClearance(campus);
  assert.ok(plants.filter(p => p.kind === 'hedge').length > 2000 && plants.filter(p => p.kind === 'ball').length > 500);
  const doors = campus.buildings.flatMap(b => b.doors);
  for (const p of plants) {
    assert.ok(clear(p.x, p.z) >= 1.2, '灌木挡住步道 ' + [p.x, p.z]);
    assert.ok(Math.hypot(p.x-lamp[0], p.z-lamp[1]) > .7);
    for (const d of doors) {
      const dx = p.x-d.x, dz = p.z-d.z, along = dx*d.nx+dz*d.nz;
      assert.ok(along < -.5 || along > 9 || Math.abs(dx*d.nz-dz*d.nx) > 1.6, '灌木挡住楼门 ' + [p.x, p.z]);
    }
  }
  for (const kind of ['hedge', 'ball']) {
    const near = plantGeometry(kind, true), far = plantGeometry(kind, false);
    validate(near); validate(far);
    assert.ok(far.index.count * 4 < near.index.count * 3);
  }
});

test('树冠各叶团彼此相接，两种株型四档网格有效且逐级精简', () => {
  for (const [kind, form] of [[0,0],[0,1],[1,0],[1,1],[2,0],[3,0],[3,1]]) {
    let last = Infinity;
    for (let lod = 0; lod < 4; lod++) {
      const g = treeGeo(kind, lod, form); validate(g);
      assert.ok(g.index.count < last); last = g.index.count;
      g.computeBoundingBox(); assert.ok(g.boundingBox.max.y > 4 && g.boundingBox.max.y < 13 && g.boundingBox.min.y > -.6);
    }
    if (kind === 2) continue;
    const clumps = crownClumps(kind, form);
    for (const a of clumps) assert.ok(clumps.some(b => b !== a && Math.hypot(...a.c.map((v, i) => v-b.c[i])) < a.r + b.r), '叶团悬空');
  }
});

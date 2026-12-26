import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MeshStandardMaterial, PerspectiveCamera } from 'three';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport('./src/world/'+name+'.ts')).module;
const { Campus, solidStair, pointInPoly } = await load('campus');
const { grade, lower } = await load('crossing');
const { Mesher, ColoredMesher } = await load('geo');
const { entryWall, FASCIA } = await load('dormPlan');
const { FacadeDetails } = await load('facadeDetails');
const { buildDorm, guardMaterial } = await load('dorms');
const { gateFootprints, nameStone, balconyColumns, floodlights } = await load('landmarks');
const { graniteGeometry } = await load('gate');
const { librarySides, libraryColumns } = await load('libraryPlan');
const { campusPaving } = await load('paving');
const { buildStadium, centralStand } = await load('stadium');
const { RunningLoop, track, sprintLines } = await load('track');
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
  const outline = campus.building('图书馆').slabs[2].polys[0][0];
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

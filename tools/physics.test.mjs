// 直接加载游戏里的 TypeScript，在无窗口环境中测试真实移动、镜头和骨骼。
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Box3, Color, Frustum, Group, Matrix4, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { runnerImport } from 'vite';

const { module: { Player, FollowCam } } = await runnerImport('./src/actors/player.ts');
const { module: { speechAt } } = await runnerImport('./src/actors/humanoid.ts');
const { module: { Campus, Collider, Surf, stairCount } } = await runnerImport('./src/world/campus.ts');
const { module: { DEFAULT_LOOK } } = await runnerImport('./src/game/start.ts');
const { module: { B, buildHumanGeometry, REST } } = await runnerImport('./src/actors/figure.ts');
const { module: { Crowd } } = await runnerImport('./src/actors/crowd.ts');
const { module: { Props } } = await runnerImport('./src/world/props.ts');
const { module: { HANDLE, CRANK, AXLES, FENDER_RADIUS, bikeGeometry } } = await runnerImport('./src/actors/bike.ts');
const { module: { Mesher } } = await runnerImport('./src/world/geo.ts');
const { module: { spatialMesh } } = await runnerImport('./src/world/visibility.ts');
const { module: { Entrances } } = await runnerImport('./src/world/entrances.ts');
const { module: { FacadeDetails } } = await runnerImport('./src/world/facadeDetails.ts');
const { module: { CrowdMesh, shadowGeometry } } = await runnerImport('./src/actors/crowdmesh.ts');
const { module: { Avoid, bodyGap, passCyclists } } = await runnerImport('./src/actors/avoid.ts');
const { module: { BASKET, Shot, SPOTS } } = await runnerImport('./src/game/basketball.ts');
const { module: { Splashes } } = await runnerImport('./src/world/splashes.ts');
const { module: { reuseReflection, reflectionRows } } = await runnerImport('./src/world/water.ts');
const { module: { NEAR_SHADOW } } = await runnerImport('./src/engine/layers.ts');

const hoop = { x: 105, y: BASKET.height, z: -360, dx: 0.6, dz: 0.8 };
function takeShot(angle, distance, error, fps, height = 1.9) {
  const shot = new Shot(hoop), yaw = angle + Math.atan2(hoop.dx, hoop.dz);
  shot.launch(new Vector3(hoop.x + Math.sin(yaw) * distance, height, hoop.z + Math.cos(yaw) * distance), error);
  let hits = 0, bounces = 0, scores = 0;
  for (let i = 0; i < fps * 3; i++) {
    const made = shot.scored;
    shot.advance(1 / fps);
    if (shot.impact) hits++;
    if (shot.bounce) bounces++;
    if (shot.scored && !made) scores++;
    assert.ok(shot.pos.y >= BASKET.ball);
  }
  return { shot, hits, bounces, scores };
}

test('五个投篮位、不同出手高度和绿色蓄力区边缘均可入网，落地后不重复计分', () => {
  for (const [a, d] of SPOTS) for (const e of [-1, 0, 1]) for (const y of [1.68, 2.04]) {
    const { scores, bounces } = takeShot(a, d - 0.32, e, 60, y);
    assert.equal(scores, 1);
    assert.ok(bounces > 0);
  }
});

test('投篮在不同帧率下保持相同轨迹，空心、碰筐、打板、三不沾的碰撞事件各自独立', () => {
  for (const error of [0, -1.6, 2.8, -4]) {
    const { shot, hits, scores } = takeShot(0, 4.08, error, 30);
    for (const fps of [24, 60, 144]) {
      const other = takeShot(0, 4.08, error, fps);
      assert.deepEqual(other.shot.pos, shot.pos);
      assert.deepEqual(other.shot.velocity, shot.velocity);
      assert.equal(other.hits, hits);
      assert.equal(other.scores, scores);
    }
    if (error === -1.6) assert.ok(shot.rim && hits > 0);
    if (error === 2.8) assert.ok(shot.board && scores === 1);
    if (error === 0 || error === -4) {
      assert.equal(hits, 0);
      assert.equal(scores, error === 0 ? 1 : 0);
    }
  }
});

test('球从下向上穿过篮圈或从圈外下落不计分', () => {
  for (const [x, y, vy] of [[0, -0.15, 3], [0.5, 0.15, -3]]) {
    const shot = new Shot(hoop);
    shot.pos.set(hoop.x + x, hoop.y + y, hoop.z);
    shot.velocity.set(0, vy, 0);
    shot.advance(0.12);
    assert.equal(shot.scored, false);
  }
});

test('水花只在湿润硬地的支撑脚触发，落地覆盖两脚，干地和草地跳过', () => {
  const fx = new Splashes(), pos = new Vector3(1, 0, 2);
  const touch = (foot, surface = Surf.Road) => fx.contact(foot, pos, false, 5, 0, surface);
  fx.step(0); fx.update(1, 0, 0, false); touch(0);
  assert.equal(fx.mesh.visible, false);
  fx.step(0); fx.update(2, 1, 0, false); touch(0, Surf.Grass); touch(0);
  assert.equal(fx.mesh.visible, false);
  fx.step(Math.PI); fx.update(3, 1, 0, false); touch(0);
  assert.equal(fx.mesh.visible, false);
  touch(1);
  assert.equal(fx.mesh.visible, true);
  fx.update(3.5, 1, 0, false);
  assert.equal(fx.mesh.visible, false);
  fx.land(); fx.update(4, 1, 0, false); touch(0); touch(1);
  const { origin, motion } = fx.mesh.geometry.attributes;
  let rings = 0;
  for (let i = 0; i < origin.count; i++) {
    if (origin.getW(i) === 4 && motion.getW(i) < 0) rings++;
  }
  assert.equal(rings, 2);
});

test('远湖允许短时复用倒影，靠岸、快速转向、变焦和过期时立即刷新', () => {
  const allow = (range, age = 1 / 60, fov = 0, rotation = 1) =>
    reuseReflection(age, 0.1 ** 2, range, fov, rotation);
  assert.equal(allow(50, 1 / 60, 0.05), true);
  assert.equal(allow(2), false);
  assert.equal(allow(50, 1 / 30), false);
  assert.equal(allow(50, 1 / 60, 2), false);
  assert.equal(allow(50, 1 / 60, 0, 0.999), false);
  assert.equal(allow(Infinity, 0.04), true);
  assert.equal(allow(Infinity, 0.1), false);
});

test('斜视、变焦和雨天的镜像裁剪保留地平线、波纹和路面积水', () => {
  const cam = new PerspectiveCamera(65, 16 / 9, .1, 1200), v = new Vector3();
  const height = 540;
  for (const pitch of [-.37, 0, .42, .9]) for (const tilt of [0, .21, -.47]) {
    cam.position.set(1, -3, 4);
    cam.up.set(0, -1, 0);
    cam.lookAt(1, -3 + Math.sin(pitch), 4 - Math.cos(pitch));
    cam.rotateZ(tilt);
    cam.zoom = tilt ? 1.42 : 1;
    cam.setViewOffset(1600, 900, 40, 8, 1510, 846);
    cam.updateMatrixWorld();
    const dry = reflectionRows(cam, height, true, 0);
    const rain = reflectionRows(cam, height, true, 1);
    const wet = reflectionRows(cam, height, false, 1);
    assert.ok(wet <= dry && dry <= rain && rain <= height);
    if (!pitch && !tilt) assert.ok(dry < .66 * height);
    for (let i = 0; i <= 200; i++) for (let j = 0; j < 6; j++) {
      v.set(i * 10 - 1000, 0, -(10 ** j)).project(cam);
      if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || Math.abs(v.z) > 1) continue;
      const row = (v.y + 1) * .5;
      assert.ok(dry >= Math.min(1, row + .10) * height);
      assert.ok(rain >= Math.min(1, row + .18) * height);
      assert.ok(wet >= Math.min(1, row + .052) * height);
    }
  }
});

test('车轮按行程溅水，传送、刹停不触发，长途骑行复用固定数量的粒子', () => {
  const fx = new Splashes(), pos = new Vector3(), geometry = fx.mesh.geometry;
  const ride = (t, z, v) => {
    fx.update(t, 1, 0, true);
    for (let i = 0; i < 2; i++) fx.contact(i, pos.set(0, 0, z + i), true, v, 0, Surf.Pave);
  };
  ride(1, 0, 6); ride(2, 10, 6);
  assert.equal(fx.mesh.visible, false);
  for (let i = 1; i < 300; i++) ride(2 + i / 20, 10 + i * 0.3, 6);
  assert.equal(fx.mesh.visible, true);
  assert.equal(fx.mesh.geometry, geometry);
  assert.ok(geometry.attributes.motion.array.every(Number.isFinite));
  assert.ok(geometry.attributes.origin.count === geometry.instanceCount);
  ride(18, 99.7, 0);
  assert.equal(fx.mesh.visible, false);
});

function walker(x, z, mode = 'walk', fixed = false, y = 0) {
  return { x, y, z, mode, fixed, yaw: 0, v: 1, speed: 1, seed: 1, hello: 0, cap: 0, shift: 0, jam: 0 };
}

test('避让复用邻近碰撞对，限制连锁位移且不会把碰撞传到楼上或远处', () => {
  const avoid = new Avoid(4);
  const player = walker(0, 0, 'me', true), a = walker(.01, 0), b = walker(.6, 0);
  const upstairs = walker(0, 0, 'walk', false, 4.2), group = [player, a, b, upstairs];
  avoid.begin(group); avoid.steer(1 / 60); avoid.settle(4, .02);
  assert.ok(Math.abs(a.x - .05) < 1e-6);
  assert.deepEqual([player.x, upstairs.x, b.x], [0, 0, .6]);
  // 传送后不经过 steer 就会重新铺满，允许充分解开重叠。
  avoid.begin(group); avoid.settle(40, 3);
  assert.ok(Math.abs(a.x - .5) < 1e-5 && Math.abs(b.x - 1) < 1e-5);
  assert.equal(upstairs.x, 0);
  const line = Array.from({ length: 8 }, (_, i) => walker(i * .1, 0)), crowd = new Avoid(line.length);
  crowd.begin(line); crowd.settle(40, 3);
  for (let i = 1; i < line.length; i++) assert.ok(line[i].x - line[i - 1].x > .497);
});

test('骑车跨格相遇，车头和车身都能让行，玩家停车后保持原位', () => {
  const avoid = new Avoid(2);
  for (const reverse of [true, false]) {
    const player = walker(-2.21, .8, 'ride', true), rider = walker(-2.21, -.85, 'ride');
    player.v = 0;
    avoid.begin(reverse ? [player, rider] : [rider, player]);
    avoid.steer(1 / 20); avoid.settle(4, .08);
    assert.ok(rider.cap < .5 && Math.abs(rider.z + 1) < 1e-6);
    assert.deepEqual([player.x, player.z], [-2.21, .8]);
    const crossing = walker(-2.11, .51);
    avoid.begin([crossing, player]); avoid.steer(1 / 60); avoid.settle(4, .05);
    assert.ok(Math.abs(crossing.x + 2.01) < 1e-6);
    assert.equal(crossing.z, .51);
  }
});

test('近乎平行的车身按最近轮心量距，交换前后顺序不改变结果', () => {
  const a = walker(0, 0, 'ride'), b = walker(.51, 0, 'ride');
  for (const yaw of [0, .06, Math.PI, Math.PI + .06]) {
    const expected = .51 - .65 * Math.abs(Math.sin(yaw));
    assert.ok(Math.abs(bodyGap(a, 0, true, b, yaw, true) - expected) < 1e-6);
    assert.ok(Math.abs(bodyGap(b, yaw, true, a, 0, true) - expected) < 1e-6);
  }
});

test('校道骑手与住户迎面交会时提前侧让，错身后保持车速，桥上车辆不受影响', () => {
  for (const dt of [1/18, 1/30, 1/60]) {
    const rider = walker(0, -5, 'ride'), upper = walker(0, -5, 'ride', false, 4);
    const visitor = walker(0, 5, 'ride', true);
    rider.v = upper.v = visitor.v = 5;
    visitor.yaw = Math.PI;
    while (rider.z < 5) {
      rider.z += rider.v * dt;
      upper.z += upper.v * dt;
      visitor.z -= visitor.v * dt;
      const x = rider.x;
      passCyclists(rider, [visitor], dt);
      passCyclists(upper, [visitor], dt);
      assert.ok(Math.abs(rider.x - x) < 1.8 * dt);
      assert.ok(bodyGap(rider, 0, true, visitor, Math.PI, true) >= .5);
      assert.equal(upper.x, 0);
      assert.equal(visitor.x, 0);
    }
    assert.ok(rider.x < -.65 && rider.v === 5);
  }
});

test('中景行人的影子使用远景网格，与可见人物共用变换和动作，清空批次后同步隐藏', () => {
  const mid = buildHumanGeometry(DEFAULT_LOOK, 1), far = buildHumanGeometry(DEFAULT_LOOK, 2);
  const crowd = new CrowdMesh([mid], [far], [2], 2, 1, buildHumanGeometry(DEFAULT_LOOK));
  crowd.begin();
  crowd.person(0, false, 1, 0, 2, 0.5, 1, 0, 1);
  crowd.person(0, true, 2, 0, 75, 0, 1, 0, 2);
  crowd.end();
  const body = crowd.group.children.find(m => m.geometry === mid);
  const shadow = crowd.group.children.find(m => m.layers.isEnabled(NEAR_SHADOW));
  assert.ok(shadow.visible && shadow.castShadow && !body.castShadow && !shadow.layers.isEnabled(0));
  assert.equal(shadow.count, 1);
  assert.equal(shadow.instanceMatrix, body.instanceMatrix);
  assert.equal(shadow.geometry.attributes.anim, mid.attributes.anim);
  assert.equal(shadow.geometry.attributes.position, far.attributes.position);
  crowd.begin(); crowd.end();
  assert.equal(shadow.visible, false);
});

function setup() {
  const space = { collider: new Collider(), heightAt: () => 0, ceilingAt: () => Infinity, surfaceAt: () => Surf.Road };
  const p = new Player(space, DEFAULT_LOOK);
  const input = {
    enabled: true, keys: new Set(), pressed: new Set(),
    axis() { return [Number(this.keys.has('KeyD')), Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'))]; },
    hit(key) { return this.pressed.delete(key); },
  };
  const run = (frames, fps = 60, wet = 0) => {
    for (let i = 0; i < frames; i++) p.update(1 / fps, input, 0, wet);
  };
  return { p, input, space, run };
}

test('立交处长三角形在坡折线上分割，路面和标线贴合碰撞高度且无破洞', async () => {
  const { module: { fitRoad } } = await runnerImport('./src/world/grading.ts');
  const { module: { grade, lower, upper } } = await runnerImport('./src/world/crossing.ts');
  for (const profile of [lower,upper]) {
    const m = new Mesher(), width = 360, depth = 84;
    m.flat([Float32Array.of(-160,-435,200,-435,200,-351,-160,-351)],0,3);
    fitRoad(m,profile);
    let area = 0;
    for (let i = 0; i < m.idx.length; i += 3) {
      const [a,b,c] = m.idx.slice(i,i+3).map(j => new Vector3().fromArray(m.pos,j*3));
      const center = a.clone().add(b).add(c).multiplyScalar(1/3);
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      assert.ok(normal.y >= -1e-8);
      area += normal.y/2;
      for (const {x,y,z} of [a,b,c,center]) assert.ok(Math.abs(grade(profile,x,z)-y) < .0001);
    }
    assert.ok(Math.abs(area-width*depth) < 1e-5);
  }
});

function outdoorCampus() {
  const campus = new Campus();
  campus.rasterSurfaces = () => {};
  campus.decode(JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url), 'utf8')));
  campus.groundSurface = () => Surf.Road;
  return campus;
}

test('步行和骑行穿过中环西路，镜头留在桥下，出桥能向左右爬坡', () => {
  const campus = outdoorCampus();
  const { p, input } = setup(), camera = new PerspectiveCamera(60, 1.8, .1, 1500);
  const follow = new FollowCam(camera);
  p.space = campus;
  Object.assign(input, { dx: 0, dy: 0, sensitivity: 1, wheel: 0 });
  input.keys.add('KeyW');
  for (const ride of [false, true]) {
    const x = ride ? 24.2 : 16.3;
    p.place(x, 0, -307, Math.PI);
    p.setRiding(ride);
    follow.yaw = Math.PI; follow.pitch = 1.1; follow.dist = 9; follow.snap();
    let under = 0;
    for (let i = 0; i < 1200 && p.pos.z > -424; i++) {
      p.update(1/30, input, Math.PI);
      follow.update(1/30, input, p);
      const roof = campus.ceilingAt(p.pos.x,p.pos.z,p.pos.y);
      if (roof < Infinity) {
        assert.ok(p.pos.y < -2.5 && camera.position.y < roof, JSON.stringify({player:p.pos,camera:camera.position,roof}));
        under++;
      }
    }
    assert.ok(under > 100 && p.pos.z <= -424);
    for (const dir of [-1,1]) {
      const yaw = dir*Math.PI/2;
      p.place(16,campus.heightAt(16,-427,0),-427,yaw);
      for (let i = 0; i < 600 && (p.pos.x-16)*dir < 54; i++) {
        const y = p.pos.y;
        p.update(1/30,input,yaw);
        assert.ok(p.grounded && p.pos.y >= y - .0001 && p.pos.y - y < .04);
      }
      assert.ok((p.pos.x-16)*dir >= 54 && Math.abs(p.pos.y) < .001);
    }
  }
  const pier = { x: 3, z: -378 };
  assert.ok(campus.collider.resolve({ ...pier }, -2.4, .3));
  assert.ok(!campus.collider.resolve({ ...pier }, 4.15, .3));
  assert.ok(campus.collider.ray(0,0,-378,6,0,-378) < 1);
});

test('桥面车流随引道升降，只向同层行人鸣笛和避让', async () => {
  const { module: { Traffic } } = await runnerImport('./src/world/traffic.ts');
  const { module: { DECK, grade, upper, onBridge } } = await runnerImport('./src/world/crossing.ts');
  const data = JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url), 'utf8'));
  const t = new Traffic({ lanes: data.lanes.map(l => Float32Array.from(l, v => v/100)) });
  const lanes = new Set();
  let ramp = 0;
  for (let i = 0; i < 300; i++) {
    assert.ok(!t.update(.05,16,-2.65,-373,0));
    for (const car of t.cars) if (onBridge(car.x,car.z)) {
      assert.equal(car.y,grade(upper,car.x,car.z));
      if (car.y < DECK) { ramp++; continue; }
      if (lanes.has(car.lane)) continue;
      lanes.add(car.lane);
      const p = {x: car.x, z: car.z};
      t.collide(p,-2.65,.3);
      assert.deepEqual(p,{x: car.x, z: car.z});
      t.collide(p,DECK,.3);
      assert.ok(Math.hypot(p.x-car.x,p.z-car.z) > 1);
      const x = car.x + Math.sin(car.a)*4, z = car.z + Math.cos(car.a)*4;
      assert.ok(!t.update(0,x,-2.65,z,0));
      assert.ok(t.update(0,x,DECK,z,0));
    }
  }
  assert.equal(lanes.size,2);
  assert.ok(ramp > 0);
});

test('不同身高托球和蓄力时双掌贴球，随出手抬高并向前伸展', () => {
  const { p } = setup(), h = p.human;
  for (const scale of [0.92, 1.06]) {
    h.group.scale.setScalar(scale);
    const pose = (action, dt) => {
      h.action = action; h.update(dt, 0);
      const palm = bone => h.bones[bone].localToWorld(new Vector3(0, -0.072, 0));
      const left = palm(B.handL), right = palm(B.handR);
      if (action !== 'release') assert.ok(Math.abs(left.distanceTo(right) - BASKET.ball * 2) < 0.04);
      return left.lerp(right, 0.5);
    };
    const ready = pose('holdBall', 0.5), aim = pose('shoot', 0.7), release = pose('release', 0.1);
    assert.ok(aim.y - ready.y > 0.3);
    assert.ok(release.y > aim.y && release.z > aim.z);
  }
});

test('不同身高在步行、慢跑、冲刺时脚底接地稳定，摆动腿抬起且骨盆不骤降', () => {
  const { p } = setup(), h = p.human;
  for (const scale of [0.92, 1.06]) for (const speed of [1.45, 3.7, 6.3]) {
    h.group.scale.setScalar(scale);
    let last, planted = 0, peak = 0;
    const foot = h.bones[B.footL];
    for (let i = 0; i < 300; i++) {
      h.group.position.z += speed / 120;
      h.update(1 / 120, speed);
      if (i < 120) continue;
      foot.updateWorldMatrix(true, false);
      const heel = new Vector3(0, -0.07, -0.062).applyMatrix4(foot.matrixWorld);
      const toe = new Vector3(0, -0.07, 0.176).applyMatrix4(foot.matrixWorld);
      const low = Math.min(heel.y, toe.y);
      assert.ok(low > -0.002);
      assert.ok(h.bones[B.root].position.y > 0.81);
      peak = Math.max(peak, low);
      if (Math.max(toe.y, heel.y) < 0.002) {
        if (last) { assert.ok(last.distanceTo(toe) < 0.002); planted++; }
        last = toe;
      } else last = undefined;
    }
    assert.ok(planted >= 10 && peak > 0.05);
  }
});

function stairWorld(length = 7.75, reversed = false) {
  const c = new Campus();
  c.decks = []; c.buildings = [];
  c.hillAt = () => 0;
  c.surfaceAt = () => Surf.Road;
  const z = -32 - length / 2;
  c.stairs = [{ w: 7, pts: Float32Array.of(0, z, 0, z + length), y: reversed ? [4.2, 0] : [0, 4.2] }];
  c.indexStairs();
  return c;
}

test('跨网格的楼梯正反向均能区分平滑坡面、实际踏步和楼下地面', () => {
  for (const reverse of [false, true]) {
    const c = stairWorld(8, reverse), n = stairCount(0, 4.2);
    for (let i = 0; i < n; i++) {
      const t = (i + .4) / n, z = -36 + 8 * (reverse ? 1 - t : t);
      assert.ok(Math.abs(c.heightAt(0, z, 4.2 * t) - 4.2 * t) < 1e-6);
      assert.ok(Math.abs(c.heightAt(0, z, 4.2 * t, true) - 4.2 * (i + 1) / n) < 1e-6);
      assert.equal(c.flightAt(0, z, 4.2 * t).steps, n);
    }
    assert.equal(c.heightAt(0, -32, 0, true), 0);
    assert.equal(c.flightAt(0, -32, 0), undefined);
    assert.equal(c.flightAt(3.51, -32, 2.1), undefined);
  }
});

test('图书馆各组实心外梯正对平台，两端直连路网，平台下封住背墙', () => {
  const c = new Campus(), map = JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url), 'utf8'));
  c.rasterSurfaces = () => {};
  c.decode(map);
  const stairs = c.stairs.filter(s => s.lib);
  assert.ok(stairs.length);
  for (const { pts: [x, z, bx, bz], y, w } of stairs) {
    const bottom = y[0] < y[1], ax = bottom ? x : bx, az = bottom ? z : bz;
    const tx = bottom ? bx : x, tz = bottom ? bz : z;
    const length = Math.hypot(tx - ax, tz - az), dx = (tx - ax) / length, dz = (tz - az) / length;
    const high = Math.max(...y);
    const node = (x, z, y) => map.graph.n.findIndex(p => Math.hypot(x - p[0] / 100, z - p[1] / 100, y - p[2] / 100) < .02);
    const a = node(ax, az, 0), b = node(tx, tz, high);
    assert.ok(a >= 0 && b >= 0 && map.graph.e.some(([i, j]) => (a === i && b === j) || (b === i && a === j)));
    assert.ok(c.collider.resolve({ x: tx, z: tz }, 0, .3));
    assert.ok(!c.collider.resolve({ x: tx, z: tz }, high, .3));
    for (const offset of [-.48 * w, 0, .48 * w]) {
      const px = tx - dz * offset, pz = tz + dx * offset;
      assert.ok(c.heightAt(px - dx * .15, pz - dz * .15, high) < high);
      assert.equal(c.heightAt(px + dx * .15, pz + dz * .15, high, true), high + .02);
    }
    // 梯脚相连的道路必须从外侧接入，不能折返到基座里面。
    for (const [i, j] of map.graph.e) {
      if (i !== a && j !== a) continue;
      const [rx, rz, ry] = map.graph.n[i === a ? j : i];
      if (!ry) assert.ok((rx / 100 - ax) * dx + (rz / 100 - az) * dz <= .01);
    }
  }
});

test('不同帧率和踏步进深下，上下楼的前后掌不穿阶，重心连续且每步有支撑', () => {
  const { p, input } = setup(), h = p.human, pt = new Vector3();
  for (const [fps, length, key, height] of [[20, 7.75, 'KeyC', .92], [60, 7.75, '', 1], [144, 7.75, 'ShiftLeft', 1.06], [60, 4.5, '', 1.05]]) {
    for (const reverse of [false, true]) {
      p.space = stairWorld(length, reverse);
      h.group.scale.setScalar(height);
      p.place(0, 4.2 * (reverse ? .85 : .15), -32 - .35 * length, 0);
      input.keys.clear(); input.keys.add('KeyW');
      if (key) input.keys.add(key);
      let last, frames = 0, contact = 0;
      for (let i = 0; i < fps * 10 && p.pos.z < -32 + length * .35; i++) {
        p.update(1 / fps, input, 0);
        if (i < fps * .3) continue;
        h.group.updateMatrixWorld(true);
        const root = h.bones[B.root].position.y;
        if (last) assert.ok(Math.abs(root - last) < 2.8 / fps);
        last = root;
        let low = Infinity;
        for (const foot of [B.footL, B.footR]) for (const z of [-.062, .057, .176]) {
          pt.set(0, -.07, z).applyMatrix4(h.bones[foot].matrixWorld);
          low = Math.min(low, pt.y - p.space.heightAt(pt.x, pt.z, p.pos.y, true));
        }
        assert.ok(low >= -.01, `鞋底穿阶 ${low}m @ ${fps}fps`);
        if (low < .015) contact++;
        frames++;
      }
      assert.ok(frames > fps && contact > frames * .3);
      assert.ok(p.pos.z >= -32 + length * .35);
    }
  }
});

test('停在斜坡时脚跟和前掌贴合坡面', () => {
  const { p, space, run } = setup();
  for (const slope of [-.16, .16]) {
    space.heightAt = (x, z) => z * slope;
    run(60);
    for (const foot of [B.footL, B.footR]) for (const z of [-.062, .176]) {
      const pt = p.human.bones[foot].localToWorld(new Vector3(0, -.07, z));
      assert.ok(Math.abs(pt.y - slope * pt.z) < .001);
    }
  }
});

test('跑步落地前脚尖连续下降且膝盖保留弯曲，承重时重心向支撑侧移动', () => {
  const { p } = setup(), h = p.human;
  for (const speed of [1.45, 3.7, 6.3]) {
    h.resetMotion(speed); h.update(0.6, speed);
    const dt = 1 / 240;
    let last = Infinity, frames = 0, left = 0, right = 0;
    for (let i = 0; i < 480; i++) {
      h.update(dt, speed);
      const phase = (h.phase / (2 * Math.PI)) % 1, root = h.bones[B.root].position;
      left = Math.max(left, root.x); right = Math.min(right, root.x);
      if (phase < 0.815) { last = Infinity; continue; }
      const foot = h.bones[B.footL];
      const heel = foot.localToWorld(new Vector3(0, -0.07, -0.062));
      const toe = foot.localToWorld(new Vector3(0, -0.07, 0.176));
      const low = Math.min(heel.y, toe.y);
      assert.ok(low < last + 0.0002, `speed=${speed}, phase=${phase}, y=${low}`);
      assert.ok(h.bones[B.shinL].rotation.x > 0.135);
      last = low; frames++;
    }
    assert.ok(frames > 40 && left > 0.013 && right < -0.013);
  }
});

test('起跑前倾、急停回正，20–144 帧下转向和步相保持一致', () => {
  const phases = [];
  for (const fps of [20, 30, 60, 144]) {
    const { p, input, run } = setup(), h = p.human;
    run(fps, fps);
    input.keys.add('KeyW'); input.keys.add('ShiftLeft');
    const n = Math.round(fps * 0.2);
    run(n, fps);
    const start = h.bones[B.spine].rotation.x;
    run(fps - n, fps);
    assert.ok(start > h.bones[B.spine].rotation.x + 0.04);
    input.keys.clear(); input.keys.add('KeyD');
    run(n, fps);
    assert.ok(h.bones[B.neck].rotation.y < -0.02 && h.bones[B.chest].rotation.z > 0);
    run(fps - n, fps);
    input.keys.clear(); run(n, fps);
    assert.ok(h.bones[B.spine].rotation.x < 0);
    run(fps - n, fps);
    assert.ok(Math.abs(h.bones[B.spine].rotation.x) < 0.04 && h.bones[B.root].position.y > 0.92);
    assert.ok(Math.abs(h.bones[B.pack].rotation.x) < 0.005);
    phases.push(h.phase);
  }
  assert.ok(Math.max(...phases) - Math.min(...phases) < 0.07);
});

test('手机跟随手腕，撑伞、切换动作和复用角色时隐藏', () => {
  const { p } = setup(), h = p.human;
  h.action = 'phone'; h.update(0.5, 1.4);
  const phone = h.bones[B.handR].children.find(child => child.isMesh);
  assert.ok(phone?.visible);
  h.hold = 1; h.update(0.1, 1.4); assert.ok(!phone.visible);
  h.hold = 0; h.update(0.1, 1.4); assert.ok(phone.visible);
  h.resetMotion(); h.action = 'move'; h.update(0.5, 0);
  assert.ok(!phone.visible && h.bones[B.handR].children.filter(child => child.isMesh).length === 1);
});

test('跳跃落地后屈膝缓冲并回到站姿，传送清除冲击', () => {
  const { p, input, run } = setup(), root = p.human.bones[B.root];
  input.pressed.add('Space');
  run(5); assert.ok(p.human.verticalSpeed > 0);
  run(26); assert.ok(p.human.verticalSpeed < 0);
  run(16); assert.ok(p.grounded && root.position.y < 0.87);
  run(28); assert.ok(root.position.y > 0.91);
  p.human.land(6); p.place(0, 0, 0); run(6);
  assert.ok(root.position.y > 0.91);
});

test('脚步声跟随左右脚着地，停步及跳跃时静音', () => {
  const { p, input, run } = setup();
  let hits = 0, last = 0;
  p.onStep = () => {
    const halfCycles = p.human.phase / Math.PI;
    assert.ok(p.grounded);
    assert.equal(Math.floor(halfCycles), last + 1);
    assert.ok(halfCycles - Math.floor(halfCycles) < 0.1);
    hits++;
  };
  input.keys.add('KeyW');
  for (let frame = 0; frame < 180; frame++) {
    if (frame === 55) input.pressed.add('Space');
    if (frame === 125) input.keys.clear();
    last = Math.floor(p.human.phase / Math.PI);
    run(1);
  }
  assert.ok(hits >= 4);
  const stopped = hits;
  run(60); assert.equal(hits, stopped);
});

test('近景单车分四批绘制，脚踏跟随每位骑手的方向、身高和相位', () => {
  const crowd = new CrowdMesh([], [], [], 3, 3, buildHumanGeometry(DEFAULT_LOOK));
  crowd.begin();
  for (let i = 0; i < 3; i++) crowd.addRiderBike(i, 0, 4, Math.PI / 2, 0.9, 0xdbe280, i * Math.PI / 2, i);
  crowd.end();
  const parts = crowd.group.children.filter(m => m.visible);
  assert.deepEqual(parts.map(m => m.count), [3, 6, 3, 6]);
  const m = new Matrix4();
  parts[3].getMatrixAt(3, m);
  const expected = new Vector3(1 + 0.9 * (CRANK.z + CRANK.radius), CRANK.y * 0.9, 4 - CRANK.x * 0.9);
  assert.ok(new Vector3().setFromMatrixPosition(m).distanceTo(expected) < 1e-6);
  crowd.begin(); crowd.end();
  assert.ok(parts.every(m => !m.visible));
});

test('近景表情及背包的骨骼不会写入人群的 17 骨骼动画贴图', () => {
  const look = { ...DEFAULT_LOOK, hairStyle: 3, bottom: 'skirt', glasses: true, bag: 0x335588 };
  for (const lod of [0, 1, 2]) {
    const { attributes: a } = buildHumanGeometry(look, lod);
    assert.ok(a.position.array.every(Number.isFinite));
    assert.ok(a.skinIndex.array.every(i => i < (lod ? 17 : REST.length)));
    if (lod) { assert.ok(a.skinWeight.array.every((v, i) => i % 4 < 2 || v === 0)); continue; }
    for (const bone of [B.iris, B.mouth, B.pack, B.tail]) assert.ok(a.skinIndex.array.includes(bone));
  }
});

test('多种发型和服装的网格权重归一，近景装饰不增加材质批次', () => {
  const looks = [
    DEFAULT_LOOK,
    { ...DEFAULT_LOOK, hairStyle: 1, top: 'camo', bottom: 'camo' },
    { ...DEFAULT_LOOK, hairStyle: 2, top: 'shirt', bottom: 'shorts', bag: null, slim: 0.94 },
    { ...DEFAULT_LOOK, hairStyle: 3, top: 'hoodie', glasses: true, bag: 0x43607f, slim: 0.92 },
    { ...DEFAULT_LOOK, hairStyle: 4, top: 'shirt', bottom: 'skirt', slim: 0.95 },
  ];
  for (const look of looks) {
    const g = buildHumanGeometry(look), crowd = buildHumanGeometry(look, 0, false);
    const a = g.attributes;
    assert.ok(g.index.count > crowd.index.count && g.index.count < 30000 * 3);
    assert.equal(g.groups.length, 0);
    for (const attr of Object.values(a)) assert.ok(attr.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i => i < a.position.count));
    for (let i = 0; i < a.position.count; i++) {
      const w = a.skinWeight;
      assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-5);
      assert.ok(a.position.getY(i) >= 0);
    }
  }
});

test('发丝坐标只写在头发和眉毛上，发梢疏开，中远景网格不带这份数据', () => {
  for (const hairStyle of [0, 1, 2, 3, 4]) {
    const { attributes: a } = buildHumanGeometry({ ...DEFAULT_LOOK, hairStyle });
    let root = 0, tip = 0;
    assert.equal(a.strand.count, a.position.count);
    for (let i = 0; i < a.strand.count; i++) {
      const y = a.strand.getY(i);
      assert.ok(y >= 0 && y <= 1);
      if (a.kind.getX(i) !== 2) assert.ok(y === 0 && a.strand.getX(i) === 0);
      else if (y > .9) tip++;
      else if (y < .3) root++;
    }
    assert.ok(tip > 20 && root > 100);
  }
  for (const lod of [1, 2]) assert.ok(!buildHumanGeometry(DEFAULT_LOOK, lod).attributes.strand);
});

test('20–144 帧下跳跃顶点、落地次数、冲刺距离一致', () => {
  for (const fps of [20, 30, 60, 144]) {
    const { p, input, run } = setup();
    let peak = 0, count = 0;
    p.onLand = () => count++;
    input.pressed.add('Space');
    input.keys.add('KeyW'); input.keys.add('ShiftLeft');
    for (let i = 0; i < fps; i++) { run(1, fps); peak = Math.max(peak, p.pos.y); }
    assert.ok(Math.abs(peak - 0.818) < 0.005, String(peak));
    assert.equal(count, 1); assert.equal(p.pos.y, 0);
    assert.ok(Math.abs(p.pos.z - 5.4) < 0.003);
  }
});

test('提前按跳只在落地后起跳，传送清除空中状态和按键缓存', () => {
  const { p, input, run } = setup();
  input.pressed.add('Space'); run(38);
  input.pressed.add('Space'); run(1); assert.ok(p.vy < 0);
  run(5); assert.ok(p.vy > 0);
  input.pressed.add('Space'); run(1);
  p.place(0, 0, 0); run(2);
  assert.equal(p.grounded, true); assert.equal(p.human.air, 0); assert.equal(p.vy, 0);
});

test('低天花板限制跳高，高架边缘阻止踩空', () => {
  const { p, input, run, space } = setup();
  space.ceilingAt = () => 2.1;
  input.pressed.add('Space');
  for (let i = 0; i < 45; i++) { run(1); assert.ok(p.pos.y <= 0.301); }
  space.heightAt = (x, z) => z < 1 ? 4 : 0;
  p.place(0, 4, 0);
  input.keys.add('KeyW'); run(90);
  assert.ok(p.pos.z > 0.95 && p.pos.z < 1); assert.equal(p.pos.y, 4);
});

test('同速刹车时湿路距离更长，松开加速键能滑行且不空踩', () => {
  for (const wet of [0, 1]) for (const fps of [20, 60, 144]) {
    const { p, input, run } = setup();
    p.setRiding(true); p.speed = 8;
    input.keys.add('Space'); run(fps * 2, fps, wet);
    assert.equal(p.speed, 0);
    const expected = 8 ** 2 / (2 * 8.5 * (wet ? 0.74 : 1));
    assert.ok(Math.abs(p.pos.z - expected) < 0.002, String(p.pos.z));
    input.keys.clear(); p.speed = 6; run(fps / 2, fps);
    assert.ok(p.speed > 0 && p.speed < 6); assert.equal(p.pedal, 0);
  }
});

test('骑行碰墙时前轮不穿墙，脚踏、车轮和体力消耗都停止', () => {
  const { p, space, input, run } = setup();
  space.collider.addSeg(-4, 3, 4, 3, 0, 5);
  input.keys.add('KeyW'); input.keys.add('ShiftLeft');
  p.setRiding(true); p.speed = 10.5; run(20, 20);
  const z = p.pos.z, pedal = p.pedal, wheel = p.bike.rear.rotation.x;
  assert.ok(z > 2 && z + 0.55 + 0.394 <= 3);
  run(30, 30);
  assert.ok(Math.abs(p.pos.z - z) < 0.001);
  assert.ok(Math.abs(p.pedal - pedal) < 0.001);
  assert.ok(Math.abs(p.bike.rear.rotation.x - wheel) < 0.001);
  assert.equal(p.stamina, 1);
  input.keys.delete('KeyW'); input.keys.add('KeyS'); run(30);
  assert.ok(p.pos.z < z - 0.1);
});

test('全校入口雨天高速冲门，前轮停在台阶外，下车后可步行刷卡', async () => {
  const campus = outdoorCampus(), { p, input } = setup();
  p.space = campus;
  input.keys.add('KeyW'); input.keys.add('ShiftLeft');
  const front = (AXLES[1] + FENDER_RADIUS) * p.human.group.scale.y;
  for (const b of campus.buildings) for (const d of b.doors) {
    const yaw = Math.atan2(-d.nx, -d.nz);
    p.place(d.x + d.nx * 5, d.y, d.z + d.nz * 5, yaw);
    p.setRiding(true); p.speed = 11.5;
    for (let frame = 0; frame < 40; frame++) {
      p.update(.05, input, yaw, 1);
      const distance = (p.pos.x - d.x) * d.nx + (p.pos.z - d.z) * d.nz;
      assert.ok(distance - front >= 1.659, b.name);
    }
    assert.ok(Math.abs(p.speed) < .01, b.name);
  }

  const { module: { Game } } = await runnerImport('./src/game/game.ts');
  const { module: { Places } } = await runnerImport('./src/game/places.ts');
  const game = Object.assign(Object.create(Game.prototype), {
    campus, player: p, ui: { toast() {} }, s: { d: { dorm: '东区九栋', enrolled: true, quests: {} } },
    people: [], cats: [], card: { visible: false }, world: { props: { hoops: [], racks: [], benches: [] } },
    crowd: { nearest: () => null },
  });
  game.places = new Places(game);
  const d = campus.building('东区九栋').doors[0], yaw = -Math.PI / 2;
  p.place(d.x + 5, 0, d.z, yaw); p.speed = 10.5;
  for (let i = 0; i < 60; i++) p.update(1/60, input, yaw);
  assert.ok(Math.abs(p.pos.x - d.x - front - 1.66) < .001);
  const actions = game.outdoorActs();
  assert.deepEqual(actions.map(a => a.label), ['下车还车']);
  actions[0].run();
  for (let i = 0; i < 60; i++) p.update(1/60, input, yaw);
  assert.ok(!p.riding && p.pos.x - d.x > .5 && p.pos.x - d.x < 1);
  assert.equal(game.outdoorActs()[0].label, '刷卡进东区九栋');
});

test('倒车和横向骑入也被台阶挡住，路过门前或其他楼层不受阻', () => {
  const { p, space, input } = setup();
  space.doorsNear = () => [{ x: 0, y: 0, z: 0, nx: 0, nz: 1 }];
  p.setRiding(true); input.keys.add('KeyW');
  for (const [x, y, z, yaw, dir, reverse] of [
    [0, 0, 3.5, 0, Math.PI, true], [-5, 0, 1, Math.PI / 2, Math.PI / 2, false],
    [-5, 0, 3, Math.PI / 2, Math.PI / 2, false], [-5, 4.2, 1, Math.PI / 2, Math.PI / 2, false],
  ]) {
    space.heightAt = () => y;
    p.place(x, y, z, yaw); p.speed = reverse ? -1.4 : 7;
    for (let i = 0; i < 120; i++) p.update(1/60, input, dir);
    if (reverse) assert.ok(Math.abs(p.pos.z - (1.66 - AXLES[0] + FENDER_RADIUS)) < .001);
    else if (!y && z === 1) assert.ok(Math.abs(p.pos.x + 1.91 + AXLES[1] + FENDER_RADIUS) < .001);
    else assert.ok(p.pos.x > 5);
  }
});

function parkingScene(name = '东区九栋') {
  const c = outdoorCampus(), d = c.building(name).doors[0];
  c.groundSurface = () => Surf.Grass; c.pave = () => {};
  const props = Object.assign(Object.create(Props.prototype), { c, group: new Group(), tiles: [], rackDetail: bikeGeometry() });
  props.buildParking();
  const end = c.nearestNode(d.x + d.nx * 1.5, d.z + d.nz * 1.5);
  const crowd = new Crowd(c, props, 12, 1), w = crowd.list[0];
  const camera = new PerspectiveCamera(65, 1.8, .1, 200), sun = new Vector3(0, 1, 0);
  const parked = () => props.tiles.reduce((n, mesh) => n + mesh.count, 0);
  const slots = props.racks.flatMap(r => r.slots);
  const draw = (px, pz, dt = .05) => crowd.update(dt, px, 0, pz, camera, 8, 1, true, sun);
  crowd.cool = 10000;
  camera.position.set(d.x + 20, 3, d.z); camera.lookAt(d.x, 1, d.z); camera.updateMatrixWorld();
  const rows = crowd.parking.get(end);
  return { c, d, end, crowd, w, parked, slots, draw, props, rows };
}

test('教六路口的公共车位避开桥柱，出车通道接入地面步行区', () => {
  const { c, props } = parkingScene();
  const rows = props.racks.filter(r => r.x>36 && r.x<48 && r.z>-309 && r.z<-266);
  assert.equal(rows.length,3);
  for (const r of rows) {
    assert.ok(r.access>=0 && Math.abs(c.gn[3*r.access+1])<.15);
    assert.ok(r.slots.some(s=>!s.bike) && r.slots.filter(s=>s.bike).length>=5);
    for (const slot of r.slots) for (const offset of [-1.6,0,2.45]) {
      const p = {x:slot.x+offset*r.door.nx,z:slot.z+offset*r.door.nz};
      assert.ok(Math.abs(c.heightAt(p.x,p.z,0))<.05);
      assert.ok(!c.collider.resolve(p,0,.47));
    }
  }
});

test('有停车区的楼门也能正常步行，出门时不会被车道偏移推到门内', () => {
  const { c, crowd, w } = parkingScene();
  for (const [n, door] of crowd.doorNodes) for (const lat of [0, 1]) {
    crowd.start(w, [n, c.adj[n][0]], 0, 0, 'walk', 1.5, lat);
    crowd.side(w);
    assert.ok((w.x - door.x) * door.nx + (w.z - door.z) * door.nz > .6);
    crowd.clear();
  }
});

test('东区九栋骑车路人停进车位再进楼，近景和远景都保留原车', () => {
  const { d, end, crowd, w, draw, parked, props } = parkingScene();
  for (const rigs of [0, 1]) {
    crowd.setMax(1, rigs);
    const px = d.x + (rigs ? 2.61 : 80), pz = d.z;
    crowd.setPlayer(-Math.PI / 2, 0, !!rigs);
    const before = parked();
    assert.ok(crowd.start(w, [crowd.access(end, false), end], 0, 0, 'ride', 5, .5));
    crowd.side(w);
    const { drop, bike } = w.trip, states = [], phases = [];
    let walking = 0, sawBike = false;
    for (let i = 0; i < 1000; i++) {
      if (w.x < d.x + 6) w.jam = 3;
      draw(px, pz, rigs ? 1/60 : .05);
      if (w.mode !== states.at(-1)) states.push(w.mode);
      if (w.trip && w.trip.phase !== phases.at(-1)) phases.push(w.trip.phase);
      if (w.mode === 'off') break;
      if (w.mode === 'ride') {
        assert.ok(Math.hypot(w.x - d.x, w.z - d.z) > 3.8);
        assert.equal(parked(), before);
        assert.equal(drop.bike, null);
        if ((rigs ? crowd.mesh.rider : crowd.mesh.bikes).some(m => m.count)) sawBike = true;
        if (w.trip.phase === 'lock') {
          assert.ok(Math.hypot(w.x - drop.x, w.z - drop.z) < .001);
          assert.equal(w.v, 0);
        }
      } else {
        walking++;
        assert.ok(w.v < 2);
        assert.ok([...crowd.mesh.bikes, ...crowd.mesh.rider].every(m => !m.count));
        assert.equal(drop.bike, bike);
        assert.equal(parked(), before + 1);
      }
      if (w.rig) assert.equal(w.rig.h.action, w.mode === 'ride' ? 'ride' : 'move');
    }
    assert.deepEqual(states, ['ride', 'walk', 'off']);
    assert.deepEqual(phases, ['approach', 'align', 'dock', 'lock', 'stepOff', 'leave']);
    assert.ok(walking > 15 && sawBike && Math.hypot(w.x - d.x, w.z - d.z) < 2.1);
    crowd.clear();
    assert.equal(drop.bike, bike);
    assert.ok(!drop.reserved);
    const matrix = new Matrix4(), color = new Color();
    assert.ok(props.tiles.some(mesh => {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        if (Math.hypot(matrix.elements[12] - drop.x, matrix.elements[14] - drop.z) > .001) continue;
        mesh.getColorAt(i, color);
        assert.equal(color.getHex(), bike.color);
        assert.ok(Math.abs(new Vector3().setFromMatrixScale(matrix).x - bike.scale) < .0001);
        return true;
      }
    }));
  }
});

test('从东区九栋步行取车，倒车出位后沿路骑行，在东区十栋停回同一辆车', () => {
  const { c, d, end, crowd, w, draw, parked, slots } = parkingScene();
  crowd.setMax(1, 1);
  const door10 = c.building('东区十栋').doors[0];
  const dest = c.nearestNode(door10.x, door10.z), next = crowd.access(dest, false);
  const path = [end, crowd.access(end, true)], tree = c.flowTo(next, true);
  while (tree.next[path.at(-1)] >= 0) path.push(tree.next[path.at(-1)]);
  assert.equal(path.at(-1), next);
  path.push(dest);
  crowd.setPlayer(0, 0, false);
  assert.ok(crowd.start(w, path, 0, 0, 'ride', 5, .5));
  crowd.side(w);
  const { pickup, bike, drop } = w.trip, before = parked();
  assert.equal(bike, pickup.bike);
  for (let i = 0; i < 300 && w.mode === 'walk'; i++) {
    assert.equal(pickup.bike, bike);
    assert.equal(parked(), before);
    draw(d.x+9, d.z-5);
  }
  assert.equal(w.mode, 'ride');
  assert.equal(pickup.bike, null);
  assert.equal(parked(), before - 1);
  assert.ok(Math.hypot(w.x - pickup.x, w.z - pickup.z) < .001);
  const phases = new Set();
  for (let i = 0; i < 1800 && w.mode !== 'off'; i++) {
    if (w.trip) phases.add(w.trip.phase);
    draw((d.x + door10.x) / 2, (d.z + door10.z) / 2);
    assert.equal(parked() + Number(w.mode === 'ride'), before);
  }
  assert.deepEqual([...phases], ['reverse', 'turnOut', 'road', 'approach', 'align', 'dock', 'lock', 'stepOff', 'leave']);
  assert.equal(w.mode, 'off');
  assert.ok(Math.hypot(w.x - door10.x, w.z - door10.z) < 2.1);
  assert.equal(drop.bike, bike);
  assert.equal(pickup.bike, null);
  assert.ok(slots.every(s => !s.reserved));
});

test('东区五栋多名骑手同时到达，车位独占，满位改选另一排，回收后释放预约', () => {
  const { d, end, crowd, draw, parked, slots, rows } = parkingScene('东区五栋');
  const [row, other] = rows;
  const booked = new Set(), before = parked();
  crowd.setMax(12, 1);
  for (const rider of crowd.list) {
    const road = crowd.access(end, false);
    if (road < 0) break;
    assert.ok(crowd.start(rider, [road, end], 0, 0, 'ride', 5, .5));
    crowd.side(rider);
    assert.ok(!booked.has(rider.trip.drop));
    booked.add(rider.trip.drop);
  }
  assert.ok(booked.size > 1 && [...booked].some(s => s.rack === other));
  assert.equal(crowd.access(end, false), -1);
  assert.equal(crowd.start(crowd.list.at(-1), [row.access, end], 0, 0, 'ride', 5, .5), false);
  const cancelled = crowd.list[0].trip.drop;
  crowd.off(crowd.list[0]);
  assert.equal(cancelled.reserved, false);
  assert.equal(cancelled.bike, null);
  assert.equal(crowd.access(end, false), cancelled.rack.access);
  assert.equal(parked(), before);
  for (let i = 0; i < 1100 && crowd.count(); i++) draw(d.x, d.z - 8);
  assert.equal(crowd.count(), 0);
  assert.equal(parked(), before + booked.size - 1);
  assert.equal(cancelled.bike, null);
  assert.ok(slots.every(s => !s.reserved));
});

test('坡度和草地影响滑行，暂停后不再移动', () => {
  function coast(slope, surface = Surf.Road) {
    const { p, space, run } = setup();
    space.heightAt = (_, z) => z * slope;
    space.surfaceAt = () => surface;
    p.setRiding(true); p.speed = 6;
    run(60);
    const z = p.pos.z;
    p.frozen = true; run(30);
    assert.equal(p.pos.z, z);
    return z;
  }
  const flat = coast(0);
  assert.ok(coast(0.12) < flat && coast(-0.12) > flat);
  assert.ok(coast(0, Surf.Grass) < flat);
});

test('高速骑行时双脚跟随曲柄转动', () => {
  const { p, input, run } = setup();
  p.setRiding(true);
  input.keys.add('KeyW'); input.keys.add('ShiftLeft');
  p.speed = 10.5;
  run(24);
  for (let frame = 0; frame < 30; frame++) {
    run(1);
    for (const side of [-1, 1]) {
      const foot = p.human.boneWorld(side === 1 ? 'footL' : 'footR');
      const ankle = new Vector3(side * CRANK.x, CRANK.y + 0.1 + side * Math.cos(p.pedal) * CRANK.radius,
        CRANK.z - 0.04 + side * Math.sin(p.pedal) * CRANK.radius);
      p.human.group.worldToLocal(foot);
      assert.ok(foot.distanceTo(ankle) < 0.05, String(foot.distanceTo(ankle)));
    }
  }
});

test('骑姿双手跟随转把，转向时车身向弯内倾斜', () => {
  const { p, input, run } = setup();
  p.setRiding(true);
  for (const angle of [-0.55, 0, 0.55]) {
    p.human.steer = angle;
    p.human.update(0.6, 0); p.human.group.updateMatrixWorld(true);
    for (const side of [-1, 1]) {
      const hand = p.human.bones[side === 1 ? B.handL : B.handR];
      const palm = new Vector3(0, -0.06, 0).applyMatrix4(hand.matrixWorld);
      const target = new Vector3(side * HANDLE.x, HANDLE.y, HANDLE.z - HANDLE.pivot);
      target.applyAxisAngle(new Vector3(0, 1, 0), angle); target.z += HANDLE.pivot;
      assert.ok(palm.distanceTo(target) < 0.03, String(palm.distanceTo(target)));
    }
  }
  p.speed = 6; input.keys.add('KeyD'); run(15);
  assert.ok(p.yaw < 0 && p.human.steer < 0 && p.human.group.rotation.z > 0);
});

test('斜墙穿过格角，跨格圆柱与圆心重合时也能推出', () => {
  const c = new Collider();
  c.addSeg(12, 12.3, 21, 21.3, 0, 4);
  assert.ok(c.ray(15.8, 1, 16.01, 15.8, 1, 16.2) < 1);
  c.addCircle(32.8, 0, 1.2);
  const p = { x: 31.66, z: 0 };
  assert.ok(c.resolve(p, 0, 0.2)); assert.ok(p.x < 31.41);
  p.x = 32.8; assert.ok(c.resolve(p, 0, 0.2)); assert.ok(p.x > 34.19);
});

test('四人宿舍读书和打字时，不同身高的指尖落在书页与键盘上方', () => {
  const { p } = setup(), h = p.human;
  for (const height of [.93, 1, 1.06]) for (const action of ['type', 'deskRead']) {
    h.group.position.set(0, 0, 0);
    h.group.rotation.set(0, 0, 0);
    h.group.scale.setScalar(height);
    h.seatY = .46 / height;
    h.action = action;
    for (let i = 0; i < 180; i++) {
      h.update(1/60, 0);
      if (i < 60) continue; // 先完成从站姿到坐姿的过渡
      for (const side of ['L','R']) {
        const {x,y,z} = h.boneWorld('tip'+side);
        assert.ok(x * (side === 'L' ? 1 : -1) > 0);
        assert.ok(Math.abs(x) < .16 && z > .47 && z < .57);
        assert.ok(y > .77 && y < (action === 'type' ? .811 : .84));
      }
    }
  }
});

test('对话在标点和句尾停顿，等待回答时合嘴和收手', () => {
  const { p } = setup(), h = p.human, text = '同学，欢迎！';
  assert.equal(speechAt(text, 0), 1);
  assert.equal(speechAt(text, .36), 0);
  assert.equal(speechAt(text, .66), 1);
  assert.equal(speechAt(text, .84), 0);
  assert.equal(speechAt(text, 2), 0);
  h.action = 'talk';
  let open = 0;
  for (let i = 0; i < 100; i++) {
    h.speech = speechAt(text, i / 60); h.update(1 / 60, 0);
    open = Math.max(open, REST[B.mouth][2] - h.bones[B.mouth].position.y);
  }
  assert.ok(open > .002);
  assert.ok(Math.abs(REST[B.mouth][2] - h.bones[B.mouth].position.y) < 1e-5);
  assert.ok(Math.abs(h.bones[B.foreR].rotation.x) < .2);
});

test('对话取景容纳两种身高和不同来向，结束后恢复玩家原有视角', () => {
  const { p } = setup();
  const partner = { position: new Vector3(), scale: new Vector3() };
  const input = { enabled: false };
  for (const aspect of [16 / 9, .78, 2.38]) for (const yaw of [0, -1.1, Math.PI, 1.57]) {
    for (const d of [.6, 1.6, 2.29]) for (const h of [.93, 1.08]) {
      const camera = new PerspectiveCamera(58, aspect, .08, 100), cam = new FollowCam(camera);
      cam.yaw = yaw; cam.pitch = .14; cam.dist = 4.1;
      partner.position.set(0, 0, d); partner.scale.setScalar(h);
      p.human.group.scale.setScalar(h < 1 ? 1 : .95);
      cam.update(1 / 60, input, p);
      const base = camera.position.clone();
      cam.update(1 / 60, input, p, 9, partner);
      assert.ok(camera.position.distanceTo(base) < .05);
      for (let i = 0; i < 65; i++) cam.update(1 / 40, input, p, 9, partner);
      camera.updateMatrixWorld();
      const heads = [new Vector3(0, 1.85 * p.human.group.scale.y, 0), new Vector3(0, 1.85 * h, d)];
      for (const v of heads) {
        v.project(camera);
        assert.ok(Math.abs(v.x) < .89 && v.y < .93 && v.z < 1);
      }
      assert.ok(Math.abs(heads[0].x - heads[1].x) > .1);
      for (let i = 0; i < 90; i++) cam.update(1 / 30, input, p);
      assert.ok(camera.position.distanceTo(base) < .005 && Math.abs(camera.fov - 58) < .055);
      assert.deepEqual([cam.yaw, cam.pitch, cam.dist], [yaw, .14, 4.1]);
    }
  }
});

test('镜头绕开柱体，遮挡消失时平滑拉远', () => {
  const { p, space } = setup();
  const cam = new FollowCam(new PerspectiveCamera(58, 16 / 9, 0.08, 100));
  cam.shoulder = cam.pitch = 0;
  space.collider.addCircle(0, -2, 0.4, 3);
  const update = () => cam.update(1 / 60, { enabled: false }, p);
  update(); assert.ok(cam.cam.position.z > -1.6);
  cam.yaw = Math.PI; update();
  assert.ok(cam.cam.position.z > 1.5 && cam.cam.position.z < 2);
  for (let i = 0; i < 90; i++) update();
  assert.ok(cam.cam.position.z > 4.5);
});

test('弯道只补外角和端点，左右转的三角形均朝上', () => {
  for (const sign of [-1, 1]) {
    const mesh = new Mesher();
    mesh.ribbon(Float32Array.of(0, 0, 4, 0, 8, 0, 8, sign * 8), 6, 0);
    assert.equal(mesh.idx.length / 3, 6 + 16 + 4);
    const v = i => new Vector3().fromArray(mesh.pos, mesh.idx[i] * 3);
    for (let i = 0; i < mesh.idx.length; i += 3) {
      const a = v(i);
      assert.ok(v(i + 1).sub(a).cross(v(i + 2).sub(a)).y > 0);
    }
  }
});

test('立面按画质和视锥剔除，底层入口留空并保留上层遮阳板', () => {
  const face = Float32Array.of(-2.1, 0, 2.1, 0, 2.1, -1, -2.1, -1);
  const b = { campus: true, fh: 4.2, kind: 'teach', doors: [{ x: 0, y: 0, z: 0 }],
    slabs: [{ polys: [[face]], y0: 0, y1: 8.4 }] };
  const detail = new FacadeDetails({ buildings: [b] });
  const cam = new PerspectiveCamera(60, 1, 0.1, 200);
  cam.position.set(0, 4, 45); cam.updateMatrixWorld();
  const count = quality => {
    detail.update(cam, quality);
    return detail.group.children.reduce((n, m) => n + m.count, 0);
  };
  assert.equal(count('low'), 0);
  assert.equal(count('high'), 1);
  cam.rotation.y = Math.PI; cam.updateMatrixWorld();
  assert.equal(count('high'), 0);
});

test('沿立面分区边缘移动与传送后，近景窗格按实际距离增减', () => {
  const buildings = [-96, -48, 0, 48, 96, 480].map(x => ({
    campus: true, fh: 4.2, kind: 'teach', doors: [],
    slabs: [{ polys: [[Float32Array.of(x - 2.1, 0, x + 2.1, 0, x + 2.1, -1, x - 2.1, -1)]], y0: 0, y1: 8.4 }],
  }));
  const detail = new FacadeDetails({ buildings }), cam = new PerspectiveCamera(110, 2, .1, 240);
  for (const [x, z, quality, centers] of [
    [-47, 35, 'high', [-96, -48, 0]], [-42, 32, 'high', [-96, -48, 0]],
    [-40, 31, 'low', []], [-40, 30, 'low', [-48]],
    [38, 30, 'medium', [0, 48]], [48, 30, 'medium', [0, 48, 96]],
    [480, 28, 'low', [480]], [0, 50, 'high', [-48, 0, 48]],
  ]) {
    cam.position.set(x, 4, z); cam.updateMatrixWorld();
    detail.update(cam, quality);
    const main = detail.group.children[0];
    const visible = Array.from({ length: main.count }, (_, i) => Math.round(main.instanceMatrix.array[16 * i + 12] + 2.1) || 0);
    assert.deepEqual(visible.sort((a, b) => a - b), centers.flatMap(cx => [cx, cx]));
  }
});

test('换装同步替换投影并释放旧网格，背包和马尾跟随同一套骨骼', () => {
  const { p } = setup(), h = p.human;
  const shadow = h.group.children.find(o => o.isSkinnedMesh && o.layers.isEnabled(NEAR_SHADOW));
  assert.ok(shadow?.castShadow && !h.mesh.castShadow && !shadow.layers.isEnabled(0));
  assert.equal(shadow.skeleton, h.mesh.skeleton);
  assert.ok(shadow.bindMatrix.equals(h.mesh.bindMatrix));
  let disposed = 0;
  for (const m of [h.mesh, shadow]) m.geometry.addEventListener('dispose', () => disposed++);
  p.setLook({ ...DEFAULT_LOOK, hairStyle: 3, height: .96 });
  assert.equal(disposed, 2);
  assert.equal(h.group.scale.y, .96);
  const a = shadow.geometry.attributes;
  assert.ok(a.skinIndex.array.includes(B.tail) && a.skinIndex.array.includes(B.pack));
  assert.ok(shadow.geometry.index.count < h.mesh.geometry.index.count / 6);
  assert.equal(a.position.count, a.skinWeight.count);
  assert.ok(!a.color && !a.kind);
  const mid = buildHumanGeometry(DEFAULT_LOOK, 1), rig = shadowGeometry(mid);
  assert.ok(mid.attributes.normal && !rig.attributes.normal);
  assert.deepEqual(Object.keys(rig.attributes).sort(), Object.keys(a).sort());
  assert.equal(rig.index, mid.index);
  for (const key of Object.keys(a)) assert.equal(rig.attributes[key], mid.attributes[key]);
  p.setLook({ ...DEFAULT_LOOK, bag: null });
  assert.ok(!shadow.geometry.attributes.skinIndex.array.includes(B.pack));
});

test('分区绘制覆盖跨区三角形，转头、变焦和两层投影切换不漏面、不污染其他视图', () => {
  const m = new Mesher();
  for (let x = -400; x <= 400; x += 50) for (let z = -400; z <= 400; z += 50) m.box(x, z, 0, 9, 6, 8);
  m.quad([-530, 1, -25], [530, 1, -25], [530, 2, -25], [-530, 2, -25], [0, 0, 1]);
  const mesh = spatialMesh(m, new MeshStandardMaterial());
  const { index, drawRange, attributes } = mesh.geometry;
  const main = new PerspectiveCamera(52, 16 / 9, .05, 670);
  const mirror = main.clone(), near = new OrthographicCamera(-58, 58, 58, -58, 1, 600);
  const far = new OrthographicCamera(-245, 245, 245, -245, 1, 900);
  main.position.set(0, 2, 4); mirror.position.set(-200, -3, 15); mirror.rotation.y = Math.PI;
  near.position.set(30, 220, 170); far.position.set(350, 420, -200);
  near.lookAt(0, 0, 0); far.lookAt(0, 0, 0);
  function draw(cam) {
    cam.updateMatrixWorld();
    if (cam.isOrthographicCamera) mesh.onBeforeShadow(null, null, main, cam);
    else mesh.onBeforeRender(null, null, cam);
    return index.array.subarray(drawRange.start, drawRange.start + drawRange.count);
  }
  const first = draw(main).slice(), version = index.version;
  assert.ok(first.length && first.length < m.idx.length);
  assert.ok(first.includes(m.count - 1));
  main.rotation.y += .016; main.position.x += .08;
  assert.deepEqual(draw(main), first);
  assert.equal(index.version, version);
  const starts = new Set([drawRange.start]);
  for (const cam of [mirror, near, far]) { draw(cam); starts.add(drawRange.start); }
  assert.equal(starts.size, 4);
  const cached = index.version;
  assert.deepEqual(draw(main), first);
  assert.equal(index.version, cached);
  // 每一个与当前视锥相交的三角形包围盒都应保留，即使三顶点都在视锥外。
  const bounds = [], v = new Vector3();
  for (let i = 0; i < m.idx.length; i += 3) {
    const box = new Box3();
    for (let j = 0; j < 3; j++) box.expandByPoint(v.fromBufferAttribute(attributes.position, m.idx[i + j]));
    bounds.push(box);
  }
  for (let i = 0; i < 96; i++) {
    main.rotation.y = .07 * i; main.position.x = i * 1.33;
    main.fov = 55 + 22 * Math.sin(i * .21); main.updateProjectionMatrix();
    const ids = draw(main), view = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse));
    const included = new Set();
    for (let j = 0; j < ids.length; j += 3) included.add(ids[j] * m.count + ids[j + 2]);
    for (let j = 0; j < bounds.length; j++) if (view.intersectsBox(bounds[j])) {
      assert.ok(included.has(m.idx[j * 3] * m.count + m.idx[j * 3 + 2]), `第 ${i} 帧漏掉三角形 ${j}`);
    }
  }
});

test('入口只实例化镜头前方的门楼，楼层高度和朝向保持一致', () => {
  const entry = new Entrances([{ x: 0, y: 4.2, z: 0, nx: 0, nz: 1 }, { x: 0, y: 0, z: 25, nx: 0, nz: -1 }]);
  const cam = new PerspectiveCamera(65, 1, .1, 1000);
  const update = () => { cam.updateMatrixWorld(); entry.update(cam, 1); return entry.mesh.count; };
  cam.position.set(0, 5.7, 8);
  assert.equal(update(), 1);
  const version = entry.mesh.instanceMatrix.version;
  entry.update(cam, 0);
  assert.equal(entry.mesh.instanceMatrix.version, version);
  const mat = new Matrix4();
  entry.mesh.getMatrixAt(0, mat);
  assert.ok(Math.abs(mat.elements[13] - 4.2) < 1e-5 && mat.determinant() > .999);
  cam.rotation.y = Math.PI;
  assert.equal(update(), 1);
  entry.mesh.getMatrixAt(0, mat);
  assert.equal(mat.elements[14], 25);
  assert.equal(mat.elements[10], -1);
  cam.position.z = -300;
  assert.equal(update(), 0);
  assert.ok(!entry.mesh.visible);
});

// 直接加载游戏里的 TypeScript，在无窗口环境中测试真实移动、镜头和骨骼。
import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { runnerImport } from 'vite';

const { module: { Player, FollowCam } } = await runnerImport('./src/actors/player.ts');
const { module: { Collider, Surf } } = await runnerImport('./src/world/campus.ts');
const { module: { DEFAULT_LOOK } } = await runnerImport('./src/game/start.ts');
const { module: { B, buildHumanGeometry, REST } } = await runnerImport('./src/actors/figure.ts');
const { module: { HANDLE, CRANK } } = await runnerImport('./src/actors/bike.ts');
const { module: { Mesher } } = await runnerImport('./src/world/geo.ts');
const { module: { FacadeDetails } } = await runnerImport('./src/world/facadeDetails.ts');
const { module: { CrowdMesh } } = await runnerImport('./src/actors/crowdmesh.ts');
const { module: { BASKET, Shot, SPOTS } } = await runnerImport('./src/game/basketball.ts');
const { module: { Splashes } } = await runnerImport('./src/world/splashes.ts');
const { module: { reuseReflection } } = await runnerImport('./src/world/water.ts');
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

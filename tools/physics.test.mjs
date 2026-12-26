// 直接加载游戏里的 TypeScript，在无窗口环境中测试真实移动、镜头和骨骼。
import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { runnerImport } from 'vite';

const { module: { Player, FollowCam } } = await runnerImport('./src/actors/player.ts');
const { module: { Collider, Surf } } = await runnerImport('./src/world/campus.ts');
const { module: { DEFAULT_LOOK } } = await runnerImport('./src/game/start.ts');
const { module: { B } } = await runnerImport('./src/actors/figure.ts');
const { module: { HANDLE, CRANK } } = await runnerImport('./src/actors/bike.ts');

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

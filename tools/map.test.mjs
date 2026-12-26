import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runnerImport } from 'vite';

const { module: { Campus, Surf } } = await runnerImport('./src/world/campus.ts');
const { module: { Play } } = await runnerImport('./src/game/play.ts');
const { module: { Game } } = await runnerImport('./src/game/game.ts');
const { module: { mapPlaces, buildingAt, pinAt, routeMetres, walkRoute } } = await runnerImport('./src/game/navigation.ts');
const { module: { MapView } } = await runnerImport('./src/ui/mapView.ts');

const campus = new Campus();
campus.rasterSurfaces = () => {}; // 无浏览器的测试只在选点用例中提供地表类型。
campus.decode(JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url), 'utf8')));
const { start, field } = new Play({ campus });
const shop = campus.points.find(p => p.n.includes('菜鸟'));
const i = 3 * campus.nearestNode(shop.x, shop.z);
const courier = Array.from(campus.gn.subarray(i, i + 3));
const gate = { x: 357, y: 0, z: 470 };
const places = mapPlaces(campus, '东区五栋', courier, start, field);
const library = places.find(p => p.name === '图书馆');

test('挑战路与中环西路立体交叉，桥下选点和回宿舍导航不吸附到桥面', () => {
  const c = Object.create(campus);
  c.groundSurface = () => Surf.Road;
  const from = { x: 24.25, y: c.heightAt(24.25,-359,0), z: -359 };
  const below = pinAt(c,16,-380,from), above = pinAt(c,16,-380,{x: 24, y: 4.15, z: -380});
  assert.match(below.name, /桥下/);
  assert.match(above.name, /桥上/);
  assert.ok(above.p[1] - below.p[1] > 6);
  assert.equal(c.ceilingAt(16,-380,above.p[1]), Infinity);
  assert.ok(c.ceilingAt(16,-380,below.p[1]) - below.p[1] > 5);
  assert.equal(c.ceilingAt(16,-427,below.p[1]), Infinity);
  assert.equal(pinAt(c,3,-378,from).name, '附近道路');
  const route = walkRoute(c,from,places[0].p);
  assert.ok(route.some(([x,y,z]) => z < -416 && y < -2.5 && x < 26));
  assert.ok(route.every(([,y]) => y <= 0));
  assert.ok(routeMetres(from,route) < 400);
  const a = c.nearestNode(16,-319,-.6), b = c.nearestNode(68,-474,0);
  assert.ok(c.flowTo(b,true).dist[a] < 225, '骑车能沿缓坡穿过桥下');
});

test('东区出口两侧是上坡，楼前步梯单独按踏步采样', () => {
  for (const dir of [-1,1]) {
    let prev = campus.heightAt(16,-427,0);
    for (let i = 1; i <= 55; i++) {
      const x = 16+dir*i, y = campus.heightAt(x,-427,prev);
      assert.ok(y >= prev && y - prev < .08);
      if (i > 11 && i < 48) assert.ok(y > prev);
      assert.equal(campus.flightAt(x,-427,y),undefined);
      prev = y;
    }
    assert.equal(prev,0);
  }
  const y = campus.heightAt(9.8,-436,0);
  assert.ok(campus.flightAt(9.8,-436,y));
  assert.ok(campus.heightAt(9.8,-436,y,true) > y);
});

test('读取东西区存档时仅标出本人的宿舍，列表置顶并指向门外', () => {
  for (const [dorm, food] of [['东区五栋', '第二饭堂'], ['西六栋', '广工西三食堂']]) {
    const list = mapPlaces(campus, dorm, courier, start, field);
    assert.equal(list[0].name, dorm);
    assert.deepEqual(list.filter(p => p.icon === 'home'), [list[0]]);
    assert.equal(list.find(p => p.icon === 'food').name, food);
    const d = campus.building(dorm).doors[0];
    assert.deepEqual(list[0].p, [d.x + d.nx * 1.4, d.y, d.z + d.nz * 1.4]);
    assert.equal(new Set(list.map(p => p.name)).size, list.length);
  }
  const { cx, cz } = campus.building('东区五栋');
  assert.equal(buildingAt(places, cx, cz), places[0]);
  assert.equal(buildingAt(places, 357, 470), undefined);
});

test('所有列表地点能从正门寻路，宿舍和图书馆路线保留门口高度', () => {
  assert.equal(places.length, campus.buildings.filter(b => b.campus && b.doors.length && b.name).length + 7);
  for (const place of places) {
    const path = walkRoute(campus, gate, place.p);
    assert.ok(path.length >= 2, place.name);
    assert.deepEqual(path[0], [gate.x, gate.y, gate.z]);
    assert.deepEqual(path.at(-1), place.p);
    assert.ok(routeMetres(gate, path) > 0, place.name);
  }
  assert.equal(library.p[1], 4.2);
  assert.ok(Math.abs(walkRoute(campus, gate, library.p).at(-2)[1] - library.p[1]) < .01);
});

test('广场近路不折返，进出路网时避开正门树干和跑道外的障碍', () => {
  const volunteer = [352, 0, 455];
  assert.equal(routeMetres(gate, walkRoute(campus, gate, volunteer)), 16);
  const track = places.find(p => p.name === '中心体育场跑道');
  const path = walkRoute(campus, gate, track.p);
  for (const j of [1, 2, path.length - 1]) {
    const [x, y, z] = path[j - 1], [a, h, b] = path[j];
    assert.equal(campus.collider.ray(x, y + .5, z, a, h + .5, b), 1);
  }
});

test('沿宿舍路线中途开图，路段中间起步不会绕回上一个路口', () => {
  const home = places[0].p, route = walkRoute(campus, gate, home);
  let checked = 0;
  for (let i = 1; i < route.length - 1; i++) {
    const [a, h, b] = route[i], [x, y, z] = route[i + 1];
    if (Math.hypot(x - a, z - b) < 10) continue;
    const mid = { x: a * .6 + x * .4, y: h * .6 + y * .4, z: b * .6 + z * .4 };
    const path = walkRoute(campus, mid, home);
    assert.deepEqual(path.at(-1), home);
    assert.ok(routeMetres(mid, path) <= routeMetres(mid, route.slice(i + 1)) + 2, '路段 ' + i);
    checked++;
  }
  assert.ok(checked > 10);
});

test('自选目的地保留可走坐标，点击湖面改到道路，图外不产生虚假路线', () => {
  const map = Object.create(campus);
  map.surfaceAt = () => Surf.Pave;
  assert.deepEqual(pinAt(map, 352, 455).p, [352, 0, 455]);
  map.surfaceAt = () => Surf.Water;
  const water = pinAt(map, 224, 198);
  const n = campus.nearestNode(224, 198);
  assert.deepEqual(water.p, Array.from(campus.gn.subarray(n * 3, n * 3 + 3)));
  assert.equal(pinAt(map, campus.bounds[2] + 1, 0), null);
  assert.deepEqual(walkRoute(map, gate, [5000, 0, 5000]), []);
});

test('适配侧栏和窄屏，拖动与连续缩放后准星仍对应相同的地面位置', () => {
  const points = walkRoute(campus, gate, places[0].p);
  for (const [width, height, left] of [[1920, 911, 306], [1280, 720, 306], [390, 740, 0]]) {
    const view = Object.assign(new MapView(campus.bounds), { width, height, left });
    view.fit(gate, points);
    for (const [x, , z] of points) {
      const [a, b] = view.project(x, z);
      assert.ok(a > left && a < width && b > 60 && b < height - 45);
    }
    const [a, b] = view.project(126, -500);
    view.pan(24, 31);
    for (const k of [1.15, 2, .65]) {
      view.zoom(a + 24, b + 31, k);
      const [x, z] = view.at(a + 24, b + 31);
      assert.ok(Math.hypot(x - 126, z + 500) < 1e-6);
    }
    view.fit(gate, [[352, 0, 455]], 'select');
    const [gx, gy] = view.project(gate.x, gate.z), [tx, ty] = view.project(352, 455);
    assert.ok(Math.hypot(tx - gx, ty - gy) > 50);
  }
});

test('从室内开图使用室外门口，关闭后导航接管，清除后恢复原任务', () => {
  let uiOptions;
  const game = Object.assign(Object.create(Game.prototype), {
    ui: { bigmap: value => { uiOptions = value; } },
    campus, player: { pos: { x: 1, y: 0, z: 1 }, yaw: 0 },
    room: {}, back: { ...gate, yaw: Math.PI }, lesson: { goal: null, st: null },
    s: { d: { enrolled: true, quests: { enrol: 2 }, tracked: 'enrol', dorm: '东区五栋' }, nextClass: () => null },
    locations: places, people: [], nav: null, route: [],
  });
  game.openMap();
  assert.deepEqual(uiOptions.origin, gate);
  assert.equal(uiOptions.yaw, Math.PI);
  assert.equal(uiOptions.automatic.name, '新生报到');
  uiOptions.commit(library);
  game.room = game.back = null;
  game.player.pos = gate;
  game.updateRoute(0);
  assert.equal(game.target().name, library.name);
  assert.deepEqual(game.route, walkRoute(campus, gate, library.p));
  game.openMap();
  assert.equal(uiOptions.selected, library);
  assert.deepEqual(uiOptions.remaining, game.ahead);
  uiOptions.commit(null);
  assert.deepEqual(game.route, []);
  assert.deepEqual(game.target().p, places[0].p);
});

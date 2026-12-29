// 就座同学的姿势、书包与桌面物品，以及图书馆、饭堂、教室和宿舍陈设的尺寸。
import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Group, Matrix4, Vector3 } from 'three';
import { runnerImport } from 'vite';

const load = async (p) => (await runnerImport(`./src/${p}.ts`)).module;
const { B, buildHumanGeometry, faceOf, looseBag, withoutBag } = await load('actors/figure');
const { Human } = await load('actors/humanoid');
const { DEFAULT_LOOK } = await load('game/start');
const { ColoredMesher } = await load('world/geo');
const { books, bentChair, woodChair } = await load('interior/furniture');
const { diningTables, dishAt, PANS, serveStalls } = await load('interior/canteenView');
const { CANTEEN_COLUMNS, canteenHall, CEILING } = await load('interior/canteenHall');
const { BAND, LIBRARY_COLUMNS, libraryHall } = await load('interior/libraryHall');
const { CANTEEN_CELLS, HALL_ART, LIBRARY_CELLS } = await load('interior/hallArt');
const { readingTable, stacks } = await load('interior/libraryView');
const { layTables, pastime } = await load('interior/seatProps');
const { makeRng } = await load('util/math');
const { acoustic, cleaning, deskAndStool, doorTrim, drapes, sashes } = await load('interior/classView');
const { belongings, net, shared } = await load('interior/dormClutter');
const { DormParts } = await load('interior/dormFurniture');
const { Kit } = await load('interior/room');
const { Collider } = await load('world/campus');
const { Mesher } = await load('world/geo');

const look = { ...DEFAULT_LOOK, bag: 0x334455 };
const box = (g) => { g.computeBoundingBox(); return g.boundingBox; };
const finite = (g) => { for (const k of ['position', 'normal']) for (const v of g.attributes[k].array) assert.ok(Number.isFinite(v)); };

test('坐下卸书包：身体一片不少，书包单独成形并挂在椅背后', () => {
  for (const lod of [0, 1, 2]) {
    const worn = buildHumanGeometry(look, lod), bare = withoutBag(worn), start = worn.userData.bagStart;
    const plain = buildHumanGeometry({ ...look, bag: null }, lod);
    assert.ok(start > 0 && start < worn.index.count);
    assert.equal(bare.index.count, start);
    assert.equal(plain.userData.bagStart, undefined);
    assert.equal(withoutBag(plain), plain);
    assert.equal(looseBag(plain), null);
    assert.equal(bare.attributes.position, worn.attributes.position);
  }
  const worn = buildHumanGeometry(look), bag = looseBag(worn), b = box(bag);
  finite(bag);
  assert.equal(bag.index.count, worn.index.count - worn.userData.bagStart);
  assert.ok(b.min.y > .3 && b.max.y < 1.0, `${b.min.y} ${b.max.y}`);
  assert.ok(b.min.z < -.2 && b.max.z < .02, String(b.max.z));
  for (const i of bag.index.array) assert.ok(i < bag.attributes.position.count);
});

test('脸型由种子决定，彼此不同又不夸张', () => {
  assert.deepEqual(faceOf(.3), faceOf(.3));
  assert.notDeepEqual(faceOf(.3), faceOf(.31));
  for (let i = 0; i < 200; i++) {
    const f = faceOf(i / 200);
    for (const k of ['nose', 'wing', 'eye', 'brow', 'mouth', 'lip']) assert.ok(f[k] > .7 && f[k] < 1.3);
    assert.ok(Math.abs(f.jaw) < .06 && Math.abs(f.browY) < .002);
  }
  finite(buildHumanGeometry({ ...look, face: .77 }));
});

test('看书、玩手机、聊天和坐着时，不同身高的手都落在桌面或腿上', () => {
  const geo = buildHumanGeometry(look);
  for (const height of [.92, .98, 1.06]) for (const action of ['read', 'browse', 'chat', 'sit']) {
    const h = new Human(geo, height), p = new Vector3();
    h.seatY = .46 / height; h.action = action;
    for (let i = 0; i < 700; i++) {
      h.update(1 / 60, 0);
      if (i < 90) continue;
      for (const [bone, side] of [[B.handL, 1], [B.handR, -1]]) {
        h.bones[bone].getWorldPosition(p);
        assert.ok(p.x * side > 0, `${action} 两手交叉`);
        if (action === 'sit') assert.ok(p.y > .5 && p.y < .68 && p.z > .1 && p.z < .36, `${action} ${p.y} ${p.z}`);
        else assert.ok(p.y > .757 && p.z > .2 && p.z < .56, `${action} ${height} ${p.y} ${p.z}`);
      }
    }
  }
});

test('食堂师傅穿白帽、口罩和围裙，三级精度都能生成', () => {
  const cook = { ...DEFAULT_LOOK, bag: null, top: 'shirt', topCol2: 0x35505a, kitchen: true };
  for (const lod of [0, 1, 2]) {
    const g = buildHumanGeometry(cook, lod), plain = buildHumanGeometry({ ...cook, kitchen: false }, lod);
    finite(g);
    assert.ok(box(g).max.y > box(plain).max.y);
    assert.ok(g.index.count < 260000);
  }
});

test('椅子坐面高 0.46 米，不超出原有座位占地', () => {
  const { shell, frame } = bentChair(), wood = woodChair();
  for (const g of [shell, frame, wood]) {
    finite(g); const b = box(g);
    assert.ok(b.min.y > -.003 && b.max.y < .92);
    assert.ok(b.min.x > -.25 && b.max.x < .25 && b.min.z > -.3 && b.max.z < .25);
  }
  for (const g of [shell, wood]) {
    const p = g.attributes.position; let top = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < .08 && Math.abs(p.getZ(i)) < .06) top = Math.max(top, p.getY(i));
    assert.ok(Math.abs(top - .46) < .012, String(top));
  }
});

test('书本不穿出层板和隔板，数量有上限', () => {
  const m = new ColoredMesher(), n = books(m, 1, 2.9, .5, .27, 1, .2, .38, makeRng(4)), b = box(m.build());
  assert.ok(n > 25);
  assert.ok(b.min.x >= .999 && b.max.x <= 2.901 && b.min.y >= .499 && b.max.y <= .88);
  const s = stacks([{ x: 0, z: 0, L: 8 }], makeRng(2)), v = box(s.vol.build());
  assert.ok(s.count > 900 && s.count < 5000, String(s.count));
  assert.ok(v.max.y < 2.17 && Math.abs(v.min.z) < .33 && v.max.z < .33);
});

test('饭堂档口不侵占取餐队伍，餐桌与阅览桌高度不变', () => {
  const k = serveStalls([{ x: -9, z: -7, L: 5, accent: 0xb8402f }, { x: -3.4, z: -7, L: 5, accent: 0xb8402f }], 4.2, -8.75).geo;
  for (const g of Object.values(k)) { finite(g); assert.ok(box(g).max.z < -6.3); }
  const t = diningTables([[0, 0]], [0xdcb98a]), b = box(t.wood);
  assert.ok(Math.abs(b.max.y - .75) < 1e-6 && b.max.x <= .951 && b.max.z <= .401);
  const [w, s] = [new ColoredMesher(), new ColoredMesher()];
  readingTable(w, s, 0, 0);
  const d = box(w.build());
  assert.ok(Math.abs(d.max.y - .76) < 1e-6 && d.max.x <= 1.601 && d.max.z <= .651);
});

// 陈设的占地与一个矩形（中心、宽、深）是否重叠
const hits = (hall, x, z, sx, sz) => hall.solids.filter((s) => Math.abs(s.x - x) < (s.sx + sx) / 2 && Math.abs(s.z - z) < (s.sz + sz) / 2);
const LAYERS = ['paint', 'wood', 'steel', 'glass', 'food', 'cloth', 'glow', 'print'];
const checkHall = (hall, W, D, H) => {
  for (const k of LAYERS) {
    const m = hall[k]; if (!m.count) continue;
    const g = m.build(), b = box(g); finite(g); if (g.attributes.color) assert.equal(g.attributes.color.count, g.attributes.position.count, k);
    assert.ok(b.min.x >= -W / 2 - .06 && b.max.x <= W / 2 + .06 && b.min.z >= -D / 2 - .06 && b.max.z <= D / 2 + .06 && b.min.y >= -.02 && b.max.y <= H + .02, `${k} 超出房间`);
  }
};

test('饭堂柱子、水池、冰柜和回收台让开座位、过道、档口和大门', () => {
  const hall = canteenHall(26, 18, 4.2); checkHall(hall, 26, 18, 4.2);
  // 取餐队伍走的两条纵向过道、档口前的横向过道，以及门内落脚处
  for (const x of [1.95, 6.65]) assert.deepEqual(hits(hall, x, 1.4, 1.2, 12.4), []);
  assert.deepEqual(hits(hall, 0, -5.4, 22, 1.2), []);
  assert.deepEqual(hits(hall, 4, 8, 2.2, 1.9), []); assert.deepEqual(hits(hall, 5.68, 7.44, .7, .7), []);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) assert.deepEqual(hits(hall, -9.8 + i * 4.7, -2.8 + j * 2.9, 1.9, 1.9), [], `餐桌 ${i},${j}`);
  assert.equal(hall.solids.filter((s) => s.y1 > 4.2).length, CANTEEN_COLUMNS.length);
});

test('图书馆柱子、沙发、机器和书架让开座位、书架走道与大门，座位号一位一枚', () => {
  const seats = [];
  for (const x of [-8.6, -3.4]) for (const z of [-6.6, -2.6, 1.4]) for (const a of [-1, 0, 1]) for (const s of [-1, 1]) seats.push({ x: x + a, y: 0, z: z + s * .95, rot: s < 0 ? 0 : Math.PI, h: .46 });
  const hall = libraryHall(24, 20, 4.4, seats); checkHall(hall, 24, 20, 4.4);
  for (const s of seats) assert.deepEqual(hits(hall, s.x, s.z, .5, .6), []);
  assert.deepEqual(hits(hall, -2, 8.6, 1.1, 2.6), []); assert.deepEqual(hits(hall, 6.8, 6.2, 5, .8), []);
  assert.equal(hall.solids.filter((s) => s.y1 > 4.4).length, LIBRARY_COLUMNS.length);
  assert.equal(Object.keys(LIBRARY_CELLS).filter((k) => /^seat\d+$/.test(k)).length, seats.length);
});

test('每个菜盆都有对应的价签，图集里的格子互不重叠', () => {
  PANS.forEach((n, i) => { for (let t = 0; t < n; t++) assert.ok(CANTEEN_CELLS['tag' + dishAt(i, t)]); });
  for (const cells of [CANTEEN_CELLS, LIBRARY_CELLS]) {
    const all = Object.entries(cells);
    all.forEach(([n, [x, y, w, h]], i) => { assert.ok(x >= 0 && y >= 0 && x + w <= HALL_ART && y + h <= HALL_ART, n); for (const [m, [a, b, c, d]] of all.slice(i + 1)) assert.ok(x + w <= a || a + c <= x || y + h <= b || b + d <= y, `${n} 与 ${m} 重叠`); });
  }
  const s = serveStalls([0, 1, 2, 3].map((i) => ({ x: -9 + i * 5.6, z: -7, L: 5, accent: 0xb8402f })), 4.2, -8.75);
  for (const [k, g] of Object.entries(s.geo)) { finite(g); assert.equal(g.attributes.color.count, g.attributes.position.count, k); }
  for (const p of s.steam) for (const v of [p.x, p.y, p.z, p.w]) assert.ok(Number.isFinite(v));
});

test('每位就座同学面前都有对应的东西，离场时全部收走', () => {
  const worn = buildHumanGeometry(look), seated = { g: withoutBag(worn), lod: withoutBag(worn), bag: looseBag(worn) };
  for (const kind of ['canteen', 'library', 'class']) {
    const seats = Array.from({ length: 12 }, (_, i) => ({ x: i * 1.2, y: 0, z: 0, rot: i % 2 ? Math.PI : 0, h: .46 }));
    const room = { kind, seats, me: seats[11], reserved: new Map([[10, 0]]), scene: new Group() }, r = makeRng(8);
    const guests = seats.slice(0, 6).map((seat) => { const h = new Human(seated.g, 1); h.action = pastime(kind, r); return { h, seat, look: seated }; });
    const clear = layTables(room, guests, r), group = room.scene.children[0], q = new Matrix4(), p = new Vector3();
    const near = new Set();
    for (const im of group.children.filter((o) => o.frustumCulled)) for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, q); p.setFromMatrixPosition(q);
      for (const [k, s] of seats.entries()) if (Math.hypot(p.x - s.x, p.z - s.z) < .8 && p.y > .7) { near.add(k); break; }
      if (p.y > .7) assert.ok(p.y < .77);
      // 留给玩家和住户的位子保持空着
      for (const k of [10, 11]) assert.ok(Math.hypot(p.x - seats[k].x, p.z - (seats[k].rot ? -.52 : .52)) > .4);
    }
    for (let k = 0; k < 6; k++) assert.ok(near.has(k), `${kind} ${k}`);
    for (const { h } of guests) { h.update(1 / 60, 0); assert.equal(typeof h.dress, 'function'); }
    clear();
    assert.equal(room.scene.children.length, 0);
    for (const { h } of guests) assert.equal(h.dress, undefined);
  }
});

test('课桌高 0.755 米、方凳高 0.46 米，不挤占邻座', () => {
  for (let c = 0; c < 9; c++) {
    const k = new Kit(new Collider()), w = new ColoredMesher(); deskAndStool(k, w, 0, 0, .58, c);
    const frame = k.m.build(), wood = w.build(), p = wood.attributes.position; finite(frame); finite(wood);
    assert.equal(k.m.extra.color.data.length, k.m.pos.length);
    const a = box(frame), b = box(wood);
    assert.ok(Math.abs(b.max.y - .755) < 1e-6 && a.max.y <= .7551 && a.min.y > -1e-6);
    for (const q of [a, b]) assert.ok(q.min.x > -.29 && q.max.x < .29 && q.max.z < .22 && q.min.z > -.67);
    let stool = 0; for (let i = 0; i < p.count; i++) if (p.getZ(i) < -.3) stool = Math.max(stool, p.getY(i));
    assert.ok(Math.abs(stool - .46) < 1e-6);
  }
});

test('窗帘、玻璃、门扇、吸音板和清洁角贴着墙，不伸进走道', () => {
  const k = new Kit(new Collider()), cloth = new ColoredMesher(), glass = new Mesher(), slats = new ColoredMesher();
  drapes(cloth, k, 0, 12.5, 3, .72, 3.46, 0x8ea6b4); sashes(k, glass, 0, 12.5, 3, .9, 3.42, 0x23272b);
  for (const g of [cloth.build(), glass.build(), k.m.build()]) { finite(g); const b = box(g); assert.ok(b.min.x > -.226 && b.max.x < .08 && Math.abs(b.min.z) < 6.3 && b.max.z < 6.3, JSON.stringify(b)); }
  const d = new Kit(new Collider()); doorTrim(d, 0, 0, 0, -1, 0xd6d3bf, 0x565b5e); acoustic(d, slats, 0, 4, 1, 3.7, 1.8);
  for (const g of [d.m.build(), slats.build()]) { finite(g); const b = box(g); assert.ok(b.min.x > -.09 && b.min.y > -1e-6); }
  const c = new Kit(new Collider()); cleaning(c, -.2, 0); const b = box(c.m.build());
  assert.ok(b.min.x > -.45 && b.max.x < 0 && b.min.y > -.001 && b.max.y < 1.4);
  assert.equal(c.m.extra.color.data.length, c.m.pos.length);
});

test('宿舍零碎物品让开过道、键盘和双手，蚊帐收在床架以内', () => {
  const fresh = () => new DormParts(new Kit(new Collider()), new Mesher(), makeRng(3));
  const each = (p, f) => { for (const m of [p.k.m, p.steel, p.wood, p.cloth, p.net]) { const a = m.pos; finite(m.build()); for (let i = 0; i < a.length; i += 3) f(a[i], a[i + 1], a[i + 2]); } };
  for (const east of [true, false]) [[-1, 1], [-1, -1], [1, 1], [1, -1]].forEach(([s, e], i) => {
    const p = fresh(); belongings(p, s, e, i, east);
    assert.ok(p.k.m.count + p.cloth.count + p.steel.count < 9000);
    assert.equal(p.k.m.extra.color.data.length, p.k.m.pos.length);
    each(p, (x, y, z) => {
      const X = x * s, Z = z * e, at = `${i}: ${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      assert.ok(X > .78 && X < 1.862 && y > -.004 && y < 2.8 && Z > .1 && Z < 2.36, at);
      if (y > .765 && y < 1.1) assert.ok(X > 1.5 || Math.abs(Z - 1.364) > .24, '挡住双手 ' + at);
    });
    const q = fresh(); net(q, s, e);
    each(q, (x, y, z) => assert.ok(x * s > .86 && x * s < 1.85 && y > 1.8 && y < 2.8 && z * e > .05 && z * e < 2.1));
  });
  const p = fresh(); shared(p, 3.1);
  each(p, (x, y, z) => { assert.ok(y > -.002 && y < 3.101 && Math.abs(x) < 1.87); if (y < 2.05) assert.ok(z < -3.6 && (x < -1 || x > .1 || z > -4.2) || Math.abs(x) > 1.8, `${x},${y},${z}`); });
});

test('饭堂柱子立在吊顶的黑色凹槽里，图书馆灯带避开柱子', () => {
  const { px, ox, sx, pz, oz, sz } = CEILING, off = (v, p, o) => { const k = (((v - o) % p) + p) % p; return Math.min(k, p - k); };
  for (const [x, z] of CANTEEN_COLUMNS) assert.ok(off(x, px, ox) > sx + .37 || off(z, pz, oz) > sz + .37, `${x},${z}`);
  assert.ok(px - sx * 2 > 1 && pz - sz * 2 > 1);
  for (const x of BAND.lamps) { assert.ok(x > BAND.x0 && x < BAND.x1); for (const [c] of LIBRARY_COLUMNS) assert.ok(Math.abs(x - c) > .53 + .035, String(x)); }
});

test('连体餐桌的钢管落地且不伸到邻座之外', () => {
  const t = diningTables([[0, 0]], [0xe6c088]), b = box(t.steel); finite(t.steel); finite(t.wood);
  assert.ok(b.min.y >= 0 && b.min.y < .02 && b.max.x < .7 && b.max.z < .6);
});

// 把 OpenStreetMap 原始数据编译成游戏用的校园地图。
//   node tools/build-map.mjs   (输入 data/osm-raw.json，输出 public/campus.json)
//
// 坐标系：x = 东，z = 南（即 -北），单位米。输出里的长度一律是厘米整数，体积小且没有浮点噪声。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ClipperLib from 'clipper-lib';
import { runnerImport } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { module: { lower, upper, grade, value, onBridge } } = await runnerImport(path.join(ROOT, 'src/world/crossing.ts'));
const { module: { track } } = await runnerImport(path.join(ROOT, 'src/world/track.ts'));
const { module: { gateStair, librarySquare, avenueX, palmStops, palmOffset } } = await runnerImport(path.join(ROOT, 'src/world/landmarks.ts'));
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/osm-raw.json'), 'utf8'));

const LON0 = 113.3885, LAT0 = 23.04;
const KX = 102450, KZ = 110750;
const B = { x0: -1120, z0: -880, x1: 900, z1: 640 };
const FLOOR = 4.2; // 教学/工学建筑的层高，也是二层平台的高度

const { Clipper, ClipperOffset, ClipType, PolyType, PolyFillType, JoinType, EndType, PolyTree, Paths } = ClipperLib;
const S = 1000;

// ---------------------------------------------------------------- 几何工具
const proj = (p) => [(p.lon - LON0) * KX, -(p.lat - LAT0) * KZ];
const toC = (ring) => ring.map(([x, z]) => ({ X: Math.round(x * S), Y: Math.round(z * S) }));
const fromC = (p) => p.map((q) => [q.X / S, q.Y / S]);
const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; };
const bbox = (r) => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
const inBounds = (b, m = 0) => b[2] > B.x0 - m && b[0] < B.x1 + m && b[3] > B.z0 - m && b[1] < B.z1 + m;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function bool(type, subj, clip) {
  const c = new Clipper();
  c.StrictlySimple = true;
  c.AddPaths(subj, PolyType.ptSubject, true);
  if (clip && clip.length) c.AddPaths(clip, PolyType.ptClip, true);
  const tree = new PolyTree();
  c.Execute(type, tree, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return ClipperLib.JS.PolyTreeToExPolygons(tree);
}
const exToPaths = (ex) => ex.flatMap((e) => [e.outer, ...e.holes]);
const union = (paths) => (paths.length ? bool(ClipType.ctUnion, paths) : []);
const difference = (a, b) => bool(ClipType.ctDifference, a, b);
const intersection = (a, b) => bool(ClipType.ctIntersection, a, b);
function offset(paths, d, join = JoinType.jtMiter) {
  const co = new ClipperOffset(2, 0.05 * S);
  co.AddPaths(paths, join, EndType.etClosedPolygon);
  const out = new Paths();
  co.Execute(out, d * S);
  return out;
}
function buffer(line, w, round = false) {
  const co = new ClipperOffset(2, 0.08 * S);
  co.AddPath(toC(line), round ? JoinType.jtRound : JoinType.jtMiter, round ? EndType.etOpenRound : EndType.etOpenButt);
  const out = new Paths();
  co.Execute(out, (w / 2) * S);
  return out;
}
const orient = (path, ccw) => (Clipper.Orientation(path) === ccw ? path : [...path].reverse());
// 外环逆时针、内环顺时针，nonzero 填充才能正确挖洞
const polyPaths = (outers, inners) => [...outers.map((r) => orient(toC(r), true)), ...inners.map((r) => orient(toC(r), false))];
const exToRings = (ex) => ex.map((e) => [fromC(e.outer), ...e.holes.map(fromC)]);
const exArea = (e) => Math.abs(area(fromC(e.outer))) - e.holes.reduce((s, h) => s + Math.abs(area(fromC(h))), 0);

const segD = (x, z, [a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)) : 0; return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
function pip(x, z, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const inPoly = (x, z, rings) => pip(x, z, rings[0]) && !rings.slice(1).some((h) => pip(x, z, h));

const boundsPath = [toC([[B.x0 - 160, B.z0 - 160], [B.x1 + 160, B.z0 - 160], [B.x1 + 160, B.z1 + 160], [B.x0 - 160, B.z1 + 160]])];
boundsPath[0] = orient(boundsPath[0], true);

/** OSM multipolygon 的成员是散落的线段，按端点拼成闭合环 */
function assemble(members) {
  const segs = members.filter((m) => m.geometry).map((m) => m.geometry.filter(Boolean).map(proj)).filter((s) => s.length > 1);
  const rings = [];
  const eq = (a, b) => dist(a, b) < 0.02;
  while (segs.length) {
    let cur = segs.shift();
    for (let guard = 0; guard < 2000 && !eq(cur[0], cur[cur.length - 1]); guard++) {
      const end = cur[cur.length - 1];
      const i = segs.findIndex((s) => eq(s[0], end) || eq(s[s.length - 1], end));
      if (i < 0) break;
      const s = segs.splice(i, 1)[0];
      cur = cur.concat(eq(s[0], end) ? s.slice(1) : s.reverse().slice(1));
    }
    if (eq(cur[0], cur[cur.length - 1])) rings.push(cur.slice(0, -1));
  }
  return rings;
}
function polygonOf(e) {
  if (e.type === 'way') {
    const r = e.geometry.filter(Boolean).map(proj);
    if (r.length < 4 || dist(r[0], r[r.length - 1]) > 0.02) return null;
    return { outers: [r.slice(0, -1)], inners: [] };
  }
  if (e.type === 'relation') {
    const outers = assemble(e.members.filter((m) => m.role !== 'inner'));
    const inners = assemble(e.members.filter((m) => m.role === 'inner'));
    return outers.length ? { outers, inners } : null;
  }
  return null;
}

const rng = (() => { let s = 20040905; return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

// ---------------------------------------------------------------- 1. 分类
const areas = [], buildings = [], canopies = [], lines = [], points = [];
const LEVELS = (t) => String(t.level ?? '').split(/[;,]/).map(Number).filter((n) => !Number.isNaN(n) && t.level !== undefined && t.level !== '');

for (const e of raw.elements) {
  const t = e.tags ?? {};
  if (e.type === 'node') {
    const [x, z] = proj(e);
    if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) continue;
    if (t.natural === 'tree') points.push({ k: 'tree', x, z });
    else if (t.highway === 'bus_stop') points.push({ k: 'bus', x, z, n: t.name });
    else if (t.railway === 'subway_entrance') points.push({ k: 'metro', x, z, n: t.ref });
    else if (t.name && (t.shop || ['cafe', 'fast_food', 'restaurant', 'post_office'].includes(t.amenity))) points.push({ k: 'shop', x, z, n: t.name });
    continue;
  }
  if (t.building) {
    const p = polygonOf(e);
    if (!p || !inBounds(bbox(p.outers[0]), 100)) continue;
    (t.building === 'roof' ? canopies : buildings).push({ id: e.type[0] + e.id, t, paths: polyPaths(p.outers, p.inners) });
    continue;
  }
  const isArea = t.area === 'yes' && t.highway;
  let k = null;
  if (t.natural === 'water') k = 'water';
  else if (t.landuse === 'forest' || t.natural === 'wood' || t.natural === 'forest') k = 'forest';
  else if (t.landuse === 'grass' || t.leisure === 'park' || t.leisure === 'garden') k = 'grass';
  else if (t.leisure === 'pitch') k = 'pitch';
  else if (t.leisure === 'track') k = 'track';
  else if (t.leisure === 'swimming_pool') k = 'pool';
  else if (t.amenity === 'parking') k = 'parking';
  else if (isArea && t.layer !== '2') k = 'plaza';
  if (k) {
    const p = polygonOf(e);
    if (p && inBounds(bbox(p.outers.flat()), 150)) {
      const ex = intersection(polyPaths(p.outers, p.inners), boundsPath);
      if (ex.length) areas.push({ k, ex, n: t.name, sport: t.sport, id: e.type[0] + e.id });
    }
    continue;
  }
  if (e.type !== 'way') continue;
  const pts = e.geometry.filter(Boolean).map(proj);
  if (pts.length < 2 || !inBounds(bbox(pts), 120)) continue;
  if (t.waterway === 'drain' && !t.tunnel) {
    const ex = intersection(buffer(pts, 5, true), boundsPath);
    if (ex.length) areas.push({ k: 'water', ex, id: 'w' + e.id });
  } else if (t.highway) lines.push({ id: e.id, t, pts });
}
const named = (n) => buildings.find((b) => b.t.name === n);

// ---------------------------------------------------------------- 2. 道路 / 高架平台 / 台阶
const roads = [], decks = [], stairs = [];
const WIDTH = { secondary: 9, secondary_link: 6, tertiary: 8, tertiary_link: 6, residential: 5.5, unclassified: 6, service: 5, pedestrian: 5, cycleway: 2.6, footway: 2.4, path: 1.5, steps: 3.2 };
const libCenter = [128, -17], apron = 4.5;
const relocatedFeet = new Map();
const libraryDeck = offset(exToPaths(union(buildings.find(b => b.t.name?.includes('图书馆')).paths)), apron);
// 地图给的是楼梯中心线，若直接沿斜线外移，宽梯口会一边悬空一边嵌进平台。
// 找到平台最近的边，按边的法线接入，栏杆开口、碰撞和行人图都复用修整后的中心线。
function libraryStair(top, foot) {
  const length = dist(top, foot), dx = (foot[0] - top[0]) / length, dz = (foot[1] - top[1]) / length;
  const goal = [top[0] + apron * dx, top[1] + apron * dz];
  let nearest = Infinity, entry, axis;
  for (const path of libraryDeck) {
    const ring = fromC(path);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], span = dist(a, b);
      if (span < .01) continue;
      const x = (b[0] - a[0]) / span, z = (b[1] - a[1]) / span;
      const t = Math.max(0, Math.min(span, x * (goal[0] - a[0]) + z * (goal[1] - a[1])));
      const p = [a[0] + x * t, a[1] + z * t], d = dist(p, goal);
      if (d >= nearest) continue;
      const side = dx * z - dz * x > 0 ? 1 : -1;
      nearest = d; entry = p; axis = [side * z, -side * x];
    }
  }
  // 顶级略伸入平台，填平厘米取整及墙面折角产生的缝；最短梯段保留 30 厘米进深。
  const point = t => [entry[0] + t * axis[0], entry[1] + t * axis[1]];
  return [point(-.06), point(Math.max(length, FLOOR / .165 * .30) - .06)];
}
const pendingSteps = [];
for (const l of lines) {
  const { t, pts } = l, hw = t.highway;
  const lv = LEVELS(t), layer = Number(t.layer ?? 0);
  if (t.tunnel || lv.some((n) => n < 1) || t.indoor === 'yes') continue;
  // 中心田径场的两座对向外梯只上到看台前廊。OSM 的层号把夹层也算了一层。
  if (hw === 'steps') {
    const stand = l.id === 1364221045 || l.id === 1364221047;
    pendingSteps.push({ l,lv:stand ? [1,2] : lv,layer });
    continue;
  }
  let level = lv.length ? Math.max(...lv) : layer >= 3 ? 3 : layer >= 2 ? 2 : 1;
  if (lv.length > 1 && layer < 2) level = Math.max(...lv);
  if (level >= 2) {
    if (level > 3) continue;
    // 穿看台到场边的通道不能整段架到跑道上方。二层只保留看台内段，外廊单独拼接。
    if (l.id>=1364497660 && l.id<=1364497664) pts.splice(2);
    if (l.id===1364221044 || l.id===1364221046) level = 2;
    if ([1364497680,1364497681,1364504545,1364504546,1364504547,1364504548].includes(l.id)) {
      // 高层走廊止于看台背面，穿出后会盖住座席。
      for (const p of pts) if (p[0]>-334) p[0] = -334;
    }
    decks.push({ id: l.id, y: (level - 1) * FLOOR, w: hw === 'pedestrian' || hw === 'service' ? 5 : 3.4, pts });
    continue;
  }
  const lanes = Number(t.lanes ?? 0);
  let w = hw === 'primary' ? (lanes || 2) * 3.6 + 0.8 : WIDTH[hw];
  if (!w) continue;
  if (t.service === 'parking_aisle') w = 5.5;
  if (hw === 'footway' && t.footway === 'crossing') w = 4;
  roads.push({ k: hw, w, pts, cross: t.footway === 'crossing' || undefined, n: t.name, one: t.oneway === 'yes', side: t.footway === 'sidewalk', id: l.id });
}
const nk = (p) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`;
// 该处六条 layer=1 的桥面道路共用桥台，连在桥头的同类道路为引道。
const spans = new Set(lines.filter(l => l.t.bridge === 'yes' && l.t.layer === '1' &&
  l.pts.every(([x,z]) => onBridge(x, z, 1))).map(l => l.id));
const endsOf = r => [r.pts[0], r.pts.at(-1)].map(p => r.k + nk(p));
const joints = new Set(roads.filter(r => spans.has(r.id)).flatMap(endsOf));
for (const r of roads) r.bridge = endsOf(r).some(k => joints.has(k));
const deckNodeY = new Map(), roadNodes = new Set();
for (const d of decks) for (const p of d.pts) { const s = deckNodeY.get(nk(p)) ?? new Set(); s.add(d.y); deckNodeY.set(nk(p), s); }
for (const r of roads) for (const p of r.pts) roadNodes.add(nk(p));
let guessed = 0;
for (const { l, lv, layer } of pendingSteps) {
  const { t, pts } = l;
  const a = pts[0], b = pts[pts.length - 1];
  const nearLib = Math.max(Math.abs(a[0] - libCenter[0]), Math.abs(a[1] - libCenter[1])) < 68 && Math.max(Math.abs(b[0] - libCenter[0]), Math.abs(b[1] - libCenter[1])) < 68 && Math.abs(a[1]) < 40 + 5;
  let lo, hi;
  if (nearLib && !lv.length) { lo = 1; hi = 2; }
  else if (lv.length > 1) { lo = Math.min(...lv); hi = Math.max(...lv); }
  else {
    const ya = deckNodeY.get(nk(a)), yb = deckNodeY.get(nk(b));
    const la = ya ? Math.max(...ya) / FLOOR + 1 : 1, lb = yb ? Math.max(...yb) / FLOOR + 1 : 1;
    if (la === lb) {
      if (la > 1) decks.push({ id: l.id, y: (la - 1) * FLOOR, w: 3.4, pts });
      else roads.push({ k: 'steps', w: 3.2, pts, id: l.id });
      continue;
    }
    lo = Math.min(la, lb); hi = Math.max(la, lb); guessed++;
  }
  if (lo < 1 || hi > 3) continue;
  // 方向：优先看端点接在哪一层平台上，其次看 incline 标签
  const has = (p, y) => deckNodeY.get(nk(p))?.has(y) ?? false;
  const yLo = (lo - 1) * FLOOR, yHi = (hi - 1) * FLOOR;
  let up;
  if (has(b, yHi) && !has(a, yHi)) up = true;
  else if (has(a, yHi) && !has(b, yHi)) up = false;
  else up = t.incline ? t.incline !== 'down' : true;
  if (nearLib && !lv.length) up = dist(b, libCenter) < dist(a, libCenter);
  if (nearLib && !lv.length) {
    const foot = up ? a : b;
    const flight = libraryStair(up ? b : a, foot);
    relocatedFeet.set(nk(foot), flight[1]);
    pts.splice(0, pts.length, ...(up ? flight.reverse() : flight));
  }
  // 工大广场的三组台阶和图书馆东侧的三组入口在实景中都是宽梯，中间一组更宽。
  const lib = nearLib && !lv.length, [x,z] = pts[0];
  let w = lib ? 7 : 3;
  if (lib && x > 170) w = Math.abs(z + 20) < 5 ? 14.4 : 11.2;
  if (gateStair(x,z)) w = Math.abs(x - 324) < 5 ? 15.2 : 13.8;
  if (l.id===1364221045 || l.id===1364221047) w = 2.2;
  stairs.push({ id: l.id, w, y0: up ? yLo : yHi, y1: up ? yHi : yLo, pts, lib });
}
// 人行道也接到新梯脚。保留旧端点再补短连线会把行人引进实心楼梯内部。
for (const r of roads) r.pts = r.pts.map(p => relocatedFeet.get(nk(p)) ?? p);

// ---------------------------------------------------------------- 3. 建筑楼层切片
const kindOf = (b) => {
  const n = b.t.name ?? '', t = b.t;
  if (n.includes('图书馆')) return 'library';
  if (/工学|实验|理学馆|立德科技楼|综合楼|行政楼|创新科技楼|求是|求实|大讲堂/.test(n) && b.t.building === 'university') return 'eng';
  if (/教学|大教室/.test(n)) return 'teach';
  if (/体育馆|文化活动中心/.test(n)) return 'gym';
  if (/饭堂|食堂|服务中心/.test(n)) return 'canteen';
  if (/公寓|校医院/.test(n)) return 'apart';
  if (t.building === 'dormitory') return 'dorm';
  if (t.building === 'train_station') return 'station';
  if (t.building === 'grandstand') return 'stand';
  if (['apartments', 'residential', 'commercial', 'kindergarten'].includes(t.building)) return 'city';
  return 'misc';
};
const campusNames = /^(教学|.号大教室|工学|实验|理学馆|立德|综合楼|行政楼|创新科技|求是|求实|大讲堂|结构实验楼|第.饭堂|广工西|东区|西[一二三四五六七八九十]|教师公寓[ABC]|广东工业大学|文化活动中心)/;
const deckCut = (y) => decks.filter((d) => Math.abs(d.y - y) < 0.1).flatMap((d) => buffer(d.pts, d.w + 0.2, true));
const stairCut = (y0, y1) => stairs.filter((s) => Math.min(s.y0, s.y1) < y1 - 0.1 && Math.max(s.y0, s.y1) > y0 - 0.1).flatMap((s) => buffer(s.pts, s.w + 0.4, true));
const groundCut = roads.filter((r) => r.k !== 'primary').flatMap((r) => {
  const b = bbox(r.pts); if (!inBounds(b)) return [];
  return buffer(r.pts, Math.max(3.2, Math.min(r.w, 6)) + 0.4, true);
});
const cuts = [
  exToPaths(union([...groundCut, ...stairCut(0, FLOOR)])),
  exToPaths(union([...deckCut(FLOOR), ...stairCut(FLOOR, FLOOR * 2)])),
  exToPaths(union([...deckCut(FLOOR * 2), ...stairCut(FLOOR * 2, FLOOR * 3)])),
];
const clean = (paths) => {
  // 先收缩再膨胀，去掉过窄的残片墙
  const o = offset(offset(paths, -0.45), 0.45);
  return union(o).filter((e) => exArea(e) > 6);
};
const outB = [];
for (const b of buildings) {
  const kind = kindOf(b), n = b.t.name;
  const campus = campusNames.test(n ?? '') && !/^广州/.test(n ?? '') && !(n === '行政楼' && b.t.building !== 'university'); // 隔壁学校也有一栋行政楼
  const a = Math.abs(union(b.paths).reduce((s, e) => s + exArea(e), 0));
  if (a < 6) continue;
  let lv = Number(b.t['building:levels']) || 0;
  if (!lv) lv = kind === 'city' ? 18 : kind === 'station' ? 1 : a < 200 ? 2 + Math.floor(rng() * 3) : a < 700 ? 4 : 5;
  const tall = kind === 'eng' || kind === 'teach' || kind === 'library' || kind === 'gym';
  const fh = tall ? FLOOR : kind === 'canteen' ? 4.8 : kind === 'station' ? 5 : 3.3;
  if (/大教室/.test(n ?? '')) lv = Math.max(lv, 2);
  let h = Number(b.t.height) || lv * fh;
  if (kind === 'gym') h = Math.max(h, 14);
  const full = union(b.paths);
  const slabs = [];
  if (kind === 'library') { /* 图书馆由专门的模块搭建 */ const fp = exToPaths(full); h = 29.4;
    slabs.push({ y0: 0, y1: FLOOR, ex: union(offset(fp, -6)) }, { y0: FLOOR, y1: FLOOR * 2, ex: union(offset(fp, -9)) }, { y0: FLOOR * 2, y1: h, ex: full }); }
  else if (campus && (tall || kind === 'dorm') && lv >= 2) {
    const fp = exToPaths(full);
    const n3 = tall && lv >= 3 ? 3 : tall ? 2 : 1;
    let y = 0;
    for (let i = 0; i < n3; i++) {
      const step = tall ? FLOOR : fh;
      const relevant = intersection(cuts[i], fp);
      const ex = relevant.reduce((s, e) => s + exArea(e), 0) > 3 ? clean(exToPaths(difference(fp, cuts[i]))) : full;
      slabs.push({ y0: y, y1: Math.min(y + step, h), ex });
      y += step;
    }
    if (y < h - 0.1) slabs.push({ y0: y, y1: h, ex: full });
    // 相邻且完全相同的楼层合并
    for (let i = slabs.length - 1; i > 0; i--) if (slabs[i].ex === slabs[i - 1].ex) { slabs[i - 1].y1 = slabs[i].y1; slabs.splice(i, 1); }
  } else slabs.push({ y0: 0, y1: h, ex: full });
  if (campus && (n==='行政楼' || n==='教学六号楼')) {
    // 临湖两面与教六路口的窗墙退进，楼板留在原外沿。首层通廊可穿行，保留原出入口所在墙段。
    const admin = n==='行政楼';
    for (const slab of slabs) {
      const gap = slab.y0 < 8.4 ? admin ? 6.2 : 4.9 : 2.55;
      const [x,z,end,edge] = admin ? [188.5,328.3,254,381] : [43.2,-290.9,98,-227];
      const cut = [[x-1,z-1],[end,z-1],[end,z+gap],[x+gap,z+gap],[x+gap,edge],[x-1,edge]];
      slab.ex = difference(exToPaths(slab.ex),[orient(toC(cut),true)]);
    }
  }
  const fpAll = exToPaths(full);
  const roof = campus && (kind === 'eng' || kind === 'teach') && h > 8 ? union(offset(fpAll, 2.6)) : null;
  const ledge = campus && (kind === 'eng' || kind === 'teach' || kind === 'dorm') ? union(offset(fpAll, kind === 'dorm' ? 1.1 : 0.9)) : null;
  outB.push({ id: b.id, n, s: b.t.short_name, kind, campus, lv, fh, h, slabs, full, roof, ledge, t: b.t });
}

// ---------------------------------------------------------------- 4. 高架平台合并、栏杆
const deckPolys = [], columns = [];
const isTerrace = (c, y) => !c.t.name && ((y === FLOOR && c.t.layer === '2') || (y === FLOOR * 2 && c.t.layer === '3'));
for (const y of [FLOOR, FLOOR * 2]) {
  const paths = decks.filter((d) => d.y === y).flatMap((d) => buffer(d.pts, d.w, true));
  // OSM 里 building=roof + layer 2/3 的多边形就是二、三层露台（含正门后的云形开口），台阶上来的地方要开洞
  const well = stairs.filter((s) => Math.abs(Math.max(s.y0, s.y1) - y) < 0.1).flatMap((s) => {
    const q = s.y1 > s.y0 ? [...s.pts] : [...s.pts].reverse();
    const a = q[q.length - 2], b = q[q.length - 1], L = dist(a, b), k = Math.max(0.05, (L - 0.6) / L);
    q[q.length - 1] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    return buffer(q, s.w);
  });
  // 广场前沿为实体花坡，平台只延伸到台阶上口。同步截短柱网、栏杆和可走面。
  if (y === FLOOR) well.push(orient(toC([[282.3,405],[381.15,405],[381.4,435],[282.3,435]]), true));
  const terr = canopies.filter((c) => isTerrace(c, y)).flatMap((c) => c.paths);
  if (terr.length) {
    const te = difference(exToPaths(union(terr)), well);
    paths.push(...exToPaths(te));
    for (const rings of exToRings(te)) {
      const bb = bbox(rings[0]);
      for (let x = Math.ceil(bb[0] / 8.4) * 8.4; x < bb[2]; x += 8.4) for (let z = Math.ceil(bb[1] / 8.4) * 8.4; z < bb[3]; z += 8.4) if (inPoly(x, z, rings)) columns.push([x, z, y]);
    }
  }
  if (y === FLOOR) {
    paths.push(...libraryDeck);
    paths.push(orient(toC([[-323,-326.94],[-320.98,-326.94],[-321.74,-174.7],[-323.8,-174.7]]),true));
  }
  for (const d of decks.filter((q) => q.y === y)) {
    let acc = 2;
    for (let i = 1; i < d.pts.length; i++) {
      const a = d.pts[i - 1], b = d.pts[i], L = dist(a, b); if (L < 0.1) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      for (; acc < L; acc += 8.4) for (const s of [-1, 1]) columns.push([a[0] + ux * acc - uz * (d.w / 2 - 0.35) * s, a[1] + uz * acc + ux * (d.w / 2 - 0.35) * s, y]);
      acc -= L;
    }
  }
  // 梯顶圆头平台不能盖在最后几级踏步上，留十厘米搭接即可。
  const openings = y===FLOOR ? stairs.filter(s => gateStair(...s.pts[0]) ||
    s.id===1364221045 || s.id===1364221047).flatMap(s => {
    const [top,foot] = s.y0>s.y1 ? s.pts : [...s.pts].reverse(), t = .1/dist(top,foot);
    return buffer([[top[0]+t*(foot[0]-top[0]),top[1]+t*(foot[1]-top[1])],foot],s.w+.04);
  }) : [];
  const ex = (openings.length ? difference(exToPaths(union(paths)),openings) : union(paths)).filter(e => exArea(e)>6);
  const block = [
    ...stairs.flatMap((s) => {
      const hit = Math.abs(s.y0 - y) < 0.1 ? s.pts[0] : Math.abs(s.y1 - y) < 0.1 ? s.pts[s.pts.length - 1] : null;
      if (!hit) return [];
      const q = hit === s.pts[0] ? s.pts[1] : s.pts[s.pts.length - 2];
      const L = dist(hit, q) || 1, ux = (q[0] - hit[0]) / L, uz = (q[1] - hit[1]) / L;
      return buffer([[hit[0] - ux * 5, hit[1] - uz * 5], [hit[0] + ux * 5, hit[1] + uz * 5]], s.w + 0.1);
    }),
    ...outB.filter((b) => b.campus && b.kind !== 'library').flatMap((b) => offset(exToPaths(b.full), 0.3)),
  ];
  const blockEx = union(block), blockRings = exToRings(blockEx);
  const rails = [];
  for (const e of ex) for (const ring of [e.outer, ...e.holes].map(fromC)) {
    // 沿轮廓按 0.8 米取样，落在楼内或台阶口的部分不设栏杆
    let run = [];
    const flush = () => { if (run.length > 1) rails.push(simplify(run)); run = []; };
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], L = dist(a, c), m = Math.max(1, Math.ceil(L / 0.8));
      for (let k = 0; k <= m; k++) {
        const p = [a[0] + ((c[0] - a[0]) * k) / m, a[1] + ((c[1] - a[1]) * k) / m];
        if (blockRings.some((r) => inPoly(p[0], p[1], r))) flush(); else run.push(p);
      }
    }
    flush();
  }
  deckPolys.push({ y, ex, rails });
}
function simplify(run) {
  const out = [run[0]];
  for (let i = 1; i < run.length - 1; i++) {
    const a = out[out.length - 1], b = run[i], c = run[i + 1];
    const cr = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    if (cr > 0.02 * Math.max(0.5, dist(a, c)) && dist(a, b) > 0.05) out.push(b);
  }
  out.push(run[run.length - 1]);
  return out;
}

// ---------------------------------------------------------------- 4b. 水面下沉：地面 = 边界 − (水 − 过水道路)
const waterAll = exToPaths(union(areas.filter((a) => a.k === 'water').flatMap((a) => exToPaths(a.ex))));
const buildingFoot = outB.flatMap((b) => exToPaths(b.full));
const crossing = roads.filter((r) => inBounds(bbox(r.pts), 160)).flatMap((r) => buffer(r.pts, r.w + (r.k === 'primary' ? 5 : r.k === 'secondary' ? 3 : 1), true));
const holes = difference(waterAll, exToPaths(union([...crossing, ...offset(buildingFoot, 1.2)]))).filter((e) => exArea(e) > 12);
const holePaths = exToPaths(holes);
const ground = difference(boundsPath, holePaths);
const deepWater = exToRings(union(offset(waterAll, -0.4)));
const banks = []; // rail = 这一段不是天然岸线，而是过水道路的边，要加栏杆
for (const rings of exToRings(holes)) for (const ring of rings) {
  let run = [], rail = null;
  const flush = () => { if (run.length > 1) banks.push({ p: simplify(run), rail }); run = run.slice(-1); };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], c = ring[(i + 1) % ring.length], m = Math.max(1, Math.ceil(dist(a, c) / 2));
    for (let k = 0; k < m; k++) {
      const p = [a[0] + ((c[0] - a[0]) * k) / m, a[1] + ((c[1] - a[1]) * k) / m], q = [a[0] + ((c[0] - a[0]) * (k + 1)) / m, a[1] + ((c[1] - a[1]) * (k + 1)) / m];
      const inside = deepWater.some((r) => inPoly((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, r));
      if (!run.length) run.push(p);
      if (rail !== null && inside !== rail) flush();
      rail = inside; run.push(q);
    }
  }
  flush();
}
for (const a of areas) if (a.k === 'forest' || a.k === 'grass' || a.k === 'plaza' || a.k === 'parking') a.ex = difference(exToPaths(a.ex), holePaths);

// ---------------------------------------------------------------- 5. 栅格掩码（1 米）
const GW = B.x1 - B.x0, GH = B.z1 - B.z0;
const mask = new Uint8Array(GW * GH); // 位：1 建筑 2 道路 4 水 8 场地/广场 16 高架 32 林地 64 草地
function raster(rings, bit) {
  const bb = bbox(rings.flat());
  for (let gz = Math.max(0, Math.floor(bb[1] - B.z0)); gz < Math.min(GH, Math.ceil(bb[3] - B.z0)); gz++) {
    const z = B.z0 + gz + 0.5, xs = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, zi] = r[i], [xj, zj] = r[j];
      if (zi > z !== zj > z) xs.push(((xj - xi) * (z - zi)) / (zj - zi) + xi);
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      for (let gx = Math.max(0, Math.round(xs[i] - B.x0)); gx < Math.min(GW, Math.round(xs[i + 1] - B.x0)); gx++) mask[gz * GW + gx] |= bit;
  }
}
const rasterEx = (ex, bit) => exToRings(ex).forEach((r) => raster(r, bit));
for (const b of outB) rasterEx(union(offset(exToPaths(b.full), 0.5)), 1);
for (const c of canopies) if (c.t.layer !== undefined || c.t.name || c.t['building:levels']) rasterEx(union(c.paths), 16);
for (const r of roads) if (inBounds(bbox(r.pts))) rasterEx(union(buffer(r.pts, r.w + (r.k === 'primary' || r.k === 'secondary' ? 1.5 : 0.8), true)), 2);
for (const a of areas) rasterEx(a.ex, a.k === 'water' || a.k === 'pool' ? 4 : a.k === 'forest' ? 32 : a.k === 'grass' ? 64 : 8);
for (const d of deckPolys) rasterEx(d.ex, 16);
for (const s of stairs) rasterEx(union(buffer(s.pts, s.w + 1, true)), 16);
const at = (x, z) => { const gx = Math.floor(x - B.x0), gz = Math.floor(z - B.z0); return gx < 0 || gz < 0 || gx >= GW || gz >= GH ? 128 : mask[gz * GW + gx]; };
const clear = (x, z, r, bits) => { for (let dx = -r; dx <= r; dx += Math.max(1, r / 2)) for (let dz = -r; dz <= r; dz += Math.max(1, r / 2)) if (at(x + dx, z + dz) & bits) return false; return true; };

const colOut = [], colGrid = new Set();
for (const [x, z, y] of columns) {
  const key = `${Math.round(x / 3)},${Math.round(z / 3)},${y}`;
  if (colGrid.has(key) || x < B.x0 || at(x, z) & (1 | 2 | 4)) continue;
  if (stairs.some((s) => s.pts.some((p, i) => i && segD(x, z, [s.pts[i - 1], p]) < s.w / 2 + 0.6))) continue;
  colGrid.add(key); colOut.push([Math.round(x * 100), Math.round(z * 100), Math.round(y * 100)]);
}

// ---------------------------------------------------------------- 6. 黄岗山丘（OSM 标了山顶，没有等高线，这里按离道路/建筑的距离推一个平滑山体）
const hill = (() => {
  const cell = 4, cx = -262, cz = 303, R = 150;
  const x0 = cx - R - 20, z0 = cz - R - 20, nx = Math.round((2 * R + 40) / cell) + 1, nz = nx;
  const d = new Float32Array(nx * nz).fill(1e9);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1 || !clear(x, z, 3, 1 | 2 | 4 | 8 | 128)) d[j * nx + i] = 0;
  }
  for (let pass = 0; pass < 2; pass++) for (let q = 0; q < nx * nz; q++) {
    const id = pass ? nx * nz - 1 - q : q, i = id % nx, j = (id / nx) | 0, s = pass ? 1 : -1;
    for (const [di, dj, c] of [[s, 0, 1], [0, s, 1], [s, s, 1.414], [-s, s, 1.414]]) {
      const a = i + di, b = j + dj;
      if (a >= 0 && b >= 0 && a < nx && b < nz) d[id] = Math.min(d[id], d[b * nx + a] + c * cell);
    }
  }
  const h = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    const g = Math.max(0, 1 - Math.hypot(x - cx, z - cz) / R), t = Math.min(1, d[j * nx + i] / 55);
    const v = 19 * Math.min(1, g * 1.5) * t * t * (3 - 2 * t);
    h.push(Math.round(v * 100));
  }
  return { x0, z0, nx, nz, cell, h };
})();
const hillAt = (x, z) => {
  const u = (x - hill.x0) / hill.cell, v = (z - hill.z0) / hill.cell, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= hill.nx - 1 || j >= hill.nz - 1) return 0;
  const f = u - i, g = v - j, H = (a, b) => hill.h[b * hill.nx + a] / 100;
  return (H(i, j) * (1 - f) + H(i + 1, j) * f) * (1 - g) + (H(i, j + 1) * (1 - f) + H(i + 1, j + 1) * f) * g;
};

// ---------------------------------------------------------------- 7. 树：0 阔叶 1 榕树 2 棕榈 3 紫荆
const trees = [], treeGrid = new Map();
function tree(x, z, k, s, gap = 4) {
  if (x < B.x0 + 2 || x > B.x1 - 2 || z < B.z0 + 2 || z > B.z1 - 2) return false;
  const cx = Math.floor(x / 6), cz = Math.floor(z / 6), r = Math.ceil(gap / 6);
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const p of treeGrid.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < gap) return false;
  const key = `${cx},${cz}`;
  if (!treeGrid.has(key)) treeGrid.set(key, []);
  treeGrid.get(key).push([x, z]);
  trees.push([Math.round(x * 100), Math.round(z * 100), k, Math.round(s * 100)]);
  return true;
}
const HARD = 1 | 2 | 4 | 8 | 16;
for (const p of points) if (p.k === 'tree' && clear(p.x, p.z, 1, 1 | 2 | 4 | 16)) tree(p.x, p.z, 0, 0.9 + rng() * 0.3, 3);
// 行道树：主干道种阔叶/榕树，校园中轴广场两侧种棕榈，教学区支路种紫荆
for (const r of roads) {
  if (!['primary', 'secondary', 'tertiary', 'service', 'unclassified', 'residential'].includes(r.k)) continue;
  const big = r.k === 'primary' || r.k === 'secondary';
  const gap = big ? 9 : 10;
  let acc = rng() * gap;
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], L = dist(a, b); if (L < 0.1) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    for (; acc < L; acc += gap) for (const s of [-1, 1]) {
      const off = r.w / 2 + 1.7 + rng() * 0.6, x = a[0] + ux * acc - uz * off * s, z = a[1] + uz * acc + ux * off * s;
      if (!clear(x, z, 1, HARD)) continue;
      const teach = x > 40 && x < 640 && z < -90 && z > -330;
      const east = x > -200 && x < 260 && z < -430;
      tree(x, z, big ? (rng() < 0.3 ? 1 : 0) : teach ? (rng() < 0.55 ? 3 : 0) : east ? (rng() < 0.2 ? 3 : 0) : rng() < 0.15 ? 3 : rng() < 0.25 ? 1 : 0, big ? 1 + rng() * 0.3 : 0.75 + rng() * 0.35, 6.5);
    }
    acc -= L;
  }
}
const scatter = (a, density, kinds, smin, smax, gap) => {
  for (const rings of exToRings(a.ex)) {
    const bb = bbox(rings[0]), A = Math.abs(area(rings[0]));
    const n = Math.min(900, (A * density) | 0);
    for (let i = 0; i < n * 1.6; i++) {
      const x = bb[0] + rng() * (bb[2] - bb[0]), z = bb[1] + rng() * (bb[3] - bb[1]);
      if (rng() > Math.min(1, (A / ((bb[2] - bb[0]) * (bb[3] - bb[1]))) * 1.6) && false) continue;
      if (inPoly(x, z, rings) && clear(x, z, 1.5, HARD)) tree(x, z, kinds[(rng() * kinds.length) | 0], smin + rng() * (smax - smin), gap);
    }
  }
};
for (const a of areas) {
  if (a.k === 'forest') scatter(a, 1 / 42, [0, 0, 0, 1, 0, 3], 0.8, 1.35, 5);
  else if (a.k === 'grass') scatter(a, 1 / 170, [0, 1, 3, 0, 2], 0.7, 1.2, 8);
}
for (let i = 0; i < 2600; i++) { const x = -262 + (rng() * 2 - 1) * 160, z = 303 + (rng() * 2 - 1) * 160; if (hillAt(x, z) > 0.8 && clear(x, z, 1, HARD)) tree(x, z, rng() < 0.2 ? 1 : 0, 0.85 + rng() * 0.6, 5.5); }
// 湖边：离水 2~7 米的空地
for (let i = 0; i < 9000; i++) {
  const x = -140 + rng() * 440, z = -60 + rng() * 640;
  if (!clear(x, z, 2, HARD) || clear(x, z, 7, 4)) continue;
  tree(x, z, rng() < 0.42 ? 3 : rng() < 0.3 ? 2 : 0, 0.75 + rng() * 0.4, 7.5);
}
// 其余空地稀疏点缀
for (let i = 0; i < 26000; i++) { const x = B.x0 + rng() * GW, z = B.z0 + rng() * GH; if (clear(x, z, 3, HARD | 32)) tree(x, z, rng() < 0.12 ? 1 : rng() < 0.15 ? 3 : 0, 0.7 + rng() * 0.5, 11); }

// ---------------------------------------------------------------- 8. 行人图
const gnodes = [], gindex = new Map(), gedges = [];
const gid = (p, y) => { const k = nk(p) + ',' + Math.round(y * 10); if (!gindex.has(k)) { gindex.set(k, gnodes.length); gnodes.push([p[0], p[1], y]); } return gindex.get(k); };
const link = (pts, ys, w) => { for (let i = 1; i < pts.length; i++) { const a = gid(pts[i - 1], ys[i - 1]), b = gid(pts[i], ys[i]); if (a !== b) gedges.push([a, b, w]); } };
for (const r of roads) if (!['primary', 'secondary', 'secondary_link', 'tertiary_link'].includes(r.k)) {
  const profile = r.bridge ? upper : lower, [x0,z0,x1,z1] = profile.bounds, pts = [r.pts[0]];
  // 在变坡处补节点，避免行人按原来长达 85 米的单条边插值而浮空。
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i-1], b = r.pts[i];
    if (Math.max(a[0],b[0]) > x0 && Math.min(a[0],b[0]) < x1 && Math.max(a[1],b[1]) > z0 && Math.min(a[1],b[1]) < z1) {
      const at = t => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
      const planes = [...profile.planes, [0,0,0]], cuts = new Set();
      for (const [j,p] of planes.entries()) for (const q of planes.slice(j+1)) {
        const f = value(p,...a)-value(q,...a), g = value(p,...b)-value(q,...b);
        if (f*g < 0) cuts.add(f/(f-g));
      }
      for (const t of [...cuts].sort((a,b) => a-b)) {
        const p = at(t), dt = Math.min(t, 1-t, .1 / dist(a,b));
        if (dist(p,pts.at(-1)) < .06 || dist(p,b) < .06) continue;
        if (Math.abs(grade(profile,...at(t-dt)) + grade(profile,...at(t+dt)) - 2*grade(profile,...p)) > .0001) pts.push(p);
      }
    }
    pts.push(b);
  }
  link(pts, pts.map(p => grade(profile, ...p)), ['footway', 'pedestrian', 'steps', 'path'].includes(r.k) ? 0 : 1);
}
for (const d of decks) link(d.pts, d.pts.map(() => d.y), 0);
const stairYs = (s) => { const cum = [0]; for (let i = 1; i < s.pts.length; i++) cum.push(cum[i - 1] + dist(s.pts[i], s.pts[i - 1])); const L = cum[cum.length - 1]; return cum.map((c) => s.y0 + ((s.y1 - s.y0) * c) / L); };
for (const s of stairs) link(s.pts, stairYs(s), 0);
{ // 图书馆二层平台的环形步道，把七组台阶和两个入口接起来
  const lib = outB.find((b) => b.kind === 'library'), loop = fromC(offset(exToPaths(lib.full), 2)[0]), ringPts = [];
  for (let i = 0; i < loop.length; i++) { const a = loop[i], c = loop[(i + 1) % loop.length], m = Math.max(1, Math.round(dist(a, c) / 7)); for (let k = 0; k < m; k++) ringPts.push([a[0] + ((c[0] - a[0]) * k) / m, a[1] + ((c[1] - a[1]) * k) / m]); }
  link([...ringPts, ringPts[0]], [...ringPts, 0].map(() => FLOOR), 0);
  for (const s of stairs) if (s.lib) {
    const top = s.y1 > s.y0 ? s.pts[s.pts.length - 1] : s.pts[0];
    link([top, [...ringPts].sort((p, q) => dist(p, top) - dist(q, top))[0]], [FLOOR, FLOOR], 0);
  }
}
// 只留最大连通块
const par = gnodes.map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
for (const [a, b] of gedges) par[find(a)] = find(b);
const cnt = new Map(); gnodes.forEach((_, i) => cnt.set(find(i), (cnt.get(find(i)) ?? 0) + 1));
const main = [...cnt].sort((a, b) => b[1] - a[1])[0][0];
const remap = new Map(); const gn = [];
gnodes.forEach((p, i) => { if (find(i) === main) { remap.set(i, gn.length); gn.push([Math.round(p[0] * 100), Math.round(p[1] * 100), Math.round(p[2] * 100)]); } });
const seenE = new Set(), ge = [];
for (const [a, b, w] of gedges) { if (!remap.has(a)) continue; const i = remap.get(a), j = remap.get(b), k = i < j ? `${i},${j}` : `${j},${i}`; if (!seenE.has(k)) { seenE.add(k); ge.push([i, j, w]); } }

// ---------------------------------------------------------------- 9. 入口
const walkSegs = roads.filter((r) => ['footway', 'pedestrian', 'service', 'tertiary', 'path', 'unclassified'].includes(r.k) && inBounds(bbox(r.pts))).flatMap((r) => r.pts.slice(1).map((p, i) => [r.pts[i], p]));

function doorOf(b) {
  if (b.kind === 'library') { // 图书馆主入口在二层平台上，东西各一个
    const bb = bbox(fromC(b.slabs[1].ex[0].outer)), cz = (bb[1] + bb[3]) / 2;
    return [{ x: bb[2] - 0.5, z: cz - 3, nx: 1, nz: 0, y: FLOOR }, { x: bb[0] + 0.5, z: cz - 3, nx: -1, nz: 0, y: FLOOR }];
  }
  const rings = exToRings(b.slabs[0].ex).sort((p, q) => Math.abs(area(q[0])) - Math.abs(area(p[0])));
  const fullRings = exToRings(b.full);
  let best = null;
  const bb = bbox(fullRings[0][0]);
  const near = walkSegs.filter((s) => { const q = bbox(s); return q[2] > bb[0] - 40 && q[0] < bb[2] + 40 && q[3] > bb[1] - 40 && q[1] < bb[3] + 40; });
  const c = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  for (const r of fullRings) {
    const ring = r[0], sgn = Math.sign(area(ring)) || 1;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], q = ring[(i + 1) % ring.length], L = dist(a, q); if (L < 5) continue;
      const ux = (q[0] - a[0]) / L, uz = (q[1] - a[1]) / L;
      let nx = uz, nz = -ux;
      const mx = (a[0] + q[0]) / 2, mz = (a[1] + q[1]) / 2;
      if (inPoly(mx + nx * 0.2, mz + nz * 0.2, r)) { nx = -nx; nz = -nz; }
      for (let t = 2.5; t <= L - 2.5; t += 1) {
        const x = a[0] + ux * t, z = a[1] + uz * t;
        if (!rings.some((k) => inPoly(x - nx * 0.6, z - nz * 0.6, k)) || !rings.some((k) => inPoly(x - nx * 0.6 + ux * 1.8, z - nz * 0.6 + uz * 1.8, k)) || !rings.some((k) => inPoly(x - nx * 0.6 - ux * 1.8, z - nz * 0.6 - uz * 1.8, k))) continue;
        if (at(x + nx * 3, z + nz * 3) & (1 | 4) || at(x + nx * 1.6, z + nz * 1.6) & 4) continue;
        let d = 1e9; for (const s of near) d = Math.min(d, segD(x + nx * 2, z + nz * 2, s));
        const score = d + Math.abs(t - L / 2) * 0.08 + Math.hypot(x - c[0], z - c[1]) * 0.05 + (at(x + nx * 2, z + nz * 2) & 16 ? 3 : 0);
        if (!best || score < best.score) best = { score, x, z, nx, nz };
      }
    }
  }
  return best && [{ ...best, y: 0 }];
}
const R = (v) => Math.round(v * 100);
const ringsOut = (ex) => exToRings(ex).map((rs) => rs.map((r) => r.flatMap((p) => [R(p[0]), R(p[1])])));

const bOut = outB.filter((b) => inBounds(bbox(fromC(b.full[0].outer)), 60)).map((b) => {
  const o = { k: b.kind, h: R(b.h), fh: R(b.fh), lv: b.lv, sl: b.slabs.map((s) => ({ y: [R(s.y0), R(s.y1)], p: ringsOut(s.ex) })) };
  if (b.roof) o.rf = ringsOut(b.roof); if (b.ledge) o.lg = ringsOut(b.ledge);
  if (b.n) o.n = b.n; if (b.s) o.s = b.s; if (b.campus) o.c = 1;
  if (b.campus) { const d = doorOf(b); if (d) o.d = d.map((q) => [R(q.x), R(q.z), Math.round(q.nx * 1000), Math.round(q.nz * 1000), R(q.y)]); else console.warn('没有找到入口', b.n); }
  return o;
});

// ---------------------------------------------------------------- 10. 机动车线路：沿单行主干道首尾相接
const prim = roads.filter((r) => r.k === 'primary' && r.one);
const starts = new Map(prim.map((r) => [nk(r.pts[0]), r]));
const ends = new Set(prim.map((r) => nk(r.pts[r.pts.length - 1])));
const lanes = [];
for (const r of prim) {
  if (ends.has(nk(r.pts[0]))) continue;
  const seen = new Set(); let cur = r, pts = [];
  while (cur && !seen.has(cur)) { seen.add(cur); pts = pts.concat(pts.length ? cur.pts.slice(1) : cur.pts); cur = starts.get(nk(cur.pts[cur.pts.length - 1])); }
  let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i], pts[i - 1]);
  if (L > 350) lanes.push(pts.flatMap((p) => [R(p[0]), R(p[1])]));
}

// 跑道：分道线和校园跑用的中线
const tracks = areas.filter((a) => a.k === 'track').map((a) => {
  const rings = exToRings(a.ex).sort((p, q) => Math.abs(area(q[0])) - Math.abs(area(p[0])))[0];
  if (!rings || rings.length < 2) return null;
  if (a.n?.includes('中心体育场')) {
    // 航拍中两端为圆弧。OSM 用足球场角点折出内环，直接偏移会切角，且首尾之间漏算十余米。
    // 保持原中轴和方位。游戏计距按两圈 800 m 配平弦长，不把推算尺寸当成实测值。
    const { cx,cz,radius,stride,steps,runR,half,lanes } = track;
    const loop = r => {
      const points = [];
      for (const side of [-1,1]) for (let i=0;i<=steps/2;i++) {
        const t = Math.PI*2*i/steps;
        points.push([cx+side*r*Math.cos(t),cz+side*(half+r*Math.sin(t))]);
      }
      const start = steps/4;
      return [...points.slice(start),...points.slice(0,start)];
    };
    const mid = loop(runR);
    mid.push(mid[0]);
    const out = orient(toC(loop(radius+lanes*stride+.4)),true);
    const runway = orient(toC([[cx-45,cz-67],[cx-35,cz-67],[cx-35,cz+67],[cx-45,cz+67]]),true);
    a.ex = union([out,runway]);
    // 草皮限在内道内缘，弯道与球门之间保留红色铺装。
    const turf = areas.find(q => q.sport==='soccer' && exToRings(q.ex).some(p=>inPoly(cx,cz,p)));
    if (turf) turf.ex = intersection(exToPaths(turf.ex),[orient(toC(loop(radius-.09)),true)]);
    const asCM = pts => pts.flatMap(([x,z])=>[R(x),R(z)]);
    return { n:a.n,mid:asCM(mid),ln:Array.from({length:lanes+1},(_,i)=>asCM(loop(radius+i*stride))) };
  }
  const inner = [orient(toC(rings[1]), true)];
  const outer = [orient(toC(rings[0]), true)];
  const ln = [];
  for (let i = 0; i <= 6; i++) for (const r of exToRings(intersection(offset(inner, 0.15 + i * 1.22, JoinType.jtRound), outer))) ln.push(r[0]);
  const mid = fromC(offset(inner, 2, JoinType.jtRound)[0]);
  return { n: a.n ?? '', mid: mid.flatMap((p) => [R(p[0]), R(p[1])]), ln: ln.map((r) => r.flatMap((p) => [R(p[0]), R(p[1])])) };
}).filter(Boolean);

const campusRel = raw.elements.find((e) => e.id === 13970407);
const campusRings = assemble(campusRel.members).filter((r) => Math.abs(area(r)) > 500);
// 东区出口正对宿舍的步梯贴着草坡，沿用已有地面路网，单独生成真实踏步。
const bankSteps = roads.filter(r => r.k === 'steps')
  .map(r => ({ ...r, y0: grade(lower, ...r.pts[0]), y1: grade(lower, ...r.pts.at(-1)) }))
  .filter(s => Math.abs(s.y1 - s.y0) > .9 * Math.abs(lower.rise));
// 影协 2026 年图集可见的硬质铺地与成列树池。最后调整，保持其余片区散植的随机序列。
const { west, east, north, south } = librarySquare;
const forecourts = [
  [[west,north],[east,north],[east,south],[west,south]],
  [[283,431],[365,422],[381,418],[381,468],[354,479],[318,481],[283,481]],
  [[-2,-334],[34,-334],[34,-307],[35,-295],[48,-295],[48,-225],[35,-225],[36,-115],[-2,-115]],
  [[186,326],[256,326],[256,334],[196,334],[196,381],[186,381]],
];
for (const ring of forecourts) areas.push({ k: 'plaza', ex: union([orient(toC(ring), true)]) });
// 中心场看台前一直到跑道外缘的绿色缓冲带。保留跑道、内场和校道自己的铺装。
const apronRing = [[-323,-344],[-217,-344],[-216,-164],[-323,-164]];
areas.push({ k: 'apron', ex: union([orient(toC(apronRing),true)]) });
const clearPlazas = trees.filter(([u,v]) => {
  const x = u / 100, z = v / 100;
  return !(x > 282 && x < 378 && z > 401 && z < 471 ||
    x > west - 1 && x < east && z > north && z < south ||
    x > -2 && x < 36 && z > -337 && z < -114 ||
    x > -323 && x < -216 && z > -344 && z < -164);
});
for (const side of [-1,1]) for (const [i,z] of palmStops.entries()) {
  clearPlazas.push([R(avenueX(z) + side * palmOffset), R(z), 2, 89 + (i*13 + side*7 + 17) % 19]);
  if (i % 2 === 0) clearPlazas.push([R(avenueX(z) + side * 14.9), R(z), 0, 85 + (i*7 % 17)]);
}
for (const z of [-51,-44,-35,-27,-13,-5,4,12]) clearPlazas.push([R(268.9),R(z),0,78]);
// 图书馆前广场两边是连续的林缘，避开地图中的校道、水岸、外梯及已有树干。
for (const side of [-1,1]) for (let row=0;row<2;row++) for (let i=0;i<13;i++) {
  const x = 179+i*6.78+row*3.5, z = (side<0 ? north : south)+side*(1.84+row*5.8+Math.cos(i*2.12)*.85);
  if (!clear(x,z,1.3,1|2|4|16) || clearPlazas.some(([u,v]) => (u/100-x)**2+(v/100-z)**2 < 14)) continue;
  clearPlazas.push([R(x),R(z),i%3===2 ? 0 : 1,94+(i*73+row*7)%27]);
}
const out = {
  attribution: '© OpenStreetMap contributors, ODbL 1.0',
  bounds: [B.x0, B.z0, B.x1, B.z1], floor: FLOOR,
  campus: campusRings.map((r) => r.flatMap((p) => [R(p[0]), R(p[1])])),
  ground: ringsOut(ground), water: ringsOut(holes), columns: colOut,
  banks: banks.map((b) => ({ p: b.p.flatMap((p) => [R(p[0]), R(p[1])]), ...(b.rail && { r: 1 }) })),
  areas: areas.filter((a) => a.k !== 'water' && a.ex.length).map((a) => ({ k: a.k, p: ringsOut(a.ex), ...(a.n && { n: a.n }), ...(a.sport && { sp: a.sport }) })),
  roads: roads.filter((r) => inBounds(bbox(r.pts), 100)).map((r) => ({ k: r.k, w: R(r.w), p: r.pts.flatMap((p) => [R(p[0]), R(p[1])]), ...(r.bridge && { bridge: 1 }), ...(r.cross && { x: 1 }), ...(r.side && { sw: 1 }), ...(r.n && { n: r.n }) })),
  decks: deckPolys.map((d) => ({ y: R(d.y), p: ringsOut(d.ex), rails: d.rails.map((r) => r.flatMap((p) => [R(p[0]), R(p[1])])) })),
  stairs: [...stairs, ...bankSteps].map((s) => ({ w: R(s.w), p: s.pts.flatMap((p) => [R(p[0]), R(p[1])]), y: stairYs(s).map(R), ...(s.lib && { lib: 1 }) })),
  canopies: canopies.filter((c) => !isTerrace(c, FLOOR) && !isTerrace(c, FLOOR * 2)).filter((c) => inBounds(bbox(c.paths.flatMap(fromC)))).filter((c) => c.t.layer !== undefined || c.t.name || c.t['building:levels']).map((c) => ({ p: ringsOut(union(c.paths)), lv: Number(c.t['building:levels']) || 1, ly: Number(c.t.layer) || 0, ...(c.t.name && { n: c.t.name }) })),
  buildings: bOut, trees: clearPlazas, hill, lanes, tracks, graph: { n: gn, e: ge },
  points: points.filter((p) => p.k !== 'tree').map((p) => ({ k: p.k, x: R(p.x), z: R(p.z), n: p.n })),
};
fs.writeFileSync(path.join(ROOT, 'public/campus.json'), JSON.stringify(out));
const kb = (fs.statSync(path.join(ROOT, 'public/campus.json')).size / 1024).toFixed(0);
console.log(`campus.json ${kb} KB`);
console.log({ areas: out.areas.length, roads: out.roads.length, buildings: bOut.length, campusBuildings: bOut.filter((b) => b.c).length, doors: bOut.filter((b) => b.d).length, decks: out.decks.map((d) => [d.p.length, d.rails.length]), stairs: out.stairs.length, guessed, canopies: out.canopies.length, columns: colOut.length, holes: holes.length, banks: banks.length, bankRails: banks.filter((b) => b.rail).length, trees: clearPlazas.length, treeKinds: [0, 1, 2, 3].map((k) => clearPlazas.filter((t) => t[2] === k).length), graph: [gn.length, ge.length], comps: [...cnt.values()].sort((a, b) => b - a).slice(0, 5), lanes: lanes.map((l) => l.length / 2), hillMax: Math.max(...hill.h) / 100, slabs: bOut.filter((b) => b.sl.length > 1).length });

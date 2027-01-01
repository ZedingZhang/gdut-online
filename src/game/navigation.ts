import { doorPoint, pointInPoly, Surf, type Building, type Campus } from '../world/campus';
import { DECK, grade, onBridge, underBridge, upper } from '../world/crossing';

type Position = { x: number; y: number; z: number };
type Point = [number, number, number];
export interface Destination { name: string; p: Point }
export type PlaceIcon = 'home' | 'library' | 'food' | 'shop' | 'parcel' | 'hospital' | 'school' | 'track' | 'ball' | 'gate' | 'office';
export interface MapPlace extends Destination { icon?: PlaceIcon; building?: Building }

const order = ['图书馆', '教学', '号大教室', '工学', '实验', '饭堂', '食堂', '服务中心', '东区', '西'];
function rank(name: string) {
  const i = order.findIndex(o => name.includes(o));
  return i < 0 ? 6.5 : i;
}
function num(name: string) {
  const m = /[一二三四五六七八九十]+/.exec(name)?.[0] ?? '', digit = (c: string) => '一二三四五六七八九'.indexOf(c) + 1;
  const i = m.indexOf('十');
  return i < 0 ? digit(m) : (i ? digit(m[0]) : 1) * 10 + digit(m.slice(i + 1));
}

function iconFor(b: Building, dorm: string): PlaceIcon | undefined {
  if (b.name === dorm) return 'home';
  if (b.kind === 'library') return 'library';
  if (b.name === '校医院') return 'hospital';
  if (b.name === '行政楼') return 'office';
  if (b.name.includes('服务中心')) return 'shop';
  if (b.kind === 'canteen') return 'food';
  if (b.name.startsWith('教学')) return 'school';
  if (b.name === '体育馆') return 'track';
}

/** 图标和列表共用同一组目的地，宿舍和常去的饭堂取自当前存档。 */
export function mapPlaces(campus: Campus, dorm: string, courier: Point, track: Pick<Position, 'x' | 'z'>, field: Pick<Position, 'x' | 'z'>) {
  const places: MapPlace[] = [
    { name: '工大广场（正门）', p: [357, 0, 455], icon: 'gate' },
    { name: '中心体育场跑道', p: [track.x, 0, track.z], icon: 'track' },
    { name: 'A 区篮球场', p: [-92, 0, 6], icon: 'ball' },
    { name: '菜鸟驿站', p: courier, icon: 'parcel' },
    { name: '漠阳园', p: [-15, 0, -613] },
    { name: '黄岗山顶', p: [-300, campus.hillAt(-300, 273), 273] },
    { name: '军训场', p: [field.x, 0, field.z] },
  ];
  for (const b of campus.buildings) {
    if (!b.campus || !b.name || !b.doors.length) continue;
    const d = b.doors[0];
    places.push({ name: b.name, p: doorPoint(d), icon: iconFor(b, dorm), building: b });
  }
  const frequent = [dorm, '图书馆', dorm.startsWith('西') ? '广工西三食堂' : '第二饭堂', '菜鸟驿站', '校医院', '中心体育场跑道', 'A 区篮球场', '工大广场（正门）'];
  const priority = (p: MapPlace) => {
    const i = frequent.indexOf(p.name);
    return i >= 0 ? i : (p.icon ? 10 : 30) + rank(p.name);
  };
  return places.sort((a, b) => priority(a) - priority(b) || num(a.name) - num(b.name));
}

export function buildingAt(places: MapPlace[], x: number, z: number) {
  return places.find(place => {
    const b = place.building;
    if (!b) return false;
    const [x0, z0, x1, z1] = b.box;
    return x >= x0 && x <= x1 && z >= z0 && z <= z1 && b.slabs[0].polys.some(poly => pointInPoly(x, z, poly));
  });
}

interface Access { node: number; other?: number; turn?: Point; blocked?: boolean }

// 路段中点可能离旁边一条不相连的路口更近。仅在接近路面时吸附到线段内部，
// 同时记录两端节点，寻路后跳过已经走过的那一段。
function roadAccess(c: Campus, [x, y, z]: Point, limit: number): Access | undefined {
  const g = c.gn;
  let best: Access | undefined;
  for (let i = 0; i < c.adj.length; i++) {
    const adj = c.adj[i], ax = g[3 * i], ay = g[3 * i + 1], az = g[3 * i + 2];
    for (let k = 0; k < adj.length; k += 2) {
      const j = adj[k];
      if (j <= i) continue;
      const dx = g[3 * j] - ax, dz = g[3 * j + 2] - az;
      const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
      if (t <= 0 || t >= 1) continue;
      const u = ax + dx * t, h = ay + (g[3 * j + 1] - ay) * t, v = az + dz * t;
      const d2 = (u - x) ** 2 + (v - z) ** 2 + 25 * (h - y) ** 2;
      if (d2 >= limit || Math.abs(h - y) > .65 || c.collider.ray(x, y + .5, z, u, h + .5, v) < 1) continue;
      limit = d2;
      best = { node: t < .5 ? i : j, other: t < .5 ? j : i, turn: [u, h, v] };
    }
  }
  return best;
}

// A* 只覆盖路网本身。起点/落点接入路网时先检查墙体、湖岸和树木，
// 能绕过单个障碍就补一个转折，否则改接同层能看见的路口。
function access(c: Campus, [x, y, z]: Point): Access {
  const node = c.nearestNode(x, z, y);
  if (node < 0) return { node, blocked: true };
  const g = c.gn, a = g[node * 3], h = g[node * 3 + 1], b = g[node * 3 + 2];
  const distance2 = (x - a) ** 2 + (z - b) ** 2 + 25 * (y - h) ** 2;
  if (distance2 > .5 ** 2) {
    const road = roadAccess(c, [x, y, z], Math.min(6 ** 2, distance2));
    if (road) return road;
  }
  const ray = (u: number, v: number, w: number) => c.collider.ray(x, y + .5, z, u, v + .5, w);
  const t = ray(a, h, b);
  if (t === 1) return { node };
  const dx = a - x, dz = b - z, length = Math.hypot(dx, dz);
  if (length > .5 && Math.abs(h - y) < .6) {
    for (const offset of [1.5, -1.5, 3, -3, 6, -6]) {
      const u = x + dx * t - dz * offset / length, w = z + dz * t + dx * offset / length;
      const v = c.heightAt(u, w, y);
      if (Math.abs(v - y) < .6 && ray(u, v, w) === 1 && c.collider.ray(u, v + .5, w, a, h + .5, b) === 1)
        return { node, turn: [u, v, w] };
    }
  }
  const alt = c.nearestNode(x, z, y, Math.min(length + 55, 200),
    (u, v, w) => Math.abs(v - y) < 1 && ray(u, v, w) === 1);
  return alt >= 0 ? { node: alt } : { node, blocked: true };
}

const underpass = { name: '挑战路（桥下）', y: 0 };
const ringRoad = { name: '大学城中环西路（桥上）', y: DECK };
/** 同一地点的上下两层优先选择玩家所在层，从校园其他地方出发默认走桥下。 */
export function crossingAt(x: number, z: number, from?: Position) {
  if (!onBridge(x, z)) return;
  const upstairs = from && onBridge(from.x, from.z) && from.y >= grade(upper, from.x, from.z) - .5;
  return underBridge(x, z) && !upstairs ? underpass : ringRoad;
}

/** 保留可走的自选落点，水面、桥墩或被墙隔断的点吸附到附近路口。 */
export function pinAt(campus: Campus, x: number, z: number, from?: Position): Destination | null {
  const [x0, z0, x1, z1] = campus.bounds;
  if (x < x0 || x > x1 || z < z0 || z > z1) return null;
  const crossing = crossingAt(x, z, from);
  const y = campus.heightAt(x, z, crossing?.y ?? campus.floor);
  const surface = campus.surfaceAt(x, z, y);
  const link = surface === Surf.Water || surface === Surf.Building || campus.collider.temporary?.resolve({ x, z }, y, .3) || (crossing && campus.collider.resolve({ x, z }, y, .3))
    ? { node: campus.nearestNode(x, z, y), blocked: true }
    : access(campus, [x, y, z]);
  if (link.node < 0) return null;
  if (link.blocked) {
    const g = campus.gn, i = link.node * 3;
    return { name: '附近道路', p: [g[i], g[i + 1], g[i + 2]] };
  }
  return { name: crossing?.name ?? '自选目的地', p: [x, y, z] };
}

/** 大地图、HUD 和场景里的箭头使用同一条步行路线。 */
export function walkRoute(campus: Campus, from: Position, to: Point): Point[] {
  const path = roadRoute(campus,from,to);
  const area = campus.collider.temporary;
  if (area) for (let i=path.length-1; i>0; i--) {
    const via = area.detour(path[i-1],path[i]);
    if (via.length) path.splice(i,0,...via);
  }
  return path;
}

function roadRoute(campus: Campus, from: Position, to: Point): Point[] {
  const start: Point = [from.x, from.y, from.z];
  // 广场、操场等空旷区域的两点可能共用一个较远的路口，不要走过去再折返。
  if (Math.abs(to[1] - from.y) < .6 && Math.hypot(to[0] - from.x, to[2] - from.z) < 45 &&
      campus.collider.ray(from.x, from.y + .5, from.z, to[0], to[1] + .5, to[2]) === 1) return [start, to];
  const a = access(campus, start), b = access(campus, to);
  if (a.other !== undefined && b.other !== undefined &&
      ((a.node === b.node && a.other === b.other) || (a.node === b.other && a.other === b.node)))
    return [start, a.turn!, b.turn!, to];
  const path = campus.path(a.node, b.node);
  if (path.length) {
    const atNode = (p: Point | undefined, n: number | undefined) => p && n !== undefined &&
      p[0] === campus.gn[3 * n] && p[1] === campus.gn[3 * n + 1] && p[2] === campus.gn[3 * n + 2];
    if (atNode(path[1], a.other)) path.shift();
    if (atNode(path.at(-2), b.other)) path.pop();
    if (a.turn) path.unshift(a.turn);
    if (b.turn) path.push(b.turn);
    path.unshift(start);
    path.push(to);
  }
  return path;
}

export function routeMetres(from: Position, route: Point[]) {
  let { x, z } = from, length = 0;
  for (const p of route) {
    length += Math.hypot(p[0] - x, p[2] - z);
    x = p[0]; z = p[2];
  }
  return Math.round(length);
}

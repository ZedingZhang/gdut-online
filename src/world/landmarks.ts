// 大学城校区的实景校正。与 OSM 一样使用米制 x、z，+z 为南。参考机位见 docs/campus-references.md。
import type { Campus, Road, Stair } from './campus';

export const nameStone = { x: 340.2, z: 437.5, height: 6.1 };
export const portico = { x: 323.6, z: 377.5, bay: 8.4, height: 32.8 };
export const floodlights = [{x:-318,z:-339},{x:-318,z:-168},{x:-218,z:-309},{x:-218,z:-198}];
// 按两栋楼的西北转角定位两条柱列，和广场、教学楼连廊错开。
export const balconyColumns = [
  { x:188.5,z:328.3,xBays:8,zBays:6,pitchX:8.15,pitchZ:8.4,top:32.8 },
  { x:43.15,z:-290.9,xBays:7,zBays:8,pitchX:7.7,pitchZ:7.82,top:16 },
].flatMap(b => Array.from({length:b.xBays+b.zBays+1},(_,i) => ({
  x:b.x+Math.max(0,i-b.zBays)*b.pitchX,z:b.z+Math.max(0,b.zBays-i)*b.pitchZ,top:b.top,
})));
export const galleryColumns = [-4, -3, -2, 2, 3, 4].flatMap(i =>
  (Math.abs(i) === 3 ? [-4, -2, 0, 1, 3] : [0, 1, 3]).map(j => ({ x: portico.x + i * portico.bay, z: portico.z + j * portico.bay })));
export const flagRow = [-1, 1].flatMap(side => Array.from({ length: 7 }, (_, i) => ({
  x: 323.6 + side * 11.6, z: 401.8 - i * 3.2,
})));

export function gateStair(x: number, z: number) {
  return x > 282 && x < 366 && z > 403 && z < 434;
}

// 花坡的顶、底沿相邻梯段两侧取点，使挡墙、碰撞和栏杆在微斜的广场边界上相接。
export function gateBeds(stairs: Stair[]) {
  const flights = stairs.filter(s => gateStair(s.pts[0], s.pts[1])).sort((a,b) => a.pts[0] - b.pts[0]);
  return flights.map((s, i) => {
    const right = flights[i + 1];
    return {
      x0: s.pts[0] + s.w / 2, z0: s.pts[1], a: s.pts[2] + s.w / 2, b: s.pts[3],
      x1: right ? right.pts[0] - right.w / 2 : 381.1, z1: right ? right.pts[1] : 405,
      c: right ? right.pts[2] - right.w / 2 : 381.4, d: right ? right.pts[3] : 419.8,
    };
  });
}

export function gateFootprints(stairs: Stair[]) {
  const { x, z } = nameStone;
  const stone = Float32Array.of(x-1.63,z-.65, x-.55,z-1.02, x+1.35,z-.79, x+2.05,z,
    x+1.69,z+.81, x+.24,z+1.06, x-1.59,z+.78, x-1.93,z+.16);
  const beds = gateBeds(stairs).map(({ x0,z0,a,b,x1,z1,c,d }) => Float32Array.of(x0,z0,x1,z1,c,d,a,b));
  return { stone, beds };
}

export function addLandmarkColliders(c: Campus) {
  const col = c.collider, { stone,beds } = gateFootprints(c.stairs);
  // 下宽上窄。相机和人物使用同一圈斜角轮廓，地灯与卵石铺面可以踩过。
  col.addRing(stone, 0, nameStone.height);
  for (const ring of beds) col.addRing(ring,0,c.floor-.35);
  for (const p of galleryColumns) col.addCircle(p.x, p.z, .72, portico.height);
  for (const p of flagRow) col.addSeg(p.x-.1, p.z, p.x+.1, p.z, c.floor, c.floor+11.2);
  col.addSeg(portico.x-.36, 401.55, portico.x+.36, 401.55, c.floor, c.floor+19);
  for (const { x,z } of avenueSeats) col.addSeg(x,z-1,x,z+1,0,.46,true);
  for (const { x,z } of floodlights) col.addCircle(x,z,.61,32);
  for (const { x,z,top } of balconyColumns) col.addCircle(x,z,.42,top);
}

// 挑战路中心线略偏东；两排棕榈和铺装线跟随同一方向，过人行横道时让开。
export const avenueX = (z: number) => 16.06 + (z + 308) * .00485;
export const palmStops = [-301, -290, -279, -269, -254, -243, -232, -217, -206, -195, -184, -173, -162, -151, -140, -129];
export const palmOffset = 7.15;
export const avenueSeats = [-1,1].flatMap(side =>
  palmStops.filter((_,i) => i%2===1).map((z,i) => ({
    x: avenueX(z)+side*15.15, z, rot: -side*Math.PI/2, color: i%2 ? 0xf5bb36 : 0x28bdd1,
  })));
export const librarySquare = { west: 174, east: 272, north: -55.4, south: 15.2 };

// 只修正挑战路和教六路口。其它校区、公路桥上的同类道路仍用地图原宽。
export function teachingLane(r: Road) {
  if (r.bridge || r.kind !== 'cycleway') return false;
  for (let j=0; j<r.pts.length; j+=2) {
    if (r.pts[j] >= -17 && r.pts[j] <= 47 && r.pts[j+1] > -350 && r.pts[j+1] < -110) return true;
  }
  return false;
}
export function roadWidth(r: Road) {
  if (r.name === '挑战路') return 8.6;
  if (r.name === '环教北路' && (r.pts[0] > -30 && r.pts[0] < 40)) return 7.5;
  if (teachingLane(r) && r.pts.length > 10) return 3.38;
  return r.w;
}

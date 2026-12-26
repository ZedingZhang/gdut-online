import type { Collider } from './campus';

// 挑战路下穿大学城中环西路。上下两条纵断面共用路网坐标（米）。
// 原始数据只有桥梁边界和层级，标高按净空、东西引道长度及北侧梯段估算。
export const WEST = -26, EAST = 60, DECK = 4.15, SOFFIT = DECK - 1.4;
export const PIER_X = [-19, 3, 29.6, 52];
export const PIER_Z = [-405, -391.5, -378, -364.5];
export const PIER_RADIUS = .8;
export const LIGHT_ROWS = [-7, 7.6, 16.4, 24.5, 40];
export const LIGHT_Z = Array.from({length: 6}, (_,i) => -409.4 + i*7.72);
// 设在步道外侧及机非分隔带内，通往宿舍的两条坡道各留出足够的转弯空间。
export const approachLamps = [
  [10.7,-331], [21.6,-347], [11,-418], [21.6,-418],
  [-30,-434.9], [-9,-434.6], [40,-434.1], [58,-437.5],
];

// 坡面用一组平面的最小值表示。道路、标线、碰撞和导航节点均在同一条折线上变坡。
export type Plane = [number, number, number];
export interface Profile {
  bounds: [number, number, number, number];
  planes: Plane[];
  rise: number;
}
export const lower: Profile = {
  bounds: [-36, -440.23, 65, -308], rise: -2.65,
  planes: [[0, 0, 1], [1 / 43, 0, 36 / 43], [-1 / 39, 0, 65 / 39],
    [0, 1 / 6.95, 440.23 / 6.95], [0, -1 / 48, -308 / 48]],
};
export const upper: Profile = {
  bounds: [WEST - 90, -450, EAST + 90, -340], rise: DECK,
  planes: [[0, 0, 1], [1 / 90, 0, (90 - WEST) / 90], [-1 / 90, 0, (EAST + 90) / 90]],
};
export const value = (p: Plane, x: number, z: number) => p[0] * x + p[1] * z + p[2];
export function grade(profile: Profile, x: number, z: number) {
  const b = profile.bounds;
  if (x <= b[0] || x >= b[2] || z <= b[1] || z >= b[3]) return 0;
  let h = 1;
  for (let i = 1; i < profile.planes.length; i++) h = Math.min(h, value(profile.planes[i], x, z));
  return profile.rise * h;
}

// 南北边缘沿中环西路外侧人行道转弯。中间为架空跨，两头为实心路堤。
export const sections = [
  [WEST - 90, -416.1, -360.5], [-82, -413.7, -357.6], [WEST, -411.7, -354.9],
  [0, -412.2, -354.9], [EAST, -414.6, -357.55], [80, -416.4, -358.95],
  [105, -418.9, -361.6], [130, -422.1, -364.8], [EAST + 90, -425.2, -367.8],
];
export function edgeZ(x: number, side: 1 | 2) {
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    if (x <= b[0]) return a[side] + (b[side] - a[side]) * (x - a[0]) / (b[0] - a[0]);
  }
  return sections[sections.length - 1][side];
}
export function onBridge(x: number, z: number, pad = 0) {
  return x > WEST - 90 - pad && x < EAST + 90 + pad && z > -430 - pad && z < -354 + pad &&
    z >= edgeZ(x, 1) - pad && z <= edgeZ(x, 2) + pad;
}
export function underBridge(x: number, z: number) {
  return x > WEST && x < EAST && onBridge(x, z);
}

// 中央分隔带双臂路灯只在上层有碰撞。
export const streetLights = Array.from({length: 9}, (_,i) => {
  const x = 16 + (i-4)*29, z = (edgeZ(x, 1) + edgeZ(x, 2))/2 + 3.15;
  return { x, z, y: grade(upper,x,z) };
});

export const forkSign = { x: 21.5, z: -435.6, width: 6.4, bottom: -.65, top: .15 };

export function addBridgeColliders(c: Collider) {
  for (const [x,z] of approachLamps) c.addCircle(x,z,.13,grade(lower,x,z)+4.68);
  const { x, z, width, top } = forkSign;
  c.addSeg(x-width/2, z, x+width/2, z, grade(lower,x,z), top);
  for (const {x,y,z} of streetLights) c.addSeg(x-.18,z,x+.18,z,y-.1,y+7.6);
  for (const x of PIER_X) for (const z of PIER_Z) c.addCircle(x, z, PIER_RADIUS, SOFFIT);
  for (const x of [WEST, EAST]) c.addSeg(x, edgeZ(x, 1), x, edgeZ(x, 2), lower.rise, DECK - .1);
  for (const side of [1, 2] as const) for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    const span = a[0] >= WEST && b[0] <= EAST;
    // 桥跨下方留空，路堤侧面从地面封到护栏；引道端部留出平接路口。
    const x = Math.max(a[0], upper.bounds[0] + 2), u = Math.min(b[0], upper.bounds[2] - 2);
    const z = edgeZ(x, side), v = edgeZ(u, side);
    const top = Math.max(grade(upper, x, z), grade(upper, u, v));
    c.addSeg(x, z, u, v, span ? SOFFIT : lower.rise, top + 1.2, span);
  }
}

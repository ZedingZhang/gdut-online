// 把矢量校园数据画成一张地图底图，小地图和大地图共用。
import type { Campus, Poly, Ring } from '../world/campus';
import { EAST, edgeZ, WEST } from '../world/crossing';

export const MAP_S = 1.6; // 每米像素
export function drawCampusMap(c: Campus): HTMLCanvasElement {
  const [x0, z0, x1, z1] = c.bounds, S = MAP_S, cv = document.createElement('canvas'); cv.width = (x1 - x0) * S; cv.height = (z1 - z0) * S; const g = cv.getContext('2d')!; g.setTransform(S, 0, 0, S, -x0 * S, -z0 * S);
  const trace = (r: Ring) => { g.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) g.lineTo(r[i], r[i + 1]); }, fill = (ps: Poly[], col: string) => { g.fillStyle = col; g.beginPath(); for (const p of ps) for (const r of p) { trace(r); g.closePath(); } g.fill('evenodd'); };
  g.fillStyle = '#e7ebdd'; g.fillRect(x0, z0, x1 - x0, z1 - z0); g.save(); g.beginPath(); for (const r of c.outline) { trace(r); g.closePath(); } g.fillStyle = '#eef0e2'; g.fill(); g.restore();
  const A = (k: string, col: string) => { for (const a of c.areas) if (a.kind === k) fill(a.polys, col); }; A('grass', '#d5e4bd'); A('forest', '#c2d8ab'); fill(c.water, '#a9cfe3'); A('plaza', '#e8dccb'); A('parking', '#dcdcd8'); A('apron', '#79b7a5'); A('track', '#d98b6d'); A('pitch', '#a9cf9c'); A('pool', '#8fd0ea');
  g.lineCap = g.lineJoin = 'round'; const major = ['primary', 'secondary', 'tertiary', 'residential', 'service'];
  for (const pass of [0, 1]) for (const r of c.roads) { const big = major.includes(r.kind); if (r.kind === 'steps' || r.crossing) continue; g.beginPath(); trace(r.pts); if (big) { g.strokeStyle = pass ? '#fdfcf7' : '#c9c5b8'; g.lineWidth = r.w + (pass ? 0 : 1.6); g.stroke(); } else if (!pass) { g.strokeStyle = '#d8cdb8'; g.lineWidth = Math.max(1.1, r.w * 0.6); g.stroke(); } }
  // 桥缘和阴影提示上下层，保留桥下挑战路及其导航线。
  g.save();
  for (const side of [1, 2] as const) {
    const out = side === 1 ? -1 : 1;
    g.beginPath();
    g.moveTo(WEST-3,edgeZ(WEST,side)+3*out);
    for (const x of [WEST,0,EAST]) g.lineTo(x,edgeZ(x,side));
    g.lineTo(EAST+3,edgeZ(EAST,side)+3*out);
    g.strokeStyle = 'rgba(70,90,90,.16)'; g.lineWidth = 4; g.stroke();
    g.strokeStyle = '#849791'; g.lineWidth = 1.1; g.stroke();
  }
  g.restore();
  for (const b of c.buildings) { const col = !b.campus ? '#d9d5cc' : { library: '#5b6f96', dorm: '#e3b894', canteen: '#e59a6b', gym: '#b9a5cc', teach: '#d9808a', eng: '#cf8f97', apart: '#e0cdb0' }[b.kind] ?? '#d3b9a0'; fill(b.slabs[0].polys, col); if (b.campus) { g.strokeStyle = 'rgba(80,50,45,.45)'; g.lineWidth = 0.7; g.beginPath(); for (const p of b.slabs[0].polys) for (const r of p) { trace(r); g.closePath(); } g.stroke(); } }
  for (const d of c.decks) if (d.y < 5) fill(d.polys, 'rgba(158,140,180,.32)'); g.strokeStyle = 'rgba(158,22,38,.5)'; g.lineWidth = 2; g.setLineDash([9, 6]); g.beginPath(); for (const r of c.outline) { trace(r); g.closePath(); } g.stroke(); return cv;
}
export const toMap = (c: Campus, x: number, z: number): [number, number] => [(x - c.bounds[0]) * MAP_S, (z - c.bounds[1]) * MAP_S];

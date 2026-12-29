// 大房间的陈设在各自的局部坐标里拼装，正面朝 +z，再按位置和朝向并入整间房的几何体。
// 同时记下碰撞框、接触阴影和冒热气的位置。只产出数据，不依赖画布。
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ColoredMesher, Mesher } from '../world/geo';

/** 图集里的一格：左、上、宽、高（像素） */
export type Cells = Record<string, [number, number, number, number]>;
const LAYERS = ['paint', 'wood', 'steel', 'glass', 'food', 'cloth', 'glow', 'print', 'tile'] as const;
type Layer = typeof LAYERS[number];
const tinted = (k: Layer) => k !== 'glow' && k !== 'print' && k !== 'tile';

export class Piece {
  paint = new ColoredMesher(); wood = new ColoredMesher(); steel = new ColoredMesher(); glass = new ColoredMesher(); food = new ColoredMesher(); cloth = new ColoredMesher();
  glow = new Mesher(); print = new Mesher(); tile = new Mesher();
  solids: [number, number, number, number, number][] = []; blobs: [number, number, number, number][] = []; steam: [number, number, number, number][] = [];
  constructor(private cells: Cells, private size: number) {}
  /** 占地：中心、宽、深、高 */
  solid(u: number, v: number, su: number, sv: number, top: number, shade = .5) { this.solids.push([u, v, su, sv, top]); if (shade) this.blobs.push([u, v, su + shade, sv + shade]); }
  /** 贴一格印刷画面，中心在 (u,y,v)。lean 向后仰，π/2 时平躺朝上 */
  sheet(name: string, u: number, y: number, v: number, w: number, h: number, lean = 0) {
    const [cx, cy, cw, ch] = this.cells[name], S = this.size, c = Math.cos(lean), s = Math.sin(lean), p = (a: number, b: number) => [u + a * w / 2, y + b * c * h / 2, v - b * s * h / 2];
    this.print.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), [0, s, c], [cx / S, 1 - (cy + ch) / S, (cx + cw) / S, 1 - cy / S]);
  }
  /** 竖放的木料，木纹沿高度走 */
  upright(hex: number, ...a: Parameters<ColoredMesher['box']>) { const m = this.wood, n = m.uv.length; m.color(hex).box(...a); for (let i = n; i < m.uv.length; i += 2) { const u = m.uv[i]; m.uv[i] = m.uv[i + 1] + a[0]; m.uv[i + 1] = u + a[1]; } }
  /** 边角圆润的软垫 */
  cushion(col: number, u: number, y: number, v: number, w: number, h: number, d: number, m: ColoredMesher = this.cloth, round = .42) {
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * round), { position: p, normal: n } = g.attributes; m.color(col);
    for (let i = 0; i < p.count; i++) m.idx.push(m.v(u + p.getX(i), y + p.getY(i), v + p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), p.getX(i), p.getZ(i) + p.getY(i)));
    g.dispose();
  }
}

export class Hall {
  paint = new ColoredMesher(); wood = new ColoredMesher(); steel = new ColoredMesher(); glass = new ColoredMesher(); food = new ColoredMesher(); cloth = new ColoredMesher();
  glow = new Mesher(); print = new Mesher(); tile = new Mesher();
  solids: { x: number; z: number; sx: number; sz: number; y1: number }[] = []; blobs: { x: number; z: number; sx: number; sz: number }[] = []; steam: { x: number; y: number; z: number; w: number }[] = [];
  constructor(private cells: Cells, private size = 1024) {}
  /** 把一件陈设放到 (x,z)，rot 与三维物体的 rotation.y 一致 */
  put(x: number, z: number, rot: number, build: (p: Piece) => void, y = 0) {
    const p = new Piece(this.cells, this.size), c = Math.cos(rot), s = Math.sin(rot); build(p);
    const px = (u: number, v: number) => x + u * c + v * s, pz = (u: number, v: number) => z - u * s + v * c, side = Math.abs(s) > .7;
    for (const k of LAYERS) {
      const a = p[k], b = this[k], o = b.count, col = tinted(k) ? a.extra.color.data : null;
      for (let i = 0, j = 0; i < a.pos.length; i += 3, j += 2) {
        if (col) (b as ColoredMesher).tone(col[i], col[i + 1], col[i + 2]);
        b.v(px(a.pos[i], a.pos[i + 2]), y + a.pos[i + 1], pz(a.pos[i], a.pos[i + 2]), a.nor[i] * c + a.nor[i + 2] * s, a.nor[i + 1], -a.nor[i] * s + a.nor[i + 2] * c, a.uv[j], a.uv[j + 1]);
      }
      for (const i of a.idx) b.idx.push(o + i);
    }
    for (const [u, v, su, sv, y1] of p.solids) this.solids.push({ x: px(u, v), z: pz(u, v), sx: side ? sv : su, sz: side ? su : sv, y1 });
    for (const [u, v, su, sv] of p.blobs) this.blobs.push({ x: px(u, v), z: pz(u, v), sx: side ? sv : su, sz: side ? su : sv });
    for (const [u, h, v, w] of p.steam) this.steam.push({ x: px(u, v), y: y + h, z: pz(u, v), w });
  }
}

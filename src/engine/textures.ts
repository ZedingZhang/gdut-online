// 全部贴图都在启动时用 canvas 生成，不依赖外部素材。
import * as THREE from 'three';
import { makeRng, lerp } from '../util/math';

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** 可平铺的分形噪声，返回 size×size 的 0..1 数组 */
export function fractal(size: number, base: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(size * size); let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const p = base << o; if (p > size) break;
    const r = makeRng(seed + o * 101), lat = new Float32Array(p * p); for (let i = 0; i < lat.length; i++) lat[i] = r();
    const k = p / size;
    for (let y = 0; y < size; y++) {
      const v = y * k, y0 = Math.floor(v), fy = v - y0, sy = fy * fy * (3 - 2 * fy), a = (y0 % p) * p, b = ((y0 + 1) % p) * p;
      for (let x = 0; x < size; x++) { const u = x * k, x0 = Math.floor(u), fx = u - x0, sx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % p; out[y * size + x] += amp * lerp(lerp(lat[a + x0], lat[a + x1], sx), lerp(lat[b + x0], lat[b + x1], sx), sy); }
    }
    tot += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

const canvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let aniso = 8;
export const setAnisotropy = (n: number) => { aniso = n; };
function tex(c: HTMLCanvasElement, srgb = true, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t;
}
function paint(size: number, fn: (i: number, x: number, y: number) => RGB | number[]): HTMLCanvasElement {
  const c = canvas(size), g = c.getContext('2d')!, im = g.createImageData(size, size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) { const p = fn(i, x, y); im.data[i * 4] = p[0]; im.data[i * 4 + 1] = p[1]; im.data[i * 4 + 2] = p[2]; im.data[i * 4 + 3] = p[3] ?? 255; }
  g.putImageData(im, 0, 0); return c;
}
export function normalFrom(h: Float32Array, size: number, strength: number): THREE.CanvasTexture {
  return tex(paint(size, (_, x, y) => {
    const l = h[y * size + ((x + size - 1) % size)], r = h[y * size + ((x + 1) % size)], u = h[((y + size - 1) % size) * size + x], d = h[((y + 1) % size) * size + x];
    const nx = (l - r) * strength, ny = (d - u) * strength, L = Math.hypot(nx, ny, 1);
    return [(nx / L) * 127 + 128, (ny / L) * 127 + 128, (1 / L) * 127 + 128];
  }), false);
}
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export interface Pbr { map: THREE.Texture; normalMap?: THREE.Texture }
const cache = new Map<string, Pbr>();
const memo = (k: string, f: () => Pbr) => { let v = cache.get(k); if (!v) cache.set(k, (v = f())); return v; };

export const grassTex = () => memo('grass', () => {
  const S = 512, n1 = fractal(S, 4, 5, 11), n2 = fractal(S, 64, 3, 12, 0.7), r = makeRng(5);
  const c = paint(S, (i) => { const t = n1[i] * 0.55 + n2[i] * 0.45; const p = mix(hex('#4c6a2c'), hex('#86a24a'), t); const k = 0.86 + n2[i] * 0.28; return [p[0] * k, p[1] * k, p[2] * k]; });
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9000; i++) { const x = r() * S, y = r() * S, a = r() * 6.28, L = 4 + r() * 8; g.strokeStyle = r() < 0.5 ? `rgba(150,178,86,${0.1 + r() * 0.22})` : `rgba(44,66,22,${0.1 + r() * 0.22})`; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  return { map: tex(c), normalMap: normalFrom(n2, S, 3) };
});
export const forestTex = () => memo('forest', () => {
  const S = 512, n1 = fractal(S, 4, 5, 21), n2 = fractal(S, 32, 4, 22, 0.7), r = makeRng(8);
  const c = paint(S, (i) => { const t = n1[i] * 0.6 + n2[i] * 0.4; return mix(hex('#3a4a22'), hex('#6d7440'), t); });
  const g = c.getContext('2d')!;
  for (let i = 0; i < 2600; i++) { const x = r() * S, y = r() * S; g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = [`rgba(128,96,48,.55)`, `rgba(96,72,36,.5)`, `rgba(86,112,48,.55)`, `rgba(160,120,60,.4)`][(r() * 4) | 0]; g.beginPath(); g.ellipse(0, 0, 2 + r() * 4, 1 + r() * 2, 0, 0, 7); g.fill(); g.restore(); }
  return { map: tex(c), normalMap: normalFrom(n2, S, 4) };
});
export const asphaltTex = () => memo('asphalt', () => {
  const S = 512, n1 = fractal(S, 4, 4, 31), n2 = fractal(S, 128, 3, 32, 0.8);
  return { map: tex(paint(S, (i) => { const v = 78 + n1[i] * 22 + (n2[i] - 0.5) * 46; return [v, v, v * 1.025]; })), normalMap: normalFrom(n2, S, 1.6) };
});
export const concreteTex = () => memo('concrete', () => {
  const S = 512, n1 = fractal(S, 3, 5, 41), n2 = fractal(S, 64, 3, 42, 0.8);
  return { map: tex(paint(S, (i) => { const v = 186 + (n1[i] - 0.5) * 46 + (n2[i] - 0.5) * 20; return [v, v * 0.985, v * 0.95]; })), normalMap: normalFrom(n2, S, 0.8) };
});
/** 铺装：错缝砖。cols×rows 块 / 贴图 */
function pavers(key: string, cols: number, rows: number, base: RGB[], joint: RGB, seed: number, bevel = 2): Pbr {
  return memo(key, () => {
    const S = 512, n = fractal(S, 32, 4, seed), r = makeRng(seed), pal = Array.from({ length: cols * rows }, () => { const c = base[(r() * base.length) | 0], k = 0.93 + r() * 0.14; return [c[0] * k, c[1] * k, c[2] * k] as RGB; });
    const h = new Float32Array(S * S), bw = S / cols, bh = S / rows;
    const c = paint(S, (i, x, y) => {
      const row = Math.floor(y / bh), sx = (x + (row % 2) * bw * 0.5) % S, col = Math.floor(sx / bw), ex = Math.min(sx - col * bw, (col + 1) * bw - sx), ey = Math.min(y - row * bh, (row + 1) * bh - y), e = Math.min(ex, ey);
      const p = pal[row * cols + col], k = 0.88 + n[i] * 0.24, t = Math.min(1, e / bevel); h[i] = t * 0.8 + n[i] * 0.2;
      return mix(joint, [p[0] * k, p[1] * k, p[2] * k], t);
    });
    return { map: tex(c), normalMap: normalFrom(h, S, 2.2) };
  });
}
export const pavingTex = () => pavers('paving', 8, 16, [hex('#a89f92'), hex('#b3aa9c'), hex('#9b9388')], hex('#6b665d'), 51);
export const plazaTex = () => pavers('plaza', 4, 4, [hex('#c0b8aa'), hex('#b9b0a1'), hex('#c9c2b4')], hex('#8a8478'), 52);
export const deckTex = () => pavers('deck', 4, 8, [hex('#b9b5ac'), hex('#aeaaa1'), hex('#c2beb4')], hex('#7e7a72'), 53);
export const rubberTex = () => memo('rubber', () => { const S = 256, n = fractal(S, 64, 3, 61, 0.9); return { map: tex(paint(S, (i) => { const k = 0.8 + n[i] * 0.4; return [172 * k, 74 * k, 56 * k]; })), normalMap: normalFrom(n, S, 1.5) }; });
export const turfTex = () => memo('turf', () => { const S = 512, n = fractal(S, 64, 3, 71, 0.8); return { map: tex(paint(S, (i, _x, y) => { const k = 0.8 + n[i] * 0.4, s = y < S / 2 ? 1 : 0.88; return [74 * k * s, 124 * k * s, 56 * k * s]; })), normalMap: normalFrom(n, S, 2) }; });
export const courtTex = () => memo('court', () => { const S = 256, n = fractal(S, 64, 3, 81, 0.9); return { map: tex(paint(S, (i) => { const k = 0.9 + n[i] * 0.2; return [255 * k * 0.94, 255 * k * 0.94, 255 * k * 0.94]; })), normalMap: normalFrom(n, S, 0.8) }; });
export const stoneTex = () => pavers('stone', 5, 6, [hex('#8f8a80'), hex('#9c968a'), hex('#837d72')], hex('#4f4b44'), 91, 5);
export const waterNormals = () => memo('water', () => { const S = 512, a = fractal(S, 8, 4, 95, 0.55); return { map: normalFrom(a, S, 5) }; }).map;

/** 叶簇图集：480px 一格，左上阔叶、右上榕树、左下棕榈叶、右下紫荆花；右侧 64px 是树皮 */
export const ATLAS_CELL = 480 / 1024;
export function foliageAtlas(): THREE.Texture {
  const S = 1024, H = 480, c = canvas(S), g = c.getContext('2d')!, r = makeRng(77);
  const leafs = (ox: number, oy: number, n: number, len: number, wid: number, cols: string[], flower?: string[]) => {
    g.save(); g.beginPath(); g.rect(ox + 2, oy + 2, H - 4, H - 4); g.clip();
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.pow(r(), 0.62) * H * 0.4, x = ox + H / 2 + Math.cos(a) * d, y = oy + H / 2 + Math.sin(a) * d, k = i / n;
      const f = flower && r() < 0.5 && k > 0.35, L = len * (0.7 + r() * 0.6) * (f ? 0.72 : 1), W = wid * (0.8 + r() * 0.5) * (f ? 1.25 : 1);
      g.save(); g.translate(x, y); g.rotate(a + (r() - 0.5) * 2.2);
      const base = f ? flower![(r() * flower!.length) | 0] : cols[(r() * cols.length) | 0], b = hex(base), sh = 0.55 + 0.6 * k;
      g.fillStyle = `rgb(${b[0] * sh},${b[1] * sh},${b[2] * sh})`; g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(0, -W, L / 2, 0); g.quadraticCurveTo(0, W, -L / 2, 0); g.fill();
      if (!f) { g.strokeStyle = `rgba(255,255,220,.13)`; g.lineWidth = 1; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke(); }
      g.restore();
    }
    g.restore();
  };
  leafs(0, 0, 620, 44, 13, ['#5f8a34', '#76a03f', '#4d7a2e', '#8bb04a']);
  leafs(H, 0, 900, 30, 9, ['#3f6b2c', '#4f7d33', '#355c27', '#5f8f3c']);
  leafs(H, H, 560, 40, 14, ['#6f9a48', '#86ab52', '#5a863c'], ['#e79ac4', '#f2b9d6', '#d977ae', '#f7d3e4']);
  // 棕榈叶：一条羽状复叶横贯格子
  g.save(); g.translate(0, H); g.lineCap = 'round';
  for (let i = 0; i < 120; i++) { const t = i / 119, x = 16 + t * (H - 34), y = H / 2 + Math.sin(t * 2.2) * 8, L = (Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) * 0.36 + 0.05) * H; for (const s of [-1, 1]) { const v = 70 + r() * 60; g.strokeStyle = `rgb(${v * 0.72},${v * 1.22},${v * 0.42})`; g.lineWidth = 4.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 22, y + s * L * 0.5, x + 46, y + s * L); g.stroke(); } }
  g.strokeStyle = '#8a9a4a'; g.lineWidth = 7; g.beginPath(); g.moveTo(4, H / 2); g.lineTo(H - 20, H / 2 + 6); g.stroke(); g.restore();
  // 树皮放在右侧 64px 的实心竖条里，四种各占 256px 高
  ['#6d5b48', '#75685a', '#9a917f', '#6a5a4c'].forEach((col, k) => { g.fillStyle = col; g.fillRect(960, k * 256, 64, 256); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,240,220'},.12)`; g.fillRect(960 + r() * 62, k * 256, 1.5, 256); } });
  const t = tex(c, true, false); t.generateMipmaps = true; return t;
}
/** 竖向栏杆：透明贴图 */
export const railTex = () => memo('rail', () => {
  const c = canvas(128, 128), g = c.getContext('2d')!; g.clearRect(0, 0, 128, 128); g.fillStyle = '#d6d8d8';
  for (let i = 0; i < 8; i++) g.fillRect(i * 16 + 5, 0, 5, 128); g.fillRect(0, 100, 128, 7); g.fillRect(0, 0, 128, 12);
  return { map: tex(c) };
}).map;
/** 圆形柔光点（灯光晕、萤火虫、脚下阴影共用） */
export const glowTex = () => memo('glow', () => { const c = canvas(128), g = c.getContext('2d')!, k = g.createRadialGradient(64, 64, 0, 64, 64, 64); k.addColorStop(0, 'rgba(255,255,255,1)'); k.addColorStop(0.25, 'rgba(255,255,255,.45)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128); return { map: tex(c, false, false) }; }).map;

export const FONT = '"Noto Sans SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
/** 招牌图集：把一批文字排进一张大贴图，返回每条的 uv 矩形和宽高比 */
export function signAtlas(items: { text: string; bg: string; fg: string; sub?: string }[]): { tex: THREE.Texture; uv: { u0: number; v0: number; u1: number; v1: number; ar: number }[] } {
  const W = 2048, RH = 96, c = canvas(W, 2048), g = c.getContext('2d')!; let x = 0, y = 0;
  const uv = items.map((it) => {
    g.font = `700 56px ${FONT}`; const w = Math.ceil(Math.max(g.measureText(it.text).width, it.sub ? it.sub.length * 11 : 0) + 56);
    if (x + w > W) { x = 0; y += RH + 4; }
    g.fillStyle = it.bg; g.fillRect(x, y, w, RH); g.fillStyle = it.fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(it.text, x + w / 2, y + (it.sub ? 38 : 51)); if (it.sub) { g.font = `500 18px ${FONT}`; g.globalAlpha = 0.8; g.fillText(it.sub, x + w / 2, y + 79); g.globalAlpha = 1; }
    const o = { u0: x / W, u1: (x + w) / W, v0: 1 - (y + RH) / 2048, v1: 1 - y / 2048, ar: w / RH }; x += w + 4; return o;
  });
  return { tex: tex(c, true, false), uv };
}

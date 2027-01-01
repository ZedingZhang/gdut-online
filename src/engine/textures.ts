// 全部贴图都在启动时用 canvas 生成，不依赖外部素材。
import * as THREE from 'three';
import { carveName } from './stoneScript';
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
export const forecourtTex = () => pavers('forecourt', 8, 16, [hex('#a5968a'), hex('#ad9e8f'), hex('#b7a898'), hex('#aa9c94')], hex('#645b55'), 51);
export const plazaTex = () => pavers('plaza', 4, 4, [hex('#c0b8aa'), hex('#b9b0a1'), hex('#c9c2b4')], hex('#8a8478'), 52);
export const deckTex = () => pavers('deck', 4, 8, [hex('#b9b5ac'), hex('#aeaaa1'), hex('#c2beb4')], hex('#7e7a72'), 53);
export const rubberTex = () => memo('rubber', () => { const S = 256, n = fractal(S, 64, 3, 61, 0.9); return { map: tex(paint(S, (i) => { const k = 0.8 + n[i] * 0.4; return [172 * k, 74 * k, 56 * k]; })), normalMap: normalFrom(n, S, 1.5) }; });
export const turfTex = () => memo('turf', () => { const S = 512, n = fractal(S, 64, 3, 71, 0.8); return { map: tex(paint(S, (i, _x, y) => { const k = 0.8 + n[i] * 0.4, s = y < S / 2 ? 1 : 0.88; return [74 * k * s, 124 * k * s, 56 * k * s]; })), normalMap: normalFrom(n, S, 2) }; });
export const courtTex = () => memo('court', () => { const S = 256, n = fractal(S, 64, 3, 81, 0.9); return { map: tex(paint(S, (i) => { const k = 0.9 + n[i] * 0.2; return [255 * k * 0.94, 255 * k * 0.94, 255 * k * 0.94]; })), normalMap: normalFrom(n, S, 0.8) }; });
/** 室内地砖：4×4 正方砖，细斑点，对缝铺 */
export const tileTex = () => memo('tile', () => {
  const S = 512, B = S / 4, n = fractal(S, 128, 2, 95, 0.9), n2 = fractal(S, 8, 3, 96), r = makeRng(97), pal = Array.from({ length: 16 }, () => 0.965 + r() * 0.07), h = new Float32Array(S * S);
  const c = paint(S, (i, x, y) => { const e = Math.min(x % B, B - (x % B), y % B, B - (y % B)), t = Math.min(1, e / 1.6), k = pal[((y / B) | 0) * 4 + ((x / B) | 0)] * (0.95 + n2[i] * 0.1) * (n[i] > 0.66 ? 0.93 : n[i] < 0.33 ? 1.035 : 1); h[i] = t; return mix([150, 146, 138], [218 * k, 214 * k, 205 * k], t); });
  return { map: tex(c), normalMap: normalFrom(h, S, 0.7) };
});
/** 路缘石：横向 2 米两块，纵向依次为立面、倒角、顶面 */
export const kerbTex = () => memo('kerb', () => {
  const S = 256, n = fractal(S, 32, 4, 141, 0.75), n2 = fractal(S, 4, 4, 142), h = new Float32Array(S * S);
  const c = paint(S, (i, x, y) => {
    const e = Math.min(x % 128, 128 - (x % 128)), t = Math.min(1, e / 1.8), v = 1 - y / S, k = (x < 128 ? 1 : 0.95) * (0.84 + n[i] * 0.2 + n2[i] * 0.16) * (v < 0.36 ? 0.62 + v * 0.95 : 1); h[i] = t * 0.7 + n[i] * 0.3;
    return mix([70, 66, 60], [178 * k, 175 * k, 167 * k], t);
  });
  return { map: tex(c), normalMap: normalFrom(h, S, 1.4) };
});
/** 铸铁件：左半是检查井盖，右半是雨水篦 */
export const ironTex = () => memo('iron', () => {
  const S = 512, n = fractal(S, 64, 3, 151, 0.8), n2 = fractal(S, 8, 4, 152), h = new Float32Array(S * S);
  const c = paint(S, (i, x, y) => {
    let up = 0, hole = 0, rim = 0;
    if (x < 256) {
      const dx = x - 128, dy = y / 2 - 128, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      if (r > 122) { const k = 0.82 + n[i] * 0.36; h[i] = 0.55 + n[i] * 0.2; return [84 * k, 84 * k, 86 * k]; } // 井圈外与路面同色
      rim = r > 108 && r < 113 ? 1 : 0;
      up = r > 113 ? 0.75 : r > 96 ? 0.6 : r > 84 ? 1 : r > 30 ? ((Math.floor((dx + 512) / 11) + Math.floor((dy + 512) / 11)) % 2 ? 1 : 0.35) : Math.abs(r - 20) < 4 || Math.abs(Math.sin(a * 3)) < 0.2 ? 1 : 0.4;
      if (Math.abs(r - 70) < 5 && Math.abs(dy) < 9) hole = 1;
    } else {
      const u = x - 256, frame = Math.min(u, 255 - u, y / 2, 255 - y / 2);
      if (frame < 16) up = 0.9; else if (Math.abs(y / 2 - 128) < 7) up = 0.9; else { up = 0.8; if ((u - 16) % 28 > 13) hole = 1; }
    }
    if (rim || hole) { h[i] = 0; return [15, 14, 13]; }
    const rust = Math.max(0, n2[i] - 0.5) * 1.6, k = (0.62 + up * 0.42) * (0.8 + n[i] * 0.4); h[i] = up;
    return mix([74 * k, 72 * k, 70 * k], [104 * k, 72 * k, 50 * k], Math.min(1, rust));
  });
  return { map: tex(c, true, false), normalMap: normalFrom(h, S, 1.6) };
});
export const stoneTex = () => pavers('stone', 5, 6, [hex('#8f8a80'), hex('#9c968a'), hex('#837d72')], hex('#4f4b44'), 91, 5);
// 绿篱小叶采用可平铺的灰度高度场，三种色带共用一套漫反射与法线。
export const hedgeTex = () => memo('hedge', () => {
  const S = 256, h = fractal(S, 8, 5, 452, .68), r = makeRng(462);
  for (let j=0;j<2300;j++) {
    const a = r()*Math.PI, c = Math.cos(a), s = Math.sin(a), x = Math.floor(r()*S), y = Math.floor(r()*S);
    const k = 3+r()*3, light = .26+r()*.6;
    for (let i=-6;i<=6;i++) for (let t=-6;t<=6;t++) {
      const u = (i*c+t*s)/k, v = (t*c-i*s)*2.1/k, d = u*u+v*v;
      if (d>1) continue;
      const p = ((y+i+S)%S)*S+(x+t+S)%S;
      h[p] = light + .16*(1-d) + .09*v;
    }
  }
  return { map: tex(paint(S, i => {
    const v = 93 + 169*h[i];
    return [v,v,v];
  })), normalMap: normalFrom(h,S,1.85) };
});

/** 工大广场原石。红字直接刻进石面的颜色和法线贴图，斜看不会离开石面。 */
export const graniteTex = () => memo('granite', () => {
  const S = 1024, cloud = fractal(S, 4, 7, 87, .61), grain = fractal(S, 192, 3, 89, .86);
  const mask = canvas(S), g = mask.getContext('2d')!;
  carveName(g);
  const cut = g.getImageData(0, 0, S, S).data;
  const c = paint(S, (i, x, y) => {
    const fleck = grain[i] - .5, n = cloud[i] - .5, red = cut[i*4+3] / 255;
    const vein = Math.max(0, 1 - Math.abs(n + .085 * Math.sin(x*.009 + y*.013)) * 53);
    const weather = Math.max(0, (y/S - .81 - n) * 4);
    const edge = red * (1 - (cut[(i-2*S-1)*4+3] ?? 0) / 255);
    const ochre = Math.max(0,.47 + n + .19 * Math.sin(y*.023-x*.02+12*n));
    const k = 174 + n * 115 + fleck * 111 - vein * 21 - weather * 44 - (fleck < -.26 ? 38 : 0);
    grain[i] = fleck * (.39 - red*.23) + n * 1.1 - vein * .044 - red * 1.14;
    return mix([k+26, k*.98 - ochre*11, k*.83 - ochre*43], [165+fleck*34-edge*74, 9, 17], red);
  });
  return { map: tex(c), normalMap: normalFrom(grain, S, .95) };
});
export const waterNormals = () => memo('water', () => { const S = 512, a = fractal(S, 8, 4, 95, 0.55); return { map: normalFrom(a, S, 5) }; }).map;

/** 叶簇图集：左上阔叶、右上榕树、左下棕榈叶、右下紫荆花，每格 960px；右侧 128px 是树皮 */
export const ATLAS_CELL = 480 / 1024;
export const foliageAtlas = () => memo('foliage', () => ({ map: makeFoliageAtlas() })).map;
function makeFoliageAtlas(): THREE.Texture {
  const S = 2048, H = 960, c = canvas(S), g = c.getContext('2d', { willReadFrequently: true })!, r = makeRng(77);
  const leaf = (x: number, y: number, a: number, L: number, W: number, col: RGB, sh: number, vein = true) => {
    g.save(); g.translate(x, y); g.rotate(a); const p = (k: number) => `rgb(${Math.min(255, col[0] * k)},${Math.min(255, col[1] * k)},${Math.min(255, col[2] * k)})`;
    g.fillStyle = p(sh); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.25, -W, L * 0.7, -W * 0.8, L, 0); g.bezierCurveTo(L * 0.7, W * 0.8, L * 0.25, W, 0, 0); g.fill();
    if (vein) { g.fillStyle = p(sh * 0.84); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.25, W, L * 0.7, W * 0.8, L, 0); g.fill(); g.strokeStyle = p(sh * 1.28); g.lineWidth = 1.1; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.94, 0); g.stroke(); }
    g.restore();
  };
  /** 一簇枝叶：先铺暗的底层，再画由中心散开的小枝，叶片沿枝互生 */
  const cluster = (ox: number, oy: number, twigs: number, len: number, wid: number, cols: string[], flower?: string[]) => {
    const pal = cols.map(hex), fl = flower?.map(hex), cx = ox + H / 2, cy = oy + H / 2, pickc = (p: RGB[]) => p[(r() * p.length) | 0], M = H * 0.46;
    g.save(); g.beginPath(); g.rect(ox + 3, oy + 3, H - 6, H - 6); g.clip();
    for (let layer = 0; layer < 3; layer++) for (let t = 0; t < twigs; t++) {
      const a0 = (t / twigs) * 6.283 + r() * 0.6, start = r() * 0.42 * M, reach = M * (0.72 + r() * 0.28) * (layer === 0 ? 0.84 : 1), bend = (r() - 0.5) * 0.9, n = Math.floor(((reach - start) / len) * 2.7), sh = [0.42, 0.68, 0.96][layer]; let x = cx + Math.cos(a0) * start, y = cy + Math.sin(a0) * start, a = a0;
      if (layer) { g.strokeStyle = `rgba(74,62,40,${layer === 2 ? 0.9 : 0.6})`; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); }
      const pts: [number, number, number][] = []; for (let i = 0; i < n; i++) { a = a0 + bend * (i / n); x += Math.cos(a) * ((reach - start) / n); y += Math.sin(a) * ((reach - start) / n); pts.push([x, y, a]); if (layer) g.lineTo(x, y); } if (layer) g.stroke();
      pts.forEach(([px, py, pa], i) => { const k = i / n, side = i % 2 ? 1 : -1, L = len * (0.75 + r() * 0.5) * (1.05 - k * 0.3); leaf(px, py, pa + side * (0.75 + r() * 0.5), L, wid * (0.8 + r() * 0.4), pickc(pal), sh * (0.84 + r() * 0.3) * (0.86 + k * 0.22)); if (fl && layer === 2 && r() < 0.34) { const f = pickc(fl), R = len * 0.52; for (let q = 0; q < 5; q++) leaf(px, py, q * 1.257 + a0, R, R * 0.36, f, 0.86 + r() * 0.2, false); g.fillStyle = 'rgba(150,40,90,.7)'; g.beginPath(); g.arc(px, py, 3.2, 0, 7); g.fill(); } });
    }
    g.restore();
  };
  cluster(0, 0, 26, 74, 17, ['#567d33', '#668d3a', '#476d2b', '#7a9c45']);
  cluster(H, 0, 32, 54, 13.5, ['#3f6a2d', '#4c7833', '#355a27', '#5c8a3b']);
  cluster(H, H, 24, 66, 21, ['#5f8a42', '#74994b', '#4d7636'], ['#dc86b6', '#eba9cc', '#cb669f', '#f3cde0']);
  // 棕榈叶：一条羽状复叶横贯格子，小叶带明暗两面
  g.save(); g.translate(0, H); g.lineCap = 'round';
  const palm = makeRng(876);
  for (const s of [-1,1]) for (let i=0;i<105;i++) {
    const t = (i+palm()*.55)/105, x = 73+t*(H-205), y = H/2 + 13*t;
    const L = (.07+Math.pow(Math.sin(t*Math.PI),.75)*.352)*H*(.70+palm()*.32);
    const bend = Math.min(H-14-x,52+110*t+palm()*42);
    const v = 52+palm()*43, width = 4.6+palm()*2;
    for (const [offset,tone,w] of [[0,1,width],[1.3,1.32,1.8]]) {
      g.strokeStyle = `rgb(${v*.78*tone},${v*1.2*tone},${v*.49*tone})`;
      g.lineWidth = w;
      g.beginPath(); g.moveTo(x+offset,y);
      g.quadraticCurveTo(x+bend*.21+offset,y+s*L*.46,x+bend+offset,y+s*L);
      g.stroke();
    }
  }
  g.strokeStyle = '#929658'; g.lineWidth = 9; g.beginPath(); g.moveTo(9,H/2); g.lineTo(H-68,H/2+13); g.stroke(); g.restore();
  // 树皮：四种各占 512px 高，纵向裂纹加斑块
  ['#6b5c4c', '#776d61', '#968e7e', '#695d50'].forEach((col, k) => { g.fillStyle = col; g.fillRect(1920, k * 512, 128, 512); g.save(); g.beginPath(); g.rect(1920, k * 512, 128, 512); g.clip(); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,34,24' : '190,186,168'},.13)`; g.beginPath(); g.ellipse(1920 + r() * 128, k * 512 + r() * 512, 6 + r() * 16, 10 + r() * 34, 0, 0, 7); g.fill(); } for (let i = 0; i < 130; i++) { const x = 1920 + r() * 128, y = k * 512 + r() * 512, l = 24 + r() * 90; g.strokeStyle = `rgba(${r() < 0.62 ? '24,18,12' : '222,208,186'},${0.16 + r() * 0.26})`; g.lineWidth = 1 + r() * 2.4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (r() - 0.5) * 12, y + l / 2, x + (r() - 0.5) * 9, y + l); g.stroke(); } g.restore(); });
  // 细碎的明暗边缘压住大块树皮的拉伸；棕榈的叶柄脱落后留下环形叶痕。
  const bark = makeRng(804);
  for (let row = 0; row < 4; row++) {
    g.save(); g.translate(1920, row * 512); g.beginPath(); g.rect(0, 0, 128, 512); g.clip();
    for (let i = 0; i < 2500; i++) {
      const x = bark() * 128, y = bark() * 512;
      g.fillStyle = bark() < .5 ? 'rgba(35,30,22,.14)' : 'rgba(248,227,188,.12)';
      g.fillRect(x, y, .6 + bark() * 1.2, 1 + bark() * 7);
    }
    if (row === 2) for (let i = 0; i < 8; i++) {
      const y = 48 + 59 * i;
      for (const [offset, color] of [[0, 'rgba(49,38,29,.63)'], [4, 'rgba(230,212,179,.65)']] as const) {
        g.strokeStyle = color; g.lineWidth = 4; g.beginPath(); g.moveTo(0, y + offset);
        g.quadraticCurveTo(64, y + offset + 13, 128, y + offset); g.stroke();
      }
    }
    g.restore();
  }
  // 透明处填上叶色再生成多级贴图，远处叶缘才不会发黑
  const im = g.getImageData(0, 0, S, S), d = im.data, base: RGB[] = [hex('#4f7430'), hex('#3f662b'), hex('#567038'), hex('#6a8a48')];
  for (let i = 0, y = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) { const al = d[i + 3]; if (al > 250) continue; const b = base[(y < H ? 0 : 2) + (x < H ? 0 : 1)], k = al < 8 ? 0 : al / 255; d[i] = b[0] + (d[i] - b[0]) * k; d[i + 1] = b[1] + (d[i + 1] - b[1]) * k; d[i + 2] = b[2] + (d[i + 2] - b[2]) * k; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), S, S); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.anisotropy = aniso; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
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
export const BRUSH = `"STXingkai","Xingkai SC","KaiTi","STKaiti",${FONT}`;

/** 招牌图集：把一批文字排进一张大贴图，返回每条的 uv 矩形和宽高比 */
export function signAtlas(items: { text: string; bg: string; fg: string; sub?: string }[]): { tex: THREE.Texture; uv: { u0: number; v0: number; u1: number; v1: number; ar: number }[] } {
  const W = 2048, RH = 96, c = canvas(W, 1), g = c.getContext('2d')!; let x = 0, y = 0;
  g.font = `700 56px ${FONT}`;
  const slots = items.map((it) => {
    const w = Math.ceil(Math.max(g.measureText(it.text).width, it.sub ? it.sub.length * 11 : 0) + 56);
    if (x + w > W) { x = 0; y += RH + 4; }
    const slot = { x, y, w }; x += w + 4; return slot;
  });
  c.height = y + RH;
  const uv = items.map((it, i) => {
    const { x, y, w } = slots[i];
    g.font = `700 56px ${FONT}`;
    g.fillStyle = it.bg; g.fillRect(x, y, w, RH); g.fillStyle = it.fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(it.text, x + w / 2, y + (it.sub ? 38 : 51)); if (it.sub) { g.font = `500 18px ${FONT}`; g.globalAlpha = 0.8; g.fillText(it.sub, x + w / 2, y + 79); g.globalAlpha = 1; }
    return { u0: x / W, u1: (x + w) / W, v0: 1 - (y + RH) / c.height, v1: 1 - y / c.height, ar: w / RH };
  });
  return { tex: tex(c, true, false), uv };
}

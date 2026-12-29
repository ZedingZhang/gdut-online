// 教室里的平面图案：后墙文化墙、投影幻灯片、电子钟、告示。布置参考学校课室管理中心公开的实拍，图案为自行绘制。
import { FONT } from '../engine/textures';
import { makeRng } from '../util/math';
type G = CanvasRenderingContext2D;

export const MINT = '#b9e4d6';
const KAI = `"KaiTi","STKaiti",${FONT}`;
const text = (g: G, s: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'center') => { g.font = font; g.fillStyle = fill; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
const panel = (g: G, x: number, y: number, w: number, h: number, fill: string) => { g.fillStyle = 'rgba(40,70,66,.22)'; g.fillRect(x + 5, y + 7, w, h); g.fillStyle = fill; g.fillRect(x, y, w, h); };
/** 一小幅校园风景：天、远山、楼、草地 */
function scenery(g: G, x: number, y: number, w: number, h: number, k: number) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, '#6fa8d6'); s.addColorStop(0.7, '#dcebf2'); g.fillStyle = s; g.fillRect(x, y, w, h);
  g.fillStyle = '#7fa58c'; g.beginPath(); g.moveTo(x, y + h * 0.66); for (let i = 0; i <= 8; i++) g.lineTo(x + (w * i) / 8, y + h * (0.56 + 0.07 * Math.sin(i * 1.7 + k * 2))); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.fill();
  for (let b = 0; b < 3; b++) { const bw = w * (0.24 + 0.05 * ((b + k) % 3)), bh = h * (0.2 + 0.08 * ((b * 2 + k) % 3)), bx = x + w * (0.05 + b * 0.32), by = y + h * 0.78 - bh; g.fillStyle = ['#e6e0d2', '#d8d4ca', '#c9744a'][(b + k) % 3]; g.fillRect(bx, by, bw, bh); g.fillStyle = 'rgba(50,70,90,.7)'; for (let r = 0; r < 3; r++) g.fillRect(bx + 3, by + 4 + (r * bh) / 3.2, bw - 6, bh * 0.12); }
  g.fillStyle = '#5f9a55'; g.fillRect(x, y + h * 0.78, w, h * 0.22); g.restore();
}
/** 小教室后墙：整面薄荷绿，三种布置 */
export function classMural(g: G, W: number, H: number, kind: number) {
  g.fillStyle = MINT; g.fillRect(0, 0, W, H); const cx = W / 2;
  if (kind === 0) { // 校训
    g.fillStyle = '#eef3f1'; g.fillRect(cx - 760, H * 0.4, 1520, 120); g.fillStyle = 'rgba(90,110,110,.5)'; for (let x = cx - 748; x < cx + 755; x += 14) for (let y = H * 0.4 + 9; y < H * 0.4 + 116; y += 14) g.fillRect(x, y, 4, 4);
    text(g, 'GDUT', cx - 610, H * 0.31, `800 92px ${FONT}`, '#6f86b4'); ['团结', '勤奋', '求是', '创新'].forEach((s, i) => { const x = cx - 420 + i * 270, y = i % 2 ? H * 0.24 : H * 0.11; panel(g, x, y, 170, 250, '#f7f8f6'); text(g, s, x + 85, y + 38, `52px ${KAI}`, '#4a5f7a'); scenery(g, x + 8, y + 74, 154, 168, i); });
  } else if (kind === 1) { // 仁义礼智信
    g.strokeStyle = '#7f97c4'; g.lineWidth = 16; g.lineJoin = 'miter'; g.beginPath(); const a = cx - 760, b = cx + 760, t = H * 0.24, u = H * 0.72; g.moveTo(a + 60, t); g.lineTo(b - 60, t); g.lineTo(b, t + 60); g.lineTo(b, u - 60); g.lineTo(b - 60, u); g.lineTo(a + 60, u); g.lineTo(a, u - 60); g.lineTo(a, t + 60); g.closePath(); g.stroke();
    const at = (i: number) => [cx - 560 + i * 280, H * (i % 2 ? 0.56 : 0.4)]; for (let i = 0; i < 4; i++) { const [x0, y0] = at(i), [x1, y1] = at(i + 1), x = (x0 + x1) / 2, y = H * 0.96 - (y0 + y1) / 2; g.save(); g.beginPath(); g.arc(x, y, 88, 0, 7); g.clip(); g.fillStyle = MINT; g.fillRect(x - 90, y - 90, 180, 180); g.fillStyle = '#c99a63'; for (let q = -88; q < 90; q += 17) g.fillRect(x + q, y - 90, 9, 180); g.restore(); g.strokeStyle = '#c99a63'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, 88, 0, 7); g.stroke(); }
    ['仁', '义', '礼', '智', '信'].forEach((s, i) => { const [x, y] = at(i); g.fillStyle = 'rgba(40,70,66,.2)'; g.beginPath(); g.arc(x + 5, y + 8, 112, 0, 7); g.fill(); g.fillStyle = '#fbfaf6'; g.beginPath(); g.arc(x, y, 110, 0, 7); g.fill(); g.strokeStyle = '#b5673a'; g.lineWidth = 8; g.stroke(); text(g, s, x, y + 4, `140px ${KAI}`, '#b5562a'); });
  } else { // 木格栅与远山
    const t = H * 0.2, u = H * 0.78; for (let y = t; y < u; y += 13) { g.fillStyle = '#d9bf93'; g.fillRect(cx - 860, y, 1720, 8); g.fillStyle = 'rgba(90,70,40,.35)'; g.fillRect(cx - 860, y + 8, 1720, 2); }
    const hill = (c: string, p: number[]) => { g.fillStyle = c; g.beginPath(); g.moveTo(cx - 860, u); p.forEach((v, i) => { const x = cx - 860 + (1720 * i) / (p.length - 1); if (i) { const x0 = cx - 860 + (1720 * (i - 1)) / (p.length - 1); g.bezierCurveTo((x + x0) / 2, u - p[i - 1] * 130, (x + x0) / 2, u - v * 130, x, u - v * 130); } else g.lineTo(x, u - v * 130); }); g.lineTo(cx + 860, u); g.fill(); }; hill('#7f97c4', [0.9, 0.35, 0.5, 0.2, 0.7, 0.3, 0.1]); hill('#fafafa', [0.1, 0.1, 0.25, 0.95, 0.3, 0.15, 0.4]);
    [['勤学善思', -520, 0.3], ['严谨求实', -150, 0.42], ['勇于探索', 230, 0.3], ['敢为人先', 560, 0.46]].forEach(([s, x, y]) => { panel(g, cx + (x as number) - 130, H * (y as number) - 32, 260, 64, '#fbfaf6'); text(g, s as string, cx + (x as number), H * (y as number) + 2, `46px ${KAI}`, '#8a5a30'); });
  }
}
/** 大教室后墙：白墙上的大幅英文主题 */
export function hallMural(g: G, W: number, H: number, kind: number) {
  g.fillStyle = '#f4f4f1'; g.fillRect(0, 0, W, H); const cx = W / 2;
  if (kind === 0) { ['G', 'D', 'U', 'T'].forEach((s, i) => { const x = cx - 700 + i * 360, c = document.createElement('canvas'); c.width = 320; c.height = 440; const q = c.getContext('2d')!; q.font = `900 400px ${FONT}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(s, 160, 232); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#f2f5fa'; q.fillRect(0, 0, 320, 440); q.globalCompositeOperation = 'source-atop'; q.fillStyle = '#2f6fc4'; for (let y = -320; y < 440; y += 26) { q.save(); q.translate(0, y); q.rotate(0.35 * (i % 2 ? 1 : -1)); q.fillRect(-120, 60, 600, i === 1 ? 15 : 10); q.restore(); } panel(g, x, H * 0.05, 320, H * 0.95, i % 2 ? '#9aa7bd' : '#a9b4c6'); g.drawImage(c, x + 48, H * 0.38 - 154, 224, 308); }); return; }
  const word = kind === 1 ? 'Develop' : 'Innovate'; if (kind === 1) { g.fillStyle = '#1f56b8'; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, H * 0.13); g.lineTo(0, H * 0.06); g.fill(); }
  const c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d')!; text(q, word, cx, H * 0.42, `900 ${H * 0.5}px "Arial Black",${FONT}`, '#000'); q.globalCompositeOperation = 'source-in';
  if (kind === 1) { q.fillStyle = '#39445a'; q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'source-atop'; for (let i = 0, x = 0; x < W; i++, x += 74) for (let y = 0, j = 0; y < H; y += 52, j++) { q.fillStyle = ['#56627c', '#6d7890', '#2e384b', '#8791a5'][(i * 7 + j * 5 + ((i * j) % 3)) % 4]; q.fillRect(x + (j % 2) * 26, y, 70, 48); } }
  else { const k = q.createLinearGradient(0, H * 0.2, 0, H * 0.9); k.addColorStop(0, '#1c7f9e'); k.addColorStop(1, '#2b5f9a'); q.fillStyle = k; q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'source-atop'; q.fillStyle = 'rgba(255,255,255,.35)'; for (let x = 0; x < W; x += 46) q.fillRect(x, 0, 3, H); for (let y = 0; y < H; y += 46) q.fillRect(0, y, W, 3); }
  g.drawImage(c, 0, 0); text(g, kind === 1 ? '与国家同行　与时代同频' : '创新　创造　创业', cx, H * 0.67, `600 34px ${FONT}`, '#38506e');
}
/** 擦过很多遍的黑板：横向擦痕、残留的粉笔灰、没擦净的字迹 */
export function chalkGround(g: G, W: number, H: number) {
  const r = makeRng(77); g.fillStyle = '#26604f'; g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) { const x = r() * W, y = r() * H, L = 160 + r() * 420, a = (r() - .5) * .5; g.strokeStyle = `rgba(226,236,228,${.012 + r() * .03})`; g.lineWidth = 26 + r() * 34; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + L / 2, y + (r() - .5) * 90, x + L * Math.cos(a), y + L * Math.sin(a)); g.stroke(); }
  g.fillStyle = 'rgba(232,240,232,.055)'; g.font = `600 58px ${KAI}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  ['f(x)=', '∑ a·b', 'Δt → 0', '例 3', 'v = ωr'].forEach((s, i) => g.fillText(s, W * (.05 + i * .19 + r() * .04), H * (.2 + r() * .6)));
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(235,242,236,${r() * .08})`; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1); }
  const k = g.createLinearGradient(0, H * .8, 0, H); k.addColorStop(0, 'rgba(228,236,230,0)'); k.addColorStop(1, 'rgba(228,236,230,.12)'); g.fillStyle = k; g.fillRect(0, H * .8, W, H * .2);
}
/** 走廊墙上的展板：毛毡底、通知、照片和便笺，用图钉别着 */
export function bulletin(g: G, W: number, H: number) {
  const r = makeRng(31); g.fillStyle = '#36617a'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { g.fillStyle = r() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)'; g.fillRect(r() * W, r() * H, 2, 1); }
  text(g, '学 风 建 设', W / 2, H * .1, `700 ${H * .1}px ${FONT}`, '#f4e6b8');
  const pinned = (x: number, y: number, w: number, h: number, a: number, fill: string, draw: () => void) => {
    g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(a); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(-w / 2 + 4, -h / 2 + 6, w, h); g.fillStyle = fill; g.fillRect(-w / 2, -h / 2, w, h); g.translate(-w / 2, -h / 2); draw(); g.restore();
    g.fillStyle = '#c8392e'; g.beginPath(); g.arc(x + w / 2, y + 9, 6, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(x + w / 2 - 2, y + 7, 2, 0, 7); g.fill();
  };
  const lines = (x: number, y: number, w: number, n: number, gap: number) => { g.fillStyle = '#8c8f92'; for (let i = 0; i < n; i++) g.fillRect(x, y + i * gap, w * (i % 4 === 3 ? .55 : .9 + .1 * r()), 3.4); };
  [['关于期末考试安排的通知', .04, .2, -.012], ['奖学金评定结果公示', .235, .22, .02], ['校运会报名', .43, .19, -.02]].forEach(([s, x, y, a], i) => {
    const w = W * .175, h = H * .48; pinned(W * (x as number), H * (y as number), w, h, a as number, i === 2 ? '#fdf3cf' : '#fbfaf5', () => { text(g, s as string, w / 2, 42, `700 ${i < 2 ? 17 : 24}px ${FONT}`, i ? '#2b3440' : '#a8291f'); lines(18, 72, w - 36, 9, 17); if (i < 2) { g.strokeStyle = 'rgba(200,40,34,.72)'; g.lineWidth = 3; g.beginPath(); g.arc(w - 52, h - 44, 24, 0, 7); g.stroke(); } });
  });
  for (let i = 0; i < 4; i++) { const w = W * .15, h = H * .27; pinned(W * (.645 + (i % 2) * .17), H * (.2 + Math.floor(i / 2) * .34), w, h, (r() - .5) * .07, '#fdfdfb', () => scenery(g, 8, 8, w - 16, h - 32, i)); }
  for (let i = 0; i < 7; i++) pinned(W * (.05 + i * .082), H * .76, 74, 70, (r() - .5) * .16, ['#f7dc6a', '#f5b8c1', '#a9dbc4', '#b9d4ef'][i % 4], () => lines(9, 22, 56, 4, 11));
}
/** 投影幻灯片：标题、要点和一张示意图 */
export function slide(g: G, W: number, H: number, lines: string[]) {
  g.fillStyle = '#fdfdfb'; g.fillRect(0, 0, W, H); g.fillStyle = '#1f4f96'; g.fillRect(0, 0, W, H * 0.17); g.fillStyle = '#c33a3a'; g.fillRect(0, H * 0.17, W, 8); const fit = (s: string, px: number, max: number, wt = 600) => { g.font = `${wt} ${px}px ${FONT}`; const w = g.measureText(s).width; return `${wt} ${w > max ? Math.floor((px * max) / w) : px}px ${FONT}`; };
  text(g, lines[0] ?? '', 44, H * 0.09, fit(lines[0] ?? '', 62, W - 90, 700), '#fff', 'left'); lines.slice(1, 3).forEach((s, i) => { const y = H * (0.3 + i * 0.12); g.fillStyle = '#c33a3a'; g.fillRect(48, y - 8, 16, 16); text(g, s, 84, y, fit(s, 40, W - 130), '#26303c', 'left'); });
  const x0 = W * 0.2, y0 = H * 0.9, w = W * 0.6, h = H * 0.38, n = [...(lines[0] ?? '')].reduce((a, c) => a + c.charCodeAt(0), 0); g.strokeStyle = '#4a5563'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0 - h); g.lineTo(x0, y0); g.lineTo(x0 + w, y0); g.stroke();
  if (n % 2) [0, 1].forEach((k) => { g.strokeStyle = ['#2f6fc4', '#d9822b'][k]; g.lineWidth = 6; g.beginPath(); for (let i = 0; i <= 60; i++) { const t = i / 60, v = 0.5 + 0.36 * Math.sin(t * (4 + (n % 5)) + k * 1.4) * (1 - t * 0.5 * k); g[i ? 'lineTo' : 'moveTo'](x0 + t * w, y0 - v * h); } g.stroke(); });
  else for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#d9822b' : '#2f6fc4'; const v = 0.3 + 0.6 * Math.abs(Math.sin(n + i * 1.9)); g.fillRect(x0 + w * (0.05 + i * 0.16), y0 - v * h, w * 0.1, v * h - 2); }
  text(g, '广东工业大学', W - 30, H * 0.96, `500 24px ${FONT}`, '#8a93a0', 'right');
}
const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
/** 红字电子钟 */
export function ledClock(g: G, W: number, H: number, min: number) {
  g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, W, H); g.fillStyle = '#17171a'; g.fillRect(6, 6, W - 12, H - 12); const h = Math.floor(min / 60) % 24, m = min % 60, d = [Math.floor(h / 10), h % 10, Math.floor(m / 10), m % 10], w = W * 0.13, t = H * 0.6, y = (H - t) / 2, b = 9;
  const seg = (x: number, on: string) => { const R: Record<string, number[]> = { a: [x, y, w, b], b: [x + w - b, y, b, t / 2], c: [x + w - b, y + t / 2, b, t / 2], d: [x, y + t - b, w, b], e: [x, y + t / 2, b, t / 2], f: [x, y, b, t / 2], g: [x, y + t / 2 - b / 2, w, b] }; for (const k of 'abcdefg') { g.fillStyle = on.includes(k) ? '#ff3328' : '#2a1213'; g.fillRect(...(R[k] as [number, number, number, number])); } };
  [0.1, 0.27, 0.55, 0.72].forEach((x, i) => seg(W * x + W * 0.015, SEG[d[i]])); g.fillStyle = '#ff3328'; g.fillRect(W * 0.485, y + t * 0.25, b + 2, b + 2); g.fillRect(W * 0.485, y + t * 0.68, b + 2, b + 2);
}
/** 前墙的吸音孔板与两张告示 */
export function notices(g: G, W: number, H: number) {
  g.fillStyle = '#f3f3f0'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(70,75,80,.45)'; for (let x = 8; x < W; x += 14) for (let y = 8; y < H; y += 14) g.fillRect(x, y, 4, 4);
  ['教室使用须知', '多媒体操作指引'].forEach((s, i) => { const x = W * (0.12 + i * 0.44), y = H * 0.12, w = W * 0.32, h = H * 0.76; g.fillStyle = '#aeb4b8'; g.fillRect(x - 7, y - 7, w + 14, h + 14); g.fillStyle = '#fbfbf9'; g.fillRect(x, y, w, h); text(g, s, x + w / 2, y + 34, `600 23px ${FONT}`, '#333'); g.fillStyle = '#b9bdc2'; for (let k = 0; k < 11; k++) g.fillRect(x + 16, y + 68 + k * 24, (w - 32) * (k % 4 === 3 ? 0.55 : 1), 7); });
}

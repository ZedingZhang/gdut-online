// 图书馆与饭堂的平面图案：天花板、墙砖、菜牌、海报。文字和图形都是自行绘制。
import { FONT } from '../engine/textures';
import { makeRng } from '../util/math';
type G = CanvasRenderingContext2D;
const text = (g: G, s: string, x: number, y: number, size: number, fill: string, weight = 600, align: CanvasTextAlign = 'center') => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = fill; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };

/** 一块 60 厘米矿棉板，四边是龙骨 */
export function ceilingPanel(g: G, S: number) {
  g.fillStyle = '#f1f0eb'; g.fillRect(0, 0, S, S); const r = makeRng(5);
  for (let i = 0; i < 620; i++) { g.fillStyle = `rgba(110,108,98,${.08 + r() * .2})`; const q = .5 + r() * 1.5; g.fillRect(r() * S, r() * S, q * 1.6, q); }
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, S, 5); g.fillRect(0, 0, 5, S); g.fillStyle = 'rgba(70,70,64,.42)'; g.fillRect(5, 5, S, 1.6); g.fillRect(5, 5, 1.6, S);
}
/** 一块带高光边的釉面砖 */
export function wallTile(g: G, S: number) {
  g.fillStyle = '#b9b4a8'; g.fillRect(0, 0, S, S); const n = 4, w = S / n, r = makeRng(9);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 238 + Math.floor(r() * 14); g.fillStyle = `rgb(${v},${v - 2},${v - 7})`; g.fillRect(i * w + 1.5, j * w + 1.5, w - 3, w - 3); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(i * w + 2, j * w + 2, w - 4, 1.6); g.fillStyle = 'rgba(90,84,70,.14)'; g.fillRect(i * w + 2, j * w + w - 4, w - 4, 2); }
}
/** 档口背后的菜牌：左边菜品图，右边菜名和价格 */
export function menuBoard(g: G, W: number, H: number, foods: { name: string; price: number }[], accent: string, k: number) {
  g.fillStyle = '#23201d'; g.fillRect(0, 0, W, H); g.fillStyle = accent; g.fillRect(0, 0, W, 12); const n = foods.length, w = W / n, r = makeRng(80 + k);
  foods.forEach((f, i) => {
    const x = i * w, cx = x + w / 2, cy = H * .37, R = Math.min(w * .3, H * .27); g.fillStyle = i % 2 ? '#2d2925' : '#28241f'; g.fillRect(x, 12, w, H);
    g.fillStyle = '#f3efe6'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.fillStyle = '#d9d2c2'; g.beginPath(); g.arc(cx, cy, R * .84, 0, 7); g.fill();
    const pal = [['#a94d25', '#d99042', '#6f8f3c', '#f2e4bd'], ['#7d3320', '#c06a35', '#e6d6ab', '#4d7a35'], ['#e2b04a', '#c4452b', '#f1e6c6', '#58803a'], ['#8d3a1c', '#efe3c4', '#5d8a3e', '#d87f35']][(i + k) % 4];
    g.save(); g.beginPath(); g.arc(cx, cy, R * .8, 0, 7); g.clip();
    for (let q = 0; q < 130; q++) { const a = r() * 6.3, d = R * .8 * Math.sqrt(r()); g.fillStyle = pal[Math.floor(r() * 4)]; g.beginPath(); g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 5 + r() * 11, 4 + r() * 6, r() * 3, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d - 3, 5, 2); }
    g.restore(); text(g, f.name, cx, H * .745, Math.min(H * .14, w / f.name.length * .84), '#fbf5e6'); text(g, `¥${f.price}`, cx, H * .9, H * .13, '#ffc65c', 700);
  });
}
const POSTERS = [['光盘行动', '吃多少 打多少', '#d9502e', '#fff4df'], ['食品安全', '生熟分开 餐具消毒', '#2e7d62', '#f2f7ee'], ['排队取餐', '先刷卡 后取餐', '#2b5f93', '#eef4f8'], ['膳食均衡', '谷物 蔬菜 蛋白质', '#c98a22', '#fdf6e4'],
  ['保持安静', '手机请调静音', '#34506b', '#f3f1ea'], ['文明阅览', '离座带走随身物品', '#6b4f3a', '#f6f0e4'], ['新书推荐', '本月上架', '#8a3b34', '#f8f1e6'], ['借阅须知', '凭校园卡借还', '#3f6a55', '#f1f4ec']];
/** 竖版招贴：上半是简单图形，下半是标题 */
export function poster(g: G, W: number, H: number, k: number) {
  const [a, b, c, bg] = POSTERS[k]; g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = c; g.fillRect(0, 0, W, H * .56); const cx = W / 2, cy = H * .29, R = W * .27;
  g.strokeStyle = g.fillStyle = bg; g.lineWidth = W * .022; g.lineCap = g.lineJoin = 'round';
  const line = (...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(cx + p[i] * R, cy + p[i + 1] * R); g.stroke(); }, ring = (q: number) => { g.beginPath(); g.arc(cx, cy, R * q, 0, 7); g.stroke(); };
  if (k === 0) { ring(1); ring(.68); line(-1.35, -.9, -1.35, .9); line(1.3, -.9, 1.3, .9); } else if (k === 1) { line(0, -1, .85, -.62, .85, .1, .5, .7, 0, 1, -.5, .7, -.85, .1, -.85, -.62, 0, -1); line(-.38, .02, -.08, .34, .44, -.34); } else if (k === 2) { for (const x of [-.8, 0, .8]) { g.beginPath(); g.arc(cx + x * R, cy - R * .55, R * .22, 0, 7); g.fill(); line(x - .26, .8, x - .26, 0, x + .26, 0, x + .26, .8); } } else if (k === 3) { ring(1); line(0, 0, 0, -1); line(0, 0, .87, .5); line(0, 0, -.87, .5); }
  else if (k === 4) { ring(1); line(-.7, -.7, .7, .7); line(-.3, -.25, -.3, .25, 0, .25, .3, .6, .3, -.6, 0, -.25, -.3, -.25); } else { for (const s of [-1, 1]) line(0, -.6, s * .5, -.8, s * 1.1, -.62, s * 1.1, .62, s * .5, .44, 0, .64, 0, -.6); if (k > 5) for (const s of [-1, 1]) for (const y of [-.3, 0]) line(s * .3, y - .05, s * .8, y - .02); }
  text(g, a, cx, H * .69, W * .15, c, 700); text(g, b, cx, H * .81, W * .066, '#4a4a46', 500); g.fillStyle = c; g.fillRect(cx - W * .07, H * .885, W * .14, 4);
}

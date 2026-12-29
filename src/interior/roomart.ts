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
/** 图书馆的方格吊顶：0.6 米见方，每块压出 6×6 个长圆孔 */
export function gridCeiling(g: G, S: number) {
  g.fillStyle = '#f0eee8'; g.fillRect(0, 0, S, S); const n = 6, w = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = i * w, y = j * w; g.fillStyle = '#fffefa'; g.fillRect(x + w * .1, y + w * .12, w * .8, w * .76); g.fillStyle = '#8f8d86'; g.fillRect(x + w * .17, y + w * .24, w * .66, w * .48); g.fillStyle = '#b9b7af'; g.fillRect(x + w * .17, y + w * .5, w * .66, w * .22); }
  g.fillStyle = 'rgba(90,88,80,.35)'; g.fillRect(0, 0, S, 1.5); g.fillRect(0, 0, 1.5, S);
}
/** 图书馆的地面：米白与中灰两色长砖一行隔一行，行宽 0.6 米，整幅 2.4 米 */
export function stripeFloor(g: G, S: number) {
  const r = makeRng(31), n = 4, w = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < 2; i++) {
    const v = (r() - .5) * 7, [a, b, c] = j % 2 ? [160, 157, 152] : [215, 211, 201], x = i * S / 2 + (j % 2) * S / 4; g.fillStyle = `rgb(${a + v},${b + v},${c + v})`; g.fillRect(x, j * w, S / 2, w); g.fillRect(x - S, j * w, S / 2, w);
    for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(${r() < .5 ? '255,255,252' : '84,86,90'},${.02 + r() * .055})`; g.fillRect(x - S * (r() < .5 ? 1 : 0) + r() * S / 2, j * w + r() * w, 14 + r() * 90, .6 + r() * 1.7); }
    g.fillStyle = 'rgba(84,82,78,.4)'; g.fillRect(x, j * w, 1.2, w);
  }
  g.fillStyle = 'rgba(84,82,78,.4)'; for (let j = 0; j < n; j++) g.fillRect(0, j * w, S, 1.2);
}
/** 图书馆的墙柱挂板：宽 2.4 米、高 4.4 米。米白板横缝发暗，腰线以下三道灰带 */
export function cladding(g: G, W: number, H: number) {
  const m = H / 4.4, y = (v: number) => H - v * m, r = makeRng(33); g.fillStyle = '#ece8de'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < .5 ? '255,255,250' : '170,164,150'},${.03 + r() * .06})`; g.fillRect(r() * W, r() * H, 30 + r() * 180, 1 + r() * 2); }
  g.fillStyle = '#9b9da0'; for (const v of [.32, .56, .8]) g.fillRect(0, y(v + .11), W, .11 * m);
  for (const v of [1.12, 1.9, 2.68, 3.46]) { g.fillStyle = '#55544f'; g.fillRect(0, y(v), W, .011 * m); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, y(v) + .011 * m, W, 2); }
  g.fillStyle = 'rgba(120,116,106,.5)'; g.fillRect(0, 0, 1.6, H); g.fillRect(W / 2, 0, 1.6, H); g.fillStyle = '#6a6a68'; g.fillRect(0, y(.06), W, .06 * m);
}
/** 书架侧板上夹着的橙色分类牌 */
export function shelfTag(g: G, S: number, code: string, name: string, lines: string[]) {
  g.fillStyle = '#c3c6c6'; g.fillRect(0, 0, S, S); g.fillStyle = '#ee7d35'; g.fillRect(S * .05, S * .05, S * .9, S * .9); g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.moveTo(S * .05, S * .05); g.lineTo(S * .5, S * .05); g.lineTo(S * .05, S * .7); g.fill();
  g.fillStyle = '#2b1a10'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${S * .13}px ${FONT}`; g.fillText(`${code}　${name}`, S / 2, S * .2, S * .84); g.font = `500 ${S * .085}px ${FONT}`; g.textAlign = 'left'; lines.forEach((s, i) => g.fillText(s, S * .14, S * (.4 + i * .145), S * .76));
}
/** 饭堂的抛光大砖：0.8 米见方，云雾状浅纹，整幅 3.2 米 */
export function polishedFloor(g: G, S: number) {
  const r = makeRng(35), n = 4, w = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = (r() - .5) * 6; g.save(); g.beginPath(); g.rect(i * w, j * w, w, w); g.clip(); g.fillStyle = `rgb(${212 + v},${205 + v},${194 + v})`; g.fillRect(i * w, j * w, w, w);
    for (let k = 0; k < 9; k++) { const x = (i + r()) * w, y = (j + r()) * w, q = w * (.18 + r() * .4), c = g.createRadialGradient(x, y, 0, x, y, q), t = r() < .5 ? '240,234,224' : '176,168,156'; c.addColorStop(0, `rgba(${t},.3)`); c.addColorStop(1, `rgba(${t},0)`); g.fillStyle = c; g.fillRect(x - q, y - q, q * 2, q * 2); }
    g.restore(); g.strokeStyle = 'rgba(140,130,116,.55)'; g.lineWidth = 1; g.strokeRect(i * w, j * w, w, w);
  }
}
/** 档口招牌：深色底板、发光字，左侧一枚色块店标 */
export function stallSign(g: G, W: number, H: number, name: string, accent: string) {
  g.fillStyle = '#2a2220'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,235,205,.05)'; for (let i = 0; i < 40; i++) g.fillRect(i * W / 40, 0, W / 80, H);
  const a = H * .3, x = W / 2 - H * 2.1; g.fillStyle = accent; g.beginPath(); g.arc(x, H / 2, a, 0, 7); g.fill(); g.strokeStyle = '#fff4de'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#fffaf0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${H * .34}px ${FONT}`; g.fillText(name[0], x, H * .52); g.font = `700 ${H * .56}px ${FONT}`; g.shadowColor = '#ffe9c4'; g.shadowBlur = 16; g.fillText(name.split('').join(' '), W / 2 + H * .35, H * .53); g.shadowBlur = 0;
}
/** 档口之间的竖向灯箱 */
export function lightBox(g: G, W: number, H: number) {
  const c = g.createLinearGradient(0, 0, 0, H); c.addColorStop(0, '#bfe9ee'); c.addColorStop(1, '#8fd0da'); g.fillStyle = c; g.fillRect(0, 0, W, H); g.fillStyle = '#1c5a66'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${W * .42}px ${FONT}`; '明厨亮灶'.split('').forEach((s, i) => g.fillText(s, W / 2, H * (.2 + i * .19)));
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

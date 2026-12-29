// 饭堂和图书馆的标识图集：每间房一张画布，所有标牌、屏幕和封面合并成一次绘制。文字与图形均为自行绘制。
import { FONT } from '../engine/textures';
import { makeRng } from '../util/math';
import type { Cells } from './fit';
type G = CanvasRenderingContext2D;
export const HALL_ART = 1024;
const KAI = `"KaiTi","STKaiti",${FONT}`;

export const CANTEEN_CELLS: Cells = {
  wash: [0, 0, 512, 96], tray: [512, 0, 512, 96], soup: [0, 96, 512, 96], drink: [512, 96, 512, 96], back: [0, 192, 512, 96], slop: [512, 192, 512, 96],
  exit: [0, 288, 384, 96], queue: [384, 288, 640, 96], slogan: [0, 384, 1024, 160], save: [0, 544, 256, 384], menu: [256, 544, 512, 288], hygiene: [768, 544, 256, 384],
};
for (let i = 0; i < 8; i++) CANTEEN_CELLS['tag' + i] = [256 + 128 * (i % 4), 832 + 64 * Math.floor(i / 4), 128, 64];
export const LIBRARY_CELLS: Cells = {
  borrow: [0, 0, 512, 96], opac: [512, 0, 512, 96], newbook: [0, 96, 512, 96], mags: [512, 96, 512, 96], exit: [0, 192, 384, 96], areaA: [384, 192, 640, 96],
  areaB: [0, 288, 640, 96], borrowUI: [640, 288, 384, 288], opacUI: [640, 576, 384, 240], giveback: [640, 816, 384, 96],
};
export const COVERS = 15, PLATES = 36;
for (let i = 0; i < COVERS; i++) LIBRARY_CELLS['cover' + i] = [128 * (i % 5), 384 + 176 * Math.floor(i / 5), 128, 176];
for (let i = 0; i < PLATES; i++) LIBRARY_CELLS['seat' + i] = [64 * (i % 16), 912 + 28 * Math.floor(i / 16), 64, 28];

const text = (g: G, s: string, x: number, y: number, size: number, fill: string, weight = 600, align: CanvasTextAlign = 'center', font = FONT) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = fill; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
const panel = (g: G, [x, y, w, h]: number[], fill: string) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
/** 门头牌：底色、主字、小号英文 */
const board = (g: G, c: number[], bg: string, zh: string, en: string, ink = '#ffffff') => { panel(g, c, bg); const [x, y, w, h] = c; text(g, zh, x + w / 2, y + h * .4, h * .46, ink, 700); text(g, en, x + w / 2, y + h * .8, h * .18, ink, 500); };
function exit(g: G, c: number[]) {
  panel(g, c, '#0d7a46'); const [x, y] = c; g.strokeStyle = g.fillStyle = '#eafff2'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.arc(x + 58, y + 22, 8, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + 54, y + 38); g.lineTo(x + 46, y + 60); g.lineTo(x + 62, y + 70); g.lineTo(x + 58, y + 86); g.moveTo(x + 46, y + 60); g.lineTo(x + 34, y + 76); g.lineTo(x + 22, y + 74); g.moveTo(x + 36, y + 50); g.lineTo(x + 50, y + 40); g.lineTo(x + 70, y + 52); g.stroke();
  g.strokeRect(x + 82, y + 14, 34, 70); text(g, '安全出口', x + 240, y + 38, 44, '#eafff2', 700); text(g, 'EXIT', x + 240, y + 76, 22, '#eafff2', 600);
}

export function canteenArt(g: G) {
  const C = CANTEEN_CELLS, r = makeRng(12); panel(g, [0, 0, HALL_ART, HALL_ART], '#f4f1e8');
  board(g, C.wash, '#2f7f8d', '洗 手 处', 'WASH YOUR HANDS'); board(g, C.tray, '#c2682e', '餐 具 自 取', 'TRAYS & CUTLERY'); board(g, C.soup, '#a8402f', '例 汤 · 免 费', 'SOUP OF THE DAY'); board(g, C.drink, '#23588c', '冰 鲜 饮 品', 'COLD DRINKS');
  board(g, C.back, '#285e5f', '餐 盘 回 收', 'TRAY RETURN'); board(g, C.slop, '#4a5257', '残 渣 倒 此', 'FOOD WASTE'); exit(g, C.exit);
  { const [x, y, w, h] = C.queue; panel(g, C.queue, '#e2b13a'); g.fillStyle = '#2f2a20'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + 24 + i * 22, y + h - 18); g.lineTo(x + 38 + i * 22, y + h / 2); g.lineTo(x + 24 + i * 22, y + 18); g.lineTo(x + 34 + i * 22, y + 18); g.lineTo(x + 48 + i * 22, y + h / 2); g.lineTo(x + 34 + i * 22, y + h - 18); g.fill(); } text(g, '请 在 此 排 队', x + w * .58, y + h * .52, 52, '#2f2a20', 700);
    for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(150,140,120,${r() * .35})`; g.fillRect(x + r() * w, y + r() * h, 2 + r() * 12, 1 + r() * 2); } }
  { const [x, y, w, h] = C.slogan; panel(g, C.slogan, '#7b4c2d'); for (let i = 0; i < 260; i++) { g.fillStyle = r() < .5 ? `rgba(50,24,8,${.05 + r() * .12})` : `rgba(230,180,120,${.03 + r() * .07})`; g.fillRect(x + r() * w * .8, y + r() * h, 80 + r() * 360, 1 + r() * 1.6); } g.strokeStyle = 'rgba(240,214,170,.65)'; g.lineWidth = 3; g.strokeRect(x + 14, y + 14, w - 28, h - 28);
    text(g, '一粥一饭　当思来处不易', x + w / 2, y + h * .47, 72, '#f6e3bd', 700, 'center', KAI); text(g, '半丝半缕　恒念物力维艰', x + w / 2, y + h * .81, 24, '#e2c697', 500, 'center', KAI); }
  const card = (c: number[], bg: string, title: string, lines: string[]) => { const [x, y, w, h] = c; panel(g, c, '#fbf8ef'); panel(g, [x, y, w, h * .3], bg); text(g, title, x + w / 2, y + h * .16, 42, '#fff8e8', 700); lines.forEach((s, i) => text(g, s, x + w / 2, y + h * (.42 + i * .13), 25, '#4b463c', 500)); panel(g, [x + w * .3, y + h - 24, w * .4, 5], bg); };
  card(C.save, '#c4532f', '光盘行动', ['按需取餐', '少量多次', '不够再添', '不剩不倒']); card(C.hygiene, '#2f7d62', '用餐须知', ['饭前请洗手', '先刷卡后取餐', '餐后送回餐盘', '保管随身物品']);
  { const [x, y, w, h] = C.menu; panel(g, C.menu, '#12222e'); panel(g, [x, y, w, 46], '#1f6f78'); text(g, '今日食材公示', x + 20, y + 24, 27, '#ffffff', 700, 'left'); text(g, '明厨亮灶', x + w - 20, y + 24, 21, '#bfe9e2', 500, 'right');
    ['菜心　番禺农场', '猪肉　检疫合格', '鸡蛋　当日配送', '大米　增城丝苗'].forEach((s, i) => { panel(g, [x + 18, y + 64 + i * 44, 270, 36], i % 2 ? '#1a3040' : '#1e3749'); text(g, s, x + 32, y + 83 + i * 44, 21, '#e6eef0', 500, 'left'); });
    [['米饭', .8], ['蔬菜', .95], ['肉蛋', .6], ['油盐', .3]].forEach(([s, v], i) => { const u = x + 322 + i * 46, t = 140 * (v as number); panel(g, [u, y + 222 - t, 30, t], ['#e0b04a', '#67a853', '#c9603a', '#8a97a0'][i]); text(g, s as string, u + 15, y + 238, 16, '#c8d4d8', 500); }); text(g, '就餐建议：谷薯为主，多吃蔬菜，少油少盐', x + w / 2, y + h - 22, 18, '#9fb6bd', 500); }
  ['时蔬 ¥3', '红烧肉 ¥8', '番茄蛋 ¥5', '麻婆豆腐 ¥4', '土豆丝 ¥3', '咖喱鸡 ¥8', '青椒牛肉 ¥9', '水煮鱼 ¥10'].forEach((s, i) => { const c = C['tag' + i], [a, b] = s.split(' '); panel(g, c, i % 3 ? '#2f8a4e' : '#c23a30'); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2; g.strokeRect(c[0] + 4, c[1] + 4, 120, 56); text(g, a, c[0] + 64, c[1] + 23, a.length > 3 ? 26 : 30, '#ffffff', 700, 'center', KAI); text(g, b.slice(1) + ' 元', c[0] + 64, c[1] + 48, 23, '#ffef9e', 700, 'center', KAI); });
}

const COVER_NAMES = ['材料力学', '岭南建筑', '数据结构', '海洋之书', '机械原理', '设计史', '山水之间', '电路分析', '城市漫步', '微观世界', '科学画刊', '校园月报', '工程师', '摄影志', '南方风物'];
export function libraryArt(g: G) {
  const C = LIBRARY_CELLS, r = makeRng(41); panel(g, [0, 0, HALL_ART, HALL_ART], '#f3efe6');
  board(g, C.borrow, '#1f5c86', '自 助 借 还', 'SELF CHECK-OUT / RETURN'); board(g, C.opac, '#38586a', '馆 藏 检 索', 'CATALOGUE SEARCH'); board(g, C.newbook, '#8a3f34', '新 书 推 荐', 'NEW ARRIVALS'); board(g, C.mags, '#5f6b3d', '报 刊 阅 览', 'MAGAZINES'); exit(g, C.exit);
  board(g, C.areaA, '#24405a', '自 习 区　保持安静', 'READING AREA'); board(g, C.areaB, '#24405a', '藏 书 区　T / O / I / K', 'BOOK STACKS'); board(g, C.giveback, '#2f7d62', '还 书 口', 'RETURN');
  { const [x, y, w, h] = C.borrowUI; panel(g, C.borrowUI, '#e9f1f5'); panel(g, [x, y, w, 52], '#1f5c86'); text(g, '自助借还系统', x + w / 2, y + 27, 27, '#fff', 700); [['借 书', '#2c84b8'], ['还 书', '#3a9a70'], ['续 借', '#d08a30'], ['查 询', '#7a6aa8']].forEach(([s, c], i) => { const u = x + 22 + (i % 2) * 176, v = y + 70 + Math.floor(i / 2) * 84; panel(g, [u, v, 164, 72], c); text(g, s, u + 82, v + 37, 32, '#fff', 700); }); text(g, '请将校园卡放在感应区', x + w / 2, y + h - 24, 20, '#4a5c68', 500); }
  { const [x, y, w, h] = C.opacUI; panel(g, C.opacUI, '#f7f9fa'); panel(g, [x, y, w, 34], '#38586a'); text(g, '馆藏目录', x + 16, y + 18, 20, '#fff', 700, 'left'); g.strokeStyle = '#7f929d'; g.lineWidth = 2; g.strokeRect(x + 40, y + 50, w - 130, 32); text(g, '结构力学', x + 52, y + 67, 19, '#33424c', 500, 'left'); panel(g, [x + w - 84, y + 50, 56, 32], '#2c84b8'); text(g, '检索', x + w - 56, y + 67, 18, '#fff', 600);
    for (let i = 0; i < 4; i++) { panel(g, [x + 20, y + 98 + i * 34, w - 40, 28], i % 2 ? '#eef3f5' : '#e2eaee'); panel(g, [x + 28, y + 103 + i * 34, 14, 18], ['#8a3f34', '#1f5c86', '#5f6b3d', '#a87a34'][i]); text(g, `结构力学（第${i + 2}版）`, x + 52, y + 113 + i * 34, 16, '#33424c', 500, 'left'); text(g, i % 3 ? '可借 2' : '已借出', x + w - 32, y + 113 + i * 34, 15, i % 3 ? '#2f7d62' : '#b0483a', 600, 'right'); } void h; }
  for (let i = 0; i < COVERS; i++) {
    const [x, y, w, h] = C['cover' + i], h0 = (i * 67 + 18) % 360, mag = i > 9, dark = `hsl(${h0},${26 + r() * 22}%,${26 + r() * 10}%)`, lite = `hsl(${(h0 + 40) % 360},${34 + r() * 20}%,${64 + r() * 14}%)`; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    panel(g, [x, y, w, h], i % 3 ? dark : '#efe9dc'); g.fillStyle = lite;
    if (i % 4 === 0) for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(x + r() * w, y + h); g.lineTo(x + r() * w, y + h * (.35 + r() * .3)); g.lineTo(x + r() * w, y + h); g.fill(); } else if (i % 4 === 1) for (let k = 0; k < 5; k++) { g.globalAlpha = .55; g.beginPath(); g.arc(x + r() * w, y + h * (.45 + r() * .5), 14 + r() * 26, 0, 7); g.fill(); } else if (i % 4 === 2) for (let k = 0; k < 7; k++) g.fillRect(x + 12 + k * 15, y + h * (.5 + .3 * r()), 9, h); else { g.fillRect(x, y + h * .46, w, h * .34); g.fillStyle = dark; g.beginPath(); g.moveTo(x, y + h * .8); g.lineTo(x + w * .35, y + h * .55); g.lineTo(x + w * .6, y + h * .72); g.lineTo(x + w * .8, y + h * .6); g.lineTo(x + w, y + h * .8); g.fill(); }
    g.globalAlpha = 1; const ink = i % 3 ? '#f8f3e6' : '#33302b'; text(g, COVER_NAMES[i], x + w / 2, y + (mag ? 26 : 40), COVER_NAMES[i].length > 3 ? 27 : 33, ink, 700, 'center', mag ? FONT : KAI); panel(g, [x + w * .3, y + (mag ? 46 : 62), w * .4, 2], ink); g.restore();
  }
  for (let i = 0; i < PLATES; i++) { const c = C['seat' + i]; panel(g, c, '#24405a'); text(g, `A${String(i + 1).padStart(2, '0')}`, c[0] + 32, c[1] + 15, 20, '#fff', 700); }
}

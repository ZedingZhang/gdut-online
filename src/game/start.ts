// 标题界面与新生信息登记（捏人）。
import type { Game } from './game';
import type { Look } from '../actors/humanoid';
import { MAJORS, WEEKDAYS, type MajorId } from './data';
import { GameState, hhmm, newSave, weekOf, weekday } from './state';
import { el, esc } from '../ui/ui';
import { vistas } from './vistas';

export const CREDIT = '地图数据 © OpenStreetMap 贡献者，按 ODbL 许可使用';
export const DEFAULT_LOOK: Look = { skin: 0xf3cfb3, hair: 0x17130f, hairStyle: 0, top: 'tee', topCol: 0xf4f4f0, topCol2: 0x9e1626, bottom: 'pants', botCol: 0x2b3140, shoe: 0xf2f2f0, bag: 0x9c1c2c, glasses: false, height: 1, slim: 1 };

export async function title(g: Game): Promise<void> {
  for (;;) {
    if (!g.titleCam) g.showVista(g.vista);
    const d = GameState.load();
    const info = d ? `${d.name} · ${d.day ? `第 ${weekOf(d.day)} 周 ${WEEKDAYS[weekday(d.day)]}` : '报到日'} ${hhmm(d.hour)}` : null;
    const r = await g.ui.title(info,CREDIT,delta => {
      if (delta) g.showVista(g.vista+delta);
      const v = vistas[g.vista];
      return { name:v.name, time:hhmm(v.hour) };
    });
    if (r === 'settings') { await new Promise<void>((res) => g.places.settings(res)); continue; } if (r === 'load' && d) { await g.ui.fade('', () => g.begin(d, false)); return; } if (d && !(await g.ui.confirm('重新开始？', `现有进度（${info}）会在新游戏第一次保存时被覆盖。`, '重新开始', '取消'))) continue; const s = await register(g); if (s) { await g.ui.fade('报到日 · 上午', () => g.begin(s, true), 500); return; }
  }
}
function register(g: Game) {
  return new Promise<ReturnType<typeof newSave> | null>((res) => {
    const look: Look = { ...DEFAULT_LOOK }; let major: MajorId = 'cs', dorm = '东区五栋', out: ReturnType<typeof newSave> | null = null; g.titleCam = false;
    g.world.sky.setWeather('sunny');
    g.world.welcome?.setOpen(true);
    g.player.human.group.visible = true;
    g.player.place(342, 0, 466, 0.15);
    g.titleHour = 9.4;
    g.crowd.populate(342,466,g.titleHour,0,false); const cam = g.engine.camera; cam.fov = 40; cam.updateProjectionMatrix();
    const place = () => { cam.position.set(341.7, 1.35, 470.2); cam.lookAt(341.05, 0.96, 466); }; place(); const b = el('div', 'body'), f = el('div', 'make'); b.append(f); const redraw = () => g.setLook(look);
    const row = (n: string, e: HTMLElement) => { f.append(el('span', '', n), e); }, name = el('input'); name.type = 'text'; name.maxLength = 8; name.placeholder = '工大新生'; row('姓名', name);
    const seg = <T extends string | number>(opts: [T, string][], cur: () => T, set: (v: T) => void) => { const s = el('div', 'seg'); s.style.width = 'fit-content'; for (const [v, t] of opts) { const k = el('button', cur() === v ? 'on' : '', esc(t)); k.onclick = () => { set(v); s.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === k)); redraw(); }; s.append(k); } return s; };
    const sw = (cols: number[], cur: () => number, set: (v: number) => void) => { const s = el('div', 'sw'); for (const c of cols) { const k = el('button', cur() === c ? 'on' : ''); k.style.background = '#' + c.toString(16).padStart(6, '0'); k.title = '颜色'; k.onclick = () => { set(c); s.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === k)); redraw(); }; s.append(k); } return s; };
    row('专业', seg<MajorId>((Object.keys(MAJORS) as MajorId[]).map((k) => [k, { cs: '计算机', me: '机械', ee: '电气' }[k]]), () => major, (v) => { major = v; })); row('宿舍', seg<string>([['东区五栋', '东区五栋'], ['西六栋', '西区六栋']], () => dorm, (v) => { dorm = v; })); row('身形', seg<number>([[1, '高一点'], [0.92, '小巧']], () => look.slim, (v) => { look.slim = v; look.height = v < 1 ? 0.95 : 1; }));
    row('发型', seg<number>([[0, '碎发'], [1, '寸头'], [2, '中长'], [3, '马尾'], [4, '丸子头']], () => look.hairStyle, (v) => { look.hairStyle = v as Look['hairStyle']; })); row('发色', sw([0x17130f, 0x3a261a, 0x6b4426, 0x8a3324, 0x47526b], () => look.hair, (v) => { look.hair = v; })); row('肤色', sw([0xf6d8c0, 0xf3cfb3, 0xe2b08c, 0xd49f7a, 0xa8754f], () => look.skin, (v) => { look.skin = v; }));
    row('上衣', seg<Look['top']>([['tee', 'T 恤'], ['hoodie', '卫衣'], ['shirt', '衬衫']], () => look.top, (v) => { look.top = v; })); row('颜色', sw([0xf4f4f0, 0x26282c, 0x9e1626, 0x35608f, 0x6fa58c, 0xe6b84d], () => look.topCol, (v) => { look.topCol = v; })); row('下装', seg<Look['bottom']>([['pants', '长裤'], ['shorts', '短裤'], ['skirt', '裙子']], () => look.bottom, (v) => { look.bottom = v; })); row('颜色', sw([0x2b3140, 0x1e1f23, 0x4d5c75, 0x8b8577, 0x9e1626], () => look.botCol, (v) => { look.botCol = v; })); row('眼镜', seg<string>([['0', '不戴'], ['1', '戴']], () => (look.glasses ? '1' : '0'), (v) => { look.glasses = v === '1'; }));
    const foot = el('footer'), go = el('button', 'btn p', '入学'); foot.append(go); const close = g.ui.window('新生信息登记', '广东工业大学', b, { small: true, footer: foot, onClose: () => { cam.fov = g.cam.fov; cam.updateProjectionMatrix(); res(out); } }), win = b.closest('.veil') as HTMLElement; win.style.placeItems = 'center start'; win.style.paddingLeft = '6vw'; win.style.background = 'linear-gradient(90deg,rgba(14,16,20,.55),transparent 62%)'; win.onmousedown = null; go.onclick = () => { out = newSave(name.value.trim() || '工大新生', look, major, dorm); close(); };
  });
}

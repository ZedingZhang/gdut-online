// 任务与固定人物。任务进度存成一个数字：第几步；DONE 表示完成。
import type { Game } from './game';
import { CATS, SPOTS } from './data';
import { hhmm } from './state';
import { randomLook, type Look } from '../actors/humanoid';
import { makeRng } from '../util/math';

export const DONE = 99;
type V3 = [number, number, number];
export interface Step { text: (g: Game) => string; at?: (g: Game) => V3 | null; /** 满足后自动进入下一步 */ when?: (g: Game) => boolean }
export interface Quest { id: string; title: string; brief: string; steps: Step[]; done: (g: Game) => void }
const door = (g: Game, name: string): V3 => { const d = g.campus.building(name).doors[0]; return [d.x + d.nx * 1.4, d.y, d.z + d.nz * 1.4]; };
const npc = (id: string) => (g: Game): V3 | null => { const n = g.people.find((p) => p.def.id === id); return n ? [n.x, n.y, n.z] : null; };

export const QUESTS: Quest[] = [
  { id: 'enrol', title: '新生报到', brief: '拖着行李站在工大广场，大学生活从今天开始。', steps: [
    { text: () => '和正门的志愿者学姐聊聊', at: npc('senior') },
    { text: () => '到行政楼办理报到', at: (g) => door(g, '行政楼') },
    { text: (g) => g.room?.access ? '到四楼 416 放行李' : `去${g.s.d.dorm}放行李`, at: (g) => door(g, g.s.d.dorm) },
    { text: () => '去饭堂吃大学第一顿饭', at: (g) => door(g, g.s.d.dorm.startsWith('西') ? '广工西三食堂' : '第二饭堂') },
    { text: () => '按 F 举起相机，给图书馆拍张照', at: () => [175, 0, 20], when: (g) => g.s.d.spots.includes('library') },
    { text: () => '回宿舍睡觉，明天有早八', at: (g) => door(g, g.s.d.dorm) },
  ], done: (g) => { g.pay(-120, '新生助学礼包'); g.s.add('mood', 15); g.achieve('enrol'); g.startQuest('first'); } },
  { id: 'first', title: '第一节课', brief: '周一 8:30，高等数学，教学一号楼 312。', steps: [{ text: () => '准时到教学一号楼上高等数学', at: (g) => door(g, '教学一号楼'), when: (g) => g.s.d.marks.length > 0 }], done: (g) => { const m = g.s.d.marks[0]; if (m && m.status !== 'absent') { g.s.xp('know', 6); g.ui.toast('你已经会看课表了。手机（Tab）里有整周安排', 'good'); } else g.ui.toast('第一节课就这么错过了……看看手机里的课表吧', 'bad'); } },
  { id: 'parcel', title: '替室友取快递', brief: '大鹏网购的东西到菜鸟驿站了，他说只要你肯跑一趟，奶茶管够。', steps: [
    { text: () => '到菜鸟驿站取包裹（建议骑车）', at: (g) => g.courier }, { text: (g) => g.room?.access ? '把包裹送到四楼 416' : `把包裹送回${g.s.d.dorm}`, at: (g) => door(g, g.s.d.dorm) }], done: (g) => { g.pay(-15, '大鹏的跑腿费'); g.s.xp('social', 14); g.s.add('mood', 8); } },
  { id: 'cats', title: '猫协的委托', brief: '猫协要更新校园猫档案：五只猫，散落在校园各处。', steps: [
    { text: (g) => `找到并摸摸校园猫（${g.s.d.cats.length}/${CATS.length}）`, at: (g) => { let b: V3 | null = null, bd = 1e9; for (const c of g.cats) { if (g.s.d.cats.includes(c.def.id)) continue; const d = Math.hypot(c.cat.group.position.x - g.player.pos.x, c.cat.group.position.z - g.player.pos.z); if (d < bd) { bd = d; const p = c.cat.group.position; b = [p.x, p.y, p.z]; } } return b; }, when: (g) => g.s.d.cats.length >= CATS.length }, { text: () => '回漠阳园告诉阿橘', at: npc('cat') }], done: (g) => { g.s.xp('social', 20); g.s.add('mood', 20); g.s.d.bag.catfood = (g.s.d.bag.catfood ?? 0) + 3; g.ui.toast('获得：猫条 ×3', 'good'); } },
  { id: 'photo', title: '校园十景', brief: '校报摄影部的老周在征集照片，十处景点，一处一张。', steps: [
    { text: (g) => { const n = SPOTS.find((s) => !g.s.d.spots.includes(s.id)); return `拍下校园十景（${g.s.d.spots.length}/${SPOTS.length}）${n ? ` 下一处：${n.name}` : ''}`; }, at: (g) => { const n = SPOTS.find((s) => !g.s.d.spots.includes(s.id)); return n ? [n.x, 0, n.z] : null; }, when: (g) => g.s.d.spots.length >= SPOTS.length }, { text: () => '回图书馆旁找老周交稿', at: npc('photo') }], done: (g) => { g.pay(-150, '校报稿费'); g.s.xp('social', 16); g.s.add('mood', 12); } },
  { id: 'card', title: '失而复得', brief: '小雨的校园卡丢了，她记得最后一次用是在团结湖边。', steps: [
    { text: () => '在团结湖边找到掉落的校园卡', at: (g) => g.cardPos }, { text: () => '把校园卡还给小雨', at: npc('rain') }], done: (g) => { g.s.xp('social', 18); g.s.add('mood', 12); g.s.add('sat', 10); g.ui.toast('小雨塞给你一个蛋挞：饱食 +10', 'good'); } },
  { id: 'hoop', title: '三分赌约', brief: '阿杰不信你一轮能进五个。', steps: [{ text: () => '在任意篮架前投一轮，命中 5 球', at: npc('ball'), when: (g) => g.s.d.bestHoop >= 5 }, { text: () => '去 A 区球场找阿杰', at: npc('ball') }], done: (g) => { g.s.xp('fit', 12); g.s.add('mood', 14); g.pay(-20, '阿杰请的水钱'); } },
];
export const questOf = (id: string) => QUESTS.find((q) => q.id === id)!;

export interface PersonDef { id: string; name: string; look: Partial<Look>; seed: number; x: number; z: number; yaw: number; act: 'move' | 'talk' | 'phone' | 'wave' | 'read'; hours: [number, number]; exact?: boolean; talk: (g: Game) => Promise<void> }
export const lookOf = (d: { look: Partial<Look>; seed: number }): Look => ({ ...randomLook(makeRng(d.seed)), ...d.look });

export const PEOPLE: PersonDef[] = [
  { id: 'senior', name: '林晚', seed: 11, x: 352, z: 455, yaw: 0, act: 'wave', hours: [7, 21], exact: true, look: { hairStyle: 3, top: 'tee', topCol: 0x9e1626, bottom: 'pants', botCol: 0x2b3140, bag: null, glasses: false, height: 0.95, slim: 0.92 }, talk: async (g) => {
    if (g.questStep('enrol') === 0) {
      await g.ui.talk('林晚', [`欢迎来到广工！${g.s.d.name}同学对吧？我是志愿者林晚，比你高两届。`, '从这里往里走是二层连廊，下面走车、上面走人，下雨天从教学楼到工学馆都不用打伞。', '先去行政楼办报到，领了校园卡才能吃饭、进宿舍。它就在广场西边，跟着地上的红色箭头走就行。', '对了，M 是地图，Tab 是手机，课表和任务都在里面。校园挺大的，门口有共享单车，别硬走。']); g.advance('enrol');
    } else { const k = await g.ui.talk('林晚', [g.s.d.enrolled ? '适应得怎么样？有什么想问的？' : '行政楼就在广场西边，先把报到办了吧。'], [{ text: '学校哪里最好看？' }, { text: '怎么拿高绩点？' }, { text: '没事，先走啦' }]); if (k === 0) await g.ui.talk('林晚', ['傍晚的团结湖。站在湖东边往西看，图书馆的倒影会掉进晚霞里。', '还有黄岗，校园西南那座小山，爬上去能看到大半个校区。']); if (k === 1) await g.ui.talk('林晚', ['先别缺勤，到课占四成。随堂测占一半，平时去图书馆多看看书，学识高了还有加成。', '还有，饿着肚子、熬着夜去听课，脑子是转不动的。']); } } },
  { id: 'photo', name: '老周', seed: 23, x: 178, z: 28, yaw: 1.6, act: 'phone', hours: [8, 19], look: { hairStyle: 0, top: 'shirt', topCol: 0x5a6b52, topCol2: 0xeae5d8, glasses: true, bag: 0x222326, height: 1.03 }, talk: async (g) => {
    const s = g.questStep('photo'); if (s === undefined) { const k = await g.ui.talk('老周', ['同学，光线正好，帮个忙？我是校报摄影部的，在征集“校园十景”。', '十个地方，一处一张，按 F 举相机。拍齐了有稿费。'], [{ text: '接了' }, { text: '改天吧' }]); if (k === 0) g.startQuest('photo'); }
    else if (s === 1) { await g.ui.talk('老周', ['我看看……这张湖面的不错，这张黄岗的角度也刁钻。', '全都能用！稿费打你校园卡了，下期头版署你的名字。']); g.advance('photo'); } else if (s === DONE) await g.ui.talk('老周', ['头版反响很好。晚上的图书馆也值得再拍一张，灯亮起来像个灯笼。']); else await g.ui.talk('老周', [`已经拍了 ${g.s.d.spots.length} 处。目标放在画面中间，别离得太远。`]); } },
  { id: 'cat', name: '阿橘', seed: 37, x: -15, z: -613, yaw: 0, act: 'move', hours: [8, 22], look: { hairStyle: 4, top: 'hoodie', topCol: 0xe0a045, topCol2: 0xf4f4f0, bottom: 'skirt', botCol: 0x4d5c75, bag: 0x9aa7b5, height: 0.93, slim: 0.92 }, talk: async (g) => {
    const s = g.questStep('cats'); if (s === undefined) { const k = await g.ui.talk('阿橘', ['嘘——刚才那边有只橘猫。啊，你也喜欢猫吗？', '我们猫协在更新档案，校园里有五只常驻猫，得有人一只只去确认它们都好好的。'], [{ text: '这种好事必须算我一个' }, { text: '我对猫毛过敏' }]); if (k === 0) { g.startQuest('cats'); await g.ui.talk('阿橘', ['太好了！靠近它们慢一点，蹲下来摸。带上猫条的话，它们会更喜欢你。']); } }
    else if (s === 1) { await g.ui.talk('阿橘', ['五只都见到了？！绩点也肯让你摸？它平时连我都躲！', '从今天起你就是猫协荣誉会员了，这些猫条拿着。']); g.advance('cats'); } else if (s === DONE) await g.ui.talk('阿橘', ['会员同志好！今天也请多多摸猫。']); else await g.ui.talk('阿橘', [`档案进度 ${g.s.d.cats.length}/5。图书馆、教学楼、工学馆、一饭、西区，各有一只。`]); } },
  { id: 'rain', name: '小雨', seed: 41, x: 152, z: -92, yaw: 0.6, act: 'move', hours: [9, 20], look: { hairStyle: 2, top: 'tee', topCol: 0xb8c7d8, bottom: 'pants', botCol: 0x4d5c75, bag: 0xd8a24a, glasses: true, height: 0.94, slim: 0.92 }, talk: async (g) => {
    const s = g.questStep('card'); if (s === undefined) { const k = await g.ui.talk('小雨', ['同学，不好意思，你有没有看到一张校园卡？', '我中午在团结湖边喂鱼，回来就发现卡不见了，饭都没法吃……'], [{ text: '我帮你去湖边找找' }, { text: '没看到，抱歉' }]); if (k === 0) g.startQuest('card'); }
    else if (s === 1) { await g.ui.talk('小雨', ['就是这张！太谢谢你了，我还以为要去补办。', '这个蛋挞给你，刚买的，还热着。']); g.advance('card'); } else if (s === DONE) await g.ui.talk('小雨', ['我现在用卡套挂脖子上了，再也不会丢了！']); else await g.ui.talk('小雨', ['应该就在图书馆东南边的湖岸那一带。']); } },
  { id: 'ball', name: '阿杰', seed: 53, x: -92, z: 6, yaw: -1.5, act: 'move', hours: [15, 22.3], look: { hairStyle: 1, top: 'tee', topCol: 0x26282c, bottom: 'shorts', botCol: 0x9c1c2c, bag: null, glasses: false, height: 1.08 }, talk: async (g) => {
    const s = g.questStep('hoop'); if (s === undefined) { const k = await g.ui.talk('阿杰', ['哟，新面孔。会投篮吗？', '走到篮架前按 E，十个球。你要是能进五个，今天的水我请。'], [{ text: '看好了' }, { text: '我只是路过' }]); if (k === 0) g.startQuest('hoop'); }
    else if (s === 1) { await g.ui.talk('阿杰', [`${g.s.d.bestHoop} 个！行，我服。水钱转你了，下次一起打半场。`]); g.advance('hoop'); } else await g.ui.talk('阿杰', [s === DONE ? '院赛差个射手，考虑一下？' : '蓄力条到绿色那段再松手，别急。']); } },
  { id: 'coach', name: '何教练', seed: 61, x: 0, z: 0, yaw: 0, act: 'move', hours: [7, 21], look: { hairStyle: 1, top: 'shirt', topCol: 0x35608f, topCol2: 0xf4f4f0, bottom: 'pants', botCol: 0x26282c, bag: null, glasses: false, height: 1.05 }, talk: (g) => g.play.coach() },
  { id: 'drill', name: '军训教官', seed: 71, x: 0, z: 0, yaw: 0, act: 'move', hours: [8.5, 18], look: { top: 'camo', bottom: 'camo', hairStyle: 1, bag: null, glasses: false, height: 1.06 }, talk: (g) => g.play.instructor() },
];
/** 行政楼办报到 */
export async function enrolDesk(g: Game) { await g.ui.talk('报到处老师', [`${g.s.d.name}，${g.majorName}。录取通知书、身份证……好，没问题。`, `这是你的校园卡，里面有六百元。宿舍在${g.s.d.dorm}，凭卡进门。`, `学校地址是番禺区大学城外环西路 100 号，寄快递别写错。现在是 ${hhmm(g.s.d.hour)}，先去放行李吧。`]); g.s.d.enrolled = true; g.audio.coin(); g.ui.toast('获得：校园卡', 'good'); g.advance('enrol'); }

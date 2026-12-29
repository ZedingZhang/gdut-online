// 各个场所里能做的事：进门、上课、自习、吃饭、睡觉、购物，以及手机和暂停菜单。
import type { Game, Settings } from './game';
import type { Building, Door } from '../world/campus';
import type { Bench } from '../world/props';
import { Room, type RoomKind, type Seat } from '../interior/room';
import { LEAF } from '../interior/eastDorm';
import { Human, buildHumanGeometry, randomLook } from '../actors/humanoid';
import { buildHumanShadow } from '../actors/figure';
import { crowdLooks, seatedLook } from '../actors/crowd';
import { layTables, pastime, type Guest } from '../interior/seatProps';
import { residentProps } from '../interior/residentProps';
import { ACHIEVEMENTS, CANTEENS, CATS, COURSES, GOODS, MAJORS, QUESTIONS, SLOTS, SPOTS, WEEKDAYS, type Food } from './data';
import { DONE, QUESTS, enrolDesk, lookOf } from './quests';
import { GameState, hhmm, weekOf, weekday, type ClassNow } from './state';
import { LECTURES } from './lectures';
import { el, esc } from '../ui/ui';
import { clamp, dampAngle, makeRng, pick, shuffle, smooth } from '../util/math';

const MATES = [{ name: '大鹏', seed: 101, look: { hairStyle: 0, top: 'tee', topCol: 0x35608f, bag: null, glasses: true, height: 1.04 } }, { name: '阿哲', seed: 113, look: { hairStyle: 1, top: 'hoodie', topCol: 0x5a5f86, bag: null, glasses: false, height: 1 } }, { name: '小马', seed: 127, look: { hairStyle: 0, top: 'tee', topCol: 0xe6b84d, bag: null, glasses: false, height: 0.99 } }] as const;
const MATES_F = [{ name: '大鹏', seed: 101, look: { hairStyle: 3, top: 'tee', topCol: 0x35608f, bag: null, glasses: true, height: 0.96, slim: 0.92 } }, { name: '阿哲', seed: 113, look: { hairStyle: 2, top: 'hoodie', topCol: 0x5a5f86, bag: null, glasses: false, height: 0.93, slim: 0.92 } }, { name: '小马', seed: 127, look: { hairStyle: 4, top: 'tee', topCol: 0xe6b84d, bag: null, glasses: false, height: 0.94, slim: 0.92 } }] as const;

// 室友外观固定。进出宿舍时只重置骨骼与坐姿，复用人物网格和简化投影。
type Mate = (typeof MATES | typeof MATES_F)[number];
type Body = ReturnType<typeof buildHumanGeometry>;
const mateModels = new WeakMap<Mate, { body: Body; shadow: Body }>();
function roommate(m: Mate) {
  let model=mateModels.get(m);
  if (!model) {
    const look=lookOf(m);
    model={body:buildHumanGeometry(look), shadow:buildHumanShadow(look)};
    mateModels.set(m,model);
  }
  const h=new Human(model.body,m.look.height);
  h.attachShadow(model.shadow);
  return h;
}

/** 老师与饭堂师傅：不背书包，着装固定，几何体只建一次 */
let staffGeo: { g: ReturnType<typeof buildHumanGeometry>; h: number }[] | null = null;
function staffLooks() { return (staffGeo ??= [0, 1, 2, 3, 4, 5].map((i) => { const rng = makeRng(900 + i * 17), L = { ...randomLook(rng, 0), bag: null }, w = i % 2 === 1; if (i < 4) Object.assign(L, { top: 'shirt', topCol: [0xe9edf2, 0xd8c7c9, 0x8fa9c4, 0xf2ead8][i], bottom: 'pants', botCol: 0x2a2d35, glasses: i !== 1, hairStyle: w ? 2 : 1, hair: i === 2 ? 0x55534f : 0x17130f, height: w ? 0.95 : 1.02, slim: w ? 0.94 : 1 }); else Object.assign(L, { top: 'shirt', topCol: 0xe6e8e6, topCol2: w ? 0x6f2b33 : 0x7a323a, bottom: 'pants', botCol: 0x33373c, hairStyle: 1, kitchen: true, height: w ? 0.94 : 1.01, slim: w ? 0.96 : 1.03 }); return { g: buildHumanGeometry(L), h: L.height }; })); }

export class Places {
  sitting: { seat: Seat; back: [number, number, number, number] } | null = null; private cls: ClassNow | null = null; private prof: Human | null = null; private tray: Food | null = null; private where = ''; private benchT = 0; private benching = false; private seedN = 1;
  constructor(private g: Game) {}
  private carry?: ReturnType<ReturnType<typeof residentProps>['attach']>;
  /** 玩家点好餐后端着餐盘走，坐下时放到桌上；自习时面前摊开笔记本 */
  equip() {
    const h=this.g.player.human;
    if (this.carry) return;
    this.carry=residentProps().attach(h);
    h.dress=() => {
      const meal=!!this.tray && this.g.room?.kind==='canteen', parcel=h.hold===2;
      if (meal && !this.sitting && !parcel) h.hold=3;
      else if (h.hold===3) h.hold=0;
      this.carry!({tray:meal && (!!this.sitting || h.hold===3),phase:'eat',desk:this.sitting?1:0,counter:0});
    };
  }
  private lastPage?: string[];

  /** 玩家有课时由 Lesson 接管。其他时间，住户按所在课节听讲、看板书。 */
  private neighboursClass(room: Room, teacher: Human) {
    const hour=this.g.s.d.hour, venue=room.passage!.venue;
    const slot=SLOTS.find(s=>hour>=s.start && hour<s.end);
    const active=slot && room.life?.people.some(r=>r.place===venue && r.outing?.phase==='class' && r.outing.lecture);
    if (!active) {
      teacher.action='list';
      return;
    }
    const pages=venue==='教学四号楼'?LECTURES.math:LECTURES.linear;
    const page=pages[Math.floor(pages.length*(hour-slot.start)/(slot.end-slot.start))];
    if (page.board!==this.lastPage) {
      this.lastPage=page.board;
      room.board(page.board);
    }
    const beat=Math.sin(hour*112);
    teacher.action=beat>.74?'point':'talk';
    teacher.lookYaw=.41*Math.sin(hour*91);
  }

  update(dt: number) {
    const g = this.g, access = g.room?.access;
    const room=g.room;
    if (room?.passage && room.kind==='class' && this.prof && !this.cls && !g.lesson.here) {
      this.neighboursClass(room,this.prof);
    }
    if (access) {
      const p = g.player, arrived = access.stepDoor(dt, p.pos), t = access.pushProgress;
      // 停步开门时转向门扇。贴门时缩短手臂行程，移动时立即交还朝向控制。
      p.human.doorReach = 0;
      if (t > 0 && p.grounded && Math.abs(p.speed) < .3) {
        const dz = p.pos.z - LEAF.z;
        p.yaw = dampAngle(p.yaw, Math.atan2(-p.pos.x, -dz), 14, dt);
        p.human.doorReach = smooth(0, .23, t) * (1 - smooth(.48, .91, t)) * clamp((dz - .035) / .6);
        p.sync();
      }
      if (arrived && (g.questStep('enrol') === 2 || g.questStep('parcel') === 1)) {
        void g.exec(() => this.arrived());
      }
    }
    if (!this.benching) return; const s = this.g.s; this.benchT += dt; const h = (dt * 12) / 3600; s.add('energy', 34 * h); s.add('mood', 16 * h); if (this.benchT > 1) { this.g.ui.prompt('E', '起身　　T 快进 30 分钟'); if (this.g.input.hit('KeyE') || this.g.input.axis().some((v) => v !== 0)) this.stand(); else if (this.g.input.hit('KeyT')) void this.g.skipTo(s.d.hour + 0.5, 'rest', '发了会儿呆').then(() => s.add('energy', 6)); } }

  // ---------------------------------------------------------------- 门口
  door(b: Building, d: Door): { label: string; run: () => Promise<void> } | null {
    const g = this.g, n = b.name, s = g.s.d, h = s.hour, closed = (a: number, z: number, t: string) => async () => { g.ui.toast(`${t}（开放时间 ${hhmm(a)}–${hhmm(z)}）`, 'bad'); }, open = (a: number, z: number) => h >= a && h < z, card = async () => { await g.ui.talk('', ['需要刷校园卡。先去行政楼办理报到吧。']); };
    if (n === '行政楼') return g.questStep('enrol') === 1 ? { label: '进行政楼办理报到', run: () => enrolDesk(g) } : { label: '行政楼咨询台', run: async () => { if (!s.enrolled) { await g.ui.talk('咨询台', ['新生报到吗？先去广场找穿红衣服的志愿者领一下指引。']); return; } const k = await g.ui.talk('咨询台', ['你好，需要办什么业务？'], [{ text: '绩点怎么算？' }, { text: '几点上课？' }, { text: '没事了' }]); if (k === 0) await g.ui.talk('咨询台', ['每门课按到课四成、随堂测五成、平时积累一成计分。', '绩点等于（分数 − 50）÷ 10，六十分以下记零。每周日早上手机会收到周报。']); if (k === 1) await g.ui.talk('咨询台', [SLOTS.map((q) => `${q.label} ${hhmm(q.start)}–${hhmm(q.end)}`).join('；') + '。', '课前二十五分钟就能进教室，上课超过五分钟算迟到，超过半小时按缺勤。']); } };
    if (b.kind === 'dorm') return n === s.dorm ? { label: `刷卡进${n}`, run: s.enrolled ? () => this.dorm(d) : card } : { label: `${n}`, run: async () => { g.ui.toast('嘀——非本楼住户，请联系宿管。你的宿舍是' + s.dorm); g.audio.bad(); } };
    if (CANTEENS[n]) return { label: `进${n}`, run: !s.enrolled ? card : open(6.5, 23) ? () => this.canteen(n, d) : closed(6.5, 23, '饭堂关门了') };
    if (n === '东区服务中心') return { label: '进东区服务中心购物', run: open(7.5, 23) ? () => this.shop() : closed(7.5, 23, '打烊了') };
    if (n === '图书馆') return { label: '刷卡进图书馆', run: !s.enrolled ? card : open(7, 22.5) ? () => this.room('library', '图书馆 · 阅览区', d, n) : closed(7, 22.5, '图书馆闭馆') };
    if (n === '校医院') return { label: '去校医院看看', run: async () => { const k = await g.ui.talk('校医', ['哪里不舒服？'], [{ text: '有点累，想躺一会儿', note: '¥8 · 1 小时' }, { text: '没事，走错了' }]); if (k === 0 && g.pay(8, '校医院挂号')) { await g.skipTo(s.hour + 1, 'rest', '在观察室休息'); g.s.add('energy', 25); } } };
    if (n === '体育馆') return { label: '进体育馆锻炼', run: open(8, 22) ? async () => { const k = await g.ui.menu('体育馆', '练什么？', [{ name: '羽毛球', note: '1 小时 · 体能 +7 心情 +8 社交 +2', right: '¥6' }, { name: '健身房力量训练', note: '1 小时 · 体能 +10 精力消耗大', right: '¥5' }, { name: '游泳', note: '1 小时 · 体能 +8 心情 +6', right: '¥10' }]); if (k < 0) return; if (s.energy < 20) { g.ui.toast('太累了，练不动', 'bad'); return; } if (!g.pay([6, 5, 10][k], '体育馆')) return; await g.skipTo(s.hour + 1, 'run', ['杀球！挑高！网前！', '再来一组……', '一口气游了二十趟'][k]); g.s.xp('fit', [7, 10, 8][k]); g.s.add('mood', [8, 2, 6][k]); if (!k) g.s.xp('social', 2); } : closed(8, 22, '体育馆没开') };
    if (n === '文化活动中心') return { label: '进文化活动中心参加社团', run: open(12, 22) ? async () => { const k = await g.ui.menu('文化活动中心', '今天有这些社团在活动', [{ name: '吉他社', note: '1.5 小时 · 心情 +16 社交 +5', right: '免费' }, { name: '机器人协会', note: '1.5 小时 · 学识 +7 社交 +4', right: '免费' }, { name: '街舞社', note: '1.5 小时 · 体能 +6 社交 +5 心情 +8', right: '免费' }, { name: '青年志愿者协会', note: '1.5 小时 · 社交 +10 心情 +6', right: '免费' }]); if (k < 0) return; await g.skipTo(s.hour + 1.5, 'normal', ['和弦按到手指疼', '小车终于能循迹了', '跟上节拍，五六七八', '在新生服务站帮了一下午忙'][k]); g.s.add('mood', [16, 3, 8, 6][k]); g.s.xp('social', [5, 4, 5, 10][k]); if (k === 1) g.s.xp('know', 7); if (k === 2) g.s.xp('fit', 6); } : closed(12, 22, '社团还没开始活动') };
    if (n === '大讲堂') return { label: '进大讲堂听讲座', run: open(18.5, 20.5) ? async () => { await g.skipTo(Math.max(s.hour + 1, 20.75), 'study', pick(['讲座：从珠三角的工厂里长出来的创新', '讲座：芯片是怎么造出来的', '讲座：一座大学城的二十年'])); g.s.xp('know', 9); g.s.add('mood', 5); g.ui.toast('听完一场讲座：学识 +9', 'good'); } : closed(18.5, 20.5, '今晚的讲座还没开始') };
    if (b.kind === 'apart') return null;
    if (b.kind === 'teach' || b.kind === 'eng') { const L = g.lesson.st && g.lesson.cls?.place === n ? g.lesson.cls : null; if (L) return { label: g.lesson.left > 0 ? `冲回教室答到（${L.room}）` : `从后门溜回教室（${L.room}）`, run: () => this.rejoin(L, d) }; const c = g.s.classAt(n); if (c) return { label: `进教室上${COURSES[c.id].name}（${c.room}）`, run: () => this.lecture(c, d) }; const later = g.s.classesOn(s.day).find((q) => q.place === n && !g.s.marked(q) && h < q.start); return { label: later ? `${n}（${hhmm(later.start)} 有课，课前 25 分钟开门）` : `进${n}自习`, run: open(7, 22.3) ? () => { this.cls = null; return this.room(/大教室/.test(n) ? 'hall' : 'class', `${n} · ${g.routes.passage(d)?'教室':'自习室'}`, d, n); } : closed(7, 22.3, '教学楼锁门了') }; }
    return null;
  }

  // ---------------------------------------------------------------- 房间
  private async room(kind: RoomKind, title: string, d: Door, where: string, fill?: number, after?: (r: Room) => void, seed = this.seedN++, viaBack = false) {
    const g=this.g;
    if (kind !== 'class' && kind !== 'hall') this.cls=null;
    await g.ui.fade('', () => {
      this.where=where; this.sitting=null;
      const card=kind==='dorm' ? {
        residents:[this.mates[0].name,g.s.d.name,this.mates[1].name,this.mates[2].name],
        weekdays:[1,2,3,4,5].map(day=>g.s.classesOn(day).map(c=>({slot:c.slot,course:COURSES[c.id].name}))),
      } : undefined;
      const height={ library:4.4, canteen:4.2, hall:5.2, dorm:3.1, class:3.8 }[kind];
      const passage=g.routes.passage(d);
      const r=new Room(kind,title,height,seed,card,passage);
      g.enterRoom(r,d,viaBack && r.back ? r.back : r.spawn);
      const h = g.s.d.hour, busy = fill ?? { class: 0.22, hall: 0.12, library: 0.55,
        canteen: (h > 11.4 && h < 13.2) || (h > 17 && h < 19) ? 0.7 : 0.25, dorm: 0 }[kind];
      // 同一餐段或课节进出时，周围座位保持原来的同学。
      const period=SLOTS.filter(s=>h>=s.end).length;
      const rng = makeRng(fill ? seed * 7 : passage ? Math.round(d.x*51+d.z*17)+period+g.s.d.day*7 :
        this.seedN * 7 + Math.floor(h));
      this.people(r,busy,rng,!!fill);
      after?.(r);
    });
  }
  private people(r: Room, busy: number, rng: () => number, teach = false) {
    this.prof = null;
    this.lastPage=undefined;
    this.equip();
    if (r.kind === 'dorm') return;
    const g=this.g, looks=crowdLooks();
    const used=new Set<number>();
    if (r.life) for (const index of r.reserved.values()) used.add(r.life.people[index].look);
    // 不在同一间教室、饭堂再安排一名和来访住户完全同装束的同学。
    const choices=looks.slice(0,22).filter((_,i)=>!used.has(i));
    let previous=-1;
    const guests: Guest[]=[];
    r.seats.forEach((s,i)=>{
      if (s===r.me) return;
      if (r.reserved.has(i)) { s.taken=true; return; }
      s.taken=rng()<=busy;
      if (!s.taken) return;
      let index=Math.floor(rng()*choices.length);
      if (index===previous) index=(index+1)%choices.length;
      previous=index;
      const q=choices[index], look=seatedLook(q), h=new Human(look.g,q.h);
      h.group.position.set(s.x,s.y,s.z);
      h.group.rotation.y=s.rot;
      h.seatY=s.h/q.h;
      h.action=pastime(r.kind,rng);
      if (teach && rng()<.05) h.action='nap';
      r.scene.add(h.group);
      g.roomPeople.push(h);
      guests.push({h,seat:s,look});
    });
    r.clear=layTables(r,guests,rng);
    if (r.me) r.me.taken=false;
    const S = staffLooks(), add = (x: number, y: number, z: number, rot: number, k: number, act: 'talk' | 'move') => { const h = new Human(S[k].g, S[k].h); h.group.position.set(x, y, z); h.group.rotation.y = rot; h.action = act; r.scene.add(h.group); g.roomPeople.push(h); return h; }; for (const s of r.staff) add(s.x, 0, s.z, s.rot, r.kind === 'library' ? 3 : 4 + Math.floor(rng() * 2), 'move'); if (r.teacher && (teach || r.passage && weekday(g.s.d.day)>0 && weekday(g.s.d.day)<6)) this.prof = add(r.teacher.x, r.teacher.y, r.teacher.z, r.teacher.rot, this.cls ? COURSES[this.cls.id].teacher.charCodeAt(0) % 4 : 0, 'talk');
  }
  seatNear(x: number, z: number): Seat | null { const r = this.g.room; if (!r || r.kind === 'dorm' || this.sitting) return null; let b: Seat | null = null, bd = r.ends.length ? 1.95 : 1.05; for (const s of r.seats) { if (s.taken || (r.ends.length && Math.abs(s.z - z) > 0.7)) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; b = s; } } return b; }
  seatLabel() { return this.cls || (this.g.lesson.here && this.g.lesson.st) ? '坐下听课' : this.tray ? `坐下吃${this.tray.name}` : this.g.room?.kind === 'canteen' ? '坐一会儿' : '坐下自习'; }
  sitAt(seat: Seat) {
    const p = this.g.player, dorm = this.g.room?.kind === 'dorm';
    this.sitting = { seat, back: [p.pos.x, p.pos.y, p.pos.z, p.yaw] };
    p.place(seat.x, seat.y, seat.z, seat.rot);
    p.human.seatY = seat.h / p.human.group.scale.y;
    p.human.action = dorm ? 'type' : 'sit';
    p.unpack(!!this.g.room, this.g.room?.kind==='library' || this.g.room?.kind==='canteen');
    p.frozen = true;
    this.g.cam.yaw = seat.rot + (this.cls ? .1 : .5);
    this.g.cam.dist = Math.min(this.g.cam.dist, 3.4);
  }
  stand() { const s = this.sitting, p = this.g.player; if (!s) return; this.sitting = null; this.benching = false; p.unpack(false); p.human.action = 'move'; const r = this.g.room, x = r?.ends.length ? [...r.ends].sort((a, b) => Math.abs(a - s.seat.x) - Math.abs(b - s.seat.x))[0] : null; if (r && x !== null) p.place(x, r.heightAt(x, s.seat.z), s.seat.z, s.seat.rot); else p.place(s.back[0], s.back[1], s.back[2], s.back[3]); p.frozen = false; }
  async sit(seat: Seat) {
    const g = this.g; this.sitAt(seat); await g.ui.wait(350);
    if (this.cls || (g.lesson.here && g.lesson.st)) { await this.attend(); return; } if (this.tray) { await this.eat(this.tray); this.stand(); return; }
    if (g.room?.kind === 'canteen') { await g.skipTo(g.s.d.hour + 0.25, 'rest', '吹着风扇歇了一会儿'); this.stand(); return; } await this.study(g.room?.kind === 'library' ? 1.3 : 1); this.stand();
  }
  private async study(rate: number) {
    const g = this.g, s = g.s; g.player.human.action = 'notes'; const k = await g.ui.talk('', [`要学点什么？${rate > 1 ? '（图书馆氛围加成 ×1.3）' : ''}`], [{ text: '自习一小时', note: '学识 +' }, { text: '自习两小时', note: '学识 ++' }, { text: '趴着眯半小时', note: '精力 +' }, { text: '不学了' }]); if (k === 3) return; if (k === 2) { g.player.human.action = 'nap'; await g.skipTo(s.d.hour + 0.5, 'rest', 'Zzz……'); s.add('energy', 9); return; }
    const h = k + 1; if (s.d.energy < 12) { g.ui.toast('太困了，一个字也看不进去', 'bad'); return; } const f = clamp(0.4 + Math.min(s.d.energy, s.d.sat, s.d.mood) / 80, 0.4, 1.2), gain = Math.round(5 * h * f * rate * 10) / 10; await g.skipTo(s.d.hour + h, 'study', '沙沙沙，沙沙沙'); s.xp('know', gain); g.ui.toast(`自习 ${h} 小时：学识 +${gain}${f < 0.75 ? '（状态不佳，效率打折）' : ''}`, 'good');
  }
  async roomAct(act: string) {
    const g = this.g, s = g.s;
    if (act==='door416') {
      if (g.room?.access?.unlock(g.player.pos)) g.audio.open();
      return;
    }
    if (act === 'exit' || act === 'back') { if (g.lesson.here && g.lesson.st) { await g.lesson.slip(act === 'exit'); return; } if (this.cls && s.d.hour < this.cls.end && !s.marked(this.cls)) { if (!(await g.ui.confirm('现在离开？', '还没开始听课。上课半小时内没有回来，这节课会按缺勤记录。', '离开', '留下'))) return; } this.cls = null; this.tray = null; await g.exitRoom(); return; }
    if (act === 'order') return this.order(); if (act === 'sleep') return this.sleep(); if (act === 'desk') return this.desk(); if (act.startsWith('mate')) return this.mate(Number(act[4]));
    if (act === 'balcony') { await g.ui.talk('', [s.d.hour > 18.5 || s.d.hour < 6 ? '对面楼的灯一盏一盏亮着，有人在楼下喊室友的名字。' : '晾衣杆上的 T 恤被风吹得鼓起来，远处传来球场的哨声。']); s.add('mood', 2); return; }
    if (act === 'librarian') { const k = await g.ui.talk('图书管理员', ['小声一点哦。有什么可以帮你？'], [{ text: '有什么好书推荐？' }, { text: '几点闭馆？' }, { text: '没事，谢谢' }]); if (k === 0) await g.ui.talk('图书管理员', [pick(['最近借得最多的是专业教材，期末前根本抢不到。早点借。', '机械类在 TH 架，计算机在 TP 架，别放错位置。', '累了就去东边窗户那里看看湖，眼睛要休息。'])]); if (k === 1) await g.ui.talk('图书管理员', ['晚上十点半。闭馆音乐响了就要收拾东西了。']); return; }
    if (act === 'book') { if (s.d.flags['book' + s.d.day]) { g.ui.toast('今天已经挑过书了，先把那本看完吧'); return; } s.d.flags['book' + s.d.day] = 1; const id = pick([MAJORS[s.d.major].a, MAJORS[s.d.major].b, 'math', 'physics'] as const) as keyof typeof QUESTIONS; const ok = await this.ask(id, `翻到一道${COURSES[id].name}题`, 25); s.xp('know', ok ? 4 : 1.5); g.ui.toast(ok ? '答对了：学识 +4' : '记下了正确答案：学识 +1.5', ok ? 'good' : ''); }
  }
  ask(id: keyof typeof QUESTIONS, title: string, sec: number, used?: Set<number>): Promise<boolean> { const bank = QUESTIONS[id]; let i = Math.floor(Math.random() * bank.length); while (used && used.has(i) && used.size < bank.length) i = (i + 1) % bank.length; used?.add(i); const [q, ...o] = bank[i], opts = shuffle(o); return this.g.ui.quiz(title, q, opts, opts.indexOf(o[0]), sec); }

  // ---------------------------------------------------------------- 上课
  private classRoom(c: ClassNow, d: Door, back: boolean) { return this.room(/大教室/.test(c.place) ? 'hall' : 'class', `${c.place} ${c.room}`, d, c.place, /大教室/.test(c.place) ? 0.42 : 0.5, (r) => { r.board([COURSES[c.id].name, `${COURSES[c.id].teacher}　${WEEKDAYS[weekday(c.day)]}`, `${hhmm(c.start)} – ${hhmm(c.end)}`]); this.g.lesson.attach(r, this.prof); }, 5000 + c.day * 10 + c.slot, back); }
  private async lecture(c: ClassNow, d: Door) { this.cls = c; await this.classRoom(c, d, false); this.g.ui.toast('找个空位坐下'); }
  /** 逃课途中回到教室 */
  private async rejoin(c: ClassNow, d: Door) { const L = this.g.lesson, st = L.st!, left = L.left, due = st.due; st.due = 0; this.cls = c; await this.classRoom(c, d, true); await L.back(due > 0 ? left : 0); }
  /** 坐下听课；第一次坐下时开讲 */
  private async attend() {
    const g = this.g, s = g.s, L = g.lesson; if (!L.st) { const c = this.cls!, C = COURSES[c.id]; if (s.d.hour < c.start - 0.03) await g.skipTo(c.start, 'rest', '翻开课本，等老师来'); const late = s.isLate(c); L.start(c, late); await g.ui.talk(C.teacher, [late ? `这位同学，现在是 ${hhmm(s.d.hour)}。下次早点，坐吧。` : c.day === 1 && c.slot === 0 ? '同学们好，欢迎来到大学的第一节课。' : '好，我们开始上课。']); if (!s.d.flags.classTip) { s.d.flags.classTip = 1; g.ui.toast('按 T 快进到下一件事。点到你的名字时，按 E 答“到”'); g.ui.toast('想溜的话，趁老师背过身去，走后门'); } } L.sat();
  }
  classOver() { this.cls = null; }

  // ---------------------------------------------------------------- 吃饭与购物
  private async canteen(n: string, d: Door) { await this.room('canteen', n, d, n); }
  private async order() {
    const g = this.g, h = g.s.d.hour, m = CANTEENS[this.where], kind = h < 10 ? 'breakfast' : h >= 20.5 ? 'late' : 'main'; if (this.tray) { g.ui.toast('先把手上这份吃完吧'); return; } const list = m[kind], k = await g.ui.menu(this.where, `${{ breakfast: '早餐', main: '正餐', late: '夜宵' }[kind]} · 校园卡余额 ¥${g.s.d.money.toFixed(1)}`, list.map((f) => ({ name: f.name, note: `${f.note}　饱食 +${f.sat} 心情 +${f.mood}`, right: `¥${f.price}`, off: f.price > g.s.d.money }))); if (k < 0) return; if (!g.pay(list[k].price, list[k].name)) return; this.tray = list[k]; g.ui.toast('端好餐盘，找个空位坐下');
  }
  private async eat(f: Food) { const g = this.g, s = g.s; g.player.human.action = 'eat'; await g.ui.wait(1500); await g.skipTo(s.d.hour + 0.35, 'rest', pick(['真香', '光盘了', '下次还点这个'])); s.add('sat', f.sat); s.add('mood', f.mood); s.add('energy', f.energy ?? 0); this.tray = null; g.ui.toast(`吃完${f.name}：饱食 +${f.sat}`, 'good'); if (!s.d.canteens.includes(this.where)) { s.d.canteens.push(this.where); if (s.d.canteens.length >= 4) g.achieve('foodie'); } if (g.questStep('enrol') === 3) g.advance('enrol'); }
  private async shop() { const g = this.g; for (;;) { const b = g.s.d.bag, k = await g.ui.menu('东区服务中心', `校园卡余额 ¥${g.s.d.money.toFixed(1)}`, GOODS.map((q) => ({ name: q.name, note: q.note + (q.keep && b[q.id] ? `（已有 ${b[q.id]}）` : ''), right: `¥${q.price}`, off: q.price > g.s.d.money || (q.id === 'umbrella' && !!b.umbrella) }))); if (k < 0) return; const q = GOODS[k]; if (!g.pay(q.price, q.name)) continue; if (q.keep) b[q.id] = (b[q.id] ?? 0) + 1; else { g.s.add('sat', q.sat ?? 0); g.s.add('energy', q.energy ?? 0); g.s.add('mood', q.mood ?? 0); } } }

  // ---------------------------------------------------------------- 宿舍
  private get mates() { return this.g.s.d.look.slim < 1 ? MATES_F : MATES; }
  private async dorm(d: Door) {
    const g = this.g;
    await this.room('dorm', `${g.s.d.dorm} 416`, d, g.s.d.dorm, 0, (r) => {
      const seats = r.seats.filter(s=>s!==r.me);
      this.mates.forEach((m, i) => {
        const seat = seats[i], h = roommate(m);
        h.group.position.set(seat.x, seat.y, seat.z);
        h.group.rotation.y = seat.rot;
        h.action = i === 2 ? 'deskRead' : 'type';
        h.seatY = seat.h / h.group.scale.y;
        seat.taken = true;
        r.scene.add(h.group);
        g.roomPeople.push(h);
        r.spots.push({ x: seat.x*.65, z: seat.z, r: .66, label: `和${m.name}聊天`, act: `mate${i}` });
      });
    });
    if (g.room?.access) g.ui.toast('穿过门厅右转，走楼梯上四楼，找 416 号宿舍');
    else await this.arrived();
  }
  private async arrived() {
    const g=this.g;
    if (g.questStep('enrol') === 2) { await g.ui.talk('大鹏', ['新室友来啦！我是大鹏，那边打游戏的是阿哲，看书的是小马。', `你叫${g.s.d.name}对吧？靠阳台左边那张床是你的。`, '放下东西先去吃饭！饭堂过了十二点半就只剩青菜了。']); g.advance('enrol'); }
    else if (g.questStep('parcel') === 1) { await g.ui.talk('大鹏', ['我的键盘！义父受我一拜！', '跑腿费转你了，奶茶钱也算在里面。']); g.advance('parcel'); }
  }
  private async mate(i: number) {
    const g = this.g, m = this.mates[i], s = g.s; if (i === 0 && s.d.enrolled && g.questStep('parcel') === undefined && g.questStep('enrol') !== 2) { const k = await g.ui.talk('大鹏', ['兄弟，不是，室友，商量个事。我有个快递在菜鸟驿站，它在西南边老远了……', '你要是顺路帮我取一下，跑腿费少不了你的。'], [{ text: '行吧，骑车去一趟' }, { text: '自己的快递自己取' }]); if (k === 0) { g.startQuest('parcel'); s.d.tracked = s.d.tracked || 'parcel'; } return; }
    const h = s.d.hour, lines = [['今晚开黑吗？三缺一。', '我高数作业抄——啊不是，参考一下你的？', '听说第二饭堂的煲仔饭有锅巴，去晚了就没了。'], ['别吵，这把关键局。', '我空调调二十六度了，谁也别动。', '明天早八帮我占个座，后排的。'], ['图书馆三楼靠窗的位置最好，七点开门就得去。', '学识上来了，随堂测会轻松很多。', '我打算大二去参加机器人协会的比赛。']][i]; await g.ui.talk(m.name, [h > 23 || h < 5 ? '嘘，熄灯了……有事明天说。' : pick(lines)]); if (!s.d.flags[`chat${i}-${s.d.day}`]) { s.d.flags[`chat${i}-${s.d.day}`] = 1; s.xp('social', 2); s.add('mood', 4); }
  }
  private async sleep() { const g = this.g, h = g.s.d.hour; if (h >= 5 && h < 20) { const k = await g.ui.talk('', ['天还亮着。'], [{ text: '午睡一小时', note: '精力 ++' }, { text: '直接睡到明天早上' }, { text: '还是起来吧' }]); if (k === 0) { await g.skipTo(h + 1, 'sleep', '午睡'); g.s.add('energy', 16); } if (k !== 1) return; } else if (!(await g.ui.confirm('上床睡觉？', `现在是 ${hhmm(h)}。睡到早上 7:00，并保存进度。`, '睡觉', '再熬会儿'))) return; await g.sleep(); }
  private async desk() {
    const g = this.g, s = g.s, r = g.room!;
    if (r.me) this.sitAt(r.me);
    try {
      const k = await g.ui.talk('', [`${r.title} · 我的书桌`], [
        { text: '预习功课一小时', note: '学识 +' },
        { text: '打一小时游戏', note: '心情 ++' },
        { text: '给家里打个电话', note: '心情 +' },
        { text: '起身' },
      ], 'side');
      if (k === 0) {
        if (s.d.energy < 12) g.ui.toast('困得看不进去', 'bad');
        else {
          await g.skipTo(s.d.hour + 1, 'study', '翻开课本');
          s.xp('know', 4);
          g.ui.toast('学识 +4', 'good');
        }
      } else if (k === 1) {
        await g.skipTo(s.d.hour + 1, 'normal', '再来一把');
        s.add('mood', 14);
      } else if (k === 2) {
        if (s.d.flags['call' + s.d.day]) await g.ui.talk('妈妈', ['不是刚打过嘛，早点休息。']);
        else {
          s.d.flags['call' + s.d.day] = 1;
          await g.ui.talk('妈妈', ['吃饭了没？广州那边热不热？', '别老吃外卖，钱不够要说。照顾好自己啊。']);
          s.add('mood', 12);
        }
      }
    } finally {
      this.stand();
    }
  }

  // ---------------------------------------------------------------- 长椅
  bench(b: Bench) { this.sitAt({ x: b.x, y: b.y, z: b.z, rot: b.rot, h: 0.45 }); this.benching = true; this.benchT = 0; }

  // ---------------------------------------------------------------- 手机
  phone(start = 'plan') {
    const g = this.g, s = g.s, d = s.d; const lv = (n: string, v: number) => `<span>${n} Lv.${GameState.level(v)}</span><div class="bar"><i style="width:${((v % 20) / 20) * 100}%;background:var(--red)"></i></div><small>${v.toFixed(1)} 点</small>`;
    g.ui.phone([
      { id: 'plan', name: '课表', render: (e) => { const base = Math.max(1, d.day - ((d.day + 6) % 7)); let h = `<h3>第 ${weekOf(base)} 周课表 · ${esc(g.majorName)}</h3><table class="tt"><tr><th></th>${[1, 2, 3, 4, 5].map((w) => `<th>${WEEKDAYS[w]}</th>`).join('')}</tr>`; SLOTS.forEach((sl, i) => { h += `<tr><th>${hhmm(sl.start)}<small>${hhmm(sl.end)}</small></th>`; for (let w = 0; w < 5; w++) { const day = base + w, c = s.classesOn(day).find((q) => q.slot === i), m = c && s.marked(c); h += `<td class="${c ? 'c' : ''} ${m ? (m.status === 'absent' ? 'bad' : 'ok') : ''} ${day === d.day ? 'today' : ''}">${c ? `${COURSES[c.id].name}<small>${c.place.replace('教学', '教').replace('号楼', '')} ${c.room}</small>${m ? `<small>${{ ok: '准时', late: '迟到', absent: '缺勤' }[m.status]}${m.status === 'absent' ? '' : ` · ${Math.round(m.score * 100)}%`}</small>` : ''}` : ''}</td>`; } h += '</tr>'; }); e.innerHTML = h + '</table><p style="color:var(--sub);font-size:13px">课前 25 分钟可以进教室；超过 5 分钟算迟到，超过 30 分钟记缺勤。</p>'; } },
      { id: 'vx', name: '微信', render: (e) => { const L = d.vx ?? []; e.innerHTML = `<h3>微信</h3>${L.length ? `<div class="msgs">${[...L].reverse().map((m) => `<div><small>${esc(m.from)} · 第 ${weekOf(m.day)} 周 ${WEEKDAYS[weekday(m.day)]} ${hhmm(m.hour)}</small><p>${esc(m.text)}</p></div>`).join('')}</div>` : '<p>还没有消息。</p>'}`; } },
      { id: 'quest', name: '任务', render: (e, re) => { e.innerHTML = '<h3>任务</h3>'; const box = el('div', 'cards'); let n = 0; for (const q of QUESTS) { const st = d.quests[q.id]; if (st === undefined) continue; n++; const c = el('div', 'card' + (st === DONE ? ' done' : ''), `<b>${q.title}</b><small>${esc(q.brief)}</small><p style="margin:7px 0 9px">${st === DONE ? '已完成' : esc(q.steps[st].text(g))}</p>`); if (st !== DONE) { const b = el('button', 'btn' + (d.tracked === q.id ? ' p' : ''), d.tracked === q.id ? '追踪中' : '追踪'); b.onclick = () => { d.tracked = q.id; g.route = []; re(); }; c.append(b); } box.append(c); } e.append(box); if (n < QUESTS.length) e.append(el('p', '', '<small style="color:var(--sub)">地图上的黄色 “!” 是有事找你的同学。室友也可能需要帮忙。</small>')); } },
      { id: 'me', name: '我', render: (e) => { const r = s.weekReport(weekOf(Math.max(1, d.day))); e.innerHTML = `<h3>${esc(d.name)} · ${esc(MAJORS[d.major].college)}</h3><div class="stat">${lv('学识', d.know)}${lv('体能', d.fit)}${lv('社交', d.social)}</div><div class="cards"><div class="card"><small>本周绩点</small><b>${r.list.length ? r.gpa.toFixed(2) : '还没上课'}</b></div><div class="card"><small>校园卡余额</small><b>¥${d.money.toFixed(1)}</b></div><div class="card"><small>步行 / 骑行</small><b>${(d.walked / 1000).toFixed(2)} / ${(d.ridden / 1000).toFixed(2)} 公里</b></div><div class="card"><small>800 米最好成绩</small><b>${d.bestRun ? `${Math.floor(d.bestRun / 60)}'${String(Math.floor(d.bestRun % 60)).padStart(2, '0')}"` : '—'}</b></div><div class="card"><small>投篮最佳</small><b>${d.bestHoop} / 10</b></div><div class="card"><small>背包</small><b>${[d.bag.umbrella ? '折叠伞' : '', d.bag.catfood ? `猫条 ×${d.bag.catfood}` : ''].filter(Boolean).join('、') || '空'}</b></div></div>${r.list.length ? `<h3 style="margin-top:22px">本周成绩</h3>${this.table(r)}` : ''}`; } },
      { id: 'spot', name: '打卡', render: (e) => { e.innerHTML = `<h3>校园十景 ${d.spots.length} / ${SPOTS.length}</h3><div class="cards">${SPOTS.map((q) => `<div class="card ${d.spots.includes(q.id) ? 'done' : 'dim'}"><b>${q.name}</b><small>${q.tip}</small></div>`).join('')}</div><h3 style="margin-top:20px">校园猫 ${d.cats.length} / ${CATS.length}</h3><div class="cards">${CATS.map((q) => (d.cats.includes(q.id) ? `<div class="card done"><b>${q.name}</b><small>${q.line}</small></div>` : '<div class="card dim"><b>？？？</b><small>还没遇到</small></div>')).join('')}</div>`; } },
      { id: 'photo', name: '相册', render: (e) => { e.innerHTML = `<h3>相册</h3>${d.photos.length ? `<div class="cards">${[...d.photos].reverse().map((p) => `<div class="card"><img src="${p.img}" alt=""><b>${SPOTS.find((q) => q.id === p.spot)?.name ?? '随手拍'}</b><small>${p.day ? `第 ${weekOf(p.day)} 周 ${WEEKDAYS[weekday(p.day)]}` : '报到日'} ${hhmm(p.hour)}</small></div>`).join('')}</div>` : '<p>还没有照片。在外面按 F 举起相机。</p>'}`; } },
      { id: 'ach', name: '成就', render: (e) => { e.innerHTML = `<h3>成就 ${d.ach.length} / ${ACHIEVEMENTS.length}</h3><div class="cards">${ACHIEVEMENTS.map((a) => `<div class="card ${d.ach.includes(a.id) ? 'done' : 'dim'}"><b>${a.name}</b><small>${a.desc}</small></div>`).join('')}</div>`; } },
    ], start, `${d.day ? `第 ${weekOf(d.day)} 周 ${WEEKDAYS[weekday(d.day)]}` : '报到日'} ${hhmm(d.hour)}`, () => {});
  }
  private table(r: ReturnType<GameState['weekReport']>) { return `<table class="tt"><tr><th>课程</th><th>分数</th><th>绩点</th><th>迟到</th><th>缺勤</th></tr>${r.list.map((q) => `<tr><td>${q.name}</td><td>${q.score}</td><td>${q.gp.toFixed(1)}</td><td>${q.late}</td><td>${q.absent}</td></tr>`).join('')}</table>`; }
  weekReport(week: number): Promise<void> { return new Promise((res) => { const g = this.g, r = g.s.weekReport(week); if (!r.list.length) { res(); return; } g.achieve('week'); if (r.gpa >= 4) g.achieve('gpa'); const say = r.gpa >= 4 ? '这个绩点，可以去帮室友补课了。' : r.gpa >= 3 ? '稳稳当当，继续保持。' : r.gpa >= 1.5 ? '还有提升空间，下周别迟到。' : '辅导员已经在找你谈话的路上了……', b = el('div', 'body', `<p style="margin-top:0;font-size:17px">平均绩点 <b style="font-size:34px;color:var(--red)">${r.gpa.toFixed(2)}</b> / 5.0</p>${this.table(r)}<p>${say}</p>`); if (r.gpa >= 3.5) { g.pay(-100, '周奖学金'); } g.ui.window(`第 ${week} 周 · 学习周报`, g.s.d.name, b, { small: true, onClose: res }); }); }

  // ---------------------------------------------------------------- 暂停与设置
  settings(onClose: () => void = () => {}) {
    const g = this.g, s = g.settings, b = el('div', 'body'), row = (n: string, c: HTMLElement) => { const r = el('div', 'setrow', `<span>${n}</span>`); r.append(c); b.append(r); }, slider = (k: 'volume' | 'music' | 'sens', max: number) => { const i = el('input'); i.type = 'range'; i.min = k === 'sens' ? '0.3' : '0'; i.max = String(max); i.step = '0.05'; i.value = String(s[k]); i.oninput = () => { s[k] = Number(i.value); g.applySettings(); }; return i; }, seg = el('div', 'seg');
    for (const [id, n] of [['low', '流畅'], ['medium', '均衡'], ['high', '精细']] as [Settings['quality'], string][]) { const k = el('button', s.quality === id ? 'on' : '', n); k.onclick = () => { s.quality = id; g.applySettings(); seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === k)); }; seg.append(k); }
    row('画质', seg); row('总音量', slider('volume', 1)); row('音乐', slider('music', 1)); row('鼠标灵敏度', slider('sens', 2.5)); g.ui.window('设置', '', b, { small: true, onClose });
  }
  pause() {
    const g = this.g, b = el('div', 'body'), m = el('div', 'menu'); b.append(m); const close = g.ui.window('暂停', `${g.s.d.name} · ${hhmm(g.s.d.hour)}`, b, { small: true, keys: ['KeyP'] }), add = (n: string, note: string, f: () => void) => { const k = el('button', '', `<span>${n}</span><small>${note}</small>`); k.onclick = () => { g.audio.click(); f(); }; m.append(k); };
    add('继续', '回到校园', close); add('保存进度', '睡觉和每分钟也会自动保存', () => { g.save(false); close(); }); add('设置', '画质、音量、鼠标', () => { close(); this.settings(); }); add('操作说明', '键位一览', () => { close(); this.help(); }); add('保存并回到标题', '', () => { g.save(); location.reload(); });
  }
  help() { const b = el('div', 'body', `<table class="tt">${[['W A S D', '移动'], ['鼠标', '转动视角（点击画面锁定鼠标）'], ['滚轮', '拉近拉远'], ['Shift', '跑步 / 加速骑车'], ['C', '慢走'], ['空格', '步行跳跃 / 骑车刹车'], ['E', '交互、上下车'], ['M', '校园地图，点击地点查看路线，再按 M 返回'], ['Tab', '手机：课表、微信、任务、相册'], ['F', '相机'], ['B', '车铃'], ['T', '听课、坐长椅时快进'], ['Esc', '暂停']].map(([k, v]) => `<tr><td style="height:auto"><b>${k}</b></td><td style="height:auto;text-align:left">${v}</td></tr>`).join('')}</table>`); this.g.ui.window('操作说明', '', b, { small: true }); }
}

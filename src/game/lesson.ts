// 一节正在进行的课：老师讲课、写板书、巡视、点名；玩家听课、答题、从后门溜走，以及在外面被微信叫回来。
// 课的进度（LessonState）存在存档里，按游戏时间推进，人不在教室时课也照常进行；老师的动作只在教室里有意义，不存档。
import type { Game } from './game';
import { doorPoint } from '../world/campus';
import type { Room, Seat } from '../interior/room';
import { Human } from '../actors/humanoid';
import { COURSES, type QUESTIONS } from './data';
import { CALLS, LECTURES, SCOLD, SCOLD_EN, rosterName, type Page } from './lectures';
import { TIME_SCALE, hhmm, type ClassNow } from './state';
import { clamp, dampAngle, pick, wrapPi } from '../util/math';

/** 赶回教室的时限：现实 3 分钟，折成游戏小时 */
const GRACE = (180 * TIME_SCALE) / 3600;
const MIN = 1 / 60;
type Mode = 'talk' | 'write' | 'walk' | 'roll';
interface Call { name: string; me: boolean; who: Human | null }

export class Lesson {
  /** 玩家正在这节课的教室里 */
  here = false; private prof: Human | null = null; private room: Room | null = null; private mode: Mode = 'talk'; private t = 0; private len = 8; private to: [number, number][] = []; private page = 0; private written = 0; private cue = 0; private glance = 0; private glanceAt = -1; private spoke = false;
  private up = 0; private safe = 0; private calls: Call[] = []; private callT = 0; private callStage = 0; private asked = 0; private hinted = false; private fidget = 0; private nagged = false; private goalPos: [number, number, number] | null = null;
  constructor(private g: Game) {}

  get st() { return this.g.s?.d.lesson ?? null; }
  /** 课表里对应的那节课 */
  get cls(): ClassNow | null { const st = this.st; return st ? (this.g.s.classesOn(st.day).find((c) => c.slot === st.slot) ?? null) : null; }
  /** 从上课那天零点算起的小时数，跨天也能比较 */
  private get now() { const d = this.g.s.d; return d.hour + (d.day - this.st!.day) * 24; }
  /** 点名倒计时剩余的现实秒数；没有在倒计时返回 0 */
  get left() { const st = this.st; return st?.due ? Math.max(0, ((st.due - this.now) * 3600) / TIME_SCALE) : 0; }
  get goal() { const c = this.cls; if (!this.st?.due || !c) return null; if (!this.goalPos) { const p = this.g.player.pos; let bd = 1e9; for (const d of this.g.campus.building(c.place).doors) { const q = Math.hypot(d.x - p.x, d.z - p.z); if (q < bd) { bd = q; this.goalPos = doorPoint(d); } } } return this.goalPos ? { p: this.goalPos, name: `回教室答到 · ${c.place}` } : null; }
  holds(c: ClassNow) { const st = this.st; return !!st && st.day === c.day && st.slot === c.slot; }
  private get course() { return COURSES[this.cls!.id]; }
  private get english() { return this.cls!.id === 'english'; }
  private get pages(): Page[] { return LECTURES[this.cls!.id as keyof typeof LECTURES]; }
  private get front() { return this.room!.teacher!.z + 1.2; }
  private get tier() { return this.room!.kind === 'hall'; }

  // ---------------------------------------------------------------- 开始与进出
  /** 开讲：排好随堂测与 0 到 2 次点名的时间 */
  start(c: ClassNow, late: boolean) {
    const t0 = Math.max(c.start, this.g.s.d.hour), span = c.end - t0, quiz = [0.24, 0.52, 0.8].map((k) => t0 + span * (k + (Math.random() - 0.5) * 0.06)), n = Math.floor(Math.random() * 3), a = t0 + 7 * MIN, b = c.end - 7 * MIN, rolls: number[] = [];
    if (n === 1) rolls.push(a + Math.random() * (b - a)); if (n === 2) { const gap = Math.min(18 * MIN, (b - a) / 2), x = [Math.random(), Math.random()].sort((p, q) => p - q).map((k) => a + k * (b - a - gap)); rolls.push(x[0], x[1] + gap); }
    this.g.s.d.lesson = { day: c.day, slot: c.slot, late, quiz, ok: 0, rolls, called: 0, caught: 0, heard: 0, due: 0 }; this.page = 0; this.hinted = false; this.setMode('talk');
  }
  /** 房间建好后接上：老师、板书 */
  attach(room: Room, prof: Human | null) { this.room = room; this.prof = prof; this.here = true; this.up = 0; this.calls = []; this.written = 0; if (this.st) { this.setMode('talk'); room.board(this.pages[this.page % 3].board); } }
  /** 离开房间（任何原因）时由 Game 调用 */
  leave() { this.here = false; this.prof = null; this.room = null; this.calls = []; this.goalPos = null; this.g.ui.watch(null); this.g.ui.caption(null); }
  /** 从外面回到教室。踏进门就算赶上 */
  async back(left: number) {
    const g = this.g, d = g.s.d; this.safe = 12; if (left <= 0) { g.ui.toast('你猫着腰从后门溜了回来，找个空位坐下'); return; }
    const ask = this.english ? `${d.name}? Is ${d.name} here?` : `${d.name}？${d.name}来了没有？`; this.faceClass(); await g.ui.talk(this.course.teacher, [ask]); g.audio.good(); g.player.human.action = 'wave'; await g.ui.talk(d.name, [this.english ? '（喘着气）Here!' : '（喘着气）到！']); g.player.human.action = 'move';
    await g.ui.talk(this.course.teacher, [this.english ? 'Cutting it close. Sit down.' : pick(['跑这么喘？厕所有那么远吗。坐下吧。', '下次早点答。坐。', '人在就行。把气喘匀了再坐。'])]); g.ui.toast(`赶上点名，还剩 ${Math.ceil(left)} 秒`, 'good'); g.s.add('mood', 4); g.achieve('dash'); this.safe = 12; g.save();
  }
  /** 坐下：第一次坐下由 places 调 start，之后都走这里 */
  sat() { this.up = 0; this.safe = 0; this.g.ui.watch(null); }
  private rise() { const g = this.g; g.places.stand(); this.up = 0; if (!this.hinted) { this.hinted = true; g.ui.caption('同桌（小声）', '你要溜？后门在最后一排旁边。老师又点名的话，我微信喊你。', 6); } }

  // ---------------------------------------------------------------- 按时间推进（人在不在都要算）
  clock() {
    const st = this.st, g = this.g; if (!st || this.here) return; const c = this.cls; if (!c) { g.s.d.lesson = undefined; return; } const now = this.now;
    while (st.quiz.length && st.quiz[0] <= now) st.quiz.shift(); // 人不在，这题就算没答
    if (st.due) { if (now >= st.due) this.absent(); return; }
    if (st.rolls.length && st.rolls[0] <= now) { st.rolls.shift(); st.called++; if (now >= c.end) { this.absent(); return; } st.due = now + GRACE; this.goalPos = null; g.route = []; this.nagged = false; g.audio.vibrate(); g.vx('同桌', [pick(st.called > 1 ? CALLS.again : CALLS.first), pick(CALLS.tail), `${c.place} ${c.room}，快！`]); return; }
    if (now >= c.end) this.finishAway();
  }
  private absent() { const g = this.g, c = this.cls!, name = COURSES[c.id].name; g.s.d.lesson = undefined; this.goalPos = null; g.route = []; g.s.mark(c, 'absent', 0); g.s.add('mood', -10); g.audio.bad(); g.vx('同桌', ['点到你了，没人应……老师给你记了缺席', '我尽力了兄弟']); g.ui.banner('缺席', `${name}　没赶上点名，这节课按缺勤记`); g.save(); }
  /** 溜走后一直没被点到，混到下课 */
  private finishAway() { const g = this.g, st = this.st!, c = this.cls!, name = COURSES[c.id].name; g.s.d.lesson = undefined; g.s.mark(c, st.late ? 'late' : 'ok', st.ok / 3, st.caught * 5); g.s.xp('know', this.gain(st)); g.vx('同桌', [pick(['下课了，后来没再点名，算你走运', '下课了，老师全程没发现你不在'])]); g.ui.toast(`${name}：逃课没被发现。随堂测答对 ${st.ok} / 3`, 'good'); g.achieve('ghost'); g.save(); }
    private gain(st: NonNullable<Lesson['st']>) { const d = this.g.s.d; return Math.round((4 * clamp(st.heard / 1.4) + st.ok * 2.5) * clamp(0.5 + Math.min(d.energy, d.sat) / 90, 0.5, 1.2) * 10) / 10; }

  /** 下课铃响时人在教室 */
  private async finish(st: NonNullable<Lesson['st']>, c: ClassNow) {
    const g = this.g, C = COURSES[c.id], s = g.s, ok = st.ok, gain = this.gain(st); s.d.lesson = undefined; s.mark(c, st.late ? 'late' : 'ok', ok / 3, st.caught * 5); g.ui.watch(null); g.ui.caption(C.teacher, c.id === 'english' ? 'That’s all for today. See you next time.' : '好，今天就到这里，下课。', 4); if (this.prof) { this.prof.action = 'move'; this.prof.pace = 0; }
    s.xp('know', gain); s.xp('social', 1); s.add('mood', ok === 3 ? 6 : ok ? 1 : -4); if (ok === 3) g.achieve('allright'); if (!st.late && c.slot === 0) g.achieve('ontime'); g.ui.banner(ok === 3 ? '全对！' : `下课 · 答对 ${ok} / 3`, `学识 +${gain}${st.late ? '　迟到一次' : '　准时到课'}${st.caught ? `　被批评 ${st.caught} 次` : ''}`);
    for (const h of this.students().filter(() => Math.random() < 0.7)) { g.room?.scene.remove(h.group); g.roomPeople.splice(g.roomPeople.indexOf(h), 1); } this.here = false; g.places.stand(); g.places.classOver(); g.save();
  }

  // ---------------------------------------------------------------- 每帧
  update(dt: number) {
    this.clock(); const st = this.st, g = this.g; if (!st) return; if (!this.here) { if (st.due && this.left < 60 && !this.nagged) { this.nagged = true; g.audio.vibrate(); g.vx('同桌', ['快点到你了，你到哪了？！']); } return; }
    const h = this.prof, c = this.cls!; if (!h) return; if (g.ui.busy || g.doing) { h.pace = 0; return; }
    const seated = !!g.places.sitting, now = this.now; if (seated) st.heard += (dt * TIME_SCALE) / 3600;
    if (this.mode !== 'roll') {
      if (now >= c.end) { void g.exec(() => this.finish(st, c)); return; }
      if (seated && st.quiz.length && st.quiz[0] <= now) { st.quiz.shift(); void g.exec(() => this.quiz(st, c)); return; }
      if (seated && st.rolls.length && st.rolls[0] <= now) { st.rolls.shift(); st.called++; this.beginRoll(); }
    }
    this.teach(dt, h); this.classmates(dt); if (this.mode === 'roll') this.roll(dt);
    if (seated) this.seatedKeys(now, c, st); else this.watchPlayer(dt, h);
    this.showWatch(h, seated);
  }
  private seatedKeys(now: number, c: ClassNow, st: NonNullable<Lesson['st']>) {
    const g = this.g, i = g.input; if (this.mode === 'roll') { if (this.asked > 0) { g.ui.prompt('E', '答“到”'); if (i.hit('KeyE')) this.answer(); } else g.ui.prompt(null); return; }
    g.ui.prompt('T', '专心听课（快进）　　E 起身'); if (i.hit('KeyE')) { this.rise(); return; }
    if (i.hit('KeyT')) { const next = Math.min(c.end, st.quiz[0] ?? 99, st.rolls[0] ?? 99); void g.exec(async () => { const h0 = g.s.d.hour; await g.skipTo(Math.max(next, h0) + 1e-4, 'study', pick(['记笔记中……', '这一段要考', '盯着黑板，努力不走神'])); st.heard += Math.max(0, next - h0); this.nextPage(); this.setMode('talk'); }); }
  }
  private async quiz(st: NonNullable<Lesson['st']>, c: ClassNow) { const g = this.g; this.faceClass(); g.ui.caption(null); const n = 3 - st.quiz.length; if (n === 1) await g.ui.talk(this.course.teacher, [this.course.line]); const p = g.player.human; p.action = 'read'; if (await g.places.ask(c.id as keyof typeof QUESTIONS, `${this.course.name} · 随堂测 ${n} / 3`, g.s.d.energy < 25 ? 14 : 22)) st.ok++; p.action = 'sit'; this.setMode('talk'); }

  // ---------------------------------------------------------------- 老师
  private setMode(m: Mode) {
    this.mode = m; this.t = 0; this.spoke = false; this.cue = this.glance = 0; this.glanceAt = -1; if (!this.room) return; const f = this.front, r = Math.random;
    if (m === 'talk') { this.len = 7 + r() * 5; this.to = [[-1.4 + r() * 3.6, f - 1.75]]; }
    else if (m === 'write') { this.nextPage(); this.room.board(this.pages[this.page].board, 0); const n = this.pages[this.page].board.join('').length; this.len = clamp(n * 0.24, 8, 13); this.to = [[this.penX(0), f - 0.52]]; if (r() < 0.32 + 0.12 * (this.st?.caught ?? 0)) this.glanceAt = this.len * (0.3 + r() * 0.45); }
    else if (m === 'walk') { const x = this.room.aisle[Math.floor(r() * this.room.aisle.length)], back = this.tier ? -1.5 - r() * 2.5 : -0.8 - r() * 2.4; this.to = [[x, f - 2.7], [x, back], [x, f - 2.7], [0.6, f - 1.75]]; this.len = 99; }
    else { this.len = 999; this.to = [[0.2, f - 1.75]]; }
  }
  private nextPage() { this.page = (this.page + 1) % 3; this.written = 0; if (this.room) this.room.board(this.pages[this.page].board); }
  private faceClass() { const h = this.prof, f = this.room ? this.front : 0; if (!h) return; if (this.mode !== 'talk') this.setMode('talk'); this.to = []; if (h.group.position.z < f - 2.3) h.group.position.set(0.6, 0.18, f - 1.75); h.group.rotation.y = Math.PI; h.pace = 0; h.action = 'talk'; }
  /** 写到第 k 段（0..1）时粉笔所在的 x；面向黑板时文字从 +x 写向 −x */
  private penX(k: number) { const b = this.pages[this.page].board, n = b.map((s) => s.length), tot = n[0] + n[1] + n[2]; let q = k * tot, i = 0; while (i < 2 && q > n[i]) q -= n[i++]; const w = ((n[i] * (i ? 40 : 88)) / 1536) * this.room!.boardW; return clamp(w / 2 - (w * q) / Math.max(1, n[i]), -3, 3) + 0.34; }
  private teach(dt: number, h: Human) {
    const g = h.group, pages = this.pages[this.page], name = this.course.teacher; let yaw = Math.PI, arrived = true;
    if (this.to.length) { const [x, z] = this.to[0], dx = x - g.position.x, dz = z - g.position.z, d = Math.hypot(dx, dz), v = this.mode === 'walk' ? 1.05 : 1.35; if (d < 0.08) this.to.shift(); else { arrived = false; const s = Math.min(d, v * dt); g.position.x += (dx / d) * s; g.position.z += (dz / d) * s; yaw = Math.atan2(dx, dz); h.action = 'move'; h.pace = v; } }
    g.position.y += (this.room!.heightAt(g.position.x, g.position.z) - g.position.y) * Math.min(1, dt * 10); if (arrived) { h.pace = 0; this.t += dt; }
    if (this.mode === 'talk') { if (arrived) { h.action = 'talk'; yaw = Math.PI + Math.sin(this.t * 0.55) * 0.35; } if (!this.spoke && this.t > 0.3) { this.spoke = true; this.g.ui.caption(name, pages.say[Math.floor(Math.random() * 2)], 6); } }
    else if (this.mode === 'write') {
      if (arrived) { yaw = 0; const left = this.len - this.t, before = this.glanceAt > 0 ? this.glanceAt - this.t : 9; this.cue = (before < 0.7 && before > 0) || left < 0.8 ? 1 : 0; if (this.glanceAt > 0 && before <= 0) { this.glanceAt = -1; this.glance = 1.5; this.g.ui.caption(name, this.english ? 'Hmm?' : pick(['……后面什么声音？', '嗯？', '都在看黑板吧？']), 2); }
        if (this.glance > 0) { this.glance -= dt; this.t -= dt; yaw = Math.PI; h.action = 'move'; } else { h.action = this.cue ? 'move' : 'write'; const k = clamp(this.t / (this.len - 1)), n = Math.floor(k * pages.board.join('').length); if (n !== this.written) { this.written = n; this.room!.board(pages.board, n); if (n % 2) this.g.audio.chalk(); } if (k < 1) g.position.x += clamp(this.penX(k) - g.position.x, -2.4 * dt, 2.4 * dt); } } }
    else if (this.mode === 'walk') { if (!this.spoke) { this.spoke = true; this.g.ui.caption(name, this.english ? 'Let me see how you are doing.' : pick(['我下来看看大家的笔记。', '自己先想两分钟，我转一圈。', '手机都收起来。']), 4); } if (!this.to.length) this.t = this.len; }
    g.rotation.y = dampAngle(g.rotation.y, yaw, 7, dt);
    if (this.mode !== 'roll' && this.t >= this.len) { if (this.mode === 'write') this.room!.board(pages.board); const r = Math.random(); this.setMode(this.mode !== 'talk' ? 'talk' : r < 0.62 ? 'write' : r < 0.86 ? 'walk' : 'talk'); }
  }

  // ---------------------------------------------------------------- 同学
  private students() { return this.g.roomPeople.filter((h) => h !== this.prof); }
  private classmates(dt: number) { this.fidget -= dt; if (this.fidget > 0) return; this.fidget = 0.7; const L = this.students(); if (!L.length) return; const h = pick(L); if (h.action !== 'raise' && h.action !== 'nap') h.action = this.mode === 'write' || Math.random() < 0.6 ? 'notes' : 'sit'; }

  // ---------------------------------------------------------------- 点名（人在教室）
  private beginRoll() { const g = this.g, L = this.students().sort(() => Math.random() - 0.5), n = 3 + Math.floor(Math.random() * 3); this.calls = L.slice(0, n).map((who) => ({ name: rosterName(), me: false, who })); this.calls.splice(1 + Math.floor(Math.random() * this.calls.length), 0, { name: g.s.d.name, me: true, who: null }); this.asked = 0; this.setMode('roll'); this.callT = 3; this.callStage = 0; g.audio.open(); g.ui.caption(this.course.teacher, this.english ? 'Let me call the roll.' : this.st!.called > 1 ? '人好像少了，我们再点一次名。' : '先停一下，我们点个名。', 3.2); }
  /** callStage：0 等着念下一个，1 已念出，等人答 */
  private roll(dt: number) {
    const g = this.g, T = this.course.teacher; this.callT -= dt; if (this.prof && !this.to.length) this.prof.action = 'list'; if (this.callT > 0) return; const c = this.calls[0];
    if (!c) { g.ui.caption(T, this.english ? 'Good. Let’s continue.' : '好，继续上课。', 3); this.setMode('talk'); this.spoke = true; return; }
    if (this.callStage === 0) { this.callStage = 1; g.ui.caption(T, c.me ? `${c.name}！` : `${c.name}。`, 4.5); if (c.me) { this.asked = 1; this.callT = 5; } else this.callT = 0.9; return; }
    if (!c.me) { if (c.who) { const w = c.who, was = w.action; w.action = 'raise'; setTimeout(() => { if (w.action === 'raise') w.action = was; }, 1000); } g.ui.caption(c.name, this.english ? 'Here!' : '到！', 1.2); g.audio.here(); this.calls.shift(); this.callStage = 0; this.callT = 1.2; return; }
    if (this.asked === 1) { this.asked = 2; this.callT = 5; g.audio.bad(); g.ui.caption(T, this.english ? `${c.name}? Last time.` : `${c.name}？没来吗？再叫一遍，${c.name}！`, 5); return; }
    // 人坐在教室里却两次都不出声
    this.calls.shift(); this.callStage = 0; this.asked = 0; this.callT = 3.4; g.s.add('mood', -4); g.ui.caption(T, this.english ? 'You are right there. Answer when I call you.' : '你不就坐在那吗？点到名要答应一声。', 3.2); this.stare(true); setTimeout(() => this.stare(false), 3000);
  }
  private answer() { const g = this.g, p = g.player.human; this.asked = 0; this.calls.shift(); this.callStage = 0; this.callT = 1.5; p.action = 'raise'; setTimeout(() => { if (p.action === 'raise') p.action = 'sit'; }, 1100); g.audio.here(); g.ui.caption(g.s.d.name, this.english ? 'Here!' : '到！', 1.4); g.ui.toast('点名已到', 'good'); }

  // ---------------------------------------------------------------- 溜走与被抓
  /** 玩家在不在老师视野里 */
  private inView(h: Human) { const p = this.g.player.pos, q = h.group.position; return Math.abs(wrapPi(Math.atan2(p.x - q.x, p.z - q.z) - h.group.rotation.y)) < 1.2; }
  /** 每秒被发现的概率：看得见时与远近、动作快慢有关；背对时只会听见动静 */
  private risk(h: Human) { const p = this.g.player, q = h.group.position, v = Math.abs(p.speed), far = clamp(1.25 - Math.hypot(p.pos.x - q.x, p.pos.z - q.z) / 20, 0.4, 1); return (this.inView(h) ? 0.8 * far * (v > 4.4 ? 1.5 : v > 1.8 ? 1 : v > 0.2 ? 0.6 : 0.4) : v > 4.4 ? 0.2 : v > 1.8 ? 0.03 : 0.008) * (1 + 0.35 * (this.st?.caught ?? 0)); }
  private watchPlayer(dt: number, h: Human) { this.up += dt; if (this.safe > 0) { this.safe -= dt; return; } const k = this.risk(h) * (this.up < 0.8 ? 0.3 : 1); if (Math.random() < 1 - Math.exp(-k * dt)) void this.g.exec(() => this.caughtNow()); }
  private showWatch(h: Human, seated: boolean) { const see = this.inView(h), ui = this.g.ui; ui.watch(this.mode === 'roll' ? { k: 'red', text: '老师在点名' } : this.safe > 0 && !seated ? { k: 'green', text: '刚回来，老师没在意，快找位子坐下' } : this.glance > 0 ? { k: 'red', text: '老师突然回头！' } : this.cue ? { k: 'amber', text: '粉笔停了，老师要转身' } : see ? { k: 'red', text: seated ? '老师看着全班' : '老师看得到你，别动或赶紧坐下' } : { k: 'green', text: this.mode === 'write' ? '老师在写板书' : '老师背对着你' }); }
  /** 从门口出去。后门看运气，前门基本躲不过 */
  async slip(front: boolean) {
    const g = this.g, st = this.st!, h = this.prof, see = !!h && this.inView(h), odds = front ? (see ? 1 : 0.6) : (see ? 0.55 : 0.1) + 0.05 * st.caught; if (h && Math.random() < odds) { await this.caughtNow(front ? '前门也敢走？' : '后门“吱呀”一声。'); return; }
    const now = this.now; for (let i = 0; i < st.rolls.length; i++) if (st.rolls[i] < now + 4 * MIN) st.rolls[i] = now + (4 + Math.random() * 8) * MIN; await g.exitRoom(); g.ui.toast('溜出来了！留意微信，老师随时可能再点名', 'good'); if (!g.s.d.flags.slipTip) { g.s.d.flags.slipTip = 1; g.ui.toast('收到点名消息后，要在 3 分钟内回到教室'); } g.save();
  }
  /** 全班回头看你 */
  private stare(on: boolean) { const p = this.g.player.pos; for (const s of this.students()) { if (s.action === 'nap') continue; const q = s.group.position; s.action = on ? 'sit' : 'read'; s.lookYaw = on ? clamp(wrapPi(Math.atan2(p.x - q.x, p.z - q.z) - s.group.rotation.y), -1.25, 1.25) : 0; } }
  private async caughtNow(lead = '') {
    const g = this.g, st = this.st!, h = this.prof!, C = this.course, p = g.player, n = st.caught++, q = h.group.position, seat = this.freeSeat(n > 0); g.ui.watch(null); g.ui.caption(null); g.audio.bad(); h.pace = 0; h.action = 'point'; this.stare(true); const a = Math.atan2(p.pos.x - q.x, p.pos.z - q.z); for (let i = 0; i < 24; i++) { h.group.rotation.y = dampAngle(h.group.rotation.y, a, 14, 0.016); await g.ui.wait(16); } h.group.rotation.y = a; p.yaw = a + Math.PI; g.cam.face(a + Math.PI + 0.35, p, 2.6);
    const L = (this.english ? SCOLD_EN : SCOLD)[Math.min(n, 2)].map((s) => s.replaceAll('{name}', g.s.d.name)); if (lead && !this.english) L[0] = lead + L[0]; await g.ui.talk(C.teacher, L); g.s.add('mood', -8 - n * 3); g.s.xp('social', -1);
    await g.ui.fade('', () => { this.stare(false); if (seat) g.places.sitAt(seat); this.setMode('talk'); this.spoke = true; }); g.ui.toast(`被老师当场批评：平时分 −5，心情 −${8 + n * 3}`, 'bad');
  }
  /** 被抓后坐哪：第一次就近，再犯坐第一排 */
  private freeSeat(first: boolean): Seat | null { const p = this.g.player.pos; let b: Seat | null = null, bd = 1e9; for (const s of this.room!.seats) { if (s.taken) continue; const d = first ? -s.z * 10 + Math.abs(s.x) : Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; b = s; } } return b; }

  /** 左上角的课程提示 */
  hudText(): { text: string; hot: boolean } | null { const c = this.cls; if (!c) return null; const end = `${hhmm(c.end)} 下课`; return this.here ? { text: `${COURSES[c.id].name} · ${COURSES[c.id].teacher}　${end}`, hot: false } : { text: `逃课中：${COURSES[c.id].name} · ${c.place} ${c.room}　${end}`, hot: true }; }
  /** 老师挡路 */
  collide(p: { x: number; z: number }, r: number) { const h = this.prof; if (!h) return; const dx = p.x - h.group.position.x, dz = p.z - h.group.position.z, d = Math.hypot(dx, dz), R = r + 0.25; if (d < R && d > 1e-3) { p.x += (dx / d) * (R - d); p.z += (dz / d) * (R - d); } }
}

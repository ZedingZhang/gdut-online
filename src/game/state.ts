// 可存档的游戏状态与数值规则。这里不碰渲染。
import type { Look } from '../actors/humanoid';
import { clamp } from '../util/math';
import { COURSES, MAJORS, SLOTS, TIMETABLE, type ClassDef, type CourseId, type MajorId } from './data';

export const TIME_SCALE = 12; // 现实 1 秒 = 游戏 12 秒
const KEY = 'gdut-day-save-v1';

export interface Mark { day: number; slot: number; course: CourseId; status: 'ok' | 'late' | 'absent'; score: number; /** 课堂上被批评扣掉的平时分 */ cut?: number }
/** 正在进行的一节课。时间都是那一天的小时数；quiz、rolls 是还没到的随堂测和点名；due 是赶回教室答到的期限，0 表示没有 */
export interface LessonState { day: number; slot: number; late: boolean; quiz: number[]; ok: number; rolls: number[]; called: number; caught: number; heard: number; due: number }
export interface ChatMsg { day: number; hour: number; from: string; text: string }
export interface Photo { spot: string | null; day: number; hour: number; img: string }
export interface SaveData {
  v: 1; name: string; look: Look; major: MajorId; dorm: string; day: number; hour: number; weather: 'sunny' | 'cloudy' | 'rain';
  money: number; sat: number; energy: number; mood: number; know: number; fit: number; social: number;
  bag: Record<string, number>; marks: Mark[]; quests: Record<string, number>; tracked: string; spots: string[]; cats: string[]; ach: string[]; canteens: string[]; photos: Photo[];
  walked: number; ridden: number; bestRun: number; bestHoop: number; enrolled: boolean; pos: [number, number, number, number]; flags: Record<string, number>;
  lesson?: LessonState; vx?: ChatMsg[];
}
export const newSave = (name: string, look: Look, major: MajorId, dorm: string): SaveData => ({
  v: 1, name, look, major, dorm, day: 0, hour: 9.2, weather: 'sunny', money: 600, sat: 72, energy: 88, mood: 78, know: 0, fit: 0, social: 0,
  bag: {}, marks: [], quests: {}, tracked: '', spots: [], cats: [], ach: [], canteens: [], photos: [], walked: 0, ridden: 0, bestRun: 0, bestHoop: 0, enrolled: false, pos: [351.5, 0, 470, -Math.PI], flags: {},
});

export const hhmm = (h: number) => { const m = Math.floor(((h % 24) + 24) % 24 * 60 + 1e-4); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const weekOf = (day: number) => Math.floor((day + 6) / 7); // 报到日是第 0 周的周日
export const weekday = (day: number) => day % 7;

export interface ClassNow extends ClassDef { id: CourseId; start: number; end: number; day: number }

export class GameState {
  constructor(public d: SaveData) {}
  static load(): SaveData | null { try { const s = localStorage.getItem(KEY); if (!s) return null; const d = JSON.parse(s) as SaveData; return d.v === 1 && typeof d.day === 'number' && d.look ? d : null; } catch { return null; } }
  /** 相册占空间，存不下时先丢最早的照片 */
  save(): boolean { for (;;) { try { localStorage.setItem(KEY, JSON.stringify(this.d)); return true; } catch { if (!this.d.photos.length) return false; this.d.photos.shift(); } } }
  static clear() { localStorage.removeItem(KEY); }

  add(k: 'sat' | 'energy' | 'mood', v: number) { this.d[k] = clamp(this.d[k] + v, 0, 100); }
  xp(k: 'know' | 'fit' | 'social', v: number) { this.d[k] = Math.max(0, this.d[k] + v); }
  /** 每 20 点升一级 */
  static level(v: number) { return Math.floor(v / 20) + 1; }

  /** 时间流逝对需求的影响。h 为小时；activity 决定消耗强度 */
  drain(h: number, activity: 'normal' | 'run' | 'rest' | 'study' | 'sleep') {
    const e = { normal: -3.6, run: -13, rest: 5, study: -6.5, sleep: 12.5 }[activity], s = { normal: -5, run: -8, rest: -4, study: -5, sleep: -2.6 }[activity], m = { normal: -1.2, run: 1.5, rest: 4, study: -2.5, sleep: 2.5 }[activity];
    this.add('sat', s * h); this.add('energy', (e + (this.d.sat < 12 && e < 0 ? -4 : 0)) * h); this.add('mood', (m + (this.d.sat < 15 ? -4 : 0)) * h);
  }
  get energyFactor() { return clamp(Math.min(this.d.energy / 25, 0.35 + this.d.sat / 18)); }

  classesOn(day: number): ClassNow[] {
    if (day < 1) return []; const m = MAJORS[this.d.major];
    return TIMETABLE[weekday(day)].map((c) => ({ ...c, id: c.course === 'A' ? m.a : c.course === 'B' ? m.b : c.course, start: SLOTS[c.slot].start, end: SLOTS[c.slot].end, day }));
  }
  marked(c: ClassNow) { return this.d.marks.find((m) => m.day === c.day && m.slot === c.slot); }
  /** 下一节还没上的课（今天剩余的，没有则为 null） */
  nextClass(): ClassNow | null { return this.classesOn(this.d.day).find((c) => !this.marked(c) && this.d.hour < c.start + 0.5) ?? null; }
  /** 现在能否签到某地点的课：课前 25 分钟到课后 30 分钟 */
  classAt(place: string): ClassNow | null { return this.classesOn(this.d.day).find((c) => c.place === place && !this.marked(c) && this.d.hour >= c.start - 25 / 60 && this.d.hour < c.start + 0.5) ?? null; }
  isLate(c: ClassNow) { return this.d.hour > c.start + 5 / 60; }
  mark(c: ClassNow, status: Mark['status'], score: number, cut = 0) { this.d.marks.push({ day: c.day, slot: c.slot, course: c.id, status, score, ...(cut ? { cut } : {}) }); }

  /** 一周的成绩：每门课 = 到课 40% + 随堂测 50% + 学识加成 10%，折算 5 分制绩点 */
  weekReport(week: number) {
    const first = (week - 1) * 7 + 1, rows = new Map<CourseId, { n: number; sum: number; late: number; absent: number }>();
    for (const m of this.d.marks) { if (m.day < first || m.day >= first + 7) continue; const r = rows.get(m.course) ?? { n: 0, sum: 0, late: 0, absent: 0 }; r.n++; if (m.status === 'late') r.late++; if (m.status === 'absent') r.absent++; r.sum += (m.status === 'ok' ? 40 : m.status === 'late' ? 28 : 0) + m.score * 50 + (m.status === 'absent' ? 0 : Math.min(10, 4 + this.d.know / 12)) - (m.cut ?? 0); rows.set(m.course, r); }
    const list = [...rows].map(([id, r]) => { const score = Math.max(0, Math.round(r.sum / r.n)); return { id, name: COURSES[id].name, score, gp: score >= 60 ? Math.round((score - 50) ) / 10 : 0, late: r.late, absent: r.absent }; });
    const gpa = list.length ? list.reduce((s, r) => s + r.gp, 0) / list.length : 0; return { list, gpa };
  }
}

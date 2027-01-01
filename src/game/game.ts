// 游戏主控：循环、交互、时间推进、任务与存档。场所里能做的事在 places.ts，小游戏在 play.ts。
import * as THREE from 'three';
import type { Engine } from '../engine/renderer';
import { QUALITY, type Quality } from '../engine/renderer';
import { glowTex } from '../engine/textures';
import { models } from '../engine/models';
import { AXLES } from '../actors/bike';
import { B, buildHumanShadow } from '../actors/figure';
import type { Input } from '../engine/input';
import type { Audio } from '../audio/audio';
import type { UI, MapMark } from '../ui/ui';
import type { World } from '../world/world';
import { doorPoint, Surf, type Campus, type Building, type Door } from '../world/campus';
import { Guide } from '../world/guide';
import { frameVista, Viewfinder } from './vistas';
import { Splashes } from '../world/splashes';
import { buildKiosk } from '../world/kiosk';
import { FollowCam, Player } from '../actors/player';
import { Human, buildHumanGeometry, speechAt, type Look } from '../actors/humanoid';
import { Crowd } from '../actors/crowd';
import { umbrella } from '../actors/umbrella';
import { Cat } from '../actors/cat';
import type { Room } from '../interior/room';
import { DormLife } from '../interior/dormLife';
import { EastDorm, NEIGHBOURS } from '../interior/eastDorm';
import { buildLevels } from '../interior/dormLevels';
import { dressResidents } from '../interior/dormResidents';
import { OUTSIDE, ResidentRoutes } from '../interior/residentRoutes';
import { exteriorPassages } from '../interior/passageView';
import { ACHIEVEMENTS, CATS, CHATS, CHATS_CAMO, CHATS_NIGHT, CHATS_RAIN, MAJORS, SPOTS, WEEKDAYS, COURSES, type CatDef } from './data';
import { GameState, TIME_SCALE, hhmm, weekOf, weekday, type SaveData } from './state';
import { DONE, PEOPLE, QUESTS, lookOf, questOf, type PersonDef } from './quests';
import { Play } from './play';
import { Places } from './places';
import { Lesson } from './lesson';
import { mapPlaces, routeMetres, walkRoute, type Destination, type MapPlace } from './navigation';
import { clamp, damp, dampAngle, pick, smooth, wrapPi } from '../util/math';

type V3 = [number, number, number];
export interface Person { def: PersonDef; h: Human; x: number; y: number; z: number; yaw: number }
interface Act { d: number; label: string; run: () => void | Promise<void>; key?: string }
export interface Settings { quality: Quality; volume: number; music: number; sens: number }
const SKEY = 'gdut-day-settings';
export const loadSettings = (): Settings => {
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const defaults: Settings = { quality: touch ? 'medium' : 'high', volume: 0.8, music: 0.5, sens: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem(SKEY) ?? '{}') as Partial<Settings>;
    const settings = { ...defaults, ...saved };
    if (!Object.hasOwn(QUALITY, settings.quality)) settings.quality = defaults.quality;
    return settings;
  } catch { return defaults; }
};

export class Game {
  readonly routes: ResidentRoutes;
  private readonly updateGates: () => void;
  private residents?: ReturnType<typeof dressResidents>;
  private contact = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x0b0b18, transparent: true, depthWrite: false }), 2);
  private splashes = new Splashes();
  private contactMatrix = new THREE.Matrix4();
  private foot = new THREE.Vector3();
  private contactSize = new THREE.Vector3();
  private speaker?: Person;
  private line: UI['dialogue'];
  private lineAge = 0;
  private locations: MapPlace[] = [];
  s!: GameState; player!: Player; cam: FollowCam; crowd: Crowd; people: Person[] = []; cats: { def: CatDef; cat: Cat }[] = []; play: Play; places: Places; lesson: Lesson; guide: Guide; room: Room | null = null; roomPeople: Human[] = [];
  time = 0; running = false; doing = false; settings: Settings; courier: V3; cardPos: V3; private card: THREE.Mesh; private parcel: THREE.Mesh; private umb: THREE.Group; private nav: Destination | null = null; route: V3[] = []; private routeT = 0; private hudT = 0; private saveT = 0; private photo = false; private finder: HTMLElement | null = null; private fov = 58; private sheltered = false; private shelterT = 0; private warned: Record<string, number> = {}; private roadD = 99; private back: { x: number; y: number; z: number; yaw: number } | null = null; titleCam = true; readonly viewfinder = new Viewfinder(); titleHour = this.viewfinder.shot.hour; private lastBell = -1; private shotReq = false; private idle = 0; private held = false;

  constructor(readonly engine: Engine, readonly input: Input, readonly ui: UI, readonly audio: Audio, readonly campus: Campus, readonly world: World) {
    this.contact.frustumCulled = false;
    this.contact.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    world.scene.add(this.contact, this.splashes.mesh);
    this.routes=new ResidentRoutes(campus,world.props.racks);
    this.updateGates=exteriorPassages(world.scene,this.routes);
    this.settings = loadSettings(); this.cam = new FollowCam(engine.camera);
    this.crowd = new Crowd(campus, world.props, QUALITY.high.crowd, QUALITY.high.rigs,
      Array.from(this.routes.gates.values(),g=>g.door),NEIGHBOURS.length);
    world.scene.add(this.crowd.group); this.play = new Play(this); this.places = new Places(this); this.lesson = new Lesson(this); this.guide = new Guide(campus); world.scene.add(this.guide.group); this.guide.group.visible = false;
    const node = (x: number, z: number): V3 => { const n = campus.nearestNode(x, z), g = campus.gn; return [g[n * 3], g[n * 3 + 1], g[n * 3 + 2]]; }, dry = (x: number, z: number): V3 => { for (let r = 0; r < 60; r += 1.5) for (let a = 0; a < 12; a++) { const p = { x: x + Math.cos(a / 1.9) * r, z: z + Math.sin(a / 1.9) * r }, s = campus.groundSurface(p.x, p.z); if (s !== Surf.Grass && s !== Surf.Pave && s !== Surf.Forest) continue; const q = { ...p }; if (campus.collider.resolve(q, 0, 0.5)) continue; return [p.x, campus.hillAt(p.x, p.z), p.z]; } return node(x, z); };
    const pt = campus.points.find((p) => p.n.includes('菜鸟')); this.courier = node(pt?.x ?? -445, pt?.z ?? 103); this.cardPos = dry(262, 60); world.scene.add(buildKiosk(campus, this.courier[0], this.courier[2]));
    for (const def of PEOPLE) {
      const look = lookOf(def), h = new Human(buildHumanGeometry(look), def.look.height ?? 1);
      h.attachShadow(buildHumanShadow(look));
      h.action = def.act; let p: V3, yaw = def.yaw; if (def.id === 'coach') { const s = this.play.start; p = [s.x + Math.cos(s.yaw) * 5.2, 0, s.z - Math.sin(s.yaw) * 5.2]; yaw = s.yaw - Math.PI / 2; } else if (def.id === 'drill') { const f = this.play.field; p = [f.x + 1, 0, f.z + 7]; yaw = Math.PI; } else p = def.exact ? [def.x, 0, def.z] : dry(...((n) => [n[0] + 1.3, n[2] + 0.8] as [number, number])(node(def.x, def.z))); h.group.position.set(...p); h.group.rotation.y = yaw; world.scene.add(h.group); this.people.push({ def, h, x: p[0], y: p[1], z: p[2], yaw }); }
    for (const def of CATS) { const cat = new Cat(def.col[0], def.col[1], def.id === 'tabby' || def.id === 'orange'), p = dry(def.x, def.z); cat.group.position.set(...p); cat.group.rotation.y = def.x; world.scene.add(cat.group); this.cats.push({ def, cat }); }
    this.card = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.004, 0.054), new THREE.MeshStandardMaterial({ color: 0xc4283a, emissive: 0x9e1626, emissiveIntensity: 0.8 })); this.card.position.set(this.cardPos[0], this.cardPos[1] + 0.12, this.cardPos[2]); this.card.scale.setScalar(2.2); this.card.visible = false; world.scene.add(this.card);
    this.parcel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.32), new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.9 })); this.parcel.position.set(0, 1.08, 0.36); this.parcel.castShadow = true; this.umb = umbrella(1); this.umb.visible = false;
    this.applySettings(true);
  }
  get majorName() { return MAJORS[this.s.d.major].name; }
  get outdoors() { return !this.room; }

  // ---------------------------------------------------------------- 开始与存档
  showVista(index: number, angle?: number) {
    this.viewfinder.select(index, angle);
    const v = this.viewfinder.shot, [x,,z] = v.eye;
    this.titleCam = true;
    this.titleHour = v.hour;
    this.world.sky.setWeather(v.weather ?? 'sunny');
    this.world.welcome?.setOpen(!!v.welcome);
    this.player.place(x,0,z,Math.PI);
    this.player.human.group.visible = false;
    this.crowd.populate(x,z,v.hour,v.weekday ? 1 : 0,v.weather === 'rain');
    this.shelterT = 0;
    frameVista(this.engine.camera,this.viewfinder,this.time);
  }

  begin(d: SaveData, fresh: boolean) {
    this.locations = mapPlaces(this.campus, d.dorm, this.courier, this.play.start, this.play.field);
    this.ui.setMapPlaces(this.locations);
    this.s = new GameState(d); this.setLook(d.look); this.leaveRoom(true);
    this.residents?.life.dispose();
    this.residents?.dispose();
    for (const g of this.routes.gates.values()) { g.user=undefined; g.inside=g.outside=0; }
    // 开局就有住户在校道和楼里，绝不等到玩家进楼才创建。
    const dorm=new EastDorm();
    buildLevels(dorm);
    const life=new DormLife(dorm,d.hour,this.routes,d.day);
    this.residents=dressResidents(this.world,life,glowTex());
    this.crowd.visitors=this.residents.bodies;
    this.world.welcome?.setTime(d.day, d.hour);
    const [x, y, z, yaw] = d.pos;
    const at = this.campus.restorePosition(x,y,z), floor = at.y;
    this.player.place(at.x, floor, at.z, yaw);
    this.player.human.group.visible = true;
    this.shelterT = 0;
    this.engine.camera.fov = this.cam.fov;
    this.engine.camera.updateProjectionMatrix();
    this.residents.pose(0,this.player.pos,d.weather==='rain');
    this.cam.pitch = fresh ? .045 : .16; this.cam.face(yaw, this.player); this.titleCam = false; this.running = true; this.world.sky.setWeather(d.weather); this.crowd.populate(at.x, at.z, d.hour, d.day, d.weather === 'rain'); this.route = []; this.nav = null; this.ui.showHud(true); this.refreshCarry(); this.lastBell = -1;
    if (fresh) { this.startQuest('enrol', false); setTimeout(() => this.ui.banner('报到日', '广东工业大学 · 大学城校区'), 500); } else this.ui.toast(`欢迎回来，${d.name}`);
  }
  setLook(look: Look) { this.player.setLook(look); }
  createPlayer(look: Look) {
    this.player = new Player(this.campus, look); this.world.scene.add(this.player.human.group); this.player.human.mesh.layers.enable(1); const g = this.player.human.group; g.add(this.umb, this.parcel); this.parcel.visible = false;
    this.player.onStep = (run) => {
      if (this.outdoors) this.splashes.step(this.player.human.phase);
      const p = this.player.pos, s = this.room ? Surf.Building : this.campus.surfaceAt(p.x, p.z, p.y);
      this.audio.step(s, run, !this.room && !this.sheltered && this.world.sky.wet.uWet.value > 0.4);
    };
    this.player.onLand = () => { if (this.outdoors) this.splashes.land(); this.audio.land(); };
    this.player.extraCollide = (p, y, r) => {
      if (this.room) {
        if (this.room.passage) this.residents?.life.collide(p,y,r,this.room.passage.venue);
        this.lesson.collide(p, r);
        return;
      }
      this.residents?.life.collide(p,y,r,OUTSIDE,this.player.riding ? this.player.yaw : undefined);
      this.crowd.collide(p, y, r, this.player.yaw, this.player.riding);
      this.world.traffic.collide(p, y, r);
      for (const q of this.people) if (q.h.group.visible && Math.abs(q.y - y) < 1.5) {
        const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz), R = r + 0.25;
        if (d < R && d > 1e-3) {
          p.x += (dx / d) * (R - d);
          p.z += (dz / d) * (R - d);
        }
      }
    };
  }
  save(silent = true) { if (!this.s) return; const p = this.back ?? { x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z, yaw: this.player.yaw }; this.s.d.pos = [p.x, p.y, p.z, p.yaw]; this.s.d.weather = this.world.sky.weather; const ok = this.s.save(); if (!silent || !ok) this.ui.toast(ok ? '进度已保存' : '浏览器存储空间不足，没能保存', ok ? 'good' : 'bad'); }
  applySettings(initial = false) {
    const s = this.settings, q = QUALITY[s.quality];
    if (initial || this.engine.quality !== s.quality) {
      if (this.engine.quality !== s.quality) this.engine.setQuality(s.quality);
      else this.engine.resize();
      this.world.applyQuality();
      this.crowd.setMax(q.crowd, q.rigs);
    }
    this.audio.setVolume(s.volume, s.music);
    this.input.sensitivity = s.sens;
    try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* 隐私模式下不保存设置 */ }
  }

  // ---------------------------------------------------------------- 任务、成就、钱
  questStep(id: string): number | undefined { return this.s.d.quests[id]; }
  startQuest(id: string, note = true) { if (this.s.d.quests[id] !== undefined) return; this.s.d.quests[id] = 0; const q = questOf(id); if (!this.s.d.tracked || this.s.d.quests[this.s.d.tracked] === DONE) this.s.d.tracked = id; if (note) { this.audio.quest(); this.ui.toast(`新任务：${q.title}`, 'good'); } this.route = []; this.routeT = 0; }
  advance(id: string) { const d = this.s.d, q = questOf(id), n = (d.quests[id] ?? 0) + 1; this.route = []; this.routeT = 0; if (n >= q.steps.length) { d.quests[id] = DONE; this.audio.quest(); this.ui.banner('任务完成', q.title); if (d.tracked === id) d.tracked = ''; q.done(this); if (!d.tracked) d.tracked = QUESTS.find((k) => d.quests[k.id] !== undefined && d.quests[k.id] !== DONE)?.id ?? ''; } else { d.quests[id] = n; this.audio.good(); this.ui.toast(q.steps[n].text(this)); } this.refreshCarry(); this.save(); }
  achieve(id: string) { if (this.s.d.ach.includes(id)) return; this.s.d.ach.push(id); const a = ACHIEVEMENTS.find((x) => x.id === id)!; this.audio.quest(); this.ui.toast(`成就达成：${a.name}（${a.desc}）`, 'good'); }
  /** 正数为支出，负数为收入；余额不足返回 false */
  pay(v: number, what: string): boolean { if (v > 0 && this.s.d.money < v) { this.ui.toast('校园卡余额不足', 'bad'); this.audio.bad(); return false; } this.s.d.money = Math.round((this.s.d.money - v) * 10) / 10; this.audio.coin(); this.ui.toast(`${what}：${v > 0 ? '−' : '+'}¥${Math.abs(v)}`); return true; }
  /** 同学发来微信：弹出通知，并存进手机 */
  vx(from: string, texts: string[]) { const d = this.s.d, L = (d.vx ??= []); for (const text of texts) L.push({ day: d.day, hour: d.hour, from, text }); while (L.length > 40) L.shift(); this.ui.message(from, texts); }
  refreshCarry() {
    this.parcel.visible = this.questStep('parcel') === 1;
    this.card.visible = this.questStep('card') === 0;
    if (this.room) this.player.human.hold = this.parcel.visible ? 2 : 0;
  }

  // ---------------------------------------------------------------- 时间
  /** 推进 h 小时，处理途中错过的课 */
  async skipHours(h: number, act: 'normal' | 'rest' | 'study' | 'sleep' | 'run') { const d = this.s.d; this.s.drain(h, act); d.hour += h; this.rollDay(); this.advanceResidents(h); this.checkMissed(); }
  async skipTo(hour: number, act: 'normal' | 'rest' | 'study' | 'sleep' | 'run', text: string) { const h = Math.max(0, hour - this.s.d.hour); await this.ui.fade(`${text}\n${hhmm(hour)}`, async () => { await this.skipHours(h, act); if (this.outdoors) this.repopulate(); }, 500); }
  private advanceResidents(h: number) {
    if (!this.residents || h<=0) return;
    this.residents.life.update(h*3600/TIME_SCALE,this.s.d.hour);
    this.residents.pose(.31,this.player.pos,this.world.sky.rain>.4);
  }
  repopulate() { const p = this.player.pos; this.crowd.populate(p.x, p.z, this.s.d.hour, this.s.d.day, this.world.sky.weather === 'rain'); }
  private rollDay() { const d = this.s.d; while (d.hour >= 24) { d.hour -= 24; d.day++; this.lastBell = -1; } }
  private checkMissed() { this.lesson.clock(); const d = this.s.d; for (const day of [d.day - 1, d.day]) for (const c of this.s.classesOn(day)) if (!this.s.marked(c) && !this.lesson.holds(c) && (day < d.day || d.hour >= c.start + 0.5)) { if (this.play.busy && c.id === 'pe') continue; this.s.mark(c, 'absent', 0); this.s.add('mood', -6); this.ui.toast(`缺勤：${COURSES[c.id].name}`, 'bad'); } }
  rollWeather() { const r = Math.random(), w = r < 0.58 ? 'sunny' : r < 0.82 ? 'cloudy' : 'rain'; this.world.sky.weather = w; this.s.d.weather = w; }
  /** 睡到第二天早上 */
  async sleep(hour = 7) { const d = this.s.d, late = d.hour < 6 ? d.hour + 24 : d.hour, h = 24 + hour - late; await this.ui.fade('晚安', async () => { this.s.drain(Math.min(h, 9), 'sleep'); if (h < 6) { this.s.add('energy', -(6 - h) * 9); this.s.add('mood', -8); } if (d.hour >= 6) d.day++; d.hour = hour; this.advanceResidents(h); this.lastBell = -1; this.checkMissed(); this.rollWeather(); if (weekday(d.day) === 0) this.pay(-350, '这周的生活费'); }, 1100); this.ui.banner(`${WEEKDAYS[weekday(d.day)]}`, `第 ${weekOf(d.day)} 周 · ${hhmm(d.hour)}`); if (this.questStep('enrol') === 5) this.advance('enrol'); this.save(); if (weekday(d.day) === 0 && d.day > 0) await this.places.weekReport(weekOf(d.day)); }
  /** 体力耗尽：醒来在校医院 */
  private async collapse(text: string) { if (this.doing) return; this.doing = true; this.play.stop(); await this.ui.fade(text, async () => { this.leaveRoom(true); this.player.setRiding(false); const d = this.campus.building('校医院').doors[0]; this.player.place(d.x + d.nx * 1.8, d.y, d.z + d.nz * 1.8, Math.atan2(d.nx, d.nz)); this.cam.face(this.player.yaw, this.player); await this.skipHours(3, 'rest'); this.s.d.energy = Math.max(this.s.d.energy, 45); this.s.d.sat = Math.max(this.s.d.sat, 35); this.s.add('mood', -12); this.repopulate(); }, 1200); this.pay(Math.min(20, this.s.d.money), '校医院葡萄糖'); await this.ui.talk('校医', ['醒啦？低血糖加疲劳，被同学扶过来的。', '年轻也不能这么熬，按时吃饭，按时睡觉。']); this.doing = false; }

  // ---------------------------------------------------------------- 进出房间
  enterRoom(r: Room, door: Door, at: { x: number; y?: number; z: number; yaw: number } = r.spawn) {
    // 先离开旧房间，再记录这次的出口，否则会被一并清掉
    this.leaveRoom(false);
    const distance=r.passage?3.19:2;
    const bp = { x: door.x + door.nx*distance, z: door.z + door.nz*distance };
    this.campus.collider.resolve(bp, door.y, .35);
    this.back = { x: bp.x, y: door.y, z: bp.z, yaw: Math.atan2(door.nx, door.nz) };
    this.player.setRiding(false);
    this.room = r;
    r.scene.add(this.player.human.group);
    if (r.access) r.scene.add(this.contact);
    r.life=this.residents?.life;
    this.residents?.attach(r);
    this.player.space = r;
    this.umb.visible = false;
    this.player.human.hold = this.parcel.visible ? 2 : 0;
    const sp = { x: at.x, z: at.z }, y = r.heightAt(sp.x,sp.z,at.y ?? 0);
    r.collider.resolve(sp, y, .35);
    this.player.place(sp.x, r.heightAt(sp.x,sp.z,y), sp.z, at.yaw);
    this.residents?.pose(0,this.player.pos);
    this.cam.pitch = .18;
    this.cam.face(at.yaw, this.player, 1.8);
  }
  leaveRoom(restore: boolean) {
    const r = this.room;
    if (!r) return;
    this.room = null;
    this.lesson.leave();
    this.places.sitting = null;
    this.player.unpack(false);
    for (const h of this.roomPeople) {
      r.scene.remove(h.group);
      h.mesh.skeleton.dispose();
    }
    this.roomPeople = [];
    this.world.scene.add(this.player.human.group);
    if (r.access) this.world.scene.add(this.contact);
    this.player.space = this.campus;
    this.player.human.action = 'move';
    this.player.frozen = false;
    this.residents?.attach(this.world);
    r.dispose();
    if (restore && this.back) {
      const b = this.back;
      this.player.place(b.x, b.y, b.z, b.yaw);
      this.cam.pitch = .16;
      this.cam.face(b.yaw, this.player);
      this.residents?.pose(0,this.player.pos,this.world.sky.rain>.4);
    }
    this.back = null;
  }
  async exitRoom() {
    await this.ui.fade('', () => {
      const sameGate=!!this.room?.passage;
      this.leaveRoom(true);
      if (!sameGate) this.repopulate();
    });
  }

  // ---------------------------------------------------------------- 导航
  target(includeNav = true): Destination | null {
    const due = this.lesson.goal; if (due) return due; if (includeNav && this.nav) return this.nav; const c = this.lesson.st ? null : this.s.nextClass(), d = this.s.d; if (c && d.enrolled && c.start - d.hour < 0.9) { const p = this.classPos(c.place); if (p) return { p, name: `${COURSES[c.id].name} · ${c.place}` }; }
    const id = d.tracked; if (id && d.quests[id] !== undefined && d.quests[id] !== DONE) { const st = questOf(id).steps[d.quests[id]], p = st?.at?.(this); if (p) return { p, name: questOf(id).title }; } return null;
  }
  classPos(place: string): V3 | null { if (place === '中心体育场') { const c = this.people.find((p) => p.def.id === 'coach')!; return [c.x, 0, c.z]; } if (!this.campus.hasBuilding(place)) return null; const d = this.campus.building(place).doors[0]; return doorPoint(d); }
  private setNav(destination: Destination | null) {
    this.nav = destination;
    this.route = [];
    this.routeT = 0;
  }

  /** 路线里还没走的部分：从玩家在当前这段路上的位置开始，不带身后的路口 */
  private get ahead(): V3[] {
    const r = this.route, p = this.player.pos; if (r.length < 2) return r; const [a, b] = r, dx = b[0] - a[0], dz = b[2] - a[2], k = clamp(((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (dx * dx + dz * dz || 1));
    return [[a[0] + dx * k, a[1] + (b[1] - a[1]) * k, a[2] + dz * k], ...r.slice(1)];
  }
  private updateRoute(dt: number) {
    const t = this.target(), p = this.player.pos;
    if (!t) { this.route = []; return null; }
    if (this.nav && t === this.nav && Math.abs(t.p[1] - p.y) < 1.5 && Math.hypot(t.p[0] - p.x, t.p[2] - p.z) < 3.2) {
      this.ui.toast(`已到达：${this.nav.name}`, 'good');
      this.setNav(null);
      return null;
    }
    this.routeT -= dt; const r = this.route; let off = 1e9; if (r.length > 1) { let bi = 0; for (let i = 0; i < Math.min(r.length - 1, 14); i++) { const [ax, , az] = r[i], dx = r[i + 1][0] - ax, dz = r[i + 1][2] - az, L2 = dx * dx + dz * dz || 1, k = clamp(((p.x - ax) * dx + (p.z - az) * dz) / L2), d = Math.hypot(p.x - ax - dx * k, p.z - az - dz * k) + Math.abs(r[i][1] + (r[i + 1][1] - r[i][1]) * k - p.y) * 2; if (d < off) { off = d; bi = i + (k > 0.98 ? 1 : 0); } } if (bi > 0) r.splice(0, bi); }
    if ((this.routeT <= 0 || !r.length) && (off > 9 || r.length < 2 || Math.hypot(r[r.length - 1][0] - t.p[0], r[r.length - 1][2] - t.p[2]) > 1)) {
      this.routeT = 1.2;
      this.route = walkRoute(this.campus, p, t.p);
      if (!this.route.length) this.route = [[p.x, p.y, p.z], t.p];
    }
    return t;
  }

  // ---------------------------------------------------------------- 交互
  private async askVolunteer() {
    const n = this.questStep('enrol');
    const step = n === undefined ? undefined : questOf('enrol').steps[n];
    const p = this.player.pos;
    const dist = (r: { x: number; z: number }) => Math.hypot(r.x-p.x, r.z-p.z);
    const rack = [...this.world.props.racks].sort((a,b) => dist(a)-dist(b))[0];
    const choice = await this.ui.menu('迎新服务站', '同学，欢迎来广工！想去哪儿？', [
      { name: '报到下一步', note: step?.text(this) ?? '已完成报到', right: '指路', off: !step },
      { name: '附近的共享单车', note: '到停车点按 E 扫码，骑行一次 ¥1.5', right: rack ? Math.round(dist(rack)) + ' 米' : '', off: !rack },
      { name: '校园地图', note: '找教学楼、宿舍和饭堂', right: '查看' },
    ]);
    if (choice === 0 && step) {
      this.s.d.tracked = 'enrol';
      this.setNav(null);
      this.ui.toast('志愿者给你指了路，' + step.text(this));
    } else if (choice === 1 && rack) {
      this.setNav({ name:'共享单车', p:[rack.x,0,rack.z] });
      this.ui.toast('已标出附近的共享单车停车点');
    } else if (choice === 2) this.openMap();
  }

  private outdoorActs(): Act[] {
    const p = this.player.pos, out: Act[] = [], add = (x: number, z: number, r: number, label: string, run: () => void | Promise<void>, y = 0, bias = 0) => { const d = Math.hypot(x - p.x, z - p.z); if (d < r && Math.abs(y - p.y) < 1.4) out.push({ d: d + bias, label, run }); };
    if (this.player.riding) { if (Math.abs(this.player.speed) < 5) return [{ d: 0, label: '下车还车', run: () => this.dismount() }]; return []; }
    for (const b of this.campus.buildings) { if (!b.campus || Math.abs(b.cx - p.x) > 110 || Math.abs(b.cz - p.z) > 110) continue; for (const d of b.doors) { const gap = d.porch ?? 1, x = d.x + d.nx * gap, z = d.z + d.nz * gap; if (Math.hypot(x - p.x, z - p.z) < 2.6) { const a = this.places.door(b, d); if (a) add(x, z, 2.6, a.label, a.run, d.y); } } }
    const desks = this.world.welcome?.desks;
    if (desks) for (const desk of desks) add(desk.x, desk.z, 2.15, '咨询迎新志愿者', () => this.askVolunteer());
    for (const q of this.people) if (q.h.group.visible) add(q.x, q.z, 2.3, `和${q.def.name}交谈`, () => q.def.talk(this), q.y, -0.6);
    for (const c of this.cats) { const g = c.cat.group.position; add(g.x, g.z, 1.9, this.s.d.cats.includes(c.def.id) ? `摸摸${c.def.name}` : '蹲下来摸摸猫', () => this.petCat(c), g.y, -0.5); }
    if (this.card.visible) add(this.cardPos[0], this.cardPos[2], 1.9, '捡起校园卡', () => { this.player.human.action = 'pet'; setTimeout(() => { this.player.human.action = 'move'; this.card.visible = false; this.advance('card'); }, 700); }, this.cardPos[1], -1);
    if (this.questStep('parcel') === 0) add(this.courier[0], this.courier[2], 4, '取包裹', async () => { await this.ui.talk('驿站店员', ['取件码？……好，三号架，这个大箱子，拿稳。']); this.advance('parcel'); }, this.courier[1], -1);
    for (const h of this.world.props.hoops) { const x = h.x + h.dx * 3, z = h.z + h.dz * 3; if (this.world.sky.rain < 0.5) add(x, z, 3.4, '投篮练习（10 球）', () => this.play.hoops(h), 0, 0.5); }
    for (const r of this.world.props.racks) {
      // 长车排两端也能扫码。骑手和行人看到同一排车位。
      if (Math.abs(r.x-p.x)>8 || Math.abs(r.z-p.z)>8) continue;
      const nearest = r.slots.reduce((a,b) => (a.x-p.x)**2+(a.z-p.z)**2 < (b.x-p.x)**2+(b.z-p.z)**2 ? a : b);
      add(nearest.x, nearest.z, 2.9, '扫码骑单车 ¥1.5', () => this.mount(), 0, 0.4);
    }
    for (const b of this.world.props.benches) add(b.x, b.z, 1.6, '坐下休息', () => this.places.bench(b), b.y, 0.3);
    const w = this.crowd.nearest(p.x, p.y, p.z, 1.9); if (w && !w.hello) out.push({ d: Math.hypot(w.x - p.x, w.z - p.z) + 0.7, label: '打个招呼', run: () => { w.hello = 2.6; const h = this.s.d.hour, rain = this.world.sky.rain > 0.5; this.player.human.action = 'wave'; setTimeout(() => { if (this.player.human.action === 'wave') this.player.human.action = 'move'; }, 1100); this.ui.toast(`同学：${pick(w.camo ? CHATS_CAMO : rain ? CHATS_RAIN : h > 20.5 || h < 5 ? CHATS_NIGHT : CHATS)}`); this.s.xp('social', 0.6); this.s.add('mood', 0.8); } });
    return out;
  }
  mount() { if (!this.pay(1.5, '共享单车')) return; this.player.setRiding(true); this.audio.bikeBell(); if (!this.s.d.flags.rideTip) { this.s.d.flags.rideTip = 1; this.ui.toast('W 踩踏，A/D 转向，Shift 加速，空格刹车，B 打铃，减速后 E 下车'); } }
  dismount() { this.player.setRiding(false); this.ui.toast('已锁车'); }
  private async petCat(c: { def: CatDef; cat: Cat }) { const h = this.player.human, g = c.cat.group.position; this.player.yaw = Math.atan2(g.x - this.player.pos.x, g.z - this.player.pos.z); this.player.frozen = true; h.action = 'pet'; c.cat.happy = 4; this.audio.meow(); await this.ui.wait(1700); this.s.add('mood', 6); const fed = (this.s.d.bag.catfood ?? 0) > 0; if (fed) { this.s.d.bag.catfood--; this.s.add('mood', 6); this.ui.toast('喂了一根猫条，它蹭了蹭你'); } await this.ui.wait(700); this.player.frozen = false; h.action = 'move'; if (!this.s.d.cats.includes(c.def.id)) { this.s.d.cats.push(c.def.id); this.ui.banner(c.def.name, c.def.line); this.s.xp('social', 3); if (this.s.d.cats.length >= CATS.length) this.achieve('cats'); this.save(); } }
  private roomActs(): Act[] {
    const r = this.room!, p = this.player.pos, out: Act[] = [];
    for (const s of r.spots) {
      if (r.access && !r.access.active(s,p)) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < s.r) out.push({ d, label: s.act === 'back' && this.lesson.st && this.lesson.here ? '从后门溜走' : s.label, run: () => this.places.roomAct(s.act) });
    }
    const seat = this.places.seatNear(p.x, p.z); if (seat) out.push({ d: Math.hypot(seat.x - p.x, seat.z - p.z) + 0.15, label: this.places.seatLabel(), run: () => this.places.sit(seat) }); return out;
  }
  async exec(run: () => void | Promise<void>) { this.doing = true; this.ui.prompt(null); try { await run(); } catch (e) { console.error(e); this.ui.toast('这个操作出错了，已取消', 'bad'); this.player.frozen = false; } this.doing = false; }

  // ---------------------------------------------------------------- 拍照
  private spotInView(): (typeof SPOTS)[number] | null { const c = this.engine.camera; let best: (typeof SPOTS)[number] | null = null, bd = 0.62; for (const s of SPOTS) { const d = Math.hypot(s.x - c.position.x, s.z - c.position.z); if (d > s.far) continue; const v = new THREE.Vector3(s.x, s.ty, s.z).project(c); if (d > s.r * 0.6 && (v.z > 1 || Math.abs(v.x) > 0.75 || Math.abs(v.y) > 0.95)) continue; const k = Math.max(0, d - s.r) / (d || 1), t = this.campus.collider.ray(c.position.x, c.position.y, c.position.z, c.position.x + (s.x - c.position.x) * k, c.position.y + (s.ty - c.position.y) * k, c.position.z + (s.z - c.position.z) * k); if (t < 0.97) continue; const q = d > s.r * 0.6 ? Math.hypot(v.x, v.y * 0.6) : 0.5; if (q < bd) { bd = q; best = s; } } return best; }
  private togglePhoto(on: boolean) { this.photo = on; this.ui.showHud(!on); this.player.frozen = on; this.player.human.action = 'move'; if (on) { this.fov = 58; this.finder = this.ui.overlay('finder', '<div><p class="hit"></p>左键 / 空格 拍照　滚轮变焦　F 收起相机</div>'); this.audio.open(); } else { this.finder?.remove(); this.finder = null; } }
  private updatePhoto(dt: number) { const i = this.input, c = this.engine.camera, p = this.player; void dt; this.fov = clamp(this.fov * Math.pow(1.08, i.wheel), 16, 80); this.cam.yaw -= i.dx * 0.0024 * i.sensitivity * (this.fov / 58); this.cam.pitch = clamp(this.cam.pitch + i.dy * 0.0024 * i.sensitivity * (this.fov / 58), -1.2, 1.2); const y = this.cam.yaw, q = Math.cos(this.cam.pitch); c.position.set(p.pos.x + Math.sin(y) * 0.25, p.pos.y + 1.62 * p.human.group.scale.y, p.pos.z + Math.cos(y) * 0.25); c.lookAt(c.position.x + Math.sin(y) * q, c.position.y - Math.sin(this.cam.pitch), c.position.z + Math.cos(y) * q); c.fov = this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); p.human.group.visible = false; const s = this.outdoors ? this.spotInView() : null; (this.finder!.querySelector('.hit') as HTMLElement).textContent = s ? `${s.name}${this.s.d.spots.includes(s.id) ? '（已打卡）' : ''}` : ''; if (i.hit('Mouse0') || i.hit('Space')) this.shotReq = true; if (i.hit('KeyF') || i.hit('Escape')) { this.togglePhoto(false); c.fov = 58; c.updateProjectionMatrix(); this.cam.snap(); } }
  /** 必须紧跟在渲染之后调用，此时画布内容还在 */
  private capture() { this.shotReq = false; const src = this.engine.renderer.domElement, cv = document.createElement('canvas'); cv.width = 480; cv.height = 300; const g = cv.getContext('2d')!, k = Math.min(src.width / 480, src.height / 300), w = 480 * k, h = 300 * k; g.drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, 480, 300); const s = this.outdoors ? this.spotInView() : null, d = this.s.d; d.photos.push({ spot: s?.id ?? null, day: d.day, hour: d.hour, img: cv.toDataURL('image/jpeg', 0.72) }); while (d.photos.length > 24) d.photos.shift(); this.audio.shutter(); const f = this.ui.overlay('flash', ''); setTimeout(() => f.remove(), 480); this.s.add('mood', 1);
    if (s?.id === 'lake' && this.world.sky.night > 0.7) this.achieve('night'); if (s && !d.spots.includes(s.id)) { d.spots.push(s.id); this.ui.banner(s.name, `校园打卡 ${d.spots.length} / ${SPOTS.length}`); this.audio.good(); this.s.add('mood', 5); if (d.spots.length >= 5) this.achieve('photo5'); if (d.spots.length >= 10) this.achieve('photo10'); } else this.ui.toast('照片已存进手机相册'); this.save(); }

  /** 鼠标锁定被 Esc 解除：浏览器此时不会送来 Esc 按键，要在这里接手 */
  lockLost() { if (!this.running || this.ui.busy || this.doing || this.play.busy) return; if (this.photo) { this.togglePhoto(false); this.engine.camera.fov = 58; this.engine.camera.updateProjectionMatrix(); this.cam.snap(); } else this.places.pause(); }

  // ---------------------------------------------------------------- 主循环
  private marks(): MapMark[] { const m: MapMark[] = [], d = this.s.d; for (const p of this.people) if (p.h.group.visible && ['photo', 'cat', 'rain', 'ball'].includes(p.def.id)) { const q = { photo: 'photo', cat: 'cats', rain: 'card', ball: 'hoop' }[p.def.id as 'photo']; if (d.quests[q] === undefined && d.enrolled) m.push({ x: p.x, z: p.z, icon: '!', col: '#c9953c' }); } const t = this.target(); if (t) m.push({ x: t.p[0], z: t.p[2], icon: '●', col: '#c4283a', label: t.name }); return m; }
  openMap() {
    const origin = this.back ?? this.player.pos;
    const current = this.target(), last = this.route.at(-1);
    const onRoute = !this.room && current && last && this.route.length > 1 &&
      last[0] === current.p[0] && last[1] === current.p[1] && last[2] === current.p[2];
    this.ui.bigmap({
      origin: { x: origin.x, y: origin.y, z: origin.z },
      yaw: this.back?.yaw ?? this.player.yaw,
      marks: this.marks().filter(m => !m.label).map(m => ({ name: '支线任务', p: [m.x, this.campus.heightAt(m.x, m.z, 0), m.z] })),
      places: this.locations,
      selected: this.nav,
      remaining: onRoute && (!this.nav || this.nav === current) ? this.ahead : undefined,
      automatic: this.target(false),
      rollCall: !!this.lesson.goal,
      commit: target => this.setNav(target),
    });
  }

  private hud(t: { p: V3; name: string } | null) {
    const d = this.s.d, c = this.s.nextClass(), W = { sunny: this.world.sky.night > 0.6 ? '晴夜' : '晴', cloudy: '多云', rain: '下雨' }[this.world.sky.weather]; let next: { text: string; hot: boolean } | null = null; const now = this.lesson.hudText(); if (now) next = now; else if (d.enrolled && c) { const m = Math.round((c.start - d.hour) * 60); next = { text: `${hhmm(c.start)} ${COURSES[c.id].name} · ${c.place} ${c.room}${m > 0 ? `　还有 ${m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分钟`}` : '　已开始上课！'}`, hot: m < 25 }; }
    const id = d.tracked, n = id ? d.quests[id] : undefined, st = id && n !== undefined && n !== DONE ? questOf(id).steps[n] : null;
    const len = t && this.outdoors ? routeMetres(this.player.pos, this.ahead) : 0;
    const left = this.lesson.left, cls = this.lesson.cls; this.ui.countdown(left > 0 && cls ? { left, where: `赶回 ${cls.place} ${cls.room}${this.outdoors ? ` · ${Math.round(len)} 米` : ''}` } : null); const dist = t ? (this.outdoors ? `${Math.round(len)} 米` : '') : '';
    this.ui.hud({ time: hhmm(d.hour), date: `${d.day ? `第 ${weekOf(d.day)} 周 ` : ''}${d.day ? WEEKDAYS[weekday(d.day)] : '报到日'} · ${W}`, next, quest: st ? { title: questOf(id).title, step: st.text(this), dist: t && t.name === questOf(id).title ? dist : '' } : null, sat: d.sat, energy: d.energy, mood: d.mood, money: d.money, stamina: this.player.stamina, exhausted: this.player.exhausted, keys: this.idle > 7 || !d.enrolled ? '<kbd>WASD</kbd>移动<kbd>Shift</kbd>跑<kbd>M</kbd>地图<kbd>Tab</kbd>手机<kbd>F</kbd>相机<kbd>Esc</kbd>菜单' : '<kbd>M</kbd>地图<kbd>Tab</kbd>手机<kbd>F</kbd>相机' });
    const {pos,yaw}=this.player;
    if (this.room?.access) this.ui.dormMap(this.room.access,pos,this.cam.yaw,yaw);
    else if (this.room) this.ui.minimap(this.back!.x,this.back!.z,this.cam.yaw,yaw,this.marks(),[],this.room.title);
    else this.ui.minimap(pos.x,pos.z,this.cam.yaw,yaw,this.marks(),this.ahead,
      t ? `${t.name}　${dist.replace(' ', '\u00a0')}` : this.whereAmI());
  }
  private whereAmI() { const p = this.player.pos; let best = '大学城校区', bd = 55; for (const b of this.campus.buildings) if (b.campus) { const d = Math.hypot(Math.max(b.box[0] - p.x, 0, p.x - b.box[2]), Math.max(b.box[1] - p.z, 0, p.z - b.box[3])); if (d < bd) { bd = d; best = b.name + '附近'; } } return best; }

  private conversation(dt: number) {
    const p = this.player, line = this.ui.dialogue;
    this.lineAge = line && line === this.line ? this.lineAge + dt : 0;
    this.line = line;
    // 只看当前台词的发言者，地图、手机和旁边的路人不会触发对话动作。
    const other = line?.who && !this.room && !this.photo && !this.play.busy && !p.riding
      ? this.people.find(q => q.h.group.visible && q.def.name === line.who && Math.abs(q.y - p.pos.y) < 1.4 &&
        (q.x - p.pos.x) ** 2 + (q.z - p.pos.z) ** 2 < 3 ** 2) : undefined;
    this.speaker = other;
    p.human.lookYaw = 0;
    p.human.lookPitch = clamp(this.cam.pitch * .4 - .05, -.4, .5);
    if (!other) return;
    const x = other.x - p.pos.x, z = other.z - p.pos.z, d = Math.hypot(x, z);
    if (d < .1) return;
    const face = Math.atan2(x, z);
    p.yaw = dampAngle(p.yaw, face, 7.5, dt);
    p.human.lookYaw = clamp(wrapPi(face - p.yaw), -.6, .6);
    const dy = p.pos.y - other.y + 1.63 * (p.human.group.scale.y - other.h.group.scale.y);
    p.human.lookPitch = clamp(Math.atan2(dy, d), -.32, .36);
  }

  tick(dt: number) {
    const s = this.s, d = s.d, p = this.player, i = this.input, held = this.held; this.held = this.ui.busy || this.doing; // 刚关掉窗口的那一帧不响应按键，免得 Esc、空格连着触发
    const free = !held && !this.ui.busy && !this.doing && !this.play.busy && !this.photo; this.idle = i.dx || i.dy || i.keys.size ? 0 : this.idle + dt;
    // 时间
    if (!this.ui.busy) { const h = (dt * TIME_SCALE) / 3600; d.hour += h; const run = Math.abs(p.speed) > 4.6 && !p.riding; s.drain(h, run ? 'run' : 'normal'); this.rollDay(); this.checkMissed(); if (this.world.sky.rain > 0.5 && this.outdoors && !this.sheltered && !(d.bag.umbrella > 0)) { s.add('mood', -14 * h); if (!this.warned.rain) { this.warned.rain = 1; this.ui.toast('下雨了，没带伞。连廊下面和室内可以避雨，服务中心有伞卖'); } }
      for (const [k, v, t] of [['sat', d.sat, '肚子饿了，去饭堂吃点东西吧'], ['energy', d.energy, '有点累了，找个长椅坐坐，或者回宿舍睡觉'], ['mood', d.mood, '心情低落，去湖边走走、摸摸猫吧']] as const) { if (v < 20 && !this.warned[k]) { this.warned[k] = 1; this.ui.toast(t, 'bad'); this.audio.bad(); } else if (v > 35) this.warned[k] = 0; }
      if (d.energy <= 0.5 && !this.doing) void this.collapse('眼前一黑……'); if (d.hour > 2.2 && d.hour < 4 && !this.doing && this.outdoors) void this.collapse('困得在路边睡着了……'); const wk = `gate${d.day}`; if (d.hour > 23 && d.hour < 23.2 && !this.warned[wk]) { this.warned[wk] = 1; this.ui.toast('已经十一点了，早点回宿舍休息'); } }
    // 上下课铃
    const M = Math.floor(d.hour * 60 + 1e-6), bells = [510, 605, 625, 720, 830, 925, 945, 1040, 1110, 1205]; if (M !== this.lastBell) { if (this.lastBell >= 0 && bells.includes(M) && d.day > 0 && weekday(d.day) % 6 !== 0) this.audio.bell(); this.lastBell = M; const c = s.nextClass(); if (c && d.enrolled) { const left = Math.round(c.start * 60) - M, k = `c${c.day}-${c.slot}`; if (left === 40 && !this.warned[k]) { this.warned[k] = 1; this.audio.open(); this.ui.toast(`课程提醒：${hhmm(c.start)} ${COURSES[c.id].name}，${c.place} ${c.room}`); } } }
    if (Math.random() < dt / 700) this.rollWeather(); for (const [id, n] of Object.entries(d.quests)) { if (n === DONE) continue; const st = questOf(id).steps[n]; if (st.when?.(this) && free) this.advance(id); }
    // 移动
    const px = p.pos.x, pz = p.pos.z;
    p.frozen = this.photo || this.places.sitting !== null || (this.play.cur?.freeze ?? false) || (this.doing && !this.play.busy) || this.ui.busy || (held && !this.play.busy);
    p.energyFactor = s.energyFactor;
    this.world.welcome?.setTime(d.day, d.hour);
    p.human.towing = !!models && d.quests.enrol <= 2 && !p.riding && !this.photo &&
      !this.play.busy && !this.parcel.visible && p.human.action === 'move' &&
      (this.outdoors || !!this.room?.access);
    this.conversation(dt);
    p.update(dt, i, this.cam.yaw, this.sheltered || this.room ? 0 : this.world.sky.wet.uWet.value);
    // 校道、门厅、教室、饭堂和东五走廊共用同一个时钟。
    if (!this.ui.busy && this.residents) {
      const place=this.room?this.room.passage?.venue:OUTSIDE;
      const player=p.riding ? {x:p.pos.x,y:p.pos.y,z:p.pos.z,bikeYaw:p.yaw} : p.pos;
      this.residents.life.update(dt,d.hour,place?player:undefined,place);
      this.residents.pose(dt,p.pos,this.world.sky.rain>.4);
    }
    const mv = Math.hypot(p.pos.x - px, p.pos.z - pz); if (mv < 3) { if (p.riding) { d.ridden += mv; if (d.ridden > 3000) this.achieve('rider'); } else { d.walked += mv; if (d.walked > 5000) this.achieve('walker'); } } if (Math.abs(p.speed) > 4.5 && !p.riding) s.xp('fit', dt * 0.012);
    this.play.update(dt); this.places.update(dt); this.lesson.update(dt);
    // 镜头
    if (this.photo) this.updatePhoto(dt); else if (this.play.cur?.cam) this.play.cur.cam(dt, this.engine.camera); else this.cam.update(dt, i, p, this.room ? this.room.maxCam : 9, this.speaker?.h.group);
    // 按键
    const sit = !!this.places.sitting, acts = free && !sit ? (this.room ? this.roomActs() : this.outdoorActs()).sort((a, b) => a.d - b.d) : []; if (free) { if (acts.length) { this.ui.prompt('E', acts[0].label); if (i.hit('KeyE')) void this.exec(acts[0].run); } else if (!sit) this.ui.prompt(null); if (i.hit('KeyM')) this.openMap(); else if (i.hit('Tab')) this.places.phone(); else if (i.hit('KeyF') && !p.riding && !sit) this.togglePhoto(true); else if (i.hit('Escape') || i.hit('KeyP')) this.places.pause(); if (i.hit('KeyB') && p.riding) this.audio.bikeBell(); } else if (!this.play.busy) this.ui.prompt(null);
    this.saveT += dt; if (this.saveT > 60 && free && this.outdoors) { this.saveT = 0; this.save(); }
  }

  /** 雨天、夜间和低画质下也能看清落脚点。两个接触阴影共用一次绘制。 */
  private contactShadows() {
    const p = this.player, h = p.human, mesh = this.contact;
    mesh.visible = !this.titleCam && h.group.visible && !this.photo;
    const sky = this.world.sky;
    const wet = mesh.visible && p.grounded && !this.sheltered ? sky.wet.uWet.value : 0;
    this.splashes.update(this.time, wet, sky.night, p.riding);
    if (!mesh.visible) return;
    const floor = p.space.heightAt(p.pos.x, p.pos.z, p.pos.y);
    const air = clamp(p.pos.y - floor);
    mesh.material.opacity = 0.55 * (1 - air);
    const scale = h.group.scale.y;
    for (let i = 0; i < 2; i++) {
      const pos = p.riding ? h.group.localToWorld(this.foot.set(0, 0, AXLES[i]))
        : h.bones[i ? B.footR : B.footL].localToWorld(this.foot.set(0, -0.07, 0.056));
      // 贴住鞋底中心，抬脚时缩小接触区域，落地时自然恢复。
      const support = p.space.heightAt(pos.x, pos.z, floor, true);
      const weight = p.riding ? 1 : 1 - 0.74 * smooth(0.01, 0.34, (pos.y - support - air) / scale);
      this.contactSize.set(p.riding ? 0.52 : 0.61, 1, p.riding ? 0.93 : 0.8).multiplyScalar(scale * weight * (1 + air));
      pos.y = support + 0.012;
      mesh.setMatrixAt(i, this.contactMatrix.makeRotationY(p.yaw).scale(this.contactSize).setPosition(pos));
      if (wet > 0.27) this.splashes.contact(i, pos, p.riding, p.speed, p.yaw, this.campus.surfaceAt(pos.x, pos.z, pos.y));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  frame(dt: number) {
    // 大地图完全覆盖 3D 场景，缩放和拖动由地图自己按需重绘。
    if (this.ui.mapOpen) { this.held = true; this.input.endFrame(); return; }
    this.time += dt;
    const w = this.world, hour = this.running ? this.s.d.hour : this.titleHour;
    if (this.running) this.tick(dt);
    else if (this.titleCam) frameVista(this.engine.camera,this.viewfinder,this.time);
    else this.player.update(dt,this.input,0);
    const p = this.player.pos, cam = this.engine.camera; cam.updateMatrixWorld(); this.shelterT -= dt; if (this.shelterT <= 0) { this.shelterT = 0.25; this.sheltered = !!this.room || this.campus.ceilingAt(p.x, p.z, p.y) < Infinity; let r = 99; for (const l of this.campus.lanes) for (let k = 0; k < l.length; k += 8) { const q = Math.hypot(l[k] - p.x, l[k + 1] - p.z); if (q < r) r = q; } this.roadD = r; }
    const focus = this.titleCam ? cam.position : p; this.audio.update(dt, { night: w.sky.night, rain: w.sky.rain, indoor: !!this.room, sheltered: this.sheltered, road: this.roadD, crowd: this.roomPeople.length / 20, speed: Math.abs(this.player.speed) });
    if (this.room) {
      w.sky.update(hour, dt, this.time, cam.position, p, true);
      const u = w.sky.mat.uniforms;
      const sky = (u.uMid.value as THREE.Color).clone().lerp(u.uHor.value as THREE.Color, .5);
      this.room.update(dt, hour, w.sky.night, w.scene.environment, sky, w.sky.weather === 'sunny' ? 0 : .7, p,
        QUALITY[this.engine.quality].reflect ? cam : undefined);
      for (const h of this.roomPeople) {
        if (this.room.access) h.group.visible = this.room.residentsVisible;
        if (h.group.visible) h.update(dt, h.pace);
      }
      if (this.room.access) this.contactShadows();
      this.engine.render(this.room.scene, 1, w.sky.night * .4);
    } else {
      this.updateGates();
      if (w.update(dt, this.time, hour, focus) && this.running) this.audio.honk(); const rain = w.sky.rain > 0.4, day = this.titleCam ? (this.viewfinder.shot.weekday ? 1 : 0) : this.s?.d.day ?? 0;
      this.crowd.setPlayer(this.player.yaw, this.player.speed, this.player.riding);
      this.crowd.update(dt, focus.x, this.titleCam ? 0 : p.y, focus.z, cam, hour, day, rain, w.sky.lightDir);
      for (const q of this.people) {
        const d = Math.hypot(q.x - p.x, q.z - p.z), speaking = q === this.speaker;
        const on = hour >= q.def.hours[0] && hour < q.def.hours[1] && !(this.play.busy && q.def.id === 'coach' && d < 1);
        const h = q.h;
        h.group.visible = on && d < 160 && !(this.titleCam && q.def.id === 'senior' && !this.viewfinder.shot.welcome);
        if (!h.group.visible || d > 60) continue;
        const face = Math.atan2(p.x - q.x, p.z - q.z), near = d < 5 && Math.abs(q.y - p.y) < 1.4;
        h.group.rotation.y = dampAngle(h.group.rotation.y, near ? face : q.yaw, speaking ? 7 : 4, dt);
        h.lookYaw = near ? clamp(wrapPi(face - h.group.rotation.y), -.55, .55) : 0;
        h.lookPitch = speaking ? -this.player.human.lookPitch : 0;
        h.speech = speaking && this.line ? damp(h.speech, speechAt(this.line.text, this.lineAge), 22, dt) : 1;
        h.action = speaking ? 'talk' : near && q.def.act !== 'wave' ? 'move' : q.def.act;
        h.update(dt, 0);
      }
      for (const c of this.cats) { const d = Math.hypot(c.cat.group.position.x - p.x, c.cat.group.position.z - p.z); c.cat.group.visible = d < 90; if (d < 40) c.cat.update(dt, p.x, p.z); } if (this.card.visible) { this.card.rotation.y += dt * 1.6; this.card.position.y = this.cardPos[1] + 0.3 + Math.sin(this.time * 2) * 0.06; }
      if (this.running) {
        const u = rain && !this.sheltered && (this.s.d.bag.umbrella ?? 0) > 0 && !this.player.riding && !this.photo && !this.play.busy;
        this.umb.visible = u;
        this.player.human.hold = this.parcel.visible ? 2 : u ? 1 : 0;
        const t = this.play.busy || this.photo || this.speaker ? null : this.updateRoute(dt);
        this.guide.update(this.time, this.ahead, p.x, p.y, p.z, t?.p ?? null);
      }
      this.contactShadows();
      w.renderReflection(this.time); this.engine.render(w.scene, w.sky.exposure, w.sky.night, w.sky.atmo);
    }
    if (this.shotReq) this.capture(); if (this.running) { this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.05; this.hud(this.outdoors ? this.target() : null); } } this.input.endFrame();
  }
}
export type { Building };

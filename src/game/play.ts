// 小游戏：800 米跑、投篮、军训队列。
import * as THREE from 'three';
import type { Game } from './game';
import { Shot, SPOTS, type Hoop } from './basketball';
import { basketball } from '../world/basket';
import { glowTex } from '../engine/textures';
import { B } from '../actors/figure';
import { Human } from '../actors/humanoid';
import { crowdLooks } from '../actors/crowd';
import { clamp, damp, dampAngle, lerp, wrapPi } from '../util/math';

const mmss = (s: number) => `${Math.floor(s / 60)}'${String(Math.floor(s % 60)).padStart(2, '0')}"`;
type Mini = { update(dt: number): void; end(): void; freeze: boolean; cam?: (dt: number, c: THREE.PerspectiveCamera) => void };

export class Play {
  cur: Mini | null = null; readonly start: { x: number; z: number; yaw: number }; readonly field: { x: number; z: number; ax: number; az: number };
  private ring: { p: [number, number][]; s: number[]; L: number };
  constructor(private g: Game) {
    let m = [...g.campus.tracks.find((t) => t.name.includes('中心体育场'))!.mid], area = 0; for (let i = 0; i < m.length - 2; i += 2) area += m[i] * m[i + 3] - m[i + 2] * m[i + 1]; if (area > 0) m = m.map((_, i) => m[m.length - 2 - (i & ~1) + (i & 1)]); /* 田径场一律逆时针跑，内场在左手边 */ const p: [number, number][] = [], s: number[] = []; let L = 0; for (let i = 0; i < m.length; i += 2) { if (i) L += Math.hypot(m[i] - m[i - 2], m[i + 1] - m[i - 1]); p.push([m[i], m[i + 1]]); s.push(L); } this.ring = { p, s, L };
    const [sx, sz, a] = this.at(L * 0.35); this.start = { x: sx, z: sz, yaw: a }; const d = g.campus.tracks.find((t) => t.name.includes('国防生'))!.mid; let cx = 0, cz = 0; for (let i = 0; i < d.length; i += 2) { cx += d[i]; cz += d[i + 1]; } this.field = { x: cx / (d.length / 2), z: cz / (d.length / 2), ax: 0, az: 1 };
  }
  get busy() { return !!this.cur; }
  /** 跑道弧长 → 位置与切线方向 */
  private at(s: number, off = 0): [number, number, number] { const r = this.ring; s = ((s % r.L) + r.L) % r.L; let i = 1; while (i < r.s.length - 1 && r.s[i] < s) i++; const t = (s - r.s[i - 1]) / (r.s[i] - r.s[i - 1] || 1), a = r.p[i - 1], b = r.p[i], dx = b[0] - a[0], dz = b[1] - a[1], q = Math.hypot(dx, dz) || 1; return [lerp(a[0], b[0], t) - (dz / q) * off, lerp(a[1], b[1], t) + (dx / q) * off, Math.atan2(dx, dz)]; }
  private project(x: number, z: number): [number, number] { const r = this.ring; let bs = 0, bd = 1e9; for (let i = 1; i < r.p.length; i++) { const [ax, az] = r.p[i - 1], dx = r.p[i][0] - ax, dz = r.p[i][1] - az, L2 = dx * dx + dz * dz, t = L2 ? clamp(((x - ax) * dx + (z - az) * dz) / L2) : 0, d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; bs = r.s[i - 1] + (r.s[i] - r.s[i - 1]) * t; } } return [bs, bd]; }
  update(dt: number) { this.cur?.update(dt); }
  stop() { this.cur?.end(); this.cur = null; this.g.ui.gameHud(null); this.g.ui.prompt(null); }

  // ---------------------------------------------------------------- 800 米
  async coach() {
    const g = this.g, c = g.s.classAt('中心体育场'); const k = await g.ui.talk('何教练', [c ? '来上体育课的？点名了！今天测八百米，绕田径场两圈。' : '想跑步？两圈八百米，我给你掐表。'], [{ text: '开始跑（Shift 冲刺，注意体力条）' }, { text: '我还没热身' }]); if (k !== 0) return;
    if (g.s.d.energy < 15 || g.s.d.sat < 10) { await g.ui.talk('何教练', ['你这脸色不对，先去吃点东西、歇一会儿再来。安全第一。']); return; }
    const time = await this.run(); if (time === null) { await g.ui.talk('何教练', ['中途停下了？没关系，下次再来。']); return; }
    const best = g.s.d.bestRun === 0 || time < g.s.d.bestRun; if (best) g.s.d.bestRun = time; const grade = time < 160 ? '优秀' : time < 195 ? '良好' : time < 240 ? '及格' : '还要练'; g.s.xp('fit', time < 160 ? 16 : 11); g.s.add('energy', -14); g.s.add('sat', -8); g.s.add('mood', 6); g.achieve('run'); if (time < 160) g.achieve('runfast');
    if (c) { g.s.mark(c, g.s.isLate(c) ? 'late' : 'ok', time < 160 ? 1 : time < 195 ? 0.85 : time < 240 ? 0.7 : 0.5); g.ui.toast('体育课已签到', 'good'); } await g.ui.talk('何教练', [`${mmss(time)}，${grade}！${best ? '个人最好成绩。' : ''}慢走两百米再坐下，别马上喝冰水。`]); if (c && g.s.d.hour < c.end) await g.skipTo(c.end, 'normal', '体育课结束');
  }
  private run(): Promise<number | null> {
    return new Promise((res) => {
      const g = this.g, p = g.player, D = this.ring.L * 2, s0 = this.project(this.start.x, this.start.z)[0]; p.setRiding(false); p.place(this.start.x, 0, this.start.z, this.start.yaw); g.cam.yaw = this.start.yaw; g.cam.snap(); p.stamina = 1; let t = -3, dist = 0, last = s0, off = 0, count = 4, prev = p.pos.clone();
      const rivals = [4.35, 4.9, 5.35].map((v, i) => { const L = crowdLooks()[i * 5 + 1], h = new Human(L.g, L.h); g.world.scene.add(h.group); return { h, v, s: 0, off: -1.2 + i * 1.15 - (i === 1 ? 0.6 : 0) }; });
      const finish = (r: number | null) => { this.stop(); res(r); };
      this.cur = { freeze: true, end: () => { rivals.forEach((r) => g.world.scene.remove(r.h.group)); }, update: (dt) => {
        t += dt; const c = Math.ceil(-t); if (t < 0 && c < count) { count = c; g.ui.banner(String(c), '绕田径场两圈，沿跑道逆时针方向跟着领跑的同学'); g.audio.click(); } if (t >= 0 && count > 0) { count = 0; g.ui.banner('跑！'); g.audio.whistle(); } this.cur!.freeze = t < 0;
        for (const r of rivals) { if (t > 0) r.s += r.v * dt * (1 + Math.sin(t * 0.3 + r.v) * 0.05); const [x, z, a] = this.at(s0 + r.s + 0.8, r.off); r.h.group.position.set(x, 0, z); r.h.group.rotation.y = a; r.h.update(dt, t > 0 ? r.v : 0); } if (t < 0) return;
        const [s, d] = this.project(p.pos.x, p.pos.z); let ds = s - last; if (ds < -this.ring.L / 2) ds += this.ring.L; else if (ds > this.ring.L / 2) ds -= this.ring.L; if (Math.abs(ds) < 12) dist += ds; last = s; off = d > 8 ? off + dt : 0; const v = p.pos.distanceTo(prev) / Math.max(dt, 1e-3); prev = p.pos.clone(); void v; const rank = 1 + rivals.filter((r) => r.s > dist).length;
        g.ui.gameHud([['用时', mmss(t)], ['路程', `${Math.max(0, Math.round(dist))} / ${Math.round(D)} 米`], ['圈数', `${Math.min(2, Math.floor(Math.max(0, dist) / this.ring.L) + 1)} / 2`], ['名次', `${rank} / 4`]]); g.ui.prompt('X', off > 0.5 ? '离开跑道了，快回去！' : '放弃');
        if (off > 7 || dist < -40) { g.ui.toast('离开跑道太久，成绩作废', 'bad'); return finish(null); } if (g.input.hit('KeyX')) return finish(null); if (dist >= D) { g.audio.whistle(); g.audio.good(); finish(t); }
      } };
    });
  }

  // ---------------------------------------------------------------- 投篮
  async hoops(h: Hoop) {
    const g = this.g; if (g.s.d.energy < 10) { g.ui.toast('手臂抬不起来了，先休息一下吧', 'bad'); return; } const made = await this.shoot(h); if (made === null) return; g.s.d.bestHoop = Math.max(g.s.d.bestHoop, made); g.s.xp('fit', 3 + made * 0.5); g.s.add('mood', 3 + made); g.s.add('energy', -5); if (made >= 6) g.achieve('hoop'); g.ui.banner(`命中 ${made} / 10`, made >= 8 ? '今天这手感，不去院队可惜了' : made >= 5 ? '有点东西' : '再来一轮就热了'); await g.skipHours(0.25, 'normal');
  }
  private shoot(h: Hoop): Promise<number | null> {
    return new Promise((resolve) => {
      const g = this.g, p = g.player, human = p.human, shot = new Shot(h);
      p.setRiding(false);
      const ball = basketball();
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x0b1420, transparent: true, depthWrite: false }));
      g.world.scene.add(ball, shadow);
      const power = g.ui.overlay('power', '<u></u><i></i>'), meter = power.querySelector('i')!, target = power.querySelector('u')!;
      const tolerance = 0.065 + Math.min(0.02, g.s.d.fit / 4000);
      const palm = new THREE.Vector3(), axis = new THREE.Vector3(), camera = new THREE.Vector3();
      let n = 0, made = 0, k = 0, direction = 1, ideal = 0, time = 0, result: number | null = null;
      let phase: 'aim' | 'charge' | 'release' | 'fly' = 'aim', landed = -1;
      const hud = () => g.ui.gameHud([['第几球', `${n + 1} / 10`], ['命中', String(made)], ['历史最佳', String(g.s.d.bestHoop)]]);
      const hold = () => {
        human.bones[B.handL].localToWorld(ball.position.set(0, -0.072, 0));
        human.bones[B.handR].localToWorld(palm.set(0, -0.072, 0));
        ball.position.lerp(palm, 0.5);
      };
      const setup = () => {
        const [ang, d] = SPOTS[Math.floor(n / 2)], c = Math.cos(ang), s = Math.sin(ang);
        const x = h.dx * c - h.dz * s, z = h.dz * c + h.dx * s;
        p.place(h.x + x * d, 0, h.z + z * d, Math.atan2(-x, -z));
        camera.set(p.pos.x + x * 2.45 + z * 0.86, 2.02, p.pos.z + z * 2.45 - x * 0.86);
        axis.set(z, 0, -x);
        ideal = 0.42 + d * 0.055;
        target.style.bottom = `${(ideal - tolerance) * 100}%`;
        target.style.height = `${tolerance * 200}%`;
        meter.style.height = '0%'; power.hidden = false;
        phase = 'aim'; k = time = 0; direction = 1; landed = -1;
        human.action = 'holdBall'; human.update(0.5, 0);
        hold(); hud(); g.ui.prompt('空格', '按住蓄力，松开出手（X 退出）');
      };
      setup();
      this.cur = {
        freeze: true,
        end: () => {
          for (const mesh of [ball, shadow]) {
            mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose();
          }
          power.remove(); human.action = 'move'; g.cam.snap(); resolve(result);
        },
        cam: (dt, c) => {
          c.position.lerp(camera, 1 - Math.exp(-9 * dt));
          const lift = phase === 'fly' ? clamp((ball.position.y - h.y) * 0.27, 0, 0.5) : 0;
          c.lookAt((h.x + p.pos.x) / 2, 2.14 + lift, (h.z + p.pos.z) / 2);
        },
        update: (dt) => {
          if (g.input.hit('KeyX')) return this.stop();
          const down = g.input.keys.has('Space') || g.input.keys.has('Mouse0');
          if (phase === 'aim' || phase === 'charge') {
            hold();
            if (down) {
              if (phase === 'aim') {
                phase = 'charge'; human.action = 'shoot';
                g.ui.prompt('空格', '进入绿色区时松开');
              }
              k = clamp(k + direction * dt * 0.95);
              if (k === 1 || k === 0) direction *= -1;
              meter.style.height = `${k * 100}%`;
            } else if (phase === 'charge') {
              phase = 'release'; human.action = 'release'; time = 0;
              power.hidden = true; g.ui.prompt('X', '退出投篮');
            }
          } else if (phase === 'release') {
            hold();
            time += dt;
            if (time >= 0.085) {
              shot.launch(ball.position, (k - ideal) / tolerance);
              phase = 'fly'; time = 0;
            }
          } else {
            time += dt;
            const scored = shot.scored;
            shot.advance(dt);
            ball.position.copy(shot.pos);
            ball.rotateOnWorldAxis(axis, dt * (landed < 0 ? 10 : -5));
            if (shot.impact) g.audio.rim();
            if (!scored && shot.scored) {
              made++; hud(); g.audio.swish(); g.world.props.swish(h, g.time);
              g.ui.prompt('X', (shot.board ? '打板命中' : shot.rim ? '弹框命中' : '空心入网') + ' · 退出投篮');
            }
            if (shot.bounce) {
              g.audio.bounce(clamp(shot.bounce / 7));
              if (landed < 0) {
                landed = time;
                if (!shot.scored) g.ui.prompt('X', (k < ideal ? '力道偏轻' : '力道偏重') + ' · 退出投篮');
              }
            }
            if (time > 0.48) human.action = 'move';
            if ((landed >= 0 && time - landed > 0.62) || time > 3.6) {
              if (++n >= 10) { result = made; return this.stop(); }
              setup();
            }
          }
          const height = ball.position.y;
          shadow.position.set(ball.position.x, 0.025, ball.position.z);
          shadow.scale.setScalar(0.54 + height * 0.21);
          shadow.material.opacity = 0.65 / (1 + 1.2 * height);
        },
      };
    });
  }

  // ---------------------------------------------------------------- 军训队列
  async instructor() {
    const g = this.g, k = await g.ui.talk('军训教官', ['列队！听口令做动作，动作要快、要齐。', '左转按 A，右转按 D，后转按 S，敬礼按 W，立正按空格。听清楚了吗？'], [{ text: '听清楚了！' }, { text: '报告，我想先喝口水' }]); if (k !== 0) return;
    if (g.s.d.energy < 12) { await g.ui.talk('军训教官', ['站都站不稳，先去树荫下休息，这是命令。']); return; }
    const score = await this.drill(); if (score === null) return; g.s.xp('fit', 4 + score * 0.6); g.s.xp('social', 3); g.s.add('energy', -10); g.s.add('mood', score >= 8 ? 8 : 2); if (score === 10) g.achieve('drill'); await g.ui.talk('军训教官', [score === 10 ? '十个口令全对，动作干净！出列，给大家做个示范！' : score >= 7 ? `${score} 个，不错，继续保持。` : `才对 ${score} 个。左右不分？回去对着镜子练！`]); await g.skipHours(0.75, 'normal');
  }
  private drill(): Promise<number | null> {
    return new Promise((res) => {
      const g = this.g, p = g.player, f = this.field, CMD = [['向左——转！', 'KeyA', 1], ['向右——转！', 'KeyD', -1], ['向后——转！', 'KeyS', 2], ['敬礼！', 'KeyW', 0], ['立正！', 'Space', 0]] as const; p.setRiding(false); p.place(f.x, 0, f.z, 0); g.cam.yaw = 0; g.cam.snap();
      const L = crowdLooks(), mates: { h: Human; lag: number }[] = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { if (r === 1 && c === 2) continue; const q = L[22 + ((r * 6 + c) % 6)], h = new Human(q.g, q.h); h.group.position.set(f.x + (c - 2) * 1.15, 0, f.z - (r - 1) * 1.3); g.world.scene.add(h.group); mates.push({ h, lag: 0.12 + Math.random() * 0.22 }); }
      const el = g.ui.overlay('order', '<b></b><div class="bar"><i></i></div><span></span>'), tx = el.querySelector('b')!, bar = el.querySelector('i') as HTMLElement, sp = el.querySelector('span')!; let i = 0, ok = 0, t = -1.2, cur: (typeof CMD)[number] | null = null, yaw = 0, my = 0, done = false, since = 9, lim = 2.2; g.audio.whistle(); tx.textContent = '稍息——立正！';
      const finish = (r: number | null) => { this.stop(); res(r); }, next = () => { if (i >= 10) return finish(ok); lim = lerp(2.3, 1.25, i / 9); cur = CMD[Math.floor(Math.random() * CMD.length)]; tx.textContent = cur[0]; sp.textContent = ''; t = 0; done = false; i++; since = 0; g.audio.click(); };
      this.cur = { freeze: true, end: () => { mates.forEach((m) => g.world.scene.remove(m.h.group)); el.remove(); p.human.action = 'move'; }, cam: (dt, c) => { void dt; c.position.set(f.x + 4.2, 3.1, f.z + 7); c.lookAt(f.x + 0.6, 1.0, f.z - 0.4); }, update: (dt) => {
        t += dt; since += dt; g.ui.gameHud([['口令', `${Math.min(i, 10)} / 10`], ['做对', String(ok)]]); g.ui.prompt('X', '退出队列'); if (g.input.hit('KeyX')) return finish(null); if (!cur) { if (t > 0) next(); }
        else { bar.style.width = `${clamp(1 - t / lim) * 100}%`; if (!done) for (const c of CMD) if (g.input.hit(c[1])) { done = true; my = wrapPi(my + (c[2] * Math.PI) / 2); if (c[1] === 'KeyW') p.human.action = 'wave'; if (c === cur) { ok++; sp.textContent = '好！'; g.audio.good(); } else { sp.textContent = '错了！'; g.audio.bad(); } break; } if (since - dt < 0.25 && since >= 0.25) yaw = wrapPi(yaw + (cur[2] * Math.PI) / 2); if (t > lim) { if (!done) { sp.textContent = '慢了！'; g.audio.bad(); my = yaw; } else my = yaw; if (t > lim + 0.55) { p.human.action = 'move'; next(); } } }
        p.yaw = dampAngle(p.yaw, my, 12, dt); p.sync(); for (const m of mates) { if (since > m.lag + 0.25) m.h.group.rotation.y = dampAngle(m.h.group.rotation.y, yaw, 12, dt); m.h.action = cur?.[1] === 'KeyW' && since > m.lag && since < 1.4 ? 'wave' : 'move'; m.h.update(dt, 0); }
      } };
    });
  }
}
void damp;

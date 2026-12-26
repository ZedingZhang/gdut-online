import { Vector3 } from 'three';
import { clamp } from '../util/math';

// 篮圈中心为原点，dx、dz 指向场内。场地模型与碰撞共用这组米制尺寸。
export interface Hoop { x: number; y: number; z: number; dx: number; dz: number }
export const BASKET = {
  offset: 1.575, height: 3.05, radius: 0.235, tube: 0.011, ball: 0.121,
  board: { z: -0.375, width: 1.8, depth: 0.05, bottom: 2.9, top: 3.95 },
};
export const SPOTS = [[0, 4.4], [-1.05, 4.8], [1.05, 4.8], [-0.7, 6.2], [0.7, 6.2]] as const;
const STEP = 1 / 240, GRAVITY = 9.81;
const { ball, radius, tube, board } = BASKET;

export class Shot {
  readonly pos = new Vector3();
  readonly velocity = new Vector3();
  private normal = new Vector3();
  private remainder = 0;
  private cooldown = 0;
  scored = false;
  rim = false;
  board = false;
  impact = 0;
  bounce = 0;
  constructor(private hoop: Hoop) {}

  /** 绿色区的半宽为一个单位。偏差只改变出手初速度，之后由碰撞决定落点。 */
  launch(from: Vector3, error: number) {
    this.pos.copy(from);
    this.remainder = this.cooldown = this.impact = this.bounce = 0;
    this.scored = this.board = this.rim = false;
    const h = this.hoop, v = this.velocity.set(h.x - from.x, 0, h.z - from.z);
    const distance = v.length(), duration = 0.78 + distance * 0.08;
    const excess = Math.max(0, Math.abs(error) - 1);
    const offset = clamp(error * (0.035 + 0.091 * excess), -2.6, 1.4);
    v.setLength((distance + offset) / duration);
    v.y = (h.y - from.y) / duration + GRAVITY * duration / 2;
  }

  advance(dt: number) {
    this.impact = this.bounce = 0;
    this.remainder += dt;
    while (this.remainder >= STEP - 1e-10) {
      this.remainder -= STEP;
      this.step();
    }
  }

  /** 把球心推回接触面，只反射射入表面的速度分量。 */
  private collide(x: number, y: number, z: number, separation: number, elasticity: number) {
    const n = this.normal.set(x, y, z), d2 = n.lengthSq();
    if (d2 >= separation * separation || d2 < 1e-12) return false;
    const d = Math.sqrt(d2);
    n.multiplyScalar(1 / d);
    this.pos.addScaledVector(n, separation - d);
    const v = this.velocity, speed = -v.dot(n);
    if (speed <= 0) return false;
    v.multiplyScalar(0.94).addScaledVector(n, speed * (0.94 + elasticity));
    if (speed > 0.45 && this.cooldown <= 0) {
      this.impact = speed;
      this.cooldown = 0.075;
    }
    return true;
  }

  private step() {
    const p = this.pos, v = this.velocity, h = this.hoop, previousY = p.y;
    this.cooldown -= STEP;
    p.addScaledVector(v, STEP);
    p.y -= 0.5 * GRAVITY * STEP * STEP;
    v.y -= GRAVITY * STEP;
    if (p.y < ball) {
      p.y = ball;
      if (v.y < -0.8) this.bounce = -v.y;
      v.set(v.x * 0.82, v.y < -0.25 ? -v.y * 0.62 : 0, v.z * 0.82);
    }
    if (p.y < h.y - 0.52 || p.y > board.top + ball) return;

    // 将球心变到篮板局部坐标系，求板面、棱与角上的最近点。
    const dx = p.x - h.x, dz = p.z - h.z;
    const u = dx * h.dz - dz * h.dx, w = dx * h.dx + dz * h.dz - board.z;
    const du = u - clamp(u, -board.width / 2, board.width / 2);
    const dw = w - clamp(w, -board.depth / 2, board.depth / 2);
    if (this.collide(du * h.dz + dw * h.dx, p.y - clamp(p.y, board.bottom, board.top),
      -du * h.dx + dw * h.dz, ball, 0.73)) this.board = true;

    // 篮圈是有厚度的圆环，沿径向投影到管线。球心下穿内孔时仅计一次。
    const x = p.x - h.x, z = p.z - h.z, r = Math.sqrt(x * x + z * z);
    if (r > 0 && Math.abs(p.y - h.y) < ball + tube) {
      const f = 1 - radius / r;
      if (this.collide(x * f, p.y - h.y, z * f, ball + tube, 0.56)) this.rim = true;
    }
    if (previousY > h.y && p.y <= h.y && r <= radius - tube - ball + 0.001) this.scored = true;
    if (this.scored && p.y <= h.y && v.y < 0) {
      // 进网后的阻尼和收口拉力。离开网底后恢复自由落体。
      const drag = Math.exp(-20 * STEP);
      v.x = v.x * drag - x * 115 * STEP;
      v.z = v.z * drag - z * 115 * STEP;
      v.y *= Math.exp(-2.8 * STEP);
    }
  }
}

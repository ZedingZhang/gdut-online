// 每种附件只构建一次。坐标系与窗格一致，原点在左下，+z 为墙外。
import * as THREE from 'three';
import { Mesher } from './geo';
import { makeRng } from '../util/math';

type Pt = [number, number, number];
export type Trim = 'awning' | 'louver' | 'condenser' | 'flowers' | 'linen' | 'shirts' | 'trousers' | 'ledge' | 'cage' | 'downpipe';

export function facadeTrim(kind: Trim) {
  const m = new Mesher().attr('color', 3), c = new THREE.Color();
  const fill = (start: number, tint: number) => {
    c.set(tint);
    for (let j = start; j < m.count; j++) m.ex('color', c.r, c.g, c.b);
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number) => {
    const start = m.count;
    m.box(x, z, y, y + h, w, d, 0, 1, true);
    fill(start, tint);
  };
  const panel = (p: Pt, q: Pt, r: Pt, s: Pt, tint: number, both = false) => {
    const n = new THREE.Vector3(...q).sub(new THREE.Vector3(...p)).cross(new THREE.Vector3(...r).sub(new THREE.Vector3(...p))).normalize();
    const start = m.quad(p, q, r, s, n.toArray());
    if (both) m.quad(q, p, s, r, n.negate().toArray());
    fill(start, tint);
  };
  const ink = 0x3b4952, rim = 0xb6c1c2;
  if (kind === 'awning') {
    // 上悬气窗绕顶轴向外推开，下缘有撑杆和窗锁。
    const pane = (a: number, b: number, y: number, top: number, off: number, color: number) => {
      const pt = (x: number, h: number): Pt => [x, h, off + 0.073 + (3.375 - h) * 0.49];
      panel(pt(a, y), pt(b, y), pt(b, top), pt(a, top), color, true);
    };
    pane(2.18, 3.12, 2.755, 3.38, 0, 0x6893ad);
    for (const x of [2.17, 3.085]) {
      pane(x, x + 0.046, 2.74, 3.38, 0.013, rim);
      panel([x, 2.75, 0.045], [x, 2.75, 0.38], [x, 2.79, 0.36], [x, 2.79, 0.045], ink, true);
    }
    box(2.65, 2.73, 0.377, 0.975, 0.06, 0.077, ink);
    box(2.65, 2.704, 0.401, 0.124, 0.045, 0.038, rim);
  } else if (kind === 'louver') {
    // 服务间的竖框、倾斜通风百叶。叶片留缝，侧面能看到实际进深。
    for (const x of [0.27, 1.05]) box(x, 1.03, 0.12, 0.055, 1.59, 0.21, ink);
    box(0.66, 1.05, 0.033, 0.78, 1.54, 0.045, ink);
    for (let i = 0; i < 10; i++) {
      const y = 1.053 + i * 0.155;
      panel([0.275, y, 0.225], [1.05, y, 0.225], [1.05, y + 0.128, 0.083], [0.275, y + 0.128, 0.083], rim, true);
    }
  } else if (kind === 'cage') {
    // 不锈钢防盗网：外挑半米，底部有托板，中间一道横杆
    const steel = 0xb9c0c4, a = .62, b = 3.18, y = .84, top = 2.72, out = .46;
    for (const h of [y, 1.46, 2.08, top - .03]) {
      box((a + b) / 2, h, out, b - a, .028, .028, steel);
      for (const x of [a, b]) box(x, h, out / 2, .028, .028, out, steel);
    }
    for (let i = 0; i <= 15; i++) box(a + (b - a) * i / 15, y, out, .017, top - y, .017, steel);
    for (const x of [a, b]) for (const z of [.12, .29]) box(x, y, z, .017, top - y, .017, steel);
    box((a + b) / 2, y - .02, out / 2, b - a, .02, out, 0x8b9294);
  } else if (kind === 'downpipe') {
    // 饭堂的雨水立管，每层两道管箍，接头略粗
    const start = m.count;
    m.rod([.12, 0, .1], [.12, 4.8, .1], .058, 8); m.rod([.12, 4.55, .1], [.12, 4.8, .1], .07, 8);
    fill(start, 0xd9d6cc);
    for (const h of [1.1, 3.4]) box(.12, h, .07, .17, .045, .15, ink);
  } else if (kind === 'condenser' || kind === 'ledge') {
    // 空调机、两个挂架、风扇和检修格栅。
    const x = 2.27, y = 2.854;
    box(2.43, 2.58, 0.196, 0.94, 0.557, 0.39, 0xdddcd0);
    for (const a of [2.1, 2.77]) box(a, 2.52, 0.196, 0.053, 0.068, 0.46, ink);
    const pt = (i: number, rad: number): Pt => [x + rad * Math.cos(i * Math.PI / 8), y + rad * Math.sin(i * Math.PI / 8), 0.397];
    for (let i = 0; i < 8; i++) panel(pt(i * 2, 0.217), pt(i * 2 + 1, 0.217), pt(i * 2 + 2, 0.217), [x, y, 0.397], 0x414e55);
    for (let i = -3; i <= 3; i++) {
      const dy = i * 0.057, hw = Math.sqrt(0.22 ** 2 - dy * dy);
      panel([x - hw, y + dy, 0.402], [x + hw, y + dy, 0.402],
        [x + hw, y + dy + 0.015, 0.402], [x - hw, y + dy + 0.015, 0.402], rim);
    }
    box(x, y - 0.04, 0.404, 0.08, 0.08, 0.01, 0x788690);
    box(2.693, 2.963, 0.398, 0.22, 0.069, 0.016, 0x457987);
    for (let i = 0; i < 5; i++) {
      const a = 2.60 + 0.044 * i;
      panel([a, 2.65, 0.398], [a + 0.019, 2.65, 0.398], [a + 0.019, 2.86, 0.398], [a, 2.86, 0.398], 0x727b7c);
    }
    if (kind === 'condenser') return m.build().translate(.4, -.59, 0);
    // 公寓外机放在两窗之间的混凝土搁板上，冷媒管从墙洞引出
    box(2.43, 2.43, .27, 1.3, .09, .54, 0xd8d3c8);
    const pipe = m.count; m.rod([2.02, 2.7, .12], [1.86, 3.18, .03], .022, 6); fill(pipe, 0xe9e6dc);
    return m.build().translate(1.37, -1.5, 0);
  } else if (kind === 'shirts' || kind === 'trousers') {
    // 一组衣架共用一个实例。沿衣肩转一个小角度，两片折面让衣料在侧光下有厚度。
    const shirt = kind === 'shirts', n = shirt ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const x = 1.38 + (i - (n - 1) / 2) * .61, tilt = (i % 2 ? -.32 : .38);
      const p = (u: number, h: number, d = 0): Pt => [x + u, h, .68 + u * tilt + d];
      const tint = i === 0 ? 0xffffff : i === 1 ? 0x516078 : 0xe1dbbc;
      box(x, 2.37, .68, .019, .16, .019, rim);
      if (!shirt && i === 1) {
        panel(p(-.21, 2.1), p(.21, 2.1), p(.19, 2.39), p(-.19, 2.39), tint, true);
        for (const s of [-1, 1]) {
          panel(p(s * .056, 1.39, .063), p(s * .241, 1.38, .03), p(s * .21, 2.1), p(0, 2.1), tint, true);
        }
      } else {
        const hem = [1.63,1.78,1.71][i];
        for (const s of [-1, 1]) {
          panel(p(0, hem, .068), p(s * .224, hem - .018), p(s * .19, 2.33), p(0, 2.407, .027), tint, true);
          panel(p(s * .19, 2.33), p(s * .20, 2.08), p(s * .318, 2.12, -.021), p(s * .269, 2.28), tint, true);
        }
        panel(p(-.076, 2.38, .029), p(-.043, 2.327, .041), p(.043, 2.327, .041), p(.076, 2.38, .029), ink, true);
      }
    }
  } else if (kind === 'flowers') {
    // 阳台栏杆外侧的挂盆。叶片以成簇的斜面造型，无透明排序和额外贴图。
    const random = makeRng(3607);
    for (const x of [0.41, 1.06]) box(x, 0.57, 0.116, 0.047, 0.34, 0.275, ink);
    box(0.73, 0.579, 0.206, 0.926, 0.264, 0.29, 0xb46845);
    box(0.73, 0.792, 0.206, 0.99, 0.066, 0.327, 0xe1a476);
    box(0.73, 0.845, 0.206, 0.915, 0.017, 0.269, 0x504337);
    for (let i = 0; i < 29; i++) {
      const x = 0.32 + 0.81 * random(), z = 0.12 + 0.18 * random();
      const a = random() * 6.28, dx = Math.cos(a), dz = Math.sin(a), h = 0.14 + 0.29 * random();
      const top: Pt = [x + 0.16 * dx, 0.86 + h, z + 0.16 * dz];
      const leaf = (k: number): Pt => [x + 0.1 * dx + k * dz, 0.86 + 0.58 * h, z + 0.1 * dz - k * dx];
      panel([x, 0.83, z], leaf(0.078), top, leaf(-0.078), [0x437638, 0x709444, 0x86a153, 0x345d34][i % 4], true);
      if (i % 4 === 0) {
        const [a, b, d] = top;
        panel([a, b - 0.058, d], [a + 0.051, b, d + 0.012], [a, b + 0.055, d], [a - 0.046, b, d - 0.01],
          i % 3 ? 0xf0ac8f : 0xf8e1b1, true);
      }
    }
  } else {
    // 搭在扶手上的毛巾，自顶向下逐渐松开。实例色由楼栋和房间决定。
    const pt = (i: number, j: number): Pt => {
      const [y, z] = [[0.54, 0.091], [0.59, 0.09], [0.63, 0.086], [0.85, 0.066], [1.09, 0.015],
        [1.184, -0.026], [1.184, -0.116], [0.86, -0.165]][j];
      const f = 1 - Math.min(1, j / 5);
      return [2.39 + i * 0.093, y + 0.012 * f * Math.sin(i * 1.2), z + f * Math.cos(i * 1.81) * 0.024];
    };
    for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) {
      panel(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), j === 1 ? 0x898999 : 0xffffff);
    }
  }
  return m.build();
}

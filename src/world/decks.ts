// 二、三层连廊平台、立柱、栏杆和台阶。
import * as THREE from 'three';
import { stairRuns, type Campus } from './campus';
import { Mesher } from './geo';
import { spatialMesh } from './visibility';
import * as T from '../engine/textures';

function stepMaterial(con: T.Pbr, night: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ map: con.map, normalMap: con.normalMap, color: 0xdcd6ca, roughness: .85 });
  m.onBeforeCompile = s => {
    s.uniforms.uNightK = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aStep; varying vec3 vStep;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStep = aStep;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNightK; varying vec3 vStep;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // 踏步前缘的两道防滑嵌条、石材分缝和间隔布置的低位引导灯。
        float edge = vStep.x, px = fwidth(edge) * .48 + .0001, py = fwidth(vStep.y) * .48 + .0001;
        float detail = 1. - smoothstep(.006,.038,max(px,py));
        float seam = abs(fract(vStep.y / 1.2 + .5) - .5) * 1.2;
        diffuseColor.rgb *= .98 + .05 * fract(floor(vStep.y / 1.2 + 1.) * .618);
        diffuseColor.rgb *= 1. - .29 * detail * (1. - smoothstep(.002,.006 + py,seam));
        float strip = 0., lamp = 0.;
        if (edge >= 0.) {
          float d = abs(abs(edge - .049) - .014);
          strip = detail * (1. - smoothstep(.005 - px,.006 + px,d));
          diffuseColor.rgb *= 1.12 - .29 * smoothstep(.065,.24,edge) - .64 * strip;
        } else {
          float wash = smoothstep(-.17,-.01,edge);
          diffuseColor.rgb *= .49 + .41 * wash;
          if (vStep.z > 0.) {
            vec2 d = abs(vec2(vStep.z - abs(vStep.y) - .25, edge + .068));
            float frame = (1. - smoothstep(.118 - py,.119 + py,d.x)) * (1. - smoothstep(.031 - px,.032 + px,d.y));
            diffuseColor.rgb *= 1. - .87 * frame;
            lamp = frame * (1. - smoothstep(.093 - py,.094 + py,d.x)) * (1. - smoothstep(.014 - px,.015 + px,d.y));
            lamp += .09 * exp(-24. * d.x * d.x - 84. * d.y * d.y);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor -= strip * .39;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.,.68,.33) * lamp * uNightK;');
  };
  return m;
}

export function buildDecks(c: Campus, night: { value: number }): THREE.Group {
  const g = new THREE.Group(), top = new Mesher(), side = new Mesher(), under = new Mesher(), bars = new Mesher(), hand = new Mesher();
  const pipe = new Mesher();
  for (const d of c.decks) {
    for (const p of d.polys) { top.flat(p, d.y + 0.02, 3); under.flat(p, d.y - 0.45, 4, false); p.forEach((r, i) => side.wall(r, d.y - 0.45, d.y + 0.02, i > 0, 3)); }
    for (const r of d.rails) {
      let u = 0;
      for (let i = 2; i < r.length; i += 2) {
        const ax = r[i - 2], az = r[i - 1], bx = r[i], bz = r[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue; const nx = -(bz - az) / L, nz = (bx - ax) / L;
        if (d.y===c.floor && ax>80 && ax<176 && az>-63 && az<30 &&
            bx>80 && bx<176 && bz>-63 && bz<30) {
          const n=Math.ceil(L/2.1);
          for (let j=0;j<=n;j++) {
            const x=ax+(bx-ax)*j/n, z=az+(bz-az)*j/n;
            pipe.rod([x,d.y,z],[x,d.y+1.12,z],.043,6);
          }
          for (const h of [.363,.61,.87,1.12]) {
            pipe.rod([ax,d.y+h,az],[bx,d.y+h,bz],h>1?.052:.032,6);
          }
          continue;
        }
        bars.quad([ax, d.y, az], [bx, d.y, bz], [bx, d.y + 1.02, bz], [ax, d.y + 1.02, az], [nx, 0, nz], [u, 0, u + L, 1]); u += L;
        hand.box((ax + bx) / 2, (az + bz) / 2, d.y + 1.0, d.y + 1.07, L + 0.05, 0.09, Math.atan2(nx, nz), 1, true);
      }
    }
  }
  const step = new Mesher().attr('aStep', 3);
  for (const s of c.stairs) {
    const base = Math.min(...s.y);
    for (const span of stairRuns(s)) {
      const {ax,az,dx,dz,half:h,length:L,start:ya,steps:n,solid} = span, yb = ya+span.rise;
      const ux=dx/L, uz=dz/L, nx=-uz, nz=ux, up=yb>=ya ? 1 : -1;
      const P = (t: number, w: number, y: number) => [ax + ux * t + nx * w, y, az + uz * t + nz * w];
      for (let k = 0; k < n; k++) {
        const t0 = (L * k) / n, t1 = (L * (k + 1)) / n, y0 = ya + ((yb - ya) * k) / n, y1 = ya + ((yb - ya) * (k + 1)) / n, y = Math.max(y0, y1);
        // 踏面朝上；从上方看 +n 侧在行进方向右手边
        step.quad(P(t0, h, y), P(t1, h, y), P(t1, -h, y), P(t0, -h, y), [0, 1, 0], [t0 / 2, 0, t1 / 2, s.w / 2]);
        const a = up > 0 ? 0 : t1 - t0, b = up > 0 ? t1 - t0 : 0;
        step.ex('aStep', a, h, 0, b, h, 0, b, -h, 0, a, -h, 0);
        if (Math.abs(y1 - y0) > 0.01) {
          const t = up > 0 ? t0 : t1, lo = Math.min(y0, y1), d = h * up;
          step.quad(P(t, -d, lo), P(t, d, lo), P(t, d, y), P(t, -d, y), [-ux * up, 0, -uz * up], [0, 0, s.w / 2, 0.08]);
          const lamp = (up > 0 ? k : n - 1 - k) % 4 === 1 ? h : 0;
          step.ex('aStep', lo - y, -d, lamp, lo - y, d, lamp, -.0001, d, lamp, -.0001, -d, lamp);
        }
      }
      const thick = solid ? 99 : 0.5, lo = (y: number) => Math.max(base, y - thick);
      for (const e of [-1, 1]) { // 梯段侧墙
        const q = e > 0 ? [[0, ya], [L, yb]] : [[L, yb], [0, ya]];
        side.quad(P(q[0][0], e * h, lo(q[0][1])), P(q[1][0], e * h, lo(q[1][1])), P(q[1][0], e * h, q[1][1] + 0.16), P(q[0][0], e * h, q[0][1] + 0.16), [nx * e, 0, nz * e], [0, 0, L / 3, 0.3]);
        if (solid && s.w>10) {
          // 横杆沿平台折线转折。中间两条分道扶手在每组台阶的端部弯回地面，平台上可以横向换道。
          const beam = (t: number,r: number,d=h-.075) => P(t,e*d,ya+(yb-ya)*t/L+r);
          const count = Math.ceil(L/2.28);
          for (let j=span.innerStart ? 1 : 0;j<=count;j++) {
            const t = j*L/count;
            pipe.rod(beam(t,0),beam(t,1.14),.053,8);
            pipe.rod(beam(t,.1),beam(t,.19),.086,8);
          }
          for (const r of [.36,.618,.876,1.14]) pipe.rod(beam(0,r),beam(L,r),r>1?.056:.037,8);
          if (s.lib) {
            // 图书馆正面三组白色侧梁和压顶。
            const a=e>0?0:L, b=L-a;
            for (const d of [h-.19,h+.02]) {
              const i=d<h ? b : a, j=L-i, normal=e*(d<h ? -1 : 1);
              side.quad(beam(i,-.03,d),beam(j,-.03,d),beam(j,.32,d),beam(i,.32,d),[nx*normal,0,nz*normal]);
            }
            side.quad(beam(a,.32,h+.02),beam(b,.32,h+.02),beam(b,.32,h-.19),beam(a,.32,h-.19),[0,1,0]);
          }
          if (span.rise!==0) {
            const inset = L/Math.round(L);
            const bar = (t: number,r: number) => beam(t,r,h*.5);
            for (const [t,d] of [[inset,1],[L-inset,-1]]) {
              pipe.rod(bar(t,0),bar(t,.99),.042,8);
              pipe.rod(bar(t,.99),bar(t+d*.035,1.058),.042,8);
              pipe.rod(bar(t+d*.035,1.058),bar(t+d*.105,1.089),.042,8);
              pipe.rod(bar(t,.075),bar(t,.186),.068,8);
            }
            pipe.rod(bar(inset+.102,1.089),bar(L-inset-.102,1.089),.043,8);
            if (L>6.5) pipe.rod(bar(L/2,0),bar(L/2,1.089),.042,8);
          }
          continue;
        }
        bars.quad(P(0, e * (h - 0.05), ya + 0.1), P(L, e * (h - 0.05), yb + 0.1), P(L, e * (h - 0.05), yb + 1.1), P(0, e * (h - 0.05), ya + 1.1), [nx, 0, nz], [0, 0, L, 1]);
        // 与平台共用拉丝金属扶手，沿梯段倾斜，端面仍然竖直。
        const start = hand.count, [x, , z] = P(L / 2, e * (h - .05), 0);
        const slope = (yb - ya) / L, normalY = 1 / Math.hypot(slope, 1);
        hand.box(x, z, ya + 1.047, ya + 1.122, L, .095, Math.atan2(nx, nz), 1, true);
        for (let j = start * 3; j < hand.pos.length; j += 3) {
          hand.pos[j + 1] += slope * ((hand.pos[j] - ax) * ux + (hand.pos[j + 2] - az) * uz);
          const y = hand.nor[j + 1] * normalY;
          if (y) { hand.nor[j] = -ux * slope * y; hand.nor[j + 1] = y; hand.nor[j + 2] = -uz * slope * y; }
        }
      }
      if (solid && Math.max(ya,yb)>=Math.max(...s.y)-.001) {
        const t = up > 0 ? L : 0, y = Math.max(ya, yb), d = h * up;
        side.quad(P(t, d, base), P(t, -d, base), P(t, -d, y), P(t, d, y), [ux * up, 0, uz * up], [0, 0, s.w / 3, (y - base) / 3]);
      } else if (!solid) {
        under.quad(P(0, -h, ya - 0.5), P(L, -h, yb - 0.5), P(L, h, yb - 0.5), P(0, h, ya - 0.5), [0, -1, 0], [0, 0, L / 4, 1]);
      }
    }
  }
  const dk = T.deckTex(), con = T.concreteTex();
  const mats: [Mesher, THREE.Material, boolean][] = [
    [top, new THREE.MeshStandardMaterial({ map: dk.map, normalMap: dk.normalMap, roughness: 0.88 }), true],
    [side, new THREE.MeshStandardMaterial({ map: con.map, color: 0xe2ddd2, roughness: 0.88, side: THREE.DoubleSide }), true],
    [under, new THREE.MeshStandardMaterial({ map: con.map, color: 0xcfcabf, roughness: 0.95, side: THREE.DoubleSide }), false],
    [pipe, new THREE.MeshStandardMaterial({ color:0xe4e8e8, metalness:.36, roughness:.32 }), true],
    [step, stepMaterial(con, night), true],
    [bars, new THREE.MeshStandardMaterial({ map: T.railTex(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.4 }), true],
    [hand, new THREE.MeshStandardMaterial({ color: 0xa8abac, roughness: 0.35, metalness: 0.7 }), false],
  ];
  for (const [m, mt, sh] of mats) { if (!m.count) continue; const me = spatialMesh(m, mt); me.castShadow = sh; me.receiveShadow = true; g.add(me); }
  const cg = new THREE.BoxGeometry(0.42, 1, 0.42).translate(0, 0.5, 0), im = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ map: con.map, color: 0xe8e3d8, roughness: 0.85 }), c.columns.length), M = new THREE.Matrix4();
  c.columns.forEach(([x, z, y], i) => im.setMatrixAt(i, M.makeScale(1, y - 0.45, 1).setPosition(x, 0, z))); im.castShadow = im.receiveShadow = true; g.add(im);
  return g;
}

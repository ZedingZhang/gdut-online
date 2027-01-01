// 大学城宿舍：长边生活阳台，短边外廊，折入楼梯平台。详见 docs/campus-references.md。
import * as THREE from 'three';
import { pointInPoly, type Building, type Poly, type Ring } from './campus';
import { at, balcony, bayCount, endWindow, entryWall, hallCount, openBay, wingBounds, FASCIA, BAY, type DormPlan } from './dormPlan';
import { outward, type ColoredMesher, type Edge, type Mesher } from './geo';
import type { Assemblies } from './architecture';

const porcelain = 0xf8f4e9, soffit = 0xf2e5d8, plaster = 0xeacabf;
export const PIPE = 0x94b7ab;
export const RAIL_BARS = [.33, .59, .85, 1.12];
export const RAIL_POSTS = [.061, 1.743, 1.857];
export const railRadius = (h: number) => h > 1 ? .04 : .031;
const guardHeight = 1.2;

/** 滴水沿从上缘往下染色，深浅随墙段变化。内底面另加少量暖色漫反射。 */
export function dormConcrete(map: THREE.Texture, night: { value: number }) {
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .88 });
  mat.color.setScalar(1.82);
  mat.onBeforeCompile = s => {
    s.uniforms.uDusk = night;
    s.vertexShader = 'varying vec3 vHouse; varying float vUp;\n' + s.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vHouse = position; vUp = normal.y;`);
    s.fragmentShader = 'varying vec3 vHouse; varying float vUp; uniform float uDusk;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // 层高 3.3 m，板上缘在标高上方 9 cm。只在板的竖向边沿留下流挂。
        float below = mod(.092-vHouse.y,3.3);
        float t = vHouse.x*.93+vHouse.z;
        if (below<.46 && abs(vUp)<.12) {
          float longStain = texture2D(map,vec2(t*.235,vHouse.y*.074)).r;
          float threads = texture2D(map,vec2(t*1.14+longStain*.32,vHouse.y*.088)).r;
          float drip = smoothstep(.50,.642,threads*.68+longStain*.32);
          float rust = smoothstep(.53,.63,longStain)*smoothstep(.51,.58,threads);
          float dye = .65*exp(-6.*below)+.24*exp(-1.52*below)+.11;
          diffuseColor.rgb *= 1.-dye*(.074+.41*drip);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.262,.103,.063),rust*dye*.72);
        }
        if (vUp<-.8) diffuseColor.rgb *= .79;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vUp<-.8) {
          float lamp = texture2D(map,vec2(t*.136,vHouse.y*.131)).r;
          totalEmissiveRadiance += diffuseColor.rgb * uDusk * vec3(.95,.886,.725)*(.029+.233*smoothstep(.436,.56,lamp));
        }`);
  };
  return mat;
}

// 每圈天井也有七层横栏。远景、天井和阴影只用一面带镂空的网格，
// 近处的实际圆管套在同一轴线上，避免切换距离时出现缝隙或双排横杆。
export function guardMaterial() {
  const w = 384, h = 128, data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const y = (j + .5) / h * guardHeight;
    const bar = RAIL_BARS.find(a => Math.abs(y - a) <= railRadius(a));
    for (let i = 0; i < w; i++) {
      const x = (i + .5) / w * BAY;
      if (!bar && (y > 1.12 || !RAIL_POSTS.some(a => Math.abs(x - a) < .03))) continue;
      const tone = bar ? 184 + 66 * (y - bar) / railRadius(bar) : 165;
      data.set([tone, tone, tone, 255], (j * w + i) * 4);
    }
  }
  const map = new THREE.DataTexture(data, w, h);
  map.wrapS = THREE.RepeatWrapping; map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4; map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, alphaTest: .43, side: THREE.DoubleSide, color: PIPE, roughness: .51, metalness: .19 });
}

function guard(m: Mesher, e: Edge, y: number) {
  const [ax, az] = at(e, 0, -.07), [bx, bz] = at(e, e.L, -.07);
  m.quad([ax,y,az], [bx,y,bz], [bx,y+guardHeight,bz], [ax,y+guardHeight,az],
    [e.nx,0,e.nz], [0,0,Math.max(1, Math.round(e.L/BAY)),1]);
}

function floor(m: ColoredMesher, rail: Mesher, p: Poly, y: number, tint: number, roof: boolean, hatches?: Ring[]) {
  const slab = hatches ? p.concat(hatches) : p;
  m.color(soffit).flat(slab, y - FASCIA, 3, false);
  m.color(roof ? 0xb9b8b0 : 0xdad4c8).flat(slab, y + .09, 3);
  if (hatches) for (const hatch of hatches) m.color(soffit).wall(hatch, y - FASCIA, y + .09, true);
  p.forEach((r, i) => {
    m.color(tint).wall(r, y - FASCIA, y + .09, i > 0, 3);
    for (const e of outward(r, i > 0)) guard(rail, e, y);
  });
}

// 一个楼翼独立布置楼梯棚，确保四根柱子都落在屋面上，不能架到天井或两栋之间。
export function shelterSites(p: Poly) {
  const sites: { x: number; z: number; hatch: Ring }[] = [];
  const { left, right, z } = wingBounds(p[0]);
  for (const side of [-1, 1]) {
    const end = side === -1 ? left : right;
    let x = end - 4.55 * side;
    const supported = () => [-2.8, 0, 2.8].every(dx => [-2.85, 0, 2.85].every(dz => pointInPoly(x + dx, z + dz, p)));
    while (Math.abs(x - end) < 18 && !supported()) x -= .5 * side;
    if (!supported()) continue;
    const hatch = Float32Array.of(x-2.165,z-1.19, x-2.165,z+1.19, x+1.5,z+1.19, x+1.5,z-1.19);
    sites.push({ x, z, hatch });
  }
  return sites;
}

function simpleShelter(m: ColoredMesher, rail: Mesher, x: number, z: number, y: number, tint: number) {
  const top = y + 2.86;
  for (const dx of [-2.8, 2.8]) for (const dz of [-2.85, 2.85]) {
    m.color(porcelain).box(x + dx, z + dz, y, top, .48, .48, 0, 3);
  }
  // 顶板下的两道横梁，和楼梯出口的矮墙。
  for (const dz of [-2.85, 2.85]) {
    m.color(soffit).box(x, z + dz, top - .62, top - .3, 6.1, .42, 0, 3, true);
    m.color(plaster).box(x, z + dz, y + .09, y + .78, 5.6, .18, 0, 3);
  }
  floor(m, rail, [Float32Array.of(x - 4.03, z - 4.33, x + 4.03, z - 4.33,
    x + 4.03, z + 4.33, x - 4.03, z + 4.33)], top, tint, true);
}

export function buildDorm(b: Building, plan: DormPlan, seed: number, facade: Mesher, m: ColoredMesher, rail: Mesher, parts?: Assemblies) {
  const east = b.name.startsWith('东'), accent = east ? 0xee946e : 0xbcbfbe;
  const wall = (e: Edge, st: number, y0: number, y1: number, start = 0, width = e.L, out = 0, bay = width, key = seed) => {
    const [x, z] = at(e, start, out), [u, v] = at(e, start + width, out);
    facade.quad([x,y0,z], [u,y0,v], [u,y1,v], [x,y1,z], [e.nx,0,e.nz], [0,y0,bay,y1]);
    for (let k = 0; k < 4; k++) facade.ex('aB', st, b.fh, bay, key);
  };
  for (const p of plan.ground) p.forEach((r, j) => {
    for (const e of outward(r, j > 0)) {
      const entry = b.doors.find(d => Math.abs((d.x - e.ax) * e.nx + (d.z - e.az) * e.nz) < .55 &&
        Math.abs((d.x - e.ax) * e.nz - (d.z - e.az) * e.nx - e.L / 2) <= e.L / 2 + .1);
      if (entry) {
        const x = (entry.x - e.ax) * e.nz - (entry.z - e.az) * e.nx;
        const a = Math.max(0, x - 2.5), c = Math.min(e.L, x + 2.5);
        if (a > .01) wall(e, 3.4, 0, b.fh - FASCIA, 0, a);
        wall(e, 3.45, 0, b.fh - FASCIA, a, c - a);
        if (c < e.L - .01) wall(e, 3.4, 0, b.fh - FASCIA, c, e.L - c);
      } else {
        wall(e, 3.4, 0, b.fh - FASCIA);
        if (j || !balcony(e)) continue;
        // 退进的架空层下方，连续边梁落在柱头上，红色消防管与给水管沿梁并排走。
        const y = b.fh - FASCIA, [cx, cz] = at(e, e.L / 2, 2.46);
        m.color(soffit).box(cx, cz, y - .24, y, e.L, .51, Math.atan2(e.nx, e.nz), 3, true);
        for (const [offset, radius, tint] of [[2.05, .066, 0xa54335], [1.86, .043, 0xdbe0d9]]) {
          const [ax, az] = at(e, 0, offset), [bx, bz] = at(e, e.L, offset);
          m.color(tint).rod([ax, y - .17, az], [bx, y - .17, bz], radius, 6);
        }
        const spans = Math.round(e.L / (2 * BAY));
        for (let i = 0; i < spans; i++) {
          const [x, z] = at(e, (i + .5) * e.L / spans, 2.08);
          // 贴在管底与梁间的窄托片，只能从下方看见。
          const a = .034, w = .31;
          const pt = (u: number, v: number) => [x + e.nz*u + e.nx*v, y - .235, z - e.nx*u + e.nz*v];
          m.color(0x737d7d).quad(pt(-a,-w), pt(a,-w), pt(a,w), pt(-a,w), [0,-1,0]);
        }
      }
    }
  });
  for (const d of b.doors) {
    for (const e of outward(entryWall(d), false)) wall(e, 3.45, 0, b.fh - FASCIA);
    // 值班窗紧挨门禁，滴水檐与窗台挑出墙砖。右侧留给原有的公告栏。
    const block = (x: number, y: number, out: number, w: number, h: number, depth: number, color: number) =>
      m.color(color).box(d.x + d.nz*x + d.nx*out, d.z - d.nx*x + d.nz*out, y, y+h, w, depth, Math.atan2(d.nx,d.nz), 2, true);
    block(-2, .99, .083, .88, 1.3, .084, 0x384a50);
    block(-2, 1.057, .134, .78, 1.176, .027, 0x749098);
    for (const x of [-2.19, -2, -1.81]) block(x, 1.057, .157, .021, 1.18, .03, 0x394b50);
    block(-2, 1.94, .163, .84, .038, .045, 0x36484b);
    block(-2, .945, .168, .98, .084, .284, 0xb4b6ae);
    block(-1.44, 1.11, .321, .178, .314, .106, 0x243338);
    block(-1.44, 1.28, .38, .123, .079, .014, 0x84dcb7);
    block(-1.44, 1.162, .38, .081, .071, .014, 0x859196);
  }
  const openings = new Map<Poly, Ring[]>();
  for (const p of plan.upper) {
    p.forEach((r, j) => {
      for (const e of outward(r, j > 0)) {
        if (j || !balcony(e)) {
          wall(e, 3.3, b.fh, b.h, 0, e.L, 0, e.L < 3 ? e.L : BAY * hallCount(e.L));
          if (e.L < 5 || j) continue;
          // 外廊一侧的方柱，向上贯穿各层，贴砖墙与横栏之间留缝。
          const count = Math.max(1, Math.round(e.L / 4));
          for (let k = 0; k < count; k++) {
            const [x, z] = at(e, .27 + k * e.L / count, .68);
            m.color(porcelain).box(x, z, b.fh, b.h - FASCIA, .4, .48, Math.atan2(e.nx, e.nz), 3);
          }
          continue;
        }
        // 成对的阳台缩进，服务间的百叶和高窗在外侧，实体隔墙将各开间连回主体。
        const n = bayCount(e.L), w = e.L / n, rot = Math.atan2(e.nx, e.nz);
        for (let k = 0; k <= n; k++) {
          const pier = k === 0 || k === n || !openBay(k) || !openBay(k - 1);
          const [x, z] = at(e, k * w, .42);
          m.color(pier ? porcelain : 0xece5dd).box(x, z, b.fh, b.h - FASCIA, pier ? .32 : .17, .92, rot, 3, false, { back: true });
          if (k === n) break;
          const window = endWindow(k,n);
          const style = openBay(k) ? (k % 3 === 2 && parts ? 3.02 : 3) : window ? 3.2 : 3.1;
          wall(e, style, b.fh, b.h, k * w, w, openBay(k) ? 0 : .73, BAY, seed + k + e.ax * .31);
        }
      }
    });
    for (const { x, z, hatch } of shelterSites(p)) {
      const deck = plan.deck.find(r => pointInPoly(x,z,r));
      if (!parts || !deck) {
        simpleShelter(m, rail, x, z, b.h, accent);
        continue;
      }
      // 在当前楼翼的屋面单独开洞，不修改楼下的挑板、天井、通行或遮雨轮廓。
      parts.put('ResidencePavilion', x, b.h, z, 0, 1, 1, 1, accent);
      if (!openings.has(deck)) openings.set(deck, []);
      openings.get(deck)!.push(hatch);
    }
  }
  for (const p of plan.deck) {
    m.color(0xc3c2ba).flat(p, .035, 3);
    for (let i = 1; i <= b.levels; i++) {
      const roof = i === b.levels;
      floor(m, rail, p, i * b.fh, i < 3 ? 0xf6ead4 : accent, roof, roof ? openings.get(p) : undefined);
    }
  }
}

// 与 buildDorm 中墙面编号对应。阳台以 3.6 米为基准，近景挂件按同一比例缩放。
export const DORM_WALL = /* glsl */ `
    bool balcony = st < 3.05, screen = st < 3.15 && !balcony, front = st >= 3.15 && st < 3.25;
    bool base = st > 3.35, hall = !base && st >= 3.25;
    float bay = st < 3.25 ? L : L / max(1., floor(L / (base ? 4.5 : 3.7) + .5));
    float bx = floor(p.x / bay), x = p.x - bx * bay;
    if (balcony && st > 3.01) {
      x = bay - x;
      fT.x = -fT.x;
      fS.x = -fS.x;
    }
    vec2 id = vec2(bx + vB.w, fl), q = vec2(x, y);
    float r = fh(id + 17.), b = min(x, bay - x);
    vec2 tile = abs(fract(p / vec2(.24, .12) + .5) - .5) * vec2(.24, .12);
    vec2 joints = (1. - smoothstep(vec2(.001),vec2(.003) + gW,tile)) * (.003 / (.003 + gW));
    float grout = max(joints.x,joints.y);
    fCol = mix(vec3(.84,.807,.737),vec3(.82,.693,.647),hall ? .84 : .17);
    if (base) {
      float plinth = 1. - smoothstep(.646,.659,y);
      fCol = mix(fCol, vec3(.285,.087,.063) * (.94 + .15*n), plinth);
      fCol = mix(fCol, vec3(.38,.355,.33), bandY(.655,.696,y));
    }
    fCol *= 1. - .31*grout;
    ao *= (.53 + .47 * smoothstep(.27,1.36,H-y)) * (.72 + .28 * smoothstep(.05,.6,y));
    if (balcony || screen || front) ao *= .62 + .38 * smoothstep(.05,.57,b);
    if (screen) {
      // 深灰色铝百叶。窄缝透光，斜叶片在远处逐渐合成平均亮度。
      float panel = bandX(.24,3.36,x)*bandY(.14,2.89,y);
      float inside = bandX(.30,3.30,x)*bandY(.19,2.83,y)*(1.-bandX(1.77,1.83,x));
      float detail = 1.-smoothstep(.011,.039,gW.y), pitch = fract((y + .013) * 10.);
      float blade = mix(.58, smoothstep(.10,.18,pitch)*(1.-smoothstep(.80,.92,pitch)),detail);
      fCol = mix(fCol,vec3(.089,.106,.113),panel);
      fCol = mix(fCol, vec3(.024,.029,.032) + vec3(.245,.259,.26)*blade*(.64+.47*pitch*detail),inside);
      fTilt.y += inside*blade*.59;
      fMetal = .26 * panel;
      fRough -= .31 * panel;
      fEmi += uNightK * step(r,uLit*.79) * vec3(1.,.55,.234) * inside * (1.-.81*blade) * (.28+.93*y/H);
    } else if (L > 2.95 && st < 3.44) {
      bool door = balcony || hall;
      float a = door ? .29 : .39, sill = door ? .08 : base ? .86 : .62;
      float end = door ? (balcony ? 2.47 : min(bay-.24,2.28)) : bay - a;
      g = recess(q, vec4(a,sill,end,2.67), balcony ? .18 : .107, h, lit);
      float u = (h.x-a)/(end-a);
      float frame = bandX(a+.062,end-.062,h.x)*bandY(sill+.071,2.605,h.y)*(1.-bandY(2.18,2.246,h.y));
      float mullion = (1.-bandX(.485,.515,u));
      if (!door) mullion *= (1.-bandX(.237,.256,u))*(1.-bandX(.744,.763,u));
      frame *= mullion;
      fCol = mix(fCol, vec3(.079,.106,.122)*lit, g);
      if (door) {
        float leaf = bandY(.16,2.18,h.y)*frame;
        vec3 color = mix(vec3(.07,.155,.188),vec3(.16,.215,.215),r);
        fCol = mix(fCol,color * lit,g*leaf);
        fCol = mix(fCol,vec3(.77,.74,.57),g * bandX(.44,.48,u)*bandY(1.,1.09,h.y));
        frame *= max(bandY(2.246,2.62,h.y),bandY(.82,2.115,h.y)*bandX(.547,.936,u));
      }
      glass(g * frame,id,vec3(.067,.112,.126),h,vec2(bay,H-.25),lit);
      if (!door) {
        // 窗外的防护格栅。减小远处的摩尔纹。
        float bars = (1. - smoothstep(.013,.052,gW.x)) * bandX(.04,.057,mod(x,.13));
        bars = max(bars,bandY(1.16,1.19,y)+bandY(1.97,2.,y))*g;
        fCol = mix(fCol,vec3(.223,.249,.254),bars);
        transmission = 1.-.84*bars;
      }
      if (hall && bay > 2.85 && bx < .5) {
        vec2 panel = vec2(x - bay + .48, y - 1.29);
        float cabinet = bandX(-.29,.29,panel.x) * bandY(-.416,.416,panel.y);
        fCol = mix(fCol,vec3(.52,.041,.024),cabinet);
        float inset = bandX(-.243,.243,panel.x) * bandY(-.36,.24,panel.y);
        float hose = bandY(.13,.2,length(vec2(panel.x,panel.y+.035)));
        fCol = mix(fCol,vec3(.081,.055,.05) + vec3(.19,.135,.1) * hose,inset);
        fCol = mix(fCol,vec3(.78,.73,.65),bandX(-.13,.13,panel.x) * bandY(.31,.345,panel.y));
      }
    }
    // 走廊灯和阳台灯各自亮起，保留黑窗。廊灯的光斑只落在该开间。
    if (!screen && !front && L > 2.95 && st < 3.44) {
      vec2 d = vec2(x - (hall ? 1.285 : (balcony ? 1.38 : bay*.5)), y - 2.765);
      float lamp = bandX(-.29,.29,d.x) * bandY(-.045,.045,d.y);
      float spill = exp(-1.43 * abs(d.y) - 1.27 * d.x*d.x/(1.+abs(d.y)));
      float power = uNightK * (base ? .58 : hall ? .86 : step(r,uLit*1.134));
      vec3 tint = mix(vec3(1.,.62,.309),vec3(.775,.961,1.),step(.29,fh(id+36.)));
      float bounce = balcony ? .204*(.54+.46*smoothstep(.07,1.4,b)) : .061;
      fEmi += tint * power * (bounce+.63*spill+2.19*lamp) * (1.-.71*fGl);
    }
`;

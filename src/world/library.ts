// 图书馆：深色立方体架在白色柱列和二层平台上，外墙随机挑出带橙/黄/白侧板的盒子窗。
import * as THREE from 'three';
import type { Campus } from './campus';
import { Mesher, outward } from './geo';
import { makeRng } from '../util/math';
import * as T from '../engine/textures';

export function buildLibrary(c: Campus, facade: THREE.Material, night: { value: number }): THREE.Group {
  const g = new THREE.Group(), b = c.building('图书馆'), [low, mid, cube] = b.slabs, r = makeRng(1958);
  const f = new Mesher().attr('aB', 4), white = new Mesher(), dark = new Mesher(), cols: Record<string, Mesher> = { o: new Mesher(), y: new Mesher(), w: new Mesher() };
  const brass = new Mesher(), light = new Mesher(), spill = new Mesher();
  const face = (style: number, y0: number, y1: number, e: ReturnType<typeof outward>[0]) => {
    f.quad([e.ax, y0, e.az], [e.bx, y0, e.bz], [e.bx, y1, e.bz], [e.ax, y1, e.az], [e.nx, 0, e.nz], [0, y0, e.L, y1]);
    for (let i = 0; i < 4; i++) f.ex('aB', style, 4.2, e.L, 19.5 + Math.floor(e.ax + e.az));
  };
  for (const p of low.polys) p.forEach((q, i) => {
    for (const e of outward(q, i > 0)) {
      face(12, low.y0, low.y1, e);
      const rot = Math.atan2(e.nx, e.nz), x = (e.ax + e.bx) / 2, z = (e.az + e.bz) / 2;
      dark.box(x, z, 0, 0.35, e.L, 0.24, rot);
      white.box(x, z, low.y1 - 1.09, low.y1 - 0.96, e.L, 0.38, rot, 1, true);
      const count = Math.max(1, Math.round(e.L / 3.3));
      for (let j = 0; j < count; j += 2) {
        const t = e.L * (j + .5) / count;
        const px = e.ax + e.nz * t, pz = e.az - e.nx * t;
        dark.box(px + e.nx * .089, pz + e.nz * .089, 2.14, 2.26, .45, .21, rot, 1, true);
        light.box(px + e.nx * .11, pz + e.nz * .11, 2.115, 2.151, .358, .164, rot, 1, true);
      }
    }
  });
  // 二层连续幕墙，框、腰梁、磨砂防撞带和基座。门洞不加凸起的竖梃。
  for (const p of mid.polys) p.forEach((q, i) => {
    for (const e of outward(q, i > 0)) {
      face(11, mid.y0, mid.y1, e);
      const rot = Math.atan2(e.nx, e.nz), count = Math.max(1, Math.round(e.L / 2.34));
      const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
      for (const y of [0.39, 2.98, 3.86]) dark.box(mx, mz, mid.y0 + y, mid.y0 + y + 0.098, e.L, 0.236, rot, 2, true);
      for (let j = 0; j < count; j++) {
        const x = e.ax + e.nz * j * e.L / count, z = e.az - e.nx * j * e.L / count;
        if (b.doors.some(d => (d.x - x) ** 2 + (d.z - z) ** 2 < 1.52 ** 2)) continue;
        dark.box(x, z, mid.y0 + 0.17, mid.y1, 0.112, 0.32, rot, 2, true);
        brass.box(x + e.nx * 0.17, z + e.nz * 0.17, mid.y0 + 0.35, mid.y1 - 0.16, 0.044, 0.028, rot);
      }
    }
  });
  for (const p of cube.polys) {
    white.flat(p, cube.y0, 4, false); dark.flat(p, cube.y1, 4);
    // 轮廓里有位于同一长边的测绘节点，柱网应按转角分段，避免接缝处出现重叠柱。
    const ring = p[0], corners: number[] = [];
    for (let i = 0; i < ring.length; i += 2) {
      const prev = (i + ring.length - 2) % ring.length, next = (i + 2) % ring.length;
      const x = ring[i], z = ring[i + 1], ax = x - ring[prev], az = z - ring[prev + 1];
      const bx = ring[next] - x, bz = ring[next + 1] - z;
      if (Math.abs(ax * bz - az * bx) > .2 * Math.hypot(ax, az) * Math.hypot(bx, bz)) corners.push(x, z);
    }
    for (const e of outward(corners.length >= 6 ? Float32Array.from(corners) : ring, false)) {
      const n = Math.max(1, Math.round((e.L - 2.2) / 8)), rot = Math.atan2(e.nx, e.nz), ux = e.nz, uz = -e.nx;
      // 檐口、深浅两道梁和柱头。两根柱子之间的灯具与地面、天花的光斑共用同一坐标。
      const roof = cube.y0, floor = mid.y0;
      const at = (t: number, d: number): [number, number] => [e.ax + ux * t - e.nx * d, e.az + uz * t - e.nz * d];
      const beam = (m: Mesher, d: number, h: number, depth: number) =>
        m.box(...at(e.L / 2, d), roof - h, roof + 0.02, e.L - 2 * d + depth, depth, rot, 2, true);
      beam(dark, 0.09, 0.172, 0.26);
      beam(white, 1.1, 0.291, 0.82);
      beam(brass, 2.84, 0.103, 0.17);
      // 幕墙相对上方挑檐退进约 9 米。横梁从柱头接至沿幕墙的内边梁。
      beam(white, 8.67, 0.254, 0.54);
      const pitch = (e.L - 2.2) / n;
      for (let k = 0; k < n; k++) {
        const t = k * pitch + 1.1, [x, z] = at(t, 1.1);
        white.box(x, z, 0, roof, 1, 1.3, rot, 3);
        dark.box(x, z, 0, 0.32, 1.14, 1.44, rot, 3);
        dark.box(x, z, floor, floor + 0.21, 1.075, 1.375, rot);
        brass.box(x, z, floor + 0.21, floor + 0.264, 1.09, 1.39, rot);
        dark.box(x, z, roof - 0.55, roof - 0.452, 1.18, 1.49, rot, 1, true);
        white.box(x, z, roof - 0.465, roof - 0.195, 1.51, 1.86, rot, 3, true);
        if (k) white.box(...at(t, 4.88), roof - 0.19, roof, 0.34, 7.58, rot, 2, true);
        c.collider.addCircle(x, z, 0.7, roof);
        // 四角只放一盏灯，避免两个方向的灯架相互穿插。
        if (k === n - 1) continue;
        const center = t + pitch / 2;
        const [lx, lz] = at(center, 4.49);
        dark.box(lx, lz, roof - 0.119, roof, 1.87, 0.46, rot, 1, true);
        for (const offset of [-0.105, 0.105]) light.box(...at(center, 4.49 + offset),
          roof - 0.15, roof - 0.115, 1.68, 0.088, rot, 1, true);
        const pool = (y: number, a: number, d: number, side: number) => {
          const pt = (i: number, j: number) => [lx + ux * i - e.nx * j, y, lz + uz * i - e.nz * j];
          spill.quad(pt(-a, -d * side), pt(a, -d * side), pt(a, d * side), pt(-a, d * side), [0, side, 0]);
        };
        pool(roof - 0.012, 2.38, 1.52, -1);
        pool(floor + 0.035, Math.min(4.18, pitch * 0.72), 3.88, 1);
      }
    }
    p.forEach((q, i) => { for (const e of outward(q, i > 0)) {
      face(2, cube.y0, cube.y1 + 1.1, e);
      if (e.L < 6) continue;
      const rot = Math.atan2(e.nx, e.nz), ux = e.nz, uz = -e.nx;
      // 盒子窗：在 9 列 × 5 层的格子里随机挑，互不重叠
      const cw = e.L / 9;
      for (let row = 0; row < 5; row++) for (let col = 0; col < 9; col++) {
        if (r() > 0.3) continue;
        const span = r() < 0.4 && col < 8 ? 1.75 : 0.9, w = cw * span, u = (col + 0.5 * Math.max(1, span)) * cw, y = cube.y0 + 0.7 + row * 4.2, h = 2.7, d = 1.1 + r() * 1.2;
        if (u + w / 2 > e.L - 0.8) continue;
        const cx = e.ax + ux * u + e.nx * (d / 2), cz = e.az + uz * u + e.nz * (d / 2), key = r() < 0.42 ? 'o' : r() < 0.55 ? 'y' : 'w', m = cols[key];
        m.box(cx, cz, y, y + 0.22, w, d, rot, 2, true); m.box(cx, cz, y + h, y + h + 0.22, w, d, rot, 2, true);
        for (const s of [-1, 1]) m.box(cx + ux * s * (w / 2 - 0.1), cz + uz * s * (w / 2 - 0.1), y + 0.2, y + h, 0.2, d, rot, 2);
        // 彩色挑窗共用主楼材质。玻璃只用一个面，外框、气窗和窗台使用独立的实体截面。
        const width = w - 0.4, px = cx + e.nx * (d / 2 - 0.28), pz = cz + e.nz * (d / 2 - 0.28);
        const point = (t: number, v: number) => [px + ux * t, y + v, pz + uz * t];
        const a = width / 2;
        f.quad(point(-a, 0.22), point(a, 0.22), point(a, h), point(-a, h), [e.nx, 0, e.nz], [0, 0, width, h - 0.22]);
        for (let i = 0; i < 4; i++) f.ex('aB', 10, h - 0.22, width, row * 13 + col + 0.5);
        const panels = Math.max(1, Math.round(width / 1.48));
        for (let j = 0; j <= panels; j++) {
          const offset = (j / panels - 0.5) * (width - 0.07);
          dark.box(px + ux * offset + e.nx * 0.04, pz + uz * offset + e.nz * 0.04, y + 0.21, y + h, 0.078, 0.13, rot, 2);
        }
        for (const v of [0.22, h - 0.61, h - 0.08]) dark.box(px + e.nx * 0.05, pz + e.nz * 0.05, y + v, y + v + 0.08, width, 0.14, rot, 2, true);
        white.box(px + e.nx * 0.16, pz + e.nz * 0.16, y + 0.22, y + 0.26, width, 0.35, rot, 2, true);
        if (span > 1) col++;
      }
    } });
  }
  // 屋顶的白、橙色小屋与花架
  const [x0, z0, x1, z1] = b.box;
  for (let i = 0; i < 9; i++) { const x = x0 + 8 + (x1 - x0 - 16) * r(), z = z0 + 8 + (z1 - z0 - 16) * r(); (r() < 0.4 ? cols.o : cols.w).box(x, z, cube.y1, cube.y1 + 2.4 + r() * 1.4, 5 + r() * 6, 4 + r() * 5, 0, 3); }
  for (const [x, z] of [[x0 + 5, (z0 + z1) / 2], [x1 - 5, (z0 + z1) / 2, 1]] as const) for (let k = -7; k <= 7; k++) { white.box(x, z + k * 3.6, cube.y1 + 3.2, cube.y1 + 3.5, 7, 0.25, 0, 3, true); if (k % 2) for (const q of [-3.2, 3.2]) white.box(x + q, z + k * 3.6, cube.y1, cube.y1 + 3.2, 0.25, 0.25, 0, 3); }
  const glass = new THREE.Mesh(f.build(), facade);
  glass.castShadow = glass.receiveShadow = true; g.add(glass);
  // 相同混凝土贴图的部件通过顶点色合并，灯管按属性发光，整体只提交一次。
  const shell = new Mesher().attr('color', 3).attr('luminaire', 1);
  for (const [geo, tint] of [[white, 0xfaf7f0], [dark, 0x333c4a], [cols.o, 0xf07a34], [cols.y, 0xf2c23e],
    [cols.w, 0xffffff], [brass, 0xb0884f], [light, 0xfff3d8]] as const) {
    const base = shell.count, color = new THREE.Color(tint);
    for (const v of geo.pos) shell.pos.push(v);
    for (const v of geo.nor) shell.nor.push(v);
    for (const v of geo.uv) shell.uv.push(v);
    for (const v of geo.idx) shell.idx.push(base + v);
    for (let j = 0; j < geo.count; j++) {
      shell.ex('color', color.r, color.g, color.b);
      shell.ex('luminaire', geo === light ? 1 : 0);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: T.concreteTex().map, roughness: 0.8 });
  mat.onBeforeCompile = s => {
    s.uniforms.uNightK = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float luminaire; varying vec3 vArc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArc = vec3(position.y, normal.y, luminaire);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNightK; varying vec3 vArc;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float arcade = smoothstep(4.2,4.42,vArc.x) * (1. - smoothstep(8.35,8.55,vArc.x));
        float wrap = 1. - abs(vArc.y);
        float joint = 1. - smoothstep(.007, .016 + fwidth(vArc.x), abs(fract(vArc.x / 1.05 + .5) - .5));
        diffuseColor.rgb *= mix(.59,1.,smoothstep(.16,1.21,vArc.x)) * (1. - arcade * (.12 * joint * wrap + .14 * smoothstep(7.36,8.33,vArc.x)));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 amber = uNightK * vec3(1., .721, .415);
        totalEmissiveRadiance += amber * (vArc.z * 1.31 + diffuseColor.rgb * arcade * (.029 + .094 * smoothstep(5.32,8.43,vArc.x)));
      `);
  };
  const architecture = new THREE.Mesh(shell.build(), mat);
  architecture.castShadow = architecture.receiveShadow = true;
  g.add(architecture);
  const glow = new THREE.MeshBasicMaterial({ map: T.glowTex(), color: 0xffc889, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const pools = new THREE.Mesh(spill.build(), glow);
  pools.onBeforeRender = () => { glow.opacity = night.value * 0.18; };
  g.add(pools);
  return g;
}

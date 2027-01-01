// 湖畔的“工大魔方”。四面金属外屏在露台处退让，入口上方的题字横跨中央开间。
import * as THREE from 'three';
import type { Campus } from './campus';
import { Mesher, outward } from './geo';
import { architecturalFinish, Assemblies } from './architecture';
import { models } from '../engine/models';
import { readingRooms } from './readingRooms';
import { librarySides } from './libraryPlan';
import { Inscriptions } from './inscriptions';
import * as T from '../engine/textures';

export function buildLibrary(c: Campus, facade: THREE.Material, night: { value: number }): THREE.Group {
  const g = new THREE.Group(), b = c.building('图书馆'), [low, mid, drop, cube] = b.slabs;
  const signs = new Inscriptions(), plates = new Assemblies();
  const f = new Mesher().attr('aB', 4), white = new Mesher(), dark = new Mesher(), silver = new Mesher();
  const orange = new Mesher(), gold = new Mesher(), green = new Mesher(), blue = new Mesher();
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
      for (const y of [0.39, 2.98, 3.86,4.2,4.59,7.18,8.06]) dark.box(mx, mz, mid.y0 + y, mid.y0 + y + 0.098, e.L, 0.236, rot, 2, true);
      for (let j = 0; j < count; j++) {
        const x = e.ax + e.nz * j * e.L / count, z = e.az - e.nx * j * e.L / count;
        if (b.doors.some(d => (d.x - x) ** 2 + (d.z - z) ** 2 < 1.52 ** 2)) continue;
        dark.box(x, z, mid.y0 + 0.17, mid.y1, 0.112, 0.32, rot, 2, true);
        brass.box(x + e.nx * 0.17, z + e.nz * 0.17, mid.y0 + 0.35, mid.y1 - 0.16, 0.044, 0.028, rot);
      }
    }
  });
  for (const p of cube.polys) {
    white.flat(p, cube.y0, 4, false);
    for (const { e,at,stops } of librarySides(p[0])) {
      const n = stops.length-1, rot = Math.atan2(e.nx,e.nz), ux = e.nz, uz = -e.nx;
      const roof = cube.y0, floor = mid.y0;
      const beam = (m: Mesher, d: number, h: number, depth: number) =>
        m.box(...at(e.L / 2, d), roof - h, roof + 0.02, e.L - 2 * d + depth, depth, rot, 2, true);
      beam(dark, 0.09, 0.172, 0.26);
      beam(white, 1.1, 0.291, 0.82);
      beam(brass, 2.84, 0.103, 0.17);
      // 幕墙相对上方挑檐退进约 9 米。横梁从柱头接至沿幕墙的内边梁。
      beam(white, 8.67, 0.254, 0.54);
      for (let k = 0; k < n; k++) {
        const t = stops[k], pitch = stops[k+1]-t, [x, z] = at(t, 1.1);
        if (models) plates.put('LibraryPier',x,0,z,rot);
        else {
          white.box(x, z, 0, roof, 1, 1.3, rot, 3);
          dark.box(x, z, 0, 0.32, 1.14, 1.44, rot, 3);
          dark.box(x, z, floor, floor + 0.21, 1.075, 1.375, rot);
          brass.box(x, z, floor + 0.21, floor + 0.264, 1.09, 1.39, rot);
          dark.box(x, z, roof - 0.55, roof - 0.452, 1.18, 1.49, rot, 1, true);
          white.box(x, z, roof - 0.465, roof - 0.195, 1.51, 1.86, rot, 3, true);
        }
        if (k) white.box(...at(t, 4.88), roof - 0.19, roof, 0.34, 7.58, rot, 2, true);
        const center = t + pitch / 2;
        const [lx, lz] = at(center, 4.49);
        const ceiling = lz<drop.polys[0][0][1] ? drop.y0 : roof;
        dark.box(lx, lz, ceiling - 0.119, ceiling, 1.87, 0.46, rot, 1, true);
        for (const offset of [-0.105, 0.105]) light.box(...at(center, 4.49 + offset),
          ceiling - 0.15, ceiling - 0.115, 1.68, 0.088, rot, 1, true);
        const pool = (y: number, a: number, d: number, side: number) => {
          const pt = (i: number, j: number) => [lx + ux * i - e.nx * j, y, lz + uz * i - e.nz * j];
          spill.quad(pt(-a, -d * side), pt(a, -d * side), pt(a, d * side), pt(-a, d * side), [0, side, 0]);
        };
        pool(ceiling - 0.012, 2.38, 1.52, -1);
        pool(floor + 0.035, Math.min(4.18, pitch * 0.72), 3.88, 1);
      }
    }
  }
  readingRooms(b,{plates,glass:f,dark,white,silver,signs,
    apricot:gold,blue,mint:green,vermilion:orange});
  if (models) plates.install(g,models,architecturalFinish(night));
  if (signs.count) g.add(signs.mesh(night));
  const glass = new THREE.Mesh(f.build(), facade);
  glass.castShadow = glass.receiveShadow = true; g.add(glass);
  // 相同混凝土贴图的部件通过顶点色合并，灯管按属性发光，整体只提交一次。
  const shell = new Mesher().attr('color', 3).attr('luminaire', 1);
  for (const [geo, tint] of [[white, 0xfaf7f0], [dark, 0x283139], [orange, 0xe47037], [gold, 0xf2be52],
    [green, 0x66a876], [blue, 0x2681b7], [silver, 0xd4e0df], [brass, 0xb0884f], [light, 0xfff3d8]] as const) {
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
        float arcade = smoothstep(4.2,4.42,vArc.x) * (1. - smoothstep(12.52,12.75,vArc.x));
        float wrap = 1. - abs(vArc.y);
        float joint = 1. - smoothstep(.007, .016 + fwidth(vArc.x), abs(fract(vArc.x / 1.05 + .5) - .5));
        diffuseColor.rgb *= mix(.59,1.,smoothstep(.16,1.21,vArc.x)) * (1. - arcade * (.12 * joint * wrap + .14 * smoothstep(11.48,12.56,vArc.x)));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 amber = uNightK * vec3(1., .721, .415);
        totalEmissiveRadiance += amber * (vArc.z * 1.6 + diffuseColor.rgb * arcade * (.157 + .234 * smoothstep(6.36,12.53,vArc.x)));
      `);
  };
  const architecture = new THREE.Mesh(shell.build(), mat);
  architecture.castShadow = architecture.receiveShadow = true;
  g.add(architecture);
  const glow = new THREE.MeshBasicMaterial({ map: T.glowTex(), color: 0xffc889, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const pools = new THREE.Mesh(spill.build(), glow);
  pools.onBeforeRender = () => { glow.opacity = night.value * 0.55; };
  g.add(pools);
  return g;
}

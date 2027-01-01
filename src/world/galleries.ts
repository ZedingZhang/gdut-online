// 临湖的行政楼与教学区外廊。栏杆、檐边、花槽合并为分区网格。
import * as THREE from 'three';
import type { Building, Campus } from './campus';
import { ColoredMesher, outward, type Edge } from './geo';
import { models } from '../engine/models';
import { academicGalleries } from './academic';
import { architecturalFinish, Assemblies } from './architecture';
import { Inscriptions } from './inscriptions';
import { balconyColumns } from './landmarks';
import { spatialMesh } from './visibility';
import { makeRng } from '../util/math';

const metal = 0xc1d2ce, white = 0xe7e6db;
function rail(mesh: ColoredMesher, e: Edge, y: number, c?: Campus) {
  const { nx,nz,ax,az,L } = e;
  const at = (t: number,h: number,d=0) => [ax+nz*t+nx*d, y+h, az-nx*t+nz*d];
  const strip = (a: number,b: number,lo: number,hi: number) =>
    mesh.quad(at(a,lo),at(b,lo),at(b,hi),at(a,hi),[nx,0,nz]);
  const n = Math.max(1,Math.ceil(L/2.68));
  let start = 0;
  for (let i=0;i<=n;i++) {
    const u = L*i/n, [x,,z] = at(u+.5*L/n,0,.19);
    // 与高架连廊交汇处不能横拦一排栏杆。
    const open = i===n || (c && c.heightAt(x,z,y)>y-.1);
    if (open) {
      if (u>start) for (const h of [.34,.67,1.01]) strip(start,u,h,h+.076);
      start = u+L/n;
    } else strip(u-.036,u+.036,-.03,1.09);
  }
}

function flowers(m: ColoredMesher, e: Edge, y: number, seed: number) {
  const { ax,az,nx,nz,L } = e, r = makeRng(seed), angle = Math.atan2(nx,nz);
  for (let a=1.3+r()*8;a<L-4;a+=12+r()*6) {
    const w = Math.min(L-a-.13,6+r()*3);
    const x = ax+nz*(a+w/2)+nx*.15, z = az-nx*(a+w/2)+nz*.15;
    m.color(0xa8998c).box(x,z,y+.19,y+.51,w,.57,angle,2,true);
    // 用错开的两层叶群和花簇打破长直线，避免沿立面重复使用同一个色块。
    for (let i=0;i<w;i+=.49) {
      const t = i-w/2, h = y+.66+r()*.28, d = .32+r()*.18;
      const p = (s: number,v: number,o: number) => [x+nz*(t+s)+nx*o,v,z-nx*(t+s)+nz*o];
      m.color(r()<.5 ? 0x3f6f32 : 0x537e38).quad(p(-.2,y+.47,.28),p(.48,y+.35,.37),
        p(.59,h,.06),p(.05,h+.12,.06),[nx,.3,nz]);
      m.color(r()<.35 ? 0xce4782 : 0x983267).quad(p(-.09,h-.21,d),p(.4,h-.36,d),
        p(.49,h+.05,.26),p(.09,h,.21),[nx,.33,nz]);
    }
  }
}

function classroomNumber(b: Building, trim: ColoredMesher, words: Inscriptions, index: number) {
  const ring = b.roof![0][0];
  let x = Infinity, z = Infinity;
  for (let i=0;i<ring.length;i+=2) if (ring[i]+ring[i+1]<x+z) { x=ring[i]; z=ring[i+1]; }
  // 教六照片可见北、西两面各一组金字，楼号按校区建筑名称生成。
  const y = b.h+3.36;
  for (const side of [0,1]) {
    const nx = -side, nz = side-1, px = x+2.71*(1-side), pz = z+2.71*side;
    trim.color(side ? 0x7c9895 : 0x607d7b).box(px+nx*.14,pz+nz*.14,y-.64,y+.71,side ? .22 : 5.56,side ? 5.56 : .22);
    words.sign(index,px+nx*.31,y+.05,pz+nz*.31,nx,nz,1.78);
  }
}

export function galleries(c: Campus, night: {value:number}) {
  const trim = new ColoredMesher(), words = new Inscriptions(), group = new THREE.Group();
  for (const { x,z,top } of balconyColumns) {
    const radius = top>20 ? .43 : .35;
    trim.color(white).rod([x,-.3,z],[x,top,z],radius,10);
    trim.color(0xb7afa2).rod([x,0,z],[x,.43,z],radius+.068,10);
  }
  const finish = models && architecturalFinish(night);
  for (const b of c.buildings) {
    const office = b.name==='行政楼', match = /^教学([一二三四五六])号楼$/.exec(b.name);
    if (!b.campus || !b.ledge || !b.roof || !(office || match)) continue;
    if (models && match && finish) {
      const parts = new Assemblies();
      academicGalleries(b,c,trim,parts);
      parts.install(group,models,finish);
      continue;
    }
    if (match) classroomNumber(b,trim,words,'〇一二三四五六'.indexOf(match[1]));
    for (const poly of b.ledge) for (const e of outward(poly[0],false)) {
      if (e.L<.3) continue;
      const angle = Math.atan2(e.nx,e.nz);
      for (let k=1;k<=b.levels;k++) {
        const y = b.fh*k;
        trim.color(metal);
        rail(trim,e,y,k<=2 ? c : undefined);
        if (office && (e.nx<-.9 || e.nz<-.9 || e.nz>.9) && k>=2 && k<b.levels && k!==4) {
          flowers(trim,e,y,k*37+Math.floor(e.ax+e.az));
        }
      }
      if (!office) continue;
      const y = b.h+3.4;
      // 行政楼顶格栅伸出楼板，镂空处能看到天空。
      for (let j=0;j<e.L;j+=2.82) {
        const x = e.ax+e.nz*j, z = e.az-e.nx*j;
        trim.color(white).box(x,z,y,y+.55,.27,3.54,angle,2,true);
      }
    }
    for (const poly of b.roof) for (const e of outward(poly[0],false)) {
      const edge = e.nz<-.85 || e.nx<-.85;
      const shade = office ? white : edge ? 0xa7bdb6 : 0x989d8f;
      const y = b.h+3.4, angle = Math.atan2(e.nx,e.nz);
      trim.color(shade).box((e.ax+e.bx)/2,(e.az+e.bz)/2,y-.29,y+.59,e.L+.02,.31,angle,2,true);
      trim.color(office ? metal : 0xa3a791);
      rail(trim,e,y+.55);
    }
  }
  const mesh = spatialMesh(trim,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.77}));
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  group.add(mesh);
  if (words.count) group.add(words.mesh(night));
  return group;
}

import * as THREE from 'three';
import { boxOf, canopyHeight, type Campus, type Poly, type RainRoof } from './campus';
import { DECK, EAST, WEST, edgeZ } from './crossing';

// 附近 64 米内，25 厘米一格。R8 中的 0 表示露天，非零值以 1/4 米量化遮雨面的高度。
const width = 64, grid = 256, step = width/grid;
export const coverGLSL = /* glsl */ `
  uniform sampler2D tCover;
  uniform vec2 uCorner;
  float coverAt(vec3 world) {
    vec2 uv = (world.xz-uCorner)/64.;
    vec2 edge = min(uv,1.-uv);
    float roof = textureLod(tCover,uv,0.).r*63.75;
    return smoothstep(0.,.09,min(edge.x,edge.y))*step(.1,roof)*smoothstep(.05,.35,roof-world.y);
  }`;

/** 与楼体、连廊、道路共用轮廓。按偶奇规则填充，庭院和采光井保留露天。
 * 仅在雨天或路面仍潮湿且相机移出中央区域时刷新，雨丝和水洼共用同一张图。 */
export class RainCover {
  private data = new Uint8Array(grid*grid);
  private hits: number[] = [];
  private fixed: (RainRoof & { box: ReturnType<typeof boxOf> })[] = [];
  private temporary?: Campus['collider']['temporary'];
  readonly uniforms = {
    tCover: { value: new THREE.DataTexture(this.data,grid,grid,THREE.RedFormat) },
    uCorner: { value: new THREE.Vector2(1e6,1e6) },
  };

  constructor(private c: Campus) {
    const add = (polys: Poly[], height: number) => {
      for (const poly of polys) this.fixed.push({ height, poly, box:boxOf(poly[0]) });
    };
    for (const deck of c.decks) add(deck.polys,deck.y);
    for (const b of c.buildings) {
      for (const s of b.slabs) add(s.polys,s.y1);
      if (b.dorm) add(b.dorm.deck,b.h);
      if (b.ledge) add(b.ledge,b.h);
      if (b.roof) add(b.roof,b.h+3.95);
    }
    for (const k of c.canopies) add(k.polys,canopyHeight(k));
    for (const [a,b] of [[WEST,0],[0,EAST]]) {
      add([[Float32Array.of(a,edgeZ(a,1),b,edgeZ(b,1),b,edgeZ(b,2),a,edgeZ(a,2))]],DECK);
    }
  }

  private raster(roof: RainRoof, box = boxOf(roof.poly[0])) {
    const {x,y:z} = this.uniforms.uCorner.value;
    if (box[0]>=x+width || box[1]>=z+width || box[2]<x || box[3]<z) return;
    const first = (v: number) => Math.min(grid,Math.max(0,Math.ceil(v/step-.5)));
    const end = first(box[3]-z), h = Math.min(255,Math.round(roof.height*4));
    for (let row=first(box[1]-z);row<end;row++) {
      const line = z+(row+.5)*step, hits = this.hits;
      hits.length = 0;
      for (const r of roof.poly) for (let i=0,j=r.length-2;i<r.length;j=i,i+=2) {
        if ((r[i+1]>line)===(r[j+1]>line)) continue;
        const k = (line-r[j+1])/(r[i+1]-r[j+1]);
        hits.push(r[j]+(r[i]-r[j])*k);
      }
      hits.sort((a,b)=>a-b);
      for (let i=1; i<hits.length; i+=2) {
        const to = row*grid+first(hits[i]-x);
        for (let k=row*grid+first(hits[i-1]-x);k<to;k++) this.data[k]=Math.max(this.data[k],h);
      }
    }
  }

  update(cam: THREE.Vector3) {
    const corner = this.uniforms.uCorner.value, temp = this.c.collider.temporary;
    if (temp===this.temporary && Math.abs(cam.x-corner.x-width*.5)<5 && Math.abs(cam.z-corner.y-width*.5)<5) return;
    this.temporary = temp;
    corner.set(Math.round(cam.x)-width*.5,Math.round(cam.z)-width*.5);
    this.data.fill(0);
    for (const s of this.fixed) this.raster(s,s.box);
    if (temp?.roofs) for (const s of temp.roofs) this.raster(s);
    this.uniforms.tCover.value.needsUpdate = true;
  }
}

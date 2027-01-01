// 图书馆外层。外屏、露台、退后的窗和屋顶分别装配，保留四角的透空层。
import { models } from '../engine/models';
import type { Building } from './campus';
import type { Assemblies } from './architecture';
import type { Inscriptions } from './inscriptions';
import type { Mesher } from './geo';
import { libraryBay, librarySides, lipColors } from './libraryPlan';

interface Layers {
  plates: Assemblies; glass: Mesher; dark: Mesher; white: Mesher; silver: Mesher; signs: Inscriptions;
  apricot: Mesher; blue: Mesher; mint: Mesher; vermilion: Mesher;
}
const partitions = [0x458466,0xd88d64,0x397ba8,0xe7e8e4,0x3b7662,0x408abb,0xf1bb8b,0x477b66];

export function readingRooms(b:Building, layers:Layers) {
  const {plates,glass,dark,white,silver,signs} = layers;
  const [,mid,drop,cube]=b.slabs, top=cube.y1, base=cube.y0, H=(top-base)/4;
  const x=b.cx, z=b.cz;
  const hole=Float32Array.of(x-10,z-10,x+10,z-10,x+10,z+10,x-10,z+10);
  const outer = cube.polys[0];
  dark.flat(models ? [...outer,hole] : outer,top,3);
  white.flat(drop.polys[0],drop.y0,4,false);
  if (models) {
    plates.put('LibraryAtrium',x,top,z);
    for (const i of [-1,1]) for (const j of [-1,1]) {
      const color = i>0 ? j>0 ? 0xca6f3e : 0x19639d : j>0 ? 0x367355 : 0xc28b45;
      plates.put('LibraryTower',x+i*19.43,top,z+j*13.67,i>0 ? Math.PI/2 : -Math.PI/2,1,1,1,color);
    }
  } else for (const i of [-1,1]) for (const j of [-1,1]) {
    const u=x+i*19.43, v=z+j*13.67;
    const block=i>0 ? j>0 ? layers.vermilion : layers.blue : j>0 ? layers.mint : layers.apricot;
    block.box(u,v,top,top+3.07,10,8);
    dark.box(u,v,top+3.07,top+4.7,9.6,7.7);
    for (let k=0;k<8;k++) for (const s of [-1,1]) {
      const y=top+3.05+k*.28;
      silver.box(u,v+s*4,y,y+.118,10,.122);
      silver.box(u+s*5,v,y,y+.118,.122,8);
    }
  }

  for (const side of librarySides(outer[0])) {
    const {e,at,east}=side, yaw=Math.atan2(e.nx,e.nz);
    const mount = (key:Parameters<Assemblies['put']>[0], t:number,d:number,y:number,
      width=8.4, sy=1, color=0xffffff) => {
      const [u,v]=at(t,d);
      plates.put(key,u,y,v,yaw,width/8.4,sy,1,color);
    };
    for (let col=0;col<9;col++) {
      const {a,b:r,w,mid:axis}=libraryBay(side,0,col)!;
      if (models) {
        mount('LibraryCrown',axis,0,top,w);
        if (col>0 && col<8) {
          mount('RoofPartition',axis,.34,top,w,1,partitions[(col+(east?0:3))%partitions.length]);
        }
      } else {
        for (let i=0;i<8;i++) silver.box(...at(axis,.04),top+i*.28,top+i*.28+.132,w,.118,yaw);
        silver.box(...at(a,.16),top,top+2.1,.13,.16,yaw);
      }
      for (let row=-1;row<4;row++) {
        const bay=libraryBay(side,row,col);
        if (!bay) continue;
        const {corner,lip,dogleg,title}=bay;
        const y=row<0 ? drop.y0 : base+row*H, height=row<0 ? base-y : H, head=y+height;
        const panel = (l:number,r:number,d:number,screen=false) => {
          const P=(t:number,v:number) => { const [x,z]=at(t,d); return [x,v,z]; };
          glass.quad(P(l,y),P(r,y),P(r,head),P(l,head),[e.nx,0,e.nz],[0,0,r-l,height]);
          const seed=37*(row+2)+col*3+Math.floor(e.ax+e.az)*.73;
          for (let i=0;i<4;i++) glass.ex('aB',screen ? 2 : 10,height,r-l,seed);
        };
        if (!lip && !corner) {
          panel(a,r,models ? .34 : 0,true);
          if (models) mount('LibraryScreen',axis,0,y,w,height/5.25);
          continue;
        }
        const depth=corner ? 4.35 : 3.15;
        const left=corner && col===0, right=corner && col===8;
        const l=left ? a+depth : a, end=right ? r-depth : r;
        panel(l,end,depth);
        const n=Math.ceil((end-l)/1.69);
        for (let j=0;j<=n;j++) dark.box(...at(l+(end-l)*j/n,depth-.062),y,head,.084,.154,yaw);
        for (const k of [.38,1.55,height-1.36,height-.54]) {
          dark.box(...at((l+end)/2,depth-.081),y+k,y+k+.088,end-l,.18,yaw,1,true);
        }
        if (!left) dark.box(...at(a,depth*.5+.08),y,head,.15,depth,yaw);
        if (!right) dark.box(...at(r,depth*.5+.08),y,head,.15,depth,yaw);
        if (corner) {
          // 两个相邻立面共用角柱和一段连通的地台。
          if (left) white.box(...at(.84,.84),y,head,.94,.94,yaw);
          if (row===3) {
            for (let k=0;k<19;k++) {
              const h=top-.109-k*.232;
              silver.box(...at(axis,.021),h,h+.105,w,.126,yaw);
            }
            for (let j=0;j<=4;j++) silver.box(...at(a+w*j/4,.098),top-4.4,top,.092,.12,yaw);
          }
        }
        if (!corner || row===3) dark.box(...at(axis,depth*.5+.05),head-.18,head,w,depth+.086,yaw,3,true);
        if (!lip) continue;
        // 楼板压在外沿之下，转角重合的部分只铺一块。
        const d=left ? depth : 0;
        dark.box(...at(axis+d*.5,depth*.5+.038),y,y+.383,w-d,depth+.06,yaw,2,true);
        if (models) {
          mount(dogleg ? 'LibraryReturn' : 'LibraryBalcony',axis,0,y,w,1,lipColors[lip]);
          if (end-l>3.34) mount('ReadingCorner',end-1.51,1.53,y+.384);
          if (title) mount('LibraryName',axis,-1.143,y+1.36);
        } else {
          layers[lip].box(...at(axis,-.44),y,y+.42,w,1.09,yaw,1,true);
          for (let i=0;i<4;i++) silver.box(...at(axis,-.87),y+.62+i*.28,y+.69+i*.28,w,.078,yaw);
          for (let j=0;j<=4;j++) silver.box(...at(a+w*j/4,-.83),y+.41,y+1.5,.062,.079,yaw);
          if (title) {
            const [u,v]=at(axis,-1.15);
            signs.sign(0,u,y+1.36,v,e.nx,e.nz,2.46);
          }
        }
      }
    }
  }
  // 北翼下挂体朝入口的返边。此墙离外屏一跨，不能封住柱廊。
  const [x0,z0,,,,,x1,z1] = drop.polys[0][0];
  const L=Math.hypot(x1-x0,z1-z0);
  dark.box((x0+x1)/2,(z0+z1)/2,drop.y0,mid.y1,L,.14,Math.atan2(z1-z0,x0-x1),2,true);
}

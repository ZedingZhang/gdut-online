// 图书馆的柱网、台阶轴线和外屏共用同一组开间，碰撞也由此导出。
import type { Building, Ring } from './campus';
import { outward } from './geo';

export function librarySides(ring: Ring) {
  // OSM 在三处梯口插入了共线节点，在这些点断开立面会重复生成柱子与露台。
  const corners: number[] = [];
  for (let i=0;i<ring.length;i+=2) {
    const prev = (i+ring.length-2)%ring.length, next = (i+2)%ring.length;
    const x = ring[i], z = ring[i+1], ax = x-ring[prev], az = z-ring[prev+1];
    const bx = ring[next]-x, bz = ring[next+1]-z;
    if (Math.abs(ax*bz-az*bx) > .2*Math.hypot(ax,az)*Math.hypot(bx,bz)) corners.push(x,z);
  }
  return outward(Float32Array.from(corners),false).map(e => {
    const east = e.nx>.9, end = e.L-1.1;
    const at = (t: number, d: number): [number,number] =>
      [e.ax+e.nz*t-e.nx*d, e.az-e.nx*t-e.nz*d];
    // 东立面开启较宽的中间一跨，中心与三组台阶的主轴对齐。
    const center = east ? (e.az+20.26)/e.nx : e.L/2;
    const half = east ? 6.2 : 5.8;
    const stops = Array.from({length:10},(_,i) => i<=4
      ? 1.1+(center-half-1.1)*i/4
      : end-(end-center-half)*(9-i)/4);
    return { e,at,stops,east,center };
  });
}

export function libraryColumns(ring: Ring) {
  return librarySides(ring).flatMap(({at,stops}) => stops.slice(0,-1).map(t => at(t,1.1)));
}

// 屋顶以上的设备间另计。主外屏从挑高柱廊上方起，北面多向下挂一排。
// 保留底图的楼梯、基座和入口标高，改用同一条南界确定下挂体、遮雨和头顶净空。
export function fitLibrary(b: Building) {
  const [,mid,cube] = b.slabs, sides = librarySides(cube.polys[0][0]);
  const east = sides.find(s=>s.east)!, west = sides.find(s=>s.e.nx<-.9)!;
  const outline = Float32Array.of(...east.at(east.stops[6],0), ...east.at(east.e.L,0),
    ...west.at(0,0), ...west.at(west.stops[3],0));
  const y0=mid.y1;
  mid.y1=cube.y0=3*b.fh;
  b.h=cube.y1=8*b.fh;
  b.slabs.splice(2,0,{y0,y1:cube.y0,polys:[[outline]]});
}

export const lipColors = {
  mint:0x458466, blue:0x2185c4, apricot:0xe4a278, vermilion:0xe9693a, white:0xe7e8e4,
};
type Lip = keyof typeof lipColors;
// 从东广场看向馆名，开间自左向右编号。-1 是北翼下挂层，0 为题字层。
const eastBays: Record<number,Record<number,Lip>> = {
  [-1]:{7:'apricot'}, 0:{1:'apricot',4:'white',6:'mint'}, 1:{4:'vermilion'},
  2:{0:'mint',2:'blue',4:'mint',6:'apricot',8:'blue'},
};
const otherBays: Record<number,Record<number,Lip>> = {
  [-1]:{1:'apricot',4:'mint',7:'blue'}, 0:{2:'vermilion',5:'mint',7:'blue'},
  1:{1:'apricot',4:'vermilion',6:'blue'}, 2:{0:'blue',3:'mint',5:'apricot',8:'mint'},
};

export function libraryBay(side:ReturnType<typeof librarySides>[number],row:number,col:number) {
  const {e,east,stops} = side;
  const north=e.nz<-.9, west=e.nx<-.9;
  if (row<0 && !(north || (east && col>=6) || (west && col<3))) return;
  const a=col ? stops[col] : 0, b=col===8 ? e.L : stops[col+1];
  const lip=(east ? eastBays : otherBays)[row]?.[col];
  const corner = (col===0 || col===8) && row>=2;
  return {a,b,w:b-a,mid:(a+b)/2,corner,lip,
    dogleg:col===4 && row>0,
    title:east && row===0 && col===4};
}

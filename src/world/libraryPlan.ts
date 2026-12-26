// 图书馆的柱网、台阶轴线和外屏共用同一组开间，碰撞也由此导出。
import type { Ring } from './campus';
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

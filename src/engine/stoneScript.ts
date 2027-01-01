// 自绘的校名行楷。每一笔沿点列插值，第三个数是笔锋宽度。
// 刻字不依赖本机字体，使用无中文字体的浏览器时石面仍有完整的六个字。
import { strokes, offset } from './stoneBrush.json';

export function carveName(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#000';
  for (const [i,letter] of strokes.entries()) {
    ctx.save();
    ctx.translate(512+offset[i][0],217+111*i+offset[i][1]);
    ctx.transform(.859,-.038,-.043,1.074,0,0);
    ctx.translate(-50,-50);
    for (const line of letter) {
      for (let j=0;j<line.length-1;j++) {
        const a=line[Math.max(j-1,0)], b=line[j], c=line[j+1], d=line[Math.min(j+2,line.length-1)];
        const count = Math.ceil(Math.hypot(b[0]-c[0],b[1]-c[1])*1.5);
        for (let n=0;n<=count;n++) {
          const t = n/count, v = 1-t;
          const at = (k:number) => b[k]+(c[k]-b[k])*t*t*(3-2*t)+
            .5*t*v*((c[k]-a[k])*v-(d[k]-b[k])*t);
          const width = Math.max(1,at(2));
          ctx.beginPath();
          ctx.ellipse(at(0),at(1),width*.6,width*.4,-.6,0,Math.PI*2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

// 同一张图集用于门边的值日表、柜贴和屏幕。内容均在本地绘制。
import { FONT } from '../engine/textures';
import type { Mesher } from '../world/geo';

const prints = ['duty','motto','campus','game','code','sticker0','sticker1','sticker2','sticker3',
  '413','414','415','416','417','418','stairs','wc','hydrant','schedule',
  'bed0','bed1','bed2','bed3'] as const;
const columns=5, cell=192;
export const ART_SIZE=columns*cell;
export interface DormCard {
  residents: readonly string[];
  weekdays: {slot:number; course:string}[][];
}
export type Print = typeof prints[number];

export function print(m: Mesher, id: Print, x: number, y: number, z: number, w: number, h: number, yaw: number) {
  const index=prints.indexOf(id), u=index%columns, v=columns-1-Math.floor(index/columns), pad=.008;
  decal(m,x,y,z,w,h,yaw,[(u+pad)/columns,(v+pad)/columns,(u+1-pad)/columns,(v+1-pad)/columns]);
}

export function decal(m: Mesher, x: number, y: number, z: number, w: number, h: number, yaw: number,
    uv: [number,number,number,number]) {
  const nx=Math.sin(yaw), nz=Math.cos(yaw);
  const at=(a:number,b:number)=>[x+a*nz*w/2,y+b*h/2,z-a*nx*w/2];
  m.quad(at(-1,-1),at(1,-1),at(1,1),at(-1,1),[nx,0,nz],uv);
}

export function dormArt(g: CanvasRenderingContext2D, room: string, card?: DormCard) {
  const rect=(col:string,x=0,y=0,w=256,h=256)=>{g.fillStyle=col;g.fillRect(x,y,w,h);};
  const circle=(col:string,x:number,y:number,r:number)=>{
    g.fillStyle=col; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
  };
  const label=(t:string,y:number,size:number,color='#fff')=>{
    g.font='bold '+size+'px '+FONT; g.textAlign='center'; g.fillStyle=color;
    g.fillText(t,128,y,234);
  };
  prints.forEach((id,i)=>{
    g.save(); g.scale(cell/256,cell/256); g.translate(i%columns*256,Math.floor(i/columns)*256);
    g.beginPath();g.rect(0,0,256,256);g.clip();
    if(id.startsWith('bed')) {
      const n=Number(id.slice(3));
      rect(n===1?'#963240':'#4d6975');
      g.scale(1,3.6);
      label('0'+(n+1)+'  '+(card?.residents[n]??'号床'),52,37);
    } else if (id==='schedule') {
      rect('#f9f4e6'); rect('#206360',0,0,256,42);
      label('本 学 期 课 表',31,23);
      const xs=[8,56,104,152,200], rows=5;
      for (const [i,x] of xs.entries()) {
        rect('#e1e5dc',x,46,46,26);
        g.font='bold 17px '+FONT;g.fillStyle='#335451';g.textAlign='center';
        g.fillText('周'+'一二三四五'[i],x+23,65);
        for (let j=0;j<rows;j++) {
          const course=card?.weekdays[i]?.find(c=>c.slot===j)?.course;
          const y=74+j*35;
          rect(course?['#ead3ac','#c6ded6','#d1dfea'][(i+j)%3]:'#f2ebdc',x,y,46,32);
          if (!course) continue;
          g.fillStyle='#264543';g.font='bold 13px '+FONT;
          const split=Math.ceil(course.length/2);
          g.fillText(course.slice(0,split),x+23,y+13,43);
          g.fillText(course.slice(split),x+23,y+27,43);
        }
      }
    } else if (id==='stairs'||id==='wc'||id==='hydrant'||id.startsWith('4')) {
      rect(id==='stairs'?'#116953':id==='hydrant'?'#a6372d':id==='416'?'#a22d38':'#204664');
      g.scale(1,3);
      label(id==='stairs'?'↓ 下楼':id==='wc'?'公共卫生间':id==='hydrant'?'消火栓':id,66,61);
    } else if (id==='duty') {
      rect('#fffaf0'); rect('#993641',0,0,256,59);
      label(room,44,37); label('宿舍卫生值日表',91,24,'#533735');
      for (let j=0;j<5;j++) rect('#a77566',16,106+j*32,224,2);
      for (const x of [16,82,161,238]) rect('#a77566',x,106,2,128);
      for (const [j,job] of ['扫地','拖地','洗漱台','倒垃圾'].entries()) {
        g.font='bold 16px '+FONT; g.fillStyle='#4f5050';g.fillText(job,49,128+j*32);
        g.fillText('0'+(j+1)+' 床',121,128+j*32);g.fillText('0'+((j+1)%4+1)+' 床',199,128+j*32);
      }
    } else if (id==='motto') {
      rect('#1f3953');circle('#ffc467',128,83,53);
      label('不挂科',185,53); label('全宿舍的共同信仰',226,21,'#f4e3c1');
    } else if (id==='code') {
      rect('#1c2737');rect('#364556',0,0,53,256);
      for (let j=0;j<16;j++) {
        rect('#98adba',10,15+j*14,24+8*(j%2),3);
        rect(j%3?'#72d3cb':'#eca07f',63+8*(j%4),16+j*14,48+(j*47%103),5);
      }
    } else if (id==='campus' || id==='game') {
      const day=id==='campus';
      const sky=g.createLinearGradient(0,0,0,200);
      sky.addColorStop(0,day?'#528caa':'#312756');sky.addColorStop(1,day?'#fff0b4':'#eb735b');
      g.fillStyle=sky;g.fillRect(0,0,256,256);
      g.save();g.scale(1,1.68);circle('#ffecb6',176,57,24);g.restore();
      for (let j=0;j<13;j++) {
        const top=125+22*Math.cos(j);
        rect('#425674',j*20,top,20,108);
        for(let k=0;k<3;k++) rect('#add7da',j*20+4,top+6+k*18,10,8);
      }
      rect('#294758',0,193,256,63);
      if (day) label('广 东 工 业 大 学',232,17);
      else { rect('#f7d687',16,211,126,10); rect('#92dada',16,227,92,9); }
    } else {
      const n=Number(id.slice(7)), bg=['#b26746','#366961','#345783','#72495c'][n];
      rect('#fbf2df');rect(bg,8,8,240,240);
      g.save(); g.translate(128,100); g.scale(1,.8);
      if (n===0) {
        circle('#f3c775',34,-22,54);
        for(let j=0;j<4;j++) for(let k=-3;k<=3;k++)
          circle(j%2?'#387686':'#8fbdb7',k*45+9*j,20+j*14+5*Math.sin(k*2),26);
        rect(bg,-119,85,238,19);
      } else if (n===1) {
        // 工大广场向图书馆看去的金色格栅和挑檐。
        circle('#e8b353',51,-40,38);
        for(let j=-3;j<=3;j++) rect('#eee3bf',j*24-9,-44,18,99);
        for(const y of [-46,-14,17,54]) rect('#fff0c4',-101,y,202,7);
        rect('#ac403e',-33,17,66,37);
      } else if (n===2) {
        circle('#ec8944',0,0,79);
        g.rotate(-.39);
        g.strokeStyle=bg; g.lineWidth=6;
        for(const x of [-129,129]) {
          g.beginPath();g.arc(x,0,90,0,Math.PI*2);g.stroke();
        }
        rect(bg,-80,-3,160,6);rect(bg,-3,-80,6,160);
      } else {
        for (let j=0;j<4;j++) {
          const x=-89+j%2*19,y=-61+j*32;
          rect(['#87b3bb','#e9bb72'][j%2],x,y,157,29);
          rect('#fff0d2',x+9,y+6,148,16);
        }
      }
      g.restore();
      label(['去看海','广工大','球场见','慢慢读'][n],211,35);
    }
    g.restore();
  });
}

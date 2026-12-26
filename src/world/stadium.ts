// 中心田径场。看台局部 +x 向北，+z 面向球场。按阶梯和色块合并座椅，不为每把椅子建立对象。
import * as THREE from 'three';
import { ColoredMesher, Mesher } from './geo';
import type { Building } from './campus';
import { floodlights } from './landmarks';

const white = 0xf5f4ea, ivory = 0xd7d1bb, navy = 0x253b47;
const colors = [0x1385c2,0x047955,0xc02335,0x047955,0x1385c2];
// 看台里白色座椅拼成 G、D、圆形图案、U、T。
const patterns = [
  ['01110','11001','10000','10111','10001','11001','01110'],
  ['11110','11001','10001','10001','10001','11001','11110'],
  ['0111110','1000001','1011101','1010101','1010101','1000001','0111110'],
  ['10001','10001','10001','10001','10001','11011','01110'],
  ['11111','11111','00100','00100','00100','00100','00100'],
];

function stands(frame: ColoredMesher, seats: ColoredMesher) {
  const rows = 16, step = .72, rise = .455, first = 5.78;
  const banks = [-76.1,-45.9,-15.7,15.7,45.9,76.1];
  for (let bank=0;bank<5;bank++) {
    const a = banks[bank], b = banks[bank+1], center = (a+b)/2;
    const color = colors[bank], symbol = patterns[bank];
    const aisle = bank<2 ? a+3.7 : b-3.7;
    for (let row=0;row<rows;row++) {
      const y = 4.21+row*rise, z = first-row*step;
      const segment = (l: number,r: number,tint: number) => {
        if (r-l<.002) return;
        const left = l*2, right = r*2;
        seats.color(tint);
        seats.quad([l,y,z],[r,y,z],[r,y+rise,z],[l,y+rise,z],[0,0,1],[left,0,right,1]);
        seats.quad([l,y+rise,z],[r,y+rise,z],[r,y+rise,z-step],[l,y+rise,z-step],[0,1,0],[left,0,right,1]);
      };
      // 分缝通道以及两级一排的浅色踏面。
      const lo = a+.49, hi = b-.49;
      for (const side of [a,b]) {
        if (side===a && bank) continue;
        const stripe = side===a || side===b && bank===4 ? .62 : .98;
        for (let i=0;i<2;i++) frame.color(0xc5c1ac).box(side,z-step*(i+.5)/2,
          y+i*rise/2,y+(i+1)*rise/2,stripe,step/2);
      }
      // 只有前排拼字。每个色段合成一对平面，近处用材质分出椅背和坐垫。
      const pixels = symbol[8-row], width = bank===2 ? 1.64 : 1.94;
      if (!pixels && (bank===2 || row>=6)) { segment(lo,hi,color); continue; }
      if (!pixels) {
        segment(lo,aisle-1.36,color);
        segment(aisle+1.36,hi,color);
        continue;
      }
      const shift = bank===2 ? 0 : bank<2 ? 1.83 : -1.83;
      const start = center+shift-pixels.length*width/2;
      if (bank===2 || row>=6) {
        segment(lo,start,color); segment(start+pixels.length*width,hi,color);
      } else if (bank<2) {
        segment(lo,aisle-1.36,color); segment(aisle+1.36,start,color); segment(start+pixels.length*width,hi,color);
      } else {
        segment(lo,start,color); segment(start+pixels.length*width,aisle-1.36,color); segment(aisle+1.36,hi,color);
      }
      let k=0;
      for (let j=1;j<=pixels.length;j++) if (pixels[j]!==pixels[k]) {
        segment(start+k*width,start+j*width,pixels[k]==='1' ? white : color);
        k=j;
      }
    }
    if (bank!==2) {
      // 通道入口、混凝土侧墙与洞口上沿的白色扶手。
      frame.color(0x273136).box(aisle,1.39,4.16,7.04,2.79,.17);
      frame.color(0x827970).box(aisle,3.63,4.18,4.24,2.72,4.44);
      for (const d of [-1,1]) {
        const x = aisle+d*1.33;
        frame.color(ivory).box(x,3.6,4.24,7.03,.19,4.41);
        frame.color(white).box(x,3.6,7.03,7.14,.24,4.5);
        frame.rod([x,7.46,1.43],[x,7.46,5.79],.045,5);
        for (const z of [1.46,3.6,5.69]) frame.rod([x,7.12,z],[x,7.46,z],.044,5);
      }
    }
    const y = 4.21+rows*rise;
    frame.color(white).box(center,-5.78,y-.23,y+.04,b-a,.2);
    for (const h of [.4,.76,1.07]) frame.rod([a,y+h,-5.78],[b,y+h,-5.78],.048,5);
    for (let i=0;i<12;i++) frame.rod([a+(b-a)*i/12,y,-5.78],[a+(b-a)*i/12,y+1.11,-5.78],.049,5);
  }
  // 主席台前留两个出入口，栏杆位于红色座区的第九排踏面。
  const h = 4.21+9*rise, z = first-8.15*step;
  for (const [a,b] of [[-15,-7],[-5.5,5.5],[7,15]]) {
    for (const dh of [.43,.91]) frame.color(white).rod([a,h+dh,z],[b,h+dh,z],.055,6);
    for (let i=0;i<=4;i++) {
      const x = a+(b-a)*i/4;
      frame.rod([x,h,z],[x,h+.93,z],.046,5);
    }
  }
  // 外侧封住阶梯下方，背立面朝向体育馆。
  frame.color(ivory).box(0,-5.74,.03,11.48,152.3,.26);
  for (const side of [-1,1]) {
    for (let i=0;i<rows;i++) frame.box(76.03*side,first-(i+.5)*step,4.16,4.21+(i+1)*rise,.59,step);
    frame.color(white).rod([76.21*side,5.65,first],[76.21*side,12.6,-5.65],.063,6);
    for (let i=0;i<rows;i+=2) {
      frame.rod([76.21*side,4.21+i*rise,first-i*step],[76.21*side,5.67+i*rise,first-i*step],.045,5);
    }
  }
}

function canopy(frame: ColoredMesher) {
  const cloth = new Mesher(), pitch = 13.8, divisions = 12;
  for (let i=-3;i<=3;i++) {
    const x = i*pitch;
    // 每一片张拉膜向独立桅杆收拢，边界下垂，前缘随拉索起伏。相邻片边线完全共用。
    const P = (s: number,t: number) => {
      const lift = 5.48*Math.pow(Math.max(0,1-Math.hypot(s,t)),2);
      const bow = .8*t*t*(1-s*s) + .42*s*s*(1-t*t);
      return [x+s*pitch/2,17.3+lift-bow+.51*t,1.9+9.92*t];
    };
    for (let j=0;j<=divisions;j++) for (let k=0;k<=divisions;k++) {
      const s = k*2/divisions-1, t = j*2/divisions-1;
      const [u,v,w] = P(s,t);
      const q = cloth.v(u,v,w,0,1,0,s,t);
      if (k && j) cloth.idx.push(q-divisions-2,q-1,q, q-divisions-2,q,q-divisions-1);
    }
    frame.color(white).rod([x,13.12,1.9],[x,26.24,1.9],.19,8,.129);
    frame.color(0xa6aba4).rod([x,21.68,1.9],[x,22.96,1.9],.68,10,.22);
    for (const sign of [-1,1]) {
      frame.color(0xdce3e1).rod([x,26.1,1.9],P(sign,1),.048,5);
      for (let j=0;j<divisions;j++) {
        const s = 2*j/divisions-1;
        frame.color(0xf7f6f2).rod(P(s,sign),P(s+2/divisions,sign),.062,4);
      }
    }
  }
  for (let i=-4;i<4;i++) {
    const x = (i+.5)*pitch;
    frame.color(white).rod([x,16.73,-8.02],[x,17.74,11.82],.17,6);
    frame.rod([x,15.58,-2.73],[x,17.67,11.8],.145,6);
    frame.rod([x,15.58,-2.73],[x,16.78,-8.02],.145,6);
    for (let j=0;j<6;j++) {
      const t = j/6;
      frame.rod([x,15.58+2.09*t,-2.73+14.53*t],[x,17.04+.7*(t+.16),-.31+14.53*t],.055,4);
    }
    if (i>-4 && i<3) {
      frame.color(ivory).box(x,-2.73,9.53,16.93,.67,1.1);
      for (const s of [-1,1]) frame.color(white).rod([x,14,-2.73],[x+s*5.1,16.91,-2.73],.122,6);
      // 前缘的斜撑在同一榀桁架下弦处汇合。
      for (const s of [-1,1]) frame.rod([x+s*2.4,12.43,2.67],[x,16.93,6.67],.099,6);
    }
  }
  const geo = cloth.build();
  geo.computeVertexNormals();
  return geo;
}

function pavilion(frame: ColoredMesher, glass: Mesher, lights: Mesher) {
  // 看台下的玻璃门厅和上方裁判席，复用整面玻璃的室内视差与开灯逻辑。
  const windows = (x: number,y: number,z: number,w: number,h: number) => {
    const a=x-w/2, b=x+w/2;
    glass.quad([a,y,z],[b,y,z],[b,y+h,z],[a,y+h,z],[0,0,1],[0,.33,w,3.94]);
    for (let j=0;j<4;j++) glass.ex('aB',13,4.2,w,16.5+x);
  };
  frame.color(ivory).box(0,-.35,0,4.15,152.2,11.5);
  frame.color(navy).box(0,5.44,.17,3.68,152,.29);
  windows(0,.29,5.61,151.9,3.25);
  for (let k=-10;k<=10;k++) {
    const x=k*7.56;
    frame.color(ivory).box(x,5.66,0,4.19,.7,1.29);
    frame.color(0x928577).box(x,5.72,0,.34,.83,1.41);
    if (k<10) lights.box(x+3.78,6.42,3.65,3.74,3.15,.21,0,1,true);
  }
  frame.color(white).box(0,-1.56,11.9,12.48,83.02,8.68,0,4,true);
  frame.box(0,-1.48,16.45,16.93,84,9.1,0,4,true);
  for (const s of [-1,1]) {
    const x=s*28.32;
    frame.color(white).box(x,-2.96,8.44,12.17,25.76,5.94);
    windows(x,9.53,.044,24.59,2.02);
    for (const v of [-11.98,-4.32,4.32,11.98]) frame.box(x+v,.19,9.46,11.72,.24,.41);
    frame.color(navy).box(s*24.9,2.96,13.28,16.49,.91,1.01);
    frame.color(white).rod([s*41.48,12.27,-3.76],[s*48.25,17.14,.03],.16,6);
    frame.rod([s*41.48,12.27,1.23],[s*48.25,17.71,11.7],.089,5);
  }
  frame.color(ivory).box(0,-3.18,8.64,15.52,20.6,5.85);
  windows(0,9.61,-.22,10.43,2.32);
  frame.color(white);
  for (let j=0;j<3;j++) frame.box(0,2.75,12.76+j*.4,12.834+j*.4,83,.083,0,2,true);
  for (let j=-20;j<=20;j++) frame.box(j*2.06,2.75,12.42,13.61,.085,.085);
}

function stadiumLights(frame: ColoredMesher, lights: Mesher, local: THREE.Matrix4) {
  const center = new THREE.Vector3(-267,0,-253).applyMatrix4(local);
  for (const pole of floodlights) {
    const {x,z} = new THREE.Vector3(pole.x,0,pole.z).applyMatrix4(local);
    const angle = Math.atan2(center.x-x,center.z-z), c = Math.cos(angle), s = Math.sin(angle);
    frame.color(0xa1a4a2).rod([x,.07,z],[x,31,z],.38,8,.207);
    frame.color(ivory).rod([x,0,z],[x,.77,z],.69,8,.56);
    frame.color(navy).box(x,z,28.73,32.27,6.24,.39,angle,3,true);
    // 灯盘背侧的两根横梁和抱箍，远景也能辨出灯塔的方向。
    for (const h of [29.42,31.53]) {
      frame.color(0x89918e).box(x-.28*s,z-.28*c,h,h+.16,6.38,.19,angle);
      for (const sign of [-1,1]) {
        frame.rod([x,28.13,z],[x-.28*s+sign*2.1*c,h,-.28*c+z-sign*2.1*s],.071,5);
      }
    }
    for (let row=0;row<3;row++) for (let i=-3;i<=3;i++) {
      const u = i*.865, d = .25+row*.18, y = 28.93+row*1.07;
      frame.color(0x808788).box(x+u*c+d*s,z-u*s+d*c,y,y+.94,.8,.55,angle,1,true);
      lights.box(x+u*c+(d+.31)*s,z-u*s+(d+.31)*c,y+.064,y+.877,.67,.087,angle,1,true);
    }
  }
}

function seatMaterial(night: { value:number }) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.63 });
  mat.onBeforeCompile = s => {
    s.uniforms.uNightK = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSeat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeat = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNightK; varying vec2 vSeat;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float f = abs(fract(vSeat.x)-.5);
        float gap = smoothstep(.438,.493,f) * (1.-smoothstep(.16,.58,fwidth(vSeat.x)));
        diffuseColor.rgb *= (1.-.57*gap) * (.61+.39*smoothstep(.06,.67,vSeat.y));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uNightK * .25;');
  };
  return mat;
}

export function centralStand(b: Building) {
  return b.kind==='stand' && b.box[0]>-340 && b.box[2]<-320 && b.box[1]<-320 && b.box[3]>-180;
}

export function buildStadium(b: Building, facade: THREE.Material, night: { value:number }) {
  const g = new THREE.Group(), seats = new ColoredMesher(), frame = new ColoredMesher();
  const glass = new Mesher().attr('aB',4), lights = new Mesher();
  const [x0,z0,x1,z1] = b.box;
  const matrix = new THREE.Matrix4().makeRotationY(Math.PI/2-.005).setPosition((x0+x1)/2,0,(z0+z1)/2);
  const mount = (geometry: THREE.BufferGeometry, material: THREE.Material, cast = true) => {
    // 立面着色器以世界法线推算反射和室内进深，变换直接烘入顶点。
    const mesh = new THREE.Mesh(geometry.applyMatrix4(matrix),material);
    mesh.castShadow = cast; mesh.receiveShadow = true; g.add(mesh);
    return mesh;
  };
  stands(frame,seats);
  pavilion(frame,glass,lights);
  const roof = canopy(frame);
  stadiumLights(frame,lights,matrix.clone().invert());
  mount(glass.build(),facade,false);
  mount(seats.build(),seatMaterial(night));
  const structure = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.75 });
  mount(frame.build(),structure);
  const fabric = new THREE.MeshStandardMaterial({ color:0xfffdf4, side:THREE.DoubleSide,
    roughness:.73, emissive:0xc1dbf6, emissiveIntensity:0 });
  const lamps = new THREE.MeshStandardMaterial({ color:0xfaf5dd,emissive:0xfff5d8,emissiveIntensity:0 });
  mount(roof,fabric).onBeforeRender = () => { fabric.emissiveIntensity = night.value*.36; };
  mount(lights.build(),lamps,false).onBeforeRender = () => { lamps.emissiveIntensity = night.value*3.2; };
  return g;
}

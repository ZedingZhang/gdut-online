// 工大广场。入口圆柱、旗阵、花坡与打卡点使用同一组平面位置。
import * as THREE from 'three';
import type { Campus } from './campus';
import { ColoredMesher, Mesher } from './geo';
import { flagRow, galleryColumns, gateBeds, nameStone, portico } from './landmarks';
import { makeRng } from '../util/math';
import { models } from '../engine/models';
import * as T from '../engine/textures';

/** 每个横截面按高度、左右边缘、前后半径描述。留出略平的刻字面，两侧保留开裂和收分。 */
export function graniteGeometry() {
  const profile = [
    [-.08,-1.53,1.15,.76], [.26,-1.72,1.45,.88], [.74,-1.67,1.69,.94],
    [.94,-1.71,1.73,.89], [1.12,-1.75,2.07,.94], [1.39,-1.82,2.13,1.01],
    [1.94,-1.79,2.02,1.03], [2.46,-1.74,1.76,.99], [2.98,-1.48,1.53,.97],
    [3.29,-1.37,1.14,.94], [3.88,-1.27,.97,.89], [4.28,-1.1,.81,.84],
    [4.72,-.96,.69,.73], [5.13,-.9,.52,.62], [5.48,-.72,.32,.52],
    [5.87,-.56,-.07,.3], [6.06,-.44,-.24,.11], [nameStone.height,-.38,-.34,.032],
  ];
  const mesh = new Mesher().attr('color', 3), rng = makeRng(1208), n = 40;
  for (const [row, [h, left, right, depth]] of profile.entries()) {
    for (let j = 0; j <= n; j++) {
      const a = (j/n - .5) * Math.PI*2, back = Math.max(0, -Math.cos(a));
      const rough = (.015 + Math.min(1, Math.abs(a)) * .19) * Math.min(1, depth/.6);
      const ripple = .42*Math.sin(5*a + h) + .25*Math.sin(11*a - h*.9) + .38*(rng()-.5);
      const x = (left+right)*.5 + ((right-left)*.5 + rough*ripple)*Math.sin(a);
      const z = (depth + ripple*rough + .035*Math.sin(h*3)) * Math.cos(a) + .09*Math.sin(a*2+h) * depth;
      const y = h + rough * (.42*Math.sin(a*3 + h*2) + .36*(rng()-.5));
      // 前面按 x 投影题字，背面沿圆周展开，接缝落在石背。
      const w = Math.max(0, (Math.abs(a) - Math.PI*.5)/(Math.PI*.5));
      const u = (.5 + x*.123)*(1-w) + (a > 0 ? w : 0);
      const k = mesh.v(x, y, z, 0,0,0, u, .023 + h / nameStone.height * .95);
      if (j === n) {
        for (let i = 0; i < 3; i++) mesh.pos[k*3+i] = mesh.pos[(k-n)*3+i];
      }
      const tone = Math.min(1, .97 + ripple*.15 - back*.12 - .25*Math.max(0, 1-h));
      mesh.ex('color', tone, tone, tone);
      if (row && j) mesh.idx.push(k-n-2,k-n-1,k, k-n-2,k,k-1);
    }
  }
  const end = mesh.count - n - 1;
  for (let j = 1; j < n-1; j++) mesh.idx.push(end, end+j, end+j+1);
  const g = mesh.build();
  g.computeVertexNormals();
  return g.translate(nameStone.x, 0, nameStone.z);
}

function porticoFrame(m: ColoredMesher) {
  const { x, z, height: y, bay } = portico;
  const stone = 0xc7b7a7, white = 0xf2f3ee;
  for (const p of galleryColumns) {
    const a = p.x, b = p.z;
    m.color(stone).rod([a,0,b],[a,y,b],.72,16,.65);
    for (let i = 1; i < 8; i++) {
      const t = 4.2*i, r = .735 - t*.0021;
      m.color(0x978475).rod([a,t,b],[a,t+.065,b],r,16);
    }
    m.color(0xdbd1c2).rod([a,4.2,b],[a,4.52,b],.81,16);
    m.color(0x857668).rod([a,y-.37,b],[a,y+.12,b],.73,16);
  }
  // 远端接行政楼的大屋面。三列深梁之间有一条通长的采光口。
  const front = z+4*bay, rear = z-5*bay, span = 10*bay;
  m.color(white);
  for (const i of [-5,-3,0,1,3,4]) {
    m.box(x,z+i*bay,y-.16,y+.93,span,.62,0,3,true);
  }
  for (let i=-20;i<=20;i++) {
    const width = i%4===0 ? .6 : .27;
    m.box(x+i*bay/4,z-2.5*bay,y,y+.78,width,5*bay,0,3,true);
    m.box(x+i*bay/4,z+2.5*bay,y,y+.78,width,3*bay,0,3,true);
    if (i%8===0 || Math.abs(i)===20) m.box(x+i*bay/4,z+bay/2,y,y+.8,width,bay,0,3,true);
  }
  for (const p of [front,rear]) {
    for (let j=0;j<3;j++) m.box(x,p,y+1.1+j*.31,y+1.18+j*.31,span,.082,0,4,true);
    for (let i=-10;i<=10;i++) m.box(x+i*bay/2,p,y+.88,y+1.8,.091,.108);
  }
  for (const side of [-1,1]) {
    const u = x+side*span/2;
    m.box(u,z-bay/2,y-.12,y+.93,.62,9*bay,0,4,true);
    for (let i=0;i<=18;i++) m.box(u,rear+i*bay/2,y+.88,y+1.8,.1,.1);
    for (let j=0;j<3;j++) m.box(u,z-bay/2,y+1.1+j*.31,y+1.18+j*.31,.08,9*bay,0,4,true);
  }
}

// 修剪成带状的绿篱覆盖台阶之间的坡面。顶面沿纵坡放样，三条带之间略有高差。
const bands = [[0,.35,0xbbd641,.3],[.35,.57,0x983948,.36],[.57,1,0x5e8d34,.25]] as const;
function bedPoint(c: Campus, bed: ReturnType<typeof gateBeds>[number], s: number, t: number, lift: number) {
  const { x0,z0,a,b,x1,z1,c:u,d } = bed;
  const x = (x0*(1-t)+a*t)*(1-s) + (x1*(1-t)+u*t)*s;
  const z = (z0*(1-t)+b*t)*(1-s) + (z1*(1-t)+d*t)*s;
  return [x,.13+c.floor*(1-t)+lift,z];
}

function hedges(c: Campus) {
  const m = new ColoredMesher(), rng = makeRng(264);
  for (const bed of gateBeds(c.stairs)) {
    const point = (s: number,t: number,lift: number) => bedPoint(c,bed,s,t,lift);
    m.color(0xad9f89);
    m.quad(point(0,1,-.15),point(1,1,-.15),point(1,1,0),point(0,1,0),[0,0,1],[0,0,5,.1]);
    for (const [start, end, color, lift] of bands) {
      const top = (s: number,t: number) => point(s,t,lift+.018*Math.cos(s*87+t*40)+.037*rng());
      const rows = 5, cols = 32;
      m.color(color);
      const first = m.count;
      for (let i=0;i<=rows;i++) for (let j=0;j<=cols;j++) {
        const t = start+(end-start)*i/rows, s = j/cols, p = top(s,t);
        const k = m.v(p[0],p[1],p[2],0,.98,.2,p[0]*.55,p[2]*.55);
        if (i && j) m.idx.push(k-cols-2,k-1,k, k-cols-2,k,k-cols-1);
      }
      const rim = (j: number) => m.pos.slice((first+j)*3,(first+j)*3+3);
      for (let j=0;j<cols;j++) {
        const k = rows*(cols+1)+j;
        m.quad(point(j/cols,end,0),point((j+1)/cols,end,0),rim(k+1),rim(k),[0,0,1]);
        if (!start || start === .35) m.quad(point((j+1)/cols,start,0),point(j/cols,start,0),rim(j),rim(j+1),[0,0,-1]);
      }
      for (const s of [0,1]) {
        const t = s ? end : start, v = s ? start : end;
        m.quad(point(s,t,-.12),point(s,v,-.12),point(s,v,lift),point(s,t,lift),[2*s-1,0,0],[0,0,4,.35]);
      }
    }
  }
  return m.build();
}

/** 在花坡表面加上有起伏的枝梢。远处退回连续的低模底面。 */
function hedgeTips(c: Campus, geo: THREE.BufferGeometry) {
  const rng = makeRng(305), tint = new THREE.Color(), item = new THREE.Object3D();
  const mat = new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide, roughness:.82 });
  return gateBeds(c.stairs).map(bed=>{
    const cols = Math.ceil((bed.x1-bed.x0)/.52), density = (bed.b-bed.z0)/.49;
    const n = bands.reduce((count,[a,b])=>count+cols*Math.ceil(density*(b-a)),0);
    const leaves = new THREE.InstancedMesh(geo,mat,n);
    leaves.receiveShadow = true;
    let i = 0;
    for (const [start,end,color,lift] of bands) {
      const rows = Math.ceil(density*(end-start));
      for (let row=0;row<rows;row++) for (let col=0;col<cols;col++) {
        const s = (col+.22+rng()*.56)/cols, t = start+(end-start)*(row+.19+rng()*.62)/rows;
        const [x,y,z] = bedPoint(c,bed,s,t,lift);
        item.position.set(x,y+.023+rng()*.046,z);
        item.rotation.set(.17,rng()*Math.PI*2,0,'XYZ');
        item.scale.setScalar(.83+rng()*.63);
        item.updateMatrix();
        leaves.setMatrixAt(i,item.matrix);
        leaves.setColorAt(i++,tint.setHex(color).multiplyScalar(.78+rng()*.91));
      }
    }
    leaves.computeBoundingSphere();
    return leaves;
  });
}

// 旗面上方绘制主旗，下方留白给两列纯色彩旗，共用一次绘制。
function flagTexture() {
  const canvas = document.createElement('canvas');
  canvas.width=384; canvas.height=320;
  const g = canvas.getContext('2d')!;
  g.fillStyle='#ffffff'; g.fillRect(0,0,384,320);
  g.fillStyle='#e41524'; g.fillRect(0,0,384,274);
  g.scale(12.8,12.8); g.fillStyle='#ffdc20';
  for (const [x,y] of [[5,5],[10,2],[12,4],[12,7],[10,9]]) {
    const r = x===5 ? 3 : 1, angle = x===5 ? -Math.PI/2 : Math.atan2(5-y,5-x);
    g.beginPath();
    for (let i=0;i<10;i++) {
      const a = angle+i*Math.PI/5, d = i%2 ? r*.382 : r;
      g.lineTo(x+d*Math.cos(a),y+d*Math.sin(a));
    }
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function pennants(m: ColoredMesher, floor: number) {
  const cloth = new ColoredMesher();
  const colors = [0xe8303b,0x12a5cf,0xfcbe13,0x19b672,0xed3e72,0xff942a,0x268ae4];
  const row = [...flagRow, { x: portico.x, z: 401.55 }];
  for (const [i, {x,z}] of row.entries()) {
    const main = i === flagRow.length;
    const y = floor + (main ? 15 : 9), w = main ? 2.94 : 1.72;
    m.color(0xc0c5c5).rod([x,floor,z],[x,y,z],main ? .11 : .064,8,main ? .075 : .04);
    m.color(0x898582).box(x,z,floor,floor+.21,main ? .8 : .4,main ? .8 : .4);
    cloth.color(main ? 0xffffff : colors[(i*3+Math.floor(i/7)) % colors.length]);
    for (let j=0;j<=10;j++) for (let k=0;k<=3;k++) {
      const t = j/10, u = k/3, a = cloth.v(x+t*w, y-.14-w*(2/3*(1-u)+.108*t*t), z, 0,0,1, t,main ? .2+.8*u : .064);
      if (j && k) cloth.idx.push(a-5,a-1,a, a-5,a,a-4);
    }
  }
  return cloth.build();
}

export class Gate extends THREE.Group {
  private tips: THREE.InstancedMesh[] = [];
  private clock = { value: 0 };
  private illumination = { value: 0 };
  private glass = new THREE.MeshStandardMaterial({ color: 0x655849, emissive: 0xffdc97, emissiveIntensity: 0 });

  constructor(c: Campus) {
    super();
    this.castShadow = true;
    const mount = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.add(mesh);
      return mesh;
    };
    const frame = new ColoredMesher();
    porticoFrame(frame);
    const fabric = new THREE.MeshStandardMaterial({ map:flagTexture(), vertexColors:true, side: THREE.DoubleSide, roughness:.77 });
    fabric.onBeforeCompile = s => {
      s.uniforms.uWind = this.clock;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float a = uv.x*6.8 + uv.y*.75 + position.z*.67 - uWind*5.1;
          transformed.z += uv.x * (.32*sin(a) + .073*sin(1.74*a + uWind));
          transformed.y += .064*uv.x*cos(a-.5);`);
    };
    mount(pennants(frame,c.floor), fabric);
    const {x,z} = nameStone;
    // 碎石灯槽、深色嵌边和四个低矮射灯。
    frame.color(0x655e56).box(x,z,0,.046,5.84,4.08);
    const gravel = new Mesher(), lamps = new Mesher(), rng = makeRng(1958);
    gravel.box(x,z,.04,.06,5.66,3.91,0,1.5);
    const stones = models && new THREE.InstancedMesh(models.Pebble,
      new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.86 }), 1150);
    if (stones) {
      stones.count = 0;
      stones.receiveShadow = true;
      this.add(stones);
    }
    const pebble = new THREE.Object3D(), tint = new THREE.Color();
    for (let i=0;i<(stones ? 1150 : 390);i++) {
      const a = rng()*5.43-2.72, b = rng()*3.72-1.86;
      if (Math.abs(a)<1.46 && Math.abs(b)<.8) continue;
      const size = .046+rng()*.088;
      if (stones) {
        pebble.position.set(x+a,.063,z+b);
        pebble.rotation.set(rng()*.6,i*2.3,rng()*.5);
        pebble.scale.set(size*.78,size*(.44+rng()*.46),size*.57);
        pebble.updateMatrix();
        stones.setMatrixAt(stones.count,pebble.matrix);
        stones.setColorAt(stones.count++, tint.setHex([0xcfc9c5,0x918b83,0xefe4d2,0x827568][i%4]));
      } else {
        frame.color([0x94846f,0x706252,0xa69987,0x584d43][i%4]).box(x+a,z+b,.055,.06+size*.39,size,size*.69,i*2.3);
      }
    }
    for (const side of [-1,1]) {
      for (const b of [-1,1]) {
        const a = x+side*2.63, v = z+b*1.73;
        frame.color(0x3c4240).rod([a,.04,v],[a,.155,v],.17,10);
        lamps.disc(a,v,.139,.161);
      }
    }
    mount(gravel.build(), new THREE.MeshStandardMaterial({ ...T.stoneTex(), roughness: .93 }));
    mount(lamps.build(), this.glass);
    mount(frame.build(), new THREE.MeshStandardMaterial({ vertexColors:true, map:T.concreteTex().map, roughness:.79 }));
    mount(hedges(c), new THREE.MeshStandardMaterial({ vertexColors:true, ...T.hedgeTex(), roughness:.91 }));
    if (models) {
      this.tips = hedgeTips(c,models.Shoots);
      this.add(...this.tips);
    }
    const stone = new THREE.MeshStandardMaterial({ ...T.graniteTex(), vertexColors:true, roughness:.76 });
    // 两束固定的洗墙灯仅照亮校名石。沿用标准材质的法线和反射，不给整座校园增添逐像素光源。
    stone.onBeforeCompile = s => {
      s.uniforms.uStone = { value:new THREE.Vector3(x,0,z) };
      s.uniforms.uGate = this.illumination;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>','#include <common>\nuniform vec3 uStone; uniform float uGate;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          if (uGate>.001) {
            for (int side=-1;side<=1;side+=2) {
              float d = float(side);
              vec3 lamp = uStone + vec3(d*2.67,.25,2.02);
              vec3 toLamp = (viewMatrix*vec4(lamp,1.)).xyz-geometryPosition;
              vec3 axis = mat3(viewMatrix)*normalize(vec3(d*2.37,-3.16,1.54));
              directLight.direction = normalize(toLamp);
              float cone = smoothstep(.5,.983,dot(axis,directLight.direction));
              float power = getDistanceAttenuation(length(toLamp),11.,1.28);
              directLight.color = vec3(1.,.71,.42) * (uGate*cone*power);
              directLight.visible = true;
              RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
            }
          }`);
    };
    if (models) mount(models.Granite, stone).position.set(x,0,z);
    else mount(graniteGeometry(), stone);
  }

  update(time: number, night: number, camera: THREE.Vector3) {
    for (const batch of this.tips) batch.visible = batch.boundingSphere!.distanceToPoint(camera)<64;
    this.clock.value = time;
    this.illumination.value = night*22;
    this.glass.emissiveIntensity = night * 4;
  }
}

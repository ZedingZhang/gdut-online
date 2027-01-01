import * as THREE from 'three';
import { pointInPoly, type Campus } from './campus';
import { WATER_Y, type Water } from './water';
import { makeRng, smooth } from '../util/math';
import type { ModelLibrary } from '../engine/models';

interface Plant { kind: 'Pads'|'Reeds'|'Lily'; x: number; z: number; yaw: number; scale: number }

/** 只在石岸的水侧丛生，桥、栏杆和湖心保留开阔水面。 */
export function waterPlants(c: Pick<Campus,'banks'|'water'>): Plant[] {
  const random = makeRng(753);
  const plants: Plant[] = [];
  const inside = (x: number, z: number) => c.water.some(p => pointInPoly(x,z,p));
  const put = (kind: Plant['kind'], x: number, z: number, scale: number) => {
    plants.push({ kind, x, z, scale, yaw: random()*Math.PI*2 });
  };
  for (const bank of c.banks) {
    if (bank.rail) continue;
    const p = bank.p;
    let gap = random()*7;
    for (let j=2; j<p.length; j+=2) {
      const ax = p[j-2], az = p[j-1], dx = p[j]-ax, dz = p[j+1]-az;
      const len = Math.hypot(dx,dz);
      if (len < .05) continue;
      for (; gap<len; gap += 5+random()*10) {
        const x = ax+dx*gap/len, z = az+dz*gap/len;
        if (x < -128 || x > 275 || z < -35 || z > 500) continue;
        const side = inside(x-dz/len,z+dx/len) ? 1 : -1;
        const nx = -side*dz/len, nz = side*dx/len;
        const count = 4 + Math.floor(random()*7);
        for (let k=0; k<count; k++) {
          const along = (k-count*.5)*.51, dist = .36+random()*.39;
          const a = x+nx*dist+along*dx/len, b = z+nz*dist+along*dz/len;
          if (inside(a,b)) put('Reeds',a,b,.81+random()*.74);
        }
        if (random() < .25) continue;
        const size = 3+random()*6;
        for (let k=0; k<size; k++) {
          const along = .82*(k%4-1.5)+random()*.24, dist = 1.21+Math.floor(k/4)*.86+random()*.36;
          const a = x+nx*dist+along*dx/len, b = z+nz*dist+along*dz/len;
          if (!inside(a,b) || !inside(a-nx*.54,b-nz*.54)) continue;
          put('Pads',a,b,.61+random()*.54);
          if (random() < .55) put('Lily',a,b,.83+random()*.4);
        }
      }
      gap -= len;
    }
  }
  return plants;
}

// 每片水域的平面椭圆都留出水草和转弯余量。后面的野鸭依次跟随。
export const ponds = [
  [211.9,109,5.7,10], [178,144,10,8], [242,212,14,21],
  [102,81,10,4], [22.6,24.7,6,8.7], [158,386,13,6],
] as const;
export function paddle(pond: typeof ponds[number], index: number, time: number, out: THREE.Vector4) {
  const [x,z,rx,rz] = pond;
  const rate = 1/((rx+rz)*.5);
  const a = (time*.61 - index*1.55+.21*Math.sin(time*.31+index))*rate;
  const turn = (.61+.0651*Math.cos(time*.31+index))*rate;
  const r = 1 - index*.058 - .035*Math.sin(time*.32+index*2);
  const drift = -.0112*Math.cos(time*.32+index*2);
  const dx = rx*(r*Math.cos(a)*turn+drift*Math.sin(a));
  const dz = rz*(-r*Math.sin(a)*turn+drift*Math.cos(a)), d = Math.hypot(dx,dz);
  // xy 是水面位置，zw 是水平前向。绘制身体和尾波读取同一份数据。
  return out.set(x+r*rx*Math.sin(a),z+r*rz*Math.cos(a),dx/d,dz/d);
}

const flightPath = new THREE.CatmullRomCurve3([
  [207,5,100],[220,3.7,123],[246,8,156],[231,13,212],[191,7,211],
  [182,4,166],[152,7,133],[161,18,91],[187,16,64],[197,9,78],
].map(([x,y,z]) => new THREE.Vector3(x,y,z)),true);

function egret(model: ModelLibrary, mat: THREE.Material) {
  const body = new THREE.Mesh(model.Egret, mat);
  const wings = [-1,1].map(sign => {
    const wing = new THREE.Mesh(model.EgretWing, mat);
    wing.scale.x = sign;
    body.add(wing);
    return wing;
  });
  return { body, wings };
}

export class Lakeside {
  readonly group = new THREE.Group();
  private plants: Plant[];
  private batches: Record<Plant['kind'],THREE.InstancedMesh>;
  private last = new THREE.Vector3(1e6,0,0);
  private radius = 0;
  private direction = new THREE.Vector3();
  private sample = new THREE.Vector3();
  private time = { value:0 };
  private ducks: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private duck = new THREE.Object3D();
  private head = new THREE.Object3D();
  private pose = new THREE.Vector4();
  private birds: ReturnType<typeof egret>[] = [];
  private readonly length = flightPath.getLength();

  constructor(c: Campus, model: ModelLibrary, private water: Water) {
    this.plants = waterPlants(c);
    const leaves = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.68, side:THREE.DoubleSide });
    leaves.onBeforeCompile = s => {
      s.uniforms.uTime = this.time;
      s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float phase = dot(instanceMatrix[3].xz,vec2(.71,.37));
        transformed.y += .0055*sin(phase + 1.93*uTime);
        transformed.xz += vec2(.071,.031)*smoothstep(.14,1.2,position.y)*sin(2.*uTime+phase);`);
    };
    const batch = (kind: Plant['kind']) => {
      const count = this.plants.filter(p=>p.kind === kind).length;
      const im = new THREE.InstancedMesh(model[kind],leaves,Math.max(count,1));
      im.name = kind;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.frustumCulled = false;
      im.receiveShadow = true;
      im.castShadow = kind === 'Reeds';
      this.group.add(im);
      return im;
    };
    this.batches = { Pads:batch('Pads'), Lily:batch('Lily'), Reeds:batch('Reeds') };
    const feather = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.75, side:THREE.DoubleSide });
    this.ducks = new THREE.InstancedMesh(model.Duck,feather,ponds.length*4);
    this.heads = new THREE.InstancedMesh(model.DuckHead,feather,ponds.length*4);
    this.head.position.set(0,.138,.146);
    this.duck.add(this.head);
    for (const batch of [this.ducks,this.heads]) {
      batch.frustumCulled = false;
      batch.castShadow = batch.receiveShadow = true;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(batch);
    }
    for (let i=0; i<5; i++) {
      const bird = egret(model,feather);
      this.birds.push(bird);
      this.group.add(bird.body);
    }
    this.group.traverse(o => {
      o.layers.enable(1);
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) o.castShadow = o.receiveShadow = true;
    });
  }

  private plantRange(camera: THREE.Vector3, radius: number) {
    if (radius === this.radius && camera.distanceToSquared(this.last) < 4) return;
    this.radius = radius; this.last.copy(camera);
    const batches = Object.values(this.batches);
    for (const im of batches) im.count = 0;
    const m = new THREE.Matrix4(), size = new THREE.Vector3();
    for (const p of this.plants) {
      if ((p.x-camera.x)**2+(p.z-camera.z)**2 > radius*radius) continue;
      const im = this.batches[p.kind];
      m.makeRotationY(p.yaw).scale(size.setScalar(p.scale)).setPosition(p.x,WATER_Y,p.z);
      im.setMatrixAt(im.count++,m);
    }
    for (const im of batches) {
      im.visible = im.count>0;
      im.instanceMatrix.clearUpdateRanges();
      im.instanceMatrix.addUpdateRange(0,im.count*16);
      im.instanceMatrix.needsUpdate = im.visible;
    }
  }

  update(t: number, cam: THREE.Vector3, range: number, night: number, rain: number) {
    this.time.value = t;
    this.plantRange(cam,Math.min(88,range*.72));
    // 每片湖有自己的鸭群，镜头跨过两片水域的中线时也能连续跟踪。
    const wakes = this.water.mat.uniforms.uWakes.value as THREE.Vector4[];
    let count = 0, wake = 0;
    for (const [j,pond] of ponds.entries()) {
      if ((cam.x-pond[0])**2+(cam.z-pond[1])**2>85**2) continue;
      for (let i=0; i<4; i++) {
        const d = this.duck, p = paddle(pond,i,t+j*4.61,this.pose);
        if ((cam.x-p.x)**2+(cam.z-p.y)**2 < 28**2 && wake<wakes.length) wakes[wake++].copy(p);
        d.position.set(p.x,WATER_Y+.008*Math.cos(t*3.6+i),p.y);
        d.scale.setScalar(i===0 ? 1.12 : .83+.06*i);
        d.rotation.set(.034*Math.sin(t*4+i),Math.atan2(p.z,p.w),.043*Math.cos(t*3+i),'YXZ');
        const dip = smooth(.82,1,Math.sin(t*.68+i*1.34));
        this.head.rotation.set(.08*Math.sin(t*3.4+i)+dip*1.31,.32*Math.sin(t*.84+i),0);
        d.updateMatrixWorld();
        this.ducks.setMatrixAt(count,d.matrixWorld);
        this.heads.setMatrixAt(count++,this.head.matrixWorld);
      }
    }
    this.water.mat.uniforms.uWakeCount.value = wake;
    this.ducks.count = this.heads.count = count;
    this.ducks.visible = this.heads.visible = count>0;
    this.ducks.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = count>0;
    const path = flightPath, pos = this.sample, fwd = this.direction;
    for (let i=0; i<this.birds.length; i++) {
      const { body,wings } = this.birds[i];
      const f = ((t*6.9+this.length-i*3.15)/this.length)%1;
      path.getPointAt(f,pos);
      body.visible = night<.77 && rain<.68 && cam.distanceToSquared(pos)<195**2;
      if (!body.visible) continue;
      path.getTangentAt(f,fwd);
      const offset = i%2===1 ? -i*1.07 : i*.82;
      const beat = t*(13.1+i*.18)+2.43*i;
      const power = smooth(-.7,.24,Math.sin(t*1.55+i*.54));
      body.position.set(pos.x+fwd.z*offset,pos.y+i*.22-.049*power*Math.sin(beat),pos.z-fwd.x*offset);
      body.rotation.set(-Math.asin(fwd.y),Math.atan2(fwd.x,fwd.z),.17*Math.sin(6.283*f*3+i*.04),'YXZ');
      const flap = .085+power*(.76*Math.sin(beat)+.066*Math.cos(beat*2));
      wings[0].rotation.z = -flap;
      wings[1].rotation.z = flap;
    }
  }
}

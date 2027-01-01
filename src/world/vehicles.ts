import * as THREE from 'three';
import { surfaceMaterial, type ModelLibrary } from '../engine/models';
import { clamp } from '../util/math';

const wheelbase = 2.7;
const radius = .33;

/** 根据车身航向变化量反推前轮转角。车道接缝和急停不改变轮相。 */
export function frontAngle(previous: number, heading: number, travel: number) {
  if (travel<.001) return 0;
  return clamp(Math.atan(wheelbase*Math.sin(heading-previous)/travel),-.51,.51);
}

function beams() {
  // 两束近光在平坦路面重叠。坡道继续使用车灯本身，避免投影悬空。
  const geometry = new THREE.PlaneGeometry(5.8,10).rotateX(-Math.PI/2).translate(0,.034,7.12);
  const material = new THREE.ShaderMaterial({
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
    uniforms:{ glow:{ value:0 } },
    vertexShader:`varying vec2 at;
      void main(){
        at = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 at; uniform float glow;
      void main(){
        float width = .23+at.y*.095;
        float side = (abs(at.x)-.60)/width;
        float light = exp(-side*side)*smoothstep(2.2,3.4,at.y)*(1.-smoothstep(3.2,12.,at.y));
        gl_FragColor = vec4(vec3(.56,.64,.78),light*glow*.43);
      }`,
  });
  return { geometry,material };
}

/** 近车共享四种网格。每个车轮以本身轮轴为原点，乘上坡度和车身航向后再实例化。 */
export class Vehicles {
  readonly group = new THREE.Group();
  private body: THREE.InstancedMesh;
  private wheel: THREE.InstancedMesh;
  private front: THREE.InstancedMesh;
  private rear: THREE.InstancedMesh;
  private light: THREE.InstancedMesh;
  private beam = beams();
  private batches: THREE.InstancedMesh[];
  private local = new THREE.Matrix4();
  private roll = new THREE.Matrix4();
  private tint = new THREE.Color();
  private power = 0;

  constructor(assets: ModelLibrary, capacity: number) {
    const finish = surfaceMaterial();
    this.body = new THREE.InstancedMesh(assets.CarShell,finish,capacity);
    this.wheel = new THREE.InstancedMesh(assets.CarWheel,finish,capacity*4);
    const lamp = new THREE.MeshBasicMaterial({vertexColors:true});
    this.front = new THREE.InstancedMesh(assets.Headlights,lamp,capacity);
    this.rear = new THREE.InstancedMesh(assets.Taillights,lamp,capacity);
    this.light = new THREE.InstancedMesh(this.beam.geometry,this.beam.material,capacity);
    this.batches = [this.body,this.wheel,this.front,this.rear,this.light];
    for (const batch of this.batches) {
      batch.frustumCulled = false;
      batch.castShadow = batch.receiveShadow = batch===this.body || batch===this.wheel;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (batch!==this.light) batch.layers.enable(1);
      this.group.add(batch);
    }
  }

  begin(night: number, rain: number) {
    this.beam.material.uniforms.glow.value = this.power = Math.max(night,rain*.54);
    for (const batch of this.batches) batch.count = 0;
  }

  add(m: THREE.Matrix4, color: THREE.Color, distance: number, steer: number, braking: boolean) {
    const i = this.body.count++;
    this.body.setMatrixAt(i,m);
    this.body.setColorAt(i,color);
    this.front.setMatrixAt(this.front.count++,m);
    this.front.setColorAt(i,this.tint.setScalar(.66+3.3*this.power));
    this.rear.setMatrixAt(this.rear.count++,m);
    this.rear.setColorAt(i,this.tint.setScalar(braking ? 4.8 : .38+1.48*this.power));
    if (this.power>.08 && Math.abs(m.elements[9])<.003) this.light.setMatrixAt(this.light.count++,m);
    for (const side of [-1,1]) for (const axle of [-1,1]) {
      const turn = axle>0 ? steer : 0;
      this.local.makeRotationY((side<0 ? Math.PI : 0)+turn);
      this.local.multiply(this.roll.makeRotationX(distance*side/radius));
      this.local.setPosition(.795*side,radius,axle*wheelbase*.5);
      this.wheel.setMatrixAt(this.wheel.count++,this.local.premultiply(m));
    }
  }

  finish() {
    for (const batch of this.batches) {
      batch.visible = batch.count>0;
      if (!batch.visible) continue;
      batch.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    }
  }
}

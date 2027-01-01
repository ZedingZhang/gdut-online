import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { models, surfaceMaterial } from '../engine/models';

export const umbrellaColors = [0x2f5a88,0xb0303a,0x292e38,0x4f8a6a,0xe0b84a];
let simple: THREE.BufferGeometry | undefined;
const colors = new Map<number,THREE.Material>();

/** 几何的原点在持伞人的脚下，和人群批次共用坐标与缩放。 */
export function umbrellaGeometry() {
  if (models) return models.Umbrella;
  if (!simple) {
    const cloth = new THREE.ConeGeometry(.58,.26,8,1,true).translate(0,.98,0);
    const shaft = new THREE.CylinderGeometry(.009,.009,1.03,5).translate(0,.59,0);
    const tint = (g: THREE.BufferGeometry,v: number) =>
      g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(v),3));
    simple = mergeGeometries([tint(cloth,1),tint(shaft,.12)])!.translate(-.2,1.05,.16);
  }
  return simple;
}

export function umbrellaMaterial(color = 0xffffff) {
  if (!colors.has(color)) {
    colors.set(color,models ? surfaceMaterial(new THREE.Color(color),true) :
      new THREE.MeshStandardMaterial({ color, vertexColors:true, roughness:.6, side:THREE.DoubleSide }));
  }
  return colors.get(color)!;
}

export function umbrella(i: number) {
  const group = new THREE.Group();
  const shade = new THREE.Mesh(umbrellaGeometry(),umbrellaMaterial(umbrellaColors[i%umbrellaColors.length]));
  shade.castShadow = shade.receiveShadow = true;
  group.add(shade);
  return group;
}

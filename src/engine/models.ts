// Blender 中以米建模，每个名字对应一份共享几何。运动件以转轴为局部原点。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const parts = [
  'LibraryTower', 'LibraryCrown', 'LibraryAtrium', 'LibraryScreen', 'LibraryName',
  'LibraryPier', 'LibraryBalcony', 'LibraryReturn', 'RoofPartition', 'ReadingCorner',
  'AcademicGallery', 'AcademicCorner', 'AcademicLantern', 'AcademicWindow', 'UpperSash',
  'AcademicDoor', 'RainLeader', 'AcademicStair', 'GalleryLight',
  'IncubatorSign', 'CollegeSign',
  'TeachLetter', 'Numeral1', 'Numeral2', 'Numeral3', 'Numeral4', 'Numeral5', 'Numeral6',
  'LaundryBay', 'HeatPump', 'ResidenceRail', 'ServiceLouvre', 'ResidenceWindow',
  'ResidencePassage', 'DryingTee', 'DryingPants', 'ResidencePavilion',
  'PorticoGrid', 'PorticoPier', 'FloodHead',
  'Granite', 'Pebble', 'Bench', 'Lantern', 'LitterBin',
  'CycleFrame', 'CycleFork', 'CycleWheel', 'CycleCrank', 'CyclePedal',
  'Canopy', 'FoldingChair', 'Reception', 'Case', 'TowBar', 'Grip',
  'Pads', 'Lily', 'Reeds', 'Duck', 'DuckHead', 'Egret', 'EgretWing', 'Palm', 'Umbrella', 'Shoots',
  'CarShell', 'CarWheel', 'Headlights', 'Taillights',
] as const;
type Part = typeof parts[number];
export type ModelLibrary = Readonly<Record<Part, THREE.BufferGeometry>>;

export async function parseModels(data: ArrayBuffer): Promise<ModelLibrary> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
  scene.updateMatrixWorld(true);
  const identity = new THREE.Matrix4();
  const out = {} as Record<Part, THREE.BufferGeometry>;
  for (const name of parts) {
    const mesh = scene.getObjectByName(name);
    if (!(mesh instanceof THREE.Mesh) || !mesh.geometry.hasAttribute('color') ||
      !mesh.geometry.hasAttribute('uv') || !mesh.geometry.hasAttribute('normal')) {
      throw new Error('校园模型缺少网格或属性 ' + name);
    }
    // 把 Blender 中额外编辑的旋转和缩放烘入几何，保留共享原点和实例变换。
    out[name] = mesh.matrixWorld.equals(identity) ? mesh.geometry :
      mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  }
  return out;
}

/** 只在启动时装载一次。下载失败时保留原有程序模型和交互。 */
export let models: ModelLibrary | undefined;
export async function loadModels() {
  try {
    const response = await fetch(new URL('../assets/campus.glb', import.meta.url), { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    models = await parseModels(await response.arrayBuffer());
  } catch (error) {
    console.warn('校园模型包不可用，启用简化模型', error);
  }
}

/** 除了需要题字的校名石，UV 两个分量分别存放粗糙度、金属度。
 * 这样一件道具从橡胶到镀铬件只画一次。纯白顶点留给可换色的外壳。 */
export function surfaceMaterial(tint = new THREE.Color(0xffffff), twoSided = false) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, side: twoSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  mat.onBeforeCompile = s => {
    s.uniforms.uPaint = { value: tint };
    s.vertexShader = `uniform vec3 uPaint;
    varying vec2 vFinish;
    ` + s.vertexShader.replace('#include <color_vertex>', `
      #include <color_vertex>
      vFinish = uv;
      if (all(greaterThan(color.rgb, vec3(.998)))) {
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = instanceColor;
        #else
          vColor.rgb = uPaint;
        #endif
      } else {
        vColor.rgb = color.rgb;
      }`);
    s.fragmentShader = 'varying vec2 vFinish;\n' + s.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;');
  };
  return mat;
}

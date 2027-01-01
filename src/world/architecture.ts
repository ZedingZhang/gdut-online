// Blender 构件按米装配。一个部件只保留一份网格，实例变换对齐实景修正后的柱网。
import * as THREE from 'three';
import { surfaceMaterial, type ModelLibrary } from '../engine/models';
import { concreteTex } from '../engine/textures';
import type { Quality } from '../engine/renderer';
import { ColoredMesher } from './geo';
import { portico } from './landmarks';

export function architecturalFinish(night: {value:number}) {
  const mat = surfaceMaterial();
  const standard = mat.onBeforeCompile;
  mat.onBeforeCompile = (s,r) => {
    standard.call(mat,s,r);
    s.uniforms.uAfterDark = night;
    s.uniforms.uPatina = {value:concreteTex().map};
    // 纹理按米投影到实际表面，细长梁、圆柱和不同宽度的开间保持一致的颗粒大小。
    s.vertexShader = 'varying vec3 vMetres;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec4 metric = vec4(position,1.);
      #ifdef USE_INSTANCING
        metric = instanceMatrix * metric;
      #endif
      vMetres = (modelMatrix*metric).xyz;`);
    s.fragmentShader = 'varying vec3 vMetres; uniform float uAfterDark; uniform sampler2D uPatina;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 plane = vec2(vMetres.x+vMetres.z*.93, vMetres.y+vMetres.z*.24);
        float stone = texture2D(uPatina,plane*.245).r;
        float streak = texture2D(uPatina,plane*vec2(.75,.048)).r;
        float weathering = mix(.32,.93,smoothstep(.39,.7,vFinish.x));
        diffuseColor.rgb *= max(.57, 1.+weathering*((stone-.49)*.74+(streak-.49)*.86));
        diffuseColor.rgb *= .65+.35*smoothstep(.03,1.15,vMetres.y);`)
      .replace('float metalnessFactor = vFinish.y;', 'float metalnessFactor = vFinish.y>.985 ? 0. : vFinish.y;')
      // 远处的小倒角只覆盖一个像素。限制极亮金属高光对泛光缓冲的贡献，保留色相。
      .replace('#include <opaque_fragment>', `
        float peak = max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
        if (peak>3.) outgoingLight *= (3.+3.*(1.-exp((3.-peak)/3.)))/peak;
        #include <opaque_fragment>`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        // 架空层周围的白色柱子和金属格栅承接阅览厅的反光。
        vec2 edge = abs(vMetres.xz-vec2(128.46,-16.85));
        if (edge.x<43.8 && edge.y<43.1 && vMetres.y<40.) {
          float arcade = .21*(1.-smoothstep(8.,14.,vMetres.y));
          float wash = .029+.04*smoothstep(27.,35.,vMetres.y);
          totalEmissiveRadiance += uAfterDark*diffuseColor.rgb*(wash*vec3(.61,.73,1.)+arcade*vec3(1.,.72,.37));
        }
        if (vFinish.y>.985) totalEmissiveRadiance += diffuseColor.rgb*(uAfterDark*3.45);
        else if (vFinish.y>.925) totalEmissiveRadiance += diffuseColor.rgb*(.22+uAfterDark*.98);`);
  };
  mat.customProgramCacheKey = () => 'architectural-finish';
  return mat;
}

export type Component = keyof ModelLibrary;
export class Assemblies {
  private item = new THREE.Object3D();
  private groups = new Map<Component,{matrix:THREE.Matrix4; tint:number}[]>();
  put(name: Component, x:number, y:number, z:number, yaw=0, sx=1, sy=1, sz=1, tint=0xffffff) {
    let rows = this.groups.get(name);
    if (!rows) this.groups.set(name,rows=[]);
    this.item.position.set(x,y,z);
    this.item.rotation.set(0,yaw,0);
    this.item.scale.set(sx,sy,sz);
    this.item.updateMatrix();
    rows.push({matrix:this.item.matrix.clone(),tint});
  }
  install(parent:THREE.Group, models:ModelLibrary, material:THREE.Material) {
    const color = new THREE.Color();
    for (const [name,rows] of this.groups) {
      const mesh = new THREE.InstancedMesh(models[name],material,rows.length);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      rows.forEach(({matrix,tint},i) => {
        mesh.setMatrixAt(i,matrix);
        mesh.setColorAt(i,color.setHex(tint));
      });
      mesh.computeBoundingSphere();
      if (detailRanges[name]) mesh.userData.part = name;
      parent.add(mesh);
    }
  }
}

// 长廊、门洞、柱子和屋顶即使只占几个像素也保留轮廓。远窗由立面着色器接手。
const detailRanges: Partial<Record<Component,number>> = {
  AcademicWindow:185, UpperSash:114, RainLeader:92, GalleryLight:113, ReadingCorner:174,
  AcademicGallery:238, AcademicDoor:137, PorticoPier:185, ResidencePavilion:230,
};

function silhouette(part:Component) {
  const m = new ColoredMesher();
  switch (part) {
    case 'PorticoPier':
      m.color(0xbdae9e).rod([0,0,0],[0,portico.height,0],.72,12,.65);
      break;
    case 'ResidencePavilion':
      m.color(0xffffff).box(0,0,2.49,2.96,8.06,8.66,0,1,true);
      for (const x of [-2.8,2.8]) for (const z of [-2.85,2.85]) m.color(0xeceae0).box(x,z,0,2.52,.48,.48);
      break;
    case 'AcademicGallery':
      m.color(0xffffff).box(0,.014,-.38,0,8.4,.238,0,1,true,{back:true,ends:true});
      m.color(0x83b6a3).box(0,0,1.028,1.158,8.4,.09,0,1,true,{ends:true});
      for (const x of [-4.158,0]) m.box(x,0,0,1.04,.097,.082);
      break;
    case 'AcademicDoor':
      m.color(0x505e5c).box(0,.09,.013,3.04,2.02,.18,0,1,false,{back:true});
      break;
    default: return;
  }
  // 与 GLB 相同的表面编码。纯白部分继承各楼层的实例色。
  for (let i=0;i<m.uv.length;i+=2) { m.uv[i]=.71; m.uv[i+1]=.03; }
  return m.build();
}

/** 用整组构件的最近距离判断，避免走到长廊端头时只剩简模。
 * 主相机、日影、湖面倒影共享同一档网格，放大取景时自动增加精细范围。 */
export function buildingDetail(scene: THREE.Object3D) {
  const simple = new Map<Component,THREE.BufferGeometry>();
  const groups: {mesh:THREE.InstancedMesh; near:THREE.BufferGeometry; far?:THREE.BufferGeometry;
    dist:number; sphere:THREE.Sphere; active:boolean}[] = [];
  scene.traverse(o => {
    const name = o.userData.part as Component;
    const dist = detailRanges[name];
    if (!dist || !(o instanceof THREE.InstancedMesh)) return;
    const far = simple.get(name) ?? silhouette(name);
    if (far) simple.set(name,far);
    const sphere = o.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
    groups.push({mesh:o,near:o.geometry,far,dist,sphere,active:true});
  });
  return (cam:THREE.PerspectiveCamera, quality:Quality) => {
    const scale = (quality==='low' ? .58 : quality==='medium' ? .8 : 1)
      * THREE.MathUtils.clamp(cam.projectionMatrix.elements[5]/1.91,1,4);
    for (const b of groups) {
      const visible = b.sphere.distanceToPoint(cam.position) < b.dist * scale * (b.active ? 1.06 : 1);
      if (visible === b.active) continue;
      b.active = visible;
      b.mesh.visible = visible || !!b.far;
      b.mesh.geometry = visible || !b.far ? b.near : b.far;
    }
  };
}

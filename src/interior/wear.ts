// 室内材质的使用痕迹：墙面积灰与蹭痕、涂料颗粒、布料织纹、木桌面磨亮的地方。
// 全部按世界坐标在着色器里计算，不增加贴图和几何；细颗粒随距离淡出，远看不闪烁。
import type { MeshStandardMaterial } from 'three';

export const NOISE = `
varying vec3 vWearP; varying vec3 vWearN;
float wh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float wn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(wh(i),wh(i+vec3(1,0,0)),f.x),mix(wh(i+vec3(0,1,0)),wh(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(wh(i+vec3(0,0,1)),wh(i+vec3(1,0,1)),f.x),mix(wh(i+vec3(0,1,1)),wh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float wf(vec3 p){ return wn(p)*.57 + wn(p*2.17+4.1)*.29 + wn(p*4.6+9.7)*.14; }
`;

const TONE = {
  // 大面积深浅不匀；离地半米内有拖把和鞋蹭出的灰印；天花只留淡淡的水渍
  paint: `float wa = wf(vWearP*.83), wb = wf(vWearP*vec3(3.1,1.7,3.1)+7.);
    float wall = 1. - smoothstep(.2,.6,abs(vWearN.y)), low = WEAR_Y;
    float dirt = wall * (1.-smoothstep(.04,.62,low)) * smoothstep(.38,.72,wb);
    float rub = wall * smoothstep(.66,.8,wn(vWearP*vec3(2.3,19.,2.3))) * (1.-smoothstep(.7,1.5,low)) * smoothstep(.45,.7,wa);
    diffuseColor.rgb *= (.945 + .085*wa) * (1. - .15*dirt - .06*rub);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(1.,.97,.89), smoothstep(.5,.78,wb)*.5*(wall*.5+.5));`,
  // 经纬线交错，掠射角处泛一层绒毛的浅光
  cloth: `vec3 wq = abs(vWearN); vec2 wt = wq.y > .6 ? vWearP.xz : wq.x > wq.z ? vWearP.zy : vWearP.xy;
    vec2 wc = wt * 2300.; float wk = 1. - smoothstep(.35,1.3,max(fwidth(wc.x),fwidth(wc.y)));
    float weave = sin(wc.x)*sin(wc.y);
    diffuseColor.rgb *= 1. + .13*weave*wk + .07*(wf(vWearP*7.)-.5);`,
  // 手常碰的地方颜色浅而亮，缝隙和边角积灰
  wood: `float wa = wf(vWearP*vec3(2.7,2.1,2.7)+3.), wb = wn(vWearP*vec3(31.,9.,31.));
    diffuseColor.rgb *= .9 + .17*wa + .035*wb;
    float ink = smoothstep(.83,.87,wn(vWearP*vec3(47.,3.,19.)))*smoothstep(.6,.72,wn(vWearP*4.3+2.));
    diffuseColor.rgb *= 1. - .22*ink*step(.8,vWearN.y);`,
} as const;
const GRAIN = { paint: [150, .055], cloth: [16, .09], wood: [60, .02] } as const;
const ROUGH = { paint: '.16*(wa-.5)', cloth: '0.', wood: '.26*(.5-wa)' } as const;

/** 顶点着色器里算出世界坐标和法线，实例化的物体也适用 */
export const place = (vertex: string) => vertex.replace('#include <common>', '#include <common>\nvarying vec3 vWearP; varying vec3 vWearN;')
  .replace('#include <begin_vertex>', `#include <begin_vertex>
    vec4 wearP = vec4(position,1.); vec3 wearN = normal;
    #ifdef USE_INSTANCING
      wearP = instanceMatrix * wearP; wearN = mat3(instanceMatrix) * wearN;
    #endif
    vWearP = (modelMatrix * wearP).xyz; vWearN = mat3(modelMatrix) * wearN;`);

/** storey 是层高；贴着多层楼体的墙按各自楼面计算离地高度 */
export function worn<M extends MeshStandardMaterial>(mat: M, kind: keyof typeof TONE, storey?: number): M {
  const [freq, amp] = GRAIN[kind], f = (n: number) => n.toFixed(4);
  mat.onBeforeCompile = s => {
    s.vertexShader = place(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + NOISE)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' +
        TONE[kind].replace('WEAR_Y', storey ? `mod(vWearP.y+.02,${f(storey)})` : 'vWearP.y'))
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + ${ROUGH[kind]}, .08, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float wearFade = 1. - smoothstep(${kind === 'cloth' ? '3.,9.' : '1.4,4.6'}, length(vViewPosition));
        if (wearFade > 0.) {
          vec3 wp = vWearP*${f(freq)}; float w0 = wn(wp);
          vec3 wg = vec3(wn(wp+vec3(.35,0,0)),wn(wp+vec3(0,.35,0)),wn(wp+vec3(0,0,.35))) - w0;
          vec3 wv = (viewMatrix*vec4(wg,0.)).xyz; wv -= normal*dot(wv,normal);
          normal = normalize(normal - wv*${f(amp * 2.4)}*wearFade);
        }`);
  };
  mat.customProgramCacheKey = () => `worn-${kind}-${storey ?? 0}`;
  return mat;
}

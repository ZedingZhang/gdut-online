// 抛光地砖与拉丝不锈钢：按视线反射方向求出照到的是顶灯、窗户还是深色地面，直接算成高光。
// 灯位和窗位与房间的实际布置一致，走动时倒影跟着移动。不做遮挡，强度因此压得较低。
import type { MeshStandardMaterial } from 'three';
import { NOISE, place } from './wear';

/** 顶灯按网格排列：间距、首盏位置、半宽。窗在 -x 墙 */
export interface Lights { W: number; D: number; H: number; px: number; ox: number; sx: number; pz: number; oz: number; sz: number; win: { y0: number; y1: number; n: number }; /** 地面抛光程度，1 为普通地砖 */ polish?: number; /** 贯通前后的灯带 [x, 半宽]，以及被灯带占去、没有格栅灯的 x 区间 */ strips?: [number, number][]; gap?: [number, number] }

export class Gloss {
  /** x 为窗外亮度，y 为灯光亮度 */
  private level = { value: [1, 1] };
  constructor(private q: Lights) {}
  update(day: number, lamp: number) { this.level.value = [day, lamp]; }
  apply<M extends MeshStandardMaterial>(mat: M, kind: 'floor' | 'steel', tile = .6): M {
    const q = this.q, f = (n: number) => n.toFixed(4), w = q.D / q.win.n;
    const sheen = `${NOISE}
      uniform vec2 uLevel;
      float pane(float d, float h, float b){ return 1. - smoothstep(h - b, h + b, d); }
      vec3 sheen(vec3 p, vec3 r, float blur){
        vec3 o = vec3(0.);
        if (r.y > .03) {
          float t = (${f(q.H)} - p.y) / r.y, b = .03 + blur*t; vec2 c = p.xz + r.xz*t, per = vec2(${f(q.px)},${f(q.pz)});
          vec2 e = abs(mod(c - vec2(${f(q.ox)},${f(q.oz)}) + per*.5, per) - per*.5);
          float g = pane(e.x,${f(q.sx)},b) * pane(e.y,${f(q.sz)},b);
          ${q.gap ? `g *= 1. - step(${f(q.gap[0])},c.x)*step(c.x,${f(q.gap[1])});` : ''}
          ${(q.strips ?? []).map(([x, w]) => `g += pane(abs(c.x - ${x < 0 ? `(${f(x)})` : f(x)}),${f(w)},b*.6);`).join(' ')}
          o += vec3(1.,.96,.88) * uLevel.y * g * step(abs(c.x),${f(q.W / 2)}) * step(abs(c.y),${f(q.D / 2)});
        }
        if (r.x < -.03) {
          float t = (${f(-q.W / 2)} - p.x) / r.x, b = .03 + blur*t; vec3 c = p + r*t;
          float e = abs(mod(c.z + ${f(q.D / 2)}, ${f(w)}) - ${f(w / 2)});
          o += vec3(.86,.95,1.) * uLevel.x * pane(abs(c.y - ${f((q.win.y0 + q.win.y1) / 2)}),${f((q.win.y1 - q.win.y0) / 2)},b) * pane(e,${f(w / 2 - .21)},b) * step(abs(c.z),${f(q.D / 2)});
        }
        return o;
      }
    `;
    const body = kind === 'floor' ? `
      { vec3 v = normalize(vWearP - cameraPosition); float wa = wf(vec3(vWearP.xz*.55,1.)), wb = wn(vec3(vWearP.xz*2.6,5.));
        vec2 id = floor(vWearP.xz/${f(tile)}), g = abs(fract(vWearP.xz/${f(tile)}) - .5); float joint = 1. - smoothstep(.485,.5,max(g.x,g.y));
        // 每块砖的色差、走道上磨出的灰
        diffuseColor.rgb *= (.965 + .06*wh(vec3(id,3.))) * (.93 + .11*wa) * (1. - .07*smoothstep(.52,.75,wb));
        vec3 r = reflect(v, normalize(vec3((wh(vec3(id,7.)) - .5)*.012, 1., (wh(vec3(id,9.)) - .5)*.012)));
        float fr = (.035 + .5*pow(1. - clamp(-v.y,0.,1.), 3.2)) * ${f(q.polish ?? 1)};
        totalEmissiveRadiance += sheen(vWearP, r, .035 + .05*wa) * fr * joint * (.75 + .5*wa); }` : `
      { vec3 v = normalize(vWearP - cameraPosition), n = normalize(vWearN); if (dot(n,v) > 0.) n = -n;
        // 拉丝沿水平方向，竖直方向反射被拉长
        vec3 q = vec3(vWearP.x*5.+vWearP.z*5., vWearP.y*430., (vWearP.x-vWearP.z)*(abs(n.y) > .7 ? 430. : 3.)); float far = 1. - smoothstep(1.2,4.,length(vViewPosition));
        float br = (wn(q) - .5) * far, wa = wn(vWearP*2.3);
        vec3 r = reflect(v, normalize(n + vec3(0.,br*.1,0.) + (wa - .5)*.09));
        float up = smoothstep(-.45,.75,r.y); diffuseColor.rgb *= .68 + .44*up + .055*br;
        totalEmissiveRadiance += sheen(vWearP, r, .13) * diffuseColor.rgb * .34; }`;
    mat.onBeforeCompile = s => {
      s.uniforms.uLevel = this.level; s.vertexShader = place(s.vertexShader);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + sheen).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + body);
    };
    mat.customProgramCacheKey = () => `gloss-${kind}-${tile}-${JSON.stringify(q)}`;
    return mat;
  }
}

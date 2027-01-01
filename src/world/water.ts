// 湖面：平面反射 + 菲涅尔 + 法线扰动 + 太阳高光；岸边是石砌护岸，过水道路两侧有栏杆。
import * as THREE from 'three';
import type { Campus } from './campus';
import { Mesher } from './geo';
import { spatialMesh } from './visibility';
import * as T from '../engine/textures';
import { smooth } from '../util/math';

/** 离岸距离图：沿岸线叠画由宽到窄的描边，越靠岸越亮，水色据此由深变浅 */
function shoreMap(c: Campus): THREE.Texture {
  const [x0, z0, x1, z1] = c.bounds, W = 2048, k = W / (x1 - x0), cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round((z1 - z0) * k); const g = cv.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); g.lineCap = g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter';
  for (const w of [15, 12, 9.5, 7.5, 5.5, 4, 2.6, 1.4]) { g.strokeStyle = 'rgb(31,31,31)'; g.lineWidth = w * k; g.beginPath(); for (const b of c.banks) for (let i = 0; i < b.p.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, (b.p[i] - x0) * k, (b.p[i + 1] - z0) * k); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; return t;
}
export const WATER_Y = -0.75;

/** 倒影由上次的镜像投影矩阵采样，远处允许稍大的平移。近岸保留厘米级刷新。 */
export function reuseReflection(age: number, move2: number, distance: number, fovChange: number, rotationDot: number) {
  if (age < 0 || age >= 1 / 12 || fovChange > 0.25 || rotationDot < 0.999995) return false;
  const lake = distance < 300;
  if (move2 < (lake ? 0.015 ** 2 : 0.18 ** 2)) return true;
  // 移动时只短暂复用远处湖面的倒影，快速转向和近水运动仍及时刷新。
  return lake && age < 1 / 30 - 1e-6 && move2 < Math.min(0.24, 0.015 + distance * 0.006) ** 2;
}

/** 镜像相机在水平面下方，向下的射线不会采到水面。保留地平线下方的纹理行及波纹、雨点和滤波余量。 */
export function reflectionRows(cam: THREE.PerspectiveCamera, height: number, lake: boolean, rain: number) {
  const m = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
  // 屏幕方向的世界 y = ax + by + c。在左右边缘取更高的交点，兼容倾斜与偏心投影。
  const a = m[1] / p[0], b = m[5] / p[5];
  if (b >= -1e-6) return height;
  const horizon = .5 - .5 * (Math.abs(a) + a * p[8] + b * p[9] - m[9]) / b;
  // 四层水面法线扰动的分量上界 2.285，两圈雨滴各增加 1。路面积水最大偏移 0.053。
  const pad = lake ? (.04 * (2.285 + 2 * rain) + .009) : .053;
  return Math.min(height, Math.ceil((Math.max(0, horizon) + pad) * height) + 2);
}

export class Water {
  group = new THREE.Group(); mesh: THREE.Mesh; reflect = true;
  readonly mat: THREE.ShaderMaterial;
  private rt = new THREE.WebGLRenderTarget(960, 540, { type: THREE.HalfFloatType });
  private cam = new THREE.PerspectiveCamera(); private texM = new THREE.Matrix4();
  private frustum = new THREE.Frustum(); private vp = new THREE.Matrix4(); private boxes: THREE.Box3[] = [];
  private query: WebGLQuery | null = null;
  private testing = false; private pending = false; private occluded = false; private near = false;
  private lastUpdate = -Infinity;
  private lastPosition = new THREE.Vector3();
  private lastRotation = new THREE.Quaternion();
  private direction = new THREE.Vector3();
  private clip = new THREE.Plane();
  private clipV = new THREE.Vector4();
  private corner = new THREE.Vector4();
  readonly puddles = {
    tMirror: { value: this.rt.texture }, uMirrorVP: { value: this.texM },
    uMirrorY: { value: WATER_Y }, uMirror: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 },
  };

  constructor(c: Campus, private wet: { uWet: { value: number } }) {
    const m = new Mesher(); for (const p of c.water) { m.flat(p, WATER_Y, 1); const b = new THREE.Box3(); for (let i = 0; i < p[0].length; i += 2) b.expandByPoint(new THREE.Vector3(p[0][i], WATER_Y, p[0][i + 1])); this.boxes.push(b); }
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tRef: { value: null }, tNor: { value: null }, uTexM: { value: this.texM }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uDeep: { value: new THREE.Color(0x164141) }, uShallow: { value: new THREE.Color(0x769577) }, tShore: { value: null }, uBox: { value: new THREE.Vector4() }, uSky: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uRef: { value: 1 }, uRain: { value: 0 },
        uWakes: { value: Array.from({length:8},()=>new THREE.Vector4()) }, uWakeCount: { value: 0 }, }]),
      fog: true,
      vertexShader: /* glsl */ `uniform mat4 uTexM; varying vec4 vR; varying vec3 vW;
        #include <common>
        #include <fog_pars_vertex>
        void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vR = uTexM * w; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `uniform sampler2D tRef, tNor, tShore; uniform vec4 uBox; uniform vec4 uWakes[8]; uniform int uWakeCount; uniform float uTime, uRef, uRain; uniform vec3 uSun, uSunCol, uDeep, uShallow, uSky, uTop; varying vec4 vR; varying vec3 vW;
        #include <common>
        #include <fog_pars_fragment>
        float h1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        vec2 drops(vec2 p){ vec2 o = vec2(0.); for(int k=0;k<2;k++){ vec2 c = floor(p), f = fract(p) - .5; float t = fract(uTime * .9 + h1(c + float(k)*7.)); vec2 d = f - (vec2(h1(c*1.3), h1(c*2.7)) - .5) * .5; float r = length(d); float w = sin((r - t * .5) * 42.) * (1.-smoothstep(0., .06, abs(r - t*.5))) * (1. - t); o += normalize(d + 1e-4) * w; p = p * 1.31 + 3.7; } return o; }
        void main(){
          vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW);
          vec3 n1 = texture2D(tNor, vW.xz * .055 + vec2(uTime*.010, uTime*.006)).xyz * 2. - 1., n2 = texture2D(tNor, vW.xz * .16 - vec2(uTime*.018, -uTime*.012)).xyz * 2. - 1., n3 = texture2D(tNor, vW.xz * .011 + uTime*.002).xyz*2.-1.;
          vec3 n4 = texture2D(tNor, vW.xz * .43 + vec2(-uTime*.035, uTime*.028)).xyz * 2. - 1.; float gust = smoothstep(-.35, .45, n3.x + n3.y), near = 1. - smoothstep(6., 60., dist); // 阵风吹过的水面更皱
          vec2 dn = (n1.xy * .55 + n2.xy * .5 + n4.xy * .42 * near) * mix(.45, 1.35, gust) + n3.xy * .3;
          // 鸭身与水面接触处压暗，尾波沿游动方向展开，同一组世界坐标也用于倒影。
          float contact = 0.;
          if (uWakeCount > 0 && dist < 33.) {
            for(int i=0;i<uWakeCount;i++){
              vec2 p = vW.xz - uWakes[i].xy, dir = uWakes[i].zw;
              vec2 right = vec2(-dir.y,dir.x);
              float behind = -dot(p,dir), side = dot(p,right);
              if (behind < -.44 || behind > 3.1 || abs(side) > 1.45) continue;
              contact += exp(-38.*dot(vec2(behind*.57,side),vec2(behind*.57,side)));
              float d = abs(side) - .14 - .32*behind;
              float w = smoothstep(-.29,.16,behind)*(1.-smoothstep(.15,3.1,behind));
              float ridge = sin(d*35. + uTime*2.)*exp(-21.*d*d);
              dn += w*ridge*(sign(side)*right+.32*dir)*.53;
              float rr = length(p);
              dn += p/(rr+.01)*.26*sin(rr*38.-uTime*6.)*(1.-smoothstep(.1,.65,rr));
            }
            dn = clamp(dn,-2.285,2.285);
          }
          if (uRain > .01 && dist < 40.) dn += drops(vW.xz * 1.6) * uRain * (1. - smoothstep(5., 40., dist));
          vec3 N = normalize(vec3(dn.x, mix(3.4, 5.88, uRef), dn.y)); // 没有倒影时靠更明显的波纹撑住水感
          float F = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.), shore = texture2D(tShore, (vW.xz - uBox.xy) / uBox.zw).r;
          vec3 ref = mix(uSky, uTop, smoothstep(.05, .75, reflect(-V, N).y)) * 1.25;
          if (uRef > .5) {
            vec2 uv = vR.xy / max(vR.w, .001) + dn * vec2(.018, .040);
            vec2 su = vec2(.0012, .0045) * (1. + gust);
            ref = (texture2D(tRef, clamp(uv, .002, .998)).rgb * 2. + texture2D(tRef, clamp(uv + su, .002, .998)).rgb + texture2D(tRef, clamp(uv - su, .002, .998)).rgb) * .25;
          }
          F = mix(max(F, .16), F, uRef); float light = dot(uSunCol, vec3(.3333)) * .30 * max(uSun.y, 0.) + dot(uSky, vec3(.3333)) * .55 + .003, ca = pow(max(0.,1. - abs(n1.x + n2.y)), 6.) * shore;
          vec3 body = mix(uDeep, uShallow, clamp(shore * .85 + .12 * n3.x, 0., 1.)) * light * (1. + ca * .8 * uSun.y) * mix(vec3(1.), normalize(uSunCol + .01) * 1.732, .35);
          vec3 H = normalize(V + uSun), G = normalize(vec3(dn.x*.20,1.,dn.y*.20)); float ndh = max(dot(G, H), 0.), sp = pow(ndh, 900.) * 5. + pow(ndh, 90.) * .10;
          vec3 col = mix(body, ref * mix(vec3(1.), vec3(.86,.93,.90), 1. - F), clamp(F * 1.05 + .035, 0., 1.)) + uSunCol * sp * smoothstep(0., .06, uSun.y);
          col = mix(col, vec3(light * .55), smoothstep(.93, 1., shore + n2.x * .10) * .28); // 岸边一线细沫
          gl_FragColor = vec4(col*(1.-.68*min(1.,contact)), 1.);
          #include <fog_fragment>
        }`,
    });
    this.mat.uniforms.tRef.value = this.rt.texture; const [bx0, bz0, bx1, bz1] = c.bounds; this.mat.uniforms.tShore.value = shoreMap(c); (this.mat.uniforms.uBox.value as THREE.Vector4).set(bx0, bz0, bx1 - bx0, bz1 - bz0); this.mat.uniforms.tNor.value = T.waterNormals(); this.mat.uniforms.uTexM.value = this.texM;
    this.mesh = new THREE.Mesh(m.build(), this.mat); this.mesh.frustumCulled = false; this.group.add(this.mesh);
    // 在不透明建筑、地面之后测试真实水面。只读取已返回的结果，不等待 GPU。
    this.mesh.renderOrder = 10;
    this.mesh.onBeforeRender = (r) => {
      if (!this.near || this.pending) return;
      const gl = r.getContext() as WebGL2RenderingContext;
      this.query ??= gl.createQuery();
      if (this.query) {
        gl.beginQuery(gl.ANY_SAMPLES_PASSED, this.query);
        this.testing = true;
      }
    };
    this.mesh.onAfterRender = (r) => {
      if (!this.testing) return;
      const gl = r.getContext() as WebGL2RenderingContext;
      gl.endQuery(gl.ANY_SAMPLES_PASSED);
      this.testing = false;
      this.pending = true;
    };

    const wall = new Mesher(), cap = new Mesher();
    const rail = new Mesher(), post = new Mesher();
    for (const b of c.banks) {
      const p = b.p; let run = 0;
      for (let i = 2; i < p.length; i += 2) {
        const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue;
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        wall.quad([ax, -2.2, az], [bx, -2.2, bz], [bx, 0.14, bz], [ax, 0.14, az], [nx, 0, nz], [run / 2.4, -1, (run + L) / 2.4, 0.06]); run += L;
        if (b.rail) { rail.quad([ax, 0.14, az], [bx, 0.14, bz], [bx, 1.05, bz], [ax, 1.05, az], [nx, 0, nz], [0, 0, L / 1, 1]); const n = Math.max(1, Math.round(L / 3)); for (let k = 0; k <= n; k++) post.box(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, 0, 1.2, 0.16, 0.16, Math.atan2(nx, nz)); }
      }
      cap.ribbon(p, 0.5, 0.14, 1.5);
      for (const s of [-1, 1]) for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue; const nx = (-(bz - az) / L) * 0.25 * s, nz = ((bx - ax) / L) * 0.25 * s; const q = s > 0 ? [[ax, az], [bx, bz]] : [[bx, bz], [ax, az]]; cap.quad([q[0][0] + nx, 0, q[0][1] + nz], [q[1][0] + nx, 0, q[1][1] + nz], [q[1][0] + nx, 0.14, q[1][1] + nz], [q[0][0] + nx, 0.14, q[0][1] + nz], [nx * 4, 0, nz * 4]); }
    }
    const st = T.stoneTex(), stone = new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.normalMap, roughness: 0.9, side: THREE.DoubleSide });
    const con = new THREE.MeshStandardMaterial({ map: T.concreteTex().map, color: 0xd8d2c6, roughness: 0.85 });
    const rm = new THREE.MeshStandardMaterial({ map: T.railTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.3 });
    for (const [g, mt, sh] of [[wall, stone, false], [cap, con, false], [rail, rm, true], [post, con, true]] as const) {
      if (!g.count) continue;
      const me = spatialMesh(g, mt, sh ? 4 : 2);
      me.receiveShadow = true; me.castShadow = sh; this.group.add(me);
    }
  }
  setSize(w: number, h: number) {
    this.rt.setSize(Math.max(64, w >> 1), Math.max(64, h >> 1));
    this.lastUpdate = -Infinity;
  }

  /** 湖面和路面积水共用一次镜像渲染，湖面优先。 */
  update(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    const u = this.puddles;
    u.uTime.value = this.mat.uniforms.uTime.value = time;
    u.uRain.value = this.mat.uniforms.uRain.value;
    const gl = r.getContext() as WebGL2RenderingContext;
    if (this.pending && this.query && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) {
      this.occluded = !gl.getQueryParameter(this.query, gl.QUERY_RESULT);
      this.pending = false;
    }
    const fr = this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let distance = Infinity;
    if (this.reflect && camera.position.y > WATER_Y + 0.1) {
      for (const b of this.boxes) {
        const d = b.distanceToPoint(camera.position);
        if (d < 300 && d < distance && fr.intersectsBox(b)) distance = d;
      }
    }
    this.near = distance < 300;
    if (!this.near) this.occluded = false;
    const lake = this.near && !this.occluded;
    this.mat.uniforms.uRef.value = lake ? 1 : 0;
    u.uMirror.value = this.reflect ? smooth(0.2, 0.75, this.wet.uWet.value) : 0;
    if (!lake && !u.uMirror.value) { this.lastUpdate = -Infinity; return; }
    const plane = lake ? WATER_Y : 0, v = this.cam, h = camera.position.y - plane;
    const age = time - this.lastUpdate;
    if (u.uMirrorY.value === plane && camera.aspect === v.aspect && camera.zoom === v.zoom &&
        reuseReflection(age, this.lastPosition.distanceToSquared(camera.position), lake ? distance : Infinity,
          Math.abs(camera.fov - v.fov), Math.abs(this.lastRotation.dot(camera.quaternion)))) return;
    this.lastUpdate = time;
    this.lastPosition.copy(camera.position);
    this.lastRotation.copy(camera.quaternion);
    u.uMirrorY.value = plane;
    v.copy(camera, false); v.layers.set(1);
    // 关于水平面镜像：位置取反，视线与上方向的 y 分量取反
    const dir = camera.getWorldDirection(this.direction);
    dir.y *= -1;
    v.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    v.up.y *= -1;
    v.position.set(camera.position.x, plane - h, camera.position.z);
    v.lookAt(dir.add(v.position));
    v.updateMatrixWorld();
    const rows = camera.position.y > 0 ? reflectionRows(v, this.rt.height, lake, u.uRain.value) : this.rt.height;
    this.rt.scissorTest = rows < this.rt.height;
    this.rt.scissor.set(0, 0, this.rt.width, rows);
    this.texM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // 斜裁剪近平面，水下部分不进入倒影
    const pl = this.clip.setComponents(0, 1, 0, -(plane + 0.02)).applyMatrix4(v.matrixWorldInverse);
    const cp = this.clipV.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = v.projectionMatrix.elements, q = this.corner;
    q.x = (Math.sign(cp.x) + e[8]) / e[0]; q.y = (Math.sign(cp.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14]; cp.multiplyScalar(2 / cp.dot(q));
    e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    const sh = r.shadowMap.autoUpdate, old = r.getRenderTarget();
    r.shadowMap.autoUpdate = false;
    this.mesh.visible = false;
    try {
      r.setRenderTarget(this.rt); r.render(scene, v);
    } finally {
      r.setRenderTarget(old); r.shadowMap.autoUpdate = sh;
      this.mesh.visible = true;
    }
  }
}

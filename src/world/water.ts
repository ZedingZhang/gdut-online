// 湖面：平面反射 + 菲涅尔 + 法线扰动 + 太阳高光；岸边是石砌护岸，过水道路两侧有栏杆。
import * as THREE from 'three';
import type { Campus } from './campus';
import { Mesher } from './geo';
import * as T from '../engine/textures';

export const WATER_Y = -0.75;
export class Water {
  group = new THREE.Group(); mesh: THREE.Mesh; reflect = true;
  readonly mat: THREE.ShaderMaterial;
  private rt: THREE.WebGLRenderTarget; private cam = new THREE.PerspectiveCamera(); private texM = new THREE.Matrix4();
  private box = new THREE.Box3(); private boxes: THREE.Box3[] = [];
  hide: THREE.Object3D[] = [];

  constructor(c: Campus, uniforms: { uWet: { value: number } }) {
    this.rt = new THREE.WebGLRenderTarget(960, 540, { type: THREE.HalfFloatType, samples: 0 });
    const m = new Mesher(); for (const p of c.water) { m.flat(p, WATER_Y, 1); const b = new THREE.Box3(); for (let i = 0; i < p[0].length; i += 2) b.expandByPoint(new THREE.Vector3(p[0][i], WATER_Y, p[0][i + 1])); this.boxes.push(b); }
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tRef: { value: null }, tNor: { value: null }, uTexM: { value: this.texM }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uDeep: { value: new THREE.Color(0x1d3b36) }, uShallow: { value: new THREE.Color(0x4a6a58) }, uSky: { value: new THREE.Color() }, uRef: { value: 1 }, uRain: { value: 0 } }]),
      fog: true,
      vertexShader: /* glsl */ `uniform mat4 uTexM; varying vec4 vR; varying vec3 vW;
        #include <common>
        #include <fog_pars_vertex>
        void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vR = uTexM * w; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `uniform sampler2D tRef, tNor; uniform float uTime, uRef, uRain; uniform vec3 uSun, uSunCol, uDeep, uShallow, uSky; varying vec4 vR; varying vec3 vW;
        #include <common>
        #include <fog_pars_fragment>
        float h1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        vec2 drops(vec2 p){ vec2 o = vec2(0.); for(int k=0;k<2;k++){ vec2 c = floor(p), f = fract(p) - .5; float t = fract(uTime * .9 + h1(c + float(k)*7.)); vec2 d = f - (vec2(h1(c*1.3), h1(c*2.7)) - .5) * .5; float r = length(d); float w = sin((r - t * .5) * 42.) * smoothstep(.06, 0., abs(r - t*.5)) * (1. - t); o += normalize(d + 1e-4) * w; p = p * 1.31 + 3.7; } return o; }
        void main(){
          vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW);
          vec3 n1 = texture2D(tNor, vW.xz * .055 + vec2(uTime*.010, uTime*.006)).xyz * 2. - 1., n2 = texture2D(tNor, vW.xz * .16 - vec2(uTime*.018, -uTime*.012)).xyz * 2. - 1., n3 = texture2D(tNor, vW.xz * .011 + uTime*.002).xyz*2.-1.;
          vec2 dn = (n1.xy * .5 + n2.xy * .35 + n3.xy * .5) + drops(vW.xz * 1.6) * uRain * smoothstep(40., 5., dist);
          vec3 N = normalize(vec3(dn.x * .13, 1., dn.y * .13));
          float F = .03 + .97 * pow(1. - max(dot(N, V), 0.), 5.);
          vec2 uv = vR.xy / vR.w + dn * .022;
          vec3 ref = mix(uSky, texture2D(tRef, clamp(uv, .002, .998)).rgb, uRef);
          vec3 body = mix(uDeep, uShallow, .35 + .4 * n3.x) * (dot(uSunCol, vec3(.3333)) * .5 * max(uSun.y, .0) + dot(uSky, vec3(.3333)) * .9 + .004);
          vec3 H = normalize(V + uSun); float sp = pow(max(dot(normalize(vec3(dn.x*.22,1.,dn.y*.22)), H), 0.), 420.);
          vec3 col = mix(body, ref, clamp(F + .06, 0., 1.)) + uSunCol * sp * 2.2;
          gl_FragColor = vec4(col, 1.);
          #include <fog_fragment>
        }`,
    });
    this.mat.uniforms.tRef.value = this.rt.texture; this.mat.uniforms.tNor.value = T.waterNormals(); this.mat.uniforms.uTexM.value = this.texM;
    this.mesh = new THREE.Mesh(m.build(), this.mat); this.mesh.frustumCulled = false; this.group.add(this.mesh);

    const wall = new Mesher(), cap = new Mesher();
    const rail = new Mesher(), post = new Mesher();
    for (const b of c.banks) {
      const p = b.p;
      for (let i = 2; i < p.length; i += 2) {
        const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue;
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        wall.quad([ax, -2.2, az], [bx, -2.2, bz], [bx, 0.14, bz], [ax, 0.14, az], [nx, 0, nz], [0, -1, L / 2.4, 0.06]);
        if (b.rail) { rail.quad([ax, 0.14, az], [bx, 0.14, bz], [bx, 1.05, bz], [ax, 1.05, az], [nx, 0, nz], [0, 0, L / 1, 1]); const n = Math.max(1, Math.round(L / 3)); for (let k = 0; k <= n; k++) post.box(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, 0, 1.2, 0.16, 0.16, Math.atan2(nx, nz)); }
      }
      cap.ribbon(p, 0.5, 0.14, 1.5);
      for (const s of [-1, 1]) for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue; const nx = (-(bz - az) / L) * 0.25 * s, nz = ((bx - ax) / L) * 0.25 * s; const q = s > 0 ? [[ax, az], [bx, bz]] : [[bx, bz], [ax, az]]; cap.quad([q[0][0] + nx, 0, q[0][1] + nz], [q[1][0] + nx, 0, q[1][1] + nz], [q[1][0] + nx, 0.14, q[1][1] + nz], [q[0][0] + nx, 0.14, q[0][1] + nz], [nx * 4, 0, nz * 4]); }
    }
    const st = T.stoneTex(), stone = new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.normalMap, roughness: 0.9, side: THREE.DoubleSide });
    const con = new THREE.MeshStandardMaterial({ map: T.concreteTex().map, color: 0xd8d2c6, roughness: 0.85 });
    const rm = new THREE.MeshStandardMaterial({ map: T.railTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.3 });
    for (const [g, mt, sh] of [[wall, stone, false], [cap, con, false], [rail, rm, true], [post, con, true]] as const) { if (!g.count) continue; const me = new THREE.Mesh(g.build(), mt); me.receiveShadow = true; me.castShadow = sh; this.group.add(me); }
    void uniforms;
  }
  setSize(w: number, h: number) { this.rt.setSize(Math.max(64, w >> 1), Math.max(64, h >> 1)); }

  /** 渲染倒影。水面在视野内才做 */
  update(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    this.mat.uniforms.uTime.value = time;
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const near = this.boxes.some((b) => b.distanceToPoint(camera.position) < 420 && fr.intersectsBox(this.box.copy(b)));
    this.mat.uniforms.uRef.value = near && this.reflect ? 1 : 0;
    if (!near || !this.reflect) return;
    const v = this.cam, h = camera.position.y - WATER_Y; if (h < 0.1) return;
    v.copy(camera, false); v.far = 900;
    // 关于水平面镜像：位置取反，视线与上方向的 y 分量取反
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir); dir.y *= -1; const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion); up.y *= -1;
    v.position.set(camera.position.x, WATER_Y - h, camera.position.z); v.up.copy(up); v.lookAt(v.position.clone().add(dir)); v.updateMatrixWorld(); v.projectionMatrix.copy(camera.projectionMatrix);
    this.texM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // 斜裁剪近平面，水下部分不进入倒影
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(WATER_Y + 0.02)).applyMatrix4(v.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = v.projectionMatrix.elements, q = new THREE.Vector4();
    q.x = (Math.sign(cp.x) + e[8]) / e[0]; q.y = (Math.sign(cp.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14]; cp.multiplyScalar(2 / cp.dot(q));
    e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    const vis = this.hide.map((o) => o.visible); this.hide.forEach((o) => (o.visible = false)); this.mesh.visible = false;
    const sh = r.shadowMap.autoUpdate, old = r.getRenderTarget(); r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, v); r.setRenderTarget(old); r.shadowMap.autoUpdate = sh;
    this.mesh.visible = true; this.hide.forEach((o, i) => (o.visible = vis[i]));
  }
}

// 汤锅和蒸笼上的热气：始终面向镜头的薄片，噪声向上流动，边缘淡出。
import * as THREE from 'three';

export function steam(at: { x: number; y: number; z: number; w: number }[]) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, glow: { value: 1 } },
    vertexShader: `varying vec2 q; varying float id;
      void main(){ vec3 c = instanceMatrix[3].xyz; float w = instanceMatrix[0].x; id = c.x*3.7 + c.z*1.9; q = uv;
        vec3 side = normalize(cross(vec3(0.,1.,0.), cameraPosition - c));
        gl_Position = projectionMatrix * viewMatrix * vec4(c + side*position.x*w*(.7 + .7*uv.y) + vec3(0.,position.y*w*2.1,0.),1.); }`,
    fragmentShader: `uniform float t, glow; varying vec2 q; varying float id;
      float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 p = vec2(q.x*2.4 + id, q.y*2.2 - t*.42); p.x += .7*n(vec2(q.y*2. - t*.3, id));
        float a = n(p)*.6 + n(p*2.3 + 4.)*.4, e = smoothstep(0.,.42,q.x)*smoothstep(1.,.58,q.x)*smoothstep(0.,.16,q.y)*smoothstep(1.,.3,q.y);
        gl_FragColor = vec4(vec3(.95)*glow, smoothstep(.3,.85,a)*e*.42); }`,
  });
  const g = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), im = new THREE.InstancedMesh(g, mat, at.length), m = new THREE.Matrix4();
  at.forEach((p, i) => im.setMatrixAt(i, m.makeScale(p.w, p.w, p.w).setPosition(p.x, p.y, p.z))); im.frustumCulled = false; im.renderOrder = 3;
  return { mesh: im, update(dt: number, glow: number) { mat.uniforms.t.value = (mat.uniforms.t.value + dt) % 600; mat.uniforms.glow.value = glow; } };
}

// 地面的小尺度环境：树下的落叶与裸土、墙根的泥水、步道边踩秃的草。约一米一格，细节由着色器里的噪声打散。
import * as THREE from 'three';
import type { Campus, Ring } from './campus';

export interface GroundMask { uMask: { value: THREE.Texture }; uMaskBox: { value: THREE.Vector4 } }
/** R 树冠与树根，G 墙根，B 步道边 */
export function groundMask(c: Campus): GroundMask {
  const [x0, z0, x1, z1] = c.bounds, W = x1 - x0, H = z1 - z0, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineJoin = g.lineCap = 'round';
  const trace = (r: Ring, close = false) => { g.beginPath(); for (let i = 0; i < r.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, r[i] - x0, r[i + 1] - z0); if (close) g.closePath(); };
  for (const r of c.roads) if (!r.bridge && ['footway', 'pedestrian', 'path'].includes(r.kind)) for (const [w, a] of [[2.6, 0.16], [1.2, 0.3]]) { g.strokeStyle = `rgba(0,0,255,${a})`; g.lineWidth = r.w + w; trace(r.pts); g.stroke(); }
  for (const b of c.buildings) for (const p of b.dorm?.ground ?? b.slabs[0]?.polys ?? []) for (const r of p) for (const [w, a] of [[5, 0.16], [3, 0.24], [1.4, 0.4]]) { g.strokeStyle = `rgba(0,255,0,${a})`; g.lineWidth = w; trace(r, true); g.stroke(); }
  const crown = [2.9, 4.4, 1.5, 2.5];
  for (const [x, z, kind, s] of c.trees) {
    const R = crown[kind] * s * 1.15, px = x - x0, pz = z - z0, q = g.createRadialGradient(px, pz, 0, px, pz, R);
    q.addColorStop(0, 'rgba(255,0,0,.95)'); q.addColorStop(Math.min(0.6, 1 / R), 'rgba(255,0,0,.6)'); q.addColorStop(0.7, 'rgba(255,0,0,.36)'); q.addColorStop(1, 'rgba(255,0,0,0)');
    g.fillStyle = q; g.fillRect(px - R, pz - R, R * 2, R * 2);
  }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return { uMask: { value: t }, uMaskBox: { value: new THREE.Vector4(x0, z0, 1 / W, 1 / H) } };
}

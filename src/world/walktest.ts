// 开发用：沿寻路路线自动行走，找出走不通的地方。只在测试页里动态加载。
import type { Campus } from './campus';
export function walkTest(c: Campus, fromX: number, fromZ: number) {
  const bad: string[] = []; let ok = 0; const s = c.nearestNode(fromX, fromZ);
  for (const b of c.buildings) {
    if (!b.campus || !b.doors.length) continue; const d = b.doors[0], t = c.nearestNode(d.x + d.nx * 2, d.z + d.nz * 2, d.y), path = c.path(s, t);
    if (!path.length) { bad.push(b.name + ' 无路径'); continue; }
    path.push([d.x + d.nx * 0.9, d.y, d.z + d.nz * 0.9]); const p = { x: path[0][0], z: path[0][2] }; let y = path[0][1], stuck = 0, fail = '';
    for (let i = 1; i < path.length && !fail; i++) {
      const [tx, , tz] = path[i]; let guard = 0;
      while (Math.hypot(tx - p.x, tz - p.z) > 0.6) {
        const L = Math.hypot(tx - p.x, tz - p.z), q = { x: p.x + ((tx - p.x) / L) * 0.12, z: p.z + ((tz - p.z) / L) * 0.12 }; c.collider.resolve(q, y, 0.3); const h = c.heightAt(q.x, q.z, y);
        if (y > 0.9 && h < y - 0.7) stuck += 5; else { const m = Math.hypot(q.x - p.x, q.z - p.z); stuck = m < 0.03 ? stuck + 1 : Math.max(0, stuck - 0.5); p.x = q.x; p.z = q.z; y += Math.max(-0.09, Math.min(0.09, h - y)); }
        if (stuck > 60 || ++guard > 6000) { fail = `${b.name} 卡在 (${p.x.toFixed(1)}, ${y.toFixed(1)}, ${p.z.toFixed(1)}) → (${tx.toFixed(1)}, ${path[i][1].toFixed(1)}, ${tz.toFixed(1)}) 剩 ${path.length - i}`; break; }
      }
    }
    if (fail) bad.push(fail); else ok++;
  }
  return { ok, bad };
}

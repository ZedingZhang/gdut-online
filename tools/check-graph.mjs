// 用游戏里真实的碰撞与高度逻辑，把导航图的每条边实走一遍。
//   node tools/check-graph.mjs          只报告
//   node tools/check-graph.mjs --write  给走不通的边找绕行路线、补上楼门连线，并写回 campus.json
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = path.resolve(import.meta.dirname, '..'), file = path.join(root, 'public/campus.json'), out = path.join(root, 'node_modules/.cache/gdut');
await build({ root, configFile: false, logLevel: 'error', build: { outDir: out, emptyOutDir: true, minify: false, lib: { entry: path.join(root, 'src/world/campus.ts'), formats: ['es'], fileName: () => 'campus.mjs' } } });
const { Campus } = await import(pathToFileURL(path.join(out, 'campus.mjs')).href);
Campus.prototype.rasterSurfaces = () => {};
const data = JSON.parse(fs.readFileSync(file, 'utf8')), c = new Campus(); c.decode(data);
const N = data.graph.n.map((p) => [p[0] / 100, p[2] / 100, p[1] / 100]);

/** 从 a 直走到 b；成功返回 null，否则返回卡住的位置 */
function walk(a, b) {
  if (Math.abs(a[1] - b[1]) > 0.35 + Math.hypot(a[0] - b[0], a[2] - b[2]) * 0.75) return { why: '过陡', x: a[0], y: a[1], z: a[2] };
  for (const [ox, oz] of [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) { const f = walk1([a[0] + ox, a[1], a[2] + oz], b); if (f) return f; } // 允许起点有半米误差
  return null;
}
function walk1(a, b, r = 0.3) {
  const p = { x: a[0], z: a[2] }; let y = a[1], stuck = 0; const total = Math.hypot(b[0] - a[0], b[2] - a[2]); let guard = total / 0.12 * 2.5 + 80;
  const q0 = { ...p }; c.collider.resolve(q0, y, r); p.x = q0.x; p.z = q0.z;
  for (;;) {
    const dx = b[0] - p.x, dz = b[2] - p.z, L = Math.hypot(dx, dz); if (L < 0.5) return Math.abs(y - b[1]) < 0.5 ? null : { why: '高度', x: p.x, y, z: p.z };
    const q = { x: p.x + (dx / L) * 0.12, z: p.z + (dz / L) * 0.12 }; c.collider.resolve(q, y, r); const h = c.heightAt(q.x, q.z, y);
    if (y > 0.9 && h < y - 0.7) return { why: '踏空', x: p.x, y, z: p.z };
    const m = Math.hypot(q.x - p.x, q.z - p.z); stuck = m < 0.035 ? stuck + 1 : Math.max(0, stuck - 0.5); p.x = q.x; p.z = q.z; y += Math.max(-0.09, Math.min(0.09, h - y));
    if (stuck > 25 || --guard < 0) return { why: '卡住', x: p.x, y, z: p.z };
  }
}
const d2s = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0; return Math.hypot(x - ax - dx * t, z - az - dz * t); };
function blame({ x, z, y }) {
  const near = [], R = 0.75; const line = (r, k, close) => { for (let i = 2; i < r.length; i += 2) if (d2s(x, z, r[i - 2], r[i - 1], r[i], r[i + 1]) < R) return near.push(k); if (close) if (d2s(x, z, r[0], r[1], r[r.length - 2], r[r.length - 1]) < R) near.push(k); };
  for (const t of c.trees) if (Math.hypot(t[0] - x, t[1] - z) < R + 0.4) near.push('树'); for (const t of c.columns) if (Math.hypot(t[0] - x, t[1] - z) < R + 0.3) near.push('柱');
  for (const b of c.banks) line(b.p, '岸'); for (const d of c.decks) for (const r of d.rails) if (Math.abs(d.y - y) < 1.6) line(r, '台栏');
  for (const b of c.buildings) for (const s of b.slabs) if (y + 1.65 > s.y0 && y + 0.35 < s.y1) for (const p of s.polys) for (const r of p) line(r, '墙:' + (b.name || b.kind), true);
  for (const s of c.stairs) for (let i = 2; i < s.pts.length; i += 2) if (d2s(x, z, s.pts[i - 2], s.pts[i - 1], s.pts[i], s.pts[i + 1]) < s.w / 2 + 0.7) { near.push('梯'); break; }
  return [...new Set(near)].join('+') || '不明';
}
/** 0.5 米网格上的局部寻路（用真实碰撞和高度），返回拉直后的折线 */
function detour(a, b, pad = 14, limit = 9000) {
  const G = 0.5, key = (i, j, y) => `${i},${j},${Math.round(y / 1.4)}`, open = [], seen = new Map(), s = { x: a[0], z: a[2] }; c.collider.resolve(s, a[1], 0.34); const X0 = Math.min(a[0], b[0]) - pad, X1 = Math.max(a[0], b[0]) + pad, Z0 = Math.min(a[2], b[2]) - pad, Z1 = Math.max(a[2], b[2]) + pad;
  const push = (f, n) => { let i = open.push([f, n]) - 1; while (i > 0) { const p = (i - 1) >> 1; if (open[p][0] <= open[i][0]) break; [open[p], open[i]] = [open[i], open[p]]; i = p; } };
  const pop = () => { const top = open[0], last = open.pop(); if (open.length) { open[0] = last; let i = 0; for (;;) { let m = i; for (const l of [i * 2 + 1, i * 2 + 2]) if (l < open.length && open[l][0] < open[m][0]) m = l; if (m === i) break; [open[m], open[i]] = [open[i], open[m]]; i = m; } } return top[1]; };
  const st = { x: s.x, y: a[1], z: s.z, i: 0, j: 0, g: 0, p: null }; seen.set(key(0, 0, a[1]), 0); push(0, st); let it = 0;
  while (open.length && it++ < limit) {
    const n = pop(); if (Math.hypot(n.x - b[0], n.z - b[2]) < 0.8 && Math.abs(n.y - b[1]) < 0.9) {
      const pts = []; for (let q = n; q; q = q.p) pts.push([q.x, q.y, q.z]); pts.reverse(); pts[0] = [...a]; pts.push([...b]);
      const line = [pts[0]]; let i = 0; while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 60); while (j > i + 1 && (walk(pts[i], pts[j]) || walk(pts[j], pts[i]))) j--; line.push(pts[j]); i = j; } return line;
    }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue; const x = st.x + (n.i + di) * G, z = st.z + (n.j + dj) * G; if (x < X0 || x > X1 || z < Z0 || z > Z1) continue; let y = n.y, ok = true;
      for (let k = 1; k <= 3 && ok; k++) { const q = { x: n.x + ((x - n.x) * k) / 3, z: n.z + ((z - n.z) * k) / 3 }, qx = q.x, qz = q.z; if (c.collider.resolve(q, y, 0.34) && Math.hypot(q.x - qx, q.z - qz) > 0.01) ok = false; else { const h = c.heightAt(qx, qz, y); if (Math.abs(h - y) > 0.3) ok = false; else y = h; } }
      if (!ok) continue; const g = n.g + Math.hypot(di, dj) * G, kk = key(n.i + di, n.j + dj, y); if (g >= (seen.get(kk) ?? Infinity)) continue; seen.set(kk, g); push(g + Math.hypot(x - b[0], z - b[2]) + Math.abs(y - b[1]), { x, y, z, i: n.i + di, j: n.j + dj, g, p: n });
    }
  }
  return null;
}
const keep = [], broken = [], tally = {}, examples = {};
for (const e of data.graph.e) {
  const f = walk(N[e[0]], N[e[1]]) ?? walk(N[e[1]], N[e[0]]);
  if (!f) { keep.push(e); continue; } broken.push(e); const k = `${f.why}/${blame(f).replace(/墙:.*/, '墙')}`; tally[k] = (tally[k] ?? 0) + 1; (examples[k] ??= []).push(`(${f.x.toFixed(1)},${f.y.toFixed(1)},${f.z.toFixed(1)})`);
}
console.log(`边 ${data.graph.e.length}，可走 ${keep.length}`); for (const [k, v] of Object.entries(tally).sort((a, b) => b[1] - a[1])) console.log(String(v).padStart(5), k, examples[k].filter((_, i) => i % Math.ceil(v / 5) === 0).join(' '));
const write = process.argv.includes('--write'); let fixed = 0;
if (write) for (const e of broken) {
  const a = N[e[0]], b = N[e[1]], L = Math.hypot(a[0] - b[0], a[2] - b[2]), d = detour(a, b); if (!d) continue; let len = 0; for (let i = 1; i < d.length; i++) len += Math.hypot(d[i][0] - d[i - 1][0], d[i][2] - d[i - 1][2]); if (len > L * 3 + 40) continue;
  let prev = e[0]; for (let i = 1; i < d.length; i++) { let id = e[1]; if (i < d.length - 1) { id = N.length; N.push(d[i]); data.graph.n.push([Math.round(d[i][0] * 100), Math.round(d[i][2] * 100), Math.round(d[i][1] * 100)]); } keep.push([prev, id, ...e.slice(2)]); prev = id; } fixed++;
}
if (write) console.log('绕行修复', fixed, '/', broken.length);
// 连通性
const adj = N.map(() => []); for (const [a, b] of keep) { adj[a].push(b); adj[b].push(a); }
const comp = new Array(N.length).fill(-1), size = []; N.forEach((_, i) => { if (comp[i] >= 0) return; const id = size.length, st = [i]; comp[i] = id; let n = 0; while (st.length) { const v = st.pop(); n++; for (const w of adj[v]) if (comp[w] < 0) { comp[w] = id; st.push(w); } } size.push(n); });
const main = size.indexOf(Math.max(...size)); console.log('主连通块', size[main], '/', N.length);
c.gn = Float32Array.from(N.flat()); c.adj = N.map(() => []); const lost = [];
for (const b of c.buildings) if (b.campus && b.doors.length) { const ok = b.doors.some((d) => N.some((n, i) => comp[i] === main && Math.abs(n[1] - d.y) < 0.5 && Math.hypot(n[0] - d.x - d.nx * 2, n[2] - d.z - d.nz * 2) < 14 && !walk(n, [d.x + d.nx * 1.2, d.y, d.z + d.nz * 1.2]))); if (!ok) lost.push(`${b.name}(${b.doors.map((d) => `${d.x.toFixed(0)},${d.y},${d.z.toFixed(0)}`).join(' ')})`); }
/** 把一扇门接入主路网：先试直走，再试绕行。返回折线与目标节点 */
function linkDoor(d, deep) {
  const at = [d.x + d.nx * 1.3, d.y, d.z + d.nz * 1.3];
  const near = N.map((n, i) => [Math.hypot(n[0] - at[0], n[2] - at[2]) + Math.abs(n[1] - at[1]) * 3, i]).filter(([q, i]) => q < 60 && comp[i] === main).sort((p, q) => p[0] - q[0]);
  for (const [, i] of near.slice(0, 10)) if (!walk(at, N[i]) && !walk(N[i], at)) return { line: [at, N[i]], to: i };
  if (deep) for (const [, i] of near.filter((_, k) => k < 4 || k % 6 === 0).slice(0, 9)) { const line = detour(at, N[i], 30, 26000); if (line) return { line, to: i }; }
  return null;
}
/** 原来的门被围住时，沿同一栋楼的外墙另找一处能走到的位置 */
function moveDoor(b, d) {
  const spots = [];
  // 被附属建筑整圈包住的（体育馆），也考虑外圈建筑的墙面
  const ring0 = b.slabs[0].polys[0][0], wraps = c.buildings.filter((o) => o !== b && !o.name && o.cx > b.box[0] - 60 && o.cx < b.box[2] + 60 && o.cz > b.box[1] - 60 && o.cz < b.box[3] + 60 && o.slabs[0].polys.some((p) => { const r = p[0]; for (let i = 0; i < r.length; i += 2) if (Math.hypot(r[i] - ring0[0], r[i + 1] - ring0[1]) < 1) return true; return false; }));
  for (const slab of [...b.slabs, ...wraps.flatMap((o) => o.slabs)].filter((s) => s.y0 < 5)) for (const p of slab.polys) { const r = p[0]; let A = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) A += r[j] * r[i + 1] - r[i] * r[j + 1]; const sg = A > 0 ? 1 : -1;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], L = Math.hypot(dx, dz); if (L < 4) continue; for (let t = 2; t <= L - 2; t += 3) spots.push({ x: r[j] + (dx / L) * t, z: r[j + 1] + (dz / L) * t, nx: (dz / L) * sg, nz: (-dx / L) * sg, y: slab.y0 }); } }
  spots.sort((p, q) => p.y - q.y || Math.hypot(p.x - d.x, p.z - d.z) - Math.hypot(q.x - d.x, q.z - d.z));
  for (const q of spots) {
    const at = { x: q.x + q.nx * 1.3, z: q.z + q.nz * 1.3 }; if (c.collider.resolve({ ...at }, q.y, 1) || Math.abs(c.heightAt(at.x, at.z, q.y) - q.y) > 0.1) continue; // 门前要有一块空地
    if (linkDoor(q, false)) return q;
  }
  return null;
}
if (write) c.buildings.forEach((b, bi) => { if (b.campus) b.doors.forEach((d, di) => {
  let k = linkDoor(d, true); if (!k) { const q = moveDoor(b, d); if (q) { Object.assign(d, q); data.buildings[bi].d[di] = [q.x * 100, q.z * 100, q.nx * 1000, q.nz * 1000, q.y * 100].map(Math.round); k = linkDoor(d, true); console.log('  门移位：', b.name, q.x.toFixed(1), q.y, q.z.toFixed(1)); } }
  if (!k) { console.log('  门无法接入路网：', b.name, d.x.toFixed(1), d.z.toFixed(1)); return; }
  const add = (p) => { N.push(p); data.graph.n.push([Math.round(p[0] * 100), Math.round(p[2] * 100), Math.round(p[1] * 100)]); comp[N.length - 1] = main; return N.length - 1; };
  let prev = add(k.line[0]); for (let i = 1; i < k.line.length; i++) { const id = i < k.line.length - 1 ? add(k.line[i]) : k.to; keep.push([prev, id, 0]); prev = id; }
}); });
if (!write) console.log('到不了的楼：', lost.length ? lost.join(' ') : '无');
if (process.argv.includes('--write')) {
  const RN = data.graph.n.map((p) => [p[0] / 100, p[2] / 100, p[1] / 100]), good = keep.filter((e) => !walk(RN[e[0]], RN[e[1]]) && !walk(RN[e[1]], RN[e[0]])), ga = RN.map(() => []); for (const [a, b] of good) { ga[a].push(b); ga[b].push(a); }
  const seenAt = new Array(RN.length).fill(0); let bestStart = 0, bestN = 0; for (let i = 0; i < RN.length; i++) if (!seenAt[i]) { const st = [i]; let n = 0; seenAt[i] = i + 1; while (st.length) { const v = st.pop(); n++; for (const w of ga[v]) if (!seenAt[w]) { seenAt[w] = i + 1; st.push(w); } } if (n > bestN) { bestN = n; bestStart = i + 1; } }
  const map = new Map(); const n2 = [], e2 = []; for (const e of good) if (seenAt[e[0]] === bestStart) { for (const k of [0, 1]) if (!map.has(e[k])) { map.set(e[k], n2.length); n2.push(data.graph.n[e[k]]); } e2.push([map.get(e[0]), map.get(e[1]), ...e.slice(2)]); }
  data.graph = { n: n2, e: e2 }; fs.writeFileSync(file, JSON.stringify(data)); console.log('已写回', n2.length, e2.length);
}

// npm run models rebuilds the asset pack from the editable file.
// npm run models -- --generate recreates the file from the parametric source.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from 'gltfpack';

const root = fileURLToPath(new URL('..', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'gdut-models-'));
try {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--generate')) throw new Error('Usage: npm run models [-- --generate]');
  const raw = join(temp, 'campus.glb');
  const proc = spawnSync(process.env.BLENDER_BIN || 'blender', [
    '--background', '--factory-startup', '--python-exit-code', '1',
    '--python', 'tools/blender/build.py', '--', raw, ...args,
  ], { cwd: root, stdio: 'inherit' });
  if (proc.error) throw proc.error;
  if (proc.status !== 0) throw new Error('Blender export failed');
  // Keep separate pivots. Float positions avoid scale/offset nodes and preserve
  // the metre-based coordinates used by IK, parking and collision queries.
  const out = join(root, 'src/assets/campus.glb');
  const log = await pack(['-i', raw, '-o', out, '-kv', '-kn', '-vpf', '-vp', '16',
    '-vtf', '-vn', '10', '-cc', '-ce', 'ext'], { read: readFileSync, write: writeFileSync });
  console.log(log, (readFileSync(out).length / 1024).toFixed(0) + ' KiB');
} finally {
  rmSync(temp, { recursive: true, force: true });
}

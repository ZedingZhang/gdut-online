import { Engine } from './engine/renderer';
import { Input } from './engine/input';
import { Audio } from './audio/audio';
import { UI } from './ui/ui';
import { Campus } from './world/campus';
import { World } from './world/world';
import { Game, loadSettings } from './game/game';
import { DEFAULT_LOOK, title } from './game/start';

async function boot() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement, input = new Input(canvas), audio = new Audio(), ui = new UI(input, audio), step = async (label: string, p: number) => { ui.loading(label, p); await new Promise((r) => setTimeout(r, 16)); };
  await step('展开校园地图', 0.05);
  const engine = new Engine(canvas, loadSettings().quality);
  const campus = await Campus.load('campus.json'), world = new World(campus, engine);
  await world.build(step);
  await step('同学们正在赶来', 0.88); engine.onResize = (w, h) => world.water.setSize(w, h); const game = new Game(engine, input, ui, audio, campus, world); game.createPlayer(DEFAULT_LOOK); ui.setCampus(campus); await step('打扫宿舍', 0.95); game.frame(0.016);
  let last = performance.now();
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
  const loop = (t: number) => {
    requestAnimationFrame(loop);
    if (document.hidden) return;
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    game.frame(dt);
  };
  requestAnimationFrame(loop);
  ui.loaded();
  input.onLockLost = () => game.lockLost();
  addEventListener('beforeunload', () => { if (game.running && game.outdoors && !game.doing) game.save(); });
  if (import.meta.env.DEV) (await import('./dev')).devTools(game);
  await title(game);
}
boot().catch((e: unknown) => { console.error(e); const m = e instanceof Error ? e.message : String(e), d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#14171c;color:#f3ede1;font:16px/1.8 "Microsoft YaHei",sans-serif;text-align:center;z-index:9'; d.textContent = `没能启动：${m}。请使用支持 WebGL 2 的浏览器，并开启硬件加速。`; document.body.append(d); });

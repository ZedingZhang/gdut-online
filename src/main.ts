import { Engine } from './engine/renderer';
import { loadModels } from './engine/models';
import { Input } from './engine/input';
import { Audio } from './audio/audio';
import { UI } from './ui/ui';
import { Campus } from './world/campus';
import { World } from './world/world';
import { Game, loadSettings } from './game/game';
import { parseVista } from './game/vistas';
import { DEFAULT_LOOK, title } from './game/start';

async function boot() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement, input = new Input(canvas), audio = new Audio(), ui = new UI(input, audio), step = async (label: string, p: number) => { ui.loading(label, p); await new Promise((r) => setTimeout(r, 16)); };
  if (parseVista(location.hash)) {
    const hint = document.querySelector('.load small');
    if (hint) hint.textContent = matchMedia('(pointer: coarse)').matches
      ? '拖动画面环顾　双指缩放　双击复位'
      : '拖动画面环顾　滚轮缩放　双击复位';
  }
  await step('展开校园地图', 0.05);
  const engine = new Engine(canvas, loadSettings().quality);
  const [campus] = await Promise.all([Campus.load('campus.json'), loadModels()]);
  const world = new World(campus, engine);
  await world.build(step);
  await step('同学们正在赶来', 0.82);
  engine.onResize = (w, h) => world.water.setSize(w, h);
  const game = new Game(engine, input, ui, audio, campus, world);
  game.createPlayer(DEFAULT_LOOK);
  const view = parseVista(location.hash);
  game.showVista(view?.index ?? 0, view?.shot);
  ui.setCampus(campus);
  await step('准备校园光影', .88);
  world.sky.update(game.titleHour, 0, 0, engine.camera.position, engine.camera.position, false);
  await engine.prepareScene(world.scene);
  await step('映出团结湖的倒影', .97);
  game.frame(0.016);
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
boot().catch((e: unknown) => {
  console.error(e);
  const message = e instanceof Error ? e.message : String(e);
  const failure = document.createElement('div');
  failure.className = 'boot-failure';
  const note = document.createElement('div');
  note.textContent = /webgl/i.test(message)
    ? '无法创建 3D 场景。请使用支持 WebGL 2 的浏览器，并开启硬件加速。'
    : '校园加载失败，请检查网络连接后重试。';
  const info = document.createElement('small');
  info.textContent = message;
  const retry = document.createElement('button');
  retry.className = 'btn p';
  retry.textContent = '重新加载';
  retry.onclick = () => location.reload();
  note.append(info,retry);
  failure.append(note);
  document.body.append(failure);
});

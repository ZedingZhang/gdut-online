import * as THREE from 'three';
import { Campus } from './campus';
import { buildGround, type Court } from './ground';
import { groundMask } from './groundMask';
import { Water } from './water';
import { Sky } from './sky';
import { RainCover } from './rainCover';
import { buildBuildings, type FacadeUniforms } from './buildings';
import { buildLibrary } from './library';
import { FacadeDetails } from './facadeDetails';
import { buildingDetail } from './architecture';
import { buildOverpass } from './overpass';
import { buildDecks } from './decks';
import { Trees, Grass } from './trees';
import { Props } from './props';
import { Planting } from './planting';
import { Traffic } from './traffic';
import { Welcome } from './welcome';
import { Lakeside } from './lakeside';
import { models } from '../engine/models';
import { QUALITY, type Engine } from '../engine/renderer';
import { smooth } from '../util/math';

export class World {
  welcome?: Welcome;
  lakeside?: Lakeside;
  scene = new THREE.Scene(); sky!: Sky; water!: Water; trees!: Trees; grass!: Grass; props!: Props; traffic!: Traffic; courts!: Court[]; private fac!: FacadeUniforms; private lib!: THREE.Group; private decks!: THREE.Group;
  private details!: FacadeDetails; planting!: Planting;
  private updateBuildings!: ReturnType<typeof buildingDetail>;
  constructor(readonly campus: Campus, private engine: Engine) {}
  /** 分步搭建，便于显示加载进度 */
  async build(step: (label: string, p: number) => Promise<void>) {
    const s = this.scene, c = this.campus; this.sky = new Sky(s, this.engine.renderer, new RainCover(c));
    await step('给团结湖放水', 0.2); this.water = new Water(c, this.sky.wet);
    const uNightK = { value:0 };
    await step('铺草地、修马路', 0.32); const g = buildGround(c, { ...this.sky.wet, ...this.sky.cover.uniforms, ...this.water.puddles, ...groundMask(c), uNightK }); this.courts = g.courts; s.add(g.group, this.water.group);
    await step('盖教学楼和宿舍', 0.42); const b = buildBuildings(c,uNightK); this.fac = b.uniforms; s.add(b.group);
    this.details = new FacadeDetails(c,uNightK); s.add(this.details.group);
    await step('把图书馆架起来', 0.55); this.lib = buildLibrary(c, b.facade, this.fac.uNightK); s.add(this.lib);
    await step('搭二层连廊', 0.62); this.decks = buildDecks(c, this.fac.uNightK); this.decks.add(buildOverpass()); s.add(this.decks);
    await step('种九千多棵树', 0.7); this.trees = new Trees(c); s.add(this.trees.group); this.grass = new Grass(c); s.add(this.grass.mesh);
    await step('装路灯、摆单车', 0.8); this.props = new Props(c, g.courts); s.add(this.props.group); this.planting = new Planting(c, this.props.footprints()); s.add(this.planting.group); this.traffic = new Traffic(c); s.add(this.traffic.group);
    if (models) {
      this.welcome = new Welcome(c, models);
      this.lakeside = new Lakeside(c,models,this.water);
      s.add(this.welcome.group, this.lakeside.group);
    }
    for (const o of [...g.group.children.filter((m) => m.castShadow && m.name !== 'kerbs'), b.group, this.lib, this.trees.group, this.decks, ...this.props.group.children.filter((m) => m.castShadow && !(m as THREE.InstancedMesh).isInstancedMesh)]) o.traverse((m) => m.layers.enable(1)); // 远处阴影和湖面倒影只画这些
    for (const o of [this.sky.dome, this.sky.far, this.water.group]) o.traverse((m) => m.layers.enable(1)); s.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(1); }); // 倒影里的灯光数量必须和主画面一致，否则着色器会反复切换
    // 静止的大件只算一次矩阵；其余每帧统一更新一次，三遍渲染共用
    s.updateMatrixWorld(true); for (const o of [g.group, b.group, this.lib, this.trees.group, this.decks, this.water.group]) o.updateMatrixWorld = () => {}; s.matrixWorldAutoUpdate = false;
    this.updateBuildings = buildingDetail(s);
  }
  applyQuality() {
    const q = QUALITY[this.engine.quality]; this.sky.setShadows(q.shadow, q.shadowRange, q.farShadow);
    this.water.reflect = q.reflect; if (q.grass) this.grass.setDensity(q.grass); this.grass.mesh.visible = q.grass > 0; this.trees.range = q.treeRange;
  }
  update(dt: number, time: number, hour: number, player: THREE.Vector3): boolean {
    const cam = this.engine.camera; this.sky.update(hour, dt, time, cam.position, player); this.trees.update(cam, time, this.sky.rain); if (this.grass.mesh.visible) this.grass.update(player, time, cam); this.props.update(player, this.sky.night, time, cam);
    this.details.update(cam, this.engine.quality, time, this.sky.rain); this.planting.update(cam.position, this.trees.range);
    this.updateBuildings(cam,this.engine.quality);
    this.welcome?.update(dt, time, cam.position, this.sky.rain);
    this.lakeside?.update(time,cam.position,this.trees.range,this.sky.night,this.sky.rain);
    // 亮灯比例：傍晚渐亮，深夜渐灭
    const n = this.sky.night; this.fac.uNightK.value = n * 1.25; this.fac.uDay.value = 1 - n; this.fac.uSunD.value.copy(this.sky.lightDir); this.fac.uLit.value = hour > 12 ? smooth(17.6, 20, hour) * (1 - 0.45 * smooth(22.3, 24, hour)) * 0.72 : 0.4 * (1 - smooth(0, 2, hour)) * 0.9 + 0.05 + 0.3 * smooth(5.6, 6.6, hour);
    this.fac.uReading.value = smooth(16.75,18.6,hour) * (1-smooth(22,23,hour)) * .96;
    this.fac.uHorizon.value.copy(this.sky.mat.uniforms.uHor.value);
    this.fac.uSkyPane.value.copy(this.sky.mat.uniforms.uMid.value);
    const w = this.water.mat.uniforms, k = this.sky.mat.uniforms; w.uSun.value.copy(this.sky.lightDir); w.uSunCol.value.copy(this.sky.sun.color).multiplyScalar(this.sky.sun.intensity * 0.5); w.uSky.value.copy(k.uMid.value).lerp(k.uHor.value, 0.4); w.uTop.value.copy(k.uTop.value); w.uRain.value = this.sky.rain;
    return this.traffic.update(dt, player.x, player.y, player.z, n, this.sky.rain);
  }
  renderReflection(time: number) { this.scene.updateMatrixWorld(); this.water.update(this.engine.renderer, this.scene, this.engine.camera, time); }
}

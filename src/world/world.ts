import * as THREE from 'three';
import { Campus } from './campus';
import { buildGround, type Court } from './ground';
import { Water } from './water';
import { Sky } from './sky';
import { buildBuildings } from './buildings';
import { buildLibrary } from './library';
import { buildDecks } from './decks';
import { Trees, Grass } from './trees';
import { Props } from './props';
import { Traffic } from './traffic';
import { QUALITY, type Engine } from '../engine/renderer';
import { smooth } from '../util/math';

export class World {
  scene = new THREE.Scene(); sky!: Sky; water!: Water; trees!: Trees; grass!: Grass; props!: Props; traffic!: Traffic; courts!: Court[]; private fac!: { uLit: { value: number }; uNightK: { value: number } }; private lib!: THREE.Group;
  constructor(readonly campus: Campus, private engine: Engine) {}
  /** 分步搭建，便于显示加载进度 */
  async build(step: (label: string, p: number) => Promise<void>) {
    const s = this.scene, c = this.campus; this.sky = new Sky(s, this.engine.renderer);
    await step('铺草地、修马路', 0.2); const g = buildGround(c, this.sky.wet); this.courts = g.courts; s.add(g.group);
    await step('给团结湖放水', 0.32); this.water = new Water(c, this.sky.wet); s.add(this.water.group);
    await step('盖教学楼和宿舍', 0.42); const b = buildBuildings(c); this.fac = b.uniforms; s.add(b.group);
    await step('把图书馆架起来', 0.55); const fm = b.group.children.map((m) => (m as THREE.Mesh).material as THREE.Material).find((m) => m.defines && 'USE_UV' in m.defines)!; this.lib = buildLibrary(c, fm); s.add(this.lib);
    await step('搭二层连廊', 0.62); s.add(buildDecks(c));
    await step('种九千多棵树', 0.7); this.trees = new Trees(c); s.add(this.trees.group); this.grass = new Grass(c); s.add(this.grass.mesh);
    await step('装路灯、摆单车', 0.8); this.props = new Props(c, g.courts); s.add(this.props.group); this.traffic = new Traffic(c); s.add(this.traffic.group);
    this.water.hide.push(this.grass.mesh, this.sky.rainObject, this.traffic.group);
  }
  applyQuality() {
    const q = QUALITY[this.engine.quality], sh = this.sky.sun.shadow; sh.mapSize.set(q.shadow, q.shadow); sh.map?.dispose(); sh.map = null; this.sky.setShadowRange(q.shadowRange);
    this.water.reflect = q.reflect; this.grass.density = q.grass || 1; this.grass.mesh.visible = q.grass > 0; this.trees.range = q.treeRange;
  }
  update(dt: number, time: number, hour: number, player: THREE.Vector3, sheltered: boolean): boolean {
    const cam = this.engine.camera; this.sky.update(hour, dt, time, cam.position, player, sheltered); this.trees.update(cam.position, time); if (this.grass.mesh.visible) this.grass.update(player, time); this.props.update(player, this.sky.night, time);
    // 亮灯比例：傍晚渐亮，深夜渐灭
    const n = this.sky.night; this.fac.uNightK.value = n * 1.25; this.fac.uLit.value = hour > 12 ? smooth(17.6, 20, hour) * (1 - 0.45 * smooth(22.3, 24, hour)) * 0.72 : 0.4 * (1 - smooth(0, 2, hour)) * 0.9 + 0.05 + 0.3 * smooth(5.6, 6.6, hour); (this.lib.userData.glass as THREE.MeshStandardMaterial).emissiveIntensity = n * (hour > 6 && hour < 23 ? 0.85 : 0.12);
    return this.traffic.update(dt, player.x, player.y, player.z, n);
  }
  renderReflection(time: number) { this.water.update(this.engine.renderer, this.scene, this.engine.camera, time); }
}

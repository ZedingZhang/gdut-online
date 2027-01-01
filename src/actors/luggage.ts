import * as THREE from 'three';
import { surfaceMaterial, type ModelLibrary } from '../engine/models';
import type { Player } from './player';
import { clamp, damp } from '../util/math';

/** 以左手关节为锚点反推箱体。拉杆随身高和踏步伸缩，箱轮留在地面。 */
export class Luggage {
  readonly group = new THREE.Group();
  private readonly grip: THREE.Mesh;
  private readonly bar: THREE.Mesh;
  private readonly hand = new THREE.Vector3();
  private readonly sample = new THREE.Vector3();
  private tilt = 0;
  private turn = 0;

  constructor(assets: ModelLibrary) {
    const finish = surfaceMaterial(new THREE.Color(0x547384));
    this.grip = new THREE.Mesh(assets.Grip, finish);
    this.bar = new THREE.Mesh(assets.TowBar, finish);
    this.bar.position.set(0, .606, .073);
    this.group.add(new THREE.Mesh(assets.Case, finish), this.grip, this.bar);
    this.group.visible = false;
    this.group.traverse(o => {
      o.castShadow = o.receiveShadow = true;
      o.layers.enable(1);
    });
  }

  update(dt: number, p: Player) {
    const human = p.human;
    this.group.visible = human.towing && !p.riding && human.action === 'move';
    if (!this.group.visible) {
      this.tilt = this.turn = 0;
      return;
    }
    const parent = human.group;
    human.boneWorld('knuckleL', this.hand);
    parent.worldToLocal(this.hand);
    this.hand.x -= .015;
    this.hand.y += .009;
    this.tilt = damp(this.tilt, .51 * clamp(Math.abs(p.speed) / 2.4), 9, dt);
    this.turn = damp(this.turn, clamp(-human.yawRate * .105, -.28, .28) * (1-human.towTuck), 8, dt);
    const c = Math.cos(this.tilt), s = Math.sin(this.tilt);
    this.group.rotation.set(this.tilt, this.turn, 0, 'YXZ');
    // 取拖行轮的落点。在楼梯边短暂提起箱子，跳跃时与人一起腾空。
    this.sample.set(0, 0, -.075 - .85 * s).applyAxisAngle(parent.up, this.turn).add(this.hand);
    parent.localToWorld(this.sample);
    const y = p.space.heightAt(this.sample.x, this.sample.z, p.pos.y);
    const floor = p.grounded ? clamp((y - p.pos.y) / parent.scale.y, -.16, .17) : 0;
    const bottom = floor + .072*s + .028*(1-c);
    const h = Math.max(.636, (this.hand.y - bottom + .073*s)/c);
    this.grip.position.set(0, h, .073);
    this.bar.scale.y = h - this.bar.position.y;
    this.group.position.copy(this.grip.position).applyQuaternion(this.group.quaternion).negate().add(this.hand);
  }
}

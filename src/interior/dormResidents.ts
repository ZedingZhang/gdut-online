import * as THREE from 'three';
import { crowdLooks } from '../actors/crowd';
import { B } from '../actors/figure';
import { Footing } from '../actors/footing';
import { Human } from '../actors/humanoid';
import { damp, smooth } from '../util/math';
import type { DormLife } from './dormLife';
import type { Room } from './room';

/** 每位住户固定一副骨骼。上下楼不换模型，门彻底关闭后才跳过房内骨骼和脚影。 */
export function dressResidents(room: Room, life: DormLife, blob: THREE.Texture) {
  const looks = crowdLooks(), probe = new Footing();
  const rigs = life.people.map(r => {
    const look = looks[r.look], h = new Human(look.g,look.h);
    h.attachShadow(look.shadow);
    h.resetMotion(r.speed);
    room.scene.add(h.group);
    return { h, r, look };
  });
  const shadows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ map:blob, transparent:true, depthWrite:false, opacity:.65 }), rigs.length*2);
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  room.scene.add(shadows);
  const matrix = new THREE.Matrix4(), foot = new THREE.Vector3(), size = new THREE.Vector3();
  function pose(dt: number, viewer: THREE.Vector3) {
    let count = 0;
    for (const {h,r,look} of rigs) {
      const g = h.group, scale = g.scale.y;
      g.position.set(r.x,r.y,r.z);
      g.rotation.y = r.yaw;
      g.visible = !r.behindDoor;
      if (!g.visible) continue;
      // 远处复用校道行人的简化网格，远近共用骨骼、衣着、步态相位和投影。
      const near = Math.abs(r.y-viewer.y)<2.74 &&
        g.position.distanceToSquared(viewer) < (h.mesh.geometry===look.g ? 8.8**2 : 7.2**2);
      h.mesh.geometry = near ? look.g : look.lod;
      h.action = r.phone ? 'phone' : 'move';
      h.yawRate = r.yawRate;
      h.lookYaw = damp(h.lookYaw,r.lookYaw,8,dt);
      h.lookPitch = damp(h.lookPitch,.42*r.reach,12,dt);
      h.pullDoor = r.activity === 'pull';
      // 握把离地 0.992 米，身材高的住户少抬一点手。拉门时掌心朝向与推门相反。
      h.doorReach = r.reach*((h.pullDoor?.597:.662)-(scale-1)*2.3);
      h.update(dt,r.speed,probe.sample(room,r,r.yaw,scale));
      for (const bone of [B.footL,B.footR]) {
        h.bones[bone].localToWorld(foot.set(0,-.07,.056));
        const y = room.heightAt(foot.x,foot.z,r.y,true);
        const contact = 1 - .74 * smooth(.01,.34,(foot.y-y)/scale);
        size.set(.58,1,.76).multiplyScalar(scale*contact);
        shadows.setMatrixAt(count++,matrix.makeRotationY(r.yaw).scale(size).setPosition(foot.x,y+.012,foot.z));
      }
    }
    shadows.count = count;
    shadows.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    // 几何、衣物材质和手机由校园人群共享，不纳入房间的递归释放。
    for (const {h} of rigs) {
      room.scene.remove(h.group);
      h.mesh.skeleton.dispose();
    }
  }
  pose(.12,new THREE.Vector3().copy(room.access!.spawn));
  return { life, pose, dispose };
}

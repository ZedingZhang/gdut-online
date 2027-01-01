import * as THREE from 'three';
import { crowdLooks, seatedLook } from '../actors/crowd';
import { umbrella } from '../actors/umbrella';
import type { Body } from '../actors/avoid';
import { SLOT_WIDTH } from '../world/parking';
import type { Campus, Space } from '../world/campus';
import { AXLES, RideBike } from '../actors/bike';
import { B } from '../actors/figure';
import { Footing } from '../actors/footing';
import { Human } from '../actors/humanoid';
import { damp, smooth } from '../util/math';
import type { DormLife } from './dormLife';
import type { Room } from './room';
import { residentProps } from './residentProps';
import { EAST, OUTSIDE, isDining, type Place } from './residentRoutes';

type Stage = Room | {scene: THREE.Scene; campus: Campus};

/** 每位住户固定一副骨骼。上下楼不换模型，门彻底关闭后才跳过房内骨骼和脚影。 */
export function dressResidents(initial: Stage, life: DormLife, blob: THREE.Texture) {
  const looks = crowdLooks(), probe = new Footing(), props=residentProps();
  let space: Space, place: Place | undefined;
  const bodies: Body[]=[];
  const rigs = life.people.map(r => {
    const look = looks[r.look], h = new Human(look.g,look.h);
    h.attachShadow(look.shadow);
    h.resetMotion(r.speed);
    const shade=umbrella(r.look);
    h.group.add(shade);
    shade.visible=false;
    const body: Body={x:0,y:0,z:0,yaw:0,mode:'walk',seed:r.id,hello:0,fixed:true,
      cap:r.pace,v:0,speed:r.pace,shift:0,jam:0};
    // 吃饭时书包挂在椅背上
    const bag=new THREE.Mesh(seatedLook(look).bag ?? undefined,h.mesh.material);
    bag.position.z=-.135/h.group.scale.y;
    bag.castShadow=true;
    bag.visible=false;
    h.group.add(bag);
    return {h,r,look,body,shade,bag,near:false,items:props.attach(h),lag:0,
      bike:undefined as RideBike | undefined, travel:0};
  });
  const shadows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ map:blob, color:0x100f18, transparent:true, depthWrite:false, opacity:.57 }), rigs.length*2);
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  function attach(stage: Stage) {
    space='campus' in stage?stage.campus:stage;
    place='campus' in stage?OUTSIDE:stage.access?EAST:stage.passage?.venue;
    // 先把整副骨骼和道具移出旧场景，再让 Room 释放自己的网格。
    for (const rig of rigs) {
      rig.h.group.visible=false;
      rig.lag=.28;
      stage.scene.add(rig.h.group);
    }
    stage.scene.add(shadows);
    shadows.count=0;
    bodies.length=0;
  }
  const matrix = new THREE.Matrix4(), foot = new THREE.Vector3(), size = new THREE.Vector3();
  function pose(dt: number, viewer: THREE.Vector3, rain=false) {
    let count = 0;
    bodies.length=0;
    if (!place) return;
    for (const rig of rigs) {
      const {h,r,look,body,items,shade}=rig;
      const g = h.group, scale = g.scale.y;
      g.position.set(r.x,r.y,r.z);
      g.visible = r.place===place && !r.behindDoor;
      if (!g.visible) { rig.lag=.28; continue; }
      const dist2=g.position.distanceToSquared(viewer);
      const outside=place===OUTSIDE, a=r.outing;
      const trip=a?.ride, ride=trip?.mounted ? trip : undefined;
      // 取还车必须和停车区的实例同帧交接，不能等远处人物下一次更新骨骼。
      if (ride) {
        if (!rig.bike) {
          rig.bike=new RideBike(ride.bike.color);
          g.add(rig.bike.group);
        }
        const bike=rig.bike;
        bike.setColor(ride.bike.color);
        bike.setDistant(dist2>46**2);
        h.rideScale=ride.bike.scale/scale;
        bike.group.scale.setScalar(h.rideScale);
        bike.spin((ride.travel-rig.travel)/ride.bike.scale,ride.pedal,ride.steer);
        rig.travel=ride.travel;
        h.rideTravel=ride.travel+ride.shuffle;
        h.pedal=ride.pedal;
        h.steer=ride.steer;
      } else rig.travel=0;
      if (rig.bike) rig.bike.group.visible=!!ride;
      g.rotation.set(ride?.pitch ?? 0,r.yaw,ride?.roll ?? 0,'YXZ');
      if (outside && dist2<132**2) {
        body.x=r.x; body.y=r.y; body.z=r.z;
        body.yaw=r.yaw; body.v=ride?.phase==='reverse' ? -r.speed : r.speed;
        body.mode=ride ? 'ride' : 'walk';
        body.speed=ride?.speed ?? r.pace;
        bodies.push(body);
      }
      rig.lag+=dt;
      if (outside && dist2>46**2 && rig.lag<.13) continue;
      const elapsed=Math.min(.32,rig.lag);
      rig.lag=0;
      // 远处复用校道行人的简化网格，远近共用骨骼、衣着、步态相位和投影。
      const near = Math.abs(r.y-viewer.y)<2.74 &&
        dist2 < (rig.near ? 8.8**2 : 7.2**2);
      const bare=a?.seated ? seatedLook(look) : look;
      rig.near=near;
      h.mesh.geometry = near ? bare.g : bare.lod;
      rig.bag.visible=!!a?.seated && place!==OUTSIDE && isDining(place);
      rig.bag.scale.setScalar(1/scale);
      shade.visible=outside && rain && a?.phase==='road' && space.ceilingAt(r.x,r.z,r.y)===Infinity;
      h.action = ride ? 'ride' : a?.seated ? (a.tray?'eat':'notes') : r.phone ? 'phone' : 'move';
      h.hold=shade.visible ? 1 : a?.tray && !a.seated ? 3 : 0;
      h.seatY=.46/scale;
      h.yawRate = r.yawRate;
      const unlock=trip?.phase==='unlock';
      h.bikeReach=unlock ? SLOT_WIDTH*.5/scale : 0;
      if (unlock) h.rideScale=trip.bike.scale/scale;
      const support=ride?.phase==='ride' ? 1-smooth(.34,1.84,r.speed) : 1;
      h.rideSupport=damp(h.rideSupport,support,12,elapsed);
      h.lookYaw = damp(h.lookYaw,ride?.phase==='reverse' ? -.92 : unlock ? .4 : r.lookYaw,8,elapsed);
      const lock=unlock || ride?.phase==='lock';
      h.lookPitch = damp(h.lookPitch,lock ? .44 : .42*r.reach,12,elapsed);
      h.pullDoor = r.activity === 'pull';
      // 握把离地 0.992 米，身材高的住户少抬一点手。拉门时掌心朝向与推门相反。
      h.doorReach = r.reach*((h.pullDoor?.597:.662)-(scale-1)*2.3);
      const shuffle=ride?.phase==='turn' || ride?.phase==='align' ? .32*Math.abs(r.yawRate) : 0;
      h.update(elapsed,r.speed+shuffle,ride ? undefined : probe.sample(space,r,r.yaw,scale),trip?.stepAcross);
      if (a) items(a);
      if (outside && dist2>46**2) continue;
      if (ride) {
        size.set(.48,1,.84).multiplyScalar(ride.bike.scale);
        for (const axle of AXLES) {
          g.localToWorld(foot.set(0,0,axle*h.rideScale));
          const y=space.heightAt(foot.x,foot.z,r.y-.46);
          shadows.setMatrixAt(count++,matrix.makeRotationY(r.yaw).scale(size).setPosition(foot.x,y+.016,foot.z));
        }
        continue;
      }
      for (const bone of [B.footL,B.footR]) {
        h.bones[bone].localToWorld(foot.set(0,-.07,.056));
        const y = space.heightAt(foot.x,foot.z,r.y,true);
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
    for (const {h,bike} of rigs) {
      bike?.dispose();
      h.group.removeFromParent();
      h.mesh.skeleton.dispose();
    }
    props.dispose();
    shadows.removeFromParent();
    shadows.geometry.dispose();
    shadows.material.dispose();
    shadows.dispose();
  }
  attach(initial);
  if (!('campus' in initial)) pose(.12,new THREE.Vector3().copy(initial.access?.spawn ?? new THREE.Vector3()));
  return { life, bodies, attach, pose, dispose };
}

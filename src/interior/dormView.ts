// 四楼阳台外的树冠和对楼做成独立近、远层。远处的开间、管栏和衣物沿用外景尺寸。
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { foliageAtlas, grassTex, pavingTex, tileTex } from '../engine/textures';
import { worn } from './wear';
import { ColoredMesher, type Mesher } from '../world/geo';
import { treeGeo } from '../world/trees';
import { facadeTrim } from '../world/facadeTrim';
import { BAY } from '../world/dormPlan';
import { PIPE, RAIL_BARS } from '../world/dorms';
import { lerp, makeRng, smooth } from '../util/math';
import { MIRROR } from './dorm';
import type { DormParts } from './dormFurniture';
import { type EastDorm, END, floorNumber, floorY, HOME, LEAF, LEFT, LEVEL, LOBBY, NEIGHBOURS, ROOF, roomFloor, roomX, STAIRS, TURN } from './eastDorm';
import { type buildLevels, roomDoor } from './dormLevels';
import { neighbourRoom } from './neighbourRoom';
import type { DormLife } from './dormLife';

function outlook(scene: THREE.Group) {
  const rand=makeRng(416), wall=new ColoredMesher(), lit=new ColoredMesher();
  const z=-23, ground=-10.11, span=17*BAY;
  const lawn=new ColoredMesher();
  lawn.color(0xb9b3a1).box(-27,9,ground,ground+.025,4.54,42);
  for(const x of [-29.34,-24.66]) lawn.color(0xcbcab8).box(x,9,ground,ground+.089,.134,42);
  lawn.color(0xc5bdab).box(-20.93,2.83,ground,ground+.08,7.631,2.54);
  wall.color(0x666d6a).box(0,z-2,ground,13,span,1);
  for (let i=-3;i<=3;i++) {
    const y=i*3.32;
    wall.color(0xe4d7c7).box(0,z-.88,y-.37,y,span,2.18,0,1,true);
    wall.color(0xb66c49).box(0,z+.232,y-.34,y-.06,span,.055);
    for(const h of RAIL_BARS) wall.color(PIPE).box(0,z+.098,y+h-.038,y+h+.038,span,.078);
    for(let j=-8;j<=8;j++) {
      const x=j*BAY;
      const on=rand()<.57;
      (on?lit:wall).color(on?(rand()<.6?0xffe1a3:0xe8f2ff):0x384652)
        .box(x-.452,z-1.413,y+.15,y+2.416,1.916,.19);
      wall.color(0x445351).box(x-.452,z-1.286,y+.145,y+2.424,.086,.077);
      wall.color(0xabaea4).box(x+1.281,z-1.111,y+1.94,y+2.516,.794,.456);
      wall.color(0x59605f).box(x+1.213,z-.867,y+2.024,y+2.436,.444,.044);
      if (rand()<.57) {
        wall.color(0x8d9995).box(x,z-.344,y+2.456,y+2.502,2.77,.05);
        for(let n=0;n<3;n++) wall.color([0xeddec2,0xb55a48,0x83a8c1,0x434d59][Math.floor(rand()*4)])
          .box(x-.843+n*.682,z-.336,y+1.42+rand()*.34,y+2.453,.44,.048,rand()-.5);
      }
    }
  }
  for(let i=0;i<=17;i++) {
    const x=(i-8.5)*BAY;
    wall.color(0xe4dcd0).box(x,z-.629,ground,13.19,.236,1.785);
    wall.color(0xbfb9b2).box(x+.24,z-.48,ground,13,.121,.14);
  }
  wall.color(0xd4cab4).box(0,z-.597,12.908,13.22,span+.432,2.054);
  const building=new THREE.MeshBasicMaterial({vertexColors:true});
  // 草坪叠一层大尺度的深浅斑块，步道铺砖
  const flat=(tex:THREE.Texture,w:number,d:number,cz:number,y:number,s:number,tint:(x:number,z:number)=>number)=>{
    const g=new THREE.PlaneGeometry(w,d,Math.ceil(w/4),Math.ceil(d/4)).rotateX(-Math.PI/2).translate(0,y,cz), a=g.attributes, c:number[]=[];
    for(let i=0;i<a.position.count;i++) {
      const x=a.position.getX(i), q=a.position.getZ(i), k=tint(x,q);
      a.uv.setXY(i,x/s,q/s); c.push(k,k,k);
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    const m=new THREE.MeshBasicMaterial({map:tex,vertexColors:true});
    scene.add(new THREE.Mesh(g,m));
    return m;
  };
  const mottled=(x:number,z:number)=>.86+.17*Math.sin(x*.21+1.3*Math.sin(z*.17))*Math.cos(z*.26+x*.05);
  const turf=[flat(grassTex().map,200,128,0,ground,3.1,mottled),flat(pavingTex().map,120,4.2,-14,ground+.03,2.2,()=>.97)];
  const windows=new THREE.MeshBasicMaterial({vertexColors:true});
  const block=new THREE.Group();
  block.add(new THREE.Mesh(wall.build(),building),new THREE.Mesh(lit.build(),windows));
  scene.add(block,new THREE.Mesh(lawn.build(),building));
  const leaves=new THREE.MeshBasicMaterial({map:foliageAtlas(),alphaTest:.42,side:THREE.DoubleSide});
  leaves.alphaToCoverage=true;
  const trees=new THREE.InstancedMesh(treeGeo(0,1),leaves,9);
  for(let i=0;i<trees.count;i++) {
    const scale=1.1+rand()*.633;
    trees.setMatrixAt(i,new THREE.Matrix4().makeRotationY(rand()*6)
      .scale(new THREE.Vector3(scale,scale,scale)).setPosition(i===4?.89:(i-4)*5.1-1.35,ground,i%2?-17.4:-10.5));
  }
  scene.add(trees);
  return {building,windows,leaves,trees,block,turf};
}

function washstandMirror() {
  const {x,y,z,w,h}=MIRROR;
  const mirror=new Reflector(new THREE.PlaneGeometry(w,h),{
    color:0x939a99,textureWidth:256,textureHeight:256,clipBias:.002,multisample:0,
  });
  mirror.position.set(x,y,z);
  mirror.rotation.y=Math.PI/2;
  mirror.visible=false;

  // 镜面正对 +x。用眼睛到镜框四角的四条射线限定视锥，
  // 斜着照镜子也能把整张小纹理用于反射，镜框外的物件不参与这次绘制。
  const lens=new THREE.PerspectiveCamera(), reflect=mirror.onBeforeRender.bind(mirror);
  lens.rotation.y=Math.PI/2;
  lens.far=90;
  mirror.onBeforeRender=(renderer,scene,camera,geometry,material,group)=>{
    const eye=lens.position.setFromMatrixPosition(camera.matrixWorld);
    if (eye.x<=x+.01) return;
    lens.near=eye.x-x;
    const u=eye.z-z, v=y-eye.y;
    lens.projectionMatrix.makePerspective(u-w/2,u+w/2,v+h/2,v-h/2,lens.near,lens.far);
    lens.updateMatrixWorld();
    reflect(renderer,scene,lens,geometry,material,group);
  };
  return mirror;
}

export function dressDorm(scene:THREE.Scene, p:DormParts, floor:Mesher, wood:THREE.Texture, art:THREE.Texture,
    sky:THREE.Color, sun:THREE.DirectionalLight, hemi:THREE.HemisphereLight, lamps:THREE.MeshStandardMaterial) {
  const bedroom=new THREE.Group();
  scene.add(bedroom);
  const add = (m:Mesher, material:THREE.Material, cast=true) => {
    const mesh=new THREE.Mesh(m.build(),material);
    mesh.castShadow=cast; mesh.receiveShadow=true;
    bedroom.add(mesh);
  };
  const tiles=tileTex();
  add(floor,new THREE.MeshStandardMaterial({...tiles,roughness:.38}),false);
  add(p.tiles,worn(new THREE.MeshStandardMaterial({...tiles,color:new THREE.Color(1.28,1.3,1.31),roughness:.32}),'paint'));
  add(p.steel,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.41,metalness:.18}));
  add(p.wood,worn(new THREE.MeshStandardMaterial({map:wood,vertexColors:true,roughness:.54}),'wood'));
  add(p.cloth,worn(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,side:THREE.DoubleSide}),'cloth'));
  add(p.net,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,transparent:true,opacity:.15,side:THREE.DoubleSide,depthWrite:false}),false);
  add(p.glass,new THREE.MeshStandardMaterial({color:0xb7d7e5,roughness:.12,transparent:true,opacity:.124,depthWrite:false}),false);
  add(p.paper,new THREE.MeshStandardMaterial({map:art,roughness:.87}),false);
  add(p.screens,new THREE.MeshBasicMaterial({map:art}),false);
  const tubes=new THREE.MeshBasicMaterial();
  add(p.tubes,tubes,false);
  scene.background=sky;
  const exterior=new THREE.Group();
  scene.add(exterior);
  const {building,windows,leaves,trees,block,turf}=outlook(exterior);
  const courtyard=new THREE.MeshBasicMaterial({vertexColors:true});
  scene.add(new THREE.Mesh(p.atrium.build(),courtyard));
  const laundry=new THREE.Mesh(facadeTrim('shirts').translate(-1.38,-2.52,-.68),
    new THREE.MeshStandardMaterial({color:0xb9d1e5,vertexColors:true,roughness:.92}));
  laundry.position.set(-.946,2.482,-4.251); laundry.scale.setScalar(.78);
  laundry.receiveShadow=laundry.castShadow=true;
  bedroom.add(laundry);

  const inside=new THREE.PointLight(0xfff1d9,3.5,5), fill=new THREE.PointLight(0xe6f3ff,3.5,5);
  scene.add(inside,fill);
  // 阴影视锥包含四层可走的整段外廊，远楼和对面树冠不参与阴影绘制。
  const sh=sun.shadow;
  sh.mapSize.set(2048,1024); sh.bias=-.00026; sh.normalBias=.013;
  Object.assign(sh.camera,{left:-15,right:14,bottom:-6.7,top:6.7,near:1,far:32});
  sh.camera.updateProjectionMatrix();
  sun.target.position.set(0,1,-.74);
  // 只在阳台近处启用小尺寸镜面，低画质和卧室里直接显示镜底。
  const mirror=washstandMirror();
  scene.add(mirror);
  let t=0;
  const update=(dt:number,hour:number,day:number,overcast:number,camera?:THREE.Camera) => {
    mirror.visible=!!camera && camera.position.z < -2.45 && camera.position.distanceToSquared(mirror.position)<7.84;
    t+=dt;
    laundry.rotation.x=.074*Math.sin(t*1.83)+.029*Math.cos(t*3.1);
    const a=(hour-6)*Math.PI/12, altitude=Math.max(0,Math.sin(a));
    const clear=day*(1-overcast), warmth=clear*(1-altitude);
    sun.position.set(5.3*Math.cos(a),3.86+altitude*4.43,-13);
    sun.color.setRGB(1,.965-warmth*.35,.862-warmth*.526);
    sun.intensity=clear*(4.22+warmth*.62);
    // 沿用室友对白的 23 点至 5 点熄灯时段。复用两盏点光给书桌打光，外廊灯仍亮。
    const quiet=smooth(23,23.03,hour)+1-smooth(4.97,5,hour);
    scene.environmentIntensity=.115+.09*day-.046*quiet;
    hemi.intensity=.52+.65*day-.27*quiet;
    inside.position.set(1.31*quiet,2.245-1.081*quiet,1.48);
    fill.position.set(-.15-1.16*quiet,2.264-1.1*quiet,-1.439);
    inside.intensity=lerp(2.87+(1-day)*1.871,.57,quiet);
    fill.intensity=lerp(2.52+(1-day)*1.309,.517,quiet);
    tubes.color.setScalar(lerp(2.4-clear*.6,.08,quiet));
    lamps.emissiveIntensity=1.22-clear*.508;
    const ambient=.075+day*(1.14-overcast*.44);
    courtyard.color.setRGB(.29+day*.539,.303+day*.54,.325+day*.55);
    building.color.setRGB(ambient*.87,ambient*.898,ambient*.923+.069);
    for(const m of turf) m.color.copy(building.color);
    leaves.color.setRGB(ambient*.725,ambient*.879,ambient*.747+.041);
    windows.color.setScalar(lerp(1.29-day*.936,.405,quiet));
  };
  const dispose=()=>{
    scene.remove(mirror);
    mirror.geometry.dispose();
    mirror.dispose();
  };
  return { update, dispose, bedroom, exterior, trees, block, inside, fill, hemi };
}

export function dressLevels(scene:THREE.Scene, access:EastDorm, levels:ReturnType<typeof buildLevels>,
    atlas:THREE.Texture, lamps:THREE.Material, sun:THREE.DirectionalLight, room:ReturnType<typeof dressDorm>) {
  const painted=worn(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.71}),'paint',LEVEL);
  const tiles=new THREE.MeshStandardMaterial({...tileTex(),vertexColors:true,color:new THREE.Color(1.16,1.19,1.22),roughness:.45});
  const sign=new THREE.MeshBasicMaterial({map:atlas});
  // 开敞楼梯能跨层看见住户与建筑，静态构件按材质跨层合并，避免切层时露出空洞。
  const batch = (kind:'m'|'tiles'|'signs'|'lights', material:THREE.Material, shade=false) => {
    const mesh=new THREE.Mesh(mergeGeometries(levels.map(s=>s[kind].build())),material);
    mesh.castShadow=mesh.receiveShadow=shade;
    scene.add(mesh);
  };
  batch('m',painted,true);
  batch('tiles',tiles,true);
  batch('signs',sign);
  batch('lights',lamps);
  const glass=levels[0].glass;
  if(glass.count) scene.add(new THREE.Mesh(glass.build(),new THREE.MeshStandardMaterial({
    color:0x7cacc0,roughness:.17,transparent:true,opacity:.31,depthWrite:false,
  })));
  const leaf=new THREE.Mesh(roomDoor().build(),painted);
  leaf.position.set(LEAF.x,0,LEAF.z);
  leaf.castShadow=leaf.receiveShadow=true;
  scene.add(leaf);
  // 真实门洞和门轴位置来自同一份平面图。所有邻门共享一份门扇，开合只改实例矩阵。
  const doors=new THREE.InstancedMesh(leaf.geometry,painted,NEIGHBOURS.length);
  doors.castShadow=doors.receiveShadow=true;
  doors.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  doors.frustumCulled=false;
  scene.add(doors);
  const enamel=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.73,emissive:0x393327});
  const variants=[0,1,2].map(style=>{
    const {m,lit}=neighbourRoom(style);
    return { fitted:m.build(), tubes:lit.build() };
  });
  const flats=NEIGHBOURS.map((id,i)=>{
    const group=new THREE.Group(), {fitted,tubes}=variants[i%variants.length];
    group.position.set(roomX(id),floorY(roomFloor(id)),0);
    // 416 的原有室内开间略宽，两边的邻室各收窄一点。
    if(id===415 || id===417) group.scale.x=.905;
    group.add(new THREE.Mesh(fitted,enamel),new THREE.Mesh(tubes,lamps));
    group.visible=false;
    scene.add(group);
    return group;
  });
  const matrix=new THREE.Matrix4(), angles=new Float64Array(flats.length).fill(-1);
  const {bedroom,inside,fill,hemi,trees}=room;
  // 从敞开梯间能看到楼间道、树冠和对面两翼。复用窗外宿舍的材质和几何。
  for (const [x,z,yaw] of [[-17,6,Math.PI/2],[-10,15,Math.PI]]) {
    const wing=room.block.clone();
    wing.rotation.y=yaw;
    wing.position.set(x,0,z);
    room.exterior.add(wing);
  }
  const garden=new THREE.InstancedMesh(trees.geometry,trees.material,13);
  for (let i=0;i<3;i++) {
    const size=[.59,.68,.54][i];
    garden.setMatrixAt(i,new THREE.Matrix4().makeRotationY(i*2.13)
      .scale(new THREE.Vector3(size,size*1.12,size)).setPosition(LOBBY.x+(i-1)*7,-9.49,8.53));
  }
  for (let i=0;i<10;i++) {
    const size=[1.1,1.48,.93,1.19,1.27][i%5];
    garden.setMatrixAt(i+3,matrix.makeRotationY(i*2.43)
      .scale(new THREE.Vector3(size,size*1.095,size)).setPosition(i%2?-33.4:-24.24,-10.11,i*4.4-10.67));
  }
  scene.add(garden);
  const stairsLight=new THREE.Vector3(), passageLight=new THREE.Vector3();
  return (p:THREE.Vector3, day:number, life?:DormLife) => {
    const n=floorNumber(p.y);
    let changed=false;
    for(let i=0;i<flats.length;i++) {
      const angle=life?.people[i].angle ?? 0;
      if(angles[i]===angle) continue;
      const {x,y}=flats[i].position;
      flats[i].visible=angle>0;
      doors.setMatrixAt(i,matrix.makeRotationY(angle).setPosition(x+LEAF.x,y,LEAF.z));
      angles[i]=angle;
      changed=true;
    }
    if(changed) doors.instanceMatrix.needsUpdate=true;
    leaf.rotation.y=access.angle;
    // 只剔除完全在关紧的门后的床桌、阳台和室友，开放外廊和梯段跨层可见。
    bedroom.visible=n===HOME && (access.angle>0 || access.inRoom(p));
    sign.color.setScalar(.75+.25*day);
    // 复用卧室的两盏点光。半层转换在相距最远的平台完成，开门时平滑过渡到室内灯。
    const publicArea=1-smooth(0,Math.PI/2,access.angle)*(1-smooth(.65,LEAF.z+.46,p.z));
    const y=floorY(n), x=Math.max(LEFT,Math.min(p.x,0));
    sun.position.x+=x*publicArea; sun.position.y+=p.y*publicArea;
    sun.target.position.set(x*publicArea,1+p.y*publicArea,lerp(-.74,3,publicArea));
    const half=floorY(Math.min(ROOF-1,Math.max(1,Math.floor(p.y/LEVEL)+HOME)))+LEVEL/2;
    const approach=1-smooth(LEFT-1,LEFT+2,p.x);
    const landingX=(STAIRS.start+LEFT)/2;
    const windowX=(TURN+END)/2;
    // 把点光留在最近的廊灯附近，避免角色走动时整条走道突然变亮或熄灭。
    const corridorX=p.x+Math.sin(p.x*Math.PI/BAY)*.7;
    passageLight.set(lerp(corridorX,landingX,approach),y+2.59,lerp(4,STAIRS.mid,approach));
    const towardStairs=1-smooth(LEFT-.5,LOBBY.x,p.x);
    stairsLight.set(lerp(LOBBY.x,windowX,towardStairs),lerp(y,half,towardStairs)+2.58,lerp(-.66,STAIRS.mid,towardStairs));
    inside.position.lerp(passageLight,publicArea);
    fill.position.lerp(stairsLight,publicArea);
    inside.intensity=lerp(inside.intensity,4.8-day*1.54,publicArea);
    fill.intensity=lerp(fill.intensity,5.7-day*1.82,publicArea);
    hemi.intensity=lerp(hemi.intensity,1.07+day*.13,publicArea);
  };
}

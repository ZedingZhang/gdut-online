// 开场和校园取景共用相机。切换视角会更新人流、灯光与天气，不写入新生的存档。
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { Weather } from '../world/sky';

interface Shot {
  id: string; label: string;
  hour: number; weather?: Weather; weekday?: boolean; welcome?: boolean;
  eye: [number,number,number]; target: [number,number,number]; portrait?: [number,number,number];
  fov: number; travel: number;
}

interface Vista { id: string; name: string; shots: Shot[]; menu?: number }

export const vistas: readonly Vista[] = [
  { id:'lake', name:'团结湖畔', shots:[
    { id:'sunset', label:'日落', hour:18.4, eye:[179,3.4,157], target:[66,14,6], fov:52, travel:3.1 },
    { id:'shore', label:'水岸', hour:9.38, eye:[181,.64,155.1], target:[177.32,.92,151.2], fov:53, travel:.24 },
  ] },
  { id:'gate', name:'正门广场', menu:2, shots:[
    { id:'night', label:'校名石', hour:20, eye:[347.3,1.1,450.5], target:[336,3.68,437.5], portrait:[340.02,3.14,437.5], fov:49, travel:.66 },
    { id:'day', label:'全景', hour:8.32, eye:[323.6,.97,472], target:[323.6,10.6,405], portrait:[335.1,8.4,424], fov:50, travel:.61 },
    { id:'welcome', label:'迎新', welcome:true, hour:9.3, eye:[345,1.68,467], target:[349.4,3.65,450], portrait:[353.8,2.72,455], fov:55, travel:1.53 },
  ] },
  { id:'road', name:'挑战路', shots:[
    { id:'rain', label:'雨中', hour:16.65, weather:'rain', eye:[15,1.63,-322], target:[23,4,-287], fov:49, travel:1.14 },
    { id:'morning', label:'早课', hour:8.32, weekday:true, eye:[13.6,1.57,-322], target:[24,3.8,-287], fov:52, travel:.97 },
  ] },
  { id:'library', name:'图书馆', shots:[
    { id:'dusk', label:'黄昏', hour:18.82, eye:[286,61,-85], target:[145,16,5], portrait:[142,17,-5], fov:37, travel:3.12 },
    { id:'day', label:'全景', hour:9.65, eye:[259,41,-64], target:[149,17,-4], portrait:[158,16,-15], fov:41, travel:2.38 },
    { id:'front', label:'正面', hour:8.47, eye:[207,9,-23], target:[169,17,-21], fov:45, travel:1.45 },
  ] },
  { id:'teaching', name:'教学六号楼', shots:[
    { id:'street', label:'街角', hour:15.55, weekday:true, eye:[19,14,-328], target:[43,7.9,-262], portrait:[40.35,10.4,-291], fov:42, travel:1.66 },
    { id:'detail', label:'楼号', hour:16.1, eye:[26,13,-307], target:[46,14,-286], fov:47, travel:.78 },
    { id:'bridge', label:'连廊', hour:18.87, eye:[36,10,-321], target:[55,9,-284], fov:44, travel:1.36 },
  ] },
  { id:'dorm', name:'东区五栋', shots:[
    { id:'dusk', label:'楼端', hour:18.68, eye:[63,19.74,-467], target:[90,15.5,-495], portrait:[83.6,14.5,-491.3], fov:49, travel:1.55 },
    { id:'balcony', label:'阳台', hour:16, eye:[109,12,-481], target:[115,14,-488], fov:48, travel:.43 },
    { id:'night', label:'夜景', hour:19.7, eye:[93,12.3,-476], target:[142,12,-476], fov:56, travel:1.65 },
  ] },
];

export function parseVista(hash: string) {
  if (!hash.startsWith('#')) return;
  const [id, angle, ...extra] = hash.slice(1).split('/');
  const index = vistas.findIndex(v => v.id === id);
  if (index < 0 || extra.length) return;
  const shot = angle === undefined ? 0 : vistas[index].shots.findIndex(v => v.id === angle);
  if (shot >= 0) return { index, shot };
}

export class Viewfinder {
  index = 0;
  angle = 0;
  yaw = 0;
  pitch = 0;
  zoom = 1;
  get place() { return vistas[this.index]; }
  get shot() { return this.place.shots[this.angle]; }
  get hash() { return '#' + this.place.id + (this.angle ? '/' + this.shot.id : ''); }

  select(index: number, angle?: number) {
    this.index = MathUtils.euclideanModulo(index, vistas.length);
    this.angle = angle ?? this.place.menu ?? 0;
    this.reset();
  }
  reset() { this.yaw = this.pitch = 0; this.zoom = 1; }
  pan(dx: number, dy: number) {
    this.yaw = MathUtils.clamp(this.yaw + dx / this.zoom, -1.14, 1.14);
    this.pitch = MathUtils.clamp(this.pitch + dy / this.zoom, -.65, .65);
  }
  magnify(factor: number) {
    this.zoom = MathUtils.clamp(this.zoom * factor, 1, 4);
  }
}

const vertical = new Vector3(0,1,0), aim = new Vector3(), portrait = new Vector3();
export function frameVista(cam: PerspectiveCamera, view: Viewfinder, t: number) {
  const v = view.shot, [x,y,z] = v.eye;
  const drift = Math.sin(t*.076)*v.travel;
  cam.position.set(x+drift,y+.11*Math.sin(t*.098),z+drift*.27);
  aim.set(...v.target);
  // 窄屏沿用同一个机位，转向校名、楼号或入口。旋转设备时保持连续过渡。
  if (v.portrait) aim.lerp(portrait.set(...v.portrait),1-MathUtils.smoothstep(cam.aspect,.58,1.24));
  cam.lookAt(aim);
  if (view.yaw) cam.rotateOnWorldAxis(vertical,view.yaw);
  if (view.pitch) cam.rotateX(view.pitch);
  // 先为窄屏放宽纵向视角，再按焦距调整。保持游戏镜头的 zoom 始终为 1。
  const field = v.fov + Math.min(19, Math.max(0, (1.53-cam.aspect)*24));
  const fov = view.zoom === 1 ? field : 360/Math.PI * Math.atan(Math.tan(field*Math.PI/360)/view.zoom);
  if (cam.fov !== fov) {
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
}

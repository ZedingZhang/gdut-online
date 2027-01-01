// 开场镜头也在游戏世界里运作。实时的灯光、倒影、人流和天气均不写入存档。
import type { PerspectiveCamera } from 'three';
import type { Weather } from '../world/sky';

interface Vista {
  name: string;
  hour: number;
  weather: Weather;
  eye: [number,number,number];
  target: [number,number,number];
  fov: number;
  travel: number;
  welcome?: boolean;
}

export const vistas: readonly Vista[] = [
  { name:'团结湖畔', hour:18.4, weather:'sunny', eye:[179,3.4,157], target:[66,14,6], fov:52, travel:3.1 },
  { name:'正门广场', welcome:true, hour:9.3, weather:'sunny', eye:[346,1.75,469], target:[336,3.5,450], fov:54, travel:1.53 },
  { name:'挑战路', hour:16.65, weather:'rain', eye:[15,1.63,-322], target:[23,4,-287], fov:49, travel:1.14 },
  { name:'图书馆', hour:8.85, weather:'sunny', eye:[229,7,144], target:[73,8,5], fov:49, travel:3.45 },
];

export function frameVista(cam: PerspectiveCamera, v: Vista, t: number) {
  const [x,y,z] = v.eye;
  const drift = Math.sin(t*.076)*v.travel;
  cam.position.set(x+drift,y+.11*Math.sin(t*.098),z+drift*.27);
  cam.lookAt(...v.target);
  // 窄屏时放宽纵向视角，也给右侧地标留出空间。
  const fov = v.fov + Math.min(19,Math.max(0,(1.53-cam.aspect)*24));
  if (cam.fov !== fov) {
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
}

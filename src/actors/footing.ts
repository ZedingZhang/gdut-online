import type { Flight, Space } from '../world/campus';
import { clamp } from '../util/math';

/** 把地形变换到角色局部坐标。动画只保存梯段的引用，玩家和近景行人可逐帧复用采样器。 */
export class Footing {
  flight?: Flight;
  nx = 0; nz = 0; along = 0; bottom = 0;
  depth = 0; rise = 0; steps = 0;
  private space!: Space;
  private x = 0; private y = 0; private z = 0;
  private scale = 1; private strideX = 0; private strideZ = 1;

  sample(space: Space, p: { x: number; y: number; z: number }, yaw: number, scale: number) {
    this.space = space;
    this.x = p.x; this.y = p.y; this.z = p.z; this.scale = scale;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.strideX = s * scale; this.strideZ = c * scale;
    const f = this.flight = space.flightAt?.(p.x, p.z, p.y);
    if (f) {
      // 统一从最下一级起算，原始折线可能正着或倒着绘制。
      const up = Math.sign(f.rise), x = up * f.dx / f.length, z = up * f.dz / f.length;
      this.nx = c * x - s * z; this.nz = s * x + c * z;
      this.along = ((p.x - f.ax) * x + (p.z - f.az) * z + (up < 0 ? f.length : 0)) / scale;
      this.bottom = (f.start + Math.min(0, f.rise) - p.y) / scale;
      this.steps = f.steps;
      this.depth = f.length / (f.steps * scale);
      this.rise = Math.abs(f.rise) / (f.steps * scale);
    }
    return this;
  }

  height(x: number, z: number) {
    const px = this.x + this.strideZ * x + this.strideX * z;
    const pz = this.z - this.strideX * x + this.strideZ * z;
    const dy = (this.space.heightAt(px, pz, this.y, true) - this.y) / this.scale;
    // 站在平台边缘时不让悬空脚去够下一层。
    return Math.abs(dy) > .55 ? 0 : clamp(dy, -.29, .39);
  }
}

// 键鼠输入。优先用指针锁定转镜头；浏览器不允许锁定时退回按住拖动。
export class Input {
  keys = new Set<string>(); private pressed = new Set<string>(); dx = 0; dy = 0; wheel = 0; locked = false; enabled = true; sensitivity = 1; private drag = false; onLockLost: () => void = () => {};
  pointer: { x: number; y: number } | null = null;
  private wantsLock = false;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => { if (e.target instanceof HTMLInputElement) return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (!e.repeat) this.pressed.add(e.code); this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.drag = false; this.keys.clear(); this.endFrame(); });
    el.addEventListener('mousedown', (e) => { if (!this.enabled) return; this.drag = true; if (e.button === 0) { this.pressed.add('Mouse0'); this.keys.add('Mouse0'); } this.lock(); });
    addEventListener('mouseup', () => { this.drag = false; this.keys.delete('Mouse0'); });
    addEventListener('pointermove', e => {
      if (e.isPrimary && !document.pointerLockElement) this.pointer = { x: e.clientX, y: e.clientY };
    });
    addEventListener('mousemove', (e) => { if (!this.enabled || !(this.locked || this.drag)) return; if (Math.abs(e.movementX) > 400) return; this.dx += e.movementX; this.dy += e.movementY; });
    el.addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true }); el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      // 切到地图时，上一帧发出的锁定请求也可能刚刚完成。
      if (this.locked && !this.wantsLock) this.unlock();
      if (was && !this.locked && this.wantsLock && this.enabled) this.onLockLost();
    });
  }
  lock() { this.wantsLock = true; if (!this.locked) { try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* 不支持就用拖动 */ } } }
  unlock() {
    this.wantsLock = false;
    this.drag = false;
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }
  /** 本帧是否刚按下（读取后清除） */
  hit(code: string) { return this.pressed.delete(code); }
  axis(): [number, number] { if (!this.enabled) return [0, 0]; const k = this.keys; return [(k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)]; }
  endFrame() { this.pressed.clear(); this.dx = this.dy = this.wheel = 0; }
}

import * as THREE from 'three';
import type { Mesher } from './geo';

type IndexArray = Uint16Array | Uint32Array;
interface Tile { center: THREE.Vector3; extent: THREE.Vector3; radius: number; ids: IndexArray }
interface View {
  camera: THREE.Camera; origin: THREE.Vector3; frustum: THREE.Frustum;
  visible: Uint8Array; offset: number; count: number;
}

// 三角形按重心分区，包围盒包含实际三个顶点，长跨桥梁和道路不在分界处切开。
function partition(position: THREE.BufferAttribute, index: IndexArray): Tile[] {
  const cells = new Map<string, { bounds: THREE.Box3; ids: number[] }>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const cell = 96;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(position, index[i]); b.fromBufferAttribute(position, index[i + 1]); c.fromBufferAttribute(position, index[i + 2]);
    const x = Math.floor((a.x + b.x + c.x) / (3 * cell)), z = Math.floor((a.z + b.z + c.z) / (3 * cell));
    const key = `${x},${z}`;
    let tile = cells.get(key);
    if (!tile) cells.set(key, tile = { bounds: new THREE.Box3(), ids: [] });
    tile.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    tile.ids.push(index[i], index[i + 1], index[i + 2]);
  }
  const ArrayType = index instanceof Uint16Array ? Uint16Array : Uint32Array;
  return Array.from(cells.values(), ({ bounds, ids }) => {
    const center = bounds.getCenter(new THREE.Vector3()), extent = bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
    return { center, extent, radius: extent.length(), ids: new ArrayType(ids) };
  });
}

// 平面到任意顶点的有符号距离变化，上界为原点处的变化 + 法向差的长度 × 顶点离原点的距离。
// 将这个上界留在视锥外，就可以在小幅转头、行走和变焦时复用上一批索引，屏幕边缘不会漏面。
const travel = 3;
function withinMargin(view: View, frustum: THREE.Frustum, turn: number) {
  for (let i = 0; i < 6; i++) {
    const old = view.frustum.planes[i], p = frustum.planes[i];
    if (old.normal.distanceToSquared(p.normal) > turn * turn ||
        Math.abs(p.distanceToPoint(view.origin) - old.distanceToPoint(view.origin)) > travel) return false;
  }
  return true;
}

function intersects(view: View, tile: Tile, turn: number) {
  const { center, extent, radius } = tile;
  const margin = travel + turn * (center.distanceTo(view.origin) + radius);
  for (const p of view.frustum.planes) {
    const n = p.normal;
    const r = Math.abs(n.x) * extent.x + Math.abs(n.y) * extent.y + Math.abs(n.z) * extent.z;
    if (p.distanceToPoint(center) < -r - margin) return false;
  }
  return true;
}

/**
 * 同一材质一次绘制，各相机独立缓存可见索引。主视图、倒影和两级日影不会互相覆盖。
 * 只在可见区变化时上传相应的一段，顶点、法线和自定义立面属性始终静态共享。
 */
export function spatialMesh(source: Mesher, material: THREE.Material, slots = 4) {
  const geometry = source.build(), mesh = new THREE.Mesh(geometry, material);
  if (source.idx.length < 3600) return mesh;
  const index = geometry.index!.array as IndexArray, capacity = index.length;
  const tiles = partition(geometry.attributes.position as THREE.BufferAttribute, index);
  if (tiles.length < 2) return mesh;
  const ids = slots === 1 ? index : index instanceof Uint16Array ? new Uint16Array(slots * capacity) : new Uint32Array(slots * capacity);
  const buffer = new THREE.BufferAttribute(ids, 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(buffer);
  const views: View[] = [], matrix = new THREE.Matrix4(), frustum = new THREE.Frustum();
  function select(camera: THREE.Camera) {
    let view: View | undefined;
    for (const v of views) if (v.camera === camera) { view = v; break; }
    if (!view) {
      if (views.length >= slots) views.pop();
      view = { camera, frustum: new THREE.Frustum(), origin: new THREE.Vector3(), visible: new Uint8Array(tiles.length), offset: views.length * capacity, count: -1 };
      views.push(view);
    }
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(matrix, camera.coordinateSystem, camera.reversedDepth);
    const turn = (camera as THREE.OrthographicCamera).isOrthographicCamera ? .009 : .125;
    if (view.count < 0 || !withinMargin(view, frustum, turn)) {
      view.origin.setFromMatrixPosition(camera.matrixWorld);
      view.frustum.copy(frustum);
      let changed = view.count < 0;
      for (let i = 0; i < tiles.length; i++) {
        const visible = +intersects(view, tiles[i], turn);
        if (visible !== view.visible[i]) { view.visible[i] = visible; changed = true; }
      }
      if (changed) {
        let end = view.offset;
        for (let i = 0; i < tiles.length; i++) if (view.visible[i]) {
          ids.set(tiles[i].ids, end); end += tiles[i].ids.length;
        }
        view.count = end - view.offset;
        if (view.count) {
          buffer.clearUpdateRanges(); buffer.addUpdateRange(view.offset, view.count);
          buffer.needsUpdate = true;
        }
      }
    }
    geometry.setDrawRange(view.offset, view.count);
  }
  mesh.onBeforeRender = (_r, _s, camera) => select(camera);
  mesh.onBeforeShadow = (_r, _s, _c, shadowCamera) => select(shadowCamera);
  return mesh;
}

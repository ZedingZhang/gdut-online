# 在 Blender 中编辑校园建筑和道具

[校园模型库](campus.blend) 包含 70 个以米为单位的独立构件，其中 40 个用于正门、图书馆、教学楼和宿舍的建筑细节。网页只下载一份 [压缩模型](../src/assets/campus.glb)。Three.js 沿地图中的墙线和柱列重复放置构件，游戏里的楼房轮廓、开间数量、入口和高程随地块变化。

## 查看装配

打开文件后，右上角的场景选择器默认显示 `00 校园模型库`。选择下列任一场景，按小键盘 **0** 进入相机视角，按 **F12** 渲染。每个场景都有相机、灯光和地面。实体视图便于看网格，渲染时可看不同实例的配色。

| 工大广场 · 10 | 图书馆 · 11 |
| --- | --- |
| ![校名石、花坡、旗阵和格栅屋盖](renders/entrance.jpg) | ![图书馆外屏、错层露台、天井和屋顶设备间](renders/library.jpg) |
| **教学楼 · 12** | **生活区 · 13** |
| ![教六北侧转角的两面楼号和牌匾](renders/academic.jpg) | ![一段典型宿舍楼的生活阳台和楼梯棚](renders/residence.jpg) |

以上是 Blender 的装配预览。教学楼取教六的转角，宿舍取十三个开间的一翼，图书馆按等宽开间展示。游戏中可通过[校园取景](../docs/campus-references.md)查看与校道、天气、植被、人流、玻璃反射和灯光合成后的效果。预览场景之间的距离只为方便编辑。

## 从修改到试玩

1. 在项目根目录运行 `npm ci`。导出需要 Blender 4.5 LTS，已在 4.5.18 验证。若命令行找不到 `blender`，设置环境变量 `BLENDER_BIN` 指向可执行文件。
2. 打开 `art/campus.blend`，在编辑模式修改网格。保留对象名、局部原点、顶点色和 UV。名称带有 `(preview)` 的副本和原件共用网格。移动副本只会改变装配预览，修改网格会同步到所有实例。
3. 保存工程，在项目根目录运行下面的命令。第一个命令用后台 Blender 导出，再用 gltfpack 压缩。第二个命令实际解码成品，检查尺寸、运动部件、碰撞和导航。

```sh
npm run models
node --test tools/models.test.mjs
npm run dev
```

例如在 Windows PowerShell 中可用 `$env:BLENDER_BIN = 'C:\Program Files\Blender Foundation\Blender 4.5\blender.exe'` 指定安装位置。

提交模型改动时同时提交 `art/campus.blend` 和 `src/assets/campus.glb`。网站构建直接读取后者。首次加载时，Three.js 使用内置的 Meshopt 解码器还原网格并共享实例。模型包不可用时，游戏保留程序生成的基础场景、交通与报到任务。

## 建模约定

| 部件 | 在游戏中的用法 |
| --- | --- |
| 正门 | [portico.py](../tools/blender/portico.py) 生成大屋盖、分段圆柱和灯具。`Granite` 保留题字 UV。预览中的投影文字和网页上的阴刻材质共用[手绘笔画](../src/engine/stoneBrush.json)。 |
| 图书馆 | [library.py](../tools/blender/library.py) 生成幕墙分格、柱脚、凹露台、阅读桌椅、天井与设备间。游戏由 [libraryPlan.ts](../src/world/libraryPlan.ts) 对齐三组入口台阶和北翼下挂层。 |
| 教学楼 | [academic.py](../tools/blender/academic.py) 生成外廊、楼梯、雨水管、窗框与开启扇。[letters.py](../tools/blender/letters.py) 和 [signs.py](../tools/blender/signs.py) 生成馆名、楼号和教六的两块牌匾。教一至教五的数字放在集合 09。 |
| 宿舍 | [residence.py](../tools/blender/residence.py) 以 3.6 米为名义开间。相邻生活阳台共用湿墙，镜像时同步翻转面序。楼顶楼梯口由 [dorms.ts](../src/world/dorms.ts) 在各栋屋面上开孔。 |
| 单车 | 车架和前叉分离。轮轴、曲柄和脚踏采用各自局部原点，轮半径 0.33 米。装配参数在 [bike.ts](../src/actors/bike.ts)。 |
| 交通 | 车身、车轮、前灯和尾灯分离，轮距 1.59 米，轴距 2.7 米。车灯亮度随天气和制动状态变化。 |
| 迎新与行李 | `Case` 原点位于地面。拉杆 `TowBar` 导出时恢复单位长度，运行时按手掌高度缩放。调整桌椅后请同步 [服务站碰撞和绕行点](../src/world/welcome.ts)。 |
| 湖岸 | 野鸭、鸭头、白鹭和单侧翅膀各自保留转轴。游动方向和水面尾波使用同一轨迹。 |

除校名石外，顶点色层 `Albedo` 控制基础颜色，纯白区域可在游戏中换色。UV 层 `Surface` 存放表面参数。Blender 的 U 为粗糙度，V 为 1 减金属度，glTF 导出时纵轴翻转。建筑材质用 V 等于 0 标记灯管，夜间由 [architecture.ts](../src/world/architecture.ts) 控制发光。

导出器定位带 `model_collection` 属性的总览场景，跳过 `preview_only` 副本、展示地面、参考楼板以及关闭渲染的对象。它会去掉展示位置和 `assembly_yaw` 中记录的装配转角，保留手动调整的其余旋转与缩放。每个名称只对应一个导出网格，新增部件时同步 [加载清单](../src/engine/models.ts)。

## 从参数化脚本重建

[建模脚本](../tools/blender) 中的坐标与 Three.js 一致，`mesh.py` 将 Y 向上的游戏坐标转成 Z 向上的 Blender 坐标。可以修改脚本后运行 `npm run models -- --generate`。

**此命令会重新生成并覆盖 `art/campus.blend` 和压缩模型。** 保留手工修改时请先另存工程，或仅运行 `npm run models` 导出当前模型库。

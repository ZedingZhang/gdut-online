# 在 Blender 中编辑校园道具

[打开模型库](campus.blend) 可以查看 30 个独立部件。它们按用途分组，按米建模。校园地形、建筑轮廓、道路、高程和室内通行仍由地图数据和 Three.js 生成。网页只下载 [压缩模型](../src/assets/campus.glb)。

## 从修改到试玩

1. 在项目根目录运行 `npm ci`。导出需要 Blender 4.5 LTS，已在 4.5.18 验证。若命令行找不到 `blender`，设置环境变量 `BLENDER_BIN` 指向可执行文件。
2. 打开 `art/campus.blend`，在编辑模式修改网格。保留对象名、局部原点、顶点色和 UV。名称带有 `(preview)` 的副本用于查看装配效果，编辑时和原件共用网格。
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
| 校名石和周边景观 | `Granite` 保留题字 UV。石块、花坛枝叶和棕榈按位置实例化。 |
| 单车 | 车架和前叉分离。轮轴、曲柄和脚踏采用各自局部原点，轮半径 0.33 米。装配参数在 [bike.ts](../src/actors/bike.ts)。 |
| 交通 | 车身、车轮、前灯和尾灯分离，轮距 1.59 米，轴距 2.7 米。车灯亮度随天气和制动状态变化。 |
| 迎新与行李 | `Case` 原点位于地面。拉杆 `TowBar` 导出时恢复单位长度，运行时按手掌高度缩放。调整桌椅后请同步 [服务站碰撞和绕行点](../src/world/welcome.ts)。 |
| 湖岸 | 野鸭、鸭头、白鹭和单侧翅膀各自保留转轴。游动方向和水面尾波使用同一轨迹。 |

除校名石外，顶点色层 `Albedo` 控制基础颜色，纯白区域可在游戏中换色。UV 层 `Surface` 存放表面参数。Blender 的 U 为粗糙度，V 为 1 减金属度，glTF 导出时纵轴翻转。导出器移除展览摆放的位置，跳过关闭渲染的预览副本。每个名称应只对应一个网格，新增部件时同步 [加载清单](../src/engine/models.ts)。

## 从参数化脚本重建

[建模脚本](../tools/blender) 中的坐标与 Three.js 一致，`mesh.py` 将 Y 向上的游戏坐标转成 Z 向上的 Blender 坐标。可以修改脚本后运行 `npm run models -- --generate`。

**此命令会重新生成并覆盖 `art/campus.blend` 和压缩模型。** 保留手工修改时请先另存工程，或仅运行 `npm run models` 导出当前模型库。

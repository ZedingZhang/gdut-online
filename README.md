# 广工一日 · 广东工业大学大学城校区第三人称模拟

在浏览器里体验广工新生的日常，报到、上课、去饭堂、泡图书馆、跑八百米、拍校园十景。校园以 OpenStreetMap 为底图，结合广东工业大学发布的[实景照片和视频](docs/campus-references.md)校正地标。[Blender 模型库](art/README.md)包含正门、图书馆、教学楼、宿舍和校园道具的 70 个构件。Three.js 按地图轮廓组装建筑，实时渲染光影、天气和人物动画。

**[在线试玩](https://zedingzhang.github.io/gdut-online/)**　请用支持 WebGL 2 的电脑浏览器打开，配合键盘和鼠标游玩。进度存在浏览器本地。

> 个人制作的非官方作品，与广东工业大学无隶属关系。

![黄昏时的图书馆与湖面](docs/images/lake.jpg)

## 看校园

在标题画面点 **看校园** 或按 **V**，可以在六处地点、十六个实时机位之间切换。下面的图片可直接进入对应机位。也可以看[团结湖日落](https://zedingzhang.github.io/gdut-online/#lake)和[下雨的挑战路](https://zedingzhang.github.io/gdut-online/#road)。

| 正门广场 | 图书馆 |
| --- | --- |
| [![正门的格栅屋盖、旗阵和校名石](docs/images/gate.jpg)](https://zedingzhang.github.io/gdut-online/#gate/day) | [![从东广场上空看图书馆的九个开间](docs/images/reading.jpg)](https://zedingzhang.github.io/gdut-online/#library/day) |
| [夜间题字](https://zedingzhang.github.io/gdut-online/#gate) · [迎新](https://zedingzhang.github.io/gdut-online/#gate/welcome) | [黄昏](https://zedingzhang.github.io/gdut-online/#library) · [台阶上看馆名](https://zedingzhang.github.io/gdut-online/#library/front) |
| **教学六号楼** | **东区五栋** |
| [![教六与挑战路的骑行道](docs/images/teaching.jpg)](https://zedingzhang.github.io/gdut-online/#teaching) | [![东五的楼端与晾衣阳台](docs/images/residence.jpg)](https://zedingzhang.github.io/gdut-online/#dorm) |
| [双面楼号](https://zedingzhang.github.io/gdut-online/#teaching/detail) · [北侧连廊](https://zedingzhang.github.io/gdut-online/#teaching/bridge) | [生活阳台](https://zedingzhang.github.io/gdut-online/#dorm/balcony) · [夜间外廊](https://zedingzhang.github.io/gdut-online/#dorm/night) |

用 **← / →** 换地点，按 **1 / 2 / 3** 选机位。拖动画面环顾，用滚轮或双指缩放，双击或按 **0** 复位。按 **Esc** 回到主菜单。取景不会改变存档里的时间、位置和天气。分享地址栏链接时，对方会看到所选的地点和机位。

## 第一次到校

点击 **开始报到**，选好专业和宿舍后入学。按住 **W** 走向校名石旁挥手的林晚，靠近后按 **E** 交谈。想找共享单车或重新确认下一步，可以去右侧红棚前按 **E** 咨询。服务站在报到日 07:00 至 21:00 开放，收摊后原地恢复通行。

![拖着行李从正门开始报到](docs/images/start.jpg)

## 截图

| | |
| --- | --- |
| ![两座迎新棚和正在咨询的新生](docs/images/welcome.jpg)<br>正门迎新服务站 | ![水面上的鸭群和掠过湖面的白鹭](docs/images/pond.jpg)<br>湖畔的鸭群和白鹭 |
| ![上课前的教学区路口](docs/images/crowd.jpg)<br>早八前的教学区路口 | ![雨中的挑战路和棕榈树](docs/images/rain.jpg)<br>阵雨中的挑战路 |
| ![骑着蓝色共享单车经过工大广场](docs/images/bike.jpg)<br>广场上的共享单车 | ![雨中的工大广场、旗阵和校名石](docs/images/gate-rain.jpg)<br>雨中的工大广场 |
| ![行政楼外廊与湖面倒影](docs/images/administration.jpg)<br>湖边看行政楼 | ![图书馆阅览室的夜间灯带](docs/images/library.jpg)<br>入夜的图书馆 |
| ![教六转角金属楼号与牌匾](docs/images/six.jpg)<br>教六转角 | ![宿舍阳台的晾衣杆、百叶和空调机位](docs/images/balcony.jpg)<br>东区生活阳台 |
| ![教学一号楼的木桌和窗影](docs/images/classroom.jpg)<br>下午的普通教室 | ![中心田径场与七峰看台](docs/images/stadium.jpg)<br>中心田径场 |
| ![趁老师写板书溜向后门](docs/images/sneak.jpg)<br>趁老师写板书，溜向后门 | ![骑车赶回教室答到](docs/images/rollcall.jpg)<br>老师又点名了，3 分钟内赶回教室 |
| ![夜里的正门校名石](docs/images/night.jpg)<br>夜里的正门 | ![校园地图与导航路线](docs/images/map.jpg)<br>校园地图与导航 |

均为游戏内截图（精细画质）。部分场景使用固定机位，任务与地图截图保留了早期版本的界面。

## 运行

开发环境使用 Node.js 24 和开启硬件加速的桌面浏览器。仓库包含已压缩的 GLB，运行游戏和构建网站均无需安装 Blender。

```bash
npm ci
npm run dev      # 开发，http://localhost:5178
npm test         # 检查模型解码、运动、碰撞、导航和校园生活
npm run check-map # 检查路网与楼宇可达性
npm run build    # 类型检查并输出到 dist/
npm run preview  # 本地预览构建结果
```

`dist/` 是纯静态文件，放到任意静态服务器即可，支持子目录部署。直接双击 `index.html` 打不开，浏览器会拦截本地文件的读取。

模型修改流程见 [Blender 工程说明](art/README.md)。推送到 `main` 后，仓库的 [Pages 工作流](.github/workflows/pages.yml) 会构建并发布站点。

## 操作

| 按键 | 作用 |
| --- | --- |
| W A S D / 方向键 | 移动 |
| 鼠标 / 滚轮 | 转视角（点画面锁定鼠标）/ 拉近拉远 |
| Shift / C / 空格 | 跑步或骑车加速 / 慢走 / 步行跳跃或骑车刹车 |
| E | 交互、上下车 |
| M / Tab / F | 地图 / 手机 / 相机 |
| B / Esc | 车铃 / 暂停 |

按 **M** 打开校园地图。红色小屋标出你登记的宿舍，蓝色箭头是你的位置。点击图标、地名、楼体或地图空地即可查看导航路线和距离。滚轮以鼠标位置为中心缩放，按住左键拖动平移。按 **M** 或 **Esc** 返回游戏，小地图和地面箭头会继续引路。清除目的地后会恢复原有任务或课程指引。

从教学区沿挑战路向北去东区，走桥下通道穿过大学城中环西路。出桥左转上坡去第二饭堂，右转上坡去东区五栋，步行也可以走正前方的楼梯。地图上两条路重叠的地方，默认选中桥下通道，站在桥上时选中上层公路。

住在**东区五栋**时，报到后在楼门口按 **E** 刷卡。穿过一楼门厅，右转沿天井外廊走到楼梯间。先走靠天井的一跑，半层平台折返，走完两跑升一层。到四楼后沿外廊经过 413、414、415，找到红色门牌 **416**，按 **E** 开门后再走进去。放行李和交快递都会在走进寝室后触发。

东五有 13 名住户。平时有人在天井边看手机，有人下楼去门厅看公告。你可以从外廊看见邻室里的摆设，能进入的寝室是 **416**。

想跟着邻居逛校园，可以在开学第一周的周一早上 **8 点 25 分** 到东五门外等 **718** 的住户。通常他会在 8 点半左右出门，到一旁的停车区取一辆黄车去**第一饭堂**。吃完早饭，他会取回原车，从桥下骑到**教学四号楼**。中午下课后，他会骑回东五，把车停回原位，再上七楼回寝。

住户每天按行程选择骑车或步行，也有人去第二饭堂和教学六号楼。骑车的同学到站后会先停车，再步行进楼。用餐和上课期间，车留在原来的车位。出发时没车、沿途没有合适的车位或骑行路线不通时，他们会走路。周末去教室的同学会自习。

楼内小地图会跟随当前楼层。离开 416 后沿红线下楼，回到一楼玻璃门前按 **E** 出楼。西六栋保留原有进出方式。

进 416 后面朝阳台，左手靠窗的 **02 床** 是你的。靠近床梯按 **E** 睡觉，到书桌前按 **E** 学习或娱乐。穿过窗边的门可以到生活阳台。

## 玩法

- 游戏时间是现实的 12 倍。饱食、精力、心情会影响跑动和学习效率，精力耗尽会在校医院醒来。
- 计算机、机械、电气三个专业各有一周课表。课前 25 分钟可进教室，超过 5 分钟算迟到，超过 30 分钟记缺勤；每周日早上结算绩点。
- 上课是实时的：老师讲课、写板书、下来巡视，中间有 3 道随堂测，并随机点名 0 到 2 次（按 E 答到，按 T 快进到下一件事）。
- 可以趁老师背过身时从后门溜走。被发现会当场挨批、扣平时分，再犯要坐第一排。溜出去后如果又点名，同学会发微信，要在 3 分钟（现实时间）内赶回教室答到，否则记缺席。
- 可进入的场所：教学楼和工学馆的教室、阶梯教室、图书馆、四个饭堂、自己的宿舍；服务中心、体育馆、校医院等以菜单形式提供。
- 7 条任务、5 只校园猫、10 个打卡点、18 个成就；小游戏有 800 米、投篮和军训队列。
- 在停车点按 E 租车，按 W 踩踏，A / D 转向。松开方向键会滑行，按住空格刹车，减速后按 E 还车。车头朝前时，按住 S 可以减速倒车。
- 上坡和草地会拖慢车速，湿路刹车距离更长。雨天的路面积水会泛起涟漪，均衡和精细画质下还会映出周围的建筑和树木。
- 迎新时行李箱跟随左手和地面高度，放好行李后收起。雨天行人撑伞，屋檐、桥面和迎新棚下能够避雨。湖边有随风摆动的水草，鸭群游过时会留下尾波。
- 人流跟着课表走：上下课前后路上挤满行人和自行车，平时三三两两；汽车很少见。
- 进度存在浏览器的 localStorage 里：睡觉、上完课、完成任务和每隔一分钟自动保存。清除网站数据会丢档。

## 场景还原范围

- **校园底图**采用 OpenStreetMap 中的楼宇名称、建筑轮廓、道路、水系、连廊、运动场和驿站等位置。
- **实景参考**用于正门校名石与格栅顶、图书馆、行政楼、教六路口、东西区宿舍、中心田径场和普通教室。[查看实拍来源与对照机位](docs/campus-references.md)。
- **近似建模**涵盖高度、柱距、楼号位置、植被分布、室内布局和黄岗地形。游戏内跑道按两圈 800 米校准。
- **游戏设定**包括人物、课程、教室号、菜单价格、社团活动和猫。课表时间可能与学校现行安排有差异。

课程、题库、菜单、打卡点集中在 `src/game/data.ts`，改这一个文件就能调整。

## 目录

```
art/campus.blend      可编辑的 Blender 模型库
tools/blender/        参数化建模、组装与导出脚本
src/assets/           游戏使用的压缩模型和加载画面
data/osm-raw.json     OSM 原始数据
tools/                地图编译与路网检查（npm run map / check-map）
public/campus.json    编译好的校园
src/world             地形、建筑、连廊、水面、树、天空、车流
src/engine            Three.js 渲染、模型加载、输入、程序化贴图
src/actors            人物、玩家与镜头、单车、路人、猫
src/interior          室内场景
src/game              主循环、场所、任务、小游戏、数据、存档
src/ui  src/audio     界面与地图、合成音效
```

## 许可

代码以 [PolyForm Noncommercial 1.0.0](LICENSE) 许可发布，不包括下述地图数据：可以出于非商业目的使用、修改和分发，**不允许商用**；分发时请附上许可证和其中的版权声明。

地图数据 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 贡献者，按 ODbL 1.0 提供；`data/osm-raw.json` 和由它生成的 `public/campus.json` 同样适用该许可，再分发时请保留署名。渲染使用 three.js（MIT）。

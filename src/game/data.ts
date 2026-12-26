// 玩法数据：专业与课表、随堂题库、食堂菜单、商店、打卡点、闲聊。
// 建筑、道路、湖泊的名字来自 OpenStreetMap；课表、菜价和人物是为游戏虚构的。

import { nameStone } from '../world/landmarks';

export type CourseId = 'math' | 'linear' | 'english' | 'physics' | 'ethics' | 'pe' | 'c' | 'ds' | 'draw' | 'material' | 'circuit' | 'digital';
export type MajorId = 'cs' | 'me' | 'ee';
export interface Course { name: string; teacher: string; line: string }
export const COURSES: Record<CourseId, Course> = {
  math: { name: '高等数学', teacher: '陈老师', line: '极限是整门课的地基，先把这几道小题做了。' },
  linear: { name: '线性代数', teacher: '黄老师', line: '矩阵不是一堆数字，是一种变换。看题。' },
  english: { name: '大学英语', teacher: 'Ms. Li', line: 'Good to see you all. Let’s warm up with a quick quiz.' },
  physics: { name: '大学物理', teacher: '梁老师', line: '物理先想图像，再写公式。' },
  ethics: { name: '思想道德与法治', teacher: '周老师', line: '后排的同学往前坐一坐，我们开始随堂测。' },
  pe: { name: '体育', teacher: '何教练', line: '先热身！然后绕田径场两圈，八百米计时。' },
  c: { name: 'C 语言程序设计', teacher: '林老师', line: '不要背代码，要在脑子里把它跑一遍。' },
  ds: { name: '数据结构', teacher: '吴老师', line: '选对结构，算法就成功了一半。' },
  draw: { name: '工程制图', teacher: '谢老师', line: '图纸是工程师的语言，线型不能画错。' },
  material: { name: '工程材料', teacher: '罗老师', line: '同一块钢，热处理不同，脾气就不同。' },
  circuit: { name: '电路原理', teacher: '邓老师', line: '先定参考方向，再列方程，顺序别反。' },
  digital: { name: '数字电子技术', teacher: '曾老师', line: '这门课里只有 0 和 1，但坑不少。' },
};
export const MAJORS: Record<MajorId, { name: string; college: string; a: CourseId; b: CourseId }> = {
  cs: { name: '计算机科学与技术', college: '计算机学院', a: 'c', b: 'ds' },
  me: { name: '机械设计制造及其自动化', college: '机电工程学院', a: 'draw', b: 'material' },
  ee: { name: '电气工程及其自动化', college: '自动化学院', a: 'circuit', b: 'digital' },
};
/** 一天五个大节 */
export const SLOTS: { start: number; end: number; label: string }[] = [
  { start: 8.5, end: 10 + 5 / 60, label: '第 1-2 节' }, { start: 10 + 25 / 60, end: 12, label: '第 3-4 节' },
  { start: 13 + 50 / 60, end: 15 + 25 / 60, label: '第 5-6 节' }, { start: 15.75, end: 17 + 20 / 60, label: '第 7-8 节' }, { start: 18.5, end: 20 + 5 / 60, label: '第 9-10 节' },
];
export interface ClassDef { slot: number; course: CourseId | 'A' | 'B'; place: string; room: string }
/** 下标为星期几（0 = 周日） */
export const TIMETABLE: ClassDef[][] = [
  [],
  [{ slot: 0, course: 'math', place: '教学一号楼', room: '312' }, { slot: 2, course: 'A', place: '工学一号馆', room: '208' }],
  [{ slot: 1, course: 'english', place: '教学四号楼', room: '205' }, { slot: 3, course: 'pe', place: '中心体育场', room: '跑道起点' }],
  [{ slot: 0, course: 'math', place: '教学一号楼', room: '312' }, { slot: 2, course: 'ethics', place: '一号大教室', room: '阶梯教室' }],
  [{ slot: 1, course: 'linear', place: '教学二号楼', room: '406' }, { slot: 2, course: 'B', place: '实验二号楼', room: '305' }],
  [{ slot: 0, course: 'physics', place: '教学三号楼', room: '301' }, { slot: 2, course: 'english', place: '教学四号楼', room: '205' }],
  [],
];
export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 题目：正确选项写在第一个，出题时再打乱 */
export type Question = [q: string, right: string, ...wrong: string[]];
export const QUESTIONS: Record<Exclude<CourseId, 'pe'>, Question[]> = {
  math: [
    ['lim(x→0) sin x / x 等于？', '1', '0', '∞', '不存在'], ['函数 y = ln x 的导数是？', '1/x', 'x', 'eˣ', '1/x²'], ['∫ 2x dx 等于？', 'x² + C', '2x² + C', 'x + C', '2 + C'],
    ['f(x) = x³ 在 x = 0 处？', '导数为 0 但不是极值点', '取极大值', '取极小值', '不可导'], ['lim(x→∞) (1 + 1/x)ˣ 等于？', 'e', '1', '∞', '0'], ['y = x² 从 0 到 3 的定积分是？', '9', '27', '3', '6'],
    ['下列哪个函数在 x = 0 处连续但不可导？', '|x|', 'x²', 'sin x', '1/x'], ['(uv)′ 等于？', 'u′v + uv′', 'u′v′', 'u′v − uv′', 'uv′'], ['y = cos x 的二阶导数是？', '−cos x', 'cos x', '−sin x', 'sin x'], ['拉格朗日中值定理要求函数在开区间内？', '可导', '单调', '恒为正', '是多项式'],
  ],
  linear: [
    ['n 阶单位矩阵的行列式是？', '1', 'n', '0', 'n!'], ['方阵 A 可逆的充要条件是？', '|A| ≠ 0', '|A| = 0', 'A 对称', 'A 的元素全为正'], ['(AB)ᵀ 等于？', 'BᵀAᵀ', 'AᵀBᵀ', 'AB', 'BA'],
    ['交换行列式的两行，它的值？', '变号', '不变', '变为 0', '变为倒数'], ['齐次方程组 Ax = 0 一定有？', '零解', '唯一非零解', '无解', '两个解'], ['2×3 矩阵乘 3×4 矩阵得到？', '2×4 矩阵', '3×3 矩阵', '4×2 矩阵', '不能相乘'],
    ['向量 (1,0) 与 (0,1) 的内积是？', '0', '1', '2', '−1'], ['对角矩阵 diag(2,3) 的特征值是？', '2 和 3', '5 和 6', '0 和 1', '2 和 −3'],
  ],
  english: [
    ['She has lived in Guangzhou ___ 2004.', 'since', 'for', 'from', 'in'], ['选出 “abandon” 的意思：', '放弃', '丰富', '能力', '吸收'], ['If it ___ tomorrow, we will stay in the dorm.', 'rains', 'will rain', 'rained', 'raining'],
    ['The library, ___ stands beside the lake, is my favourite place.', 'which', 'that', 'who', 'where'], ['选出 “efficient” 的意思：', '高效的', '足够的', '昂贵的', '优雅的'], ['Neither the teacher nor the students ___ late.', 'were', 'was', 'is', 'be'],
    ['I am looking forward to ___ you.', 'seeing', 'see', 'saw', 'have seen'], ['选出 “semester” 的意思：', '学期', '研讨会', '半径', '学分'], ['By the time we arrived, the class ___.', 'had begun', 'has begun', 'begins', 'will begin'], ['He asked me where ___.', 'I lived', 'did I live', 'do I live', 'I live there'],
  ],
  physics: [
    ['牛顿第二定律的表达式是？', 'F = ma', 'E = mc²', 'p = mv', 'W = Fs'], ['自由落体 2 秒末的速度约为（g = 10 m/s²）？', '20 m/s', '10 m/s', '40 m/s', '5 m/s'], ['功的国际单位是？', '焦耳', '瓦特', '牛顿', '帕斯卡'],
    ['做匀速圆周运动的物体，加速度方向？', '指向圆心', '沿切线', '背离圆心', '为零'], ['动量守恒的条件是系统？', '所受合外力为零', '机械能守恒', '没有内力', '静止不动'], ['理想气体等温膨胀时，内能？', '不变', '增大', '减小', '先增后减'],
    ['弹簧弹性势能的表达式是？', '½kx²', 'kx', 'mgh', '½mv²'], ['光在真空中的速度约为？', '3×10⁸ m/s', '3×10⁵ m/s', '340 m/s', '3×10¹⁰ m/s'],
  ],
  ethics: [
    ['我国的根本大法是？', '宪法', '民法典', '刑法', '劳动法'], ['在宿舍使用大功率电器，首先违反的是？', '宿舍用电安全规定', '交通规则', '图书借阅规定', '考试纪律'], ['有人自称客服要求你转账“解冻账户”，应该？', '不转账，并向官方渠道核实', '先转一小笔试试', '把验证码告诉对方', '找同学借钱转'],
    ['考试时发现同学传来答案，应该？', '拒绝，独立作答', '抄一半', '转给别人', '假装没看见然后抄'], ['我国民法典规定，成年的年龄是？', '18 周岁', '16 周岁', '20 周岁', '14 周岁'], ['引用他人论文中的观点，应当？', '注明出处', '改几个字即可', '不必说明', '只在致谢里提一句'],
    ['全国统一的火警电话是？', '119', '120', '110', '122'],
  ],
  c: [
    ['int a[5]; 合法的最大下标是？', '4', '5', '6', '3'], ['表达式 7 / 2 的值是？', '3', '3.5', '4', '1'], ['printf 输出 int 用哪个格式符？', '%d', '%f', '%c', '%s'],
    ['for (i = 0; i < 3; i++) 循环体执行几次？', '3', '2', '4', '无限次'], ['要让函数修改调用者的变量，应该传？', '变量的地址', '变量的值', '变量名字符串', '变量大小'], ["字符串 \"GDUT\" 在内存中占几个字节？", '5', '4', '8', '6'],
    ['int x = 5; 执行 y = x++; 后 y 是？', '5', '6', '4', '未定义'], ['malloc 申请的内存应当用什么释放？', 'free', 'delete', 'remove', 'clear'], ['表达式 !0 的值是？', '1', '0', '−1', '未定义'], ['1 << 3 的结果是？', '8', '3', '4', '6'],
  ],
  ds: [
    ['栈的特点是？', '后进先出', '先进先出', '随机存取', '按优先级出'], ['二分查找要求数据？', '有序', '无重复', '存在链表中', '全为正数'], ['在 n 个有序元素中二分查找的时间复杂度是？', 'O(log n)', 'O(n)', 'O(1)', 'O(n²)'],
    ['广度优先搜索通常借助？', '队列', '栈', '堆', '哈希表'], ['二叉树第 3 层（根为第 1 层）最多有几个结点？', '4', '3', '8', '6'], ['冒泡排序最坏情况的时间复杂度是？', 'O(n²)', 'O(n)', 'O(log n)', 'O(n log n)'],
    ['单链表在已知结点之后插入新结点需要？', 'O(1)', 'O(n)', 'O(log n)', 'O(n²)'], ['处理哈希冲突的方法之一是？', '链地址法', '折半法', '冒泡法', '递归法'],
  ],
  draw: [
    ['三视图中，主视图与俯视图应该？', '长对正', '高平齐', '宽相等', '面积相等'], ['主视图与左视图应该？', '高平齐', '长对正', '宽相等', '互相垂直'], ['看不见的轮廓线用什么线画？', '虚线', '粗实线', '点画线', '波浪线'],
    ['轴线和对称中心线用什么线画？', '细点画线', '粗实线', '虚线', '双折线'], ['A4 图纸的尺寸是？', '210 × 297 mm', '297 × 420 mm', '148 × 210 mm', '420 × 594 mm'], ['比例 2:1 表示？', '图形比实物大一倍', '图形是实物的一半', '实物是图形的两倍', '与实物等大'], ['尺寸 φ30 中的 φ 表示？', '直径', '半径', '球面', '厚度'],
  ],
  material: [
    ['钢与铸铁的主要区别在于？', '含碳量', '颜色', '密度单位', '是否导电'], ['淬火的主要目的是提高？', '硬度', '塑性', '导热性', '含碳量'], ['淬火之后通常紧接着进行？', '回火', '铸造', '电镀', '焊接'],
    ['材料抵抗塑性变形而不破坏的能力称为？', '强度', '密度', '熔点', '热膨胀'], ['45 钢中的 “45” 表示平均含碳量约为？', '0.45%', '4.5%', '45%', '0.045%'], ['下列属于有色金属的是？', '铝合金', '灰铸铁', '碳素钢', '不锈钢'], ['HRC 表示的是哪种硬度？', '洛氏硬度', '布氏硬度', '维氏硬度', '莫氏硬度'],
  ],
  circuit: [
    ['基尔霍夫电流定律说的是？', '流入节点的电流等于流出的电流', '回路电压之和等于电流', '电阻等于电压除以电流', '功率守恒'], ['两个 10 Ω 电阻并联，等效电阻是？', '5 Ω', '20 Ω', '10 Ω', '100 Ω'], ['电容在直流稳态下相当于？', '开路', '短路', '电阻', '电源'],
    ['电感在直流稳态下相当于？', '短路', '开路', '电容', '电流源'], ['电阻两端 12 V、流过 2 A，它的功率是？', '24 W', '6 W', '14 W', '48 W'], ['我国市电的频率是？', '50 Hz', '60 Hz', '100 Hz', '220 Hz'], ['戴维南定理把有源二端网络等效为？', '电压源与电阻串联', '电流源与电容并联', '两个电阻', '理想变压器'],
  ],
  digital: [
    ['二进制 1011 等于十进制？', '11', '13', '9', '10'], ['两个输入都为 1 时输出才为 1 的是？', '与门', '或门', '异或门', '非门'], ['1 异或 1 的结果是？', '0', '1', '2', '不确定'],
    ['十六进制 F 等于十进制？', '15', '16', '14', '10'], ['1 个 D 触发器可以存储几位数据？', '1 位', '2 位', '8 位', '4 位'], ['德摩根定律：¬(A·B) 等于？', '¬A + ¬B', '¬A · ¬B', 'A + B', 'A · B'], ['3 线-8 线译码器有几个输出？', '8', '3', '11', '24'],
  ],
};

export interface Food { name: string; price: number; sat: number; mood: number; energy?: number; note: string }
export type Meal = 'breakfast' | 'main' | 'late';
const F = (name: string, price: number, sat: number, mood: number, note: string, energy = 0): Food => ({ name, price, sat, mood, note, energy });
const BREAKFAST = [F('斋肠粉', 4, 28, 3, '皮薄，酱油是灵魂'), F('鸡蛋瘦肉肠', 7, 40, 6, '现拉现蒸'), F('豆浆 + 油条', 4.5, 32, 4, '经典组合', 3), F('皮蛋瘦肉粥', 5, 34, 5, '暖胃'), F('糯米鸡', 6, 42, 4, '一个顶一上午')];
const LATE = [F('炒河粉', 10, 40, 8, '镬气十足'), F('姜撞奶', 9, 18, 10, '甜而不腻'), F('烤鸡翅 ×2', 12, 26, 12, '室友会闻着味过来')];
export const CANTEENS: Record<string, { main: Food[]; breakfast: Food[]; late: Food[] }> = {
  第一饭堂: { breakfast: BREAKFAST, late: LATE, main: [F('番茄炒蛋盖饭', 9, 50, 4, '稳妥之选'), F('白切鸡饭', 13, 58, 9, '姜葱酱多来一勺'), F('隆江猪脚饭', 15, 68, 11, '男生宿舍图腾'), F('麻辣香锅', 19, 66, 14, '按斤称，手别抖', -2)] },
  第二饭堂: { breakfast: BREAKFAST, late: LATE, main: [F('兰州拉面', 11, 52, 6, '可以免费加面'), F('叉烧烧鸭双拼', 16, 64, 11, '烧鸭皮要趁脆吃'), F('腊味煲仔饭', 15, 66, 12, '锅巴归你了'), F('轻食沙拉', 14, 34, 3, '明天开始减肥', 6)] },
  广工西三食堂: { breakfast: BREAKFAST, late: LATE, main: [F('桂林米粉', 10, 50, 7, '酸豆角不限量'), F('黄焖鸡米饭', 14, 64, 9, '汁拌饭一绝'), F('石锅拌饭', 13, 58, 8, '滋滋作响'), F('水煮鱼片套餐', 18, 66, 12, '西区的小奢侈')] },
  广工西四食堂: { breakfast: BREAKFAST, late: LATE, main: [F('云吞面', 11, 48, 7, '竹升面，云吞有虾'), F('客家酿豆腐饭', 13, 58, 8, '家的味道'), F('咖喱鸡扒饭', 14, 62, 9, '淋满咖喱'), F('重庆小面', 10, 48, 8, '微辣也很辣')] },
};
export interface Good { id: string; name: string; price: number; note: string; sat?: number; energy?: number; mood?: number; keep?: boolean }
export const GOODS: Good[] = [
  { id: 'water', name: '矿泉水', price: 2, note: '精力 +4', energy: 4 }, { id: 'bread', name: '菠萝包', price: 5, note: '饱食 +18', sat: 18 }, { id: 'coffee', name: '冰美式', price: 10, note: '精力 +24', energy: 24, mood: 1 },
  { id: 'milktea', name: '珍珠奶茶', price: 13, note: '心情 +16', mood: 16, sat: 8 }, { id: 'catfood', name: '猫条', price: 6, note: '放进背包，喂校园里的猫', keep: true }, { id: 'umbrella', name: '折叠伞', price: 25, note: '放进背包，下雨自动撑开', keep: true },
];

export interface Spot { id: string; name: string; x: number; z: number; ty: number; r: number; far: number; tip: string }
/** 校园打卡点：x/z/ty 是取景目标，r 是目标附近的有效半径，far 是最远拍摄距离 */
export const SPOTS: Spot[] = [
  { id: 'gate', name: '工大广场校名石', x: nameStone.x, z: nameStone.z, ty: nameStone.height / 2, r: 3, far: 45, tip: '面向正门台阶，找竖排红字的校名石' },
  { id: 'library', name: '图书馆', x: 128, z: -17, ty: 14, r: 40, far: 170, tip: '架在白色立柱上的深色方盒子' },
  { id: 'lake', name: '团结湖', x: 215, z: 184, ty: 0, r: 70, far: 170, tip: '图书馆东南，适合拍倒影' },
  { id: 'deck', name: '二层连廊', x: 320, z: 320, ty: 5, r: 45, far: 90, tip: '工大广场后面，走楼梯上去' },
  { id: 'stadium', name: '中心体育场', x: -266, z: -253, ty: 1, r: 70, far: 140, tip: '四百米塑胶跑道' },
  { id: 'moyang', name: '漠阳园', x: -15, z: -613, ty: 2, r: 60, far: 110, tip: '东区宿舍中间的园林' },
  { id: 'culture', name: '文化活动中心', x: -131, z: -255, ty: 10, r: 66, far: 180, tip: '中心体育场东边' },
  { id: 'hill', name: '黄岗山顶', x: -300, z: 273, ty: 19, r: 26, far: 40, tip: '校园西南的小山，爬上去' },
  { id: 'court', name: 'A 区篮球场', x: -128, z: 0, ty: 2, r: 45, far: 90, tip: '图书馆西侧' },
  { id: 'west', name: '西区生活区', x: -800, z: -600, ty: 8, r: 150, far: 260, tip: '过了生态公园就是' },
];

export const CHATS = [
  '早八人，早八魂，早八都是人上人。', '你知道二饭今天出什么新菜了吗？', '高数作业最后一题你做出来没？', '图书馆又没位置了，得早点去。', '听说篮球场晚上开灯到十点。', '我从东区走到工学馆要二十分钟，真的。', '台风什么时候来呀，想停课。',
  '借过借过，要迟到了！', '湖边那只橘猫又胖了。', '连廊真的好用，下雨天从教学楼走到工学馆都不用打伞。', '你也是来报到的吗？加油！', '下午没课，准备去团结湖边发会儿呆。', '这个学期一定要把绩点拉上来。', '快递在菜鸟驿站，好远啊……', '骑车记得靠右，路口慢一点。', '宿舍空调修好了，活过来了。',
];
export const CHATS_CAMO = ['站军姿半小时，脚都不是自己的了。', '教官说今天动作齐就早点休息。', '防晒霜借我一点！', '走，去饭堂抢绿豆沙。'];
export const CHATS_NIGHT = ['刚下自习，去买个宵夜吗？', '十一点半门禁，别太晚回。', '实验报告还差结论，今晚肝完。', '晚上的图书馆亮着灯真好看。'];
export const CHATS_RAIN = ['这雨说下就下，广州嘛。', '伞又忘带了……', '走连廊，不会淋湿。'];

export interface CatDef { id: string; name: string; x: number; z: number; col: [number, number]; line: string }
export const CATS: CatDef[] = [
  { id: 'orange', name: '学长（橘猫）', x: 92, z: 40, col: [0xd98a3d, 0xf6e3c8], line: '它眯着眼，像挂过很多科又都补回来了。' },
  { id: 'cow', name: '像素（奶牛猫）', x: 300, z: -210, col: [0x23252a, 0xf4f4f0], line: '它只允许会写循环的人摸头。' },
  { id: 'grey', name: '水泥（灰猫）', x: 470, z: 150, col: [0x7d838c, 0xd4d7dc], line: '工学馆编外质检员。' },
  { id: 'white', name: '肠粉（白猫）', x: 90, z: -690, col: [0xf3f1ea, 0xffffff], line: '常驻一饭门口，对鱼片很有研究。' },
  { id: 'tabby', name: '绩点（狸花猫）', x: -640, z: -570, col: [0x6f5a40, 0xb79b74], line: '抓住它的人，据说绩点会涨。' },
];

export interface Achievement { id: string; name: string; desc: string }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'enrol', name: '工大新生', desc: '完成报到' }, { id: 'ontime', name: '早八勇士', desc: '第 1-2 节课准时到课' }, { id: 'allright', name: '满分随堂测', desc: '一次随堂测全部答对' }, { id: 'photo5', name: '校园摄影师', desc: '打卡 5 处校园景点' },
  { id: 'photo10', name: '踏遍工大', desc: '打卡全部校园景点' }, { id: 'cats', name: '猫协荣誉会员', desc: '认识全部校园猫' }, { id: 'run', name: '阳光长跑', desc: '跑完一次 800 米' }, { id: 'runfast', name: '风一样的工大人', desc: '800 米跑进 2 分 40 秒' },
  { id: 'hoop', name: '手感来了', desc: '一轮投篮命中 6 球' }, { id: 'drill', name: '军训标兵', desc: '队列训练全部做对' }, { id: 'foodie', name: '四大饭堂', desc: '吃遍四个饭堂' }, { id: 'rider', name: '大学城骑手', desc: '累计骑行 3 公里' },
  { id: 'walker', name: '微信步数第一', desc: '累计步行 5 公里' }, { id: 'night', name: '湖畔夜色', desc: '晚上在团结湖边拍一张照' }, { id: 'week', name: '第一周', desc: '读完第一周，拿到周结算' }, { id: 'dash', name: '百米冲刺答到', desc: '溜出去后在三分钟内赶回教室答到' }, { id: 'ghost', name: '全身而退', desc: '逃掉半节课，直到下课都没被发现' }, { id: 'gpa', name: '绩点大佬', desc: '一周绩点达到 4.0 以上' },
];

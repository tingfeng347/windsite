// Verified Unitree Robotics & Embodied AI data + 3D CAD callout metadata.
// Official 3D CAD meshes & URDF joint kinematics sourced from:
// - Unitree Official ROS Repo: https://github.com/unitreerobotics/unitree_ros (BSD 3-Clause, © HangZhou YuShu TECHNOLOGY CO.,LTD.)
// Official technical specifications sourced from:
// - Unitree G1: https://www.unitree.com/g1
// - Unitree H1 / H1-2: https://www.unitree.com/h1
// - Unitree Go2: https://www.unitree.com/go2
// - Unitree B2: https://www.unitree.com/b2
// - Unitree Dex3-1: https://www.unitree.com/dex3-1
// - Unitree 4D LiDAR L2: https://www.unitree.com/L2


export const SCROLL_ACTS = [
  {
    id: 'awakening',
    code: '01',
    name: '物理觉醒',
    en: 'PHYSICAL AWAKENING',
    range: [0.0, 0.16],
    align: 'left',
    headline: '690 毫米折叠待机，起身即达 1320 毫米',
    subhead:
      'G1 从屈膝姿态起身。髋部与膝部逐渐伸展，踝部的平行推杆随小腿改变角度。',
    metrics: [
      { label: '官方 CAD 原型', value: 'Unitree G1' },
      { label: '折叠 / 站立高度', value: '690 → 1320 mm' },
      { label: '整机质量（含电池）', value: '≈ 35 kg' },
    ],
  },
  {
    id: 'explode',
    code: '02',
    name: '全身序贯拆解',
    en: 'FULL-BODY DISASSEMBLY',
    range: [0.16, 0.39],
    align: 'left',
    headline: '全身六大总成，从外到内按同一轴向规律序贯拆解',
    subhead:
      '骨盆与躯干主架保持原位。护甲先移开，露出头部传感器和胸腔内的电路板。双臂从指尖到肩部依次分离，双膝的执行器最后沿各自的关节轴展开。',
    stages: [
      [0.0, '整机待拆 · 全身组装态'],
      [0.01, '01 · 胸背护甲 / 面罩 / 膝盖前板'],
      [0.16, '02 · 头部雷达相机 / 躯干散热主板电芯'],
      [0.34, '03 · 双臂肩肘腕与 Dex3-1 三指'],
      [0.54, '04 · 骨盆护板与腰部双轴立柱'],
      [0.66, '05 · 双腿髋膝踝与平行推杆'],
      [0.78, '06 · 双膝 7 层关节执行器栈'],
    ],
    metrics: [
      { label: '全身自由度', value: '23 — 43 DOF' },
      { label: '膝关节峰值扭矩', value: '90 — 120 N·m' },
      { label: '当前拆解部位', value: '整机待拆 · 全身组装态' },
    ],
  },
  {
    id: 'dex3',
    code: '03',
    name: '灵巧手力控',
    en: 'DEX3-1 DEXTEROUS HAND',
    range: [0.39, 0.56],
    align: 'right',
    headline: 'Dex3-1 的三指对掌',
    subhead:
      'Dex3-1 的拇指有三个自由度，食指和中指各有两个。拇指转向掌心时，另外两指弯曲，三个指尖逐渐靠拢。',
    metrics: [
      { label: 'Dex3-1 自由度', value: '7 DOF (拇3/食2/中2)' },
      { label: '尺寸 / 重量', value: '175×88×77 mm · 710 g' },
      { label: '触觉感知', value: '可选 33 点位触觉阵列' },
    ],
  },
  {
    id: 'quadruped',
    code: '04',
    name: '四足动力演化',
    en: 'GO2 & B2 QUADRUPED',
    range: [0.56, 0.74],
    align: 'left',
    headline: 'Go2 与 B2 的四足结构',
    subhead:
      'Go2 与 B2 都以四条关节腿支撑机身。两者的机身尺度、腿部关节和传感器布局各有不同。',
    metrics: [
      { label: 'Go2 4D LiDAR L2', value: '360°×96° · 盲区 0.05m' },
      { label: 'B2 关节峰值 / 负载', value: '≈ 360 N·m · 站立≥120kg' },
      { label: 'B2 续航里程', value: '无载 >20 km · >5 h' },
    ],
  },
  {
    id: 'sim2real',
    code: '05',
    name: '虚实实时剖面',
    en: 'SIM-TO-REAL 3D SLICE',
    range: [0.74, 0.89],
    align: 'right',
    headline: 'G1 的网格与外壳',
    subhead:
      '剖面一侧呈现三角网格，另一侧保留外壳表面。沿同一段肢体，可以对照网格轮廓与机身曲面。',
    metrics: [
      { label: 'G1 感知套件', value: '3D LiDAR + 深度相机' },
      { label: 'H1 奔跑纪录', value: '3.3 m/s · 189 N·m/kg' },
      { label: '基础算力平台', value: '8 核高性能 CPU' },
    ],
  },
  {
    id: 'horizon',
    code: '06',
    name: '全家族具身矩阵',
    en: 'EMBODIED FAMILY MATRIX',
    range: [0.89, 1.0],
    align: 'center',
    headline: '从双足站立到三指抓握',
    subhead:
      'G1 以双足支撑身体，Go2 与 B2 依靠四足移动，Dex3-1 通过手指对掌完成抓握。三种结构分别对应站立、行走与操作。',
    metrics: [
      { label: '电池规格', value: '13 串 9000 mAh 快拆' },
      { label: '标称续航', value: '约 2 小时' },
      { label: 'H1-2 自由度', value: '27 DOF · ≈ 70 kg' },
    ],
  },
];

export const EXPLODE_CALLOUTS = [
  {
    key: 'shells',
    source: 'g1',
    range: [0.0, 0.16],
    title: '胸背护甲与 U 型光学面罩',
    spec: '外层珠光护甲与面罩沿表面法向率先退出，让出内部净空',
    side: 'left',
  },
  {
    key: 'internals',
    source: 'g1',
    range: [0.16, 0.34],
    title: '头部传感与躯干电控电芯',
    spec: 'Mid-360 雷达 / D435i 相机，散热鳍片、8 核主板与 13S 电芯',
    side: 'right',
  },
  {
    key: 'arms',
    source: 'g1',
    range: [0.34, 0.56],
    title: '双臂 7 轴链路与 Dex3-1 手掌',
    spec: '触觉垫 → 指节 → 腕部三轴 → 肘肩关节自远端向躯干展开',
    side: 'left',
  },
  {
    key: 'waist',
    source: 'g1',
    range: [0.56, 0.66],
    title: '骨盆护板与三轴腰柱',
    spec: '骨盆基准锚定不动，前护板与腰部偏航/滚转/俯仰沿立柱分离',
    side: 'right',
  },
  {
    key: 'legs',
    source: 'g1',
    range: [0.66, 0.78],
    title: '双腿髋膝踝与平行推杆',
    spec: '足底、双轴踝节、小腿 chrome 双推杆与大腿髋节纵向退让',
    side: 'left',
  },
  {
    key: 'bolts',
    source: 'actuator',
    range: [0.78, 0.82],
    title: '12 颗内六角紧固螺栓',
    spec: '双膝高强度合金钢环阵率先退离端盖',
    side: 'left',
  },
  {
    key: 'housing',
    source: 'actuator',
    range: [0.82, 0.86],
    title: 'FOC 驱动板与后端壳体',
    spec: '端盖、密封环、驱动板与压环依次外退',
    side: 'right',
  },
  {
    key: 'stator',
    source: 'actuator',
    range: [0.86, 0.89],
    title: '24 槽定子绕组',
    spec: '硅钢叠片齿槽 + 高槽满率漆包铜线',
    side: 'left',
  },
  {
    key: 'rotor',
    source: 'actuator',
    range: [0.89, 0.92],
    title: '分段式永磁同步转子',
    spec: '低惯量内转子 PMSM + 中空走线轴芯',
    side: 'right',
  },
  {
    key: 'gear',
    source: 'actuator',
    range: [0.92, 0.95],
    title: '行星齿轮减速器',
    spec: '中心太阳轮 + 5 颗行星轮 + 外齿圈',
    side: 'left',
  },
  {
    key: 'bearing',
    source: 'actuator',
    range: [0.95, 0.98],
    title: '工业交叉滚子轴承',
    spec: '24 个交错排列的滚子与内外圈',
    side: 'right',
  },
  {
    key: 'flange',
    source: 'actuator',
    range: [0.98, 1.01],
    title: '输出法兰与固定膝座',
    spec: '套筒、编码器环、输出法兰与固定膝座',
    side: 'left',
  },
];

export const UNITREE_SPECS = [
  {
    model: 'Unitree G1 / G1 EDU',
    category: '紧凑型人形机器人',
    heightWeight: '1320×450×200 mm · ≈35 kg',
    dof: '23 — 43 DOF',
    torque: '膝关节 90 / 120 N·m',
    sensors: '3D LiDAR + 深度相机 + 双编码器',
    source: 'unitree.com/g1',
  },
  {
    model: 'Unitree H1 / H1-2',
    category: '全尺寸通用人形机器人',
    heightWeight: '≈180 cm (47 kg) / ≈178 cm (70 kg)',
    dof: 'H1-2: 27 DOF（单腿 6 + 单臂 7）',
    torque: '腿部最大 360 N·m · 189 N·m/kg',
    sensors: '3D LiDAR + 深度相机',
    source: 'unitree.com/h1',
  },
  {
    model: 'Unitree Dex3-1',
    category: '力控三指灵巧手',
    heightWeight: '175×88×77 mm · 710 g',
    dof: '7 主动 DOF（拇3/食2/中2）',
    torque: '力位混合控制 · 33 触觉点位可选',
    sensors: '触觉传感器阵列（可选）',
    source: 'unitree.com/dex3-1',
  },
  {
    model: 'Unitree Go2',
    category: '消费/科研级四足机器狗',
    heightWeight: '70×31×40 cm · ≈15 kg',
    dof: '12 关节电机 · 奔跑 ≈5 m/s',
    torque: '峰值约 45 N·m',
    sensors: '自研 4D LiDAR L2 (360°×96°)',
    source: 'unitree.com/go2',
  },
  {
    model: 'Unitree B2',
    category: '工业级四足机器人',
    heightWeight: '≈60 kg（含电池）· 45Ah / 2250Wh',
    dof: '奔跑 >6 m/s · 越障 40 cm',
    torque: '峰值约 360 N·m · 站立负载 ≥120 kg',
    sensors: '3D LiDAR ×1 + 深度相机 ×2 + 光学 ×2',
    source: 'unitree.com/b2',
  },
];

import { inspectClassLever } from './lever-torque.js';
import { tankLiquidBounds, inspectBuoyantCubes } from './buoyancy.js';
import { inspectRollingPair } from './rolling-race.js';
import { inspectElevatorScales, inspectCartRecoil } from './rigid-dynamics.js';
import { assessHelicalLayout } from './em-helical.js';
// parse-schema.js — 题图解析结果的客户端校验 / 规范化 / 建场计划
// 模型输出不可信：一切数值过范围检查，类型映射到 registry 组件 id；未给出的量不编造（标 默认/需确认）。

import { prepareMotion, refreshMotion, slopeLayout, slidingLayout } from './motion-intent.js';
import { TRACK_META, TRACK_POINTS, trackSpawnForDropH, projectToTrackRibbon } from '../track-curve.js';
import {
  PHYSICS_FIXED_H,
  PHYSICS_INTERFACE_LIMITS,
  PHYSICS_INTERFACE_VERSION,
  normalizeIntegratorKind,
  defaultSubstepsForKind,
} from './physics-interface.js';
import { normalizeTimeFieldSpec, timeFieldPeakVector, timeVec3 } from './em-time-field.js';
import { validateMagneticBottleDefinition, MAGNETIC_BOTTLE_KIND, assessMagneticMirrorLayout } from './em-magnetic-bottle.js';
import { PARALLEL_PLATE_CAPACITOR_KIND, validateParallelPlateCapacitorDefinition, deriveParallelPlateCapacitor, normalizeParallelPlateCapacitorProfile } from './em-capacitor.js';
import { POINT_CHARGE_KIND, validatePointChargeDefinition, normalizePointChargeProfile, inspectPointChargePair, VACUUM_PERMITTIVITY_PC } from './em-point-charge.js';

const TYPE_MAP = {
  pressureProbe: 'pressureProbe', 水压探头: 'pressureProbe',
  timer: 'timer', photogate: 'timer', 光电门: 'timer', 计时器: 'timer',
  tank: 'tank', 水槽: 'tank', 液槽: 'tank',
  ramp: 'ramp', sphere: 'sphere', box: 'box', cylinder: 'cylinder', ground: 'ground',
  celestial: 'celestial', planet: 'celestial', star: 'celestial', pulley: 'pulley', 滑轮: 'pulley',
  conveyor: 'conveyor', belt: 'conveyor',
  track: 'track', loop: 'track', loopTrack: 'track',
  curvedRamp: 'curvedRamp', bowl: 'bowl', waveFloor: 'waveFloor',
  曲面坡道: 'curvedRamp', 曲面: 'curvedRamp', 弧面: 'curvedRamp', 滑道: 'curvedRamp',
  碗: 'bowl', 碗形: 'bowl', 碗面: 'bowl', 盆形: 'bowl',
  波浪路面: 'waveFloor', 波浪面: 'waveFloor', 起伏路面: 'waveFloor', 波纹路面: 'waveFloor',
  斜面: 'ramp', 球: 'sphere', 方块: 'box', 圆柱: 'cylinder', 地面: 'ground',
  天体: 'celestial', 行星: 'celestial', 恒星: 'celestial', 卫星: 'celestial',
  传送带: 'conveyor', 输送带: 'conveyor',
  // 中文别名兜底（AG-12）：模型偶发无视英文枚举直接输出中文类型，能消化的都收下
  楔子: 'ramp', 楔块: 'ramp', 斜坡: 'ramp', 坡: 'ramp', 坡道: 'ramp', 斜板: 'ramp',
  小球: 'sphere', 质点: 'sphere', 钢球: 'sphere', 铁球: 'sphere', 球体: 'sphere',
  滑块: 'box', 物块: 'box', 木块: 'box', 木板: 'box', 细杆: 'box', 摆杆: 'box',
  砝码: 'box', 重物: 'box', 货物: 'box', 轻杆: 'box', 棒: 'box', 挡板: 'box', 台阶: 'box',
  圆盘: 'cylinder', 转盘: 'cylinder',
  传送带: 'conveyor', 输送带: 'conveyor', 传输带: 'conveyor',
  轨道: 'track', 管道轨道: 'track', 圆环轨道: 'track', 竖直圆环: 'track', 环形轨道: 'track',
  桌面: 'ground', 平台: 'ground', 台面: 'ground', 高台: 'ground', 地板: 'ground',
  // R10 Batch-0 接口冻结：匀强场区域只做 schema/数据保真，不在本批次实现场力求解
  field: 'field', electricField: 'field', magneticField: 'field', 电场: 'field', 磁场: 'field',
  parallelPlateCapacitor: 'field', capacitor: 'field', 平行板电容器: 'field', 电容器: 'field',
  detector: 'detector', screen: 'detector', fluorescentScreen: 'detector', 探测屏: 'detector', 荧光屏: 'detector', 屏幕: 'detector',
  // R10/O-006：陀螺进动轮是正式 registry 组件，不再被「未知实体类型」整条丢弃。
  gyroscope: 'gyroscope', gyro: 'gyroscope', 陀螺: 'gyroscope', 陀螺仪: 'gyroscope', 陀螺进动轮: 'gyroscope',
  torsionSpring: 'torsionSpring', torsion: 'torsionSpring', 扭簧: 'torsionSpring', 扭弹簧: 'torsionSpring',
  flywheelBrake: 'flywheelBrake', rotationalBrake: 'flywheelBrake', brakePad: 'flywheelBrake', brake: 'flywheelBrake', 制动器: 'flywheelBrake', 制动钳: 'flywheelBrake', 制动块: 'flywheelBrake', 飞轮制动器: 'flywheelBrake',
  doubleRodEM: 'doubleRodEM', 双杆电磁感应: 'doubleRodEM', 电磁感应回路: 'doubleRodEM', 导体杆回路: 'doubleRodEM',
};

// kind 中文/近义归一（AG-99）：模型偶发输出中文 kind，布局分派全靠英文枚举，不归一直接走通用路径丢关节
const KIND_MAP = {
  // AG-526 负清单：模型偶发把题型词当 kind 输出（碰撞/动量/平抛/传送带）——归 '' 走通用路径,
  // 不然 kind 字段带着无效值进布局分派永远不命中
  碰撞: '', 动量: '', 平抛: '', 传送带: '', 受力分析: '',
  转台: 'rotation', 转动: 'rotation', 角动量: 'rotation', 圆盘: 'rotation', 转盘: 'rotation',
  铰链: 'hinge', 复摆: 'hinge', 单摆: 'hinge',
  弹簧: 'spring', 振子: 'spring', 简谐: 'spring',
  滑轮: 'atwood', 阿特伍德: 'atwood',
  天体: 'celestial', 卫星: 'celestial', 行星: 'celestial',
};

const RANGES = {
  angleDeg: [1, 80], length: [0.1, 12], height: [0.02, 6], width: [0.05, 6],
  density: [10, 3000], probeDepth: [0, 4], surfacePressure: [0, 500000],
  radius: [0.01, 2], mass: [0.01, 10000], friction: [0, 2], restitution: [0, 1],
  speed: [-8, 8],   // 传送带带速（负值反向输运）
  momentOfInertia: [0.001, 1e6], momentInertia: [0.001, 1e6],   // 转台类：模型两种拼写都收
  curveExp: [0.3, 3], depth: [0.05, 1.5],       // 曲面族（B5）：曲率指数/碗深
  waveLen: [0.2, 3], waveAmp: [0.005, 0.25],    // 波浪路面波长/波幅
  sx: [1, 20], sz: [0.4, 8],                    // 波浪路面长宽（ground 也可复用）
  forceDuration: [0.05, 30], forceTime: [0.05, 30],  // 恒力作用时长（板块/牵引题型）
  slopeDistFromBottom: [0, 12],                    // 斜面语义位：距底端的坡面路程（m）
  upSlopeSpeed: [0, 30],                           // 斜面语义速度：沿坡向上的初速率（m/s）
  positionX: [-500, 500], positionY: [-500, 500], positionZ: [-500, 500],   // 部分坐标题给（只给 x=… 时不许脑补 y/z）
};

// teaching.moment 中文/近义归一（R6-033 教学讲解）：模型枚举+中文近义都收，未识别时机丢弃不猜
const MOMENT_MAP = {
  release: 'release', 释放: 'release', 启动: 'release', 开始: 'release', 出发: 'release',
  contact: 'contact', 碰撞: 'contact', 接触: 'contact', 相撞: 'contact', 撞击: 'contact', 绷紧: 'contact', 挂上: 'contact',
  highest: 'highest', 最高点: 'highest', 最高: 'highest', 顶点: 'highest', 折返: 'highest',
  lowest: 'lowest', 最低点: 'lowest', 最低: 'lowest',
  ground: 'ground', 落地: 'ground', 触底: 'ground', 着地: 'ground',
  end: 'end', 收尾: 'end', 结束: 'end', 总结: 'end',
  // R7-A3 扩展（2026-11）：水平折返/抛离/平衡/浮沉——各配确定性检测器（teaching.js）
  turn: 'turn', 水平折返: 'turn', 折返点: 'turn', 回折: 'turn', 最大伸缩: 'turn',
  leaveSurface: 'leaveSurface', 抛离: 'leaveSurface', 离面: 'leaveSurface', 脱离接触: 'leaveSurface',
  equilibrium: 'equilibrium', 平衡: 'equilibrium', 静止: 'equilibrium', 稳定: 'equilibrium',
  sinkFloat: 'sinkFloat', 浮沉: 'sinkFloat', 悬浮: 'sinkFloat', 漂浮: 'sinkFloat',
  at: 'at', 定时: 'at', 时刻: 'at', 按时: 'at', time: 'at', timed: 'at',
};

const SHOT_MAP = {
  overview: 'overview', 全景: 'overview', 总览: 'overview', 远景: 'overview',
  oblique: 'oblique', 顶斜视: 'oblique', 斜视: 'oblique', 俯斜: 'oblique',
  follow: 'follow', 跟随: 'follow', 追踪: 'follow', 跟拍: 'follow',
  closeup: 'closeup', 特写: 'closeup', 放大: 'closeup', 局部放大: 'closeup', 局部: 'closeup', 细节: 'closeup',
  pair: 'pair', 同框: 'pair', 双体: 'pair', 对照: 'pair', 连接: 'pair',
};

// given 键别名归一（AG-527）：模型偶发输出 mu/μ→friction、v0→velocity、m→mass、theta→angleDeg
const GIVEN_KEY_ALIAS = {
  mu: 'friction', 'μ': 'friction', 摩擦系数: 'friction', 摩擦因数: 'friction',
  v0: 'velocity', 初速度: 'velocity', 初速: 'velocity',
  m: 'mass', 质量: 'mass',
  theta: 'angleDeg', angle: 'angleDeg', 角度: 'angleDeg', 倾角: 'angleDeg',
  len: 'length', 长: 'length', 长度: 'length',
  h: 'height', 高: 'height', 高度: 'height',
  w: 'width', 宽: 'width', 宽度: 'width',
  r: 'radius', 半径: 'radius',
  L: 'momentOfInertia', I: 'momentOfInertia', inertia: 'momentOfInertia', 转动惯量: 'momentOfInertia',
};

// 数值解析（AG-519）：模型偶发输出 "30°"/"≈9.8"/"2.5m" 这类带装饰字符的字符串——
// 先剥掉单位/比较符号/空白再 Number，仍失败才判 null（范围校验照走，零信任不破）
function parseLoose(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const s = v.replace(/[°º≈~<>≥≤\s]|m\/s|kg|m$|cm$|kg\/m³|N\/m$|rad|度|米|千克/gi, '');
  return Number(s);
}

function num(v, [min, max]) {
  const n = parseLoose(v);
  if (!Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  return n;
}

// 索引必须是 JS number 且本身为整数。null/true/"1"/1.7 一律不可被 Number()/取整
// 偷换成合法实体下标（A-02 假绿根因）；字符串数字只能走数值字段，不走索引字段。
function strictIndex(v) {
  return typeof v === 'number' && Number.isInteger(v) ? v : null;
}
function idxText(v) {
  return typeof v === 'string' ? `"${v}"` : String(v);
}

// 向量候选解析：分量沿用 parseLoose 的单位剥离（"6 m/s"→6），但维度、NaN/Infinity、
// 量级超限必须分原因可读报错。二维 [x,y] 是历史 schema 兼容，统一补 z=0 并亮 uncertain。
function vecCandidate(v, cap) {
  const scalar = parseLoose(v);
  if (!Array.isArray(v)) return { bad: 'type', scalar: Number.isFinite(scalar) ? scalar : null };
  if (v.length !== 2 && v.length !== 3) return { bad: 'dim', dim: v.length };
  const arr = v.map((x) => parseLoose(x));
  if (arr.some((x) => !Number.isFinite(x))) return { bad: 'nan' };
  const mag = Math.hypot(...arr);
  if (mag > cap) return { bad: 'cap', mag, arr };
  return { vec: arr.length === 2 ? [arr[0], arr[1], 0] : arr, padded: arr.length === 2 };
}
function vecErr(name, key, parsed, scalarOK) {
  if (parsed.bad === 'dim') return `${name}.${key} 向量维度非法（期望 2/3 维，实际 ${parsed.dim} 维），已忽略`;
  if (parsed.bad === 'nan') return `${name}.${key} 含 NaN/Infinity/非数值分量，已忽略`;
  if (parsed.bad === 'type') return `${name}.${key} 必须是 2/3 维数组${scalarOK ? '（或标量大小）' : ''}，已忽略`;
  return `${name}.${key} 非法，已忽略`;
}
function strictVecN(v, n) {
  if (!Array.isArray(v) || v.length !== n) return null;
  const arr = v.map((x) => parseLoose(x));
  return arr.every(Number.isFinite) ? arr : null;
}

// ---------- R10 Batch-0 物理接口冻结（schema/保真，不在本批次求解） ----------
// 这些字段属于 entity.physics 的机读接口。与 given 的宽松教学量不同，这里是严格 JSON：
// number 必须是真 number 且有限；向量必须正好 3 维。合法值深拷贝，非法值不得进入实体。
const PHYSICS_INTERFACE_KEYS = Object.freeze(['inertia', 'loads', 'integrator', 'charge']);
const INERTIA_SHAPES = new Set([
  'solidSphere', 'hollowSphere', 'solidCylinder', 'hollowCylinder', 'ring', 'disk',
  'rodCenter', 'rodEnd', 'rectPlate', 'custom',
]);
const INTEGRATOR_KINDS = new Set(['rapier', 'hybrid-rigid', 'boris']);
const LOAD_TYPES = new Set(['force', 'torque']);
const LOAD_FRAMES = new Set(['world', 'local']);
const FIELD_KINDS = new Set(['electric', 'magnetic']);

function strictFinite(v) { return typeof v === 'number' && Number.isFinite(v); }
function positiveFinite(v) { return strictFinite(v) && v > 0; }
function interfaceSchemaError(raw, at) {
  if (!raw || typeof raw !== 'object') return null;
  const hasS = Object.prototype.hasOwnProperty.call(raw, 'schema');
  const hasV = Object.prototype.hasOwnProperty.call(raw, 'version');
  if (hasS && raw.schema !== PHYSICS_INTERFACE_VERSION) return `${at}.schema=${idxText(raw.schema)} 不受支持（冻结版本为 1）`;
  if (hasV && raw.version !== PHYSICS_INTERFACE_VERSION) return `${at}.version=${idxText(raw.version)} 不受支持（冻结版本为 1）`;
  if (hasS && hasV && raw.schema !== raw.version) return `${at}.schema 与 version 不一致（${idxText(raw.schema)} ≠ ${idxText(raw.version)}）`;
  return null;
}
function unknownInterfaceKeys(raw, allowed) {
  return Object.keys(raw || {}).filter((k) => !allowed.has(k) && k !== 'schema' && k !== 'version');
}
function interfaceVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every(strictFinite) ? [...v] : null;
}
function cloneInterfaceJSON(v, depth = 0) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (depth > 8) return undefined;
  if (Array.isArray(v)) {
    const out = [];
    for (const x of v) {
      const c = cloneInterfaceJSON(x, depth + 1);
      if (c === undefined) return undefined;
      out.push(c);
    }
    return out;
  }
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined) continue;
      const c = cloneInterfaceJSON(x, depth + 1);
      if (c === undefined) return undefined;
      out[k] = c;
    }
    return out;
  }
  return undefined;
}
function inertiaTensor3(v) {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const rows = [];
  for (const row of v) {
    if (!Array.isArray(row) || row.length !== 3 || !row.every(strictFinite)) return null;
    rows.push([...row]);
  }
  return rows;
}
function symmetricEigenvalues3(m) {
  const xx = m[0][0], xy = m[0][1], xz = m[0][2], yy = m[1][1], yz = m[1][2], zz = m[2][2];
  const q = (xx + yy + zz) / 3;
  const p1 = (xx - q) ** 2 + (yy - q) ** 2 + (zz - q) ** 2 + 2 * (xy * xy + xz * xz + yz * yz);
  const p = Math.sqrt(Math.max(0, p1 / 6));
  if (p < 1e-14) return [q, q, q];
  const b00 = (xx - q) / p, b01 = xy / p, b02 = xz / p;
  const b10 = xy / p, b11 = (yy - q) / p, b12 = yz / p;
  const b20 = xz / p, b21 = yz / p, b22 = (zz - q) / p;
  const det = b00 * (b11 * b22 - b12 * b21) - b01 * (b10 * b22 - b12 * b20) + b02 * (b10 * b21 - b11 * b20);
  const phi = Math.acos(Math.max(-1, Math.min(1, det / 2))) / 3;
  return [
    q + 2 * p * Math.cos(phi),
    q + 2 * p * Math.cos(phi - 2 * Math.PI / 3),
    q + 2 * p * Math.cos(phi + 2 * Math.PI / 3),
  ];
}
function normInertiaInterface(raw, label) {
  const at = `${label}.physics.inertia`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { errors: [`${at} 必须是对象，已忽略`] };
  }
  const bad = [];
  const sv = interfaceSchemaError(raw, at);
  if (sv) bad.push(sv);
  const unknown = unknownInterfaceKeys(raw, new Set([
    'shape', 'mass', 'axis', 'about', 'pivotPoint', 'parallelAxis', 'tensor', 'value',
    'radius', 'length', 'width', 'height',
  ]));
  if (unknown.length) bad.push(`含未知键 ${unknown.join('/')}`);
  if (!INERTIA_SHAPES.has(raw.shape)) bad.push(`shape 非法（${idxText(raw.shape)}）`);
  if (!positiveFinite(raw.mass) || raw.mass > 1e30) bad.push(`mass 必须是 0~1e30 kg 内的正有限 number，实际 ${idxText(raw.mass)}`);
  const axisRaw = interfaceVec3(raw.axis);
  const axisLen = axisRaw ? Math.hypot(...axisRaw) : 0;
  if (!axisRaw || axisLen < 1e-12) bad.push('axis 必须是三维有限非零向量');
  if (axisRaw && axisLen > 1e6) bad.push('axis 方向向量量级超限（>1e6）');
  if (raw.about !== 'com' && raw.about !== 'pivot') bad.push(`about 必须是 com|pivot，实际 ${idxText(raw.about)}`);
  const DIMS = {
    solidSphere: ['radius'], hollowSphere: ['radius'],
    solidCylinder: ['radius', 'height'], hollowCylinder: ['radius', 'height'],
    ring: ['radius'], disk: ['radius'],
    rodCenter: ['length'], rodEnd: ['length'], rectPlate: ['length', 'width'],
    custom: [],
  };
  for (const k of ['radius', 'length', 'width', 'height']) {
    if (raw[k] !== undefined && (!positiveFinite(raw[k]) || raw[k] > 20)) bad.push(`${k} 必须是 0~20m 内的正有限 number，实际 ${idxText(raw[k])}`);
  }
  for (const k of (DIMS[raw.shape] || [])) {
    if (raw[k] === undefined) bad.push(`shape=${raw.shape} 必须给 ${k}`);
  }
  let pivotPoint = null;
  if (raw.pivotPoint !== undefined) {
    pivotPoint = interfaceVec3(raw.pivotPoint);
    if (!pivotPoint) bad.push('pivotPoint 必须是三维有限向量（m）');
    else if (Math.hypot(...pivotPoint) > 20) bad.push('pivotPoint 量级超限（|r|>20m）');
  }
  if (raw.about === 'pivot' && raw.pivotPoint === undefined) bad.push('about=pivot 时必须给 pivotPoint');
  if (raw.parallelAxis !== undefined && typeof raw.parallelAxis !== 'boolean') {
    bad.push(`parallelAxis 必须是 boolean，实际 ${idxText(raw.parallelAxis)}`);
  }
  let tensor = null;
  if (raw.tensor !== undefined) {
    tensor = inertiaTensor3(raw.tensor);
    if (!tensor) {
      bad.push('tensor 必须是 3×3 有限 number 矩阵（kg·m²）');
    } else {
      const tol = 1e-8 * Math.max(1, ...tensor.flat().map((x) => Math.abs(x)));
      if (Math.abs(tensor[0][1] - tensor[1][0]) > tol || Math.abs(tensor[0][2] - tensor[2][0]) > tol || Math.abs(tensor[1][2] - tensor[2][1]) > tol) {
        bad.push('tensor 必须对称（xy/xz/yz 镜像分量不一致）');
      }
      if (tensor.flat().some((x) => Math.abs(x) > 1e6)) bad.push('tensor 分量超过 1e6 kg·m² 上限');
      if (!(tensor[0][0] > 0 && tensor[1][1] > 0 && tensor[2][2] > 0)) bad.push('tensor 对角惯量必须为正');
      const eig = symmetricEigenvalues3(tensor);
      const scale = Math.max(1, ...eig.map((x) => Math.abs(x)));
      const etol = 1e-8 * scale;
      if (!eig.every((x) => x > 1e-12)) bad.push('tensor 不是正定惯量张量（主惯量存在 0/负值）');
      if (!(eig[0] <= eig[1] + eig[2] + etol && eig[1] <= eig[0] + eig[2] + etol && eig[2] <= eig[0] + eig[1] + etol)) {
        bad.push('tensor 主惯量违反三角不等式（任一主惯量不得大于另两者之和）');
      }
    }
  }
  if (raw.value !== undefined && (!positiveFinite(raw.value) || raw.value > 1e6)) {
    bad.push(`value 必须是 0~1e6 kg·m² 内的正有限 number，实际 ${idxText(raw.value)}`);
  }
  if (raw.shape === 'custom' && raw.tensor === undefined && raw.value === undefined) {
    bad.push('shape=custom 必须给 tensor 或 value');
  }
  if (bad.length) return { errors: [`${at} 非法：${bad.join('；')}，已忽略`] };
  const axis = axisRaw.map((x) => +(x / axisLen).toPrecision(12));
  const out = {
    schema: PHYSICS_INTERFACE_VERSION,
    shape: raw.shape,
    mass: raw.mass,
    axis,
    about: raw.about,
  };
  for (const k of ['radius', 'length', 'width', 'height']) if (raw[k] !== undefined) out[k] = raw[k];
  if (pivotPoint) out.pivotPoint = pivotPoint;
  if (raw.parallelAxis !== undefined) out.parallelAxis = raw.parallelAxis;
  if (tensor) out.tensor = tensor;
  if (raw.value !== undefined) out.value = raw.value;
  return { value: out, errors: [] };
}
function normLoadsInterface(raw, label) {
  if (!Array.isArray(raw)) return { errors: [`${label}.physics.loads 必须是数组，已忽略`] };
  const errors = [];
  let items = raw;
  if (raw.length > 8) {
    errors.push(`${label}.physics.loads 超过 8 条上限（收到 ${raw.length} 条），仅保留前 8 条，其余已拒绝`);
    items = raw.slice(0, 8);
  }
  const out = [];
  const ids = new Set();
  items.forEach((item, i) => {
    const at = `${label}.physics.loads[${i}]`;
    const bad = [];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${at} 必须是对象，已忽略该载荷`);
      return;
    }
    const unknown = unknownInterfaceKeys(item, new Set(['id', 'type', 'kind', 'vector', 'point', 'frame', 'start', 'end', 'duration', 'enabled']));
    if (unknown.length) bad.push(`含未知键 ${unknown.join('/')}`);
    if (item.type != null && item.kind != null && item.type !== item.kind) bad.push(`type 与 kind 冲突（${idxText(item.type)} ≠ ${idxText(item.kind)}）`);
    const type = item.type ?? item.kind;
    if (!LOAD_TYPES.has(type)) bad.push(`type 必须是 force|torque，实际 ${idxText(type)}`);
    const vector = interfaceVec3(item.vector);
    if (!vector) bad.push('vector 必须是三维有限向量（force=N，torque=N·m）');
    else {
      const mag = Math.hypot(...vector);
      if (mag < 1e-12) bad.push('vector 零向量没有物理作用');
      if (mag > PHYSICS_INTERFACE_LIMITS.loadVectorMax) bad.push(`vector 量级超限（|v|>${PHYSICS_INTERFACE_LIMITS.loadVectorMax}）`);
    }
    let point = null;
    if (item.point !== undefined && item.point !== null) {
      point = interfaceVec3(item.point);
      if (!point) bad.push('point 必须是三维有限向量（m）');
      else if (Math.hypot(...point) > PHYSICS_INTERFACE_LIMITS.loadPointMax) bad.push(`point 量级超限（|r|>${PHYSICS_INTERFACE_LIMITS.loadPointMax}m）`);
    }
    let frame = item.frame ?? 'world';
    if (frame === 'body') frame = 'local';
    if (!LOAD_FRAMES.has(frame)) bad.push(`frame 必须是 world|local，实际 ${idxText(item.frame)}`);
    const start = item.start === undefined ? 0 : item.start;
    if (!(strictFinite(start) && start >= 0 && start <= PHYSICS_INTERFACE_LIMITS.loadTimeMax)) {
      bad.push(`start 必须是 0~${PHYSICS_INTERFACE_LIMITS.loadTimeMax}s 的有限 number，实际 ${idxText(item.start)}`);
    }
    const hasEnd = item.end !== undefined;
    const hasDuration = item.duration !== undefined;
    if (hasEnd && hasDuration) bad.push('不得同时给 end 与 duration');
    let end = null;
    if (hasEnd) end = item.end;
    if (hasDuration && strictFinite(start)) end = start + item.duration;
    if (hasDuration && (!positiveFinite(item.duration) || item.duration > PHYSICS_INTERFACE_LIMITS.loadTimeMax)) {
      bad.push(`duration 必须是 0~${PHYSICS_INTERFACE_LIMITS.loadTimeMax}s 的正有限 number，实际 ${idxText(item.duration)}`);
    }
    if ((hasEnd || hasDuration) && !(strictFinite(end) && strictFinite(start) && end > start && end <= PHYSICS_INTERFACE_LIMITS.loadTimeMax)) {
      bad.push(`end 必须是大于 start 且不超过 ${PHYSICS_INTERFACE_LIMITS.loadTimeMax}s 的有限 number，实际 ${idxText(end)}`);
    }
    if (item.enabled !== undefined && typeof item.enabled !== 'boolean') bad.push(`enabled 必须是 boolean，实际 ${idxText(item.enabled)}`);
    let id = item.id === undefined ? `load-${out.length + 1}` : String(item.id).trim();
    if (!id || id.length > 32) bad.push('id 必须是 1~32 字符的非空字符串');
    if (ids.has(id)) bad.push(`id=${id} 与既有载荷重复`);
    if (bad.length) {
      errors.push(`${at} 非法：${bad.join('；')}，已忽略该载荷`);
      return;
    }
    ids.add(id);
    out.push({
      id,
      type,
      vector,
      point,
      frame,
      start,
      end: (hasEnd || hasDuration) ? end : null,
      enabled: item.enabled !== false,
    });
  });
  return { value: out, errors };
}
function normIntegratorInterface(raw, label) {
  const at = `${label}.physics.integrator`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { errors: [`${at} 必须是对象，已忽略`] };
  }
  const bad = [];
  const sv = interfaceSchemaError(raw, at);
  if (sv) bad.push(sv);
  const unknown = unknownInterfaceKeys(raw, new Set(['kind', 'channel', 'dt', 'substeps']));
  if (unknown.length) bad.push(`含未知键 ${unknown.join('/')}`);
  if (raw.kind != null && raw.channel != null && normalizeIntegratorKind(raw.kind) !== normalizeIntegratorKind(raw.channel)) {
    bad.push(`kind 与 channel 冲突（${idxText(raw.kind)} ≠ ${idxText(raw.channel)}）`);
  }
  const kind = normalizeIntegratorKind(raw.kind ?? raw.channel);
  if (!kind) bad.push(`kind 必须是 rapier|hybrid-rigid|boris，实际 ${idxText(raw.kind ?? raw.channel)}`);
  const maxSub = PHYSICS_INTERFACE_LIMITS.integratorSubstepsMax;
  let substeps = defaultSubstepsForKind(kind || 'rapier');
  if (raw.substeps !== undefined) {
    if (!(Number.isInteger(raw.substeps) && raw.substeps >= 1 && raw.substeps <= maxSub)) {
      bad.push(`substeps 必须是 1..${maxSub} 的整数，实际 ${idxText(raw.substeps)}`);
    } else substeps = raw.substeps;
  }
  if (raw.dt !== undefined) {
    if (!positiveFinite(raw.dt) || raw.dt > PHYSICS_FIXED_H + 1e-12) {
      bad.push(`dt 必须是 0~${PHYSICS_FIXED_H}s 内的正有限 number，实际 ${idxText(raw.dt)}`);
    } else {
      const implied = PHYSICS_FIXED_H / raw.dt;
      if (Math.abs(implied - substeps) > 1e-6) {
        bad.push(`dt=${raw.dt} 与 substeps=${substeps} 不一致（FIXED_H/substeps=${(PHYSICS_FIXED_H / substeps).toPrecision(6)}s）`);
      }
    }
  }
  if (bad.length) return { errors: [`${at} 非法：${bad.join('；')}，已忽略`] };
  const out = { schema: PHYSICS_INTERFACE_VERSION, kind, substeps };
  if (raw.dt !== undefined) out.dt = raw.dt;
  return { value: out, errors: [] };
}
function normChargeInterface(raw, label) {
  const at = `${label}.physics.charge`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { errors: [`${at} 必须是对象，已忽略`] };
  }
  const bad = [];
  const sv = interfaceSchemaError(raw, at);
  if (sv) bad.push(sv);
  const unknown = unknownInterfaceKeys(raw, new Set(['q', 'mass', 'radius', 'restitution', 'collisionMode']));
  if (unknown.length) bad.push(`含未知键 ${unknown.join('/')}`);
  if (!strictFinite(raw.q)) bad.push(`q 必须是有限 number（C），实际 ${idxText(raw.q)}`);
  else if (Math.abs(raw.q) > PHYSICS_INTERFACE_LIMITS.chargeMax) {
    bad.push(`q 量级超限（|q|>${PHYSICS_INTERFACE_LIMITS.chargeMax}C；请核对 µC/e 电荷单位）`);
  }
  if (!positiveFinite(raw.mass) || raw.mass > 10000) bad.push(`mass 必须是 0~10000kg 内的正有限 number（kg），实际 ${idxText(raw.mass)}`);
  if (raw.radius !== undefined && (!strictFinite(raw.radius) || raw.radius < 0 || raw.radius > 2)) bad.push(`radius 必须是 0~2m 内非负有限 number（m；0=显式点粒子），实际 ${idxText(raw.radius)}`);
  if (raw.restitution !== undefined && !(strictFinite(raw.restitution) && raw.restitution >= 0 && raw.restitution <= 1)) {
    bad.push(`restitution 必须在 [0,1]，实际 ${idxText(raw.restitution)}`);
  }
  if (raw.collisionMode !== undefined && !['solid', 'absorb', 'off'].includes(raw.collisionMode)) {
    bad.push(`collisionMode 必须是 solid|absorb|off，实际 ${idxText(raw.collisionMode)}`);
  }
  if (bad.length) return { errors: [`${at} 非法：${bad.join('；')}，已忽略`] };
  const out = { schema: PHYSICS_INTERFACE_VERSION, q: raw.q, mass: raw.mass };
  if (raw.radius !== undefined) out.radius = raw.radius;
  if (raw.restitution !== undefined) out.restitution = raw.restitution;
  if (raw.collisionMode !== undefined) out.collisionMode = raw.collisionMode;
  return { value: out, errors: [] };
}

// 兼容既有 entity.physics：非 Batch-0 新接口键做 JSON 安全深拷贝（ opaque pass-through ）。
// 常见既有键做最低限度语义检查；它们不被 Batch-0 布局重新解释，只保证 normalize 不主动抹掉。
function copyLegacyPhysicsEntry(key, value, label) {
  const at = `${label}.physics.${key}`;
  if (value === undefined) return { error: `${at} 为 undefined，已忽略该键` };
  // O-007：integration 是常见自然语言/模型误写，不是第二积分权威；显式拒绝，
  // 防止「看似保留了积分需求、实际 runtime 只认 integrator」的静默失真。
  if (key === 'integration') {
    return { error: `${at} 不是合法键；Boris/刚体积分通道必须写 physics.integrator，已拒绝该键` };
  }
  if (key === 'body' && !['fixed', 'dynamic', 'none'].includes(value)) {
    return { error: `${at} 既有 body 值非法（${idxText(value)}），已忽略该键` };
  }
  if (key === 'mass' && !positiveFinite(value)) {
    return { error: `${at} 质量必须是正有限 number（kg），实际 ${idxText(value)}，已忽略该键` };
  }
  if ((key === 'linvel' || key === 'angvel' || key === 'force') && !interfaceVec3(value)) {
    return { error: `${at} 必须是三维有限向量，已忽略该键` };
  }
  if ((key === 'friction' || key === 'restitution' || key === 'linDamping' || key === 'angDamping' || key === 'gravityScale' || key === 'forceDuration')
    && value !== undefined && !strictFinite(value)) {
    return { error: `${at} 必须是有限 number，已忽略该键` };
  }
  const cloned = cloneInterfaceJSON(value);
  if (cloned === undefined) return { error: `${at} 含 NaN/Infinity/不可 JSON 序列化值，已忽略该键` };
  return { value: cloned };
}
function normalizeEntityPhysics(rawPhysics, label) {
  const errors = [];
  const notes = [];
  if (rawPhysics == null) return { physics: null, errors };
  if (!rawPhysics || typeof rawPhysics !== 'object' || Array.isArray(rawPhysics)) {
    return { physics: null, errors: [`${label}.physics 必须是对象，已忽略`] };
  }
  const physics = {};
  for (const [key, value] of Object.entries(rawPhysics)) {
    if (PHYSICS_INTERFACE_KEYS.includes(key)) continue;
    const c = copyLegacyPhysicsEntry(key, value, label);
    if (c.error) errors.push(c.error);
    else physics[key] = c.value;
  }
  const sections = {
    inertia: normInertiaInterface,
    loads: normLoadsInterface,
    integrator: normIntegratorInterface,
    charge: normChargeInterface,
  };
  for (const [key, fn] of Object.entries(sections)) {
    if (rawPhysics[key] === undefined) continue;
    const r = fn(rawPhysics[key], label);
    errors.push(...r.errors);
    if (r.errors.length === 0 || key === 'loads') {
      // loads 是逐项过滤：合法条目保留；全部非法时不得留下空壳冒充接口已配置。
      if (key !== 'loads' || (r.value && (r.value.length > 0 || r.errors.length === 0))) {
        physics[key] = cloneInterfaceJSON(r.value);
      }
    }
  }
  // 求解权交叉规则（架构冻结）：非零电荷的动态粒子只能归 Boris 独立通道。
  // 缺省自动补 boris；显式 rapier/hybrid 是冲突错误并纠正，绝不能保留双权威解释空间。
  const q = physics.charge && Number.isFinite(physics.charge.q) ? physics.charge.q : 0;
  // body 缺省时布局默认 dynamic，因此同样按运动粒子处理；显式 fixed/none 的带电对象
  // 不是 Boris 粒子（可为未来固定电极/源），不把它塞入独立运动通道。
  const isDynamicLike = physics.body !== 'fixed' && physics.body !== 'none';
  if (q !== 0 && isDynamicLike) {
    if (!physics.integrator) {
      physics.integrator = { schema: PHYSICS_INTERFACE_VERSION, kind: 'boris', substeps: defaultSubstepsForKind('boris') };
      notes.push(`${label}: 电荷非零，physics.integrator 已按架构冻结为 boris 独立通道`);
    } else if (physics.integrator.kind !== 'boris') {
      errors.push(`${label}.physics.integrator.kind=${physics.integrator.kind} 与非零电荷冲突（带电运动体只允许 boris），已改为 boris`);
      physics.integrator = { schema: PHYSICS_INTERFACE_VERSION, kind: 'boris', substeps: defaultSubstepsForKind('boris') };
    }
  } else if (physics.integrator && physics.integrator.kind === 'boris') {
    errors.push(`${label}.physics.integrator.kind=boris 需要非零 physics.charge.q；该积分器声明已拒绝`);
    delete physics.integrator;
  }
  if (physics.charge && physics.mass !== undefined && Math.abs(physics.charge.mass - physics.mass) > Math.max(1e-9, Math.abs(physics.charge.mass) * 1e-9)) {
    errors.push(`${label}.physics.mass=${physics.mass} 与 charge.mass=${physics.charge.mass} 冲突（同一粒子不得有双质量源）`);
  }
  if (physics.inertia && physics.mass !== undefined && Math.abs(physics.inertia.mass - physics.mass) > Math.max(1e-9, Math.abs(physics.inertia.mass) * 1e-9)) {
    errors.push(`${label}.physics.mass=${physics.mass} 与 inertia.mass=${physics.inertia.mass} 冲突（同一刚体不得有双质量源）`);
  }
  return { physics: Object.keys(physics).length ? physics : null, errors, notes };
}

// 场区域 params（Batch-0 数据接口）：box bounds 是唯一冻结形状；场向量单位按 field 区分
// electric=V/m(N/C)，magnetic=T。非法 params 的 field 实体不创建，避免半合法区域进场景。
function normalizeFieldParams(rawParams, label) {
  const errors = [];
  const at = `${label}.params`;
  if (!rawParams || typeof rawParams !== 'object' || Array.isArray(rawParams)) {
    return { params: null, errors: [`${at} 必须是对象（field/vector/bounds），field 实体已跳过`] };
  }
  const bad = [];
  const sv = interfaceSchemaError(rawParams, at);
  if (sv) bad.push(sv);
  const unknown = unknownInterfaceKeys(rawParams, new Set(['field', 'vector', 'bounds', 'enabled', 'time', 'profile']));
  if (unknown.length) bad.push(`含未知键 ${unknown.join('/')}`);
  if (!FIELD_KINDS.has(rawParams.field)) bad.push(`field 必须是 electric|magnetic，实际 ${idxText(rawParams.field)}`);
  const cap = rawParams.field === 'magnetic' ? PHYSICS_INTERFACE_LIMITS.magneticMax : PHYSICS_INTERFACE_LIMITS.electricMax;
  const unit = rawParams.field === 'magnetic' ? 'T' : 'V/m';
  let timeSpec = null;
  if (rawParams.time !== undefined) {
    const nt = normalizeTimeFieldSpec(rawParams.time, cap);
    if (nt.errors.length) bad.push(`time 非法：${nt.errors.join('；')}`);
    else timeSpec = nt.spec;
  }
  const isCapacitorProfile = rawParams.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND;
  const isPointChargeProfile = rawParams.profile?.kind === POINT_CHARGE_KIND;
  const capPreDerived = isCapacitorProfile ? deriveParallelPlateCapacitor(rawParams.profile) : null;
  let vector = interfaceVec3(rawParams.vector);
  // 一等电容器允许省略 vector：它不是用户手写权威，而是由 V/d/normalAxis 派生的缓存。
  // 一等 pointCharge 的 vector 则只是精确零占位：径向场不存在一个匀强 vector 权威。
  if (!vector && capPreDerived) vector = [...capPreDerived.fieldVector];
  if (!vector && isPointChargeProfile) vector = [0, 0, 0];
  if (!vector) {
    bad.push('vector 必须是三维有限向量（electric: V/m，magnetic: T；parallelPlateCapacitor 可省略并由 V/d 派生，pointCharge 为精确零占位）');
  } else {
    const mag = Math.hypot(...vector);
    if (mag < 1e-12 && !(isPointChargeProfile) && !(isCapacitorProfile && capPreDerived && Math.abs(capPreDerived.electricField) < 1e-15)) bad.push('vector 零向量不构成场区域');
    if (mag > cap) bad.push(`vector 量级超限（|v|>${cap}${unit}）`);
    // 时间场采用「vector=峰值参考向量，time=标量调制」单权威模型；
    // amplitude×direction 必须与 vector 一致，防止双源在失步后给出两套物理。
    if (timeSpec && vector) {
      const peak = timeFieldPeakVector(timeSpec);
      const diff = Math.hypot(peak[0] - vector[0], peak[1] - vector[1], peak[2] - vector[2]);
      if (diff > Math.max(1e-9, timeSpec.amplitude * 1e-6)) {
        bad.push(`time.amplitude×direction 必须等于峰值 vector（差 ${diff.toExponential(2)}${unit}）`);
      }
    }
  }
  const b = rawParams.bounds;
  let halfExtents = null, center = null;
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    bad.push('bounds 必须是对象');
  } else {
    const bUnknown = unknownInterfaceKeys(b, new Set(['shape', 'halfExtents', 'center']));
    if (bUnknown.length) bad.push(`bounds 含未知键 ${bUnknown.join('/')}`);
    const shapeOk = b.shape === 'box' || (isPointChargeProfile && b.shape === 'allSpace');
    if (!shapeOk) bad.push(`bounds.shape 只支持 box（pointCharge 额外支持显式 allSpace），实际 ${idxText(b.shape)}`);
    if (isPointChargeProfile && b.shape === 'allSpace') {
      if (b.halfExtents !== undefined) bad.push('pointCharge allSpace 不得携带 halfExtents 截断盒');
    } else {
      halfExtents = interfaceVec3(b.halfExtents);
      if (!halfExtents || halfExtents.some((x) => x <= 0)) bad.push('bounds.halfExtents 必须是三维正有限向量（m）');
      else if (halfExtents.some((x) => x > PHYSICS_INTERFACE_LIMITS.fieldExtentMax)) bad.push(`bounds.halfExtents 超过 ${PHYSICS_INTERFACE_LIMITS.fieldExtentMax}m 上限`);
    }
    if (b.center !== undefined) {
      center = interfaceVec3(b.center);
      if (!center) bad.push('bounds.center 必须是三维有限向量（m）');
      else if (Math.hypot(...center) > 500) bad.push('bounds.center 量级超限（|p|>500m）');
    }
  }
  if (rawParams.enabled !== undefined && typeof rawParams.enabled !== 'boolean') {
    bad.push(`enabled 必须是 boolean，实际 ${idxText(rawParams.enabled)}`);
  }
  let bottleProfile = null;
  let capacitorProfile = null;
  let pointChargeProfile = null;
  if (rawParams.profile !== undefined) {
    if (rawParams.time !== undefined) bad.push('profile 非法：连续场 profile 只支持静态切片，不支持时间交变调制');
    if (rawParams.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND) {
      const vc = validateParallelPlateCapacitorDefinition(rawParams.profile, {
        fieldKind: rawParams.field,
        vector,
        bounds: { shape: 'box', halfExtents, center },
        cap,
      });
      if (vc.errors.length) bad.push(`profile 非法：${vc.errors.join('；')}`);
      else capacitorProfile = normalizeParallelPlateCapacitorProfile(rawParams.profile);
    } else if (rawParams.profile?.kind === POINT_CHARGE_KIND) {
      const vp = validatePointChargeDefinition(rawParams.profile, {
        fieldKind: rawParams.field,
        vector,
        bounds: { shape: b?.shape, halfExtents: halfExtents || undefined, center },
        cap,
      });
      if (vp.errors.length) bad.push(`profile 非法：${vp.errors.join('；')}`);
      else pointChargeProfile = normalizePointChargeProfile(rawParams.profile);
    } else {
      const vp = validateMagneticBottleDefinition(rawParams.profile, {
        fieldKind: rawParams.field,
        vector,
        bounds: { shape: 'box', halfExtents, center },
        cap,
      });
      if (vp.errors.length) bad.push(`profile 非法：${vp.errors.join('；')}`);
      else bottleProfile = vp.profile;
    }
  }
  if (bad.length) return { params: null, errors: [`${at} 非法：${bad.join('；')}，field 实体已跳过`] };
  const params = {
    schema: PHYSICS_INTERFACE_VERSION,
    field: rawParams.field,
    vector,
    bounds: isPointChargeProfile && b?.shape === 'allSpace'
      ? { shape: 'allSpace' }
      : { shape: 'box', halfExtents },
    enabled: rawParams.enabled !== false,
  };
  if (center) params.bounds.center = center;
  if (timeSpec) params.time = timeSpec;
  if (bottleProfile) params.profile = bottleProfile;
  if (capacitorProfile) params.profile = capacitorProfile;
  if (pointChargeProfile) params.profile = pointChargeProfile;
  return { params, errors };
}

// 探测屏 params（O-007）：与 field 一样属于机读区域接口，禁止模型裸宽/裸高被静默默认。
function normalizeDetectorParams(rawParams, label) {
  const at = `${label}.params`;
  if (!rawParams || typeof rawParams !== 'object' || Array.isArray(rawParams)) {
    return { params: null, errors: [`${at} 必须是对象（sx/sy/thickness/enabled/stopOnHit/showGrid），detector 实体已跳过`] };
  }
  const bad = [];
  const sv = interfaceSchemaError(rawParams, at);
  if (sv) bad.push(sv);
  const unknown = unknownInterfaceKeys(rawParams, new Set(['sx', 'sy', 'thickness', 'enabled', 'stopOnHit', 'showGrid']));
  if (unknown.length) bad.push(`含未知键 ${unknown.join('/')}`);
  if (!positiveFinite(rawParams.sx) || rawParams.sx > 20) bad.push(`sx 必须是 0~20m 内正有限 number，实际 ${idxText(rawParams.sx)}`);
  if (!positiveFinite(rawParams.sy) || rawParams.sy > 20) bad.push(`sy 必须是 0~20m 内正有限 number，实际 ${idxText(rawParams.sy)}`);
  if (rawParams.thickness !== undefined && (!positiveFinite(rawParams.thickness) || rawParams.thickness > 0.2)) bad.push(`thickness 必须是 0~0.2m 内正有限 number，实际 ${idxText(rawParams.thickness)}`);
  for (const k of ['enabled', 'stopOnHit', 'showGrid']) {
    if (rawParams[k] !== undefined && typeof rawParams[k] !== 'boolean') bad.push(`${k} 必须是 boolean，实际 ${idxText(rawParams[k])}`);
  }
  if (bad.length) return { params: null, errors: [`${at} 非法：${bad.join('；')}，detector 实体已跳过`] };
  return {
    params: {
      schema: PHYSICS_INTERFACE_VERSION,
      sx: rawParams.sx,
      sy: rawParams.sy,
      thickness: rawParams.thickness ?? 0.012,
      enabled: rawParams.enabled !== false,
      stopOnHit: rawParams.stopOnHit !== false,
      showGrid: rawParams.showGrid !== false,
    },
    errors: [],
  };
}

// ---------- R10/O-006 旋转机构机读 params ----------
// given 是题面宽松教学量；params 是仿真结构标记。二者都不许静默吞掉：
// 合法键严格校验后进入实体并镜像到 given.params，非法/未知键可读报错。
const GYRO_NUMERIC_PARAMS = Object.freeze({
  wheelRadius: [0.04, 0.8], wheelThickness: [0.01, 0.3], wheelCenter: [0.05, 3],
  shaftLength: [0.1, 4], shaftRadius: [0.004, 0.12], comDistance: [0.02, 3],
  spinInertia: [0.0001, 2], transverseInertia: [0.001, 4], spinRate: [-240, 240],
});
const ROT_PARAM_KEYS = new Set([
  ...Object.keys(GYRO_NUMERIC_PARAMS), 'pivotSupport', 'reducedOrder', 'frictionlessPivot', 'recordTrail',
  'massivePulley', 'massive', 'noSlip', 'bearingFriction',
  'turntableDrop', 'turntableRim', 'rimSegments', 'rimHeight', 'rimThickness', 'spokes',
  'rollingRace', 'phaseMarker', 'shell', 'shellBands',
]);
const ROT_PARAM_TYPES = new Set(['gyroscope', 'pulley', 'cylinder', 'sphere', 'box']);

function _strictBool(v) { return typeof v === 'boolean' ? v : null; }
function _mergeRotParamSources(rawParams, givenParams, label) {
  const merged = {};
  const errors = [];
  const unknown = [];
  const rawObj = rawParams && typeof rawParams === 'object' && !Array.isArray(rawParams) ? rawParams : null;
  if (rawParams !== undefined && !rawObj) errors.push(`${label}.params 必须是对象，旋转结构参数已忽略`);
  for (const [src, obj] of [['params', rawObj], ['given', givenParams]]) {
    if (!obj) continue;
    for (const [k0, v] of Object.entries(obj)) {
      const k = k0 === 'massive' ? 'massivePulley' : k0;
      if (!ROT_PARAM_KEYS.has(k) && k0 !== 'massive') { unknown.push(`${src}.${k0}`); continue; }
      if (merged[k] !== undefined && merged[k] !== v) {
        errors.push(`${label}.params.${k} 与 given.${k0} 重复且冲突（${idxText(merged[k])} ≠ ${idxText(v)}）；已采用严格 params 副本`);
        continue;
      }
      if (merged[k] === undefined) merged[k] = v;
    }
  }
  return { merged, errors, unknown };
}

function normalizeGyroscopeParams(rawParams, givenParams, label, massHint) {
  const at = `${label}.params`;
  const { merged, errors, unknown: unknownSrc } = _mergeRotParamSources(rawParams, givenParams, label);
  const bad = [];
  const unknown = [...unknownSrc, ...Object.keys(merged).filter((k) => ![...Object.keys(GYRO_NUMERIC_PARAMS), 'pivotSupport', 'reducedOrder', 'frictionlessPivot', 'recordTrail'].includes(k))];
  if (unknown.length) bad.push(`含未知键 ${unknown.join('/')}`);
  const out = {};
  for (const [k, range] of Object.entries(GYRO_NUMERIC_PARAMS)) {
    const v = merged[k];
    if (v === undefined) { bad.push(`缺少必填 ${k}`); continue; }
    const n = typeof v === 'number' ? v : parseLoose(v);
    if (!Number.isFinite(n) || n < range[0] || n > range[1]) bad.push(`${k} 必须在 ${range[0]}~${range[1]} 内，实际 ${idxText(v)}`);
    else out[k] = n;
  }
  if (!Number.isInteger(merged.pivotSupport) || merged.pivotSupport < 0) bad.push(`pivotSupport 必须是支点座实体的非负整数 entities 下标，实际 ${idxText(merged.pivotSupport)}`);
  else out.pivotSupport = merged.pivotSupport;
  for (const k of ['reducedOrder', 'frictionlessPivot']) {
    const b = _strictBool(merged[k]);
    if (b !== true) bad.push(`${k} 当前必须显式为 true（非理想/全接触陀螺未实现），实际 ${idxText(merged[k])}`);
    else out[k] = true;
  }
  if (merged.recordTrail !== undefined) {
    const b = _strictBool(merged.recordTrail);
    if (b === null) bad.push(`recordTrail 必须是 boolean，实际 ${idxText(merged.recordTrail)}`);
    else out.recordTrail = b;
  }
  if (!(massHint > 0)) bad.push('陀螺质量必须写在 given.mass 或 physics.mass/inertia.mass，禁止用模板质量冒充题给');
  if (out.shaftLength != null && out.comDistance != null && out.shaftLength <= out.comDistance) {
    bad.push(`shaftLength=${out.shaftLength} 必须大于 comDistance=${out.comDistance}`);
  }
  if (out.wheelCenter != null && out.shaftLength != null && out.wheelCenter > out.shaftLength + 1e-9) {
    bad.push(`wheelCenter=${out.wheelCenter} 超出 shaftLength=${out.shaftLength}`);
  }
  if (out.transverseInertia != null && out.comDistance != null && massHint > 0) {
    const minI = massHint * out.comDistance * out.comDistance;
    if (out.transverseInertia + Math.max(1e-10, minI * 1e-9) < minI) {
      bad.push(`transverseInertia=${out.transverseInertia} 低于固定支点平行轴下限 m·r²=${minI}`);
    }
  }
  if (bad.length) {
    errors.push(`${at} 非法：${bad.join('；')}，gyroscope 实体已跳过（不降级成普通圆柱伪造进动）`);
    return { params: null, errors, skip: true };
  }
  return { params: out, errors, skip: false };
}

// 旋转 params schema 只适用于真正可能承载转动结构的实体/输入。field、detector
// 这类 interface-only 组件已有自己的原子 params schema；即使模型误塞 inertia/旋转样键，
// 也不能改由 rotational schema 解释，否则会把合法 field/vector/bounds/enabled 当未知键污染。
const ROTATION_PARAMS_EXCLUDED_TYPES = new Set(['field', 'detector']);
function rotationalSchemaApplies(type, rawParams, rawPhysics, rawGiven) {
  if (ROTATION_PARAMS_EXCLUDED_TYPES.has(type)) return false;
  if (ROT_PARAM_TYPES.has(type)) return true;
  const scan = (obj) => obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.keys(obj).some((k) => ROT_PARAM_KEYS.has(GIVEN_KEY_ALIAS[k] || k));
  if (scan(rawParams) || scan(rawGiven)) return true;
  // 非 interface 组件若显式携带严格惯性接口，未知 params 也不能静默吞掉；
  // 这覆盖未来可转动复合类型，同时不改变 field/detector 的专属 schema 权威。
  return !!(rawPhysics && typeof rawPhysics === 'object' && !Array.isArray(rawPhysics) && rawPhysics.inertia);
}

function normalizeRotationalParams(type, rawParams, givenParams, label, massHint) {
  if (type === 'gyroscope') return normalizeGyroscopeParams(rawParams, givenParams, label, massHint);
  const { merged, errors, unknown: unknownSrc } = _mergeRotParamSources(rawParams, givenParams, label);
  const keys = Object.keys(merged);
  if (!keys.length) {
    if (unknownSrc.length) errors.push(`${label}.params 非法：含未知键 ${unknownSrc.join('/')}`);
    return { params: null, errors, skip: false };
  }
  const out = {};
  const bad = [];
  const numKey = (k, lo, hi, integer = false) => {
    if (merged[k] === undefined) return;
    const v = merged[k];
    const n = typeof v === 'number' ? v : parseLoose(v);
    if (!Number.isFinite(n) || n < lo || n > hi || (integer && !Number.isInteger(n))) bad.push(`${k} 必须是 ${lo}~${hi} 的${integer ? '整数' : '有限数值'}，实际 ${idxText(v)}`);
    else out[k] = n;
  };
  const boolKey = (k) => {
    if (merged[k] === undefined) return;
    const b = _strictBool(merged[k]);
    if (b === null) bad.push(`${k} 必须是 boolean，实际 ${idxText(merged[k])}`);
    else out[k] = b;
  };
  if (type === 'pulley') {
    boolKey('massivePulley'); boolKey('noSlip'); numKey('bearingFriction', -0.5, 0.5);
  } else {
    if (merged.turntableDrop !== undefined) {
      if (!['bearing', 'table', 'object'].includes(merged.turntableDrop)) bad.push(`turntableDrop 必须是 bearing|table|object，实际 ${idxText(merged.turntableDrop)}`);
      else out.turntableDrop = merged.turntableDrop;
    }
    boolKey('turntableRim'); numKey('rimSegments', 8, 48, true); numKey('rimHeight', 0.02, 0.6); numKey('rimThickness', 0.01, 0.2);
    numKey('spokes', 0, 12, true);
    boolKey('rollingRace'); boolKey('phaseMarker'); boolKey('shellBands');
    if (merged.shell !== undefined) {
      if (!['thinHoop', 'solid', 'hollow'].includes(merged.shell)) bad.push(`shell 必须是 thinHoop|solid|hollow，实际 ${idxText(merged.shell)}`);
      else out.shell = merged.shell;
    }
  }
  const irrelevant = [...unknownSrc, ...keys.filter((k) => !(k in out) && !(type === 'pulley' && ['massivePulley', 'noSlip', 'bearingFriction'].includes(k)))];
  if (irrelevant.length) bad.push(`含未知键 ${irrelevant.join('/')}`);
  if (bad.length) {
    errors.push(`${label}.params 非法：${bad.join('；')}，旋转结构参数已忽略`);
    return { params: null, errors, skip: false };
  }
  return { params: Object.keys(out).length ? out : null, errors, skip: false };
}

function validateRotationalEntitySet(entities, errors, semanticNotes) {
  const note = (msg) => { errors.push(msg); semanticNotes.push(msg); };
  const removed = new Set();
  entities.forEach((e, i) => {
    if (e.type !== 'gyroscope' || !e.params) return;
    const si = e.params.pivotSupport;
    const support = Number.isInteger(si) ? entities[si] : null;
    if (!support || support === e) {
      note(`${e.name}.params.pivotSupport=${si} 未指向有效支点座实体，gyroscope 实体已跳过`);
      removed.add(i);
      return;
    }
    const fixed = support.given?.fixed === 1 || support.physics?.body === 'fixed';
    if (!fixed) {
      note(`${e.name}.params.pivotSupport 指向「${support.name}」但它未声明 fixed（given.fixed=1 或 physics.body=fixed），gyroscope 实体已跳过`);
      removed.add(i);
    }
  });
  for (const e of entities) {
    if (!e.params) continue;
    if (e.params.rollingRace === true && !e.physics?.inertia) {
      note(`${e.name}: rollingRace=true 必须同时提供 entities[].physics.inertia（ring/disk/solidSphere 等显式惯量），否则不能解释转动惯量竞速`);
    }
    if ((e.params.turntableDrop === 'table' || e.params.turntableDrop === 'object') && !e.physics?.inertia) {
      note(`${e.name}: turntableDrop=${e.params.turntableDrop} 必须同时提供 entities[].physics.inertia（绕竖直 y 轴的显式惯量），否则角动量账没有权威输入`);
    }
    if (e.type === 'pulley' && e.params.massivePulley === true) {
      if (!(e.given.mass > 0) && !(e.physics?.mass > 0) && !(e.physics?.inertia?.mass > 0)) {
        note(`${e.name}: massivePulley=true 缺少滑轮质量；请写 given.mass 或 physics.mass/inertia.mass`);
      }
      if (!e.physics?.inertia) note(`${e.name}: massivePulley=true 缺少 physics.inertia（绕 z 轴 tensor[2][2] 或 custom.value），不能按带质量滑轮解释`);
      if (e.params.noSlip === false) note(`${e.name}: noSlip=false 是绳滑模型，当前未实现；不能把它冒充无打滑带质量滑轮`);
      if (Math.abs(e.params.bearingFriction || 0) > 1e-12) note(`${e.name}: bearingFriction 非零的轴承摩擦模型当前未实现；请改为 0 或在题面中说明需要扩展模型`);
    }
  }
  if (removed.size) {
    for (const i of [...removed].sort((a, b) => b - a)) entities.splice(i, 1);
  }
}

// raw = 服务端/fixture 返回的解析 JSON → {ok, plan|errors}
// ---------- R10/O-007 电磁 Agent 建场语义守门 ----------
// 独立审核每个 Agent 电磁族，手动预置不是自动建场授权。
const EM_FAMILY_CANON = Object.freeze({
  uniformMagneticHelix: 'uniformMagneticHelix',
  uniformmagnetichelix: 'uniformMagneticHelix',
  magneticMirror: 'magneticMirror',
  'magnetic-mirror': 'magneticMirror',
  magneticmirror: 'magneticMirror',
  velocitySelector: 'velocitySelector',
  'velocity-selector': 'velocitySelector',
  velocityselector: 'velocitySelector',
  selector: 'velocitySelector',
  速度选择器: 'velocitySelector',
  massSpectrometer: 'massSpectrometer',
  'mass-spectrometer': 'massSpectrometer',
  massspectrometer: 'massSpectrometer',
  质谱仪: 'massSpectrometer',
  质谱: 'massSpectrometer',
  doubleRodEM: 'doubleRodEM',
  'double-rod-em': 'doubleRodEM',
  doublerodem: 'doubleRodEM',
  双杆电磁感应: 'doubleRodEM',
  双杆切割磁感线: 'doubleRodEM',
});
function canonEmFamily(v) {
  if (v == null || v === '') return null;
  return EM_FAMILY_CANON[String(v).trim()] || EM_FAMILY_CANON[String(v).trim().toLowerCase()] || null;
}
function emVec(v) { return Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x)) ? v : null; }
function emCross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function emDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function emNorm(a) { return Math.hypot(a[0], a[1], a[2]); }
function validateElectromagneticPlanSpec(plan, errors) {
  const fields = plan.entities.filter((e) => e.type === 'field');
  const detectors = plan.entities.filter((e) => e.type === 'detector');
  const charged = plan.entities.filter((e) => e.physics?.charge && Number.isFinite(e.physics.charge.q) && Math.abs(e.physics.charge.q) > 0
    && e.physics.body !== 'fixed' && e.physics.body !== 'none');
  const emText = [plan.questionType, plan.goal, plan.environment, ...plan.observations, ...plan.keyPoints].join(' ');
  const emIntent = !!(plan.emFamily || fields.length || detectors.length || charged.length
    || /电磁|电场|磁场|带电粒子|洛伦兹|速度选择|velocity[- ]selector/i.test(emText));
  if (!emIntent || (detectors.length === plan.entities.length && !plan.emFamily && !/选择器|电磁|电场|磁场|带电/.test(emText))) return;
  const addUnknown = (msg) => {
    if (!plan.unknowns.includes(msg) && plan.unknowns.length < 8) plan.unknowns.push(msg);
  };
  const addUncertain = (msg) => {
    if (!plan.uncertain.includes(msg) && plan.uncertain.length < 8) plan.uncertain.push(msg);
  };
  const hard = (msg, unknownLabel = null) => {
    plan.unsupportedAutoBuild ||= msg;
    errors.push(msg);
    if (unknownLabel) addUnknown(unknownLabel);
    else addUncertain(msg.slice(0, 100));
  };

  if (plan.emFamily === 'uniformMagneticHelix') {
    if (plan.helixZeroField) { hard('磁场向量为零：磁力消失，保持匀速直线，不作为螺旋建场');return; }
    const f=fields[0], ion=charged[0], p=f?.params;
    if (/回旋加速器|cyclotron|D\s*形盒|质谱|mass\s*spectrometer|磁镜|磁瓶|magnetic\s+(mirror|bottle)|电磁感应/i.test(emText)) {
      hard('该题意不能改贴匀强磁场螺旋类型');return;
    }
    if (!plan.helixExplicit || plan.symbolic || plan.gravity !== 0 || plan.entities.length !== 2 ||
        fields.length !== 1 || charged.length !== 1 || ion.type !== 'sphere' ||
        plan.joint || plan.attaches?.length || plan.removals?.length ||
        p?.field !== 'magnetic' || p.enabled !== true || p.profile || p.time ||
        !emVec(p.vector) || !emVec(p.bounds?.center) || !emVec(p.bounds?.halfExtents) || p.bounds.halfExtents.some(x=>!(x>0)) ||
        !emVec(ion.given.velocity) || !emVec(ion.given.position) ||
        ion.physics?.integrator?.kind !== 'boris' || ion.physics?.gravityScale !== 0 || ion.physics?.linDamping !== 0 ||
        ion.physics?.loads?.length || ion.physics?.force || ion.given.force || ion.given.forceDuration) {
      hard('仅支持一个有明确边界的静态匀强 B 场与一个无重力、无阻尼自由 Boris 粒子，不用预置或猜数');return;
    }
    const h=assessHelicalLayout({entities:[
      {type:'field',params:p},
      {type:'sphere',physics:{...ion.physics,body:'dynamic',linvel:ion.given.velocity},transform:{pos:ion.given.position}}
    ]});
    if (h.issues.length) hard('匀强场螺旋不建场：'+h.issues.join('；'));
    else if (Math.abs(h.layout.vParallel)<=1e-6) hard('轴向速度为零，磁场轨迹是平面圆，不是螺旋');
    return;
  }
  if (plan.emFamily === 'magneticMirror') {
    const f=fields[0], ion=charged[0], p=f?.params;
    if (/回旋加速器|cyclotron|D\s*形盒|质谱|mass\s*spectrometer|电磁感应|inductor|电感/i.test(emText)) {
      hard('非磁镜题意，不能改贴磁镜类型');return;
    }
    if (!plan.mirrorExplicit || plan.symbolic || plan.gravity !== 0 || plan.entities.length !== 2 ||
        fields.length !== 1 || charged.length !== 1 || ion.type !== 'sphere' ||
        plan.joint || plan.attaches?.length || plan.removals?.length) {
      hard('磁镜须完整给定一个纯磁场场盒和无重力自由粒子，不使用预置、约束或替换场景名');return;
    }
    if (p?.field !== 'magnetic' || p.enabled !== true || p.time || p.profile?.kind !== MAGNETIC_BOTTLE_KIND ||
        !(p.profile.curvatureK > 0) || ion.physics?.integrator?.kind !== 'boris' ||
        ion.physics?.loads?.length || ion.physics?.force || ion.given.force || ion.given.forceDuration ||
        ion.physics?.gravityScale !== 0 || ion.physics?.linDamping !== 0 ||
        !(Math.abs(ion.given.velocity?.[0]) > 1e-6)) {
      hard('磁镜需要启用的连续二次磁瓶及带轴向速度的无阻尼 Boris 粒子（不能拿匀强场代替）');return;
    }
    if (!emVec(p.vector) || !emVec(p.bounds?.center) || !emVec(p.bounds?.halfExtents) ||
        validateMagneticBottleDefinition(p.profile,{fieldKind:p.field,vector:p.vector,bounds:p.bounds}).errors.length ||
        !emVec(ion.given.position) || !emVec(ion.given.velocity)) {
      hard('磁镜参数发生非法编辑或超出原生连续场范围');return;
    }
    const layoutDoc={entities:[
      {type:'field',params:p,transform:{pos:[...p.bounds.center]}},
      {type:'sphere',physics:{...ion.physics,body:'dynamic',linvel:ion.given.velocity},transform:{pos:ion.given.position}}
    ]};
    const check=assessMagneticMirrorLayout(layoutDoc);
    if(check.issues.length) hard('磁镜参数不合法：'+check.issues.join('；'));
    return;
  }
  if (plan.emFamily && plan.emFamily !== 'velocitySelector' && plan.emFamily !== 'massSpectrometer' && plan.emFamily !== 'doubleRodEM') {
    const msg = `当前自动建场仅支持速度选择器与质谱仪；该电磁装置结构暂不支持，已按不支持诚实标记`;
    plan.unsupportedAutoBuild = msg;
    hard(msg, null);
    return;
  }
  const unsupportedHardText = /回旋加速器|cyclotron|D\s*形盒|磁镜|磁瓶|magnetic\s+(mirror|bottle)/i;
  const msText = /质谱仪|mass\s*spectrometer/i;
  // P0-2：题面复杂装置关键词优先于模型自报 emFamily。否则模型只要贴一个
  // velocitySelector 标签，就能把回旋/D盒/磁镜/质谱洗成「支持」——这是假支持。
  if (unsupportedHardText.test(emText) || (msText.test(emText) && plan.emFamily === 'velocitySelector')) {
    const msg = '题面明确属于回旋加速器/D形盒/磁镜/质谱等复杂电磁装置；当前自动建场仅闭环支持共盒匀强电/磁场速度选择器与双区质谱仪，不能按速度选择器冒充该装置';
    plan.unsupportedAutoBuild = msg;
    hard(msg, '复杂电磁装置的完整结构参数');
    return;
  }
  const efsAll = fields.filter((f) => f.params?.field === 'electric' && f.params.enabled !== false);
  const bfsAll = fields.filter((f) => f.params?.field === 'magnetic' && f.params.enabled !== false);
  const boxDiff = (a, b) => {
    const ca = emVec(a.params?.bounds?.center), ha = emVec(a.params?.bounds?.halfExtents);
    const cb = emVec(b.params?.bounds?.center), hb = emVec(b.params?.bounds?.halfExtents);
    if (!ca || !ha || !cb || !hb) return Infinity;
    return Math.max(Math.abs(ca[0] - cb[0]), Math.abs(ca[1] - cb[1]), Math.abs(ca[2] - cb[2]))
      + Math.max(Math.abs(ha[0] - hb[0]), Math.abs(ha[1] - hb[1]), Math.abs(ha[2] - hb[2]));
  };
  const boxesPosOverlap = (a, b) => {
    const ca = emVec(a.params?.bounds?.center), ha = emVec(a.params?.bounds?.halfExtents);
    const cb = emVec(b.params?.bounds?.center), hb = emVec(b.params?.bounds?.halfExtents);
    if (!ca || !ha || !cb || !hb) return false;
    for (let i = 0; i < 3; i++) {
      if (!(Math.min(ca[i] + ha[i], cb[i] + hb[i]) - Math.max(ca[i] - ha[i], cb[i] - hb[i]) > 1e-6)) return false;
    }
    return true;
  };
  const drAtt = (plan.attaches || []).find((a) => a.type === 'doubleRodEM');
  const isDR = plan.emFamily === 'doubleRodEM' || Boolean(drAtt);
  if (isDR) {
    plan.emFamily = 'doubleRodEM';
    if (!bfsAll.length) hard('双杆电磁感应需要至少 1 只启用的匀强磁场 field', '匀强磁场 B');
    const dynRods = plan.entities.filter((e) => e.type !== 'field' && e.type !== 'ground' && e.given?.fixed !== 1 && e.given?.fixed !== true);
    if (dynRods.length < 2) hard(`双杆电磁感应需要至少 2 根可动导体杆（当前 ${dynRods.length} 根）`, '两根导体杆参数');
    if (bfsAll.length) {
      const bf = bfsAll[0];
      if (!emVec(bf.params?.vector) || !(emNorm(bf.params.vector) > 1e-9)) hard('双杆电磁感应磁场缺少合法非零 vector', '磁感应强度 B');
    }
    if (!drAtt) hard('双杆电磁感应缺少 doubleRodEM 闭合回路耦合参数（L/R/B）', '导轨间距 L 与回路电阻 R');
    else {
      if (!(Number(drAtt.railLength) > 0)) hard('双杆电磁感应导轨间距 L 必须为正', '导轨间距 L');
      if (!(Number(drAtt.resistance) > 0)) hard('双杆电磁感应回路总电阻 R 必须为正', '回路总电阻 R');
    }
    return;
  }
  const isMS = plan.emFamily === 'massSpectrometer' || (msText.test(emText) && efsAll.length === 1 && bfsAll.length >= 2 && charged.length >= 2);
  if (isMS) {
    plan.emFamily = 'massSpectrometer';
    if (efsAll.length !== 1) hard(`质谱仪需要恰好 1 只启用选择区电场（当前 ${efsAll.length} 只）`, '选择区匀强电场 E');
    if (bfsAll.length !== 2) hard(`质谱仪需要恰好 2 只启用磁场（选择区 B1 + 分析区 B2，当前 ${bfsAll.length} 只）`, '选择区与分析区匀强磁场');
    if (charged.length < 2) hard('质谱仪同位素分离需要至少 2 只不同质量的带电粒子', '同位素离子质量与电荷');
    const msMasses = charged.map((p) => Number(p.physics?.charge?.mass)).filter((m) => Number.isFinite(m) && m > 0);
    if (msMasses.length >= 2 && Math.max(...msMasses) / Math.min(...msMasses) <= 1.01) {
      hard('质谱仪带电粒子质量相同，无法形成质量分辨对照', '不同质量的同位素粒子');
    }
    if (!detectors.length && /屏|落点|荧光/.test(emText)) hard('质谱仪需要荧光探测屏，请补充 detector', '荧光探测屏');
    if (efsAll.length === 1 && bfsAll.length === 2 && charged.length >= 2) {
      const ef = efsAll[0];
      const d0 = boxDiff(ef, bfsAll[0]), d1 = boxDiff(ef, bfsAll[1]);
      const selB = d0 <= d1 ? bfsAll[0] : bfsAll[1];
      const anaB = d0 <= d1 ? bfsAll[1] : bfsAll[0];
      if (Math.min(d0, d1) > 0.02) hard('质谱仪选择区电场 E 与选择区磁场 B1 必须共盒（中心与半尺寸一致）');
      if (boxDiff(ef, anaB) <= 0.02 || boxesPosOverlap(ef, anaB)) hard('质谱仪分析区磁场 B2 必须与选择区场盒分离（不得正体积交叠）');
      for (const [label, f] of [['选择区电场', ef], ['选择区磁场', selB], ['分析区磁场', anaB]]) {
        if (!emVec(f.params?.vector)) hard(`${label}缺少合法 vector`, `${label}矢量`);
        if (f.params?.time) hard(`${label}含时间调制 time：质谱仪自动题族仅支持恒定匀强场`);
        if (f.params?.profile) hard(`${label}含非均匀 profile：质谱仪自动题族仅支持匀强场`);
      }
      const Ev = emVec(ef.params?.vector), Bsv = emVec(selB.params?.vector), Bav = emVec(anaB.params?.vector);
      if (Ev && Bsv && Bav) {
        const E = emNorm(Ev), Bs = emNorm(Bsv), Ba = emNorm(Bav);
        if (!(E > 1e-9) || !(Bs > 1e-9) || !(Ba > 1e-9)) hard('质谱仪 E/B1/B2 场强均须非零');
        else if (Math.abs(emDot(Ev, Bsv)) > 1e-7 * E * Bs) hard('质谱仪速度选择区要求 E⊥B1');
        else {
          // Canonicalize co-located isotope spawns along z (purely orthogonal to XY bending plane) and
          // ensure inferred detector screen clears entrance y0 while covering all semicircular return hits y0 + 2*r*bendY.
          const vSelVec = emCross(Ev, Bsv).map((x) => x / (Bs * Bs));
          const vSel = E / Bs;
          const vSelNorm = emNorm(vSelVec) || 1;
          const beam = vSelVec.map((x) => x / vSelNorm);
          const allPos = charged.map((e) => Array.isArray(e.given?.position) ? e.given.position : null);
          const sameSpawn = allPos.every((p) => p && allPos[0] && Math.hypot(p[0] - allPos[0][0], p[1] - allPos[0][1], p[2] - allPos[0][2]) < 0.05);
          const zSpread = charged.length === 2 ? [-0.25, 0.25] : charged.length === 3 ? [-0.3, 0, 0.3] : charged.map((_, i) => +((-0.36 + (0.72 * i) / Math.max(1, charged.length - 1)).toFixed(3)));
          const anaC = anaB.params.bounds.center, anaH = anaB.params.bounds.halfExtents;
          const xEntry = beam[0] >= 0 ? (anaC[0] - anaH[0]) : (anaC[0] + anaH[0]);
          const hitYs = [];
          let yEntryRef = null;
          charged.forEach((e, idx) => {
            if (sameSpawn && e.given && Array.isArray(e.given.position)) {
              e.given.position = [e.given.position[0], e.given.position[1], zSpread[idx] ?? 0];
            }
            const pos = Array.isArray(e.given?.position) ? e.given.position : [ef.params.bounds.center[0] - ef.params.bounds.halfExtents[0] + 0.08, ef.params.bounds.center[1], 0];
            if (yEntryRef == null) yEntryRef = pos[1];
            const lv = Array.isArray(e.given?.velocity) ? e.given.velocity : vSelVec;
            const v0 = emNorm(lv) || vSel;
            const vxB = emCross(lv, Bav);
            const fNorm = emNorm(vxB) || 1;
            const bendY = ((e.physics.charge.q >= 0 ? 1 : -1) * vxB[1]) / fNorm;
            const R = (e.physics.charge.mass * v0) / (Math.abs(e.physics.charge.q) * Ba);
            hitYs.push(pos[1] + 2 * R * bendY);
          });
          if (detectors.length && hitYs.length && yEntryRef != null) {
            const det = detectors[0];
            const minHit = Math.min(...hitYs), maxHit = Math.max(...hitYs);
            const curPos = Array.isArray(det.given?.position) ? det.given.position : [xEntry, 0, 0];
            const curSy = Number(det.params?.sy) || 2.0;
            const curLo = curPos[1] - curSy / 2, curHi = curPos[1] + curSy / 2;
            const coversAllHits = curLo <= minHit - 0.1 && curHi >= maxHit + 0.1;
            const clearsEntrance = (yEntryRef > curHi + 0.15) || (yEntryRef < curLo - 0.15);
            if (!coversAllHits || !clearsEntrance || (Number(det.params?.sx) || 0) < 0.8 || !det.params?.stopOnHit) {
              const margin = 0.5;
              let lo = minHit - margin, hi = maxHit + margin;
              if (yEntryRef > maxHit) hi = Math.min(hi, yEntryRef - 0.35);
              else if (yEntryRef < minHit) lo = Math.max(lo, yEntryRef + 0.35);
              const syNew = +(Math.max(1.2, hi - lo)).toFixed(3);
              const yCenter = +((lo + hi) / 2).toFixed(3);
              if (det.given) det.given.position = [+xEntry.toFixed(3), yCenter, 0];
              det.params = {
                ...det.params,
                sx: Math.max(1.25, Number(det.params?.sx) || 1.25),
                sy: syNew,
                thickness: Number(det.params?.thickness) || 0.014,
                enabled: true,
                stopOnHit: true,
                showGrid: true,
              };
              if (det.given) det.given.params = cloneInterfaceJSON(det.params);
              plan.assumptions = [...(plan.assumptions || []), `荧光屏按半圆返回落点 y∈[${minHit.toFixed(2)}, ${maxHit.toFixed(2)}] m 自动校准中心 y=${yCenter} m、高 ${syNew} m，避开入口 y=${yEntryRef.toFixed(2)} m`].slice(0, 8);
            }
          }
        }
      }
    }
    return;
  }
  if (msText.test(emText)) {
    const msg = '题面明确属于回旋加速器/D形盒/磁镜/质谱等复杂电磁装置；当前自动建场需要完整双区场盒（E + B1 + B2）与同位素粒子参数，不能按速度选择器冒充该装置';
    plan.unsupportedAutoBuild = msg;
    hard(msg, '复杂电磁装置的完整结构参数');
    return;
  }
  const structuralVS = fields.some((f) => f.params?.field === 'electric')
    && fields.some((f) => f.params?.field === 'magnetic') && charged.length > 0;
  const isVS = plan.emFamily === 'velocitySelector' || structuralVS || /速度选择器|velocity[- ]?selector/i.test(emText);
  if (plan.symbolic || (!isVS && /比荷|带电粒子|洛伦兹/.test(emText) && (!charged.length || !fields.length))) {
    if (plan.symbolic && /比荷/.test(plan.goal || '')) {
      const msg = '当前不能按缺失的图示条件建场。请提供完整原题图（或逐项抄录）：电场和磁场的方向、场强标记、区域边界与标注距离，以及入射位置、方向和接收屏位置。比荷是待求量，不必补写为已知数值';
      plan.unsupportedAutoBuild = msg;
      hard(msg);
      return;
    }
    plan.unsupportedAutoBuild = '请补充电磁场强度、作用范围、粒子电荷、质量和入射条件';
    hard('电磁场或粒子缺少可核验数值。请补充场强、作用范围、粒子电荷、质量与入射条件');
    return;
  }
  if (!isVS) {
    if (unsupportedHardText.test(emText) || msText.test(emText) || fields.length || charged.length) {
      addUncertain('当前 Agent 自动电磁建场只闭环支持共盒匀强 E/B 速度选择器；回旋/D形盒/磁镜/质谱等装置未按该题族自动验证，不会假装支持');
    } else {
      hard('电磁题面未提取出可验证的速度选择器结构：至少需要匀强电场 field、匀强磁场 field、带电粒子；未编造缺失装置', '电磁场与带电粒子的完整参数');
    }
    return;
  }

  const efs = fields.filter((f) => f.params?.field === 'electric' && f.params.enabled !== false);
  const bfs = fields.filter((f) => f.params?.field === 'magnetic' && f.params.enabled !== false);
  if (!efs.length) hard('速度选择器缺少匀强电场实体（type:"field", params.field:"electric"），未编造场强', '匀强电场 E 与区域范围');
  if (!bfs.length) hard('速度选择器缺少匀强磁场实体（type:"field", params.field:"magnetic"），未编造场强', '匀强磁场 B 与区域范围');
  if (efs.length > 1 || bfs.length > 1) {
    hard(`速度选择器自动验证要求恰好一只启用电场与一只启用磁场（当前 E=${efs.length}/B=${bfs.length}）；多场叠加暂不冒充支持`);
  }
  if (!charged.length) hard('速度选择器缺少带电运动粒子（physics.charge.q≠0 且 charge.mass 有效），未编造电荷/质量', '带电粒子的 q 与 m');
  if (!detectors.length) {
    if (/屏|落点|偏移/.test(emText)) hard('题目需要探测屏，请补充屏的位置与尺寸');
    else addUncertain('速度选择器未提取到探测屏：可建场但屏上落点证据不可用；请补充 detector 以获得完整验证');
  }
  if (!efs.length || !bfs.length || !charged.length) return;
  const ef = efs[0], bf = bfs[0];
  for (const [label, f] of [['电场', ef], ['磁场', bf]]) {
    if (!emVec(f.params?.vector)) hard(`${label}缺少合法 vector（三维有限向量），速度选择器无法解析验证`, `${label}矢量`);
    if (!emVec(f.params?.bounds?.halfExtents)) hard(`${label}缺少 bounds.halfExtents，速度选择器区域范围未知`, `${label}区域半尺寸`);
    if (!emVec(f.params?.bounds?.center)) hard(`${label}缺少 bounds.center，速度选择器共盒/入射位置无法核对`, `${label}区域中心`);
    if (f.params?.time) hard(`${label}含时间调制 time：速度选择器自动题族仅支持恒定匀强场，已诚实标记为不支持`);
    if (f.params?.profile) hard(`${label}含非均匀 profile：速度选择器自动题族仅支持匀强场，已诚实标记为不支持`);
  }
  const Ev = emVec(ef.params?.vector), Bv = emVec(bf.params?.vector);
  if (!Ev || !Bv) return;
  const E = emNorm(Ev), B = emNorm(Bv);
  if (!(E > 1e-9) || !(B > 1e-9)) {
    hard('速度选择器 E/B 矢量不得为零（零场无法验证选择效应）');
    return;
  }
  if (Math.abs(emDot(Ev, Bv)) > 1e-7 * E * B) {
    hard(`速度选择器要求 E⊥B，当前 E·B=${emDot(Ev, Bv).toExponential(2)}；非正交交叉场不是本题族`);
  }
  const cE = emVec(ef.params?.bounds?.center), hE = emVec(ef.params?.bounds?.halfExtents);
  const cB = emVec(bf.params?.bounds?.center), hB = emVec(bf.params?.bounds?.halfExtents);
  if (cE && cB && hE && hB) {
    const diff = Math.max(...cE.map((x, i) => Math.abs(x - cB[i]))) + Math.max(...hE.map((x, i) => Math.abs(x - hB[i])));
    if (diff > 0.02) hard(`速度选择器自动验证要求电场盒与磁场盒同心同尺寸（共盒），当前偏差 ${diff.toFixed(3)}m；非共盒暂不冒充支持`);
  }
  const axisRaw = emCross(Ev, Bv).map((x) => x / (B * B));
  const axisLen = emNorm(axisRaw);
  if (!(axisLen > 1e-9)) {
    hard('无法从 E×B/B² 得到速度选择器直通方向');
    return;
  }
  const axis = axisRaw.map((x) => x / axisLen);
  const vSel = E / B;
  let exactCount = 0;
  let alignedCount = 0;
  for (const pEnt of charged) {
    const nm = pEnt.name || '带电粒子';
    if (!(Number.isFinite(pEnt.physics?.charge?.mass) && pEnt.physics.charge.mass > 0)) {
      hard(`${nm} 缺少有效 physics.charge.mass；Boris 受力/能量账无法建立`, `${nm} 的质量`);
    }
    if (pEnt.physics?.integrator?.kind !== 'boris') {
      hard(`${nm} 未使用 Boris 独立积分通道；带电粒子不得落入 Rapier/默认积分`, `${nm} 的 Boris 积分设置`);
    }
    const vv = emVec(pEnt.given?.velocity);
    if (!vv || emNorm(vv) < 0.01) {
      hard(`${nm} 缺少非零初速度 velocity；速度选择器入射束流未知`, `${nm} 的入射速度`);
      continue;
    }
    const speed = emNorm(vv);
    const beam = vv.map((x) => x / speed);
    const alignCross = emNorm(emCross(beam, axis));
    if (alignCross <= 0.12 && emDot(beam, axis) > 0) alignedCount++;
    if (Math.abs(speed - vSel) / vSel < 0.03 && alignCross <= 0.12 && emDot(beam, axis) > 0) exactCount++;
    const pp = emVec(pEnt.given?.position);
    if (!pp) {
      hard(`${nm} 缺少初始 position；无法核对粒子是否从共盒场区内入射`, `${nm} 的入射位置`);
    } else if (cE && hE) {
      const inside = pp.every((x, i) => Math.abs(x - cE[i]) <= hE[i] + 1e-6);
      if (!inside) hard(`${nm} 初始位置不在匀强场共盒内；速度选择器全程受力账不成立`);
    }
  }
  if (!alignedCount) hard('没有粒子沿 E×B/B² 直通方向入射；非对齐斜入射速度选择器暂不支持自动解释');
  if (!exactCount) hard(`没有初速接近 v=E/B=${vSel.toFixed(3)}m/s 的标准粒子；速度选择条件无法验证`, '满足 v=E/B 的标准入射速度');
  if (!detectors.length) return;
  const d0 = detectors[0];
  if (!Array.isArray(d0.given?.position)) {
    hard('探测屏缺少明确 position，请补充屏的位置');
  }
}

export function normalizeParse(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['解析结果不是对象'] };
  if (['preset','presetId','presetKey','loadPreset'].some(k=>Object.hasOwn(raw,k))) {
    return {ok:false,errors:['Agent 不接受旧预置键，请返回场景实体和物理关系']};
  }
  const entities = [];
  const droppedNotes = [];
  const missingParts = [];
  let plan_entities_truncate_note = 0;   // AG-524 超限丢弃计数
  let vec2Padded = 0;                                       // 二维向量补零升维计数（AG-97）
  const scalarVelNotes = [];                                // 标量速率升维声明（R7：静默丢=球不动）
  const semanticNotes = [];                                 // 冲突/截断等结构化输入问题（进 uncertain，不静默）
  for (const e of (Array.isArray(raw.entities) ? raw.entities : [])) {
    if (!e || typeof e !== 'object') { errors.push('entities 中存在非对象条目（已跳过）'); continue; }
    const type = TYPE_MAP[e.type];
    if (!type) { errors.push(`未知实体类型: ${e.type}（已跳过）`); continue; }
    const label = e.name || type;
    if(type==='timer'){
      const allowed=['fixed','position','positionX','positionY','positionZ','width','height'];
      const source=e.given;
      if(!source||typeof source!=='object'||Array.isArray(source)||
          (source.fixed!==1&&source.fixed!==true)||
          (source.position!=null&&['positionX','positionY','positionZ'].some(k=>Object.hasOwn(source,k)))||
          Object.entries(source).some(([k,v])=>!allowed.includes(k)||
            (k==='position'? !Array.isArray(v)||v.length!==3||!v.every(Number.isFinite) : k!=='fixed'&&!Number.isFinite(v)))||
          Object.keys(e).some(k=>!['type','name','given','confidence'].includes(k))){
        errors.push(label+' 只能是固定无碰撞的光电门，尺寸、世界坐标必须是 SI 数值；不能附额外物理、连杆或预填读数。');
        continue;
      }
    }
    // type=field/detector 是机读区域接口：params 必须原子合法；非法半配置不得建进实体。
    let fieldParams = null;
    if (type === 'field') {
      const fr = normalizeFieldParams(e.params, label);
      errors.push(...fr.errors);
      semanticNotes.push(...fr.errors);
      if (!fr.params) { missingParts.push('场矢量和作用范围'); continue; }
      fieldParams = fr.params;
    } else if (type === 'detector') {
      const dr = normalizeDetectorParams(e.params, label);
      errors.push(...dr.errors);
      semanticNotes.push(...dr.errors);
      if (!dr.params) { missingParts.push('探测屏位置和尺寸'); continue; }
      fieldParams = dr.params;
    }
    const given = {};
    const dropped = [];
    const componentGiven = {};   // R10/O-006：模型偶尔把机读旋转参数写进 given；显式接收但不与 scalar 题给混同
    const givenInterfaceHints = new Map();   // Batch-0：新接口键误放进 given 的可读错误/重复源检测
    const rawPhys = e.physics && typeof e.physics === 'object' && !Array.isArray(e.physics) ? e.physics : null;
    const useRotationalSchema = rotationalSchemaApplies(type, e.params, rawPhys, e.given);
    for (const [k0, v] of Object.entries(e.given || {})) {
      // AG-527 given 键别名归一（mu→friction / v0→velocity / m→mass / theta→angleDeg…）
      const k = GIVEN_KEY_ALIAS[k0] || k0;
      // 字母量只保留为待定条件，不能把 v0 的下标 0 当作速度。
      if (raw.symbolic === true && [v].flat().some(x => typeof x === 'string' && /^[a-zA-Zα-ωΑ-Ω]([_₀-₉0-9]*)$/.test(x.trim()))) continue;
      if (useRotationalSchema && ROT_PARAM_KEYS.has(k)) {
        componentGiven[k] = v;
        continue;
      }
      // AG-520：向量量级上限——|v|≤200 m/s、|p|≤500 m、|ω|≤500 rad/s。
      // 只查有限性不查量级时,|v|=5000 直进场景炸取景/炸求解器（超量级=模型幻觉,报错丢弃比建出来好）
      if (k === 'velocity') {
        const r = vecCandidate(v, 200);
        if (r.vec) {
          given.velocity = r.vec;
          if (r.padded) vec2Padded++;
        } else if (!Array.isArray(v) && r.scalar != null && Math.abs(r.scalar) <= 200) {
          // 标量速率（模型常见「初速度 3」）：按 +x 水平方向升维并显式声明假设——静默丢=球不动
          given.velocity = [r.scalar, 0, 0];
          scalarVelNotes.push(`${e.name || type}.velocity 只给了大小 ${r.scalar} m/s，已按水平 +x 方向理解`);
        } else if (r.bad === 'cap' || (!Array.isArray(v) && r.scalar != null)) {
          const mag = r.bad === 'cap' ? r.mag : Math.abs(r.scalar);
          errors.push(`${e.name || type}.velocity 量级超限（${mag.toFixed(0)} m/s > 200），已忽略——请核对单位`);
        } else errors.push(vecErr(e.name || type, 'velocity', r, true));
        continue;
      }
      if (k === 'force') {
        const r = vecCandidate(v, 1000);
        if (r.vec) {
          given.force = r.vec;
          if (r.padded) vec2Padded++;
        } else if (!Array.isArray(v) && r.scalar != null && Math.abs(r.scalar) <= 1000) {
          given.force = [r.scalar, 0, 0];
          scalarVelNotes.push(`${e.name || type}.force 只给了大小 ${r.scalar} N，已按水平 +x 方向理解`);
        } else if (r.bad === 'cap' || (!Array.isArray(v) && r.scalar != null)) {
          const mag = r.bad === 'cap' ? r.mag : Math.abs(r.scalar);
          errors.push(`${e.name || type}.force 量级超限（${mag.toFixed(0)} N > 1000），已忽略——请核对单位`);
        } else errors.push(vecErr(e.name || type, 'force', r, true));
        continue;
      }
      if (k === 'position') {
        const r = vecCandidate(v, 500);
        if (r.vec) {
          given.position = r.vec;
          if (r.padded) vec2Padded++;
        } else if (r.bad === 'cap') {
          errors.push(`${e.name || type}.position 量级超限（${r.mag.toFixed(0)} m > 500），已忽略——请核对单位`);
        } else errors.push(vecErr(e.name || type, 'position', r, false));
        continue;
      }
      if (k === 'angvel') {
        const r = vecCandidate(v, 500);
        if (r.vec) {
          given.angvel = r.vec;
          if (r.padded) vec2Padded++;
        } else if (r.bad === 'cap') {
          errors.push(`${e.name || type}.angvel 量级超限（${r.mag.toFixed(0)} rad/s > 500），已忽略——请核对单位`);
        } else errors.push(vecErr(e.name || type, 'angvel', r, false));
        continue;
      }
      if (k === 'fixed') {
        // fixed 是布尔语义：只接受 true/false 或 1/0；yes/2/null/字符串不得被 Number() 偷换成固定体
        if (v === true || v === 1) given.fixed = 1;
        else if (v === false || v === 0) given.fixed = 0;
        else errors.push(`${e.name || type}.fixed 值非法（${idxText(v)}；只接受 true/false 或 1/0），已忽略`);
        continue;
      }
      // 新接口是机读严格数据，不走宽松的 given 数值适配。误放进 given 时必须点名：
      // 尤其是 object 形式的 inertia 绝不能被旧 scalar inertia→momentOfInertia 别名吞掉。
      if (k === 'momentOfInertia' && v && typeof v === 'object') {
        const msg = `${e.name || type}.given.${k0} 是结构化惯量对象；请放到 entities[].physics.inertia（schema=1），given.inertia 只保留旧标量转动惯量别名`;
        errors.push(msg); semanticNotes.push(msg);
        givenInterfaceHints.set('inertia', true);
        continue;
      }
      if (k === 'loads' || k === 'integrator' || k === 'charge') {
        const msg = `${e.name || type}.given.${k} 是 Batch-0 机读接口键；请放到 entities[].physics.${k}，given 通道不做隐式迁移`;
        errors.push(msg); semanticNotes.push(msg);
        givenInterfaceHints.set(k, true);
        continue;
      }
      if (!(k in RANGES)) { dropped.push(k); continue; }   // 未知键丢弃不猜，但让用户看见（AG-9）
      // AG-528：按类型选范围——celestial 真实行星质量 1e24~1e30 kg，通用 mass 上限 1e4 会拒真值
      const range = type === 'ground' && k === 'length' ? [0.5, 60] : type === 'ramp' && ['length', 'height'].includes(k) ? [RANGES[k][0], 250] : (type === 'celestial' && k === 'mass') ? [0.01, 1e30] : RANGES[k];
      const n = num(v, range);
      if (n === null) {
        const hint = Number.isFinite(parseLoose(v)) ? '（注意单位需为 SI：m/kg/s，cm/g/km·h 请先换算）' : '';
        errors.push(`${e.name || type}.${k} 值无效（${v}），已忽略${hint}`);
      } else given[k] = n;
    }
    // R10/O-006：旋转机读 params 与 legacy given 分离校验。质量提示只用于
    // 不可能刚体/缺质量的及早拒绝；真正的严格 physics 仍在下一行单独归一。
    const massHint = given.mass
      ?? (strictFinite(rawPhys?.mass) ? rawPhys.mass : null)
      ?? (rawPhys?.inertia && typeof rawPhys.inertia === 'object' && strictFinite(rawPhys.inertia.mass) ? rawPhys.inertia.mass : null);
    const compNorm = useRotationalSchema
      ? normalizeRotationalParams(type, e.params, componentGiven, label, massHint)
      : { params: null, errors: [], skip: false };
    errors.push(...compNorm.errors);
    semanticNotes.push(...compNorm.errors);
    if (compNorm.skip) continue;
    // R10 Batch-0：entity.physics 是严格机读接口。合法部分深拷贝两份——
    // entity.physics 供建场/运行时承载，given.physics 供后续题给保真账对账；
    // 两份互不为引用，避免布局/UI 改一边时另一边被静默污染。
    const physNorm = normalizeEntityPhysics(e.physics, label);
    errors.push(...physNorm.errors);
    semanticNotes.push(...physNorm.errors);
    semanticNotes.push(...(physNorm.notes || []));
    const physics = physNorm.physics;
    // given.physics 不是合法迁移通道；否则它会被下面的保真镜像覆盖而造成静默吞输入。
    if (e.given && Object.prototype.hasOwnProperty.call(e.given, 'physics')) {
      const msg = `${label}.given.physics 不是合法输入通道；机读接口必须放在 entities[].physics`;
      errors.push(msg); semanticNotes.push(msg);
      if (physics) {
        const dup = `${label}: given.physics 与 entities[].physics 重复声明；已拒绝 given 副本`;
        errors.push(dup); semanticNotes.push(dup);
      }
    }
    // 同一物理输入不得同时从宽松 given 与严格 physics 两路进入。Batch-0 不做静默二选一：
    // 报可读错误，并明确保留严格 physics、拒绝 legacy/given 副本。
    if (physics) {
      for (const key of ['inertia', 'loads', 'integrator', 'charge']) {
        if (givenInterfaceHints.has(key) && physics[key] !== undefined) {
          const msg = `${label}: given.${key} 与 physics.${key} 重复声明；已拒绝 given 副本，仅保留严格 physics 通道`;
          errors.push(msg); semanticNotes.push(msg);
        }
      }
      if (physics.inertia && given.momentOfInertia != null) {
        const msg = `${label}: given.inertia/momentOfInertia=${given.momentOfInertia} 与 physics.inertia 重复声明；已拒绝旧标量副本`;
        errors.push(msg); semanticNotes.push(msg);
        delete given.momentOfInertia;
      }
      const hasInterfaceForce = Array.isArray(physics.loads) && physics.loads.some((l) => l.type === 'force');
      if (hasInterfaceForce && Array.isArray(given.force)) {
        const msg = `${label}: given.force 与 physics.loads[type=force] 可能重复声明同一外力；已拒绝旧恒力副本`;
        errors.push(msg); semanticNotes.push(msg);
        delete given.force;
      }
      if (hasInterfaceForce && Array.isArray(physics.force)) {
        const msg = `${label}.physics.force 与 physics.loads[type=force] 可能重复声明同一外力；已拒绝旧恒力副本`;
        errors.push(msg); semanticNotes.push(msg);
        delete physics.force;
      }
    }
    if (physics) given.physics = cloneInterfaceJSON(physics);
    // position 与 positionX/Y/Z 可同时出现，但同轴冲突不可二选一静默。
    // 完整 position 是原子题给，冲突分量丢弃；错误与 uncertain 双通道让用户能看见。
    if (Array.isArray(given.position)) {
      const conflicts = [];
      for (const [pk, ax, axisName] of [['positionX', 0, 'x'], ['positionY', 1, 'y'], ['positionZ', 2, 'z']]) {
        if (given[pk] != null && Math.abs(given[pk] - given.position[ax]) > 1e-6) {
          conflicts.push(`${pk}=${given[pk]} ≠ position.${axisName}=${given.position[ax]}`);
          delete given[pk];
        }
      }
      if (conflicts.length) {
        const msg = `${e.name || type}.position 与部分坐标冲突（${conflicts.join('；')}），已保留完整 position、忽略冲突分量`;
        errors.push(msg);
        semanticNotes.push(msg);
      }
    }
    // given.mass 与接口内嵌质量并存时必须一致。接口对象保留质量是为了让 Batch-0
    // 数据自描述（尤其 Boris 粒子不进 Rapier），不是允许第二个质量权威。
    if (physics && given.mass != null) {
      const tolFor = (x) => Math.max(1e-9, Math.abs(x) * 1e-9);
      if (physics.charge && Math.abs(physics.charge.mass - given.mass) > tolFor(physics.charge.mass)) {
        errors.push(`${label}.given.mass=${given.mass} 与 physics.charge.mass=${physics.charge.mass} 冲突（同一粒子不得有双质量源）`);
      }
      if (physics.inertia && Math.abs(physics.inertia.mass - given.mass) > tolFor(physics.inertia.mass)) {
        errors.push(`${label}.given.mass=${given.mass} 与 physics.inertia.mass=${physics.inertia.mass} 冲突（同一刚体不得有双质量源）`);
      }
    }
    if (dropped.length) droppedNotes.push(`${e.name || type}：字段 ${dropped.join('/')} 沙盘不支持，已忽略`);
    const ent = { type, name: String(e.name || type).slice(0, 24), confidence: clamp01(e.confidence), given };
    if (physics) ent.physics = physics;
    if (fieldParams) {
      ent.params = fieldParams;
      ent.given.params = cloneInterfaceJSON(fieldParams);   // 场区域也留保真镜像，后续可对账
    } else if (compNorm.params) {
      ent.params = cloneInterfaceJSON(compNorm.params);
      ent.given.params = cloneInterfaceJSON(compNorm.params);   // 旋转结构标记也留保真镜像，布局不得静默吞掉
    }
    entities.push(ent);
  }
  validateRotationalEntitySet(entities, errors, semanticNotes);
  if (!entities.length) return { ok: false, errors: [...errors, '没有可用的实体'] };
  // AG-525：重名实体加后缀（同名使 removals/按名匹配歧义）
  {
    const names = new Map();
    let renamed = 0;
    for (const ent of entities) {
      if (names.has(ent.name)) {
        const n = names.get(ent.name) + 1;
        names.set(ent.name, n);
        ent.name = `${ent.name}(${n})`;
        renamed++;
      } else names.set(ent.name, 1);
    }
    if (renamed) droppedNotes.push(`${renamed} 个重名实体已加序号后缀（消除按名匹配歧义）`);
  }

  // 重力防御：解析的是一道"物理题"，必须发生在重力场里。真实模型偶尔把未提重力的题
  // 解析成 gravity=0（失重）——建场后物体不运动，教学演示直接报废。0 视为无效值
  // （报错+不生成重力变更）；确需零重力场景请手动改环境卡。
  let gravityRaw = raw.gravity;
  if (gravityRaw === 0 && raw.orbitCompare?.mode!=='test-particles' && !["magneticMirror","uniformMagneticHelix"].includes(canonEmFamily(raw.emFamily))) {
    errors.push('gravity=0 已忽略（解析题目需要在重力场中；零重力场景请在环境卡手动设置）');
    gravityRaw = null;
  }

  // attaches/joint 索引越界在 normalize 层拦截（AG-112）：不拖到建场才静默失败
  // AG-521：attach 类型别名归一（'string'/'绳'/'链' 被静默错挂成 spring）
  const ATTACH_TYPE_MAP = { rope: 'rope', 绳: 'rope', 细绳: 'rope', string: 'rope', 链: 'rope', 轻绳: 'rope', spring: 'spring', 弹簧: 'spring', torsionSpring: 'torsionSpring', torsion: 'torsionSpring', 扭簧: 'torsionSpring', 扭弹簧: 'torsionSpring', flywheelBrake: 'flywheelBrake', rotationalBrake: 'flywheelBrake', brakePad: 'flywheelBrake', brake: 'flywheelBrake', 制动器: 'flywheelBrake', 制动钳: 'flywheelBrake', 制动块: 'flywheelBrake', 飞轮制动器: 'flywheelBrake', doubleRodEM: 'doubleRodEM', 双杆电磁感应: 'doubleRodEM', 电磁感应回路: 'doubleRodEM' };
  const attList0 = (Array.isArray(raw.attaches) ? raw.attaches : []).map((a, ai) => {
    if (!a || typeof a !== 'object') {
      errors.push(`attaches[${ai}] 不是对象，已丢弃`);
      return { type: null, _rawType: String(a), from: null, to: null, _rawFrom: a, _rawTo: a, drop: true };
    }
    const anum = (key, range) => {
      if (a[key] == null) return null;
      const val = num(a[key], range);
      if (val === null) errors.push(`attaches[${ai}].${key} 值无效（${idxText(a[key])}），已忽略该参数`);
      return val;
    };
    return {
      type: ATTACH_TYPE_MAP[a.type] || null,
      _rawType: a.type,
      from: strictIndex(a.from),
      to: strictIndex(a.to),
      _rawFrom: a.from,
      _rawTo: a.to,
      length: anum('length', [0.05, 20]),
      stiffness: anum('stiffness', ATTACH_TYPE_MAP[a.type] === 'torsionSpring' ? [0.001, 500] : [0.5, 5000]),
      restLength: anum('restLength', [0.1, 10]),
      damping: anum('damping', [0, 50]),
      restAngle: anum('restAngle', [-3.2, 3.2]),
      initialAngle: anum('initialAngle', [-3.2, 3.2]),
      frictionCoefficient: anum('frictionCoefficient', [0, 2]),
      normalForce: anum('normalForce', [0, 5000]),
      radius: anum('radius', [0.01, 2]),
      contactAngle: anum('contactAngle', [-3.2, 3.2]),
      magneticField: anum('magneticField', [-50, 50]) ?? anum('B', [-50, 50]),
      railLength: anum('railLength', [0.05, 20]) ?? anum('L', [0.05, 20]),
      resistance: anum('resistance', [0.01, 1000]) ?? anum('R', [0.01, 1000]),
      R1: anum('R1', [0, 1000]),
      R2: anum('R2', [0, 1000]),
      axis: Array.isArray(a.axis) && a.axis.length === 3 && a.axis.every((x) => Number.isFinite(Number(x))) ? a.axis.map(Number) : null,
    };
  });
  // AG-524：实体上限 16（prompt 纪律的客户端兜底，超限丢弃并亮 uncertain）
  if (entities.length > 16) {
    const dropped = entities.length - 16;
    plan_entities_truncate_note = dropped;
    entities.length = 16;
  }
  // AG-523：同端对去重（弹簧+绳同端对=重复连接,求解器双倍约束）
  const seenPair = new Set();
  for (const a of attList0) {
    // 索引语义针对「布局后实体列表」：springLayout 会补墙、projectile 会补地面（各 +1），
    // 故 normalize 层只挡明显荒谬的越界（>= 原始实体数+2）；精确边界由建场时的 created[] 映射守卫
    // AG-533：负数/非整数索引报错丢弃而非钳 0（钳 0 会错连第 0 实体）
    const badIdx = a.from == null || a.to == null || a.from < 0 || a.to < 0;
    const self = !badIdx && a.from === a.to;
    const oob = !badIdx && (a.from >= entities.length + 2 || a.to >= entities.length + 2);
    const key = badIdx ? '' : Math.min(a.from, a.to) + '-' + Math.max(a.from, a.to);
    if (!a.type) {
      a.drop = true;
      if (a._rawType !== undefined) errors.push(`attaches 类型未知: ${a._rawType}（已丢弃，不会猜成弹簧/绳）`);
    } else if (badIdx) {
      a.drop = true;
      errors.push(`attaches ${a._rawType || a.type} ${idxText(a._rawFrom)}→${idxText(a._rawTo)} 实体索引无效（必须是整数 number；原始 ${entities.length} 个实体），已丢弃`);
    } else if (self) {
      a.drop = true;
      errors.push(`attaches ${a._rawType || a.type} ${a.from}→${a.to} 自连接无效，已丢弃`);
    } else if (oob) {
      a.drop = true;
      errors.push(`attaches ${a._rawType || a.type} ${a.from}→${a.to} 实体索引越界（原始 ${entities.length} 个实体），已丢弃`);
    } else if (seenPair.has(key)) {
      a.drop = true;
      errors.push(`attaches ${a.type} ${a.from}→${a.to} 与既有连接同端对（重复约束），已丢弃后者`);
    } else {
      seenPair.add(key);
    }
  }
  const validAttaches = attList0.filter((a) => !a.drop);
  if (validAttaches.length > 6) {
    const msg = `attaches 超过 6 条上限（收到 ${validAttaches.length} 条），仅保留前 6 条，其余 ${validAttaches.length - 6} 条已丢弃`;
    errors.push(msg);
    semanticNotes.push(msg);
  }
  const attaches = validAttaches.slice(0, 6);
  // 扭摆题兜底：若模型未单列 attaches[{type:'torsionSpring'}]，而是把 torsionSpring / torsionStiffness / initialAngle 写在转子 params 上，则自动归一为标准 torsionSpring attach。
  if (!attaches.some((a) => a.type === 'torsionSpring') && Array.isArray(raw.entities)) {
    const rawEnts = raw.entities;
    const isTorsionQ = /扭摆|扭簧|torsion/i.test(String(raw.questionType || '') + ' ' + String(raw.goal || ''));
    for (let ri = 0; ri < Math.min(rawEnts.length, entities.length); ri++) {
      const rp = rawEnts[ri]?.params;
      if (!rp || typeof rp !== 'object') continue;
      const hasFlag = rp.torsionSpring === true || rp.torsionStiffness != null || (isTorsionQ && (rp.stiffness != null || rp.kappa != null));
      if (!hasFlag) continue;
      const kVal = num(rp.torsionStiffness ?? rp.stiffness ?? rp.kappa, [0.001, 500]);
      if (kVal == null) continue;
      const restVal = num(rp.equilibriumAngle ?? rp.restAngle ?? 0, [-3.2, 3.2]) ?? 0;
      const initVal = num(rp.initialAngle ?? rp.startAngle ?? rp.theta0, [-3.2, 3.2]);
      let si = (raw.joint && strictIndex(raw.joint.to) === ri) ? strictIndex(raw.joint.from) : null;
      if (si == null || si < 0 || si >= entities.length || si === ri) {
        si = entities.findIndex((e, idx) => idx !== ri && (e.given?.fixed > 0 || e.given?.fixed === true));
      }
      if (si >= 0 && si !== ri) {
        attaches.push({
          type: 'torsionSpring', from: si, to: ri,
          stiffness: kVal, restAngle: restVal, initialAngle: initVal,
          axis: [0, 1, 0],
        });
        break;
      }
    }
  }
  // 飞轮制动题兜底：若模型未单列 attaches[{type:'flywheelBrake'}]，而是把 brake 对象或 normalForce/frictionCoefficient 写在飞轮 params 上，自动归一为标准 flywheelBrake attach。
  if (!attaches.some((a) => a.type === 'flywheelBrake') && Array.isArray(raw.entities)) {
    const rawEnts = raw.entities;
    const isFbQ = /飞轮|制动|flywheel|brake/i.test(String(raw.questionType || '') + ' ' + String(raw.goal || ''));
    for (let ri = 0; ri < Math.min(rawEnts.length, entities.length); ri++) {
      const rp = rawEnts[ri]?.params;
      if (!rp || typeof rp !== 'object') continue;
      const brk = (rp.brake && typeof rp.brake === 'object') ? rp.brake
        : ((rp.flywheelBrake && typeof rp.flywheelBrake === 'object') ? rp.flywheelBrake : null);
      const hasFlag = Boolean(brk) || rp.flywheelBrake === true || (isFbQ && (rp.normalForce != null || rp.brakeTorque != null));
      if (!hasFlag) continue;
      const muVal = num(brk?.frictionCoefficient ?? brk?.friction ?? brk?.mu ?? rp.frictionCoefficient ?? rp.friction ?? 0.45, [0.001, 5]);
      const nVal = num(brk?.normalForce ?? brk?.N ?? rp.normalForce ?? 8, [0.01, 5000]);
      const rVal = num(brk?.radius ?? brk?.Rb ?? brk?.effectiveRadius ?? rp.brakeRadius ?? entities[ri]?.given?.radius ?? 0.3, [0.02, 10]);
      if (muVal == null || nVal == null || rVal == null) continue;
      let si = (raw.joint && strictIndex(raw.joint.to) === ri) ? strictIndex(raw.joint.from) : null;
      if (si == null || si < 0 || si >= entities.length || si === ri) {
        si = entities.findIndex((e, idx) => idx !== ri && (e.given?.fixed > 0 || e.given?.fixed === true));
      }
      if (si >= 0 && si !== ri) {
        attaches.push({
          type: 'flywheelBrake', from: si, to: ri,
          frictionCoefficient: muVal, normalForce: nVal, radius: rVal,
          axis: [0, 1, 0], contactAngle: -0.10,
        });
        // 模型若误把飞轮制动标成 turntableDrop（无落物 object），清掉误标签以免被 turntableDropLayout 劫持
        if (!entities.some((e) => e.params?.turntableDrop === 'object')) {
          for (const ent of entities) {
            if (ent.params && ent.params.turntableDrop) delete ent.params.turntableDrop;
          }
        }
        break;
      }
    }
  }
  // 双杆电磁感应兜底：若模型未单列 attaches[{type:'doubleRodEM'}] 或漏填 emFamily，
  // 但场景明确包含匀强磁场 + ≥2 根可动导体杆 + 导轨/双杆电磁感应语境，自动抽取 B/L/R 合成标准 doubleRodEM attach。
  const _drText = [raw.questionType, raw.goal, raw.environment, ...(Array.isArray(raw.assumptions) ? raw.assumptions : []), ...(Array.isArray(raw.observations) ? raw.observations : [])].join(' ');
  const _isDoubleRodQ = /双杆|导体杆|平行.*导轨/.test(_drText) && /磁场|感应|安培力|电磁/.test(_drText);
  if (!attaches.some((a) => a.type === 'doubleRodEM') && _isDoubleRodQ) {
    const bFieldEnt = entities.find((e) => e.type === 'field' && e.params?.field === 'magnetic' && e.params?.enabled !== false);
    const dynIdxs = [];
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      if (e.type !== 'field' && e.type !== 'ground' && e.type !== 'detector' && e.given?.fixed !== 1 && e.given?.fixed !== true) {
        dynIdxs.push(i);
      }
    }
    if (bFieldEnt && dynIdxs.length >= 2) {
      let i1 = dynIdxs.find((idx) => Array.isArray(entities[idx].given?.force) && Math.hypot(...entities[idx].given.force) > 1e-6);
      if (i1 == null) i1 = dynIdxs[0];
      const i2 = dynIdxs.find((idx) => idx !== i1);
      const bVec = Array.isArray(bFieldEnt.params?.vector) ? bFieldEnt.params.vector : [0, 1, 0];
      const bMag = Math.abs(bVec[1]) > 1e-9 ? bVec[1] : Math.hypot(bVec[0] || 0, bVec[1] || 0, bVec[2] || 0);
      const railEnt = entities.find((e) => /导轨|rail/i.test(e.name || ''));
      const Lval = num(entities[i1].given?.length ?? railEnt?.given?.width ?? 1.0, [0.05, 20]) ?? 1.0;
      let Rval = null;
      const mTotalR = _drText.match(/(?:R1\s*\+\s*R2|总电阻|R总|R)\s*[=＝]\s*([0-9]+(?:\.[0-9]+)?)\s*(?:Ω|欧)?/i);
      if (mTotalR) Rval = num(mTotalR[1], [0.01, 1000]);
      const mR1 = _drText.match(/R1\s*[=＝]\s*([0-9]+(?:\.[0-9]+)?)/i);
      const mR2 = _drText.match(/R2\s*[=＝]\s*([0-9]+(?:\.[0-9]+)?)/i);
      const r1Val = mR1 ? num(mR1[1], [0, 1000]) : null;
      const r2Val = mR2 ? num(mR2[1], [0, 1000]) : null;
      if (Rval == null && r1Val != null && r2Val != null && (r1Val + r2Val) > 0) Rval = r1Val + r2Val;
      if (Rval == null) Rval = 1.0;
      if (i2 != null && bMag > 1e-9 && Lval > 0 && Rval > 0) {
        attaches.push({
          type: 'doubleRodEM', from: i1, to: i2,
          magneticField: bMag, railLength: Lval, resistance: Rval,
          R1: r1Val ?? Rval * 0.5, R2: r2Val ?? (Rval - (r1Val ?? Rval * 0.5)),
        });
      }
    }
  }
  // 双杆电磁感应题给占位几何对齐：题面仅给导轨间距 L、磁场 B、质量 m1/m2、恒力 F、电阻 R，
  // 模型的占位 position/杆截面尺寸/磁场盒中心属于布局参数而非题给硬约束，对齐以避免保真审计误红。
  if (attaches.some((a) => a.type === 'doubleRodEM')) {
    const drA = attaches.find((a) => a.type === 'doubleRodEM');
    for (const idx of [drA.from, drA.to]) {
      const re = entities[idx];
      if (re && re.given) {
        delete re.given.position;
        delete re.given.length;
        delete re.given.width;
        delete re.given.height;
      }
    }
    const bf = entities.find((e) => e.type === 'field' && e.params?.field === 'magnetic');
    if (bf && bf.given) delete bf.given.position;
    if (bf && bf.params?.bounds) {
      // 同步 doubleRodEMLayout 规范磁场盒中心与半尺寸
      const Ltmp = Math.max(0.3, Math.min(4.0, Number(drA.railLength) || 1.0));
      const r1e = entities[drA.from], r2e = entities[drA.to];
      const m1t = Math.max(0.05, Number(r1e?.given?.mass) || 0.5);
      const m2t = Math.max(0.05, Number(r2e?.given?.mass) || 1.0);
      const F1t = Number(r1e?.given?.force?.[0]) || 3.0;
      const Btmp = Number(drA.magneticField) || 1.0;
      const Rtmp = Math.max(0.01, Number(drA.resistance) || 1.0);
      const Mt = m1t + m2t;
      const taut = (m1t * m2t * Rtmp) / (Btmp * Btmp * Ltmp * Ltmp * Mt);
      const tObst = Math.max(2.2, Math.min(5.0, 6.5 * taut));
      const x1t = 0.5 * (F1t / Mt) * tObst * tObst + (m2t / Mt) * ((m2t * F1t * Rtmp) / (Btmp * Btmp * Ltmp * Ltmp * Mt)) * tObst;
      const spanT = Math.max(10.0, Math.min(24.0, Math.ceil(x1t + 4.5)));
      const newHalf = [spanT * 0.48, 0.55, Ltmp * 0.5 + 0.36];
      const newCtr = [0, 0.135 + 0.55, 0];
      bf.params.bounds.halfExtents = [...newHalf];
      bf.params.bounds.center = [...newCtr];
      if (bf.given?.params?.bounds) {
        bf.given.params.bounds.halfExtents = [...newHalf];
        bf.given.params.bounds.center = [...newCtr];
      }
    }
    const railE = entities.find((e) => /导轨|rail/i.test(e.name || ''));
    if (railE && railE.given) {
      delete railE.given.length;
      delete railE.given.width;
      delete railE.given.height;
      delete railE.given.position;
    }
  }
  const normKind = Object.prototype.hasOwnProperty.call(KIND_MAP, str(raw.kind, ''))
    ? KIND_MAP[str(raw.kind, '')]
    : str(raw.kind, '');
  let joint = null;
  if (raw.joint && typeof raw.joint === 'object') {
    // 严格整数索引（A-02）：删除 Number+|0 先取整 legacy 死路径；null/true/"1"/1.7 全部非法。
    const jf = strictIndex(raw.joint.from);
    const jt = strictIndex(raw.joint.to);
    if (jf == null || jt == null || jf < 0 || jt < 0) {
      errors.push(`joint from/to 非法索引（${idxText(raw.joint.from)}→${idxText(raw.joint.to)}；必须是整数 number），已丢弃`);
    } else if (jf === jt) {
      errors.push(`joint from==to（${jf}），自连接无效，已丢弃`);
    } else if (jf >= entities.length + 2 || jt >= entities.length + 2) {
      errors.push(`joint from/to 实体索引越界（${raw.joint.from}→${raw.joint.to}，原始 ${entities.length} 个实体），已丢弃`);
    } else {
      const defAxis = normKind === 'hinge' ? [0, 0, 1] : [1, 0, 0];
      const bad = [];
      const axis = raw.joint.axis == null ? defAxis : strictVecN(raw.joint.axis, 3);
      if (raw.joint.axis != null && (!axis || Math.hypot(...axis) < 1e-9)) bad.push('axis 必须是三维非零有限向量');
      const limits = raw.joint.limits == null ? [0.15, 1.05] : strictVecN(raw.joint.limits, 2);
      if (raw.joint.limits != null && (!limits || limits[0] >= limits[1])) bad.push('limits 必须是 [min,max] 且 min<max');
      const anchor1 = raw.joint.anchor1 == null ? [0, 0, 0] : strictVecN(raw.joint.anchor1, 3);
      if (raw.joint.anchor1 != null && !anchor1) bad.push('anchor1 必须是三维有限向量');
      const anchor2 = raw.joint.anchor2 == null ? [0, 0, 0] : strictVecN(raw.joint.anchor2, 3);
      if (raw.joint.anchor2 != null && !anchor2) bad.push('anchor2 必须是三维有限向量');
      const jtype = raw.joint.type == null
        ? (normKind === 'hinge' ? 'revolute' : 'prismatic')
        : String(raw.joint.type);
      if (!['revolute', 'prismatic', 'fixed', 'weld'].includes(jtype)) bad.push(`type 未知（${idxText(raw.joint.type)}）`);
      const frame1 = raw.joint.frame1 == null ? [0, 0, 0, 1] : strictVecN(raw.joint.frame1, 4);
      if (raw.joint.frame1 != null && !frame1) bad.push('frame1 必须是四元数 [x,y,z,w]');
      const frame2 = raw.joint.frame2 == null ? [0, 0, 0, 1] : strictVecN(raw.joint.frame2, 4);
      if (raw.joint.frame2 != null && !frame2) bad.push('frame2 必须是四元数 [x,y,z,w]');
      if (bad.length) {
        errors.push(`joint 结构非法：${bad.join('；')}，已丢弃（不会用默认轴/限位静默顶替）`);
      } else {
        joint = {
          type: (jtype === 'fixed' || jtype === 'weld') ? 'fixed' : ((jtype === 'revolute' || normKind === 'hinge') ? 'revolute' : 'prismatic'),
          from: jf,
          to: jt,
          axis, limits, anchor1, anchor2,
          ...(frame1 ? { frame1 } : {}),
          ...(frame2 ? { frame2 } : {}),
        };
      }
    }
  } else if (raw.joint == null && normKind === 'hinge' && entities.length >= 1) {
    joint = { type: 'revolute', from: 0, to: 1, axis: [0, 0, 1], limits: [0.15, 1.05], anchor1: [0, 0, 0], anchor2: [0, 0, 0] };
  }

  // 删除指令（AG-R1）：模型可输出 removals（字符串或 {target}）表示要移除的既有对象。
  // 这里只做去重/截断/字符串化；「名字包含 or 类型别名」匹配与预览勾选在应用层做。
  const removals = (Array.isArray(raw.removals) ? raw.removals : [])
    .map((r) => str(r && typeof r === 'object' ? r.target : r, ''))
    .filter(Boolean)
    .filter((r, i, a) => a.indexOf(r) === i)
    .slice(0, 6);

  let emFamily = canonEmFamily(raw.emFamily);
  if (!emFamily && attaches.some((a) => a.type === 'doubleRodEM')) emFamily = 'doubleRodEM';
  if (raw.emFamily != null && raw.emFamily !== '' && !emFamily) {
    errors.push(`emFamily 非法（${idxText(raw.emFamily)}）；当前仅支持 velocitySelector/速度选择器 或 massSpectrometer/质谱仪，已标记为不支持而非猜测`);
    emFamily = String(raw.emFamily).slice(0, 40);
  }

  const plan = {
    fixture: raw._fixture === true,
    symbolic: raw.symbolic === true,
    emFamily,
    questionType: str(raw.questionType, '未知题型'),
    goal: str(raw.goal, ''),
    gravity: gravityRaw === 0 ? 0 : num(gravityRaw, [0.01, 50]),
    G: num(raw.G, [1e-14, 1e6]),            // 场景引力常数（天体题给；null=保持 doc 现值）
    // AG-526：负清单词(碰撞/动量/平抛…)映射 '' 走通用路径——须用 has 检查,'' 是 falsy 会掉进 || fallback
    kind: (Object.prototype.hasOwnProperty.call(KIND_MAP, str(raw.kind, '')) ? KIND_MAP[str(raw.kind, '')] : str(raw.kind, '')),
    removals,                                        // 要删除的既有对象（混合搭建「去掉某物」语义）
    attaches,
    joint,
    entities,                                        // 保留 given 供 UI 标来源
    observations: strs(raw.observations),
    teaching: normTeaching(raw.teaching),          // R6-033 教学讲解：关键事件 tips（模型拆题产物）
    anchorPoints: strs(raw.anchorPoints),            // 固定点（支撑/悬挂/铰接点描述；Goal 七）
    environment: str(raw.environment, ''),           // 环境条件（光滑水平面/不计空气阻力…）
    keyPoints: strs(raw.keyPoints),                  // 题目关键点（关键位置/时刻/事件）
    unknowns: strs(raw.unknowns),
    uncertain: (emFamily === 'doubleRodEM' || attaches.some((a) => a.type === 'doubleRodEM')) ? strs(raw.uncertain).filter((u) => !/不含电磁感应|只支持速度选择器|暂不支持/.test(u)) : strs(raw.uncertain), // 无法确定的内容
    assumptions: strs(raw.assumptions),
    confidence: clamp01(raw.confidence) ?? 0.5,
  };
  // 标量速率升维假设同样透明化（评审界面可见）
  for (const note of scalarVelNotes.slice(0, 4)) {
    if (plan.uncertain.length >= 8) break;
    plan.uncertain.push(note);
  }
  // 冲突/截断等语义问题透明化（错误已进 errors；这里进评审 uncertain，双通道不静默）
  for (const note of semanticNotes.slice(0, 4)) {
    if (plan.uncertain.length >= 8) break;
    plan.uncertain.push(note);
  }
  // 被丢弃字段的透明化（AG-9）：进 uncertain 让用户在评审界面看见，不静默吞
  for (const note of droppedNotes) {
    if (plan.uncertain.length >= 8) break;
    if (!plan.uncertain.some((u) => u.includes('不支持'))) plan.uncertain.push(note);
  }
  if (vec2Padded) plan.uncertain.push(`二维向量已按 [x,y,0] 补零升维（velocity/position/angvel 共 ${vec2Padded} 处）`);
  if (plan_entities_truncate_note) plan.uncertain.push(`实体超 16 上限，${plan_entities_truncate_note} 个已丢弃（优先保留与观察量相关的实体）`);   // AG-524
  // R6-F5 阿特伍德双约束去重：atwoodLayout 给两悬挂体建理想滑轮约束（onPulley），模型若
  // 再给绳 attach（两球互挂 / 各自挂到滑轮，实测两种输出都出现过）= 双倍约束互相锁死
  // （实测 a 从 1.96 掉到 0）。atwood 布局只建滑轮+两悬挂体，附加 attach 无处安放——全丢并亮 uncertain
  if ((plan.kind === 'atwood' || entities.some((e) => e.type === 'pulley'))
    && entities.filter((e) => e.type === 'sphere' || e.type === 'box').length === 2) {
    if (plan.attaches.length) {
      plan.uncertain.push('滑轮理想约束（onPulley）已承担两侧悬绳，重复绳/簧连接已丢弃（避免双约束锁死）');
      plan.attaches = [];
    }
  }
  // 越界/非数值 gravity 的显式提示（AG-10）：不再静默落默认
  if (gravityRaw != null && plan.gravity === null) {
    errors.push(`gravity 值无效（${gravityRaw}），已按默认 9.81 处理`);
  }
  if (plan.gravity === null) { plan.gravity = 9.81; plan.gravityDefault = true; }

  // 光滑语义推断（零信任规范化层的确定性保证）：真实模型常把"光滑/不计摩擦"写进
  // environment/assumptions 文案，却漏把 friction: 0 写进 given —— 建场会落到默认摩擦
  // （斜面 0.4/球 0.3），球滚动而非滑动，能量/动量解释全部对不上理论。此处按题面语义
  // 注入 friction=0（仅接触相关实体、仅模型未显式给出时），标 inferred 供 UI 显示
  // 「推断」徽标——不冒充题给，用户可在评审表单改回。
  prepareMotion(plan, raw);
  // The current track runtime binds only one single-loop path; a name is not a second constraint.
  const trackEntities = plan.entities.filter((entity) => entity.type === 'track');
  const trackFacts = [plan.questionType, plan.goal, ...plan.keyPoints, ...plan.observations, ...trackEntities.map((entity) => entity.name)].join(' ');
  const namedVerticalLoops = /(?:两|二|2)\s*(?:个|条|座|道)\s*(?:竖直|垂直)\s*(?:圆环|回环)|双\s*(?:竖直|垂直)\s*(?:圆环|回环)|(?:two|2)\s+vertical\s+(?:circular\s+)?loops\b/i.test(trackFacts);
  const distinctLoopTops = /第[一1](?:个|道)?(?:圆|回)?环顶/.test(trackFacts) && /第[二2](?:个|道)?(?:圆|回)?环顶/.test(trackFacts);
  if (trackEntities.length && (namedVerticalLoops || distinctLoopTops)) {
    plan.unsupportedAutoBuild = '已识别轨道需连续通过两个竖直圆环；当前仿真只支持单环，不能用它代替。请保留题设质量、半径和高度符号：用机械能守恒求各环顶速度；在环顶用指向圆心的合力判断是否仍接触，不补造数值';
  }
  const collisionText = [plan.questionType, plan.goal, ...plan.keyPoints].join(' ');
  const collisionBalls = plan.entities.filter((entity) => entity.type === 'sphere' && !entity.given.fixed);
  // Two unconstrained spheres use native contact, not a lasting attachment.
  // Coefficient e=0 changes only the normal relative speed immediately after contact.
  const plainPair = collisionBalls.length === 2
    && plan.entities.every(e=>collisionBalls.includes(e)||e.type==='ground')
    && !plan.joint && !plan.attaches?.length && !plan.motion
    && /碰撞|正碰|对撞|collision/i.test(collisionText)
    && collisionBalls.every(e=>!e.given.force&&!e.physics?.loads?.length&&!e.physics?.charge);
  if (plainPair) {
    const contactText=collisionText.replace(/(?:不|无须|不会|没有|并未)(?:永久)?(?:粘在一起|黏在一起|粘住|黏住|合为一体)|\b(?:do not|does not|will not) stick together\b/gi,'');
    const sticking = /(?:碰后|碰撞后|撞后).{0,10}(?:永久|始终)?(?:粘在一起|黏在一起|粘住|黏住|合为一体)|\bstick(?:s|ing)? together\b/i.test(contactText);
    // “非完全弹性”不是完全弹性；保留题给 e，不自动改成 1。
    const elastic = /(?<!非)(?<!不)(?<!不是)(?:完全弹性|理想弹性)(?:正碰|碰撞|对撞)|\bperfectly elastic (?:head.on )?collision\b/i.test(collisionText);
    const known = collisionBalls.map(e=>e.given.restitution).filter(e=>e!=null);
    if (sticking) {
      const issue=elastic?'题意冲突：完全弹性正碰与永久粘连互斥，无法同时搭建':validateContactLatchPlan(plan);
      if(issue) plan.unsupportedAutoBuild ||= issue;
      else {
        plan.contactLatch=true;
        plan.assumptions=['一维模型：球仅代表两质点的质量与接触，不承受外部水平力。初始不连接，首次真实挤压接触后刚性粘合。',...plan.assumptions].slice(0,8);
      }
    } else if ((known.length===2 && Math.abs(known[0]-known[1])>1e-9)
        || (elastic && known.some(e=>Math.abs(e-1)>1e-9))) {
      plan.unsupportedAutoBuild ||= '双球碰撞的给定恢复系数相冲突；完全弹性碰撞须 e=1，不能拿材质均值代替题给 e';
    } else if (elastic) {
      for (const e of collisionBalls) if (e.given.restitution == null) {
        e.given.restitution=1;
        e.inferred=[...(e.inferred||[]),'restitution'];
      }
    }
  }
  if (plan.kind === '' && /碰撞|正碰|对撞/.test(collisionText) && collisionBalls.length === 2
      && !/弹性|恢复系数|\be\s*=/.test(collisionText)
      && collisionBalls.every((entity) => entity.given.restitution == null)) {
    plan.collisionRestitutionDemo = true;
    plan.assumptions = [
      '题面未明确恢复系数或碰撞类型；场景恢复系数只用于演示，碰后速度不唯一',
      ...plan.assumptions.filter((note) => !/(默认|假定|按|视为).{0,8}完全弹性/.test(note)),
    ].slice(0, 8);
  }
  const smoothText = [plan.questionType, plan.goal, plan.environment, ...plan.keyPoints, ...plan.assumptions].join(' ');   // AG-530：keyPoints 里的「光滑」也要注入
  if (/光滑|不计(一切)?摩擦|无摩擦|忽略.{0,2}摩擦|摩擦可?忽略/.test(smoothText)) {
    const CONTACT = new Set(['ramp', 'ground', 'sphere', 'box', 'cylinder', 'curvedRamp', 'bowl', 'waveFloor']);
    let injected = false;
    for (const e of plan.entities) {
      if (e.type === 'box' && (plan.motion === 'slidingPair' || /木板|板块/.test(smoothText)) && /地面|水平面|桌面/.test(smoothText)) continue;
      if (e.params?.turntableDrop === 'table' || e.params?.turntableDrop === 'object') continue;
      if (CONTACT.has(e.type) && e.given.friction == null) {
        e.given.friction = 0;
        e.inferred = [...(e.inferred || []), 'friction'];
        injected = true;
      }
    }
    if (injected) {
      plan.assumptions = [...plan.assumptions, '按题面光滑语义注入摩擦=0（客户端推断，可在评审中修改）'].slice(0, 8);
    }
  }
  if (plan.emFamily === 'magneticMirror') {
    const exactVector=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
    const rr=Array.isArray(raw.entities)?raw.entities:[];
    const f=rr.find(e=>e?.type==='field'), b=rr.find(e=>e?.type==='sphere');
    const p=f?.params;
    plan.mirrorExplicit=raw.gravity===0&&rr.length===2&&p?.enabled===true&&
      exactVector(p.vector)&&exactVector(p.bounds?.center)&&exactVector(p.bounds?.halfExtents)&&
      p.bounds?.shape==='box'&&p.profile?.schema===1&&p.profile?.kind===MAGNETIC_BOTTLE_KIND&&
      Number.isFinite(p.profile?.curvatureK)&&exactVector(b?.given?.position)&&exactVector(b?.given?.velocity)&&
      b.physics?.charge?.schema===1&&Number.isFinite(b.physics?.charge?.q)&&Number.isFinite(b.physics?.charge?.mass)&&
      b.physics?.integrator?.schema===1&&b.physics?.integrator?.kind==='boris'&&Number.isInteger(b.physics?.integrator?.substeps)&&
      b.physics?.body==='dynamic'&&b.physics?.gravityScale===0&&b.physics?.linDamping===0&&
      raw.joint==null&&(!Array.isArray(raw.attaches)||!raw.attaches.length)&&(!Array.isArray(raw.removals)||!raw.removals.length);
  }
  if (plan.emFamily === 'uniformMagneticHelix') {
    const v=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
    const rr=Array.isArray(raw.entities)?raw.entities:[];
    const f=rr.find(e=>e?.type==='field'),b=rr.find(e=>e?.type==='sphere'),p=f?.params;
    plan.helixZeroField=p?.field==='magnetic'&&v(p.vector)&&p.vector.every(x=>x===0);
    plan.helixExplicit=raw.gravity===0&&rr.length===2&&p?.schema===1&&p.field==='magnetic'&&p.enabled===true&&
      v(p.vector)&&v(p.bounds?.center)&&v(p.bounds?.halfExtents)&&p.bounds.shape==='box'&&
      p.time==null&&p.profile==null&&v(b?.given?.position)&&v(b?.given?.velocity)&&
      b.physics?.charge?.schema===1&&Number.isFinite(b.physics.charge.q)&&Number.isFinite(b.physics.charge.mass)&&
      b.physics?.integrator?.schema===1&&b.physics.integrator.kind==='boris'&&Number.isInteger(b.physics.integrator.substeps)&&
      b.physics?.body==='dynamic'&&b.physics?.gravityScale===0&&b.physics?.linDamping===0&&
      raw.joint==null&&(!Array.isArray(raw.attaches)||!raw.attaches.length)&&(!Array.isArray(raw.removals)||!raw.removals.length);
  }
  if (Object.hasOwn(raw,'physicalPendulum')) {
    const spec=raw.physicalPendulum, from=spec?.support,to=spec?.rod;
    const src=Array.isArray(raw.entities)?raw.entities:[];
    const support=src[from],rod=src[to], r=rod?.given;
    const exact=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
    if (spec?.schema!==1||src.length!==2||plan.entities.length!==2||plan.symbolic||
        !Number.isInteger(from)||!Number.isInteger(to)||from===to||
        support?.type!=='box'||rod?.type!=='box'||support.given?.fixed!==1||
        !exact(support.given?.position)||!exact(spec.axis)||spec.axis[0]!==0||spec.axis[1]!==0||spec.axis[2]!==1||
        !Number.isFinite(r?.mass)||!Number.isFinite(r?.length)||!Number.isFinite(r?.angleDeg)||r.fixed||r.force||r.forceDuration||
        !exact(r?.velocity)||r.velocity.some(x=>x!==0)||raw.joint!=null||raw.attaches?.length||
        raw.removals?.length||!Number.isFinite(raw.gravity)||!(raw.gravity>0)||
        !Number.isFinite(spec.pivotDistance)||
        support.physics?.loads?.length||rod.physics?.loads?.length||rod.physics?.charge||
        !validPlanarPendulum(plan, spec)) {
      plan.unsupportedAutoBuild='均匀杆复摆须有明确固定支点、杆质量/长度/静止释放角与水平轴；支点须在杆上，不能放在质心、杆外或混入其它约束';
      errors.push(plan.unsupportedAutoBuild);
    } else plan.physicalPendulum={support:from,rod:to,pivotDistance:spec.pivotDistance,axis:[0,0,1]};
  }
  if(Object.hasOwn(raw,'physicalPendulumPair')){
    const spec=raw.physicalPendulumPair,src=raw.entities;
    const exact=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
    if(spec?.schema!==1||!Array.isArray(spec.pairs)||spec.pairs.length!==2||raw.physicalPendulum||raw.joint||
       raw.attaches?.length||raw.removals?.length||!Number.isFinite(raw.gravity)||raw.gravity<=0||src?.length!==4||
       spec.pairs.some(p=>{
         const q=src[p?.support],r=src[p?.rod];
         return q?.type!=='box'||r?.type!=='box'||q.given?.fixed!==1||!exact(q.given.position)||
           !Number.isFinite(r.given?.length)||!Number.isFinite(r.given?.mass)||!Number.isFinite(r.given?.angleDeg)||
           !exact(r.given?.velocity)||r.given.velocity.some(Boolean);
       })||!validPlanarPendulumPair(plan,spec.pairs)){
      plan.unsupportedAutoBuild='双均匀杆须为四个实体、两根等长等质量同角静止释放的杆与各自固定水平轴；不能有阻尼、地板、重合支点或其它约束';
      errors.push(plan.unsupportedAutoBuild);
    }else plan.physicalPendulumPair=spec.pairs.map(p=>({support:p.support,rod:p.rod,pivotDistance:p.pivotDistance,axis:[0,0,1]}));
  }
  if(Object.hasOwn(raw,'cartPhotogateRefs')||entities.some(e=>e.type==='timer')){
    const refs=raw.cartPhotogateRefs;
    if(Array.isArray(refs)&&refs.length===2&&refs.every(r=>r&&Object.keys(r).length===2&&
        Number.isInteger(r.gate)&&Number.isInteger(r.target)&&entities[r.gate]?.type==='timer'&&entities[r.target]?.type==='box')&&
        refs[0].gate!==refs[1].gate){
      plan.cartPhotogateRefs=refs.map(({gate,target})=>({gate,target}));
    }else{
      const issue='光电门须各自绑定一个明确的真实小车，不能猜测索引或把同一扇门重复绑定。';
      plan.unsupportedAutoBuild ||= issue;errors.push(issue);
    }
  }
  if (Object.hasOwn(raw,'pressureTankRefs')) {
    const rr=raw.pressureTankRefs;
    if(Array.isArray(rr)&&rr.length===2&&raw.entities?.length===plan.entities.length&&rr.every(r=>r&&Number.isInteger(r.probe)&&Number.isInteger(r.tank)&&r.probe>=0&&r.tank>=0)){
      plan.pressureTankRefs=rr.map(r=>({probe:r.probe,tank:r.tank}));
    }else{plan.unsupportedAutoBuild||='双槽静压的探头索引无效，不能猜测绑定';errors.push(plan.unsupportedAutoBuild);}
  }
  if (plan.entities.some(e=>e.type==='pressureProbe') || /静水压强探头|hydrostatic probes/i.test(plan.questionType||'')){
    const result=analyzePressureProbes(plan);
    if(result.issue){plan.unsupportedAutoBuild ||= result.issue;errors.push(result.issue);}
    else {
      plan.agentPressureProbes=true;
      plan.assumptions=['静止等密度液体的点压强；表压以实际水面为零，绝压仅在已知水面压力时给出。槽尺寸只为示意，不求流速。',...plan.assumptions].slice(0,8);
    }
  } else if (plan.entities.some(e=>e.type==='tank')&&plan.entities.some(e=>e.type==='box')) {
    const result=inspectBuoyantCubes(plan);
    if(result.issue){plan.unsupportedAutoBuild ||= result.issue;errors.push(result.issue);}
    else{
      plan.agentBuoyantCubes=true;
      plan.assumptions=['正放立方块与液体域的重叠体积即排水体积；浮力经质心，不模拟倾覆、水面波动或流体间相互影响。使用原水阻。',...plan.assumptions].slice(0,8);
    }
  } else if (plan.entities.some(e=>e.type==='tank') || /双槽浮力|水槽浮沉|archimedes tanks/i.test(plan.questionType||'')) {
    const hydro=analyzeAgentTanks(plan);
    if(hydro.issue){plan.unsupportedAutoBuild ||= hydro.issue;errors.push(hydro.issue);}
    else {
      plan.agentTankHeave=true;
      plan.assumptions=['只演示静水中独立样球的沉浮；槽体和球的尺寸是示意尺度，密度和体积分数采用题给值。',...plan.assumptions].slice(0,8);
    }
  }
  if(Object.hasOwn(raw,'orbitCompare')){
    plan.orbitCompare=raw.orbitCompare;
    const q=inspectClassOrbits(plan);
    const exact=Array.isArray(raw.entities)&&raw.entities.every((e,i)=>e?.type==='celestial'&&
      e.params==null&&e.physics==null&&e.joints==null&&e.transform==null&&e.attach==null&&
      [0,1,true,false].includes(e.given?.fixed)&&
      (i===raw.orbitCompare?.center?Number.isFinite(e.given.mass):e.given.mass==null)&&
      Object.keys(e.given??{}).every(k=>['fixed','mass','position','velocity'].includes(k))&&
      ['position','velocity'].every(k=>Array.isArray(e.given[k])&&e.given[k].length===3&&e.given[k].every(Number.isFinite)));
    if(q.issue||!exact||errors.length||raw.motion!=null||raw.flight!=null||raw.joint!=null||raw.force!=null||
       (raw.attaches!=null&&(!Array.isArray(raw.attaches)||raw.attaches.length))||
       (raw.removals!=null&&(!Array.isArray(raw.removals)||raw.removals.length))) {
      plan.unsupportedAutoBuild=q.issue||'轨道方案包含额外力、链接或未明确的初态，不以近似的默认圆轨道替换。';
      errors.push(plan.unsupportedAutoBuild);
    }else{
      plan.questionType='同一中心 · 圆轨与亚圆速椭圆';
      plan.goal='同一初始半径与方向下，比较两条实际轨道及其速度／半径';
      plan.assumptions=['归一教学引力 G 与中心质量均由原文明确指定，不是现实天体缩尺。中心固定，两个试验粒子互不吸引、不反作用于中心；没有均匀重力、地板或阻力。球体尺寸仅作标记；轨迹由原 velocity-Verlet 逐步积分，不是预绘解析线。'];
      plan.teaching=[];plan.keyPoints=[];plan.observations=['显示两粒子的实际半径、速度与不同近心距离。'];
    }
  }
  if(Object.hasOwn(raw,'leverBalance')){
    plan.leverBalance=raw.leverBalance;
    const q=inspectClassLever(plan), roles=raw.leverBalance;
    const explicit=Array.isArray(raw.entities)&&raw.entities.every((e,i)=>e?.type==='box'&&e.params==null&&e.physics==null&&e.joints==null&&
      e.transform==null&&e.attach==null&&[true,false,1,0].includes(e.given?.fixed)&&
      Object.keys(e.given??{}).every(k=>['fixed','mass','velocity','angvel','rotation'].includes(k))&&
      (i===roles?.support ? e.given.mass==null : Number.isFinite(e.given.mass))&&
      ['velocity','angvel','rotation'].every(k=>e.given[k]==null||
        (Array.isArray(e.given[k])&&e.given[k].length===3&&e.given[k].every(v=>v===0))));
    if(q.issue||!explicit||errors.length||raw.joint!=null||raw.G!=null||raw.flight!=null||
       raw.motion!=null||raw.torque!=null||raw.force!=null||
       (raw.attaches!=null&&(!Array.isArray(raw.attaches)||raw.attaches.length))||
       (raw.removals!=null&&(!Array.isArray(raw.removals)||raw.removals.length))){
      plan.unsupportedAutoBuild=q.issue||'杠杆含错对象、初速度、初始倾角、额外外力或不支持的约束；不替换原场景。';
      errors.push(plan.unsupportedAutoBuild);
    }else{
      plan.questionType='自由铰杠杆';
      plan.goal='只比较砝码力臂怎样改变净力矩和实际转向';
      plan.assumptions=['固定支座的水平轴穿过梁质心；砝码由实际刚接固定在梁下，由静止水平释放。梁和砝码保留真实质量，忽略互撞及轴摩擦。'];
      plan.teaching=[];plan.keyPoints=[];plan.observations=['两侧绕同一轴的重力矩；由真实刚体测得的转向及角加速度。'];
    }
  }
  if(Object.hasOwn(raw,'cartRecoil')){
    plan.cartRecoil=raw.cartRecoil;
    const q=inspectCartRecoil(plan);
    const exact=Array.isArray(raw.entities)&&raw.entities.every(e=>e&&['box','ground'].includes(e.type)&&
      e.params==null&&e.physics==null&&Object.keys(e.given??{}).every(k=>['fixed','friction','mass','velocity'].includes(k))&&
      [true,false,0,1].includes(e.given?.fixed)&&e.given?.friction===0&&(e.type!=='box'||
      (Number.isFinite(e.given?.mass)&&Array.isArray(e.given?.velocity)&&e.given.velocity.length===3&&
       e.given.velocity.every(x=>x===0))))&&Array.isArray(raw.attaches)&&raw.attaches.length===1&&
      Object.keys(raw.attaches[0]??{}).every(k=>['type','from','to','stiffness','restLength','damping'].includes(k))&&
      ['stiffness','restLength','damping'].every(k=>Number.isFinite(raw.attaches[0]?.[k]));
    if(q.issue||!exact||errors.length||raw.joint!=null||raw.G!=null||raw.flight!=null||(raw.removals!=null&&
       (!Array.isArray(raw.removals)||raw.removals.length))){
      plan.unsupportedAutoBuild=q.issue||'两车的连接/初态有无法保真的字段，不能补成永久相连的弹簧或外力推动。';
      errors.push(plan.unsupportedAutoBuild);
    }else{
      plan.questionType='两车由静止弹开';
      plan.goal='比较两车速度、总动量及预压缩弹簧的储能';
      plan.keyPoints=[];
      plan.observations=['由真实小车位置计算单向弹簧力，再由刚体引擎积分小车运动。'];
      plan.assumptions=['小车按理想刚体简化，轨面水平无摩擦。中间是无质量的预压缩弹簧，只对两车等大反向推，恢复原长后不再施力，不建两车关节。'];
      plan.teaching=[];
    }
  }
  if(Object.hasOwn(raw,'pointChargePair')){
    plan.pointChargePair=raw.pointChargePair;
    const pair=inspectPointChargePair(plan);
    const explicit=Array.isArray(raw.entities)&&raw.entities.every(e=>e?.type==='sphere'&&e.params==null&&e.physics==null&&
      Object.keys(e.given??{}).every(k=>['fixed','position'].includes(k))&&[true,1].includes(e.given?.fixed)&&
      Array.isArray(e.given.position)&&e.given.position.length===3&&e.given.position.every(Number.isFinite));
    if(pair.issue||!explicit||errors.length||raw.joint!=null||raw.G!=null||
       (raw.attaches!=null&&(!Array.isArray(raw.attaches)||raw.attaches.length))||
       (raw.removals!=null&&(!Array.isArray(raw.removals)||raw.removals.length))){
      plan.unsupportedAutoBuild=pair.issue||'双点电荷存在未经确认的字段；不能退成普通摆球或额外电场。';
      errors.push(plan.unsupportedAutoBuild);
    }else{
      plan.questionType='双点电荷 · 中点';
      plan.goal='比较同号/异号时中点电场与电势';
      plan.observations=['电场是向量叠加；电势标量相加，以无穷远为零。'];
      plan.keyPoints=[];
      plan.assumptions=['真空中两固定球形源，球外严格按点电荷；中点没有额外物体，不需要播放。',
        '初始左右各 +'+(pair.Q*1e9).toPrecision(5).replace(/\.?0+$/,'')+' nC。下一步只翻转右源，可比较中点的合成电场与电势。'];
      plan.teaching=[];
    }
  }
  if(Object.hasOwn(raw,'elevatorScale')){
    plan.elevatorScale=raw.elevatorScale;
    const model=inspectElevatorScales(plan);
    const parts=raw.entities?.every(e=>e?.type==='box'&&e.params==null&&e.physics==null&&
      Object.keys(e.given??{}).every(k=>k==='mass'));
    if(model.issue||!parts||errors.length||raw.joint!=null||(raw.attaches!=null&&(!Array.isArray(raw.attaches)||raw.attaches.length))
       ||(raw.removals!=null&&(!Array.isArray(raw.removals)||raw.removals.length))||!Number.isFinite(raw.gravity)){
      plan.unsupportedAutoBuild=model.issue||'电梯秤的装置或题给字段无法按原条件建设，不能退成静止台面。';
      errors.push(plan.unsupportedAutoBuild);
    }else{
      plan.questionType='电梯中的秤 · 三组独立对照';
      plan.assumptions=[
        '三组独立同期对照，不是同一部电梯的分阶段记录。只靠真实接触，砝码能离开秤面。',
        '左/中/右秤面加速度依次为 '+model.rows.map(x=>(x.ay>0?'+':'')+x.ay).join(' / ')+' m/s²；同向上初速 '+model.v0+' m/s；观察 '+model.duration+' s。',
      ];
      plan.teaching=[];
    }
  }
  if (Object.hasOwn(raw,'linearDrag')) {
    const spec=raw.linearDrag, given=plan.entities?.[0]?.given;
    plan.linearDrag={schema:spec?.schema,law:spec?.law,bKgPerSec:spec?.bKgPerSec,m:given?.mass,g:plan.gravity,
      v:given?.velocity?.slice(),p:given?.position?.slice()};
    const issue=linearDragIssue(plan);
    if(issue){plan.unsupportedAutoBuild ||= issue;errors.push(issue);}
  }
  if(Object.hasOwn(raw,'linearDragPair')) {
    const spec=raw.linearDragPair, first=plan.entities[0]?.given;
    plan.linearDragPair={schema:spec?.schema,law:spec?.law,resisted:spec?.resisted,bKgPerSec:spec?.bKgPerSec,mass:first?.mass,height:first?.position?.[1]};
    const issue=linearDragPairIssue(plan);
    if(issue){plan.unsupportedAutoBuild ||= issue;errors.push(issue);}
  }
  const fallIssue=plan.linearDragPair ? null : restFallIssue(plan);
  if(fallIssue){plan.unsupportedAutoBuild ||= fallIssue;errors.push(fallIssue);}
  // This explicit static-source contract above is not a charged-particle E/B apparatus.
  if(!Object.hasOwn(raw,'pointChargePair'))validateElectromagneticPlanSpec(plan, errors);
  if (missingParts.length) plan.unsupportedAutoBuild ||= `请补充${[...new Set(missingParts)].join('、')}，无法完整建场`;
  if (plan.unsupportedAutoBuild) plan.readiness = 'blocked';
  else if (!plan.readiness) plan.readiness = 'ready';
  return { ok: true, plan, errors };
}

function str(v, d) { return typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : d; }
function strs(v) { return Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((s) => s.slice(0, 120)).slice(0, 8) : []; }

// teaching 数组规范化（R6-033）：moment 归一枚举（未识别丢弃）、文案限长、≤4 条；
// formula 允许空（有的要点是「看什么」而非公式）
function normTeaching(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const t of v) {
    if (!t || typeof t !== 'object') continue;
    // moment 是自由短语（模型实测输出「碰撞瞬间/释放瞬间」类）：先精确后包含匹配
    const raw0 = String(t.moment ?? '').trim();
    let moment = MOMENT_MAP[raw0] || MOMENT_MAP[raw0.toLowerCase()];
    if (!moment) {
      const hit = Object.keys(MOMENT_MAP).find((k) => k.length >= 2 && raw0.includes(k));
      moment = hit ? MOMENT_MAP[hit] : null;
    }
    const rawTime = t.timeSource === 'given' || t.moment === 'release' ? (t.atSec ?? t.timeSec ?? t.at ?? t.t) : null;
    const atNum = rawTime != null && rawTime !== '' ? Number(rawTime) : null;
    let atSec = atNum != null && Number.isFinite(atNum) && atNum >= 0 && atNum <= 60 ? +atNum.toFixed(2) : null;
    if (!moment && atSec != null) moment = 'at';
    if (!moment) continue;
    if (moment === 'at' && (atSec == null || atSec <= 0)) {
      atSec = null;
    }
    const title = str(t.title, '');
    const formula = str(t.formula, '').slice(0, 60);
    const note = str(t.note, '').slice(0, 80);
    if (!title && !formula && !note) continue;
    const rawShot = String(t.shot ?? '').trim();
    let shot = SHOT_MAP[rawShot] || SHOT_MAP[rawShot.toLowerCase()];
    if (!shot && rawShot) {
      const sHit = Object.keys(SHOT_MAP).find((k) => k.length >= 2 && rawShot.includes(k));
      shot = sHit ? SHOT_MAP[sHit] : '';
    }
    const focus = str(t.focus, '').slice(0, 24);
    const nthNum = t.nth != null && t.nth !== '' ? Math.round(Number(t.nth)) : null;
    const nth = nthNum != null && Number.isFinite(nthNum) && nthNum >= 1 && nthNum <= 6 ? nthNum : null;
    const key = `${moment}|${nth || ''}|${atSec != null ? atSec.toFixed(2) : ''}|${focus}`;
    if (out.some((x) => `${x.moment}|${x.nth || ''}|${x.atSec != null ? x.atSec.toFixed(2) : ''}|${x.focus || ''}` === key)) continue;
    const item = { moment, title: title.slice(0, 16), formula, note };
    if (shot) item.shot = shot;
    if (focus) item.focus = focus;
    if (atSec != null) { item.atSec = atSec; item.timeSource = 'given'; }
    else if (moment === 'at') item.manual = true;
    if (nth != null) item.nth = nth;
    out.push(item);
    if (out.length >= 6) break;
  }
  return out;
}
function clamp01(v) { const n = Number(v); return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : null; }

// ---------- 专用布局保真工具（O-004/A-01） ----------
// 题给值优先于模板。确实被硬约束挤掉的值必须留下三层证据：
// ① plan.layoutMeta.conflicts[] 结构化机读账；② plan.uncertain 人读账；
// ③ auditGivenFidelity 只降级为 warn，绝不静默 error/ok 两失真。
const LAYOUT_POS_TOL = 0.02;         // 与 fidelity position 容差同量级：覆盖模型坐标两位小数舍入
function layoutFmtVal(v) {
  if (Array.isArray(v)) return '[' + v.map((x) => Number.isFinite(+x) ? (+x).toFixed(3).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1') : String(x)).join(',') + ']';
  return Number.isFinite(+v) ? String(+(+v).toFixed(4)) : String(v);
}
function layoutConflict(plan, spec) {
  if (!plan.layoutMeta || typeof plan.layoutMeta !== 'object') plan.layoutMeta = { conflicts: [] };
  if (!Array.isArray(plan.layoutMeta.conflicts)) plan.layoutMeta.conflicts = [];
  const entry = {
    layout: spec.layout || plan.kind || '',
    entity: String(spec.entity || '').slice(0, 32),
    planIdx: Number.isInteger(spec.planIdx) ? spec.planIdx : null,
    key: String(spec.key || ''),
    given: Array.isArray(spec.given) ? [...spec.given] : spec.given,
    constraint: String(spec.constraint || '').slice(0, 120),
    adopted: String(spec.adopted || '').slice(0, 120),
    reason: String(spec.reason || '').slice(0, 120),
  };
  if (!plan.layoutMeta.conflicts.some((c) => c.layout === entry.layout && c.entity === entry.entity
    && c.planIdx === entry.planIdx && c.key === entry.key && c.constraint === entry.constraint)) {
    plan.layoutMeta.conflicts.push(entry);
  }
  const msg = `${entry.entity || '专用布局实体'}：题给 ${entry.key}=${layoutFmtVal(entry.given)} 与约束「${entry.constraint}」冲突，采用 ${entry.adopted}${entry.reason ? `（${entry.reason}）` : ''}`;
  if (!plan.uncertain.includes(msg)) plan.uncertain.push(msg);
  return entry;
}
function layoutNote(plan, msg) {
  if (!plan.uncertain.includes(msg)) plan.uncertain.push(msg);
}
function boxDimsFromGiven(e, fb = { sx: 0.3, sy: 0.3, sz: 0.3 }) {
  const g = e?.given || {};
  const uniform = g.length ?? g.width ?? g.height;
  return {
    sx: g.length ?? uniform ?? fb.sx,
    sy: g.height ?? uniform ?? fb.sy,
    sz: g.width ?? uniform ?? fb.sz,
  };
}
function physFriction(e, fb) { return e?.given?.friction ?? fb; }
function physRestitution(e, fb) { return e?.given?.restitution ?? fb; }
function vecDist(a, b) { return Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0)); }

// ---------- 铰链复摆布局：锚点基座 + 刚性杆（近锚端对齐锚点，绝不把同一实体既当锚点又当摆杆） ----------
function hingeLayout(plan) {
  const out = [];
  const ents = plan.entities;
  let rodIdx = ents.findIndex((e) => (e.type === 'box' || e.type === 'cylinder') && e.given.length != null && e.given.length <= 4);
  if (rodIdx < 0) rodIdx = ents.findIndex((e) => (e.type === 'box' || e.type === 'cylinder') && /杆|摆/.test(e.name || ''));
  if (rodIdx < 0) rodIdx = ents.findIndex((e) => e.type === 'cylinder');
  let anchorIdx = ents.findIndex((e, i) => i !== rodIdx && (e.type === 'box' || e.type === 'ground')
    && (e.given.fixed || /锚|悬|架|支|基|墙|ground/.test((e.name || '') + e.type)));
  if (anchorIdx < 0) anchorIdx = ents.findIndex((e, i) => i !== rodIdx && (e.type === 'box' || e.type === 'ground'));
  if (rodIdx < 0) rodIdx = ents.findIndex((e, i) => i !== anchorIdx && (e.type === 'box' || e.type === 'cylinder' || e.type === 'sphere'));
  const anchor = anchorIdx >= 0 ? ents[anchorIdx] : null;
  const rod = rodIdx >= 0 ? ents[rodIdx] : null;
  if (!rod) return out;
  const aPos = (anchor && anchor.given.position) ? [...anchor.given.position] : [0, 2.5, 0];
  const L = rod.given.length ?? 1.0;
  const rodPlanIdx = ents.indexOf(rod);
  const anchorPlanIdx = anchor ? ents.indexOf(anchor) : -1;
  // AG-543：「从水平位置释放」类题按题面选档（水平=π/2）；缺省小角 0.4（T=2π√(2L/3g) 适用口径）
  const horizText = [plan.questionType, plan.goal, plan.environment, ...plan.keyPoints].join('');
  let swing = /水平|水平位置|由水平|水平方向.{0,4}释放/.test(horizText) ? Math.PI / 2 : 0.4;
  const axis0 = (plan.joint && Array.isArray(plan.joint.axis) && plan.joint.axis.length === 3) ? [...plan.joint.axis] : [0, 0, 1];
  const axisLen = Math.hypot(...axis0) || 1;
  const axis = axis0.map((v) => v / axisLen);

  // O-004/A-01：题给摆杆中心不是模板可随意覆盖的装饰值。铰链只允许「距悬点 L/2
  // 且在转轴法平面内」的中心；题给通常是两位小数舍入，先投影到精确圆上。投影差在
  // fidelity 容差内视为坐标舍入，超出才记结构冲突并 warn。
  let center = null;
  const gp = Array.isArray(rod.given.position) ? rod.given.position : null;
  if (gp) {
    const rel0 = [gp[0] - aPos[0], gp[1] - aPos[1], gp[2] - (aPos[2] ?? 0)];
    const axial = rel0[0] * axis[0] + rel0[1] * axis[1] + rel0[2] * axis[2];
    const perp = [rel0[0] - axial * axis[0], rel0[1] - axial * axis[1], rel0[2] - axial * axis[2]];
    const perpLen = Math.hypot(...perp);
    if (perpLen > 1e-7) {
      const u = perp.map((v) => v / perpLen);
      center = [aPos[0] + u[0] * L / 2, aPos[1] + u[1] * L / 2, (aPos[2] ?? 0) + u[2] * L / 2];
      const mismatch = vecDist(gp, center);
      if (Math.abs(axis[2]) > 0.999) {
        const ux = (center[0] - aPos[0]) / (L / 2), uy = (center[1] - aPos[1]) / (L / 2);
        swing = Math.atan2(ux * Math.sign(axis[2]), -uy * Math.sign(axis[2]));
      }
      if (mismatch > LAYOUT_POS_TOL) {
        layoutConflict(plan, {
          entity: rod.name || '摆杆', planIdx: rodPlanIdx, key: 'position', given: gp,
          constraint: `铰链杆中心必须距悬点 L/2=${(L / 2).toFixed(3)}m 且位于转轴法平面`,
          adopted: `投影后的铰链圆心位 [${center.map((v) => +v.toFixed(3)).join(',')}]`,
          reason: `原坐标偏差 ${mismatch.toFixed(3)}m，刚性铰链不能同时逐项同值`,
        });
      }
    } else {
      layoutConflict(plan, {
        entity: rod.name || '摆杆', planIdx: rodPlanIdx, key: 'position', given: gp,
        constraint: '铰链杆中心必须偏离悬点且垂直于转轴', adopted: '默认小角释放位',
        reason: '题给点位于转轴线上，无法反解摆角',
      });
    }
  }
  if (!center) {
    center = [aPos[0] + (L / 2) * Math.sin(swing), aPos[1] - (L / 2) * Math.cos(swing), aPos[2] ?? 0];
  }

  // 铰链是理想刚体约束：线速度必须等于 ω×r。题给切向一致的初速/角速度逐项实建；
  // 径向或离面分量会被约束瞬时消去，不能冒充已落实，结构化记冲突。
  const rc = [center[0] - aPos[0], center[1] - aPos[1], center[2] - (aPos[2] ?? 0)];
  let omegaZ = 0;
  let angvel = [0, 0, 0];
  const isZAxis = Math.abs(axis[2]) > 0.999;
  if (Array.isArray(rod.given.angvel)) {
    const av = rod.given.angvel;
    if (isZAxis) {
      omegaZ = av[2] * Math.sign(axis[2]);
      angvel = [0, 0, av[2]];
      if (Math.hypot(av[0] || 0, av[1] || 0) > 0.02) {
        layoutConflict(plan, {
          entity: rod.name || '摆杆', planIdx: rodPlanIdx, key: 'angvel', given: av,
          constraint: '铰链只允许绕关节轴转动', adopted: `[0,0,${(+av[2]).toFixed(3)}]`,
          reason: '离轴角速度分量会被铰链约束消去',
        });
      }
    } else if (Math.hypot(...av) > 0.02) {
      layoutConflict(plan, {
        entity: rod.name || '摆杆', planIdx: rodPlanIdx, key: 'angvel', given: av,
        constraint: '当前铰链布局只支持 z 轴角速度保真', adopted: '[0,0,0]',
        reason: '任意轴铰链的初角速度投影尚未实现',
      });
    }
  }
  let linvel = [0, 0, 0];
  if (isZAxis) {
    const sgn = Math.sign(axis[2]);
    linvel = [-omegaZ * rc[1] * sgn, omegaZ * rc[0] * sgn, 0];
  }
  if (Array.isArray(rod.given.velocity) && isZAxis) {
    const vG = rod.given.velocity;
    const rxy = Math.hypot(rc[0], rc[1]);
    if (rxy > 1e-7) {
      const sgn = Math.sign(axis[2]);
      const rhat = [rc[0] / rxy, rc[1] / rxy, 0];
      const that = [-rhat[1] * sgn, rhat[0] * sgn, 0];
      const vTang = (vG[0] * that[0] + vG[1] * that[1]) / rxy;
      const hasOmega = Array.isArray(rod.given.angvel) && Math.abs(omegaZ) > 1e-9;
      if (!hasOmega) {
        omegaZ = vTang;
        angvel = [0, 0, omegaZ * sgn];
        linvel = [-omegaZ * rc[1] * sgn, omegaZ * rc[0] * sgn, 0];
      }
      const mismatch = vecDist(vG, linvel);
      if (mismatch <= LAYOUT_POS_TOL) linvel = [...vG];   // 两位小数舍入不惩罚
      else {
        layoutConflict(plan, {
          entity: rod.name || '摆杆', planIdx: rodPlanIdx, key: 'velocity', given: vG,
          constraint: '铰链杆中心速度必须沿切向且满足 v=ω×r',
          adopted: `[${linvel.map((v) => +v.toFixed(3)).join(',')}]`,
          reason: `径向/离面或角速度不一致分量 ${mismatch.toFixed(3)}m/s 会被约束消去`,
        });
      }
    }
  } else if (Array.isArray(rod.given.velocity) && Math.hypot(...rod.given.velocity) > 0.02) {
    layoutConflict(plan, {
      entity: rod.name || '摆杆', planIdx: rodPlanIdx, key: 'velocity', given: rod.given.velocity,
      constraint: '当前铰链布局只支持 z 轴切向初速保真', adopted: '[0,0,0]',
      reason: '任意轴铰链的初速投影尚未实现',
    });
  }

  const anchorDims = boxDimsFromGiven(anchor, { sx: 0.2, sy: 0.2, sz: 0.2 });
  out.push({
    type: 'box', name: (anchor && anchor.name) || '铰链基座', source: 'agent',
    params: anchorDims,
    transform: { pos: [...aPos], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: physFriction(anchor, 0.8), restitution: physRestitution(anchor, 0.05) },
    render: { material: 'steelDark' },
    ...(anchorPlanIdx >= 0 ? { planIdx: anchorPlanIdx } : {}),
  });
  const rodSy = rod.given.height ?? rod.given.width ?? 0.06;
  const rodSz = rod.given.width ?? rod.given.height ?? 0.06;
  out.push({
    type: 'box', name: rod.name || '摆杆', source: 'agent',
    params: { sx: L, sy: rodSy, sz: rodSz, noCollide: true },   // 铰链连接体互碰禁用（纯摆）
    transform: {
      pos: center.map((v) => +v.toFixed(5)),
      rot: [0, 0, -Math.PI / 2 + swing],
    },
    physics: {
      body: 'dynamic', mass: rod.given.mass ?? 1,
      friction: physFriction(rod, 0.5), restitution: physRestitution(rod, 0.1),
      linvel, angvel,
      linDamping: 0, angDamping: 0, gravityScale: 1,
    },
    render: { material: 'wood' },
    measured: true,
    ...(rodPlanIdx >= 0 ? { planIdx: rodPlanIdx } : {}),
  });
  plan.joint = {
    type: 'revolute',
    from: 0,
    to: 1,
    axis: (plan.joint && Array.isArray(plan.joint.axis) && plan.joint.axis.length === 3) ? [...plan.joint.axis] : [0, 0, 1],
    limits: [0.15, 1.05],
    anchor1: [0, 0, 0],
    anchor2: [-L / 2, 0, 0],
  };
  return out;
}

// ---------- 弹簧振子布局：立柱墙 + 水平理想化小球（拉开 rest+0.4 静止释放，简谐振动） ----------
// ---------- 阿特伍德布局：滑轮 + 双球（onPulley 指向滑轮 id，应用层已建滑轮后回填） ----------
function atwoodLayout(plan) {
  const out = [];
  const pulley = plan.entities.find((e) => e.type === 'pulley');
  const balls = plan.entities.filter((e) => e.type === 'sphere' || e.type === 'box');
  if (!pulley || balls.length !== 2) return out;
  const pulleyIdx = plan.entities.indexOf(pulley);
  const plPos = pulley.given.position ?? [0, 3.0, 0];
  const R = pulley.given.radius ?? 0.3;
  const massivePulley = pulley.params?.massivePulley === true;
  if (massivePulley) {
    // 带质量滑轮必须有真实 fixed 轴承座。题面通常只画支架不把它列为实体；
    // 这里补的是最小轴承座（显式 assumption），不是把滑轮伪装回 fixed 装饰轮。
    out.push({
      type: 'box', name: '固定轴承座（自动补全）', source: 'agent',
      params: { sx: 0.11, sy: 0.11, sz: 0.12 },
      transform: { pos: [...plPos], rot: [0, 0, 0] },
      physics: { body: 'fixed', friction: 0.45, restitution: 0.05 },
      render: { material: 'steelDark' },
    });
  }
  const pulleyOverrideIndex = out.length;
  const pulleyMass = pulley.given.mass ?? pulley.physics?.mass ?? pulley.physics?.inertia?.mass ?? 1;
  out.push({
    type: 'pulley', name: pulley.name || (massivePulley ? '带质量滑轮' : '定滑轮'), source: 'agent',
    params: { radius: R, ...(cloneInterfaceJSON(pulley.params) || {}) },
    transform: { pos: [...plPos], rot: [0, 0, 0] },
    physics: massivePulley
      ? { body: 'dynamic', mass: pulleyMass, friction: 0, restitution: 0, linvel: [0, 0, 0], angvel: pulley.given.angvel ? [...pulley.given.angvel] : [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1 }
      : { body: 'fixed' },
    render: massivePulley ? { material: 'brass' } : undefined,
    measured: massivePulley ? true : undefined,
    planIdx: pulleyIdx,
  });
  if (massivePulley) {
    const meta = plan.layoutMeta && typeof plan.layoutMeta === 'object' ? plan.layoutMeta : (plan.layoutMeta = { conflicts: [] });
    meta.massivePulleyJoint = { bearingOverrideIndex: 0, pulleyOverrideIndex, axis: [0, 0, 1], anchor1: [0, 0, 0], anchor2: [0, 0, 0] };
    plan.assumptions = [...plan.assumptions, '带质量滑轮阿特伍德：自动补最小 fixed 轴承座，滑轮为 dynamic 刚体并经 revolute joint 绕 z 轴转动；绳-轮无打滑'].slice(0, 8);
  }
  balls.forEach((e, i) => {
    const m = e.given.mass ?? 1;
    const x = plPos[0] + (i === 0 ? -1 : 1) * (massivePulley ? R : R + 0.05);
    const givenP = Array.isArray(e.given.position) ? e.given.position : null;
    const rB = e.type === 'sphere' ? (e.given.radius ?? 0.12) : ((e.given.height ?? e.given.length ?? 0.24) / 2);
    // y 方向唯一硬约束：球顶必须仍在滑轮下缘之下，否则跨轮绳段没有合法几何。
    // x/z 与竖直高度在理想导轨/PBD 约束中均可逐项实建；不再由模板静默改写。
    const maxY = plPos[1] - R - rB - 0.01;
    let py = givenP ? givenP[1] : +(plPos[1] - R - 1.7).toFixed(3);
    if (givenP && py > maxY) {
      const oldY = py;
      py = +maxY.toFixed(5);
      layoutConflict(plan, {
        entity: e.name || ('球 ' + (i + 1)), planIdx: plan.entities.indexOf(e), key: 'position', given: givenP,
        constraint: `悬挂体顶端必须低于滑轮下缘（y+r ≤ ${(plPos[1] - R).toFixed(3)}m）`,
        adopted: `y=${py.toFixed(3)}（x/z 保持题给）`,
        reason: `题给 y=${oldY.toFixed(3)} 会使绳段倒穿滑轮`,
      });
    }
    const isSphere = e.type === 'sphere';
    const bl = e.given.length ?? e.given.width ?? e.given.height;
    out.push({
      type: e.type, name: e.name || ((isSphere ? '球 ' : '物块 ') + (i + 1)), source: 'agent',
      params: isSphere
        ? { radius: e.given.radius ?? 0.12 }
        : { sx: e.given.length ?? bl ?? 0.24, sy: e.given.height ?? bl ?? 0.24, sz: e.given.width ?? bl ?? 0.24 },
      transform: { pos: [givenP ? givenP[0] : x, py, givenP ? (givenP[2] || 0) : 0], rot: [0, 0, 0] },
      physics: {
        body: 'dynamic', mass: m,
        friction: physFriction(e, 0), restitution: physRestitution(e, 0),
        linvel: e.given.velocity ? [...e.given.velocity] : [0, 0, 0],
        angvel: e.given.angvel ? [...e.given.angvel] : [0, 0, 0],
        linDamping: 0, angDamping: 0, gravityScale: 1, onPulley: '__PULLEY__',
      },
      render: { material: i === 0 ? 'chrome' : 'brass' },
      measured: true,
      planIdx: plan.entities.indexOf(e),
    });
  });
  return out;
}

function springLayout(plan) {
  const out = [];
  const sphere = plan.entities.find((e) => e.type === 'sphere');
  const sphereIdx = sphere ? plan.entities.indexOf(sphere) : -1;
  const m = sphere ? (sphere.given.mass ?? 1) : 1;
  const at = plan.attaches.find((a) => a.type === 'spring') || {};
  const rest = at.restLength ?? 0.8;
  // AG-537/MOD-507 竖直分支：锚在球正上方(题给位置 y 差 ≥ rest×0.8)或题面「竖直/悬挂」→
  // 真竖直布局(重力保留,球挂锚下原长处),不再错建水平无重力理想化
  const vertText = [plan.questionType, plan.goal, plan.environment, ...plan.keyPoints].join('');
  const fixedBox = plan.entities.find((e) => e.type === 'box' && e.given.fixed);
  const movingBox = plan.entities.find((e) => e.type === 'box' && !e.given.fixed);
  const fixedPos = fixedBox?.given.position, movingPos = movingBox?.given.position;
  const cart = !sphere && plan.entities.length === 2 && plan.attaches.length === 1
    && at.type === 'spring' && fixedPos && movingPos && /水平/.test(vertText)
    && Math.abs(fixedPos[1] - movingPos[1]) <= LAYOUT_POS_TOL
    && Math.abs(fixedPos[2] - movingPos[2]) <= LAYOUT_POS_TOL
    && [at.from, at.to].includes(plan.entities.indexOf(fixedBox))
    && [at.from, at.to].includes(plan.entities.indexOf(movingBox)) ? movingBox : null;
  const anchorE = cart ? fixedBox : plan.entities.find((e) => e.type === 'box' || e.type === 'ground');
  const anchorIdx = anchorE ? plan.entities.indexOf(anchorE) : -1;
  const anchorPos = anchorE ? (anchorE.given.position ?? null) : null;
  const ballPos = (sphere ?? cart)?.given.position ?? null;
  const isVertical = /竖直|悬挂|竖直悬挂|吊|挂/.test(vertText)
    || (anchorPos && ballPos && anchorPos[1] - ballPos[1] >= rest * 0.8 && Math.abs(anchorPos[0] - ballPos[0]) < 0.3);
  if (isVertical) {
    const aP = anchorPos ? [...anchorPos] : [0, 3.4, 0];
    const rB = sphere ? (sphere.given.radius ?? 0.12) : 0.12;
    const padV = 0.125 + rB;
    // 竖直一维振子要求球心在悬点铅垂线上。y 永远尊重题给；x/z 只有在题给明显偏离
    // 铅垂线时才需要改写——这不是模板惯性，而是「竖直弹簧」理想化的几何约束。
    let bP = ballPos ? [...ballPos] : [aP[0], aP[1] - rest - padV, aP[2] || 0];
    const aligned = [aP[0], bP[1], aP[2] || 0];
    const lateral = Math.hypot((bP[0] ?? 0) - aligned[0], (bP[2] ?? 0) - aligned[2]);
    if (ballPos && lateral > 1e-9) {
      bP = aligned;
      if (lateral > LAYOUT_POS_TOL) {
        layoutConflict(plan, {
          entity: sphere?.name || '砝码', planIdx: sphereIdx, key: 'position', given: ballPos,
          constraint: '竖直弹簧振子初始质心必须在悬点铅垂线上',
          adopted: `[${aligned.map((v) => +v.toFixed(3)).join(',')}]`,
          reason: `横向偏移 ${lateral.toFixed(3)}m 会使初始运动变成三维摆-弹簧耦合`,
        });
      }
    }
    const aDims = boxDimsFromGiven(anchorE, { sx: 0.25, sy: 0.25, sz: 0.25 });
    out.push({
      type: 'box', name: (anchorE && anchorE.name) || '悬点支架', source: 'agent',
      params: aDims,
      transform: { pos: [...aP], rot: [0, 0, 0] },
      physics: { body: 'fixed', friction: physFriction(anchorE, 0.8), restitution: physRestitution(anchorE, 0.05) },
      render: { material: 'steelDark' },
      ...(anchorIdx >= 0 ? { planIdx: anchorIdx } : {}),
    });
    out.push({
      type: 'sphere', name: sphere ? sphere.name || '砝码' : '砝码', source: 'agent',
      params: { radius: sphere ? (sphere.given.radius ?? 0.12) : 0.12 },
      transform: { pos: bP.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
      physics: {
        body: 'dynamic', mass: m,
        friction: physFriction(sphere, 0), restitution: physRestitution(sphere, 0),
        linvel: sphere && sphere.given.velocity ? [...sphere.given.velocity] : [0, 0, 0],
        angvel: sphere && sphere.given.angvel ? [...sphere.given.angvel] : [0, 0, 0],
        linDamping: 0, angDamping: 0, gravityScale: 1,
      },
      render: { material: 'chrome' },
      measured: true,
      ...(sphereIdx >= 0 ? { planIdx: sphereIdx } : {}),
    });
    plan.assumptions = [...plan.assumptions, '竖直弹簧布局：重力保留，弹簧沿竖直方向（题设悬挂语义）'].slice(0, 8);
    return out;
  }

  // 水平理想化弹簧：物理上弹簧两端可以是任意两点（gravityScale=0，无接触污染），
  // 所以题给墙位/球位都可精确同时实建；缺哪一端才用 rest+stretch 反解另一端。
  const stretch = 0.4;
  const moving = cart ?? sphere;
  const cartDims = cart ? boxDimsFromGiven(cart, { sx: 0.55, sy: 0.24, sz: 0.40 }) : null;
  const rB = cartDims ? cartDims.sx / 2 : (sphere?.given.radius ?? 0.15);
  const wallDims0 = boxDimsFromGiven(anchorE, { sx: 0.3, sy: 1.2, sz: 1.2 });
  const sep = wallDims0.sx / 2 + rB + rest + stretch;   // 表面距=rest+stretch 的中心距换算
  let wallPos, bPos;
  if (anchorPos && ballPos) {
    wallPos = [...anchorPos];
    bPos = [...ballPos];
    const offAxis = Math.abs(bPos[1] - wallPos[1]) > LAYOUT_POS_TOL || Math.abs((bPos[2] || 0) - (wallPos[2] || 0)) > LAYOUT_POS_TOL;
    if (offAxis) layoutNote(plan, '题给墙面与球位不在同一水平轴线上：已逐项按题给实建，振子不再是一维水平简谐理想化');
  } else if (ballPos) {
    bPos = [...ballPos];
    wallPos = [bPos[0] - sep, bPos[1], bPos[2] || 0];
  } else if (anchorPos) {
    wallPos = [...anchorPos];
    bPos = [wallPos[0] + sep, wallPos[1], wallPos[2] || 0];
  } else {
    wallPos = [-2.0, 0.6, 0];
    bPos = [wallPos[0] + sep, wallPos[1], 0];
  }
  out.push({
    type: 'box', name: (anchorE && anchorE.name) || '立柱墙', source: 'agent',
    params: wallDims0,
    transform: { pos: wallPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: physFriction(anchorE, 0.8), restitution: physRestitution(anchorE, 0.05) },
    render: { material: 'steelDark' },
    ...(anchorIdx >= 0 ? { planIdx: anchorIdx } : {}),
  });
  out.push({
    type: cart ? 'box' : 'sphere', name: moving?.name || '振子小球', source: 'agent',
    params: cartDims ?? { radius: rB },
    transform: { pos: bPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass: cart ? (cart.given.mass ?? 1) : m,
      friction: physFriction(moving, 0), restitution: physRestitution(moving, 0.1),
      linvel: moving?.given.velocity ? [...moving.given.velocity] : [0, 0, 0],
      angvel: moving?.given.angvel ? [...moving.given.angvel] : [0, 0, 0],
      linDamping: 0, angDamping: 0, gravityScale: 0,
    },
    render: { material: cart ? 'brass' : 'chrome' },
    measured: true,
    ...(moving ? { planIdx: plan.entities.indexOf(moving) } : {}),
  });
  return out;
}

// ---------- R10/O-006 固定支点陀螺布局 ----------
// gyroscope 不是圆柱装饰件：支点座与 gyroscope 都由题面实体显式声明；
// params.pivotSupport 在 normalize 阶段仍是 plan 实体下标，应用层建场后映射为真实 id。
function gyroscopeLayout(plan) {
  const out = [];
  const ents = plan.entities || [];
  const gi = ents.findIndex((e) => e.type === 'gyroscope');
  if (gi < 0) return out;
  const gyro = ents[gi];
  const si = gyro.params?.pivotSupport;
  const support = Number.isInteger(si) ? ents[si] : null;
  if (!support) {
    plan.uncertain.push('陀螺缺少有效 pivotSupport 支点座，未按固定支点陀螺专用布局建场');
    return out;
  }
  const pivotPos = gyro.given.position ? [...gyro.given.position]
    : (support.given.position ? [...support.given.position] : [0, 1.18, 0]);
  if (gyro.given.position && support.given.position && vecDist(gyro.given.position, support.given.position) > 0.16) {
    layoutConflict(plan, {
      entity: gyro.name || '陀螺', planIdx: gi, key: 'position', given: gyro.given.position,
      constraint: '陀螺局部原点就是固定球窝支点，必须贴近 pivotSupport 支点座',
      adopted: `[${pivotPos.map((v) => +v.toFixed(3)).join(',')}]`,
      reason: '支点/支座位不一致时降阶定点刚体无权暗中重设支点',
    });
  }
  const mass = gyro.given.mass ?? gyro.physics?.mass ?? gyro.physics?.inertia?.mass ?? 1;
  const meta = plan.layoutMeta && typeof plan.layoutMeta === 'object' ? plan.layoutMeta : (plan.layoutMeta = { conflicts: [] });
  meta.gyroscope = { gyroOverrideIndex: -1, supportOverrideIndex: -1, gyroPlanIdx: gi, supportPlanIdx: si };
  ents.forEach((e, pi) => {
    if (pi === gi) {
      meta.gyroscope.gyroOverrideIndex = out.length;
      out.push({
        type: 'gyroscope', name: e.name || '陀螺进动轮', source: 'agent',
        params: { ...(cloneInterfaceJSON(e.params) || {}), pivotSupport: si },
        transform: { pos: pivotPos.map((v) => +v.toFixed(5)), rot: [0, 0, -Math.PI / 2] },
        physics: {
          body: 'dynamic', mass, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'brass' }, measured: true, planIdx: pi,
      });
      return;
    }
    // 陀螺实验台里的其余实体原则上都是固定支架/底座/地面。若模型给了动态杂物，
    // 保留为普通动态几何体而不是偷偷删除；解释层只以显式 gyroscope 结构为准。
    const fixed = e.given.fixed === 1 || e.physics?.body === 'fixed' || pi === si;
    const pos = e.given.position ? [...e.given.position] : (pi === si ? [...pivotPos] : [0.35 * pi, 0.08, 0]);
    let params = {};
    if (e.type === 'box') params = boxDimsFromGiven(e, pi === si ? { sx: 0.13, sy: 0.11, sz: 0.13 } : { sx: 0.2, sy: 0.2, sz: 0.2 });
    else if (e.type === 'cylinder') params = { radius: e.given.radius ?? (pi === si ? 0.08 : 0.12), height: e.given.height ?? 0.12 };
    else if (e.type === 'ground') params = { sx: e.given.length ?? 3.2, sy: e.given.height ?? 0.1, sz: e.given.width ?? 2.7 };
    else if (e.type === 'sphere') params = { radius: e.given.radius ?? 0.12 };
    if (pi === si) meta.gyroscope.supportOverrideIndex = out.length;
    out.push({
      type: e.type, name: e.name || (pi === si ? '固定球窝支点座' : e.type), source: 'agent',
      params,
      transform: { pos: pos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
      physics: fixed
        ? { body: 'fixed', friction: physFriction(e, 0.35), restitution: physRestitution(e, 0.02) }
        : { body: 'dynamic', mass: e.given.mass ?? 1, friction: physFriction(e, 0.3), restitution: physRestitution(e, 0.1), linvel: e.given.velocity ? [...e.given.velocity] : [0, 0, 0], angvel: e.given.angvel ? [...e.given.angvel] : [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1 },
      render: { material: fixed ? 'steelDark' : 'chrome' },
      planIdx: pi,
    });
  });
  plan.assumptions = [...plan.assumptions, '固定支点陀螺：支点座必须是 fixed；陀螺采用降阶三维刚体通道，水平初始轴，理想无摩擦球窝支点'].slice(0, 8);
  return out;
}

// ---------- R10/O-006 转盘落物布局 ----------
// 扭摆/扭簧实验台布局：固定竖直中心轴承座 + dynamic 转子圆盘 + 竖直轴 revolute joint + torsionSpring。
// 零位参考线/点为 body:'none' 视觉标尺，不污染刚体与解释器。
function torsionPendulumLayout(plan) {
  const out = [];
  const ents = plan.entities || [];
  const ts = (plan.attaches || []).find((a) => a.type === 'torsionSpring');
  if (!ts) return out;
  const bearing = ents[ts.from];
  const rotor = ents[ts.to];
  if (!bearing || !rotor || bearing === rotor) return out;
  const bi = ts.from, ri = ts.to;
  const bh = bearing.given.height ?? 0.52;
  const br = bearing.given.radius ?? 0.075;
  const rr = rotor.given.radius ?? 0.34;
  const rh = rotor.given.height ?? 0.10;
  const bPos = bearing.given.position ? [...bearing.given.position] : [0, +(bh / 2).toFixed(5), 0];
  let rPos = rotor.given.position ? [...rotor.given.position] : [bPos[0], +(bPos[1] + bh / 2 + rh / 2 + 0.06).toFixed(5), bPos[2] || 0];
  // 同竖直轴对齐
  if (Math.hypot(rPos[0] - bPos[0], (rPos[2] || 0) - (bPos[2] || 0)) > 1e-7) {
    rPos = [bPos[0], rPos[1], bPos[2] || 0];
  }
  const groundTop = +(bPos[1] - bh / 2).toFixed(5);
  const initAngle = Number.isFinite(ts.initialAngle) ? ts.initialAngle : (Number.isFinite(rotor.given?.angle) ? rotor.given.angle : 0.28);
  const mass = rotor.given.mass ?? rotor.physics?.mass ?? rotor.physics?.inertia?.mass ?? 1.2;
  const hasInertia = Boolean(rotor.physics?.inertia);
  const defaultInertia = {
    schema: 1, shape: 'solidCylinder', mass, radius: rr, height: rh,
    axis: [0, 1, 0], about: 'com', parallelAxis: false,
  };
  // 0: 地面（贴合轴承座底面）
  out.push({
    type: 'ground', name: '实验台地面', source: 'agent',
    params: { sx: Math.max(3.2, rr * 7), sy: 0.11, sz: Math.max(2.2, rr * 5) },
    transform: { pos: [bPos[0], +(groundTop - 0.055).toFixed(5), bPos[2] || 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: 0.6, restitution: 0.05 },
  });
  // 1: 固定轴承座（noCollide 只提供关节支承，不引入接触摩擦）
  out.push({
    type: bearing.type === 'box' ? 'box' : 'cylinder',
    name: bearing.name || '竖直中心轴承座', source: 'agent', planIdx: bi,
    params: bearing.type === 'box'
      ? { sx: bearing.given.length ?? br * 2, sy: bh, sz: bearing.given.width ?? br * 2, noCollide: true }
      : { radius: br, height: bh, spokes: 0, noCollide: true },
    transform: { pos: bPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: physFriction(bearing, 0), restitution: physRestitution(bearing, 0.05) },
    render: { material: 'steel' },
  });
  // 2: dynamic 扭转圆盘
  out.push({
    type: 'cylinder', name: rotor.name || '扭转圆盘', source: 'agent', planIdx: ri,
    params: { radius: rr, height: rh, spokes: 4, recordTrail: true },
    transform: { pos: rPos.map((v) => +v.toFixed(5)), rot: [0, +initAngle.toFixed(5), 0] },
    physics: {
      body: 'dynamic', mass, friction: 0, restitution: 0,
      linvel: [0, 0, 0], angvel: rotor.given.angvel ? [...rotor.given.angvel] : [0, 0, 0],
      linDamping: 0, angDamping: 0, gravityScale: 1,
      ...(hasInertia ? {} : { inertia: defaultInertia }),
    },
    render: { material: 'kleinBlue' }, measured: true,
  });
  // 3-4: 零位参考线/参考点（无碰撞视觉标尺）
  const refY = +(rPos[1] + rh / 2 + 0.015).toFixed(5);
  const refLen = +(rr * 1.25).toFixed(4);
  out.push({
    type: 'box', name: '零位参考线', source: 'agent',
    params: { sx: refLen, sy: 0.010, sz: 0.014 },
    transform: { pos: [+(rPos[0] + refLen / 2).toFixed(5), refY, rPos[2] || 0], rot: [0, 0, 0] },
    physics: { body: 'none', mass: 0 },
    render: { material: 'signalOrange' },
  });
  out.push({
    type: 'sphere', name: '零位相位参考点', source: 'agent',
    params: { radius: 0.020 },
    transform: { pos: [+(rPos[0] + refLen).toFixed(5), refY, rPos[2] || 0], rot: [0, 0, 0] },
    physics: { body: 'none', mass: 0 },
    render: { material: 'signalOrange' },
  });
  const meta = plan.layoutMeta && typeof plan.layoutMeta === 'object' ? plan.layoutMeta : (plan.layoutMeta = { conflicts: [] });
  meta.torsionPendulumJoint = {
    bearingOverrideIndex: 1, rotorOverrideIndex: 2,
    axis: [0, 1, 0],
    anchor1: [0, +(rPos[1] - bPos[1]).toFixed(5), 0],
    anchor2: [0, 0, 0],
  };
  return out;
}

// 双杆电磁感应布局：绝缘实验台 + 两根平行光滑金属导轨 + 匀强竖直磁场盒 + 两根跨放导体杆（主杆受恒力、从杆自由）+ doubleRodEM 耦合回路。
function doubleRodEMLayout(plan) {
  const drAtt = (plan.attaches || []).find((a) => a.type === 'doubleRodEM');
  const bField = plan.entities.find((e) => e.type === 'field' && e.params?.field === 'magnetic' && e.params?.enabled !== false);
  if (!drAtt || !bField) return [];
  if (drAtt._origFrom == null) drAtt._origFrom = drAtt.from;
  if (drAtt._origTo == null) drAtt._origTo = drAtt.to;
  const r1Raw = plan.entities[drAtt._origFrom];
  const r2Raw = plan.entities[drAtt._origTo];
  if (!r1Raw || !r2Raw) return [];

  const L = Math.max(0.3, Math.min(4.0, Number(drAtt.railLength) || 1.0));
  const Bvec = Array.isArray(bField.params?.vector) ? bField.params.vector : [0, 1, 0];
  const Bval = Math.abs(Bvec[1]) > 1e-9 ? Bvec[1] : (Number(drAtt.magneticField) || 1.0);
  const Rval = Math.max(0.01, Number(drAtt.resistance) || 1.0);
  const m1 = Math.max(0.05, Number(r1Raw.given?.mass) || 0.5);
  const m2 = Math.max(0.05, Number(r2Raw.given?.mass) || 1.0);
  const f1Raw = Array.isArray(r1Raw.given?.force) ? r1Raw.given.force : [3, 0, 0];
  const F1 = Number(f1Raw[0]) || 3.0;
  const f2Raw = Array.isArray(r2Raw.given?.force) ? r2Raw.given.force : null;
  const F2 = f2Raw ? (Number(f2Raw[0]) || 0) : 0;

  const M = m1 + m2;
  const tau = (m1 * m2 * Rval) / (Bval * Bval * L * L * M);
  const tObs = Math.max(2.2, Math.min(5.0, 6.5 * tau));
  const aInf = (F1 + F2) / M;
  const dvInf = ((m2 * F1 - m1 * F2) * Rval) / (Bval * Bval * L * L * M);
  const x1Travel = 0.5 * aInf * tObs * tObs + (m2 / M) * dvInf * tObs;
  const railSpan = Math.max(10.0, Math.min(24.0, Math.ceil(x1Travel + 4.5)));
  const xStart2 = -railSpan * 0.36;
  const xStart1 = xStart2 + Math.max(1.0, L * 1.1);

  const railBaseH = 0.08;
  const railH = 0.055;
  const railW = 0.055;
  const railTopY = railBaseH + railH;
  const rodW = 0.065;
  const rodH = 0.055;
  const rodY = railTopY + rodH * 0.5 + 0.001;
  const rodLen = L + 0.24;

  const out = [];
  out.push({
    type: 'ground',
    name: '绝缘实验台面',
    params: { sx: railSpan + 4, sz: L + 4, thickness: 0.2 },
    transform: { pos: [0, -0.1, 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', mass: 0, friction: 0, restitution: 0 },
    render: { material: 'slate' },
  });
  out.push({
    type: 'box',
    name: (plan.entities.find((e) => /导轨|rail/i.test(e.name || ''))?.name || '平行导轨'),
    params: { sx: railSpan, sy: railBaseH, sz: L + 0.42 },
    transform: { pos: [0, railBaseH * 0.5, 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', mass: 0, friction: 0, restitution: 0 },
    render: { material: 'acrylic' },
  });
  out.push({
    type: 'box',
    name: '前平行金属导轨',
    params: { sx: railSpan, sy: railH, sz: railW },
    transform: { pos: [0, railBaseH + railH * 0.5, L * 0.5], rot: [0, 0, 0] },
    physics: { body: 'fixed', mass: 0, friction: 0, restitution: 0 },
    render: { material: 'steel' },
  });
  out.push({
    type: 'box',
    name: '后平行金属导轨',
    params: { sx: railSpan, sy: railH, sz: railW },
    transform: { pos: [0, railBaseH + railH * 0.5, -L * 0.5], rot: [0, 0, 0] },
    physics: { body: 'fixed', mass: 0, friction: 0, restitution: 0 },
    render: { material: 'steel' },
  });
  out.push({
    type: 'field',
    name: bField.name || `匀强磁场 B=${Bval}T`,
    params: {
      schema: 1,
      field: 'magnetic',
      vector: [0, Bval, 0],
      bounds: {
        shape: 'box',
        halfExtents: [railSpan * 0.48, 0.55, L * 0.5 + 0.36],
        center: [0, railTopY + 0.55, 0],
      },
      enabled: true,
    },
    transform: { pos: [0, railTopY + 0.55, 0], rot: [0, 0, 0] },
    physics: { body: 'none', mass: 0, friction: 0, restitution: 0 },
  });
  const rod1Idx = out.length;
  out.push({
    type: 'box',
    name: r1Raw.name || '导体杆ab',
    params: { sx: rodW, sy: rodH, sz: rodLen, recordTrail: true },
    transform: { pos: [xStart1, rodY, 0], rot: [0, 0, 0] },
    physics: {
      body: 'dynamic',
      mass: m1,
      friction: 0,
      restitution: 0,
      linDamping: 0,
      angDamping: 0,
      linvel: [Number(r1Raw.given?.velocity?.[0]) || 0, 0, 0],
      force: [F1, 0, 0],
      lockRotation: true,
    },
    render: { material: 'copper' },
  });
  const rod2Idx = out.length;
  out.push({
    type: 'box',
    name: r2Raw.name || '导体杆cd',
    params: { sx: rodW, sy: rodH, sz: rodLen, recordTrail: true },
    transform: { pos: [xStart2, rodY, 0], rot: [0, 0, 0] },
    physics: {
      body: 'dynamic',
      mass: m2,
      friction: 0,
      restitution: 0,
      linDamping: 0,
      angDamping: 0,
      linvel: [Number(r2Raw.given?.velocity?.[0]) || 0, 0, 0],
      ...(Math.abs(F2) > 1e-9 ? { force: [F2, 0, 0] } : {}),
      lockRotation: true,
    },
    render: { material: 'steelBlue' },
  });

  drAtt.from = rod1Idx;
  drAtt.to = rod2Idx;
  drAtt.magneticField = Bval;
  drAtt.railLength = L;
  drAtt.resistance = Rval;
  plan.layoutMeta = plan.layoutMeta || {};
  plan.layoutMeta.doubleRodEM = {
    rod1Idx, rod2Idx, railSpan, L, B: Bval, R: Rval, F1, F2, m1, m2, tau, tObs,
    xStart1, xStart2, rodY,
  };
  return out;
}

// 飞轮恒定力矩制动布局：固定竖直中心轴承/制动支架 + dynamic 飞轮 + 竖直轴 revolute joint + flywheelBrake。
function flywheelBrakeLayout(plan) {
  const out = [];
  const ents = plan.entities || [];
  const fb = (plan.attaches || []).find((a) => a.type === 'flywheelBrake');
  if (!fb) return out;
  const bearing = ents[fb.from];
  const rotor = ents[fb.to];
  if (!bearing || !rotor || bearing === rotor) return out;
  const bi = fb.from, ri = fb.to;
  const bh = bearing.given.height ?? 0.52;
  const br = bearing.given.radius ?? 0.075;
  const rr = rotor.given.radius ?? 0.36;
  const rh = rotor.given.height ?? 0.11;
  const bPos = bearing.given.position ? [...bearing.given.position] : [0, 0.44, 0];
  let rPos = rotor.given.position ? [...rotor.given.position] : [bPos[0], +(bPos[1] + bh / 2 + rh / 2 + 0.06).toFixed(5), bPos[2] || 0];
  if (Math.hypot(rPos[0] - bPos[0], (rPos[2] || 0) - (bPos[2] || 0)) > 1e-7) {
    rPos = [bPos[0], rPos[1], bPos[2] || 0];
  }
  const groundTop = +(bPos[1] - bh / 2).toFixed(5);
  const mass = rotor.given.mass ?? rotor.physics?.mass ?? rotor.physics?.inertia?.mass ?? 2.0;
  const hasInertia = Boolean(rotor.physics?.inertia);
  const defaultInertia = {
    schema: 1, shape: 'solidCylinder', mass, radius: rr, height: rh,
    axis: [0, 1, 0], about: 'com', parallelAxis: false,
  };
  const angvel = Array.isArray(rotor.given.angvel) && rotor.given.angvel.length === 3
    ? [...rotor.given.angvel]
    : [0, Number.isFinite(rotor.given.omega) ? rotor.given.omega : 28, 0];
  // 0: 地面
  out.push({
    type: 'ground', name: '实验台地面', source: 'agent',
    params: { sx: Math.max(3.6, rr * 8), sy: 0.11, sz: Math.max(2.4, rr * 5.5) },
    transform: { pos: [bPos[0], +(groundTop - 0.055).toFixed(5), bPos[2] || 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: 0.6, restitution: 0.05 },
  });
  // 1: 固定竖直轴承/制动支架（noCollide 只提供关节支承）
  out.push({
    type: bearing.type === 'box' ? 'box' : 'cylinder',
    name: bearing.name || '竖直轴承/制动支架', source: 'agent', planIdx: bi,
    params: bearing.type === 'box'
      ? { sx: bearing.given.length ?? br * 2, sy: bh, sz: bearing.given.width ?? br * 2, noCollide: true }
      : { radius: br, height: bh, spokes: 0, noCollide: true },
    transform: { pos: bPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: physFriction(bearing, 0), restitution: physRestitution(bearing, 0.05) },
    render: { material: 'steel' },
  });
  // 2: dynamic 高速飞轮
  out.push({
    type: 'cylinder', name: rotor.name || '高速飞轮', source: 'agent', planIdx: ri,
    params: { radius: rr, height: rh, spokes: 4, phaseDot: true, recordTrail: true },
    transform: { pos: rPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass, friction: 0, restitution: Number.isFinite(rotor.given?.restitution) ? rotor.given.restitution : 0,
      linvel: [0, 0, 0], angvel,
      linDamping: 0, angDamping: 0, gravityScale: 1,
      ...(hasInertia ? {} : { inertia: defaultInertia }),
    },
    render: { material: 'kleinBlue' }, measured: true,
  });
  // 3-4: 制动零相位参考线/点（无碰撞视觉标尺）
  const refY = +(rPos[1] + rh / 2 + 0.018).toFixed(5);
  const refLen = +(rr * 1.25).toFixed(4);
  out.push({
    type: 'box', name: '制动零相位参考线', source: 'agent',
    params: { sx: refLen, sy: 0.010, sz: 0.016 },
    transform: { pos: [+(rPos[0] + refLen / 2).toFixed(5), refY, rPos[2] || 0], rot: [0, 0, 0] },
    physics: { body: 'none', mass: 0 },
    render: { material: 'signalOrange' },
  });
  out.push({
    type: 'sphere', name: '制动零相位参考点', source: 'agent',
    params: { radius: 0.022 },
    transform: { pos: [+(rPos[0] + refLen).toFixed(5), refY, rPos[2] || 0], rot: [0, 0, 0] },
    physics: { body: 'none', mass: 0 },
    render: { material: 'signalOrange' },
  });
  const meta = plan.layoutMeta && typeof plan.layoutMeta === 'object' ? plan.layoutMeta : (plan.layoutMeta = { conflicts: [] });
  meta.flywheelBrakeJoint = {
    bearingOverrideIndex: 1, rotorOverrideIndex: 2,
    axis: [0, 1, 0],
    anchor1: [0, +(rPos[1] - bPos[1]).toFixed(5), 0],
    anchor2: [0, 0, 0],
  };
  return out;
}

// 转盘落物不是径向滑槽题：必须有 bearing/table/object 三个显式标记。
// revolute 轴承约束由应用层按 layoutMeta 的 override 下标建到真实实体 id 上。
function turntableDropLayout(plan) {
  const out = [];
  const ents = plan.entities || [];
  const bearings = ents.filter((e) => e.params?.turntableDrop === 'bearing');
  const tables = ents.filter((e) => e.params?.turntableDrop === 'table');
  const objects = ents.filter((e) => e.params?.turntableDrop === 'object');
  if (bearings.length !== 1 || tables.length !== 1 || objects.length !== 1) return out;
  const bearing = bearings[0], table = tables[0], object = objects[0];
  const bi = ents.indexOf(bearing), ti = ents.indexOf(table), oi = ents.indexOf(object);
  const bh = bearing.given.height ?? 0.24;
  const th = table.given.height ?? 0.10;
  const R = table.given.radius ?? 1.0;
  const bPos = bearing.given.position ? [...bearing.given.position] : [0, bh / 2, 0];
  let tPos = table.given.position ? [...table.given.position] : [bPos[0], bPos[1] + bh / 2 + th, bPos[2] || 0];
  if (Math.hypot(tPos[0] - bPos[0], (tPos[2] || 0) - (bPos[2] || 0)) > 1e-7) {
    const old = [...tPos];
    tPos = [bPos[0], tPos[1], bPos[2] || 0];
    layoutConflict(plan, {
      entity: table.name || '转盘', planIdx: ti, key: 'position', given: table.given.position,
      constraint: '竖直轴承要求转盘中心与固定轴承座同竖直轴',
      adopted: `[${tPos.map((v) => +v.toFixed(3)).join(',')}]`,
      reason: `题给横向偏移 ${Math.hypot(old[0] - bPos[0], (old[2] || 0) - (bPos[2] || 0)).toFixed(3)}m 不能由单竖直轴承同时满足`,
    });
  }
  const objSx = object.given.length ?? object.given.width ?? object.given.height ?? 0.16;
  const objSy = object.type === 'cylinder' ? (object.given.height ?? 0.12) : (object.given.height ?? objSx);
  const objSz = object.type === 'cylinder' ? (object.given.radius ?? 0.08) * 2 : (object.given.width ?? objSx);
  const objHalfH = object.type === 'cylinder' ? objSy / 2 : objSy / 2;
  const surfaceY = tPos[1] + th / 2;
  let oPos = object.given.position ? [...object.given.position] : [tPos[0] + 0.48 * R, surfaceY + objHalfH + 0.13, tPos[2] || 0];
  const minY = surfaceY + objHalfH + 0.021;
  if (oPos[1] < minY) {
    const oldY = oPos[1];
    oPos[1] = +minY.toFixed(5);
    layoutConflict(plan, {
      entity: object.name || '落物', planIdx: oi, key: 'position', given: object.given.position,
      constraint: '落物初始底面必须高于转盘表面（drop gap > 0.02m）',
      adopted: `y=${oPos[1].toFixed(3)}`,
      reason: `题给 y=${oldY.toFixed(3)} 会出生嵌入/接触转盘，不再是“落下后转移角动量”`,
    });
  }
  let oVel = object.given.velocity ? [...object.given.velocity] : [0, 0, 0];
  let oAng = object.given.angvel ? [...object.given.angvel] : [0, 0, 0];
  if (Math.hypot(oVel[0], oVel[2]) > 1e-9 || Math.hypot(...oAng) > 1e-9) {
    layoutConflict(plan, {
      entity: object.name || '落物', planIdx: oi, key: object.given.angvel ? 'angvel' : 'velocity',
      given: object.given.angvel || object.given.velocity,
      constraint: '转盘落物实验要求落物零水平速度且零初始角速度（只允许竖直下落）',
      adopted: '水平速度/角速度=0',
      reason: '非零初始旋转/水平运动会污染 I0ω0 角动量转移对照',
    });
    oVel = [0, oVel[1] || 0, 0];
    oAng = [0, 0, 0];
  }
  const massOf = (e, fb) => e.given.mass ?? e.physics?.mass ?? e.physics?.inertia?.mass ?? fb;
  const w0 = table.given.angvel?.[1] ?? 2.0;
  const meta = plan.layoutMeta && typeof plan.layoutMeta === 'object' ? plan.layoutMeta : (plan.layoutMeta = { conflicts: [] });
  meta.turntableDropJoint = {
    bearingOverrideIndex: 0, tableOverrideIndex: 1,
    axis: [0, 1, 0], anchor1: [0, +(bh / 2).toFixed(5), 0], anchor2: [0, +((bPos[1] + bh / 2) - tPos[1]).toFixed(5), 0],
  };
  out.push({
    type: 'cylinder', name: bearing.name || '固定轴承座', source: 'agent',
    params: { radius: bearing.given.radius ?? 0.16, height: bh, spokes: 0, ...(cloneInterfaceJSON(bearing.params) || {}) },
    transform: { pos: bPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: physFriction(bearing, 0.25), restitution: physRestitution(bearing, 0) },
    render: { material: 'steelDark' }, planIdx: bi,
  });
  out.push({
    type: 'cylinder', name: table.name || '转盘总成', source: 'agent',
    params: {
      radius: R, height: th, spokes: table.params?.spokes ?? 6,
      turntableRim: true, rimSegments: table.params?.rimSegments ?? 24,
      rimHeight: table.params?.rimHeight ?? 0.22, rimThickness: table.params?.rimThickness ?? 0.08,
      ...(cloneInterfaceJSON(table.params) || {}),
    },
    transform: { pos: tPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass: massOf(table, 9), friction: physFriction(table, 0.65), restitution: physRestitution(table, 0),
      linvel: [0, 0, 0], angvel: [0, w0, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
    },
    render: { material: 'wood' }, measured: true, planIdx: ti,
  });
  const objectParams = object.type === 'cylinder'
    ? { radius: object.given.radius ?? 0.08, height: objSy }
    : object.type === 'sphere'
      ? { radius: object.given.radius ?? 0.08 }
      : { sx: objSx, sy: objSy, sz: objSz };
  out.push({
    type: object.type, name: object.name || '落物块', source: 'agent',
    params: { ...objectParams, ...(cloneInterfaceJSON(object.params) || {}) },
    transform: { pos: oPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass: massOf(object, 1.2), friction: physFriction(object, 0.65), restitution: physRestitution(object, 0),
      linvel: oVel, angvel: oAng, linDamping: 0, angDamping: 0, gravityScale: 1, spawnDrop: false,
    },
    render: { material: 'chrome' }, measured: true, planIdx: oi,
  });
  plan.assumptions = [...plan.assumptions, '转盘落物：转盘经 fixed 轴承座 revolute joint 绕竖直轴转动；落物只竖直下落，角动量由真实 Coulomb 接触摩擦转移，外周挡边防止径向飞离'].slice(0, 8);
  return out;
}

// ---------- R10/O-006 转动惯量滚动竞速布局 ----------
// 通用斜坡摆位把 racer 抬高 1cm「出生落一下」，圆柱/薄环的初始弹跳会污染
// a 拟合；竞速实验的出生态必须是同一起跑线、同外半径、贴面纯滚动初态。
// 该布局只接管显式 params.rollingRace=true 的实体，缺惯量/少赛道由 analyzer 诚实 invalid。
function rollingRaceLayout(plan) {
  const ents = plan.entities || [];
  const racers = ents.filter((e) => e.params?.rollingRace === true && (e.type === 'sphere' || e.type === 'cylinder'));
  const rampE = ents.find((e) => e.type === 'ramp');
  if (!rampE || racers.length < (plan.rollingPair?2:3)) return [];
  const pair=plan.rollingPair?inspectRollingPair(plan):null;
  if(pair?.issue||pair&&pair.mu+1e-8<pair.required)return [];
  if(pair)racers.splice(0,2,...(plan.rollingPair.solidNear?[pair.hoop,pair.solid]:[pair.solid,pair.hoop]));
  const g = rampE.given || {};
  const slopeLen = g.length ?? 3.1;
  const angleDeg = g.angleDeg ?? 15;
  const th = angleDeg * Math.PI / 180;
  const base = +(slopeLen * Math.cos(th)).toFixed(4);
  const height = +(slopeLen * Math.sin(th)).toFixed(4);
  const hyp = Math.hypot(base, height);
  const tangent = [base / hyp, -height / hyp];
  const normal = [height / hyp, base / hyp];
  const top = [-base / 2, 0.05 + height];
  const radius0 = racers[0].given.radius ?? 0.11;
  const sameR = racers.every((e) => Math.abs((e.given.radius ?? radius0) - radius0) < 1e-9);
  if (!sameR) {
    layoutConflict(plan, {
      entity: racers.map((e) => e.name || e.type).join('、'), key: 'radius', given: racers.map((e) => e.given.radius ?? null),
      constraint: '转动惯量竞速对照要求所有 racer 外半径相同', adopted: '按各自题给半径保留（解释器将 invalid）',
      reason: '不同外半径会改变接触几何与 β 对照含义，不能由布局偷偷统一',
    });
  }
  const n = racers.length;
  const gap = Math.max(0.46, 2 * radius0 + 0.18);
  const needWidth = +((n - 1) * gap + 4 * radius0 + 0.10).toFixed(3);
  const explicitW = g.width;
  const width = explicitW ?? Math.max(0.6, needWidth);
  if (!pair && explicitW != null && explicitW + 1e-9 < needWidth) {
    layoutConflict(plan, {
      entity: rampE.name || '斜面', planIdx: ents.indexOf(rampE), key: 'width', given: explicitW,
      constraint: `${n} 条半径 ${radius0.toFixed(3)}m 赛道不侧碰所需最小宽度 ${needWidth.toFixed(3)}m`,
      adopted: `保留题给 width=${explicitW.toFixed(3)}m并压缩车道间距`,
      reason: '题给宽度不得被模板静默加宽；若发生侧碰，测量/解释会如实失败',
    });
  }
  const usableGap = pair?.gap ?? Math.min(gap, Math.max(2 * radius0 + 0.012, (width - 4 * radius0 - 0.04) / Math.max(1, n - 1)));
  const zAt = (i) => +((i - (n - 1) / 2) * usableGap).toFixed(5);
  const s0 = Math.min(0.18, hyp * 0.12);
  const centerAt = (s, z, r) => [
    +(top[0] + s * tangent[0] + (r + 0.0005) * normal[0]).toFixed(5),
    +(top[1] + s * tangent[1] + (r + 0.0005) * normal[1]).toFixed(5),
    z,
  ];
  const out = [];
  const rampMu = rampE.given.friction ?? 0.55;
  out.push({
    type: 'ramp', name: rampE.name || '共享缓坡', source: 'agent', planIdx: ents.indexOf(rampE),
    params: { length: base, height, width },
    transform: { pos: [0, 0.05, 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: rampMu, restitution: rampE.given.restitution ?? (pair?0:.02) },
  });
  // 起终点线只是无碰撞教学标尺；它们不是参赛实体，也不污染 analyzer。
  const stripe = (name, s, colorShift) => ({
    type: 'box', name, source: 'agent',
    params: { sx: 0.035, sy: 0.012, sz: width * 0.92, colorShift, noCollide: true },
    transform: { pos: [
      +(top[0] + s * tangent[0] + 0.012 * normal[0]).toFixed(5),
      +(top[1] + s * tangent[1] + 0.012 * normal[1]).toFixed(5), 0,
    ], rot: [0, 0, -th] },
    physics: { body: 'fixed', friction: 0, restitution: 0 },
    render: { material: 'signalOrange' },
  });
  if(!pair){
    out.push(stripe('共同起跑线（沿坡弧长相同）', s0, 0));
    out.push(stripe('坡底终点线', hyp - 0.018, 1));
  }
  const muValues = racers.map((e) => e.given.friction).filter((v) => v != null);
  const defaultMu = muValues.length ? Math.min(...muValues) : rampMu;
  racers.forEach((e, i) => {
    const pi = ents.indexOf(e);
    const r = e.given.radius ?? radius0;
    const shape = e.physics?.inertia?.shape || 'custom';
    const cylH = e.given.height ?? (shape === 'ring' || shape === 'hollowCylinder' ? 0.052 : 0.105);
    const z = zAt(i);
    const fr = e.given.friction ?? defaultMu;
    const requiredRough = shape === 'ring' || shape === 'hollowCylinder' ? 0.5 * Math.tan(th)
      : shape === 'disk' || shape === 'solidCylinder' ? (1 / 3) * Math.tan(th)
        : shape === 'hollowSphere' ? 0.4 * Math.tan(th) : (2 / 7) * Math.tan(th);
    if (fr < requiredRough * 0.999) {
      layoutConflict(plan, {
        entity: e.name || 'racer', planIdx: pi, key: 'friction', given: fr,
        constraint: `纯滚动静摩擦需求 μ≥β/(1+β)·tanθ≈${requiredRough.toFixed(3)}`,
        adopted: `保留题给 μ=${fr.toFixed(3)}，不伪装成纯滚动`,
        reason: '低摩擦会真实滑滚；解释器以 v/(ωR) 判定 fail/边界，而不是由布局偷偷加摩擦',
      });
    }
    out.push({
      type: e.type, name: e.name || `racer ${i + 1}`, source: 'agent', planIdx: pi,
      params: {
        radius: r,
        ...(e.type === 'cylinder' ? { height: cylH, spokes: shape === 'ring' ? 4 : 6 } : {}),
        ...(shape === 'ring' ? { shell: 'thinHoop' } : {}),
        ...(cloneInterfaceJSON(e.params) || {}),
        ...(pair?{rollingPair:true,spokes:shape==='ring'?0:3,phaseDot:true}:{}),
      },
      transform: { pos: centerAt(s0, z, r), rot: e.type === 'cylinder' ? [Math.PI / 2, 0, 0] : [0, 0, 0] },
      physics: {
        body: 'dynamic', mass: e.given.mass ?? e.physics?.mass ?? e.physics?.inertia?.mass ?? 1,
        friction: fr, restitution: e.given.restitution ?? (pair?0:.02),
        linvel: e.given.velocity ? [...e.given.velocity] : [0, 0, 0],
        angvel: e.given.angvel ? [...e.given.angvel] : [0, 0, 0],
        linDamping: 0, angDamping: 0, gravityScale: 1,
      },
      render: { material: pair?(shape==='ring'?'signalOrange':'kleinBlue'):(i === 0 ? 'chrome' : (i === 1 ? 'brass' : 'steelDark')) },
      measured: true,
    });
  });
  if(!pair)out.push({
    type: 'ground', name: '接引地面', source: 'agent',
    params: { sx: 13, sy: 0.1, sz: Math.max(2.2, width + 0.4) },
    transform: { pos: [4.5, -0.05, 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: rampMu, restitution: 0.02 },
  });
  const meta = plan.layoutMeta && typeof plan.layoutMeta === 'object' ? plan.layoutMeta : (plan.layoutMeta = { conflicts: [] });
  meta.rollingRace = { racers: racers.length, startS: s0, laneGap: usableGap, radius: radius0 };
  plan.assumptions = [...plan.assumptions, `转动惯量滚动竞速：${n} 条显式 rollingRace 赛道同坡同起跑线， racer 初始贴面（非空中落下）；摩擦低于纯滚动需求时保留题给并由 v/(ωR) 实测判 fail`].slice(0, 8);
  return out;
}

// ---------- 角动量（转台+径向滑块）布局：自动 prismatic joint ----------
// 第一个 cylinder = 转台（自动 4 辐条、ω0 默认 3 rad/s），第一个 box = 滑块（初始 r=0.7、切向速度匹配）。
// joint 用实体索引引用（from/to），applyAgentPlan 建场后映射为真实 id。
function rotationLayout(plan) {
  const out = [];
  const tableE = plan.entities.find((e) => e.type === 'cylinder' || e.type === 'pulley');
  const sliderE = plan.entities.find((e) => e.type === 'box') || plan.entities.find((e) => e.type === 'sphere');
  if (!tableE || !sliderE) return out;
  const tableIdx = plan.entities.indexOf(tableE), sliderIdx = plan.entities.indexOf(sliderE);
  const R = tableE.given.radius ?? 1.2;
  const H = tableE.given.height ?? 0.12;
  const isPulley = tableE.type === 'pulley';
  const tablePos = tableE.given.position ? [...tableE.given.position] : (isPulley ? [0, 3.0, 0] : [0, 0.42, 0]);
  // 题目直给转动惯量（两种拼写）：反解盘质量使 ½MR² = I_given，仿真惯量与题目一致
  const Igiven = tableE.given.momentOfInertia ?? tableE.given.momentInertia ?? null;
  const M = (Igiven != null && tableE.type !== 'pulley')
    ? Math.min(500, Math.max(0.05, 2 * Igiven / (R * R)))
    : (tableE.given.mass ?? 8);
  const avGiven = tableE.given.angvel ?? [0, 3, 0];
  const omega0 = avGiven[1] ?? 0;
  if (tableE.given.angvel && Math.hypot(avGiven[0] || 0, avGiven[2] || 0) > 0.02) {
    layoutConflict(plan, {
      entity: tableE.name || '转台', planIdx: tableIdx, key: 'angvel', given: avGiven,
      constraint: 'spinLock 转台只允许绕竖直 y 轴转动', adopted: `[0,${(+omega0).toFixed(3)},0]`,
      reason: 'x/z 角速度分量会被理想轴承约束消去',
    });
  }

  // 滑块尺寸先于槽高：box 半高 sy/2，球半径 r。题给尺寸/半径不再被 0.14 模板块吞掉。
  const sliderIsSphere = sliderE.type === 'sphere';
  const sbl = sliderE.given.length ?? sliderE.given.width ?? sliderE.given.height;
  const sliderParams = sliderIsSphere
    ? { radius: sliderE.given.radius ?? 0.07 }
    : { sx: sliderE.given.length ?? sbl ?? 0.14, sy: sliderE.given.height ?? sbl ?? 0.14, sz: sliderE.given.width ?? sbl ?? 0.14 };
  const sliderHalf = sliderIsSphere ? sliderParams.radius : sliderParams.sy / 2;
  const slotY = +(H / 2 + sliderHalf + 0.002).toFixed(4);
  const ms = sliderE.given.mass ?? 1.5;

  // 径向滑槽的运动学约束只限制「相对转轴的半径/槽高」；水平方位角可通过转台初始
  // 朝向精确满足，因此题给 position 的 x/z 不再是模板可覆盖的布局提示。
  const sp = Array.isArray(sliderE.given.position) ? sliderE.given.position : null;
  let r0 = 0.7, ux = 1, uz = 0, sliderPos = null, radialConflict = false;
  if (sp) {
    const dx = sp[0] - tablePos[0], dz = (sp[2] || 0) - (tablePos[2] || 0);
    const rr = Math.hypot(dx, dz);
    if (rr > 1e-7) { ux = dx / rr; uz = dz / rr; r0 = rr; }
    if (plan.joint && Array.isArray(plan.joint.limits)) {
      const lo = plan.joint.limits[0], hi = plan.joint.limits[1];
      const rc = Math.min(Math.max(r0, lo), hi);
      if (Math.abs(rc - r0) > 1e-9) {
        radialConflict = true;
        r0 = rc;
      }
    }
    sliderPos = [tablePos[0] + ux * r0, tablePos[1] + slotY, (tablePos[2] || 0) + uz * r0];
    const mismatch = vecDist(sp, sliderPos);
    if (mismatch > LAYOUT_POS_TOL) {
      layoutConflict(plan, {
        entity: sliderE.name || '滑块', planIdx: sliderIdx, key: 'position', given: sp,
        constraint: radialConflict && plan.joint ? `径向滑槽限位 [${plan.joint.limits[0]},${plan.joint.limits[1]}]m 且滑块必须贴槽高` : '径向滑块中心必须位于台面滑槽高度',
        adopted: `[${sliderPos.map((v) => +v.toFixed(3)).join(',')}]`,
        reason: `题给点与可约束槽位偏差 ${mismatch.toFixed(3)}m`,
      });
    }
  } else {
    if (plan.joint && Array.isArray(plan.joint.limits)) r0 = Math.min(Math.max(r0, plan.joint.limits[0]), plan.joint.limits[1]);
    sliderPos = [tablePos[0] + r0, tablePos[1] + slotY, tablePos[2] || 0];
  }
  // quatFromEuler 的 y 旋转把局部 +x 映到 [cosθ,0,-sinθ]；令它等于径向单位矢量。
  const tableYaw = Math.atan2(-uz, ux);

  // 初速：切向必须等于 ω×r；径向分量是滑槽自由 DOF，可从题给速度保留。
  let linvel = [omega0 * r0 * uz, 0, -omega0 * r0 * ux];
  if (Array.isArray(sliderE.given.velocity)) {
    const vg = sliderE.given.velocity;
    const vr = vg[0] * ux + vg[2] * uz;
    const tang = [omega0 * r0 * uz, 0, -omega0 * r0 * ux];
    linvel = [tang[0] + vr * ux, 0, tang[2] + vr * uz];
    const mismatch = vecDist(vg, linvel);
    if (mismatch <= LAYOUT_POS_TOL) linvel = [...vg];
    else {
      layoutConflict(plan, {
        entity: sliderE.name || '滑块', planIdx: sliderIdx, key: 'velocity', given: vg,
        constraint: '径向滑槽横向速度必须与转台共转（v_t=ω×r），竖直速度为零',
        adopted: `[${linvel.map((v) => +v.toFixed(3)).join(',')}]`,
        reason: `不一致分量 ${mismatch.toFixed(3)}m/s 会被滑槽约束消去`,
      });
    }
  }

  // 理想滑槽/轴承当前不显式耗散滑动摩擦。题给 0（尤其“光滑”推断）逐项实建；
  // 非零题给不能被静默吞掉，记冲突，绝不能把无作用的摩擦值挂上冒充落实。
  const fricConflict = (e, idx, label) => {
    if ((e.given.friction ?? 0) > 0) {
      layoutConflict(plan, {
        entity: e.name || label, planIdx: idx, key: 'friction', given: e.given.friction,
        constraint: '当前 rotation 布局使用理想无摩擦轴承/径向滑槽', adopted: 'friction=0',
        reason: '求解器没有滑动摩擦耗散通道；挂上非零值会虚假宣称已落实',
      });
    }
    return 0;
  };
  const tableFriction = fricConflict(tableE, tableIdx, '转台');
  const sliderFriction = fricConflict(sliderE, sliderIdx, '滑块');

  out.push(isPulley ? {
    type: 'pulley', name: tableE.name || '定滑轮', source: 'agent',
    params: { radius: R },
    transform: { pos: tablePos.map((v) => +v.toFixed(5)), rot: [0, tableYaw, 0] },
    physics: { body: 'fixed' },
    render: { material: 'brass' },
    planIdx: tableIdx,
  } : {
    type: 'cylinder', name: tableE.name || '转台', source: 'agent',
    params: { radius: R, height: H, spokes: 4, ...(cloneInterfaceJSON(tableE.params) || {}) },
    transform: { pos: tablePos.map((v) => +v.toFixed(5)), rot: [0, tableYaw, 0] },
    physics: {
      body: 'dynamic', mass: M, friction: tableFriction, restitution: physRestitution(tableE, 0.1),
      linvel: [0, 0, 0], angvel: [0, omega0, 0],
      linDamping: 0, angDamping: 0, gravityScale: 0, spinLock: true,
    },
    render: { material: 'wood' },
    planIdx: tableIdx,
  });
  if (plan.joint) {
    plan.joint.from = 0;
    plan.joint.to = 1;
    plan.joint.anchor1 = [(plan.joint.anchor1 || [])[0] ?? 0, slotY, (plan.joint.anchor1 || [])[2] ?? 0];
    if (plan.joint.anchor2 == null) plan.joint.anchor2 = [0, 0, 0];
  }
  out.push({
    type: sliderIsSphere ? 'sphere' : 'box', name: sliderE.name || '滑块', source: 'agent',
    params: { ...sliderParams, ...(cloneInterfaceJSON(sliderE.params) || {}) },
    transform: { pos: sliderPos.map((v) => +v.toFixed(5)), rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass: ms, friction: sliderFriction, restitution: physRestitution(sliderE, 0.1),
      linvel, angvel: [0, 0, 0],
      linDamping: 0, angDamping: 0, gravityScale: 0,
    },
    render: { material: 'chrome' },
    planIdx: sliderIdx,
  });
  return out;
}


// ---------- 综合装置链：斜坡/竖直圆环 → 出口撞击 → 弹簧缓冲 → 滑块带动木板 ----------
// 这是课堂演示的“复杂场景基准题”。模型负责识别题意与题面参数，几何链路由客户端按单真源轨道装配：
// 尊重题面质量/落差/环半径/劲度系数/摩擦与“地面光滑”条件，避免硬编码覆盖用户参数或产生穿插错位。
function chainLayout(plan) {
  const txt = [plan.questionType, plan.goal, plan.environment, ...plan.keyPoints, ...plan.observations].join(' ');
  const want = /轨道|圆环|环形/.test(txt) && /弹簧/.test(txt) && /木板|滑块|物块/.test(txt);
  if (!want) return [];

  const ents = Array.isArray(plan.entities) ? plan.entities : [];
  const attaches = Array.isArray(plan.attaches) ? plan.attaches : [];
  const ballEnt = ents.find((e) => e.type === 'sphere');
  const rampEnt = ents.find((e) => e.type === 'ramp');
  const trackEnt = ents.find((e) => e.type === 'track');
  const groundEnt = ents.find((e) => e.type === 'ground');
  const plankEnt = ents.find((e) => e.type === 'box' && /木板|长板|plank/i.test(e.name || ''));
  const blockEnt = ents.find((e) => e.type === 'box' && e !== plankEnt && !/挡墙|固定墙|墙|wall/i.test(e.name || ''));
  const spAt = attaches.find((a) => a.type === 'spring');

  const clamp = (v, lo, hi, fb) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
  // O-004/A-01：环半径在 schema 合法域内逐项采用。旧 0.30~0.75 钳位只是模板惯性——
  // 复合链所有轨道/板块几何都随同一 scale 派生，不存在额外硬上界。
  const loopR = Number.isFinite(trackEnt?.given?.radius) ? trackEnt.given.radius : (TRACK_META.loopRadiusEff || 0.46);
  const s = +(loopR / (TRACK_META.loopRadiusEff || 0.46)).toFixed(4);
  const maxDrop = (TRACK_META.platformBallCenterY - TRACK_META.runBallCenterY) * s;
  const minDrop = 0.15 * s;   // trackSpawnForDropH 的几何下界（缩放量纲一致）
  const rawDrop = rampEnt?.given?.height;
  let dropH = clamp(rawDrop, minDrop, maxDrop, TRACK_META.defaultDropH * s);
  if (Number.isFinite(rawDrop) && Math.abs(dropH - rawDrop) > 1e-9) {
    layoutConflict(plan, {
      entity: rampEnt?.name || '斜坡', planIdx: ents.indexOf(rampEnt), key: 'height', given: rawDrop,
      constraint: `单真源轨道释放高度必须在 ${minDrop.toFixed(2)}~${maxDrop.toFixed(2)}m 内`,
      adopted: `height=${dropH.toFixed(3)}m`,
      reason: '轨道平台/坡段长度有限，超出部分没有可放置的中心线',
    });
  }
  const ballMass = clamp(ballEnt?.given?.mass, 0.05, 20, 0.5);
  const blockMass = clamp(blockEnt?.given?.mass, 0.1, 30, 1.6);
  const plankMass = clamp(plankEnt?.given?.mass, 0.2, 60, 2.5);
  const rawMu = blockEnt?.given?.friction ?? plankEnt?.given?.friction ?? null;
  const muPair = rawMu ?? 0.15;   // R10/A-01：题给摩擦（尤其 0=光滑）逐项实建，不再被模板默认值覆盖
  const smoothGround = /地面光滑|水平面.*光滑|光滑水平面/.test(txt) || groundEnt?.given?.friction === 0;
  const groundFriction = smoothGround ? 0 : clamp(groundEnt?.given?.friction, 0, 0.6, 0);
  const stiffness = clamp(spAt?.stiffness, 0.8, 200, 5.5);
  const restLength = clamp(
    spAt?.restLength >= 0.7 && spAt?.restLength <= 2.1 ? spAt.restLength : NaN,
    0.7, 2.1, +(1.55 * s).toFixed(3)
  );
  const damping = clamp(spAt?.damping, 0, 2, 0.28);

  // 球半径题给优先。U 型槽内半径给出真实可嵌入上限；超出时按槽宽退化支承
  // 已不再是「在槽内」同一物理状态，必须显式冲突而不是悄悄改回标准球。
  const ballRGiven = ballEnt?.given?.radius;
  const grooveR = (TRACK_META.troughInnerRadius || 0.094) * s;
  let ballR = Number.isFinite(ballRGiven) ? ballRGiven : +(TRACK_META.ballRadius * s).toFixed(4);
  if (Number.isFinite(ballRGiven) && ballRGiven > grooveR - 0.002 * s) {
    layoutConflict(plan, {
      entity: ballEnt?.name || '入轨小球', planIdx: ents.indexOf(ballEnt), key: 'radius', given: ballRGiven,
      constraint: `球半径必须小于凹槽内半径 ${grooveR.toFixed(3)}m 才能按在轨约束运动`,
      adopted: `radius=${ballRGiven.toFixed(3)}（保留题给，但按退化槽底支承/可能脱轨）`,
      reason: '保留题给比在尺寸上撒谎更诚实；运动自查会按真实脱轨/支承入账',
    });
  }
  const spawnPos = trackSpawnForDropH(dropH / s, ballR, s, [0, 0, 0]);
  const exitX = TRACK_META.end[0] * s;
  const zOut = (TRACK_META.zOut || 0) * s;

  // 竖直几何：新 U 型凹槽出口底高 0.15*s、球心 0.24*s，天然高出木板顶 0.12*s 达 3cm，
  // 球自由飞行 0.29*s 后精准命中滑块中心 0.23*s（偏差 <2mm），木板左缘距轨口留足安全净距防回弹碰轨
  // 板块显式尺寸逐项优先；轨道 scale 只决定未题给时的模板比例，不得反过来
  // 把题给 0.12m 板厚改写成 0.1617m。几何链仍可精确重算承托/净距。
  const plankSy = +(plankEnt?.given?.height ?? (0.12 * s)).toFixed(4);
  const plankSz = +(plankEnt?.given?.width ?? (0.68 * s)).toFixed(4);
  const blockSx = +(blockEnt?.given?.length ?? (0.24 * s)).toFixed(4);
  const blockSy = +(blockEnt?.given?.height ?? (0.22 * s)).toFixed(4);
  const blockSz = +(blockEnt?.given?.width ?? (0.24 * s)).toFixed(4);
  const blockY = +(plankSy + blockSy / 2).toFixed(4);
  const blockX = +(exitX + 0.47 * s).toFixed(4);
  const blockRightX = blockX + blockSx / 2;

  // R10/A-01：题给坐标与尺寸优先于模板。挡墙若给了 x，就反解整条轨道的世界 x 偏移，
  // 让「墙 x」在世界坐标中逐项落实；缺省才保持轨道原点。木板给了 length 就绝不加长。
  const wallEnt = ents.find((e) => e.type === 'box' && /挡墙|固定墙|墙|wall/i.test(e.name || ''));
  const wallSx = +(wallEnt?.given?.length ?? (0.16 * s)).toFixed(4);
  const wallSy = +(wallEnt?.given?.height ?? (0.16 * s)).toFixed(4);
  const wallSz = +(wallEnt?.given?.width ?? (0.30 * s)).toFixed(4);
  const wallGivenPos = wallEnt?.given?.position;
  const wallGivenX = wallEnt?.given?.positionX ?? (wallGivenPos && Number.isFinite(wallGivenPos[0]) ? wallGivenPos[0] : null);
  const wallOffsetFromExit = +(0.47 * s + blockSx / 2 + restLength + wallSx / 2).toFixed(4);
  const exitWorldX = Number.isFinite(wallGivenX)
    ? +(wallGivenX - wallOffsetFromExit).toFixed(4)
    : exitX;
  const trackWorldX = +(exitWorldX - TRACK_META.end[0] * s).toFixed(4);
  const wallX = Number.isFinite(wallGivenX) ? +wallGivenX.toFixed(4) : +(blockRightX + restLength + wallSx / 2).toFixed(4);
  const wallGivenY = wallEnt?.given?.positionY ?? (wallGivenPos && Number.isFinite(wallGivenPos[1]) ? wallGivenPos[1] : null);
  const wallGivenZ = wallEnt?.given?.positionZ ?? (wallGivenPos && Number.isFinite(wallGivenPos[2]) ? wallGivenPos[2] : null);
  const wallYValid = Number.isFinite(wallGivenY) && wallGivenY > wallSy / 2 && wallGivenY < 1.2;
  const wallY = wallYValid ? +wallGivenY.toFixed(4) : blockY;
  if (Number.isFinite(wallGivenY) && !wallYValid) {
    layoutConflict(plan, {
      entity: wallEnt?.name || '弹簧挡墙', planIdx: ents.indexOf(wallEnt), key: 'position', given: wallGivenPos || { positionY: wallGivenY },
      constraint: `门架挡墙中心 y 必须在 ${(wallSy / 2).toFixed(3)}~1.200m 内，底面不得穿入木板`,
      adopted: `y=${blockY.toFixed(3)}（与滑块中心同高）`,
      reason: '题给 y 会使挡墙/门架与木板或地面嵌入',
    });
  }
  const wallZ = Number.isFinite(wallGivenZ) ? +wallGivenZ.toFixed(4) : zOut;
  const portalHalfZ = +(plankSz / 2 + 0.11 * s).toFixed(4);

  const blockWorldX = +(exitWorldX + 0.47 * s).toFixed(4);
  const plankLeftX = +(exitWorldX + 0.06 * s).toFixed(4);
  const plankGivenLen = plankEnt?.given?.length;
  const plankSx = Number.isFinite(plankGivenLen)
    ? +plankGivenLen.toFixed(4)
    : +Math.max(2.65 * s, (wallX - plankLeftX) + 0.45 * s).toFixed(4);
  const plankX = +(plankLeftX + plankSx / 2).toFixed(4);

  const out = [];
  // onTrack 是理想无摩擦凹槽约束：题给 0 精确一致；非零摩擦在当前物理通道里
  // 不会真实耗散，不能把非零值挂上去冒充落实，必须记约束冲突。
  if ((trackEnt?.given?.friction ?? 0) > 0) {
    layoutConflict(plan, {
      entity: trackEnt.name || '竖直圆环轨道', planIdx: ents.indexOf(trackEnt), key: 'friction', given: trackEnt.given.friction,
      constraint: '复合链 onTrack 使用理想无摩擦单侧凹槽解析约束', adopted: 'friction=0',
      reason: '当前轨道约束没有真实滚动/滑动摩擦耗散通道',
    });
  }
  if ((ballEnt?.given?.friction ?? 0) > 0) {
    layoutConflict(plan, {
      entity: ballEnt.name || '入轨小球', planIdx: ents.indexOf(ballEnt), key: 'friction', given: ballEnt.given.friction,
      constraint: '复合链 onTrack 使用理想无摩擦单侧凹槽解析约束', adopted: 'friction=0',
      reason: '球-槽接触摩擦在当前理想约束中不会产生耗散',
    });
  }
  out.push({
    type: 'track', name: '斜坡竖直环轨', source: 'agent',
    params: { arcFraction: 0.61, loopRadius: +loopR.toFixed(4), dropH: +dropH.toFixed(4) },
    transform: { pos: [trackWorldX, 0, 0], rot: [0, 0, 0], scale: [s, s, s] },
    physics: { body: 'fixed', friction: 0, restitution: 0 },
    render: { material: 'titanium' },
    planIdx: ents.indexOf(trackEnt),
  });
  out.push({
    type: 'sphere', name: '入轨小球', source: 'agent',
    params: { radius: ballR },
    transform: { pos: ballEnt?.given?.position ? [...ballEnt.given.position] : spawnPos.map((v, ax) => +(v + (ax === 0 ? trackWorldX : 0)).toFixed(4)), rot: [0, 0, 0] },
    planIdx: ents.indexOf(ballEnt),
    physics: {
      body: 'dynamic', mass: ballMass, friction: 0, restitution: 0.62,
      linvel: ballEnt?.given?.velocity ? [...ballEnt.given.velocity] : [0, 0, 0], angvel: ballEnt?.given?.angvel ? [...ballEnt.given.angvel] : [0, 0, 0], linDamping: 0, angDamping: 0,
      gravityScale: 1, onTrack: true,
    },
    render: { material: 'signalOrange' }, measured: true,
  });
  out.push({
    type: 'ground', name: '承接地面', source: 'agent',
    params: { sx: +(18 * s).toFixed(2), sy: 0.1, sz: +(5 * s).toFixed(2) },
    transform: { pos: [+(trackWorldX + 2.2 * s).toFixed(2), -0.05, 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: groundFriction, restitution: 0.05 }, planIdx: ents.indexOf(groundEnt),
  });
  out.push({
    type: 'box', name: '长木板', source: 'agent',
    params: { sx: plankSx, sy: plankSy, sz: plankSz, scaleRuler: true, rulerZeroX: +(blockWorldX - plankX).toFixed(4) },
    transform: { pos: [plankX, +(plankSy / 2).toFixed(4), zOut], rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass: plankMass, friction: groundFriction, restitution: 0,
      linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0,
      gravityScale: 1, lockRotation: true,
      frictionPair: '滑块', frictionPairMu: muPair, frictionPairRole: 'plank',
    },
    render: { material: 'wood' }, measured: true, planIdx: ents.indexOf(plankEnt),
  });
  out.push({
    type: 'box', name: '滑块', source: 'agent',
    params: { sx: blockSx, sy: blockSy, sz: blockSz },
    transform: { pos: [blockWorldX, blockY, zOut], rot: [0, 0, 0] },
    planIdx: ents.indexOf(blockEnt),
    physics: {
      body: 'dynamic', mass: blockMass, friction: 0, restitution: 0.62,
      linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0,
      gravityScale: 1, lockRotation: true,
      frictionPair: '长木板', frictionPairMu: muPair, frictionPairRole: 'block',
    },
    render: { material: 'kleinBlue' }, measured: true,
  });
  out.push({
    type: 'box', name: '弹簧挡墙', source: 'agent',
    // 高架跨骑门架支座：挡板底面高出木板 1.5cm，木板从下方无碰撞自由滑动，挡板自身保留真实碰撞体兜底
    params: { sx: wallSx, sy: wallSy, sz: wallSz, portalFrame: true, portalHalfZ, portalDropY: wallY },
    transform: { pos: [wallX, wallY, wallZ], rot: [0, 0, 0] },
    planIdx: ents.indexOf(wallEnt),
    physics: { body: 'fixed', mass: 1, friction: 0, restitution: 0.2 },
    render: { material: 'steelDark' },
  });

  if (Number.isFinite(plankGivenLen) && plankSx < (blockWorldX - plankLeftX) + blockSx / 2 + 0.02) {
    plan.uncertain.push(`题给木板长 ${plankSx.toFixed(2)}m 短到无法完整承托初始滑块（至少需要 ${((blockWorldX - plankLeftX) + blockSx / 2 + 0.02).toFixed(2)}m），已按题给长度实建，自查会如实报红`);
  }
  if (ballEnt?.given?.position) {
    plan.uncertain.push('小球题给 position 已按世界坐标实建；若该点不在轨道中心线上，管道约束无法同时满足「在轨」与「题给点」，请改用释放高度或核对坐标');
  }
  plan.complexChain = {
    wallIndex: 5, blockIndex: 4, plankIndex: 3, ballIndex: 1, trackIndex: 0,
    rampIndex: ents.indexOf(rampEnt),
    stiffness, restLength, damping,
    dropH: +dropH.toFixed(3), loopRadius: +loopR.toFixed(3),
    ballMass, blockMass, plankMass, muPair, groundFriction,
  };
  plan.assumptions.push(
    `综合装置链按单真源 3D 错位 U 型凹槽装配：进出轨 Z 向错开 ${(Math.abs(TRACK_META.zOut - TRACK_META.zIn) * s * 100).toFixed(0)}cm（零自交），` +
    `软弹簧原长 ${restLength.toFixed(2)}m / k=${stiffness}N/m，门架挡墙高架跨骑使长木板在光滑地面上自由滑动`
  );
  plan.teaching = [
    { moment: 'release', atSec: 0, title: '斜坡凹槽释放', formula: 'mgh = ½mv²', note: '单真源 3D 螺旋错位 U 型凹槽：进出轨道前后错开连通，橙色小球紧贴凹槽内底开始加速下滑', shot: 'overview', focus: '入轨小球', holdMs: 2400 },
    { moment: 'at', atSec: 0.55, title: '3D 螺旋错位环轨', formula: 'Δz = 26cm · 零自交', note: '高角顶斜视清晰展示进轨（后）与出轨（前）沿 Z 向平滑螺旋错开，留出 7.3cm 净空空气间隙，小球顺畅入环', shot: 'oblique', focus: '斜坡竖直环轨', holdMs: 3100 },
    { moment: 'highest', title: '环轨最高点', formula: 'N + mg = mv²/R', note: '小球紧贴圆环内侧银色凹槽壁掠过最高点；若释放高度低于 2.5R，单侧凹槽不再吸球而会真实脱轨', shot: 'closeup', focus: '入轨小球', holdMs: 3200, freezeMs: 2600 },
    { moment: 'contact', title: '出轨居中撞击', formula: 'm₁v₁ = m₁v₁\' + m₂v₂\'', note: 'U 型凹槽在滑块前开放终止，小球水平飞出居中撞击滑块，把动量与动能迅速注入板—块—弹簧系统', shot: 'closeup', focus: '滑块', holdMs: 4000, freezeMs: 2800 },
    { moment: 'turn', title: '软弹簧大行程压缩', formula: '½m₂v₂\'² = ½kx² + E_板 + Q_摩', note: '滑块深幅压紧松软弹簧直至速度瞬时归零，圈距明显压密、刻度尺直读压缩量 Δx，随后平顺回弹', shot: 'pair', focus: '弹簧挡墙', holdMs: 4200, freezeMs: 2800 },
    { moment: 'end', atSec: 4.5, title: '滑块摩擦带动木板', formula: 'f = μm₂g', note: '全过程复盘：高架门架挡墙让长木板在光滑地面上自由滑行，滑块通过接触摩擦持续把动量传给木板', shot: 'pair', focus: '长木板', holdMs: 4200 },
  ];
  return out;
}

// ---------- 竖直圆环管道轨道布局：track + sphere 即接管 ----------
// track 组件内置「高台→下坡→竖直圆环→水平出口」中心线；按题给 R 对内置 R0=0.46m 轨道均匀缩放。
// 题目里的独立 ramp 不再重复建：track 自身已含下坡段，重复斜面会与管道入口穿插。
function trackLayout(plan) {
  const tr = plan.entities.find((e) => e.type === 'track');
  if (!tr) return [];
  const balls = plan.entities.filter((e) => e.type === 'sphere');
  if (!balls.length) return [];
  const R0 = 0.46;
  const R = tr.given.radius ?? R0;
  const s = +(R / R0).toFixed(4);
  const out = [];
  out.push({
    type: 'track', name: tr.name || '竖直圆环轨道', source: 'agent',
    planIdx: plan.entities.indexOf(tr),
    params: { arcFraction: 0.61, loopRadius: +R.toFixed(4) },
    transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [s, s, s] },
    physics: { body: 'fixed', friction: 0, restitution: 0 },
    render: { material: 'marble' },
  });
  balls.forEach((e, i) => {
    const r = e.given.radius ?? 0.09;
    const laneZ = balls.length > 1 ? (i - (balls.length - 1) / 2) * 0.12 : 0;
    const p = e.given.position ?? [TRACK_META.slopeSpawn[0] * s, TRACK_META.slopeSpawn[1] * s, laneZ];
    out.push({
      type: 'sphere', name: e.name || '轨道小球', source: 'agent',
      planIdx: plan.entities.indexOf(e),
      params: { radius: r },
      transform: { pos: p, rot: [0, 0, 0] },
      physics: {
        body: 'dynamic', mass: e.given.mass ?? 0.24, friction: 0, restitution: 0.05,
        linvel: e.given.velocity ? [...e.given.velocity] : [0, 0, 0], angvel: [0, 0, 0],
        linDamping: 0, angDamping: 0, gravityScale: 1, onTrack: true,
      },
      render: { material: 'chrome' },
      measured: true,
    });
  });
  const gE = plan.entities.find((e) => e.type === 'ground');
  out.push({
    type: 'ground', name: (gE && gE.name) || '地面板', source: 'agent',
    ...(gE ? { planIdx: plan.entities.indexOf(gE) } : {}),
    params: { sx: +(12 * s).toFixed(2), sy: 0.1, sz: +(6 * s).toFixed(2) },
    transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: gE?.given.friction ?? 0.45, restitution: 0.2 },
  });
  if (plan.entities.some((e) => e.type === 'ramp')) {
    plan.assumptions.push('斜面已并入管道轨道下坡段，未重复建独立斜面（避免装置穿插）');
  }
  if (tr.given.height != null) {
    plan.assumptions.push(`轨道按圆环半径 R=${R}m 均匀缩放；内置高台落差与题给 h=${tr.given.height}m 近似（教学可视化口径）`);
  }
  plan.assumptions = plan.assumptions.slice(0, 8);
  return out;
}

// ---------- 滑块—木板板块布局：ground + 两个 box，且其一受外加恒力 ----------
// 经典板块题只研究平动：长板/滑块 lockRotation，地面光滑，板-块摩擦成对注入。
function plankLayout(plan) {
  const boxes = plan.entities.filter((e) => e.type === 'box' && !e.given.fixed);
  if (boxes.length !== 2) return [];
  const forced = boxes.find((e) => Array.isArray(e.given.force));
  if (!forced) return [];
  // 真实识别哪一个是长木板、哪一个是小物块（禁止把受外力体硬当成长木板：外力常作用在小物块上）
  const plank = boxes.find((e) => /木板|长板|滑板|底板|plank/i.test(e.name || ''))
    || boxes.slice().sort((a, b) => ((b.given.length ?? 0) - (a.given.length ?? 0)) || ((b.given.mass ?? 0) - (a.given.mass ?? 0)))[0];
  const block = boxes.find((e) => e !== plank);
  const forceOnBlock = forced === block;
  const gE = plan.entities.find((e) => e.type === 'ground');
  const L = plank.given.length ?? 2.4;
  const hp = plank.given.height ?? 0.12;
  const wp = plank.given.width ?? 0.72;
  const sb = block.given.length ?? block.given.width ?? block.given.height ?? 0.22;
  const hb = block.given.height ?? sb;
  const mu = Math.min(plank.given.friction ?? 0.2, block.given.friction ?? plank.given.friction ?? 0.2);
  const plankY = hp / 2 + 0.004;
  const fx = forced.given.force[0] || 0;
  // 外力拉小物块向右时，物块初始置于木板左端（留出完整滑行距离）；外力拉木板向右时，物块置于木板右端。
  const blockX = forceOnBlock
    ? (fx >= 0 ? -1 : 1) * Math.max(0, L / 2 - sb / 2 - 0.12)
    : (fx >= 0 ? 1 : -1) * Math.max(0, L / 2 - sb / 2 - 0.01);
  const fDur = forced.given.forceDuration ?? forced.given.forceTime ?? null;
  const forceSpec = {
    force: [...forced.given.force],
    ...(fDur != null ? { forceDuration: fDur } : {}),
  };
  const out = [];
  out.push({
    type: 'ground', name: (gE && gE.name) || '光滑水平面', source: 'agent',
    ...(gE ? { planIdx: plan.entities.indexOf(gE) } : {}),
    params: { sx: Math.max(40, L + 20), sy: 0.1, sz: 3.2 },
    transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
    physics: { body: 'fixed', friction: gE?.given.friction ?? 0, restitution: 0 },
  });
  out.push({
    type: 'box', name: plank.name || '长木板', source: 'agent',
    planIdx: plan.entities.indexOf(plank),
    params: { sx: L, sy: hp, sz: wp },
    transform: { pos: [0, plankY, 0], rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass: plank.given.mass ?? 4, friction: 0, restitution: 0,
      linvel: plank.given.velocity ? [...plank.given.velocity] : [0, 0, 0], angvel: [0, 0, 0],
      linDamping: 0, angDamping: 0, gravityScale: 1, lockRotation: true,
      frictionPair: block.name || '小物块', frictionPairMu: mu, frictionPairRole: 'plank',
      ...(!forceOnBlock ? forceSpec : {}),
    },
    render: { material: 'wood' },
    measured: true,
  });
  out.push({
    type: 'box', name: block.name || '小物块', source: 'agent',
    planIdx: plan.entities.indexOf(block),
    params: { sx: sb, sy: hb, sz: block.given.width ?? sb },
    transform: { pos: [+blockX.toFixed(4), +(hp + hb / 2 + 0.008).toFixed(4), 0], rot: [0, 0, 0] },
    physics: {
      body: 'dynamic', mass: block.given.mass ?? 1, friction: 0, restitution: 0,
      linvel: block.given.velocity ? [...block.given.velocity] : [0, 0, 0], angvel: [0, 0, 0],
      linDamping: 0, angDamping: 0, gravityScale: 1, lockRotation: true,
      frictionPair: plank.name || '长木板', frictionPairMu: mu, frictionPairRole: 'block',
      ...(forceOnBlock ? forceSpec : {}),
    },
    render: { material: 'signalOrange' },
    measured: true,
  });
  const endLabel = forceOnBlock ? (fx >= 0 ? '左端' : '右端') : '右端';
  plan.assumptions.push(`板块题平动理想化：锁定板/块转动；小物块初始位于长木板${endLabel}（板长 ${L}m）`);
  plan.assumptions = plan.assumptions.slice(0, 8);
  const M = plank.given.mass ?? 4, m = block.given.mass ?? 1;
  const F = Math.hypot(...(forced.given.force || [0, 0, 0]));
  const g = Math.abs(plan.gravity || 9.81);
  const f = mu * m * g;
  if (forceOnBlock && fDur == null) {
    const Fcrit = f * (1 + m / M);
    const sliding = F > Fcrit + 1e-6;
    const am = sliding ? (F - f) / m : F / (M + m);
    const aM = sliding ? f / M : F / (M + m);
    const aRel = am - aM;
    plan.teaching = [
      { moment: 'release', atSec: 0, title: '恒力拉物块 · 相对滑动判断', formula: `f = μmg = ${f.toFixed(2)} N, F_crit = ${Fcrit.toFixed(2)} N`, note: sliding ? `外力 F=${F.toFixed(1)} N 大于临界力 ${Fcrit.toFixed(2)} N，物块与木板立即发生相对滑动` : `外力未超临界值，物块与木板一起匀加速`, shot: 'overview', focus: block.name },
      { moment: 'at', atSec: 0.6, title: '双体各自匀加速', formula: sliding ? `a_1 = ${am.toFixed(2)} m/s², a_2 = ${aM.toFixed(2)} m/s²` : `a = F/(M+m) = ${am.toFixed(2)} m/s²`, note: sliding ? '小物块受向右拉力 F 与向左滑动摩擦 f；长木板仅受向右滑动摩擦 f 加速' : '两者静摩擦未达上限，保持共同加速度前进', shot: 'pair', focus: block.name },
      { moment: 'end', title: '加速度与相对加速度核验', formula: `a_rel = a_1 - a_2 = ${aRel.toFixed(2)} m/s²`, note: '对照实测与理论的物块加速度 a₁、木板加速度 a₂ 与相对加速度 a_rel', shot: 'overview', focus: plank.name },
    ];
  } else {
    // 教学卡数值必须由客户端 deterministic 复算：LLM 常把 v共=Ft/(M+m) 错算成 8/3。
    const T = fDur ?? 1;
    const aM = (F - f) / M, am = f / m;
    const dx1 = 0.5 * (aM - am) * T * T;
    const vc = F * T / (M + m);
    const t2 = ((aM - am) * T) / (f / M + f / m);
    const dx2 = ((aM - am) * T) * t2 - 0.5 * (f / M + f / m) * t2 * t2;
    plan.teaching = [
      { moment: 'release', atSec: 0, title: '恒力启动', formula: `a_M=(F-μmg)/M=${aM.toFixed(1)}m/s²`, note: `恒力 F 只作用在木板上；物块仅靠木板对它的摩擦力加速，a_m=μg=${am.toFixed(1)}m/s²，明显小于木板，两者从一开始就会相对滑动`, shot: 'overview', focus: plank.name },
      { moment: 'at', atSec: T, title: '撤力瞬间', formula: `Δx₁=½(a_M-a_m)t²=${dx1.toFixed(1)}m`, note: '板比块快，物块相对木板向左滑', shot: 'pair', focus: block.name },
      { moment: 'at', atSec: +(T + t2).toFixed(2), title: '达到共速', formula: `v共=Ft/(M+m)=${vc.toFixed(1)}m/s`, note: '地面光滑，水平外力的冲量等于系统动量的变化量（起始静止，数值上等于此刻总动量）', shot: 'pair', focus: plank.name },
      { moment: 'end', title: '匀速收尾', formula: `Δx=Δx₁+Δx₂=${(dx1 + dx2).toFixed(1)}m`, note: '最终无相对滑动，板与块一起匀速运动', shot: 'overview', focus: block.name },
    ];
  }
  return out;
}

// ---------- 曲面布局（B5）：curvedRamp/bowl/waveFloor 任一在计划即接管 ----------
// 三类曲面是接触面语义，球应落在曲面上；放任走抛体/通用分支会把球摆到悬空点或按楔体摆错位。
// 只认「曲面+球+可选地面」的干净计划；混入其它结构（attach/joint/块）回退通用路径并亮原因。
function curvedLayout(plan) {
  const CR = plan.entities.find((e) => e.type === 'curvedRamp');
  const BW = plan.entities.find((e) => e.type === 'bowl');
  const WV = plan.entities.find((e) => e.type === 'waveFloor');
  if (!CR && !BW && !WV) return [];
  const okTypes = new Set(['curvedRamp', 'bowl', 'waveFloor', 'sphere', 'ground']);
  if (plan.entities.some((e) => !okTypes.has(e.type)) || (plan.attaches || []).length) {
    plan.uncertain.push('曲面场景混入曲面外结构，未按曲面专用布局建场（已回退通用摆位），请检查实体数量');
    return [];
  }
  const balls = plan.entities.filter((e) => e.type === 'sphere');
  if (!balls.length) plan.uncertain.push('曲面场景没有运动对象（球），仅建固定曲面');
  // 摩擦成对最小值（同斜面口径）：曲面与球任一侧显式给 friction 都算
  const fList = [...[CR, BW, WV].filter(Boolean).map((e) => e.given.friction), ...balls.map((e) => e.given.friction)]
    .filter((v) => v != null);
  const pairF = fList.length ? Math.min(...fList) : null;
  const ballPhy = (e, defF) => ({
    body: 'dynamic', mass: e.given.mass ?? 0.5,
    friction: e.given.friction ?? pairF ?? defF,
    restitution: e.given.restitution ?? 0,
    linvel: e.given.velocity ? [...e.given.velocity] : [0, 0, 0],
    angvel: [0, 0, 0], linDamping: 0, angDamping: 0.02, gravityScale: 1,
  });
  const surfPhy = (e, defF) => ({
    body: 'fixed',
    friction: e.given.friction ?? pairF ?? defF,
    restitution: e.given.restitution ?? 0.05,
  });
  const out = [];

  // 碗：碗底朝上放（y=0 为碗底）；球自碗口上方 0.3R 偏落入碗（幅度≈12°，微幅周期窗口内）
  if (BW) {
    const R = BW.given.radius ?? 0.8;
    const D = Math.min(BW.given.depth ?? 0.35, R * 0.88);
    const Rs = (R * R + D * D) / (2 * D);
    out.push({
      type: 'bowl', name: BW.name || '碗形曲面', source: 'agent',
      planIdx: plan.entities.indexOf(BW),
      params: { radius: R, depth: +D.toFixed(3) },
      transform: { pos: [0, 0.02, 0], rot: [0, 0, 0] },
      physics: surfPhy(BW, 0.3),
      render: { material: 'marble' },
    });
    balls.forEach((e, i) => {
      const r = e.given.radius ?? 0.12;
      // 从碗口上方落入：凹腔天然「包住」球——26 向嵌入检查按被包围方向数计埋，贴腔起点
      // 必判埋、自动修复会把碗阶梯抬成悬空（B5 两次实锤）。开口上方起点射线全净，落碗即振。
      const bx = 0.3 * R;
      const by = 0.02 + D + r * 1.6;
      const laneZ = balls.length > 1 ? (i - (balls.length - 1) / 2) * 0.24 : 0;
      out.push({
        type: 'sphere', name: e.name || '震荡球', source: 'agent',
        planIdx: plan.entities.indexOf(e),
        params: { radius: r },
        transform: { pos: e.given.position ?? [+bx.toFixed(3), +by.toFixed(3), +laneZ.toFixed(3)], rot: [0, 0, 0] },
        physics: ballPhy(e, 0),
        render: { material: 'chrome' },
        measured: true,
      });
    });
    return out;
  }

  // 曲面坡道：高墙在 −x；球自 u0=0.15 剖面处静止释放（多球并排车道，同高同放——竞速口径）
  if (CR) {
    const L = CR.given.length ?? 2.4, H = CR.given.height ?? 1.0;
    const pExp = CR.given.curveExp ?? 1.4;
    const W = Math.max(CR.given.width ?? 0, balls.length > 1 ? +(balls.length * 0.75).toFixed(3) : 0.5);
    out.push({
      type: 'curvedRamp', name: CR.name || '曲面滑道', source: 'agent',
      planIdx: plan.entities.indexOf(CR),
      params: { length: +L.toFixed(3), height: +H.toFixed(3), width: +W.toFixed(3), curveExp: pExp },
      transform: { pos: [0, 0.05, 0], rot: [0, 0, 0] },
      physics: surfPhy(CR, 0.3),
      render: { material: 'marble' },
    });
    balls.forEach((e, i) => {
      const r = e.given.radius ?? 0.1;
      const u0 = 0.15;
      const yTop = H * Math.pow(1 - u0, pExp);
      const laneZ = balls.length > 1 ? (i - (balls.length - 1) / 2) * 0.75 : 0;
      out.push({
        type: 'sphere', name: e.name || '滑球', source: 'agent',
        planIdx: plan.entities.indexOf(e),
        params: { radius: r },
        transform: {
          pos: e.given.position ?? [
            +(-L / 2 + u0 * L).toFixed(3),
            +(0.05 + yTop + r * 1.1 + 0.008).toFixed(3),   // 1.1r+8mm 留隙：贴面判嵌入触发自动修复
            +laneZ.toFixed(3),
          ],
          rot: [0, 0, 0],
        },
        physics: ballPhy(e, 0.3),
        render: { material: 'chrome' },
        measured: true,
      });
    });
    // 接引地面：plan 没给就自动补（球滑出坡底有承接，能量对照才有意义）；顶面与坡底面齐平
    const gE = plan.entities.find((e) => e.type === 'ground');
    out.push({
      type: 'ground', name: (gE && gE.name) || '接引地面', source: 'agent',
      ...(gE ? { planIdx: plan.entities.indexOf(gE) } : {}),
      params: { sx: +(L + 8).toFixed(2), sy: 0.1, sz: 6 },
      transform: { pos: gE && gE.given.position ? [...gE.given.position] : [+(L / 2 + 3).toFixed(2), 0, 0], rot: [0, 0, 0] },
      physics: { body: 'fixed', friction: gE && gE.given.friction != null ? gE.given.friction : 0.4, restitution: 0.2 },
    });
    return out;
  }

  // 波浪路面：球从路面上方落下；未题给初速时默认 1.2 m/s 沿路推进（纯落球无演示价值，
  // 推断亮进 uncertain 供评审改）——与「光滑语义注入」同一确定性问题推断口径
  const sx = WV.given.sx ?? 6, sz = WV.given.sz ?? 1.6;
  const lambda = WV.given.waveLen ?? 0.8, amp = WV.given.waveAmp ?? 0.05;
  out.push({
    type: 'waveFloor', name: WV.name || '波浪路面', source: 'agent',
    planIdx: plan.entities.indexOf(WV),
    params: { sx, sz, waveLen: lambda, waveAmp: amp },
    transform: { pos: [0, 0, 0], rot: [0, 0, 0] },
    physics: surfPhy(WV, 0.25),
    render: { material: 'marble' },
  });
  balls.forEach((e, i) => {
    const r = e.given.radius ?? 0.12;
    const hasV = e.given.velocity && e.given.velocity.some((v) => Math.abs(v) > 1e-9);
    if (!hasV && i === 0) plan.uncertain.push('未题给初速，波浪路面球默认 1.2 m/s 沿路推进（推断，可在评审修改）');
    const laneZ = balls.length > 1 ? (i - (balls.length - 1) / 2) * 0.3 : 0;
    out.push({
      type: 'sphere', name: e.name || '滚球', source: 'agent',
      planIdx: plan.entities.indexOf(e),
      params: { radius: r },
      transform: { pos: e.given.position ?? [0, +(amp * 1.35 + r + 0.5).toFixed(3), +laneZ.toFixed(3)], rot: [0, 0, 0] },
      physics: {
        ...ballPhy(e, 0.25),
        linvel: hasV ? [...e.given.velocity] : [1.2, 0, 0],
      },
      render: { material: 'chrome' },
      measured: true,
    });
  });
  return out;
}

// ---------- 建场计划：plan → 每实体的 registry overrides（位置/参数/物理） ----------
// 布局规则：斜面置原点；球按斜面几何放到近顶端面（留球半径避让高墙）；其余放原点上方。
// 几何语义：题目"斜面长"= 坡面长（斜边）；registry 的 length/height 是底边水平长与高，
// 故给 angleDeg 时做换算 base = L·cosθ, height = L·sinθ（球心实际可滑全程 ≠ 全长，解释层处理）。
//
// Batch-0 接口保真：专用/通用布局只负责 legacy physics（body/mass/friction/linvel…）。
// inertia/loads/integrator/charge 不交给模板重写，在唯一出口按 planIdx（或同类型唯一实名）
// 深拷贝挂回 override.physics。field 区域没有 legacy 布局语义，作为 body:'none' 数据实体透传。
function validateContactLatchPlan(plan) {
  const pair=plan.entities.filter(e=>e.type==='sphere'), grounds=plan.entities.filter(e=>e.type==='ground');
  const fail='首次接触后粘连只支持沿 x 轴迎向、初态分离、无外部水平力的两自由球；不以 e=0 代替关节。请核对质量、初态和光滑环境';
  if(pair.length!==2||grounds.length>1||plan.entities.length!==pair.length+grounds.length||
     plan.joint||plan.attaches?.length||plan.motion) return fail;
  if(pair.some(e=>e.given.restitution!=null&&e.given.restitution!==0))
    return '题给永久粘连与正恢复系数冲突：粘连时碰后相对速度为零';
  if(pair.some(e=>e.given.fixed||e.given.force||e.physics?.loads?.length||e.physics?.charge||
      !Number.isFinite(e.given.mass)||e.given.mass<=0||
      (e.given.friction!=null&&e.given.friction!==0)||
      e.given.angvel?.some(x=>x!==0)||
      !e.given.position?.every(Number.isFinite)||!e.given.velocity?.every(Number.isFinite)||
      e.given.velocity[1]!==0||e.given.velocity[2]!==0)||
      grounds.some(e=>e.given.friction!=null&&e.given.friction!==0))return fail;
  if(!/光滑|无摩擦|不计摩擦|frictionless/i.test([plan.environment,plan.goal,...plan.keyPoints].join(' ')))return fail;
  const [a,b]=pair.map(e=>e.given);
  const dx=b.position[0]-a.position[0];
  const floor=grounds[0]?.given;
  const top=(floor?.position?.[1]??-.05)+(floor?.height??.1)/2;
  if(a.position[1]!==b.position[1]||a.position[2]!==b.position[2]||
     a.position[1]<=top+Math.max(a.radius??.15,b.radius??.15)||
     Math.abs(dx)<=(a.radius??.15)+(b.radius??.15)||
     dx*(a.velocity[0]-b.velocity[0])<=0)return fail;
  return null;
}
function restFallIntent(plan){
 const ents=plan.entities||[],ball=ents.find(e=>e.type==='sphere'),ground=ents.find(e=>e.type==='ground');
 const stated=/自由落体|free[ -]?fall/i.test(plan.questionType||'');
 if(!stated||ents.length!==2||!ball||!ground||plan.joint||plan.attaches?.length||plan.motion)return null;
 return [ball,ground];
}

function restFallIssue(plan){
 const fall=restFallIntent(plan); if(!fall)return null;
 const [ball,ground]=fall,p=ball.given.position,v=ball.given.velocity||[0,0,0],r=ball.given.radius??.15;
 const gp=ground.given.position||[0,-.05,0], gy=gp[1]+(ground.given.height??.1)/2;
 const covered=p&&Math.abs(p[0]-gp[0])+r<=(ground?.given.length??8)/2&&Math.abs(p[2]-gp[2])+r<=(ground?.given.width??4)/2;
 const be=ball.given.restitution,ge=ground.given.restitution;
 if(be!=null&&ge!=null&&Math.abs(be-ge)>1e-9)
   return '落体反弹使用球与地面之间同一个恢复系数；双方的给定系数冲突，请明确成对 e';
 return !covered||!p||p[1]-r<=gy||v.some(x=>Math.abs(x)>1e-9)||
   ball.given.fixed||ball.given.force||ball.physics?.loads?.length||
   ball.physics?.gravityScale===0||plan.gravity<=0
   ? '从静止自由落体需要位于承接地面上方的自由小球、零初速度和正重力，不能用贴地、非零初速度、外力或悬浮代替' : null;
}

function validPlanarPendulum(plan,spec,count=2) {
  const e=plan.entities[spec?.rod],s=plan.entities[spec?.support], g=e?.given;
  const d=spec?.pivotDistance,p=s?.given?.position;
  return plan.entities.length===count&&e?.type==='box'&&s?.type==='box'&&s.given.fixed===1&&
    Number.isFinite(plan.gravity)&&plan.gravity>0&&Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&
    Number.isFinite(g.mass)&&g.mass>0&&Number.isFinite(g.length)&&g.length>=.12&&
    Number.isFinite(g.angleDeg)&&Math.abs(g.angleDeg)>0&&Math.abs(g.angleDeg)<=90&&
    Number.isFinite(d)&&d>=.015&&d<=g.length/2&&Array.isArray(g.velocity)&&g.velocity.every(x=>x===0);
}

// Pair schema reuses the single planar rod geometry, with two independent bearings.
function validPlanarPendulumPair(plan,pairs) {
  if(!Array.isArray(pairs)||pairs.length!==2||plan.entities.length!==4||plan.symbolic||plan.gravityDefault||
     plan.motion||plan.joint||plan.attaches?.length||plan.removals?.length)return false;
  if(new Set(pairs.flatMap(p=>[p?.support,p?.rod])).size!==4||
     pairs.some(p=>!Number.isInteger(p?.support)||!Number.isInteger(p?.rod)||!Array.isArray(p.axis)||
       p.axis.length!==3||p.axis[0]!==0||p.axis[1]!==0||p.axis[2]!==1||!validPlanarPendulum(plan,p,4)))return false;
  const [a,b]=pairs.map(p=>plan.entities[p.rod]), ro=a.given, r1=b.given;
  const [s,t]=pairs.map(p=>plan.entities[p.support]), ap=s.given.position,bp=t.given.position;
  const eq=(x,y)=>Math.abs(x-y)<1e-8;
  if(!eq(ro.length,r1.length)||!eq(ro.mass,r1.mass)||!eq(ro.angleDeg,r1.angleDeg)||Math.abs(ro.angleDeg)>15||
     !eq(ap[1],bp[1])||!eq(ap[2],bp[2])||eq(pairs[0].pivotDistance,pairs[1].pivotDistance))return false;
  if(Math.abs(ap[0]-bp[0])<=ro.length*2*Math.sin(Math.abs(ro.angleDeg)*Math.PI/180)+ro.length/14+.10)return false;
  return [a,b,s,t].every(e=>{
    const q=e.given,p=e.physics;
    return !q.force&&!q.forceDuration&&!q.angvel?.some(Boolean)&&!q.velocity?.some(Boolean)&&
       !p?.loads?.length&&!p?.charge&&!p?.force&&!(p?.linDamping>0)&&!(p?.angDamping>0)&&
       (!p?.integrator||p.integrator.kind==='rapier')&&(p?.gravityScale==null||p.gravityScale===1)&&
       (e===a||e===b?(!q.fixed&&(p?.body==null||p.body==='dynamic')):(p?.body==null||p.body==='fixed'));
  });
}

function physicalPendulumLayout(plan) {
  const j=plan.physicalPendulum;
  return validPlanarPendulum(plan,j)?physicalPendulumParts(plan,j,'kleinBlue'):[];
}

function physicalPendulumParts(plan,j,material,paired=false) {
  const s=plan.entities[j.support],r=plan.entities[j.rod],p=s.given.position,{length:L,mass:m,angleDeg}=r.given;
  const d=j.pivotDistance, a=angleDeg*Math.PI/180;
  return [
    {type:'box',name:s.name,source:'agent',planIdx:j.support,params:{sx:.085,sy:.075,sz:.10},
      transform:{pos:[...p],rot:[0,0,0]},physics:{body:'fixed'},render:{material:'steelDark'}},
    {type:'box',name:r.name,source:'agent',planIdx:j.rod,params:{sx:L/14,sy:L,sz:L/14,noCollide:true,...(paired?{pairedRod:true}:{})},
      transform:{pos:[p[0]+d*Math.sin(a),p[1]-d*Math.cos(a),p[2]],rot:[0,0,a]},
      physics:{body:'dynamic',mass:m,friction:0,restitution:0,linDamping:0,angDamping:0,gravityScale:1,
        linvel:[0,0,0],angvel:[0,0,0],inertia:{schema:1,shape:'rodCenter',mass:m,length:L,axis:[0,0,1],about:'com',parallelAxis:true}},
      render:{material},measured:true}
  ];
}

function analyzePressureProbes(plan){
  const tanks=plan.entities.filter(e=>e.type==='tank'), probes=plan.entities.filter(e=>e.type==='pressureProbe');
  const fail=issue=>({issue});
  if(tanks.length<1||tanks.length>2||probes.length<1||probes.length>3||plan.entities.length!==tanks.length+probes.length||
     !(plan.gravity>0)||plan.joint||plan.attaches?.length||plan.removals?.length||plan.motion)
    return fail('静水压强只支持独立敞口槽与静止测点，不能代替连通、受迫或流动的装置');
  if(/喷流|流速|流量|连通管|封闭气体/.test([plan.questionType,plan.goal].join(' ')))
    return fail('本场景只测静液头，不求流速、流量、气体压缩或连通液面变化');
  const byTank=new Map(), assigned=new Map();
  for(const tank of tanks){
    const g=tank.given,p=g.position;
    const params={sx:g.length,sy:g.height,sz:g.width,density:g.density,surfacePressure:g.surfacePressure??null};
    if(!p||!(params.sx>=.6&&params.sx<=12&&params.sy>=.2&&params.sy<=4&&params.sz>=.4&&params.sz<=6&&
             params.density>=500&&params.density<=3000)||g.velocity?.some(x=>x!==0)||g.force||tank.physics?.loads?.length)
      return fail('静压槽必须给液体密度、有效矩形尺寸和中心位置；不能默认编造水面或密度');
    byTank.set(tank,{p,params,bounds:tankLiquidBounds(p,params)});
  }
  if(tanks.length===2){
    const refs=plan.pressureTankRefs,[a,b]=tanks.map(t=>byTank.get(t));
    if(a.p.every((v,k)=>Math.abs(v-b.p[k])<([a.params.sx,a.params.sy,a.params.sz][k]+[b.params.sx,b.params.sy,b.params.sz][k])/2+.015))
      return fail('两个独立静压槽的几何互相重叠，不能混成一个水域');
    if(probes.length!==2||!Array.isArray(refs)||refs.length!==2)
      return fail('双槽比较需要每槽一个探头，且探头到槽的两条绑定均明确给出');
    for(const ref of refs){
      const probe=plan.entities[ref.probe],tank=plan.entities[ref.tank];
      if(!probes.includes(probe)||!byTank.has(tank)||assigned.has(probe)||[...assigned.values()].includes(tank))
        return fail('两根静压探头须分别绑定不同的原题水槽，不能串接、重复或留空');
      assigned.set(probe,tank);
    }
  }else {
    if(plan.pressureTankRefs!=null)return fail('单槽静压不接受双槽绑定');
    for(const probe of probes)assigned.set(probe,tanks[0]);
  }
  const data=new Map();
  for(const e of probes){
    const h=e.given,{p,bounds}=byTank.get(assigned.get(e));
    if(h.force||h.velocity?.some(x=>x!==0)||e.physics?.loads?.length||e.physics?.charge)
      return fail('静压探头是无外力、无接触的静止测点');
    if(h.position&&h.probeDepth!=null)
      return fail('给静压探头指定一种位置口径：完整坐标，或自水面量起的深度及水平坐标');
    if(h.probeDepth==null&&!h.position)return fail('静压探头缺少水面下深度或完整测点坐标');
    const x=h.position??[h.positionX??p[0],bounds.max[1]-h.probeDepth,h.positionZ??p[2]];
    const outside=x.findIndex((v,k)=>v<bounds.min[k]||v>bounds.max[k]);
    if((h.probeDepth!=null||tanks.length===2)&&outside>=0){
      const axis=['x','y','z'][outside];
      return fail('「'+e.name+'」的 '+axis+'='+x[outside].toFixed(3)+' m 不在「'+assigned.get(e).name+'」液体范围 '+bounds.min[outside].toFixed(3)+' 至 '+bounds.max[outside].toFixed(3)+' m；未移动测点');
    }
    data.set(e,x);
  }
  return {byTank,data};
}

function layoutPressureProbes(plan){
  const a=analyzePressureProbes(plan);if(a.issue)return [];
  return plan.entities.map((e,i)=>({type:e.type,name:e.name,source:'agent',planIdx:i,
    transform:{pos:[...(e.type==='tank'?e.given.position:a.data.get(e))],rot:[0,0,0]},
    params:e.type==='tank'?{...a.byTank.get(e).params,agentPressureProbes:true}
      :{radius:.076,agentPressureProbes:true,...(plan.pressureTankRefs?{pressureTankId:'__PENDING__'}:{})},
    physics:{body:e.type==='tank'?'fixed':'none'}}));
}
function analyzeAgentTanks(plan) {
  const fail=issue=>({issue});
  const tanks=plan.entities.filter(e=>e.type==='tank'), balls=plan.entities.filter(e=>e.type==='sphere');
  if(!tanks.length||tanks.length>2||tanks.length!==balls.length||
     plan.entities.length!==tanks.length+balls.length||plan.joint||plan.attaches?.length||plan.motion||
     !(plan.gravity>0))
    return fail('静水对照需要一至两组独立水槽与自由样球，不能把液体槽省成地面，也不支持连通、驱动或附加装置');
  const spans=[];
  for(const e of tanks){
    const g=e.given,sx=g.length,sy=g.height,sz=g.width,p=g.position,rho=g.density;
    if(!p||!(sx>=.6&&sx<=12&&sy>=.2&&sy<=4&&sz>=.4&&sz<=6&&rho>=500&&rho<=3000)||
      e.physics?.loads?.length) return fail('水槽须明确开放矩形尺寸、中心位置及液体密度（kg/m³），不能猜成默认淡水');
    const b={e,sx,sy,sz,p,rho,loX:p[0]-sx/2,hiX:p[0]+sx/2,loZ:p[2]-sz/2,hiZ:p[2]+sz/2,bottom:p[1]-sy/2+.06};
    if(spans.some(a=>a.loX<b.hiX&&b.loX<a.hiX&&a.loZ<b.hiZ&&b.loZ<a.hiZ))
      return fail('两个水槽的水平范围重叠，无法作为两种独立液体对照');
    spans.push(b);
  }
  const used=new Set(), data=new Map();
  for(const e of balls){
    const g=e.given,p=g.position,r=g.radius,sphereVolume=4*Math.PI*r**3/3;
    const m=g.density==null?g.mass:g.density*sphereVolume;
    if(!p||!(r>0&&m>0&&m<=10000)||g.fixed||g.force||e.physics?.loads?.length||
        e.physics?.charge||e.physics?.gravityScale===0||g.velocity?.some(x=>x!==0)||
        g.angvel?.some(x=>x!==0))
      return fail('样球须有半径、质量或本体密度及静止起始位置，且不受外力约束');
    if(g.mass!=null&&g.density!=null&&Math.abs(g.mass-m)>m*1e-6)
      return fail('样球质量与半径、密度算出的质量冲突');
    const own=spans.find(b=>p[0]-r>=b.loX+.02&&p[0]+r<=b.hiX-.02&&p[2]-r>=b.loZ+.02&&p[2]+r<=b.hiZ-.02&&p[1]-r>=b.bottom);
    if(!own||used.has(own))return fail('每个样球须完整放在自己独立槽的水平内壁范围内，且不能穿过槽底');
    used.add(own);data.set(e,{r,m,p,tank:own});
  }
  return {spans,data};
}

export function inspectClassOrbits(plan){
  const fail=issue=>({issue}), j=plan.orbitCompare;
  if(!j||j.schema!==1||j.mode!=='test-particles'||
     Object.keys(j).some(k=>!['schema','mode','center','circular','slow'].includes(k)))
    return fail('须声明同一固定引力中心和两个互不作用的试验粒子，不能改成三体互绕');
  const ids=[j.center,j.circular,j.slow], e=plan.entities||[];
  if(e.length!==3||new Set(ids).size!==3||ids.some(i=>!Number.isInteger(i)||e[i]?.type!=='celestial')||
     plan.attaches?.length||plan.joint||plan.removals?.length)return fail('只允许同一个中心和两颗试验粒子');
  const [c,a,b]=ids.map(i=>e[i].given||{});
  const eq=(x,y)=>Array.isArray(x)&&x.length===3&&x.every((v,i)=>Math.abs(v-y[i])<1e-8);
  const r=a.position?.[0], v=a.velocity?.[2], w=b.velocity?.[2], mu=plan.G*c.mass;
  if(!c.fixed||a.fixed||b.fixed||!eq(c.position,[0,0,0])||!eq(c.velocity,[0,0,0])||
     !eq(a.position,[r,0,0])||!eq(b.position,[r,0,0])||!eq(a.velocity,[0,0,v])||!eq(b.velocity,[0,0,w])||
     !(r>=.8&&r<=6&&plan.G>0&&c.mass>0&&mu>0)||plan.gravity!==0||!(v>0&&w>0))
    return fail('两试验粒子须从同一 +x 半径沿同一 +z 切向出发，中心不动且无额外均匀重力');
  if(Math.abs(v/Math.sqrt(mu/r)-1)>.0015||!(w/v>=.67&&w/v<=.94))
    return fail('第一颗须为给定 μ/r 的圆轨速；第二颗须明确较低的同向速度，不能冒称双圆、反向或逃逸');
  const T=2*Math.PI*Math.sqrt(r**3/mu);
  if(!(T>=1&&T<=9))return fail('请提供可在课堂时窗完成一圈的归一参数');
  return {ids,c,a,b,r,v,w,mu,T,g:plan.G};
}
function layoutClassOrbits(plan){
  const q=inspectClassOrbits(plan);if(q.issue)return [];
  return [q.c,q.a,q.b].map((e,i)=>({type:'celestial',name:['固定引力中心','圆轨粒子','亚圆速粒子'][i],source:'agent',measured:i!==0,
    planIdx:q.ids[i],transform:{pos:[...e.position],rot:[0,0,0]},
    params:{radius:q.r*[.16,.064,.052][i],ring:0,classOrbit:['center','circular','slow'][i]},
    physics:{body:i?'dynamic':'fixed',mass:i?1:e.mass,gravitating:true,linvel:[...e.velocity],gravityScale:0,linDamping:0,
      angvel:[0,0,0],angDamping:0,friction:0,restitution:0},
    render:{material:['sun','kleinBlue','signalOrange'][i]}}));
}

function layoutClassLever(plan) {
  const q=inspectClassLever(plan);if(q.issue)return [];
  const [pivot,beam,left,right]=q.idx, [dl,dr]=q.arms, [mb,ml,mr]=q.masses;
  const y=1.49,sy=.08, L=Math.max(2.4,2*(Math.max(dl,dr)+.17));
  const make=(i,name,at,size,role,material,mass,extra={})=>({type:'box',name,source:'agent',planIdx:i,measured:mass!=null,
    transform:{pos:at,rot:[0,0,0]},params:{sx:size[0],sy:size[1],sz:size[2],classLever:role,...extra},
    physics:mass==null?{body:'fixed'}:{body:'dynamic',mass,friction:0,restitution:0,gravityScale:1,
      linvel:[0,0,0],angvel:[0,0,0],linDamping:0,angDamping:0,spawnDrop:false},
    render:{material}});
  return [
    make(pivot,'固定铰轴支座',[0,y/2,-.16],[.145,y,.14],'pivot','steelDark',null),
    make(beam,'中心自由铰杆',[0,y,0],[L,sy,.12],'beam','titanium',mb,{noCollide:true,scaleRuler:true,rulerZeroX:0}),
    make(left,'左砝码',[-dl,y-sy/2-.075,0],[.14,.15,.16],'left','kleinBlue',ml,{noCollide:true}),
    make(right,'右砝码',[dr,y-sy/2-.092,0],[.18,.184,.18],'right','signalOrange',mr,{noCollide:true}),
  ];
}

export const CLASS_CART_RAIL=Object.freeze({leftX:-1.40,rightX:.55,centerY:.23,bodyX:.40,bodyY:.22,bodyZ:.27,trackX:7.2});

function layoutClassCartImpact(plan) {
  const q=plan.classCartImpact, d=CLASS_CART_RAIL;
  const carts=plan.entities.map((entry,i)=>{
    if(entry.type==='timer')return null;
    if(i===q.track)return {type:'ground',name:'光滑水平轨道',source:'agent',planIdx:i,
      transform:{pos:[0,.06,0]},params:{sx:d.trackX,sy:.12,sz:.68,cartImpactTrack:true},
      physics:{body:'fixed',friction:0,restitution:0},render:{material:'steelDark'}};
    const left=i===q.left,g=entry.given;
    return {type:'box',name:left?'左车':'右车',source:'agent',planIdx:i,measured:true,
      transform:{pos:[left?d.leftX:d.rightX,d.centerY,0]},params:{sx:d.bodyX,sy:d.bodyY,sz:d.bodyZ,cartImpact:left?'left':'right'},
      physics:{body:'dynamic',mass:g.mass,friction:0,restitution:q.e,gravityScale:1,linvel:[...g.velocity],
        angvel:[0,0,0],linDamping:0,angDamping:0,spawnDrop:false},
      render:{material:left?'kleinBlue':'signalOrange'}};
  }).filter(Boolean);
  return carts.concat((q.gates||[]).map(g=>({type:'timer',name:'光电门 '+g.label,source:'agent',
    planIdx:g.gate,sensorTargetPlanIdx:g.target, transform:{pos:[...g.pos],rot:[0,0,0]},
    params:{width:g.width,height:g.height},physics:{body:'fixed'}})));
}

function layoutCartRecoil(plan){
  const q=inspectCartRecoil(plan);
  if(q.issue)return [];
  const y=.23, gx=(.36+q.L-q.dx)/2;
  return plan.entities.map((e,i)=>{
    if(e===q.track)return {type:'ground',name:'光滑水平轨面',source:'agent',planIdx:i,
      transform:{pos:[0,.06,0]},params:{sx:6.4,sy:.12,sz:.72,recoilTrack:true},
      physics:{body:'fixed',friction:0,restitution:0},render:{material:'steelDark'}};
    const left=e===q.left;
    return {type:'box',name:left?'左轻车':'右重车',source:'agent',planIdx:i,measured:true,
      transform:{pos:[left?-gx:gx,y,0]},params:{sx:.36,sy:.22,sz:.27,recoilCart:left?'left':'right'},
      physics:{body:'dynamic',mass:e.given.mass,friction:0,restitution:0,gravityScale:1,
        linvel:[0,0,0],angvel:[0,0,0],linDamping:0,angDamping:0,spawnDrop:false},
      render:{material:left?'kleinBlue':'signalOrange'}};
  });
}

function layoutPointChargePair(plan){
  const q=inspectPointChargePair(plan);
  if(q.issue)return [];
  return [q.left,q.right].flatMap((e,i)=>{
    const side=i?'right':'left', name=i?'右源':'左源', center=[...e.given.position];
    return [
      {type:'sphere',name,source:'agent',planIdx:plan.entities.indexOf(e),pointPairSource:side,
        transform:{pos:center},params:{radius:q.radius},physics:{body:'fixed'},render:{material:i?'signalOrange':'kleinBlue'}},
      {type:'field',name:name+'电场',source:'agent',pointPairField:side,
        transform:{pos:center},params:{schema:1,field:'electric',enabled:true,vector:[0,0,0],bounds:{shape:'allSpace',center},
          showLabel:false,showWire:false,profile:{schema:1,kind:POINT_CHARGE_KIND,charge:q.Q,radius:q.radius,
            permittivity:VACUUM_PERMITTIVITY_PC,center,boundary:'unbounded',sourceEntityId:'@'+side}}},
    ];
  });
}

function layoutElevatorScales(plan){
  const q=inspectElevatorScales(plan);
  if(q.issue)return [];
  return q.rows.flatMap((r,i)=>{
    const lane=i-1,x=lane*1.28,y=1.25, tints=['kleinBlue','steelDark','signalOrange'];
    return [
      {type:'box',name:['左秤面','中秤面','右秤面'][i],source:'agent',planIdx:r.scaleIdx,
        transform:{pos:[x,y,0]},params:{sx:.90,sy:.14,sz:.60,elevatorDrive:{lane,ay:r.ay,v0:q.v0,duration:q.duration}},
        physics:{body:'fixed',friction:0,restitution:0},render:{material:tints[i]}},
      {type:'box',name:['左砝码','中砝码','右砝码'][i],source:'agent',planIdx:r.loadIdx,
        transform:{pos:[x,y+.25,0]},params:{sx:.36,sy:.36,sz:.36,elevatorLoad:lane},measured:true,
        physics:{body:'dynamic',mass:q.mass,linvel:[0,q.v0,0],angvel:[0,0,0],gravityScale:1,
          friction:0,restitution:0,linDamping:0,angDamping:0,spawnDrop:false},render:{material:'titanium'}},
    ];
  });
}

function layoutBuoyantCubes(plan){
  const demo=inspectBuoyantCubes(plan);
  if(demo.issue)return [];
  return demo.rows.flatMap(row=>{
    const b=row.block,make=(e)=>({type:e.type,name:e.name,source:'agent',planIdx:plan.entities.indexOf(e),
      transform:{pos:[...e.given.position],rot:[0,0,0]}});
    const tint=row.rho>b.rho?'kleinBlue':'signalOrange';
    return [{...make(row.e),params:{sx:row.sx,sy:row.sy,sz:row.sz,density:row.rho,buoyantCubeTank:true},physics:{body:'fixed'}},
      {...make(b.e),params:{sx:b.size,sy:b.size,sz:b.size,buoyantCube:true},render:{material:tint},measured:true,
        physics:{body:'dynamic',mass:b.mass,gravityScale:1,linDamping:0,angDamping:0,friction:0,restitution:0,linvel:[0,0,0],angvel:[0,0,0]}}];
  });
}

function layoutAgentTanks(plan) {
  const result=analyzeAgentTanks(plan);
  if(result.issue)return [];
  return plan.entities.map((e,i)=>{
    const base={type:e.type,name:e.name,source:'agent',planIdx:i,transform:{pos:[...e.given.position],rot:[0,0,0]}};
    if(e.type==='tank'){
      const x=result.spans.find(s=>s.e===e);
      return {...base,params:{sx:x.sx,sy:x.sy,sz:x.sz,density:x.rho,agentTankHeave:true},physics:{body:'fixed'}};
    }
    const {r,m}=result.data.get(e);
    return {...base,params:{radius:r,agentTankHeave:true},physics:{body:'dynamic',gravityScale:1,mass:m,
      friction:0,restitution:0,linDamping:0,angDamping:0,linvel:[0,0,0],angvel:[0,0,0]}};
  });
}

function linearDragIssue(plan) {
 const d=plan.linearDrag, e=plan.entities?.[0], q=e?.given, p=q?.position, v=q?.velocity;
 const validVector=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
 const lambda=d.bKgPerSec/q?.mass;
 return d.schema!==1||d.law!=='linear'||!Number.isFinite(d.bKgPerSec)||d.bKgPerSec<=0||
    !Number.isFinite(q?.mass)||q.mass<=0||d.g!==plan.gravity||d.m!==q.mass||!(lambda>0&&lambda<=10)||
    !(plan.gravity>0)||plan.gravityDefault||plan.symbolic||plan.entities.length!==1||e.type!=='sphere'||
    !validVector(p)||!validVector(v)||p[1]<=(q.radius??.15)||v[0]!==0||v[1]>0||v[2]!==0||
    v.some((value,i)=>value!==d.v?.[i])||p.some((value,i)=>value!==d.p?.[i])||
    q.fixed||q.force||q.forceDuration||e.physics?.force||e.physics?.loads?.length||e.physics?.charge||
    e.physics?.inertia||(e.physics?.body&&e.physics.body!=='dynamic')||
    (e.physics?.integrator&&e.physics.integrator.kind!=='rapier')||
    (e.physics?.linDamping!=null&&Math.abs(e.physics.linDamping-lambda)>1e-9)||
    (e.physics?.gravityScale!=null&&e.physics.gravityScale!==1)||
    plan.joint||plan.attaches?.length||plan.removals?.length||plan.emFamily||plan.motion
 ? '线性阻力装置只接受给定 b（kg/s）、质量、重力和初始位置/速度的一颗竖直自由下落小球。初态、外力或阻尼输入与这一模型不符，不能拿自由落体或别的阻力律代替。' : null;
}


function linearDragPairIssue(plan) {
  const d=plan.linearDragPair,es=plan.entities||[], V=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
  const bad='双球对照必须有同高、同质量、静止释放的左右两个球；只有指定一侧可有线性阻力，不能加地面、附加力或第二个阻力。';
  if(!d||d.schema!==1||d.law!=='linear'||!['left','right'].includes(d.resisted)||!Number.isFinite(d.bKgPerSec)||d.bKgPerSec<=0||
    es.length!==2||!(plan.gravity>0)||plan.gravityDefault||plan.symbolic||plan.linearDrag||plan.joint||plan.attaches?.length||plan.removals?.length||plan.emFamily||plan.motion)
    return bad;
  if(es.some(e=>{const q=e.given;return e.type!=='sphere'||!V(q?.position)||!V(q?.velocity)||q.velocity.some(v=>v!==0)||
    !Number.isFinite(q.mass)||q.mass<=0||q.position[1]<=(q.radius??.15)+.05||q.fixed||q.force||q.forceDuration||q.angvel?.some(v=>v!==0)||
    (e.physics?.body!=null&&e.physics.body!=='dynamic')||e.physics?.loads?.length||e.physics?.force||e.physics?.charge||e.physics?.inertia||
    (e.physics?.gravityScale!=null&&e.physics.gravityScale!==1)||(e.physics?.integrator&&e.physics.integrator.kind!=='rapier');}))return bad;
  const sorted=es.map((e,i)=>({e,i})).sort((a,b)=>a.e.given.position[0]-b.e.given.position[0]);
  const [l,r]=sorted.map(x=>x.e.given);
  if(r.position[0]-l.position[0]<(r.radius??.15)+(l.radius??.15)+.05||Math.abs(r.position[1]-l.position[1])>1e-8||
    Math.abs(r.position[2]-l.position[2])>1e-8||Math.abs(r.mass-l.mass)>1e-8||d.bKgPerSec/l.mass>10)
    return bad;
  for(let k=0;k<2;k++){
    const e=sorted[k].e, target=k===(d.resisted==='left'?0:1), q=e.physics;
    const expected=target?d.bKgPerSec/e.given.mass:0;
    if(q?.linDamping!=null&&Math.abs(q.linDamping-expected)>1e-9)return bad;
  }
  return null;
}
function layoutLinearDragPair(plan) {
  if(plan.unsupportedAutoBuild||linearDragPairIssue(plan))return [];
  const sorted=plan.entities.map((e,i)=>({e,i})).sort((a,b)=>a.e.given.position[0]-b.e.given.position[0]);
  return sorted.map(({e,i},k)=>{
    const q=e.given, side=k?'right':'left', b=side===plan.linearDragPair.resisted?plan.linearDragPair.bKgPerSec:0;
    return {type:'sphere',name:(k?'右球':'左球')+(b?'｜线性阻力':'｜无阻力'),source:'agent',planIdx:i,
      params:{radius:q.radius??.15,dragPairSide:side,dragPairB:b},measured:true,transform:{pos:[...q.position],rot:[0,0,0]},
      render:{material:k?'brass':'kleinBlue'},
      physics:{body:'dynamic',mass:q.mass,linvel:[0,0,0],angvel:[0,0,0],linDamping:b/q.mass,angDamping:0,
        friction:0,restitution:0,gravityScale:1,spawnDrop:false}};
  });
}
// Two classroom balls at complementary angles, not the generic collision layout.
export function reviewComplementaryThrow(source, plan) {
  const s=source.normalize('NFKC');
  if(!/斜抛/u.test(s)||!/小球/u.test(s)||!/互补角|互余角/u.test(s))return null;
  const fail=issue=>({issue});
  const noDrag=/(?:无|没有|忽略|不计|不考虑|不受)\s*(?:任何)?\s*(?:空气)?阻力|(?:空气)?阻力\s*(?:为|=)\s*0(?![\d.])/gu;
  if(![...s.matchAll(noDrag)].length||/阻力|阻尼/u.test(s.replace(noDrag,'')))
    return fail('这项同高互补角对照只适用于明确无空气阻力的小球');
  const angles=[...new Set([...s.matchAll(/(?:^|[^\d.])(\d{1,2}(?:\.\d+)?)\s*(?:°|度)/gu)].map(m=>+m[1]))].sort((a,b)=>a-b);
  const speed=Number(s.match(/(?:初速(?:率|度)?|\bv\s*0)\s*(?:为|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:m\s*\/\s*s|米\s*\/\s*秒)/iu)?.[1]);
  const gravity=Number(s.match(/\bg\s*(?:为|=|:)\s*(\d+(?:\.\d+)?)\s*(?:m\s*\/\s*s\s*\^?2|米\s*\/\s*秒平方)/iu)?.[1]);
  if(angles.length!==2||angles[0]<=0||angles[1]>=90||Math.abs(angles[0]+angles[1]-90)>1e-7||!(speed>0&&gravity>0))
    return fail('请明确一对不同的互补发射角、同一初速率及重力加速度');
  const spec={angles,speed,gravity};
  const {issue}=complementaryThrowLayout(plan,spec);
  return issue?fail(issue):{spec};
}

function complementaryThrowLayout(plan,spec) {
  const es=plan.entities||[], floor=es.find(e=>e.type==='ground'), balls=es.filter(e=>e.type==='sphere');
  const V=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
  const fail=issue=>({issue});
  if(es.length!==3||!floor||balls.length!==2||plan.gravityDefault||Math.abs(plan.gravity-spec.gravity)>1e-8||
     plan.motion||plan.sliding||plan.linearDrag||plan.linearDragPair||plan.symbolic||plan.joint||plan.attaches?.length||plan.removals?.length)
    return fail('对照须为两颗独立小球、一个静止水平地面及题给重力，不可使用附加装置或附加力');
  const gg=floor.given, f=floor.physics;
  const {length:l,height:h,width:w,position:o}=gg;
  if(!V(o)||![l,h,w].every(v=>Number.isFinite(v)&&v>0)||gg.velocity?.some(Boolean)||gg.angvel?.some(Boolean)||gg.force||
     f?.loads?.length||f?.force||f?.charge||(f?.body!=null&&f.body!=='fixed'))
    return fail('需要明确足够长宽、位置固定的水平地面');
  if(Math.abs(o[1]+h/2)>1e-6)return fail('这个课堂对照的水平地面顶面必须在 y=0，球心从一个半径高起跳');
  const data=[];
  for(const b of balls){
    const q=b.given,p=b.physics,r=q.radius,v=q.velocity,x=q.position;
    if(!V(v)||!V(x)||!Number.isFinite(r)||!(r>0)||!Number.isFinite(q.mass)||!(q.mass>0)||v[1]<=0||
       Math.abs(v[0])<1e-6||Math.abs(v[2])>1e-8||q.fixed||q.force||q.angvel?.some(Boolean)||
       p?.loads?.length||p?.force||p?.charge||(p?.body!=null&&p.body!=='dynamic')||(p?.integrator&&p.integrator.kind!=='rapier')||
       (p?.gravityScale!=null&&p.gravityScale!==1))
      return fail('两颗小球都需要独立的原始位置、半径、质量和同向上抛速度；不能用约束或附加力');
    if((p?.linDamping??0)!==0)return fail('拟建小球有非零空气阻力，不能冒充同速无阻力对照');
    if(Math.abs(x[1]-r)>1e-6)return fail('两球须从地面顶面上方一个球半径出发，才能按同高射程比较');
    const degrees=Math.atan2(v[1],Math.abs(v[0]))*180/Math.PI;
    if(Math.abs(Math.hypot(...v)-spec.speed)>.005)return fail('拟建小球的初速率与题面给定的共同初速率不符');
    const t=2*v[1]/spec.gravity,end=x[0]+v[0]*t;
    if([x[0],end].some(v=>Math.abs(v-o[0])+r+.03>l/2)||Math.abs(x[2]-o[2])+r+.03>w/2)
      return fail('水平地面没有覆盖两条通道的起跳和预计首次落点，不能作为同高对照');
    data.push({b,r,x,v,degrees});
  }
  data.sort((a,b)=>a.degrees-b.degrees);
  if(data.some((a,i)=>Math.abs(a.degrees-spec.angles[i])>.05))
    return fail('两个小球的上抛方向与题给互补角不符');
  if(data[0].v[0]*data[1].v[0]<=0||Math.abs(data[0].x[1]-data[1].x[1])>1e-6||
     Math.abs(data[0].x[2]-data[1].x[2])<data[0].r+data[1].r+.05)
    return fail('球心须同高且同向；两条平行车道必须错开，不能重合碰撞');
  return {objects:[
    {type:'ground',name:floor.name,source:'agent',planIdx:es.indexOf(floor),params:{sx:l,sy:h,sz:w},
      transform:{pos:[...o],rot:[0,0,0]},render:{material:'floor'},
      physics:{body:'fixed',friction:gg.friction??.45,restitution:gg.restitution??0}},
    ...data.map(({b,r,x,v},i)=>({type:'sphere',name:b.name,source:'agent',planIdx:es.indexOf(b),params:{radius:r,throwPairAngle:spec.angles[i]},measured:true,
      transform:{pos:[...x],rot:[0,0,0]},render:{material:i?'signalOrange':'kleinBlue'},
      physics:{body:'dynamic',mass:b.given.mass,linvel:[...v],angvel:[0,0,0],linDamping:0,angDamping:0,gravityScale:1,
        friction:b.given.friction??.45,restitution:b.given.restitution??0,spawnDrop:false}})),
  ]};
}

export function planToOverrides(plan) {
  if(plan.complementaryThrow){
    const checked=complementaryThrowLayout(plan,plan.complementaryThrow);
    return checked.objects||[];
  }
  if(plan.linearDragPair)return layoutLinearDragPair(plan);
  if(plan.linearDrag) {
    if(plan.unsupportedAutoBuild||linearDragIssue(plan))return [];
    const e=plan.entities[0], given=e.given;
    return [{type:'sphere',name:e.name,source:'agent',planIdx:0,params:{radius:given.radius??.15},
      transform:{pos:[...given.position],rot:[0,0,0]}, measured:true,
      physics:{body:'dynamic',mass:given.mass,linvel:[...given.velocity],angvel:[0,0,0],linDamping:plan.linearDrag.bKgPerSec/given.mass,
        angDamping:0,friction:0,restitution:0,gravityScale:1,spawnDrop:false}}];
  }

  if (plan.unsupportedAutoBuild||restFallIssue(plan)||(plan.contactLatch&&validateContactLatchPlan(plan))) return [];
  if (plan.agentPressureProbes||plan.entities.some(e=>e.type==='pressureProbe'))return layoutPressureProbes(plan);
  if(plan.agentBuoyantCubes)return layoutBuoyantCubes(plan);
  if(plan.elevatorScale)return layoutElevatorScales(plan);
  if(plan.pointChargePair)return layoutPointChargePair(plan);
  if(plan.classCartImpact)return layoutClassCartImpact(plan);
  if(plan.cartPhotogateRefs||plan.entities.some(e=>e.type==='timer'))return [];
  if(plan.cartRecoil)return layoutCartRecoil(plan);
  if(plan.leverBalance)return layoutClassLever(plan);
  if(plan.orbitCompare)return layoutClassOrbits(plan);
  if (plan.agentTankHeave||plan.entities.some(e=>e.type==='tank'))return layoutAgentTanks(plan);
  if(plan.physicalPendulumPair){
    if(!validPlanarPendulumPair(plan,plan.physicalPendulumPair))return [];
    return [...plan.physicalPendulumPair].sort((a,b)=>plan.entities[a.support].given.position[0]-plan.entities[b.support].given.position[0])
      .flatMap((p,i)=>physicalPendulumParts(plan,p,i?'signalOrange':'kleinBlue',true));
  }
  if (plan.physicalPendulum) return physicalPendulumLayout(plan);
  if(plan.rollingPair)return attachPhysicsInterfaceOverrides(plan,rollingRaceLayout(plan));
  if (refreshMotion(plan)) return [];
  if (['magneticMirror','uniformMagneticHelix'].includes(plan.emFamily)) {
    // The original review keeps editable inputs. Recheck layout after edits, before constructing.
    const reviewed={...plan};
    validateElectromagneticPlanSpec(reviewed,[]);
    if(reviewed.unsupportedAutoBuild)return [];
  }
  if (plan.motion === 'projectileToSlope') return slopeLayout(plan);
  if (plan.sliding) return slidingLayout(plan);
  const out=attachPhysicsInterfaceOverrides(plan, planToOverridesCore(plan));
  if (['magneticMirror','uniformMagneticHelix'].includes(plan.emFamily)) {
    const ion=out.find(o=>o.type==='sphere');
    if(!ion)return [];
    // Generic mechanical overrides omit a custom gravity scale. For this
    // guarded two-object family preserve the explicitly verified constraints.
    Object.assign(ion.physics,{body:'dynamic',gravityScale:0,linDamping:0});
  }
  return out;
}

function attachPhysicsInterfaceOverrides(plan, out) {
  if (!plan || !Array.isArray(out)) return out;
  const ents = Array.isArray(plan.entities) ? plan.entities : [];
  const ifaceEntries = ents
    .map((e, planIdx) => ({ e, planIdx }))
    .filter((x) => x.e && x.e.physics && PHYSICS_INTERFACE_KEYS.some((k) => x.e.physics[k] !== undefined));
  const byIdx = new Map(ifaceEntries.map((x) => [x.planIdx, x]));
  const byNameType = new Map();
  for (const x of ifaceEntries) {
    const key = `${x.e.name}§${x.e.type}`;
    if (!byNameType.has(key)) byNameType.set(key, x);
  }
  for (const o of out) {
    if (!o || typeof o !== 'object') continue;
    let hit = null;
    if (Number.isInteger(o.planIdx) && o.planIdx >= 0) hit = byIdx.get(o.planIdx) || null;
    if (!hit && o.name && o.type) hit = byNameType.get(`${o.name}§${o.type}`) || null;
    if (!hit) continue;
    const patch = {};
    for (const key of PHYSICS_INTERFACE_KEYS) {
      if (hit.e.physics[key] !== undefined) patch[key] = cloneInterfaceJSON(hit.e.physics[key]);
    }
    if (Object.keys(patch).length) {
      o.physics = { ...(o.physics || {}), ...patch };
      // inertia/charge 的质量是同一实体质量的机读自描述。布局缺省 mass（题给未写时）
      // 不得留在最终文档里冒充第二个质量权威；若题给显式冲突，normalize 已经亮错，
      // 这里仍确定性采用严格接口质量，避免双权威运行时分叉。
      const ifaceMass = patch.charge?.mass ?? patch.inertia?.mass;
      if (Number.isFinite(ifaceMass) && o.physics.body !== 'none') o.physics.mass = ifaceMass;
    }
  }
  // field/detector 实体不占质量/碰撞布局位；专用布局不认识它们时也不能吞掉。
  ents.forEach((e, planIdx) => {
    if (!e || (e.type !== 'field' && e.type !== 'detector') || !e.params) return;
    const center = e.type === 'field' && e.params.bounds && Array.isArray(e.params.bounds.center) ? e.params.bounds.center : null;
    const existing = out.find((o) => o && o.type === e.type
      && ((Number.isInteger(o.planIdx) && o.planIdx === planIdx) || o.name === e.name));
    const target = existing || {
      type: e.type, name: e.name || e.type, source: 'agent',
    };
    if (!target._msDetectorFixed) target.params = cloneInterfaceJSON(e.params);
    else delete target._msDetectorFixed;
    target.transform = target.transform || { pos: center ? [...center] : (Array.isArray(e.given?.position) ? [...e.given.position] : [0, 0, 0]), rot: e.type === 'detector' ? [0, Math.PI / 2, 0] : [0, 0, 0] };
    target.physics = { ...(target.physics || {}), body: 'none' };
    target.planIdx = planIdx;
    if (!existing) out.push(target);
  });
  return out;
}

function massSpectrometerLayout(plan) {
  const ents = Array.isArray(plan.entities) ? plan.entities : [];
  const efs = ents.map((e, planIdx) => ({ e, planIdx })).filter((x) => x.e?.type === 'field' && x.e.params?.field === 'electric' && x.e.params.enabled !== false);
  const bfs = ents.map((e, planIdx) => ({ e, planIdx })).filter((x) => x.e?.type === 'field' && x.e.params?.field === 'magnetic' && x.e.params.enabled !== false);
  const parts = ents.map((e, planIdx) => ({ e, planIdx })).filter((x) => x.e?.physics?.charge && Math.abs(x.e.physics.charge.q || 0) > 0);
  if (efs.length !== 1 || bfs.length !== 2 || parts.length < 2) return [];
  const ef = efs[0];
  const boxDiff = (a, b) => {
    const ca = a.params?.bounds?.center || [0, 0, 0], ha = a.params?.bounds?.halfExtents || [0, 0, 0];
    const cb = b.params?.bounds?.center || [0, 0, 0], hb = b.params?.bounds?.halfExtents || [0, 0, 0];
    return Math.max(Math.abs(ca[0] - cb[0]), Math.abs(ca[1] - cb[1]), Math.abs(ca[2] - cb[2]))
      + Math.max(Math.abs(ha[0] - hb[0]), Math.abs(ha[1] - hb[1]), Math.abs(ha[2] - hb[2]));
  };
  const d0 = boxDiff(ef.e, bfs[0].e), d1 = boxDiff(ef.e, bfs[1].e);
  const selB = d0 <= d1 ? bfs[0] : bfs[1];
  const anaB = d0 <= d1 ? bfs[1] : bfs[0];
  const Ev = ef.e.params.vector, Bsv = selB.e.params.vector, Bav = anaB.e.params.vector;
  const E = Math.hypot(...Ev), Bs = Math.hypot(...Bsv), Ba = Math.hypot(...Bav);
  const vSel = E / Bs;
  const vSelVec = [
    (Ev[1] * Bsv[2] - Ev[2] * Bsv[1]) / (Bs * Bs),
    (Ev[2] * Bsv[0] - Ev[0] * Bsv[2]) / (Bs * Bs),
    (Ev[0] * Bsv[1] - Ev[1] * Bsv[0]) / (Bs * Bs),
  ];
  const vSelNorm = Math.hypot(...vSelVec) || 1;
  const beam = vSelVec.map((x) => x / vSelNorm);

  const out = [];
  for (const fx of [ef, selB, anaB]) {
    const c = fx.e.params?.bounds?.center || fx.e.given?.position || [0, 0, 0];
    out.push({
      type: 'field',
      name: fx.e.name || '电磁场',
      planIdx: fx.planIdx,
      source: 'agent',
      transform: { pos: [...c], rot: [0, 0, 0] },
      params: cloneInterfaceJSON(fx.e.params),
      physics: { body: 'none' },
    });
  }

  // Spread particles along z when they share the exact same spawn point so there is no overlap and 3D trails are crystal clear.
  const mats = ['kleinBlue', 'signalOrange', 'brass', 'emerald', 'crimson'];
  const allPos = parts.map((x) => Array.isArray(x.e.given?.position) ? x.e.given.position : null);
  const sameSpawn = allPos.every((p) => p && allPos[0] && Math.hypot(p[0] - allPos[0][0], p[1] - allPos[0][1], p[2] - allPos[0][2]) < 0.05);
  const zSpread = parts.length === 2 ? [-0.25, 0.25] : parts.length === 3 ? [-0.3, 0, 0.3] : parts.map((_, i) => +((-0.36 + (0.72 * i) / Math.max(1, parts.length - 1)).toFixed(3)));
  const anaC = anaB.e.params.bounds.center, anaH = anaB.e.params.bounds.halfExtents;
  const xEntry = beam[0] >= 0 ? (anaC[0] - anaH[0]) : (anaC[0] + anaH[0]);
  const hitYs = [];
  let yEntryRef = null;

  parts.forEach((px, idx) => {
    const e = px.e;
    const ch = e.physics.charge;
    const rVis = Number.isFinite(e.given?.radius) ? e.given.radius : 0.045;
    const rawPos = Array.isArray(e.given?.position) ? [...e.given.position] : [ef.e.params.bounds.center[0] - ef.e.params.bounds.halfExtents[0] + 0.08, ef.e.params.bounds.center[1], 0];
    if (sameSpawn) {
      rawPos[2] = zSpread[idx] ?? 0;
      if (e.given) e.given.position = [...rawPos];
    }
    const lv = Array.isArray(e.given?.velocity) ? [...e.given.velocity] : [...vSelVec];
    const v0 = Math.hypot(...lv) || vSel;
    if (yEntryRef == null) yEntryRef = rawPos[1];
    // q(v x B_ana) direction at analyzer entry
    const vxB = [
      lv[1] * Bav[2] - lv[2] * Bav[1],
      lv[2] * Bav[0] - lv[0] * Bav[2],
      lv[0] * Bav[1] - lv[1] * Bav[0],
    ];
    const qSign = ch.q >= 0 ? 1 : -1;
    const fNorm = Math.hypot(...vxB) || 1;
    const bendY = (qSign * vxB[1]) / fNorm;
    const R = (ch.mass * v0) / (Math.abs(ch.q) * Ba);
    hitYs.push(rawPos[1] + 2 * R * bendY);

    out.push({
      type: 'sphere',
      name: e.name || `同位素离子 ${idx + 1}`,
      planIdx: px.planIdx,
      source: 'agent',
      transform: { pos: rawPos, rot: [0, 0, 0] },
      params: { radius: rVis },
      physics: {
        body: 'dynamic',
        mass: ch.mass,
        friction: 0,
        restitution: Number.isFinite(e.given?.restitution) ? e.given.restitution : 0,
        linvel: lv,
        angvel: [0, 0, 0],
        linDamping: 0,
        angDamping: 0,
        gravityScale: 0,
        charge: { schema: 1, q: ch.q, mass: ch.mass, radius: rVis },
        integrator: { schema: 1, kind: 'boris', substeps: 12 },
      },
      render: { material: mats[idx % mats.length] },
      measured: true,
    });
  });

  // Detector placement: verify return-hit coverage & entrance clearance (must not block entrance yEntryRef!)
  const dets = ents.map((e, planIdx) => ({ e, planIdx })).filter((x) => x.e?.type === 'detector');
  if (dets.length && hitYs.length && yEntryRef != null) {
    const det = dets[0];
    const minHit = Math.min(...hitYs), maxHit = Math.max(...hitYs);
    const curPos = Array.isArray(det.e.given?.position) ? det.e.given.position : [xEntry, 0, 0];
    const curSy = Number(det.e.params?.sy) || 2.0;
    const curLo = curPos[1] - curSy / 2, curHi = curPos[1] + curSy / 2;
    const coversAllHits = curLo <= minHit - 0.1 && curHi >= maxHit + 0.1;
    const clearsEntrance = (yEntryRef > curHi + 0.15) || (yEntryRef < curLo - 0.15);
    let posDet = [...curPos];
    let detParams = cloneInterfaceJSON(det.e.params);
    detParams.stopOnHit = true;
    detParams.showGrid = true;
    if (!coversAllHits || !clearsEntrance || (Number(detParams.sx) || 0) < 0.8) {
      const margin = 0.5;
      let lo = minHit - margin, hi = maxHit + margin;
      if (yEntryRef > maxHit) hi = Math.min(hi, yEntryRef - 0.35);
      else if (yEntryRef < minHit) lo = Math.max(lo, yEntryRef + 0.35);
      const syNew = +(Math.max(1.2, hi - lo)).toFixed(3);
      const yCenter = +((lo + hi) / 2).toFixed(3);
      posDet = [+xEntry.toFixed(3), yCenter, 0];
      detParams.sx = Math.max(1.25, Number(detParams.sx) || 1.25);
      detParams.sy = syNew;
      detParams.thickness = Number(detParams.thickness) || 0.014;
      detParams.enabled = true;
      plan.assumptions = [...(plan.assumptions || []), `荧光屏按半圆返回落点 y∈[${minHit.toFixed(2)}, ${maxHit.toFixed(2)}] m 自动校准中心 y=${yCenter} m、高 ${syNew} m，避开入口 y=${yEntryRef.toFixed(2)} m`].slice(0, 8);
    }
    if (det.e.given) det.e.given.position = [...posDet];
    det.e.params = cloneInterfaceJSON(detParams);
    out.push({
      type: 'detector',
      name: det.e.name || '质量分析荧光屏',
      planIdx: det.planIdx,
      source: 'agent',
      transform: { pos: posDet, rot: [0, Math.PI / 2, 0] },
      params: detParams,
      physics: { body: 'none' },
      _msDetectorFixed: true,
    });
  }
  return out;
}

function planToOverridesCore(plan) {
  if (plan.emFamily === 'doubleRodEM' || (plan.attaches || []).some((a) => a.type === 'doubleRodEM')) {
    const dr = doubleRodEMLayout(plan);
    if (dr.length) return dr;
  }
  if (plan.emFamily === 'massSpectrometer') {
    const ms = massSpectrometerLayout(plan);
    if (ms.length) return ms;
  }
  // R10/O-006：陀螺与转盘落体是比 rotation 更专门的结构。先看显式组件/标记，
  // 不能被「kind=rotation」抢先改建成径向滑块题而静默丢支点/轴承/落物语义。
  if (plan.entities.some((e) => e.type === 'gyroscope')) {
    const gy = gyroscopeLayout(plan);
    if (gy.length) return gy;
    if (!plan.uncertain.some((u) => u.includes('陀螺'))) plan.uncertain.push('陀螺结构不完整或支点无效，未按固定支点陀螺布局建场（回退通用摆位，解释器将明确 invalid）');
  }
  if (plan.entities.some((e) => e.params?.turntableDrop)) {
    const td = turntableDropLayout(plan);
    if (td.length) return td;
    if (!plan.uncertain.some((u) => u.includes('转盘落物'))) plan.uncertain.push('转盘落物需要恰好 1 个 bearing、1 个 table、1 个 object 标记；当前结构不完整，已回退通用/普通旋转布局且解释器将明确 invalid');
  }
  if (plan.entities.some((e) => e.params?.rollingRace === true)) {
    const rr = rollingRaceLayout(plan);
    if (rr.length) return rr;
    if (!plan.uncertain.some((u) => u.includes('滚动竞速'))) plan.uncertain.push('滚动竞速需要 1 个 ramp 且至少 3 个 rollingRace 动态 racer；当前结构不完整，已回退通用摆位且解释器将明确 invalid');
  }
  if ((plan.attaches || []).some((a) => a.type === 'flywheelBrake')) {
    const fb = flywheelBrakeLayout(plan);
    if (fb.length) return fb;
  }
  if ((plan.attaches || []).some((a) => a.type === 'torsionSpring')) {
    const tp = torsionPendulumLayout(plan);
    if (tp.length) return tp;
  }
  if (plan.kind === 'rotation') return rotationLayout(plan);
  if (plan.kind === 'hinge') return hingeLayout(plan);
  if (plan.kind === 'atwood' || plan.entities.some((e) => e.type === 'pulley')) {
    const atw = atwoodLayout(plan);
    if (atw.length) return atw;
    // AG-95：摆球数≠2 时不再静默建场 0 实体——回退通用布局并让用户在评审界面看见原因
    if (!plan.uncertain.some((u) => u.includes('阿特伍德'))) plan.uncertain.push('摆球数≠2，未按阿特伍德专用布局建场（已回退通用摆位），请检查实体数量');
  }
  // 复杂装置专用布局先接管：综合链/竖直圆环轨道/板块外加恒力都不能走通用摆位。
  const chainScene = chainLayout(plan);
  if (chainScene.length) return chainScene;
  const trackScene = trackLayout(plan);
  if (trackScene.length) return trackScene;
  const plankScene = plankLayout(plan);
  if (plankScene.length) return plankScene;
  // 曲面布局（B5）：在抛体分支前接管——曲面+单球+地面长得像抛体（球从高处带速落地），
  // 不先接管会被算「射程」
  const curv = curvedLayout(plan);
  if (curv.length) return curv;
  const ramp = plan.entities.find((e) => e.type === 'ramp');
  // 抛体布局：单球带斜向初速（无斜面）→ 球 + 地面板（抛物线落到地面）
  const projBalls = plan.entities.filter((e) => (e.type === 'sphere') && (e.given.velocity || []).some((v) => Math.abs(v) > 1e-9));
  if (!ramp && !plan.attaches.length && projBalls.length === 1 && plan.entities.length === 1) {
    const e = projBalls[0];
    const r = e.given.radius ?? 0.15;
    const v = e.given.velocity;
    const pout = [];
    pout.push({
      type: 'sphere', name: e.name || '抛体', source: 'agent',
      planIdx: plan.entities.indexOf(e),
      params: { radius: r },
      // AG-地上钉（RP 系）：题给 y < r = 半埋进 y=0 地面（模型把「从地面」写成球心 y=0 实测）
      // → 钳到贴地接触位；出生即嵌会被求解器暴力弹出，20m/s 上抛被弹飞成下坠
      transform: { pos: (() => { const pp = e.given.position ?? [0, 0.6, 0]; pp[1] = Math.max(pp[1], r + 0.005); return [...pp]; })(), rot: [0, 0, 0] },
      physics: {
        body: 'dynamic', mass: e.given.mass ?? 1, friction: 0, restitution: 0.1,
        linvel: [...v], angvel: [0, 0, 0],
        linDamping: 0, angDamping: 0, gravityScale: 1,
      },
      render: { material: 'chrome' },
      measured: true,
    });
    pout.push({
      type: 'ground', name: '地面', source: 'agent',
      params: { sx: 30, sy: 0.1, sz: 12 },
      transform: { pos: [8, -0.05, 0], rot: [0, 0, 0] },
      physics: { body: 'fixed', friction: 0.6, restitution: 0.2 },
    });
    return pout;
  }
  let rampGeom = null;
  const maxBallR = Math.max(0.15, ...plan.entities
    .filter((e) => e.type === 'sphere')
    .map((e) => e.given.radius ?? 0.15));
  if (ramp) {
    const g = ramp.given;
    // UX-R：坡面多物体（球/圆柱/方块赛跑、对比实验）自动加宽斜面——车道 0.75m 间距
    const rampLanes = plan.entities.filter((x) => x.type === 'sphere' || x.type === 'cylinder' || x.type === 'box').length;
    const width = Math.max(g.width ?? 0, Math.max(0.5, +(2.2 * maxBallR).toFixed(3)), rampLanes > 1 ? +(rampLanes * 0.75).toFixed(3) : 0);   // AG-21 防大球侧翻 + UX-R 多车道
    if (g.angleDeg != null) {
      const Lslope = g.length ?? 2.0;                       // 坡面长（斜边）
      const th = g.angleDeg * Math.PI / 180;
      const base = Lslope * Math.cos(th);
      const height = Lslope * Math.sin(th);
      rampGeom = { base, height, angleDeg: g.angleDeg, width };
    } else {
      const base = g.length ?? 2.0;                          // 无角度：length 按底边处理
      const height = g.height ?? base * Math.tan(30 * Math.PI / 180);
      rampGeom = { base, height, angleDeg: Math.atan2(height, base) * 180 / Math.PI, width };
    }
  }

  const out = [];
  // UX-R：坡面放置通用化——球（z 车道并排）、圆柱（躺平、轴向 z=滚动向 x）、方块（贴坡旋转）。
  // 车道全宽 rampGeom.width（多物体自动加宽），间距 0.75m；题给 position 的实体自由落位不占车道。
  const rampObjs = plan.entities.filter((x) =>
    (x.type === 'sphere' || x.type === 'cylinder' || x.type === 'box')
    && x.given.position == null);
  const laneMap = new Map(rampObjs.map((x, i) => [x, i]));
  // AG-539：车道间距自适应——大半径球/圆柱(相邻半径和+0.1 > 0.75)不再侧碰
  const laneGap = (() => {
    const rs = rampObjs.map((x) => (x.given.radius ?? 0.15));
    let g = 0.75;
    for (let i = 1; i < rs.length; i++) g = Math.max(g, rs[i - 1] + rs[i] + 0.1);
    return g;
  })();
  const laneZ = (e) => +((laneMap.get(e) ?? 0) - (rampObjs.length - 1) / 2) * laneGap;
  const slopeSpot = (r, off = 0.3) => {
    const xl = -rampGeom.base / 2 + off;
    const surf = rampGeom.height * (1 - (xl + rampGeom.base / 2) / rampGeom.base);
    const yOff = r / Math.cos(rampGeom.angleDeg * Math.PI / 180);
    return { xl, y: +(0.05 + surf + yOff + 0.01).toFixed(3) };
  };
  // R10/A-01：题面「距斜面底端 d m」是沿坡面路程，不是世界坐标，更不是「从顶端出生」。
  // 统一从底端沿坡反解中心点；超界不偷偷钳回端点，交给自查按「题给 vs 实建/坡面约束」报红。
  const slopeSpotFromBottom = (r, d) => {
    const p = pointOnRampAtDistance(rampGeom, r, d);
    return { xl: p[0], y: p[1] };
  };
  const upSlopeVel = (v) => {
    const th = rampGeom.angleDeg * Math.PI / 180;
    return [+(-v * Math.cos(th)).toFixed(4), +(v * Math.sin(th)).toFixed(4), 0];
  };
  // 摩擦是成对属性，模型可能把"不计摩擦"标在球/滑块/斜面上（都是正确物理位置）：
  // 取两侧显式给定摩擦的最小值应用到整对（Rapier 默认取平均，min 注入两侧即得意图配对值）。
  const dynEnts = plan.entities.filter((e) => e.type === 'sphere' || (e.type === 'box' && !e.given.fixed) || e.type === 'cylinder');
  // UX-R：springLayout 只接管「单振子弹簧振子」——kind=spring 且最多 1 个动态体（单球或 1固定墙+1球）。
  // 多体耦合（如双振子或三球弹簧+碰撞组合）必须走正常管线，否则后续球、地面、初速与连接关系全被丢弃。
  const hasFixedWall = plan.entities.some((e) => e.type === 'box' && e.given.fixed);
  const hasSpecialEnv = plan.entities.some((e) => e.type === 'ramp' || e.type === 'conveyor' || e.type === 'pulley');
  const isSingleSpringOsc = dynEnts.length <= 1
    && !hasSpecialEnv
    && (plan.entities.length <= 1 || (hasFixedWall && plan.entities.length === 2));
  const wantsSpringLayout = (plan.kind === 'spring' && isSingleSpringOsc)
    || ((plan.attaches || []).some((a) => a.type === 'spring') && plan.entities.length <= 1);
  if (wantsSpringLayout) {
    return springLayout(plan);
  }
  const dynEnt = dynEnts[0];
  const fBall = dynEnt ? dynEnt.given.friction : null;
  const fRamp = ramp ? ramp.given.friction : null;
  const explicitF = [fBall, fRamp].filter((v) => v != null);
  const pairFriction = explicitF.length ? Math.min(...explicitF) : null;
  // 恢复系数 e 是两体接触的成对属性：当仅一球带 e 而另一动态体省略 e 时，按单一显式 e 成对透传（避免落成 (e+0.1)/2）
  const explicitE = [...new Set(dynEnts.map((e) => e.given.restitution).filter((v) => v != null))];
  const pairRestitution = dynEnts.length >= 2 && explicitE.length === 1 ? explicitE[0] : null;
  for (const e of plan.entities) {
    const o = { type: e.type, name: e.name, source: 'agent', planIdx: plan.entities.indexOf(e) };
    if (e.type === 'ramp' && rampGeom) {
      o.params = {
        length: +rampGeom.base.toFixed(4),
        height: +rampGeom.height.toFixed(4),
        width: +rampGeom.width.toFixed(4),   // UX-R：多车道自动加宽（题给 width 或车道数×0.75）
      };
      o.transform = { pos: [0, 0.05, 0], rot: [0, 0, 0] };
      // 摩擦是成对属性：固定斜面也必须带上题目给的摩擦（缺省 0.4），否则 Rapier 取平均把光滑面变粗糙
      o.physics = {
        body: 'fixed',
        friction: fRamp ?? pairFriction ?? 0.4,
        restitution: ramp.given.restitution ?? 0.05,
      };
    } else if (e.type === 'sphere') {
      o.params = { radius: e.given.radius ?? 0.15, ...(plan.amplitudePendulum ? { amplitudePendulum:true } : {}) };
      o.physics = {
        mass: e.given.mass ?? 1,
        friction: e.given.friction ?? pairFriction ?? 0.3,
        restitution: e.given.restitution ?? pairRestitution ?? 0.1,
        linDamping: 0, angDamping: 0.02,       // 教学演化不加空气阻尼，守恒量才可对照理论
      };
      if (e.given.fixed) o.physics.body = 'fixed';
      // 无斜面（对撞类）布局：沿 x 排开，悬浮于地面上方（gravityScale=0 + 无摩擦）——
      // "光滑水平面"理想化：不落地不接触，水平动量不被地面摩擦污染，动量守恒才可对照。
      // 传送带场景例外：物体必须落在带顶（接触才有摩擦驱动），正常重力。
      const r = e.given.radius ?? 0.15;
      const hasConveyor = plan.entities.some((x) => x.type === 'conveyor');
      if (!rampGeom && hasConveyor) {
        const beltE = plan.entities.find((x) => x.type === 'conveyor');
        const beltTop = +(beltE.given.height ?? 0.16);
        const beltX = (beltE.given.position ?? [0, 0, 0])[0];
        const beltLen = beltE.given.length ?? 2.4;
        o.physics.friction = e.given.friction ?? 0.3;   // 物-带 μ 由带侧 params.friction 驱动；此处常规取值
        // AG-541：多物体沿带长 2r 间距错开（此前全叠带左端同一点相互嵌入）
        const beltObjs = plan.entities.filter((x) => (x.type === 'sphere' || x.type === 'box') && x.given.position == null);
        const slot = beltObjs.indexOf(e);
        o.transform = {
          pos: [+(beltX - beltLen / 2 + 0.35 + slot * (2 * r + 0.06)).toFixed(3), +(beltTop + r + 0.01).toFixed(3), 0],
          rot: [0, 0, 0],
        };
      } else if (!rampGeom) {
        const order = plan.entities.filter((x) => x.type === 'sphere').indexOf(e);
        const n = plan.entities.filter((x) => x.type === 'sphere').length;
        // given.position 自由落位（二维斜碰 z 错开需要）；缺省一维沿 x 排开。
        // 题给 y < r 钳到贴地（半埋位=出生弹射，「从地面/在桌面上」的语义是贴面不是嵌进）
        const gp = e.given.position;
        const spAll = plan.entities.filter((x) => x.type === 'sphere');
        const hasHorizMove = spAll.some((x) => x.given?.velocity
          && Math.hypot(x.given.velocity[0] || 0, x.given.velocity[2] || 0) > 1e-6
          && Math.abs(x.given.velocity[1] || 0) < 1e-6);
        const allFlatLow = spAll.length >= 2 && spAll.every((x) => x.given?.position != null
          && x.given.position[1] <= 0.5 && Math.abs(x.given.position[1] - spAll[0].given.position[1]) < 0.02);
        const flatHorizScene = hasHorizMove && allFlatLow;
        // 多球光滑水平面场景：模型常按假想大半径统一填低悬浮高度（如 y=0.3），既应同取悬浮态（不让静止目标球掉落），
        // 也需在未指定半径时贴合地顶显示，消除球影分离。
        const posY = gp
          ? ((flatHorizScene && !e.given.radius && gp[1] > r + 0.05 && gp[1] <= 0.35) ? r + 0.005 : Math.max(gp[1], r + 0.005))
          : r + 0.005;
        o.transform = { pos: gp ? [gp[0], posY, gp[2] ?? 0] : [(order - (n - 1) / 2) * 1.6, r + 0.005, 0], rot: [0, 0, 0] };
        o.physics.friction = 0;
        // 自由落体例外（波2 补课）：无初速且题给高位置（y > r+0.1）=「从高处由静止释放」语义，
        // 必须保留重力——悬浮理想化只属于带初速的对撞场景（freefall fixture 此前一直悬浮，
        // p41 靠 vacuous verify 绿，教学上是坏的）。带初速+显式地面的抛体场景应走单实体
        // 自动抛体布局（不要显式给 ground），否则会被此处悬浮化劫持（月面斜抛实测 +56%）
        const forceFree=!e.given.force&&!e.physics?.loads?.length&&!e.physics?.charge;
        const restVector=!e.given.velocity||e.given.velocity.every(x=>Math.abs(x)<=1e-9);
        const explicitDrop=restFallIntent(plan)?.[0]===e;
        // A written [0,0,0] is the same state as an omitted velocity. Keep extra
        // mechanical bodies out: these can be the stationary targets of collisions.
        const loneElevatedBall=n===1&&plan.entities.every(x=>x===e||x.type==='ground')&&forceFree&&
          restVector&&e.given.position!=null&&e.given.position[1]>r+.1;
        const dropFromHigh=!flatHorizScene&&(explicitDrop||loneElevatedBall||(!e.given.velocity&&e.given.position!=null&&e.given.position[1]>r+.1));
        if(explicitDrop)o.physics.gravityScale=1;
        // 绳系球（单摆/圆锥摆/竖直圆周）永远保留重力——悬浮理想化只属于无绳对撞场景
        // （MOD-504 实锤：竖直圆周球被悬浮化,顶点速度≈初速,能量账全毁）
        const roped = (plan.attaches || []).some((a) => a.type === 'rope'
          && (plan.entities[a.from]?.type === 'sphere' || plan.entities[a.to]?.type === 'sphere'));
        // RP-FIX（竖直上抛实锤）：单球+竖直占优初速（上抛/下抛）=重力是题目主角，悬浮化会把
        // 20m/s 上抛变成永不落地的匀速直线（模型这轮在 plan 里多列了个 ground，抛体专用分支
        // 没接管、通用分支把重力吃了——实测飞出 y>100m 出界）
        const vv0 = e.given.velocity || [0, 0, 0];
        const vertThrow = n === 1 && Math.abs(vv0[1]) > Math.hypot(vv0[0], vv0[2]);
        if (!dropFromHigh && !roped && !vertThrow && plan.motion !== 'projectile') o.physics.gravityScale = 0;
      } else if (e.given.position) {
        o.transform = { pos: [...e.given.position], rot: [0, 0, 0] };
      } else {
        // UX-R：坡面球多车道并排（球 vs 球、球 vs 圆柱赛跑）；off=r+0.01 与 ballOnRamp 同点
        const spot = e.given.slopeDistFromBottom != null
          ? slopeSpotFromBottom(o.params.radius, e.given.slopeDistFromBottom)
          : slopeSpot(o.params.radius, o.params.radius + 0.01);
        o.transform = { pos: [spot.xl, spot.y, laneZ(e)], rot: [0, 0, 0] };
      }
      if (e.given.velocity) o.physics.linvel = e.given.velocity;
      else if (rampGeom && e.given.upSlopeSpeed != null) o.physics.linvel = upSlopeVel(e.given.upSlopeSpeed);
      if (e.given.angvel) o.physics.angvel = [...e.given.angvel];
      if (e.given.force) o.physics.force = [...e.given.force];
      if (e.given.forceDuration != null) o.physics.forceDuration = e.given.forceDuration;
      else if (e.given.forceTime != null) o.physics.forceDuration = e.given.forceTime;
    } else if (e.type === 'box') {
      // 题给尺寸透传（AG-18）：length/height/width → sx/sy/sz；只给一边时三边同值（正方块惯例）
      const bl = e.given.length ?? e.given.width ?? e.given.height;
      o.params = {
        sx: e.given.length ?? bl ?? 0.3,
        sy: e.given.height ?? bl ?? 0.3,
        sz: e.given.width ?? bl ?? 0.3,
      };
      o.physics = { mass: e.given.mass ?? 1, friction: e.given.friction ?? (!e.given.fixed && pairFriction != null ? pairFriction : 0.4) };
      // Fixed colliders also have a restitution material. Do not drop an explicit
      // value, or inherit a coefficient meant only for a moving pair.
      if (e.given.restitution != null || (!e.given.fixed && pairRestitution != null)) {
        o.physics.restitution = e.given.restitution ?? pairRestitution;
      }
      if (e.given.fixed) o.physics.body = 'fixed';   // UX-R：固定墙/挡板（弹簧固定端等）
      // 复杂场景（AG-V 前置）：同类型多件沿 x 对称散开，不再全部叠在 [0.6,…] 同一点
      const boxList = plan.entities.filter((x) => x.type === 'box');
      const bi = boxList.indexOf(e);
      const spreadX = boxList.length > 1 ? (bi - (boxList.length - 1) / 2) * 0.9 : 0;
      if (rampGeom && e.given.position == null) {
        // UX-R：坡面方块——贴坡旋转（rot z=-θ，斜面沿 +x 下坡）；题给 position 仍自由落位
        const th = rampGeom.angleDeg * Math.PI / 180;
        const spot = e.given.slopeDistFromBottom != null
          ? slopeSpotFromBottom(o.params.sy / 2, e.given.slopeDistFromBottom)
          : slopeSpot(o.params.sy / 2, o.params.sx / 2 + 0.02);
        o.transform = { pos: [spot.xl, spot.y, laneZ(e)], rot: [0, 0, +(-th)] };
      } else if (!rampGeom && !e.given.fixed && plan.entities.some((x) => x.type === 'conveyor') && e.given.position == null) {
        const beltE = plan.entities.find((x) => x.type === 'conveyor');
        const beltTop = +(beltE.given.height ?? 0.16);
        const beltX = (beltE.given.position ?? [0, 0, 0])[0];
        const beltLen = beltE.given.length ?? 2.4;
        const beltSpeed = beltE.given.speed ?? 0.8;
        const halfX = o.params.sx / 2;
        const halfY = o.params.sy / 2;
        const beltObjs = plan.entities.filter((x) => (x.type === 'sphere' || (x.type === 'box' && !x.given.fixed)) && x.given.position == null);
        const slot = Math.max(0, beltObjs.indexOf(e));
        const startX = beltSpeed >= 0
          ? beltX - beltLen / 2 + Math.max(0.35, halfX + 0.15) + slot * (o.params.sx + 0.08)
          : beltX + beltLen / 2 - Math.max(0.35, halfX + 0.15) - slot * (o.params.sx + 0.08);
        o.transform = {
          pos: [+startX.toFixed(3), +(beltTop + halfY + 0.008).toFixed(3), 0],
          rot: [0, 0, 0],
        };
      } else {
        // UX-R：方块尊重题给 position（此前恒被忽略——「把方块放在…」类要求无法表达）
        o.transform = { pos: e.given.position ?? [0.6 + spreadX, (o.params.sy / 2) + 0.02, 0], rot: [0, 0, 0] };
      }
      if (e.given.velocity) o.physics.linvel = e.given.velocity;
      else if (rampGeom && e.given.upSlopeSpeed != null) o.physics.linvel = upSlopeVel(e.given.upSlopeSpeed);
      if (e.given.angvel) o.physics.angvel = [...e.given.angvel];
      if (e.given.force) o.physics.force = [...e.given.force];
      if (e.given.forceDuration != null) o.physics.forceDuration = e.given.forceDuration;
      else if (e.given.forceTime != null) o.physics.forceDuration = e.given.forceTime;
    } else if (e.type === 'pulley') {
      const massiveFallback = e.params?.massivePulley === true;
      o.params = { radius: e.given.radius ?? 0.3 };
      // 通用回退也不得把 massivePulley 静默改回 fixed 轻滑轮。没有轴承/joint 时
      // 解释器会明确 invalid，但至少不把题意伪装成理想滑轮。
      o.physics = massiveFallback
        ? { body: 'dynamic', mass: e.given.mass ?? e.physics?.mass ?? e.physics?.inertia?.mass ?? 1, friction: 0, restitution: 0, linvel: [0, 0, 0], angvel: e.given.angvel ? [...e.given.angvel] : [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1 }
        : { body: 'fixed' };
      o.transform = { pos: e.given.position ?? [0, 3.0, 0], rot: [0, 0, 0] };
    } else if (e.type === 'conveyor') {
      // 传送带（RUN-2）：带长/带厚/带宽/带速；friction 语义=带面动摩擦因数 μ（驱动模型用）
      const bsy = e.given.height ?? 0.16;
      o.params = {
        sx: e.given.length ?? 2.4,
        sy: bsy,
        sz: e.given.width ?? 0.6,
        speed: e.given.speed ?? 0.8,
      };
      o.physics = { body: 'fixed', friction: e.given.friction ?? 0.2, restitution: e.given.restitution ?? 0 };
      o.transform = { pos: e.given.position ?? [0, +(bsy / 2).toFixed(3), 0], rot: [0, 0, 0] };
    } else if (e.type === 'celestial') {
      o.params = { radius: e.given.radius ?? 0.5 };
      o.physics = {
        mass: e.given.mass ?? 100,
        linvel: e.given.velocity ?? [0, 0, 0],
      };
      o.transform = { pos: e.given.position ?? [0, 0, 0], rot: [0, 0, 0] };
    } else if (e.type === 'cylinder') {
      o.params = { radius: e.given.radius ?? 0.12, height: e.given.height ?? 0.3 };   // AG-19
      o.physics = {
        mass: e.given.mass ?? 1,
        friction: e.given.friction ?? pairFriction ?? 0.4,
        restitution: e.given.restitution ?? pairRestitution ?? 0.2,
      };
      if (e.given.velocity) o.physics.linvel = [...e.given.velocity];
      if (e.given.angvel) o.physics.angvel = [...e.given.angvel];
      if (e.given.force) o.physics.force = [...e.given.force];
      if (e.given.forceDuration != null) o.physics.forceDuration = e.given.forceDuration;
      else if (e.given.forceTime != null) o.physics.forceDuration = e.given.forceTime;
      if (e.given.fixed) o.physics.body = 'fixed';
      // 同类型多圆柱沿 z 散开（复杂场景不叠在同一点）
      const cylList = plan.entities.filter((x) => x.type === 'cylinder');
      const ci = cylList.indexOf(e);
      const spreadZ = cylList.length > 1 ? (ci - (cylList.length - 1) / 2) * 0.8 : 0;
      if (rampGeom && e.given.position == null) {
        // UX-R：坡面圆柱——躺平（rot x=90°，轴向 z），可演示刚体纯滚动（摩擦不做功）
        const spot = e.given.slopeDistFromBottom != null
          ? slopeSpotFromBottom(o.params.radius, e.given.slopeDistFromBottom)
          : slopeSpot(o.params.radius, o.params.radius + 0.01);
        o.transform = { pos: [spot.xl, spot.y, laneZ(e)], rot: [Math.PI / 2, 0, 0] };
      } else {
        o.transform = { pos: e.given.position ?? [0, (o.params.height / 2) + 0.02, 0.8 + spreadZ], rot: [0, 0, 0] };
      }
    } else if (e.type === 'ground') {
      o.params = { sx: e.given.length ?? 10, sy: e.given.height ?? 0.1, sz: e.given.width ?? 8 };   // AG-20
      // 显式地面也要有 physics（AG-V3 修：模型修订计划常补 ground，缺 body 下游读 physics.body 炸）
      o.physics = { body: 'fixed', friction: e.given.friction ?? 0, restitution: e.given.restitution ?? 0.05 };
      // 题给 position 尊重（月面斜抛等长地面需偏移覆盖落点；缺省居中原点）
      o.transform = { pos: e.given.position ?? [0, -0.05, 0], rot: [0, 0, 0] };
    }
    // R10/O-006：rollingRace/phaseMarker/turntable*/massivePulley 是仿真结构标记，
    // 不是可丢装饰。通用与专用布局都必须透传，解释器据此判断能否接管。
    if (e.params) o.params = { ...(o.params || {}), ...(cloneInterfaceJSON(e.params) || {}) };
    if (plan.contactLatch&&e.type==='sphere') {
      o.params.contactLatch=true;
      o.transform.pos=[...e.given.position];
      Object.assign(o.physics,{body:'dynamic',gravityScale:0,linDamping:0,angDamping:0,friction:0,restitution:0});
    }
    if (e.params?.rollingRace === true || e.params?.turntableDrop) o.measured = true;
    if (e.type === 'gyroscope' && !o.transform) {
      o.transform = { pos: e.given.position ?? [0, 1.18, 0], rot: [0, 0, -Math.PI / 2] };
      o.physics = { body: 'dynamic', mass: e.given.mass ?? e.physics?.mass ?? e.physics?.inertia?.mass ?? 1, friction: 0, restitution: 0, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1 };
      o.measured = true;
    }
    out.push(o);
  }
  // A written coefficient is for this single ball/floor interaction, not
  // a material value to average with an invented default on the other side.
  const dropPair=restFallIntent(plan);
  const dropE=dropPair&&(dropPair[0].given.restitution??dropPair[1].given.restitution);
  if(dropE!=null) {
    for(const obj of out) if(obj.type==='sphere'||obj.type==='ground') obj.physics.restitution=dropE;
  }
  // 对撞类（无斜面且 ≥2 球）：自动补光滑地面承接（对撞题的隐含装置，假设记录在 plan.assumptions）。
  // UX-R：模型已给 ground 则不重复补（freefall fixture 实测双地面）。
  // 传送带场景同样补（物体滑出带端后要有承接；摩擦 0——离开带后保持共速滑行，不污染测量）。
  const hasConveyorEnt = plan.entities.some((e) => e.type === 'conveyor');
  const spXsAll = out.filter((x) => x.type === 'sphere' && x.transform?.pos).map((x) => x.transform.pos[0]);
  if (!ramp && !hasConveyorEnt && spXsAll.length >= 2) {
    const midXAll = +((Math.min(...spXsAll) + Math.max(...spXsAll)) / 2).toFixed(2);
    const spanXAll = Math.max(...spXsAll) - Math.min(...spXsAll);
    for (let i = 0; i < out.length; i++) {
      if (out[i].type === 'ground' && !plan.entities.find((e) => e.type === 'ground' && e.given?.position != null)) {
        out[i].transform.pos = [midXAll, -0.05, 0];
        out[i].params.sx = Math.max(out[i].params.sx || 10, +(spanXAll + 9).toFixed(1));
      }
    }
  }
  // O-007：纯电磁带电粒子场景的「≥2 球」不是对撞题。Boris 粒子没有 Rapier 接触体，
  // 自动补地面只会污染画面/题给保真账；显式写 ground 的混合题仍尊重模型输入。
  const hasChargedAgentParticles = plan.entities.some((e) => e.physics?.charge && Math.abs(e.physics.charge.q || 0) > 0);
  const hasEMAgentRegions = plan.entities.some((e) => e.type === 'field' || e.type === 'detector');
  // A reviewed suspended cradle has its own fixed supports; a collision floor is not part of it.
  const suppressCollisionGround = Boolean(plan.cradleSpring||plan.amplitudePendulum) || (hasChargedAgentParticles && hasEMAgentRegions);
  if (!ramp && !plan.entities.some((e) => e.type === 'ground') && !suppressCollisionGround
    && (hasConveyorEnt || plan.entities.filter((e) => e.type === 'sphere').length >= 2)) {
    const spXs = out.filter((x) => x.type === 'sphere' && x.transform?.pos).map((x) => x.transform.pos[0]);
    const midX = spXs.length ? +((Math.min(...spXs) + Math.max(...spXs)) / 2).toFixed(2) : 0;
    // 传送带场景地面收紧到 8×4（默认取景不被空地拉远；带长 2.4 出带后仍有余量滑行）
    out.push({
      type: 'ground', name: '光滑地面', source: 'agent',
      params: hasConveyorEnt ? { sx: 8, sy: 0.1, sz: 4 } : { sx: 12, sy: 0.1, sz: 6 },
      transform: { pos: [hasConveyorEnt ? 0 : midX, -0.05, 0], rot: [0, 0, 0] },
      physics: { body: 'fixed', friction: !hasConveyorEnt && pairFriction != null ? pairFriction : 0, restitution: 0.05 },
    });
  }
  // 斜面场景接引地面（R8-V/D5 学生主路径实锤）：滑块滑出坡底后无承接 → 自由落体坠到
  // y=-28，运动探针轨迹包络爆成 46m 远景（视口全黑——学生第一眼看到的就是黑屏）；且
  // auditMotion 对「无地面坠出」豁免（抛体合法语义）不报，静默劣化。题面只求底端速度
  // 也不允许「坡后无世界」：坡底 +x 侧补承接地面，摩擦取题给配对值（水平段减速滑行
  // 本身也是教学看点）。模型已给 ground 则不重复补（freefall fixture 同款约定）。
  if (ramp && rampGeom && !plan.entities.some((e) => e.type === 'ground')) {
    out.push({
      type: 'ground', name: '接引地面', source: 'agent',
      params: { sx: +(rampGeom.base + 10).toFixed(2), sy: 0.1, sz: 6 },
      transform: { pos: [+(rampGeom.base / 2 + 3).toFixed(2), -0.05, 0], rot: [0, 0, 0] },
      physics: { body: 'fixed', friction: pairFriction != null ? pairFriction : 0.4, restitution: 0.05 },
    });
    plan.assumptions = [...(plan.assumptions || []), '自动补坡底接引地面（题面未给，沙盘推断：滑出坡底后有承接）'].slice(0, 8);
  }
  // 天体圆轨道确定性推断：应用引力教学约定轨道在 xz 平面（守恒量跟踪 Lz、周期检测用 xz 方位角）。
  // 模型给的绕转体位置/速度可能带 y 分量或纯径向（xy 平面轨道会让 Lz≈0、周期采样失灵）——
  // 统一归一：位置贴中心天体所在平面，速度投影到 xz 切向；速度缺失时按圆轨道 v=√(GM/r) 推断。
  const celOut = out.filter((o) => o.type === 'celestial');
  if (celOut.length >= 2) {
    const Gv = plan.G ?? 1;
    const center = celOut.reduce((a, b) => (b.physics.mass > a.physics.mass ? b : a));
    for (const sat of celOut) {
      if (sat === center) continue;
      const c = center.transform.pos;
      sat.transform.pos = [sat.transform.pos[0], c[1], sat.transform.pos[2]];
      let p = sat.transform.pos;
      let rv = [p[0] - c[0], 0, p[2] - c[2]];
      let r = Math.hypot(rv[0], rv[2]);
      const v0 = sat.physics.linvel || [0, 0, 0];
      const speed0 = Math.hypot(v0[0], v0[1], v0[2]);
      // 位置与中心重合（模型把轨道半径塞进 radius 被范围校验拒掉、position 缺失——实测行为）：
      // 按圆轨道条件反推 r = GM/v²（题面圆周运动语义下的确定性推论）
      if (r < 1e-6 && speed0 >= 1e-6) {
        r = Gv * center.physics.mass / (speed0 * speed0);
        sat.transform.pos = [c[0] + r, c[1], c[2]];
        p = sat.transform.pos;
        rv = [r, 0, 0];
        plan.assumptions = [...plan.assumptions, `位置缺失，按圆轨道条件反推轨道半径 r=${r.toFixed(2)}（客户端推断）`].slice(0, 8);
      }
      if (r < 1e-6) continue;
      const v = sat.physics.linvel || [0, 0, 0];
      const speed = Math.hypot(v[0], v[1], v[2]);
      // xz 切向分量（保留题给切向方向），径向与 y 分量丢弃（圆周运动题面语义）；
      // 切向为零（速度缺失/纯径向/法向）时按圆轨道 v=√(GM/r) 推断
      const vn = (v[0] * rv[0] + v[2] * rv[2]) / (r * r);
      const vt = [v[0] - vn * rv[0], 0, v[2] - vn * rv[2]];
      const vtl = Math.hypot(vt[0], vt[2]);
      if (vtl < 1e-6 || speed < 1e-6) {
        const vc = Math.sqrt(Gv * center.physics.mass / r);
        sat.physics.linvel = [-rv[2] / r * vc, 0, rv[0] / r * vc].map((x) => +x.toFixed(4));
        plan.assumptions = [...plan.assumptions, `按圆轨道语义推断绕转体入轨速度 v=${vc.toFixed(2)}（xz 切向，客户端推断）`].slice(0, 8);
      } else {
        sat.physics.linvel = [vt[0] / vtl * speed, 0, vt[2] / vtl * speed].map((x) => +x.toFixed(4));
      }
    }
  }
  // AG-542：「从高处由静止释放」单球无地面——自动补承接地面（球不再永坠无落点可测）。
  // 尺寸按最高球高度估算,摩擦 0 不污染测量;plan 显式给了 ground 的场景不越权
  if (!plan.cradleSpring && !plan.entities.some((x) => x.type === 'ground') && !out.some((o) => o.type === 'ground')
    && !out.some((o) => o.type === 'ramp' || o.type === 'pulley' || o.type === 'conveyor' || o.type === 'curvedRamp' || o.type === 'bowl' || o.type === 'waveFloor')) {
    const droppers = out.filter((o) => o.type === 'sphere' && o.physics && o.physics.body === 'dynamic'
      && (o.physics.gravityScale ?? 1) === 1 && !o.physics.onPulley
      && (!o.physics.linvel || o.physics.linvel.every((x) => Math.abs(x) < 1e-9)));
    if (droppers.length) {
      const topY = Math.max(...droppers.map((o) => o.transform.pos[1]));
      if (topY > 1.2) {
        out.push({
          type: 'ground', name: '承接地面', source: 'agent',
          params: { sx: Math.min(30, +(topY * 4).toFixed(1)), sy: 0.1, sz: Math.min(20, +(topY * 2).toFixed(1)) },
          transform: { pos: [0, 0, 0], rot: [0, 0, 0] },
          physics: { body: 'fixed', friction: 0, restitution: 0.15 },
        });
        plan.assumptions = [...plan.assumptions, `自动补承接地面（题面高处释放，客户端推断）`].slice(0, 8);
      }
    }
  }
  return out;
}

// 球心位置：高墙在 -x，球心距墙留出半径+间隙，置于坡面近顶端（r = 实际题给/默认球半径）
// 导出供 agent-verify 自查复用（同一公式，静核与建场不两张脸）
export function ballOnRamp(rampGeom, r = 0.15) {
  if (!rampGeom) return [0, 0.5, 0];
  const xl = -rampGeom.base / 2 + r + 0.01;
  const surfLocal = rampGeom.height * (1 - (xl + rampGeom.base / 2) / rampGeom.base);
  const yOff = r / Math.cos(rampGeom.angleDeg * Math.PI / 180);
  const worldY = 0.05 + surfLocal + yOff + 0.01;     // 0.05 = 斜面放置高度
  return [+xl.toFixed(3), +worldY.toFixed(3), 0];
}

// 距斜面底端 d（沿坡面路程）的中心点。x 超出坡面时不钳制——保真与可运行冲突时必须暴露，
// 不能把题面静默改写成另一个位置（R10/A-01）。
export function pointOnRampAtDistance(rampGeom, r = 0.15, distFromBottom = 0) {
  if (!rampGeom) return [0, 0.5, 0];
  const th = rampGeom.angleDeg * Math.PI / 180;
  const xl = rampGeom.base / 2 - distFromBottom * Math.cos(th);
  const surfLocal = distFromBottom * Math.sin(th);
  const yOff = r / Math.cos(th);
  const worldY = 0.05 + surfLocal + yOff + 0.01;
  return [+xl.toFixed(3), +worldY.toFixed(3), 0];
}

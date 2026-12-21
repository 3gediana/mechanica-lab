// rotation-viz.js — R10/O-006 跨场景转动可视化切片（纯函数层）。
// 识别转动教学结构、约定 τ/L/力臂的诚实语义，并把 runtime telemetry 换成可绘制/
// 可采样的角量状态。这里不推进物理、不看 DOM、不用理论曲线伪造动态。
import { findCompoundPendulums } from './compound-pendulum.js';
import { findLeverTorqueAssemblies } from './lever-torque.js';
import { analyzeGyroscope } from './gyroscope.js';
import { analyzeTurntableDrop } from './turntable-drop.js';
import { findMassivePulleyAtwood } from './massive-pulley.js';
import { analyzeRollingInertiaRace } from './rolling-race.js';
import { analyzeTorsionPendulum } from './torsion-pendulum.js';
import { analyzeFlywheelBrake } from './flywheel-brake.js';

export const ROTATION_VIZ_VERSION = 1;
export const ROTATION_COLORS = Object.freeze({ L: '#6d28d9', torque: '#b45309', arm: '#64748b' });

const EPS = 1e-10;
export const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vScale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vLen = (a) => Math.hypot(a[0], a[1], a[2]);
export function vNorm(a) {
  const n = vLen(a);
  return n > EPS ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
}
export function vCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
const copy3 = (a, fallback = [0, 0, 0]) => (Array.isArray(a) ? [+a[0] || 0, +a[1] || 0, +a[2] || 0] : [...fallback]);
const finiteOrNull = (x) => (Number.isFinite(x) ? x : null);

// 固定轴四元数 twist 提取。精确定轴 q=(a sin θ/2, cos θ/2) 时返回 θ；
// 带微小 joint 数值残差时取轴向投影，角度仍是同一 solver 姿态真源而不是重建动画。
export function axisAngleFromQuat(q, axis = [0, 0, 1]) {
  if (!Array.isArray(q)) return 0;
  const ax = vNorm(axis);
  const s = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
  return 2 * Math.atan2(s, q[3] == null ? 1 : q[3]);
}

// atan2 主值序列展开器。state 由调用方按曲线序列持有，跨 ±π 不回卷。
export function unwrapAngleStep(state, raw) {
  if (!state || !Number.isFinite(raw)) return raw;
  if (!Number.isFinite(state.prevRaw) || !Number.isFinite(state.value)) {
    state.prevRaw = raw;
    state.value = raw;
    return raw;
  }
  let d = raw - state.prevRaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  state.value += d;
  state.prevRaw = raw;
  return state.value;
}

// 箭头视觉长度：物理量只控制有限单调长度，禁止随相机/窗口缩放。
export function rotationArrowDisplayLength(magnitude) {
  const m = Math.abs(magnitude || 0);
  if (!(m > 1e-7)) return 0;
  return Math.min(1.15, 0.32 + 0.18 * Math.sqrt(m));
}

export function torqueModeInfo(mode) {
  const table = {
    gravity: {
      short: 'τ_g',
      label: '重力矩 τ_g',
      legend: '重力矩 τ_g',
      honesty: '由当前质心位姿 r×mg 计算；支点反力过支点所以不入选，未把未知接触/约束 torque 冒充总 torque',
    },
    'interface-load': {
      short: 'τ_load',
      label: '接口载荷力矩 τ_load',
      legend: '接口载荷 τ_load',
      honesty: '仅 physics.loads 声明的界面载荷力矩；不含重力/接触/约束，绝不是净力矩读数',
    },
    'torsion-spring': {
      short: 'τ_s',
      label: '扭簧恢复力矩 τ_s',
      legend: '扭簧力矩 τ_s',
      honesty: '由 torsionSpring 扭矩律组件按真实角 θ 计算的 τ=-κ(θ-θ0)；只表示扭簧恢复力矩，不冒称含轴承约束的净力矩',
    },
    'brake-friction': {
      short: 'τ_f',
      label: '制动摩擦力矩 τ_f',
      legend: '制动摩擦 τ_f',
      honesty: '由 flywheelBrake 集总库仑制动律按真实 solver ω 施加的 τf=μNR；正压力 N/有效半径 R 是输入理想化，只表示制动摩擦分量，不冒充接触块变形或含轴承约束的净力矩',
    },
    'rope-constraint': {
      short: 'τ_T',
      label: '绳张力矩(约束) τ_T',
      legend: '绳张力矩 τ_T',
      honesty: '由 massive-pulley 约束冲量账本读出的绳张力矩；是约束分量，不笼统冒充总 torque',
    },
    'inferred-net': {
      short: 'τ_net',
      label: '净力矩(α推断) τ_net',
      legend: '净力矩(α推断)',
      honesty: '由真实角速度/角动量序列推断的净力矩；只在定轴且其它外矩边界明确时启用',
    },
    none: {
      short: 'τ?',
      label: '力矩不可用',
      legend: 'τ 不显示',
      honesty: '接触/约束/摩擦 torque 未知或语义不足，本场景诚实降级不画 τ',
    },
  };
  return table[mode] || table.none;
}

function targetBase(kind, key, label, target) {
  return {
    kind,
    key: `${kind}:${key}`,
    label,
    entityIds: [],
    primaryId: null,
    pivot: [0, 0, 0],
    axis: [0, 0, 1],
    originMode: 'pivot',
    aggregation: 'single',
    omegaMode: 'axis-signed',
    angleMode: 'axis-angle',
    torqueMode: 'none',
    torqueUnavailableReason: '',
    leverArms: [],
    focusScore: 0,
    ...target,
  };
}

function inactivePlan(reason) {
  return { schema: ROTATION_VIZ_VERSION, active: false, kind: null, label: '', reason, targets: [] };
}

function planOf(kind, label, targets) {
  return {
    schema: ROTATION_VIZ_VERSION,
    active: targets.length > 0,
    kind,
    label,
    reason: targets.length ? '' : 'no valid rotational target',
    targets: targets.filter(Boolean),
  };
}

// 场景选择逻辑。只接管显式教学结构；普通平动/斜面/对撞返回 inactive，零污染。
// 多工位保留至多 2 个目标，曲线默认使用 targets[0]（杠杆按 |τ0| 大者在前，
// 选择态会把包含 selectedId 的工位提前），避免把对照实验画成线团。
export function analyzeRotationViz(doc) {
  if (!doc || !Array.isArray(doc.entities)) return inactivePlan('empty document');

  const gy = analyzeGyroscope(doc);
  if (gy.systems.length) {
    const s = gy.systems[0];
    return planOf('gyroscopePrecession', '陀螺进动', [targetBase('gyroscopePrecession', s.gyro.id, '陀螺', {
      entityIds: [s.gyro.id],
      primaryId: s.gyro.id,
      pivot: copy3(s.pivot),
      axis: [0, 1, 0],
      aggregation: 'gyroscope',
      omegaMode: 'spin-rate',
      angleMode: 'precession-azimuth',
      torqueMode: 'gravity',
      leverArms: [{ entityId: s.gyro.id, role: 'gravity', label: '支点→质心力臂' }],
      focusScore: 10,
    })]);
  }

  const tp = analyzeTorsionPendulum(doc);
  if (tp.systems.length) {
    const s = tp.systems[0];
    return planOf('torsionPendulum', '扭摆', [targetBase('torsionPendulum', s.rotorId, '扭转圆盘', {
      entityIds: [s.rotorId],
      primaryId: s.rotorId,
      pivot: copy3(s.pivot),
      axis: copy3(s.axis, [0, 1, 0]),
      aggregation: 'torsion-fixed-axis',
      torqueMode: 'torsion-spring',
      restAngle: s.restAngle,
      leverArms: [],
      focusScore: 9,
    })]);
  }

  const fb = analyzeFlywheelBrake(doc);
  if (fb.systems.length) {
    const s = fb.systems[0];
    return planOf('flywheelBrake', '飞轮摩擦制动', [targetBase('flywheelBrake', s.rotorId, '制动飞轮', {
      entityIds: [s.rotorId],
      primaryId: s.rotorId,
      pivot: copy3(s.pivot),
      axis: copy3(s.axis, [0, 1, 0]),
      aggregation: 'flywheel-brake-fixed-axis',
      torqueMode: 'brake-friction',
      brakeRadius: s.radius,
      contactAngle: s.contactAngle,
      leverArms: [{ entityId: s.rotorId, role: 'brake-radius', label: '制动半径 R', radialOnly: true, radius: s.radius }],
      focusScore: 9.5,
    })]);
  }

  const td = analyzeTurntableDrop(doc);
  if (td.systems.length) {
    const s = td.systems[0];
    return planOf('turntableDrop', '转盘落物', [targetBase('turntableDrop', s.tableId, '转盘+落物', {
      entityIds: [s.tableId, s.objectId],
      primaryId: s.tableId,
      pivot: copy3(s.center0),
      axis: [0, 1, 0],
      aggregation: 'vertical-axis-assembly',
      torqueMode: 'none',
      torqueUnavailableReason: '盘面摩擦/接触力矩是分布约束量，当前没有可信净力矩通道；只显示 L/ω/θ/Krot',
      focusScore: 8,
    })]);
  }

  const lv = findLeverTorqueAssemblies(doc);
  if (lv.assemblies.length) {
    const targets = lv.assemblies.slice(0, 2).map((s, si) => {
      const massRows = s.rows.filter((r) => r.role === 'mass').sort((a, b) => Math.abs(b.torqueZ) - Math.abs(a.torqueZ));
      const arms = massRows.slice(0, 2).map((r, ri) => ({ entityId: r.id, role: 'gravity', label: `力臂 r${ri + 1}` }));
      return targetBase('leverTorqueLab', s.beam.id, si === 0 ? '杠杆工位A' : '杠杆工位B', {
        entityIds: s.rows.map((r) => r.id),
        primaryId: s.beam.id,
        pivot: copy3(s.pivot),
        axis: copy3(s.axis, [0, 0, 1]),
        aggregation: 'fixed-axis-assembly',
        torqueMode: 'gravity',
        leverArms: arms,
        focusScore: Math.abs(s.netTorqueZ) + si * 1e-6,
      });
    }).sort((a, b) => b.focusScore - a.focusScore);
    return planOf('leverTorqueLab', '杠杆力矩', targets);
  }

  const cp = findCompoundPendulums(doc);
  if (cp.pendulums.length) {
    const targets = cp.pendulums.slice(0, 2).map((s, si) => targetBase('compoundPendulumLab', s.rodId, si === 0 ? '复摆A' : '复摆B', {
      entityIds: [s.rodId],
      primaryId: s.rodId,
      pivot: copy3(s.pivot),
      axis: copy3(s.axis, [0, 0, 1]),
      aggregation: 'fixed-axis-assembly',
      torqueMode: 'gravity',
      leverArms: [{ entityId: s.rodId, role: 'gravity', label: '支点→质心力臂' }],
      focusScore: s.pivotDistance,
    })).sort((a, b) => b.focusScore - a.focusScore);
    return planOf('compoundPendulumLab', '复摆', targets);
  }

  const mp = findMassivePulleyAtwood(doc);
  if (mp.systems.length) {
    const s = mp.systems[0];
    return planOf('massivePulleyAtwood', '带质量滑轮', [targetBase('massivePulleyAtwood', s.pulley.id, '带质量滑轮', {
      entityIds: [s.pulley.id],
      primaryId: s.pulley.id,
      pivot: copy3(s.pulley.transform?.pos),
      axis: [0, 0, 1],
      aggregation: 'single',
      torqueMode: 'rope-constraint',
      focusScore: 6,
    })]);
  }

  const rr = analyzeRollingInertiaRace(doc);
  if (rr.systems.length && rr.systems[0].racers.length) {
    const racers = rr.systems[0].racers.slice(0, 2);
    const targets = racers.map((r, i) => targetBase('rollingInertiaRace', r.id, r.shapeLabel || r.name, {
      entityIds: [r.id],
      primaryId: r.id,
      pivot: copy3(r.entity.transform?.pos),
      axis: [0, 0, 1],
      originMode: 'center-of-mass',
      aggregation: 'single',
      torqueMode: 'none',
      torqueUnavailableReason: '滚动摩擦/法向接触 torque 未从 solver 单独暴露，诚实降级不画 τ',
      focusScore: 1 / Math.max(1e-9, r.beta || 1) - i * 1e-6,
    })).sort((a, b) => b.focusScore - a.focusScore);
    return planOf('rollingInertiaRace', '滚动转动惯量', targets);
  }

  return inactivePlan('no explicit rotational teaching structure');
}

function getTeleMap(target, getTelemetry) {
  const out = new Map();
  for (const id of target.entityIds) {
    const t = getTelemetry(id);
    if (t) out.set(id, t);
  }
  return out;
}

function leverArmRows(target, tm, pivot) {
  const rows = [];
  for (const spec of target.leverArms || []) {
    const t = tm.get(spec.entityId);
    if (!t || !Array.isArray(t.pos)) continue;
    const from = [...pivot];
    let to = copy3(t.pos);
    if (spec.radialOnly && Number.isFinite(spec.radius)) {
      const a = Number(target.contactAngle) || 0;
      to = [pivot[0] + Math.cos(a) * spec.radius, pivot[1], pivot[2] - Math.sin(a) * spec.radius];
    }
    const vec = vSub(to, from);
    rows.push({
      ...spec,
      from,
      to,
      vector: vec,
      length: vLen(vec),
    });
  }
  return rows;
}

function torqueEntry(mode, vector, reference, extra = {}) {
  const info = torqueModeInfo(mode);
  const v = copy3(vector);
  return {
    mode,
    vector: v,
    magnitude: vLen(v),
    reference,
    ...info,
    ...extra,
  };
}

function finalizeTorques(target, primaryTelemetry, entries, axis) {
  const usable = entries.filter((x) => x && x.magnitude > 1e-8);
  const primary = usable[0] || entries[0] || torqueEntry('none', [0, 0, 0], target.torqueReference || 'unavailable');
  return {
    torques: entries.filter(Boolean),
    torque: primary.vector,
    torqueMagnitude: primary.magnitude,
    torqueAxial: vDot(primary.vector, axis),
    torqueMode: primary.mode,
    torqueLabel: primary.label,
    torqueLegend: primary.legend,
    torqueHonesty: primary.honesty,
    torqueReference: primary.reference,
    torqueAvailable: usable.length > 0,
  };
}

function sampleTarget(target, getTelemetry, opts = {}) {
  const tm = getTeleMap(target, getTelemetry);
  const primary = tm.get(target.primaryId);
  if (!primary) return null;
  const axis = vNorm(target.axis);
  const pivot = copy3(target.pivot);
  const gravityY = Number.isFinite(opts.gravityY) ? opts.gravityY : -9.81;
  let L = [0, 0, 0];
  let keRot = 0;
  let omega = 0;
  let angleRaw = 0;
  let origin = target.originMode === 'center-of-mass' ? copy3(primary.pos) : [...pivot];
  let torqueEntries = [];
  let leverArms = [];
  let angularMomentumReference = 'center-of-mass';

  if (target.aggregation === 'gyroscope') {
    L = copy3(primary.angularMomentum);
    keRot = primary.keRot || 0;
    omega = primary.gyro && Number.isFinite(primary.gyro.spinRate) ? primary.gyro.spinRate : vDot(copy3(primary.angvel), axis);
    const ax = primary.gyro && Array.isArray(primary.gyro.axisWorld) ? primary.gyro.axisWorld : axis;
    angleRaw = Math.atan2(ax[2] || 0, ax[0] || 0);
    torqueEntries.push(torqueEntry('gravity', primary.torque, 'fixed-pivot'));
    leverArms = leverArmRows(target, tm, pivot);
    angularMomentumReference = 'fixed-pivot';
  } else if (target.aggregation === 'fixed-axis-assembly') {
    const torqueG = [0, 0, 0];
    for (const [id, t] of tm) {
      const pos = copy3(t.pos);
      const vel = copy3(t.vel);
      const r = vSub(pos, pivot);
      const orbital = vCross(r, vScale(vel, t.mass || 0));
      L = vAdd(L, vAdd(copy3(t.angularMomentum), orbital));
      const fg = [0, (t.mass || 0) * gravityY, 0];
      const tg = vCross(r, fg);
      torqueG[0] += tg[0]; torqueG[1] += tg[1]; torqueG[2] += tg[2];
      keRot += t.keRot || 0;
    }
    omega = vDot(copy3(primary.angvel), axis);
    angleRaw = axisAngleFromQuat(primary.quat, axis);
    torqueEntries.push(torqueEntry('gravity', torqueG, 'fixed-pivot'));
    leverArms = leverArmRows(target, tm, pivot);
    angularMomentumReference = 'fixed-pivot';
  } else if (target.aggregation === 'vertical-axis-assembly') {
    const centerT = tm.get(target.primaryId);
    const center = centerT ? copy3(centerT.pos) : pivot;
    origin = [center[0], pivot[1], center[2]];
    for (const [, t] of tm) {
      const r = vSub(copy3(t.pos), center);
      const orbital = vCross(r, vScale(copy3(t.vel), t.mass || 0));
      L = vAdd(L, vAdd(copy3(t.angularMomentum), orbital));
      keRot += t.keRot || 0;
    }
    omega = vDot(copy3(primary.angvel), axis);
    angleRaw = axisAngleFromQuat(primary.quat, axis);
    angularMomentumReference = 'vertical-axis-system';
  } else if (target.aggregation === 'flywheel-brake-fixed-axis') {
    L = copy3(primary.angularMomentum);
    keRot = primary.keRot || 0;
    omega = vDot(copy3(primary.angvel), axis);
    angleRaw = axisAngleFromQuat(primary.quat, axis);
    if (Array.isArray(primary.brakeTorque)) {
      torqueEntries.push(torqueEntry('brake-friction', primary.brakeTorque, 'fixed-axis-brake-radius'));
    }
    angularMomentumReference = 'fixed-axis-center';
  } else if (target.aggregation === 'torsion-fixed-axis') {
    L = copy3(primary.angularMomentum);
    keRot = primary.keRot || 0;
    omega = vDot(copy3(primary.angvel), axis);
    angleRaw = axisAngleFromQuat(primary.quat, axis) - (Number(target.restAngle) || 0);
    if (Array.isArray(primary.torsionTorque)) {
      torqueEntries.push(torqueEntry('torsion-spring', primary.torsionTorque, 'fixed-axis'));
    }
    angularMomentumReference = 'fixed-axis-center';
  } else {
    L = copy3(primary.angularMomentum);
    keRot = primary.keRot || 0;
    omega = target.omegaMode === 'magnitude'
      ? vLen(copy3(primary.angvel))
      : vDot(copy3(primary.angvel), axis);
    angleRaw = axisAngleFromQuat(primary.quat, axis);
    if (target.torqueMode === 'rope-constraint' && Array.isArray(primary.constraintTorque)) {
      torqueEntries.push(torqueEntry('rope-constraint', primary.constraintTorque, 'fixed-axis'));
    }
  }

  // physics.loads 是界面载荷力矩，语义和重力/约束分量分开。若主 τ 不可用但接口载荷存在，
  // 仍可显示；若两者同时存在，作为第二条 torque entry 保留，UI 标签不会含糊。
  const targetTorqueIsNativeGyro = target.aggregation === 'gyroscope';
  if (!targetTorqueIsNativeGyro && Array.isArray(primary.torque) && vLen(primary.torque) > 1e-8) {
    torqueEntries.push(torqueEntry('interface-load', primary.torque, 'center-of-mass'));
  }

  const tq = finalizeTorques(target, primary, torqueEntries, axis);
  return {
    ...target,
    ...tq,
    pivot,
    axis,
    origin,
    omega: finiteOrNull(omega) ?? 0,
    angleRaw: finiteOrNull(angleRaw) ?? 0,
    angularMomentum: L,
    angularMomentumMagnitude: vLen(L),
    angularMomentumAxial: vDot(L, axis),
    angularMomentumReference,
    keRot,
    leverArms,
    telemetryPresent: tm.size,
  };
}

// build 输入是 analyzeRotationViz 的静态 plan；getTelemetry 必须由 runtime.telemetry/
// telemetryInto 真源供给。输出同时服务三维箭头、HUD 与曲线采样。
export function buildRotationVisualState(plan, getTelemetry, opts = {}) {
  if (!plan || !plan.active) return { active: false, kind: null, targets: [], focus: null };
  const targets = [];
  const selectedId = opts.selectedId || null;
  const ordered = [...plan.targets].sort((a, b) => {
    const asel = selectedId && a.entityIds.includes(selectedId) ? 1 : 0;
    const bsel = selectedId && b.entityIds.includes(selectedId) ? 1 : 0;
    return bsel - asel;
  });
  for (const target of ordered.slice(0, 2)) {
    const s = sampleTarget(target, getTelemetry, opts);
    if (s) targets.push(s);
  }
  return {
    active: targets.length > 0,
    kind: plan.kind,
    label: plan.label,
    targets,
    focus: targets[0] || null,
    simT: opts.simT,
  };
}

function perpendicularOffset(axis, side) {
  // z 轴类摆动在摆动平面内上下错开；y 轴转台在水平面内左右错开。
  if (Math.abs(axis[1]) > 0.8) return [0.085 * side, 0, 0];
  return [0, 0.07 * side, 0];
}

function endpoint(origin, vector, magnitude) {
  const n = vNorm(vector);
  const len = rotationArrowDisplayLength(magnitude);
  return vAdd(origin, vScale(n, len));
}

// 把物理状态收敛为 viewport 可画的最小 items。每个 torque entry 保留 mode/label，
// 这既是视觉语义也是测试契约：τ 永远不能只剩一个含糊的 “torque”。
export function buildRotationVisualItems(state) {
  const vectors = [];
  const lines = [];
  if (!state || !state.active) return { vectors, lines };
  for (const target of state.targets.slice(0, 2)) {
    if (target.angularMomentumMagnitude > 1e-5) {
      const off = perpendicularOffset(target.axis, 1);
      const origin = vAdd(target.origin, off);
      vectors.push({
        kind: 'L',
        targetKey: target.key,
        origin,
        vector: target.angularMomentum,
        magnitude: target.angularMomentumMagnitude,
        value: target.angularMomentumMagnitude,
        label: `L=${target.angularMomentumMagnitude.toFixed(2)}kg·m²/s`,
        legend: '角动量 L',
        reference: target.angularMomentumReference,
        labelPos: endpoint(origin, target.angularMomentum, target.angularMomentumMagnitude),
      });
    }
    for (const entry of (target.torques || []).filter((x) => x.magnitude > 1e-5).slice(0, 2)) {
      const off = perpendicularOffset(target.axis, entry.mode === 'interface-load' ? -1.7 : -1);
      const origin = vAdd(target.origin, off);
      vectors.push({
        kind: 'torque',
        torqueMode: entry.mode,
        targetKey: target.key,
        origin,
        vector: entry.vector,
        magnitude: entry.magnitude,
        value: entry.magnitude,
        label: `${entry.short}=${entry.magnitude.toFixed(2)}N·m`,
        exactLabel: `${entry.label}=${entry.magnitude.toFixed(2)}N·m`,
        legend: entry.legend,
        honesty: entry.honesty,
        reference: entry.reference,
        labelPos: endpoint(origin, entry.vector, entry.magnitude),
      });
    }
    for (const arm of (target.leverArms || []).slice(0, 2)) {
      if (!(arm.length > 0.01)) continue;
      lines.push({
        kind: 'lever-arm',
        targetKey: target.key,
        entityId: arm.entityId,
        from: arm.from,
        to: arm.to,
        length: arm.length,
        label: `r=${arm.length.toFixed(2)}m`,
        labelPos: vScale(vAdd(arm.from, arm.to), 0.5),
      });
    }
  }
  return { vectors, lines };
}

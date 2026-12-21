// torsion-pendulum.js — R10/O-006 扭摆/扭簧振荡实验的纯物理分析/测量层。
// 动力学权威仍是 Rapier revolute joint + runtime 每固定步按真实角状态施加的
// torsionSpring 力矩；这里只读 scene-doc 与 rotTrails，不写角度、不写角速度、不播放理论曲线。
// 理论：τ=-κ(θ-θ0)，小角扭转简谐振动 T=2π√(I/κ)。
import { computeInertia } from './rigid-dynamics.js';

export const TORSION_SMALL_ANGLE_MAX = 0.5;   // rad（≈28.6°；超出不得把小角公式判 pass）
const EPS = 1e-12;

export function norm3(v) { return Math.hypot(v[0] || 0, v[1] || 0, v[2] || 0); }
export function normalize3(v) {
  const n = norm3(v);
  return n > EPS ? [v[0] / n, v[1] / n, v[2] / n] : null;
}
export function axisAngleFromQuat(q, axis = [0, 1, 0]) {
  const ax = normalize3(axis) || [0, 1, 0];
  const s = (q[0] || 0) * ax[0] + (q[1] || 0) * ax[1] + (q[2] || 0) * ax[2];
  return 2 * Math.atan2(s, q[3] == null ? 1 : q[3]);
}
export function unwrapAngles(xs) {
  if (!Array.isArray(xs) || !xs.length) return [];
  const out = [xs[0]];
  let acc = xs[0], prev = xs[0];
  for (let i = 1; i < xs.length; i++) {
    let d = xs[i] - prev;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    acc += d;
    prev = xs[i];
    out.push(acc);
  }
  return out;
}
export function torsionTheory({ stiffness, inertia, restAngle = 0 }) {
  const kappa = Number(stiffness), I = Number(inertia), th0 = Number(restAngle) || 0;
  if (!(kappa > 0) || !(I > 0)) return null;
  const omega0 = Math.sqrt(kappa / I);
  return {
    stiffness: kappa,
    inertia: I,
    restAngle: th0,
    omega0,
    period: 2 * Math.PI / omega0,
    formula: 'T=2π√(I/κ)',
  };
}

function inertiaAboutAxis(entity, axis) {
  const spec = entity?.physics?.inertia;
  if (!spec || typeof spec !== 'object') return { inertia: null, error: '缺少 physics.inertia（转动惯量没有权威输入）' };
  try {
    const calc = computeInertia(spec);
    const ax = normalize3(axis) || normalize3(calc.axis) || [0, 1, 0];
    // revolute 定轴实验的周期分母必须是对同一转轴的 COM 标量惯量。
    // canonical disk/solidCylinder 的 symmetry axis 就是该轴；tensor/custom 也按轴投影读取。
    const tensor = calc.tensorCom;
    let I = null;
    if (tensor) {
      I = ax[0] * (tensor[0][0] * ax[0] + tensor[0][1] * ax[1] + tensor[0][2] * ax[2])
        + ax[1] * (tensor[1][0] * ax[0] + tensor[1][1] * ax[1] + tensor[1][2] * ax[2])
        + ax[2] * (tensor[2][0] * ax[0] + tensor[2][1] * ax[1] + tensor[2][2] * ax[2]);
    } else if (Number.isFinite(calc.axisInertiaCom)) {
      I = calc.axisInertiaCom;
    }
    if (!(I > 0)) return { inertia: null, error: '惯量张量沿转轴投影非正，无法形成扭摆' };
    return { inertia: I, calc, error: null };
  } catch (err) {
    return { inertia: null, error: `physics.inertia 非法：${String(err && err.message ? err.message : err)}` };
  }
}

function findRevoluteTo(entities, targetId) {
  for (const owner of entities) {
    for (const joint of (owner.joints || [])) {
      if (joint && joint.type === 'revolute' && joint.target === targetId) return { owner, joint };
    }
  }
  return null;
}

// 合法结构：fixed 中心轴承/支撑 --revolute--> dynamic 转子；torsionSpring 组件
// attach=[support,rotor] 且 κ>0。axis 必须竖直（世界 ±Y），joint.axis 与 spring axis 同轴。
export function analyzeTorsionPendulum(doc) {
  const systems = [];
  const invalid = [];
  const ents = (doc && doc.entities) || [];
  const byId = new Map(ents.map((e) => [e.id, e]));
  const springs = ents.filter((e) => e.type === 'torsionSpring');
  for (const spring of springs) {
    const bad = (reason) => { invalid.push({ reason, spring }); return null; };
    const p = spring.params || {};
    if (!Array.isArray(spring.attach) || spring.attach.length !== 2) { bad('torsionSpring 必须 attach 固定轴承座与 dynamic 转子两个实体'); continue; }
    const support = byId.get(spring.attach[0]);
    const rotor = byId.get(spring.attach[1]);
    if (!support || !rotor) { bad('torsionSpring attach 端点实体缺失'); continue; }
    if (support === rotor) { bad('torsionSpring 不能自连接'); continue; }
    if (support.physics?.body !== 'fixed') { bad('扭摆中心轴承/支撑必须是 fixed 刚体'); continue; }
    if (rotor.physics?.body !== 'dynamic') { bad('扭摆转子必须是 dynamic 刚体'); continue; }
    const kappa = Number(p.stiffness);
    if (!(kappa > 0)) { bad(`扭弹簧刚度 κ 必须为正，实际 ${p.stiffness}`); continue; }
    const axis = normalize3(Array.isArray(p.axis) ? p.axis : [0, 1, 0]);
    if (!axis) { bad('扭弹簧转轴缺失或为零向量'); continue; }
    if (Math.abs(axis[1]) < 0.995) { bad('扭摆转轴必须是竖直轴（±Y）；当前模型不支持斜轴/水平轴扭摆'); continue; }
    const jr = findRevoluteTo(ents, rotor.id);
    if (!jr) { bad('缺失 fixed 轴承座到转子的 Rapier revolute joint'); continue; }
    if (jr.owner.id !== support.id) { bad('revolute joint 的固定端必须与 torsionSpring attach[0] 是同一轴承座'); continue; }
    const jAxis = normalize3(Array.isArray(jr.joint.axis) ? jr.joint.axis : [0, 1, 0]);
    if (!jAxis) { bad('revolute joint axis 缺失或为零向量'); continue; }
    const sameAxis = Math.abs(jAxis[0] * axis[0] + jAxis[1] * axis[1] + jAxis[2] * axis[2]) > 0.995;
    if (!sameAxis) { bad('revolute joint axis 与 torsionSpring axis 不同轴'); continue; }
    if (Math.abs(jAxis[1]) < 0.995) { bad('revolute joint axis 不是竖直轴'); continue; }
    const a2 = Array.isArray(jr.joint.anchor2) ? jr.joint.anchor2 : [0, 0, 0];
    if (norm3(a2) > 0.025) { bad('扭摆支点必须通过转子质心/中心轴（anchor2≈0），偏心摆不是单自由度扭摆'); continue; }
    const ia = inertiaAboutAxis(rotor, axis);
    if (!(ia.inertia > 0)) { bad(ia.error || '转子惯量不可用'); continue; }
    const restAngle = Number.isFinite(Number(p.restAngle)) ? Number(p.restAngle) : 0;
    const theory = torsionTheory({ stiffness: kappa, inertia: ia.inertia, restAngle });
    systems.push({
      spring,
      support,
      rotor,
      joint: jr.joint,
      springId: spring.id,
      supportId: support.id,
      rotorId: rotor.id,
      rotorName: rotor.name || rotor.id,
      stiffness: kappa,
      restAngle,
      axis,
      inertia: ia.inertia,
      inertiaCalc: ia.calc,
      pivot: [...(support.transform?.pos || [0, 0, 0])],
      theory,
    });
  }
  return { systems, invalid };
}

// rotSamples 是 runtime.rotTrails 的同一刚体姿态/角速度采样。返回相对 θ0 的
// 展开角位移序列；角度由四元数轴向 twist 提取，不由理论曲线生成。
export function torsionAnglesFromRotTrail(rotSamples, axis, restAngle = 0) {
  const rows = (rotSamples || []).filter((x) => x && Array.isArray(x.quat) && Number.isFinite(x.t));
  const raw = rows.map((x) => axisAngleFromQuat(x.quat, axis));
  const un = unwrapAngles(raw);
  return rows.map((x, i) => ({ t: x.t, theta: un[i] - restAngle, omega: Array.isArray(x.angvel) ? x.angvel[0] * axis[0] + x.angvel[1] * axis[1] + x.angvel[2] * axis[2] : null }));
}

// 小角周期测量：三点平滑后相对平衡角的负→正零穿越线性插值，取间隔中位数；
// 峰值间隔仅作短窗兜底。没有任何理论曲线输入。
export function measureTorsionPeriod(samples, options = {}) {
  const rows = (samples || []).filter((x) => x && Number.isFinite(x.t) && Number.isFinite(x.theta));
  const out = { period: null, crossings: 0, method: null, amplitude: null, angle0: rows.length ? rows[0].theta : null, enough: false };
  if (rows.length < 20) return out;
  const sm = rows.map((_, i) => {
    const a = rows[Math.max(0, i - 1)].theta, b = rows[i].theta, c = rows[Math.min(rows.length - 1, i + 1)].theta;
    return (a + b + c) / 3;
  });
  const cross = [];
  for (let i = 1; i < sm.length; i++) {
    const a = sm[i - 1], b = sm[i];
    if (a < 0 && b >= 0 && b - a > 1e-10) {
      const u = -a / (b - a);
      cross.push(rows[i - 1].t + u * (rows[i].t - rows[i - 1].t));
    }
  }
  out.crossings = cross.length;
  out.amplitude = Math.max(...sm.map((x) => Math.abs(x)));
  if (cross.length >= 2) {
    const gaps = cross.slice(1).map((t, i) => t - cross[i]).sort((a, b) => a - b);
    out.period = gaps[Math.floor(gaps.length / 2)];
    out.method = 'theta-upward-zero-crossing';
    out.enough = true;
    return out;
  }
  const peaks = [];
  for (let i = 1; i < sm.length - 1; i++) {
    if (sm[i] >= sm[i - 1] && sm[i] > sm[i + 1] && sm[i] > 0.01) peaks.push(rows[i].t);
  }
  if (peaks.length >= 2) {
    const gaps = peaks.slice(1).map((t, i) => t - peaks[i]).sort((a, b) => a - b);
    out.period = gaps[Math.floor(gaps.length / 2)];
    out.method = 'theta-peak-interval';
    out.crossings = peaks.length;
    out.enough = true;
  }
  return out;
}

export function measureTorsionPendulum(system, rotSamples, options = {}) {
  const angles = torsionAnglesFromRotTrail(rotSamples, system.axis, system.restAngle);
  const meas = measureTorsionPeriod(angles, options);
  const theoryT = system.theory.period;
  const errPct = meas.period != null ? Math.abs(meas.period - theoryT) / theoryT * 100 : null;
  const smallAngleOk = Math.abs(meas.angle0 ?? 0) <= TORSION_SMALL_ANGLE_MAX && (meas.amplitude ?? 0) <= TORSION_SMALL_ANGLE_MAX * 1.08;
  const pass = !!(meas.enough && errPct != null && errPct < 5 && smallAngleOk);
  return { ...meas, errPct, smallAngleOk, pass, samples: angles.length, methodDetail: 'rotTrails quaternion axis-twist unwrap; upward zero crossings of theta-theta0' };
}

// flywheel-brake.js — R10/O-006 飞轮摩擦制动实验的纯物理分析/测量层。
// 动力学权威仍是 Rapier revolute joint + runtime 每固定步读取真实 solver ω 后施加的
// Coulomb 制动扭矩律；这里只读 scene-doc 与 rotTrails，不写角度、不写角速度、不播放理论曲线。
// 理想化边界：制动正压力 N 是输入参数，τf=μNR 是集总库仑摩擦扭矩律；
// 它不是完整接触块变形/热磨损/分布法向力模型。
import { computeInertia } from './rigid-dynamics.js';

const EPS = 1e-12;
export const FLYWHEEL_BRAKE_IDEALIZATION = 'coulomb-normal-force-torque-law/not-contact-patch-deformation';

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
const dot3 = (a, b) => (a?.[0] || 0) * b[0] + (a?.[1] || 0) * b[1] + (a?.[2] || 0) * b[2];

export function flywheelBrakeTheory({ inertia, omega0, frictionCoefficient, normalForce, radius }) {
  const I = Number(inertia), w0 = Number(omega0);
  const mu = Number(frictionCoefficient), N = Number(normalForce), R = Number(radius);
  if (!(I > 0) || !(mu > 0) || !(N > 0) || !(R > 0) || !Number.isFinite(w0) || Math.abs(w0) < EPS) return null;
  const tau = mu * N * R;
  const alphaMag = tau / I;
  const speed0 = Math.abs(w0);
  const stopTime = speed0 / alphaMag;                 // I|ω0|/(μNR)
  const stopAngle = 0.5 * I * w0 * w0 / tau;           // Iω0²/(2μNR)，沿初始转向取正
  const ke0 = 0.5 * I * w0 * w0;
  return {
    inertia: I,
    omega0: w0,
    speed0,
    frictionCoefficient: mu,
    normalForce: N,
    radius: R,
    frictionTorque: tau,
    alpha: -Math.sign(w0) * alphaMag,
    alphaMagnitude: alphaMag,
    stopTime,
    stopAngle,
    initialKeRot: ke0,
    dissipatedEnergy: ke0,
    formula: 'τf=μNR; α=-τf/I; tstop=I|ω0|/(μNR); θstop=Iω0²/(2μNR); K0=½Iω0²',
  };
}

function inertiaAboutAxis(entity, axis) {
  const spec = entity?.physics?.inertia;
  if (!spec || typeof spec !== 'object') return { inertia: null, error: '缺少 physics.inertia（制动飞轮转动惯量没有权威输入）' };
  try {
    const calc = computeInertia(spec);
    const ax = normalize3(axis) || normalize3(calc.axis) || [0, 1, 0];
    let I = null;
    if (calc.tensorCom) {
      const t = calc.tensorCom;
      I = ax[0] * (t[0][0] * ax[0] + t[0][1] * ax[1] + t[0][2] * ax[2])
        + ax[1] * (t[1][0] * ax[0] + t[1][1] * ax[1] + t[1][2] * ax[2])
        + ax[2] * (t[2][0] * ax[0] + t[2][1] * ax[1] + t[2][2] * ax[2]);
    } else if (Number.isFinite(calc.axisInertiaCom)) {
      I = calc.axisInertiaCom;
    }
    if (!(I > 0)) return { inertia: null, error: '惯量张量沿制动转轴投影非正，无法形成飞轮制动实验' };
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

// 合法结构：fixed 轴承/制动支架 --revolute--> dynamic 飞轮；flywheelBrake
// attach=[support,rotor]。本可见切片使用水平飞轮/竖直轴盘式制动钳，
// axis 与 revolute axis 必须为同一竖直轴（±Y），支点过质心。
export function analyzeFlywheelBrake(doc) {
  const systems = [];
  const invalid = [];
  const ents = (doc && doc.entities) || [];
  const byId = new Map(ents.map((e) => [e.id, e]));
  for (const brake of ents.filter((e) => e.type === 'flywheelBrake')) {
    const bad = (reason) => { invalid.push({ reason, brake }); return null; };
    const p = brake.params || {};
    if (!Array.isArray(brake.attach) || brake.attach.length !== 2) { bad('flywheelBrake 必须 attach 固定轴承/制动支架与 dynamic 飞轮两个实体'); continue; }
    const support = byId.get(brake.attach[0]);
    const rotor = byId.get(brake.attach[1]);
    if (!support || !rotor) { bad('flywheelBrake attach 端点实体缺失'); continue; }
    if (support === rotor) { bad('flywheelBrake 不能自连接'); continue; }
    if (support.physics?.body !== 'fixed') { bad('制动支架/轴承座必须是 fixed 刚体'); continue; }
    if (rotor.physics?.body !== 'dynamic') { bad('制动飞轮必须是 dynamic 刚体'); continue; }
    const axis = normalize3(Array.isArray(p.axis) ? p.axis : [0, 1, 0]);
    if (!axis) { bad('flywheelBrake 转轴缺失或为零向量'); continue; }
    if (Math.abs(axis[1]) < 0.995) { bad('本切片是水平飞轮盘式制动：转轴必须是竖直轴（±Y），不支持斜轴/水平轴制动钳布局'); continue; }
    const mu = Number(p.frictionCoefficient ?? p.mu);
    const N = Number(p.normalForce);
    const R = Number(p.radius);
    if (!(mu > 0)) { bad(`制动摩擦系数 μ 必须为正，实际 ${p.frictionCoefficient ?? p.mu}`); continue; }
    if (!(N > 0)) { bad(`制动正压力 N 必须为正，实际 ${p.normalForce}`); continue; }
    if (!(R > 0)) { bad(`有效制动半径 R 必须为正，实际 ${p.radius}`); continue; }
    const wheelR = Number(rotor.params?.radius);
    if (Number.isFinite(wheelR) && R > wheelR + 1e-6) { bad(`有效制动半径 R=${R} 不能超过飞轮几何半径 ${wheelR}`); continue; }
    const jr = findRevoluteTo(ents, rotor.id);
    if (!jr) { bad('缺失 fixed 轴承座到飞轮的 Rapier revolute joint'); continue; }
    if (jr.owner.id !== support.id) { bad('revolute joint 的固定端必须与 flywheelBrake attach[0] 是同一轴承/制动支架'); continue; }
    const jAxis = normalize3(Array.isArray(jr.joint.axis) ? jr.joint.axis : [0, 1, 0]);
    if (!jAxis) { bad('revolute joint axis 缺失或为零向量'); continue; }
    const sameAxis = Math.abs(dot3(jAxis, axis)) > 0.995;
    if (!sameAxis) { bad('revolute joint axis 与 flywheelBrake axis 不同轴'); continue; }
    if (Math.abs(jAxis[1]) < 0.995) { bad('revolute joint axis 不是竖直轴'); continue; }
    const a2 = Array.isArray(jr.joint.anchor2) ? jr.joint.anchor2 : [0, 0, 0];
    if (norm3(a2) > 0.025) { bad('飞轮轴承必须通过质心/中心轴（anchor2≈0），偏心飞轮不是单自由度定轴制动模型'); continue; }
    const ia = inertiaAboutAxis(rotor, axis);
    if (!(ia.inertia > 0)) { bad(ia.error || '飞轮惯量不可用'); continue; }
    const omega0 = dot3(rotor.physics?.angvel || [0, 0, 0], axis);
    if (!(Math.abs(omega0) > 0.02)) { bad(`制动实验需要非零初始角速度，当前沿轴 ω0=${omega0}`); continue; }
    const theory = flywheelBrakeTheory({
      inertia: ia.inertia,
      omega0,
      frictionCoefficient: mu,
      normalForce: N,
      radius: R,
    });
    systems.push({
      brake,
      support,
      rotor,
      joint: jr.joint,
      brakeId: brake.id,
      supportId: support.id,
      rotorId: rotor.id,
      rotorName: rotor.name || rotor.id,
      frictionCoefficient: mu,
      normalForce: N,
      radius: R,
      axis,
      contactAngle: Number.isFinite(Number(p.contactAngle)) ? Number(p.contactAngle) : 0,
      inertia: ia.inertia,
      inertiaCalc: ia.calc,
      omega0,
      pivot: [...(rotor.transform?.pos || support.transform?.pos || [0, 0, 0])],
      theory,
    });
  }
  return { systems, invalid };
}

export function flywheelSamplesFromRotTrail(rotSamples, axis) {
  const rows = (rotSamples || []).filter((x) => x && Array.isArray(x.quat) && Number.isFinite(x.t));
  const raw = rows.map((x) => axisAngleFromQuat(x.quat, axis));
  const un = unwrapAngles(raw);
  return rows.map((x, i) => ({
    t: x.t,
    theta: un[i],
    omega: Array.isArray(x.angvel) ? dot3(x.angvel, axis) : null,
  })).filter((x) => Number.isFinite(x.omega));
}

function linearRegression(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i];
  }
  const den = n * sxx - sx * sx;
  if (Math.abs(den) < EPS) return null;
  const slope = (n * sxy - sx * sy) / den;
  const intercept = (sy - slope * sx) / n;
  const mean = sy / n;
  let sse = 0, sst = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - (slope * xs[i] + intercept);
    sse += r * r;
    const d = ys[i] - mean;
    sst += d * d;
  }
  return {
    slope, intercept, n,
    rmse: Math.sqrt(sse / n),
    r2: sst > EPS ? Math.max(0, 1 - sse / sst) : 1,
  };
}

// 测量真实 ω(t)：u 是沿初始转向取正的有符号速率。先在首次停止前线性拟合 u(t)
// （实测斜率=-α），再用分段线性积分同一实测 u 得停止角；停后反向峰值单独入账。
// 不把理论曲线作为输入，也不把停止后静摩擦 clamp 时段混入制动斜率。
export function measureFlywheelBrake(system, rotSamples, options = {}) {
  const rows0 = flywheelSamplesFromRotTrail(rotSamples, system.axis);
  const th = system.theory;
  const out = {
    samples: rows0.length,
    enough: false,
    stopped: false,
    method: 'signed-axis-omega-linear-fit-before-first-stop; piecewise-linear measured-angle integration',
    alpha: null,
    omega0Fit: null,
    fit: null,
    stopTime: null,
    stopTimeFit: null,
    stopAngle: null,
    stopAngleQuat: null,
    finalMeanAbsOmega: null,
    reverseOmegaMax: 0,
    reverseRatio: 0,
    monotonicViolations: 0,
    energy: null,
    errors: {},
    pass: false,
  };
  if (!th || rows0.length < 24) return out;
  const dir = Math.sign(system.omega0 || rows0.find((x) => Math.abs(x.omega) > 0.05)?.omega || 1) || 1;
  const rows = rows0.map((x) => ({ ...x, u: dir * x.omega, thetaU: dir * x.theta }));
  const uMax0 = Math.max(...rows.slice(0, Math.min(12, rows.length)).map((x) => x.u));
  if (!(uMax0 > 0.05)) return out;
  const stopTol = Math.max(0.035, Math.min(0.12, uMax0 * 0.003));
  let stopIndex = -1;
  for (let i = 5; i < rows.length; i++) {
    if (rows[i].u > stopTol) continue;
    const tail = rows.slice(i, Math.min(rows.length, i + 8));
    const maxAfter = Math.max(...tail.map((x) => Math.abs(x.u)));
    if (maxAfter <= Math.max(0.12, stopTol * 2.2) || i + 8 >= rows.length) {
      stopIndex = i;
      break;
    }
  }
  const movingEnd = stopIndex >= 0 ? stopIndex : rows.length;
  const moving = rows.slice(0, movingEnd).filter((x) => x.u > stopTol);
  if (moving.length < 18) return out;
  const fit = linearRegression(moving.map((x) => x.t), moving.map((x) => x.u));
  if (!fit || fit.slope >= -1e-9) return out;
  out.fit = fit;
  out.alpha = -fit.slope;
  out.omega0Fit = fit.intercept;
  out.stopTimeFit = fit.intercept / out.alpha;
  out.enough = true;

  for (let i = 1; i < moving.length; i++) {
    if (moving[i].u > moving[i - 1].u + Math.max(0.015, uMax0 * 0.001)) out.monotonicViolations++;
  }

  let tStop = null;
  if (stopIndex >= 0) {
    const sr = rows[stopIndex];
    const pr = rows[stopIndex - 1] || sr;
    if (sr.u <= 1e-9) {
      tStop = sr.t;
    } else if (pr.u > sr.u) {
      const f = Math.max(0, Math.min(1, pr.u / (pr.u - sr.u)));
      tStop = pr.t + f * (sr.t - pr.t);
    } else {
      tStop = sr.t;
    }
    out.stopped = true;
    out.stopTime = tStop;
  }

  // 角度账：从 t=0 的拟合实测初速出发，分段线性积分实测 u(t)；停止时刻用线性截断。
  // 这不是 θ(t) 理论播放——每个采样点都来自 solver quat/angvel，拟合只用于跨采样插值。
  if (out.omega0Fit != null) {
    const upto = stopIndex >= 0 ? stopIndex + 1 : rows.length;
    let area = 0;
    let prevT = 0, prevU = out.omega0Fit;
    for (let i = 0; i < upto; i++) {
      const r = rows[i];
      const endT = tStop != null ? Math.min(r.t, tStop) : r.t;
      if (endT <= prevT) continue;
      const denom = r.t - prevT;
      const frac = denom > EPS ? Math.max(0, Math.min(1, (endT - prevT) / denom)) : 1;
      const endU = prevU + (r.u - prevU) * frac;
      area += 0.5 * (prevU + endU) * (endT - prevT);
      prevT = endT; prevU = endU;
      if (tStop != null && r.t >= tStop) break;
    }
    out.stopAngle = area;
    if (tStop != null) {
      // 四元数角度独立交叉核验：用拟合实测运动学补回首个采样前的小段，读停时展开角差。
      const first = rows[0];
      const theta0Est = first.thetaU - (out.omega0Fit * first.t - 0.5 * out.alpha * first.t * first.t);
      let thetaStop = null;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].t < tStop) continue;
        const a = rows[Math.max(0, i - 1)], b = rows[i];
        if (i === 0 || Math.abs(b.t - a.t) < EPS) thetaStop = b.thetaU;
        else {
          const f = Math.max(0, Math.min(1, (tStop - a.t) / (b.t - a.t)));
          thetaStop = a.thetaU + f * (b.thetaU - a.thetaU);
        }
        break;
      }
      if (thetaStop != null) out.stopAngleQuat = thetaStop - theta0Est;
    }
  }

  const post = stopIndex >= 0 ? rows.slice(stopIndex) : [];
  if (post.length) {
    out.reverseOmegaMax = Math.max(0, ...post.map((x) => -x.u));
    out.reverseRatio = out.reverseOmegaMax / Math.max(EPS, Math.abs(out.omega0Fit || uMax0));
    const tail = post.slice(-Math.min(10, post.length));
    out.finalMeanAbsOmega = tail.reduce((a, x) => a + Math.abs(x.u), 0) / tail.length;
  } else {
    const tail = rows.slice(-Math.min(10, rows.length));
    out.finalMeanAbsOmega = tail.reduce((a, x) => a + Math.abs(x.u), 0) / tail.length;
  }

  if (out.omega0Fit != null) {
    const ke0Fit = 0.5 * system.inertia * out.omega0Fit * out.omega0Fit;
    const keEnd = 0.5 * system.inertia * (out.finalMeanAbsOmega || 0) ** 2;
    const brakeWork = th.frictionTorque * Math.max(0, out.stopAngle || 0);
    out.energy = {
      ke0Theory: th.initialKeRot,
      ke0MeasuredFit: ke0Fit,
      keEnd,
      dissipatedMeasured: Math.max(0, ke0Fit - keEnd),
      dissipatedFraction: ke0Fit > EPS ? Math.max(0, ke0Fit - keEnd) / ke0Fit : null,
      brakeWork,
      brakeWorkRatio: ke0Fit > EPS ? brakeWork / ke0Fit : null,
    };
  }

  const relErr = (meas, exp) => (meas != null && Number.isFinite(exp) && Math.abs(exp) > EPS)
    ? Math.abs(meas - exp) / Math.abs(exp) * 100 : null;
  out.errors = {
    alphaPct: relErr(out.alpha, th.alphaMagnitude),
    stopTimePct: relErr(out.stopTime, th.stopTime),
    stopAnglePct: relErr(out.stopAngle, th.stopAngle),
    workPct: out.energy && Number.isFinite(out.energy.brakeWorkRatio)
      ? Math.abs(out.energy.brakeWorkRatio - 1) * 100 : null,
    omega0Pct: relErr(out.omega0Fit, Math.abs(system.omega0)),
  };
  const reverseOk = out.reverseRatio <= 0.02 && out.reverseOmegaMax <= 0.12;
  const restOk = out.finalMeanAbsOmega != null && out.finalMeanAbsOmega <= 0.08;
  out.pass = !!(out.enough && out.stopped
    && out.errors.alphaPct != null && out.errors.alphaPct <= 3.5
    && out.errors.stopTimePct != null && out.errors.stopTimePct <= 4.5
    && out.errors.stopAnglePct != null && out.errors.stopAnglePct <= 4.5
    && out.errors.workPct != null && out.errors.workPct <= 6
    && fit.r2 >= 0.995
    && out.monotonicViolations <= 2
    && reverseOk && restOk);
  out.stopTol = stopTol;
  return out;
}

// gyroscope.js — R10/O-006 陀螺进动实验台的纯物理/测量层。
// 这是「固定支点对称重陀螺」的降阶刚体通道：不建 Rapier 刚体/关节，不用脚本曲线；
// 每个固定步积分真实三维定点转动方程 I·ωdot + ω×(I·ω)=τ（惯量含 I_s 与 I_p）。
// 教学披露边界：支点理想无摩擦、转子轴承无损耗、无碰撞/无接触、无阻尼；章动不由人工抑制。
// 快旋近似只用于解释/初始稳进动猜测，绝不反驱动力学。

const EPS = 1e-12;

export function clampFinite(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
export function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function vCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function vLen(a) { return Math.hypot(a[0], a[1], a[2]); }
export function vNorm(a) {
  const n = vLen(a);
  return n > EPS ? [a[0] / n, a[1] / n, a[2] / n] : [0, 1, 0];
}

export function qNormalize(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(n > EPS)) return [0, 0, 0, 1];
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}
export function qMul(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
export function qConj(q) { return [-q[0], -q[1], -q[2], q[3]]; }
export function qRotate(q, v) {
  // q body-local → world。用 q⊗[v,0]⊗q*，不引入 three 依赖，单测可在 node 直跑。
  const p = [v[0], v[1], v[2], 0];
  const r = qMul(qMul(q, p), qConj(q));
  return [r[0], r[1], r[2]];
}
export function qRotateInv(q, v) { return qRotate(qConj(qNormalize(q)), v); }

// 任意把局部 +Y（陀螺对称轴）映到 targetAxis 的无扭曲参考姿态。
// 对称重陀螺绕自身轴的初始 twist 无物理意义；转子视觉相位由 spinPhase 单独承载。
export function quatFromAxisDirection(targetAxis) {
  const y = [0, 1, 0];
  const t = vNorm(targetAxis);
  const d = Math.max(-1, Math.min(1, vDot(y, t)));
  if (d > 1 - 1e-12) return [0, 0, 0, 1];
  if (d < -1 + 1e-12) return [1, 0, 0, 0];
  const c = vCross(y, t);
  const s = Math.sqrt((1 + d) / 2);
  const u = vScale(vNorm(c), Math.sqrt((1 - d) / 2));
  return qNormalize([u[0], u[1], u[2], s]);
}

// three.js Euler('XYZ') 对局部 +Y 的作用结果（只用于文档初始朝向 → 对称轴方向；
// twist 自由度由 quatFromAxisDirection 固定，不影响对称陀螺动力学）。
export function axisFromEulerXYZ(rot = [0, 0, 0]) {
  const [rx, ry, rz] = rot.map((x) => clampFinite(x, 0));
  // 与 three.js Quaternion.setFromEuler(XYZ) 的旋转矩阵一致；这里只需 R·(0,1,0)。
  const cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
  const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2);
  const cz = Math.cos(rz / 2), sz = Math.sin(rz / 2);
  const qx = sx * cy * cz + cx * sy * sz;
  const qy = cx * sy * cz - sx * cy * sz;
  const qz = cx * cy * sz - sx * sy * cz;
  const qw = cx * cy * cz + sx * sy * sz;
  return qRotate(qNormalize([qx, qy, qz, qw]), [0, 1, 0]);
}

export function gyroscopeParams(entity) {
  const p = entity && entity.params ? entity.params : {};
  const ph = entity && entity.physics ? entity.physics : {};
  return {
    wheelRadius: Math.max(0.01, clampFinite(p.wheelRadius, 0.22)),
    wheelThickness: Math.max(0.01, clampFinite(p.wheelThickness, 0.07)),
    shaftLength: Math.max(0.1, clampFinite(p.shaftLength, 0.72)),
    shaftRadius: Math.max(0.004, clampFinite(p.shaftRadius, 0.022)),
    comDistance: Math.max(0.02, clampFinite(p.comDistance, 0.38)),
    wheelCenter: Math.max(0.05, clampFinite(p.wheelCenter, 0.43)),
    spinInertia: Math.max(0, clampFinite(p.spinInertia, 0.029)),
    transverseInertia: Math.max(0, clampFinite(p.transverseInertia, 0.209)),
    spinRate: clampFinite(p.spinRate, 80),
    pivotSupport: p.pivotSupport || null,
    reducedOrder: p.reducedOrder !== false,
    frictionlessPivot: p.frictionlessPivot !== false,
    mass: Math.max(0, clampFinite(ph.mass, 1.2)),
    body: ph.body || 'dynamic',
  };
}

// 快旋近似量。它不进入状态积分，只是理论对照与初始稳进动猜测。
export function gyroscopeTheory(entity, gravityY = -9.81) {
  const p = gyroscopeParams(entity);
  const g = Math.abs(clampFinite(gravityY, -9.81));
  const torque = p.mass * g * p.comDistance;
  const parallelAxisMin = p.mass * p.comDistance * p.comDistance;
  const spinAbs = Math.abs(p.spinRate);
  const omegaFast = spinAbs > EPS && p.spinInertia > EPS ? torque / (p.spinInertia * spinAbs) : null;
  return {
    mass: p.mass,
    gravity: g,
    comDistance: p.comDistance,
    spinInertia: p.spinInertia,
    transverseInertia: p.transverseInertia,
    transverseInertiaReference: 'fixed-pivot',
    transverseParallelAxisMin: parallelAxisMin,
    spinRate: p.spinRate,
    gravityTorque: torque,
    spinAngularMomentum: p.spinInertia * p.spinRate,
    precessionRateFast: omegaFast,
    precessionPeriodFast: omegaFast != null && omegaFast > EPS ? 2 * Math.PI / omegaFast : null,
    fastSpin: spinAbs >= 12 && p.spinInertia > EPS,
    spinRatio: spinAbs > EPS && p.transverseInertia > EPS && torque > EPS
      ? (p.spinInertia * spinAbs * spinAbs) / Math.max(torque, EPS) : Infinity,
  };
}

// 对称重陀螺稳进动的一次修正：
// I_s ω_s Ω − I_p Ω² cosθ = mgr。水平轴 cosθ=0 时退化为快旋式。
// 返回小的正根（快进动分支）；慢进动分支不是本实验台教学目标。
export function steadyPrecessionRate({ mass, gravity, comDistance, spinInertia, transverseInertia, spinRate, cosTilt = 0 }) {
  const torque = mass * gravity * comDistance;
  const a = transverseInertia * cosTilt;
  const b = spinInertia * spinRate;
  if (!(b > EPS) || !(torque > EPS)) return 0;
  if (Math.abs(a) < 1e-10) return torque / b;
  const disc = b * b - 4 * a * torque;
  if (disc < 0) return torque / b;
  // cosθ 正负都取连续趋向 mgr/(Isωs) 的根。
  return (b - Math.sqrt(Math.max(0, disc))) / (2 * a);
}

export function createGyroscopeState(entity, gravityY = -9.81, initialQuat = null) {
  const p = gyroscopeParams(entity);
  const axis = initialQuat ? qRotate(qNormalize(initialQuat), [0, 1, 0]) : axisFromEulerXYZ(entity.transform?.rot || [0, 0, 0]);
  const q = initialQuat ? qNormalize(initialQuat) : quatFromAxisDirection(axis);
  const th = gyroscopeTheory(entity, gravityY);
  const axisN = vNorm(axis);
  const cosTilt = axisN[1];   // +Y 是竖直向上；θ 从竖直向上量
  const spinSign = Math.sign(p.spinRate || 1);
  const spinAbs = Math.abs(p.spinRate);
  let omegaPrec = 0;
  if (th.fastSpin) {
    omegaPrec = spinSign * steadyPrecessionRate({
      mass: p.mass,
      gravity: Math.abs(gravityY),
      comDistance: p.comDistance,
      spinInertia: p.spinInertia,
      transverseInertia: p.transverseInertia,
      spinRate: spinAbs,
      cosTilt,
    });
  }
  // 世界角速度 = Ω yhat + (ω_axial − Ω cosθ) axis。ω_axial 取文档 spinRate，
  // 因而 Euler 方程中的轴向分量真实是快旋 ω_s，而不是视觉装饰转速。
  const axialRel = p.spinRate - omegaPrec * cosTilt;
  const omegaWorld = vAdd(vScale([0, 1, 0], omegaPrec), vScale(axisN, axialRel));
  const omegaBody = qRotateInv(q, omegaWorld);
  return {
    pivot: [...(entity.transform?.pos || [0, 0, 0])],
    q,
    omegaBody,
    spinPhase: 0,
    t: 0,
    params: p,
    gravityY,
    initialTiltCos: cosTilt,
    initialPrecessionRate: omegaPrec,
    energy0: null,
  };
}

function crossArr(a, b, out) {
  out[0] = a[1] * b[2] - a[2] * b[1];
  out[1] = a[2] * b[0] - a[0] * b[2];
  out[2] = a[0] * b[1] - a[1] * b[0];
  return out;
}

function gyroDerivative(st, out) {
  const p = st.params;
  const q = qNormalize(st.q);
  const w = st.omegaBody;
  const rWorld = qRotate(q, [0, p.comDistance, 0]);
  const torqueWorld = vCross(rWorld, [0, p.mass * st.gravityY, 0]);
  const torqueBody = qRotateInv(q, torqueWorld);

  const Ix = p.transverseInertia, Iy = p.spinInertia, Iz = p.transverseInertia;
  const Iw = [Ix * w[0], Iy * w[1], Iz * w[2]];
  const cx = [0, 0, 0];
  crossArr(w, Iw, cx);
  const wxDot = Ix > EPS ? (torqueBody[0] - cx[0]) / Ix : 0;
  const wyDot = Iy > EPS ? (torqueBody[1] - cx[1]) / Iy : 0;
  const wzDot = Iz > EPS ? (torqueBody[2] - cx[2]) / Iz : 0;

  // qdot = 1/2 q ⊗ [ω_body,0]
  const qd = qMul(q, [w[0], w[1], w[2], 0]);
  out.q[0] = 0.5 * qd[0]; out.q[1] = 0.5 * qd[1]; out.q[2] = 0.5 * qd[2]; out.q[3] = 0.5 * qd[3];
  out.w[0] = wxDot; out.w[1] = wyDot; out.w[2] = wzDot;
  out.spinPhase = w[1];   // 对称轴为局部 +Y；转子相位只读同一角速度真源
  return out;
}

function makeDeriv() { return { q: [0, 0, 0, 0], w: [0, 0, 0], spinPhase: 0 }; }
const _k1 = makeDeriv(), _k2 = makeDeriv(), _k3 = makeDeriv(), _k4 = makeDeriv();

function addDerivState(q, w, phase, d, scale, qOut, wOut) {
  qOut[0] = q[0] + d.q[0] * scale; qOut[1] = q[1] + d.q[1] * scale; qOut[2] = q[2] + d.q[2] * scale; qOut[3] = q[3] + d.q[3] * scale;
  wOut[0] = w[0] + d.w[0] * scale; wOut[1] = w[1] + d.w[1] * scale; wOut[2] = w[2] + d.w[2] * scale;
  return phase + d.spinPhase * scale;
}

function rk4Step(st, h) {
  const q0 = [...st.q], w0 = [...st.omegaBody], ph0 = st.spinPhase;
  const s0 = { ...st, q: q0, omegaBody: w0, spinPhase: ph0 };
  gyroDerivative(s0, _k1);

  const q2 = [0, 0, 0, 1], w2 = [0, 0, 0];
  const ph2 = addDerivState(q0, w0, ph0, _k1, h / 2, q2, w2);
  gyroDerivative({ ...st, q: qNormalize(q2), omegaBody: w2, spinPhase: ph2 }, _k2);

  const q3 = [0, 0, 0, 1], w3 = [0, 0, 0];
  const ph3 = addDerivState(q0, w0, ph0, _k2, h / 2, q3, w3);
  gyroDerivative({ ...st, q: qNormalize(q3), omegaBody: w3, spinPhase: ph3 }, _k3);

  const q4 = [0, 0, 0, 1], w4 = [0, 0, 0];
  const ph4 = addDerivState(q0, w0, ph0, _k3, h, q4, w4);
  gyroDerivative({ ...st, q: qNormalize(q4), omegaBody: w4, spinPhase: ph4 }, _k4);

  for (let i = 0; i < 4; i++) st.q[i] = q0[i] + (h / 6) * (_k1.q[i] + 2 * _k2.q[i] + 2 * _k3.q[i] + _k4.q[i]);
  for (let i = 0; i < 3; i++) st.omegaBody[i] = w0[i] + (h / 6) * (_k1.w[i] + 2 * _k2.w[i] + 2 * _k3.w[i] + _k4.w[i]);
  st.spinPhase = ph0 + (h / 6) * (_k1.spinPhase + 2 * _k2.spinPhase + 2 * _k3.spinPhase + _k4.spinPhase);
  st.q = qNormalize(st.q);
  st.t += h;
  return st;
}

export function stepGyroscopeState(st, h, subSteps = 8) {
  const n = Math.max(1, Math.min(32, Math.round(subSteps || 8)));
  const hs = h / n;
  for (let i = 0; i < n; i++) rk4Step(st, hs);
  return st;
}

export function gyroscopeKinematics(st) {
  const p = st.params;
  const q = qNormalize(st.q);
  const axisWorld = qRotate(q, [0, 1, 0]);
  const comLocal = [0, p.comDistance, 0];
  const comOffset = qRotate(q, comLocal);
  const comPos = vAdd(st.pivot, comOffset);
  const omegaWorld = qRotate(q, st.omegaBody);
  const comVel = vCross(omegaWorld, comOffset);   // 支点固定，v=ω×r
  const spinRateMeas = vDot(omegaWorld, vNorm(axisWorld));
  const IwBody = [p.transverseInertia * st.omegaBody[0], p.spinInertia * st.omegaBody[1], p.transverseInertia * st.omegaBody[2]];
  const angularMomentumWorld = qRotate(q, IwBody);
  const torqueWorld = vCross(comOffset, [0, p.mass * st.gravityY, 0]);
  const keRot = 0.5 * (
    p.transverseInertia * st.omegaBody[0] * st.omegaBody[0]
    + p.spinInertia * st.omegaBody[1] * st.omegaBody[1]
    + p.transverseInertia * st.omegaBody[2] * st.omegaBody[2]
  );
  const potential = p.mass * Math.abs(st.gravityY) * comPos[1];
  return {
    pivot: [...st.pivot],
    q: [...q],
    axisWorld,
    comPos,
    comVel,
    speed: vLen(comVel),
    omegaWorld,
    spinRate: spinRateMeas,
    angularMomentumWorld,
    angularMomentumMagnitude: vLen(angularMomentumWorld),
    torqueWorld,
    torqueMagnitude: vLen(torqueWorld),
    keRot,
    potential,
    energy: keRot + potential,
    spinPhase: st.spinPhase,
    t: st.t,
  };
}

// 结构分析：合法陀螺必须是 dynamic 的 gyroscope 组件 + 明确 fixed 支点座。
// 降阶通道不是没有结构要求：支点丢失/非固定/参数非法都进 invalid，绝不硬算。
export function analyzeGyroscope(doc) {
  const systems = [];
  const invalid = [];
  const ents = (doc && doc.entities) || [];
  const candidates = ents.filter((e) => e.type === 'gyroscope');
  if (!candidates.length) return { systems, invalid };
  if (candidates.length > 1) invalid.push({ reason: `scene has ${candidates.length} gyroscope components; exactly one supported`, entity: candidates[1] });
  const e = candidates[0];
  const bad = (reason) => { invalid.push({ reason, entity: e }); return null; };
  const p = gyroscopeParams(e);
  if (p.body !== 'dynamic') return { systems, invalid: [...invalid, { reason: 'gyroscope must be dynamic single-authority reduced rigid body', entity: e }] };
  if (!(p.mass > 0)) return { systems, invalid: [...invalid, { reason: 'gyroscope mass must be positive', entity: e }] };
  if (!(p.comDistance > 0)) return { systems, invalid: [...invalid, { reason: 'gyroscope center-of-mass distance r must be positive', entity: e }] };
  if (!(p.spinInertia > 0) || !(p.transverseInertia > 0)) return { systems, invalid: [...invalid, { reason: 'gyroscope spin/transverse inertia about pivot must be positive', entity: e }] };
  // 权威口径：I_s 与横向 I_p 都是【关于固定支点】的刚体主惯量。
  // 平行轴定理给出任何可实现刚体的下限 I_p = I_p,COM + m r² >= m r²。
  // 低于此值不是“快进动参数”，而是不存在的三维刚体；必须拒绝，不能让方程伪造 pass。
  const parallelAxisMin = p.mass * p.comDistance * p.comDistance;
  const inertiaTol = Math.max(1e-10, parallelAxisMin * 1e-9);
  if (p.transverseInertia + inertiaTol < parallelAxisMin) {
    return { systems, invalid: [...invalid, { reason: `gyroscope transverse inertia about pivot ${p.transverseInertia.toFixed(6)} kg·m² is below physical parallel-axis minimum m r²=${parallelAxisMin.toFixed(6)} kg·m²`, entity: e }] };
  }
  if (!(p.shaftLength > p.comDistance)) return { systems, invalid: [...invalid, { reason: 'gyroscope shaft length must exceed center-of-mass distance', entity: e }] };
  const support = p.pivotSupport ? ents.find((x) => x.id === p.pivotSupport) : null;
  if (!support) return { systems, invalid: [...invalid, { reason: 'missing fixed pivot support (params.pivotSupport)', entity: e }] };
  if (!support.physics || support.physics.body !== 'fixed') return { systems, invalid: [...invalid, { reason: 'pivot support must be a fixed rigid support', entity: e }] };
  const pivot = e.transform?.pos || [0, 0, 0];
  const sp = support.transform?.pos || [0, 0, 0];
  const halfH = support.type === 'cylinder'
    ? (Number(support.params?.height) || 0.1) * 0.5
    : (Number(support.params?.sy) || 0.1) * 0.5;
  const distCenter = Math.hypot(pivot[0] - sp[0], pivot[1] - sp[1], pivot[2] - sp[2]);
  const distTop = Math.hypot(pivot[0] - sp[0], pivot[1] - (sp[1] + halfH), pivot[2] - sp[2]);
  const dist = Math.min(distCenter, distTop);
  const reach = Math.max(0.12, Math.max(
    support.params?.sx || 0.1, support.params?.sy || 0.1, support.params?.sz || 0.1,
    (support.params?.radius || 0.05) * 2,
  ) * 0.75 + 0.08);
  if (dist > reach) return { systems, invalid: [...invalid, { reason: `gyroscope pivot is ${dist.toFixed(3)}m from fixed pivot support (>${reach.toFixed(3)}m)`, entity: e }] };
  const theory = gyroscopeTheory(e, doc.gravity ?? -9.81);
  systems.push({
    gyro: e,
    support,
    pivot: [...pivot],
    mass: p.mass,
    comDistance: p.comDistance,
    spinInertia: p.spinInertia,
    transverseInertia: p.transverseInertia,
    transverseInertiaReference: 'fixed-pivot',
    transverseParallelAxisMin: parallelAxisMin,
    spinRate: p.spinRate,
    params: p,
    theory,
  });
  return { systems, invalid };
}

export function unwrapAngles(xs) {
  if (!xs.length) return [];
  const out = [xs[0]];
  let acc = xs[0], prev = xs[0];
  for (let i = 1; i < xs.length; i++) {
    let d = xs[i] - prev;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    acc += d;
    prev = xs[i];
    out.push(acc);
  }
  return out;
}

function linearSlope(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    sxx += dx * dx;
    sxy += dx * (ys[i] - my);
  }
  return sxx > EPS ? sxy / sxx : null;
}

// 只从积分后的 COM 轨迹测进动：pivot 作为固定点，取水平方位角 φ=atan2(z−zp,x−xp)，
// 展开后对时间做最小二乘斜率。理论曲线不参与测量；零/低转速自然得不到稳定斜率判据。
export function measureGyroscope(system, series, rotTrail = []) {
  const out = {
    enough: false,
    precessionRate: null,
    precessionPeriod: null,
    angularSpan: 0,
    azimuthSamples: 0,
    nutationAmp: null,
    spinRateMean: null,
    spinRateDriftPct: null,
    angularMomentumMean: null,
    torqueMean: null,
    energyDriftPct: null,
    errPct: null,
    pass: false,
    method: 'com-trail-azimuth-lsq+integrated-rigid-state-samples',
  };
  if (!system || !Array.isArray(series) || series.length < 30) return out;
  const pivot = system.pivot;
  const rows = [];
  for (const s of series) {
    if (!s || !Array.isArray(s.pos) || !Number.isFinite(s.t)) continue;
    const dx = s.pos[0] - pivot[0];
    const dz = s.pos[2] - pivot[2];
    const horiz = Math.hypot(dx, dz);
    if (horiz < system.comDistance * 0.22) continue;   // 倒下/竖直时方位角病态，不伪造稳定进动
    rows.push({ t: s.t, az: Math.atan2(dz, dx), horiz, y: s.pos[1] });
  }
  if (rows.length < 25) return out;
  const unwrap = unwrapAngles(rows.map((r) => r.az));
  const ts = rows.map((r) => r.t);
  const slope = linearSlope(ts, unwrap);
  if (slope == null || !Number.isFinite(slope)) return out;
  const t0 = ts[0], t1 = ts[ts.length - 1];
  const span = Math.abs(unwrap[unwrap.length - 1] - unwrap[0]);
  out.precessionRate = slope;
  out.precessionPeriod = Math.abs(slope) > EPS ? 2 * Math.PI / Math.abs(slope) : null;
  out.angularSpan = span;
  out.azimuthSamples = rows.length;
  const meanHoriz = rows.reduce((a, r) => a + r.horiz, 0) / rows.length;
  const tilts = rows.map((r) => Math.acos(Math.max(-1, Math.min(1, (r.y - pivot[1]) / Math.max(system.comDistance, EPS)))));
  out.nutationAmp = tilts.length ? (Math.max(...tilts) - Math.min(...tilts)) / 2 : null;
  out.meanHorizontalRadius = meanHoriz;
  out.duration = t1 - t0;
  out.enough = span >= 1.0 && out.duration >= 2.0;

  const rr = Array.isArray(rotTrail) ? rotTrail.filter((x) => x && Number.isFinite(x.spinRate)) : [];
  if (rr.length >= 8) {
    const spin0 = rr[0].spinRate;
    const spinEnd = rr[rr.length - 1].spinRate;
    out.spinRateMean = rr.reduce((a, x) => a + x.spinRate, 0) / rr.length;
    out.spinRateDriftPct = Math.abs(spin0) > EPS ? Math.abs(spinEnd - spin0) / Math.abs(spin0) * 100 : (Math.abs(spinEnd) < 1e-9 ? 0 : Infinity);
    const lm = rr.filter((x) => Number.isFinite(x.angularMomentumMagnitude));
    const tm = rr.filter((x) => Number.isFinite(x.torqueMagnitude));
    if (lm.length) out.angularMomentumMean = lm.reduce((a, x) => a + x.angularMomentumMagnitude, 0) / lm.length;
    if (tm.length) out.torqueMean = tm.reduce((a, x) => a + x.torqueMagnitude, 0) / tm.length;
    const en = rr.filter((x) => Number.isFinite(x.energy));
    if (en.length >= 2 && Math.abs(en[0].energy) > EPS) out.energyDriftPct = Math.abs(en[en.length - 1].energy - en[0].energy) / Math.abs(en[0].energy) * 100;
  }

  const theoryOmega = system.theory.precessionRateFast;
  if (theoryOmega != null && theoryOmega > EPS && out.enough) {
    out.errPct = Math.abs(Math.abs(out.precessionRate) - theoryOmega) / theoryOmega * 100;
  }
  const spinOk = system.theory.fastSpin
    && out.spinRateMean != null
    && Math.sign(out.spinRateMean || system.spinRate) === Math.sign(system.spinRate || 1)
    && (out.spinRateDriftPct == null || out.spinRateDriftPct < 1.0);
  const nutOk = out.nutationAmp == null || out.nutationAmp < 0.12;
  const energyOk = out.energyDriftPct == null || out.energyDriftPct < 1.0;
  out.pass = !!(system.theory.fastSpin && out.enough && out.errPct != null && out.errPct < 3.5 && spinOk && nutOk && energyOk);
  return out;
}

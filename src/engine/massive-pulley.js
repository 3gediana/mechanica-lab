// massive-pulley.js — R10/O-006 带质量滑轮阿特伍德机纯函数核心。
// 这里只做结构分析、闭式理论与真实采样测量；动力学推进唯一权威是
// runtime 的 revolute 轴承 + massive-pulley 冲量耦合模块。禁止用理论曲线回写位姿。
import { atwoodMassivePulleyAcceleration } from './rigid-dynamics.js';

const zAxis = (a) => Array.isArray(a) && Math.abs(a[0] || 0) < 1e-7 && Math.abs(a[1] || 0) < 1e-7 && Math.abs((a[2] || 0) - 1) < 1e-7;
const fin = (x) => Number.isFinite(x) ? x : null;

// 固定 z 轴滑轮只需要绕轴标量 I。优先读 interface inertia 的 z-z 张量；
// custom.value scalar-axis 也是合法固定轴输入。缺省 inertia 表示 I=0 的理想滑轮极限。
export function pulleyInertiaZ(pulley) {
  const inf = pulley?.physics?.inertia;
  if (!inf) return { inertia: 0, source: 'ideal-massless', idealized: true, error: null };
  if (Array.isArray(inf.tensor) && Array.isArray(inf.tensor[2]) && Number.isFinite(inf.tensor[2][2])) {
    const I = inf.tensor[2][2];
    if (I < 0) return { inertia: null, source: 'tensor', idealized: false, error: '转动惯量张量 z-z 分量不能为负' };
    return { inertia: I, source: 'tensor', idealized: I === 0, error: null };
  }
  if (inf.shape === 'custom' && Number.isFinite(inf.value) && zAxis(inf.axis || [0, 0, 1])) {
    return { inertia: inf.value, source: 'custom.value', idealized: inf.value === 0, error: null };
  }
  return {
    inertia: null,
    source: 'invalid',
    idealized: false,
    error: '带质量滑轮需要绕 z 轴的 inertia.tensor[2][2] 或 custom.value；缺失时才允许按 I=0 理想极限处理',
  };
}

function analyzeOne(doc, pulley) {
  const bad = [];
  const byId = new Map((doc.entities || []).map((e) => [e.id, e]));
  const R = pulley?.params?.radius;
  if (!pulley || pulley.type !== 'pulley') bad.push('缺少 pulley 实体');
  if (!(R > 0.02)) bad.push('滑轮半径 R 必须为正');
  if (pulley?.physics?.body !== 'dynamic') bad.push('带质量滑轮必须是 dynamic 刚体（不是固定装饰轮）');
  if (pulley?.params?.noSlip === false) bad.push('rope-slip 模型未实现：当前只支持绳-轮无打滑；不能把滑移接触伪装成带质量滑轮验证');
  const bearingFriction = pulley?.params?.bearingFriction ?? pulley?.physics?.bearingFriction ?? 0;
  if (Math.abs(bearingFriction) > 1e-12) bad.push('轴承摩擦模型未实现：当前明确理想化为无摩擦轴承');
  const inertiaInfo = pulleyInertiaZ(pulley);
  if (inertiaInfo.error) bad.push(inertiaInfo.error);

  const balls = (doc.entities || []).filter((e) => e.physics?.body === 'dynamic' && e.physics?.onPulley === pulley.id);
  if (balls.length !== 2) bad.push(`onPulley 动态悬挂体必须为 2 个（当前 ${balls.length}）`);
  const sorted = balls.slice().sort((a, b) => a.transform.pos[0] - b.transform.pos[0]);
  for (const b of sorted) {
    if (!(b.physics.mass > 0)) bad.push(`悬挂体「${b.name || b.id}」质量必须为正`);
    if (Math.abs((b.transform.pos[2] || 0) - (pulley.transform.pos[2] || 0)) > 0.035) bad.push('两侧悬挂体必须与滑轮共竖直平面');
  }
  if (sorted.length === 2 && R > 0) {
    const px = pulley.transform.pos[0];
    const dxL = Math.abs(sorted[0].transform.pos[0] - (px - R));
    const dxR = Math.abs(sorted[1].transform.pos[0] - (px + R));
    if (Math.max(dxL, dxR) > 0.025) bad.push('两侧绳段必须贴近滑轮左右切点（x=px±R），否则无打滑几何不成立');
  }

  let bearing = null;
  let joint = null;
  for (const owner of doc.entities || []) {
    for (const j of owner.joints || []) {
      if (j.type === 'revolute' && j.target === pulley.id) {
        bearing = owner;
        joint = j;
      }
    }
  }
  if (!bearing || !joint) bad.push('缺少固定轴承座到滑轮的真实 revolute joint');
  else {
    if (bearing.physics?.body !== 'fixed') bad.push('滑轮轴承座必须是 fixed 刚体');
    if (!zAxis(joint.axis || [0, 0, 1])) bad.push('当前解释器只支持绕 z 轴旋转的滑轮轴承');
  }
  if (bad.length) return { valid: false, reason: bad.join('；'), invalidReasons: bad, pulley, balls: sorted, bearing, joint };

  const [left, right] = sorted;
  const heavy = (left.physics.mass >= right.physics.mass) ? left : right;
  const light = heavy === left ? right : left;
  const heavyIsLeft = heavy === left;
  const gravity = Math.abs(doc.gravity ?? -9.81);
  const theory = atwoodMassivePulleyAcceleration({
    m1: heavy.physics.mass,
    m2: light.physics.mass,
    inertia: inertiaInfo.inertia,
    radius: R,
    gravity,
  });
  const ideal = atwoodMassivePulleyAcceleration({
    m1: heavy.physics.mass,
    m2: light.physics.mass,
    inertia: 0,
    radius: R,
    gravity,
  });
  return {
    valid: true,
    pulley, left, right, heavy, light, heavyIsLeft,
    bearing, joint,
    radius: R,
    inertia: inertiaInfo.inertia,
    inertiaSource: inertiaInfo.source,
    idealizedMasslessPulley: inertiaInfo.idealized,
    effectiveMass: theory.effectiveMass,
    theory,
    idealTheory: ideal,
    gravity,
    mass1: heavy.physics.mass,
    mass2: light.physics.mass,
    supportName: bearing.name || bearing.id,
    pulleyName: pulley.name || pulley.id,
    leftName: left.name || left.id,
    rightName: right.name || right.id,
  };
}

// 只接管显式标记 params.massivePulley 的教学滑轮。普通 atwood/atwoodHeavy 仍走旧理想分支。
export function findMassivePulleyAtwood(doc) {
  const systems = [];
  const invalid = [];
  for (const pl of (doc && doc.entities) || []) {
    if (pl.type !== 'pulley' || pl.params?.massivePulley !== true) continue;
    const a = analyzeOne(doc, pl);
    if (a.valid) systems.push(a);
    else invalid.push(a);
  }
  systems.sort((a, b) => a.pulley.transform.pos[0] - b.pulley.transform.pos[0]);
  return { systems, invalid };
}

// 最小二乘拟合 value(t) 初段斜率。输入必须是 solver 状态采样，不用理论曲线生成。
export function fitSlope(samples, valueFn, { tMin = 0.035, tMax = 0.86 } = {}) {
  const pts = [];
  for (const s of samples || []) {
    if (!s || !Number.isFinite(s.t) || s.t < tMin || s.t > tMax) continue;
    const v = valueFn(s);
    if (Number.isFinite(v)) pts.push([s.t, v]);
  }
  if (pts.length < 4) return null;
  const n = pts.length;
  let st = 0, sv = 0, stt = 0, stv = 0;
  for (const [t, v] of pts) { st += t; sv += v; stt += t * t; stv += t * v; }
  const den = n * stt - st * st;
  if (!(Math.abs(den) > 1e-12)) return null;
  const slope = (n * stv - st * sv) / den;
  const intercept = (sv - slope * st) / n;
  let sse = 0;
  for (const [t, v] of pts) { const e = v - (intercept + slope * t); sse += e * e; }
  return { slope, intercept, rmse: Math.sqrt(sse / n), n, t0: pts[0][0], t1: pts[pts.length - 1][0] };
}

function relErr(a, b) {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(b) > 1e-12
    ? Math.abs(a - b) / Math.abs(b) * 100
    : null;
}

// series 是重侧悬挂体的 runtime recording；rotSamples 是滑轮 rotTrails。
// solverEvidence 来自 runtime pair.last（约束冲量平均张力/无打滑残差），不是理论回填。
export function measureMassivePulley(system, series, rotSamples, solverEvidence = null, opts = {}) {
  const aFit = fitSlope(series, (p) => -(p.vel?.[1] ?? NaN), opts.velocityWindow || {});
  const signedW = (s) => (system.heavyIsLeft ? 1 : -1) * (s.wz ?? s.angvel?.[2] ?? NaN);
  const alphaFit = fitSlope(rotSamples, signedW, opts.rotationWindow || {});
  const lastS = (series || []).filter((p) => p && p.vel).slice(-1)[0] || null;
  const lastR = (rotSamples || []).slice(-1)[0] || null;
  const vDownLast = lastS ? -lastS.vel[1] : null;
  const wSignedLast = lastR ? signedW(lastR) : null;
  const aMeas = aFit ? aFit.slope : null;
  const alphaMeas = alphaFit ? alphaFit.slope : null;
  // runtime recording 与 rotTrails 的节流相位相差一个 fixed-step。末态直接相减会把
  // a·h 的采样相位差误报成打滑；在共同时间 t* 用两条真实拟合线求值才是同一状态口径。
  let slipResidual = null;
  if (aFit && alphaFit) {
    const tStar = (Math.max(aFit.t0, alphaFit.t0) + Math.min(aFit.t1, alphaFit.t1)) / 2;
    const vAt = aFit.intercept + aFit.slope * tStar;
    const wAt = alphaFit.intercept + alphaFit.slope * tStar;
    slipResidual = Math.abs(vAt - system.radius * wAt);
  } else if (Number.isFinite(vDownLast) && Number.isFinite(wSignedLast)) {
    slipResidual = Math.abs(vDownLast - system.radius * wSignedLast);
  }
  const tangentialMeas = Number.isFinite(alphaMeas) ? system.radius * alphaMeas : null;
  const aErrPct = relErr(aMeas, system.theory.acceleration);
  const tangentErrPct = relErr(tangentialMeas, system.theory.acceleration);
  const tension1Meas = solverEvidence ? solverEvidence.tensionHeavy : null;
  const tension2Meas = solverEvidence ? solverEvidence.tensionLight : null;
  const tension1ErrPct = relErr(tension1Meas, system.theory.tension1);
  const tension2ErrPct = relErr(tension2Meas, system.theory.tension2);
  const torqueMeas = solverEvidence ? solverEvidence.torqueZSigned : null;
  const torqueErrPct = relErr(torqueMeas, system.theory.torqueOnPulley);
  const enough = !!(aFit && alphaFit) && (aFit.n >= 4) && (alphaFit.n >= 4);
  const slipTol = Math.max(0.012, Math.abs(system.theory.acceleration) * 0.02);
  const slipPass = slipResidual == null ? false : slipResidual <= slipTol;
  const tensionPass = tension1ErrPct != null && tension2ErrPct != null
    && tension1ErrPct <= (opts.tensionTolPct || 4) && tension2ErrPct <= (opts.tensionTolPct || 4);
  const accelPass = aErrPct != null && aErrPct <= (opts.accelTolPct || 5)
    && Math.sign(aMeas || 0) === Math.sign(system.theory.acceleration || 1);
  const rotationPass = tangentErrPct != null && tangentErrPct <= (opts.rotationTolPct || 6);
  return {
    enough,
    aMeas,
    aFit,
    alphaMeas,
    alphaFit,
    tangentialMeas,
    aErrPct,
    tangentErrPct,
    tension1Meas,
    tension2Meas,
    tension1ErrPct,
    tension2ErrPct,
    torqueMeas,
    torqueErrPct,
    tensionDeltaMeas: Number.isFinite(tension1Meas) && Number.isFinite(tension2Meas) ? tension1Meas - tension2Meas : null,
    tensionDeltaTheory: system.theory.tension1 - system.theory.tension2,
    slipResidual,
    slipTol,
    slipPass,
    accelPass,
    rotationPass,
    tensionPass,
    pass: enough && accelPass && rotationPass && slipPass && tensionPass,
  };
}

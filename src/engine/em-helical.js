// em-helical.js —— R10/O-007 螺旋线运动（helical motion）结构识别与独立测量。
// 物理事实只承认 runtime 的 Boris q(v×B) 轨迹；本模块绝不按圈数/相位回写位置。
// 测量口径刻意与理论式分离：
//   * 半径：轨迹在 ⊥B 平面的最小二乘圆拟合 + 径向距离中位数；
//   * 周期：绕拟合圆心的相位展开后对时间线性拟合；
//   * 螺距：∥B 坐标对时间线性拟合得平行速度，再乘实测周期；
//   * 引导中心：前后半程分别几何拟合圆心，比较横向漂移；轴向漂移同样由位移回归给出。
// 理论 T=2πm/(|q|B)、r=mv⊥/(|q|B)、p=v∥T 只做对照，绝不参与测量链。

const EPS = 1e-12;

function vec3(v) {
  return Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x) => Number.isFinite(Number(x)))
    ? [Number(v[0]), Number(v[1]), Number(v[2])] : null;
}
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { return Math.hypot(a[0], a[1], a[2]); }
function unit(a) { const n = norm(a); return n > EPS ? mul(a, 1 / n) : null; }
function median(xs) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const mid = a.length >> 1;
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}
function linreg(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
  }
  if (!(sxx > EPS)) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let rss = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - (intercept + slope * xs[i]);
    rss += r * r;
  }
  return { slope, intercept, rms: Math.sqrt(rss / n), ySpanScale: Math.sqrt(syy / n), x0: xs[0], x1: xs[n - 1] };
}

export function fieldBox(ent) {
  const b = ent?.params?.bounds || null;
  const center = vec3(b?.center) || vec3(ent?.transform?.pos) || null;
  const half = vec3(b?.halfExtents);
  if (!center || !half || half.some((x) => !(x > 0))) return null;
  return { center, half, min: sub(center, half), max: add(center, half) };
}
export function pointInFieldBox(box, pos, tol = 1e-9) {
  if (!box || !Array.isArray(pos)) return false;
  for (let i = 0; i < 3; i++) {
    if (pos[i] < box.min[i] - tol || pos[i] > box.max[i] + tol) return false;
  }
  return true;
}
export function chargedParticlesOf(doc) {
  return ((doc && doc.entities) || []).filter((e) => e && e.visible !== false
    && e.physics?.body === 'dynamic'
    && Number.isFinite(Number(e.physics?.charge?.q))
    && Math.abs(Number(e.physics.charge.q)) > 0);
}
export function helicalSceneMarked(doc) {
  const txt = [doc?.name || '', ...((doc && doc.tags) || [])].join(' ');
  return /螺旋|helical/i.test(txt);
}

function fieldEnabled(f) { return f?.params?.enabled !== false; }
function fieldKind(f) { return f?.params?.field; }

/**
 * 严格结构识别：螺旋线切片只允许一个带电 Boris 粒子 + 一个匀强磁场盒；
 * 任何启用电场、多粒子/多场干扰、机械约束动态体都让解释进入诚实 unsupported。
 * disabled 场仍计入 enabledOnly:false 的结构审计，避免“关掉装置”被误识别成另一种仪器。
 */
export function assessHelicalLayout(doc, { enabledOnly = true } = {}) {
  const ents = ((doc && doc.entities) || []).filter((e) => e && e.visible !== false);
  const issues = [];
  const fieldsAll = ents.filter((e) => e.type === 'field');
  const fields = enabledOnly ? fieldsAll.filter(fieldEnabled) : fieldsAll;
  const magnetic = fields.filter((e) => fieldKind(e) === 'magnetic');
  const electric = fields.filter((e) => fieldKind(e) === 'electric');
  const charged = chargedParticlesOf(doc);
  const otherDynamic = ents.filter((e) => e.physics?.body === 'dynamic' && !charged.includes(e));
  const constrained = ents.filter((e) => e.type === 'rope' || e.type === 'rod' || e.type === 'spring' || e.type === 'pulley' || (Array.isArray(e.joints) && e.joints.length));
  if (charged.length !== 1) issues.push(charged.length ? `存在 ${charged.length} 个带电粒子，多粒子干扰不属于单粒子螺旋线切片` : '缺少带电粒子');
  if (magnetic.length !== 1) issues.push(magnetic.length ? `存在 ${magnetic.length} 个${enabledOnly ? '启用' : ''}磁场区域，不能保证单一匀强 B` : '缺少匀强磁场区域');
  if (electric.length) issues.push(`存在${enabledOnly ? '启用' : ''}电场区域：这会改变速率/引导中心，不是纯磁螺旋线`);
  if (otherDynamic.length) issues.push('存在额外无电荷动态体，场景不是单粒子纯电磁切片');
  if (constrained.length) issues.push('存在绳/杆/弹簧/铰链等机械约束，不是自由带电粒子');
  const particle = charged[0] || null;
  const mag = magnetic[0] || null;
  let layout = null;
  if (particle && mag) {
    const Bv = vec3(mag.params?.vector) || [0, 0, 0];
    const Bmag = norm(Bv);
    const bHat = unit(Bv);
    const q = Number(particle.physics?.charge?.q);
    const qm = Number(particle.physics?.charge?.mass ?? particle.physics?.mass);
    const v0 = vec3(particle.physics?.linvel) || [0, 0, 0];
    const pos0 = vec3(particle.transform?.pos) || [0, 0, 0];
    const vPar = bHat ? dot(v0, bHat) : 0;
    const vPerpVec = bHat ? sub(v0, mul(bHat, vPar)) : [0, 0, 0];
    const vPerp = norm(vPerpVec);
    const box = fieldBox(mag);
    const detectors = ents.filter((e) => e.type === 'detector');
    const endScreens = detectors.filter((e) => e.params?.enabled !== false);
    if (!fieldEnabled(mag)) issues.push('匀强磁场被关闭：洛伦兹回转不存在，轨迹退化为直线');
    if (!(Bmag > EPS) || !bHat) issues.push('磁场向量为零：没有回旋平面/螺旋轴');
    if (!box) issues.push('磁场盒边界非法');
    else if (!pointInFieldBox(box, pos0, 1e-8)) issues.push('粒子初始位置不在匀强磁场盒内，不能把整段轨迹当匀强螺旋');
    if (!(Math.abs(q) > EPS) || !(qm > EPS)) issues.push('粒子电荷/质量非法');
    if (!(vPerp > 1e-6)) issues.push('初速度垂直分量为零：只有沿 B 直线，没有回旋');
    layout = {
      particle, magnetic: mag, detectors, endScreen: endScreens[0] || null,
      q, mass: qm, B: Bv, Bmag, bHat: bHat || [0, 0, 0], v0, pos0,
      vParallel: vPar, vPerp, speed0: norm(v0), fieldBox: box,
      marked: helicalSceneMarked(doc),
    };
  }
  return { layout, issues, charged, magnetic, electric };
}
export function findHelicalLayout(doc, opts = {}) {
  return assessHelicalLayout(doc, opts).layout;
}
export function isHelicalCandidate(doc) {
  if (!doc) return false;
  // 预置/派生文档显式标记后，即使被负向改坏（关 B、v∥=0、多粒子干扰）
  // 也必须保持 helical 族属，让解释器给本族 supported:false，而不是改判成别的题。
  if (helicalSceneMarked(doc)) return true;
  const a = assessHelicalLayout(doc, { enabledOnly: true });
  // 未标记场景只在结构严格纯净时自动识别；有启用电场/多粒子/约束干扰时
  // layout 仍可用于诊断，但绝不能劫持速度选择器/质谱/混合机械场景。
  return !!(a.layout && a.issues.length === 0 && Math.abs(a.layout.vParallel) > 1e-6);
}

export function helicalTheory(layout) {
  if (!layout || !(layout.Bmag > EPS) || !(Math.abs(layout.q) > EPS) || !(layout.mass > EPS)) return null;
  const omegaMag = Math.abs(layout.q) * layout.Bmag / layout.mass;
  // 在由 bHat 定向的右手垂直基中，正电荷相对 +bHat 反向旋转。
  const omegaSigned = -Math.sign(layout.q) * omegaMag;
  const period = 2 * Math.PI / omegaMag;
  const radius = layout.mass * layout.vPerp / (Math.abs(layout.q) * layout.Bmag);
  const pitch = layout.vParallel * period;
  return {
    omegaMag, omegaSigned, period, radius, pitch,
    vParallel: layout.vParallel, vPerp: layout.vPerp, speed: layout.speed0,
    handedness: Math.sign(omegaSigned) || 0,
  };
}

// 过原点平移后的 Kasa 圆拟合：x²+y²+Dx+Ey+F=0。
function fitCircle2D(points) {
  const n = points.length;
  if (n < 12) return null;
  let mx = 0, my = 0;
  for (const p of points) { mx += p[0]; my += p[1]; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0, syy = 0, sxz = 0, syz = 0;
  for (const p of points) {
    const x = p[0] - mx, y = p[1] - my;
    const z = x * x + y * y;
    sxx += x * x; sxy += x * y; syy += y * y;
    sxz += x * z; syz += y * z;
  }
  const det = sxx * syy - sxy * sxy;
  const scale = Math.max(sxx, syy, 1e-9);
  if (!(Math.abs(det) > scale * scale * 1e-10)) return null;
  const D = (-sxz * syy + sxy * syz) / det;
  const E = (-sxx * syz + sxz * sxy) / det;
  const cx = mx - D / 2, cy = my - E / 2;
  const radii = points.map((p) => Math.hypot(p[0] - cx, p[1] - cy));
  const rMed = median(radii);
  if (!(rMed > 1e-8)) return null;
  const meanR2 = radii.reduce((a, r) => a + r * r, 0) / radii.length;
  const varR = radii.reduce((a, r) => a + (r - rMed) * (r - rMed), 0) / radii.length;
  return { center: [cx, cy], radius: rMed, radialRmsRel: Math.sqrt(Math.max(0, varR)) / rMed, meanRadius: Math.sqrt(meanR2) };
}

function helicalBasis(bHat) {
  const ref = Math.abs(bHat[0]) < 0.85 ? [1, 0, 0] : [0, 0, 1];
  const e1 = unit(cross(bHat, ref));
  const e2 = unit(cross(bHat, e1));
  return { e1, e2, b: bHat };
}

function finiteRows(series) {
  return (series || []).filter((r) => r && Number.isFinite(Number(r.t))
    && Array.isArray(r.pos) && r.pos.length >= 3 && r.pos.every((x) => Number.isFinite(Number(x)))
    && Array.isArray(r.vel) && r.vel.length >= 3 && r.vel.every((x) => Number.isFinite(Number(x))))
    .map((r) => ({ t: Number(r.t), pos: r.pos.map(Number), vel: r.vel.map(Number), speed: Number.isFinite(Number(r.speed)) ? Number(r.speed) : norm(r.vel) }))
    .sort((a, b) => a.t - b.t);
}

/**
 * 从录制轨迹独立测量螺旋参数。measurementIssues 不足/破坏必须让 explain unsupported，
 * 不允许用理论值补洞。degeneratePlanar=true 只表示 v∥≈0 的几何退化为平面圆。
 */
export function measureHelicalSeries(series, layout) {
  const out = {
    measuredPeriod: null, measuredOmega: null, measuredRadius: null, measuredPitch: null,
    measuredParallelSpeed: null, measuredSpeedMean: null, speedDriftRel: null,
    handednessMeasured: 0, turns: 0, duration: 0, sampleCount: 0,
    center: null, centerDriftRel: null, axialRmsRel: null, radialRmsRel: null,
    degeneratePlanar: false, measurementIssues: [], samplesInFieldRel: 1,
  };
  if (!layout || !layout.bHat || !(layout.Bmag > EPS)) {
    out.measurementIssues.push('缺少有效匀强磁场结构，无法定义螺旋轴');
    return out;
  }
  const rowsAll = finiteRows(series);
  if (rowsAll.length < 30) {
    out.measurementIssues.push('螺旋线解释需要运行录制粒子轨迹/速度序列');
    return out;
  }
  // 探测屏吸收后速度归零的尾帧不是回旋运动；用前段速率中位数识别并裁掉。
  const earlySpeeds = rowsAll.slice(0, Math.min(rowsAll.length, 30)).map((r) => r.speed).filter((x) => x > 1e-8);
  const activeSpeed = median(earlySpeeds) || 0;
  let cut = rowsAll.length;
  if (activeSpeed > 1e-8) {
    for (let i = 3; i < rowsAll.length; i++) {
      if (rowsAll[i].speed < activeSpeed * 0.12 && rowsAll[i - 1].speed < activeSpeed * 0.2) { cut = i - 1; break; }
    }
  }
  const rows = rowsAll.slice(0, Math.max(0, cut));
  if (rows.length < 30) {
    out.measurementIssues.push('探测器吸收前有效螺旋样本不足');
    return out;
  }
  const th = helicalTheory(layout);
  const t0 = rows[0].t;
  const ts = rows.map((r) => r.t - t0);
  const duration = ts[ts.length - 1] - ts[0];
  out.duration = duration;
  out.sampleCount = rows.length;
  if (!(duration > 0.35)) out.measurementIssues.push('有效录制时长太短，不能展开螺旋相位');
  if (th && duration < th.period * 1.65) out.measurementIssues.push('有效录制不足约两个回旋周期，周期/螺距测量不可靠');
  const inField = rows.filter((r) => pointInFieldBox(layout.fieldBox, r.pos, 2e-3)).length;
  out.samplesInFieldRel = inField / rows.length;
  if (out.samplesInFieldRel < 0.985) out.measurementIssues.push('轨迹明显离开匀强磁场盒，不能按单一匀强螺旋解释');

  const basis = helicalBasis(layout.bHat);
  const uv = rows.map((r) => [dot(r.pos, basis.e1), dot(r.pos, basis.e2)]);
  const fit = fitCircle2D(uv);
  if (!fit) {
    out.measurementIssues.push('垂直磁场平面的轨迹不能拟合成圆：不是纯磁螺旋/平面圆');
    return out;
  }
  out.center = fit.center;
  out.measuredRadius = fit.radius;
  out.radialRmsRel = fit.radialRmsRel;
  if (!(fit.radialRmsRel < 0.025)) out.measurementIssues.push(`垂直平面径向散布 ${(fit.radialRmsRel * 100).toFixed(2)}% 过大，圆拟合不可靠`);

  // 相位展开：atan2 的 ±π 跳变按最小角差接续；斜率即几何测得角速度（带手性符号）。
  const phis = [];
  let prevRaw = null, acc = 0;
  for (const p of uv) {
    const raw = Math.atan2(p[1] - fit.center[1], p[0] - fit.center[0]);
    if (prevRaw != null) {
      let d = raw - prevRaw;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      acc += d;
    }
    phis.push(acc);
    prevRaw = raw;
  }
  const preg = linreg(ts, phis);
  if (!preg || !(Math.abs(preg.slope) > 1e-8)) {
    out.measurementIssues.push('回旋相位斜率无法拟合');
    return out;
  }
  out.measuredOmega = preg.slope;
  out.measuredPeriod = 2 * Math.PI / Math.abs(preg.slope);
  out.handednessMeasured = Math.sign(preg.slope) || 0;
  out.turns = Math.abs(phis[phis.length - 1] - phis[0]) / (2 * Math.PI);
  if (!(out.turns >= 1.55)) out.measurementIssues.push(`相位展开只有 ${out.turns.toFixed(2)} 圈，周期测量不足`);

  // ∥B 位移独立回归：v∥ 与螺距不由理论式代入。
  const ss = rows.map((r) => dot(r.pos, basis.b));
  const sreg = linreg(ts, ss);
  if (!sreg) {
    out.measurementIssues.push('平行磁场位移无法线性拟合');
    return out;
  }
  out.measuredParallelSpeed = sreg.slope;
  out.measuredPitch = sreg.slope * out.measuredPeriod;
  const sScale = Math.max(Math.abs(sreg.slope) * out.measuredPeriod, layout.vPerp * out.measuredPeriod, 0.05);
  out.axialRmsRel = sreg.rms / sScale;
  if (!(out.axialRmsRel < 0.025)) out.measurementIssues.push(`平行位移偏离匀速直线拟合 ${(out.axialRmsRel * 100).toFixed(2)}%，引导中心轴向前提不成立`);
  out.degeneratePlanar = Math.abs(layout.vParallel) <= Math.max(1e-5, layout.speed0 * 1e-4);

  const speeds = rows.map((r) => r.speed);
  const spMean = speeds.reduce((a, x) => a + x, 0) / speeds.length;
  const spMin = Math.min(...speeds), spMax = Math.max(...speeds);
  out.measuredSpeedMean = spMean;
  out.speedDriftRel = spMean > EPS ? (spMax - spMin) / spMean : null;
  if (!(out.speedDriftRel != null && out.speedDriftRel < 0.015)) out.measurementIssues.push(`纯磁场中速率漂移 ${(100 * (out.speedDriftRel || 0)).toFixed(2)}% 过大，存在做功或数值失真`);

  // 前后半程分别圆拟合：引导中心横向应近似不动；这是几何测量，不是理论代入。
  const mid = Math.floor(rows.length / 2);
  const fitA = fitCircle2D(uv.slice(0, mid));
  const fitB = fitCircle2D(uv.slice(mid));
  if (fitA && fitB) {
    out.centerDriftRel = Math.hypot(fitB.center[0] - fitA.center[0], fitB.center[1] - fitA.center[1]) / Math.max(fit.radius, 1e-8);
    if (!(out.centerDriftRel < 0.10)) out.measurementIssues.push(`引导中心横向漂移达半径 ${(out.centerDriftRel * 100).toFixed(1)}%，不是单一匀速螺旋`);
  }
  return out;
}

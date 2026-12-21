// em-exb-drift.js — O-007 E×B 交叉电磁场漂移实验纯函数层。
// 铁律：测量链只消费位置时间序列（及同源的瞬时速度读数做速度变化证据）；
// E、B、q、m 只用于 supported/layout 与理论对照，绝不把 vE=E×B/B² 写进“实测”。

const EPS = 1e-12;

export function vec3(v) { return [Number(v?.[0]) || 0, Number(v?.[1]) || 0, Number(v?.[2]) || 0]; }
export function norm3(v) { return Math.hypot(v[0], v[1], v[2]); }
export function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }

export function fieldBoxOf(field) {
  const b = field?.params?.bounds;
  const c = Array.isArray(b?.center) ? b.center.map(Number) : (field?.transform?.pos || [0, 0, 0]).map(Number);
  const h = Array.isArray(b?.halfExtents) ? b.halfExtents.map(Number) : [Infinity, Infinity, Infinity];
  return { center: c, half: h, min: c.map((x, i) => x - h[i]), max: c.map((x, i) => x + h[i]) };
}
function pointInBox(p, box, margin = 0) {
  return p.every((x, i) => x >= box.min[i] - margin && x <= box.max[i] + margin);
}
function boxesPositiveOverlap(a, b) {
  const mins = [], maxs = [];
  for (let i = 0; i < 3; i++) {
    mins.push(Math.max(a.min[i], b.min[i]));
    maxs.push(Math.min(a.max[i], b.max[i]));
    if (!(maxs[i] - mins[i] > 1e-8)) return null;
  }
  return { min: mins, max: maxs };
}
function boxesAlmostSame(a, b, tol = 1e-5) {
  for (let i = 0; i < 3; i++) {
    if (Math.abs(a.min[i] - b.min[i]) > tol || Math.abs(a.max[i] - b.max[i]) > tol) return false;
  }
  return true;
}
export function chargedParticlesOf(doc) {
  return (doc?.entities || []).filter((e) => e.physics?.body === 'dynamic'
    && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
}
function isStaticField(f) {
  return f && !f.params?.time;
}
function fieldEnabled(f) {
  return !!f && f.params?.enabled !== false && norm3(vec3(f.params?.vector)) > 1e-10;
}

/**
 * 识别 E×B 漂移切片。默认只要一个静态匀强 E、一个静态匀强 B、>=3 个带电 Boris 粒子。
 * canonical 用 meta/tags/name 标记；负向关场后仍能通过 enabledOnly:false 找回结构。
 */
export function assessExbDriftLayout(doc, opts = {}) {
  const enabledOnly = opts.enabledOnly !== false;
  const ents = (doc?.entities || []).filter((e) => e && e.visible !== false);
  const eAll = ents.filter((e) => e.type === 'field' && e.params?.field === 'electric');
  const bAll = ents.filter((e) => e.type === 'field' && e.params?.field === 'magnetic');
  const pickFields = (rows) => rows.filter((f) => isStaticField(f) && (!enabledOnly || fieldEnabled(f)));
  const efs = pickFields(eAll);
  const bfs = pickFields(bAll);
  const particles = chargedParticlesOf({ entities: ents }).filter((p) => p.params?.detector !== true);
  const issues = [];
  const layout = {
    electric: efs[0] || null,
    magnetic: bfs[0] || null,
    particles,
    E: [0, 0, 0], B: [0, 0, 0], Emag: 0, Bmag: 0,
    eHat: [1, 0, 0], bHat: [0, 0, 1],
    overlapBox: null, sameBox: false,
    degenerateStraight: false,
    qSigns: [], qmRatios: [], periodsTheory: [],
    issues,
  };
  if (!layout.electric || !layout.magnetic) {
    issues.push('缺少一个静态匀强电场或一个静态匀强磁场');
    return { layout: null, issues, candidates: { electric: efs, magnetic: bfs, particles } };
  }
  if (efs.length !== 1 || bfs.length !== 1) issues.push('存在多个同种静态场，叠加/多区干扰不属于本切片');
  if (eAll.some((f) => f.params?.time) || bAll.some((f) => f.params?.time)) issues.push('时间调制场不属于静态 E×B 漂移切片');
  if (particles.length < 3) issues.push('同场对照粒子少于 3 组，无法独立证明漂移与 q/m/符号无关');
  layout.E = vec3(layout.electric.params.vector);
  layout.B = vec3(layout.magnetic.params.vector);
  layout.Emag = norm3(layout.E);
  layout.Bmag = norm3(layout.B);
  if (!(layout.Emag > 1e-9) || !(layout.Bmag > 1e-9)) issues.push('E 或 B 为零，E×B 漂移没有定义');
  layout.eHat = scale3(layout.E, 1 / Math.max(layout.Emag, EPS));
  layout.bHat = scale3(layout.B, 1 / Math.max(layout.Bmag, EPS));
  const ebdot = dot3(layout.E, layout.B);
  if (!(layout.Emag > 1e-9 && layout.Bmag > 1e-9 && Math.abs(ebdot) <= 1e-5 * layout.Emag * layout.Bmag)) {
    issues.push('E 与 B 不垂直，纵向外加电场会改变平行能量，不属于纯 E×B 漂移切片');
  }
  const eb = fieldBoxOf(layout.electric);
  const bb = fieldBoxOf(layout.magnetic);
  layout.overlapBox = boxesPositiveOverlap(eb, bb);
  layout.sameBox = boxesAlmostSame(eb, bb, 1e-4);
  if (!layout.overlapBox) issues.push('E/B 场盒无正体积交叠');
  for (const p of particles) {
    const q = Number(p.physics?.charge?.q) || 0;
    const m = Number(p.physics?.charge?.mass ?? p.physics?.mass) || 0;
    if (!(m > 0)) issues.push(`${p.name || p.id} 缺少正的 charge.mass`);
    if (p.physics?.integrator?.kind !== 'boris') issues.push(`${p.name || p.id} 未声明 Boris 积分器`);
    if ((p.physics?.gravityScale ?? 1) !== 0) issues.push(`${p.name || p.id} 重力未关闭，外力干扰漂移测量`);
    const v0 = vec3(p.physics?.linvel);
    if (layout.overlapBox && !pointInBox(p.transform?.pos || [0, 0, 0], layout.overlapBox, 0.05)) issues.push(`${p.name || p.id} 初始不在 E/B 交叠场盒内`);
    if (layout.Bmag > 1e-9) {
      const vpar = dot3(v0, layout.bHat);
      if (Math.abs(vpar) > Math.max(1e-5, norm3(v0) * 1e-4)) issues.push(`${p.name || p.id} 含平行 B 初速分量；本切片只解释纯 E×B 漂移`);
    }
  }
  if (particles.length >= 3) {
    const v0 = vec3(particles[0].physics?.linvel);
    const differing = particles.filter((p) => norm3(sub3(vec3(p.physics?.linvel), v0)) > Math.max(1e-5, norm3(v0) * 2e-3));
    if (differing.length) issues.push('三组初速不一致，不能把差异归因于 q/m/符号；同场对照被混杂');
    layout.qSigns = particles.map((p) => Math.sign(p.physics.charge.q));
    layout.qmRatios = particles.map((p) => Math.abs(p.physics.charge.q) / Number(p.physics.charge.mass ?? p.physics.mass));
    layout.hasNegative = layout.qSigns.some((s) => s < 0);
    layout.hasPositive = layout.qSigns.some((s) => s > 0);
    const qmMin = Math.min(...layout.qmRatios), qmMax = Math.max(...layout.qmRatios);
    layout.qmDiverse = qmMin > 0 && qmMax / qmMin >= 1.5;
    const th = exbDriftTheory(layout);
    layout.degenerateStraight = particles.every((p) => norm3(sub3(vec3(p.physics?.linvel), th.driftVelocity)) <= Math.max(1e-4, th.driftSpeed * 0.01));
    layout.periodsTheory = th.particles.map((x) => x.period);
  }
  const supported = issues.length === 0;
  return { layout: supported ? layout : (opts.returnPartial ? layout : null), issues, candidates: { electric: efs, magnetic: bfs, particles } };
}

export function exbDriftTheory(layout) {
  const E = vec3(layout?.E ?? layout?.electric?.params?.vector);
  const B = vec3(layout?.B ?? layout?.magnetic?.params?.vector);
  const B2 = dot3(B, B);
  const driftVelocity = B2 > EPS ? scale3(cross3(E, B), 1 / B2) : [0, 0, 0];
  const particles = (layout?.particles || []).map((p) => {
    const q = Number(p.physics?.charge?.q) || 0;
    const m = Number(p.physics?.charge?.mass ?? p.physics?.mass) || 0;
    const omegaMag = m > 0 ? Math.abs(q) * norm3(B) / m : 0;
    const period = omegaMag > EPS ? 2 * Math.PI / omegaMag : Infinity;
    const v0 = vec3(p.physics?.linvel);
    const mismatch = sub3(v0, driftVelocity);
    const radius = omegaMag > EPS ? norm3(mismatch) / omegaMag : 0;
    return {
      id: p.id, name: p.name || p.id, q, mass: m, qOverM: m > 0 ? q / m : 0,
      omegaMag, omegaSigned: m > 0 ? q * norm3(B) / m : 0,
      period, radiusTheory: radius, v0, mismatch,
    };
  });
  return { E, B, Emag: norm3(E), Bmag: norm3(B), driftVelocity, driftSpeed: norm3(driftVelocity), particles };
}

// ---------- 独立测量：线性最小二乘 + 相位展开/频率扫描 ----------
function linreg(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return { slope: 0, intercept: ys[0] || 0, r2: 0 };
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; syy += ys[i] * ys[i]; }
  const den = n * sxx - sx * sx;
  const slope = Math.abs(den) < EPS ? 0 : (n * sxy - sx * sy) / den;
  const intercept = (sy - slope * sx) / n;
  const ssTot = syy - sy * sy / n;
  const ssRes = Math.max(0, ssTot - slope * (n * sxy - sx * sy) / Math.max(n, 1));
  return { slope, intercept, r2: ssTot > EPS ? Math.max(0, 1 - ssRes / ssTot) : 1 };
}

function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-13) return null;
    if (piv !== col) [M[piv], M[col]] = [M[col], M[piv]];
    const inv = 1 / M[col][col];
    for (let j = col; j <= n; j++) M[col][j] *= inv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

// x ≈ c0 + c1*t + c2*cos(ωt) + c3*sin(ωt)，返回系数与残差平方和。
function fitTrendHarmonic(ts, xs, omega) {
  const n = ts.length;
  const G = Array.from({ length: 4 }, () => Array(4).fill(0));
  const rhs = Array(4).fill(0);
  for (let i = 0; i < n; i++) {
    const row = [1, ts[i], Math.cos(omega * ts[i]), Math.sin(omega * ts[i])];
    for (let a = 0; a < 4; a++) {
      rhs[a] += row[a] * xs[i];
      for (let b = 0; b < 4; b++) G[a][b] += row[a] * row[b];
    }
  }
  const c = solveLinearSystem(G, rhs);
  if (!c) return null;
  let rss = 0;
  for (let i = 0; i < n; i++) {
    const y = c[0] + c[1] * ts[i] + c[2] * Math.cos(omega * ts[i]) + c[3] * Math.sin(omega * ts[i]);
    rss += (xs[i] - y) ** 2;
  }
  return { coeff: c, rss, rms: Math.sqrt(rss / Math.max(1, n)) };
}

// 先做线性去趋势，圆拟合残差，相位展开斜率得到回旋角频率的独立初值。
function fitCircle2D(rows) {
  // Kasa least squares: u²+v² + a u + b v + c = 0
  let su = 0, sv = 0, suu = 0, svv = 0, suv = 0, sz = 0, suz = 0, svz = 0;
  for (const [u, v] of rows) {
    const z = u * u + v * v;
    su += u; sv += v; suu += u * u; svv += v * v; suv += u * v; sz += z; suz += u * z; svz += v * z;
  }
  const n = rows.length;
  const A = [[suu, suv, su], [suv, svv, sv], [su, sv, n]];
  const sol = solveLinearSystem(A, [-suz, -svz, -sz]);
  if (!sol) return null;
  const [a, b, c] = sol;
  const center = [-a / 2, -b / 2];
  const r2 = center[0] ** 2 + center[1] ** 2 - c;
  if (!(r2 > 0)) return null;
  return { center, radius: Math.sqrt(r2) };
}

function estimateOmegaFromPositions(ts, us, vs) {
  const ru = linreg(ts, us), rv = linreg(ts, vs);
  const du = us.map((x, i) => x - (ru.intercept + ru.slope * ts[i]));
  const dv = vs.map((x, i) => x - (rv.intercept + rv.slope * ts[i]));
  const circ = fitCircle2D(du.map((u, i) => [u, dv[i]]));
  if (!circ) return { omega: 0, circle: null, phaseSlope: 0 };
  const ph = [];
  for (let i = 0; i < ts.length; i++) {
    const raw = Math.atan2(dv[i] - circ.center[1], du[i] - circ.center[0]);
    if (i) {
      const twoPi = 2 * Math.PI;
      let d = raw - ph[i - 1];
      while (d > Math.PI) d -= twoPi;
      while (d < -Math.PI) d += twoPi;
      ph.push(ph[i - 1] + d);
    } else ph.push(raw);
  }
  const reg = linreg(ts, ph);
  return { omega: reg.slope, circle: circ, phaseSlope: reg.slope, phaseR2: reg.r2 };
}

function normalizeRows(series, times = null, fallbackDt = 1 / 60) {
  const rows = [];
  for (let i = 0; i < (series?.length || 0); i++) {
    const s = series[i];
    const pos = Array.isArray(s) ? [s[0], s[1], s[2]] : (Array.isArray(s?.pos) ? [...s.pos] : null);
    if (!pos || pos.some((x) => !Number.isFinite(x))) continue;
    rows.push({
      t: Number.isFinite(s?.t) ? s.t : (Array.isArray(times) && Number.isFinite(times[i]) ? times[i] : i * fallbackDt),
      pos,
      vel: Array.isArray(s?.vel) ? [...s.vel] : null,
      speed: Number.isFinite(s?.speed) ? s.speed : (Number.isFinite(s?.[3]) ? s[3] : null),
      workElectric: Number.isFinite(s?.workElectric) ? s.workElectric : null,
    });
  }
  rows.sort((a, b) => a.t - b.t);
  const t0 = rows[0]?.t || 0;
  for (const r of rows) r.t -= t0;
  return rows;
}

/**
 * 对单粒子位置序列独立测量 E×B 漂移。
 * series 可为 explain recording rows 或 runtime.trails 四元组；times 为可选并行时间戳。
 * 返回 measured/theory 严格分离：theory 只是调用方传入 layout 后派生的对照。
 */
export function measureExbDriftSeries(series, layout, opts = {}) {
  const rawLen = series?.length || 0;
  const times = Array.isArray(opts.times) ? opts.times : null;
  const externalTimeOk = !!(times && rawLen > 0 && times.length >= rawLen
    && times.slice(0, rawLen).every((x) => Number.isFinite(x)));
  const inlineTimeOk = !!(rawLen > 0 && series.every((s) => !Array.isArray(s) && Number.isFinite(s?.t)));
  const explicitDtOk = Number.isFinite(opts.dt) && opts.dt > 0;
  const timeSourceOk = externalTimeOk || inlineTimeOk || explicitDtOk;
  const rows0 = normalizeRows(series, times, explicitDtOk ? opts.dt : NaN);
  const issues = [];
  if (!layout) return { supported: false, issues: ['无 E×B layout'], rows: rows0 };
  const theory0 = exbDriftTheory(layout);
  const pTheory0 = theory0.particles.find((p) => p.id === opts.particleId) || theory0.particles[0] || null;
  const timingFailure = (msg) => ({
    particleId: opts.particleId || null,
    supported: false,
    issues: [msg], rows: rows0, duration: 0,
    basis: { e1: [1, 0, 0], e2: [0, 1, 0], bHat: layout.bHat || [0, 0, 1] },
    measured: {
      driftVector: [0, 0, 0], driftSpeed: 0, driftDir: [0, 0, 0], driftDisplacement: [0, 0, 0], guideCenter: null, parallelDrift: 0,
      cyclotron: { omegaSigned: 0, omegaMag: 0, period: Infinity, radius: 0, cyclesMeasured: 0, handednessSign: 0, initialPhaseOmega: 0, residualRms: null, degenerate: false },
      speedMin: null, speedMax: null, speedMean: null, speedVariationPct: null, workElectricDelta: null,
    },
    theory: { driftVelocity: theory0.driftVelocity, driftSpeed: theory0.driftSpeed, particle: pTheory0 },
    comparison: { deviationVec: [0, 0, 0], deviationMag: 0, deviationPct: null, dirAngleDeg: null, periodDeviationPct: null, radiusDeviationPct: null },
  });
  if (rawLen > 0 && !timeSourceOk) {
    return timingFailure('位置序列缺少同步采样时间戳或显式采样间隔：拒绝按硬编码 dt 测量');
  }
  if (rows0.length > 1) {
    let positive = 0;
    for (let i = 1; i < rows0.length; i++) if (rows0[i].t > rows0[i - 1].t) positive++;
    if (positive / (rows0.length - 1) < 0.8) return timingFailure('采样时间戳缺失或非单调比例过高：测量时钟不可信');
  }
  const box = layout.overlapBox;
  let rows = rows0;
  if (box) {
    const inside = rows0.filter((r) => pointInBox(r.pos, box, 1e-8));
    if (inside.length >= Math.min(20, rows0.length)) rows = inside;
    else issues.push('大多数采样点不在 E/B 交叠盒内');
  }
  if (rows.length < 24) issues.push('位置序列太短，不能拟合回旋+漂移');
  const duration = rows.length ? rows[rows.length - 1].t - rows[0].t : 0;
  if (!(duration > 0.25)) issues.push('测量时长不足 0.25s');
  if (!rows.length) return { supported: false, issues, duration: 0 };

  const bHat = layout.bHat;
  // 稳定的垂直平面基。理论公式不进入测量；B 轴只用于选择坐标投影。
  const ref = Math.abs(bHat[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
  const e1raw = cross3(bHat, ref);
  const e1 = scale3(e1raw, 1 / Math.max(norm3(e1raw), EPS));
  const e2 = cross3(bHat, e1);
  const ts = rows.map((r) => r.t);
  const us = rows.map((r) => dot3(r.pos, e1));
  const vs = rows.map((r) => dot3(r.pos, e2));
  const ws = rows.map((r) => dot3(r.pos, bHat));

  const theory = exbDriftTheory(layout);
  const pTheory = theory.particles.find((p) => p.id === opts.particleId) || theory.particles[0] || null;
  const initialOmega = estimateOmegaFromPositions(ts, us, vs);
  let omega = initialOmega.omega;
  let radiusMeasured = 0;
  let harmonic = null;
  let degenerate = false;

  if (Math.abs(omega) > 1e-5 && initialOmega.circle?.radius > 1e-4) {
    // 以相位展开的实测频率为中心做窄带扫描；目标函数仍是位置谐波残差。
    // 不用理论频率代入，理论只参与最终 pass/fail 对照。
    let best = null;
    const center = omega;
    for (let k = -30; k <= 30; k++) {
      const om = center * (1 + k * 0.0018);
      if (!(Math.abs(om) > 1e-7)) continue;
      const fu = fitTrendHarmonic(ts, us, om);
      const fv = fitTrendHarmonic(ts, vs, om);
      if (!fu || !fv) continue;
      const rss = fu.rss + fv.rss;
      if (!best || rss < best.rss) best = { omega: om, fu, fv, rss };
    }
    if (best) {
      omega = best.omega;
      const ru = Math.hypot(best.fu.coeff[2], best.fu.coeff[3]);
      const rv = Math.hypot(best.fv.coeff[2], best.fv.coeff[3]);
      radiusMeasured = (ru + rv) / 2;
      harmonic = { u: best.fu, v: best.fv };
    } else issues.push('回旋谐波拟合失败');
  } else {
    degenerate = true;
  }

  let driftPerp;
  let centerFit = null;
  if (harmonic) {
    driftPerp = add3(scale3(e1, harmonic.u.coeff[1]), scale3(e2, harmonic.v.coeff[1]));
    centerFit = {
      u: { intercept: harmonic.u.coeff[0], slope: harmonic.u.coeff[1] },
      v: { intercept: harmonic.v.coeff[0], slope: harmonic.v.coeff[1] },
    };
  } else {
    // v0≈vE 的退化特例：回旋幅值近零，位置回归本身就是引导中心直线测量。
    const ru = linreg(ts, us), rv = linreg(ts, vs);
    driftPerp = add3(scale3(e1, ru.slope), scale3(e2, rv.slope));
    centerFit = { u: ru, v: rv };
    radiusMeasured = initialOmega.circle?.radius || 0;
  }
  const rw = linreg(ts, ws);
  const driftParallel = scale3(bHat, rw.slope);
  const driftVector = add3(driftPerp, driftParallel);
  // 引导中心常数项是联合拟合的 c0（谐波项不归入它），不是理论 vE  replay；
  // 可视化层可用 start + measuredDrift*t 画同一条实测平均路径。
  const centerStart = add3(
    add3(scale3(e1, centerFit.u.intercept), scale3(e2, centerFit.v.intercept)),
    scale3(bHat, rw.intercept),
  );
  const driftSpeed = norm3(driftVector);
  const driftDisplacement = scale3(driftVector, duration);
  const driftDir = driftSpeed > EPS ? scale3(driftVector, 1 / driftSpeed) : [0, 0, 0];
  const period = Math.abs(omega) > 1e-8 ? 2 * Math.PI / Math.abs(omega) : Infinity;
  const cyclesMeasured = Number.isFinite(period) ? duration / period : 0;
  const speeds = rows.map((r) => r.speed).filter(Number.isFinite);
  const speedMin = speeds.length ? Math.min(...speeds) : null;
  const speedMax = speeds.length ? Math.max(...speeds) : null;
  const speedMean = speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : null;
  const works = rows.map((r) => r.workElectric).filter(Number.isFinite);
  const workDelta = works.length >= 2 ? works[works.length - 1] - works[0] : null;
  // 残差幅值（相对漂移位移）是回旋扰动仍保留在轨迹上的证据。
  const residualRms = harmonic ? Math.sqrt(((harmonic.u.rms ** 2) + (harmonic.v.rms ** 2)) / 2) : null;
  const fitDriftOk = driftSpeed > 1e-5 && (degenerate || (Number.isFinite(cyclesMeasured) && cyclesMeasured >= (opts.minCycles ?? 2.2)));
  if (!degenerate && !(Number.isFinite(cyclesMeasured) && cyclesMeasured >= (opts.minCycles ?? 2.2))) {
    issues.push(`实测窗口仅 ${cyclesMeasured.toFixed(2)} 个回旋周期，不足 ${(opts.minCycles ?? 2.2).toFixed(1)} 个`);
  }
  const deviationVec = sub3(driftVector, theory.driftVelocity);
  const deviationMag = norm3(deviationVec);
  const deviationPct = theory.driftSpeed > EPS ? 100 * deviationMag / theory.driftSpeed : null;
  const dot = driftSpeed > EPS && theory.driftSpeed > EPS ? dot3(driftVector, theory.driftVelocity) / (driftSpeed * theory.driftSpeed) : 0;
  const dirAngleDeg = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
  const periodDeviationPct = pTheory && Number.isFinite(period) && Number.isFinite(pTheory.period) && pTheory.period > 0
    ? 100 * Math.abs(period - pTheory.period) / pTheory.period : null;
  const radiusDeviationPct = pTheory && radiusMeasured > 1e-8 && pTheory.radiusTheory > 1e-8
    ? 100 * Math.abs(radiusMeasured - pTheory.radiusTheory) / pTheory.radiusTheory : null;

  return {
    particleId: opts.particleId || null,
    supported: issues.length === 0 && fitDriftOk,
    issues, rows, duration,
    basis: { e1, e2, bHat },
    measured: {
      driftVector, driftSpeed, driftDir, driftDisplacement,
      guideCenter: { start: centerStart, velocity: driftVector },
      parallelDrift: rw.slope,
      cyclotron: {
        omegaSigned: omega, omegaMag: Math.abs(omega), period, radius: radiusMeasured,
        cyclesMeasured, handednessSign: Math.sign(omega), initialPhaseOmega: initialOmega.omega,
        residualRms, degenerate,
      },
      speedMin, speedMax, speedMean,
      speedVariationPct: speedMean > EPS && speedMax != null && speedMin != null ? 100 * (speedMax - speedMin) / speedMean : null,
      workElectricDelta: workDelta,
    },
    theory: {
      driftVelocity: theory.driftVelocity, driftSpeed: theory.driftSpeed,
      particle: pTheory,
    },
    comparison: { deviationVec, deviationMag, deviationPct, dirAngleDeg, periodDeviationPct, radiusDeviationPct },
  };
}

/** 汇总三组以上同场粒子：漂移一致性、符号/荷质比对照与 pass/fail。 */
export function assessExbDriftMeasurements(perParticle, layout, opts = {}) {
  const theory = exbDriftTheory(layout);
  const rows = perParticle.filter(Boolean);
  const meas = rows.map((r) => r.measured);
  const issues = rows.flatMap((r) => (r.issues || []).map((x) => `${r.particleId || '粒子'}: ${x}`));
  if (rows.length < 3) issues.push('有效测量少于三组');
  const driftTol = opts.driftTol ?? 0.04;
  const angleTol = opts.angleTolDeg ?? 4;
  const vecTol = opts.vectorTol ?? Math.max(1e-4, theory.driftSpeed * driftTol);
  const ref = rows[0]?.measured?.driftVector || [0, 0, 0];
  let maxPairwiseDeviation = 0;
  let maxPairwiseAngle = 0;
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const dv = sub3(rows[i].measured.driftVector, rows[j].measured.driftVector);
      maxPairwiseDeviation = Math.max(maxPairwiseDeviation, norm3(dv));
      const ai = rows[i].measured.driftSpeed, aj = rows[j].measured.driftSpeed;
      if (ai > EPS && aj > EPS) {
        const c = Math.max(-1, Math.min(1, dot3(rows[i].measured.driftVector, rows[j].measured.driftVector) / (ai * aj)));
        maxPairwiseAngle = Math.max(maxPairwiseAngle, Math.acos(c) * 180 / Math.PI);
      }
    }
  }
  const meanDeviationPct = rows.length ? rows.reduce((a, r) => a + (r.comparison.deviationPct ?? Infinity), 0) / rows.length : Infinity;
  const maxTheoryDeviationPct = rows.length ? Math.max(...rows.map((r) => r.comparison.deviationPct ?? Infinity)) : Infinity;
  const maxDirAngleDeg = rows.length ? Math.max(...rows.map((r) => r.comparison.dirAngleDeg ?? Infinity)) : Infinity;
  const passDrift = rows.length >= 3
    && maxPairwiseDeviation <= vecTol * 2
    && maxPairwiseAngle <= angleTol
    && maxTheoryDeviationPct <= 100 * driftTol
    && maxDirAngleDeg <= angleTol;
  const neg = rows.filter((r) => {
    const p = layout.particles.find((x) => x.id === r.particleId);
    return (p?.physics?.charge?.q || 0) < 0;
  });
  const pos = rows.filter((r) => {
    const p = layout.particles.find((x) => x.id === r.particleId);
    return (p?.physics?.charge?.q || 0) > 0;
  });
  const chiralityOpposite = !!(neg.length && pos.length)
    && neg.every((n) => pos.every((p) => Math.sign(n.measured.cyclotron.omegaSigned) !== Math.sign(p.measured.cyclotron.omegaSigned)));
  const qmRows = rows.map((r) => {
    const p = layout.particles.find((x) => x.id === r.particleId);
    const qm = p ? Math.abs(p.physics.charge.q) / Number(p.physics.charge.mass ?? p.physics.mass) : 0;
    return { r, qm, period: r.measured.cyclotron.period, radius: r.measured.cyclotron.radius };
  }).filter((x) => x.qm > 0 && Number.isFinite(x.period));
  let qmFrequencyContrast = false;
  if (qmRows.length >= 2) {
    const sorted = qmRows.slice().sort((a, b) => a.qm - b.qm);
    const lo = sorted[0], hi = sorted[sorted.length - 1];
    qmFrequencyContrast = hi.qm / lo.qm >= 1.5
      && lo.period / hi.period > 1.35
      && lo.radius / Math.max(hi.radius, 1e-9) > 1.35;
  }
  const speedVaries = rows.every((r) => (r.measured.speedVariationPct ?? 0) > 2);
  const degenerateStraight = rows.some((r) => r.measured.cyclotron.degenerate);
  const allSupported = rows.every((r) => r.supported !== false);
  const pass = allSupported && passDrift && (degenerateStraight || (chiralityOpposite && qmFrequencyContrast)) && (degenerateStraight || speedVaries);
  return {
    rows, issues, theory,
    pass,
    passDrift,
    chiralityOpposite,
    qmFrequencyContrast,
    speedVaries,
    degenerateStraight,
    maxPairwiseDeviation,
    maxPairwiseAngle,
    meanDeviationPct,
    maxTheoryDeviationPct,
    maxDirAngleDeg,
    cyclesMeasured: rows.map((r) => r.measured.cyclotron.cyclesMeasured),
    referenceDriftVector: ref,
  };
}

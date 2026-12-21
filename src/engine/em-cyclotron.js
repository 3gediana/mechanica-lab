// em-cyclotron.js — 回旋加速器芯模型的结构识别与轨迹测量纯函数。
// 只消费 registry 冻结的 field/charge/integrator 事实源；解释器不在此处发明第二套
// 场 schema，也不接受脚本动画量。测量输入必须是 runtime recording series 或等价
// {t,pos,vel,speed} 采样序列。

import {
  fieldBox,
  boxesPositiveOverlap,
  chargedParticlesOf,
  pointInFieldBox,
} from './em-mass-spec.js';
import { validRuntimeTimeSpec, timeFieldScalar } from './em-time-field.js';

function dot(a, b) { return (a?.[0] || 0) * (b?.[0] || 0) + (a?.[1] || 0) * (b?.[1] || 0) + (a?.[2] || 0) * (b?.[2] || 0); }
function norm(a) { return Math.hypot(a?.[0] || 0, a?.[1] || 0, a?.[2] || 0); }
function sub(a, b) { return [(a?.[0] || 0) - (b?.[0] || 0), (a?.[1] || 0) - (b?.[1] || 0), (a?.[2] || 0) - (b?.[2] || 0)]; }
function dist(a, b) { return norm(sub(a, b)); }
function unit(a) {
  const n = norm(a);
  return n > 1e-12 ? [a[0] / n, a[1] / n, a[2] / n] : null;
}
function median(xs) {
  const a = (xs || []).filter((x) => Number.isFinite(x)).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function boxContainsBox(outerEnt, innerEnt, tol = 1e-9) {
  const A = fieldBox(outerEnt), B = fieldBox(innerEnt);
  for (let i = 0; i < 3; i++) {
    if (B.center[i] - B.half[i] < A.center[i] - A.half[i] - tol) return false;
    if (B.center[i] + B.half[i] > A.center[i] + A.half[i] + tol) return false;
  }
  return true;
}

// 回旋加速器芯结构：一个随时间调制的窄缝电场 + 一个包住窄缝的匀强磁场 + 带电粒子。
// enabledOnly=false 用于负向对照分类：关掉 E/B 后它仍是「被改坏的回旋加速器」，
// 绝不能掉回速度选择器解释器或假装是通用 E+B。
export function findCyclotronLayout(doc, { enabledOnly = false } = {}) {
  const ents = (doc && doc.entities) || [];
  const active = (e) => !enabledOnly || e.params?.enabled !== false;
  const efs = ents.filter((e) => e.type === 'field' && e.params?.field === 'electric' && active(e));
  const bfs = ents.filter((e) => e.type === 'field' && e.params?.field === 'magnetic' && active(e));
  const particles = chargedParticlesOf(doc);
  const timedE = efs.filter((e) => e.params?.time && typeof e.params.time === 'object');
  if (!efs.length || !bfs.length || !particles.length || !timedE.length) return null;

  let best = null;
  for (const ef of timedE) {
    for (const bf of bfs) {
      if (!boxesPositiveOverlap(ef, bf)) continue;
      const contains = boxContainsBox(bf, ef, 1e-7);
      const A = fieldBox(ef), B = fieldBox(bf);
      // 评分偏好：B 包 E、窄缝沿 E 方向占比小、两盒中心接近。
      const ratio = Math.max(...A.half.map((h, i) => h / Math.max(B.half[i], 1e-12)));
      const centerOff = dist(A.center, B.center);
      const score = (contains ? 0 : 10) + ratio + centerOff;
      if (!best || score < best.score) best = { electric: ef, magnetic: bf, contains, ratio, centerOff, score };
    }
  }
  if (!best) return null;

  const ev = best.electric.params.vector || [0, 0, 0];
  const bv = best.magnetic.params.vector || [0, 0, 0];
  const eDir = unit(ev);
  const bDir = unit(bv);
  const eGapAxis = eDir ? ev.map((x) => Math.abs(x)).indexOf(Math.max(...ev.map((x) => Math.abs(x)))) : -1;
  const eb = fieldBox(best.electric), bb = fieldBox(best.magnetic);
  const narrowRatio = eGapAxis >= 0 ? eb.half[eGapAxis] / Math.max(bb.half[eGapAxis], 1e-12) : Infinity;
  const parallel = eDir && bDir ? Math.abs(dot(eDir, bDir)) : 1;
  return {
    electric: best.electric,
    magnetic: best.magnetic,
    particles,
    electricCount: efs.length,
    magneticCount: bfs.length,
    timedElectricCount: timedE.length,
    magneticContainsGap: best.contains,
    narrowRatio,
    gapAxis: eGapAxis,
    eDir,
    bDir,
    eDotB: parallel,
    driveOmega: best.electric.params.time?.angularFrequency
      ?? (Number.isFinite(best.electric.params.time?.frequencyHz) ? 2 * Math.PI * best.electric.params.time.frequencyHz : null),
  };
}

// 结构级可解释性评估。返回 issues 而不是静默重排：任何一项不满足都在解释里
// 诚实 supported:false；编辑/负向变体也可用同一组事实说明坏在哪里。
export function assessCyclotronLayout(doc, { enabledOnly = true } = {}) {
  const layout = findCyclotronLayout(doc, { enabledOnly });
  if (!layout) return { layout: null, issues: ['没有找到「时间调制窄缝电场 + 包围窄缝的匀强磁场 + 带电粒子」的回旋加速器芯结构'] };
  const issues = [];
  const p = layout.particles[0];
  if (!layout.electric.params?.time || !validRuntimeTimeSpec(layout.electric.params.time)) issues.push('窄缝电场缺少合法 time 参数（waveform/frequency/phase/amplitude/direction）');
  if (layout.electricCount !== 1 || layout.timedElectricCount !== 1) issues.push('教学解释器当前只支持恰好一个时间调制窄缝电场；多余/静态电场会造成叠加歧义');
  if (layout.magneticCount !== 1) issues.push('教学解释器当前只支持恰好一个匀强磁场区域');
  if (layout.particles.length !== 1) issues.push('教学解释器当前只支持单粒子回旋加速器芯模型');
  if (!layout.magneticContainsGap) issues.push('磁场盒没有完全包住窄缝电场，D 内等磁面假设不成立');
  if (!(layout.narrowRatio > 0 && layout.narrowRatio < 0.18)) issues.push(`电场不是窄缝近似（窄向宽度/磁场宽度比=${Number.isFinite(layout.narrowRatio) ? layout.narrowRatio.toFixed(3) : 'NaN'}，要求<0.18）`);
  if (!(layout.eDotB < 0.12)) issues.push('窄缝电场方向必须位于垂直于 B 的回旋平面内');
  if (!layout.eDir || !layout.bDir) issues.push('E/B 峰值向量不能为零');
  if (p) {
    const q = p.physics?.charge?.q, m = p.physics?.charge?.mass;
    if (!(Number.isFinite(q) && Math.abs(q) > 0) || !(Number.isFinite(m) && m > 0)) issues.push('粒子缺少正质量与非零电荷');
    const kind = p.physics?.integrator?.kind || p.physics?.integrator;
    if (kind && kind !== 'boris') issues.push('带电粒子必须使用 Boris integrator，不能用刚体轨迹冒充');
    if (!pointInFieldBox(p.transform?.pos || [0, 0, 0], layout.magnetic, 1e-7)) issues.push('粒子初始位置不在匀强磁场盒内');
    if (!pointInFieldBox(p.transform?.pos || [0, 0, 0], layout.electric, 1e-7)) issues.push('粒子初始位置不在中心窄缝内（本教学模型从源头缝隙注入）');
    if (layout.bDir) {
      const v0 = p.physics?.linvel || [0, 0, 0];
      const vn = norm(v0);
      if (!(vn > 1e-8)) issues.push('粒子初速度为零，无法形成可测量的回旋轨道');
      else if (Math.abs(dot(v0, layout.bDir)) / Math.max(vn, 1e-12) > 0.12) issues.push('初速度必须基本垂直于 B，否则会出现螺旋出平面而非教学回旋');
    }
  }
  return { layout, issues };
}

function interpAtCross(a, b, ca, cb) {
  const u = Math.abs(cb - ca) > 1e-14 ? (0 - ca) / (cb - ca) : 0.5;
  const uu = Math.max(0, Math.min(1, u));
  const mixv = (x, y) => x + (y - x) * uu;
  const mixArr = (x, y) => [mixv(x[0], y[0]), mixv(x[1], y[1]), mixv(x[2], y[2])];
  return {
    t: mixv(a.t, b.t),
    pos: mixArr(a.pos, b.pos),
    vel: mixArr(a.vel, b.vel),
    speed: mixv(Number.isFinite(a.speed) ? a.speed : norm(a.vel), Number.isFinite(b.speed) ? b.speed : norm(b.vel)),
    workElectric: Number.isFinite(a.workElectric) && Number.isFinite(b.workElectric)
      ? mixv(a.workElectric, b.workElectric)
      : undefined,
  };
}

function _insideGapXZ(layout, p) {
  if (!layout?.electricCenter || !layout?.electricHalfExtents || !layout?.electricRot) return false;
  return pointInFieldBox(p, layout.electric, 1e-12);
}

function _electricVectorAt(layout, t) {
  const base = layout?.electric?.params?.vector || [0, 0, 0];
  const spec = layout?.electric?.params?.time;
  const w = spec ? timeFieldScalar(spec, t) : 1;
  return [base[0] * w, base[1] * w, base[2] * w];
}

// 能量账结算。优先直接使用 runtime 在 Boris 子步内累计的 workElectric（最严格真源）；
// 对没有该诊断的旧记录，用同一采样点在窄缝内的位移与真实 E(t) 补算，仍只统计电场做功。
export function computeCyclotronEnergyAccount(samples, layout) {
  const series = (samples || []).filter((r) => r && Array.isArray(r.pos) && Array.isArray(r.vel));
  const particle = layout?.particles?.[0] || layout?.particle;
  if (series.length < 2 || !particle) return null;
  const charge = Number(particle.physics?.charge?.q ?? particle.physics?.charge);
  const mass = Number(particle.physics?.charge?.mass ?? particle.physics?.mass);
  if (!(Math.abs(charge) > 0) || !(mass > 0)) return null;
  const first = series[0], last = series[series.length - 1];
  const speed0 = Number.isFinite(first.speed) ? first.speed : norm(first.vel), speed1 = Number.isFinite(last.speed) ? last.speed : norm(last.vel);
  if (!(speed0 > 0) || !(speed1 > 0)) return null;
  const kineticStart = 0.5 * mass * speed0 * speed0;
  const kineticEnd = 0.5 * mass * speed1 * speed1;
  const deltaKinetic = kineticEnd - kineticStart;
  let electricWork = NaN;
  let source = '';
  const w0 = Number(first.workElectric), w1 = Number(last.workElectric);
  if (!(Number.isFinite(w0) && Number.isFinite(w1))) return null;
  // 只接受 runtime 在 Boris 子步内累计的账本；用稀疏显示采样事后补积分会把离散化误差
  // 伪装成物理闭合，违背本切片的反伪造约束。
  electricWork = w1 - w0;
  source = 'boris-substep-ledger';
  const scale = Math.max(Math.abs(deltaKinetic), Math.abs(electricWork), kineticEnd, 1e-12);
  const unaccounted = deltaKinetic - electricWork;
  return {
    kineticStart, kineticEnd, deltaKinetic, electricWork, unaccounted,
    closureAbs: Math.abs(unaccounted),
    closureRel: Math.abs(unaccounted) / scale,
    workToDeltaKRatio: Math.abs(deltaKinetic) > 1e-12 ? electricWork / deltaKinetic : null,
    source,
  };
}

// 从真实采样序列测量：窄缝进出速度增益、垂直缝坐标过零半周期、相邻过零点直径半径。
// 输入必须是按时间升序的 [{t,pos,vel,speed}]；不能用预写理论数组替代。
export function measureCyclotronSeries(samples, layout) {
  const rows = (samples || [])
    .filter((r) => r && Number.isFinite(r.t) && Array.isArray(r.pos) && Array.isArray(r.vel))
    .map((r) => ({
      t: r.t,
      pos: r.pos.map(Number),
      vel: r.vel.map(Number),
      speed: Number.isFinite(r.speed) ? Number(r.speed) : norm(r.vel),
      workElectric: Number.isFinite(r.workElectric) ? Number(r.workElectric) : undefined,
    }))
    .filter((r) => r.pos.every(Number.isFinite) && r.vel.every(Number.isFinite) && Number.isFinite(r.speed))
    .sort((a, b) => a.t - b.t);
  const out = {
    sampleCount: rows.length,
    duration: rows.length > 1 ? rows[rows.length - 1].t - rows[0].t : 0,
    speedInitial: rows[0]?.speed ?? null,
    speedFinal: rows[rows.length - 1]?.speed ?? null,
    speedRatio: null,
    kineticEnergyRatio: null,
    gapCrossings: [],
    gapPositiveCount: 0,
    gapPositiveFraction: null,
    meanGapSpeedGain: null,
    totalGapSpeedGain: null,
    centerCrossings: [],
    halfTurnReadings: [],
    halfPeriods: [],
    measuredHalfPeriod: null,
    measuredFrequency: null,
    earlyHalfPeriod: null,
    lateHalfPeriod: null,
    halfPeriodDriftRel: null,
    radii: [],
    radiusInitial: null,
    radiusFinal: null,
    radiusRatio: null,
    measurementIssues: [],
  };
  if (!layout || rows.length < 12 || out.duration <= 0.2) {
    out.measurementIssues.push('轨迹采样不足，无法测量半周期/穿缝加速');
    return out;
  }
  out.speedRatio = out.speedFinal / Math.max(out.speedInitial, 1e-12);
  out.kineticEnergyRatio = out.speedRatio * out.speedRatio;
  const particle = layout?.particles?.[0] || layout?.particle;
  const mass = Number(particle?.physics?.charge?.mass ?? particle?.physics?.mass);
  const kineticOf = (speed) => Number.isFinite(mass) && mass > 0 ? 0.5 * mass * speed * speed : null;
  const packGap = (cur) => {
    const kineticIn = kineticOf(cur.start.speed);
    const kineticOut = kineticOf(cur.end.speed);
    const wIn = Number.isFinite(cur.start.workElectric) ? cur.start.workElectric : null;
    const wOut = Number.isFinite(cur.end.workElectric) ? cur.end.workElectric : null;
    return {
      tIn: cur.start.t,
      tOut: cur.end.t,
      duration: cur.end.t - cur.start.t,
      speedIn: cur.start.speed,
      speedOut: cur.end.speed,
      speedGain: cur.end.speed - cur.start.speed,
      kineticIn,
      kineticOut,
      kineticGain: kineticIn != null && kineticOut != null ? kineticOut - kineticIn : null,
      workElectricIn: wIn,
      workElectricOut: wOut,
      workElectricGain: wIn != null && wOut != null ? wOut - wIn : null,
      sampleCount: cur.count,
      partialStart: !!cur.partialStart,
    };
  };

  // --- 窄缝驻留区间：入口/出口速度差就是电场做功的轨迹证据 ---
  let cur = null;
  for (const r of rows) {
    const inside = pointInFieldBox(r.pos, layout.electric, 1e-9);
    if (inside && !cur) cur = { start: r, end: r, count: 1, partialStart: r === rows[0] };
    else if (inside && cur) { cur.end = r; cur.count++; }
    else if (!inside && cur) {
      out.gapCrossings.push(packGap(cur));
      cur = null;
    }
  }
  if (cur) out.gapCrossings.push(packGap(cur));
  const usableGaps = out.gapCrossings.filter((g) => g.sampleCount >= 2);
  out.gapPositiveCount = usableGaps.filter((g) => g.speedGain > 1e-5).length;
  out.gapPositiveFraction = usableGaps.length ? out.gapPositiveCount / usableGaps.length : null;
  out.meanGapSpeedGain = usableGaps.length ? usableGaps.reduce((s, g) => s + g.speedGain, 0) / usableGaps.length : null;
  out.totalGapSpeedGain = usableGaps.reduce((s, g) => s + g.speedGain, 0);

  // --- 沿电场方向（缝法向）坐标过零：相邻两次到缝中心就是一个半回旋 ---
  const center = fieldBox(layout.electric).center;
  const n = layout.eDir;
  if (!n) out.measurementIssues.push('缺少窄缝法向，无法测中心过零');
  else {
    const coords = rows.map((r) => dot(sub(r.pos, center), n));
    let lastSign = 0;
    let lastIdx = -1;
    const minSep = 0.12;   // 排除数值抖动；教学 cyclotron 半周期远大于此
    for (let i = 0; i < rows.length; i++) {
      const c = coords[i];
      const sign = c > 1e-9 ? 1 : (c < -1e-9 ? -1 : 0);
      if (sign === 0) continue;
      if (lastSign !== 0 && sign !== lastSign && lastIdx >= 0) {
        const cross = interpAtCross(rows[lastIdx], rows[i], coords[lastIdx], coords[i]);
        const prev = out.centerCrossings[out.centerCrossings.length - 1];
        if (!prev || cross.t - prev.t > minSep) out.centerCrossings.push(cross);
      }
      lastSign = sign;
      lastIdx = i;
    }
    for (let i = 1; i < out.centerCrossings.length; i++) {
      const dt = out.centerCrossings[i].t - out.centerCrossings[i - 1].t;
      if (Number.isFinite(dt) && dt > 0) out.halfPeriods.push(dt);
      // 相邻两次回到缝中心构成该半圆的直径端点；直径/2 是几何半径，不用 r=mv/qB 循环论证。
      out.radii.push(dist(out.centerCrossings[i].pos, out.centerCrossings[i - 1].pos) / 2);
    }
    out.measuredHalfPeriod = median(out.halfPeriods);
    if (out.measuredHalfPeriod) out.measuredFrequency = 1 / (2 * out.measuredHalfPeriod);
    const firsts = out.halfPeriods.slice(0, Math.min(3, out.halfPeriods.length));
    const lasts = out.halfPeriods.slice(Math.max(0, out.halfPeriods.length - Math.min(3, out.halfPeriods.length)));
    const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    out.earlyHalfPeriod = mean(firsts);
    out.lateHalfPeriod = mean(lasts);
    if (out.earlyHalfPeriod && out.lateHalfPeriod) {
      out.halfPeriodDriftRel = Math.abs(out.lateHalfPeriod - out.earlyHalfPeriod) / ((out.earlyHalfPeriod + out.lateHalfPeriod) / 2);
    }
    out.radiusInitial = out.radii.length ? out.radii[0] : null;
    out.radiusFinal = out.radii.length ? out.radii[out.radii.length - 1] : null;
    if (out.radiusInitial > 1e-12 && out.radiusFinal != null) out.radiusRatio = out.radiusFinal / out.radiusInitial;
    out.halfTurnReadings = out.centerCrossings.map((c, i) => {
      const prev = i ? out.centerCrossings[i - 1] : null;
      const kinetic = kineticOf(c.speed);
      const prevKinetic = prev ? kineticOf(prev.speed) : null;
      const work = Number.isFinite(c.workElectric) ? c.workElectric : null;
      const prevWork = prev && Number.isFinite(prev.workElectric) ? prev.workElectric : null;
      return {
        halfIndex: i + 1,
        t: c.t,
        speed: c.speed,
        kinetic,
        deltaKinetic: prev && kinetic != null && prevKinetic != null ? kinetic - prevKinetic : null,
        workElectric: work,
        deltaWorkElectric: prev && work != null && prevWork != null ? work - prevWork : null,
      };
    });
  }

  out.energyAccount = computeCyclotronEnergyAccount(rows, layout);
  if (!out.energyAccount) out.measurementIssues.push('能量账采样不足，无法核对 ΔK 与电场功');

  if (out.gapCrossings.length < 4) out.measurementIssues.push(`窄缝穿越次数不足（${out.gapCrossings.length}<4）`);
  if (out.halfPeriods.length < 4) out.measurementIssues.push(`回旋半周期样本不足（${out.halfPeriods.length}<4）`);
  if (out.radii.length < 4) out.measurementIssues.push(`几何半径样本不足（${out.radii.length}<4）`);
  return out;
}

// HUD/右栏共用的只读能量读数：逐次穿缝与逐半圈都来自 measureCyclotronSeries
// 的真实轨迹/Boris 功账。qU0 只是理想峰值跨缝电压对照，绝不替代 ΔK 或 ∫qE·dx。
export function buildCyclotronEnergyReadout(measurement, layout, opts = {}) {
  const me = measurement || {};
  const p = layout?.particles?.[0] || layout?.particle;
  const q = Number(p?.physics?.charge?.q ?? p?.physics?.charge);
  const mass = Number(p?.physics?.charge?.mass ?? p?.physics?.mass);
  const eb = layout?.electric ? fieldBox(layout.electric) : null;
  const axis = Number.isInteger(layout?.gapAxis) && layout.gapAxis >= 0 && layout.gapAxis < 3 ? layout.gapAxis : 0;
  const gapWidth = eb ? 2 * eb.half[axis] : null;
  const peakE = norm(layout?.electric?.params?.vector || [0, 0, 0]);
  const qUPeak = Number.isFinite(q) && gapWidth != null ? Math.abs(q) * peakE * gapWidth : null;
  const gapRows = (me.gapCrossings || []).map((g, i) => ({
    index: i + 1,
    tIn: g.tIn,
    tOut: g.tOut,
    partialStart: !!g.partialStart,
    speedIn: g.speedIn,
    speedOut: g.speedOut,
    speedGain: g.speedGain,
    kineticIn: g.kineticIn ?? null,
    kineticOut: g.kineticOut ?? null,
    deltaKinetic: g.kineticGain ?? null,
    workElectricIn: g.workElectricIn ?? null,
    workElectricOut: g.workElectricOut ?? null,
    deltaWorkElectric: g.workElectricGain ?? null,
  }));
  const halfRows = (me.halfTurnReadings || []).map((h) => ({ ...h }));
  const fullRows = gapRows.filter((r) => !r.partialStart);
  let increasingPairs = 0, comparablePairs = 0;
  for (let i = 1; i < fullRows.length; i++) {
    const a = fullRows[i - 1].kineticOut, b = fullRows[i].kineticOut;
    if (Number.isFinite(a) && Number.isFinite(b)) {
      comparablePairs++;
      if (b > a + 1e-12) increasingPairs++;
    }
  }
  return {
    particleId: p?.id ?? null,
    mass: Number.isFinite(mass) ? mass : null,
    charge: Number.isFinite(q) ? q : null,
    gapRows,
    halfRows,
    latestGap: gapRows[gapRows.length - 1] || null,
    latestHalfTurn: halfRows[halfRows.length - 1] || null,
    energyAccount: me.energyAccount || null,
    measuredKineticIncreasing: comparablePairs > 0 && increasingPairs === comparablePairs,
    increasingPairs,
    comparablePairs,
    theoryReference: {
      qUPeak,
      gapWidth,
      peakE,
      idealReferenceOnly: true,
      note: 'qU0=|q|E0·d 只是峰值跨缝理想对照；实测判定使用轨迹 ΔK 与 Boris 子步电场功账',
    },
    rowLimit: opts.maxRows || 4,
  };
}

export function cyclotronTheory(layout) {
  const p = layout?.particles?.[0];
  const q = p?.physics?.charge?.q ?? 0;
  const m = p?.physics?.charge?.mass ?? p?.physics?.mass ?? 0;
  const B = norm(layout?.magnetic?.params?.vector || [0, 0, 0]);
  const omega = Number.isFinite(q) && Number.isFinite(m) && m > 0 ? Math.abs(q) * B / m : null;
  return {
    q, m, B,
    omega,
    frequencyHz: omega != null ? omega / (2 * Math.PI) : null,
    period: omega ? 2 * Math.PI / omega : null,
    halfPeriod: omega ? Math.PI / omega : null,
    driveOmega: layout?.driveOmega ?? null,
    resonanceErrorRel: (omega && layout?.driveOmega) ? Math.abs(layout.driveOmega - omega) / omega : null,
  };
}

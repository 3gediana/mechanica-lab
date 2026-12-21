// em-mass-spec.js — 质谱仪/速度选择器电磁场几何识别与轴对齐盒求交纯函数。
// 不发明第二套场 schema：只读取 registry 已冻结的 field 实体 params.bounds/vector/enabled。
// teaching/explain/workbench 共用同一结构判据，避免「三处各写一套识别」漂移。

export function fieldBox(fieldEnt) {
  const b = fieldEnt?.params?.bounds || {};
  return {
    center: Array.isArray(b.center) ? b.center : (fieldEnt?.transform?.pos || [0, 0, 0]),
    half: Array.isArray(b.halfExtents) ? b.halfExtents : [0, 0, 0],
  };
}

export function fieldBoxDiff(a, b) {
  if (!a || !b) return Infinity;
  const A = fieldBox(a), B = fieldBox(b);
  return Math.max(Math.abs(A.center[0] - B.center[0]), Math.abs(A.center[1] - B.center[1]), Math.abs(A.center[2] - B.center[2]))
    + Math.max(Math.abs(A.half[0] - B.half[0]), Math.abs(A.half[1] - B.half[1]), Math.abs(A.half[2] - B.half[2]));
}

// 正体积交叠（只在边界相切不算）：runtime 在交叠区会做矢量叠加，
// 解释器若按单一场计算就必须知道这件事。边界相切属于测度零，不影响物理。
export function boxesPositiveOverlap(a, b, eps = 1e-9) {
  const A = fieldBox(a), B = fieldBox(b);
  for (let i = 0; i < 3; i++) {
    const overlap = Math.min(A.center[i] + A.half[i], B.center[i] + B.half[i])
      - Math.max(A.center[i] - A.half[i], B.center[i] - B.half[i]);
    if (!(overlap > eps)) return false;
  }
  return true;
}

export function chargedParticlesOf(doc) {
  return ((doc && doc.entities) || []).filter((e) => e.physics?.body === 'dynamic'
    && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
}

export function chargedMassesDistinct(parts) {
  const ms = (parts || []).map((e) => Number(e.physics?.charge?.mass)).filter((m) => Number.isFinite(m) && m > 0);
  if (ms.length < 2) return false;
  const lo = Math.min(...ms), hi = Math.max(...ms);
  return hi / Math.max(lo, 1e-30) > 1.01;
}

// 质谱仪结构：一个共盒 E+B 速度选择区 + 至少另一个分离的磁场分析区。
// enabledOnly=false 用于分类/负向对照——分析区被关闭时它仍是「被改坏的质谱仪」，
// 绝不能因为少了一只启用 B 就掉回速度选择器解释器。
export function findMassSpectrometerLayout(doc, { enabledOnly = false } = {}) {
  const ents = (doc && doc.entities) || [];
  const active = (e) => !enabledOnly || e.params?.enabled !== false;
  const efs = ents.filter((e) => e.type === 'field' && e.params?.field === 'electric' && active(e));
  const bfs = ents.filter((e) => e.type === 'field' && e.params?.field === 'magnetic' && active(e));
  const particles = chargedParticlesOf(doc);
  if (!efs.length || bfs.length < 2 || !particles.length) return null;

  // 选择区 E/B 必须近似共盒。若有多对，取盒差异最小的一对；多余的 E/B 留给解释器
  // 按「叠加/歧义不支持」诚实拒绝，分类层不做静默取舍。
  let best = null;
  for (const ef of efs) {
    for (const bf of bfs) {
      const diff = fieldBoxDiff(ef, bf);
      if (!best || diff < best.diff) best = { electric: ef, magnetic: bf, diff };
    }
  }
  if (!best || best.diff > 0.02) return null;
  const analyzers = bfs.filter((bf) => bf !== best.magnetic && fieldBoxDiff(bf, best.electric) > 0.02);
  if (!analyzers.length) return null;
  return {
    electric: best.electric,
    selectorB: best.magnetic,
    analyzerB: analyzers[0],
    analyzerCandidates: analyzers,
    selectorBoxDiff: best.diff,
    electricCount: efs.length,
    magneticCount: bfs.length,
    particles,
    detectors: ents.filter((e) => e.type === 'detector'),
    activeDetectors: ents.filter((e) => e.type === 'detector' && e.params?.enabled !== false),
    massDiverse: chargedMassesDistinct(particles),
  };
}

export function isMassSpectrometerDoc(doc, opts = {}) {
  const layout = findMassSpectrometerLayout(doc, opts);
  return !!(layout && layout.massDiverse);
}

// 轴线/射线与轴对齐盒的第一次进入距离。beam 必须是单位矢量，返回值为沿 beam 的几何距离；
// 起点已在盒内时返回 0（调用方可决定是否接受这种退化入口）。无交返回 null。
export function lineBoxEntryDistance(pos, beam, center, half) {
  let tmin = -Infinity, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    const p = pos[i], d = beam[i];
    const lo = center[i] - half[i], hi = center[i] + half[i];
    if (Math.abs(d) < 1e-12) {
      if (p < lo - 1e-10 || p > hi + 1e-10) return null;
      continue;
    }
    let t1 = (lo - p) / d, t2 = (hi - p) / d;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < -1e-10) return null;
  return Math.max(0, tmin);
}

export function pointInFieldBox(pos, fieldEnt, eps = 1e-9) {
  const { center, half } = fieldBox(fieldEnt);
  return Math.abs(pos[0] - center[0]) <= half[0] + eps
    && Math.abs(pos[1] - center[1]) <= half[1] + eps
    && Math.abs(pos[2] - center[2]) <= half[2] + eps;
}

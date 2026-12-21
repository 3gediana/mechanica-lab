// em-field-instrumentation.js — 电场线/静电等势带教学仪表的几何规划纯函数层。
// 本模块不积分粒子、不改写场，也不把理论电场回灌进 runtime；所有方向与强弱都必须
// 通过调用方注入的 sampler 取得，而工作台注入的 sampler 就是 Runtime._sampleEmFields。
// 等势带只对「当前真实参与求和且能给出严格静电势的静态电场」开放；E(t)、非法 time/profile 按
// runtime 的 fail-closed 语义处理，绝不伪装成静态场或发明一个不存在的标量势。
// pointCharge 的等势几何必须是有限均匀带电球的真实三维同心球面：球外 φ=kQ/r、
// 球内 φ=kQ(3a²-r²)/(2a³)（∞ 为 0）；本模块只用该解析势反解半径，绝不手画伪平面/伪半径。

import { validRuntimeTimeSpec, normalizeTimeFieldSpec } from './em-time-field.js';
import { PARALLEL_PLATE_CAPACITOR_KIND, validateParallelPlateCapacitorDefinition } from './em-capacitor.js';
import {
  POINT_CHARGE_KIND,
  validatePointChargeDefinition,
  validatePointChargeLinkedSourceStructure,
  derivePointCharge,
  samplePointChargeField,
  pointChargePotential,
} from './em-point-charge.js';

const EPS = 1e-10;

function finiteVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x)));
}
function vec(v) { return [Number(v[0]), Number(v[1]), Number(v[2])]; }
function norm(v) { return Math.hypot(v?.[0] || 0, v?.[1] || 0, v?.[2] || 0); }
function unit(v) {
  const n = norm(v);
  return n > EPS ? [v[0] / n, v[1] / n, v[2] / n] : null;
}
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function dist(a, b) { return norm(sub(a, b)); }
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

function electricBox(ent) {
  const p = ent?.params || {};
  const b = p.bounds || {};
  const half = finiteVec3(b.halfExtents) ? vec(b.halfExtents) : null;
  const center = finiteVec3(b.center) ? vec(b.center)
    : (finiteVec3(ent?.transform?.pos) ? vec(ent.transform.pos) : null);
  if (!half || !center || half.some((x) => !(x > 0))) return null;
  return { center, half };
}
function pointInBox(pos, box, tol = 0) {
  return Math.abs(pos[0] - box.center[0]) <= box.half[0] + tol
    && Math.abs(pos[1] - box.center[1]) <= box.half[1] + tol
    && Math.abs(pos[2] - box.center[2]) <= box.half[2] + tol;
}
function supportRadius(half, dir) {
  return half[0] * Math.abs(dir[0]) + half[1] * Math.abs(dir[1]) + half[2] * Math.abs(dir[2]);
}
function boxesPositiveOverlap(a, b) {
  for (let i = 0; i < 3; i++) {
    const lo = Math.max(a.center[i] - a.half[i], b.center[i] - b.half[i]);
    const hi = Math.min(a.center[i] + a.half[i], b.center[i] + b.half[i]);
    if (!(hi - lo > 1e-9)) return false;
  }
  return true;
}
function orthonormalBasis(normal) {
  const n = unit(normal);
  if (!n) return null;
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  const axis = ax <= ay && ax <= az ? [1, 0, 0] : (ay <= az ? [0, 1, 0] : [0, 0, 1]);
  const u = unit(cross(n, axis));
  const v = unit(cross(n, u));
  return { n, u, v };
}
function sampleE(sampler, pos, time) {
  const r = sampler(pos, time);
  const E = Array.isArray(r) ? r : r?.E;
  return finiteVec3(E) ? vec(E) : [0, 0, 0];
}

function runtimeTimeSpecValid(p) {
  if (p?.timeError) return false;
  if (p?.time == null) return true;
  // 与 Runtime._scanTimeFieldDiagnostics 同一 normalize 口径：零 direction、
  // 频率双源矛盾等坏输入 fail-closed，而不是只检查字段存在就当成合法正弦场。
  return validRuntimeTimeSpec(p.time) && normalizeTimeFieldSpec(p.time, 1e6).errors.length === 0;
}
function validStaticCapacitorProfile(p, ent) {
  if (p?.profile?.kind !== PARALLEL_PLATE_CAPACITOR_KIND) return false;
  if (p.time != null) return false;
  return validateParallelPlateCapacitorDefinition(p.profile, {
    fieldKind: p.field,
    vector: p.vector,
    bounds: p.bounds || ent?.params?.bounds,
    cap: 1e6,
  }).errors.length === 0;
}
function validStaticPointChargeProfile(p) {
  if (p?.profile?.kind !== POINT_CHARGE_KIND) return false;
  if (p.time != null) return false;
  return validatePointChargeDefinition(p.profile, {
    fieldKind: p.field,
    vector: p.vector,
    bounds: p.bounds,
    cap: 1e6,
  }).errors.length === 0;
}
function runtimeContributesElectric(ent, doc = null) {
  const p = ent?.params || {};
  if (ent?.type !== 'field' || p.field !== 'electric') return false;
  if (p.enabled === false) return false;
  const isPc = p.profile?.kind === POINT_CHARGE_KIND;
  if (!finiteVec3(p.vector) || (!isPc && norm(p.vector) <= EPS) || (isPc && norm(p.vector) > EPS)) return false;
  if (!isPc && !electricBox(ent)) return false;
  // Runtime 对非法 time/profile fail-closed。parallelPlateCapacitor 与 pointCharge 是被批准的
  // 静态连续 profile：二者都不是手写 vector 权威；pointCharge 还是显式 allSpace 径向场。
  if (p.profile !== undefined && !validStaticCapacitorProfile(p, ent) && !validStaticPointChargeProfile(p)) return false;
  if (p.time != null && !runtimeTimeSpecValid(p)) return false;
  if (isPc) {
    // Q=0 是合法零场负向对照，但不是“正在贡献”的电场；等势球/电场线都不能凭空显示。
    const d = derivePointCharge(p.profile);
    if (!d || Math.abs(d.Q) < 1e-300) return false;
    // 文档层的 linked source 中心/半径分叉与 runtime 同源 fail-closed；live collider/body
    // 分叉另由几何计划里的 sampler 一致性探针即时关闭显示。
    if (doc && validatePointChargeLinkedSourceStructure(doc, p.profile).errors.length) return false;
  }
  return true;
}

// 适用性事实源。磁场只参与粒子的洛伦兹力，不拥有电势；这里只判断电场区域。
export function analyzeElectricFieldInstrumentation(doc) {
  const ents = (doc?.entities || []).filter((e) => e?.type === 'field' && e?.params?.field === 'electric');
  const magneticCount = (doc?.entities || []).filter((e) => e?.type === 'field' && e?.params?.field === 'magnetic').length;
  const rows = ents.map((ent) => {
    const p = ent.params || {};
    const active = runtimeContributesElectric(ent, doc);
    const hasTime = p.time != null;
    const timeValid = hasTime && runtimeTimeSpecValid(p);
    const isPc = p.profile?.kind === POINT_CHARGE_KIND;
    const pcDerived = isPc ? derivePointCharge(p.profile) : null;
    const pcStructureErrors = isPc && validStaticPointChargeProfile(p)
      ? validatePointChargeLinkedSourceStructure(doc, p.profile).errors
      : [];
    const malformed = p.enabled !== false && (
      !finiteVec3(p.vector) || (!isPc && norm(p.vector) <= EPS) || (isPc && norm(p.vector) > EPS) || (!isPc && !electricBox(ent))
      || (p.profile !== undefined && !validStaticCapacitorProfile(p, ent) && !validStaticPointChargeProfile(p)) || !!p.timeError || (hasTime && !timeValid)
      || pcStructureErrors.length > 0
    );
    return {
      id: ent.id,
      name: ent.name || ent.id,
      entity: ent,
      active,
      staticUniform: active && !hasTime && !isPc,
      pointCharge: isPc,
      pointChargeZero: !!(isPc && pcDerived && Math.abs(pcDerived.Q) < 1e-300),
      pointChargeStructureErrors: pcStructureErrors,
      timeVarying: active && hasTime && timeValid,
      malformed,
      peakMagnitude: finiteVec3(p.vector) ? norm(p.vector) : null,
    };
  });
  const active = rows.filter((r) => r.active);
  const staticUniform = rows.filter((r) => r.staticUniform);
  const pointChargeRows = active.filter((r) => r.pointCharge);
  const timeVarying = rows.filter((r) => r.timeVarying);
  const malformed = rows.filter((r) => r.malformed);
  const activeBoxes = active.map((r) => ({ id: r.id, box: electricBox(r.entity) })).filter((r) => r.box);
  const overlapPairs = [];
  for (let i = 0; i < activeBoxes.length; i++) {
    for (let j = i + 1; j < activeBoxes.length; j++) {
      if (boxesPositiveOverlap(activeBoxes[i].box, activeBoxes[j].box)) overlapPairs.push([activeBoxes[i].id, activeBoxes[j].id]);
    }
  }
  const allPointChargeRows = rows.filter((r) => r.pointCharge);
  const zeroPointChargeRows = allPointChargeRows.filter((r) => r.pointChargeZero);
  const brokenPointChargeRows = allPointChargeRows.filter((r) => r.pointChargeStructureErrors.length);
  const disabledPointChargeRows = allPointChargeRows.filter((r) => r.entity?.params?.enabled === false);
  const blockers = [];
  if (!active.length) blockers.push('没有正在贡献的非零电场区域');
  // 零/非法/禁用 pointCharge 本身贡献恒零，不得污染旁边独立有效的匀强场。
  // 只有在它就是场景中唯一可解释对象（没有任何其他贡献场）时，才把原因作为禁用说明；
  // 否则放入 notes 供诊断，而不阻断真正有效的等势几何。
  if (!active.length && zeroPointChargeRows.length) blockers.push('pointCharge Q=0：电势相对无穷远处处为 0，没有可显示的非零等势球面，仪表隐藏');
  if (!active.length && brokenPointChargeRows.length) blockers.push('pointCharge linked source 缺失或中心/半径分叉：runtime fail-closed，等势球同步隐藏');
  if (timeVarying.length) blockers.push('存在随时间变化的电场 E(t)：没有唯一静电势，等势带必须禁用');
  if (overlapPairs.length) blockers.push('多个贡献中的电场区域发生重叠：边界内的叠加势不能按单场盒唯一裁剪，等势带关闭');
  if (!blockers.length && pointChargeRows.length) {
    // 点源势在全空间定义。与任何其他电场叠加后总等势面不再是同心球面；
    // 本仪表若不按多源总势严格求解曲面，就必须禁用，不能把单源球面冒充总势。
    if (pointChargeRows.length !== 1 || active.length !== 1) {
      blockers.push('pointCharge 全空间势与其他电场/点源叠加：总等势面不是单源同心球面，本仪表禁用而非冒充总势');
    }
  } else if (!blockers.length && staticUniform.length !== active.length) {
    blockers.push('存在非静态匀强电场贡献：不能定义本仪表的相对电势');
  }
  const notes = [];
  // pointCharge 的场遍布全空间。它一旦与任何其他有效贡献叠加，sampler 给出的就是合成场：
  // 既不能再按单源径向线追踪，也不能用盒裁剪边界终止。 planner 必须整体关闭线仪表，
  // 而不是把 allSpace row 当作 box row 走到空指针；等势面同理已在上方禁用。
  const pointChargeSuperposition = pointChargeRows.length > 0 && active.length !== 1;
  const fieldLineBlockers = [];
  if (pointChargeSuperposition) fieldLineBlockers.push('pointCharge 全空间电场与其他电场/点源叠加：合成场线不能按单源径向线或盒形匀强线严格归属，叠加电场的场线暂不支持');
  if (magneticCount) notes.push('磁场不画等势面；等势带只来自电场采样');
  if (active.length && zeroPointChargeRows.length) notes.push('Q=0 pointCharge 是零贡献对照，不阻断其他有效电场的等势几何');
  if (active.length && brokenPointChargeRows.length) notes.push('非法/分叉 pointCharge 已 fail-closed 为零贡献，不阻断其他有效电场的等势几何');
  if (active.length && disabledPointChargeRows.length) notes.push('禁用 pointCharge 不参与叠加，不阻断其他有效电场的等势几何');
  if (malformed.length) notes.push(`有 ${malformed.length} 个非法/不适用电场区域被 runtime fail-closed，仪表不把它们静态化`);
  return {
    electricCount: rows.length,
    magneticCount,
    activeCount: active.length,
    staticUniformCount: staticUniform.length,
    pointChargeCount: pointChargeRows.length,
    timeVaryingCount: timeVarying.length,
    malformedCount: malformed.length,
    overlapPairs,
    rows,
    pointChargeSuperposition,
    fieldLinesEligible: active.length > 0,
    fieldLinesSupported: active.length > 0 && fieldLineBlockers.length === 0,
    fieldLineBlockers,
    equipotentialEligible: active.length > 0 && blockers.length === 0,
    equipotentialBlockers: blockers,
    notes,
  };
}

function insideAnyElectric(pos, activeRows) {
  for (const row of activeRows) {
    // allSpace pointCharge 没有 box；盒线裁剪只看真正有界匀强 row。
    // 叠加场景在 planner 入口已禁用，这里是最后一层防空指针防线。
    if (row.box && pointInBox(pos, row.box, 1e-9)) return true;
  }
  return false;
}

function traceOneWay(seed, sign, sampler, time, activeRows, step, maxSteps) {
  const pts = [];
  let p = seed;
  for (let i = 0; i < maxSteps; i++) {
    const E = sampleE(sampler, p, time);
    const mag = norm(E);
    if (!(mag > EPS)) break;
    const d = scale(E, sign / mag);
    const next = add(p, scale(d, step));
    if (!insideAnyElectric(next, activeRows)) {
      // 盒边界零场是 runtime 的硬理想化。二分找回零场边界，避免线头向外漏半步。
      let a = p, b = next;
      for (let k = 0; k < 9; k++) {
        const m = scale(add(a, b), 0.5);
        if (insideAnyElectric(m, activeRows)) a = m; else b = m;
      }
      if (dist(a, p) > step * 0.08) pts.push(a);
      break;
    }
    pts.push(next);
    p = next;
  }
  return pts;
}

function lineLength(points) {
  let L = 0;
  for (let i = 1; i < points.length; i++) L += dist(points[i], points[i - 1]);
  return L;
}

// pointCharge 径向线：方向完全由注入 sampler 的 E 逐步追踪；可视化半径只是显示窗口，
// 物理场仍是 allSpace。线段只画在有限带电球外，避免穿透真实 source mesh/collider。
function tracePointChargeOutside(profile, sampler, time) {
  const d = derivePointCharge(profile);
  if (!d || Math.abs(d.Q) < 1e-300) return [];
  const center = d.center;
  const visR = Math.max(1.8, d.a * 7);
  const step = clamp(visR / 42, 0.025, 0.12);
  const rawDirs = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    [1, 1, 0], [-1, 1, 0], [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  ];
  const lines = [];
  const outward = d.Q > 0;
  for (const rd of rawDirs) {
    const dir = unit(rd);
    if (!dir) continue;
    let p = add(center, scale(dir, outward ? d.a * 1.04 : visR));
    const pts = [[...p]];
    for (let i = 0; i < 96; i++) {
      const E = sampleE(sampler, p, time);
      const u = unit(E);
      if (!u) break;
      p = add(p, scale(u, step));
      pts.push([...p]);
      const r = norm(sub(p, center));
      if (outward && r >= visR) break;
      if (!outward && r <= d.a * 1.035) break;
      if (r > visR * 1.25) break;
    }
    if (pts.length >= 2 && lineLength(pts) > step) lines.push({ points: pts, radius: visR });
  }
  return lines;
}

// —— pointCharge 三维等势球面：半径只由有限均匀带电球解析势反解 ——
// 以表面势 φs=kQ/a 为尺度取等电势间隔 0.2|φs|。因为 φ∝1/r（球外）且
// φ∝(3a²-r²)/(2a³)（球内），等电势间隔天然不是等半径间隔；这正是要教的几何事实。
const PC_EQ_POTENTIAL_FRACTIONS = [0.15, 0.35, 0.55, 0.75, 0.95, 1.15, 1.35];
const PC_PROBE_DIRS = [
  [1, 0, 0], [0, 1, 0], [0, 0, 1],
  unit([0.31, 0.72, -0.62]),
].filter(Boolean);
const PC_PROBE_FACTORS = [0.55, 1.18, 2.40];

function sampleEInto(sampler, pos, time, out) {
  const r = sampler(pos, time);
  const E = Array.isArray(r) ? r : r?.E;
  if (!finiteVec3(E)) {
    out[0] = 0; out[1] = 0; out[2] = 0;
  } else {
    out[0] = Number(E[0]); out[1] = Number(E[1]); out[2] = Number(E[2]);
  }
  return out;
}

function pointChargeRadiusForPotentialFraction(d, fraction) {
  const f = Number(fraction);
  if (!d || !(f > 0) || f >= 1.5) return null;
  if (f <= 1) return d.a / f;                       // φ/φs=f，球外 φ=kQ/r
  return d.a * Math.sqrt(Math.max(0, 3 - 2 * f));    // 球内 φ/φs=(3-(r/a)²)/2
}

function pointChargeSamplerConsistent(profile, sampler, time) {
  const d = derivePointCharge(profile);
  if (!d || Math.abs(d.Q) < 1e-300 || typeof sampler !== 'function') return false;
  // 同时探球内/球外、轴向/斜向。目的不是重新积分场，而是确认调用方注入的 runtime sampler
  // 当前仍代表同一个有限均匀带电球；linked source live 移动/删除/collider 分叉时 runtime 零场，
  // 这里立即失败，旧几何不得继续挂在场景中。
  const expected = [0, 0, 0];
  const actual = [0, 0, 0];
  const pos = [0, 0, 0];
  for (const rf of PC_PROBE_FACTORS) {
    for (const dir of PC_PROBE_DIRS) {
      const rr = rf * d.a;
      pos[0] = d.center[0] + dir[0] * rr;
      pos[1] = d.center[1] + dir[1] * rr;
      pos[2] = d.center[2] + dir[2] * rr;
      samplePointChargeField(profile, pos, expected);
      sampleEInto(sampler, pos, time, actual);
      const err = Math.hypot(actual[0] - expected[0], actual[1] - expected[1], actual[2] - expected[2]);
      const scaleRef = Math.max(norm(expected), d.surfaceField * 1e-8, 1e-12);
      if (!(err / scaleRef <= 2e-6)) return false;
    }
  }
  return true;
}

function pointChargeEquipotentialSummary(profile) {
  const d = derivePointCharge(profile);
  if (!d || Math.abs(d.Q) < 1e-300) return null;
  const phiSurface = d.kQ / d.a;
  return {
    kind: 'pointCharge-concentric-spheres',
    center: [...d.center],
    sourceRadius: d.a,
    shellCount: PC_EQ_POTENTIAL_FRACTIONS.length,
    insideShellCount: PC_EQ_POTENTIAL_FRACTIONS.filter((f) => f > 1).length,
    surfacePotential: phiSurface,
    potentialStep: 0.2 * Math.abs(phiSurface),
    charge: d.Q,
    chargeSign: Math.sign(d.Q) || 0,
    reference: 'infinity-V0',
    equalPotentialSpacing: true,
    equalRadialSpacing: false,
    disclosure: '等电势间隔 |Δφ|=0.2|φs|，φs=kQ/a；半径按球外 φ=kQ/r、球内 φ=kQ(3a²-r²)/(2a³) 反解，非等半径；电势零点在无穷远',
  };
}

function buildPointChargeEquipotentialSpheres(row, sampler, time) {
  const profile = row?.entity?.params?.profile;
  const d = derivePointCharge(profile);
  if (!d || Math.abs(d.Q) < 1e-300) return { items: [], validator: null, consistent: false };
  const validator = () => pointChargeSamplerConsistent(profile, sampler, time);
  if (!validator()) return { items: [], validator, consistent: false };
  const phiSurface = d.kQ / d.a;
  const step = 0.2 * Math.abs(phiSurface);
  const items = [];
  for (const f of PC_EQ_POTENTIAL_FRACTIONS) {
    const radius = pointChargeRadiusForPotentialFraction(d, f);
    if (!(radius > 0)) continue;
    // 电势值不从显示半径反推假象，而是调用 pointChargePotential 的同一物理权威公式；
    // radius 反过来只是该等势值的解析解。二者互为校验，不做视觉半径欺骗。
    const probe = [d.center[0] + radius, d.center[1], d.center[2]];
    const potential = pointChargePotential(profile, probe);
    if (!Number.isFinite(potential)) continue;
    const inside = radius < d.a * (1 - 1e-12);
    items.push({
      entityId: row.id,
      entityName: row.name,
      geometry: 'spherical-equipotential-surface',
      center: [...d.center],
      radius,
      sourceRadius: d.a,
      insideSource: inside,
      potential,
      reference: 'infinity-V0',
      surfacePotential: phiSurface,
      potentialFraction: f,
      potentialStep: step,
      potentialStepSigned: Math.sign(d.Q) * step,
      equalPotentialSpacing: true,
      equalRadialSpacing: false,
      charge: d.Q,
      chargeSign: Math.sign(d.Q) || 0,
      radiusLaw: inside ? 'inside:phi=kQ(3a^2-r^2)/(2a^3)' : 'outside:phi=kQ/r',
      model: 'finite-uniformly-charged-sphere',
      disclosure: '等电势间隔 |Δφ|=0.2|φs|，φs=kQ/a；半径按球外 φ=kQ/r、球内 φ=kQ(3a²-r²)/(2a³) 反解，非等半径；电势零点在无穷远',
      nonplanar: true,
      ringCount: 3,
      validateLive: validator,
    });
  }
  return { items, validator, consistent: items.length > 0 };
}

const _BOX_EDGES = [];
for (let i = 0; i < 8; i++) {
  for (let j = i + 1; j < 8; j++) {
    const x = i ^ j;
    if (x === 1 || x === 2 || x === 4) _BOX_EDGES.push([i, j]);
  }
}
function _boxCorner(box, bits) {
  return [
    box.center[0] + (bits & 1 ? box.half[0] : -box.half[0]),
    box.center[1] + (bits & 2 ? box.half[1] : -box.half[1]),
    box.center[2] + (bits & 4 ? box.half[2] : -box.half[2]),
  ];
}
// 平面 ∩ 轴对齐盒的精确凸多边形。只用 12 条盒边求交，平面内坐标按极角排序；
// 返回 null 表示无有效面积，调用方必须 fail-closed 而不是画外扩矩形。
function clipPlaneToBoxPolygon(box, planeCenter, basis) {
  const raw = [];
  const tol = 1e-10;
  for (const [ia, ib] of _BOX_EDGES) {
    const a = _boxCorner(box, ia), b = _boxCorner(box, ib);
    const da = dot(sub(a, planeCenter), basis.n);
    const db = dot(sub(b, planeCenter), basis.n);
    if (Math.abs(da) <= tol) raw.push(a);
    if (da * db < -tol) {
      const u = da / (da - db);
      raw.push(add(a, scale(sub(b, a), u)));
    }
  }
  const unique = [];
  const seen = new Set();
  for (const p of raw) {
    const key = p.map((x) => x.toFixed(8)).join(',');
    if (!seen.has(key)) { seen.add(key); unique.push(p); }
  }
  if (unique.length < 3) return null;
  const uv = unique.map((p) => [dot(sub(p, planeCenter), basis.u), dot(sub(p, planeCenter), basis.v)]);
  const cu = uv.reduce((s, p) => s + p[0], 0) / uv.length;
  const cv = uv.reduce((s, p) => s + p[1], 0) / uv.length;
  uv.sort((a, b) => Math.atan2(a[1] - cv, a[0] - cu) - Math.atan2(b[1] - cv, b[0] - cu));
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of uv) {
    minU = Math.min(minU, p[0]); maxU = Math.max(maxU, p[0]);
    minV = Math.min(minV, p[1]); maxV = Math.max(maxV, p[1]);
  }
  const width = maxU - minU, height = maxV - minV;
  if (!(width > 1e-8) || !(height > 1e-8) || uv.length > 6) return null;
  return { polygon: uv, width, height };
}

// 生成视觉几何计划。sampler 签名：(pos,time)=>[Ex,Ey,Ez] 或 {E:[...]}；
// time 是显式物理时刻。返回的是只读几何，不含任何动力学写回能力。
export function buildElectricFieldInstrumentationPlan(doc, sampler, opts = {}) {
  const time = Number.isFinite(opts.time) ? opts.time : 0;
  const includeLines = opts.includeLines !== false;
  const includeEquipotential = opts.includeEquipotential !== false;
  const applicability = analyzeElectricFieldInstrumentation(doc);
  const out = {
    supported: typeof sampler === 'function',
    time,
    applicability,
    lines: [],
    equipotentialPlanes: [],
    equipotentialSpheres: [],
    approximations: [
      '电场线方向由 runtime 当前 E 采样决定；线数是随 |E| 单调增加的教学密度，不是绝对磁通式计数',
      '盒边界零场是理想匀强近似，边缘 fringe field 未建模',
    ],
    stats: { lineCount: 0, pointCount: 0, planeCount: 0, sphereCount: 0, zeroSeedCount: 0 },
  };
  if (!out.supported) {
    out.error = '缺少电场 sampler';
    return out;
  }
  if (!applicability.fieldLinesEligible) return out;

  const activeRows = applicability.rows.filter((r) => r.active).map((r) => ({ ...r, box: electricBox(r.entity) }));
  const pcSummaryRow = applicability.equipotentialEligible ? activeRows.find((r) => r.pointCharge) : null;
  if (pcSummaryRow) out.equipotentialSummary = pointChargeEquipotentialSummary(pcSummaryRow.entity?.params?.profile);
  const dedup = new Set();

  const fieldLineBlocked = applicability.fieldLineBlockers?.length > 0;
  if (includeLines && fieldLineBlocked) {
    out.stats.fieldLinesSuppressed = true;
    out.approximations.push(`${applicability.fieldLineBlockers.join('；')}：已禁用叠加场线仪表，不追踪伪线`);
  }
  if (includeLines && !fieldLineBlocked) {
    for (const row of activeRows) {
      if (row.pointCharge) {
        const d = derivePointCharge(row.entity?.params?.profile);
        if (!d) continue;
        const validateLive = () => pointChargeSamplerConsistent(row.entity.params.profile, sampler, time);
        for (const tr of tracePointChargeOutside(row.entity.params.profile, sampler, time)) {
          const pts = tr.points;
          const a = pts[pts.length - 2], b = pts[pts.length - 1];
          const tangent = unit(sub(b, a));
          if (!tangent) continue;
          const probe = add(d.center, scale(tangent, Math.min(tr.radius, Math.max(d.a * 1.5, tr.radius * 0.55))));
          const mag = norm(sampleE(sampler, probe, time));
          const key = [...pts[0], ...pts[pts.length - 1]].map((x) => x.toFixed(4)).join(',');
          if (dedup.has(key)) continue;
          dedup.add(key);
          out.lines.push({
            entityId: row.id,
            entityName: row.name,
            points: pts,
            direction: tangent,
            magnitude: mag,
            length: lineLength(pts),
            instantaneous: false,
            pointCharge: true,
            validateLive,
          });
        }
        out.approximations.push('pointCharge 径向电场线由全空间 sampler 逐步追踪；有限显示窗口不是截断边界，球外线段避免穿透真实源球');
        continue;
      }
      if (!row.box) continue;
      const { center, half } = row.box;
      const Ec = sampleE(sampler, center, time);
      const mag = norm(Ec);
      if (!(mag > EPS)) {
        out.stats.zeroSeedCount++;
        continue;
      }
      const basis = orthonormalBasis(Ec);
      if (!basis) continue;
      const ru = Math.max(0.04, supportRadius(half, basis.u));
      const rv = Math.max(0.04, supportRadius(half, basis.v));
      const maxR = Math.max(supportRadius(half, basis.n), ru, rv);
      // 教学密度：随采样场强单调增长但有上限，强场更密；它不是物理通量绝对计数。
      const target = clamp(Math.round(3 + 6 * (mag / (mag + 1.5))), 3, 9);
      const aspect = ru / Math.max(rv, 1e-9);
      let nu = clamp(Math.round(Math.sqrt(target * aspect)), 1, 4);
      let nv = clamp(Math.ceil(target / Math.max(nu, 1)), 1, 4);
      while (nu * nv > 12 && nv > 1) nv--;
      const step = clamp(maxR / 28, 0.018, 0.11);
      for (let iu = 0; iu < nu; iu++) {
        for (let iv = 0; iv < nv; iv++) {
          const au = nu === 1 ? 0 : (-0.72 + 1.44 * iu / (nu - 1));
          const av = nv === 1 ? 0 : (-0.72 + 1.44 * iv / (nv - 1));
          let seed = add(center, add(scale(basis.u, au * ru), scale(basis.v, av * rv)));
          // 斜向场时支撑半径是外保守估计；把盒外种子按比例的向中心收回，绝不把种子移到零场区。
          if (!insideAnyElectric(seed, activeRows)) {
            let found = false;
            for (const s of [0.72, 0.52, 0.34, 0.18, 0]) {
              const cand = add(center, scale(sub(seed, center), s));
              if (insideAnyElectric(cand, activeRows)) { seed = cand; found = true; break; }
            }
            if (!found) continue;
          }
          const back = traceOneWay(seed, -1, sampler, time, activeRows, step, 72);
          const fore = traceOneWay(seed, +1, sampler, time, activeRows, step, 72);
          const points = [...back.slice().reverse(), seed, ...fore];
          if (points.length < 2 || lineLength(points) < step * 0.45) continue;
          const a = points[points.length - 2], b = points[points.length - 1];
          const tangent = unit(sub(b, a));
          if (!tangent) continue;
          const key = [...points[0], ...points[points.length - 1]].map((x) => x.toFixed(4)).join(',');
          if (dedup.has(key)) continue;
          dedup.add(key);
          out.lines.push({
            entityId: row.id,
            entityName: row.name,
            points,
            direction: tangent,
            magnitude: mag,
            length: lineLength(points),
            instantaneous: !!row.timeVarying,
          });
        }
      }
    }
  }

  if (includeEquipotential && applicability.equipotentialEligible) {
    const pcRows = activeRows.filter((r) => r.pointCharge);
    if (pcRows.length === 1) {
      const built = buildPointChargeEquipotentialSpheres(pcRows[0], sampler, time);
      if (built.consistent) {
        out.equipotentialSpheres.push(...built.items);
        out.approximations.push('pointCharge 等势球面按等电势间隔 0.2|φs| 选取（不是等半径）；φ 零点在无穷远，球外 φ=kQ/r、球内 φ=kQ(3a²-r²)/(2a³)，线框/半透明球壳只是同一解析等势面的教学显示');
      } else {
        out.approximations.push('pointCharge 当前 runtime 采样与有限均匀带电球解析场不一致（源移动/删除/collider 分叉或 Q=0）：等势球面 fail-closed 隐藏');
      }
    }
    for (const row of activeRows.filter((r) => r.staticUniform)) {
      const { center, half } = row.box;
      const Ec = sampleE(sampler, center, time);
      const mag = norm(Ec);
      const basis = mag > EPS ? orthonormalBasis(Ec) : null;
      if (!basis) continue;
      const rn = supportRadius(half, basis.n);
      const spacing = Math.min(Math.max(0.10, rn * 0.45), Math.max(0.025, rn * 0.62));
      let clipFailures = 0;
      for (const s of [-spacing, 0, spacing]) {
        const planeCenter = add(center, scale(basis.n, s));
        const clipped = clipPlaneToBoxPolygon(row.box, planeCenter, basis);
        if (!clipped) { clipFailures++; continue; }
        // 顶点与质心都必须仍处在 sampler 非零场区域；任何边界不确定/采样为零就放弃该面，
        // 不把外接矩形画出零场区。
        let cu = 0, cv = 0;
        for (const p of clipped.polygon) { cu += p[0] / clipped.polygon.length; cv += p[1] / clipped.polygon.length; }
        const probe = [...clipped.polygon, [cu, cv]];
        let nonzero = true;
        for (const p of probe) {
          const world = add(planeCenter, add(scale(basis.u, p[0]), scale(basis.v, p[1])));
          if (!(norm(sampleE(sampler, world, time)) > EPS)) { nonzero = false; break; }
        }
        if (!nonzero) { clipFailures++; continue; }
        out.equipotentialPlanes.push({
          entityId: row.id,
          entityName: row.name,
          center: planeCenter,
          basisU: basis.u,
          basisV: basis.v,
          normal: basis.n,
          polygon: clipped.polygon,
          width: clipped.width,
          height: clipped.height,
          clippedToField: true,
          offset: s,
          spacing,
          fieldMagnitude: mag,
          // 均匀静电场 E=-grad V；沿 +E 方向电势降低。center 所在面定义为 V0。
          deltaV: -mag * s,
          reference: 'center-plane-V0',
        });
      }
      if (clipFailures) out.approximations.push(`有 ${clipFailures} 个等势面因无法严格裁剪到非零场采样区而被隐藏`);
    }
    if (out.equipotentialPlanes.length) out.approximations.push('等势带仅在静态匀强近似下成立：ΔV=-E·s，中心面为相对零势 V0；多边形已裁剪到盒形非零场区');
  } else if (!applicability.equipotentialEligible) {
    out.approximations.push('当前场景无唯一静电势/严格单一静电势，或没有贡献中的静态电场：不生成等势几何');
  }

  out.stats.lineCount = out.lines.length;
  out.stats.pointCount = out.lines.reduce((s, x) => s + x.points.length, 0);
  out.stats.planeCount = out.equipotentialPlanes.length;
  out.stats.sphereCount = out.equipotentialSpheres.length;
  return out;
}

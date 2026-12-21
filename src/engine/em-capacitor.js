// em-capacitor.js — R10/O-007 一等平行板电容器 profile 与测量。
// 权威输入是 V/d/ε/板长/板宽/带符号法向轴；E=V/d、C=εA/d、Q=CV、U=½CV²
// 只作为同一输入的确定性派生量解释/显示。vector 是归一化后的派生缓存，
// runtime 采样时仍重新由 profile 推导，绝不把手写 vector 当第二权威。
export const PARALLEL_PLATE_CAPACITOR_KIND = 'parallelPlateCapacitor';
export const VACUUM_PERMITTIVITY = 8.8541878128e-12;

const AXES = ['x', 'y', 'z'];
const PROFILE_KEYS = new Set([
  'schema', 'kind', 'voltage', 'plateSeparation', 'plateLength', 'plateWidth',
  'permittivity', 'normalAxis', 'fringeField', 'plateCollision', 'plateThickness',
  'positivePlateId', 'negativePlateId',
]);

function finite(x) { return Number.isFinite(x); }
function f3(x) { return Number.isFinite(x) ? +x.toFixed(3) : x; }
function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vmag(a) { return Math.hypot(a[0], a[1], a[2]); }
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

/** normalAxis 是带符号坐标轴：正极板 → 负极板方向；V>0 时理想 E 同向。 */
export function parseCapacitorNormalAxis(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  const m = /^([+-]?)([xyz])$/.exec(s);
  if (!m) return null;
  return { axis: AXES.indexOf(m[2]), sign: m[1] === '-' ? -1 : 1, label: `${m[1] === '-' ? '-' : '+'}${m[2]}` };
}
export function capacitorNormalUnit(profile) {
  const n = parseCapacitorNormalAxis(profile?.normalAxis);
  if (!n) return null;
  const v = [0, 0, 0];
  v[n.axis] = n.sign;
  return v;
}

/** 板内理想匀强场盒半尺寸：法向 d/2，横向 plateLength/2 × plateWidth/2。 */
export function expectedCapacitorHalfExtents(profile) {
  const n = parseCapacitorNormalAxis(profile?.normalAxis);
  const d = Number(profile?.plateSeparation);
  const L = Number(profile?.plateLength);
  const W = Number(profile?.plateWidth);
  if (!n || !(d > 0) || !(L > 0) || !(W > 0)) return null;
  const tangential = [0, 1, 2].filter((i) => i !== n.axis);
  const half = [0, 0, 0];
  half[n.axis] = d / 2;
  half[tangential[0]] = L / 2;
  half[tangential[1]] = W / 2;
  return half;
}

/** 合法输入的唯一 canonical 形状；unknown key 由原样校验报错，不在此静默保留。 */
export function normalizeParallelPlateCapacitorProfile(profile) {
  const out = {
    schema: 1,
    kind: PARALLEL_PLATE_CAPACITOR_KIND,
    voltage: Number(profile?.voltage),
    plateSeparation: Number(profile?.plateSeparation),
    plateLength: Number(profile?.plateLength),
    plateWidth: Number(profile?.plateWidth),
    permittivity: Number(profile?.permittivity),
    normalAxis: String(profile?.normalAxis || '').toLowerCase(),
    fringeField: 'ignored',
    plateCollision: profile?.plateCollision ?? 'none',
  };
  if (profile?.plateThickness != null) out.plateThickness = Number(profile.plateThickness);
  if (typeof profile?.positivePlateId === 'string') out.positivePlateId = profile.positivePlateId;
  if (typeof profile?.negativePlateId === 'string') out.negativePlateId = profile.negativePlateId;
  return out;
}

export function deriveParallelPlateCapacitor(profile) {
  const n = parseCapacitorNormalAxis(profile?.normalAxis);
  const V = Number(profile?.voltage);
  const d = Number(profile?.plateSeparation);
  const L = Number(profile?.plateLength);
  const W = Number(profile?.plateWidth);
  const eps = Number(profile?.permittivity);
  if (!n || !finite(V) || !(d > 0) || !(L > 0) || !(W > 0) || !(eps > 0)) return null;
  const area = L * W;
  const fieldMagnitude = V / d;       // 带符号：负电压即极性反转
  const unit = [0, 0, 0];
  unit[n.axis] = n.sign;
  const fieldVector = vscale(unit, fieldMagnitude);
  const capacitance = eps * area / d;
  return {
    normal: n,
    normalUnit: unit,
    area,
    electricField: fieldMagnitude,
    fieldVector,
    capacitance,
    charge: capacitance * V,
    energy: 0.5 * capacitance * V * V,
  };
}

/**
 * 严格校验一等电容器 profile。返回 errors/warnings/derived；任何 error 都 fail-closed。
 * 初版只支持轴对齐矩形板：normalAxis 必须是 ±x/±y/±z；几何 bounds 必须与板尺寸严格一致。
 */
export function validateParallelPlateCapacitorDefinition(profile, { fieldKind = 'electric', vector = null, bounds = null, cap = 1e6 } = {}) {
  const errors = [];
  const warnings = [];
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return { errors: ['缺少 parallelPlateCapacitor profile'], warnings, derived: null };
  }
  if (profile.schema !== 1) errors.push('profile.schema 必须为 1');
  if (profile.kind !== PARALLEL_PLATE_CAPACITOR_KIND) errors.push(`profile.kind 必须为 ${PARALLEL_PLATE_CAPACITOR_KIND}`);
  for (const k of Object.keys(profile)) {
    if (!PROFILE_KEYS.has(k)) errors.push(`未知电容器 profile 键 ${k}（倾斜/边缘场等未建模语义不得私塞）`);
  }
  if (fieldKind !== 'electric') errors.push('平行板电容器 profile 只能挂在电场 field=electric 上');
  const V = Number(profile.voltage);
  const d = Number(profile.plateSeparation);
  const L = Number(profile.plateLength);
  const W = Number(profile.plateWidth);
  const eps = Number(profile.permittivity);
  if (!finite(V) || Math.abs(V) > 1e6) errors.push('voltage 必须是有限数字且 |V|≤1e6 V（允许 0 作为无偏转负向对照）');
  if (!(d > 0) || d > 10) errors.push('plateSeparation 必须在 (0,10] m');
  if (!(L > 0) || L > 20) errors.push('plateLength 必须在 (0,20] m');
  if (!(W > 0) || W > 20) errors.push('plateWidth 必须在 (0,20] m');
  if (!(eps > 0) || eps > 1e-6) errors.push('permittivity 必须在 (0,1e-6] F/m（覆盖真空及常见教学介质）');
  const normal = parseCapacitorNormalAxis(profile.normalAxis);
  if (!normal) errors.push('normalAxis 必须是 ±x/±y/±z 的轴对齐带符号法向；倾斜极板初版不支持');
  if (profile.fringeField !== 'ignored') errors.push('fringeField 必须显式为 ignored；边缘场未建模，不得静默近似');
  if (profile.plateCollision != null && !['none', 'external-fixed-colliders'].includes(profile.plateCollision)) {
    errors.push('plateCollision 只能是 none 或 external-fixed-colliders');
  }
  if (profile.plateThickness != null && !(Number(profile.plateThickness) > 0 && Number(profile.plateThickness) <= 0.5)) {
    errors.push('plateThickness 必须在 (0,0.5] m');
  }
  for (const key of ['positivePlateId', 'negativePlateId']) {
    if (profile[key] != null && typeof profile[key] !== 'string') errors.push(`${key} 必须是实体 id 字符串`);
  }
  const derived = deriveParallelPlateCapacitor(profile);
  if (!errors.length && derived) {
    const Emag = Math.abs(derived.electricField);
    if (Emag > cap) errors.push(`E=V/d=${Emag.toExponential(3)} V/m 超出电场上限 ${cap}`);
    if (!Array.isArray(vector) || vector.length !== 3 || vector.some((x) => !finite(Number(x)))) {
      errors.push('电容器 vector 派生缓存缺失或非法；不得由运行时猜测');
    } else {
      const tol = Math.max(1e-9, 1e-7 * Math.max(1, Emag));
      for (let i = 0; i < 3; i++) {
        if (Math.abs(Number(vector[i]) - derived.fieldVector[i]) > tol) {
          errors.push(`vector[${i}] 与 V/d 派生值不一致（手写场向量不是第二权威）`);
          break;
        }
      }
    }
    const half = expectedCapacitorHalfExtents(profile);
    if (!bounds || bounds.shape !== 'box' || !Array.isArray(bounds.halfExtents) || bounds.halfExtents.length !== 3) {
      errors.push('电容器电场 bounds 必须是 box 且含 halfExtents');
    } else {
      for (let i = 0; i < 3; i++) {
        const tolB = Math.max(2e-6, 1e-6 * half[i]);
        if (Math.abs(Number(bounds.halfExtents[i]) - half[i]) > tolB) {
          errors.push(`bounds.halfExtents[${i}] 必须等于板几何半尺寸 ${half[i].toFixed(6)}；场体积不能脱离板尺寸`);
          break;
        }
      }
    }
    if (Emag < 1e-15) warnings.push('V=0：理想场为零，应无电容器偏转；这不是失能/缺参');
  }
  return { errors, warnings, derived };
}

export function isParallelPlateCapacitorField(ent) {
  return ent?.type === 'field' && ent?.params?.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND;
}
export function capacitorSceneMarked(doc) {
  return /capacitorDeflection|parallelPlateCapacitor|平行板电容|电容器偏转/i.test(
    `${doc?.meta?.title || ''}${doc?.name || ''}${(doc?.tags || []).join(' ')}`,
  );
}

function entityCenter(ent) {
  return Array.isArray(ent?.transform?.pos) ? ent.transform.pos.map(Number) : [0, 0, 0];
}
function rotIsZero(ent) {
  const r = ent?.transform?.rot;
  if (!Array.isArray(r)) return true;
  return r.every((x) => Math.abs(Number(x) || 0) < 1e-9);
}

function expectedPlateDims(profile) {
  const n = parseCapacitorNormalAxis(profile?.normalAxis);
  if (!n) return null;
  const dims = [Number(profile.plateLength), Number(profile.plateLength), Number(profile.plateLength)];
  const tangential = [0, 1, 2].filter((i) => i !== n.axis);
  dims[n.axis] = Number(profile.plateThickness ?? 0.04);
  dims[tangential[0]] = Number(profile.plateLength);
  dims[tangential[1]] = Number(profile.plateWidth);
  return dims;
}

function validateLinkedPlates(doc, profile, center, issues, warnings) {
  if (profile.plateCollision !== 'external-fixed-colliders') {
    warnings.push('极板未链接真实固定 collider：极板只是可视化理想化，粒子穿过板面不会被阻挡');
    return { positivePlate: null, negativePlate: null };
  }
  const pos = doc.entities.find((e) => e.id === profile.positivePlateId);
  const neg = doc.entities.find((e) => e.id === profile.negativePlateId);
  if (!pos || !neg) {
    issues.push('plateCollision=external-fixed-colliders 但 positivePlateId/negativePlateId 未解析到实体');
    return { positivePlate: pos || null, negativePlate: neg || null };
  }
  const n = capacitorNormalUnit(profile);
  const d = Number(profile.plateSeparation);
  const th = Number(profile.plateThickness ?? 0.04);
  const dims = expectedPlateDims(profile);
  for (const [label, plate, sign] of [['正极板', pos, -1], ['负极板', neg, +1]]) {
    if (plate.type !== 'box') issues.push(`${label} 必须是 box 固定碰撞板`);
    if (plate.physics?.body !== 'fixed') issues.push(`${label} 必须是 fixed 刚体碰撞板`);
    if (!rotIsZero(plate)) issues.push(`${label} 旋转非零；倾斜极板初版不支持`);
    const sc = Array.isArray(plate.transform?.scale) ? plate.transform.scale.map(Number) : [1, 1, 1];
    if (sc.some((x) => !Number.isFinite(x) || Math.abs(x - 1) > 1e-9)) {
      issues.push(`${label} transform.scale 必须保持 [1,1,1]；极板物理尺寸只允许由 profile/params 单源决定`);
    }
    const expectC = vadd(center, vscale(n, sign * (d / 2 + th / 2)));
    const pc = entityCenter(plate);
    for (let i = 0; i < 3; i++) {
      if (Math.abs(pc[i] - expectC[i]) > 2e-5) {
        issues.push(`${label} 中心与电容器 V/d 几何不一致（轴 ${AXES[i]}：${f3(pc[i])}≠${f3(expectC[i])}）`);
        break;
      }
    }
    const dimsActual = [plate.params?.sx, plate.params?.sy, plate.params?.sz].map(Number);
    for (let i = 0; i < 3; i++) {
      if (!(Math.abs(dimsActual[i] - dims[i]) <= 2e-5)) {
        issues.push(`${label} 尺寸与板长/板宽/厚度不一致（轴 ${AXES[i]}：${f3(dimsActual[i])}≠${f3(dims[i])}）`);
        break;
      }
    }
  }
  return { positivePlate: pos, negativePlate: neg };
}

/**
 * runtime/低层校验用：只核对电容器已声明的真实 fixed 极板 collider 结构，
 * 不要求场景同时是单粒子教学实验。plateCollision=external-fixed-colliders 时，
 * 丢板、非 fixed、旋转或非一致几何都必须成为硬错误，而不是只在解释层 unsupported。
 */
export function validateCapacitorLinkedPlateStructure(doc, profile, center) {
  const errors = [];
  const warnings = [];
  const info = validateLinkedPlates(doc || { entities: [] }, profile || {}, center || [0, 0, 0], errors, warnings);
  return { errors, warnings, ...info };
}

/** 识别单电容器+单带电粒子的严格偏转实验结构；不完整时返回 issues 而不是猜。 */
export function assessCapacitorLayout(doc, { enabledOnly = true } = {}) {
  const issues = [];
  const warnings = [];
  const entities = Array.isArray(doc?.entities) ? doc.entities : [];
  const caps = entities.filter(isParallelPlateCapacitorField).filter((f) => !enabledOnly || f.params?.enabled !== false);
  if (caps.length !== 1) {
    issues.push(caps.length ? `parallelPlateCapacitor 场数量为 ${caps.length}；本解释切片只支持单一电容器` : '未找到 parallelPlateCapacitor 场 profile');
  }
  const capacitor = caps[0] || null;
  const electricOthers = entities.filter((e) => e.type === 'field' && e.params?.field === 'electric' && e !== capacitor && (!enabledOnly || e.params?.enabled !== false));
  const magnetic = entities.filter((e) => e.type === 'field' && e.params?.field === 'magnetic' && (!enabledOnly || e.params?.enabled !== false));
  if (electricOthers.length) issues.push('存在额外电场区域；本切片不叠加手写电场，避免双场源歧义');
  if (magnetic.length) issues.push('存在磁场；本切片只解释纯电容器偏转');
  const particles = entities.filter((e) => e.physics?.charge && e.physics?.enabled !== false && Math.abs(Number(e.physics.charge.q)) > 0 && Number(e.physics.charge.mass) > 0);
  if (particles.length !== 1) issues.push(particles.length ? `带电粒子数量为 ${particles.length}；本切片只支持单粒子` : '缺少带电粒子');
  const particle = particles[0] || null;
  let validation = { errors: [], warnings: [], derived: null };
  let center = [0, 0, 0];
  let plateInfo = { positivePlate: null, negativePlate: null };
  if (capacitor) {
    validation = validateParallelPlateCapacitorDefinition(capacitor.params?.profile, {
      fieldKind: capacitor.params?.field,
      vector: capacitor.params?.vector,
      bounds: capacitor.params?.bounds,
      cap: 1e6,
    });
    issues.push(...validation.errors);
    warnings.push(...validation.warnings);
    center = Array.isArray(capacitor.params?.bounds?.center) ? capacitor.params.bounds.center.map(Number) : entityCenter(capacitor);
    if (!rotIsZero(capacitor)) issues.push('电容器场区域 transform.rot 非零；倾斜极板/斜场盒初版不支持，必须显式重建为轴对齐');
    plateInfo = validateLinkedPlates(doc, capacitor.params.profile, center, issues, warnings);
  }
  let beam = null;
  if (capacitor && particle && validation.derived) {
    const v0 = (particle.physics?.linvel || [0, 0, 0]).map(Number);
    const speed = vmag(v0);
    if (!(speed > 1e-6)) issues.push('粒子初速度为零，不能形成偏转实验');
    if ((particle.physics?.gravityScale ?? 1) !== 0) issues.push('粒子 gravityScale 必须为 0；否则偏转混合重力不再是纯电场实验');
    if (!rotIsZero(particle)) {
      // 粒子视觉旋转不影响点粒子，但保留说明而非误判。
      warnings.push('带电粒子实体自身旋转不影响点粒子积分');
    }
    if (speed > 1e-6 && validation.derived) {
      const normalAxis = validation.derived.normal.axis;
      let beamAxis = 0;
      for (let i = 0; i < 3; i++) if (Math.abs(v0[i]) > Math.abs(v0[beamAxis])) beamAxis = i;
      if (beamAxis === normalAxis || Math.abs(v0[normalAxis]) > 1e-5 * speed) {
        issues.push('初速度必须垂直于电容器法向轴；斜射/倾斜板初版不支持');
      } else {
        const beamSign = Math.sign(v0[beamAxis]) || 1;
        const unit = [0, 0, 0];
        unit[beamAxis] = beamSign;
        const b = capacitor.params.bounds;
        const min = b.center.map((x, i) => Number(x) - Number(b.halfExtents[i]));
        const max = b.center.map((x, i) => Number(x) + Number(b.halfExtents[i]));
        const p0 = entityCenter(particle);
        const coord = p0[beamAxis] * beamSign;
        const enterCoord = Math.min(min[beamAxis] * beamSign, max[beamAxis] * beamSign);
        const exitCoord = Math.max(min[beamAxis] * beamSign, max[beamAxis] * beamSign);
        if (!(coord < enterCoord - 1e-6)) issues.push('粒子必须从电容器场盒上游外部注入，不能出生在板间');
        beam = {
          axis: beamAxis, sign: beamSign, unit, vParallel: Math.abs(v0[beamAxis]), v0, speed,
          enterS: enterCoord - coord, exitS: exitCoord - coord,
          enterTime: (enterCoord - coord) / Math.abs(v0[beamAxis]),
          exitTime: (exitCoord - coord) / Math.abs(v0[beamAxis]),
          min, max,
        };
      }
    }
  }
  if (doc?.entities?.some((e) => e.type === 'rope' || e.type === 'pulley' || e.type === 'spring')) {
    issues.push('存在绳/滑轮/弹簧约束；本切片不是纯自由带电粒子');
  }
  let detector = null;
  if (!issues.length && beam) {
    const axis = beam.axis, sign = beam.sign;
    const exitCoord = (capacitor.params.bounds.center[axis] + capacitor.params.bounds.halfExtents[axis]) * sign;
    const downstream = entities.filter((e) => e.type === 'detector'
      && Array.isArray(e.transform?.pos)
      && e.transform.pos[axis] * sign > exitCoord + 1e-6);
    downstream.sort((a, b) => a.transform.pos[axis] * sign - b.transform.pos[axis] * sign);
    detector = downstream[0] || null;
    if (!detector) issues.push('缺少位于电容器下游的荧光探测屏，不能闭合命中证据链');
  }
  const layout = issues.length ? null : {
    capacitor, particle,
    profile: capacitor.params.profile,
    derived: validation.derived,
    center,
    bounds: capacitor.params.bounds,
    beam,
    detector,
    ...plateInfo,
    warnings,
  };
  return { layout, issues, warnings, capacitor, particle };
}

export function capacitorTheory(layout) {
  if (!layout?.derived || !layout?.beam || !layout?.particle) return null;
  const q = Number(layout.particle.physics.charge.q);
  const m = Number(layout.particle.physics.charge.mass);
  const E = layout.derived.electricField;
  const vp = layout.beam.vParallel;
  const a = q * E / m;                    // 沿 derived.fieldVector 方向的带符号加速度
  const tIn = layout.beam.exitTime - layout.beam.enterTime;
  const deflectionIn = 0.5 * a * tIn * tIn;
  const exitNormalVelocity = a * tIn;
  const exitSlope = exitNormalVelocity / vp;
  const Ls = layout.beam.exitS - layout.beam.enterS;
  const det = layout.detector || null;
  let screen = null;
  if (det && Array.isArray(det.transform?.pos)) {
    const axis = layout.beam.axis;
    const p0 = layout.particle.transform.pos.map(Number);
    const s0 = p0[axis] * layout.beam.sign;
    const sd = det.transform.pos[axis] * layout.beam.sign;
    const after = sd - (s0 + layout.beam.exitS);
    if (after > 0) {
      screen = {
        afterDistance: after,
        totalTime: layout.beam.exitTime + after / vp,
        deflection: deflectionIn + exitSlope * after,
        hitPosition: null,
      };
    }
  }
  return {
    q, m, chargeToMass: q / m,
    electricField: E,
    fieldVector: [...layout.derived.fieldVector],
    acceleration: a,
    transitTime: tIn,
    plateLengthAlongBeam: Ls,
    deflectionIn,
    exitNormalVelocity,
    exitSlope,
    exitAngleRad: Math.atan(exitSlope),
    screen,
    capacitance: layout.derived.capacitance,
    charge: layout.derived.charge,
    energy: layout.derived.energy,
    area: layout.derived.area,
  };
}

function linearFit(xs, ys) {
  const n = xs.length;
  const sx = xs.reduce((a, x) => a + x, 0);
  const sy = ys.reduce((a, y) => a + y, 0);
  const sxx = xs.reduce((a, x) => a + x * x, 0);
  const sxy = xs.reduce((a, x, i) => a + x * ys[i], 0);
  const den = n * sxx - sx * sx;
  if (Math.abs(den) < 1e-14) return null;
  const slope = (n * sxy - sx * sy) / den;
  const intercept = (sy - slope * sx) / n;
  const res = xs.map((x, i) => ys[i] - (slope * x + intercept));
  return { slope, intercept, residuals: res, maxAbsResidual: Math.max(...res.map(Math.abs)), rmse: Math.sqrt(res.reduce((a, x) => a + x * x, 0) / n) };
}

function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[3] / M[i][i]);
}

function quadraticFit(xs, ys) {
  // 平移/缩放到 z=(x-xm)/sc，避免秒/米尺度造成病态；返回对原 x 的系数导数工具。
  const xm = xs.reduce((a, x) => a + x, 0) / xs.length;
  const sc = Math.max(1e-6, Math.max(...xs.map((x) => Math.abs(x - xm))));
  const z = xs.map((x) => (x - xm) / sc);
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const b = [0, 0, 0];
  for (let i = 0; i < z.length; i++) {
    const row = [z[i] * z[i], z[i], 1];
    for (let r = 0; r < 3; r++) {
      b[r] += row[r] * ys[i];
      for (let c = 0; c < 3; c++) A[r][c] += row[r] * row[c];
    }
  }
  const sol = solve3(A, b);
  if (!sol) return null;
  const [a2z, a1z, a0] = sol;
  const pred = xs.map((x, i) => a2z * z[i] * z[i] + a1z * z[i] + a0);
  const residuals = ys.map((y, i) => y - pred[i]);
  return {
    xm, sc, a2z, a1z, a0,
    curvature: a2z / (sc * sc),       // u = curvature*s² + ...
    slopeAt: (x) => 2 * a2z * (x - xm) / (sc * sc) + a1z / sc,
    residuals,
    maxAbsResidual: Math.max(...residuals.map(Math.abs)),
    rmse: Math.sqrt(residuals.reduce((a, x) => a + x * x, 0) / xs.length),
  };
}

function insideBox(pos, bounds, pad = 0) {
  const c = bounds.center, h = bounds.halfExtents;
  for (let i = 0; i < 3; i++) {
    if (pos[i] < c[i] - h[i] - pad || pos[i] > c[i] + h[i] + pad) return false;
  }
  return true;
}

function collectHit(detectorReadings, detector, particle) {
  if (!detectorReadings || typeof detectorReadings.get !== 'function' || !detector || !particle) return null;
  const hits = (detectorReadings.get(detector.id) || {}).hits || [];
  return hits.find((h) => h && h.particleId === particle.id) || null;
}

/**
 * 独立测量：不用 V/d 公式写位置。
 * - 板内按梁向坐标 s 对横向偏移 u 做二次最小二乘，曲率→a=2·curvature·v∥²；
 * - 板外做直线拟合并报告残差/漂移；
 * - 出口速度方向由板内末端速度样本估计；
 * - 屏读数只作为 runtime 探测器命中账对照。
 */
export function measureCapacitorDeflection(series, layout, detectorReadings = null) {
  const measurementIssues = [];
  if (!Array.isArray(series) || series.length < 10) measurementIssues.push('轨迹序列不足 10 帧');
  if (!layout?.beam) measurementIssues.push('缺少严格电容器布局');
  if (measurementIssues.length) return { measurementIssues };
  const byId = series.filter((r) => r && r.id === layout.particle.id && Array.isArray(r.pos) && Array.isArray(r.vel));
  const plain = series.filter((r) => r && Array.isArray(r.pos) && Array.isArray(r.vel));
  const data = byId.length >= 10 ? byId : plain;
  if (data.length < 10) return { measurementIssues: [...measurementIssues, `粒子轨迹样本不足（${data.length}<10）`] };
  const p0 = layout.particle.transform.pos.map(Number);
  const axis = layout.beam.axis;
  const sign = layout.beam.sign;
  // 测量坐标必须始终是结构法向 normalAxis 的世界方向；正负 V/q 只决定带符号
  // 加速度/偏移，不能让测量坐标随 fieldVector 翻转。否则反电压会把同一个世界系
  // 下正确的负偏转换算成正数，理论与实测各用一套符号（P0-1 回归钉死）。
  const normalUnit = layout.derived.normalUnit;
  const tangentAxis = [0, 1, 2].find((i) => i !== axis && i !== layout.derived.normal.axis);
  const minS = layout.bounds.center[axis] * sign - layout.bounds.halfExtents[axis];
  const maxS = layout.bounds.center[axis] * sign + layout.bounds.halfExtents[axis];
  const samples = data.map((r) => {
    const ds = vsub(r.pos.map(Number), p0);
    return {
      t: Number(r.t), pos: r.pos.map(Number), vel: r.vel.map(Number),
      sCoord: r.pos[axis] * sign,
      s: vdot(ds, layout.beam.unit),
      u: vdot(ds, normalUnit),
      w: r.pos[tangentAxis] - p0[tangentAxis],
      inside: insideBox(r.pos.map(Number), layout.bounds, -1e-6),
    };
  }).sort((a, b) => a.t - b.t);
  const inside = samples.filter((r) => r.inside && r.s > 0.01);
  const exitBoundary = maxS - p0[axis] * sign;
  const after = samples.filter((r) => !r.inside && r.s > exitBoundary + 0.025);
  if (inside.length < 8) measurementIssues.push(`板内样本不足（${inside.length}<8）`);
  if (after.length < 5) measurementIssues.push(`板外直线样本不足（${after.length}<5）`);
  const out = { measurementIssues, insideCount: inside.length, afterCount: after.length };
  if (inside.length >= 8) {
    const st = linearFit(inside.map((r) => r.t), inside.map((r) => r.s));
    const qf = quadraticFit(inside.map((r) => r.s), inside.map((r) => r.u));
    if (!st || !qf) measurementIssues.push('板内最小二乘拟合奇异');
    else {
      const vParallelMeasured = st.slope;
      const accelerationMeasured = 2 * qf.curvature * vParallelMeasured * vParallelMeasured;
      const sExitMeas = Math.max(...inside.map((r) => r.s));
      const exitSlopeMeasured = qf.slopeAt(sExitMeas);
      Object.assign(out, {
        vParallelMeasured,
        vParallelResidual: st.maxAbsResidual,
        accelerationMeasured,
        parabolicRmse: qf.rmse,
        parabolicMaxResidual: qf.maxAbsResidual,
        exitSlopeMeasured,
        exitAngleMeasuredRad: Math.atan(exitSlopeMeasured),
      });
    }
  }
  if (after.length >= 5) {
    const lf = linearFit(after.map((r) => r.s), after.map((r) => r.u));
    const wf = linearFit(after.map((r) => r.s), after.map((r) => r.w));
    if (!lf || !wf) measurementIssues.push('板外直线拟合奇异');
    else Object.assign(out, {
      postSlopeMeasured: lf.slope,
      postLinearRmse: lf.rmse,
      postLinearMaxResidual: lf.maxAbsResidual,
      transverseDriftMax: Math.max(...after.map((r) => Math.abs(r.w))),
      sidewaysSlope: wf.slope,
    });
  }
  const det = layout.detector || null;
  const screenHit = collectHit(detectorReadings, det, layout.particle);
  if (det) {
    out.screenHit = screenHit;
    if (!screenHit) measurementIssues.push('荧光屏没有该粒子的命中记录');
    else if (Array.isArray(screenHit.pos)) {
      const ds = vsub(screenHit.pos.map(Number), p0);
      out.screenDeflectionMeasured = vdot(ds, normalUnit);
    }
  }
  return out;
}

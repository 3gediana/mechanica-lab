// em-magnetic-bottle.js — R10/O-007 连续二次磁瓶场与磁镜测量纯函数层。
// 物理场唯一权威解析形（场盒局部坐标，轴沿 x）：
//   Bx = B0 + s k x² - s (k/2)(y²+z²),  By = -s k x y,  Bz = -s k x z
// 其中 s=sign(B0)。直接求偏导可得 div B=0、curl B=0（真空近轴近似）。
// 盒外截断为零是显式教学理想化；测量只消费真实轨迹，理论只作对照。

export const MAGNETIC_BOTTLE_KIND = 'quadraticMagneticBottleX';
const EPS = 1e-12;

export function vec3(v) {
  return Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x) => Number.isFinite(Number(x)))
    ? [Number(v[0]), Number(v[1]), Number(v[2])] : null;
}
export function norm3(a) { return Math.hypot(a?.[0] || 0, a?.[1] || 0, a?.[2] || 0); }
export function dot3(a, b) { return (a?.[0] || 0) * (b?.[0] || 0) + (a?.[1] || 0) * (b?.[1] || 0) + (a?.[2] || 0) * (b?.[2] || 0); }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function median(xs) {
  const a = (xs || []).filter(Number.isFinite).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function isMagneticBottleField(ent) {
  return ent?.type === 'field' && ent?.params?.field === 'magnetic'
    && ent?.params?.profile?.kind === MAGNETIC_BOTTLE_KIND;
}

// 严格 schema 校验：profile 与 vector 是同一中心场的一体两面，禁止双源漂移。
// vector=[B0,0,0]，B0 可正可负；曲率 k 非负，k=0 是显式均匀退化对照。
export function validateMagneticBottleDefinition(rawProfile, { fieldKind, vector, bounds, cap = 10 } = {}) {
  const errors = [];
  if (rawProfile === undefined || rawProfile === null) return { profile: null, errors };
  if (!rawProfile || typeof rawProfile !== 'object' || Array.isArray(rawProfile)) {
    return { profile: null, errors: ['profile 必须是对象'] };
  }
  const allowed = new Set(['schema', 'version', 'kind', 'curvatureK']);
  const unknown = Object.keys(rawProfile).filter((k) => !allowed.has(k));
  if (unknown.length) errors.push(`profile 含未知键 ${unknown.join('/')}`);
  if ((rawProfile.schema ?? rawProfile.version ?? 1) !== 1) errors.push('profile.schema/version 只支持 1');
  if (rawProfile.kind !== MAGNETIC_BOTTLE_KIND) errors.push(`profile.kind 必须是 ${MAGNETIC_BOTTLE_KIND}`);
  const k = rawProfile.curvatureK;
  if (!(typeof k === 'number' && Number.isFinite(k) && k >= 0 && k <= 100)) errors.push('profile.curvatureK 必须是 0~100 T/m² 的有限 number');
  if (fieldKind !== 'magnetic') errors.push('连续二次磁瓶 profile 只能用于 magnetic 场');
  const v = vec3(vector) || [0, 0, 0];
  if (!(Math.abs(v[0]) > 1e-12)) errors.push('磁瓶中心场 vector.x（B0）必须非零');
  if (Math.abs(v[1]) > 1e-9 || Math.abs(v[2]) > 1e-9) errors.push('磁瓶中心场 vector 必须严格沿 x 轴（y/z 分量为零）');
  if (Math.abs(v[0]) > cap) errors.push(`磁瓶中心场超过 ${cap}T 上限`);
  const he = vec3(bounds?.halfExtents) || [0, 0, 0];
  if (!vec3(bounds?.center)) errors.push('磁瓶 bounds.center 必须显式给出：中心是磁场相位/盒包含同一权威，不允许隐式回退');
  if (Number.isFinite(k) && k > 0 && he.every((x) => x > 0) && Math.abs(v[0]) > 1e-12) {
    // 在盒角点做有界截断审计：一是中心轴符号不得在盒内反转（近轴模型边界），
    // 二是完整矢量模不得突破磁场接口上限。越界不是静默 clamp，而是 schema 非法。
    const rr2 = he[1] * he[1] + he[2] * he[2];
    const minAxialMag = Math.abs(v[0]) - 0.5 * k * rr2;
    if (!(minAxialMag > 1e-9)) errors.push('二次磁瓶在盒内中心平面会发生 Bx 反号：超出近轴单井近似，请减小径向盒或曲率');
    let maxB2 = 0;
    for (const sx of [-he[0], 0, he[0]]) for (const sy of [-he[1], he[1]]) for (const sz of [-he[2], he[2]]) {
      const sgn = Math.sign(v[0]) || 1;
      const bx = v[0] + sgn * k * sx * sx - sgn * 0.5 * k * (sy * sy + sz * sz);
      const by = -sgn * k * sx * sy;
      const bz = -sgn * k * sx * sz;
      maxB2 = Math.max(maxB2, bx * bx + by * by + bz * bz);
    }
    if (Math.sqrt(maxB2) > cap + 1e-9) errors.push(`磁瓶盒内峰值 |B|=${Math.sqrt(maxB2).toFixed(3)}T 超过 ${cap}T 上限`);
  }
  if (errors.length) return { profile: null, errors };
  return {
    profile: { schema: 1, kind: MAGNETIC_BOTTLE_KIND, curvatureK: +k.toPrecision(12) },
    errors: [],
  };
}

export function magneticBottleCenter(params, fallbackPos = [0, 0, 0]) {
  return vec3(params?.bounds?.center) || vec3(fallbackPos) || [0, 0, 0];
}

// 在假定调用者已做盒包含判断后采样连续磁瓶。pos 为世界坐标；center 为 bounds.center。
export function sampleMagneticBottleLocal(params, pos, out = [0, 0, 0]) {
  const c = vec3(params?.bounds?.center);
  if (!c) { out[0] = 0; out[1] = 0; out[2] = 0; return out; }   // fail-closed：绝不把缺 center 伪装成原点磁瓶
  const x = pos[0] - c[0], y = pos[1] - c[1], z = pos[2] - c[2];
  const b0 = Number(params?.vector?.[0]) || 0;
  const kk = Number(params?.profile?.curvatureK) || 0;
  const sg = Math.sign(b0) || 1;
  out[0] = b0 + sg * kk * x * x - sg * 0.5 * kk * (y * y + z * z);
  out[1] = -sg * kk * x * y;
  out[2] = -sg * kk * x * z;
  return out;
}

// 数值审计：中心差分计算 div/curl。解析上恒等于零；误差只应随差分步长/机器精度变化。
export function auditMagneticBottleDivCurl(params, at = [0, 0, 0], h = 1e-4) {
  const c = magneticBottleCenter(params);
  const base = [c[0] + (at[0] || 0), c[1] + (at[1] || 0), c[2] + (at[2] || 0)];
  const smp = (p) => sampleMagneticBottleLocal(params, p, [0, 0, 0]);
  const d = (axis, comp) => {
    const pa = [...base], pb = [...base];
    pa[axis] += h; pb[axis] -= h;
    return (smp(pa)[comp] - smp(pb)[comp]) / (2 * h);
  };
  const div = d(0, 0) + d(1, 1) + d(2, 2);
  const curl = [
    d(1, 2) - d(2, 1),
    d(2, 0) - d(0, 2),
    d(0, 1) - d(1, 0),
  ];
  return { div, curl, maxAbsDiv: Math.abs(div), maxAbsCurl: norm3(curl) };
}

export function fieldBoxOf(ent) {
  const b = ent?.params?.bounds || {};
  const center = vec3(b.center) || vec3(ent?.transform?.pos);
  const half = vec3(b.halfExtents);
  if (!center || !half || half.some((x) => !(x > 0))) return null;
  return {
    center,
    half,
    min: [center[0] - half[0], center[1] - half[1], center[2] - half[2]],
    max: [center[0] + half[0], center[1] + half[1], center[2] + half[2]],
  };
}
export function pointInBox(pos, box, tol = 0) {
  return !!box && pos.every((x, i) => x >= box.min[i] - tol && x <= box.max[i] + tol);
}

function chargedParticlesOf(doc) {
  return ((doc && doc.entities) || []).filter((e) => e && e.visible !== false
    && e.physics?.body === 'dynamic'
    && Number.isFinite(Number(e.physics?.charge?.q))
    && Math.abs(Number(e.physics.charge.q)) > 0);
}
function enabled(f) { return f?.params?.enabled !== false; }

/** 磁镜切片结构识别。负向关场/均匀退化仍保持 layout，由 issues 诚实说明。 */
export function assessMagneticMirrorLayout(doc, { enabledOnly = true } = {}) {
  const ents = ((doc && doc.entities) || []).filter((e) => e && e.visible !== false);
  const issues = [];
  const fieldsAll = ents.filter((e) => e.type === 'field');
  const fields = enabledOnly ? fieldsAll.filter(enabled) : fieldsAll;
  const bottles = fields.filter(isMagneticBottleField);
  const magnetic = fields.filter((e) => e.params?.field === 'magnetic');
  const electric = fields.filter((e) => e.params?.field === 'electric');
  const charged = chargedParticlesOf(doc);
  const otherDynamic = ents.filter((e) => e.physics?.body === 'dynamic' && !charged.includes(e));
  const constrained = ents.filter((e) => ['rope', 'rod', 'spring', 'pulley', 'track', 'ramp'].includes(e.type) || (Array.isArray(e.joints) && e.joints.length));
  if (charged.length !== 1) issues.push(charged.length ? `存在 ${charged.length} 个带电粒子，多粒子干扰不属于单粒子磁镜切片` : '缺少带电粒子');
  if (bottles.length !== 1) issues.push(bottles.length ? '存在多个连续磁瓶场，叠加不属于本切片' : '缺少连续二次磁瓶磁场');
  if (magnetic.length !== bottles.length) issues.push('存在额外匀强/未知 profile 磁场，不能保证单一连续磁瓶');
  if (electric.length) issues.push('存在电场区域：电场会做功并破坏纯磁镜能量前提');
  if (otherDynamic.length) issues.push('存在额外动态体，场景不是单粒子纯磁镜切片');
  if (constrained.length) issues.push('存在绳/杆/弹簧/导轨等机械约束，不是自由带电粒子');

  const particle = charged[0] || null;
  const bottle = bottles[0] || null;
  let layout = null;
  if (particle && bottle) {
    const p = bottle.params;
    const box = fieldBoxOf(bottle);
    const q = Number(particle.physics?.charge?.q);
    const mass = Number(particle.physics?.charge?.mass ?? particle.physics?.mass);
    const pos0 = vec3(particle.transform?.pos) || [0, 0, 0];
    const v0 = vec3(particle.physics?.linvel) || [0, 0, 0];
    const B0v = sampleMagneticBottleLocal(p, pos0, [0, 0, 0]);
    const B0 = norm3(B0v);
    const b0Signed = Number(p.vector?.[0]) || 0;
    const axisSign = Math.sign(b0Signed) || 1;
    const speed0 = norm3(v0);
    const vx0 = v0[0];
    // v⊥ 按局部瞬时 B 分解；磁瓶轴近 x，中心处二者一致。
    const bHat0 = B0 > EPS ? B0v.map((x) => x / B0) : [axisSign, 0, 0];
    const vparVec0 = dot3(v0, bHat0);
    const vperp0 = Math.sqrt(Math.max(0, speed0 * speed0 - vparVec0 * vparVec0));
    const pitchSinSq = speed0 > EPS ? (vperp0 * vperp0) / (speed0 * speed0) : 0;
    const kk = Number(p.profile?.curvatureK) || 0;
    const enabledNow = enabled(bottle);
    if (!enabledNow) issues.push('磁瓶磁场被关闭：洛伦兹力消失，轨迹应退化为直线');
    if (!(B0 > EPS)) issues.push('粒子初始位置磁感应强度为零，无法定义投掷角/磁矩');
    if (!(Math.abs(q) > EPS) || !(mass > EPS)) issues.push('粒子电荷/质量非法');
    if (!(speed0 > 1e-6)) issues.push('粒子初速度为零，不能形成磁镜输运');
    if (!(vperp0 > 1e-6)) issues.push('初速度垂直分量为零：μ=0，不存在磁镜反射机制');
    if (!(kk > 0)) issues.push('曲率 k=0：连续磁瓶退化为均匀磁场，理论上没有镜向收敛/反射');
    if (!box) issues.push('磁瓶盒边界非法');
    else if (!pointInBox(pos0, box, 1e-8)) issues.push('粒子初始位置不在磁瓶场盒内');
    const bMirrorTheory = pitchSinSq > EPS ? B0 / pitchSinSq : Infinity;
    const axialMirrorX = kk > EPS && Number.isFinite(bMirrorTheory)
      ? Math.sqrt(Math.max(0, (bMirrorTheory - Math.abs(b0Signed)) / kk)) : null;
    const xEnd = box ? box.half[0] : Infinity;
    const bEnd = box ? Math.abs(b0Signed) + kk * xEnd * xEnd : Infinity;
    const lossConeSinSq = B0 > EPS && Number.isFinite(bEnd) ? B0 / bEnd : 0;
    const trappedPredicted = kk > 0 && pitchSinSq > lossConeSinSq && axialMirrorX != null && box && axialMirrorX < xEnd;
    layout = {
      particle, bottle, q, mass, pos0, v0, speed0,
      B0vec: B0v, B0, bHat0, axisSign, curvatureK: kk,
      vx0, vParallel0: vparVec0, vPerp0: vperp0,
      pitchSinSq, pitchAngleDeg: Math.asin(Math.sqrt(Math.max(0, Math.min(1, pitchSinSq)))) * 180 / Math.PI,
      bMirrorTheory, axialMirrorX, bEnd, lossConeSinSq, trappedPredicted,
      fieldBox: box, enabled: enabledNow,
      marked: /磁镜|磁瓶|magneticMirror|magneticBottle/i.test(`${doc?.name || ''}${(doc?.tags || []).join(' ')}`),
    };
  }
  return { layout, issues, charged, bottles, electric };
}

export function magneticMirrorTheory(layout) {
  if (!layout || !(layout.B0 > EPS) || !(layout.mass > EPS)) return null;
  const mu0 = layout.mass * layout.vPerp0 * layout.vPerp0 / (2 * layout.B0);
  return {
    B0: layout.B0,
    pitchSinSq: layout.pitchSinSq,
    pitchAngleDeg: layout.pitchAngleDeg,
    mirrorCondition: 'sin²θ0 = B0/Bmirror',
    Bmirror: layout.bMirrorTheory,
    axialMirrorX: layout.axialMirrorX,
    lossConeSinSq: layout.lossConeSinSq,
    criticalPitchAngleDeg: Math.asin(Math.sqrt(Math.max(0, Math.min(1, layout.lossConeSinSq)))) * 180 / Math.PI,
    mu0,
    cyclotronOmegaCenter: Math.abs(layout.q) * layout.B0 / layout.mass,
    handednessSign: -Math.sign(layout.q * (layout.B0vec[0] || 1)) || 0,
    trappedPredicted: layout.trappedPredicted,
  };
}

function finiteRows(series) {
  return (series || []).filter((r) => r && Number.isFinite(Number(r.t))
    && Array.isArray(r.pos) && r.pos.every((x) => Number.isFinite(Number(x)))
    && Array.isArray(r.vel) && r.vel.every((x) => Number.isFinite(Number(x))))
    .map((r) => ({ t: Number(r.t), pos: r.pos.map(Number), vel: r.vel.map(Number), speed: Number.isFinite(Number(r.speed)) ? Number(r.speed) : norm3(r.vel) }))
    .sort((a, b) => a.t - b.t);
}

function insideSampledBottle(params, pos) {
  const box = fieldBoxOf({ params });
  return pointInBox(pos, box, 1e-9);
}

function sampleRows(rows, layout) {
  const params = layout.bottle.params;
  return rows.map((r) => {
    const inField = insideSampledBottle(params, r.pos);
    const B = inField ? sampleMagneticBottleLocal(params, r.pos, [0, 0, 0]) : [0, 0, 0];
    const Bmag = norm3(B);
    const bHat = Bmag > EPS ? B.map((x) => x / Bmag) : [0, 0, 0];
    const vpar = dot3(r.vel, bHat);
    const vperp2 = Math.max(0, r.speed * r.speed - vpar * vpar);
    const mu = Bmag > EPS ? layout.mass * vperp2 / (2 * Bmag) : NaN;
    return { ...r, B, Bmag, bHat, vpar, vperp2, mu, inField };
  });
}

/**
 * 独立测量磁镜：转折点只从轨迹位置/速度序列的平行速度符号反转提取；
 * 理论 mirror condition 不参与事件检测。μ 是诊断性近似不变量，不做任何约束回写。
 */
export function measureMagneticMirrorSeries(series, layout) {
  const out = {
    supportedMeasurement: false, measurementIssues: [],
    sampleCount: 0, duration: 0,
    turningPoints: [], reflectionCount: 0, halfPeriods: [], roundTrips: [],
    meanHalfPeriod: null, meanRoundTrip: null,
    mirrorBMeasuredMean: null, mirrorBMeasuredSpreadPct: null, mirrorConditionErrorPct: null,
    muInitial: null, muFinal: null, muDriftRel: null, muRangeRel: null, muMean: null,
    speedInitial: null, speedFinal: null, speedDriftRel: null,
    escaped: false, escapeSide: 0, samplesInFieldRel: 1,
    handednessExpected: magneticMirrorTheory(layout)?.handednessSign || 0,
    handednessMeasured: 0, transversePhaseNet: 0,
  };
  if (!layout || !layout.bottle) {
    out.measurementIssues.push('缺少磁瓶 layout');
    return out;
  }
  const rows0 = finiteRows(series);
  if (rows0.length < 40) {
    out.measurementIssues.push('磁镜解释需要运行录制粒子轨迹/速度序列');
    return out;
  }
  const rows = sampleRows(rows0, layout);
  out.sampleCount = rows.length;
  out.duration = rows[rows.length - 1].t - rows[0].t;
  out.samplesInFieldRel = rows.filter((r) => r.inField).length / rows.length;
  const insideRows = rows.filter((r) => r.inField && r.Bmag > 1e-9);
  if (insideRows.length < 35) {
    out.measurementIssues.push('场盒内有效样本不足，不能测量磁镜转折');
    return out;
  }

  // 平行速度过零：线性插值求转折点。0.18s 去抖只合并同一次回转附近的数值抖动，
  // 不影响约秒级的真实磁镜往返节拍。
  const crossings = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (!(a.inField && b.inField)) continue;
    const va = a.vpar, vb = b.vpar;
    if (!(Number.isFinite(va) && Number.isFinite(vb))) continue;
    if (Math.abs(va) < 1e-10 || Math.abs(vb) < 1e-10 || va * vb > 0) continue;
    const u = Math.abs(vb - va) > EPS ? Math.max(0, Math.min(1, -va / (vb - va))) : 0.5;
    const pos = [0, 1, 2].map((k) => a.pos[k] + (b.pos[k] - a.pos[k]) * u);
    const vel = [0, 1, 2].map((k) => a.vel[k] + (b.vel[k] - a.vel[k]) * u);
    const B = sampleMagneticBottleLocal(layout.bottle.params, pos, [0, 0, 0]);
    const Bmag = norm3(B);
    const t = a.t + (b.t - a.t) * u;
    const direction = vb > va ? 1 : -1;   // v∥ 由负到正/正到负
    if (crossings.length && t - crossings[crossings.length - 1].t < 0.18) {
      // 同一次转折附近的抖动：保留 |vpar| 更接近零的样本。
      const old = crossings[crossings.length - 1];
      if (Math.abs(vb - va) < Math.abs(old.slopeAbs)) crossings[crossings.length - 1] = { t, pos, vel, B, Bmag, direction, slopeAbs: Math.abs(vb - va) };
    } else {
      crossings.push({ t, pos, vel, B, Bmag, direction, slopeAbs: Math.abs(vb - va) });
    }
  }
  out.turningPoints = crossings.map((c, ix) => ({
    index: ix + 1, t: c.t, x: c.pos[0], pos: [...c.pos], Bmag: c.Bmag,
    side: Math.sign(c.pos[0] - layout.fieldBox.center[0]) || 0,
    direction: c.direction,
  }));
  out.reflectionCount = out.turningPoints.length;
  for (let i = 1; i < crossings.length; i++) out.halfPeriods.push(crossings[i].t - crossings[i - 1].t);
  for (let i = 2; i < crossings.length; i++) out.roundTrips.push(crossings[i].t - crossings[i - 2].t);
  out.meanHalfPeriod = median(out.halfPeriods);
  out.meanRoundTrip = median(out.roundTrips);
  const Bs = crossings.map((c) => c.Bmag).filter((x) => x > EPS);
  if (Bs.length) {
    out.mirrorBMeasuredMean = Bs.reduce((a, x) => a + x, 0) / Bs.length;
    const spread = Math.max(...Bs) - Math.min(...Bs);
    out.mirrorBMeasuredSpreadPct = 100 * spread / out.mirrorBMeasuredMean;
    out.mirrorConditionErrorPct = Number.isFinite(layout.bMirrorTheory)
      ? 100 * Math.abs(out.mirrorBMeasuredMean - layout.bMirrorTheory) / layout.bMirrorTheory : null;
  }

  const active = insideRows.filter((r) => r.speed > 1e-7 && Number.isFinite(r.mu));
  if (active.length) {
    const mus = active.map((r) => r.mu);
    const speeds = active.map((r) => r.speed);
    out.muInitial = mus[0];
    out.muFinal = mus[mus.length - 1];
    out.muMean = mus.reduce((a, x) => a + x, 0) / mus.length;
    out.muDriftRel = Math.abs(mus[mus.length - 1] - mus[0]) / Math.max(Math.abs(mus[0]), EPS);
    out.muRangeRel = (Math.max(...mus) - Math.min(...mus)) / Math.max(Math.abs(out.muMean), EPS);
    out.speedInitial = speeds[0];
    out.speedFinal = speeds[speeds.length - 1];
    out.speedDriftRel = (Math.max(...speeds) - Math.min(...speeds)) / Math.max(speeds.reduce((a, x) => a + x, 0) / speeds.length, EPS);
  }

  // 回旋手性独立从横向速度相位 atan2(vz,vy) 展开测量；理论只给期望符号。
  // x 轴近轴场中 v⊥ 基本位于 yz 平面，磁镜缓慢力不会系统性反转这个相位方向。
  {
    let acc = 0, prev = null, unwrapped = 0;
    for (const r of insideRows) {
      const vy = r.vel[1], vz = r.vel[2];
      if (Math.hypot(vy, vz) < 0.08 * Math.max(1e-9, r.speed)) continue;
      const a = Math.atan2(vz, vy);
      if (prev != null) {
        let da = a - prev;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        acc += da;
        unwrapped = acc;
      }
      prev = a;
    }
    out.transversePhaseNet = unwrapped;
    out.handednessMeasured = Math.abs(unwrapped) > 0.8 ? Math.sign(unwrapped) : 0;
  }

  // 逃逸不是“出界即假失败”：只有穿过场盒 x 端后没有再出现转折，才是 loss-cone 逃逸证据。
  const xMin = layout.fieldBox.min[0], xMax = layout.fieldBox.max[0];
  let firstExit = null;
  for (const r of rows) {
    if (r.pos[0] < xMin - 1e-7 || r.pos[0] > xMax + 1e-7) { firstExit = r; break; }
  }
  if (firstExit) {
    out.escaped = crossings.length === 0 || firstExit.t > crossings[crossings.length - 1].t;
    out.escapeSide = firstExit.pos[0] > xMax ? 1 : -1;
  }

  if (layout.curvatureK <= EPS) out.measurementIssues.push('k=0 均匀磁场不存在磁镜转折；不应测得反射');
  if (out.reflectionCount < 3) out.measurementIssues.push(`独立轨迹只测得 ${out.reflectionCount} 次 v∥ 符号反转，反射周期证据不足`);
  if (out.samplesInFieldRel < 0.98 && !out.escaped) out.measurementIssues.push('轨迹样本明显离开连续磁瓶场盒，不能按完整磁镜序列解释');
  out.supportedMeasurement = out.measurementIssues.length === 0;
  return out;
}

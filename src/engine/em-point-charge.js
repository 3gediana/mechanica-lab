// em-point-charge.js — R10/O-007 一等有限均匀带电球（point charge/source charge）profile、
// 卢瑟福散射结构识别、理论对照与轨迹独立测量。
// 物理唯一权威：真空中/介质内半径 a 的固定均匀带电球，总电荷 Q。
//   球外 E(r)=kQ rvec/r^3；球内 E(r)=kQ rvec/a^3；k=1/(4πɛ)
// 两式在 r=a 连续，r=0 处 E=0，避免点奇异。boundary=unbounded 表示全空间采样，
// 不做有限盒截断；也不允许用矩形盒外 E=0 的伪边界偷换库伦远场。
// Runtime 只允许把这份 E 送进 Boris q(E+v×B)；本模块绝不手写中心力或双曲线轨迹。

export const POINT_CHARGE_KIND = 'pointCharge';
export const POINT_CHARGE_BOUNDARY_UNBOUNDED = 'unbounded';
export const VACUUM_PERMITTIVITY_PC = 8.8541878128e-12;
const EPS = 1e-12;

const PROFILE_KEYS = new Set([
  'schema', 'kind', 'charge', 'radius', 'permittivity', 'center', 'sourceEntityId', 'boundary',
]);

export function vec3pc(v) {
  return Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x)))
    ? [Number(v[0]), Number(v[1]), Number(v[2])] : null;
}
export function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function scale3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
export function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function norm3(a) { return Math.hypot(a?.[0] || 0, a?.[1] || 0, a?.[2] || 0); }
function clamp01(x) { return Math.max(-1, Math.min(1, x)); }

export function normalizePointChargeProfile(profile) {
  return {
    schema: 1,
    kind: POINT_CHARGE_KIND,
    charge: Number(profile?.charge),
    radius: Number(profile?.radius),
    permittivity: Number(profile?.permittivity),
    center: vec3pc(profile?.center) ? vec3pc(profile.center) : null,
    sourceEntityId: typeof profile?.sourceEntityId === 'string' ? profile.sourceEntityId : '',
    boundary: String(profile?.boundary || ''),
  };
}

export function derivePointCharge(profile) {
  const Q = Number(profile?.charge);
  const a = Number(profile?.radius);
  const eps = Number(profile?.permittivity);
  const center = vec3pc(profile?.center);
  if (!Number.isFinite(Q) || !(a > 0) || !(eps > 0) || !center) return null;
  const k = 1 / (4 * Math.PI * eps);
  return {
    Q, a, eps, center: [...center], k,
    kQ: k * Q,
    surfaceField: Math.abs(k * Q) / (a * a),
    centerPotential: 1.5 * k * Q / a,
  };
}

/**
 * 严格 profile/field params 校验。vector 对点电荷没有物理意义：只准为精确零占位，
 * 禁止把 vector 当第二个手写场源。bounds 必须显式 shape=allSpace 且 center 与 profile.center一致。
 */
export function validatePointChargeDefinition(profile, { fieldKind = 'electric', vector = null, bounds = null, cap = 1e6 } = {}) {
  const errors = [];
  const warnings = [];
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return { errors: ['缺少 pointCharge profile'], warnings, derived: null };
  }
  if (profile.schema !== 1) errors.push('profile.schema 必须为 1');
  if (profile.kind !== POINT_CHARGE_KIND) errors.push(`profile.kind 必须为 ${POINT_CHARGE_KIND}`);
  for (const k of Object.keys(profile)) {
    if (!PROFILE_KEYS.has(k)) errors.push(`未知 pointCharge profile 键 ${k}（截断/近似核/多源语义不得私塞）`);
  }
  if (fieldKind !== 'electric') errors.push('pointCharge profile 只能挂在电场 field=electric 上');
  const Q = Number(profile.charge);
  const a = Number(profile.radius);
  const eps = Number(profile.permittivity);
  const center = vec3pc(profile.center);
  if (!Number.isFinite(Q) || Math.abs(Q) > 1e-3) errors.push('charge(Q) 必须是有限 number 且 |Q|≤1e-3 C；允许 Q=0 作零场负向对照');
  if (!(a > 0) || a > 2) errors.push('radius(a) 必须在 (0,2] m：有限均匀带电球半径，用于消除 r=0 奇异');
  if (!(eps > 0) || eps > 1e-6) errors.push('permittivity(ɛ) 必须在 (0,1e-6] F/m');
  if (!center) errors.push('center 必须是三维有限向量，且与 linked source entity 中心一致');
  if (typeof profile.sourceEntityId !== 'string' || !profile.sourceEntityId) errors.push('sourceEntityId 必填：点源电荷必须链接真实固定球 collider/mesh');
  if (profile.boundary !== POINT_CHARGE_BOUNDARY_UNBOUNDED) {
    errors.push('boundary 必须显式为 unbounded；本切片不实现有限截断盒，绝不用盒外零场冒充库伦远场');
  }
  if (!bounds || typeof bounds !== 'object' || Array.isArray(bounds)) {
    errors.push(`pointCharge bounds 类型错误：必须是对象且 shape 显式为 allSpace；当前=${Array.isArray(bounds) ? 'array' : typeof bounds}，不得漂白成合法全空间`);
  } else if (bounds.shape !== 'allSpace') {
    errors.push('pointCharge 电场 bounds.shape 必须为 allSpace；有限盒截断不属于本全空间采样语义');
  } else {
    const bc = vec3pc(bounds.center);
    if (!bc) errors.push('bounds.center 必须显式给出并与 profile.center 一致');
    else if (center && bc.some((x, i) => Math.abs(x - center[i]) > 2e-6)) errors.push('bounds.center 与 profile.center 不一致：源中心不得双源分叉');
    if (bounds.halfExtents !== undefined) errors.push('allSpace pointCharge 不得携带 halfExtents/截断盒');
  }
  const v = vec3pc(vector) || null;
  if (!v) {
    errors.push(`pointCharge vector 类型错误：必须是三维有限 number 数组 [0,0,0] 作零占位；当前=${Array.isArray(vector) ? 'array' : typeof vector}，不得漂白成合法零场形状`);
  } else if (v.some((x) => Math.abs(x) > 0)) {
    errors.push('pointCharge vector 必须为精确零占位；径向场只能由 Q/a/ɛ/center 采样，手写 vector 不是场源');
  }
  const derived = derivePointCharge(profile);
  if (!errors.length && derived && derived.surfaceField > cap) {
    errors.push(`有限球表面峰值 |E|=${derived.surfaceField.toExponential(3)}V/m 超出电场上限 ${cap}`);
  }
  if (!errors.length && derived && Math.abs(derived.Q) < 1e-18) warnings.push('Q=0：径向场为零，粒子应保持惯性直线；这是合法负向对照');
  return { errors, warnings, derived };
}

export function isPointChargeField(ent) {
  return ent?.type === 'field' && ent?.params?.field === 'electric'
    && ent?.params?.profile?.kind === POINT_CHARGE_KIND;
}
export function pointChargeSceneMarked(doc) {
  return /rutherfordScattering|pointCharge|卢瑟福|散射|源电荷|带电核/i.test(
    `${doc?.meta?.title || ''}${doc?.name || ''}${(doc?.tags || []).join(' ')}`,
  );
}

/** 全空间采样：pos 世界坐标。调用方必须已经确认 profile 合法；非法输入 fail-closed 返回零。 */
export function samplePointChargeField(profile, pos, out = [0, 0, 0]) {
  const d = derivePointCharge(profile);
  const p = vec3pc(pos);
  out[0] = 0; out[1] = 0; out[2] = 0;
  if (!d || !p || Math.abs(d.Q) < 1e-300) return out;
  const r = sub3(p, d.center);
  const rr = norm3(r);
  let s;
  if (rr >= d.a) {
    if (!(rr > EPS)) return out;
    s = d.kQ / (rr * rr * rr);
  } else {
    s = d.kQ / (d.a * d.a * d.a);
  }
  out[0] = r[0] * s; out[1] = r[1] * s; out[2] = r[2] * s;
  return out;
}

/** 有限均匀带电球电势（∞ 处为零），供能量账使用；不反哺动力学。 */
export function pointChargePotential(profile, pos) {
  const d = derivePointCharge(profile);
  const p = vec3pc(pos);
  if (!d || !p) return null;
  const rr = norm3(sub3(p, d.center));
  if (rr >= d.a) return d.kQ / Math.max(rr, EPS);
  return d.kQ * (3 - (rr * rr) / (d.a * d.a)) / (2 * d.a);
}

// Two fixed sources only. The existing finite-sphere profile is exactly Coulomb outside the sphere.
export function inspectPointChargePair(plan) {
  const spec=plan.pointChargePair, es=plan.entities??[];
  const fail=issue=>({issue});
  if(!spec||spec.schema!==1||!Object.keys(spec).every(k=>['schema','left','right','chargeC'].includes(k))||
     es.length!==2||!Array.isArray(spec.chargeC)||spec.chargeC.length!==2||
     ![spec.left,spec.right].every(i=>Number.isInteger(i)&&es[i]?.type==='sphere')||spec.left===spec.right||
     plan.kind||plan.joint||plan.attaches?.length||plan.removals?.length||plan.emFamily||plan.motion)
    return fail('双点电荷只接收两颗独立固定球源，不能附加第三源、运动试探物、约束或额外场。');
  const Q=spec.chargeC[0], left=es[spec.left], right=es[spec.right];
  if(!Number.isFinite(Q)||Q<1e-12||Q>1e-7||typeof spec.chargeC[1]!=='number'||spec.chargeC[1]!==Q)
    return fail('此对照先从两个同量正源开始；电荷量必须是库仑数值，并与纳库仑题意准确换算，随后只翻转右源。');
  const pos=e=>e.given?.position;
  if(![left,right].every(e=>Array.isArray(pos(e))&&pos(e).length===3&&pos(e).every(Number.isFinite)
     &&e.given.fixed===1&&Object.keys(e.given).every(k=>['fixed','position'].includes(k))&&!e.physics&&!e.params))
    return fail('两源必须固定且各有明确的三维位置，不能替成动态带电粒子。');
  const [lp,rp]=[pos(left),pos(right)], d=rp[0]-lp[0];
  if(!(d>=.40&&d<=3&&Math.abs(lp[0]+rp[0])<1e-8&&Math.abs(lp[1]-rp[1])<1e-8&&Math.abs(lp[2]-rp[2])<1e-8))
    return fail('两球源须在 x 轴左右对称、同高同深；不能擅移位置或取不同点作中点。');
  return {left,right,lp,rp,Q,d,radius:Math.min(.075,d*.075)};
}

function entityCenter(ent) { return vec3pc(ent?.transform?.pos) || null; }
function entityIsStaticSphere(ent) {
  return ent?.type === 'sphere' && ent?.physics?.body === 'fixed';
}

/** runtime/低层结构校验：linked source 必须真实存在、fixed sphere、同中心同半径。 */
export function validatePointChargeLinkedSourceStructure(doc, profile) {
  const errors = [];
  const warnings = [];
  const d = derivePointCharge(profile);
  if (!d) errors.push('pointCharge profile 派生失败，无法核对 linked source');
  const src = (doc?.entities || []).find((e) => e.id === profile?.sourceEntityId) || null;
  if (!src) errors.push(`sourceEntityId=${profile?.sourceEntityId || '(missing)'} 未解析到实体；场源不得漂浮`);
  else {
    if (!entityIsStaticSphere(src)) errors.push('linked source 必须是 fixed sphere 实体（真实球 mesh/collider），不能是移动/非球替身');
    const c = entityCenter(src);
    if (d && c) {
      for (let i = 0; i < 3; i++) {
        if (Math.abs(c[i] - d.center[i]) > 2e-6) {
          errors.push(`linked source 中心与 profile.center 轴${'xyz'[i]}不一致（${c[i]}≠${d.center[i]}），场源分叉已禁止`);
          break;
        }
      }
    }
    const sr = Number(src?.params?.radius);
    if (d && !(Math.abs(sr - d.a) <= Math.max(2e-6, d.a * 1e-7))) {
      errors.push(`linked source 半径 ${sr} 与均匀带电球半径 a=${d.a} 不一致；碰撞核与电荷核不得分叉`);
    }
    const rot = src?.transform?.rot || [0, 0, 0];
    const sc = src?.transform?.scale || [1, 1, 1];
    if (rot.some((x) => Math.abs(Number(x) || 0) > 1e-9)) warnings.push('球形源旋转不影响球对称场，但旋转不应用于改变源中心');
    if (sc.some((x) => Math.abs(Number(x) - 1) > 1e-9)) errors.push('linked source transform.scale 必须为 [1,1,1]；半径只允许由 params.radius/profile.radius 单源决定');
  }
  return { errors, warnings, source: src };
}

function chargedParticlesOf(doc) {
  return (doc?.entities || []).filter((e) => e?.visible !== false
    && e.physics?.body === 'dynamic'
    && Number.isFinite(Number(e.physics?.charge?.q))
    && Math.abs(Number(e.physics.charge.q)) > 0
    && Number(e.physics.charge.mass) > 0);
}

/**
 * 严格卢瑟福切片结构识别：单源点电荷 + 单带电粒子；平面入射、明确远场起点。
 * 负向/非法不是猜，layout 仅在无 issues 时返回。
 */
export function assessRutherfordLayout(doc, { enabledOnly = true } = {}) {
  const ents = (doc?.entities || []).filter((e) => e?.visible !== false);
  const issues = [];
  const warnings = [];
  const fieldsAll = ents.filter((e) => e.type === 'field');
  const enabled = (f) => !enabledOnly || f.params?.enabled !== false;
  const fields = fieldsAll.filter(enabled);
  const pointCharges = fields.filter(isPointChargeField);
  const electric = fields.filter((e) => e.params?.field === 'electric');
  const magnetic = fields.filter((e) => e.params?.field === 'magnetic');
  if (pointCharges.length !== 1) issues.push(pointCharges.length ? `pointCharge 源数量为 ${pointCharges.length}；本解释切片只支持单源` : '缺少 pointCharge 源电荷 profile');
  if (electric.length !== pointCharges.length) issues.push('存在额外电场；本切片只允许单一全空间 pointCharge 源，避免多源/叠加歧义');
  if (magnetic.length) issues.push('存在磁场；卢瑟福散射切片只解释纯电场中心散射');
  const particles = chargedParticlesOf({ entities: ents });
  if (particles.length !== 1) issues.push(particles.length ? `带电粒子数量为 ${particles.length}；本切片只支持单散射粒子` : '缺少带电粒子');
  const constrained = ents.filter((e) => ['rope', 'rod', 'spring', 'pulley', 'track', 'ramp'].includes(e.type) || (Array.isArray(e.joints) && e.joints.length));
  if (constrained.length) issues.push('存在机械约束实体，不是自由库伦散射切片');

  const field = pointCharges[0] || null;
  const particle = particles[0] || null;
  let profile = null, derived = null, source = null, validation = { errors: [], warnings: [] }, structure = { errors: [], warnings: [], source: null };
  let beam = null;
  if (field) {
    profile = field.params?.profile || null;
    validation = validatePointChargeDefinition(profile, {
      fieldKind: field.params?.field,
      vector: field.params?.vector,
      bounds: field.params?.bounds,
      cap: 1e6,
    });
    issues.push(...validation.errors);
    warnings.push(...validation.warnings);
    derived = validation.derived;
    if (!validation.errors.length) {
      structure = validatePointChargeLinkedSourceStructure(doc, profile);
      issues.push(...structure.errors);
      warnings.push(...structure.warnings);
      source = structure.source;
    }
    if (field.params?.time) issues.push('pointCharge 是静态源电荷切片，不支持 time 调制');
  }
  if (field && particle && derived) {
    const q = Number(particle.physics.charge.q);
    const m = Number(particle.physics.charge.mass);
    const pos0 = vec3pc(particle.transform?.pos);
    const v0 = vec3pc(particle.physics?.linvel);
    if ((particle.physics?.gravityScale ?? 1) !== 0) issues.push('散射粒子 gravityScale 必须为 0；否则不是纯库伦散射');
    if (!pos0 || !v0) issues.push('散射粒子初始位置/速度非法');
    else {
      const speed0 = norm3(v0);
      const r0 = sub3(pos0, derived.center);
      const dist0 = norm3(r0);
      if (!(speed0 > 1e-6)) issues.push('散射粒子初速为零，不能定义 v∞/impact parameter');
      if (!(dist0 > 5 * derived.a)) issues.push('粒子必须出生在有明确库伦远场的源外，不能从核内/近核开始');
      if (speed0 > 1e-6 && dist0 > 5 * derived.a) {
        const axis = scale3(v0, 1 / speed0);
        const impactVec = sub3(r0, scale3(axis, dot3(r0, axis)));
        const impactParameter = norm3(impactVec);
        const toward = dot3(sub3(derived.center, pos0), axis);
        const radialOutgoing = dot3(r0, axis) > 0;
        if (!(toward > 0.7 * dist0) || radialOutgoing) issues.push('粒子初速未指向源核附近：不能形成入射散射实验');
        if (!(impactParameter > 1e-7)) issues.push('impact parameter≈0：是正碰/撞核切片，不是可解释的卢瑟福双曲线散射');
        const planeZ = cross3(axis, impactVec);
        if (!(norm3(planeZ) > 1e-9)) issues.push('入射轴与源心连线退化，不能定义散射平面');
        beam = {
          pos0, v0, speed0, axis, r0, impactVec, impactParameter,
          planeNormal: norm3(planeZ) > EPS ? scale3(planeZ, 1 / norm3(planeZ)) : [0, 0, 0],
          alpha: derived.kQ * q / m,
          q, m,
          repulsive: derived.kQ * q > 0,
        };
      }
    }
    const collisionMode = particle.physics?.charge?.collisionMode ?? 'off';
    if (collisionMode !== 'solid') warnings.push('散射粒子 collisionMode 非 solid：进入有限核表面时不会碰撞，内核穿越仅按均匀带电球内部场诚实积分');
  }
  const layout = issues.length ? null : {
    field, particle, source, profile, derived, beam,
    warnings,
    marked: pointChargeSceneMarked(doc),
  };
  return { layout, issues, warnings, field, particle, source };
}

/** 理论对照只做事后比较，不参与测量或轨迹生成。 */
export function rutherfordTheory(layout) {
  if (!layout?.beam || !layout?.derived) return null;
  const alpha = layout.beam.alpha;
  const repulsive = alpha > 0;
  // 文档初态在有限远场而不是数学无穷远。先由同一有限球势的能量账外推 v∞，
  // 再用 L=m v∞ b∞ 反推渐近碰撞参数；否则有限距离处的库伦势能会把理论错配几个百分点。
  const r0n = norm3(layout.beam.r0);
  const v0 = layout.beam.speed0;
  const specificEnergy = 0.5 * v0 * v0 + alpha / Math.max(r0n, EPS);
  const vInfSq = 2 * specificEnergy;
  const v = vInfSq > EPS ? Math.sqrt(vInfSq) : v0;
  const lSpec = norm3(cross3(layout.beam.r0, layout.beam.v0));
  const b = v > EPS && lSpec > EPS ? lSpec / v : layout.beam.impactParameter;
  const scatteringAngle = repulsive ? 2 * Math.atan(Math.abs(alpha) / (v * v * b)) : null;
  const rMin = repulsive ? alpha / (v * v) + Math.sqrt((alpha / (v * v)) ** 2 + b * b) : null;
  return {
    Q: layout.derived.Q, q: layout.beam.q, m: layout.beam.m,
    k: layout.derived.k, kQq: layout.derived.kQ * layout.beam.q,
    alpha, vInfinity: v, impactParameter: b,
    initialRadius: r0n, initialSpeed: v0, geometricImpactParameter: layout.beam.impactParameter,
    repulsive,
    formula: repulsive ? 'tan(theta/2)=kQq/(m v∞² b)' : 'attractive inverse-square orbit: Rutherford repulsive formula not applicable',
    scatteringAngleRad: scatteringAngle,
    scatteringAngleDeg: scatteringAngle == null ? null : scatteringAngle * 180 / Math.PI,
    closestDistance: rMin,
    angularMomentum: layout.beam.m * lSpec,
    totalSpecificEnergy: specificEnergy,
  };
}

function finiteRows(series) {
  return (series || []).filter((r) => r && Number.isFinite(Number(r.t))
    && Array.isArray(r.pos) && r.pos.every((x) => Number.isFinite(Number(x)))
    && Array.isArray(r.vel) && r.vel.every((x) => Number.isFinite(Number(x))))
    .map((r) => ({ t: Number(r.t), pos: r.pos.map(Number), vel: r.vel.map(Number) }))
    .sort((a, b) => a.t - b.t);
}
function meanVec(rows, key) {
  const n = rows.length;
  const out = [0, 0, 0];
  for (const r of rows) for (let i = 0; i < 3; i++) out[i] += Number(r[key][i]) / n;
  return out;
}
function angleBetween(a, b) {
  const na = norm3(a), nb = norm3(b);
  if (!(na > EPS) || !(nb > EPS)) return null;
  return Math.acos(clamp01(dot3(a, b) / (na * nb)));
}
function linearFitT(rows, selector) {
  const n = rows.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const r of rows) {
    const x = r.t, y = selector(r);
    sx += x; sy += y; sxx += x * x; sxy += x * y;
  }
  const den = n * sxx - sx * sx;
  if (Math.abs(den) < EPS) return null;
  const slope = (n * sxy - sx * sy) / den;
  const intercept = (sy - slope * sx) / n;
  const residuals = rows.map((r) => selector(r) - (slope * r.t + intercept));
  return { slope, intercept, maxAbsResidual: Math.max(...residuals.map(Math.abs)), rmse: Math.sqrt(residuals.reduce((a, x) => a + x * x, 0) / n) };
}

/**
 * 独立测量：θ 只由轨迹远场初末速度方向夹角得到；不使用理论双曲线/理论散射角制造测量值。
 * 同时输出 K+qφ 能量账、L=m r×v 角动量漂移、最近距离/撞核/远场覆盖证据。
 * 样本不足、未出远场、撞核或非中心场前提破坏时 supported:false，绝不硬算。
 */
export function measureRutherfordScattering(series, layout, { particleCollisions = null } = {}) {
  const out = {
    supported: false, measurementIssues: [], sampleCount: 0,
    thetaMeasuredRad: null, thetaMeasuredDeg: null,
    vInitialMeasured: null, vFinalMeasured: null,
    speedFarInitial: null, speedFarFinal: null, speedInfInitial: null, speedInfFinal: null, speedRecoveryRel: null,
    energyInitial: null, energyFinal: null, energyDriftRel: null, energyRangeRel: null,
    angularMomentumInitial: null, angularMomentumFinal: null, angularMomentumDriftRel: null, angularMomentumRangeRel: null,
    closestDistanceMeasured: null, closestTime: null, nuclearCollision: false, innerNuclearPassage: false,
    outOfPlaneMax: null, farRadiusUsed: null,
    initialWindowCount: 0, finalWindowCount: 0,
  };
  if (!layout?.beam || !layout?.derived) {
    out.measurementIssues.push('缺少严格单源卢瑟福 layout');
    return out;
  }
  // Qq=0 是合法的零场直线对照，但此时根本没有库伦散射事件；θ=0 不得包装成一次成功散射测量。
  if (Math.abs(layout.beam.alpha) <= 1e-12) out.measurementIssues.push('Qq=0：零场直线对照不是卢瑟福散射测量');
  const rows0 = finiteRows(series);
  if (rows0.length < 80) {
    out.measurementIssues.push('散射解释需要 ≥80 个位置/速度样本以建立远场初末方向');
    return out;
  }
  out.sampleCount = rows0.length;
  const center = layout.derived.center;
  const a = layout.derived.a;
  const q = layout.beam.q;
  const m = layout.beam.m;
  const rows = rows0.map((r) => {
    const rr = sub3(r.pos, center);
    const rn = norm3(rr);
    const phi = pointChargePotential(layout.profile, r.pos);
    const speed = norm3(r.vel);
    const kinetic = 0.5 * m * speed * speed;
    const potential = q * phi;
    const energy = kinetic + potential;
    const L = cross3(rr, r.vel).map((x) => x * m);
    return { ...r, rvec: rr, r: rn, phi, speed, kinetic, potential, energy, L, Lmag: norm3(L), insideNucleus: rn < a - 1e-9 };
  });
  out.closestDistanceMeasured = Math.min(...rows.map((r) => r.r));
  const closest = rows.find((r) => r.r === out.closestDistanceMeasured);
  out.closestTime = closest?.t ?? null;
  out.innerNuclearPassage = rows.some((r) => r.insideNucleus);
  const collisionRecs = Array.isArray(particleCollisions) ? particleCollisions.filter((h) => h && h.particleId === layout.particle.id) : [];
  out.nuclearCollision = collisionRecs.length > 0;
  const r0 = norm3(sub3(layout.beam.pos0, center));
  const farR = Math.max(0.78 * r0, 8 * a, out.closestDistanceMeasured * 2.6);
  out.farRadiusUsed = farR;
  const tMin = rows[0].t, tMax = rows[rows.length - 1].t;
  const earlyT = tMin + Math.max(0.12, (tMax - tMin) * 0.12);
  const lateT = tMax - Math.max(0.12, (tMax - tMin) * 0.12);
  const initial = rows.filter((r) => r.t <= earlyT && r.r >= farR && dot3(r.vel, layout.beam.axis) > 0);
  const final = rows.filter((r) => r.t >= lateT && r.r >= farR && dot3(r.rvec, r.vel) > 0);
  out.initialWindowCount = initial.length;
  out.finalWindowCount = final.length;
  if (initial.length < 6) out.measurementIssues.push(`入射远场样本不足（${initial.length}<6）`);
  if (final.length < 6) out.measurementIssues.push('出射远场样本不足（未出远场或时间窗太短）');
  if (out.innerNuclearPassage) out.measurementIssues.push('轨迹穿越有限核内部：内部均匀场不是点核 Rutherford 双曲线，本切片 supported:false');
  if (out.nuclearCollision) out.measurementIssues.push('粒子与源核发生碰撞：碰撞后的轨迹不属于无碰撞 Rutherford 散射');
  if (!(out.closestDistanceMeasured > a + 1e-7)) out.measurementIssues.push('最近距离未安全大于有限核半径，不能按外部 inverse-square 散射解释');

  if (initial.length >= 6 && final.length >= 6) {
    const vi = meanVec(initial, 'vel');
    const vf = meanVec(final, 'vel');
    out.vInitialMeasured = vi;
    out.vFinalMeasured = vf;
    out.speedFarInitial = norm3(vi);
    out.speedFarFinal = norm3(vf);
    // 初/末采样半径一般不同，原始速率当然不会严格相等。这里把每个远场样本用
    // K+qφ 外推到 φ(∞)=0 的渐近速率，再比较恢复；原始有限半径速率仍保留在 speedFar*。
    const infSpeed = (r) => {
      const vinf2 = r.speed * r.speed + 2 * (q / m) * r.phi;
      return vinf2 > 0 ? Math.sqrt(vinf2) : null;
    };
    const vii = initial.map(infSpeed).filter(Number.isFinite);
    const vif = final.map(infSpeed).filter(Number.isFinite);
    out.speedInfInitial = vii.length ? vii.reduce((a, x) => a + x, 0) / vii.length : null;
    out.speedInfFinal = vif.length ? vif.reduce((a, x) => a + x, 0) / vif.length : null;
    out.speedRecoveryRel = out.speedInfInitial != null && out.speedInfFinal != null
      ? Math.abs(out.speedInfFinal - out.speedInfInitial) / Math.max(out.speedInfInitial, EPS)
      : null;
    const theta = angleBetween(vi, vf);
    out.thetaMeasuredRad = theta;
    out.thetaMeasuredDeg = theta == null ? null : theta * 180 / Math.PI;
    // 有限半径窗口内速度仍在缓慢变化是库伦场的真实物理，不应被误判为污染；
    // “是否已出远场”由径向距离/外向运动/样本数限定，渐近速率恢复由上面的 K+qφ 外推账审计。
  }

  const e0 = rows[0].energy, e1 = rows[rows.length - 1].energy;
  const es = rows.map((r) => r.energy);
  const emean = es.reduce((x, y) => x + y, 0) / es.length;
  out.energyInitial = e0;
  out.energyFinal = e1;
  out.energyDriftRel = Math.abs(e1 - e0) / Math.max(Math.abs(e0), Math.abs(emean), 1e-9);
  out.energyRangeRel = (Math.max(...es) - Math.min(...es)) / Math.max(Math.abs(emean), 1e-9);
  const l0 = rows[0].L, l1 = rows[rows.length - 1].L;
  const ldiff = norm3(sub3(l1, l0));
  const lmag = Math.max(norm3(l0), EPS);
  let maxLDiff = 0;
  for (const r of rows) maxLDiff = Math.max(maxLDiff, norm3(sub3(r.L, l0)));
  out.angularMomentumInitial = l0;
  out.angularMomentumFinal = l1;
  out.angularMomentumDriftRel = ldiff / lmag;
  out.angularMomentumRangeRel = maxLDiff / lmag;
  const n = layout.beam.planeNormal;
  const p0rel = layout.beam.impactVec;
  out.outOfPlaneMax = Math.max(...rows.map((r) => Math.abs(dot3(sub3(r.rvec, p0rel), n))));

  if (out.energyDriftRel > 0.004 || out.energyRangeRel > 0.008) out.measurementIssues.push(`K+qφ 能量账漂移过大（端点 ${(out.energyDriftRel * 100).toFixed(3)}%，范围 ${(out.energyRangeRel * 100).toFixed(3)}%）`);
  if (out.angularMomentumDriftRel > 0.004 || out.angularMomentumRangeRel > 0.008) out.measurementIssues.push(`中心力角动量 L=m r×v 漂移过大（端点 ${(out.angularMomentumDriftRel * 100).toFixed(3)}%）`);
  if (out.outOfPlaneMax > Math.max(2e-4, layout.beam.impactParameter * 2e-3)) out.measurementIssues.push('轨迹明显偏离初始散射平面，不能按单中心平面散射解释');
  if (out.speedRecoveryRel != null && out.speedRecoveryRel > 0.006) out.measurementIssues.push(`远场末速未恢复到入射 v∞（相对差 ${(out.speedRecoveryRel * 100).toFixed(3)}%）`);
  out.supported = out.measurementIssues.length === 0 && out.thetaMeasuredRad != null;
  return out;
}

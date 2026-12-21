// particle-collision.js — Boris 带电粒子 ↔ fixed/dynamic Rapier 实体碰撞的纯函数层。
// 这里只处理可独立审计的数学：配置严格读取、法向冲量、有效质量、能量/动量账。
// 几何扫掠在 runtime.js 中直接调用真实 Rapier collider.castShape（绝不使用视觉网格近似）。

export const PARTICLE_COLLISION_MODES = Object.freeze(['solid', 'absorb', 'off']);
export const PARTICLE_COLLISION_MODEL = 'point-center rigid-surface billiard (frictionless normal impulse)';

function finite(v) { return Number.isFinite(Number(v)) ? Number(v) : null; }
function nonneg(v) { const x = finite(v); return x != null && x >= 0 ? x : null; }

// 严格读取 physics.charge 的碰撞字段。非法输入抛错，绝不静默改默认值。
// collisionMode 缺省必须是 off：R10 之前的 Boris 粒子语义是不与刚体碰撞，
// 只有显式 solid/absorb 才启用实体碰撞，避免旧电磁实验被源/准直器意外挡停。
// radius=0 是显式点粒子；radius 缺省时由 runtime 回退到球体视觉半径（若可得）。
export function readParticleCollisionConfig(entity) {
  const charge = entity?.physics?.charge && typeof entity.physics.charge === 'object' ? entity.physics.charge : {};
  const errors = [];
  let mode = 'off';   // 兼容性默认：未显式声明的 Boris 粒子保持旧语义，不与实体碰撞
  if (charge.collisionMode !== undefined) {
    if (typeof charge.collisionMode === 'string' && PARTICLE_COLLISION_MODES.includes(charge.collisionMode)) mode = charge.collisionMode;
    else errors.push(`charge.collisionMode 必须是 solid|absorb|off，实际 ${JSON.stringify(charge.collisionMode)}`);
  }
  let radius = null;
  if (charge.radius !== undefined) {
    radius = finite(charge.radius);
    if (!(radius != null && radius >= 0 && radius <= 2)) errors.push(`charge.radius 必须是 0~2m（0=显式点粒子），实际 ${JSON.stringify(charge.radius)}`);
  }
  let restitution = null;
  if (charge.restitution !== undefined) {
    restitution = finite(charge.restitution);
    if (!(restitution != null && restitution >= 0 && restitution <= 1)) errors.push(`charge.restitution 必须在 [0,1]，实际 ${JSON.stringify(charge.restitution)}`);
  }
  if (errors.length) {
    const err = new Error(`${entity?.name || entity?.id || 'charged-particle'} 碰撞参数非法：${errors.join('；')}`);
    err.validationErrors = errors;
    throw err;
  }
  return {
    mode,
    radius,
    explicitRadius: charge.radius !== undefined,
    restitution,
    explicitRestitution: charge.restitution !== undefined,
    model: PARTICLE_COLLISION_MODEL,
  };
}

// e 口径：charge.restitution 一旦显式给出，就是该粒子碰撞的恢复系数覆盖；
// 否则退化为粒子 physics.restitution 与靶体 physics.restitution 的 Rapier 式均值。
export function effectiveParticleRestitution(particleEntity, targetEntity, cfg) {
  if (cfg && cfg.explicitRestitution) return cfg.restitution;
  const pe = nonneg(particleEntity?.physics?.restitution);
  const te = nonneg(targetEntity?.physics?.restitution);
  if (pe != null && te != null) return Math.min(1, Math.max(0, (pe + te) / 2));
  if (pe != null) return Math.min(1, pe);
  if (te != null) return Math.min(1, te);
  return 0;
}

export function vecCross(a, b, out = [0, 0, 0]) {
  out[0] = a[1] * b[2] - a[2] * b[1];
  out[1] = a[2] * b[0] - a[0] * b[2];
  out[2] = a[0] * b[1] - a[1] * b[0];
  return out;
}

export function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function vecNorm(a) { return Math.hypot(a[0], a[1], a[2]); }

// Rapier SdpMatrix3 是对称矩阵；对象有 m11..m33 getter，elements 前 6 项是上三角。
export function sdpMatVec(m, v, out = [0, 0, 0]) {
  if (!m) {
    out[0] = 0; out[1] = 0; out[2] = 0;
    return out;
  }
  const m11 = m.m11 != null ? m.m11 : (m.elements ? m.elements[0] : 0);
  const m12 = m.m12 != null ? m.m12 : (m.elements ? m.elements[1] : 0);
  const m13 = m.m13 != null ? m.m13 : (m.elements ? m.elements[2] : 0);
  const m22 = m.m22 != null ? m.m22 : (m.elements ? m.elements[3] : 0);
  const m23 = m.m23 != null ? m.m23 : (m.elements ? m.elements[4] : 0);
  const m33 = m.m33 != null ? m.m33 : (m.elements ? m.elements[5] : 0);
  out[0] = m11 * v[0] + m12 * v[1] + m13 * v[2];
  out[1] = m12 * v[0] + m22 * v[1] + m23 * v[2];
  out[2] = m13 * v[0] + m23 * v[1] + m33 * v[2];
  return out;
}

// 无摩擦法向冲量解。n 是刚性表面外向法线（指向粒子一侧），
// relNormalVelocity=(vParticle-vSurface)·n，逼近时为负。返回值中 J>0 是
// 作用于粒子的 +J n 冲量大小；靶体在命中点受 -J n。
// 动态靶有效逆质量：K = 1/mp + nᵀM⁻¹n + (r×n)ᵀ I⁻¹ (r×n)。
// 该式含命中点旋转效应；固定靶后两项为 0，退化为教科书镜面反射。
export function solveParticleNormalImpulse({
  normal,
  particleVelocity,
  surfaceVelocity = [0, 0, 0],
  particleMass,
  restitution,
  dynamicTarget = false,
  invMassVector = null,
  invInertiaWorld = null,
  contactRadiusVector = [0, 0, 0],
}) {
  const n = [...normal];
  const nl = vecNorm(n);
  if (!(nl > 1e-12)) throw new Error('碰撞法线退化，拒绝求解冲量');
  n[0] /= nl; n[1] /= nl; n[2] /= nl;
  const mp = finite(particleMass);
  const e = finite(restitution);
  if (!(mp > 0)) throw new Error(`粒子质量必须为正，实际 ${particleMass}`);
  if (!(e != null && e >= 0 && e <= 1)) throw new Error(`恢复系数必须在 [0,1]，实际 ${restitution}`);
  const rvn = (particleVelocity[0] - surfaceVelocity[0]) * n[0]
    + (particleVelocity[1] - surfaceVelocity[1]) * n[1]
    + (particleVelocity[2] - surfaceVelocity[2]) * n[2];
  let k = 1 / mp;
  let linearK = 0;
  let rotationalK = 0;
  const rxn = [0, 0, 0];
  if (dynamicTarget) {
    if (invMassVector) {
      linearK = (invMassVector.x || 0) * n[0] * n[0]
        + (invMassVector.y || 0) * n[1] * n[1]
        + (invMassVector.z || 0) * n[2] * n[2];
    }
    vecCross(contactRadiusVector, n, rxn);
    const ii = sdpMatVec(invInertiaWorld, rxn, [0, 0, 0]);
    rotationalK = vecDot(rxn, ii);
    if (!(rotationalK >= -1e-10)) rotationalK = 0;   // SPD 数值尾差不伪造负质量
    k += Math.max(0, linearK) + Math.max(0, rotationalK);
  }
  if (!(k > 1e-15)) throw new Error('碰撞有效质量退化，拒绝求解冲量');
  const approaching = rvn < -1e-12;
  const impulseMag = approaching ? (-(1 + e) * rvn) / k : 0;
  const impulse = [impulseMag * n[0], impulseMag * n[1], impulseMag * n[2]];
  const bodyImpulse = [-impulse[0], -impulse[1], -impulse[2]];
  const angularImpulse = vecCross(contactRadiusVector, bodyImpulse, [0, 0, 0]);
  const reflectedVelocity = [
    particleVelocity[0] + impulse[0] / mp,
    particleVelocity[1] + impulse[1] / mp,
    particleVelocity[2] + impulse[2] / mp,
  ];
  return {
    normal: n,
    relNormalVelocity: rvn,
    approaching,
    restitution: e,
    effectiveInverseMass: k,
    linearInverseMassPart: linearK,
    rotationalInverseMassPart: rotationalK,
    impulse: impulseMag,
    impulseVector: impulse,
    bodyImpulseVector: bodyImpulse,
    angularImpulseVector: angularImpulse,
    incidentVelocity: [...particleVelocity],
    reflectedVelocity,
    incidentSpeed: vecNorm(particleVelocity),
    reflectedSpeed: vecNorm(reflectedVelocity),
  };
}

// 冲量瞬间审计量。法向恢复率必须使用碰撞前/后各自接触点相对速度；
// 动态靶的 surfaceAfter 含冲量更新后的线速度+角速度。无摩擦冲量只沿法线，
// 因此切向审计对 dynamic 比较粒子世界速度切向分量；对 fixed 与旧口径完全一致。
export function auditSpecularCollision(incidentVelocity, reflectedVelocity, normal, restitution, surfaceVelocity = [0, 0, 0], surfaceVelocityAfter = null, dynamicTarget = false) {
  const n = [...normal];
  const svAfter = surfaceVelocityAfter || surfaceVelocity;
  const relIn = [
    incidentVelocity[0] - surfaceVelocity[0],
    incidentVelocity[1] - surfaceVelocity[1],
    incidentVelocity[2] - surfaceVelocity[2],
  ];
  const relOut = [
    reflectedVelocity[0] - svAfter[0],
    reflectedVelocity[1] - svAfter[1],
    reflectedVelocity[2] - svAfter[2],
  ];
  const vinN = vecDot(relIn, n);
  const voutN = vecDot(relOut, n);
  let tin, tout;
  if (dynamicTarget) {
    const pinN = vecDot(incidentVelocity, n), poutN = vecDot(reflectedVelocity, n);
    tin = [incidentVelocity[0] - pinN * n[0], incidentVelocity[1] - pinN * n[1], incidentVelocity[2] - pinN * n[2]];
    tout = [reflectedVelocity[0] - poutN * n[0], reflectedVelocity[1] - poutN * n[1], reflectedVelocity[2] - poutN * n[2]];
  } else {
    tin = [relIn[0] - vinN * n[0], relIn[1] - vinN * n[1], relIn[2] - vinN * n[2]];
    tout = [relOut[0] - voutN * n[0], relOut[1] - voutN * n[1], relOut[2] - voutN * n[2]];
  }
  const tangentError = Math.hypot(tout[0] - tin[0], tout[1] - tin[1], tout[2] - tin[2]);
  const normalRatio = Math.abs(vinN) > 1e-12 ? voutN / Math.abs(vinN) : null;
  const speedIn = vecNorm(incidentVelocity);
  const speedOut = vecNorm(reflectedVelocity);
  // 角度审计必须用接触点相对速度矢量；尤其静止粒子被运动靶撞时，
  // 粒子自身入射速度可为零，但相对入射角仍然是合法的正碰角。
  const relSpeedIn = vecNorm(relIn);
  const relSpeedOut = vecNorm(relOut);
  const clamp1 = (x) => Math.max(-1, Math.min(1, x));
  const incidentAngle = relSpeedIn > 1e-12 ? Math.asin(clamp1(Math.abs(vinN) / relSpeedIn)) : 0;
  const reflectedAngle = relSpeedOut > 1e-12 ? Math.asin(clamp1(Math.abs(voutN) / relSpeedOut)) : 0;
  return {
    tangentBefore: tin,
    tangentAfter: tout,
    tangentError,
    normalBefore: vinN,
    normalAfter: voutN,
    surfaceVelocityBefore: [...surfaceVelocity],
    surfaceVelocityAfter: [...svAfter],
    dynamicTarget: !!dynamicTarget,
    normalRatio,
    normalRatioError: normalRatio == null ? 0 : Math.abs(normalRatio - restitution),
    incidentAngle,
    reflectedAngle,
    angleError: Math.abs(reflectedAngle - incidentAngle),
    relSpeedBefore: relSpeedIn,
    relSpeedAfter: relSpeedOut,
    speedBefore: speedIn,
    speedAfter: speedOut,
    speedRatio: speedIn > 1e-12 ? speedOut / speedIn : null,
  };
}

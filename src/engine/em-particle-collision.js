// em-particle-collision.js — 带电粒子刚性表面碰撞教学切片的结构识别/理论对照/轨迹测量。
// 碰撞事件权威仍是 runtime.particleCollisions；这里只读取真实记录与轨迹序列做独立审计，
// 绝不回写粒子位置或按理论曲线补动画。

const EPS = 1e-12;
function vec3(v) { return Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x) => Number.isFinite(Number(x))) ? [Number(v[0]), Number(v[1]), Number(v[2])] : null; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function norm(a) { return Math.hypot(a[0], a[1], a[2]); }
function unit(a) { const n = norm(a); return n > EPS ? [a[0] / n, a[1] / n, a[2] / n] : null; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function median(xs) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y), m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

// 以 bHat 为右手正方向构造垂直平面基 (u,v)：u×v=bHat。
// 这样 angle=atan2(v·vperp,u·vperp) 的增加方向统一表示绕 +bHat 的正手性，
// 负 q 或反向 B 不会混用一套屏幕 xy 假设。
function orthonormalBasisAround(bHat) {
  const ref = Math.abs(bHat[2]) < 0.85 ? [0, 0, 1] : [1, 0, 0];
  const u = unit(cross(ref, bHat));
  if (!u) return null;
  return { u, v: cross(bHat, u) };
}
function pointInAxisBox(pos, box, tol = 1e-9) {
  return !!(box && Array.isArray(pos)
    && pos[0] >= box.min[0] - tol && pos[0] <= box.max[0] + tol
    && pos[1] >= box.min[1] - tol && pos[1] <= box.max[1] + tol
    && pos[2] >= box.min[2] - tol && pos[2] <= box.max[2] + tol);
}

export function particleCollisionSceneMarked(doc) {
  const txt = [doc?.name || '', doc?.meta?.title || '', ...((doc && doc.tags) || [])].join(' ');
  return /particleCollision|粒子碰撞|带电粒子碰撞/i.test(txt);
}

// XYZ Euler 旋转（本切片预置主要绕 z；此处仍支持三轴，供检查器旋转靶板后理论法线跟随）。
function rotateEulerXYZ(v, rot) {
  let [x, y, z] = v;
  const [rx, ry, rz] = rot || [0, 0, 0];
  let c = Math.cos(rx), s = Math.sin(rx);
  [y, z] = [c * y - s * z, s * y + c * z];
  c = Math.cos(ry); s = Math.sin(ry);
  [x, z] = [c * x + s * z, -s * x + c * z];
  c = Math.cos(rz); s = Math.sin(rz);
  [x, y] = [c * x - s * y, s * x + c * y];
  return [x, y, z];
}

export function assessParticleCollisionLayout(doc, { enabledOnly = true } = {}) {
  const ents = ((doc && doc.entities) || []).filter((e) => e && e.visible !== false);
  const issues = [];
  const charged = ents.filter((e) => e.physics?.body === 'dynamic'
    && Number.isFinite(Number(e.physics?.charge?.q)) && Math.abs(Number(e.physics.charge.q)) > 0);
  if (charged.length !== 1) issues.push(charged.length ? `存在 ${charged.length} 个带电粒子，不是单粒子碰撞切片` : '缺少带电粒子');
  const particle = charged[0] || null;
  const target = ents.find((e) => /靶板|碰撞靶|金属板/.test(e.name || '') && e !== particle)
    || ents.find((e) => e !== particle && e.type === 'box' && e.physics && e.physics.body !== 'none' && !/源|准直|支架|底座/.test(e.name || ''));
  if (!target) issues.push('缺少金属靶板/碰撞靶');
  const fieldsAll = ents.filter((e) => e.type === 'field');
  const fields = enabledOnly ? fieldsAll.filter((f) => f.params?.enabled !== false) : fieldsAll;
  const magnetic = fields.filter((f) => f.params?.field === 'magnetic');
  const electric = fields.filter((f) => f.params?.field === 'electric');
  if (electric.length) issues.push('存在电场区域：本切片只审计纯磁弯曲/无场对照，电场会另做功');
  if (magnetic.length > 1) issues.push('存在多个磁场区域，不能保证单一匀强 post-collision 弯曲');
  const mag = magnetic[0] || null;
  let layout = null;
  if (particle && target) {
    const q = Number(particle.physics?.charge?.q);
    const mass = Number(particle.physics?.charge?.mass ?? particle.physics?.mass);
    const v0 = vec3(particle.physics?.linvel) || [0, 0, 0];
    const pos0 = vec3(particle.transform?.pos) || [0, 0, 0];
    let n = rotateEulerXYZ([-1, 0, 0], target.transform?.rot || [0, 0, 0]);
    n = unit(n) || [-1, 0, 0];
    if (dot(v0, n) > 0) n = mul(n, -1);   // 法线定向到粒子来侧
    const e = Number.isFinite(Number(particle.physics?.charge?.restitution))
      ? Number(particle.physics.charge.restitution)
      : ((Number(particle.physics?.restitution) || 0) + (Number(target.physics?.restitution) || 0)) / 2;
    const Bv = mag ? (vec3(mag.params?.vector) || [0, 0, 0]) : [0, 0, 0];
    const Bmag = norm(Bv);
    // 与 Runtime._sampleEmFields 同口径：匀强场只存在于世界轴对齐 bounds 盒内，
    // center 缺省回退实体 transform.pos。解释测量不得把出盒后的零场直线段算作磁弯曲。
    let fieldBox = null;
    if (mag) {
      const b0 = mag.params?.bounds || {};
      const he = vec3(b0.halfExtents);
      const c = vec3(b0.center) || vec3(mag.transform?.pos);
      if (he && c) {
        fieldBox = {
          center: c, halfExtents: he,
          min: [c[0] - he[0], c[1] - he[1], c[2] - he[2]],
          max: [c[0] + he[0], c[1] + he[1], c[2] + he[2]],
        };
      } else {
        issues.push('磁场区域缺少合法 axis-aligned bounds：无法判断哪些样本处于有效匀强 B 内');
      }
      if (mag.params?.profile) issues.push('磁场带非均匀 profile：本切片只支持匀强 post-collision 弯曲对照');
    }
    const mode = particle.physics?.charge?.collisionMode || 'off';
    if (mode === 'off') issues.push('粒子碰撞模式为 off：不会发生实体碰撞，不能按碰撞切片解释');
    if (!(mass > EPS) || !(Math.abs(q) > EPS)) issues.push('粒子电荷/质量非法');
    if (!(e >= 0 && e <= 1)) issues.push(`恢复系数 ${e} 越界`);
    if (target.physics?.body !== 'fixed' && target.physics?.body !== 'dynamic') issues.push('靶板必须是 fixed 或 dynamic 刚体');
    layout = {
      particle, target, magnetic: mag, q, mass, v0, pos0,
      normal: n, restitution: Math.max(0, Math.min(1, e)), collisionMode: mode,
      targetBody: target.physics?.body || 'fixed', targetMass: Number(target.physics?.mass) || 0,
      B: Bv, Bmag, fieldBox, magneticEnabled: !!(mag && mag.params?.enabled !== false && Bmag > EPS && fieldBox),
      marked: particleCollisionSceneMarked(doc),
    };
  }
  return { layout, issues, charged, target, magnetic };
}

export function particleCollisionTheory(layout) {
  if (!layout) return null;
  const n = unit(layout.normal);
  const v0 = layout.v0;
  if (!n || !(norm(v0) > EPS)) return null;
  const vn = dot(v0, n);
  const vt = sub(v0, mul(n, vn));
  const speed = norm(v0);
  const e = layout.restitution;
  const voutFixed = sub(vt, mul(n, e * vn));   // vn<0 时法向分量反转并乘 e
  const speedOutFixed = norm(voutFixed);
  const keIn = 0.5 * layout.mass * speed * speed;
  const keOutFixed = 0.5 * layout.mass * speedOutFixed * speedOutFixed;
  const lossFixed = keOutFixed - keIn;
  const angleIn = Math.asin(Math.max(-1, Math.min(1, Math.abs(vn) / speed)));
  const omega = layout.magneticEnabled ? Math.abs(layout.q) * layout.Bmag / layout.mass : 0;
  return {
    normal: n, incidentVelocity: [...v0], normalIn: vn, tangentialVelocity: vt,
    tangentialSpeed: norm(vt), speedIn: speed,
    reflectedVelocityFixed: voutFixed, speedOutFixed,
    kineticEnergyIn: keIn, kineticEnergyOutFixed: keOutFixed, kineticEnergyDeltaFixed: lossFixed,
    incidentAngle: angleIn, reflectedAngleFixed: angleIn,
    restitution: e,
    cyclotronOmega: omega,
    cyclotronPeriod: omega > EPS ? 2 * Math.PI / omega : null,
    postRadius: omega > EPS ? speedOutFixed / omega : null,
  };
}

// 运行后测量：只使用「碰撞后 + 仍处于同一匀强 B 盒内 + 未被下一次碰撞/探测屏吸收污染」的
// 连续速度样本。速度方向角在垂直于 B 的右手基平面内展开，对角速率做线性回归；
// r=v⊥/|ω|。它不把离盒后的零场直线段、停滞样本或理论式回填进测量。
// 返回对象即使失败也带 reason/samples/window，供解释行诚实失败；无磁场才返回 null。
export function measurePostCollisionCurve(series, hit, layout, options = {}) {
  if (!Array.isArray(series) || !hit || !layout?.magneticEnabled || !(layout.Bmag > EPS)) return null;
  const fail = (reason, extra = {}) => ({
    ok: false, reason, radius: null, omega: null, samples: extra.samples || 0,
    window: extra.window || null, angleChange: extra.angleChange || 0,
    speedMean: null, vPerpMean: null, speedDrift: null,
  });
  const bHat = unit(layout.B);
  const basis = bHat ? orthonormalBasisAround(bHat) : null;
  if (!bHat || !basis) return fail('磁场方向非法，无法定义垂直速度平面');
  if (!layout.fieldBox) return fail('磁场缺少合法 bounds，无法证明样本处于有效匀强 B 内');

  // 下一次实体碰撞会再次施加冲量；探测屏 stopOnHit 会把粒子吸收为零速。
  // 两类事件之后的样本都不是同一段纯磁圆弧，必须截断而不是“拟合平均掉”。
  let stopTime = Infinity;
  let stopReason = null;
  const events = Array.isArray(options.collisionEvents) ? options.collisionEvents : [];
  for (const ev of events) {
    if (!ev || ev === hit || ev.particleId !== hit.particleId || !(ev.time > hit.time + 1e-9)) continue;
    if (ev.time < stopTime) { stopTime = ev.time; stopReason = 'next-collision'; }
  }
  const dr = options.detectorReadings;
  const recs = dr instanceof Map ? [...dr.values()] : (dr && typeof dr === 'object' ? Object.values(dr) : []);
  for (const rec of recs) {
    const hits = Array.isArray(rec?.hits) ? rec.hits : (rec?.lastHit ? [rec.lastHit] : []);
    for (const dh of hits) {
      if (!dh || dh.particleId !== hit.particleId || !(dh.time > hit.time + 1e-9)) continue;
      // pass-through detector 不改变动力学；保守起见仍截断，因为探测器平面之后可能出盒/再入，
      // 而本测量要的是一段无遮挡的纯磁弧。stopOnHit（passThrough=false）更必须截断。
      if (dh.time < stopTime) { stopTime = dh.time; stopReason = 'detector-hit'; }
    }
  }

  const pts = series
    .filter((p) => p && Number.isFinite(p.t) && p.t > hit.time + 1e-9 && p.t < stopTime - 1e-9
      && Array.isArray(p.pos) && Array.isArray(p.vel))
    .sort((a, b) => a.t - b.t);
  if (!pts.length) return fail(stopReason ? `碰撞后纯磁样本在 ${stopReason} 前为空` : '碰撞后没有可用遥测样本');

  const rows = [];
  let exitInfo = null;
  for (const p of pts) {
    if (!pointInAxisBox(p.pos, layout.fieldBox)) {
      exitInfo = { t: p.t, pos: [...p.pos], reason: 'left-field-box' };
      break;
    }
    const vb = dot(p.vel, bHat);
    const vp = sub(p.vel, mul(bHat, vb));
    const sp = norm(vp);
    const speed = norm(p.vel);
    if (!(sp > 1e-8)) {
      exitInfo = { t: p.t, reason: 'zero-perpendicular-speed' };
      break;
    }
    // 吸收/卡住后的零速或近零速不是磁力弧。阈值用碰撞出射速率的 5%，避免数值噪声误杀。
    const outSpeed = norm(hit.reflectedVelocity || hit.incidentVelocity || [0, 0, 0]);
    if (outSpeed > EPS && speed < outSpeed * 0.05) {
      exitInfo = { t: p.t, reason: 'absorbed-or-stalled' };
      break;
    }
    rows.push({
      t: p.t,
      speed,
      vPerp: sp,
      ang: Math.atan2(dot(vp, basis.v), dot(vp, basis.u)),
    });
    if (rows.length >= 180) break;   // 3s@60Hz 上限足够；避免长跑把后续状态混进教学切片
  }
  const window = rows.length ? [rows[0].t, rows[rows.length - 1].t] : null;
  if (rows.length < 10) {
    return fail(`有效匀强 B 盒内纯磁样本不足（${rows.length} 个）`, { samples: rows.length, window });
  }
  const duration = rows[rows.length - 1].t - rows[0].t;
  if (!(duration >= 0.15)) {
    return fail(`有效纯磁测量窗过短（${duration.toFixed(3)}s）`, { samples: rows.length, window });
  }

  const unwrapped = [rows[0].ang];
  for (let i = 1; i < rows.length; i++) {
    let d = rows[i].ang - rows[i - 1].ang;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    unwrapped.push(unwrapped[i - 1] + d);
  }
  const angleChange = unwrapped[unwrapped.length - 1] - unwrapped[0];
  if (Math.abs(angleChange) < 0.05) {
    return fail(`纯磁窗内速度方向角变化不足（${angleChange.toExponential(2)}rad）`, { samples: rows.length, window, angleChange });
  }

  // 最小二乘 φ(t)=φ0+ωt。匀速磁场中每个采样步的角增量噪声极小；
  // 若混入直线/突变段，端点斜率与中位步进速率会分裂，残差也会增大，此时宁可失败不编半径。
  const mt = rows.reduce((a, r) => a + r.t, 0) / rows.length;
  const ma = unwrapped.reduce((a, x) => a + x, 0) / unwrapped.length;
  let cov = 0, varT = 0;
  for (let i = 0; i < rows.length; i++) {
    cov += (rows[i].t - mt) * (unwrapped[i] - ma);
    varT += (rows[i].t - mt) * (rows[i].t - mt);
  }
  if (!(varT > EPS)) return fail('采样时间戳退化，无法回归角速率', { samples: rows.length, window, angleChange });
  const omega = cov / varT;
  const rates = [];
  for (let i = 1; i < rows.length; i++) {
    const dt = rows[i].t - rows[i - 1].t;
    if (dt > EPS) rates.push((unwrapped[i] - unwrapped[i - 1]) / dt);
  }
  const medianRate = median(rates);
  const rateMismatch = medianRate != null && Math.abs(omega) > 1e-9
    ? Math.abs(medianRate - omega) / Math.abs(omega)
    : null;
  let sse = 0, maxResidual = 0;
  for (let i = 0; i < rows.length; i++) {
    const fit = ma + omega * (rows[i].t - mt);
    const r = unwrapped[i] - fit;
    sse += r * r;
    maxResidual = Math.max(maxResidual, Math.abs(r));
  }
  const residualRms = Math.sqrt(sse / rows.length);
  const angleScale = Math.max(Math.abs(angleChange), 0.05);
  const residualRel = residualRms / angleScale;
  if (!(Math.abs(omega) > 1e-9)) {
    return fail('速度方向角速率近零：样本更像直线而非磁弯曲', { samples: rows.length, window, angleChange });
  }
  if (rateMismatch != null && rateMismatch > 0.08) {
    return fail(`角速率步进中位数与回归斜率不一致（相对差 ${(rateMismatch * 100).toFixed(1)}%），样本疑似混入直线/冲量段`, { samples: rows.length, window, angleChange });
  }
  if (maxResidual > Math.max(0.02, 0.10 * angleScale) || residualRel > 0.08) {
    return fail(`角度-时间线性残差过大（rms ${residualRms.toExponential(2)}rad），样本不是单一纯磁弧`, { samples: rows.length, window, angleChange });
  }

  const speeds = rows.map((r) => r.speed);
  const vps = rows.map((r) => r.vPerp);
  const speedMean = speeds.reduce((a, x) => a + x, 0) / speeds.length;
  const vPerpMean = vps.reduce((a, x) => a + x, 0) / vps.length;
  const speedDrift = (Math.max(...speeds) - Math.min(...speeds)) / Math.max(speedMean, EPS);
  const vPerpDrift = (Math.max(...vps) - Math.min(...vps)) / Math.max(vPerpMean, EPS);
  const radius = vPerpMean / Math.abs(omega);
  const expectedOmega = -layout.q * layout.Bmag / layout.mass;   // 绕 +bHat 的右手正号；q/B 反号会真实翻转手性
  const handednessOk = Math.sign(omega) === Math.sign(expectedOmega) || Math.abs(expectedOmega) < EPS;
  return {
    ok: true, radius, omega, expectedOmega, handednessOk,
    angleChange, speedMean, vPerpMean, speedDrift, vPerpDrift,
    samples: rows.length, window, residualRms, maxResidual, medianRate,
    truncatedBy: exitInfo?.reason || (stopReason ? stopReason : null),
    fieldWindowNote: exitInfo ? `样本在 t=${exitInfo.t.toFixed(3)}s 前按 ${exitInfo.reason} 截断` : (stopReason ? `样本在 ${stopReason} 前截断` : '样本全程处于有效匀强 B 盒内'),
  };
}

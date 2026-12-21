// 双杆电磁感应（平行光滑金属导轨 + 匀强磁场 + 一杆恒力拉动一杆自由）
// 纯分析/理论/测量模块：只读取真实仿真采样与轨迹，不回写状态、不伪造解析回放。

function norm3(v, fallback) {
  if (!Array.isArray(v) || v.length !== 3) return [...fallback];
  const n = Math.hypot(v[0], v[1], v[2]);
  if (!(n > 1e-12)) return [...fallback];
  return [v[0] / n, v[1] / n, v[2] / n];
}

function dot3(a, b) {
  return (a[0] || 0) * (b[0] || 0) + (a[1] || 0) * (b[1] || 0) + (a[2] || 0) * (b[2] || 0);
}

export function isDoubleRodEMSceneDoc(doc) {
  const ents = doc?.entities || [];
  return ents.some((e) => e && e.type === 'doubleRodEM');
}

export function analyzeDoubleRodEM(doc) {
  const ents = doc?.entities || [];
  const byId = new Map(ents.map((e) => [e.id, e]));
  const couplers = ents.filter((e) => e && e.type === 'doubleRodEM');
  const fields = ents.filter((e) => e && e.type === 'field' && e.params?.field === 'magnetic');
  const systems = [];
  const invalid = [];

  for (const c of couplers) {
    const attach = Array.isArray(c.attach) ? c.attach : [];
    if (attach.length !== 2) {
      invalid.push({ id: c.id, reason: 'doubleRodEM 必须绑定 2 根导体杆（attach=[rod1, rod2]）' });
      continue;
    }
    const rod1 = byId.get(attach[0]);
    const rod2 = byId.get(attach[1]);
    if (!rod1 || !rod2) {
      invalid.push({ id: c.id, reason: 'doubleRodEM 绑定的导体杆实体缺失' });
      continue;
    }
    if (rod1.physics?.body !== 'dynamic' || rod2.physics?.body !== 'dynamic') {
      invalid.push({ id: c.id, reason: '两根导体杆必须均为 dynamic 刚体' });
      continue;
    }
    const m1 = Number(rod1.physics?.mass);
    const m2 = Number(rod2.physics?.mass);
    const L = Number(c.params?.railLength ?? c.params?.L);
    const R = Number(c.params?.resistance ?? c.params?.R);
    const driveAxis = norm3(c.params?.driveAxis, [1, 0, 0]);
    const fieldAxis = norm3(c.params?.fieldAxis, [0, 1, 0]);

    const activeField = fields.find((f) => f.params?.enabled !== false && Array.isArray(f.params?.vector));
    const anyField = fields[0] || null;
    let B = Number(c.params?.magneticField ?? c.params?.B);
    if (activeField) {
      B = dot3(activeField.params.vector, fieldAxis);
    } else if (anyField && anyField.params?.enabled === false) {
      B = 0;
    }

    if (!(m1 > 0 && m2 > 0)) {
      invalid.push({ id: c.id, reason: '导体杆质量 m1、m2 必须为正' });
      continue;
    }
    if (!(L > 0)) {
      invalid.push({ id: c.id, reason: '导轨间距 L 必须为正' });
      continue;
    }
    if (!(R > 0)) {
      invalid.push({ id: c.id, reason: '闭合回路总电阻 R 必须为正' });
      continue;
    }
    if (!(Number.isFinite(B) && Math.abs(B) > 1e-9)) {
      invalid.push({ id: c.id, reason: '匀强磁场 B 为零或已关闭，当前无电磁感应耦合' });
      continue;
    }

    const f1Vec = Array.isArray(rod1.physics?.force) ? rod1.physics.force : [0, 0, 0];
    const f2Vec = Array.isArray(rod2.physics?.force) ? rod2.physics.force : [0, 0, 0];
    const F1 = dot3(f1Vec, driveAxis);
    const F2 = dot3(f2Vec, driveAxis);
    const v10 = dot3(rod1.physics?.linvel || [0, 0, 0], driveAxis);
    const v20 = dot3(rod2.physics?.linvel || [0, 0, 0], driveAxis);
    const R1 = Number.isFinite(Number(c.params?.R1)) ? Number(c.params.R1) : R * 0.5;
    const R2 = Number.isFinite(Number(c.params?.R2)) ? Number(c.params.R2) : R - R1;

    systems.push({
      coupler: c,
      couplerId: c.id,
      rod1,
      rod2,
      rod1Id: rod1.id,
      rod2Id: rod2.id,
      field: activeField || anyField,
      m1,
      m2,
      L,
      R,
      R1,
      R2,
      B,
      F1,
      F2,
      v10,
      v20,
      driveAxis,
      fieldAxis,
    });
  }
  return { systems, invalid };
}

export function doubleRodEMTheory(sys) {
  const { m1, m2, L, R, B, F1, F2, v10 = 0, v20 = 0 } = sys;
  const M = m1 + m2;
  const mu = (m1 * m2) / M;
  const k = (B * B * L * L) / R;
  const tau = mu / k;
  const aInf = (F1 + F2) / M;
  const a1_0 = (F1 - k * (v10 - v20)) / m1;
  const a2_0 = (F2 + k * (v10 - v20)) / m2;
  const dvInf = ((m2 * F1 - m1 * F2) * R) / (B * B * L * L * M);
  const dv0 = v10 - v20;
  const iInf = (B * L * dvInf) / R;
  const faInf = B * iInf * L;

  const at = (t) => {
    const e = Math.exp(-t / tau);
    const dv = dvInf + (dv0 - dvInf) * e;
    const vCm = (m1 * v10 + m2 * v20) / M + aInf * t;
    const v1 = vCm + (m2 / M) * dv;
    const v2 = vCm - (m1 / M) * dv;
    const emf = B * L * dv;
    const current = emf / R;
    const ampereForce = B * current * L;
    const a1 = (F1 - ampereForce) / m1;
    const a2 = (F2 + ampereForce) / m2;
    return { t, v1, v2, dv, a1, a2, emf, current, ampereForce };
  };

  return {
    m1, m2, M, mu, L, R, B, F1, F2, k, tau,
    a1_0, a2_0, aInf, dv0, dvInf, iInf, faInf,
    at,
  };
}

function linReg(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i], y = ys[i];
    sx += x; sy += y; sxx += x * x; sxy += x * y; syy += y * y;
  }
  const denom = n * sxx - sx * sx;
  if (!(Math.abs(denom) > 1e-18)) return null;
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  const ym = sy / n;
  let ssTot = 0, ssRes = 0;
  for (let i = 0; i < n; i++) {
    const pred = slope * xs[i] + intercept;
    ssTot += (ys[i] - ym) ** 2;
    ssRes += (ys[i] - pred) ** 2;
  }
  const r2 = ssTot > 1e-18 ? 1 - ssRes / ssTot : 1;
  return { slope, intercept, r2, n };
}

export function measureDoubleRodEM(sys, samples = null) {
  const th = doubleRodEMTheory(sys);
  const rows = Array.isArray(samples) ? samples.filter((s) => s && Number.isFinite(s.t)) : [];
  if (rows.length < 20) {
    return {
      ok: false,
      pass: false,
      reason: `采样点不足（当前 ${rows.length} 点，需至少 20 点）`,
      theory: th,
    };
  }

  const first = rows[0];
  const last = rows[rows.length - 1];
  const tEnd = last.t;

  // 1. 初始加速度：取 t <= min(0.08*tau, 0.05s) 且至少 3 个点做 v(t) 线性拟合
  const initCut = Math.max(rows[Math.min(4, rows.length - 1)].t, Math.min(0.08 * th.tau, 0.04));
  const initRows = rows.filter((r) => r.t <= initCut + 1e-9);
  const regA1Init = linReg(initRows.map((r) => r.t), initRows.map((r) => r.v1));
  const regA2Init = linReg(initRows.map((r) => r.t), initRows.map((r) => r.v2));
  const a1InitMeas = regA1Init ? regA1Init.slope : (rows[1].v1 - rows[0].v1) / Math.max(1e-9, rows[1].t - rows[0].t);
  const a2InitMeas = regA2Init ? regA2Init.slope : (rows[1].v2 - rows[0].v2) / Math.max(1e-9, rows[1].t - rows[0].t);

  // 2. 稳态窗口：t >= max(3.5*tau, 0.7*tEnd)
  const tailStart = Math.min(tEnd * 0.80, Math.max(4.5 * th.tau, tEnd * 0.75));
  const tailRows = rows.filter((r) => r.t >= tailStart - 1e-9);
  const regA1Tail = linReg(tailRows.map((r) => r.t), tailRows.map((r) => r.v1));
  const regA2Tail = linReg(tailRows.map((r) => r.t), tailRows.map((r) => r.v2));
  const a1TailMeas = regA1Tail ? regA1Tail.slope : 0;
  const a2TailMeas = regA2Tail ? regA2Tail.slope : 0;

  // 稳态速度差与稳态电流（取末端 15% 窗口均值，避免早段未收敛偏差）
  const endCut = Math.max(4.5 * th.tau, tEnd * 0.82);
  const endRows = rows.filter((r) => r.t >= endCut - 1e-9);
  const useEnd = endRows.length >= 5 ? endRows : tailRows;
  const dvTailMeas = useEnd.reduce((s, r) => s + (r.v1 - r.v2), 0) / useEnd.length;
  const iTailMeas = useEnd.reduce((s, r) => s + r.current, 0) / useEnd.length;
  const faTailMeas = useEnd.reduce((s, r) => s + r.ampereForce, 0) / useEnd.length;

  // 3. 指数时间常数 τ 测量：ln(|(dvInf - dv(t)) / (dvInf - dv0)|) = -t / tau
  const spanDv = th.dvInf - th.dv0;
  let tauMeas = null;
  let tauR2 = null;
  if (Math.abs(spanDv) > 1e-6) {
    const xs = [], ys = [];
    for (const r of rows) {
      if (r.t < 0.15 * th.tau || r.t > 2.6 * th.tau) continue;
      const ratio = (th.dvInf - (r.v1 - r.v2)) / spanDv;
      if (ratio > 0.04 && ratio < 0.96) {
        xs.push(r.t);
        ys.push(Math.log(ratio));
      }
    }
    const regTau = linReg(xs, ys);
    if (regTau && regTau.slope < -1e-9) {
      tauMeas = -1 / regTau.slope;
      tauR2 = regTau.r2;
    }
  }

  // 4. 能量守恒账：W_F = ΔK1 + ΔK2 + Q_Joule
  const dx1 = last.x1 - first.x1;
  const dx2 = last.x2 - first.x2;
  const workExt = th.F1 * dx1 + th.F2 * dx2;
  const k0 = 0.5 * th.m1 * first.v1 * first.v1 + 0.5 * th.m2 * first.v2 * first.v2;
  const kEnd = 0.5 * th.m1 * last.v1 * last.v1 + 0.5 * th.m2 * last.v2 * last.v2;
  const dK = kEnd - k0;
  const jouleHeat = Number(last.jouleHeat) || 0;
  const energyAccount = dK + jouleHeat;
  const energyErrPct = Math.abs(workExt) > 1e-6
    ? (Math.abs(workExt - energyAccount) / Math.abs(workExt)) * 100
    : 0;

  const relErrPct = (meas, theo) => {
    if (!(Math.abs(theo) > 1e-9)) return Math.abs(meas) * 100;
    return (Math.abs(meas - theo) / Math.abs(theo)) * 100;
  };

  const a1TailErrPct = relErrPct(a1TailMeas, th.aInf);
  const a2TailErrPct = relErrPct(a2TailMeas, th.aInf);
  const dvTailErrPct = relErrPct(dvTailMeas, th.dvInf);
  const iTailErrPct = relErrPct(iTailMeas, th.iInf);
  const tauErrPct = tauMeas != null ? relErrPct(tauMeas, th.tau) : null;

  const pass = tEnd >= 4.0 * th.tau
    && a1TailErrPct < 2.0
    && a2TailErrPct < 2.0
    && dvTailErrPct < 2.0
    && iTailErrPct < 2.0
    && (tauErrPct == null || tauErrPct < 3.0)
    && energyErrPct < 2.5;

  return {
    ok: true,
    pass,
    tEnd,
    sampleCount: rows.length,
    theory: th,
    measured: {
      a1Init: a1InitMeas,
      a2Init: a2InitMeas,
      a1Tail: a1TailMeas,
      a2Tail: a2TailMeas,
      dvTail: dvTailMeas,
      iTail: iTailMeas,
      faTail: faTailMeas,
      tau: tauMeas,
      tauR2,
      dx1,
      dx2,
      workExt,
      dK,
      jouleHeat,
      energyAccount,
      v1End: last.v1,
      v2End: last.v2,
    },
    errorsPct: {
      a1Tail: a1TailErrPct,
      a2Tail: a2TailErrPct,
      dvTail: dvTailErrPct,
      iTail: iTailErrPct,
      tau: tauErrPct,
      energy: energyErrPct,
    },
  };
}

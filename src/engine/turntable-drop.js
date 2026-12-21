// turntable-drop.js — R10 O-006「转盘落物」纯函数层
// 只做结构识别/惯量账/轨迹测量，不 import three/Rapier，不接管动力学。
// 物理事实链必须是：dynamic 转盘 + fixed bearing revolute joint + 自由落体物体 + Rapier Coulomb 接触。
// 这里读取的 rotTrails pos/linvel/angvel 是同一刚体积分状态采样；任何理论式只用于对照，绝不回写运动。
import { computeInertia } from './rigid-dynamics.js';

const EPS = 1e-9;
const Y_AXIS = [0, 1, 0];

function num(x, fallback = 0) { return Number.isFinite(x) ? x : fallback; }
function posOf(e) { return e && e.transform && Array.isArray(e.transform.pos) ? e.transform.pos : [0, 0, 0]; }
function arr3(v) { return Array.isArray(v) && v.length >= 3 ? v.map((x) => num(x)) : [0, 0, 0]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function norm(a) { return Math.hypot(a[0], a[1], a[2]); }
function normalize(a) { const n = norm(a); return n > EPS ? a.map((x) => x / n) : [0, 0, 0]; }
function med(xs) {
  const a = xs.filter(Number.isFinite).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function mean(xs) {
  const a = xs.filter(Number.isFinite);
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
}
function sd(xs) {
  const a = xs.filter(Number.isFinite);
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / a.length);
}
function pctErr(measured, theory) {
  if (!Number.isFinite(measured) || !Number.isFinite(theory) || Math.abs(theory) < EPS) return null;
  return Math.abs(measured - theory) / Math.abs(theory) * 100;
}
function inertiaYaw(spec, label, problems) {
  try {
    const calc = computeInertia({ ...(spec || {}), axis: Y_AXIS });
    const value = calc.axisInertiaCom ?? calc.axisInertia;
    if (!Number.isFinite(value) || value <= EPS) throw new Error('non-positive yaw inertia');
    return { value, calc };
  } catch (err) {
    problems.push(`${label} 缺少合法显式惯量声明：${err.message}`);
    return { value: null, calc: null };
  }
}
function boxYawInertia(e) {
  const p = e.params || {};
  const m = e.physics?.mass || 0;
  const sx = p.sx ?? p.radius * 2 ?? 0.1;
  const sz = p.sz ?? p.radius * 2 ?? 0.1;
  return m * (sx * sx + sz * sz) / 12;
}
function horizontalRadius(p, c) { return Math.hypot(p[0] - c[0], p[2] - c[2]); }

// 场景标记口径：params.turntableDrop = 'bearing' | 'table' | 'object'。
// 不用名字猜测；破坏结构时 invalid 给出具体原因（p77 负向会删除 joint/轴承验证）。
export function analyzeTurntableDrop(doc) {
  const systems = [];
  const invalid = [];
  if (!doc || !Array.isArray(doc.entities)) return { systems, invalid: [{ reason: '缺少 entities' }] };
  const ents = doc.entities;
  const tables = ents.filter((e) => e.params?.turntableDrop === 'table');
  const objects = ents.filter((e) => e.params?.turntableDrop === 'object');
  const bearings = ents.filter((e) => e.params?.turntableDrop === 'bearing');
  if (!tables.length && !objects.length) return { systems, invalid };   // 非本题型场景：安静不接管（否则 explain 分派会劫持所有 rolling/atwood 场景）
  if (tables.length !== 1 || objects.length !== 1) {
    invalid.push({ reason: `转盘落物需要恰好 1 个标记转盘和 1 个标记落物（当前 table=${tables.length}, object=${objects.length}）` });
    return { systems, invalid };
  }
  const table = tables[0];
  const object = objects[0];
  const problems = [];
  if (bearings.length !== 1) problems.push(`需要恰好 1 个固定轴承座（当前 ${bearings.length} 个）`);
  const bearing = bearings[0] || null;
  if (table.physics?.body !== 'dynamic') problems.push('转盘必须是 dynamic rigid body');
  if (object.physics?.body !== 'dynamic') problems.push('落物必须是 dynamic rigid body');
  if (bearing && bearing.physics?.body !== 'fixed') problems.push('轴承座必须是 fixed body');
  if (!(num(table.physics?.mass) > 0)) problems.push('转盘质量必须为正');
  if (!(num(object.physics?.mass) > 0)) problems.push('落物质量必须为正');
  const w0 = arr3(table.physics?.angvel)[1];
  if (!(Math.abs(w0) > 0.05)) problems.push('转盘初始角速度 angvel[1] 必须非零');
  const ow0 = arr3(object.physics?.angvel);
  const ov0 = arr3(object.physics?.linvel);
  if (norm(ow0) > 1e-7 || Math.hypot(ov0[0], ov0[2]) > 1e-7) {
    problems.push('落物初始必须零角速度且无水平速度（只允许竖直下落）');
  }

  // revolute 可在 bearing.joints 或 table.joints 上任一侧声明；两侧锚点都在各自 body-local。
  let joint = null;
  let jointOwner = null;
  for (const e of ents) {
    for (const j of (e.joints || [])) {
      if (j.type !== 'revolute') continue;
      if (e.id === table.id && j.target === (bearing && bearing.id)) { joint = j; jointOwner = e; }
      if (bearing && e.id === bearing.id && j.target === table.id) { joint = j; jointOwner = e; }
    }
  }
  if (!bearing) {
    problems.push('缺少固定轴承座，revolute bearing 无法闭合');
  } else if (!joint) {
    problems.push('转盘未通过 revolute joint 连接固定轴承座（bearing disconnected）');
  } else {
    const ax = normalize(arr3(joint.axis));
    if (Math.abs(dot(ax, Y_AXIS)) < 0.995) problems.push('轴承 revolute axis 必须沿竖直 +Y/−Y');
  }

  const tIn = inertiaYaw(table.physics?.inertia, '转盘总成', problems);
  const oIn = inertiaYaw(object.physics?.inertia, '落物', problems);
  const tp = posOf(table);
  const op = posOf(object);
  const center0 = [tp[0], tp[1], tp[2]];
  const radius = num(table.params?.radius, 0);
  const height = num(table.params?.height, 0.1);
  const dropR = horizontalRadius(op, center0);
  const objHalfH = object.type === 'cylinder'
    ? num(object.params?.height, 0.1) / 2
    : num(object.params?.sy, 0.1) / 2;
  const objHalfR = object.type === 'cylinder'
    ? num(object.params?.radius, 0.06)
    : Math.max(num(object.params?.sx, 0.1), num(object.params?.sz, 0.1)) / 2;
  const surfaceY = tp[1] + height / 2;
  const restY = surfaceY + objHalfH;
  const dropGap = op[1] - objHalfH - surfaceY;
  if (!(radius > 0.2)) problems.push('转盘半径必须为正');
  if (!(dropGap > 0.02)) problems.push('落物必须从盘面正上方下落（初始底面应高于盘面）');
  if (!(dropR > objHalfR * 1.1 && dropR < radius * 0.9)) {
    problems.push(`落点必须偏心且在盘内（r0=${dropR.toFixed(3)}m, R=${radius.toFixed(3)}m）`);
  }
  const rimSegments = table.params?.turntableRim ? Math.max(8, Math.round(table.params.rimSegments || 16)) : 0;
  if (!rimSegments) problems.push('转盘必须声明 turntableRim 外周挡边；纯平面摩擦不足以保证可重复的径向约束');
  if (problems.length) {
    invalid.push({ reason: problems.join('；'), tableId: table.id, objectId: object.id });
    return { systems, invalid };
  }
  systems.push({
    kind: 'turntable-drop',
    table,
    object,
    bearing,
    joint,
    jointOwnerId: jointOwner && jointOwner.id,
    axis: Y_AXIS,
    tableId: table.id,
    objectId: object.id,
    bearingId: bearing.id,
    center0,
    tableMass: table.physics.mass,
    objectMass: object.physics.mass,
    tableInertiaY: tIn.value,
    objectInertiaY: oIn.value,
    objectYawBoxEstimate: boxYawInertia(object),
    tableInertiaCalc: tIn.calc,
    objectInertiaCalc: oIn.calc,
    omega0Doc: w0,
    tableRadius: radius,
    tableHeight: height,
    surfaceY,
    objectHalfHeight: objHalfH,
    objectHalfRadius: objHalfR,
    restY,
    dropR0: dropR,
    dropGap,
    muTable: num(table.physics?.friction, 0),
    muObject: num(object.physics?.friction, 0),
    rimSegments,
    rimHeight: num(table.params?.rimHeight, 0.12),
    rimThickness: num(table.params?.rimThickness, 0.055),
    idealization: `轴承只约束竖直轴转动、忽略轴承摩擦/空气阻力；转盘总成 I_y=${tIn.value.toFixed(4)}kg·m² 是盘面+${rimSegments}段真实碰撞挡边的显式有效惯量声明；外周挡边是随转盘同一刚体的真实分段碰撞几何，不是吸附或脚本约束。`,
  });
  return { systems, invalid };
}

function sampleWindow(arr, t0, t1) {
  return arr.filter((s) => s && Number.isFinite(s.t) && s.t >= t0 && s.t <= t1 && Array.isArray(s.angvel) && Array.isArray(s.pos));
}
function orbitalOmega(rel, vel) {
  const r2 = rel[0] * rel[0] + rel[2] * rel[2];
  if (r2 < 1e-8) return null;
  // y component of r×v：r=(x,0,z), v=(vx,vy,vz) → z*vx − x*vz
  return (rel[2] * vel[0] - rel[0] * vel[2]) / r2;
}

// 测量协议：
// 1) contactT 由落物水平速度/贴近盘面的真实状态采样判定，不用固定脚本时间；
// 2) ω0 取接触前稳定窗中位；ωf/rf 取运行末尾稳定窗中位；
// 3) 物体轨道角速度 Ω=(r×v)_y/r²，切向滑移 = r(Ω−ωtable)，径向漂移/竖直支承另列；
// 4) L0=I0ω0（落物水平方向初始静止）；Lf=I0ωf+m rf²Ω+Iselfωobj,y。
export function measureTurntableDrop(system, rotTrails, options = {}) {
  const tt = (rotTrails && rotTrails.get instanceof Function) ? (rotTrails.get(system.tableId) || []) : [];
  const oo = (rotTrails && rotTrails.get instanceof Function) ? (rotTrails.get(system.objectId) || []) : [];
  const out = {
    enough: false,
    pass: false,
    reasons: [],
    windows: {},
    theory: {},
    measured: {},
    accounts: {},
    evidence: {},
    tolerances: {
      omegaErrPct: num(options.omegaErrPct, 18),
      angularMomentumDriftPct: num(options.angularMomentumDriftPct, 18),
      tangentialSlipRatio: num(options.tangentialSlipRatio, 0.08),
      radialDriftEnd: num(options.radialDriftEnd, 0.035),
      orbitalAgreementRatio: num(options.orbitalAgreementRatio, 0.08),
      postWindow: num(options.postWindow, 0.8),
    },
  };
  if (tt.length < 12 || oo.length < 12) {
    out.reasons.push('rotTrails 采样不足：ω0/ωf/rf/滑移证据必须来自同一刚体状态序列');
    return out;
  }
  const firstT = Math.max(tt[0].t, oo[0].t);
  const lastT = Math.min(tt[tt.length - 1].t, oo[oo.length - 1].t);
  if (!(lastT - firstT > 0.8)) {
    out.reasons.push('运行窗口太短，无法区分接触前/共旋转后两个稳定窗');
    return out;
  }

  // 接触时刻：优先用物体水平速度被摩擦带起；若采样稀疏，用底面接近盘面辅助。
  let contactT = null;
  for (const s of oo) {
    const v = s.linvel || [0, 0, 0];
    const nearSurface = s.pos[1] <= system.restY + 0.018;
    if (nearSurface && Math.hypot(v[0], v[2]) > 0.035) { contactT = s.t; break; }
  }
  if (contactT == null) {
    for (const s of oo) {
      if (s.pos[1] <= system.restY + 0.012) { contactT = s.t; break; }
    }
  }
  if (contactT == null) {
    out.reasons.push('落物从未接触转盘（miss-disk/偏移落点）——不能伪造角动量交换');
    out.evidence.contacted = false;
    return out;
  }
  out.evidence.contacted = true;
  out.evidence.contactT = contactT;

  // 接触前窗：最多取接触前 0.28s；若下落很短也接受 ≥0.12s，因为转盘在接触前物理上不受落物影响。
  const preEnd = Math.max(firstT + 0.05, contactT - 0.035);
  const preStart = Math.max(firstT, preEnd - 0.28);
  const pre = sampleWindow(tt, preStart, preEnd);
  const postEnd = lastT;
  const postStart = Math.max(contactT + 0.9, postEnd - out.tolerances.postWindow);
  const postT = sampleWindow(tt, postStart, postEnd);
  const postO = sampleWindow(oo, postStart, postEnd);
  out.windows = {
    pre: { start: preStart, end: preEnd, samples: pre.length },
    post: { start: postStart, end: postEnd, tableSamples: postT.length, objectSamples: postO.length },
  };
  if (pre.length < 5 || postT.length < 8 || postO.length < 8) {
    out.reasons.push(`稳定窗样本不足（pre=${pre.length}, post=${postT.length}/${postO.length}）`);
    return out;
  }

  const omega0 = med(pre.map((s) => s.angvel[1]));
  const omegaF = med(postT.map((s) => s.angvel[1]));
  const omega0Sd = sd(pre.map((s) => s.angvel[1]));
  const omegaFSd = sd(postT.map((s) => s.angvel[1]));
  const centerSamples = postT.map((s) => s.pos);
  const cx = mean(centerSamples.map((p) => p[0]));
  const cz = mean(centerSamples.map((p) => p[2]));
  const rows = [];
  for (const so of postO) {
    // 桌/物采样同 1/60s 时钟；用最近（通常同刻）的转盘样本求中心/ω。
    let st = postT[0];
    let best = Math.abs(so.t - st.t);
    for (const q of postT) {
      const d = Math.abs(so.t - q.t);
      if (d < best) { best = d; st = q; }
    }
    if (!st || best > 0.02) continue;
    const rel = [so.pos[0] - st.pos[0], 0, so.pos[2] - st.pos[2]];
    const vel = so.linvel || [0, 0, 0];
    const r = Math.hypot(rel[0], rel[2]);
    const orb = orbitalOmega(rel, vel);
    const radialV = r > EPS ? (rel[0] * vel[0] + rel[2] * vel[2]) / r : 0;
    const tangentialSlip = orb == null ? null : r * (orb - st.angvel[1]);
    rows.push({
      t: so.t, r, orbitalOmega: orb, radialV, tangentialSlip,
      y: so.pos[1], objectWy: so.angvel[1], tableWy: st.angvel[1],
    });
  }
  if (rows.length < 7) {
    out.reasons.push('盘后共旋转窗缺少物体 pos/linvel 采样');
    return out;
  }
  const rf = med(rows.map((x) => x.r));
  const omegaObjOrbit = med(rows.map((x) => x.orbitalOmega));
  const objectWy = med(rows.map((x) => x.objectWy));
  const slipAbs = rows.map((x) => Math.abs(x.tangentialSlip)).filter(Number.isFinite);
  const slipRms = Math.sqrt(mean(slipAbs.map((x) => x * x)) || 0);
  const surfaceSpeed = Math.max(0.05, Math.abs(omegaF * rf));
  const slipRatio = slipRms / surfaceSpeed;
  const radialEnd = Math.abs((rows[rows.length - 1].r || 0) - rf);
  const radialRange = Math.max(...rows.map((x) => x.r)) - Math.min(...rows.map((x) => x.r));
  const yMed = med(rows.map((x) => x.y));
  const supportedOnDisk = yMed != null && Math.abs(yMed - system.restY) <= 0.035 && rf < system.tableRadius + 0.08;
  const orbitalAgreement = Math.abs((omegaObjOrbit || 0) - omegaF) / Math.max(Math.abs(omegaF), 0.05);
  const preStable = omega0Sd / Math.max(Math.abs(omega0), 0.05) < 0.01;
  const postStable = omegaFSd / Math.max(Math.abs(omegaF), 0.05) < 0.025 && radialRange < 0.12;

  const I0 = system.tableInertiaY;
  const m = system.objectMass;
  const Iself = system.objectInertiaY;
  const L0 = I0 * omega0;
  const LobjectOrbit = m * rf * rf * (omegaObjOrbit || 0);
  const LobjectSpin = Iself * (objectWy || 0);
  const Lf = I0 * omegaF + LobjectOrbit + LobjectSpin;
  const lDriftPct = Math.abs(Lf - L0) / Math.max(Math.abs(L0), EPS) * 100;
  const inertiaFinal = I0 + m * rf * rf + Iself;
  const omegaIdeal = L0 / inertiaFinal;
  const omegaErrPct = pctErr(omegaF, omegaIdeal);
  const ratio = omegaF / omega0;
  const sameDirection = Math.sign(omegaF) === Math.sign(omega0);
  const coRotation = !!(supportedOnDisk && slipRatio <= out.tolerances.tangentialSlipRatio
    && radialEnd <= out.tolerances.radialDriftEnd
    && orbitalAgreement <= out.tolerances.orbitalAgreementRatio);
  // 注意：高中点质量口径的“共同旋转”是质心轨道 Ω≈转盘 ω；有限尺寸物块的 yaw 自转
  // objectWy 仍单列进 L 账/证据，但不得把它硬等同于轨道共转——接触 patch 的微滑移/姿态进动
  // 是真实刚体效应，不是全盘否决条件。Iself 对总账仅千分之一千克平方米量级。

  out.enough = true;
  out.theory = {
    formula: 'I0ω0=(I0+m·rf²+Iself)ωf（无轴承外扭矩/无空气阻力的理想账）',
    I0,
    mass: m,
    rf,
    Iself,
    L0,
    inertiaFinal,
    omegaIdeal,
    omega0,
  };
  out.measured = {
    omega0,
    omegaF,
    omegaIdeal,
    omegaErrPct,
    ratio,
    rf,
    objectOrbitalOmega: omegaObjOrbit,
    objectSpinY: objectWy,
  };
  out.accounts = {
    L0,
    Lf,
    tableL: I0 * omegaF,
    objectOrbitL: LobjectOrbit,
    objectSpinL: LobjectSpin,
    angularMomentumDriftPct: lDriftPct,
    omegaAccountFormula: 'Lf=I0ωf+m rf²Ωobject+Iselfωobject,y',
  };
  out.evidence = {
    ...out.evidence,
    preStable,
    postStable,
    omega0Sd,
    omegaFSd,
    coRotation,
    supportedOnDisk,
    tangentialSlipRms: slipRms,
    tangentialSlipRatio: slipRatio,
    surfaceSpeed,
    radialEnd,
    radialRange,
    orbitalAgreement,
    objectY: yMed,
    restY: system.restY,
    tableCenter: [cx, system.surfaceY, cz],
    rimSegments: system.rimSegments,
    collisionGeometryDisclosure: system.idealization,
  };
  if (!preStable) out.reasons.push('接触前 ω0 窗不稳定');
  if (!postStable) out.reasons.push('接触后 ωf/rf 末窗尚未稳定');
  if (!sameDirection) out.reasons.push('末态转盘反向，违背单边摩擦带动物理预期');
  if (!(ratio < 0.995)) out.reasons.push('转盘未因落物接触而减速（未形成角动量转移）');
  if (!supportedOnDisk) out.reasons.push('落物末态未被盘面/挡边支承在转盘内（可能滑出或 miss-disk）');
  if (!coRotation) out.reasons.push('末态未达近共同旋转：切向滑移/径向漂移/轨道角速度一致性超差');
  if (omegaErrPct == null || omegaErrPct > out.tolerances.omegaErrPct) out.reasons.push(`ωf 与理想角动量式偏差过大（${omegaErrPct == null ? '—' : omegaErrPct.toFixed(2)}%）`);
  if (lDriftPct > out.tolerances.angularMomentumDriftPct) out.reasons.push(`竖直轴角动量账漂移过大（${lDriftPct.toFixed(2)}%）`);
  out.pass = out.reasons.length === 0;
  return out;
}

export function turntableDropVerdictLine(measured) {
  if (!measured || !measured.enough) return '测量不足';
  const m = measured.measured;
  const a = measured.accounts;
  return `ω ${m.omega0.toFixed(3)}→${m.omegaF.toFixed(3)} rad/s（理论 ${m.omegaIdeal.toFixed(3)}，偏差 ${m.omegaErrPct == null ? '—' : m.omegaErrPct.toFixed(2)}%），rf=${m.rf.toFixed(3)}m，L账漂移 ${a.angularMomentumDriftPct.toFixed(2)}%`;
}

// lever-torque.js — O-006 杠杆/力矩实验台纯函数核心。
// 只读 scene-doc 与真实物理采样（rotTrails），不推进、不覆盖任何位姿：
// Rapier revolute pivot + fixed/weld joints 是唯一的动力学权威。
export const LEVER_MIN_MASSES = 2;

const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const clampAbs = (v) => Math.abs(v);
const fmtn = (v, n = 3) => (Number.isFinite(v) ? +v.toFixed(n) : null);

export function boxInertiaZ(mass, sx, sy) {
  return mass * (sx * sx + sy * sy) / 12;
}

// 与 runtime 的质量/惯量权威同口径：若实体声明 interface inertia，理论用声明张量/形状；
// 未声明的焊接质量块用 Rapier cuboid COM 惯量 m(sx²+sy²)/12。
export function comInertiaZ(ent) {
  const ph = ent.physics || {};
  const p = ent.params || {};
  const m = ph.mass || 0;
  const inf = ph.inertia || null;
  if (inf && Array.isArray(inf.tensor) && Array.isArray(inf.tensor[2])) return inf.tensor[2][2];
  if (inf && inf.shape === 'rectPlate' && Number.isFinite(inf.length)) return inf.mass * inf.length * inf.length / 12;
  if (inf && inf.shape === 'rodCenter' && Number.isFinite(inf.length)) return inf.mass * inf.length * inf.length / 12;
  if (inf && inf.shape === 'custom' && Number.isFinite(inf.value) && Array.isArray(inf.axis) && Math.abs(inf.axis[2] || 0) > 0.999) return inf.value;
  if (Number.isFinite(p.sx) && Number.isFinite(p.sy)) return boxInertiaZ(m, p.sx, p.sy);
  if (Number.isFinite(p.radius) && Number.isFinite(p.height)) return 0.5 * m * p.radius * p.radius;
  return m * 0.01;
}

function jointIsFixed(j) { return j && (j.type === 'fixed' || j.type === 'weld'); }
function vecNear(a, b, tol = 1e-7) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);
}

// 分析一个「固定支点 --revolute--> 水平梁 --fixed/weld--> 若干质量块」工位。
// 返回值同时包含可教学化 rows 与不支持原因；坏结构绝不猜参数。
export function analyzeLeverAssembly(doc, owner, joint) {
  const byId = new Map((doc.entities || []).map((e) => [e.id, e]));
  const beam = byId.get(joint.target);
  const bad = [];
  if (!owner || owner.physics?.body !== 'fixed') bad.push('支点座必须是固定体');
  if (!beam || beam.physics?.body !== 'dynamic') bad.push('杠杆梁必须是动态刚体');
  if (!vecNear(joint.axis || [0, 0, 1], [0, 0, 1], 1e-6)) bad.push('当前解释器只支持绕 z 轴的水平转轴');
  const br = beam?.transform?.rot || [0, 0, 0];
  if (Math.abs(br[0] || 0) > 0.02 || Math.abs(br[1] || 0) > 0.02 || Math.abs(br[2] || 0) > 0.05) bad.push('梁初始必须近似水平（小角例外尚未泛化）');
  const bp = beam?.params || {};
  if (!(bp.sx > 0.4) || !(bp.sx > 5 * (bp.sy || 1))) bad.push('杠杆梁必须是沿局部 x 的长梁');
  const welds = ((beam && beam.joints) || []).filter(jointIsFixed);
  const masses = [];
  for (const w of welds) {
    const ent = byId.get(w.target);
    if (!ent) { bad.push('焊接质量块 target 缺失'); continue; }
    if (ent.physics?.body !== 'dynamic') bad.push(`质量块「${ent.name || ent.id}」必须是动态刚体`);
    masses.push({ ent, joint: w });
  }
  if (masses.length < LEVER_MIN_MASSES) bad.push(`刚性连接质量块不足（至少 ${LEVER_MIN_MASSES} 个）`);
  if (bad.length) {
    return { valid: false, reason: bad.join('；'), invalidReasons: bad, owner, beam, joint, masses };
  }

  const gravity = Number.isFinite(doc.gravity) ? doc.gravity : -9.81;
  const pivot = [
    owner.transform.pos[0] + (joint.anchor1?.[0] || 0),
    owner.transform.pos[1] + (joint.anchor1?.[1] || 0),
    owner.transform.pos[2] + (joint.anchor1?.[2] || 0),
  ];
  const mkRow = (ent, role) => {
    const pos = ent.transform.pos;
    const r = vsub(pos, pivot);
    const m = ent.physics.mass || 0;
    const force = [0, m * gravity, 0];
    // τz = rx Fy - ry Fx；本场景重力 Fx=0，保留完整叉乘形式便于泛化。
    const torqueZ = r[0] * force[1] - r[1] * force[0];
    const pointI = m * (r[0] * r[0] + r[1] * r[1]);
    const ownI = comInertiaZ(ent);
    return {
      id: ent.id, name: ent.name || ent.id, role,
      mass: m, pos: [...pos], r, force,
      leverArmX: r[0], torqueZ, pointI, ownI, inertiaZ: pointI + ownI,
    };
  };
  const rows = [mkRow(beam, 'beam'), ...masses.map((x) => mkRow(x.ent, 'mass'))];
  const inertiaZ = rows.reduce((a, r) => a + r.inertiaZ, 0);
  const netTorqueZ = rows.reduce((a, r) => a + r.torqueZ, 0);
  const alpha0 = inertiaZ > 0 ? netTorqueZ / inertiaZ : NaN;
  const torqueScale = rows.reduce((a, r) => a + Math.abs(r.torqueZ), 0);
  const balanced = Math.abs(netTorqueZ) <= Math.max(0.015, torqueScale * 0.01);
  const pivotOffsetX = joint.anchor2?.[0] || 0;
  return {
    valid: true,
    owner, beam, joint,
    pivot, pivotOffsetX,
    welds, masses: masses.map((x) => x.ent),
    rows, inertiaZ, netTorqueZ, alpha0, balanced,
    gravity,
    supportName: owner.name || owner.id,
    beamName: beam.name || beam.id,
    axis: [0, 0, 1],
    summaryGeometry: {
      length: bp.sx, mass: beam.physics.mass,
      massCount: masses.length,
    },
  };
}

// 找出文档中全部候选杠杆工位（按支点 x 排序）。坏候选保留在 invalid 中，
// 供解释器做 supported:false，而不是沉默落到别的题型。
export function findLeverTorqueAssemblies(doc) {
  doc = doc || { entities: [] };
  const out = [];
  const invalid = [];
  const seen = new Set();
  for (const owner of doc.entities || []) {
    for (const joint of owner.joints || []) {
      if (joint.type !== 'revolute') continue;
      const key = `${owner.id}->${joint.target}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const a = analyzeLeverAssembly(doc, owner, joint);
      if (a.valid) out.push(a);
      else invalid.push(a);
    }
  }
  out.sort((a, b) => a.pivot[0] - b.pivot[0]);
  return { assemblies: out, invalid };
}

// ωz(t) 初段最小二乘斜率 = 实测初始角加速度。采样来自 solver 的真实角速度，
// 不用位置二次差分（会把接触/约束瞬态放大成假误差）。
export function fitAngularAcceleration(samples, tMax = 0.24, tMin = 0) {
  const pts = (samples || []).filter((s) => s && Number.isFinite(s.t) && Number.isFinite(s.wz) && s.t >= tMin && s.t <= tMax);
  if (pts.length < 4) return null;
  const n = pts.length;
  let st = 0, sw = 0, stt = 0, stw = 0;
  for (const p of pts) { st += p.t; sw += p.wz; stt += p.t * p.t; stw += p.t * p.wz; }
  const den = n * stt - st * st;
  if (!(Math.abs(den) > 1e-12)) return null;
  const slope = (n * stw - st * sw) / den;
  const intercept = (sw - slope * st) / n;
  let sse = 0;
  for (const p of pts) { const e = p.wz - (intercept + slope * p.t); sse += e * e; }
  return { alpha: slope, intercept, rmse: Math.sqrt(sse / n), n, tMax: pts[pts.length - 1].t };
}

export function measureLeverMotion(samples, { alphaWindow = 0.24, balanceWindow = 1.2 } = {}) {
  const arr = (samples || []).filter((s) => s && Number.isFinite(s.t));
  if (!arr.length) return { enough: false, reason: '缺少转动采样' };
  const a0 = arr[0].rotz || 0;
  // rotz 是 atan2 主值，连续转动超过 ±π 会回卷。教学测量必须按采样连续性展开，
  // 否则失衡杠杆转过半圈后 finalAngle 会莫名变号/缩水（拟合 α 用 ωz，本身不受影响）。
  let maxAbsAngle = 0, maxAbsOmega = 0, minRot = Infinity, maxRot = -Infinity;
  let unwrapOffset = 0, prevAngle = a0, lastAngle = a0;
  const TWO_PI = Math.PI * 2;
  for (const s of arr) {
    const raw = s.rotz || 0;
    let angle = raw + unwrapOffset;
    while (angle - prevAngle > Math.PI) { unwrapOffset -= TWO_PI; angle = raw + unwrapOffset; }
    while (angle - prevAngle < -Math.PI) { unwrapOffset += TWO_PI; angle = raw + unwrapOffset; }
    prevAngle = angle;
    lastAngle = angle;
    if (s.t <= balanceWindow) {
      maxAbsAngle = Math.max(maxAbsAngle, Math.abs(angle - a0));
      maxAbsOmega = Math.max(maxAbsOmega, Math.abs(s.wz || 0));
    }
    minRot = Math.min(minRot, angle);
    maxRot = Math.max(maxRot, angle);
  }
  const fit = fitAngularAcceleration(arr, alphaWindow, 0.015);
  const last = arr[arr.length - 1];
  return {
    enough: arr.length >= 8 && !!fit,
    samples: arr.length,
    alphaMeas: fit ? fit.alpha : null,
    alphaFitRmse: fit ? fit.rmse : null,
    finalAngle: lastAngle - a0,
    finalOmega: last.wz || 0,
    rotTravel: maxRot - minRot,
    maxAbsAngle, maxAbsOmega,
    tEnd: last.t,
  };
}

export function compareLeverStation(station, samples, opts = {}) {
  const meas = measureLeverMotion(samples, opts);
  if (!meas.enough) return { station, measured: meas, pass: false, reason: meas.reason || '转动采样不足' };
  const alphaErr = Number.isFinite(station.alpha0) && Math.abs(station.alpha0) > 1e-9
    ? Math.abs((meas.alphaMeas - station.alpha0) / station.alpha0) * 100
    : null;
  const signOk = Math.abs(station.alpha0) < 1e-9 || Math.sign(meas.alphaMeas || 0) === Math.sign(station.alpha0);
  // 平衡工位不是「脚本锁死」：它仍是动态多刚体，判据是真实采样在小时间窗内保持近零扰动。
  // 阈值覆盖 Rapier 焊接/铰链数值残量；不平衡工位则按 α=τ/I 初值对照。
  const balancePass = meas.maxAbsAngle < 0.018 && meas.maxAbsOmega < 0.12;
  const alphaPass = alphaErr != null && alphaErr <= (opts.alphaTolPct || 12) && signOk;
  return {
    station, measured: meas,
    alphaErrPct: alphaErr,
    signOk,
    pass: station.balanced ? balancePass : alphaPass,
    balancePass, alphaPass,
  };
}

export function summarizeLeverRows(station) {
  return station.rows.map((r) => ({
    id: r.id,
    name: String(r.name).replace(/（.*?）/g, ''),
    role: r.role,
    mass: fmtn(r.mass, 3),
    x: fmtn(r.leverArmX, 3),
    torque: fmtn(r.torqueZ, 4),
    inertia: fmtn(r.inertiaZ, 4),
  }));
}

export function leverStationLabel(station, idx) {
  const side = idx === 0 ? '左' : idx === 1 ? '右' : `${idx + 1}`;
  return `${side}工位`;
}

// Explicit four-object classroom lever: do not infer an axis, role or starting angle.
export function inspectClassLever(plan) {
  const j=plan.leverBalance, fail=issue=>({issue});
  if(!j || j.schema!==1 || j.mode!=='center-hinge' ||
     Object.keys(j).some(k=>!['schema','mode','support','beam','left','right','armM'].includes(k)))
    return fail('杠杆必须是中心自由铰支，不可改成锁具或其他约束');
  const idx=[j.support,j.beam,j.left,j.right], e=plan.entities||[];
  if(e.length!==4||new Set(idx).size!==4||idx.some(i=>!Number.isInteger(i)||e[i]?.type!=='box')||
     plan.attaches?.length||plan.joint||plan.removals?.length)
    return fail('必须只有一个支座、一根梁及左右两个独立砝码');
  const [support,beam,left,right]=idx.map(i=>e[i].given||{});
  const mOK=x=>Number.isFinite(x)&&x>=.1&&x<=8;
  if(!support.fixed||beam.fixed||left.fixed||right.fixed||![beam,left,right].every(x=>mOK(x.mass)))
    return fail('只固定支座，梁和砝码必须有真实质量并随铰轴自由转动');
  if(!Array.isArray(j.armM)||j.armM.length!==2||j.armM.some(x=>!Number.isFinite(x)||x<.16||x>1.5))
    return fail('两侧需明确给出相对中心铰轴的正米制距离（0.16–1.50 m）');
  return {idx,arms:j.armM,masses:[beam.mass,left.mass,right.mass]};
}
export function classLeverWeld(beam,load) {
  return {type:'fixed',target:load.id,
    anchor1:[load.transform.pos[0]-beam.transform.pos[0],-beam.params.sy/2,0],
    anchor2:[0,load.params.sy/2,0]};
}

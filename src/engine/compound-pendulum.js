// compound-pendulum.js — O-006 复摆/支点位置实验台的纯函数核心。
// 这里只做可单测的几何、理论与角度序列测量；动力学权威仍是 Rapier revolute joint。
// 公式：I_p = I_c + m d²，T = 2π√(I_p/(m g d))；均匀细杆 I_c = mL²/12。

export function norm3(v) { return Math.hypot(v[0], v[1], v[2]); }
export function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function scale3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
export function normalize3(v) {
  const n = norm3(v);
  return n > 1e-12 ? scale3(v, 1 / n) : null;
}

export function compoundPendulumTheory({ length, mass, pivotDistance, gravity }) {
  const L = Number(length), m = Number(mass), d = Number(pivotDistance), g = Math.abs(Number(gravity));
  if (!(L > 0) || !(m > 0) || !(d > 0) || !(g > 0)) return null;
  const ic = m * L * L / 12;
  const ip = ic + m * d * d;
  const period = 2 * Math.PI * Math.sqrt(ip / (m * g * d));
  const equivalentLength = ip / (m * d);   // T=2π√(L_eq/g) 的等效单摆长
  return { length: L, mass: m, pivotDistance: d, gravity: g, ic, ip, period, equivalentLength };
}

function longAxisForBox(params) {
  const dims = [Math.abs(params?.sx ?? 0), Math.abs(params?.sy ?? 0), Math.abs(params?.sz ?? 0)];
  const axisIndex = dims.indexOf(Math.max(...dims));
  const axis = [0, 0, 0];
  axis[axisIndex] = 1;
  return { axisIndex, axis, length: dims[axisIndex], dims };
}

function nearZeroRot(ent, tol = 1e-7) {
  const r = ent?.transform?.rot || [0, 0, 0];
  return Math.hypot(r[0] || 0, r[1] || 0) <= tol;   // z 摆动允许非零 rotz；x/y 旋转会让 anchor 世界换算变复杂
}

// 从一个 revolute joint 提取「均匀杆绕水平固定轴」的最小合法结构。
// 返回 null 表示不是候选；candidate.invalid 给出明确不支持原因（供解释器诚实降级）。
export function analyzeRevolutePendulum(doc, owner, joint) {
  const byId = new Map((doc?.entities || []).map((e) => [e.id, e]));
  const support = owner;
  const rod = byId.get(joint?.target);
  const bad = (reason) => ({ valid: false, reason, support, rod, joint });
  if (!support || !rod) return bad('revolute joint 端点缺失');
  if (support.physics?.body !== 'fixed') return bad('支点座必须是 fixed 刚体');
  if (rod.physics?.body !== 'dynamic') return bad('摆杆必须是 dynamic 刚体');
  const geom = longAxisForBox(rod.params || {});
  if (!(geom.length > 0.05)) return bad('摆杆最长维度过小，无法按均匀杆识别');
  const dimsSorted = [...geom.dims].sort((a, b) => b - a);
  if (dimsSorted[1] > dimsSorted[0] * 0.35) return bad('实体三个维度接近，不能按均匀细杆复摆处理');
  const anchor2 = Array.isArray(joint.anchor2) ? joint.anchor2 : [0, 0, 0];
  const along = Math.abs(anchor2[geom.axisIndex] || 0);
  const transverse = Math.sqrt(Math.max(0, dot3(anchor2, anchor2) - along * along));
  if (transverse > 0.02 * geom.length + 1e-5) return bad('支点不在摆杆几何长轴上，均匀杆复摆模型不适用');
  if (along > geom.length / 2 + 1e-5) return bad('支点超出杆端，几何配置非法');
  if (along < 0.015) return bad('支点位于/贴近质心（d≈0）：回复力矩趋零，不能套小角复摆周期公式');
  const axis = normalize3(Array.isArray(joint.axis) ? joint.axis : [0, 0, 1]);
  if (!axis) return bad('铰链轴缺失或为零向量');
  const down = [0, -1, 0];
  if (Math.abs(dot3(axis, down)) > 0.08) return bad('铰链轴不是水平轴：重力矩不是单平面复摆形式');
  if (Math.abs(dot3(axis, geom.axis)) > 0.08) return bad('铰链轴未与杆长轴垂直：不是复摆摆动而是扭/旋运动');
  if (!nearZeroRot(support)) return bad('支点座自身带 x/y 旋转：当前解释器不能无歧义换算局部支点');
  const sp = support.transform?.pos || [0, 0, 0];
  const anchor1 = Array.isArray(joint.anchor1) ? joint.anchor1 : [0, 0, 0];
  const pivot = [sp[0] + anchor1[0], sp[1] + anchor1[1], sp[2] + anchor1[2]];
  const cp = rod.transform?.pos || [0, 0, 0];
  const radial = sub3(cp, pivot);
  const h0 = cross3(axis, down);
  const swingHat = normalize3(h0);
  if (!swingHat) return bad('无法由铰链轴与重力方向构造摆动平面');
  const x0 = dot3(radial, swingHat);
  const y0 = dot3(radial, down);
  const angle0 = Math.atan2(x0, y0);   // 相对竖直向下平衡位；revolute 初态应满足 |radial|≈d
  const radialLen = norm3(radial);
  if (Math.abs(radialLen - along) > Math.max(0.015, along * 0.03)) {
    return bad(`初始质心到支点距离 ${radialLen.toFixed(4)}m 与 anchor2=${along.toFixed(4)}m 不一致：铰链配置未闭合`);
  }
  return {
    valid: true,
    support, rod, joint,
    supportId: support.id,
    rodId: rod.id,
    rodName: rod.name || rod.id,
    supportName: support.name || support.id,
    pivot,
    pivotDistance: along,
    length: geom.length,
    mass: rod.physics.mass,
    axis,
    swingHat,
    axisIndex: geom.axisIndex,
    angle0,
    theory: compoundPendulumTheory({ length: geom.length, mass: rod.physics.mass, pivotDistance: along, gravity: Math.abs(doc?.gravity ?? -9.81) }),
  };
}

export function findCompoundPendulums(doc) {
  const out = [];
  const invalid = [];
  for (const owner of (doc?.entities || [])) {
    for (const joint of (owner.joints || [])) {
      if (!joint || joint.type !== 'revolute') continue;
      const row = analyzeRevolutePendulum(doc, owner, joint);
      if (row.valid) out.push(row);
      else invalid.push(row);
    }
  }
  return { pendulums: out, invalid };
}

// 由 pivot→COM 世界轨迹采样计算相对竖直向下平衡位的摆角序列。
// trail 点是 runtime 的 [x,y,z,speed]；axis/swingHat 与 analyzeRevolutePendulum 同口径。
export function anglesFromTrail(trail, pivot, axis) {
  const down = [0, -1, 0];
  const swingHat = normalize3(cross3(axis, down));
  if (!swingHat) return [];
  return (trail || []).map((p) => {
    const r = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
    return Math.atan2(dot3(r, swingHat), dot3(r, down));
  });
}

// 小角振动周期测量：三点平滑 + 负→正零穿越线性插值，取同向穿越间隔中位数。
// 返回 null 表示采样不足/没有完整周期；绝不插值伪造。
export function measurePeriodFromAngles(angles, clock, { zeroOnly = false } = {}) {
  if (!Array.isArray(angles) || angles.length < 12) return null;
  const times = Array.isArray(clock) ? clock : null;
  if(times ? (times.length!==angles.length||times.some((t,i)=>!Number.isFinite(t)||(i>0&&t<=times[i-1]))) : !(clock>0))return null;
  const at=(i)=>times?times[i]:i*clock;
  const sm = angles.map((_, i) => {
    const a = angles[Math.max(0, i - 1)], b = angles[i], c = angles[Math.min(angles.length - 1, i + 1)];
    return (a + b + c) / 3;
  });
  const crossings = [];
  for (let i = 1; i < sm.length; i++) {
    const a = sm[i - 1], b = sm[i];
    if (a < 0 && b >= 0 && b - a > 1e-9) {
      const u = -a / (b - a);
      crossings.push(at(i-1)+u*(at(i)-at(i-1)));
    }
  }
  if (crossings.length < 2) {
    if(zeroOnly)return null;
    // 峰值间隔兜底（仍然是角位置测量）：用于首采样刚好错过一侧零穿越的短窗口。
    const peaks = [];
    for (let i = 1; i < sm.length - 1; i++) {
      if (sm[i] >= sm[i - 1] && sm[i] > sm[i + 1] && sm[i] > 0.01) peaks.push(at(i));
    }
    if (peaks.length < 2) return null;
    const pg = peaks.slice(1).map((t, i) => t - peaks[i]).sort((a, b) => a - b);
    return {
      period: pg[Math.floor(pg.length / 2)],
      crossings: peaks.length,
      method: 'angle-peak-interval',
      amplitude: Math.max(...sm) - Math.min(...sm),
    };
  }
  const gaps = crossings.slice(1).map((t, i) => t - crossings[i]).sort((a, b) => a - b);
  return {
    period: gaps[Math.floor(gaps.length / 2)],
    crossings: crossings.length,
    crossingTimes: crossings,
    method: 'upward-zero-crossing',
    amplitude: Math.max(...sm) - Math.min(...sm),
  };
}

// Exact ideal-plane simple pendulum: T = 4√(L/g) K(sin(θ₀/2)).
export function simplePendulumPeriod(L,g,thetaRad=0) {
  if(!(L>0&&g>0&&Number.isFinite(thetaRad)&&Math.abs(thetaRad)<Math.PI))return null;
  let a=1,b=Math.cos(thetaRad/2);
  for(let i=0;i<12&&Math.abs(a-b)>1e-13;i++)[a,b]=[(a+b)/2,Math.sqrt(a*b)];
  return 2*Math.PI*Math.sqrt(L/g)/a;
}

export function pendulumAmplitudeModels(doc) {
  const g=Math.abs(doc?.gravity),es=doc?.entities??[];
  if(es.length!==6||!g||es.some(e=>e.visible===false))return [];
  const ropes=es.filter(e=>e.type==='rope'&&e.attach?.length===2), tagged=es.filter(e=>e.type==='sphere'&&e.params?.amplitudePendulum);
  if(ropes.length!==2||tagged.length!==2)return [];
  const found=[];
  for(const r of ropes){
    const b=tagged.find(b=>r.attach.includes(b.id)), a=es.find(e=>e.type==='box'&&e.physics?.body==='fixed'&&r.attach.includes(e.id));
    if(!b||!a||b.physics?.body!=='dynamic'||b.physics.linDamping!==0||(b.physics.gravityScale??1)!==1||
       b.physics.force||b.physics.loads?.length||b.physics.drag||b.physics.linvel?.some(v=>Math.abs(v)>1e-9)||
       b.joints?.length||found.some(q=>q.ball.id===b.id||q.anchor.id===a.id))return [];
    const pivot=a.transform.pos,d=b.transform.pos.map((x,i)=>x-pivot[i]), length=r.params.length;
    const theta=Math.atan2(d[0],-d[1]), degrees=theta*180/Math.PI;
    if(!(degrees>=1.9&&degrees<=75.1)||Math.abs(d[2])>.002||Math.abs(Math.hypot(...d)-length)>.002||!(length>0))return [];
    found.push({anchor:a,ball:b,pivot,length,theta,degrees,small:simplePendulumPeriod(length,g),finite:simplePendulumPeriod(length,g,theta)});
  }
  found.sort((a,b)=>a.pivot[0]-b.pivot[0]);
  const [l,r]=found;
  if(Math.abs(l.length-r.length)>.001||Math.abs(l.ball.physics.mass-r.ball.physics.mass)>1e-8||
     Math.abs(l.degrees-r.degrees)<.9||Math.abs(l.pivot[2]-r.pivot[2])>.002||
     r.pivot[0]-l.pivot[0]<=l.length*Math.sin(l.theta)+r.length*Math.sin(r.theta)+l.ball.params.radius+r.ball.params.radius+.04)return [];
  return found;
}

export function samplePendulumAmplitude(row,tracks,times) {
  const path=tracks?.get(row.ball.id), clock=times?.get(row.ball.id);
  if(!path?.length||!clock?.length)return null;
  const a=path.map(p=>Math.atan2(p[0]-row.pivot[0],row.pivot[1]-p[1]));
  return measurePeriodFromAngles(a,clock,{zeroOnly:true});
}

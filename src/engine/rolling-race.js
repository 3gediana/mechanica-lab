// rolling-race.js — R10/O-006 转动惯量滚动竞速：结构分析、理论对照与真实轨迹测量
// 纯函数层，不 import three/Rapier。物理本身仍由 Runtime/Rapier 接触求解；这里只把
// 「同一真实状态采样」换算成到达时间、加速度、排序与 v/(ωR) 无滑证据。
import {
  computeInertia,
  momentAboutAxis,
  rollingInclineAcceleration,
} from './rigid-dynamics.js';

export const ROLLING_RACE_VERSION = 1;
export const ROLLING_SAMPLE_DT = 1 / 60;   // runtime.trails/rotTrails 每 2 个 1/120s 固定步采样一次

// Scope: two same-size cylinders, one ideal hoop, only the inertia differs.
export function inspectRollingPair(plan) {
  const es=plan.entities||[], ramps=es.filter(e=>e.type==='ramp');
  const wheels=es.filter(e=>e.type==='cylinder'&&e.params?.rollingRace===true);
  const fail=issue=>({issue});
  if(es.length!==3||ramps.length!==1||wheels.length!==2||plan.joint||plan.attaches?.length||plan.removals?.length||plan.motion||plan.emFamily)
    return fail('需要且只需要一个固定斜面和两个独立的滚动物；不能补第三个物体、地面或连接件。');
  const [ramp]=ramps,s=ramp.given||{},solid=wheels.find(e=>e.physics?.inertia?.shape==='solidCylinder'),hoop=wheels.find(e=>e.physics?.inertia?.shape==='ring');
  if(!solid||!hoop)return fail('实心圆柱和薄圆环须分别给 solidCylinder（I=½mR²）和 ring（I=mR²），不可套同一种惯量。');
  if(/薄圆?环|thin (?:hoop|ring)/iu.test(solid.name)||/实心圆柱|solid cylinder/iu.test(hoop.name))
    return fail('名称与实际形状/惯量相互冲突，不能把圆柱和薄环身份互换。');
  const a=solid.given||{},b=hoop.given||{};
  const eq=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-8;
  const inRange=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
  const zero=v=>v==null||Array.isArray(v)&&v.length===3&&v.every(x=>x===0);
  const other=(o,keys)=>Object.keys(o||{}).some(k=>!keys.includes(k));
  if(!['mass','radius','height'].every(k=>eq(a[k],b[k]))||!inRange(a.mass,.02,200)||!inRange(a.radius,.035,.8)||!inRange(a.height,.02,.8))
    return fail('两体必须同质量、同外半径、同轴向碰撞宽度。');
  const mu=s.friction,G=plan.gravity;
  if(!inRange(G,.1,30)||!inRange(s.angleDeg,6,40)||!inRange(s.length,2,12)||!inRange(s.width,.4,6)||!inRange(mu,0,2))
    return fail('请明确可运行的同斜面条件：重力、倾角、沿坡长度、坡宽和摩擦系数。');
  if(new Set(es.map(e=>e.name)).size!==3)return fail('两物和坡面需要可区分的名称。');
  if(other(s,['angleDeg','length','width','friction','restitution','fixed'])||
     other(ramp.physics,['body','friction','restitution'])||ramp.physics?.body&&ramp.physics.body!=='fixed'||
     ramp.physics?.friction!=null&&!eq(ramp.physics.friction,mu)||(s.restitution??0)!==0||(ramp.physics?.restitution??0)!==0||
     Object.keys(ramp.params||{}).length)
    return fail('坡面必须为一个共同固定的无弹跳斜面，不能改方位、额外施力或暗改摩擦。');
  const transverse=a.height,gap=Math.max(transverse+.16,Math.min(s.width*.56,Math.max(.66,2*a.radius+.25)));
  if(s.width<gap+transverse+.12)return fail('坡宽不足以提供两个独立车道；不能偷改坡宽或容许交叉碰撞。');
  for(const e of [solid,hoop]){
    const g=e.given,p=e.physics||{},I=p.inertia;
    if(other(g,['mass','radius','height','friction','restitution','velocity','angvel','physics','params'])||
       other(e.params,['rollingRace','phaseMarker','shell'])||e.params?.shell!=null&&!(e===hoop&&e.params.shell==='thinHoop')||
       other(p,['body','mass','inertia','friction','restitution','linvel','angvel','linDamping','angDamping','gravityScale'])||
       p.body&&p.body!=='dynamic'||(p.gravityScale??1)!==1||(p.linDamping??0)!==0||(p.angDamping??0)!==0||
       !zero(g.velocity)||!zero(g.angvel)||!zero(p.linvel)||!zero(p.angvel)||(g.restitution??0)!==0||(p.restitution??0)!==0)
      return fail('两体须从同一坡面起点同时静止释放，不得加入不同初速、位置、阻尼、力、弹跳或约束。');
    if(!eq(g.friction,mu)||p.friction!=null&&!eq(p.friction,mu))
      return fail('两体及共同坡面须保留同一题给摩擦系数。');
    if(I.about!=='com'||I.axis[0]!==0||Math.abs(I.axis[1])!==1||I.axis[2]!==0||
       I.tensor||I.value!=null||I.pivotPoint||I.length!=null||I.width!=null||
       !eq(I.mass,g.mass)||!eq(I.radius,g.radius)||p.mass!=null&&!eq(p.mass,g.mass)||
       (e===solid?!eq(I.height,transverse):I.height!=null))
      return fail('必须使用绕轮心、沿圆柱自身轴的显式惯量；惯量质量/半径/实心柱轴宽须与碰撞体相符，不能另填张量覆盖。');
  }
  const theta=s.angleDeg*Math.PI/180;
  if(Math.sqrt(4*s.length/(G*Math.sin(theta)))>7)
    return fail('当前课堂对照的纯滚动采样窗不超过 7 秒；请调整课例长度、坡角或明确要求慢速另做。');
  return {ramp,solid,hoop,theta,mu,required:.5*Math.tan(theta),gap};
}

export const ROLLING_SHAPE_LABEL = Object.freeze({
  ring: '薄圆环 hoop',
  disk: '实心圆盘/圆柱 disk',
  solidCylinder: '实心圆柱 disk',
  hollowCylinder: '薄壁圆筒 hoop',
  solidSphere: '实心球 solid sphere',
  hollowSphere: '空心球 hollow sphere',
  custom: '自定义惯量 custom',
});

function finite(x) { return typeof x === 'number' && Number.isFinite(x); }
function dot2(a, b) { return a[0] * b[0] + a[1] * b[1]; }
function sub2(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
function fmt(x, d = 4) { return finite(x) ? +x.toFixed(d) : null; }

function inertiaRollingAxisLocal(entity) {
  // 本实验台的轮/盘/环均把几何对称轴放到 body-local +Y，再由 transform.rot=[π/2,0,0]
  // 放到世界 z；球体张量各向同性，同一轴写法不产生物理差异。
  return [0, 1, 0];
}

export function rollingShapeFactor(entity) {
  const spec = entity?.physics?.inertia;
  if (!spec || typeof spec !== 'object') return null;
  const mass = entity?.physics?.mass;
  const radius = entity?.params?.radius;
  if (!(finite(mass) && mass > 0) || !(finite(radius) && radius > 0)) return null;
  try {
    const calc = computeInertia(spec);
    let inertia = calc.axisInertiaCom;
    if (!finite(inertia) && calc.tensorCom) inertia = momentAboutAxis(calc.tensorCom, inertiaRollingAxisLocal(entity));
    if (!(finite(inertia) && inertia >= 0)) return null;
    return {
      inertia,
      beta: inertia / (mass * radius * radius),
      shape: spec.shape || 'custom',
      calc,
    };
  } catch (err) {
    return { error: String(err && err.message ? err.message : err) };
  }
}

export function rollingRaceGeometry(ramp) {
  const p = ramp?.params || {};
  const pos = ramp?.transform?.pos || [0, 0, 0];
  const L = p.length, H = p.height;
  if (!(finite(L) && L > 0) || !(finite(H) && H > 0)) return null;
  const theta = Math.atan2(H, L);
  const hyp = Math.hypot(L, H);
  const tangent = [L / hyp, -H / hyp];       // 世界 xy：坡顶→坡底
  const normal = [H / hyp, L / hyp];         // 世界 xy：坡面外法向
  const top = [pos[0] - L / 2, pos[1] + H];  // 坡面上边缘线（z 无关）
  return { L, H, theta, thetaDeg: theta * 180 / Math.PI, hyp, tangent, normal, top, center: [...pos] };
}

export function rollingSlopeCoordinate(pos, radius, geom) {
  // 先把球/轮心沿坡面法向投影回接触点，再读坡面弧长坐标。消去半径偏置后，
  // 同半径物体起跑线/终点线比较才不会被圆心高度伪装成先后差。
  const contact = [pos[0] - radius * geom.normal[0], pos[1] - radius * geom.normal[1]];
  return dot2(sub2(contact, geom.top), geom.tangent);
}

function analyzeRacer(entity, geom, gravity) {
  const p = entity.params || {};
  const ph = entity.physics || {};
  const radius = p.radius;
  const mass = ph.mass;
  const shape = inertiaRollingShape(entity);
  const out = {
    id: entity.id,
    name: entity.name || entity.id,
    entity,
    type: entity.type,
    laneZ: entity.transform?.pos?.[2] ?? 0,
    radius,
    mass,
    friction: ph.friction ?? 0,
    inertiaSpec: ph.inertia || null,
  };
  if (!(finite(radius) && radius > 0)) out.error = '滚动物缺少正 radius';
  if (!(finite(mass) && mass > 0)) out.error = (out.error ? out.error + '；' : '') + '滚动物缺少正质量';
  if (!shape || shape.error) {
    out.error = (out.error ? out.error + '；' : '') + `惯量接口缺失/非法${shape && shape.error ? '：' + shape.error : ''}`;
  } else {
    out.shape = shape.shape;
    out.shapeLabel = ROLLING_SHAPE_LABEL[shape.shape] || shape.shape;
    out.inertia = shape.inertia;
    out.beta = shape.beta;
    const theory = rollingInclineAcceleration({ mass, radius, inertia: shape.inertia, theta: geom.theta, gravity });
    out.theoryA = theory.acceleration;
    out.alphaTheory = theory.alpha;
  }
  if (!out.error) {
    out.startS = rollingSlopeCoordinate(entity.transform.pos, radius, geom);
    out.travelS = geom.hyp - out.startS;
    if (out.travelS <= 0.05) out.error = '起点必须位于坡面终点前至少 0.05m';
    else out.theoryTime = Math.sqrt(2 * out.travelS / out.theoryA);
    // 纯滚动静摩擦需求：f/(N)=β/(1+β)·tanθ。这里只用理论需求判定可行性，
    // 真正运动仍完全由 Rapier 接触摩擦求解。
    out.requiredMu = (out.beta / (1 + out.beta)) * Math.tan(geom.theta);
  }
  return out;
}

function inertiaRollingShape(entity) {
  return rollingShapeFactor(entity);
}

// 结构分析：只有显式 params.rollingRace=true 的动态轮/球才被认作本实验台参赛者。
// 这避免普通 incline 被错误接管；四赛道 rollingInertiaRace 与 legacy 双车体 rollRace
// 共用同一真实滚动判据（惯量对照本质上只需 ≥2 条赛道）。负向篡改（缺参赛体、缺惯量、
// 起跑线不齐）会进入 invalid，由解释器 supported:false 诚实拒绝。
export function analyzeRollingInertiaRace(doc) {
  const invalid = [];
  const systems = [];
  const ents = Array.isArray(doc?.entities) ? doc.entities : [];
  const racersRaw = ents.filter((e) => e.physics?.body === 'dynamic' && e.params?.rollingRace === true);
  if (!racersRaw.length) return { schema: ROLLING_RACE_VERSION, systems, invalid };
  const ramps = ents.filter((e) => e.type === 'ramp');
  if (ramps.length !== 1) invalid.push({ reason: `rolling-inertia-race 需要恰好 1 个 ramp，当前 ${ramps.length} 个` });
  const geom = ramps.length === 1 ? rollingRaceGeometry(ramps[0]) : null;
  if (ramps.length === 1 && !geom) invalid.push({ reason: 'ramp length/height 非法，无法定义坡面坐标' });
  if (racersRaw.length < 2) invalid.push({ reason: `至少需要两条可对照的纯滚动赛道，当前 ${racersRaw.length} 条` });
  if (geom && racersRaw.length >= 2) {
    const gravity = Math.abs(doc.gravity ?? -9.81);
    const racers = racersRaw.map((e) => analyzeRacer(e, geom, gravity)).sort((a, b) => a.laneZ - b.laneZ);
    for (const r of racers) if (r.error) invalid.push({ id: r.id, reason: `${r.name}: ${r.error}` });
    const valid = racers.filter((r) => !r.error);
    if (valid.length >= 2) {
      const r0 = valid[0].radius;
      if (!valid.every((r) => Math.abs(r.radius - r0) < 1e-9)) invalid.push({ reason: '本对照赛道要求所有滚动物外半径相同；半径变式必须整体重设起点/惯量后作为新实验' });
      const sMean = valid.reduce((a, r) => a + r.startS, 0) / valid.length;
      const startSpread = Math.max(...valid.map((r) => Math.abs(r.startS - sMean)));
      if (startSpread > 0.012) invalid.push({ reason: `起跑线沿坡坐标不一致，最大偏差 ${startSpread.toFixed(4)}m` });
    }
    if (valid.length >= 2 && !invalid.length) {
      const rampMu = ramps[0].physics?.friction ?? 0;
      for (const r of valid) {
        // Rapier 默认成对摩擦合成；本预置两侧同值。教学审计采用保守 min 口径，
        // 防止把单侧高摩擦当成一定能提供静摩擦的证据。
        r.effectiveMu = Math.min(r.friction, rampMu);
        r.noSlipPossible = r.effectiveMu >= r.requiredMu * 0.999;
        r.muMargin = r.effectiveMu / Math.max(1e-12, r.requiredMu);
      }
      const masses = valid.map((r) => r.mass);
      const sameMass = masses.every((m) => Math.abs(m - masses[0]) < 1e-9);
      const theoryOrder = valid.slice().sort((a, b) => a.theoryTime - b.theoryTime).map((r) => r.id);
      const fastestBeta = Math.min(...valid.map((r) => r.beta));
      for (const r of valid) {
        r.theoryRatioToFastest = Math.sqrt((1 + r.beta) / (1 + fastestBeta));
      }
      systems.push({
        schema: ROLLING_RACE_VERSION,
        kind: 'rolling-inertia-race',
        ramp: ramps[0],
        racers: valid,
        geometry: geom,
        gravity,
        startS: valid[0].startS,
        finishS: geom.hyp,
        travelS: valid[0].travelS,
        sameMass,
        massIndependentIdeal: true,
        theoryOrder,
        idealization: 'Rapier rigid-body contact + Coulomb friction; ideal rolling means sufficient static friction and zero rolling resistance/air drag. Collision geometry is the real ball/cylinder outer surface; hoop uses a thin cylindrical outer envelope with explicit ring inertia.',
      });
    }
  }
  return { schema: ROLLING_RACE_VERSION, systems, invalid };
}

function trailTime(i) { return (i + 1) * ROLLING_SAMPLE_DT; }

function fitSpeedSlope(samples) {
  // v=c+a·t 的普通最小二乘斜率。截距只吸收接触建立瞬间的速度偏置，
  // 斜率才是匀加速段的物理加速度；绝不用理论曲线替换实测采样。
  const xs = [];
  for (const s of samples) if (s.t >= 0.34) xs.push(s);
  if (xs.length < 4) return null;
  const mt = xs.reduce((a, s) => a + s.t, 0) / xs.length;
  const mv = xs.reduce((a, s) => a + s.speed, 0) / xs.length;
  let cov = 0, varT = 0;
  for (const s of xs) { cov += (s.t - mt) * (s.speed - mv); varT += (s.t - mt) ** 2; }
  return varT > 0 ? cov / varT : null;
}

function median(arr) {
  const a = arr.filter(finite).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function interpolateCrossing(rows, target) {
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (a.s <= target && b.s >= target && b.s > a.s) {
      const u = (target - a.s) / (b.s - a.s);
      return a.t + (b.t - a.t) * u;
    }
  }
  return null;
}

// 测量输入必须是 runtime.trails/rotTrails（同一积分状态采样），不是理论曲线。
export function measureRollingInertiaRace(system, trails, rotTrails) {
  const rows = [];
  let allEnough = true;
  for (const racer of system.racers) {
    const tr = trails && typeof trails.get === 'function' ? (trails.get(racer.id) || []) : [];
    const rr = rotTrails && typeof rotTrails.get === 'function' ? (rotTrails.get(racer.id) || []) : [];
    const paired=racer.entity.params?.rollingPair===true;
    const samples = tr.map((p, i) => ({
      t: paired?rr[i]?.t:trailTime(i),
      pos: [p[0], p[1], p[2]],
      speed: paired&&rr[i]?.linvel?dot2(rr[i].linvel,system.geometry.tangent):p[3],
      s: rollingSlopeCoordinate([p[0], p[1], p[2]], racer.radius, system.geometry),
    }));
    const coherent=!paired||tr.length===rr.length&&samples.every(s=>finite(s.t));
    const finishT = coherent?interpolateCrossing(samples, system.finishS):null;
    const onRamp = samples.filter((s) => !finishT || s.t <= finishT + 1e-9);
    const aMeas = fitSpeedSlope(onRamp);
    const ratioVals = [];
    let ratioWorstDev = 0;
    const nPair = Math.min(onRamp.length, rr.length);
    for (let i = 0; i < nPair; i++) {
      const s = onRamp[i];
      if (s.t < 0.34 || (finishT && s.t > finishT)) continue;
      const w = rr[i] && rr[i].angvel;
      const wm = w ? (paired?Math.abs(w[2]):Math.hypot(w[0], w[1], w[2])) : 0;
      if (s.speed > 0.12 && wm * racer.radius > 0.03) {
        const ratio = s.speed / (wm * racer.radius);
        ratioVals.push(ratio);
        ratioWorstDev = Math.max(ratioWorstDev, Math.abs(ratio - 1));
      }
    }
    const noSlipRatio = median(ratioVals);
    const enough = samples.length >= 20 && finishT != null && aMeas != null && ratioVals.length >= 8;
    if (!enough) allEnough = false;
    const aErrPct = aMeas != null ? Math.abs(aMeas - racer.theoryA) / racer.theoryA * 100 : null;
    const timeErrPct = finishT != null ? Math.abs(finishT - racer.theoryTime) / racer.theoryTime * 100 : null;
    rows.push({
      id: racer.id,
      name: racer.name,
      shape: racer.shape,
      shapeLabel: racer.shapeLabel,
      beta: racer.beta,
      inertia: racer.inertia,
      mass: racer.mass,
      radius: racer.radius,
      friction: racer.friction,
      effectiveMu: racer.effectiveMu,
      requiredMu: racer.requiredMu,
      muMargin: racer.muMargin,
      noSlipPossible: racer.noSlipPossible,
      theoryA: racer.theoryA,
      measuredA: aMeas,
      aErrPct,
      theoryTime: racer.theoryTime,
      theoryRatioToFastest: racer.theoryRatioToFastest,
      measuredTime: finishT,
      timeErrPct,
      noSlipRatio,
      noSlipWorstDev: ratioWorstDev,
      slipSamples: ratioVals.length,
      samples: samples.length,
      enough,
    });
  }
  const measuredOrder = rows.filter((r) => r.measuredTime != null).sort((a, b) => a.measuredTime - b.measuredTime).map((r) => r.id);
  const theoryOrder = rows.slice().sort((a, b) => a.theoryTime - b.theoryTime).map((r) => r.id);
  const orderMatch = measuredOrder.length === theoryOrder.length && measuredOrder.every((id, i) => id === theoryOrder[i]);
  const fastestMeasured = rows.filter((r) => r.measuredTime != null).sort((a, b) => a.measuredTime - b.measuredTime)[0] || null;
  let ratioErrPct = null;
  if (fastestMeasured) {
    ratioErrPct = 0;
    for (const r of rows) {
      if (r.measuredTime == null) continue;
      const measuredRatio = r.measuredTime / fastestMeasured.measuredTime;
      r.measuredRatioToFastest = measuredRatio;
      r.ratioErrPct = Math.abs(measuredRatio - r.theoryRatioToFastest) / r.theoryRatioToFastest * 100;
      ratioErrPct = Math.max(ratioErrPct, r.ratioErrPct);
    }
  }
  const allFrictionOk = rows.every((r) => r.noSlipPossible);
  const allNoSlip = rows.every((r) => r.noSlipRatio != null && Math.abs(r.noSlipRatio - 1) <= 0.025 && r.noSlipWorstDev <= 0.055);
  const allTheory = rows.every((r) => r.aErrPct != null && r.aErrPct <= 3.0 && r.timeErrPct != null && r.timeErrPct <= 3.5);
  const ratioOk = ratioErrPct != null && ratioErrPct <= 3.5;
  const pass = allEnough && orderMatch && allFrictionOk && allNoSlip && allTheory && ratioOk;
  return {
    schema: ROLLING_RACE_VERSION,
    rows,
    enough: allEnough,
    measuredOrder,
    theoryOrder,
    orderMatch,
    ratioErrPct,
    allFrictionOk,
    allNoSlip,
    allTheory,
    ratioOk,
    pass,
    tolerances: { accelPct: 3.0, timePct: 3.5, ratioPct: 3.5, noSlipMean: 0.025, noSlipWorst: 0.055 },
  };
}

export function rollingRaceOrderNames(systemOrRows, order) {
  const rows = Array.isArray(systemOrRows) ? systemOrRows : systemOrRows.racers;
  const byId = new Map(rows.map((r) => [r.id, r]));
  return order.map((id) => {
    const r = byId.get(id);
    return r ? (r.shapeLabel ? `${r.shapeLabel}` : r.name) : id;
  });
}

export function formatBeta(beta) {
  if (!finite(beta)) return '—';
  const known = [
    [1, '1'], [2 / 3, '2/3'], [1 / 2, '1/2'], [2 / 5, '2/5'],
  ];
  for (const [v, s] of known) if (Math.abs(beta - v) < 1e-9) return s;
  return beta.toFixed(4);
}

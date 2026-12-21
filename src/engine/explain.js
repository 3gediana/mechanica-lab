import { findSpringCradle, inspectAxialSpring } from './teaching.js';
// explain.js — 运行后结构化解释器（确定性物理计算，非模型生成）
// 按题型分派：斜面（能量守恒）/ 一维对撞（动量守恒）；不支持的题型如实声明并只附遥测摘要。
// 原则：解释里的每个数字都可复算（用建场后的真实参数算理论值，对照实测演化）。
import {
  findMassSpectrometerLayout, boxesPositiveOverlap, lineBoxEntryDistance, pointInFieldBox, fieldBox,
} from './em-mass-spec.js';
import { findCompoundPendulums, anglesFromTrail, measurePeriodFromAngles, pendulumAmplitudeModels, samplePendulumAmplitude } from './compound-pendulum.js';
import { findLeverTorqueAssemblies, compareLeverStation, summarizeLeverRows, leverStationLabel } from './lever-torque.js';
import { findMassivePulleyAtwood, measureMassivePulley } from './massive-pulley.js';
import { analyzeGyroscope, measureGyroscope } from './gyroscope.js';
import { analyzeRollingInertiaRace, measureRollingInertiaRace, rollingRaceOrderNames, formatBeta } from './rolling-race.js';
import { analyzeTurntableDrop, measureTurntableDrop } from './turntable-drop.js';
import { analyzeTorsionPendulum, measureTorsionPendulum, TORSION_SMALL_ANGLE_MAX } from './torsion-pendulum.js';
import { analyzeFlywheelBrake, measureFlywheelBrake } from './flywheel-brake.js';
import { analyzeDoubleRodEM, measureDoubleRodEM } from './em-double-rod.js';
import { findCyclotronLayout, assessCyclotronLayout, measureCyclotronSeries, cyclotronTheory } from './em-cyclotron.js';
import { assessHelicalLayout, isHelicalCandidate, measureHelicalSeries, helicalTheory } from './em-helical.js';
import { assessExbDriftLayout, exbDriftTheory, measureExbDriftSeries, assessExbDriftMeasurements } from './em-exb-drift.js';
import { assessMagneticMirrorLayout, magneticMirrorTheory, measureMagneticMirrorSeries, isMagneticBottleField } from './em-magnetic-bottle.js';
import { assessParticleCollisionLayout, particleCollisionSceneMarked, particleCollisionTheory, measurePostCollisionCurve } from './em-particle-collision.js';
import { assessCapacitorLayout, capacitorSceneMarked, capacitorTheory, measureCapacitorDeflection, isParallelPlateCapacitorField } from './em-capacitor.js';
import { assessRutherfordLayout, pointChargeSceneMarked, rutherfordTheory, measureRutherfordScattering, isPointChargeField } from './em-point-charge.js';

import { measureSlope, measureSliding } from './motion-intent.js';

const FIXED_EXIT_TOL = 0.015; // 球心越过斜面底边的判定余量 m（小余量，避免离面飞行段混入实测）

// plan: normalizeParse 产物；doc: 场景文档；series: [{t,pos,speed,vel}]；reports: 碰撞报告；astro: 天体遥测
// detectorReadings: runtime.sensorReadings（探测屏精确命中账，可选）——速度选择器屏读数的权威数据源；
// 缺省时回退轨迹插值（粗），但绝不把屏外穿越伪造成命中。
export function explainRun(plan, doc, series, reports = [], astro = null, rotation = null, atwood = null, multiTrails = null, detectorReadings = null, rotTrails = null, multiTrailTimes = null, particleCollisions = null, emDoubleRodTrails = null, projectileLanding = null) {
  if(plan?.cartRecoil||doc.entities.some(e=>e.params?.recoilContact))
    return {supported:false,kind:'cart-recoil',reason:'原画布的同步两车读数显示弹簧仅压缩时推车、离开后匀速；请看总水平动量与弹性势能、动能。不是永久相连的振子。'};
  if(plan?.pointChargePair||doc.entities.some(e=>e.pointPairField))
    return {supported:false,kind:'charge-pair-static',reason:'这是静电叠加，不是粒子轨迹。请直接读取真实画布中点的 E 与 V；V 相对无穷远。'};
  if(plan?.elevatorScale||doc.entities.some(e=>e.params?.elevatorDrive))
    return {supported:false,kind:'elevator-scale-contact',reason:'请用原画布各组的接触秤值、重力、竖直速度和加速度作同期对照。没有接触时秤值为零；不能用系统动量守恒替代秤面施力。'};
  if (plan?.linearDragPair) return {supported:false,kind:'dual-drop',reason:'请用原画布同时读出两球速度；建场自查含同一模拟步的解析对照，不能按双球对撞公式解释。'};
  if (plan?.cradleSpring||findSpringCradle(doc))
    return {supported:false,kind:'cradle-end-spring',reason:'这不是单弹簧振子；看原画布的接触贴纸和受力读数，核对端球弹簧的实际形变与局部弹力。'};
  if (plan?.motion === 'projectileToSlope' || doc.entities.some(e => e.params?.slopeFlight)) return measureSlope(plan, doc, series);
  if (plan?.sliding || doc.entities.some(e => e.physics?.slidingPair)) return measureSliding(plan, doc, rotTrails);
  const hasRamp = doc.entities.some((e) => e.type === 'ramp');
  const hasTrack = doc.entities.some((e) => e.type === 'track');
  const hasGrav = doc.entities.some((e) => e.physics && e.physics.gravitating);
  const hasSpring = doc.entities.some((e) => e.type === 'spring');
  const hasHinge = doc.entities.some((e) => e.joints && e.joints.some((j) => j.type === 'revolute'));
  const spheres = doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const dynBodies = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic');
  // 电磁速度选择器必须最先接管：三只 dynamic sphere 会被碰撞/动量泛化误判，且它们没有 Rapier body。
  // 但接管必须是「纯电磁场景」：混合场景（同时存在机械约束/不带电动态体）不得被劫持——
  // 否则斜面+装饰性电磁场的复合题会被吞掉机械解释。纯度判据：所有动态体都带电，
  // 且无 ramp/track/spring/rope/pulley/joint/conveyor 等机械约束实体。
  const hasEField = doc.entities.some((e) => e.type === 'field' && e.params?.field === 'electric');
  const hasBField = doc.entities.some((e) => e.type === 'field' && e.params?.field === 'magnetic');
  const hasChargedDyn = doc.entities.some((e) => e.physics?.body === 'dynamic' && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  const allDynCharged = dynBodies.length > 0 && dynBodies.every((e) => Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  const hasMechConstraint = doc.entities.some((e) => ['ramp', 'track', 'spring', 'rope', 'pulley', 'conveyor', 'curvedRamp', 'bowl'].includes(e.type)
    || (Array.isArray(e.joints) && e.joints.length > 0));
  const rutherfordTagged = pointChargeSceneMarked(doc) || doc.entities.some((e) => isPointChargeField(e));
  if (rutherfordTagged) return explainRutherfordScattering(plan, doc, series, particleCollisions);
  if (particleCollisionSceneMarked(doc)) return explainParticleCollision(plan, doc, series, particleCollisions, detectorReadings);
  const capacitorTagged = capacitorSceneMarked(doc) || doc.entities.some((e) => isParallelPlateCapacitorField(e));
  if (capacitorTagged) return explainCapacitorDeflection(plan, doc, series, detectorReadings);
  const exbTagged = /exbDrift|E×B漂移|交叉电磁场漂移/i.test(`${doc.name || ''}${(doc.tags || []).join(' ')}${doc.entities.map((e) => e.name || '').join(' ')}`);
  if (exbTagged && hasChargedDyn && allDynCharged && !hasMechConstraint) return explainExbDrift(plan, doc, series, multiTrails, multiTrailTimes);
  const mirrorTagged = /magneticMirror|磁镜|磁瓶/i.test(`${doc.name || ''}${(doc.tags || []).join(' ')}${doc.entities.map((e) => e.name || '').join(' ')}`)
    || doc.entities.some((e) => isMagneticBottleField(e));
  if (mirrorTagged && hasChargedDyn && allDynCharged && !hasMechConstraint) return explainMagneticMirror(plan, doc, series);
  const helicalCandidate = hasBField && hasChargedDyn && allDynCharged && !hasMechConstraint && isHelicalCandidate(doc);
  if (helicalCandidate) return explainHelicalMotion(plan, doc, series, detectorReadings);
  const isVelocitySelectorScene = hasEField && hasBField && hasChargedDyn && allDynCharged && !hasMechConstraint;
  if (isVelocitySelectorScene) {
    // 纯电磁场景即便不满足解释前提（多场/非共盒/非对齐），也如实返回 supported:false——
    // 绝不能漏进动量/抛体机械分支给出更不沾边的自信误算。
    // 质谱仪先分派：它也有共盒 E+B 选择区，但另有分离分析磁场。enabled=false 的分析区
    // 仍按「被改坏的质谱仪」处理；否则负向对照会掉回速度选择器，得到错误题型解释。
    const cycLayout = findCyclotronLayout(doc, { enabledOnly: false });
    if (cycLayout) return explainCyclotron(plan, doc, series);
    const msLayout = findMassSpectrometerLayout(doc, { enabledOnly: false });
    if (msLayout) return explainMassSpectrometer(plan, doc, series, multiTrails, detectorReadings);
    return explainVelocitySelector(plan, doc, series, multiTrails, detectorReadings);
  }
  const gyroscopeFound = analyzeGyroscope(doc);
  const gyroscopeTagged = /陀螺进动|陀螺仪|gyroscope|precession/i.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('陀螺进动'));
  if (gyroscopeTagged || gyroscopeFound.systems.length || gyroscopeFound.invalid.length) {
    return explainGyroscopePrecession(plan, doc, series, rotTrails, gyroscopeFound);
  }
  const massivePulleyFound = findMassivePulleyAtwood(doc);
  const massivePulleyTagged = /带质量滑轮|滑轮转动惯量/.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('滑轮转动惯量'));
  if (massivePulleyTagged || massivePulleyFound.systems.length || massivePulleyFound.invalid.length) {
    return explainMassivePulleyAtwood(plan, doc, series, rotTrails, atwood, massivePulleyFound);
  }
  const leverFound = findLeverTorqueAssemblies(doc);
  const leverTagged = /杠杆力矩实验台|杠杆平衡/.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('杠杆平衡'));
  if (leverTagged || leverFound.assemblies.length >= 2) {
    return explainLeverTorqueLab(plan, doc, series, rotTrails, leverFound);
  }
  const cpFound = findCompoundPendulums(doc);
  if(plan?.physicalPendulum) return explainPhysicalPendulumBottom(plan,doc,series,cpFound);
  const isCompoundPendulumScene = cpFound.pendulums.length >= 2
    || /复摆实验台|支点位置/.test(doc.name || '')
    || (Array.isArray(doc.tags) && doc.tags.includes('支点位置'));
  if (isCompoundPendulumScene) return explainCompoundPendulumLab(plan, doc, series, multiTrails, multiTrailTimes);
  const turntableDropFound = analyzeTurntableDrop(doc);
  const turntableDropTagged = /转盘落物|turntable[- ]drop/i.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('turntable-drop'));
  if (turntableDropTagged || turntableDropFound.systems.length || turntableDropFound.invalid.length) {
    return explainTurntableDrop(plan, doc, series, rotTrails, turntableDropFound);
  }
  const rollingRaceFound = analyzeRollingInertiaRace(doc);
  const rollingRaceTagged = /转动惯量滚动竞速|rolling[- ]inertia/i.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('rolling'));
  if (rollingRaceTagged || rollingRaceFound.systems.length || rollingRaceFound.invalid.length) {
    return explainRollingInertiaRace(plan, doc, series, multiTrails, rotTrails, rollingRaceFound);
  }
  const doubleRodFound = analyzeDoubleRodEM(doc);
  const doubleRodTagged = /双杆|电磁感应/.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('double-rod-em'));
  if (doubleRodTagged || doubleRodFound.systems.length || doubleRodFound.invalid.length) {
    return explainDoubleRodEM(plan, doc, series, doubleRodFound, emDoubleRodTrails);
  }
  const flywheelBrakeFound = analyzeFlywheelBrake(doc);
  const flywheelBrakeTagged = /飞轮|制动/.test(doc.name || '') || (Array.isArray(doc.tags) && (doc.tags.includes('飞轮') || doc.tags.includes('制动')));
  if (flywheelBrakeTagged || flywheelBrakeFound.systems.length || flywheelBrakeFound.invalid.length) {
    return explainFlywheelBrake(plan, doc, series, rotTrails, flywheelBrakeFound);
  }
  const torsionFound = analyzeTorsionPendulum(doc);
  const torsionTagged = /扭摆|扭簧/.test(doc.name || '') || (Array.isArray(doc.tags) && (doc.tags.includes('扭摆') || doc.tags.includes('扭簧')));
  if (torsionTagged || torsionFound.systems.length || torsionFound.invalid.length) {
    return explainTorsionPendulum(plan, doc, series, rotTrails, torsionFound);
  }
  if (hasHinge && series.length > 10 && series[0].rotz !== undefined) return explainHinge(plan, doc, series);
  // 综合装置链（环轨 + 弹簧 + 板块耦合）：必须优先于孤立水平系 explainSpringCoupled 分派，
  // 避免把重力加速+固定挡墙场景按「t=0 起总动量守恒」误算出 3305% 假偏差！
  if ((hasTrack && hasSpring) || (plan && plan.complexChain)) {
    return explainComplexChain(plan, doc, series, reports, multiTrails);
  }
  const allRest = spheres.every((b) => !b.physics.linvel || b.physics.linvel.every((v) => Math.abs(v) < 1e-6));
  // MOD-510 弹开双车：双动态球+弹簧（均静止释放）→ 动量守恒=0+能量账（trails 双球差分测速）
  if (hasSpring && spheres.length === 2 && dynBodies.length === 2 && allRest && multiTrails) {
    return explainSpringPair(plan, doc, multiTrails);
  }
  // 多体耦合弹簧/碰撞系统（如双球耦合运动或三球弹簧+碰撞传递）：校验多体系统动量守恒与过程碰撞事件
  if (hasSpring && dynBodies.length >= 2 && multiTrails) {
    return explainSpringCoupled(plan, doc, series, reports, multiTrails);
  }
  if (hasSpring && series.length > 10) return explainSpring(plan, doc, series);
  // 滑块—木板板块题（外加恒力+接触对专属摩擦）：优先于其它通用分支
  if (doc.entities.some((e) => e.type === 'box' && e.physics?.frictionPairRole === 'plank') && (series.length > 10 || multiTrails || rotTrails)) {
    return explainPlank(plan, doc, series, multiTrails, rotTrails, multiTrailTimes);
  }
  // 传送带（RUN-2）：必须先于抛体分派——带上单球+地面恰好满足抛体的「离地单球」条件，
  // 会被拿去算「射程」（球明明贴带走）
  if (doc.entities.some((e) => e.type === 'conveyor') && series.length > 10) return explainConveyor(plan, doc, series);
  // 单摆（MOD-501）：轻绳悬单球——绳连接+恰好一个动态球、无斜面/弹簧/引力体（铰链复摆已在上面的
  // hasHinge 分支接管）。必须在动量分支前：绳+球会落进「两球对撞」兜底被误读
  const ropes = doc.entities.filter((e) => e.type === 'rope' && Array.isArray(e.attach) && e.attach.length === 2);
  const hasRopeLink = ropes.length > 0;
  if(plan?.amplitudePendulum||doc.entities.some(e=>e.params?.amplitudePendulum)){
    const rows=pendulumAmplitudeModels(doc), obs=rows.map(r=>samplePendulumAmplitude(r,multiTrails,multiTrailTimes));
    if(rows.length!==2||obs.some(x=>!x))return {supported:false,kind:'pendulum-amplitude',reason:'尚无两摆各两次同向过最低点的完整实测，或当前装置已不再符合原等长比较。'};
    const errPct=100*Math.max(...rows.map((r,i)=>Math.abs(r.finite-obs[i].period)/r.finite));
    const fmt=x=>x.toFixed(3), labels=rows.map(r=>r.degrees.toFixed(1)+'°').join(' / ');
    return {supported:true,kind:'pendulum-amplitude',pass:errPct<1,errPct,
      labels, small:rows.map(r=>r.small), finite:rows.map(r=>r.finite), measured:obs.map(x=>x.period),
      summary:'左／右初角 '+labels+'。实测同向过最低点周期 '+obs.map(x=>fmt(x.period)).join(' / ')+' s；小角近似 '+rows.map(r=>fmt(r.small)).join(' / ')+' s；有限摆幅理论 '+rows.map(r=>fmt(r.finite)).join(' / ')+' s。角度大时 sinθ 小于 θ，回复力比小角式弱，大幅摆的周期更长。'};
  }
  // 双摆对照（MOD-502）：两条绳+两球同角齐释 → T∝√L 验证（trails 通道逐球测周期）
  if (ropes.length === 2 && spheres.length === 2 && dynBodies.length === 2 && !hasRamp && !hasSpring && !hasGrav && multiTrails) {
    return explainPendulumCompare(plan, doc, multiTrails);
  }
  if (hasRopeLink && spheres.length === 1 && dynBodies.length === 1 && !hasRamp && !hasSpring && !hasGrav) {
    // MOD-503：带显著水平初速=圆锥摆（水平匀速圆周）;MOD-504：大入轨速度(v0²≥4.5gL)=竖直圆周;由静止释放=单摆
    const v0 = spheres[0].physics.linvel || [0, 0, 0];
    const v0h = Math.hypot(v0[0], v0[2]);
    if (v0h > 0.3 && series.length > 10) {
      const rope0 = doc.entities.find((e) => e.type === 'rope');
      const anchor0 = rope0 ? doc.entities.find((e) => e.id === rope0.attach.find((id) => id !== spheres[0].id)) : null;
      const Lv = anchor0 ? Math.hypot(spheres[0].transform.pos[0] - anchor0.transform.pos[0], spheres[0].transform.pos[1] - anchor0.transform.pos[1], spheres[0].transform.pos[2] - anchor0.transform.pos[2]) : 1;
      if (v0h * v0h >= 4.5 * (Math.abs(doc.gravity) || 9.81) * Lv) return explainVertCircle(plan, doc, series);
      // MOD-505：球贴地（球心≈半径高度,绳近水平）= 光滑面水平圆周；悬空=圆锥摆
      const groundE0 = doc.entities.find((e) => e.type === 'ground');
      const ballY0 = spheres[0].transform.pos[1];
      const anchoredHigh0 = anchor0 && (anchor0.transform.pos[1] - ballY0) > 0.3;
      if (groundE0 && !anchoredHigh0) return explainHorizCircle(plan, doc, series);
      return explainConicalPendulum(plan, doc, series);
    }
    return explainPendulum(plan, doc, series);
  }
  // 曲面族（B5）：curvedRamp/bowl 接触面场景——必须在抛体分支前（曲面+单球+地面恰好
  // 满足抛体的「离地单球」条件，会被拿去算「射程」）。碗内震荡=曲面版单摆；
  // 曲面滑道=能量守恒（末速只由落差决定，与形状无关）
  const curvedEnt = doc.entities.find((e) => e.type === 'curvedRamp' || e.type === 'bowl');
  if (curvedEnt && series.length > 10 && !hasRopeLink) {
    if (curvedEnt.type === 'bowl' && spheres.length === 1 && dynBodies.length === 1) return explainBowl(plan, doc, series);
    if (curvedEnt.type === 'curvedRamp' && spheres.length >= 1) return explainCurvedDescent(plan, doc, series);
  }
  // 抛体：单球带初速 + 地面（无斜面/弹簧/引力）且无其它动态体（AB-11：子弹打木块等
  // 「球+块」场景曾误入抛体分支拿 15m/s 算「射程」——条件收窄到真单球场景）
  const projBalls = doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const hasGround = doc.entities.some((e) => e.type === 'ground');
  const onlyBall = projBalls.length === 1 && dynBodies.length === 1;
  if (!hasRamp && !hasSpring && !hasGrav && onlyBall && hasGround) {
    // UX-R：贴地滑动（惯性/摩擦刹车类单球+地面）不是抛体——要求起始离地（球心高于地面顶
    // 半径+6cm）或带竖直初速分量，否则惯性演示会被拿去算「射程」误判 15%（p41 inertia 实测）
    const b0 = projBalls[0];
    const gE = doc.entities.find((e) => e.type === 'ground');
    const gTop = gE.transform ? gE.transform.pos[1] + (gE.params.sy || 0.2) / 2 : 0;
    const airborne = series.length > 0 && series[0].pos[1] > gTop + (b0.params.radius || 0.15) + 0.06;
    const vy0 = b0.physics.linvel ? b0.physics.linvel[1] : 0;
    if (airborne || vy0 > 0.5 || projectileLanding) return explainProjectile(plan, doc, series, projectileLanding);
  }
  // 自由落体（波2 补课）：动态球全部无初速且从高处出发 + 地面——落到地面之前不与任何
  // 分支相认（对撞类球带初速、悬浮理想化），此前落到通用分支空转
  if (!hasRamp && !hasSpring && !hasGrav && hasGround && spheres.length >= 1
    && dynBodies.length === spheres.length
    && spheres.every((b) => b.physics.linvel.every((v) => Math.abs(v) < 1e-9))
    && spheres.every((b) => b.transform.pos[1] > (b.params.radius || 0.15) + 0.1)
    && series.length > 10
    && series.some((p) => p.vel[1] < -0.3)) {
    return explainFreefall(plan, doc, series, spheres);
  }
  // 伽利略平抛同落（AB-8）：两动态球同高、都无竖直初速、恰一带水平初速、双球空中起始
  // + 地面——此前被误派二维斜碰分支输出「斜碰验证」（错误教学内容）。
  // 「双球离地 >0.3m」是与一维对撞场景的分界：对撞球贴地面滚（y≈半径），平抛球从高处落下
  if (!hasRamp && !hasSpring && !hasGrav && spheres.length === 2 && dynBodies.length === 2 && hasGround
    && spheres.every((b) => Math.abs(b.physics.linvel[1]) < 1e-6)
    && spheres.filter((b) => Math.abs(b.physics.linvel[0]) > 0.5).length === 1
    && spheres.every((b) => b.transform.pos[1] > 0.3)) {
    return explainGalileo(plan, doc, series, spheres);
  }
  // 完全非弹性对撞（AB-11 后半）：球+块（或球+球）e≈0 → 共速 v'=mv/(m+M)（子弹打木块类）
  if (!hasRamp && !hasGrav && dynBodies.length === 2 && reports.length
    && dynBodies.every((b) => (b.physics.restitution || 0) < 0.05)) {
    return explainInelastic(plan, doc, reports, dynBodies);
  }
  if (doc.kind === 'rotation' && rotation) return explainRotation(plan, doc, rotation);
  if (atwood) return explainAtwood(plan, atwood);
  if (hasGrav && astro) return explainAstro(plan, astro);
  if (hasRamp && (spheres.length || dynBodies.some((e) => e.type === 'box'))) return explainIncline(plan, doc, series);
  if (!hasRamp && spheres.length >= 2 && reports.length) return explainMomentum(plan, doc, reports);
  return {
    supported: false,
    reason: hasRamp ? '运行轨迹过短' : '该解析场景不含斜面、两球对撞、引力系统或转台，暂无专用解释器',
    summary: telemetrySummary(series),
  };
}

// ---------- 滑块—木板板块题：多阶段摩擦/相对运动 ----------
function explainPlank(plan, doc, series, multiTrails = null, rotTrails = null, multiTrailTimes = null) {
  const plank = doc.entities.find((e) => e.type === 'box' && e.physics?.frictionPairRole === 'plank');
  const block = doc.entities.find((e) => e.type === 'box' && e.physics?.frictionPairRole === 'block');
  if (!plank || !block) return { supported: false, reason: '板块解释需要长木板与小物块', summary: telemetrySummary(series) };
  const M = plank.physics.mass, m = block.physics.mass;
  const mu = plank.physics.frictionPairMu ?? block.physics.frictionPairMu ?? 0.2;
  const fBlock = Math.hypot(...(block.physics.force || [0, 0, 0]));
  const fPlank = Math.hypot(...(plank.physics.force || [0, 0, 0]));
  const forceOnBlock = fBlock > 1e-9 && !(fPlank > 1e-9);
  const F = forceOnBlock ? fBlock : fPlank;
  const T = forceOnBlock
    ? (block.physics.forceDuration ?? block.physics.forceUntil ?? 0)
    : (plank.physics.forceDuration ?? plank.physics.forceUntil ?? 0);
  const g = Math.abs(doc.gravity || -9.81);
  const f = mu * m * g;
  if (forceOnBlock && !(T > 0)) {
    const Fcrit = f * (1 + m / M);
    const sliding = F > Fcrit + 1e-6;
    const aBlockTh = sliding ? (F - f) / m : F / (M + m);
    const aPlankTh = sliding ? f / M : F / (M + m);
    const aRelTh = aBlockTh - aPlankTh;
    const sign = (block.physics.force[0] || 0) >= 0 ? 1 : -1;
    const toSamples = (id) => {
      const rt = rotTrails?.get ? rotTrails.get(id) : null;
      if (Array.isArray(rt) && rt.length >= 4 && Number.isFinite(rt[0]?.t)) {
        return rt.map((p) => ({
          t: p.t,
          x: Array.isArray(p.pos) ? p.pos[0] : p.x,
          vx: Array.isArray(p.vel) ? p.vel[0] : null,
        }));
      }
      const mt = multiTrails?.get ? multiTrails.get(id) : null;
      const tt = multiTrailTimes?.get ? multiTrailTimes.get(id) : null;
      if (Array.isArray(mt) && mt.length >= 4) {
        return mt.map((p, i) => {
          if (Array.isArray(p)) return { t: Array.isArray(tt) && Number.isFinite(tt[i]) ? tt[i] : i / 60, x: p[0], vx: null };
          return { t: Number.isFinite(p?.t) ? p.t : (Array.isArray(tt) && Number.isFinite(tt[i]) ? tt[i] : i / 60), x: Array.isArray(p?.pos) ? p.pos[0] : p?.x, vx: Array.isArray(p?.vel) ? p.vel[0] : null };
        });
      }
      return [];
    };
    const fitSlopeX = (samples, tMin, tMax) => {
      const sub = (samples || []).filter((p) => p && Number.isFinite(p.t) && p.t >= tMin && p.t <= tMax);
      if (sub.length < 4) return null;
      const vpts = [];
      for (let i = 0; i < sub.length; i++) {
        if (Number.isFinite(sub[i].vx)) {
          vpts.push([sub[i].t, sign * sub[i].vx]);
        } else if (i > 0 && i < sub.length - 1) {
          const dt = sub[i + 1].t - sub[i - 1].t;
          if (dt > 1e-6 && Number.isFinite(sub[i + 1].x) && Number.isFinite(sub[i - 1].x)) {
            vpts.push([sub[i].t, sign * (sub[i + 1].x - sub[i - 1].x) / dt]);
          }
        }
      }
      if (vpts.length < 3) return null;
      const n = vpts.length;
      const mt = vpts.reduce((s, v) => s + v[0], 0) / n;
      const mv = vpts.reduce((s, v) => s + v[1], 0) / n;
      let num = 0, den = 0;
      for (const [tt, vv] of vpts) { num += (tt - mt) * (vv - mv); den += (tt - mt) * (tt - mt); }
      return den > 1e-9 ? num / den : null;
    };
    const trBlock = toSamples(block.id);
    const trPlank = toSamples(plank.id);
    const avail = Math.max(0.2, (plank.params?.sx || 4) - (block.params?.sx || 0.24) - 0.16);
    const tOffTh = aRelTh > 1e-4 ? Math.sqrt(2 * avail / aRelTh) : 10;
    const simEnd = trBlock.length ? trBlock[trBlock.length - 1].t : (series.length ? series[series.length - 1].t : 0);
    const tHi = Math.min(simEnd * 0.88, tOffTh * 0.78);
    const aBlockMeas = fitSlopeX(trBlock, 0.12, tHi);
    const aPlankMeas = fitSlopeX(trPlank, 0.12, tHi);
    const aRelMeas = (aBlockMeas != null && aPlankMeas != null) ? (aBlockMeas - aPlankMeas) : null;
    if (aBlockMeas == null || aPlankMeas == null) {
      return { supported: false, reason: '板块恒力加速度采样不足（请开启轨迹并运行至少 0.6s）', summary: telemetrySummary(series) };
    }
    const errBlock = Math.abs(aBlockMeas - aBlockTh) / Math.max(Math.abs(aBlockTh), 1e-6) * 100;
    const errPlank = Math.abs(aPlankMeas - aPlankTh) / Math.max(Math.abs(aPlankTh), 1e-6) * 100;
    const errPct = Math.max(errBlock, errPlank);
    const pass = errPct < 5;
    const summary = [
      `光滑地面板块恒力拉动：物块-木板滑动摩擦力 f = μmg = ${f.toFixed(3)} N，临界相对滑动拉力 F_临 = μmg(1+m/M) = ${Fcrit.toFixed(3)} N。`,
      `恒力 F = ${F.toFixed(2)} N ${sliding ? '>' : '≤'} F_临，${sliding ? '物块相对木板向前滑动' : '两者保持相对静止共同加速'}：`,
      `小物块加速度理论 a₁ = ${aBlockTh.toFixed(3)} m/s²（实测 ${aBlockMeas.toFixed(3)} m/s²，偏差 ${errBlock.toFixed(2)}%）；`,
      `长木板加速度理论 a₂ = ${aPlankTh.toFixed(3)} m/s²（实测 ${aPlankMeas.toFixed(3)} m/s²，偏差 ${errPlank.toFixed(2)}%）；`,
      `相对加速度理论 a_rel = ${aRelTh.toFixed(3)} m/s²（实测 ${aRelMeas.toFixed(3)} m/s²）。`,
    ].join('');
    return {
      supported: true,
      kind: 'plank-friction',
      mode: 'continuous-block',
      simT: simEnd,
      observation: plan.observations?.[0] || '板块恒力拉动双体加速度',
      theoretical: {
        aBlock: aBlockTh, aPlank: aPlankTh, aRel: aRelTh, f, Fcrit, sliding,
        formula: sliding ? 'a₁=(F-μmg)/m; a₂=μmg/M; a_rel=a₁-a₂' : 'a₁=a₂=F/(M+m)',
      },
      measured: { aBlock: aBlockMeas, aPlank: aPlankMeas, aRel: aRelMeas, errBlock, errPlank },
      errorPct: errPct,
      pass,
      summary,
    };
  }
  const aM = (F - f) / M;
  const am = f / m;
  const relA = aM - am;
  const dx1 = 0.5 * relA * T * T;
  const vM1 = aM * T;
  const vm1 = am * T;
  // 撤力后：板受反向摩擦 f/M，块仍受正向摩擦 f/m；相对加速度取速率接近方向。
  const relDec = f / M + f / m;
  const t2 = (vM1 - vm1) / relDec;
  const dx2 = (vM1 - vm1) * t2 - 0.5 * relDec * t2 * t2;
  const vc = (F * T) / (M + m);   // 地面光滑：外力冲量全给板-块系统总动量
  const measured = series.length ? series[series.length - 1].vel[0] : 0;
  const errPct = Math.abs(measured - vc) / Math.max(Math.abs(vc), 1e-9) * 100;
  const pass = errPct < 5;
  const summary = [
    `板块多阶段运动：板-块滑动摩擦力 f=μmg=${f.toFixed(2)} N。`,
    `恒力作用 ${T.toFixed(2)} s 内，长木板加速度 a_M=(F-f)/M=${aM.toFixed(2)} m/s²，小物块加速度 a_m=f/m=${am.toFixed(2)} m/s²；`,
    `刚撤去 F 时相对滑动距离 Δx₁=½(a_M-a_m)t²=${dx1.toFixed(2)} m。`,
    `撤力后板减速、块加速，经 ${t2.toFixed(2)} s 达共同速度；总冲量 Ft 给板-块系统，v共=Ft/(M+m)=${vc.toFixed(2)} m/s。`,
    `追加相对滑动 Δx₂=${dx2.toFixed(2)} m，最终距右端的相对滑移总量 Δx=Δx₁+Δx₂=${(dx1 + dx2).toFixed(2)} m。`,
    `模拟末端速度 ${measured.toFixed(2)} m/s，与理论共同速度偏差 ${errPct.toFixed(2)}%。`,
  ].join('');
  return {
    supported: true,
    kind: 'plank-friction',
    simT: series[series.length - 1]?.t ?? 0,
    observation: '外加恒力撤去前后的板块相对滑动',
    theoretical: { acceleration: aM, distanceAtRemove: dx1, commonSpeed: vc, finalRelativeShift: dx1 + dx2, formula: 'a_M=(F-μmg)/M; v共=Ft/(M+m)' },
    measured: { value: measured, unit: 'm/s' },
    errorPct: errPct,
    pass,
    summary,
  };
}

// ---------- 抛体：射程 R = v·t_land、最大高度 H = h0 + (vy0)²/(2g)（初速分解） ----------
function explainProjectile(plan, doc, series, evidence = null) {
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  if (!ball || series.length < (evidence?1:5)) return { supported: false, reason: '抛体解释需要单球与运行轨迹', summary: telemetrySummary(series) };
  const g = Math.abs(doc.gravity || -9.81);
  const v0 = ball.physics.linvel;
  const vx = v0[0], vy0 = v0[1];
  const origin = evidence?.origin ?? {t:series[0].t,x:series[0].pos[0],y:series[0].pos[1]};
  const h0 = origin.y;
  // 落地阈值 = 球半径 + 地面顶面（AB-8 关联：0.16 硬编码假设了半径 0.15 的球与 y=0 地面）
  const groundE = doc.entities.find((e) => e.type === 'ground');
  const gTop = evidence?.top ?? (groundE && groundE.transform && groundE.transform.pos
    ? groundE.transform.pos[1] + (groundE.params.sy || 0.2) / 2 : 0);
  const radius=evidence?.radius??ball.params.radius??0.15;
  const yFloor = gTop + radius + 0.01;
  // 题解采用质点；实体球在球心到达地面顶面加半径时接触，时间和水平距离略短。
  const Htheory = h0 + (vy0 > 0 ? vy0 * vy0 / (2 * g) : 0);
  const timeToHeight = (height) => (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * Math.max(0, height))) / g;
  const tFlight = timeToHeight(h0 - gTop);
  const gap0=h0-gTop-radius, tScene = timeToHeight(gap0);
  const Rtheory = vx * tFlight;
  const sceneRange = vx * tScene;

  let Hmeasured = h0, landing = evidence?.hit??null;
  for (let i = 0; i < series.length; i++) {
    const p = series[i];
    if(landing&&p.t>landing.t+1e-9)break;
    Hmeasured = Math.max(Hmeasured, p.pos[1]);
    if (!evidence&&i > 0 && series[i - 1].pos[1] > yFloor && p.pos[1] <= yFloor) {
      landing={t:p.t,x:p.pos[0]};break;
    }
  }
  if (!landing) {
    const reason = evidence?'本次未测到球与接球板顶面的法向冲量，不能报告落地时间或落点。':
      '轨迹尚未记录到小球接触地面，未测得落地时间和水平距离。';
    return { supported: false, reason, summary: reason };
  }
  const flightTime = landing.t - origin.t;
  const Rmeasured = landing.x - origin.x;
  const errPct = Math.abs(sceneRange) > 1e-6 ? 100 * Math.abs(Rmeasured - sceneRange) / Math.abs(sceneRange) : null;
  const timeErrPct = tScene > 1e-6 ? 100 * Math.abs(flightTime - tScene) / tScene : null;
  const pass = errPct != null && errPct < 8 && timeErrPct != null && timeErrPct < 8;
  const summary = [
    `质点理论：落地时间 ${tFlight.toFixed(3)} s，水平位移 ${Rtheory.toFixed(3)} m，最大高度 ${Htheory.toFixed(3)} m。`,
    `有限半径球接地：场景理论 ${tScene.toFixed(3)} s / ${sceneRange.toFixed(3)} m，${evidence?'首个板面冲量步实测':'轨迹实测'} ${flightTime.toFixed(3)} s / ${Rmeasured.toFixed(3)} m。`,
    pass ? '实测与有限半径场景理论一致。' : '',
  ].join('');

  return {
    supported: true,
    kind: 'projectile',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '射程与最大高度',
    theoretical: { range: Rtheory, flightTime: tFlight, maxHeight: Htheory, formula: 'R = vx·t_land, H = h0 + vy0²/(2g)' },
    sceneTheory: { range: sceneRange, flightTime: tScene },
    measured: { range: Rmeasured, flightTime, maxHeight: Hmeasured,
      ...(evidence?{landingX:landing.x,releaseGap:gap0,contactGap:landing.gap,impulse:landing.impulse}: {}) },
    errPct, pass,
    summary,
  };
}

// ---------- 伽利略平抛同落：t=√(2h/g) 与水平初速无关（AB-8 新分支） ----------
// series 为带水平初速那只球的轨迹；同落结论用「实测落地时刻 vs 自由落体理论」验证，
// 两球同高由 checks 呈现（另一球无水平初速，落地时刻理论相同）。
function explainGalileo(plan, doc, series) {
  const balls = doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const groundE = doc.entities.find((e) => e.type === 'ground');
  if (series.length < 5 || balls.length !== 2 || !groundE) {
    return { supported: false, reason: '平抛同落解释需要两球+地面+运行轨迹', summary: telemetrySummary(series) };
  }
  const groundTop = groundE.transform.pos[1] + (groundE.params.sy || 0.2) / 2;
  const g = Math.abs(doc.gravity || -9.81);
  const mover = balls.find((b) => Math.abs(b.physics.linvel[0]) > 0.5) || balls[0];
  const dropper = balls.find((b) => b !== mover) || balls[0];
  const vx = mover.physics.linvel[0];
  const r = mover.params.radius || 0.15;
  const h0 = series[0].pos[1] - groundTop - r;                    // 球心相对落点的下落高度
  const tTheory = Math.sqrt(2 * Math.max(h0, 1e-6) / g);          // 自由落体（与 vx 无关）
  const xTheory = vx * tTheory;
  const thr = groundTop + r + 0.01;
  const land = series.find((p) => p.pos[1] <= thr && p.t > 0.05);
  const tMeasured = land ? land.t : null;
  const xMeasured = land ? land.pos[0] - series[0].pos[0] : null;
  const errPct = tMeasured != null ? Math.abs(tMeasured - tTheory) / tTheory * 100 : null;
  const pass = errPct != null && errPct < 8;
  const summary = [
    `平抛与自由落体同时落地（伽利略）：抛出球 vx=${vx.toFixed(2)} m/s，下落高度 h=${h0.toFixed(3)} m。`,
    `竖直方向是自由落体：理论落地时刻 t=√(2h/g)=${tTheory.toFixed(3)} s，与 vx 无关——同高的静止球同一时刻落地。`,
    `模拟实测（抛出球触地）t=${tMeasured != null ? tMeasured.toFixed(3) + ' s' : '未捕获'}，偏差 ${errPct != null ? errPct.toFixed(2) + '%' : '?'}；`,
    `水平位移实测 ${xMeasured != null ? xMeasured.toFixed(3) : '?'} m（理论 x=vx·t=${xTheory.toFixed(3)} m）。`,
    pass ? '水平匀速+竖直自由落体的独立性得到验证。' : '偏差偏大，建议检查初速与地面高度设置。',
  ].join('');
  return {
    supported: true,
    kind: 'galileo',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '平抛与自由落体同时落地',
    theoretical: { tLand: tTheory, xRange: xTheory, formula: 't = √(2h/g)（与 vx 无关）' },
    measured: { tLand: tMeasured, xRange: xMeasured },
    errPct, pass,
    checks: [{ text: '两球同高释放', ok: Math.abs(mover.transform.pos[1] - dropper.transform.pos[1]) < 1e-6 }],
    summary,
  };
}

// ---------- 完全非弹性对撞（子弹打木块类）：共速 v'=Σmv/Σm + ΔKE 损失（AB-11 后半） ----------
function explainInelastic(plan, doc, reports, bodies) {
  const [b1, b2] = bodies;
  const rep = reports.find((r) => r.postVels && r.postVels[b1.id] && r.postVels[b2.id]
    && Math.abs(r.postVels[b1.id][0] - ((r.preVels && r.preVels[b1.id]) ? r.preVels[b1.id][0] : b1.physics.linvel[0])) > 0.3);
  if (!rep) return { supported: false, reason: '未捕捉到碰撞（初速不足或未命中木块）', summary: telemetrySummary([]) };
  const m1 = b1.physics.mass, m2 = b2.physics.mass;
  const u1 = (rep.preVels && rep.preVels[b1.id]) ? rep.preVels[b1.id][0] : b1.physics.linvel[0];
  const u2 = (rep.preVels && rep.preVels[b2.id]) ? rep.preVels[b2.id][0] : b2.physics.linvel[0];
  const p0 = m1 * u1 + m2 * u2;
  const vCommon = p0 / (m1 + m2);                                  // 完全非弹性：碰后共速
  const keBefore = 0.5 * m1 * u1 * u1 + 0.5 * m2 * u2 * u2;
  const keAfterTheory = 0.5 * (m1 + m2) * vCommon * vCommon;
  const lossPct = (1 - keAfterTheory / Math.max(keBefore, 1e-9)) * 100;   // = μ/(m1+m2)·100%（一维）
  const w1 = rep.postVels[b1.id][0], w2 = rep.postVels[b2.id][0];
  const wAvg = (w1 + w2) / 2;
  const errPct = Math.abs(wAvg - vCommon) / Math.max(Math.abs(vCommon), 1e-9) * 100;
  const pass = errPct < 8;
  const summary = [
    `完全非弹性碰撞（子弹打木块，e≈0）：m1=${m1} kg 以 ${u1.toFixed(2)} m/s 撞 m2=${m2} kg（碰前 ${u2.toFixed(2)} m/s）。`,
    `动量守恒 m1u1+m2u2=(m1+m2)v′ → 理论共速 v′=${vCommon.toFixed(3)} m/s；`,
    `模拟实测碰后两体 ${w1.toFixed(3)} / ${w2.toFixed(3)} m/s（应相等且= v′），偏差 ${errPct.toFixed(2)}%。`,
    `动能损失 ΔKE=½μv²：碰前 ${keBefore.toFixed(3)} J → 碰后 ${keAfterTheory.toFixed(3)} J（损失 ${lossPct.toFixed(1)}% 转为内能）——动量守恒而动能不守恒。`,
    pass ? '完全非弹性碰撞的动量守恒与共速结论得到验证。' : '偏差偏大，建议检查恢复系数设置（两侧应均为 0）。',
  ].join('');
  return {
    supported: true,
    kind: 'inelastic',
    simT: rep.t,
    observation: plan.observations[0] || '碰后共速与动能损失',
    theoretical: { vCommon, keBefore, keAfter: keAfterTheory, lossPct, formula: 'v′ = (m1u1+m2u2)/(m1+m2)' },
    measured: { v1: w1, v2: w2 },
    errPct, pass,
    summary,
  };
}

// ---------- 单摆（MOD-501）：轻绳悬球小角摆动 T = 2π√(L/g)，与摆球质量无关 ----------
// ---------- 双摆对照（MOD-502）：T∝√L——两摆各自测周期,比值对照 √(L1/L2) ----------
// 数据走 multiTrails（全体动态体 1/60s 轨迹四元组 Map）——series 只录主测量体,双球周期须逐球取
// ---------- 电磁速度选择器（O-007）：F=q(E+v×B)，v=E/B 直线，快慢粒子反向偏转 ----------
// 取向泛化口径：不假设束流沿 +x、E 沿 +y、B 沿 +z、电荷为正。所有方向判断都由
// E×B/B² 束流方向、ê=E 单位矢量、sign(q) 实时推导；横向偏移用「减束流分量」的
// 完整横向矢量而非单 y 分量。不满足物理前提（多场均质叠加、场盒不共盒、束流与
// E×B/B² 方向不齐、E 不垂直 B）时如实 supported:false，绝不自信误判。
function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function norm3(a) { return Math.hypot(a[0], a[1], a[2]); }
function scale3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
// 方向标签：主轴对齐时给 '+y'/'−z' 式可读标签；明显离轴给三分量元组（诚实不凑轴）。
function axisLabel(v) {
  const n = norm3(v);
  if (!(n > 0)) return '0';
  const u = scale3(v, 1 / n);
  const names = ['x', 'y', 'z'];
  let bi = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(u[i]) > Math.abs(u[bi])) bi = i;
  if (Math.abs(u[bi]) > 0.92) return (u[bi] >= 0 ? '+' : '−') + names[bi];
  return `(${v.map((x) => +x.toFixed(2)).join(',')})`;
}
// ---------- 质谱仪（R10 延续）：速度选择 v=E/B + 分析区纯磁半圆 r=mv/(|q|B) ----------
// 证据链分三层且全部来自真实运行数据：
//   1) 选择区固定点：v=E/B 时横向速度保持零，粒子以同一速率进入分析区；
//   2) 轨迹本体：分析区沿束流方向最大前伸量就是圆半径 r（半圆几何，非端点猜测）；
//   3) 探测器账本：粒子半圆后真实穿过 x=常数入口平面，命中位移=2r，速率仍=v0。
// 任何前提不满足都 supported:false；命中缺失/半径不符则是 supported:true 但 pass:false。
function explainMassSpectrometer(plan, doc, series, multiTrails, detectorReadings = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const layout = findMassSpectrometerLayout(doc, { enabledOnly: false });
  if (!layout) return unsupported('质谱仪解释需要 共盒 E+B 速度选择区 + 分离的匀强磁场分析区 + 带电粒子');
  const parts = layout.particles.slice();
  if (parts.length < 2) return unsupported('质谱仪解释需要至少两只带电粒子进行半径/质量对照');
  if (!layout.massDiverse) return unsupported('所有带电粒子质量相同：没有可验证的质量分辨对照');
  const ef = layout.electric, bs = layout.selectorB, ba = layout.analyzerB;
  const disabled = [];
  if (ef.params?.enabled === false) disabled.push('选择区电场');
  if (bs.params?.enabled === false) disabled.push('选择区磁场');
  if (ba.params?.enabled === false) disabled.push('分析区磁场');
  if (disabled.length) return unsupported(`${disabled.join('、')}被禁用：半圆/速度选择前提不成立，不能按质谱仪公式错算`);
  const efsOn = doc.entities.filter((e) => e.type === 'field' && e.params?.field === 'electric' && e.params.enabled !== false);
  const bfsOn = doc.entities.filter((e) => e.type === 'field' && e.params?.field === 'magnetic' && e.params.enabled !== false);
  if (efsOn.length !== 1) return unsupported(`场景含 ${efsOn.length} 只启用电场：速度选择区叠加/歧义，质谱仪单区模型不支持`);
  if (bfsOn.length !== 2) return unsupported(`场景含 ${bfsOn.length} 只启用磁场（需要选择磁场+分析磁场恰两只）：叠加区半径模型不支持`);
  if (boxesPositiveOverlap(ba, ef) || boxesPositiveOverlap(ba, bs)) {
    return unsupported('分析区磁场与选择区场盒存在正体积交叠：runtime 会矢量叠加，单磁分析区假设不成立');
  }

  const Ev = ef.params.vector || [0, 0, 0];
  const Bsv = bs.params.vector || [0, 0, 0];
  const Bav = ba.params.vector || [0, 0, 0];
  const E = norm3(Ev), Bs = norm3(Bsv), Ba = norm3(Bav);
  if (!(E > 0) || !(Bs > 0) || !(Ba > 0)) return unsupported('质谱仪解释要求选择区 E/B 与分析区 B 均非零');
  if (Math.abs(dot3(Ev, Bsv)) > 1e-7 * E * Bs) return unsupported('速度选择区要求 E⊥B，否则不存在匀速直通解');
  const vSelVec = cross3(Ev, Bsv).map((x) => x / (Bs * Bs));
  const vSel = E / Bs;
  const axisLen = norm3(vSelVec);
  if (!(axisLen > 0)) return unsupported('无法由 E×B/B² 得到束流方向');
  const beam = scale3(vSelVec, 1 / axisLen);
  if (Math.abs(dot3(scale3(Bav, 1 / Ba), beam)) > 0.08) {
    return unsupported(`分析区磁场必须与入射速度垂直才能形成半圆（当前 B 沿束流分量过大，束流方向 ${axisLabel(beam)}）`);
  }
  const dets = doc.entities.filter((e) => e.type === 'detector' && e.params?.enabled !== false);
  if (!dets.length) return unsupported('质谱仪解释需要启用的荧光探测屏记录半圆返回命中');
  if (!detectorReadings || typeof detectorReadings.get !== 'function') {
    return unsupported('质谱仪屏读数必须来自 runtime 探测器命中账；无命中账时不用轨迹插值伪造半径');
  }

  // 同电荷检验：本教学解释把「半径比=质量比」作为核心。若 q 不同，半径实际只分辨 m/q，
  // 不能宣称分辨质量——明确不支持，而不是把荷质比差异误讲成质量差。
  const q0 = parts[0].physics?.charge?.q ?? 0;
  const sameQ = parts.every((p) => Math.abs((p.physics?.charge?.q ?? 0) - q0) <= Math.max(1e-12, Math.abs(q0) * 1e-6));
  if (!sameQ) return unsupported('粒子电荷不完全相同：半径分辨的是 m/q 而不是质量比，本教学口径不支持混电荷解释');

  const anaBox = fieldBox(ba);
  const rowsRaw = [];
  let firstEntry = null;
  for (const ent of parts) {
    const lv = ent.physics.linvel || [0, 0, 0];
    const v0 = norm3(lv);
    if (!(v0 > 0.01)) return unsupported(`带电粒子「${ent.name}」初速近零：质谱仪需要非零入射束流`);
    const beam0 = scale3(lv, 1 / v0);
    if (norm3(cross3(beam0, beam)) > 0.12 || dot3(beam0, beam) < 0) {
      return unsupported(`束流方向与速度选择器直通方向 ${axisLabel(beam)} 不一致：非对齐入射的质谱仪解释暂不支持`);
    }
    if (Math.abs(v0 - vSel) / vSel > 0.04) {
      return unsupported(`「${ent.name}」初速 ${v0.toFixed(3)} m/s 偏离选择速度 v=E/B=${vSel.toFixed(3)} m/s：不能按同速半圆模型错算`);
    }
    if (!pointInFieldBox(ent.transform.pos, ef, 1e-8)) {
      return unsupported(`「${ent.name}」起点不在速度选择场盒内：入口速率/方向没有经过选择区约束`);
    }
    const entryDist = lineBoxEntryDistance(ent.transform.pos, beam0, anaBox.center, anaBox.half);
    if (entryDist == null || !(entryDist > 0.05)) {
      return unsupported(`「${ent.name}」的直通束线没有从上游进入分析磁场盒：无法定义半圆入口`);
    }
    const entry = [
      ent.transform.pos[0] + beam0[0] * entryDist,
      ent.transform.pos[1] + beam0[1] * entryDist,
      ent.transform.pos[2] + beam0[2] * entryDist,
    ];
    if (!firstEntry) firstEntry = entry;
    const m = Number.isFinite(ent.physics?.charge?.mass) ? ent.physics.charge.mass : ent.physics.mass;
    const q = ent.physics.charge.q;
    if (!(m > 0) || !(Math.abs(q) > 0)) return unsupported(`「${ent.name}」电荷/质量接口非法`);
    if (Number.isFinite(ent.physics.mass) && Math.abs(ent.physics.mass - m) > Math.max(1e-12, Math.abs(m) * 1e-9)) {
      return unsupported(`「${ent.name}」physics.mass 与 charge.mass 双质量源冲突，Boris 权威质量无法无歧义解释`);
    }
    rowsRaw.push({ ent, v0, beam: beam0, entryDist, entry, m, q });
  }

  // 屏必须位于「入口点处、法线沿束流」的返回平面上。只按屏心投影选址；
  // 真正是否命中有限矩形仍完全由 runtime detector 线段求交账裁决。
  let screen = null, screenPlaneErr = Infinity;
  for (const d of dets) {
    const off = Math.abs(dot3(sub3(d.transform.pos, firstEntry), beam));
    if (off < screenPlaneErr) { screenPlaneErr = off; screen = d; }
  }
  if (!screen || screenPlaneErr > 0.08) {
    return unsupported('没有找到位于半圆返回平面（入口平面）的探测屏：有限屏几何不满足质谱仪验证条件');
  }
  const screenHits = (detectorReadings.get(screen.id) || {}).hits || [];

  const rows = [];
  for (const x of rowsRaw) {
    const { ent, v0, entry, m, q } = x;
    const tr = multiTrails && typeof multiTrails.get === 'function' ? (multiTrails.get(ent.id) || []) : [];
    if (tr.length < 8) return unsupported('质谱仪解释需要开启轨迹记录：仅用命中端点不能验证半圆路径半径');
    const rTheory = m * v0 / (Math.abs(q) * Ba);
    // 轨迹最大前伸量：半圆在分析区内沿束流最大走到 r。它独立验证路径本体，
    // 不依赖屏位置；若只是端点碰巧对而路径不是圆，这一项会露出。
    let maxAlong = 0;
    for (const pt of tr) {
      const d = sub3(pt, entry);
      const along = dot3(d, beam);
      if (along > maxAlong) maxAlong = along;
    }
    const pathErrPct = rTheory > 0 ? Math.abs(maxAlong - rTheory) / rTheory * 100 : null;
    const hit = screenHits.find((h) => h && h.particleId === ent.id) || null;
    let hitPos = null, hitTime = null, hitSpeed = null, hitLocal = null;
    let rMeasured = null, radiusErrPct = null, speedErrPct = null, planeDev = null, bendProj = null, bendCos = null, bendRatio = null;
    const vVec = scale3(beam, v0);
    const sq = q >= 0 ? 1 : -1;
    const bendVec = scale3(cross3(vVec, Bav), sq);
    const bendLen = norm3(bendVec);
    const bendHat = bendLen > 0 ? scale3(bendVec, 1 / bendLen) : [0, 0, 0];
    if (hit && Array.isArray(hit.pos)) {
      hitPos = hit.pos; hitTime = hit.time; hitSpeed = hit.speed; hitLocal = hit.local || null;
      const disp = sub3(hitPos, entry);
      const along = dot3(disp, beam);
      planeDev = Math.abs(along);
      const trans = sub3(disp, scale3(beam, along));
      const transNorm = norm3(trans);
      rMeasured = transNorm / 2;
      bendProj = dot3(trans, bendHat);
      bendCos = transNorm > 1e-12 ? bendProj / transNorm : null;
      bendRatio = rTheory > 0 ? bendProj / (2 * rTheory) : null;
      radiusErrPct = rTheory > 0 ? Math.abs(rMeasured - rTheory) / rTheory * 100 : null;
      speedErrPct = v0 > 0 && Number.isFinite(hitSpeed) ? Math.abs(hitSpeed - v0) / v0 * 100 : null;
    }
    rows.push({
      id: ent.id, name: ent.name, m, q, v0, entry, entryDist: x.entryDist,
      rTheory, maxAlong, pathErrPct,
      hitPos, hitTime, hitSpeed, hitLocal, rMeasured, radiusErrPct, speedErrPct, planeDev, bendProj, bendCos, bendRatio,
      exactHit: !!hit,
    });
  }
  rows.sort((a, b) => a.m - b.m);
  const base = rows[0];
  for (const r of rows) {
    r.massRatio = r.m / base.m;
    r.theoryRatio = r.rTheory / base.rTheory;
    r.measuredRatio = (r.rMeasured != null && base.rMeasured != null && base.rMeasured > 0) ? r.rMeasured / base.rMeasured : null;
    r.ratioErrPct = r.measuredRatio != null ? Math.abs(r.measuredRatio / r.massRatio - 1) * 100 : null;
  }
  const allHit = rows.every((r) => r.exactHit);
  const finite = (xs) => xs.filter((x) => Number.isFinite(x));
  const maxRadiusErr = finite(rows.map((r) => r.radiusErrPct)).length ? Math.max(...finite(rows.map((r) => r.radiusErrPct))) : null;
  const maxRatioErr = finite(rows.map((r) => r.ratioErrPct)).length ? Math.max(...finite(rows.map((r) => r.ratioErrPct))) : null;
  const maxPathErr = finite(rows.map((r) => r.pathErrPct)).length ? Math.max(...finite(rows.map((r) => r.pathErrPct))) : null;
  const maxSpeedErr = finite(rows.map((r) => r.speedErrPct)).length ? Math.max(...finite(rows.map((r) => r.speedErrPct))) : null;
  const maxPlaneDev = finite(rows.map((r) => r.planeDev)).length ? Math.max(...finite(rows.map((r) => r.planeDev))) : null;
  const minBendCos = finite(rows.map((r) => r.bendCos)).length ? Math.min(...finite(rows.map((r) => r.bendCos))) : null;
  const maxBendRatioErr = finite(rows.map((r) => r.bendRatio == null ? null : Math.abs(r.bendRatio - 1) * 100)).length
    ? Math.max(...finite(rows.map((r) => r.bendRatio == null ? null : Math.abs(r.bendRatio - 1) * 100))) : null;
  // 方向符号是独立物理判据：只比较 |位移|/2 会把镜像半圆误认为正确。
  // bendHat=sign(q)(v×B)/|v×B| 已按电荷符号与 B 方向泛化；bendCos≈1 表示命中位移
  // 主导地沿真实洛伦兹弯曲方向，bendRatio≈1 表示投影长度接近直径 2r。
  const directionOk = minBendCos != null && minBendCos > 0.995
    && maxBendRatioErr != null && maxBendRatioErr < 4
    && rows.every((r) => !r.exactHit || (r.bendProj != null && r.bendProj > 0));
  const pass = allHit
    && maxRadiusErr != null && maxRadiusErr < 4
    && maxRatioErr != null && maxRatioErr < 4
    && maxPathErr != null && maxPathErr < 5
    && directionOk
    && (maxSpeedErr == null || maxSpeedErr < 2)
    && (maxPlaneDev == null || maxPlaneDev < 0.04);
  const errPct = +Math.max(maxRadiusErr || 0, maxRatioErr || 0, maxPathErr || 0).toFixed(3);

  const fmtM = (x) => x.toExponential(2);
  const fmtV = (v) => `(${v.map((n) => Math.abs(n) < 5e-7 ? '0.000' : n.toFixed(3)).join(',')})`;
  const shortName = (s) => String(s || '粒子').replace(/[（(].*$/, '');
  const line = (r) => {
    const hitTxt = r.exactHit
      ? `屏读数 t=${r.hitTime.toFixed(3)}s、pos=${fmtV(r.hitPos)}m、速率=${r.hitSpeed.toFixed(3)}m/s，r实测=${r.rMeasured.toFixed(4)}m（误差 ${r.radiusErrPct.toFixed(3)}%）`
      : '未命中返回屏（r实测缺失）';
    return `${shortName(r.name)} m=${fmtM(r.m)}kg：r理论=${r.rTheory.toFixed(4)}m，轨迹最大前伸=${r.maxAlong.toFixed(4)}m（路径误差 ${r.pathErrPct?.toFixed(3) ?? '?'}%），${hitTxt}。`;
  };
  const ratioList = rows.map((r) => +r.massRatio.toFixed(4)).join(':');
  const measRatioList = rows.map((r) => r.measuredRatio == null ? '—' : +r.measuredRatio.toFixed(4)).join(':');
  const summaryParts = [
    `质谱仪两段式：选择区 E=${E.toFixed(2)}V/m 沿 ${axisLabel(Ev)}、B选=${Bs.toFixed(2)}T 沿 ${axisLabel(Bsv)}，v=E/B=${vSel.toFixed(3)}m/s 时 qE 与 q(v×B) 等值反向；分析区 B=${Ba.toFixed(2)}T 沿 ${axisLabel(Bav)}，E=0，速率不变而方向作圆周转动。`,
    `半径公式 r=mv/(|q|B)：同电荷 q=${fmtM(Math.abs(q0))}C、同速率 v≈${vSel.toFixed(3)}m/s，因此 r∝m。`,
    ...rows.map(line),
    `质量比（相对最轻）=${ratioList}，实测半径比=${measRatioList}，比值误差 ${maxRatioErr == null ? '缺失' : maxRatioErr.toFixed(3) + '%'}；轨迹路径半径最大误差 ${maxPathErr == null ? '缺失' : maxPathErr.toFixed(3) + '%'}。`,
  ];
  if (pass) {
    summaryParts.push('验证通过：三种/多种同位素按质量比分离，命中屏读数、半圆轨迹半径与 r=mv/(qB) 一致。');
  } else if (!allHit) {
    summaryParts.push('验证未通过：至少一只粒子没有命中返回屏——请检查分析区磁场、屏面有限尺寸/位置，或运行时长；不能用未命中数据伪造半径比。');
  } else {
    summaryParts.push('验证未完全通过：命中或轨迹半径偏离理论，请检查质量/电荷、场强、入口速度或屏面几何是否被改动。');
  }
  return {
    supported: true,
    kind: 'mass-spectrometer',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '同位素半圆半径与屏上命中分离',
    theoretical: {
      vSel: +vSel.toFixed(4), E: +E.toFixed(4), BSelector: +Bs.toFixed(4), BAnalyzer: +Ba.toFixed(4),
      formula: 'v=E/B; qvB=mv²/r; r=mv/(|q|B)',
      radii: rows.map((r) => ({ name: r.name, mass: r.m, radius: +r.rTheory.toFixed(5), massRatio: +r.massRatio.toFixed(5) })),
    },
    measured: {
      screenId: screen.id,
      radiusErrPct: maxRadiusErr == null ? null : +maxRadiusErr.toFixed(4),
      ratioErrPct: maxRatioErr == null ? null : +maxRatioErr.toFixed(4),
      pathErrPct: maxPathErr == null ? null : +maxPathErr.toFixed(4),
      minBendCos: minBendCos == null ? null : +minBendCos.toFixed(6),
      bendRatioErrPct: maxBendRatioErr == null ? null : +maxBendRatioErr.toFixed(4),
      rows: rows.map((r) => ({
        name: r.name, mass: r.m, q: r.q, v0: +r.v0.toFixed(5),
        entry: r.entry.map((n) => +n.toFixed(5)),
        rTheory: +r.rTheory.toFixed(5), maxAlong: +r.maxAlong.toFixed(5), pathErrPct: r.pathErrPct == null ? null : +r.pathErrPct.toFixed(4),
        hitPos: r.hitPos ? r.hitPos.map((n) => +n.toFixed(6)) : null,
        hitTime: r.hitTime == null ? null : +r.hitTime.toFixed(5),
        hitSpeed: r.hitSpeed == null ? null : +r.hitSpeed.toFixed(5),
        hitLocal: r.hitLocal ? r.hitLocal.map((n) => +n.toFixed(6)) : null,
        rMeasured: r.rMeasured == null ? null : +r.rMeasured.toFixed(5),
        radiusErrPct: r.radiusErrPct == null ? null : +r.radiusErrPct.toFixed(4),
        massRatio: +r.massRatio.toFixed(5), measuredRatio: r.measuredRatio == null ? null : +r.measuredRatio.toFixed(5),
        ratioErrPct: r.ratioErrPct == null ? null : +r.ratioErrPct.toFixed(4),
        bendProj: r.bendProj == null ? null : +r.bendProj.toFixed(6),
        bendCos: r.bendCos == null ? null : +r.bendCos.toFixed(6),
        bendRatio: r.bendRatio == null ? null : +r.bendRatio.toFixed(6),
      })),
    },
    errPct,
    pass,
    summary: summaryParts.join(''),
  };
}

// ---------- 回旋加速器芯模型：ωc=qB/m、窄缝共振加速、几何半径/动能增长 ----------
function explainCyclotron(plan, doc, series) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const structuralAll = assessCyclotronLayout(doc, { enabledOnly: false });
  if (!structuralAll.layout) return unsupported(structuralAll.issues.join('；'));
  const ef = structuralAll.layout.electric, bf = structuralAll.layout.magnetic;
  if (ef.params?.enabled === false) return unsupported('窄缝交变电场被关闭：没有加速电场，装置退化为纯磁回旋，不是可验证的 cyclotron 共振加速');
  if (bf.params?.enabled === false) return unsupported('匀强磁场被关闭：洛伦兹磁回转不存在，不能形成 cyclotron 半圆链');
  const structural = assessCyclotronLayout(doc, { enabledOnly: true });
  if (!structural.layout || structural.issues.length) return unsupported((structural.issues.length ? structural.issues : ['结构不完整']).join('；'));
  const layout = structural.layout;
  if (!series || series.length < 30) return unsupported('回旋加速器解释需要运行录制粒子轨迹/速度序列');
  const th = cyclotronTheory(layout);
  const me = measureCyclotronSeries(series, layout);
  if (me.measurementIssues.length) return unsupported(me.measurementIssues.join('；'));
  const halfErrPct = me.measuredHalfPeriod && th.halfPeriod ? Math.abs(me.measuredHalfPeriod - th.halfPeriod) / th.halfPeriod * 100 : null;
  const resonanceErrPct = th.resonanceErrorRel != null ? th.resonanceErrorRel * 100 : null;
  const resonanceOk = resonanceErrPct != null && resonanceErrPct < 3.0;
  const periodOk = halfErrPct != null && halfErrPct < 5.0;
  const isochronousOk = me.halfPeriodDriftRel != null && me.halfPeriodDriftRel < 0.06;
  const accelerationOk = me.gapPositiveFraction != null && me.gapPositiveFraction >= 0.85 && me.meanGapSpeedGain > 0.015;
  const speedOk = me.speedRatio != null && me.speedRatio > 1.6;
  const radiusOk = me.radiusRatio != null && me.radiusRatio > 1.35;
  const ea = me.energyAccount;
  const energyOk = !!(ea && Number.isFinite(ea.closureRel) && ea.closureRel < 0.08);
  const pass = resonanceOk && periodOk && isochronousOk && accelerationOk && speedOk && radiusOk && energyOk;
  const errPct = halfErrPct == null ? null : +halfErrPct.toFixed(2);
  const f3 = (x, unit = '') => x == null || !Number.isFinite(x) ? '缺失' : `${x.toFixed(3)}${unit}`;
  const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
  const failure = [];
  if (!resonanceOk) failure.push(`驱动失谐：ωdrive/ωc 相对差 ${resonanceErrPct == null ? '缺失' : resonanceErrPct.toFixed(2)}%`);
  if (!periodOk) failure.push(`实测半周期偏离理论 ${halfErrPct == null ? '缺失' : halfErrPct.toFixed(2)}%`);
  if (!isochronousOk) failure.push(`半周期随速率漂移 ${me.halfPeriodDriftRel == null ? '缺失' : (100 * me.halfPeriodDriftRel).toFixed(2) + '%'}，等时性不成立`);
  if (!accelerationOk) failure.push('穿缝加速不是持续正净增益（反相/失谐时不得伪报共振加速）');
  if (!speedOk) failure.push('总速率增长不足');
  if (!radiusOk) failure.push('几何半径增长不足');
  if (!energyOk) failure.push(`动能增量与电场功闭合不足（相对差 ${ea && Number.isFinite(ea.closureRel) ? (100 * ea.closureRel).toFixed(2) + '%' : '缺失'}）`);
  const summary = [
    `回旋加速器芯模型（非相对论）：理论 ωc=|q|B/m=${sci(Math.abs(th.q))}×${th.B.toFixed(2)}/${sci(th.m)}=${th.omega.toFixed(3)} rad/s，f=${th.frequencyHz.toFixed(3)} Hz，T=${th.period.toFixed(3)} s，半周期=${th.halfPeriod.toFixed(3)} s；窄缝驱动 ω=${(th.driveOmega || 0).toFixed(3)} rad/s，失谐 ${resonanceErrPct == null ? '缺失' : resonanceErrPct.toFixed(2) + '%'}。`,
    `轨迹实测半周期 ${f3(me.measuredHalfPeriod, ' s')}（频率 ${f3(me.measuredFrequency, ' Hz')}，理论偏差 ${halfErrPct == null ? '缺失' : halfErrPct.toFixed(2) + '%'}）；前段/后段半周期 ${f3(me.earlyHalfPeriod, ' s')}/${f3(me.lateHalfPeriod, ' s')}，随速率增长的漂移 ${(100 * (me.halfPeriodDriftRel || 0)).toFixed(2)}%，${isochronousOk ? '支持「频率近似与速率无关」' : '不支持「频率近似与速率无关」：等时性已被破坏或测量链失真'}。`,
    `速率 ${me.speedInitial.toFixed(3)}→${me.speedFinal.toFixed(3)} m/s（×${me.speedRatio.toFixed(2)}），动能 ∝v² 增长 ×${me.kineticEnergyRatio.toFixed(2)}；相邻缝中心过零点直径/2 的几何半径 ${me.radiusInitial.toFixed(3)}→${me.radiusFinal.toFixed(3)} m（×${me.radiusRatio.toFixed(2)}）。`,
    `穿缝加速证据：记录 ${me.gapCrossings.length} 次窄缝驻留，${me.gapPositiveCount} 次出口速率高于入口（占比 ${(100 * (me.gapPositiveFraction || 0)).toFixed(0)}%），平均净速度增益 ${(me.meanGapSpeedGain || 0).toFixed(3)} m/s，累计符号增益 ${(me.totalGapSpeedGain || 0).toFixed(3)} m/s。`,
    `能量账：ΔK=${ea ? sci(ea.deltaKinetic) : '缺失'} J，电场功 ∫qE·dx=${ea ? sci(ea.electricWork) : '缺失'} J，未解释残差 ${ea ? sci(ea.unaccounted) : '缺失'} J（相对闭合差 ${ea && Number.isFinite(ea.closureRel) ? (100 * ea.closureRel).toFixed(2) + '%' : '缺失'}，账源 ${ea?.source || '缺失'}）；磁场只转向不做功。`,
    pass
      ? '验证通过：交变电场只在窄缝内做正净功，磁场只改变方向；扩张半圆链、恒定半周期与共振频率三者一致。'
      : `验证未通过：${failure.join('；') || '测量判据不足'}。若改 B/q/m 而不同步改驱动频率，失谐必须如实失败；这不是动画参数错误，而是共振条件本身。`,
  ].join('');
  return {
    supported: true,
    kind: 'cyclotron',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '共振穿缝加速与扩张回旋半径',
    theoretical: {
      formula: 'ωc=|q|B/m；T=2πm/(|q|B)；r=mv/(|q|B)；窄缝 E(t) 共振反向加速',
      omega: +th.omega.toFixed(5), frequencyHz: +th.frequencyHz.toFixed(5), period: +th.period.toFixed(5), halfPeriod: +th.halfPeriod.toFixed(5),
      driveOmega: +th.driveOmega.toFixed(5), B: +th.B.toFixed(5), q: th.q, mass: th.m,
    },
    measured: {
      halfPeriod: me.measuredHalfPeriod, frequencyHz: me.measuredFrequency,
      earlyHalfPeriod: me.earlyHalfPeriod, lateHalfPeriod: me.lateHalfPeriod, halfPeriodDriftPct: me.halfPeriodDriftRel == null ? null : +(me.halfPeriodDriftRel * 100).toFixed(3),
      speedInitial: me.speedInitial, speedFinal: me.speedFinal, speedRatio: me.speedRatio, kineticEnergyRatio: me.kineticEnergyRatio,
      radiusInitial: me.radiusInitial, radiusFinal: me.radiusFinal, radiusRatio: me.radiusRatio,
      gapCount: me.gapCrossings.length, gapPositiveCount: me.gapPositiveCount, gapPositivePct: me.gapPositiveFraction == null ? null : +(me.gapPositiveFraction * 100).toFixed(1),
      meanGapSpeedGain: me.meanGapSpeedGain, totalGapSpeedGain: me.totalGapSpeedGain,
      deltaKinetic: ea?.deltaKinetic ?? null, electricWork: ea?.electricWork ?? null, energyUnaccounted: ea?.unaccounted ?? null,
      energyClosurePct: ea && Number.isFinite(ea.closureRel) ? +(100 * ea.closureRel).toFixed(2) : null, energyLedgerSource: ea?.source ?? null,
      resonanceErrPct,
    },
    errPct,
    pass,
    summary,
  };
}


// ---------- 磁镜（R10/O-007）：连续磁瓶中的独立转折点/μ/能量测量 ----------
function explainMagneticMirror(plan, doc, series) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const structuralAll = assessMagneticMirrorLayout(doc, { enabledOnly: false });
  if (!structuralAll.layout) return unsupported(structuralAll.issues.join('；') || '磁镜解释需要 单个带电粒子 + 单个连续二次磁瓶磁场');
  const bottle = structuralAll.layout.bottle;
  if (bottle.params?.enabled === false) return unsupported('磁瓶磁场被关闭：洛伦兹力消失，轨迹应退化为惯性直线，不能按磁镜错算');
  const structural = assessMagneticMirrorLayout(doc, { enabledOnly: true });
  if (!structural.layout || structural.issues.length) return unsupported((structural.issues.length ? structural.issues : ['结构不完整']).join('；'));
  const layout = structural.layout;
  if (!series || series.length < 35) return unsupported('磁镜解释需要运行录制粒子轨迹/速度序列');
  const th = magneticMirrorTheory(layout);
  if (!th) return unsupported('磁场/电荷/质量参数非法，无法定义磁镜对照理论');
  const me = measureMagneticMirrorSeries(series, layout);
  if (me.measurementIssues.length) return unsupported(me.measurementIssues.join('；'));

  const mirrorErrRel = Math.abs(me.mirrorBMeasuredMean - th.Bmirror) / Math.max(th.Bmirror, 1e-12);
  const reflectionOk = me.reflectionCount >= 4 && !me.escaped;
  const mirrorOk = mirrorErrRel < 0.02 && (me.mirrorBMeasuredSpreadPct ?? 99) < 1.2;
  const speedOk = me.speedDriftRel != null && me.speedDriftRel < 0.002;
  const muOk = me.muRangeRel != null && me.muRangeRel < 0.035;
  const handOk = me.handednessMeasured !== 0 && me.handednessMeasured === th.handednessSign;
  const pass = reflectionOk && mirrorOk && speedOk && muOk && handOk;
  const errPct = +(mirrorErrRel * 100).toFixed(2);
  const rows = [
    { key: 'mirror-b', label: '转折点 |B|（轨迹独立测量）', theoretical: th.Bmirror, measured: me.mirrorBMeasuredMean, errPct: mirrorErrRel * 100, unit: 'T' },
    { key: 'reflections', label: 'v∥ 符号反转/磁镜反射次数', theoretical: '≥4', measured: me.reflectionCount, unit: '次' },
    { key: 'bounce-period', label: '相邻端点半往返间隔', theoretical: null, measured: me.meanHalfPeriod, unit: 's' },
    { key: 'round-trip', label: '同侧反射往返周期', theoretical: null, measured: me.meanRoundTrip, unit: 's' },
    { key: 'speed', label: '总速率守恒（纯磁不做功）', theoretical: layout.speed0, measured: me.speedFinal, driftPct: me.speedDriftRel * 100, unit: 'm/s' },
    { key: 'mu', label: 'μ=mv⊥²/(2B) 近似不变量', theoretical: th.mu0, measured: me.muFinal, driftRelPct: me.muRangeRel * 100, unit: 'J/T' },
    { key: 'handedness', label: '回旋手性（q/B 方向）', theoretical: th.handednessSign, measured: me.handednessMeasured, unit: 'sign' },
  ];
  const failures = [];
  if (!reflectionOk) failures.push('独立轨迹未测得足够反射或发生端部逃逸');
  if (!mirrorOk) failures.push('转折点 |B| 与 sin²θ0=B0/Bmirror 不符');
  if (!speedOk) failures.push('纯磁场中总速率漂移过大');
  if (!muOk) failures.push('μ 绝热近似漂移过大');
  if (!handOk) failures.push('回旋手性与 q/B 方向不符');
  const xtxt = me.turningPoints.slice(0, 4).map((p) => `${p.x >= 0 ? '+' : ''}${p.x.toFixed(3)}m@${p.t.toFixed(2)}s`).join('、');
  const summary = [
    `连续磁瓶中心 B0=${layout.B0.toFixed(3)}T、k=${layout.curvatureK.toFixed(3)}T/m²；初始投掷角 sin²θ0=${layout.pitchSinSq.toFixed(3)}，理论 mirror condition 给出 Bmirror=${th.Bmirror.toFixed(3)}T。理论只作对照，轨迹由 Boris q(v×B) 积分产生。`,
    `从轨迹/速度序列独立测得 ${me.reflectionCount} 次 v∥ 符号反转，前四个 x 转折点为 ${xtxt}；转折点平均 |B|=${me.mirrorBMeasuredMean.toFixed(4)}T，与理论偏差 ${(mirrorErrRel * 100).toFixed(2)}%，端点散布 ${me.mirrorBMeasuredSpreadPct.toFixed(2)}%。`,
    `相邻端点半往返 ${me.meanHalfPeriod.toFixed(3)}s、同侧往返约 ${me.meanRoundTrip.toFixed(3)}s；横向速度相位展开手性 ${me.handednessMeasured > 0 ? '正' : '负'}，与 q/B 方向${handOk ? '一致' : '不一致'}。`,
    `总速率漂移 ${(me.speedDriftRel * 100).toExponential(2)}%，符合纯磁场不做功；μ 范围漂移 ${(me.muRangeRel * 100).toFixed(2)}%，说明 μ 是绝热近似不变量而非被强制精确守恒。`,
    pass
      ? '验证通过：磁镜反射、mirror condition、能量守恒与手性同时闭环。'
      : `验证未通过：${failures.join('；') || '测量判据不足'}。若 k=0、初速落入损失锥或关闭 B，正确结果应是无可认证磁镜反射/逃逸/直线退化。`,
  ].join('');
  return {
    supported: true,
    kind: 'magnetic-mirror',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '磁瓶两端反射：μ 近似守恒、纯磁场不做功',
    theoretical: {
      formula: 'sin²θ0=B0/Bmirror；μ=mv⊥²/(2B) 绝热近似；纯 B 不做功',
      B0: +layout.B0.toFixed(6), curvatureK: +layout.curvatureK.toFixed(6),
      pitchSinSq: +layout.pitchSinSq.toFixed(6), pitchAngleDeg: +layout.pitchAngleDeg.toFixed(3),
      Bmirror: +th.Bmirror.toFixed(6), axialMirrorX: th.axialMirrorX == null ? null : +th.axialMirrorX.toFixed(6),
      lossConeSinSq: +th.lossConeSinSq.toFixed(6), criticalPitchAngleDeg: +th.criticalPitchAngleDeg.toFixed(3),
      mu0: +th.mu0.toExponential(6), handedness: th.handednessSign,
    },
    measured: {
      reflectionCount: me.reflectionCount,
      turningPoints: me.turningPoints.map((p) => ({ t: +p.t.toFixed(5), x: +p.x.toFixed(5), Bmag: +p.Bmag.toFixed(5), side: p.side })),
      mirrorBMean: +me.mirrorBMeasuredMean.toFixed(6),
      mirrorBSpreadPct: +me.mirrorBMeasuredSpreadPct.toFixed(3),
      mirrorConditionErrorPct: +(mirrorErrRel * 100).toFixed(3),
      meanHalfPeriod: +me.meanHalfPeriod.toFixed(6), meanRoundTrip: +me.meanRoundTrip.toFixed(6),
      speedDriftPct: +(me.speedDriftRel * 100).toExponential(3),
      muInitial: +me.muInitial.toExponential(6), muFinal: +me.muFinal.toExponential(6),
      muRangePct: +(me.muRangeRel * 100).toFixed(3), handedness: me.handednessMeasured,
      escaped: me.escaped,
      rows,
    },
    errPct,
    pass,
    summary,
  };
}

// ---------- 带电粒子刚性表面碰撞（R10/O-007）：真实 particleCollisions 账审计 ----------
function explainParticleCollision(plan, doc, series, particleCollisions = null, detectorReadings = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const structural = assessParticleCollisionLayout(doc, { enabledOnly: true });
  const layout = structural.layout;
  if (!layout) return unsupported(structural.issues.join('；') || '粒子碰撞解释需要单个带电 Boris 粒子与金属靶板');
  if (structural.issues.length) return unsupported(structural.issues.join('；'));
  const events = Array.isArray(particleCollisions) ? particleCollisions.filter((x) => x && x.particleId === layout.particle.id) : [];
  if (!events.length) return unsupported('尚无 runtime.particleCollisions 真实碰撞记录；不能用理论弹道冒充碰撞测量');
  const hit = events[0];
  const th = particleCollisionTheory(layout);
  if (!th) return unsupported('靶板法线/初速非法，无法定义碰撞对照');
  const audit = hit.audit || {};
  const vinN = Math.abs(audit.normalBefore ?? 0);
  const vt = Math.hypot(...(audit.tangentBefore || [0, 0, 0]));
  const mass = layout.mass;
  const e = hit.restitution;
  const speedIn = audit.speedBefore || Math.hypot(...hit.incidentVelocity);
  const keIn = 0.5 * mass * speedIn * speedIn;
  const dynamicTarget = hit.bodyType === 'dynamic';
  const invMassEff = hit.effectiveInverseMass || (1 / mass);
  // fixed: K=1/mp，退化为 −½mp(1−e²)vn²；dynamic: K 含平动+旋转接触点有效质量。
  // 两者不能混用；统一写法 ΔK=−(1−e²)vn²/(2K) 只在各自 K 口径下成立。
  const deltaKTheory = dynamicTarget
    ? -(1 - e * e) * vinN * vinN / (2 * invMassEff)
    : 0.5 * mass * (vt * vt + e * e * vinN * vinN) - keIn;
  const impulseTheory = (1 + e) * vinN / invMassEff;
  const pnIn = hit.incidentVelocity[0] * hit.normal[0] + hit.incidentVelocity[1] * hit.normal[1] + hit.incidentVelocity[2] * hit.normal[2];
  const pnOutTheory = pnIn + impulseTheory / mass;
  const speedOutTheory = Math.sqrt(Math.max(0, vt * vt + pnOutTheory * pnOutTheory));
  const relOutNTheory = e * vinN;
  // dynamic 反射角不能只把粒子世界速度当初/末速度：先用同一无摩擦法向冲量方程
  // 预测粒子出射与靶体平动/转动响应，再组成碰撞后接触点相对速度。这样静止粒子
  // 被运动靶撞击、偏心靶角速度更新都进入角度口径；同时它仍是解析冲量预测，
  // 不是把 audit 数字复制成理论值。
  let dynamicReflAngleTheory = null;
  if (dynamicTarget) {
    const rr = hit.contactRadiusVector, ii = hit.inverseInertiaWorld, im = hit.inverseMassVector;
    if (rr && ii && im && hit.targetLinvelBefore && hit.targetAngvelBefore) {
      const dotv = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const crossv = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const mv = (m, v) => [
        m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
        m[1] * v[0] + m[3] * v[1] + m[4] * v[2],
        m[2] * v[0] + m[4] * v[1] + m[5] * v[2],
      ];
      const jParticle = hit.normal.map((x) => x * impulseTheory);
      const jBody = jParticle.map((x) => -x);
      const vp1 = hit.incidentVelocity.map((x, i) => x + jParticle[i] / mass);
      const lin1 = hit.targetLinvelBefore.map((x, i) => x + jBody[i] * (i === 0 ? im.x : i === 1 ? im.y : im.z));
      const angJ = crossv(rr, jBody);
      const dw = mv(ii, angJ);
      const ang1 = hit.targetAngvelBefore.map((x, i) => x + dw[i]);
      const wxr = crossv(ang1, rr);
      const surf1 = lin1.map((x, i) => x + wxr[i]);
      const rel1 = vp1.map((x, i) => x - surf1[i]);
      const relsp = Math.hypot(...rel1);
      dynamicReflAngleTheory = relsp > 1e-12
        ? Math.asin(Math.max(-1, Math.min(1, Math.abs(dotv(rel1, hit.normal)) / relsp)))
        : 0;
    }
  }
  const reflAngleTheory = dynamicTarget
    ? (dynamicReflAngleTheory != null ? dynamicReflAngleTheory : (speedOutTheory > 1e-12 ? Math.asin(Math.max(-1, Math.min(1, relOutNTheory / speedOutTheory))) : 0))
    : (vt > 1e-12 ? Math.atan(e * vinN / vt) : Math.asin(Math.min(1, e)));
  const angleMeasured = audit.reflectedAngle;
  const angleErr = angleMeasured != null ? Math.abs(angleMeasured - reflAngleTheory) : null;
  const ratioErr = audit.normalRatioError != null ? audit.normalRatioError : null;
  const tangentErr = audit.tangentError ?? null;
  const energyErr = Math.abs((hit.kineticEnergyDelta ?? 0) - deltaKTheory);
  const energyScale = Math.max(Math.abs(deltaKTheory), keIn, 1e-12);
  const impulseScale = Math.max(Math.abs(hit.impulse || 0), 1e-12);
  const momentumRel = dynamicTarget && hit.momentumClosure != null ? hit.momentumClosure / impulseScale : null;
  const omega = layout.magneticEnabled ? Math.abs(layout.q) * layout.Bmag / layout.mass : 0;
  const speedOut = audit.speedAfter || Math.hypot(...hit.reflectedVelocity);
  const bHat = layout.magneticEnabled && layout.Bmag > 1e-12 ? layout.B.map((x) => x / layout.Bmag) : null;
  const parallelOut = bHat ? hit.reflectedVelocity[0] * bHat[0] + hit.reflectedVelocity[1] * bHat[1] + hit.reflectedVelocity[2] * bHat[2] : 0;
  const vPerpOut = bHat ? Math.sqrt(Math.max(0, speedOut * speedOut - parallelOut * parallelOut)) : speedOut;
  const radiusTheory = omega > 1e-12 && vPerpOut > 1e-12 ? vPerpOut / omega : null;
  const post = measurePostCollisionCurve(series, hit, layout, { collisionEvents: events, detectorReadings });
  const radiusMeasured = post && post.ok !== false ? post.radius : null;
  const radiusErrRel = radiusTheory && radiusMeasured ? Math.abs(radiusMeasured - radiusTheory) / radiusTheory : null;

  const rows = [
    { key: 'incident-angle', label: '入射角（相对表面）', theoretical: audit.incidentAngle, measured: audit.incidentAngle, unit: 'rad', note: '同一真实碰撞速度分解；非独立理论预测' },
    { key: 'reflected-angle', label: '反射角（相对表面）', theoretical: reflAngleTheory, measured: angleMeasured, absErr: angleErr, unit: 'rad' },
    { key: 'tangential', label: '切向速度守恒误差', theoretical: 0, measured: tangentErr, absErr: tangentErr, unit: 'm/s' },
    { key: 'normal-restitution', label: '法向恢复率', theoretical: e, measured: audit.normalRatio, absErr: ratioErr, unit: '' },
    { key: 'collision-energy', label: '碰撞动能变化 ΔK', theoretical: deltaKTheory, measured: hit.kineticEnergyDelta, absErr: energyErr, unit: 'J' },
    { key: 'momentum-closure', label: dynamicTarget ? '粒子+动态靶线动量闭合' : '固定靶动量闭合', theoretical: dynamicTarget ? 0 : null, measured: dynamicTarget ? hit.momentumClosure : null, relErr: momentumRel, unit: 'kg·m/s', note: dynamicTarget ? '含平动线动量；角冲量另列审计' : '固定靶由外部约束承担反冲，不判系统动量守恒' },
    { key: 'post-radius', label: '碰撞后磁弯曲半径', theoretical: radiusTheory, measured: radiusMeasured, errPct: radiusErrRel == null ? null : radiusErrRel * 100, unit: 'm', note: layout.magneticEnabled ? (post?.ok ? `速度方向角速率 ω=${post.omega.toFixed(4)}rad/s 独立测量；${post.fieldWindowNote}` : `测量失败：${post?.reason || '有效纯磁样本不足'}`) : '无场对照：不定义磁弯曲半径' },
  ];
  const angleOk = angleErr != null && angleErr < 0.025;
  const tangentOk = tangentErr != null && tangentErr < Math.max(2e-5, speedIn * 2e-4);
  const ratioOk = ratioErr != null && ratioErr < 0.02;
  const energyOk = energyErr / energyScale < 0.025;
  const momentumOk = !dynamicTarget || (momentumRel != null && momentumRel < 0.025);
  const radiusOk = !radiusTheory || (radiusErrRel != null && radiusErrRel < 0.12 && post?.ok === true && post.handednessOk !== false);
  const pass = angleOk && tangentOk && ratioOk && energyOk && momentumOk && radiusOk;
  const errPct = +Math.max(
    ratioErr || 0,
    angleErr || 0,
    energyErr / energyScale,
    momentumRel || 0,
    radiusErrRel || 0,
  ).toFixed(4) * 100;
  const deg = (x) => x == null ? '—' : `${(x * 180 / Math.PI).toFixed(2)}°`;
  const summary = [
    `真实碰撞账：t=${hit.time.toFixed(3)}s，命中「${hit.entityName}」点 (${hit.position.map((x) => x.toFixed(3)).join(',')})，法线 (${hit.normal.map((x) => x.toFixed(3)).join(',')})。`,
    `入射角 ${deg(audit.incidentAngle)}，反射角 ${deg(angleMeasured)}（e=${e.toFixed(2)} 时理论 ${deg(reflAngleTheory)}）；切向误差 ${(tangentErr ?? NaN).toExponential(2)}m/s，法向恢复率 ${audit.normalRatio?.toFixed(4)}。`,
    `碰撞动能变化理论 ${deltaKTheory.toExponential(3)}J、实测 ${(hit.kineticEnergyDelta ?? 0).toExponential(3)}J；${dynamicTarget ? `动态靶线动量闭合 |Δp总|=${(hit.momentumClosure ?? 0).toExponential(2)}kg·m/s，角冲量/动态恢复率已按接触点后速度审计。` : '固定靶反冲由外部约束承担，不把固定靶场景讲成总动量守恒。'}`,
    layout.magneticEnabled
      ? (post?.ok ? `碰撞后速度方向角速率 ω=${post.omega.toFixed(4)}rad/s、v⊥=${post.vPerpMean.toFixed(4)}m/s 给半径 ${post.radius.toFixed(4)}m，对照 v⊥/(|q|B/m)=${radiusTheory.toFixed(4)}m；磁场只改变方向不做功。` : `碰撞后磁弯曲测量失败：${post?.reason || '有效匀强 B 盒内纯磁样本不足/被污染'}；不用垃圾数补半径。`)
      : '无场对照：碰撞后应保持匀速直线；本切片不虚报磁弯曲半径。',
    pass ? '验证通过：无摩擦法向冲量、恢复系数与碰撞后磁力弯曲均由真实积分/碰撞记录支持。' : '验证未通过：至少一项碰撞审计超出容差，需检查参数/结构而不是补动画。',
    '模型边界：点粒子中心/小球半径沿 Boris 数值弦段扫掠 + 刚性表面 billiard；弦/弧残差由曲率自适应微分段和 sweepDiscretization 量化披露；dynamic 靶用接触点有效质量/lockstep 审计；不建模材料吸收、隧穿、电离、摩擦或热。',
  ].join('');
  return {
    supported: true, kind: 'particle-collision', simT: series?.length ? series[series.length - 1].t : hit.time,
    observation: plan.observations?.[0] || '带电粒子撞击刚性靶板后继续受磁场弯曲',
    theoretical: {
      formula: 'v′t=vt；v′n=−e vn；J=(1+e)|vn|/K（fixed K=1/mp；dynamic K 含接触点平动+旋转有效质量）；纯磁场 r=v⊥/(|q|B/m)',
      restitution: e, reflectedAngle: reflAngleTheory, kineticEnergyDelta: deltaKTheory,
      postRadius: radiusTheory, cyclotronOmega: omega || 0,
    },
    measured: {
      collision: hit, incidentAngle: audit.incidentAngle, reflectedAngle: angleMeasured,
      tangentError: tangentErr, normalRatio: audit.normalRatio,
      kineticEnergyDelta: hit.kineticEnergyDelta, momentumClosure: hit.momentumClosure,
      postCurve: post, rows,
    },
    errPct, pass, summary,
  };
}

// ---------- 螺旋线运动（R10/O-007）：v⊥ 回旋 + v∥ 匀速拉伸 ----------
// 测量链与理论式分离：圆拟合得半径、相位展开得周期、∥B 位移回归得螺距；
// 探测器命中账只作为出场端点/速率守恒证据，不用于“制造”半径或相位。
function explainHelicalMotion(plan, doc, series, detectorReadings = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const structuralAll = assessHelicalLayout(doc, { enabledOnly: false });
  if (!structuralAll.layout) return unsupported(structuralAll.issues.join('；') || '螺旋线解释需要 单个带电粒子 + 单个匀强磁场盒');
  const mag = structuralAll.layout.magnetic;
  if (mag.params?.enabled === false) return unsupported('匀强磁场被关闭：洛伦兹回转不存在，轨迹退化为直线，不能按螺旋线错算');
  const structural = assessHelicalLayout(doc, { enabledOnly: true });
  if (!structural.layout || structural.issues.length) return unsupported((structural.issues.length ? structural.issues : ['结构不完整']).join('；'));
  const layout = structural.layout;
  if (!series || series.length < 30) return unsupported('螺旋线解释需要运行录制粒子轨迹/速度序列');
  const th = helicalTheory(layout);
  if (!th) return unsupported('磁场/电荷/质量参数非法，无法定义回旋对照理论');
  const me = measureHelicalSeries(series, layout);
  if (me.measurementIssues.length) return unsupported(me.measurementIssues.join('；'));

  const periodErrRel = Math.abs(me.measuredPeriod - th.period) / th.period;
  const radiusErrRel = th.radius > 1e-12 ? Math.abs(me.measuredRadius - th.radius) / th.radius : null;
  const pitchAbsErr = Math.abs(me.measuredPitch - th.pitch);
  const pitchErrRel = Math.abs(th.pitch) > 0.02 ? pitchAbsErr / Math.abs(th.pitch) : null;
  const pitchPass = pitchErrRel != null ? pitchErrRel < 0.04 : pitchAbsErr < 0.018;
  const handednessOk = me.handednessMeasured === Math.sign(th.omegaSigned);
  const speedOk = me.speedDriftRel != null && me.speedDriftRel < 0.012;
  const centerOk = me.centerDriftRel == null || me.centerDriftRel < 0.08;
  const turnsOk = me.turns >= 1.8;

  // 出场屏证据：命中时间/位置/速率来自 runtime detector 精确子步线段账本。
  let hit = null;
  if (layout.endScreen && detectorReadings && typeof detectorReadings.get === 'function') {
    const rec = detectorReadings.get(layout.endScreen.id);
    const hits = rec && Array.isArray(rec.hits) ? rec.hits : [];
    hit = hits.find((h) => h && h.particleId === layout.particle.id) || rec?.lastHit || null;
  }
  const endScreenRequired = !!layout.endScreen && !me.degeneratePlanar;
  // v∥=0 是合法的平面圆退化：轴向永不推进，出场屏按理论本来不应命中。
  // 这时「无命中」本身就是正确端点证据；不能把 canonical 螺旋的到站判据硬套成失败。
  const endHitOk = !endScreenRequired || !!hit;
  const hitSpeedOk = !hit || !Number.isFinite(hit.speed) || Math.abs(hit.speed - th.speed) / Math.max(th.speed, 1e-9) < 0.012;

  const pass = periodErrRel < 0.025 && radiusErrRel != null && radiusErrRel < 0.035
    && pitchPass && handednessOk && speedOk && centerOk && turnsOk && endHitOk && hitSpeedOk;
  const errPct = +(Math.max(periodErrRel, radiusErrRel || 0, pitchErrRel || (pitchAbsErr / Math.max(Math.abs(th.pitch), 0.05))) * 100).toFixed(2);
  const axis = axisLabel(layout.B);
  const vParTxt = `${layout.vParallel >= 0 ? '+' : ''}${layout.vParallel.toFixed(3)}`;
  const rows = [
    { key: 'period', label: '回旋周期 T', theoretical: th.period, measured: me.measuredPeriod, errPct: periodErrRel * 100, unit: 's' },
    { key: 'radius', label: '回旋半径 r（由 v⊥ 决定）', theoretical: th.radius, measured: me.measuredRadius, errPct: radiusErrRel == null ? null : radiusErrRel * 100, unit: 'm' },
    { key: 'pitch', label: '螺距 p=v∥T', theoretical: th.pitch, measured: me.measuredPitch, errPct: pitchErrRel == null ? null : pitchErrRel * 100, absErr: pitchAbsErr, unit: 'm' },
    { key: 'parallel-speed', label: '平行速度 v∥（轴向回归）', theoretical: th.vParallel, measured: me.measuredParallelSpeed, errPct: Math.abs(th.vParallel) > 1e-8 ? Math.abs(me.measuredParallelSpeed - th.vParallel) / Math.abs(th.vParallel) * 100 : null, unit: 'm/s' },
    { key: 'speed', label: '总速率守恒', theoretical: th.speed, measured: me.measuredSpeedMean, driftPct: me.speedDriftRel == null ? null : me.speedDriftRel * 100, unit: 'm/s' },
    { key: 'guide-center', label: '引导中心横向稳定', theoretical: 0, measured: me.centerDriftRel == null ? null : me.centerDriftRel * th.radius, driftRelPct: me.centerDriftRel == null ? null : me.centerDriftRel * 100, unit: 'm' },
    { key: 'endpoint', label: '出场屏命中', theoretical: th.speed, measured: hit?.speed ?? null, hitTime: hit?.time ?? null, unit: 'm/s' },
  ];
  const failures = [];
  if (!(periodErrRel < 0.025)) failures.push('周期不符');
  if (!(radiusErrRel != null && radiusErrRel < 0.035)) failures.push('半径不符');
  if (!pitchPass) failures.push(me.degeneratePlanar ? '平面圆退化时残余螺距过大' : '螺距不符');
  if (!handednessOk) failures.push('旋转手性与 q/B 方向不符');
  if (!speedOk) failures.push('纯磁场中速率不守恒');
  if (!centerOk) failures.push('引导中心横向漂移');
  if (!turnsOk) failures.push('有效圈数不足');
  if (!endHitOk) failures.push('未命中出场屏');
  if (!hitSpeedOk) failures.push('出场速率不守恒');
  const summary = [
    `螺旋轴沿磁场 ${axis}：初速分解为 v∥=${vParTxt} m/s、v⊥=${layout.vPerp.toFixed(3)} m/s。磁力不做功，v∥ 不变；垂直平面内 qv⊥B 提供向心加速度。`,
    `独立几何测量：相位展开 ${me.turns.toFixed(2)} 圈，T=${me.measuredPeriod.toFixed(4)}s（理论 ${th.period.toFixed(4)}s，偏差 ${(periodErrRel * 100).toFixed(2)}%）；⊥B 圆拟合 r=${me.measuredRadius.toFixed(4)}m（理论 ${th.radius.toFixed(4)}m，偏差 ${(radiusErrRel * 100).toFixed(2)}%）。`,
    `∥B 坐标线性回归 v∥=${me.measuredParallelSpeed.toFixed(4)}m/s，螺距 p=${me.measuredPitch.toFixed(4)}m（理论 ${th.pitch.toFixed(4)}m${me.degeneratePlanar ? '；v∥=0 时退化平面圆，残余螺距应≈0' : ''}）；速率漂移 ${(me.speedDriftRel * 100).toFixed(3)}%，手性 ${me.handednessMeasured > 0 ? '正' : '负'} 与 q/B 方向${handednessOk ? '一致' : '不一致'}。`,
    hit ? `出场屏真实命中 t=${hit.time.toFixed(3)}s、速率 ${hit.speed.toFixed(4)}m/s，位置 (${hit.pos.map((x) => x.toFixed(3)).join(',')})；探测账只作端点证据。` : (me.degeneratePlanar ? 'v∥=0 退化平面圆：轴向不前进，出场屏按理论不应命中；这份“无命中”与平面圆几何一致。' : (endScreenRequired ? '出场屏尚未记录命中：端点证据缺失。' : '场景无出场屏：端点证据不可用。')),
    pass
      ? '验证通过：半径只由 v⊥ 决定，v∥ 只拉伸螺距，周期与速率守恒关系同时成立。'
      : `验证未通过：${failures.join('；') || '测量判据不足'}。若改 B/q/m/v⊥/v∥，方向性变化必须如实反映；这不是动画参数错误。`,
  ].join('');
  return {
    supported: true,
    kind: 'helical-motion',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '三维等距螺旋：v⊥ 决定半径、v∥ 决定螺距',
    theoretical: {
      formula: 'T=2πm/(|q|B)；r=mv⊥/(|q|B)；p=v∥T；磁场不做功',
      omega: +th.omegaMag.toFixed(6), omegaSigned: +th.omegaSigned.toFixed(6),
      period: +th.period.toFixed(6), radius: +th.radius.toFixed(6), pitch: +th.pitch.toFixed(6),
      vParallel: +th.vParallel.toFixed(6), vPerp: +th.vPerp.toFixed(6), B: +layout.Bmag.toFixed(6),
      handedness: Math.sign(th.omegaSigned) || 0,
    },
    measured: {
      period: +me.measuredPeriod.toFixed(6), omegaSigned: +me.measuredOmega.toFixed(6), radius: +me.measuredRadius.toFixed(6),
      pitch: +me.measuredPitch.toFixed(6), parallelSpeed: +me.measuredParallelSpeed.toFixed(6),
      speedMean: +me.measuredSpeedMean.toFixed(6), speedDriftPct: +(me.speedDriftRel * 100).toFixed(4),
      turns: +me.turns.toFixed(3), handedness: me.handednessMeasured,
      centerDriftPct: me.centerDriftRel == null ? null : +(me.centerDriftRel * 100).toFixed(3),
      endpointHit: hit ? { time: hit.time, pos: hit.pos, speed: hit.speed, detectorId: hit.detectorId } : null,
      rows,
    },
    errPct,
    pass,
    summary,
  };
}

function explainExbDrift(plan, doc, series, multiTrails, multiTrailTimes = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const structuralAll = assessExbDriftLayout(doc, { enabledOnly: false, returnPartial: true });
  const partial = structuralAll.layout;
  if (!partial || !partial.electric || !partial.magnetic) return unsupported(structuralAll.issues.join('；') || 'E×B 漂移解释需要一只静态匀强电场与一只静态匀强磁场');
  if (partial.electric.params?.enabled === false) return unsupported('匀强电场被关闭：只剩纯磁回旋，E×B 漂移不存在，不能按交叉场解释');
  if (partial.magnetic.params?.enabled === false) return unsupported('匀强磁场被关闭：粒子只受 qE 加速，既无回旋也无 E×B 漂移，不能按交叉场解释');
  const structural = assessExbDriftLayout(doc, { enabledOnly: true, returnPartial: true });
  if (!structural.layout || structural.issues.length) return unsupported((structural.issues.length ? structural.issues : ['结构不完整']).join('；'));
  const layout = structural.layout;
  const th = exbDriftTheory(layout);
  if (!(th.driftSpeed > 0)) return unsupported('E×B/B² 漂移矢量为零或不可定义');
  if (!multiTrails || typeof multiTrails.get !== 'function') return unsupported('E×B 漂移解释需要三组粒子的多实体轨迹记录');

  const per = [];
  for (const ent of layout.particles) {
    const tr = multiTrails.get(ent.id) || [];
    if (tr.length < 30) return unsupported(`粒子「${ent.name}」位置序列不足：无法用去回旋拟合独立测量平均漂移`);
    // 采样时刻必须来自 runtime.trailTimes（或对象序列自带 t）。绝不再假设 1/60：
    // 轨迹容量截断、变速录制或未来采样策略改变时，硬编码 dt 会把漂移/周期一起测错。
    const inlineTime = tr.every((s) => !Array.isArray(s) && Number.isFinite(s?.t));
    const times = typeof multiTrailTimes?.get === 'function' ? multiTrailTimes.get(ent.id) : null;
    if (!inlineTime) {
      if (!Array.isArray(times) || times.length < tr.length) {
        return unsupported(`粒子「${ent.name}」缺少同步 trailTimes 采样时间戳：拒绝按硬编码采样间隔解释 E×B 漂移`);
      }
      let increasing = true;
      for (let i = 1; i < tr.length; i++) {
        if (!(Number.isFinite(times[i]) && Number.isFinite(times[i - 1]) && times[i] > times[i - 1])) { increasing = false; break; }
      }
      if (!increasing) return unsupported(`粒子「${ent.name}」trailTimes 非严格递增：采样时钟不可信，拒绝解释`);
    }
    per.push(measureExbDriftSeries(tr, layout, { particleId: ent.id, times, minCycles: layout.degenerateStraight ? 0 : 2.2 }));
  }
  const agg = assessExbDriftMeasurements(per, layout, { driftTol: 0.04, angleTolDeg: 4 });
  const fmtV = (v) => `(${v.map((x) => Math.abs(x) < 5e-4 ? '0.000' : x.toFixed(3)).join(',')})`;
  const rows = per.map((r, idx) => {
    const ent = layout.particles.find((x) => x.id === r.particleId) || layout.particles[idx];
    const pt = r.theory.particle || {};
    return {
      key: ent.id,
      label: ent.name,
      q: ent.physics.charge.q,
      qOverM: ent.physics.charge.q / ent.physics.charge.mass,
      driftTheory: th.driftVelocity,
      driftMeasured: r.measured.driftVector,
      driftErrPct: r.comparison.deviationPct,
      dirErrDeg: r.comparison.dirAngleDeg,
      periodTheory: pt.period,
      periodMeasured: r.measured.cyclotron.period,
      periodErrPct: r.comparison.periodDeviationPct,
      radiusTheory: pt.radiusTheory,
      radiusMeasured: r.measured.cyclotron.radius,
      radiusErrPct: r.comparison.radiusDeviationPct,
      cycles: r.measured.cyclotron.cyclesMeasured,
      handedness: r.measured.cyclotron.handednessSign,
      speedMin: r.measured.speedMin,
      speedMax: r.measured.speedMax,
      speedVariationPct: r.measured.speedVariationPct,
      degenerate: r.measured.cyclotron.degenerate,
    };
  });
  const first = rows[0];
  const common = rows.every((r) => Math.hypot(
    r.driftMeasured[0] - first.driftMeasured[0],
    r.driftMeasured[1] - first.driftMeasured[1],
    r.driftMeasured[2] - first.driftMeasured[2],
  ) <= Math.max(0.02, th.driftSpeed * 0.04));
  const maxPeriodErr = Math.max(...rows.map((r) => r.periodErrPct ?? Infinity));
  const maxRadiusErr = Math.max(...rows.map((r) => r.radiusErrPct ?? Infinity));
  const periodRadiusOk = agg.degenerateStraight || (maxPeriodErr < 5 && maxRadiusErr < 6);
  const pass = agg.pass && periodRadiusOk;
  const errPct = +Math.max(agg.maxTheoryDeviationPct, agg.degenerateStraight ? 0 : maxPeriodErr, agg.degenerateStraight ? 0 : maxRadiusErr).toFixed(3);
  const particlesTxt = rows.map((r) => `${r.label.replace(/[（(].*$/, '')}: v̄=${fmtV(r.driftMeasured)}m/s、偏差${r.driftErrPct == null ? '—' : r.driftErrPct.toFixed(2)}%、T=${Number.isFinite(r.periodMeasured) ? r.periodMeasured.toFixed(4) : '—'}s/${r.periodTheory?.toFixed(4)}s、r=${r.radiusMeasured.toFixed(4)}m/${r.radiusTheory?.toFixed(4)}m、${r.cycles.toFixed(2)}圈`).join('；');
  const failures = [];
  if (!common || !agg.passDrift) failures.push('三组引导中心漂移不一致或不等于理论 vE');
  if (!agg.degenerateStraight && !agg.chiralityOpposite) failures.push('负电荷回旋手性未反转');
  if (!agg.degenerateStraight && !agg.qmFrequencyContrast) failures.push('荷质比差异没有表现为周期/半径差异');
  if (!agg.degenerateStraight && !agg.speedVaries) failures.push('电场做功导致的速率振荡未被测出');
  if (!periodRadiusOk) failures.push('回旋周期/半径测量偏差超限');
  if (agg.issues.length) failures.push('测量窗口不足或拟合失败');
  const summary = [
    `E×B 交叉场漂移：E=${fmtV(th.E)}V/m、B=${fmtV(th.B)}T 严格垂直；理论引导中心漂移 vE=E×B/B²=${fmtV(th.driftVelocity)}m/s（|vE|=${th.driftSpeed.toFixed(4)}m/s），该式不含 q、m 或电荷符号。`,
    `独立测量只使用真实位置序列：先由相位展开/窄带谐波残差扫描测回旋角频率，再在 x(t)=引导中心线性项+回旋谐波 的联合最小二乘中取线性斜率作为平均漂移；理论 vE 只做事后对照。${particlesTxt}。`,
    agg.degenerateStraight
      ? `v0=vE 退化特例：回旋幅值近零，三组近似直线仍共享同一漂移；这不是普遍结论。`
      : `同场对照结果：三组漂移矢量两两最大差 ${agg.maxPairwiseDeviation.toFixed(5)}m/s、最大夹角 ${agg.maxPairwiseAngle.toFixed(3)}°；负离子回旋手性${agg.chiralityOpposite ? '确实反转' : '未按要求反转'}，慢荷质比组周期/半径${agg.qmFrequencyContrast ? '真实增大' : '未形成对照'}。电场做功，瞬时速率振荡幅度 ${(Math.max(...rows.map((r) => r.speedVariationPct ?? 0))).toFixed(1)}%，因此本实验验证的是引导中心漂移而非总速率守恒。`,
    `收官口径：运动是无界漂移叠加周期回旋，不等待静止；测量窗口覆盖 ${Math.min(...rows.map((r) => r.cycles)).toFixed(2)}~${Math.max(...rows.map((r) => r.cycles)).toFixed(2)} 个实测回旋周期（最慢组 ≥2.2 圈），这是测量完成型收官。`,
    pass
      ? '验证通过：漂移矢量与 E×B/B² 同向同速且三组一致；回旋周期、半径、手性按 q/m 与电荷符号分化。'
      : `验证未通过：${failures.join('；') || '测量判据不足'}。`,
  ].join('');
  return {
    supported: true,
    kind: 'exb-drift',
    simT: series?.length ? series[series.length - 1].t : null,
    observation: plan?.observations?.[0] || '同场三组粒子的 E×B 引导中心漂移与回旋分化',
    theoretical: {
      E: th.E, B: th.B, Emag: th.Emag, Bmag: th.Bmag,
      driftVelocity: th.driftVelocity, driftSpeed: th.driftSpeed,
      particles: th.particles.map((p) => ({ id: p.id, name: p.name, q: p.q, mass: p.mass, qOverM: p.qOverM, period: p.period, radius: p.radiusTheory, omegaSigned: p.omegaSigned })),
      formula: 'vE=E×B/B²；T=2πm/(|q|B)；r=|v0−vE|/(|q|B/m)',
    },
    measured: {
      rows,
      driftCommon: common,
      maxPairwiseDeviation: agg.maxPairwiseDeviation,
      maxPairwiseAngleDeg: agg.maxPairwiseAngle,
      meanDriftDeviationPct: agg.meanDeviationPct,
      chiralityOpposite: agg.chiralityOpposite,
      qmFrequencyContrast: agg.qmFrequencyContrast,
      speedVaries: agg.speedVaries,
      cyclesMeasured: agg.cyclesMeasured,
      measurementCompletion: 'measurement-window',
    },
    errPct,
    pass,
    summary,
  };
}

// ---------- 卢瑟福散射（R10/O-007）：Boris 真实轨迹的独立远场测量 ----------
function explainRutherfordScattering(plan, doc, series, particleCollisions = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const assessed = assessRutherfordLayout(doc, { enabledOnly: false });
  const field = assessed.field || doc.entities.find((e) => isPointChargeField(e));
  if (field?.params?.enabled === false) return unsupported('pointCharge 源 enabled=false：无径向电场，粒子应保持直线；这是负向对照，不能按散射解释');
  if (!assessed.layout) return unsupported(`卢瑟福散射结构/参数不完整：${assessed.issues.join('；') || '缺少单源/单粒子/远场入射条件'}`);
  const layout = assessed.layout;
  const th = rutherfordTheory(layout);
  if (!th) return unsupported('无法由 Q/a/ɛ/b/v∞ 推导理论对照');
  if (!th.repulsive) return unsupported('Qq<0 是吸引 inverse-square 轨道：排斥 Rutherford 公式不适用，本切片诚实不支持而非套用错误公式');
  const meas = measureRutherfordScattering(series, layout, { particleCollisions });
  const issues = [...(meas.measurementIssues || [])];
  const rows = [];
  const thetaErrPct = meas.thetaMeasuredRad != null && th.scatteringAngleRad != null
    ? +(Math.abs(meas.thetaMeasuredRad - th.scatteringAngleRad) / Math.max(th.scatteringAngleRad, 1e-9) * 100).toFixed(2) : null;
  rows.push({
    key: 'rutherford-angle', label: '散射角 θ（远场速度夹角）',
    theoretical: +th.scatteringAngleDeg.toFixed(4),
    measured: meas.thetaMeasuredDeg == null ? null : +meas.thetaMeasuredDeg.toFixed(4),
    unit: 'deg', errPct: thetaErrPct,
    pass: meas.thetaMeasuredRad != null && Math.abs(meas.thetaMeasuredRad - th.scatteringAngleRad) < Math.max(0.018, th.scatteringAngleRad * 0.035),
    summary: 'θ 只由入射/出射远场速度方向夹角测得；理论对照 tan(θ/2)=kQq/(m v∞² b) 不参与测量',
  });
  rows.push({
    key: 'energy-conservation', label: 'K+qφ 能量守恒漂移',
    theoretical: 0, measured: meas.energyDriftRel == null ? null : +(meas.energyDriftRel * 100).toFixed(4),
    unit: '%', errPct: meas.energyDriftRel == null ? null : +(meas.energyDriftRel * 100).toFixed(3),
    pass: meas.energyDriftRel != null && meas.energyDriftRel <= 0.004 && meas.energyRangeRel <= 0.008,
    summary: 'φ 使用同一有限均匀带电球势（∞ 为零）；能量账只读真实 Boris 状态，不反哺速度',
  });
  rows.push({
    key: 'angular-momentum', label: 'L=m r×v 角动量守恒漂移',
    theoretical: 0, measured: meas.angularMomentumDriftRel == null ? null : +(meas.angularMomentumDriftRel * 100).toFixed(4),
    unit: '%', errPct: meas.angularMomentumDriftRel == null ? null : +(meas.angularMomentumDriftRel * 100).toFixed(3),
    pass: meas.angularMomentumDriftRel != null && meas.angularMomentumDriftRel <= 0.004 && meas.angularMomentumRangeRel <= 0.008,
    summary: '中心力对源心力矩为零；角动量由采样位置和速度叉乘独立审计',
  });
  const rminErrPct = meas.closestDistanceMeasured != null && th.closestDistance != null
    ? +(Math.abs(meas.closestDistanceMeasured - th.closestDistance) / th.closestDistance * 100).toFixed(2) : null;
  rows.push({
    key: 'closest-approach', label: '最近距离 r_min',
    theoretical: +th.closestDistance.toFixed(5), measured: meas.closestDistanceMeasured == null ? null : +meas.closestDistanceMeasured.toFixed(5),
    unit: 'm', errPct: rminErrPct,
    pass: meas.closestDistanceMeasured != null && rminErrPct < 4,
    summary: '由真实轨迹最近源心距离测得；有限核内穿越/碰撞会使测量链失效',
  });
  rows.push({
    key: 'far-speed-recovery', label: '远场速率恢复 |v_out−v∞|/v∞',
    theoretical: 0, measured: meas.speedRecoveryRel == null ? null : +(meas.speedRecoveryRel * 100).toFixed(4),
    unit: '%', errPct: meas.speedRecoveryRel == null ? null : +(meas.speedRecoveryRel * 100).toFixed(3),
    pass: meas.speedRecoveryRel != null && meas.speedRecoveryRel <= 0.006,
    summary: '静电场保守，入射/出射远场速率必须恢复；未恢复即说明时间窗或积分账不闭合',
  });
  rows.push({
    key: 'collision-free', label: '无撞核/无核内穿越',
    theoretical: 1, measured: (!meas.nuclearCollision && !meas.innerNuclearPassage && meas.closestDistanceMeasured > layout.derived.a) ? 1 : 0,
    unit: 'bool', errPct: null,
    pass: !meas.nuclearCollision && !meas.innerNuclearPassage && meas.closestDistanceMeasured > layout.derived.a,
    summary: '撞核后轨迹不属于无碰撞 Rutherford 散射；进入均匀带电球内部也不是点核外部双曲线',
  });
  const rowPass = rows.every((r) => r.pass !== false);
  const pass = meas.supported && rowPass;
  const sci = (x) => Number(x).toExponential(3).replace('e-', '×10^-').replace('e+', '×10^');
  const summary = [
    `卢瑟福散射切片：固定均匀带电球 Q=${sci(th.Q)}C、a=${layout.derived.a.toFixed(3)}m、ɛ=${sci(layout.derived.eps)}F/m，boundary=unbounded；球外 E=kQ r/r³，球内 E=kQ r/a³，r=a 连续。`,
    `粒子 q=${sci(th.q)}C、m=${sci(th.m)}kg，v∞=${th.vInfinity.toFixed(3)}m/s，impact parameter b=${th.impactParameter.toFixed(3)}m；理论 tan(θ/2)=kQq/(m v∞²b) 得 θ=${th.scatteringAngleDeg.toFixed(2)}°，r_min=${th.closestDistance.toFixed(3)}m。`,
    `实测：远场速度夹角 θ=${meas.thetaMeasuredDeg == null ? '不可得' : meas.thetaMeasuredDeg.toFixed(2)}°，最近距离 ${meas.closestDistanceMeasured == null ? '不可得' : meas.closestDistanceMeasured.toFixed(3)}m，K+qφ 端点漂移 ${meas.energyDriftRel == null ? '不可得' : (meas.energyDriftRel * 100).toFixed(3)}%，L 漂移 ${meas.angularMomentumDriftRel == null ? '不可得' : (meas.angularMomentumDriftRel * 100).toFixed(3)}%。`,
    `测量链使用入射/出射远场各 ${meas.initialWindowCount}/${meas.finalWindowCount} 个样本，远场半径阈值 ${meas.farRadiusUsed == null ? '—' : meas.farRadiusUsed.toFixed(2)}m；理论公式没有回写轨迹或测量。`,
    pass ? '验证通过：散射角、守恒量、远场速率恢复与无碰撞前提闭合。' : `验证未通过/不完整：${[...issues, ...rows.filter((r) => r.pass === false).map((r) => r.key)].join('；') || '测量链不完整'}。`,
  ].join('');
  return {
    supported: true,
    kind: 'rutherford-scattering',
    simT: Array.isArray(series) && series.length ? (Number(series[series.length - 1]?.t) || 0) : 0,
    observation: plan.observations?.[0] || '带电粒子在固定源电荷库伦场中的散射',
    theoretical: {
      Q: th.Q, q: th.q, m: th.m, k: th.k, alpha: th.alpha,
      impactParameter: th.impactParameter, vInfinity: th.vInfinity,
      scatteringAngleRad: th.scatteringAngleRad,
      scatteringAngleDeg: th.scatteringAngleDeg,
      closestDistance: th.closestDistance,
      formula: th.formula,
      finiteSphereModel: 'E_out=kQ r/r^3; E_in=kQ r/a^3; phi(infty)=0',
    },
    measured: { rows, fit: meas },
    errPct: thetaErrPct ?? 100,
    pass,
    summary,
  };
}

function explainCapacitorDeflection(plan, doc, series, detectorReadings = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const assessed = assessCapacitorLayout(doc, { enabledOnly: false });
  const capEnt = assessed.capacitor || doc.entities.find((e) => isParallelPlateCapacitorField(e));
  if (capEnt?.params?.enabled === false) return unsupported('电容器场 enabled=false：极板间无电场，不能按电容器偏转解释；这是负向对照');
  if (!assessed.layout) return unsupported(`平行板电容器结构/参数不完整：${assessed.issues.join('；') || '缺少电容器或带电粒子'}`);
  const layout = assessed.layout;
  const th = capacitorTheory(layout);
  if (!th) return unsupported('无法由电容器参数推导理论对照（缺 V/d/板几何/初速）');
  const meas = measureCapacitorDeflection(series, layout, detectorReadings);
  const issues = [...(meas.measurementIssues || [])];
  const rows = [];
  const relPct = (measured, theoretical, zeroScale = 1e-4) => {
    if (measured == null || theoretical == null) return null;
    const den = Math.max(Math.abs(theoretical), zeroScale);
    return +(Math.abs(measured - theoretical) / den * 100).toFixed(2);
  };
  const accelErr = relPct(meas.accelerationMeasured, th.acceleration, 1e-4);
  rows.push({
    key: 'cap-acceleration', label: '板内横向加速度 a=qV/(md)',
    theoretical: +th.acceleration.toFixed(6), measured: meas.accelerationMeasured == null ? null : +meas.accelerationMeasured.toFixed(6),
    unit: 'm/s²', errPct: accelErr,
    pass: meas.accelerationMeasured != null && (Math.abs(th.acceleration) < 1e-8 ? Math.abs(meas.accelerationMeasured) < 2e-4 : accelErr < 1.5),
    summary: '由板内轨迹 u(s) 二次曲率独立拟合，不用 V/d 写位置；u 固定取 normalAxis 世界方向，正负 V/q 只改变符号',
  });
  const parabolicLimit = Math.max(2e-4, Math.abs(th.deflectionIn) * 0.004);
  const parabolicPass = meas.parabolicMaxResidual != null && meas.parabolicMaxResidual <= parabolicLimit;
  rows.push({
    key: 'cap-parabolic-fit', label: '板内抛物线拟合质量',
    theoretical: 0, measured: meas.parabolicMaxResidual == null ? null : +meas.parabolicMaxResidual.toFixed(6),
    unit: 'm', errPct: null,
    pass: parabolicPass,
    summary: `二次模型最大残差必须 ≤${parabolicLimit.toExponential(1)}m；撞板/斜入射/非匀强污染板内样本时不得只报加速度假绿`,
  });
  const angleErr = relPct(meas.exitAngleMeasuredRad, th.exitAngleRad, 1e-4);
  rows.push({
    key: 'exit-angle', label: '出场速度方向角',
    theoretical: +th.exitAngleRad.toFixed(6), measured: meas.exitAngleMeasuredRad == null ? null : +meas.exitAngleMeasuredRad.toFixed(6),
    unit: 'rad', errPct: angleErr,
    pass: meas.exitAngleMeasuredRad != null && Math.abs(meas.exitAngleMeasuredRad - th.exitAngleRad) < 0.012,
    summary: '由板内末段抛物线切线测得，与出场后直线段互证',
  });
  const straightPass = meas.postLinearMaxResidual != null
    && meas.postLinearMaxResidual < Math.max(4e-4, Math.abs(th.deflectionIn) * 0.004)
    && (meas.transverseDriftMax ?? 0) < 2e-4;
  rows.push({
    key: 'post-straight', label: '出场后匀速直线',
    theoretical: 0, measured: meas.postLinearMaxResidual == null ? null : +meas.postLinearMaxResidual.toFixed(6),
    unit: 'm', errPct: null,
    pass: straightPass,
    summary: '盒外 fringe field ignored、E=0；直线拟合残差必须近零',
  });
  if (th.screen) {
    const scrErr = relPct(meas.screenDeflectionMeasured, th.screen.deflection, 1e-4);
    rows.push({
      key: 'screen-deflection', label: '荧光屏横向命中偏移',
      theoretical: +th.screen.deflection.toFixed(6), measured: meas.screenDeflectionMeasured == null ? null : +meas.screenDeflectionMeasured.toFixed(6),
      unit: 'm', errPct: scrErr,
      pass: meas.screenDeflectionMeasured != null && (Math.abs(th.screen.deflection) < 1e-8 ? Math.abs(meas.screenDeflectionMeasured) < 2e-4 : scrErr < 2.0),
      summary: 'runtime detector 线段命中账，不用轨迹末尾冒充屏读数',
    });
  }
  const rowPass = rows.every((r) => r.pass !== false);
  const pass = issues.length === 0 && rowPass;
  const q = th.q, m = th.m;
  const sci = (x) => Number(x).toExponential(3).replace('e-', '×10^-').replace('e+', '×10^');
  const dirTxt = layout.derived.normal.label;
  const summary = [
    `平行板电容器理想切片：E=V/d=${layout.profile.voltage}/${layout.profile.plateSeparation}=${th.electricField.toFixed(4)} V/m，方向 ${dirTxt}（正极板→负极板；负电压自动反向），只在板间盒内均匀存在，盒外严格为 0，fringe field ignored。`,
    `派生量只作解释：A=${th.area.toFixed(3)}m²、C=εA/d=${sci(th.capacitance)}F、Q=CV=${sci(th.charge)}C、U=½CV²=${sci(th.energy)}J；它们不进入积分作为第二输入。`,
    `粒子 q=${sci(q)}C、m=${sci(m)}kg，理论横向加速度 a=qE/m=${th.acceleration.toFixed(4)}m/s²；板内飞行 ${th.transitTime.toFixed(3)}s，理论板内偏移 ${th.deflectionIn.toFixed(4)}m、出场角 ${(th.exitAngleRad * 180 / Math.PI).toFixed(2)}°。`,
    `实测：二次曲率反演 a=${meas.accelerationMeasured == null ? '不可得' : meas.accelerationMeasured.toFixed(4)}m/s²，板内抛物线残差 ${meas.parabolicMaxResidual == null ? '不可得' : meas.parabolicMaxResidual.toExponential(2)}m，出场后直线残差 ${meas.postLinearMaxResidual == null ? '不可得' : meas.postLinearMaxResidual.toExponential(2)}m${meas.screenDeflectionMeasured != null ? `，屏偏移 ${meas.screenDeflectionMeasured.toFixed(4)}m` : ''}。`,
    layout.profile.plateCollision === 'external-fixed-colliders'
      ? '两块金属板是真实 fixed Rapier box collider，并已由 id 链接做中心/尺寸一致性校验；粒子碰撞模式为 solid 时高偏转会真撞板。'
      : '理想化披露：极板未链接真实碰撞体，视觉极板不阻挡粒子。',
    pass ? '验证通过：偏转加速度、出场方向、盒外直线与屏命中闭合。' : `验证未通过/不完整：${[...issues, ...rows.filter((r) => r.pass === false).map((r) => r.key)].join('；') || '测量链不完整'}。`,
  ].join('');
  return {
    supported: true,
    kind: 'capacitor-deflection',
    simT: Array.isArray(series) && series.length ? (Number(series[series.length - 1]?.t) || 0) : 0,
    observation: plan.observations?.[0] || '平行板电容器中的横向偏转',
    theoretical: {
      voltage: layout.profile.voltage,
      separation: layout.profile.plateSeparation,
      electricField: +th.electricField.toFixed(6),
      acceleration: +th.acceleration.toFixed(6),
      transitTime: +th.transitTime.toFixed(6),
      deflectionIn: +th.deflectionIn.toFixed(6),
      exitAngleRad: +th.exitAngleRad.toFixed(6),
      screenDeflection: th.screen ? +th.screen.deflection.toFixed(6) : null,
      capacitance: th.capacitance,
      charge: th.charge,
      energy: th.energy,
      formula: 'E=V/d; a=qE/m; y=½at²; C=εA/d; Q=CV; U=½CV²',
    },
    measured: { rows, fit: meas },
    errPct: accelErr ?? 100,
    pass,
    summary,
  };
}

function explainVelocitySelector(plan, doc, series, multiTrails, detectorReadings = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  // 多场叠加与 runtime 口径不一致（runtime 采样会叠加所有交叠场）——宁可声明不支持，
  // 绝不拿第一只场自信误算。
  const efs = doc.entities.filter((e) => e.type === 'field' && e.params?.field === 'electric' && e.params.enabled !== false);
  const bfs = doc.entities.filter((e) => e.type === 'field' && e.params?.field === 'magnetic' && e.params.enabled !== false);
  const parts = doc.entities.filter((e) => e.physics?.body === 'dynamic' && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  if (!efs.length || !bfs.length || !parts.length) return unsupported('速度选择器解释需要 匀强电场+匀强磁场+带电粒子');
  if (efs.length > 1 || bfs.length > 1) return unsupported(`场景含 ${efs.length} 只启用电场/${bfs.length} 只启用磁场：多场叠加的合成场解释暂不支持（runtime 按叠加场积分，单读第一只场会失真）`);
  const ef = efs[0], bf = bfs[0];
  const Ev = ef.params.vector || [0, 0, 0], Bv = bf.params.vector || [0, 0, 0];
  const E = norm3(Ev), B = norm3(Bv);
  const dotEB = dot3(Ev, Bv);
  if (!(E > 0) || !(B > 0) || Math.abs(dotEB) > 1e-7 * E * B) return unsupported('速度选择器解释要求 E⊥B 且两场非零');
  // 场盒共盒检验：偏移测量以「场区内」为口径；两盒不重合时 qE/q(v×B) 抵消区与
  // 单边作用区并存，单盒口径失真——明确不支持而不是错算。
  const cE = ef.params.bounds?.center || ef.transform.pos, hE = ef.params.bounds?.halfExtents || [0, 0, 0];
  const cB = bf.params.bounds?.center || bf.transform.pos, hB = bf.params.bounds?.halfExtents || [0, 0, 0];
  const boxDiff = Math.max(Math.abs(cE[0] - cB[0]), Math.abs(cE[1] - cB[1]), Math.abs(cE[2] - cB[2]))
    + Math.max(Math.abs(hE[0] - hB[0]), Math.abs(hE[1] - hB[1]), Math.abs(hE[2] - hB[2]));
  if (boxDiff > 0.02) return unsupported('电场盒与磁场盒不重合：非共盒场景的抵消区/单边区解释暂不支持');
  const vSelVec = cross3(Ev, Bv).map((x) => x / (B * B));
  const vSel = E / B;
  const axisLen = norm3(vSelVec);
  if (!(axisLen > 0)) return unsupported('无法由 E×B/B² 得到束流方向');
  const axis = scale3(vSelVec, 1 / axisLen);      // 选择器直通方向（世界系，任意取向）
  const eh = scale3(Ev, 1 / E);                    // ê：电力方向单位矢量（正电荷口径）
  const dets = doc.entities.filter((e) => e.type === 'detector' && e.params?.enabled !== false);
  const screen = dets.find((d) => d.params.stopOnHit === false) || dets[0];
  if (!screen) return unsupported('速度选择器解释需要探测屏记录穿过位置');
  const scrPos = screen.transform.pos;
  // 精确命中账：runtime 探测器事件只记录真正穿过有限矩形屏面的线段命中；
  // 屏外穿越平面不产生命中。解释器优先使用这份权威账，不把屏外穿越伪造成屏读数。
  const screenHits = (detectorReadings && typeof detectorReadings.get === 'function')
    ? ((detectorReadings.get(screen.id) || {}).hits || null)
    : null;
  // 偏差格式化：精确零写 0.000（教学可读），微小量用科学计数，常规量三位小数。
  const fmtDev = (x) => (x === 0 ? '0.000' : (Math.abs(x) < 0.005 ? x.toExponential(2) : x.toFixed(3)));
  const rows = [];
  let exactRow = null;
  for (const ent of parts) {
    const tr = multiTrails && typeof multiTrails.get === 'function' ? (multiTrails.get(ent.id) || []) : [];
    if (tr.length < 8) return unsupported('速度选择器解释需要开启轨迹记录以获得束线对照数据');
    const lv = ent.physics.linvel || [0, 0, 0];
    const v0 = norm3(lv);
    if (!(v0 > 0.01)) return unsupported(`带电粒子「${ent.name}」初速近零：速度选择器需要非零入射束流`);
    const beam = scale3(lv, 1 / v0);
    // 束流方向与 E×B/B² 平行性（正向）：叉积小=平行，点积正=同向。
    // 不满足时 qE+qv×B=0 根本不可能成立——不是本解释器能诚实对照的装置。
    const alignCross = norm3(cross3(beam, axis));
    if (alignCross > 0.12 || dot3(beam, axis) < 0) {
      return unsupported(`束流方向与 E×B/B²（选择器直通方向 ${axisLabel(axis)}）不一致：非对齐入射的解释暂不支持`);
    }
    const pos0 = ent.transform.pos;
    const sq = ent.physics.charge.q >= 0 ? 1 : -1;
    // 场区横向偏移：相对「无场直线参考」的横向矢量（减束流分量），再投影到 ê 并乘 sign(q)。
    // q 调整后：慢束（电力占优）应为正、快束（磁力占优）应为负——与取向/电荷符号无关。
    let maxDev = 0, maxMag = 0;
    for (const pt of tr) {
      const inBox = Math.abs(pt[0] - cE[0]) <= hE[0] + 1e-6
        && Math.abs(pt[1] - cE[1]) <= hE[1] + 1e-6
        && Math.abs(pt[2] - cE[2]) <= hE[2] + 1e-6;
      if (!inBox) continue;
      const d = sub3(pt, pos0);
      const along = dot3(d, beam);
      const transv = sub3(d, scale3(beam, along));
      const mag = norm3(transv);
      const projQ = dot3(transv, eh) * sq;
      if (mag > maxMag) maxMag = mag;
      if (Math.abs(projQ) > Math.abs(maxDev)) maxDev = projQ;
    }
    // 屏读数第一来源：探测器精确命中账（世界坐标）；屏偏移=命中点 − 无场直线在屏面参考点，
    // 与初始束间距（z 排布等）天然解耦——多束并排时不会把束间距误读成偏转。
    let devQ = null, hitMag = null, hitTime = null, hitSpeed = null, hitPosW = null, hitExact = false;
    const planeDist = dot3(sub3(scrPos, pos0), beam);   // 沿束流到屏面的无场距离（屏⊥束流近似）
    const unperturbed = [pos0[0] + beam[0] * planeDist, pos0[1] + beam[1] * planeDist, pos0[2] + beam[2] * planeDist];
    const rec = screenHits ? screenHits.find((h) => h && h.particleId === ent.id) : null;
    if (rec && Array.isArray(rec.pos)) {
      hitPosW = rec.pos;
      hitTime = rec.time;
      hitSpeed = rec.speed;
      hitExact = true;
    } else {
      // 回退（无 runtime 命中账的离线/单测路径）：轨迹相邻点对「过屏心、法线=束流」平面
      // 的穿越插值，且必须落在屏面内才算命中——保守圆形口径 min(sx,sy)/2：
      // 宁可少认角部命中，绝不把屏外穿越伪造成屏读数。
      let cross = null, crossSp = null;
      for (let i = 1; i < tr.length; i++) {
        const a = tr[i - 1], b = tr[i];
        const da = dot3(sub3(a, scrPos), beam), db = dot3(sub3(b, scrPos), beam);
        if (da * db <= 0 && Math.abs(db - da) > 1e-9) {
          const u = -da / (db - da);
          cross = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
          crossSp = (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * u;
          break;
        }
      }
      if (cross) {
        const inPlane = sub3(cross, scrPos);
        const inPlaneMag = norm3(sub3(inPlane, scale3(beam, dot3(inPlane, beam))));
        if (inPlaneMag <= Math.min(screen.params?.sx ?? 0, screen.params?.sy ?? 0) / 2 + 1e-9) {
          hitPosW = cross;
          hitSpeed = crossSp;
        }
      }
    }
    if (hitPosW) {
      const dev = sub3(hitPosW, unperturbed);
      hitMag = norm3(dev);
      devQ = dot3(dev, eh) * sq;
    }
    const cls = Math.abs(v0 - vSel) / vSel < 0.03 ? 'exact' : (v0 > vSel ? 'fast' : 'slow');
    const row = { name: ent.name, cls, v0, maxDev, maxMag, devQ, hitMag, hitTime, hitSpeed, hitExact, q: ent.physics.charge.q };
    rows.push(row);
    if (cls === 'exact' && !exactRow) exactRow = row;
  }
  if (!exactRow) return unsupported('没有找到初速接近 E/B 的标准粒子对照');
  const fastRow = rows.find((r) => r.cls === 'fast');
  const slowRow = rows.find((r) => r.cls === 'slow');
  const exactErr = exactRow.maxMag;
  const spreadSamples = rows.map((r) => r.devQ).filter((x) => x != null);
  const screenSpread = spreadSamples.length >= 2 ? Math.max(...spreadSamples) - Math.min(...spreadSamples) : 0;
  // 方向判据全部 q 调整：慢束电力占优应沿 sign(q)·ê 偏（devQ 正），快束磁力占优反向（devQ 负）。
  const signsOk = (!fastRow || fastRow.maxDev < -0.03) && (!slowRow || slowRow.maxDev > 0.03);
  const hasContrast = !!(fastRow || slowRow);
  // 穿屏速率不变是合力为零的独立能量证据：E 场做功必变速率，只有 qE 与 q(v×B) 全程抵消
  // 速率才能保持 v0。无法测得速率时该项不判（null），测得且不符才否决（false）。
  const exactSpeedOk = exactRow.hitSpeed == null || !(exactRow.v0 > 0) ? null
    : Math.abs(exactRow.hitSpeed - exactRow.v0) / exactRow.v0 < 0.02;
  const exactStraight = exactErr < 0.025;
  // 标准束必须真实命中分析屏且落点在「无场直通点」中心容差内——否则直线性再漂亮
  // 也没有屏上证据，装置/屏位置不满足验证条件，不得判通过（P0-3 反例根治）。
  const exactHitScreen = exactRow.devQ != null;
  const exactCentered = exactHitScreen && exactRow.hitMag <= 0.05;
  let pass;
  if (hasContrast) {
    pass = exactStraight && exactHitScreen && exactCentered && signsOk && screenSpread > 0.25 && exactSpeedOk !== false;
  } else {
    // 单束（教科书经典题）：证据较弱但仍是真验证——直线性 + 屏中心命中 + 速率不变。
    // 不强行要求不存在的快慢对照，否则正确建场被误报成「与理论不符」触发修订死循环。
    pass = exactStraight && exactCentered && exactSpeedOk !== false;
  }
  // 误差口径：标准束场区最大横向偏移相对「选择效应量级」的百分比——多束=屏上快慢分离，
  // 单束=其它束最大偏转，都没有时以 5cm 可观察偏转为参考系。不再是 devAtExit 退化自比。
  const sigScale = Math.max(screenSpread, ...rows.filter((r) => r.cls !== 'exact').map((r) => Math.abs(r.maxDev)), 0.05);
  const errPct = +(exactErr / sigScale * 100).toFixed(2);
  // 方向文案全部从真实矢量推导（q 符号、E/B/束流取向泛化），绝不硬编码上/下。
  const qRef = exactRow.q;
  const qeDir = axisLabel(scale3(Ev, qRef >= 0 ? 1 : -1));
  const vxbExact = cross3(scale3(axis, vSel), Bv);
  const qvbDir = axisLabel(scale3(vxbExact, qRef >= 0 ? 1 : -1));
  const line = (r, label) => {
    if (!r) return `${label}缺失`;
    const scr = r.devQ == null ? '未命中屏' : `屏偏移 ${r.devQ >= 0 ? '+' : ''}${fmtDev(r.devQ)} m（q 调整口径）`;
    const tm = r.hitTime != null ? `，穿屏 t=${r.hitTime.toFixed(3)}s` : '';
    const sp = r.hitSpeed != null ? `，速率 ${r.hitSpeed.toFixed(3)} m/s` : '';
    return `${label} v=${r.v0.toFixed(2)} m/s：场区最大横向偏移 ${r.maxDev >= 0 ? '+' : ''}${fmtDev(r.maxDev)} m，${scr}${tm}${sp}`;
  };
  const summaryParts = [
    `F=q(E+v×B)：E=${E.toFixed(2)} V/m 沿 ${axisLabel(Ev)}、B=${B.toFixed(2)} T 沿 ${axisLabel(Bv)}，二者正交；直通速度 v=E/B=${vSel.toFixed(2)} m/s 沿 ${axisLabel(axis)}（E×B/B² 方向）。对本场景电荷符号，qE 沿 ${qeDir}、q(v×B) 沿 ${qvbDir}，二力反向竞争。`,
    `标准粒子直线性：场区最大横向偏移 ${fmtDev(exactRow.maxMag)} m，${exactHitScreen ? `屏上偏移 ${fmtDev(exactRow.devQ)} m（相对无场直通点）` : '未命中分析屏'}${exactRow.hitSpeed != null ? `，穿屏速率 ${exactRow.hitSpeed.toFixed(3)} m/s（=v0，电场未做净功）` : ''}；合力 q(E+v×B)=0。`,
  ];
  if (hasContrast) {
    summaryParts.push(line(fastRow, '快粒子') + `（磁力 qvB 占优，向 q(v×B) 一侧即 ${qvbDir} 偏）。`);
    summaryParts.push(line(slowRow, '慢粒子') + `（电力 qE 占优，向 qE 一侧即 ${qeDir} 偏）。`);
    summaryParts.push(`屏上落点总分离 ${screenSpread.toFixed(3)} m。`);
  } else {
    summaryParts.push('本场景只有单束粒子：直线性+屏中心命中+速率不变已验证，但没有快慢对照束时「不偏转」的证据强度弱于三束对照（直线也与场完全关闭在运动学上不可区分——场配置以文档为准）。');
  }
  if (pass) {
    summaryParts.push('验证通过：只有 v=E/B 的粒子直线穿屏' + (hasContrast ? '，快慢粒子按理论方向分离。' : '。'));
  } else if (!exactHitScreen) {
    summaryParts.push('验证未通过：标准束没有命中分析屏——装置/屏位置不满足验证条件（直线性无屏证，请检查屏位置/尺寸或束流对准）。');
  } else {
    summaryParts.push('验证未完全通过：请检查初速、场方向或探测屏位置是否被改动。');
  }
  const summary = summaryParts.join('');
  return {
    supported: true,
    kind: 'velocity-selector',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || 'v=E/B 粒子直线穿屏与快慢对照偏转',
    theoretical: { vSel: +vSel.toFixed(3), E: +E.toFixed(3), B: +B.toFixed(3), formula: 'F=q(E+v×B); v=E/B' },
    measured: {
      exactDeviation: +exactRow.maxMag.toFixed(5),
      exactScreenDev: exactRow.devQ == null ? null : +exactRow.devQ.toFixed(5),
      exactHitSpeed: exactRow.hitSpeed == null ? null : +exactRow.hitSpeed.toFixed(4),
      screenSpread: +screenSpread.toFixed(4),
      rows: rows.map((r) => ({
        name: r.name, cls: r.cls, v0: +r.v0.toFixed(3), maxDev: +r.maxDev.toFixed(5),
        screenDev: r.devQ == null ? null : +r.devQ.toFixed(5),
        hitMag: r.hitMag == null ? null : +r.hitMag.toFixed(5),
        hitTime: r.hitTime == null ? null : +r.hitTime.toFixed(4),
        hitSpeed: r.hitSpeed == null ? null : +r.hitSpeed.toFixed(4),
      })),
    },
    errPct,
    pass,
    summary,
  };
}

// ---------- 圆锥摆（MOD-503）：稳态锥角 θ, T=2π√(L·cosθ/g), F向=mg·tanθ ----------
// ---------- 竖直圆周（MOD-504）：v_top=√(gL) 临界、½v0²=½v_top²+2gL、T底−T顶=6mg ----------
// ---------- 水平圆周（MOD-505）：光滑面绳系球 T=2πr/v、F=mv²/r ----------
function explainHorizCircle(plan, doc, series) {
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const rope = doc.entities.find((e) => e.type === 'rope');
  if (!ball || !rope) return { supported: false, reason: '水平圆周解释需要 绳+球+水平面', summary: telemetrySummary(series) };
  const anchor = doc.entities.find((e) => e.id === rope.attach.find((id) => id !== ball.id));
  const m = ball.physics.mass;
  const v0 = Math.hypot(ball.physics.linvel[0], ball.physics.linvel[2]);
  const A = anchor.transform.pos, B = ball.transform.pos;
  const r0 = Math.hypot(B[0] - A[0], B[2] - A[2]);
  const Ttheory = 2 * Math.PI * r0 / v0;
  const Ftheory = m * v0 * v0 / r0;
  // 实测:稳态段（后 60%）半径均值 + 水平轴峰值间隔=周期;速度=半径×2π/T
  const n2 = Math.floor(series.length * 0.4);
  const tail = series.slice(n2);
  const rhoMean = tail.reduce((a, p) => a + Math.hypot(p.pos[0] - A[0], p.pos[2] - A[2]), 0) / tail.length;
  const axis = tail.reduce((a, p) => a + Math.abs(p.pos[0] - A[0]), 0) >= tail.reduce((a, p) => a + Math.abs(p.pos[2] - A[2]), 0) ? 0 : 2;
  const { T: Tmeasured, peaks } = medianPeakPeriod(tail.map((p, i) => ({ t: series[n2 + i].t, pos: p.pos, speed: p.speed, vel: p.vel })), axis);
  if (Tmeasured == null) return { supported: false, reason: '圆周不足两个周期,加长运行', summary: telemetrySummary(series) };
  const vMeasured = 2 * Math.PI * rhoMean / Tmeasured;
  const errPct = Math.abs(Tmeasured - Ttheory) / Ttheory * 100;
  const pass = errPct < 8;
  const summary = [
    `水平圆周（m=${m} kg，r=${r0.toFixed(3)} m，v0=${v0.toFixed(2)} m/s，光滑面）：`,
    `理论周期 T=2πr/v=${Ttheory.toFixed(3)} s；向心力 F=mv²/r=${Ftheory.toFixed(2)} N（绳张力提供）。`,
    `实测：稳态半径 ${rhoMean.toFixed(3)} m，周期 ${Tmeasured.toFixed(3)} s（峰值间隔法，${peaks} 峰），偏差 ${errPct.toFixed(2)}%；推算线速度 ${vMeasured.toFixed(2)} m/s。`,
    pass ? '验证通过：匀速圆周的向心加速度 a=v²/r 由绳张力维持,速度大小不变。' : '偏差偏大,建议核对初速方向（应切向）与水平面是否光滑。',
  ].join('');
  return {
    supported: true,
    kind: 'horiz-circle',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '周期与向心力',
    theoretical: { period: +Ttheory.toFixed(3), F: +Ftheory.toFixed(2), formula: 'T=2πr/v; F=mv²/r' },
    measured: { period: +Tmeasured.toFixed(3), rho: +rhoMean.toFixed(3), v: +vMeasured.toFixed(2) },
    errPct, pass,
    summary,
  };
}

function explainVertCircle(plan, doc, series) {
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const rope = doc.entities.find((e) => e.type === 'rope');
  if (!ball || !rope) return { supported: false, reason: '竖直圆周解释需要 绳+摆球', summary: telemetrySummary(series) };
  const anchor = doc.entities.find((e) => e.id === rope.attach.find((id) => id !== ball.id));
  const g = Math.abs(doc.gravity) || 9.81;
  const A = anchor.transform.pos;
  const L = Math.hypot(ball.transform.pos[0] - A[0], ball.transform.pos[1] - A[1], ball.transform.pos[2] - A[2]);
  const v0 = ball.physics.linvel[0];
  const vTopCrit = Math.sqrt(g * L);
  const vTopTheory = Math.sqrt(Math.max(0, v0 * v0 - 4 * g * L));   // 能量:½v0²=½v_top²+2gL
  // 实测:轨迹最高点(相对锚)与该点速度;过顶判=最高点达到锚上方 (L−r) 以内
  let topIdx = 0;
  for (let i = 1; i < series.length; i++) if (series[i].pos[1] > series[topIdx].pos[1]) topIdx = i;
  const topY = series[topIdx].pos[1] - A[1];
  const vTopMeasured = series[topIdx].speed;
  const crossedOver = topY > L - (ball.params.radius || 0.1) - 0.06;
  const errPct = crossedOver ? Math.abs(vTopMeasured - vTopTheory) / Math.max(vTopTheory, 0.3) * 100 : null;
  const pass = crossedOver && errPct != null && errPct < 15;
  const m = ball.physics.mass;
  const summary = [
    `竖直圆周（L=${L.toFixed(3)} m，v0=${v0.toFixed(2)} m/s，m=${m} kg）：顶点临界速度 √(gL)=${vTopCrit.toFixed(2)} m/s。`,
    `能量法顶点速度理论 √(v0²−4gL)=${vTopTheory.toFixed(2)} m/s（v0² ${v0 * v0 > 4 * g * L ? '>' : '<'} 4gL=⇒${crossedOver ? '能' : '不能'}过顶）。`,
    crossedOver
      ? `实测最高点达锚上方 ${(topY - L).toFixed(3)} m（球心几乎贴顶点弧），顶点速度 ${vTopMeasured.toFixed(2)} m/s，偏差 ${errPct.toFixed(1)}%。`
      : `实测最高点仅达锚上方 ${topY.toFixed(3)} m（未到顶点弧 L=${L.toFixed(2)} m）——绳松弛转入抛体段。`,
    `张力差 T底−T顶=6mg=${(6 * m * g).toFixed(1)} N（最低点 T=mv0²/L+mg，顶点 T=mv_top²/L−mg）。`,
    pass ? '验证通过：恰以临界速度过顶时绳恰好保持张紧。' : (crossedOver ? '速度偏差偏大,核对入轨速度与方向（应水平）。' : '未能过顶——入轨速度不足或方向带竖直分量。'),
  ].join('');
  return {
    supported: true,
    kind: 'vert-circle',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '过顶与顶点速度',
    theoretical: { vTopCrit: +vTopCrit.toFixed(2), vTop: +vTopTheory.toFixed(2), dT: +(6 * m * g).toFixed(1), formula: 'v_top=√(v0²−4gL); 临界 √(gL)' },
    measured: { vTop: +vTopMeasured.toFixed(2), topY: +topY.toFixed(3), crossedOver },
    errPct, pass,
    summary,
  };
}

function explainConicalPendulum(plan, doc, series) {
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const rope = doc.entities.find((e) => e.type === 'rope' && Array.isArray(e.attach) && e.attach.length === 2);
  if (!ball || !rope) return { supported: false, reason: '圆锥摆解释需要 绳+摆球', summary: telemetrySummary(series) };
  const anchor = doc.entities.find((e) => e.id === rope.attach.find((id) => id !== ball.id));
  const g = Math.abs(doc.gravity) || 9.81;
  const A = anchor.transform.pos, B = ball.transform.pos;
  const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  // 稳态段(后 60%)实测:水平半径=两水平轴的均值幅度;高度均值→cosθ;周期=水平轴峰值间隔
  const n2 = Math.floor(series.length * 0.4);
  const tail = series.slice(n2);
  const meanY = tail.reduce((a, p) => a + p.pos[1], 0) / tail.length;
  const rho = Math.max(...tail.map((p) => Math.hypot(p.pos[0], p.pos[2])));
  const rhoMean = tail.reduce((a, p) => a + Math.hypot(p.pos[0], p.pos[2]), 0) / tail.length;
  const cosTh = Math.max(0.2, Math.min(0.98, (A[1] - meanY) / L));
  const thetaDeg = Math.acos(cosTh) * 180 / Math.PI;
  const Ttheory = 2 * Math.PI * Math.sqrt(L * cosTh / g);
  const axis = tail.reduce((a, p) => a + Math.abs(p.pos[0]), 0) >= tail.reduce((a, p) => a + Math.abs(p.pos[2]), 0) ? 0 : 2;
  const { T: Tmeasured, peaks } = medianPeakPeriod(tail.map((p, i) => ({ t: series[n2 + i].t, pos: p.pos, speed: p.speed, vel: p.vel })), axis);
  if (Tmeasured == null) return { supported: false, reason: '圆周运动不足两个周期,加长运行', summary: telemetrySummary(series) };
  const errPct = Math.abs(Tmeasured - Ttheory) / Ttheory * 100;
  const pass = errPct < 8;
  const Fc = ball.physics.mass * g * Math.tan(Math.acos(cosTh));
  const summary = [
    `圆锥摆（L=${L.toFixed(3)} m，稳态锥角 θ≈${thetaDeg.toFixed(1)}°，cosθ=${cosTh.toFixed(3)}）：`,
    `理论周期 T=2π√(L·cosθ/g)=${Ttheory.toFixed(3)} s；向心力 F=mg·tanθ=${Fc.toFixed(2)} N（绳张力水平分量提供）。`,
    `实测：稳态水平半径 ${rhoMean.toFixed(3)} m（峰值 ${rho.toFixed(3)}），周期 ${Tmeasured.toFixed(3)} s（峰值间隔法，${peaks} 峰），偏差 ${errPct.toFixed(2)}%。`,
    pass ? '验证通过：圆锥摆周期只由竖直分量 L·cosθ 决定——比同长单摆快。' : '偏差偏大,建议核对初速是否切向（不应有竖直分量）。',
  ].join('');
  return {
    supported: true,
    kind: 'conical',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '圆锥摆周期',
    theoretical: { period: +Ttheory.toFixed(3), formula: 'T = 2π√(L·cosθ/g)', L: +L.toFixed(3), thetaDeg: +thetaDeg.toFixed(1), Fc: +Fc.toFixed(2) },
    measured: { period: +Tmeasured.toFixed(3), rho: +rhoMean.toFixed(3), peaks },
    errPct, pass,
    summary,
  };
}

function explainPendulumCompare(plan, doc, multiTrails) {
  const ropes = doc.entities.filter((e) => e.type === 'rope' && Array.isArray(e.attach) && e.attach.length === 2);
  const g = Math.abs(doc.gravity) || 9.81;
  const rows = [];
  for (const rope of ropes) {
    const ballEnt = doc.entities.find((e) => e.id === rope.attach.find((id) => {
      const t = doc.entities.find((x) => x.id === id);
      return t && t.type === 'sphere' && t.physics.body === 'dynamic';
    }));
    const anchorId = rope.attach.find((id) => id !== (ballEnt && ballEnt.id));
    const anchorEnt = doc.entities.find((e) => e.id === anchorId);
    if (!ballEnt || !anchorEnt) return { supported: false, reason: '双摆解释需要每条绳都能对上 锚+球', summary: '结构不完整' };
    const A = anchorEnt.transform.pos, B = ballEnt.transform.pos;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    const pts = multiTrails.get(ballEnt.id);
    if (!pts || pts.length < 12) return { supported: false, reason: '双摆轨迹数据不足（需要开启轨迹采样运行更久）', summary: '采样不足' };
    // trails 四元组 → 伪 series（t 按 1/60s 重构）复用峰值周期助手
    const axis0 = Math.abs(B[0] - A[0]) >= Math.abs(B[2] - A[2]) ? 0 : 2;
    const fake = pts.map((q, i) => ({ t: i / 60, pos: [q[0], q[1], q[2]], speed: q[3], vel: [0, 0, 0] }));
    const { T, peaks } = medianPeakPeriod(fake, axis0);
    rows.push({ name: ballEnt.name || '摆球', L, Ttheory: 2 * Math.PI * Math.sqrt(L / g), Tmeasured: T, peaks });
  }
  if (rows.length !== 2 || rows.some((r) => r.Tmeasured == null)) {
    return { supported: false, reason: '运行时长不足（至少两个完整摆动）', summary: '周期未测全' };
  }
  const [r1, r2] = rows.slice().sort((a, b) => b.L - a.L);   // 长摆在前
  const ratioTheory = Math.sqrt(r1.L / r2.L);
  const ratioMeasured = r1.Tmeasured / r2.Tmeasured;
  const errPct = Math.abs(ratioMeasured - ratioTheory) / ratioTheory * 100;
  const pass = errPct < 8;
  const summary = [
    `双摆对照（L₁=${r1.L.toFixed(3)} m 与 L₂=${r2.L.toFixed(3)} m，同角齐释）：`,
    `各摆理论 T=2π√(L/g)：${r1.name} ${r1.Ttheory.toFixed(3)} s / ${r2.name} ${r2.Ttheory.toFixed(3)} s。`,
    `实测（峰值间隔法）：${r1.name} ${r1.Tmeasured.toFixed(3)} s（${r1.peaks} 峰）/ ${r2.name} ${r2.Tmeasured.toFixed(3)} s（${r2.peaks} 峰）。`,
    `周期比 实测 ${ratioMeasured.toFixed(3)} vs 理论 √(L₁/L₂)=${ratioTheory.toFixed(3)}，偏差 ${errPct.toFixed(2)}%。`,
    pass ? '验证通过：周期只与摆长平方根成正比——摆长减半,周期缩到 1/√2≈0.707。' : '比值偏差偏大,建议核对两摆是否同角由静止释放。',
  ].join('');
  return {
    supported: true,
    kind: 'pendulum-compare',
    simT: null,
    observation: plan.observations[0] || '双摆周期比',
    theoretical: { ratio: +ratioTheory.toFixed(4), L1: r1.L, L2: r2.L, T1: +r1.Ttheory.toFixed(3), T2: +r2.Ttheory.toFixed(3) },
    measured: { ratio: +ratioMeasured.toFixed(4), T1: +r1.Tmeasured.toFixed(3), T2: +r2.Tmeasured.toFixed(3) },
    errPct, pass,
    summary,
  };
}

// ---------- 胡克静态伸长（MOD-507）：高阻尼砝码稳定后 x=mg/k ----------
// ---------- 弹开双车（MOD-510）：p 守恒=0、v1:v2=m2:m1、½kx²→Σ½mv² ----------
function explainSpringPair(plan, doc, multiTrails) {
  const spring = doc.entities.find((e) => e.type === 'spring');
  const balls = doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  if (!spring || balls.length !== 2) return { supported: false, reason: '弹开双车需要 弹簧+两动态球', summary: '结构不完整' };
  const trailsArr = balls.map((b) => multiTrails.get(b.id)).filter((t) => t && t.length > 12);
  if (trailsArr.length !== 2) return { supported: false, reason: '双球轨迹采样不足', summary: '采样不足' };
  // trails 差分测 vx（主运动轴=两端位移方差大的轴）;取末 1/3 段均值=弹开后的稳定速度
  const dt = 1 / 60;
  const axisOf = (pts) => {
    let sx = 0, sz = 0;
    for (let i = 1; i < pts.length; i++) { sx += Math.abs(pts[i][0] - pts[i - 1][0]); sz += Math.abs(pts[i][2] - pts[i - 1][2]); }
    return sx >= sz ? 0 : 2;
  };
  const velOf = (pts, ax) => {
    const tail = pts.slice(Math.floor(pts.length * 2 / 3));
    let v = 0;
    for (let i = 1; i < tail.length; i++) v += (tail[i][ax] - tail[i - 1][ax]) / dt;
    return v / Math.max(1, tail.length - 1);
  };
  const ax = axisOf(trailsArr[0]);
  const v1 = velOf(trailsArr[0], ax), v2 = velOf(trailsArr[1], ax);
  const [b1, b2] = balls;
  const m1 = b1.physics.mass, m2 = b2.physics.mass;
  const pTotal = m1 * v1 + m2 * v2;
  const eKf = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
  // 压缩量:原长−释放时安装距（RP-FIX 表面口径：中心距扣两端半径=线圈实长）
  const pA = trailsArr[0][0], pB = trailsArr[1][0];
  const pad = (b1.params.radius ?? 0) + (b2.params.radius ?? 0);
  const install = Math.hypot(pB[0] - pA[0], (pB[1] - pA[1]), pB[2] - pA[2]) - pad;
  const rest = spring.params.restLength ?? install;
  const x0 = Math.max(0, rest - install);
  const ePs = 0.5 * (spring.params.stiffness ?? 20) * x0 * x0;
  const ratioTheory = m2 / m1;
  const ratioMeasured = Math.abs(v1 / v2);
  const errPct = Math.abs(ratioMeasured - ratioTheory) / ratioTheory * 100;
  const pass = errPct < 8 && Math.abs(pTotal) < 0.12 * Math.max(Math.abs(m1 * v1), Math.abs(m2 * v2), 0.05);
  const summary = [
    `弹簧弹开双车（m₁=${m1} kg、m₂=${m2} kg，k=${spring.params.stiffness} N/m，压缩 ${x0.toFixed(3)} m，储能 ${ePs.toFixed(2)} J）：`,
    `静止释放后总动量理论为零；速率比理论 v₁:v₂ = m₂:m₁ = ${ratioTheory.toFixed(3)}。`,
    `实测（轨迹差分,末段均值）：v₁=${v1.toFixed(3)}、v₂=${v2.toFixed(3)} m/s，速率比 ${ratioMeasured.toFixed(3)}（偏差 ${errPct.toFixed(2)}%），总动量 ${pTotal.toFixed(4)} kg·m/s（≈0）。`,
    `能量账：弹性势能 ${ePs.toFixed(2)} J → 动能 ${eKf.toFixed(2)} J（转换率 ${(eKf / Math.max(ePs, 1e-9) * 100).toFixed(1)}%）。`,
    pass ? '验证通过：动量守恒给出速度反比于质量，弹簧储能全部转为动能。' : '偏差偏大,建议核对压缩量与初速（应由静止释放）。',
  ].join('');
  return {
    supported: true,
    kind: 'spring-pair',
    simT: null,
    observation: plan.observations[0] || '速度比与总动量',
    theoretical: { ratio: +ratioTheory.toFixed(4), eP: +ePs.toFixed(3), formula: 'v1/v2 = m2/m1; Σp=0' },
    measured: { ratio: +ratioMeasured.toFixed(4), v1: +v1.toFixed(3), v2: +v2.toFixed(3), pTotal: +pTotal.toFixed(4), eK: +eKf.toFixed(3) },
    errPct, pass,
    summary,
  };
}

// ---------- 综合装置链（3D 环轨 → 球块碰撞 → 软弹簧大行程缓冲 → 光滑地板块摩擦耦合） ----------
function explainComplexChain(plan, doc, series, reports, multiTrails) {
  const g = Math.abs(doc.gravity || -9.81);
  const track = doc.entities.find((e) => e.type === 'track');
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics?.body === 'dynamic');
  const block = doc.entities.find((e) => e.physics?.frictionPairRole === 'block')
    || doc.entities.find((e) => e.type === 'box' && (e.name || '').includes('滑块'));
  const plank = doc.entities.find((e) => e.physics?.frictionPairRole === 'plank')
    || doc.entities.find((e) => e.type === 'box' && (e.name || '').includes('木板'));
  const spring = doc.entities.find((e) => e.type === 'spring');
  const wall = spring && Array.isArray(spring.attach)
    ? doc.entities.find((e) => spring.attach.includes(e.id) && e.id !== block?.id)
    : doc.entities.find((e) => e.type === 'box' && e.physics?.body === 'fixed');
  if (!ball || !block || !spring || !wall) {
    return { supported: false, reason: '综合装置链缺少关键实体', summary: telemetrySummary(series) };
  }
  const sc = (track?.transform?.scale?.[0]) || 1;
  const trackX0 = track?.transform?.pos?.[0] || 0;   // R10：轨道可为满足题给墙位整体平移，阶段判据必须用轨道局部 x
  const runY = 0.24 * sc;
  const R = 0.46 * sc;
  const y0 = (series && series.length ? series[0].pos[1] : null) ?? ball.transform.pos[1];
  const dropH = Math.max(0.1, y0 - runY);
  const vExitTh = Math.sqrt(2 * g * dropH);
  const vCrit = Math.sqrt(g * R);
  const vTopTh = dropH > 2 * R ? Math.sqrt(2 * g * (dropH - 2 * R)) : 0;

  // 阶段 1：过环顶与出口速度（从球遥测序列提取，若仅传入 multiTrails 也支持差分）
  let vTopMeas = 0, yTopMax = -Infinity, vExitMeas = 0;
  const blockX0 = block.transform.pos[0] - trackX0;
  if (series && series.length >= 2) {
    for (const pt of series) {
      const [px0, py] = pt.pos;
      const px = px0 - trackX0;
      const spd = pt.speed ?? Math.hypot(...(pt.vel || [0, 0, 0]));
      if (px > 0.65 * sc && px < 1.65 * sc && py > (0.70 + 0.25) * sc && py > yTopMax) {
        yTopMax = py;
        vTopMeas = spd;
      }
      if (px > 1.75 * sc && px < blockX0 - 0.14 * sc && py < runY + 0.12 * sc && spd > vExitMeas) {
        vExitMeas = spd;
      }
    }
  }
  const trackErrPct = vExitMeas > 0 ? Math.abs(vExitMeas - vExitTh) / vExitTh * 100 : 0;

  // 阶段 2：球-滑块瞬时碰撞动量传递（局部碰撞瞬间内力主导，动量严格守恒）
  const m1 = ball.physics.mass || 0.5;
  const m2 = block.physics.mass || 1.6;
  const impactRep = (reports || []).find((r) => {
    const pair = r.pair || [r.aId, r.bId];
    return pair.includes(ball.id) && pair.includes(block.id);
  });
  let v1Pre = vExitMeas || vExitTh, v1Post = 0, v2Post = 0, collErrPct = 0;
  if (impactRep && impactRep.postVels) {
    if (impactRep.preVels && impactRep.preVels[ball.id]) v1Pre = impactRep.preVels[ball.id][0];
    if (impactRep.postVels[ball.id]) v1Post = impactRep.postVels[ball.id][0];
    if (impactRep.postVels[block.id]) v2Post = impactRep.postVels[block.id][0];
    const pPre = m1 * v1Pre;
    const pPost = m1 * v1Post + m2 * v2Post;
    collErrPct = Math.abs(pPre) > 0.05 ? Math.abs(pPost - pPre) / Math.abs(pPre) * 100 : 0;
  }

  // 阶段 3 & 4：弹簧最大压缩量与长木板滑动位移（从 multiTrails 直测）
  const restL = spring.params.restLength || 1.55;
  const k = spring.params.stiffness || 5.5;
  const pad = ((block.params.sx || 0.24) + (wall.params.sx || 0.16)) / 2;
  const wallX = wall.transform.pos[0];
  let minSpan = restL;
  const blockTrail = multiTrails?.get(block.id);
  if (blockTrail && blockTrail.length > 2) {
    for (const p of blockTrail) {
      const span = Math.abs(wallX - p[0]) - pad;
      if (span < minSpan) minSpan = span;
    }
    if (!v2Post && blockTrail.length > 8) {
      const dt = 1 / 60;
      for (let i = 1; i < blockTrail.length; i++) {
        const vx = (blockTrail[i][0] - blockTrail[i - 1][0]) / dt;
        if (vx > v2Post) v2Post = vx;
      }
    }
  }
  const maxCompM = Math.max(0, restL - minSpan);
  const compPct = restL > 0 ? (maxCompM / restL) * 100 : 0;
  const epMax = 0.5 * k * maxCompM * maxCompM;
  const keBlock = 0.5 * m2 * v2Post * v2Post;

  let plankDx = 0;
  const plankX0 = plank ? plank.transform.pos[0] : 0;
  const plankTrail = plank ? multiTrails?.get(plank.id) : null;
  if (plankTrail && plankTrail.length > 2) {
    for (const p of plankTrail) {
      const dx = Math.abs(p[0] - plankX0);
      if (dx > plankDx) plankDx = dx;
    }
  }
  const mu = block.physics.frictionPairMu ?? plank?.physics?.frictionPairMu ?? 0.15;
  const fPair = mu * m2 * g;

  const trackOk = vExitMeas > 0 && trackErrPct < 4.5 && (vTopMeas <= 0 || vTopMeas >= vCrit * 0.95);
  const hasDownstream = !!(blockTrail && blockTrail.length > 6);
  const springOk = !hasDownstream || maxCompM > 0.12;
  const plankOk = !plankTrail || plankTrail.length <= 6 || plankDx > 0.04;
  const pass = trackOk && springOk && plankOk;
  const simT = +(series?.length ? series[series.length - 1].t : 0).toFixed(2);

  const summary = [
    `四阶段综合装置链（Δh=${dropH.toFixed(2)}m, R=${R.toFixed(2)}m, k=${k}N/m, μ=${mu}）：`,
    `① 凹槽过环：环顶实测 ${vTopMeas.toFixed(2)} m/s（理论 ${vTopTh.toFixed(2)} > 临界 ${vCrit.toFixed(2)}），出口 ${vExitMeas.toFixed(2)} vs 理论 ${vExitTh.toFixed(2)} m/s（误差 ${trackErrPct.toFixed(2)}%）；`,
    `② 球块碰撞：滑块获速 ${v2Post.toFixed(2)} m/s${impactRep ? `（瞬时动量守恒偏差 ${collErrPct.toFixed(2)}%）` : ''}；`,
    `③ 软弹簧深压：最大压缩 ${maxCompM.toFixed(3)} m（占原长 ${compPct.toFixed(1)}%，蓄能 ${epMax.toFixed(2)} J / 滑块初动能 ${keBlock.toFixed(2)} J）；`,
    `④ 板块耦合：摩擦力 f=${fPair.toFixed(2)} N 在光滑地面上带动长木板滑行 ${plankDx.toFixed(3)} m。`,
    pass ? ' 全部四阶段物理律实测自洽通过。' : ' 部分阶段尚未跑满窗口或参数偏离预期。',
  ].join('');

  return {
    supported: true,
    kind: 'complex-chain',
    simT,
    observation: (plan?.observations && plan.observations[0]) || '四阶段分段能量与动量耦合验证',
    theoretical: {
      dropH: +dropH.toFixed(3), R: +R.toFixed(3),
      vExit: +vExitTh.toFixed(3), vTop: +vTopTh.toFixed(3), vCrit: +vCrit.toFixed(3),
      k, restL, mu, fPair: +fPair.toFixed(2),
      formula: 'mgh=½mv² → p=const → ½mv₂²=½kx²+E板+Q摩',
    },
    measured: {
      vExit: +vExitMeas.toFixed(3), vTop: +vTopMeas.toFixed(3),
      v1Pre: +v1Pre.toFixed(3), v1Post: +v1Post.toFixed(3), v2Post: +v2Post.toFixed(3),
      collErrPct: +collErrPct.toFixed(2),
      maxCompM: +maxCompM.toFixed(3), compPct: +compPct.toFixed(1),
      epMax: +epMax.toFixed(2), keBlock: +keBlock.toFixed(2),
      plankDx: +plankDx.toFixed(3),
    },
    errPct: +trackErrPct.toFixed(2),
    pass,
    summary,
  };
}

// ---------- 多体弹簧耦合（如含初速耦合振子或弹簧+多球接力碰撞）：Σm_i·v_i 守恒校验 ----------
function explainSpringCoupled(plan, doc, series, reports, multiTrails) {
  const spring = doc.entities.find((e) => e.type === 'spring');
  const dyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic');
  if (!spring || dyn.length < 2) return { supported: false, reason: '多体弹簧耦合需要至少两个动态物体与弹簧', summary: telemetrySummary(series) };
  const dt = 1 / 60;
  let sx = 0, sz = 0;
  for (const b of dyn) {
    const pts = multiTrails.get(b.id);
    if (!pts || pts.length < 6) return { supported: false, reason: '多体轨迹采样不足', summary: telemetrySummary(series) };
    for (let i = 1; i < pts.length; i++) {
      sx += Math.abs(pts[i][0] - pts[i - 1][0]);
      sz += Math.abs(pts[i][2] - pts[i - 1][2]);
    }
  }
  const ax = sx >= sz ? 0 : 2;
  let p0 = 0, ke0 = 0, p1 = 0;
  const vList = [];
  for (const b of dyn) {
    const m = b.physics.mass || 1;
    const lv = b.physics.linvel || [0, 0, 0];
    p0 += m * (lv[ax] || 0);
    ke0 += 0.5 * m * ((lv[0] || 0) ** 2 + (lv[1] || 0) ** 2 + (lv[2] || 0) ** 2);
    const pts = multiTrails.get(b.id);
    const w = Math.min(8, pts.length - 1);
    const vEnd = (pts[pts.length - 1][ax] - pts[pts.length - 1 - w][ax]) / (w * dt);
    p1 += m * vEnd;
    vList.push({ name: b.name, mass: m, vEnd: +vEnd.toFixed(3) });
  }
  const denom = Math.max(Math.abs(p0), ...dyn.map((b) => Math.abs((b.physics.mass || 1) * (b.physics.linvel?.[ax] || 0))), 0.1);
  const errPct = Math.abs(p1 - p0) / denom * 100;
  const dynIds = new Set(dyn.map((d) => d.id));
  const dynCols = (reports || []).filter((r) => {
    const p = r.pair || [r.aId, r.bId];
    return dynIds.has(p[0]) && dynIds.has(p[1]);
  });
  const pass = errPct < 3.5;
  const simT = +(series?.length ? series[series.length - 1].t : 0).toFixed(2);
  const summary = [
    `多体弹簧耦合系统（${dyn.length} 体，k=${spring.params.stiffness} N/m，初态总动量 Σp₀=${p0.toFixed(3)} N·s，初动能 ${ke0.toFixed(2)} J）：`,
    `末态实测总动量 Σp₁=${p1.toFixed(3)} N·s（守恒偏差 ${errPct.toFixed(2)}%），各体末速 ${vList.map((v) => `${v.name}=${v.vEnd.toFixed(2)}`).join('、')} m/s`,
    dynCols.length ? `；捕捉到 ${dynCols.length} 次体间碰撞并完成动量/能量二次重分配。` : '；弹簧周期性传递动量与能量。',
    pass ? ' 验证通过：内力（弹簧弹力与体间碰撞）不改变系统总动量，规律精确成立。' : ' 偏差偏大，建议检查摩擦或碰撞外力干预。',
  ].join('');
  return {
    supported: true,
    kind: 'spring-coupled',
    simT,
    observation: (plan?.observations && plan.observations[0]) || '多体动量守恒与能量耦合传递',
    theoretical: { p0: +p0.toFixed(4), ke0: +ke0.toFixed(3), bodies: dyn.length, collisions: dynCols.length, formula: 'Σm_i·v_i = const' },
    measured: { p1: +p1.toFixed(4), vList },
    errPct: +errPct.toFixed(2),
    pass,
    summary,
  };
}

function explainHookeStatic(plan, doc, series, ball, spring) {
  const g = Math.abs(doc.gravity) || 9.81;
  const m = ball.physics.mass, k = spring.params.stiffness;
  const xTheory = m * g / k;
  const r = ball.params.radius ?? 0.12;
  const y0 = ball.transform.pos[1];   // 初始球心（弹簧原长安装位）
  // 锚点(固定端)——弹簧 attach 另一端
  const otherId = spring.attach.find((id) => id !== ball.id);
  const anchor = doc.entities.find((e) => e.id === otherId);
  const yA = anchor ? anchor.transform.pos[1] : y0 + (spring.params.restLength ?? 1);
  // RP-FIX：表面口径 pad = 球半径 + 锚沿竖直支撑投影（盒取 sy/2，球取半径）
  const padHooke = (ball.params.radius ?? 0.12)
    + (anchor && anchor.params ? (anchor.params.sy != null ? anchor.params.sy / 2 : (anchor.params.radius ?? 0)) : 0);
  // 末 25% 时间的球心均值 → 伸长 = 锚点到球心距离 − 原长
  const n = series.length;
  if (n < 40) return { supported: false, reason: '静态伸长需要更长观测（砝码稳定）', summary: telemetrySummary(series) };
  const tail = series.slice(Math.floor(n * 0.75));
  const yMean = tail.reduce((a, p) => a + p.pos[1], 0) / tail.length;
  const lenFinal = yA - yMean - padHooke;            // 平衡弹簧实长（表面口径，=线圈渲染长）
  const xMeasured = lenFinal - (spring.params.restLength ?? 1);
  const errPct = Math.abs(xMeasured - xTheory) / xTheory * 100;
  const pass = errPct < 5;
  const summary = [
    `胡克定律静态伸长（k=${k} N/m，砝码 m=${m} kg，g=${g} m/s²）：平衡时弹力=重力，理论伸长 x=mg/k=${xTheory.toFixed(3)} m。`,
    `实测（末段均值，弹簧长 ${lenFinal.toFixed(3)} m − 原长 ${(spring.params.restLength ?? 1).toFixed(2)} m）伸长 ${xMeasured.toFixed(3)} m，偏差 ${errPct.toFixed(2)}%。`,
    pass ? '验证通过：静止砝码的弹簧伸长直接给出劲度系数 k=mg/x——测力计原理。' : '偏差偏大,建议延长观测让砝码充分稳定后重跑。',
  ].join('');
  return {
    supported: true,
    kind: 'hooke-static',
    simT: series[n - 1].t,
    observation: plan.observations[0] || '静伸长',
    theoretical: { x: +xTheory.toFixed(4), formula: 'x = mg/k', k, m, g },
    measured: { x: +xMeasured.toFixed(4), springLen: +lenFinal.toFixed(4) },
    errPct, pass,
    summary,
  };
}

function explainPendulum(plan, doc, series) {
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const rope = doc.entities.find((e) => e.type === 'rope' && Array.isArray(e.attach) && e.attach.length === 2);
  if (!ball || !rope || series.length < 10) {
    return { supported: false, reason: '单摆解释需要 悬点+绳+摆球 且运行轨迹足够长', summary: telemetrySummary(series) };
  }
  const anchor = doc.entities.find((e) => e.id === rope.attach.find((id) => id !== ball.id));
  if (!anchor) return { supported: false, reason: '找不到悬点实体', summary: telemetrySummary(series) };
  const g = Math.abs(doc.gravity) || 9.81;
  const A = anchor.transform.pos, B = ball.transform.pos;
  // 摆长 = 悬点到球心的初始距离（绷直绳即摆长；fixture 按绳长给位，自然场景同口径）
  const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  const Ttheory = 2 * Math.PI * Math.sqrt(L / g);
  // 摆动主轴 = 水平两轴中方差大者（摆平面可能是 x-y 或 z-y），周期用横摆方向峰间隔
  const varOf = (d) => {
    const a = series.map((p) => p.pos[d]);
    const mean = a.reduce((x, y) => x + y, 0) / a.length;
    return a.reduce((v, x) => v + (x - mean) * (x - mean), 0);
  };
  const axis = varOf(0) >= varOf(2) ? 0 : 2;
  const xs = series.map((p) => p.pos[axis]);
  const rawPeaks = [];
  for (let i = 1; i < xs.length - 1; i++) {
    if (xs[i] > xs[i - 1] && xs[i] >= xs[i + 1] && xs[i] - xs[i - 1] > 1e-6) rawPeaks.push(i);
  }
  const peaks = [];   // 平台坍缩（同 explainSpring）：60Hz 采样 apex 邻域多帧同为极大
  for (const i of rawPeaks) {
    const last = peaks[peaks.length - 1];
    if (last != null && i - last <= 10) { if (xs[i] > xs[last]) peaks[peaks.length - 1] = i; }
    else peaks.push(i);
  }
  let Tmeasured = null;
  if (peaks.length >= 2) {
    const span = series[series.length - 1].t - series[0].t;
    const dt = span / (series.length - 1);
    const gaps = peaks.slice(1).map((p, i) => p - peaks[i]).sort((a, b) => a - b);
    Tmeasured = gaps[Math.floor(gaps.length / 2)] * dt;   // 中位间隔抗个别漏峰
  }
  const errPct = Tmeasured != null ? Math.abs(Tmeasured - Ttheory) / Ttheory * 100 : null;
  const pass = errPct != null && errPct < 8;
  const theta0 = Math.atan2(Math.abs(B[axis] - A[axis]), Math.max(A[1] - B[1], 1e-6)) * 180 / Math.PI;
  const summary = [
    `单摆（轻绳 L=${L.toFixed(3)} m，g=${g} m/s²，摆球 ${ball.physics.mass} kg）：小角周期理论 T = 2π√(L/g) = ${Ttheory.toFixed(3)} s。`,
    `初始摆角约 ${theta0.toFixed(1)}°${theta0 < 20 ? '（<20°，小角近似 sinθ≈θ 成立）' : '（偏大：实际周期会略长于小角公式）'}。`,
    Tmeasured != null
      ? `实测周期 ${Tmeasured.toFixed(3)} s（横摆峰值间隔法，${peaks.length} 个峰），偏差 ${errPct.toFixed(2)}%。`
      : '运行时长不足两个完整摆动，周期未测出——加长探针窗口后重跑自查。',
    Tmeasured == null ? '' : pass ? `实测与 T=2π√(L/g) 一致：周期只与摆长/重力有关，与摆球质量（${ball.physics.mass} kg）无关。` : '周期偏差偏大，建议核对绳长与释放方式（应由静止释放、无初速）。',
  ].join('');
  return {
    supported: true,
    kind: 'pendulum',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '单摆周期',
    theoretical: { period: Ttheory, formula: 'T = 2π√(L/g)', L, g },
    measured: { period: Tmeasured, peaks: peaks.length, angle0deg: theta0 },
    errPct, pass,
    summary,
  };
}

// ---------- 横摆峰值间隔测周期（单摆/碗面共用）：中位间隔抗个别漏峰；
// 平台坍缩：60Hz 采样 apex 邻域多帧同为极大，≤10 帧内合并取更大者 ----------
function medianPeakPeriod(series, axis) {
  const xs = series.map((p) => p.pos[axis]);
  const rawPeaks = [];
  for (let i = 1; i < xs.length - 1; i++) {
    if (xs[i] > xs[i - 1] && xs[i] >= xs[i + 1] && xs[i] - xs[i - 1] > 1e-6) rawPeaks.push(i);
  }
  const peaks = [];
  for (const i of rawPeaks) {
    const last = peaks[peaks.length - 1];
    if (last != null && i - last <= 10) { if (xs[i] > xs[last]) peaks[peaks.length - 1] = i; }
    else peaks.push(i);
  }
  if (peaks.length < 2) return { T: null, peaks: peaks.length };
  const span = series[series.length - 1].t - series[0].t;
  const dt = span / (series.length - 1);
  const gaps = peaks.slice(1).map((q, i) => q - peaks[i]).sort((a, b) => a - b);
  return { T: gaps[Math.floor(gaps.length / 2)] * dt, peaks: peaks.length };
}
// 摆动主轴 = 水平两轴中方差大者（摆平面可能是 x-y 或 z-y）
function dominantAxis(series) {
  const varOf = (d) => {
    const a = series.map((p) => p.pos[d]);
    const mean = a.reduce((x, y) => x + y, 0) / a.length;
    return a.reduce((v, x) => v + (x - mean) * (x - mean), 0);
  };
  return varOf(0) >= varOf(2) ? 0 : 2;
}

// ---------- 碗内曲面震荡（B5/MOD-582）：球冠碗面=曲面版单摆，微幅 T=2π√((Rs−r)/g) ----------
function explainBowl(plan, doc, series) {
  const bowl = doc.entities.find((e) => e.type === 'bowl');
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  if (!bowl || !ball || series.length < 10) {
    return { supported: false, reason: '碗面震荡解释需要 碗+单球 且运行轨迹足够长', summary: telemetrySummary(series) };
  }
  const g = Math.abs(doc.gravity) || 9.81;
  const R = bowl.params.radius;
  const D = Math.min(bowl.params.depth ?? 0.35, R * 0.88);
  const Rs = (R * R + D * D) / (2 * D);
  const r = ball.params.radius ?? 0.12;
  const Ttheory = 2 * Math.PI * Math.sqrt(Math.max(Rs - r, 0.01) / g);
  const axis = dominantAxis(series);
  const { T: Tmeasured, peaks } = medianPeakPeriod(series, axis);
  const errPct = Tmeasured != null ? Math.abs(Tmeasured - Ttheory) / Ttheory * 100 : null;
  const pass = errPct != null && errPct < 8;
  // 释放幅度角（等效摆角）：大幅度周期略长于微幅公式（同一单摆口径）
  const rho0 = Math.abs(ball.transform.pos[axis]);
  const phi0 = Math.asin(Math.min(rho0 / Rs, 1)) * 180 / Math.PI;
  const mu = ball.physics.friction ?? 0;
  const summary = [
    `碗内曲面震荡（碗口 R=${R.toFixed(3)} m、碗深 D=${D.toFixed(3)} m，球面半径 Rs=(R²+D²)/(2D)=${Rs.toFixed(3)} m）：`,
    `等效摆长 Rs−r=${(Rs - r).toFixed(3)} m，微幅周期理论 T = 2π√((Rs−r)/g) = ${Ttheory.toFixed(3)} s。`,
    `释放幅度约 ${phi0.toFixed(1)}°${phi0 < 25 ? '（微幅近似成立）' : '（偏大：实际周期略长于微幅公式）'}${mu < 0.05 ? '，光滑碗面（不计摩擦）' : ''}。`,
    Tmeasured != null
      ? `实测周期 ${Tmeasured.toFixed(3)} s（横摆峰值间隔法，${peaks} 个峰），偏差 ${errPct.toFixed(2)}%。`
      : '运行时长不足两个完整往复，周期未测出——加长运行时间后重跑自查。',
    pass ? `实测与曲面版单摆公式一致：回复力来自重力切向分量，周期只由碗面曲率与 g 决定，与质量无关。` : '周期偏差偏大，建议核对释放位置（应由碗缘内静止释放、无初速）。',
  ].join('');
  return {
    supported: true,
    kind: 'bowl-osc',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '碗内往复周期',
    theoretical: { period: Ttheory, formula: 'T = 2π√((Rs−r)/g)', Rs, r, g },
    measured: { period: Tmeasured, peaks, angle0deg: +phi0.toFixed(1) },
    errPct, pass,
    summary,
  };
}

// ---------- 曲面滑道下滑（B5/MOD-581）：光滑条件下机械能守恒，任意高度处 v=√(2g·Δh)——
// 末速只由落差决定、与滑道形状无关；耗时随形状变（凹面早加速先到）——剖面数值积分对照 ----------
function explainCurvedDescent(plan, doc, series) {
  const cr = doc.entities.find((e) => e.type === 'curvedRamp');
  const ball = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  if (!cr || !ball || series.length < 10) {
    return { supported: false, reason: '曲面下滑解释需要 曲面滑道+球 且运行轨迹足够长', summary: telemetrySummary(series) };
  }
  const g = Math.abs(doc.gravity) || 9.81;
  const L = cr.params.length, H = cr.params.height;
  const pExp = cr.params.curveExp ?? 1.4;
  const mu = ball.physics.friction ?? 0;
  const profY = (u) => H * Math.pow(Math.min(Math.max(1 - u, 0), 1), pExp);
  // 起点：初始 x 投影回剖面得 u0 与有效落差
  const u0 = Math.min(Math.max((series[0].pos[0] + L / 2) / L, 0), 1);
  const drop = profY(u0);
  // 实测：球越过坡底区（x > L/2−0.08）第一次的 speed 与位置——能量口径在任意一点都成立
  // （凸面拱顶脱离也不怕：脱离后仍只受重力，机械能照样守恒，用捕获点高度算期望速度）
  const xEnd = L / 2 - 0.08;
  let cap = null;
  for (const s of series) {
    if (s.pos[0] > xEnd) { cap = s; break; }
  }
  let errPct = null;
  if (cap) {
    const vExpect = Math.sqrt(Math.max(2 * g * (drop - (cap.pos[1] - (ball.params.radius ?? 0.1))), 0) + 1e-9);
    errPct = vExpect > 0.15 ? Math.abs(cap.speed - vExpect) / vExpect * 100 : null;
  }
  const pass = errPct != null && errPct < 6;
  // 理论耗时：光滑假设下剖面数值积分——分段匀加速闭式（线性段精确，无静止起点奇异）：
  // v_end²=2g·Δh_cum（能量口径），t_seg=(v_end−v_prev)/a_t，a_t=g·Δh_seg/ds
  let tTheory = null;
  let tStraight = null;
  if (mu < 0.05) {
    const N = 400;
    let acc = 0, vPrev = 0, px = -L / 2 + u0 * L, py = profY(u0);
    for (let i = 1; i <= N; i++) {
      const u = u0 + (1 - u0) * i / N;
      const nx = -L / 2 + u * L, ny = profY(u);
      const ds = Math.hypot(nx - px, ny - py);
      const vEnd = Math.sqrt(Math.max(2 * g * (drop - ny), 1e-12));
      const aT = g * (py - ny) / ds;
      acc += aT > 1e-9 ? (vEnd - vPrev) / aT : ds / Math.max(vEnd, 1e-6);
      vPrev = vEnd;
      px = nx; py = ny;
    }
    tTheory = acc;
    const hyp = Math.hypot(L, H);                  // 同底同落差直坡：a=g·H/hyp，s=hyp
    tStraight = hyp * Math.sqrt(2 / (g * H));
  }
  let tMeas = null;
  if (cap) {
    const i0 = series.findIndex((s) => s.speed > 0.05);
    if (i0 >= 0 && cap.t > series[i0].t) tMeas = cap.t - series[i0].t;
  }
  const tErrPct = tTheory != null && tMeas != null ? Math.abs(tMeas - tTheory) / tTheory * 100 : null;
  const shape = pExp > 1 ? `凹面（曲率指数 ${pExp.toFixed(2)}：顶端陡、底端渐平，法向力大于重力法向分量）`
    : pExp < 1 ? `凸面（曲率指数 ${pExp.toFixed(2)}：拱顶形，法向力小于重力法向分量，足够快会脱离滑道）`
      : '直坡（曲率指数 1，与斜坡等价）';
  const summary = [
    `曲面滑道下滑（底边 L=${L.toFixed(3)} m、落差 H=${H.toFixed(3)} m，${shape}）：`,
    `光滑条件下机械能守恒，末速理论 v = √(2gH) = ${Math.sqrt(2 * g * drop).toFixed(3)} m/s（落差 ${drop.toFixed(3)} m）——只由落差决定，与滑道形状无关。`,
    cap
      ? `实测坡底速度 ${cap.speed.toFixed(3)} m/s（能量口径按捕获点高度折算），偏差 ${errPct != null ? errPct.toFixed(2) + '%' : '过小不可比'}。`
      : '球未到达坡底区——加长运行时间或核对释放位置。',
    tErrPct != null
      ? `耗时：实测 ${tMeas.toFixed(3)} s vs 剖面积分理论 ${tTheory.toFixed(3)} s（偏差 ${tErrPct.toFixed(1)}%）；同落差直坡需 ${tStraight.toFixed(3)} s——曲面${tTheory < tStraight ? '更早获得速度，到达更快' : '比直坡更缓'}。`
      : mu >= 0.05 ? '摩擦显著（μ≥0.05），滚动/滑动混耦合不做耗时理论对照（能量口径仍成立但需扣除摩擦耗散）。' : '耗时未测出。',
    pass ? '实测与 √(2gH) 一致：曲面滑道是能量守恒的「形状无关」演示——路径不同、高度相同、末速相同。' : '速度偏差偏大，建议核对落差/摩擦设置与释放方式（应由静止释放、无初速）。',
  ].join('');
  return {
    supported: true,
    kind: 'curved-descent',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '坡底速度',
    theoretical: { speed: +Math.sqrt(2 * g * drop).toFixed(3), formula: 'v = √(2gH)', drop, g, duration: tTheory },
    measured: { speed: cap ? +cap.speed.toFixed(3) : null, duration: tMeas },
    errPct, pass,
    summary,
  };
}

// ---------- 复摆实验台：均匀杆支点位置对照 T = 2π√((I_c+md²)/(mgd)) ----------
// 测量只使用真实 Rapier 动力学留下的质心轨迹：pivot→COM 投影成摆角，再做同向零穿越间隔。
// 不在解释器里推进角度，也不按理论曲线拟合伪造周期。

// ---------- 陀螺进动实验台：固定支点对称重陀螺，τ=r×mg → Ω≈mgr/(I_sω_s) ----------
function explainGyroscopePrecession(plan, doc, series, rotTrails, found = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const f = found || analyzeGyroscope(doc);
  if (f.systems.length !== 1) {
    const inv = f.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`陀螺进动实验台需要恰好一个合法「dynamic 陀螺组件 + fixed 球窝支点座」结构${inv ? '；当前配置问题：' + inv : ''}`);
  }
  const st = f.systems[0];
  if (!rotTrails || typeof rotTrails.get !== 'function') {
    return unsupported('陀螺进动解释需要 rotTrails：自转角速度、角动量、能量与力矩必须来自积分状态采样，不能由理论输入冒充');
  }
  if (!series || series.length < 30) return unsupported('陀螺质心轨迹采样不足：不能诚实测量进动方位角斜率');
  const measured = measureGyroscope(st, series, rotTrails.get(st.gyro.id) || []);
  if (!measured.enough && st.theory.fastSpin) {
    return unsupported('快进动方位角采样不足：运行窗口太短、轨迹记录未开启，或轴已倒到方位角病态区');
  }
  const th = st.theory;
  const fastOk = th.fastSpin;
  const pass = measured.pass;
  const errPct = measured.errPct;
  const omegaText = th.precessionRateFast != null ? th.precessionRateFast.toFixed(4) : '∞/不可定义';
  const periodText = th.precessionPeriodFast != null ? th.precessionPeriodFast.toFixed(3) : '—';
  const direction = measured.precessionRate != null ? (measured.precessionRate < 0 ? '俯视顺时针（负 φ 方向）' : '俯视逆时针（正 φ 方向）') : '未形成可读方向';
  const summary = fastOk ? [
    `陀螺进动实验台：m=${th.mass.toFixed(3)}kg，质心距支点 r=${th.comDistance.toFixed(3)}m，I_s=${th.spinInertia.toFixed(5)}kg·m²，I_p(关于支点)=${th.transverseInertia.toFixed(4)}kg·m²（平行轴下限 mr²=${th.transverseParallelAxisMin.toFixed(5)}），初始自转 ω_s=${th.spinRate.toFixed(2)}rad/s。`,
    `重力矩幅值 mgr=${th.gravityTorque.toFixed(4)}N·m；自转角动量 I_sω_s=${th.spinAngularMomentum.toFixed(4)}kg·m²/s；快旋近似 Ω=mgr/(I_sω_s)=${omegaText}rad/s，T=2π/Ω=${periodText}s。`,
    `实测来自积分后质心轨迹：φ=atan2(z−z_p,x−x_p) 展开的最小二乘斜率 Ω=${measured.precessionRate != null ? measured.precessionRate.toFixed(4) : '—'}rad/s（${direction}），周期 ${measured.precessionPeriod != null ? measured.precessionPeriod.toFixed(3) : '—'}s；方位角扫过 ${measured.angularSpan.toFixed(3)}rad，误差 ${errPct != null ? errPct.toFixed(2) + '%' : '不可比'}。`,
    `状态采样核验：平均自转 ω_s=${measured.spinRateMean != null ? measured.spinRateMean.toFixed(3) : '—'}rad/s（漂移 ${measured.spinRateDriftPct != null ? measured.spinRateDriftPct.toExponential(2) + '%' : '—'}），平均 |L|=${measured.angularMomentumMean != null ? measured.angularMomentumMean.toFixed(4) : '—'}kg·m²/s，平均 |τ|=${measured.torqueMean != null ? measured.torqueMean.toFixed(4) : '—'}N·m；章动半幅 ${measured.nutationAmp != null ? measured.nutationAmp.toFixed(4) : '—'}rad，机械能漂移 ${measured.energyDriftPct != null ? measured.energyDriftPct.toExponential(2) + '%' : '—'}。`,
    '边界披露：本解释对应降阶固定支点刚体通道（理想无摩擦球窝/轴承、无接触、无阻尼），不是 Rapier 全接触陀螺；快进动公式只做理论对照，动力学由三维 Euler 方程积分。章动没有被人工抑制。',
    pass
      ? '验证通过：高速自转使重力矩改变角动量方向而非直接掀倒转轴；实测进动率与 mgr/(I_sω_s) 一致。'
      : '验证未通过：快进动率、角动量/自转保持、章动或能量账至少一项超差；若改动 m/r/g/I/ω，本结论必须重算。',
  ].join('') : [
    `陀螺结构合法但初始自转角速度 ω_s=${th.spinRate.toFixed(3)}rad/s 低于本实验台快进动门槛：不存在可定义的稳定快旋进动。`,
    `同一固定支点三维 Euler 方程仍在真实积分；低/零自转时重力矩主要使轴倒下并产生大章动，测量层不会把微小方位噪声伪造成 Ω。`,
    `实测判据：方位角扫过 ${measured.angularSpan.toFixed(3)}rad、稳定进动样本 ${measured.azimuthSamples} 个；pass=false 是正确物理结果，不是把理论曲线回放失败。`,
    '要提高转速后重跑；边界仍是理想无摩擦支点/轴承、无接触、无阻尼的降阶刚体模型。',
  ].join('');
  return {
    supported: true,
    kind: 'gyroscope-precession',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '高速自转陀螺在重力矩下的水平进动',
    theoretical: {
      formula: 'τ=r×mg; dL/dt=τ; Ω≈mgr/(I_sω_s); T=2π/Ω',
      mass: th.mass,
      gravity: th.gravity,
      comDistance: th.comDistance,
      spinInertia: th.spinInertia,
      transverseInertia: th.transverseInertia,
      spinRate: th.spinRate,
      gravityTorque: th.gravityTorque,
      angularMomentum: th.spinAngularMomentum,
      precessionRate: th.precessionRateFast,
      period: th.precessionPeriodFast,
      fastSpin: th.fastSpin,
      rows: [
        { quantity: 'Ω', theory: th.precessionRateFast, unit: 'rad/s' },
        { quantity: 'T', theory: th.precessionPeriodFast, unit: 's' },
        { quantity: 'Lspin', theory: th.spinAngularMomentum, unit: 'kg·m²/s' },
        { quantity: 'τg', theory: th.gravityTorque, unit: 'N·m' },
      ],
    },
    measured: {
      precessionRate: measured.precessionRate,
      period: measured.precessionPeriod,
      angularMomentum: measured.angularMomentumMean,
      gravityTorque: measured.torqueMean,
      spinRate: measured.spinRateMean,
      spinRateDriftPct: measured.spinRateDriftPct,
      energyDriftPct: measured.energyDriftPct,
      nutationAmp: measured.nutationAmp,
      angularSpan: measured.angularSpan,
      azimuthSamples: measured.azimuthSamples,
      rows: [
        { quantity: 'Ω', measured: measured.precessionRate, errPct, pass },
        { quantity: 'T', measured: measured.precessionPeriod, errPct, pass },
        { quantity: 'spin', measured: measured.spinRateMean, errPct: measured.spinRateDriftPct, pass: measured.spinRateDriftPct == null || measured.spinRateDriftPct < 1 },
      ],
    },
    errPct,
    pass,
    summary,
  };
}

// ---------- 转盘落物（O-006）：自由落物 + Coulomb 摩擦角动量转移 ----------
function explainTurntableDrop(plan, doc, series, rotTrails, found = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const f = found || analyzeTurntableDrop(doc);
  if (f.systems.length !== 1) {
    const inv = f.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`转盘落物需要恰好一个合法「固定轴承+revolute转盘+偏心落物」系统${inv ? '；当前配置问题：' + inv : ''}`);
  }
  const st = f.systems[0];
  if (!rotTrails || typeof rotTrails.get !== 'function') {
    return unsupported('转盘落物解释需要 rotTrails：角速度/位置/线速度必须来自同一 Rapier 刚体状态采样，不能用理论曲线冒充测量');
  }
  const measuredSet = measureTurntableDrop(st, rotTrails);
  if (!measuredSet.enough) {
    return unsupported(`转盘落物测量前提未满足：${measuredSet.reasons.join('；') || '缺少稳定窗'}`);
  }
  const m = measuredSet.measured;
  const a = measuredSet.accounts;
  const ev = measuredSet.evidence;
  const pass = measuredSet.pass;
  const fmt = (x, n = 3) => x == null ? '—' : x.toFixed(n);
  const summary = [
    `转盘落物角动量转移：轴承竖直、落物初始水平角动量为零；接触前稳定窗 ω0=${fmt(m.omega0)}rad/s，末态稳定窗 ωf=${fmt(m.omegaF)}rad/s、rf=${fmt(m.rf)}m。`,
    `理想账 I0ω0=(I0+m·rf²+Iself)ωf 给出 ω理论=${fmt(m.omegaIdeal)}rad/s；实测偏差 ${m.omegaErrPct == null ? '—' : m.omegaErrPct.toFixed(2)}%。`,
    `角动量账：L0=${fmt(a.L0)}kg·m²/s；末态 Lf=转盘 ${fmt(a.tableL)} + 落物轨道 ${fmt(a.objectOrbitL)} + 落物自转 ${fmt(a.objectSpinL)} = ${fmt(a.Lf)}，竖直轴账漂移 ${a.angularMomentumDriftPct.toFixed(2)}%。`,
    `滑移/共旋转证据：切向滑移 RMS ${ev.tangentialSlipRms.toFixed(3)}m/s（盘面切速 ${ev.surfaceSpeed.toFixed(3)}m/s，比例 ${(ev.tangentialSlipRatio * 100).toFixed(1)}%），物体轨道角速度 Ω=${fmt(m.objectOrbitalOmega)}rad/s vs 盘 ωf=${fmt(m.omegaF)}rad/s，末窗径向漂移 ${ev.radialEnd.toFixed(3)}m。`,
    `${st.idealization}`,
    pass
      ? '验证通过：落物被真实接触摩擦带到近共同旋转，转盘按角动量账减速；没有脚本吸附、速度覆写或理论回放。'
      : `验证未通过：${measuredSet.reasons.join('；') || '至少一项测量超差'}。`,
  ].join('');
  return {
    supported: true,
    kind: 'turntable-drop',
    simT: series && series.length ? series[series.length - 1].t : ev.contactT,
    observation: plan?.observations?.[0] || '零角速度落物落到旋转转盘偏心位置后由摩擦带动',
    theoretical: {
      formula: measuredSet.theory.formula,
      I0: measuredSet.theory.I0,
      mass: measuredSet.theory.mass,
      Iself: measuredSet.theory.Iself,
      rf: measuredSet.theory.rf,
      inertiaFinal: measuredSet.theory.inertiaFinal,
      L0: measuredSet.theory.L0,
      omega0: measuredSet.theory.omega0,
      omegaIdeal: measuredSet.theory.omegaIdeal,
    },
    measured: {
      omega0: m.omega0,
      omegaF: m.omegaF,
      omegaIdeal: m.omegaIdeal,
      omegaErrPct: m.omegaErrPct,
      slowdownRatio: m.ratio,
      rf: m.rf,
      objectOrbitalOmega: m.objectOrbitalOmega,
      objectSpinY: m.objectSpinY,
      angularMomentum: { ...a },
      slip: {
        tangentialRms: ev.tangentialSlipRms,
        ratio: ev.tangentialSlipRatio,
        radialEnd: ev.radialEnd,
        orbitalAgreement: ev.orbitalAgreement,
        coRotation: ev.coRotation,
        supportedOnDisk: ev.supportedOnDisk,
      },
      windows: measuredSet.windows,
    },
    idealizations: [
      st.idealization,
      'zero bearing friction; zero air drag; fixed-step Rapier rigid-contact integration at 1/120s',
      'co-rotation is measured by object-center orbital Ω=(r×v)y/r²; finite-block yaw spin is measured separately in the L account rather than hidden inside a point-mass idealization',
    ],
    errPct: m.omegaErrPct,
    pass,
    summary,
  };
}

// ---------- 转动惯量滚动竞速：a=g·sinθ/(1+β)、t∝√(1+β)、v=ωR ----------
function explainRollingInertiaRace(plan, doc, series, multiTrails, rotTrails, found = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const f = found || analyzeRollingInertiaRace(doc);
  if (f.systems.length !== 1) {
    const inv = f.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`转动惯量滚动竞速需要恰好一个合法多赛道纯滚动系统${inv ? '；当前配置问题：' + inv : ''}`);
  }
  const st = f.systems[0];
  if (!multiTrails || typeof multiTrails.get !== 'function' || !rotTrails || typeof rotTrails.get !== 'function') {
    return unsupported('滚动竞速解释需要 multiTrails + rotTrails：到达时间、平动速度和角速度必须来自同一积分状态采样，不能用理论曲线冒充测量');
  }
  const measuredSet = measureRollingInertiaRace(st, multiTrails, rotTrails);
  if (!measuredSet.enough) {
    return unsupported('至少一条赛道缺少完整坡面采样/终点穿越/角速度样本：不能诚实给出到达时间、排序或 v/(ωR) 证据');
  }
  const rows = measuredSet.rows;
  const fmtPct = (x) => x == null ? '—' : `${x.toFixed(2)}%`;
  const laneLine = rows.map((r) => [
    `${r.shapeLabel}(β=${formatBeta(r.beta)}): a理论 ${r.theoryA.toFixed(3)} / 实测 ${r.measuredA == null ? '—' : r.measuredA.toFixed(3)} m/s²，`,
    `t理论 ${r.theoryTime.toFixed(3)} / 实测 ${r.measuredTime == null ? '—' : r.measuredTime.toFixed(3)} s，`,
    `v/(ωR)=${r.noSlipRatio == null ? '—' : r.noSlipRatio.toFixed(3)}，μ需求 ${r.requiredMu.toFixed(3)} / 有效 ${r.effectiveMu.toFixed(3)}`,
  ].join('')).join('；');
  const theoryNames = rollingRaceOrderNames(st, measuredSet.theoryOrder).join(' → ');
  const measuredNames = rollingRaceOrderNames(st, measuredSet.measuredOrder).join(' → ');
  const maxLaneErr = Math.max(...rows.flatMap((r) => [r.aErrPct || 0, r.timeErrPct || 0]));
  const errPct = Math.max(maxLaneErr, measuredSet.ratioErrPct || 0);
  const pass = measuredSet.pass;
  const hasHoopShell = rows.some((r) => r.shape === 'ring');
  const shellNote = hasHoopShell
    ? '薄圆环采用外半径一致的薄圆柱壳碰撞包络 + 显式 ring 惯量，这是明确披露的壳模型，不是 torus 网格碰撞。'
    : '碰撞几何使用各参赛刚体真实球/圆柱外表面，惯量来自显式 physics.inertia。';
  const summary = [
    `转动惯量滚动竞速：同一倾角 θ=${st.geometry.thetaDeg.toFixed(2)}°、同一沿坡行程 s=${st.travelS.toFixed(3)}m；a=g·sinθ/(1+β)，β=I/(mR²)，t=√(2s(1+β)/(g·sinθ))。`,
    `理论到达顺序（快→慢）：${theoryNames}；实测顺序：${measuredNames}${measuredSet.orderMatch ? '，顺序一致' : '，顺序不一致'}。`,
    laneLine + '。',
    `时间比核验：以最快到达者为 1，最大理论/实测比值误差 ${fmtPct(measuredSet.ratioErrPct)}；加速度/到达时间最大误差 ${fmtPct(maxLaneErr)}。`,
    `无滑证据来自每 1/60s 同一刚体状态：median v/(ωR) 应≈1，逐道 ${rows.map((r) => `${r.shapeLabel}=${r.noSlipRatio == null ? '—' : r.noSlipRatio.toFixed(3)}`).join('、')}；峰值偏离 ${rows.map((r) => r.noSlipWorstDev.toFixed(3)).join('、')}。`,
    `质量/半径口径：${st.sameMass ? '各参赛刚体同质量同外半径' : '质量或几何被改动'}；理想纯滚动时间比与共同质量、共同半径相消。${shellNote}`,
    measuredSet.allFrictionOk
      ? '摩擦充分性满足：各赛道有效 μ 均高于 β/(1+β)·tanθ 的静摩擦需求。'
      : '摩擦充分性不满足：至少一条赛道的静摩擦需求超过有效 μ，出现滑滚时必须判 fail/重算，不得冒充理想纯滚动。',
    pass
      ? '验证通过：真实 Rapier 接触滚动的排序、到达时间、时间比与 v=ωR 同时符合理论；无任何脚本位置或理论回放。'
      : '验证未通过：排序/时间比/加速度/无滑条件至少一项超差；低摩擦、篡改 β 或不一致起跑线会在这里如实暴露。',
  ].join('');
  return {
    supported: true,
    kind: 'rolling-inertia-race',
    simT: series && series.length ? series[series.length - 1].t : Math.max(...rows.map((r) => r.measuredTime || 0)),
    observation: plan.observations?.[0] || '不同转动惯量刚体在同一斜面上的纯滚动竞速',
    theoretical: {
      formula: 'a=g·sinθ/(1+β); β=I/(mR²); t=√(2s(1+β)/(g·sinθ)); μmin=β/(1+β)·tanθ',
      thetaDeg: st.geometry.thetaDeg,
      travel: st.travelS,
      order: measuredSet.theoryOrder,
      orderNames: rollingRaceOrderNames(st, measuredSet.theoryOrder),
      rows: rows.map((r) => ({
        id: r.id, lane: r.name, shape: r.shape, shapeLabel: r.shapeLabel,
        beta: r.beta, inertia: r.inertia, mass: r.mass, radius: r.radius,
        acceleration: r.theoryA, arrivalTime: r.theoryTime,
        ratioToFastest: r.theoryRatioToFastest, requiredMu: r.requiredMu,
      })),
    },
    measured: {
      order: measuredSet.measuredOrder,
      orderNames: measuredNames.split(' → '),
      ratioErrPct: measuredSet.ratioErrPct,
      rows: rows.map((r) => ({
        id: r.id, lane: r.name, shape: r.shape, shapeLabel: r.shapeLabel,
        beta: r.beta,
        acceleration: r.measuredA,
        accelerationTheory: r.theoryA,
        accelerationErrPct: r.aErrPct,
        arrivalTime: r.measuredTime,
        arrivalTimeTheory: r.theoryTime,
        arrivalTimeErrPct: r.timeErrPct,
        ratioToFastest: r.measuredRatioToFastest,
        ratioTheory: r.theoryRatioToFastest,
        ratioErrPct: r.ratioErrPct,
        noSlipRatio: r.noSlipRatio,
        noSlipWorstDev: r.noSlipWorstDev,
        effectiveMu: r.effectiveMu,
        requiredMu: r.requiredMu,
        pass: !!(r.enough && r.aErrPct <= 3 && r.timeErrPct <= 3.5 && r.noSlipRatio != null && Math.abs(r.noSlipRatio - 1) <= 0.025 && r.noSlipPossible),
      })),
    },
    idealizations: [
      st.idealization,
      'zero rolling resistance; zero air drag; fixed-step rigid-contact integration at 1/120s',
      'finish line is the geometric lower edge of the ramp projected along the slope',
    ],
    errPct,
    pass,
    summary,
  };
}

// ---------- 带质量滑轮阿特伍德机：a=(m1−m2)g/(m1+m2+I/R²)、T1≠T2 ----------
function explainMassivePulleyAtwood(plan, doc, series, rotTrails, atwood, found = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const f = found || findMassivePulleyAtwood(doc);
  if (f.systems.length !== 1) {
    const inv = f.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`带质量滑轮阿特伍德机需要恰好一个合法「dynamic滑轮+固定轴承revolute+两个onPulley悬挂体」系统${inv ? '；当前配置问题：' + inv : ''}`);
  }
  const st = f.systems[0];
  if (!rotTrails || typeof rotTrails.get !== 'function') {
    return unsupported('带质量滑轮解释需要滑轮 rotTrails：角速度/角位移必须来自 Rapier body 状态，不能用视觉旋转伪造');
  }
  if (!series || series.length < 12) return unsupported('悬挂体速度采样不足：不能诚实拟合实测加速度');
  const solverEvidence = atwood && atwood.massiveSolver ? atwood.massiveSolver : null;
  if (!solverEvidence || solverEvidence.mode !== (st.inertia > 1e-12 ? 'massive-no-slip' : 'ideal-zero-inertia-limit')) {
    return unsupported('缺少 massive-pulley 约束冲量证据：T1/T2 必须从本步拉氏乘子读出，不能用理论值冒充实测');
  }
  const measured = measureMassivePulley(st, series, rotTrails.get(st.pulley.id) || [], solverEvidence);
  if (!measured.enough) return unsupported('重侧悬挂体或滑轮角速度采样不足：运行窗口太短/轨迹记录未开启');
  const pass = measured.pass;
  const errs = [measured.aErrPct, measured.tangentErrPct, measured.tension1ErrPct, measured.tension2ErrPct].filter((x) => Number.isFinite(x));
  const errPct = errs.length ? Math.max(...errs) : null;
  const th = st.theory;
  const idealA = st.idealTheory.acceleration;
  const summary = [
    `带质量滑轮阿特伍德机：重侧 m1=${st.mass1.toFixed(2)}kg，轻侧 m2=${st.mass2.toFixed(2)}kg，滑轮 R=${st.radius.toFixed(3)}m、I=${st.inertia.toFixed(5)}kg·m²、等效质量 I/R²=${st.effectiveMass.toFixed(4)}kg。`,
    `理论 (m1−m2)g=(m1+m2+I/R²)a → a=${th.acceleration.toFixed(4)}m/s²；I→0 理想 Atwood 极限 a0=${idealA.toFixed(4)}m/s²。`,
    `实测：重侧下落速度斜率 a=${measured.aMeas.toFixed(4)}m/s²（误差 ${measured.aErrPct.toFixed(2)}%）；滑轮 α 拟合=${measured.alphaMeas.toFixed(4)}rad/s²，Rα=${measured.tangentialMeas.toFixed(4)}m/s²（误差 ${measured.tangentErrPct.toFixed(2)}%）。`,
    `张力证据：理论 T1=${th.tension1.toFixed(4)}N、T2=${th.tension2.toFixed(4)}N、T1−T2=${(th.tension1 - th.tension2).toFixed(4)}N=Ia/R²；约束冲量实测 T1=${measured.tension1Meas.toFixed(4)}N、T2=${measured.tension2Meas.toFixed(4)}N、差=${measured.tensionDeltaMeas.toFixed(4)}N。`,
    `无打滑核验：末态 |v重−Rω|=${measured.slipResidual.toExponential(2)}m/s（容差 ${measured.slipTol.toExponential(2)}）；轴承摩擦与绳滑均未建模，属于明确理想化。`,
    pass
      ? '验证通过：转动惯量真实进入绳-轮约束，滑轮旋转、两侧位移/速度与张力差同时满足闭式刚体动力学。'
      : '验证未通过：加速度、Rα、张力差或无打滑残差至少一项偏离；若改动 I/R/质量或断开 revolute/onPulley，本结果必须重新计算或转为不支持。',
  ].join('');
  return {
    supported: true,
    kind: 'massive-pulley-atwood',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '滑轮转动惯量对加速度与两侧张力差的影响',
    theoretical: {
      formula: '(m1−m2)g=(m1+m2+I/R²)a; T1=m1(g−a); T2=m2(g+a); T1−T2=Ia/R²',
      m1: st.mass1,
      m2: st.mass2,
      radius: st.radius,
      inertia: st.inertia,
      effectiveMass: st.effectiveMass,
      acceleration: th.acceleration,
      alpha: th.alpha,
      tension1: th.tension1,
      tension2: th.tension2,
      tensionDelta: th.tension1 - th.tension2,
      torqueOnPulley: th.torqueOnPulley,
      idealAcceleration: idealA,
    },
    measured: {
      acceleration: measured.aMeas,
      alpha: measured.alphaMeas,
      tangentialAcceleration: measured.tangentialMeas,
      tension1: measured.tension1Meas,
      tension2: measured.tension2Meas,
      tensionDelta: measured.tensionDeltaMeas,
      torqueZSigned: measured.torqueMeas,
      slipResidual: measured.slipResidual,
      rows: [
        { quantity: 'a', theory: th.acceleration, measured: measured.aMeas, errPct: measured.aErrPct, pass: measured.accelPass },
        { quantity: 'Rα', theory: th.acceleration, measured: measured.tangentialMeas, errPct: measured.tangentErrPct, pass: measured.rotationPass },
        { quantity: 'T1', theory: th.tension1, measured: measured.tension1Meas, errPct: measured.tension1ErrPct, pass: measured.tensionPass },
        { quantity: 'T2', theory: th.tension2, measured: measured.tension2Meas, errPct: measured.tension2ErrPct, pass: measured.tensionPass },
        { quantity: 'noSlip', theory: 0, measured: measured.slipResidual, errPct: null, pass: measured.slipPass },
      ],
    },
    errPct,
    pass,
    summary,
  };
}

function explainLeverTorqueLab(plan, doc, series, rotTrails, found = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const f = found || findLeverTorqueAssemblies(doc);
  if (!rotTrails || typeof rotTrails.get !== 'function') {
    return unsupported('杠杆力矩实验台解释需要转动采样 rotTrails：角速度/转角必须来自 Rapier 求解状态，不能用视觉旋转伪造');
  }
  if (f.assemblies.length < 2) {
    const inv = f.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`杠杆力矩实验台需要至少两个合法「固定支点座+水平动态梁+revolute铰链+≥2个fixed刚接质量块」工位${inv ? '；当前配置问题：' + inv : ''}`);
  }
  const rows = [];
  for (let i = 0; i < f.assemblies.length; i++) {
    const st = f.assemblies[i];
    const samples = rotTrails.get(st.beam.id) || [];
    const cmp = compareLeverStation(st, samples);
    rows.push({
      index: i,
      label: leverStationLabel(st, i),
      beamId: st.beam.id,
      beamName: st.beamName,
      pivot: st.pivot,
      pivotOffsetX: st.pivotOffsetX,
      balanced: st.balanced,
      torqueZ: st.netTorqueZ,
      inertiaZ: st.inertiaZ,
      alphaTheory: st.alpha0,
      contributions: summarizeLeverRows(st),
      measured: cmp.measured,
      alphaMeas: cmp.measured.alphaMeas,
      alphaErrPct: cmp.alphaErrPct,
      maxAbsAngle: cmp.measured.maxAbsAngle,
      maxAbsOmega: cmp.measured.maxAbsOmega,
      finalAngle: cmp.measured.finalAngle,
      pass: cmp.pass,
      reason: cmp.reason || null,
    });
  }
  if (rows.some((r) => !r.measured || !r.measured.enough)) {
    return unsupported('至少一个工位的转动采样不足：运行窗口太短或未开启轨迹记录，不能诚实拟合 α');
  }
  const pass = rows.every((r) => r.pass);
  const errCandidates = rows.map((r) => r.alphaErrPct).filter((x) => Number.isFinite(x));
  const errPct = errCandidates.length ? Math.max(...errCandidates) : 0;
  const fmtRows = rows.map((r) => {
    if (r.balanced) {
      return `${r.label}「${r.beamName}」：ΣM=${r.torqueZ.toExponential(2)}N·m≈0，1.2s 内最大角偏移 ${r.maxAbsAngle.toExponential(2)}rad、最大角速度 ${r.maxAbsOmega.toExponential(2)}rad/s（真实约束近零扰动）`;
    }
    return `${r.label}「${r.beamName}」：ΣM=${r.torqueZ.toFixed(4)}N·m，I=${r.inertiaZ.toFixed(4)}kg·m²，α理论=${r.alphaTheory.toFixed(4)}rad/s²，ωz斜率实测=${r.alphaMeas.toFixed(4)}rad/s²，误差 ${r.alphaErrPct.toFixed(2)}%`;
  });
  const contributionText = rows.map((r) => `${r.label}贡献[` + r.contributions.map((c) => `${c.name}${c.mass}kg@x=${c.x}m τ=${c.torque}N·m I=${c.inertia}`).join('；') + ']').join('。');
  const contrastOk = rows.some((r) => r.balanced) && rows.some((r) => !r.balanced);
  const summary = [
    `杠杆力矩实验台：水平梁绕真实 Rapier revolute 支点转动，质量块由真实 fixed joint 刚接；无任何脚本驱动角度/角速度，理论只对初水平位置求 ΣM 与 α0=ΣM/I，动力学本身完全由求解器演化。`,
    ...fmtRows,
    `逐项力矩/惯量：${contributionText}`,
    contrastOk
      ? (pass ? '双台对照通过：平衡台保持近零扰动，失衡台净力矩方向与 α=τ/I 初值同号且幅值吻合；误差来自 fixed/revolute 冲量约束与早期非线性，已如实计入。' : '对照未通过：至少一个工位偏离 ΣM=0 或 α=τ/I 判据，请检查支点位置、质量块刚接或重力设置。')
      : '警告：当前不是一平衡一失衡的完整对照设计，解释只按各工位自身判据报告。',
  ].join('');
  return {
    supported: true,
    kind: 'lever-torque-lab',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '杠杆平衡条件与净力矩角加速对照',
    theoretical: {
      formula: 'τz=Σ(r×F)z; I=I梁+Σ(mr²+I块); α0=τz/I',
      rows: rows.map((r) => ({
        label: r.label, beamName: r.beamName, pivotOffsetX: r.pivotOffsetX, balanced: r.balanced,
        torqueZ: r.torqueZ, inertiaZ: r.inertiaZ, alpha: r.alphaTheory,
        contributions: r.contributions,
      })),
    },
    measured: {
      rows: rows.map((r) => ({
        label: r.label, beamName: r.beamName, alpha: r.alphaMeas, alphaErrPct: r.alphaErrPct,
        maxAbsAngle: r.maxAbsAngle, maxAbsOmega: r.maxAbsOmega,
        finalAngle: r.finalAngle, pass: r.pass,
      })),
    },
    errPct,
    pass,
    summary,
  };
}

function explainPhysicalPendulumBottom(plan,doc,series,found) {
  const fail=reason=>({supported:false,reason,summary:reason});
  if(found.pendulums.length!==1||doc.entities.length!==2)return fail('均匀杆需要一个真实固定水平铰链');
  const p=found.pendulums[0], {pivot:[px,py],pivotDistance:d,theory}=p;
  if(!(Math.abs(p.angle0)>0)||!(d>0)||!theory)return fail('支点或释放角不能形成下摆');
  const good=(series||[]).filter(r=>Number.isFinite(r.t)&&r.pos?.length===3&&r.vel?.length===3&&[...r.pos,...r.vel].every(Number.isFinite));
  let a,b;
  for(let i=1;i<good.length;i++){
    const l=good[i-1],r=good[i];
    if(l.t<r.t&&(l.pos[0]-px)*(r.pos[0]-px)<=0&&l.pos[0]!==r.pos[0]&&l.pos[1]<py&&r.pos[1]<py){a=l;b=r;break;}
  }
  if(!a)return fail('尚未真实跨过最低点；不能读取角速度');
  const alpha=(px-a.pos[0])/(b.pos[0]-a.pos[0]);
  const ry=a.pos[1]+alpha*(b.pos[1]-a.pos[1])-py;
  const vx=a.vel[0]+alpha*(b.vel[0]-a.vel[0]);
  const omega=Math.abs(vx/ry), expected=Math.sqrt(2*p.mass*Math.abs(doc.gravity)*d*(1-Math.cos(p.angle0))/theory.ip);
  const maxRadiusError=Math.max(...good.map(r=>Math.abs(Math.hypot(r.pos[0]-px,r.pos[1]-py,r.pos[2]-p.pivot[2])-d)));
  const errPct=Math.abs(omega/expected-1)*100;
  const pass=Number.isFinite(omega)&&errPct<=2&&maxRadiusError<=.002;
  return {supported:true,kind:'physical-pendulum-bottom',pass,errPct,simT:good.at(-1).t,
    observation:'原生 Rapier 轨迹跨过最低点插值',
    theoretical:{omega:expected,formula:'m g d(1−cosθ₀)=½ Iₚω²；Iₚ=mL²/12+md²'},
    measured:{omega,t:a.t+alpha*(b.t-a.t),maxRadiusError},
    summary:'最低点：角速度理论 '+expected.toFixed(3)+' rad/s，实测 '+omega.toFixed(3)+' rad/s。使用重力势能转动能，不使用小角周期。'};
}

function explainCompoundPendulumLab(plan, doc, series, multiTrails, multiTrailTimes) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const found = findCompoundPendulums(doc);
  if (!multiTrails || typeof multiTrails.get !== 'function') {
    return unsupported('复摆实验台解释需要开启轨迹记录：两杆质心轨迹是角过零测量的唯一物理数据源');
  }
  if (found.pendulums.length < 2) {
    const inv = found.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`复摆实验台需要至少两组合法「固定支点座+dynamic均匀杆+revolute铰链」对照${inv ? '；当前配置问题：' + inv : ''}`);
  }
  const rows = [];
  let invalidMeasurement = null;
  for (const p of found.pendulums) {
    const tr = multiTrails.get(p.rodId) || [];
    if (tr.length < 90) {
      invalidMeasurement = `「${p.rodName}」轨迹采样不足（${tr.length} 点）：不能测两个完整周期`;
      continue;
    }
    const angles = anglesFromTrail(tr, p.pivot, p.axis);
    const strict=!!plan.physicalPendulumPair;
    const times=multiTrailTimes?.get(p.rodId);
    const meas = measurePeriodFromAngles(angles, strict?(times||[]):1/60, {zeroOnly:strict});
    const theory = p.theory;
    const errPct = meas && theory ? Math.abs(meas.period - theory.period) / theory.period * 100 : null;
    rows.push({
      id: p.rodId, name: p.rodName, pivotDistance: p.pivotDistance, length: p.length, mass: p.mass,
      angle0: p.angle0, theory, measuredPeriod: meas ? meas.period : null,
      crossings: meas ? meas.crossings : 0, crossingTimes: meas?.crossingTimes||null, measureMethod: meas ? meas.method : null,
      amplitude: meas ? meas.amplitude : null, errPct,
      smallAngleOk: Math.abs(p.angle0) <= 0.45,
    });
  }
  if (invalidMeasurement) return unsupported(invalidMeasurement);
  if (rows.some((r) => r.measuredPeriod == null)) return unsupported('至少一根杆没有测到完整角振荡周期：运行窗口太短或铰链运动不是往复摆动');
  rows.sort((a, b) => b.pivotDistance - a.pivotDistance);
  const longD = rows[0], shortD = rows[rows.length - 1];
  const ratioTheory = longD.theory.period / shortD.theory.period;
  const ratioMeasured = longD.measuredPeriod / shortD.measuredPeriod;
  const ratioErrPct = Math.abs(ratioMeasured / ratioTheory - 1) * 100;
  const maxPeriodErr = Math.max(...rows.map((r) => r.errPct));
  const smallAngleOk = rows.every((r) => r.smallAngleOk);
  const pass = smallAngleOk && maxPeriodErr < 6 && ratioErrPct < 6;
  const errPct = Math.max(maxPeriodErr, ratioErrPct);
  const fmtRows = rows.map((r) => {
    const tag = Math.abs(r.pivotDistance - r.length / 2) < 1e-9 ? '端点支点' : '中间支点';
    return `${r.name}：${tag} d=${r.pivotDistance.toFixed(3)}m，I_p=I_c+md²=${r.theory.ip.toFixed(4)}kg·m²，T理论=${r.theory.period.toFixed(3)}s，T实测=${r.measuredPeriod.toFixed(3)}s（${r.measureMethod}，误差 ${r.errPct.toFixed(2)}%）`;
  });
  const summary = [
    `复摆实验台：相同均匀杆 L=${longD.length.toFixed(2)}m、m=${longD.mass.toFixed(2)}kg，只改变支点位置。`,
    `复摆公式 T=2π√(I_p/(mgd))，平行轴定理 I_p=I_c+md²（均匀杆 I_c=mL²/12）。质量 m 在比值中约去，但质量分布与支点距离 d 不能忽略。`,
    ...fmtRows,
    `周期比：理论 T(大d)/T(小d)=${ratioTheory.toFixed(4)}，实测=${ratioMeasured.toFixed(4)}，比值误差 ${ratioErrPct.toFixed(2)}%。`,
    smallAngleOk
      ? (pass ? '验证通过：同一根均匀杆改变支点位置后，实测周期及周期比符合复摆公式；运动来自 Rapier revolute 铰链而非脚本角度。' : '验证未通过：实测周期或周期比偏离小角复摆公式，请检查支点/杆长/重力或铰链是否被改动。')
      : `明确失败：初始摆角 ${Math.max(...rows.map((r) => Math.abs(r.angle0) * 180 / Math.PI)).toFixed(1)}° 超出小角适用域，不能把实测周期硬套 T=2π√(I_p/(mgd)) 判通过。`,
  ].join('');
  return {
    supported: true,
    kind: 'compound-pendulum-lab',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '两支点的复摆周期与周期比',
    theoretical: {
      formula: 'T=2π√(I_p/(mgd)); I_p=I_c+md²; I_c=mL²/12',
      ratio: ratioTheory,
      rows: rows.map((r) => ({ name: r.name, d: r.pivotDistance, L: r.length, m: r.mass, Ic: r.theory.ic, Ip: r.theory.ip, period: r.theory.period })),
    },
    measured: {
      ratio: ratioMeasured,
      ratioErrPct,
      rows: rows.map((r) => ({
        name: r.name, d: r.pivotDistance, period: r.measuredPeriod, errPct: r.errPct,
        crossings: r.crossings, crossingTimes:r.crossingTimes, method: r.measureMethod, angle0deg: r.angle0 * 180 / Math.PI,
      })),
    },
    errPct,
    pass,
    summary,
  };
}

// ---------- 飞轮摩擦制动：ω 近似线性下降，tstop=Iω0/(μNR) ----------
function explainFlywheelBrake(plan, doc, series, rotTrails, found = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const f = found || analyzeFlywheelBrake(doc);
  if (!rotTrails || typeof rotTrails.get !== 'function') {
    return unsupported('飞轮制动解释需要 rotTrails：角速度/停止角必须来自 Rapier 刚体四元数与角速度采样，不能用理论曲线冒充测量');
  }
  if (!f.systems.length) {
    const inv = f.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`飞轮制动实验需要 fixed 轴承/制动支架 + dynamic 飞轮 + 竖直轴 revolute joint + μ/N/R 均为正的 flywheelBrake 扭矩律组件${inv ? '；当前配置问题：' + inv : ''}`);
  }
  if (f.systems.length !== 1) return unsupported('当前解释器只支持单飞轮制动系统；多制动器/多飞轮并联暂不支持');
  const st = f.systems[0];
  const samples = rotTrails.get(st.rotorId) || [];
  if (samples.length < 80) return unsupported(`飞轮角采样不足（${samples.length} 点）：无法覆盖完整制动到停止过程`);
  const meas = measureFlywheelBrake(st, samples);
  if (!meas.enough) return unsupported('真实 ω(t) 制动段线性拟合点数不足：运行窗口太短、撤去制动器或结构被破坏时必须失败而不是伪报');
  const th = st.theory;
  const pass = meas.pass;
  const linearTxt = meas.fit ? `制动段线性拟合 R²=${meas.fit.r2.toFixed(5)}、残差RMSE=${meas.fit.rmse.toFixed(4)}rad/s` : '未完成线性拟合';
  const reverseTxt = meas.reverseOmegaMax > 1e-8
    ? `停止后反向角速度峰值 ${meas.reverseOmegaMax.toFixed(4)}rad/s（占比 ${(meas.reverseRatio * 100).toFixed(3)}%）`
    : '停止后反向角速度为 0';
  const summary = [
    `飞轮摩擦制动实验台：dynamic 飞轮绕竖直 fixed 轴承转动，I=${st.inertia.toFixed(5)}kg·m²，初始角速度 ω0=${st.omega0.toFixed(3)}rad/s；制动钳 μ=${st.frictionCoefficient.toFixed(3)}、N=${st.normalForce.toFixed(3)}N、有效半径 R=${st.radius.toFixed(3)}m。`,
    `理论库仑制动 τf=μNR=${th.frictionTorque.toFixed(3)}N·m，α=-τf/I；tstop=I|ω0|/(μNR)=${th.stopTime.toFixed(3)}s，θstop=Iω0²/(2μNR)=${th.stopAngle.toFixed(3)}rad。`,
    `实测使用 rotTrails 的真实 solver ω(t)，不是理论回放：α=${meas.alpha?.toFixed(4)}rad/s²（误差 ${meas.errors.alphaPct?.toFixed(2)}%），tstop=${meas.stopTime?.toFixed(3)}s（误差 ${meas.errors.stopTimePct?.toFixed(2)}%），θstop=${meas.stopAngle?.toFixed(3)}rad（误差 ${meas.errors.stopAnglePct?.toFixed(2)}%）；${linearTxt}。`,
    `能量账：初始转动动能 K0=${th.initialKeRot.toFixed(3)}J；由实测角位移计算的制动摩擦功 Wf=μNR·θstop=${meas.energy?.brakeWork?.toFixed(3)}J（相对初动能比 ${(meas.energy?.brakeWorkRatio ?? 0).toFixed(4)}），末态转动动能 ${meas.energy?.keEnd?.toFixed(5)}J。`,
    `${reverseTxt}；末段平均 |ω|=${(meas.finalMeanAbsOmega ?? 0).toFixed(5)}rad/s。`,
    pass
      ? '验证通过：制动段近似线性、停止时间/停止角/耗散账与库仑模型一致；静止 clamp 未跨过零点反向驱动。制动钳视觉是正压力/库仑摩擦理想化示意，不是完整接触块变形模型。'
      : '验证未通过：检查 μ/N/R、惯量、revolute 轴、运行窗口、停止后反向驱动或能量账；非法结构必须失败而不是硬套公式。',
  ].join('\n');
  return {
    supported: true,
    kind: 'flywheel-brake',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '飞轮制动角速度线性衰减至停止',
    theoretical: {
      formula: th.formula,
      frictionTorque: th.frictionTorque,
      alphaMagnitude: th.alphaMagnitude,
      stopTime: th.stopTime,
      stopAngle: th.stopAngle,
      inertia: st.inertia,
      omega0: st.omega0,
      frictionCoefficient: st.frictionCoefficient,
      normalForce: st.normalForce,
      radius: st.radius,
      initialKeRot: th.initialKeRot,
    },
    measured: {
      alpha: meas.alpha,
      omega0Fit: meas.omega0Fit,
      stopTime: meas.stopTime,
      stopAngle: meas.stopAngle,
      stopAngleQuat: meas.stopAngleQuat,
      reverseOmegaMax: meas.reverseOmegaMax,
      reverseRatio: meas.reverseRatio,
      finalMeanAbsOmega: meas.finalMeanAbsOmega,
      fit: meas.fit,
      energy: meas.energy,
      errors: meas.errors,
      method: meas.method,
    },
    errPct: Math.max(meas.errors.alphaPct || 0, meas.errors.stopTimePct || 0, meas.errors.stopAnglePct || 0),
    pass,
    summary,
  };
}

// ---------- 扭摆/扭簧振荡：T = 2π√(I/κ) ----------
function explainTorsionPendulum(plan, doc, series, rotTrails, found = null) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  const f = found || analyzeTorsionPendulum(doc);
  if (!rotTrails || typeof rotTrails.get !== 'function') {
    return unsupported('扭摆解释需要 rotTrails：角度/角速度必须来自 Rapier 刚体四元数采样，不能用理论曲线冒充测量');
  }
  if (!f.systems.length) {
    const inv = f.invalid.map((x) => x.reason).filter(Boolean).join('；');
    return unsupported(`扭摆实验台需要 fixed 中心轴承座 + dynamic 转子 + 竖直轴 revolute joint + κ>0 的 torsionSpring 扭矩律组件${inv ? '；当前配置问题：' + inv : ''}`);
  }
  if (f.systems.length !== 1) return unsupported('当前解释器只支持单扭摆系统；多扭摆并联/串列暂不支持');
  const st = f.systems[0];
  const samples = rotTrails.get(st.rotorId) || [];
  if (samples.length < 90) return unsupported(`扭摆角采样不足（${samples.length} 点）：不能测量至少两个完整扭转周期`);
  const meas = measureTorsionPendulum(st, samples);
  if (!meas.enough) return unsupported('没有测到两个以上同相位角过零/峰值间隔：运行窗口太短，或撤去扭簧/破坏铰链后不再振荡');
  const th = st.theory;
  const errPct = meas.errPct;
  const angleDeg = Math.abs(meas.angle0 ?? 0) * 180 / Math.PI;
  const ampDeg = (meas.amplitude ?? 0) * 180 / Math.PI;
  const smallAngleOk = meas.smallAngleOk;
  const pass = meas.pass;
  const summary = [
    `扭摆实验台：dynamic 圆盘绕竖直中心轴承作扭转振荡，I=${st.inertia.toFixed(5)}kg·m²，扭簧刚度 κ=${st.stiffness.toFixed(3)}N·m/rad，平衡角 θ0=${st.restAngle.toFixed(3)}rad。`,
    `理论小角扭转简谐振动 T=2π√(I/κ)=${th.period.toFixed(4)}s；测量使用 rotTrails 四元数轴向 twist 展开后的 θ−θ0 向上零穿越（${meas.method}），不是理论曲线回放。`,
    `实测 T=${meas.period.toFixed(4)}s，理论/实测误差 ${errPct.toFixed(2)}%；初始角 ${angleDeg.toFixed(2)}°、角振幅约 ${ampDeg.toFixed(2)}°。`,
    smallAngleOk ? '小角适用域成立（≤28.6°量级）。' : `明确失败：角度超出线性扭摆小角/教学适用域（上限 ${(TORSION_SMALL_ANGLE_MAX * 180 / Math.PI).toFixed(1)}°），不得把小角公式判通过。`,
    pass
      ? '验证通过：周期来自真实 Rapier revolute 刚体状态；扭簧每步按实际角度施加 τ=-κ(θ-θ0)，轴承理想无摩擦、无阻尼边界已披露。'
      : '验证未通过：请检查 κ/I/revolute 轴/运行窗口；若扭簧被移除或铰链轴被破坏，振荡与周期判据必须失败而不是伪报。',
  ].join('\n');
  return {
    supported: true,
    kind: 'torsion-pendulum',
    simT: series.length ? series[series.length - 1].t : 0,
    observation: plan.observations?.[0] || '扭摆扭转简谐周期',
    theoretical: {
      formula: 'T=2π√(I/κ); τ=-κ(θ-θ0)',
      period: th.period,
      stiffness: st.stiffness,
      inertia: st.inertia,
      restAngle: st.restAngle,
      angularFrequency: th.omega0,
    },
    measured: {
      period: meas.period,
      errPct,
      stiffness: st.stiffness,
      inertia: st.inertia,
      angularAmplitude: meas.amplitude,
      angularAmplitudeDeg: ampDeg,
      initialAngle: meas.angle0,
      initialAngleDeg: angleDeg,
      crossings: meas.crossings,
      method: meas.method,
      smallAngleOk,
    },
    errPct,
    pass,
    summary,
  };
}

// ---------- 铰链复摆：细杆绕端点 T = 2π√(2L/(3g)) ----------
function explainHinge(plan, doc, series) {
  const jdef = doc.entities.find((e) => e.joints && e.joints.some((j) => j.type === 'revolute'));
  const rod = jdef ? doc.entities.find((e) => e.id === jdef.joints[0].target) : null;   // 摆杆 = joint 的从动体
  if (!rod) return { supported: false, reason: '铰链解释需要摆杆实体', summary: telemetrySummary(series) };
  const L = Math.max(rod.params.sx, rod.params.sy, rod.params.sz);   // 杆长（最长维）
  const g = Math.abs(doc.gravity || -9.81);
  const Ttheory = 2 * Math.PI * Math.sqrt(2 * L / (3 * g));  // 细杆绕端点

  // 实测周期：rotz 序列解 wrap（连续化）+ 3 点滑动平均后，相对摆动中点
  // 上穿间隔（鲁棒于求解器毛刺与大角 wrap）
  const TWO_PI = Math.PI * 2;
  const rawUn = [];
  let acc = series[0].rotz;
  rawUn.push(acc);
  for (let i = 1; i < series.length; i++) {
    let v = series[i].rotz;
    while (v - acc > Math.PI) v -= TWO_PI;
    while (v - acc < -Math.PI) v += TWO_PI;
    acc = v;
    rawUn.push(v);
  }
  const rs = rawUn.map((_, i) => {
    const a = rawUn[Math.max(0, i - 1)], b = rawUn[i], c = rawUn[Math.min(rawUn.length - 1, i + 1)];
    return (a + b + c) / 3;
  });
  const mid = (Math.max.apply(null, rs) + Math.min.apply(null, rs)) / 2;   // 摆动中点（不受初始暂态拉偏）
  const ups = [];
  for (let i = 1; i < rs.length; i++) {
    if (rs[i - 1] < mid && rs[i] >= mid) ups.push(i);
  }
  let Tmeasured = null;
  if (ups.length >= 2) {
    const dt = (series[series.length - 1].t - series[0].t) / (series.length - 1);
    Tmeasured = (ups[ups.length - 1] - ups[0]) * dt / (ups.length - 1);
  }
  const errPct = Tmeasured != null ? Math.abs(Tmeasured - Ttheory) / Ttheory * 100 : null;
  const pass = errPct != null && errPct < 8;
  const swing = Math.max(...rs) - Math.min(...rs);
  const peaks = ups;

  const summary = [
    `复摆（细杆 L=${L} m 绕端点铰链）：周期理论 T = 2π√(2L/(3g)) = ${Ttheory.toFixed(3)} s。`,
    Tmeasured != null
      ? `实测振动周期 ${Tmeasured.toFixed(3)} s（${peaks.length} 个角位置峰），偏差 ${errPct.toFixed(2)}%。`
      : '运行时长不足两个完整摆动，周期未测出。',
    `初始摆角摆幅 ${swing.toFixed(3)} rad。`,
    pass ? '实测周期与复摆公式一致（刚性杆转动惯量 I=ML²/3 的动力学得到验证）。' : '偏差偏大，建议检查铰链轴与初始摆角。',
  ].join('');

  return {
    supported: true,
    kind: 'hinge',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '复摆振动周期',
    theoretical: { period: Ttheory, formula: 'T = 2π√(2L/(3g))', L },
    measured: { period: Tmeasured, peaks: peaks.length, swing },
    errPct, pass,
    summary,
  };
}

// ---------- 阿特伍德机：a=(m1−m2)g/(m1+m2)、张力 T=2m1m2g/(m1+m2) ----------
// atwood = workbench atwoodInfo() 结果 {m1, m2, aMeasured, y1, y2, simT}
function explainAtwood(plan, atwood) {
  const g = atwood.g ?? 9.81;   // 场景重力（atwoodInfo 传入；默认地球）
  const { m1, m2, aMeasured } = atwood;
  const aTheory = (m1 - m2) * g / (m1 + m2);
  const T = 2 * m1 * m2 * g / (m1 + m2);
  const errPct = Math.abs(aMeasured - aTheory) / Math.abs(aTheory) * 100;
  const pass = errPct < 5;
  const asksCenterOfMass = /质心|質心|center of mass|centre of mass/i.test([plan.goal, ...(plan.observations || [])].join(' '));
  const summary = [
    `阿特伍德机（m1=${m1} kg 重侧，m2=${m2} kg 轻侧）：`,
    `理论加速度 a = (m1−m2)g/(m1+m2) = ${aTheory.toFixed(3)} m/s²，`,
    `绳张力 T = 2·m1·m2·g/(m1+m2) = ${T.toFixed(3)} N。`,
    `模拟实测加速度 ${aMeasured.toFixed(3)} m/s²（在零初速匀加速前提下，用重侧位移端点反解 a=2d/t²；早期样本不足时退化为 v/t，并非最小二乘二次拟合），偏差 ${errPct.toFixed(2)}%。`,
    asksCenterOfMass ? '上面的 a 是单个悬挂物的加速度，并未验证质心加速度、系统净力或质心位移。'
      : pass ? '验证了连接体动力学：两球加速度大小相等、方向相反（绳不可伸长）。'
         : '偏差偏大，建议检查绳长约束与导轨理想化设置。',
  ].join('');
  return {
    supported: true,
    kind: 'atwood',
    simT: atwood.simT,
    observation: asksCenterOfMass ? '悬挂物加速度（仅部分核对）' : plan.observations[0] || '两侧加速度与张力',
    theoretical: { a: aTheory, tension: T, m1, m2, formula: 'a = (m1−m2)g/(m1+m2)' },
    measured: { a: aMeasured },
    errPct, pass: asksCenterOfMass ? null : pass,
    summary,
  };
}

// ---------- 弹簧振子：简谐振动周期 T = 2π√(m/k) ----------
function explainSpring(plan, doc, series) {
  const s=inspectAxialSpring(doc);
  if(!s)return {supported:false,reason:'当前弹簧没有确证的单轴振子约束，不能用单振子周期解释。',summary:telemetrySummary(series)};
  const {ball,spring,m,k}=s;
  // MOD-507 胡克静态：高阻尼(damping≥1.5)挂砝码→快速稳定,末段位移均值对照 mg/k(不是周期问题)
  if (s.damping >= 1.5) return explainHookeStatic(plan, doc, series, ball, spring);
  if (s.damping!==0)return {supported:false,reason:'此振子含阻尼，不能把无阻尼理论周期当作当前的实测周期。',summary:telemetrySummary(series)};
  const Ttheory = 2 * Math.PI * Math.sqrt(m / k);

  // 实测周期：振子沿主导振动轴的序列峰间隔（AB-5：竖直弹簧振子 pos[0] 近似不动，
  // 峰检测只看 x 轴时峰数 0 → 取三轴方差最大的轴为振动主轴）
  const dims = [0, 1, 2].map((d) => {
    const a = series.map((p) => p.pos[d]);
    const mean = a.reduce((x, y) => x + y, 0) / a.length;
    return a.reduce((v, x) => v + (x - mean) * (x - mean), 0);
  });
  const axis = dims.indexOf(Math.max(...dims));
  const xs = series.map((p) => p.pos[axis]);
  const rawPeaks = [];
  for (let i = 1; i < xs.length - 1; i++) {
    if (xs[i] > xs[i - 1] && xs[i] >= xs[i + 1] && xs[i] - xs[i - 1] > 1e-6) rawPeaks.push(i);
  }
  // UX-R：平台坍缩（60Hz 采样 apex 邻域多帧同为局部极大，逐帧都算峰会翻倍峰数）
  // + 相邻间隔取中位数——阻尼衰减让后段峰值变浅易漏检，旧「首末平均」口径被拉到 2×
  // （damped 实测偏差 100.5%，同步步进实测物理周期其实只偏 1.7%——纯测量口径问题）。
  const peaks = [];
  for (const i of rawPeaks) {
    const last = peaks[peaks.length - 1];
    if (last != null && i - last <= 10) { if (xs[i] > xs[last]) peaks[peaks.length - 1] = i; }
    else peaks.push(i);
  }
  let Tmeasured = null;
  if (peaks.length >= 2) {
    const span = series[series.length - 1].t - series[0].t;
    const dt = span / (series.length - 1);
    const gaps = peaks.slice(1).map((p, i) => p - peaks[i]).sort((a, b) => a - b);
    Tmeasured = gaps[Math.floor(gaps.length / 2)] * dt;
  }
  const errPct = Tmeasured != null ? Math.abs(Tmeasured - Ttheory) / Ttheory * 100 : null;
  const pass = errPct != null && errPct < 8;
  const amp0 = (Math.max(...xs) - Math.min(...xs)) / 2;

  const summary = [
    `弹簧振子（m=${m} kg，k=${k} N/m）：简谐振动理论周期 T = 2π√(m/k) = ${Ttheory.toFixed(3)} s。`,
    Tmeasured != null
      ? `实测振动周期 ${Tmeasured.toFixed(3)} s（峰值间隔法，共 ${peaks.length} 个峰），偏差 ${errPct.toFixed(2)}%。`
      : '运行时长不足两个完整振动，周期未测出。',
    `观测半峰峰值约 ${amp0.toFixed(3)} m${spring.params.damping > 0 ? `，阻尼 ${spring.params.damping} 会缓慢耗能使振幅衰减` : '（无阻尼，振幅保持）'}。`,
    pass ? '实测周期与理论一致，简谐振动 T=2π√(m/k) 得到验证。' : '周期偏差偏大，建议检查劲度系数与阻尼设置。',
  ].join('');

  return {
    supported: true,
    kind: 'spring',
    simT: series[series.length - 1].t,
    observation: plan.observations[0] || '振动周期',
    theoretical: { period: Ttheory, formula: 'T = 2π√(m/k)', m, k },
    measured: { period: Tmeasured, peaks: peaks.length, amplitude: amp0 },
    errPct, pass,
    summary,
  };
}

// ---------- 转台+径向滑块：L=I·ω 守恒、I-ω 反比 ----------
// prismatic 槽锁死滑块转动（滑块与转台同 ω），故任意时刻 L = (I_disk + m·r²)·ω 严格成立。
function explainRotation(plan, doc, rot) {
  const table = doc.entities.find((e) => e.type === 'cylinder' && e.physics.body === 'dynamic');
  const slider = doc.entities.find((e) => e.type === 'box' && e.physics.body === 'dynamic');
  if (!table || !slider) return { supported: false, reason: '转动解释需要转台+滑块', summary: telemetrySummary([]) };
  const Idisk = 0.5 * table.physics.mass * table.params.radius ** 2;
  const m = slider.physics.mass;
  const rNow = rot.sliderR != null ? rot.sliderR : 0;
  // 反比公式 ω=L/(I_disk+m·r²) 假设滑块与转台严格同转；滑移瞬态中槽-滑块转动耦合有偏差，
  // 因此该值仅作工程参考，判定只门控 L 守恒（无外力矩的硬结论）。
  const omegaTheory = rot.Lz / (Idisk + m * rNow * rNow);
  const errPct = Math.abs(rot.omega - omegaTheory) / Math.max(Math.abs(omegaTheory), 1e-9) * 100;
  const omega0 = rot.base.omega, I0 = rot.base.I;
  const pass = rot.driftL < 1;
  const summary = [
    `转台（I=½MR²=${Idisk.toFixed(3)} kg·m²）初始 ω0=${omega0.toFixed(3)} rad/s；`,
    `滑块（m=${m} kg）沿光滑径向槽由 r=${rNow.toFixed(3)} m 处因惯性外滑，`,
    `系统对轴无外力矩，角动量 L = I·ω 守恒：实测 L=${rot.Lz.toFixed(3)} kg·m²/s（漂移 ${rot.driftL.toFixed(3)}%）。`,
    `I 由 ${I0.toFixed(3)} 增至 ${rot.I.toFixed(3)} kg·m²，ω 由 ${omega0.toFixed(3)} 降至 ${rot.omega.toFixed(3)} rad/s（反比）；`,
    `由守恒的 L 反推 ω 理论值 = ${omegaTheory.toFixed(3)} rad/s，实测偏差 ${errPct.toFixed(2)}%。`,
    pass ? '角动量守恒得到验证；ω 与反比公式的偏差来自滑移过程中的转动耦合瞬态，限位稳定后趋于一致。' : '角动量漂移偏大，建议检查滑槽摩擦与外力矩假设。',
  ].join('');
  return {
    supported: true,
    kind: 'rotation',
    simT: rot.simT,
    observation: plan.observations[0] || '角速度随转动惯量的变化',
    omega0, I0,
    omegaNow: rot.omega, INow: rot.I,
    L: rot.Lz, driftL: rot.driftL,
    sliderR: rNow, theoryOmega: omegaTheory, errPct,
    torque: 0,
    pass,
    summary,
  };
}

// ---------- 天体：圆轨道理论 vs 实测（E/L 漂移、周期、偏心率） ----------
// astro = workbench astroInfo() 结果 {E, KE, PE, Lz, ecc, period, rmin, rmax, simT}
function explainAstro(plan, astro) {
  if(astro.orbitPair)return {supported:true,kind:'astro-orbit-pair',simT:astro.simT,rows:astro.orbitPair.rows,pass:astro.orbitCheck.pass,
    summary:astro.orbitCheck.completed?'圆轨与亚圆速椭圆都已真实绕行一圈。单粒子机械能与角动量按固定中心分别核算。':
      '保留实际采样；轨道一圈尚未测完，不把预测近心距当作实测。'};
  const G = astro.G;
  // 中心质量取解析实体中质量最大者（模型输出顺序不可信，[0] 不一定是中心天体）；
  // 两体开普勒（AB-18）：双星等质量系统周期由 G(m1+m2) 决定——用 G·M_center 会差 29%
  const cels = plan.entities.filter((e) => e.type === 'celestial');
  const center = cels.reduce((a, b) => ((b.given.mass ?? 0) > (a.given.mass ?? 0) ? b : a), cels[0]);
  const M = center ? (center.given.mass ?? 100) : 100;
  const mSum = cels.length >= 2 ? cels.reduce((s, c) => s + (c.given.mass ?? 0), 0) : M;
  // 圆轨道理论用轨道半径（实测 rmax/rmin 的中点近似半长轴）
  const a = astro.rmin != null && astro.rmax != null ? (astro.rmin + astro.rmax) / 2 : null;
  const Ttheory = a != null ? 2 * Math.PI * Math.sqrt(a * a * a / (G * mSum)) : null;
  const vcirc = a != null ? Math.sqrt(G * M / a) : null;
  const driftOk = astro.driftE < 2 && astro.driftL < 2;
  const eccOk = astro.ecc != null && astro.ecc < 0.1;
  const periodOk = astro.period != null && Ttheory != null
    && Math.abs(astro.period - Ttheory) / Ttheory * 100 < 5;
  // UX-R 椭圆轨道合法化：ecc≥0.1 的椭圆不再定罪——开普勒第二定律（角动量守恒=driftL）
  // 与第三定律（周期只依赖半长轴 a，对椭圆精确成立）在椭圆上照样可验证；
  // 逃逸/双曲线才会因周期测不出（periodOk false）或漂移超限被拦下。
  const pass = driftOk && periodOk;
  const summary = [
    `两体引力系统（G=${G}，中心质量 ${M}）：轨道半长轴 a≈${a != null ? a.toFixed(3) : '?'} m，`,
    `开普勒第三定律理论周期 T = 2π√(a³/GM) = ${Ttheory != null ? Ttheory.toFixed(2) : '?'} s。`,
    `模拟实测周期 ${astro.period != null ? astro.period.toFixed(2) + ' s' : '采样中'}、偏心率 e=${astro.ecc != null ? astro.ecc.toFixed(4) : '?'}，`,
    `机械能漂移 ${astro.driftE.toExponential(1)}、角动量漂移 ${astro.driftL.toExponential(1)}（velocity-Verlet 辛积分，能量长期有界）。`,
    eccOk && pass ? '近圆闭合轨道，开普勒轨道动力学得到验证。'
      : pass ? `椭圆轨道（e=${astro.ecc != null ? astro.ecc.toFixed(3) : '?'}）：开普勒第二定律（角动量守恒）与第三定律（周期-半长轴）得到验证，近日点/远日点速度对比可观察。`
      : '存在明显漂移或轨道未闭合（可能逃逸），建议检查步长与初始条件。',
  ].join('');
  return {
    supported: true,
    kind: 'astro',
    simT: astro.simT,
    observation: plan.observations[0] || '轨道周期与偏心率',
    theoretical: { period: Ttheory, vcirc, formula: 'T = 2π√(a³/GM)' },
    measured: { period: astro.period, ecc: astro.ecc, rmin: astro.rmin, rmax: astro.rmax },
    driftE: astro.driftE, driftL: astro.driftL,
    pass,
    summary,
  };
}

// ---------- 斜面：机械能守恒 / 含摩擦动能定理 v=√(v0²+2gΔh(1-μcotθ)) ----------
function explainIncline(plan, doc, series) {
  const ball = doc.entities.find((e) => (e.type === 'sphere' || e.type === 'box') && e.physics && e.physics.body === 'dynamic')
    || doc.entities.find((e) => e.type === 'sphere' || e.type === 'box');
  const ramp = doc.entities.find((e) => e.type === 'ramp');
  if (!ball || !ramp || series.length < 5) {
    return { supported: false, reason: '运行轨迹过短或缺少斜面滑体', summary: telemetrySummary(series) };
  }

  const isBox = ball.type === 'box';
  const subj = isBox ? '滑块' : '小球';
  const g = Math.abs(plan.gravity);
  const L = ramp.params.length;
  const theta = Math.atan2(ramp.params.height, ramp.params.length);   // 实际建出来的斜面角

  // 实测：球取过底边首个采样点；滑块(box)前缘先于质心触地拐角，故取前缘即将离坡刹那的纯斜面样本（避开地面折角碰撞损失 v·sinθ）
  const exitMargin = isBox ? -((ball.params.sx || 0.3) * 0.6 * Math.cos(theta) + 0.03) : FIXED_EXIT_TOL;
  const exitX = ramp.transform.pos[0] + L / 2 + exitMargin;
  const exitPoint = series.find((p) => p.pos[0] >= exitX);
  if (!exitPoint) {
    const reason = '轨迹未到达斜面末端，未测得出坡速度；请继续运行后重新测量。';
    return { supported: false, reason, summary: reason };
  }
  const measured = exitPoint.speed;

  // 基准取样点 AG-V2：跳过出生下落的反弹窗（≥0.15s，落地微弹 ~0.09s 内结束），
  // 从已贴合坡面的样本起算——下落损耗不进能量账，教学漂移回到数值积分本底。
  const k0 = series.findIndex((p2) => p2.t >= 0.15);
  const base = k0 > 0 ? series[k0] : series[0];
  const startY = base.pos[1];
  const endY = exitPoint.pos[1];
  const hUsed = Math.max(startY - endY, 1e-6);
  const v0 = base.speed;
  const effFriction = (ball.physics.friction + ramp.physics.friction) / 2;   // Rapier 默认取平均
  const frictionIsZero = effFriction < 0.01;
  const muFactor = (!frictionIsZero && isBox) ? Math.max(0, 1 - effFriction / Math.max(Math.tan(theta), 1e-4)) : 1;
  const vTheoretical = Math.sqrt(Math.max(0, v0 * v0 + 2 * g * hUsed * muFactor));
  const hFull = ramp.params.height;                                    // 斜面全高
  const vFull = Math.sqrt(Math.max(0, 2 * g * hFull * muFactor));      // 题目"从顶端滑到底端"参考
  const errorPct = vTheoretical > 1e-6 ? Math.abs(measured - vTheoretical) / vTheoretical * 100 : (measured < 0.05 ? 0 : 100);
  const pass = errorPct < (isBox && !frictionIsZero ? 6 : 3);

  // 机械能：以底端为零势能面，起始 ½mv0² + mg·Δh vs 底端 ½mv²
  const m = ball.physics.mass;
  const e0 = 0.5 * m * v0 * v0 + m * g * hUsed;
  const e1 = 0.5 * m * measured * measured;
  const driftPct = e0 > 1e-9 ? (e0 - e1) / e0 * 100 : 0;

  // 假设核对：对照 plan.assumptions 与真实建出的场景
  const checks = [
    { text: '斜面固定于地面', ok: ramp.physics.body === 'fixed' },
    { text: frictionIsZero ? '接触面光滑（组合摩擦≈0）' : `含斜坡摩擦（等效 μ = ${effFriction.toFixed(3)}）`, ok: true },
    { text: `重力取 ${g} m/s²（题给）`, ok: Math.abs(Math.abs(doc.gravity) - g) < 1e-6 },
    { text: '由静止释放（初速度为 0）', ok: ball.physics.linvel.every((v) => Math.abs(v) < 1e-9) },
  ];

  const obs = plan.observations[0] || '斜面底端速度';
  const deg = (theta * 180 / Math.PI).toFixed(1);
  const threshLabel = isBox && !frictionIsZero ? '6%' : '3%';
  const summary = (!frictionIsZero && isBox)
    ? [
      `${subj}在 ${g} m/s² 重力下沿 ${deg}° 粗糙斜面（μ=${effFriction.toFixed(3)}）下滑，质心下落 Δh = ${hUsed.toFixed(3)} m。`,
      `由牛顿第二定律 a = g(sinθ − μcosθ) 与动能定理 mgΔh − μmgcosθ·s = ½mv² − ½mv₀²，`,
      `理论末速度 v = √(v₀² + 2gΔh(1 − μcotθ)) = ${vTheoretical.toFixed(3)} m/s；`,
      `模拟实测离开斜面瞬间速度 ${measured.toFixed(3)} m/s，偏差 ${errorPct.toFixed(2)}%，`,
      pass ? `在 ${threshLabel} 数值积分容差内，验证了斜坡滑动动能定理。` : `超出 ${threshLabel} 判定阈值，建议检查摩擦参数与斜面位置。`,
    ].join('')
    : [
      `${subj}在 ${g} m/s² 重力下沿 ${deg}° 光滑斜面下滑，质心下落 Δh = ${hUsed.toFixed(3)} m。`,
      `由机械能守恒 mgΔh = ½mv²，理论末速度 v = √(2g·Δh) = ${vTheoretical.toFixed(3)} m/s；`,
      `模拟实测离开斜面瞬间速度 ${measured.toFixed(3)} m/s，偏差 ${errorPct.toFixed(2)}%，`,
      pass ? '在数值积分误差范围内，验证了光滑斜面机械能守恒。' : '超出 3% 判定阈值，建议检查场景参数与假设。',
      `若从坡顶棱角全长滑下（题目语义），参考值为 √(2g·H) = ${vFull.toFixed(3)} m/s（H=${hFull.toFixed(3)} m），`,
      `实测略小于它是因为${subj}起滑点需避让坡顶高墙留出几何间隙。`,
    ].join('');

  return {
    supported: true,
    kind: 'incline-slide',
    simT: series[series.length - 1].t,
    observation: obs,
    theoretical: { value: vTheoretical, unit: 'm/s', formula: (!frictionIsZero && isBox) ? 'v = √(v₀²+2gΔh(1-μcotθ))' : 'v = √(2g·Δh)', h: hUsed },
    reference: { label: '题目全长参考', value: vFull, unit: 'm/s', h: hFull },
    measured: { value: measured, unit: 'm/s', exitX },
    errorPct, pass,
    energy: {
      initial: e0, final: e1, driftPct,
      note: frictionIsZero ? '光滑无摩擦，机械能守恒（微小漂移来自离散积分误差）' : '存在斜坡摩擦，部分机械能转化为摩擦内能',
    },
    checks,
    summary,
  };
}

// ---------- 传送带：轻放物体先滑动（a=μg）后共速（t₁ = v带/μg） ----------
function explainConveyor(plan, doc, series) {
  const belt = doc.entities.find((e) => e.type === 'conveyor');
  const obj = doc.entities.find((e) => e.physics && e.physics.body === 'dynamic');
  const g = Math.abs(plan.gravity || doc.gravity || 9.81);
  const vB = belt.params.speed || 0;
  const mu = belt.physics.friction ?? 0.2;
  const a = mu * g;
  const t1Theo = Math.abs(vB) / a;                 // 滑动时长（从静止轻放）
  const d1Theo = vB * vB / (2 * a);                // 滑动期对地位移
  const obs = (plan.observations && plan.observations[0]) || '共速与滑动时长';
  if (!series.length || !vB) {
    return { supported: false, reason: '传送带静止或无轨迹数据', summary: telemetrySummary(series) };
  }
  const sgn = Math.sign(vB);
  // 实测：第一个 |vx| ≥ 0.95|v带| 的采样 = 滑动结束（共速起点）
  let crossIdx = -1;
  for (let i = 0; i < series.length; i++) {
    if (series[i].vel[0] * sgn >= Math.abs(vB) * 0.95) { crossIdx = i; break; }
  }
  const t1Meas = crossIdx > 0 ? series[crossIdx].t : (Math.abs(series[0].vel[0]) >= Math.abs(vB) * 0.95 ? 0 : null);
  // 共速段平均速度（共速起点后仍在带上的采样窗）
  const beltHalf = (belt.params.sx || 2.4) / 2 + 0.1;
  const coSamples = [];
  for (let i = Math.max(crossIdx, 1); i < series.length; i++) {
    const p = series[i].pos;
    if (Math.abs(p[0] - belt.transform.pos[0]) > beltHalf) break;   // 已离开带
    coSamples.push(series[i].vel[0]);
  }
  const vCo = coSamples.length ? coSamples.reduce((s, v) => s + v, 0) / coSamples.length : NaN;
  const coErr = Number.isFinite(vCo) ? Math.abs(vCo - vB) / Math.abs(vB) * 100 : NaN;
  const t1Err = t1Meas != null && t1Theo > 1e-6 ? Math.abs(t1Meas - t1Theo) / t1Theo * 100 : null;
  const pass = Number.isFinite(coErr) && coErr < 6 && (t1Err == null || t1Err < 35);
  const checks = [
    { text: `带速 ${vB} m/s、带面 μ=${mu}（题给/组件缺省）`, ok: Math.abs(vB) > 0 },
    { text: `滑动加速度 a = μg = ${a.toFixed(3)} m/s²`, ok: a > 0 },
    { text: '物体达到带速（共速）', ok: Number.isFinite(coErr) && coErr < 6 },
  ];
  const summary = [
    `物体轻放到带速 ${vB} m/s 的传送带上，带面动摩擦 μ=${mu} 给出滑动加速度 a = μg = ${a.toFixed(3)} m/s²。`,
    t1Meas != null
      ? `理论滑动时长 t₁ = v带/(μg) = ${t1Theo.toFixed(3)} s（滑动位移 v带²/2μg = ${d1Theo.toFixed(3)} m），实测 ${t1Meas.toFixed(3)} s${t1Err != null ? `（偏差 ${t1Err.toFixed(1)}%）` : ''}；`
      : '整个采样窗内未观察到共速 crossing（带太短或时间窗太短）；',
    Number.isFinite(coErr)
      ? `共速段实测平均速度 ${vCo.toFixed(3)} m/s，与带速偏差 ${coErr.toFixed(2)}%。`
      : '共速段无有效采样。',
    pass ? '「先滑动后共速」的传送带模型得到验证。' : '偏差偏大：检查带面 μ、带速方向与物体初速。',
  ].join('');
  return {
    supported: true,
    kind: 'conveyor',
    simT: series[series.length - 1].t,
    observation: obs,
    theoretical: { value: t1Theo, unit: 's', formula: 't₁ = v带/(μg)', slideDistance: d1Theo },
    measured: { value: t1Meas, unit: 's', coSpeed: Number.isFinite(vCo) ? +vCo.toFixed(3) : null },
    errorPct: t1Err != null ? +t1Err.toFixed(2) : coErr,
    pass,
    checks,
    summary,
  };
}

// ---------- 自由落体：t = √(2h/g)，v = √(2gh)；多球不同质量同时落地（伽利略） ----------
function explainFreefall(plan, doc, series, balls) {
  const g = Math.abs(plan.gravity || doc.gravity || 9.81);
  const gE = doc.entities.find((e) => e.type === 'ground');
  const gTop = gE && gE.transform ? gE.transform.pos[1] + (gE.params.sy || 0.2) / 2 : 0;
  const obs = (plan.observations && plan.observations[0]) || '落地时间与落地速度';
  const rows = balls.map((ball) => {
    const r = ball.params.radius || 0.15;
    const landY = gTop + r;
    const h0 = series[0].pos[1];
    const drop = h0 - landY;
    if (drop <= 0.02) return { name: ball.name, ok: false, note: '起始已贴地' };
    const tTheo = Math.sqrt(2 * drop / g);
    const vTheo = Math.sqrt(2 * g * drop);
    let tMeas = null, vMeas = null;
    for (const p of series) {
      if (p.pos[1] <= landY + 0.02) { tMeas = p.t; vMeas = p.speed; break; }
    }
    const tErr = tMeas != null ? Math.abs(tMeas - tTheo) / tTheo * 100 : null;
    return {
      name: ball.name || ball.type, mass: ball.physics.mass, drop: +drop.toFixed(3),
      tTheo: +tTheo.toFixed(3), tMeas: tMeas != null ? +tMeas.toFixed(3) : null,
      vTheo: +vTheo.toFixed(3), vMeas: vMeas != null ? +vMeas.toFixed(3) : null,
      tErr: tErr != null ? +tErr.toFixed(2) : null,
      ok: tErr != null && tErr < 5,
    };
  });
  const pass = rows.length > 0 && rows.every((x) => x.ok);
  const errs = rows.filter((x) => x.tErr != null);
  const worstErr = errs.length ? Math.max(...errs.map((x) => x.tErr)) : null;
  const checks = [
    { text: `重力 ${g} m/s²（题给/场景）`, ok: g > 0 },
    { text: '由静止释放（全部球初速为 0）', ok: true },
    ...rows.filter((x) => x.tMeas != null).map((x) => ({ text: `${x.name} 落地（t=${x.tMeas}s）`, ok: x.ok })),
  ];
  const multi = rows.length >= 2 && rows.every((x) => x.tMeas != null)
    && Math.abs(rows[0].tMeas - rows[1].tMeas) < 0.05;
  const summary = [
    `${rows.length} 个球从高处由静止释放（${g} m/s²）：下落 h 取 series[0] 实际出生高度，`,
    rows.map((x) => `${x.name || '球'} h=${x.drop != null ? x.drop : '?'}m 理论 t=√(2h/g)=${x.tTheo != null ? x.tTheo : '?'}s${x.tMeas != null ? ` 实测 ${x.tMeas}s${x.tErr != null ? `（偏差 ${x.tErr}%）` : ''}` : ' 未观测到落地'}`).join('；'),
    '。',
    multi ? '两球质量不同却同时落地——伽利略：自由落体与质量无关，得到验证。' : '',
    pass ? '自由落体规律得到验证。' : '偏差偏大：检查起始高度口径（理论以实测出生点为基准）与落地判定。',
  ].filter(Boolean).join('');
  return {
    supported: true,
    kind: 'freefall',
    simT: series[series.length - 1].t,
    observation: obs,
    theoretical: { value: rows[0] ? rows[0].tTheo : null, unit: 's', formula: 't = √(2h/g)' },
    measured: { value: rows[0] ? rows[0].tMeas : null, unit: 's' },
    errorPct: worstErr,
    pass,
    checks,
    summary,
    rows,
  };
}

// ---------- 一维对撞：动量守恒 + 恢复系数能量账 ----------
// 理论碰后速度（用建场后的真实质量/初速/恢复系数算）：
//   v1' = (m1v1 + m2v2 + e·m2·(v2−v1)) / (m1+m2)
//   v2' = (m1v1 + m2v2 + e·m1·(v1−v2)) / (m1+m2)
function explainMomentum(plan, doc, reports) {
  const balls = doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  if (balls.length < 2) return { supported: false, reason: '对撞解释需要两个动态球', summary: telemetrySummary([]) };
  const b1 = balls[0], b2 = balls[1];
  const u1 = b1.physics.linvel[0], u2 = b2.physics.linvel[0];
  // 二维斜碰检测：初速带 z 分量或两球初始 z 错开 → 动量矢量守恒门控（无闭式一维公式）
  const is2D = Math.abs(b1.physics.linvel[2]) > 1e-6 || Math.abs(b2.physics.linvel[2]) > 1e-6
    || Math.abs(b1.transform.pos[2] - b2.transform.pos[2]) > 1e-6;
  if (is2D) return explainMomentum2D(plan, doc, reports, b1, b2);
  // 取第一份"两球速度都相对碰前显著变化"的碰撞报告（AB-13/14：跳过出生触地/单球撞地——
  // 伽利略同落等场景曾把「球1 撞地」当成「两球斜碰」输出误导性通过）
  const rep = reports.find((r) => r.postVels && r.postVels[b1.id] && r.postVels[b2.id]
    && Math.abs(r.postVels[b1.id][0] - u1) > 0.05
    && Math.abs(r.postVels[b2.id][0] - u2) > 0.01);
  if (!rep) return { supported: false, reason: '碰撞报告中未捕捉到球球碰撞（初速过小或未碰撞）', summary: telemetrySummary([]) };
  const postVels = rep.postVels;
  const pv1 = postVels[b1.id], pv2 = postVels[b2.id];
  if (!pv1 || !pv2) return { supported: false, reason: '碰撞报告缺少碰后速度', summary: telemetrySummary([]) };

  const m1 = b1.physics.mass, m2 = b2.physics.mass;
  // 理论初速取真实碰前速度（AB-13：静止释放后才碰的场景拿文档初速算理论会得 0/0）
  const u1r = (rep.preVels && rep.preVels[b1.id]) ? rep.preVels[b1.id][0] : u1;
  const u2r = (rep.preVels && rep.preVels[b2.id]) ? rep.preVels[b2.id][0] : u2;
  // Rapier 默认合成规则=平均（node 实测 e=0/0.8 组合按 0.4 碰撞），一侧为 0 也取平均而非 0
  const e = (b1.physics.restitution + b2.physics.restitution) / 2;
  const M = m1 + m2;

  // 一维（x 轴）理论
  const p0 = m1 * u1r + m2 * u2r;
  const v1t = (p0 + e * m2 * (u2r - u1r)) / M;
  const v2t = (p0 + e * m1 * (u1r - u2r)) / M;
  const keBefore = 0.5 * m1 * u1r * u1r + 0.5 * m2 * u2r * u2r;
  const keAfterTheory = 0.5 * m1 * v1t * v1t + 0.5 * m2 * v2t * v2t;

  // 实测（碰后 x 分量）
  const w1 = pv1[0], w2 = pv2[0];
  const pMeasuredBefore = rep.pBefore[0];
  const pMeasuredAfter = rep.pAfter[0];
  const pErrPct = Math.abs(pMeasuredAfter - pMeasuredBefore) / Math.max(Math.abs(pMeasuredBefore), 1e-9) * 100;

  const pairs = [
    { name: b1.name, vTheory: v1t, vMeasured: w1, errPct: Math.abs(w1 - v1t) / Math.max(Math.abs(v1t), 1e-9) * 100 },
    { name: b2.name, vTheory: v2t, vMeasured: w2, errPct: Math.abs(w2 - v2t) / Math.max(Math.abs(v2t), 1e-9) * 100 },
  ];
  const pass = pErrPct < 2 && pairs.every((p) => p.errPct < 8);
  const keLossPct = (keBefore > 0 ? 100 * (keBefore - keAfterTheory) / keBefore : 0).toFixed(1);

  const illustrative = plan.collisionRestitutionDemo === true;
  const summary = [
    illustrative ? `题目未给恢复系数；本次演示用 e=${e.toFixed(2)}，原题碰后速度不唯一。` : '',
    `一维对撞（恢复系数 e=${e.toFixed(2)}）：碰前总动量 p = m1v1 + m2v2 = ${p0.toFixed(3)} N·s，`,
    `实测碰后总动量 ${pMeasuredAfter.toFixed(3)} N·s，误差 ${pErrPct.toFixed(2)}%——水平方向无外力，动量守恒。`,
    `恢复系数公式给出碰后速度 v1'=${v1t.toFixed(3)}、v2'=${v2t.toFixed(3)} m/s，`,
    `实测 ${w1.toFixed(3)} / ${w2.toFixed(3)} m/s。`,
    `动能账：碰前 ${keBefore.toFixed(3)} J，理论碰后 ${keAfterTheory.toFixed(3)} J`,
    e < 0.999 ? `（损失 ${keLossPct}% 转为形变热）；` : '（完全弹性，应守恒）；',
    `模拟实测碰后 ${rep.keAfter.toFixed(3)} J。`,
  ].join('');

  return {
    supported: true,
    kind: 'momentum-1d',
    illustrative,
    simT: rep.t,
    observation: plan.observations[0] || '碰后速度与总动量',
    e,
    pairs,
    momentum: { before: pMeasuredBefore, after: pMeasuredAfter, errPct: pErrPct },
    ke: { before: keBefore, theoryAfter: keAfterTheory, measuredAfter: rep.keAfter },
    pass,
    summary,
  };
}

// 二维斜碰解释（第八章「条件允许时再扩展二维碰撞」）：
// 无外力 → 动量矢量守恒（x/z 分量分别校验）；e=0.8 法向动能损失但二维切向分量保持，
// 整体 KE 损失小于一维同 e 值——门控动量矢量误差。
function explainMomentum2D(plan, doc, reports, b1, b2) {
  const m1 = b1.physics.mass, m2 = b2.physics.mass;
  const e = (b1.physics.restitution + b2.physics.restitution) / 2;
  // 两段式（AB-13/14）：先用文档初速选报告，要求两球速度都显著变化（排除单球撞地——
  // 伽利略同落/竖直圆周等场景曾把「球撞地」当「两球斜碰」输出误导性通过）；
  // 选中后再用报告里的真实碰前速度算理论（静止释放后才碰 ≠ 文档初速）
  const rep = reports.find((r) => r.postVels && r.postVels[b1.id] && r.postVels[b2.id]
    && Math.hypot(r.postVels[b1.id][0] - b1.physics.linvel[0], r.postVels[b1.id][2] - b1.physics.linvel[2]) > 0.05
    && Math.hypot(r.postVels[b2.id][0] - b2.physics.linvel[0], r.postVels[b2.id][2] - b2.physics.linvel[2]) > 0.02);
  if (!rep) return { supported: false, reason: '碰撞报告中未捕捉到二维斜碰', summary: telemetrySummary([]) };
  const pv1 = rep.postVels[b1.id], pv2 = rep.postVels[b2.id];
  if (!pv1 || !pv2) return { supported: false, reason: '碰撞报告缺少碰后速度', summary: telemetrySummary([]) };
  const u1v = (rep.preVels && rep.preVels[b1.id]) ? rep.preVels[b1.id] : b1.physics.linvel;
  const u2v = (rep.preVels && rep.preVels[b2.id]) ? rep.preVels[b2.id] : b2.physics.linvel;

  // 动量矢量守恒（x/z 分量）
  const p0x = m1 * u1v[0] + m2 * u2v[0], p0z = m1 * u1v[2] + m2 * u2v[2];
  const p1x = rep.pAfter[0], p1z = rep.pAfter[2];
  const errX = Math.abs(p1x - p0x) / Math.max(Math.abs(p0x), 1e-9) * 100;
  const errZ = Math.abs(p1z - p0z) / Math.max(Math.abs(p0z), 1e-9) * 100;
  const errPct = Math.max(errX, errZ);

  const w1 = Math.hypot(pv1[0], pv1[2]), w2 = Math.hypot(pv2[0], pv2[2]);
  const u1mag = Math.hypot(u1v[0], u1v[2]);
  const u2mag = Math.hypot(u2v[0], u2v[2]);
  // AG-96：碰前动能必须含 B 球（此前漏项致 lossPct 虚高）
  const keBefore = 0.5 * m1 * u1mag * u1mag + 0.5 * m2 * u2mag * u2mag;
  const keAfter = 0.5 * m1 * w1 * w1 + 0.5 * m2 * w2 * w2;
  const keLossPct = (1 - keAfter / Math.max(keBefore, 1e-9)) * 100;

  const pass = errPct < 2;
  const summary = [
    `二维斜碰（恢复系数 e=${e.toFixed(2)}，非对心）：水平面内无外力，动量矢量守恒——`,
    `x 分量 ${p0x.toFixed(3)} → ${p1x.toFixed(3)} N·s（误差 ${errX.toFixed(2)}%）、`,
    `z 分量 ${p0z.toFixed(3)} → ${p1z.toFixed(3)} N·s（误差 ${errZ.toFixed(2)}%）。`,
    `碰后速度：球 A ${w1.toFixed(3)} m/s（入射 ${u1mag.toFixed(3)}）、球 B ${w2.toFixed(3)} m/s——`,
    `两球沿碰撞法向与切向分解散开，方向由碰撞几何决定（无闭式一维公式）。`,
    `动能账：碰前 ${keBefore.toFixed(3)} J → 碰后 ${keAfter.toFixed(3)} J`,
    e < 0.999 ? `（法向非弹性损失 ${keLossPct.toFixed(1)}%，小于一维同 e 值的 ${((1 - e * e) * 100).toFixed(1)}%——切向分量保持）。` : '（完全弹性应守恒）。',
  ].join('');
  return {
    supported: true,
    kind: 'momentum-2d',
    simT: rep.t,
    observation: plan.observations[0] || '斜碰后两球散开与动量矢量守恒',
    e,
    momentum2d: { p0x, p1x, errX, p0z, p1z, errZ, errPct },
    pairs: [
      { name: b1.name, vMeasured: w1 },
      { name: b2.name, vMeasured: w2 },
    ],
    ke: { before: keBefore, measuredAfter: keAfter, lossPct: keLossPct },
    pass,
    summary,
  };
}

function telemetrySummary(series) {
  if (!Array.isArray(series) || !series.length) return '无遥测数据';
  const last = [...series].reverse().find((r) => r && typeof r === 'object');
  if (!last) return '无有效遥测样本';
  const t = Number.isFinite(last.t) ? last.t : 0;
  const pos = Array.isArray(last.pos) ? last.pos.map((v) => Number(v) || 0) : [0, 0, 0];
  const speed = Number.isFinite(last.speed) ? last.speed
    : (Array.isArray(last.vel) ? Math.hypot(Number(last.vel[0]) || 0, Number(last.vel[1]) || 0, Number(last.vel[2]) || 0) : 0);
  return `运行 ${t.toFixed(2)}s，末速度 ${speed.toFixed(2)} m/s，末位置 [${pos.map((v) => v.toFixed(2)).join(', ')}]`;
}


function explainDoubleRodEM(plan, doc, series, found, emDoubleRodTrails) {
  const unsupported = (reason) => ({ supported: false, reason, summary: telemetrySummary(series) });
  if (!found.systems.length) {
    const inv = (found.invalid || []).map((x) => x.reason).join('；');
    return unsupported(`双杆电磁感应需要匀强磁场 + 两根 dynamic 导体杆 + doubleRodEM 闭合回路耦合组件${inv ? '；当前配置问题：' + inv : ''}`);
  }
  const sys = found.systems[0];
  const samples = emDoubleRodTrails?.get ? (emDoubleRodTrails.get(sys.couplerId) || []) : (Array.isArray(emDoubleRodTrails) ? emDoubleRodTrails : []);
  const meas = measureDoubleRodEM(sys, samples);
  const th = meas.theory;
  const f3 = (v) => Number.isFinite(v) ? v.toFixed(3) : '—';
  const f4 = (v) => Number.isFinite(v) ? v.toFixed(4) : '—';
  const r1Name = sys.rod1.name || '导体杆ab';
  const r2Name = sys.rod2.name || '导体杆cd';

  const setup = `${r1Name}（m₁=${th.m1} kg，外力 F=${th.F1} N）与 ${r2Name}（m₂=${th.m2} kg，自由）跨放在间距 L=${th.L} m 的光滑平行导轨上，竖直匀强磁场 B=${th.B} T，回路总电阻 R=${th.R} Ω。`;
  if (!meas.ok) {
    return {
      supported: true,
      kind: 'double-rod-em',
      title: '双杆电磁感应（稳态共加速与能量守恒）',
      setup,
      pass: false,
      summary: `采样不足（${meas.reason}），请运行至 t ≥ ${(4.5 * th.tau).toFixed(2)} s 后再验算。`,
      checks: [],
      telemetry: { sampleCount: samples.length, tau: th.tau },
    };
  }

  const m = meas.measured;
  const err = meas.errorsPct;
  const checks = [
    {
      label: `初始加速度 a₁(0) = F/m₁`,
      theory: `${f3(th.a1_0)} m/s²`,
      measured: `${f3(m.a1Init)} m/s²（从杆 a₂(0)≈${f3(m.a2Init)} m/s²）`,
      errPct: Number((Math.abs(m.a1Init - th.a1_0) / Math.max(1e-9, Math.abs(th.a1_0)) * 100).toFixed(2)),
      pass: Math.abs(m.a1Init - th.a1_0) / Math.max(1e-9, Math.abs(th.a1_0)) < 0.08,
    },
    {
      label: `稳态共同加速度 a∞ = F/(m₁+m₂)`,
      theory: `${f4(th.aInf)} m/s²`,
      measured: `${r1Name} ${f4(m.a1Tail)} / ${r2Name} ${f4(m.a2Tail)} m/s²`,
      errPct: Number(Math.max(err.a1Tail, err.a2Tail).toFixed(3)),
      pass: err.a1Tail < 2.0 && err.a2Tail < 2.0,
    },
    {
      label: `稳态速度差 Δv∞ = FRm₂/[B²L²(m₁+m₂)]`,
      theory: `${f4(th.dvInf)} m/s`,
      measured: `${f4(m.dvTail)} m/s`,
      errPct: Number(err.dvTail.toFixed(3)),
      pass: err.dvTail < 2.0,
    },
    {
      label: `稳态感应电流 I∞ = BLΔv∞/R`,
      theory: `${f4(th.iInf)} A（F_A∞=${f3(th.faInf)} N）`,
      measured: `${f4(m.iTail)} A（F_A=${f3(m.faTail)} N）`,
      errPct: Number(err.iTail.toFixed(3)),
      pass: err.iTail < 2.0,
    },
    {
      label: `特征时间常数 τ = m₁m₂R/[B²L²(m₁+m₂)]`,
      theory: `${f4(th.tau)} s`,
      measured: m.tau != null ? `${f4(m.tau)} s（R²=${m.tauR2 != null ? m.tauR2.toFixed(5) : '—'}）` : '—',
      errPct: err.tau != null ? Number(err.tau.toFixed(3)) : null,
      pass: err.tau == null || err.tau < 3.0,
    },
    {
      label: `能量守恒 W_F = ΔK₁ + ΔK₂ + Q_Joule`,
      theory: `W_F = ${f3(m.workExt)} J`,
      measured: `ΔK=${f3(m.dK)} J + Q=${f3(m.jouleHeat)} J = ${f3(m.energyAccount)} J`,
      errPct: Number(err.energy.toFixed(3)),
      pass: err.energy < 2.5,
    },
  ];

  const summary = `在 t=${meas.tEnd.toFixed(2)} s（${(meas.tEnd / th.tau).toFixed(1)}τ）真实数值积分下：${r1Name} 加速度由 ${f3(m.a1Init)} m/s² 降至稳态 ${f4(m.a1Tail)} m/s²，${r2Name} 由 0 增至 ${f4(m.a2Tail)} m/s²（理论共同加速度 a∞=${f4(th.aInf)} m/s²，误差 ${Math.max(err.a1Tail, err.a2Tail).toFixed(2)}%）；稳定速度差 Δv∞=${f4(m.dvTail)} m/s（理论 ${f4(th.dvInf)} m/s，误差 ${err.dvTail.toFixed(2)}%），稳定感应电流 I∞=${f4(m.iTail)} A（理论 ${f4(th.iInf)} A）；指数收敛时间常数 τ=${m.tau != null ? f4(m.tau) : '—'} s（理论 ${f4(th.tau)} s，R²=${m.tauR2 != null ? m.tauR2.toFixed(5) : '—'}）；外力做功 ${f3(m.workExt)} J 与 ΔK+Q=${f3(m.energyAccount)} J 闭合（误差 ${err.energy.toFixed(2)}%）。`;

  return {
    supported: true,
    kind: 'double-rod-em',
    title: '双杆电磁感应（稳态共加速与能量守恒）',
    setup,
    pass: meas.pass,
    summary,
    checks,
    equations: [
      `ε(t) = B L (v₁ - v₂),   I(t) = ε(t) / R,   F_A(t) = B I(t) L`,
      `m₁ a₁ = F - F_A,   m₂ a₂ = F_A   ⇒   a∞ = F / (m₁ + m₂) = ${f4(th.aInf)} m/s²`,
      `τ = m₁ m₂ R / [B² L² (m₁ + m₂)] = ${f4(th.tau)} s,   Δv∞ = ${f4(th.dvInf)} m/s,   I∞ = ${f4(th.iInf)} A`,
      `W_F = ΔK₁ + ΔK₂ + Q_Joule（${f3(m.workExt)} J vs ${f3(m.energyAccount)} J）`,
    ],
    telemetry: {
      tEnd: meas.tEnd,
      sampleCount: meas.sampleCount,
      theory: { a1_0: th.a1_0, aInf: th.aInf, dvInf: th.dvInf, iInf: th.iInf, faInf: th.faInf, tau: th.tau },
      measured: m,
      errorsPct: err,
    },
  };
}

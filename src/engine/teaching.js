// teaching.js — R7-A 战区教学跃迁纯函数层（A1 简报 / A2a 代入行 / A2d 变式派生 /
// A3 新时机检测 / A4 节奏策略表）。
import { findMassSpectrometerLayout, lineBoxEntryDistance, fieldBox } from './em-mass-spec.js';
import { findCyclotronLayout, cyclotronTheory, assessCyclotronLayout } from './em-cyclotron.js';
import { assessHelicalLayout, isHelicalCandidate, helicalTheory } from './em-helical.js';
import { assessParticleCollisionLayout, particleCollisionSceneMarked, particleCollisionTheory } from './em-particle-collision.js';
import { assessExbDriftLayout, exbDriftTheory } from './em-exb-drift.js';
import { assessMagneticMirrorLayout, magneticMirrorTheory, isMagneticBottleField } from './em-magnetic-bottle.js';
import { assessCapacitorLayout, capacitorSceneMarked, capacitorTheory, isParallelPlateCapacitorField, deriveParallelPlateCapacitor, expectedCapacitorHalfExtents } from './em-capacitor.js';
import { assessRutherfordLayout, pointChargeSceneMarked, isPointChargeField, rutherfordTheory } from './em-point-charge.js';
import { findCompoundPendulums } from './compound-pendulum.js';
import { findLeverTorqueAssemblies } from './lever-torque.js';
import { findMassivePulleyAtwood } from './massive-pulley.js';
import { analyzeGyroscope } from './gyroscope.js';
import { analyzeRollingInertiaRace, formatBeta } from './rolling-race.js';
import { analyzeTorsionPendulum } from './torsion-pendulum.js';
import { analyzeFlywheelBrake } from './flywheel-brake.js';
import { analyzeTurntableDrop } from './turntable-drop.js';
// 数学记号 tokenizer/AST 已提升为独立单真源（DOM/canvas/recorder 共用）；
// 这里保留 re-export，既有教学测试与调用方无需改 import 路径。
export { tokenizePhysicsFormula, parseFormulaNodes } from './math-notation.js';

// Retain the established pure narration formatting API for existing callers.
// This formats text only; it does not enable speech or change the workbench.
export function narrationText(tip,subLine) {
  const parts=[tip.title];
  if(tip.formula)parts.push(tip.formula);
  if(subLine)parts.push(subLine.replace(/代入：/,'').replace(/[＝=]/g,'等于'));
  return parts.filter(Boolean).join('。')+'。';
}
// 铁律（GOAL-R7 QUALITY BAR）：一切上屏数字确定性可复算、与 explain.js 同源公式同参数
// 口径（单测互证不许漂移）；禁止模型编数字上屏——模型只给 moment/title/formula 文案，
// 数值代入行一律由这里从场景文档算出。
// 时机检测器只吃简单数值（位置/速度/接触状态），workbench 逐帧喂——纯函数可单测。

// Do not infer an oscillator from the presence of any spring, or use the
// first arbitrary dynamic mass. Certify the axial invariant slice of the
// existing ideal horizontal/vertical presets from the actual editable scene.
export function inspectAxialSpring(doc) {
  const es=doc?.entities||[],springs=es.filter(e=>e.type==='spring'),dyn=es.filter(e=>e.physics?.body==='dynamic');
  if(springs.length!==1||dyn.length!==1||dyn[0].type!=='sphere')return null;
  const spring=springs[0],ball=dyn[0],ph=ball.physics,a=spring.attach;
  if(a?.length!==2||new Set(a).size!==2||!a.includes(ball.id))return null;
  const anchor=es.find(e=>a.includes(e.id)&&e.id!==ball.id),ground=es.find(e=>e.type==='ground'&&e!==anchor);
  if(!anchor||anchor.type!=='box'||anchor.physics?.body!=='fixed'||es.length!==(ground?4:3)||
     es.some(e=>e.joints?.length||e.physics?.gravitating||e.params?.noCollide||e.transform?.scale?.some(x=>x!==1))||
     (anchor.transform?.rot||[]).some(x=>x!==0)||(ground?.transform?.rot||[]).some(x=>x!==0))return null;
  if(ph.force?.some(Number)||ph.loads?.length||ph.charge?.q||ph.onTrack||ph.onPulley||ph.frictionPairRole||ph.slidingPair||
     ph.linDamping||ph.angDamping||ph.drag||ph.linvel&&ph.linvel.some(x=>!Number.isFinite(x))||ph.angvel?.some(x=>x!==0))return null;
  const v=ph.linvel||[0,0,0],p=ball.transform?.pos,q=anchor.transform?.pos;
  const k=spring.params?.stiffness,rest=spring.params?.restLength,m=ph.mass,r=ball.params?.radius;
  if(!p||!q||![...p,...q,k,rest,m,r].every(Number.isFinite)||!(k>0&&rest>0&&m>0&&r>0))return null;
  const near=(x,y)=>Math.abs(x-y)<1e-6;
  const axis=ground?0:1,dir=Math.sign(p[axis]-q[axis]),h=anchor.params?.[axis===0?'sx':'sy']/2;
  const g=Math.abs((doc.gravity??-9.81)*(ph.gravityScale??1));
  if(!Number.isFinite(h)||h<=0||!dir||p.some((x,i)=>i!==axis&&!near(x,q[i]))||v.some((x,i)=>i!==axis&&!near(x,0))||
     !ground&&g>0&&dir>0)return null;
  const center=h+r+rest+(axis===1?m*g/k:0),A=Math.hypot(Math.abs(p[axis]-q[axis])-center,v[axis]*Math.sqrt(m/k));
  const coilStop=Math.max(.08,Math.min(rest*.18,.22));
  if(center-A<=h+r+coilStop+.008)return null; // would reach the anchor / coil stop
  if(ground){
    const [gx,gy,gz]=ground.transform?.pos||[],{sx,sy,sz}=ground.params||{};
    const xmin=Math.min(q[0]+dir*(center-A),q[0]+dir*(center+A)),xmax=Math.max(q[0]+dir*(center-A),q[0]+dir*(center+A));
    if(ground.physics?.body!=='fixed'||(ground.physics?.friction??0)!==0||(ph.friction??0)!==0||
       !near(p[1]-r,gy+sy/2)||!(xmin-r>gx-sx/2&&xmax+r<gx+sx/2&&Math.abs(p[2]-gz)+r<sz/2))return null;
  }
  return {spring,ball,anchor,axis,k,m,damping:Number(spring.params.damping??0)};
}
export function idealSpringOscillator(doc) {
  const s=inspectAxialSpring(doc);
  return s?.damping===0?s:null;
}

// One connected spring and each moving sphere on its own fixed independent
// rope. Bind the actual end ball, not the first ball or a model title.
export function findSpringCradle(doc) {
  const es=doc?.entities||[],balls=es.filter(e=>e.physics?.body==='dynamic');
  const springs=es.filter(e=>e.type==='spring'),ropes=es.filter(e=>e.type==='rope');
  if(balls.length<3||balls.length>7||balls.some(e=>e.type!=='sphere'||!Number.isFinite(e.transform?.pos?.[0]))||
     springs.length!==1||ropes.length!==balls.length||
     es.some(e=>!['sphere','box','spring','rope'].includes(e.type)||e.joints?.length))return null;
  balls.sort((a,b)=>a.transform.pos[0]-b.transform.pos[0]);
  const spring=springs[0],ids=new Map(balls.map(e=>[e.id,e])),fixedId=id=>es.some(e=>e.id===id&&e.type==='box'&&e.physics?.body==='fixed');
  const a=spring.attach||[],ball=a.map(id=>ids.get(id)).find(Boolean);
  if(a.length!==2||!ball||(ball!==balls[0]&&ball!==balls.at(-1))||!a.some(fixedId)||
    !(spring.params?.stiffness>0&&spring.params?.restLength>0))return null;
  const suspension=new Map();
  for(const r of ropes){
    const ends=r.attach||[],b=ends.find(id=>ids.has(id)),f=ends.find(fixedId);
    if(ends.length!==2||!b||!f||suspension.has(b)||a.includes(f)||[...suspension.values()].includes(f))return null;
    suspension.set(b,f);
  }
  return {spring,ball,balls};
}

// ---------- 场景族分类（代入行/简报共用；口径对齐 explainRun 分派序） ----------
// docOnly 分类：不依赖运行数据（series/reports），建场后即可出简报与代入行。
// 兼容两种形态：doc 实体（physics/params 完整，建场后）与 plan 实体（{type, given}，解析
// 评审期）——doc 判据优先（最可靠），plan 期落 questionType 关键词兜底。
export function sceneFamily(plan, doc) {
  // 解析中的新计划先于页面上上一题的实体。建场后仍可用标记恢复教学族。
  if (plan?.motion === 'projectileToSlope') return 'projectileToSlope';
  if (plan?.sliding) return 'slidingPair';
  if(plan?.cradleSpring)return 'springCradle';
  if (!(plan?.entities?.length)) {
    if (doc?.entities?.some(e => e.params?.slopeFlight)) return 'projectileToSlope';
    if (doc?.entities?.some(e => e.physics?.slidingPair)) return 'slidingPair';
  }
  // 优先级：建场后（doc 含 source:'agent' 实体）或 plan 仅为无实体的预置存根时，doc 判据更准；
  // 解析评审期（plan 自身含 entities 且尚未建进 doc）plan 优先——简报写「即将建的场」。
  const planHasOwnSpec = !!(plan && Array.isArray(plan.entities) && plan.entities.length > 0);
  const docBuiltFromPlan = !!(doc && doc.entities && doc.entities.some((e) => e.source === 'agent'));
  const docFam = classifyByDoc(doc);
  const planFam = classifyByPlan(plan);
  return (!planHasOwnSpec || docBuiltFromPlan) ? (docFam || planFam) : (planFam || docFam);
}

function classifyByDoc(doc) {
  const ents = (doc && doc.entities) || [];
  const T = (e) => e.type;
  const has = (t) => ents.some((e) => T(e) === t);
  const dyn = ents.filter((e) => e.physics && e.physics.body === 'dynamic');

  // O-007/R10 电磁族：质谱仪必须先于速度选择器识别。二者都含 E/B+带电粒子，
  // 但质谱仪是「共盒选择区 E+B」+「分离分析区纯 B」且粒子质量不同；若漏判，
  // 双磁场质谱几何会被速度选择器解释器按单场模型拒绝或误读。
  const msLayout = findMassSpectrometerLayout(doc, { enabledOnly: false });
  const eField = ents.find((e) => T(e) === 'field' && e.params?.field === 'electric' && e.params?.enabled !== false);
  const bField = ents.find((e) => T(e) === 'field' && e.params?.field === 'magnetic' && e.params?.enabled !== false);
  const charged = dyn.some((e) => Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  if (charged && (pointChargeSceneMarked(doc) || ents.some((e) => isPointChargeField(e)))) return 'electromagnetic/rutherfordScattering';
  if (particleCollisionSceneMarked(doc) && charged) return 'electromagnetic/particleCollision';
  if (charged && (capacitorSceneMarked(doc) || ents.some((e) => isParallelPlateCapacitorField(e)))) return 'electromagnetic/capacitorDeflection';
  if (msLayout && msLayout.massDiverse && charged) return 'electromagnetic/massSpectrometer';
  // 回旋加速器必须在速度选择器前：它也是 E+B+带电粒子，但 E 是时间调制窄缝。
  // 负向关 E/关 B 时仍靠 time 结构识别为「被改坏的 cyclotron」，不得改讲成速度选择器。
  if (findCyclotronLayout(doc, { enabledOnly: false }) && charged) return 'electromagnetic/cyclotron';
  // E×B 交叉场漂移：同样是 E+B+带电粒子，但它是三组同初速同场对照，
  // 没有速度选择屏；必须用标记+结构在速度选择器前识别，关 E/B 负向后仍保持族属。
  const exbMarked = /exbDrift|E×B漂移|交叉电磁场漂移/i.test(`${doc?.meta?.title || ''}${(doc?.tags || []).join(' ')}${ents.map((e) => e.name || '').join(' ')}`);
  const exbLayout = assessExbDriftLayout(doc, { enabledOnly: false, returnPartial: true }).layout;
  if (charged && exbMarked && exbLayout && exbLayout.particles.length >= 3) return 'electromagnetic/exbDrift';
  // 磁镜/磁瓶必须先于匀强螺旋：它同样是纯磁场单粒子，但 profile 是连续非均匀二次瓶。
  // 关 B/k=0/损失锥负向后仍保持磁镜族属，简报只作负向反证。
  const mirrorMarked = /magneticMirror|磁镜|磁瓶/i.test(`${doc?.meta?.title || ''}${doc?.name || ''}${(doc?.tags || []).join(' ')}${ents.map((e) => e.name || '').join(' ')}`);
  if (charged && (mirrorMarked || ents.some((e) => isMagneticBottleField(e)))) return 'electromagnetic/magneticMirror';
  // 螺旋线运动是纯磁场单粒子切片：没有电场，不能被速度选择器分支漏掉；
  // 也不能在多粒子/约束干扰时伪装成可解释 helical。标记预置在负向改坏后仍保持族属。
  if (charged && isHelicalCandidate(doc)) return 'electromagnetic/helicalMotion';
  // O-007 电磁速度选择器：匀强 E/B 交叠 + Boris 带电粒子。必须先于「双动态球=momentum」
  // 通用兜底——三束对照粒子在 doc 里仍是 sphere/dynamic，但不是碰撞题。
  if (eField && bField && charged) return 'electromagnetic/velocitySelector';

  // 复合装置链（环轨 + 弹簧 + 板块）：必须最先识别，避免落入普通弹簧振子分支
  if (has('track') && has('spring')) return 'complexChain';
  if (has('track')) return 'track';

  // 陀螺进动必须先于 rotation/自由转动兜底：它不是普通转台，而是固定支点三维重陀螺。
  if (has('gyroscope')) {
    const gy = analyzeGyroscope(doc);
    if (gy.systems.length || gy.invalid.length) return 'gyroscopePrecession';
  }
  // 带质量滑轮阿特伍德机必须先于普通轻滑轮 atwood：同样的 pulley+双 onPulley 拓扑，
  // 但公式、张力关系与解释证据完全不同（I/R² 与 T1≠T2 不可降级成轻滑轮）。
  const massivePulley = ents.find((e) => T(e) === 'pulley' && e.params?.massivePulley === true);
  if (massivePulley) {
    const mp = findMassivePulleyAtwood(doc);
    if (mp.systems.length || mp.invalid.length) return 'massivePulleyAtwood';
  }
  // 阿特伍德：滑轮 + 恰两只 onPulley 动态体（explainAtwood 同判）
  const pulley = ents.find((e) => T(e) === 'pulley');
  if (pulley) {
    const hung = dyn.filter((e) => e.physics.onPulley);
    if (hung.length === 2) return 'atwood';
  }
  // 天体：引力系统（explainAstro 同判）
  if (dyn.some((e) => e.physics.gravitating)) return 'celestial';
  // 飞轮摩擦制动必须先于普通 rotation/hinge：它是定轴库仑制动耗散，
  // 不是角动量守恒转台，也不是重力复摆。
  if (has('flywheelBrake')) {
    const fb = analyzeFlywheelBrake(doc);
    if (fb.systems.length || fb.invalid.length) return 'flywheelBrake';
  }
  // 扭摆/扭簧振荡必须先于普通 rotation/hinge：它是固定竖直轴 linear torque-law
  // 实验，公式与证据链都不同于自由转台或重力复摆。
  if (has('torsionSpring')) {
    const tp = analyzeTorsionPendulum(doc);
    if (tp.systems.length || tp.invalid.length) return 'torsionPendulum';
  }
  // 转盘落物必须先于普通 rotation：这是接触摩擦角动量转移，不是径向滑块理想守恒题。
  if (ents.some((e) => e.params?.turntableDrop === 'table')) return 'turntableDrop';
  // 转台（explainRotation 同判）
  if (dyn.some((e) => e.physics.spinLock) || has('turntable')) return 'rotation';
  // 弹簧族（explainSpring/explainSpringPair/explainHookeStatic 同族）
  if (has('spring')) return findSpringCradle(doc)?'springCradle':'spring';
  // 单摆/圆锥摆/竖直圆：绳系单球（长度>0.4 才算摆——短绳多为约束细节）
  const rope = ents.find((e) => T(e) === 'rope');
  if (rope) {
    const L = (rope.params && rope.params.length) || 0;
    if (L > 0.4) return 'pendulum';
  }
  if (has('tank') && ents.some(e=>e.type==='pressureProbe'&&e.params?.agentPressureProbes)) return 'hydrostatic';
  // 液体（浮沉）
  if (has('tank') || dyn.some((e) => e.physics.inLiquid != null)) return 'liquid';
  // R10/O-006 转动惯量滚动竞速必须先于普通斜面：四赛道新实验与 legacy 双车体
  // rollRace 都是刚体纯滚动；a=g·sinθ/(1+β) 不是滑块 a=g(sinθ−μcosθ) 题型。
  if (has('ramp') && dyn.filter((e) => e.params?.rollingRace === true).length >= 2) return 'rollingInertiaRace';
  // 斜面：ramp 组件或 box 斜放（rot 非零且非 180°倍数）
  if (has('ramp')) return 'incline';
  const slope = ents.find((e) => T(e) === 'box' && e.physics && e.physics.body === 'fixed'
    && e.transform && e.transform.rot && Math.abs(e.transform.rot[2]) > 0.05 && Math.abs(Math.abs(e.transform.rot[2]) - Math.PI) > 0.05);
  if (slope) return 'incline';
  // 杠杆力矩实验台：revolute 支点 + fixed 刚接质量块的双工位必须先于普通 hinge/多体动量识别
  if (findLeverTorqueAssemblies(doc).assemblies.length >= 2) return 'leverTorque';
  // 复摆实验台：两个及以上 revolute 均匀杆支点对照必须先于普通单杆 hinge 识别
  if (findCompoundPendulums(doc).pendulums.length >= 2) return 'compoundPendulum';
  // 铰链/复摆
  if (ents.some((e) => Array.isArray(e.joints) && e.joints.some((j) => j.type === 'revolute'))) return 'hinge';
  if (has('conveyor')) return 'conveyor';
  if (ents.some((e) => e.type === 'box' && e.physics?.frictionPairRole === 'plank')) return 'plankFriction';
  // 双动态体对撞/叠块动量守恒（momentum：双球、球+块、双滑块）
  if (dyn.filter((e) => T(e) === 'sphere' || T(e) === 'box').length >= 2) return 'momentum';
  // 抛体/自由落体：单动态球，有水平初速=抛体，否则竖直
  const movers = dyn.filter((e) => T(e) === 'sphere' || T(e) === 'box');
  if (movers.length >= 1) {
    const v = (movers[0].physics.linvel) || [0, 0, 0];
    if (Math.hypot(v[0], v[2]) > 0.1) return 'projectile';
    return 'freefall';
  }
  return null;
}

// plan 形态分类：{type, given} 实体 + 题型关键词（fixture 实测全命中）
function classifyByPlan(plan) {
  if (plan && plan.complexChain) return 'complexChain';
  const pEnts = (plan && plan.entities) || [];
  const qtAll = `${(plan && plan.questionType) || ''}${(plan && plan.goal) || ''}${(plan && plan.environment) || ''}`;
  if (/轨道|圆环|环形/.test(qtAll) && /弹簧/.test(qtAll) && /木板|滑块|物块/.test(qtAll)) return 'complexChain';
  if (!pEnts.length) {
    const qt0 = `${(plan && plan.questionType) || ''}${(plan && plan.goal) || ''}`;
    if (/圆环|环轨/.test(qt0)) return 'track';
    if (/弹簧/.test(qt0)) return 'spring';
    if (/陀螺进动|陀螺仪|gyroscope|precession/i.test(qt0)) return 'gyroscopePrecession';
    if (/带质量滑轮|滑轮转动惯量|massive\s*pulley/i.test(qt0)) return 'massivePulleyAtwood';
    if (/滑轮|阿特伍德/.test(qt0)) return 'atwood';
    if (/磁镜|磁瓶|magnetic\s*mirror|magnetic\s*bottle/i.test(qt0)) return 'electromagnetic/magneticMirror';
    if (/螺旋线|螺旋运动|helical\s*motion/i.test(qt0)) return 'electromagnetic/helicalMotion';
    if (/回旋加速器|cyclotron/i.test(qt0)) return 'electromagnetic/cyclotron';
    if (/质谱仪|质谱|mass\s*spectrometer/i.test(qt0)) return 'electromagnetic/massSpectrometer';
    if (/E×B漂移|交叉电磁场漂移|exb\s*drift/i.test(qt0)) return 'electromagnetic/exbDrift';
    if (/速度选择器|velocity\s*selector/i.test(qt0)) return 'electromagnetic/velocitySelector';
    if (/杠杆力矩|杠杆平衡|力矩平衡|lever\s*torque/i.test(qt0)) return 'leverTorque';
    if (/转动惯量.*滚|滚动竞速|rolling[- ]inertia|hoop.*disk.*sphere/i.test(qt0)) return 'rollingInertiaRace';
    if (/斜面/.test(qt0)) return 'incline';
    if (/碰|动量/.test(qt0)) return 'momentum';
    if (/抛|落体/.test(qt0)) return 'projectile';
    return null;
  }
  const T = (e) => e.type;
  const qt = qtAll;
  const pHas = (t) => pEnts.some((e) => T(e) === t);
  const spheres = pEnts.filter((e) => T(e) === 'sphere');
  // 电磁速度选择器/质谱仪：题面关键词或结构化 E/B 场+带电粒子均可归因；必须先于多球动量兜底。
  // 质谱仪优先：典型结构是一只共盒选择磁场 + 一只分离分析磁场（双磁场），
  // 题面「质谱/质谱仪/mass spectrometer」即使实体尚未完整给出也应正确归族。
  const planHasEB = pEnts.some((e) => T(e) === 'field' && e.params?.field === 'electric')
    && pEnts.some((e) => T(e) === 'field' && e.params?.field === 'magnetic');
  const planHasCharge = pEnts.some((e) => Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  const planMagCount = pEnts.filter((e) => T(e) === 'field' && e.params?.field === 'magnetic').length;
  const planHasTimeE = pEnts.some((e) => T(e) === 'field' && e.params?.field === 'electric' && e.params?.time);
  if (/卢瑟福|散射|rutherford|point\s*charge|源电荷/i.test(qt)) return 'electromagnetic/rutherfordScattering';
  if (/粒子碰撞|带电粒子碰撞|碰撞靶板|particle\s*collision/i.test(qt)) return 'electromagnetic/particleCollision';
  if (/磁镜|磁瓶|magnetic\s*mirror|magnetic\s*bottle/i.test(qt)) return 'electromagnetic/magneticMirror';
  if (/螺旋线|螺旋运动|helical\s*motion/i.test(qt)) return 'electromagnetic/helicalMotion';
  if (/回旋加速器|cyclotron/i.test(qt) || (planHasEB && planHasCharge && planHasTimeE)) return 'electromagnetic/cyclotron';
  if (/质谱仪|质谱|mass\s*spectrometer/i.test(qt) || (planHasEB && planHasCharge && planMagCount >= 2)) return 'electromagnetic/massSpectrometer';
  if (/E×B漂移|交叉电磁场漂移|exb\s*drift/i.test(qt)) return 'electromagnetic/exbDrift';
  if (/速度选择器|velocity\s*selector/i.test(qt) || (planHasEB && planHasCharge)) return 'electromagnetic/velocitySelector';
  if (pHas('track') && (pHas('spring') || /弹簧/.test(qt))) return 'complexChain';
  if (pHas('track')) return 'track';
  if (/飞轮|制动|flywheel|brake/i.test(qt) || pHas('flywheelBrake')) return 'flywheelBrake';
  if (/扭摆|扭簧|torsion\s*pendulum/i.test(qt) || pHas('torsionSpring')) return 'torsionPendulum';
  if (/陀螺进动|陀螺仪|gyroscope|precession/i.test(qt) || pHas('gyroscope')) return 'gyroscopePrecession';
  if (/带质量滑轮|滑轮转动惯量|massive\s*pulley/i.test(qt)) return 'massivePulleyAtwood';
  if (/滑轮|阿特伍德/.test(qt) || (pHas('pulley') && spheres.length >= 2)) return 'atwood';
  if (/转动惯量.*滚|滚动竞速|rolling[- ]inertia|hoop.*disk.*sphere/i.test(qt)
    || pEnts.filter((e) => e.params?.rollingRace === true || e.physics?.rollingRace === true).length >= 2) return 'rollingInertiaRace';
  if (pHas('ramp') || /斜面/.test(qt)) return 'incline';
  if (plan?.agentPressureProbes===true) return 'hydrostatic';
  if (pHas('tank') || /浮力|浮沉|液体/.test(qt)) return 'liquid';
  if (pHas('spring') || pEnts.some((e) => T(e) === 'spring') || /弹簧|简谐|劲度/.test(qt)) return 'spring';
  if (pHas('pulley')) return 'atwood';
  if (/单摆|圆锥摆|摆动|摆线/.test(qt)) return 'pendulum';
  if (/天体|引力|卫星|行星|轨道周期/.test(qt)) return 'celestial';
  if (/转盘落物|turntable[- ]drop/i.test(qt)) return 'turntableDrop';
  if (/转台|转动惯量|角动量|圆周/.test(qt)) return 'rotation';
  if (/杠杆力矩|杠杆平衡|力矩平衡|lever\s*torque/i.test(qt)) return 'leverTorque';
  if (/转动惯量.*滚|滚动竞速|rolling[- ]inertia|hoop.*disk.*sphere/i.test(qt)) return 'rollingInertiaRace';
  if (/复摆实验台|支点位置|compound\s*pendulum/i.test(qt)) return 'compoundPendulum';
  if (/复摆|铰链/.test(qt)) return 'hinge';
  if (/碰|动量/.test(qt) || spheres.length >= 2) return 'momentum';
  if (/抛|落体|竖直上抛|自由落体/.test(qt)) return /竖直|自由落体/.test(qt) && !/斜抛|平抛/.test(qt) ? 'freefall' : 'projectile';
  // 单球无关键词：有水平初速=抛体，静止悬空=自由落体
  if (spheres.length === 1) {
    const gv = spheres[0].given || {};
    const v = Array.isArray(gv.velocity) ? gv.velocity : (typeof gv.velocity === 'number' ? [gv.velocity, 0, 0] : null);
    if (v) return Math.hypot(v[0], v[2]) > 0.1 ? 'projectile' : 'freefall';
  }
  return null;
}

const FAMILY_TOPIC = {
  'electromagnetic/rutherfordScattering': '库伦中心场 + 卢瑟福散射（θ 随 Q/b/v∞ 变化，K+qφ 与 L 守恒）',
  'electromagnetic/particleCollision': '带电粒子刚性表面碰撞（切向守恒、法向恢复、磁弯曲）',
  'electromagnetic/magneticMirror': '洛伦兹力 + 磁镜/磁瓶（μ 近似守恒，端部反射）',
  'electromagnetic/helicalMotion': '洛伦兹力 + 螺旋线运动（v⊥ 定半径，v∥ 定螺距）',
  'electromagnetic/cyclotron': '回旋加速器共振（ω=qB/m 与速率无关，窄缝交变电场反复加速）',
  'electromagnetic/massSpectrometer': '速度选择 + 纯磁场圆周分析（r=mv/(qB)，半径比读出质量比）',
  'electromagnetic/exbDrift': '洛伦兹力 + 交叉电磁场引导中心漂移（vE=E×B/B² 与 q/m/符号无关）',
  'electromagnetic/velocitySelector': '洛伦兹力 + 正交电磁场速度筛选（v=E/B 直线）',
  complexChain: '竖直环轨圆周 + 碰撞动量传递 + 弹簧储能 + 板块摩擦耦合',
  track: '机械能守恒 + 竖直圆环最高点临界条件',
  gyroscopePrecession: '定点刚体角动量 + 重力矩进动（Ω≈mgr/(I_sω_s)）',
  massivePulleyAtwood: '带质量滑轮转动惯量 + 绳轮无打滑 + 两侧张力差（I/R²）',
  rollingInertiaRace: '刚体纯滚动 + 转动惯量分配（a=g·sinθ/(1+β)，排序/时间比）',
  turntableDrop: '接触摩擦角动量转移 + 转动惯量重新分配（I0ω0≈(I0+mrf²+Iself)ωf）',
  atwood: '连接体 + 牛顿第二定律（整体法/隔离法）',
  projectileToSlope: '抛体轨迹与斜面交点、法向距离',
  slidingPair: '水平动量守恒与相对滑动生热',
  incline: '斜面受力分解 + 牛顿第二定律',
  projectile: '运动的分解（水平匀速 × 竖直上/下抛）',
  freefall: '自由落体 / 竖直上抛运动学',
  momentum: '动量守恒定律（碰撞）',
  spring: '弹簧形变与弹力',
  springCradle: '摆球碰撞与端球弹簧的局部响应',
  pendulum: '单摆 / 圆周运动（绳约束）',
  celestial: '万有引力 + 天体运动',
  rotation: '转动与角动量',
  compoundPendulum: '刚体复摆 + 平行轴定理（支点位置改变周期）',
  leverTorque: '杠杆力矩平衡 + 转动定律（ΣM=0 与 α=τ/I）',
  flywheelBrake: '飞轮摩擦制动 + 转动耗散（τf=μNR，tstop=Iω0/(μNR)）',
  torsionPendulum: '扭摆 / 扭转简谐振动（T=2π√(I/κ)）',
  hinge: '复摆 / 转动定律',
  hydrostatic: '静水压强随深度变化',
  liquid: '浮力与浮沉条件',
};

// ---------- A1 拆题简报：已知量/未知量/考点/解题路线（结构化分步，非灰字墙） ----------
// known 从实体 given/params 提取（质量/初速/半径/劲度/摆长/倾角/摩擦）；route 按族给
// 确定性步骤模板，套题面数值——学生一眼看清「这题在考什么、分几步走」。
export function briefFromPlan(plan, doc = null) {
  const p = plan || {};
  const known = [];
  const push = (label, value, unit = '') => {
    if (value == null || Number.isNaN(value)) return;
    // 电磁教学常用 q/m=1e-4 量级；A1 不能用两位小数把它们四舍五入成 0。
    const n = Number(value);
    const txt = (Number.isFinite(n) && n !== 0 && Math.abs(n) < 0.01) ? n.toExponential(2) : fmtNum(n);
    known.push({ label, value: `${txt}${unit ? ' ' + unit : ''}` });
  };
  // 建场前 doc 还是旧场景：已知量读 plan 实体（given）；建场后读 doc（source:'agent' 同判据）
  const docBuilt = !!(doc && doc.entities && doc.entities.some((e) => e.source === 'agent'));
  const ents = (p.sliding || p.derived) && p.entities?.length ? p.entities : docBuilt ? doc.entities : ((p.entities && p.entities.length) ? p.entities : (doc && doc.entities) || []);
  const g = Math.abs((docBuilt ? doc.gravity : (p.gravity ?? (doc && doc.gravity))) || -9.81);
  if (!p.gravityDefault && !p.symbolic) push('重力加速度 g', g, 'm/s²');
  const family=sceneFamily(p,doc);
  if (p.flight?.time) push('飞行时间', p.flight.time, 's');
  for (const e of ents) {
    const nm = e.name || e.type;
    const ph = e.physics || {};
    const gv = e.given || {};
    if(family==='hydrostatic'){
      if(e.type==='tank'){
        push('液体密度 ρ',e.params?.density??gv.density,'kg/m³');
        push('水面绝压参考 p₀',e.params?.surfacePressure??gv.surfacePressure,'Pa');
      }
      if(e.type==='pressureProbe'&&!docBuilt)push(`${nm}·深度`,gv.probeDepth,'m');
      continue;
    }
    // doc 形态读 physics/params；plan 形态读 given（解析评审期 doc 未建）
    const mass = ph.mass ?? gv.mass;
    if (ph.body === 'dynamic' || (gv.mass != null && !ph.body)) push(`${nm}·质量`, mass, 'kg');
    const v = ph.linvel || (Array.isArray(gv.velocity) ? gv.velocity : null) || (typeof gv.velocity === 'number' ? [gv.velocity, 0, 0] : null);
    if (v && Math.hypot(...v) > 0.01) push(`${nm}·初速`, Math.hypot(...v), 'm/s');
    const q = ph.charge?.q ?? ph.charge ?? gv.charge;
    if (Number.isFinite(Number(q)) && Math.abs(Number(q)) > 0) push(`${nm}·电荷 q`, Number(q), 'C');
    // 电磁场本身是题给量：A1 不得只列粒子质量/初速。时间场列峰值与驱动频率，
    // 静态场列参考矢量模；名称保留实体名，质谱仪双磁场也能分清选择/分析区。
    if (e.type === 'field' && e.params) {
      const fp = e.params;
      const isMag = fp.field === 'magnetic';
      const unit = isMag ? 'T' : 'V/m';
      const baseLabel = `${nm}·${isMag ? '磁感应强度 B' : '电场强度 E'}`;
      const vecMag = Array.isArray(fp.vector) ? Math.hypot(...fp.vector) : null;
      if (fp.profile?.kind === 'pointCharge') {
        push(`${nm}·源电荷 Q`, fp.profile.charge, 'C');
        push(`${nm}·带电球半径 a`, fp.profile.radius, 'm');
        push(`${nm}·介电常数 ɛ`, fp.profile.permittivity, 'F/m');
        known.push({ label: `${nm}·边界`, value: fp.profile.boundary === 'unbounded' ? '全空间 unbounded' : String(fp.profile.boundary || '缺失') });
      } else if (fp.time && Number.isFinite(fp.time.amplitude)) {
        push(`${baseLabel}峰值`, fp.time.amplitude, unit);
        if (Number.isFinite(fp.time.frequencyHz)) push(`${nm}·驱动频率 f`, fp.time.frequencyHz, 'Hz');
        else if (Number.isFinite(fp.time.angularFrequency)) push(`${nm}·驱动角频率 ω`, fp.time.angularFrequency, 'rad/s');
        if (Number.isFinite(fp.time.phase) && fp.time.phase !== 0) push(`${nm}·初相 φ`, fp.time.phase, 'rad');
      } else if (vecMag != null) push(baseLabel, vecMag, unit);
    }
    const k = ph.stiffness ?? gv.stiffness ?? (e.params && e.params.stiffness);
    if (e.type === 'spring' && k != null) push('弹簧劲度 k', k, 'N/m');
    if (e.type === 'torsionSpring' && k != null) push('扭簧刚度 κ', k, 'N·m/rad');
    const L = gv.length ?? (e.params && e.params.length);
    if (L != null && (e.type === 'rope' || e.type === 'rod')) push(`${e.type === 'rope' ? '绳长' : '杆长'} L`, L, 'm');
    const th = gv.angleDeg ?? (e.params && e.params.angleDeg);
    if (th != null) push('倾角 θ', th, '°');
    const mu = ph.frictionPairMu ?? ph.friction ?? gv.friction;
    if (mu != null && mu > 0 && !known.some((x) => x.label === '摩擦系数 μ' && x.value === fmtNum(mu))) push('摩擦系数 μ', mu);
    const e1 = ph.restitution ?? gv.restitution;
    if (e1 != null && e1 >= 0.95) push(`${nm}·弹性碰撞 e=1`, 1, '');
  }
  const unknown = (p.unknowns || []).slice(0, 6);
  const topics = [FAMILY_TOPIC[family]].filter(Boolean);
  const route = ROUTE_TEMPLATES[family] ? ROUTE_TEMPLATES[family]({ plan: p, doc, g, ents }) : null;
  return { family, known: known.slice(0, 10), unknown, topics, route };
}

function fmtNum(x) {
  if (Number.isInteger(x)) return String(x);
  return String(Math.round(x * 100) / 100);
}

// 方向标签：主轴对齐给 '+y'/'−z' 式标签；离轴给分量元组。教学/解释/导演共用同一口径，
// 绝不把 '+y/向下' 之类的特定取向措辞硬编码进泛化场景文案（负电荷/旋转取向下会自相矛盾）。
function dirLabel(v) {
  const n = Math.hypot(v[0], v[1], v[2]);
  if (!(n > 0)) return '0';
  const u = [v[0] / n, v[1] / n, v[2] / n];
  const names = ['x', 'y', 'z'];
  let bi = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(u[i]) > Math.abs(u[bi])) bi = i;
  if (Math.abs(u[bi]) > 0.92) return (u[bi] >= 0 ? '+' : '−') + names[bi];
  return `(${v.map((x) => +x.toFixed(2)).join(',')})`;
}
function crossVec(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

// 解题路线模板：每族 3~4 步，套题面真值（确定性，无模型参与）。
const ROUTE_TEMPLATES = {
  'electromagnetic/capacitorDeflection': ({ ents }) => {
    const layout = assessCapacitorLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    if (!layout) return null;
    const th = capacitorTheory(layout);
    if (!th) return null;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    return [
      { title: '先由电容器参数推电场，而不是手写场向量', detail: `E=V/d=${layout.profile.voltage}/${layout.profile.plateSeparation}=${th.electricField.toFixed(4)}V/m，方向沿 normalAxis=${layout.profile.normalAxis}（正极板→负极板）；盒外严格为零、fringe field ignored` },
      { title: '写板内匀加速运动', detail: `a=qE/m=${sci(th.q)}×${th.electricField.toFixed(4)}/${sci(th.m)}=${th.acceleration.toFixed(4)}m/s²；板内飞行 t=${th.transitTime.toFixed(3)}s，横向偏移 ½at²=${th.deflectionIn.toFixed(4)}m` },
      { title: '出场后写惯性直线并闭合屏读数', detail: `出场横向速度 at=${th.exitNormalVelocity.toFixed(4)}m/s，方向角 ${(th.exitAngleRad * 180 / Math.PI).toFixed(2)}°；屏偏移理论值 ${th.screen ? th.screen.deflection.toFixed(4) : '无屏'}m` },
      { title: '解释量只作对照，碰撞/边缘理想化要披露', detail: `C=${sci(th.capacitance)}F、Q=${sci(th.charge)}C、U=${sci(th.energy)}J 只用于解释；极板${layout.profile.plateCollision === 'external-fixed-colliders' ? '是真实 fixed collider' : '未建碰撞体'}，测量必须来自轨迹曲率/直线拟合/detector 命中账` },
    ];
  },
  'electromagnetic/rutherfordScattering': ({ ents }) => {
    const layout = assessRutherfordLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    if (!layout) return null;
    const th = rutherfordTheory(layout);
    if (!th) return null;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    return [
      { title: '先识别有限均匀带电球的唯一场源', detail: `Q=${sci(th.Q)}C、a=${layout.derived.a.toFixed(3)}m、ɛ=${sci(layout.derived.eps)}F/m；球外 E=kQ r/r³，球内 E=kQ r/a³，r=a 连续，boundary=unbounded，没有矩形截断盒` },
      { title: '从远场初态确定 b 与 v∞', detail: `b=${th.impactParameter.toFixed(3)}m、v∞=${th.vInfinity.toFixed(3)}m/s，α=kQq/m=${sci(th.alpha)}m³/s²；理论只做事后对照，绝不回写 Boris 轨迹` },
      { title: '用排斥 Rutherford 公式预测 θ', detail: th.repulsive ? `tan(θ/2)=kQq/(m v∞²b) → θ=${th.scatteringAngleDeg.toFixed(2)}°，r_min=${th.closestDistance.toFixed(3)}m` : 'Qq<0 是吸引轨道，排斥公式不适用，解释应诚实 unsupported' },
      { title: '用守恒账和独立测量验收', detail: `解释器只由远场初末速度方向夹角测 θ，并核对 K+qφ、L=m r×v、远场速率恢复；撞核/内核穿越/未出远场都不能伪报散射角` },
    ];
  },
  'electromagnetic/particleCollision': ({ ents }) => {
    const layout = assessParticleCollisionLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    if (!layout) return null;
    const th = particleCollisionTheory(layout);
    if (!th) return null;
    const deg = (x) => (x * 180 / Math.PI).toFixed(1);
    const e = layout.restitution;
    return [
      { title: '先把入射速度按靶板法线分解', detail: `靶板法线 n=(${th.normal.map((x) => x.toFixed(3)).join(',')})；初始法向分量 vn=${th.normalIn.toFixed(3)}m/s、切向速率 vt=${th.tangentialSpeed.toFixed(3)}m/s。无摩擦接触只允许法向冲量，切向分量必须保留` },
      { title: '写法向恢复与能量账', detail: `v′n=−e·vn、e=${e.toFixed(2)}；固定靶理想化下 ΔK=−½m(1−e²)vn²。dynamic 靶必须用接触点有效质量，不能把固定靶公式硬套` },
      { title: '碰撞后继续写洛伦兹力', detail: `出射速度不是动画预设：它由 Boris 子步命中时间切分后的真实冲量给出。若 B=${layout.Bmag.toFixed(2)}T 启用，纯磁场不做功，r=|v′|/(|q|B/m) 只描述碰撞后的弯曲尺度` },
      { title: '用真实事件审计', detail: `右栏只读取 runtime.particleCollisions：核对入射/反射角、切向误差、法向恢复率、ΔK。无场变式必须直线；dynamic 靶审计动量闭合；材料吸收/隧穿/电离/摩擦/热明确不在模型内` },
    ];
  },
  'electromagnetic/cyclotron': ({ ents }) => {
    const all = ents && ents.length ? ents : [];
    const layout = findCyclotronLayout({ entities: all }, { enabledOnly: false });
    if (!layout) return null;
    const th = cyclotronTheory(layout);
    if (!(th.omega > 0)) return null;
    const time = layout.electric.params.time || {};
    const wf = time.waveform === 'square' ? '方波' : '正弦';
    const phi = time.phase || 0;
    const E0 = time.amplitude ?? Math.hypot(...(layout.electric.params.vector || [0, 0, 0]));
    return [
      { title: '先证回旋频率与速率无关', detail: `匀强 B=${th.B.toFixed(2)}T 中 qvB=mv²/r → ω=v/r=|q|B/m=${th.omega.toFixed(3)}rad/s，T=${th.period.toFixed(3)}s；速率增大只让 r 增大，半周期仍为 ${th.halfPeriod.toFixed(3)}s` },
      { title: '把电场限制在中心窄缝', detail: `D 内理想 E=0；只有窄缝盒内 E(t)=${E0.toFixed(2)}·${wf}(ωt+${phi.toFixed(2)}) 沿 ±x 交变。box 边界突变是教学理想化，不是工程 fringe field` },
      { title: '调共振相位', detail: `驱动 ωdrive=${(th.driveOmega || 0).toFixed(3)}rad/s 必须等于 ωc；每过半圈粒子反向穿缝时，电压也已反号，电场力仍沿运动方向做正功` },
      { title: '用轨迹读证据', detail: `相邻缝中心过零点的距离/2 是几何半径；比较穿缝入/出口速度、初末动能与实测半周期，改 B/q/m 或失谐驱动都必须真实失败，不看预定曲线` },
    ];
  },
  'electromagnetic/massSpectrometer': ({ ents }) => {
    const all = ents && ents.length ? ents : [];
    const layout = findMassSpectrometerLayout({ entities: all }, { enabledOnly: false });
    if (!layout) return null;
    const parts = layout.particles.slice().sort((a, b) => (a.physics?.charge?.mass || 0) - (b.physics?.charge?.mass || 0));
    const Ev = layout.electric.params.vector || [0, 0, 0];
    const Bsv = layout.selectorB.params.vector || [0, 0, 0];
    const Bav = layout.analyzerB.params.vector || [0, 0, 0];
    const E = Math.hypot(...Ev), Bs = Math.hypot(...Bsv), Ba = Math.hypot(...Bav);
    if (!(E > 0) || !(Bs > 0) || !(Ba > 0) || parts.length < 2) return null;
    if (!(layout.activeDetectors || []).length) {
      return [
        { title: '先确认探测证据前提已经消失', detail: '荧光探测屏缺失或被关闭：轨迹仍可真实积分，但“屏上落点/命中标记/命中位移=2r”没有任何探测账可审计' },
        { title: '只能做无屏边界说明', detail: '可以讲 qvB=mv²/r 的理论半径排序，却不能宣称质量比已被屏上读数验证；解释器必须 unsupported 或负向收官' },
      ];
    }
    const vSel = E / Bs;
    const sci = (x) => (Math.abs(x) >= 0.01 ? fmtNum(x) : Number(x).toExponential(2));
    const m0 = parts[0].physics.charge.mass;
    const rows = parts.map((p) => {
      const m = p.physics.charge.mass;
      const q = Math.abs(p.physics.charge.q);
      return { name: p.name || '粒子', m, q, r: m * vSel / (q * Ba), ratio: m / m0 };
    });
    const vRef = parts[0].physics.linvel || [vSel, 0, 0];
    const qSign = (parts[0].physics.charge.q || 1) >= 0 ? 1 : -1;
    const vxb = crossVec(vRef, Bsv);
    const qeDir = dirLabel([Ev[0] * qSign, Ev[1] * qSign, Ev[2] * qSign]);
    const qvbDir = dirLabel([vxb[0] * qSign, vxb[1] * qSign, vxb[2] * qSign]);
    const bend = crossVec(vRef, Bav);
    const bendDir = dirLabel([bend[0] * qSign, bend[1] * qSign, bend[2] * qSign]);
    const ratioTxt = rows.map((r) => +r.ratio.toFixed(3)).join(':');
    const radiusTxt = rows.map((r) => r.r.toFixed(3)).join('/');
    return [
      { title: '先在速度选择区定速率', detail: `F=q(E+v×B)；qE 沿 ${qeDir}、q(v×B) 沿 ${qvbDir}。v=E/B选=${fmtNum(E)}/${fmtNum(Bs)}=${vSel.toFixed(2)} m/s 时二力等值反向，束流不偏转` },
      { title: '分析区只保留磁力', detail: `离开选择区后 E=0，匀强磁场不做功、速率保持 ${vSel.toFixed(2)} m/s；磁力指向 ${bendDir}，充当向心力 qvB=mv²/r` },
      { title: '由半径公式排队', detail: `r=mv/(|q|B分析)；本场景 q 相同、v/B 相同，所以 r∝m。理论半径 ${radiusTxt} m，质量比（归一）${ratioTxt}` },
      { title: '读屏反推质量', detail: `半圆后回到入口平面，入射点到命中点距离=2r；屏上亮斑间距/半径比应与质量比 ${ratioTxt} 一致，偏差来自真实 Boris 积分而非手写动画` },
    ];
  },
  'electromagnetic/magneticMirror': ({ ents }) => {
    const layout = assessMagneticMirrorLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    if (!layout) return null;
    if (layout.bottle?.params?.enabled === false) {
      return [
        { title: '先确认磁镜前提已经消失', detail: '磁场被关闭：qv×B=0，粒子应沿初速方向惯性直线；mirror condition 与 μ 没有可定义对象' },
        { title: '用直线负证收尾', detail: '轨迹方向和速率都应保持不变；解释器必须 supported:false，不能把偶然经过场盒端部讲成磁镜反射' },
      ];
    }
    if (!(layout.curvatureK > 0)) {
      return [
        { title: 'k=0 是均匀磁场退化对照', detail: '磁瓶曲率为零时两端不会汇聚，μ 不产生平行回复效应；粒子应做普通回旋/螺旋而不是磁镜往返' },
        { title: '诚实声明反射不存在', detail: 'v∥ 不应发生由磁镜引起的符号反转；解释器必须 supported:false' },
      ];
    }
    const th = magneticMirrorTheory(layout);
    if (!th) return null;
    return [
      { title: '先分解平行/垂直速度', detail: `中心 B0=${layout.B0.toFixed(2)}T；v∥=${Math.abs(layout.vParallel0).toFixed(2)}m/s、v⊥=${layout.vPerp0.toFixed(2)}m/s，sin²θ0=${layout.pitchSinSq.toFixed(3)}` },
      { title: '磁汇聚用 μ 近似写镜点', detail: `μ=mv⊥²/(2B) 绝热近似；sin²θ0=B0/Bmirror → Bmirror=${th.Bmirror.toFixed(2)}T，近轴估计 x≈±${(th.axialMirrorX ?? 0).toFixed(2)}m` },
      { title: '用轨迹独立验证', detail: '转折点必须由 v∥ 符号反转从速度序列测出，再对照 |B|；μ 只作诊断，不允许求解器强制守恒；纯磁总速率应守恒' },
      { title: '损失锥是反证边界', detail: `端盖临界 sin²θ≈${th.lossConeSinSq.toFixed(3)}；垂直份额太小会真实穿端逃逸，k=0/关 B 则没有磁镜` },
    ];
  },
  'electromagnetic/helicalMotion': ({ ents }) => {
    const all = ents && ents.length ? ents : [];
    const layout = assessHelicalLayout({ entities: all }, { enabledOnly: false }).layout;
    if (!layout) return null;
    const magOff = layout.magnetic?.params?.enabled === false || !(layout.Bmag > 1e-9);
    if (magOff) {
      const why = layout.magnetic?.params?.enabled === false ? '磁场被关闭' : '磁场向量为零';
      return [
        { title: '先确认磁场前提已经消失', detail: `${why}：qv×B=0，回旋频率、半径和螺距都没有可定义对象；本路线只做负向反证` },
        { title: '用惯性直线检验', detail: `初速 (${layout.v0.map((x) => x.toFixed(3)).join(',')}) m/s 应保持方向和大小不变，轨迹应是 r(t)=r0+v0t 的直线` },
        { title: '诚实声明解释边界', detail: '若轨迹保持直线，结论是无磁场则无螺旋；解释器必须 supported:false，不得补算 T/r/p，也不得把屏幕附近事件伪装成回旋命中' },
      ];
    }
    const th = helicalTheory(layout);
    if (!th) return null;
    const axis = dirLabel(layout.B);
    const qSign = layout.q >= 0 ? 1 : -1;
    const vxb = crossVec(layout.v0, layout.B);
    const forceDir = dirLabel([vxb[0] * qSign, vxb[1] * qSign, vxb[2] * qSign]);
    const planar = Math.abs(layout.vParallel) <= Math.max(1e-5, layout.speed0 * 1e-4);
    if (planar) {
      return [
        { title: '先确认初速没有平行分量', detail: `B 沿 ${axis}；v∥=${layout.vParallel.toFixed(3)} m/s≈0，v⊥=${layout.vPerp.toFixed(3)} m/s，运动应留在垂直 B 的平面内` },
        { title: '垂直分量写平面圆方程', detail: `qv⊥B=mv⊥²/r → r=${th.radius.toFixed(3)}m，T=${th.period.toFixed(3)}s；初始磁力方向为 ${forceDir}，手性由 q 与 B 共同决定` },
        { title: '用平面圆证据收尾', detail: '圆拟合测半径、相位展开测周期、轴向回归应给出近零位移/螺距；出场屏无命中与理论一致，end 由圆周节拍而非假端点收官' },
      ];
    }
    return [
      { title: '先把初速按磁场轴分解', detail: `B 沿 ${axis}；v∥=${layout.vParallel.toFixed(3)} m/s 不受磁力改变，v⊥=${layout.vPerp.toFixed(3)} m/s 只在垂直平面内旋转，合速率 ${layout.speed0.toFixed(3)} m/s 不变` },
      { title: '垂直分量写圆周方程', detail: `qv⊥B=mv⊥²/r → r=mv⊥/(|q|B)=${th.radius.toFixed(3)}m，T=2πm/(|q|B)=${th.period.toFixed(3)}s；初始磁力方向为 ${forceDir}，手性由 q 与 B 共同决定` },
      { title: '平行分量匀速拉伸', detail: `v∥ 与 B 共线，v×B 的平行部分为零；每圈沿轴前进 p=v∥T=${th.pitch.toFixed(3)}m。v∥ 只改变螺距，不改变半径/周期` },
      { title: '用真实轨迹独立验证', detail: '轨迹圆拟合测半径、相位展开测周期、沿 B 位移回归测 v∥/螺距；探测器只记录出场端点。改 v∥=0 应退成平面圆，关 B 必须直线且 unsupported' },
    ];
  },
  'electromagnetic/exbDrift': ({ ents }) => {
    const all = ents && ents.length ? ents : [];
    const layout = assessExbDriftLayout({ entities: all }, { enabledOnly: false, returnPartial: true }).layout;
    if (!layout) return null;
    const th = exbDriftTheory(layout);
    if (!(th.driftSpeed > 0)) return null;
    const vtxt = th.driftVelocity.map((x) => x.toFixed(2)).join(',');
    const rows = th.particles.map((p) => `${p.name.replace(/[（(].*$/, '')}: q/m=${p.qOverM >= 0 ? '+' : '−'}${Math.abs(p.qOverM).toFixed(0)}C/kg，T=${p.period.toFixed(3)}s，r=${p.radiusTheory.toFixed(3)}m`).join('；');
    return [
      { title: '先写正交场中的洛伦兹力', detail: `F=q(E+v×B)。E=${th.Emag.toFixed(2)}V/m、B=${th.Bmag.toFixed(2)}T 垂直；把垂直平面速度分解为恒定漂移 vE 与回旋扰动 w` },
      { title: '求引导中心漂移', detail: `令 E+vE×B=0 → vE=E×B/B²=(${vtxt})m/s。表达式不含 q、m 或电荷符号，因此三组粒子的平均漂移必须相同` },
      { title: '回旋部分仍依赖荷质比', detail: `w 满足 dw/dt=(q/m)w×B：${rows}；负离子手性反转，慢荷质比组周期/半径更大` },
      { title: '用位置序列独立测量', detail: '从真实位置序列去回旋拟合平均漂移、相位展开测周期、谐波幅值测半径；电场做功使瞬时速率振荡，绝不把速率守恒或理论 vE 冒充实测' },
    ];
  },
  'electromagnetic/velocitySelector': ({ ents }) => {
    const all = ents && ents.length ? ents : [];
    const ef = all.find((e) => e.type === 'field' && e.params?.field === 'electric');
    const bf = all.find((e) => e.type === 'field' && e.params?.field === 'magnetic');
    const parts = all.filter((e) => e.physics?.body === 'dynamic' && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
    const E = ef ? Math.hypot(...(ef.params.vector || [0, 0, 0])) : null;
    const B = bf ? Math.hypot(...(bf.params.vector || [0, 0, 0])) : null;
    if (!(E > 0) || !(B > 0)) return null;
    const vSel = E / B;
    const speeds = parts.map((e) => Math.hypot(...(e.physics?.linvel || [0, 0, 0])));
    const fast = speeds.length ? Math.max(...speeds) : null;
    const slow = speeds.length ? Math.min(...speeds) : null;
    // 方向全部从真实矢量实算：qE 沿 sign(q)·E、q(v×B) 沿 sign(q)·(v0×B)。
    // 负电荷/旋转取向下自动反号换轴，绝不硬编码 '+y/向下'（与负电荷物理自相矛盾的根源）。
    const ref = parts.find((e) => Math.abs(Math.hypot(...(e.physics?.linvel || [0, 0, 0])) - vSel) < 0.08 * Math.max(vSel, 1)) || parts[0];
    const Ev = ef.params.vector || [0, 0, 0];
    const Bv = bf.params.vector || [0, 0, 0];
    const v0 = ref ? (ref.physics?.linvel || [0, 0, 0]) : [0, 0, 0];
    const qSign = (ref?.physics?.charge?.q ?? 1) >= 0 ? 1 : -1;
    const qeDir = dirLabel([Ev[0] * qSign, Ev[1] * qSign, Ev[2] * qSign]);
    const vxb = crossVec(v0, Bv);
    const qvbDir = dirLabel([vxb[0] * qSign, vxb[1] * qSign, vxb[2] * qSign]);
    const beamDir = dirLabel(crossVec(Ev, Bv));
    return [
      { title: '写洛伦兹力并分解方向', detail: `F = q(E + v×B)；本场景 qE 沿 ${qeDir}、q(v×B) 沿 ${qvbDir}，束流方向（${beamDir}）无横向力` },
      { title: '求无偏转速度', detail: `qE = qvB → v = E/B = ${fmtNum(E)}/${fmtNum(B)} = ${vSel.toFixed(2)} m/s；此时横向合力精确为零` },
      { title: '比较快慢粒子偏转', detail: `v > E/B 时 qvB 占优向 ${qvbDir} 偏；v < E/B 时 qE 占优向 ${qeDir} 偏（本场景快/慢约 ${fast ? fast.toFixed(1) : '—'}/${slow ? slow.toFixed(1) : '—'} m/s）` },
      { title: '读屏验证选择作用', detail: `分析屏记录穿过位置：标准束落点≈无场直通点；快慢束落点沿 ${qeDir}/${qvbDir} 两侧分离，说明只有目标速度保持直线` },
    ];
  },
  complexChain: ({ plan, doc, g, ents }) => {
    const all = ents && ents.length ? ents : ((doc && doc.entities) || []);
    const cc = (plan && plan.complexChain) || {};
    const ball = all.find((e) => e.type === 'sphere');
    const block = all.find((e) => (e.name || '').includes('滑块') || e.physics?.frictionPairRole === 'block');
    const plank = all.find((e) => (e.name || '').includes('木板') || e.physics?.frictionPairRole === 'plank');
    const sp = all.find((e) => e.type === 'spring');
    const m1 = ball?.physics?.mass ?? ball?.given?.mass ?? cc.ballMass ?? 0.5;
    const m2 = block?.physics?.mass ?? block?.given?.mass ?? cc.blockMass ?? 1.6;
    const h = cc.dropH ?? (ball?.transform?.pos ? Math.max(0.2, ball.transform.pos[1] - 0.24) : 1.6);
    const R = cc.loopRadius ?? 0.46;
    const k = sp?.params?.stiffness ?? cc.stiffness ?? 5.5;
    const mu = block?.physics?.frictionPairMu ?? plank?.physics?.frictionPairMu ?? block?.given?.friction ?? cc.muPair ?? 0.15;
    const vExit = Math.sqrt(2 * g * h);
    const vCrit = Math.sqrt(g * R);
    const vTop = h > 2 * R ? Math.sqrt(2 * g * (h - 2 * R)) : 0;
    return [
      { title: '凹槽滑降与过环', detail: `v_出 = √(2gh) = ${vExit.toFixed(2)} m/s；环顶 v_顶 = ${vTop.toFixed(2)} > 临界 √(gR) = ${vCrit.toFixed(2)} m/s` },
      { title: '出轨居中撞击', detail: `m₁v₁ = m₁v₁′ + m₂v₂′（m₁=${fmtNum(m1)}kg 撞 m₂=${fmtNum(m2)}kg，动量即时分配）` },
      { title: '软弹簧深幅储能', detail: `½m₂v₂′² = ½kx² + E_板 + Q_摩（k = ${fmtNum(k)} N/m，大行程压缩后回弹）` },
      { title: '板块摩擦耦合', detail: `f = μm₂g = ${fmtNum(mu)}×${fmtNum(m2)}×${fmtNum(g)} = ${(mu * m2 * g).toFixed(2)} N（光滑地面带动木板滑行）` },
    ];
  },
  track: ({ doc, g, ents }) => {
    const all = ents && ents.length ? ents : ((doc && doc.entities) || []);
    const ball = all.find((e) => e.type === 'sphere');
    const R = 0.46;
    const h = ball?.transform?.pos ? Math.max(0.2, ball.transform.pos[1] - 0.24) : 1.6;
    return [
      { title: '机械能守恒', detail: `v_底 = √(2gh) = √(2×${fmtNum(g)}×${h.toFixed(2)}) = ${Math.sqrt(2 * g * h).toFixed(2)} m/s` },
      { title: '最高点临界条件', detail: `N + mg = mv²/R → 临界 v_min = √(gR) = ${Math.sqrt(g * R).toFixed(2)} m/s（需 h ≥ 2.5R = ${(2.5 * R).toFixed(2)}m）` },
      { title: '诚实单侧凹槽验证', detail: '高释放贴内凹壁稳过环顶；手动调低释放高度 < 2.5R 即真实脱轨内落' },
    ];
  },
  gyroscopePrecession: ({ doc, g }) => {
    const st = analyzeGyroscope(doc).systems[0];
    if (!st) return null;
    const th = st.theory;
    const omega = th.precessionRateFast;
    return [
      { title: '先写支点重力矩', detail: `τ=r×mg，幅值 mgr=${fmtNum(th.mass)}×${fmtNum(g)}×${fmtNum(th.comDistance)}=${th.gravityTorque.toFixed(3)} N·m；方向水平且垂直于轮轴` },
      { title: '识别角动量方向变化', detail: `快旋时 L≈I_sω_s=${th.spinAngularMomentum.toFixed(3)} kg·m²/s；dL/dt=τ 改变 L 的方向，不是先改变它的大小` },
      { title: '代入快进动近似', detail: omega != null ? `Ω≈mgr/(I_sω_s)=${th.gravityTorque.toFixed(3)}/(${fmtNum(th.spinInertia)}×${fmtNum(Math.abs(th.spinRate))})=${omega.toFixed(3)} rad/s，T=${th.precessionPeriodFast.toFixed(3)}s` : 'ω_s→0：快进动近似失效，不能代入稳定 Ω' },
      { title: '读真实进动角并核对边界', detail: '运行后测量积分质心轨迹的方位角斜率；本通道是理想无摩擦支点/轴承、无接触的降阶三维刚体，章动和能量漂移都如实报告' },
    ];
  },
  massivePulleyAtwood: ({ doc, g }) => {
    const st = findMassivePulleyAtwood(doc).systems[0];
    if (!st) return null;
    const th = st.theory;
    return [
      { title: '滑轮转动惯量进入有效质量', detail: `(m₁−m₂)g=(m₁+m₂+I/R²)a：(${fmtNum(st.mass1)}−${fmtNum(st.mass2)})×${fmtNum(g)}=(${fmtNum(st.mass1)}+${fmtNum(st.mass2)}+${fmtNum(st.effectiveMass)})a → a=${fmtNum(th.acceleration)} m/s²` },
      { title: '两侧张力不相等', detail: `T₁=m₁(g−a)=${fmtNum(th.tension1)} N；T₂=m₂(g+a)=${fmtNum(th.tension2)} N；T₁−T₂=${fmtNum(th.tension1 - th.tension2)} N=Ia/R²` },
      { title: '绳不打滑 + 实测对照', detail: `v=Rω、a=Rα（R=${fmtNum(st.radius)}m）；解释器拟合重侧速度与滑轮角速度，并读取约束冲量张力，不拿理论曲线冒充实测` },
    ];
  },
  rollingInertiaRace: ({ doc, g }) => {
    const st = analyzeRollingInertiaRace(doc).systems[0];
    if (!st) return null;
    const rows = st.racers.slice().sort((a, b) => a.beta - b.beta);
    const fastest = rows[0], slowest = rows[rows.length - 1];
    const ratio = Math.sqrt((1 + slowest.beta) / (1 + fastest.beta));
    const strictest = rows.reduce((a, r) => (r.requiredMu > a.requiredMu ? r : a), rows[0]);
    return [
      { title: '写纯滚动约束与能量分配', detail: `接触无滑：v=ωR、a=αR；平动 ½mv² 与转动 ½Iω² 同时分走重力势能` },
      { title: '推出共同加速度公式', detail: `β=I/(mR²) → a=g·sinθ/(1+β)。本坡 θ=${st.geometry.thetaDeg.toFixed(1)}°：${rows.map((r) => `${r.shapeLabel} β=${formatBeta(r.beta)}, a=${r.theoryA.toFixed(3)}`).join('；')} m/s²` },
      { title: '比较同行程时间比', detail: `t=√(2s(1+β)/(g·sinθ))，s=${st.travelS.toFixed(3)}m；快慢与 m/R 相消，只由 √(1+β) 决定。${slowest.shapeLabel}/${fastest.shapeLabel} 理论时间比=${ratio.toFixed(3)}` },
      { title: '检查静摩擦与实测证据', detail: `μmin=β/(1+β)·tanθ，最严格要求 ${strictest.shapeLabel}=${strictest.requiredMu.toFixed(3)}；运行后逐道核对到达顺序/时间与 v/(ωR)，滑滚不得冒充纯滚动` },
    ];
  },
  turntableDrop: ({ doc }) => {
    const st = analyzeTurntableDrop(doc).systems[0];
    if (!st) return null;
    const wf0 = st.tableInertiaY * st.omega0Doc / (st.tableInertiaY + st.objectMass * st.dropR0 * st.dropR0 + st.objectInertiaY);
    return [
      { title: '先隔离系统与转轴', detail: `转盘+落物对竖直轴外力矩≈0；落物初角速度为 0，接触前 L0=I0ω0=${(st.tableInertiaY * st.omega0Doc).toFixed(3)} kg·m²/s` },
      { title: '写末态转动惯量', detail: `物块近共同旋转时按质点轨道项 m·rf² 加自身 Iself；若以落点 r0=${st.dropR0.toFixed(2)}m 粗估，ωf≈${wf0.toFixed(2)} rad/s` },
      { title: '运行后只认稳定窗实测', detail: '解释器从接触前/末态稳定窗测 ω0、ωf、rf，并同时列切向滑移、轨道角速度 Ω=(r×v)y/r² 与角动量账漂移' },
      { title: '检查模型边界', detail: `外周挡边是 ${st.rimSegments} 段真实碰撞几何，只提供径向支承；轴承摩擦/空气阻力理想化为零，数值接触账超差必须 fail` },
    ];
  },
  atwood: ({ doc, g, ents }) => {
    const all = ents && ents.length ? ents : ((doc && doc.entities) || []);
    // doc 形态：onPulley 动态体；plan 形态：球实体 given.mass
    let hung = all.filter((e) => e.physics && e.physics.body === 'dynamic' && e.physics.onPulley);
    if (!hung.length) hung = all.filter((e) => e.type === 'sphere');
    const [m1, m2] = hung.map((e) => (e.physics ? e.physics.mass : (e.given && e.given.mass))).filter((m) => m > 0).sort((a, b) => b - a);
    if (m1 == null || m2 == null) return null;
    return [
      { title: '整体法求加速度', detail: `a = (m₁−m₂)g/(m₁+m₂) = (${m1}−${m2})×${fmtNum(g)}/(${m1}+${m2}) = ${fmtNum((m1 - m2) * g / (m1 + m2))} m/s²` },
      { title: '隔离法求绳张力', detail: `T = 2m₁m₂g/(m₁+m₂) = ${fmtNum(2 * m1 * m2 * g / (m1 + m2))} N` },
      { title: '对照实测', detail: '运行后由解释器在零初速匀加速前提下用端点反解 a=2d/t²（样本不足时 v/t）对照理论值' },
    ];
  },
  projectileToSlope: () => [
    {title:'分解位移', detail:'沿水平方向匀速，竖直方向加速度为 −g。'},
    {title:'回落条件', detail:'令法向位移 d(t) = (vₓ sinθ + vᵧ₀ cosθ)t − ½gt² cosθ 为零，取正根。'},
    {title:'离坡最远', detail:'法向速度为零时 d 最大，此时速度平行坡面。'},
  ],
  plankFriction: ({ doc }) => {
    const plank = doc.entities.find((e) => e.type === 'box' && e.physics?.frictionPairRole === 'plank');
    const block = doc.entities.find((e) => e.type === 'box' && e.physics?.frictionPairRole === 'block');
    if (!plank || !block) return [];
    const M = plank.physics.mass ?? 2, m = block.physics.mass ?? 1;
    const mu = plank.physics.frictionPairMu ?? block.physics.frictionPairMu ?? 0.2;
    const g = Math.abs(doc.gravity || -9.81);
    const f = mu * m * g;
    const fB = Math.hypot(...(block.physics.force || [0, 0, 0]));
    const fP = Math.hypot(...(plank.physics.force || [0, 0, 0]));
    if (fB > 1e-9 && !(fP > 1e-9)) {
      const Fcrit = f * (1 + m / M);
      const a1 = fB > Fcrit ? (fB - f) / m : fB / (M + m);
      const a2 = fB > Fcrit ? f / M : fB / (M + m);
      return [
        { title: '判定是否相对滑动', detail: `滑动摩擦力 f = μmg = ${mu}×${m}×${g.toFixed(2)} = ${f.toFixed(3)} N；临界拉力 F_临 = μmg(1+m/M) = ${Fcrit.toFixed(3)} N < F = ${fB.toFixed(2)} N，发生相对滑动` },
        { title: '隔离法求双体加速度', detail: `小物块：a₁ = (F - f)/m = ${a1.toFixed(3)} m/s²；长木板：a₂ = f/M = ${a2.toFixed(3)} m/s²` },
        { title: '求相对加速度', detail: `物块相对木板加速度 a_rel = a₁ - a₂ = ${(a1 - a2).toFixed(3)} m/s²` },
      ];
    }
    return [
      { title: '计算板-块滑动摩擦', detail: `f = μmg = ${f.toFixed(3)} N` },
      { title: '分别列牛顿第二定律', detail: `木板受外力与反摩擦，物块仅受滑动摩擦加速` },
    ];
  },
  conveyor: ({ doc, g, ents }) => {
    const belt = (ents || []).find((e) => e.type === 'conveyor');
    const obj = (ents || []).find((e) => e.physics && e.physics.body === 'dynamic');
    if (!belt) return null;
    const vB = Math.abs(belt.params?.speed || 0);
    const mu = belt.physics?.friction ?? 0.2;
    const a = mu * g;
    const t1 = a > 1e-6 ? vB / a : 0;
    const x1 = a > 1e-6 ? (vB * vB) / (2 * a) : 0;
    const m = obj?.physics?.mass ?? 1;
    const Q = 0.5 * m * vB * vB;
    return [
      { title: '滑动摩擦加速', detail: `物块轻放初速为 0，相对带面向后滑动，受向前滑动摩擦力 f = μmg，加速度 a = μg = ${fmtNum(mu)}×${fmtNum(g)} = ${a.toFixed(3)} m/s²` },
      { title: '求共速时间与位移', detail: `t₁ = v_带/(μg) = ${t1.toFixed(3)} s；匀加速对地位移 x₁ = v_带²/(2μg) = ${x1.toFixed(3)} m（达带速后摩擦力归零随带匀速）` },
      { title: '相对划痕与摩擦生热', detail: `相对划痕 Δx = v_带·t₁ − x₁ = ${x1.toFixed(3)} m；摩擦生热 Q = μmgΔx = ½mv_带² = ${Q.toFixed(2)} J` },
    ];
  },
  slidingPair: () => [
    {title:'水平动量', detail:'光滑地面不提供水平外力，板与块的水平总动量不变。'},
    {title:'摩擦生热', detail:'滑动摩擦力大小乘以相对滑动路程，得到系统损失的水平动能。'},
  ],
  incline: ({ doc, g, ents }) => {
    const ramp = (ents || []).find((e) => e.type === 'ramp');
    const th = ramp && ramp.params ? (ramp.params.angleDeg ?? Math.abs((ramp.transform.rot || [0, 0, 0])[2] * 180 / Math.PI)) : null;
    if (th == null) return null;
    const mu = inclineFriction(doc);
    const thR = th * Math.PI / 180;
    const a = mu > 0 ? g * (Math.sin(thR) - mu * Math.cos(thR)) : g * Math.sin(thR);
    return [
      { title: '受力分解', detail: `沿斜面：重力分量 mg·sinθ${mu > 0 ? ' − 摩擦 μmg·cosθ' : '（光滑面无摩擦）'}` },
      { title: '牛顿第二定律', detail: `a = g(sinθ${mu > 0 ? '−μcosθ' : ''}) = ${fmtNum(g)}×${mu > 0 ? `(sin${fmtNum(th)}°−${fmtNum(mu)}·cos${fmtNum(th)}°)` : `sin${fmtNum(th)}°`} = ${fmtNum(a)} m/s²` },
      { title: '运动学求未知量', detail: 'v² = 2a·s（斜面长已知时直接代入）' },
    ];
  },
  projectile: ({ doc, g, ents }) => {
    const m = (ents || []).find((e) => e.physics && e.physics.body === 'dynamic' && (e.physics.linvel || [0]).some((x) => Math.abs(x) > 0.05));
    if (!m) return null;
    const [vx, vy] = m.physics.linvel;
    return [
      { title: '分解初速度', detail: `v₀ 分解：水平 ${fmtNum(vx)} m/s（匀速）× 竖直 ${fmtNum(vy)} m/s（加速度 −g）` },
      { title: '竖直方向求时间', detail: vy > 0
        ? `上升高度 h = vy²/(2g) = ${fmtNum(vy * vy / (2 * g))} m`
        : '下落高度已知时由 h = ½gt²（或 vy·t+½gt²）解 t' },
      { title: '水平方向求射程', detail: `R = vx·t（t 为飞行总时间）` },
    ];
  },
  freefall: ({ g }) => [
    { title: '判定运动类型', detail: '只受重力 → 匀变速直线运动，a = g' },
    { title: '选公式', detail: 'v = gt；h = ½gt²；v² = 2gh（三个方程两个独立）' },
    { title: '代入求解', detail: `g = ${fmtNum(g)} m/s² 代入即可` },
  ],
  momentum: ({ ents }) => {
    const dyn = (ents || []).filter((e) => e.physics && e.physics.body === 'dynamic' && e.type === 'sphere');
    if (dyn.length < 2) return null;
    const [a, b] = dyn;
    return [
      { title: '判断系统', detail: `两球 + 光滑面 → 系统动量守恒：m₁u₁+m₂u₂ = m₁v₁+m₂v₂` },
      { title: '判断碰撞类型', detail: (a.physics.restitution ?? 0) >= 0.95 && (b.physics.restitution ?? 0) >= 0.95
        ? 'e=1 弹性碰撞 → 动量守恒 + 动能守恒两式联立'
        : `e<1 → 动量守恒 + 恢复系数 e·(u₁−u₂) = −(v₁−v₂)` },
      { title: '联立求解', detail: '解出碰后 v₁、v₂，运行后由解释器对照实测' },
    ];
  },
  springCradle: ()=>[
    {title:'先看摆球相碰',detail:'各球有独立悬绳，碰撞把运动传给与弹簧相连的端球。'},
    {title:'读取弹簧响应',detail:'只用碰撞后实际表面间距 L 计算 ΔL=L−L₀；k|ΔL| 是弹力大小，不含阻尼和其它力。'},
    {title:'比较局部运动',detail:'这是多体碰撞加弹簧和悬绳的装置，不套单个振子的周期。'},
  ],
  spring: ({ doc, ents, g }) => {
    const sp = (ents || []).find((e) => e.type === 'spring');
    const m = (ents || []).find((e) => e.physics && e.physics.body === 'dynamic');
    if (!sp || !m) return null;
    const ideal=idealSpringOscillator(doc);
    if(!ideal)return [{title:'胡克定律',detail:'F = kx（x 为本弹簧形变量）；没有满足条件的单一轴向无阻尼振子，不套简谐周期。'}];
    const {k,m:mm}=ideal;
    return [
      { title: '胡克定律', detail: `F = kx（k = ${fmtNum(k)} N/m，x 为形变量）` },
      { title: '简谐周期', detail: `T = 2π√(m/k) = 2π√(${fmtNum(mm)}/${fmtNum(k)}) = ${fmtNum(2 * Math.PI * Math.sqrt(mm / k))} s` },
      { title: '能量转化', detail: `弹性势能 ½kx² ↔ 动能 ½mv² ↔ 重力势能 mgh（${g ? '竖直振子含重力势' : ''}总机械能守恒于无阻尼时）` },
    ];
  },
  pendulum: ({ ents, g, plan }) => {
    const r = (ents || []).find((e) => e.type === 'rope');
    const aRope = (plan && plan.attaches || []).find((a) => a.type === 'rope');
    const L = (r && r.params ? r.params.length : null) ?? (aRope && aRope.length) ?? null;
    if (L == null) return null;
    return [
      { title: '受力分析', detail: '绳张力 + 重力；切向分量提供回复力' },
      { title: '小角度简谐', detail: `T = 2π√(L/g) = 2π√(${fmtNum(L)}/${fmtNum(g)}) = ${fmtNum(2 * Math.PI * Math.sqrt(L / g))} s` },
      { title: '圆周关系', detail: '最高/最低点用牛顿第二定律沿绳方向列式（T ± mg = mv²/L）' },
    ];
  },
  celestial: () => [
    { title: '引力做向心力', detail: 'GMm/r² = mv²/r → v = √(GM/r)' },
    { title: '开普勒第三定律', detail: 'T² ∝ r³（圆轨道 T = 2π√(r³/GM)）' },
    { title: '代入求解', detail: '运行后由解释器对照实测周期/速率' },
  ],
  rotation: () => [
    { title: '转动描述', detail: 'ω = 2π/T；线速度 v = ωr' },
    { title: '向心力', detail: 'F = mω²r = mv²/r（由摩擦/约束提供）' },
    { title: '守恒量', detail: '无外力矩时角动量 L = Iω 守恒' },
  ],
  leverTorque: ({ ents, g, doc }) => {
    const rows = findLeverTorqueAssemblies(doc || { entities: ents || [], gravity: -g }).assemblies;
    if (rows.length < 2) return null;
    const bal = rows.find((r) => r.balanced) || rows[0];
    const unbal = rows.find((r) => !r.balanced) || rows[rows.length - 1];
    return [
      { title: '先统一支点取矩', detail: `每个质量块和梁都对同一支点列 τz=(r×F)z；右台支点偏移 ${unbal.pivotOffsetX.toFixed(2)}m，不能直接沿用梁质心力臂` },
      { title: '平衡台验证 ΣM=0', detail: `平衡台净力矩理论 ${bal.netTorqueZ.toExponential(2)}N·m；若仍快速转动，说明有外力/约束被改动，而不是「平衡也会自己加速」` },
      { title: '失衡台用转动定律', detail: `总转动惯量 I=${unbal.inertiaZ.toFixed(3)}kg·m²，净力矩 τ=${unbal.netTorqueZ.toFixed(3)}N·m，初角加速度 α=τ/I=${unbal.alpha0.toFixed(3)}rad/s²` },
      { title: '读真实角速度斜率', detail: '运行后用梁的真实 ωz(t) 初段斜率对照 α，不用视觉旋转或脚本角度；fixed joint 求解残量会在误差行中显示' },
    ];
  },
  flywheelBrake: ({ doc }) => {
    const st = analyzeFlywheelBrake(doc).systems[0];
    if (!st) return null;
    return [
      { title: '先写库仑制动力矩', detail: `τf=μNR=${st.theory.frictionTorque.toFixed(3)}N·m；正压力 N 与有效半径 R 是显式输入理想化，制动钳视觉不是接触块变形模型` },
      { title: '用轴惯量列角减速', detail: `I=${st.inertia.toFixed(5)}kg·m²，α=-τf/I，|α|=${st.theory.alphaMagnitude.toFixed(3)}rad/s²；真实 solver ω(t) 应近似直线下降` },
      { title: '代入停止时间/停止角', detail: `tstop=I|ω0|/(μNR)=${st.theory.stopTime.toFixed(3)}s，θstop=Iω0²/(2μNR)=${st.theory.stopAngle.toFixed(2)}rad；摩擦功 μNR·θ 应耗散初始 K0=${st.theory.initialKeRot.toFixed(2)}J` },
      { title: '检查停后边界', detail: '静止 clamp 只允许恰好抵消残余角动量，不得超过库仑上限或反向驱动；撤去制动器/改斜轴必须 unsupported/fail' },
    ];
  },
  torsionPendulum: ({ doc }) => {
    const st = analyzeTorsionPendulum(doc).systems[0];
    if (!st) return null;
    return [
      { title: '写出扭簧恢复力矩', detail: `τ=-κ(θ-θ0)，κ=${st.stiffness.toFixed(3)}N·m/rad；轴承只提供约束，不提供沿自由轴的驱动力矩` },
      { title: '用轴惯量列转动方程', detail: `Iθ¨+κ(θ-θ0)=0，I=${st.inertia.toFixed(5)}kg·m²；ω0=√(κ/I)=${st.theory.omega0.toFixed(3)}rad/s` },
      { title: '代入周期并实测对照', detail: `T=2π√(I/κ)=${st.theory.period.toFixed(3)}s；解释器用四元数轴向角 θ−θ0 零穿越实测，κ×2 应使 T×1/√2，I×2 应使 T×√2` },
    ];
  },
  compoundPendulum: ({ ents, g, doc }) => {
    const rows = findCompoundPendulums(doc || { entities: ents || [], gravity: -g }).pendulums;
    if (rows.length < 2) return null;
    const ordered = rows.slice().sort((a, b) => b.pivotDistance - a.pivotDistance);
    const [longD, shortD] = [ordered[0], ordered[ordered.length - 1]];
    const ratio = longD.theory.period / shortD.theory.period;
    return [
      { title: '识别刚体而不是质点', detail: `两根杆相同：L=${fmtNum(longD.length)}m、m=${fmtNum(longD.mass)}kg；均匀杆绕质心 I_c=mL²/12，质量分布在公式里不能丢` },
      { title: '平行轴定理移到支点', detail: `I_p=I_c+md²；A/B 支点距离分别 d=${longD.pivotDistance.toFixed(3)}m 与 ${shortD.pivotDistance.toFixed(3)}m，支点越靠质心，I_p 与 mgd 的相对关系不是直觉单调` },
      { title: '分别代入复摆周期', detail: `T=2π√(I_p/(mgd))：T_A=${longD.theory.period.toFixed(3)}s、T_B=${shortD.theory.period.toFixed(3)}s；质量 m 约去，但 L/d 仍决定周期` },
      { title: '用同相位过零验证', detail: `理论周期比 T_A/T_B=${ratio.toFixed(4)}；两杆同角释放后相位差会逐周期积累，解释器用真实质心轨迹角过零测量` },
    ];
  },
  hinge: ({ ents, g }) => {
    const rod = (ents || []).find((e) => e.physics && e.physics.body === 'dynamic' && e.params && e.params.sx);
    const L = rod ? rod.params.sx : null;
    if (L == null) return null;
    return [
      { title: '复摆周期', detail: `T = 2π√(I/mgd)（均匀杆 I=mL²/3, d=L/2 → T = 2π√(2L/3g) = ${fmtNum(2 * Math.PI * Math.sqrt(2 * L / (3 * g)))} s）` },
      { title: '恢复力矩', detail: 'τ = −mgd·sinθ ≈ −mgd·θ（小角度）' },
    ];
  },
  hydrostatic: () => [
    {title:'以液面为零深度',detail:'向下量 h；探头在槽外时，无液体压强读数。'},
    {title:'计算液体表压',detail:'p = ρgh；同一种静液中，深度越大，表压越高。'},
    {title:'仅有基准才算绝压',detail:'p绝 = p₀ + ρgh；未给水面绝压 p₀ 时不报绝压。'},
  ],
  liquid: ({ ents, g }) => {
    const tk = (ents || []).find((e) => e.type === 'tank');
    const rho = tk && tk.params ? tk.params.density ?? 1000 : 1000;
    return [
      { title: '浮力', detail: `F浮 = ρ液·g·V排（ρ = ${fmtNum(rho)} kg/m³）` },
      { title: '浮沉判据', detail: 'ρ物 vs ρ液：重力大于/小于浮力 → 沉底/上浮；相等 → 悬浮' },
      { title: '漂浮方程', detail: `漂浮时 mg = ρ液·g·V排 → V排 = m/ρ液` },
    ];
  },
};

function inclineFriction(doc) {
  const dyn = (doc && doc.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic');
  const fr = dyn.map((e) => e.physics.friction ?? 0);
  return fr.length ? Math.max(...fr) : 0;
}

// ---------- A2a 公式实时代入行（teach 卡 title/formula 之下的「代入行」） ----------
// 与 explain.js 理论行同公式同口径（atwood a=(m1−m2)g/(m1+m2)、incline a=g sinθ…），
// 单测交叉锁定，不许漂移。返回 null = 该场景无确定代入行（诚实降级，不编数字）。
export function substitutionLine(plan, doc, moment) {
  if (plan?.derived && plan.motion === 'projectileToSlope') {
    const a = plan.derived;
    if (moment === 'release') return `水平初速 ${fmtNum(a.launchSpeed)} m/s`;
    if (moment === 'at') return `理论最大间距 ${fmtNum(a.maxNormalDistance)} m · t = ${fmtNum(a.maxDistanceTime)} s`;
    return `理论坡程 ${fmtNum(a.slopeDistance)} m · 飞行 ${fmtNum(a.impactTime)} s`;
  }
  if (plan?.sliding) return plan.symbolic ? '示意参数 · 水平动量守恒，摩擦生热 Q = f·Δx相对' : '摩擦生热 Q = f·Δx相对';
  const family = sceneFamily(plan, doc);
  const g = Math.abs((doc && doc.gravity) || -9.81);
  const ents = (doc && doc.entities) || [];
  const dyn = ents.filter((e) => e.physics && e.physics.body === 'dynamic');

  if ((plan && plan.complexChain) || family === 'complexChain') {
    const cc = (plan && plan.complexChain) || {};
    const ball = ents.find((e) => e.type === 'sphere');
    const block = ents.find((e) => (e.name || '').includes('滑块') || e.physics?.frictionPairRole === 'block');
    const plank = ents.find((e) => (e.name || '').includes('木板') || e.physics?.frictionPairRole === 'plank');
    const sp = ents.find((e) => e.type === 'spring');
    const tr = ents.find((e) => e.type === 'track');
    const sc = (tr?.transform?.scale && tr.transform.scale[0]) || 1;
    const runY = 0.24 * sc;
    const R = +(0.46 * sc).toFixed(2);
    const mb = ball?.physics?.mass ?? cc.ballMass ?? 0.5;
    const mblk = block?.physics?.mass ?? cc.blockMass ?? 1.6;
    const h = Math.max(0.1, (ball?.transform?.pos?.[1] ?? (runY + 1.6)) - runY);
    if (moment === 'release') {
      return `代入：v_出 = √(2gΔh) = √(2×${fmtNum(g)}×${h.toFixed(2)}) ≈ ${Math.sqrt(2 * g * h).toFixed(2)} m/s（3D 错位光滑凹槽）`;
    }
    if (moment === 'highest') {
      const vCrit = Math.sqrt(g * R);
      const vTop = h > 2 * R ? Math.sqrt(2 * g * (h - 2 * R)) : 0;
      return `代入：R=${R}m，实达 v_顶≈${vTop.toFixed(2)} m/s > 临界 √(gR)≈${vCrit.toFixed(2)} m/s（单侧内凹壁正压支承）`;
    }
    if (moment === 'contact') {
      const v = Math.sqrt(2 * g * h);
      const eEff = ((ball?.physics?.restitution ?? 0.78) + (block?.physics?.restitution ?? 0.78)) / 2;
      const v2 = ((1 + eEff) * mb / (mb + mblk)) * v;
      return `代入：p_入 = ${fmtNum(mb)}×${v.toFixed(2)} = ${(mb * v).toFixed(2)} kg·m/s → 滑块获速 v₂′ ≈ ${v2.toFixed(2)} m/s`;
    }
    if (moment === 'turn') {
      const k = sp?.params?.stiffness ?? cc.stiffness ?? 5.5;
      const L0 = sp?.params?.restLength ?? cc.restLength ?? 1.55;
      return `代入：k = ${fmtNum(k)} N/m，原长 L₀ = ${L0.toFixed(2)} m，½kx² 与板块摩擦共同吸收滑块动能`;
    }
    if (moment === 'end') {
      const mu = block?.physics?.frictionPairMu ?? plank?.physics?.frictionPairMu ?? cc.muPair ?? 0.15;
      return `代入：f = μm₂g = ${fmtNum(mu)}×${fmtNum(mblk)}×${fmtNum(g)} ≈ ${(mu * mblk * g).toFixed(2)} N（光滑地面，木板净受此力加速）`;
    }
    return null;
  }


  if (family === 'gyroscopePrecession') {
    const st = analyzeGyroscope(doc).systems[0];
    if (!st) return null;
    const th = st.theory;
    if (!th.fastSpin || th.precessionRateFast == null) {
      return `代入：ω_s=${fmtNum(th.spinRate)} rad/s 低于快进动门槛；Ω≈mgr/(I_sω_s) 不可用于稳定进动，低/零自转应倒下/大章动`;
    }
    const denom = th.spinInertia * Math.abs(th.spinRate);
    if (moment === 'release') {
      return `代入：τ=mgr=${fmtNum(th.mass)}×${fmtNum(g)}×${fmtNum(th.comDistance)}=${th.gravityTorque.toFixed(3)} N·m；L_s=I_sω_s=${fmtNum(th.spinInertia)}×${fmtNum(Math.abs(th.spinRate))}=${th.spinAngularMomentum.toFixed(3)} kg·m²/s`;
    }
    if (moment === 'end') {
      return `代入：T=2π/Ω=2π×${denom.toFixed(3)}/${th.gravityTorque.toFixed(3)}=${th.precessionPeriodFast.toFixed(3)} s；快进动成立且章动/能量漂移需在误差行核对`;
    }
    return `代入：Ω≈mgr/(I_sω_s)=${th.gravityTorque.toFixed(3)}/${denom.toFixed(3)}=${th.precessionRateFast.toFixed(3)} rad/s；增大 g/m/r 加快，增大 I_s 或 ω_s 减慢`;
  }
  if (family === 'massivePulleyAtwood') {
    const st = findMassivePulleyAtwood(doc).systems[0];
    if (!st) return null;
    const th = st.theory;
    if (moment === 'release') {
      return `代入：(m₁−m₂)g=(m₁+m₂+I/R²)a：(${fmtNum(st.mass1)}−${fmtNum(st.mass2)})×${fmtNum(g)}=(${fmtNum(st.mass1)}+${fmtNum(st.mass2)}+${fmtNum(st.effectiveMass)})a → a=${th.acceleration.toFixed(3)} m/s²`;
    }
    return `代入：T₁=m₁(g−a)=${th.tension1.toFixed(3)} N，T₂=m₂(g+a)=${th.tension2.toFixed(3)} N，T₁−T₂=${(th.tension1 - th.tension2).toFixed(3)} N=Ia/R²`;
  }
  if (family === 'atwood') {
    const hung = dyn.filter((e) => e.physics.onPulley);
    if (hung.length !== 2) return null;
    const [m1, m2] = hung.map((e) => e.physics.mass).sort((a, b) => b - a);
    const a = (m1 - m2) * g / (m1 + m2);
    if (moment === 'release') return `代入：a = (m₁−m₂)g/(m₁+m₂) = (${m1}−${m2})×${fmtNum(g)}/(${m1}+${m2}) = ${a.toFixed(2)} m/s²`;
    const T = 2 * m1 * m2 * g / (m1 + m2);
    return `代入：T = 2m₁m₂g/(m₁+m₂) = ${T.toFixed(2)} N，a = ${a.toFixed(2)} m/s²`;
  }
  if (family === 'turntableDrop') {
    const st = analyzeTurntableDrop(doc).systems[0];
    if (!st) return null;
    const L0 = st.tableInertiaY * st.omega0Doc;
    const wf0 = L0 / (st.tableInertiaY + st.objectMass * st.dropR0 * st.dropR0 + st.objectInertiaY);
    if (moment === 'release') return `代入：L0=I0ω0=${st.tableInertiaY.toFixed(2)}×${st.omega0Doc.toFixed(2)}=${L0.toFixed(2)} kg·m²/s；落物初始 ω=0、水平速度=0`;
    if (moment === 'end') return `代入：ωf=I0ω0/(I0+mrf²+Iself)；用落点 r0=${st.dropR0.toFixed(2)}m 粗估 ωf≈${wf0.toFixed(2)} rad/s，最终 rf/ωf 由解释器末窗实测`;
    return `代入：Iobject=mrf²+Iself；I0=${st.tableInertiaY.toFixed(2)}kg·m²，m=${st.objectMass.toFixed(2)}kg，Iself=${st.objectInertiaY.toFixed(5)}kg·m²`;
  }
  if (family === 'rollingInertiaRace') {
    const st = analyzeRollingInertiaRace(doc).systems[0];
    if (!st) return null;
    const rows = st.racers.slice().sort((a, b) => a.beta - b.beta);
    const fastest = rows[0], slowest = rows[rows.length - 1];
    const gs = g * Math.sin(st.geometry.theta);
    if (moment === 'release') {
      return `代入：a=g·sinθ/(1+β)，g·sinθ=${gs.toFixed(3)}；${rows.map((r) => `${r.shapeLabel} β=${formatBeta(r.beta)}→a=${r.theoryA.toFixed(3)}m/s²`).join('，')}`;
    }
    if (moment === 'end') {
      return `代入：t=√(2s(1+β)/(g·sinθ))，s=${st.travelS.toFixed(3)}m；${rows.map((r) => `t(${r.shapeLabel})=${r.theoryTime.toFixed(3)}s`).join('，')}；${slowest.shapeLabel}/${fastest.shapeLabel} 比=${(slowest.theoryTime / fastest.theoryTime).toFixed(3)}`;
    }
    const strictest = rows.reduce((a, r) => (r.requiredMu > a.requiredMu ? r : a), rows[0]);
    return `代入：β=I/(mR²)，t∝√(1+β)；共同质量 m=${fmtNum(rows[0].mass)}kg、半径 R=${fmtNum(rows[0].radius)}m 在理想时间比中相消；μmin(${strictest.shapeLabel})=${strictest.requiredMu.toFixed(3)}`;
  }
  if (family === 'incline') {
    const ramp = ents.find((e) => e.type === 'ramp');
    if (!ramp) return null;
    const th = ramp.params.angleDeg != null
      ? ramp.params.angleDeg * Math.PI / 180
      : (ramp.params.height > 0 && ramp.params.length > 0 ? Math.atan2(ramp.params.height, ramp.params.length) : null);
    if (th == null) return null;
    const degTxt = fmtNum(+(th * 180 / Math.PI).toFixed(1));
    const mu = inclineFriction(doc);
    const a = mu > 0 ? g * (Math.sin(th) - mu * Math.cos(th)) : g * Math.sin(th);
    return `代入：a = g·${mu > 0 ? `(sinθ−μ·cosθ)` : 'sinθ'} = ${fmtNum(g)}×${mu > 0 ? `(sin${degTxt}°−${fmtNum(mu)}·cos${degTxt}°)` : `sin${degTxt}°`} = ${a.toFixed(2)} m/s²`;
  }
  if (family === 'projectile' || family === 'freefall') {
    const m = dyn.find((e) => (e.physics.linvel || []).some((x) => Math.abs(x) > 0.05))
      || dyn.find((e) => (e.physics.linvel || [0, 0, 0])[1] !== 0);
    if (!m || !m.physics.linvel) return null;
    const [vx, vy] = m.physics.linvel;
    if (moment === 'highest' && vy > 0) return `代入：最高点 h = vy²/(2g) = ${vy.toFixed(1)}²/(2×${fmtNum(g)}) = ${(vy * vy / (2 * g)).toFixed(2)} m，此刻 vx = ${vx.toFixed(1)} m/s 不变`;
    if (family === 'projectile') return `代入：vy₀ = ${vy.toFixed(1)} m/s，vx = ${vx.toFixed(1)} m/s（水平匀速 × 竖直加速度 −g）`;
    if (vy > 0) return `代入：上升高度 h = v₀²/(2g) = ${vy.toFixed(1)}²/(2×${fmtNum(g)}) = ${(vy * vy / (2 * g)).toFixed(2)} m`;
    return null;
  }
  if (family === 'momentum') {
    const balls = dyn.filter((e) => e.type === 'sphere' || e.type === 'box');
    if (balls.length < 2) return null;
    const [a, b] = balls;
    const m1 = a.physics.mass, m2 = b.physics.mass;
    const u1 = (a.physics.linvel || [0, 0, 0])[0], u2 = (b.physics.linvel || [0, 0, 0])[0];
    const M = m1 + m2;
    if (moment === 'contact') {
      const e1 = a.physics.restitution ?? 0, e2 = b.physics.restitution ?? 0;
      const e = Math.max(0, Math.min(1, (e1 + e2) / 2));   // 引擎按平均合成（AG-2 回归锚）
      if (e <= 0.05) {
        const vc = (m1 * u1 + m2 * u2) / M;
        return `代入：完全非弹性 v′ = (m₁u₁+m₂u₂)/(m₁+m₂) = (${m1}×${u1}+${m2}×${u2})/${M} = ${vc.toFixed(2)} m/s`;
      }
      const v1 = ((m1 - e * m2) * u1 + (1 + e) * m2 * u2) / M;
      const v2 = ((m2 - e * m1) * u2 + (1 + e) * m1 * u1) / M;
      if (e >= 0.95) {
        return `代入：弹性碰撞 v₁ = ((m₁−m₂)u₁+2m₂u₂)/(m₁+m₂) = ${v1.toFixed(2)} m/s，v₂ = ${v2.toFixed(2)} m/s`;
      }
      return `代入：非完全弹性(e=${fmtNum(e)}) v₁′ = ((m₁−em₂)u₁+(1+e)m₂u₂)/(m₁+m₂) = ${v1.toFixed(2)} m/s，v₂′ = ${v2.toFixed(2)} m/s`;
    }
    return `代入：动量 p = m₁u₁+m₂u₂ = ${m1}×${u1}+${m2}×${u2} = ${(m1 * u1 + m2 * u2).toFixed(2)} kg·m/s（守恒量）`;
  }
  if (family === 'spring') {
    const sp = ents.find((e) => e.type === 'spring');
    const m = dyn[0];
    if (!sp || !m) return null;
    const ideal=idealSpringOscillator(doc);
    if(!ideal)return null;
    const {k,m:mm}=ideal;
    const T=2*Math.PI*Math.sqrt(mm/k);
    return `理论参考：T = 2π√(m/k) = 2π√(${fmtNum(mm)}/${fmtNum(k)}) = ${T.toFixed(2)} s`;
  }
  if (family === 'pendulum') {
    const ropes = ents.filter((e) => e.type === 'rope');
    const spheres = dyn.filter((e) => e.type === 'sphere');
    const r = ropes[0];
    const aRope = (plan && plan.attaches || []).find((a) => a.type === 'rope');
    const L = (r && r.params ? r.params.length : null) ?? (aRope && aRope.length) ?? null;
    if (L == null) return null;
    if (ropes.length >= 3 && spheres.length >= 4) {
      const m = spheres[0]?.physics?.mass ?? 0.1;
      const ys = spheres.map((s) => (s.transform && s.transform.pos ? s.transform.pos[1] : 0));
      const dh = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
      const vHit = dh > 0.008 ? Math.sqrt(2 * g * dh) : 0;
      const vTxt = vHit > 0.02 ? `${vHit.toFixed(2)} m/s` : 'v₁';
      return `代入：m=${fmtNum(m)} kg，L=${fmtNum(L)} m → 等质量换速 v₁'=0, v${spheres.length}'=${vTxt}`;
    }
    if (moment === 'lowest') return `代入：最低点 T绳 − mg = mv²/L → 向心力由张力与重力合力提供（T = 2π√(L/g) = ${(2 * Math.PI * Math.sqrt(L / g)).toFixed(2)} s）`;
    return `代入：T = 2π√(L/g) = 2π√(${fmtNum(L)}/${fmtNum(g)}) = ${(2 * Math.PI * Math.sqrt(L / g)).toFixed(2)} s`;
  }
  if (family === 'celestial') {
    const G = (doc && doc.G) || 6.674e-11;
    const prim = ents.filter((e) => e.physics.gravitating);
    if (prim.length < 2) return null;
    const [A, B] = prim.slice().sort((a, b) => (b.physics.mass || 0) - (a.physics.mass || 0));
    const d = Math.hypot(...A.transform.pos.map((x, i) => x - B.transform.pos[i]));
    if (!d || !A.physics.mass) return null;
    const v = Math.sqrt(A.physics.mass * G / d);
    return `代入：v = √(GM/r) = √(${fmtNum(A.physics.mass)}×G/${fmtNum(d)}) = ${v.toPrecision(3)} m/s（圆轨道速率）`;
  }
  if (family === 'leverTorque') {
    const rows = findLeverTorqueAssemblies(doc).assemblies;
    if (rows.length < 2) return null;
    const bal = rows.find((r) => r.balanced) || rows[0];
    const unbal = rows.find((r) => !r.balanced) || rows[rows.length - 1];
    if (moment === 'equilibrium' || moment === 'release') {
      return `代入：平衡台 ΣM=Σr×F=${bal.netTorqueZ.toExponential(2)} N·m≈0；左右力臂贡献相消，梁仍由真实铰链/焊接约束承载`;
    }
    if (moment === 'end') {
      return `代入：失衡台 τ=${unbal.netTorqueZ.toFixed(3)} N·m、I=${unbal.inertiaZ.toFixed(3)} kg·m² → α=τ/I=${unbal.alpha0.toFixed(3)} rad/s²；解释器用真实 ωz 斜率核验`;
    }
    return `代入：ΣM左=${bal.netTorqueZ.toExponential(2)} N·m≈0；ΣM右=${unbal.netTorqueZ.toFixed(3)} N·m，I右=${unbal.inertiaZ.toFixed(3)} kg·m² → α右=${unbal.alpha0.toFixed(3)} rad/s²`;
  }
  if (family === 'flywheelBrake') {
    const st = analyzeFlywheelBrake(doc).systems[0];
    if (!st) return null;
    const th = st.theory;
    if (moment === 'end') return `代入：tstop=I|ω0|/(μNR)=${st.inertia.toFixed(5)}×${Math.abs(st.omega0).toFixed(2)}/(${st.frictionCoefficient.toFixed(2)}×${st.normalForce.toFixed(1)}×${st.radius.toFixed(2)})=${th.stopTime.toFixed(3)}s；θstop=Iω0²/(2μNR)=${th.stopAngle.toFixed(2)}rad，解释器用真实 ω(t) 线性拟合核验`;
    return `代入：τf=μNR=${st.frictionCoefficient.toFixed(2)}×${st.normalForce.toFixed(1)}×${st.radius.toFixed(2)}=${th.frictionTorque.toFixed(3)}N·m，|α|=τf/I=${th.alphaMagnitude.toFixed(3)}rad/s²，tstop=${th.stopTime.toFixed(3)}s`;
  }
  if (family === 'torsionPendulum') {
    const st = analyzeTorsionPendulum(doc).systems[0];
    if (!st) return null;
    if (moment === 'end') return `代入：T=2π√(I/κ)=2π√(${st.inertia.toFixed(5)}/${st.stiffness.toFixed(3)})=${st.theory.period.toFixed(3)}s；解释器按 θ−θ0 同相位零穿越实测`;
    return `代入：Iθ¨=-κ(θ-θ0)，ω0=√(κ/I)=√(${st.stiffness.toFixed(3)}/${st.inertia.toFixed(5)})=${st.theory.omega0.toFixed(3)}rad/s，T=${st.theory.period.toFixed(3)}s`;
  }
  if (family === 'compoundPendulum') {
    const rows = findCompoundPendulums(doc).pendulums;
    if (rows.length < 2) return null;
    const ordered = rows.slice().sort((a, b) => b.pivotDistance - a.pivotDistance);
    const a = ordered[0], b = ordered[ordered.length - 1];
    const ratio = a.theory.period / b.theory.period;
    if (moment === 'end') {
      return `代入：T_A/T_B = √[(I_pA/d_A)/(I_pB/d_B)] = ${ratio.toFixed(4)}；解释器按两杆质心轨迹角过零实测，不用脚本周期`;
    }
    return `代入：I_c=mL²/12、I_p=I_c+md²；d_A=${a.pivotDistance.toFixed(3)}m → T_A=2π√(I_pA/(mgd_A))=${a.theory.period.toFixed(3)}s，d_B=${b.pivotDistance.toFixed(3)}m → T_B=${b.theory.period.toFixed(3)}s（m 可约去）`;
  }
  if (family === 'hinge') {
    const rod = dyn.find((e) => e.params && e.params.sx);
    if (!rod) return null;
    const L = rod.params.sx;
    return `代入：T = 2π√(2L/3g) = 2π√(2×${fmtNum(L)}/(3×${fmtNum(g)})) = ${(2 * Math.PI * Math.sqrt(2 * L / (3 * g))).toFixed(2)} s`;
  }
  if (family === 'liquid') {
    const m = dyn[0];
    if (!m || !m.physics.mass) return null;
    const tk = ents.find((e) => e.type === 'tank');
    const rho = tk && tk.params ? tk.params.density ?? 1000 : 1000;
    const V = m.params.radius ? (4 / 3) * Math.PI * m.params.radius ** 3 : null;
    if (V == null) return null;
    const Fb = rho * g * V;
    return `代入：F浮 = ρgV = ${fmtNum(rho)}×${fmtNum(g)}×${V.toFixed(4)} = ${Fb.toFixed(1)} N（全浸没；vs 重力 mg = ${(m.physics.mass * g).toFixed(1)} N → ${Fb > m.physics.mass * g ? '上浮' : Fb < m.physics.mass * g ? '下沉' : '悬浮'}）`;
  }
  if (family === 'electromagnetic/rutherfordScattering') {
    const layout = assessRutherfordLayout(doc, { enabledOnly: false }).layout;
    if (!layout) return null;
    const th = rutherfordTheory(layout);
    if (!th) return null;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    if (layout.field?.params?.enabled === false) return '代入：pointCharge 源被关闭 → E=0，应为惯性直线；散射公式无适用对象，解释必须 supported:false 或测量 fail';
    if (!th.repulsive) return `代入：Qq=${sci(th.kQq)}<0，吸引中心轨道不能用排斥 Rutherford 公式；本切片应诚实 unsupported，而不是把 θ 硬套到吸引散射`;
    const ratio = th.alpha / (th.vInfinity * th.vInfinity * th.impactParameter);
    const core = `b=${th.impactParameter.toFixed(3)}m、v∞=${th.vInfinity.toFixed(3)}m/s、kQq/(m v∞²b)=${sci(th.alpha)}/(${th.vInfinity.toFixed(3)}²×${th.impactParameter.toFixed(3)})=${ratio.toFixed(4)} → θ=2arctan(·)=${th.scatteringAngleDeg.toFixed(2)}°`;
    if (moment === 'end') return `代入：${core}；解释行只从远场初末速度夹角测 θ，并审计 K+qφ、L=m r×v 与速率恢复`;
    return `代入：${core}；有限球半径 a=${layout.derived.a.toFixed(3)}m，boundary=unbounded，r_min 理论=${th.closestDistance.toFixed(3)}m`;
  }
  if (family === 'electromagnetic/capacitorDeflection') {
    const layout = assessCapacitorLayout(doc, { enabledOnly: false }).layout;
    if (!layout) return null;
    const th = capacitorTheory(layout);
    if (!th) return null;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    const core = `E=V/d=${fmtNum(layout.profile.voltage)}/${fmtNum(layout.profile.plateSeparation)}=${th.electricField.toFixed(3)}V/m，a=qE/m=${sci(th.q)}×${th.electricField.toFixed(3)}/${sci(th.m)}=${th.acceleration.toFixed(3)}m/s²；t板=${th.transitTime.toFixed(3)}s，y板内=½at²=${th.deflectionIn.toFixed(4)}m`;
    if (layout.capacitor?.params?.enabled === false) return '代入：电容器场被关闭 → E=0，偏转公式无适用对象；惯性直线负证必须 supported:false 或测量 fail';
    if (Math.abs(layout.profile.voltage) < 1e-15) return '代入：V=0 → E=V/d=0，理论偏转/出场角均为零；若轨迹弯曲说明场没有真实断开，零压负证不得伪报偏转';
    if (moment === 'release') return `代入：${core}；normalAxis=${layout.profile.normalAxis} 给出场方向，粒子沿束流轴垂直入射`;
    if (moment === 'end') return `代入：${core}；出场 vy=at=${th.exitNormalVelocity.toFixed(4)}m/s、屏偏移理论 ${th.screen ? th.screen.deflection.toFixed(4) : '无屏'}m；右栏用板内二次曲率、盒外直线与 detector 命中账实测`;
    return `代入：${core}；C=εA/d=${sci(th.capacitance)}F、Q=CV=${sci(th.charge)}C、U=½CV²=${sci(th.energy)}J 只作解释派生量`;
  }
  if (family === 'electromagnetic/particleCollision') {
    const layout = assessParticleCollisionLayout(doc, { enabledOnly: false }).layout;
    if (!layout) return null;
    const th = particleCollisionTheory(layout);
    if (!th) return null;
    const e = layout.restitution;
    const core = `vn=${th.normalIn.toFixed(3)}m/s、vt=${th.tangentialSpeed.toFixed(3)}m/s；v′t=vt、v′n=−e vn，e=${e.toFixed(2)}`;
    if (moment === 'release') return `代入：${core}；磁场只弯曲轨迹，碰撞冲量仍按接触瞬间真实入射速度分解`;
    if (moment === 'contact') return `代入：${core}；固定靶 ΔK=−½m(1−e²)vn²，dynamic 靶另用接触点有效质量`;
    if (moment === 'end') return layout.magneticEnabled
      ? `代入：${core}；碰撞后纯磁弯曲半径 r=v′⊥/(|q|B/m)，右栏用真实 particleCollisions 与速度方向角速率核对`
      : `代入：${core}；磁场关闭时碰撞后应为匀速直线，右栏不得伪报磁弯曲半径`;
    return `代入：${core}；切向速度不变不是假设动画，而是无摩擦法向冲量的可测后果`;
  }
  if (family === 'electromagnetic/cyclotron') {
    const layout = findCyclotronLayout(doc, { enabledOnly: false });
    if (!layout) return null;
    const th = cyclotronTheory(layout);
    if (!(th.omega > 0)) return null;
    const time = layout.electric.params.time || {};
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    const drive = th.driveOmega || 0;
    const core = `ωc=|q|B/m=${sci(Math.abs(th.q))}×${fmtNum(th.B)}/${sci(th.m)}=${th.omega.toFixed(3)}rad/s，T=${th.period.toFixed(3)}s，T/2=${th.halfPeriod.toFixed(3)}s；E(t)峰值=${fmtNum(time.amplitude ?? 0)}V/m，ωdrive=${drive.toFixed(3)}rad/s，φ=${fmtNum(time.phase ?? 0)}rad`;
    if (moment === 'end') return `代入：${core}；解释器用缝中心过零实测半周期、相邻过零点直径/2 测半径增长，并用每次穿缝入/出口速度证明正净功`;
    return `代入：${core}；r=mv/(|q|B) 随 v 增大，但 ω=v/r 不变，所以同一驱动频率可反复共振加速`;
  }
  if (family === 'electromagnetic/massSpectrometer') {
    const layout = findMassSpectrometerLayout(doc, { enabledOnly: false });
    if (!layout) return null;
    const ef = layout.electric, bs = layout.selectorB, ba = layout.analyzerB;
    const Ev = ef.params.vector || [0, 0, 0];
    const Bsv = bs.params.vector || [0, 0, 0];
    const Bav = ba.params.vector || [0, 0, 0];
    const E = Math.hypot(...Ev), Bs = Math.hypot(...Bsv), Ba = Math.hypot(...Bav);
    if (!(E > 0) || !(Bs > 0) || !(Ba > 0)) return null;
    const v = E / Bs;
    const parts = layout.particles.slice().sort((a, b) => (a.physics?.charge?.mass || 0) - (b.physics?.charge?.mass || 0));
    const part = parts.find((e) => Math.abs(Math.hypot(...(e.physics.linvel || [0, 0, 0])) - v) < 0.08 * Math.max(v, 1)) || parts[0];
    if (!part) return null;
    const v0 = part.physics.linvel || [0, 0, 0];
    const vxb = [
      v0[1] * Bsv[2] - v0[2] * Bsv[1],
      v0[2] * Bsv[0] - v0[0] * Bsv[2],
      v0[0] * Bsv[1] - v0[1] * Bsv[0],
    ];
    const fv = (vec) => `(${vec.map((x) => fmtNum(Math.abs(x) < 1e-12 ? 0 : +x.toFixed(3))).join(',')})`;
    const cancels = Math.hypot(Ev[0] + vxb[0], Ev[1] + vxb[1], Ev[2] + vxb[2]) < 0.02 * E;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    const rows = parts.map((p) => {
      const m = p.physics?.charge?.mass ?? p.physics?.mass ?? 0;
      const qq = Math.abs(p.physics?.charge?.q || 0);
      const r = qq > 0 && Ba > 0 ? m * v / (qq * Ba) : 0;
      return { name: p.name || '粒子', m, q: qq, r };
    }).filter((x) => x.m > 0 && x.q > 0 && x.r > 0);
    const m0 = rows.length ? rows[0].m : 1;
    const ratioTxt = rows.map((x) => +((x.m / m0).toFixed(3))).join(':');
    const radiusTxt = rows.map((x) => `${x.name.replace(/[（(].*$/, '')} r=(${sci(x.m)}×${v.toFixed(2)})/(${sci(x.q)}×${fmtNum(Ba)})=${x.r.toFixed(3)}m`).join('，');
    const selectTxt = `v = E/B选 = ${fmtNum(E)}/${fmtNum(Bs)} = ${v.toFixed(2)} m/s；E=${fv(Ev)} 与 v×B=${fv(vxb)} ${cancels ? '等值反向' : '不满足等值反向'}`
      + ` → F=q(E+v×B)${cancels ? '=0 N' : '≠0'}（力抵消而非场消失）`;
    const radiusCore = `分析区 qvB=mv²/r ⇒ r=mv/(|q|B) → ${radiusTxt}；半径比（归一）${ratioTxt}=质量比`;
    const detectorOk = (layout.activeDetectors || []).length > 0;
    if (!detectorOk) return `代入：${radiusCore}；但探测屏缺失/关闭，命中位移=2r 与屏上证据都不可承诺，质谱解释必须 unsupported/负向收官`;
    if (moment === 'end') return `代入：${radiusCore}；命中位移=2r，亮斑间距随质量真实拉开（${selectTxt}）`;
    return `代入：${selectTxt}；${radiusCore}`;
  }
  if (family === 'electromagnetic/magneticMirror') {
    const layout = assessMagneticMirrorLayout(doc, { enabledOnly: false }).layout;
    if (!layout) return null;
    const th = magneticMirrorTheory(layout);
    if (!th) return null;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    const core = `sin²θ0=v⊥²/v²=${layout.pitchSinSq.toFixed(3)}=B0/Bmirror=${layout.B0.toFixed(3)}/${th.Bmirror.toFixed(3)}；μ=mv⊥²/(2B0)=${sci(layout.mass)}×${layout.vPerp0.toFixed(2)}²/(2×${layout.B0.toFixed(2)})=${sci(th.mu0)}J/T；近轴镜点 x≈±${(th.axialMirrorX ?? 0).toFixed(3)}m`;
    if (layout.bottle?.params?.enabled === false) return '代入：磁场关闭 → F=qv×B=0，Bmirror/μ 无定义，惯性直线负证必须 supported:false';
    if (!(layout.curvatureK > 0)) return '代入：k=0 → B 不随 x 汇聚，μ 梯度力为零；不应出现磁镜反射，解释必须 supported:false';
    return `代入：${core}；右栏应读取轨迹独立转折点 |B|、反射次数、总速率漂移与 μ 范围漂移`;
  }
  if (family === 'electromagnetic/helicalMotion') {
    const layout = assessHelicalLayout(doc, { enabledOnly: false }).layout;
    if (!layout) return null;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    const vtxt = layout.v0.map((x) => x.toFixed(2)).join(',');
    const magOff = layout.magnetic?.params?.enabled === false || !(layout.Bmag > 1e-9);
    if (magOff) {
      const why = layout.magnetic?.params?.enabled === false ? '磁场被关闭' : '磁场向量为零';
      return `代入：${why} → F=qv×B=0，v=(${vtxt})m/s 保持恒定；T/r/p 无定义，直线负证必须 supported:false`;
    }
    const th = helicalTheory(layout);
    if (!th) return null;
    const core = `T=2πm/(|q|B)=2π×${sci(layout.mass)}/(${sci(Math.abs(layout.q))}×${fmtNum(layout.Bmag)})=${th.period.toFixed(3)}s；r=mv⊥/(|q|B)=${sci(layout.mass)}×${layout.vPerp.toFixed(2)}/(${sci(Math.abs(layout.q))}×${fmtNum(layout.Bmag)})=${th.radius.toFixed(3)}m；p=v∥T=${layout.vParallel.toFixed(2)}×${th.period.toFixed(3)}=${th.pitch.toFixed(3)}m`;
    const planar = Math.abs(layout.vParallel) <= Math.max(1e-5, layout.speed0 * 1e-4);
    if (moment === 'release') return `代入：v=(${vtxt})m/s 按 B 轴分解为 v∥=${layout.vParallel.toFixed(2)}m/s、v⊥=${layout.vPerp.toFixed(2)}m/s；${core}`;
    if (moment === 'end') {
      return planar
        ? `代入：${core}；平面圆退化的右栏应对照圆拟合 r、相位展开 T 与近零轴向回归，出场屏无命中是正确证据`
        : `代入：${core}；右栏应对照相位展开 T、圆拟合 r、轴向回归 p 与出场屏速率，理论式只做对照`;
    }
    return planar
      ? `代入：${core}；v∥=0 时轴向位移为零，轨迹应留在垂直 B 的平面圆内`
      : `代入：${core}；v∥ 只拉伸螺距，v⊥/B/q/m 才决定半径与回旋周期`;
  }
  if (family === 'electromagnetic/exbDrift') {
    const layout = assessExbDriftLayout(doc, { enabledOnly: false, returnPartial: true }).layout;
    if (!layout) return null;
    const th = exbDriftTheory(layout);
    if (!(th.driftSpeed > 0)) return null;
    const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
    const fv = (vec) => `(${vec.map((x) => fmtNum(Math.abs(x) < 1e-12 ? 0 : +x.toFixed(3))).join(',')})`;
    const core = `vE=E×B/B²=${fv(th.E)}×${fv(th.B)}/${th.Bmag.toFixed(2)}²=${fv(th.driftVelocity)}m/s；式中无 q/m，三组同场粒子的引导中心漂移应同向同速`;
    const detail = th.particles.map((p) => `${p.name.replace(/[（(].*$/, '')} T=2πm/(|q|B)=${p.period.toFixed(3)}s、r=${p.radiusTheory.toFixed(3)}m`).join('；');
    const eOff = layout.electric?.params?.enabled === false;
    const bOff = layout.magnetic?.params?.enabled === false;
    if (eOff || bOff) {
      // 关场负向绝不沿用 canonical 的 T/r/谐波测量代入；否则卡片会在 supported:false
      // 场景里反口宣称回旋分化或漂移测量通过。
      return bOff
        ? '代入：磁场已关闭 → B 不参与受力，F=qE；正/负粒子加速度方向相反，速率持续改变。vE、回旋周期与半径均无定义，end 只能引用离场后的持续匀速直线证据'
        : '代入：电场已关闭 → F=qv×B，只剩纯磁回旋且无 E×B 平均漂移；vE 无定义，本负向不声称交叉场测量通过';
    }
    if (layout.degenerateStraight) {
      const straightCore = `${core}；当前 v0=vE，E+v0×B≈0，三组回旋扰动幅值近零`;
      return moment === 'end'
        ? `代入：${straightCore}；end 核对的是显式测量窗、共同位移与持续匀速直线证据，不把该特例外推成任意初速结论`
        : `代入：${straightCore}；观察三组近似直线共享同一平均漂移，负电荷也不反向`;
    }
    if (moment === 'end') return `代入：${core}；解释器按位置序列谐波去回旋实测平均漂移，并核对 ${detail}；电场做功，瞬时速率振荡不是守恒量`;
    return `代入：${core}；回旋扰动仍满足 ${detail}，负离子手性必须反转`;
  }
  if (family === 'electromagnetic/velocitySelector') {
    const ef = ents.find((e) => e.type === 'field' && e.params?.field === 'electric');
    const bf = ents.find((e) => e.type === 'field' && e.params?.field === 'magnetic');
    const Ev = ef ? (ef.params.vector || [0, 0, 0]) : [0, 0, 0];
    const Bv = bf ? (bf.params.vector || [0, 0, 0]) : [0, 0, 0];
    const E = Math.hypot(...Ev), B = Math.hypot(...Bv);
    if (!(E > 0) || !(B > 0)) return null;
    const v = E / B;
    // 标准粒子按速率幅值匹配（非 x 分量硬编码——取向泛化）；v×B 必须实算矢量叉积。
    // 教学关键：E 与 v×B 是两个非零矢量等值反向相消，绝不写成 (0+0) 误导为场消失。
    const part = dyn.find((e) => Number.isFinite(e.physics?.charge?.q) && Math.abs(Math.hypot(...(e.physics.linvel || [0, 0, 0])) - v) < 0.08)
      || dyn.find((e) => Number.isFinite(e.physics?.charge?.q));
    const q = part?.physics?.charge?.q ?? 0;
    const v0 = part ? (part.physics.linvel || [0, 0, 0]) : [0, 0, 0];
    const vxb = [
      v0[1] * Bv[2] - v0[2] * Bv[1],
      v0[2] * Bv[0] - v0[0] * Bv[2],
      v0[0] * Bv[1] - v0[1] * Bv[0],
    ];
    const fv = (vec) => `(${vec.map((x) => fmtNum(Math.abs(x) < 1e-12 ? 0 : +x.toFixed(3))).join(',')})`;
    const cancels = Math.hypot(Ev[0] + vxb[0], Ev[1] + vxb[1], Ev[2] + vxb[2]) < 0.02 * E;
    const qe = q * E, qvb = q * Math.hypot(...vxb);
    return `代入：v = E/B = ${fmtNum(E)}/${fmtNum(B)} = ${v.toFixed(2)} m/s；E=${fv(Ev)} 与 v×B=${fv(vxb)} 等值反向`
      + ` → F=q(E+v×B)${cancels ? '=0 N' : '≠0'}（qE 与 q(v×B) 大小 ${Math.abs(qe).toExponential(1)}≈${Math.abs(qvb).toExponential(1)} N 相消，是力抵消而非场消失）`;
  }
  return null;
}

// ---------- A2d 对比变式：从场景文档规则化派生（改参数非模型调用） ----------
// 深拷贝后仅动目标参数；原题↔变式一键切换=文档级切换，物理链路不变。
export function deriveVariants(doc) {
  if (!doc || !Array.isArray(doc.entities)) return [];
  const out = [];
  const clone = (mut) => {
    const c = JSON.parse(JSON.stringify(doc));
    mut(c);
    return c;
  };
  const dyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic');
  // 陀螺进动的变式必须直接改动力学输入 params（spinRate/spinInertia），不能用「初速加倍」
  // 这类平动模板冒充；低自转对照是反证：同一方程必须倒下/大章动，而非继续假稳进动。
  if (doc.entities.some((e) => e.type === 'flywheelBrake')) {
    const brake = (c) => c.entities.find((e) => e.type === 'flywheelBrake');
    const rotor = (c) => c.entities.find((e) => /高速飞轮/.test(e.name || '') && e.physics?.body === 'dynamic') || c.entities.find((e) => e.physics?.body === 'dynamic');
    const scaleInertia = (c, factor) => {
      const r = rotor(c);
      if (!r) return;
      r.physics.mass *= factor;
      if (r.physics.inertia && Number.isFinite(r.physics.inertia.mass)) r.physics.inertia.mass *= factor;
    };
    out.push({ id: 'doubleMuN', label: '制动摩擦加倍版', hint: 'μ×2（等价于 N×2）—— α 加倍、tstop 减半', doc: clone((c) => { const b = brake(c); if (b) b.params.frictionCoefficient *= 2; }) });
    out.push({ id: 'doubleInertia', label: '飞轮惯量加倍版', hint: 'I×2 —— α 减半、tstop 加倍', doc: clone((c) => scaleInertia(c, 2)) });
    out.push({ id: 'zeroMu', label: '撤摩擦反证版', hint: 'μ=0/移出制动器 —— 不应减速，必须 unsupported/fail 而不是伪制动', doc: clone((c) => { const b = brake(c); if (b) b.params.frictionCoefficient = 0; }) });
    out.push({ id: 'reverseSpin', label: '反向初速对称版', hint: 'ω0 反向 —— α/tstop/θstop 幅值应对称，停后仍不得反转', doc: clone((c) => { const r = rotor(c); if (r && Array.isArray(r.physics.angvel)) r.physics.angvel = r.physics.angvel.map((v) => -v); }) });
    return out;
  }
  if (doc.entities.some((e) => e.type === 'torsionSpring')) {
    const scaleRotorInertia = (c, factor) => {
      for (const e of c.entities) if (/扭转圆盘/.test(e.name || '') && e.physics?.inertia) {
        e.physics.mass *= factor;
        const spec = e.physics.inertia;
        if (Number.isFinite(spec.mass)) spec.mass *= factor;
      }
    };
    out.push({ id: 'doubleKappa', label: '扭簧加倍版', hint: 'κ×2 —— T=2π√(I/κ) 应缩为约 1/√2', doc: clone((c) => { for (const e of c.entities) if (e.type === 'torsionSpring') e.params.stiffness *= 2; }) });
    out.push({ id: 'doubleInertia', label: '惯量加倍版', hint: 'I×2 —— T 应约增为 √2 倍', doc: clone((c) => scaleRotorInertia(c, 2)) });
    out.push({ id: 'noSpring', label: '撤去扭簧反证版', hint: 'κ=0/移出扭簧 —— 不应再出现扭簧振荡周期', doc: clone((c) => { c.entities = c.entities.filter((e) => e.type !== 'torsionSpring'); }) });
    return out;
  }
  if (doc.entities.some((e) => e.type === 'gyroscope')) {
    out.push({
      id: 'doubleSpin', label: '自转加倍版',
      hint: 'ω_s ×2 —— 快进动率 Ω≈mgr/(I_sω_s) 应约减半，周期约加倍',
      doc: clone((c) => { for (const e of c.entities) if (e.type === 'gyroscope') e.params.spinRate *= 2; }),
    });
    out.push({
      id: 'doubleInertia', label: '自转惯量加倍版',
      hint: 'I_s/I_p ×2 —— 同一自转角速度下角动量加倍，Ω 应约减半',
      doc: clone((c) => {
        for (const e of c.entities) if (e.type === 'gyroscope') {
          e.params.spinInertia *= 2;
          e.params.transverseInertia *= 2;
        }
      }),
    });
    out.push({
      id: 'lowSpin', label: '低自转反证版',
      hint: 'ω_s 降到 4rad/s —— 快进动近似失效，轴应倒下/大章动，解释不得伪报稳定 Ω',
      doc: clone((c) => { for (const e of c.entities) if (e.type === 'gyroscope') e.params.spinRate = 4; }),
    });
    return out;
  }
  // R10/O-006 转盘落物变式：每个改动都必须真进 Rapier 动力学输入。
  // 质量/落点/ω0 改变末态 ωf；低摩擦是反证版——不得把滑出/持续打滑伪报成共同旋转。
  const tdTable = doc.entities.find((e) => e.params?.turntableDrop === 'table');
  const tdObject = doc.entities.find((e) => e.params?.turntableDrop === 'object');
  if (tdTable && tdObject) {
    const scaleObjectInertia = (e, factor) => {
      const spec = e.physics?.inertia;
      if (!spec) return;
      if (Number.isFinite(spec.mass)) spec.mass *= factor;
      if (Array.isArray(spec.tensor)) spec.tensor = spec.tensor.map((row) => row.map((x) => x * factor));
      if (Number.isFinite(spec.value)) spec.value *= factor;
    };
    out.push({
      id: 'heavyDrop', label: '落物加倍版',
      hint: '落物 m/Iself ×2 —— m·rf² 更大，末态 ωf 应明显更低',
      doc: clone((c) => {
        for (const e of c.entities) if (e.params?.turntableDrop === 'object') {
          e.physics.mass *= 2;
          scaleObjectInertia(e, 2);
        }
      }),
    });
    out.push({
      id: 'innerDrop', label: '内圈落点版',
      hint: '落点 r0 0.50→0.30m —— 轨道惯量 m·rf² 减小，末态 ωf 应更接近 ω0',
      doc: clone((c) => {
        for (const e of c.entities) if (e.params?.turntableDrop === 'object') e.transform.pos[0] = 0.30;
      }),
    });
    out.push({
      id: 'slowTable', label: '初角速度减半版',
      hint: 'ω0 ×1/2 —— 同一几何/质量比例下末态 ωf 也应约减半',
      doc: clone((c) => {
        for (const e of c.entities) if (e.params?.turntableDrop === 'table') e.physics.angvel[1] *= 0.5;
      }),
    });
    out.push({
      id: 'lowfricDrop', label: '低摩擦反证版',
      hint: '接触 μ=0.03 —— 落物持续打滑/滑出，解释必须 supported:false 或 fail，不能冒充共同旋转',
      doc: clone((c) => {
        for (const e of c.entities) if (e.params?.turntableDrop === 'table' || e.params?.turntableDrop === 'object') e.physics.friction = 0.03;
      }),
    });
    return out;
  }

  // R10/O-006 滚动竞速负向/变式：高摩擦不应改变理想结果；低摩擦滑滚必须 fail；
  // β 篡改必须改变排序/时间；共同质量/半径按同一比例变化时理想时间比不变。
  const rollingRacers = dyn.filter((e) => e.params?.rollingRace === true);
  if (rollingRacers.length >= 2) {
    const ramp0 = doc.entities.find((e) => e.type === 'ramp');
    const setMu = (c, mu) => {
      for (const e of c.entities) {
        if (e.params?.rollingRace === true && e.physics) e.physics.friction = mu;
        if (e.type === 'ramp' && e.physics) e.physics.friction = mu;
      }
    };
    out.push({
      id: 'highfric', label: '高摩擦对照版',
      hint: 'μ 提高到 0.8 —— 静摩擦仍充足，理想纯滚动排序/时间比不应改变',
      doc: clone((c) => setMu(c, 0.8)),
    });
    out.push({
      id: 'lowfric', label: '低摩擦滑滚反证版',
      hint: 'μ=0.01 低于最严格赛道的静摩擦需求 —— v/(ωR) 偏离 1，解释必须 fail/不得冒充纯滚动',
      doc: clone((c) => setMu(c, 0.01)),
    });
    if (rollingRacers.some((e) => e.physics?.inertia?.shape === 'ring')) {
      out.push({
        id: 'betaTamper', label: 'β 篡改反证版',
        hint: '把薄圆环惯量改成实心球 β=2/5 —— 排序/到达时间必须真实改变',
        doc: clone((c) => {
          for (const e of c.entities) {
            if (e.params?.rollingRace === true && e.physics?.inertia?.shape === 'ring') e.physics.inertia.shape = 'solidSphere';
          }
        }),
      });
    }
    out.push({
      id: 'massHalfRolling', label: '共同质量减半版',
      hint: '全部 racer 质量与 inertia.mass 同步减半 —— β 不变，理想加速度/时间比不变',
      doc: clone((c) => {
        for (const e of c.entities) {
          if (e.params?.rollingRace === true && e.physics) {
            e.physics.mass /= 2;
            if (e.physics.inertia && Number.isFinite(e.physics.inertia.mass)) e.physics.inertia.mass /= 2;
          }
        }
      }),
    });
    out.push({
      id: 'radius125Rolling', label: '共同半径 1.25 倍版',
      hint: '全部 racer 外半径/惯量半径/起点法向高度同步放大 —— β 不变，理想时间比不变',
      doc: clone((c) => {
        const factor = 1.25;
        const rp = c.entities.find((e) => e.type === 'ramp');
        const th = rp ? Math.atan2(rp.params.height, rp.params.length) : 0;
        const n = [Math.sin(th), Math.cos(th), 0];
        const lanes = rollingRacers.map((e) => e.transform.pos[2]);
        const zc = lanes.reduce((a, b) => a + b, 0) / lanes.length;
        for (const e of c.entities) {
          if (e.params?.rollingRace === true && e.physics?.inertia) {
            const oldR = e.params.radius;
            const newR = oldR * factor;
            e.params.radius = newR;
            e.physics.inertia.radius = newR;
            for (let k = 0; k < 3; k++) e.transform.pos[k] += n[k] * (newR - oldR);
            e.transform.pos[2] = zc + (e.transform.pos[2] - zc) * factor;
            if (e.params.tubeRadius) e.params.tubeRadius *= factor;
            if (e.params.height && e.type === 'cylinder') e.params.height *= factor;
          }
        }
        if (rp) {
          // 泳道横向间距与轮高同步放大后，窄的 legacy 双车道坡也必须同步保有边距；
          // 否则“半径不变量”变式会变成侧翻出坡的另一道题。
          let widthNeeded = 0;
          for (const e of c.entities) {
            if (e.params?.rollingRace !== true) continue;
            const zHalf = e.type === 'cylinder' ? (e.params.height || 0) / 2 : (e.params.radius || 0);
            widthNeeded = Math.max(widthNeeded, 2 * (Math.abs(e.transform.pos[2]) + zHalf + 0.02));
          }
          rp.params.width = Math.max(rp.params.width || 0, +widthNeeded.toFixed(3));
        }
      }),
    });
    return out;
  }

  // R10/O-007 卢瑟福散射变式：直接改 Q/b/v∞/入射几何。负向变式必须导致
  // supported:false 或测量 fail；绝不把吸引轨道/正碰伪装成排斥 Rutherford 散射。
  const ruthLayout0 = assessRutherfordLayout(doc, { enabledOnly: false }).layout;
  if (ruthLayout0 && pointChargeSceneMarked(doc)) {
    const fi = doc.entities.indexOf(ruthLayout0.field);
    const pi = doc.entities.indexOf(ruthLayout0.particle);
    const rewrite = (c, note) => {
      c.meta = c.meta || {};
      // O-009：变式 assumptions 不能复制 canonical 的 b/v/Q/θ 再追加一句说明。
      // 每条都从变式自己的 pointCharge/Boris 输入重新评估；前提消失的负向版直接写无定义。
      const lay = assessRutherfordLayout(c, { enabledOnly: false }).layout;
      const th = lay ? rutherfordTheory(lay) : null;
      let first;
      if (!lay || !th) {
        first = '验证目标：当前入射/源核几何不满足严格单源非零碰撞参数卢瑟福切片；散射角、v∞、b 与 rmin 无定义，解释必须 supported:false';
      } else if (Math.abs(th.alpha) <= 1e-12) {
        first = `验证目标：源电荷 Q=0、入射初速 v0=${th.initialSpeed.toFixed(2)}m/s；库伦场为零，应保持惯性直线，散射角/rmin 无定义`;
      } else if (!th.repulsive) {
        first = `验证目标：Qq<0 吸引中心场，渐近 b≈${th.impactParameter.toFixed(2)}m、v∞≈${th.vInfinity.toFixed(2)}m/s；排斥 Rutherford 散射角公式不适用`;
      } else {
        first = `验证目标：排斥卢瑟福散射，渐近 b≈${th.impactParameter.toFixed(2)}m、v∞≈${th.vInfinity.toFixed(2)}m/s；理论对照 θ≈${th.scatteringAngleDeg.toFixed(1)}°、rmin≈${th.closestDistance.toFixed(3)}m（测量仍只读轨迹）`;
      }
      c.meta.assumptions = [first, note,
        '散射变式仍使用同一 pointCharge 全空间采样与 Boris q(E+v×B) 积分；理论公式只作对照，测量必须来自远场速度方向/守恒账'];
    };
    const pushv = (id, label, hint, fn, note) => out.push({ id, label, hint, doc: clone((c) => { fn(c); rewrite(c, note); }) });
    pushv('zeroQ', '零源电荷直线反证版', 'Q=0 —— E=0，应保持惯性直线，解释不得伪报散射角', (c) => { const f=c.entities[fi]; if (f?.params?.profile) f.params.profile.charge=0; }, '零源电荷对照：kQ=0，入射方向不变，散射角理论/测量都无意义');
    pushv('doubleImpact', '碰撞参数加倍版', 'b×2 —— 同一 Q/v∞ 下 θ 应真实变小', (c) => { const p0=c.entities[pi]; if (p0) p0.transform.pos=p0.transform.pos.map((x,i)=>x+ruthLayout0.beam.impactVec[i]); }, '碰撞参数加倍对照：只平移入射束，源中心/速度不变；θ 必须随 b 单调变化');
    pushv('halfVInfinity', '半速大角版', 'v∞×0.5 —— 同一 Q/b 下 θ 应显著增大，最近距离减小', (c) => { const p0=c.entities[pi]; const th0=rutherfordTheory(ruthLayout0); if (p0?.physics&&th0) { const target=th0.vInfinity*0.5; const r0=th0.initialRadius; const need=target*target-2*th0.alpha/Math.max(r0,1e-12); const sp=need>0?Math.sqrt(need):th0.initialSpeed*0.5; const axis=ruthLayout0.beam.axis; p0.physics.linvel=axis.map((x)=>x*sp); } else if (p0?.physics) p0.physics.linvel=p0.physics.linvel.map((x)=>x*0.5); }, '半速对照：目标是渐近 v∞ 减半而不是朴素地把有限半径瞬时速率减半；初速已按同一能量账修正，散射更强');
    pushv('attractiveQ', '吸引电荷反证版', 'Q 反号且 Qq<0 —— 排斥 Rutherford 公式不适用，解释必须 supported:false', (c) => { const f=c.entities[fi]; if (f?.params?.profile) f.params.profile.charge*=-1; }, '吸引中心场对照：吸引 inverse-square 轨道不是本切片的排斥卢瑟福散射，不得套用排斥公式');
    pushv('headOn', '零碰撞参数库伦回弹版', 'b≈0 —— 退化散射/库伦回弹，不是可解释的双曲线切片', (c) => { const p0=c.entities[pi]; if (!p0) return; const ax=ruthLayout0.beam.axis, ctr=ruthLayout0.derived.center; const d0=Math.hypot(...ruthLayout0.beam.r0); p0.transform.pos=ctr.map((x,i)=>x-ax[i]*d0); }, '零碰撞参数对照：impact parameter≈0，排斥库伦场使粒子沿入射轴回弹；退化轨道不是无碰撞 Rutherford 双曲线散射');
    return out;
  }

  // R10/O-007 平行板电容器变式：直接改 V/d/q 等物理输入；每次同步派生 vector/bounds
  // 与已链接真实极板位置，绝不留下手写场向量或旧几何充当第二权威。
  const capLayout0 = assessCapacitorLayout(doc, { enabledOnly: false }).layout;
  if (capLayout0 && capacitorSceneMarked(doc)) {
    const ci = doc.entities.indexOf(capLayout0.capacitor);
    const pi = doc.entities.indexOf(capLayout0.particle);
    const rewrite = (c, note) => {
      c.meta = c.meta || {};
      const lay = assessCapacitorLayout(c, { enabledOnly: false }).layout;
      const th = lay ? capacitorTheory(lay) : null;
      let first;
      if (!lay || !th) {
        first = '验证目标：当前文档不满足单一轴对齐平行板电容器 + 单带电粒子 + 下游屏结构；E/a/偏转无定义，解释必须 supported:false';
      } else {
        const prof = lay.profile || {};
        const v = Number(prof.voltage), d = Number(prof.plateSeparation);
        const a = th.acceleration, e0 = th.electricField;
        const screenTxt = th.screen ? `、屏总偏转理论约 ${Math.abs(th.screen.deflection).toFixed(3)}m` : '';
        first = Math.abs(e0) <= 1e-12
          ? `验证目标：V=${v.toFixed(3)}V、d=${d.toFixed(3)}m，E=V/d=0；q=${th.q.toExponential(1)}C、m=${th.m.toExponential(1)}kg 粒子应保持惯性直线，偏转/抛物线无定义`
          : `验证目标：V=${v.toFixed(3)}V、d=${d.toFixed(3)}m、板长 ${Number(prof.plateLength).toFixed(3)}m；E=V/d=${e0.toFixed(3)}V/m，q/m=${(th.q / th.m).toFixed(2)}C/kg、入射 v=${lay.beam.vParallel.toFixed(2)}m/s，板内 a=${a.toFixed(3)}m/s²、驻留 ${th.transitTime.toFixed(3)}s、板内偏转约 ${Math.abs(th.deflectionIn).toFixed(3)}m${screenTxt}`;
      }
      c.meta.assumptions = [first, note,
        `结构事实：normalAxis=${lay?.profile?.normalAxis || '无'}，fringe field ignored，盒外 E=0；电场由变式自己的 V/d/轴重新推导，手写 vector 不是第二权威`,
        '变式仍使用同一 parallelPlateCapacitor profile、Boris 积分、真实固定极板 collider 与 detector 命中账；高偏转撞板必须按真实碰撞结算，倾斜极板不支持'];
    };
    const syncCap = (c) => {
      const f = c.entities[ci];
      const prof = f?.params?.profile;
      const dc = prof ? deriveParallelPlateCapacitor(prof) : null;
      if (!f || !prof || !dc) return;
      f.params.vector = [...dc.fieldVector];
      const half = expectedCapacitorHalfExtents(prof);
      if (half) f.params.bounds.halfExtents = [...half];
      const center = f.params.bounds.center || f.transform.pos;
      const d = Number(prof.plateSeparation), th = Number(prof.plateThickness ?? 0.04);
      for (const [key, sgn] of [['positivePlateId', -1], ['negativePlateId', 1]]) {
        const plate = c.entities.find((e) => e.id === prof[key]);
        if (!plate) continue;
        plate.transform.pos = center.map((x, i) => x + dc.normalUnit[i] * sgn * (d / 2 + th / 2));
      }
    };
    const mutate = (fn, note) => clone((c) => { fn(c); syncCap(c); rewrite(c, note); });
    out.push({ id: 'zeroV', label: '零电压反证版', hint: 'V=0 —— E=0，应无偏转；解释不得伪报抛物线', doc: mutate((c) => { const f=c.entities[ci]; if (f?.params?.profile) f.params.profile.voltage=0; }, '零电压对照：E=V/d=0，轨迹应为惯性直线；负证用于检验场开关/派生链真实生效') });
    out.push({ id: 'reverseV', label: '电压反号版', hint: 'V→−V —— 极性与偏转方向必须反转，加速度幅值不变', doc: mutate((c) => { const f=c.entities[ci]; if (f?.params?.profile) f.params.profile.voltage*=-1; }, '电压反号对照：正/负极板交换电位，E=V/d 与粒子横向加速度同步反向') });
    out.push({ id: 'doubleV', label: '电压加倍版', hint: 'V×2 —— E/a/偏转应约加倍（高偏转仍受真实极板 collider 限制）', doc: mutate((c) => { const f=c.entities[ci]; if (f?.params?.profile) f.params.profile.voltage*=2; }, '电压加倍对照：E=V/d 加倍，板内抛物线曲率、出场角与屏偏移理论同步加倍') });
    out.push({ id: 'doubleD', label: '板距加倍版', hint: 'd×2 —— 同一 V 下 E 减半，偏转约减半；极板 collider 同步外移', doc: mutate((c) => { const f=c.entities[ci]; if (f?.params?.profile) f.params.profile.plateSeparation*=2; }, '板距加倍对照：几何 bounds 与真实极板位置同步更新；E=V/d 减半而非手写向量残留') });
    out.push({ id: 'negativeQ', label: '负电荷反向版', hint: 'q 反号 —— 同一 E 下加速度/偏转方向必须反转', doc: mutate((c) => { const p0=c.entities[pi]; if (p0?.physics?.charge) p0.physics.charge.q*=-1; }, '负电荷对照：电容器场不变，a=qE/m 随 q 反号') });
    return out;
  }

  // R10/O-007 粒子碰撞变式：全部直接改场/恢复系数/靶体动力学输入。
  // 无场是惯性直线对照；dynamicTarget 用 lockstep 动态靶审计粒子+靶线动量闭合。
  const pcLayout0 = assessParticleCollisionLayout(doc, { enabledOnly: false }).layout;
  if (pcLayout0 && particleCollisionSceneMarked(doc)) {
    const pi = doc.entities.indexOf(pcLayout0.particle);
    const ti = doc.entities.indexOf(pcLayout0.target);
    const bi = pcLayout0.magnetic ? doc.entities.indexOf(pcLayout0.magnetic) : -1;
    const rewrite = (c, note) => {
      c.meta = c.meta || {};
      const lay = assessParticleCollisionLayout(c, { enabledOnly: false }).layout;
      const th = lay ? particleCollisionTheory(lay) : null;
      let first;
      if (!lay || !th) {
        first = '验证目标：当前文档不满足单带电粒子 + 金属靶板碰撞切片；恢复系数/反射角/磁弯曲半径无定义，解释必须 supported:false';
      } else {
        const magTxt = lay.magneticEnabled
          ? `；碰后纯磁回旋理论 ω=${th.cyclotronOmega.toFixed(2)}rad/s、r=${th.postRadius ? th.postRadius.toFixed(3) : '—'}m`
          : '；磁场关闭/无有效匀强 B，碰后应为惯性直线，磁弯曲半径无定义';
        const targetTxt = lay.targetBody === 'dynamic'
          ? `；动态靶质量 ${lay.targetMass.toFixed(3)}kg，必须审计粒子+靶线动量闭合`
          : '；固定靶理想化，靶反冲不建模';
        first = `验证目标：入射速率 ${th.speedIn.toFixed(2)}m/s、入射角 ${(th.incidentAngle * 180 / Math.PI).toFixed(1)}°、恢复系数 e=${th.restitution.toFixed(2)}；固定靶切向速率 ${th.tangentialSpeed.toFixed(2)}m/s 不变、法向出射速率 ${Math.abs(th.normalIn * th.restitution).toFixed(2)}m/s，理想出射速率 ${th.speedOutFixed.toFixed(2)}m/s、ΔK=${th.kineticEnergyDeltaFixed.toExponential(2)}J${magTxt}${targetTxt}`;
      }
      c.meta.assumptions = [first, note,
        '变式仍使用同一 Boris 电磁积分、真实 Rapier collider 连续扫掠与 particleCollisions 审计；billiard 近似不建模材料吸收/隧穿/电离/摩擦/热'];
    };
    out.push({ id: 'elastic', label: '完全弹性 e=1 版', hint: 'charge.restitution=1 —— 固定靶碰撞动能变化应接近零，反射角与入射角相同', doc: clone((c) => { const x=c.entities[pi]; if (x?.physics?.charge) x.physics.charge.restitution=1; if (x?.physics) x.physics.restitution=1; rewrite(c,'完全弹性对照：v′n=−vn、固定靶理想化下碰撞动能不耗散'); }) });
    out.push({ id: 'halfE', label: '半弹性 e=0.5 版', hint: 'e=0.5 —— 法向恢复率减半，反射角与 ΔK 必须真实改变', doc: clone((c) => { const x=c.entities[pi]; if (x?.physics?.charge) x.physics.charge.restitution=0.5; if (x?.physics) x.physics.restitution=0.5; rewrite(c,'半弹性对照：法向分量按 e=0.5 恢复，切向仍守恒；ΔK 耗散项增大'); }) });
    out.push({ id: 'offB', label: '无场直线对照版', hint: '关闭磁场 —— 反弹后应匀速直线，解释不得伪报磁弯曲半径', doc: clone((c) => { if (bi>=0&&c.entities[bi]) c.entities[bi].params.enabled=false; rewrite(c,'无场对照：碰撞后 qv×B=0，轨迹应是惯性直线；这是碰撞律对照而非磁弯曲验证失败'); }) });
    out.push({ id: 'dynamicTarget', label: '动态靶动量对照版', hint: '靶板改为 0.02kg 动态悬浮靶 —— 审计粒子+靶线动量闭合、角冲量与动态恢复率', doc: clone((c) => { const t=c.entities[ti]; if (t?.physics) { t.physics.body='dynamic'; t.physics.mass=0.02; t.physics.gravityScale=0; t.physics.linvel=[0,0,0]; t.physics.angvel=[0,0,0]; } rewrite(c,'动态靶对照：粒子反向冲量经 contact-point 有效质量作用于真实 Rapier 刚体；collision-aware lockstep 只在事件后积分冲量运动，线动量闭合、角冲量与动态恢复率成为可审计量'); }) });
    out.push({ id: 'negativeQ', label: '负电荷反手性版', hint: 'q 反号 —— 碰撞冲量不变，碰撞前后磁弯曲手性必须反转', doc: clone((c) => { const x=c.entities[pi]; if (x?.physics?.charge) x.physics.charge.q*=-1; rewrite(c,'负电荷对照：碰撞法向响应由接触几何/恢复系数决定，磁回旋手性随 q 反转'); }) });
    return out;
  }

  // R10/O-007 磁镜变式：每个都是文档级物理输入改动。k=0/损失锥/关 B 是负向反证；
  // Bmin/k/投掷组成改变镜点，负 q 只反转回旋手性而不消除镜向反射。
  const mirrorLayout0 = assessMagneticMirrorLayout(doc, { enabledOnly: false }).layout;
  if (mirrorLayout0 && /magneticMirror|磁镜|磁瓶/i.test(`${doc?.meta?.title || ''}${doc?.name || ''}${(doc?.tags || []).join(' ')}`)) {
    const pi = doc.entities.indexOf(mirrorLayout0.particle);
    const bi = doc.entities.indexOf(mirrorLayout0.bottle);
    const rewrite = (c, note) => {
      c.meta = c.meta || {};
      const lay = assessMagneticMirrorLayout(c, { enabledOnly: false }).layout;
      let first;
      if (!lay) {
        first = '验证目标：当前文档不满足单粒子连续二次磁瓶结构；投掷角、μ、Bmirror 与镜点均无定义，解释必须 supported:false';
      } else if (!lay.enabled) {
        first = `验证目标：磁瓶磁场已关闭；粒子初速 v∥=${lay.vParallel0.toFixed(2)}m/s、v⊥=${lay.vPerp0.toFixed(2)}m/s 将不再受 qv×B 作用，轨迹应为惯性直线，磁镜量无定义`;
      } else if (!(lay.curvatureK > 0)) {
        first = `验证目标：曲率 k=0，中心 B0=${lay.B0.toFixed(2)}T 的磁瓶退化为均匀场；无磁汇聚/镜向反射，Bmirror/镜点无定义`;
      } else {
        const th = magneticMirrorTheory(lay);
        first = `验证目标：B0=${lay.B0.toFixed(2)}T、k=${lay.curvatureK.toFixed(2)}T/m²、q/m=${(Math.abs(lay.q) / lay.mass).toFixed(2)}C/kg；v∥=${lay.vParallel0.toFixed(2)}m/s、v⊥=${lay.vPerp0.toFixed(2)}m/s、sin²θ=${th.pitchSinSq.toFixed(3)}，理论 Bmirror=${Number.isFinite(th.Bmirror) ? th.Bmirror.toFixed(2) : '∞'}T、近轴镜点 x=${th.axialMirrorX == null ? '无定义' : `±${th.axialMirrorX.toFixed(3)}m`}，端盖损失锥 sin²θcrit=${th.lossConeSinSq.toFixed(3)}，预测=${th.trappedPredicted ? '被困反射' : '落入损失锥逃逸'}`;
      }
      c.meta.assumptions = [first, note, '磁镜变式与原题共用同一连续场采样、Boris 积分与轨迹独立测量链；μ 只是绝热近似，不由求解器强制守恒；前提消失时解释器必须 supported:false，不得用理论式补洞'];
    };
    out.push({ id: 'uniformK0', label: 'k=0 均匀场反证版', hint: '曲率归零 —— 场不再向端部汇聚，应无 v∥ 磁镜反射，解释必须 supported:false', doc: clone((c) => { const f=c.entities[bi]; if (f?.params?.profile) f.params.profile.curvatureK=0; rewrite(c,'k=0 均匀磁场退化：无磁汇聚/无镜向反射，只剩普通回旋或螺旋'); }) });
    out.push({ id: 'lossCone', label: '损失锥逃逸反证版', hint: 'v⊥ 降到 0.55、v∥ 升到 1.35 —— 投掷角进入端盖损失锥，粒子应穿端逃逸而非反射', doc: clone((c) => { const p0=c.entities[pi]; if (p0?.physics) p0.physics.linvel=[1.35,0.55,0]; rewrite(c,'损失锥变式：sin²θ≈0.142 小于端盖临界约 0.258，理论上粒子应穿过场盒端部逃逸'); }) });
    out.push({ id: 'weakerK', label: '弱曲率 k=3 版', hint: 'k 4→3T/m² —— 同一投掷角下镜点外移到约 ±0.816m，半往返变长', doc: clone((c) => { const f=c.entities[bi]; if (f?.params?.profile) f.params.profile.curvatureK=3; rewrite(c,'弱曲率变式：理论镜点 x=sqrt((Bmirror−B0)/k) 外移，测量必须跟随当前 k'); }) });
    out.push({ id: 'largerBmin', label: '中心场 B0=2.4T 版', hint: 'B0 增大而投掷组成不变 —— Bmirror 同步增大，近轴镜点移到约 ±0.775m', doc: clone((c) => { const f=c.entities[bi]; if (f?.params) f.params.vector=[2.4,0,0]; rewrite(c,'中心场增强变式：Bmirror=B0/sin²θ 按比例增大，镜点位置必须随理论移动'); }) });
    out.push({ id: 'perpDominant', label: '大投掷角深困版', hint: 'v∥=0.75、v⊥=1.30 —— sin²θ≈0.751，镜点内移到约 ±0.524m，更容易被困', doc: clone((c) => { const p0=c.entities[pi]; if (p0?.physics) p0.physics.linvel=[0.75,1.30,0]; rewrite(c,'大投掷角变式：垂直速度份额增大，μ 增大，镜点更靠近中心'); }) });
    out.push({ id: 'negativeQ', label: '负电荷反手性版', hint: 'q 反号 —— 回旋方向必须反转，但磁力大小/镜点/反射仍存在', doc: clone((c) => { const p0=c.entities[pi]; if (p0?.physics?.charge) p0.physics.charge.q*=-1; rewrite(c,'负电荷变式：回旋手性随 q 反转；μ 与镜向反射机制仍存在'); }) });
    out.push({ id: 'offB', label: '关闭磁场反证版', hint: 'B=关 —— qv×B=0，应匀速直线离开，解释必须 supported:false', doc: clone((c) => { const f=c.entities[bi]; if (f?.params) f.params.enabled=false; rewrite(c,'磁场关闭：洛伦兹力消失，轨迹应为惯性直线'); }) });
    return out;
  }

  // O-007 E×B 漂移变式：关 E/关 B/反向场/v0=vE 都是直接改物理输入的反证或特例。
  // 它们不是脚本曲线：变式文档一载入，Boris 受力与独立测量链同步改变。
  const exbLayout0 = assessExbDriftLayout(doc, { enabledOnly: false, returnPartial: true }).layout;
  if (exbLayout0 && exbLayout0.particles.length >= 3 && /exbDrift|E×B漂移/i.test(`${doc?.meta?.title || ''}${(doc?.tags || []).join(' ')}`)) {
    const ei = doc.entities.indexOf(exbLayout0.electric);
    const bi = doc.entities.indexOf(exbLayout0.magnetic);
    const rewrite = (c, note) => {
      c.meta = c.meta || {};
      const lay = assessExbDriftLayout(c, { enabledOnly: false, returnPartial: true }).layout;
      let first;
      const eOff = lay?.electric?.params?.enabled === false;
      const bOff = lay?.magnetic?.params?.enabled === false;
      if (!lay) {
        first = '验证目标：当前文档缺少一对静态正交匀强 E/B 与三组同初速带电粒子；vE/回旋周期/引导中心漂移无定义，解释必须 supported:false';
      } else if (eOff || bOff) {
        first = `验证目标：${eOff ? '电场关闭，只剩纯磁回旋 qv×B' : '磁场关闭，只剩电场加速 qE'}；E×B 漂移速度 vE 无定义，解释必须 supported:false，不得沿用 canonical 漂移箭头`;
      } else {
        const th = exbDriftTheory(lay);
        const vec = (v) => v.map((x) => +x.toFixed(2)).join(',');
        const qm = (lay.particles || []).map((p) => `${p.physics.charge.q >= 0 ? '+' : '−'}${(Math.abs(p.physics.charge.q) / Number(p.physics.charge.mass ?? p.physics.mass)).toFixed(1)}`).join('/');
        const v0 = lay.particles[0] ? vec(lay.particles[0].physics.linvel || [0, 0, 0]) : '—';
        first = `验证目标：E=(${vec(th.E)})V/m、B=(${vec(th.B)})T；理论 vE=E×B/B²=(${vec(th.driftVelocity)})m/s、|vE|=${th.driftSpeed.toFixed(2)}m/s，三组 q/m=${qm}C/kg、共同初速 v0=(${v0})m/s；漂移必须与 q/m/符号无关`;
      }
      c.meta.assumptions = [first, note, '负向/特例变式与原题共用同一 Boris 动力学与独立测量链；测量必须来自变式自己的 E/B/初速，若前提消失，解释器必须 supported:false，不得补算 E×B 漂移'];
    };
    out.push({ id: 'offE', label: '关闭电场反证版', hint: 'E=关 —— 只剩纯磁回旋，无净 E×B 漂移，解释必须 supported:false', doc: clone((c) => { if (c.entities[ei]) c.entities[ei].params.enabled = false; rewrite(c, '电场关闭：F=qv×B，运动退化为纯回旋；vE 无定义'); }) });
    out.push({ id: 'offB', label: '关闭磁场反证版', hint: 'B=关 —— 只剩电场加速，既无回旋也无 E×B 漂移，解释必须 supported:false', doc: clone((c) => { if (c.entities[bi]) c.entities[bi].params.enabled = false; rewrite(c, '磁场关闭：F=qE，粒子沿电场抛物线加速；vE 无定义'); }) });
    out.push({ id: 'reverseE', label: '反转电场版', hint: 'E→−E —— vE=E×B/B² 必须真实反向，回旋手性不变', doc: clone((c) => { const f=c.entities[ei]; if (f) f.params.vector=f.params.vector.map((x)=>-x); rewrite(c, '电场反向：理论漂移方向必须随 E×B 反向'); }) });
    out.push({ id: 'reverseB', label: '反转磁场版', hint: 'B→−B —— vE 反向，三组回旋手性也同步反转', doc: clone((c) => { const f=c.entities[bi]; if (f) f.params.vector=f.params.vector.map((x)=>-x); rewrite(c, '磁场反向：E×B 漂移与回旋手性都必须反向'); }) });
    out.push({ id: 'driftStraight', label: 'v0=vE 直线特例版', hint: '初速等于漂移速度 —— 回旋扰动近零，三组都应近似直线；这是退化特例不是普遍结论', doc: clone((c) => {
      const lay=assessExbDriftLayout(c,{enabledOnly:false,returnPartial:true}).layout;
      const th=lay?exbDriftTheory(lay):null;
      if (th) for (const e of c.entities) if (e.physics?.charge) e.physics.linvel=[...th.driftVelocity];
      rewrite(c, 'v0=vE 退化特例：横向力合力近零，回旋扰动幅值近零，轨迹近似直线');
    }) });
    return out;
  }

  // R10/O-007 螺旋线运动变式：必须直接改 v∥/v⊥、B、q/m 或场开关；
  // v∥=0 与关 B 是负向反证，绝不能用通用「初速加倍」冒充方向性对照。
  const helicalLayout = assessHelicalLayout(doc, { enabledOnly: false }).layout;
  if (helicalLayout && isHelicalCandidate(doc)) {
    const pi = doc.entities.indexOf(helicalLayout.particle);
    const bi = doc.entities.indexOf(helicalLayout.magnetic);
    const bHat = helicalLayout.bHat;
    const setVelocity = (c, parFactor = 1, perpFactor = 1) => {
      const part = c.entities[pi];
      if (!part) return;
      const v = part.physics.linvel || [0, 0, 0];
      const vpar = v[0] * bHat[0] + v[1] * bHat[1] + v[2] * bHat[2];
      const perp = [v[0] - bHat[0] * vpar, v[1] - bHat[1] * vpar, v[2] - bHat[2] * vpar];
      part.physics.linvel = [
        perp[0] * perpFactor + bHat[0] * vpar * parFactor,
        perp[1] * perpFactor + bHat[1] * vpar * parFactor,
        perp[2] * perpFactor + bHat[2] * vpar * parFactor,
      ];
    };
    const di = helicalLayout.endScreen ? doc.entities.indexOf(helicalLayout.endScreen) : -1;
    // 正向变式不能为了“赶上半场”牺牲圈数：v∥×2 会提前到站，m×2 会把周期/半径加倍。
    // 因而变式文档同步延长场盒与出场屏；这不是调判据，几何披露在 assumptions 中，
    // measure/explain 读的也是变体自己的 bounds/detector，绝不回用 canonical 窗口。
    const extendGeometry = (c, { transverseHalf = null, screenSpan = null } = {}) => {
      const f = c.entities[bi];
      const d = di >= 0 ? c.entities[di] : null;
      const screenX = 6.40, xMax = 6.60;
      if (f?.params?.bounds) {
        const b = f.params.bounds;
        const center0 = Array.isArray(b.center) ? [...b.center] : [...(f.transform?.pos || [0, 0, 0])];
        const half0 = Array.isArray(b.halfExtents) ? [...b.halfExtents] : [3.25, 1.05, 1.05];
        const xMin = center0[0] - half0[0];
        center0[0] = (xMin + xMax) / 2;
        half0[0] = (xMax - xMin) / 2;
        if (transverseHalf) { half0[1] = transverseHalf; half0[2] = transverseHalf; }
        b.center = center0;
        b.halfExtents = half0;
        f.transform.pos = [...center0];
      }
      if (d) {
        d.transform.pos[0] = screenX;
        d.name = d.name.replace(/x=4\.60m/, 'x=6.40m');
        if (screenSpan) { d.params.sx = screenSpan; d.params.sy = screenSpan; }
      }
    };
    // assumptions 不是复制 canonical 后追加免责声明：每个变式都从自己的实体/场盒/屏
    // 重新生成数值句。扩盒/扩屏的对照必须明示为「重设计装置」，未扩几何的则明示
    // 为「同一装置参数对照」；两种口径不能混写。
    const rewriteHelicalAssumptions = (c, redesign = null) => {
      const lay = assessHelicalLayout(c, { enabledOnly: false }).layout;
      if (!lay) return;
      const axisVec = lay.Bmag > 1e-9 ? lay.B : bHat;
      let ai = 0;
      for (let i = 1; i < 3; i++) if (Math.abs(axisVec[i] || 0) > Math.abs(axisVec[ai] || 0)) ai = i;
      const axis = ['x', 'y', 'z'][ai];
      const sign = (axisVec[ai] ?? 1) >= 0 ? '+' : '-';
      const f2 = (x) => Number(x).toFixed(2);
      const f1 = (x) => Number(x).toFixed(1);
      const f3 = (x) => Number(x).toFixed(3);
      const sci = (x) => Number(x).toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
      const vecTxt = (v) => v.map((x) => String(+Number(x).toFixed(2))).join(',');
      const enabled = lay.magnetic?.params?.enabled !== false && lay.Bmag > 1e-9;
      const th = enabled ? helicalTheory(lay) : null;
      const ratio = Math.abs(lay.q) / lay.mass;
      const motionClause = Math.abs(lay.vParallel) <= Math.max(1e-5, lay.speed0 * 1e-4)
        ? '平行分量为零、只有垂直回旋分量'
        : '同时含平行/垂直分量';
      const first = th
        ? `验证目标：q=${sci(lay.q)}C、m=${sci(lay.mass)}kg（|q|/m=${f2(ratio)} C/kg）、B=${f1(lay.Bmag)}T 沿 ${sign}${axis}；初速 v=(${vecTxt(lay.v0)})m/s ${motionClause}，理论 T≈${f3(th.period)}s、r≈${f3(th.radius)}m、螺距 p≈${f3(th.pitch)}m`
        : `验证目标：${lay.magnetic?.params?.enabled === false ? '磁场被关闭' : '磁场向量为零'}；初速 v=(${vecTxt(lay.v0)})m/s，qv×B=0，T/r/p 无定义，轨迹应为惯性直线且解释必须 supported:false`;
      const det = lay.endScreen;
      const detAxis = det?.transform?.pos?.[ai];
      const stopTxt = det ? `，stopOnHit=${det.params?.stopOnHit !== false} 记录真实出场时刻/位置/速率后${det.params?.stopOnHit !== false ? '吸收粒子' : '允许穿过'}` : '';
      const geom = `${enabled ? '匀强磁场盒' : '磁场盒（关闭/零场，不产生回旋）'} ${axis}∈[${f2(lay.fieldBox.min[ai])},${f2(lay.fieldBox.max[ai])}]${det ? `；出场荧光屏 ${axis}=${f2(detAxis)}m 位于场区内部${stopTxt}` : '；场景无出场屏'}`;
      let design;
      if (redesign) {
        design = `变式几何披露/装置口径：为让参数变化后的轨迹在探测前完成 >1.8 圈，本变式相对原题重新设计探测几何：出场屏位于 ${axis}=${det ? f2(detAxis) : '无'}m、磁场盒范围为 ${axis}∈[${f2(lay.fieldBox.min[ai])},${f2(lay.fieldBox.max[ai])}]；这是重设计装置对照，不是与原题同一屏/场盒的同装置对照，测量与端点账使用本变式自己的盒/屏`;
        if (redesign.transverseHalf) design += `；横向半宽扩至 ${redesign.transverseHalf.toFixed(2)}m、荧光屏尺寸扩至 ${redesign.screenSpan.toFixed(2)}m`;
      } else {
        design = '装置口径：本变式不改变场盒/探测屏，与原题是同一装置参数对照；测量与端点账使用当前文档自己的盒/屏';
      }
      c.meta = c.meta || {};
      c.meta.assumptions = [
        first,
        '粒子只由 Boris q(v×B) 独立通道积分，不进 Rapier 刚体；轨迹线与命中亮斑只读取积分状态，绝不按圈数或相位写位置',
        geom,
        '重力对该粒子关闭；无电场，理想匀强纯磁场不做功，速率应守恒；盒边界是教学理想化而非 fringe field',
        design,
      ];
    };
    out.push({ id: 'doubleParallel', label: 'v∥ 加倍版', hint: 'v∥×2 —— 半径/周期不变，螺距应约加倍；屏/场盒已披露性延长以保留多圈测量', doc: clone((c) => { setVelocity(c, 2, 1); extendGeometry(c); }) });
    out.push({ id: 'noParallel', label: 'v∥=0 平面圆反证版', hint: '去掉平行分量 —— 三维螺旋应退化为平面圆，螺距≈0', doc: clone((c) => setVelocity(c, 0, 1)) });
    out.push({ id: 'doubleB', label: '磁场加倍版', hint: 'B×2 —— T/r/p 都应约减半，手性不变', doc: clone((c) => { const f = c.entities[bi]; if (f) f.params.vector = f.params.vector.map((x) => x * 2); }) });
    out.push({ id: 'massDouble', label: '质量加倍版', hint: 'm×2（q 不变）—— T/r/p 都应约加倍；横向场盒/屏已披露性加大', doc: clone((c) => { const part = c.entities[pi]; if (!part) return; part.physics.mass *= 2; if (part.physics.charge) part.physics.charge.mass *= 2; extendGeometry(c, { transverseHalf: 1.45, screenSpan: 2.8 }); }) });
    out.push({ id: 'negativeQ', label: '负电荷反手性版', hint: 'q 反号 —— 半径/周期幅值不变，回旋手性必须反转', doc: clone((c) => { const part = c.entities[pi]; if (part?.physics?.charge) part.physics.charge.q *= -1; }) });
    out.push({ id: 'offB', label: '关闭磁场反证版', hint: 'B=关 —— 应直线不回旋，解释必须 supported:false', doc: clone((c) => { const f = c.entities[bi]; if (f) f.params.enabled = false; }) });
    const redesignOpts = {
      doubleParallel: {},
      massDouble: { transverseHalf: 1.45, screenSpan: 2.8 },
    };
    for (const v of out) rewriteHelicalAssumptions(v.doc, Object.prototype.hasOwnProperty.call(redesignOpts, v.id) ? redesignOpts[v.id] : null);
    return out;
  }

  // R10/O-007 回旋加速器变式必须直接改驱动/场/荷质比输入，不能用通用
  // 「初速加倍」冒充负向对照。retuned 版保持共振但改变 ωc；off/detuned 版必须
  // 让解释器 supported:false 或 pass=false，不能借局部加速伪报共振。
  const cycLayout = findCyclotronLayout(doc, { enabledOnly: false });
  if (cycLayout) {
    // clone 后对象身份丢失；用原 doc 中的实体索引寻址，兼容 Agent/手写文档缺 id。
    const ei = doc.entities.indexOf(cycLayout.electric);
    const bi = doc.entities.indexOf(cycLayout.magnetic);
    const pi = doc.entities.indexOf(cycLayout.particles[0]);
    const scaleDrive = (c, factor) => {
      const t = c.entities[ei]?.params?.time;
      if (!t) return;
      if (Number.isFinite(t.angularFrequency)) t.angularFrequency *= factor;
      if (Number.isFinite(t.frequencyHz)) t.frequencyHz *= factor;
    };
    const scaleMagnetic = (c, factor) => {
      const f = c.entities[bi];
      if (f?.params && Array.isArray(f.params.vector)) f.params.vector = f.params.vector.map((x) => x * factor);
    };
    out.push({
      id: 'detuned120', label: '驱动失谐 20%版',
      hint: 'ωdrive×1.2 而 ωc 不变——穿缝相位逐圈漂移，净增益必须显著下降且解释 fail',
      doc: clone((c) => scaleDrive(c, 1.2)),
    });
    out.push({
      id: 'doubleBRetuned', label: 'B 加倍重调版',
      hint: 'B×2 且 ωdrive×2——ωc=|q|B/m 加倍；共振保持，半径同速下减半',
      doc: clone((c) => { scaleMagnetic(c, 2); scaleDrive(c, 2); }),
    });
    out.push({
      id: 'massDoubleRetuned', label: '质量加倍重调版',
      hint: 'm×2（physics/charge 同步）且 ωdrive×1/2——q/m 减半，ωc 减半；检验频率依赖荷质比而非速率',
      doc: clone((c) => {
        for (const e of c.entities) {
          if (e !== c.entities[pi] || !e.physics) continue;
          e.physics.mass *= 2;
          if (e.physics.charge && Number.isFinite(e.physics.charge.mass)) e.physics.charge.mass *= 2;
        }
        scaleDrive(c, 0.5);
      }),
    });
    out.push({
      id: 'offE', label: '撤窄缝电场反证版',
      hint: 'E 盒 enabled=false——只剩纯磁回旋，速率/半径/动能必须恒定，解释 supported:false',
      doc: clone((c) => {
        const f = c.entities[ei];
        if (f?.params) f.params.enabled = false;
      }),
    });
    out.push({
      id: 'offB', label: '撤磁场反证版',
      hint: 'B 盒 enabled=false——无磁约束力，不能回旋，解释必须 supported:false/不得伪报圆轨道',
      doc: clone((c) => {
        const f = c.entities[bi];
        if (f?.params) f.params.enabled = false;
      }),
    });
    // O-009：canonical assumptions 不得随变式原样漂移。qB/m、ωdrive、共振误差与
    // 关场负向前提都从变式文档重算；这是解释器/导演使用的同一事实源。
    for (const v of out) {
      const c = v.doc;
      const lay = findCyclotronLayout(c, { enabledOnly: false });
      const th = lay ? cyclotronTheory(lay) : null;
      c.meta = c.meta || {};
      if (!lay || !th) {
        c.meta.assumptions = ['验证目标：场景缺少窄缝时间调制 E + 匀强 B + 单带电粒子的 cyclotron 结构；频率/半径/能量增长无定义，解释必须 supported:false', v.hint];
        continue;
      }
      const off = lay.electric?.params?.enabled === false ? '窄缝电场关闭，退化为纯磁回旋' : (lay.magnetic?.params?.enabled === false ? '磁场关闭，不能形成回旋' : null);
      const res = off || `共振误差 ${(th.resonanceErrorRel * 100).toFixed(1)}%（ωdrive=${th.driveOmega.toFixed(3)}、ωc=${th.omega.toFixed(3)}rad/s）`;
      c.meta.assumptions = [
        `验证目标：q=${th.q.toExponential(1)}C、m=${th.m.toExponential(1)}kg（|q|/m=${(Math.abs(th.q) / th.m).toFixed(2)}C/kg）、B=${th.B.toFixed(2)}T；ωc=${th.omega.toFixed(3)}rad/s、T=${th.period.toFixed(3)}s、T/2=${th.halfPeriod.toFixed(3)}s；${res}`,
        '粒子只由窄缝时间调制电场与匀强磁场的 Boris q(E+v×B) 独立通道积分；半径/穿缝次数/能量增长必须逐帧测得，不按理论螺旋写轨迹',
        off ? `${off}：这是负向反证，不得伪报共振加速；测量/解释必须使用变式自己的 enabled 开关` : '理想双 D 内部无电场；只有窄缝有限盒内 E(t) 做功，磁场不做功；测量/解释使用变式自己的 B/q/m/ωdrive',
        `变式说明：${v.hint}`,
      ];
    }
    return out;
  }

  // 无摩擦版：任何动态体摩擦或板块摩擦对 > 0 才有意义
  if (dyn.some((e) => (e.physics.friction ?? 0) > 0 || (e.physics.frictionPairMu ?? 0) > 0)) {
    out.push({
      id: 'nofric', label: '无摩擦版',
      hint: '滑动摩擦与板块摩擦对归零——对照摩擦耗能与拖动效果变化',
      doc: clone((c) => {
        for (const e of c.entities) {
          if (e.physics && e.physics.body === 'dynamic') {
            e.physics.friction = 0;
            if (e.physics.frictionPairMu != null) e.physics.frictionPairMu = 0;
          }
        }
      }),
    });
  }
  // 质量减半版：恰一只主动态体时语义最清晰（多体改质量=整题改条件，仍合法）。
  // 带电粒子必须同步 charge.mass——Boris 通道的权威质量是 charge.mass（physics.mass 只是
  // 建档口径）；只改 physics.mass 会让 UI 声称质量变了而洛伦兹加速度 q/m 完全没变，
  // 既是无物理作用的假变式，又制造双质量源不一致。
  if (dyn.length >= 1 && dyn.every((e) => (e.physics.mass ?? 0) > 0)) {
    out.push({
      id: 'halfmass', label: '质量减半版',
      hint: '全部动态体质量减半（charge/inertia 同步；custom tensor 按同几何密度减半缩放）——观察哪些量随质量变、哪些不变（带电粒子 q/m 加倍：快慢束偏转加深，v=E/B 直通不变）',
      doc: clone((c) => {
        const scaleInertiaWithMass = (spec, factor) => {
          if (!spec || typeof spec !== 'object') return;
          // canonical 形状（rodCenter/solidSphere/…）由 computeInertia 按 mass 重新展开；
          // custom.tensor/value 则不会自动随 mass 改变。这里把「质量减半」明确定义为
          // 同一几何与同一归一化质量分布下的密度减半，因此惯量张量/标量也随质量线性减半。
          // 这样不会静默退回 collider 质量通道，也不会留下 physics.mass 与 inertia.mass 双权威错配。
          if (Number.isFinite(spec.mass)) spec.mass *= factor;
          if (spec.shape === 'custom') {
            if (Number.isFinite(spec.value)) spec.value *= factor;
            if (Array.isArray(spec.tensor)) {
              spec.tensor = spec.tensor.map((row) => Array.isArray(row) ? row.map((x) => x * factor) : row);
            }
          }
        };
        for (const e of c.entities) {
          if (!e.physics || e.physics.body !== 'dynamic') continue;
          e.physics.mass = e.physics.mass / 2;
          if (e.physics.charge && Number.isFinite(e.physics.charge.mass)) e.physics.charge.mass = e.physics.charge.mass / 2;
          scaleInertiaWithMass(e.physics.inertia, 0.5);
        }
      }),
    });
  }
  // 初速加倍版：存在非零初速才有意义
  if (dyn.some((e) => (e.physics.linvel || []).some((x) => Math.abs(x) > 0.05))) {
    out.push({
      id: 'doublev', label: '初速加倍版',
      hint: '全部初速度 ×2——动能 ×4，检验速度平方依赖关系',
      doc: clone((c) => {
        for (const e of c.entities) if (e.physics && e.physics.linvel) e.physics.linvel = e.physics.linvel.map((x) => x * 2);
      }),
    });
  }
  // O-009：速度选择器/质谱仪走通用 halfmass/doublev 变式时，assumptions 不能继续
  // 抄 canonical 的 E/B/q/m/v/半径。它们从变式文档自己的场向量、charge.mass 与初速重算。
  const emFam = sceneFamily(null, doc);
  if (emFam === 'electromagnetic/velocitySelector' || emFam === 'electromagnetic/massSpectrometer') {
    for (const v of out) {
      const c = v.doc;
      c.meta = c.meta || {};
      const ef = c.entities.find((e) => e.type === 'field' && e.params?.field === 'electric');
      const bf = c.entities.find((e) => e.type === 'field' && e.params?.field === 'magnetic');
      const E = Math.hypot(...(ef?.params?.vector || [0, 0, 0]));
      const B = Math.hypot(...(bf?.params?.vector || [0, 0, 0]));
      const vSel = E > 0 && B > 0 ? E / B : null;
      const parts0 = c.entities.filter((e) => e.physics?.body === 'dynamic' && Math.abs(e.physics?.charge?.q || 0) > 0);
      if (emFam === 'electromagnetic/velocitySelector') {
        const rows = parts0.map((e) => ({ e, q: e.physics.charge.q, m: e.physics.charge.mass || e.physics.mass, v: Math.hypot(...(e.physics.linvel || [0, 0, 0])) }));
        const exact = vSel ? rows.filter((r) => Math.abs(r.v - vSel) / vSel < 0.03) : [];
        const qm = rows[0] ? Math.abs(rows[0].q) / rows[0].m : NaN;
        c.meta.assumptions = [
          vSel && exact.length
            ? `验证目标：E=${E.toFixed(2)}V/m、B=${B.toFixed(2)}T，直通速度 v=E/B=${vSel.toFixed(2)}m/s；束速 ${rows.map((r) => r.v.toFixed(2)).join('/')}m/s，exact 束 ${exact.map((r) => r.e.name).join('、') || '无'} 应直通`
            : `验证目标：速度选择器失配对照。E=${E.toFixed(2)}V/m、B=${B.toFixed(2)}T 时 v=E/B=${vSel ? vSel.toFixed(2) : '无定义'}m/s，而束速 ${rows.map((r) => r.v.toFixed(2)).join('/')}m/s；不存在标准直通束，解释不得硬套正向通过结论`,
          `粒子只经 Boris q(E+v×B) 独立通道积分；电荷质量口径 |q|/m=${Number.isFinite(qm) ? qm.toFixed(2) : '—'}C/kg，质量变式已同步 charge.mass，偏转幅度必须按当前 q/m 改变`,
          '探测屏/吸收屏命中只由真实碰撞账本记录；命中才是亮斑，不能用理论落点伪造',
          `变式说明：${v.hint}`,
        ];
      } else {
        const lay = findMassSpectrometerLayout(c, { enabledOnly: false });
        if (lay) {
          const Ev = lay.electric.params.vector || [0, 0, 0], Bsv = lay.selectorB.params.vector || [0, 0, 0], Bav = lay.analyzerB.params.vector || [0, 0, 0];
          const EE = Math.hypot(...Ev), BS = Math.hypot(...Bsv), BA = Math.hypot(...Bav), vs = EE > 0 && BS > 0 ? EE / BS : null;
          const rows = lay.particles.map((e) => ({ e, q: e.physics.charge.q, m: e.physics.charge.mass || e.physics.mass, v: Math.hypot(...(e.physics.linvel || [0, 0, 0])) }));
          const matched = !!(vs && rows.every((r) => Math.abs(r.v - vs) / vs <= 0.04));
          const masses = rows.map((r) => r.m / rows[0].m).map((x) => +x.toFixed(3)).join(':');
          const radii = rows.map((r) => BA > 0 ? (r.m * r.v / (Math.abs(r.q) * BA)).toFixed(2) : '—').join('/');
          c.meta.assumptions = [
            matched
              ? `验证目标：选择区 E=${EE.toFixed(1)}V/m、B=${BS.toFixed(1)}T，v=E/B=${vs.toFixed(2)}m/s；束速 ${rows.map((r) => r.v.toFixed(2)).join('/')}m/s 与之匹配，分析区 B=${BA.toFixed(1)}T 下理论半径 ${radii}m`
              : `验证目标：质谱入口失配。选择速度 v=E/B=${vs ? vs.toFixed(2) : '无定义'}m/s，束速 ${rows.map((r) => r.v.toFixed(2)).join('/')}m/s；不存在同速半圆入口，解释必须 unsupported`,
            `同位素同号电荷、质量比 ${masses}；半径比只等于当前质量比的前提是各束 v/(|q|B) 相同且入口不发散，不能脱离前提硬套`,
            '粒子只经 Boris q(E+v×B) 独立通道积分；探测屏命中/缺命中由真实 detector 账本结算',
            `变式说明：${v.hint}`,
          ];
        }
      }
    }
  }
  return out.slice(0, 3);
}

// ---------- A3 新时机检测器（纯函数；workbench tickTeach 逐帧喂 prev/cur） ----------
// turn：水平折返——vx 变号且 |vy| 微小（水平往返运动的转折点）
export function detectTurn(prevVx, curVx, curVy, tol = 0.06) {
  return prevVx != null && Math.abs(curVy) < 0.15
    && ((prevVx > tol && curVx <= 0) || (prevVx < -tol && curVx >= 0));
}
// leaveSurface：接触结束即抛离——上一帧有接触支撑、本帧无且正在离面
export function detectLeaveSurface(prevOnGround, curOnGround, curVy) {
  return prevOnGround === true && curOnGround === false && curVy > 0.05;
}
// equilibrium：静息钳制触发——曾运动过（排除出生即静止）且速率连续 ≥1s 低于阈值
export function detectEquilibrium(wasMoving, stillForSec, curSpeed, tol = 0.02) {
  return wasMoving === true && stillForSec >= 1.0 && Math.abs(curSpeed) < tol;
}
// sinkFloat：浮沉平衡——浸入液体且竖直速度趋零（曾有明显浮沉运动）
export function detectSinkFloat(wasMovingVert, curVy, immersed) {
  return immersed === true && wasMovingVert === true && Math.abs(curVy) < 0.03;
}

// ---------- A4 讲解节奏策略表：moment 类型 → 暂停/慢放/持续（不再一刀切 1.6s） ----------
// slow=慢放倍率（0=不定格只提示）；hold=卡片持续 ms；pause=真定格（画面全停）。
export const TEACH_PACE = {
  release:      { slow: 0.45, hold: 2800, pause: false, why: '开局交代装置与条件，放慢留出阅读时间' },
  contact:      { slow: 0,    hold: 4600, pause: true,  why: '碰撞一瞬即逝，定格细看接触、受力与公式' },
  highest:      { slow: 0,    hold: 3400, pause: true,  why: '圆周/抛体最高点一瞬即逝，定格才能看清位置、速度与向心条件' },
  lowest:       { slow: 0.25, hold: 4800, pause: false, why: '最低点速度最大/张力最大，慢放强调' },
  ground:       { slow: 0,    hold: 4000, pause: true,  why: '落地即反弹，定格看落点与能量' },
  turn:         { slow: 0,    hold: 4600, pause: true, why: '水平折返 vx=0，慢放观察伸缩/回复极值' },
  leaveSurface: { slow: 0.25, hold: 4400, pause: false, why: '抛离瞬间只有支撑力消失，慢放可读' },
  equilibrium:  { slow: 0.35, hold: 4000, pause: true,  why: '平衡态定格，读出稳态量' },
  sinkFloat:    { slow: 0.25, hold: 4000, pause: true,  why: '悬浮位置定格，对照 F浮=mg' },
  end:          { slow: 0.45, hold: 5200, pause: false, why: '收尾总结留足阅读时间' },
};
export function paceFor(moment) {
  return TEACH_PACE[moment] || TEACH_PACE.release;
}

// ---------- POE 课堂互动预测库（「先猜后验」科学探究闭环） ----------
const POE_BY_PRESET = {
  capacitorDeflectionLab: {
    question: '带电粒子水平穿过平行板电容器。若只把极板电压加倍而板距不变，板内横向加速度与偏转会怎样？',
    options: [
      { id: 'double', label: 'E=V/d 加倍，横向加速度和偏转都约加倍' },
      { id: 'sameSpeed', label: '入射速度没变，所以偏转不变' },
      { id: 'half', label: '电压越高电荷越难偏转，偏转减半' },
    ],
    correctId: 'double',
    explain: '理想平行板电容器中 E=V/d，粒子横向加速度 a=qE/m=qV/(md)。V 加倍而 d、q、m、入射速度不变时，板内抛物线曲率、出场横向速度和屏偏移都按同一比例加倍。边缘场被显式忽略；若偏转太大，真实固定极板 collider 会截停粒子而不是让它穿板。',
  },
  rutherfordScatteringLab: {
    question: '同一带电粒子以同一速率掠过同一源电荷。若只把碰撞参数 b 加倍，卢瑟福散射角会怎样？',
    options: [
      { id: 'smaller', label: '散射角变小：b 越大，横向库伦冲量越弱' },
      { id: 'same', label: '入射速率没变，所以散射角不变' },
      { id: 'double', label: 'b 加倍所以散射角也加倍' },
    ],
    correctId: 'smaller',
    explain: '排斥 Rutherford 关系为 tan(θ/2)=kQq/(m v∞²b)。Q、q、m、v∞ 不变时 b 在分母，b 加倍会让 θ 明显变小但不是简单减半。θ 必须由远场初末速度方向夹角测量；Q=0 直线、Q 反号吸引、正碰撞核或未出远场都不能套用这条排斥散射公式。',
  },
  particleCollisionLab: {
    question: '带电粒子斜射无摩擦金属靶板。若只把恢复系数从 0.82 改成 1，碰撞瞬间哪个分量会改变？',
    options: [
      { id: 'normalOnly', label: '切向分量不变，法向反弹分量增大；e=1 时固定靶碰撞动能不耗散' },
      { id: 'bothSame', label: '切向和法向都按比例减小，因为碰撞总会耗能' },
      { id: 'tangentReverse', label: '切向分量会反向，否则不可能发生镜面反射' },
    ],
    correctId: 'normalOnly',
    explain: '本切片是无摩擦刚性表面 billiard：接触冲量沿法线，切向速度保持；v′n=−e·vn。e=1 时固定靶理想碰撞动能不耗散，e<1 时只有法向动能份额按 (1−e²) 耗散。材料吸收、隧穿、电离、摩擦与热不在模型内；dynamic 靶恢复率用碰撞前后接触点相对速度审计，并检查粒子+靶线动量闭合。',
  },
  magneticMirrorLab: {
    question: '粒子在二次磁瓶中心出发。若只增大垂直速度份额（投掷角变大），它更容易被磁镜反射，还是更容易从端盖逃逸？',
    options: [
      { id: 'moreTrapped', label: '更容易被困住并反射，镜点更靠近中心' },
      { id: 'escape', label: '总速度变大，所以一定更容易冲出端盖' },
      { id: 'same', label: '磁场不做功，因此磁镜行为完全不变' },
    ],
    correctId: 'moreTrapped',
    explain: '平行方向的有效势来自 μB：投掷角越大，μ=mv⊥²/(2B) 越大，越多动能会在强场端转为垂直回旋能，因而更容易满足 sin²θ0=B0/Bmirror 并反射；μ 只是绝热近似，不是被程序强制守恒。若垂直份额太小落入损失锥，粒子会真实穿过端盖；k=0 或关 B 时没有磁镜。',
  },
  helicalMotionLab: {
    question: '带电粒子同时具有垂直分量 v⊥ 与平行分量 v∥ 进入匀强磁场。若只把 v∥ 加倍而 v⊥、B、q、m 不变，螺旋会怎样？',
    options: [
      { id: 'pitchDoubleRadiusSame', label: '螺距约加倍，半径和周期基本不变' },
      { id: 'radiusDouble', label: '总速度变大，所以半径也加倍' },
      { id: 'circle', label: 'v∥ 加倍后磁力增强，轨迹仍回到同一平面圆' },
    ],
    correctId: 'pitchDoubleRadiusSame',
    explain: '洛伦兹力 q(v×B) 对平行于 B 的分量为零，v∥ 只让引导中心沿轴匀速前进；回旋半径 r=mv⊥/(|q|B) 与周期 T=2πm/(|q|B) 不含 v∥。因此 v∥ 加倍只把每圈轴向位移 p=v∥T 约加倍。若 v∥=0，螺旋退化为平面圆；若关闭 B，则轨迹直线且解释必须 unsupported。',
  },
  cyclotron: {
    question: '正离子在均匀磁场中回旋，窄缝交变电场频率正好等于回旋频率。继续加速后，粒子的回旋频率和轨迹半径会怎样？',
    options: [
      { id: 'freqSameRadiusUp', label: '频率近似不变，半径随速率增大' },
      { id: 'freqUp', label: '速度越快频率越高，半径反而缩小' },
      { id: 'sameCircle', label: '磁场不做功，所以半径和速率都不变' },
    ],
    correctId: 'freqSameRadiusUp',
    explain: '非相对论匀强磁场中 qvB=mv²/r，所以 ω=v/r=|q|B/m，与速率无关；共振交变电场每次穿缝做正功使 v 增大，r=mv/(|q|B) 随之增大，半周期仍近似不变。若驱动失谐或关闭 E，这个结论必须按真实积分改变。',
  },
  incline: {
    question: '若保持斜坡倾角不变、把滑动摩擦降为 0（光滑），小球下滑的加速度与末速度会如何变化？',
    options: [
      { id: 'up', label: '加速度明显增大、末动能更高' },
      { id: 'same', label: '只看斜坡高度，末速度不变' },
      { id: 'down', label: '摩擦力变小后速度反而更慢' },
    ],
    correctId: 'up',
    explain: '由 a = g(sinθ − μcosθ)，无摩擦时下滑合外力更大、机械能无耗散，因而加速更快且到达底端速率更高（可在上方点击「无摩擦版」一键对照验证）。',
  },
  galileoDrop: {
    question: '等高的两球中，一球水平抛出、一球同时由静止自由下落，哪一球先落地？',
    options: [
      { id: 'drop', label: '自由落体球更近，先落地' },
      { id: 'proj', label: '平抛球初速大，飞得更快先落地' },
      { id: 'same', label: '两球同时触地' },
    ],
    correctId: 'same',
    explain: '水平方向与竖直方向分运动相互独立：平抛初速仅决定水平射程，竖直方向两者都只受重力、从静止按 h = ½gt² 下落，故同时触地。',
  },
  massSpectrometer: {
    question: '三种带电量相同、质量比为 2:3:4 的同位素以同一速度进入纯磁场分析区，屏上哪个粒子的落点离入口最远？',
    options: [
      { id: 'heavyFar', label: '质量最大的重同位素最远——r∝m' },
      { id: 'same', label: '电荷相同就落在同一位置' },
      { id: 'lightFar', label: '质量最小的最远，因为更容易偏转' },
    ],
    correctId: 'heavyFar',
    explain: '速度选择器只保证三种粒子以同一 v 进入分析区；纯磁场中 qvB=mv²/r → r=mv/(qB)。q、v、B 相同时半径与质量成正比，因此质量比 2:3:4 会真实表现为半径与命中间距比 2:3:4，重同位素落点最远。',
  },
  exbDriftLab: {
    question: '三组正负电荷、荷质比不同的粒子以同一初速进入同一对垂直匀强 E/B。哪一项会成为三组共同的运动特征？',
    options: [
      { id: 'sameDrift', label: '引导中心沿 E×B 方向以同一漂移速度前进，回旋周期/半径不同' },
      { id: 'sameCircle', label: '电荷大小相近所以三组绕同一圆心做同一圆周' },
      { id: 'massDrift', label: '质量越大漂移越快，负电荷漂移方向相反' },
    ],
    correctId: 'sameDrift',
    explain: '正交匀强场中令回旋扰动 w=v−vE，选取 vE=E×B/B² 后电场力与漂移磁力和相互抵消；vE 不含 q、m 或符号。因此三组引导中心同向同速，只有 w 的回旋角速度 |q|B/m、半径和手性随粒子改变。电场仍做功，瞬时速率随相位振荡，不能把速率守恒当证据。',
  },
  velocitySelector: {
    question: '正交匀强电场 E 与磁场 B 中，初速度恰好 v=E/B 的带电粒子穿过场区后会怎样？',
    options: [
      { id: 'straight', label: '保持直线，在屏中心附近穿过' },
      { id: 'circle', label: '因磁场存在必做完整圆周运动' },
      { id: 'stop', label: '电场与磁场互相抵消，粒子停止' },
    ],
    correctId: 'straight',
    explain: '洛伦兹力 F=q(E+v×B)。当 v=E/B 且方向满足 E 与 v×B 相反时，电力 qE 与磁力 qvB 大小相等、方向相反，横向合力为零，所以粒子匀速直线穿屏；更快或更慢的粒子因二力不再平衡而上下偏转。',
  },
  leverTorqueLab: {
    question: '两台杠杆的质量块安装位置完全相同，右台支点向 +x 偏移 0.22m。静止释放后会发生什么？',
    options: [
      { id: 'bothStill', label: '两台都保持水平——质量位置相同就必然平衡' },
      { id: 'rightTurns', label: '左台近平衡，右台沿净力矩方向真实角加速' },
      { id: 'rightStill', label: '右台被铰链锁住，不能转动' },
    ],
    correctId: 'rightTurns',
    explain: '力矩必须对实际支点取矩。左台支点过梁质心且质量组配平，ΣM≈0；右台支点偏移后同一质量组的质心位于支点一侧，净重力矩非零，转动定律 α=τ/I 给出真实角加速度。铰链只约束转轴，不是锁定马达。',
  },
  gyroscopePrecession: {
    question: '固定支点陀螺其它参数不变，只把自转角速度 ω_s 加倍，水平进动会怎样？若增大 m、g 或质心距 r 呢？',
    options: [
      { id: 'spinFasterPrecFaster', label: 'ω_s 加倍进动也加倍；重力矩变化无关紧要' },
      { id: 'spinFasterPrecSlower', label: 'ω_s 加倍进动约减半；m/g/r 增大则进动加快' },
      { id: 'noChange', label: '只要支点固定，进动率不会随这些参数改变' },
    ],
    correctId: 'spinFasterPrecSlower',
    explain: '快旋时角动量 L≈I_sω_s 主要沿转轴，重力矩 τ=mgr 垂直于 L 并改变其方向：Ω≈τ/L=mgr/(I_sω_s)。因此自转越快，同样重力矩越难“转动”角动量方向，进动越慢；而增大 m、g 或 r 会增大重力矩，使进动加快。ω_s→0 时快进动近似失效，轴会倒下/大章动，不能套用稳定 Ω。',
  },
  massivePulleyAtwood: {
    question: '定滑轮不可忽略质量，绳与轮不打滑。与相同两质量、但滑轮近似无质量的理想阿特伍德机相比，系统加速度和两侧绳张力会怎样？',
    options: [
      { id: 'same', label: '完全相同——滑轮只改变绳方向，不会影响动力学' },
      { id: 'slowerDiffT', label: '加速度降低，且重侧张力 T1 大于轻侧张力 T2' },
      { id: 'fasterSameT', label: '滑轮更重会拉得更快，但两侧张力仍相等' },
    ],
    correctId: 'slowerDiffT',
    explain: '绳-轮无打滑时滑轮必须以 α=a/R 转动，重力势能还要供给转动动能。等效惯量 I/R² 进入分母：a=(m1−m2)g/(m1+m2+I/R²)，所以加速度低于理想 Atwood。两侧张力差提供角加速：T1−T2=Ia/R²，因此 T1≠T2。',
  },
  flywheelBrake: {
    question: '若只把制动正压力 N（或摩擦系数 μ）加倍，飞轮角减速度和停止时间会怎样？',
    options: [
      { id: 'halfStop', label: 'α 加倍，tstop 约减半' },
      { id: 'same', label: '只要初速相同，停止时间不变' },
      { id: 'instant', label: '摩擦一增大就会立刻反向转动' },
    ],
    correctId: 'halfStop',
    explain: '库仑制动 τf=μNR，α=-τf/I；同一 I/ω0 下 α∝μN，tstop=I|ω0|/(μNR)∝1/(μN)。静摩擦边界只能把残余角动量钳到零，不能跨过零点反向驱动。',
  },
  torsionPendulum: {
    question: '若保持圆盘不变，只把扭簧刚度 κ 加倍，扭摆周期会怎样？',
    options: [
      { id: 'shorterSqrt2', label: '周期约变为 1/√2（变短）' },
      { id: 'double', label: '刚度加倍周期也加倍' },
      { id: 'same', label: '周期只由圆盘决定，不随 κ 改变' },
    ],
    correctId: 'shorterSqrt2',
    explain: '线性扭簧 τ=-κ(θ-θ0) 给转动方程 Iθ¨+κ(θ-θ0)=0，角频率 ω0=√(κ/I)。κ 加倍使 ω0×√2、周期 T=2π/ω0×1/√2；反之 I 加倍使周期约 ×√2。',
  },
  compoundPendulumLab: {
    question: '两根完全相同的均匀杆从同一小角释放，A 支点在端点 d=L/2、B 支点在距质心 d=L/4。哪个支点配置的周期更短？',
    options: [
      { id: 'endShorter', label: '端点支点 A 更短——离支点越远必然越快' },
      { id: 'quarterShorter', label: 'd=L/4 的 B 更短——I_p/(mgd) 更小' },
      { id: 'same', label: '同杆同质量所以周期相同' },
    ],
    correctId: 'quarterShorter',
    explain: '复摆不是质点单摆：T=2π√(I_p/(mgd)) 且 I_p=I_c+md²。均匀杆 d=L/2 时等效摆长 2L/3，d=L/4 时等效摆长 7L/12，因此本对照中 d=L/4 的 B 周期更短；质量可约去但质量分布和支点位置不可忽略。',
  },
  rollRace: {
    question: '质量与半径相同的实心球和实心圆柱在同一斜坡顶部同时静止释放纯滚动，谁先到底端？',
    options: [
      { id: 'sphere', label: '实心球先到达底端' },
      { id: 'cyl', label: '实心圆柱更稳，先到达' },
      { id: 'same', label: '质量半径相同，一定同时到底' },
    ],
    correctId: 'sphere',
    explain: '纯滚动加速度 a = gsinθ / (1 + I/mr²)。实心球转动惯量系数 2/5 < 实心圆柱 1/2，因此分配到平动动能的比例更高、沿坡加速度更大。',
  },
  newtonCradle: {
    question: '只将最左侧 1 颗等质量钢球拉起释放撞击其余静止 4 球，碰撞瞬间右侧会弹出几颗球？',
    options: [
      { id: 'all', label: '其余 4 颗一起缓慢向前摆起' },
      { id: 'one', label: '仅最右端 1 颗以同等高度弹出' },
      { id: 'two', label: '中间停 3 颗，右边弹出 2 颗' },
    ],
    correctId: 'one',
    explain: '恢复系数 e≈1 时动量守恒与机械能守恒同时成立；等质量正碰唯一解就是「完全交换速度」，只有最末端 1 颗球获得全部速度摆出。',
  },
  rangeAngles: {
    question: '相同初速率下，以 30°、45°、60° 三个仰角同时斜抛，哪两发炮弹的水平射程几乎相同？',
    options: [
      { id: '30_45', label: '30° 与 45°' },
      { id: '45_60', label: '45° 与 60°' },
      { id: '30_60', label: '30° 与 60°（45° 射程最远）' },
    ],
    correctId: '30_60',
    explain: '由射程公式 R = v₀²sin(2θ)/g，互余角 30° 与 60° 满足 sin60° = sin120°，因此落点几乎重合；45° 时 sin90° = 1 独占最远射程。',
  },
  bounceCompare: {
    question: '恢复系数 e=0.9 与 e=0.5 的两个弹性球同高自由落下，第一次触地后的回弹高度之比约为？',
    options: [
      { id: 'e1', label: '约 1.8 倍（0.9 / 0.5）' },
      { id: 'e2', label: '约 3.24 倍（0.9² / 0.5²）' },
      { id: 'same', label: '材质不同但高度差不多' },
    ],
    correctId: 'e2',
    explain: '触地后上抛初速按 e 比例缩放（v′ = ev），再由 h₁ = v′²/(2g) 平方关系得到回弹高度比 (e₁/e₂)² = 3.24。',
  },
  pendulum: {
    question: '小角度下若仅把单摆摆球的质量增大为 2 倍（摆长不变），单摆的周期 T 会如何变化？',
    options: [
      { id: 'longer', label: '变长，更重摆得更慢' },
      { id: 'shorter', label: '变短，重力变大拉得更快' },
      { id: 'same', label: '周期基本不变' },
    ],
    correctId: 'same',
    explain: '由 T = 2π√(L/g)，回复力随质量成正比增大，惯性质量也同比例增大，两者恰好抵消，因此单摆周期与摆球质量无关。',
  },
  springVert: {
    question: '竖直弹簧在“自然原长”位置由静止释放挂重物，下落过程中重物在哪一瞬间速度达到最大？',
    options: [
      { id: 'nat', label: '经过自然原长处速度最大' },
      { id: 'eq', label: '在弹力等于重力的新平衡位（kx = mg）' },
      { id: 'bot', label: '伸长到最低点时速度最大' },
    ],
    correctId: 'eq',
    explain: '到达新平衡位前重力大于弹力，物体仍在加速；恰好经过 kx = mg 处合力为零、速度达最大值，随后弹力反超重力开始减速至最低点。',
  },
  curvedRace: {
    question: '沿直线斜坡与下凹曲面滑道同高静止滑下（忽略摩擦），谁先到达底端、末速率如何？',
    options: [
      { id: 'curveFirst', label: '曲面先到，两者末速率相等' },
      { id: 'lineFirst', label: '直坡距离最短先到，且末速率更快' },
      { id: 'same', label: '落差相同，所以耗时完全相同' },
    ],
    correctId: 'curveFirst',
    explain: '机械能守恒决定相同落差末速率一定相等；但凹曲面初段坡度更陡，球提前获得更大速度，整体平均速率高于直坡，故提前到达。',
  },
  vertCircle: {
    question: '用轻绳拉小球做完整竖直圆周运动（绳长为 L），小球能越过最高点而不松弛的最小顶峰速度是？',
    options: [
      { id: 'zero', label: 'v = 0（刚好到达最高点即可）' },
      { id: 'sqrtgl', label: 'v = √(gL)（重力恰好提供向心力）' },
      { id: 'sqrt5gl', label: 'v = √(5gL)（最低点速度照搬过来）' },
    ],
    correctId: 'sqrtgl',
    explain: '轻绳只能拉不能撑，最高点临界条件是绳张力 T = 0，此时仅靠重力提供全部向心力 mg = mv²/L → v顶min = √(gL)（对应最低点需 √(5gL)）。',
  },
  collLab: {
    question: '两泳道分别发生“完全弹性（e=1）”与“完全非弹性（e=0）”对撞，碰后系统总动量有何区别？',
    options: [
      { id: 'same', label: '总动量完全相同且均守恒，差在动能损耗' },
      { id: 'less', label: '非弹性粘在一起速度慢，动量损失一半' },
      { id: 'more', label: '弹性反弹更快，总动量翻倍' },
    ],
    correctId: 'same',
    explain: '光滑地面水平合外力为零，两种碰撞的总动量都在碰前碰后严格相等；e=0 时动能损失 50%，全部转为内能而非动量减少。',
  },
  bulletBlock: {
    question: '高速弹丸击中木块发生完全非弹性碰撞，碰撞前后几乎没有损失的物理量是？',
    options: [
      { id: 'ke', label: '系统总机械能几乎守恒' },
      { id: 'p', label: '系统总动量严格守恒' },
      { id: 'v', label: '弹丸速率基本保持不变' },
    ],
    correctId: 'p',
    explain: '完全非弹性碰撞虽损失了约 95% 的动能，但水平方向外力为零，系统总动量严格守恒：m·v₀ = (m+M)·v′。',
  },
  blockOnBlock: {
    question: '滑板在光滑地面上向右滑行、顶部轻放一静止木块（叠面有摩擦），系统最终将怎样运动？',
    options: [
      { id: 'stop', label: '因摩擦消耗最终一起停在原地' },
      { id: 'sameV', label: '相对静止后共速向右匀速前进' },
      { id: 'sep', label: '木块反向向左弹出' },
    ],
    correctId: 'sameV',
    explain: '地面光滑使水平总动量守恒，叠面摩擦力只改变两物各自的加速度，直到两者共速 v′ = m板v₀/(m板+m块) 后一起匀速前进。',
  },
  frictionLock: {
    question: '斜坡倾角 θ=26.57°（tanθ=0.50）而有效摩擦系数 μ=0.50，物块放在坡面上的力学关系是？',
    options: [
      { id: 'lock', label: '处于摩擦自锁临界（下滑分力 ≈ 最大静摩擦）' },
      { id: 'fly', label: '必定高速冲下斜坡' },
      { id: 'up', label: '摩擦力将把物块推向坡顶' },
    ],
    correctId: 'lock',
    explain: '沿坡向下的重力分力 mgsinθ 与斜面支持力上的摩擦阻力 μmgcosθ 恰好在 tanθ = μ 时相等，进入自锁临界状态。',
  },
  weightless: {
    question: '抛体离开手在空中自由斜抛飞行的整段过程中，附着在它身上的力传感器读数（视重）为？',
    options: [
      { id: 'mg', label: '始终等于重力 mg' },
      { id: 'zero', label: '接近 0 N（全程完全失重）' },
      { id: 'top0', label: '只有最高点为 0，其余时刻大于 0' },
    ],
    correctId: 'zero',
    explain: '空中飞行时除重力外无任何支持或接触作用力，加速度恒为 a = g，因此接触合力（即视重传感器读数）全程为零，落地后才跳回 mg。',
  },
  atwood: {
    question: '跨过定滑轮的两球质量不等并加速运动时，轻绳对较重一侧球体的拉力 T 满足什么关系？',
    options: [
      { id: 'eq', label: 'T 永远等于较重球重力 m₁g' },
      { id: 'less', label: 'm₂g < T < m₁g（严格小于重球重力）' },
      { id: 'more', label: 'T > m₁g，才能把重球拉住' },
    ],
    correctId: 'less',
    explain: '重球向下加速，说明合力向下：m₁g − T = m₁a > 0 → T < m₁g；轻球向上加速，T − m₂g = m₂a > 0 → T > m₂g。',
  },
  rollingInertiaRace: {
    question: '同质量同半径的薄圆环、实心圆盘、空心球、实心球在同一粗糙斜面从静止纯滚动，谁最先到达坡底？',
    options: [
      { id: 'sphere', label: '实心球最快，薄圆环最慢' },
      { id: 'hoop', label: '薄圆环最快，因为同样势能下半径最大' },
      { id: 'same', label: '质量半径相同，所以全部同时到达' },
    ],
    correctId: 'sphere',
    explain: '纯滚动 a=g·sinθ/(1+β)，β=I/(mR²)。实心球 β=2/5 最小、圆盘 β=1/2、空心球 β=2/3、薄圆环 β=1 最大；β 越小分给转动的能量越少，平动加速越快。共同质量与半径在理想时间比中相消。',
  },
  turntableDrop: {
    question: '零角速度的小物块落到正在转动的转盘偏心位置并随盘近共同旋转后，转盘角速度会？',
    options: [
      { id: 'down', label: '变慢——部分角动量转移给落物，总 I 增大' },
      { id: 'same', label: '不变——轴承竖直且光滑，外力矩为零所以 ω 不变' },
      { id: 'up', label: '变快——摩擦会给转盘额外驱动力' },
    ],
    correctId: 'down',
    explain: '系统对竖直轴外力矩近似为零，守恒的是总角动量 L=Iω 而不是角速度本身。落物从零角动量被摩擦带到共同旋转，分走轨道角动量 m·rf²ωf 与少量自转角动量，因此转盘自身 ω 下降。',
  },
  spin: {
    question: '无外力矩转台转动过程中，径向滑槽内的滑块向外缘滑动时，转台转速（角速度 ω）会？',
    options: [
      { id: 'up', label: '变快——外滑提供额外向心力' },
      { id: 'down', label: '变慢——转动惯量 I 增大使 ω 减小' },
      { id: 'same', label: '轴承光滑所以角速度始终不变' },
    ],
    correctId: 'down',
    explain: '系统对转轴外力矩为零，总角动量 L = Iω 守恒；质量外移使总转动惯量 I 明显增大，因而角速度 ω 成比例下降（类似花样滑冰张臂减速）。',
  },
};
POE_BY_PRESET.atwoodHeavy = POE_BY_PRESET.atwood;

const POE_BY_FAMILY = {
  projectileToSlope: {
    question: '抛体离斜面最远时，速度指向哪里？',
    options: [{id:'parallel',label:'平行于斜面'}, {id:'horizontal',label:'沿水平方向'}, {id:'normal',label:'垂直于斜面'}],
    correctId: 'parallel', explain: '离坡距离达到最大值时，垂直于坡面的速度分量为零。',
  },
  slidingPair: {
    question: '要计算板与块相对滑动产生的热量，滑动摩擦力应乘哪个距离？',
    options: [{id:'block',label:'物块对地路程'}, {id:'relative',label:'物块相对木板的滑动路程'}, {id:'plank',label:'木板对地路程'}],
    correctId:'relative', explain:'把一对摩擦力所做的功相加，得到水平动能的变化，大小为 f 乘相对滑动路程。',
  },
  'electromagnetic/massSpectrometer': {
    question: '同位素电荷相同但质量不同，经同一速度选择器进入同一纯磁场后，屏上半径/落点间距主要由什么决定？',
    options: [
      { id: 'mass', label: '质量：r=mv/(qB)，质量越大半径越大' },
      { id: 'chargeOnly', label: '只由电荷决定；电荷相同就无解分不开' },
      { id: 'random', label: '由进入磁场后的随机碰撞决定' },
    ],
    correctId: 'mass',
    explain: '速度选择区把入射速率筛成同一个 v=E/B；分析区磁场不做功，qvB=mv²/r。q、v、B 相同时 r 与 m 成正比，所以屏上落点间距可直接反推质量比。',
  },
  flywheelBrake: {
    question: '若把飞轮绕轴转动惯量 I 加倍、制动 μ/N/R 与初始角速度不变，制动过程会怎样？',
    options: [
      { id: 'slowerLonger', label: 'α 减半，tstop 加倍，θstop 也加倍' },
      { id: 'same', label: '制动力矩相同所以停止时间不变' },
      { id: 'reverse', label: '惯量更大，停下后更容易反向旋转' },
    ],
    correctId: 'slowerLonger',
    explain: 'τf=μNR 不变时 α=-τf/I，tstop=I|ω0|/(μNR)、θstop=Iω0²/(2μNR) 都随 I 线性增大。反向初速只改变符号，停后静摩擦 clamp 不得反向驱动。',
  },
  torsionPendulum: {
    question: '若把绕竖直轴的转动惯量 I 加倍、扭簧不变，周期会如何变化？',
    options: [
      { id: 'sqrt2longer', label: '约变长为 √2 倍' },
      { id: 'half', label: '惯量大更难转，周期必减半' },
      { id: 'same', label: '只要 κ 不变周期不变' },
    ],
    correctId: 'sqrt2longer',
    explain: 'T=2π√(I/κ)：κ 不变时 T∝√I。扭簧刚度加倍则相反，T 约缩为 1/√2。',
  },
  leverTorque: {
    question: '若把杠杆支点移到系统质心正下方，静止释放后净重力矩会怎样？',
    options: [
      { id: 'zero', label: '净力矩为零，保持近平衡' },
      { id: 'spin', label: '一定越转越快，因为铰链释放' },
      { id: 'random', label: '方向随机，与质量分布无关' },
    ],
    correctId: 'zero',
    explain: '重力可等效作用于各刚体质心；当支点通过系统质心时，Σr×(mg) 的 z 分量相消。若支点不在质心下方，净力矩非零并按 α=τ/I 产生角加速度。',
  },
  complexChain: {
    question: '若把小球在斜坡凹槽的释放高度降到 0.9m（低于 2.5R = 1.15m），它进入竖直圆环后会怎样？',
    options: [
      { id: 'pass', label: '仍能紧贴凹槽完整绕过圆环最高点' },
      { id: 'detach', label: '在到达最高点前支持力归零，从凹槽内侧脱轨下落' },
      { id: 'stop', label: '在圆环最低点直接停住不动' },
    ],
    correctId: 'detach',
    explain: '开放式 U 型凹槽只能提供指向环心的单侧法向支持力；当释放落差 Δh < 2.5R 时，球在到顶前就满足 N = 0，因此会真实脱轨向环内抛落。',
  },
  track: {
    question: '小球从静止沿光滑 U 型凹槽下滑进入半径为 R 的竖直圆环，要顺利过顶且不脱轨，释放高度 h 至少需要？',
    options: [
      { id: '2r', label: 'h = 2R（与环顶等高即可）' },
      { id: '25r', label: 'h ≥ 2.5R（环顶须保留临界速度 √(gR)）' },
      { id: 'r', label: 'h = R（与环心等高即可）' },
    ],
    correctId: '25r',
    explain: '环顶不脱离要求 mg ≤ mv²/R，故最高点动能至少 ½mgR；加上 2mgR 的势能差，光滑滑行至少需要 mgh ≥ 2.5mgR。',
  },
  projectile: {
    question: '物体抛出后，在最高点瞬间的速度是否等于零？',
    options: [
      { id: 'zero', label: '等于零，停在最高点才开始下落' },
      { id: 'vx', label: '不为零，仍保持原有水平分速度 vx' },
      { id: 'vy', label: '只剩竖直速度，水平速度已消失' },
    ],
    correctId: 'vx',
    explain: '斜抛只在竖直方向受重力（故最高点 vy = 0），水平方向不受外力始终保持匀速 vx，因此最高点合速率等于 vx。',
  },
  momentum: {
    question: '光滑平面上发生碰撞瞬间，如果恢复系数 e < 1，下列哪种描述正确？',
    options: [
      { id: 'both', label: '动量和机械能同时完全守恒' },
      { id: 'pOnly', label: '总动量守恒，但总动能有耗散减少' },
      { id: 'neither', label: '动量与动能都减少' },
    ],
    correctId: 'pOnly',
    explain: '水平合外力为零故碰撞前后总动量严格守恒；当 e < 1 时部分机械能转化为形变内能，系统总动能必定减少。',
  },
  springCradle: {
    question:'端球被撞后，怎样用这套装置核对弹簧的局部响应？',
    options:[
      {id:'local',label:'读取同一帧的弹簧形变与弹力'},
      {id:'period',label:'把所有摆球当成同一个简谐振子'},
      {id:'total',label:'把弹簧力当成端球所受的全部力'},
    ],
    correctId:'local',
    explain:'由当前真实弹簧长度减去原长得到 ΔL，再用 k|ΔL| 比较弹力；悬绳、重力、阻尼与碰撞不包含在这项读数。'
  },
  spring: {
    question: '弹簧振子来回振动过程中，物体速率最大点对应哪个状态？',
    options: [
      { id: 'ext', label: '弹簧伸长到最长瞬间' },
      { id: 'eq', label: '经过平衡位置（合力为零处）' },
      { id: 'comp', label: '弹簧压缩到最短瞬间' },
    ],
    correctId: 'eq',
    explain: '两端折返点弹性势能最大、动能为零；经过合力为零的平衡位置时，弹性势能充分释放转化，物体动能与速率同步达到峰值。',
  },
};

function massSpectrometerNoDetectorInquiry(doc) {
  const layout = findMassSpectrometerLayout(doc, { enabledOnly: false });
  if (!layout || (layout.activeDetectors || []).length) return null;
  return {
    id: 'massSpectrometerNoDetector',
    question: '探测屏缺失或被关闭时，关于无屏质谱运动哪一项说法正确？',
    options: [
      { id: 'bounded', label: '仍可比较理论半径，但不能宣称已有探测验证' },
      { id: 'sameEvidence', label: '没有探测屏也能得到同等实验证据' },
      { id: 'massFree', label: '失去探测屏后质量就不再影响运动' },
    ],
    correctId: 'bounded',
    explain: 'qvB=mv²/r 的理论半径排序仍可用于边界说明；但没有启用的探测屏，就没有命中账可验证质量分辨，解释必须 unsupported 或负向收官。',
  };
}

// POE 前置条件闸门。presetId 只是出题上下文，绝不能越过当前 doc 的结构事实：
// 删除斜面/探测屏/场/靶板后，canonical 问句必须立即失效；数值参数编辑不影响结构，
// 而 undo 恢复完整结构后同一闸门会重新放行。严格电磁切片复用解释器同一套 layout issues，
// 不把“还有一个大概像的实体”当成可提问证据。
function _validLayout(assessFn, doc, opts) {
  const a = assessFn(doc, opts || {});
  return !!(a && a.layout && Array.isArray(a.issues) && a.issues.length === 0);
}
function _ents(doc) { return (doc?.entities || []).filter((e) => e && e.visible !== false); }
function _dyn(doc) { return _ents(doc).filter((e) => e.physics?.body === 'dynamic'); }
function _type(doc, t) { return _ents(doc).filter((e) => e.type === t); }
function _charged(doc) {
  return _dyn(doc).filter((e) => Number.isFinite(Number(e.physics?.charge?.q)) && Math.abs(Number(e.physics.charge.q)) > 0);
}
function _hasChargedEB(doc) {
  const es = _type(doc, 'field');
  return es.some((f) => f.params?.field === 'electric' && f.params?.enabled !== false)
    && es.some((f) => f.params?.field === 'magnetic' && f.params?.enabled !== false)
    && _charged(doc).length > 0;
}
function _rampPlusMover(doc, type = null) {
  const movers = _dyn(doc).filter((e) => !type || e.type === type);
  return movers.length > 0 && (_type(doc, 'ramp').length > 0 || _ents(doc).some((e) => e.type === 'box' && e.physics?.body === 'fixed'
    && Math.abs(e.transform?.rot?.[2] || 0) > 0.05 && Math.abs(Math.abs(e.transform?.rot?.[2] || 0) - Math.PI) > 0.05));
}
function _rollingRaceValid(doc) {
  const r = analyzeRollingInertiaRace(doc);
  return r.systems.length > 0 && r.invalid.length === 0;
}
const _n3 = (v) => Math.hypot(v?.[0] || 0, v?.[1] || 0, v?.[2] || 0);
const _d3 = (a, b) => (a?.[0] || 0) * (b?.[0] || 0) + (a?.[1] || 0) * (b?.[1] || 0) + (a?.[2] || 0) * (b?.[2] || 0);
const _c3 = (a, b) => [
  (a?.[1] || 0) * (b?.[2] || 0) - (a?.[2] || 0) * (b?.[1] || 0),
  (a?.[2] || 0) * (b?.[0] || 0) - (a?.[0] || 0) * (b?.[2] || 0),
  (a?.[0] || 0) * (b?.[1] || 0) - (a?.[1] || 0) * (b?.[0] || 0),
];
const _u3 = (v) => { const n = _n3(v); return n > 1e-12 ? v.map((x) => x / n) : null; };
// 质谱 POE 的正向语义与导演同一套门槛：不是“有三粒子+屏”就能问屏上落点。
// 束速/方向/正交场/几何入口任一失配，落点题对当前文档就是错误前提。
function _massSpecPositive(doc) {
  const l = findMassSpectrometerLayout(doc, { enabledOnly: false });
  if (!l || !l.massDiverse || l.particles.length < 2 || !(l.activeDetectors || []).length) return false;
  const Ev = l.electric?.params?.vector || [0, 0, 0], Bs = l.selectorB?.params?.vector || [0, 0, 0], Ba = l.analyzerB?.params?.vector || [0, 0, 0];
  const E = _n3(Ev), bs = _n3(Bs), ba = _n3(Ba);
  if (!(E > 0 && bs > 0 && ba > 0)) return false;
  if (l.electric?.params?.enabled === false || l.selectorB?.params?.enabled === false || l.analyzerB?.params?.enabled === false) return false;
  const vs = E / bs, vv = _c3(Ev, Bs).map((x) => x / (bs * bs)), vu = _u3(vv);
  const eu = _u3(Ev), su = _u3(Bs), au = _u3(Ba);
  if (!vu || !eu || !su || !au || Math.abs(_d3(eu, su)) >= 0.12) return false;
  const q0 = l.particles[0]?.physics?.charge?.q || 0;
  return l.particles.every((p) => {
    const lv = p.physics?.linvel || [0, 0, 0], sp = _n3(lv), beam = _u3(lv);
    if (!beam || Math.abs(sp - vs) / vs > 0.04 || _d3(beam, vu) <= 0.985 || Math.abs(_d3(beam, au)) >= 0.12) return false;
    if (Math.abs((p.physics?.charge?.q || 0) - q0) > Math.max(1e-12, Math.abs(q0) * 1e-6)) return false;
    const pos = p.transform?.pos || [0, 0, 0];
    const sb = fieldBox(l.selectorB), ab = fieldBox(l.analyzerB);
    const sd = lineBoxEntryDistance(pos, beam, sb.center, sb.half), ad = lineBoxEntryDistance(pos, beam, ab.center, ab.half);
    return sd != null && ad != null && ad >= sd - 1e-9;
  });
}
function _velocitySelectorPositive(doc) {
  if (!_hasChargedEB(doc)) return false;
  const fs = _type(doc, 'field');
  const ef = fs.find((f) => f.params?.field === 'electric' && f.params?.enabled !== false);
  const bf = fs.find((f) => f.params?.field === 'magnetic' && f.params?.enabled !== false);
  if (!ef || !bf || !_type(doc, 'detector').some((x) => x.params?.enabled !== false)) return false;
  const E = _n3(ef.params.vector), B = _n3(bf.params.vector);
  if (!(E > 0 && B > 0)) return false;
  const need = E / B;
  return _charged(doc).some((p) => Math.abs(_n3(p.physics?.linvel) - need) / need <= 0.04);
}
const POE_PRECONDITIONS = {
  capacitorDeflectionLab: (d) => {
    if (!_validLayout(assessCapacitorLayout, d)) return false;
    const th = capacitorTheory(assessCapacitorLayout(d).layout);
    return !!th && Math.abs(th.electricField) > 1e-12;
  },
  rutherfordScatteringLab: (d) => {
    if (!_validLayout(assessRutherfordLayout, d)) return false;
    const th = rutherfordTheory(assessRutherfordLayout(d).layout);
    return !!(th && th.repulsive && th.impactParameter > 1e-6 && th.vInfinity > 1e-9);
  },
  particleCollisionLab: (d) => {
    if (!_validLayout(assessParticleCollisionLayout, d)) return false;
    const l = assessParticleCollisionLayout(d).layout;
    return l.targetBody === 'fixed';
  },
  magneticMirrorLab: (d) => {
    if (!_validLayout(assessMagneticMirrorLayout, d)) return false;
    const l = assessMagneticMirrorLayout(d).layout;
    const th = magneticMirrorTheory(l);
    return !!(th && th.trappedPredicted && Number.isFinite(th.Bmirror));
  },
  helicalMotionLab: (d) => {
    if (!_validLayout(assessHelicalLayout, d, { enabledOnly: true })) return false;
    const l = assessHelicalLayout(d, { enabledOnly: true }).layout;
    return Math.abs(l.vParallel) > 1e-6 && Math.abs(l.vPerp) > 1e-6;
  },
  cyclotron: (d) => _validLayout(assessCyclotronLayout, d),
  massSpectrometer: (d) => _massSpecPositive(d),
  exbDriftLab: (d) => _validLayout(assessExbDriftLayout, d),
  velocitySelector: (d) => sceneFamily(null, d) === 'electromagnetic/velocitySelector' && _velocitySelectorPositive(d),
  incline: (d) => sceneFamily(null, d) === 'incline' && _rampPlusMover(d),
  frictionLock: (d) => sceneFamily(null, d) === 'incline' && _rampPlusMover(d, 'box'),
  galileoDrop: (d) => {
    const s = _dyn(d).filter((e) => e.type === 'sphere');
    return s.length >= 2 && s.some((e) => Math.hypot(e.physics?.linvel?.[0] || 0, e.physics?.linvel?.[2] || 0) > 0.1)
      && s.some((e) => Math.hypot(e.physics?.linvel?.[0] || 0, e.physics?.linvel?.[2] || 0) <= 0.1);
  },
  leverTorqueLab: (d) => findLeverTorqueAssemblies(d).assemblies.length >= 2,
  gyroscopePrecession: (d) => analyzeGyroscope(d).systems.length > 0,
  massivePulleyAtwood: (d) => findMassivePulleyAtwood(d).systems.length > 0,
  flywheelBrake: (d) => analyzeFlywheelBrake(d).systems.length > 0,
  torsionPendulum: (d) => analyzeTorsionPendulum(d).systems.length > 0,
  compoundPendulumLab: (d) => findCompoundPendulums(d).pendulums.length >= 2,
  rollRace: (d) => _rollingRaceValid(d),
  rollingInertiaRace: (d) => _rollingRaceValid(d) && _dyn(d).filter((e) => e.params?.rollingRace === true).length >= 4,
  newtonCradle: (d) => _type(d, 'rope').length >= 3 && _dyn(d).filter((e) => e.type === 'sphere').length >= 4,
  rangeAngles: (d) => _dyn(d).filter((e) => e.type === 'sphere'
    && Math.hypot(e.physics?.linvel?.[0] || 0, e.physics?.linvel?.[2] || 0) > 0.1
    && Math.abs(e.physics?.linvel?.[1] || 0) > 0.1).length >= 3,
  bounceCompare: (d) => new Set(_dyn(d).filter((e) => e.type === 'sphere').map((e) => +(e.physics?.restitution ?? -1).toFixed(6))).size >= 2,
  pendulum: (d) => _type(d, 'rope').length > 0 && _dyn(d).some((e) => e.type === 'sphere'),
  springVert: (d) => _type(d, 'spring').length > 0 && _dyn(d).length > 0,
  curvedRace: (d) => _type(d, 'ramp').length > 0 && _type(d, 'curvedRamp').length > 0 && _dyn(d).filter((e) => e.type === 'sphere').length >= 2,
  vertCircle: (d) => _type(d, 'rope').length >= 2 && _dyn(d).filter((e) => e.type === 'sphere').length >= 2,
  collLab: (d) => _dyn(d).filter((e) => e.type === 'sphere').length >= 4,
  bulletBlock: (d) => _dyn(d).some((e) => e.type === 'sphere') && _dyn(d).some((e) => e.type === 'box'),
  blockOnBlock: (d) => _dyn(d).filter((e) => e.type === 'box').length >= 2,
  weightless: (d) => _dyn(d).some((e) => e.type === 'sphere') && _type(d, 'forceSensor').length > 0,
  atwood: (d) => _type(d, 'pulley').length > 0 && _dyn(d).filter((e) => e.physics?.onPulley).length === 2,
  turntableDrop: (d) => _ents(d).some((e) => e.params?.turntableDrop === 'table') && _ents(d).some((e) => e.params?.turntableDrop === 'object'),
  spin: (d) => _dyn(d).some((e) => e.type === 'cylinder' && Math.abs(e.physics?.angvel?.[1] || 0) > 0.01)
    && _dyn(d).some((e) => e.type === 'box') && _ents(d).some((e) => (e.joints || []).some((j) => j.type === 'prismatic')),
};
POE_PRECONDITIONS.atwoodHeavy = POE_PRECONDITIONS.atwood;
POE_PRECONDITIONS['electromagnetic/massSpectrometer'] = POE_PRECONDITIONS.massSpectrometer;

function poeStructurallyAllowed(id, doc) {
  if(id==='spring'||id==='springSHM'||id==='springVert')return !!idealSpringOscillator(doc);
  const gate = id ? POE_PRECONDITIONS[id] : null;
  // POE_BY_FAMILY 的 key 本身就是 sceneFamily 的结构性分类结果；无更细闸门时，
  // 该分类即是前置条件。presetId 直连题必须显式有闸门，不能靠字符串信任。
  return gate ? !!gate(doc) : true;
}

export function presetInquiryQuestion(presetId, doc, plan = null) {
  const intent = sceneFamily(plan, doc);
  if (intent === 'projectileToSlope' || intent === 'slidingPair') {
    const valid = intent === 'projectileToSlope'
      ? doc.entities.some(e => e.params?.landingSurface) && doc.entities.some(e => e.params?.slopeFlight)
      : doc.entities.filter(e => e.physics?.slidingPair).length === 2;
    return valid ? { id: intent, ...POE_BY_FAMILY[intent] } : null;
  }
  const noDet = massSpectrometerNoDetectorInquiry(doc);
  if (noDet) return noDet;
  if (presetId && POE_BY_PRESET[presetId] && poeStructurallyAllowed(presetId, doc)) {
    return { id: presetId, ...POE_BY_PRESET[presetId] };
  }
  const fam = sceneFamily(null, doc);
  if (fam && POE_BY_PRESET[fam] && poeStructurallyAllowed(fam, doc)) return { id: fam, ...POE_BY_PRESET[fam] };
  if (fam && POE_BY_FAMILY[fam] && poeStructurallyAllowed(fam, doc)) return { id: fam, ...POE_BY_FAMILY[fam] };
  return null;
}

// 数学公式 Token/AST 实现在 ./math-notation.js；本文件顶部保留兼容 re-export。

// ---------- A2c 语音旁白已移除（用户产品决策 2026-11-14：合成语音 AI 腔破坏学习欲望） ----------

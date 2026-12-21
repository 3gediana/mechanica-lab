/* Self-contained classroom smoke test: no browser, ports, provider or sibling tree. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {spawnSync} from 'node:child_process';
import { registerHooks } from 'node:module';

const local = path => new URL('../' + path, import.meta.url).href;
const three = local('vendor/three/three.module.js');
const prefix = 'three/addons/';
registerHooks({resolve(specifier, context, resolveNext) {
  if (specifier === 'three') return resolveNext(three, context);
  if (specifier.startsWith(prefix)) {
    return resolveNext(local('vendor/three/addons/' + specifier.slice(prefix.length)), context);
  }
  return resolveNext(specifier, context);
}});
const coeffCheck = spawnSync('python3', ['-B', '-c', String.raw`import sys
from copy import deepcopy
sys.path.insert(0, 'tools')
from explicit_text_contract import validate_explicit_text_plan
base = {'entities': [{'type': 'sphere'}, {'type': 'sphere'}]}
tests = [
    ('恢复系数 -0.5。', 'reject'), ('恢复系数 −.5。', 'reject'), ('e=10。', 'reject'),
    ('恢复系数 .5。', .5), ('e=.5。', .5), ('Ｅ＝０．５。', .5), ('e=0。', 0),
    ('弹性系数为 0.75。', .75), ('coefficient of restitution is 0.25.', .25),
    ('恢复系数取 0.4 或 0.6。', None), ('不取恢复系数 e=0.5。', None),
    ('恢复系数 e=1/2。', None), ('e=0.5，或 e=.6。', None),
]
for source, expected in tests:
    plan = deepcopy(base)
    try:
        validate_explicit_text_plan('光滑水平面上两球正碰；' + source, plan)
    except ValueError:
        assert expected == 'reject', source
    else:
        assert expected != 'reject', source
        assert [e.get('given', {}).get('restitution') for e in plan['entities']] == [expected, expected], source
plan = deepcopy(base)
plan['entities'][0]['given'] = {'restitution': .7}
try:
    validate_explicit_text_plan('光滑水平面上两球正碰，e=0.5。', plan)
except ValueError:
    assert plan['entities'][0]['given']['restitution'] == .7 and 'given' not in plan['entities'][1]
else:
    raise AssertionError('divergence from specified coefficient accepted')
print('PASS exact restitution source contract: 14 cases')`], {cwd:new URL('../', import.meta.url),encoding:'utf8'});
assert.equal(coeffCheck.status,0,coeffCheck.error?.message || coeffCheck.stderr);
console.log(coeffCheck.stdout.trim());
// Width/height ratio remains 8%; adding real 3D outline coordinates must not
// turn a point, a tiny subject, or an out-of-depth mesh into a green result.
const {auditVisualSubject,auditVisualNdc,givenFidelityRows}=await import(local('src/engine/agent-verify.js'));
const subject=(pts)=>[{id:'cube',name:'木块',pts}];
assert.equal(auditVisualSubject({tracks:subject([[0,0],[0,0]])})[0].sev,'error');
assert.equal(auditVisualSubject({tracks:subject([[-.03,-.03,.75],[.03,.03,.8]])})[0].sev,'error');
assert.equal(auditVisualSubject({tracks:subject([[-.09,-.11,.75],[.09,.11,.8]])})[0].sev,'ok');
assert.equal(auditVisualNdc({tracks:subject([[-.09,-.11,.75],[.09,.11,.8]])})[0].sev,'ok');
assert.equal(auditVisualNdc({tracks:subject([[0,0,1.04]])})[0].sev,'error');
assert.equal(auditVisualNdc({tracks:subject([[0,0,-1.04]])})[0].sev,'error');
assert.equal(auditVisualNdc({tracks:subject([[0,0],[1.4,0]])})[0].sev,'error');
console.log('PASS screen gate: same 8% threshold, geometry extent, clipping, and legacy 2D trajectories');
const T = await import(three);
const R = (await import(local('vendor/rapier/rapier.mjs'))).default;
const {clipIdealBeamPath}=await import(local('src/engine/runtime.js'));
{
  const h=[.20,.11,.495];
  for(const [p,q,expected] of [
    [[-.25,0,0],[.25,0,0],[.1,.9]],
    [[.25,0,0],[-.25,0,0],[.1,.9]],
    [[-.4,0,0],[-.3,0,0],null],
    [[-.25,0,1.10],[.25,0,1.10],null],
    [[-.25,.11,0],[.25,.11,0],null],
    [[-.5,0,0],[-.2,0,0],null],
    [[0,0,0],[0,0,0],[0,1]],
    [[0,.22,0],[0,0,0],[.5,1]],
  ]){
    const f=clipIdealBeamPath(p,q,h);
    if(!expected)assert.equal(f,null);else assert(f&&f.every((x,i)=>Math.abs(x-expected[i])<1e-10));
  }
  // A whole 2 cm cuboid crosses in one 120 Hz step at 4 m/s, even
  // though neither endpoint is blocked. Check the actual .005-second interval,
  // not just that the unblocked endpoint states differ.
  const h5=[.010,.110,.495], dt=1/120;
  const a=[-.020,0,0], b=[a[0]+4*dt,0,0];
  assert(a[0]<-h5[0]&&b[0]>h5[0]);
  const short=clipIdealBeamPath(a,b,h5);
  assert(short&&short[0]>0&&short[1]<1);
  assert(Math.abs((short[1]-short[0])*dt-.005)<1e-10);
  assert.equal(clipIdealBeamPath([a[0],0,1.10],[b[0],0,1.10],h5),null);
  console.log('PASS ideal beam sweep: tangent, outside aperture, stationary, side, reverse and complete 5 ms inside one step');
}

const { createEmptyDoc, addEntity } = await import(local('src/engine/scene-doc.js'));
const registry = await import(local('src/engine/registry.js'));
const { normalizeParse, planToOverrides } = await import(local('src/engine/parse-schema.js'));
const {classCartImpactReview,linearDragInitialConditionConflict,rodPendulumSourceConflict,patchIntegrityIssues,pulleySourceConflict,cradleSpringReview,linearDragPairSourceConflict,pressurePairSourceConflict,pressurePairBindingReview}=await import(local('src/engine/plan-integrity.js'));
const drag={g:9.8,p:[0,80,0],v:[0,-40,0]};
const source='m=2.0 kg，b=0.625 kg/s，g=9.8 m/s²，初始高度 80 m。';
const rest={...drag,v:[0,0,0]};
const dragCases=[
  [source+'向下抛出，初速度 40 m/s。',drag,null],
  [source+'以 40 m/s 的初速度竖直向下抛出。',drag,null],
  [source+'向下抛出，初速度 −40 m/s。',drag,null],
  [source+'向下抛出，初速度 −40 m/s。',{...drag,v:[0,-30,0]},/初速度/],
  [source+'从静止释放。',rest,null],
  [source+'从静止开始下落。',rest,null],
  [source+'从静止释放，再向下抛出。',drag,/本次试验/],
  [source+'从静止释放与向下抛出对照。本次试验：从静止释放。',rest,null],
  [source+'不用向下抛出，只从静止释放。',rest,null],
  [source+'向下抛出，初速度 40 m/s。',rest,/初速度/],
  [source+'向下抛出，初速度 40 m/s。',{...drag,v:[0,-30,0]},/初速度/],
  [source+'从静止释放。',drag,/初速度/],
  [source+'从静止释放。',{...rest,p:[0,60,0]},/初始高度/],
  [source+'从静止释放。',{...rest,g:10},/重力 g/],
];
for(const [text,plan,expected] of dragCases){
  const out=linearDragInitialConditionConflict(text,plan);
  if(expected)assert.match(out,expected,text);else assert.equal(out,null,text);
}
console.log('PASS AP24 linear-drag source initial conditions: '+dragCases.length+' cases');

const rodText='均匀杆长 30 cm，质量 300 g，绕杆端水平铰轴摆动，从与竖直向下成 30° 的位置静止释放。求最低点角速度。';
const rodPlan={entities:[{}, {given:{length:.3,mass:.3,angleDeg:30}}],physicalPendulum:{rod:1,pivotDistance:.15}};
const altered=(k,n)=>{const x=structuredClone(rodPlan);x.entities[1].given[k]=n;if(k==='length')x.physicalPendulum.pivotDistance=n/2;return x;};
const shift={...rodPlan,physicalPendulum:{rod:1,pivotDistance:.1}};
const rodChecks=[
 [rodText,rodPlan,null],
 [rodText.replace('30 cm','0.30 米').replace('300 g','0.30 千克'),rodPlan,null],
 [rodText.replace('与竖直向下成 30°','偏离竖直向下３０度'),rodPlan,null],
 [rodText,shift,/支点/],[rodText,altered('mass',.6),/质量/],[rodText,altered('length',.4),/杆长/],
 [rodText,altered('angleDeg',15),/释放角/],[rodText,{entities:[]},/转轴/],
 ['A uniform rod is hinged at one end. Length 30 cm, mass 300 g. Released at an angle of 30 degrees; find its speed at the lowest point.',shift,/支点/],
 ['物块在水平面上作直线运动',{},null],
 ['均匀杆绕质心的转轴转动。',shift,null],
 [rodText.replace('均匀杆','非均匀杆'),rodPlan,/不是孤立/],
 [rodText+'杆末端固定有小球。',{},null],
 [rodText+'杆末端固定有小球。',rodPlan,/不是孤立/],
];
for(const [s,p,expected] of rodChecks){const issue=rodPendulumSourceConflict(s,p);if(expected)assert.match(issue,expected);else assert.equal(issue,null);}
assert(patchIntegrityIssues(rodPlan,shift).some(x=>x.includes('physicalPendulum')));
console.log('PASS end-hinged rod: '+rodChecks.length+' source cases and automatic repair invariant');


const pulleyText='定滑轮质量 M = 2.0 kg，半径 R = 0.25 m，转动惯量 I = 0.5*M*R² = 0.0625 kg·m²。轻绳两端分别悬挂 m1=3 kg 与 m2=1 kg 的小球，由静止释放，g=9.8 m/s²。';
const pulleyPlan={kind:'atwood',gravity:9.8,entities:[
  {type:'pulley',given:{mass:2,radius:.25,position:[0,2.6,0]},params:{massivePulley:true,noSlip:true},physics:{inertia:{value:.0625}}},
  {type:'sphere',given:{mass:3}},{type:'sphere',given:{mass:1}}]};
const pVariants=[
 [pulleyText,pulleyPlan,null],
 ['一端固定，绳绕过动滑轮，另一端悬挂',pulleyPlan,/可动滑轮/],
 ['一物体沿桌面滑动，另一端悬挂',pulleyPlan,/桌面/],
 [pulleyText,{...pulleyPlan,entities:[]},/缺件/],
 ['双球正碰并发生粘连',{},null],
 ...[
  [p=>p.entities[1].given.mass=2,/左侧悬挂质量/],
  [p=>p.entities[2].given.mass=3,/右侧悬挂质量/],
  [p=>p.entities[0].given.radius=.3,/滑轮半径/],
  [p=>p.entities[0].physics.inertia.value=.1,/转动惯量/],
  [p=>p.entities[0].params.massivePulley=false,/转动惯量/],
  [p=>p.entities[0].params.noSlip=false,/打滑/],
  [p=>p.entities[2].given.position=[.25,2.5,0],/滑轮下缘/],
  [p=>p.entities[1].given.velocity=[0,1,0],/初速度/],
 ].map(([mut,reason])=>{const p=structuredClone(pulleyPlan);mut(p);return [pulleyText,p,reason];}),
];
for(const [s,p,expected] of pVariants){const issue=pulleySourceConflict(s,p);if(expected)assert.match(issue,expected);else assert.equal(issue,null);}
console.log('PASS fixed-axis pulley source contract: '+pVariants.length+' cases');


const qCradle='帮我搭建一个牛顿摆，最后一个球要接弹簧';
const cp={entities:[],attaches:[]};
for(let i=0;i<3;i++){
  cp.entities.push({type:'box',name:'吊点 '+i,given:{fixed:1,position:[i*.25,2,0]}});
  cp.entities.push({type:'sphere',name:'球 '+i,given:{mass:.3,position:[i*.25,1,0]}});
  cp.attaches.push({type:'rope',from:2*i,to:2*i+1,length:1});
}
cp.entities.push({type:'box',name:'独立架',given:{fixed:1,position:[1.2,1,0]}});
cp.attaches.push({type:'spring',from:5,to:6,restLength:.45,stiffness:18});
const cc=cradleSpringReview(qCradle,cp);assert.equal(cc.ball,'球 2');assert.match(cc.notice,/未指定/);
const lessonCradle='搭一个三球牛顿摆，最后一个球接一根弹簧，弹簧的另一端固定在独立支座。拉开第一球后从静止释放。';
const lessonReview=cradleSpringReview(lessonCradle,cp);
assert.equal(lessonReview.ball,'球 2');
assert.doesNotMatch(lessonReview.notice,/未指定/);
assert.match(cradleSpringReview('牛顿摆的弹簧接最后一个球或第一个球。',cp).issue,/还不明确/);
assert.match(cradleSpringReview('搭一个牛顿摆和弹簧。拉开第一球后从静止释放。',cp).issue,/另说弹簧/);
const wrongLessonCradle=structuredClone(cp);wrongLessonCradle.attaches.at(-1).from=1;
assert.match(cradleSpringReview(lessonCradle,wrongLessonCradle).issue,/指向了别的摆球/);
const firstCradle=structuredClone(cp);firstCradle.attaches.at(-1).from=1;
const fc=cradleSpringReview(qCradle.replace('最后一个','第一个')+'，另一端固定在独立支座。',firstCradle);
assert.equal(fc.ball,'球 0');assert.doesNotMatch(fc.notice,/未指定/);
assert.equal(cradleSpringReview('牛顿摆第一个球接弹簧；拉开最后一个球并释放。',firstCradle).ball,'球 0');
for(const [s,mut,rx] of [
  [qCradle,p=>p.attaches.at(-1).from=3,/最后一个球/],
  [qCradle,p=>p.attaches.at(-1).to=77,/固定支座/],
  [qCradle,p=>p.attaches.shift(),/绳数/],
  [qCradle,p=>p.attaches[0].length=.4,/绳长/],
  [qCradle,p=>p.entities[2].given.fixed=0,/固定吊点/],
  [qCradle+'，另一端悬空',p=>{},/悬空/],
  [qCradle.replace('牛顿摆','四球牛顿摆'),p=>{},/数量/],
  [qCradle+'或第一个球',p=>{},/不明确/],
  [qCradle,p=>p.attaches.at(-1).restLength=null,/原长/],
]){const p=structuredClone(cp);mut(p);assert.match(cradleSpringReview(s,p).issue,rx);}
assert.equal(cradleSpringReview('两球正碰后撞弹簧',cp),null);
console.log('PASS free cradle spring: 12 question/connection checks');
const cradleLayoutPlan = normalizeParse(cp).plan;
const unspecialized = planToOverrides(cradleLayoutPlan);
assert(unspecialized.some(o=>o.type==='ground'));
const suspended = planToOverrides({...cradleLayoutPlan,cradleSpring:cc});
assert.equal(suspended.length,cp.entities.length);
assert(suspended.every(o=>o.type!=='ground'));
console.log('PASS reviewed cradle does not auto-add a collision floor');


const questionDragPair='两个小球，各球质量 1 kg，释放高度 12 m，g=9.81 m/s²，静止同时下落。左球在真空无空气阻力；右球有线性空气阻力 F=-bv，b=1 kg/s；不要加地面。';
const rawDragPair={questionType:'双球下落阻力对照',gravity:9.81,linearDragPair:{schema:1,law:'linear',resisted:'right',bKgPerSec:1},
 entities:[
  {type:'sphere',given:{mass:1,position:[-1.55,12,0],velocity:[0,0,0]},name:'左'},
  {type:'sphere',given:{mass:1,position:[1.55,12,0],velocity:[0,0,0]},name:'右'}]};
const dragPairP=normalizeParse(rawDragPair).plan;
assert.equal(linearDragPairSourceConflict(questionDragPair,dragPairP),null);
assert.deepEqual(planToOverrides(dragPairP).map(o=>[o.type,o.physics.linDamping]),[['sphere',0],['sphere',1]]);
const flipped=structuredClone(rawDragPair);flipped.entities.reverse();
assert.deepEqual(planToOverrides(normalizeParse(flipped).plan).map(o=>[o.params.dragPairSide,o.physics.linDamping]),[['left',0],['right',1]]);
for(const mutate of [
 p=>p.entities.push({type:'ground',given:{length:10}}),
 p=>p.entities[0].physics={linDamping:1},
 p=>p.entities[0].given.position[1]=8,
 p=>p.entities[0].given.mass=2,
 p=>p.entities[0].given.velocity=[0,-1,0],
 p=>p.linearDragPair.bKgPerSec=-1,
 p=>p.linearDragPair.law='quadratic',
]){const p=structuredClone(rawDragPair);mutate(p);const n=normalizeParse(p).plan;assert(n.unsupportedAutoBuild);assert.deepEqual(planToOverrides(n),[]);}
assert.match(linearDragPairSourceConflict(questionDragPair,{...dragPairP,linearDragPair:{...dragPairP.linearDragPair,resisted:'left'}}),/错误的一侧/);
assert.match(linearDragPairSourceConflict(questionDragPair.replaceAll('左球','一个球').replaceAll('右球','另一个球'),dragPairP),/不能替你挑左右/);
assert.match(linearDragPairSourceConflict(questionDragPair.replace('b=1','b=1.5'),dragPairP),/系数/);
console.log('PASS dual drop contract: physical roles, wrong side/extra floor/2nd drag/height/mass/velocity/law/ambiguity');

const { Runtime, attachRegistry } = await import(local('src/engine/runtime.js'));
await R.init();

const matte = new T.MeshStandardMaterial();
const materials = new Proxy({}, { get: () => matte });

{
  const {explainRun}=await import(local('src/engine/explain.js'));
  function testFlight(height,hasPlate=true){
    const d=createEmptyDoc('水平抛小球'),plan={motion:'projectile',observations:[]};
    const add=(type,o)=>{const e=registry.createEntity(type,o);addEntity(d,e);return e;};
    const ball=add('sphere',{params:{radius:.1},transform:{pos:[1.2,height+.1,0]},
       physics:{body:'dynamic',mass:.3,linvel:[2.8,0,0],linDamping:0,gravityScale:1,friction:0,restitution:0}});
    const plate=add('ground',{params:{sx:3,sy:.08,sz:1.25},transform:{pos:[hasPlate?1.5:8,-.04,0]},
       physics:{body:'fixed',friction:0,restitution:0}});
    const rt=new Runtime(R,materials,new T.Scene());attachRegistry(rt,registry);
    try{
      rt.rebuild(d);rt.startRecording(ball.id,{horizontalLanding:true});
      const b=rt.binds.get(ball.id),g=rt.binds.get(plate.id);
      let witness=null;
      for(let i=0;i<62;i++){
        rt.stepOnce();
        if(witness)continue;
        let j=0;rt.world.contactPair(b.collider,g.collider,m=>{
          for(let k=0;k<m.numContacts();k++)j+=Math.max(0,m.contactImpulse(k));
        });
        if(j>1e-5)witness={t:rt.simT,x:b.collider.translation().x,j};
      }
      const data=rt.recording.projectileLanding, series=rt.stopRecording();
      const r=explainRun(plan,d,series,[],null,null,null,null,null,null,null,null,null,data);
      if(!hasPlate){assert(!witness&&!data.hit&&!r.supported&&/未测到/.test(r.reason));return;}
      assert(witness&&r.supported&&r.pass);
      assert.equal(r.measured.flightTime,witness.t);
      assert.equal(r.measured.landingX,witness.x);
      assert.equal(r.measured.impulse,witness.j);
      assert(Math.abs(r.measured.range-(witness.x-data.origin.x))<1e-8);
      assert(Math.abs(r.measured.releaseGap-height)<1e-7);
      const ideal=Math.sqrt(2*height/9.81);
      assert(Math.abs(r.sceneTheory.flightTime-ideal)<1e-7);
      return r.measured.range;
    }finally{rt.clear();}
  }
  const a=testFlight(.1),b=testFlight(.4);
  assert(Math.abs(b/a-2)<.12);
  testFlight(.1,false);
  console.log('PASS native horizontal-launch floor impulse, world X vs displacement, no false landing when plate is out of reach: '+a.toFixed(6)+' / '+b.toFixed(6)+' m');
}

{
  for (const fixedE of [0,.65,undefined]) {
    const raw={questionType:'水平轨面、固定支座和小车',gravity:9.81,entities:[
      {type:'ground',name:'水平轨面',given:{fixed:1,friction:0,length:6,width:.72,height:.12,position:[0,.06,0]}},
      {type:'box',name:'固定支座',given:{fixed:1,length:.16,width:.28,height:.22,position:[0,.23,0],
        ...(fixedE==null?{}:{restitution:fixedE})}},
      {type:'box',name:'箱形小车',given:{fixed:0,mass:1,restitution:.32,position:[.62,.23,0]}}
    ]};
    const plan=normalizeParse(raw).plan,ov=planToOverrides(plan);
    const wall=ov.find(e=>e.name==='固定支座'), cart=ov.find(e=>e.name==='箱形小车');
    assert.equal(wall.physics.body,'fixed');assert.equal(wall.physics.restitution,fixedE);
    assert.equal(cart.physics.restitution,.32);
    const d=createEmptyDoc('explicit fixed collider restitution');
    const installed=registry.createEntity('box',wall);addEntity(d,installed);
    const r=new Runtime(R,materials,new T.Scene());attachRegistry(r,registry);
    try{
      r.rebuild(d);
      assert(Math.abs(r.binds.get(installed.id).collider.restitution()-(fixedE??.2))<1e-7);
    }finally{r.clear();}
  }
  console.log('PASS fixed box preserves explicit restitution (including zero); omission keeps the original material default');
}
{
  function launch(preload,valid=true){
    const d=createEmptyDoc('Single fixed-end spring');
    const add=(type,o)=>{const e=registry.createEntity(type,o);addEntity(d,e);return e;};
    add('ground',{params:{sx:6,sy:.12,sz:.72},transform:{pos:[0,.06,0]},physics:{body:'fixed',friction:0}});
    const anchor=add('box',{params:{sx:.16,sy:.22,sz:.28},transform:{pos:[0,.23,0]},physics:{body:'fixed'}});
    const cart=add('box',{params:{sx:.36,sy:.22,sz:.27},transform:{pos:[.74-preload,.23,0]},
      physics:{body:'dynamic',mass:1,friction:0,restitution:0,linDamping:valid?0:.05,spawnDrop:false}});
    const gate=add('timer',{attach:[cart.id],params:{beamTiming:true},transform:{pos:[1,.45,0]}});
    const spring=add('spring',{attach:[anchor.id,cart.id],params:{recoilContact:'fixed-end',stiffness:30,restLength:.48,damping:0}});
    const r=new Runtime(R,materials,new T.Scene());attachRegistry(r,registry);
    try{
      r.rebuild(d);const s=r.binds.get(spring.id),a=r.binds.get(anchor.id).body,b=r.binds.get(cart.id).body;
      assert(a.isFixed()&&b.isDynamic());
      if(!valid){assert(!s.recoilSpring&&!s.springJoint&&r.linkFailures.some(x=>x.id===spring.id));return null;}
      assert(s.recoilSpring?.fixedEnd&&!s.springJoint);
      assert(Math.abs(s.recoilSpring.fixedEnd.preload-preload)<1e-7);
      const line=[];
      for(let i=0;i<142;i++){
        r.stepOnce();
        assert(a.translation().x===0&&a.linvel().x===0);
        line.push({t:r.simT,force:s.recoilSpring.lastForce,v:b.linvel().x});
      }
      const m=r.sensorReadings.get(gate.id).beam.last;
      assert(m?.kind==='through'&&m.direction===1&&s.recoilSpring.releasedAt<m.startT);
      assert(line[0].force>0&&line.every(x=>x.t<s.recoilSpring.releasedAt+1e-8||x.force===0));
      assert(s.mesh.visible&&Math.abs(s.mesh.position.x-.32)<1e-7&&Math.abs(s.mesh.scale.y-.48)<1e-7);
      const speed=(2*r.binds.get(cart.id).collider.halfExtents().x)/m.durationS;
      const ke=.5*speed*speed,e0=.5*30*preload*preload;
      assert(Math.abs(ke/e0-1)<.025&&Math.abs(speed-b.linvel().x)<.005);
      return speed;
    }finally{r.clear();}
  }
  const a=launch(.12),b=launch(.20);
  assert(Math.abs(b/a-.20/.12)<.025);launch(.12,false);
  console.log('PASS native fixed support, free cart, unilateral release and same optical gate: '+a.toFixed(5)+' / '+b.toFixed(5)+' m/s');
}
for (const name of ['incline', 'momentum', 'partial-elastic']) {
  const partial = name === 'partial-elastic';
  const fixture = new URL('./fixtures/parse-' + (partial ? 'momentum' : name) + '.json', import.meta.url);
  const raw = JSON.parse(readFileSync(fixture, 'utf8'));
  if (partial) {
    // Reproduce the reviewed plan from the ordinary text route, not a new preset.
    delete raw._fixture;
    raw.questionType = '两球非完全弹性正碰';
    raw.assumptions = ['光滑水平面', '恢复系数 e=0.5'];
    raw.entities[0].given.velocity = [2, 0, 0];
    for (const ball of raw.entities) ball.given.restitution = .5;
    const contradiction = normalizeParse({...raw, questionType: '两球完全弹性正碰'});
    assert.match(contradiction.plan.unsupportedAutoBuild, /完全弹性碰撞须 e=1/);
  }
  const parsed = normalizeParse(raw);
  assert.ok(parsed.ok && (partial || parsed.plan.fixture) && !parsed.plan.unsupportedAutoBuild,
    parsed.plan?.unsupportedAutoBuild || parsed.errors.join('; '));
  const doc = createEmptyDoc(name);
  doc.gravity = -parsed.plan.gravity;
  for (const { type, ...fields } of planToOverrides(parsed.plan)) {
    addEntity(doc, registry.createEntity(type, fields));
  }
  const runtime = new Runtime(R, materials, new T.Scene());
  attachRegistry(runtime, registry);
  try {
    runtime.rebuild(doc);
    const balls = [...runtime.binds.values()].filter(b => b.entity.type === 'sphere');
    const start = balls.map(b => b.body.translation());
    if (name === 'incline') {
      assert.equal(balls.length, 1);
      assert.ok(doc.entities.some(e => e.type === 'ramp'));
      for (let i = 0; i < 70; i++) runtime.stepOnce();
      const end = balls[0].body.translation();
      const distance = Math.hypot(end.x-start[0].x, end.y-start[0].y, end.z-start[0].z);
      assert.ok(end.y < start[0].y && distance > .1, 'ball did not slide downhill');
      console.log('PASS incline: downhill displacement', distance.toFixed(5), 'm');
    } else {
      assert.equal(balls.length, 2);
      for (let i = 0; i < 250; i++) runtime.stepOnce();
      const [a,b] = balls.map(ball => ball.body.linvel().x);
      const [expectedA,expectedB,expectedP] = partial ? [1,2,4] : [.6,1.8,3];
      assert.ok(Math.abs(a-expectedA)<.01 && Math.abs(b-expectedB)<.01, 'wrong post-collision speeds');
      const p = 2*a+b;
      assert.ok(Math.abs(p-expectedP)<.01);
      if (partial) assert.ok(Math.abs(1-(2*a*a+b*b)/8-.25)<.01, 'expected 25% kinetic-energy loss');
      console.log('PASS '+name+': post-collision', a.toFixed(5), b.toFixed(5), 'm/s; momentum', p.toFixed(5), 'kg·m/s');
    }
  } finally {
    runtime.clear();
  }
}
// Existing ordinary layout must keep a dynamic box flush with the XY slope.
const normal=[.5,Math.sqrt(3)/2,0], down=[normal[1],-normal[0],0];
const dot3=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
for (const mu of [.8,.2]) {
  const parsed=normalizeParse({questionType:'粗糙斜面上的方块静摩擦',gravity:9.81,confidence:.98,entities:[
    {type:'ramp',given:{angleDeg:30,length:3,width:.65,friction:mu,restitution:0}},
    {type:'box',given:{mass:2,length:.36,height:.36,width:.36,friction:mu,restitution:0,slopeDistFromBottom:1.6}},
  ]});
  assert.ok(parsed.ok && !parsed.plan.unsupportedAutoBuild);
  const d=createEmptyDoc('斜面方块');d.gravity=-9.81;
  for(const {type,...o} of planToOverrides(parsed.plan))addEntity(d,registry.createEntity(type,o));
  const b=d.entities.find(e=>e.type==='box'),r=d.entities.find(e=>e.type==='ramp');
  const th=Math.atan2(r.params.height,r.params.length);
  assert.ok(Math.abs(b.transform.rot[2]+th)<1e-5);
  assert.equal(b.locked,false);assert.equal(b.physics.body,'dynamic');
  assert.ok(!b.attach?.length && !b.joints?.length);
  const rt=new Runtime(R,materials,new T.Scene());attachRegistry(rt,registry);
  try {
    rt.rebuild(d);rt.wantContactNormals=true;
    const rigid=rt.binds.get(b.id).body;assert.equal(rigid.isDynamic(),true);
    const initial=rt.telemetry(b.id);
    for(let i=0;i<82;i++)rt.stepOnce();
    const sample=rt.telemetry(b.id), cf=rt.contactForces.get(b.id), n=rt.contactNormals.get(b.id), a=rt.accels.get(b.id);
    assert.ok(rt.contactPairs.has([b.id,r.id].sort().join('|')) && dot3(n,normal)>.999);
    if(mu===.8) {
      for(let i=0;i<130;i++)rt.stepOnce();
      const later=rt.telemetry(b.id);
      assert.ok(Math.hypot(...later.pos.map((v,i)=>v-sample.pos[i]))<.004 && later.speed<.006);
      assert.ok(Math.abs(dot3(cf,normal)-2*9.81*normal[1])<.1 && Math.abs(dot3(cf,down)+9.81)<.1);
      assert.ok(Math.hypot(...a)*b.physics.mass<.05);
      console.log('PASS incline static trial: N',dot3(cf,normal).toFixed(4),'N, uphill f',(-dot3(cf,down)).toFixed(4),'N, stable Rapier position');
    } else {
      assert.ok(dot3(sample.pos.map((v,i)=>v-initial.pos[i]),down)>.22 && sample.speed>.8);
      const along=dot3(a,down);
      assert.ok(Math.abs(along - 9.81*(.5-.2*normal[1]))<.25, 'kinetic acceleration '+along);
      console.log('PASS incline sliding control: actual downhill a',along.toFixed(4),'m/s²');
    }
  } finally { rt.clear(); }
}
// AP 2024 Mechanics Set 2 Q2 uses m and b symbolically. These numbers
// instantiate a classroom example; they are not copied as exam givens.
for (const v0 of [0,40]) {
  const raw={questionType:'线性空气阻力竖直落球',gravity:9.8,confidence:1,
    linearDrag:{schema:1,law:'linear',bKgPerSec:.625},
    entities:[{type:'sphere',name:'落球',given:{mass:2,position:[0,80,0],velocity:[0,-v0,0]},confidence:1}]};
  const parsed=normalizeParse(raw);
  assert.ok(parsed.ok&&!parsed.plan.unsupportedAutoBuild);
  const overrides=planToOverrides(parsed.plan);
  const doc=createEmptyDoc('AP24 drag');
  doc.gravity=-parsed.plan.gravity;
  assert.equal(overrides.length,1);
  for (const {type,...fields} of overrides) addEntity(doc,registry.createEntity(type,fields));
  const runtime=new Runtime(R,materials,new T.Scene());
  attachRegistry(runtime,registry);
  try {
    runtime.rebuild(doc);
    const ball=runtime.binds.get(doc.entities[0].id).body;
    assert.ok(Math.abs(ball.linvel().y+v0)<1e-9);
    for(let i=0;i<120;i++) runtime.stepOnce();
    const speed=-ball.linvel().y,expected=31.36+(v0-31.36)*Math.exp(-.3125);
    assert.ok(Math.abs(speed-expected)<.02);
    assert.ok(v0===0?speed>0&&speed<31.36:speed>31.36&&speed<40);
    assert.ok(ball.translation().y<80&&ball.translation().y>0);
    console.log('PASS AP24 native v0='+v0+' m/s: at 1 s '+speed.toFixed(5)+' m/s, drag '+(.625*speed).toFixed(5)+' N');
  } finally { runtime.clear(); }
}
// Native numeric control, separate from the actual UI-joint creation tested in Chromium.
{
  const raw={questionType:'均匀杆复摆',gravity:9.8,confidence:1,
    entities:[
      {type:'box',name:'支点',given:{fixed:1,position:[0,1.1,0]},confidence:1},
      {type:'box',name:'细杆',given:{mass:.3,length:.3,angleDeg:30,velocity:[0,0,0]},confidence:1}],
    physicalPendulum:{schema:1,support:0,rod:1,axis:[0,0,1],pivotDistance:.15}};
  const parsed=normalizeParse(raw);
  assert(parsed.ok&&!parsed.plan.unsupportedAutoBuild);
  const doc=createEmptyDoc('Uniform hinged rod');doc.gravity=-parsed.plan.gravity;
  const byPlan=new Map();
  for(const {type,planIdx,...fields} of planToOverrides(parsed.plan)){
    const e=registry.createEntity(type,fields);addEntity(doc,e);byPlan.set(planIdx,e);
  }
  const p=parsed.plan.physicalPendulum,rod=byPlan.get(p.rod),support=byPlan.get(p.support);
  support.joints=[{type:'revolute',target:rod.id,axis:p.axis,anchor1:[0,0,0],anchor2:[0,p.pivotDistance,0]}];
  const {explainRun}=await import(local('src/engine/explain.js'));
  const rt=new Runtime(R,materials,new T.Scene());attachRegistry(rt,registry);
  try{
    rt.rebuild(doc);assert.equal(rt.jointStats.created,1);rt.startRecording(rod.id);
    for(let i=0;i<90;i++)rt.stepOnce();
    const obs=explainRun(parsed.plan,doc,rt.stopRecording()),theory=Math.sqrt(3*9.8*(1-Math.cos(Math.PI/6))/.3);
    assert(obs.supported&&obs.pass);assert(Math.abs(obs.measured.omega/theory-1)<.005);
    console.log('PASS uniform rod: first crossing '+obs.measured.t.toFixed(6)+' s, angular speed '+obs.measured.omega.toFixed(5)+' rad/s, theory '+theory.toFixed(5));
  }finally{rt.clear();}
}

let vacuumRun=null;
for(const wanted of [1,2]){
  const raw=structuredClone(rawDragPair);raw.linearDragPair.bKgPerSec=wanted;
  const {plan}=normalizeParse(raw), doc=createEmptyDoc('Two-ball drag control');doc.gravity=-plan.gravity;
  for(const {type,...fields} of planToOverrides(plan))addEntity(doc,registry.createEntity(type,fields));
  const rt=new Runtime(R,materials,new T.Scene());attachRegistry(rt,registry);
  try{
    rt.rebuild(doc);
    for(let i=0;i<120;i++)rt.stepOnce();
    const [l,r]=doc.entities.map(e=>rt.binds.get(e.id).body);
    const datum=[l.translation().y,l.linvel().y];
    if(vacuumRun)assert.deepEqual(datum,vacuumRun);else vacuumRun=datum;
    const speeds=[-l.linvel().y,-r.linvel().y], theoretical=9.81*(-Math.expm1(-wanted))/wanted;
    assert(Math.abs(speeds[0]-9.81)<.002&&Math.abs(speeds[1]-theoretical)<.018);
    console.log('PASS dual-drop actual world t=1 s, b='+wanted+': '+speeds.map(v=>v.toFixed(5)).join(' / ')+' m/s');
  }finally{rt.clear();}
}

{
  const raw={questionType:'静水压强探头',gravity:9.81,pressureTankRefs:[{probe:2,tank:0},{probe:3,tank:1}],entities:[
    {type:'tank',name:'淡水槽',given:{length:1.5,height:1.7,width:1,position:[-1.3,1,0],density:1000}},
    {type:'tank',name:'海水槽',given:{length:1.5,height:1.7,width:1,position:[1.3,1,0],density:1025}},
    {type:'pressureProbe',name:'淡水探头',given:{probeDepth:.8,positionX:-1.3,positionZ:.025}},
    {type:'pressureProbe',name:'海水探头',given:{probeDepth:.8,positionX:1.3,positionZ:.025}},
  ]};
  const text='两个敞口槽的静水表压。淡水槽密度 1000 kg/m³，海水槽密度 1025 kg/m³。两探头各在自己水面下 0.80 m。';
  const {plan}=normalizeParse(raw);
  assert(!plan.unsupportedAutoBuild);
  assert.equal(pressurePairSourceConflict(text,plan),null);
  assert.match(pressurePairSourceConflict(text.replace('1025','1040'),plan),/海水槽或密度/);
  const intended=text+'海水探头只测海水槽，淡水探头只测淡水槽。';
  const switched=structuredClone(raw);switched.pressureTankRefs=[{probe:2,tank:1},{probe:3,tank:0}];
  const swapped=normalizeParse(switched).plan, fixed=pressurePairBindingReview(intended,swapped);
  assert.match(fixed.issue,/淡水探头.*海水槽.*海水探头.*淡水槽/u);
  assert.deepEqual(fixed.refs,raw.pressureTankRefs);
  assert(!pressurePairBindingReview(text,swapped).refs);
  assert.match(pressurePairBindingReview(intended+'海水探头只测淡水槽。',swapped).issue,/指定了两个不同水槽/u);
  const crossedWithDefaultXY=structuredClone(switched);
  for(const p of crossedWithDefaultXY.entities.slice(2))delete p.given.positionX;
  const unsafe=normalizeParse(crossedWithDefaultXY).plan;
  assert.equal(unsafe.unsupportedAutoBuild,undefined,'legacy coordinates can silently take the crossed assigned center');
  assert.match(pressurePairSourceConflict(intended,unsafe),/海水探头|淡水探头/u);
  const preserved=JSON.stringify(switched.entities);
  const repaired=normalizeParse({...switched,pressureTankRefs:fixed.refs}).plan;
  assert.equal(pressurePairSourceConflict(intended,repaired),null);assert(!repaired.unsupportedAutoBuild);
  assert.equal(JSON.stringify(switched.entities),preserved);
  const manual=text+'海水探头只测淡水槽，淡水探头只测海水槽。';
  assert.equal(pressurePairBindingReview(manual,unsafe),null,'explicit different instrument assignment is not an inferred error');
  assert.equal(pressurePairSourceConflict(manual,unsafe),null);
  const center=intended+'水平位置分别取各自槽的中心。';
  assert.match(pressurePairSourceConflict(center,repaired),/水平中心.*z=0\.000 m/u);
  const trueCenter=structuredClone(raw);
  for(const e of trueCenter.entities.slice(2))e.given.positionZ=0;
  assert.equal(pressurePairSourceConflict(center,normalizeParse(trueCenter).plan),null);
  crossedWithDefaultXY.entities[2].given.positionX=1.3;
  const cannotRepairPositions=normalizeParse({...crossedWithDefaultXY,pressureTankRefs:fixed.refs}).plan;
  assert.match(cannotRepairPositions.unsupportedAutoBuild,/淡水探头.*x=1\.300 m.*淡水槽.*-2\.030 至 -0\.570 m/u);
  for(const bad of [
    x=>{x.pressureTankRefs[1].tank=0;},
    x=>{x.entities[3].given.positionX=-1.3;},
    x=>{x.entities[1].given.position[0]=-.8;},
    x=>{delete x.pressureTankRefs;},
  ]){const x=structuredClone(raw);bad(x);assert(normalizeParse(x).plan.unsupportedAutoBuild);}
  const d=createEmptyDoc('Independent pressure tanks');d.gravity=-plan.gravity;
  for(const {type,...fields} of planToOverrides(plan))addEntity(d,registry.createEntity(type,fields));
  for(const {probe,tank} of plan.pressureTankRefs)d.entities[probe].params.pressureTankId=d.entities[tank].id;
  const rt=new Runtime(R,materials,new T.Scene());attachRegistry(rt,registry);
  try{
    rt.rebuild(d);
    const left=d.entities[2],right=d.entities[3], val=e=>rt.sensorReadings.get(e.id);
    assert(Math.abs(val(left).gaugePa-7848)<1e-8);assert(Math.abs(val(right).gaugePa-8044.2)<1e-8);
    left.transform.pos[0]=d.entities[1].transform.pos[0];rt.rebuild(d);
    assert.equal(val(left).status,'outside');assert.equal(val(left).gaugePa,null);
    assert(Math.abs(val(right).gaugePa-8044.2)<1e-8);
  }finally{rt.clear();}
  console.log('PASS two fixed pressure tanks: same-depth 7848 / 8044.2 Pa, no rebinding across tanks');
}

{
  const {runStaged,stagedPlatePose}=await import(local('src/engine/staged-track.mjs'));
  const q=runStaged(R), trace=q.startSpring(), d=trace.contact;
  assert.equal(q.p.plateMass,.12);
  assert.equal(trace[0].plateX,0);assert.equal(trace[0].totalImpulse,0);
  assert.equal(d.firstContact,1);assert(trace[d.firstContact].impulse>.2);
  assert(trace.slice(0,d.firstContact).every(s=>s.plateX===0 && s.impulse===0));
  assert(d.maxPenetration<.001&&d.maxTilt===0&&d.firstEnergy<d.initialEnergy);
  assert(Math.abs(d.peakCompression-.586095)<.001&&Math.abs(d.firstEnergy-d.terminalEnergy)<.02);
  const before=stagedPlatePose(1.8,2.2,.2,q.p.springRest,false),after=stagedPlatePose(2.2+d.peakCompression,2.2,.2,q.p.springRest,true);
  assert(Math.abs((after.front-before.front)-d.peakCompression)<1e-9);
  assert(Math.abs((after.back-after.front)-.08)<1e-9);
  console.log('PASS guided contact plate: Rapier impulse '+d.firstImpulse.toFixed(5)+' N·s, maximum compression '+d.peakCompression.toFixed(5)+' m');
}

{
  const text=e=>'同一光滑水平轨道的两辆小车做一维正碰：左车质量 1 kg，初速沿 +x 3 m/s；右车质量 2 kg，初速 0 m/s。两车共同恢复系数 e='+e+'，无外部水平力，不粘连。';
  const data=e=>({gravity:9.81,questionType:'一维小车正碰',entities:[
    {type:'box',name:'右车',given:{mass:2,fixed:0,restitution:e,friction:0,velocity:[0,0,0]}},
    {type:'ground',name:'光滑轨道',given:{fixed:1,friction:0,restitution:0}},
    {type:'box',name:'左车',given:{mass:1,fixed:0,restitution:e,friction:0,velocity:[3,0,0]}},
  ]});
  for(const mutate of [
    p=>{p.entities[2].given.mass=2;},
    p=>{p.entities[0].given.restitution=.3;},
    p=>{p.entities[0].given.velocity=[.2,0,0];},
    p=>{p.entities[1].given.friction=.2;},
    p=>{p.entities[2].given.force=[3,0,0];},
    p=>{p.entities.push({...p.entities[1]});},
  ]) {const raw=data(1);mutate(raw);assert(classCartImpactReview(text(1),normalizeParse(raw).plan).issue);}
  const base=normalizeParse(data(1)).plan;
  assert(classCartImpactReview(text('1 kg'),base).issue);
  assert(classCartImpactReview(text('-0.25'),base).issue);
  assert(classCartImpactReview(text(1).replace('不粘连','两车碰后粘连'),base).issue);
  assert.equal(classCartImpactReview('两个小球一维正碰',base),null);

  const gateText=text(1)+'光电门 A 位于 X=-1.30 m，光电门 B 位于 X=-40 cm；两门都记录左车，中心 Y=0.45 m、Z=0 m，开口宽 72 cm，门高 90 cm。';
  const make=(x)=>({type:'timer',name:'光电门 '+(x===-1.3?'A':'B'),given:{fixed:1,positionX:x,positionY:.45,positionZ:0,width:.72,height:.90}});
  const ga=make(-1.3),gb=make(-.4),[right,rail,left]=data(1).entities;
  const setup={...data(1),entities:[gb,right,rail,left,ga],cartPhotogateRefs:[{gate:0,target:3},{gate:4,target:3}]};
  function check(s,p){const n=normalizeParse(p);return n.errors.length?{issue:n.errors.join('；')}:classCartImpactReview(s,n.plan);}
  const plan=normalizeParse(setup).plan;
  const ok=check(gateText,setup);assert(ok.spec,ok.issue);plan.classCartImpact=ok.spec;
  assert.deepEqual(planToOverrides(plan).map(x=>x.type),['box','ground','box','timer','timer']);
  assert.deepEqual(ok.spec.gates.map(g=>[g.label,g.target,g.pos]),[['A',3,[-1.3,.45,0]],['B',3,[-.4,.45,0]]]);
  const bad=[
    [gateText,p=>{p.cartPhotogateRefs[0].target=1;},/绑定错车/],
    [gateText,p=>{p.entities[0].given.positionX=-.41;},/与原文字不符/],
    [gateText,p=>{p.entities[0].given.fixed=0;},/固定|绑定/],
    [gateText,p=>{p.entities[0].given.angleDeg=30;},/固定/],
    [gateText.replace('Z=0 m','Z=1.10 m'),p=>{p.entities[0].given.positionZ=1.1;p.entities[4].given.positionZ=1.1;},/偏离轨道/],
    [gateText.replace('都记录左车，',''),()=>{},/给哪辆车/],
    [gateText.replace('X=-40 cm','离起点 1 m'),()=>{},/相对距离/],
    [gateText.replace('开口宽 72 cm','开口宽 72'),()=>{},/缺单位/],
    [gateText.replace('X=-40 cm','放在负 1 m'),()=>{},/缺单位/],
  ];
  for(const [source,change,issue] of bad){const p=structuredClone(setup);change(p);assert.match(check(source,p).issue,issue);}
  const defaultSource=text(1)+'两只光电门都只记录左车，分别编号 A、B。';
  const defaults=structuredClone(setup);defaults.entities.filter(e=>e.type==='timer').forEach(e=>e.given={fixed:1});
  assert.deepEqual(check(defaultSource,defaults).spec?.gates.map(g=>[g.pos,g.defaults.length]),[[[-1.3,.45,0],5],[[-.4,.45,0],5]]);
  assert.match(check(defaultSource,setup).issue,/没给的值不得由模型填造/);
  assert.match(check(text(1),setup).issue,/不.*多建/);
  assert.match(check(gateText+'再挂一旗片测遮光时长。',setup).issue,/不会把它当遮光时长/);
  const gateAudit=(width)=>givenFidelityRows({items:[{type:'timer',name:'A',given:{width:.72,height:.90},params:{width,height:.90}}]});
  const aud=gateAudit(.72);assert.equal(aud.length,2);assert(aud.every(r=>r.ok));
  assert.equal(gateAudit(.52).find(r=>r.key==='width').severity,'error');
  console.log('PASS optical gates: explicit positions, cm, independent roles, defaults and '+(bad.length+2)+' refusal cases');
  for(const [e,u,v,k] of [[1,-1,2,4.5],[.25,.5,1.25,1.6875],[0,1,1,1.5]]){
    const {plan}=normalizeParse(data(e)); const review=classCartImpactReview(text(e),plan);assert(review.spec,review.issue);
    plan.classCartImpact=review.spec;
    const doc=createEmptyDoc('Guided contact');doc.gravity=-9.81;
    for(const {type,...fields} of planToOverrides(plan))addEntity(doc,registry.createEntity(type,fields));
    const left=doc.entities.find(x=>x.params.cartImpact==='left'),right=doc.entities.find(x=>x.params.cartImpact==='right');
    const rail=doc.entities.find(x=>x.params.cartImpactTrack);
    const rt=new Runtime(R,materials,new T.Scene());attachRegistry(rt,registry);
    try{
      rt.rebuild(doc);
      for(let i=0;i<122;i++)rt.stepOnce();
      assert.equal(rt.jointStats.created,0);assert.equal(rt.binds.get(rail.id).collider.restitution(),0);
      assert.equal(rt.collisionReports.length,1);
      const q=rt.collisionReports[0];
      const equal=(x,y)=>assert(Math.abs(x-y)<9e-5,[x,y].join(' != '));
      equal(q.t,.5166666667);
      equal(q.preVels[left.id][0],3); equal(q.preVels[right.id][0],0);
      equal(q.postVels[left.id][0],u); equal(q.postVels[right.id][0],v);
      equal(q.pBefore[0],3);equal(q.pAfter[0],3);equal(q.keBefore,4.5);equal(q.keAfter,k);
      for(const x of [left,right]){
        const b=rt.binds.get(x.id).body;
        assert(b.isDynamic());assert.equal(b.translation().z,0);assert.equal(b.linvel().y,0);
        assert.equal(b.angvel().y,0);
      }
      console.log('PASS guided carts native e='+e+': '+q.postVels[left.id][0].toFixed(4)+' / '+q.postVels[right.id][0].toFixed(4)+' m/s, K '+q.keAfter.toFixed(5)+' J');
    }finally{rt.clear();}
  }
}


{
  const { pendulumAmplitudeReview } = await import(local('src/engine/plan-integrity.js'));
  const { samplePendulumAmplitude, pendulumAmplitudeModels, simplePendulumPeriod } = await import(local('src/engine/compound-pendulum.js'));
  const { explainRun } = await import(local('src/engine/explain.js'));
  const q='建两个同长单摆：两根轻绳长 1 m，两球各 1 kg，g=9.81 m/s²，左摆右倾 5°，右摆右倾 60°，同时从静止释放，无阻尼；比较周期，不要地面。';
  const q2='做等长的双单摆：每根轻绳长 1.00 米，每个摆球的质量都是 1 公斤，取重力加速度 9.81 m/s²。左边初始向右偏 5 度、右边初始向右偏 60 度；各从静止松手，无阻尼，比较周期。';
  const fixture=()=>{
    const spot=(x,d)=>[x+Math.sin(d*Math.PI/180),1.55-Math.cos(d*Math.PI/180),0];
    const fixed=(x)=>({type:'box',given:{fixed:1,position:[x,1.55,0],length:.12}});
    const ball=(x,a)=>({type:'sphere',given:{mass:1,radius:.082,position:spot(x,a),velocity:[0,0,0]}});
    return {entities:[fixed(-1.35),ball(-1.35,5),fixed(1.35),ball(1.35,60)],gravity:9.81,
      attaches:[{type:'rope',from:0,to:1,length:1},{type:'rope',from:2,to:3,length:1}]};
  };
  const plan=normalizeParse(fixture()).plan;
  assert(pendulumAmplitudeReview(q,plan)?.spec);
  assert(pendulumAmplitudeReview(q2,plan)?.spec);
  assert.equal(pendulumAmplitudeReview('用两颗球做正碰。',plan),null);
  for(const text of [q.replace('5°','-5°'),q.replace('60°','96°'),q.replace('静止释放','以初速释放'),q.replace('g=9.81','g=9.8')])assert(pendulumAmplitudeReview(text,plan).issue);
  for(const mutate of [
    r=>r.entities.push({type:'ground',given:{}}),r=>r.attaches[1].from=0,r=>r.attaches[1].length=1.05,
    r=>r.entities[3].given.mass=1.5,r=>r.entities[1].given.velocity=[.2,0,0],
    r=>r.entities[3].given.position[2]=.2,r=>r.entities[3].given.position[0]=1.35-Math.sin(Math.PI/3)
  ]){const raw=fixture();mutate(raw);assert(pendulumAmplitudeReview(q,normalizeParse(raw).plan).issue);}
  plan.amplitudePendulum=true;
  const d=createEmptyDoc('Equal length variation in amplitude');d.gravity=-plan.gravity;
  const ids=[];
  for(const {type,planIdx,...fields} of planToOverrides(plan)){
    assert.notEqual(type,'ground');
    const x=registry.createEntity(type,fields);addEntity(d,x);ids[planIdx]=x.id;
  }
  for(const a of plan.attaches)addEntity(d,registry.createEntity('rope',{attach:[ids[a.from],ids[a.to]],params:{length:a.length,restLength:a.length}}));
  const rows=pendulumAmplitudeModels(d);assert.equal(rows.length,2);
  assert(Math.abs(simplePendulumPeriod(1,9.81)-2.0060666807)<1e-9);
  assert(Math.abs(rows[0].finite-2.0070219145)<1e-9&&Math.abs(rows[1].finite-2.1528746669)<1e-9);
  const rt=new Runtime(R,materials,new T.Scene());attachRegistry(rt,registry);
  try{
    rt.rebuild(d);rt.trailsOn=true;
    assert.equal(samplePendulumAmplitude(rows[0],rt.trails,rt.trailTimes),null);
    for(let n=0;n<510;n++)rt.stepOnce();
    assert.equal(rt.collisions.length,0);
    const res=explainRun(plan,d,[],[],null,null,null,rt.trails,null,null,rt.trailTimes);
    assert.equal(res.kind,'pendulum-amplitude');assert(res.pass);
    assert(Math.abs(res.measured[0]-2.007)<.001&&Math.abs(res.measured[1]-2.152)<.002);
    assert(res.measured[1]>res.measured[0]*1.06);
    assert.match(res.summary,/实测.*小角近似.*有限摆幅理论/u);
    console.log('PASS native same-length pendulums + source guard: '+res.measured.map(x=>x.toFixed(4)).join(' / ')+' s');
  }finally{rt.clear();}
}

matte.dispose();

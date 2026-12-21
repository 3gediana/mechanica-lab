import { CLASS_CART_RAIL, inspectClassOrbits } from './parse-schema.js';
import { inspectClassLever } from './lever-torque.js';
import { inspectRollingPair } from './rolling-race.js';
import { inspectElevatorScales, inspectCartRecoil } from './rigid-dynamics.js';
import { inspectPointChargePair } from './em-point-charge.js';
import { inspectBuoyantCubes } from './buoyancy.js';
// 自动修订只能补全计划，不能改变已经采纳的题给条件。
function preserved(before, after) {
  if (typeof before === 'number') return typeof after === 'number' && Math.abs(before - after) <= 1e-9 * Math.max(1, Math.abs(before));
  if (Array.isArray(before)) return Array.isArray(after) && before.length === after.length && before.every((v, i) => preserved(v, after[i]));
  if (before && typeof before === 'object') return !!after && Object.entries(before).every(([k, v]) => preserved(v, after[k]));
  return before === after;
}

export function patchIntegrityIssues(before, after) {
  const issues = [];
  for (const key of ['motion', 'flight', 'symbolic', 'emFamily', 'physicalPendulum', 'physicalPendulumPair', 'rollingPair', 'agentBuoyantCubes', 'elevatorScale', 'pointChargePair', 'cartRecoil', 'leverBalance', 'orbitCompare']) {
    if (before[key] != null && !preserved(before[key], after[key])) issues.push(`修订改变了 ${key}`);
  }
  if (!before.gravityDefault && !preserved(before.gravity, after.gravity)) issues.push('修订改变了题给重力');
  if (before.G != null && !preserved(before.G, after.G)) issues.push('修订改变了题给引力常数');
  const used = new Set();
  for (const e of before.entities || []) {
    const idx = (after.entities || []).findIndex((n, i) => !used.has(i) && n.type === e.type && n.name === e.name);
    if (idx < 0) { issues.push(`修订删除或改名了「${e.name}」`); continue; }
    used.add(idx);
    const n = after.entities[idx];
    for (const key of ['given', 'physics', 'params']) {
      if (e[key] && !preserved(e[key], n[key])) issues.push(`修订改变了「${e.name}」的 ${key}`);
    }
  }
  return issues;
}

// 完整题目替换旧场景，显式编辑措辞保留混合建场。评审界面始终允许手动切换。
export function textBuildMode(text) {
  return /添加|增加|新增|加一|加个|加上|删除|删掉|去掉|移除|拿走|改成|改为|改到|改一下|改下|设为|设置为|换成|替换|调大|调小|减小|增大|当前场景|这个场景|上[一个]场景|保持.*不变|再放|再摆|再建|继续.*搭|往.*[加放]|把.+(?:改|换|移|调|删)/.test(text) ? 'edit' : 'new';
}

// Verify explicit initial conditions against the plan before it can reach the canvas.
// Comparing two trials in the question is not a command to silently choose one.
export function linearDragInitialConditionConflict(text, d) {
  const s=text.normalize('NFKC');
  const trials=s.split(/(?:本次|本轮|这一轮)(?:试验|实验|演示)\s*:/u);
  const trial=trials.at(-1).replace(/(?:不是|并非|不用|不再|无需|不要|没有)\s*(?:(?:从|由)静止释放|(?:竖直\s*)?向下\s*(?:抛出|扔出|投掷))/giu,'');
  const numeral=String.raw`\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))\s*`;
  const capture=(sentence,prefix,unit)=>sentence.match(new RegExp(prefix+numeral+unit,'iu'))?.[1]?.replace('−','-');
  const speedUnit=String.raw`m\s*/\s*s(?![a-z0-9_/^])`;
  const gravity=capture(s,String.raw`\bg\s*[=:]`,String.raw`m\s*/\s*s\s*(?:\^\s*)?2(?![a-z0-9_])`);
  const height=capture(s,String.raw`(?:\by_?0\s*[=:]|(?:初始高度|释放高度)\s*(?:[=:]|为|取)?)`,String.raw`(?:m(?![a-z0-9_/^])|米)`);
  const downwardMotion=String.raw`\s*(?:的(?:初始速度|初速度|初速|速度)\s*)?(?:竖直\s*)?向下\s*(?:抛|扔|投)`;
  const v0=capture(trial,String.raw`(?:\bv_?0\s*[=:]|(?:初始速度|初速度|初速)\s*(?:[=:]|为|取)?)`,speedUnit)
        ??capture(trial,'(?:以|用)',speedUnit+downwardMotion);
  const rest=/(?:从|由)静止(?:释放|开始下落)|\binitially at rest\b|\bdropped from rest\b/iu.test(trial);
  const downward=/(?:竖直\s*)?向下\s*(?:抛|扔|投)|\b(?:thrown|launched)\s+(?:vertically\s+)?downward\b/iu.test(trial);
  const differs=(raw,fitted)=>raw!=null&&(!Number.isFinite(fitted)||Math.abs(Number(raw)-fitted)>1e-9);
  if(differs(gravity,d.g))return '拟建重力 g 与题面明示值不同；请核对 m/s² 后再建场';
  if(differs(height,d.p?.[1]))return '拟建初始高度与题面明示值不同；请核对初始位置后再建场';
  if(rest&&downward)return '题面含静止释放和向下抛出两个试验。请用「本次试验：」指明这次要搭建哪一个，不能默认合并';
  if(rest&&(differs(v0,0)||differs('0',d.v?.[1])))return '本次试验从静止释放，拟建初速度不为零或与题面相互冲突';
  if(downward&&(v0!=null ? Number(v0)===0||differs(Math.abs(Number(v0)),-d.v?.[1]) : !(d.v?.[1]<0)))
    return '本次试验向下抛出，拟建初速度没有保留题面给定的方向或大小';
  return null;
}

// For a uniform rod hinged at its tip, L/2 enters the torque and inertia.
// Check only explicit source literals; don't silently change the pivot or units.
export function rodPendulumSourceConflict(source, plan) {
  const s = source.normalize('NFKC');
  const rod = /(?:均匀|匀质)(?:的)?(?:细|薄)?(?:杆|棒)|\buniform\s+(?:thin\s+)?rod\b/iu.test(s);
  const end = /(?:绕|铰接在?|支点(?:位于|设在|在)|转轴(?:位于|设在|在))\s*(?:其|它的|杆的?|棒的?)?(?:一端|端点|端部|端头|端)|(?:杆|棒)(?:的)?(?:一端|端部|端点)\s*(?:铰接|铰支)|(?:hinged|pivoted)\s+at\s+(?:its\s+|one\s+|an?\s+)?end\b/iu.test(s);
  const swing = /摆动|复摆|(?:静止释放|释放).{0,50}(?:最低点|角速度)|pendulum|lowest point/iu.test(s);
  if (!rod || !end || !swing) return null;
  const nonuniform = /(?:非|不)均匀(?:的)?(?:细)?(?:杆|棒)|non[ -]?uniform\s+(?:thin\s+)?rod/iu.test(s);
  const compound = /(?:两|二|2)根(?:均匀|细)?杆|双杆|(?:杆|棒)(?:的)?(?:端部|端点|末端|另一端|一端).{0,10}(?:附着|系|固定|挂|装)(?:着|有|一|个|了|小|点)*(?:球|砝码|质量块|配重)|two (?:uniform )?rods|(?:mass|ball) attached/iu.test(s);
  if (nonuniform || compound)
    return plan.physicalPendulum ? '题面不是孤立的单根均匀杆，不能按单均匀杆复摆创建' : null;
  if (/(?:不是|并非|不在|不绕|不应|而不是).{0,8}(?:端点|端部|一端|杆端)|\bnot\s+(?:hinged|pivoted)\b/iu.test(s))
    return '请明确本次复摆的实际支点；不能把否定或备选条件当作杆端铰接';
  const j = plan.physicalPendulum, given = plan.entities?.[j?.rod]?.given;
  if (!j || !given) return '题面要求杆端铰接的均匀杆复摆，方案缺少对应的杆和转轴，不能让自由块代替';
  const eq = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 1e-9*Math.max(1,Math.abs(a),Math.abs(b));
  if (!eq(j.pivotDistance, given.length/2)) return '题面支点在均匀杆端，支点到质心应为杆长的一半；不能改成杆内另一处';
  const scalar = String.raw`\s*(?:[=:]|为|是|of|is)?\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))\s*`;
  const fields = [
    {tag:'杆长', prefix:String.raw`(?:杆长(?:度)?|棒长(?:度)?|长度|\blength\b)`,units:String.raw`(厘米|cm|米|m)(?![a-z/])`,fit:given.length},
    {tag:'杆质量',prefix:String.raw`(?:质量|\bmass\b)`,units:String.raw`(千克|公斤|克|kg|g)(?![a-z/])`,fit:given.mass},
    {tag:'释放角',prefix:String.raw`(?:与?竖直(?:向下|方向)?\s*(?:成|夹角)?|偏离竖直(?:向下|方向)?|angle of)`,units:String.raw`(°|度|degrees?\b)`,fit:Math.abs(given.angleDeg)},
  ];
  const scale = {厘米:.01,cm:.01,克:.001,g:.001};
  for (const {tag,prefix,units,fit} of fields) {
    for(const m of s.matchAll(new RegExp(prefix+scalar+units,'giu'))) {
      const n=Number(m[1].replace('−','-'))*(scale[m[2].toLowerCase()]??1);
      if(!eq(tag==='释放角'?Math.abs(n):n,fit))return '拟建'+tag+'与此题明示值不同；请核对单位和题面后再创建';
    }
  }
  return null;
}

// Ordinary text: compare release amplitudes on two independent equal ideal simple pendulums.
export function pendulumAmplitudeReview(text, plan) {
  const s=String(text||'').normalize('NFKC');
  if(!/(?:同长|等长)(?:的)?[双两对]*单摆/u.test(s)||!/(?:周期|过最低点|穿过最低点)/u.test(s)||
     !/(?:左摆|左边|左侧)/u.test(s)||!/(?:右摆|右边|右侧)/u.test(s))return null;
  const fail=issue=>({issue});
  const value=(re)=>Number(s.match(re)?.[1]);
  const L=value(/(?:两|每)[根条](?:轻|细)?绳(?:都|均)?(?:长|长度(?:为|是)?)\s*(\d+(?:\.\d+)?)\s*(?:m(?![a-z/])|米)/iu);
  const m=value(/(?:两球各|两摆球(?:各|质量各)|每个(?:摆)?球(?:重对应质量|的质量(?:都)?(?:是|为)?))\s*(\d+(?:\.\d+)?)\s*(?:kg|千克|公斤)/iu);
  const g=value(/(?:\bg\s*=\s*|(?:取)?重力加速度\s*(?:为|取|=)?\s*)(\d+(?:\.\d+)?)\s*m\s*\/\s*s(?:\^?2|²)/iu);
  const angle=(side)=>value(new RegExp(side+'(?:摆|边|侧)[^，。；,;]{0,14}?(?:右倾|向右偏(?:离)?)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:°|度)','u'));
  const left=angle('左'),right=angle('右');
  if(!(L>=.25&&L<=2&&m>0&&g>=5&&g<=15&&left>=2&&left<=75&&right>=2&&right<=75&&Math.abs(left-right)>=1)||
     !/(?:静止[，,]?释放|静止(?:一起|同时)?松手)/u.test(s)||!/(?:无|不计)阻尼/u.test(s)||
     /(?:[有带]阻尼|有初速|弹性绳|松弛绳|串联|耦合|相连|改成|分别试|或者)/u.test(s))
    return fail('等长摆幅对照须给同一摆长、质量和重力，分别给左右向右的角度（2–75°），同时静止释放、无阻尼。备选条件请另起一题');
  const es=plan.entities||[],attaches=plan.attaches||[];
  if(plan.gravityDefault||Math.abs(plan.gravity-g)>1e-8||es.length!==4||attaches.length!==2||plan.joint||
     plan.physicalPendulum||plan.physicalPendulumPair||plan.emFamily||
     attaches.some(a=>a.type!=='rope'||Math.abs(a.length-L)>.001||!Number.isFinite(a.length)))
    return fail('只允许两个固定吊点、两个摆球和两根题给长度的轻绳；不能改重力或加地面／其他连接');
  const rows=[],seen=new Set();
  const isRest=v=>v==null||(Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<1e-9));
  for(const rope of attaches){
    const inds=[rope.from,rope.to], i=inds.find(i=>es[i]?.type==='box'&&es[i].given.fixed===1),
      j=inds.find(i=>es[i]?.type==='sphere'&&!es[i].given.fixed),A=es[i]?.given.position,B=es[j]?.given.position,b=es[j];
    if(i==null||j==null||seen.has(i)||seen.has(j)||!Array.isArray(A)||!Array.isArray(B)||!A.every(Number.isFinite)||!B.every(Number.isFinite)||
       !Number.isFinite(b.given.mass)||Math.abs(b.given.mass-m)>1e-8||
       !isRest(b.given.velocity)||!isRest(b.given.angvel)||b.given.force||b.physics?.loads?.length||b.physics?.drag||b.physics?.charge)
      return fail('每条绳必须一端固定到各自吊点、另一端只接一个静止轻绳摆球；不可换质量或施加外力');
    const d=B.map((v,k)=>v-A[k]),radius=b.given.radius??.15;
    if(!(d[1]<0)||Math.abs(d[2])>.002||Math.abs(Math.hypot(...d)-L)>.002||B[1]<radius+.005)
      return fail('原始摆球位置与绷紧绳长或共同竖直面不符；不拉扯初始位姿来碰运气');
    seen.add(i);seen.add(j);
    rows.push({i,j,A,radius,angle:Math.atan2(d[0],-d[1])*180/Math.PI});
  }
  rows.sort((a,b)=>a.A[0]-b.A[0]);
  if(rows.some((r,i)=>Math.abs(r.angle-[left,right][i])>.08))
    return fail('拟建左／右释放幅度或方向与原题不符；不能把大角当小角或交换两摆');
  if(Math.abs(rows[0].A[2]-rows[1].A[2])>.002||
     rows[1].A[0]-rows[0].A[0]<=L*(Math.sin(left*Math.PI/180)+Math.sin(right*Math.PI/180))+rows[0].radius+rows[1].radius+.04)
    return fail('两摆运动范围相交或不在同一竖直平面；请先分开吊点，不能让碰撞改变周期');
  return {spec:true};
}

// Source-side pivot checks are independent of the proposed joint topology.
export function rodPendulumPairSourceConflict(source,plan) {
  const s=source.normalize('NFKC');
  const asked=/(?:两|二|2)(?:根|支|条)[^，。；]{0,18}?(?:均匀|匀质)[^，。；]{0,6}?(?:杆|棒)/u.test(s)&&/复摆|铰(?:接|点)|摆动/u.test(s);
  const pairs=plan.physicalPendulumPair;
  if(!asked)return pairs?'原题没有明确两根均匀杆和各自铰点，不能自动添第二组':null;
  if(!pairs)return '这题必须保留两根杆及各自的固定水平铰轴，不能用单杆或自由方块代替';
  const byX=[...pairs].sort((a,b)=>plan.entities[a.support].given.position[0]-plan.entities[b.support].given.position[0]);
  const giv=plan.entities[byX[0].rod].given,L=giv.length;
  const number=String.raw`\s*(?:[=:]|为|是)?\s*(\d+(?:\.\d+)?|\.\d+)\s*`;
  const read=(text,key,unit)=>text.match(new RegExp(key+number+unit,'iu'));
  const distance=unit=>/^(?:cm|厘米)$/iu.test(unit) ? .01 : 1;
  const equals=(a,b)=>Math.abs(a-b)<1e-7;
  const len=read(s,String.raw`(?:杆长|长度)`,String.raw`(厘米|cm|米|m)(?![a-z/])`);
  const mass=read(s,String.raw`(?:质量(?:各|每根)?|杆质量)`,String.raw`(千克|公斤|kg|克|g)(?![a-z/])`);
  const angle=read(s,String.raw`(?:偏离竖直(?:向下)?|与竖直(?:向下)?(?:成|夹角)?)`,String.raw`(°|度)`);
  const gravity=read(s,String.raw`\bg`,String.raw`(?:m\s*/\s*s\s*\^?2|米\s*/\s*秒平方)`);
  const noDamping=/(?:无|忽略|不计|没有|不考虑)(?:空气)?阻尼|阻尼\s*(?:为|=)\s*0(?![\d.])/gu;
  if(/阻尼/u.test(s.replace(noDamping,'')))return '题面含有阻尼，不能套理想无阻尼周期';
  if((len&&!equals(Number(len[1])*distance(len[2]),L))||
     (mass&&!equals(Number(mass[1])*(/^(?:克|g)$/iu.test(mass[2]) ? .001 : 1),giv.mass))||
     (angle&&!equals(Number(angle[1]),Math.abs(giv.angleDeg)))||(gravity&&!equals(Number(gravity[1]),plan.gravity)))
    return '拟建杆长、质量、释放角或重力与题给不符';
  if(/向右偏离竖直/u.test(s)&&giv.angleDeg<=0||/向左偏离竖直/u.test(s)&&giv.angleDeg>=0)
    return '两杆初始偏转方向须与题面一致';
  const bySide=['左','右'].map(side=>s.match(new RegExp(side+'(?:边|侧)?杆([^；;。]*?)(?=[；;。]|$)','u'))?.[1]);
  const fromEnd=String.raw`(?:距|离)(?:同一端|同端|该端|这一端|其一端|杆端|上端|一端)(?:沿杆)?`;
  const fromCom=String.raw`(?:支点|铰点|转轴)(?:到|距)(?:杆的)?质心(?:的距离)?`;
  const unit=String.raw`(厘米|cm|米|m)(?![a-z/])`;
  const tip=/端铰|(?:端点|一端|杆端|上端)(?:处)?铰接|(?:在|绕)(?:杆的?)?(?:一端|端点|杆端)/u;
  const sourceD=clause=>{
    const end=read(clause,fromEnd,unit),com=read(clause,fromCom,unit);
    const a=end?L/2-Number(end[1])*distance(end[2]):tip.test(clause)?L/2:null;
    const b=com?Number(com[1])*distance(com[2]):null;
    if(a!=null&&b!=null&&!equals(a,b))return NaN;
    return a??b;
  };
  if(bySide.some(Boolean)){
    if(!bySide.every(Boolean))return '请同时明确左杆和右杆的铰点，不能猜测左右归属';
    if(bySide.some((c,i)=>!Number.isFinite(sourceD(c))||!equals(sourceD(c),byX[i].pivotDistance)))
      return '拟建左/右铰点与题给不符；“距端距离”不能写成“距质心距离”，也不能对调左右';
  }else{
    const end=read(s,fromEnd,unit);
    const expected=end&&tip.test(s)?[L/2,L/2-Number(end[1])*distance(end[2])]:[];
    if(expected.length!==2||!byX.map(p=>p.pivotDistance).sort((a,b)=>b-a).every((d,i)=>equals(d,expected[i])))
      return '请明确端铰和另一铰点距同一端的数值，不能把未指定的支点随便补上';
  }
  return null;
}

export function buoyantCubeSourceConflict(source,plan){
  const s=source.normalize('NFKC');
  const asked=/(?:两|二|2)(?:个|块|只)[^，。；]{0,18}(?:方块|立方块|立方体)|\btwo\s+(?:equal\s+)?cubes\b/iu.test(s)&&/浮|下沉|浸没|buoyan|float|sink/iu.test(s)&&/水|liquid|water/iu.test(s);
  if(!asked)return plan.agentBuoyantCubes?'请给出两个方块在静液中比较浮沉的完整文字题面。':null;
  if(!plan.agentBuoyantCubes)return '题面需要两块实际浮沉的方块，不能以球、压强探头、固定几何或空水槽代替。';
  const q=inspectBuoyantCubes(plan);
  if(q.issue)return q.issue;
  const [l,r]=q.rows,number=String.raw`\s*(?:[=:]|为|是)?\s*(\d+(?:\.\d+)?|\.\d+)\s*`;
  const metre=String.raw`(厘米|cm|米|m)(?![a-z/])`,density=String.raw`(?:kg|千克|公斤)\s*/\s*(?:m\s*\^?3|立方米)`;
  const munit=x=>/^(cm|厘米)$/iu.test(x)? .01:1;
  const compare=(tag,pre,unit,target)=>{
    for(const m of s.matchAll(new RegExp(pre+number+unit,'giu')))
      if(Math.abs(Number(m[1])*munit(m[2]||'')-target)>1e-7)return '拟建'+tag+'与原题明示值不一致。';
    return null;
  };
  const base=compare('两块边长',String.raw`(?:边长(?:各|均)?|edge (?:length)?)`,metre,l.block.size)||
    compare('槽体总高','(?:槽体总高|槽体高度)',metre,l.sy)||
    compare('槽长','(?:槽长|槽体长度)',metre,l.sx)||
    compare('槽宽','(?:槽宽|槽体宽度)',metre,l.sz)||
    compare('液体实际深度','(?:水深|液深)',metre,l.bounds.max[1]-l.bounds.min[1])||
    compare('初始质心水深',String.raw`(?:质心[^，；。;]{0,8}水面下|初始水面下|cent(?:er|re)[^,.;]{0,12}below the surface)`,metre,l.block.depth)||
    compare('重力',String.raw`\bg\s*(?==)`,String.raw`(?:m\s*/\s*s\s*\^?2|米\s*/\s*秒平方)`,plan.gravity)||
    compare('液体密度',String.raw`(?:水|液体|静水|water)(?:的)?\s*密度|\b(?:water|liquid) density\b`,density,l.rho)||
    compare('液体密度',String.raw`密度(?=\s*\d|\s*[=为])`,density+String.raw`\s*的(?:静|清|淡)?水`,l.rho);
  if(base)return base;
  const side=['左','右'].map(k=>s.match(new RegExp(k+'(?:边|侧)?(?:方|立方)?块[^；;。]{0,15}?密度'+number+density,'iu')));
  if(side.some(Boolean)&&(!side.every(Boolean)||side.some((m,i)=>Math.abs(Number(m[1])-q.rows[i].block.rho)>1e-7)))
    return '左右方块密度与题面不符；不能对调或把两个数赋到同一物体。';
  if(!side.some(Boolean)){
    const list=s.match(new RegExp('密度\\s*分别(?:是|为)?'+number+'(?:'+density+')?\\s*(?:和|与|、|/|,)'+number+density,'iu'));
    if(list&&[Number(list[1]),Number(list[2])].sort((a,b)=>a-b).some((v,i)=>Math.abs(v-[q.light.block.rho,q.heavy.block.rho][i])>1e-7))
      return '两块密度与题面分别给定的数值不符。';
  }
  return null;
}

// Do not let a convincing model title replace the explicit source conditions.
// Only the explicit three-role comparison is supported, not a one-car phase sequence.
export function classOrbitSourceConflict(source,plan){
  const s=source.normalize('NFKC'), relevant=/圆轨/.test(s)&&/椭圆|较低速度|亚圆速/.test(s)&&/同一中心|同一引力中心|共享中心/.test(s);
  if(!plan.orbitCompare)return relevant?'同一中心下的圆轨与亚圆速对照必须保留两独立试验粒子与共同初始半径。':null;
  const q=inspectClassOrbits(plan);if(q.issue)return q.issue;
  const body=s.replace(/(?:无|不计|没有)(?:空气)?(?:阻力|摩擦)|不施加(?:均匀重力|额外的力|空气阻力)|(?:互不施力|互不吸引|不加地板)/g,'');
  if(!relevant||!/(?:互不施力|互不吸引|互不作用)/.test(s)||!/切向/.test(s)||!/\+z|正z/i.test(s)||
     /(?:z\s*)?反向|径向速度|地板|风阻|空气阻力|相互吸引|相互碰撞|反作用|拖拽/.test(body))
    return '只允许静止中心、两试验粒子同向切入且互不施力；不得混入阻力、径向初速或互吸。';
  const n='\\s*([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))\\s*',
    val=(prefix,unit)=>s.match(new RegExp(prefix+n+unit,'iu'))?.[1],
    eq=(a,b)=>a!=null&&Math.abs(Number(a)-b)<1e-8;
  const g=val('\\bG\\s*=','m3\\s*/\\s*[(（]kg'), mu=val('[μµ]\\s*=','m3\\s*/\\s*s2');
  if(!eq(g,q.g)||!eq(mu,q.mu)||!eq(val('固定中心质量','(?:kg\\b|千克)'),q.c.mass)||
     !eq(val('初始半径','(?:m\\b|米)'),q.r)||!eq(val('圆轨粒子初速','m/s'),q.v)||
     !eq(val('(?:较慢|亚圆速)粒子初速','m/s'),q.w))
    return '中心质量、教学 G 与 μ、共同半径和两不同初速须逐项等于原题，不使用城市/地球等默认缩尺。';
  return null;
}

export function classLeverSourceConflict(source,plan) {
  const s=source.normalize('NFKC'), relevant=/杠杆|铰杆/.test(s)&&/左.{0,5}砝码/.test(s)&&/右.{0,5}砝码/.test(s);
  if(!plan.leverBalance)return relevant?'题面要求中心自由杠杆和两侧砝码，不能用固定摆件或单根复摆替代。':null;
  const q=inspectClassLever(plan);if(q.issue)return q.issue;
  const cleaned=s.replace(/(?:不锁杆|不锁死|不加外力|无轴摩擦|无阻尼)/g,'');
  if(!relevant||!/(?:中心|中央|中点|质心).{0,12}(?:自由|铰接|铰轴)/.test(s)||!/水平/.test(s)||!/静止/.test(s)||
     /锁(?:定|住|死)|(?:偏|非)中心|(?:向上|向下)?倾斜|预转|初速度|加外力|非水平|斜着|第三块|另加/.test(cleaned))
    return '只搭由水平静止释放、穿过梁中心的自由铰杆；锁杆、初倾或额外作用均不能放行。';
  const n='\\s*([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))\\s*',
    val=(prefix,unit)=>s.match(new RegExp(prefix+n+unit,'iu'))?.[1],
    eq=(a,b)=>a!=null&&Math.abs(Number(a)-b)<1e-8, kg='(?:kg\\b|千克|公斤)', m='(?:m\\b|米)';
  const [mb,ml,mr]=q.masses, [dl,dr]=q.arms;
  if(!eq(val('(?:杠杆梁|梁|杆)(?:质量)?',kg),mb)||!eq(val('左砝码(?:质量)?',kg),ml)||
     !eq(val('右砝码(?:质量)?',kg),mr)||!eq(val('左砝码[^。；]{0,25}?距(?:离)?(?:中心|支点|铰轴)',m),dl)||
     !eq(val('右砝码[^。；]{0,25}?距(?:离)?(?:中心|支点|铰轴)',m),dr))
    return '梁质量、左右砝码的质量和相对中心距离须与原文字逐项一致，不得调换。';
  const g=val('重力加速度(?:为|=)?','(?:m\\s*/\\s*s(?:2|\\^2)|米每二次方秒)');
  if(!eq(g??'9.81',Math.abs(plan.gravity)))return '重力须用题给值；未指定时只采用 9.81 m/s²。';
  return null;
}



// A fixed photogate is an observation, not a barrier or a joint. Name and bind
// each gate by the original text (world/cart identity, never current screen side).
function classCartGateReview(source,plan,left,right) {
  const clauses=source.replaceAll('−','-')
    .replace(/[,，]\s*(?=(?:光电门|光门|计时器)\s*[AB](?![a-z0-9])|[AB]\s*(?:号\s*)?(?:光电门|光门|计时器|门)|两(?:扇|道|个|只|座)?(?:光电)?门)/giu,';')
    .split(/[;；。！？!?]/u);
  const gateWord=/(?:光电门|光门|计时器|\bphotogates?\b)/iu;
  const common=/两(?:扇|道|个|只|座)?(?:光电)?门|两者(?:都|均)|(?:A\s*[、和与]\s*B)\s*(?:门|均|都)/iu;
  const idPattern=/(?:光电门|光门|计时器)\s*([AB])(?![a-z0-9])|(?<![a-z0-9])([AB])\s*(?:号\s*)?(?:光电门|光门|计时器|门)/giu;
  const refs=plan.cartPhotogateRefs, timers=plan.entities.filter(e=>e.type==='timer');
  const requested=clauses.some(c=>gateWord.test(c)&&!/(?:不要|不用|不放|不设|不加|取消)\s*(?:任何)?\s*(?:光电门|光门|计时器)/u.test(c));
  if(!requested)return refs||timers.length?{issue:'题面没有要求光电门，不会多建观测装置。'}:{gates:[]};
  const bad=issue=>({issue});
  const opticalGoal=source.replace(/(?:不测|不记录|无需测量|无需测|不要测量|不要测)(?:车体)?(?:遮光|挡光)(?:时长|时间)/gu,'');
  if(/(?:遮光|挡光)(?:时长|时间)|旗片|遮光片/u.test(opticalGoal))
    return bad('文字建场的光电门默认只计车心穿过，不会把它当遮光时长。请先搭普通双车门，选择计时器属性的「车体遮光时长」；当前使用对齐的箱形车体，不支持另挂旗片。');
  if(!refs||timers.length!==2)return bad('两扇计时门须明确为光电门 A、B，各绑定一辆指定小车；不能省掉门或用挡板替代。');
  const read=(re,text,keys,own)=>{
    const found=[...text.matchAll(re)];
    if(!found.length)return true;
    const scale=['cm','厘米'].includes(found[0][keys.length+1]?.toLowerCase()) ? .01 : 1;
    const n=keys.map((_,i)=>Number(found[0][i+1])*scale);
    return found.length===1&&keys.every((k,i)=>Number.isFinite(n[i])&&own[k]===undefined)&&keys.every((k,i)=>(own[k]=n[i],true));
  };
  const number=String.raw`\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*`, unit=String.raw`(cm\b|m\b|厘米|米)`;
  const value=(name)=>new RegExp(name+String.raw`\s*(?:=|:|为|取|各|均为)?`+number+unit,'giu');
  const properties={A:{},B:{},common:{}};
  for(const clause of clauses) {
    const labels=[...clause.matchAll(idPattern)].map(x=>(x[1]||x[2]).toUpperCase());
    const named=[...new Set(labels)];
    if(!gateWord.test(clause)&&!common.test(clause)&&!named.length)continue;
    if(/倾斜|旋转|横装|阻挡|挡住|刹停|挡板|加力|门间(?:隔|距)|相距|(?:距|离).{0,9}(?:起点|车)|弹簧/u.test(clause))
      return bad('这里的光电门是固定观测门，只能给世界 X/Y/Z 位置，不用于挡车、改变运动或使用相对距离。');
    const fields=/(?:开口?[宽高]|门宽|门高|高度|坐标|位置|(?:^|[^\w])[XYZ]\s*[=:为])/iu.test(clause);
    const aims=[...clause.matchAll(/(?:只(?:记录|计时|测量|测)|绑定(?:到)?|记录|检测|测量)\s*(?:给|在|到)?\s*([左右])(?:边的)?(?:小)?车/gu)].map(x=>x[1]);
    const targets=[...new Set(aims)];
    if(named.length>1&&(fields||targets.length))return bad('请分别写 A、B 的位置；若两门共同设置，另写「两门……」。不能猜门号和参数的对应。');
    const own=named.length===1?properties[named[0]]:properties.common;
    if(targets.length>1||(targets.length&&(/或|还是|任选|随便|任一/u.test(clause)||own.target&&own.target!==targets[0])))
      return bad('两门要给哪辆车计时？请明确写「两门都记录左车／右车」，或分别说明 A、B，不按画面左右猜。');
    if(targets.length)own.target=targets[0];
    const tuple=new RegExp(String.raw`(?:坐标|位置)(?:为|=|:)?\s*[\[(]`+number+','+number+','+number+String.raw`[\])]\s*`+unit,'giu');
    const vals={};
    const reads=[
      [tuple,['x','y','z']],
      ...['X','Y','Z'].map(k=>[value(String.raw`(?:^|[^\w])`+k),[k.toLowerCase()]]),
      [value('(?:开口宽(?:度)?|门宽)'),['width']],
      [value('(?:门(?:的)?高(?:度)?|开口高(?:度)?)'),['height']],
    ];
    const remainder=reads.reduce((rest,[re])=>rest.replace(re,''),clause);
    const orphan=new RegExp(number+unit+String.raw`(?!\s*/)|(?:^|[^\w])[XYZ]\s*[=:]|开口?[宽高]|门[宽高]`,'iu');
    if(reads.some(([re,keys])=>!read(re,clause,keys,vals))||
       (fields&&!Object.keys(vals).length)||orphan.test(remainder)||
       Object.keys(vals).some(k=>own[k]!==undefined))
      return bad('光电门位置或尺寸有冲突或缺单位；请给每扇门的 X/Y/Z（m 或 cm）和开口宽、门高。');
    if(named.length!==1&&(vals.x!=null||/坐标|位置/u.test(clause)))
      return bad('请分别指明门 A、B 的世界 X 位置；不猜它们的次序。');
    Object.assign(own,vals);
  }
  const labels=new Set(), index={左:left,右:right}, gates=[];
  for(const r of refs) {
    const entry=plan.entities[r.gate], label=entry?.name?.normalize('NFKC').match(/^(?:光电门|光门|计时器)\s*([AB])$|^([AB])\s*(?:号\s*)?(?:光电门|光门|计时器|门)$/iu);
    const mark=(label?.[1]||label?.[2])?.toUpperCase();
    if(!mark||labels.has(mark))return bad('拟建门号必须是两扇不同的 A、B；不能重复或漏门。');
    labels.add(mark);
    const local=properties[mark], shared=properties.common;
    if(Object.keys(local).some(k=>shared[k]!=null&&shared[k]!==local[k]))
      return bad('光电门 '+mark+' 的单独约定与两门共同约定冲突，请明确后再建。');
    const ask={...shared,...local}, target=index[ask.target];
    if(target==null)return bad('光电门 '+mark+' 给哪辆车计时？请写明左车或右车；不按相机或实体顺序猜。');
    if(target!==r.target)return bad('光电门 '+mark+' 绑定错车：原题要求'+ask.target+'车。原装置保持，不能改计另一辆。');
    const g=entry.given, fromModel=g.position?Object.fromEntries(['x','y','z'].map((k,i)=>[k,g.position[i]])):
      {x:g.positionX,y:g.positionY,z:g.positionZ};
    fromModel.width=g.width;fromModel.height=g.height;
    if(g.fixed!==1||entry.physics||entry.params||Object.keys(g).some(k=>!['fixed','position','positionX','positionY','positionZ','width','height'].includes(k))||
       Object.keys(fromModel).some(k=>ask[k]==null?fromModel[k]!=null:!Number.isFinite(fromModel[k])||Math.abs(ask[k]-fromModel[k])>1e-8))
      return bad('光电门 '+mark+' 的坐标、开口或门高与原文字不符；没给的值不得由模型填造。');
    const defaults=Object.keys(fromModel).filter(k=>ask[k]==null);
    const height=ask.height??.90, width=ask.width??.72, i=mark==='A'?0:1;
    const x=ask.x??(ask.target==='左'?[-1.30,-.40][i]:[.85,1.50][i]), y=ask.y??height/2, z=ask.z??0;
    const d=CLASS_CART_RAIL,m=.02;
    const goodX=ask.target==='左'?x>d.leftX+.025&&x<d.rightX-d.bodyX-.025:x>d.rightX+.025&&x<d.trackX/2-d.bodyX;
    if(!goodX||width<.2||width>3||height<.2||height>3||Math.abs(z)+d.bodyZ/2+m>width/2||Math.abs(y-d.centerY)+d.bodyY/2+m>height/2)
      return bad('光电门 '+mark+' 在该车的可观测路段之外、偏离轨道或开口太窄；保留原装置，请核对门位置和尺寸。');
    gates.push({label:mark,gate:r.gate,target,pos:[x,y,z],width,height,defaults});
  }
  if(Math.abs(gates[0].pos[0]-gates[1].pos[0])<.08)return bad('两道光电门太近或重合；请给不同的世界 X 位置。');
  return {gates:gates.sort((a,b)=>a.label.localeCompare(b.label))};
}

// The same-rail teaching collision is separate from the internal-spring lesson.
export function classCartImpactReview(source,plan) {
  const s=source.normalize('NFKC');
  const two=/(?:两|双|2)\s*(?:辆|台)?(?:小车|滑车)/u.test(s)||(/左(?:小)?车/u.test(s)&&/右(?:小)?车/u.test(s));
  if(!two||!/一维|正碰|追尾/u.test(s)||!/碰撞|正碰|追尾/u.test(s))return null;
  const fail=issue=>({issue}), number='([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))';
  const plain=s.replace(/(?:不加|没有|不用|不设)(?:弹簧|连杆|绳|挡板)(?:或(?:弹簧|连杆|绳|挡板))*/gu,'')
    .replace(/不(?:永久)?(?:粘连|黏连|粘住|黏住|连接)/gu,'')
    .replace(/(?:无|没有|不受)(?:任何)?(?:外部)?水平(?:外)?力/gu,'');
  if(!/(?:光滑水平|水平光滑|水平无摩擦)/u.test(s)||
     /弹簧|连杆|挡板|粘连|黏连|粘住|黏住|锁住|有摩擦|施加.{0,8}(?:冲量|外力|推力)|恒力|向左|(?:沿|向)\s*-x|侧向|斜碰|不同轨/u.test(plain))
    return fail('该对照只接受同一光滑水平轨道的两辆自由小车正碰，不加连接、外力或粘连。');
  const side=(word)=>{
    const clause=s.match(new RegExp(word+'(?:小)?车([^;；。]*)','iu'))?.[1];
    if(!clause)return null;
    const m=clause.match(new RegExp('(?:质量\\s*(?:为|=)?\\s*)?'+number+'\\s*(?:kg\\b|千克|公斤)','iu'));
    const v=clause.match(new RegExp('(?:初速度?|起始速度)\\s*(?:(?:沿|向)?\\s*\\+\\s*x|向右)?\\s*(?:为|=)?\\s*'+number+'\\s*(?:m\\s*/\\s*s\\b|米/秒|米每秒)','iu'));
    return m&&(v||/初始静止|初始时?静止|静止等待|原来静止|静止/u.test(clause))?[Number(m[1]),v?Number(v[1]):0]:null;
  };
  const left=side('左'),right=side('右');
  const coeff=[...s.matchAll(new RegExp('(?:恢复系数|弹性系数)\\s*(?:e\\s*)?(?:为|=)?\\s*'+number+'(?=\\s*(?:[，,；;。！？!?）)]|$))','giu'))];
  const e=coeff.length===1?Number(coeff[0][1]):NaN;
  if(!left||!right||!Number.isFinite(e)||e<0||e>1||left[0]<=0||right[0]<=0||left[0]>20||right[0]>20||
     left[1]<1||left[1]>4||right[1]!==0)
    return fail('请明确左右车质量（0–20 kg，不能为零）、左车沿 +x 初速 1–4 m/s、右车静止，以及两车共同恢复系数 e∈[0,1]。');
  if(plan.entities.filter(x=>x.type!=='timer').length!==3||plan.attaches?.length||plan.joint||plan.removals?.length||plan.motion||plan.cartRecoil||
    plan.G!=null||plan.flight||plan.emFamily||plan.contactLatch||Math.abs(plan.gravity-9.81)>1e-8)
    return fail('拟建必须恰为两车和一条水平轨面，无额外约束／力；此演示不更改默认重力。');
  const a=plan.entities.findIndex(x=>x.type==='box'&&/左/u.test(x.name||''));
  const b=plan.entities.findIndex(x=>x.type==='box'&&/右/u.test(x.name||''));
  const g=plan.entities.findIndex(x=>x.type==='ground');
  if(a<0||b<0||g<0||a===b)return fail('拟建缺少可对应的左车、右车和唯一水平轨面。');
  const near=(u,v)=>Number.isFinite(u)&&Math.abs(u-v)<1e-8;
  const only=(x,keys)=>Object.keys(x.given).every(k=>keys.includes(k));
  const [m,n]=[left,right];
  const pairOK=[[a,m],[b,n]].every(([i,[mass,v]])=>{
    const x=plan.entities[i],p=x.given;
    return only(x,['mass','fixed','friction','restitution','velocity'])&&
      (p.fixed===false||p.fixed===0)&&near(p.mass,mass)&&p.friction===0&&near(p.restitution,e)&&
      p.velocity?.length===3&&near(p.velocity[0],v)&&p.velocity[1]===0&&p.velocity[2]===0&&
      !x.physics&&!x.params;
  });
  const rail=plan.entities[g],r=rail.given;
  if(!pairOK||!only(rail,['fixed','friction','restitution'])||!(r.fixed===true||r.fixed===1)||r.friction!==0||
     (r.restitution!=null&&r.restitution!==0)||rail.physics||rail.params)
    return fail('左右质量、初速、共同恢复系数或无摩擦轨道与题面不符；不会创建或移动原装置。');
  const gates=classCartGateReview(s,plan,a,b);
  return gates.issue?gates:{spec:{left:a,right:b,track:g,e,...(gates.gates.length?{gates:gates.gates}:{})}};
}

export function cartRecoilSourceConflict(source,plan){
  const s=source.normalize('NFKC');
  const target=/(?:两|双|2)\s*(?:辆|台|个)?(?:质量不同的)?小车/.test(s)&&/弹簧/.test(s)&&/弹开|分开|相背/.test(s);
  if(!plan.cartRecoil)return target?'题面要求小车只靠内部压簧弹开，不能改成恒外力、碰撞或永久弹簧振子。':null;
  const q=inspectCartRecoil(plan);
  if(q.issue)return q.issue;
  const cleaned=s.replace(/(?:没有|不加|不施加|无|不受)(?:任何)?(?:水平)?(?:外力|推力|阻尼)|(?:不接、不拉|不拉|不粘|不相连|不固定|不系)/gu,'');
  if(!target||!/静止/.test(s)||!/光滑水平|水平光滑|水平无摩擦/.test(s)||!/夹|只推/.test(s)||!/只推不拉|不连接|不拴/.test(s)||
     /(?:给|施加|加上).{0,10}(?:初速度|外力|推力)|永久相连|固定端|接墙|地面接触摩擦|拉伸/.test(cleaned))
    return '仅搭两自由车同一光滑水平轨面、从静止释放、轻压簧只推不拉的对照；不能把外推或挂簧当成封闭两车。';
  const n='\\s*([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))\\s*';
  const read=(pre,unit)=>s.match(new RegExp(pre+n+unit,'iu'))?.[1];
  const eq=(x,v)=>x!=null&&Math.abs(Number(x)-v)<1e-8;
  const kg='(?:kg\\b|千克|公斤)', m='(?:m\\b|米)';
  if(!eq(read('左(?:小)?车(?:质量)?',kg),q.left.given.mass)||!eq(read('右(?:小)?车(?:质量)?',kg),q.right.given.mass)||
     !eq(read('原长',m),q.L)||!eq(read('压缩(?:量)?',m),q.dx)||!eq(read('劲度(?:系数)?(?:\\s*k\\s*=)?','N\\s*/\\s*m\\b'),q.k))
    return '请把左车质量、右车质量、弹簧原长、压缩量及 N/m 劲度与题面逐项对齐；不得交换对象或补假速度。';
  return null;
}

export function pointChargePairSourceConflict(source,plan){
  const s=source.normalize('NFKC');
  const relevant=/点电荷|point charges?/iu.test(s)&&/中点|midpoint|(?:双|两[个颗])点电荷/iu.test(s);
  if(!plan.pointChargePair)return relevant?'双点电荷中点比较必须保留两个固定场源和电荷单位，不能用两颗普通球代替。':null;
  const q=inspectPointChargePair(plan);
  if(q.issue)return q.issue;
  const cleaned=s.replace(/不(?:放|加|添加)(?:第三(?:个)?(?:电荷|场源)|试探电荷|电荷|物体|地板)|(?:不|无)额外(?:电场|物体)/gu,'');
  if(!relevant||!/(?:两个|两颗|双|2\s*[个颗])(?:固定)?点电荷/.test(s)||!/固定/.test(s)||!/真空/.test(s)||
     /第三|三个|试探电荷|额外电场|再加|移动|介质|随时间/.test(cleaned))
    return '此课堂比较只搭真空中两固定源及空中点，不能另加电源、介质、试探体或改坐标。';
  const n='\\s*([+\\-−]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))\\s*';
  const read=(pre,u)=>s.match(new RegExp(pre+n+u,'iu'))?.[1]?.replace('−','-');
  const eq=(v,x)=>v!=null&&Number.isFinite(Number(v))&&Math.abs(Number(v)-x)<1e-8;
  const unit='(?:m\\b|米)';
  const l=read('左(?:源|边)?\\s*x\\s*=\\s*',unit),r=read('右(?:源|边)?\\s*x\\s*=\\s*',unit);
  const y=read('\\by\\s*=\\s*',unit),z=read('\\bz\\s*=\\s*','(?:m\\b|米)?(?![\\d.])');
  const values=[...s.matchAll(new RegExp(n+'(nC|µC|μC|mC|pC|C)(?![A-Za-z/])','giu'))];
  if(values.length!==1||values[0][2].toLowerCase()!=='nc'||!eq(values[0][1],q.Q*1e9))
    return '请明示两源同量正电荷（nC，纳库仑）；不能把 µC、C 或错误的 SI 换算当成同一值。';
  if(!eq(l,q.lp[0])||!eq(r,q.rp[0])||!eq(y,q.lp[1])||!eq(z,q.lp[2]))
    return '请明示左右 x 与共同 y、z；拟建坐标与题面不一致，不能偷偷移动任何一个源。';
  return null;
}

export function elevatorScaleSourceConflict(source,plan){
  const s=source.normalize('NFKC');
  const requested=/电梯|elevator/iu.test(s)&&/秤|称重|视重|支持力|scale|weight/iu.test(s);
  if(!plan.elevatorScale)return requested?'电梯称重需可移动秤面和真实接触；不能用静止方块或预填的秤读数代替。':null;
  const q=inspectElevatorScales(plan);
  if(q.issue)return q.issue;
  const clean=s.replace(/(?:只靠|仅靠)接触|(?:不|不用|不要|没有|不加|无)(?:额外)?(?:地板|地面|外力|连接|焊接|固定住|锁定)/gu,'');
  if(!requested||!/(?:三[个组部台座]|3\s*[个组部台座])/.test(s)||!/并排|独立|对照/.test(s)||
     /分阶段|先后|依次经历|单部|单个电梯|自由落体|失重|弹簧|额外外力|施加|焊接|锁定|固定住|地板|地面/.test(clean))
    return '目前只搭三个独立同期的电梯秤对照，不把同一电梯分阶段、失重或额外装置改成这个场景。';
  const n='\\s*([+\\-−]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))\\s*';
  const mps='(?:m\\s*\\/\\s*s|米\\/秒)', ms2=mps+'(?:\\^?2|平方)';
  const grab=(str,key,unit)=>str.match(new RegExp(key+n+unit,'iu'))?.[1]?.replace('−','-');
  const eq=(v,x)=>v!=null&&Number.isFinite(Number(v))&&Math.abs(Number(v)-x)<1e-8;
  const mass=[...s.matchAll(new RegExp(n+'(?:kg|千克|公斤)(?![A-Za-z/])','giu'))];
  if(!mass.length||mass.some(m=>!eq(m[1],q.mass))||!eq(grab(s,'\\bg\\s*=\\s*',ms2),q.g)||
     !eq(grab(s,'初始(?:共同|均|都)?(?:以)?向上(?:速度)?',mps+'(?![0-9^])'),q.v0)||
     !eq(grab(s,'(?:比较|观察|运行)', '(?:s\\b|秒)'),q.duration))
    return '请明确各砝码同质量、g、同一向上初速和比较时长；拟建值必须与题面一致。';
  const parts=['左','中','右'].map(side=>s.match(new RegExp(side+'(?:边|侧|组|面)?(?:的)?(?:秤|电梯)[^，,；;。]*','u'))?.[0]??'');
  const left=grab(parts[0],'(?:加速度(?:为)?向上|向上加速(?:度)?(?:为)?)',ms2),
    right=grab(parts[2],'(?:加速度(?:为)?向下|向下(?:加速(?:度)?(?:为)?|加速度(?:为)?))',ms2);
  if(!eq(left,q.rows[0].ay)||!/向上匀速/.test(parts[1])||!eq(right,-q.rows[2].ay))
    return '请明确左秤向上加速、中秤向上匀速、右秤加速度向下及大小；速度方向不等于加速度方向。';
  return null;
}

export function rollingPairReview(source,plan) {
  const s=source.normalize('NFKC');
  const solid=/(?:实心圆柱|\bsolid cylinder\b)/iu,hoop=/(?:薄圆?环|\bthin (?:hoop|ring)\b)/iu;
  if(!solid.test(s)||!hoop.test(s)||!/(?:斜坡|斜面|\bincline\b)/iu.test(s)||
     !/(?:滚动|滚下|\broll(?:ing)?\b)/iu.test(s)||/实心球|空心球|\b(?:solid|hollow) sphere\b/iu.test(s))return null;
  const q=inspectRollingPair(plan),fail=issue=>({issue});
  if(q.issue)return fail(q.issue);
  const number=String.raw`\s*(?:[=:]|为|是)?\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))\s*`;
  const metre=String.raw`(厘米|cm|米|m)(?![a-z/])`,kg=String.raw`(千克|公斤|kg|克|g)(?![a-z/])`;
  const v=q.solid.given,g=q.ramp.given;
  const scale=unit=>({'厘米':.01,cm:.01,克:.001,g:.001})[unit.toLowerCase()]??1;
  const check=(label,key,unit,fit)=>{
    for(const [,raw,u] of s.matchAll(new RegExp(key+number+'(?:'+unit+')','giu')))
      if(Math.abs(Number(raw.replace('−','-'))*scale(u??'')-fit)>1e-7)return '拟建'+label+'与题给明示值不同，不能静默替换。';
    return null;
  };
  const issue=check('两体质量',String.raw`(?:质量(?:各|均|同为)?|\bmass\b|\bm\s*(?==))`,kg,v.mass)||
    check('外半径',String.raw`(?:外?半径(?:各|均|同为)?|\bradius\b|\bR\s*(?==))`,metre,v.radius)||
    check('轴向宽度',String.raw`(?:轴向宽度(?:各|均|同为)?|轴向厚度(?:各|均)?|axial width)`,metre,v.height)||
    check('斜面倾角','',String.raw`(°|度|degrees?\b)`,g.angleDeg)||
    check('沿坡长度',String.raw`(?:沿坡(?:总?长(?:度)?)|坡面长(?:度)?|slope length)`,metre,g.length)||
    check('坡宽',String.raw`(?:坡(?:面)?宽|(?<!轴向)宽(?:度)?(?!度)|slope width)`,metre,g.width)||
    check('重力',String.raw`\bg\s*(?==)`,String.raw`m\s*/\s*s\s*\^?2`,plan.gravity)||
    check('摩擦系数',String.raw`(?:μ|\bmu\b|摩擦系数|friction coefficient)`,'',q.mu);
  if(issue)return fail(issue);
  if(q.mu+1e-8<q.required||/(?:光滑|没有摩擦|无摩擦|忽略摩擦|不计摩擦|frictionless)/iu.test(s))
    return fail('摩擦不足，不能按纯滚动建场。实心柱需 μ≥'+(Math.tan(q.theta)/3).toFixed(3)+'，薄环需 μ≥'+q.required.toFixed(3)+'；滑动时 v≠ωR，两体加速度不再按纯滚动公式。');
  if(/不同(?:的)?(?:质量|半径|轴向宽度)|(?:施加|给予|以).{0,16}(?:初速度|初角速度|外力|推力)|沿坡距|距坡(?:顶|底)/iu.test(s))
    return fail('本对照须保持两体几何与条件相同，并同一顶端起点静止释放；题面要求了不同条件。');
  const lanePattern=word=>new RegExp('(?:'+word+')(?:方|排|侧)?(?:的)?(?:车道)?[^，。；;]{0,3}(实心圆柱|薄圆?环)','u');
  const near=s.match(lanePattern('前')),far=s.match(lanePattern('后'));
  if(near&&far&&solid.test(near[1])===solid.test(far[1]))return fail('前后车道归属冲突，请明确两个物体各用一条车道。');
  return {spec:{solidNear:near?solid.test(near[1]):far?!solid.test(far[1]):true}};
}

// Defend topology before accepting a generic two-hanging fixed-axis solution.
export function pulleySourceConflict(source, plan) {
  const s=source.normalize('NFKC'), es=plan.entities??[];
  const wheels=es.filter(e=>e.type==='pulley'), loads=es.filter(e=>e.type==='sphere'||e.type==='box');
  const fixedPair=wheels.length===1&&loads.length===2;
  const atwood=plan.kind==='atwood'||fixedPair;
  const movable=/(?:可动|动|移动|活动)滑轮|moving pulley|movable pulley/iu.test(s.replace(/(?:不是|不用|没有|无)\s*(?:可动|动|移动|活动)滑轮/gu,''));
  const tabletop=/桌面|台面|\btable(?:top)?\b/iu.test(s)&&/滑动|滑块|slides?|sliding/iu.test(s);
  if(atwood&&movable) return '可动滑轮有多段承重绳，不能用两端等程的定滑轮代替';
  if(atwood&&tabletop&&/悬挂|悬垂|hanging/iu.test(s))return '题面一端沿桌面滑动、一端悬挂，不能用两侧竖直的定滑轮代替';
  if(!/定滑轮|固定轴|fixed(?:-axis)? pulley/iu.test(s)||!/(?:两端|两侧).{0,10}悬挂|两(?:侧|个)悬挂|both sides.{0,15}hang/iu.test(s))return null;
  if(!fixedPair)return '题面要求一个定滑轮和两侧悬挂体，拟建场景缺件或类型不对';
  const [wheel]=wheels, w=wheel.given??{}, [left,right]=loads;
  const n=String.raw`\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))\s*`;
  const literal=(pre,unit)=>s.match(new RegExp(pre+n+unit,'u'))?.[1]?.replace('−','-');
  const mismatch=(raw,v)=>raw!=null&&(!Number.isFinite(v)||Math.abs(Number(raw)-v)>1e-8*Math.max(1,Math.abs(v)));
  const kg=String.raw`kg\b`, m=String.raw`m\b`;
  const chooseSide=(e,side)=>e.given?.position?.[0] != null&&Number.isFinite(w.position?.[0])
    ? Math.sign(e.given.position[0]-w.position[0])===side : true;
  if(!chooseSide(left,-1)||!chooseSide(right,1))return '悬挂体的位置与左右两侧不一致，不能把它们绑到同一侧或交换位置';
  for(const [key,prefix,unit,v] of [
    ['左侧悬挂质量',String.raw`\bm_?1\s*=\s*`,kg,left.given?.mass],
    ['右侧悬挂质量',String.raw`\bm_?2\s*=\s*`,kg,right.given?.mass],
    ['滑轮质量',String.raw`\bM\s*=\s*`,kg,w.mass??wheel.physics?.mass],
    ['滑轮半径',String.raw`\bR\s*=\s*`,m,w.radius],
    ['重力',String.raw`\bg\s*=\s*`,String.raw`m\s*/\s*s(?:\^)?2\b`,plan.gravity],
  ])if(mismatch(literal(prefix,unit),v))return '拟建'+key+'与题面给定值不一致';
  const inertia=wheel.physics?.inertia;
  const iz=inertia?.tensor?.[2]?.[2]??inertia?.value;
  const givenI=literal(String.raw`\bI\s*=(?:[^。；()=]{1,60}=)?`,String.raw`kg\s*[·⋅*]?\s*m(?:\^)?2\b`);
  if(givenI!=null && (Number(givenI)<=0 || wheel.params?.massivePulley!==true || mismatch(givenI,iz)))
    return '题面明示的滑轮转动惯量未保留；不能用理想轻滑轮或别的惯量代替';
  if(wheel.params?.massivePulley===true&&(wheel.params.noSlip===false||Math.abs(wheel.params.bearingFriction??0)>1e-9))
    return '当前带质量定滑轮仅支持绳轮无打滑、轴承无摩擦；不能代换';
  if(/(?:由|从)静止释放/u.test(s)&&[wheel,left,right].some(e=>[...(e.given?.velocity??[]),...(e.given?.angvel??[])].some(v=>v!==0)))
    return '题面从静止释放，不允许给绳轮或悬挂体添加初速度';
  const R=w.radius??.3, py=w.position?.[1]??3;
  if(loads.some(e=>Array.isArray(e.given?.position)&&e.given.position[1]>
       py-R-(e.type==='sphere'?(e.given.radius??.12):((e.given.height??e.given.length??.24)/2))-.01))
    return '悬挂体顶端超出定滑轮下缘，绳段无法按题给位置建立，不能擅自移动';
  return null;
}

// Just the ordinary planar cradle requested with one end-ball spring. Do not
// invent an alternative connection when the intent or geometry is incomplete.
export function cradleSpringReview(source, plan) {
  const text=source.normalize('NFKC');
  if(!/牛顿摆/u.test(text)||!/弹簧/u.test(text))return null;
  const lastBall=/(?:最后|末尾|末端)(?:的|一|1)?(?:个|颗)?(?:摆|小)?球/u;
  const firstBall=/(?:第一|最前)(?:个|颗)?(?:摆|小)?球/u;
  // 教师常把「弹簧接末球」与「拉开首球再释放」分开说。纯释放分句不指定弹簧端点；
  // 仍保留任何含连接动作的分句，避免把真正的二选一或接错球当成明确要求。
  const springText=text.split(/[，。！？；、,!?;\n]/u).filter(clause =>
    /弹簧|固定|接|连|挂|拴|绑/u.test(clause) ||
    !/拉开|拉起|抬起|拨开|提起|释放|放手|松手|放开/u.test(clause)).join('；');
  const last=lastBall.test(springText), first=firstBall.test(springText);
  const fail=issue=>({issue});
  if(!last&&!first)return (lastBall.test(text)||firstBall.test(text))
    ? fail('拉开或释放的球不等于弹簧连接点；请另说弹簧是接第一个球还是最后一个球') : null;
  if(last&&first)return fail('弹簧要接哪个摆球还不明确；请只指定第一个球或最后一个球');
  if(/(?:另一端|另外一端|自由端).{0,7}(?:悬空|自由|不接|不固定|不要固定)/u.test(text))
    return fail('当前可运行的弹簧需要两个实际连接点，不能把题面要求的悬空端偷偷改成固定点');
  const es=plan.entities??[], links=plan.attaches??[], balls=es.map((e,i)=>({e,i})).filter(x=>x.e.type==='sphere');
  const finite=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
  const n=balls.length, specified=text.match(/([2-8二两三四五六七八])\s*(?:个|颗)?球(?:的)?牛顿摆|牛顿摆\s*(?:用|含|有)\s*([2-8二两三四五六七八])\s*(?:个|颗)?球/u);
  const nText=specified?.[1]??specified?.[2], nAsked=({二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8})[nText]??Number(nText);
  const fixed=e=>e?.type==='box'&&(e.given?.fixed===1||e.given?.fixed===true||e.physics?.body==='fixed');
  if(n<3||n>7||(nText&&nAsked!==n))return fail('拟建摆球数量与题面不符，或不在当前支持的三至七球范围');
  if(plan.joint||plan.motion||plan.emFamily||plan.removals?.length||
     es.some(e=>!finite(e.given?.position)||(e.type!=='sphere'&&!fixed(e))))return fail('牛顿摆需要位置明确的独立摆球、固定吊点和支座，不能混入其他装置');
  if(balls.some(({e})=>e.given?.fixed||e.physics?.body==='fixed'||e.physics?.body==='none')||
     new Set(es.map(e=>e.name)).size!==es.length)return fail('每个摆球必须可动，并能由名称和位置唯一定位');
  balls.sort((a,b)=>a.e.given.position[0]-b.e.given.position[0]);
  if(balls.some((x,i)=>i&&x.e.given.position[0]-balls[i-1].e.given.position[0]<.04))
    return fail('无法从左到右区分各摆球，不会猜弹簧要接到哪一个');
  const wanted=balls[last?n-1:0].i, endName=last?'最后一个球':'第一个球';
  const rope=links.filter(x=>x.type==='rope'), springs=links.filter(x=>x.type==='spring');
  if(rope.length!==n)return fail('每个摆球都需要一根独立的悬挂绳；绳数与球数不符');
  if(springs.length!==1||links.length!==n+1)return fail('必须有一根可识别两端的弹簧，不能补接其他关系或留下空端点');
  const pair=s=>[s.from,s.to];
  const spr=springs[0], sp=pair(spr);
  if(!sp.includes(wanted))return fail('题面指定弹簧连接'+endName+'，拟建关系指向了别的摆球');
  const anchor=sp.find(i=>i!==wanted);
  if(!fixed(es[anchor]))return fail('弹簧另一端未绑定可辨认的独立固定支座');
  const used=new Set(), distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  for(const r of rope){
    const endpoints=pair(r), ball=endpoints.find(i=>es[i]?.type==='sphere'), mount=endpoints.find(i=>fixed(es[i]));
    if(ball==null||mount==null||mount===anchor||used.has(ball))return fail('每根悬挂绳只能连接一个摆球和其上方固定吊点，不能重连同一摆球或占用弹簧支座');
    used.add(ball);
    const bp=es[ball].given.position, mp=es[mount].given.position, length=distance(bp,mp);
    if(bp[1]>=mp[1]||!Number.isFinite(length)||length<.1||!Number.isFinite(r.length)||Math.abs(length-r.length)>.035)
      return fail('拟建绳长与球到上方吊点的距离不一致；拒绝接错或强行拉到别处');
  }
  if(!(Number.isFinite(spr.stiffness)&&spr.stiffness>0&&Number.isFinite(spr.restLength)&&spr.restLength>=.1))
    return fail('弹簧缺少有效的原长或劲度，不能按假结果创建');
  const assumed=!/(?:另[一1]?端|另外一端).{0,12}(?:固定|支座|墙|固定点)|(?:固定支座|固定点|墙).{0,5}(?:接|连)弹簧/u.test(text);
  return {
    n, endName, ball:es[wanted].name, anchor:es[anchor].name,
    edges:links.map(l=>({type:l.type,names:pair(l).map(i=>es[i].name)})),
    notice:assumed?'题面未指定弹簧另一端；本次演示暂接独立固定支座。确认后才创建。':'另一端接题面指定的独立固定支座。'
  };
}

export function linearDragPairSourceConflict(source, plan) {
  const s=source.normalize('NFKC');
  const pair=/(?:两|两个|两颗|双|2个|2颗)(?:个|颗)?(?:相同的?|同样的?)?(?:小)?球/u.test(s)
    && /下落|自由落体|落球/u.test(s);
  const clean=/(?:真空|无(?:空气)?阻力|不计(?:空气)?阻力|忽略空气阻力)/u;
  const linear=/(?:线性(?:空气)?阻力|阻力.{0,9}与速度成正比|F\s*=\s*[-−]\s*b\s*v)/iu;
  const d=plan.linearDragPair;
  if(!pair||!clean.test(s)||!linear.test(s))
    return d ? '双球下落对照需要明确一侧无阻力、另一侧有线性阻力，以及系数 b' : null;
  const parts=s.split(/(?=(?:左|右)(?:边|侧|球))/u);
  const side=key=>{
    const m=parts.filter(x=>x.startsWith(key)&&/^[左右](?:边|侧|球)/u.test(x));
    return {vac:m.some(x=>clean.test(x)),drag:m.some(x=>linear.test(x))};
  };
  const l=side('左'),r=side('右');
  const left=l.drag&&!l.vac&&r.vac&&!r.drag, right=r.drag&&!r.vac&&l.vac&&!l.drag;
  if(left===right)return '请明确指定哪一侧是真空、哪一侧有线性阻力，不能替你挑左右';
  if(/平方阻力|阻力.{0,8}(?:速度平方|速度的平方)/u.test(s))return '本对照只支持一种线性阻力，不可叠加平方阻力';
  if(/(?:加上?|设置|放置|碰到|落到)\s*(?:一个|一块)?\s*(?:地板|地面|平台)/u.test(s.replace(/(?:不|不要|不用|不需要)\s*(?:加上?|设置|放置)\s*(?:一个|一块)?\s*(?:地板|地面|平台)/gu,'')))
    return '当前比较只测空中的自由下落，不会自动加入地板或地面接触';
  if(!d)return '回包缺少双球阻力对照结构，不能按普通对撞或两球同样下落代替';
  if(d.resisted!==(left?'left':'right'))return '拟建线性阻力加在了错误的一侧；真空球必须保留无阻力';
  const S=String.raw`\s*(?:[=:]|为|取)?\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))\s*`;
  const read=(p,u)=>s.match(new RegExp(p+S+u,'iu'))?.[1]?.replace('−','-');
  const bad=(a,v)=>a!=null&&(!Number.isFinite(v)||Math.abs(Number(a)-v)>1e-8);
  const coeff=read(String.raw`(?:\bb|阻力系数)`,String.raw`kg\s*/\s*s\b`);
  if(coeff==null||bad(coeff,d.bKgPerSec))return '请核对题面 b（kg/s）；两球对照不会默认或改写系数';
  if(bad(read(String.raw`(?:质量|\bm)`,'kg\\b'),d.mass))return '两个球的质量与题面不符';
  if(bad(read(String.raw`(?:初始高度|释放高度|高度)`,'(?:米|m\\b)'),d.height))return '两个球的共同释放高度与题面不符';
  if(bad(read(String.raw`\bg`,String.raw`m\s*/\s*s(?:\^)?2\b`),plan.gravity))return '拟建重力与题面不符';
  return null;
}

// Resolve only unambiguous labelled fresh/salt pairs. A source clause can also
// deliberately swap instruments; the teacher's two explicit assignments win.
export function pressurePairBindingReview(source, plan) {
  const s=String(source||'').normalize('NFKC');
  if(!/淡水/u.test(s)||!/海水/u.test(s)||!/静水|静压|表压/u.test(s))return null;
  const es=plan.entities||[], refs=plan.pressureTankRefs;
  if(es.length!==4||refs?.length!==2||new Set(refs.map(r=>r.probe)).size!==2||new Set(refs.map(r=>r.tank)).size!==2)return null;
  const fluid=new Set(['海水','淡水']), roles=new Map(), typed=(q,type)=>{
    if(q?.type!==type)return null;
    const matches=[...fluid].filter(f=>String(q.name||'').includes(f));
    return matches.length===1?matches[0]:null;
  };
  for(const r of refs){
    const f=typed(es[r.probe],'pressureProbe'),owned=typed(es[r.tank],'tank');
    if(!f||!owned||roles.has(f))return null;
    roles.set(f,{r,owned});
  }
  if(new Set([...roles.values()].map(q=>q.owned)).size!==2)return null;
  const stated=new Map();
  for(const clause of s.split(/[，。；、,;!！?？\n]/u)){
    const m=clause.trim().match(/^(海水|淡水)探头\s*(?:(?:只|仅)\s*(?:测(?:量)?|绑定(?:到)?)|(?:放在|装在|位于|在))\s*(海水|淡水)槽$/u);
    if(!m)continue;
    if(stated.has(m[1])&&stated.get(m[1])!==m[2])
      return {issue:'题面给「'+m[1]+'探头」指定了两个不同水槽；请用一句话确认分别测哪一槽，不能猜'};
    stated.set(m[1],m[2]);
  }
  if(stated.size===2&&new Set(stated.values()).size!==2)
    return {issue:'题面把两只探头指定给同一个槽；此独立双槽对照需每槽一个，请先确认各自归属'};
  const expected=f=>stated.get(f)??(stated.size===1?[...fluid].find(x=>x!==[...stated.values()][0]):f);
  const wrong=[...roles].filter(([f,q])=>q.owned!==expected(f));
  if(!wrong.length)return null;
  const issue=wrong.map(([f,q])=>{
    const target=es[refs.find(r=>typed(es[r.tank],'tank')===expected(f)).tank].name;
    return '「'+es[q.r.probe].name+'」在原案连到「'+es[q.r.tank].name+'」'+
      (stated.size?'，按题面应连「'+target+'」':'，与名称所指的「'+target+'」不一致');
  }).join('；');
  if(stated.size!==2)return {issue:issue+'。还不能确认是否特意对调，请分别写明两只探头各测哪只槽，再审题'};
  const next=refs.map(r=>({probe:r.probe,tank:refs.find(x=>typed(es[x.tank],'tank')===expected(typed(es[r.probe],'pressureProbe'))).tank}));
  const labels=next.map(r=>es[r.probe].name+' → '+es[r.tank].name).join('；');
  return {issue,refs:next,labels};
}

// Only the explicit fresh/salt comparison can use the source-side check.
export function pressurePairSourceConflict(source, plan) {
  const s=source.normalize('NFKC');
  const two=/淡水/u.test(s)&&/海水/u.test(s)&&/静水|静压|表压/u.test(s);
  if(!two)return null;
  const binding=pressurePairBindingReview(source,plan);
  if(binding?.issue)return binding.issue;
  const tanks=(plan.entities||[]).filter(e=>e.type==='tank');
  if(tanks.length!==2||!plan.pressureTankRefs||!plan.agentPressureProbes)return '题面比较独立淡水和海水的静压，须保留两个槽及各自探头，不能混成同一槽';
  const decimal=String.raw`\s*([0-9]+(?:\.[0-9]+)?|\.[0-9]+)\s*`;
  const density=fluid=>s.match(new RegExp(fluid+String.raw`[^，。、；;]{0,24}?(?:密度|[ρΡ])\s*(?:[=:]|为)?`+decimal+String.raw`kg\s*/\s*m(?:\^)?3\b`,'u'))?.[1];
  for(const [fluid,tank] of [['淡水',tanks.find(e=>/淡水/u.test(e.name))],['海水',tanks.find(e=>/海水/u.test(e.name))]]){
    const expected=density(fluid);
    if(!tank||expected!=null&&Math.abs(Number(expected)-tank.given.density)>1e-8)return '拟建的'+fluid+'槽或密度与题面不一致';
  }
  const h=s.match(new RegExp(String.raw`(?:同深|水面下|相同深度|探头都在)\s*(?:为|[=:])?`+decimal+String.raw`(?:m\b|米)`,'u'))?.[1];
  if(h!=null&&plan.pressureTankRefs.some(r=>Math.abs((plan.entities[r.probe]?.given?.probeDepth??Infinity)-Number(h))>1e-8))
    return '两个静压探头的水面下深度须按题面一致，不能悄悄换深度';
  if(/水平位置分别取各自槽的中心/u.test(s))for(const r of plan.pressureTankRefs){
    const probe=plan.entities[r.probe], tank=plan.entities[r.tank], g=probe?.given, pos=tank?.given?.position;
    if(!g||!pos)continue;
    const x=g.position?.[0]??g.positionX??pos[0], z=g.position?.[2]??g.positionZ??pos[2];
    if(Math.hypot(x-pos[0],z-pos[2])>.001)
      return '题面明确取槽中心：「'+probe.name+'」应在「'+tank.name+'」的水平中心 x='+pos[0].toFixed(3)+' m，z='+pos[2].toFixed(3)+' m；复核前不移位';
  }
  return null;
}

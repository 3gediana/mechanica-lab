// Bounded contract: planar straight ramp, smooth table, one stick contact, one spring.
const pairs=[['exit-ramp','ramp','incoming'],['stick','incoming','waiting'],['activate-spring','waiting','spring']];
export function validateStaged(raw) {
 const kinds={ramp:'ramp',table:'ground',incoming:'box',waiting:'box',spring:'spring'};
 const symbols=['mIncoming','mWaiting','theta','D','muRamp','k','xCompression'];
 if(raw?.kind!=='staged-track@1'||!Array.isArray(raw.entities)||raw.entities.length!==5||!Array.isArray(raw.actions)||raw.actions.length!==3)
  throw Error('需要 5 个明确对象和 3 个严格有序触发');
 const entities={};const ids=new Set;
 for(const e of raw.entities){
  if(!e||!Object.hasOwn(kinds,e.role)||entities[e.role]||e.type!==kinds[e.role]||typeof e.id!=='string'||!/^[a-z0-9_-]{1,30}$/i.test(e.id)||ids.has(e.id))throw Error('实体角色、组件类型或 ID 无效');
  if(typeof e.evidence!=='string'||!e.evidence.trim()||e.evidence.length>250)throw Error('实体缺题意依据');
  ids.add(e.id);entities[e.role]={id:e.id,type:e.type,evidence:e.evidence};
 }
 if(raw.regions?.ramp!=='kinetic-friction'||raw.regions?.table!=='smooth'||raw.initial?.incoming!=='rest-on-ramp'||raw.initial?.waiting!=='rest-on-table')throw Error('摩擦必须只在斜坡，两块须由静止出发');
 const actions=pairs.map(([kind,a,b],i)=>{const v=raw.actions[i];if(v?.kind!==kind||v.from!==entities[a].id||v.to!==entities[b].id||typeof v.evidence!=='string'||!v.evidence.trim()||v.evidence.length>250)throw Error('事件顺序或对象 ID 不匹配');return {kind,from:v.from,to:v.to,evidence:v.evidence};});
 if(!raw.symbols||Object.keys(raw.symbols).length!==symbols.length||!symbols.every(k=>typeof raw.symbols[k]==='string'&&raw.symbols[k].length<=32&&raw.symbols[k].trim()))throw Error('原题符号不齐，不补数');
 return {entities,actions,symbols:{...raw.symbols}};
}
// Explicit user opt-in example values; independent of symbolic input fields.
export const example=Object.freeze({m:1,mi:2,mw:1,D:1,theta:Math.PI/6,g:9.8,mu:.15,k:27,gap:1,gap2:.8,springRest:3});
export function runStaged(R,p=example){
 const {mi,mw,D,theta,g,mu,k,gap,gap2,springRest}=p,dt=1/480;
 const a=g*(Math.sin(theta)-mu*Math.cos(theta));if(!(a>0))throw Error('示意条件下不会沿题设方向入台');
 const v=Math.sqrt(2*a*D),u=mi*v/(mi+mw),t1=v/a,t2=t1+gap/v,t3=t2+gap2/u;
 // This world is created only when a running timeline reaches the spring.
 function startSpring(){
  const world=new R.World({x:0,y:0,z:0});world.timestep=dt;
  const mover=world.createRigidBody(R.RigidBodyDesc.dynamic().setLinvel(u,0,0).setAdditionalMass(mi+mw).setCanSleep(false));
  const anchor=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(springRest,0,0));
  const zero={x:0,y:0,z:0};
  const joint=world.createImpulseJoint(R.JointData.spring(springRest,k,0,zero,zero),mover,anchor,true);
  if(!joint)throw Error('Rapier 拒绝建弹簧关节');
  const samples=[{x:0,v:u}], n=Math.ceil(Math.PI/2/Math.sqrt(k/(mi+mw))/dt*2);
  for(let i=1;i<=n;i++){world.step();const z={x:mover.translation().x,v:mover.linvel().x};samples.push(z);if(z.v<=0)break;}
  world.free();if(samples.at(-1).v>0)throw Error('未采到第一次压缩极值');
  return samples;
 }
 const lengths={horizontal:D*Math.cos(theta),height:D*Math.sin(theta)}, offset=.4;
 return {p,a,v,u,t1,t2,t3,dt,lengths,offset,startSpring,
  pxBefore:mi*v,pxAfter:(mi+mw)*u,energyBefore:.5*mi*v*v,energyAfter:.5*(mi+mw)*u*u};
}

/** Visual support envelope only: does not alter the hybrid timeline or its spring world. */
export function stagedSupportPose(x, theta, H, hw=.2, hh=.18, tableY=.6) {
 const c=Math.cos(theta);
 // Begin to rotate when the leading bottom corner reaches the seam.
 const lead=hw*c-hh*Math.sin(theta);
 const u=Math.max(0,Math.min(1,(x+lead)/(lead+hw)));
 const angle=-theta*(1-u*u*(3-2*u));
 const ca=Math.cos(angle),sa=Math.sin(angle);
 const surface=px=>tableY+Math.max(0,Math.min(H,-px*Math.tan(theta)));
 const corners=[];
 let centerY=-Infinity;
 for(const dx of [-hw,hw])for(const dy of [-hh,hh]){
  const px=x+dx*ca-dy*sa, offsetY=dx*sa+dy*ca;
  const required=surface(px)-offsetY;
  corners.push({x:px,offsetY,surface:surface(px)});
  centerY=Math.max(centerY,required);
 }
 return {angle,centerY,corners:corners.map(({x,offsetY,surface})=>({x,y:centerY+offsetY,surface}))};
}

// Negligible-mass guided plate, purely visual: front is the very same contact plane.
export function stagedPlatePose(movingX, engageX, halfBody, rest, active, thickness=.08){
 const front=active?movingX+halfBody:engageX+halfBody;
 const back=front+thickness, wall=engageX+halfBody+rest;
 return {front,back,wall,thickness,coilLength:wall-back};
}

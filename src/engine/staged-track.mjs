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
export const example=Object.freeze({m:1,mi:2,mw:1,D:1,theta:Math.PI/6,g:9.8,mu:.15,k:27,gap:1,gap2:.8,springRest:3,plateMass:.12});
export function runStaged(R,p=example){
 const {mi,mw,D,theta,g,mu,k,gap,gap2,springRest}=p,dt=1/480;
 const a=g*(Math.sin(theta)-mu*Math.cos(theta));if(!(a>0))throw Error('示意条件下不会沿题设方向入台');
 const v=Math.sqrt(2*a*D),u=mi*v/(mi+mw),t1=v/a,t2=t1+gap/v,t3=t2+gap2/u;
 // The slope/table/stick phases retain their analytic stage timing. At the
 // engagement plane Rapier builds two independent colliders: the free moving
 // block assembly and a finite-mass translating plate. Only the plate has a spring.
 function startSpring(){
  const world=new R.World({x:0,y:0,z:0});world.timestep=dt;world.numSolverIterations=12;
  try{
   const hBody=.2,hPlate=.04,plateMass=p.plateMass??.12,center=hBody+hPlate,wall=hBody+springRest;
   const mover=world.createRigidBody(R.RigidBodyDesc.dynamic().setLinvel(u,0,0).setCanSleep(false));
   const plate=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(center,0,0).setCanSleep(false));
   for(const body of [mover,plate]){body.setEnabledTranslations(true,false,false,true);body.lockRotations(true,true);}
   const mc=world.createCollider(R.ColliderDesc.cuboid(hBody,.18,.275).setMass(mi+mw).setFriction(0).setRestitution(0),mover);
   const pc=world.createCollider(R.ColliderDesc.cuboid(hPlate,.265,.32).setMass(plateMass).setFriction(0).setRestitution(0),plate);
   const anchor=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(wall,0,0));
   const zero={x:0,y:0,z:0};
   if(!world.createImpulseJoint(R.JointData.spring(springRest-2*hPlate,k,0,{x:hPlate,y:0,z:0},zero),plate,anchor,true))
     throw Error('Rapier 拒绝建导向压板弹簧关节');
   const plateOrigin=plate.translation().x;
   const samples=[],n=Math.ceil(Math.PI/2/Math.sqrt(k/(mi+mw+plateMass))/dt*2);
   let totalImpulse=0, firstContact=null, firstEnergy=null;
   const state=(i,impulse,contacts)=>{
    const x=mover.translation().x, plateX=plate.translation().x-plateOrigin, v=mover.linvel().x, plateV=plate.linvel().x;
    const rot=plate.rotation(), angle=2*Math.atan2(rot.z,rot.w);
    return {step:i,x,v,plateX,plateV,angle,gap:plateX-x,impulse,totalImpulse,contacts,
      energy:.5*((mi+mw)*v*v+plateMass*plateV*plateV+k*plateX*plateX)};
   };
   samples.push(state(0,0,0));
   for(let i=1;i<=n;i++){
    world.step();
    let impulse=0,contacts=0;
    world.contactPair(mc,pc,manifold=>{for(let q=0;q<manifold.numContacts();q++){
      impulse+=Math.max(0,manifold.contactImpulse(q)||0);contacts++;
    }});
    totalImpulse+=impulse;
    const s=state(i,impulse,contacts);
    samples.push(s);
    if(firstContact==null&&impulse>1e-8){firstContact=i;firstEnergy=s.energy;}
    if(firstContact!=null&&s.plateX>0.03&&s.plateV<=0)break;
   }
   const last=samples.at(-1);
   if(firstContact==null||last.plateV>0)throw Error('未验到压板真实接触与第一次压缩极值');
   samples.contact={plateMass,firstContact,firstEnergy,terminalEnergy:last.energy,
     initialEnergy:samples[0].energy,maxPenetration:Math.max(0,...samples.map(x=>-x.gap)),
     maxTilt:Math.max(...samples.map(x=>Math.abs(x.angle))),peakCompression:Math.max(...samples.map(x=>x.plateX)),
     firstImpulse:samples[firstContact].impulse,totalImpulse};
   return samples;
  } finally {world.free();}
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

// Visible plate follows the guided Rapier plate's measured axial travel after engagement.
export function stagedPlatePose(movingX, engageX, halfBody, rest, active, thickness=.08){
 const front=active?movingX+halfBody:engageX+halfBody;
 const back=front+thickness, wall=engageX+halfBody+rest;
 return {front,back,wall,thickness,coilLength:wall-back};
}

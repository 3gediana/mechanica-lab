const sorted = x => Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object'
  ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])) : x;
export const supportSignature = x => JSON.stringify(sorted(x));

// Narrow proof: a previously verified required static ramp is the only document delta.
// This intentionally excludes guessed geometry, replacements, attachments or user edits.
export function recoverVerifiedRamp(prev,current,items) {
 const before=prev.entities, after=current.entities;
 const missing=before.filter(e=>!after.some(n=>n.id===e.id));
 if(missing.length!==1)return null;
 const e=missing[0], record=items.find(x=>x.id===e.id&&x.missingInDoc&&x.planIdx>=0);
 if(!record||e.type!=='ramp'||e.source!=='agent'||e.physics?.body!=='fixed'||
    e.attach?.length||e.joints?.length||before.some(x=>x.attach?.includes(e.id)||x.joints?.some(j=>j.target===e.id)))return null;
 const expected={...prev,entities:before.filter(x=>x.id!==e.id)};
 if(supportSignature(expected)!==supportSignature(current))return null;
 return {entity:structuredClone(e),index:before.indexOf(e)};
}

// A named plan relation is not evidence that a native joint was built.
// The binder records the concrete spring joint after successful native insertion.
export function springRelationFault(link, document, runtime) {
 const {id,aId,bId}=link;
 const e=document.entities.find(x=>x.id===id);
 if(!e)return '缺少计划中的弹簧实体';
 if(e.type!=='spring'||!Array.isArray(e.attach)||e.attach.length!==2||
    !e.attach.includes(aId)||!e.attach.includes(bId))return '弹簧连接的端点和题给对象不一致';
 const bound=runtime.binds.get(id),joint=bound?.springJoint;
 const a=runtime.binds.get(aId)?.body, b=runtime.binds.get(bId)?.body;
 if(e.params?.recoilContact){
   const bodies=bound?.recoilSpring?.pair?.map(x=>x.body);
   return a&&b&&bodies?.includes(a)&&bodies.includes(b)&&!joint?null:'两自由车未绑定同一个实际单向弹簧作用';
 }
 if(!joint?.isValid()||!a||!b)return '题给弹簧没有实际 Rapier 关节';
 const pair=[joint.body1()?.handle,joint.body2()?.handle];
 return pair.includes(a.handle)&&pair.includes(b.handle)?null:'原生关节的实际两端与计划不一致';
}

export function recoverVerifiedSpring(prev,current,links) {
 const before=prev.entities, after=current.entities;
 const missing=before.filter(e=>!after.some(n=>n.id===e.id));
 if(missing.length!==1)return null;
 const e=missing[0],rel=links.find(x=>x.id===e.id);
 if(!rel||e.source!=='agent'||e.type!=='spring'||e.attach?.length!==2||
    !e.attach.includes(rel.aId)||!e.attach.includes(rel.bId)||rel.aId===rel.bId||
    before.some(x=>x.attach?.includes(e.id)||x.joints?.some(j=>j.target===e.id)))return null;
 const expected={...prev,entities:before.filter(x=>x.id!==e.id)};
 if(supportSignature(expected)!==supportSignature(current))return null;
 return {entity:structuredClone(e),index:before.indexOf(e)};
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recoverVerifiedRamp,recoverVerifiedSpring,springRelationFault} from '../src/verified-support-repair.mjs';
const ramp={id:'r',type:'ramp',source:'agent',physics:{body:'fixed'},transform:{pos:[0,0,0]},params:{length:3}};
const ball={id:'b',type:'sphere',source:'agent',physics:{body:'dynamic',mass:1},transform:{pos:[0,2,0]}};
const before={gravity:-9.81,entities:[ramp,ball]}, items=[{id:'r',type:'ramp',planIdx:0,missingInDoc:true}];
test('exact single proof and deep copy',()=>{
 const x=recoverVerifiedRamp(before,{...before,entities:[ball]},items);
 assert.deepEqual(x,{entity:ramp,index:0});
 x.entity.params.length=99;assert.equal(ramp.params.length,3);
});
test('guard rejects unlicensed geometry guesses, user edits, renamed/mutated IDs, links',()=>{
 for(const current of [{...before,entities:[]},{...before,gravity:-1,entities:[ball]},before,{...before,entities:[{...ball,id:'f'}]}, {...before,entities:[{...ball,physics:{...ball.physics,mass:2}}]}])
  assert.equal(recoverVerifiedRamp(before,current,items),null);
 const linked={...before,entities:[ramp,{...ball,joints:[{target:'r'}]}]};
 assert.equal(recoverVerifiedRamp(linked,{...before,entities:[linked.entities[1]]},items),null);
 assert.equal(recoverVerifiedRamp(before,{...before,entities:[ball]},[{...items[0],planIdx:-1}]),null);
});
const wall={id:'a',type:'box',source:'agent',physics:{body:'fixed'}};
const cart={id:'c',type:'box',source:'agent',physics:{body:'dynamic',mass:.25}};
const nativeSpring={id:'s',type:'spring',source:'agent',attach:['a','c'],params:{stiffness:2.4674011,restLength:1}};
const springScene={gravity:-9.81,entities:[wall,cart,nativeSpring]};
const springLink={id:'s',aId:'a',bId:'c',label:'SPRING'};
test('spring restore only when missing; original endpoints and every other fact match',()=>{
 const d={...springScene,entities:[wall,cart]};
 assert.deepEqual(recoverVerifiedSpring(springScene,d,[springLink]),{entity:nativeSpring,index:2});
 assert.equal(recoverVerifiedSpring(springScene,{...d,entities:[wall,{...cart,physics:{body:'dynamic',mass:.5}}]},[springLink]),null);
 assert.equal(recoverVerifiedSpring(springScene,d,[]),null);
 assert.equal(recoverVerifiedSpring(springScene,{...d,entities:[{...wall,id:'wrong'},cart]},[springLink]),null);
});
test('document endpoints alone do not falsely prove a native spring exists',()=>{
 const bodyA={handle:1},bodyB={handle:2},r={binds:new Map([['a',{body:bodyA}],['c',{body:bodyB}]])};
 const statuses=d=>springRelationFault(springLink,d,r);
 assert.match(statuses({...springScene,entities:[wall,cart]}),/缺少/);
 assert.match(statuses(springScene),/没有实际/);
 r.binds.set('s',{springJoint:{isValid:()=>true,body1:()=>bodyA,body2:()=>bodyA}});
 assert.match(statuses(springScene),/实际两端/);
 r.binds.set('s',{springJoint:{isValid:()=>true,body1:()=>bodyA,body2:()=>bodyB}});
 assert.equal(statuses(springScene),null);
 assert.match(statuses({...springScene,entities:[wall,cart,{...nativeSpring,attach:['a','a']}]}),/不一致/);
});
test('native vendored Rapier joint is pair-addressable and truly accelerates the cart',async()=>{
 const R=(await import('../../../vendor/rapier/rapier.mjs')).default;await R.init();
 const world=new R.World({x:0,y:0,z:0});
 try{
  const a=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(-1.65,.7,0));
  const b=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,.7,0).setAdditionalMass(.25));
  const end={x:0,y:0,z:0}, j=world.createImpulseJoint(R.JointData.spring(1.4,2.4674011,0,end,end),a,b,true);
  const r={binds:new Map([['a',{body:a}],['c',{body:b}],['s',{springJoint:j}]])};
  assert(j.isValid());
  assert.equal(springRelationFault(springLink,springScene,r),null);
  for(let k=0;k<24;k++)world.step();
  assert(b.translation().x<-.08);
  world.removeImpulseJoint(j,true);
  assert.match(springRelationFault(springLink,springScene,r),/没有实际/);
 }finally{world.free();}
});

// buoyancy.js — 液体浮力纯数学（U-LIQ）：静水中规则体的浸没体积与浮沉阻尼。
// 约定：球用精确球缺（教学口径——漂浮液面高度要定量可信）；其余形状用世界 AABB 与
// 水域 AABB 的重叠体积（旋转体按 AABB 高估→「偏乐观漂浮」保守近似，组件描述已注明）。
// 纯几何/纯数学无运行时依赖，单测直测。

// Shared liquid-domain geometry: same floor/walls and surface offset as the native tank mesh.
export function tankLiquidBounds(position,p){
  return {
    min:[position[0]-p.sx/2+.02,position[1]-p.sy/2+.06,position[2]-p.sz/2+.02],
    max:[position[0]+p.sx/2-.02,position[1]+p.sy/2-.005,position[2]+p.sz/2-.02],
  };
}

// A narrowly supported static-water comparison: two upright cubes, one per
// identical isolated tank. For these poses AABB/liquid overlap is exact.
export function inspectBuoyantCubes(plan){
  const es=plan.entities||[],tanks=es.filter(e=>e.type==='tank'),cubes=es.filter(e=>e.type==='box');
  const fail=issue=>({issue});
  if(es.length!==4||tanks.length!==2||cubes.length!==2||!(plan.gravity>0)||plan.symbolic||
     plan.joint||plan.attaches?.length||plan.motion||plan.emFamily||plan.removals?.length)
    return fail('双块浮沉仅建两个独立敞口水槽及两个同尺寸正立方块；不要附加装置、地面或连接件。');
  const finite=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
  const eq=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-8;
  const between=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
  const zero=p=>p==null||finite(p)&&p.every(v=>v===0);
  const extra=(o,keys)=>Object.keys(o||{}).some(k=>!keys.includes(k));
  if(new Set(es.map(e=>e.name)).size!==4)return fail('两个水槽及方块均须有可辨认名称。');
  const rows=[];
  for(const e of tanks){
    const q=e.given||{}, p=e.physics||{},[sx,sy,sz]=[q.length,q.height,q.width];
    const pos=q.position,rho=q.density;
    if(!finite(pos)||!between(sx,.55,4)||!between(sy,1.2,3.5)||!between(sz,.45,3)||!between(rho,500,1800)||
       q.fixed!=null&&q.fixed!==1||extra(q,['position','length','height','width','density','fixed'])||
       extra(p,['body'])||p.body&&p.body!=='fixed'||e.params&&Object.keys(e.params).length)
      return fail('水槽必须是静止敞口矩形槽，且明确外部尺寸、位置和液体密度。');
    const bounds=tankLiquidBounds(pos,{sx,sy,sz});
    rows.push({e,sx,sy,sz,pos,rho,bounds});
  }
  rows.sort((a,b)=>a.pos[0]-b.pos[0]);
  const [l,r]=rows;
  if(!['sx','sy','sz','rho'].every(k=>eq(l[k],r[k]))||!eq(l.pos[1],r.pos[1])||!eq(l.pos[2],r.pos[2])||
      r.pos[0]-l.pos[0]<(l.sx+r.sx)/2+.05)
    return fail('两槽须并排分开、几何和液体密度一致、水面同高；不能共用或重叠水域。');
  for(const e of cubes){
    const q=e.given||{}, p=e.physics||{}, size=q.length,rho=q.density,pos=q.position;
    if(!between(size,.10,.35)||!eq(size,q.width)||!eq(size,q.height)||!between(rho,120,3000)||!finite(pos))
      return fail('需要正放的实心立方块，三边等长，并明确密度和质心坐标。');
    if(extra(q,['length','height','width','density','mass','position','velocity','angvel','physics','params'])||
       extra(p,['body','mass','linvel','angvel','gravityScale','linDamping','angDamping'])||
       e.params&&Object.keys(e.params).length||p.body&&p.body!=='dynamic'||(p.gravityScale??1)!==1||
       (p.linDamping??0)!==0||(p.angDamping??0)!==0||![q.velocity,q.angvel,p.linvel,p.angvel].every(zero))
      return fail('两块须正放、自由且从静止释放；不能固定、预转、附加阻尼或外力。');
    const mass=rho*size**3;
    if(q.mass!=null&&!eq(q.mass,mass)||p.mass!=null&&!eq(p.mass,mass))
      return fail('方块题给质量与密度×实际体积不一致。');
    const row=rows.find(t=>eq(t.pos[0],pos[0])&&eq(t.pos[2],pos[2]));
    if(!row||row.block)return fail('两个方块应分别放在各自水槽正中，不能串槽或重叠。');
    const depth=row.bounds.max[1]-pos[1];
    if(depth<size/2||depth>size||pos[1]-size/2<=row.bounds.min[1]+.5||Math.min(row.sx,row.sz)-.04<size+.08)
      return fail('静止释放时须完全浸水且离槽底、壁面足够远，以区分上浮与无接触下沉。');
    row.block={e,rho,mass,size,pos,depth};
  }
  if(!eq(l.block.size,r.block.size)||!eq(l.block.depth,r.block.depth))
    return fail('两块须同体积，且质心从同一个相对水面深度静止释放。');
  const [light,heavy]=rows.slice().sort((a,b)=>a.block.rho-b.block.rho);
  if(!(light.block.rho<light.rho&&heavy.block.rho>heavy.rho))return fail('需一块低于液体密度、一块高于液体密度，不能把二者解释为一浮一沉。');
  return {rows,light,heavy};
}

export function hydrostaticSample(point,bounds,density,gravity,p0=null){
  const {min,max}=bounds;
  if(![...point,...min,...max,density,gravity].every(Number.isFinite)||!(density>0&&gravity>0))return null;
  if(point.some((x,i)=>x<min[i]||x>max[i]))return null;
  const depth=max[1]-point[1], gaugePa=density*gravity*depth;
  return {depth,gaugePa,absolutePa:Number.isFinite(p0)&&p0>=0?p0+gaugePa:null,density,gravity};
}

// 球缺体积：h=浸没高度(0..2r)，V=πh²(3r−h)/3
export function sphereSubmergedVolume(r, h) {
  if (!(r > 0)) return 0;
  const hh = Math.max(0, Math.min(2 * r, h));
  return (Math.PI * hh * hh * (3 * r - hh)) / 3;
}

// AABB 重叠体积：任一轴不重叠→0
export function overlapVolume(minA, maxA, minB, maxB) {
  let v = 1;
  for (let i = 0; i < 3; i++) {
    const lo = Math.max(minA[i], minB[i]);
    const hi = Math.min(maxA[i], maxB[i]);
    if (hi <= lo) return 0;
    v *= hi - lo;
  }
  return v;
}

// A spherical cap describes the liquid cutting the ball vertically, but only
// if its horizontal footprint can reach this liquid (not an adjacent tank).
function sphereReachesWater(c,r,lo,hi){
  const x=Math.max(lo[0]-c[0],c[0]-hi[0],0),z=Math.max(lo[2]-c[2],c[2]-hi[2],0);
  return x*x+z*z<r*r;
}

// 浸没体积（实体口径）：type==='sphere' 走球缺，其余走 AABB 重叠
export function submergedVolume(type, box, center, r, wMin, wMax) {
  if (type === 'sphere' && r > 0) {
    if(!sphereReachesWater(center,r,wMin,wMax))return 0;
    return Math.max(0,sphereSubmergedVolume(r,wMax[1]-(center[1]-r))-
      sphereSubmergedVolume(r,wMin[1]-(center[1]-r)));
  }
  return overlapVolume(box.min, box.max, wMin, wMax);
}

// 水线面积 Awl：液面穿过物体时，水平截面积 dV/dy 的大小。
// 这是浮沉模态浮力恢复刚度 K=ρgAwl 的几何源；物体全浸或全离水时没有自由液面
// 相交线，Awl=0（全浸后再上下移动，V排不再随 y 改变）。球用精确圆截面，
// 其余形状沿用本模块的 AABB 教学近似并裁剪到水域水平范围内。
export function waterplaneArea(type, box, center, r, wMin, wMax) {
  const surf = wMax[1];
  if (type === 'sphere' && r > 0) {
    if(!sphereReachesWater(center,r,wMin,wMax))return 0;
    const dy = surf - center[1];
    if (Math.abs(dy) >= r) return 0;
    return Math.PI * Math.max(0, r * r - dy * dy);
  }
  if (!box) return 0;
  if (!(surf > box.min[1] && surf < box.max[1])) return 0;
  const xOverlap = Math.min(box.max[0], wMax[0]) - Math.max(box.min[0], wMin[0]);
  const zOverlap = Math.min(box.max[2], wMax[2]) - Math.max(box.min[2], wMin[2]);
  return xOverlap > 0 && zOverlap > 0 ? xOverlap * zOverlap : 0;
}

// 半临界浮沉阻尼比。真实辐射阻尼随频率、吃水、形状与波场记忆变化，并不存在通用常数。
// 本引擎用的是无记忆降阶模型：把水波辐射+粘性耗散在所涉浮沉模态ωn附近集总成一个
// 阻尼比。ζ=0.5 等价 c=m·ωn，即耗散强度与模态惯性阻抗同阶；它仍是欠阻尼
// （能看到入水后的回浮/浮沉），但振幅包络按 exp(−ζωn·t) 衰减，不会像无粘自由液面
// 弹簧那样长期振荡。该值是明确的教学 closure，不是按某个场景名调出的常数。
export const HEAVE_DAMPING_RATIO = 0.5;

// 浮沉（heave）线性阻尼系数，单位 kg/s。
// 液面附近小位移 y 使浸没体积变化 δV=−Awl·y，故浮力恢复刚度 K=ρgAwl。
// 对应单自由度模态 m·y¨+c·y˙+K·y=0 的临界阻尼 cCrit=2√(mK)；
// 本函数返回 c=ζ·cCrit。它只在液面实际穿过物体（Awl>0）时非零，且只应施加于竖直
// 速度分量；水平阻尼仍由 form drag 表示。静水漂浮平衡不受此项影响（v=0 时阻尼力为 0）。
export function heaveDampingCoefficient({ rho, gravity, mass, waterplaneArea: awl, zeta = HEAVE_DAMPING_RATIO }) {
  if (![rho, gravity, mass, awl, zeta].every((x) => Number.isFinite(x))) return 0;
  if (!(rho > 0) || !(gravity > 0) || !(mass > 0) || !(awl > 0) || !(zeta >= 0)) return 0;
  const restoring = rho * gravity * awl;
  const critical = 2 * Math.sqrt(mass * restoring);
  return zeta * critical;
}

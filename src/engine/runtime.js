// runtime.js — 物理运行时：场景文档 → three 网格 + Rapier 刚体/碰撞体
// 全量重建语义：任何文档变更（编辑态）都 rebuild，杜绝增量同步bug；场景规模小，重建毫秒级。
// 步进：固定步长 1/120s + 每帧步数上限，超限丢弃积压（防掉帧后追赶螺旋、防物理死循环）。
import * as THREE from 'three';
import { submergedVolume, waterplaneArea, heaveDampingCoefficient, tankLiquidBounds, hydrostaticSample } from './buoyancy.js';
import { preparePhysicsInterface, hasPhysicsInterfaceData, adapterForOwnership, PHYSICS_ADAPTER_BOUNDARIES } from './physics-interface.js';
import {
  computeInertia,
  rapierMassProperties,
  evaluateLoads,
  quaternionToMatrix3,
  tensorFromPrincipal,
  validElevatorScaleDrive,
  elevatorScaleY,
} from './rigid-dynamics.js';
import { pulleyInertiaZ } from './massive-pulley.js';
import { createGyroscopeState, stepGyroscopeState, gyroscopeKinematics } from './gyroscope.js';
import { timeFieldScalar, validRuntimeTimeSpec, normalizeTimeFieldSpec } from './em-time-field.js';
import { isMagneticBottleField, sampleMagneticBottleLocal, validateMagneticBottleDefinition, MAGNETIC_BOTTLE_KIND } from './em-magnetic-bottle.js';
import { PARALLEL_PLATE_CAPACITOR_KIND, validateParallelPlateCapacitorDefinition, deriveParallelPlateCapacitor, validateCapacitorLinkedPlateStructure } from './em-capacitor.js';
import { POINT_CHARGE_KIND, validatePointChargeDefinition, samplePointChargeField, derivePointCharge, pointChargePotential, VACUUM_PERMITTIVITY_PC } from './em-point-charge.js';
import {
  readParticleCollisionConfig,
  effectiveParticleRestitution,
  solveParticleNormalImpulse,
  auditSpecularCollision,
} from './particle-collision.js';

// The paired rail must not disappear when a teacher adds a read-only optical gate.
// Other extras, including a moving or constrained gate, keep the original scope guard.
export function cartImpactParts(entities) {
  if (entities.length <= 3) return entities;
  return entities.filter(e=>!(e.type==='timer'&&e.physics?.body==='fixed'&&!e.joints?.length&&
    !e.physics.gravitating&&!e.physics.charge&&!e.physics.force&&!e.physics.loads?.length&&
    e.attach?.length===1&&entities.some(t=>t.id===e.attach[0]&&t.type==='box'&&
      t.physics?.body==='dynamic'&&['left','right'].includes(t.params?.cartImpact))));
}

// 视觉缩放→碰撞参数同步（B4 用户实锤「没碰到就弹开」根因：transform.scale 只改视觉网格，
// 碰撞体仍按原参数构建——缩小的球碰撞箱比视觉大→视觉未接触就弹开；放大的球→视觉穿插才弹）。
// 球取三轴均值；盒类按轴分量；圆柱半径取 (kx+kz)/2、高取 ky；曲面/复合类返回 null（仅视觉）。
// 质量不随缩放变（文档 mass 口径不变，等效密度变化）。纯函数，单测直测。
export function scaleShapeParams(typeId, params, scale) {
  if (!Array.isArray(scale)) return null;
  const [kx, ky, kz] = scale;
  if (![kx, ky, kz].every((k) => Number.isFinite(k) && k > 0)) return null;
  if (kx === 1 && ky === 1 && kz === 1) return null;
  const p = { ...params };
  if (typeId === 'sphere') { p.radius = +(p.radius * ((kx + ky + kz) / 3)).toFixed(4); return p; }
  if (typeId === 'cylinder') {
    p.radius = +(p.radius * ((kx + kz) / 2)).toFixed(4);
    p.height = +(p.height * ky).toFixed(4);
    return p;
  }
  if ('sx' in p || 'sy' in p || 'sz' in p) {
    if ('sx' in p) p.sx = +(p.sx * kx).toFixed(4);
    if ('sy' in p) p.sy = +(p.sy * ky).toFixed(4);
    if ('sz' in p) p.sz = +(p.sz * kz).toFixed(4);
    return p;
  }
  return null;
}
import { TRACK_POINTS, TRACK_META, projectToTrackRibbon } from '../track-curve.js';

export const FIXED_H = 1 / 120;
const MAX_STEPS_PER_FRAME = 8;
// 理想细杆的纵向主惯量在数学上为 0；Rapier 要求严格正定。只在接入质量属性时
// 使用这个显式数值地板，遥测/解析仍可从 rigid-dynamics 的 COM central tensor 对账。
const RIGID_MIN_PRINCIPAL_INERTIA = 1e-6;

function vecObj3(a) {
  return { x: a[0], y: a[1], z: a[2] };
}

function quatObj4(q) {
  return { x: q[0], y: q[1], z: q[2], w: q[3] };
}

function quatParts(q) {
  let x = q.x || 0, y = q.y || 0, z = q.z || 0, w = q.w == null ? 1 : q.w;
  const n = Math.hypot(x, y, z, w);
  if (!(n > 1e-12)) return [0, 0, 0, 1];
  x /= n; y /= n; z /= n; w /= n;
  return [x, y, z, w];
}

// world → body-local，公式与 rigid-dynamics.quaternionToMatrix3 的 Rᵀ 相同；
// 120Hz 守恒量热路径直接写三分量，避免每体每步分配矩阵/数组。
function rotateWorldToLocalParts(q, v, out = [0, 0, 0]) {
  const [x, y, z, w] = quatParts(q);
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const xw = x * w, yw = y * w, zw = z * w;
  const r00 = 1 - 2 * (yy + zz), r01 = 2 * (xy - zw), r02 = 2 * (xz + yw);
  const r10 = 2 * (xy + zw), r11 = 1 - 2 * (xx + zz), r12 = 2 * (yz - xw);
  const r20 = 2 * (xz - yw), r21 = 2 * (yz + xw), r22 = 1 - 2 * (xx + yy);
  out[0] = r00 * v.x + r10 * v.y + r20 * v.z;
  out[1] = r01 * v.x + r11 * v.y + r21 * v.z;
  out[2] = r02 * v.x + r12 * v.y + r22 * v.z;
  return out;
}

function rotateLocalToWorldParts(q, v, out = [0, 0, 0]) {
  const [x, y, z, w] = quatParts(q);
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const xw = x * w, yw = y * w, zw = z * w;
  const r00 = 1 - 2 * (yy + zz), r01 = 2 * (xy - zw), r02 = 2 * (xz + yw);
  const r10 = 2 * (xy + zw), r11 = 1 - 2 * (xx + zz), r12 = 2 * (yz - xw);
  const r20 = 2 * (xz - yw), r21 = 2 * (yz + xw), r22 = 1 - 2 * (xx + yy);
  out[0] = r00 * v[0] + r01 * v[1] + r02 * v[2];
  out[1] = r10 * v[0] + r11 * v[1] + r12 * v[2];
  out[2] = r20 * v[0] + r21 * v[1] + r22 * v[2];
  return out;
}

const _rotWL = [0, 0, 0];
const _rotLL = [0, 0, 0];
const _rotLW = [0, 0, 0];

// O-007 detector：矩阵点乘与命中扫描的热路径复用缓冲。探测屏极少，
// 仍按 120Hz/子步路径避免每子步分配线段端点数组；命中事件对象只在真实命中时创建。
const _detLA = [0, 0, 0];
const _detLB = [0, 0, 0];
const _photoLocal = [0, 0, 0];
const _detLW = [0, 0, 0];
const _detHitScratch = [];
const DETECTOR_PLANE_EPS = 1e-11;

function mulMat4Point(m, x, y, z, out) {
  const e = m.elements;
  const tx = e[0] * x + e[4] * y + e[8] * z + e[12];
  const ty = e[1] * x + e[5] * y + e[9] * z + e[13];
  const tz = e[2] * x + e[6] * y + e[10] * z + e[14];
  const tw = e[3] * x + e[7] * y + e[11] * z + e[15];
  const iw = tw && tw !== 1 ? 1 / tw : 1;
  out[0] = tx * iw; out[1] = ty * iw; out[2] = tz * iw;
  return out;
}

// Fractional overlap of a straight segment with the open slabs swept by a
// finite, ideal zero-thickness beam and an axis-aligned cuboid. A contact at
// a single point in time, or tangency along an edge, has no blockage duration.
const BEAM_EPS=1e-9;
const beamContains=(p,h)=>p.every((v,i)=>Math.abs(v)<h[i]-BEAM_EPS);
export function clipIdealBeamPath(a,b,h){
  let start=0,end=1;
  for(let i=0;i<3;i++){
    const du=b[i]-a[i];
    if(Math.abs(du)<BEAM_EPS){
      if(Math.abs(a[i])>=h[i]-BEAM_EPS)return null;
      continue;
    }
    const u0=(-h[i]-a[i])/du,u1=(h[i]-a[i])/du;
    start=Math.max(start,Math.min(u0,u1));end=Math.min(end,Math.max(u0,u1));
    if(end-start<=BEAM_EPS)return null;
  }
  return [start,end];
}
const opticalFace=(x,h)=>Math.abs(Math.abs(x)-h)<1e-6 ? Math.sign(x):0;

// 抓取伺服参数（层 2，PL-10）：β=每步收敛 25% 位置误差（跟手无超调）；
// F_MAX=单步速度增量上限的力换算（Δv≤F·h/m）——重物加速慢、悬吊超重下垂，即"沉感"。
const GRAB_BETA = 0.25;
const GRAB_F_MAX = 120;
// 滑槽约束临时向量（模块级复用，避免 120Hz 下 GC 抖动）
const _sq = new THREE.Quaternion(), _sqInv = new THREE.Quaternion();
const _sv = new THREE.Vector3(), _sw = new THREE.Vector3(), _ax = new THREE.Vector3();
const _vt = new THREE.Vector3(), _vs = new THREE.Vector3();
const _n1 = new THREE.Vector3(), _n2 = new THREE.Vector3();
// 受力差分基准（PER-3/52：120Hz 下每步新分配 Map+数组是 GC 大头，模块级复用原地写入）
const _prevVel = new Map();
const _prevPos = new Map();   // U-READ 里程：步进前位置快照（Σ|Δp| 路程累计）
const _auditBox = new THREE.Box3();   // 审计备用（审计非热路径）
// R8-V 幽灵碰撞事件只收凸基本体对：_supportAlong 投影口径对曲面/楔形（碗/斜面/轨道）不准
const _CONVEX_EVENT_TYPES = new Set(['sphere', 'box', 'cylinder']);

export class Runtime {
  constructor(RAPIER, materials, scene) {
    this.RAPIER = RAPIER;
    this.M = materials;
    this.scene = scene;
    this.world = null;
    this.binds = new Map();      // id -> {entity, mesh, body, collider|null, geometry}
    this.simT = 0;
    this.acc = 0;
    this.dropped = 0;            // 因背压丢弃的模拟秒数（诊断）
    this.collisions = [];        // [{t, a, b}] 碰撞事件（动量等场景用），上限 200
    this.collisionReports = [];  // [{t, pBefore, pAfter, keBefore, keAfter}] 碰撞步前后系统守恒量快照，上限 50
    this.impactSounds = [];      // [{t, j, a, b, pos}] 撞击冲量缓冲（声音/juice 消费，帧级 drain），上限 160
    this.jointFailures = [];     // 关节创建失败记录（UI/Agent 可见）
    this.linkFailures = [];      // 绳/弹簧/铰链连接创建失败记录（O-004：失败必须进自查）
    this.jointStats = { expected: 0, created: 0 };  // 关节请求/实建计数（jointCount 不再按文档愿望计）
    this.recording = null;       // 轨迹采样 {id, points:[{t,pos,speed,vel}], every, n}（解释器用，单实体）
    this.emInstrumentation = null;  // 电磁仪表只读采样（与 recording 同 telemetry/Boris 真源；不抢占解释录制器）
    this.trailsOn = false;
    this.trails = new Map();
    this.trailTimes = new Map();   // id -> 与 trails 同步的绝对物理时刻（多粒子独立测量链用）
    this.rotTrails = new Map();      // id -> [{t,rotz,wz,angvel}] 定轴转动教学测量（与 trails 同一物理采样真源）
    this.contactForces = new Map();   // id -> [fx,fy,fz] 接触合力（速度差分反推，受力箭头用）
    this.contactNormals = new Map();  // id -> [nx,ny,nz] 世界系接触法向（Rapier 接触对，通用受力分解用）
    this.contactPairs = new Set();      // canonical "idA|idB" 当前接触对（terminal 相对平衡判据用）
    this.wantContactNormals = false;  // 分解模式开启时才收集（省 120Hz 下的遍历开销）
    this.accels = new Map();          // id -> [ax,ay,az] 加速度（差分）
    this.frames = [];                 // 录制帧 [{t, states:[[id,px,py,pz,qx,qy,qz,w],...]}]
    this.recFrames = false;     // 轨迹线数据 id -> [[x,y,z], ...]（叠加层用，多实体，每 2 步一点）
    this._grav = [];             // 天体（velocity-Verlet 自积分，不建 Rapier 刚体）
    this.orbitComparison = null; // only the complete fixed-center independent-tracer lesson
    this._gravMap = new Map();   // id -> 天体状态（telemetry/trails 用）
    this.epoch = 0;              // rebuild 代数（守恒量基准重取依据）
    this._spinSlots = [];        // spinLock 转台的 PBD 径向滑槽（_createJoints 收集）
    this.sensorReadings = new Map();  // 传感器读数（id → {speed/crossedT,...}），运行态数据不进文档
    this._colOwner = new Map();       // collider.handle → 实体 id（碰撞事件 O(1) 归属，PER-4）
    this._bindDocs = null;
    this._grab = null;                // 抓取态 {id, body, target:[x,y,z]}（层 2 运行中交互）
    this.pinned = new Set();          // 运行态图钉（body 固定，重置即消）
    this._gravBufs = [[], []];        // 天体加速度乒乓缓冲（PL-57，见 _gravAccel）
    this._gravBufIdx = 0;
    this._pendingContacts = new Map(); // 延迟到实际接触/冲量步再上报的推测接触对
    // O-006/O-007 Batch-0：公共接口求解权边界只读公布。带电粒子只能挂
    // runtime.boris-independent@v1；Batch-0 不把它偷渡成 Rapier dynamic 刚体。
    this.interfaceAdapters = PHYSICS_ADAPTER_BOUNDARIES;
    // O-007 Batch-1B：场区域/带电粒子的零开销收集。无场无粒子场景只付出
    // 两个空数组的长度判断；场采样/粒子推进绝不按实体全表扫描 120Hz 热路径。
    this._fieldBinds = [];     // interfaceOnly 场区域 bind（enabled 与否都收集，采样时再判）
    this._borisBinds = [];     // 带电粒子 bind（boris 独立通道唯一权威状态）
    this._detectorBinds = [];  // 荧光/探测屏 bind（无 Rapier body；Boris 子步线段求交）
    this._gyroBinds = [];      // R10/O-006：陀螺定点转动降阶刚体 bind（无 Rapier body/关节，单权威）
    this._torsionBinds = [];     // R10/O-006：扭弹簧组件 bind（力矩按真实 revolute 角状态逐步施加）
    this._brakeBinds = [];       // R10/O-006：飞轮制动组件 bind（每步读真实 solver ω，τf=μNR 反向制动并静止 clamp）
    this._doubleRodEMBinds = []; // 双杆电磁感应耦合组件 bind（每步读真实 solver 速度，法拉第+安培力双向耦合）
    this.doubleRodEMTrails = new Map();
    this._emScratch = { E: [0, 0, 0], B: [0, 0, 0] };   // 场采样乒乓复用（热路径零分配）
    this._bottleBScratch = [0, 0, 0];                    // 连续磁瓶局部采样复用（零分配）
    this._pointChargeEScratch = [0, 0, 0];               // pointCharge 径向采样复用（零分配）
    this._pointChargeMidScratch = [0, 0, 0];             // 位置相关电场 Boris 中点预测采样复用
    this.particleIntegrationDiagnostics = [];            // 强场自适应细分预算/钳制诊断
    // 非法 time spec 的运行时诊断：坏文档不得静默退成静态场；命中区域的该场贡献禁用，
    // entityId 级诊断同时进 runtime.timeFieldDiagnostics 与 field telemetry。
    this.timeFieldDiagnostics = [];
    this._invalidTimeFieldMap = new Map();
    // 电容器结构诊断：vector/profile 合法并不代表真实极板碰撞结构合法。
    // plateCollision=external-fixed-colliders 的丢板/斜板/尺寸错位必须禁用场贡献并在这里留证。
    this.capacitorDiagnostics = [];
    this._invalidCapacitorMap = new Map();
    // pointCharge 源结构诊断：Q/a/ɛ/center 合法仍不代表 linked source 真实存在/一致。
    this.pointChargeDiagnostics = [];
    this._invalidPointChargeMap = new Map();
    this._pointChargeValidationDirty = true;   // live pose/remove/add 可改变 linked-source 几何；采样前必须重扫
    // R10/O-007 粒子-实体碰撞：真实 Rapier collider 逐个精确扫掠（不建粒子刚体）。
    // particleCollisions 是独立审计流，不混入 Rapier collisionEvents；后者仍只描述刚体-刚体接触。
    this.particleCollisions = [];
    this.particleCollisionDiagnostics = [];
    this._particleSolidColliders = [];   // [{bind, collider}]，含 tank 等 extra collider
    this._particleCollisionShapes = new Map();  // radius -> RAPIER.Ball（查询复用；粒子本身仍无 collider）
    this._particleCollisionMarkers = [];
    this._pcolQuery = {
      pos: { x: 0, y: 0, z: 0 },
      rot: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 0, y: 0, z: 0 },
      cvel: { x: 0, y: 0, z: 0 },
    };
    this._pcolIgnore = new Set();
    this.particleLockstepLast = null;   // 最近固定步 collision-aware lockstep 的真实切片/钳制账
  }

  get doc() { return this._bindDocs; }

  rebuild(doc) {
    this.clear();
    this._bindDocs = doc;
    this._colOwner.clear();
    this._pendingContacts.clear();
    _prevVel.clear();
    _prevPos.clear();
    this._distAcc = new Map();
    this._restCnt = new Map();
    this.world = new this.RAPIER.World({ x: 0, y: doc.gravity, z: 0 });
    this.world.timestep = FIXED_H;
    this.world.numSolverIterations = 8;
    this.eventQueue = new this.RAPIER.EventQueue(true);
    // RP-FIX（渲染-物理一致性）：被绳/弹簧/铰链连接的实体集合——出生动效豁免用
    this._linkAttachedIds = new Set();
    for (const e of doc.entities) {
      if (Array.isArray(e.attach)) for (const id of e.attach) this._linkAttachedIds.add(id);
    }
    // O-004：失败事实必须在创建前清零——创建后清零会把本轮 joint/link 实锤证据当场抹掉
    this.jointFailures.length = 0;
    this.linkFailures.length = 0;
    this.jointStats = { expected: 0, created: 0 };
    for (const e of doc.entities) if (!this._reg.getComponent(e.type).isLink) this._createEntity(e);
    for (const e of doc.entities) if (this._reg.getComponent(e.type).isLink) this._createEntity(e);
    this._resolveSpawnDrops(doc);
    const latch=doc.entities.filter(e=>e.params?.contactLatch===true);
    if(latch.length===2&&doc.entities.every(e=>latch.includes(e)||e.type==='ground')&&
       latch.every(e=>e.type==='sphere'&&e.physics.body==='dynamic'&&e.physics.gravityScale===0&&
         e.physics.restitution===0&&e.physics.friction===0&&e.physics.linDamping===0&&
         !e.physics.force&&!e.physics.loads?.length&&!e.physics.charge&&e.physics.linvel.slice(1).every(x=>x===0)&&
         (e.transform.scale??[1,1,1]).every(x=>x===1)&&!(e.attach?.length||e.joints?.length))){
      const [a,b]=latch.map(e=>this.binds.get(e.id));
      if(a?.collider&&b?.collider){
        const p=a.body.translation(),q=b.body.translation(),d=q.x-p.x;
        if(p.y===q.y&&p.z===q.z&&Math.abs(d)>a.entity.params.radius+b.entity.params.radius&&
           d*(a.body.linvel().x-b.body.linvel().x)>0)
          this.contactLatch={pair:[a,b],sign:Math.sign(d),receipt:null,joint:null,failed:false};
      }
    }
    this._createJoints(doc);
    this._collectGravitating();
    this._collectTrackBalls(doc);
    this._collectPulleyPairs(doc);
    this._collectElevatorScales();
    this._recomputeTransientForceFlags();
    // RP-FIX（F1/F2）：编辑态/重置态链接必须立即摆到两端实体之间——_syncLinks 此前只在
    // stepOnce 里跑，编辑态弹簧/绳一直杵在世界原点（用户实锤「弹簧不显示/线不显示」）。
    // 静态模式：绳按直线摆段（无 verlet 动力学、无随机出生抖动），弹簧/尺照常贴两端。
    this._syncLinks(true);
    this._syncFlywheelBrakeMeshes();
    this._syncDoubleRodEMMeshes(false);
    this.epoch++;
    this.simT = 0;    this.acc = 0;
    this._scanTimeFieldDiagnostics();
    this._scanCapacitorDiagnostics();
    this._scanPointChargeDiagnostics();
    this._syncTimeFieldVisuals(0);   // 编辑态/重置态也显示 t=0 的真实场相位（静态场 w=1 不变）
    this.dropped = 0;
    this.collisions.length = 0;
    this.collisionReports.length = 0;
    this.impactSounds.length = 0;
    this.particleCollisions.length = 0;
    this.particleCollisionDiagnostics.length = 0;
    this.particleIntegrationDiagnostics.length = 0;
    this._clearParticleCollisionMarkers();
    this.emInstrumentation = null;
    this.trails.clear();
    this.trailTimes.clear();
    this.rotTrails.clear();
    this.contactForces.clear();
    this.accels.clear();
    this.sensorReadings.clear();
    this._previewRigidLoads();
    this._syncPressureProbes();
    this._samplePhotogates(0);  // 从真正的初态取样，第一步穿过也不能漏。
  }

  clear() {
    if (this.world) this.world.free();
    this.world = null;
    this.orbitComparison=null;
    this.contactLatch = null;
    this.recording = null;
    this.emInstrumentation = null;
    for (const b of this.binds.values()) {
      this.scene.remove(b.mesh);
      b.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    this.binds.clear();
    this.elevatorScales=[];
    this._tanks = [];
    this._pressureProbeBinds = [];
    this._photogates = [];
    this._fieldBinds = [];
    this._borisBinds = [];
    this._detectorBinds = [];
    this._gyroBinds = [];
    this._torsionBinds = [];
    this._brakeBinds = [];
    this._doubleRodEMBinds = [];
    this.doubleRodEMTrails = new Map();
    this.timeFieldDiagnostics = [];
    this._invalidTimeFieldMap = new Map();
    this.capacitorDiagnostics = [];
    this._invalidCapacitorMap = new Map();
    this.pointChargeDiagnostics = [];
    this._invalidPointChargeMap = new Map();
    this._pointChargeValidationDirty = true;
    this._particleSolidColliders = [];
    this.particleCollisions = [];
    this.particleCollisionDiagnostics = [];
    this.particleIntegrationDiagnostics = [];
    this.particleLockstepLast = null;
    this._clearParticleCollisionMarkers();
  }

  _clearParticleCollisionMarkers() {
    for (const g of this._particleCollisionMarkers || []) {
      if (g.parent) g.parent.remove(g);
      g.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material.dispose) o.material.dispose();
      });
    }
    if (this._particleCollisionMarkers) this._particleCollisionMarkers.length = 0;
  }

  _registerParticleSolidCollider(bind, collider) {
    if (!bind || !collider || !bind.entity || bind.interfaceOnly) return;
    if (bind.entity.params && bind.entity.params.noCollide) return;
    this._particleSolidColliders.push({ bind, collider, entity: bind.entity });
  }

  // O-006：legal physics.inertia 在建体时只 compute 一次并缓存。Rapier 接入始终取
  // COM central inertia；about:'pivot' 的 parallel-axis evaluation 只留给未来 hybrid
  // 固定支点分析，绝不伪装成自由刚体质心惯量。custom.value scalar-axis 数学上不能
  // 反推出三维张量，因此诚实缓存但不塞进 Rapier 质量属性。
  _prepareRigidInertia(e, iface) {
    const rigid = {
      inertiaCalc: null,
      inertiaError: null,
      massProperties: null,
      massPropertiesError: null,
      massPropertiesApplied: false,
      tensorLocal: null,
      scalarAxis: null,
      scalarAxisInertia: null,
      rotationalInertiaError: null,
      loadResult: null,
      loadError: null,
    };
    const spec = iface ? iface.inertia : null;
    if (!spec) return rigid;
    try {
      rigid.inertiaCalc = computeInertia(spec);
    } catch (err) {
      rigid.inertiaError = String(err && err.message ? err.message : err);
      return rigid;
    }
    const calc = rigid.inertiaCalc;
    const physMass = Number.isFinite(e?.physics?.mass) ? e.physics.mass : null;
    if (physMass !== null) {
      const tol = Math.max(1e-9, Math.abs(calc.mass) * 1e-9);
      if (Math.abs(physMass - calc.mass) > tol) {
        rigid.massPropertiesError = `physics.mass=${physMass} 与 inertia.mass=${calc.mass} 冲突，拒绝接入 Rapier 质量属性`;
        return rigid;
      }
    }
    if (calc.scalarAxisOnly) {
      rigid.scalarAxis = [...calc.axis];
      rigid.scalarAxisInertia = calc.axisInertiaCom;
      rigid.massPropertiesError = 'custom.value 是 fixed-axis 标量，不能唯一构造三维 Rapier 惯量张量';
      return rigid;
    }
    try {
      rigid.massProperties = rapierMassProperties(calc, { minPrincipalMoment: RIGID_MIN_PRINCIPAL_INERTIA });
    } catch (err) {
      rigid.massPropertiesError = String(err && err.message ? err.message : err);
    }
    return rigid;
  }

  _applyRigidMassProperties(bind) {
    const rigid = bind.rigid;
    const mp = rigid && rigid.massProperties;
    const body = bind.body;
    if (!mp || !body || typeof body.setAdditionalMassProperties !== 'function') return false;
    try {
      body.setAdditionalMassProperties(
        mp.mass,
        vecObj3(mp.centerOfMass),
        vecObj3(mp.principalAngularInertia),
        quatObj4(mp.angularInertiaLocalFrame),
        true,
      );
      // Rapier 0.21 的 additional mass 在显式 recompute（或第一次 step）后才反映到
      // mass()/inverse mass。建体阶段立即 recompute，避免 telemetry/静息判据读到瞬时 0 质量。
      if (typeof body.recomputeMassPropertiesFromColliders === 'function') body.recomputeMassPropertiesFromColliders();
      rigid.massPropertiesApplied = true;
      return true;
    } catch (err) {
      rigid.massPropertiesError = String(err && err.message ? err.message : err);
      return false;
    }
  }

  // 缓存求解器实际使用的 COM 质量分布主轴（body-local tensor）。普通 collider 与
  // interface additional mass properties 走同一 introspection 路径；scalar-axis-only
  // 例外保留 fixed-axis 诚实模型，不用碰撞体偶然形状伪造三维惯量。
  _cacheRotationalInertia(bind) {
    const rigid = bind.rigid;
    if (!rigid) return;
    rigid.tensorLocal = null;
    if (rigid.inertiaCalc && rigid.inertiaCalc.scalarAxisOnly) {
      rigid.scalarAxis = [...rigid.inertiaCalc.axis];
      rigid.scalarAxisInertia = rigid.inertiaCalc.axisInertiaCom;
      return;
    }
    const body = bind.body;
    if (body && typeof body.principalInertia === 'function' && typeof body.principalInertiaLocalFrame === 'function') {
      try {
        const p = body.principalInertia();
        const moments = [p.x, p.y, p.z].map((x) => Math.max(0, x));
        if (moments.every((x) => Number.isFinite(x)) && moments.some((x) => x > 0)) {
          const lf = body.principalInertiaLocalFrame();
          const rm = quaternionToMatrix3([lf.x, lf.y, lf.z, lf.w]);
          const axes = [0, 1, 2].map((cix) => [rm[0][cix], rm[1][cix], rm[2][cix]]);
          rigid.tensorLocal = tensorFromPrincipal(moments, axes);
        }
      } catch (err) {
        rigid.rotationalInertiaError = String(err && err.message ? err.message : err);
      }
    }
    if (!rigid.tensorLocal && rigid.inertiaCalc && rigid.inertiaCalc.tensorCom) {
      rigid.tensorLocal = rigid.inertiaCalc.tensorCom.map((row) => [...row]);
    }
  }

  // ½ω·Iω，I 是 body-local COM central tensor；标量 fixed-axis 模型只计轴向投影。
  _rotationalKE(bind, w, q) {
    const rigid = bind.rigid;
    if (!rigid) return 0;
    const wl = rotateWorldToLocalParts(q, w);
    if (rigid.tensorLocal) {
      const t = rigid.tensorLocal;
      const lx = t[0][0] * wl[0] + t[0][1] * wl[1] + t[0][2] * wl[2];
      const ly = t[1][0] * wl[0] + t[1][1] * wl[1] + t[1][2] * wl[2];
      const lz = t[2][0] * wl[0] + t[2][1] * wl[1] + t[2][2] * wl[2];
      return Math.max(0, 0.5 * (wl[0] * lx + wl[1] * ly + wl[2] * lz));
    }
    if (rigid.scalarAxis && rigid.scalarAxisInertia != null) {
      const axial = wl[0] * rigid.scalarAxis[0] + wl[1] * rigid.scalarAxis[1] + wl[2] * rigid.scalarAxis[2];
      return 0.5 * rigid.scalarAxisInertia * axial * axial;
    }
    return 0;
  }

  // 写入 COM 口径转动遥测：L=I_COMω、keRot=½ω·I_COMω。torque 是 physics.loads
  // 在当前固定步求值后的世界轴外扭矩（含集中力偏心 r×F，不含接触内力求解噪声）。
  _writeRigidTelemetry(bind, q, w, out) {
    const rigid = bind.rigid;
    const loadTorque = rigid && rigid.loadResult ? rigid.loadResult.torqueCom : [0, 0, 0];
    out.torque[0] = loadTorque[0]; out.torque[1] = loadTorque[1]; out.torque[2] = loadTorque[2];
    out.angularMomentum[0] = 0; out.angularMomentum[1] = 0; out.angularMomentum[2] = 0;
    let keRot = 0;
    if (rigid && rigid.tensorLocal) {
      const wl = rotateWorldToLocalParts(q, w, _rotWL);
      const t = rigid.tensorLocal;
      _rotLL[0] = t[0][0] * wl[0] + t[0][1] * wl[1] + t[0][2] * wl[2];
      _rotLL[1] = t[1][0] * wl[0] + t[1][1] * wl[1] + t[1][2] * wl[2];
      _rotLL[2] = t[2][0] * wl[0] + t[2][1] * wl[1] + t[2][2] * wl[2];
      keRot = Math.max(0, 0.5 * (wl[0] * _rotLL[0] + wl[1] * _rotLL[1] + wl[2] * _rotLL[2]));
      const lw = rotateLocalToWorldParts(q, _rotLL, _rotLW);
      out.angularMomentum[0] = lw[0]; out.angularMomentum[1] = lw[1]; out.angularMomentum[2] = lw[2];
    } else if (rigid && rigid.scalarAxis && rigid.scalarAxisInertia != null) {
      const wl = rotateWorldToLocalParts(q, w, _rotWL);
      const a = rigid.scalarAxis;
      const axial = wl[0] * a[0] + wl[1] * a[1] + wl[2] * a[2];
      _rotLL[0] = a[0] * rigid.scalarAxisInertia * axial;
      _rotLL[1] = a[1] * rigid.scalarAxisInertia * axial;
      _rotLL[2] = a[2] * rigid.scalarAxisInertia * axial;
      keRot = 0.5 * rigid.scalarAxisInertia * axial * axial;
      const lw = rotateLocalToWorldParts(q, _rotLL, _rotLW);
      out.angularMomentum[0] = lw[0]; out.angularMomentum[1] = lw[1]; out.angularMomentum[2] = lw[2];
    }
    out.keRot = keRot;
    out.keTotal = out.keTrans + keRot;
    out.torqueMagnitude = Math.hypot(out.torque[0], out.torque[1], out.torque[2]);
    out.angularMomentumMagnitude = Math.hypot(out.angularMomentum[0], out.angularMomentum[1], out.angularMomentum[2]);
    out.power = out.torque[0] * w.x + out.torque[1] * w.y + out.torque[2] * w.z;
  }

  // transient force/torque 统一账：Rapier addForce/addTorque 是持续量，必须在每个固定步
  // 开头清一次，再由 legacy 恒力、弹簧止挡、板块摩擦、浮力与 physics.loads 各自叠加。
  // 无这些通道的场景完全不清零；有通道时也不再让 buoyancy/external 互相覆盖。
  _recomputeTransientForceFlags() {
    let legacyOrSpring = false;
    let loadForce = false;
    let loadTorque = false;
    for (const [, b] of this.binds) {
      const e = b.entity;
      const ph = e && e.physics ? e.physics : {};
      if (e && e.type === 'spring' && Array.isArray(e.attach) && e.attach.length === 2) legacyOrSpring = true;
      if (e && (e.type === 'torsionSpring' || e.type === 'flywheelBrake')) loadTorque = true;
      if (e && e.type === 'doubleRodEM') loadForce = true;
      if (!b.body || !e || ph.body !== 'dynamic') continue;
      if (Array.isArray(ph.force) || ph.frictionPair) legacyOrSpring = true;
      const loads = b.iface && Array.isArray(b.iface.loads) ? b.iface.loads : [];
      for (const load of loads) {
        if (load.type === 'force') {
          loadForce = true;
          const p = load.point || [0, 0, 0];
          if (Math.hypot(p[0] || 0, p[1] || 0, p[2] || 0) > 1e-12) loadTorque = true;
        } else if (load.type === 'torque') {
          loadTorque = true;
        }
      }
    }
    const buoyancy = !!(this._tanks && this._tanks.length);
    this._transientForceFlags = {
      forces: legacyOrSpring || buoyancy || loadForce,
      torques: loadTorque,
    };
  }

  _resetTransientForces() {
    const flags = this._transientForceFlags;
    if (!flags || (!flags.forces && !flags.torques)) return;
    for (const [, b] of this.binds) {
      if (!b.body || b.entity?.physics?.body !== 'dynamic') continue;
      if (flags.forces) b.body.resetForces(true);
      if (flags.torques && typeof b.body.resetTorques === 'function') b.body.resetTorques(true);
    }
  }

  // 探测屏静态仿射框架：matrix/inv 在 rebuild 时取一次。运行态文档编辑会触发 rebuild；
  // 屏幕本身不参与 Rapier，也不会在运行中自行运动。局部几何口径：屏面 z=0、
  // 有限矩形 |x|≤sx/2、|y|≤sy/2；thickness 只做视觉厚度，不扩展命中面。
  _prepareDetectorFrame(bind) {
    const p = bind.entity && bind.entity.params ? bind.entity.params : {};
    const posNum = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
    bind.mesh.updateMatrixWorld(true);
    let hitLayer = null;
    bind.mesh.traverse((o) => { if (!hitLayer && o.userData && o.userData.detectorHitLayer) hitLayer = o; });
    const matrix = bind.mesh.matrixWorld.clone();
    return {
      sx: posNum(p.sx ?? p.width, 1.2),
      sy: posNum(p.sy ?? p.height, 0.8),
      thickness: posNum(p.thickness, 0.012),
      enabled: p.enabled !== false,
      stopOnHit: p.stopOnHit !== false,
      matrix,
      inverse: matrix.clone().invert(),
      hitLayer,
      markerCount: 0,
    };
  }

  // Boris 子步线段 vs 全部探测屏。命中规则（显式几何规则，不是距离近视）：
  //   * 把线段两端用每个屏的 inverse matrixWorld 变到屏局部系；
  //   * 只在局部 z 符号相反（真正穿过 z=0）或终点落到 z=0（端点到达）时求交；
  //   * 起点已在屏面 z=0 的“离开”不算命中，避免端点命中在下一子步重复计；
  //     初始就精确躺在屏面上属于退化初始条件，本批不把它伪造成穿越；
  //   * 交点必须落在有限矩形内（边界含端点）；屏外穿无限平面不产生命中；
  //   * stopOnHit=true 的屏取最早命中并截断本子步；false 只记录，粒子继续。
  // 每次穿越都会记录；stopOnHit=true 因粒子进入终态 hit，自然只会有第一次命中。
  _detectorSegmentHits(x0, y0, z0, x1, y1, z1, t0, dt, vx0, vy0, vz0, vx1, vy1, vz1, out) {
    out.length = 0;
    for (const d of this._detectorBinds) {
      const f = d.detectorFrame;
      if (!f || !f.enabled) continue;
      mulMat4Point(f.inverse, x0, y0, z0, _detLA);
      mulMat4Point(f.inverse, x1, y1, z1, _detLB);
      const za = _detLA[2], zb = _detLB[2];
      const zeroA = Math.abs(za) <= DETECTOR_PLANE_EPS;
      const zeroB = Math.abs(zb) <= DETECTOR_PLANE_EPS;
      let u = null;
      if (zeroA) {
        continue;                         // 从屏面离开：不是新的穿越（端点到达已在上段记录）
      } else if (zeroB) {
        u = 1;                            // 子步终点精确到达屏面
      } else if ((za > 0) !== (zb > 0)) {
        u = za / (za - zb);               // 平面两侧严格穿越，线性插值求线段-平面交点
      } else {
        continue;
      }
      if (!(u >= -1e-10 && u <= 1 + 1e-10)) continue;
      u = Math.max(0, Math.min(1, u));
      const lx = _detLA[0] + (_detLB[0] - _detLA[0]) * u;
      const ly = _detLA[1] + (_detLB[1] - _detLA[1]) * u;
      const edgeTol = 1e-10;
      if (Math.abs(lx) > f.sx / 2 + edgeTol || Math.abs(ly) > f.sy / 2 + edgeTol) continue;
      mulMat4Point(f.matrix, lx, ly, 0, _detLW);
      // 命中速率按端点速率线性插值，而不是先线性插值速度矢量再取模：
      // 后者在纯 B 旋转中会人为低估弦中点速率（cos(θ/2) 假损耗）。Boris 的纯 B
      // 端点速率严格守恒，因此这里记录 2m/s 的物理速率；纯 E 直线加速时线性速率也精确。
      const sp0 = Math.hypot(vx0, vy0, vz0);
      const sp1 = Math.hypot(vx1, vy1, vz1);
      out.push({
        detectorId: d.entity.id,
        time: t0 + u * dt,
        pos: [_detLW[0], _detLW[1], _detLW[2]],
        speed: sp0 + (sp1 - sp0) * u,
        local: [lx, ly, 0],
        fraction: u,
        stop: f.stopOnHit !== false,
      });
    }
    if (out.length > 1) out.sort((a, b) => (a.fraction - b.fraction) || String(a.detectorId).localeCompare(String(b.detectorId)));
    return out;
  }

  _addDetectorHitMarker(db, hit) {
    const f = db && db.detectorFrame;
    const layer = f && f.hitLayer;
    if (!layer) return;
    const r = Math.max(0.016, Math.min(0.038, Math.min(f.sx, f.sy) * 0.035));
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xdcff73, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    marker.scale.set(r, r, r * 0.35);
    marker.position.set(hit.local[0], hit.local[1], 0);
    marker.renderOrder = 8;
    marker.userData.detectorHitMarker = true;
    marker.userData.hit = { time: hit.time, speed: hit.speed, particleId: hit.particleId };
    layer.add(marker);
    f.markerCount++;
    // 荧光余辉点上限：穿过模式圆周可每周期打两次，不能把 DOM/DrawCall 无界堆高。
    while (f.markerCount > 64 && layer.children.length) {
      const old = layer.children[0];
      layer.remove(old);
      if (old.geometry) old.geometry.dispose();
      if (old.material) old.material.dispose();
      f.markerCount--;
    }
  }

  _recordDetectorHit(particleBind, rawHit) {
    const particleId = particleBind.entity.id;
    const hit = {
      time: rawHit.time,
      pos: [...rawHit.pos],
      speed: rawHit.speed,
      detectorId: rawHit.detectorId,
      particleId,
      local: [...rawHit.local],
      fraction: rawHit.fraction,
      passThrough: rawHit.stop !== true,
    };
    let rec = this.sensorReadings.get(hit.detectorId);
    if (!rec) {
      rec = { kind: 'detector', count: 0, hits: [], lastHit: null, simT: hit.time };
      this.sensorReadings.set(hit.detectorId, rec);
    }
    rec.count++;
    rec.simT = hit.time;
    rec.lastHit = hit;
    rec.hits.push(hit);
    if (rec.hits.length > 200) rec.hits.shift();
    const p = particleBind.particle;
    if (!p.hit) p.hit = hit;               // 第一次命中（stop 模式也是唯一命中）
    p.lastHit = hit;                       // 穿过模式每次穿越都更新
    p.hitCount = (p.hitCount || 0) + 1;
    const db = this._detectorBinds.find((x) => x.entity && x.entity.id === hit.detectorId);
    if (db) this._addDetectorHitMarker(db, hit);
    return hit;
  }

  _createEntity(e) {
    const RAPIER = this.RAPIER;
    let c = null;
    try {
      c = this._reg.getComponent(e.type);
    } catch (err) {
      // R10 Batch-0：field 是接口冻结的数据实体，registry/可视化在后续批次落地。
      // 运行时不得因尚未注册而丢掉实体；用空 Group 承载变换，不建刚体、不求解场力。
      if (e.type !== 'field') throw err;
    }
    if (!c) {
      const mesh = new THREE.Group();
      const tr = e.transform || { pos: [0, 0, 0], rot: [0, 0, 0] };
      mesh.position.fromArray(tr.pos || [0, 0, 0]);
      mesh.rotation.set(...(tr.rot || [0, 0, 0]));
      if (tr.scale) mesh.scale.fromArray(tr.scale);
      mesh.visible = e.visible !== false;
      mesh.userData.entityId = e.id;
      mesh.userData.locked = e.locked === true;
      this.scene.add(mesh);
      // 保存原 entity 引用（含 physics/params 的冻结接口数据），telemetry/审计不重建、不裁剪它。
      const ibind = { entity: e, mesh, body: null, collider: null, geometry: null, interfaceOnly: true };
      ibind.iface = preparePhysicsInterface(e);
      this.binds.set(e.id, ibind);
      if (ibind.iface && ibind.iface.field) this._fieldBinds.push(ibind);
      return;
    }
    const geometry = c.buildGeometry(e.params);
    const material = this.M[e.render.material] || this.M.marble;
    const mesh = c.makeMesh ? c.makeMesh(e.params, material) : new THREE.Mesh(geometry, material);
    mesh.position.fromArray(e.transform.pos);
    mesh.rotation.set(...e.transform.rot);
    if (e.transform.scale) mesh.scale.fromArray(e.transform.scale);
    // 默认只接收阴影：投影子在确认实体带碰撞体后开启（传感器/标记/连接类免阴影 pass，PER-11）
    mesh.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    mesh.visible = e.visible !== false;
    mesh.userData.entityId = e.id;
    mesh.userData.locked = e.locked === true;
    this.scene.add(mesh);

    // R10 Batch-0：bind 继续保存原 entity 引用。inertia/loads/integrator/charge
    // 等已验证接口字段不在此处拆解/重建，因此不会因创建、telemetry 或审计快照被主动删除。
    const bind = { entity: e, mesh, body: null, collider: null, geometry };
    if(e.params?.recoilCart)bind.noRestClamp=true; // frictionless cart: tiny motion is still real
    // 公共物理接口承载快照（O-006/O-007 Batch-0）：一次性深拷贝+冻结；
    // telemetry/录制帧只引用该只读快照，120Hz 热路径不做结构化反序列化。
    bind.iface = preparePhysicsInterface(e);
    bind.rigid = this._prepareRigidInertia(e, bind.iface);
    // field 是正式 registry 可视化组件，但物理上仍是无质量/无碰撞的场区域数据实体。
    // Runtime 自己承担 interfaceOnly 边界（不再靠 workbench 应用层补票）：直接 Runtime
    // 建场时 telemetry/录制帧同样可读，且不会创建 Rapier body/collider。
    if (e.type === 'field' && e.physics && e.physics.body === 'none') {
      bind.interfaceOnly = true;
      this.binds.set(e.id, bind);
      this._fieldBinds.push(bind);
      return;
    }
    // detector 是正式可视组件，但物理权威只是「静态探测平面」：无论文档误写成
    // fixed/none/甚至 dynamic，都不创建任何 Rapier body/collider，绝不伪装碰撞体。
    // telemetry/录制仍走 interfaceOnly 静态实体口径；命中是由 Boris 轨迹线段求交产生的探测事件。
    if (e.type === 'detector') {
      bind.interfaceOnly = true;
      bind.detector = true;
      bind.detectorFrame = this._prepareDetectorFrame(bind);
      this.binds.set(e.id, bind);
      this._detectorBinds.push(bind);
      return;
    }
    // R10/O-006 陀螺进动：真实三维定点刚体方程的降阶独立通道。
    // 这里故意不创建 Rapier body/collider/joint——Rapier 定点陀螺在本步长下不能可靠承载
    // 高自转角速度的三维陀螺力矩耦合；若硬套 Revolute/球铰会产生双权威假证据。
    // 本 bind.gyro 的唯一状态 (q,ω_body) 同时驱动网格、telemetry、trails/rotTrails 与解释测量。
    if (e.type === 'gyroscope') {
      bind.interfaceOnly = true;
      const supportId = e.params && e.params.pivotSupport;
      const support = supportId && this._bindDocs ? this._bindDocs.entities.find((x) => x.id === supportId) : null;
      const supportOk = !!(support && support.physics && support.physics.body === 'fixed');
      if (supportOk) {
        bind.gyro = createGyroscopeState(e, this._bindDocs.gravity ?? -9.81,
          [mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w]);
        bind.gyro.validStructure = true;
        bind.gyroKin = gyroscopeKinematics(bind.gyro);
        this._gyroBinds.push(bind);
      } else {
        // 支点缺失时不偷偷补理想支点：保持无动力学状态，解释层按结构非法 supported:false。
        bind.gyroError = 'missing fixed pivot support';
      }
      this.binds.set(e.id, bind);
      return;
    }
    // 扭弹簧不是 Rapier impulse joint：它只是扭矩律组件。旋转自由度仍由
    // 固定轴承 revolute joint 唯一约束；每个固定步按真实 solver 姿态角 θ 计算
    // τ=-κ(θ-θ0)，再以 Rapier addTorque 作用于 dynamic 转子。无独立角状态/播放曲线。
    if (e.type === 'torsionSpring') {
      bind.isLink = true;
      bind.linkStatic = true;
      bind.torsionSpring = {
        axis: Array.isArray(e.params?.axis) ? [...e.params.axis] : [0, 1, 0],
        stiffness: Number(e.params?.stiffness) || 0,
        restAngle: Number(e.params?.restAngle) || 0,
        attach: Array.isArray(e.attach) ? [...e.attach] : [],
        thetaState: { prevRaw: null, unwrapped: 0 },
        last: null,
      };
      this.binds.set(e.id, bind);
      this._torsionBinds.push(bind);
      return;
    }
    // 飞轮制动器同样不是 Rapier impulse joint/接触块模型：它是集总 Coulomb
    // 制动扭矩律组件。旋转自由度仍由固定轴承 revolute joint 唯一约束；
    // 每步读取真实 solver ω，施加 τf=μNR 的反向角冲量，静止时用不超过
    // 库仑上限的静摩擦角冲量钳到零（绝不反向驱动）。
    if (e.type === 'flywheelBrake') {
      bind.isLink = true;
      bind.linkStatic = true;
      bind.flywheelBrake = {
        axis: Array.isArray(e.params?.axis) ? [...e.params.axis] : [0, 1, 0],
        frictionCoefficient: Number(e.params?.frictionCoefficient ?? e.params?.mu) || 0,
        normalForce: Number(e.params?.normalForce) || 0,
        radius: Number(e.params?.radius) || 0,
        contactAngle: Number(e.params?.contactAngle) || 0,
        attach: Array.isArray(e.attach) ? [...e.attach] : [],
        last: null,
      };
      this.binds.set(e.id, bind);
      this._brakeBinds.push(bind);
      return;
    }
    if (e.type === 'doubleRodEM') {
      bind.isLink = true;
      bind.linkStatic = true;
      const ax0 = Array.isArray(e.params?.driveAxis) ? e.params.driveAxis : [1, 0, 0];
      const an0 = Math.hypot(ax0[0], ax0[1], ax0[2]) || 1;
      const fax0 = Array.isArray(e.params?.fieldAxis) ? e.params.fieldAxis : [0, 1, 0];
      const fan0 = Math.hypot(fax0[0], fax0[1], fax0[2]) || 1;
      bind.doubleRodEM = {
        magneticField: Number(e.params?.magneticField ?? e.params?.B) || 0,
        railLength: Math.max(0.05, Number(e.params?.railLength ?? e.params?.L) || 1.0),
        resistance: Math.max(1e-6, Number(e.params?.resistance ?? e.params?.R) || 1.0),
        R1: Number(e.params?.R1 ?? 0),
        R2: Number(e.params?.R2 ?? 0),
        driveAxis: [ax0[0] / an0, ax0[1] / an0, ax0[2] / an0],
        fieldAxis: [fax0[0] / fan0, fax0[1] / fan0, fax0[2] / fan0],
        attach: Array.isArray(e.attach) ? [...e.attach] : [],
        jouleHeat: 0,
        preStepCurrent: 0,
        last: null,
      };
      this.binds.set(e.id, bind);
      this._doubleRodEMBinds.push(bind);
      this.doubleRodEMTrails.set(e.id, []);
      return;
    }
    // 连接类（绳/弹簧）：attach 两个实体，建 rope/spring 关节；网格由 _syncLinks 每帧拉伸
    if (c.isLink && Array.isArray(e.attach) && e.attach.length === 2) {
      const bodyA = this.binds.get(e.attach[0]), bodyB = this.binds.get(e.attach[1]);
      if (bodyA && bodyA.body && bodyB && bodyB.body) {
        const v = (a) => new RAPIER.Vector3(a[0], a[1], a[2]);
        let jd = null;
        if (e.type === 'rope') jd = RAPIER.JointData.rope(e.params.length, v([0, 0, 0]), v([0, 0, 0]));
        else if (e.type === 'spring') {
          // RP-FIX（口径统一）：胡克形变按「表面长度」计——线圈渲染在两表面之间（F7），
          // 关节静长补上两端支撑投影 pad，使 F=k·(表面距−原长)：学生看到的线圈长度
          // 与 Δx 一致（中心距口径会把没入球内的一段也算形变，视觉与公式矛盾）。
          const pad = this.springSurfacePad(e);
          bind.springPad = pad;
          if(e.params.recoilContact==='fixed-end'){
            const fixedEnd=this.fixedEndSpringSetup(e);
            if(fixedEnd){
              bind.recoilSpring={pair:[bodyA,bodyB],fixedEnd,releasedAt:null,lastForce:0,impulseNs:0};
              fixedEnd.cart.noRestClamp=true;
            }
          }else if(e.params.recoilContact){
            const sides=[bodyA.entity.params?.recoilCart,bodyB.entity.params?.recoilCart];
            if(sides.includes('left')&&sides.includes('right')&&bodyA.body.isDynamic()&&bodyB.body.isDynamic()&&
               [e.params.restLength,e.params.stiffness,pad].every(x=>x>0&&Number.isFinite(x))&&e.params.damping===0){
              bind.recoilSpring={pair:[bodyA,bodyB],releasedAt:null,lastForce:0,impulseNs:0};
            }
          }else jd = RAPIER.JointData.spring(e.params.restLength + pad, e.params.stiffness, e.params.damping || 0, v([0, 0, 0]), v([0, 0, 0]));
        }
        else if (e.type === 'hinge') {
          // 锚点 = 铰链实体自身位置（世界）→ 各 body 局部（忽略基座/臂的旋转，教学简化）
          const w = e.transform.pos;
          const pa = bodyA.body.translation(), pb = bodyB.body.translation();
          const a1 = v([w.x - pa.x, w.y - pa.y, w.z - pa.z]);
          const a2 = v([w.x - pb.x, w.y - pb.y, w.z - pb.z]);
          const ax = e.jointAxis || [0, 0, 1];
          jd = RAPIER.JointData.revolute(a1, a2, v(ax));
        }
        if (jd) {
          try {
            const linkJoint = this.world.createImpulseJoint(jd, bodyA.body, bodyB.body, true);
            if (e.type === "spring") bind.springJoint = linkJoint;
          } catch (err) {
            this.linkFailures.push({ type: e.type, id: e.id, error: String(err && err.message) });
          }
        } else if(!bind.recoilSpring) {
          this.linkFailures.push({ type: e.type, id: e.id, error: e.params?.recoilContact==='fixed-end'?'固定端只推需实心支座、对齐静止箱车、光滑轨道和有效预压':e.params?.recoilContact?'单向压簧未绑定于两自由小车':`未知/未实现的连接类型 \${e.type}` });
        }
      } else {
        // O-004：此前 bind.isLink 仍成立，连接像“存在”；实际关节根本没建，必须入账。
        this.linkFailures.push({
          type: e.type, id: e.id,
          error: `attach 端点实体或刚体缺失（${e.attach?.join('→')}）`,
        });
      }
      // U-01：绳/弹簧虽然没有碰撞体，但它们是可见受力构件，必须参与投影。
      // 此前 castShadow 只在 bind.collider 存在时开启，link 提前 return 导致绳子永远无影。
      if (e.type === 'rope' || e.type === 'spring') {
        mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      }
      bind.isLink = true;
      bind.linkStatic = c.linkStatic === true;
      this.binds.set(e.id, bind);
      return;
    }
    // 带电运动体架构铁律：Boris 是 Runtime 内独立粒子通道，绝不创建 Rapier dynamic
    // 刚体形成双权威。O-007 Batch-1B 起 _borisStep 真正推进这份状态（integration=
    // 'solved/boris'）：q(E+v×B) 洛伦兹力、interface integrator substeps 固定步内细分。
    // 唯一权威状态仍是同一个 bind.particle：mesh/telemetry/录制帧全部只读它，
    // 不开放第二条渲染/录制通道。本批仍不耦合世界重力（EM 主导理想化，
    // enabled=false/无场时粒子按惯性匀速直进而不是下落）；探测屏命中是独立
    // 几何探测事件，不建模 Rapier collision/冲量/反弹。
    if (bind.iface.ownership === 'boris') {
      const substeps = Number.isInteger(bind.iface.integrator?.substeps) && bind.iface.integrator.substeps >= 1
        ? bind.iface.integrator.substeps : 8;
      // 碰撞配置严格读取：非法 collisionMode/radius/restitution 直接抛错，绝不静默改。
      // radius 缺省回退球体视觉半径（含 transform.scale 三轴均值）；显式 radius=0 表示真正点粒子。
      const pcol = readParticleCollisionConfig(e);
      const sc = Array.isArray(e.transform?.scale) ? e.transform.scale : [1, 1, 1];
      const smean = sc.every((x) => Number.isFinite(x) && x > 0) ? (sc[0] + sc[1] + sc[2]) / 3 : 1;
      const baseRadius = pcol.explicitRadius
        ? pcol.radius
        : (Number.isFinite(e.params?.radius) && e.params.radius > 0 ? e.params.radius : 0);
      const collisionRadius = Math.max(0, baseRadius * smean);
      bind.particle = {
        channel: 'boris',
        adapter: PHYSICS_ADAPTER_BOUNDARIES.chargedParticle,
        integration: 'solved/boris',
        pos: [...e.transform.pos],
        vel: [...(e.physics.linvel || [0, 0, 0])],
        mass: Number.isFinite(bind.iface.charge?.mass) ? bind.iface.charge.mass : (Number.isFinite(e.physics.mass) ? e.physics.mass : 0),
        charge: bind.iface.chargeQ,
        substeps,
        // out-of-world 是每步重算的几何事实（不锁存）：粒子允许飞出世界包络，
        // 本批规则=继续积分（运动学上粒子依然存在），只把状态透明标记出来，
        // 不伪装成已经完成屏幕撞击/碰撞/吸收。
        outOfWorld: false,
        state: 'active',
        hit: null,              // 第一次探测屏命中 {time,pos,speed,detectorId,...}
        lastHit: null,          // 穿过模式下最近一次命中；sensorReadings(detectorId).hits 是全量账
        hitCount: 0,
        lastE: [0, 0, 0],       // 最近一个子步采样到的场均（诊断/教学读出用）
        lastB: [0, 0, 0],
        // 电场做功账（只读诊断，绝不反哺速度）：Boris 子步内 E 按中点冻结且匀强，
        // 因此 W=qE·Δx 是该子步电场功的精确代数账；磁旋转保 |v| 不做功。
        workElectric: 0,
        lastElectricWork: 0,        // 最近一个固定步内所有子步合计（J）
        lastElectricPower: 0,       // lastElectricWork / FIXED_H（W）
        collisionMode: pcol.mode,
        collisionRadius,
        collisionRestitution: pcol.restitution,
        collisionExplicitRestitution: pcol.explicitRestitution,
        collisionModel: pcol.model,
        collisionHitCount: 0,
        lastCollision: null,
      };
      this.binds.set(e.id, bind);
      this._borisBinds.push(bind);
      return;
    }
    // gravitating 天体走自写 velocity-Verlet n 体积分（辛积分器，能量长期有界），不建 Rapier 刚体：
    // 天体间纯引力作用，无需碰撞体；渲染网格仍归 three（物理与视觉分离）。
    if (e.physics.body !== 'none' && !e.physics.gravitating) {
      // The existing fixed-kind editor entry has an explicit prescribed vertical motion
      // only when it is a dedicated, horizontal elevator scale; no occupant is constrained.
      if(e.type==='box'&&e.physics.body==='fixed'&&validElevatorScaleDrive(e.params.elevatorDrive)&&
         e.transform.rot.every(x=>x===0))bind.elevatorDrive=e.params.elevatorDrive;
      const desc=bind.elevatorDrive?RAPIER.RigidBodyDesc.kinematicPositionBased():
        e.physics.body==='fixed'?RAPIER.RigidBodyDesc.fixed():RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true);
      // 出生动效（AG-V2）：无初速动态体从文档位姿上方 4cm 落下——落+微弹+入稳，
      // 不许开局即稳态。教学精度安全：explainIncline/projectile 的理论以 series[0]
      // 实际出生高度为基准，这 4cm 被理论自动吸收（errPct 不受污染）。
      // 豁免：带初速（轨迹题）、天体（自积分）、转台 spinLock（悬空盘不落）、
      // gravityScale=0（理想化悬空场景——两球平面错位会让接触事件早于解析步，
      // 碰撞报告抓到速度未变的幽灵事件，p26 实测）、onPulley、spawnDrop:false。
      // RP-FIX（F3，2026-11）：被绳/弹簧连接的体不再出生上抛（连接体被猛拉=「球莫名
      // 飞起来」主源之一）；贴支撑面静置的体也不再上抛（编辑态→运行态画面跳变+
      // 落地即产生碰撞事件）。_resolveSpawnDrops 在全部实体建完后二次裁定。
      const spawnDrop = 0;
      desc.setTranslation(e.transform.pos[0], e.transform.pos[1], e.transform.pos[2]).setRotation(quatFromEuler(RAPIER, e.transform.rot));
      const body = this.world.createRigidBody(desc);
      bind.spawnLift = 0;   // 零初态坠落：严格按题目声明的初始位置与速度创建刚体
      if (e.physics.body === 'dynamic') {
        body.setLinvel({ x: e.physics.linvel[0], y: e.physics.linvel[1], z: e.physics.linvel[2] }, true);
        body.setAngvel({ x: e.physics.angvel[0], y: e.physics.angvel[1], z: e.physics.angvel[2] }, true);
        body.setLinearDamping(e.physics.linDamping);
        body.setAngularDamping(e.physics.angDamping);
        body.setGravityScale(e.physics.gravityScale, true);
        // 理想轴承：薄盘转台在滑块载荷下会绕水平轴摇摆（真实但非题设），锁成只绕 Y 转+平动锁死
        if (e.physics.spinLock) {
          body.setEnabledTranslations(false, false, false, true);
          body.setEnabledRotations(false, true, false, true);
        }
        // 板块/滑块教学理想化：只研究平动，锁住由接触摩擦引起的倾覆/翻滚力矩
        if (e.physics.lockRotation) body.setEnabledRotations(false, false, false, true);
        // A genuine guide, not a velocity/position script: the straight rail removes
        // side/vertical translation and yaw; both cart bodies remain free along +/−X.
        const guides=this._bindDocs?.entities;
        if(e.type==='box'&&['left','right'].includes(e.params.cartImpact)&&guides&&cartImpactParts(guides).length===3&&
           guides.some(x=>x.type==='ground'&&x.params.cartImpactTrack===true&&x.physics.body==='fixed')){
          body.setEnabledTranslations(true, false, false, true);
          body.setEnabledRotations(false, false, false, true);
        }
      }
      // B4 / 渲染-物理缩放一致性：几何参数与网格非均匀缩放全量同步到碰撞体
      const { colDesc, extras } = this._buildScaledCollider(e, c, RAPIER);
      // 质量双计防线：interface inertia 一旦接管质量属性，碰撞几何不再携带同一份质量；
      // 全部质量/COM 主惯量只经 RigidBody.setAdditionalMassProperties 进入求解器。
      const useRigidMassProps = e.physics.body === 'dynamic'
        && !!(bind.rigid && bind.rigid.massProperties)
        && typeof body.setAdditionalMassProperties === 'function';
      if (colDesc) {                                 // track 等解析约束组件无碰撞体
        colDesc.setFriction(e.type === 'conveyor' ? 0 : e.physics.friction).setRestitution(e.physics.restitution)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
        // The shared track stays non-bouncy when the paired carts change their contact e.
        if(e.type==='ground'&&e.params.cartImpactTrack===true&&e.physics.restitution===0)
          colDesc.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
        if(e.type==='ramp'&&e.physics.slopeContactFrictionRule==='min')
          colDesc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
        if (e.physics.body === 'dynamic') {
          if (useRigidMassProps) colDesc.setMass(0);
          else if (e.physics.mass > 0) colDesc.setMass(e.physics.mass);
        }
        bind.collider = this.world.createCollider(colDesc, body);
        this._registerParticleSolidCollider(bind, bind.collider);
      }
      // 复合体附加碰撞体（U-LIQ：tank 四壁与底同一 fixed 刚体 / waveFloor 安全底衬）
      bind.extraColliders = [];
      for (const extra of extras) {
        extra.setFriction(e.physics.friction).setRestitution(e.physics.restitution);
        if (useRigidMassProps && typeof extra.setMass === 'function') extra.setMass(0);
        const exCol = this.world.createCollider(extra, body);
        bind.extraColliders.push(exCol);
        this._colOwner.set(exCol.handle, e.id);
        this._registerParticleSolidCollider(bind, exCol);
      }
      if (e.type === 'tank') {
        if (!this._tanks) this._tanks = [];
        this._tanks.push(bind);
      }
      if (e.params.noCollide && bind.collider) {
        // noCollide：保留质量/惯性（joint 求解需要），但不与任何东西碰撞
        bind.collider.setCollisionGroups((0x0002 << 16) | 0);
      }
      if (bind.collider) {
        mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        this._colOwner.set(bind.collider.handle, e.id);
      }
      bind.body = body;
      if (useRigidMassProps) this._applyRigidMassProperties(bind);
      this._cacheRotationalInertia(bind);
    }
    this.binds.set(e.id, bind);
    if(e.type==='pressureProbe')this._pressureProbeBinds.push(bind);
    if(e.type==='timer'&&e.physics.body==='fixed'&&mesh.userData.photoWindow){
      mesh.updateMatrixWorld(true);
      this._photogates.push({e, inv:mesh.matrixWorld.clone().invert(), size:mesh.userData.photoWindow,
        beamY:mesh.userData.photoBeamY, beamAxisAligned:e.transform.rot.every(v=>Math.abs(v)<BEAM_EPS)
          &&(e.transform.scale??[1,1,1]).every(v=>v===1)});
    }
  }

  // 根据 transform.scale 构建与渲染网格完全对齐的物理碰撞体（覆盖斜坡/曲面及非均匀缩放体）
  _buildScaledCollider(e, c, RAPIER) {
    const sc = Array.isArray(e.transform?.scale) ? e.transform.scale : [1, 1, 1];
    const [kx, ky, kz] = sc;
    const valid = [kx, ky, kz].every((k) => Number.isFinite(k) && k > 0);
    const isScaled = valid && (Math.abs(kx - 1) > 1e-4 || Math.abs(ky - 1) > 1e-4 || Math.abs(kz - 1) > 1e-4);
    const colParams = (isScaled && scaleShapeParams(e.type, e.params, sc)) || e.params;
    let colDesc = null;
    if (isScaled && (e.type === 'sphere' || e.type === 'celestial')) {
      if (Math.abs(kx - ky) < 1e-4 && Math.abs(ky - kz) < 1e-4) {
        colDesc = c.buildCollider(RAPIER, { ...e.params, radius: (e.params.radius ?? 0.15) * kx });
      } else {
        const g = new THREE.SphereGeometry(e.params.radius ?? 0.15, 22, 14);
        const pos = g.attributes.position.array;
        const pts = new Float32Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) {
          pts[i] = pos[i] * kx; pts[i + 1] = pos[i + 1] * ky; pts[i + 2] = pos[i + 2] * kz;
        }
        g.dispose();
        colDesc = RAPIER.ColliderDesc.convexHull(pts) || c.buildCollider(RAPIER, colParams);
      }
    } else if (isScaled && e.type === 'cylinder' && Math.abs(kx - kz) >= 1e-4) {
      const r = e.params.radius ?? 0.12, h = e.params.height ?? 0.3;
      const g = new THREE.CylinderGeometry(r, r, h, 24);
      const pos = g.attributes.position.array;
      const pts = new Float32Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        pts[i] = pos[i] * kx; pts[i + 1] = pos[i + 1] * ky; pts[i + 2] = pos[i + 2] * kz;
      }
      g.dispose();
      colDesc = RAPIER.ColliderDesc.convexHull(pts) || c.buildCollider(RAPIER, colParams);
    } else if (isScaled && e.type === 'ramp') {
      colDesc = c.buildCollider(RAPIER, {
        ...e.params,
        length: (e.params.length ?? 1.6) * kx,
        height: (e.params.height ?? 0.8) * ky,
        width: (e.params.width ?? 0.5) * kz,
      });
    } else if (isScaled && (e.type === 'curvedRamp' || e.type === 'bowl' || e.type === 'waveFloor')) {
      const g = c.buildGeometry(e.params);
      const pos = g.attributes.position.array;
      const idx = g.index ? g.index.array : null;
      if (pos && idx) {
        const verts = new Float32Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) {
          verts[i] = pos[i] * kx; verts[i + 1] = pos[i + 1] * ky; verts[i + 2] = pos[i + 2] * kz;
        }
        const indices = idx instanceof Uint32Array ? idx : new Uint32Array(idx);
        colDesc = RAPIER.ColliderDesc.trimesh(
          verts, indices, RAPIER.TriMeshFlags ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined,
        );
      } else {
        colDesc = c.buildCollider(RAPIER, colParams);
      }
      g.dispose();
    } else {
      colDesc = c.buildCollider(RAPIER, colParams);
    }
    let extras = [];
    if (c.buildExtraColliders) {
      if (isScaled && e.type === 'waveFloor') {
        extras = c.buildExtraColliders(RAPIER, {
          ...e.params,
          sx: (e.params.sx ?? 6) * kx,
          sz: (e.params.sz ?? 1.6) * kz,
          waveAmp: (e.params.waveAmp ?? 0.05) * ky,
        });
      } else {
        extras = c.buildExtraColliders(RAPIER, colParams);
      }
    }
    return { colDesc, extras };
  }

  // ============ 出生位二次裁定（RP-FIX F3）：贴支撑面的体撤掉 4cm 出生上抛 ============
  // 判据：体底面下方 [-2cm, +5cm] 窗口内存在别的实体承载面（xz 水平重叠 > 体投影 25%）。
  // 静置体不再「开局跳一下」，落地碰撞事件（会污染碰撞报告/碰撞时刻 UI）也随之消失。
  // 自由空中的体保留 AG-V2 落生动效。AABB 用视觉网格口径（Box3.setFromObject，
  // boundingBox 首算后缓存——rebuild 毫秒级，16 实体场景可忽略）。
  _resolveSpawnDrops(doc) {
    const dropped = [...this.binds.values()].filter((b) => b.spawnLift > 0 && b.body);
    if (!dropped.length) return;
    const boxes = [];
    for (const b of this.binds.values()) {
      if (!b.mesh || b.isLink) continue;
      boxes.push({ id: b.entity.id, box: new THREE.Box3().setFromObject(b.mesh) });
    }
    const foot = new THREE.Box3();
    for (const b of dropped) {
      // mesh 在 _createEntity 里放在文档位姿（上抛只进了 body）——包围盒即文档姿态
      const bb = new THREE.Box3().setFromObject(b.mesh);
      const bot = bb.min.y;
      const area = Math.max((bb.max.x - bb.min.x) * (bb.max.z - bb.min.z), 1e-6);
      let supported = false;
      for (const o of boxes) {
        if (o.id === b.entity.id) continue;
        const top = o.box.max.y;
        // 承载=嵌入或贴合（bot 低于/齐平支撑顶，3mm 浮点缝余量）。缝隙 >3mm 的悬空体
        // 保留出生下落（AG-V2 p38 契约：留 5mm 缝也要落+微弹+入稳）；撤抬升只针对
        // 贴面静置（编辑态→运行态跳变）与被埋（弹射抵消初速）两类真问题。
        if (top < bot - 0.003) continue;
        const ox = Math.min(bb.max.x, o.box.max.x) - Math.max(bb.min.x, o.box.min.x);
        const oz = Math.min(bb.max.z, o.box.max.z) - Math.max(bb.min.z, o.box.min.z);
        if (ox <= 0 || oz <= 0) continue;
        if ((ox * oz) / area < 0.25) continue;                // 水平重叠份额
        supported = true;
        break;
      }
      if (supported) {
        const p = b.entity.transform.pos;
        b.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
        b.spawnLift = 0;
      }
    }
  }

  // ============ 约束（entity.joints，场景文档可序列化） ============
  _createJoints(doc) {
    this._spinSlots.length = 0;
    const vec = (a) => new this.RAPIER.Vector3(a[0], a[1], a[2]);
    for (const e of doc.entities) {
      for (const j of (e.joints || [])) {
        this.jointStats.expected++;
        const bindA = this.binds.get(e.id), bindB = this.binds.get(j.target);
        if (!bindA || !bindA.body || !bindB || !bindB.body) {
          this.jointFailures.push({
            type: j.type, target: j.target,
            error: `joint 端点实体或刚体缺失（${e.name || e.id} → ${j.target}）`,
          });
          continue;
        }
        // 转台径向滑槽（spinLock）：Rapier 旋转 prismatic 在质量可比时限位泄漏，改走守恒律驱动
        if (j.type === 'prismatic' && e.physics.spinLock) {
          // 捕获初始对轴角动量 L0 = I_t·ω0 + m·(ρ×v)_y（与 rotationInfo 同口径）
          const tp = bindA.body.translation(), sp = bindB.body.translation();
          const sv0 = bindB.body.linvel(), tw0 = bindA.body.angvel();
          const compT = this._reg.getComponent(e.type);
          const compS = this._reg.getComponent(bindB.entity.type);
          const It0 = compT && compT.inertiaY ? compT.inertiaY(e.params, e.physics.mass) : 0;
          const Is0 = compS && compS.inertiaY ? compS.inertiaY(bindB.entity.params, bindB.entity.physics.mass) : 0;
          const rx = sp.x - tp.x, rz = sp.z - tp.z;
          const L0 = It0 * tw0.y
            + bindB.entity.physics.mass * (rz * sv0.x - rx * sv0.z)
            + Is0 * bindB.body.angvel().y;
          this._spinSlots.push({
            tableId: e.id, sliderId: j.target,
            limits: j.limits || [0.15, 1.05], anchor1: j.anchor1 || [0, 0.14, 0],
            L0,
          });
          this.jointStats.created++;
          continue;
        }
        try {
          let jd = null;
          if (j.type === 'prismatic') {
            jd = this.RAPIER.JointData.prismatic(vec(j.anchor1), vec(j.anchor2), vec(j.axis));
            if (j.limits) {                       // 高层通道：intoRaw 读 limitsEnabled/limits
              jd.limitsEnabled = true;
              jd.limits = j.limits;
            }
          } else if (j.type === 'revolute') {
            jd = this.RAPIER.JointData.revolute(vec(j.anchor1 || [0, 0, 0]), vec(j.anchor2 || [0, 0, 0]), vec(j.axis || [0, 0, 1]));
          } else if (j.type === 'fixed' || j.type === 'weld') {
            // 通用刚接/焊接约束：frame1/frame2 是 body-local 参考姿态（四元数 [x,y,z,w]）。
            // 缺省 identity 表示建场位姿已经按目标相对姿态摆放；这不是视觉附着，
            // Rapier 会在每个求解步真实消除两体间全部相对自由度。
            const quat = (q) => {
              const a = Array.isArray(q) ? q : [0, 0, 0, 1];
              return { x: a[0] || 0, y: a[1] || 0, z: a[2] || 0, w: a[3] == null ? 1 : a[3] };
            };
            jd = this.RAPIER.JointData.fixed(
              vec(j.anchor1 || [0, 0, 0]), quat(j.frame1),
              vec(j.anchor2 || [0, 0, 0]), quat(j.frame2),
            );
          }
          if (jd) {
            this.world.createImpulseJoint(jd, bindA.body, bindB.body, true);
            this.jointStats.created++;
          } else {
            this.jointFailures.push({ type: j.type, target: j.target, error: `未知关节类型 ${j.type}` });
          }
        } catch (err) {
          // 单个约束失败不炸 rebuild，但必须可见
          console.warn('[runtime] joint 创建失败:', j.type, err && err.message);
          this.jointFailures.push({ type: j.type, target: j.target, error: String(err && err.message) });
        }
      }
    }
  }

  // ============ 阿特伍德/带质量滑轮耦合约束 ============
  // 普通 atwood 保持理想轻滑轮近似；params.massivePulley=true 时启用固定轴冲量耦合：
  //   C1: vy_L + vy_R = 0          （轻绳不可伸长）
  //   C2: vy_R - R·ωz = 0          （绳-轮无打滑；左切点号约定与 Rω 一致）
  // 每固定步先用 Rapier 求解重力/接触/轴承 joint，再对速度约束求拉氏乘子冲量。
  // 冲量同时作用于两悬挂体质心与滑轮绕 z 角速度；位置用「步前位置 + 约束后速度·h」
  // 重积分，等价 semi-implicit Euler 的约束投影。该模块不是脚本动画：不读时间轴、不套闭式轨迹，
  // 每步只根据当前 solver 状态求约束冲量。轴承摩擦与绳滑明确不支持。
  _collectPulleyPairs(doc) {
    this._pulleyPairs = [];
    const pulleys = doc.entities.filter((e) => e.type === 'pulley');
    if (!pulleys.length) return;
    for (const pl of pulleys) {
      const balls = doc.entities.filter((e) => e.physics.onPulley === pl.id && e.physics.body === 'dynamic');
      if (balls.length !== 2) continue;
      const states = balls.map((e) => {
        const b = this.binds.get(e.id);
        return { id: e.id, entity: e, body: b.body, mesh: b.mesh, m: e.physics.mass || 1, home: [...e.transform.pos], y0: e.transform.pos[1] };
      });
      // 绳长常数 C = y_left + y_right（初始竖直坐标和，两侧绳段等高布置）
      states.sort((a, b) => a.home[0] - b.home[0]);          // 左侧在前
      const pb = this.binds.get(pl.id);
      const R = pl.params?.radius || 0.3;
      const inertiaInfo = pulleyInertiaZ(pl);
      const massive = pl.params?.massivePulley === true;
      this._pulleyPairs.push({
        pulleyId: pl.id,
        idA: states[0].id,
        idB: states[1].id,
        pulleyEntity: pl,
        pulleyBody: pb && pb.body ? pb.body : null,
        pulleyBind: pb || null,
        R,
        totalLen: Math.max(0, pl.transform.pos[1] - states[0].y0) + Math.max(0, pl.transform.pos[1] - states[1].y0),
        C: states[0].y0 + states[1].y0,
        balls: states,
        massive,
        noSlip: pl.params?.noSlip !== false,
        bearingFriction: pl.params?.bearingFriction ?? pl.physics?.bearingFriction ?? 0,
        inertia: Number.isFinite(inertiaInfo.inertia) ? inertiaInfo.inertia : 0,
        inertiaSource: inertiaInfo.source,
        couplingActive: false,
        pre: null,
        last: null,
      });
    }
  }

  _capturePulleyPre() {
    for (const pair of this._pulleyPairs || []) {
      const [a, b] = pair.balls;
      const pq = pair.pulleyBody ? pair.pulleyBody.rotation() : null;
      pair.pre = {
        pa: { ...a.body.translation() },
        pb: { ...b.body.translation() },
        pq: pq ? { x: pq.x, y: pq.y, z: pq.z, w: pq.w } : null,
      };
    }
  }

  // z 轴定轴角从 quaternion 提取（revolute joint 已锁住 x/y；微小数值残差不入积分状态）。
  _zAngleFromQuat(q) {
    return Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
  }

  _setZRotation(body, theta) {
    body.setRotation({ x: 0, y: 0, z: Math.sin(theta / 2), w: Math.cos(theta / 2) }, true);
  }

  _constrainAtwood() {
    for (const pair of this._pulleyPairs) {
      const [a, b] = pair.balls;
      const massiveReady = !!(pair.massive && pair.noSlip && Math.abs(pair.bearingFriction) <= 1e-12
        && pair.pulleyBody && pair.pulleyEntity.physics?.body === 'dynamic');
      pair.couplingActive = massiveReady;
      if (massiveReady) {
        this._constrainMassivePulley(pair);
        continue;
      }
      const pa = a.body.translation(), pb = b.body.translation();
      const va = a.body.linvel(), vb = b.body.linvel();
      // 理想轻滑轮位置投影：y1 + y2 = C，修正量按质量反比分配（轻侧多动 = 张力动力学正确）；
      // 速度 = 重力积分速度 + 位置修正/h（PBD 一致性：投影隐含的冲量进入速度，重力不被吞）
      const viol = pa.y + pb.y - pair.C;
      const wA = b.m / (a.m + b.m), wB = a.m / (a.m + b.m);
      const yA = pa.y - viol * wA, yB = pb.y - viol * wB;
      a.body.setTranslation({ x: a.home[0], y: yA, z: a.home[2] }, true);
      b.body.setTranslation({ x: b.home[0], y: yB, z: b.home[2] }, true);
      a.body.setLinvel({ x: 0, y: va.y + (yA - pa.y) / FIXED_H, z: 0 }, true);
      b.body.setLinvel({ x: 0, y: vb.y + (yB - pb.y) / FIXED_H, z: 0 }, true);
      pair.last = {
        t: this.simT,
        mode: pair.massive ? 'unsupported-massive-config' : 'ideal-massless',
        tensionLeft: null,
        tensionRight: null,
        slipResidual: null,
      };
    }
  }

  _constrainMassivePulley(pair) {
    const [a, b] = pair.balls;
    const pre = pair.pre || {
      pa: { ...a.body.translation() },
      pb: { ...b.body.translation() },
      pq: pair.pulleyBody ? { ...pair.pulleyBody.rotation() } : null,
    };
    const va0 = a.body.linvel(), vb0 = b.body.linvel();
    const w0 = pair.pulleyBody.angvel();
    const v1 = va0.y, v2 = vb0.y, om = w0.z;
    const m1 = Math.max(1e-9, a.body.mass ? a.body.mass() : a.m);
    const m2 = Math.max(1e-9, b.body.mass ? b.body.mass() : b.m);
    const R = Math.max(1e-9, pair.R);
    const I = Math.max(0, pair.inertia || 0);
    let nv1, nv2, no, lambda1, lambda2;
    if (I > 1e-12) {
      // K·λ = -J·v_free；广义速度序 [vyL,vyR,ωz]
      // J1=[1,1,0], J2=[0,1,-R]。λ/h 即两侧绳段平均约束力。
      const k11 = 1 / m1 + 1 / m2;
      const k12 = 1 / m2;
      const k22 = 1 / m2 + (R * R) / I;
      const rhs1 = -(v1 + v2);
      const rhs2 = -(v2 - R * om);
      const det = k11 * k22 - k12 * k12;
      if (!(Math.abs(det) > 1e-14)) return;
      lambda1 = (rhs1 * k22 - k12 * rhs2) / det;
      lambda2 = (k11 * rhs2 - k12 * rhs1) / det;
      nv1 = v1 + lambda1 / m1;
      nv2 = v2 + (lambda1 + lambda2) / m2;
      no = om - R * lambda2 / I;
    } else {
      // I=0 是理想滑轮极限：只保留绳长速度约束；无阻力矩，滑轮按无打滑关系随绳转动。
      const k = 1 / m1 + 1 / m2;
      lambda1 = -(v1 + v2) / k;
      lambda2 = 0;
      nv1 = v1 + lambda1 / m1;
      nv2 = v2 + lambda1 / m2;
      no = nv2 / R;
    }

    // 约束后速度必须精确落在两个约束流形上；数值尾差直接清零到同一个广义速度。
    const sDotL = -nv1, sDotR = nv2;
    const sDot = (sDotL + sDotR + R * no) / 3;
    nv1 = -sDot;
    nv2 = sDot;
    no = sDot / R;

    a.body.setLinvel({ x: 0, y: nv1, z: 0 }, true);
    b.body.setLinvel({ x: 0, y: nv2, z: 0 }, true);
    pair.pulleyBody.setAngvel({ x: 0, y: 0, z: no }, true);

    // semi-implicit 位置积分：本步重力先积出自由速度，约束冲量修正后的速度再决定位移。
    // 初始位形在约束流形上，因此 yL+yR 与 Rθ−yR 都以机器精度保持；编辑/重置均 rebuild。
    const y1 = pre.pa.y + nv1 * FIXED_H;
    const y2 = pre.pb.y + nv2 * FIXED_H;
    a.body.setTranslation({ x: a.home[0], y: y1, z: a.home[2] }, true);
    b.body.setTranslation({ x: b.home[0], y: y2, z: b.home[2] }, true);
    if (pre.pq) {
      const th0 = this._zAngleFromQuat(pre.pq);
      this._setZRotation(pair.pulleyBody, th0 + no * FIXED_H);
    }

    const tensionLeft = lambda1 / FIXED_H;
    const tensionRight = (lambda1 + lambda2) / FIXED_H;
    const torqueZ = -R * lambda2 / FIXED_H;
    const heavyIsLeft = a.m >= b.m;
    pair.last = {
      t: this.simT,
      mode: I > 1e-12 ? 'massive-no-slip' : 'ideal-zero-inertia-limit',
      h: FIXED_H,
      lambda1,
      lambda2,
      tensionLeft,
      tensionRight,
      tensionHeavy: heavyIsLeft ? tensionLeft : tensionRight,
      tensionLight: heavyIsLeft ? tensionRight : tensionLeft,
      torqueZ,
      torqueZSigned: heavyIsLeft ? torqueZ : -torqueZ,
      vLeft: nv1,
      vRight: nv2,
      omegaZ: no,
      slipLeft: Math.abs((-nv1) - R * no),
      slipRight: Math.abs(nv2 - R * no),
      slipResidual: Math.max(Math.abs((-nv1) - R * no), Math.abs(nv2 - R * no)),
      effectiveMass: I / (R * R),
    };
  }

  // ============ 单真源 U 型凹槽单侧法向约束（track 组件 + onTrack 球） ============
  // 物理接触面与前端实体 U 型凹槽共用 TRACK_POINTS / TRACK_FRAMES / projectToTrackRibbon：
  // 1) 仅从凹槽外背 (-N) 与浅侧唇 (±B) 提供支承反力，内侧 (+N 槽口方向) 完全开放；
  // 2) 高释球凭借离心力 (v²/R ≥ g) 紧贴环顶内凹壁 (dn = r, 误差 0mm)，低释球自然脱轨内落；
  // 3) 出口末端零隐形延长管：球心越过开放末端切面后即刻交还 Rapier 自由飞行与碰撞。
  _collectTrackBalls(doc) {
    this._trackBalls = [];
    this._pulleyPairs = [];
    const tr = doc.entities.find((e) => e.type === 'track');
    if (!tr) return;
    const sc = Array.isArray(tr.transform?.scale) ? tr.transform.scale : [1, 1, 1];
    // 教学场景用均匀缩放参数化圆环半径；非均匀缩放会破坏圆轨道几何，这里只接受近似均匀的 xyz。
    const uniform = Math.abs(sc[0] - sc[1]) < 1e-4 && Math.abs(sc[1] - sc[2]) < 1e-4;
    this._trackScale = uniform ? sc[0] : 1;
    this._trackPos = tr.transform?.pos || [0, 0, 0];
    this._trackEntityId = tr.id;
    for (const b of this.binds.values()) {
      if (!b.body || !b.entity.physics.onTrack) continue;
      const t = b.entity.transform.pos;
      let bi = 0, bd = Infinity;
      for (let i = 0; i < TRACK_POINTS.length; i++) {
        const p = this._trackPoint(i);
        const d = (p[0] - t[0]) ** 2 + (p[1] - t[1]) ** 2 + (p[2] - t[2]) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
      this._trackBalls.push({
        id: b.entity.id,
        name: b.entity.name,
        body: b.body,
        collider: b.collider,
        closest: bi,
        ballR: b.entity.params.radius ?? TRACK_META.ballRadius ?? 0.09,
        escaped: false,
        detached: false,
        lastProj: null,
      });
    }
  }

  _trackPoint(i) {
    const p = TRACK_POINTS[i], s = this._trackScale || 1, o = this._trackPos || [0, 0, 0];
    return [p[0] * s + o[0], p[1] * s + o[1], p[2] * s + o[2]];
  }

  _constrainToPipe(tb) {
    const q = tb.body.translation();
    const ts = this._trackScale || 1;
    const tPos = this._trackPos || [0, 0, 0];
    if (tb.escaped) {
      // 防止出轨后反弹的小球从出口凹槽底壳下方穿入实体金属槽壁：出口段底面做实体外壳排斥
      if (!tb.detached) {
        const endPt = this._trackPoint(TRACK_POINTS.length - 1);
        const exitX = endPt[0];
        const exitZ = endPt[2];
        const r = tb.ballR;
        const floorY = tPos[1] + (TRACK_META.runFloorY || 0.15) * ts;
        const outerBotY = floorY - (TRACK_META.wallThickness || 0.016) * ts;
        const halfOuterW = ((TRACK_META.troughOuterWidth || 0.1866) * 0.5) * ts;
        if (q.x <= exitX + r && q.x >= exitX - 1.2 * ts && Math.abs(q.z - exitZ) <= halfOuterW + r
          && q.y < floorY && (q.y + r) > outerBotY) {
          const v = tb.body.linvel();
          tb.body.setTranslation({ x: exitX + r + 0.002, y: q.y, z: q.z }, true);
          if (v.x < 0) tb.body.setLinvel({ x: Math.abs(v.x) * 0.35, y: v.y, z: v.z }, true);
        }
      }
      return;
    }
    // 真实接触即放手（出口处或撞到下游刚体时立刻交还 Rapier 碰撞求解器）
    if (tb.collider && tb.closest >= TRACK_POINTS.length - 12) {
      let touching = false;
      this.world.contactPairsWith(tb.collider, (other) => {
        if (touching) return;
        this.world.contactPair(tb.collider, other, (mf) => {
          const n = mf.numContacts();
          for (let i = 0; i < n; i++) {
            const d = mf.contactDist ? mf.contactDist(i) : 0;
            if (d <= 0.005) { touching = true; break; }
          }
        });
      });
      if (touching) { tb.escaped = true; return; }
    }

    // 开放式出口交接：球心越过轨道末段切向平面即自然出轨（无隐形延长管）
    if (tb.closest >= TRACK_POINTS.length - 5) {
      const a = this._trackPoint(TRACK_POINTS.length - 2);
      const b = this._trackPoint(TRACK_POINTS.length - 1);
      const tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      const along = ((q.x - b[0]) * tx + (q.y - b[1]) * ty + (q.z - b[2]) * tz) / tl;
      if (along > 0.002) { tb.escaped = true; return; }
    }

    // 投影到单真源 3D 带状凹槽标架 (T, N_in, B)
    const proj = projectToTrackRibbon(q, tb.closest, ts, tPos, 10, 45);
    tb.closest = proj.idx;

    const r = tb.ballR;
    const Rin = (TRACK_META.troughInnerRadius || 0.094) * ts;
    const [nx, ny, nz] = proj.N;
    const [bx, by, bz] = proj.B;
    const [cx, cy, cz] = proj.contact;
    const dn = proj.dn;
    const db = proj.db;

    // 脱轨判据（诚实单侧开放槽）：球沿内法向 +N 离槽底超过 r + 7.5cm（例如低释过环速度不足）
    // 或横向越出槽口外缘，即判定真实脱轨，交还重力自由抛落，绝不反向吸回！
    const detachMargin = 0.075 * ts;
    if (dn > r + detachMargin || Math.abs(db) > (Rin + 0.04 * ts)) {
      tb.detached = true;
      tb.escaped = true;
      tb.lastProj = { idx: proj.idx, dn, db, gap: dn - r, supported: false, detached: true };
      return;
    }

    // 单侧凹槽圆弧摇篮约束：圆心在 P_arc = P_c + Rin·N
    // 仅当球处于凹槽壁侧（un = dn - Rin < 0）或贴近侧唇时施加指向圆心的单侧支承，
    // 绝不从开放槽口 (+N 方向) 把球往下/往外拉！
    let un = dn - Rin;
    let ub = db;
    let corrX = 0, corrY = 0, corrZ = 0;
    let pushNx = 0, pushNy = 0, pushNz = 0;
    let supported = false;

    if (r >= Rin - 0.0005) {
      // 用户放大球体超出槽宽时的稳健退化：按平面槽底 + 槽中线单侧支承
      if (dn < r) {
        const pen = r - dn;
        corrX += nx * pen; corrY += ny * pen; corrZ += nz * pen;
        pushNx = nx; pushNy = ny; pushNz = nz;
        supported = true;
      }
      const latLim = 0.004 * ts;
      if (Math.abs(db) > latLim && dn <= r + 0.03 * ts) {
        const sgn = db > 0 ? -1 : 1;
        const penB = Math.abs(db) - latLim;
        corrX += bx * sgn * penB; corrY += by * sgn * penB; corrZ += bz * sgn * penB;
      }
    } else {
      const cradleR = Rin - r;                       // 正常球 0.004m，贴底且沿螺旋自然导向
      if (un < 0) {
        // 凹槽圆弧内壁支承区（槽底与两侧弯曲唇壁）
        const rho = Math.hypot(un, ub);
        if (rho > cradleR) {
          const scale = cradleR / rho;
          const newUn = un * scale;
          const newUb = ub * scale;
          const dUn = newUn - un;
          const dUb = newUb - ub;
          corrX = dUn * nx + dUb * bx;
          corrY = dUn * ny + dUb * by;
          corrZ = dUn * nz + dUb * bz;
          // 指向凹槽内圆心的单位推力法向（确保只消去撞入壁面的法向速度）
          const cl = Math.hypot(corrX, corrY, corrZ) || 1;
          pushNx = corrX / cl; pushNy = corrY / cl; pushNz = corrZ / cl;
          supported = true;
        }
      } else if (dn <= r + 0.025 * ts) {
        // 刚略微抬离槽底但仍在侧唇高度内：仅挡左右侧唇，绝不沿 -N 往下拉！
        const maxB = Math.max(cradleR, (Rin * Math.sin(TRACK_META.lipHalfRad || 1.01) - r * 0.25));
        if (Math.abs(ub) > maxB) {
          const sgn = ub > 0 ? -1 : 1;
          const penB = Math.abs(ub) - maxB;
          corrX = bx * sgn * penB; corrY = by * sgn * penB; corrZ = bz * sgn * penB;
          pushNx = bx * sgn; pushNy = by * sgn; pushNz = bz * sgn;
        }
      }
    }

    if (corrX || corrY || corrZ) {
      tb.body.setTranslation({ x: q.x + corrX, y: q.y + corrY, z: q.z + corrZ }, true);
      const v = tb.body.linvel();
      // pushN 指向槽内安全侧，若速度沿 -pushN 撞入槽壁（v·pushN < 0）则消去法向穿透分量。
      // 理想光滑曲面法向支承力不做功 (N·dr = 0)：离散步长在弯道上的微小弦角投影不应白白吃掉动能，
      // 对平滑贴槽运动 (|vp| < 0.28*|v|) 将速度等模长旋转回切平面，实测机械能误差从 ~20% 降到 <0.5%。
      const vp = v.x * pushNx + v.y * pushNy + v.z * pushNz;
      if (vp < 0) {
        const vMag = Math.hypot(v.x, v.y, v.z);
        let vx = v.x - vp * pushNx, vy = v.y - vp * pushNy, vz = v.z - vp * pushNz;
        const vtMag = Math.hypot(vx, vy, vz);
        if (vMag > 1e-4 && vtMag > 1e-4 && Math.abs(vp) < 0.28 * vMag) {
          // 扣除位置投影沿重力方向 corrY 带来的势能微差 2·g·corrY，守恒总机械能 E=½v²+gy
          const gAbs = Math.abs(this._bindDocs?.gravity ?? -9.81);
          const vTarget2 = Math.max(0, vMag * vMag - 2 * gAbs * corrY);
          const k = Math.sqrt(vTarget2) / vtMag;
          vx *= k; vy *= k; vz *= k;
        }
        tb.body.setLinvel({ x: vx, y: vy, z: vz }, true);
      }
    }

    // 记录实时接触贴合诊断（供 renderAuditFacts 数学审计直读）
    const qAfterX = q.x + corrX, qAfterY = q.y + corrY, qAfterZ = q.z + corrZ;
    const dnAfter = (qAfterX - cx) * nx + (qAfterY - cy) * ny + (qAfterZ - cz) * nz;
    const dbAfter = (qAfterX - cx) * bx + (qAfterY - cy) * by + (qAfterZ - cz) * bz;
    tb.lastProj = {
      idx: proj.idx,
      dn: dnAfter,
      db: dbAfter,
      gap: dnAfter - r,
      supported,
      detached: false,
    };
  }

  // ============ 转台径向滑槽（spinLock：理想轴承 + 守恒律驱动） ============
  // Rapier 旋转 prismatic 在转台/滑块质量可比时限位泄漏（两约束求解器内打架），
  // 故与 n 体自积分/阿特伍德 PBD 同哲学：直接实现教学理想定律——
  // 对轴无外力矩 → ω = L0/(I_t + m·s²) 驱动转台；滑块位置/速度共转由运动学投影保证；
  // 径向自由（离心项经旋转框架重提取隐式涌现，一阶精确）；限位=非弹性止挡。
  // 角动量与能量守恒到机器精度（Lz = (I_t+m·s²)·ω = L0 恒等式）。
  _constrainSpinSlots() {
    for (const slot of this._spinSlots) {
      const T = this.binds.get(slot.tableId), S = this.binds.get(slot.sliderId);
      if (!T || !S || !T.body || !S.body) continue;
      const tb = T.body, sb = S.body;
      const q = tb.rotation();
      _sq.set(q.x, q.y, q.z, q.w);
      _sqInv.copy(_sq).invert();
      const tPos = tb.translation(), sPos = sb.translation();
      // 滑块转台局部系：x=径向 s（自由域+限位），y/z=槽线固定
      _sv.set(sPos.x - tPos.x, sPos.y - tPos.y, sPos.z - tPos.z).applyQuaternion(_sqInv);
      const sRaw = _sv.x;
      const s = Math.min(Math.max(sRaw, slot.limits[0]), slot.limits[1]);
      // 守恒律：ω = L0/(I_t + m·s²)（钳位后的 s 参与惯量，静止在止位的滑块照常共转）
      const ms = sb.mass();
      const comp = this._reg.getComponent(T.entity.type);
      const It = comp && comp.inertiaY ? comp.inertiaY(T.entity.params, T.entity.physics.mass) : 0;
      const omega = slot.L0 / (It + ms * s * s);
      tb.setAngvel({ x: 0, y: omega, z: 0 }, true);
      // 位置投影：滑块钳到槽线（限位 + 横向/竖直漂移一并清零）
      _sw.set(s, slot.anchor1[1], slot.anchor1[2]).applyQuaternion(_sq);
      sb.setTranslation({ x: tPos.x + _sw.x, y: tPos.y + _sw.y, z: tPos.z + _sw.z }, true);
      // 速度：v = ω×ρ + vr·axis；vr 对新框架重提取 → 离心漂移隐式涌现
      _vt.set(omega * _sw.z, 0, -omega * _sw.x);          // ω×ρ，ω=(0,ω,0)，转台平动锁死
      const sv = sb.linvel();
      _ax.set(1, 0, 0).applyQuaternion(_sq);
      let vr = (sv.x - _vt.x) * _ax.x + (sv.y - _vt.y) * _ax.y + (sv.z - _vt.z) * _ax.z;
      if ((sRaw > slot.limits[1] && vr > 0) || (sRaw < slot.limits[0] && vr < 0)) {
        vr = 0;                                            // 止位：出界径向速度清零（非弹性）
      }
      _vs.set(_vt.x + vr * _ax.x, _vt.y + vr * _ax.y, _vt.z + vr * _ax.z);
      sb.setLinvel({ x: _vs.x, y: _vs.y, z: _vs.z }, true);
    }
  }

  // ============ 天体 n 体引力（velocity-Verlet，自写积分器） ============
  _collectGravitating() {
    this._grav = [];
    this._gravMap.clear();
    this.orbitComparison = null;
    const G = this._bindDocs ? this._bindDocs.G : null;
    if (!G) return;
    const es=this._bindDocs.entities;
    const cls=es.some(e=>e.params?.classOrbit) ? ['center','circular','slow'].map(r=>es.find(e=>e.params?.classOrbit===r)) : null;
    const target=(cls?.[0]);
    if(cls && (es.length!==3||!cls.every((e,i)=>e?.type==='celestial'&&e.physics?.gravitating&&
        e.physics.body===(i?'dynamic':'fixed')&&e.physics.gravityScale===0&&!e.physics.linDamping&&
        !e.physics.force&&!e.physics.loads?.length&&!e.joints?.length&&!e.attach?.length)||
        this._bindDocs.gravity!==0||!target.transform.pos.every(v=>v===0)||target.physics.linvel.some(v=>v!==0)))return;
    for (const b of this.binds.values()) {
      const e = b.entity;
      if ((e.physics.body !== 'dynamic' && e!==target) || !e.physics.gravitating) continue;
      if (b.iface && b.iface.ownership === 'boris') continue;   // 带电粒子只允许 boris 独立通道
      const g = {
        id: e.id, mesh: b.mesh,
        m: e.physics.mass || 1,
        pos: [...e.transform.pos],
        vel: [...(e.physics.linvel || [0, 0, 0])],
        acc: null,
      };
      this._grav.push(g);
      this._gravMap.set(e.id, g);
    }
    if(cls){
      const i=this._grav.findIndex(g=>g.id===target.id);
      if(i<0||this._grav.length!==3){this._grav=[];this._gravMap.clear();return;}
      this.orbitComparison={center:this._grav[i],index:i,mu:G*this._grav[i].m,
        ids:cls.slice(1).map(e=>e.id)};
    }
  }

  // PL-57 零分配：加速度写进乒乓预分配缓冲（_gravStep 里 g.acc 持有上一轮返回值，
  // 单缓冲会在「vel += ½(acc+na)h」读到被清零的自身——必须双缓冲交替）。
  // 天体 4 子步 × 120Hz = 每秒 480 次调用，原先每次 gs.map(() => [0,0,0]) 是 GC 大头。
  _gravAccel() {
    const G = this._bindDocs.G;
    const gs = this._grav;
    this._gravBufIdx = 1 - (this._gravBufIdx || 0);
    const acc = this._gravBufs[this._gravBufIdx];
    if (acc.length !== gs.length) {
      acc.length = gs.length;
      for (let i = 0; i < gs.length; i++) acc[i] = [0, 0, 0];
    }
    for (let i = 0; i < gs.length; i++) { const a = acc[i]; a[0] = 0; a[1] = 0; a[2] = 0; }
    if(this.orbitComparison){
      // Same Newton kernel as below, but the source is user-specified fixed,
      // and mass-normalized test tracers neither attract each other nor recoil it.
      const {index,center,mu}=this.orbitComparison;
      for(let i=0;i<gs.length;i++){
        if(i===index)continue;
        const p=gs[i].pos, dx=center.pos[0]-p[0],dy=center.pos[1]-p[1],dz=center.pos[2]-p[2];
        const r2=dx*dx+dy*dy+dz*dz;
        if(r2<1e-9)continue;
        const a=mu/(r2*Math.sqrt(r2));
        acc[i][0]=a*dx;acc[i][1]=a*dy;acc[i][2]=a*dz;
      }
      return acc;
    }
    for (let i = 0; i < gs.length; i++) {
      for (let j = i + 1; j < gs.length; j++) {
        const dx = gs[j].pos[0] - gs[i].pos[0];
        const dy = gs[j].pos[1] - gs[i].pos[1];
        const dz = gs[j].pos[2] - gs[i].pos[2];
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 < 1e-9) continue;
        const invR3 = 1 / (r2 * Math.sqrt(r2));
        const s = G * invR3;
        acc[i][0] += s * gs[j].m * dx; acc[i][1] += s * gs[j].m * dy; acc[i][2] += s * gs[j].m * dz;
        acc[j][0] -= s * gs[i].m * dx; acc[j][1] -= s * gs[i].m * dy; acc[j][2] -= s * gs[i].m * dz;
      }
    }
    return acc;
  }

  // 每逻辑步 4 个子步（h=1/480）：velocity-Verlet 二阶辛积分，轨道能量长期有界
  _gravStep(hTotal) {
    const gs = this._grav;
    if (gs.length < 2) return;
    const SUB = 4, h = hTotal / SUB;
    if (gs[0].acc === null) {
      const a0 = this._gravAccel();
      gs.forEach((g, i) => { g.acc = a0[i]; });
    }
    for (let s = 0; s < SUB; s++) {
      for (const g of gs) {
        g.pos[0] += g.vel[0] * h + 0.5 * g.acc[0] * h * h;
        g.pos[1] += g.vel[1] * h + 0.5 * g.acc[1] * h * h;
        g.pos[2] += g.vel[2] * h + 0.5 * g.acc[2] * h * h;
      }
      const na = this._gravAccel();
      for (let i = 0; i < gs.length; i++) {
        gs[i].vel[0] += 0.5 * (gs[i].acc[0] + na[i][0]) * h;
        gs[i].vel[1] += 0.5 * (gs[i].acc[1] + na[i][1]) * h;
        gs[i].vel[2] += 0.5 * (gs[i].acc[2] + na[i][2]) * h;
        gs[i].acc = na[i];
        gs[i].mesh.position.set(...gs[i].pos);
      }
    }
  }

  getGravState() {
    return this._grav.map((g) => ({ id: g.id, m: g.m, pos: [...g.pos], vel: [...g.vel] }));
  }

  // ============ O-007 Batch-1B：匀强电磁场采样 + Boris 带电粒子推进 ============
  // 世界包络（与 agent-verify「运动·出界」同一口径）：粒子允许飞出，出界只是
  // 每步重算的几何状态标记，本批规则=继续积分，不做任何隐形墙壁/吸收/碰撞。
  static PARTICLE_WORLD = Object.freeze({ x: 40, z: 40, yMin: -25, yMax: 60 });

  _scanTimeFieldDiagnostics() {
    this.timeFieldDiagnostics.length = 0;
    this._invalidTimeFieldMap.clear();
    for (const b of this._fieldBinds || []) {
      const f = b?.iface?.field;
      if (!f || (!f.time && !f.timeError)) continue;
      const cap = f.field === 'magnetic' ? 10 : 1e6;
      const errors = [];
      if (f.timeError) errors.push(String(f.timeError));
      if (f.time) {
        const nt = normalizeTimeFieldSpec(f.time, cap);
        if (nt.errors.length) errors.push(...nt.errors);
      } else errors.push('time 参数缺失/被非法规范化');
      if (!errors.length) continue;
      const diag = {
        entityId: b.entity?.id || '', name: b.entity?.name || b.entity?.id || '',
        field: f.field || 'electric', errors: [...new Set(errors)],
        action: 'time-dependent-field-disabled',
        message: `时间交变场参数非法，该区域场贡献已禁用：${[...new Set(errors)].join('；')}`,
      };
      this.timeFieldDiagnostics.push(diag);
      if (diag.entityId) this._invalidTimeFieldMap.set(diag.entityId, diag);
    }
  }

  // 电容器场结构的 runtime 真源校验。这里故意不只信 profile/vector/bounds：
  // plateCollision=external-fixed-colliders 是物理承诺，两块 id 链接板必须存在、
  // fixed、轴对齐、中心/尺寸与 profile 严格一致；否则 E=0，绝不能一边显示斜板/缺板
  // 一边继续按理想轴对齐电容器加速粒子。
  _validateCapacitorBind(b) {
    const f = b?.iface?.field;
    if (!f || f.profile?.kind !== PARALLEL_PLATE_CAPACITOR_KIND) return true;
    if (b.capacitorValid != null) return b.capacitorValid;
    const errors = [];
    const vc = validateParallelPlateCapacitorDefinition(f.profile, { fieldKind: f.field, vector: f.vector, bounds: f.bounds, cap: 1e6 });
    errors.push(...vc.errors);
    if (f.profileError) errors.push(String(f.profileError));
    if (f.time) errors.push('parallelPlateCapacitor 是静态理想切片，携带 time 调制时必须禁用');
    const center = Array.isArray(f.bounds?.center)
      ? f.bounds.center.map(Number)
      : (Array.isArray(b.entity?.transform?.pos) ? b.entity.transform.pos.map(Number) : [0, 0, 0]);
    if (!vc.errors.length && f.profile?.plateCollision === 'external-fixed-colliders') {
      const st = validateCapacitorLinkedPlateStructure(this._bindDocs, f.profile, center);
      errors.push(...st.errors);
    }
    const unique = [...new Set(errors.filter(Boolean))];
    b.capacitorValid = unique.length === 0;
    b.capacitorError = unique.length ? `电容器结构/参数非法，场贡献已禁用：${unique.join('；')}` : null;
    b.capacitorValidationErrors = unique;
    return b.capacitorValid;
  }

  _scanCapacitorDiagnostics() {
    this.capacitorDiagnostics.length = 0;
    this._invalidCapacitorMap.clear();
    for (const b of this._fieldBinds || []) {
      const f = b?.iface?.field;
      if (!f || f.profile?.kind !== PARALLEL_PLATE_CAPACITOR_KIND) continue;
      if (this._validateCapacitorBind(b)) continue;
      const diag = {
        entityId: b.entity?.id || '', name: b.entity?.name || b.entity?.id || '',
        field: f.field || 'electric', errors: [...(b.capacitorValidationErrors || [])],
        positivePlateId: f.profile?.positivePlateId || null,
        negativePlateId: f.profile?.negativePlateId || null,
        action: 'capacitor-field-disabled',
        message: b.capacitorError || '电容器结构非法，场贡献已禁用',
      };
      this.capacitorDiagnostics.push(diag);
      if (diag.entityId) this._invalidCapacitorMap.set(diag.entityId, diag);
    }
  }

  // pointCharge 的 runtime 真源校验：profile 合法只是第一层；linked fixed sphere
  // 被删除/移动/改半径时，场源必须与真实 mesh/collider 一起失效，不能漂浮继续作用。
  // P0 进一步要求“每次采样前重新确认”：静态 profile 校验可缓存（参数通道重建时才变），
  // 但 linked source 的存在性/类型/半径/当前 body 位姿在每次 validate 调用都重新读取；
  // 即使测试/嵌入宿主绕过 setLivePose 直接移动 Rapier body，也不会沿用 stale cache。
  _pointChargeStaticValidation(b) {
    if (b.pointChargeStaticValid != null) {
      return {
        valid: b.pointChargeStaticValid,
        errors: b.pointChargeStaticErrors || [],
      };
    }
    const f = b?.iface?.field;
    const errors = [];
    const vp = validatePointChargeDefinition(f.profile, { fieldKind: f.field, vector: f.vector, bounds: f.bounds, cap: 1e6 });
    errors.push(...vp.errors);
    // profileError 通常就是同一组 vp.errors 的 join；只有在 validator 当前已无话可报
    // 而对象仍带陈旧/外部错误时才追加，避免 inspector/runtime 把同一句诊断重复两遍。
    if (f.profileError && !vp.errors.length) errors.push(String(f.profileError));
    if (f.time) errors.push('pointCharge 是静态源电荷切片，携带 time 调制时必须禁用');
    const unique = [...new Set(errors.filter(Boolean))];
    b.pointChargeStaticValid = unique.length === 0;
    b.pointChargeStaticErrors = unique;
    return { valid: b.pointChargeStaticValid, errors: unique };
  }

  _pointChargeLiveLinkErrors(f) {
    const errors = [];
    const profile = f.profile || {};
    const src0 = (this._bindDocs?.entities || []).find((e) => e.id === profile?.sourceEntityId) || null;
    if (!src0) {
      errors.push(`sourceEntityId=${profile?.sourceEntityId || '(missing)'} 未解析到实体；场源不得漂浮`);
      return errors;
    }
    const sb = this.binds.get(src0.id);
    if (!sb || (!sb.body && !sb.mesh)) {
      errors.push(`linked source ${src0.id} 已在运行态移除/未创建；场源不得漂浮`);
      return errors;
    }
    if (!(src0.type === 'sphere' && src0.physics?.body === 'fixed')) {
      errors.push('linked source 必须是 fixed sphere 实体（真实球 mesh/collider），不能是移动/非球替身');
    }
    let pos = null;
    if (sb.body) {
      const tr = sb.body.translation();
      pos = [tr.x, tr.y, tr.z];
    } else if (sb.mesh) pos = [sb.mesh.position.x, sb.mesh.position.y, sb.mesh.position.z];
    const c = Array.isArray(profile.center) ? profile.center : null;
    if (pos && c && c.every(Number.isFinite)) {
      for (let i = 0; i < 3; i++) {
        if (Math.abs(pos[i] - c[i]) > 2e-6) {
          errors.push(`linked source 中心与 profile.center 轴${'xyz'[i]}不一致（${pos[i]}≠${c[i]}），场源分叉已禁止`);
          break;
        }
      }
    }
    const sr = Number(src0?.params?.radius);
    const ar = Number(profile.radius);
    if (Number.isFinite(ar) && !(Math.abs(sr - ar) <= Math.max(2e-6, ar * 1e-7))) {
      errors.push(`linked source 半径 ${sr} 与均匀带电球半径 a=${ar} 不一致；碰撞核与电荷核不得分叉`);
    }
    // 终验红例：攻击者/嵌入宿主可绕过文档直接 collider.setRadius()。pointCharge
    // 的“真实固定球”承诺必须读 Rapier collider 当前几何，而不是只信 doc.params。
    if (!sb.collider) {
      errors.push('linked source 缺少真实 Rapier collider；pointCharge 不得只凭视觉 mesh/文档半径作证');
    } else {
      const st = typeof sb.collider.shapeType === 'function' ? sb.collider.shapeType() : null;
      const ballType = this.RAPIER?.ShapeType?.Ball ?? 0;
      if (st !== ballType) errors.push(`linked source 真实 collider shapeType=${st} 不是 Ball；点源几何已被替换`);
      const cr = typeof sb.collider.radius === 'function' ? Number(sb.collider.radius()) : NaN;
      if (!Number.isFinite(cr)) {
        errors.push('linked source 真实 collider 半径不可读；无法证明碰撞核与电荷核一致');
      } else if (Number.isFinite(ar) && !(Math.abs(cr - ar) <= Math.max(2e-6, ar * 1e-7))) {
        errors.push(`linked source 真实 collider 半径 ${cr} 与均匀带电球半径 a=${ar} 不一致；碰撞核与电荷核不得分叉`);
      }
    }
    if (sb.mesh) {
      const sc = [sb.mesh.scale.x, sb.mesh.scale.y, sb.mesh.scale.z];
      if (sc.some((x) => Math.abs(Number(x) - 1) > 1e-9)) errors.push('linked source transform.scale 必须为 [1,1,1]；半径只允许由 params.radius/profile.radius 单源决定');
    }
    return errors;
  }

  _syncPointChargeGlyphVisibility(b, valid) {
    const f = b?.iface?.field;
    const pair=b.entity?.pointPairField;
    const show = !!(!pair && valid && f?.enabled !== false && Math.abs(Number(f?.profile?.charge) || 0) > 1e-300);
    // 每次 validate 都重新计算目标态；只在状态翻转时 traverse，避免 Boris 热路径无意义分配。
    if (b.pointChargeGlyphVisible === show) return;
    b.pointChargeGlyphVisible = show;
    if (b.mesh) b.mesh.traverse(o=>{
      if(o.userData?.pointChargeRadialGlyph)o.visible=show;
      if(pair&&o.userData?.pointChargeReadout)o.visible=false;
    });
  }

  _syncPointChargeDiagnosticState(b, valid, unique) {
    const id = b.entity?.id || '';
    const old = id ? this._invalidPointChargeMap.get(id) : null;
    if (valid) {
      if (old) {
        const ix = this.pointChargeDiagnostics.indexOf(old);
        if (ix >= 0) this.pointChargeDiagnostics.splice(ix, 1);
        this._invalidPointChargeMap.delete(id);
      }
      return;
    }
    const f = b.iface.field;
    const diag = old || {
      entityId: id, name: b.entity?.name || id,
      field: f.field || 'electric', sourceEntityId: f.profile?.sourceEntityId || null,
      action: 'point-charge-field-disabled',
    };
    diag.errors = [...unique];
    diag.message = b.pointChargeError || 'pointCharge 源结构非法，场贡献已禁用';
    if (!old) {
      this.pointChargeDiagnostics.push(diag);
      if (id) this._invalidPointChargeMap.set(id, diag);
    }
  }

  _validatePointChargeBind(b) {
    const f = b?.iface?.field;
    if (!f || f.profile?.kind !== POINT_CHARGE_KIND) return true;
    const stat = this._pointChargeStaticValidation(b);
    const live = this._pointChargeLiveLinkErrors(f);
    const unique = [...new Set([...stat.errors, ...live].filter(Boolean))];
    b.pointChargeValid = unique.length === 0;
    b.pointChargeError = unique.length ? `pointCharge 源结构/参数非法，场贡献已禁用：${unique.join('；')}` : null;
    b.pointChargeValidationErrors = unique;
    this._syncPointChargeDiagnosticState(b, b.pointChargeValid, unique);
    this._syncPointChargeGlyphVisibility(b, b.pointChargeValid);
    return b.pointChargeValid;
  }

  _invalidatePointChargeValidation() {
    this._pointChargeValidationDirty = true;
    for (const fb of this._fieldBinds || []) {
      if (fb?.iface?.field?.profile?.kind === POINT_CHARGE_KIND) {
        fb.pointChargeValid = null;
        fb.pointChargeError = null;
        fb.pointChargeValidationErrors = [];
      }
    }
    this._scanPointChargeDiagnostics();
  }

  _ensurePointChargeValidationCurrent() {
    if (this._pointChargeValidationDirty) this._scanPointChargeDiagnostics();
  }

  _scanPointChargeDiagnostics() {
    this.pointChargeDiagnostics.length = 0;
    this._invalidPointChargeMap.clear();
    this._pointChargeValidationDirty = false;
    for (const fb of this._fieldBinds || []) {
      if (fb?.iface?.field?.profile?.kind === POINT_CHARGE_KIND) {
        fb.pointChargeValid = null;
      }
    }
    for (const b of this._fieldBinds || []) {
      const f = b?.iface?.field;
      if (!f || f.profile?.kind !== POINT_CHARGE_KIND) continue;
      // Validation also updates the native glyphs. Paired probes use the total field, never two isolated radial pictures.
      this._validatePointChargeBind(b);
    }
  }

  // 匀强场采样：遍历 interfaceOnly 场区域 bind，按世界轴对齐盒 bounds 做包含测试，
  // 区域内匀强、区域外严格为零。叠加规则（显式约定，不发明第二套语义）：
  //   1) 多个交叠的启用区域按场类型分别做矢量叠加（线性叠加原理）——E 场只进 E，
  //      B 场只进 B；速度选择器等 E+B 场景由两个同区域/交叠区域表达；
  //   2) enabled=false 的区域零贡献（不是衰减、不是屏蔽，是完全不存在）；
  //   3) 盒边界含端点（|p−c|≤he 逐轴成立即在内），测度零集合不影响物理；
  //   4) center 缺省回退实体 transform.pos（registry 已冻结二者同源，fallback 只为
  //      直接 Runtime 建场的容错路径）。
  // pos 支持 [x,y,z] 数组或 {x,y,z}。out 不传时分配新对象（冷路径/测试用）；
  // 120Hz 热路径传入 this._emScratch 复用，零分配。无场场景循环为空，开销≈零。
  // time 是显式物理时刻（秒）；缺省用 runtime 当前 simT。若区域带合法 time spec，
  // vector 是峰值参考向量，场强乘 w(ωt+φ)；无 time 键时标量恒为 1，静态路径逐 bit 不变。
  _sampleEmFields(pos, out, time) {
    const r = out || { E: [0, 0, 0], B: [0, 0, 0] };
    r.E[0] = 0; r.E[1] = 0; r.E[2] = 0;
    r.B[0] = 0; r.B[1] = 0; r.B[2] = 0;
    const px = Array.isArray(pos) ? pos[0] : pos.x;
    const py = Array.isArray(pos) ? pos[1] : pos.y;
    const pz = Array.isArray(pos) ? pos[2] : pos.z;
    const t = Number.isFinite(time) ? time : (this.simT || 0);
    this._ensurePointChargeValidationCurrent();
    for (const b of this._fieldBinds) {
      const f = b.iface && b.iface.field;
      if (!f || f.enabled === false) continue;
      if (this._invalidTimeFieldMap.has(b.entity?.id)) continue;   // 非法 time 禁用，绝不伪装静态场
      // pointCharge 是显式 allSpace 源：每个 Boris 子步按粒子真实位置采样径向库伦场，
      // 不做任何盒边界包含测试；核内则使用同一有限均匀带电球内部场，避免点奇异/手写中心力。
      if (f.profile?.kind === POINT_CHARGE_KIND) {
        if (!this._validatePointChargeBind(b)) continue;
        const ee = samplePointChargeField(f.profile, [px, py, pz], this._pointChargeEScratch);
        r.E[0] += ee[0]; r.E[1] += ee[1]; r.E[2] += ee[2];
        continue;
      }
      const bounds = f.bounds || {};
      const he = bounds.halfExtents;
      if (!Array.isArray(he)) continue;
      const c = Array.isArray(bounds.center) ? bounds.center
        : (b.entity && b.entity.transform && Array.isArray(b.entity.transform.pos) ? b.entity.transform.pos : null);
      if (!c) continue;
      if (Math.abs(px - c[0]) > he[0] || Math.abs(py - c[1]) > he[1] || Math.abs(pz - c[2]) > he[2]) continue;
      const v = f.vector;
      if (!Array.isArray(v)) continue;
      if (this._invalidTimeFieldMap.has(b.entity?.id)) continue;   // 非法 time 禁用，绝不伪装静态场
      const ws = validRuntimeTimeSpec(f.time) ? timeFieldScalar(f.time, t) : 1;
      // profile 是严格物理 schema，不是磁场的可选装饰：任何场类型一旦携带
      // malformed/unknown/inapplicable profile 或 profileError，都 fail-closed 禁用该场贡献。
      // 特别是 electric+磁瓶 profile 不得漏进普通 E 分支而按 vector 假装修复。
      if (f.profile !== undefined) {
        if (f.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND) {
          // 电容器 profile 是 E 的唯一权威：每个采样分支重新由 V/d/法向轴推导，
          // vector 只作为 schema 自洽缓存接受校验，绝不作为独立手写字段积分。
          if (!this._validateCapacitorBind(b)) continue;
          const dc = deriveParallelPlateCapacitor(f.profile);
          if (!dc) continue;
          r.E[0] += dc.fieldVector[0] * ws; r.E[1] += dc.fieldVector[1] * ws; r.E[2] += dc.fieldVector[2] * ws;
        } else {
          if (b.bottleValid == null) {
            const vp = validateMagneticBottleDefinition(f.profile, { fieldKind: f.field, vector: f.vector, bounds: f.bounds, cap: 10 });
            b.bottleValid = !(f.profileError || vp.errors.length || f.time || !isMagneticBottleField(b.entity));
          }
          if (!b.bottleValid) continue;
          const bb = sampleMagneticBottleLocal(f, [px, py, pz], this._bottleBScratch);
          r.B[0] += bb[0] * ws; r.B[1] += bb[1] * ws; r.B[2] += bb[2] * ws;
        }
      } else if (f.field === 'electric') {
        r.E[0] += v[0] * ws; r.E[1] += v[1] * ws; r.E[2] += v[2] * ws;
      } else if (f.field === 'magnetic') {
        r.B[0] += v[0] * ws; r.B[1] += v[1] * ws; r.B[2] += v[2] * ws;
      }
    }
    return r;
  }

  sampleChargePairMidpoint(){
    if(this.binds.size!==4||this._fieldBinds.length!==2)return null;
    const rows=['left','right'].map(side=>{
      const b=this._fieldBinds.find(f=>f.entity.pointPairField===side);
      const f=b?.iface?.field,p=f?.profile;
      if(!p||p.kind!==POINT_CHARGE_KIND||f.enabled===false||p.permittivity!==VACUUM_PERMITTIVITY_PC||!this._validatePointChargeBind(b))return null;
      const src=this.binds.get(p.sourceEntityId);
      if(src?.entity.pointPairSource!==side||src.entity.visible===false)return null;
      return {fieldId:b.entity.id,sourceId:src.entity.id,center:p.center,profile:p,q:p.charge};
    });
    if(rows.some(r=>!r))return null;
    const [l,r]=rows, a=l.center,b=r.center,d=b[0]-a[0];
    if(!(l.q>0)||Math.abs(Math.abs(r.q)-l.q)>l.q*1e-8||!(d>0&&l.profile.radius<d/2&&r.profile.radius<d/2)||
       Math.abs(a[0]+b[0])>1e-8||Math.abs(a[1]-b[1])>1e-8||Math.abs(a[2]-b[2])>1e-8)return null;
    const mid=a.map((x,i)=>(x+b[i])/2),{E}=this._sampleEmFields(mid);
    const ps=rows.map(x=>pointChargePotential(x.profile,mid));
    if(!E.every(Number.isFinite)||!ps.every(Number.isFinite))return null;
    return {mid,E,V:ps[0]+ps[1],sources:rows.map(({profile,...x})=>x),sameSign:r.q>0};
  }

  // R10/O-006 陀螺定点转动推进：每固定步调用一次。动力学是三维对称重陀螺
  // Euler 方程（关于固定支点），不是快进动公式的曲线播放；公式只出现在理论对照。
  _gyroStep(hTotal) {
    const list = this._gyroBinds;
    if (!list || !list.length) return;
    for (const b of list) {
      if (!b.gyro) continue;
      const sub = b.iface && b.iface.integrator ? b.iface.integrator.substeps : 8;
      stepGyroscopeState(b.gyro, hTotal, sub);
      b.gyroKin = gyroscopeKinematics(b.gyro);
    }
  }

  // pointCharge 电场是强位置相关场。Boris 仍负责全部速度更新；这里只为它估计
  // 电场梯度/加速度/势能曲率决定的微段长度预算。预算是保守上界，不是理论轨迹：
  //   τ_dyn≈sqrt(L/aE)，τ_cross≈L/|v|，核内 τ_osc≈1/sqrt(|q/m|kQ/a³)，
  // dt≤0.003·min(τ)。若最小钳制仍不足，诊断显式报告而不是装作精度足够。
  _pointChargeStepBudget(pos, vel, qm, baseDt) {
    let best = Infinity;
    let why = null;
    let fieldId = null;
    let accMax = 0;
    let lenScale = Infinity;
    for (const fb of this._fieldBinds || []) {
      const f = fb?.iface?.field;
      if (!f || f.enabled === false || f.profile?.kind !== POINT_CHARGE_KIND) continue;
      if (!this._validatePointChargeBind(fb)) continue;
      const d = derivePointCharge(f.profile);
      if (!d || Math.abs(d.Q) < 1e-300) continue;
      const rx = pos[0] - d.center[0], ry = pos[1] - d.center[1], rz = pos[2] - d.center[2];
      const r = Math.hypot(rx, ry, rz);
      const inside = r < d.a;
      const absKqQm = Math.abs(qm * d.kQ);
      const eMag = inside ? Math.abs(d.kQ) * r / (d.a ** 3) : Math.abs(d.kQ) / Math.max(r * r, 1e-30);
      const acc = Math.abs(qm) * eMag;
      // 外场曲率长度约 r/2；核内线性场在 r→0 时加速度趋零，但振荡时间尺度仍由
      // kQ/a³ 决定，因此用 0.2a 防止近心高速穿越把长度尺度误压到零。
      const L = inside ? Math.max(r, d.a * 0.2) : Math.max(r * 0.5, d.a * 0.2);
      // 不把 L/|v| 当全局预算：远处高速掠过并不会因“穿越时间”本身产生大误差，
      // 误差来自场曲率/加速度变化。强行用它会在 r~1m 的弱场区做过密细分，成本失焦。
      let tau = Infinity;
      if (acc > 1e-30) tau = Math.min(tau, Math.sqrt(L / acc));
      if (inside && absKqQm > 1e-30) tau = Math.min(tau, 1 / Math.sqrt(absKqQm / (d.a ** 3)));
      else if (!inside && absKqQm > 1e-30) tau = Math.min(tau, Math.sqrt((r ** 3) / absKqQm));
      const budget = 0.003 * tau;
      if (budget < best) {
        best = budget;
        why = inside ? 'pointCharge-inner-electric-curvature' : 'pointCharge-coulomb-gradient';
        fieldId = fb.entity?.id || null;
      }
      accMax = Math.max(accMax, acc);
      lenScale = Math.min(lenScale, L);
    }
    if (!Number.isFinite(best)) return null;
    return { budgetDt: best, reason: why, fieldId, acceleration: accMax, lengthScale: lenScale, ratio: 0.003, baseDt };
  }

  // Boris 速度映射：碰撞命中时用同一映射按命中时间切分，碰撞只在分段边界追加冲量。
  _borisVelocityStep(p, E, B, vx, vy, vz, h, out) {
    let nvx = vx, nvy = vy, nvz = vz;
    const q = p.charge, m = p.mass;
    const canForce = q !== 0 && m > 0;
    const hh = 0.5 * h;
    if (canForce && (E[0] !== 0 || E[1] !== 0 || E[2] !== 0 || B[0] !== 0 || B[1] !== 0 || B[2] !== 0)) {
      const k = (q / m) * hh;
      const mx = vx + k * E[0], my = vy + k * E[1], mz = vz + k * E[2];
      const tx = k * B[0], ty = k * B[1], tz = k * B[2];
      const c1x = my * tz - mz * ty, c1y = mz * tx - mx * tz, c1z = mx * ty - my * tx;
      const px1 = mx + c1x, py1 = my + c1y, pz1 = mz + c1z;
      const sf = 2 / (1 + tx * tx + ty * ty + tz * tz);
      const sx2 = tx * sf, sy2 = ty * sf, sz2 = tz * sf;
      const c2x = py1 * sz2 - pz1 * sy2, c2y = pz1 * sx2 - px1 * sz2, c2z = px1 * sy2 - py1 * sx2;
      nvx = mx + c2x + k * E[0]; nvy = my + c2y + k * E[1]; nvz = mz + c2z + k * E[2];
    }
    out.x = nvx; out.y = nvy; out.z = nvz;
    return out;
  }

  _particleShape(radius) {
    const key = Math.max(0, radius || 0).toFixed(8);
    let shape = this._particleCollisionShapes.get(key);
    if (!shape) { shape = new this.RAPIER.Ball(Math.max(0, radius || 0)); this._particleCollisionShapes.set(key, shape); }
    return shape;
  }

  // 精确调用真实 Rapier collider.castShape。lockstep 模式下 dynamic collider 使用微步起点
  // 质心速度做一阶相对扫掠；旋转姿态在微步内冻结，角速度仍进入命中点速度和冲量。
  // 微步长度按曲率/角速度自适应收缩，残差写入 collisionLockstepDiagnostics。
  _particleSweepSolids(x0, y0, z0, dx, dy, dz, dt, radius, ignoreSet) {
    if (!this._particleSolidColliders.length || !(dt > 1e-12)) return null;
    const q = this._pcolQuery;
    q.pos.x = x0; q.pos.y = y0; q.pos.z = z0;
    q.vel.x = dx / dt; q.vel.y = dy / dt; q.vel.z = dz / dt;
    const shape = this._particleShape(radius);
    let best = null;
    for (const entry of this._particleSolidColliders) {
      const col = entry.collider;
      if (!col || (ignoreSet && ignoreSet.has(col.handle))) continue;
      const body = entry.bind && entry.bind.body;
      const dyn = !!(body && typeof body.isDynamic === 'function' && body.isDynamic());
      if (dyn) {
        const cv = entry.lockstepVelocity || body.linvel();
        q.cvel.x = cv.x ?? cv[0] ?? 0; q.cvel.y = cv.y ?? cv[1] ?? 0; q.cvel.z = cv.z ?? cv[2] ?? 0;
      } else { q.cvel.x = 0; q.cvel.y = 0; q.cvel.z = 0; }
      const hit = col.castShape(q.cvel, shape, q.pos, q.rot, q.vel, 0, dt + 2e-7, true);
      if (!hit || !Number.isFinite(hit.time_of_impact) || hit.time_of_impact < -1e-10 || hit.time_of_impact > dt + 2e-7) continue;
      if (!best || hit.time_of_impact < best.hit.time_of_impact - 1e-12
        || (Math.abs(hit.time_of_impact - best.hit.time_of_impact) <= 1e-12 && col.handle < best.collider.handle)) {
        best = { hit, entry, collider: col, colliderVelocity: [q.cvel.x, q.cvel.y, q.cvel.z] };
      }
    }
    if (!best) return null;
    const hit = best.hit, col = best.collider;
    const toi = Math.max(0, Math.min(dt, hit.time_of_impact));
    const vx = q.vel.x, vy = q.vel.y, vz = q.vel.z;
    const center = [x0 + vx * toi, y0 + vy * toi, z0 + vz * toi];
    const ct = col.translation(), cr = col.rotation();
    const nl = [hit.normal1.x || 0, hit.normal1.y || 0, hit.normal1.z || 0];
    const wl = [hit.witness1.x || 0, hit.witness1.y || 0, hit.witness1.z || 0];
    const nw = rotateLocalToWorldParts(cr, nl, [0, 0, 0]);
    const wp = rotateLocalToWorldParts(cr, wl, [0, 0, 0]);
    const cv = best.colliderVelocity;
    const contactPoint = [ct.x + wp[0] + cv[0] * toi, ct.y + wp[1] + cv[1] * toi, ct.z + wp[2] + cv[2] * toi];
    const nn = Math.hypot(nw[0], nw[1], nw[2]) || 1;
    nw[0] /= nn; nw[1] /= nn; nw[2] /= nn;
    const rawCastNormal = [...nw];
    const rawWitnessPoint = [...contactPoint];
    // shape-cast 在刚好进入微小穿透的尾端时，normal/witness 可能被穿透深度方向污染
    // （实测盒面法线出现 7% 切向噪声）。命中位形确定后，再用 Rapier contactShape
    // 对同一真实 collider+同一 Ball 做瞬时精确接触规范化：法线/命中点取 contactShape，
    // 原始 sweep 量保留为 rawCast* 供诊断。动态靶按质心平动把位形拉回扫掠初帧再复原。
    try {
      const cpred = Math.max(0.01, (radius || 0) * 0.2 + 1e-4);
      const relCenter = { x: center[0] - cv[0] * toi, y: center[1] - cv[1] * toi, z: center[2] - cv[2] * toi };
      const contact = col.contactShape(shape, relCenter, q.rot, cpred);
      if (contact && Math.hypot(contact.normal1.x, contact.normal1.y, contact.normal1.z) > 1e-9) {
        const cn = Math.hypot(contact.normal1.x, contact.normal1.y, contact.normal1.z);
        nw[0] = contact.normal1.x / cn; nw[1] = contact.normal1.y / cn; nw[2] = contact.normal1.z / cn;
        contactPoint[0] = contact.point1.x + cv[0] * toi;
        contactPoint[1] = contact.point1.y + cv[1] * toi;
        contactPoint[2] = contact.point1.z + cv[2] * toi;
      }
    } catch (_) {
      // contactShape 对某些复合网格偶发不支持时保留 castShape 结果；不虚构新的几何。
    }
    // 非零 TOI 的外向法线必须与入射相对速度反向；形状边界的数值毛刺偶发翻面时按运动定向。
    // time=0 初始嵌入不翻转，分离/嵌入语义仍由调用方显式处理。
    if (toi > 1e-10) {
      const rvn = (vx - cv[0]) * nw[0] + (vy - cv[1]) * nw[1] + (vz - cv[2]) * nw[2];
      if (rvn > 0) { nw[0] = -nw[0]; nw[1] = -nw[1]; nw[2] = -nw[2]; }
    }
    const body = best.entry.bind && best.entry.bind.body;
    const dyn = !!(body && typeof body.isDynamic === 'function' && body.isDynamic());
    let predictedCom = null;
    if (dyn) {
      const com = typeof body.worldCom === 'function' ? body.worldCom() : body.translation();
      predictedCom = [com.x + cv[0] * toi, com.y + cv[1] * toi, com.z + cv[2] * toi];
    }
    const rotating = !!(dyn && Math.hypot(body.angvel().x, body.angvel().y, body.angvel().z) > 1e-9);
    return { entry: best.entry, entity: best.entry.entity, bind: best.entry.bind, collider: col,
      time: toi, fraction: toi / dt, center, contactPoint,
      normal: [nw[0], nw[1], nw[2]], colliderVelocity: cv, predictedCom,
      rawCastNormal, rawWitnessPoint,
      startEmbedded: toi <= 1e-10, rotatingSweepApproximation: rotating };
  }

  _particleSurfaceVelocity(hit) {
    const body = hit.bind && hit.bind.body;
    if (!body || typeof body.isDynamic !== 'function' || !body.isDynamic() || this.pinned.has(hit.entity.id)) return [0, 0, 0];
    const lv = body.linvel(), w = body.angvel();
    const com0 = typeof body.worldCom === 'function' ? body.worldCom() : body.translation();
    const com = hit.predictedCom || [com0.x, com0.y, com0.z];
    const r = [hit.contactPoint[0] - com[0], hit.contactPoint[1] - com[1], hit.contactPoint[2] - com[2]];
    return [lv.x + w.y * r[2] - w.z * r[1], lv.y + w.z * r[0] - w.x * r[2], lv.z + w.x * r[1] - w.y * r[0]];
  }

  _particleHitApproaching(hit, vel) {
    const sv = this._particleSurfaceVelocity(hit);
    return (vel[0] - sv[0]) * hit.normal[0] + (vel[1] - sv[1]) * hit.normal[1] + (vel[2] - sv[2]) * hit.normal[2] < -1e-10;
  }

  _addParticleCollisionMarker(rec) {
    const g = new THREE.Group();
    g.position.fromArray(rec.position);
    const rr = Math.max(0.018, Math.min(0.045, (rec.collisionRadius || 0.02) * 0.55 + 0.012));
    const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffb23f, transparent: true, opacity: 0.92, depthWrite: false }));
    dot.scale.set(rr, rr, rr); g.add(dot);
    const nlen = 0.16;
    const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(rec.normal[0] * nlen, rec.normal[1] * nlen, rec.normal[2] * nlen)]);
    g.add(new THREE.Line(geom, new THREE.LineBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.85 })));
    g.userData.particleCollisionMarker = true;
    g.userData.hit = { time: rec.time, particleId: rec.particleId, entityId: rec.entityId, entityName: rec.entityName };
    this.scene.add(g); this._particleCollisionMarkers.push(g);
    while (this._particleCollisionMarkers.length > 32) {
      const old = this._particleCollisionMarkers.shift();
      if (old.parent) old.parent.remove(old);
      old.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); });
    }
  }

  _processParticleCollision(particleBind, hit, time, incidentVelocity, fraction) {
    const p = particleBind.particle;
    const body = hit.bind && hit.bind.body;
    const dynamicTarget = !!(body && typeof body.isDynamic === 'function' && body.isDynamic() && !this.pinned.has(hit.entity.id));
    const surfaceVelocity = dynamicTarget ? this._particleSurfaceVelocity(hit) : [0, 0, 0];
    const restitution = effectiveParticleRestitution(particleBind.entity, hit.entity, { restitution: p.collisionRestitution, explicitRestitution: p.collisionExplicitRestitution });
    let invMassVector = null, invInertiaWorld = null, r = [0, 0, 0];
    let lin0 = [0, 0, 0], ang0 = [0, 0, 0], tke0 = 0;
    if (dynamicTarget) {
      const lv = body.linvel(), av = body.angvel();
      lin0 = [lv.x, lv.y, lv.z]; ang0 = [av.x, av.y, av.z];
      invMassVector = body.effectiveInvMass();
      invInertiaWorld = body.effectiveWorldInvInertia();
      const com0 = typeof body.worldCom === 'function' ? body.worldCom() : body.translation();
      const com = hit.predictedCom || [com0.x, com0.y, com0.z];
      r = [hit.contactPoint[0] - com[0], hit.contactPoint[1] - com[1], hit.contactPoint[2] - com[2]];
      tke0 = 0.5 * body.mass() * (lin0[0] ** 2 + lin0[1] ** 2 + lin0[2] ** 2) + this._rotationalKE(hit.bind, body.angvel(), body.rotation());
    }
    const solution = solveParticleNormalImpulse({ normal: hit.normal, particleVelocity: incidentVelocity, surfaceVelocity,
      particleMass: p.mass, restitution, dynamicTarget, invMassVector, invInertiaWorld, contactRadiusVector: r });
    if (!solution.approaching) return { solution, approaching: false, ignored: true };
    const pke0 = 0.5 * p.mass * solution.incidentSpeed * solution.incidentSpeed;
    if (dynamicTarget) {
      body.applyImpulseAtPoint({ x: solution.bodyImpulseVector[0], y: solution.bodyImpulseVector[1], z: solution.bodyImpulseVector[2] },
        { x: hit.contactPoint[0], y: hit.contactPoint[1], z: hit.contactPoint[2] }, true);
      hit.bind.noRestClamp = true;   // 真实冲量造成的小速度自由反冲不得被接触防抖静息钳制吞掉
      if (hit.entry) {   // 同一 lockstep 微步内后续扫掠必须使用冲量后的质心速度
        const ulv = body.linvel();
        if (!hit.entry.lockstepVelocity) hit.entry.lockstepVelocity = { x: 0, y: 0, z: 0 };
        hit.entry.lockstepVelocity.x = ulv.x; hit.entry.lockstepVelocity.y = ulv.y; hit.entry.lockstepVelocity.z = ulv.z;
      }
    }
    const pke1 = 0.5 * p.mass * solution.reflectedSpeed * solution.reflectedSpeed;
    let lin1 = lin0, ang1 = ang0, tke1 = tke0, impulseDeltaLin = [0, 0, 0], impulseDeltaAng = [0, 0, 0];
    if (dynamicTarget) {
      const lv = body.linvel(), av = body.angvel();
      lin1 = [lv.x, lv.y, lv.z]; ang1 = [av.x, av.y, av.z];
      impulseDeltaLin = [lin1[0] - lin0[0], lin1[1] - lin0[1], lin1[2] - lin0[2]];
      impulseDeltaAng = [ang1[0] - ang0[0], ang1[1] - ang0[1], ang1[2] - ang0[2]];
      tke1 = 0.5 * body.mass() * (lin1[0] ** 2 + lin1[1] ** 2 + lin1[2] ** 2) + this._rotationalKE(hit.bind, body.angvel(), body.rotation());
    }
    const surfaceVelocityAfter = dynamicTarget ? this._particleSurfaceVelocity(hit) : [0, 0, 0];
    const audit = auditSpecularCollision(incidentVelocity, solution.reflectedVelocity, solution.normal, restitution,
      surfaceVelocity, surfaceVelocityAfter, dynamicTarget);
    const invInertiaArray = invInertiaWorld ? [
      invInertiaWorld.m11 ?? invInertiaWorld.elements?.[0] ?? 0,
      invInertiaWorld.m12 ?? invInertiaWorld.elements?.[1] ?? 0,
      invInertiaWorld.m13 ?? invInertiaWorld.elements?.[2] ?? 0,
      invInertiaWorld.m22 ?? invInertiaWorld.elements?.[3] ?? 0,
      invInertiaWorld.m23 ?? invInertiaWorld.elements?.[4] ?? 0,
      invInertiaWorld.m33 ?? invInertiaWorld.elements?.[5] ?? 0,
    ] : null;
    const dpB = dynamicTarget ? [body.mass() * impulseDeltaLin[0], body.mass() * impulseDeltaLin[1], body.mass() * impulseDeltaLin[2]] : null;
    const closure = dpB ? Math.hypot(solution.impulseVector[0] + dpB[0], solution.impulseVector[1] + dpB[1], solution.impulseVector[2] + dpB[2]) : null;
    // 碰撞几何诚实账：castShape/contactShape 的命中点与中心在数值上不一定精确相差 radius。
    // separation>0 是残余间隙，<0 是瞬时穿透；不把它藏进“已碰撞”布尔里。
    const radialSeparation = (hit.center[0] - hit.contactPoint[0]) * solution.normal[0]
      + (hit.center[1] - hit.contactPoint[1]) * solution.normal[1]
      + (hit.center[2] - hit.contactPoint[2]) * solution.normal[2];
    const surfaceSeparation = radialSeparation - (p.collisionRadius || 0);
    const penetrationDepth = Math.max(0, -surfaceSeparation);
    const rec = { schema: 2, time, fraction, particleId: particleBind.entity.id, entityId: hit.entity.id, entityName: hit.entity.name || hit.entity.id,
      bodyType: dynamicTarget ? 'dynamic' : 'fixed', position: [...hit.contactPoint], particlePos: [...hit.center], normal: [...solution.normal],
      incidentVelocity: [...solution.incidentVelocity], reflectedVelocity: [...solution.reflectedVelocity], incidentSpeed: solution.incidentSpeed,
      reflectedSpeed: solution.reflectedSpeed, restitution, impulse: solution.impulse, impulseVector: [...solution.impulseVector],
      bodyImpulseVector: [...solution.bodyImpulseVector], angularImpulseVector: [...solution.angularImpulseVector],
      impulseDeltaLin: [...impulseDeltaLin], impulseDeltaAng: [...impulseDeltaAng],
      effectiveInverseMass: solution.effectiveInverseMass, linearInverseMassPart: solution.linearInverseMassPart,
      rotationalInverseMassPart: solution.rotationalInverseMassPart,
      contactRadiusVector: [...r],
      inverseMassVector: invMassVector ? { x: invMassVector.x || 0, y: invMassVector.y || 0, z: invMassVector.z || 0 } : null,
      inverseInertiaWorld: invInertiaArray,
      surfaceVelocityBefore: [...surfaceVelocity], surfaceVelocityAfter: [...surfaceVelocityAfter],
      targetLinvelBefore: [...lin0], targetLinvelAfter: [...lin1],
      targetAngvelBefore: [...ang0], targetAngvelAfter: [...ang1], kineticEnergyBefore: pke0 + tke0, kineticEnergyAfter: pke1 + tke1,
      kineticEnergyDelta: (pke1 + tke1) - (pke0 + tke0), particleKineticEnergyBefore: pke0, particleKineticEnergyAfter: pke1,
      targetKineticEnergyBefore: tke0, targetKineticEnergyAfter: tke1, momentumClosure: closure, audit,
      collisionMode: p.collisionMode, collisionRadius: p.collisionRadius, model: p.collisionModel,
      startEmbedded: hit.startEmbedded, rotatingSweepApproximation: hit.rotatingSweepApproximation,
      surfaceSeparation, penetrationDepth,
      contactGeometryNote: 'surfaceSeparation=沿碰撞法线的中心-命中点距离减粒子半径；负值即瞬时穿透深度（penetrationDepth）',
      sweepDiscretization: hit.sweepDiscretization || null,
      lockstepModel: 'collision-aware Boris/Rapier lockstep；微步起点速度一阶相对扫掠，冲量按事件时刻分段进入 Rapier 积分',
      multiHitSemantics: 'time-of-impact 升序逐次冲量；同一 Boris 微步最多 8 次，剩余时间继续积分；lockstep 按事件时刻分组回播刚体冲量',
      limitations: ['点粒子中心/小球半径扫掠 + 刚性表面 billiard 近似；不建模材料吸收、隧穿、电离、摩擦或热耗散',
        'dynamic collider 姿态在单个 lockstep 微步内冻结、质心平动为一阶；微步按 Boris 曲率和角速度自适应缩小，sweepDiscretization 量化弦/弧残差'] };
    this.particleCollisions.push(rec); if (this.particleCollisions.length > 100) this.particleCollisions.shift();
    p.lastCollision = rec; p.collisionHitCount = (p.collisionHitCount || 0) + 1;
    this._addParticleCollisionMarker(rec);
    return { solution, approaching: true, record: rec };
  }

  // Boris 推进：无碰撞时保持 Batch-1B 公式；有碰撞时先扫弦，命中后按同一 Boris 映射重积分到 th，
  // 施加法向冲量，再继续剩余时间。detector 是非实体，早于碰撞的穿越仍记录；stopOnHit 更早则吸收。
  // 初始嵌入 time=0：已分离则允许脱出且不重复冲击；仍逼近则只冲量、不做位置修正。多点按 toi 排序。
  _borisStep(hTotal, opts = null) {
    const list = this._borisBinds;
    if (!list || !list.length) return;
    const scratch = this._emScratch;
    const WB = Runtime.PARTICLE_WORLD;
    const hasDetectors = !!(this._detectorBinds && this._detectorBinds.length);
    const stepT0 = opts && opts.t0 != null ? opts.t0 : this.simT;
    const vo = { x: 0, y: 0, z: 0 };
    for (const b of list) {
      const p = b.particle;
      if (!p || p.state === 'hit' || p.state === 'absorbed') continue;
      const n = opts && opts.single ? 1 : Math.max(1, Math.min(256, Math.round(p.substeps || 8)));
      const h = hTotal / n, q = p.charge;
      const frameKey = this._stepN || 0;
      if (!opts?.accumulate || !p.collisionSweepStats || p.collisionSweepStats.frameKey !== frameKey) {
        p.collisionSweepStats = {
          model: 'Boris trapezoidal chord shape-cast; curvature-adaptive microsegment',
          budgetAngle: 0.002, maxAngle: 0, maxSagitta: 0, microSteps: 0,
          minMicroDt: h / 64, clamped: false, frameKey,
        };
      } else {
        p.collisionSweepStats.minMicroDt = Math.min(p.collisionSweepStats.minMicroDt, h / 64);
      }
      let stepLen = 0, stepWorkE = 0, stopped = false;
      for (let s = 0; s < n; s++) {
        if (stopped || p.state === 'hit' || p.state === 'absorbed') break;
        let remaining = h, elapsed = 0, impactCount = 0;
        this._pcolIgnore.clear();
        while (remaining > 1e-12 && !stopped && p.state !== 'hit' && p.state !== 'absorbed') {
          let dt = remaining;
          const x0 = p.pos[0], y0 = p.pos[1], z0 = p.pos[2];
          const vx = p.vel[0], vy = p.vel[1], vz = p.vel[2];
          const tSpan0 = stepT0 + s * h + elapsed;
          // 位置相关 pointCharge 电场不能只靠用户给的固定 substeps。先按库伦梯度/
          // 加速度/核内势能曲率收缩微段；再用当前速度预测 Boris 梯形中点采样场。
          // 速度更新仍是同一个 Boris q(E+v×B) 映射，绝不切换成预写中心力/RK 轨迹。
          let electricBudget = null;
          if (p.mass > 0) {
            electricBudget = this._pointChargeStepBudget(p.pos, p.vel, q / p.mass, dt);
            if (electricBudget && electricBudget.budgetDt < dt) {
              const minDt = Math.min(h / 4096, remaining);
              const wanted = electricBudget.budgetDt;
              dt = Math.max(wanted, minDt);
              if (dt > remaining) dt = remaining;
              electricBudget.clamped = wanted < minDt - 1e-15;
              electricBudget.dt = dt;
              if (!p.electricAdaptStats || p.electricAdaptStats.frameKey !== frameKey) {
                p.electricAdaptStats = {
                  model: 'Boris velocity map + midpoint-predicted pointCharge field; electric-gradient adaptive microstep',
                  budgetRatio: electricBudget.ratio, frameKey,
                  microSteps: 0, minDt: dt, maxAcceleration: electricBudget.acceleration,
                  minLengthScale: electricBudget.lengthScale, clamped: false, reason: electricBudget.reason,
                  fieldId: electricBudget.fieldId, budgetDt: wanted,
                };
              }
              const st = p.electricAdaptStats;
              st.minDt = Math.min(st.minDt, dt);
              st.maxAcceleration = Math.max(st.maxAcceleration, electricBudget.acceleration || 0);
              st.minLengthScale = Math.min(st.minLengthScale, electricBudget.lengthScale || Infinity);
              st.budgetDt = Math.min(st.budgetDt, wanted);
              if (electricBudget.clamped) {
                st.clamped = true;
                if (!st.diagFrame) {
                  st.diagFrame = true;
                  this.particleIntegrationDiagnostics.push({
                    t: tSpan0, particleId: b.entity.id, fieldId: electricBudget.fieldId,
                    reason: 'pointcharge-electric-adaptive-step-clamped',
                    budgetDt: wanted, minAllowedDt: minDt, usedDt: dt,
                    acceleration: electricBudget.acceleration, lengthScale: electricBudget.lengthScale,
                    message: 'pointCharge 强场微段预算低于积分下限，能量误差预算不再保证；请增大 substeps 或降低近核场强/速度',
                  });
                  if (this.particleIntegrationDiagnostics.length > 80) this.particleIntegrationDiagnostics.shift();
                }
              }
            }
          }
          const useMid = this._pointChargeMidScratch;
          useMid[0] = p.pos[0] + vx * 0.5 * dt;
          useMid[1] = p.pos[1] + vy * 0.5 * dt;
          useMid[2] = p.pos[2] + vz * 0.5 * dt;
          // 只在场景确有 pointCharge 时启用中点预测；盒形匀强场的理想硬边界/既有磁瓶
          // 口径逐 bit 保持不变。pointCharge 场景中混合场也随同一空间点一致采样。
          const hasPc = this._fieldBinds.some((fb) => fb?.iface?.field?.profile?.kind === POINT_CHARGE_KIND);
          this._sampleEmFields(hasPc ? useMid : p.pos, scratch, tSpan0 + 0.5 * dt);
          // 弦扫误差预算：Boris 的位置更新本身是梯形弦；为不让整子步弦在高曲率下
          // 造成可量化切向错位/穿透，collision-enabled 粒子按 ωdt≤0.002rad 自适应微细分。
          // 该细分对是否接近靶一视同仁，因此碰撞查询不会反向改变无碰撞轨迹语义。
          let sweepAngle = 0, sweepSagitta = 0, sweepOmega = 0;
          if (p.collisionMode !== 'off' && this._particleSolidColliders.length && p.mass > 0) {
            const bmag0 = Math.hypot(scratch.B[0], scratch.B[1], scratch.B[2]);
            const omega0 = Math.abs(q) * bmag0 / p.mass;
            if (omega0 > 1e-12) {
              const budgetDt = p.collisionSweepStats.budgetAngle / omega0;
              if (budgetDt < dt) {
                const minDt = Math.min(h / 64, remaining);
                dt = Math.max(budgetDt, minDt);
                if (budgetDt < minDt) p.collisionSweepStats.clamped = true;
                if (dt > remaining) dt = remaining;
                if (hasPc) {
                  useMid[0] = p.pos[0] + vx * 0.5 * dt;
                  useMid[1] = p.pos[1] + vy * 0.5 * dt;
                  useMid[2] = p.pos[2] + vz * 0.5 * dt;
                }
                this._sampleEmFields(hasPc ? useMid : p.pos, scratch, tSpan0 + 0.5 * dt);
              }
            }
          }
          if (p.electricAdaptStats && p.electricAdaptStats.frameKey === frameKey) p.electricAdaptStats.microSteps++;
          const E = [scratch.E[0], scratch.E[1], scratch.E[2]], B = [scratch.B[0], scratch.B[1], scratch.B[2]];
          p.lastE[0] = E[0]; p.lastE[1] = E[1]; p.lastE[2] = E[2];
          p.lastB[0] = B[0]; p.lastB[1] = B[1]; p.lastB[2] = B[2];
          this._borisVelocityStep(p, E, B, vx, vy, vz, dt, vo);
          const nvx = vo.x, nvy = vo.y, nvz = vo.z;
          if (p.collisionMode !== 'off' && p.collisionSweepStats && p.mass > 0) {
            const bmag = Math.hypot(B[0], B[1], B[2]);
            sweepOmega = Math.abs(q) * bmag / p.mass;
            if (sweepOmega > 1e-12 && bmag > 1e-12) {
              const bx = B[0] / bmag, by = B[1] / bmag, bz = B[2] / bmag;
              const vpar = vx * bx + vy * by + vz * bz;
              const sp2 = vx * vx + vy * vy + vz * vz;
              const vperp = Math.sqrt(Math.max(0, sp2 - vpar * vpar));
              const rho = vperp / sweepOmega;
              sweepAngle = sweepOmega * dt;
              sweepSagitta = rho * (1 - Math.cos(sweepAngle / 2));
              p.collisionSweepStats.maxAngle = Math.max(p.collisionSweepStats.maxAngle, sweepAngle);
              p.collisionSweepStats.maxSagitta = Math.max(p.collisionSweepStats.maxSagitta, sweepSagitta);
            }
            p.collisionSweepStats.microSteps++;
          }
          const hh = 0.5 * dt;
          const dx = (vx + nvx) * hh, dy = (vy + nvy) * hh, dz = (vz + nvz) * hh;
          const x1 = x0 + dx, y1 = y0 + dy, z1 = z0 + dz;
          let hit = null;
          if (p.collisionMode !== 'off' && this._particleSolidColliders.length) {
            for (;;) {
              hit = this._particleSweepSolids(x0, y0, z0, dx, dy, dz, dt, p.collisionRadius, this._pcolIgnore);
              if (hit && hit.startEmbedded && !this._particleHitApproaching(hit, [vx, vy, vz])) { this._pcolIgnore.add(hit.collider.handle); continue; }
              break;
            }
          }
          if (hit) {
            hit.sweepDiscretization = {
              dt, angle: sweepAngle, sagitta: sweepSagitta, omega: sweepOmega,
              budgetAngle: p.collisionSweepStats?.budgetAngle ?? 0.002,
              maxAngleThisFrame: p.collisionSweepStats?.maxAngle ?? sweepAngle,
              maxSagittaThisFrame: p.collisionSweepStats?.maxSagitta ?? sweepSagitta,
              clamped: !!p.collisionSweepStats?.clamped,
              model: 'numeric Boris trapezoidal chord; castShape follows the same chord segment',
            };
          }
          const hitFrac = hit ? hit.fraction : Infinity;
          if (hasDetectors) {
            const hits = this._detectorSegmentHits(x0, y0, z0, x1, y1, z1, tSpan0, dt, vx, vy, vz, nvx, nvy, nvz, _detHitScratch);
            for (const rawHit of hits) {
              if (hit && rawHit.fraction > hitFrac + 1e-9) break;
              const detHit = this._recordDetectorHit(b, rawHit);
              if (rawHit.stop) {
                p.pos[0] = detHit.pos[0]; p.pos[1] = detHit.pos[1]; p.pos[2] = detHit.pos[2];
                p.vel[0] = 0; p.vel[1] = 0; p.vel[2] = 0; p.state = 'hit';
                const tx = detHit.pos[0] - x0, ty = detHit.pos[1] - y0, tz = detHit.pos[2] - z0;
                const wE = q * (E[0] * tx + E[1] * ty + E[2] * tz);
                stepWorkE += wE; p.workElectric += wE; stepLen += Math.hypot(tx, ty, tz);
                stopped = true; break;
              }
            }
            if (stopped) break;
          }
          if (!hit) {
            p.pos[0] = x1; p.pos[1] = y1; p.pos[2] = z1;
            p.vel[0] = nvx; p.vel[1] = nvy; p.vel[2] = nvz;
            const wE = q * (E[0] * dx + E[1] * dy + E[2] * dz);
            stepWorkE += wE; p.workElectric += wE; stepLen += Math.hypot(dx, dy, dz);
            elapsed += dt; remaining -= dt;   // 曲率自适应微段：未命中只消费当前微段，继续 macro-substep 余量
            if (remaining <= 1e-12) break;
            continue;
          }
          const th = Math.max(0, Math.min(dt, hit.time));
          let prePos = [x0, y0, z0], preVel = [vx, vy, vz], tx = 0, ty = 0, tz = 0;
          if (th > 1e-12) {
            this._sampleEmFields([x0, y0, z0], scratch, tSpan0 + 0.5 * th);
            const Ep = scratch.E, Bp = scratch.B;
            this._borisVelocityStep(p, Ep, Bp, vx, vy, vz, th, vo);
            const hp = 0.5 * th;
            tx = (vx + vo.x) * hp; ty = (vy + vo.y) * hp; tz = (vz + vo.z) * hp;
            prePos = [x0 + tx, y0 + ty, z0 + tz]; preVel = [vo.x, vo.y, vo.z];
            const wE = q * (Ep[0] * tx + Ep[1] * ty + Ep[2] * tz);
            stepWorkE += wE; p.workElectric += wE; stepLen += Math.hypot(tx, ty, tz);
          }
          const response = this._processParticleCollision(b, { ...hit, center: [...prePos] }, tSpan0 + th, preVel, hit.fraction);
          if (!response.approaching) {
            this.particleCollisionDiagnostics.push({ t: tSpan0 + th, particleId: b.entity.id, entityId: hit.entity.id, reason: 'non-approaching-contact-ignored' });
            p.pos[0] = x1; p.pos[1] = y1; p.pos[2] = z1; p.vel[0] = nvx; p.vel[1] = nvy; p.vel[2] = nvz;
            const wE = q * (E[0] * dx + E[1] * dy + E[2] * dz);
            stepWorkE += wE; p.workElectric += wE; stepLen += Math.hypot(dx, dy, dz);
            elapsed += dt; remaining -= dt;
            if (remaining <= 1e-12) break;
            continue;
          }
          p.pos[0] = prePos[0]; p.pos[1] = prePos[1]; p.pos[2] = prePos[2];
          if (p.collisionMode === 'absorb') {
            p.vel[0] = 0; p.vel[1] = 0; p.vel[2] = 0; p.state = 'absorbed'; response.record.absorbed = true; stopped = true; break;
          }
          p.vel[0] = response.solution.reflectedVelocity[0]; p.vel[1] = response.solution.reflectedVelocity[1]; p.vel[2] = response.solution.reflectedVelocity[2];
          elapsed += th; remaining -= th; impactCount++;
          if (impactCount >= 8 && remaining > 1e-10) {
            this.particleCollisionDiagnostics.push({ t: tSpan0 + th, particleId: b.entity.id, reason: 'max-impacts-per-substep-reached', remaining });
            remaining = 0;
          }
        }
      }
      if (opts?.accumulate) {
        if (p._lockstepWorkFrame !== frameKey) { p._lockstepWorkFrame = frameKey; p._lockstepWorkTotal = 0; }
        p._lockstepWorkTotal = (p._lockstepWorkTotal || 0) + stepWorkE;
        p.lastElectricWork = p._lockstepWorkTotal;
        p.lastElectricPower = p._lockstepWorkTotal / Math.max(1e-12, (opts.frameH || hTotal));
      } else {
        p.lastElectricWork = stepWorkE; p.lastElectricPower = stepWorkE / hTotal;
      }
      if (this._distAcc && stepLen > 0) this._distAcc.set(b.entity.id, (this._distAcc.get(b.entity.id) || 0) + stepLen);
      if (stopped) continue;
      const oow = Math.abs(p.pos[0]) > WB.x || Math.abs(p.pos[2]) > WB.z || p.pos[1] > WB.yMax || p.pos[1] < WB.yMin;
      p.outOfWorld = oow; p.state = oow ? 'out-of-world' : 'active';
    }
  }

  // ============ 轨迹采样（叠加层）：所有动态体，每 2 步一点，单线 1800 点上限 ============
  setTrails(on) {
    this.trailsOn = on;
    if (!on) { this.trails.clear(); this.trailTimes.clear(); }
  }

  // ============ 系统守恒量（所有动态体总动量/总动能） ============
  // ke 现在含真实转动项 ½ω·I_COMω。I 来自 Rapier 实际质量主轴缓存并随姿态旋转，
  // 不再用「绕 Y 标量惯量 × |ω|²」近似，因此非 Y 轴旋转也计入正确能量。
  systemTotals() {
    let px = 0, py = 0, pz = 0, keTrans = 0, keRot = 0;
    for (const b of this.binds.values()) {
      if (!b.body || b.entity.physics.body !== 'dynamic') continue;
      const v = b.body.linvel(), m = b.body.mass();
      px += m * v.x; py += m * v.y; pz += m * v.z;
      keTrans += 0.5 * m * (v.x * v.x + v.y * v.y + v.z * v.z);
      keRot += this._rotationalKE(b, b.body.angvel(), b.body.rotation());
    }
    for (const b of this._gyroBinds || []) {
      if (!b.gyro) continue;
      if (!b.gyroKin) b.gyroKin = gyroscopeKinematics(b.gyro);
      keRot += b.gyroKin.keRot;   // 关于固定支点的 Iω²/2 已包含质心平动贡献
    }
    return { p: [px, py, pz], ke: keTrans + keRot, keTrans, keRot };
  }

  // 系统能量（能量堆叠曲线用）：KE = Σ½mv² + Σ½ω·Iω；PE = 重力势 Σm·|g|·gs·y（基准 y=0）
  // + 弹性势 Σ½k·(|AB|−L0)²（弹簧 link）；引力势能属天体守恒量条口径
  energyTotals() {
    const gy = this._bindDocs ? this._bindDocs.gravity : -9.81;
    let ke = 0, pe = 0;
    if(this.orbitComparison){
      const {center,mu,ids}=this.orbitComparison;
      for(const id of ids){
        const g=this._gravMap.get(id),r=Math.hypot(g.pos[0]-center.pos[0],g.pos[1]-center.pos[1],g.pos[2]-center.pos[2]);
        const [vx,vy,vz]=g.vel;
        ke+=.5*g.m*(vx*vx+vy*vy+vz*vz);
        if(r>1e-9)pe-=mu*g.m/r;
      }
    }
    for (const b of this.binds.values()) {
      if (!b.body || b.entity.physics.body !== 'dynamic') continue;
      const v = b.body.linvel(), m = b.body.mass();
      ke += 0.5 * m * (v.x * v.x + v.y * v.y + v.z * v.z);
      ke += this._rotationalKE(b, b.body.angvel(), b.body.rotation());
      const gs = b.entity.physics.gravityScale != null ? b.entity.physics.gravityScale : 1;
      pe += m * Math.abs(gy) * gs * b.body.translation().y;
    }
    for (const b of this._gyroBinds || []) {
      if (!b.gyro) continue;
      if (!b.gyroKin) b.gyroKin = gyroscopeKinematics(b.gyro);
      ke += b.gyroKin.keRot;
      pe += b.gyroKin.potential;
    }
    for (const b of this.binds.values()) {
      const e = b.entity;
      if (e.type !== 'spring' || !Array.isArray(e.attach) || e.attach.length !== 2) continue;
      const ba = this.binds.get(e.attach[0]), bb = this.binds.get(e.attach[1]);
      if (!ba?.mesh || !bb?.mesh) continue;
      const p1 = ba.mesh.position, p2 = bb.mesh.position;
      // RP-FIX：弹性势按表面长度口径（与关节静长/线圈渲染一致，能量账不与视觉打架）
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z) - this.springSurfacePad(e);
      const stretch=len-(e.params.restLength??0.8);
      const dx=e.params.recoilContact?(b.recoilSpring&&b.recoilSpring.releasedAt==null?Math.min(0,stretch):0):stretch;
      pe += 0.5 * (e.params.stiffness ?? 20) * dx * dx;
    }
    return { ke, pe, e: ke + pe };
  }

  // For one ramp/block pair, only a ramp-local Min rule can lower the
  // effective contact coefficient without changing the block/other surfaces.
  setSlopeContactCoefficient(rampId,boxId,mu) {
    const ramp=this.binds.get(rampId), box=this.binds.get(boxId);
    const [a,b]=[ramp?.collider,box?.collider], rules=this.RAPIER.CoefficientCombineRule;
    if(!Number.isFinite(mu)||mu<0||mu>2||ramp?.entity.type!=='ramp'||box?.entity.type!=='box'||
       !ramp.body?.isFixed()||!box.body?.isDynamic()||!a||!b||mu>b.friction()+1e-7||
       ![rules.Average,rules.Min].includes(a.frictionCombineRule())||
       b.frictionCombineRule()!==rules.Average)return false;
    if(ramp.extraColliders?.length)return false;
    const def=this._reg.getComponent('ramp');
    const {colDesc,extras}=this._buildScaledCollider(ramp.entity,def,this.RAPIER);
    if(!colDesc||extras.length)return false;
    let next;
    try {
      // Changing the coefficient on a settled collider did not refresh the
      // cached Rapier contact. Replace only that fixed surface, without
      // advancing time, changing either body, or touching mesh/document IDs.
      colDesc.setFriction(mu).setFrictionCombineRule(rules.Min).setRestitution(a.restitution())
        .setActiveEvents(a.activeEvents()).setCollisionGroups(a.collisionGroups())
        .setSolverGroups(a.solverGroups());
      next=this.world.createCollider(colDesc,ramp.body);
      if(Math.abs(next.friction()-mu)>1e-7||next.frictionCombineRule()!==rules.Min)
        throw Error('coefficient did not bind');
    }catch(_){if(next)this.world.removeCollider(next,true);return false;}
    const handle=a.handle;
    this.world.removeCollider(a,true);
    this._colOwner.delete(handle);this._colOwner.set(next.handle,rampId);
    ramp.collider=next;
    ramp.entity.physics.friction=mu;
    ramp.entity.physics.slopeContactFrictionRule='min';
    // Invalidate only this block's pre-edit readings and resting heuristic.
    // Restoring setLinvel or rebuilding the world would destroy the experiment.
    this._restCnt.delete(boxId);
    box.body.wakeUp();
    this.contactForces.delete(boxId);this.accels.delete(boxId);
    return true;
  }

  // ============ 外加恒力（板块/牵引题型） ============
  // entity.physics.force=[fx,fy,fz]；forceDuration/forceUntil 控制作用窗口。
  // legacy 清零顺序保持原样：有恒力/板块摩擦/弹簧时先 resetForces，再叠加本步力。
  // physics.loads 的清理由 stepOnce 更前面的专用通道完成，且不在这里被误清。
  _applyExternalForces() {
    const hasSprings = [...this.binds.values()].some((b) => b.entity?.type === 'spring' && Array.isArray(b.entity.attach) && b.entity.attach.length === 2);
    const hasScripted = [...this.binds.values()].some((b) => b.body && b.entity?.physics?.body === 'dynamic'
      && (Array.isArray(b.entity.physics.force) || b.entity.physics.frictionPair));
    if (!hasScripted && !hasSprings) return;
    // 统一清零显式力：外加恒力、板块摩擦与弹簧并紧止挡力都是每步重算，绝不跨步残留
    for (const [, b] of this.binds) {
      if (b.body && b.entity?.physics?.body === 'dynamic'
        && (Array.isArray(b.entity.physics.force) || b.entity.physics.frictionPair || hasSprings)) {
        b.body.resetForces(true);
      }
    }
    for (const [, b] of this.binds) {
      if (!b.body || b.entity?.physics?.body !== 'dynamic') continue;
      const ph = b.entity.physics;
      const f = Array.isArray(ph.force) ? ph.force : null;
      if (!f) continue;
      const until = ph.forceUntil ?? ph.forceDuration ?? Infinity;
      if (this.simT <= until + 1e-9) b.body.addForce({ x: f[0] || 0, y: f[1] || 0, z: f[2] || 0 }, true);
    }
    // 弹簧实体并紧极限保护（防止极软刚度下线圈塌缩成零长或穿墙反转）
    for (const [, sb] of this.binds) {
      const se = sb.entity;
      if (!se || se.type !== 'spring' || !Array.isArray(se.attach) || se.attach.length !== 2) continue;
      const ba = this.binds.get(se.attach[0]), bb = this.binds.get(se.attach[1]);
      if (!ba?.body || !bb?.body) continue;
      const pa = ba.body.translation(), pb = bb.body.translation();
      const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
      const centerDist = Math.hypot(dx, dy, dz);
      if (centerDist < 1e-5) continue;
      const pad = sb.springPad ?? this.springSurfacePad(se);
      const span = centerDist - pad;
      const restL = Math.max(0.1, Number(se.params?.restLength) || 0.8);
      if(se.params.recoilContact){
        // Massless unilateral spring. Rapier integrates both real cart bodies.
        // No preset impulse or bilateral joint; compression gives equal/opposite internal force.
        const st=sb.recoilSpring;
        if(!st)continue;
        const x=restL-span;
        if(st.releasedAt==null&&x<=0)st.releasedAt=this.simT;
        let force=0;
        if(st.releasedAt==null&&x>0){
          const va=ba.body.linvel(),vb=bb.body.linvel();
          const apart=((vb.x-va.x)*dx+(vb.y-va.y)*dy+(vb.z-va.z)*dz)/centerDist;
          // Midpoint force on the compressed part of this step, using the actual relative speed.
          // In the crossing step the remaining part of the interval has no spring contact.
          const activeH=apart>0?Math.min(FIXED_H,x/apart):FIXED_H;
          force=se.params.stiffness*Math.max(0,x-apart*activeH/2)*(activeH/FIXED_H);
        }
        st.lastForce=force;
        st.impulseNs+=force*FIXED_H;
        if(force>0){
          const fx=force*dx/centerDist,fy=force*dy/centerDist,fz=force*dz/centerDist;
          if(!st.fixedEnd||ba!==st.fixedEnd.fixed)ba.body.addForce({x:-fx,y:-fy,z:-fz},true);
          if(!st.fixedEnd||bb!==st.fixedEnd.fixed)bb.body.addForce({x:fx,y:fy,z:fz},true);
        }
        continue;
      }
      const solidMin = Math.max(0.08, Math.min(restL * 0.18, 0.22));
      if (span < solidMin) {
        const pen = solidMin - span;
        const ux = dx / centerDist, uy = dy / centerDist, uz = dz / centerDist;
        const va = ba.body.linvel(), vb = bb.body.linvel();
        const vRel = (vb.x - va.x) * ux + (vb.y - va.y) * uy + (vb.z - va.z) * uz;
        const kStop = Math.max(400, (se.params?.stiffness || 10) * 40);
        const fMag = kStop * pen + Math.max(0, -vRel) * 35;
        if (ba.entity?.physics?.body === 'dynamic') ba.body.addForce({ x: -ux * fMag, y: -uy * fMag, z: -uz * fMag }, true);
        if (bb.entity?.physics?.body === 'dynamic') bb.body.addForce({ x: ux * fMag, y: uy * fMag, z: uz * fMag }, true);
      }
    }
    // 板块题接触对专属动摩擦：Rapier 的 friction 是 collider 全局属性，无法同时表达
    // 「地面光滑 μ=0 / 板-块 μ=0.2」。这里显式施加 ±μmg（沿 x 平动理想化），
    // 板块实体自身 friction 置 0，地面接触因此真正光滑。
    const done = new Set();
    for (const [id, b] of this.binds) {
      if (done.has(id) || !b.body || b.entity?.physics?.body !== 'dynamic') continue;
      const ph = b.entity.physics;
      if (!ph.frictionPair) continue;
      const other = [...this.binds.values()].find((x) => x.entity?.name === ph.frictionPair);
      if (!other?.body) continue;
      done.add(id); done.add(other.entity.id);
      const mu = ph.frictionPairMu ?? other.entity.physics.frictionPairMu ?? 0.2;
      // 板、块脱离后，动摩擦和共速投影都必须停止。只对轴对齐的平动板块使用此接触判据。
      const lower = ph.frictionPairRole === 'plank' ? b : other;
      const upper = lower === b ? other : b;
      const lp = lower.body.translation(), up = upper.body.translation();
      const half = key => (lower.entity.params[key] + upper.entity.params[key]) / 2;
      if (mu <= 0 || Math.abs(lp.x - up.x) >= half('sx') || Math.abs(lp.z - up.z) >= half('sz')
        || Math.abs(up.y - lp.y - half('sy')) > 0.006) continue;
      const mBlock = ph.frictionPairRole === 'plank' ? other.body.mass() : b.body.mass();
      const g = Math.abs(this._bindDocs?.gravity ?? 9.81);
      const va = b.body.linvel(), vb = other.body.linvel();
      const rel = va.x - vb.x;
      const oph = other.entity.physics || {};
      const extActive = (p) => Array.isArray(p.force) && this.simT <= (p.forceUntil ?? p.forceDuration ?? Infinity) + 1e-9;
      // 撤力后相对速度接近零：动摩擦离散符号切换会留下 ~2cm/s 的残余滑动。
      // 板块题静摩擦捕获——外力已撤且 |vrel|<4cm/s 时投影到共同速度（总动量守恒），与理想解一致。
      if (Math.abs(rel) < 0.04 && !extActive(ph) && !extActive(oph)
        && !this._linkAttachedIds?.has(id) && !this._linkAttachedIds?.has(other.entity.id)) {
        const ma = b.body.mass(), mb = other.body.mass();
        const vc = (ma * va.x + mb * vb.x) / (ma + mb);
        b.body.setLinvel({ x: vc, y: va.y, z: va.z }, true);
        other.body.setLinvel({ x: vc, y: vb.y, z: vb.z }, true);
        continue;
      }
      if (Math.abs(rel) < 1e-5) continue;
      const fmag = mu * mBlock * g;
      const onB = rel > 0 ? -fmag : fmag;    // b 相对 other 向右更快 → b 受向左摩擦
      b.body.addForce({ x: onB, y: 0, z: 0 }, true);
      other.body.addForce({ x: -onB, y: 0, z: 0 }, true);
    }
  }

  // ============ R10/O-006 torsionSpring torque-law ============
  _axisAngleYFromQuat(q, axis) {
    const ax = axis || [0, 1, 0];
    const n = Math.hypot(ax[0], ax[1], ax[2]) || 1;
    const s = q.x * ax[0] / n + q.y * ax[1] / n + q.z * ax[2] / n;
    return 2 * Math.atan2(s, q.w);
  }

  _torsionAngle(bind, rotorBody) {
    const ts = bind.torsionSpring;
    const raw = this._axisAngleYFromQuat(rotorBody.rotation(), ts.axis);
    const st = ts.thetaState;
    if (!Number.isFinite(st.prevRaw)) { st.prevRaw = raw; st.unwrapped = raw; return raw; }
    let d = raw - st.prevRaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    st.unwrapped += d;
    st.prevRaw = raw;
    return st.unwrapped;
  }

  _applyTorsionSprings() {
    for (const [, bind] of this.binds) {
      const ts = bind.torsionSpring;
      if (!ts || !(ts.stiffness > 0) || ts.attach.length !== 2) continue;
      const rotorBind = this.binds.get(ts.attach[1]);
      const supportBind = this.binds.get(ts.attach[0]);
      if (!rotorBind?.body || rotorBind.entity?.physics?.body !== 'dynamic') continue;
      const theta = this._torsionAngle(bind, rotorBind.body);
      const torqueMag = -ts.stiffness * (theta - ts.restAngle);
      const ax = ts.axis, an = Math.hypot(ax[0], ax[1], ax[2]) || 1;
      const tau = [ax[0] / an * torqueMag, ax[1] / an * torqueMag, ax[2] / an * torqueMag];
      // 以「本固定步 torque × dt」的角冲量入账。这样扭矩律显式离散化与
      // semi-implicit solver 同阶，且不会把 userTorque 持续量跨步残留/双计；
      // ts.last.torque 仍是真实力矩 τ（不是冲量），telemetry/可视化口径不变。
      if (Math.hypot(...tau) > 1e-12 && typeof rotorBind.body.applyTorqueImpulse === 'function') {
        rotorBind.body.applyTorqueImpulse({ x: tau[0] * FIXED_H, y: tau[1] * FIXED_H, z: tau[2] * FIXED_H }, true);
      } else if (Math.hypot(...tau) > 1e-12 && typeof rotorBind.body.addTorque === 'function') {
        rotorBind.body.addTorque({ x: tau[0], y: tau[1], z: tau[2] }, true);
      }
      // 反作用矩施加到支撑。预置/解释要求 fixed 支撑，因此默认不移动；若用户改成
      // dynamic，反作用仍进入同一个 Rapier solver，绝不静默吞掉牛顿第三定律。
      if (supportBind?.body && supportBind.entity?.physics?.body === 'dynamic') {
        if (typeof supportBind.body.applyTorqueImpulse === 'function') supportBind.body.applyTorqueImpulse({ x: -tau[0] * FIXED_H, y: -tau[1] * FIXED_H, z: -tau[2] * FIXED_H }, true);
        else if (typeof supportBind.body.addTorque === 'function') supportBind.body.addTorque({ x: -tau[0], y: -tau[1], z: -tau[2] }, true);
      }
      const w = rotorBind.body.angvel();
      ts.last = { t: this.simT, theta, restAngle: ts.restAngle, delta: theta - ts.restAngle, torque: tau, torqueMagnitude: Math.abs(torqueMag), omega: [w.x, w.y, w.z], idealization: 'frictionless-bearing/no-damping/linear-torsion-spring' };
      bind.torsionLast = ts.last;
      rotorBind.torsionTorque = tau;
      rotorBind.torsionSpringState = ts.last;
    }
  }

  // ============ R10/O-006 flywheelBrake Coulomb torque-law ============
  _inertiaAboutWorldAxis(bind, axis) {
    const ax = axis || [0, 1, 0];
    const an = Math.hypot(ax[0], ax[1], ax[2]) || 1;
    const aw = [ax[0] / an, ax[1] / an, ax[2] / an];
    const rigid = bind?.rigid;
    if (!rigid || !bind.body) return null;
    const al = rotateWorldToLocalParts(bind.body.rotation(), { x: aw[0], y: aw[1], z: aw[2] }, [0, 0, 0]);
    if (rigid.tensorLocal) {
      const t = rigid.tensorLocal;
      const i0 = t[0][0] * al[0] + t[0][1] * al[1] + t[0][2] * al[2];
      const i1 = t[1][0] * al[0] + t[1][1] * al[1] + t[1][2] * al[2];
      const i2 = t[2][0] * al[0] + t[2][1] * al[1] + t[2][2] * al[2];
      const I = al[0] * i0 + al[1] * i1 + al[2] * i2;
      return I > 0 ? I : null;
    }
    if (rigid.scalarAxis && rigid.scalarAxisInertia != null) {
      const c = al[0] * rigid.scalarAxis[0] + al[1] * rigid.scalarAxis[1] + al[2] * rigid.scalarAxis[2];
      return Math.abs(c) > 1e-9 ? rigid.scalarAxisInertia : null;
    }
    return null;
  }

  _applyFlywheelBrakes() {
    for (const bind of this._brakeBinds) {
      const fb = bind.flywheelBrake;
      if (!fb || fb.attach.length !== 2) continue;
      const supportBind = this.binds.get(fb.attach[0]);
      const rotorBind = this.binds.get(fb.attach[1]);
      if (!rotorBind?.body || rotorBind.entity?.physics?.body !== 'dynamic') continue;
      const ax0 = fb.axis, an = Math.hypot(ax0[0], ax0[1], ax0[2]) || 1;
      const ax = [ax0[0] / an, ax0[1] / an, ax0[2] / an];
      const w = rotorBind.body.angvel();
      const omega = w.x * ax[0] + w.y * ax[1] + w.z * ax[2];
      const mu = fb.frictionCoefficient, N = fb.normalForce, R = fb.radius;
      const tauCoulomb = Math.max(0, mu * N * R);
      const I = this._inertiaAboutWorldAxis(rotorBind, ax);
      let impulseSigned = 0;
      let clampedToZero = false;
      let torqueSigned = 0;
      if (tauCoulomb > 0 && I > 0 && Math.abs(omega) > 1e-12) {
        const maxImpulse = tauCoulomb * FIXED_H;
        const stopImpulse = I * Math.abs(omega);
        if (stopImpulse <= maxImpulse) {
          // 静摩擦只提供「恰好停下」所需的角冲量；不跨过零点，不把飞轮反向驱动。
          impulseSigned = -omega * I;
          clampedToZero = true;
        } else {
          impulseSigned = -Math.sign(omega) * maxImpulse;
        }
        torqueSigned = impulseSigned / FIXED_H;
        if (Math.abs(impulseSigned) > 1e-14 && typeof rotorBind.body.applyTorqueImpulse === 'function') {
          rotorBind.body.applyTorqueImpulse({ x: ax[0] * impulseSigned, y: ax[1] * impulseSigned, z: ax[2] * impulseSigned }, true);
        } else if (Math.abs(impulseSigned) > 1e-14 && typeof rotorBind.body.addTorque === 'function') {
          rotorBind.body.addTorque({ x: ax[0] * torqueSigned, y: ax[1] * torqueSigned, z: ax[2] * torqueSigned }, true);
        }
        // 制动支架若被用户改成 dynamic，反作用扭矩仍进同一 solver；fixed 支架由地基/约束承受。
        if (supportBind?.body && supportBind.entity?.physics?.body === 'dynamic') {
          if (typeof supportBind.body.applyTorqueImpulse === 'function') supportBind.body.applyTorqueImpulse({ x: -ax[0] * impulseSigned, y: -ax[1] * impulseSigned, z: -ax[2] * impulseSigned }, true);
          else if (typeof supportBind.body.addTorque === 'function') supportBind.body.addTorque({ x: -ax[0] * torqueSigned, y: -ax[1] * torqueSigned, z: -ax[2] * torqueSigned }, true);
        }
      }
      const tau = [ax[0] * torqueSigned, ax[1] * torqueSigned, ax[2] * torqueSigned];
      fb.last = {
        t: this.simT,
        omega,
        torque: tau,
        torqueMagnitude: Math.abs(torqueSigned),
        tauCoulomb,
        frictionCoefficient: mu,
        normalForce: N,
        radius: R,
        inertia: I,
        clampedToZero,
        reverseDrive: false,
        idealization: 'coulomb-normal-force-torque-law/not-contact-patch-deformation',
      };
      bind.brakeLast = fb.last;
      rotorBind.brakeTorque = tau;
      rotorBind.brakeState = fb.last;
    }
  }

  _doubleRodLiveB(em) {
    const fax = em.fieldAxis;
    let foundMagnetic = false;
    for (const fb of this._fieldBinds) {
      const p = fb.entity?.params;
      if (!p || p.field !== 'magnetic') continue;
      foundMagnetic = true;
      if (p.enabled === false) continue;
      if (Array.isArray(p.vector) && p.vector.length === 3) {
        return (p.vector[0] || 0) * fax[0] + (p.vector[1] || 0) * fax[1] + (p.vector[2] || 0) * fax[2];
      }
    }
    return foundMagnetic ? 0 : em.magneticField;
  }

  _applyDoubleRodEM() {
    for (const bind of this._doubleRodEMBinds) {
      const em = bind.doubleRodEM;
      if (!em || em.attach.length !== 2) continue;
      const b1 = this.binds.get(em.attach[0]);
      const b2 = this.binds.get(em.attach[1]);
      if (!b1?.body || !b2?.body) continue;
      if (b1.entity?.physics?.body !== 'dynamic' || b2.entity?.physics?.body !== 'dynamic') continue;
      const ax = em.driveAxis;
      const B = this._doubleRodLiveB(em);
      const L = em.railLength;
      const R = em.resistance;
      const vel1 = b1.body.linvel();
      const vel2 = b2.body.linvel();
      const v1 = vel1.x * ax[0] + vel1.y * ax[1] + vel1.z * ax[2];
      const v2 = vel2.x * ax[0] + vel2.y * ax[1] + vel2.z * ax[2];
      const dv = v1 - v2;
      const emf = B * L * dv;
      const current = R > 1e-9 ? emf / R : 0;
      em.preStepCurrent = current;
      em.liveB = B;
      if (Math.abs(B) <= 1e-9 || R <= 1e-9) continue;

      const m1 = Math.max(1e-6, Number(b1.entity.physics?.mass) || b1.body.mass() || 1);
      const m2 = Math.max(1e-6, Number(b2.entity.physics?.mass) || b2.body.mass() || 1);
      const k = (B * B * L * L) / R;
      const mu = (m1 * m2) / (m1 + m2);
      const alpha = (k * FIXED_H) / mu;
      // 单步精确指数阻尼缩放因子：alpha << 1 时严格趋于 1，强磁场/小电阻下保持绝对数值稳定
      const dampScale = alpha > 1e-6 ? (1 - Math.exp(-alpha)) / alpha : 1;
      const f1Arr = Array.isArray(b1.entity.physics?.force) ? b1.entity.physics.force : [0, 0, 0];
      const f2Arr = Array.isArray(b2.entity.physics?.force) ? b2.entity.physics.force : [0, 0, 0];
      const F1 = (f1Arr[0] || 0) * ax[0] + (f1Arr[1] || 0) * ax[1] + (f1Arr[2] || 0) * ax[2];
      const F2 = (f2Arr[0] || 0) * ax[0] + (f2Arr[1] || 0) * ax[1] + (f2Arr[2] || 0) * ax[2];
      const fRel = mu * (F1 / m1 - F2 / m2);
      // 步内中点校正（保持半隐式欧拉对线性常系数 ODE 达到二阶精度）
      const faStep = k * dv * dampScale + fRel * (1 - dampScale);
      b1.body.addForce({ x: -ax[0] * faStep, y: -ax[1] * faStep, z: -ax[2] * faStep }, true);
      b2.body.addForce({ x: ax[0] * faStep, y: ax[1] * faStep, z: ax[2] * faStep }, true);
    }
  }

  _syncDoubleRodEMMeshes(recordSample = false) {
    for (const bind of this._doubleRodEMBinds) {
      const em = bind.doubleRodEM;
      if (!em || em.attach.length !== 2) continue;
      const b1 = this.binds.get(em.attach[0]);
      const b2 = this.binds.get(em.attach[1]);
      if (!b1?.body || !b2?.body) continue;
      const ax = em.driveAxis;
      const p1 = b1.body.translation();
      const p2 = b2.body.translation();
      const vel1 = b1.body.linvel();
      const vel2 = b2.body.linvel();
      const x1 = p1.x * ax[0] + p1.y * ax[1] + p1.z * ax[2];
      const x2 = p2.x * ax[0] + p2.y * ax[1] + p2.z * ax[2];
      const v1 = vel1.x * ax[0] + vel1.y * ax[1] + vel1.z * ax[2];
      const v2 = vel2.x * ax[0] + vel2.y * ax[1] + vel2.z * ax[2];
      const B = em.liveB !== undefined ? em.liveB : this._doubleRodLiveB(em);
      const L = em.railLength;
      const R = em.resistance;
      const emf = B * L * (v1 - v2);
      const current = R > 1e-9 ? emf / R : 0;
      const ampereForce = B * current * L;

      if (recordSample) {
        const iPre = em.preStepCurrent || 0;
        const pMid = 0.5 * (iPre * iPre + current * current) * R;
        em.jouleHeat += pMid * FIXED_H;
        const tNow = this.simT + FIXED_H;
        const sample = { t: tNow, x1, x2, v1, v2, emf, current, ampereForce, jouleHeat: em.jouleHeat, B };
        em.last = sample;
        bind.doubleRodEMLast = sample;
        const arr = this.doubleRodEMTrails.get(bind.entity.id);
        if (arr) {
          if (arr.length === 0) {
            const ix1 = em.initX1 != null ? em.initX1 : x1;
            const ix2 = em.initX2 != null ? em.initX2 : x2;
            arr.push({ t: 0, x1: ix1, x2: ix2, v1: em.initV1 || 0, v2: em.initV2 || 0, emf: 0, current: 0, ampereForce: 0, jouleHeat: 0, B });
          }
          arr.push(sample);
        }
      } else {
        em.jouleHeat = 0;
        em.preStepCurrent = 0;
        em.initX1 = x1; em.initX2 = x2; em.initV1 = v1; em.initV2 = v2;
        em.last = { t: 0, x1, x2, v1, v2, emf, current, ampereForce, jouleHeat: 0, B };
        bind.doubleRodEMLast = em.last;
        const arr = this.doubleRodEMTrails.get(bind.entity.id);
        if (arr) arr.length = 0;
      }

      if (!bind.mesh) continue;
      bind.mesh.position.set(0, 0, 0);
      bind.mesh.rotation.set(0, 0, 0);
      const yLoop = 0.5 * (p1.y + p2.y) + 0.035;
      const zHalf = L * 0.5;
      const xMin = Math.min(p1.x, p2.x);
      const xMax = Math.max(p1.x, p2.x);
      const spanX = Math.max(0.05, xMax - xMin);
      const xMid = 0.5 * (xMin + xMax);
      const iAbs = Math.abs(current);
      const glow = Math.min(1.6, 0.25 + iAbs * 0.55);
      const viz = bind.mesh.userData?.doubleRodEMViz;
      if (viz?.loopMat) viz.loopMat.emissiveIntensity = glow;
      if (viz?.arrowMat) viz.arrowMat.emissiveIntensity = Math.min(1.8, 0.3 + iAbs * 0.6);

      // 感应电流方向：B 沿 +y，v1 > v2（ab 在右向右拉开）时磁通量增大，俯视顺时针：
      // 杆 ab 沿 +z，前导轨(+z)向 -x，杆 cd 沿 -z，后导轨(-z)向 +x。
      const cSign = (B * (v1 - v2)) >= 0 ? 1 : -1;
      const showCurr = iAbs > 0.02;
      const f1Arr = Array.isArray(b1.entity.physics?.force) ? b1.entity.physics.force : [0, 0, 0];
      const extF1 = f1Arr[0] || 0;
      const forceScale = (f) => Math.min(1.35, Math.max(0.18, Math.abs(f) * 0.28));

      bind.mesh.traverse((o) => {
        const part = o.userData?.emPart;
        if (!part) return;
        if (part === 'loop-front') {
          o.position.set(xMid, yLoop, zHalf);
          o.scale.set(spanX, 1, 1);
        } else if (part === 'loop-back') {
          o.position.set(xMid, yLoop, -zHalf);
          o.scale.set(spanX, 1, 1);
        } else if (part === 'loop-rod1') {
          o.position.set(p1.x, yLoop + 0.01, 0);
          o.scale.set(0.024, 1, L / 0.022);
        } else if (part === 'loop-rod2') {
          o.position.set(p2.x, yLoop + 0.01, 0);
          o.scale.set(0.024, 1, L / 0.022);
        } else if (part === 'curr-front') {
          o.visible = showCurr;
          o.position.set(xMid, yLoop + 0.02, zHalf);
          o.rotation.set(0, 0, cSign > 0 ? Math.PI / 2 : -Math.PI / 2);
        } else if (part === 'curr-back') {
          o.visible = showCurr;
          o.position.set(xMid, yLoop + 0.02, -zHalf);
          o.rotation.set(0, 0, cSign > 0 ? -Math.PI / 2 : Math.PI / 2);
        } else if (part === 'curr-rod1') {
          o.visible = showCurr;
          o.position.set(p1.x, yLoop + 0.03, 0);
          o.rotation.set(cSign > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0);
        } else if (part === 'curr-rod2') {
          o.visible = showCurr;
          o.position.set(p2.x, yLoop + 0.03, 0);
          o.rotation.set(cSign > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0);
        } else if (part === 'ampere-rod1') {
          o.visible = Math.abs(ampereForce) > 0.02;
          o.position.set(p1.x, p1.y + 0.14, 0);
          o.rotation.set(0, ampereForce >= 0 ? Math.PI : 0, 0);
          o.scale.set(forceScale(ampereForce), 1, 1);
        } else if (part === 'ampere-rod2') {
          o.visible = Math.abs(ampereForce) > 0.02;
          o.position.set(p2.x, p2.y + 0.14, 0);
          o.rotation.set(0, ampereForce >= 0 ? 0 : Math.PI, 0);
          o.scale.set(forceScale(ampereForce), 1, 1);
        } else if (part === 'extforce-rod1') {
          o.visible = Math.abs(extF1) > 0.02;
          o.position.set(p1.x, p1.y + 0.24, 0);
          o.rotation.set(0, extF1 >= 0 ? 0 : Math.PI, 0);
          o.scale.set(forceScale(extF1), 1, 1);
        }
      });
    }
  }

  _syncFlywheelBrakeMeshes() {
    for (const bind of this._brakeBinds) {
      const fb = bind.flywheelBrake;
      if (!fb || !bind.mesh) continue;
      const rotor = this.binds.get(fb.attach[1]);
      if (!rotor?.mesh) continue;
      rotor.mesh.getWorldPosition(bind.mesh.position);
      bind.mesh.rotation.set(0, fb.contactAngle || 0, 0);
      const omega = fb.last ? fb.last.omega : 0;
      const sgn = omega >= 0 ? 1 : -1;
      bind.mesh.traverse((o) => {
        if (o.userData?.brakePart === 'friction-arrow') o.scale.z = sgn;
        if (o.userData?.brakePart === 'torque-arc') o.scale.y = sgn;
      });
    }
  }

  _syncTorsionSpringMeshes() {
    const tmp = new THREE.Vector3();
    for (const [, bind] of this.binds) {
      const ts = bind.torsionSpring;
      if (!ts || !bind.mesh) continue;
      const support = this.binds.get(ts.attach[0]);
      if (!support?.mesh) continue;
      support.mesh.getWorldPosition(bind.mesh.position);
      let coil = null, moving = null;
      bind.mesh.traverse((o) => {
        if (o.userData?.torsionPart === 'live-coil') coil = o;
        if (o.userData?.torsionPart === 'moving-end-marker') moving = o;
      });
      const theta = ts.last ? ts.last.theta : 0;
      if (moving) moving.rotation.y = theta;
      if (coil) {
        const attr = coil.geometry.getAttribute('position');
        const n = attr.count;
        const coils = bind.mesh.userData?.torsionSpringViz?.coils || 5;
        const rad = bind.mesh.userData?.torsionSpringViz?.radius || 0.18;
        const twist = (theta - ts.restAngle) * 0.72;
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1);
          const a = u * coils * Math.PI * 2 + twist * u;
          const rr = rad * (0.42 + 0.52 * u);
          tmp.set(Math.cos(a) * rr, 0.085 - u * 0.17, Math.sin(a) * rr);
          attr.setXYZ(i, tmp.x, tmp.y, tmp.z);
        }
        attr.needsUpdate = true;
        coil.geometry.computeBoundingSphere();
      }
    }
  }

  // ============ Batch-0 physics.loads（O-006 求解接入） ============
  // 每个固定步在 world.step 前调 evaluateLoads。集中力只经 addForce 作用于 COM，
  // 偏心效应只经显式 r×F 的 addTorque 计一次；自由 torque 不使用 point 放大/重复。
  _rigidLoadClock() {
    const n = Math.round(this.simT / FIXED_H);
    const grid = n * FIXED_H;
    // simT 是逐次 += 的浮点累加；吸附到固定步网格，保证 [start,end) 的 end 不因 1e-17 漂移多施一步。
    return Math.abs(this.simT - grid) <= FIXED_H * 1e-6 ? grid : this.simT;
  }

  _evaluateRigidLoadsForBind(b, simT) {
    const loads = b.iface && Array.isArray(b.iface.loads) ? b.iface.loads : [];
    const p = b.body.translation();
    const q = b.body.rotation();
    return evaluateLoads(loads, {
      simT,
      quaternion: [q.x, q.y, q.z, q.w],
      centerOfMass: [p.x, p.y, p.z],
    });
  }

  // 建体/重置后的 t=0 遥测也应读出将作用于第一步的载荷；步尾则按新的当前时刻重估，
  // 保证半开窗口 [start,end) 在 end 瞬间立即读出 torque=0。这里只更新账，不提前/额外施力。
  _previewRigidLoads(simT = 0) {
    for (const [, b] of this.binds) {
      if (!b.body || b.entity?.physics?.body !== 'dynamic' || !b.iface?.loads?.length || !b.rigid) continue;
      try { b.rigid.loadResult = this._evaluateRigidLoadsForBind(b, simT); }
      catch (err) { b.rigid.loadError = String(err && err.message ? err.message : err); }
    }
  }

  _applyRigidLoads() {
    const simT = this._rigidLoadClock();
    for (const [, b] of this.binds) {
      const loads = b.iface && Array.isArray(b.iface.loads) ? b.iface.loads : null;
      if (!loads || !loads.length || !b.body || b.entity?.physics?.body !== 'dynamic') continue;
      const rigid = b.rigid;
      if (rigid && rigid.loadError) continue;
      try {
        const result = this._evaluateRigidLoadsForBind(b, simT);
        if (rigid) rigid.loadResult = result;
        const f = result.force;
        if (Math.hypot(f[0], f[1], f[2]) > 0) {
          b.body.addForce({ x: f[0], y: f[1], z: f[2] }, true);
        }
        const tau = result.torqueCom;
        if (Math.hypot(tau[0], tau[1], tau[2]) > 0 && typeof b.body.addTorque === 'function') {
          b.body.addTorque({ x: tau[0], y: tau[1], z: tau[2] }, true);
        }
      } catch (err) {
        if (rigid) rigid.loadError = String(err && err.message ? err.message : err);
      }
    }
  }

  // ============ 液体浮力（U-LIQ） ============
  // 每步 world.step 前：对每个水槽重叠的动态体施
  //   浮力 Fb = ρ液·g·V排（向上，作用于质心——无力矩 V1，漂浮姿态理想化）
  //   形状阻力 Fq = −v·(½·ρ·A·|v|)（二次 form drag，三向都保留）
  //   浮沉辐射/粘性阻尼 Fh,y = −vy·ζ·2√(m·ρg·Awl)（仅液面穿过物体时的竖直 heave 模态）
  // stepOnce 统一先清本步力；水槽只叠加浮力和水阻，不抹掉外力或前一槽的结果。
  // gravityScale=0 的理想化悬浮体不受浮力（无重力也无浮力，能量账一致）。
  _applyBuoyancy() {
    const tanks = this._tanks;
    if (!tanks || !tanks.length) return;
    const gy = this._bindDocs ? this._bindDocs.gravity : -9.81;
    const g = Math.abs(gy);
    const box = new THREE.Box3();
    for(const [,b] of this.binds) if(b.body&&b.entity.physics.body==='dynamic'){
      b._vSub=0;
      if(b.entity.params?.buoyantCube)b._cubeFluid=null;
    }
    for (const tank of tanks) {
      const p = tank.entity.params;
      const pos = tank.mesh.position;
      const {min:wMin,max:wMax}=tankLiquidBounds(pos.toArray(),p);
      const rho = p.density ?? 1000;
      for (const [, b] of this.binds) {
        if (!b.body || b.entity.physics.body !== 'dynamic') continue;
        if (b.entity.physics.gravityScale === 0) continue;
        const e = b.entity;
        const c = b.mesh.position;
        let vSub = 0;
        let awl = 0;
        const center = [c.x, c.y, c.z];
        if (e.type === 'sphere') {
          const sc = Math.max(b.mesh.scale.x, b.mesh.scale.y, b.mesh.scale.z, 1e-6);
          const rWorld = e.params.radius * sc;
          vSub = submergedVolume('sphere', null, center, rWorld, wMin, wMax);
          awl = waterplaneArea('sphere', null, center, rWorld, wMin, wMax);
        } else {
          box.setFromObject(b.mesh);
          const bodyBox = { min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] };
          vSub = submergedVolume(e.type, bodyBox, center, 0, wMin, wMax);
          awl = waterplaneArea(e.type, bodyBox, center, 0, wMin, wMax);
        }
        if (!(vSub > 0)) continue;
        b._vSub += vSub;   // A3 sinkFloat 时机检测读（teaching 链）
        const v = b.body.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        const A = Math.max(1e-4, Math.pow(vSub, 2 / 3));
        // 高速段沿用二次形状阻力（Cd=1 的保守教学近似）；低速段若只有该项，|v|→0 时
        // 浮沉模态几乎无阻尼。线性竖直项按 heave 模态推导：K=ρgAwl、cCrit=2√(mK)、
        // c=ζcCrit。Awl 在物体全浸/离水时为 0，因此高密度体全浸下沉不被虚拟「临界阻尼」拖住；
        // 阻尼力恒正比于速度，v=0 时为零，不改变阿基米德静力平衡位置。
        const kForm = 0.5 * rho * A * speed;
        const cHeave = heaveDampingCoefficient({ rho, gravity: g, mass: b.body.mass(), waterplaneArea: awl });
        const fb = rho * g * vSub, dragY=-v.y*(kForm+cHeave);
        if(e.params?.buoyantCube){
          const reading=b._cubeFluid||={time:this.simT,sources:[],volume:0,buoyancy:0,dragY:0};
          reading.sources.push(tank.entity.id);
          reading.volume+=vSub;reading.buoyancy+=fb;reading.dragY+=dragY;
        }
        b.body.addForce({ x: -v.x * kForm, y: fb + dragY, z: -v.z * kForm }, true);
      }
    }
  }

  // 多球高弹性碰撞链（牛顿摆/碰撞链）：顺次对心冲量波传递。
  // Rapier 同步接触岛会把 3+ 预接触球动量弥散成整体同摆；这里对 e>=0.9、规模>=3 的接触连通球簇
  // 按牛顿对心弹性冲量公式逐对传递，在进入 world.step 前即完成分离，兼顾零漏帧与精确守恒。
  _propagateElasticChains() {
    const spheres = [];
    for (const [id, b] of this.binds) {
      const e = b.entity;
      if (!b.body || !e || e.type !== 'sphere' || !e.physics || e.physics.body !== 'dynamic') continue;
      const r0 = e.params && e.params.radius;
      if (!r0 || r0 <= 0) continue;
      const sc = b.mesh ? b.mesh.scale : { x: 1, y: 1, z: 1 };
      const p = b.body.translation();
      const v = b.body.linvel();
      spheres.push({
        id,
        bind: b,
        r: r0 * Math.min(sc.x, sc.y, sc.z),
        m: b.body.mass(),
        e: e.physics.restitution != null ? e.physics.restitution : 0,
        p: [p.x, p.y, p.z],
        v: [v.x, v.y, v.z],
        v0: [v.x, v.y, v.z],
      });
    }
    const n = spheres.length;
    if (n < 3) return;
    const adj = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const A = spheres[i], B = spheres[j];
        if (Math.min(A.e, B.e) < 0.9) continue;
        const dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1], dz = B.p[2] - A.p[2];
        const d = Math.hypot(dx, dy, dz);
        if (d > 1e-6 && d <= A.r + B.r + 0.004) {
          const ux = dx / d, uy = dy / d, uz = dz / d;
          adj[i].push({ j, ux, uy, uz });
          adj[j].push({ j: i, ux: -ux, uy: -uy, uz: -uz });
        }
      }
    }
    const visited = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (visited[s] || adj[s].length === 0) continue;
      const comp = [];
      const q = [s];
      visited[s] = 1;
      while (q.length) {
        const cur = q.shift();
        comp.push(cur);
        for (const ed of adj[cur]) {
          if (!visited[ed.j]) { visited[ed.j] = 1; q.push(ed.j); }
        }
      }
      if (comp.length < 3) continue;
      // 仅当簇内至少存在一对明显相向接近球（approach > 0.08 m/s）时激活冲击波传递
      let bestPair = null, bestApp = 0.08;
      for (const i of comp) {
        for (const ed of adj[i]) {
          if (i >= ed.j) continue;
          const A = spheres[i], B = spheres[ed.j];
          const app = (A.v[0] - B.v[0]) * ed.ux + (A.v[1] - B.v[1]) * ed.uy + (A.v[2] - B.v[2]) * ed.uz;
          if (app > bestApp) { bestApp = app; bestPair = [i, ed.j, ed.ux, ed.uy, ed.uz]; }
        }
      }
      if (!bestPair) continue;
      const pre = this.systemTotals();
      for (let pass = 0; pass < 16; pass++) {
        let moved = false;
        for (const i of comp) {
          for (const ed of adj[i]) {
            if (i >= ed.j) continue;
            const A = spheres[i], B = spheres[ed.j];
            const app = (A.v[0] - B.v[0]) * ed.ux + (A.v[1] - B.v[1]) * ed.uy + (A.v[2] - B.v[2]) * ed.uz;
            if (app <= 0.01) continue;
            const invMa = A.m > 0 ? 1 / A.m : 0;
            const invMb = B.m > 0 ? 1 / B.m : 0;
            if (invMa + invMb <= 0) continue;
            const eEff = Math.min(A.e, B.e);
            const jn = ((1 + eEff) * app) / (invMa + invMb);
            A.v[0] -= jn * invMa * ed.ux; A.v[1] -= jn * invMa * ed.uy; A.v[2] -= jn * invMa * ed.uz;
            B.v[0] += jn * invMb * ed.ux; B.v[1] += jn * invMb * ed.uy; B.v[2] += jn * invMb * ed.uz;
            moved = true;
          }
        }
        if (!moved) break;
      }
      let totalJ = 0;
      const preVels = {};
      const postVels = {};
      for (const idx of comp) {
        const sp = spheres[idx];
        sp.bind.body.setLinvel({ x: sp.v[0], y: sp.v[1], z: sp.v[2] }, true);
        const dv = Math.hypot(sp.v[0] - sp.v0[0], sp.v[1] - sp.v0[1], sp.v[2] - sp.v0[2]);
        totalJ += sp.m * dv;
        preVels[sp.id] = [...sp.v0];
        postVels[sp.id] = [...sp.v];
      }
      if (totalJ > 0.04) {
        const A = spheres[bestPair[0]], B = spheres[bestPair[1]];
        const pos = [(A.p[0] + B.p[0]) * 0.5, (A.p[1] + B.p[1]) * 0.5, (A.p[2] + B.p[2]) * 0.5];
        this.collisions.push({ t: this.simT, a: A.id, b: B.id, pairKind: 'dyn', rel: +bestApp.toFixed(4) });
        if (this.collisions.length > 200) this.collisions.shift();
        this.impactSounds.push({ t: this.simT, j: totalJ, a: A.id, b: B.id, pos, pairKind: 'dyn' });
        if (this.impactSounds.length > 160) this.impactSounds.shift();
        const post = this.systemTotals();
        this.collisionReports.push({ t: this.simT, pair: [A.id, B.id], pBefore: pre.p, keBefore: pre.ke, pAfter: post.p, keAfter: post.ke, postVels, preVels, pos });
        if (this.collisionReports.length > 50) this.collisionReports.shift();
      }
    }
  }

  // ============ collision-aware Boris/Rapier lockstep ============
  // 只在「显式 collision-enabled Boris 粒子」与「dynamic solid collider」同时存在时启用。
  // 这是统一物理路径而不是测试分支：fixed-only 场景无需切分 Rapier；一旦有动态靶，
  // 所有碰撞粒子都走同一微步交错实现。微步数由用户 substeps、Boris 曲率预算、
  // 动态靶角速度预算和既有的刚体高速 nSub 共同决定。
  _particleCollisionLockstepNeeded() {
    const hasParticle = !!(this._borisBinds || []).some((b) => b.particle && b.particle.collisionMode !== 'off'
      && b.particle.state !== 'hit' && b.particle.state !== 'absorbed');
    if (!hasParticle) return false;
    return !!(this._particleSolidColliders || []).some((entry) => {
      const body = entry.bind && entry.bind.body;
      return !!(body && typeof body.isDynamic === 'function' && body.isDynamic());
    });
  }

  _snapshotParticleColliderVelocities() {
    for (const entry of this._particleSolidColliders || []) {
      const body = entry.bind && entry.bind.body;
      const dyn = !!(body && typeof body.isDynamic === 'function' && body.isDynamic());
      if (!dyn) { entry.lockstepVelocity = null; continue; }
      const lv = body.linvel();
      if (!entry.lockstepVelocity) entry.lockstepVelocity = { x: 0, y: 0, z: 0 };
      entry.lockstepVelocity.x = lv.x; entry.lockstepVelocity.y = lv.y; entry.lockstepVelocity.z = lv.z;
    }
  }

  _particleCollisionLockstepCount(frameH, rigidNSub = 1) {
    let need = Math.max(1, Math.min(256, Math.ceil(rigidNSub || 1)));
    for (const b of this._borisBinds || []) {
      const p = b.particle;
      if (!p || p.collisionMode === 'off' || p.state === 'hit' || p.state === 'absorbed') continue;
      need = Math.max(need, Math.max(1, Math.min(256, Math.round(p.substeps || 8))));
      this._sampleEmFields(p.pos, this._emScratch, this.simT);
      const bm = Math.hypot(this._emScratch.B[0], this._emScratch.B[1], this._emScratch.B[2]);
      const omega = p.mass > 0 ? Math.abs(p.charge) * bm / p.mass : 0;
      if (omega > 1e-12) need = Math.max(need, Math.ceil(omega * frameH / 0.002));
    }
    for (const entry of this._particleSolidColliders || []) {
      const body = entry.bind && entry.bind.body;
      if (!body || typeof body.isDynamic !== 'function' || !body.isDynamic()) continue;
      const w = body.angvel();
      const wm = Math.hypot(w.x, w.y, w.z);
      if (wm > 1e-12) need = Math.max(need, Math.ceil(wm * frameH / 0.002));
    }
    const clamped = need > 256;
    return { count: Math.max(1, Math.min(256, need)), requested: need, clamped };
  }

  _applyParticleImpulseDelta(rec, sign) {
    if (!rec || rec.bodyType !== 'dynamic') return;
    const b = this.binds.get(rec.entityId);
    const body = b && b.body;
    if (!body || typeof body.isDynamic !== 'function' || !body.isDynamic()) return;
    const lv = body.linvel(), av = body.angvel();
    const dl = rec.impulseDeltaLin || [0, 0, 0], da = rec.impulseDeltaAng || [0, 0, 0];
    body.setLinvel({ x: lv.x + sign * dl[0], y: lv.y + sign * dl[1], z: lv.z + sign * dl[2] }, true);
    body.setAngvel({ x: av.x + sign * da[0], y: av.y + sign * da[1], z: av.z + sign * da[2] }, true);
  }

  _stepRapierDuration(dt, eventTime) {
    if (!(dt > 1e-11)) return;
    const prev = new Map();
    for (const [id, b] of this.binds) {
      if (!b.body || b.entity.physics.body !== 'dynamic') continue;
      const lv = b.body.linvel();
      prev.set(id, [lv.x, lv.y, lv.z]);
    }
    this.world.timestep = dt;
    if(this.elevatorScales?.length)this._placeNextElevatorScales(eventTime);
    this.world.step(this.eventQueue);
    if(this.elevatorScales?.length)this._sampleElevatorContact();
    this._drainCollisions(dt, prev, eventTime);
  }

  // Boris 微步内碰撞冲量先在求解时施加（后续同一微步碰撞看到正确速度），
  // 进入 Rapier 积分前按时间逆序精确撤回这些速度增量；随后分段 step 到每个事件时刻，
  // 只在事件后的剩余时间/后续微步中携带冲量后的速度。固定靶无刚体增量，天然无需分段。
  _stepRapierWithParticleImpulseTiming(sliceH, sliceT0, events) {
    const sliceT1 = sliceT0 + sliceH;
    const dynEvents = (events || []).filter((x) => x && x.bodyType === 'dynamic'
      && Number.isFinite(x.time) && (x.impulseDeltaLin || x.impulseDeltaAng));
    if (!dynEvents.length) {
      this._stepRapierDuration(sliceH, sliceT1);
      return;
    }
    for (let i = dynEvents.length - 1; i >= 0; i--) this._applyParticleImpulseDelta(dynEvents[i], -1);
    const sorted = [...dynEvents].sort((a, b) => a.time - b.time);
    const groups = [];
    for (const rec of sorted) {
      const t = Math.max(sliceT0, Math.min(sliceT1, rec.time));
      const last = groups[groups.length - 1];
      if (last && Math.abs(last.t - t) <= 1e-10) last.events.push(rec);
      else groups.push({ t, events: [rec] });
    }
    let cursor = sliceT0;
    for (const g of groups) {
      this._stepRapierDuration(g.t - cursor, g.t);
      for (const rec of g.events) this._applyParticleImpulseDelta(rec, +1);
      cursor = g.t;
    }
    this._stepRapierDuration(sliceT1 - cursor, sliceT1);
  }

  _stepParticleCollisionLockstep(frameH, rigidNSub) {
    const frameT = this.simT;
    const req = this._particleCollisionLockstepCount(frameH, rigidNSub);
    const n = req.count, sliceH = frameH / n;
    const oldTs = this.world.timestep;
    let collisionCount = 0, dynamicCollisionCount = 0;
    for (let i = 0; i < n; i++) {
      const sliceT0 = frameT + i * sliceH;
      this._snapshotParticleColliderVelocities();
      const pc0 = this.particleCollisions.length;
      this._borisStep(sliceH, { t0: sliceT0, single: true, accumulate: true, frameH });
      const events = this.particleCollisions.slice(pc0);
      for (const rec of events) rec.lockstepSlice = { index: i, start: sliceT0, end: sliceT0 + sliceH, sliceH, slices: n };
      collisionCount += events.length;
      dynamicCollisionCount += events.filter((x) => x.bodyType === 'dynamic').length;
      this._stepRapierWithParticleImpulseTiming(sliceH, sliceT0, events);
    }
    this.world.timestep = oldTs;
    this.particleLockstepLast = {
      frameH, slices: n, sliceH, requestedSlices: req.requested, clamped: req.clamped,
      collisions: collisionCount, dynamicCollisions: dynamicCollisionCount,
      model: 'Boris and Rapier alternate at common slice boundaries; dynamic impulses replayed at event times inside each slice',
    };
    if (req.clamped) {
      this.particleCollisionDiagnostics.push({ t: frameT, reason: 'lockstep-substep-clamped', requestedSlices: req.requested, slices: n,
        message: '碰撞 lockstep 微步数达到 256 上限；角速度/曲率残差按 sweepDiscretization 披露' });
    }
  }

  // ============ 步进 ============
  stepOnce() {
    if (!this.world) return;
    this._stepGrab();
    const nCol0 = this.collisions.length;
    const pre = this.systemTotals();          // 上一步末速度 = 本次碰撞前状态
    for (const [id, b] of this.binds) {
      if (!b.body || b.entity.physics.body !== 'dynamic') continue;
      const v = b.body.linvel();
      let pv = _prevVel.get(id);
      if (!pv) { pv = [0, 0, 0]; _prevVel.set(id, pv); }
      pv[0] = v.x; pv[1] = v.y; pv[2] = v.z;
      const p = b.body.translation();
      let pp = _prevPos.get(id);
      if (!pp) { pp = [0, 0, 0]; _prevPos.set(id, pp); }
      pp[0] = p.x; pp[1] = p.y; pp[2] = p.z;
      // 静息钳制（B2 用户实锤：静止球读数 v=0.06——接触求解微漂移永不停息）。
      // 连续 45 步(0.375s)速率 <0.06 且角速 <0.6 → 速度/角速归零。SHM 折返点低速窗口
      // ~3 步（T=1.4s/A=0.3 实算），安全裕度 ×15；教学演示无受影响口径。
      // RP-FIX（F6）：渗透 >2mm 的体不钳——嵌入弹出是位置偏置修正（linvel 读数≈0），
      // 钳制杀不死它，但实测深嵌球（z-devprobe：埋 10cm）会被 45 步计数冻结在地下，
      // 画面=永久半埋。有渗透就继续让求解器推，推出接触再进入正常钳制。
      const sp = Math.hypot(v.x, v.y, v.z);
      const wv = b.body.angvel();
      const wm = Math.hypot(wv.x, wv.y, wv.z);
      // 正在受显式外力/力矩驱动的刚体绝不触发静息钳制（否则刚起步 v/ω 很小会被每步清零锁死）。
      // 显式 inertia 是大学转动题的高精度通道：自由刚体无外力矩时 ω 应保持，
      // 不能把接触场景用的低速防抖钳制误用到它身上。
      const uF = typeof b.body.userForce === 'function' ? b.body.userForce() : null;
      const uT = typeof b.body.userTorque === 'function' ? b.body.userTorque() : null;
      const driven = !!((uF && Math.hypot(uF.x, uF.y, uF.z) > 0.05) || (uT && Math.hypot(uT.x, uT.y, uT.z) > 1e-6));
      const rigidPrecision = !!(b.iface && b.iface.inertia);
      if (!rigidPrecision && !driven && !b.noRestClamp && sp < 0.06 && wm < 0.6) {
        const cnt = (this._restCnt.get(id) || 0) + 1;
        if (cnt >= 45) {
          // 渗透探测每 15 步一次（结果缓存）——嵌入式恢复本来就要几十步，探测节流后
          // 近静止体的每步 WASM 接触遍历开销 ≈0（实测占步进成本 ~5%）
          if (cnt % 15 === 0 || b._restPen == null) b._restPen = this._penetrationOf(b);
          if (b._restPen > -0.002) {
            b.body.setLinvel({ x: 0, y: 0, z: 0 }, true); b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          } else {
            this._restCnt.set(id, 0);   // 还嵌着：不冻结，重数（求解器继续推出）
            continue;
          }
        }
        this._restCnt.set(id, cnt);
      } else {
        this._restCnt.set(id, 0);
        b._restPen = null;   // 重新运动后缓存作废（下次静息重测）
      }
    }
    this._gravStep(FIXED_H);                  // 天体（自积分）先行；Rapier 步内不含天体
    const particleLockstep = this._particleCollisionLockstepNeeded();
    if (!particleLockstep) this._borisStep(FIXED_H);   // fixed-only/off 场景保持原独立通道零开销
    this._gyroStep(FIXED_H);                  // R10/O-006：陀螺定点转动独立刚体通道（q/ω 唯一权威）
    this._resetTransientForces();             // 统一 transient force/torque 清理；各力源随后只叠加不覆盖
    this._applyExternalForces();              // 板块/牵引外加恒力（world.step 前施力）
    this._applyBuoyancy();                    // U-LIQ：入水物体 F=ρgV排+水阻（world.step 前施力）
    this._applyTorsionSprings();              // O-006：扭弹簧 τ=-κ(θ-θ0)，逐步按真实 revolute 角状态施力
    this._applyFlywheelBrakes();              // O-006：飞轮制动 τf=μNR，逐步读真实 solver ω 并静止 clamp（非接触块变形模型）
    this._applyDoubleRodEM();                 // 双杆电磁感应：每步读两杆真实速度，施加双向安培力 FA=BIL
    this._applyRigidLoads();                  // O-006：physics.loads force/torque（world.step 前施力）
    this._propagateElasticChains();           // 多球弹性链（牛顿摆/碰撞链）：顺次对心冲量传递，消除并发求解弥散
    this._capturePulleyPre();                 // massive-pulley 约束半隐式重积分所需的步前位姿真源
    // R6-037 隧道效应自愈：高速运动时按步位移细分步长，消除高速碰撞深穿模（普通低速保持 nSub=1）
    let nSub = 1;
    for (const [, bd] of this.binds) {
      const ent = bd.entity;
      if (!bd.body || !ent || !ent.physics || ent.physics.body !== 'dynamic' || !ent.params) continue;
      const sc = bd.mesh ? bd.mesh.scale : { x: 1, y: 1, z: 1 };
      let r = ent.params.radius != null ? ent.params.radius * Math.min(sc.x, sc.y, sc.z) : null;
      if (r == null && ent.params.sx != null) {
        r = Math.min(ent.params.sx * sc.x, (ent.params.sy ?? 9e9) * sc.y, (ent.params.sz ?? 9e9) * sc.z) / 2;
      }
      if (!r || r <= 0) continue;
      const lv = bd.body.linvel();
      const stepDisp = Math.hypot(lv.x, lv.y, lv.z) * FIXED_H;
      const maxDisp = stepDisp > 0.04 ? Math.min(0.02, 0.9 * 2 * r) : (0.9 * 2 * r);
      const need = Math.ceil(stepDisp / Math.max(maxDisp, 1e-4));
      if (need > nSub) nSub = Math.min(need, 10);
    }
    const scales=this.elevatorScales;
    if(scales?.length)for(const q of scales){q.impulse=0;q.startVy=q.scale.body.linvel().y;}
    if (particleLockstep) {
      // 含 dynamic 靶的碰撞粒子：Rapier 与 Boris 在同一批微步边界交错；
      // 粒子冲量按事件时间撤回/回播，绝不把 frame 首冲量伪装成连续时间碰撞。
      this._stepParticleCollisionLockstep(FIXED_H, nSub);
    } else if (nSub > 1) {
      const h0 = this.world.timestep;
      const subH = FIXED_H / nSub;
      this.world.timestep = subH;
      const subPrev = new Map();
      for (let i = 0; i < nSub; i++) {
        subPrev.clear();
        for (const [id, b] of this.binds) {
          if (!b.body || b.entity.physics.body !== 'dynamic') continue;
          const lv = b.body.linvel();
          subPrev.set(id, [lv.x, lv.y, lv.z]);
        }
        if(scales?.length)this._placeNextElevatorScales(this.simT+(i+1)*subH);
        this.world.step(this.eventQueue);
        if(scales?.length)this._sampleElevatorContact();
        this._drainCollisions(subH, subPrev);
      }
      this.world.timestep = h0;
    } else {
      if(scales?.length)this._placeNextElevatorScales(this.simT+FIXED_H);
      this.world.step(this.eventQueue);       // 事件队列必须传入 step 才会被填充
      if(scales?.length)this._sampleElevatorContact();
    }
    if(scales?.length)this._finishElevatorScales(this.simT+FIXED_H);
    // 里程（U-READ 真路程）：Σ|Δp| 标量累计，永不为负——路程/位移之辨是初中考点，
    // 「位置坐标」显示的是位移分量可负，读数区补路程口径
    for (const [id, b] of this.binds) {
      if (!b.body || b.entity.physics.body !== 'dynamic') continue;
      const pp = _prevPos.get(id);
      if (!pp) continue;
      const p = b.body.translation();
      const d = Math.hypot(p.x - pp[0], p.y - pp[1], p.z - pp[2]);
      if (d > 0) this._distAcc.set(id, (this._distAcc.get(id) || 0) + d);
    }
    for (const tb of this._trackBalls) this._constrainToPipe(tb);
    this._constrainAtwood();
    this._constrainSpinSlots();
    if (!particleLockstep && nSub === 1) this._drainCollisions(FIXED_H, _prevVel);
    if (this.collisions.length > nCol0) {
      const post = this.systemTotals();
      const postVels = {};
      for (const [id, b] of this.binds) {
        if (!b.body) continue;
        const v = b.body.linvel();
        postVels[id] = [v.x, v.y, v.z];
      }
      // 分体碰前速度（_prevVel 在本步 step 前刷新——恰好是碰撞前瞬时；AB-13：
      // 解释器理论值改用真实碰前速度，静止释放后才碰的场景不再拿文档初速算出 0/0）
      const preVels = {};
      for (const [id, b] of this.binds) {
        if (!b.body) continue;
        const pv = _prevVel.get(id);
        if (pv) preVels[id] = [pv[0], pv[1], pv[2]];
      }
      // 撞击冲量（声音/碰撞 juice 的强度源）：J = Σ m·|Δv|，碰前取 _prevVel（步前刷新=
      // 碰撞前瞬时）、碰后取当前 linvel。冲量口径对理想弹性碰撞照样响（ΔKE 口径会把
      // 无能量损耗的脆响漏成静音）；< 0.04 视为静默微接触不记。
      // RP-FIX（F8）：本步所有新事件逐个出声（落地闷响合法），不再只看最后一条。
      let dynEvt = null;
      for (let k = nCol0; k < this.collisions.length; k++) {
        const evt = this.collisions[k];
        const ca = evt.a && this.binds.get(evt.a), cb = evt.b && this.binds.get(evt.b);
        if (evt.pairKind === 'dyn' && !dynEvt) dynEvt = evt;
        if (!ca || !cb || !ca.mesh || !cb.mesh) continue;
        const pos = [(ca.mesh.position.x + cb.mesh.position.x) / 2, (ca.mesh.position.y + cb.mesh.position.y) / 2, (ca.mesh.position.z + cb.mesh.position.z) / 2];
        let J = 0;
        const va0 = _prevVel.get(evt.a), vb0 = _prevVel.get(evt.b);
        if (ca.body && va0) { const v = ca.body.linvel(); J += ca.body.mass() * Math.hypot(v.x - va0[0], v.y - va0[1], v.z - va0[2]); }
        if (cb.body && vb0) { const v = cb.body.linvel(); J += cb.body.mass() * Math.hypot(v.x - vb0[0], v.y - vb0[1], v.z - vb0[2]); }
        if (J > 0.04) {
          this.impactSounds.push({ t: this.simT, j: J, a: evt.a, b: evt.b, pos, pairKind: evt.pairKind });
          if (this.impactSounds.length > 160) this.impactSounds.shift();
        }
      }
      // 碰撞报告（RP-FIX F8）：只记 dyn-dyn 事件（两动态体相撞）——守恒量条「碰撞时刻」
      // 与解释器要的是物体间碰撞；出生落地/滚动接地事件不再顶掉真实碰撞的读数。
      // pair=[a,b] 供解释器精确配对（不再拿 postVels 启发式猜）。
      if (dynEvt) {
        const ca = this.binds.get(dynEvt.a), cb = this.binds.get(dynEvt.b);
        let pos = null;
        if (ca && ca.mesh && cb && cb.mesh) {
          pos = [(ca.mesh.position.x + cb.mesh.position.x) / 2, (ca.mesh.position.y + cb.mesh.position.y) / 2, (ca.mesh.position.z + cb.mesh.position.z) / 2];
        }
        this.collisionReports.push({ t: this.simT, pair: [dynEvt.a, dynEvt.b], pBefore: pre.p, keBefore: pre.ke, pAfter: post.p, keAfter: post.ke, postVels, preVels, pos });
        if (this.collisionReports.length > 50) this.collisionReports.shift();
      }
    }
    // 滚动阻力（教学模型）：滚阻矩 τ = μr·N·r 与转动惯量耦合（α = τ/I），
    // N = m·|g|·gs（贴地法向近似，斜面上 cosθ 自动减小）、纯滚动 v=ωr → 线减速 dv = α·r·h。
    // 实心球 I=0.4mr² → a_dec = μr·g/0.4（与 m、r 无关，形状因子决定）；仅对可滚几何生效
    for (const [id, b] of this.binds) {
      if (!b.body || b.entity.physics.body !== 'dynamic') continue;
      const mu = b.entity.params.rollResist;
      if (!mu) continue;
      const c = this._reg.getComponent(b.entity.type);
      if (!c || !c.inertiaY) continue;
      const r = b.entity.params.radius;
      if (!r || r <= 0) continue;
      const v = b.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp < 1e-3) continue;
      const m = b.body.mass();
      const gs = b.entity.physics.gravityScale != null ? b.entity.physics.gravityScale : 1;
      const gy = this._bindDocs ? this._bindDocs.gravity : -9.81;
      const I = c.inertiaY(b.entity.params, m);
      if (I <= 0) continue;
      const alpha = (mu * m * Math.abs(gy) * gs * r) / I;   // 角减速 α = μr·N·r / I
      const dv = alpha * r * FIXED_H;                        // 纯滚动线减速
      const k = Math.max(1 - dv / sp, 0);
      b.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
      this._rollLast = { mu, m, gy, gs, r, I, alpha, dv, sp, ts: this.world.timestep, steps: this._stepN || 0, simT: this.simT };
    }
    this._driveConveyors();
    // 接触合力 = m·(a − g·gravityScale)（速度差分反推；阻尼小量忽略，教学近似）
    const gy = this._bindDocs ? this._bindDocs.gravity : -9.81;
    for (const [id, b] of this.binds) {
      if (!b.body || b.entity.physics.body !== 'dynamic') continue;
      const pv = _prevVel.get(id);
      if (!pv) continue;
      const v = b.body.linvel();
      const m = b.body.mass();
      const gs = b.entity.physics.gravityScale != null ? b.entity.physics.gravityScale : 1;
      let av = this.accels.get(id);
      if (!av) { av = [0, 0, 0]; this.accels.set(id, av); }
      av[0] = (v.x - pv[0]) / FIXED_H; av[1] = (v.y - pv[1]) / FIXED_H; av[2] = (v.z - pv[2]) / FIXED_H;
      let cf = this.contactForces.get(id);
      if (!cf) { cf = [0, 0, 0]; this.contactForces.set(id, cf); }
      cf[0] = m * ((v.x - pv[0]) / FIXED_H - 0);
      cf[1] = m * ((v.y - pv[1]) / FIXED_H - gy * gs);
      cf[2] = m * ((v.z - pv[2]) / FIXED_H - 0);
    }
    // 接触法向（通用受力分解）：取第一个接触对的世界法向，定向为「对方表面指向本体」；
    // 对方实体 params.inMeasure === false（「参与测量」关闭）时不作为测量接触面
    this.contactNormals.clear();
    this.contactPairs.clear();
    if (this.wantContactNormals) {
      for (const [id, b] of this.binds) {
        if (!b.collider || b.entity.physics.body !== 'dynamic') continue;
        const found = { n: null };
        this.world.contactPairsWith(b.collider, (other) => {
          if (found.n) return;
          const oOwner = other && other.handle != null ? this._idOfCollider(other.handle) : null;
          if (oOwner) {
            const oe = this._bindDocs ? this._bindDocs.entities.find((x) => x.id === oOwner) : null;
            if (oe && oe.params && oe.params.inMeasure === false) return;
          }
          this.world.contactPair(b.collider, other, (mf) => {
            if (mf.numContacts() <= 0 || found.n) return;
            if (oOwner) this.contactPairs.add([id, oOwner].sort().join('|'));
            const n = mf.normal();
            const pT = b.body.translation();
            const ob = other.parent();
            const pO = ob ? ob.translation() : other.translation();
            const dx = pT.x - pO.x, dy = pT.y - pO.y, dz = pT.z - pO.z;
            let nx = n.x, ny = n.y, nz = n.z;
            if (nx * dx + ny * dy + nz * dz < 0) { nx = -nx; ny = -ny; nz = -nz; }
            const L = Math.hypot(nx, ny, nz) || 1;
            found.n = [nx / L, ny / L, nz / L];
          });
        });
        if (found.n) this.contactNormals.set(id, found.n);
      }
    }
    // 网格位姿是本子步积分后的末态；时间场箭头也必须用末态物理时刻，
    // 否则可视化总比粒子/场采样落后一个固定步（simT 在下方才递增）。
    this._syncMeshes(this.simT + FIXED_H);
    this._syncTorsionSpringMeshes();
    this._syncFlywheelBrakeMeshes();
    this._syncDoubleRodEMMeshes(true);
    this.simT += FIXED_H;
    this._previewRigidLoads(this._rigidLoadClock());   // 遥测瞬时口径：end 边界不再显示上一步残留扭矩
    this._stepN = (this._stepN || 0) + 1;
    if (this.trailsOn && this._stepN % 2 === 0) {
      for (const [id, b] of this.binds) {
        if (b.entity.physics.body !== 'dynamic') continue;
        if (b.entity.params && b.entity.params.recordTrail === false) continue;   // per-entity「记录轨迹」关闭
        if (Number.isFinite(b.entity.params?.throwPairAngle) && this.collisions.some(c=>c.landing?.id===id)) continue;
        let arr = this.trails.get(id);
        if (!arr) { arr = []; this.trails.set(id, arr); }
        if (arr.length >= 1800) arr.shift();
        const g = b.body ? null : this._gravMap.get(id);
        // 四元组 [x,y,z,speed]（FX-515：轨迹速度渐变着色的数据源）
        let p, sp;
        if (b.body) {
          p = b.body.translation();
          const v = b.body.linvel();
          sp = Math.hypot(v.x, v.y, v.z);
        } else if (b.gyro) {
          if (!b.gyroKin) b.gyroKin = gyroscopeKinematics(b.gyro);
          p = { x: b.gyroKin.comPos[0], y: b.gyroKin.comPos[1], z: b.gyroKin.comPos[2] };
          sp = b.gyroKin.speed;
        } else if (b.particle) {
          p = { x: b.particle.pos[0], y: b.particle.pos[1], z: b.particle.pos[2] };
          sp = Math.hypot(b.particle.vel[0], b.particle.vel[1], b.particle.vel[2]);
        } else if (g) {
          p = { x: g.pos[0], y: g.pos[1], z: g.pos[2] };
          sp = g.vel ? Math.hypot(g.vel[0], g.vel[1], g.vel[2]) : 0;
        } else continue;
        arr.push([p.x, p.y, p.z, sp]);
        let ts = this.trailTimes.get(id);
        if (!ts) { ts = []; this.trailTimes.set(id, ts); }
        if (ts.length >= 1800) ts.shift();
        ts.push(this.simT);
        if (b.body) {
          const q = b.body.rotation();
          const w = b.body.angvel();
          const rotz = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
          let rr = this.rotTrails.get(id);
          if (!rr) { rr = []; this.rotTrails.set(id, rr); }
          if (rr.length >= 1800) rr.shift();
          const tp = b.body.translation();
          const lv = b.body.linvel();
          // R10/turntableDrop：pos/linvel 是纯测量通道（接触滑移/偏心半径证据），绝不回写刚体。
          rr.push({ t: this.simT, rotz, wz: w.z, angvel: [w.x, w.y, w.z], quat: [q.x, q.y, q.z, q.w], pos: [tp.x, tp.y, tp.z], linvel: [lv.x, lv.y, lv.z] });
        } else if (b.gyro) {
          const k = b.gyroKin || gyroscopeKinematics(b.gyro);
          let rr = this.rotTrails.get(id);
          if (!rr) { rr = []; this.rotTrails.set(id, rr); }
          if (rr.length >= 1800) rr.shift();
          rr.push({
            t: this.simT,
            rotz: Math.atan2(k.axisWorld[2], k.axisWorld[0]),   // 水平进动方位角（非三维姿态唯一欧拉角）
            wz: k.omegaWorld[2],
            angvel: [...k.omegaWorld],
            quat: [...k.q],
            axisWorld: [...k.axisWorld],
            spinRate: k.spinRate,
            spinPhase: k.spinPhase,
            angularMomentum: [...k.angularMomentumWorld],
            angularMomentumMagnitude: k.angularMomentumMagnitude,
            torque: [...k.torqueWorld],
            torqueMagnitude: k.torqueMagnitude,
            energy: k.energy,
          });
        }
      }
    }
    if (this.emInstrumentation) {
      const r = this.emInstrumentation;
      if (r.n++ % r.every === 0) {
        const bb = this.binds.get(r.id);
        const p = bb && bb.particle;
        if (p) {
          if (r.points.length >= r.cap) r.points.splice(0, Math.min(240, r.points.length));   // 仪表是常驻滑窗，不能像一次性 recording 一样 40s 后冻结
          // HUD 仪表采样与解释 recording 使用同一 Boris particle 真源和 60Hz 固定步采样；
          // 它只读 pos/vel/workElectric，绝不反推理论轨迹或回写动力学。
          r.points.push({
            t: this.simT,
            pos: [...p.pos],
            vel: [...p.vel],
            speed: Math.hypot(p.vel[0], p.vel[1], p.vel[2]),
            workElectric: p.workElectric,
          });
        }
      }
    }
    if (this.recording) {
      const r = this.recording;
      if(r.projectileLanding&&!r.projectileLanding.hit)this._sampleProjectileLanding(r.projectileLanding);
      if (r.n++ % r.every === 0 && r.points.length < r.cap) {
        const t = this.telemetry(r.id);
        if (t) {
          const bb = this.binds.get(r.id);
          let rotz = 0;
          if (bb && bb.body) {
            const q = bb.body.rotation();
            rotz = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));   // 欧拉 z
          }
          const row = { t: this.simT, pos: t.pos, speed: t.speed, vel: t.vel, rotz };
          if (bb && bb.particle) {
            // 解释器能量账与轨迹同一采样真源；不是事后由理论速度重放推出来的装饰量。
            row.workElectric = bb.particle.workElectric;
            row.electricPower = bb.particle.lastElectricPower;
            row.keTrans = t.keTrans;
          }
          r.points.push(row);
        }
      }
    }
    if (this.recFrames && this._stepN % 3 === 0) {
      const states = [];
      for (const [id, b] of this.binds) {
        let row = null;
        if (b.body) {
          const p = b.body.translation(), q = b.body.rotation();
          row = [id, p.x, p.y, p.z, q.x, q.y, q.z, q.w];
        } else if (b.particle) {
          // Boris 独立通道也进入快照流（同一 particle.pos 真源）；adapter/integration
          // 在第 9 列 iface 快照中显式可读，回放索引 1..8 的既有格式不变。
          const q = b.mesh.quaternion;
          row = [id, b.particle.pos[0], b.particle.pos[1], b.particle.pos[2], q.x, q.y, q.z, q.w];
        } else if (b.interfaceOnly) {
          const q = b.mesh.quaternion;
          row = [id, b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, q.x, q.y, q.z, q.w];
        }
        if (!row) continue;
        if (hasPhysicsInterfaceData(b.iface)) row.push(b.iface);
        states.push(row);
      }
      this.frames.push({ t: this.simT, states });
      if (this.frames.length >= 1200) this.recFrames = false;   // ~30s 上限
    }
  }

  // ============ 回放（应用录制帧到网格，演化暂停） ============
  applyFrame(fi) {
    const f = this.frames[fi];
    if (!f) return false;
    for (const s of f.states) {
      const b = this.binds.get(s[0]);
      if (b && b.mesh) {
        b.mesh.position.set(s[1], s[2], s[3]);
        b.mesh.quaternion.set(s[4], s[5], s[6], s[7]);
      }
    }
    this.simT = f.t;
    this._syncLinks(true);
    this._syncSensors();
    return true;
  }

  advance(dt, maxSteps = MAX_STEPS_PER_FRAME, stopAfterStep = null) {
    this.acc += dt;
    let n = 0;
    while (this.acc >= FIXED_H && n < maxSteps) {
      this.stepOnce();
      this.acc -= FIXED_H;
      n++;
      // 放映在事件所在步定格，继续时不追赶暂停帧的剩余时间。
      if (stopAfterStep?.()) { this.acc = 0; break; }
    }
    if (this.acc > FIXED_H * maxSteps) {
      this.dropped += this.acc;
      this.acc = 0;                // 背压：丢弃积压而不是无限追赶
    }
  }

  _pairContactState(ea, eb) {
    let minD = Infinity;
    let normal = null;
    if (!ea?.collider || !eb?.collider || !this.world) return { minD, normal };
    try {
      this.world.contactPair(ea.collider, eb.collider, (mf) => {
        const n = mf.numContacts();
        for (let i = 0; i < n; i++) {
          const d = mf.contactDist ? mf.contactDist(i) : 0;
          if (d < minD) minD = d;
        }
        if (n > 0 && mf.normal) {
          const nm = mf.normal();
          if (nm) normal = [nm.x, nm.y, nm.z];
        }
      });
    } catch { /* ignore */ }
    return { minD, normal };
  }

  _pairCompressiveImpulse(ea, eb, prevVelMap, normalHint) {
    const pA = ea?.body ? ea.body.translation() : ea?.mesh?.position;
    const pB = eb?.body ? eb.body.translation() : eb?.mesh?.position;
    let dx = (pB?.x || 0) - (pA?.x || 0);
    let dy = (pB?.y || 0) - (pA?.y || 0);
    let dz = (pB?.z || 0) - (pA?.z || 0);
    const L = Math.hypot(dx, dy, dz) || 1;
    let ux = dx / L, uy = dy / L, uz = dz / L;
    if (normalHint) {
      const nl = Math.hypot(normalHint[0], normalHint[1], normalHint[2]) || 1;
      let nx = normalHint[0] / nl, ny = normalHint[1] / nl, nz = normalHint[2] / nl;
      if (nx * ux + ny * uy + nz * uz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      ux = nx; uy = ny; uz = nz;
    }
    const idA = ea?.entity?.id, idB = eb?.entity?.id;
    const dynA = !!(ea?.body && ea.entity.physics.body === 'dynamic');
    const dynB = !!(eb?.body && eb.entity.physics.body === 'dynamic');
    const pvA = dynA ? (prevVelMap.get(idA) || [0, 0, 0]) : [0, 0, 0];
    const pvB = dynB ? (prevVelMap.get(idB) || [0, 0, 0]) : [0, 0, 0];
    const cvA = dynA ? ea.body.linvel() : { x: 0, y: 0, z: 0 };
    const cvB = dynB ? eb.body.linvel() : { x: 0, y: 0, z: 0 };
    const app0 = (pvA[0] - pvB[0]) * ux + (pvA[1] - pvB[1]) * uy + (pvA[2] - pvB[2]) * uz;
    const app1 = (cvA.x - cvB.x) * ux + (cvA.y - cvB.y) * uy + (cvA.z - cvB.z) * uz;
    return app0 - app1;
  }

  _latchFirstImpulse(t) {
    const state=this.contactLatch;
    if(!state||state.joint||state.failed)return;
    const [a,b]=state.pair;
    let impulse=0;
    this.world.contactPair(a.collider,b.collider,m=>{
      for(let i=0;i<m.numContacts();i++) impulse+=Math.max(0,m.contactImpulse(i));
    });
    if(!(impulse>0))return; // broad-phase proximity/event without a solver impulse cannot bind.
    const p=a.body.translation(),q=b.body.translation(),d=state.sign*(q.x-p.x);
    const radiusSum=Number(a.collider.radius())+Number(b.collider.radius());
    // This is a unilateral contact projection, never an air-gap closure.
    // The native normal impulse is already solved. Apply the minimum
    // mass-weighted position correction to the two real bodies, preserving
    // their center of mass, linear momentum, and kinetic energy at this event.
    if(!(d>0&&Number.isFinite(radiusSum)&&d<=radiusSum)||p.y!==q.y||p.z!==q.z)return;
    try{
      const penetration=radiusSum-d;
      const mA=a.body.mass(),mB=b.body.mass(),total=mA+mB;
      if(!(mA>0&&mB>0&&Number.isFinite(total)))return;
      const xa=p.x-state.sign*penetration*mB/total;
      const xb=q.x+state.sign*penetration*mA/total;
      const roundedA=Math.fround(xa),roundedB=Math.fround(xb);
      // Rapier stores f32. If independent rounding reintroduces a tiny
      // overlap, round the left/right endpoints one representable step outward.
      const f32Ulp=x=>2**(Math.floor(Math.log2(Math.max(Math.abs(x),2**-126)))-23);
      const short=state.sign*(roundedB-roundedA)<radiusSum;
      const fa=short?Math.fround(roundedA-state.sign*f32Ulp(roundedA)):roundedA;
      const fb=short?Math.fround(roundedB+state.sign*f32Ulp(roundedB)):roundedB;
      if(fa!==p.x)a.body.setTranslation({...p,x:fa},true);
      if(fb!==q.x)b.body.setTranslation({...q,x:fb},true);
      const x={x:(fb-fa)/2,y:0,z:0};
      const A=new THREE.Quaternion().copy(a.body.rotation()),B=new THREE.Quaternion().copy(b.body.rotation());
      const pa=new THREE.Vector3(x.x,x.y,x.z).applyQuaternion(A.clone().invert());
      const pb=new THREE.Vector3(-x.x,-x.y,-x.z).applyQuaternion(B.clone().invert());
      const data=this.RAPIER.JointData.fixed(pa,A.invert(),pb,B.invert());
      state.joint=this.world.createImpulseJoint(data,a.body,b.body,true);
      state.joint.setContactsEnabled(false);
      state.receipt={t,ids:[a.entity.id,b.entity.id],normalImpulse:impulse,distance:Math.abs(fb-fa),radiusSum,penetration,comShift:(mA*(fa-p.x)+mB*(fb-q.x))/total};
    }catch(e){
      state.failed=true;
      this.jointFailures.push({type:'contactLatch',target:b.entity.id,error:String(e?.message??e)});
    }
  }

  _drainCollisions(stepH = FIXED_H, prevVelMap = _prevVel, eventTime = null) {
    this._latchFirstImpulse(eventTime ?? this.simT);
    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      const a = this._idOfCollider(h1), b = this._idOfCollider(h2);
      if (!a && !b) return;
      const key = (a || '') <= (b || '') ? `${a || ''}§${b || ''}` : `${b || ''}§${a || ''}`;
      if (started) {
        const ea = a ? this.binds.get(a) : null, eb = b ? this.binds.get(b) : null;
        let rel = 0;
        const va = a ? prevVelMap.get(a) : null, vb = b ? prevVelMap.get(b) : null;
        if (va && vb && ea?.body && eb?.body) {
          const ba = ea.body.translation(), bb = eb.body.translation();
          const nx = bb.x - ba.x, ny = bb.y - ba.y, nz = bb.z - ba.z;
          const L = Math.hypot(nx, ny, nz) || 1;
          rel = Math.abs(((va[0] - vb[0]) * nx + (va[1] - vb[1]) * ny + (va[2] - vb[2]) * nz) / L);
        }
        this._pendingContacts.set(key, { a, b, rel, closed: false });
      } else {
        const pend = this._pendingContacts.get(key);
        if (pend) pend.closed = true;
      }
    });
    for (const [key, pend] of this._pendingContacts) {
      const { a, b, rel, closed } = pend;
      const ea = a ? this.binds.get(a) : null, eb = b ? this.binds.get(b) : null;
      const { minD, normal } = this._pairContactState(ea, eb);
      const compImp = this._pairCompressiveImpulse(ea, eb, prevVelMap, normal);
      // 仅在实际贴近/穿透（<=2mm）或本步内发生了正向法向碰撞冲量时才上报，跳过推测接触空气隙
      const isActualContact = minD <= 0.002 || compImp > 0.02;
      if (isActualContact) {
        const dynA = !!(ea && ea.entity.physics.body === 'dynamic');
        const dynB = !!(eb && eb.entity.physics.body === 'dynamic');
        const outRel = Math.max(rel, compImp > 0.02 ? compImp : 0);
        const event = { t: eventTime != null ? eventTime : this.simT, a, b, pairKind: dynA && dynB ? 'dyn' : 'env', rel: +outRel.toFixed(4) };
        // Only tag a real, descending sphere-to-horizontal-floor contact for this lesson.
        const ball = Number.isFinite(ea?.entity.params?.throwPairAngle) ? ea : Number.isFinite(eb?.entity.params?.throwPairAngle) ? eb : null;
        const floor = ball===ea ? eb : ea;
        if(ball?.body && floor?.entity.type==='ground' && floor.entity.physics.body==='fixed' &&
           event.t>.08 && (prevVelMap.get(ball.entity.id)?.[1]??0)<-.1 &&
           !this.collisions.some(c=>c.landing?.id===ball.entity.id)){
          const p=ball.body.translation();
          event.landing={id:ball.entity.id,point:[p.x,p.y,p.z]};
        }
        this.collisions.push(event);
        if (this.collisions.length > 200) this.collisions.shift();
        this._pendingContacts.delete(key);
      } else if (closed) {
        this._pendingContacts.delete(key);
      }
    }
  }

  _idOfCollider(handle) {
    return this._colOwner.get(handle) ?? null;
  }

  // RP-FIX（F6）：最差接触渗透深度（负值=嵌入米数）。无接触/无 API 返回 0。
  // 只在静息钳制候选上调用（近静止体，每步最多几只——非热路径）。
  _penetrationOf(b) {
    if (!b.collider || !this.world) return 0;
    let worst = 0;
    try {
      this.world.contactPairsWith(b.collider, (other) => {
        this.world.contactPair(b.collider, other, (mf) => {
          const n = mf.numContacts();
          for (let i = 0; i < n; i++) {
            const d = mf.contactDist ? mf.contactDist(i) : 0;
            if (d < worst) worst = d;
          }
        });
      });
    } catch { /* 接触流形 API 不可用：按无渗透处理（保守=维持旧钳制行为） */ }
    return worst;
  }

  // ============ 传送带驱动（RUN-2）：带对物的切向作用 = 动摩擦 a=μg 朝带速 ============
  // 「轻放上去先滑动后共速」的教科书模型：步内速度增量 dv = sign(带速-vx)·min(|差|, μg·dt)。
  // 带面 Rapier 摩擦已归零（registry Min 合成规则），切向物理完全在此接管——共速后不再受力
  // （静态陈列随带走），只认顶面接触（法向竖直分量占优；侧碰不驱动）。带停纹停。
  _driveConveyors() {
    const gy = this._bindDocs ? this._bindDocs.gravity : -9.81;
    for (const [, belt] of this.binds) {
      const be = belt.entity;
      if (be.type !== 'conveyor' || !belt.collider) continue;
      const vB = be.params.speed || 0;
      const scroll = belt.mesh && belt.mesh.userData && belt.mesh.userData.beltScroll;
      if (scroll && vB) scroll.tex.offset.x -= vB * FIXED_H * scroll.unitPerMeter;
      if (!vB) continue;
      const mu = be.physics.friction ?? 0.2;
      if (mu <= 0) continue;
      this.world.contactPairsWith(belt.collider, (other) => {
        const oid = other && other.handle != null ? this._idOfCollider(other.handle) : null;
        if (!oid) return;
        const ob = this.binds.get(oid);
        if (!ob || !ob.body || ob.entity.physics.body !== 'dynamic') return;
        let up = false;
        this.world.contactPair(belt.collider, other, (mf) => {
          if (mf.numContacts() <= 0 || up) return;
          const n = mf.normal();
          up = Math.abs(n.y) > 0.5;   // 顶面接触（法向竖直占优；法向符号随流翻转不定，取绝对值）
        });
        if (!up) return;
        const v = ob.body.linvel();
        const rel = vB - v.x;
        if (Math.abs(rel) < 1e-6) return;
        const gs = ob.entity.physics.gravityScale != null ? ob.entity.physics.gravityScale : 1;
        const dvMax = mu * Math.abs(gy) * gs * FIXED_H;   // a = μ·N/m = μg·gs
        const dv = Math.sign(rel) * Math.min(Math.abs(rel), dvMax);
        ob.body.setLinvel({ x: v.x + dv, y: v.y, z: v.z }, true);
      });
    }
  }

  // ============ 传感器读数（速度/计时/力）：读数存 runtime 不进文档 ============
  _syncPressureProbes(){
    for(const b of this._pressureProbeBinds??[]){
      if(this.binds.get(b.entity.id)!==b)continue;
      const g=-this.doc?.gravity, position=b.mesh.position.toArray(), matches=[];
      for(const t of this._tanks){
        const owner=b.entity.params?.pressureTankId;
        if(owner&&owner!==t.entity.id)continue;
        if(t.entity.transform.rot?.some(x=>x!==0)||t.mesh.scale.toArray().some(x=>x!==1))continue;
        const p=t.entity.params,bounds=tankLiquidBounds(t.mesh.position.toArray(),p);
        const stat=hydrostaticSample(position,bounds,p.density,g,p.surfacePressure);
        if(stat)matches.push({...stat,tankId:t.entity.id,surface:bounds.max[1]});
      }
      this.sensorReadings.set(b.entity.id,matches.length===1?
        {kind:'hydrostatic',status:'wet',...matches[0]}:
        {kind:'hydrostatic',status:matches.length?'ambiguous':'outside',depth:null,gaugePa:null,absolutePa:null});
    }
  }

  _sampleGateBeam(gate,target,r,time) {
    const b=r.beam??(r.beam={state:'ready',count:0,last:null});
    const col=target?.collider;
    const validShape=gate.beamAxisAligned&&target?.entity?.type==='box'&&
      !target.entity.params?.noCollide&&target.entity.visible!==false&&
      target.body.numColliders()===1&&col?.shapeType()===this.RAPIER.ShapeType.Cuboid;
    const rot=validShape?col.rotation():null;
    const h=rot&&Math.hypot(rot.x,rot.y,rot.z)<1e-5 ? col.halfExtents():null;
    if(!h||![h.x,h.y,h.z].every(x=>Number.isFinite(x)&&x>0)){
      b.state='unsupported';b._prev=null;b._entry=null;b._initial=false;return;
    }
    const at=col.translation(), p=[0,0,0];
    mulMat4Point(gate.inv,at.x,at.y,at.z,p);
    p[1]-=gate.beamY;
    const edge=[h.x,h.y,h.z+gate.size[1]], inside=beamContains(p,edge);
    const prev=b._prev;
    if(!prev){
      b._initial=inside;
    } else if(time>prev.time){
      const interval=clipIdealBeamPath(prev.p,p,edge);
      if(interval){
        const [u,v]=interval, atTime=k=>prev.time+k*(time-prev.time);
        const atX=k=>prev.p[0]+k*(p[0]-prev.p[0]);
        if(!b._initial&&!b._entry)b._entry={at:atTime(u),face:opticalFace(atX(u),edge[0])};
        if(!inside&&b._entry){
          const end=atTime(v),begin=b._entry.at, exit=opticalFace(atX(v),edge[0]);
          if(end-begin>BEAM_EPS){
            const face=b._entry.face;
            b.count++;
            b.last={startT:begin,endT:end,durationS:end-begin,
              kind:face&&exit?(face!==exit?'through':'return'):'side',direction:face&&exit===-face?exit:0};
          }
        }
      }
      if(!inside){b._initial=false;b._entry=null;}
    }
    b._prev={time,p};b.state=inside?(b._initial?'initial':'blocked'):'ready';
  }

  _samplePhotogates(time) {
    for(const gate of this._photogates){
      const e=gate.e;
      if(e.attach?.length!==1)continue;
      const target=this.binds.get(e.attach[0]);
      if(!target?.body||target.entity.physics.body!=='dynamic')continue;
      const p=target.body.translation();
      mulMat4Point(gate.inv,p.x,p.y,p.z,_photoLocal);
      const [x,y,z]=_photoLocal;
      const side=Math.abs(x)<=1e-8?0:Math.sign(x);
      let r=this.sensorReadings.get(e.id);
      if(!r){
        r={kind:'photogate',count:0,crossedT:null,lastCrossedT:null,direction:null,lastDirection:null};
        this.sensorReadings.set(e.id,r);
      }
      if(r._at!=null&&time<=r._at)continue;
      if(Number.isFinite(gate.beamY))this._sampleGateBeam(gate,target,r,time);
      // Only exit into the opposite half-space. An endpoint on the plane is
      // not a pass until it exits on the other side; return to the same side is a touch.
      if(side&&r._side&&side!==r._side){
        const u=Math.max(0,Math.min(1,r._x/(r._x-x)));
        const hy=r._y+(y-r._y)*u, hz=r._z+(z-r._z)*u;
        if(Math.abs(hy)<=gate.size[0]+1e-8&&Math.abs(hz)<=gate.size[1]+1e-8){
          const t=r._at+(time-r._at)*u;
          if(r.count===0){r.crossedT=t;r.direction=side;}
          r.count++;r.lastCrossedT=t;r.lastDirection=side;
        }
      }
      if(side)r._side=side;
      r._at=time;r._x=x;r._y=y;r._z=z;r.simT=time;
    }
  }

  _syncSensors() {
    this._syncPressureProbes();
    for (const b of this.binds.values()) {
      const e = b.entity;
      if (e.type !== 'speedSensor' && e.type !== 'forceSensor') continue;
      if (!Array.isArray(e.attach) || e.attach.length !== 1) continue;
      const t = this.binds.get(e.attach[0]);
      if (!t || !t.body) continue;
      const v = t.body.linvel();
      const p = t.body.translation();
      let rec = this.sensorReadings.get(e.id);
      if (!rec) { rec = {}; this.sensorReadings.set(e.id, rec); }
      if (e.type === 'speedSensor') {
        rec.speed = Math.hypot(v.x, v.y, v.z);
        rec.vx = v.x; rec.vy = v.y; rec.vz = v.z;
        rec.targetPos = [p.x, p.y, p.z];
        rec.simT = this.simT;
      } else if (e.type === 'forceSensor') {
        // 接触合力取本步受力差分结果（step 内 contactForces 先于 _syncMeshes 更新），
        // 补回被差分误计入的线阻尼力 F_d = −m·d·v（阻尼非接触力）：
        // 静止 v=0 读数不变；自由飞行修正后精确归 0（失重演示）
        const f0 = this.contactForces.get(e.attach[0]);
        if (f0) {
          const m = t.body.mass();
          const d = t.entity.physics.linDamping || 0;
          const f = [f0[0] + m * d * v.x, f0[1] + m * d * v.y, f0[2] + m * d * v.z];
          rec.f = f; rec.fmag = Math.hypot(f[0], f[1], f[2]); rec.fy = f[1];
        }
        rec.simT = this.simT;
      }
    }
  }

  // ============ 链接渲染（RP-FIX F7）：端点贴被连体表面，不再锚在体心 ============
  // 链接渲染（端点贴表面）：从实体中心沿连线方向 dir 的精确射线-包围体表面交距（含旋转与非均匀缩放）
  _supportAlong(bind, dir) {
    const e = bind.entity;
    const p = e.params || {};
    const sc = bind.mesh ? bind.mesh.scale : { x: 1, y: 1, z: 1 };
    const kx = Math.max(Math.abs(sc.x || 1), 1e-6);
    const ky = Math.max(Math.abs(sc.y || 1), 1e-6);
    const kz = Math.max(Math.abs(sc.z || 1), 1e-6);
    if (bind.mesh) {
      _sqInv.copy(bind.mesh.quaternion).invert();
      _ax.copy(dir).applyQuaternion(_sqInv).normalize();
    } else {
      _ax.copy(dir).normalize();
    }
    if (e.type === 'sphere' || e.type === 'celestial') {
      const r = p.radius ?? 0.15;
      const denom = Math.hypot(_ax.x / kx, _ax.y / ky, _ax.z / kz);
      return denom > 1e-8 ? r / denom : r;
    }
    if (p.sx != null && p.sy != null && p.sz != null) {
      const hx = (p.sx / 2) * kx, hy = (p.sy / 2) * ky, hz = (p.sz / 2) * kz;
      const tx = Math.abs(_ax.x) > 1e-8 ? hx / Math.abs(_ax.x) : Infinity;
      const ty = Math.abs(_ax.y) > 1e-8 ? hy / Math.abs(_ax.y) : Infinity;
      const tz = Math.abs(_ax.z) > 1e-8 ? hz / Math.abs(_ax.z) : Infinity;
      return Math.min(tx, ty, tz);
    }
    if (e.type === 'cylinder') {
      const rx = (p.radius ?? 0.12) * kx;
      const rz = (p.radius ?? 0.12) * kz;
      const hy = ((p.height ?? 0.3) / 2) * ky;
      const radTerm = Math.hypot(_ax.x / rx, _ax.z / rz);
      const tSide = radTerm > 1e-8 ? 1 / radTerm : Infinity;
      const tCap = Math.abs(_ax.y) > 1e-8 ? hy / Math.abs(_ax.y) : Infinity;
      return Math.min(tSide, tCap);
    }
    return 0;   // 未知几何：锚回质心
  }

  _linkAnchorOffset(bind, dir, len) {
    return Math.min(this._supportAlong(bind, dir), len * 0.45);
  }

  // Deliberately limited to the existing solid, level, one-cart teaching rig.
  // This is the same unilateral force law, with a real fixed endpoint.
  fixedEndSpringSetup(e) {
    if(e?.type!=='spring'||e.attach?.length!==2||e.params.damping!==0)return null;
    const pair=e.attach.map(id=>this.binds.get(id)), fixed=pair.find(b=>b?.body?.isFixed()), cart=pair.find(b=>b?.body?.isDynamic());
    const cuboid=b=>b?.entity.type==='box'&&!b.entity.params?.noCollide&&
      b.collider?.shapeType()===this.RAPIER.ShapeType.Cuboid;
    if(!cuboid(fixed)||!cuboid(cart)||fixed.entity.joints?.length||cart.entity.joints?.length)return null;
    const aligned=b=>b.entity.transform.rot.every(v=>Math.abs(v)<=1e-8);
    if(!aligned(fixed)||!aligned(cart))return null;
    const p=fixed.entity.transform.pos,q=cart.entity.transform.pos,dx=q[0]-p[0];
    if(!(dx>.02)||Math.abs(q[1]-p[1])+Math.abs(q[2]-p[2])>1e-7)return null;
    const f=cart.entity.physics;
    if(f.friction!==0||f.linDamping!==0||f.force||f.loads?.length||f.charge||f.gravitating||
       f.linvel?.some(Boolean)||f.angvel?.some(Boolean))return null;
    const rails=[...this.binds.values()].filter(b=>b.entity.type==='ground'&&b.body?.isFixed()&&
      b.collider?.shapeType()===this.RAPIER.ShapeType.Cuboid&&b.entity.physics.friction===0&&aligned(b));
    if(rails.length!==1)return null;
    const rail=rails[0],rh=rail.collider.halfExtents(),rp=rail.entity.transform.pos,ch=cart.collider.halfExtents();
    if(Math.abs(rp[1]+rh.y+ch.y-q[1])>.002||Math.abs(q[0]-rp[0])+ch.x>rh.x||
       Math.abs(q[2]-rp[2])+ch.z>rh.z)return null;
    if([...this.binds.values()].some(b=>b!==rail&&b!==fixed&&b!==cart&&!(b.entity.type==='timer'&&
        b.entity.physics.body==='fixed'&&!b.collider&&b.entity.attach?.length===1&&b.entity.attach[0]===cart.entity.id)&&
        b.entity.id!==e.id))return null;
    const rest=e.params.restLength,k=e.params.stiffness,front=fixed.collider.halfExtents().x;
    const length=dx-front-ch.x,preload=rest-length;
    if(!(rest>=.30&&rest<=.80&&k>=4&&k<=40&&length>=.10&&preload>=.079999&&preload<=.250001))return null;
    return {fixed,cart,front,preload};
  }

  springSurfacePad(e) {
    if (!Array.isArray(e.attach) || e.attach.length !== 2) return 0;
    const ba = this.binds.get(e.attach[0]), bb = this.binds.get(e.attach[1]);
    if (!ba || !bb || !ba.mesh || !bb.mesh) return 0;
    const pa = ba.mesh.position, pb = bb.mesh.position;
    const d = new THREE.Vector3(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
    const len = d.length();
    if (len < 1e-6) return 0;
    d.divideScalar(len);
    return this._supportAlong(ba, d.clone()) + this._supportAlong(bb, d.clone().negate());
  }

  _syncLinks(staticMode = false) {
    for (const b of this.binds.values()) {
      // 测量尺：两端点间摆放（x 轴向拉伸 + 对齐），纯测量标注不建 joint
      if (b.entity.type === 'ruler' && Array.isArray(b.entity.attach) && b.entity.attach.length === 2 && b.mesh) {
        const a = this.binds.get(b.entity.attach[0]), c = this.binds.get(b.entity.attach[1]);
        if (a && c && a.mesh && c.mesh) {
          const pa = a.mesh.position, pc = c.mesh.position;
          const dir = new THREE.Vector3().subVectors(pc, pa);
          const len = Math.max(dir.length(), 1e-3);
          b.mesh.position.copy(pa).addScaledVector(dir, 0.5);
          b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
          b.mesh.scale.set(len, 1, 1);
        }
        continue;
      }
      if (!b.isLink) continue;
      if (b.linkStatic) {                            // 铰链轴柱：固定在自身位置
        b.mesh.position.fromArray(b.entity.transform.pos);
        continue;
      }
      if (!Array.isArray(b.entity.attach) || b.entity.attach.length !== 2) continue;
      const a = this.binds.get(b.entity.attach[0]), c = this.binds.get(b.entity.attach[1]);
      if (!a || !c || !a.mesh || !c.mesh) continue;
      const pa = a.mesh.position, pc = c.mesh.position;
      const dir = new THREE.Vector3().subVectors(pc, pa);
      const len = dir.length();
      if (len < 1e-6) continue;
      dir.divideScalar(len);
      // 端点退到表面：中心 ± 支撑距离（口径与审计共用 _linkAnchorOffset——MOD-505 地面锚）
      const offA = this._linkAnchorOffset(a, dir, len);
      const offB = this._linkAnchorOffset(c, _n1.copy(dir).negate(), len);
      const surfA = pa.clone().addScaledVector(dir, offA);
      const surfB = pc.clone().addScaledVector(dir, -offB);
      if (b.entity.type === 'rope') {
        // 动态连线在世界坐标系定位，重置组自身变换避免实体 transform.pos 叠加造成整条偏移
        b.mesh.position.set(0, 0, 0);
        b.mesh.quaternion.identity();
        b.mesh.scale.set(1, 1, 1);
        const surfMaxLen = Math.max(0.02, (b.entity.params.length || 1) - offA - offB);
        this._syncRope(b, surfA, surfB, staticMode, surfMaxLen);
        continue;
      }
      let span = surfA.distanceTo(surfB);
      if (span < 1e-4) continue;
      const restL = Math.max(0.1, Number(b.entity.params && b.entity.params.restLength) || 0.8);
      const anchored=b.recoilSpring?.fixedEnd;
      if(anchored){
        // The compressed coil touches the real cart. A released coil remains
        // attached to the fixed support at its natural length, never to the cart.
        b.mesh.visible=b.entity.visible!==false;
        const mount=(anchored.fixed===a?surfA:surfB);
        mount.copy(anchored.fixed.mesh.position);mount.x+=anchored.front;
        if(b.recoilSpring.releasedAt!=null||span>=restL){
          const tip=(anchored.fixed===a?surfB:surfA);tip.copy(mount);tip.x+=restL;
        }
        span=surfA.distanceTo(surfB);
      }else if(b.entity.params?.recoilContact){
        // A massless compression-only contact element has no free flight to display after release.
        b.mesh.visible=b.entity.visible!==false&&!!b.recoilSpring&&span<restL;
        if(!b.mesh.visible)continue;
      }
      const renderSpan = b.entity.type === 'spring' ? Math.max(0.06, span) : span;
      b.mesh.position.copy(surfA).add(surfB).multiplyScalar(0.5);
      b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _n2.subVectors(surfB, surfA).normalize());
      b.mesh.scale.set(1, renderSpan, 1);
      if (b.entity.type === 'spring') {
        const strain = Math.max(-1, Math.min(1, (span - restL) / restL));
        // 渐进式应变着色：压缩 0%→62% 平滑过渡到博朗信号橙，不再在微小形变时提前闪红误导
        const tAmt = Math.min(1, Math.abs(strain) / 0.62);
        b.mesh.traverse((o) => {
          if (o.isMesh && o.material) {
            if (!o.userData._springMatCloned && typeof o.material.clone === 'function') {
              o.material = o.material.clone();
              o.userData._springMatCloned = true;
              o.userData._baseCol = new THREE.Color(0x475569);
              o.userData._compCol = new THREE.Color(0xea580c);
              o.userData._tensCol = new THREE.Color(0x1d4ed8);
            }
            if (o.material.color && o.userData._baseCol) {
              const targetCol = strain < -0.012 ? o.userData._compCol : (strain > 0.012 ? o.userData._tensCol : o.userData._baseCol);
              o.material.color.copy(o.userData._baseCol).lerp(targetCol, tAmt * 0.88);
            }
            if (o.material.emissive) {
              o.material.emissive.setHex(strain < -0.015 ? 0xea580c : (strain > 0.015 ? 0x1d4ed8 : 0x000000));
              o.material.emissiveIntensity = Math.min(0.28, tAmt * 0.28);
            }
          }
        });
      }
    }
  }

  // 绳的呈现层动力学（AG-V2 + RP-FIX）：pa/pc 已是两端表面点，最大松弛线长必须扣除
  // 两端表面偏置（surfMaxLen = length - offA - offB），否则绷紧的牛顿摆/单摆绳会误以为有数厘米多余长度而弯成折线。
  // 张紧态（staticMode 或 span >= surfMaxLen - 8mm）渲染严格绷直段并对齐 Verlet 状态；
  // 真实松弛态采用 8 轮无横向随机抖动的垂直悬链松弛。
  _syncRope(b, pa, pc, staticMode = false, surfMaxLen = null) {
    const N = 8;
    const segs = b.mesh.children;
    const span = pa.distanceTo(pc);
    const effMaxLen = surfMaxLen != null ? surfMaxLen : Math.max(0.02, (b.entity.params.length || 1));
    const taut = staticMode || span >= effMaxLen - 0.008;
    if (taut) {
      for (let i = 0; i < N && i < segs.length; i++) {
        const A = pa.clone().lerp(pc, i / N);
        const B2 = pa.clone().lerp(pc, (i + 1) / N);
        const d = B2.clone().sub(A);
        const len = Math.max(d.length(), 1e-4);
        segs[i].position.copy(A).addScaledVector(d, 0.5);
        segs[i].quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
        segs[i].scale.set(1, len, 1);
      }
      if (staticMode) {
        b.linkPts = null;
        b.linkPrev = null;
      } else {
        if (!b.linkPts || b.linkPts.length !== N + 1) {
          b.linkPts = [];
          b.linkPrev = [];
          for (let i = 0; i <= N; i++) {
            const p = pa.clone().lerp(pc, i / N);
            b.linkPts.push(p);
            b.linkPrev.push(p.clone());
          }
        } else {
          for (let i = 0; i <= N; i++) {
            const p = pa.clone().lerp(pc, i / N);
            b.linkPts[i].copy(p);
            b.linkPrev[i].copy(p);
          }
        }
      }
      return;
    }
    if (!b.linkPts || b.linkPts.length !== N + 1) {
      b.linkPts = [];
      b.linkPrev = [];
      for (let i = 0; i <= N; i++) {
        const p = pa.clone().lerp(pc, i / N);
        b.linkPts.push(p);
        b.linkPrev.push(p.clone());
      }
    }
    const segRest = Math.max(effMaxLen / N, span / N, 1e-4);
    const s2 = FIXED_H * FIXED_H;
    for (let i = 1; i < N; i++) {
      const pt = b.linkPts[i], pr = b.linkPrev[i];
      const nx = pt.x + (pt.x - pr.x) * 0.96;
      const ny = pt.y + (pt.y - pr.y) * 0.96 - 9.81 * s2;
      const nz = pt.z + (pt.z - pr.z) * 0.96;
      pr.copy(pt);
      pt.set(nx, ny, nz);
    }
    b.linkPts[0].copy(pa);
    b.linkPts[N].copy(pc);
    const corr = (A, B, movA, movB) => {
      const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const f = (d - segRest) / d;
      if (movA && movB) { A.x += dx * f * 0.5; A.y += dy * f * 0.5; A.z += dz * f * 0.5; B.x -= dx * f * 0.5; B.y -= dy * f * 0.5; B.z -= dz * f * 0.5; }
      else if (movA) { A.x += dx * f; A.y += dy * f; A.z += dz * f; }
      else if (movB) { B.x -= dx * f; B.y -= dy * f; B.z -= dz * f; }
    };
    for (let k = 0; k < 8; k++) {
      for (let i = 0; i < N; i++) corr(b.linkPts[i], b.linkPts[i + 1], i !== 0, i + 1 !== N);
    }
    const dir = new THREE.Vector3();
    for (let i = 0; i < N && i < segs.length; i++) {
      const A = b.linkPts[i], B2 = b.linkPts[i + 1];
      dir.subVectors(B2, A);
      const len = Math.max(dir.length(), 1e-4);
      segs[i].position.copy(A).addScaledVector(dir, 0.5);
      segs[i].quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.multiplyScalar(1 / len));
      segs[i].scale.set(1, len, 1);
    }
  }

  // 时间变化场的箭头必须展示同一个 w(t)：方向按 sign(w) 精确翻转、长度按 |w|
  // 收缩；这不是后验修饰——数值与可视化都读 normalizeTimeFieldSpec 的同一份
  // waveform/frequency/phase/amplitude。静态场 w=1 时保持逐 bit 原状。
  _syncTimeFieldVisuals(time = this.simT) {
    for (const b of this._fieldBinds || []) {
      const spec = b?.iface?.field;
      if (!spec?.time || !b.mesh) continue;
      if (!validRuntimeTimeSpec(spec.time)) continue;
      const w = timeFieldScalar(spec.time, time);
      const s = 0.35 + 0.65 * Math.min(1, Math.abs(w));
      for (const glyph of b.mesh.children || []) {
        if (!glyph.userData?.fieldGlyph || !glyph.userData.baseQuaternion) continue;
        if (w < 0 && glyph.userData.flipQuaternion) {
          glyph.quaternion.copy(glyph.userData.flipQuaternion).multiply(glyph.userData.baseQuaternion);
        } else {
          glyph.quaternion.copy(glyph.userData.baseQuaternion);
        }
        // 只压缩箭头局部长度轴（glyph 几何箭头朝 +y），粗细不随时间脉动；
        // 0.35 是过零瞬间的可读性下限，方向翻转/长度衰减仍来自同一 w(t)。
        glyph.scale.set(1, s, 1);
      }
    }
  }

  _collectElevatorScales(){
    const all=[...this.binds.values()];
    this.elevatorScales=all.filter(b=>b.elevatorDrive&&b.collider).map(scale=>{
      const loads=all.filter(b=>b.entity.type==='box'&&b.entity.physics.body==='dynamic'&&b.collider&&
        b.entity.params?.elevatorLoad===scale.elevatorDrive.lane);
      const duplicate=all.some(b=>b!==scale&&b.elevatorDrive?.lane===scale.elevatorDrive.lane);
      return {scale,load:!duplicate&&loads.length===1?loads[0]:null,window:[],sample:null,impulse:0,startVy:0};
    });
  }

  _placeNextElevatorScales(t){
    for(const {scale} of this.elevatorScales){
      const [x,y,z]=scale.entity.transform.pos;
      scale.body.setNextKinematicTranslation({x,y:elevatorScaleY(y,scale.elevatorDrive,t),z});
    }
  }

  _sampleElevatorContact(){
    // Only the native normal impulse between this measured box and its own plate.
    // Do not infer pressure from commanded a, or count world/background collisions.
    for(const q of this.elevatorScales){
      if(!q.load||q.load.body.translation().y<=q.scale.body.translation().y)continue;
      this.world.contactPair(q.load.collider,q.scale.collider,m=>{
        const ny=Math.abs(m.normal().y);
        for(let i=0;ny>.9&&i<m.numContacts();i++)q.impulse+=Math.max(0,m.contactImpulse(i))*ny;
      });
    }
  }

  _finishElevatorScales(t){
    for(const q of this.elevatorScales){
      if(!q.load)continue;
      const vy=q.scale.body.linvel().y, previous=q.window.at(-1), contact=q.impulse>1e-7;
      const active=t<=q.scale.elevatorDrive.duration+1e-8;
      if(previous&&(previous.contact!==contact||previous.active!==active))q.window.length=0;
      const row={t,contact,active,vy,a:(vy-q.startVy)/FIXED_H,f:q.impulse/FIXED_H};
      q.window.push(row);
      if(q.window.length>12)q.window.shift();
      const mean=key=>q.window.reduce((a,r)=>a+r[key],0)/q.window.length;
      q.sample={t,vy,contact,active,force:!contact?0:q.window.length===12?mean('f'):null,
        ay:q.window.length===12?mean('a'):null, impulse:q.impulse};
    }
  }

  _syncMeshes(fieldTime = this.simT) {
    this._syncTimeFieldVisuals(fieldTime);
    for (const b of this.binds.values()) {
      if (b.isLink) continue;
      if (b.gyro) {
        // 陀螺视觉位姿唯一权威：降阶刚体状态 q/pivot。转子辐条随 q 的真实自转分量转动，
        // 不存在第二套「看起来更转」的装饰动画通道。
        b.mesh.position.fromArray(b.gyro.pivot);
        b.mesh.quaternion.set(b.gyro.q[0], b.gyro.q[1], b.gyro.q[2], b.gyro.q[3]);
        continue;
      }
      if (b.particle) {
        // Boris 粒子视觉位姿只能由独立通道状态推出（与 _borisStep 同一真源）；
        // 不开放第二条渲染路径。
        b.mesh.position.fromArray(b.particle.pos);
        continue;
      }
      if (!b.body || (b.entity.physics.body === 'fixed'&&!b.elevatorDrive)) continue;
      b.mesh.position.copy(b.body.translation());
      b.mesh.quaternion.copy(b.body.rotation());
    }
    this._syncLinks();
    this._syncSensors();
    this._samplePhotogates(fieldTime);  // 刚积分得到的是末态；回放/拖时间轴不产生新穿越。
  }

  // 独立表面有向距离（仅用于审计，与 _supportAlong/_linkAnchorOffset 彻底解耦：>0 悬空，<0 嵌入）
  _pointSurfaceDist(pt, bind) {
    const m = bind && bind.mesh;
    if (!m) return null;
    m.updateMatrixWorld(true);
    const e = bind.entity;
    const p = e.params || {};
    const sc = m.scale;
    const kx = Math.max(Math.abs(sc.x || 1), 1e-6);
    const ky = Math.max(Math.abs(sc.y || 1), 1e-6);
    const kz = Math.max(Math.abs(sc.z || 1), 1e-6);
    const qInv = m.quaternion.clone().invert();
    const local = pt.clone().sub(m.position).applyQuaternion(qInv);
    if (e.type === 'sphere' || e.type === 'celestial') {
      const r = p.radius ?? 0.15;
      const qx = local.x / kx, qy = local.y / ky, qz = local.z / kz;
      const uLen = Math.hypot(qx, qy, qz);
      if (uLen < 1e-8) return -r * Math.min(kx, ky, kz);
      const s = r / uLen;
      const surf = new THREE.Vector3(qx * s * kx, qy * s * ky, qz * s * kz);
      return Math.sign(uLen - r) * local.distanceTo(surf);
    }
    if (p.sx != null && p.sy != null && p.sz != null) {
      const hx = (p.sx * kx) / 2, hy = (p.sy * ky) / 2, hz = (p.sz * kz) / 2;
      const dx = Math.max(0, Math.abs(local.x) - hx);
      const dy = Math.max(0, Math.abs(local.y) - hy);
      const dz = Math.max(0, Math.abs(local.z) - hz);
      const out = Math.hypot(dx, dy, dz);
      return out > 0 ? out : Math.max(Math.abs(local.x) - hx, Math.abs(local.y) - hy, Math.abs(local.z) - hz);
    }
    if (e.type === 'cylinder') {
      const rx = (p.radius ?? 0.12) * kx, rz = (p.radius ?? 0.12) * kz;
      const hy = ((p.height ?? 0.3) * ky) / 2;
      const q = Math.hypot(local.x / rx, local.z / rz);
      const dr = q > 1e-8 ? (1 - 1 / q) * Math.hypot(local.x, local.z) : -Math.min(rx, rz);
      const dy = Math.abs(local.y) - hy;
      if (dr <= 0 && dy <= 0) return Math.max(dr, dy);
      return Math.hypot(Math.max(0, dr), Math.max(0, dy));
    }
    return null;
  }

  _meshGap(ba, bb) {
    ba.mesh.updateMatrixWorld(true);
    bb.mesh.updateMatrixWorld(true);
    const pa = ba.mesh.position, pb = bb.mesh.position;
    const d = pa.distanceTo(pb);
    if (d <= 1e-6) return 0;
    const ta = ba.entity.type, tb = bb.entity.type;
    if ((ta === 'sphere' || ta === 'celestial') && tb === 'box') {
      const sd = this._pointSurfaceDist(pa, bb);
      const dir = pb.clone().sub(pa).normalize();
      if (sd != null) return sd - this._supportAlong(ba, dir);
    }
    if ((tb === 'sphere' || tb === 'celestial') && ta === 'box') {
      const sd = this._pointSurfaceDist(pb, ba);
      const dir = pa.clone().sub(pb).normalize();
      if (sd != null) return sd - this._supportAlong(bb, dir);
    }
    // 盒-盒真实表面间隙（修掉 R8 已知「长木板↔滑块/小物块 59.6cm 假幽灵碰撞」根因：
    // 旧版沿质心连线射线的 _supportAlong 在扁长木板端头滑块上只打到板顶面，把贴合面误算成 60cm 隔空）
    if ((ta === 'box' || ta === 'ground') && (tb === 'box' || tb === 'ground')) {
      const qa = ba.mesh.quaternion, qb = bb.mesh.quaternion;
      const flat = (q) => Math.abs(q.x) < 1e-3 && Math.abs(q.y) < 1e-3 && Math.abs(q.z) < 1e-3;
      const paP = ba.entity.params || {}, pbP = bb.entity.params || {};
      if (flat(qa) && flat(qb) && paP.sx != null && pbP.sx != null) {
        const sa = ba.mesh.scale, sb = bb.mesh.scale;
        const hax = Math.abs(paP.sx * (sa.x || 1)) / 2, hay = Math.abs(paP.sy * (sa.y || 1)) / 2, haz = Math.abs(paP.sz * (sa.z || 1)) / 2;
        const hbx = Math.abs(pbP.sx * (sb.x || 1)) / 2, hby = Math.abs(pbP.sy * (sb.y || 1)) / 2, hbz = Math.abs(pbP.sz * (sb.z || 1)) / 2;
        const gx = Math.max(0, Math.abs(pb.x - pa.x) - hax - hbx);
        const gy = Math.max(0, Math.abs(pb.y - pa.y) - hay - hby);
        const gz = Math.max(0, Math.abs(pb.z - pa.z) - haz - hbz);
        return Math.hypot(gx, gy, gz);
      }
    }
    // 竖直转盘圆柱 ↔ 落物盒：碰撞法向是盘面竖直方向，质心连线却带有很大径向分量。
    // 沿质心连线取支撑半径会把真实落盘误报成十几厘米隔空。对竖直轴圆柱/盒使用
    // 水平覆盖 + 竖直表面间隙的真实接触口径；非竖直轮轴仍走通用启发式。
    const cyl = ta === 'cylinder' ? ba : (tb === 'cylinder' ? bb : null);
    const bx = cyl === ba ? bb : ba;
    if (cyl && bx && (bx.entity.type === 'box' || bx.entity.type === 'sphere')) {
      const qCyl = cyl.mesh.quaternion;
      const axisY = qCyl ? (1 - 2 * (qCyl.x * qCyl.x + qCyl.z * qCyl.z)) > 0.96 : true;
      if (axisY && cyl.entity.params?.radius != null && cyl.entity.params?.height != null) {
        const rr = cyl.entity.params.radius;
        const hh = cyl.entity.params.height / 2;
        const dxz = Math.hypot(bx.mesh.position.x - cyl.mesh.position.x, bx.mesh.position.z - cyl.mesh.position.z);
        const bxWide = bx.entity.type === 'box' ? Math.hypot(bx.entity.params?.sx || 0, bx.entity.params?.sz || 0) / 2 : (bx.entity.params?.radius || 0);
        if (dxz <= rr + bxWide) {
          const bh = bx.entity.type === 'box' ? (bx.entity.params?.sy || 0) / 2 : (bx.entity.params?.radius || 0);
          return Math.max(0, Math.abs(bx.mesh.position.y - cyl.mesh.position.y) - hh - bh);
        }
      }
    }
    const dir = pb.clone().sub(pa).divideScalar(d);
    return d - this._supportAlong(ba, dir) - this._supportAlong(bb, dir.clone().negate());
  }

  // ============ 渲染事实采集（RP-AUDIT）：前端实际呈现 vs 引擎计算，同页可算 ============
  // 事实口径全部「从场景渲染树实际顶点/体位置直接读取」，与 _syncLinks/_linkAnchorOffset 完全独立。
  renderAuditFacts(newEventsFrom = 0) {
    const bodies = [];
    const links = [];
    // R8-V 重叠事实（物理口径）：world.intersectionPair 直判两碰撞体相交——首版用渲染
    // AABB 包络盒实测误报一片（斜面楔上方空间也属于包络盒、碗/轨道容器罩住内含物、
    // 传送带贴面），物理相交才是「真穿模」。豁免：attach 对（锚销贴表面）、joint 对
    // （滑槽嵌套是设计语义）、noAudit（容器/楔形类 noCollide 无碰撞 deco 装饰——ramp 的
    // trimesh 交询还极慢，实测 atwood 0.7s / incline 卡 40s+；嵌入类问题本就由 auditStatic
    // 的 26 向射线管）、fixed-fixed（墙立在地上是建筑常态，只查至少一端 dynamic 的对）。
    const skipPairs = new Set();
    const noAuditIds = new Set();
    const CONTAINER_TYPES = new Set(['track', 'bowl', 'tank', 'ramp']);
    for (const [id, b] of this.binds) {
      const e = b.entity;
      if (b.isLink || e.type === 'ruler') continue;
      if (CONTAINER_TYPES.has(e.type) || (e.params && (e.params.noCollide || e.params.deco || e.params.noOverlapAudit))) noAuditIds.add(id);
      if (Array.isArray(e.attach) && e.attach.length === 2) skipPairs.add([e.attach[0], e.attach[1]].sort().join('§'));
      for (const j of e.joints || []) skipPairs.add([id, j.target].sort().join('§'));
    }
    const overlaps = [];
    const bindList = [...this.binds].filter(([id, b]) => !b.isLink && b.entity.type !== 'ruler' && b.collider);
    for (let i = 0; i < bindList.length; i++) {
      const [ia, ba] = bindList[i];
      if (noAuditIds.has(ia) || ba.entity.physics.body !== 'dynamic') continue;
      for (let k = i + 1; k < bindList.length; k++) {
        const [ib, bb] = bindList[k];
        if (noAuditIds.has(ib)) continue;
        if (skipPairs.has([ia, ib].sort().join('§'))) continue;
        if (this.world.intersectionPair(ba.collider, bb.collider)) {
          overlaps.push({ a: ba.entity.name, b: bb.entity.name });
        }
      }
    }
    for (const [id, b] of this.binds) {
      const e = b.entity;
      if (b.isLink || e.type === 'ruler') continue;
      const mp = b.mesh.position;
      let delta = null, bodyPos = null, docDelta = null;
      if (b.body && e.physics.body === 'dynamic') {
        const p = b.body.translation();
        bodyPos = [p.x, p.y, p.z];
        delta = Math.hypot(p.x - mp.x, p.y - mp.y, p.z - mp.z);
        // 出生跳变事实：探针首步前（simT=0）body 与文档位姿的差
        if (this.simT === 0) docDelta = Math.hypot(p.x - e.transform.pos[0], p.y - e.transform.pos[1], p.z - e.transform.pos[2]);
      }
      bodies.push({
        id, name: e.name, type: e.type, dyn: e.physics.body === 'dynamic',
        mesh: [mp.x, mp.y, mp.z], body: bodyPos, delta, docDelta,
        spawnLift: b.spawnLift || 0,   // 合法出生上抛量（自由落体位）——R1 判定要扣除
      });
    }
    for (const [id, b] of this.binds) {
      const e = b.entity;
      if (!b.isLink || !Array.isArray(e.attach) || e.attach.length !== 2 || !b.mesh) continue;
      if (e.type === 'torsionSpring' || e.type === 'flywheelBrake' || e.type === 'doubleRodEM') continue;   // 非拉伸端点连接件
      const a = this.binds.get(e.attach[0]), c = this.binds.get(e.attach[1]);
      if (!a || !c || !a.mesh || !c.mesh) continue;
      const pa = a.mesh.position, pc = c.mesh.position;
      const len = pa.distanceTo(pc);
      const anchored=b.recoilSpring?.fixedEnd;
      const freeAtAnchor=anchored&&(b.recoilSpring.releasedAt!=null||len-this.springSurfacePad(e)>=e.params.restLength);
      const fact = {
        id, name: e.name, type: e.type, span: len,
        aName: a.entity.name, bName: c.entity.name,
        visible: b.mesh.visible !== false,
        expectedSeparated: !!b.recoilSpring&&!anchored&&len-this.springSurfacePad(e)>=e.params.restLength,
      };
      if (len > 1e-6&&!fact.expectedSeparated) {
        b.mesh.updateMatrixWorld(true);
        let eA = null, eB = null;
        if (e.type === 'rope') {
          const segs = b.mesh.children;
          if (segs.length >= 2) {
            eA = segs[0].localToWorld(new THREE.Vector3(0, -0.5, 0));
            eB = segs[segs.length - 1].localToWorld(new THREE.Vector3(0, 0.5, 0));
          }
        } else {
          eA = b.mesh.localToWorld(new THREE.Vector3(0, -0.5, 0));
          eB = b.mesh.localToWorld(new THREE.Vector3(0, 0.5, 0));
        }
        if (eA && eB) {
          const freePosition=freeAtAnchor?anchored.fixed.mesh.position.clone().add(new THREE.Vector3(anchored.front+e.params.restLength,0,0)):null;
          const dA = freePosition&&a===anchored.cart?eA.distanceTo(freePosition):this._pointSurfaceDist(eA, a);
          const dB = freePosition&&c===anchored.cart?eB.distanceTo(freePosition):this._pointSurfaceDist(eB, c);
          if(freePosition){
            if(a===anchored.cart)fact.aName='自然长的自由端';
            else fact.bName='自然长的自由端';
          }
          if (dA != null) fact.gapA = Math.abs(dA);
          if (dB != null) fact.gapB = Math.abs(dB);
        }
      }
      links.push(fact);
    }
    // 碰撞事件时刻的视觉间隙（完全独立于 _linkAnchorOffset，真实几何口径）
    const events = [];
    for (let k = Math.max(newEventsFrom, 0); k < this.collisions.length; k++) {
      const ev = this.collisions[k];
      if (!ev) continue;
      const ba = ev.a && this.binds.get(ev.a), bb = ev.b && this.binds.get(ev.b);
      if (!ba || !bb || !ba.mesh || !bb.mesh) continue;
      if (!_CONVEX_EVENT_TYPES.has(ba.entity.type) || !_CONVEX_EVENT_TYPES.has(bb.entity.type)) continue;
      let gap = this._meshGap(ba, bb);
      // 圆柱-盒/圆柱-圆柱的质心连线启发式对「偏心落在圆盘顶面」无效：
      // 接触法向近似竖直，而质心连线有巨大水平分量，沿连线算支撑半径会把真实贴合
      // 误报成十几厘米幽灵碰撞。碰撞事件本身已经过 contactPair/冲量实际接触闸门；
      // 当启发式与接触事实冲突时，用同一 Rapier contactPair 的最小接触距离校正。
      // 这不是删除视觉审计：球/盒常径向对心场景仍走渲染支撑启发式，只有接触事实
      // 明确存在且启发式声称隔空时才采用更严格的物理表面距离。
      if (gap > 0.01 && (ba.entity.type === 'cylinder' || bb.entity.type === 'cylinder')) {
        const cs = this._pairContactState(ba, bb);
        if (Number.isFinite(cs.minD) && cs.minD <= 0.002) gap = Math.max(0, cs.minD);
      }
      events.push({ t: ev.t, a: ba.entity.name, b: bb.entity.name, visualGap: gap, rel: ev.rel || 0 });
    }
    // R9 解析约束类审计事实（堵死 buildCollider:null 盲区）：
    // ① 轨道：独立读取小球渲染网格位置投影到单真源凹槽，校验球面-槽底贴合误差与 3D 错位净空
    const tracks = [];
    if (this._trackBalls && this._trackBalls.length) {
      const ts = this._trackScale || 1;
      const tPos = this._trackPos || [0, 0, 0];
      const wallClear3D = ((TRACK_META.min3DClearance || 0) - (TRACK_META.troughOuterWidth || 0)) * ts;
      for (const tb of this._trackBalls) {
        const b = this.binds.get(tb.id);
        if (!b || !b.mesh) continue;
        if (tb.escaped) {
          tracks.push({ name: b.entity.name, escaped: true, detached: !!tb.detached, wallClear3D });
          continue;
        }
        const mp = b.mesh.position;
        const proj = projectToTrackRibbon({ x: mp.x, y: mp.y, z: mp.z }, tb.closest, ts, tPos, 12, 48);
        tracks.push({
          name: b.entity.name,
          escaped: false,
          detached: !!tb.detached,
          idx: proj.idx,
          dn: proj.dn,
          db: proj.db,
          ballR: tb.ballR,
          gap: proj.dn - tb.ballR,
          supported: tb.lastProj ? !!tb.lastProj.supported : (proj.dn <= tb.ballR + 0.006),
          wallClear3D,
        });
      }
    }
    // ② 弹簧：记录真实表面跨度、相对原长应变与并紧极限状态
    const springs = [];
    for (const [, b] of this.binds) {
      const e = b.entity;
      if (!e || e.type !== 'spring' || !Array.isArray(e.attach) || e.attach.length !== 2) continue;
      const ba = this.binds.get(e.attach[0]), bb = this.binds.get(e.attach[1]);
      if (!ba?.mesh || !bb?.mesh) continue;
      const anchored=b.recoilSpring?.fixedEnd;
      const span = anchored&&b.recoilSpring.releasedAt!=null ? b.mesh.scale.y :
        ba.mesh.position.distanceTo(bb.mesh.position) - this.springSurfacePad(e);
      const restL = Math.max(0.1, Number(e.params?.restLength) || 0.8);
      const solidMin = Math.max(0.08, Math.min(restL * 0.18, 0.22));
      springs.push({
        name: e.name,
        restLength: restL,
        span,
        strain: (span - restL) / restL,
        solidMin,
        collapsed: span < solidMin * 0.72 || span < 0.05,
      });
    }
    // ③ 滑轮（阿特伍德解析约束）：切线 X 对齐与总绳长守恒校验
    const pulleys = [];
    for (const pp of (this._pulleyPairs || [])) {
      const pl = this.binds.get(pp.pulleyId), bA = this.binds.get(pp.idA), bB = this.binds.get(pp.idB);
      if (!pl?.mesh || !bA?.mesh || !bB?.mesh) continue;
      const px = pl.mesh.position.x, py = pl.mesh.position.y, R = pp.R;
      const dxA = Math.abs(bA.mesh.position.x - (px - R));
      const dxB = Math.abs(bB.mesh.position.x - (px + R));
      // 该绳长公式只在两侧悬挂体仍位于滑轮下方的理想竖直段域内成立；
      // 轻侧越过滑轮中心/端点后，max(0,…) 的截断不再代表真实绳长，不能把
      // 已知模型边界外状态当成守恒破缺。端点内仍逐帧严格审计。
      const inVerticalDomain = bA.mesh.position.y < py - 1e-6 && bB.mesh.position.y < py - 1e-6;
      const ropeLenNow = Math.max(0, py - bA.mesh.position.y) + Math.max(0, py - bB.mesh.position.y);
      pulleys.push({
        name: pl.entity.name,
        tangentErr: Math.max(dxA, dxB),
        ropeErr: inVerticalDomain ? Math.abs(ropeLenNow - pp.totalLen) : null,
        endpoint: !inVerticalDomain,
      });
    }
    return { t: this.simT, h: FIXED_H, bodies, links, events, overlaps, tracks, springs, pulleys };
  }

  // ============ 轨迹采样（解释器/未来教学叠加层用） ============
  // 电磁仪表常驻采样器：仅用于只读 HUD，独立于解释器一次性 recording。
  // cap 控制内存但按批丢弃最旧窗口；重建/重置即清零，避免把旧纪元轨迹拼进新测量。
  setEmInstrumentation(id) {
    this.emInstrumentation = id ? { id, points: [], every: 2, n: 0, cap: 2400 } : null;
  }
  emInstrumentationPoints() {
    return this.emInstrumentation ? this.emInstrumentation.points : [];
  }
  startRecording(id,{horizontalLanding=false}={}) {
    this.recording = { id, points: [], every: 2, n: 0, cap: 2400 };   // 60Hz 采样，~80s 上限
    if(!horizontalLanding)return;
    const ball=this.binds.get(id);
    const floors=[...this.binds.values()].filter(b=>b.entity.type==='ground'&&b.body?.isFixed());
    const floor=floors[0],ph=ball?.entity.physics;
    if(this.binds.size!==2||floors.length!==1||ball?.entity.type!=='sphere'||!ball.body?.isDynamic()||
       ball.collider?.shapeType()!==this.RAPIER.ShapeType.Ball||floor.collider?.shapeType()!==this.RAPIER.ShapeType.Cuboid||
       ph.gravityScale!==1||ph.linDamping!==0||ph.force||ph.loads?.length||ball.entity.joints?.length)return;
    const q=floor.collider.rotation(),b=floor.collider.translation(),h=floor.collider.halfExtents();
    const v=ball.body.linvel(),p=ball.collider.translation(),radius=ball.collider.radius(),top=b.y+h.y;
    if(Math.hypot(q.x,q.y,q.z)>1e-7||Math.abs(v.y)+Math.abs(v.z)>1e-7||Math.abs(v.x)<1e-6||p.y<=top+radius)return;
    this.recording.projectileLanding={ballId:id,floorId:floor.entity.id,top,radius,
      boardX:b.x,boardZ:b.z,halfX:h.x,halfZ:h.z,origin:{t:this.simT,x:p.x,y:p.y},hit:null};
  }

  _sampleProjectileLanding(m) {
    const ball=this.binds.get(m.ballId),floor=this.binds.get(m.floorId);
    if(!ball?.collider||!floor?.collider||!((_prevVel.get(m.ballId)?.[1]??0)<0))return;
    const p=ball.collider.translation(), gap=p.y-m.radius-m.top;
    if(gap>.002||Math.abs(p.x-m.boardX)>m.halfX||Math.abs(p.z-m.boardZ)>m.halfZ)return;
    let impulse=0;
    this.world.contactPair(ball.collider,floor.collider,mf=>{
      if(Math.abs(mf.normal().y)<.999)return; // 接球板顶面，非板边或侧壁。
      for(let i=0;i<mf.numContacts();i++)impulse+=Math.max(0,mf.contactImpulse(i));
    });
    // Rapier may apply its contact impulse with a sub-mm separation. Report the
    // end of the real fixed step and the measured separation, not sub-step exact contact.
    if(impulse>1e-9)m.hit={t:this.simT,x:p.x,y:p.y,z:p.z,gap,impulse};
  }

  stopRecording() {
    const r = this.recording;
    this.recording = null;
    return r ? r.points : [];
  }

  // ============ 遥测（检查器实时区 / 底栏 / 解释器用）；天体走自积分状态 ============
  telemetry(id) {
    const out = {
      pos: [0, 0, 0], vel: [0, 0, 0], angvel: [0, 0, 0], speed: 0, mass: 0,
      momentum: 0, keTrans: 0, height: 0, dist: 0,
      torque: [0, 0, 0], torqueMagnitude: 0,
      angularMomentum: [0, 0, 0], angularMomentumMagnitude: 0,
      constraintTorque: [0, 0, 0], constraintTorqueMagnitude: 0, constraintTorqueKind: null,
      torsionTorque: [0, 0, 0], torsionTorqueMagnitude: 0, torsionSpringState: null,
      brakeTorque: [0, 0, 0], brakeTorqueMagnitude: 0, brakeState: null,
      keRot: 0, keTotal: 0, power: 0, quat: [0, 0, 0, 1],
      angularMomentumReference: 'center-of-mass', torqueReference: 'center-of-mass',
      torqueKind: 'interface-load', torqueIsNet: false,
      torqueNote: 'physics.loads 界面载荷力矩；不含重力/接触/约束，不是净力矩',
      physicsInterface: null, inertia: null, loads: null, integrator: null,
      charge: null, chargeQ: 0, field: null, channel: null, ownership: null,
      adapter: null, particle: null, gyro: null, timeFieldError: null, capacitorError: null,
    };
    return this.telemetryInto(id, out) ? out : null;
  }

  // PL-53 零分配遥测：写入调用方复用的 out 对象（叠加层每帧 × 每实体调用，原先每次
  // 新分配 4 数组 + 1 对象是 60Hz 下 GC 稳定来源）。有遥测返回 out，无则 null。
  telemetryInto(id, out) {
    const b = this.binds.get(id);
    if (!b) return null;
    if (!Array.isArray(out.torque)) out.torque = [0, 0, 0];
    if (!Array.isArray(out.angularMomentum)) out.angularMomentum = [0, 0, 0];
    if (!Array.isArray(out.constraintTorque)) out.constraintTorque = [0, 0, 0];
    if (!Array.isArray(out.torsionTorque)) out.torsionTorque = [0, 0, 0];
    if (!Array.isArray(out.brakeTorque)) out.brakeTorque = [0, 0, 0];
    if (!Array.isArray(out.quat)) out.quat = [0, 0, 0, 1];
    out.torque[0] = 0; out.torque[1] = 0; out.torque[2] = 0;
    out.angularMomentum[0] = 0; out.angularMomentum[1] = 0; out.angularMomentum[2] = 0;
    out.constraintTorque[0] = 0; out.constraintTorque[1] = 0; out.constraintTorque[2] = 0;
    out.torsionTorque[0] = 0; out.torsionTorque[1] = 0; out.torsionTorque[2] = 0;
    out.torsionTorqueMagnitude = 0; out.torsionSpringState = null;
    out.brakeTorque[0] = 0; out.brakeTorque[1] = 0; out.brakeTorque[2] = 0;
    out.brakeTorqueMagnitude = 0; out.brakeState = null;
    out.quat[0] = 0; out.quat[1] = 0; out.quat[2] = 0; out.quat[3] = 1;
    out.torqueMagnitude = 0; out.angularMomentumMagnitude = 0;
    out.constraintTorqueMagnitude = 0; out.constraintTorqueKind = null;
    out.keRot = 0; out.keTotal = 0; out.power = 0;
    out.torqueKind = 'interface-load'; out.torqueIsNet = false;
    out.torqueNote = 'physics.loads 界面载荷力矩；不含重力/接触/约束，不是净力矩';
    let m;
    let bodyQ = null, bodyW = null;
    if (b.body) {
      const p = b.body.translation(), v = b.body.linvel(), w = b.body.angvel();
      bodyW = w;
      bodyQ = b.body.rotation();
      out.quat[0] = bodyQ.x; out.quat[1] = bodyQ.y; out.quat[2] = bodyQ.z; out.quat[3] = bodyQ.w;
      out.pos[0] = p.x; out.pos[1] = p.y; out.pos[2] = p.z;
      out.vel[0] = v.x; out.vel[1] = v.y; out.vel[2] = v.z;
      out.angvel[0] = w.x; out.angvel[1] = w.y; out.angvel[2] = w.z;
      m = b.body.mass();
    } else if (b.gyro) {
      // 陀螺遥测口径是「固定支点刚体」：pos/vel 是质心，ω/L/τ 全部关于支点。
      // 与网格/录制相同，直接读 b.gyroKin；没有 Rapier body 可借壳。
      if (!b.gyroKin) b.gyroKin = gyroscopeKinematics(b.gyro);
      const k = b.gyroKin;
      out.quat[0] = k.q[0]; out.quat[1] = k.q[1]; out.quat[2] = k.q[2]; out.quat[3] = k.q[3];
      out.pos[0] = k.comPos[0]; out.pos[1] = k.comPos[1]; out.pos[2] = k.comPos[2];
      out.vel[0] = k.comVel[0]; out.vel[1] = k.comVel[1]; out.vel[2] = k.comVel[2];
      out.angvel[0] = k.omegaWorld[0]; out.angvel[1] = k.omegaWorld[1]; out.angvel[2] = k.omegaWorld[2];
      m = b.gyro.params.mass;
    } else if (b.particle) {
      // Boris 独立通道：telemetry 与 mesh/录制共用同一 bind.particle 真源；
      // integration='solved/boris' 与 outOfWorld 状态经 out.particle 透明可读。
      out.pos[0] = b.particle.pos[0]; out.pos[1] = b.particle.pos[1]; out.pos[2] = b.particle.pos[2];
      out.vel[0] = b.particle.vel[0]; out.vel[1] = b.particle.vel[1]; out.vel[2] = b.particle.vel[2];
      out.angvel[0] = 0; out.angvel[1] = 0; out.angvel[2] = 0;
      m = b.particle.mass;
    } else if (b.interfaceOnly) {
      const tr = b.entity.transform || { pos: [0, 0, 0] };
      out.pos[0] = tr.pos[0]; out.pos[1] = tr.pos[1]; out.pos[2] = tr.pos[2];
      out.vel[0] = 0; out.vel[1] = 0; out.vel[2] = 0;
      out.angvel[0] = 0; out.angvel[1] = 0; out.angvel[2] = 0;
      m = 0;
    } else {
      const g = this._gravMap.get(id);
      if (!g) return null;
      out.pos[0] = g.pos[0]; out.pos[1] = g.pos[1]; out.pos[2] = g.pos[2];
      out.vel[0] = g.vel[0]; out.vel[1] = g.vel[1]; out.vel[2] = g.vel[2];
      out.angvel[0] = 0; out.angvel[1] = 0; out.angvel[2] = 0;
      m = g.m;
    }
    const vx = out.vel[0], vy = out.vel[1], vz = out.vel[2];
    const speed = Math.hypot(vx, vy, vz);
    out.speed = speed;
    out.mass = m;
    out.momentum = m * speed;
    out.keTrans = 0.5 * m * speed * speed;
    if (b.body && bodyQ && bodyW && m > 0) this._writeRigidTelemetry(b, bodyQ, bodyW, out);
    else out.keTotal = out.keTrans;
    // massive-pulley 约束账是独立 constraintTorque 通道：可读、可测，但绝不覆盖
    // telemetry.torque 的 physics.loads 语义，更不会自称净力矩。
    if (b.body && this._pulleyPairs) {
      for (const pair of this._pulleyPairs) {
        if (pair.pulleyId !== id || !pair.last || !Number.isFinite(pair.last.torqueZ)) continue;
        out.constraintTorque[2] = pair.last.torqueZ;
        out.constraintTorqueMagnitude = Math.abs(pair.last.torqueZ);
        out.constraintTorqueKind = 'rope-tension-constraint';
        break;
      }
    }
    if (Array.isArray(b.torsionTorque)) {
      out.torsionTorque[0] = b.torsionTorque[0]; out.torsionTorque[1] = b.torsionTorque[1]; out.torsionTorque[2] = b.torsionTorque[2];
      out.torsionTorqueMagnitude = Math.hypot(b.torsionTorque[0], b.torsionTorque[1], b.torsionTorque[2]);
      out.torsionSpringState = b.torsionSpringState || null;
    }
    if (Array.isArray(b.brakeTorque)) {
      out.brakeTorque[0] = b.brakeTorque[0]; out.brakeTorque[1] = b.brakeTorque[1]; out.brakeTorque[2] = b.brakeTorque[2];
      out.brakeTorqueMagnitude = Math.hypot(b.brakeTorque[0], b.brakeTorque[1], b.brakeTorque[2]);
      out.brakeState = b.brakeState || null;
    }
    if (b.gyro && b.gyroKin) {
      const k = b.gyroKin;
      out.torque[0] = k.torqueWorld[0]; out.torque[1] = k.torqueWorld[1]; out.torque[2] = k.torqueWorld[2];
      out.torqueMagnitude = k.torqueMagnitude;
      out.angularMomentum[0] = k.angularMomentumWorld[0]; out.angularMomentum[1] = k.angularMomentumWorld[1]; out.angularMomentum[2] = k.angularMomentumWorld[2];
      out.angularMomentumMagnitude = k.angularMomentumMagnitude;
      out.keRot = k.keRot;          // 关于固定支点的转动动能已经是总动能，不再叠加 COM 平动项
      out.keTotal = k.keRot;
      out.power = k.torqueWorld[0] * k.omegaWorld[0] + k.torqueWorld[1] * k.omegaWorld[1] + k.torqueWorld[2] * k.omegaWorld[2];
      out.torqueKind = 'gravity';
      out.torqueIsNet = true;
      out.torqueNote = '重力矩 τ_g=r×mg；理想固定支点反力过支点，降阶模型中即净外力矩';
      out.gyro = {
        pivot: [...k.pivot], axisWorld: [...k.axisWorld], spinRate: k.spinRate,
        spinPhase: k.spinPhase, energy: k.energy,
        reducedOrder: true, frictionlessPivot: true, contactFree: true,
      };
    }
    out.angularMomentumReference = b.gyro ? 'fixed-pivot' : 'center-of-mass';
    out.torqueReference = b.gyro ? 'fixed-pivot' : 'center-of-mass';
    out.height = out.pos[1];
    out.dist = this._distAcc ? (this._distAcc.get(id) || 0) : 0;
    const iface = b.iface || null;
    out.physicsInterface = iface;
    out.inertia = iface ? iface.inertia : null;
    out.loads = iface ? iface.loads : null;
    out.integrator = iface ? iface.integrator : null;
    out.charge = iface ? iface.charge : null;
    out.chargeQ = iface ? iface.chargeQ : 0;
    out.field = iface ? iface.field : null;
    out.channel = iface ? iface.channel : null;
    out.ownership = iface ? iface.ownership : null;
    out.adapter = iface ? (iface.field
      ? (iface.field.profile?.kind === MAGNETIC_BOTTLE_KIND ? PHYSICS_ADAPTER_BOUNDARIES.continuousFieldRegion
        : iface.field.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND ? PHYSICS_ADAPTER_BOUNDARIES.capacitorFieldRegion
          : PHYSICS_ADAPTER_BOUNDARIES.fieldRegion)
      : adapterForOwnership(iface.ownership)) : null;
    const tfDiag = this._invalidTimeFieldMap ? this._invalidTimeFieldMap.get(id) : null;
    out.timeFieldError = tfDiag ? tfDiag.message : null;
    const capDiag = this._invalidCapacitorMap ? this._invalidCapacitorMap.get(id) : null;
    out.capacitorError = capDiag ? capDiag.message : (b.capacitorError || null);
    out.particle = b.particle || null;
    return out;
  }

  // 选中实体最近一次碰撞（t, 对方 id）
  lastCollisionFor(id) {
    for (let i = this.collisions.length - 1; i >= 0; i--) {
      const c = this.collisions[i];
      if (c.a === id || c.b === id) return c;
    }
    return null;
  }

  // ============ 抓取拖拽（层 2，PL-10）：速度伺服——铁律禁 setTranslation 跟手 ============
  // setTranslation 直接搬运会吞掉速度语义（松手直掉、碰撞不交换动量）；伺服只在每步
  // 改写 linvel：位置误差按 β 收敛 + Δv 上限 F·h/m（质量缩力=沉感），松手零操作即继承当前速度。
  grabBody(id) {
    const b = this.binds.get(id);
    if (!b || !b.body || b.entity.physics.body !== 'dynamic') return false;
    const p = b.body.translation();
    this._grab = { id, body: b.body, target: [p.x, p.y, p.z] };
    return true;
  }

  moveGrabTarget(pos) {
    if (this._grab) this._grab.target = [pos[0], pos[1], pos[2]];
  }

  // 松手：vOverride 为指针轨迹推出的投掷速度（null=按住不动，保持当前速度=零操作继承/直掉）
  releaseGrab(vOverride) {
    const g = this._grab;
    if (!g) return null;
    this._grab = null;
    const v = g.body.linvel();
    if (vOverride) g.body.setLinvel({ x: vOverride[0], y: vOverride[1], z: vOverride[2] }, true);
    return [v.x, v.y, v.z];
  }

  grabState() {
    if (!this._grab) return null;
    const v = this._grab.body.linvel();
    const p = this._grab.body.translation();
    return { id: this._grab.id, target: [...this._grab.target], vel: [v.x, v.y, v.z], pos: [p.x, p.y, p.z] };
  }

  _stepGrab() {
    const g = this._grab;
    if (!g) return;
    if (!this.binds.has(g.id)) { this._grab = null; return; }
    const body = g.body;
    const p = body.translation();
    const kv = GRAB_BETA / FIXED_H;
    const wantX = (g.target[0] - p.x) * kv;
    const wantY = (g.target[1] - p.y) * kv;
    const wantZ = (g.target[2] - p.z) * kv;
    const m = body.mass() || 1;
    const dvMax = (GRAB_F_MAX * FIXED_H) / m;   // 沉感：重物每步可获得的 Δv 更小
    const v = body.linvel();
    const clamped = (want, cur) => Math.max(cur - dvMax, Math.min(cur + dvMax, want));
    body.setLinvel({ x: clamped(wantX, v.x), y: clamped(wantY, v.y), z: clamped(wantZ, v.z) }, true);
  }

  // ============ 运行态图钉（PL-12）：dynamic ⇄ fixed 切换，重置（rebuild）即消 ============
  togglePin(id) {
    const b = this.binds.get(id);
    if (!b || !b.body || b.entity.physics.body !== 'dynamic') return false;
    const pin = !this.pinned.has(id);
    if (pin) {
      b.body.setBodyType(this.RAPIER.RigidBodyType.Fixed, true);
      b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.pinned.add(id);
    } else {
      b.body.setBodyType(this.RAPIER.RigidBodyType.Dynamic, true);
      this.pinned.delete(id);
    }
    return pin;
  }

  pinState() { return [...this.pinned]; }

  // ============ 暂停态 gizmo 摆姿势（PL-14）：直接写物理体，不进文档/undo，重置即消 ============
  setLivePose(id, pos, rotEuler) {
    const b = this.binds.get(id);
    if (!b || !b.body) return false;
    b.body.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
    if (rotEuler) b.body.setRotation(quatFromEuler(this.RAPIER, [rotEuler[0], rotEuler[1], rotEuler[2]]), true);
    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this._invalidatePointChargeValidation();
    return true;
  }

  // ============ 运行态删除（PL-12）：只拆运行时，文档不动，重置即回 ============
  // 有 joint/attach 关联的体不允许（impulse joint 悬空会拖垮求解器），轻量拒绝。
  removeLive(id) {
    const b = this.binds.get(id);
    if (!b || !b.entity) return false;
    const e = b.entity;
    const linked = (e.joints && e.joints.length) || (Array.isArray(e.attach) && e.attach.length);
    if (linked || e.physics.gravitating) return false;
    for (const other of this._bindDocs ? this._bindDocs.entities : []) {
      if (other.joints && other.joints.some((j) => j.target === id)) return false;
      if (Array.isArray(other.attach) && other.attach.includes(id)) return false;
    }
    if (this._grab && this._grab.id === id) this._grab = null;
    if (b.body) this.world.removeRigidBody(b.body);
    if (b.mesh) {
      this.scene.remove(b.mesh);
      b.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    this.binds.delete(id);
    this.trails.delete(id);
    this.trailTimes.delete(id);
    this._fieldBinds = this._fieldBinds.filter((x) => x !== b);
    this._borisBinds = this._borisBinds.filter((x) => x !== b);
    this._detectorBinds = this._detectorBinds.filter((x) => x !== b);
    this._recomputeTransientForceFlags();
    this._invalidatePointChargeValidation();
    return true;
  }

  // ============ 运行态增量添加（PL-11）：直接建进现有世界，文档不动，重置即消 ============
  addLive(e) {
    if (!this.world) return false;
    const c = this._reg.getComponent(e.type);
    if (!c || c.isLink || c.isSensor || c.isMeasure || c.isViewpoint) return false;
    this._createEntity(e);
    this._recomputeTransientForceFlags();
    this._invalidatePointChargeValidation();
    return true;
  }



}

// 注册表通过独立 setter 注入，避免构造参数序依赖
export function attachRegistry(runtime, reg) { runtime._reg = reg; }

function quatFromEuler(RAPIER, rot) {
  const [x, y, z] = rot;
  const cx = Math.cos(x / 2), sx = Math.sin(x / 2);
  const cy = Math.cos(y / 2), sy = Math.sin(y / 2);
  const cz = Math.cos(z / 2), sz = Math.sin(z / 2);
  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz + sx * sy * cz,
    w: cx * cy * cz - sx * sy * sz,
  };
}

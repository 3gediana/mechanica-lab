// director.js —— 程序全权接管的「导演级运镜 + 时序校对」纯函数引擎
// 职责：
// 1. 根据场景几何与运动主平面（XY 立体滑坡/抛体/单摆 vs XZ 天体/二维碰撞 vs 多轨对比）挑选电影机位；
// 2. 用三阶 S 形缓动 + 球面弧线轨迹 + 速度提前量 + 微距呼吸绕拍实现 Tips 间的导演级运镜调度；
// 3. 把 Agent 创作或预置携带的时序节拍（事件/秒数/第 N 次）用物理探针真实时刻做无模型等待校准。

import { assessHelicalLayout, helicalTheory } from './em-helical.js';
import { assessParticleCollisionLayout, particleCollisionTheory } from './em-particle-collision.js';
import { assessExbDriftLayout, exbDriftTheory } from './em-exb-drift.js';
import { assessMagneticMirrorLayout, magneticMirrorTheory } from './em-magnetic-bottle.js';
import { assessCapacitorLayout, capacitorTheory } from './em-capacitor.js';
import { assessRutherfordLayout, rutherfordTheory } from './em-point-charge.js';
import { findMassSpectrometerLayout, fieldBox, lineBoxEntryDistance } from './em-mass-spec.js';
import { assessCyclotronLayout, cyclotronTheory } from './em-cyclotron.js';

export function evalCubicEase(u) {
  const t = Math.max(0, Math.min(1, Number(u) || 0));
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const quintic = t * t * t * (t * (t * 6 - 15) + 10);
  return 0.5 * (cubic + quintic);
}

export function analyzeSceneAxes(entities = []) {
  const dyn = entities.filter((e) => e && e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  const vis = entities.filter((e) => e && e.visible !== false);
  if (!vis.length) {
    return { plane: 'xy', center: [0, 0.8, 0], span: 3.0, isComparison: false };
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let hasCelestial = false;
  let hasSpinXZ = false;
  let maxVz = 0;
  let hasYMotion = false;
  const links = new Set();
  for (const e of vis) {
    const p = (e.transform && e.transform.pos) || [0, 0, 0];
    if (e.type === 'ground' && vis.length > 1) continue;
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]);
    if (e.type === 'celestial') hasCelestial = true;
    if (e.type === 'cylinder' && e.physics && e.physics.angvel && Math.abs(e.physics.angvel[1] || 0) > 0.2) hasSpinXZ = true;
    if (Array.isArray(e.attach)) for (const id of e.attach) links.add(id);
    if (Array.isArray(e.joints)) {
      links.add(e.id);
      for (const j of e.joints) if (j && j.target) links.add(j.target);
    }
    if (e.physics && e.physics.onPulley) links.add(e.id);
  }
  if (!Number.isFinite(minX)) {
    minX = -1; maxX = 1; minY = 0; maxY = 1.5; minZ = -1; maxZ = 1;
  }
  const dx = Math.max(0.4, maxX - minX);
  const dy = Math.max(0.4, maxY - minY);
  const dz = Math.max(0.2, maxZ - minZ);
  for (const e of dyn) {
    const v = (e.physics && e.physics.linvel) || [0, 0, 0];
    maxVz = Math.max(maxVz, Math.abs(v[2] || 0));
    if (Math.abs(v[1] || 0) > 0.2 || ((e.transform?.pos?.[1] || 0) > 0.85)) hasYMotion = true;
  }
  const unlinkedDyn = dyn.filter((e) => !links.has(e.id) && e.type !== 'celestial');
  const zOffsets = unlinkedDyn.map((e) => Math.abs((e.transform?.pos?.[2]) || 0));
  const laneSpread = unlinkedDyn.length >= 2 && zOffsets.some((z) => z > 0.25)
    && !unlinkedDyn.some((e) => Math.abs(e.physics?.linvel?.[2] || 0) > 0.15);
  const twoRopesParallel = dyn.length >= 2 && entities.filter((e) => e.type === 'rope').length === 2
    && !entities.some((e) => e.type === 'pulley');
  const ramps = entities.filter((e) => e.type === 'ramp');
  const curved = entities.filter((e) => e.type === 'curvedRamp');
  const hasTrack = entities.some((e) => e.type === 'track');
  const isComparison = !hasTrack && (laneSpread
    || (unlinkedDyn.length >= 2 && ramps.length === 0 && curved.length === 0 && maxVz < 0.1 && hasYMotion
      && unlinkedDyn.slice(1).some((b) => Math.hypot(
        (b.transform?.pos?.[0] || 0) - (unlinkedDyn[0].transform?.pos?.[0] || 0),
        (b.transform?.pos?.[2] || 0) - (unlinkedDyn[0].transform?.pos?.[2] || 0),
      ) > 0.65))
    || twoRopesParallel);

  let plane = 'xy';
  if (hasCelestial || hasSpinXZ) plane = 'xz';
  else if (!isComparison && maxVz > 0.35 && dz > 0.5) plane = 'xz';

  const center = [(minX + maxX) / 2, Math.max(0.25, (minY + maxY) / 2), (minZ + maxZ) / 2];
  const span = Math.max(1.2, Math.hypot(dx, dy, dz));
  return { plane, center, span, xSpan: dx, ySpan: dy, zSpan: dz, isComparison };
}

function wrapAngleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// ============ O-002 焦点契约：运动包络 / 安全区适配 / 诚实调度（纯函数） ============

function _entHalfSize(e) {
  const p = (e && e.params) || {};
  if (p.radius) return p.radius;
  if (p.r) return p.r;
  const hx = Math.max(p.sx || 0, p.sy || 0, p.sz || 0, p.width || 0, p.height || 0, p.depth || 0, p.length || 0);
  return Math.max(0.12, hx * 0.5);
}

// 逐轴半尺寸：长条物体（斜坡/轨道/木板）不在纵深/竖直方向被均匀 padding 夸大
function _entHalf3(e) {
  const p = (e && e.params) || {};
  if (p.radius || p.r) { const r = p.radius || p.r; return [r, r, r]; }
  if (e && e.type === 'ramp') {
    const L = p.length || 1.6, H = p.height || 0.8, W = p.width || 0.5;
    return [Math.hypot(L, H) * 0.5, H * 0.5 + 0.08, W * 0.5];
  }
  const sx = (p.sx || p.width || p.length || 0.3) * 0.5;
  const sy = (p.sy || p.height || 0.3) * 0.5;
  const sz = (p.sz || p.depth || p.width || 0.3) * 0.5;
  return [Math.max(0.1, sx), Math.max(0.1, sy), Math.max(0.1, sz)];
}

function _boxPush3(box, x, y, z, h3, pad = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  box.min[0] = Math.min(box.min[0], x - h3[0] - pad); box.max[0] = Math.max(box.max[0], x + h3[0] + pad);
  box.min[1] = Math.min(box.min[1], y - h3[1] - pad); box.max[1] = Math.max(box.max[1], y + h3[1] + pad);
  box.min[2] = Math.min(box.min[2], z - h3[2] - pad); box.max[2] = Math.max(box.max[2], z + h3[2] + pad);
  box.n++;
}

function _boxPush(box, x, y, z, pad = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  box.min[0] = Math.min(box.min[0], x - pad); box.max[0] = Math.max(box.max[0], x + pad);
  box.min[1] = Math.min(box.min[1], y - pad); box.max[1] = Math.max(box.max[1], y + pad);
  box.min[2] = Math.min(box.min[2], z - pad); box.max[2] = Math.max(box.max[2], z + pad);
  box.n++;
}

function _newBox() {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], n: 0 };
}

function _boxFinish(box) {
  if (!box.n) return null;
  const center = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  const dx = box.max[0] - box.min[0], dy = box.max[1] - box.min[1], dz = box.max[2] - box.min[2];
  return { min: box.min, max: box.max, center, span: Math.max(0.6, Math.hypot(dx, dy, dz)), xSpan: dx, ySpan: dy, zSpan: dz };
}

/**
 * 运动包络（静态解析 + 精确运动学外推）：取景不再只看初始一帧。
 * 覆盖三类可解析预测的运动范围：
 * 1) 绳/杆约束球：锚点 + 绳长 L 的摆动可达域（能量顶点截断）——竖直圆环/单摆/牛顿摆
 *    球飞到绳圆顶点也不出画，正是 A-06 vertCircle/pendulum 出画的根治；
 * 2) 滑轮配对：竖直行程对称包络（绳行程到端）——阿特伍德类；
 * 3) 自由体：重力精确弹道外推（落地钳到地面顶面、滚到地面边缘即止）——抛体/滚行。
 * 返回 { min, max, center, span, floorY, groundXZ } 或 null（无可见实体）。
 * floorY=最低地面顶面 y；若场景没有 ground 但有 waveFloor，则语义化为该有限波浪支撑
 * 的安全兜底盆顶面——waveRoad 球滚出波纹路面/兜底盆后下坠，必须能被判“离世”，
 * 否则 terminal end 永远没有物理出口。包络本身不含无限坠落段。
 */
export function motionEnvelope(entities = [], opts = {}) {
  const g = Math.abs(Number(opts.gravity) || 9.81) || 9.81;
  const horizon = Math.max(0.8, Number(opts.horizon) || 2.8);
  const vis = (entities || []).filter((e) => e && e.visible !== false);
  if (!vis.length) return null;
  const byId = new Map(vis.map((e) => [e.id, e]));
  const box = _newBox();
  let floorY = null;
  let gXZ = null;   // 主地面 xz 范围（滚行外推边界）
  for (const e of vis) {
    if (e.type !== 'ground') continue;
    const p = (e.transform && e.transform.pos) || [0, 0, 0];
    const topY = p[1] + ((e.params && e.params.sy) || 0.1) / 2;
    if (floorY == null || topY < floorY) floorY = topY;
    const hx = ((e.params && e.params.sx) || 10) / 2;
    const hz = ((e.params && e.params.sz) || 10) / 2;
    if (!gXZ || hx * hz > (gXZ.hx * gXZ.hz)) gXZ = { cx: p[0], cz: p[2], hx, hz, topY };
  }
  // 无 ground 的有限波浪支撑场景：registry 的 waveFloor 除波纹 trimesh 外还有一个
  // 防漏兜底盆（halfX=sx*0.8, halfZ=sz*1.5, centerY=-(amp*1.35+0.06), halfH=0.05）。
  // 教学语义上它就是最后支撑面；球越过波纹路/兜底盆边界并低于该面 0.5m 后算离世。
  // 这不是写死 waveRoad 时间，而是从生产碰撞几何同源推导的 terminal 条件。
  if (floorY == null) {
    for (const e of vis) {
      if (e.type !== 'waveFloor' || e.physics?.body === 'dynamic') continue;
      const p = (e.transform && e.transform.pos) || [0, 0, 0];
      const amp = Number(e.params?.waveAmp ?? 0.05);
      const sx = Number(e.params?.sx ?? 6);
      const sz = Number(e.params?.sz ?? 1.6);
      const topY = p[1] - (amp * 1.35 + 0.06) + 0.05;
      if (floorY == null || topY < floorY) floorY = topY;
      const hx = sx * 0.8, hz = sz * 1.5;
      if (!gXZ || hx * hz > (gXZ.hx * gXZ.hz)) gXZ = { cx: p[0], cz: p[2], hx, hz, topY };
    }
  }
  const posOf = (e) => (e.transform && Array.isArray(e.transform.pos)) ? e.transform.pos : [0, 0, 0];
  // 1) 全体可见非地面实体的初始位（逐轴尺寸 padding）——装置本体永远入画
  for (const e of vis) {
    if (e.type === 'ground') continue;
    if (e.type === 'rope' || e.type === 'spring') continue;   // 连接件两端点已覆盖
    const p = posOf(e);
    _boxPush3(box, p[0], p[1], p[2], _entHalf3(e), 0.1);
  }
  // 2) 绳/杆约束球的摆动可达域：一端固定/另一端动态
  for (const e of vis) {
    if ((e.type !== 'rope' && e.type !== 'rod') || !Array.isArray(e.attach) || e.attach.length !== 2) continue;
    const eA = byId.get(e.attach[0]);
    const eB = byId.get(e.attach[1]);
    if (!eA || !eB) continue;
    const dynA = eA.physics && eA.physics.body === 'dynamic';
    const dynB = eB.physics && eB.physics.body === 'dynamic';
    if (dynA === dynB) continue;   // 双动（耦合摆）或无动：由初始位+在线包络覆盖
    const ball = dynA ? eA : eB;
    const anchor = dynA ? eB : eA;
    const pa = posOf(anchor), pb = posOf(ball);
    const dist0 = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    const L = Math.max(0.3, (e.params && e.params.length) || dist0);
    const r = _entHalfSize(ball);
    const lv = (ball.physics && ball.physics.linvel) || [0, 0, 0];
    const v2 = lv[0] * lv[0] + lv[1] * lv[1] + lv[2] * lv[2];
    // 能量顶点：全部动能转势能的最高可达高度；绳圆几何顶截断
    const yCeilEnergy = pb[1] + v2 / (2 * g);
    const yTop = Math.min(pa[1] + L, Math.max(pb[1], yCeilEnergy));
    const yBot = Math.min(pb[1], pa[1] - L);
    // 水平可达半径：绳圆在 yTop 高度处的水平投影半径（几何恒等：xHalf² + (anchorY - yTop)² = L²）
    const drop = Math.max(-L, Math.min(L, pa[1] - yTop));
    const reach = Math.sqrt(Math.max(0, L * L - drop * drop));
    const hHalf = Math.max(Math.abs(pb[0] - pa[0]), Math.abs(pb[2] - pa[2]), reach) + r + 0.1;
    _boxPush(box, pa[0] - hHalf, yTop + r + 0.06, pa[2] - hHalf, 0);
    _boxPush(box, pa[0] + hHalf, yBot - r - 0.08, pa[2] + hHalf, 0);
  }
  // 3) 滑轮配对：绳行程对称包络（重球下行到端 / 轻球上行到轮）
  const pulleyIds = new Set();
  for (const e of vis) {
    if (e.physics && e.physics.onPulley && e.physics.body === 'dynamic') pulleyIds.add(e.physics.onPulley);
  }
  for (const pid of pulleyIds) {
    const pl = byId.get(pid);
    if (!pl) continue;
    const balls = vis.filter((e) => e.physics && e.physics.onPulley === pid && e.physics.body === 'dynamic');
    if (balls.length !== 2) continue;
    const pp = posOf(pl);
    const R = (pl.params && pl.params.radius) || 0.3;
    const bot = pp[1] - R;
    const ys = balls.map((b) => posOf(b)[1]);
    const xs = balls.map((b) => posOf(b)[0]).concat(pp[0]);
    // 绳长常数 C = y1+y2 守恒：一侧升到轮底 bot 即止（行程到端定格），另一侧降到 C−bot
    const C = ys[0] + ys[1];
    const yEndLow = Math.min(Math.min(...ys), C - bot);
    const yEndHigh = Math.max(Math.max(...ys), bot);
    const rBall = Math.max(...balls.map((b) => _entHalfSize(b)));
    _boxPush(box, Math.min(...xs) - rBall - 0.2, yEndLow - rBall - 0.1, pp[2] - 0.5, 0);
    _boxPush(box, Math.max(...xs) + rBall + 0.2, yEndHigh + rBall + 0.1, pp[2] + 0.5, 0);
  }
  // 4) 自由动态体的精确弹道外推（不预测碰撞/反弹——那些由在线包络诚实补录）
  for (const e of vis) {
    if (!e.physics || e.physics.body !== 'dynamic') continue;
    if ((e.physics.linvel || []).every((v) => Math.abs(v) < 0.3)) continue;
    const attached = vis.some((x) => (x.type === 'rope' || x.type === 'rod' || x.type === 'spring')
      && Array.isArray(x.attach) && x.attach.includes(e.id));
    if (attached || e.physics.onPulley || e.physics.onTrack) continue;
    const p0 = posOf(e);
    const v0 = [...(e.physics.linvel || [0, 0, 0])];
    const r = _entHalfSize(e);
    const restY = floorY != null ? floorY + r : null;
    const dt = 0.16;
    let px = p0[0], py = p0[1], pz = p0[2];
    let vx = v0[0], vy = v0[1], vz = v0[2];
    for (let t = dt; t <= horizon + 1e-9; t += dt) {
      px += vx * dt; pz += vz * dt;
      py += vy * dt; vy -= g * dt;
      if (restY != null && py < restY) { py = restY; vy = 0; }   // 落地钳制（滑行，不估摩擦）
      // 滚出/飞出地面范围即止：之后的无限坠落不属于教学取景
      if (gXZ && (Math.abs(px - gXZ.cx) > gXZ.hx + 0.4 || Math.abs(pz - gXZ.cz) > gXZ.hz + 0.4)) break;
      if (floorY == null && py < p0[1] - 12) break;
      _boxPush(box, px, py, pz, r + 0.1);
    }
  }
  const fin = _boxFinish(box);
  if (!fin) return null;
  fin.floorY = floorY;
  fin.groundXZ = gXZ;
  return fin;
}

/**
 * 安全取景区适配距离：把包围盒完整放进「扣除界面遮挡后的可见舞台」所需的相机距离下限。
 * marginX/marginY=被 HUD 遮挡的帧幅比例（横/纵各自合计）；fit 是下限不是目标值——
 * 主体小则既有美学机位不变，只有“取景过紧必出画/必被遮”时才把相机拉远。
 */
export function fitDistanceForBox(box, opts = {}) {
  if (!box || !Array.isArray(box.min) || !Array.isArray(box.max)) return 0;
  const fovDeg = Number(opts.fovDeg) || 42;
  const aspect = Math.max(0.6, Number(opts.aspect) || 1.6);
  const marginX = Math.max(0, Math.min(0.6, Number(opts.marginX) || 0));
  const marginY = Math.max(0, Math.min(0.6, Number(opts.marginY) || 0));
  const pad = (opts.pad != null && Number.isFinite(Number(opts.pad))) ? Number(opts.pad) : 0.3;
  const hx = (box.max[0] - box.min[0]) / 2;
  const hy = (box.max[1] - box.min[1]) / 2;
  const hz = (box.max[2] - box.min[2]) / 2;
  const horizHalf = hx + hz * 0.45;          // 浅方位角下 z 纵深部分投影到横向
  const tanHf = Math.tan((fovDeg * Math.PI / 180) / 2);
  const distV = hy / Math.max(0.08, tanHf * (1 - marginY));
  const distH = horizHalf / Math.max(0.08, tanHf * aspect * (1 - marginX));
  return Math.max(distV, distH) + hz * 0.5 + pad;
}

/**
 * 诚实定时调度（A-05 根治）：物理时刻不可被卡片停留改写。
 * 每个到点的 at 节点每帧only三态：
 *  - fire：在迟到预算内且无防踩踏冲突 → 立即触发（卡片=此刻真实状态）
 *  - wait：防踩踏窗口内（上一卡片刚发） → 等下一帧，时刻表不变
 *  - skip：迟到超过 lateness 预算 → 诚实跳过（绝不让“上滑减速”卡在物块静止后播出）
 * 任何路径都不改写 atSec。
 */
export function decideAtTipAction({ atSec = 0, teachT = 0, nowMs = 0, lastTipStartMs = 0, minGapMs = 1250, lateness = 0.8 } = {}) {
  if (!(atSec > 0) || teachT < atSec) return 'pending';
  const late = teachT - atSec;
  if (late > lateness) return 'skip';
  if (lastTipStartMs > 0 && (nowMs - lastTipStartMs) < minGapMs) return 'wait';
  return 'fire';
}

// ============ O-002 end 语义诚实化（纯函数 sentinel） ============
// 不再有“无条件 6s 谢幕”。end 只能由三类物理/剧本事实触发：
//  1) terminal：全部离世，或全部在世主体【持续】低速+低角速度且受支撑；
//  2) unbounded/translational：剧本核心节点完成后，终端后效真实展开（位移/分离）；
//  3) periodic：核心节点完成后，等到下一个有意义运动节拍（完整/半程往返、相位闭合）。
// 静止判据显式带持续窗与角速度，弹簧折返的单帧 v≈0 不构成 early-end。
export function classifyMotionRegime(entities = []) {
  const ents = (entities || []).filter((e) => e && e.visible !== false);
  const dyn = ents.filter((e) => e.physics && e.physics.body === 'dynamic');
  const springOscillates = (sp) => {
    if (!sp || sp.type !== 'spring' || Number(sp.params?.damping ?? 0.5) > 0.05 || !Array.isArray(sp.attach)) return false;
    const attached = new Set(sp.attach);
    const attachedDyns = ents.filter((e) => attached.has(e.id) && e.physics?.body === 'dynamic');
    const freeDyns = ents.filter((e) => !attached.has(e.id) && e.physics?.body === 'dynamic');
    // 弹簧发射器不是振子：轻推板挂在弹簧上、主抛体自由分离（springGun）
    const launcher = attachedDyns.some((e) => Number(e.physics?.mass ?? 1) <= 0.08) && freeDyns.length > 0;
    return !launcher;
  };
  const ropeLinked = ents.some((e) => e.type === 'rope' && Array.isArray(e.attach) && e.attach.length === 2);
  const jointed = ents.some((e) => Array.isArray(e.joints) && e.joints.length > 0);
  const celestial = ents.some((e) => e.type === 'celestial' || e.type === 'bowl');
  const springy = ents.some(springOscillates);
  const spinning = dyn.some((e) => Math.hypot(...(e.physics?.angvel || [0, 0, 0])) > 0.4);
  // O-006：hybrid-rigid 陀螺的 physics.angvel 初值是零，真实自转/进动在独立积分态；
  // 只要声明了支点与自转，它就是无界周期回转系统，end 等核心节点后的绕支点相位节拍。
  const gyroscopic = dyn.some((e) => e.type === 'gyroscope' && Number.isFinite(Number(e.params?.spinRate)) && Number(e.params?.spinRate) > 0.01 && e.params?.pivotSupport);
  // Boris 带电粒子在匀强磁场中是无界回旋/半圆链；它没有 Rapier angvel，
  // 若按 translational aftermath 会在核心卡片后 0.55s 误收官。速度符号折返
  // 由 sentinel 的通用周期节拍测量，仍不是定时 end。
  const cyclotronic = dyn.some((e) => Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0)
    && ents.some((e) => e.type === 'field' && e.params?.field === 'magnetic' && e.params?.enabled !== false)
    && ents.some((e) => e.type === 'field' && e.params?.field === 'electric' && e.params?.enabled !== false && e.params?.time);
  // 纯磁场单 Boris 粒子的 v∥=0 退化是真实无界平面圆：它没有 Rapier 关节/绳，
  // 若仍按 terminal 静止等待，end 会永远不发。只把「平面圆」列入周期保护；
  // v∥≠0 的 canonical 螺旋若带出场屏仍以真实命中/吸收为 terminal，关 B/零 B 不在此列。
  const chargedDyn = dyn.filter((e) => Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  const magLive = ents.filter((e) => e.type === 'field' && e.params?.field === 'magnetic' && e.params?.enabled !== false
    && Math.hypot(...(e.params?.vector || [0, 0, 0])) > 1e-9);
  const elecLive = ents.filter((e) => e.type === 'field' && e.params?.field === 'electric' && e.params?.enabled !== false);
  let planarBoris = false;
  if (!cyclotronic && chargedDyn.length === 1 && magLive.length === 1 && elecLive.length === 0) {
    const Bv = magLive[0].params.vector || [0, 0, 0];
    const bm = Math.hypot(...Bv);
    const v = chargedDyn[0].physics?.linvel || [0, 0, 0];
    const sp = Math.hypot(...v);
    const vpar = bm > 1e-9 ? (v[0] * Bv[0] + v[1] * Bv[1] + v[2] * Bv[2]) / bm : 0;
    planarBoris = sp > 1e-6 && Math.abs(vpar) <= Math.max(1e-5, sp * 1e-4);
  }
  // E×B 漂移是「无界平移 + 回旋调制」复合运动。它永不静止、永不离开世界，
  // 不能用 terminal aftermath 0.55s 抢收官；end 由 measurementTerminal 的显式测量窗裁决。
  // 必须看磁场开关/矢量：关 B 负向只剩 qE 加速并在出场后惯性直进，绝不能因实体仍存在
  // 而被误归为回旋周期场景；关 E 则仍是纯磁回旋负向，可以继续走周期保护。
  const exbDrift = chargedDyn.length >= 3
    && magLive.length >= 1
    && ents.some((e) => e.type === 'field' && e.params?.field === 'electric')
    && /exbDrift|E×B漂移|交叉电磁场漂移/i.test((ents || []).map((e) => e.name || '').join(' '));
  let magneticMirror = false;
  const bottleEnt = ents.find((e) => e.type === 'field' && e.params?.field === 'magnetic' && e.params?.profile?.kind === 'quadraticMagneticBottleX');
  if (chargedDyn.length === 1 && bottleEnt && bottleEnt.params?.enabled !== false) {
    const bp = bottleEnt.params;
    const b0 = Math.abs(Number(bp.vector?.[0]) || 0);
    const kk = Math.max(0, Number(bp.profile?.curvatureK) || 0);
    const vv = chargedDyn[0].physics?.linvel || [0, 0, 0];
    const sp = Math.hypot(vv[0] || 0, vv[1] || 0, vv[2] || 0);
    const vperp = Math.hypot(vv[1] || 0, vv[2] || 0);
    const he = bp.bounds?.halfExtents || [0, 0, 0];
    const pitch2 = sp > 1e-9 ? (vperp * vperp) / (sp * sp) : 0;
    const bend = b0 + kk * he[0] * he[0];
    const bmirror = pitch2 > 1e-12 ? b0 / pitch2 : Infinity;
    const xm = kk > 1e-12 && Number.isFinite(bmirror) ? Math.sqrt(Math.max(0, (bmirror - b0) / kk)) : Infinity;
    // 只有「启用、k>0、有垂直分量且近轴镜点确实在端盖内」才是无界往复磁镜。
    // k=0/关B/损失锥绝不能被套进 periodicUnbounded，否则负向粒子已经穿端逃逸，
    // sentinel 仍会永远等待不存在的折返节拍。
    magneticMirror = b0 > 1e-9 && kk > 1e-12 && vperp > 1e-6 && xm < he[0] && pitch2 > b0 / Math.max(bend, 1e-12);
  }
  const periodicUnbounded = celestial || ropeLinked || jointed || springy || spinning || gyroscopic || cyclotronic || planarBoris || exbDrift || magneticMirror;
  return {
    periodicUnbounded,
    oscillatory: ropeLinked || jointed || springy || celestial,
    orbital: celestial || spinning || gyroscopic || planarBoris || ents.some((e) => e.type === 'rope'),
    reasons: [
      celestial ? 'celestial/bowl' : '', ropeLinked ? 'rope' : '', jointed ? 'joint' : '',
      springy ? 'undamped-spring' : '', spinning ? 'angular-velocity' : '', gyroscopic ? 'gyroscope-precession' : '',
      planarBoris ? 'pure-magnetic-planar-boris' : '', exbDrift ? 'exb-drift-measurement' : '',
      magneticMirror ? 'magnetic-mirror-reflection-beats' : '',
    ].filter(Boolean),
    dynamicCount: dyn.length,
  };
}

export function createEndSentinel() {
  return {
    stillSec: new Map(),       // id -> 连续受支撑静止秒数（瞬时速零立即清零）
    everMoving: new Set(),
    coreSince: null,
    corePos: new Map(),
    kin: new Map(),            // id -> 速度符号/相位追踪状态
    maxAftermathTravel: 0,
    firstPos: new Map(),       // id -> 首轮位置（descent 水平行程判据）
    maxY: new Map(),           // id -> 最高 y（下落/下坡完成判据）
    descentDone: new Map(),    // id -> 已回到低位支撑面
    relStillSec: new Map(),    // pairKey -> 接触对相对速度持续为零秒数
    inertialVel: new Map(),    // id -> 惯性直线证据窗起点速度（仅显式开启的负向场景）
    inertialSec: new Map(),    // id -> 速度方向/大小持续不变秒数
    last: null,
  };
}

function _endKin(state, id) {
  let k = state.kin.get(id);
  if (!k) {
    k = { domAxis: 0, domAbs: 0, sign: 0, beats: 0, angDomAxis: 1, angDomAbs: 0, angSign: 0, angBeats: 0, skipNextBeat: false, lastAngleVec: null, phaseAcc: 0, phaseReady: false };
    state.kin.set(id, k);
  }
  return k;
}

function _norm3(v) {
  return Math.hypot(v?.[0] || 0, v?.[1] || 0, v?.[2] || 0);
}
function _dot3(a, b) { return (a?.[0] || 0) * (b?.[0] || 0) + (a?.[1] || 0) * (b?.[1] || 0) + (a?.[2] || 0) * (b?.[2] || 0); }
function _cross3(a, b) {
  return [
    (a?.[1] || 0) * (b?.[2] || 0) - (a?.[2] || 0) * (b?.[1] || 0),
    (a?.[2] || 0) * (b?.[0] || 0) - (a?.[0] || 0) * (b?.[2] || 0),
    (a?.[0] || 0) * (b?.[1] || 0) - (a?.[1] || 0) * (b?.[0] || 0),
  ];
}
function _sub3(a, b) { return [(a?.[0] || 0) - (b?.[0] || 0), (a?.[1] || 0) - (b?.[1] || 0), (a?.[2] || 0) - (b?.[2] || 0)]; }
function _scale3(a, s) { return [(a?.[0] || 0) * s, (a?.[1] || 0) * s, (a?.[2] || 0) * s]; }
function _unit3(a) { const n = _norm3(a); return n > 1e-12 ? _scale3(a, 1 / n) : null; }
function _num(x, n = 2) { return Number.isFinite(Number(x)) ? Number(x).toFixed(n) : '—'; }
function _planeTime(pos, vel, planePos) {
  const vv = _dot3(vel, vel);
  if (!(vv > 1e-12)) return null;
  const t = _dot3(_sub3(planePos, pos), vel) / vv;
  return t > 0 ? t : null;
}
// 外部 inverse-square 斥力轨道的径向时间积分。rMin 已来自同一能量/角动量账；
// 只用于排导演观察窗，绝不回写轨迹或测量值。被积函数在转折点奇异，端点半开并做
// 小量夹取；80 段 Simpson 对教学尺度误差远低于 120Hz 仿真步。
function _radialInboundTime(r0, rMin, energySpec, angularMomSpec, alpha) {
  if (!(r0 > rMin) || !(angularMomSpec >= 0) || !Number.isFinite(alpha)) return null;
  const f = (r) => {
    const v2 = 2 * (energySpec - alpha / r - (angularMomSpec * angularMomSpec) / (2 * r * r));
    return 1 / Math.sqrt(Math.max(v2, 1e-10));
  };
  // 转折点处径向速度平方根奇异但积分有限；端点 Simpson 会被人工夹取放大。
  // 中点规则天然避开奇异端点，对该可积奇异性稳定收敛。
  const n = 320, h = (r0 - rMin) / n;
  let s = 0;
  for (let i = 0; i < n; i++) s += f(rMin + h * (i + 0.5));
  return s * h;
}
export function rutherfordRadialInboundTime(r0, rMin, energySpec, angularMomSpec, alpha) {
  return _radialInboundTime(r0, rMin, energySpec, angularMomSpec, alpha);
}
export function rutherfordEventTimes(layout, th) {
  return _rutherfordEventTimes(layout, th);
}
function _rutherfordEventTimes(layout, th) {
  if (!layout?.beam || !th || th.repulsive !== true || !(th.closestDistance > 0)) return null;
  const r0 = th.initialRadius;
  const lSpec = Math.abs(th.angularMomentum || 0) / Math.max(th.m, 1e-30);
  const tIn = _radialInboundTime(r0, th.closestDistance, th.totalSpecificEnergy, lSpec, th.alpha);
  if (!(tIn > 0)) return null;
  const farNeed = Math.max(2.15, th.closestDistance * 2.6, (layout.derived?.a || 0) * 8);
  const rOut = Math.min(r0, farNeed);
  const tOutLeg = rOut > th.closestDistance
    ? _radialInboundTime(rOut, th.closestDistance, th.totalSpecificEnergy, lSpec, th.alpha)
    : 0;
  const tOut = tIn + Math.max(0, tOutLeg || 0);
  return {
    periapsis: tIn,
    outgoingFar: Math.max(tOut + 0.18, tIn + 0.42),
    audit: Math.max(tOut + 0.72, tIn + 0.92),
  };
}

/**
 * 喂入一帧动态体运动状态并评估 end 是否可发。
 * samples: [{id,pos:[x,y,z],vel,angvel,outOfWorld,supported,measured}]
 * ctx: {teachT,coreDone,periodicUnbounded,explicitEarliest,minT,stillWindowSec}
 * 返回 {shouldEnd,reason,...诊断}；本函数不缓存上下文之外隐藏状态，便于单测重放。
 */
export function updateEndSentinel(state, samples = [], ctx = {}) {
  if (!state) throw new Error('updateEndSentinel 需要 createEndSentinel() 状态');
  const dt = Math.max(0, Number(ctx.dt) || 0);
  const teachT = Number(ctx.teachT) || 0;
  const linEps = ctx.linEps ?? 0.08;
  const angEps = ctx.angEps ?? 0.18;
  const stillWindowSec = ctx.stillWindowSec ?? 0.55;
  const minT = ctx.minT ?? 1.0;
  const list = samples.filter((s) => s && s.id);
  let inWorld = 0;
  let settledCount = 0;
  let movingCount = 0;
  let supportedCount = 0;

  for (const s of list) {
    const v = s.vel || [0, 0, 0];
    const sp = _norm3(s.vel);
    const asp = _norm3(s.angvel);
    if (sp > 0.25 || asp > 0.5) state.everMoving.add(s.id);
    if (!s.outOfWorld) {
      inWorld++;
      const supported = !!s.supported;
      if (supported) supportedCount++;
      const stillNow = supported && sp <= linEps && asp <= angEps;
      const sec = stillNow ? (state.stillSec.get(s.id) || 0) + dt : 0;
      state.stillSec.set(s.id, sec);
      if (sp > linEps || asp > angEps) movingCount++;
      if (sec >= stillWindowSec) settledCount++;
    } else {
      state.stillSec.set(s.id, 0);
    }

    // 显式开启的惯性直线证据窗：只用于「关 B/零 B 负向对照」这类物理结论
    // 本身就是匀速直线的场景。比较的是窗口起点速度（不是相邻帧差分），
    // 因而微小累积转向/加速不会靠数值噪声蒙混成直线证据。
    if (ctx.inertialTerminal === true || ctx.measurementUniformDrift === true) {
      if (!s.outOfWorld && sp > (ctx.inertialSpeedMin ?? 0.2)) {
        const prev = state.inertialVel.get(s.id);
        let ok = false;
        if (prev && prev.sp > 1e-9) {
          const speedRel = Math.abs(sp - prev.sp) / Math.max(prev.sp, 1e-9);
          const dot = (v[0] * prev.v[0] + v[1] * prev.v[1] + v[2] * prev.v[2]) / Math.max(sp * prev.sp, 1e-12);
          ok = speedRel <= (ctx.inertialSpeedRelTol ?? 0.01) && dot >= Math.cos(ctx.inertialDirTolRad ?? 0.015);
        }
        if (!prev || !ok) {
          state.inertialVel.set(s.id, { v: [...v], sp });
          state.inertialSec.set(s.id, 0);      // 本帧只是新窗口基线，不能白送 dt
        } else {
          state.inertialSec.set(s.id, (state.inertialSec.get(s.id) || 0) + dt);
        }
      } else {
        state.inertialVel.delete(s.id);
        state.inertialSec.set(s.id, 0);
      }
    } else {
      state.inertialVel.delete(s.id);
      state.inertialSec.set(s.id, 0);
    }

    // 主 descent/跑道完成：从高位（或高抛）出发、回到世界低位支撑面，且有真实水平行程。
    // 这是「落体已落地 / 竞速体已到达坡底」的物理 terminal，不计落地后理想滚动永动。
    if (Array.isArray(s.pos)) {
      if (!state.firstPos.has(s.id)) state.firstPos.set(s.id, [...s.pos]);
      state.maxY.set(s.id, Math.max(state.maxY.get(s.id) ?? -Infinity, s.pos[1]));
      const fy = Number.isFinite(Number(s.floorY)) ? Number(s.floorY) : null;
      if (fy != null) {
        const r = Number.isFinite(Number(s.radius)) ? Number(s.radius) : 0.12;
        const lowY = fy + r;
        if ((state.maxY.get(s.id) ?? -Infinity) > lowY + 0.22 && s.pos[1] <= lowY + 0.14) {
          state.descentDone.set(s.id, true);
        }
      }
    }

    // 运动节拍追踪：折返=主导速度分量符号翻转；回转=绕轨道中心的累计相位。
    const k = _endKin(state, s.id);
    const ax = [Math.abs(v[0] || 0), Math.abs(v[1] || 0), Math.abs(v[2] || 0)];
    const domNow = ax[0] >= ax[1] && ax[0] >= ax[2] ? 0 : (ax[1] >= ax[2] ? 1 : 2);
    if (ax[domNow] > k.domAbs * 1.15 || (k.domAbs < 0.05 && ax[domNow] > 0.12)) {
      k.domAxis = domNow;
      k.domAbs = ax[domNow];
      k.sign = 0;
    }
    const vc = v[k.domAxis] || 0;
    if (Math.abs(vc) > 0.16) {
      const sg = vc > 0 ? 1 : -1;
      if (k.sign && sg !== k.sign) {
        if (state.coreSince != null) {
          if (k.skipNextBeat) k.skipNextBeat = false;
          else k.beats++;
        }
      }
      k.sign = sg;
    }
    // 纯定轴扭转/摆动的主体线速度可为零（支点过质心），如果只追平动符号，
    // end sentinel 永远不会看到折返节拍。这里用 solver 真实角速度主导轴的符号翻转
    // 计「角运动折返」；它不驱动运动，只用于收尾时机判定。陀螺单向进动不变号，
    // 仍由轨道相位闭合通道承担，不会被误判成扭转振子。
    const w = s.angvel || [0, 0, 0];
    const wa = [Math.abs(w[0] || 0), Math.abs(w[1] || 0), Math.abs(w[2] || 0)];
    const wdomNow = wa[0] >= wa[1] && wa[0] >= wa[2] ? 0 : (wa[1] >= wa[2] ? 1 : 2);
    if (wa[wdomNow] > k.angDomAbs * 1.15 || (k.angDomAbs < 0.05 && wa[wdomNow] > 0.12)) {
      k.angDomAxis = wdomNow;
      k.angDomAbs = wa[wdomNow];
      k.angSign = 0;
    }
    const wc = w[k.angDomAxis] || 0;
    if (Math.abs(wc) > 0.16 && sp < 0.12) {
      const sg = wc > 0 ? 1 : -1;
      if (k.angSign && sg !== k.angSign) {
        if (state.coreSince != null) {
          if (k.skipNextBeat) k.skipNextBeat = false;
          else k.angBeats++;
        }
      }
      k.angSign = sg;
    }
    if (Array.isArray(s.pos) && Array.isArray(s.orbitCenter)) {
      const rv = [s.pos[0] - s.orbitCenter[0], s.pos[1] - s.orbitCenter[1], s.pos[2] - s.orbitCenter[2]];
      const rl = _norm3(rv);
      if (rl > 0.08 && sp > 0.20) {
        if (k.lastAngleVec) {
          const a = rv, b = k.lastAngleVec;
          const ab = _norm3(a) * _norm3(b);
          if (ab > 1e-8) {
            const cos = Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / ab));
            const dphi = Math.acos(cos);
            // 单帧钳制防 mesh 瞬移/重置造假；物理上 120Hz+0.25x 采样不会超此量
            if (state.coreSince != null && dphi < 0.35) k.phaseAcc += dphi;
          }
        }
        k.lastAngleVec = rv;
      }
      if (k.phaseAcc >= (ctx.orbitalClosureRad ?? Math.PI)) k.phaseReady = true;
    }

    // 磁镜轴向反射节拍：回旋会让主导速度轴在 x/y/z 间切换，通用 domAxis 符号追踪
    // 会把回旋相位误当作轴切换。这里显式锁定磁瓶轴 x 的 v∥≈vx 符号反转。
    if (ctx.mirrorTerminal === true) {
      const vx = v[0] || 0;
      if (Math.abs(vx) > (ctx.mirrorSpeedEps ?? 0.12)) {
        const sg = vx > 0 ? 1 : -1;
        if (k.mirrorSign && sg !== k.mirrorSign && state.coreSince != null) k.mirrorBeats = (k.mirrorBeats || 0) + 1;
        k.mirrorSign = sg;
      }
    }
  }

  const allGone = list.length > 0 && inWorld === 0;
  const allSettled = inWorld > 0 && settledCount >= inWorld && movingCount === 0;
  const byId = new Map(list.map((x) => [x.id, x]));
  let horizontalTravel = 0;
  for (const s of list) {
    const p0 = state.firstPos.get(s.id);
    if (p0 && Array.isArray(s.pos)) horizontalTravel = Math.max(horizontalTravel, Math.hypot(s.pos[0] - p0[0], s.pos[2] - p0[2]));
  }
  const activeDescent = list.filter((x) => !x.outOfWorld);
  const descentComplete = activeDescent.length > 0
    && activeDescent.every((x) => state.descentDone.get(x.id) === true)
    && horizontalTravel >= (ctx.descentTravel ?? 0.45);
  // 接触对相对平衡：blockOnBlock 这类光滑地面场景的 terminal 不是绝对静止，
  // 而是叠放接触对相对速度持续为零后共同匀速；瞬时碰撞不会累计持续窗。
  let relativeEquilibrium = false;
  const seenPairs = new Set();
  for (const s of list) {
    for (const oid of (s.contactIds || [])) {
      if (!byId.has(oid)) continue;
      const key = [s.id, oid].sort().join('|');
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      const o = byId.get(oid);
      const rv = Math.hypot((s.vel?.[0] || 0) - (o.vel?.[0] || 0), (s.vel?.[1] || 0) - (o.vel?.[1] || 0), (s.vel?.[2] || 0) - (o.vel?.[2] || 0));
      const still = rv <= (ctx.relativeSpeedEps ?? 0.06) && s.supported && o.supported && !s.outOfWorld && !o.outOfWorld;
      const sec = still ? (state.relStillSec.get(key) || 0) + dt : 0;
      state.relStillSec.set(key, sec);
      if (sec >= (ctx.relativeWindowSec ?? 0.45)) relativeEquilibrium = true;
    }
  }
  const coreDone = !!ctx.coreDone;
  if (coreDone && state.coreSince == null) {
    state.coreSince = teachT;
    // 静止窗必须是“核心解释拍之后仍然成立”的物理验证；否则最后一张 at 卡片
    // 与 end 会同帧连切，前/后台都看不到 terminal 前的教学拍。
    state.stillSec.clear();
    state.inertialVel.clear();
    state.inertialSec.clear();
    state.corePos = new Map();
    state.maxAftermathTravel = 0;
    for (const s of list) {
      if (Array.isArray(s.pos)) state.corePos.set(s.id, [...s.pos]);
      const k = _endKin(state, s.id);
      k.beats = 0;
      k.angBeats = 0;
      k.phaseAcc = 0;
      k.phaseReady = false;
      k.lastAngleVec = null;
      k.mirrorBeats = 0;
      k.mirrorSign = 0;
      // 核心节点本身就是折返点（turn/highest/lowest）时，正在发生的这次符号翻转不计；
      // 否则会把同一拍误当成“核心完成后的下一拍”。
      const sp0 = _norm3(s.vel);
      const asp0 = _norm3(s.angvel);
      k.skipNextBeat = sp0 < 0.32 && asp0 < 0.32;
    }
  }

  let aftermathTravel = 0;
  if (state.coreSince != null) {
    for (const s of list) {
      const p0 = state.corePos.get(s.id);
      if (!p0 || !Array.isArray(s.pos)) continue;
      aftermathTravel = Math.max(aftermathTravel, Math.hypot(s.pos[0] - p0[0], s.pos[1] - p0[1], s.pos[2] - p0[2]));
    }
    state.maxAftermathTravel = Math.max(state.maxAftermathTravel, aftermathTravel);
  }
  const sinceCore = state.coreSince == null ? 0 : Math.max(0, teachT - state.coreSince);
  const aftermathAllowed = ctx.terminalBeatDone !== false;   // 只有剧本/物理已有 terminal 节拍，后效位移才是收官依据
  const aftermathReady = aftermathAllowed && sinceCore >= (ctx.aftermathMinSec ?? 0.55)
    && state.maxAftermathTravel >= (ctx.aftermathTravel ?? 0.30);
  const beats = [...state.kin.values()].map((k) => k.beats);
  const angBeats = [...state.kin.values()].map((k) => k.angBeats || 0);
  const turnBeatReady = beats.some((n) => n >= (ctx.requiredTurnBeats ?? 2)) || angBeats.some((n) => n >= (ctx.requiredTurnBeats ?? 2));
  const phaseReady = [...state.kin.values()].some((k) => k.phaseReady);
  const periodicReady = phaseReady || turnBeatReady;
  const inertialReady = ctx.inertialTerminal === true && list.length > 0
    && list.every((s) => !s.outOfWorld && (state.inertialSec.get(s.id) || 0) >= (ctx.inertialWindowSec ?? 1.0));

  const explicitEarliest = Number.isFinite(Number(ctx.explicitEarliest)) ? Number(ctx.explicitEarliest) : null;
  const timeGate = teachT >= minT && coreDone && (explicitEarliest == null || teachT >= explicitEarliest);
  let shouldEnd = false;
  let reason = 'waiting';
  if (!timeGate) {
    reason = !coreDone ? 'core-beats-pending' : (explicitEarliest != null && teachT < explicitEarliest ? 'explicit-terminal-pending' : 'min-time-pending');
  } else if (ctx.measurementTerminal === true) {
    // E×B 漂移永不静止：canonical 需要显式测量窗+真实位移+回旋节拍；v0=vE 的零回旋扰动
    // 特例没有节拍可等，改用核心卡之后持续匀速直线证据。二者都是测量完成，不是定时器。
    const tNeed = Number(ctx.measurementEndAt) || 0;
    const travelNeed = Number(ctx.measurementTravelMin) || 0;
    const timeOk = teachT >= tNeed;
    const travelOk = state.maxAftermathTravel >= travelNeed;
    if (ctx.mirrorTerminal === true) {
      const mirrorBeatsReady = [...state.kin.values()].some((k) => (k.mirrorBeats || 0) >= (ctx.requiredMirrorBeats ?? 2));
      shouldEnd = timeOk && mirrorBeatsReady;
      reason = shouldEnd ? 'mirror-reflection-beats'
        : (!timeOk ? 'measurement-window-pending' : 'mirror-reflection-beat-pending');
    } else if (ctx.measurementUniformDrift === true) {
      shouldEnd = timeOk && travelOk && inertialReady;
      reason = shouldEnd ? 'measurement-uniform-drift-complete'
        : (!timeOk ? 'measurement-window-pending'
          : (!travelOk ? 'measurement-drift-displacement-pending' : 'measurement-uniform-drift-evidence-pending'));
    } else {
      shouldEnd = timeOk && travelOk && periodicReady;
      reason = shouldEnd ? 'measurement-window-complete'
        : (!timeOk ? 'measurement-window-pending' : (!travelOk ? 'measurement-drift-displacement-pending' : 'measurement-gyration-beat-pending'));
    }
  } else if (ctx.periodicUnbounded) {
    shouldEnd = periodicReady;
    reason = periodicReady ? (phaseReady ? 'periodic-phase-beat' : 'periodic-turning-beats') : 'periodic-beat-pending';
  } else if (allGone) {
    shouldEnd = true;
    reason = 'all-out-of-world';
  } else if (allSettled) {
    shouldEnd = true;
    reason = 'sustained-supported-stillness';
  } else if (relativeEquilibrium) {
    shouldEnd = true;
    reason = 'contact-pair-relative-equilibrium';
  } else if (descentComplete) {
    shouldEnd = true;
    reason = 'primary-descent-complete';
  } else if (inertialReady) {
    shouldEnd = true;
    reason = 'inertial-straight-line-evidence';
  } else if (aftermathReady) {
    shouldEnd = true;
    reason = 'terminal-aftermath-beat';
  } else if (ctx.negativeBoundaryTerminal === true) {
    // 降级/负向剧本只有 release+end 时，没有正向中间教学节拍可作为 terminal 前提。
    // 这时不得永久等待，但也绝不能把“非周期速度凑巧两次变号”包装成运动证据。
    // periodicReady 只是 sentinel 的原始节拍观测；只有调用方在场景结构审计后显式
    // 打开 negativeBoundaryPeriodicEvidence（已验证周期/螺旋运动），它才允许收官。
    // 惯性证据本身已由 inertialTerminal 的严格负向分类门控。其余复合/不明运动
    // 只能依赖前面的通用 terminal 证据（离世/持续静止/接触平衡等），否则等到显式安全上限。
    const negativePeriodic = ctx.negativeBoundaryPeriodicEvidence === true && periodicReady;
    const negativeEvidence = negativePeriodic || inertialReady;
    const negativeMotion = state.maxAftermathTravel >= (ctx.negativeBoundaryTravel ?? 0.30) || movingCount > 0;
    const negativeCap = sinceCore >= (ctx.negativeBoundaryMaxSec ?? 8.0) && negativeMotion;
    shouldEnd = negativeEvidence || negativeCap;
    reason = negativeEvidence ? 'negative-boundary-motion-evidence'
      : (negativeCap ? 'negative-boundary-safety-cap' : 'negative-boundary-evidence-pending');
  } else {
    reason = 'terminal-motion-pending';
  }

  const out = {
    shouldEnd, reason, teachT, coreDone,
    inWorld, movingCount, settledCount, supportedCount, allGone, allSettled,
    sinceCore, aftermathTravel: state.maxAftermathTravel,
    descentComplete, relativeEquilibrium, horizontalTravel,
    turnBeats: beats, phaseReady,
    mirrorBeats: [...state.kin.values()].map((k) => k.mirrorBeats || 0),
    stillSec: Object.fromEntries(state.stillSec),
    inertialSec: Object.fromEntries(state.inertialSec),
  };
  state.last = out;
  return out;
}

/**
 * 精确透视适配：给定「目标点→相机」方向 dir 与轴对齐盒，求让盒 8 角全部落入
 * 扣除 HUD 边距后的 NDC 安全矩形所需的最小相机距离。与 fitDistanceForBox 的
 * 粗跨度估算不同，这里逐角解透视不等式，供连续安全重取景做硬保证。
 */
export function fitCameraDistanceForBox(box, target, dir, opts = {}) {
  if (!box || !Array.isArray(box.min) || !Array.isArray(box.max) || !Array.isArray(target) || !Array.isArray(dir)) return 0;
  const dl = _norm3(dir);
  if (!(dl > 1e-8)) return 0;
  const d0 = [dir[0] / dl, dir[1] / dl, dir[2] / dl];    // target -> camera
  const f = [-d0[0], -d0[1], -d0[2]];                    // camera forward
  const up0 = [0, 1, 0];
  let right = [
    f[1] * up0[2] - f[2] * up0[1],
    f[2] * up0[0] - f[0] * up0[2],
    f[0] * up0[1] - f[1] * up0[0],
  ];
  let rl = _norm3(right);
  if (rl < 1e-6) right = [1, 0, 0];
  else right = right.map((x) => x / rl);
  const up = [
    right[1] * f[2] - right[2] * f[1],
    right[2] * f[0] - right[0] * f[2],
    right[0] * f[1] - right[1] * f[0],
  ];
  const fovDeg = Number(opts.fovDeg) || 42;
  const aspect = Math.max(0.4, Number(opts.aspect) || 1.6);
  const marginX = Math.max(0, Math.min(0.55, Number(opts.marginX) || 0));
  const marginY = Math.max(0, Math.min(0.55, Number(opts.marginY) || 0));
  const tanH = Math.tan((fovDeg * Math.PI / 180) / 2);
  const limX = Math.max(0.2, 1 - marginX) * tanH * aspect;
  const limY = Math.max(0.2, 1 - marginY) * tanH;
  const near = Math.max(0.05, Number(opts.near) || 0.05) + 0.05;
  let need = Math.max(0.55, Number(opts.minDistance) || 0.55);
  for (const x of [box.min[0], box.max[0]]) {
    for (const y of [box.min[1], box.max[1]]) {
      for (const z of [box.min[2], box.max[2]]) {
        const c = [x - target[0], y - target[1], z - target[2]];
        const cf = c[0] * f[0] + c[1] * f[1] + c[2] * f[2];
        const cx = Math.abs(c[0] * right[0] + c[1] * right[1] + c[2] * right[2]);
        const cy = Math.abs(c[0] * up[0] + c[1] * up[1] + c[2] * up[2]);
        const depthReq = Math.max(near, cx / limX, cy / limY);
        need = Math.max(need, depthReq - cf);
      }
    }
  }
  return need;
}

function poseFromSpherical(target, dist, azim, elev) {
  const cE = Math.cos(elev);
  const pos = [
    target[0] + dist * cE * Math.sin(azim),
    Math.max(0.25, target[1] + dist * Math.sin(elev)),
    target[2] + dist * cE * Math.cos(azim),
  ];
  return { pos, target: [...target] };
}

function planDirectorPoseCore({
  shot = 'overview',
  moment = 'release',
  focusPos = null,
  focusSpan = 0.4,
  pairPosA = null,
  pairPosB = null,
  velocity = null,
  currentCamPos = [0, 1.8, 4.2],
  currentTarget = [0, 0.8, 0],
  sceneAxes = { plane: 'xy', center: [0, 0.8, 0], span: 3.0, isComparison: false },
  groupBox = null,
  stageAspect = 1.6,
  beatIndex = 0,
  envelopeBox = null,      // O-002：运动包络 {min,max,center,span}（全景/双体/收尾的适配下限）
  safeMargins = null,      // O-002：界面安全区遮挡比例 {x,y}（fit 换算用）
  fovDeg = 42,
} = {}) {
  const plane = sceneAxes?.plane || 'xy';
  const isCmp = !!sceneAxes?.isComparison;
  // O-002：运动包络优先——全景/收尾取景以「整段演示可达域」而非当前一帧为准
  const envCenter = envelopeBox && Array.isArray(envelopeBox.center) ? envelopeBox.center : null;
  const gCenter = envCenter || groupBox?.center || sceneAxes?.center || [0, 0.8, 0];
  const gSpan = Math.max(1.2, envelopeBox?.span || groupBox?.span || sceneAxes?.span || 3.0);
  const isCoupledGroup = !!(groupBox && (groupBox.coupled || groupBox.span >= 1.6) && (groupBox.span || 0) <= 5.5);
  const aspectScale = stageAspect < 1.55 ? Math.min(1.32, 1.55 / Math.max(0.85, stageAspect)) : 1.0;
  // O-002 安全区适配下限：fit=把运动包络完整放进扣除 HUD 后的可见舞台所需距离。
  // 只作下限（max 进既有美学机位）——主体小不拉远，过紧必出画/必被遮才拉远。
  const envFit = envelopeBox ? fitDistanceForBox(envelopeBox, {
    fovDeg,
    aspect: stageAspect,
    marginX: safeMargins ? safeMargins.x : 0.06,
    marginY: safeMargins ? safeMargins.y : 0.10,
    pad: 0.25,
  }) : 0;
  // 大跨度二维装置链（斜坡→竖直环→弹簧板块）本质上是 XY 侧视物理图。
  // 斜 3/4 机位会把前后纵深压成一团，让观众误以为“管内球隔着管撞管外块”；
  // 因此此类场景锁定近正侧视（沿 z 看 xy 平面），只保留 3° 以内的微立体感。
  const wideXYChain = plane === 'xy' && (sceneAxes?.xSpan || 0) >= 4.8 && (sceneAxes?.zSpan || 0) <= 1.4;
  const sideAz = (extra = 0) => wideXYChain ? hemi * (0.035 + extra) : null;

  const curOff = [
    (currentCamPos?.[0] ?? 0) - (currentTarget?.[0] ?? 0),
    (currentCamPos?.[1] ?? 1.2) - (currentTarget?.[1] ?? 0.6),
    (currentCamPos?.[2] ?? 4) - (currentTarget?.[2] ?? 0),
  ];
  const curAz = Math.atan2(curOff[0], curOff[2]);
  // 锁定同侧观察半球：严禁按节拍奇偶翻转 az 正负号，保障速度正方向与斜面坡向感知恒定
  const hemi = curAz < -0.15 ? -1 : 1;
  const microShift = ((beatIndex % 3) - 1) * 0.045;

  // 多轨道对照实验（伽利略落球/三角度射程/弹性对比等）：严禁切走丢掉对照体
  if (isCmp) {
    const dist = Math.max(3.6, gSpan * 1.48 * aspectScale, envFit);
    const az = hemi * Math.max(0.28, Math.min(0.56, Math.abs(curAz) || 0.36));
    const elev = shot === 'overview' ? 0.38 : 0.32;
    const { pos, target } = poseFromSpherical(gCenter, dist, az, elev);
    return {
      pos, target, shot: 'overview', mode: 'overview',
      arcSweep: 0, breatheDeg: moment === 'end' ? 4 : 3.5, breathePush: 0.02, leadFactor: 0,
    };
  }

  const effectiveShot = shot || 'overview';
  if (effectiveShot === 'oblique') {
    const tgt = focusPos || gCenter;
    const span = Math.max(0.95, focusSpan || 1.1);
    const dist = Math.max(2.35, Math.min(3.85, span * 1.58 + 1.08)) * aspectScale;
    const az = plane === 'xz' ? 0.48 : hemi * 0.56;
    const elev = plane === 'xz' ? 0.92 : 0.56;
    const { pos, target } = poseFromSpherical(tgt, dist, az, elev);
    return {
      pos, target, shot: 'oblique', mode: 'oblique',
      arcSweep: 0, breatheDeg: 3.5, breathePush: 0.015, leadFactor: 0,
    };
  }

  if (effectiveShot === 'pair' && pairPosA && pairPosB) {
    const mid = [
      (pairPosA[0] + pairPosB[0]) / 2,
      (pairPosA[1] + pairPosB[1]) / 2,
      (pairPosA[2] + pairPosB[2]) / 2,
    ];
    const sep = Math.hypot(pairPosB[0] - pairPosA[0], pairPosB[1] - pairPosA[1], pairPosB[2] - pairPosA[2]);
    const useEnv = !!((envelopeBox || groupBox) && (envelopeBox?.center || groupBox?.center) && (envelopeBox?.span || groupBox?.span) && (envelopeBox?.span || groupBox?.span) <= 5.5);
    const frameTarget = useEnv ? (envelopeBox?.center || groupBox.center) : mid;
    const widePairDist = moment === 'end'
      ? Math.max(2.65, sep * 0.95 + 1.05)
      : Math.max(2.25, sep * 0.90 + 0.92);
    const dist = useEnv
      ? Math.max(2.45, sep * 1.65 + 1.05, (envelopeBox?.span || groupBox.span) * 1.42 * aspectScale, envFit)
      : (wideXYChain ? widePairDist : Math.max(2.45, sep * 1.65 + 1.05));
    const az = plane === 'xz' ? 0.48 : (sideAz(0.01) ?? hemi * (0.30 + microShift * 0.5));
    const elev = plane === 'xz' ? 0.86 : (wideXYChain ? 0.22 : 0.27);
    const { pos, target } = poseFromSpherical(frameTarget, dist, az, elev);
    return {
      pos, target, shot: 'pair', mode: 'pair',
      arcSweep: 0, breatheDeg: 4.5, breathePush: 0.02, leadFactor: 0,
    };
  }

  if (effectiveShot === 'follow' && focusPos) {
    const vx = velocity?.[0] || 0;
    const vy = velocity?.[1] || 0;
    const vz = velocity?.[2] || 0;
    const spd = Math.hypot(vx, vy, vz);
    const lead = (!isCoupledGroup && spd > 0.25) ? Math.min(0.42, spd * 0.12) : 0;
    const rawTgt = [
      focusPos[0] + (lead > 0 ? (vx / spd) * lead : 0),
      Math.max(0.2, focusPos[1] + (lead > 0 ? (vy / spd) * lead * 0.4 : 0)),
      focusPos[2] + (lead > 0 ? (vz / spd) * lead : 0),
    ];
    const tgt = isCoupledGroup
      ? [rawTgt[0] * 0.55 + gCenter[0] * 0.45, rawTgt[1] * 0.65 + gCenter[1] * 0.35, rawTgt[2] * 0.6 + gCenter[2] * 0.4]
      : rawTgt;
    const baseDist = wideXYChain
      ? Math.max(1.72, Math.min(3.35, focusSpan * 3.1 + 1.08))
      : Math.max(2.2, Math.min(4.6, focusSpan * 3.9 + 1.22));
    const dist = isCoupledGroup ? Math.max(baseDist, 2.75, gSpan * 1.18 * aspectScale) : baseDist;
    const az = plane === 'xz' ? 0.35 : (sideAz(0.008 * (beatIndex % 2)) ?? hemi * (0.26 + (beatIndex % 2) * 0.06));
    const elev = plane === 'xz' ? 0.84 : (wideXYChain ? 0.18 : 0.25);
    const { pos, target } = poseFromSpherical(tgt, dist, az, elev);
    return {
      pos, target, shot: 'follow', mode: 'follow',
      arcSweep: 0, breatheDeg: 4, breathePush: 0.02, leadFactor: lead,
    };
  }

  if (effectiveShot === 'closeup' && focusPos) {
    const baseDist = wideXYChain
      ? Math.max(2.05, Math.min(3.25, focusSpan * 2.15 + 1.25))
      : Math.max(1.82, Math.min(3.45, focusSpan * 2.75 + 1.08));
    const dist = isCoupledGroup ? Math.max(baseDist, 2.88, gSpan * 1.12 * aspectScale) : baseDist;
    const tgt = isCoupledGroup
      ? [focusPos[0] * 0.58 + gCenter[0] * 0.42, focusPos[1] * 0.72 + gCenter[1] * 0.28, focusPos[2] * 0.65 + gCenter[2] * 0.35]
      : focusPos;
    // 导演特写保持同侧半球斜角立体机位（±6°~9° 克制微调），绝不跨轴左右反翻
    const az = plane === 'xz' ? 0.54 : (sideAz(0.006 * (beatIndex % 2)) ?? hemi * (0.36 + (beatIndex % 2) * 0.07));
    const elev = plane === 'xz' ? 0.68 : (wideXYChain ? 0.17 : 0.23);
    const { pos, target } = poseFromSpherical(tgt, dist, az, elev);
    const impactLike = moment === 'contact' || moment === 'ground' || moment === 'turn';
    return {
      pos, target, shot: 'closeup', mode: 'closeup',
      arcSweep: 0, breatheDeg: impactLike ? 4.5 : 4, breathePush: 0.02, leadFactor: 0,
    };
  }

  // 默认全景 / 定场 / 收尾摇臂：xz 平面自动抬高俯视，xy 平面锁定同侧斜 3/4
  const dist = Math.max(2.65, gSpan * (wideXYChain ? 0.88 : 1.52) * aspectScale, envFit);
  const az = plane === 'xz' ? 0.42 : (sideAz(0.012) ?? hemi * (0.34 + (beatIndex === 0 ? 0.04 : 0)));
  const elev = plane === 'xz' ? 0.94 : (wideXYChain ? 0.19 : (moment === 'end' ? 0.36 : 0.31));
  const { pos, target } = poseFromSpherical(gCenter, dist, az, elev);
  return {
    pos, target, shot: 'overview', mode: 'overview',
    arcSweep: 0, breatheDeg: moment === 'end' ? 4.5 : 3.5, breathePush: 0.02, leadFactor: 0,
  };
}

/**
 * O-002 安全盒架构收口：planDirectorPoseCore 负责镜头语言/方位/美学距离；
 * 这一层只施加硬安全下限——若当前核心安全盒（含实体尺寸与短时速度前瞻）
 * 在该机位会出 HUD 安全框，则沿同一视线拉远到逐角透视适配距离。
 * 它不反向缩近、不改写 shot 类型，避免把导演构图塌缩成永远远景；
 * 运行期的持续膨胀仍由 workbench.tickDirectorSafety 每帧接管。
 */
export function planDirectorPose(input = {}) {
  const pose = planDirectorPoseCore(input);
  const sb = input && input.safetyBox;
  if (!sb || !Array.isArray(sb.min) || !Array.isArray(sb.max) || !Array.isArray(pose.target) || !Array.isArray(pose.pos)) return pose;
  const dir = [pose.pos[0] - pose.target[0], pose.pos[1] - pose.target[1], pose.pos[2] - pose.target[2]];
  const dl = Math.hypot(dir[0], dir[1], dir[2]);
  if (!(dl > 1e-6)) return pose;
  const need = fitCameraDistanceForBox(sb, pose.target, dir, {
    fovDeg: input.fovDeg || 42,
    aspect: input.stageAspect || 1.6,
    marginX: Math.max(0.035, input.safeMargins?.x ?? 0.06),
    marginY: Math.max(0.045, input.safeMargins?.y ?? 0.10),
    minDistance: 0.65,
  });
  if (!(need > dl * 1.015)) return pose;
  const d = need * 1.04;
  return {
    ...pose,
    pos: [pose.target[0] + dir[0] / dl * d, pose.target[1] + dir[1] / dl * d, pose.target[2] + dir[2] / dl * d],
    safetyExpanded: true,
  };
}

export function interpolateDirectorPose(startPos, startTarget, endPos, endTarget, u, arcRad = 0) {
  const e = evalCubicEase(u);
  const target = [
    startTarget[0] + (endTarget[0] - startTarget[0]) * e,
    startTarget[1] + (endTarget[1] - startTarget[1]) * e,
    startTarget[2] + (endTarget[2] - startTarget[2]) * e,
  ];
  const dx0 = startPos[0] - startTarget[0], dy0 = startPos[1] - startTarget[1], dz0 = startPos[2] - startTarget[2];
  const dx1 = endPos[0] - endTarget[0], dy1 = endPos[1] - endTarget[1], dz1 = endPos[2] - endTarget[2];
  const h0 = Math.max(1e-4, Math.hypot(dx0, dz0));
  const h1 = Math.max(1e-4, Math.hypot(dx1, dz1));
  const az0 = Math.atan2(dx0, dz0);
  const az1 = Math.atan2(dx1, dz1);
  const dAz = wrapAngleDiff(az0, az1);
  const arcSign = dAz < -0.15 ? -1 : 1;
  const arc = arcRad ? Math.sin(Math.PI * e) * Math.abs(arcRad) * arcSign : 0;
  const az = az0 + dAz * e + arc;
  const h = h0 + (h1 - h0) * e;
  const yOff = dy0 + (dy1 - dy0) * e;
  const pos = [
    target[0] + h * Math.sin(az),
    Math.max(0.2, target[1] + yOff),
    target[2] + h * Math.cos(az),
  ];
  if (e === 0) return { pos: [...startPos], target: [...startTarget] };
  if (e === 1) return { pos: [...endPos], target: [...endTarget] };
  return { pos, target };
}

export function nextTransitionBridge(curTip, nextTip, dwellElapsedMs = 0, hasLiveFollow = false) {
  if (!curTip || !nextTip || hasLiveFollow) return 'none';
  if (dwellElapsedMs < 1550) return 'none';
  if (curTip.shot === 'closeup') {
    const nextFocus = (nextTip.focus || '').trim();
    const curFocus = (curTip.focus || '').trim();
    if (nextTip.shot === 'overview' || nextTip.shot === 'pair' || (nextFocus && nextFocus !== curFocus)) {
      return 'pullback';
    }
  }
  return 'none';
}

function rectOverlapArea(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2) {
  const ox = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
  const oy = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1));
  return ox * oy;
}

/**
 * 课堂零遮挡智能贴纸槽位计算：优先舞台顶中板书区，若高耸装置（牛顿摆/定滑轮/高斜面）占据顶中则自动切向净空角，
 * 同时严格避让左上矢量图例条、底栏守恒卡与实时曲线。
 */
export function pickSmartCardSlot(stageRect, cardSize, bodyBoxes = [], hudBoxes = [], prevSlot = null) {
  const stL = Number(stageRect?.left) || 0;
  const stT = Number(stageRect?.top) || 44;
  const stW = Math.max(320, Number(stageRect?.width) || 900);
  const stH = Math.max(240, Number(stageRect?.height) || 600);
  const cw = Math.min(stW - 24, Math.max(200, Number(cardSize?.w) || 356));
  const ch = Math.max(54, Number(cardSize?.h) || 92);
  const pad = 14;

  let leftSkyY = stT + 12;
  for (const h of hudBoxes || []) {
    if (h && h.x1 < stL + stW * 0.45 && h.y1 < stT + 120) {
      leftSkyY = Math.max(leftSkyY, h.y2 + 8);
    }
  }
  let centerSkyY = stT + 12;
  for (const h of hudBoxes || []) {
    const midX = stL + stW * 0.5;
    if (h && h.x1 <= midX + 80 && h.x2 >= midX - 80 && h.y1 < stT + 100) {
      centerSkyY = Math.max(centerSkyY, h.y2 + 8);
    }
  }

  const candidates = [
    { slot: 'top-center',    x: stL + (stW - cw) * 0.5, y: centerSkyY, prefBonus: -36 },
    { slot: 'top-right',     x: stL + stW - cw - 10,    y: stT + 12,   prefBonus: -10 },
    { slot: 'top-left',      x: stL + 10,               y: leftSkyY,   prefBonus: -8 },
    { slot: 'bottom-center', x: stL + (stW - cw) * 0.5, y: stT + stH - ch - 16, prefBonus: -2 },
    { slot: 'mid-right',     x: stL + stW - cw - 10,    y: stT + Math.min(132, stH * 0.22), prefBonus: 2 },
    { slot: 'mid-left',      x: stL + 10,               y: Math.max(leftSkyY, stT + Math.min(132, stH * 0.22)), prefBonus: 4 },
  ];

  let best = candidates[0];
  let bestScore = Infinity;
  for (const c of candidates) {
    const cx1 = Math.max(stL + 8, Math.min(stL + stW - cw - 8, c.x));
    const cy1 = Math.max(stT + 8, Math.min(stT + stH - ch - 12, c.y));
    const cx2 = cx1 + cw;
    const cy2 = cy1 + ch;
    let bodyHit = 0;
    for (const b of bodyBoxes || []) {
      if (!b) continue;
      bodyHit += rectOverlapArea(cx1 - 8, cy1 - 8, cx2 + 8, cy2 + 8, b.x1, b.y1, b.x2, b.y2);
    }
    let hudHit = 0;
    for (const h of hudBoxes || []) {
      if (!h) continue;
      hudHit += rectOverlapArea(cx1 - 4, cy1 - 4, cx2 + 4, cy2 + 4, h.x1, h.y1, h.x2, h.y2);
    }
    const hyst = (prevSlot && c.slot === prevSlot && bodyHit === 0 && hudHit === 0) ? -18 : 0;
    const score = bodyHit * 4 + hudHit * 12 + c.prefBonus + hyst;
    if (score < bestScore) {
      bestScore = score;
      best = { slot: c.slot, x: Math.round(cx1), y: Math.round(cy1) };
    }
  }
  return best;
}

export function calibrateTeachingTimeline(tips = [], probeStats = {}) {
  if (!Array.isArray(tips) || !tips.length) return [];
  // 探针窗口不是物理事件，不能用它重写题给时刻。
  const out = tips.map((t) => ({ ...t }));

  for (const item of out) {
    if (item.nth != null) {
      const n = Math.max(1, Math.min(6, Math.round(Number(item.nth) || 1)));
      item.nth = n;
    }
    if (item.moment === 'at' && !(Number.isFinite(item.atSec) && item.atSec > 0)) {
      delete item.atSec;
      item.manual = true;
    }
  }
  return out;
}

// 经典预设内置专属导演时序剧本（贴纸直接钉在物理实体上 + 定时与关键瞬间交错）
const PRESET_SCRIPTS = {
  incline: (dynName) => [
    { moment: 'release', shot: 'overview', focus: dynName, title: '斜面初态与受力分解', formula: 'N = mgcosθ', note: '从高斜侧定场俯瞰全斜坡，看滑块由静止开始下滑' },
    { moment: 'at', atSec: 0.45, shot: 'follow', focus: dynName, title: '沿坡匀加速下滑中', formula: 'a = g(sinθ - μcosθ)', note: '侧位跟拍并留出前行视野，观察速度矢量的均匀增长' },
    { moment: 'ground', shot: 'closeup', focus: dynName, title: '滑到底端接触转化', formula: 'v² = 2aL', note: '低角特写底端转折，对照势能向动能的转化结果' },
    { moment: 'end', shot: 'overview', focus: '', title: '斜面动力学全过程回顾', formula: 'mgh = 1/2mv² + Wf', note: '摇臂拉回全景，核对滑行轨迹与右侧速度曲线' },
  ],
  pendulum: (dynName) => [
    { moment: 'release', shot: 'overview', focus: dynName, title: '拉偏θ角重力势能蓄积', formula: 'Ep = mgL(1-cosθ)', note: '先看完整悬点与摆长关系，摆球由静止释放' },
    { moment: 'lowest', shot: 'closeup', focus: dynName, title: '最低点速度与张力峰值', formula: 'T - mg = mv²/L', note: '切低斜特写：最低点速度最大，绳拉力必须大于重力' },
    { moment: 'highest', shot: 'follow', focus: dynName, title: '等高折返势能回峰', formula: 'T = 2π√(L/g)', note: '跟拍到达对侧最高折返点，速度降零再次反向回摆' },
    { moment: 'end', shot: 'overview', focus: '', title: '简谐摆动周期总结', formula: 'T ≈ 2π√(L/g)', note: '拉回全局核对对称轨迹，小角下周期仅由绳长与 g 决定' },
  ],
  vertCircle: (dynName) => [
    { moment: 'release', shot: 'overview', focus: '', title: '双绳同频底部发车对比', formula: 'vmin = √(5gL)', note: '对比两套不同初速的圆周运动能否完整越过最高点' },
    { moment: 'highest', shot: 'overview', focus: dynName, title: '顶峰临界张力判别', formula: 'T + mg = mv²/L', note: '最高点速度须达到 √(gL) 以上才不会出现松绳下落' },
    { moment: 'end', shot: 'overview', focus: '', title: '圆周机械能对照总览', formula: '1/2mv底² = 1/2mv顶² + 2mgL', note: '全景查看完整闭环轨迹与松弛坠落轨迹分叉' },
  ],
  springSHM: (dynName) => [
    { moment: 'release', shot: 'pair', focus: dynName, title: '拉伸形变储能待发', formula: 'Ep = 1/2kx²', note: '双体同框展示固墙与振子间距，释放后回复力拉回' },
    { moment: 'at', atSec: 0.35, shot: 'closeup', focus: '弹簧', title: '经过平衡位置速度最大', formula: 'F = -kx = 0', note: '切到弹簧局部特写：形变为零时合力为零、动能达到峰值' },
    { moment: 'turn', shot: 'closeup', focus: '弹簧', title: '最大压缩折返瞬间', formula: 'T = 2π√(m/k)', note: '特写看弹簧压缩到极限、速度瞬时归零后反向弹出' },
    { moment: 'end', shot: 'overview', focus: '', title: '无阻尼简谐周期复现', formula: 'E = 1/2kx² + 1/2mv²', note: '切回全局对照能量守恒条与周期波形' },
  ],
  springVert: (dynName) => [
    { moment: 'release', shot: 'pair', focus: dynName, title: '自然原长位置静止下坠', formula: 'Δx0 = mg/k', note: '从弹簧自然长处释放，重力先大于弹力向下加速' },
    { moment: 'at', atSec: 0.42, shot: 'closeup', focus: '弹簧', title: '穿过新平衡位 mg=kx', formula: 'ΣF = kx - mg = 0', note: '微距特写：速度最大处并非原长，而是弹力等于重力之处' },
    { moment: 'lowest', shot: 'closeup', focus: dynName, title: '最低点超重极大拉伸', formula: 'a_上 = (kΔxm - mg)/m', note: '低角特写最低折返点：弹性势能最大，加速度向上最高' },
    { moment: 'end', shot: 'overview', focus: '', title: '竖直弹簧振子能量守恒', formula: 'ΔEk + ΔEg + ΔEp = 0', note: '拉回全景观察往复振幅中心下移现象' },
  ],
  coupled: (dynName) => [
    { moment: 'release', shot: 'pair', focus: dynName, title: '耦合双振子同向出征', formula: 'P = m1v1 + m2v2', note: '双体同框看初始拉伸弹簧与质心共同向右平移' },
    { moment: 'at', atSec: 0.6, shot: 'follow', focus: '弹簧', title: '质心平动叠加相对振动', formula: 'k·Δx 互换机械能', note: '侧位跟拍两块边整体向右移动、边相对拉伸压缩的复合运动' },
    { moment: 'end', shot: 'overview', focus: '', title: '质心与内振动分解总结', formula: 'vc = const', note: '摇臂回拉全局看两条交织的前进波形轨迹' },
  ],
  atwoodHeavy: (dynName, ents) => {
    const balls = ents.filter((e) => e.physics?.body === 'dynamic');
    const b1 = balls[0]?.name || dynName;
    const b2 = balls[1]?.name || dynName;
    return [
      { moment: 'release', shot: 'pair', focus: b1, title: '重轻两端跨绳联结待发', formula: 'a = (m1-m2)g/(m1+m2)', note: '平衡双体同框看两侧悬重，轻绳将两者加速度严格绑定' },
      { moment: 'at', atSec: 0.45, shot: 'closeup', focus: b2, title: '轻球超重被向上加速拉起', formula: 'T - m2g = m2a', note: '推近上升轻球：绳中张力大于轻球自身重力，形成向上加速度' },
      { moment: 'end', shot: 'overview', focus: '', title: '整体法与隔离法对比核对', formula: 'T = 2m1m2g/(m1+m2)', note: '拉回全览核对上下位移完全等长与系统加速度' },
    ];
  },
  atwood: (dynName, ents) => {
    const balls = ents.filter((e) => e.physics?.body === 'dynamic');
    return [
      { moment: 'release', shot: 'pair', focus: balls[0]?.name || dynName, title: '滑轮连接体初始失重差', formula: 'a = (m1-m2)g/(m1+m2)', note: '双体同框看左右质量差，系统净驱动力为两重物重力差' },
      { moment: 'at', atSec: 0.55, shot: 'closeup', focus: balls[1]?.name || dynName, title: '绳中恒定张力传递加速度', formula: 'T = 2m1m2g/(m1+m2)', note: '拉近观察重降轻升的匀加速同步节奏' },
      { moment: 'end', shot: 'overview', focus: '', title: '连接体动力学完整对照', formula: 'ΔEp_net = ΔEk_sys', note: '切回全局核对位移对称与动能增减' },
    ];
  },
  projectile: (dynName) => [
    { moment: 'release', shot: 'follow', focus: dynName, title: '斜上抛矢量合成起点', formula: 'vx = v0cosθ, vy = v0sinθ', note: '沿抛射侧前方跟拍，水平方向不受力保持匀速' },
    { moment: 'highest', shot: 'closeup', focus: dynName, title: '最高点竖直分速瞬时归零', formula: 'vy = 0, v = vx', note: '推近顶峰瞬间：并非静止，而是仅剩水平分量继续前飞' },
    { moment: 'ground', shot: 'closeup', focus: dynName, title: '落地触碰速度重合成', formula: 'R = v0²sin2θ / g', note: '低角特写着地触点，对称完成机械能还原' },
    { moment: 'end', shot: 'overview', focus: '', title: '抛物线对称轨迹总览', formula: 'y = x·tanθ - gx²/(2v0²cos²θ)', note: '摇臂拉高看整条标准二次抛物线' },
  ],
  rangeAngles: () => [
    { moment: 'release', shot: 'overview', focus: '', title: '同速率三仰角齐发对比', formula: 'R = v0²sin2θ / g', note: '广角群像同时锁定 30°、45°、60° 三发炮弹的发射瞬间' },
    { moment: 'at', atSec: 0.52, shot: 'overview', focus: '', title: '60°最高而45°飞得最远', formula: 'h = (v0sinθ)²/(2g)', note: '全景对照两条互余角轨迹的高度差与水平追赶速度' },
    { moment: 'end', shot: 'overview', focus: '', title: '45°最大射程经典结论验证', formula: 'θ+α=90° → 等射程', note: '拉高总览 30° 与 60° 同落点、45° 独占最远落点的规律' },
  ],
  galileoDrop: () => [
    { moment: 'release', shot: 'overview', focus: '', title: '水平平抛与自由落体同高释放', formula: 'y = h - 1/2gt²', note: '群像锁定等高两球：一个带水平初速甩出，一个原地静止自由下落' },
    { moment: 'at', atSec: 0.35, shot: 'overview', focus: '', title: '竖直分运动高度严格同步', formula: 'Δy1 = Δy2 = 1/2gt²', note: '看空中两球虽然水平已拉开距离，但高度时刻齐平' },
    { moment: 'ground', shot: 'overview', focus: '', title: '两球分毫不差同时触地', formula: 't = √(2h/g)', note: '共同定格在触地一拍，印证运动独立性原理' },
    { moment: 'end', shot: 'overview', focus: '', title: '平抛分解运动全过程回顾', formula: 'x = v0t, y = h - 1/2gt²', note: '拉回全景核对水平匀速与竖直匀加速的合成轨迹' },
  ],
  bounceCompare: () => [
    { moment: 'release', shot: 'overview', focus: '', title: '三种弹性系数同高落球', formula: 'e = |v_反| / |v_入|', note: '全景齐看 e=0.9、0.5、0.2 三个小球从 2 米高处同时释放' },
    { moment: 'ground', shot: 'overview', focus: '', title: '触地反弹瞬间分出高下', formula: 'h1 = e²·h0', note: '触地反弹一拍看不同恢复系数带来的回弹初速差异' },
    { moment: 'end', shot: 'overview', focus: '', title: '多次回跳机械能衰减对比', formula: 'E_损 = (1-e²)E0', note: '全景看三条弹跳包络曲线的衰减差距' },
  ],
  rollingInertiaRace: (dynName, ents) => {
    const hoop = (ents || []).find((x) => /薄圆环/.test(x.name || ''));
    const sphere = (ents || []).find((x) => /实心球 racer/.test(x.name || ''));
    return [
      { moment: 'release', shot: 'overview', focus: sphere?.name || dynName, title: '四赛道同线静止释放：先猜谁最快', formula: 'a = gsinθ/(1 + β), β=I/mR²', note: '薄圆环、实心圆盘、空心球、实心球同质量同半径同起跑线；辐条/赤道带/相位点随真实刚体转动' },
      { moment: 'at', atSec: 0.72, shot: 'follow', focus: sphere?.name || dynName, title: '实心球 β=2/5 最先拉开身位', formula: 'β球=2/5 < β盘=1/2 < β空=2/3 < β环=1', note: '侧向跟拍四道差距：转动惯量越小，越少能量分给自转，平动加速越快' },
      { moment: 'at', atSec: 1.55, shot: 'overview', focus: hoop?.name || sphere?.name || dynName, title: '同一坡程，时间只由 √(1+β) 排队', formula: 't∝√(1+β) · t环/t球=√(2/1.4)', note: '全景对照终点线：共同质量和半径在理想时间比中相消，排序不能靠视觉脚本制造' },
      { moment: 'end', shot: 'overview', focus: '', title: '排序、时间比与 v=ωR 三重核验', formula: 'v=ωR · μmin=βtanθ/(1+β)', note: '收尾对照解释器：逐道理论/实测加速度与到达时间、时间比误差、median v/(ωR) 同屏；低摩擦滑滚或篡改 β 必须如实 fail', holdMs: 5600 },
    ];
  },
  turntableDrop: (dynName, ents) => {
    const table = (ents || []).find((x) => x.params?.turntableDrop === 'table');
    const obj = (ents || []).find((x) => x.params?.turntableDrop === 'object');
    return [
      { moment: 'release', shot: 'overview', focus: table?.name || dynName, title: '先猜：落物被带转后，转盘变慢还是不变？', formula: 'L0 = I0ω0 · 落物 ω=0', note: '俯视全景看竖直轴承转盘已稳定自转；偏心落物从上方自由下落，角动量只能由真实接触摩擦转移' },
      { moment: 'at', atSec: 0.72, shot: 'closeup', focus: obj?.name || table?.name || dynName, title: '接触瞬后有滑移：摩擦力矩双向作用', formula: 'τ物 与 τ盘 大小相等方向相反', note: '近景锁定落点：物块先相对盘面滑动，随后被 Coulomb 摩擦加速；同一接触冲量让转盘减速' },
      { moment: 'at', atSec: 1.45, shot: 'follow', focus: obj?.name || table?.name || dynName, title: '近共同旋转：rf 与 ωf 必须实测', formula: 'I0ω0≈(I0+mrf²+Iself)ωf', note: '跟随物块看外周挡边提供真实径向支承；末窗切向滑移趋零、轨道角速度 Ω 接近盘 ω' },
      { moment: 'end', shot: 'overview', focus: '', title: '角动量账 + 滑移证据双重核验', formula: 'Lf=I0ωf+mrf²Ω+Iselfω物', note: '收尾对照解释器：ω0/ωf/rf 取自接触前后稳定窗；滑出、未共旋转或角动量账漂移超差必须如实 fail', holdMs: 5600 },
    ];
  },
  rollRace: (dynName, ents) => {
    const dyn = ents.filter((e) => e.physics?.body === 'dynamic');
    return [
      { moment: 'release', shot: 'overview', focus: dynName, title: '实心球与圆柱同线纯滚动起跑', formula: 'a = g·sinθ/(1+β), β=I/mR²', note: '同质量同外半径刚体靠静摩擦真实接触滚动；相位点/辐条随同一刚体姿态转动，不是质点滑动' },
      { moment: 'at', atSec: 0.55, shot: 'follow', focus: dyn[0]?.name || dynName, title: 'β 更小的实心球逐步领先', formula: 'β球=2/5 < β柱=1/2 · t柱/t球=√(1.5/1.4)', note: '侧位跟拍两泳道：圆柱把更多能量分给转动，平动加速度与到达时间落后' },
      { moment: 'end', shot: 'overview', focus: '', title: '排序、时间与 v=ωR 三重核验', formula: 'v=ωR · μmin=βtanθ/(1+β)', note: '收尾对照解释器逐道理论/实测加速度、到达时间比与 median v/(ωR)；低摩擦滑滚必须 fail', holdMs: 5200 },
    ];
  },
  binaryStar: (dynName) => [
    { moment: 'release', shot: 'overview', focus: '', title: '双星系统等距互绕起点', formula: 'F = GM1M2 / r²', note: '高角摇臂俯瞰双星反向切向初速，万有引力提供向心力' },
    { moment: 'at', atSec: 1.2, shot: 'overview', focus: dynName, title: '角速度同步共圆轨迹', formula: 'T = 2π√(a³/G(M1+M2))', note: '持续高俯视跟看两星始终对称于共同质心稳态旋转' },
    { moment: 'end', shot: 'overview', focus: '', title: '双星动量零和与守恒校验', formula: 'p1 + p2 = 0', note: '全景检查完整双环封闭轨道与守恒读数' },
  ],
  threeBody: () => [
    { moment: 'release', shot: 'overview', focus: '', title: '拉格朗日等边三角三体初态', formula: 'v = √(GM/L)', note: '高角度俯瞰三颗等质量天体以切向速度同时绕中心公转' },
    { moment: 'at', atSec: 1.4, shot: 'overview', focus: '', title: '保持等边三角形同步旋转', formula: 'F_合 指向几何中心', note: '俯视摇臂看三体合力始终指向质心维持正三角结构' },
    { moment: 'end', shot: 'overview', focus: '', title: '经典三体特解共轨总览', formula: 'L_总 = const', note: '全景回看三体重合的圆环轨迹' },
  ],
  momentum: (dynName, ents) => {
    const balls = ents.filter((e) => e.physics?.body === 'dynamic');
    const a = balls[0]?.name || dynName;
    const b = balls[1]?.name || dynName;
    return [
      { moment: 'release', shot: 'pair', focus: a, title: '光滑水平面一维追碰起跑', formula: 'p0 = m1·u1 + m2·u2', note: '双体同框展现动静两球间距，水平合外力为零总动量守恒' },
      { moment: 'contact', nth: 1, shot: 'closeup', focus: b, title: '非完全弹性对撞瞬间', formula: 'e = |v2-v1| / |u1-u2|', note: '低角特写碰撞定格：总动量严格不变，部分动能转为内能' },
      { moment: 'end', shot: 'overview', focus: '', title: '碰后分离与动量守恒对照', formula: 'm1v1 + m2v2 = p0', note: '拉回全景查看双方分离速率，对照底部动量误差读数' },
    ];
  },
  momentum2d: (dynName, ents) => {
    const balls = ents.filter((e) => e.physics?.body === 'dynamic');
    return [
      { moment: 'release', shot: 'overview', focus: '', title: '偏心二维斜碰高俯视定场', formula: 'p = (px, pz)', note: '高位摇臂俯瞰碰撞平面，预先观察撞击偏心距离与出射夹角' },
      { moment: 'contact', nth: 1, shot: 'closeup', focus: balls[1]?.name || dynName, title: '二维斜碰瞬时法向冲量传递', formula: 'px前=px后, pz前=pz后', note: '瞬间定格斜碰接触点，切向分速不变、仅沿连心线传递冲量' },
      { moment: 'end', shot: 'overview', focus: '', title: '矢量三角形分叉轨迹总览', formula: 'p₁ + p₂ = p₀', note: '拉高俯瞰分叉两条散射轨迹的动量矢量闭合关系' },
    ];
  },
  collLab: (dynName, ents) => {
    const balls = ents.filter((e) => e.physics?.body === 'dynamic');
    return [
      { moment: 'release', shot: 'overview', focus: '', title: '双泳道同步起跑：e=1 vs e=0', formula: 'Δp = 0（双泳道相同）', note: '高俯视平行对照弹性与完全非弹性两条独立碰撞泳道' },
      { moment: 'contact', nth: 1, shot: 'overview', focus: balls[1]?.name || '', title: '弹性换速 vs 非弹性粘连共速', formula: 'v′=1.5 vs 0.75 m/s', note: '全景定格撞击拍节：上方 e=1 交换速度，下方 e=0 两球并肩前行' },
      { moment: 'end', shot: 'overview', focus: '', title: '动能损耗 0% 与 50% 对照总结', formula: 'p恒 = const · ΔEk(e=0)=50%', note: '对比两条速度曲线与轨迹差距，区分动量与能量守恒条件' },
    ];
  },
  bulletBlock: (dynName, ents) => {
    const dyn = ents.filter((e) => e.physics?.body === 'dynamic');
    return [
      { moment: 'release', shot: 'pair', focus: dyn[0]?.name || dynName, title: '高速弹丸射向静止木块', formula: 'p0 = m·v0 = 0.75 N·s', note: '双体同框看弹丸高速接近静止木块，准备捕获千钧一发撞击' },
      { moment: 'contact', nth: 1, shot: 'closeup', focus: dyn[1]?.name || dynName, title: '完全非弹性撞击共速定格', formula: 'v′ = mv0/(m+M) ≈ 0.71m/s', note: '微距特写定格：95% 机械能瞬间耗散，但总动量分毫不失' },
      { moment: 'end', shot: 'overview', focus: '', title: '低速匀速共行与守恒核验', formula: 'Σp_前 = Σp_后', note: '拉回全景对照右侧理论共速读数' },
    ];
  },
  ballChain: (dynName, ents) => {
    const dyn = ents.filter((e) => e.physics?.body === 'dynamic');
    return [
      { moment: 'release', shot: 'overview', focus: dyn[0]?.name || dynName, title: '水平等质量碰撞链蓄能出发', formula: 'e=1 链式正碰', note: '全景锁定一排静贴钢球，入射球水平撞向链首' },
      { moment: 'contact', nth: 1, shot: 'closeup', focus: dyn[1]?.name || dynName, title: '第 1 次接力撞击停留在位', formula: 'v1′ = 0, v_末′ = v1', note: '特写碰撞接触点，观察脉冲如何零停留穿透整列球体' },
      { moment: 'end', shot: 'overview', focus: '', title: '末端球飞出总览', formula: 'Σp = const · ΣEk = const', note: '拉回全景查看链首静止、链尾单独高速冲出的效果' },
    ];
  },
  blockOnBlock: (dynName, ents) => {
    const dyn = ents.filter((e) => e.physics?.body === 'dynamic');
    const board = dyn[0]?.name || dynName;
    const top = dyn[1]?.name || dynName;
    return [
      { moment: 'release', shot: 'pair', focus: top, title: '光滑地板滑板+叠块初始差速', formula: 'p0 = m板·v0', note: '滑板高速起步而上层木块初速为零，叠面滑动摩擦开始做功' },
      { moment: 'at', atSec: 0.45, shot: 'closeup', focus: top, title: '相对滑动期：木块加速滑板减速', formula: 'f = μ·m块·g', note: '推近叠面看反向摩擦力使两者速度快速向共速收敛' },
      { moment: 'end', shot: 'overview', focus: board, title: '达到共速后匀速前进总结', formula: 'v′ = m板v0/(m板+m块)', note: '全景对照共速读数与摩擦生热损失能量' },
    ];
  },
  frictionLock: (dynName) => [
    { moment: 'release', shot: 'closeup', focus: dynName, title: '临界斜坡摩擦自锁检测', formula: 'tanθ = 0.50 = μ', note: '特写方块与斜坡贴合角：倾角正切恰好与摩擦系数相等' },
    { moment: 'at', atSec: 1.1, shot: 'closeup', focus: dynName, title: '自锁平衡态维持静卧', formula: 'mgsinθ ≤ μmgcosθ', note: '斜侧微距确认下滑分力被最大静摩擦平衡，未发生加速下冲' },
    { moment: 'end', shot: 'overview', focus: '', title: '调高倾角即可打破自锁对照', formula: 'θ > arctan(μ) → 滑动', note: '可在「物体属性」中微调摩擦或倾角，直观演示自锁临界突变' },
  ],
  conical: (dynName) => [
    { moment: 'release', shot: 'overview', focus: dynName, title: '圆锥摆三维稳态回转起点', formula: 'v = √(gLsinθ·tanθ)', note: '斜侧俯瞰 30° 半顶角圆锥，看切向初速与悬绳构成稳定平面' },
    { moment: 'at', atSec: 0.9, shot: 'closeup', focus: dynName, title: '张力水平分力提供向心力', formula: 'T·sinθ = mv²/ρ', note: '侧近距跟拍稳定圆环飞行：竖直拉力恰好平衡重力、球保持等高' },
    { moment: 'end', shot: 'overview', focus: '', title: '圆锥摆周期规律总览', formula: 'T = 2π√(Lcosθ/g)', note: '全景查看封闭圆形水平轨道与守恒条稳定性' },
  ],
  springGun: (dynName, ents) => {
    const ball = ents.filter((e) => e.physics?.body === 'dynamic').slice(-1)[0]?.name || dynName;
    return [
      { moment: 'release', shot: 'pair', focus: '弹簧', title: '压缩弹簧蓄积弹性势能待发', formula: 'Ep = 1/2kx²', note: '近距锁定压缩弹簧推板与待发射小球' },
      { moment: 'at', atSec: 0.25, shot: 'follow', focus: ball, title: '弹簧推板释放全速水平抛出', formula: '1/2kx² → 1/2mv²', note: '顺速度前方跟拍小球脱板飞出做标准平抛运动' },
      { moment: 'ground', shot: 'closeup', focus: ball, title: '平抛触地定格测量射程', formula: 'R = v0·√(2h/g)', note: '触地瞬间定格看落点位置与能量转换全账' },
      { moment: 'end', shot: 'overview', focus: '', title: '弹簧发射平抛全过程回顾', formula: 'Ep弹簧 → Ek + mgh损失', note: '拉回全景核对压缩储能、水平射程与落点的完整能量链路' },
    ];
  },
  flywheelBrake: (dynName, ents) => {
    const wheel = (ents || []).find((x) => /高速飞轮/.test(x.name || ''));
    return [
      { moment: 'release', shot: 'overview', focus: wheel?.name || dynName, title: '高速飞轮已带初始角速度，制动钳开始夹紧', formula: 'τf = μNR', note: '全景读辐条/相位点、固定零位参考线、制动钳与半径臂；N/R 是集总库仑输入，不冒充接触块变形' },
      { moment: 'at', atSec: 1.35, shot: 'closeup', focus: wheel?.name || dynName, title: '真实 solver ω(t) 近似线性下降', formula: 'α = -μNR/I', note: '特写制动块/摩擦力矩箭头与旋转矢量：扭矩每步由真实角速度方向决定，不是脚本减速' },
      { moment: 'at', atSec: 3.15, shot: 'pair', focus: wheel?.name || dynName, title: '接近停止：静摩擦边界只能钳到零', formula: 'tstop = I|ω0|/(μNR)', note: '对照零相位参考线读停角；clamp 不得跨过零点反向驱动' },
      { moment: 'end', shot: 'overview', focus: '', title: '停止时间/停角/耗散账实测核验', formula: 'θstop = Iω0²/(2μNR) · Wf=μNRθ', note: '收尾给出 ω(t) 线性拟合、停止时间、停止角、摩擦功与反向驱动检查；撤制动或斜轴必须诚实失败', holdMs: 5600 },
    ];
  },
  torsionPendulum: (dynName, ents) => {
    const disk = (ents || []).find((x) => /扭转圆盘/.test(x.name || ''));
    return [
      { moment: 'release', shot: 'overview', focus: disk?.name || dynName, title: '扭簧把圆盘从零位一侧静止释放', formula: 'τ = -κ(θ-θ0)', note: '全景读零位参考线、辐条与扭簧移动端：初始角 θ0=16.0°，轴承竖直且无摩擦' },
      { moment: 'at', atSec: 0.55, shot: 'closeup', focus: disk?.name || dynName, title: '恢复力矩随真实角位移反向变化', formula: 'Iθ¨ + κ(θ-θ0) = 0', note: '特写扭簧形变与 Rapier revolute 轴承；扭矩逐步由 solver 姿态角计算，不是脚本转角' },
      { moment: 'at', atSec: 1.45, shot: 'pair', focus: disk?.name || dynName, title: '一个理论周期附近回到同相位', formula: 'T = 2π√(I/κ)', note: '对照零位线和角量曲线：周期由 I 与 κ 决定，不是播放理论曲线' },
      { moment: 'end', shot: 'overview', focus: '', title: '用角过零实测核验扭摆公式', formula: 'κ×2 → T×1/√2 · I×2 → T×√2', note: '收尾给出理论/实测周期、κ、I、角振幅与 pass/fail；撤去扭簧或破坏铰链必须诚实失败', holdMs: 5600 },
    ];
  },
  compoundPendulumLab: (dynName, ents) => {
    const rodA = (ents || []).find((x) => /均匀刚性杆 A/.test(x.name || ''));
    const rodB = (ents || []).find((x) => /均匀刚性杆 B/.test(x.name || ''));
    return [
      { moment: 'release', shot: 'overview', focus: rodA?.name || dynName, title: '两根相同均匀杆同角静止释放', formula: 'T = 2π√(I_p/(mgd))', note: '蓝杆 A 支点在端点 d=L/2，橙杆 B 支点在 d=L/4；细参考线标出竖直平衡位与初始角 θ0=12.6°' },
      { moment: 'at', atSec: 0.72, shot: 'closeup', focus: rodA?.name || dynName, title: '重力矩驱动真实铰链摆动', formula: 'τ = -mgd·sinθ', note: '特写轴承与支点座：杆的每一次转向都来自 Rapier revolute joint，没有脚本角度' },
      { moment: 'at', atSec: 1.78, shot: 'pair', focus: rodB?.name || rodA?.name || dynName, title: '第一个周期附近：B 已微微领先', formula: 'I_p = I_c + md²', note: '两杆初始同相；支点位置不同使周期差逐周期积累，而不是开头人为错相' },
      { moment: 'at', atSec: 3.55, shot: 'overview', focus: '', title: '相位差积累肉眼可见', formula: 'T_A=2π√(2L/3g) · T_B=2π√(7L/12g)', note: '对照细竖直参考线读角位置：质量相同并不代表周期相同，质量分布与支点距离共同决定周期' },
      { moment: 'end', shot: 'overview', focus: '', title: '支点位置改变周期的实测核验', formula: 'T_A/T_B = √(8/7) ≈ 1.069', note: '收尾对照两杆角过零实测周期：解释器给出理论/实测/比值误差与 pass-fail，不硬套大角或质心支点配置', holdMs: 5600 },
    ];
  },
  leverTorqueLab: (dynName, ents) => {
    const beamA = (ents || []).find((x) => /刻度杠杆梁 A/.test(x.name || ''));
    const beamB = (ents || []).find((x) => /刻度杠杆梁 B/.test(x.name || ''));
    const massB = (ents || []).find((x) => /焊接质量块 B1/.test(x.name || ''));
    return [
      { moment: 'release', shot: 'overview', focus: beamA?.name || dynName, title: '双台同质量组静止释放：先猜哪台会转', formula: 'ΣM = Σ(r×F)', note: '左台支点过梁质心且三块质量配平；右台支点向 +x 偏移 0.22m，厘米刻度尺零点就是各自真实支点' },
      { moment: 'equilibrium', shot: 'closeup', focus: beamA?.name || dynName, title: '左台 ΣM≈0 保持近平衡', formula: '1.20×0.75 = 0.60×0.60 + 0.50×1.08', note: '特写支点与刻度：它不是被脚本锁住，仍是动态梁+真实 fixed joint 质量块；微小残量会在解释中披露' },
      { moment: 'at', atSec: 0.22, shot: 'closeup', focus: beamB?.name || beamA?.name || dynName, title: '右台净重力矩开始真实角加速', formula: 'α = τ/I', note: '支点偏移后同一质量组对支点取矩不再相消；铰链只提供转轴约束，不提供马达或锁定' },
      { moment: 'at', atSec: 0.72, shot: 'pair', focus: massB?.name || beamB?.name || dynName, title: '同一质量组，支点不同，运动命运不同', formula: 'τ = r×F（必须对真实支点取矩）', note: '同框对照左右梁转角：不能只看质量块相对梁的位置，杠杆定律的力臂永远相对支点' },
      { moment: 'end', shot: 'overview', focus: '', title: 'ΣM=0 与 α=τ/I 双对照核验', formula: '平衡 ΣM=0 · 失衡 α=τ/I', note: '收尾全景回看：解释器用梁的真实 ωz 初段斜率对照理论初角加速度，并列出每块质量的力矩/惯量贡献与 pass-fail', holdMs: 5600 },
    ];
  },
  gyroscopePrecession: (dynName, ents) => {
    const gyro = (ents || []).find((x) => x.type === 'gyroscope');
    const pivot = (ents || []).find((x) => /支点座/.test(x.name || ''));
    const focus = gyro?.name || dynName;
    return [
      { moment: 'release', shot: 'overview', focus, title: '高速自转轮水平释放：先猜会不会直接倒下', formula: 'τ = r×mg', note: '支点在一端、质心距 r=0.38m；轮面辐条/相位点显示真实自转，不是装饰动画' },
      { moment: 'at', atSec: 0.75, shot: 'closeup', focus: pivot?.name || focus, title: '重力矩垂直于角动量：方向开始进动', formula: 'dL/dt = τ', note: '特写球窝支点：理想支点提供位置约束但不提供摩擦阻尼；L 的方向改变而非先倒下' },
      { moment: 'at', atSec: 2.2, shot: 'follow', focus, title: '轴端绕竖直方向稳定扫过方位角', formula: 'Ω ≈ mgr/(I_sω_s)', note: '跟拍轮轴：自转越快角动量越大，同样重力矩造成的进动反而越慢' },
      { moment: 'at', atSec: 4.4, shot: 'oblique', focus, title: '快进动近似与微小章动同屏可读', formula: 'T = 2π/Ω', note: '斜侧视角对照水平刻度：章动没有被人工抹掉，解释器会报告章动半幅和能量漂移' },
      { moment: 'end', shot: 'overview', focus, title: '进动率、角动量、重力矩三重核验', formula: 'Ω ≈ mgr/(I_sω_s) · L_s=I_sω_s', note: '收尾全景回看完整进动轨迹：解释器用积分质心轨迹方位角斜率测 Ω，输出理论/实测/误差/pass-fail；低自转不得伪造成稳定进动', holdMs: 5600 },
    ];
  },
  massivePulleyAtwood: (dynName, ents) => {
    const pulley = (ents || []).find((x) => x.type === 'pulley');
    const left = (ents || []).find((x) => /左侧悬挂质量块/.test(x.name || ''));
    const right = (ents || []).find((x) => /右侧悬挂质量块/.test(x.name || ''));
    const th = pulley?.physics?.inertia?.tensor?.[2]?.[2] ?? 0;
    return [
      { moment: 'release', shot: 'overview', focus: pulley?.name || dynName, title: '带质量滑轮静止释放：先猜轻滑轮结论是否仍成立', formula: '(m1−m2)g=(m1+m2+I/R²)a', note: `轮面辐条和相位点会随真实刚体转动；滑轮 I=${th.toFixed(4)}kg·m² 是动态约束输入，不是装饰质量数字` },
      { moment: 'at', atSec: 0.38, shot: 'closeup', focus: pulley?.name || dynName, title: '绳-轮无打滑：v=Rω、a=Rα', formula: 'T1−T2=Ia/R²', note: '特写轮缘切点与辐条角位移：滑轮角加速必须由两侧张力差提供，因此 T1 与 T2 不相等' },
      { moment: 'at', atSec: 0.82, shot: 'pair', focus: left?.name || pulley?.name || dynName, title: 'I/R² 作为等效质量拖慢两侧连接体', formula: 'a=(m1−m2)g/(m1+m2+I/R²)', note: '同框看重侧下落与轻侧上升：不是脚本位移，位置来自每步约束冲量后的半隐式积分' },
      { moment: 'end', shot: 'overview', focus: right?.name || pulley?.name || dynName, title: '转动、张力差与 I→0 极限三重核验', formula: 'T1=m1(g−a) · T2=m2(g+a)', note: '收尾对照解释器：理论/实测 a、Rα、T1/T2 与无打滑残差同屏；I→0 必须退回理想 Atwood，改动 I/R 或质量必须改变 a', holdMs: 5400 },
    ];
  },
  hingePend: (dynName) => [
    { moment: 'release', shot: 'overview', focus: dynName, title: '刚体均质长杆复摆初态释放', formula: 'T = 2π√(2L/3g)', note: '展示顶端铰链转轴与均匀直杆质量分布，区别于质点单摆' },
    { moment: 'lowest', shot: 'closeup', focus: dynName, title: '复摆摆过最低点角速度峰值', formula: 'mg(L/2)(1-cosθ)=1/2Iω²', note: '特写摆杆最低竖直瞬间：转动惯量 I = mL²/3 决定周期比单摆更短' },
    { moment: 'end', shot: 'overview', focus: '', title: '复摆刚体转动周期核验', formula: 'L等效 = 2L/3', note: '拉回全景对照等效摆长与实测摆动周期' },
  ],
  spin: (dynName, ents) => {
    const slider = ents.find((e) => e.name?.includes('滑块') || e.type === 'box') || dynName;
    return [
      { moment: 'release', shot: 'overview', focus: '', title: '转台高速起转 · 内槽滑块待滑', formula: 'L = I0·ω0', note: '高俯瞰转台与径向滑块，轴承无外力矩总角动量严格守恒' },
      { moment: 'at', atSec: 0.6, shot: 'closeup', focus: slider?.name || dynName, title: '滑块离心外滑致转动惯量增大', formula: 'I(t) ↑ → ω(t) ↓', note: '俯斜近拍滑块沿径向滑槽外移，转台角速度同步显著放慢' },
      { moment: 'end', shot: 'overview', focus: '', title: '无外力矩角动量守恒总览', formula: 'I1·ω1 = I2·ω2', note: '拉高总览轨迹螺旋外扩与底部角动量 L 零漂移校验' },
    ];
  },
  sinkfloat: (dynName) => [
    { moment: 'release', shot: 'overview', focus: '', title: '多密度物体同浴对比沉浮', formula: 'F浮 = ρ液·g·V排', note: '斜透视液体水槽同时对比不同密度球体受力差异' },
    { moment: 'at', atSec: 0.9, shot: 'closeup', focus: dynName, title: '液面附近上浮与下沉分道扬镳', formula: 'ρ物 < ρ液 → 上浮；ρ物 > ρ液 → 沉底', note: '特写看低密度球冲出液面阻尼震荡归位，高密度球直沉槽底' },
    { moment: 'end', shot: 'overview', focus: '', title: '阿基米德悬浮平衡总结', formula: '漂浮：mg = ρ液·g·V排', note: '拉回全景查看水下静止与液面漂浮各自的排开体积比例' },
  ],
  celestial: (dynName) => [
    { moment: 'release', shot: 'overview', focus: '', title: '恒星-行星万有引力圆轨道起点', formula: 'v = √(GM/r)', note: '高角度俯瞰轨道平面，切向速度恰与向心引力平衡' },
    { moment: 'at', atSec: 1.5, shot: 'overview', focus: dynName, title: '引力始终指向圆心做匀速圆周', formula: 'GMm/r² = mv²/r', note: '持续高角摇臂观察半径恒定、角动量与机械能双重零漂移' },
    { moment: 'end', shot: 'overview', focus: '', title: '开普勒轨道周期与守恒检验', formula: 'T = 2π√(r³/GM)', note: '对照完整封闭圆环轨迹与底部轨道偏心率 e≈0 读数' },
  ],
  curvedRace: (dynName) => [
    { moment: 'release', shot: 'overview', focus: '', title: '直坡与凹曲面等高同步发车', formula: 'h直 = h曲', note: '全景并列对比直线斜坡与顶端更陡的凹曲面滑道' },
    { moment: 'at', atSec: 0.55, shot: 'overview', focus: dynName, title: '曲面球提前加速显著领先', formula: 'v均(曲) > v均(直)', note: '看曲面通道利用先陡后缓加速抢占先机、率先冲到底部' },
    { moment: 'end', shot: 'overview', focus: '', title: '末速率相同而耗时不同结论验证', formula: 'v末 = √(2gh) 相等', note: '拉高核对两球出坡瞬间的速度相同但行程时间一快一慢' },
  ],
  bowlOsc: (dynName) => [
    { moment: 'release', shot: 'overview', focus: dynName, title: '光滑碗壁内边缘高位静止释放', formula: 'Ep = mgΔh', note: '俯斜视角显露碗面曲率，小球沿圆弧凹面滑落' },
    { moment: 'lowest', shot: 'closeup', focus: dynName, title: '碗底最低点支持力超重峰值', formula: 'N - mg = mv²/R', note: '低斜特写碗底极速瞬间，等价于摆长等于曲率半径 R 的单摆' },
    { moment: 'end', shot: 'overview', focus: '', title: '曲面约束简谐振荡总结', formula: 'T ≈ 2π√(R/g)', note: '全景查看对称往复弧线与机械能守恒波形' },
  ],
  magneticMirrorLab: (dynName, ents) => {
    const ion = (ents || []).find((x) => /磁镜正离子|正离子|负离子/.test(x.name || '') && x.physics?.charge) || (ents || []).find((x) => x.physics?.charge);
    const focus = ion?.name || dynName;
    const layout = assessMagneticMirrorLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    const live = assessMagneticMirrorLayout({ entities: ents || [] }, { enabledOnly: true });
    const th = layout ? magneticMirrorTheory(layout) : null;
    const enabled = layout?.bottle?.params?.enabled !== false;
    const kk = layout?.curvatureK || 0;
    const canonical = !!(live.layout && live.issues.length === 0 && enabled && kk > 0 && th?.trappedPredicted);
    if (layout && (!enabled || !(kk > 0))) {
      const why = !enabled ? '磁场被关闭' : '曲率 k=0';
      return [
        { moment: 'release', shot: 'overview', focus, title: `${why}：磁镜负向反证开始`, formula: !enabled ? 'B=0 → q(v×B)=0' : 'k=0 → 无端部磁汇聚', note: '本幕组不再使用 mirror condition/μ 镜点语言；观察轨迹是否如实退化为直线或普通螺旋' },
        { moment: 'at', atSec: 0.8, shot: 'closeup', focus, title: '磁镜前提不存在', formula: 'v∥ 不应被镜向反转', note: '若仍出现程序化折返，就是假反射；解释器必须 supported:false' },
        { moment: 'at', atSec: 2.0, shot: 'oblique', focus, title: '负向证据已经足够', formula: '无磁汇聚 ⇒ 无磁镜反射', note: '端盒穿出或持续螺旋都是正确反证，不能伪装成周期性磁镜' },
        { moment: 'end', shot: 'overview', focus, title: '负向收官：无磁镜可认证', formula: 'unsupported ≠ 数值失败', note: 'end 只承认退化运动事实，不声称 mirror condition 已验证' },
      ];
    }
    if (!canonical) {
      const bad = live.issues.join('；') || '结构/损失锥前提不满足';
      return [
        { moment: 'release', shot: 'overview', focus, title: '场景偏离可认证磁镜切片', formula: '单粒子 + 连续二次磁瓶', note: `当前问题：${bad}；损失锥逃逸是合法负向证据，但不能按被困磁镜解释` },
        { moment: 'at', atSec: 1.2, shot: 'closeup', focus, title: '先检查投掷角与端盖', formula: 'sin²θ0 > B0/Bend', note: '垂直速度份额太小会真实穿端逃逸；这不是被困反射，也不是测量失败' },
        { moment: 'end', shot: 'overview', focus, title: '结构/损失锥负向收官', formula: '前提缺失 → unsupported', note: '本收尾只承认真实逃逸或结构污染，不声称磁镜测量通过' },
      ];
    }
    const omegaAx = Math.max(0.2, layout.vPerp0 * Math.sqrt(Math.max(kk, 1e-9) / Math.max(layout.B0, 1e-9)));
    const t1 = +(Math.PI / (2 * omegaAx)).toFixed(2);
    const half = +(Math.PI / omegaAx).toFixed(3);
    const t2 = +(t1 + half).toFixed(2), t3 = +(t1 + 2 * half).toFixed(2), t4 = +(t1 + 3 * half).toFixed(2), t5 = +(t1 + 3.55 * half).toFixed(2);
    return [
      { moment: 'release', shot: 'overview', focus, title: '带电粒子从磁瓶中心出发：先猜会不会回头', formula: 'B(x,r) 连续非均匀', note: '两端铜线圈画出真实汇聚磁场；轨迹必须由 Boris q(v×B) 积分形成，不是预写往返曲线' },
      { moment: 'at', atSec: 0.45, shot: 'closeup', focus, title: '磁力不做功，只重排平行/垂直动能', formula: 'F=q(v×B)⊥v', note: '特写速度分解：总速率保持常数；向强场运动时 v⊥ 增大、v∥ 减小' },
      { moment: 'at', atSec: t1, shot: 'follow', focus, title: '第一次磁镜反射：v∥ 真实变号', formula: 'μ=mv⊥²/(2B) 近似守恒', note: `理论 mirror condition：sin²θ0=${layout.pitchSinSq.toFixed(3)}=B0/Bmirror，Bmirror≈${th.Bmirror.toFixed(2)}T` },
      { moment: 'at', atSec: t2, shot: 'oblique', focus, title: '另一端再次反射：磁瓶两端都是镜', formula: 'x转折由轨迹独立测量', note: '解释器只在 v∥ 符号反转处读取位置和 |B|；理论曲线不参与制造转折点' },
      { moment: 'at', atSec: t3, shot: 'follow', focus, title: '往返周期与 μ 近似同时接受检验', formula: '纯磁场不做功', note: '观察速率几乎不变、μ 只有小幅绝热偏差；若 μ 被强制精确守恒，也应视为作弊' },
      { moment: 'at', atSec: t4, shot: 'oblique', focus, title: '反射位置随 k/B0/投掷角可预测移动', formula: 'sin²θ0=B0/Bmirror', note: '改大垂直份额镜点内移；落入损失锥则穿端逃逸。负 q 反转回旋手性但不取消磁镜' },
      { moment: 'at', atSec: t5, shot: 'overview', focus, title: '测量窗闭合前检查重复性', formula: '相邻端点半往返≈同相间隔', note: 'end 不是定时器：核心解释完成后还要再等两次真实 v∥ 反射节拍，才按测量完成收官', holdMs: 3600 },
      { moment: 'end', shot: 'overview', focus, title: '磁镜测量总结：转折、|B|、μ、能量闭环', formula: 'sin²θ=B0/Bm · |v|守恒', note: '全景回看真实 Boris 轨迹：磁镜反射由连续非均匀磁场自然产生；μ 是近似不变量，不是强加约束' },
    ];
  },
  rutherfordScatteringLab: (dynName, ents) => {
    const ion = (ents || []).find((x) => x.physics?.charge);
    const focus = ion?.name || dynName;
    const layout = assessRutherfordLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    const th = layout ? rutherfordTheory(layout) : null;
    // 变式会改 Q/b/v∞：散射角、碰撞参数与近心/出射远场观察窗一律从当前 layout+theory
    // 实算。斥力前提消失或 layout 本身不合法时，导演只做负向诚实叙事，不等待不存在的
    // “最近距离/远场散射”事件。
    if (!layout || !th) {
      return [
        { moment: 'release', shot: 'overview', focus, title: '入射几何不满足卢瑟福散射切片', formula: 'b>0 · 远场入射 · 单源中心场', note: '当前结构不能被解释器认证；导演只观察真实轨迹，不套用排斥双曲线公式' },
        { moment: 'at', atSec: 0.8, shot: 'closeup', focus, title: '先核对碰撞参数与源核几何', formula: 'b≈0 退化散射 ≠ Rutherford scattering', note: '零碰撞参数会沿入射轴发生库伦回弹；核内穿越/结构缺失也都必须 supported:false，这里没有可等待的标准近心散射事件' },
        { moment: 'end', shot: 'overview', focus, title: '负向收官：不能按卢瑟福散射解释', formula: '结构前提缺失 → unsupported', note: '本收尾只在源核碰撞/核内穿越，或零碰撞参数库伦回弹后离开局部测量域等真实证据闭合时触发；不伪报散射角或守恒账闭环' },
      ];
    }
    if (Math.abs(th.alpha) <= 1e-12) {
      return [
        { moment: 'release', shot: 'overview', focus, title: '零源电荷对照：没有库伦散射', formula: 'Q=0 → E=0', note: `初速 v=(${layout.beam.v0.map((x) => _num(x, 2)).join(',')})m/s；应保持惯性直线，θ 与最近距离都不是有效散射测量` },
        { moment: 'at', atSec: 0.9, shot: 'follow', focus, title: '速度方向与大小保持不变', formula: 'r(t)=r0+v0t', note: '特写真实速度矢量：若轨迹弯转，说明场输入或积分链被污染；不能把这称为小角散射' },
        { moment: 'end', shot: 'overview', focus, title: '负向收官：直线证据，不是散射验证', formula: 'Qq=0 ⇒ unsupported', note: 'end 只在直线穿越局部测量域的真实几何证据闭合后触发；解释器不得伪报 θ=0 的散射成功' },
      ];
    }
    if (!th.repulsive) {
      return [
        { moment: 'release', shot: 'overview', focus, title: '吸引中心场对照：排斥卢瑟福公式失效', formula: 'Qq<0 → 非排斥散射', note: `吸引 inverse-square 轨道仍由 Boris 真实积分；b≈${th.impactParameter.toFixed(2)}m 只描述入射几何，不能套 tan(θ/2) 排斥式` },
        { moment: 'at', atSec: 0.9, shot: 'follow', focus, title: '轨道可弯向源核，但不是本切片验证对象', formula: 'attractive orbit ≠ Rutherford repulsion', note: '特写真实径向场与速度变化；撞核/束缚或穿越都必须由解释链诚实失败，不用排斥公式补洞' },
        { moment: 'end', shot: 'overview', focus, title: '负向收官：吸引轨道不是卢瑟福散射', formula: '前提相反 → unsupported', note: '本收尾不等待出射远场散射窗；只在撞核/核内穿越或离开局部测量域的真实证据闭合后确认排斥散射前提不存在' },
      ];
    }
    const times = _rutherfordEventTimes(layout, th);
    // O-009：径向时间积分失败绝不能静默落回 canonical 1.52/2.05/2.72。
    // 这不是“差不多”的教学时刻，而是错误物理；降级为只观察释放与真实负向/测量收官。
    if (!times) {
      return [
        { moment: 'release', shot: 'overview', focus, title: '卢瑟福时刻积分不可用：导演降级', formula: 'radial time integral failed', note: `当前 v∞=${th.vInfinity.toFixed(2)}m/s、b=${th.impactParameter.toFixed(2)}m 的径向轨道时间未能可信积分；不排近心/远场定时卡，也不复用 canonical 时刻` },
        { moment: 'end', shot: 'overview', focus, title: '降级收官：只承认实测轨迹证据', formula: 'no synthetic periapsis schedule', note: 'end 仍只能由运行时真实近心/出射远场或负向终端证据触发；解释器独立判定 supported/pass，导演不用理论时刻补洞' },
      ];
    }
    const tApproach = +Math.max(0.34, times.periapsis * 0.47).toFixed(2);
    const tPeri = +times.periapsis.toFixed(2);
    const tOut = +times.outgoingFar.toFixed(2);
    const tAudit = +times.audit.toFixed(2);
    return [
      { moment: 'release', shot: 'overview', focus, title: '带电粒子以碰撞参数 b 掠过固定源电荷', formula: 'E(r)=kQ r/r³ · F=qE', note: `先猜偏转角：渐近 b≈${th.impactParameter.toFixed(2)}m、v∞≈${th.vInfinity.toFixed(2)}m/s。径向场由 pointCharge profile 全空间采样，粒子只经 Boris q(E+v×B) 积分` },
      { moment: 'at', atSec: tApproach, shot: 'closeup', focus, title: '库伦斥力随 1/r² 增强，轨迹开始弯曲', formula: 'K+qφ 守恒 · L=m r×v 守恒', note: `观察窗由当前 v∞/b/Q 的径向轨道时间实算（近心估计 t≈${tPeri.toFixed(2)}s）；任何轨迹点都不是理论曲线回写` },
      { moment: 'at', atSec: tPeri, shot: 'follow', focus, title: '最近距离附近：横向冲量达到最大', formula: 'r_min 由轨迹实测', note: `理论对照 rmin≈${th.closestDistance.toFixed(3)}m；若撞上有限带电球或进入核内，解释链必须诚实失败` },
      { moment: 'at', atSec: tOut, shot: 'follow', focus, title: '出射远场：速度方向趋于稳定', formula: 'tan(θ/2)=kQq/(m v∞²b)', note: `理论对照 θ≈${th.scatteringAngleDeg.toFixed(1)}°；屏幕上 θ 标注只读取当前/末段真实速度方向，入射渐近线与 b 标注同屏可见` },
      { moment: 'at', atSec: tAudit, shot: 'oblique', focus, title: '用守恒账审计散射测量', formula: 'Δ(K+qφ)≈0 · ΔL≈0', note: '右栏独立拟合远场初末速度夹角，并核对渐近速率恢复、最近距离、能量与角动量漂移', holdMs: 3400 },
      { moment: 'end', shot: 'overview', focus, title: '卢瑟福散射总结：b/Q/v∞ 控制偏转角', formula: 'θ由远场速度夹角测量', note: 'end 不是计时器：必须已过近心点并进入出射远场测量窗。Q=0 直线、吸引 Q 或零碰撞参数退化散射都不能套用排斥散射结论' },
    ];
  },

  capacitorDeflectionLab: (dynName, ents) => {
    const ion = (ents || []).find((x) => x.physics?.charge);
    const cap = (ents || []).find((x) => x.type === 'field' && x.params?.profile?.kind === 'parallelPlateCapacitor');
    const screen = (ents || []).find((x) => x.type === 'detector');
    const focus = ion?.name || dynName;
    const layout = assessCapacitorLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    const th = layout ? capacitorTheory(layout) : null;
    const tEnter = layout?.beam?.enterTime ?? 0.44;
    const tExit = layout?.beam?.exitTime ?? 1.19;
    const tHit = th?.screen?.totalTime ?? 1.82;
    const eTxt = th ? th.electricField.toFixed(3) : '—';
    const aTxt = th ? th.acceleration.toFixed(3) : '—';
    return [
      { moment: 'release', shot: 'overview', focus, title: '带电粒子水平射入平行板电容器', formula: 'E = V/d · a = qE/m', note: `先猜偏转方向：V/d 派生 E=${eTxt}V/m，手写场向量不是第二权威；两块金属板是真实固定碰撞体` },
      { moment: 'at', atSec: Math.max(0.28, tEnter - 0.08), shot: 'closeup', focus, title: '进入板间：匀强电场只存在于板间盒', formula: 'fringe field ignored', note: '特写极板极性/间距/电压读数与内部场线；盒外严格 E=0，边缘场没有秘密参与' },
      { moment: 'at', atSec: +((tEnter + tExit) / 2).toFixed(2), shot: 'follow', focus, title: '板内抛物线：横向匀加速、纵向匀速', formula: 'y = ½at² · x = v0t', note: `理论 a=${aTxt}m/s²；轨迹必须由 Boris 每个子步采样同一 capacitor profile 积分，不是预写抛物线` },
      { moment: 'at', atSec: +(tExit + 0.03).toFixed(2), shot: 'closeup', focus, title: '出场瞬间：横向速度保留，之后不再加速', formula: 'vy = at · vx = v0', note: '出场后盒外 E=0，轨迹应切线式延续成匀速直线；这一步是边缘场理想化的直接反证窗口' },
      { moment: 'at', atSec: Math.max(+(tHit - 0.10).toFixed(2), +(tExit + 0.18).toFixed(2)), shot: 'oblique', focus: screen?.name || focus, title: '荧光屏等待真实命中读数', formula: 'y屏 = ½at² + vy·t后', note: '亮斑位置/时刻来自 detector 子步穿越账；右栏同时对照板内二次曲率、出场角与盒外直线拟合', holdMs: 3600 },
      { moment: 'end', shot: 'overview', focus: screen?.name || focus, title: '电容器偏转测量总结：V/d 到屏读数闭环', formula: 'a=qV/(md) · C=εA/d', note: '全景回看真实轨迹与极板：C/Q/U 只作解释派生量；end 由 detector 命中后的测量窗触发，高偏转变式会真实撞板' },
    ];
  },
  particleCollisionLab: (dynName, ents) => {
    const ion = (ents || []).find((x) => x.physics?.charge);
    const plate = (ents || []).find((x) => /靶板|碰撞靶|金属板/.test(x.name || ''));
    const focus = ion?.name || dynName;
    const layout = assessParticleCollisionLayout({ entities: ents || [] }, { enabledOnly: false }).layout;
    const th = layout ? particleCollisionTheory(layout) : null;
    const eTxt = layout ? layout.restitution.toFixed(2) : '—';
    const magOn = !!(layout && layout.magneticEnabled);
    return [
      { moment: 'release', shot: 'overview', focus, title: '带电粒子斜射金属靶板：先猜切向会不会变', formula: 'v = vt + vn n', note: `靶板倾角与法线真实参与碰撞；charge.restitution=${eTxt}。轨迹不是预写反弹动画，先由 Boris 积分飞向靶板` },
      { moment: 'at', atSec: 0.42, shot: 'closeup', focus, title: '接近靶板：磁场已经在弯曲入射轨迹', formula: 'F = q(v×B) ⊥ v', note: magOn ? '特写入射速度方向：碰撞定律必须用命中瞬间速度分解，不能拿发射速度硬套' : '无场对照中入射直线接近靶板；碰撞定律仍按命中瞬间速度分解' },
      { moment: 'contact', shot: 'closeup', focus: plate?.name || focus, title: '真实连续命中：无摩擦法向冲量', formula: 'v′t=vt · v′n=−e vn', note: '命中时刻/位置/法线来自 Rapier collider shape-cast 与 particleCollisions 账；定格核对切向守恒、法向恢复率与 ΔK' },
      { moment: 'at', atSec: 1.45, shot: 'follow', focus, title: '碰撞后不是直线动画：洛伦兹力继续作用', formula: magOn ? 'r = v′⊥/(|q|B/m)' : 'B=0 → v′ 保持不变', note: magOn ? '反弹后的速率由碰撞决定，随后纯磁场只改变方向；速度方向角速率独立测量弯曲半径' : '无场对照应保持匀速直线；若仍声称圆半径即为伪证' },
      { moment: 'at', atSec: 2.25, shot: 'oblique', focus, title: '能量/冲量审计同时上账', formula: 'ΔK · J · 固定靶约束反冲', note: '固定靶反冲由外部约束承担；dynamic 靶变式审计粒子+靶线动量闭合、r×J 角冲量与接触点动态恢复率', holdMs: 3200 },
      { moment: 'end', shot: 'overview', focus, title: '碰撞测量总结：反射律与磁弯曲闭环', formula: '切向守恒 · 法向 e · 磁弯曲', note: 'end 由真实碰撞事件后的测量窗触发；点粒子刚性表面 billiard 不建模材料吸收/隧穿/电离/摩擦/热' },
    ];
  },
  helicalMotionLab: (dynName, ents) => {
    const ion = (ents || []).find((x) => /正离子|v∥/.test(x.name || ''));
    const screen = (ents || []).find((x) => x.type === 'detector');
    const focus = ion?.name || dynName;
    const all = assessHelicalLayout({ entities: ents || [] }, { enabledOnly: false });
    const live = assessHelicalLayout({ entities: ents || [] }, { enabledOnly: true });
    const layout = all.layout || live.layout;
    const th = layout ? helicalTheory(layout) : null;
    const magEnabled = layout?.magnetic?.params?.enabled !== false;
    const bValid = !!(layout && layout.Bmag > 1e-9);
    const vpar = layout?.vParallel || 0;
    const planar = !!(live.layout && live.issues.length === 0 && magEnabled && bValid
      && Math.abs(vpar) <= Math.max(1e-5, (layout?.speed0 || 0) * 1e-4));
    const canonical = !!(live.layout && live.issues.length === 0 && magEnabled && bValid && !planar);
    const inertialNegative = !!(layout && (!magEnabled || !bValid));
    const period = th && Number.isFinite(th.period) ? th.period : 1.3962634015954636;
    const tFirst = +(period + 0.084).toFixed(2);
    const tSecond = +(2 * period + 0.087).toFixed(2);
    let hitT = null;
    if (layout && screen && Math.abs(vpar) > 1e-6) {
      const bp = layout.bHat, sp = screen.transform?.pos || [0, 0, 0];
      const axial = (sp[0] - layout.pos0[0]) * bp[0] + (sp[1] - layout.pos0[1]) * bp[1] + (sp[2] - layout.pos0[2]) * bp[2];
      if (axial / vpar > 0) hitT = axial / vpar;
    }
    const tEndpoint = +(hitT ? Math.max(tSecond + 0.12, hitT - 0.68) : tSecond + period).toFixed(2);

    // canonical：v∥≠0、结构纯净且带出场屏。节拍公式按当前 B/q/m/屏位实算；
    // canonical 数值正好回到原 1.48/2.88/4.28s 叙事，正向变式自动跟随周期变化。
    if (canonical) {
      return [
        { moment: 'release', shot: 'overview', focus, title: '初速斜入匀强磁场：先猜半径由哪个分量决定', formula: 'v = v∥ + v⊥', note: 'B 沿 +x；v∥ 沿轴前进，v⊥ 在垂直平面内回旋。轨迹必须由 Boris 积分形成，不是预写螺旋线' },
        { moment: 'at', atSec: 0.42, shot: 'closeup', focus, title: '磁力只改变 v⊥ 方向，不做功', formula: 'F = q(v×B) ⊥ v', note: '特写速度分解标注：v∥ 保持常数，v⊥ 的大小不变但方向连续旋转，合速率守恒' },
        { moment: 'at', atSec: tFirst, shot: 'follow', focus, title: '第一圈闭合：周期由 q/m/B 决定', formula: 'T = 2πm/(|q|B)', note: '跟拍首个近似同相位置；相位展开测周期，而非套公式冒充测量' },
        { moment: 'at', atSec: tSecond, shot: 'oblique', focus, title: '三维等距螺旋显形：v∥ 只拉开螺距', formula: 'p = v∥T · r = mv⊥/(|q|B)', note: '斜轴视角同时看到圆周投影与沿轴推进；若 v∥=0，轨迹应退化为平面圆' },
        { moment: 'at', atSec: tEndpoint, shot: 'oblique', focus: screen?.name || focus, title: '出场屏等待真实命中端点', formula: '磁场不做功 → |v| 守恒', note: '荧光屏位于场区内，命中时间/位置/速率来自 detector 子步穿越账；端点证据不参与反推半径', holdMs: 4200 },
        { moment: 'end', shot: 'overview', focus: screen?.name || focus, title: '螺旋测量总结：r、T、p 三链独立闭环', formula: 'T=2πm/(|q|B) · p=v∥T', note: '全景回看真实 Boris 螺旋：圆拟合半径、相位展开周期、轴向回归螺距与速率守恒相互印证' },
      ];
    }

    // v∥=0 是合法退化而不是坏动画：轨迹是无界平面圆。文本绝不再承诺轴向推进或屏幕端点；
    // end 由核心卡之后的真实圆周相位/折返节拍裁决，不用固定时刻假装演完。
    if (planar) {
      const tThird = +(3 * period + 0.10).toFixed(2);
      return [
        { moment: 'release', shot: 'overview', focus, title: '初速垂直磁场：平面圆反证开始', formula: 'v∥=0 · v = v⊥', note: 'B 沿 +x 而初速没有 x 分量；洛伦兹力只会在 yz 平面内改变速度方向' },
        { moment: 'at', atSec: 0.42, shot: 'closeup', focus, title: '磁力始终垂直速度，不做功', formula: 'F = q(v×B) ⊥ v', note: '特写速度分解标注：平行分量消失，垂直分量大小不变、方向连续旋转' },
        { moment: 'at', atSec: tFirst, shot: 'follow', focus, title: '第一圈闭合：周期仍由 q/m/B 决定', formula: 'T = 2πm/(|q|B)', note: '跟拍同相位置；周期从相位展开测得，半径从平面圆拟合测得' },
        { moment: 'at', atSec: tSecond, shot: 'oblique', focus, title: 'v∥=0：圆周始终留在同一平面', formula: 'p = v∥T ≈ 0', note: '轴向坐标保持常数，径向包络仍是圆；这正是三维螺旋的平面圆退化极限' },
        { moment: 'at', atSec: tThird, shot: 'oblique', focus: screen?.name || focus, title: '出场屏无命中也是正确证据', formula: 'x = x0 · |v| 守恒', note: '粒子没有轴向位移，屏幕不出现亮点；这份“无命中”与平面圆几何一致，不能伪装成端点' },
        { moment: 'end', shot: 'overview', focus, title: '平面圆测量总结：r/T 闭环，螺距归零', formula: 'r=mv⊥/(|q|B) · p≈0', note: '全景回看真实 Boris 平面圆：圆拟合半径、相位周期、近零轴向回归相互印证；end 由圆周节拍而非计时器收官' },
      ];
    }

    // 关 B/零 B 是负向对照：物理结论是惯性直线。导演不得继续讲回旋，
    // end 由“核心卡之后速度方向/大小持续不变”的惯性直线证据收官。
    if (inertialNegative) {
      const why = !magEnabled ? '磁场被关闭' : '磁场向量为零';
      return [
        { moment: 'release', shot: 'overview', focus, title: `${why}：负向反证开始`, formula: 'B=0 → F = q(v×B) = 0', note: '没有横向洛伦兹力，粒子应做惯性直线运动；本幕组不再使用回旋周期、半径或螺距语言' },
        { moment: 'at', atSec: 0.7, shot: 'closeup', focus, title: '速度方向保持不变', formula: 'a = 0 · v = v0', note: '特写当前速度箭头：方向不旋转、大小不变化；若出现弯转就说明场或积分状态被错误保留' },
        { moment: 'at', atSec: 1.5, shot: 'follow', focus, title: '直线证据：没有圆心也没有相位闭合', formula: 'r(t) = r0 + v0t', note: '轨迹与初速度共线；平面圆拟合/相位展开在这种场景没有合法对象' },
        { moment: 'at', atSec: 2.4, shot: 'oblique', focus: screen?.name || focus, title: '屏幕无命中不是“等待中的螺旋”', formula: '无回旋 ⇒ 无端点回旋证据', note: '直线轨迹偏离荧光屏有限面；即使经过附近，也只能说明惯性飞行，不能当作螺旋出场端点' },
        { moment: 'at', atSec: 3.2, shot: 'oblique', focus, title: '负向结论已足：无磁场则无螺旋', formula: 'B=0 ⇒ ωc 不存在', note: '持续匀速直线已经足够反证纯磁螺旋；解释器对关 B/零 B 必须 supported:false' },
        { moment: 'end', shot: 'overview', focus, title: '负向收官：惯性直线，不是螺旋', formula: 'v恒定 · 无T/r/p', note: 'end 由核心卡之后连续匀速直线证据触发；它诚实说明无螺旋，而不是补一场不存在的命中' },
      ];
    }

    // 结构被加电场/多粒子/约束污染时，不给 canonical 叙事背书。
    const bad = live.issues.join('；') || all.issues.join('；') || '结构不完整';
    return [
      { moment: 'release', shot: 'overview', focus, title: '场景已偏离纯磁螺旋切片', formula: '单粒子 + 纯匀强B', note: `当前结构问题：${bad}；导演只作负向观察，不把轨迹讲成标准等距螺旋` },
      { moment: 'at', atSec: 0.8, shot: 'closeup', focus, title: '先检查结构再谈公式', formula: 'T/r/p 前提不成立', note: '电场会改变速率，多粒子或约束会破坏单粒子几何测量；解释器必须 unsupported' },
      { moment: 'at', atSec: 1.8, shot: 'oblique', focus, title: '污染场景不能套螺旋结论', formula: 'unsupported ≠ fail数值', note: '曲线可能仍然复杂，但它不是可认证的纯磁螺旋；不要用理论式补洞' },
      { moment: 'end', shot: 'overview', focus, title: '结构负向收官：不能按螺旋解释', formula: '结构前提缺失', note: '本收尾只承认结构不支持，不声称周期/半径/螺距已经验证' },
    ];
  },
  exbDriftLab: (dynName, ents) => {
    const posFast = (ents || []).find((x) => /正离子快回旋/.test(x.name || ''));
    const negFast = (ents || []).find((x) => /负离子反手性/.test(x.name || ''));
    const posSlow = (ents || []).find((x) => /正离子慢回旋/.test(x.name || ''));
    const focus = posFast?.name || dynName;
    const all = assessExbDriftLayout({ entities: ents || [] }, { enabledOnly: false, returnPartial: true }).layout;
    const live = assessExbDriftLayout({ entities: ents || [] }, { enabledOnly: true, returnPartial: true });
    const th = all ? exbDriftTheory(all) : null;
    const eOff = all?.electric?.params?.enabled === false;
    const bOff = all?.magnetic?.params?.enabled === false;
    const canonical = !!(live.layout && live.issues.length === 0 && th && !all.degenerateStraight);
    const straight = !!(all?.degenerateStraight && !eOff && !bOff);
    if (eOff || bOff) {
      const why = eOff ? '电场被关闭' : '磁场被关闭';
      return [
        { moment: 'release', shot: 'overview', focus, title: `${why}：E×B 前提消失的负向反证`, formula: eOff ? 'F = q(v×B)' : 'F = qE', note: eOff ? '本幕组不再使用 vE=E×B/B²；观察轨迹是否如实退化为纯磁回旋且无净漂移' : '本幕组不再使用 vE=E×B/B²；观察轨迹是否如实退化为纯电场加速，正负粒子反向' },
        { moment: 'at', atSec: 0.7, shot: 'closeup', focus, title: eOff ? '无电场：回旋仍在但没有平均漂移' : '无磁场：速度持续被电场改变', formula: eOff ? 'vE 无定义' : 'a = qE/m', note: '特写速度箭头与轨迹；若仍读出 E×B 漂移，说明场开关没有进入真实受力链' },
        { moment: 'at', atSec: 1.8, shot: 'oblique', focus, title: '负向证据：交叉场结论不能硬套', formula: 'E×B/B² 前提缺失', note: '解释器必须 supported:false；轨迹的真实形状本身就是反证' },
        { moment: 'end', shot: 'overview', focus, title: '负向收官：无交叉场则无 E×B 漂移', formula: '前提缺失 → unsupported', note: eOff ? '这不是测量失败，而是物理对象不存在；导演只承认退化运动' : 'end 由粒子离开场区后的持续匀速直线证据触发；场内 qE 加速与正负反向本身是反证，不声称交叉场测量通过' },
      ];
    }
    if (straight) {
      return [
        { moment: 'release', shot: 'overview', focus, title: 'v0=vE 退化特例：三束近似直线出发', formula: 'v0 = E×B/B²', note: '初速恰好等于漂移速度时回旋扰动幅值近零；这是特例，不是任意初速的结论' },
        { moment: 'at', atSec: 0.8, shot: 'closeup', focus, title: '横向力近乎全程抵消', formula: 'E + v0×B ≈ 0', note: '特写三组几乎无横向摆动；负电荷也因 vE 不含 q 而保持同一直线方向' },
        { moment: 'at', atSec: 2.0, shot: 'oblique', focus, title: '直线不代表场消失', formula: 'F = q(E+v×B) ≈ 0', note: '电场与磁场力都非零但互相抵消；把 v0 改离 vE 后回旋扰动会真实恢复' },
        { moment: 'end', shot: 'overview', focus, title: '特例收官：直线是零回旋扰动极限', formula: 'w=v−vE≈0', note: 'end 由显式测量窗与核心卡之后的持续匀速直线证据触发；三组平均漂移一致，但不把特例误讲成速度选择器筛选' },
      ];
    }
    if (!canonical) {
      const bad = live.issues.join('；') || '结构不完整';
      return [
        { moment: 'release', shot: 'overview', focus, title: '场景已偏离可认证 E×B 漂移切片', formula: '单E+单B+三组同初速粒子', note: `当前结构问题：${bad}；导演只作观察，不把轨迹套进漂移公式` },
        { moment: 'at', atSec: 1.0, shot: 'closeup', focus, title: '先检查结构前提', formula: 'E⊥B · 同盒 · 静态匀强', note: '非垂直、多场叠加、缺场或初速混杂都必须 unsupported，而不是补理论曲线' },
        { moment: 'end', shot: 'overview', focus, title: '结构负向收官：不能按 E×B 解释', formula: '前提缺失', note: '本收尾只承认结构不支持，不声称漂移定律已验证' },
      ];
    }
    const slowT = Math.max(...th.particles.map((p) => p.period).filter((x) => Number.isFinite(x)));
    const t1 = +(0.45 * slowT).toFixed(2), t2 = +(1.15 * slowT).toFixed(2), t3 = +(2.05 * slowT).toFixed(2), t4 = +(2.35 * slowT).toFixed(2);
    return [
      { moment: 'release', shot: 'overview', focus, title: '三组粒子同速进入同一正交电磁场', formula: 'F = q(E + v×B)', note: '先猜：质量、电荷符号不同，平均漂移会不会不同？z 向错开只是方便观察' },
      { moment: 'at', atSec: 0.38, shot: 'closeup', focus, title: '速度分解出恒定漂移与回旋扰动', formula: 'v = vE + w · vE = E×B/B²', note: '特写真实轨迹的细小回旋：电场做功使瞬时速率振荡，不能把速率守恒当证据' },
      { moment: 'at', atSec: t1, shot: 'follow', focus, title: '正/负快回旋组手性相反但共同前进', formula: 'ω = |q|B/m', note: `对照 ${negFast?.name || '负离子'}：回旋方向反转，平均路径仍沿同一 E×B 方向` },
      { moment: 'at', atSec: t2, shot: 'oblique', focus: posSlow?.name || focus, title: '慢荷质比组一圈更大也更慢', formula: 'T = 2πm/(|q|B)', note: `${posSlow?.name || '慢回旋组'} 周期/半径约加倍；回旋差异不能伪装成漂移差异` },
      { moment: 'at', atSec: t3, shot: 'oblique', focus, title: '虚线引导中心路径与实线回旋轨迹分离', formula: 'vE 与 q、m、符号无关', note: '白色虚线与箭头由位置序列回归/去回旋拟合实时测得，不是理论曲线预画', holdMs: 3600 },
      { moment: 'at', atSec: t4, shot: 'overview', focus, title: '测量窗即将闭合：最慢组超过两圈', formula: `窗口 ≥ 2.2×T慢 ≈ ${(2.2 * slowT).toFixed(2)}s`, note: 'E×B 漂移永不停止，收官是测量完成型：明确周期数与时长证据，不等待静止' },
      { moment: 'end', shot: 'overview', focus, title: 'E×B 漂移测量总结：同漂移，不同回旋', formula: 'vE=E×B/B² · T/r∝m/|q|', note: '全景回看三组真实 Boris 轨迹：彩色细线是回旋扰动，白色虚线/箭头是实测引导中心平均漂移；end 由测量窗+回旋节拍触发，不是静止假象' },
    ];
  },
  velocitySelector: (dynName, ents) => {
    const charged=(ents||[]).filter((x)=>x.physics?.body==='dynamic'&&Math.abs(x.physics?.charge?.q||0)>0);
    const ef=(ents||[]).find((x)=>x.type==='field'&&x.params?.field==='electric');
    const bf=(ents||[]).find((x)=>x.type==='field'&&x.params?.field==='magnetic');
    const analyzer=(ents||[]).find((x)=>x.type==='detector'&&x.params&&x.params.stopOnHit===false)||(ents||[]).find((x)=>x.type==='detector');
    const Ev=ef?.params?.vector||[0,0,0],Bv=bf?.params?.vector||[0,0,0],E=_norm3(Ev),B=_norm3(Bv);
    const rows=charged.map((ent)=>{const vel=ent.physics?.linvel||[0,0,0];return{ent,pos:ent.transform?.pos||[0,0,0],vel,speed:_norm3(vel)}}).filter((r)=>r.speed>1e-8);
    const vSel=E>0&&B>0?E/B:null;
    const box=ef?fieldBox(ef):null;
    const entryT=(r)=>{if(!box)return null;const beam=_unit3(r.vel);const d=beam?lineBoxEntryDistance(r.pos,beam,box.center,box.half):null;return d!=null?d/r.speed:null};
    const screenT=(r)=>analyzer?_planeTime(r.pos,r.vel,analyzer.transform?.pos||[0,0,0]):null;
    const exactRow=vSel?rows.filter((r)=>Math.abs(r.speed-vSel)/vSel<.03).sort((x,y)=>Math.abs(x.speed-vSel)-Math.abs(y.speed-vSel))[0]:null;
    const fastRow=vSel?rows.filter((r)=>r.speed>vSel*1.03).sort((x,y)=>y.speed-x.speed)[0]:null;
    const slowRow=vSel?rows.filter((r)=>r.speed<vSel*.97).sort((x,y)=>x.speed-y.speed)[0]:null;
    const exact=exactRow?.ent,fast=fastRow?.ent,slow=slowRow?.ent;
    const finite=(xs)=>xs.filter((x)=>Number.isFinite(x)&&x>0);
    const ets=finite(rows.map(entryT)),hts=finite(rows.map(screenT));
    const tEnter=+Math.max(.18,ets.length?Math.min(...ets)+.05:.25).toFixed(2);
    const tSplit=+Math.max(tEnter+.30,(hts.length?Math.min(...hts):1.4)*.64).toFixed(2);
    const slowHit=slowRow?screenT(slowRow):null;
    const tSlow=+Math.max(tSplit+.28,slowHit?slowHit-.16:1.5).toFixed(2);
    const tRead=+Math.max(tSlow+.32,hts.length?Math.max(...hts)+.16:2).toFixed(2);
    const vTxt=vSel?vSel.toFixed(2):'—',speedTxt=rows.map((r)=>r.speed.toFixed(1)).join('/');
    if(!exactRow||!vSel){
      return[
        {moment:'release',shot:'overview',focus:rows[0]?.ent?.name||dynName,title:'速度选择器失配对照：没有标准直通束',formula:'v≠E/B ⇒ q(E+v×B)≠0',note:`当前束速约 ${speedTxt}m/s，而直通速度 v=E/B=${vTxt}m/s；所有束都应横向偏转，本幕组不宣称存在标准直线束`},
        {moment:'at',atSec:tEnter,shot:'closeup',focus:rows[0]?.ent?.name||dynName,title:'进入选择区：每束都有净横向力',formula:'Fnet = q(E+v×B)',note:'特写速度/场矢量；快慢只对相对 E/B 有意义。全部失配时不会出现 canonical 三束分叉图'},
        {moment:'at',atSec:tSplit,shot:'follow',focus:fastRow?.ent?.name||rows[0]?.ent?.name||dynName,title:'失配偏转真实发展',formula:'横向加速度 ∝ q/m · |v−E/B|',note:'观察真实 Boris 轨迹的横向弯转；导演不等待一条并不存在的 v=E/B 直通线'},
        {moment:'at',atSec:tRead,shot:'oblique',focus:analyzer?.name||rows[0]?.ent?.name||dynName,title:'屏上读数是失配证据而非选择成功',formula:'无中心直通亮斑',note:'亮斑/缺命中由 detector 账本读取；解释器缺少 exact 对照时必须 fail 或 unsupported，不能硬套选择成功',holdMs:4200},
        {moment:'end',shot:'overview',focus:analyzer?.name||rows[0]?.ent?.name||dynName,title:'失配收官：无 v=E/B 直通束',formula:'v=E/B 前提缺失',note:'全景回看真实轨迹：本变式反证选择速度条件，不能把全部失配束讲成速度筛选成功'},
      ];
    }
    return[
      {moment:'release',shot:'overview',focus:exact?.name||dynName,title:'多束带电粒子入射正交电磁场',formula:'F = q(E + v×B)',note:`当前 E=${E.toFixed(2)}V/m、B=${B.toFixed(2)}T，束速约 ${speedTxt}m/s；先看哪一束满足 v=E/B`},
      {moment:'at',atSec:tEnter,shot:'closeup',focus:exact?.name||dynName,title:'进入选择区：力竞争开始',formula:'qE 与 q(v×B) 反向竞争',note:`标准粒子 v=${exactRow.speed.toFixed(2)}≈E/B=${vTxt}m/s，两个横向力等值反向；偏转取决于速度偏离多少`},
      {moment:'at',atSec:tSplit,shot:'follow',focus:fast?.name||exact?.name||dynName,title:'快/慢对照开始分离',formula:'v>E/B → 磁力胜；v<E/B → 电力胜',note:'快粒子向 q(v×B) 一侧弯、慢粒子向 qE 一侧弯；标准束保持无场直通线'},
      {moment:'at',atSec:tSlow,shot:'closeup',focus:slow?.name||exact?.name||dynName,title:'慢束穿屏前后：滞留最久偏转最大',formula:'横向位移随滞留时间放大',note:`慢束穿屏时刻按当前初速/屏位实算（t≈${slowHit?slowHit.toFixed(2):'—'}s）；低速粒子在场区滞留更久，落点偏离更明显`},
      {moment:'at',atSec:tRead,shot:'oblique',focus:analyzer?.name||exact?.name||dynName,title:'分析屏读出选择结果',formula:`v = E/B = ${E.toFixed(2)}/${B.toFixed(2)} = ${vTxt} m/s`,note:'标准束亮斑在无场直通点；横向错位的亮点就是速度筛选证据',holdMs:5200},
      {moment:'end',shot:'overview',focus:exact?.name||dynName,title:'吸收屏收束：轨迹定影',formula:'F = q(E+v×B)',note:'多条轨迹并排留在画面中：直线与弯曲对照构成完整选择器证据链'},
    ];
  },
  cyclotron: (dynName, ents) => {
    const ion=(ents||[]).find((x)=>/正离子|共振加速/.test(x.name||''))||(ents||[]).find((x)=>x.physics?.charge);
    const focus=ion?.name||dynName;
    const all=assessCyclotronLayout({entities:ents||[]},{enabledOnly:false}),layout=all.layout;
    if(!layout)return[
      {moment:'release',shot:'overview',focus,title:'场景缺少可认证回旋加速器芯结构',formula:'窄缝E(t)+匀强B+单粒子',note:`当前问题：${all.issues.join('；')||'结构不完整'}；导演不把轨迹讲成标准扩张半圆链`},
      {moment:'end',shot:'overview',focus,title:'结构负向收官：不能按 cyclotron 解释',formula:'结构前提缺失',note:'本收尾只承认结构不支持，不伪报共振频率、半周期或穿缝加速'},
    ];
    const th=cyclotronTheory(layout),eOff=layout.electric?.params?.enabled===false,bOff=layout.magnetic?.params?.enabled===false;
    const halfRaw=th?.halfPeriod>0?th.halfPeriod:null,omega=th?.omega||0,drive=th?.driveOmega||0,qm=th?.m?Math.abs(th.q)/th.m:NaN;
    const halfTxt=halfRaw==null?'无定义':`≈${halfRaw.toFixed(3)}s`;
    const ptxt=`q/m=${Number.isFinite(qm)?qm.toFixed(2):'—'}C/kg、B=${(th?.B||0).toFixed(2)}T、ωc=${Number.isFinite(omega)?omega.toFixed(3):'无定义'}rad/s、T/2${halfTxt}、ωdrive=${Number.isFinite(drive)?drive.toFixed(3):'无定义'}rad/s`;
    if(eOff||bOff){
      const why=eOff?'窄缝电场被关闭':'匀强磁场被关闭';
      const tNeg=halfRaw==null?0.8:+(halfRaw*.783).toFixed(2);
      return[
        {moment:'release',shot:'overview',focus,title:`${why}：cyclotron 负向反证开始`,formula:eOff?'E=关 → 无穿缝加速':'B=关 → 无磁回旋',note:`当前参数口径仍是 ${ptxt}；但关键前提已关掉，本幕组不再宣称共振加速`},
        {moment:'at',atSec:tNeg,shot:'follow',focus,title:eOff?'纯磁回旋：速率与半径应保持不变':'无磁约束：不能形成半圆链',formula:eOff?'|v|守恒 · r守恒':'F洛伦兹磁项不存在',note:eOff?'若速率仍逐圈上升，说明电场开关没有进入 Boris 受力链；解释器必须 supported:false':'粒子离开后没有磁约束；不得伪报圆轨道'},
        {moment:'end',shot:'overview',focus,title:'负向收官：共振加速对象不存在',formula:'前提缺失 → unsupported',note:'end 只确认退化运动事实；不等待扩张半圆链，也不把负向对照包装成 cyclotron 验证成功'},
      ];
    }
    if(halfRaw==null)return[
      {moment:'release',shot:'overview',focus,title:'回旋频率参数不可计算：导演降级',formula:'ωc=|q|B/m 无有限值',note:`${ptxt}；q/m/B 或结构输入不足时绝不回退 canonical 1.047s，也不排穿缝时刻卡`},
      {moment:'end',shot:'overview',focus,title:'降级收官：不能按 cyclotron 解释',formula:'频率前提缺失',note:'只承认真实轨迹与结构诊断；不伪报半周期、共振或扩张半圆链'},
    ];
    if(all.issues.length)return[
      {moment:'release',shot:'overview',focus,title:'cyclotron 结构前提不成立',formula:'structure unsupported',note:`结构诊断：${all.issues.join('；')}。导演不排 canonical 穿缝/多圈时刻，不把轨迹讲成共振加速`},
      {moment:'end',shot:'overview',focus,title:'结构负向收官：不能按回旋加速器解释',formula:'前提缺失 → unsupported',note:'解释器必须按同一 issues 诚实 unsupported/fail；这里不伪报频率、半径增长或穿缝功账'},
    ];
    const half=halfRaw;
    const t1=+(half*.783).toFixed(2),t2=+(half*1.70).toFixed(2),t3=+(half*3.90).toFixed(2),t4=+(half*4.92).toFixed(2);
    if(th?.resonanceErrorRel!=null&&th.resonanceErrorRel>.03)return[
      {moment:'release',shot:'overview',focus,title:'驱动失谐对照：频率条件被破坏',formula:'ωdrive ≠ ωc',note:`${ptxt}；失谐 ${((th.resonanceErrorRel||0)*100).toFixed(1)}%。仍有真实磁回旋，但穿缝相位逐圈漂移，不能念成共振加速器`},
      {moment:'at',atSec:t1,shot:'follow',focus,title:'第一次回缝仍按当前半周期到来',formula:'T/2 = πm/(|q|B)',note:'这张卡的观察窗随 qB/m 实算；它只说明磁回旋节拍，不证明驱动仍同相'},
      {moment:'at',atSec:t2,shot:'closeup',focus,title:'穿缝相位开始错位',formula:'Δφ=(ωdrive−ωc)t',note:'每次穿缝净功必须按真实 Boris 功账结算，不能借局部加速伪报共振'},
      {moment:'at',atSec:t3,shot:'oblique',focus,title:'多圈后失谐证据闭合',formula:'净功/动能增长失败',note:'半周期仍可测，但穿缝正功率比例与动能增长必须 fail',holdMs:3200},
      {moment:'end',shot:'overview',focus,title:'失谐收官：有回旋，无共振加速认证',formula:'ωdrive=ωc 是必要条件',note:'解释器应因共振条件/能量账不满足而 fail，而不是把局部加速剪成成功叙事'},
    ];
    return[
      {moment:'release',shot:'overview',focus,title:'中心离子源起步：B 场先弯成半圆',formula:'ωc = |q|B/m',note:`俯视双 D：${ptxt}；初速只决定小半径，不改变回旋频率`},
      {moment:'at',atSec:t1,shot:'follow',focus,title:'第一次返回窄缝：交变电场准备反相',formula:'T/2 = πm/(|q|B)',note:`当前理论半周期 ${half.toFixed(3)}s，观察窗随变式实算；正弦电压在半个回旋后也变号`},
      {moment:'at',atSec:t2,shot:'closeup',focus,title:'窄缝内才加速：D 内理想无电场',formula:'ΔK = q∫E·dl',note:'特写窄缝盒：速度只在穿越缝隙时阶跃式增加；磁场永远垂直速度，不做功'},
      {moment:'at',atSec:t3,shot:'follow',focus,title:'多圈后半径外扩而半周期不变',formula:'r = mv/(|q|B)',note:'速率增大使半圆半径增大；用相邻缝中心过零点的距离可几何量出直径，不用公式循环论证'},
      {moment:'at',atSec:t4,shot:'oblique',focus,title:'共振条件接受失谐反证',formula:`ωdrive=${drive.toFixed(3)} = ωc=${omega.toFixed(3)}`,note:'若改 B/q/m 而不同步改驱动频率，相位逐步错位，穿缝净增益下降；解释器必须如实 fail',holdMs:3200},
      {moment:'end',shot:'overview',focus,title:'扩张半圆链：频率不变、能量增长',formula:'f = |q|B/(2πm)',note:'全景回看真实 Boris 轨迹：相邻半圆半径增大、每次穿缝速率上升；这是积分结果，不是预写螺旋动画'},
    ];
  },
  massSpectrometer: (dynName, ents) => {
    const layout=findMassSpectrometerLayout({entities:ents||[]},{enabledOnly:false});
    const screen=(ents||[]).find((x)=>x.type==='detector');
    const fallbackFocus=(ents||[]).find((x)=>x.physics?.charge)?.name||dynName;
    if(!layout)return[
      {moment:'release',shot:'overview',focus:fallbackFocus,title:'场景缺少两段式质谱仪结构',formula:'共盒E+B选择区 + 分离纯B分析区',note:'导演不能把当前轨迹讲成同位素半圆质量分辨；解释器必须结构 unsupported'},
      {moment:'end',shot:'overview',focus:screen?.name||fallbackFocus,title:'结构负向收官：不能按质谱仪解释',formula:'结构前提缺失',note:'不等待同位素屏上命中证据，也不伪报半径比'},
    ];
    const parts=layout.particles.slice().sort((x,y)=>(x.physics?.charge?.mass||0)-(y.physics?.charge?.mass||0));
    const light=parts[0],middle=parts[1]||parts[0],heavy=parts[parts.length-1];
    const Ev=layout.electric.params.vector||[0,0,0],Bsv=layout.selectorB.params.vector||[0,0,0],Bav=layout.analyzerB.params.vector||[0,0,0];
    const E=_norm3(Ev),Bs=_norm3(Bsv),Ba=_norm3(Bav),vSel=E>0&&Bs>0?E/Bs:null;
    const vSelVec=(E>0&&Bs>0)?_scale3(_cross3(Ev,Bsv),1/(Bs*Bs)):null,vSelUnit=vSelVec?_unit3(vSelVec):null;
    const analyzerBUnit=Ba>0?_unit3(Bav):null,eUnit=E>0?_unit3(Ev):null,selectorBUnit=Bs>0?_unit3(Bsv):null;
    const rows=parts.map((ent)=>{
      const lv=ent.physics?.linvel||[0,0,0],speed=_norm3(lv),beam=_unit3(lv),pos=ent.transform?.pos||[0,0,0];
      const sb=fieldBox(layout.selectorB),ab=fieldBox(layout.analyzerB);
      const sd=beam?lineBoxEntryDistance(pos,beam,sb.center,sb.half):null;
      const ed=beam?lineBoxEntryDistance(pos,beam,ab.center,ab.half):null;
      const te=ed!=null&&speed>0?ed/speed:null;
      const m=ent.physics?.charge?.mass||ent.physics?.mass||0,q=ent.physics?.charge?.q||0;
      const rr=Math.abs(q)>0&&Ba>0?m*speed/(Math.abs(q)*Ba):null;
      const ht=Math.abs(q)>0&&Ba>0&&m>0?Math.PI*m/(Math.abs(q)*Ba):null;
      return{ent,pos,speed,beam,selectorEntryDist:sd,entryDist:ed,tEnter:te,m,q,r:rr,hitT:te!=null&&ht!=null?te+ht:null};
    });
    const speedOk=!!(vSel&&rows.every((r)=>Math.abs(r.speed-vSel)/vSel<=.04));
    const directionOk=!!(vSelUnit&&rows.every((r)=>r.beam&&_dot3(r.beam,vSelUnit)>.985));
    const ebOrthogonal=!!(eUnit&&selectorBUnit&&Math.abs(_dot3(eUnit,selectorBUnit))<.12);
    const analyzerOrthogonal=!!(analyzerBUnit&&rows.every((r)=>r.beam&&Math.abs(_dot3(r.beam,analyzerBUnit))<.12));
    const q0=rows[0]?.q||0,sameQ=rows.length>=2&&rows.every((r)=>Math.abs(r.q-q0)<=Math.max(1e-12,Math.abs(q0)*1e-6));
    const geometryOk=rows.every((r)=>r.selectorEntryDist!=null&&r.entryDist!=null&&r.entryDist>=r.selectorEntryDist-1e-9);
    const timingOk=rows.every((r)=>Number.isFinite(r.tEnter)&&Number.isFinite(r.hitT));
    const enabledOk=layout.electric.params?.enabled!==false&&layout.selectorB.params?.enabled!==false&&layout.analyzerB.params?.enabled!==false;
    const detectorOk=(layout.activeDetectors||[]).length>0;
    const liveScreen=layout.activeDetectors?.[0]||null;
    const matched=!!(vSel&&rows.length>=2&&layout.massDiverse&&speedOk&&directionOk&&ebOrthogonal&&analyzerOrthogonal&&sameQ&&geometryOk&&timingOk&&enabledOk&&detectorOk);
    if(!matched){
      const speeds=rows.map((r)=>r.speed.toFixed(2)).join('/');
      const bad=[];
      if(!layout.massDiverse)bad.push('质量不多样');
      if(!speedOk)bad.push('束速不等于选择速度');
      if(!directionOk)bad.push('束流方向不在 E×B/B² 选择轴上');
      if(!ebOrthogonal)bad.push('选择区 E/B 非正交');
      if(!analyzerOrthogonal)bad.push('分析区 B 不垂直束流');
      if(!sameQ)bad.push('同位素电荷不一致');
      if(!geometryOk)bad.push('束流直线几何不能按序进入选择区/分析区');
      if(!timingOk)bad.push('入口或半周期时间不可计算');
      if(!enabledOk)bad.push('关键场被关闭');
      if(!detectorOk)bad.push('探测屏缺失或被关闭');
      const negTitle=!detectorOk?'质谱结构失配对照：探测证据缺失':(speedOk?'质谱入口方向/几何失配对照':'质谱入口失配对照：束速不等于选择速度');
      return[
        {moment:'release',shot:'overview',focus:light?.name||dynName,title:negTitle,formula:'正向质谱前提缺失',note:`当前束速约 ${speeds}m/s，v=E/B=${vSel?vSel.toFixed(2):'—'}m/s；失配原因：${bad.join('；')||'结构前提不完整'}。本幕组只观察真实 Boris 轨迹，不宣称同速入口或精确抵消，也不承诺屏上读数`},
        {moment:'end',shot:'overview',focus:screen?.name||light?.name||dynName,title:'失配收官：质谱正向前提不存在',formula:'v平行选择轴 · v=E/B · 分离纯B分析区',note:'缺命中/错半径/撞边界都只能按真实 detector 与轨迹账审计；导演不等待 canonical 屏上命中序列，不回退 0.77/2.15/2.8/3.55s'},
      ];
    }
    const entryTimes=rows.map((r)=>r.tEnter),tEnter0=Math.min(...entryTimes);
    const tSel=+Math.max(.28,tEnter0*.58).toFixed(2),tEnterCard=+(tEnter0+.38).toFixed(2);
    const hitCard=(row,pad)=>+(rows.find((r)=>r.ent===row).hitT+pad).toFixed(2);
    const tLight=hitCard(light,.12),tMid=hitCard(middle,.14),tHeavy=hitCard(heavy,.20);
    const ratioTxt=rows.map((r)=>+((r.m/rows[0].m)||0).toFixed(3)).join(':'),radiusTxt=rows.map((r)=>r.r==null?'—':r.r.toFixed(2)).join('/');
    return[
      {moment:'release',shot:'overview',focus:light?.name||dynName,title:'多种同位素同速进入速度选择区',formula:`v = E/B = ${E.toFixed(1)}/${Bs.toFixed(1)} = ${vSel.toFixed(2)} m/s`,note:`同电荷、质量比 ${ratioTxt} 的束流并排出发；先看选择区如何把速率筛成同一个值`},
      {moment:'at',atSec:tSel,shot:'closeup',focus:light?.name||dynName,title:'选择区内电力与磁力精确抵消',formula:'F = q(E + v×B) = 0',note:`v=E/B=${vSel.toFixed(2)}m/s 时 qE 与 q(v×B) 等值反向；这是力抵消而非场消失`},
      {moment:'at',atSec:tEnterCard,shot:'follow',focus:light?.name||dynName,title:'进入分析区：只剩磁场开始弯成半圆',formula:'qvB = mv²/r',note:`分析区入口时刻按当前束速/场盒实算（约 ${tEnter0.toFixed(2)}s）；离开后磁场不做功、速率不变`},
      {moment:'at',atSec:tLight,shot:'oblique',focus:liveScreen?.name||light?.name||dynName,title:'轻同位素最先回到入口屏',formula:'r = mv/(qB) ∝ m',note:`理论半径序列 ${radiusTxt}m；第一枚亮斑对应最小半径，入射点到命中点的距离就是直径 2r`,holdMs:4600},
      {moment:'at',atSec:tMid,shot:'oblique',focus:liveScreen?.name||middle?.name||dynName,title:'中间质量落点继续分离',formula:'rᵢ/rⱼ = mᵢ/mⱼ',note:'亮斑间距不是动画标记，而是 Boris 半圆轨迹真实命中差；时刻随当前 q/m/B/v 实算'},
      {moment:'at',atSec:tHeavy,shot:'oblique',focus:liveScreen?.name||heavy?.name||dynName,title:'重同位素最大半径落点最远',formula:`r比 = ${ratioTxt}`,note:'末枚亮斑到位后，多处读数完整呈现质量比；磁场只改方向不改速率'},
      {moment:'end',shot:'overview',focus:liveScreen?.name||'',title:'多处亮斑读出同位素质量比',formula:`r₁:r₂:… = m₁:m₂:… = ${ratioTxt}`,note:'全景回看不同半径半圆与入口平面的有限探测屏：入口未被误记，返回命中形成完整证据链'},
    ];
  },
  waveRoad: (dynName) => [
    { moment: 'release', shot: 'overview', focus: dynName, title: '波浪地形动能↔势能起伏实验', formula: '1/2mv² + mgh = const', note: '展示多波峰起伏轨道全景，看高处减速与谷底加速' },
    { moment: 'at', atSec: 0.75, shot: 'follow', focus: dynName, title: '翻越波峰过谷跟随观察', formula: '谷底 v_max · 峰顶 v_min', note: '随球起伏跟拍，对应右侧速度—高度两条曲线严格反相变化' },
    { moment: 'end', shot: 'overview', focus: '', title: '变地形机械能追踪总结', formula: 'ΔEk = -ΔEp - Wf', note: '切回全景对照起伏轨迹线上的速度色带渐变' },
  ],
  weightless: (dynName) => [
    { moment: 'release', shot: 'follow', focus: dynName, title: '抛体腾空进入完全失重状态', formula: 'F传 = 0 N（视重=0）', note: '跟拍抛体全程在空中自由抛射，仅受重力无任何接触支反力' },
    { moment: 'highest', shot: 'closeup', focus: dynName, title: '最高点依然失重且仅剩水平分速', formula: 'a = g（始终失重）', note: '微距特写顶峰瞬间：即使瞬时竖直停顿，传感器读数仍为零' },
    { moment: 'ground', shot: 'closeup', focus: dynName, title: '触地碰撞支持力骤增超重峰值', formula: '落地后 F传 → mg', note: '着地冲击瞬间定格：接触力飙升并回弹，稳态归回重力值' },
    { moment: 'end', shot: 'overview', focus: '', title: '失重与超重全过程回顾', formula: 'N = m(g-a)', note: '拉回全景对照空中零视重与触地支持力峰值的完整因果链' },
  ],
};

export function presetDirectorScript(presetId, doc) {
  if (!doc || !Array.isArray(doc.entities)) return null;
  const ents = doc.entities;
  const dyn = ents.filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  const firstDyn = dyn[0]?.name || '主体';
  const factory = PRESET_SCRIPTS[presetId];
  if (factory) return factory(firstDyn, ents);
  if (ents.filter((e) => e.type === 'rope').length >= 3 && dyn.filter((e) => e.type === 'sphere').length >= 4) {
    const spheres = dyn.filter((e) => e.type === 'sphere');
    return [
      { moment: 'release', shot: 'overview', focus: spheres[0]?.name || '', title: '左端球蓄能待发', formula: 'Ep = mgL(1-cosθ)', note: '左端球被拉高蓄积势能，中间及右端 4 球保持静止贴合' },
      { moment: 'contact', shot: 'closeup', focus: spheres[1]?.name || '', title: '弹性碰撞链式传递', formula: 'v1\' = 0, v5\' = v1', note: '低斜特写碰撞瞬间：入射球停在原位，冲量穿透中间球将最右球弹起' },
      { moment: 'highest', shot: 'follow', focus: spheres[spheres.length - 1]?.name || '', title: '右端球对称等高摆出', formula: 'mgΔh = 1/2mv²', note: '跟拍远端球顺弧摆至对称高度后准备回摆' },
      { moment: 'end', shot: 'overview', focus: '', title: '多周期动量守恒总览', formula: 'Σp = const', note: '切回全景对比往复碰撞规律，可在右侧导师栏调质量对比' },
    ];
  }
  return null;
}

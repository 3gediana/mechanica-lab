// agent-verify.js — Agent 建场自查（AG-V）：静态核对 + 运动探针检测器。
// 纯函数、零依赖（不 import three/Rapier）：workbench 传入建场上下文与探针采样，
// 这里只做判定。findings 统一形状 {sev:'ok'|'warn'|'error', cat, item, msg, repair?}。
// repair: 'lift'=抬出嵌入 | 'restore'=回到题给位置 | 'onramp'=重算坡面落点。
import { ballOnRamp, pointOnRampAtDistance } from './parse-schema.js';
import { assessHelicalLayout } from './em-helical.js';
import { assessMagneticMirrorLayout } from './em-magnetic-bottle.js';

// 斜面 override 参数 → ballOnRamp 需要的坡面几何（registry length=底边、height=高）
export function rampGeomFromParams(params) {
  const base = params.length ?? 2.0;
  const height = params.height ?? base * Math.tan(30 * Math.PI / 180);
  return { base, height, angleDeg: Math.atan2(height, base) * 180 / Math.PI };
}

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ============ 题给 vs 实建保真核对（R10/A-01 + O-004） ============
// 元数据驱动严格账：显式缺失/改写=error；推断缺失=warn；无物理语义键=warn。
// actual==null 一律入账，绝不再静默跳过。
const _DYN_TYPES = ['sphere', 'box', 'cylinder', 'celestial', 'gyroscope', 'pulley'];
const _CONTACT_TYPES = ['ramp', 'ground', 'sphere', 'box', 'cylinder', 'conveyor', 'curvedRamp', 'bowl', 'waveFloor', 'track'];
export const GIVEN_FIDELITY_META = Object.freeze({
  mass: { label: '质量', kind: 'number', tol: 0.006, types: _DYN_TYPES, unit: 'kg' },
  friction: { label: '摩擦系数', kind: 'number', tol: 0.0005, types: _CONTACT_TYPES },
  restitution: { label: '恢复系数', kind: 'number', tol: 0.0005, types: _CONTACT_TYPES },
  length: { label: '长度', kind: 'number', tol: 0.004, types: ['ramp','box','ground','conveyor','curvedRamp','waveFloor'], unit: 'm' },
  height: { label: '高度', kind: 'number', tol: 0.004, types: ['ramp','box','ground','conveyor','cylinder','curvedRamp','track','timer'], unit: 'm' },
  width: { label: '宽度', kind: 'number', tol: 0.004, types: ['ramp','box','ground','conveyor','curvedRamp','waveFloor','timer'], unit: 'm' },
  radius: { label: '半径', kind: 'number', tol: 0.002, types: ['sphere','cylinder','pulley','celestial','track','bowl'], unit: 'm' },
  angleDeg: { label: '倾角', kind: 'number', tol: 0.15, types: ['ramp'], unit: '°' },
  density: { label: '密度', kind: 'number', tol: .001, types: ['tank','box'], unit: 'kg/m³' },
  speed: { label: '速度', kind: 'number', tol: 0.002, types: ['conveyor'], unit: 'm/s' },
  momentOfInertia: { label: '转动惯量', kind: 'number', tol: 0.01, types: ['cylinder'], unit: 'kg·m²' },
  momentInertia: { label: '转动惯量', kind: 'number', tol: 0.01, types: ['cylinder'], unit: 'kg·m²' },
  curveExp: { label: '曲率指数', kind: 'number', tol: 0.002, types: ['curvedRamp'], unit: '' },
  depth: { label: '碗深', kind: 'number', tol: 0.002, types: ['bowl'], unit: 'm' },
  waveLen: { label: '波长', kind: 'number', tol: 0.002, types: ['waveFloor'], unit: 'm' },
  waveAmp: { label: '波幅', kind: 'number', tol: 0.002, types: ['waveFloor'], unit: 'm' },
  sx: { label: 'x 尺寸', kind: 'number', tol: 0.004, types: ['box','ground','conveyor','waveFloor'], unit: 'm' },
  sz: { label: 'z 尺寸', kind: 'number', tol: 0.004, types: ['box','ground','conveyor','waveFloor'], unit: 'm' },
  forceDuration: { label: '恒力时长', kind: 'number', tol: 0.002, types: _DYN_TYPES, unit: 's' },
  forceTime: { label: '恒力时长', kind: 'number', tol: 0.002, types: _DYN_TYPES, unit: 's' },
  slopeDistFromBottom: { label: '距斜面底端', kind: 'number', tol: 0.018, types: ['sphere','box','cylinder'], unit: 'm' },
  upSlopeSpeed: { label: '沿坡上滑初速', kind: 'vector', tol: 0.025, types: ['sphere','box','cylinder'], unit: 'm/s' },
  positionX: { label: '位置 x', kind: 'number', tol: 0.006, types: '*', unit: 'm' },
  positionY: { label: '位置 y', kind: 'number', tol: 0.006, types: '*', unit: 'm' },
  positionZ: { label: '位置 z', kind: 'number', tol: 0.006, types: '*', unit: 'm' },
  velocity: { label: '初速度', kind: 'vector', tol: 0.02, types: _DYN_TYPES, unit: 'm/s' },
  force: { label: '外加恒力', kind: 'vector', tol: 0.02, types: ['sphere','box','cylinder'], unit: 'N' },
  angvel: { label: '初角速度', kind: 'vector', tol: 0.02, types: ['sphere','box','cylinder'], unit: 'rad/s' },
  position: { label: '位置', kind: 'vector', tol: 0.02, types: '*', unit: 'm' },
  fixed: { label: '固定状态', kind: 'boolean', tol: 0, types: '*' },
});

const _cloneFidelityValue = (v) => Array.isArray(v) ? [...v] : v;

// 供 UI/报告复用的纯格式化 helper：只依赖 row 数据，不碰 DOM。
export function formatGivenFidelityValue(v, kind, unit = '') {
  const fmtVec = (x) => Array.isArray(x) ? '[' + x.map((n) => Number.isFinite(+n) ? (+n).toFixed(2) : '—').join(',') + ']' : '缺失';
  if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '缺失';
  if (kind === 'vector') return fmtVec(v) + unit;
  if (kind === 'boolean') return v === true || v === '固定' ? '固定' : '非固定';
  if (kind === 'enabled') return v === false ? '停用' : '启用';
  if (typeof v === 'string') return v;
  const n = Number(v);
  const body = Number.isFinite(n) && n !== 0 && Math.abs(n) < 0.001 ? n.toExponential(2) : n.toFixed(3);
  return body + unit;
}

// field 的题给镜像不是扁平 given 键，而是 given.params={field,vector,bounds,...}。
// 这里把它拆成教师可读的逐项账；params.center 与 transform.pos 分开核对，
// 因为前者是 R10 机读中心，后者是渲染/摆放承载，二者不允许静默漂移。
function fieldFidelityRows(it, over = {}) {
  const gp = ((it.given || {}).params && typeof it.given.params === 'object') ? it.given.params : null;
  if (!gp || it.type !== 'field') return [];
  const ap = it.params || {};
  const ab = ap.bounds || {};
  const gb = gp.bounds || {};
  const vecOk = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const vecCloseLocal = (a, b, tol) => vecOk(a) && vecOk(b) && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;
  const out = [];
  const base = {
    entity: over.entityName || it.name,
    entityType: it.type,
    entityId: it.id ?? null,
    planIdx: over.planIdx ?? (Number.isInteger(it.planIdx) ? it.planIdx : null),
    mergedInto: over.mergedInto || null,
    explicit: true,
    source: 'explicit',
    inferred: false,
  };
  const push = ({ key, label, kind, expected, actual, unit = '', tol = 0, test }) => {
    const missing = actual == null || (kind === 'vector' && !vecOk(actual)) || (kind === 'number' && !Number.isFinite(actual));
    const ok = !missing && (test ? test(expected, actual) : expected === actual);
    out.push({
      ...base,
      key, label, kind,
      expected: _cloneFidelityValue(expected),
      givenValue: _cloneFidelityValue(expected),
      actual: _cloneFidelityValue(actual),
      unit, tol,
      ok,
      missing,
      unsupported: false,
      severity: ok ? 'ok' : 'error',
      status: ok ? 'ok' : 'error',
      ruleSeverity: 'error',
      reason: ok ? 'ok' : (missing ? 'missing-actual' : 'mismatch'),
      note: ok ? '' : (missing ? '实建场区域缺少该参数，不得按已落实计数' : '实建场区域与题给场参数不一致'),
    });
  };
  push({
    key: 'fieldType', label: '场类型', kind: 'enum',
    expected: gp.field, actual: ap.field,
    test: (a, b) => a === b,
  });
  push({
    key: 'fieldVector', label: gp.field === 'magnetic' ? '磁感应强度 B' : '电场强度 E', kind: 'vector', unit: gp.field === 'magnetic' ? 'T' : 'V/m', tol: 1e-6,
    expected: gp.vector, actual: ap.vector,
    test: (a, b) => vecCloseLocal(a, b, 1e-6),
  });
  push({
    key: 'fieldHalfExtents', label: '区域半尺寸', kind: 'vector', unit: 'm', tol: 1e-6,
    expected: gb.halfExtents, actual: ab.halfExtents,
    test: (a, b) => vecCloseLocal(a, b, 1e-6),
  });
  if (Array.isArray(gb.center)) {
    push({
      key: 'fieldCenter', label: '区域中心（params）', kind: 'vector', unit: 'm', tol: 1e-6,
      expected: gb.center, actual: ab.center,
      test: (a, b) => vecCloseLocal(a, b, 1e-6),
    });
    push({
      key: 'fieldCenterTransform', label: '区域中心（transform）', kind: 'vector', unit: 'm', tol: 1e-6,
      expected: gb.center, actual: it.pos,
      test: (a, b) => vecCloseLocal(a, b, 1e-6),
    });
  }
  push({
    key: 'fieldEnabled', label: '场启用状态', kind: 'enabled',
    expected: gp.enabled !== false, actual: ap.enabled !== false,
    test: (a, b) => Boolean(a) === Boolean(b),
  });
  if (gp.time && typeof gp.time === 'object') {
    push({
      key: 'fieldTimeWaveform', label: '时间调制波形', kind: 'enum',
      expected: gp.time.waveform, actual: ap.time?.waveform,
      test: (a, b) => a === b,
    });
    for (const spec of [
      ['timeFrequencyHz', '频率', 'Hz'], ['timeAmplitude', '幅值', gp.field === 'magnetic' ? 'T' : 'V/m'], ['timePhase', '相位', 'rad'],
    ]) {
      if (gp.time[spec[0]] !== undefined) {
        push({
          key: 'field' + spec[0][0].toUpperCase() + spec[0].slice(1), label: '时间调制' + spec[1], kind: 'number', unit: spec[2], tol: 1e-9,
          expected: gp.time[spec[0]], actual: ap.time?.[spec[0]],
          test: (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9,
        });
      }
    }
    if (Array.isArray(gp.time.direction)) {
      push({
        key: 'fieldTimeDirection', label: '时间调制方向', kind: 'vector', tol: 1e-9,
        expected: gp.time.direction, actual: ap.time?.direction,
        test: (a, b) => vecCloseLocal(a, b, 1e-9),
      });
    }
  }
  if (gp.profile && typeof gp.profile === 'object') {
    push({
      key: 'fieldProfileKind', label: '连续场 profile 类型', kind: 'enum',
      expected: gp.profile.kind, actual: ap.profile?.kind,
      test: (a, b) => a === b,
    });
    if (gp.profile.curvatureK !== undefined) {
      push({
        key: 'fieldProfileCurvatureK', label: '磁瓶曲率 k', kind: 'number', unit: 'T/m²', tol: 1e-9,
        expected: gp.profile.curvatureK, actual: ap.profile?.curvatureK,
        test: (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9,
      });
    }
    // 平行板电容器逐项账：V/d/板尺寸/ε/法向轴是物理权威，不允许 Agent 建场只留一个“像电容器的盒子”。
    for (const spec of [
      ['voltage', 'capacitorVoltage', '电容器电压 V', 'V'],
      ['plateSeparation', 'capacitorPlateSeparation', '极板间距 d', 'm'],
      ['plateLength', 'capacitorPlateLength', '极板长度', 'm'],
      ['plateWidth', 'capacitorPlateWidth', '极板宽度', 'm'],
      ['plateThickness', 'capacitorPlateThickness', '极板厚度', 'm'],
      ['permittivity', 'capacitorPermittivity', '介电常数 ε', 'F/m'],
    ]) {
      if (gp.profile[spec[0]] !== undefined) {
        push({
          key: spec[1], label: spec[2], kind: 'number', unit: spec[3], tol: 1e-12,
          expected: gp.profile[spec[0]], actual: ap.profile?.[spec[0]],
          test: (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(1e-12, Math.abs(a) * 1e-9),
        });
      }
    }
    for (const spec of [
      ['normalAxis', 'capacitorNormalAxis', '电容器法向轴'],
      ['fringeField', 'capacitorFringeField', '边缘场理想化披露'],
      ['plateCollision', 'capacitorPlateCollision', '极板碰撞链接口径'],
      ['positivePlateId', 'capacitorPositivePlateId', '正极板 collider 链接 id'],
      ['negativePlateId', 'capacitorNegativePlateId', '负极板 collider 链接 id'],
    ]) {
      if (gp.profile[spec[0]] !== undefined) {
        push({
          key: spec[1], label: spec[2], kind: 'enum',
          expected: gp.profile[spec[0]], actual: ap.profile?.[spec[0]],
          test: (a, b) => a === b,
        });
      }
    }
    // pointCharge/sourceCharge 逐项账：Q/a/ɛ/center/sourceEntityId/boundary 是物理权威，
    // 不能因 field 外壳存在就把源电荷题给视作已落实。center 是三维 vector。
    for (const spec of [
      ['charge', 'pointChargeCharge', '源电荷 Q', 'C'],
      ['radius', 'pointChargeRadius', '带电球半径 a', 'm'],
      ['permittivity', 'pointChargePermittivity', '介电常数 ε', 'F/m'],
    ]) {
      if (gp.profile[spec[0]] !== undefined) {
        push({
          key: spec[1], label: spec[2], kind: 'number', unit: spec[3], tol: 1e-12,
          expected: gp.profile[spec[0]], actual: ap.profile?.[spec[0]],
          test: (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(1e-12, Math.abs(a) * 1e-9),
        });
      }
    }
    if (Array.isArray(gp.profile.center)) {
      push({
        key: 'pointChargeCenter', label: '点源中心 center', kind: 'vector', unit: 'm', tol: 1e-6,
        expected: gp.profile.center, actual: ap.profile?.center,
        test: (a, b) => vecCloseLocal(a, b, 1e-6),
      });
    }
    for (const spec of [
      ['sourceEntityId', 'pointChargeSourceEntityId', '源实体链接 sourceEntityId'],
      ['boundary', 'pointChargeBoundary', '点源边界 boundary'],
    ]) {
      if (gp.profile[spec[0]] !== undefined) {
        push({
          key: spec[1], label: spec[2], kind: 'enum',
          expected: gp.profile[spec[0]], actual: ap.profile?.[spec[0]],
          test: (a, b) => a === b,
        });
      }
    }
  }
  return out;
}

// detector 的题给镜像同样在 given.params。屏尺寸/吸收规则是命中证据语义，
// 不能只靠「有 detector 实体」计数。
function detectorFidelityRows(it, over = {}) {
  const gp = ((it.given || {}).params && typeof it.given.params === 'object') ? it.given.params : null;
  if (!gp || it.type !== 'detector') return [];
  const ap = it.params || {};
  const out = [];
  const base = {
    entity: over.entityName || it.name,
    entityType: it.type,
    entityId: it.id ?? null,
    planIdx: over.planIdx ?? (Number.isInteger(it.planIdx) ? it.planIdx : null),
    mergedInto: over.mergedInto || null,
    explicit: true,
    source: 'explicit',
    inferred: false,
  };
  const push = ({ key, label, kind, expected, actual, unit = '', tol = 0, test }) => {
    const missing = actual == null || (kind === 'number' && !Number.isFinite(actual));
    const ok = !missing && (test ? test(expected, actual) : expected === actual);
    out.push({
      ...base, key, label, kind,
      expected: _cloneFidelityValue(expected), givenValue: _cloneFidelityValue(expected), actual: _cloneFidelityValue(actual),
      unit, tol, ok, missing, unsupported: false,
      severity: ok ? 'ok' : 'error', status: ok ? 'ok' : 'error', ruleSeverity: 'error',
      reason: ok ? 'ok' : (missing ? 'missing-actual' : 'mismatch'),
      note: ok ? '' : (missing ? '实建探测屏缺少该参数，不得按已落实计数' : '实建探测屏与题给参数不一致'),
    });
  };
  for (const [key, label, unit, tol] of [['sx', '屏宽', 'm', 1e-6], ['sy', '屏高', 'm', 1e-6], ['thickness', '屏厚', 'm', 1e-9]]) {
    if (gp[key] !== undefined) {
      push({ key: 'detector' + key, label, kind: 'number', unit, tol, expected: gp[key], actual: ap[key], test: (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol });
    }
  }
  for (const [key, label] of [['enabled', '探测屏启用状态'], ['stopOnHit', '命中后吸收规则'], ['showGrid', '坐标网格显示']]) {
    if (gp[key] !== undefined) {
      push({ key: 'detector' + key, label, kind: 'enabled', expected: gp[key], actual: ap[key], test: (a, b) => Boolean(a) === Boolean(b) });
    }
  }
  return out;
}

// 带电粒子/Boris 积分接口逐项账。charge/integrator 不属于 legacy given 平铺键，
// 但它们正是电磁建场的物理本体；缺账会把「场组件存在」伪造成「电磁题建成」。
function physicsInterfaceFidelityRows(it, over = {}) {
  const gp = ((it.given || {}).physics && typeof it.given.physics === 'object') ? it.given.physics : null;
  if (!gp || (!gp.charge && !gp.integrator)) return [];
  const ap = it.physics || {};
  const out = [];
  const base = {
    entity: over.entityName || it.name,
    entityType: it.type,
    entityId: it.id ?? null,
    planIdx: over.planIdx ?? (Number.isInteger(it.planIdx) ? it.planIdx : null),
    mergedInto: over.mergedInto || null,
    explicit: true,
    source: 'explicit',
    inferred: false,
  };
  const push = ({ key, label, kind, expected, actual, unit = '', tol = 0, test }) => {
    const missing = actual == null || (kind === 'number' && !Number.isFinite(actual));
    const ok = !missing && (test ? test(expected, actual) : expected === actual);
    out.push({
      ...base, key, label, kind,
      expected: _cloneFidelityValue(expected), givenValue: _cloneFidelityValue(expected), actual: _cloneFidelityValue(actual),
      unit, tol, ok, missing, unsupported: false,
      severity: ok ? 'ok' : 'error', status: ok ? 'ok' : 'error', ruleSeverity: 'error',
      reason: ok ? 'ok' : (missing ? 'missing-actual' : 'mismatch'),
      note: ok ? '' : (missing ? '实建缺少该机读物理接口，不得按已落实计数' : '实建机读物理接口与解析值不一致'),
    });
  };
  if (gp.charge && typeof gp.charge === 'object') {
    for (const [key, label, unit] of [['q', '电荷量 q', 'C'], ['mass', '电荷接口质量 m', 'kg'], ['radius', '电荷接口半径', 'm']]) {
      if (gp.charge[key] !== undefined) {
        push({
          key: 'charge_' + key, label, kind: 'number', unit, tol: 1e-12,
          expected: gp.charge[key], actual: ap.charge?.[key],
          test: (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(1e-12, Math.abs(a) * 1e-9),
        });
      }
    }
  }
  if (gp.integrator && typeof gp.integrator === 'object') {
    push({
      key: 'integratorKind', label: '积分通道（integration）', kind: 'enum',
      expected: gp.integrator.kind, actual: ap.integrator?.kind,
      test: (a, b) => a === b,
    });
    if (gp.integrator.substeps !== undefined) {
      push({
        key: 'integratorSubsteps', label: '积分子步数', kind: 'number', tol: 0,
        expected: gp.integrator.substeps, actual: ap.integrator?.substeps,
        test: (a, b) => a === b,
      });
    }
  }
  return out;
}

// 结构化逐项账的单一事实源。rows 是纯净数据（无 DOM/无选择器），UI 只负责渲染：
// {entity,key,label,expected,actual,unit,tol,kind,explicit/source,inferred,
//  ok,missing,unsupported,severity/status,note,reason,entityType,entityId,planIdx}
function collectGivenFidelity(ctx = {}) {
  const F = [];
  const rows = [];
  const close = (a, b, tol = 0.006) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
  const vecClose = (a, b, tol = 0.02) => Array.isArray(a) && Array.isArray(b) && a.length === 3 && b.length === 3 && a.every(Number.isFinite) && b.every(Number.isFinite) && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;
  const physicalRod = it => it.type==='box' && Number.isInteger(it.planIdx) &&
    (ctx.plan?.physicalPendulum?.rod===it.planIdx || ctx.plan?.physicalPendulumPair?.some(j=>j.rod===it.planIdx));
  const actualFor = (key, it, geom) => {
    const phys = it.physics || {}, pr = it.params || {}, pos = it.pos || [];
    switch (key) {
      case 'mass': return phys.mass;
      case 'density': return it.type==='tank'?pr.density:phys.mass/(pr.sx*pr.sy*pr.sz);
      case 'friction': return phys.frictionPairMu != null && it.type === 'box' ? phys.frictionPairMu : phys.friction;
      case 'restitution': return phys.restitution;
      case 'length':
        if (physicalRod(it)) return pr.sy;
        if (it.type === 'ramp') { const base = pr.length ?? 2, h = pr.height ?? 1; return (it.given && it.given.angleDeg != null) ? Math.hypot(base, h) : base; }
        if (it.type === 'curvedRamp') return pr.length; return pr.sx;
      case 'height': return it.type === 'timer' ? pr.height : it.type === 'track' ? pr.dropH : ((it.type === 'cylinder' || it.type === 'curvedRamp') ? pr.height : (it.type === 'ramp' ? pr.height : pr.sy));
      case 'width': return ['ramp','curvedRamp','timer'].includes(it.type) ? pr.width : pr.sz;
      case 'radius': return it.type === 'track' ? pr.loopRadius : pr.radius;
      case 'angleDeg':
        if (physicalRod(it))
          return Number.isFinite(it.rotZ) ? it.rotZ*180/Math.PI : null;
        return Math.atan2(pr.height ?? 1, pr.length ?? 2) * 180 / Math.PI;
      case 'speed': return pr.speed;
      case 'momentOfInertia': case 'momentInertia': {
        const r = pr.radius; return Number.isFinite(phys.mass) && Number.isFinite(r) ? 0.5 * phys.mass * r * r : null;
      }
      case 'curveExp': return pr.curveExp; case 'depth': return pr.depth; case 'waveLen': return pr.waveLen; case 'waveAmp': return pr.waveAmp;
      case 'sx': return pr.sx; case 'sz': return pr.sz;
      case 'forceDuration': case 'forceTime': return phys.forceDuration;
      case 'velocity': return phys.linvel; case 'force': return phys.force; case 'angvel': return phys.angvel;
      case 'position': return pos; case 'positionX': return pos[0]; case 'positionY': return pos[1]; case 'positionZ': return pos[2];
      case 'fixed': return phys.body === 'fixed';
      case 'slopeDistFromBottom': {
        if (!geom) return null; const th = geom.angleDeg * Math.PI / 180;
        return (geom.base / 2 - pos[0]) / Math.max(Math.cos(th), 1e-6);
      }
      case 'upSlopeSpeed': return phys.linvel;
      default: return undefined;
    }
  };
  const applies = (key, it, spec, g, geom) => {
    if (spec.types !== '*' && !spec.types.includes(it.type)) return false;
    if ((it.physics || {}).body === 'fixed' && ['mass', 'velocity', 'force', 'angvel', 'forceDuration', 'forceTime'].includes(key)) {
      // A fixed *gravitational source* still has mass and the specified zero velocity.
      return it.type==='celestial'&&it.params?.classOrbit==='center'&&it.physics.gravitating===true&&
        ctx.plan?.orbitCompare?.center===it.planIdx&&['mass','velocity'].includes(key);
    }
    if ((key === 'slopeDistFromBottom' || key === 'upSlopeSpeed') && !geom) return false;
    if ((key === 'forceDuration' || key === 'forceTime') && g.force == null) return false;
    return true;
  };
  const rowsFor = (it, over = {}) => {
    const geom = ctx.ramp?.params ? rampGeomFromParams(ctx.ramp.params) : null;
    const g = it.given || {}, inferred = new Set(it.inferred || []), out = [];
    // O-004 专用布局硬约束账：parse-schema 只在确实不可同时满足时写
    // plan.layoutMeta.conflicts。这里按 planIdx/实体名+key 精确命中降级 warn；
    // 不匹配不得豁免，复合链 block/plank 的既有 scope 也不由此扩大。
    const layoutConflictFor = (key) => {
      const list = ctx.plan?.layoutMeta?.conflicts;
      if (!Array.isArray(list)) return null;
      return list.find((c) => {
        if (!c || !key) return false;
        const keyHit = c.key === key || (c.key === 'position' && key.startsWith('position'));
        if (!keyHit) return false;
        const idxHit = Number.isInteger(c.planIdx) && Number.isInteger(it.planIdx) && c.planIdx === it.planIdx;
        const nameHit = c.entity && it.name === c.entity;
        return idxHit || nameHit;
      }) || null;
    };
    out.push(...fieldFidelityRows(it, over));
    out.push(...detectorFidelityRows(it, over));
    out.push(...physicsInterfaceFidelityRows(it, over));
    for (const [key, rawExpected] of Object.entries(g)) {
      const spec = GIVEN_FIDELITY_META[key]; if (!spec) continue;
      if(key==='density'&&!(ctx.plan?.agentBuoyantCubes&&(it.params?.buoyantCube||it.params?.buoyantCubeTank)))continue;
      // 复合链的滑块/木板中心位置不是自由 DOF：chainLayout 必须同时满足轨道出口、
      // 板上承托、弹簧墙距与互不嵌入。它不能再被静默豁免；出入账并标 constraint-rewrite，
      // 让教师在逐项表里看到「原题值 vs 约束求解采用值」。
      const chainCoupledPose = ctx.plan?.complexChain
        && ['block', 'plank'].includes((it.physics || {}).frictionPairRole)
        && ['position', 'positionX', 'positionY', 'positionZ'].includes(key);
      let expected = rawExpected;
      if (key === 'fixed') expected = rawExpected > 0 || rawExpected === true;
      if (key === 'upSlopeSpeed' && geom) { const th = geom.angleDeg * Math.PI / 180; expected = [-rawExpected * Math.cos(th), rawExpected * Math.sin(th), 0]; }
      const isInferred = inferred.has(key);
      const baseRow = {
        entity: over.entityName || it.name,
        entityType: it.type,
        entityId: it.id ?? null,
        planIdx: over.planIdx ?? (Number.isInteger(it.planIdx) ? it.planIdx : null),
        mergedInto: over.mergedInto || null,
        key,
        label: it.type==='timer'&&key==='width'?'开口宽':it.type==='timer'&&key==='height'?'门高':spec.label,
        kind: spec.kind,
        expected: _cloneFidelityValue(expected),
        givenValue: _cloneFidelityValue(rawExpected),
        unit: spec.unit || '',
        tol: spec.tol,
        explicit: !isInferred,
        source: isInferred ? 'inferred' : 'explicit',
        inferred: isInferred,
      };
      const cubeTankDimension=ctx.plan?.agentBuoyantCubes&&it.params?.buoyantCubeTank&&['length','height','width'].includes(key);
      if (!cubeTankDimension && !(key==='angleDeg' && physicalRod(it)) && !applies(key, it, spec, g, geom)) {
        out.push({
          ...baseRow, actual: null, ok: false, missing: false, unsupported: true,
          severity: 'warn', status: 'warn', ruleSeverity: 'warn', reason: 'unsupported',
          note: '该键对此实体/布局无物理语义，未纳入实建',
        });
        continue;
      }
      const actual = actualFor(key, it, geom);
      const missing = actual == null || (spec.kind === 'number' && !Number.isFinite(actual)) || (spec.kind === 'vector' && (!Array.isArray(actual) || actual.length !== 3 || !actual.every(Number.isFinite)));
      const ok = !missing && (spec.kind === 'vector' ? vecClose(expected, actual, spec.tol) : spec.kind === 'boolean' ? Boolean(expected) === Boolean(actual) : close(expected, actual, spec.tol));
      let severity = isInferred ? 'warn' : 'error';
      let reason = missing ? 'missing-actual' : 'mismatch';
      let note = missing ? '实建缺少对应物理量，不能按已落实计数' : '实建值与题给不一致';
      if (!ok && key === 'position' && Array.isArray(expected) && Array.isArray(actual)) {
        const rh = it.type === 'sphere' ? ((it.params || {}).radius ?? 0.15) : it.type === 'box' ? (((it.params || {}).sy ?? 0.3) / 2) : it.type === 'cylinder' ? (((it.params || {}).height ?? 0.3) / 2) : null;
        if (rh != null && expected[1] < rh - 0.01 && Math.abs(actual[1] - (rh + 0.005)) < 0.025 && Math.abs(actual[0] - expected[0]) < 0.03 && Math.abs(actual[2] - expected[2]) < 0.03) {
          severity = 'warn';
          reason = 'surface-clamped';
          note = '题给 y 低于静置高度，实建已钳到贴面（物理必要性，非逐项同值）';
        }
      }
      if (!ok && chainCoupledPose) {
        severity = 'warn';
        reason = 'constraint-rewrite';
        note = '综合装置链约束求解器需同时满足轨道出口、板上承托、弹簧墙距与互不嵌入；该位置题给只能作为布局提示，实建不能完全满足，需确认或回建场段调整';
      }
      const conflict = !ok ? layoutConflictFor(key) : null;
      if (!ok && conflict) {
        severity = 'warn';
        reason = 'layout-constraint-conflict';
        note = `题给 ${key} 与约束「${conflict.constraint}」冲突，采用 ${conflict.adopted}${conflict.reason ? `；${conflict.reason}` : ''}`;
      }
      const finalSeverity = ok ? 'ok' : severity;
      out.push({
        ...baseRow,
        actual: _cloneFidelityValue(actual),
        ok,
        missing,
        unsupported: false,
        severity: finalSeverity,
        status: finalSeverity,
        ruleSeverity: severity,
        reason: ok ? 'ok' : reason,
        note: ok ? '' : note,
      });
    }
    return out;
  };
  const emitRows = (name, rr) => {
    for (const isInferred of [false, true]) {
      const grp = rr.filter((r) => r.inferred === isInferred); if (!grp.length) continue;
      const bad = grp.filter((r) => !r.ok);
      if (!bad.length) {
        F.push({ sev: 'ok', cat: '静态·题给保真', item: name, msg: isInferred ? `推断 ${grp.length} 项已按声明假设落实（${grp.map((r) => r.label).join('/')}）` : `题给 ${grp.length} 项已全部落实（${grp.map((r) => r.label).join('/')}）` });
        continue;
      }
      for (const r of bad) {
        const head = r.inferred ? '推断' : '题给';
        const why = r.unsupported ? `「${name}」的 ${head}${r.label} 对该实体/布局无物理语义，未纳入实建——请在评审中删除或改换实体`
          : r.missing ? `${head}${r.label}=${formatGivenFidelityValue(r.expected, r.kind, r.unit)}，但实建缺少对应量——不得用 actual=null 静默跳过`
            : `${head}${r.label}=${formatGivenFidelityValue(r.expected, r.kind, r.unit)}，实建=${formatGivenFidelityValue(r.actual, r.kind, r.unit)}——专用布局/模板不得静默改写题给值`;
        F.push({ sev: r.severity, cat: '静态·题给保真', item: name, msg: why + (r.note ? `（${r.note}）` : '') });
      }
    }
  };
  const pushDirectRow = (pe, planIdx, spec) => {
    rows.push({
      entity: pe.name || pe.type,
      entityType: pe.type,
      entityId: null,
      planIdx,
      key: spec.key,
      label: spec.label,
      kind: 'entity',
      expected: spec.expected,
      givenValue: spec.expected,
      actual: spec.actual,
      unit: '',
      tol: 0,
      explicit: true,
      source: 'explicit',
      inferred: false,
      ok: false,
      missing: !!spec.missing,
      unsupported: !!spec.unsupported,
      severity: spec.severity,
      status: spec.severity,
      ruleSeverity: spec.severity,
      reason: spec.reason,
      note: spec.note,
    });
  };
  const items = ctx.items || [];
  for (const it of items) {
    const rr = rowsFor(it);
    rows.push(...rr);
    emitRows(it.name, rr);
  }

  // 题给实体级账：plan 有而实建无人认领时不得消失。复合链 ramp 设计性并入 track，
  // 用 track.dropH/friction 对高度/摩擦入账；其他未认领实体 error。普通 track 合并亮 warn。
  const planEnts = ctx.plan && Array.isArray(ctx.plan.entities) ? ctx.plan.entities : [];
  if (planEnts.length) {
    const covered = new Set(items.map((it) => it.planIdx).filter((x) => Number.isInteger(x) && x >= 0));
    for (let pi = 0; pi < planEnts.length; pi++) {
      if (covered.has(pi) || !planEnts[pi]) continue;
      const pe = planEnts[pi], cc = ctx.plan.complexChain;
      if (pe.type === 'ramp' && cc && cc.rampIndex === pi) {
        const tr = items.find((it) => it.type === 'track');
        if (tr) {
          const rr = rowsFor({ ...tr, name: pe.name, type: 'ramp', given: pe.given || {}, inferred: pe.inferred || [], params: { ...(tr.params || {}), height: (tr.params || {}).dropH } }, { entityName: pe.name, planIdx: pi, mergedInto: tr.name });
          rows.push(...rr);
          emitRows(pe.name, rr);
        } else {
          pushDirectRow(pe, pi, {
            key: '_entity', label: '实体存在', expected: '实建存在', actual: null,
            missing: true, unsupported: false, severity: 'error', reason: 'entity-missing',
            note: `题给实体「${pe.name}」并入轨道失败：实建中找不到轨道`,
          });
          F.push({ sev: 'error', cat: '静态·题给保真', item: pe.name, msg: `题给实体「${pe.name}」并入轨道失败：实建中找不到轨道` });
        }
      } else if (pe.type === 'ramp' && items.some((it) => it.type === 'track')) {
        pushDirectRow(pe, pi, {
          key: '_layout', label: '专用布局归并', expected: '独立斜面', actual: '并入管道轨道下坡段',
          missing: false, unsupported: true, severity: 'warn', reason: 'layout-merged',
          note: '坡长/倾角/落差未逐项独立实建；专用布局不得按静默豁免处理',
        });
        F.push({ sev: 'warn', cat: '静态·题给保真', item: pe.name, msg: `题给实体「${pe.name}」已并入管道轨道下坡段；坡长/倾角/落差未逐项独立实建，专用布局不得按静默豁免处理` });
      } else {
        pushDirectRow(pe, pi, {
          key: '_entity', label: '实体存在', expected: '实建存在', actual: null,
          missing: true, unsupported: false, severity: 'error', reason: 'entity-missing',
          note: `题给实体「${pe.name || pe.type}」在实建场景中没有对应对象`,
        });
        F.push({ sev: 'error', cat: '静态·题给保真', item: pe.name || pe.type, msg: `题给实体「${pe.name || pe.type}」在实建场景中没有对应对象——题给实体缺失不得被专用布局静默吞掉` });
      }
    }
  }
  return { rows, findings: F };
}

export function givenFidelityRows(ctx = {}) {
  return collectGivenFidelity(ctx).rows.map((r) => ({
    ...r,
    expected: _cloneFidelityValue(r.expected),
    actual: _cloneFidelityValue(r.actual),
    givenValue: _cloneFidelityValue(r.givenValue),
  }));
}

export function auditGivenFidelity(ctx = {}) {
  const out = collectGivenFidelity(ctx);
  const F = out.findings;
  // 兼容契约：返回值仍是 findings 数组；结构化逐项账作为附带属性，不进入下标/长度/JSON 数组语义。
  F.rows = out.rows;
  F.fidelityRows = out.rows;
  return F;
}

// ============ 静态核对：建场完成即刻执行 ============
// ctx = {
//   kind: plan.kind,
//   items: [{ id, type, name, params, pos, rotY, isDynamic,
//             given: { position?, velocity? }, planIdx }],
//   ramp: { params } | null,                  // 斜面 override 参数（有斜面时）
//   attaches: [{ type, aName, bName, aPos, bPos, length, restLength }],
// }
// ============ R10/O-007 电磁建场专项自查 ============
// 不是「有 field/detector 实体」的假绿：这里复核速度选择器的解析条件、Boris/电荷接口、
// 共盒几何、束流对准与零合力/零净功账；不支持的电磁结构显式 warn/error。
const _emv = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x)) ? v : null;
const _emdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const _emcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const _emnorm = (a) => Math.hypot(a[0], a[1], a[2]);
const _emsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const _emscale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export function auditElectromagneticStatic(ctx = {}) {
  const items = Array.isArray(ctx.items) ? ctx.items : [];
  const fields = items.filter((it) => it.type === 'field');
  const detectors = items.filter((it) => it.type === 'detector');
  const charged = items.filter((it) => Math.abs(it.physics?.charge?.q || 0) > 0 && it.physics?.body !== 'fixed' && it.physics?.body !== 'none');
  const declared = ctx.plan?.emFamily === 'velocitySelector' || ctx.plan?.emFamily === 'massSpectrometer' || ctx.plan?.emFamily === 'doubleRodEM';
  if (!fields.length && !detectors.length && !charged.length && !declared) return [];
  const F = [];
  const add = (sev, cat, item, msg) => F.push({ sev, cat, item, msg });
  const efs = fields.filter((f) => f.params?.field === 'electric' && f.params.enabled !== false);
  const bfs = fields.filter((f) => f.params?.field === 'magnetic' && f.params.enabled !== false);
  const doubleRodItems = items.filter((it) => it.type === 'doubleRodEM');
  const doubleRodAtts = (ctx.attaches || []).filter((a) => a && a.type === 'doubleRodEM');
  const doubleRodPlanAtts = (ctx.plan?.attaches || []).filter((a) => a && a.type === 'doubleRodEM');
  if (ctx.plan?.emFamily === 'doubleRodEM' || doubleRodItems.length || doubleRodAtts.length) {
    if (!bfs.length) {
      add('error', '电磁·结构', '双杆电磁感应', '缺少启用的匀强磁场 field（需要竖直匀强磁场 B）');
      return F;
    }
    const dr = doubleRodItems[0] || doubleRodAtts[0] || doubleRodPlanAtts[0];
    const dynRods = items.filter((it) => it.physics?.body === 'dynamic' && it.type === 'box');
    const byId = new Map(items.map((it) => [it.id, it]));
    const r1 = (dr?.attach?.[0] && byId.get(dr.attach[0])) || (dr?.aId && byId.get(dr.aId)) || dynRods[0];
    const r2 = (dr?.attach?.[1] && byId.get(dr.attach[1])) || (dr?.bId && byId.get(dr.bId)) || dynRods[1];
    if (!dr || !r1 || !r2) {
      add('error', '电磁·结构', '双杆电磁感应', '缺少绑定两根动态导体杆的 doubleRodEM 闭合回路耦合组件');
      return F;
    }
    if (!r1 || !r2 || r1.physics?.body !== 'dynamic' || r2.physics?.body !== 'dynamic') {
      add('error', '电磁·结构', '双杆电磁感应', 'doubleRodEM 绑定的两根导体杆必须均为 dynamic 刚体');
      return F;
    }
    const Bv = _emv(bfs[0].params?.vector);
    const L = Number(dr.params?.railLength ?? dr.params?.L ?? dr.railLength ?? doubleRodPlanAtts[0]?.railLength);
    const R = Number(dr.params?.resistance ?? dr.params?.R ?? dr.resistance ?? doubleRodPlanAtts[0]?.resistance);
    if (!Bv || !(_emnorm(Bv) > 1e-9) || !(L > 0) || !(R > 0)) {
      add('error', '电磁·参数', '双杆电磁感应', `参数不完整：B=${Bv ? _emnorm(Bv) : 0} T, L=${L} m, R=${R} Ω`);
      return F;
    }
    add('ok', '电磁·结构', '双杆电磁感应', `匀强磁场 B=${_emnorm(Bv).toFixed(2)} T + 平行导轨间距 L=${L} m + 回路总电阻 R=${R} Ω + 双杆（${r1.name} / ${r2.name}）耦合链路完整`);
    return F;
  }
  if (ctx.plan?.emFamily === 'magneticMirror') {
    const ion=charged[0], mag=bfs[0];
    if (items.length!==2 || fields.length!==1 || bfs.length!==1 || charged.length!==1 || ion.type!=='sphere' ||
        mag.params?.time || ion.physics?.integrator?.kind!=='boris' ||
        ion.physics?.gravityScale!==0 || ion.physics?.linDamping!==0) {
      add('error','电磁·结构','连续磁镜','需要一个实际启用的连续二次 B 盒及一个无重力、无阻尼自由 Boris 粒子');
      return F;
    }
    const result=assessMagneticMirrorLayout({entities:[
      {type:'field',params:mag.params,transform:{pos:mag.pos}},
      {type:'sphere',physics:ion.physics,transform:{pos:ion.pos}}
    ]});
    if (result.issues.length) {
      add('error','电磁·结构','连续磁镜',result.issues.join('；'));
      return F;
    }
    add('ok','电磁·结构','连续磁镜','原画布包含一个连续二次磁瓶与自由带电粒子；是否反射交给真实入射条件和轨迹判断');
    return F;
  }
  if (ctx.plan?.emFamily === 'uniformMagneticHelix') {
    const ion=charged[0], mag=bfs[0];
    if (items.length!==2 || fields.length!==1 || bfs.length!==1 || charged.length!==1 || ion.type!=='sphere' ||
        mag.params?.profile || mag.params?.time || ion.physics?.integrator?.kind!=='boris' ||
        ion.physics?.gravityScale!==0 || ion.physics?.linDamping!==0) {
      add('error','电磁·结构','匀强磁场螺旋','需要一个实际启用的匀强 B 盒及一个无重力、无阻尼自由 Boris 粒子');
      return F;
    }
    const result=assessHelicalLayout({entities:[
      {type:'field',params:mag.params,transform:{pos:mag.pos}},
      {type:'sphere',physics:ion.physics,transform:{pos:ion.pos}}
    ]});
    if (result.issues.length || Math.abs(result.layout?.vParallel??0)<=1e-6) {
      add('error','电磁·结构','匀强磁场螺旋',result.issues.join('；')||'轴向速度为零，只能形成平面圆');
      return F;
    }
    add('ok','电磁·结构','匀强磁场螺旋','原画布包含静态非零 B 盒与单自由带电粒子，轴向和横向速度皆非零；周期与半径交原轨迹理论对照');
    return F;
  }
  const structural = efs.length && bfs.length && charged.length;
  if (!structural) {
    add('error', '电磁·结构', '速度选择器', `自动电磁题族需要匀强电场+匀强磁场+带电粒子共同成链（当前 E=${efs.length}/B=${bfs.length}/带电粒子=${charged.length}）；不得只用场组件存在感冒充建场成功`);
    return F;
  }
  if ((ctx.plan?.emFamily === 'massSpectrometer' || (efs.length === 1 && bfs.length === 2 && charged.length >= 2)) && efs.length === 1 && bfs.length === 2) {
    const ef = efs[0];
    const bDiff = (a, b) => {
      const ca = _emv(a.params?.bounds?.center), ha = _emv(a.params?.bounds?.halfExtents);
      const cb = _emv(b.params?.bounds?.center), hb = _emv(b.params?.bounds?.halfExtents);
      if (!ca || !ha || !cb || !hb) return Infinity;
      return Math.max(Math.abs(ca[0] - cb[0]), Math.abs(ca[1] - cb[1]), Math.abs(ca[2] - cb[2]))
        + Math.max(Math.abs(ha[0] - hb[0]), Math.abs(ha[1] - hb[1]), Math.abs(ha[2] - hb[2]));
    };
    const d0 = bDiff(ef, bfs[0]), d1 = bDiff(ef, bfs[1]);
    const selB = d0 <= d1 ? bfs[0] : bfs[1];
    const anaB = d0 <= d1 ? bfs[1] : bfs[0];
    if (Math.min(d0, d1) > 0.02) {
      add('error', '电磁·结构', '质谱仪', `选择区电场与磁场不共盒（偏差 ${Math.min(d0, d1).toFixed(3)}m）`);
      return F;
    }
    const Ev = _emv(ef.params?.vector), Bsv = _emv(selB.params?.vector), Bav = _emv(anaB.params?.vector);
    if (!Ev || !Bsv || !Bav || !(_emnorm(Ev) > 1e-9) || !(_emnorm(Bsv) > 1e-9) || !(_emnorm(Bav) > 1e-9)) {
      add('error', '电磁·结构', '质谱仪', '质谱仪选择区 E/B 或分析区 B 矢量缺失/为零');
      return F;
    }
    const dotEB = _emdot(Ev, Bsv);
    if (Math.abs(dotEB) > 1e-7 * _emnorm(Ev) * _emnorm(Bsv)) {
      add('error', '电磁·结构', '质谱仪', `质谱仪选择区要求 E⊥B，当前 E·B=${dotEB.toExponential(2)}`);
      return F;
    }
    const activeDets = detectors.filter((d) => d.params?.enabled !== false);
    if (!activeDets.length) {
      add('warn', '电磁·结构', '质谱仪', '未启用荧光探测屏：无法产生半圆返回屏证读数');
    } else {
      add('ok', '电磁·结构', '质谱仪', `共盒选择区 E/B + 独立分析区 B + ${charged.length} 束带电同位素与荧光屏链路完整`);
    }
    return F;
  }
  if (efs.length !== 1 || bfs.length !== 1) {
    add('error', '电磁·结构', '速度选择器', `当前启用 E 场 ${efs.length} 只、B 场 ${bfs.length} 只；多场叠加/缺场不是已闭环的速度选择器题族`);
    return F;
  }
  const ef = efs[0], bf = bfs[0];
  if (ef.params?.time || bf.params?.time || ef.params?.profile || bf.params?.profile) {
    add('error', '电磁·结构', '速度选择器', '时间调制/非均匀 profile 不属于当前自动速度选择器题族；已拒绝按匀速直线选择器解释');
    return F;
  }
  const Ev = _emv(ef.params?.vector), Bv = _emv(bf.params?.vector);
  if (!Ev || !Bv) {
    add('error', '电磁·结构', '场矢量', 'E/B vector 缺失或非法，无法建立 q(E+v×B) 解析账');
    return F;
  }
  const E = _emnorm(Ev), B = _emnorm(Bv);
  if (!(E > 1e-9) || !(B > 1e-9)) {
    add('error', '电磁·结构', '场矢量', 'E/B 不得为零场；零场直线惯性运动不能证明速度选择');
    return F;
  }
  const dotEB = _emdot(Ev, Bv);
  if (Math.abs(dotEB) > 1e-7 * E * B) {
    add('error', '电磁·结构', '场矢量', `速度选择器要求 E⊥B，当前 E·B=${dotEB.toExponential(2)}（非正交交叉场不冒充支持）`);
    return F;
  }
  const cE = _emv(ef.params?.bounds?.center) || ef.pos;
  const cB = _emv(bf.params?.bounds?.center) || bf.pos;
  const hE = _emv(ef.params?.bounds?.halfExtents), hB = _emv(bf.params?.bounds?.halfExtents);
  if (!cE || !cB || !hE || !hB) {
    add('error', '电磁·结构', '场区域', 'bounds.center/halfExtents 缺失：无法核对共盒区域与入射位置');
    return F;
  }
  const boxDiff = Math.max(...cE.map((x, i) => Math.abs(x - cB[i]))) + Math.max(...hE.map((x, i) => Math.abs(x - hB[i])));
  if (boxDiff > 0.02) {
    add('error', '电磁·结构', '场区域', `电场盒与磁场盒不共盒（偏差 ${boxDiff.toFixed(3)}m）；非共盒抵消区/单边区不冒充速度选择器`);
    return F;
  }
  const axisRaw = _emscale(_emcross(Ev, Bv), 1 / (B * B));
  const axisLen = _emnorm(axisRaw);
  if (!(axisLen > 1e-9)) {
    add('error', '电磁·结构', '束流方向', '无法由 E×B/B² 得到直通方向');
    return F;
  }
  const axis = _emscale(axisRaw, 1 / axisLen);
  const vSel = E / B;
  const rows = [];
  let exactRow = null;
  let hardCount = 0;
  for (const pEnt of charged) {
    const nm = pEnt.name || '带电粒子';
    const q = pEnt.physics?.charge?.q, m = pEnt.physics?.charge?.mass;
    if (!(Number.isFinite(q) && Math.abs(q) > 0) || !(Number.isFinite(m) && m > 0)) {
      add('error', '电磁·接口', nm, 'charge.q/charge.mass 缺失或非法；洛伦兹力与能量账无权威参数');
      hardCount++;
      continue;
    }
    if (pEnt.physics?.integrator?.kind !== 'boris') {
      add('error', '电磁·接口', nm, `积分通道=${pEnt.physics?.integrator?.kind || '缺失'}；带电运动粒子必须走 Boris 独立通道`);
      hardCount++;
    }
    const v0v = _emv(pEnt.physics?.linvel);
    if (!v0v || _emnorm(v0v) < 0.01) {
      add('error', '电磁·接口', nm, '初速度缺失/近零，不能形成入射束流');
      hardCount++;
      continue;
    }
    const v0 = _emnorm(v0v);
    const beam = _emscale(v0v, 1 / v0);
    const align = _emnorm(_emcross(beam, axis));
    const aligned = align <= 0.12 && _emdot(beam, axis) > 0;
    if (!aligned) {
      add('error', '电磁·结构', nm, `束流方向与 E×B/B² 直通方向不一致（横向偏差 ${align.toFixed(3)}）；斜入射不是当前闭环题族`);
      hardCount++;
    }
    const p0 = _emv(pEnt.pos);
    if (!p0 || !p0.every((x, i) => Math.abs(x - cE[i]) <= hE[i] + 1e-6)) {
      add('error', '电磁·结构', nm, '初始位置不在共盒场区内，速度选择器全程受力账不成立');
      hardCount++;
    }
    const cls = Math.abs(v0 - vSel) / vSel < 0.03 ? 'exact' : (v0 > vSel ? 'fast' : 'slow');
    // 解析合力残余 |E+v×B|/E：理想标准束应机器精度为 0；对准误差会以量级形式显形。
    const vxb = _emcross(v0v, Bv);
    const res = _emnorm([Ev[0] + vxb[0], Ev[1] + vxb[1], Ev[2] + vxb[2]]) / E;
    const row = { ent: pEnt, nm, q, m, v0, beam, aligned, cls, residual: res };
    rows.push(row);
    if (cls === 'exact' && aligned && (!exactRow || res < exactRow.residual)) exactRow = row;
  }
  if (!exactRow) {
    add('error', '电磁·解析账', '标准束', `没有找到 v≈E/B=${vSel.toFixed(3)}m/s 且沿直通方向入射的标准粒子；v=E/B 条件未被建场表达`);
  } else if (exactRow.residual < 0.01) {
    add('ok', '电磁·解析账', exactRow.nm, `v=E/B=${vSel.toFixed(3)}m/s：qE 与 q(v×B) 反向抵消，标准束合力残余 ${(exactRow.residual * 100).toFixed(3)}%（Boris 积分通道 ${exactRow.ent.physics?.integrator?.substeps || 8} 子步）`);
  } else {
    add('warn', '电磁·解析账', exactRow.nm, `标准束合力残余 ${(exactRow.residual * 100).toFixed(2)}%：速度接近但方向/数值未精确满足 v=E/B`);
  }
  if (!detectors.length) {
    add('warn', '电磁·结构', '探测屏', '未建探测屏：可检查轨迹直线性，但缺少屏上落点/分离证据');
  } else {
    const screen = detectors.find((d) => d.params?.stopOnHit === false) || detectors[0];
    const sp = _emv(screen.pos);
    const nrm = [Math.sin(screen.rotY || 0), 0, Math.cos(screen.rotY || 0)];
    if (!sp || Math.abs(_emdot(nrm, axis)) < 0.94) {
      add('error', '电磁·结构', screen.name || '探测屏', '探测屏法线未与束流直通方向对齐；屏偏移读数不能按速度选择器口径解释');
    } else if (exactRow) {
      const downstream = _emdot(_emsub(sp, exactRow.ent.pos), exactRow.beam);
      if (!(downstream > 0.2)) add('error', '电磁·结构', screen.name || '探测屏', '探测屏不在标准束下游，无法形成穿过/命中证据');
    }
    if (!(screen.params?.sx > 0) || !(screen.params?.sy > 0)) {
      add('error', '电磁·接口', screen.name || '探测屏', '探测屏 sx/sy 缺失或非法，有限屏面命中账不成立');
    }
  }
  if (!hardCount && exactRow && !F.some((f) => f.sev === 'error')) {
    const fast = rows.filter((r) => r.cls === 'fast').length, slow = rows.filter((r) => r.cls === 'slow').length;
    add('ok', '电磁·结构', '速度选择器', `共盒匀强 E/B、带电 Boris 粒子与分析屏链路完整；对照束 fast=${fast}/slow=${slow}`);
  }
  return F;
}

// 运动侧电磁自查：用真实 trails（runtime 积分采样）核查标准束在场区内的
// 横向直线性与速率/动能守恒。它不是重复实体存在检查；探测屏吸收前的零速度终态不参与能量账。
export function auditElectromagneticMotion(probe = {}) {
  const em = probe.em;
  if (!em || !em.electric || !em.magnetic) return [];
  const Ev = _emv(em.electric?.vector), Bv = _emv(em.magnetic?.vector);
  const cE = _emv(em.electric?.center), hE = _emv(em.electric?.halfExtents);
  if (!Ev || !Bv || !cE || !hE) return [{ sev: 'warn', cat: '电磁·运动账', item: '速度选择器', msg: '场矢量/区域数据不足，运动侧电磁账无法核算' }];
  const E = _emnorm(Ev), B = _emnorm(Bv);
  if (!(E > 0) || !(B > 0) || Math.abs(_emdot(Ev, Bv)) > 1e-7 * E * B) return [];
  const axisRaw = _emscale(_emcross(Ev, Bv), 1 / (B * B));
  const axisLen = _emnorm(axisRaw);
  if (!(axisLen > 0)) return [];
  const axis = _emscale(axisRaw, 1 / axisLen);
  const vSel = E / B;
  const trailFor = (id) => {
    const t = probe.trails;
    if (!t) return [];
    if (typeof t.get === 'function') return t.get(id) || [];
    return t[id] || [];
  };
  const F = [];
  const rows = [];
  for (const ent of (probe.entities || [])) {
    if (!(Math.abs(ent.charge?.q || 0) > 0)) continue;
    const v0v = _emv(ent.v0vec);
    if (!v0v) continue;
    const v0 = _emnorm(v0v);
    if (!(v0 > 0.01)) continue;
    const beam = _emscale(v0v, 1 / v0);
    const aligned = _emnorm(_emcross(beam, axis)) <= 0.12 && _emdot(beam, axis) > 0;
    if (!aligned || Math.abs(v0 - vSel) / vSel >= 0.03) continue;
    rows.push({ ent, v0, beam, q: ent.charge.q, m: ent.charge.mass });
  }
  if (!rows.length) {
    return [{ sev: 'warn', cat: '电磁·运动账', item: '标准束', msg: `没有找到 v≈E/B=${vSel.toFixed(3)}m/s 的对齐标准束，无法做零合力运动账` }];
  }
  for (const row of rows.slice(0, 2)) {
    const tr = trailFor(row.ent.id);
    if (!Array.isArray(tr) || tr.length < 8) {
      F.push({ sev: 'warn', cat: '电磁·运动账', item: row.ent.name || '标准束', msg: '轨迹采样不足：无法核算场区横向偏移/能量账（trails 必须开启）' });
      continue;
    }
    const p0 = [tr[0][0], tr[0][1], tr[0][2]];
    let maxTransverse = 0, maxSpeedDrift = 0, insideCount = 0;
    for (const pt of tr) {
      if (!Array.isArray(pt) || pt.length < 3) continue;
      const inBox = Math.abs(pt[0] - cE[0]) <= hE[0] + 1e-6
        && Math.abs(pt[1] - cE[1]) <= hE[1] + 1e-6
        && Math.abs(pt[2] - cE[2]) <= hE[2] + 1e-6;
      if (!inBox) continue;
      insideCount++;
      const d = _emsub([pt[0], pt[1], pt[2]], p0);
      const along = _emdot(d, row.beam);
      const tv = _emsub(d, _emscale(row.beam, along));
      maxTransverse = Math.max(maxTransverse, _emnorm(tv));
      if (Number.isFinite(pt[3]) && pt[3] > row.v0 * 0.2) {
        maxSpeedDrift = Math.max(maxSpeedDrift, Math.abs(pt[3] - row.v0) / row.v0);
      }
    }
    if (insideCount < 5) {
      F.push({ sev: 'warn', cat: '电磁·运动账', item: row.ent.name || '标准束', msg: `场区内有效轨迹点不足（${insideCount}），不能证明全程零合力` });
      continue;
    }
    const straightOk = maxTransverse < 0.025;
    const energyOk = maxSpeedDrift < 0.02;
    if (straightOk && energyOk) {
      F.push({
        sev: 'ok', cat: '电磁·运动账', item: row.ent.name || '标准束',
        msg: `v=E/B 零合力/零净功账成立：场区最大横向偏移 ${(maxTransverse * 1000).toFixed(2)}mm，速率漂移 ${(maxSpeedDrift * 100).toFixed(3)}%（磁场不做功，标准束电场净功也为零）`,
      });
    } else {
      F.push({
        sev: 'error', cat: '电磁·运动账', item: row.ent.name || '标准束',
        msg: `标准束未满足 v=E/B 零合力账：场区最大横向偏移 ${(maxTransverse * 1000).toFixed(1)}mm、速率漂移 ${(maxSpeedDrift * 100).toFixed(2)}%（阈值 25mm/2%）`,
      });
    }
  }
  return F;
}

// Boris/无碰撞带电粒子没有 Rapier body/collider，多个粒子同位/近位不是接触嵌入。
// 对它们套用 Rapier 嵌入射线与抬升修复会把题给 lanes 钳到球半径，属于修复器制造失真。
export function isCollisionFreeBorisItem(it) {
  return !!(it && Math.abs(it.physics?.charge?.q || 0) > 0 && it.physics?.integrator?.kind === 'boris');
}

export function auditStatic(ctx) {
  const F = [];
  const kind = ctx.kind || '';
  // O-004：关节/连接创建失败此前只停在 console 或 agentOps，verify ctx 根本看不见。
  // 这些是结构性缺件，一律 error；repair 不由模型猜坐标，skipPatch 避免烧轮次。
  for (const jf of ctx.jointFailures || []) {
    F.push({
      sev: 'error', cat: '静态·关节', item: jf.type || 'joint', skipPatch: true,
      msg: `关节创建失败（${jf.type || '未知类型'} → ${jf.target ?? '未知目标'}）：${jf.error || '未知原因'}——不得按关节已建立计数`,
    });
  }
  for (const lf of ctx.linkFailures || ctx.attachFailures || []) {
    F.push({
      sev: 'error', cat: '静态·连接', item: lf.type || '连接', skipPatch: true,
      msg: `绳/弹簧/铰链连接创建失败（${lf.type || '未知类型'}）：${lf.error || lf.reason || '未知原因'}——连接不存在却进入统计属于假绿`,
    });
  }
  const LAYOUT_KINDS = ['spring', 'hinge', 'atwood', 'rotation'];   // 专用布局重摆位=设计行为，不按题给位置核对
  // 1. 嵌入核对（穿透方向数由 workbench 的 26 向射线算好传入，这里只判数目）
  for (const it of ctx.items) {
    const n = (ctx.penetrations || {})[it.id] || 0;
    if (isCollisionFreeBorisItem(it)) {
      F.push({ sev: 'ok', cat: '静态·嵌入', item: it.name, msg: `「${it.name}」是 Boris 无碰撞粒子：Rapier 嵌入射线/抬升修复不适用，lanes 按题给保留` });
    } else if (n > 0) {
      F.push({
        sev: 'error', cat: '静态·嵌入', item: it.name,
        msg: `「${it.name}」与现有物体嵌入（${n} 个方向被埋）——求解器首帧会爆推或卡死`,
        repair: 'lift', id: it.id,
      });
    } else {
      F.push({ sev: 'ok', cat: '静态·嵌入', item: it.name, msg: `「${it.name}」放置干净` });
    }
  }
  // 2. 坡面语义核对：中心高度必须随「实际 x」满足坡面方程，而不是强制回到坡顶。
  // R10/A-01 实锤：旧口径把唯一合法点当坡顶，导致「距底端 0.3m 上滑」要么被误修回顶端、要么漏报。
  const ramp = ctx.ramp && ctx.ramp.params ? rampGeomFromParams(ctx.ramp.params) : null;
  if (ramp) {
    for (const it of ctx.items) {
      if (!(it.type === 'sphere' || it.type === 'box' || it.type === 'cylinder') || !it.isDynamic) continue;
      if (LAYOUT_KINDS.includes(kind) || it.params?.slopeFlight) continue;
      const r = it.type === 'sphere' ? (it.params.radius ?? 0.15)
        : it.type === 'cylinder' ? (it.params.radius ?? 0.12)
          : ((it.params.sy ?? 0.3) / 2);
      const x = it.pos[0];
      const xMin = -ramp.base / 2 - 0.025, xMax = ramp.base / 2 + 0.025;
      const th = ramp.angleDeg * Math.PI / 180;
      const surf = ramp.height * (1 - (x + ramp.base / 2) / ramp.base);
      const expectedY = 0.05 + surf + r / Math.cos(th) + 0.01;
      const dy = it.pos[1] - expectedY;
      const zLimit = ((ctx.ramp.params.width ?? 0.5) / 2) + 0.12;
      const offEnd = x < xMin || x > xMax;
      const offLane = Math.abs(it.pos[2] || 0) > zLimit;
      if (offEnd || offLane || Math.abs(dy) > 0.045) {
        const rel = it.given.slopeDistFromBottom != null ? `（题给距底端 ${it.given.slopeDistFromBottom}m）` : '';
        F.push({
          sev: it.given.position ? 'warn' : 'error', cat: '静态·斜面', item: it.name,
          msg: `「${it.name}」不在坡面上${rel}：按实际 x=${x.toFixed(2)} 预期 y≈${expectedY.toFixed(2)}，实际 y=${it.pos[1].toFixed(2)}${offEnd ? '，且 x 已超出坡面范围' : ''}${offLane ? '，且 z 超出坡宽' : ''}`,
          repair: 'onramp', id: it.id,
        });
      } else {
        const rel = it.given.slopeDistFromBottom != null ? `，距底端 ${it.given.slopeDistFromBottom}m` : '';
        F.push({ sev: 'ok', cat: '静态·斜面', item: it.name, msg: `「${it.name}」在坡面上（Δy=${dy.toFixed(3)}m${rel}）` });
      }
    }
  }
  // 3. 题给位置保真（通用布局、无专用布局时）：动体未落在题目要求的位置
  // RP-FIX（地上钉）：题给 y 低于静置高（模型把「从地面」写成球心 y=0）被钳位到贴面后
  // 不算失真——xz 一致且实际 y=静置高即视为落实（世界约定地面 y=0，贴面才是题意）。
  const restHeightOf = (it) => it.type === 'sphere' ? (it.params.radius ?? 0.15)
    : it.type === 'box' ? ((it.params.sy ?? 0.3) / 2)
      : it.type === 'cylinder' ? ((it.params.height ?? 0.3) / 2) : null;
  if (!LAYOUT_KINDS.includes(kind)) {
    for (const it of ctx.items) {
      if (!it.given.position || it.type === 'celestial') continue;
      const d = dist3(it.pos, it.given.position);
      if (d > 0.05) {
        const rh = restHeightOf(it);
        const surfaceClamped = rh != null
          && it.given.position[1] < rh - 0.01
          && Math.abs(it.pos[1] - (rh + 0.005)) < 0.02
          && Math.abs(it.pos[0] - it.given.position[0]) < 0.05
          && Math.abs(it.pos[2] - (it.given.position[2] ?? 0)) < 0.05;
        if (surfaceClamped) {
          F.push({ sev: 'ok', cat: '静态·题给位置', item: it.name, msg: `题给贴面位置已落实（钳位到静置高 y=${it.pos[1].toFixed(3)}）` });
        } else {
          F.push({
            sev: 'error', cat: '静态·题给位置', item: it.name,
            msg: `「${it.name}」未放在题目要求的位置：题给 [${it.given.position.map((v) => +v.toFixed(2)).join(', ')}]，实际 [${it.pos.map((v) => +v.toFixed(2)).join(', ')}]（偏 ${d.toFixed(2)}m）`,
            repair: 'restore', id: it.id,
          });
        }
      } else {
        F.push({ sev: 'ok', cat: '静态·题给位置', item: it.name, msg: `题给位置已落实（偏 ${d.toFixed(3)}m）` });
      }
    }
  }
  // 4. 连接初始状态：绳绷紧/弹簧大拉伸 = 首帧猛拉风险
  for (const at of ctx.attaches || []) {
    const d = dist3(at.aPos, at.bPos);
    if (at.type === 'rope' && at.length != null && d > at.length * 1.05 + 0.01) {   // 1.05=3% 标准松弛出生(AG-V2)+余量,不把正常松弛当绷紧
      F.push({
        sev: 'warn', cat: '静态·连接', item: `${at.aName}↔${at.bName}`,
        msg: `绳初始绷紧：两端距 ${d.toFixed(2)}m > 绳长 ${at.length.toFixed(2)}m，首帧会被猛拉`,
      });
    }
    if (at.type === 'spring' && at.restLength != null && at.restLength > 0.05) {
      const ratio = d / at.restLength;
      if (ratio > 3) {
        F.push({
          sev: 'warn', cat: '静态·连接', item: `${at.aName}↔${at.bName}`,
          msg: `弹簧初始拉伸 ${ratio.toFixed(1)} 倍静长（距 ${d.toFixed(2)}m / 静长 ${at.restLength.toFixed(2)}m），首帧弹力可能过猛`,
        });
      }
    }
  }
  // 4.5 题给数值保真：位置由上面的专项几何口径复核，这里对账质量/尺寸/摩擦/角度/速度。
  // 结构化 rows 随 findings 数组附带返回（数组下标/长度语义不变），workbench 用同一事实源渲染逐项表。
  const fidelityAudit = auditGivenFidelity(ctx);
  F.push(...fidelityAudit);
  F.fidelityRows = fidelityAudit.rows || [];
  F.rows = F.fidelityRows;
  // 5. 关节约束核对：hinge / rotation 场景必须真正建立转轴或滑槽，否则摆杆/滑块自由散落
  if (kind === 'hinge' || kind === 'rotation') {
    const isTurntableDrop = (ctx.entities || ctx.plan?.entities || []).some((e) => e.params?.turntableDrop === 'table');
    const isTorsionPendulum = (ctx.entities || []).some((e) => e.type === 'torsionSpring') || (ctx.plan?.attaches || []).some((a) => a.type === 'torsionSpring');
    const expectedType = kind === 'hinge' ? '铰链转轴' : (isTorsionPendulum ? '竖直扭摆轴承' : (isTurntableDrop ? '竖直轴承' : '径向滑槽'));
    if (ctx.jointCount != null && ctx.jointCount < 1) {
      F.push({
        sev: 'error', cat: '静态·关节', item: expectedType,
        msg: `${kind} 场景未成功建立${expectedType}约束（joints=0），摆杆/滑块将自由散落`,
      });
    } else if (ctx.jointCount >= 1) {
      F.push({ sev: 'ok', cat: '静态·关节', item: expectedType, msg: `${expectedType}约束已建立（${ctx.jointCount} 个）` });
    }
  }
  return F;
}

// ============ 运动探针判定：采样序列上找卡死/飞出/NaN/能量爆炸 ============
// probe = {
//   sceneFlags: { hasGround },
//   entities: [{ id, name, isDynamic, gravitating, locked, v0 }],
//   samples: [{ t, states: { [id]: { p:[x,y,z], v:[vx,vy,vz] } } }],
//   ke: [数字…],                       // 与 samples 同频的系统动能
// }

// R8：支撑连续性自查——用户实锤过的那类缺陷（滑块一开始贴在木板上，中途被推/
// 被弹簧拉回的往复过程里相对木板净漂移，最终真的滑出木板掉到地面，却因为
// "出生位合法+没摔出60m大界"两条静态/粗出界检查全部通过而被判定"自查全绿"）
// 需要一个专门维度：不是看出生位，是看 frictionPairRole 标记的搭档对在探针
// 全程是否一直保持"覆盖+贴合"的支撑关系，而不仅是 t0 那一瞬间。
// entities 需带 frictionPairRole/frictionPair（搭档名）/halfH（竖向半高）/
// xHalf（x 方向半宽）——见 workbench.js motionProbe 的 entities 构建。
export function auditSupportContinuity(probe) {
  const F = [];
  const { samples, entities } = probe;
  // O-004：支撑连续性没有样本时，不能“无 finding=通过”。运动审计会独立报无样本；
  // 这里避免重复刷屏，直接返回。
  if (!samples || !samples.length || !entities || !entities.length) return F;
  const byName = new Map(entities.map((e) => [e.name, e]));
  const overlap1d = (bc, bh, pc, ph) => Math.min(bc + bh, pc + ph) - Math.max(bc - bh, pc - ph);
  for (const block of entities) {
    if (block.frictionPairRole !== 'block' || !block.frictionPair) continue;
    const plank = byName.get(block.frictionPair);
    const bz = block.zHalf ?? block.xHalf, pz = plank?.zHalf ?? plank?.xHalf;
    if (!plank || block.halfH == null || block.xHalf == null || plank.halfH == null || plank.xHalf == null || bz == null || pz == null) continue;
    const track = (t) => (t.states[block.id] && t.states[plank.id])
      ? { b: t.states[block.id].p, p: t.states[plank.id].p } : null;
    const rows = [];
    for (const s of samples) {
      const cur = track(s);
      if (!cur) continue;
      const ox = overlap1d(cur.b[0], block.xHalf, cur.p[0], plank.xHalf);
      const oz = overlap1d(cur.b[2], bz, cur.p[2], pz);
      const gap = (cur.b[1] - block.halfH) - (cur.p[1] + plank.halfH);
      rows.push({ t: s.t ?? 0, ox, oz, gap });
    }
    if (!rows.length) continue;
    const r0 = rows[0];
    // 出生位本就不是“贴在搭档上”（比如块本来贴地面）则不属于本审计对象。
    if (r0.ox <= 0 || r0.oz <= 0 || Math.abs(r0.gap) > 0.03) continue;
    let minX = r0.ox, minZ = r0.oz, worstT = r0.t, minRatio = 1;
    let maxPos = 0, maxNeg = 0, posRun = 0, negRun = 0, maxPosRun = 0, maxNegRun = 0;
    for (const r of rows) {
      if (r.ox < minX) { minX = r.ox; worstT = r.t; }
      if (r.oz < minZ) { minZ = r.oz; worstT = r.t; }
      minRatio = Math.min(minRatio, r.ox / (2 * block.xHalf), r.oz / (2 * bz));
      if (r.ox > 0 && r.oz > 0) {
        if (r.gap > 0) { posRun++; maxPosRun = Math.max(maxPosRun, posRun); negRun = 0; }
        else if (r.gap < 0) { negRun++; maxNegRun = Math.max(maxNegRun, negRun); posRun = 0; }
        else { posRun = 0; negRun = 0; }
        maxPos = Math.max(maxPos, r.gap);
        maxNeg = Math.max(maxNeg, -r.gap);
      }
    }
    if (block.expectExit && minZ > 0 && minX <= 0) {
      F.push({ sev: 'ok', cat: '运动·支撑', item: block.name, msg: '滑块已沿板长方向离开木板' });
    } else if (minX <= 0 || minZ <= 0) {
      const dir = minX <= 0 && minZ <= 0 ? 'x/z 双向' : (minX <= 0 ? 'x 方向' : 'z 方向');
      F.push({
        sev: 'error', cat: '运动·支撑', item: `${block.name}→${plank.name}`,
        msg: `「${block.name}」原本贴靠在「${plank.name}」上，但 t=${worstT.toFixed(2)}s 起两者在${dir}已不再重叠（minX=${minX.toFixed(3)}m, minZ=${minZ.toFixed(3)}m）——块已滑出搭档支撑范围，不是“出生位合法”就等于“全程稳当”`,
      });
    } else if (minRatio < 0.25) {
      F.push({
        sev: 'warn', cat: '运动·支撑', item: `${block.name}→${plank.name}`,
        msg: `「${block.name}」与「${plank.name}」的最小水平支撑余量仅剩 ${(minRatio * 100).toFixed(0)}%（x=${minX.toFixed(3)}m, z=${minZ.toFixed(3)}m）——余量偏紧，建议加大初始间距或给搭档补刹车摩擦`,
      });
    }
    // 水平仍重叠时，竖向关系也要连续：持续悬空=支撑脱开；持续深负间隙=穿透/夹入。
    if (maxPos > 0.05 && maxPosRun >= 2) {
      F.push({
        sev: 'error', cat: '运动·支撑', item: `${block.name}→${plank.name}`,
        msg: `「${block.name}」相对「${plank.name}」持续悬空（最大竖向间隙 ${maxPos.toFixed(3)}m）——支撑已脱开，出生贴合不能计全程通过`,
      });
    } else if (maxPos > 0.025 && maxPosRun >= 2) {
      F.push({
        sev: 'warn', cat: '运动·支撑', item: `${block.name}→${plank.name}`,
        msg: `「${block.name}」与「${plank.name}」出现持续竖向间隙（最大 ${maxPos.toFixed(3)}m）——支撑贴合质量可疑`,
      });
    }
    if (maxNeg > 0.06 && maxNegRun >= 2) {
      F.push({
        sev: 'error', cat: '运动·支撑', item: `${block.name}→${plank.name}`,
        msg: `「${block.name}」持续压入「${plank.name}」（最大穿透 ${maxNeg.toFixed(3)}m）——不是正常支撑接触，而是穿插/夹入`,
      });
    } else if (maxNeg > 0.035 && maxNegRun >= 2) {
      F.push({
        sev: 'warn', cat: '运动·支撑', item: `${block.name}→${plank.name}`,
        msg: `「${block.name}」与「${plank.name}」发生持续穿透（最大 ${maxNeg.toFixed(3)}m）——接触求解质量可疑`,
      });
    }
  }
  return F;
}

export function auditMotion(probe) {
  const F = [];
  const { samples, ke, entities, sceneFlags } = probe;
  // O-004：无样本不是“无可对账/通过”，必须亮 warn 阻断假绿计数。
  if (!(entities || []).length || !samples.length) {
    F.push({
      sev: entities?.some(e => e.requiredMotion) ? 'error' : 'warn', cat: '运动·采样', item: '运动探针',
      msg: `运动探针没有有效样本（实体 ${(entities || []).length}、样本 ${samples.length}），运动/支撑/渲染物理均不得按通过计数——请检查探针是否启动`,
    });
    return F;
  }
  const hasGround = !!(sceneFlags && sceneFlags.hasGround);
  for (const it of entities) {
    const track = samples.map((s) => s.states[it.id] ? { ...s.states[it.id], t: s.t ?? 0 } : null).filter(Boolean);
    if (!track.length) {
      if (it.requiredMotion) F.push({sev:'error', cat:'运动·采样', item:it.name, msg:'题目要求运动，未取得主体轨迹'});
      continue;
    }
    // NaN / 无穷：任何非有限值都是求解器或约束崩坏
    if (track.some((st) => !st.p.every(Number.isFinite) || !st.v.every(Number.isFinite))) {
      F.push({ sev: 'error', cat: '运动·数值', item: it.name, msg: `「${it.name}」出现 NaN/Inf（求解器或约束崩坏）` });
      continue;
    }
    // 飞出场景：扫描全采样而非只看末帧——中途出界后再被约束拉回也不能算通过。
    // 侧向/上冲任何时候都算；竖直下坠只在有地面时算（无地面场景自由落体是合法教学演示）。
    const last = track[track.length - 1];
    let worst = null;
    for (const st of track) {
      const lateral = Math.max(Math.abs(st.p[0]) / (it.boundsX || 40), Math.abs(st.p[2]) / 40, st.p[1] / (it.boundsY || 60));
      const falling = hasGround && st.p[1] < -25 ? Math.abs(st.p[1]) / 25 : 0;
      const score = Math.max(lateral > 1 ? lateral : 0, falling);
      if (score > 0 && (!worst || score > worst.score)) worst = { st, score };
    }
    if (worst) {
      F.push({
        sev: 'error', cat: '运动·出界', item: it.name, id: it.id,
        msg: `「${it.name}」飞出场景：t=${(worst.st.t ?? 0).toFixed(2)}s 位置 [${worst.st.p.map((v) => +v.toFixed(1)).join(', ')}]，末位置 [${last.p.map((v) => +v.toFixed(1)).join(', ')}]${hasGround ? '' : '（本场景无地面，竖直下坠为合法演化则可忽略）'}`,
      });
      continue;
    }
    // 卡死：预期运动的体全程没动。定轴刚体（带质量滑轮、转盘、铰链件）质心本来不动，
    // 真实运动证据是角速度/角位移；只按质心平动判会把合法 revolute 实验误报成卡死。
    const p0 = track[0].p;
    const disp = dist3(p0, last.p);
    const maxV = Math.max(...track.map((st) => Math.hypot(st.v[0], st.v[1], st.v[2])));
    const maxW = Math.max(...track.map((st) => Array.isArray(st.w) ? Math.hypot(st.w[0], st.w[1], st.w[2]) : 0));
    const rotating = maxW >= 0.02;
    if (it.isDynamic && !it.locked && disp < 0.002 && maxV < 0.01 && !rotating) {
      const mustMove = it.requiredMotion || Math.abs(it.v0 || 0) > 1e-9 || Math.abs(it.w0 || 0) > 1e-9;
      F.push({
        sev: mustMove ? 'error' : 'warn', cat: '运动·卡滞', item: it.name,
        msg: mustMove
          ? `「${it.name}」按题意应运动却全程未动（位移 ${disp.toFixed(4)}m，最大角速度 ${maxW.toFixed(4)}rad/s）——大概率被卡死/嵌住`
          : `「${it.name}」全程未运动（若该体本应静止可忽略）`,
      });
    }
  }
  // 能量爆炸：动能相邻采样突跳（0.1s 内跳升 >3J 且 >20 倍）= 深嵌入被求解器弹出/发散的典型信号。
  // 不用「相对初值 40 倍」口径——从静止加速的系统（光滑斜面等）KE 合法增长几十倍，会整片误报。
  if (ke && ke.length > 12) {
    for (let i = 1; i < ke.length; i++) {
      if (ke[i] - ke[i - 1] > 3 && ke[i] > 0.05 && ke[i] > 20 * Math.max(ke[i - 1], 1e-6)) {
        F.push({
          sev: 'warn', cat: '运动·能量', item: '系统',
          msg: `系统动能突增（${ke[i - 1].toFixed(2)}J → ${ke[i].toFixed(1)}J，0.1s 内）——多为深嵌入被弹出或参数发散`,
        });
        break;
      }
    }
  }
  return F;
}

export function summarize(findings) {
  const s = { ok: 0, warn: 0, error: 0 };
  for (const f of findings) s[f.sev]++;
  return s;
}

// AG-V3：自查发现 → 模型修订简报（纯函数）。error 全量携带、warn 截前 maxWarn 条——
// 修订提示词里 error 是必须消除的靶子，warn 是参考；全量塞会稀释重点还烧 token。
export function patchBrief(findings, maxWarn = 6) {
  const errs = findings.filter((f) => f.sev === 'error' && !f.skipPatch);
  const warns = findings.filter((f) => f.sev === 'warn').slice(0, maxWarn);
  return [...errs, ...warns].map((f) =>
    `[${f.sev === 'error' ? '错误' : '提醒'}] ${f.cat}·${f.item}: ${f.msg}`
  );
}

// ============ 渲染-物理一致性审计（RP-AUDIT）：不用看图，用数算 ============
// 用户需求原话：「它既然能在前端显示出来，那么你肯定能够通过代码的计算，判断出它
// 在前端实际的表现，以及后端引擎计算出来的表现的一些差异」。
// 事实由 runtime.renderAuditFacts() 产（渲染树/物理体直读），这里纯判定。
// 偏差性质结论（z-devprobe 实测）：引擎固定步长完全确定性（同场景三次重跑轨迹哈希
// 全同），一切偏差都是系统性（结构性代码缺陷），不是随机噪声——所以每条都能按根因修。
//
// facts 形状：
//   t0     = renderAuditFacts()（探针首步前/编辑态：出生跳变 + 编辑态链接摆放）
//   frames = [renderAuditFacts()…]（探针途中定期采样：渲染漂移 + 端点间隙 + 幽灵碰撞）
export function auditRenderPhysics({ t0, frames = [] }, opt = {}) {
  const F = [];
  const spawnTol = opt.spawnTol ?? 0.012;    // 出生位 vs 文档位（扣除合法上抛后）>1.2cm = 跳变
  const meshTol = opt.meshTol ?? 0.002;      // 网格 vs 体 >2mm = 渲染漂移
  const linkTol = opt.linkTol ?? 0.006;      // 链接端点 vs 被连体表面 >6mm = 悬空/深埋
  const ghostTol = opt.ghostTol ?? 0.01;     // dyn 碰撞事件时视觉间隙 >1cm = 幽灵碰撞

  // R1 出生跳变：运行第一瞬间物体从编辑态位置瞬移（含未豁免的 spawnDrop/嵌入弹射）
  if (t0) {
    const jumped = [];
    for (const b of t0.bodies || []) {
      if (b.docDelta == null) continue;
      const excess = Math.abs(b.docDelta - (b.spawnLift || 0));
      if (excess > spawnTol) jumped.push({ name: b.name, d: b.docDelta, lift: b.spawnLift || 0 });
    }
    if (jumped.length) {
      F.push({
        sev: 'error', cat: '渲染·出生', item: jumped.map((j) => j.name).join('、'), ids: [],
        msg: `${jumped.map((j) => `「${j.name}」`).join('')}运行瞬间从编辑态位置跳变（最大偏 ${Math.max(...jumped.map((j) => j.d)).toFixed(3)}m）——画面第一步就与编辑态不一致`,
        repair: 'restore', skipPatch: true,
      });
    } else {
      F.push({ sev: 'ok', cat: '渲染·出生', item: '出生位姿', msg: '运行动画首帧与编辑态一致（无出生跳变）' });
    }
  }

  // R2 渲染漂移：网格必须逐步贴着物理体（>2mm 即渲染与物理分叉）
  let worstMesh = null;
  for (const fr of frames) {
    for (const b of fr.bodies || []) {
      if (b.delta == null) continue;
      if (!worstMesh || b.delta > worstMesh.delta) worstMesh = { name: b.name, delta: b.delta, t: fr.t };
    }
  }
  if (worstMesh && worstMesh.delta > meshTol) {
    F.push({
      sev: 'error', cat: '渲染·漂移', item: worstMesh.name, skipPatch: true,
      msg: `「${worstMesh.name}」网格与物理体位置分叉 ${worstMesh.delta.toFixed(4)}m（t=${worstMesh.t.toFixed(2)}s）——画面里它不在引擎算出的位置`,
    });
  } else if (worstMesh) {
    F.push({ sev: 'ok', cat: '渲染·漂移', item: '网格跟随', msg: `全程网格贴合物理体（最大偏差 ${(worstMesh.delta * 1000).toFixed(1)}mm）` });
  }

  // R3/R4 链接件：弹簧/绳端点必须贴在被连体表面（悬空=「凭空一段空气」，深埋=穿模）
  let worstLink = null, invisible = [], trailingLinks = [], detachedCount=0;
  const allFrames = t0 ? [t0, ...frames] : frames;
  for (const fr of allFrames) {
    for (const l of fr.links || []) {
      if(l.expectedSeparated){
        detachedCount++;
        if(l.visible!==false&&!trailingLinks.includes(l.name))trailingLinks.push(l.name);
        continue;
      }
      if (l.visible === false) { if (!invisible.includes(l.name)) invisible.push(l.name); continue; }
      const g = Math.max(l.gapA ?? 0, l.gapB ?? 0);
      if (worstLink == null || g > worstLink.g) worstLink = { name: l.name, type: l.type, g, side: (l.gapA ?? 0) >= (l.gapB ?? 0) ? l.aName : l.bName, t: fr.t };
    }
  }
  if (invisible.length) {
    F.push({
      sev: 'error', cat: '渲染·连接件', item: invisible.join('、'), skipPatch: true,
      msg: `${invisible.map((n) => `「${n}」`).join('')}不可见——绳/弹簧在画面里消失`,
    });
  }
  if(trailingLinks.length)F.push({sev:'error',cat:'渲染·连接件',item:trailingLinks.join('、'),skipPatch:true,
    msg:'单向压簧已从小车分开，画面却还显示一根拖曳两车的连接。'});
  if (worstLink && worstLink.g > linkTol) {
    F.push({
      sev: 'error', cat: '渲染·连接件', item: worstLink.name, skipPatch: true,
      msg: `「${worstLink.name}」端点没贴上「${worstLink.side}」（最大间隙 ${(worstLink.g * 100).toFixed(1)}cm，t=${worstLink.t.toFixed(2)}s）——画面里${worstLink.type === 'rope' ? '绳' : '弹簧'}与物体之间有空隙或穿模`,
    });
  } else if (worstLink) {
    F.push({ sev: 'ok', cat: '渲染·连接件', item: '端点贴合', msg: detachedCount?`接触时端点贴住车体，离簧后未残留连接（接触最大偏差 ${((worstLink.g || 0) * 1000).toFixed(1)}mm）`:`弹簧/绳端点全程贴住被连体表面（最大偏差 ${((worstLink.g || 0) * 1000).toFixed(1)}mm）` });
  }

  // R5 幽灵碰撞：两动态体碰撞事件发生时，画面上两物体表面必须有接触。
  // 余量=推测接触（speculative contact）物理前移量 rel·h + 常规容差——Rapier 会在
  // 接触面前最多一步位移处提前触发事件，这是引擎语义不是渲染漂移，放行。
  // 骑行/连续接触对（转台滑块等）的接触反复启停是求解器抖动，同一对 1s 内的重复
  // 接触事件不做幽灵判定（首次接触才是真正的「撞上没」时刻）。
  let ghost = null, nEv = 0;
  const h = (frames[0] && frames[0].h) || (t0 && t0.h) || 1 / 120;
  const evAll = [];
  for (const fr of frames) for (const ev of fr.events || []) { nEv++; evAll.push(ev); }
  evAll.sort((x, y) => x.t - y.t);
  const lastT = new Map();
  for (const ev of evAll) {
    const key = [ev.a, ev.b].sort().join('§');
    const prev = lastT.get(key);
    lastT.set(key, ev.t);
    if (prev != null && ev.t - prev < 1.0) continue;   // 骑行重启：非首次接触，跳过幽灵判定
    const excess = ev.visualGap - (ev.rel || 0) * h - ghostTol;
    if (ghost == null || excess > ghost.excess) ghost = { ...ev, excess };
  }
  if (ghost && ghost.excess > 0) {
    F.push({
      sev: 'error', cat: '渲染·碰撞', item: `${ghost.a}↔${ghost.b}`, skipPatch: true,
      msg: `「${ghost.a}」与「${ghost.b}」碰撞事件触发时画面上还隔着 ${(ghost.visualGap * 100).toFixed(1)}cm（t=${ghost.t.toFixed(2)}s，已扣除一步推测接触余量）——看得见的没撞上却弹开了`,
    });
  } else if (nEv) {
    F.push({ sev: 'ok', cat: '渲染·碰撞', item: '碰撞可见性', msg: `${nEv} 次物体间碰撞全部发生在画面上看得见的接触（最大视觉间隙 ${nEv && ghost ? (ghost.visualGap * 1000).toFixed(1) : 0}mm）` });
  }

  // R6 物理重叠（R8-V 用户点单「两个物体重叠在一起了，及时给反馈」）：世界交询
  // world.intersectionPair 直判两碰撞体相交——渲染 AABB 包络盒对非凸体（斜面楔/碗/
  // 传送带贴面）实测误报一片，物理相交才是「真穿模」。facts 侧已豁免 attach 对
  // （锚销贴表面）/joint 对（滑槽嵌套是设计语义）/容器类/noCollide/deco/fixed-fixed。
  // 布局类问题模型可修（挪位置），不 skipPatch——修复循环拿得到这条反馈。
  const ovPairs = [];
  for (const fr of allFrames) {
    for (const ov of fr.overlaps || []) {
      const key = [ov.a, ov.b].sort().join('↔');
      if (!ovPairs.some((x) => x.key === key)) ovPairs.push({ key, ...ov });
    }
  }
  if (ovPairs.length) {
    F.push({
      sev: 'error', cat: '渲染·重叠', item: ovPairs.map((o) => `${o.a}↔${o.b}`).join('、'),
      msg: `${ovPairs.map((o) => `「${o.a}」与「${o.b}」`).join('')}物理体互相穿插——物体重叠穿模，布局与题意不符（挪开重叠物体）`,
    });
  } else if (allFrames.length && allFrames.some((fr) => fr.overlaps)) {
    F.push({ sev: 'ok', cat: '渲染·重叠', item: '重叠检查', msg: '无物体重叠穿模（物理交询全负）' });
  }

  // R7 解析约束·轨道贴合与 3D 错位非自交（R9 补齐 buildCollider:null 盲区）
  const trackTol = opt.trackTol ?? 0.006;    // 球渲染表面与凹槽内底偏差 >6mm = 悬空或穿槽
  let trackSeen = false;
  let worstTrackPen = 0, worstTrackGap = 0, worstTrackLat = 0, minTrackClear = Infinity;
  let worstTrackName = '', worstTrackT = 0;
  const detachedTracks = new Set(), escapedTracks = new Set();
  for (const fr of allFrames) {
    for (const tr of (fr.tracks || [])) {
      trackSeen = true;
      if (tr.wallClear3D != null && tr.wallClear3D < minTrackClear) minTrackClear = tr.wallClear3D;
      if (tr.detached) detachedTracks.add(tr.name || '轨道小球');
      if (tr.escaped) escapedTracks.add(tr.name || '轨道小球');
      if (tr.escaped) continue;
      const pen = tr.gap < 0 ? -tr.gap : 0;
      const flt = (tr.supported && tr.gap > 0) ? tr.gap : 0;
      const lat = tr.supported ? Math.abs(tr.db || 0) : 0;
      if (pen > worstTrackPen) { worstTrackPen = pen; worstTrackName = tr.name; worstTrackT = fr.t || 0; }
      if (flt > worstTrackGap) { worstTrackGap = flt; worstTrackName = tr.name; worstTrackT = fr.t || 0; }
      if (lat > worstTrackLat) { worstTrackLat = lat; worstTrackName = tr.name; worstTrackT = fr.t || 0; }
    }
  }
  if (trackSeen) {
    // O-004：in-contact→free 转换此前完全没有 finding，随后 escaped=true 还会伪装成
    // “正常离开轨道”。脱轨是物理事件，至少 warn；真正越过轨道末端离开仍属正常。
    if (detachedTracks.size) {
      F.push({
        sev: 'warn', cat: '渲染·轨道', item: [...detachedTracks].join('、'), skipPatch: true,
        msg: `${[...detachedTracks].map((n) => `「${n}」`).join('')}在运行中出现 supported→free 脱轨转换（能量/速度不足或凹槽约束断开）——不得按全程贴合计通过`,
      });
    }
    if (Number.isFinite(minTrackClear) && minTrackClear < 0.01) {
      F.push({
        sev: 'error', cat: '渲染·轨道', item: '3D 轨道拓扑', skipPatch: true,
        msg: `轨道非相邻段 3D 净空仅 ${(minTrackClear * 100).toFixed(1)}cm（<1cm）——环轨自相交阻断通道`,
      });
    } else if (worstTrackPen > trackTol || worstTrackGap > trackTol || worstTrackLat > 0.025) {
      const worst = Math.max(worstTrackPen, worstTrackGap, worstTrackLat);
      F.push({
        sev: 'error', cat: '渲染·轨道', item: worstTrackName || '轨道小球', skipPatch: true,
        msg: `「${worstTrackName || '轨道小球'}」渲染表面与凹槽内底脱节（穿透 ${(worstTrackPen * 1000).toFixed(1)}mm / 悬空 ${(worstTrackGap * 1000).toFixed(1)}mm / 横偏 ${(worstTrackLat * 1000).toFixed(1)}mm，t=${worstTrackT.toFixed(2)}s，最大 ${(worst * 1000).toFixed(1)}mm）`,
      });
    } else if (!detachedTracks.size) {
      const maxErrMm = Math.max(worstTrackPen, worstTrackGap) * 1000;
      F.push({
        sev: 'ok', cat: '渲染·轨道', item: '凹槽贴合',
        msg: `球面全程紧贴单真源 U 型凹槽内底（最大偏差 ${maxErrMm.toFixed(2)}mm，3D 错位净空 ${(Number.isFinite(minTrackClear) ? minTrackClear * 100 : 0).toFixed(1)}cm）${escapedTracks.size ? '；越过末端后的正常离开不计脱轨' : ''}`,
      });
    }
  }

  // R8 解析约束·弹簧并紧保护与形变可读性
  let springSeen = false;
  const spStats = new Map();
  for (const fr of allFrames) {
    for (const sp of (fr.springs || [])) {
      springSeen = true;
      let st = spStats.get(sp.name);
      if (!st) {
        st = { name: sp.name, restLength: sp.restLength, minSpan: Infinity, maxCompRatio: 0, maxExtRatio: 0, collapsed: false };
        spStats.set(sp.name, st);
      }
      if (sp.span < st.minSpan) st.minSpan = sp.span;
      if (sp.strain < 0) st.maxCompRatio = Math.max(st.maxCompRatio, -sp.strain);
      if (sp.strain > 0) st.maxExtRatio = Math.max(st.maxExtRatio, sp.strain);
      if (sp.collapsed) st.collapsed = true;
    }
  }
  if (springSeen) {
    const collapsed = [...spStats.values()].filter((s) => s.collapsed);
    const stiffLong = [...spStats.values()].filter((s) => !s.collapsed && s.restLength > 2.2 && s.maxCompRatio > 0.01 && s.maxCompRatio < 0.18);
    if (collapsed.length) {
      F.push({
        sev: 'error', cat: '渲染·弹簧', item: collapsed.map((s) => s.name).join('、'), skipPatch: true,
        msg: `「${collapsed[0].name}」过度塌缩或穿墙反转（最小跨度 ${collapsed[0].minSpan.toFixed(3)}m）`,
      });
    } else if (stiffLong.length) {
      F.push({
        sev: 'warn', cat: '渲染·弹簧', item: stiffLong[0].name,
        msg: `「${stiffLong[0].name}」过长偏硬（原长 ${stiffLong[0].restLength.toFixed(2)}m，最大压缩仅 ${(stiffLong[0].maxCompRatio * 100).toFixed(1)}%），视觉压缩行程偏弱`,
      });
    } else {
      const peak = Math.max(...[...spStats.values()].map((s) => Math.max(s.maxCompRatio, s.maxExtRatio)));
      F.push({
        sev: 'ok', cat: '渲染·弹簧', item: '弹簧形态',
        msg: `弹簧全程无塌缩反转（最大形变 ${(peak * 100).toFixed(1)}%）`,
      });
    }
  }

  // R9 解析约束·滑轮切线与绳长守恒
  let pulleySeen = false, worstTan = 0, worstRope = 0, worstPulley = '';
  for (const fr of allFrames) {
    for (const pl of (fr.pulleys || [])) {
      pulleySeen = true;
      if (pl.tangentErr > worstTan) { worstTan = pl.tangentErr; worstPulley = pl.name; }
      if (pl.ropeErr > worstRope) { worstRope = pl.ropeErr; worstPulley = pl.name; }
    }
  }
  if (pulleySeen) {
    if (worstTan > 0.015 || worstRope > 0.02) {
      F.push({
        sev: 'error', cat: '渲染·滑轮', item: worstPulley || '滑轮', skipPatch: true,
        msg: `滑轮「${worstPulley}」跨绳或切线脱节（切线偏 ${(worstTan * 1000).toFixed(1)}mm / 绳长漂移 ${(worstRope * 1000).toFixed(1)}mm）`,
      });
    } else {
      F.push({
        sev: 'ok', cat: '渲染·滑轮', item: '滑轮切线',
        msg: `滑轮双绳切线与总绳长全程贴合（偏差 ${(Math.max(worstTan, worstRope) * 1000).toFixed(1)}mm）`,
      });
    }
  }
  return F;
}

// ============ 视觉自检（R7-B1）：p49 四类探针移植进应用本体 ============
// 三轮用户实锤（球穿轮飞出画框/绳不可见/滑轮躺平）全发生在「用户看得见」的层，
// 物理/断言层全绿证明不了用户看到的东西对。采样在 workbench（相机投影/渲染像素
// 统计/网格清点是页内事），判定在这里——纯函数可单测。阈值与 p49-visual-audit 同源：
// NDC 裕度 1.35 / 灰度 mean>4 且亮像素≥50@320×180。

// V1 出画：动态体 NDC 轨迹越限。skipIds=已被「运动·出界」定罪的体——世界级飞出的
// 场景谈取景没有意义，同一问题不重复定罪（p37 C 计数依赖这条去重）。
export function auditVisualNdc({ tracks, skipIds = [], limit = 1.35 }) {
  const bad = [];
  for (const tr of tracks) {
    if (!tr.pts || !tr.pts.length || skipIds.includes(tr.id)) continue;
    let worst = null;
    for (const p of tr.pts) {
      // 只有来自真实网格轮廓的轨迹带深度；相机后/近裁面内同样不是可见画面。
      const badDepth = p.length > 2 && (!Number.isFinite(p[2]) || Math.abs(p[2]) > 1);
      const m = badDepth ? Infinity : Math.max(Math.abs(p[0]), Math.abs(p[1]));
      if (m > limit && (!worst || m > worst.m)) worst = { m };
    }
    if (worst) bad.push({ id: tr.id, name: tr.name, m: worst.m });
  }
  if (bad.length) {
    return [{
      sev: 'error', cat: '视觉·出画', item: bad.map((b) => b.name).join('、'), ids: bad.map((b) => b.id),
      msg: `${bad.map((b) => `「${b.name}」`).join('')}运行中离开取景框（${bad.some(b => b.m === Infinity) ? '网格超出相机深度范围' : 'NDC 最远 ' + Math.max(...bad.map(b => b.m)).toFixed(2) + '，阈值 ' + limit}）——关键过程观众看不到`,
      repair: 'reframe',
    }];
  }
  return [{ sev: 'ok', cat: '视觉·出画', item: '取景', msg: '动态体全程在取景框内' }];
}

// V2 可视化覆盖：实体必有可见网格；滑轮绳对必有跨绳可视化（R6-036 实锤类）。
// skipPatch：网格缺失是渲染层问题，回喂模型修订救不了（白烧一轮 key）。
export function auditVisualCoverage({ bodies, ropeSegs = 0, hasPulleyPair = false }) {
  const F = [];
  const noMesh = bodies.filter((b) => !b.hasMesh);
  if (noMesh.length) {
    F.push({
      sev: 'error', cat: '视觉·网格', item: '实体网格', ids: noMesh.map((b) => b.id),
      msg: `${noMesh.map((b) => `「${b.name}」`).join('')}没有可见网格——画面里完全看不到`, skipPatch: true,
    });
  }
  if (hasPulleyPair && ropeSegs < 1) {
    F.push({
      sev: 'error', cat: '视觉·绳', item: '滑轮跨绳', skipPatch: true,
      msg: '滑轮场景没有跨绳可视化（孤轮+双球视觉悬浮，R6-036 实锤类）',
    });
  }
  if (!F.length) {
    F.push({
      sev: 'ok', cat: '视觉·覆盖', item: '可视化',
      msg: `全部 ${bodies.length} 个实体有可见网格${hasPulleyPair ? `，跨绳 ${ropeSegs} 段` : ''}`,
    });
  }
  return F;
}

// V3 画面非退化：建场定格帧 t0（修理入口）与探针末帧 tEnd（只提醒——末帧退化多与
// 出画/出界同源，重取景救不了离场）。stats={mean, bright}。
// 实测校准（atwood 场景）：环境球柔光条在任何距离贡献 ~81 亮像素——mean/bright 阈值
// 只能抓「渲染全黑」，抓不到「相机过远主体芝麻」。主体芝麻由 V3b 份额探针负责。
export function auditVisualFrame({ t0, tEnd = null }) {
  const F = [];
  const degenerate = (s) => !s || s.mean <= 4 || s.bright < 50;
  if (degenerate(t0)) {
    F.push({
      sev: 'error', cat: '视觉·画面', item: '建场定格帧',
      msg: `画面退化（灰度 mean=${t0 ? t0.mean : '—'} 亮像素=${t0 ? t0.bright : '—'}，阈值 4/50）——主体可能小成芝麻或全黑`,
      repair: 'tightframe',
    });
  } else {
    F.push({ sev: 'ok', cat: '视觉·画面', item: '建场定格帧', msg: `画面可读（mean=${t0.mean}，亮像素 ${t0.bright}）` });
  }
  if (tEnd && degenerate(tEnd) && !degenerate(t0)) {
    F.push({ sev: 'warn', cat: '视觉·画面', item: '探针末帧', msg: '运行末帧画面退化（动态体可能已离场）——见出画/出界条目' });
  }
  return F;
}

// V3b 主体份额（⑨类主判据）：动态轨迹 NDC 外接框对角线 / 全画布 NDC 对角线（2√2）。
// 被无关大物（超大地板/大道具）挤压、或相机拉到百米外，主体份额趋零；而宽抛体这类
// 「轨迹本身撑满画面」的合法宽取景份额天然大——不误伤。实测：atwood 正常 22%、
// 宽抛体 47%、故障态（260m 远/40m 巨道具）≤3%。
export function auditVisualSubject({ tracks, minRatio = 0.08 }) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, any = false;
  for (const tr of tracks) {
    for (const p of (tr.pts || [])) {
      if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      any = true;
    }
  }
  if (!any) return [{ sev: 'ok', cat: '视觉·主体', item: '主体可读性', msg: '无动态轨迹（静态场景不查主体份额）' }];
  const ratio = Math.hypot(maxX - minX, maxY - minY) / (2 * Math.SQRT2);
  if (ratio < minRatio) {
    return [{
      sev: 'error', cat: '视觉·主体', item: '主体可读性', repair: 'tightframe', skipPatch: true,
      msg: `动态主体仅占画面 ${(ratio * 100).toFixed(1)}%（阈值 ${minRatio * 100}%）——取景被无关大物挤压或相机过远，主体小成芝麻`,
    }];
  }
  return [{ sev: 'ok', cat: '视觉·主体', item: '主体可读性', msg: `主体画面份额 ${(ratio * 100).toFixed(0)}%` }];
}

// V4 物理粗对账（观察量 vs 理论量级）：解释器不支持的题型兜底，30% 量级口径。
// 拟合：跳过前 skipT 秒（求解器安定/绳松弛绷紧段），速度序列线性回归斜率=加速度。
export function fitAccel(samples, id, axis = 1, skipT = 0.2) {
  let n = 0, st = 0, sv = 0, stt = 0, stv = 0;
  for (const s of samples) {
    const e = s.states[id];
    if (!e || s.t < skipT) continue;
    const v = e.v[axis];
    st += s.t; sv += v; stt += s.t * s.t; stv += s.t * v; n++;
  }
  if (n < 4) return null;
  const d = n * stt - st * st;
  if (Math.abs(d) < 1e-9) return null;
  return (n * stv - st * sv) / d;
}

// docInfo = { g, topology: 'atwoodLike'|'freefallLike'|null, masses: { [id]: m }, pairIds: [idA, idB] }
export function auditPhysicsCoarse({ samples, docInfo }) {
  const topo = docInfo && docInfo.topology;
  if (!topo) return null;
  const g = Math.abs(docInfo.g || 9.81);
  if(topo==='linearDrag'){
    const id=docInfo.pairIds[0],{b,m,v0,damping}=docInfo.drag, h=1/120;
    const rows=samples.filter(s=>s.states[id]?.v?.every(Number.isFinite)&&s.t>=0);
    const label={cat:'理论对照',item:'线性阻力'};
    if(rows.length<5||rows.at(-1).t-rows[0].t<.3)
      return {...label,sev:'warn',msg:'阻力运动采样不足，尚未核对。'};
    const terminal=m*g/b, scale=Math.max(1,g,terminal,Math.abs(v0));
    const error=Math.max(...rows.map(x=>{
      // Compare real velocity with the physical solution, allowing for a
      // bounded first-order discretization, not a claim about Rapier's exact substeps.
      const lambda=b/m, n=Math.round(x.t/h);
      const implicit=terminal+(v0-terminal)*Math.pow(1+h*lambda,-n);
      const explicit=terminal+(v0-terminal)*Math.pow(1-h*lambda,n);
      const v=x.states[id].v, downward=-v[1];
      const mismatch=Math.max(0,Math.min(implicit,explicit)-downward,downward-Math.max(implicit,explicit));
      return Math.hypot(v[0],v[2],mismatch);
    }));
    if(!Number.isFinite(error)||Math.abs(damping-b/m)>1e-9||error>2e-4*scale)
      return {...label,sev:'error',msg:'真实速度不符合当前 m、g、b 对应的线性阻力，不能判为已验证。'};
    const latest=rows.at(-1),v=-latest.states[id].v[1];
    return {...label,sev:'ok',msg:`实测向下速度 ${v.toFixed(3)} m/s 与线性阻力步进一致；理论终速 mg/b = ${terminal.toFixed(3)} m/s（渐近，不是有限时刻强制卡速）。`};
  }
  if (topo === 'atwoodLike') {
    const [ia, ib] = docInfo.pairIds || [];
    const m1 = docInfo.masses[ia], m2 = docInfo.masses[ib];
    if (m1 == null || m2 == null) return null;
    const aExp = Math.abs((m1 - m2) * g / (m1 + m2));
    if (aExp < 0.05) return { sev: 'ok', cat: '物理·粗对账', item: '连接体', msg: `两侧质量接近平衡（理论 a≈0），无可对账的量级` };
    const fa = fitAccel(samples, ia), fb = fitAccel(samples, ib);
    if (fa == null || fb == null) return null;
    // 两侧同绳同加速度：取量级均值对账（方向一升一降）
    const aObs = (Math.abs(fa) + Math.abs(fb)) / 2;
    const dev = Math.abs(aObs - aExp) / aExp;
    if (dev > 0.3) {
      return {
        sev: 'error', cat: '物理·粗对账', item: '连接体',
        msg: `实测加速度 ${aObs.toFixed(2)} m/s² 与理论 (m₁−m₂)g/(m₁+m₂)=${aExp.toFixed(2)} m/s² 偏差 ${(dev * 100).toFixed(0)}%（>30%）——建场参数可能与题意有出入`,
      };
    }
    return { sev: 'ok', cat: '物理·粗对账', item: '连接体', msg: `量级吻合：实测 a≈${aObs.toFixed(2)}，理论 ${aExp.toFixed(2)} m/s²（偏差 ${(dev * 100).toFixed(0)}%）` };
  }
  if (topo === 'freefallLike') {
    const id = (docInfo.pairIds || [])[0];
    if (id == null) return null;
    const first=docInfo.firstContactT;
    const airborne=Number.isFinite(first)?samples.filter(s=>s.t<first):samples;
    // No post-contact samples: an object stopped on a floor is not weak gravity.
    const a = fitAccel(airborne, id, 1, 0);
    if (a == null) return {sev:'warn',cat:'物理·粗对账',item:'自由落体',msg:'首触地前采样不足，不能核对自由落体加速度'};
    const dev = Math.abs(a + g) / g;
    if (dev > 0.3) {
      return {
        sev: 'error', cat: '物理·粗对账', item: '自由落体',
        msg: `首触地前竖直加速度 ${a.toFixed(2)} m/s² 与 −g=−${g.toFixed(2)} 偏差 ${(dev * 100).toFixed(0)}%（>30%）`,
      };
    }
    return { sev: 'ok', cat: '物理·粗对账', item: '自由落体', msg: `首触地前加速度 a≈${a.toFixed(2)} m/s²，与 −g=−${g.toFixed(2)} 一致` };
  }
  return null;
}

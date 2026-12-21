// physics-interface.js — O-006/O-007 Batch-0 公共物理接口的运行时纯函数契约层
// parse-schema 负责输入 normalize/validation；这里负责统一版本、命名适配边界、
// Runtime 承载快照与「哪个求解权拥有这个实体」的判定。Batch-0 不求解 Boris/力矩。

export const PHYSICS_INTERFACE_VERSION = 1;

// 固定物理步长只在 runtime.js 中权威修改；这里仅用于校验 integrator.dt 与 substeps 的一致性。
export const PHYSICS_FIXED_H = 1 / 120;

export const PHYSICS_INTERFACE_LIMITS = Object.freeze({
  loadVectorMax: 1000,       // N / N·m
  loadPointMax: 20,          // m
  loadTimeMax: 3600,         // s
  chargeMax: 1e-3,           // C
  electricMax: 1e6,          // V/m
  magneticMax: 10,           // T
  fieldExtentMax: 500,       // m
  integratorSubstepsMax: 256,
});

// 命名适配边界：后续求解实现必须挂到这些名字下，禁止在 UI/作坊里另开隐式分支。
export const PHYSICS_ADAPTER_BOUNDARIES = deepFreezeInterface({
  parseTransport: 'parse.given-to-physics@v1',
  rigidPrimary: 'runtime.rapier-primary@v1',
  idealRigid: 'runtime.hybrid-rigid@v1',
  chargedParticle: 'runtime.boris-independent@v1',
  fieldRegion: 'runtime.uniform-em-region@v1',
  continuousFieldRegion: 'runtime.continuous-em-region@v1',
  capacitorFieldRegion: 'runtime.parallel-plate-capacitor-em-region@v1',
  rigidLoads: 'runtime.rigid-loads@v1',
});

export function cloneInterfaceValue(v) {
  if (Array.isArray(v)) return v.map((x) => cloneInterfaceValue(x));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = cloneInterfaceValue(x);
    return out;
  }
  return v;
}

export function deepFreezeInterface(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) deepFreezeInterface(x);
  }
  return v;
}

export function defaultSubstepsForKind(kind) {
  if (kind === 'boris') return 8;
  if (kind === 'hybrid-rigid') return 2;
  return 1;
}

export function normalizeIntegratorKind(v) {
  const s = String(v ?? '').trim();
  if (s === 'boris') return 'boris';
  if (s === 'hybrid' || s === 'rigid' || s === 'hybrid-rigid') return 'hybrid-rigid';
  if (s === 'rapier') return 'rapier';
  return null;
}

// Runtime Batch-0 承载快照：深拷贝一次并冻结，telemetry/录制帧只引用这份只读数据，
// 不在 120Hz 热路径重新分配或反序列化。它不替代求解器，只声明权威边界与输入参数。
export function preparePhysicsInterface(entity) {
  const ph = entity?.physics || {};
  const chargeObj = ph.charge && typeof ph.charge === 'object' ? ph.charge : null;
  const q = chargeObj && Number.isFinite(chargeObj.q) ? chargeObj.q : 0;
  const explicit = normalizeIntegratorKind(ph.integrator && typeof ph.integrator === 'object'
    ? (ph.integrator.kind ?? ph.integrator.channel)
    : ph.integrator);
  const channel = explicit || (q !== 0 ? 'boris' : 'rapier');
  const integrator = ph.integrator && typeof ph.integrator === 'object'
    ? {
      ...cloneInterfaceValue(ph.integrator),
      kind: channel,
      substeps: Number.isInteger(ph.integrator.substeps) ? ph.integrator.substeps : defaultSubstepsForKind(channel),
    }
    : { schema: PHYSICS_INTERFACE_VERSION, kind: channel, substeps: defaultSubstepsForKind(channel) };
  const dynamic = ph.body === 'dynamic';
  const ownership = !dynamic ? 'none' : channel;
  return deepFreezeInterface({
    schema: PHYSICS_INTERFACE_VERSION,
    inertia: ph.inertia ? cloneInterfaceValue(ph.inertia) : null,
    loads: Array.isArray(ph.loads) ? cloneInterfaceValue(ph.loads) : [],
    integrator,
    charge: chargeObj ? cloneInterfaceValue(chargeObj) : null,
    chargeQ: q,
    field: entity?.type === 'field' && entity?.params ? cloneInterfaceValue(entity.params) : null,
    channel,
    ownership,
  });
}

export function hasPhysicsInterfaceData(iface) {
  return !!(iface && (iface.inertia || (Array.isArray(iface.loads) && iface.loads.length)
    || iface.charge || iface.field || iface.channel !== 'rapier'));
}

export function adapterForOwnership(ownership) {
  if (ownership === 'boris') return PHYSICS_ADAPTER_BOUNDARIES.chargedParticle;
  if (ownership === 'hybrid-rigid') return PHYSICS_ADAPTER_BOUNDARIES.idealRigid;
  if (ownership === 'rapier') return PHYSICS_ADAPTER_BOUNDARIES.rigidPrimary;
  return null;
}

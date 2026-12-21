// rigid-dynamics.js — R10 O-006 第一批「纯转动核心」
//
// 本模块刻意不 import three/Rapier/runtime：它是可单测、可复用的刚体转动纯函数层。
// 约定（全部 SI）：
//   - 向量是 [x,y,z]，3×3 矩阵是行主序 [[r0],[r1],[r2]]。
//   - entity.physics.inertia.axis / pivotPoint / 形状 canonical tensor 都在 body-local 系表达。
//   - pivotPoint 是「支点相对质心 COM」的体局部矢量 r_CP。平行轴定理：
//       I_P = I_COM + m(|r_CP|²E − r_CP r_CPᵀ)
//   - quaternion 用 [x,y,z,w]，表示 body-local → world 的姿态旋转。
//   - loads[].point 同样是「作用点相对 COM」的体局部矢量；null/[0,0,0] 表示作用于 COM。
//     evaluateLoads 主输出 torque/torqueCom 是绕 COM、沿世界轴的力矩；torqueOrigin 只是
//     在给出 centerOfMass 时按 r_world×F 换算到世界原点的诊断量，不用于 Rapier 施力。
//
// 重要语义边界：custom.value 只有一个绕指定轴的标量，数学上不能唯一反推出三维主轴。
// 因此它按 fixed-axis 模型处理；只有 custom.tensor 或标准形状才输出完整主轴/主轴旋转。

export const RIGID_DYNAMICS_VERSION = 1;

const DEFAULT_QUATERNION = Object.freeze([0, 0, 0, 1]);
const EPS_AXIS = 1e-12;

function fail(message) {
  throw new Error(`rigid-dynamics: ${message}`);
}

function isFiniteNumber(x) {
  return typeof x === 'number' && Number.isFinite(x);
}

export function vec3(x = 0, y = 0, z = 0) {
  return [x, y, z];
}

export function cloneVec3(v) {
  return [v[0], v[1], v[2]];
}

export function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale3(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function norm3(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function normalize3(a, label = 'vector') {
  assertVec3(a, label);
  const n = norm3(a);
  if (!(n > EPS_AXIS)) fail(`${label} 必须是非零三维向量`);
  return [a[0] / n, a[1] / n, a[2] / n];
}

export function assertVec3(v, label = 'vector') {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(isFiniteNumber)) {
    fail(`${label} 必须是三维有限 number 数组`);
  }
  return v;
}

export function outer3(a, b = a) {
  return [
    [a[0] * b[0], a[0] * b[1], a[0] * b[2]],
    [a[1] * b[0], a[1] * b[1], a[1] * b[2]],
    [a[2] * b[0], a[2] * b[1], a[2] * b[2]],
  ];
}

export function identity3() {
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
}

export function cloneMat3(m) {
  return [[...m[0]], [...m[1]], [...m[2]]];
}

export function mat3Transpose(m) {
  return [
    [m[0][0], m[1][0], m[2][0]],
    [m[0][1], m[1][1], m[2][1]],
    [m[0][2], m[1][2], m[2][2]],
  ];
}

export function mat3MulVec(m, v) {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

export function mat3Mul(a, b) {
  const bt = mat3Transpose(b);
  return [
    [dot3(a[0], bt[0]), dot3(a[0], bt[1]), dot3(a[0], bt[2])],
    [dot3(a[1], bt[0]), dot3(a[1], bt[1]), dot3(a[1], bt[2])],
    [dot3(a[2], bt[0]), dot3(a[2], bt[1]), dot3(a[2], bt[2])],
  ];
}

export function addMat3(a, b) {
  return [
    [a[0][0] + b[0][0], a[0][1] + b[0][1], a[0][2] + b[0][2]],
    [a[1][0] + b[1][0], a[1][1] + b[1][1], a[1][2] + b[1][2]],
    [a[2][0] + b[2][0], a[2][1] + b[2][1], a[2][2] + b[2][2]],
  ];
}

export function scaleMat3(a, s) {
  return [
    [a[0][0] * s, a[0][1] * s, a[0][2] * s],
    [a[1][0] * s, a[1][1] * s, a[1][2] * s],
    [a[2][0] * s, a[2][1] * s, a[2][2] * s],
  ];
}

function isMat3(m) {
  return Array.isArray(m) && m.length === 3
    && m.every((row) => Array.isArray(row) && row.length === 3 && row.every(isFiniteNumber));
}

function assertMat3(m, label = 'tensor') {
  if (!isMat3(m)) fail(`${label} 必须是 3×3 有限 number 矩阵`);
  return m;
}

function maxAbsMat3(m) {
  let out = 0;
  for (const row of m) for (const x of row) out = Math.max(out, Math.abs(x));
  return out;
}

function mat3Symmetric(m, tolerance) {
  return Math.abs(m[0][1] - m[1][0]) <= tolerance
    && Math.abs(m[0][2] - m[2][0]) <= tolerance
    && Math.abs(m[1][2] - m[2][1]) <= tolerance;
}

export function normalizeQuaternion(qInput = DEFAULT_QUATERNION, label = 'quaternion') {
  // 接受 [x,y,z,w] 或 Rapier/three 风格的 {x,y,z,w}；输出始终是普通数组，避免热路径依赖对象类型。
  const q = Array.isArray(qInput)
    ? qInput
    : (qInput && typeof qInput === 'object' ? [qInput.x, qInput.y, qInput.z, qInput.w] : null);
  if (!q || q.length !== 4 || !q.every(isFiniteNumber)) {
    fail(`${label} 必须是 [x,y,z,w] 或 {x,y,z,w} 有限 number 四元数`);
  }
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(n > 1e-12)) fail(`${label} 不能是零四元数`);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

// body-local → world 的旋转矩阵（行主序）：v_world = R * v_local。
export function quaternionToMatrix3(qInput = DEFAULT_QUATERNION) {
  const [x, y, z, w] = normalizeQuaternion(qInput);
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const xw = x * w, yw = y * w, zw = z * w;
  return [
    [1 - 2 * (yy + zz), 2 * (xy - zw), 2 * (xz + yw)],
    [2 * (xy + zw), 1 - 2 * (xx + zz), 2 * (yz - xw)],
    [2 * (xz - yw), 2 * (yz + xw), 1 - 2 * (xx + yy)],
  ];
}

export function rotateVectorQuat(q, v) {
  assertVec3(v, 'rotateVectorQuat.vector');
  return mat3MulVec(quaternionToMatrix3(q), v);
}

// I_world = R I_local Rᵀ，其中 R 是 body-local → world。
export function rotateTensorToWorld(tensor, q = DEFAULT_QUATERNION) {
  assertMat3(tensor, 'rotateTensorToWorld.tensor');
  const r = quaternionToMatrix3(q);
  return mat3Mul(mat3Mul(r, tensor), mat3Transpose(r));
}

// world → body-local 的反向旋转（不复制四元数共轭手写公式，保持单一矩阵真源）。
export function rotateVectorWorldToLocal(q, v) {
  assertVec3(v, 'rotateVectorWorldToLocal.vector');
  return mat3MulVec(mat3Transpose(quaternionToMatrix3(q)), v);
}

function matrixToQuaternion(m) {
  // 输入矩阵应为正交 proper rotation。Shepperd/迹分支取数值最大路径，避免近 180° 抖动。
  const tr = m[0][0] + m[1][1] + m[2][2];
  let x, y, z, w;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    w = 0.25 * s;
    x = (m[2][1] - m[1][2]) / s;
    y = (m[0][2] - m[2][0]) / s;
    z = (m[1][0] - m[0][1]) / s;
  } else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) {
    const s = Math.sqrt(Math.max(0, 1 + m[0][0] - m[1][1] - m[2][2])) * 2;
    if (!(s > 1e-15)) return [0, 0, 0, 1];
    w = (m[2][1] - m[1][2]) / s;
    x = 0.25 * s;
    y = (m[0][1] + m[1][0]) / s;
    z = (m[0][2] + m[2][0]) / s;
  } else if (m[1][1] > m[2][2]) {
    const s = Math.sqrt(Math.max(0, 1 + m[1][1] - m[0][0] - m[2][2])) * 2;
    if (!(s > 1e-15)) return [0, 0, 0, 1];
    w = (m[0][2] - m[2][0]) / s;
    x = (m[0][1] + m[1][0]) / s;
    y = 0.25 * s;
    z = (m[1][2] + m[2][1]) / s;
  } else {
    const s = Math.sqrt(Math.max(0, 1 + m[2][2] - m[0][0] - m[1][1])) * 2;
    if (!(s > 1e-15)) return [0, 0, 0, 1];
    w = (m[1][0] - m[0][1]) / s;
    x = (m[0][2] + m[2][0]) / s;
    y = (m[1][2] + m[2][1]) / s;
    z = 0.25 * s;
  }
  return normalizeQuaternion([x, y, z, w], 'principal rotationQuaternion');
}

// 显式 Jacobi 迭代求 3×3 实对称矩阵特征分解。无新增依赖，迭代矩阵小而稳定。
// 输出 values 升序；axes[i] 是 values[i] 对应的单位特征向量（body/local 坐标行向量）。
// rotationMatrix 的列依次是 axes[0..2]，满足 tensor ≈ R diag(values) Rᵀ，det(R)=+1。
export function eigenDecomposeSymmetric3(tensorInput, options = {}) {
  assertMat3(tensorInput, 'eigenDecomposeSymmetric3.tensor');
  const scale = Math.max(1, maxAbsMat3(tensorInput));
  const symTol = (options.symmetryTolerance ?? 1e-10) * scale;
  if (!mat3Symmetric(tensorInput, symTol)) {
    fail('eigenDecomposeSymmetric3.tensor 必须对称（xy/xz/yz 镜像分量不一致）');
  }
  // 输入允许微小浮点非对称；先用镜像平均得到严格对称副本。
  const a = [
    [tensorInput[0][0], (tensorInput[0][1] + tensorInput[1][0]) / 2, (tensorInput[0][2] + tensorInput[2][0]) / 2],
    [(tensorInput[0][1] + tensorInput[1][0]) / 2, tensorInput[1][1], (tensorInput[1][2] + tensorInput[2][1]) / 2],
    [(tensorInput[0][2] + tensorInput[2][0]) / 2, (tensorInput[1][2] + tensorInput[2][1]) / 2, tensorInput[2][2]],
  ];
  let v = identity3();
  const maxIterations = Number.isInteger(options.maxIterations) ? options.maxIterations : 64;
  const tolerance = options.tolerance ?? 1e-12;
  const target = tolerance * scale;
  let iterations = 0;
  let converged = false;
  let maxOff = 0;

  for (iterations = 0; iterations < maxIterations; iterations++) {
    let p = 0, q = 1;
    maxOff = Math.abs(a[0][1]);
    if (Math.abs(a[0][2]) > maxOff) { p = 0; q = 2; maxOff = Math.abs(a[0][2]); }
    if (Math.abs(a[1][2]) > maxOff) { p = 1; q = 2; maxOff = Math.abs(a[1][2]); }
    if (!(maxOff > target)) { converged = true; break; }

    const app = a[p][p], aqq = a[q][q], apq = a[p][q];
    const theta = (aqq - app) / (2 * apq);
    // 稳定求 tan(theta)：theta=0 时 t=1 对应 45° 旋转。
    const t = theta === 0 ? 1 : Math.sign(theta) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
    const c = 1 / Math.sqrt(t * t + 1);
    const s = t * c;
    const j = identity3();
    // 对 R=[[c,s],[-s,c]]，A' ← RᵀAR 的 off-diagonal 精确消元。
    j[p][p] = c;
    j[q][q] = c;
    j[p][q] = s;
    j[q][p] = -s;
    const jt = mat3Transpose(j);
    const next = mat3Mul(mat3Mul(jt, a), j);
    for (let r = 0; r < 3; r++) for (let cix = 0; cix < 3; cix++) a[r][cix] = next[r][cix];
    // 显式压掉对角外往返误差，保持单调收敛判定不受 1e-17 噪声影响。
    a[p][q] = 0;
    a[q][p] = 0;
    v = mat3Mul(v, j);
  }

  if (!converged) {
    maxOff = Math.max(Math.abs(a[0][1]), Math.abs(a[0][2]), Math.abs(a[1][2]));
  }

  const pairs = [0, 1, 2].map((i) => ({
    value: a[i][i],
    axis: normalize3([v[0][i], v[1][i], v[2][i]], 'eigenvector'),
  }));
  pairs.sort((x, y) => x.value - y.value);
  const axes = pairs.map((p) => p.axis);
  // 特征向量符号本来不唯一；这里只强制 proper rotation（det=+1），不假装符号有物理意义。
  const det = dot3(axes[0], cross3(axes[1], axes[2]));
  if (det < 0) axes[2] = scale3(axes[2], -1);
  const rotationMatrix = [
    [axes[0][0], axes[1][0], axes[2][0]],
    [axes[0][1], axes[1][1], axes[2][1]],
    [axes[0][2], axes[1][2], axes[2][2]],
  ];
  const rotationQuaternion = matrixToQuaternion(rotationMatrix);
  const values = pairs.map((p) => p.value);
  return {
    values,
    axes,
    rotationMatrix,
    rotationQuaternion,
    iterations,
    converged,
    maxOffDiagonal: maxOff,
  };
}

export function validateInertiaTensor3(tensor, options = {}) {
  const errors = [];
  if (!isMat3(tensor)) {
    return { ok: false, errors: ['tensor 必须是 3×3 有限 number 矩阵'], eigen: null };
  }
  const scale = Math.max(1, maxAbsMat3(tensor));
  const symmetryTolerance = (options.symmetryTolerance ?? 1e-9) * scale;
  if (!mat3Symmetric(tensor, symmetryTolerance)) {
    errors.push('tensor 必须对称（xy/xz/yz 镜像分量不一致）');
  }
  if (!(tensor[0][0] > 0 && tensor[1][1] > 0 && tensor[2][2] > 0)) {
    errors.push('tensor 对角惯量必须为正');
  }
  let eigen = null;
  try {
    eigen = eigenDecomposeSymmetric3(tensor, options);
  } catch (err) {
    errors.push(err instanceof Error ? err.message.replace(/^rigid-dynamics: /, '') : String(err));
  }
  if (eigen) {
    const vals = eigen.values;
    const positiveTolerance = options.positiveTolerance ?? 1e-12 * Math.max(1, Math.abs(vals[2]));
    if (!eigen.converged) errors.push('tensor Jacobi 特征分解未收敛');
    if (!(vals[0] > positiveTolerance)) {
      errors.push('tensor 不是正定惯量张量（主惯量存在 0/负值）');
    }
    const triTol = (options.triangleTolerance ?? 1e-9) * Math.max(1, Math.abs(vals[2]));
    if (!(vals[2] <= vals[0] + vals[1] + triTol)) {
      errors.push('tensor 主惯量违反三角不等式（任一主惯量不得大于另两者之和）');
    }
  }
  return { ok: errors.length === 0, errors, eigen };
}

export function parallelAxisShiftTensor(mass, offset) {
  if (!(isFiniteNumber(mass) && mass > 0)) fail('parallelAxisShiftTensor.mass 必须是正有限 number');
  assertVec3(offset, 'parallelAxisShiftTensor.offset');
  const d2 = dot3(offset, offset);
  const oo = outer3(offset);
  return [
    [mass * (d2 - oo[0][0]), mass * (0 - oo[0][1]), mass * (0 - oo[0][2])],
    [mass * (0 - oo[1][0]), mass * (d2 - oo[1][1]), mass * (0 - oo[1][2])],
    [mass * (0 - oo[2][0]), mass * (0 - oo[2][1]), mass * (d2 - oo[2][2])],
  ];
}

export function parallelAxisShiftScalar(mass, offset, axis) {
  if (!(isFiniteNumber(mass) && mass > 0)) fail('parallelAxisShiftScalar.mass 必须是正有限 number');
  const n = normalize3(axis, 'parallelAxisShiftScalar.axis');
  assertVec3(offset, 'parallelAxisShiftScalar.offset');
  const along = dot3(offset, n);
  return mass * (dot3(offset, offset) - along * along);
}

export function momentAboutAxis(tensor, axis) {
  assertMat3(tensor, 'momentAboutAxis.tensor');
  const n = normalize3(axis, 'momentAboutAxis.axis');
  return dot3(n, mat3MulVec(tensor, n));
}

function assertPositiveFinite(x, label, max = Infinity) {
  if (!(isFiniteNumber(x) && x > 0 && x <= max)) fail(`${label} 必须是 0~${max === Infinity ? '∞' : max} 内的正有限 number`);
  return x;
}

function canonicalShapeTensor(spec) {
  const m = spec.mass;
  const z3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const diag = (x, y, z) => [[x, 0, 0], [0, y, 0], [0, 0, z]];
  switch (spec.shape) {
    case 'solidSphere': {
      const i = (2 / 5) * m * spec.radius * spec.radius;
      return { tensor: diag(i, i, i), referencePoint: [0, 0, 0], referenceKind: 'com' };
    }
    case 'hollowSphere': {
      const i = (2 / 3) * m * spec.radius * spec.radius;
      return { tensor: diag(i, i, i), referencePoint: [0, 0, 0], referenceKind: 'com' };
    }
    case 'solidCylinder': {
      const r2 = spec.radius * spec.radius, h2 = spec.height * spec.height;
      const transverse = (m * (3 * r2 + h2)) / 12;
      return { tensor: diag(transverse, 0.5 * m * r2, transverse), referencePoint: [0, 0, 0], referenceKind: 'com' };
    }
    case 'hollowCylinder': {
      // 薄壁圆柱壳；h→0 时横向惯量退化为 hoop 的 ½mR²。
      const r2 = spec.radius * spec.radius, h2 = spec.height * spec.height;
      const transverse = (m * (6 * r2 + h2)) / 12;
      return { tensor: diag(transverse, m * r2, transverse), referencePoint: [0, 0, 0], referenceKind: 'com' };
    }
    case 'ring': {
      const r2 = spec.radius * spec.radius;
      return { tensor: diag(0.5 * m * r2, m * r2, 0.5 * m * r2), referencePoint: [0, 0, 0], referenceKind: 'com' };
    }
    case 'disk': {
      const r2 = spec.radius * spec.radius;
      return { tensor: diag(0.25 * m * r2, 0.5 * m * r2, 0.25 * m * r2), referencePoint: [0, 0, 0], referenceKind: 'com' };
    }
    case 'rodCenter':
    case 'rodEnd': {
      // 理想细杆沿 local +Y，COM 在几何中心。rodEnd 不是另一种质量分布，
      // 只是教学常用「端点参考轴」；完整张量仍先按 COM 表达。
      const transverse = (m * spec.length * spec.length) / 12;
      const referencePoint = spec.shape === 'rodEnd' ? [0, -spec.length / 2, 0] : [0, 0, 0];
      return {
        tensor: diag(transverse, 0, transverse),
        referencePoint,
        referenceKind: spec.shape === 'rodEnd' ? 'end' : 'com',
      };
    }
    case 'rectPlate': {
      // 薄矩形板位于 local XZ 平面，length 沿 X、width 沿 Z，法线 +Y。
      const l2 = spec.length * spec.length, w2 = spec.width * spec.width;
      return {
        tensor: diag((m * w2) / 12, (m * (l2 + w2)) / 12, (m * l2) / 12),
        referencePoint: [0, 0, 0],
        referenceKind: 'com',
      };
    }
    default:
      return { tensor: z3, referencePoint: [0, 0, 0], referenceKind: 'com' };
  }
}

function eigenSummary(tensor) {
  if (!tensor) return null;
  return eigenDecomposeSymmetric3(tensor);
}

function inertiaPointSummary(tensorCom, scalarCom, mass, axis, point) {
  const shiftTensor = parallelAxisShiftTensor(mass, point);
  const tensor = tensorCom ? addMat3(tensorCom, shiftTensor) : null;
  const scalarShift = parallelAxisShiftScalar(mass, point, axis);
  const eigen = eigenSummary(tensor);
  return {
    point: cloneVec3(point),
    tensor,
    axisInertia: (tensor ? momentAboutAxis(tensor, axis) : scalarCom) + (tensor ? 0 : scalarShift),
    parallelAxisScalarShift: scalarShift,
    parallelAxisTensorShift: shiftTensor,
    principalMoments: eigen ? eigen.values : null,
    principalAxes: eigen ? eigen.axes : null,
    rotationMatrix: eigen ? eigen.rotationMatrix : null,
    rotationQuaternion: eigen ? eigen.rotationQuaternion : null,
    eigen,
  };
}

// 计算 Batch-0 inertia 的 COM 张量、任意轴标量惯量、主轴/主轴旋转和 pivot 平行轴口径。
// 标准化 shape 张量口径：solid/hollow cylinder、ring/disk 对称轴为 local +Y；rod 长轴为 local +Y；
// rectPlate 位于 XZ 平面、length 沿 X、width 沿 Z。custom.tensor 默认是 COM central tensor；
// 若未来确实拿到 pivot 口径张量，可用 options.tensorReference='pivot' 显式反换算。
export function computeInertia(specInput, options = {}) {
  if (!specInput || typeof specInput !== 'object' || Array.isArray(specInput)) fail('inertia spec 必须是对象');
  const spec = specInput;
  if ((spec.schema !== undefined && spec.schema !== 1) || (spec.version !== undefined && spec.version !== 1)) {
    fail('inertia schema/version 只能省略或为 1');
  }
  if (spec.schema !== undefined && spec.version !== undefined && spec.schema !== spec.version) {
    fail('inertia schema 与 version 不一致');
  }
  const shapes = new Set(['solidSphere', 'hollowSphere', 'solidCylinder', 'hollowCylinder', 'ring', 'disk', 'rodCenter', 'rodEnd', 'rectPlate', 'custom']);
  if (!shapes.has(spec.shape)) fail(`shape 非法（${String(spec.shape)}）`);
  const mass = assertPositiveFinite(spec.mass, 'inertia.mass', 1e30);
  const axisInput = assertVec3(spec.axis, 'inertia.axis');
  if (norm3(axisInput) > 1e6) fail('inertia.axis 方向向量量级超限（>1e6）');
  const axis = normalize3(axisInput, 'inertia.axis');
  const about = spec.about ?? 'com';
  if (about !== 'com' && about !== 'pivot') fail('inertia.about 必须是 com|pivot');
  const pivotPoint = spec.pivotPoint == null ? null : cloneVec3(assertVec3(spec.pivotPoint, 'inertia.pivotPoint'));
  if (pivotPoint && norm3(pivotPoint) > 20) fail('inertia.pivotPoint 模长不得超过 20 m');
  if (about === 'pivot' && !pivotPoint) fail('about=pivot 时必须给 pivotPoint');
  if (spec.parallelAxis !== undefined && typeof spec.parallelAxis !== 'boolean') fail('inertia.parallelAxis 必须是 boolean');

  const needDims = {
    solidSphere: ['radius'], hollowSphere: ['radius'],
    solidCylinder: ['radius', 'height'], hollowCylinder: ['radius', 'height'],
    ring: ['radius'], disk: ['radius'],
    rodCenter: ['length'], rodEnd: ['length'], rectPlate: ['length', 'width'], custom: [],
  }[spec.shape];
  for (const k of needDims) assertPositiveFinite(spec[k], `inertia.${k}`, 20);

  let tensorInput = null;
  let scalarCom = null;
  let customValue = null;
  let validation = null;
  const inconsistencies = [];

  if (spec.shape === 'custom') {
    if (spec.value !== undefined) {
      scalarCom = assertPositiveFinite(spec.value, 'inertia.value', 1e6);
      customValue = scalarCom;
    }
    if (spec.tensor !== undefined) {
      assertMat3(spec.tensor, 'inertia.tensor');
      validation = validateInertiaTensor3(spec.tensor);
      if (!validation.ok) fail(`custom.tensor 非法：${validation.errors.join('；')}`);
      tensorInput = cloneMat3(spec.tensor);
    }
    if (!tensorInput && scalarCom == null) fail('shape=custom 必须给 tensor 或 value');
  }

  let canonical = null;
  let tensorCom = null;
  let referencePoint = [0, 0, 0];
  let referenceKind = 'com';
  if (spec.shape !== 'custom') {
    canonical = canonicalShapeTensor({ ...spec, mass });
    tensorCom = canonical.tensor;
    referencePoint = canonical.referencePoint;
    referenceKind = canonical.referenceKind;
  } else if (tensorInput) {
    const tensorReference = options.tensorReference ?? 'com';
    if (tensorReference !== 'com' && tensorReference !== 'pivot') fail('options.tensorReference 必须是 com|pivot');
    if (tensorReference === 'pivot') {
      if (!pivotPoint) fail('tensorReference=pivot 时必须给 pivotPoint');
      tensorCom = addMat3(tensorInput, scaleMat3(parallelAxisShiftTensor(mass, pivotPoint), -1));
      const backValidation = validateInertiaTensor3(tensorCom);
      if (!backValidation.ok) fail(`pivot 口径 tensor 反换算 COM 后非法：${backValidation.errors.join('；')}`);
    } else {
      tensorCom = tensorInput;
    }
  }

  if (tensorCom && spec.value !== undefined) {
    const axisFromTensor = momentAboutAxis(tensorCom, axis);
    const tol = 1e-7 * Math.max(1, Math.abs(axisFromTensor), Math.abs(customValue || 0));
    if (Math.abs(axisFromTensor - customValue) > tol) {
      inconsistencies.push(`custom.value=${customValue} 与 tensor 沿 axis 的惯量 ${axisFromTensor} 不一致；三维张量优先`);
    }
  }

  const scalarAxisOnly = !tensorCom;
  if (scalarAxisOnly) scalarCom = customValue;
  const evalPoint = about === 'pivot' ? pivotPoint : [0, 0, 0];
  const comAxisInertia = tensorCom ? momentAboutAxis(tensorCom, axis) : scalarCom;
  const comEigen = eigenSummary(tensorCom);
  const com = {
    point: [0, 0, 0],
    tensor: tensorCom ? cloneMat3(tensorCom) : null,
    axisInertia: comAxisInertia,
    parallelAxisScalarShift: 0,
    parallelAxisTensorShift: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
    principalMoments: comEigen ? comEigen.values : null,
    principalAxes: comEigen ? comEigen.axes : null,
    rotationMatrix: comEigen ? comEigen.rotationMatrix : null,
    rotationQuaternion: comEigen ? comEigen.rotationQuaternion : null,
    eigen: comEigen,
  };
  const evaluation = inertiaPointSummary(tensorCom, scalarCom, mass, axis, evalPoint);
  const reference = inertiaPointSummary(tensorCom, scalarCom, mass, axis, referencePoint);
  const dimensions = {};
  for (const k of ['radius', 'length', 'width', 'height']) {
    if (spec[k] !== undefined) dimensions[k] = spec[k];
  }

  return {
    schema: RIGID_DYNAMICS_VERSION,
    shape: spec.shape,
    mass,
    axis,
    about,
    pivotPoint: pivotPoint ? cloneVec3(pivotPoint) : null,
    parallelAxis: spec.parallelAxis === true,
    parallelAxisApplied: about === 'pivot',
    dimensions,
    frame: 'body-local',
    canonicalAxes: 'cylinder/ring/disk symmetry=+Y; rod length=+Y; rectPlate length=+X,width=+Z,normal=+Y',
    tensorCom: tensorCom ? cloneMat3(tensorCom) : null,
    tensor: evaluation.tensor ? cloneMat3(evaluation.tensor) : null,
    axisInertia: evaluation.axisInertia,
    axisInertiaCom: comAxisInertia,
    principalMoments: evaluation.principalMoments ? [...evaluation.principalMoments] : null,
    principalAxes: evaluation.principalAxes ? evaluation.principalAxes.map(cloneVec3) : null,
    rotationMatrix: evaluation.rotationMatrix ? cloneMat3(evaluation.rotationMatrix) : null,
    rotationQuaternion: evaluation.rotationQuaternion ? [...evaluation.rotationQuaternion] : null,
    scalarAxisOnly,
    customValue,
    validation,
    inconsistencies,
    evaluationPoint: cloneVec3(evalPoint),
    referenceKind,
    referencePoint: cloneVec3(referencePoint),
    referenceAxisInertia: reference.axisInertia,
    com,
    evaluation,
    reference: {
      kind: referenceKind,
      ...reference,
    },
  };
}

// 转成 Rapier RigidBodyDesc/Body.setAdditionalMassProperties 所需的纯数据参数。
// 注意：这里始终使用 COM central inertia，不使用 about:'pivot' 的 parallel-axis evaluation；
// 理想支点约束属于 hybrid-rigid/joint，不能把支点惯量伪装成自由刚体质心惯量。
// ideal rod 的零纵向主惯量默认拒绝；调用方若明确选择数值近似，可传 minPrincipalMoment 做显式地板。
export function rapierMassProperties(inertiaInput, options = {}) {
  const calc = inertiaInput && inertiaInput.schema === RIGID_DYNAMICS_VERSION && inertiaInput.com
    ? inertiaInput
    : computeInertia(inertiaInput);
  if (!calc.com || !calc.com.principalMoments) {
    fail('rapierMassProperties 需要完整三维惯量张量；custom.value scalar-axis 必须走 fixed-axis/hybrid 通道');
  }
  const minFloor = options.minPrincipalMoment ?? 0;
  if (!(isFiniteNumber(minFloor) && minFloor >= 0)) fail('rapierMassProperties.minPrincipalMoment 必须是非负有限 number');
  const principalAngularInertia = calc.com.principalMoments.map((x) => Math.max(x, minFloor));
  const clamped = principalAngularInertia.some((x, i) => x !== calc.com.principalMoments[i]);
  if (!(principalAngularInertia.every((x) => x > 0))) {
    fail('rapierMassProperties 主惯量必须严格为正；理想细杆零轴向惯量需显式 minPrincipalMoment 或 hybrid 约束');
  }
  const centerOfMass = options.centerOfMass === undefined
    ? [0, 0, 0]
    : cloneVec3(assertVec3(options.centerOfMass, 'rapierMassProperties.centerOfMass'));
  return {
    mass: calc.mass,
    centerOfMass,
    principalAngularInertia,
    angularInertiaLocalFrame: calc.com.rotationQuaternion ? [...calc.com.rotationQuaternion] : [0, 0, 0, 1],
    clamped,
    source: 'com',
  };
}

function resolveLoadWindow(item, index) {
  const start = item.start === undefined ? 0 : item.start;
  if (!(isFiniteNumber(start) && start >= 0)) fail(`loads[${index}].start 必须是非负有限 number`);
  const hasEnd = item.end !== undefined && item.end !== null;
  const hasDuration = item.duration !== undefined && item.duration !== null;
  if (hasEnd && hasDuration) fail(`loads[${index}] 不得同时给 end 与 duration`);
  let end = null;
  if (hasEnd) end = item.end;
  if (hasDuration) {
    if (!(isFiniteNumber(item.duration) && item.duration > 0)) fail(`loads[${index}].duration 必须是正有限 number`);
    end = start + item.duration;
  }
  if (end !== null && !(isFiniteNumber(end) && end > start)) fail(`loads[${index}].end 必须大于 start`);
  return { start, end, duration: hasDuration ? item.duration : (end === null ? null : end - start) };
}

export function loadWindowActive(load, simT) {
  if (!isFiniteNumber(simT)) fail('simT 必须是有限 number');
  const { start, end } = resolveLoadWindow(load, 0);
  // 半开时间窗 [start,end)：相邻载荷不会在公共端点重复施力；端点测度为零，不影响积分。
  return simT >= start && (end === null || simT < end);
}

// 常用正弦包络：在有限窗口 [start,end) 内 scale=sin(π·(t-start)/(end-start))。
// 它只是 evaluateLoads 的 modulate 回调，不向冻结 schema 添加 waveform 字段。
export function sineWindowModulator(load, simT) {
  if (!isFiniteNumber(simT)) fail('sineWindowModulator.simT 必须是有限 number');
  const { start, end } = resolveLoadWindow(load, 0);
  if (end === null) fail('sineWindowModulator 需要有限 end/duration 时间窗');
  if (simT < start || simT >= end) return 0;
  return Math.max(0, Math.sin(Math.PI * (simT - start) / (end - start)));
}

// 根据 simT 与姿态调度 Batch-0 loads。
// options:
//   simT/time            秒
//   quaternion/pose.quaternion  body-local→world 姿态，缺省 identity
//   centerOfMass/com/pose.com   COM 世界位置，仅用于 pointWorld/torqueOrigin 诊断
//   modulate(load,simT)  可选纯函数幅值系数；例如正弦包络，不改变冻结 schema
export function evaluateLoads(loadsInput, options = {}) {
  if (!Array.isArray(loadsInput)) fail('loads 必须是数组');
  const simT = options.simT ?? options.time ?? 0;
  if (!isFiniteNumber(simT)) fail('simT 必须是有限 number');
  const pose = options.pose && typeof options.pose === 'object' ? options.pose : {};
  const quaternion = normalizeQuaternion(options.quaternion ?? pose.quaternion ?? DEFAULT_QUATERNION);
  const centerOfMass = cloneVec3(assertVec3(options.centerOfMass ?? options.com ?? pose.com ?? [0, 0, 0], 'centerOfMass'));
  const rWorld = quaternionToMatrix3(quaternion);
  const rotate = (v) => mat3MulVec(rWorld, v);
  const totalForce = [0, 0, 0];
  const totalTorque = [0, 0, 0];
  const totalTorqueOrigin = [0, 0, 0];
  const items = [];
  let activeCount = 0;

  loadsInput.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(`loads[${index}] 必须是对象`);
    const type = raw.type ?? raw.kind;
    if (type !== 'force' && type !== 'torque') fail(`loads[${index}].type 必须是 force|torque`);
    const vector = cloneVec3(assertVec3(raw.vector, `loads[${index}].vector`));
    if (!(norm3(vector) > EPS_AXIS)) fail(`loads[${index}].vector 零向量没有物理作用`);
    const pointLocal = raw.point == null ? [0, 0, 0] : cloneVec3(assertVec3(raw.point, `loads[${index}].point`));
    let frame = raw.frame ?? 'world';
    if (frame === 'body') frame = 'local';
    if (frame !== 'world' && frame !== 'local') fail(`loads[${index}].frame 必须是 world|local`);
    const enabled = raw.enabled !== false;
    const window = resolveLoadWindow(raw, index);
    const inWindow = simT >= window.start && (window.end === null || simT < window.end);
    let scale = 0;
    if (enabled && inWindow) {
      scale = typeof options.modulate === 'function' ? options.modulate(raw, simT) : 1;
      if (!isFiniteNumber(scale)) fail(`loads[${index}] modulate 返回值必须是有限 number`);
    }
    const active = enabled && inWindow && scale !== 0;
    if (active) activeCount++;

    const vectorWorldUnscaled = frame === 'local' ? rotate(vector) : cloneVec3(vector);
    const vectorWorld = scale3(vectorWorldUnscaled, scale);
    const leverArmWorld = rotate(pointLocal);          // COM → 作用点，世界方向
    const pointWorld = add3(centerOfMass, leverArmWorld); // 仅诊断/显示；COM 未知时为原点偏移
    const zero = [0, 0, 0];
    const forceWorld = active && type === 'force' ? cloneVec3(vectorWorld) : zero;
    const torqueCom = active
      ? (type === 'force' ? cross3(leverArmWorld, vectorWorld) : cloneVec3(vectorWorld))
      : [0, 0, 0];
    const torqueOrigin = active
      ? (type === 'force' ? cross3(pointWorld, vectorWorld) : cloneVec3(vectorWorld))
      : [0, 0, 0];

    if (active && type === 'force') {
      for (let k = 0; k < 3; k++) totalForce[k] += forceWorld[k];
    }
    if (active) {
      for (let k = 0; k < 3; k++) {
        totalTorque[k] += torqueCom[k];
        totalTorqueOrigin[k] += torqueOrigin[k];
      }
    }

    items.push({
      id: raw.id ?? `load-${index + 1}`,
      type,
      frame,
      enabled,
      start: window.start,
      end: window.end,
      duration: window.duration,
      inWindow,
      scale,
      active,
      vector: cloneVec3(vector),
      vectorWorld: cloneVec3(vectorWorld),
      vectorWorldUnscaled,
      point: cloneVec3(pointLocal),
      leverArmWorld,
      pointWorld,
      forceWorld: cloneVec3(forceWorld),
      torqueCom: cloneVec3(torqueCom),
      torqueOrigin: cloneVec3(torqueOrigin),
    });
  });

  return {
    schema: RIGID_DYNAMICS_VERSION,
    simT,
    frame: 'world',
    reference: 'center-of-mass',
    quaternion,
    centerOfMass,
    force: totalForce,
    torque: totalTorque,
    torqueCom: cloneVec3(totalTorque),
    torqueOrigin: totalTorqueOrigin,
    activeCount,
    items,
    convention: 'loads[].point is a body-local lever arm relative to COM; torque/torqueCom is world-axis torque about COM; torqueOrigin uses centerOfMass+R*point only as a diagnostic about the world origin',
  };
}

// 由主轴惯量与主轴方向重构 local 张量：I = Σ I_i e_i e_iᵀ。
export function tensorFromPrincipal(principalMoments, principalAxes = null) {
  assertVec3(principalMoments, 'principalMoments');
  if (!principalMoments.every((x) => isFiniteNumber(x) && x >= 0)) fail('principalMoments 必须是非负有限 number');
  if (principalAxes == null) {
    return [
      [principalMoments[0], 0, 0],
      [0, principalMoments[1], 0],
      [0, 0, principalMoments[2]],
    ];
  }
  if (!Array.isArray(principalAxes) || principalAxes.length !== 3) fail('principalAxes 必须是三条轴');
  const axes = principalAxes.map((a, i) => normalize3(a, `principalAxes[${i}]`));
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      if (Math.abs(dot3(axes[i], axes[j])) > 1e-7) fail('principalAxes 必须是两两正交的单位轴');
    }
  }
  const out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    const oo = outer3(axes[i]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r][c] += principalMoments[i] * oo[r][c];
  }
  return out;
}

function pushTorqueTerm(out, value, label) {
  if (value == null) return;
  if (Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber)) {
    out.push({ label, torque: cloneVec3(value) });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((x, i) => pushTorqueTerm(out, x, `${label}[${i}]`));
    return;
  }
  if (value && typeof value === 'object') {
    const t = value.torqueCom ?? value.torque;
    if (t) pushTorqueTerm(out, t, label);
    return;
  }
  fail(`${label} 必须是三维力矩向量、向量数组或含 torque/torqueCom 的对象`);
}

// 刚体遥测账：平动动量/动能 + L=Iω + ½ω·Iω + 外扭矩累加。
// L/keRot 的自由刚体主口径始终是绕 COM：inertiaTensor/principalMoments 默认按 body-local 输入并用
// quaternion 转 world；若已经是世界张量，显式传 inertiaFrame:'world'。如果传 Batch-0 inertia spec，
// 即使 spec.about='pivot'，这里也只取 COM central tensor；pivot evaluation 属于 hybrid 固定支点分析，
// 不能把 I_pivotω 伪装成自由刚体绕 COM 的角动量。custom.value 标量只沿 spec.axis 的 fixed-axis 投影。
export function computeRigidTelemetry(input = {}) {
  const mass = assertPositiveFinite(input.mass, 'telemetry.mass');
  const velocity = cloneVec3(assertVec3(input.velocity ?? input.vel ?? [0, 0, 0], 'telemetry.velocity'));
  const angularVelocity = cloneVec3(assertVec3(input.angularVelocity ?? input.angvel ?? [0, 0, 0], 'telemetry.angularVelocity'));
  const quaternion = normalizeQuaternion(input.quaternion ?? DEFAULT_QUATERNION);
  const inertiaFrame = input.inertiaFrame ?? 'body-local';
  if (inertiaFrame !== 'body-local' && inertiaFrame !== 'world') fail('inertiaFrame 必须是 body-local|world');

  let tensorLocal = null;
  let tensorWorld = null;
  let inertiaSource = 'none';
  let principalMoments = null;
  let principalAxes = null;
  let scalarAxis = null;
  let scalarAxisInertia = null;

  if (input.inertiaTensor) {
    assertMat3(input.inertiaTensor, 'telemetry.inertiaTensor');
    if (inertiaFrame === 'world') {
      tensorWorld = cloneMat3(input.inertiaTensor);
    } else {
      tensorLocal = cloneMat3(input.inertiaTensor);
    }
    inertiaSource = 'tensor';
  } else if (input.principalMoments) {
    tensorLocal = tensorFromPrincipal(input.principalMoments, input.principalAxes ?? null);
    principalMoments = cloneVec3(input.principalMoments);
    principalAxes = input.principalAxes ? input.principalAxes.map(cloneVec3) : null;
    inertiaSource = 'principal';
  } else if (input.inertia) {
    const calc = input.inertia.schema === RIGID_DYNAMICS_VERSION && input.inertia.evaluation
      ? input.inertia
      : computeInertia(input.inertia);
    if (calc.tensorCom) {
      tensorLocal = cloneMat3(calc.tensorCom);
      principalMoments = calc.com?.principalMoments ? [...calc.com.principalMoments] : null;
      principalAxes = calc.com?.principalAxes ? calc.com.principalAxes.map(cloneVec3) : null;
      inertiaSource = 'inertia-spec';
    } else if (calc.scalarAxisOnly) {
      scalarAxis = cloneVec3(calc.axis);
      scalarAxisInertia = calc.axisInertiaCom;
      inertiaSource = 'scalar-axis';
    }
  }

  let angularMomentum;
  let keRot;
  if (tensorLocal && !tensorWorld) tensorWorld = rotateTensorToWorld(tensorLocal, quaternion);
  if (tensorWorld) {
    angularMomentum = mat3MulVec(tensorWorld, angularVelocity);
    keRot = 0.5 * dot3(angularVelocity, angularMomentum);
  } else if (scalarAxis && scalarAxisInertia != null) {
    const omegaLocal = rotateVectorWorldToLocal(quaternion, angularVelocity);
    const omegaAxial = dot3(omegaLocal, scalarAxis);
    const lLocal = scale3(scalarAxis, scalarAxisInertia * omegaAxial);
    angularMomentum = rotateVectorQuat(quaternion, lLocal);
    keRot = 0.5 * scalarAxisInertia * omegaAxial * omegaAxial;
  } else {
    angularMomentum = [0, 0, 0];
    keRot = 0;
  }

  const speed = norm3(velocity);
  const momentum = scale3(velocity, mass);
  const keTrans = 0.5 * mass * speed * speed;
  const torqueTerms = [];
  pushTorqueTerm(torqueTerms, input.torque, 'torque');
  pushTorqueTerm(torqueTerms, input.torques, 'torques');
  pushTorqueTerm(torqueTerms, input.loadResult, 'loadResult');
  const torque = [0, 0, 0];
  for (const term of torqueTerms) for (let i = 0; i < 3; i++) torque[i] += term.torque[i];

  return {
    schema: RIGID_DYNAMICS_VERSION,
    mass,
    velocity,
    angularVelocity,
    speed,
    momentum,
    momentumMagnitude: norm3(momentum),
    inertiaSource,
    inertiaFrame,
    inertiaTensorLocal: tensorLocal ? cloneMat3(tensorLocal) : null,
    inertiaTensorWorld: tensorWorld ? cloneMat3(tensorWorld) : null,
    principalMoments,
    principalAxes,
    scalarAxis,
    scalarAxisInertia,
    angularMomentum,
    angularMomentumMagnitude: norm3(angularMomentum),
    angularMomentumReference: 'center-of-mass',
    keTrans,
    keRot,
    keTotal: keTrans + keRot,
    torque,
    torqueMagnitude: norm3(torque),
    torqueReference: 'center-of-mass',
    torqueTerms,
    power: dot3(torque, angularVelocity),
  };
}

// ---------- 解析对照辅助（agent-verify/解释层专用 pure functions） ----------

export function leverBalance({ forces = [], torques = [], pivot = [0, 0, 0], tolerance = 1e-9 } = {}) {
  assertVec3(pivot, 'leverBalance.pivot');
  if (!Array.isArray(forces)) fail('leverBalance.forces 必须是数组');
  if (!Array.isArray(torques)) fail('leverBalance.torques 必须是数组');
  const netMoment = [0, 0, 0];
  const moments = [];
  forces.forEach((item, i) => {
    const point = assertVec3(item.point, `forces[${i}].point`);
    const force = assertVec3(item.force ?? item.vector, `forces[${i}].force`);
    const r = sub3(point, pivot);
    const moment = cross3(r, force);
    for (let k = 0; k < 3; k++) netMoment[k] += moment[k];
    moments.push({ index: i, point: cloneVec3(point), force: cloneVec3(force), leverArm: r, moment });
  });
  const freeTorques = [];
  torques.forEach((item, i) => {
    const t = cloneVec3(assertVec3(item.torque ?? item.vector ?? item, `torques[${i}]`));
    for (let k = 0; k < 3; k++) netMoment[k] += t[k];
    freeTorques.push({ index: i, torque: t });
  });
  const residual = norm3(netMoment);
  return {
    pivot: cloneVec3(pivot),
    moments,
    freeTorques,
    netMoment,
    netTorque: cloneVec3(netMoment),
    residual,
    tolerance,
    balanced: residual <= tolerance,
  };
}

export function flywheelAcceleration({ torque, inertia, frictionTorque = 0 } = {}) {
  if (!isFiniteNumber(torque)) fail('flywheelAcceleration.torque 必须是有限 number');
  if (!isFiniteNumber(frictionTorque)) fail('flywheelAcceleration.frictionTorque 必须是有限 number');
  assertPositiveFinite(inertia, 'flywheelAcceleration.inertia');
  const torqueNet = torque - frictionTorque;
  return {
    torque,
    frictionTorque,
    torqueNet,
    inertia,
    alpha: torqueNet / inertia,
  };
}

export function rollingInclineAcceleration({ mass, radius, inertia, theta, thetaDeg, gravity = 9.81 } = {}) {
  assertPositiveFinite(mass, 'rollingInclineAcceleration.mass');
  assertPositiveFinite(radius, 'rollingInclineAcceleration.radius');
  if (!(isFiniteNumber(inertia) && inertia >= 0)) fail('rollingInclineAcceleration.inertia 必须是非负有限 number');
  const angle = theta !== undefined ? theta : (thetaDeg !== undefined ? thetaDeg * Math.PI / 180 : NaN);
  if (!isFiniteNumber(angle)) fail('rollingInclineAcceleration.theta/thetaDeg 必须给有限 number');
  assertPositiveFinite(gravity, 'rollingInclineAcceleration.gravity');
  const shapeFactor = inertia / (mass * radius * radius);
  const acceleration = gravity * Math.sin(angle) / (1 + shapeFactor);
  return {
    mass,
    radius,
    inertia,
    theta: angle,
    gravity,
    shapeFactor,
    acceleration,
    alpha: acceleration / radius,
    formula: 'a=g*sin(theta)/(1+I/(m*R^2))',
  };
}

export function atwoodMassivePulleyAcceleration({ m1, m2, inertia, radius, gravity = 9.81 } = {}) {
  assertPositiveFinite(m1, 'atwoodMassivePulleyAcceleration.m1');
  assertPositiveFinite(m2, 'atwoodMassivePulleyAcceleration.m2');
  if (!(isFiniteNumber(inertia) && inertia >= 0)) fail('atwoodMassivePulleyAcceleration.inertia 必须是非负有限 number');
  assertPositiveFinite(radius, 'atwoodMassivePulleyAcceleration.radius');
  assertPositiveFinite(gravity, 'atwoodMassivePulleyAcceleration.gravity');
  const effectiveMass = inertia / (radius * radius);
  const acceleration = (m1 - m2) * gravity / (m1 + m2 + effectiveMass);
  const alpha = acceleration / radius;
  // 正号约定：a>0 表示 m1 下降、m2 上升。
  const tension1 = m1 * (gravity - acceleration);
  const tension2 = m2 * (gravity + acceleration);
  return {
    m1,
    m2,
    inertia,
    radius,
    gravity,
    effectiveMass,
    acceleration,
    alpha,
    tension1,
    tension2,
    torqueOnPulley: (tension1 - tension2) * radius,
    signConvention: 'positive acceleration means m1 descends and m2 ascends',
    formula: 'a=(m1-m2)*g/(m1+m2+I/R^2)',
  };
}

/** Three independent vertical scales. Only geometry is illustrative; loads stay free Rapier bodies. */
export function inspectElevatorScales(plan) {
  const s=plan.elevatorScale, es=plan.entities, g=plan.gravity;
  const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-8;
  const only=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
  const fail=issue=>({issue});
  if(!only(s,['schema','v0','duration','rows'])||s.schema!==1||!Number.isFinite(g)||g<5||g>20
     ||!(Number.isFinite(s.v0)&&s.v0>=.4&&s.v0<=2)
     ||!(Number.isFinite(s.duration)&&s.duration>=.5&&s.duration<=1.5&&near(s.duration*120,Math.round(s.duration*120)))
     ||!Array.isArray(s.rows)||s.rows.length!==3||es.length!==6
     ||plan.kind||plan.joint||plan.attaches.length||plan.removals.length||plan.emFamily||plan.motion)
    return fail('理想电梯秤须是左、中、右三个独立的秤面与各一个砝码，给定竖直重力、起步速度和同一观察时长；不能混接其他装置。');
  const ids=new Set(), out=[];
  for(const [i,r] of s.rows.entries()){
    if(!only(r,['scale','load','ay'])||![r.scale,r.load].every(k=>Number.isInteger(k)&&es[k]?.type==='box'&&!ids.has(k))||
       r.scale===r.load||!Number.isFinite(r.ay)||Math.abs(r.ay)>3||(i===0?r.ay<.1:i===1?!near(r.ay,0):r.ay>-.1))
      return fail('左、中、右须各绑定独立秤面与对应砝码；加速度依次向上、零、向下，不能以速度代替加速度。');
    const scale=es[r.scale], load=es[r.load];
    if(!only(scale.given,[])||!only(load.given,['mass'])||scale.params||load.params||scale.physics||load.physics
       ||!Number.isFinite(load.given.mass)||load.given.mass<.1||load.given.mass>10||
       (i>0&&!near(load.given.mass,out[0].load.given.mass)))
      return fail('只接受同质量自由砝码；秤面/砝码的几何为示意，不接受锁定、外力、特制材料或替代接触。');
    ids.add(r.scale);ids.add(r.load);out.push({...r,scaleIdx:r.scale,loadIdx:r.load,scale,load});
  }
  return {rows:out,v0:s.v0,duration:s.duration,g,mass:out[0].load.given.mass};
}

export function validElevatorScaleDrive(s){
  return s&&typeof s==='object'&&[-1,0,1].includes(s.lane)&&
    Number.isFinite(s.v0)&&s.v0>=.4&&s.v0<=2&&Number.isFinite(s.ay)&&Math.abs(s.ay)<=3&&
    Number.isFinite(s.duration)&&s.duration>=.5&&s.duration<=1.5;
}

export function elevatorScaleY(y0,s,time) {
  const dt=Math.min(s.duration,time);
  return y0+s.v0*time+s.ay*dt*(time-.5*dt);
}

/** Dedicated two-cart push-off, not a bilateral spring oscillator. */
export function inspectCartRecoil(plan) {
  const spec=plan.cartRecoil, es=plan.entities??[], links=plan.attaches??[];
  const fail=issue=>({issue});
  if(!spec||spec.schema!==1||spec.mode!=='compression-only'||
     !Object.keys(spec).every(k=>['schema','left','right','track','compression','mode'].includes(k))||
     es.length!==3||![spec.left,spec.right,spec.track].every(i=>Number.isInteger(i)&&es[i])||
     new Set([spec.left,spec.right,spec.track]).size!==3||plan.kind||plan.joint||plan.emFamily||plan.motion||plan.removals?.length)
    return fail('两车须在唯一光滑水平轨面从静止释放，只允许中间一个无质量、只推不拉的弹簧；不能混入其他物体或约束。');
  const left=es[spec.left],right=es[spec.right],track=es[spec.track];
  const validCart=e=>{
    const g=e.given;
    return e.type==='box'&&!e.physics&&!e.params&&g.fixed===0&&g.friction===0&&
      Number.isFinite(g.mass)&&g.mass>=.5&&g.mass<=5&&Array.isArray(g.velocity)&&g.velocity.every(x=>x===0)&&
      Object.keys(g).every(k=>['fixed','friction','mass','velocity'].includes(k));
  };
  if(!validCart(left)||!validCart(right)||!(left.given.mass<right.given.mass)||track.type!=='ground'||
     track.given.fixed!==1||track.given.friction!==0||track.physics||track.params||
     !Object.keys(track.given).every(k=>['fixed','friction'].includes(k)))
    return fail('左轻右重，两车质量须保留、初速为零且可自由滑动；唯一水平轨面和车均不得有水平摩擦、推力或锁定。');
  const sp=links[0],dx=spec.compression,L=sp?.restLength,k=sp?.stiffness;
  if(links.length!==1||sp?.type!=='spring'||![sp.from,sp.to].includes(spec.left)||![sp.from,sp.to].includes(spec.right)||
     sp.damping!==0||!(Number.isFinite(L)&&L>=.30&&L<=.80&&Number.isFinite(k)&&k>=4&&k<=40&&Number.isFinite(dx)&&
       dx>=.08&&dx<=.25&&L-dx>Math.max(.08,L*.18)+.02))
    return fail('两辆车之间须恰好夹一根实际预压缩弹簧，明确正压缩量、原长、劲度、无阻尼；不能固定端、挂绳、拉伸或改写题设。');
  return {left,right,track,dx,L,k};
}

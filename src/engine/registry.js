// registry.js — 组件注册表：每种场景对象 = 几何构建 + 碰撞构建 + 参数 schema + 默认物理
// 新增对象类型只需在此登记，不写独立逻辑；schema 驱动检查器 UI 与校验。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { newId } from './scene-doc.js';
import { TRACK_POINTS, TRACK_FRAMES, TRACK_CONTACT_POINTS, TRACK_ARCLEN, TRACK_META } from '../track-curve.js';
import { getSharedMaterials } from '../materials.js'; // celestial 环复用 saturnRing（MAT-68）
import { normalizeTimeFieldSpec, timeFieldPeakVector, TIME_FIELD_LIMITS } from './em-time-field.js';
import { MAGNETIC_BOTTLE_KIND, validateMagneticBottleDefinition } from './em-magnetic-bottle.js';
import {
  PARALLEL_PLATE_CAPACITOR_KIND,
  validateParallelPlateCapacitorDefinition,
  normalizeParallelPlateCapacitorProfile,
  deriveParallelPlateCapacitor,
  expectedCapacitorHalfExtents,
} from './em-capacitor.js';
import {
  POINT_CHARGE_KIND,
  validatePointChargeDefinition,
  normalizePointChargeProfile,
  derivePointCharge,
} from './em-point-charge.js';
import { drawMathTextFit } from './math-notation.js';

const PHOTO_GATE_OUTLINE = new THREE.LineBasicMaterial({color:0xe79631});
const PHOTO_GATE_BEAM = new THREE.LineBasicMaterial({color:0xc21d57});

// ---------- 轨道：单真源 3D 螺旋错位实体 U 型凹槽（视觉与物理共用 TRACK_CONTACT_POINTS + TRACK_FRAMES） ----------
// 截面绕内圆心 P_arc = P_c + R_in·N 展开（α ∈ [-lipHalf, +lipHalf]）：
//   α=0 处凹槽内底精确落在 P_c = P_b - ballRadius·N，与单侧法向物理约束误差 = 0.000 mm；
//   槽口全程严格沿内法向 N 朝向环心/坡面上方，外实体壳与支架全部长在槽背 -N 侧，零横梁穿球路。
function buildSolidTroughGeometries(radialSegs = 16) {
  const nPts = TRACK_CONTACT_POINTS.length;
  const Rin = TRACK_META.troughInnerRadius || 0.094;
  const wallT = TRACK_META.wallThickness || 0.016;
  const Rout = Rin + wallT;
  const aMax = TRACK_META.lipHalfRad || (58 * Math.PI / 180);
  const M = Math.max(8, radialSegs);

  const inPos = [], inNor = [], inUv = [], inIdx = [];
  const outPos = [], outNor = [], outUv = [], outIdx = [];

  const totalLen = TRACK_ARCLEN[nPts - 1] || 1;
  // 预计算每站点的内外轮廓环点，复用给内凹槽、外实体壳、左右倒角唇边与两端实体封口
  const ringsIn = new Array(nPts);
  const ringsOut = new Array(nPts);

  for (let i = 0; i < nPts; i++) {
    const pc = TRACK_CONTACT_POINTS[i];
    const fr = TRACK_FRAMES[i];
    const nx = fr[3], ny = fr[4], nz = fr[5];
    const bx = fr[6], by = fr[7], bz = fr[8];
    const ax = pc[0] + nx * Rin, ay = pc[1] + ny * Rin, az = pc[2] + nz * Rin;
    const u = (TRACK_ARCLEN[i] / totalLen) * 14;
    const rIn = [], rOut = [];

    for (let j = 0; j <= M; j++) {
      const v = j / M;
      const a = -aMax + 2 * aMax * v;
      const ca = Math.cos(a), sa = Math.sin(a);
      // 从 P_arc 指向槽壁的单位径向：-ca·N + sa·B
      const dx = -ca * nx + sa * bx;
      const dy = -ca * ny + sa * by;
      const dz = -ca * nz + sa * bz;

      const ix = ax + dx * Rin, iy = ay + dy * Rin, iz = az + dz * Rin;
      const ox = ax + dx * Rout, oy = ay + dy * Rout, oz = az + dz * Rout;
      rIn.push([ix, iy, iz]);
      rOut.push([ox, oy, oz]);

      // 内表面法向朝内（指向 P_arc）= -D
      inPos.push(ix, iy, iz);
      inNor.push(-dx, -dy, -dz);
      inUv.push(u, v);

      // 外背面法向朝外 = +D
      outPos.push(ox, oy, oz);
      outNor.push(dx, dy, dz);
      outUv.push(u, v);
    }
    ringsIn[i] = rIn;
    ringsOut[i] = rOut;
  }

  const stride = M + 1;
  for (let i = 0; i < nPts - 1; i++) {
    const base = i * stride, next = (i + 1) * stride;
    for (let j = 0; j < M; j++) {
      // 内表面：E_j × T = +N（内法向）→ (a, a+1, b)
      inIdx.push(base + j, base + j + 1, next + j);
      inIdx.push(base + j + 1, next + j + 1, next + j);
      // 外背面：T × E_j = -N（外法向）→ (a, b, a+1)
      outIdx.push(base + j, next + j, base + j + 1);
      outIdx.push(next + j, next + j + 1, base + j + 1);
    }
  }

  // 左右倒角唇边（连接内槽口与外槽口，封成实体厚壁 U 型槽）
  const pushQuad = (p0, p1, p2, p3, nrm) => {
    const k = outPos.length / 3;
    outPos.push(...p0, ...p1, ...p2, ...p3);
    outNor.push(...nrm, ...nrm, ...nrm, ...nrm);
    outUv.push(0, 0, 1, 0, 1, 1, 0, 1);
    outIdx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const saMax = Math.sin(aMax), caMax = Math.cos(aMax);
  for (let i = 0; i < nPts - 1; i++) {
    const fr = TRACK_FRAMES[i];
    const nx = fr[3], ny = fr[4], nz = fr[5];
    const bx = fr[6], by = fr[7], bz = fr[8];
    // 右唇 (+aMax)：法向 = +saMax·N + caMax·B，缠绕 (in_i, out_i, out_{i+1}, in_{i+1})
    const nR = [saMax * nx + caMax * bx, saMax * ny + caMax * by, saMax * nz + caMax * bz];
    pushQuad(ringsIn[i][M], ringsOut[i][M], ringsOut[i + 1][M], ringsIn[i + 1][M], nR);
    // 左唇 (-aMax)：法向 = +saMax·N - caMax·B，缠绕 (out_i, in_i, in_{i+1}, out_{i+1})
    const nL = [saMax * nx - caMax * bx, saMax * ny - caMax * by, saMax * nz - caMax * bz];
    pushQuad(ringsOut[i][0], ringsIn[i][0], ringsIn[i + 1][0], ringsOut[i + 1][0], nL);
  }

  // 起点与终点 U 型实体端面封口
  const nStart = [-TRACK_FRAMES[0][0], -TRACK_FRAMES[0][1], -TRACK_FRAMES[0][2]];
  const nEnd = [TRACK_FRAMES[nPts - 1][0], TRACK_FRAMES[nPts - 1][1], TRACK_FRAMES[nPts - 1][2]];
  for (let j = 0; j < M; j++) {
    pushQuad(ringsIn[0][j], ringsOut[0][j], ringsOut[0][j + 1], ringsIn[0][j + 1], nStart);
    pushQuad(ringsIn[nPts - 1][j], ringsIn[nPts - 1][j + 1], ringsOut[nPts - 1][j + 1], ringsOut[nPts - 1][j], nEnd);
  }

  const mkGeo = (pos, nor, uv, idx) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };
  return {
    innerGeo: mkGeo(inPos, inNor, inUv, inIdx),
    outerGeo: mkGeo(outPos, outNor, outUv, outIdx),
  };
}

let _troughGeosCache = null;
function getSolidTroughGeometries() {
  if (!_troughGeosCache) _troughGeosCache = buildSolidTroughGeometries(16);
  return _troughGeosCache;
}

// 弹簧螺旋几何（按圈距生成缓存，键=圈数）：单位高度 [-0.5, +0.5] 螺旋管 + 两端轴向居中过渡钩 + 贴面端座环。
// _syncLinks 按实际表面端距 scale.y 拉伸/压缩渲染：短/长弹簧均有清晰可数圈距，压缩 50%+ 时圈距肉眼明显压密。
const _springCoilCache = new Map();
const SPRING_COIL_PITCH = 0.105;    // 基准自然圈距 10.5cm（1.55m 弹簧 ≈ 15 圈，每圈清晰可读）
function springCoilGeometryForLength(restLength) {
  const coils = Math.min(48, Math.max(5, Math.round(Math.max(0.1, restLength) / SPRING_COIL_PITCH)));
  if (_springCoilCache.has(coils)) return _springCoilCache.get(coils);
  const N = Math.min(900, coils * 24);
  const R = 0.042;
  const pts = [];
  // 两端用 4% 长度平滑收拢到中心轴线 (0, ±0.5, 0)，使弹簧端点居中贴合被连体表面而非悬空断头
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const endFade = t < 0.035 ? (t / 0.035) : (t > 0.965 ? ((1 - t) / 0.035) : 1);
    const rad = R * (endFade * endFade * (3 - 2 * endFade));
    const a = t * coils * 2 * Math.PI;
    pts.push(new THREE.Vector3(Math.cos(a) * rad, t - 0.5, Math.sin(a) * rad));
  }
  const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(1400, N + 24), 0.0082, 8, false);
  _springCoilCache.set(coils, coil);
  return coil;
}

// 实体可用材质（键与 materials.js 返回对象一致）
export const MATERIAL_OPTIONS = [
  { key: 'marble', label: '大理石' },
  { key: 'wood', label: '橡木' },
  { key: 'chrome', label: '铬钢' },
  { key: 'steelDark', label: '暗钢' },
  { key: 'kleinBlue', label: '克莱因蓝铝' },
  { key: 'signalOrange', label: '博朗信号橙' },
  { key: 'titanium', label: '精密暗钛' },
  { key: 'rubber', label: '橡胶' },
  { key: 'mattePlastic', label: '哑光塑料' }, // MAT-75
  { key: 'chalk', label: '粉笔' },            // MAT-75
  { key: 'brass', label: '黄铜' },
  { key: 'ice', label: '冰' },                // U-MAT：近无摩擦低弹（高速滑行/冰面斜面题型）
  { key: 'sun', label: '恒星' },
  { key: 'saturn', label: '土星' },
  { key: 'jupiter', label: '木星' },          // MAT-67
  { key: 'mars', label: '火星' },             // MAT-67
];

// U-MAT：材质→物理预设（摩擦系数 μ / 恢复系数 e / 密度 ρ kg/m³）——教学惯例+常见实测档位。
// 换材质自动套用：视觉材质与物理行为同源（用户点单「材质要影响物体的表现」）；
// 预设是起点不是锁——文档只存 μ/e/mass，套用后仍可逐项手改
export const MAT_PHYS = {
  chrome: { mu: 0.25, e: 0.60, rho: 7800 },    // 铬钢
  steelDark: { mu: 0.30, e: 0.50, rho: 7850 }, // 暗钢
  kleinBlue: { mu: 0.26, e: 0.65, rho: 2700 }, // 阳极氧化铝
  signalOrange: { mu: 0.32, e: 0.60, rho: 1420 }, // 工业工程漆件
  titanium: { mu: 0.28, e: 0.58, rho: 4500 },  // 精密钛合金
  wood: { mu: 0.45, e: 0.35, rho: 600 },       // 橡木
  rubber: { mu: 0.90, e: 0.85, rho: 1100 },    // 橡胶
  marble: { mu: 0.40, e: 0.55, rho: 2700 },    // 大理石
  mattePlastic: { mu: 0.40, e: 0.40, rho: 1150 },
  chalk: { mu: 0.60, e: 0.20, rho: 2200 },
  brass: { mu: 0.30, e: 0.50, rho: 8500 },
  ice: { mu: 0.03, e: 0.10, rho: 917 },
};

// U-MAT：标准几何体按参数求体积（m³），供换材质按 ρV 重算质量；非标准形状返回 null（只套 μ/e）
export function volumeOf(typeId, params) {
  const p = params || {};
  if (typeId === 'sphere') return (4 / 3) * Math.PI * Math.pow(p.radius ?? 0.15, 3);
  if (typeId === 'box') return (p.sx ?? 0.3) * (p.sy ?? 0.3) * (p.sz ?? 0.3);
  if (typeId === 'cylinder') return Math.PI * Math.pow(p.radius ?? 0.12, 2) * (p.height ?? 0.3);
  return null;
}

export const BODY_OPTIONS = [
  { key: 'dynamic', label: '动态' },
  { key: 'fixed', label: '固定' },
  { key: 'none', label: '仅视觉' },
];

function defaultPhysics(body, mass) {
  return {
    body,
    mass,                                   // kg（dynamic 有效）
    friction: 0.4,
    restitution: 0.2,
    linvel: [0, 0, 0],                      // m/s，reset 时注入
    angvel: [0, 0, 0],                      // rad/s
    linDamping: 0.05,
    angDamping: 0.05,
    gravityScale: 1,
  };
}

// ---------- 斜坡：三角棱柱（高墙在 -x，坡面向 +x 下落） ----------
function wedgeGeometry(L, H, W) {
  const shape = new THREE.Shape();
  shape.moveTo(-L / 2, 0);
  shape.lineTo(L / 2, 0);
  shape.lineTo(-L / 2, H);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false });
  g.translate(0, 0, -W / 2);
  return g;
}
function wedgePoints(L, H, W) {
  return new Float32Array([
    -L / 2, 0, -W / 2, L / 2, 0, -W / 2, -L / 2, H, -W / 2,
    -L / 2, 0, W / 2, L / 2, 0, W / 2, -L / 2, H, W / 2,
  ]);
}

// ---------- 曲面族（B5/MOD-581~583）：接触式曲面——真实法向力（凹面压紧/凸面可脱离），
// 与 track 的中心线解析约束互补。渲染 BufferGeometry 与 Rapier trimesh 碰撞体由同一份
// 网格数据生成（几何/物理永不两张皮），computeVertexNormals 沿曲线平滑着色。 ----------

// 幂律剖面 y=H·(1-u)^p：p=1 直楔（同斜坡）、p>1 凹面（底端渐平，N>mg·cosθ）、
// p<1 凸面（拱顶，v²>g/κ 时脱离——脱离临界本身是教学点）
function curvedProfile(L, H, p, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push([-L / 2 + u * L, H * Math.pow(1 - u, p)]);
  }
  return pts;
}

// 曲面坡道网格：顶面条带（共享顶点→沿曲线平滑着色）+ 两侧壁 + 底面（顶点复制→边缘锐利）
function curvedMeshData(L, H, W, p, SEG = 16) {
  const prof = curvedProfile(L, H, p, SEG);
  const n = prof.length;
  const verts = [];
  const idx = [];
  for (let i = 0; i < n; i++) verts.push(prof[i][0], prof[i][1], -W / 2, prof[i][0], prof[i][1], W / 2);
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
    idx.push(a, b, d, a, d, c);                   // 朝 +y（下降坡法线偏 +x）
  }
  // 两侧壁：竖直面从 y=0 到剖面线；顶端首段即后墙（同楔体高墙）
  let wb = verts.length / 3;
  for (let i = 0; i < n; i++) verts.push(prof[i][0], prof[i][1], -W / 2, prof[i][0], 0, -W / 2);
  for (let i = 0; i < n - 1; i++) {
    if (prof[i][1] < 1e-5 && prof[i + 1][1] < 1e-5) continue;   // 底端零面积段（退化=求解器毒药）
    const t0 = wb + i * 2, b0 = t0 + 1, t1 = t0 + 2, b1 = t0 + 3;
    idx.push(b0, t0, t1, b0, t1, b1);             // 朝 −z
  }
  wb = verts.length / 3;
  for (let i = 0; i < n; i++) verts.push(prof[i][0], prof[i][1], W / 2, prof[i][0], 0, W / 2);
  for (let i = 0; i < n - 1; i++) {
    if (prof[i][1] < 1e-5 && prof[i + 1][1] < 1e-5) continue;
    const t0 = wb + i * 2, b0 = t0 + 1, t1 = t0 + 2, b1 = t0 + 3;
    idx.push(t0, b0, b1, t0, b1, t1);             // 朝 +z（镜像绕向）
  }
  const bb = verts.length / 3;
  verts.push(-L / 2, 0, -W / 2, L / 2, 0, -W / 2, -L / 2, 0, W / 2, L / 2, 0, W / 2);
  idx.push(bb, bb + 1, bb + 3, bb, bb + 3, bb + 2);   // 朝 −y
  return { verts: new Float32Array(verts), idx: new Uint32Array(idx) };
}

// 球冠碗面：碗底 y=0、碗缘 y=D（几何恒等式 Rs=(R²+D²)/2D）；内表面朝腔内上方，
// 小球微幅震荡等效摆长 Rs−r → T≈2π√((Rs−r)/g)，曲面版单摆
function bowlMeshData(R, D, K = 28, M = 7) {
  D = Math.min(D, R * 0.88);                      // 球冠深度上限≈赤道（D>R 无解，钳制）
  const Rs = (R * R + D * D) / (2 * D);
  const phiRim = Math.asin(Math.min(1, R / Rs));
  const verts = [];
  for (let j = 0; j < M; j++) {                   // M 环带（不生成顶点环）+ 1 个顶点扇心
    const phi = phiRim * (1 - j / M);
    const rr = Rs * Math.sin(phi), y = Rs * (1 - Math.cos(phi));
    for (let k = 0; k < K; k++) {
      const th = (k / K) * Math.PI * 2;
      verts.push(rr * Math.cos(th), y, rr * Math.sin(th));
    }
  }
  const apex = verts.length / 3;                  // 碗底单顶点（y=0）：退化三角形是求解器毒药
  verts.push(0, 0, 0);
  const idx = [];
  for (let j = 0; j < M - 1; j++) {
    for (let k = 0; k < K; k++) {
      const k1 = (k + 1) % K;
      const a = j * K + k, b = (j + 1) * K + k, c = (j + 1) * K + k1, d = j * K + k1;
      idx.push(a, b, c, a, c, d);                 // 内表面法线朝腔内（j+1 环更矮更靠轴）
    }
  }
  for (let k = 0; k < K; k++) {                   // 底扇：环 M-1 → 顶点（绕向同带面，B5 推导）
    const k1 = (k + 1) % K;
    const a = (M - 1) * K + k, d = (M - 1) * K + k1;
    idx.push(a, apex, d);
  }
  return { verts: new Float32Array(verts), idx: new Uint32Array(idx), Rs };
}

// 波浪路面：双频正弦叠加（纵向主波 × 横向 0.7 倍频相位差调制）——单一波纹是圆柱滚筒，
// 叠加才有「不规则地形」感；最大坡度≈atan(2π·波幅/波长·1.35)
function waveFloorMeshData(sx, sz, lambda, amp, NX = 96, NZ = 16) {
  const sy = 0.12;
  const hAt = (x, z) => amp * Math.sin((x / lambda) * Math.PI * 2)
    * (1 + 0.35 * Math.sin((z / (lambda * 0.7)) * Math.PI * 2 + 1.3));
  const verts = [];
  for (let i = 0; i <= NX; i++) {
    const x = -sx / 2 + (i / NX) * sx;
    for (let k = 0; k <= NZ; k++) {
      const z = -sz / 2 + (k / NZ) * sz;
      verts.push(x, hAt(x, z), z);
    }
  }
  const idx = [];
  const gid = (i, k) => i * (NZ + 1) + k;
  for (let i = 0; i < NX; i++) {
    for (let k = 0; k < NZ; k++) {
      const a = gid(i, k), b = gid(i, k + 1), c = gid(i + 1, k + 1), d = gid(i + 1, k);
      idx.push(a, b, c, a, c, d);                 // 朝 +y
    }
  }
  // 四侧裙边（顶缘 → y=−sy 底缘，顶点复制保顶缘法线 crisp）；绕向按各边朝向推导
  const edges = [
    { along: 'x', fixed: 0, dir: 1 },             // z=−sz/2 → 朝 −z
    { along: 'x', fixed: NZ, dir: -1 },           // z=+sz/2 → 朝 +z
    { along: 'z', fixed: 0, dir: -1 },            // x=−sx/2 → 朝 −x
    { along: 'z', fixed: NX, dir: 1 },            // x=+sx/2 → 朝 +x
  ];
  for (const e of edges) {
    const n = e.along === 'x' ? NX + 1 : NZ + 1;
    const base = verts.length / 3;
    for (let t = 0; t < n; t++) {
      let x, z;
      if (e.along === 'x') { x = -sx / 2 + (t / NX) * sx; z = -sz / 2 + (e.fixed / NZ) * sz; }
      else { x = -sx / 2 + (e.fixed / NX) * sx; z = -sz / 2 + (t / NZ) * sz; }
      verts.push(x, hAt(x, z), z, x, -sy, z);
    }
    for (let t = 0; t < n - 1; t++) {
      const t0 = base + t * 2, b0 = t0 + 1, t1 = t0 + 2, b1 = t0 + 3;
      if (e.dir > 0) idx.push(b0, t0, t1, b0, t1, b1);
      else idx.push(t0, b0, b1, t0, b1, t1);
    }
  }
  const bb = verts.length / 3;
  verts.push(-sx / 2, -sy, -sz / 2, sx / 2, -sy, -sz / 2, -sx / 2, -sy, sz / 2, sx / 2, -sy, sz / 2);
  idx.push(bb, bb + 1, bb + 3, bb, bb + 3, bb + 2);
  return { verts: new Float32Array(verts), idx: new Uint32Array(idx) };
}


// 共享视觉件材质（MAT-2/3/4 + PER-42）：灯泡按档位模块级共享，永不单独 dispose。
// O-005 第二批：辐条/旗面/导轨/轨道槽面不再用未参数化纯色材质。能直接用材质库的
// 直接用库实例；需要独立色调的精密金属件用 steelDark 克隆一次并复用——克隆共享同一组
// 程序化拉丝 roughness/normal 纹理对象，因此 qTier 换档仍由 materials.js 单一入口降级。
const BULB_MAT = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffc880, emissiveIntensity: 0.9, roughness: 0.4 });

let _instrumentSurfaceMats = null;
function _cloneInstrumentMetal(src, name, color, roughness, normalScale, anisotropy) {
  const m = src.clone();
  m.name = name;
  m.color.setHex(color);
  m.roughness = roughness;          // roughnessMap 与该标量相乘；拉丝纹仍控制微表面变化
  if (m.normalScale) m.normalScale.set(normalScale, normalScale);
  m.anisotropy = anisotropy;
  m.userData.o005InstrumentSurface = true;
  m.userData.o005SharedProceduralMaps = !!(m.roughnessMap && m.normalMap);
  return m;
}
function instrumentSurfaceMaterials(fallback) {
  const lib = getSharedMaterials();
  if (!lib || !lib.steelDark) {
    return {
      trackInner: fallback, trackOuter: fallback, lipTrim: fallback,
      stand: fallback, rail: fallback, spoke: fallback, flag: fallback, axle: fallback,
    };
  }
  if (!_instrumentSurfaceMats) {
    const trackInner = _cloneInstrumentMetal(lib.steelDark, 'o005-track-inner-ground-steel', 0xd4dbe4, 0.74, 0.12, 0.56);
    trackInner.envMapIntensity = 1.08;
    const trackOuter = _cloneInstrumentMetal(lib.titanium || lib.steelDark, 'o005-track-outer-titanium', 0x5c6776, 0.94, 0.20, 0.62);
    trackOuter.envMapIntensity = 1.02;
    const lipTrim = _cloneInstrumentMetal(lib.steelDark, 'o005-track-lip-machined-steel', 0x3b4452, 0.82, 0.15, 0.72);
    lipTrim.envMapIntensity = 1.12;
    // 转台辐条沿用木纹/粗糙度/法线链路，但乘以深色染料保持黄铜盘上的旋转可读性；
    // 直接用白色乘数的库 wood 会把小截面辐条洗成浅粉米色。
    const spoke = (lib.wood || lib.mattePlastic || lib.steelDark).clone();
    spoke.name = 'o005-spoke-dark-oak';
    spoke.color.setHex(0x4a2b1c);
    spoke.userData.o005InstrumentSurface = true;
    spoke.userData.o005SharedProceduralMaps = !!(spoke.roughnessMap && (spoke.normalMap || spoke.map));
    _instrumentSurfaceMats = { trackInner, trackOuter, lipTrim, spoke };
  }
  return {
    ..._instrumentSurfaceMats,
    stand: lib.steelDark || fallback,
    rail: lib.steelDark || fallback,
    spoke: _instrumentSurfaceMats.spoke || fallback,
    flag: lib.signalOrange || fallback,
    axle: lib.steelDark || fallback,
  };
}

// ---------- 传送带：带面人字纹（RUN-2 运动方向可见性） ----------
// 基底 128×64 暗胶面 + 琥珀人字纹（指向 +x 输运方向，应用主题强调色——远距离也可读）；
// RepeatWrapping 沿 x 平铺，runtime 每步按带速滚动 offset（带停纹停，速度方向一眼可读）。
// 克隆共享底图，offset 独立。
let _beltTexBase = null;
function beltTexture() {
  if (!_beltTexBase) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#1c1d20';
    g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#c99b4a';
    g.lineWidth = 7;
    g.lineCap = 'round';
    for (const cx of [24, 88]) {   // 人字纹：两道折线指向 +x（输运方向）
      g.beginPath();
      g.moveTo(cx - 10, 12); g.lineTo(cx + 8, 32); g.lineTo(cx - 10, 52);
      g.stroke();
    }
    _beltTexBase = new THREE.CanvasTexture(c);
    _beltTexBase.wrapS = _beltTexBase.wrapT = THREE.RepeatWrapping;
    _beltTexBase.colorSpace = THREE.SRGBColorSpace;
  }
  const tex = _beltTexBase.clone();
  tex.needsUpdate = true;
  return tex;
}

// MAT-90：灯泡按亮度三档预建共享 clone（暗 <2 / 中 2~8 / 亮 >8，emissive 0.35/0.9/1.6），
// lightGroup 构造时按 params.intensity 选挂 —— 仍为模块级共享，不回到每实例一份
const BULB_MAT_DIM = BULB_MAT.clone();
BULB_MAT_DIM.emissiveIntensity = 0.35;   // 暗档：余温微光
const BULB_MAT_BRIGHT = BULB_MAT.clone();
BULB_MAT_BRIGHT.emissiveIntensity = 1.6; // 亮档：灼目高亮
function bulbMatFor(intensity) {
  if (intensity < 2) return BULB_MAT_DIM;
  if (intensity > 8) return BULB_MAT_BRIGHT;
  return BULB_MAT; // 中档即原共享实例（0.9）
}

// 蚀刻金属厘米刻度尺贴图（与世界米/厘米严格 1:1 同源；按贴片真实宽高比补偿字体横向缩放防拉伸）
function buildScaleRulerTexture(lengthM, stripH, zeroLocalX = 0) {
  if (typeof document === 'undefined') return null;
  const W = 2048, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  // 拉丝阳极氧化铝底面（克制 Braun/Dieter Rams 精密教具质感）
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#eceae3');
  grad.addColorStop(0.5, '#e2dfd7');
  grad.addColorStop(1, '#d6d2c9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // 细微金属拉丝横纹
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let y = 4; y < H; y += 6) ctx.fillRect(0, y, W, 1);
  // 上下精密边线
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, W, 3);
  ctx.fillRect(0, H - 3, W, 3);

  const halfL = lengthM * 0.5;
  const cmMin = Math.ceil((-halfL - zeroLocalX) * 100);
  const cmMax = Math.floor((halfL - zeroLocalX) * 100);
  const xToPx = (xLocal) => ((xLocal + halfL) / lengthM) * W;
  const meshAspect = lengthM / Math.max(stripH, 0.01);
  const textScaleX = Math.max(0.22, Math.min(1.0, (W / H) / meshAspect));

  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (let cm = cmMin; cm <= cmMax; cm++) {
    if (cm % 5 !== 0) continue;
    const xLocal = zeroLocalX + cm / 100;
    const px = xToPx(xLocal);
    if (px < 10 || px > W - 10) continue;
    const isZero = cm === 0;
    const isMajor = cm % 20 === 0;
    const isMed = cm % 10 === 0;
    const tickH = isZero ? 54 : (isMajor ? 44 : (isMed ? 30 : 18));
    ctx.strokeStyle = isZero ? '#ea580c' : (isMajor ? '#18181b' : '#475569');
    ctx.lineWidth = isZero ? 3.5 : (isMajor ? 2.2 : 1.4);
    ctx.beginPath();
    ctx.moveTo(px, 3);
    ctx.lineTo(px, 3 + tickH);
    ctx.stroke();

    if (isMajor) {
      ctx.save();
      ctx.translate(px, H - 10);
      ctx.scale(textScaleX, 1);
      ctx.fillStyle = isZero ? '#c2410c' : '#18181b';
      ctx.font = isZero ? '700 54px "Cascadia Code", Consolas, monospace' : '700 46px "Cascadia Code", Consolas, monospace';
      const lbl = isZero ? '0 cm' : String(cm);
      ctx.fillText(lbl, 0, 0);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// O-005 边缘处理：教学 box 保留与 collider 相同的外接尺寸，只做 4mm 级视觉倒角。
// 半径受最小半边钳制；过薄/过小对象回退普通 BoxGeometry，绝不让视觉包络超过物理包络。
function visualBoxGeometry(sx, sy, sz) {
  const halfMin = Math.min(sx, sy, sz) / 2;
  const radius = Math.min(0.004, halfMin * 0.22);
  if (!(radius > 0.0007)) return new THREE.BoxGeometry(sx, sy, sz);
  return new RoundedBoxGeometry(sx, sy, sz, 2, radius);
}

// ---------- O-007 Batch-1A：匀强电磁场区域 ----------
// 场区域不是力学几何体：registry 只负责数据形状、可编辑参数与克制可视化；
// 不创建碰撞体/质量，不在此处采样 E/B 或推进带电粒子（求解权仍归 runtime 下一批）。
const FIELD_DEFAULT_PARAMS = Object.freeze({
  schema: 1,
  field: 'electric',
  vector: [50, 0, 0],
  bounds: { shape: 'box', halfExtents: [1, 1, 1], center: [0, 1, 0] },
  enabled: true,
});

function _vec3OrNull(v) {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const a = v.map((x) => Number(x));
  return a.every(Number.isFinite) ? a : null;
}
function _positiveVec3OrNull(v) {
  const a = _vec3OrNull(v);
  return a && a.every((x) => x > 0) ? a : null;
}
function _jsonCloneOrSelf(v) {
  if (v === undefined) return undefined;
  try { return JSON.parse(JSON.stringify(v)); } catch { return v; }
}

// 兼容 authoring/测试里常见的扁平 halfExtents/center 写法；输出始终是 R10 冻结的
// params={schema,field,vector,bounds:{shape,halfExtents,center?},enabled} 规范化形状。
// 注意：这不是题面严格校验器（parse-schema 仍负责非法输入原子拒绝），只是 UI/自由搭建
// 建文档时把合法输入收敛到唯一机读形状，避免同一区域出现两套尺寸键。
export function normalizeFieldComponentParams(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const b0 = src.bounds && typeof src.bounds === 'object' && !Array.isArray(src.bounds) ? src.bounds : {};
  let halfExtents = _positiveVec3OrNull(src.halfExtents)
    || _positiveVec3OrNull(b0.halfExtents)
    || [...FIELD_DEFAULT_PARAMS.bounds.halfExtents];
  const profileCenter = _vec3OrNull(src.profile?.center);
  const center = _vec3OrNull(src.center) || _vec3OrNull(b0.center) || (src.profile?.kind === POINT_CHARGE_KIND ? profileCenter : null);
  const isPointCharge = src.profile?.kind === POINT_CHARGE_KIND;
  // P0：pointCharge 不得把恶意输入“修正”成合法物理。vector/bounds/profile 的错误
  // 形状必须保留并由 validator 打 profileError；只有缺省输入才可补零占位/allSpace。
  const srcVectorVec = _vec3OrNull(src.vector);
  const vector0 = isPointCharge
    ? (src.vector === undefined
      ? [0, 0, 0]                       // 缺省才可补合法零占位
      : (srcVectorVec ? [...srcVectorVec] : _jsonCloneOrSelf(src.vector)))   // 错误类型必须原样留证
    : (srcVectorVec || [...FIELD_DEFAULT_PARAMS.vector]);
  const hasBottleProfile = src.profile !== undefined;
  // 磁瓶 vector 是物理真源，不做斜轴投影/零向量替换；pointCharge vector 只是精确零占位。
  let vector = hasBottleProfile ? vector0
    : (Math.hypot(...vector0) > 1e-12 ? vector0 : [...FIELD_DEFAULT_PARAMS.vector]);
  let pointChargeBounds = null;
  if (isPointCharge) {
    if (src.bounds !== undefined) {
      // null/string/array 都是 authoring 错误，不是“未填写”。错误类型原样保留给 validator；
      // 只有合法对象才深拷贝成机读 bounds，缺省对象则由 profileCenter 补齐。
      pointChargeBounds = (src.bounds && typeof src.bounds === 'object' && !Array.isArray(src.bounds))
        ? JSON.parse(JSON.stringify(src.bounds))
        : _jsonCloneOrSelf(src.bounds);
    } else if (_positiveVec3OrNull(src.halfExtents)) {
      pointChargeBounds = { shape: 'box', halfExtents: [...halfExtents] };
    } else {
      pointChargeBounds = { shape: 'allSpace' };
    }
    if (pointChargeBounds && typeof pointChargeBounds === 'object' && !Array.isArray(pointChargeBounds)
      && !pointChargeBounds.center && profileCenter) pointChargeBounds.center = [...profileCenter];
  }
  const wantsBottle = src.field === 'magnetic' && src.profile && typeof src.profile === 'object' && src.profile.kind === MAGNETIC_BOTTLE_KIND;
  const out = {
    schema: 1,
    field: src.field === 'magnetic' ? 'magnetic' : 'electric',
    vector,
    bounds: isPointCharge ? pointChargeBounds : { shape: 'box', halfExtents },
    enabled: src.enabled !== false,
  };
  if (hasBottleProfile) {
    out.profile = JSON.parse(JSON.stringify(src.profile));
    if (src.profile?.kind === POINT_CHARGE_KIND) {
      // 原子严格口径：保留用户/Agent 给出的 vector、bounds 与 profile 全键，
      // 用同一份错误形状做校验。合法输入可规范化数值类型；非法输入绝不能被
      // 静默改成 zero/allSpace 或丢掉 cutoffRadius 后继续按另一套物理运行。
      const pcRaw = JSON.parse(JSON.stringify(src.profile));
      const pc0 = normalizePointChargeProfile(src.profile);
      const vp = validatePointChargeDefinition(pc0, {
        fieldKind: out.field,
        vector: out.vector,
        bounds: out.bounds,
        cap: out.field === 'magnetic' ? 10 : 1e6,
      });
      // 合法规范化仍需满足 validator；若原始对象私塞未知键，pcRaw 会让错误显式保留。
      const candidate = { ...pcRaw, ...pc0 };
      const vpRaw = validatePointChargeDefinition(candidate, {
        fieldKind: out.field,
        vector: out.vector,
        bounds: out.bounds,
        cap: out.field === 'magnetic' ? 10 : 1e6,
      });
      out.profile = candidate;
      const errs = vpRaw.errors.length ? vpRaw.errors : vp.errors;
      if (errs.length) out.profileError = errs.join('；');
    } else if (src.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND) {
      // 电容器几何/电压是唯一权威：合法核心参数一出现就重建派生 vector 与板间盒。
      // 非法输入保留原 profile + profileError 供 UI 明示，runtime fail-closed，绝不猜补。
      const cp0 = normalizeParallelPlateCapacitorProfile(src.profile);
      const halfCap = expectedCapacitorHalfExtents(cp0);
      if (halfCap) {
        halfExtents = halfCap;
        out.bounds.halfExtents = [...halfCap];
      }
      const dc = deriveParallelPlateCapacitor(cp0);
      if (dc) {
        vector = [...dc.fieldVector];
        out.vector = [...dc.fieldVector];
      }
      const vc = validateParallelPlateCapacitorDefinition(src.profile, {
        fieldKind: out.field,
        vector,
        bounds: { shape: 'box', halfExtents, center },
        cap: out.field === 'magnetic' ? 10 : 1e6,
      });
      if (vc.errors.length) out.profileError = vc.errors.join('；');
      else out.profile = cp0;
    } else {
      const vp = validateMagneticBottleDefinition(src.profile, {
        fieldKind: out.field,
        vector,
        bounds: { shape: 'box', halfExtents, center },
        cap: out.field === 'magnetic' ? 10 : 1e6,
      });
      if (vp.errors.length) out.profileError = vp.errors.join('；');
      else out.profile = vp.profile;
    }
  }
  // 时间依赖是自由搭建/UI 的规范化数据形状：只要 time 对象出现，就把它补全为
  // 唯一权威的时间场描述，并把 vector 同步为 amplitude×direction 的峰值向量。
  // parse-schema 对 Agent/题面输入仍坚持显式自洽、非法整条拒绝；这里补默认值
  // 是为了 nested inspector 只改一个单元格时也能生成可运行场景；非法结果保留为 time+timeError 的错误形状。
  if (!hasBottleProfile && src.time && typeof src.time === 'object' && !Array.isArray(src.time)) {
    const cap = out.field === 'magnetic' ? 10 : 1e6;
    const n0 = Math.hypot(...vector) || 1;
    const baseDir = vector.map((x) => x / n0);
    const tsrc = src.time;
    const pickNum = (v, fallback, min = -Infinity, max = Infinity) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
    };
    const direction = _vec3OrNull(tsrc.direction) || baseDir;
    const dn = Math.hypot(...direction) || 1;
    const fHz = pickNum(tsrc.frequencyHz ?? tsrc.frequency, undefined, 0, TIME_FIELD_LIMITS.frequencyHzMax);
    // canonical spec 同时缓存 frequencyHz 与 angularFrequency；UI 编辑频率时旧缓存
    // 必然短暂不一致。registry 规范化以可编辑的 frequencyHz 为权威并重建派生 ω；
    // 只有频率缺省时才接受手写的 angularFrequency。严格双源自洽校验仍留在 parse-schema。
    const wIn = fHz == null
      ? pickNum(tsrc.angularFrequency ?? tsrc.omega, undefined, 0, TIME_FIELD_LIMITS.angularFrequencyMax)
      : undefined;
    const specIn = {
      waveform: tsrc.waveform ?? 'sine',
      frequencyHz: fHz,
      angularFrequency: wIn,
      phase: pickNum(tsrc.phase, 0, -TIME_FIELD_LIMITS.phaseMax, TIME_FIELD_LIMITS.phaseMax),
      amplitude: pickNum(tsrc.amplitude, Math.min(n0, cap), 0, cap),
      direction: direction.map((x) => x / dn),
    };
    if (specIn.frequencyHz == null && specIn.angularFrequency == null) specIn.frequencyHz = 1;
    const nt = normalizeTimeFieldSpec(specIn, cap);
    if (nt.spec) {
      out.time = nt.spec;
      vector = timeFieldPeakVector(nt.spec);
      out.vector = vector;
    } else {
      // 非法 time 绝不能被静默抹成静态场：保留原始错误形状并显式打 timeError。
      // 正常 inspector 会先原子试规范化并拒绝提交；此分支主要服务导入/脚本构造的坏文档，
      // 让 UI/runtime 能显示「时间场非法且已禁用」，而不是假装它从来只是静态场。
      out.time = JSON.parse(JSON.stringify(tsrc));
      out.timeError = nt.errors.join('；') || 'time 参数非法';
    }
  }
  if (src.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND && src.time && typeof src.time === 'object' && !Array.isArray(src.time)) {
    // 静电平行板切片不把交变调制当同一物理模型；保留错误形状供 UI/runtime 显式禁用。
    out.time = JSON.parse(JSON.stringify(src.time));
    out.timeError = '平行板电容器 profile 只支持静态场；时间交变不属于本切片';
    out.profileError = [out.profileError, '平行板电容器不支持时间交变调制'].filter(Boolean).join('；');
  }
  if (src.profile?.kind === POINT_CHARGE_KIND && src.time && typeof src.time === 'object' && !Array.isArray(src.time)) {
    out.time = JSON.parse(JSON.stringify(src.time));
    out.timeError = 'pointCharge 静态源电荷 profile 不支持时间交变调制';
    out.profileError = [out.profileError, 'pointCharge 不支持时间交变调制'].filter(Boolean).join('；');
  }
  if (wantsBottle && src.time && typeof src.time === 'object' && !Array.isArray(src.time)) {
    // 时间变化磁场必然伴随感应电场；本切片故意不实现那条 Maxwell 耦合链。
    // 保留错误形状并让 runtime 禁用贡献，绝不能静默退化成“只有 B(t) 的伪物理”。
    out.time = JSON.parse(JSON.stringify(src.time));
    out.timeError = '连续二次磁瓶不支持时间交变调制：时变磁场缺少感应电场通道';
    out.profileError = [out.profileError, '连续二次磁瓶不支持时间交变调制'].filter(Boolean).join('；');
  }
  if (center && !isPointCharge) out.bounds.center = center;
  else if (center && isPointCharge && out.bounds && typeof out.bounds === 'object' && !Array.isArray(out.bounds) && !out.bounds.center) out.bounds.center = center;
  return out;
}

const _FIELD_UNIT_BOX = new THREE.BoxGeometry(2, 2, 2);
const _FIELD_UNIT_EDGES = new THREE.EdgesGeometry(_FIELD_UNIT_BOX);
const _FIELD_SHAFT_GEO = new THREE.CylinderGeometry(1, 1, 1, 8);
const _FIELD_HEAD_GEO = new THREE.ConeGeometry(1, 1, 10);
const _BOTTLE_COIL_MAT = new THREE.MeshStandardMaterial({ color: 0xb56d31, metalness: 0.72, roughness: 0.30, emissive: 0x241005, emissiveIntensity: 0.18 });
const _BOTTLE_LINE_MAT = new THREE.LineBasicMaterial({ color: 0xd2b8ff, transparent: true, opacity: 0.56 });
const _fieldMats = {
  electric: {
    volume: new THREE.MeshBasicMaterial({ color: 0x59c7e8, transparent: true, opacity: 0.075, depthWrite: false, side: THREE.DoubleSide }),
    edge: new THREE.LineBasicMaterial({ color: 0x7fdcf4, transparent: true, opacity: 0.42 }),
    glyph: new THREE.MeshBasicMaterial({ color: 0x8fe7ff, transparent: true, opacity: 0.82, depthWrite: false }),
    volumeOff: new THREE.MeshBasicMaterial({ color: 0x6f8790, transparent: true, opacity: 0.028, depthWrite: false, side: THREE.DoubleSide }),
    edgeOff: new THREE.LineBasicMaterial({ color: 0x7b8d94, transparent: true, opacity: 0.20 }),
    glyphOff: new THREE.MeshBasicMaterial({ color: 0x78909a, transparent: true, opacity: 0.28, depthWrite: false }),
  },
  magnetic: {
    volume: new THREE.MeshBasicMaterial({ color: 0x9a7be8, transparent: true, opacity: 0.070, depthWrite: false, side: THREE.DoubleSide }),
    edge: new THREE.LineBasicMaterial({ color: 0xb79df3, transparent: true, opacity: 0.40 }),
    glyph: new THREE.MeshBasicMaterial({ color: 0xd0b7ff, transparent: true, opacity: 0.80, depthWrite: false }),
    volumeOff: new THREE.MeshBasicMaterial({ color: 0x807a91, transparent: true, opacity: 0.026, depthWrite: false, side: THREE.DoubleSide }),
    edgeOff: new THREE.LineBasicMaterial({ color: 0x8b8499, transparent: true, opacity: 0.19 }),
    glyphOff: new THREE.MeshBasicMaterial({ color: 0x91899e, transparent: true, opacity: 0.27, depthWrite: false }),
  },
};

function _fieldSupportRadius(he, dir) {
  return Math.sqrt(
    (he[0] * dir.x) * (he[0] * dir.x)
    + (he[1] * dir.y) * (he[1] * dir.y)
    + (he[2] * dir.z) * (he[2] * dir.z)
  );
}

function _fieldArrowGlyph(dir, len, thick, mat) {
  const g = new THREE.Group();
  const shaftLen = len * 0.72, headLen = len * 0.28;
  const shaft = new THREE.Mesh(_FIELD_SHAFT_GEO, mat);
  shaft.scale.set(thick, shaftLen, thick);
  shaft.position.y = -len * 0.5 + shaftLen * 0.5;
  const head = new THREE.Mesh(_FIELD_HEAD_GEO, mat);
  head.scale.set(thick * 2.7, headLen, thick * 2.7);
  head.position.y = -len * 0.5 + shaftLen + headLen * 0.5;
  shaft.renderOrder = 4; head.renderOrder = 4;
  shaft.userData.fieldGlyphPart = true; head.userData.fieldGlyphPart = true;
  g.add(shaft, head);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.userData.fieldGlyph = true;
  return g;
}

function _capTextSprite(text, { size = 0.12, color = '#eaf6ff', bg = 'rgba(8,18,28,0.72)' } = {}) {
  if (typeof document === 'undefined') {
    const stub = new THREE.Group();
    stub.userData.deco = true;
    stub.userData.capacitorTextSprite = true;
    return stub;
  }
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = 'rgba(125,220,244,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, cv.width - 6, cv.height - 6);
  drawMathTextFit(ctx, text, cv.width / 2, cv.height / 2, {
    fontSize: 50,
    minFontSize: 36,
    maxWidth: cv.width - 34,
    family: 'system-ui, "Segoe UI", "Microsoft YaHei", sans-serif',
    weight: 'bold',
    color,
    align: 'center',
    valign: 'middle',
  });
  const tex = new THREE.CanvasTexture(cv);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  spr.scale.set(size * 4, size, 1);
  spr.renderOrder = 7;
  spr.userData.deco = true;
  spr.userData.capacitorTextSprite = true;
  return spr;
}

function makeFieldMesh(params) {
  const p = normalizeFieldComponentParams(params);
  const he = p.bounds.halfExtents;
  const style = _fieldMats[p.field] || _fieldMats.electric;
  const enabled = p.enabled !== false;
  const volumeMat = enabled ? style.volume : style.volumeOff;
  const edgeMat = enabled ? style.edge : style.edgeOff;
  const glyphMat = enabled ? style.glyph : style.glyphOff;
  const g = new THREE.Group();

  // pointCharge 是 allSpace 径向源：绝不画一个会误导为截断边界的矩形场盒。
  // 真实电荷球由 linked source mesh/collider 承担；这里只画一组径向方向探针。
  if (p.profile?.kind === POINT_CHARGE_KIND) {
    const dc = derivePointCharge(p.profile);
    const a = Math.max(0.025, Number(p.profile.radius) || 0.08);
    const q0 = Number(p.profile.charge);
    const structurallyUsable = !p.profileError && validatePointChargeDefinition(p.profile, {
      fieldKind: p.field, vector: p.vector, bounds: p.bounds, cap: 1e6,
    }).errors.length === 0;
    const drawRadial = enabled && structurallyUsable && Math.abs(q0) > 1e-300;
    const sign = Math.sign(q0 || 0) || 1;
    const dirs = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
      [1, 1, 0], [-1, 1, 0], [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    ];
    let glyphCount = 0;
    for (const raw of (drawRadial ? dirs : [])) {
      // 位置锚点永远使用无符号径向方向；电场方向才乘 Q 的符号。
      // 若位置和方向一起乘 sign，负源 glyph 会被搬到相反一侧并继续背离源心——视觉物理错误。
      const radial = new THREE.Vector3(...raw).normalize();
      const d0 = radial.clone().multiplyScalar(sign);
      const len = Math.max(0.12, a * 1.45);
      const glyph = _fieldArrowGlyph(d0, len, Math.max(0.005, a * 0.055), glyphMat);
      const rr = a + len * 0.54;
      glyph.position.copy(radial.clone().multiplyScalar(rr));
      glyph.userData.fieldType = p.field;
      glyph.userData.pointChargeRadialGlyph = true;
      glyph.userData.arrowReversed = sign < 0;
      glyph.userData.arrowDirectionSign = sign;
      glyph.userData.radialProbeSemantics = sign < 0 ? 'negative-source-field-points-inward' : 'positive-source-field-points-outward';
      g.add(glyph);
      glyphCount++;
    }
    const readout = _capTextSprite(`Q=${Number(p.profile.charge).toExponential(2)}C  a=${a.toFixed(3)}m`, { size: 0.075 });
    readout.position.set(0, a + 0.18, 0);
    readout.userData.pointChargeReadout = true;
    g.add(readout);
    g.userData.fieldViz = {
      field: p.field,
      vector: [0, 0, 0],
      halfExtents: null,
      boundsShape: 'allSpace',
      enabled,
      glyphCount,
      profileKind: POINT_CHARGE_KIND,
      pointCharge: dc ? {
        Q: dc.Q, a: dc.a, permittivity: dc.eps, surfaceField: dc.surfaceField,
        boundary: p.profile.boundary, sourceEntityId: p.profile.sourceEntityId,
        radialGlyphsDrawn: drawRadial,
        disabledReason: !enabled ? 'field-disabled' : (!structurallyUsable ? 'invalid-profile-fail-closed' : (Math.abs(q0) <= 1e-300 ? 'zero-charge-control' : null)),
      } : null,
    };
    g.userData.fieldGlyphCount = glyphCount;
    return g;
  }

  // 半透明体积 + 细边框。体积面禁用 raycast：场区域常包住粒子/极板，不能让透明填充面
  // 在拾取时把内部实体全部挡住；少量 glyph/边线仍可点选，大纲也总是可选。
  const volume = new THREE.Mesh(_FIELD_UNIT_BOX, volumeMat);
  volume.scale.set(he[0], he[1], he[2]);
  volume.renderOrder = 1;
  volume.userData.fieldVolume = true;
  volume.raycast = () => {};
  const edges = new THREE.LineSegments(_FIELD_UNIT_EDGES, edgeMat);
  edges.scale.set(he[0], he[1], he[2]);
  edges.renderOrder = 2;
  edges.userData.fieldEdge = true;
  g.add(volume, edges);

  // 连续二次磁瓶的可核查可视化：两端铜线圈 + 中间较疏、两端收敛的轴对称磁感线。
  // 线圈的 x 半径与曲率来自同一 params，不是独立装饰动画；磁场本身仍由 runtime 解析采样。
  if (p.profile?.kind === MAGNETIC_BOTTLE_KIND) {
    const rr = Math.min(he[1], he[2]);
    const coilR = Math.max(0.08, rr * 0.76);
    const coilTube = Math.max(0.010, rr * 0.035);
    for (const xx of [-0.92 * he[0], 0.92 * he[0]]) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(coilR, coilTube, 12, 64), _BOTTLE_COIL_MAT);
      coil.position.x = xx;
      coil.rotation.y = Math.PI / 2;
      coil.userData.deco = true;
      coil.userData.magneticBottleCoil = true;
      g.add(coil);
      // 四个小支架让线圈不是悬浮装饰；固定在场盒边界，不参与碰撞。
      for (const zz of [-1, 1]) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(coilTube * 0.42, coilTube * 0.42, rr * 0.34, 8), _BOTTLE_COIL_MAT);
        stem.position.set(xx, -coilR - rr * 0.12, zz * coilTube * 1.8);
        stem.userData.deco = true;
        g.add(stem);
      }
    }
    const b0 = Math.max(1e-9, Math.abs(p.vector?.[0] || 1));
    const kk = Math.max(0, Number(p.profile.curvatureK) || 0);
    const r0 = Math.min(he[1], he[2]) * 0.62;
    for (const ang of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const x = -0.82 * he[0] + (1.64 * he[0] * i) / 40;
        const rrX = kk > 0 ? r0 * Math.sqrt(b0 / (b0 + kk * x * x)) : r0;
        pts.push(new THREE.Vector3(x, rrX * Math.cos(ang), rrX * Math.sin(ang)));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), _BOTTLE_LINE_MAT);
      line.userData.deco = true;
      line.userData.magneticBottleFieldLine = true;
      g.add(line);
    }
  }

  // 一等平行板电容器：极性/间距/电压读数与板间内部场线全部来自同一个 profile。
  // 若声明 external-fixed-colliders，实体极板由 box collider 承担，此处不叠画第二块“假极板”；
  // 若 plateCollision=none，则画出半透明理想板并把这个无碰撞理想化写进 userData 供验收披露。
  let capViz = null;
  if (p.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND) {
    const dc = deriveParallelPlateCapacitor(p.profile);
    if (dc) {
      const nAxis = dc.normal.axis;
      const tangential = [0, 1, 2].filter((i) => i !== nAxis);
      const n = dc.normalUnit;
      const d = Number(p.profile.plateSeparation);
      const th = Number(p.profile.plateThickness ?? 0.04);
      const dims = [0, 0, 0];
      dims[nAxis] = th;
      dims[tangential[0]] = Number(p.profile.plateLength);
      dims[tangential[1]] = Number(p.profile.plateWidth);
      const edge = [0, 0, 0];
      edge[tangential[0]] = -dims[tangential[0]] * 0.43;
      edge[tangential[1]] = dims[tangential[1]] * 0.54;
      const plateMatPos = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, metalness: 0.86, roughness: 0.24, emissive: 0x1c2830, emissiveIntensity: 0.10 });
      const plateMatNeg = new THREE.MeshStandardMaterial({ color: 0x6f818d, metalness: 0.88, roughness: 0.28, emissive: 0x111a22, emissiveIntensity: 0.10 });
      const plateCenters = [];
      for (const [pol, sgn, mat] of [['+', -1, plateMatPos], ['−', +1, plateMatNeg]]) {
        const c = [edge[0], edge[1], edge[2]];
        for (let i = 0; i < 3; i++) c[i] += n[i] * sgn * (d / 2 + (p.profile.plateCollision === 'external-fixed-colliders' ? 0 : th / 2));
        plateCenters.push({ pol, center: c });
        if (p.profile.plateCollision !== 'external-fixed-colliders') {
          const plate = new THREE.Mesh(new THREE.BoxGeometry(dims[0], dims[1], dims[2]), mat);
          plate.position.set(c[0], c[1], c[2]);
          plate.userData.deco = true;
          plate.userData.capacitorVisualOnlyPlate = true;
          plate.userData.capacitorPolarity = pol;
          g.add(plate);
        }
        const lab = _capTextSprite(pol, { size: 0.13, color: pol === '+' ? '#ffd0c8' : '#cfe4ff' });
        const lp = [...c];
        lp[tangential[1]] += 0.09;
        lab.position.set(lp[0], lp[1], lp[2]);
        lab.userData.capacitorPolarityMarker = pol;
        g.add(lab);
      }
      // d 尺寸线沿带符号法向，跨板间真空/介质间隙，不用装饰性浮动标尺冒充读数。
      const a = [edge[0], edge[1], edge[2]], b = [edge[0], edge[1], edge[2]];
      for (let i = 0; i < 3; i++) {
        a[i] += n[i] * (-d / 2);
        b[i] += n[i] * (d / 2);
      }
      const dimGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
      const dimLine = new THREE.Line(dimGeom, new THREE.LineBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.86 }));
      dimLine.userData.deco = true;
      dimLine.userData.capacitorSeparationLine = true;
      g.add(dimLine);
      const readout = _capTextSprite(`V=${Number(p.profile.voltage).toFixed(3)}V  d=${d.toFixed(3)}m  E=${dc.electricField.toFixed(3)}V/m`, { size: 0.075 });
      const rp = [0, 0, 0];
      rp[tangential[1]] = dims[tangential[1]] * 0.61;
      rp[nAxis] = -n[nAxis] * (d * 0.5 + 0.11);
      readout.position.set(rp[0], rp[1], rp[2]);
      readout.userData.capacitorReadout = true;
      g.add(readout);
      capViz = {
        voltage: Number(p.profile.voltage), separation: d,
        electricField: dc.electricField, capacitance: dc.capacitance,
        charge: dc.charge, energy: dc.energy,
        normalAxis: p.profile.normalAxis,
        fringeField: p.profile.fringeField,
        plateCollision: p.profile.plateCollision || 'none',
        visualOnlyPlates: p.profile.plateCollision !== 'external-fixed-colliders',
        polarityMarkers: 2,
      };
    }
  }

  const v0 = _vec3OrNull(p.vector) || [1, 0, 0];
  const dir = new THREE.Vector3(...v0);
  if (dir.lengthSq() < 1e-20) dir.set(1, 0, 0);
  dir.normalize();
  const helper = Math.abs(dir.y) < 0.88 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(dir, helper).normalize();
  const w = new THREE.Vector3().crossVectors(dir, u).normalize();
  const sd = _fieldSupportRadius(he, dir);
  const su = _fieldSupportRadius(he, u);
  const sw = _fieldSupportRadius(he, w);
  const len = Math.max(0.07, Math.min(0.48, sd * 0.62));
  const thick = Math.max(0.0045, len * (p.field === 'magnetic' ? 0.038 : 0.030));
  const ou = Math.max(0.02, su * 0.34), ow = Math.max(0.02, sw * 0.34);
  const offsets = [
    [0, 0], [ou, 0], [-ou, 0], [0, ow], [0, -ow],
  ];
  let glyphCount = 0;
  const zeroCapacitorField = p.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND && Math.hypot(...v0) < 1e-15;
  for (const [au, aw] of zeroCapacitorField ? [] : offsets) {
    const glyph = _fieldArrowGlyph(dir, len, thick, glyphMat);
    glyph.position.copy(u.clone().multiplyScalar(au).addScaledVector(w, aw));
    glyph.userData.fieldType = p.field;
    // 时间场动态可视化的基态/反向旋转真源：u 与箭头方向 dir 正交，
    // 绕 u 转 π 精确把 +vector 箭头翻到 -vector。runtime 只按 w(t) 选择/缩放，
    // 不另写一套“看起来像振荡”的装饰动画。
    glyph.userData.baseQuaternion = glyph.quaternion.clone();
    glyph.userData.flipQuaternion = new THREE.Quaternion().setFromAxisAngle(u.clone().normalize(), Math.PI);
    g.add(glyph);
    glyphCount++;
  }

  g.userData.fieldViz = {
    field: p.field,
    vector: [...p.vector],
    halfExtents: [...he],
    enabled,
    glyphCount,
    profileKind: p.profile?.kind || null,
    curvatureK: p.profile?.kind === MAGNETIC_BOTTLE_KIND ? p.profile.curvatureK : null,
    capacitor: capViz,
  };
  g.userData.fieldGlyphCount = glyphCount;
  return g;
}

// ---------- O-007 窄批：带电粒子荧光/探测屏 ----------
// 探测屏是局部 XY 平面内的有限矩形（厚度只用于视觉，命中面为 z=0 中面）：
// sx/sy 遵循盒类尺寸风格；width/height 是 authoring 兼容别名，建文档时归一到 sx/sy。
// 它不建 Rapier body/collider：命中检测由 runtime 对 Boris 子步线段做精确平面求交。
const DETECTOR_DEFAULT_PARAMS = Object.freeze({
  sx: 1.2,
  sy: 0.8,
  thickness: 0.012,
  enabled: true,
  stopOnHit: true,       // 默认荧光屏吸收/停住粒子；false=穿过并继续积分
  showGrid: true,
});

function _positiveNumberOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function normalizeDetectorComponentParams(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    sx: _positiveNumberOr(src.sx ?? src.width, DETECTOR_DEFAULT_PARAMS.sx),
    sy: _positiveNumberOr(src.sy ?? src.height, DETECTOR_DEFAULT_PARAMS.sy),
    thickness: _positiveNumberOr(src.thickness, DETECTOR_DEFAULT_PARAMS.thickness),
    enabled: src.enabled !== false,
    stopOnHit: src.stopOnHit !== false,
    showGrid: src.showGrid !== false,
  };
}

const _detectorMats = {
  screen: new THREE.MeshBasicMaterial({ color: 0x78d8c8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
  screenOff: new THREE.MeshBasicMaterial({ color: 0x748984, transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide }),
  edge: new THREE.LineBasicMaterial({ color: 0x8fe8d7, transparent: true, opacity: 0.52 }),
  edgeOff: new THREE.LineBasicMaterial({ color: 0x7e918c, transparent: true, opacity: 0.24 }),
  grid: new THREE.LineBasicMaterial({ color: 0x9ef0df, transparent: true, opacity: 0.24 }),
  gridOff: new THREE.LineBasicMaterial({ color: 0x80958f, transparent: true, opacity: 0.12 }),
};

function _detectorBorderGeometry(sx, sy) {
  const x = sx / 2, y = sy / 2;
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
    -x, -y, 0, x, -y, 0,
    x, -y, 0, x, y, 0,
    x, y, 0, -x, y, 0,
    -x, y, 0, -x, -y, 0,
  ], 3));
}

function _detectorGridGeometry(sx, sy) {
  const pos = [];
  const nx = Math.min(12, Math.max(1, Math.round(sx / 0.2)));
  const ny = Math.min(12, Math.max(1, Math.round(sy / 0.2)));
  for (let i = 1; i < nx; i++) {
    const x = -sx / 2 + (i / nx) * sx;
    pos.push(x, -sy / 2, 0, x, sy / 2, 0);
  }
  for (let j = 1; j < ny; j++) {
    const y = -sy / 2 + (j / ny) * sy;
    pos.push(-sx / 2, y, 0, sx / 2, y, 0);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
}

function makeDetectorMesh(params) {
  const p = normalizeDetectorComponentParams(params);
  const enabled = p.enabled !== false;
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(p.sx, p.sy, p.thickness), enabled ? _detectorMats.screen : _detectorMats.screenOff);
  plate.renderOrder = 2;
  plate.userData.detectorPlate = true;
  const zLine = p.thickness / 2 + 0.0008;
  const border = new THREE.LineSegments(_detectorBorderGeometry(p.sx, p.sy), enabled ? _detectorMats.edge : _detectorMats.edgeOff);
  border.position.z = zLine;
  border.renderOrder = 3;
  border.userData.detectorBorder = true;
  g.add(plate, border);
  let grid = null;
  if (p.showGrid) {
    grid = new THREE.LineSegments(_detectorGridGeometry(p.sx, p.sy), enabled ? _detectorMats.grid : _detectorMats.gridOff);
    grid.position.z = zLine + 0.0002;
    grid.renderOrder = 3;
    grid.userData.detectorGrid = true;
    grid.raycast = () => {};      // 细网格不抢拾取；薄板本体与边框负责点选
    g.add(grid);
  }
  const hitLayer = new THREE.Group();
  hitLayer.position.z = zLine + 0.0006;
  hitLayer.userData.detectorHitLayer = true;
  g.add(hitLayer);
  g.userData.detectorViz = {
    sx: p.sx, sy: p.sy, thickness: p.thickness,
    enabled, stopOnHit: p.stopOnHit !== false, showGrid: p.showGrid !== false,
    gridLines: grid ? Math.round(grid.geometry.getAttribute('position').count / 2) : 0,
  };
  return g;
}

export const COMPONENTS = {
  sphere: {
    id: 'sphere', label: '球', category: '基础物体',
    desc: '均质球体，可滚动、碰撞、弹跳',
    compat: '自由刚体，可设初速度/角速度；支持滚阻(rollResist)；可被绳/弹簧连接',
    defaults: { params: { radius: 0.15 }, physics: defaultPhysics('dynamic', 1), render: { material: 'chrome' } },
    schema: [
      { key: 'radius', label: '半径', unit: 'm', min: 0.01, max: 2, step: 0.01 },
      { key: 'rollResist', label: '滚动阻力', unit: '', min: 0, max: 0.2, step: 0.005 },
    ],
    buildGeometry: (p) => new THREE.SphereGeometry(p.radius, 40, 28),
    // rollingInertiaRace 等大学转动实验需要「角速度真的存在」肉眼证据。
    // 普通球保持单 Mesh；仅 phaseMarker/shellBands 显式开启时加随刚体同一姿态旋转的
    // 赤道带/相位点（装饰子件无碰撞、不另行动画）。
    makeMesh: (p, material) => {
      if (p.actorVisual) {
        // 演示用低多边形人物外观；Rapier 仍保留 sphere 质点碰撞体，不伪装人体动力学。
        const r = p.radius, group = new THREE.Group();
        const bodyMat = material;
        const limbMat = material.clone(); limbMat.color.multiplyScalar(0.78);
        const limb = (radius, height, pos, rot = [0,0,0]) => {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius, height, 8), limbMat);
          m.position.set(...pos); m.rotation.set(...rot); group.add(m);
        };
        const head = new THREE.Mesh(new THREE.SphereGeometry(r * 0.34, 10, 8), bodyMat);
        head.position.set(0, r * 1.45, 0); group.add(head);
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(r*0.28, r*0.38, r*1.35, 8), bodyMat);
        torso.position.set(0, r*0.55, 0); torso.rotation.z = -0.24; group.add(torso);
        limb(r*0.12,r*1.05,[0.02,-r*0.65,0],[0,0,-0.10]); limb(r*0.12,r*1.05,[-r*0.42,-r*0.63,0],[0,0,0.18]);
        limb(r*0.09,r*1.05,[r*0.4,r*0.68,0],[0,0,-0.72]); limb(r*0.09,r*0.85,[-r*0.35,r*0.83,0],[0,0,0.3]);
        limb(r*0.08,r*1.05,[0.02,-r*1.55,0],[0,0,0.18]); limb(r*0.08,r*1.05,[-r*0.22,-r*1.55,0],[0,0,-0.12]);
        const ski = new THREE.Mesh(new THREE.BoxGeometry(r*2.2,r*0.07,r*0.32), limbMat);
        ski.position.set(0,-r*2.12,0); group.add(ski);
        // 外形向上偏移，使雪板下沿与球形碰撞体共用坡面切线。姿态只作用于子节点。
        const actor = new THREE.Group();
        group.scale.setScalar(0.45);
        group.position.y = (2.155 * 0.45 - 1) * r;
        const pose = new THREE.Group(); pose.add(group);
        pose.rotation.z = -(p.slopeAngle || 0);
        actor.add(pose);
        actor.userData.visualAbstraction = 'point-mass-athlete';
        return actor;
      }
      const ball = new THREE.Mesh(new THREE.SphereGeometry(p.radius, 40, 28), material);
      if (!p.phaseMarker && !p.shellBands) return ball;
      const g = new THREE.Group();
      g.add(ball);
      const surf = instrumentSurfaceMaterials(material);
      const bandMat = surf.spoke || material;
      if (p.shellBands) {
        for (const rot of [0, Math.PI / 2]) {
          const band = new THREE.Mesh(new THREE.TorusGeometry(p.radius * 0.985, Math.max(0.004, p.radius * 0.035), 8, 48), bandMat);
          band.rotation.x = rot;
          band.userData.deco = true;
          band.userData.rollingPhasePart = 'shell-band';
          g.add(band);
        }
      }
      if (p.phaseMarker) {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(0.012, p.radius * 0.12), 12, 8),
          new THREE.MeshBasicMaterial({ color: 0xff4d4d }),
        );
        dot.position.set(p.radius * 0.91, 0, 0);
        dot.userData.deco = true;
        dot.userData.rollingPhasePart = 'phase-dot';
        g.add(dot);
      }
      return g;
    },
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.ball(p.radius),
    spawnY: (p) => p.radius,
    inertiaY: (p, m) => 0.4 * m * p.radius * p.radius,
  },

  box: {
    id: 'box', label: '方块', category: '基础物体',
    desc: '长方体，可滑动、倾翻、堆叠',
    compat: '固定或动态块体；可作斜面台座；可被绳/弹簧连接',
    defaults: { params: { sx: 0.3, sy: 0.3, sz: 0.3 }, physics: defaultPhysics('dynamic', 2), render: { material: 'wood' } },
    schema: [
      { key: 'sx', label: '长', unit: 'm', min: 0.02, max: 10, step: 0.01 },
      { key: 'sy', label: '高', unit: 'm', min: 0.02, max: 10, step: 0.01 },
      { key: 'sz', label: '宽', unit: 'm', min: 0.02, max: 10, step: 0.01 },
    ],
    buildGeometry: (p) => visualBoxGeometry(p.sx, p.sy, p.sz),
    // 可选门架支座（portalFrame）与实体蚀刻厘米刻度尺（scaleRuler，与世界米 1:1 同源）
    makeMesh: (p, material) => {
      const body = new THREE.Mesh(visualBoxGeometry(p.sx, p.sy, p.sz), material);
      if (!p.portalFrame && !p.scaleRuler) return body;
      const g = new THREE.Group();
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      if (p.scaleRuler) {
        const rulerLen = Math.max(0.2, p.sx - 0.04);
        const zeroLocalX = Number(p.rulerZeroX) || 0;
        const frontH = Math.min(p.sy * 0.46, 0.050);
        const topW = Math.min(p.sz * 0.14, 0.072);
        const mkRulerMat = (tex) => new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: tex || null,
          roughness: 0.42,
          metalness: 0.35,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        // 前立面精密蚀刻铝条（近正侧/特写清晰直读 Δx 厘米数）
        const frontStrip = new THREE.Mesh(
          new THREE.PlaneGeometry(rulerLen, frontH),
          mkRulerMat(buildScaleRulerTexture(rulerLen, frontH, zeroLocalX)),
        );
        frontStrip.position.set(0, p.sy * 0.5 - frontH * 0.5 - 0.008, p.sz * 0.5 + 0.0012);
        frontStrip.receiveShadow = true;
        frontStrip.userData.deco = true;
        g.add(frontStrip);
        // 顶面前沿齐平刻度条（高角/顶斜视同样直读，避开中央滑块轨迹带）
        const topStrip = new THREE.Mesh(
          new THREE.PlaneGeometry(rulerLen, topW),
          mkRulerMat(buildScaleRulerTexture(rulerLen, topW, zeroLocalX)),
        );
        topStrip.rotation.x = -Math.PI / 2;
        topStrip.position.set(0, p.sy * 0.5 + 0.0009, p.sz * 0.5 - topW * 0.5 - 0.012);
        topStrip.receiveShadow = true;
        topStrip.userData.deco = true;
        g.add(topStrip);
      }
      if (!p.portalFrame) return g;
      const mats = getSharedMaterials() || {};
      const legMat = mats.steelDark || material;
      const halfZ = Number(p.portalHalfZ) || Math.max(p.sz * 0.5 + 0.16, 0.44);
      const baseDrop = Number(p.portalDropY) || 0.23; // 实体中心到地面 y=0 的竖直距
      const cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
      // 横跨梁（贴紧挡板顶部上方，将挡板与两侧落地支腿刚性连成一体）
      const beamY = p.sy * 0.5 + 0.016;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(Math.min(p.sx * 0.85, 0.12), 0.028, halfZ * 2 + 0.05), legMat);
      beam.position.set(0, beamY, 0);
      beam.castShadow = true;
      beam.userData.deco = true;
      g.add(beam);
      const legH = baseDrop + beamY;
      for (const sgn of [-1, 1]) {
        const z = sgn * halfZ;
        const leg = new THREE.Mesh(cyl, legMat);
        leg.scale.set(0.022, legH, 0.022);
        leg.position.set(0, beamY - legH / 2, z);
        leg.castShadow = true;
        leg.userData.deco = true;
        g.add(leg);
        const foot = new THREE.Mesh(cyl, legMat);
        foot.scale.set(0.068, 0.016, 0.068);
        foot.position.set(0, -baseDrop + 0.008, z);
        foot.castShadow = true;
        foot.userData.deco = true;
        g.add(foot);
      }
      return g;
    },
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.cuboid(p.sx / 2, p.sy / 2, p.sz / 2),
    spawnY: (p) => p.sy / 2,
    inertiaY: (p, m) => m * (p.sx * p.sx + p.sz * p.sz) / 12,
  },

  cylinder: {
    id: 'cylinder', label: '圆柱', category: '基础物体',
    desc: '直立圆柱，可滚动（放倒时）、碰撞；spokes>0 时带辐条（转台演示，转动可见）',
    compat: '可滚动/绕轴转（转台用 spokes 可视化）；支持 spinLock 理想轴承',
    defaults: { params: { radius: 0.12, height: 0.3, spokes: 0 }, physics: defaultPhysics('dynamic', 1.5), render: { material: 'brass' } },
    schema: [
      { key: 'radius', label: '半径', unit: 'm', min: 0.01, max: 2, step: 0.01 },
      { key: 'height', label: '高', unit: 'm', min: 0.02, max: 8, step: 0.01 },
      { key: 'spokes', label: '辐条数', unit: '', min: 0, max: 12, step: 1 },
    ],
    buildGeometry: (p) => new THREE.CylinderGeometry(p.radius, p.radius, p.height, 32),
    // spokes>0 返回 Group：盘 + 顶面辐条（转动可视化；rotation 模式与转台演示用）。
    // shell='thinHoop' 时渲染真正薄圆环：Torus 外半径与 cylinder 碰撞外壳一致，
    // 辐条/相位点都作为同一刚体网格子节点随真实姿态转动；惯量仍必须由 physics.inertia 显式给 ring。
    makeMesh: (p, material) => {
      if (p.shell === 'thinHoop') {
        const g = new THREE.Group();
        const tube = Math.min(p.radius * 0.22, p.tubeRadius || Math.max(0.012, p.radius * 0.16));
        const centerR = Math.max(0.01, p.radius - tube);
        const wheel = new THREE.Group();
        wheel.rotation.x = -Math.PI / 2;   // cylinder 碰撞轴是 local +Y；轮面在 local XZ，实体再整体放倒到世界 XY
        const rim = new THREE.Mesh(new THREE.TorusGeometry(centerR, tube, 12, 56), material);
        rim.userData.rollingPhasePart = 'hoop-rim';
        wheel.add(rim);
        const surf = instrumentSurfaceMaterials(material);
        const spokeMat = surf.spoke || material;
        const spokeCount = p.spokes === undefined ? 4 : Math.max(0, p.spokes || 0);
        for (let i = 0; i < spokeCount; i++) {
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(centerR * 1.78, Math.max(0.008, tube * 0.48), Math.max(0.008, tube * 0.48)), spokeMat);
          spoke.rotation.z = (i / spokeCount) * Math.PI;
          spoke.userData.deco = true;
          spoke.userData.rollingPhasePart = 'hoop-spoke';
          wheel.add(spoke);
        }
        const dot = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.014, tube * 0.72), 12, 8), new THREE.MeshBasicMaterial({ color: 0xff4d4d }));
        dot.position.set(centerR, 0, 0);
        dot.userData.deco = true;
        dot.userData.rollingPhasePart = 'phase-dot';
        wheel.add(dot);
        g.add(wheel);
        return g;
      }
      const disk = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius, p.height, 32), material);
      if (!p.spokes && !p.turntableRim) return disk;
      const g = new THREE.Group();
      g.add(disk);
      const surf = instrumentSurfaceMaterials(material);
      for (let i = 0; i < (p.spokes || 0); i++) {
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(p.radius * 2, 0.015, 0.035),
          surf.spoke
        );
        spoke.userData.deco = true;   // RP-FIX：装饰子件（辐条凸出盘面）不参与嵌入射线——贴台物体不再被误判
        spoke.position.y = p.height / 2 + 0.008;
        spoke.rotation.y = (i / p.spokes) * Math.PI;   // 每根辐条是一条直径
        g.add(spoke);
      }
      if (p.phaseDot) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(Math.min(0.028, p.radius * 0.08), 12, 8), surf.flag || new THREE.MeshBasicMaterial({ color: 0xff7a1a }));
        dot.position.set(p.radius * 0.94, p.height / 2 + 0.012, 0);
        dot.castShadow = false;
        dot.userData.deco = true;
        dot.userData.flywheelPhaseDot = true;
        g.add(dot);
      }
      // turntableRim：碰撞几何是分段真实 cuboid 挡边（见 buildExtraColliders），
      // 视觉也逐段复刻同一尺寸/方位，避免「看不见的墙」或「视觉圆环比碰撞更连续」双口径。
      if (p.turntableRim) {
        const n = Math.max(8, Math.round(p.rimSegments || 16));
        const rimH = p.rimHeight || 0.12;
        const rimT = p.rimThickness || 0.055;
        const rr = p.radius - rimT * 0.62;
        const len = Math.max(0.08, 2 * rr * Math.sin(Math.PI / n) * 0.96);
        const rimMat = surf.spoke || material;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const block = new THREE.Mesh(new THREE.BoxGeometry(len, rimH, rimT), rimMat);
          block.position.set(rr * Math.cos(a), p.height / 2 + rimH / 2 - 0.002, rr * Math.sin(a));
          block.rotation.y = a - Math.PI / 2;
          block.castShadow = true;
          block.userData.turntableRimSegment = true;
          g.add(block);
        }
      }
      return g;
    },
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.cylinder(p.height / 2, p.radius),
    // 转盘落物实验的外周挡边。挡边与盘面属于同一 dynamic rigid body 的附加碰撞体：
    // 它提供真实径向法向支持（不是吸附/脚本约束），并随转盘一起由 revolute bearing 驱动求解。
    buildExtraColliders: (RAPIER, p) => {
      if (!p.turntableRim) return [];
      const n = Math.max(8, Math.round(p.rimSegments || 16));
      const rimH = p.rimHeight || 0.12;
      const rimT = p.rimThickness || 0.055;
      const rr = p.radius - rimT * 0.62;
      const len = Math.max(0.08, 2 * rr * Math.sin(Math.PI / n) * 0.96);
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        out.push(RAPIER.ColliderDesc.cuboid(len / 2, rimH / 2, rimT / 2)
          .setTranslation(rr * Math.cos(a), p.height / 2 + rimH / 2 - 0.002, rr * Math.sin(a))
          .setRotation({ x: 0, y: Math.sin((a - Math.PI / 2) / 2), z: 0, w: Math.cos((a - Math.PI / 2) / 2) }));
      }
      return out;
    },
    spawnY: (p) => p.height / 2,
    inertiaY: (p, m) => 0.5 * m * p.radius * p.radius,        // 绕主轴
  },

  gyroscope: {
    id: 'gyroscope', label: '陀螺进动轮', category: '基础物体',
    desc: '固定支点对称重陀螺（降阶三维刚体通道）：高速转子+水平轴，重力矩驱动进动；支点/轴承理想无摩擦，无接触',
    compat: '固定支点 + dynamic 单权威降阶刚体；spinInertia/transverseInertia 关于支点；不建 Rapier body，绝不做视觉假转',
    defaults: {
      params: {
        wheelRadius: 0.22, wheelThickness: 0.07, wheelCenter: 0.43,
        shaftLength: 0.72, shaftRadius: 0.022, comDistance: 0.38,
        spinInertia: 0.029, transverseInertia: 0.209, spinRate: 80,
        reducedOrder: true, frictionlessPivot: true,
      },
      physics: { ...defaultPhysics('dynamic', 1.2), integrator: { schema: 1, kind: 'hybrid-rigid', substeps: 8 } },
      render: { material: 'brass' },
    },
    schema: [
      { key: 'wheelRadius', label: '轮半径', unit: 'm', min: 0.04, max: 0.8, step: 0.01 },
      { key: 'wheelThickness', label: '轮厚', unit: 'm', min: 0.015, max: 0.3, step: 0.005 },
      { key: 'wheelCenter', label: '轮心距支点', unit: 'm', min: 0.05, max: 3, step: 0.01 },
      { key: 'shaftLength', label: '轴长', unit: 'm', min: 0.1, max: 4, step: 0.01 },
      { key: 'comDistance', label: '质心距 r', unit: 'm', min: 0.02, max: 3, step: 0.01 },
      { key: 'spinInertia', label: '自转惯量 I_s', unit: 'kg·m²', min: 0.0005, max: 2, step: 0.001 },
      { key: 'transverseInertia', label: '横向惯量 I_p（关于支点）', unit: 'kg·m²', min: 0.001, max: 4, step: 0.001 },
      { key: 'spinRate', label: '自转角速度', unit: 'rad/s', min: -240, max: 240, step: 1 },
    ],
    buildGeometry: (p) => new THREE.CylinderGeometry(p.wheelRadius, p.wheelRadius, p.wheelThickness, 40),
    buildCollider: () => null,   // 降阶独立刚体通道：无 Rapier 碰撞体/关节，支点约束由解析定点模型承担
    spawnY: () => 1.2,
    // 局部原点=支点，局部 +Y=陀螺轴。辐条/相位点全部随同一姿态四元数 q 旋转；
    // q 来自三维 Euler 方程积分而非播放曲线，因此自转可见且与进动同源。
    makeMesh: (p, material) => {
      const surf = instrumentSurfaceMaterials(material);
      const lib = getSharedMaterials() || {};
      const g = new THREE.Group();
      const steel = surf.axle || lib.steel || material;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(p.shaftRadius, p.shaftRadius, p.shaftLength, 18), steel);
      shaft.position.y = p.shaftLength / 2;
      shaft.userData.gyroPart = 'shaft';
      const tip = new THREE.Mesh(new THREE.SphereGeometry(p.shaftRadius * 1.45, 14, 10), steel);
      tip.position.y = p.shaftLength;
      tip.userData.gyroPart = 'shaft-tip';
      const pivotBall = new THREE.Mesh(new THREE.SphereGeometry(0.045, 18, 12), steel);
      pivotBall.userData.gyroPart = 'pivot-ball';
      const rotor = new THREE.Group();
      rotor.name = 'gyro-rotor';
      rotor.userData.gyroRotor = true;
      rotor.position.y = p.wheelCenter;
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(p.wheelRadius, p.wheelRadius, p.wheelThickness, 48), material);
      wheel.userData.gyroPart = 'wheel';
      rotor.add(wheel);
      const spokeMat = surf.spoke || steel;
      for (let i = 0; i < 4; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(p.wheelRadius * 1.72, 0.012, 0.032), spokeMat);
        spoke.rotation.y = (i / 4) * Math.PI;
        spoke.position.y = p.wheelThickness / 2 + 0.008;
        spoke.userData.deco = true;
        spoke.userData.gyroPart = 'spin-spoke';
        rotor.add(spoke);
      }
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff4d4d }));
      dot.position.set(p.wheelRadius * 0.72, p.wheelThickness / 2 + 0.018, 0);
      dot.userData.deco = true;
      dot.userData.gyroPart = 'phase-dot';
      rotor.add(dot);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(p.wheelRadius * 0.96, 0.008, 8, 48), steel);
      rim.rotation.x = Math.PI / 2;
      rim.userData.gyroPart = 'rim';
      rotor.add(rim);
      g.add(shaft, tip, pivotBall, rotor);
      return g;
    },
    // 不在组件卡硬编码 m/g：Ω 必须随实体真实 physics.mass 与场景重力变化，
    // 理论/实测读数统一由 explain/telemetry 的同一状态源给出。
  },

  ramp: {
    id: 'ramp', label: '斜坡', category: '表面与结构',
    desc: '三角棱柱斜面，固定后供物体下滑（默认固定）',
    compat: '默认固定斜面；与球/块摩擦成对生效（取 min）',
    defaults: { params: { length: 1.6, height: 0.8, width: 0.5 }, physics: defaultPhysics('fixed', 0), render: { material: 'marble' } },
    schema: [
      { key: 'length', label: '坡长', unit: 'm', min: 0.1, max: 12, step: 0.05 },
      { key: 'height', label: '坡高', unit: 'm', min: 0.02, max: 6, step: 0.05 },
      { key: 'width', label: '坡宽', unit: 'm', min: 0.05, max: 6, step: 0.05 },
      { key: 'angle', label: '倾角', unit: '°', kind: 'rampAngle', min: 1, max: 80, step: 1 },
    ],
    buildGeometry: (p) => wedgeGeometry(p.length, p.height, p.width),
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.convexHull(wedgePoints(p.length, p.height, p.width)),
    spawnY: () => 0.02, // 楔体局部原点在底面（y∈[0,H]），贴地即可
    computed: (p) => [{ key: 'angleDeg', label: '当前倾角', value: +(Math.atan2(p.height, p.length) * 180 / Math.PI).toFixed(1), unit: '°' }],
    // 编辑倾角 → 反推坡高（坡长不变）
    applySpecial: (params, key, value) => {
      if (key === 'angle') {
        params.height = +(Math.tan(value * Math.PI / 180) * params.length).toFixed(4);
        return true;
      }
      return false;
    },
  },

  ground: {
    id: 'ground', label: '地面板', category: '表面与结构',
    desc: '大平面承接板（默认固定），供物体落上反弹滑动',
    compat: '大承接板（固定）；与所有动态体碰撞',
    defaults: { params: { sx: 12, sy: 0.1, sz: 12 }, physics: { ...defaultPhysics('fixed', 0), friction: 0.6, restitution: 0.3 }, render: { material: 'floor' } },
    schema: [
      { key: 'sx', label: '长', unit: 'm', min: 0.5, max: 60, step: 0.5 },
      { key: 'sy', label: '厚', unit: 'm', min: 0.02, max: 2, step: 0.02 },
      { key: 'sz', label: '宽', unit: 'm', min: 0.5, max: 60, step: 0.5 },
    ],
    buildGeometry: (p) => new THREE.BoxGeometry(p.sx, p.sy, p.sz),
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.cuboid(p.sx / 2, p.sy / 2, p.sz / 2),
    spawnY: (p) => p.sy / 2,
    inertiaY: (p, m) => m * (p.sx * p.sx + p.sz * p.sz) / 12,
  },

  tank: {
    id: 'tank', label: '水槽', category: '表面与结构',
    desc: '透明水槽（固定容器+水体）：物体入水受浮力 F=ρ液·g·V排，沉浮自判——球用精确球缺（漂浮液面定量可信），其余按包围盒近似（旋转偏乐观）；液体密度可调（盐水≈1030）',
    compat: '固定水槽；开放顶部，物体从上方入水；四壁+底为玻璃碰撞体',
    defaults: { params: { sx: 3, sy: 1.2, sz: 1.6, density: 1000 }, physics: { ...defaultPhysics('fixed', 0), friction: 0.4, restitution: 0.05 }, render: { material: 'glass' } },
    schema: [
      { key: 'sx', label: '槽长', unit: 'm', min: 0.6, max: 12, step: 0.1 },
      { key: 'sy', label: '水深', unit: 'm', min: 0.2, max: 4, step: 0.05 },
      { key: 'sz', label: '槽宽', unit: 'm', min: 0.4, max: 8, step: 0.1 },
      { key: 'density', label: '液体密度', unit: 'kg/m³', min: 500, max: 3000, step: 10 },
    ],
    buildGeometry: (p) => new THREE.BoxGeometry(p.sx, p.sy, p.sz), // ghost/包围占位
    // 底板（厚 6cm 实体，沉底物体的承托面）——主体碰撞体；四壁走 buildExtraColliders
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.cuboid(p.sx / 2, 0.03, p.sz / 2)
      .setTranslation(0, -(p.sy / 2 - 0.03), 0),
    // 玻璃四壁（同一 fixed 刚体的附加碰撞体，runtime 通用支持）：壁厚 2cm、通高
    buildExtraColliders: (RAPIER, p) => {
      const t = 0.02;
      return [
        RAPIER.ColliderDesc.cuboid(t / 2, p.sy / 2, p.sz / 2 + t).setTranslation(p.sx / 2 - t / 2, 0, 0),
        RAPIER.ColliderDesc.cuboid(t / 2, p.sy / 2, p.sz / 2 + t).setTranslation(-(p.sx / 2 - t / 2), 0, 0),
        RAPIER.ColliderDesc.cuboid(p.sx / 2, p.sy / 2, t / 2).setTranslation(0, 0, p.sz / 2 - t / 2),
        RAPIER.ColliderDesc.cuboid(p.sx / 2, p.sy / 2, t / 2).setTranslation(0, 0, -(p.sz / 2 - t / 2)),
      ];
    },
    spawnY: (p) => p.sy / 2,
    // 玻璃壁+底（glass）与水体（water，水面留 5mm）——透明件 depthWrite 已关
    makeMesh: (p, material) => {
      const M = getSharedMaterials() || {};
      const g = new THREE.Group();
      const t = 0.02, bot = 0.06;
      const put = (geo, mat, x, y, z, order) => {
        const m = new THREE.Mesh(geo, mat || material);
        m.position.set(x, y, z);
        m.renderOrder = order;
        m.receiveShadow = true;
        g.add(m);
        return m;
      };
      if (M.glass) {
        put(new THREE.BoxGeometry(p.sx, bot, p.sz), M.glass, 0, -(p.sy / 2 - bot / 2), 0, 3);
        put(new THREE.BoxGeometry(t, p.sy, p.sz + 2 * t), M.glass, p.sx / 2 - t / 2, 0, 0, 3);
        put(new THREE.BoxGeometry(t, p.sy, p.sz + 2 * t), M.glass, -(p.sx / 2 - t / 2), 0, 0, 3);
        put(new THREE.BoxGeometry(p.sx + 2 * t, p.sy, t), M.glass, 0, 0, p.sz / 2 - t / 2, 3);
        put(new THREE.BoxGeometry(p.sx + 2 * t, p.sy, t), M.glass, 0, 0, -(p.sz / 2 - t / 2), 3);
      }
      if (M.water) {
        const hw = Math.max(0.05, p.sy - bot - 0.005);
        put(new THREE.BoxGeometry(Math.max(0.05, p.sx - 2 * t), hw, Math.max(0.05, p.sz - 2 * t)),
          M.water, 0, -(p.sy / 2) + bot + hw / 2, 0, 2);
      }
      return g;
    },
    computed: (p) => [{ key: 'rho', label: '液体密度', value: p.density, unit: 'kg/m³' }],
  },

  pressureProbe: {
    id:'pressureProbe', label:'水压探头', category:'测量',
    desc:'无接触点读数：只有位于开放均匀液体内才显示液体表压。',
    defaults:{params:{radius:.076},physics:{...defaultPhysics('none',0)},render:{material:'orange'}},
    schema:[],
    buildGeometry:p=>new THREE.SphereGeometry(p.radius,16,12),
    spawnY:()=>.5,
    makeMesh(p,material){
      const g=new THREE.Group();
      const mark=new THREE.Mesh(new THREE.SphereGeometry(p.radius,16,12),
         new THREE.MeshBasicMaterial({color:0xffa844}));
      g.add(mark);
      return g;
    },
  },

  conveyor: {
    id: 'conveyor', label: '传送带', category: '表面与结构',
    desc: '水平传送带（固定）：带面以给定速度持续输运其上的物体——「轻放上去先滑动后共速」的经典模型',
    compat: '固定带体；带面切向物理由带速驱动模型接管（a=μg 滑动→共速，教科书口径），带面人字纹随带速滚动',
    // params.speed 带速 m/s（+x 方向为正，负值反向输运）；params.friction 在此语义=带面动摩擦因数 μ
    defaults: { params: { sx: 2.4, sy: 0.16, sz: 0.6, speed: 0.8 }, physics: { ...defaultPhysics('fixed', 0), friction: 0.2, restitution: 0 }, render: { material: 'rubber' } },
    schema: [
      { key: 'sx', label: '带长', unit: 'm', min: 0.5, max: 20, step: 0.1 },
      { key: 'sy', label: '带厚', unit: 'm', min: 0.05, max: 2, step: 0.01 },
      { key: 'sz', label: '带宽', unit: 'm', min: 0.1, max: 6, step: 0.05 },
      { key: 'speed', label: '带速', unit: 'm/s', min: -8, max: 8, step: 0.1 },
    ],
    buildGeometry: (p) => new THREE.BoxGeometry(p.sx, p.sy, p.sz),
    // 带面切向摩擦必须归零（Min 合成规则：min(带 0, 物 μ) = 0）——带对物的切向作用完全交给
    // runtime 的带速驱动模型（a=μg），否则 Rapier 静摩擦会把共速物体按「带其实没动」拖停
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.cuboid(p.sx / 2, p.sy / 2, p.sz / 2)
      .setFriction(0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
    spawnY: (p) => p.sy / 2,
    // 带体基座 + 顶面人字纹带（随带速滚动的运动方向可见性）+ 两侧钢导轨（机器轮廓）；
    // beltScroll 由 runtime 每步消费
    makeMesh: (p, material) => {
      const surf = instrumentSurfaceMaterials(material);
      const lib = getSharedMaterials() || {};
      const base = new THREE.Mesh(new THREE.BoxGeometry(p.sx, p.sy - 0.012, p.sz), material);
      const tex = beltTexture();
      const repX = Math.max(2, Math.round(p.sx / 0.3));   // 人字纹每 30cm 一组
      tex.repeat.set(repX, 1);
      // 带面仍必须逐实例持有滚动 map（offset 是速度语义），但粗糙/法线微结构直接复用
      // 材质库 rubber 的程序化贴图对象；不再有“纯色 + 标量 roughness”的局部孤岛。
      const beltMat = new THREE.MeshPhysicalMaterial({
        map: tex,
        color: 0xffffff,
        roughness: 1.0,
        metalness: 0,
        clearcoat: 0.04,
        clearcoatRoughness: 0.55,
        ...(lib.rubber && lib.rubber.roughnessMap ? { roughnessMap: lib.rubber.roughnessMap } : {}),
        ...(lib.rubber && lib.rubber.normalMap ? { normalMap: lib.rubber.normalMap, normalScale: new THREE.Vector2(0.13, 0.13) } : {}),
      });
      beltMat.name = 'o005-conveyor-belt-rubber';
      beltMat.userData.o005InstrumentSurface = true;
      beltMat.userData.o005SharedProceduralMaps = !!(beltMat.roughnessMap && beltMat.normalMap);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(p.sx, p.sz), beltMat);
      top.rotation.x = -Math.PI / 2;
      top.position.y = p.sy / 2 - 0.006;
      const railH = Math.min(0.06, p.sy * 0.5);
      const railGeo = new THREE.BoxGeometry(p.sx + 0.04, railH, 0.035);
      const railN = new THREE.Mesh(railGeo, surf.rail); railN.position.set(0, p.sy / 2, p.sz / 2 + 0.0175);
      const railS = new THREE.Mesh(railGeo, surf.rail); railS.position.set(0, p.sy / 2, -p.sz / 2 - 0.0175);
      const g = new THREE.Group();
      g.add(base, top, railN, railS);
      g.userData.beltScroll = { tex, unitPerMeter: repX / p.sx };   // offset 增量 = v·dt·unitPerMeter
      return g;
    },
    computed: (p) => [{ key: 'dir', label: '输运方向', value: p.speed > 0 ? '+x' : (p.speed < 0 ? '-x' : '停止'), unit: '' }],
  },

  hinge: {
    id: 'hinge', label: '铰链', category: '绳和约束',
    desc: '连接两实体的转轴关节（绕轴相对转动）；选中基座与摆臂后添加，铰链位置吸附到臂端',
    compat: '需选两个实体：固定锚点+摆杆（revolute 转轴）',
    defaults: { params: { }, physics: defaultPhysics('fixed', 0), render: { material: 'brass' } },
    schema: [],
    buildGeometry: () => new THREE.CylinderGeometry(0.035, 0.035, 0.16, 16),   // 轴柱视觉，置于锚点
    buildCollider: () => null,
    isLink: true,
    linkStatic: true,                              // 轴柱固定在锚点位置（不随两端拉伸）
    spawnY: () => 2.0,
  },

  pulley: {
    id: 'pulley', label: '定滑轮', category: '绳和约束',
    desc: '定滑轮（固定轴承）：跨绳两侧挂 onPulley 小球可演示阿特伍德机张力与加速度',
    compat: '定滑轮（固定、无碰撞体）；配合 onPulley 两球做阿特伍德',
    defaults: { params: { radius: 0.3 }, physics: defaultPhysics('fixed', 0), render: { material: 'brass' } },
    schema: [
      { key: 'radius', label: '半径', unit: 'm', min: 0.1, max: 1.5, step: 0.05 },
    ],
    buildGeometry: (p) => new THREE.CylinderGeometry(p.radius, p.radius, 0.08, 32),
    // R6-036：轮面必须朝 z（跨绳在 XY 竖直平面）——裸 CylinderGeometry 轴沿 Y，渲染成
    // 水平躺平的圆盘（用户实锤「整个场景就一块圆盘」），跨绳绳段/半弧与轮缘全对不上
    makeMesh: (p, material) => {
      const g = new THREE.Group();
      const surf = instrumentSurfaceMaterials(material);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius, 0.08, 32), material);
      wheel.rotation.x = Math.PI / 2;
      // 轮毂/轮轴是机加钢件而不是黄铜轮盘的同色延伸：直接复用库内拉丝暗钢。
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 12), surf.axle);
      axle.rotation.x = Math.PI / 2;
      // 轮面辐条与偏心标记：滑轮是否真实转动必须肉眼可读（带质量滑轮不再是光学对称圆盘）。
      // 轮面法向是 z；辐条只贴在 +z 面，半弧绳不受遮挡。
      const spokeMat = surf.axle || material;
      const spokeX = new THREE.Mesh(new THREE.BoxGeometry(p.radius * 1.55, 0.024, 0.012), spokeMat);
      spokeX.position.z = 0.047;
      const spokeY = new THREE.Mesh(new THREE.BoxGeometry(0.024, p.radius * 1.55, 0.012), spokeMat);
      spokeY.position.z = 0.047;
      const phaseDot = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.014, 12), spokeMat);
      phaseDot.rotation.x = Math.PI / 2;
      phaseDot.position.set(p.radius * 0.58, 0, 0.052);
      g.add(wheel, axle, spokeX, spokeY, phaseDot);
      return g;
    },
    buildCollider: () => null,   // 轮体无碰撞：跨绳球走 onPulley 导轨约束（碰撞体会挡住上升侧）
    spawnY: () => 3.0,
  },

  rope: {
    id: 'rope', label: '绳', category: '绳和约束',
    desc: '连接两个实体的轻绳（仅拉不推）；先选中两个实体再点目录添加，或由解析自动连接',
    compat: '需先选两个实体：按当前距离定长（超长张紧）',
    defaults: { params: { length: 0 }, physics: defaultPhysics('fixed', 0), render: { material: 'rope' } },
    schema: [
      { key: 'length', label: '绳长', unit: 'm', min: 0.05, max: 20, step: 0.05 },
    ],
    buildGeometry: () => new THREE.CylinderGeometry(0.008, 0.008, 1, 12),  // 单位杆；径向 12 段（MAT-76）斜视轮廓更圆
    // 8 段组网格（AG-V2）：runtime _syncRope 逐段摆放——slack 悬链弧、出生跳动、摆动可见
    makeMesh: (p, material) => {
      const g = new THREE.Group();
      const segGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 10);
      for (let i = 0; i < 8; i++) {
        const seg = new THREE.Mesh(segGeo, material);
        seg.position.set(0, 1 - (i + 0.5) / 8, 0);   // 初始沿 Y 单位高直排（缩略图/首帧不是一坨）
        g.add(seg);
      }
      return g;
    },
    buildCollider: () => null,
    isLink: true,                                  // 连接类：无独立 body，runtime 建绳关节并每帧同步网格
    spawnY: () => 0.5,
  },

  spring: {
    id: 'spring', label: '弹簧', category: '绳和约束',
    desc: '连接两个实体的线性弹簧（胡克定律 F=-k·Δx）；可演示简谐振动',
    compat: '需先选两个实体：胡克定律 F=-k·Δx，可设原长/阻尼',
    defaults: { params: { stiffness: 20, restLength: 0.8, damping: 0.5 }, physics: defaultPhysics('fixed', 0), render: { material: 'brass' } },
    schema: [
      { key: 'stiffness', label: '劲度系数', unit: 'N/m', min: 0.5, max: 5000, step: 0.5 },
      { key: 'restLength', label: '原长', unit: 'm', min: 0.1, max: 10, step: 0.05 },
      { key: 'damping', label: '阻尼', unit: '', min: 0, max: 50, step: 0.1 },
    ],
    // 螺旋线圈（AG-V2）：单位高 7 圈管体，runtime 按端距 scale.y 拉伸——
    // 弹簧拉开时圈距变疏（正确的视觉语义），不再是直挺挺一根杆
    // 螺旋线圈（R8 修）：按 restLength 反算圈数（见 springCoilGeometryForLength），
    // runtime 按端距 scale.y 拉伸/压缩——圈数随原长自适应，长弹簧不再被撑成波浪绳
    buildGeometry: (p) => springCoilGeometryForLength(Number(p?.restLength) || 0.8),
    buildCollider: () => null,
    isLink: true,
    spawnY: () => 0.5,
  },

  torsionSpring: {
    id: 'torsionSpring', label: '扭弹簧', category: '绳和约束',
    desc: '绕竖直中心轴的线性扭簧 τ=-κ(θ-θ0)：固定轴承端与 dynamic 转子之间逐步施加真实力矩',
    compat: '需选固定轴承座+绕竖直轴 revolute 的 dynamic 转子；理想无摩擦/无阻尼，轴固定为竖直 Y',
    defaults: { params: { stiffness: 8, restAngle: 0, axis: [0, 1, 0], coils: 5, radius: 0.18 }, physics: defaultPhysics('fixed', 0), render: { material: 'brass' } },
    schema: [
      { key: 'stiffness', label: '扭转刚度 κ', unit: 'N·m/rad', min: 0.001, max: 500, step: 0.1 },
      { key: 'restAngle', label: '平衡角 θ0', unit: 'rad', min: -3.14, max: 3.14, step: 0.01 },
    ],
    buildGeometry: () => new THREE.CylinderGeometry(0.006, 0.006, 0.22, 8),
    // 螺旋扭簧/轴套/固定端臂的静态承载件。runtime 每个物理步按真实 solver 角 θ
    // 重写 coilLine 顶点：簧丝形变是测量结果的视觉化，不是独立动画。
    makeMesh: (p, material) => {
      const g = new THREE.Group();
      const lib = getSharedMaterials() || {};
      const steel = lib.steelDark || material;
      const brass = lib.brass || material;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.30, 16), steel);
      shaft.userData.torsionPart = 'center-shaft';
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.010, 8, 24), steel);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.075;
      collar.userData.torsionPart = 'bearing-collar';
      const anchorArm = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.018, 0.030), brass);
      anchorArm.position.set(0.105, 0.095, 0);
      anchorArm.userData.torsionPart = 'fixed-end-arm';
      const pos = new Float32Array(160 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const coil = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xd7a84f }));
      coil.userData.torsionPart = 'live-coil';
      coil.userData.deco = true;
      const movingArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.014, 0.026), new THREE.MeshBasicMaterial({ color: 0xff5a3c }));
      movingArm.position.set(0.10, -0.09, 0);
      movingArm.userData.torsionPart = 'moving-end-marker';
      g.add(shaft, collar, anchorArm, coil, movingArm);
      g.userData.torsionSpringViz = { coils: p.coils || 5, radius: p.radius || 0.18 };
      return g;
    },
    buildCollider: () => null,
    isLink: true,
    linkStatic: true,
    spawnY: () => 1.0,
  },

  flywheelBrake: {
    id: 'flywheelBrake', label: '飞轮摩擦制动器', category: '绳和约束',
    desc: '盘式制动钳的集总库仑摩擦扭矩律 τf=μNR：每步读真实 solver ω，反向制动并在静止时钳制到零',
    compat: '需选固定轴承/制动支架+绕竖直轴 revolute 的 dynamic 飞轮；N 是理想化正压力输入，不是接触块变形模型',
    defaults: { params: { frictionCoefficient: 0.45, normalForce: 8, radius: 0.30, axis: [0, 1, 0], contactAngle: 0 }, physics: defaultPhysics('fixed', 0), render: { material: 'steelDark' } },
    schema: [
      { key: 'frictionCoefficient', label: '制动摩擦系数 μ', unit: '', min: 0, max: 2, step: 0.01 },
      { key: 'normalForce', label: '正压力 N', unit: 'N', min: 0, max: 5000, step: 0.1 },
      { key: 'radius', label: '有效制动半径 R', unit: 'm', min: 0.01, max: 2, step: 0.005 },
      { key: 'contactAngle', label: '钳位方位角', unit: 'rad', min: -3.14, max: 3.14, step: 0.01 },
    ],
    buildGeometry: () => new THREE.BoxGeometry(0.1, 0.1, 0.1),
    // 盘式制动钳/上下制动块/正压力箭头/有效半径臂/切向摩擦箭头。
    // 这是 torque-law 的示意几何：视觉明确接触位置与力臂，物理 τf 仍由 runtime
    // 每步根据真实 solver ω 施加；它不冒充 Rapier 接触块变形求解。
    makeMesh: (p, material) => {
      const g = new THREE.Group();
      const lib = getSharedMaterials() || {};
      const steel = lib.steelDark || material;
      const rubber = lib.rubber || material;
      const orange = lib.signalOrange || material;
      const R = Math.max(0.05, Number(p.radius) || 0.30);
      const mk = (geo, mat, x, y, z, part) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        if (part) m.userData.brakePart = part;
        m.castShadow = true;
        return m;
      };
      // 上下摩擦块夹住水平飞轮盘面；摩擦块材料与钢钳体颜色分离。
      g.add(mk(new THREE.BoxGeometry(0.105, 0.032, 0.15), rubber, R, 0.073, 0, 'pad-top'));
      g.add(mk(new THREE.BoxGeometry(0.105, 0.032, 0.15), rubber, R, -0.073, 0, 'pad-bottom'));
      // 外侧钳桥与上下钳臂。
      g.add(mk(new THREE.BoxGeometry(0.055, 0.23, 0.17), steel, R + 0.082, 0, 0, 'caliper-bridge'));
      g.add(mk(new THREE.BoxGeometry(0.14, 0.035, 0.17), steel, R + 0.02, 0.116, 0, 'caliper-jaw-top'));
      g.add(mk(new THREE.BoxGeometry(0.14, 0.035, 0.17), steel, R + 0.02, -0.116, 0, 'caliper-jaw-bottom'));
      // 有效半径臂：转轴到制动衬片中心的灰蓝细杆+端点。
      const arm = mk(new THREE.BoxGeometry(R, 0.010, 0.014), steel, R / 2, 0.128, 0, 'radius-arm');
      arm.castShadow = false;
      g.add(arm);
      const dot = mk(new THREE.SphereGeometry(0.022, 12, 8), orange, R, 0.128, 0, 'radius-end');
      dot.castShadow = false;
      g.add(dot);
      // 正压力箭头：上下相向压紧。箭头只做教学语义，不代表已建接触块碰撞体。
      for (const sgn of [1, -1]) {
        const arr = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.075, 10), orange);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.052, 12), orange);
        cone.rotation.x = sgn > 0 ? Math.PI : 0;
        shaft.position.y = sgn * 0.028;
        cone.position.y = -sgn * 0.025;
        arr.add(shaft, cone);
        arr.position.set(R, sgn * 0.175, 0);
        arr.userData.brakePart = sgn > 0 ? 'normal-arrow-top' : 'normal-arrow-bottom';
        g.add(arr);
      }
      // 切向摩擦力箭头（默认 +z，运行态按真实 ω 符号翻转）；力矩弧在水平面内。
      const fa = new THREE.Group();
      const fs = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 10), orange);
      fs.rotation.x = Math.PI / 2;
      fs.position.z = 0.065;
      const fc = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.058, 12), orange);
      fc.rotation.x = Math.PI / 2;
      fc.position.z = 0.15;
      fa.add(fs, fc);
      fa.position.set(R, 0.108, -0.03);
      fa.userData.brakePart = 'friction-arrow';
      g.add(fa);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.007, 8, 36, Math.PI * 1.35), orange);
      arc.rotation.x = Math.PI / 2;
      arc.position.y = 0.155;
      arc.userData.brakePart = 'torque-arc';
      arc.castShadow = false;
      g.add(arc);
      g.userData.flywheelBrakeViz = { radius: R, contactAngle: Number(p.contactAngle) || 0 };
      return g;
    },
    buildCollider: () => null,
    isLink: true,
    linkStatic: true,
    spawnY: () => 1.0,
  },

  doubleRodEM: {
    id: 'doubleRodEM', label: '双杆电磁感应回路', category: '绳和约束',
    desc: '平行光滑导轨双杆电磁感应耦合：每步读真实 solver 速度计算 ε=BL(v1-v2)、I=ε/R 与安培力 FA=BIL 双向驱动/阻碍',
    compat: '绑定两根在匀强磁场平行导轨上沿同一方向平动的 dynamic 导体杆（杆1为主杆，杆2为从杆）',
    defaults: { params: { magneticField: 1.0, railLength: 1.0, resistance: 1.0, R1: 0.5, R2: 0.5, driveAxis: [1, 0, 0], fieldAxis: [0, 1, 0] }, physics: defaultPhysics('fixed', 0), render: { material: 'copper' } },
    schema: [
      { key: 'magneticField', label: '磁感应强度 B', unit: 'T', min: -20, max: 20, step: 0.1 },
      { key: 'railLength', label: '导轨间距 L', unit: 'm', min: 0.1, max: 10, step: 0.05 },
      { key: 'resistance', label: '回路总电阻 R', unit: 'Ω', min: 0.05, max: 100, step: 0.05 },
      { key: 'R1', label: '杆1电阻 R1', unit: 'Ω', min: 0, max: 100, step: 0.05 },
      { key: 'R2', label: '杆2电阻 R2', unit: 'Ω', min: 0, max: 100, step: 0.05 },
    ],
    buildGeometry: () => new THREE.BoxGeometry(0.1, 0.1, 0.1),
    makeMesh: (p) => {
      const g = new THREE.Group();
      const loopMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.3,
      });
      const arrowMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.2,
      });
      const faMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      });
      const extMat = new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x16a34a,
        emissiveIntensity: 0.4,
        roughness: 0.3,
      });
      const mkSeg = (part) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.022, 0.022), loopMat);
        m.userData.emPart = part;
        m.castShadow = false;
        return m;
      };
      g.add(mkSeg('loop-front'), mkSeg('loop-back'), mkSeg('loop-rod1'), mkSeg('loop-rod2'));
      const mkCone = (part, mat) => {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 12), mat);
        c.userData.emPart = part;
        c.castShadow = false;
        return c;
      };
      g.add(mkCone('curr-front', arrowMat), mkCone('curr-back', arrowMat), mkCone('curr-rod1', arrowMat), mkCone('curr-rod2', arrowMat));
      const mkForceArrow = (part, mat) => {
        const ag = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.0, 10), mat);
        shaft.rotation.z = -Math.PI / 2;
        shaft.position.x = 0.5;
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.14, 12), mat);
        head.rotation.z = -Math.PI / 2;
        head.position.x = 1.07;
        ag.add(shaft, head);
        ag.userData.emPart = part;
        return ag;
      };
      g.add(mkForceArrow('ampere-rod1', faMat), mkForceArrow('ampere-rod2', faMat), mkForceArrow('extforce-rod1', extMat));
      g.userData.doubleRodEMViz = {
        railLength: Math.max(0.1, Number(p.railLength) || 1.0),
        loopMat,
        arrowMat,
      };
      return g;
    },
    buildCollider: () => null,
    isLink: true,
    linkStatic: true,
    spawnY: () => 0.3,
  },

  track: {
    id: 'track', label: '离心U型凹槽轨道', category: '轨道和曲面',
    desc: '单真源 3D 螺旋错位 U 型凹槽 + 竖直圆环（槽口全程朝环心，单侧法向支撑；高释稳过环、低释真实脱轨）',
    compat: '固定凹槽轨道；球设 onTrack 沿内凹槽面真实单侧滑动',
    defaults: { params: { arcFraction: 0.61 }, physics: defaultPhysics('fixed', 0), render: { material: 'titanium' } },
    schema: [
      { key: 'arcFraction', label: '开口比', unit: '', min: 0.3, max: 0.9, step: 0.01 },
    ],
    buildGeometry: () => getSolidTroughGeometries().outerGeo,
    // 单真源实体 U 型凹槽：
    // ① 内凹滑行面（亮银灰缎面金属）+ 外实体厚壁壳与倒角唇边（冷钛灰），与物理单侧接触面严格同源；
    // ② 槽背外侧精密加强肋 + 3D 坐标立柱 + 环外三点支架（零横梁穿越球路，零自相交）。
    makeMesh: (p, material) => {
      const g = new THREE.Group();
      const mats = getSharedMaterials() || {};
      const surf = instrumentSurfaceMaterials(material);
      const standMat = surf.stand;
      const trimMat = mats.brass || material;
      // 内滑行面/外厚壁/唇边压条保留三种明度语义，但不再各自创建无纹理孤岛材质。
      // 三者均为材质库拉丝金属的一次性共享克隆，roughness/normal/qTier 贴图链路完全一致。
      const innerMat = surf.trackInner;
      const outerMat = surf.trackOuter;
      const lipTrimMat = surf.lipTrim;

      const { innerGeo, outerGeo } = getSolidTroughGeometries();
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      innerMesh.receiveShadow = true;
      innerMesh.castShadow = false;
      g.add(innerMesh);

      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      outerMesh.castShadow = true;
      outerMesh.receiveShadow = true;
      g.add(outerMesh);

      // 两侧外唇缘精加工金属压条：清晰勾勒 3D 螺旋错位轮廓，全程位于槽外缘不侵占球路
      const Rin = TRACK_META.troughInnerRadius || 0.094;
      const wallT = TRACK_META.wallThickness || 0.016;
      const Rout = Rin + wallT;
      const aMax = TRACK_META.lipHalfRad || (58 * Math.PI / 180);
      const caM = Math.cos(aMax), saM = Math.sin(aMax);
      for (const sgn of [-1, 1]) {
        const edgePts = [];
        for (let i = 0; i < TRACK_CONTACT_POINTS.length; i++) {
          const pc = TRACK_CONTACT_POINTS[i];
          const fr = TRACK_FRAMES[i];
          const nx = fr[3], ny = fr[4], nz = fr[5];
          const bx = fr[6], by = fr[7], bz = fr[8];
          const ax = pc[0] + nx * Rin, ay = pc[1] + ny * Rin, az = pc[2] + nz * Rin;
          const rLip = Rout - 0.002;
          edgePts.push(new THREE.Vector3(
            ax + (-caM * nx + sgn * saM * bx) * rLip,
            ay + (-caM * ny + sgn * saM * by) * rLip,
            az + (-caM * nz + sgn * saM * bz) * rLip
          ));
        }
        const curve = new THREE.CatmullRomCurve3(edgePts, false, 'catmullrom', 0.05);
        const rim = new THREE.Mesh(new THREE.TubeGeometry(curve, 340, 0.0045, 6, false), lipTrimMat);
        rim.castShadow = true;
        g.add(rim);
      }

      // 槽背外侧加强肋（纯外侧弧箍：zAxis=-T 使弧段从 -aMax 经 -N 外背扫到 +aMax，绝不伸入槽口）
      const ribGeo = new THREE.TorusGeometry(Rout + 0.003, 0.0045, 6, 14, aMax * 1.84);
      const upY = new THREE.Vector3(0, 1, 0);
      const ribM = new THREE.Matrix4();
      const totalLen = TRACK_ARCLEN[TRACK_ARCLEN.length - 1] || 1;
      for (let d = 0.28; d < totalLen - 0.18; d += 0.56) {
        let k = 1;
        while (k < TRACK_ARCLEN.length - 1 && TRACK_ARCLEN[k] < d) k++;
        const pc = TRACK_CONTACT_POINTS[k];
        const fr = TRACK_FRAMES[k];
        const T = new THREE.Vector3(fr[0], fr[1], fr[2]);
        const N = new THREE.Vector3(fr[3], fr[4], fr[5]);
        const B = new THREE.Vector3(fr[6], fr[7], fr[8]);
        const arcCenter = new THREE.Vector3(pc[0] + N.x * Rin, pc[1] + N.y * Rin, pc[2] + N.z * Rin);
        // zAxis = -T → yAxis = (-T) × xAxis = +cos(a)·B - sin(a)·N，弧中点严格落在 -N 槽背外侧
        const ha = aMax * 0.92;
        const xAxis = N.clone().multiplyScalar(-Math.cos(ha)).addScaledVector(B, -Math.sin(ha)).normalize();
        const zAxis = T.clone().negate();
        const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
        ribM.makeBasis(xAxis, yAxis, zAxis);
        const rib = new THREE.Mesh(ribGeo, standMat);
        rib.position.copy(arcCenter);
        rib.quaternion.setFromRotationMatrix(ribM);
        rib.castShadow = true;
        g.add(rib);
      }

      const cyl = new THREE.CylinderGeometry(1, 1, 1, 18);
      const addPost = (x, topY, z, rad = 0.024) => {
        const h = Math.max(0.04, topY);
        const post = new THREE.Mesh(cyl, standMat);
        post.scale.set(rad, h, rad);
        post.position.set(x, h / 2, z);
        post.castShadow = true;
        g.add(post);
        const foot = new THREE.Mesh(cyl, standMat);
        foot.scale.set(rad * 3.2, 0.016, rad * 3.2);
        foot.position.set(x, 0.008, z);
        foot.castShadow = true;
        g.add(foot);
      };
      const addStrut = (p1, p2, rad = 0.015) => {
        const v1 = new THREE.Vector3(...p1), v2 = new THREE.Vector3(...p2);
        const diff = new THREE.Vector3().subVectors(v2, v1);
        const len = diff.length();
        if (len < 1e-4) return;
        const bar = new THREE.Mesh(cyl, standMat);
        bar.scale.set(rad, len, rad);
        bar.position.copy(v1).add(v2).multiplyScalar(0.5);
        bar.quaternion.setFromUnitVectors(upY, diff.normalize());
        bar.castShadow = true;
        g.add(bar);
      };

      // 3D 立柱（精准落在进轨 zIn 与出轨 zOut 外底面，顶法兰下沉避让 32° 斜坡倾角，绝不穿入内凹槽）
      for (const [px, py, pz] of (TRACK_META.pylonAnchors3D || [])) {
        const postTop = Math.max(0.03, py - 0.012);
        addPost(px, postTop, pz, 0.024);
        const cap = new THREE.Mesh(cyl, standMat);
        cap.scale.set(0.038, 0.012, 0.038);
        cap.position.set(px, Math.max(0.02, py - 0.018), pz);
        g.add(cap);
      }

      // 环轨外侧三点精密支座（右腰/左腰外挑立柱 + 后侧环顶悬臂柱，全程不遮挡不穿槽）
      const ls = TRACK_META.loopSupports;
      if (ls) {
        if (ls.right) {
          const [rx, ry, rz] = ls.right;
          const postX = rx + 0.075;
          addPost(postX, ry, rz, 0.022);
          addStrut([postX, ry, rz], [rx - 0.004, ry, rz], 0.016);
        }
        if (ls.left) {
          const [lx, ly, lz] = ls.left;
          const postX = lx - 0.075;
          addPost(postX, ly, lz, 0.022);
          addStrut([postX, ly, lz], [lx + 0.004, ly, lz], 0.016);
        }
        if (ls.top) {
          const [tx, ty, tz] = ls.top;
          const mastZ = tz - 0.28;
          addPost(tx, ty, mastZ, 0.025);
          addStrut([tx, ty - 0.002, mastZ], [tx, ty - 0.002, tz], 0.017);
        }
      }

      // 出口左右外唇端头黄铜收口饰珠（明示开放式导轨终止，绝不侵入通道）
      {
        const iLast = TRACK_CONTACT_POINTS.length - 1;
        const pc = TRACK_CONTACT_POINTS[iLast];
        const fr = TRACK_FRAMES[iLast];
        const nx = fr[3], ny = fr[4], nz = fr[5];
        const bx = fr[6], by = fr[7], bz = fr[8];
        const ax = pc[0] + nx * Rin, ay = pc[1] + ny * Rin, az = pc[2] + nz * Rin;
        const rMid = (Rin + Rout) * 0.5;
        for (const sgn of [-1, 1]) {
          const cap = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), trimMat);
          cap.position.set(
            ax + (-caM * nx + sgn * saM * bx) * rMid,
            ay + (-caM * ny + sgn * saM * by) * rMid,
            az + (-caM * nz + sgn * saM * bz) * rMid
          );
          cap.castShadow = true;
          g.add(cap);
        }
      }
      return g;
    },
    buildCollider: () => null,                     // 物理走单真源单侧法向凹槽约束，与渲染槽底完全同源
    spawnY: () => 0.02,
  },

  curvedRamp: {
    id: 'curvedRamp', label: '曲面坡道', category: '轨道和曲面',
    desc: '幂律曲面滑道（曲率指数>1 凹面底端渐平 / <1 凸面拱顶可脱离），接触式真实法向力',
    compat: '固定滑道；与球/块真实接触（凹面压紧、凸面足够快会脱离）；摩擦成对生效（取 min）',
    defaults: { params: { length: 2.4, height: 1.0, width: 0.5, curveExp: 1.4 }, physics: { ...defaultPhysics('fixed', 0), friction: 0.3, restitution: 0.05 }, render: { material: 'marble' } },
    schema: [
      { key: 'length', label: '底边长', unit: 'm', min: 0.3, max: 12, step: 0.05 },
      { key: 'height', label: '落差', unit: 'm', min: 0.05, max: 6, step: 0.05 },
      { key: 'width', label: '宽', unit: 'm', min: 0.1, max: 6, step: 0.05 },
      { key: 'curveExp', label: '曲率指数', unit: '', min: 0.3, max: 3, step: 0.05 },
    ],
    buildGeometry: (p) => {
      const m = curvedMeshData(p.length, p.height, p.width, p.curveExp ?? 1.4);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.verts, 3));
      g.setIndex(new THREE.BufferAttribute(m.idx, 1));
      g.computeVertexNormals();
      return g;
    },
    buildCollider: (RAPIER, p) => {
      const m = curvedMeshData(p.length, p.height, p.width, p.curveExp ?? 1.4);
      // FIX_INTERNAL_EDGES：不修内边则球在 trimesh 上每帧吃鬼接触——实测能量蒸发 97%/弹跳失真（B5 实锤）
      return RAPIER.ColliderDesc.trimesh(m.verts, m.idx, RAPIER.TriMeshFlags ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined);
    },
    spawnY: () => 0.02,
    computed: (p) => {
      const pe = p.curveExp ?? 1.4;
      const thTop = Math.atan(pe * p.height / p.length) * 180 / Math.PI;
      const thBot = pe > 1 ? 0 : (pe < 1 ? 90 : thTop);   // 凹面底端切平 / 凸面底端趋竖直
      return [
        { key: 'slopeTopDeg', label: '顶端切线角', value: +thTop.toFixed(1), unit: '°' },
        { key: 'slopeBotDeg', label: '底端切线角', value: +thBot.toFixed(1), unit: '°' },
      ];
    },
  },

  bowl: {
    id: 'bowl', label: '碗形曲面', category: '轨道和曲面',
    desc: '球冠内曲面碗（薄壳接触）：小球碗内往复震荡，微幅周期 T≈2π√((Rs−r)/g)，曲面版单摆',
    compat: '固定碗面；球在腔内真实接触，能量守恒可对照；深径比钳 ≤0.88（球冠几何上限）',
    defaults: { params: { radius: 0.8, depth: 0.35 }, physics: { ...defaultPhysics('fixed', 0), friction: 0.3, restitution: 0.05 }, render: { material: 'marble' } },
    schema: [
      { key: 'radius', label: '碗口半径', unit: 'm', min: 0.3, max: 2.5, step: 0.05 },
      { key: 'depth', label: '碗深', unit: 'm', min: 0.05, max: 1.5, step: 0.05 },
    ],
    buildGeometry: (p) => {
      const m = bowlMeshData(p.radius, p.depth);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.verts, 3));
      g.setIndex(new THREE.BufferAttribute(m.idx, 1));
      g.computeVertexNormals();
      return g;
    },
    buildCollider: (RAPIER, p) => {
      const m = bowlMeshData(p.radius, p.depth);
      // FIX_INTERNAL_EDGES：不修内边则球在 trimesh 上每帧吃鬼接触——实测能量蒸发 97%/弹跳失真（B5 实锤）
      return RAPIER.ColliderDesc.trimesh(m.verts, m.idx, RAPIER.TriMeshFlags ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined);
    },
    spawnY: () => 0.02,
    computed: (p) => {
      const D = Math.min(p.depth, p.radius * 0.88);
      const Rs = (p.radius * p.radius + D * D) / (2 * D);
      return [
        { key: 'sphereR', label: '等效球面半径', value: +Rs.toFixed(3), unit: 'm' },
        { key: 'smallT', label: '微幅周期参考', value: +(2 * Math.PI * Math.sqrt(Rs / 9.81)).toFixed(3), unit: 's' },
      ];
    },
  },

  waveFloor: {
    id: 'waveFloor', label: '波浪路面', category: '轨道和曲面',
    desc: '双频正弦叠加起伏路面（不规则地形）：法向力随坡度连续变化，球速快时波峰会颠簸跳离',
    compat: '固定路面；真实接触——最大坡度≈atan(2π·波幅/波长·1.35)，与球/块摩擦成对生效',
    defaults: { params: { sx: 6, sz: 1.6, waveLen: 0.8, waveAmp: 0.05 }, physics: { ...defaultPhysics('fixed', 0), friction: 0.3, restitution: 0.1 }, render: { material: 'marble' } },
    schema: [
      { key: 'sx', label: '路长', unit: 'm', min: 1, max: 20, step: 0.5 },
      { key: 'sz', label: '路宽', unit: 'm', min: 0.4, max: 8, step: 0.2 },
      { key: 'waveLen', label: '波长', unit: 'm', min: 0.2, max: 3, step: 0.05 },
      { key: 'waveAmp', label: '波幅', unit: 'm', min: 0.005, max: 0.25, step: 0.005 },
    ],
    buildGeometry: (p) => {
      const m = waveFloorMeshData(p.sx, p.sz, p.waveLen, p.waveAmp);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.verts, 3));
      g.setIndex(new THREE.BufferAttribute(m.idx, 1));
      g.computeVertexNormals();
      return g;
    },
    buildCollider: (RAPIER, p) => {
      const m = waveFloorMeshData(p.sx, p.sz, p.waveLen, p.waveAmp);
      // FIX_INTERNAL_EDGES：不修内边则球在 trimesh 上每帧吃鬼接触——实测能量蒸发 97%/弹跳失真（B5 实锤）
      return RAPIER.ColliderDesc.trimesh(m.verts, m.idx, RAPIER.TriMeshFlags ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined);
    },
    // R6-037 安全底衬：trimesh 薄壳特定入射角仍漏球（waveRoad 预置实测 2s 折返后穿面坠至
    // −11m 出画）。顶面低于最深波谷 1cm，仅泄漏兜底——正常接触全在 trimesh 面上。
    // R7 加宽成兜底盆（x×1.6/z×3）：波浪横向调制把球 z 向漂移出 1.2m 窄路侧缘（实测
    // ~2s 滚出边缘直坠）——侧坠也要接住，p49 出画间歇爆红根因
    buildExtraColliders: (RAPIER, p) => [
      RAPIER.ColliderDesc.cuboid(p.sx * 0.8, 0.05, p.sz * 1.5).setTranslation(0, -(p.waveAmp * 1.35 + 0.06), 0),
    ],
    spawnY: () => 0.02,
    computed: (p) => [
      { key: 'maxSlopeDeg', label: '最大坡度', value: +(Math.atan(2 * Math.PI * p.waveAmp / p.waveLen * 1.35) * 180 / Math.PI).toFixed(1), unit: '°' },
    ],
  },


  field: {
    id: 'field', label: '匀强场区域', category: '电磁场',
    desc: '盒形匀强/交变电场或磁场区域（无碰撞、无质量）：vector 是峰值参考向量；time 可选，runtime 每个 Boris 子步按真实时间乘 sine/square 标量采样',
    compat: '数据/可视化区域；可与带电粒子交叠，不阻挡物体；时间场只调制幅值/方向，不伪造场区外电场',
    defaults: {
      params: JSON.parse(JSON.stringify(FIELD_DEFAULT_PARAMS)),
      physics: { ...defaultPhysics('none', 0), gravityScale: 0 },
      render: { material: 'glass' },
    },
    schema: [
      { key: 'field', label: '场类型', kind: 'select', options: [
        { value: 'electric', label: '电场 E' },
        { value: 'magnetic', label: '磁场 B' },
      ] },
      { key: 'vector', label: '峰值场向量', unit: 'V/m 或 T', kind: 'vector', step: 0.1 },
      { key: 'bottleEnabled', label: '连续二次磁瓶（轴+x）', kind: 'bottleToggle' },
      { key: 'bottleK', label: '磁瓶曲率 k', unit: 'T/m²', path: 'profile.curvatureK', min: 0, max: 100, step: 0.05 },
      { key: 'capacitorEnabled', label: '平行板电容器', kind: 'capacitorToggle' },
      { key: 'capVoltage', label: '极板电压 V', unit: 'V', path: 'profile.voltage', min: -1000000, max: 1000000, step: 0.005 },
      { key: 'capSeparation', label: '板间距 d', unit: 'm', path: 'profile.plateSeparation', min: 0.01, max: 10, step: 0.005 },
      { key: 'capLength', label: '极板长度', unit: 'm', path: 'profile.plateLength', min: 0.02, max: 20, step: 0.01 },
      { key: 'capWidth', label: '极板宽度', unit: 'm', path: 'profile.plateWidth', min: 0.02, max: 20, step: 0.01 },
      { key: 'capPermittivity', label: '介电常数 ε', unit: 'F/m', path: 'profile.permittivity', min: 1e-13, max: 1e-6, step: 1e-13 },
      { key: 'capNormalAxis', label: '法向轴(+→−)', kind: 'select', path: 'profile.normalAxis', options: [
        { value: '+x', label: '+x' }, { value: '-x', label: '−x' },
        { value: '+y', label: '+y' }, { value: '-y', label: '−y' },
        { value: '+z', label: '+z' }, { value: '-z', label: '−z' },
      ] },
      { key: 'pointChargeEnabled', label: '点源电荷/带电球', kind: 'pointChargeToggle' },
      { key: 'pcCharge', label: '源电荷 Q', unit: 'C', path: 'profile.charge', min: -0.001, max: 0.001, step: 0.00000000001 },
      { key: 'pcRadius', label: '带电球半径 a', unit: 'm', path: 'profile.radius', min: 0.005, max: 2, step: 0.005 },
      { key: 'pcPermittivity', label: '介电常数 ε', unit: 'F/m', path: 'profile.permittivity', min: 1e-13, max: 1e-6, step: 1e-13 },
      { key: 'pcCenter', label: '源中心（随实体中心）', unit: 'm', kind: 'vector', path: 'profile.center', step: 0.05 },
      { key: 'halfExtents', label: '半尺寸', unit: 'm', kind: 'vector', path: 'bounds.halfExtents', min: 0.01, max: 500, step: 0.05 },
      { key: 'center', label: '中心', unit: 'm', kind: 'vector', path: 'bounds.center', step: 0.1 },
      { key: 'timeDependent', label: '启用时间交变', kind: 'timeToggle' },
      { key: 'timeWaveform', label: '交变波形', kind: 'select', path: 'time.waveform', options: [
        { value: 'sine', label: '正弦 sine' },
        { value: 'square', label: '方波 square' },
      ] },
      { key: 'timeFrequencyHz', label: '交变频率', unit: 'Hz', path: 'time.frequencyHz', min: 0.001, max: TIME_FIELD_LIMITS.frequencyHzMax, step: 0.001 },
      { key: 'timePhase', label: '初相位', unit: 'rad', path: 'time.phase', min: -TIME_FIELD_LIMITS.phaseMax, max: TIME_FIELD_LIMITS.phaseMax, step: 0.01 },
      { key: 'timeAmplitude', label: '交变幅值', unit: 'V/m 或 T', path: 'time.amplitude', min: 0.000001, max: 1e6, step: 0.01 },
      { key: 'timeDirection', label: '交变方向', kind: 'vector', path: 'time.direction', step: 0.05 },
      { key: 'enabled', label: '启用', kind: 'boolean' },
    ],
    computed: (p) => {
      if (p?.profile?.kind === POINT_CHARGE_KIND) {
        const d = derivePointCharge(p.profile);
        if (!d) return [];
        return [
          { key: 'pcK', label: 'k=1/(4πɛ)', value: +d.k.toExponential(5), unit: 'N·m²/C²' },
          { key: 'pcEsurface', label: '表面峰值 |E|', value: +d.surfaceField.toExponential(4), unit: 'V/m' },
          { key: 'pcBoundary', label: '边界语义', value: p.profile.boundary === 'unbounded' ? '全空间 unbounded，无截断' : String(p.profile.boundary || '缺失'), unit: '' },
        ];
      }
      if (p?.profile?.kind !== PARALLEL_PLATE_CAPACITOR_KIND) return [];
      const d = deriveParallelPlateCapacitor(p.profile);
      if (!d) return [];
      const sci = (x) => Number(x).toExponential(3);
      return [
        { key: 'capE', label: '派生 E=V/d', value: +d.electricField.toFixed(4), unit: 'V/m' },
        { key: 'capC', label: '派生 C=εA/d', value: sci(d.capacitance), unit: 'F' },
        { key: 'capQ', label: '派生 Q=CV', value: sci(d.charge), unit: 'C' },
        { key: 'capU', label: '派生 U=½CV²', value: sci(d.energy), unit: 'J' },
        { key: 'capIdeal', label: '理想化披露', value: '边缘场 ignored；盒外 E=0', unit: '' },
      ];
    },
    buildGeometry: (p) => {
      const n = normalizeFieldComponentParams(p);
      if (n.profile?.kind === POINT_CHARGE_KIND) return new THREE.SphereGeometry(Math.max(0.01, Number(n.profile.radius) || 0.02), 8, 6);
      const he = n.bounds.halfExtents;
      return new THREE.BoxGeometry(he[0] * 2, he[1] * 2, he[2] * 2);
    },
    makeMesh: (p) => makeFieldMesh(p),
    buildCollider: () => null,          // 场区域永无碰撞体；质量权威也不存在（body:none）
    spawnY: (p) => {
      const n = normalizeFieldComponentParams(p);
      return n.profile?.kind === POINT_CHARGE_KIND ? Math.max(0.02, Number(n.profile.radius) || 0.02) : n.bounds.halfExtents[1];
    },
    paramsRebuild: true,
    isFieldRegion: true,
  },

  detector: {
    id: 'detector', label: '荧光探测屏', category: '电磁场',
    desc: '薄矩形荧光/探测屏（无碰撞、无质量）：Boris 带电粒子的子步线段穿过局部 XY 屏面且落在矩形内时记录 time/pos/speed；默认停在屏面，可配置穿过',
    compat: '可自由旋转/缩放/选中编辑；不阻挡刚体，不伪装 Rapier collision；命中亮斑是 runtime 探测器事件可视化',
    defaults: {
      params: { ...DETECTOR_DEFAULT_PARAMS },
      physics: { ...defaultPhysics('none', 0), gravityScale: 0 },
      render: { material: 'glass' },
    },
    schema: [
      { key: 'sx', label: '屏宽', unit: 'm', min: 0.05, max: 20, step: 0.05 },
      { key: 'sy', label: '屏高', unit: 'm', min: 0.05, max: 20, step: 0.05 },
      { key: 'thickness', label: '视觉厚度', unit: 'm', min: 0.002, max: 0.2, step: 0.002 },
      { key: 'enabled', label: '启用探测', kind: 'boolean' },
      { key: 'stopOnHit', label: '命中后停住', kind: 'boolean' },
      { key: 'showGrid', label: '显示网格', kind: 'boolean' },
    ],
    buildGeometry: (p) => {
      const n = normalizeDetectorComponentParams(p);
      return new THREE.BoxGeometry(n.sx, n.sy, n.thickness);
    },
    makeMesh: (p) => makeDetectorMesh(p),
    buildCollider: () => null,          // 永无碰撞体；runtime 对粒子轨迹做几何求交，不是 Rapier collision
    spawnY: (p) => normalizeDetectorComponentParams(p).sy / 2,
    paramsRebuild: true,
    isDetector: true,
  },

  celestial: {
    id: 'celestial', label: '天体', category: '天体',
    desc: '参与成对引力作用的球状天体（不受世界重力，physics.gravitating）；ring=1 挂 26.7° 倾角行星环',
    compat: '参与成对引力（场景 G）；不与世界重力作用；行星环仅视觉不参与碰撞',
    // 渲染半径与引力质量分离：radius 只是视觉/碰撞尺寸，mass 才是引力质量（物理实体与视觉实体分离）
    defaults: {
      params: { radius: 0.5, ring: 0 },
      physics: {
        body: 'dynamic', mass: 100, friction: 0, restitution: 0.5,
        linvel: [0, 0, 0], angvel: [0, 0, 0],
        linDamping: 0, angDamping: 0, gravityScale: 0, gravitating: true,
      },
      render: { material: 'sun' },
    },
    schema: [
      { key: 'radius', label: '半径', unit: 'm', min: 0.05, max: 4, step: 0.05 },
      { key: 'ring', label: '行星环', unit: '', min: 0, max: 1, step: 1 }, // MAT-68：0/1 开关
    ],
    buildGeometry: (p) => new THREE.SphereGeometry(p.radius, 48, 32),
    makeMesh: (p, material) => celestialGroup(p, material), // MAT-68：可选环，Group 结构
    buildCollider: (RAPIER, p) => RAPIER.ColliderDesc.ball(p.radius),
    spawnY: (p) => p.radius,
    inertiaY: (p, m) => 0.4 * m * p.radius * p.radius,
  },

  marker: {
    id: 'marker', label: '关键点标记', category: '测量和教学',
    desc: '竖直小旗标注（固定、无碰撞）：标出题目关键点/初始位置等教学标注',
    compat: '纯视觉教学标注（固定、无碰撞、不参与物理与测量计算）',
    defaults: { params: { height: 0.42 }, physics: { body: 'fixed', mass: 0, friction: 0.4, restitution: 0.2, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0.05, angDamping: 0.05, gravityScale: 1 }, render: { material: 'brass' } },
    schema: [
      { key: 'height', label: '旗杆高', unit: 'm', min: 0.1, max: 2, step: 0.02 },
    ],
    buildGeometry: (p) => new THREE.CylinderGeometry(0.012, 0.012, p.height, 8),
    makeMesh: (p, material) => markerGroup(p.height, material),
    buildCollider: () => null,           // 纯标注：无碰撞体
    spawnY: (p) => p.height / 2,
  },

  speedSensor: {
    id: 'speedSensor', label: '速度传感器', category: '测量和教学',
    desc: '绑定一个动态体，运行时实时读其速度大小与分量（固定、无碰撞）',
    compat: '需先选一个动态实体：传感器实时显示该体速度',
    defaults: { params: { }, physics: { body: 'fixed', mass: 0, friction: 0.4, restitution: 0.2, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0.05, angDamping: 0.05, gravityScale: 1 }, render: { material: 'brass' } },
    schema: [],
    buildGeometry: () => new THREE.ConeGeometry(0.06, 0.16, 12),
    buildCollider: () => null,
    spawnY: () => 0.5,
    isSensor: true,                      // 放置语义：选 1 个动态体绑定
  },

  timer: {
    id: 'timer', label: '计时器', category: '测量和教学',
    desc: '默认记录中心穿过可见开口的时刻。属性可启用理想光束，测量对齐箱形车体的遮光时长。',
    compat: '先选一个动态实体再放门；保留首过时刻，后续反向穿越单独计数。',
    defaults: { params: { height: 0.9, width: 0.72 }, physics: { body: 'fixed', mass: 0, friction: 0.4, restitution: 0.2, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0.05, angDamping: 0.05, gravityScale: 1 }, render: { material: 'steelDark' } },
    schema: [
      { key: 'height', label: '门柱高', unit: 'm', min: 0.2, max: 3, step: 0.05 },
      { key: 'width', label: '开口宽', unit: 'm', min: 0.2, max: 3, step: 0.05 },
    ],
    buildGeometry: (p) => new THREE.BoxGeometry(0.045, p.height ?? 0.9, (p.width ?? 0.72) + 0.045),
    makeMesh(p, material) {
      const height=p.height??0.9, width=p.width??0.72, hy=height/2, hz=width/2, t=0.045;
      const g=new THREE.Group(), post=new THREE.BoxGeometry(t,height+t,t);
      for(const side of [-1,1]){
        const leg=new THREE.Mesh(post,material);leg.position.z=side*(hz+t/2);g.add(leg);
      }
      const top=new THREE.Mesh(new THREE.BoxGeometry(t,t,width+2*t),material);
      top.position.y=hy+t/2;g.add(top);
      const edge = new THREE.BufferGeometry().setFromPoints(
        [[0,-hy,-hz],[0,hy,-hz],[0,hy,hz],[0,-hy,hz]].map(a=>new THREE.Vector3(...a)));
      g.add(new THREE.LineLoop(edge,PHOTO_GATE_OUTLINE));
      g.userData.photoWindow=[hy,hz];  // 计时与可见窗同一几何；门面局部 x=0。
      if(p.beamTiming===true){
        const y=-hy/2;
        g.userData.photoBeamY=y;
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0,y,-hz),new THREE.Vector3(0,y,hz),
        ]),PHOTO_GATE_BEAM));
      }
      return g;
    },
    buildCollider: () => null,
    spawnY: (p) => p.height / 2,
    isSensor: true,
  },

  forceSensor: {
    id: 'forceSensor', label: '力传感器', category: '测量和教学',
    desc: '绑定一个动态体，实时读其所受接触合力（支持力+摩擦力，固定、无碰撞）',
    compat: '需先选一个动态实体：静止称重读 mg，自由飞行读 0（失重演示）',
    defaults: { params: { }, physics: { body: 'fixed', mass: 0, friction: 0.4, restitution: 0.2, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0.05, angDamping: 0.05, gravityScale: 1 }, render: { material: 'brass' } },
    schema: [],
    buildGeometry: () => new THREE.CylinderGeometry(0.14, 0.14, 0.05, 24),
    buildCollider: () => null,
    spawnY: () => 0.03,
    isSensor: true,                      // 放置语义：选 1 个动态体绑定
  },

  ruler: {
    id: 'ruler', label: '测量尺', category: '测量和教学',
    desc: '带刻度横尺（固定、无碰撞）：量两实体间距，检查器实时读长度',
    compat: '需先选两个实体：尺自动放两端点之间，检查器实时显示间距',
    defaults: { params: { }, physics: { body: 'fixed', mass: 0, friction: 0.4, restitution: 0.2, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0.05, angDamping: 0.05, gravityScale: 1 }, render: { material: 'wood' } },
    schema: [],
    buildGeometry: () => rulerGeometry(),
    buildCollider: () => null,
    spawnY: () => 0.02,
    isMeasure: true,                     // 放置语义同 isLink（选两实体），但产的是测量标注
  },

  light: {
    id: 'light', label: '点光源', category: '光源',
    desc: '暖白点光源（固定、无碰撞）：给局部区域补光，gizmo 可移动位置',
    compat: '纯视觉光源，不参与物理与测量；亮度/灯高在检查器调节（重建生效）',
    defaults: { params: { intensity: 6, height: 1.2 }, physics: { body: 'fixed', mass: 0, friction: 0.4, restitution: 0.2, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0.05, angDamping: 0.05, gravityScale: 1 }, render: { material: 'brass' } },
    schema: [
      { key: 'intensity', label: '亮度', unit: 'cd', min: 0.5, max: 30, step: 0.5 },
      { key: 'height', label: '灯高', unit: 'm', min: 0.2, max: 4, step: 0.1 },
    ],
    buildGeometry: (p) => new THREE.SphereGeometry(0.07, 16, 12),
    makeMesh: (p) => lightGroup(p),
    buildCollider: () => null,
    spawnY: (p) => p.height,
    paramsRebuild: true,                 // 调参需重建（PointLight 属性在建体时挂载）
  },

  viewpoint: {
    id: 'viewpoint', label: '观察点', category: '相机和观察点',
    desc: '保存当前相机视角（固定、无碰撞）：放置时记录相机位姿，检查器一键飞回',
    compat: '放置即记录当前视角；多观察点可保存教学场景的多个检查角度',
    defaults: { params: { height: 0.14, target: [0, 0.5, 0] }, physics: { body: 'fixed', mass: 0, friction: 0.4, restitution: 0.2, linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0.05, angDamping: 0.05, gravityScale: 1 }, render: { material: 'brass' } },
    schema: [
      { key: 'height', label: '标记大小', unit: 'm', min: 0.06, max: 0.4, step: 0.02 },
    ],
    buildGeometry: (p) => new THREE.OctahedronGeometry(p.height),
    buildCollider: () => null,
    spawnY: (p) => p.height,
    isViewpoint: true,                   // 放置语义：记录当前相机位姿（workbench 特殊分支）
  },
};

function markerGroup(height, material) {
  // 旗：细杆 + 三角旗面（Group：杆用组件材质，旗面用库内工程橙微粗糙塑料）
  const g = new THREE.Group();
  const surf = instrumentSurfaceMaterials(material);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, height, 8), material);
  pole.position.y = height / 2;
  const flag = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 3), surf.flag);
  flag.position.y = height - 0.06;
  flag.rotation.z = -Math.PI / 2;
  g.add(pole, flag);
  return g;
}

function celestialGroup(p, material) {
  // 天体组（MAT-68）：本体球（组件材质）+ 可选行星环；环仅视觉，碰撞体仍是球
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(p.radius, 48, 32), material));
  if (p.ring) {
    const ringMat = getSharedMaterials()?.saturnRing; // 材质表未就绪或环图缺失 → null → 跳过环（既有契约）
    if (ringMat) {
      // 内 1.4r 外 2.3r；材质自带 transparent + DoubleSide + depthWrite:false（materials.js 契约）
      const inner = p.radius * 1.4, outer = p.radius * 2.3;
      const ringGeo = new THREE.RingGeometry(inner, outer, 96, 1);
      // RingGeometry 默认 UV 是平面 x/y 投影，而 saturn_ring.png 是“半径方向条纹带”；
      // 直接贴会把径向环缝错画成横穿环面的平行纹。重写 u=(r-inner)/(outer-inner)
      // 后，贴图横向严格对应径向位置，环缝成为真实同心圆（O-005 第二批视觉修复）。
      const pos = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const rr = Math.hypot(pos.getX(i), pos.getY(i));
        uv.setXY(i, (rr - inner) / Math.max(1e-9, outer - inner), 0.5);
      }
      uv.needsUpdate = true;
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.userData.o005RadialRingUV = true;
      ring.rotation.x = -Math.PI / 2 + (26.7 * Math.PI) / 180; // 先放平再倾 26.7°（土星轴倾角实测）
      g.add(ring);
    }
  }
  return g;
}

function lightGroup(p) {
  // 点光源：小灯泡球体（亮度三档 emissive，MAT-90）+ PointLight（暖白，decay=2 物理平方衰减；
  // MAT-83：distance 0 = 无 7m 硬截断，光沿距离自然回落；不投影避免阴影重叠）
  const g = new THREE.Group();
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), bulbMatFor(p.intensity ?? 6));
  const lamp = new THREE.PointLight(0xffe2b8, p.intensity ?? 6, 0, 2);
  lamp.position.y = 0;
  g.add(bulb, lamp);
  return g;
}

function rulerGeometry() {
  // 单位尺：1m 长横杆（放置时按两端点拉伸，runtime _syncLinks 同语义）
  return new THREE.BoxGeometry(1, 0.03, 0.06);
}

// 绕 y 轴自转动惯量（rotation 模式守恒量；未定义的组件返回 0）
export function inertiaYOf(typeId, params, mass) {
  const c = getComponent(typeId);
  return c.inertiaY ? c.inertiaY(params, mass) : 0;
}

export function getComponent(typeId) {
  const c = COMPONENTS[typeId];
  if (!c) throw new Error(`未知组件类型: ${typeId}`);
  return c;
}

export function catalog() {
  const cats = [];
  for (const c of Object.values(COMPONENTS)) {
    let cat = cats.find((x) => x.id === c.category);
    if (!cat) { cat = { id: c.category, label: c.category, items: [] }; cats.push(cat); }
    cat.items.push(c);
  }
  return cats;
}

// 由组件默认值构造完整实体（带类型化初始名）。overrides 的 params/physics/render/transform 做键级合并，
// 其余键直接覆盖 —— 保证 partial override 不丢默认字段（如 linvel）。
export function createEntity(typeId, overrides = {}, nameSeq = {}) {
  const c = getComponent(typeId);
  nameSeq[typeId] = (nameSeq[typeId] || 0) + 1;
  const e = {
    id: newId(typeId),
    type: typeId,
    name: `${c.label} ${nameSeq[typeId]}`,
    visible: true,
    locked: false,
    transform: { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] },
    params: { ...c.defaults.params },
    physics: { ...c.defaults.physics, linvel: [...c.defaults.physics.linvel], angvel: [...c.defaults.physics.angvel] },
    render: { ...c.defaults.render },
    measured: false,
    source: 'user',
  };
  for (const [k, v] of Object.entries(overrides || {})) {
    if (k === 'id' || k === 'type') continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && ['params', 'physics', 'render', 'transform'].includes(k)) {
      Object.assign(e[k], v);
    } else {
      e[k] = v;
    }
  }
  if (typeId === 'field') {
    // 场区域的 bounds.center 是世界中心（R10 冻结），transform.pos 只是同一份中心的
    // 渲染承载，不允许漂移成第二口径。自由摆放/显式 transform 优先；只给 center 时反向同步。
    e.params = normalizeFieldComponentParams(e.params);
    const ovPos = overrides && overrides.transform && Array.isArray(overrides.transform.pos) ? overrides.transform.pos : null;
    if (ovPos && ovPos.length === 3) e.params.bounds.center = [...e.transform.pos];
    else if (Array.isArray(e.params.bounds.center)) e.transform.pos = [...e.params.bounds.center];
    e.transform.rot = [0, 0, 0];   // 冻结 bounds 无朝向字段：盒区域语义为世界轴对齐
    e.physics.body = 'none';
    e.physics.mass = 0;
  }
  if (typeId === 'detector') {
    // 探测屏只有几何/探测参数，永远没有质量权威；width/height 兼容输入在此归一为 sx/sy。
    // createEntity 先把 defaults 合并进来，因此别名必须在 normalize 前显式提升；
    // 若调用方同时给 sx/width， canonical sx 仍优先。
    const op = overrides && overrides.params && typeof overrides.params === 'object' ? overrides.params : {};
    if (op.sx == null && op.width != null) e.params.sx = op.width;
    if (op.sy == null && op.height != null) e.params.sy = op.height;
    e.params = normalizeDetectorComponentParams(e.params);
    e.physics.body = 'none';
    e.physics.mass = 0;
  }
  return e;
}

// schema 校验：返回 {ok, value, msg}，超界夹取并提示
export function validate(schemaItem, raw) {
  const v = Number(raw);
  if (!Number.isFinite(v)) return { ok: false, value: null, msg: '必须是数字' };
  if (schemaItem.min !== undefined && v < schemaItem.min) {
    return { ok: false, value: schemaItem.min, msg: `最小 ${schemaItem.min}${schemaItem.unit || ''}` };
  }
  if (schemaItem.max !== undefined && v > schemaItem.max) {
    return { ok: false, value: schemaItem.max, msg: `最大 ${schemaItem.max}${schemaItem.unit || ''}` };
  }
  return { ok: true, value: v, msg: '' };
}

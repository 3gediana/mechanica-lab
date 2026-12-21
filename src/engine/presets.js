// presets.js — 预置场景：均通过 createEntity 构造（与 UI/Agent 同一条路径，保证可编辑可序列化）
import { createEmptyDoc } from './scene-doc.js';
import { createEntity } from './registry.js';
import { TRACK_META } from '../track-curve.js';

export const PRESETS = {
  empty: {
    id: 'empty', label: '空场景',
    build() {
      return createEmptyDoc('空场景');
    },
  },

  incline: {
    id: 'incline', label: '斜面小球',
    build() {
      const doc = createEmptyDoc('斜面小球');
      const seq = {};
      // 地面板：厚 0.1，顶面落在 y=0
      const ground = createEntity('ground', {
        name: '地面板 1',
        transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 10, sy: 0.1, sz: 8 },
        source: 'preset',
      }, seq);
      // 斜坡：长 1.6 高 0.8（倾角 26.6°），高墙在 -x，坡面向 +x 下落
      const ramp = createEntity('ramp', {
        name: '斜坡 1',
        transform: { pos: [0, 0.05, 0], rot: [0, 0, 0] },
        source: 'preset',
      }, seq);
      // 小球：置于坡面上段，静止释放
      const ball = createEntity('sphere', {
        name: '小球 1',
        transform: { pos: [-0.45, 0.86, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.3, restitution: 0.1,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0.02, angDamping: 0.02, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, ramp, ball);
      return doc;
    },
  },

  sinkfloat: {
    id: 'sinkfloat', label: '浮与沉（密度比较）',
    build() {
      const doc = createEmptyDoc('浮与沉：同体积不同密度');
      const seq = {};
      const tank = createEntity('tank', {
        name: '水槽',
        transform: { pos: [0, 0.6, 0], rot: [0, 0, 0] },
        params: { sx: 2.4, sy: 1.2, sz: 1.4, density: 1000 },
        physics: { body: 'fixed', friction: 0.4, restitution: 0.05 },
        render: { material: 'glass' },
        source: 'preset',
      }, seq);
      // 同体积（0.3×0.2×0.2=0.012 m³）不同材质：木块 ρ=600<1000 浮，铁块 ρ=7800>1000 沉
      // ——漂浮平衡时 V排/V = ρ物/ρ液 = 0.6（浸没 60%）
      const wood = createEntity('box', {
        name: '木块（ρ=600）',
        transform: { pos: [-0.55, 2.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.3, sy: 0.2, sz: 0.2 },
        physics: {
          body: 'dynamic', mass: 7.2, friction: 0.3, restitution: 0.1,
          linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'wood' },
        measured: true,
        source: 'preset',
      }, seq);
      const iron = createEntity('box', {
        name: '铁块（ρ=7800）',
        transform: { pos: [0.55, 2.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.3, sy: 0.2, sz: 0.2 },
        physics: {
          body: 'dynamic', mass: 93.6, friction: 0.3, restitution: 0.1,
          linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'steelDark' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(tank, wood, iron);
      doc.meta.assumptions = [
        '浮力 F=ρ液·g·V排（阿基米德原理），作用于质心（无力矩，漂浮姿态理想化）',
        '水的阻力为二次+线性混合近似；球体浸没体积用精确球缺，方块按包围盒（正姿态即精确）',
        '木块 ρ=600<ρ水=1000 → 平衡时浸没 60%；铁块 ρ=7800>ρ水 → 沉底',
      ];
      return doc;
    },
  },

  momentum2d: {
    id: 'momentum2d', label: '动量守恒（二维斜碰）',
    build() {
      const doc = createEmptyDoc('动量守恒：二维斜碰');
      const seq = {};
      const ground = createEntity('ground', {
        name: '光滑地面',
        transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 14, sy: 0.1, sz: 6 },
        physics: { body: 'fixed', friction: 0, restitution: 0.1 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      // 二维斜碰：两球 z 错开 0.12m（非对心），入射速度带 z 分量 → 碰后两球在 xz 平面散开
      // 瞄准线计算：A 从 (-1.2, 0.22) 以 (1.2, -0.15) 出发，过 B 的 x 时 z≈-0.11
      // → 瞄准参数 b=0.11 < 半径和 0.3，必碰且碰撞法向含明显 z 分量（二维效应显著）
      const ballA = createEntity('sphere', {
        name: '球 A（入射）',
        transform: { pos: [-1.2, 0.15, 0.22], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 2, friction: 0, restitution: 0.8,
          linvel: [1.2, 0, -0.15], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const ballB = createEntity('sphere', {
        name: '球 B（静止）',
        transform: { pos: [1.6, 0.15, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: 0.8,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'brass' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, ballA, ballB);
      doc.meta.assumptions = [
        '水平面（xz）内无外力（光滑地面），总动量矢量守恒——x 与 z 分量分别守恒',
        '二维斜碰（非对心）：碰后速度方向由碰撞几何决定，无闭式一维公式；解释器门控动量矢量守恒',
        '恢复系数 e=0.8：法向动能有损失（斜碰整体 KE 损失小于一维同 e 值）',
      ];
      return doc;
    },
  },

  momentum: {
    id: 'momentum', label: '动量守恒（一维对撞）',
    build() {
      const doc = createEmptyDoc('动量守恒：一维对撞');
      const seq = {};
      // 光滑地面：摩擦 0，水平方向无外力，动量严格守恒
      const ground = createEntity('ground', {
        name: '光滑地面',
        transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 14, sy: 0.1, sz: 4 },
        physics: { body: 'fixed', friction: 0, restitution: 0.1 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      // 球 A：动碰者；球 B：静止。质量/初速度/弹性(恢复系数)全部可在检查器编辑
      const ballA = createEntity('sphere', {
        name: '球 A（入射）',
        transform: { pos: [-1.6, 0.15, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 2, friction: 0, restitution: 0.8,
          linvel: [1.5, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
          spawnDrop: false,   // 能量守恒是本场景教学主体：出生下落的 4cm 幻影势能会污染 E0 基线（p22 实测 -5.5%）
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const ballB = createEntity('sphere', {
        name: '球 B（静止）',
        transform: { pos: [1.6, 0.15, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: 0.8,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
          spawnDrop: false,   // 能量守恒是本场景教学主体：出生下落的 4cm 幻影势能会污染 E0 基线（p22 实测 -5.5%）
        },
        render: { material: 'brass' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, ballA, ballB);
      doc.meta.assumptions = [
        '水平方向无外力（光滑地面，摩擦为 0），总动量守恒',
        '恢复系数 e=0.8（非完全弹性，动能有损失）；改 e=1 可验证动能守恒',
        '对撞约束在一维（x 轴）',
      ];
      return doc;
    },
  },

  celestial: {
    id: 'celestial', label: '天体运动（恒星+卫星）',
    build() {
      const doc = createEmptyDoc('天体运动：近圆轨道');
      doc.G = 1;                                 // 场景引力常数（教学缩放；动力学与真实引力同构）
      const seq = {};
      // 中心恒星 m=100 静止；卫星 m=1 在 r=4 处以圆轨道速度 v=√(GM/r)=5 m/s 入轨（xz 平面）
      const star = createEntity('celestial', {
        name: '中心恒星',
        transform: { pos: [0, 0, 0], rot: [0, 0, 0] },
        params: { radius: 0.6 },
        physics: { mass: 100, linvel: [0, 0, 0] },
        render: { material: 'sun' },
        source: 'preset',
      }, seq);
      const sat = createEntity('celestial', {
        name: '卫星',
        transform: { pos: [4, 0, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: { mass: 1, linvel: [0, 0, -5] },
        render: { material: 'saturn' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(star, sat);
      doc.meta.assumptions = [
        '两体引力 F=G·m1·m2/r² 逐步施加（Rapier 数值积分，固定步长 1/120s）',
        '场景引力常数 G=1（教学缩放）；轨道半径 4 m，圆轨道速度 √(GM/r)=5 m/s',
        '天体不受世界重力（gravityScale=0）；渲染尺寸与引力质量分离',
      ];
      return doc;
    },
  },

  classic: {
    id: 'classic', label: '离心U型凹槽轨道（3D 错位环轨）',
    build() {
      const doc = createEmptyDoc('离心U型凹槽轨道：下坡+3D错位竖直环轨');
      const seq = {};
      // 轨道本体（单真源 3D 螺旋错位 U 型凹槽，单侧法向支撑）
      const track = createEntity('track', {
        name: '离心U型轨道',
        transform: { pos: [0, 0, 0], rot: [0, 0, 0] },
        source: 'preset',
      }, seq);
      // 铬钢球：置于坡顶 Δh=1.60m（贴内凹槽底，进轨 z=zIn）
      const ball = createEntity('sphere', {
        name: '轨道小球',
        transform: { pos: [...TRACK_META.slopeSpawn], rot: [0, 0, 0] },
        params: { radius: TRACK_META.ballRadius },
        physics: {
          body: 'dynamic', mass: 0.24, friction: 0.5, restitution: 0.05,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1, onTrack: true,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      // 地面板：接出轨与脱轨小球
      const ground = createEntity('ground', {
        name: '地面板',
        transform: { pos: [2.5, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 18, sy: 0.1, sz: 6 },
        source: 'preset',
      }, seq);
      doc.entities.push(track, ball, ground);
      doc.meta.assumptions = [
        '单真源 3D 螺旋错位 U 型凹槽：进出轨在 Z 向错开 26cm（净空 7.3cm 零自交），槽口全程朝向环心',
        '诚实单侧法向支撑：释放落差 Δh=1.60m > 2.5·R_eff=1.15m（余量 +39%），环顶正压紧贴内壁；若手动调低释球高度则会真实脱轨下落',
        '开放出口无隐形管道：球出轨后交还重力自由飞行',
      ];
      return doc;
    },
  },

  projectile: {
    id: 'projectile', label: '抛体运动',
    build() {
      const doc = createEmptyDoc('抛体运动：斜抛与射程');
      const seq = {};
      // 抛体小球：初速 (4, 3, 0)，从高 0.6m 抛出（理论射程 vx·t_land ≈ 3.26m，最大高度 ≈ 1.06m）
      const ball = createEntity('sphere', {
        name: '抛体小球',
        transform: { pos: [0, 0.6, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.4, restitution: 0.1,
          linvel: [4, 3, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const ground = createEntity('ground', {
        name: '地面',
        transform: { pos: [4, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 24, sy: 0.1, sz: 8 },
        source: 'preset',
      }, seq);
      doc.entities.push(ball, ground);
      doc.meta.assumptions = [
        '理想抛体：水平匀速 + 竖直自由落体（不计空气阻力）',
        '初速 (4, 3, 0) m/s，起点高 0.6 m',
        '理论最大高度 H = 0.6 + 3²/19.62 ≈ 1.06 m',
      ];
      return doc;
    },
  },

  hingePend: {
    id: 'hingePend', label: '复摆（铰链杆）',
    build() {
      const doc = createEmptyDoc('复摆：铰链刚性杆摆动');
      const seq = {};
      // 锚点基座（固定）
      const anchor = createEntity('box', {
        name: '铰链基座',
        transform: { pos: [0, 2.5, 0], rot: [0, 0, 0] },
        params: { sx: 0.2, sy: 0.2, sz: 0.2 },
        physics: { body: 'fixed', friction: 0.8 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      // 刚性杆：绕 z 轴摆动，初始拉开 1.2 rad
      const rod = createEntity('box', {
        name: '摆杆',
        transform: { pos: [(0.5) * Math.sin(0.4), 2.5 - (0.5) * Math.cos(0.4), 0], rot: [0, 0, -Math.PI / 2 + 0.4] },   // 近锚端恰在锚点
        params: { sx: 1.0, sy: 0.06, sz: 0.06, noCollide: true },   // 铰链连接体互碰禁用（纯摆）
        physics: {
          body: 'dynamic', mass: 1, friction: 0.5, restitution: 0.1,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'wood' },
        measured: true,
        source: 'preset',
      }, seq);
      // 铰链：锚点基座 ↔ 摆杆，绕 z 轴，锚点=基座中心（杆端）
      anchor.joints = [{
        type: 'revolute', target: rod.id,
        axis: [0, 0, 1],
        anchor1: [0, 0, 0], anchor2: [-0.5, 0, 0],   // 杆局部近端（绕近端摆）
      }];
      doc.entities.push(anchor, rod);
      doc.meta.assumptions = [
        '复摆（细杆绕端点）：周期理论 T = 2π√(2L/(3g))，L=1m 时 ≈ 1.638 s',
        '铰链绕 z 轴无摩擦；摆动平面为 x-y',
      ];
      return doc;
    },
  },

  torsionPendulum: {
    id: 'torsionPendulum', label: '扭摆实验台（扭簧振荡）',
    desc: '圆盘绕竖直中心轴承作小角扭转振动：τ=-κ(θ-θ0)，实测 T=2π√(I/κ)',
    build() {
      const doc = createEmptyDoc('扭摆实验台：扭簧简谐振荡');
      doc.tags.push('转动', '扭摆', '扭簧', '简谐振动', 'POE');
      const seq = {};
      const cx = 0, cy = 0.70, cz = 0;
      const add = (e) => { doc.entities.push(e); return e.id; };
      add(createEntity('ground', { name: '实验台地面', transform: { pos: [0, -0.055, 0], rot: [0, 0, 0] }, params: { sx: 4.2, sy: 0.11, sz: 2.6 }, physics: { body: 'fixed', friction: 0.6, restitution: 0.05 }, source: 'preset' }, seq));
      add(createEntity('box', { name: '扭摆底座', transform: { pos: [cx, 0.04, cz], rot: [0, 0, 0] }, params: { sx: 1.10, sy: 0.08, sz: 0.78 }, physics: { body: 'fixed', friction: 0.6, restitution: 0.05 }, render: { material: 'steelDark' }, source: 'preset' }, seq));
      add(createEntity('box', { name: '竖直轴承立柱', transform: { pos: [cx, 0.34, cz], rot: [0, 0, 0] }, params: { sx: 0.10, sy: 0.52, sz: 0.10 }, physics: { body: 'fixed', friction: 0.55, restitution: 0.05 }, render: { material: 'steelDark' }, source: 'preset' }, seq));
      const bearing = createEntity('cylinder', { name: '竖直中心轴承座', transform: { pos: [cx, 0.44, cz], rot: [0, 0, 0] }, params: { radius: 0.075, height: 0.52, noCollide: true }, physics: { body: 'fixed', friction: 0.45, restitution: 0.05 }, render: { material: 'steel' }, source: 'preset' }, seq);
      add(bearing);
      const rotor = createEntity('cylinder', {
        name: '扭转圆盘（dynamic）', transform: { pos: [cx, cy, cz], rot: [0, 0.28, 0] },
        params: { radius: 0.34, height: 0.10, spokes: 4, recordTrail: true },
        physics: {
          body: 'dynamic', mass: 1.2, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
          inertia: { schema: 1, shape: 'solidCylinder', mass: 1.2, radius: 0.34, height: 0.10, axis: [0, 1, 0], about: 'com', parallelAxis: false },
        },
        render: { material: 'kleinBlue' }, measured: true, source: 'preset',
      }, seq);
      add(rotor);
      bearing.joints = [{ type: 'revolute', target: rotor.id, axis: [0, 1, 0], anchor1: [0, 0.26, 0], anchor2: [0, 0, 0] }];
      add(createEntity('torsionSpring', {
        name: '线性扭弹簧 κ', attach: [bearing.id, rotor.id], transform: { pos: [cx, cy, cz], rot: [0, 0, 0] },
        params: { stiffness: 1.3, restAngle: 0, axis: [0, 1, 0], coils: 5, radius: 0.19 },
        physics: { body: 'fixed', mass: 0 }, render: { material: 'brass' }, source: 'preset',
      }, seq));
      // 固定零位相位参考：圆盘辐条/扭簧移动端与之相对转动，θ 无需文字说明即可读。
      add(createEntity('box', { name: '零位参考线', transform: { pos: [cx + 0.24, 0.765, cz], rot: [0, 0, 0] }, params: { sx: 0.46, sy: 0.012, sz: 0.018 }, physics: { body: 'none', mass: 0 }, render: { material: 'signalOrange' }, source: 'preset' }, seq));
      add(createEntity('sphere', { name: '零位相位参考点', transform: { pos: [cx + 0.46, 0.765, cz], rot: [0, 0, 0] }, params: { radius: 0.025 }, physics: { body: 'none', mass: 0 }, render: { material: 'signalOrange' }, source: 'preset' }, seq));
      doc.meta.assumptions = [
        '验证目标：1.2kg、半径0.34m实心圆盘绕竖直中心轴从 θ=0.28rad 静止扭转释放，实测周期应与 T=2π√(I/κ) 一致，I=½mR²=0.06936kg·m²',
        '扭弹簧是唯一扭矩律组件：runtime 每个固定步读取 Rapier 刚体四元数角 θ，计算 τ=-κ(θ-θ0)，并以该固定步 τ·dt 角冲量作用于同一 solver；不写角度、不写角速度、不播放理论曲线',
        '中心轴承是 fixed 支撑与 dynamic 圆盘之间的真实 Rapier revolute joint，理想化为无摩擦；轴承座 noCollide，只提供关节支承而不引入接触摩擦/碰撞力；无阻尼；忽略空气阻力与扭簧材料滞后',
        '小角线性扭簧模型适用域 θ≤0.5rad；斜轴、水平轴、缺 revolute joint、κ≤0、支点偏离质心或非刚体模型必须诚实 unsupported/fail',
      ];
      return doc;
    },
  },

  flywheelBrake: {
    id: 'flywheelBrake', label: '飞轮摩擦制动实验台',
    desc: '高速水平飞轮绕固定竖直轴承转动，盘式制动钳以 τf=μNR 使真实 solver 的 ω 近似线性降到零',
    build() {
      const doc = createEmptyDoc('飞轮摩擦制动：角速度线性衰减到停止');
      doc.tags.push('转动', '飞轮', '制动', '摩擦', '能量耗散', 'POE');
      const seq = {};
      const cx = 0, cy = 0.70, cz = 0;
      const add = (e) => { doc.entities.push(e); return e.id; };
      add(createEntity('ground', { name: '实验台地面', transform: { pos: [0, -0.055, 0], rot: [0, 0, 0] }, params: { sx: 4.2, sy: 0.11, sz: 2.6 }, physics: { body: 'fixed', friction: 0.6, restitution: 0.05 }, source: 'preset' }, seq));
      add(createEntity('box', { name: '飞轮台座', transform: { pos: [cx, 0.04, cz], rot: [0, 0, 0] }, params: { sx: 1.12, sy: 0.08, sz: 0.80 }, physics: { body: 'fixed', friction: 0.6, restitution: 0.05 }, render: { material: 'steelDark' }, source: 'preset' }, seq));
      add(createEntity('box', { name: '竖直轴承立柱', transform: { pos: [cx, 0.34, cz], rot: [0, 0, 0] }, params: { sx: 0.10, sy: 0.52, sz: 0.10 }, physics: { body: 'fixed', friction: 0.55, restitution: 0.05 }, render: { material: 'steelDark' }, source: 'preset' }, seq));
      const bearing = createEntity('cylinder', { name: '竖直轴承/制动支架', transform: { pos: [cx, 0.44, cz], rot: [0, 0, 0] }, params: { radius: 0.075, height: 0.52, noCollide: true }, physics: { body: 'fixed', friction: 0.45, restitution: 0.05 }, render: { material: 'steel' }, source: 'preset' }, seq);
      add(bearing);
      const rotor = createEntity('cylinder', {
        name: '高速飞轮（dynamic）', transform: { pos: [cx, cy, cz], rot: [0, 0, 0] },
        params: { radius: 0.36, height: 0.11, spokes: 4, phaseDot: true, recordTrail: true },
        physics: {
          body: 'dynamic', mass: 2.0, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 28, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
          inertia: { schema: 1, shape: 'solidCylinder', mass: 2.0, radius: 0.36, height: 0.11, axis: [0, 1, 0], about: 'com', parallelAxis: false },
        },
        render: { material: 'kleinBlue' }, measured: true, source: 'preset',
      }, seq);
      add(rotor);
      bearing.joints = [{ type: 'revolute', target: rotor.id, axis: [0, 1, 0], anchor1: [0, 0.26, 0], anchor2: [0, 0, 0] }];
      add(createEntity('flywheelBrake', {
        name: '盘式制动钳 μNR', attach: [bearing.id, rotor.id], transform: { pos: [cx, cy, cz], rot: [0, 0, 0] },
        params: { frictionCoefficient: 0.45, normalForce: 8, radius: 0.30, axis: [0, 1, 0], contactAngle: -0.10 },
        physics: { body: 'fixed', mass: 0 }, render: { material: 'steelDark' }, source: 'preset',
      }, seq));
      add(createEntity('box', { name: '制动零相位参考线', transform: { pos: [cx + 0.25, 0.775, cz], rot: [0, 0, 0] }, params: { sx: 0.48, sy: 0.012, sz: 0.018 }, physics: { body: 'none', mass: 0 }, render: { material: 'signalOrange' }, source: 'preset' }, seq));
      add(createEntity('sphere', { name: '制动零相位参考点', transform: { pos: [cx + 0.48, 0.775, cz], rot: [0, 0, 0] }, params: { radius: 0.026 }, physics: { body: 'none', mass: 0 }, render: { material: 'signalOrange' }, source: 'preset' }, seq));
      doc.meta.assumptions = [
        '验证目标：2.0kg、半径0.36m实心飞轮以 ω0=28rad/s 绕竖直固定轴承转动；制动钳 μ=0.45、N=8N、R=0.30m，实测 ω(t) 应近似线性下降，tstop=Iω0/(μNR)=3.36s，θstop=47.04rad',
        '制动器是集总库仑摩擦扭矩律：runtime 每个固定步读取真实 Rapier solver 角速度，施加反向 τf=μNR；接近静止时只用不超过库仑上限的静摩擦角冲量钳到零，绝不反向驱动；不写角度、不写角速度、不播放理论曲线',
        '制动块/制动钳是教学示意几何，不是完整 Rapier 接触块变形/热磨损/分布法向力模型；正压力 N 与有效半径 R 是显式输入，摩擦功 μNR·θ 单独入账',
        '飞轮与 fixed 轴承座之间是真实 Rapier revolute joint；轴承理想化无摩擦、无间隙，支轴过质心；轴承座 noCollide，避免把接触摩擦冒充制动摩擦；忽略空气阻力',
        '斜轴/水平轴、缺 revolute joint、μ/N/R 非正、支点偏离质心或初始角速度为零必须诚实 unsupported/fail；本切片只建水平飞轮+竖直轴盘式制动钳',
      ];
      return doc;
    },
  },

  compoundPendulumLab: {
    id: 'compoundPendulumLab', label: '复摆实验台（支点位置对照）',
    desc: '两根相同的均匀刚性杆从同一小角释放：端点支点 d=L/2 与四分之一杆长支点 d=L/4 的真实 Rapier 铰链对照',
    build() {
      const doc = createEmptyDoc('复摆实验台：支点位置改变周期');
      doc.tags.push('转动', '复摆', '支点位置', 'POE');
      const seq = {};
      const L = 1.2, m = 1.0, theta = 0.22, pivotY = 2.45, laneX = 0.78;
      const mkStation = ({ suffix, x, d, material, pivotLabel }) => {
        const zPost = -0.24;
        const foot = createEntity('box', {
          name: `台座脚 ${suffix}`,
          transform: { pos: [x, 0.045, zPost], rot: [0, 0, 0] },
          params: { sx: 0.46, sy: 0.09, sz: 0.38 },
          physics: { body: 'fixed', friction: 0.7, restitution: 0.05 },
          render: { material: 'steelDark' },
          source: 'preset',
        }, seq);
        const post = createEntity('box', {
          name: `支点立柱 ${suffix}`,
          transform: { pos: [x, 1.22, zPost], rot: [0, 0, 0] },
          params: { sx: 0.085, sy: 2.28, sz: 0.085 },
          physics: { body: 'fixed', friction: 0.55, restitution: 0.05 },
          render: { material: 'titanium' },
          source: 'preset',
        }, seq);
        const arm = createEntity('box', {
          name: `支点悬臂 ${suffix}`,
          transform: { pos: [x, pivotY, -0.12], rot: [0, 0, 0] },
          params: { sx: 0.11, sy: 0.075, sz: 0.3 },
          physics: { body: 'fixed', friction: 0.55, restitution: 0.05 },
          render: { material: 'titanium' },
          source: 'preset',
        }, seq);
        const pivotBlock = createEntity('box', {
          name: `支点座 ${suffix}（${pivotLabel}）`,
          transform: { pos: [x, pivotY, 0], rot: [0, 0, 0] },
          params: { sx: 0.12, sy: 0.12, sz: 0.1 },
          physics: { body: 'fixed', friction: 0.45, restitution: 0.05 },
          render: { material: 'steelDark' },
          source: 'preset',
        }, seq);
        // 轴承视觉只读：转轴沿 z，明确「固定支点」不是脚本驱动器。
        const axle = createEntity('cylinder', {
          name: `铰链轴 ${suffix}`,
          transform: { pos: [x, pivotY, 0], rot: [Math.PI / 2, 0, 0] },
          params: { radius: 0.055, height: 0.24, spokes: 0 },
          physics: { body: 'none', mass: 0, friction: 0.2, restitution: 0 },
          render: { material: 'brass' },
          source: 'preset',
        }, seq);
        const cx = x + d * Math.sin(theta);
        const cy = pivotY - d * Math.cos(theta);
        const rod = createEntity('box', {
          name: `均匀刚性杆 ${suffix}（${pivotLabel}，${material === 'kleinBlue' ? '蓝' : '橙'}）`,
          transform: { pos: [cx, cy, 0], rot: [0, 0, theta] },
          params: { sx: 0.055, sy: L, sz: 0.055, noCollide: true },
          physics: {
            body: 'dynamic', mass: m, friction: 0, restitution: 0,
            linvel: [0, 0, 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
            inertia: {
              schema: 1, shape: 'rodCenter', mass: m, length: L,
              axis: [0, 0, 1], about: 'com', parallelAxis: true,
            },
          },
          render: { material },
          measured: true,
          source: 'preset',
        }, seq);
        // revolute 的 anchor2 是杆局部「COM→支点」矢量；这就是非端点支点的真实承载方式，
        // 不在 UI 层推进角度。质量/惯量只经 interface additional mass 进 Rapier，碰撞体 mass=0。
        pivotBlock.joints = [{
          type: 'revolute', target: rod.id,
          axis: [0, 0, 1],
          anchor1: [0, 0, 0], anchor2: [0, d, 0],
        }];
        const verticalRef = createEntity('box', {
          name: `竖直平衡参考 ${suffix}`,
          transform: { pos: [x, pivotY - L / 2, -0.045], rot: [0, 0, 0] },
          params: { sx: 0.012, sy: L, sz: 0.012 },
          physics: { body: 'none', mass: 0 },
          render: { material: 'chalk' },
          source: 'preset',
        }, seq);
        const releaseRef = createEntity('box', {
          name: `初始角参考 ${suffix} θ=12.6°`,
          transform: { pos: [x + (L / 2) * Math.sin(theta), pivotY - (L / 2) * Math.cos(theta), -0.045], rot: [0, 0, theta] },
          params: { sx: 0.012, sy: L, sz: 0.012 },
          physics: { body: 'none', mass: 0 },
          render: { material: 'mattePlastic' },
          source: 'preset',
        }, seq);
        return [foot, post, arm, pivotBlock, axle, rod, verticalRef, releaseRef];
      };
      const ground = createEntity('ground', {
        name: '实验台地面',
        transform: { pos: [0, -0.055, 0], rot: [0, 0, 0] },
        params: { sx: 4.6, sy: 0.11, sz: 2.4 },
        physics: { body: 'fixed', friction: 0.6, restitution: 0.05 },
        source: 'preset',
      }, seq);
      const stationA = mkStation({ suffix: 'A', x: -laneX, d: L / 2, material: 'kleinBlue', pivotLabel: '支点 d=L/2 端点' });
      const stationB = mkStation({ suffix: 'B', x: laneX, d: L / 4, material: 'signalOrange', pivotLabel: '支点 d=L/4' });
      doc.entities.push(ground, ...stationA, ...stationB);
      doc.meta.assumptions = [
        '验证目标：两根长度 L=1.2m、质量 m=1kg 的相同均匀刚性杆，从同一小角 θ0=0.22rad 静止释放；A 支点在端点 d=L/2，B 支点在距质心 d=L/4 处，周期因支点位置不同而不同',
        '复摆公式 T=2π√(I_p/(mgd))，平行轴定理 I_p=I_c+md²；均匀细杆 I_c=mL²/12，因此 d=L/2 时 T=2π√(2L/3g)，d=L/4 时 T=2π√(7L/12g)',
        '质量 m 在周期公式中可约去，但质量分布（I_c 与 d）不可忽略：不能把刚体杆当质点单摆；两杆惯量经 interface additional mass 单计，碰撞体质量显式归零防止双计',
        '铰链是 Rapier revolute joint 真实动力学，非端点支点由杆局部 anchor2=[0,d,0] 承载；无任何脚本驱动角度。理想无摩擦轴承、忽略空气阻力，小角公式在 θ0=12.6° 下仅有亚百分级非线性修正',
        '碰撞理想化：两根摆杆启用 noCollide，只保留质量/惯量供 revolute joint 求解；它们不会与支点座、彼此或用户后放障碍物发生碰撞。这是为了隔离复摆周期变量的教学近似，不是通用碰撞杆模型',
      ];
      return doc;
    },
  },


  leverTorqueLab: {
    id: 'leverTorqueLab', label: '杠杆力矩实验台（平衡/失衡对照）',
    desc: '两根带厘米刻度的水平梁绕真实 Rapier 铰链转动，质量块由真实 fixed/weld joint 刚性连接；左台 ΣM≈0 平衡，右台支点偏移产生净力矩并按 α=τ/I 角加速',
    build() {
      const doc = createEmptyDoc('杠杆力矩实验台：平衡与净力矩角加速');
      doc.tags.push('转动', '力矩', '杠杆平衡', 'POE');
      const seq = {};
      const L = 2.4, beamM = 0.8, beamSy = 0.08, beamSz = 0.10, pivotY = 1.55, laneX = 1.72;
      const mkStation = ({ suffix, x, pivotOffset, beamMaterial }) => {
        const zPost = -0.28;
        const foot = createEntity('box', {
          name: `杠杆台座脚 ${suffix}`,
          transform: { pos: [x, 0.045, zPost], rot: [0, 0, 0] },
          params: { sx: 0.52, sy: 0.09, sz: 0.42 },
          physics: { body: 'fixed', friction: 0.7, restitution: 0.05 },
          render: { material: 'steelDark' },
          source: 'preset',
        }, seq);
        const post = createEntity('box', {
          name: `杠杆支点立柱 ${suffix}`,
          transform: { pos: [x, 0.79, zPost], rot: [0, 0, 0] },
          params: { sx: 0.09, sy: 1.42, sz: 0.09 },
          physics: { body: 'fixed', friction: 0.55, restitution: 0.05 },
          render: { material: 'titanium' },
          source: 'preset',
        }, seq);
        const arm = createEntity('box', {
          name: `杠杆支点悬臂 ${suffix}`,
          transform: { pos: [x, pivotY, -0.14], rot: [0, 0, 0] },
          params: { sx: 0.12, sy: 0.08, sz: 0.34 },
          physics: { body: 'fixed', friction: 0.55, restitution: 0.05 },
          render: { material: 'titanium' },
          source: 'preset',
        }, seq);
        const pivotBlock = createEntity('box', {
          name: `杠杆支点座 ${suffix}（${pivotOffset ? `支点偏右 ${pivotOffset.toFixed(2)}m` : '支点过梁质心'}）`,
          transform: { pos: [x, pivotY, 0], rot: [0, 0, 0] },
          params: { sx: 0.13, sy: 0.13, sz: 0.11 },
          physics: { body: 'fixed', friction: 0.45, restitution: 0.05 },
          render: { material: 'steelDark' },
          source: 'preset',
        }, seq);
        const axle = createEntity('cylinder', {
          name: `杠杆铰链轴 ${suffix}`,
          transform: { pos: [x, pivotY, 0], rot: [Math.PI / 2, 0, 0] },
          params: { radius: 0.052, height: 0.25, spokes: 0 },
          physics: { body: 'none', mass: 0, friction: 0.2, restitution: 0 },
          render: { material: 'brass' },
          source: 'preset',
        }, seq);
        // pivotOffset 是梁局部 COM→支点 的 x 分量；支点右移时梁中心在世界中位于支点左侧。
        const beamCx = x - pivotOffset;
        const beam = createEntity('box', {
          name: `刻度杠杆梁 ${suffix}（L=${L.toFixed(1)}m）`,
          transform: { pos: [beamCx, pivotY, 0], rot: [0, 0, 0] },
          params: { sx: L, sy: beamSy, sz: beamSz, noCollide: true, scaleRuler: true, rulerZeroX: pivotOffset },
          physics: {
            body: 'dynamic', mass: beamM, friction: 0, restitution: 0,
            linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
            inertia: { schema: 1, shape: 'rectPlate', mass: beamM, length: L, width: beamSz, axis: [0, 0, 1], about: 'com', parallelAxis: true },
          },
          render: { material: beamMaterial },
          measured: true,
          source: 'preset',
        }, seq);
        pivotBlock.joints = [{
          type: 'revolute', target: beam.id,
          axis: [0, 0, 1],
          anchor1: [0, 0, 0], anchor2: [pivotOffset, 0, 0],
        }];
        // 质量块：同样的三块，力臂刻意配平 Σm x = 0（绕梁质心）；右台支点偏移后同一质量组产生净力矩。
        const specs = [
          { tag: '左端 x=-0.75m', u: -0.75, m: 1.2, sx: 0.18, sy: 0.18, sz: 0.14, mat: 'kleinBlue' },
          { tag: '右内 x=+0.60m', u: 0.60, m: 0.6, sx: 0.15, sy: 0.15, sz: 0.13, mat: 'signalOrange' },
          { tag: '右外 x=+1.08m', u: 1.08, m: 0.5, sx: 0.14, sy: 0.14, sz: 0.12, mat: 'brass' },
        ];
        const masses = specs.map((sp, mi) => {
          const yoff = beamSy / 2 + sp.sy / 2;
          const mass = createEntity('box', {
            name: `焊接质量块 ${suffix}${mi + 1}（${sp.tag}）`,
            transform: { pos: [beamCx + sp.u, pivotY + yoff, 0], rot: [0, 0, 0] },
            params: { sx: sp.sx, sy: sp.sy, sz: sp.sz, noCollide: true },
            physics: {
              body: 'dynamic', mass: sp.m, friction: 0, restitution: 0,
              linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
            },
            render: { material: sp.mat },
            measured: true,
            source: 'preset',
          }, seq);
          // 真实刚接约束：梁上表面锚点与质量块底面锚点被 Rapier fixed joint 锁成同一动参考架。
          // 这不是视觉附着/脚本同步；六个相对自由度全部由求解器逐步约束。
          beam.joints = beam.joints || [];
          beam.joints.push({
            type: 'fixed', target: mass.id,
            anchor1: [sp.u, beamSy / 2, 0], frame1: [0, 0, 0, 1],
            anchor2: [0, -sp.sy / 2, 0], frame2: [0, 0, 0, 1],
          });
          return mass;
        });
        const verticalRef = createEntity('box', {
          name: `杠杆竖直参考 ${suffix}`,
          transform: { pos: [x, pivotY - 0.55, -0.07], rot: [0, 0, 0] },
          params: { sx: 0.012, sy: 1.1, sz: 0.012 },
          physics: { body: 'none', mass: 0 },
          render: { material: 'chalk' },
          source: 'preset',
        }, seq);
        const horizontalRef = createEntity('box', {
          name: `初始水平参考 ${suffix}`,
          transform: { pos: [x, pivotY, -0.07], rot: [0, 0, 0] },
          params: { sx: 2.15, sy: 0.010, sz: 0.010 },
          physics: { body: 'none', mass: 0 },
          render: { material: 'mattePlastic' },
          source: 'preset',
        }, seq);
        return [foot, post, arm, pivotBlock, axle, beam, ...masses, verticalRef, horizontalRef];
      };
      const ground = createEntity('ground', {
        name: '杠杆实验台地面',
        transform: { pos: [0, -0.055, 0], rot: [0, 0, 0] },
        params: { sx: 5.2, sy: 0.11, sz: 2.5 },
        physics: { body: 'fixed', friction: 0.6, restitution: 0.05 },
        source: 'preset',
      }, seq);
      const stationA = mkStation({ suffix: 'A', x: -laneX, pivotOffset: 0, beamMaterial: 'wood' });
      const stationB = mkStation({ suffix: 'B', x: laneX, pivotOffset: 0.22, beamMaterial: 'titanium' });
      doc.entities.push(ground, ...stationA, ...stationB);
      doc.meta.assumptions = [
        '验证目标：左台支点过梁质心且三块质量按 1.20×0.75 = 0.60×0.60 + 0.50×1.08 配平，ΣM≈0；右台同一梁/质量组支点向 +x 偏移 0.22m，产生真实净力矩并角加速',
        '杠杆梁是动态刚体，由 Rapier revolute joint 绕 z 轴铰接在固定支点座；质量块是独立动态刚体，由 Rapier fixed joint 与梁刚接。无任何脚本驱动角度、角速度或视觉同步',
        '理论初值：τz=Σ(r×F)z，I=I梁+Σ(mr²+I块)，α0=τz/I；平衡台判定看真实采样近零扰动，失衡台用前约0.24s的 ωz 斜率对照初值公式',
        '梁惯量经 interface additional mass 单计，碰撞体质量显式归零防止双计；质量块使用普通 cuboid 质量/惯量。fixed joint 是冲量约束，存在毫米/毫弧度级求解残量，解释器按误差百分比诚实报告',
        '碰撞理想化：梁与质量块启用 noCollide，只保留质量/惯量供 joint 求解；它们不会与支点座、彼此或后放障碍物碰撞。这是隔离力矩变量的教学近似，不是通用碰撞梁模型',
        '刻度尺零点是各台真实支点（右台零点随支点偏移），质量块名称中的 x 是相对梁质心的安装位置；右台对支点的力臂须再减去 0.22m',
      ];
      return doc;
    },
  },

  massivePulleyAtwood: {
    id: 'massivePulleyAtwood', label: '带质量滑轮阿特伍德机（绳不打滑）',
    desc: '固定轴承上的真实 dynamic 滑轮带质量/半径/转动惯量；绳-轮无打滑耦合使两侧张力不同，a=(m1-m2)g/(m1+m2+I/R²)',
    build() {
      const doc = createEmptyDoc('带质量滑轮阿特伍德机：绳不打滑与两侧张力差');
      doc.tags.push('转动', '阿特伍德', '滑轮转动惯量', 'POE');
      const seq = {};
      const R = 0.32, mp = 2.0, I = 0.5 * mp * R * R;   // 均匀圆盘 I=½mR²=0.1024 kg·m²，I/R²=1kg
      const base = createEntity('box', {
        name: '滑轮实验台底座',
        transform: { pos: [0, 0.05, 0], rot: [0, 0, 0] },
        params: { sx: 1.35, sy: 0.1, sz: 0.62 },
        physics: { body: 'fixed', friction: 0.65, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const post = createEntity('box', {
        name: '滑轮支架立柱',
        transform: { pos: [-0.56, 1.62, -0.13], rot: [0, 0, 0] },
        params: { sx: 0.09, sy: 3.14, sz: 0.09 },
        physics: { body: 'fixed', friction: 0.55, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const arm = createEntity('box', {
        name: '滑轮支架横梁',
        transform: { pos: [-0.28, 3.0, -0.13], rot: [0, 0, 0] },
        params: { sx: 0.64, sy: 0.08, sz: 0.08 },
        physics: { body: 'fixed', friction: 0.55, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const bearing = createEntity('box', {
        name: '固定轴承座（无摩擦理想轴承）',
        transform: { pos: [0, 3.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.11, sy: 0.11, sz: 0.12 },
        physics: { body: 'fixed', friction: 0.45, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const pulley = createEntity('pulley', {
        name: `带质量滑轮（m=${mp.toFixed(1)}kg R=${R.toFixed(2)}m I=${I.toFixed(4)}kg·m²）`,
        transform: { pos: [0, 3.0, 0], rot: [0, 0, 0] },
        params: { radius: R, massivePulley: true, noSlip: true, bearingFriction: 0 },
        physics: {
          body: 'dynamic', mass: mp, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
          inertia: {
            schema: 1, shape: 'custom', mass: mp,
            // 圆盘几何对称轴是轮面法向 z；直径方向惯量取薄盘极限 I/2。
            tensor: [[I / 2, 0, 0], [0, I / 2, 0], [0, 0, I]],
            axis: [0, 0, 1], about: 'com',
          },
          integrator: { schema: 1, kind: 'hybrid-rigid', substeps: 2 },
        },
        render: { material: 'brass' },
        measured: true,
        source: 'preset',
      }, seq);
      // 真实轴承约束：固定座与 dynamic 滑轮之间由 Rapier revolute joint 锁定质心并只释放 z 轴转动。
      bearing.joints = [{ type: 'revolute', target: pulley.id, axis: [0, 0, 1], anchor1: [0, 0, 0], anchor2: [0, 0, 0] }];
      const mkMass = (side, x, y, m, mat) => createEntity('sphere', {
        name: `${side}侧悬挂质量块 (${m.toFixed(1)}kg)`,
        transform: { pos: [x, y, 0], rot: [0, 0, 0] },
        params: { radius: 0.12 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1, onPulley: pulley.id,
        },
        render: { material: mat },
        measured: true,
        source: 'preset',
      }, seq);
      const left = mkMass('左', -R, 1.5, 1.6, 'chrome');
      const right = mkMass('右', R, 0.9, 1.0, 'signalOrange');
      doc.entities.push(base, post, arm, bearing, pulley, left, right);
      doc.meta.assumptions = [
        '验证目标：滑轮有质量 mp=2.0kg、半径 R=0.32m、绕 z 轴转动惯量 I=½mpR²=0.1024kg·m²；绳不打滑，因此两侧绳段张力 T1≠T2，且 (m1−m2)g=(m1+m2+I/R²)a',
        '滑轮是 dynamic 刚体，固定轴承座与滑轮之间有真实 Rapier revolute joint；轮面辐条/相位点显示的是 solver 角位移，不是脚本播放的旋转动画',
        '绳-轮无打滑由 runtime massive-pulley 冲量耦合模块逐步求解：约束 C1=vyL+vyR=0、C2=vyR−Rωz=0 的拉氏乘子同时改变两悬挂体速度并按 I 对滑轮施加角冲量；不读取时间轴、不回写理论曲线',
        '两侧张力差由约束冲量直接读出并可对照 T1−T2=Ia/R²；解释器同时核对重侧加速度、滑轮切向加速度 Rα、张力与无打滑残差',
        '明确理想化：轴承无摩擦、轻绳不可伸长且质量忽略、两侧悬挂体只沿竖直导轨运动；绳滑与轴承摩擦当前不支持，若被启用解释器必须 supported:false 而不是硬套公式',
        'I=0 是理想滑轮极限而不是正定刚体张量：删除/清零惯性接口后耦合模块退回理想 Atwood；非零 I 经 interface tensor 进入 Rapier additional mass properties',
      ];
      return doc;
    },
  },

  gyroscopePrecession: {
    id: 'gyroscopePrecession', label: '陀螺进动实验台（固定支点）',
    desc: '高速自转轮固定在水平长轴上，一端由理想球窝支点支撑；重力矩 τ=r×mg 驱动水平进动，Ω≈mgr/(I_sω_s)',
    build() {
      const doc = createEmptyDoc('陀螺进动实验台：重力矩驱动水平进动');
      doc.tags.push('转动', '刚体', '陀螺进动', '角动量', 'POE');
      const seq = {};
      const pivotY = 1.18;
      const ground = createEntity('ground', {
        name: '陀螺实验台地面板',
        transform: { pos: [0.18, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 3.2, sy: 0.1, sz: 2.7 },
        physics: { body: 'fixed', friction: 0.65, restitution: 0.05 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      const base = createEntity('box', {
        name: '陀螺支点底座',
        transform: { pos: [0, 0.07, 0], rot: [0, 0, 0] },
        params: { sx: 0.62, sy: 0.14, sz: 0.62 },
        physics: { body: 'fixed', friction: 0.65, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const post = createEntity('box', {
        name: '陀螺支点立柱',
        transform: { pos: [0, 0.66, 0], rot: [0, 0, 0] },
        params: { sx: 0.10, sy: 1.04, sz: 0.10 },
        physics: { body: 'fixed', friction: 0.55, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const pivot = createEntity('box', {
        name: '固定球窝支点座（理想无摩擦）',
        transform: { pos: [0, pivotY, 0], rot: [0, 0, 0] },
        params: { sx: 0.13, sy: 0.11, sz: 0.13 },
        physics: { body: 'fixed', friction: 0.35, restitution: 0.02 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      // 初始轴严格水平（与竖直夹角 90°）。局部原点=支点，局部 +Y=轮轴；
      // q/ω 的初值由 createGyroscopeState 按近稳进动构造，章动不由人工钳制。
      const gyro = createEntity('gyroscope', {
        name: '高速自转陀螺轮（m=1.2kg r=0.38m I_s=0.029kg·m² ω=80rad/s）',
        transform: { pos: [0, pivotY, 0], rot: [0, 0, -Math.PI / 2] },
        params: {
          wheelRadius: 0.22, wheelThickness: 0.07, wheelCenter: 0.43,
          shaftLength: 0.72, shaftRadius: 0.022, comDistance: 0.38,
          spinInertia: 0.029, transverseInertia: 0.209, spinRate: 80,
          pivotSupport: pivot.id, reducedOrder: true, frictionlessPivot: true,
          recordTrail: true,
        },
        physics: {
          body: 'dynamic', mass: 1.2, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1,
          integrator: { schema: 1, kind: 'hybrid-rigid', substeps: 8 },
        },
        render: { material: 'brass' },
        measured: true,
        source: 'preset',
      }, seq);
      // 固定水平方位刻度（只读参照，不接触、不驱动）：进动角应由 COM 轨迹测量，肉眼也能读出转向。
      const tickN = createEntity('box', {
        name: '进动方位刻度 0°（+x）',
        transform: { pos: [0.58, pivotY - 0.075, 0], rot: [0, 0, 0] },
        params: { sx: 0.10, sy: 0.012, sz: 0.025, deco: true, noCollide: true, noOverlapAudit: true },
        physics: { body: 'fixed' }, render: { material: 'signalOrange' }, source: 'preset',
      }, seq);
      const tickE = createEntity('box', {
        name: '进动方位刻度 90°（+z）',
        transform: { pos: [0, pivotY - 0.075, 0.58], rot: [0, Math.PI / 2, 0] },
        params: { sx: 0.10, sy: 0.012, sz: 0.025, deco: true, noCollide: true, noOverlapAudit: true },
        physics: { body: 'fixed' }, render: { material: 'signalOrange' }, source: 'preset',
      }, seq);
      const tickS = createEntity('box', {
        name: '进动方位刻度 180°（−x）',
        transform: { pos: [-0.58, pivotY - 0.075, 0], rot: [0, 0, 0] },
        params: { sx: 0.10, sy: 0.012, sz: 0.025, deco: true, noCollide: true, noOverlapAudit: true },
        physics: { body: 'fixed' }, render: { material: 'signalOrange' }, source: 'preset',
      }, seq);
      const tickW = createEntity('box', {
        name: '进动方位刻度 270°（−z）',
        transform: { pos: [0, pivotY - 0.075, -0.58], rot: [0, Math.PI / 2, 0] },
        params: { sx: 0.10, sy: 0.012, sz: 0.025, deco: true, noCollide: true, noOverlapAudit: true },
        physics: { body: 'fixed' }, render: { material: 'signalOrange' }, source: 'preset',
      }, seq);
      doc.entities.push(ground, base, post, pivot, gyro, tickN, tickE, tickS, tickW);
      doc.meta.assumptions = [
        '验证目标：固定支点对称重陀螺。重力矩 τ=r×mg 不使高速自转轴直接倒下，而改变角动量方向形成水平进动；快旋近似 Ω≈mgr/(I_sω_s)，本预置理论 Ω≈1.928rad/s、T≈3.258s',
        '求解权威：这是降阶三维刚体通道，不是完整 Rapier 接触/关节陀螺；每个固定步积分关于固定支点的三维 Euler 方程 I·ωdot+ω×(I·ω)=τ，I_s 与横向主惯量 I_p 的统一权威口径都是关于固定支点，支点平移约束解析成立',
        '惯量可实现性：I_p=0.209kg·m² 满足平行轴下限 m r²=0.17328kg·m²；一个一致的质量分布读法是轮体约0.95kg（轮心0.43m、边缘加重使 I_s=0.029）、轴杆约0.12kg（均布长0.72m）与近支点毂/配重约0.13kg，三者给出 COM≈0.380m 且支点横向惯量≈0.209kg·m²',
        '明确理想化：球窝支点与转子轴承理想无摩擦、无阻尼、无碰撞/无接触、无绳滑类约束；nutation（章动）不被人工抑制，初始角速度只按近稳进动条件选取，因此残余微章动会如实进入测量',
        'Ω≈mgr/(I_sω_s) 只用于理论对照与初始稳进动猜测，绝不回写状态；进动角由积分后质心轨迹的 atan2(z−z_p,x−x_p) 展开并做最小二乘斜率测量',
        '质量 m、质心距 r、重力 g、I_s/I_p 与初始自转角速度 ω_s 都是真实动力学输入：增大 g/m/r 会加快进动，增大 I_s 或 ω_s 会减慢进动；ω_s→0 时同一 equations 表现为倒下/大章动，不会被伪造成稳定进动',
        '视觉单权威：轮盘、辐条、相位点和轴线的位置/姿态全部读取同一 (q,ω) 积分状态；没有第二套装饰性旋转动画，也没有 Rapier body 与本通道并行抢权',
      ];
      return doc;
    },
  },

  atwood: {
    id: 'atwood', label: '阿特伍德机（定滑轮）',
    build() {
      const doc = createEmptyDoc('阿特伍德机：张力与加速度');
      const seq = {};
      // 定滑轮（固定轴承，视觉轮体）
      const pulley = createEntity('pulley', {
        name: '定滑轮',
        transform: { pos: [0, 3.0, 0], rot: [0, 0, 0] },
        params: { radius: 0.3 },
        source: 'preset',
      }, seq);
      // 两侧小球：m1=1.2（左/重）m2=1.0（右/轻）；绳长常数 C = 1.0 + 1.0 = 2.0
      const mkBall = (side, x, m, mat) => createEntity('sphere', {
        name: `${side}侧球 (${m}kg)`,
        transform: { pos: [x, 1.0, 0], rot: [0, 0, 0] },
        params: { radius: 0.12 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1, onPulley: pulley.id,
        },
        render: { material: mat },
        measured: true,
        source: 'preset',
      }, seq);
      const left = mkBall('左', -0.35, 1.2, 'chrome');
      const right = mkBall('右', 0.35, 1, 'brass');
      doc.entities.push(pulley, left, right);
      doc.meta.assumptions = [
        '轻绳不可伸长：y1+y2=常数（逐步投影约束），两侧竖直导轨理想化（无摆动）',
        '理论加速度 a = (m1−m2)g/(m1+m2) = 0.2×9.81/2.2 ≈ 0.892 m/s²',
        '滑轮与绳质量不计（理想滑轮），张力 T = 2·m1·m2·g/(m1+m2) ≈ 10.70 N',
      ];
      return doc;
    },
  },

  spin: {
    id: 'spin', label: '角动量守恒（转台+径向滑块）',
    build() {
      const doc = createEmptyDoc('角动量守恒：转台+径向滑块');
      doc.kind = 'rotation';
      const seq = {};
      // 轴承底座（固定装饰，示意无外力矩轴承）
      const base = createEntity('cylinder', {
        name: '轴承底座',
        transform: { pos: [0, 0.15, 0], rot: [0, 0, 0] },
        params: { radius: 0.25, height: 0.3, spokes: 0 },
        physics: { body: 'fixed' },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      // 转台 m=8 R=1.2，ω0=3 rad/s；重力归零=理想轴承（对转轴无外力矩）；spinLock=轴承约束只绕 Y 转
      const table = createEntity('cylinder', {
        name: '转台',
        transform: { pos: [0, 0.42, 0], rot: [0, 0, 0] },
        params: { radius: 1.2, height: 0.12, spokes: 4 },
        physics: {
          body: 'dynamic', mass: 8, friction: 0, restitution: 0.1,
          linvel: [0, 0, 0], angvel: [0, 3, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0, spinLock: true,
        },
        render: { material: 'wood' },
        measured: true,
        source: 'preset',
      }, seq);
      // 滑块 m=1.5 初始 r=0.7，切向速度与转台匹配 ω0·r=2.1；槽内无摩擦，惯性外滑 → I 增 ω 减
      const slider = createEntity('box', {
        name: '滑块',
        transform: { pos: [0.7, 0.56, 0], rot: [0, 0, 0] },
        params: { sx: 0.14, sy: 0.14, sz: 0.14 },
        physics: {
          body: 'dynamic', mass: 1.5, friction: 0, restitution: 0.1,
          linvel: [0, 0, -2.1], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      // 径向滑槽：转台局部 +x 方向 prismatic joint（沿轴自由无摩擦，法向刚性约束）
      table.joints = [{
        type: 'prismatic', target: slider.id,
        anchor1: [0, 0.14, 0], anchor2: [0, 0, 0], axis: [1, 0, 0],
        limits: [0.15, 1.05],
      }];
      doc.entities.push(base, table, slider);
      doc.meta.assumptions = [
        '对转轴无外力矩（理想轴承，重力沿轴方向或已理想化为零），系统角动量 L=I·ω 守恒',
        '滑槽沿转台径向、槽内无摩擦；滑块因惯性向外滑，I 增大 → ω 减小',
        '转台初始 ω=3 rad/s，滑块 m=1.5kg 初始 r=0.7m，切向速度与转台匹配（3×0.7=2.1 m/s）',
      ];
      return doc;
    },
  },


  turntableDrop: {
    id: 'turntableDrop', label: '转盘落物（角动量转移）',
    desc: '竖直轴承转盘以 ω0 自转；小物块从零角速度偏心落下，接触摩擦把物块带转、转盘减速，实测 I0ω0≈(I0+mrf²+Iself)ωf',
    build() {
      const doc = createEmptyDoc('转盘落物：接触摩擦角动量转移');
      doc.kind = 'rotation';
      doc.tags = ['turntable-drop', '角动量', '转动惯量'];
      const seq = {};
      // 固定轴承座：dynamic 转盘通过真实 revolute joint 绕竖直 Y 轴转动。
      const bearing = createEntity('cylinder', {
        name: '固定轴承座',
        transform: { pos: [0, 0.12, 0], rot: [0, 0, 0] },
        params: { radius: 0.16, height: 0.24, spokes: 0, turntableDrop: 'bearing' },
        physics: { body: 'fixed', friction: 0.25, restitution: 0 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      // 转盘总成：质量/惯量显式声明。I_y=5.15 kg·m² 不是视觉估计：
      // 7.5kg 盘面 + 约1.5kg 外周挡边的有效总成惯量（挡边本身是 24 段真实碰撞 cuboid）。
      const table = createEntity('cylinder', {
        name: '转盘总成',
        transform: { pos: [0, 0.34, 0], rot: [0, 0, 0] },
        params: {
          radius: 1.0, height: 0.10, spokes: 6,
          turntableRim: true, rimSegments: 24, rimHeight: 0.22, rimThickness: 0.08,
          turntableDrop: 'table',
        },
        physics: {
          body: 'dynamic', mass: 9, friction: 0.65, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 2.0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
          inertia: {
            shape: 'custom', mass: 9, axis: [0, 1, 0],
            tensor: [[2.65, 0, 0], [0, 5.15, 0], [0, 0, 2.65]],
          },
        },
        render: { material: 'wood' },
        measured: true,
        source: 'preset',
      }, seq);
      // 落物：零水平速度/零角速度，从偏心点正上方自由下落。底面初始高出盘面约 0.13m。
      // spawnDrop:false——下落高度就是题面高度，不再叠加 UI 的 4cm 出生动画。
      const object = createEntity('box', {
        name: '落物块',
        transform: { pos: [0.48, 0.58, 0], rot: [0, 0, 0] },
        params: { sx: 0.16, sy: 0.12, sz: 0.16, turntableDrop: 'object' },
        physics: {
          body: 'dynamic', mass: 1.2, friction: 0.65, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1, spawnDrop: false,
          inertia: {
            shape: 'custom', mass: 1.2, axis: [0, 1, 0],
            tensor: [[0.004, 0, 0], [0, 0.00512, 0], [0, 0, 0.004]],
          },
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      // bearing(body-local 顶面 +0.12) ↔ table(body-local 底面 −0.10)，二者世界锚点同在 y=0.24；轴为竖直 +Y。
      bearing.joints = [{
        type: 'revolute', target: table.id,
        anchor1: [0, 0.12, 0], anchor2: [0, -0.10, 0], axis: [0, 1, 0],
      }];
      doc.entities.push(bearing, table, object);
      doc.meta.assumptions = [
        '验证目标：I0ω0≈(I0+m·rf²+Iself)ωf；ω0/ωf/rf 全部从接触前/共旋转后稳定窗实测，不播放理论曲线',
        '转盘是 Rapier dynamic rigid body，经固定轴承座 revolute joint 绕竖直轴转动；物体自由下落，角动量只由 Coulomb 接触摩擦转移',
        '外周挡边=24 段随转盘同一刚体旋转的真实 cuboid 碰撞几何（防止物体因径向滑移飞离），不是吸附/隐藏约束；总成 Iy=5.15 kg·m² 已显式包含其有效惯量',
        '理想化：轴承无摩擦、无空气阻力；真实冲量接触求解存在数值误差，解释器单列角动量账漂移而不隐藏',
        `初始：I0=5.15kg·m²、ω0=2.0rad/s；落物块 m=1.2kg、r0=0.48m、Iself,y=0.00512kg·m²、μ=0.65、e=0`,
      ];
      return doc;
    },
  },

  // ========== 第二批教学预置（OPTIMIZATION-R2 MDL-16~40）==========
  // 绳/弹簧均为 link 实体：attach=[实体A.id, 实体B.id]（两端锚点取刚体质心，runtime 建 rope/spring 关节）。
  // 注意两类引擎口径（预置数值都按此校准）：
  //   恢复系数/摩擦按两碰撞体的平均值合成 → 需要指定配对值时两侧设同值或按平均值反解；
  //   rope 是 max-distance 约束（仅拉不推），spring 关节拉/推双向（不能当"分离式弹射器"直接连弹丸）。

  pendulum: {
    id: 'pendulum', label: '单摆',
    build() {
      const doc = createEmptyDoc('单摆：周期与摆长');
      const seq = {};
      const L = 1.2, th0 = 0.3;                       // 摆长 1.2 m，拉开 0.3 rad 静止释放
      const anchor = createEntity('box', {
        name: '悬点锚',
        transform: { pos: [0, 2.5, 0], rot: [0, 0, 0] },
        params: { sx: 0.2, sy: 0.2, sz: 0.2 },
        physics: { body: 'fixed', friction: 0.8 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '摆球',
        transform: { pos: [L * Math.sin(th0), 2.5 - L * Math.cos(th0), 0], rot: [0, 0, 0] },
        params: { radius: 0.1 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.3, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const rope = createEntity('rope', {
        name: `绳 ${L.toFixed(2)}m`,
        params: { length: L },
        attach: [anchor.id, ball.id],
        transform: { pos: [(0 + L * Math.sin(th0)) / 2, (2.5 + 2.5 - L * Math.cos(th0)) / 2, 0] },
        source: 'preset',
      }, seq);
      doc.entities.push(anchor, ball, rope);
      doc.meta.assumptions = [
        '验证目标：小角单摆周期 T=2π√(L/g)=2π√(1.2/9.81)≈2.20 s（θ₀=0.3 rad 时精确解仅偏大约 0.03%）',
        '质点摆理想化：摆球有限半径的复摆修正可忽略（r=0.1 ≪ L=1.2）',
        '轻绳 max-distance 约束（只拉不推）：初始恰好张紧（球心到锚心=1.2 m）',
      ];
      return doc;
    },
  },

  conical: {
    id: 'conical', label: '圆锥摆',
    build() {
      const doc = createEmptyDoc('圆锥摆：稳定回转');
      const seq = {};
      const L = 1.0, th = Math.PI / 6, g = 9.81;      // 摆长 1 m，半顶角 30°
      const v = Math.sqrt(g * L * Math.sin(th) * Math.tan(th));   // ≈1.683 m/s
      const anchor = createEntity('box', {
        name: '悬点锚',
        transform: { pos: [0, 2.2, 0], rot: [0, 0, 0] },
        params: { sx: 0.15, sy: 0.15, sz: 0.15 },
        physics: { body: 'fixed', friction: 0.8 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '回转球',
        transform: { pos: [L * Math.sin(th), 2.2 - L * Math.cos(th), 0], rot: [0, 0, 0] },
        params: { radius: 0.05 },
        physics: {
          body: 'dynamic', mass: 0.5, friction: 0, restitution: 0,
          linvel: [0, 0, -v], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const rope = createEntity('rope', {
        name: `绳 ${L.toFixed(2)}m`,
        params: { length: L },
        attach: [anchor.id, ball.id],
        transform: { pos: [L * Math.sin(th) / 2, (2.2 + 2.2 - L * Math.cos(th)) / 2, 0] },
        source: 'preset',
      }, seq);
      doc.entities.push(anchor, ball, rope);
      doc.meta.assumptions = [
        '验证目标：圆锥摆稳定回转，θ=30° 所需切向速度 v=√(g·L·sinθ·tanθ)≈1.68 m/s，周期 T=2πρ/v≈1.87 s（ρ=L·sinθ=0.5 m）',
        '绳为 max-distance 约束（仅拉不推）：回转半径存在约束半径内的微摆，长期轨道稳定',
        '向心力由张力水平分量提供，竖直分量平衡重力（tanθ=v²/(g·ρ)）',
      ];
      return doc;
    },
  },

  vertCircle: {
    id: 'vertCircle', label: '竖直圆周（临界速度）',
    build() {
      const doc = createEmptyDoc('竖直圆周：临界速度对照');
      const seq = {};
      const L = 1.2, H = 2.4;                          // 绳长 1.2 m，锚高 2.4 m
      const mk = (z, v, label, mat) => {
        const a = createEntity('box', {
          name: `锚 ${label}`,
          transform: { pos: [0, H, z], rot: [0, 0, 0] },
          params: { sx: 0.15, sy: 0.15, sz: 0.15 },
          physics: { body: 'fixed', friction: 0.8 },
          render: { material: 'steelDark' },
          source: 'preset',
        }, seq);
        const b = createEntity('sphere', {
          name: `圆周球（${label}，v=${v.toFixed(1)}）`,
          transform: { pos: [0, H - L, z], rot: [0, 0, 0] },
          params: { radius: 0.08 },
          physics: {
            body: 'dynamic', mass: 0.5, friction: 0.3, restitution: 0.05,
            linvel: [v, 0, 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
          },
          render: { material: mat },
          measured: true,
          source: 'preset',
        }, seq);
        const r = createEntity('rope', {
          name: `绳 ${L.toFixed(2)}m`,
          params: { length: L },
          attach: [a.id, b.id],
          transform: { pos: [0, H - L / 2, z] },
          source: 'preset',
        }, seq);
        return [a, b, r];
      };
      const slow = mk(-0.7, 7.0, 'A', 'brass');        // < 临界 7.67：顶部抛离
      const fast = mk(0.7, 8.0, 'B', 'chrome');        // > 临界：过顶
      const ground = createEntity('ground', {
        name: '地面板',
        transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 10, sy: 0.1, sz: 4 },
        source: 'preset',
      }, seq);
      doc.entities.push(...slow, ...fast, ground);
      doc.meta.assumptions = [
        '验证目标：竖直圆周临界底部速度 √(5gL)=√(5×1.2×9.81)≈7.67 m/s',
        'v=7.0 < 临界：绳在顶点前约 44°（φ≈136°，自底量起）松弛，球脱离圆轨作抛体（顶部抛离）',
        'v=8.0 > 临界：全程张紧过顶，顶点速度 √(v²−4gL)≈4.12 m/s > √(gL)≈3.43 m/s',
        '两套装置 z=±0.7 平行摆位互不干扰；绳为 max-distance 约束（仅拉不推，松弛即抛体）',
      ];
      return doc;
    },
  },

  springSHM: {
    id: 'springSHM', label: '弹簧振子（水平简谐）',
    build() {
      const doc = createEmptyDoc('弹簧振子：水平简谐振动');
      const seq = {};
      const k = 20, m = 1, L0 = 0.9;                   // T=2π√(m/k)=1.40 s
      const ground = createEntity('ground', {
        name: '光滑地面',
        transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 6, sy: 0.1, sz: 1.6 },
        physics: { body: 'fixed', friction: 0, restitution: 0 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      // 固定墙：中心与球心等高（弹簧沿两刚体质心连线作用，等高才是纯水平力）
      const wall = createEntity('box', {
        name: '固定墙',
        transform: { pos: [-1, 0.15, 0], rot: [0, 0, 0] },
        params: { sx: 0.2, sy: 0.6, sz: 0.8 },
        physics: { body: 'fixed', friction: 0.8 },
        render: { material: 'marble' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '振子球',
        // RP-FIX（弹簧表面口径）：球心外移 pad(墙半厚0.1+球半径0.15)=0.25——物理拉伸量
        // 与旧中心口径分毫不差（回归锚不动），线圈渲染长=表面距=旧中心距，视觉/公式同源
        transform: { pos: [0.75, 0.15, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const spring = createEntity('spring', {
        name: `弹簧 k=${k}`,
        params: { stiffness: k, restLength: L0, damping: 0 },   // 默认 0.5 会衰减，必须显式置 0
        attach: [wall.id, ball.id],
        transform: { pos: [(-1 + 0.75) / 2, 0.15, 0] },
        source: 'preset',
      }, seq);
      doc.entities.push(ground, wall, ball, spring);
      doc.meta.assumptions = [
        '验证目标：水平弹簧振子周期 T=2π√(m/k)=2π√(1/20)≈1.40 s',
        '释放拉伸 0.6 m → 振幅 A=0.6 m，弹性势 ½kA²=3.6 J 与动能往复互换（平衡位 x=−0.1 m=墙心+原长）',
        '弹簧阻尼显式置 0（组件默认 0.5 会衰减振幅）；光滑地面（μ=0）球纯滑动不受滚转转矩',
      ];
      return doc;
    },
  },

  springVert: {
    id: 'springVert', label: '竖直弹簧振子',
    build() {
      const doc = createEmptyDoc('竖直弹簧振子：重力只移平衡位');
      const seq = {};
      const k = 30, m = 1, L0 = 1.0;                   // T=2π√(m/k)≈1.15 s
      const anchor = createEntity('box', {
        name: '吊锚',
        transform: { pos: [0, 3.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.15, sy: 0.15, sz: 0.15 },
        physics: { body: 'fixed', friction: 0.8 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '振子球',
        // RP-FIX：表面口径下移 padV(0.075+0.12)=0.195——表面距=L0（自然长释放，物理同旧口径）
        transform: { pos: [0, 3.0 - L0 - 0.195, 0], rot: [0, 0, 0] },   // 从自然长静止释放
        params: { radius: 0.12 },
        physics: {
          body: 'dynamic', mass: m, friction: 0.3, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const spring = createEntity('spring', {
        name: `弹簧 k=${k}`,
        params: { stiffness: k, restLength: L0, damping: 0 },
        attach: [anchor.id, ball.id],
        transform: { pos: [0, (3.0 + 3.0 - L0 - 0.195) / 2, 0] },
        source: 'preset',
      }, seq);
      doc.entities.push(anchor, ball, spring);
      doc.meta.assumptions = [
        '验证目标：竖直弹簧振子周期与水平相同 T=2π√(m/k)=2π√(1/30)≈1.15 s（重力只移动平衡位，不改变周期）',
        '平衡位在锚下 L0+mg/k=1.0+0.327≈1.33 m；从自然长静止释放 → 最大伸长 2mg/k≈0.65 m（由 mg·Δ=½kΔ²）',
        '重力势能基准面取 y=0（能量曲线口径）；最低点球底 y≈1.23 m，全程不触地',
      ];
      return doc;
    },
  },

  coupled: {
    id: 'coupled', label: '耦合双振子',
    build() {
      const doc = createEmptyDoc('耦合双振子：质心匀速+相对振动');
      const seq = {};
      const k = 15, L0 = 0.8;                          // 相对振动 T=2π√(m/(2k))≈1.15 s
      const ground = createEntity('ground', {
        name: '光滑地面（加长）',
        transform: { pos: [2, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 14, sy: 0.1, sz: 3 },            // 质心漂移 0.5 m/s 需长地面承接
        physics: { body: 'fixed', friction: 0, restitution: 0 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      const mkBlock = (x, mat) => createEntity('box', {
        name: `振子块 ${x < 0 ? 'A' : 'B'}`,
        transform: { pos: [x, 0.15, 0], rot: [0, 0, 0] },
        params: { sx: 0.3, sy: 0.3, sz: 0.3 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: 0,
          linvel: [0.5, 0, 0], angvel: [0, 0, 0],      // 质心初速 0.5 m/s（两块同速）
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: mat },
        measured: true,
        source: 'preset',
      }, seq);
      // RP-FIX：表面口径各外移 pad/2=0.15（两块 sx/2=0.15）——旧中心距 1.1 的物理拉伸不变
      const a = mkBlock(-0.70, 'kleinBlue');
      const b = mkBlock(0.70, 'signalOrange');
      const spring = createEntity('spring', {
        name: `耦合弹簧 k=${k}`,
        params: { stiffness: k, restLength: L0, damping: 0 },
        attach: [a.id, b.id],
        transform: { pos: [0, 0.15, 0] },
        source: 'preset',
      }, seq);
      doc.entities.push(ground, a, b, spring);
      doc.meta.assumptions = [
        '验证目标：光滑地面质心匀速 0.5 m/s（系统动量守恒）+ 相对振动叠加',
        '相对振动周期 T=2π√(m/(2k))=2π√(1/30)≈1.15 s（两等质量+单弹簧的等效劲度 2k）',
        '初始拉伸 0.3 m → 两块间距在 0.5~1.1 m 间振荡（块宽 0.3 永不接触）；地面加长至 14 m 承接质心漂移',
      ];
      return doc;
    },
  },

  springGun: {
    id: 'springGun', label: '弹簧弹射平抛',
    build() {
      const doc = createEmptyDoc('弹簧弹射：弹性势能→平抛');
      const seq = {};
      const k = 20, L0 = 0.9, dx = 0.5;                // 压缩 0.5 m 释放
      const ground = createEntity('ground', {
        name: '地面',
        transform: { pos: [9, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 24, sy: 0.1, sz: 3 },            // 球落地后滚动段防滚出
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      // 高台：台面顶 y=1.0，右缘 x=0.7（球离台后平抛 1 m 落地）
      const table = createEntity('box', {
        name: '发射台',
        transform: { pos: [-0.4, 0.95, 0], rot: [0, 0, 0] },
        params: { sx: 2.2, sy: 0.1, sz: 1.2 },
        physics: { body: 'fixed', friction: 0, restitution: 0 },
        render: { material: 'marble' },
        source: 'preset',
      }, seq);
      const wall = createEntity('box', {
        name: '固定墙',
        transform: { pos: [-1.2, 1.1, 0], rot: [0, 0, 0] },
        params: { sx: 0.2, sy: 0.5, sz: 0.8 },
        physics: { body: 'fixed', friction: 0.8 },
        render: { material: 'marble' },
        source: 'preset',
      }, seq);
      // 轻推板：弹簧拉/推双向不能直连弹丸（会永远振荡）→ 推板传力，原长点板减速球自然分离
      const plate = createEntity('box', {
        name: '轻推板 (0.02kg)',
        // RP-FIX：表面口径外移 pad=0.12（墙半厚+板半厚）——压缩量 0.5 m 物理不变
        transform: { pos: [-1.2 + L0 - dx + 0.12, 1.1, 0], rot: [0, 0, 0] },
        params: { sx: 0.04, sy: 0.2, sz: 0.3 },
        physics: {
          body: 'dynamic', mass: 0.02, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'brass' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '弹射球',
        transform: { pos: [-1.2 + L0 - dx + 0.12 + 0.02 + 0.1 + 0.002, 1.1, 0], rot: [0, 0, 0] },
        params: { radius: 0.1 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: 0.05,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const spring = createEntity('spring', {
        name: `弹簧 k=${k}`,
        params: { stiffness: k, restLength: L0, damping: 0 },
        attach: [wall.id, plate.id],
        transform: { pos: [(-1.2 + -1.2 + L0 - dx + 0.12) / 2, 1.1, 0] },
        source: 'preset',
      }, seq);
      doc.entities.push(ground, table, wall, plate, ball, spring);
      doc.meta.assumptions = [
        '验证目标：出口速度 v=Δx·√(k/(m+m板))≈0.5×√(20/1.02)≈2.21 m/s（理想 √(kΔx²/m)=2.24，轻板 0.02 kg 修正 <1%）',
        '引擎 spring 关节拉/推双向作用，球直接连弹簧会永远振荡——经轻质推板传力，球在原长点（推板开始减速）自然分离',
        '平抛落点理论：台缘 x=0.7、球心高 1.1 m，t=√(2×1.0/9.81)≈0.45 s，落点 x≈0.7+2.21×0.45≈1.70 m；台面光滑',
      ];
      return doc;
    },
  },

  collLab: {
    id: 'collLab', label: '一维碰撞实验台',
    build() {
      const doc = createEmptyDoc('一维碰撞实验台：e=1 与 e=0 双泳道');
      const seq = {};
      const ground = createEntity('ground', {
        name: '光滑地面',
        transform: { pos: [5, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 24, sy: 0.1, sz: 2.4 },          // 碰后滚行段防滚出
        physics: { body: 'fixed', friction: 0, restitution: 0.1 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      // 双泳道：z=−0.3 弹性道（e=1），z=+0.3 非弹性道（e=0）；同泳道两球同 e（引擎按平均合成）
      const mk = (z, e, matA, matB) => {
        const a = createEntity('sphere', {
          name: `入射球（e=${e}）`,
          transform: { pos: [-1.2, 0.15, z], rot: [0, 0, 0] },
          params: { radius: 0.15 },
          physics: {
            body: 'dynamic', mass: 1, friction: 0, restitution: e,
            linvel: [1.5, 0, 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
          },
          render: { material: matA },
          measured: true,
          source: 'preset',
        }, seq);
        const b = createEntity('sphere', {
          name: `靶球（e=${e}）`,
          transform: { pos: [0.6, 0.15, z], rot: [0, 0, 0] },
          params: { radius: 0.15 },
          physics: {
            body: 'dynamic', mass: 1, friction: 0, restitution: e,
            linvel: [0, 0, 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
          },
          render: { material: matB },
          measured: true,
          source: 'preset',
        }, seq);
        return [a, b];
      };
      const elastic = mk(-0.3, 1, 'chrome', 'brass');
      const inelastic = mk(0.3, 0, 'chrome', 'brass');
      doc.entities.push(ground, ...elastic, ...inelastic);
      doc.meta.assumptions = [
        '验证目标（e=1 泳道）：等质量弹性对撞速度交换——A 停、B 以 1.5 m/s 前进；动量与动能双守恒',
        '验证目标（e=0 泳道）：完全非弹性共速 v′=1.5/2=0.75 m/s；动能损失 50%，动量守恒',
        '同泳道两球设相同恢复系数（引擎按两碰撞体平均合成 e）；双泳道 z=±0.3 互不干扰',
      ];
      return doc;
    },
  },

  bulletBlock: {
    id: 'bulletBlock', label: '子弹打木块',
    build() {
      const doc = createEmptyDoc('子弹打木块：完全非弹性碰撞');
      const seq = {};
      const ground = createEntity('ground', {
        name: '地面',
        transform: { pos: [2, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 20, sy: 0.1, sz: 3 },            // 共速 0.71 m/s 长滑行需长地面
        physics: { body: 'fixed', friction: 0, restitution: 0.1 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      const bullet = createEntity('sphere', {
        name: '弹丸 (0.05kg)',
        transform: { pos: [-1.0, 0.1, 0], rot: [0, 0, 0] },
        params: { radius: 0.03 },
        physics: {
          body: 'dynamic', mass: 0.05, friction: 0, restitution: 0,
          linvel: [15, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'rubber' },
        measured: true,
        source: 'preset',
      }, seq);
      const block = createEntity('box', {
        name: '木块 (1kg)',
        transform: { pos: [0.2, 0.1, 0], rot: [0, 0, 0] },
        params: { sx: 0.4, sy: 0.2, sz: 0.3 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'wood' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, bullet, block);
      doc.meta.assumptions = [
        '验证目标：完全非弹性碰撞动量守恒 v′=m·v/(m+M)=0.05×15/1.05≈0.71 m/s',
        '弹丸不嵌入木块，但双方 e=0 碰后共速，与完全非弹性语义等价',
        '动能损失 ≈95%：ΔKE=½·μ·v²≈5.36 J（μ=mM/(m+M) 为约化质量）；光滑地面水平方向无外力',
      ];
      return doc;
    },
  },

  newtonCradle: {
    id: 'newtonCradle', label: '牛顿摆',
    build() {
      const doc = createEmptyDoc('牛顿摆：动量链式传递');
      const seq = {};
      const n = 5, r = 0.05, L = 0.8, pull = 0.6;      // 球 r=0.05，绳长 0.8，左球拉开 0.6 rad
      const beam = createEntity('box', {
        name: '固定横梁',
        transform: { pos: [0, 1.88, 0], rot: [0, 0, 0] },
        params: { sx: 0.6, sy: 0.06, sz: 0.06 },
        physics: { body: 'fixed', friction: 0.8 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const balls = [], ropes = [];
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 2 * r;           // 相邻球心距 = 2r 精确预接触
        const nub = createEntity('box', {
          name: `吊点 ${i + 1}`,
          transform: { pos: [x, 1.8, 0], rot: [0, 0, 0] },
          params: { sx: 0.02, sy: 0.02, sz: 0.02 },
          physics: { body: 'fixed', friction: 0.8 },
          render: { material: 'brass' },
          source: 'preset',
        }, seq);
        const isPulled = i === 0;
        const px = x - (isPulled ? L * Math.sin(pull) : 0);
        const py = 1.8 - L * Math.cos(isPulled ? pull : 0);
        const ball = createEntity('sphere', {
          name: isPulled ? `摆球 1（拉开 ${pull}rad）` : `摆球 ${i + 1}`,
          transform: { pos: [px, py, 0], rot: [0, 0, 0] },
          params: { radius: r },
          physics: {
            body: 'dynamic', mass: 0.1, friction: 0, restitution: 1,
            linvel: [0, 0, 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
          },
          render: { material: 'chrome' },
          measured: true,
          source: 'preset',
        }, seq);
        const rope = createEntity('rope', {
          name: `绳 ${i + 1} (${L.toFixed(2)}m)`,
          params: { length: L },
          attach: [nub.id, ball.id],
          transform: { pos: [(x + px) / 2, (1.8 + py) / 2, 0] },
          source: 'preset',
        }, seq);
        balls.push(ball); ropes.push(rope); doc.entities.push(nub);
      }
      doc.entities.unshift(beam);
      doc.entities.push(...balls, ...ropes);
      doc.meta.assumptions = [
        '5 球等长轻绳（L=0.8 m）精确对齐；左端球拉开 0.6 rad 静止释放',
        '弹性碰撞链（e=1 等质量）：总动量与机械能近似守恒，理想结果仅末端球摆出',
      ];
      return doc;
    },
  },

  ballChain: {
    id: 'ballChain', label: '水平碰撞链',
    build() {
      const doc = createEmptyDoc('水平碰撞链：多球连环传递');
      const seq = {};
      const r = 0.1, e = 0.95;
      const ground = createEntity('ground', {
        name: '光滑地面',
        transform: { pos: [6, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 24, sy: 0.1, sz: 2 },            // 链传递后滚行段防滚出（入射球少量反弹向左）
        physics: { body: 'fixed', friction: 0, restitution: 0.05 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      doc.entities.push(ground);
      for (let i = 0; i < 5; i++) {
        doc.entities.push(createEntity('sphere', {
          name: `链球 ${i + 1}`,
          transform: { pos: [(i - 2) * 2 * r, r, 0], rot: [0, 0, 0] },   // 预接触：球心距=2r
          params: { radius: r },
          physics: {
            body: 'dynamic', mass: 1, friction: 0, restitution: e,
            linvel: [0, 0, 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
          },
          render: { material: 'brass' },
          measured: true,
          source: 'preset',
        }, seq));
      }
      doc.entities.push(createEntity('sphere', {
        name: '入射球',
        transform: { pos: [-1.5, r, 0], rot: [0, 0, 0] },
        params: { radius: r },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: e,
          linvel: [2, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq));
      doc.meta.assumptions = [
        '验证目标：光滑水平面多球连环碰撞系统动量守恒——入射 2 m/s，碰后各球速度之和恒为 2 m/s（实测对照）',
        'e=0.95 折衷（e=1 的链式传递对求解器时序更敏感）：末端球带出最大前进速度，入射球有少量反弹残余，总动量守恒',
        '5 球预接触（球心距=2r=0.2 m 精确对齐）+1 入射球；μ=0 纯滑动不受滚转',
      ];
      return doc;
    },
  },

  bounceCompare: {
    id: 'bounceCompare', label: '反弹高度对照',
    build() {
      const doc = createEmptyDoc('反弹高度对照：e=0.9/0.5/0.2');
      const seq = {};
      const lanes = [
        { z: -0.4, e: 0.9, mat: 'chrome' },
        { z: 0.0, e: 0.5, mat: 'brass' },
        { z: 0.4, e: 0.2, mat: 'rubber' },
      ];
      for (const { z, e, mat } of lanes) {
        // 分道地面：恢复系数与该道球同步同值（引擎取平均合成，同值时 e 不被稀释）
        doc.entities.push(createEntity('ground', {
          name: `分道地面（e=${e}）`,
          transform: { pos: [0, -0.05, z], rot: [0, 0, 0] },
          params: { sx: 2, sy: 0.1, sz: 0.3 },
          physics: { body: 'fixed', friction: 0.6, restitution: e },
          render: { material: 'floor' },
          source: 'preset',
        }, seq));
        doc.entities.push(createEntity('sphere', {
          name: `落球（e=${e}）`,
          transform: { pos: [0, 2.0, z], rot: [0, 0, 0] },
          params: { radius: 0.15 },
          physics: {
            body: 'dynamic', mass: 1, friction: 0.4, restitution: e,
            linvel: [0, 0, 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
          },
          render: { material: mat },
          measured: true,
          source: 'preset',
        }, seq));
      }
      doc.meta.assumptions = [
        '验证目标：首轮反弹高度 h₁=e²·h₀（h₀=2 m，以球心计）：e=0.9→1.62 m、e=0.5→0.50 m、e=0.2→0.08 m',
        '三分道地面与球设同值恢复系数（引擎按两碰撞体平均合成 e）',
        '无空气阻力（linDamping=0）：逐次反弹 hₙ=e²ⁿ·h₀',
      ];
      return doc;
    },
  },

  galileoDrop: {
    id: 'galileoDrop', label: '平抛与自由落体',
    build() {
      const doc = createEmptyDoc('平抛与自由落体：同时落地');
      const seq = {};
      const ground = createEntity('ground', {
        name: '地面',
        transform: { pos: [4, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 24, sy: 0.1, sz: 2 },            // 平抛球落地后仍滚动，长地面防滚出
        physics: { body: 'fixed', friction: 0.4, restitution: 0.05 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      const mk = (z, vx, name, mat) => createEntity('sphere', {
        name,
        transform: { pos: [0, 2.0, z], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.3, restitution: 0.05,
          linvel: [vx, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: mat },
        measured: true,
        source: 'preset',
      }, seq);
      const proj = mk(-0.3, 2, '平抛球（vx=2）', 'chrome');
      const drop = mk(0.3, 0, '自由落体球', 'brass');
      doc.entities.push(ground, proj, drop);
      doc.meta.assumptions = [
        '验证目标：平抛与自由落体同时落地——水平速度不影响下落时间，t=√(2h/g)≈0.61 s（球底高 1.85 m）',
        '平抛球水平位移 x=vx·t=2×0.61≈1.23 m（落地时刻两球 y 始终相同）',
        '两球 z=±0.3 错开防互碰；落地 e=0.05 防乱跳',
      ];
      return doc;
    },
  },

  rangeAngles: {
    id: 'rangeAngles', label: '斜抛射程角对照',
    build() {
      const doc = createEmptyDoc('斜抛射程角：30°/45°/60°');
      const seq = {};
      const v0 = 5;
      const ground = createEntity('ground', {
        name: '地面',
        transform: { pos: [16, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 36, sy: 0.1, sz: 2.4 },          // 落点 2.2~2.6 m，落地后滚动防滚出
        physics: { body: 'fixed', friction: 0.4, restitution: 0.05 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      const lanes = [
        { z: -0.5, deg: 30, mat: 'chrome' },
        { z: 0.0, deg: 45, mat: 'brass' },
        { z: 0.5, deg: 60, mat: 'rubber' },
      ];
      for (const { z, deg, mat } of lanes) {
        const th = deg * Math.PI / 180;
        doc.entities.push(createEntity('sphere', {
          name: `斜抛球 ${deg}°`,
          transform: { pos: [0, 0.12, z], rot: [0, 0, 0] },
          params: { radius: 0.12 },
          physics: {
            body: 'dynamic', mass: 1, friction: 0.3, restitution: 0.05,
            linvel: [v0 * Math.cos(th), v0 * Math.sin(th), 0], angvel: [0, 0, 0],
            linDamping: 0, angDamping: 0, gravityScale: 1,
          },
          render: { material: mat },
          measured: true,
          source: 'preset',
        }, seq));
      }
      doc.entities.unshift(ground);
      doc.meta.assumptions = [
        '验证目标：同速斜抛射程 R=v²·sin2θ/g（v=5）：30°→2.21 m、45°→2.55 m（最大）、60°→2.21 m（与 30° 对称）',
        '三球 z=−0.5/0/0.5 三泳道互不干扰',
        '落地 e=0.05 防乱跳；不计空气阻力（linDamping=0）',
      ];
      return doc;
    },
  },

  atwoodHeavy: {
    id: 'atwoodHeavy', label: '阿特伍德机（大质量比）',
    build() {
      const doc = createEmptyDoc('阿特伍德机：3:1 大质量比');
      const seq = {};
      // 定滑轮（固定轴承，视觉轮体）
      const pulley = createEntity('pulley', {
        name: '定滑轮',
        transform: { pos: [0, 3.0, 0], rot: [0, 0, 0] },
        params: { radius: 0.3 },
        source: 'preset',
      }, seq);
      // 两侧小球：m1=3（左/重）m2=1（右/轻）；绳长常数 C = 1.0 + 1.0 = 2.0
      const mkBall = (side, x, m, mat) => createEntity('sphere', {
        name: `${side}侧球 (${m}kg)`,
        transform: { pos: [x, 1.0, 0], rot: [0, 0, 0] },
        params: { radius: 0.12 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1, onPulley: pulley.id,
        },
        render: { material: mat },
        measured: true,
        source: 'preset',
      }, seq);
      const left = mkBall('左', -0.35, 3, 'chrome');
      const right = mkBall('右', 0.35, 1, 'brass');
      doc.entities.push(pulley, left, right);
      doc.meta.assumptions = [
        '轻绳不可伸长：y1+y2=常数（逐步投影约束），两侧竖直导轨理想化（无摆动）',
        '理论加速度 a=(m1−m2)g/(m1+m2)=2×9.81/4≈4.91 m/s²（3:1 质量比加速度显著）',
        '张力 T=2·m1·m2·g/(m1+m2)=2×3×1×9.81/4≈14.72 N；滑轮与绳质量不计（理想滑轮）',
      ];
      return doc;
    },
  },

  binaryStar: {
    id: 'binaryStar', label: '双星互绕',
    build() {
      const doc = createEmptyDoc('双星系统：绕质心互绕');
      doc.G = 1;                                       // 教学缩放引力常数（动力学同构）
      const seq = {};
      const m = 50, d = 4;
      const v = Math.sqrt(1 * m / (2 * d));            // v=√(G·m/(2d))=2.5 m/s（G=1）
      const mk = (x, vz, name, mat) => createEntity('celestial', {
        name,
        transform: { pos: [x, 0, 0], rot: [0, 0, 0] },
        params: { radius: 0.35 },
        physics: { mass: m, linvel: [0, 0, vz] },
        render: { material: mat },
        measured: true,
        source: 'preset',
      }, seq);
      const a = mk(-d / 2, -v, '恒星 A (50kg)', 'sun');
      const b = mk(d / 2, v, '恒星 B (50kg)', 'saturn');
      doc.entities.push(a, b);
      doc.meta.assumptions = [
        '验证目标：双星绕共同质心（原点）互绕，圆轨道条件 v=√(G·m/(2d))=√(50/8)=2.5 m/s（d=4、质量相等）',
        '周期 T=2π·(d/2)/v=2π×2/2.5≈5.03 s；两星轨迹为等半径圆（r=d/2=2 m）',
        '文档引力常数 G=1（教学缩放）；初始总动量为零（质心静止），velocity-Verlet 辛积分零扩展',
      ];
      return doc;
    },
  },

  threeBody: {
    id: 'threeBody', label: '三星拉格朗日解',
    build() {
      const doc = createEmptyDoc('三星系统：拉格朗日等边三角形解');
      doc.G = 1;                                       // 教学缩放引力常数
      const seq = {};
      const m = 30, a = 3;
      const R = a / Math.sqrt(3);                      // 外接圆半径
      const v = Math.sqrt(1 * m / a);                  // v=√(G·m/a)=√10≈3.16 m/s（G=1）
      const mats = ['sun', 'saturn', 'marble'];
      for (let i = 0; i < 3; i++) {
        const phi = i * 2 * Math.PI / 3;               // 等边三角形顶点（xz 平面）
        doc.entities.push(createEntity('celestial', {
          name: `星体 ${i + 1} (30kg)`,
          transform: {
            pos: [R * Math.cos(phi), 0, R * Math.sin(phi)],
            rot: [0, 0, 0],
          },
          params: { radius: 0.25 },
          physics: {
            mass: m,
            linvel: [-v * Math.sin(phi), 0, v * Math.cos(phi)],   // 切向（绕质心同向）
          },
          render: { material: mats[i] },
          measured: true,
          source: 'preset',
        }, seq));
      }
      doc.meta.assumptions = [
        '验证目标：拉格朗日等边三角形解——三星绕质心整体刚性旋转，各切向 v=√(G·m/a)=√(30/3)≈3.16 m/s（a=3）',
        '周期 T=2π/ω，ω=√(G·3m/a³)≈1.83 rad/s → T≈3.44 s（三角形边长 3 m 保持不变）',
        'G=1 教学缩放；三体系统一般混沌，此特殊解对初值敏感：约 20 s 内演化可信，此后数值漂移逐渐放大',
      ];
      return doc;
    },
  },


  magneticMirrorLab: {
    id: 'magneticMirrorLab', label: '磁镜实验（连续磁瓶反射）',
    desc: '带电粒子在连续二次磁瓶磁场中回旋并沿轴输运；磁汇聚自然产生镜向反射，轨迹独立测量转折点、|B|、μ 与能量守恒',
    build() {
      const doc = createEmptyDoc('磁镜实验：连续磁瓶中的带电粒子往返反射');
      doc.tags.push('电磁', '磁镜', 'magneticMirror', '磁瓶', '洛伦兹力', 'POE');
      const seq = {};
      // 教学尺度：q/m=20 C/kg、B0=2T、k=4T/m²；v∥=v⊥=1.05m/s。
      // 近轴理论 Bmirror=B0/sin²θ=4T，x≈±0.704m；q/m 较大使回旋半径约 0.026m，
      // 满足 μ 近似不变量尺度分离。真实轨迹仍只由 Boris q(v×B) 产生。
      const B0 = 2.0, kk = 4.0;
      const q = 1e-3, m = 5e-5;
      const vPar = 1.05, vPerp = 1.05;
      const fieldCenter = [0, 1.0, 0];
      const fieldHalf = [1.2, 0.48, 0.48];
      const emitter = createEntity('box', {
        name: '磁镜粒子源与真空腔支架',
        transform: { pos: [-1.68, 1.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.34, sy: 0.58, sz: 0.58 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const apertureTop = createEntity('box', {
        name: '磁镜准直孔上梁',
        transform: { pos: [-1.39, 1.37, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.17, sz: 0.50 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const apertureBottom = createEntity('box', {
        name: '磁镜准直孔下梁',
        transform: { pos: [-1.39, 0.63, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.17, sz: 0.50 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const bottle = createEntity('field', {
        name: '连续二次磁瓶 B0=2T k=4T/m²（轴+x）',
        transform: { pos: [...fieldCenter], rot: [0, 0, 0] },
        params: {
          field: 'magnetic', vector: [B0, 0, 0],
          bounds: { shape: 'box', halfExtents: [...fieldHalf], center: [...fieldCenter] },
          enabled: true,
          profile: { schema: 1, kind: 'quadraticMagneticBottleX', curvatureK: kk },
        },
        source: 'preset',
      }, seq);
      const ion = createEntity('sphere', {
        name: '磁镜正离子 v∥=1.05、v⊥=1.05',
        transform: { pos: [0, 1.0, 0], rot: [0, 0, 0] },
        params: { radius: 0.042 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [vPar, vPerp, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass: m, radius: 0.042 },
          integrator: { schema: 1, kind: 'boris', substeps: 64 },
        },
        render: { material: 'kleinBlue' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(emitter, apertureTop, apertureBottom, bottle, ion);
      doc.meta.assumptions = [
        '验证目标：连续二次磁瓶轴沿 +x，B=B0+kx²−(k/2)r² 轴向分量、Br=−krx 径向分量；B0=2T、k=4T/m²，粒子 q/m=20C/kg、v∥=v⊥=1.05m/s，理论 Bmirror≈4T、x≈±0.704m',
        '该二次近轴场在全空间解析满足 div B=0 且 curl B=0；实验中仍采用有限盒内采样、盒外严格为零的教学截断，截断边界 x=±1.20m 已在检查器与场景中标出',
        '粒子只由 Boris q(v×B) 独立通道积分，不进 Rapier 刚体；没有恢复力、转向事件、 stitched uniform boxes 或按圈数写位置；磁场不做功，总速率应守恒到积分精度',
        '磁矩 μ=mv⊥²/(2B) 是绝热近似不变量，不由求解器强制守恒；解释器只用轨迹/速度序列独立测 v∥ 转折点，再把理论 sin²θ=B0/Bmirror 作为对照',
        '端盖损失锥存在：若垂直速度份额太小，粒子会真实穿过场盒端部逃逸；关 B 或 k=0 是负向对照，不产生磁镜反射',
      ];
      return doc;
    },
  },

  helicalMotionLab: {
    id: 'helicalMotionLab', label: '螺旋线运动（v⊥+v∥ 带电粒子）',
    desc: '带电粒子以同时含垂直/平行分量的初速进入匀强磁场，真实 Boris 轨迹形成三维等距螺旋；末端荧光屏记录出场点',
    build() {
      const doc = createEmptyDoc('螺旋线运动实验：v⊥ 回旋、v∥ 拉伸');
      doc.tags.push('电磁', '螺旋线运动', 'helicalMotion', '洛伦兹力', 'POE');
      const seq = {};
      // 教学尺度 q/m=1 C/kg、B=4.5T 沿 +x：
      //   T=2π/4.5≈1.396s；v⊥=1.35m/s → r≈0.300m；v∥=1.15m/s → p≈1.606m。
      // 粒子从 x=-1.10 到 x=4.60 出场约 4.97s，覆盖约 3.5 圈：足以让圆拟合/相位展开/轴向回归独立测量。
      const q = 1e-4, m = 1e-4, B0 = 4.5, vPar = 1.15, vPerp = 1.35;
      const fieldCenter = [1.55, 1.0, 0];
      const fieldHalf = [3.25, 1.05, 1.05];   // x∈[-1.70,4.80]，屏幕位于场区内，吸收前仍是匀强螺旋
      const emitter = createEntity('box', {
        name: '螺旋线粒子源高压腔',
        transform: { pos: [-1.86, 1.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.34, sy: 0.54, sz: 0.62 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const apertureTop = createEntity('box', {
        name: '出射准直孔上梁',
        transform: { pos: [-1.42, 1.42, 0], rot: [0, 0, 0] },
        params: { sx: 0.10, sy: 0.22, sz: 0.62 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const apertureBottom = createEntity('box', {
        name: '出射准直孔下梁',
        transform: { pos: [-1.42, 0.58, 0], rot: [0, 0, 0] },
        params: { sx: 0.10, sy: 0.22, sz: 0.62 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const apertureSideA = createEntity('box', {
        name: '出射准直孔侧柱 A',
        transform: { pos: [-1.42, 1.0, -0.28], rot: [0, 0, 0] },
        params: { sx: 0.10, sy: 0.62, sz: 0.10 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const apertureSideB = createEntity('box', {
        name: '出射准直孔侧柱 B',
        transform: { pos: [-1.42, 1.0, 0.28], rot: [0, 0, 0] },
        params: { sx: 0.10, sy: 0.62, sz: 0.10 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const magnetic = createEntity('field', {
        name: '匀强磁场 B=4.5T 沿 +x（螺旋轴）',
        transform: { pos: [...fieldCenter], rot: [0, 0, 0] },
        params: { field: 'magnetic', vector: [B0, 0, 0], bounds: { shape: 'box', halfExtents: [...fieldHalf], center: [...fieldCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const ion = createEntity('sphere', {
        name: '正离子 v∥=1.15、v⊥=1.35',
        transform: { pos: [-1.10, 1.0, 0], rot: [0, 0, 0] },
        params: { radius: 0.06 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [vPar, vPerp, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass: m, radius: 0.06 },
          integrator: { schema: 1, kind: 'boris', substeps: 12 },
        },
        render: { material: 'kleinBlue' },
        measured: true,
        source: 'preset',
      }, seq);
      const endScreen = createEntity('detector', {
        name: '出场荧光屏 x=4.60m（记录并吸收）',
        transform: { pos: [4.60, 1.0, 0], rot: [0, Math.PI / 2, 0] },
        params: { sx: 1.5, sy: 1.5, thickness: 0.016, enabled: true, stopOnHit: true, showGrid: true },
        source: 'preset',
      }, seq);
      doc.entities.push(
        emitter, apertureTop, apertureBottom, apertureSideA, apertureSideB,
        magnetic, ion, endScreen,
      );
      doc.meta.assumptions = [
        '验证目标：q/m=1 C/kg、B=4.5T 沿 +x；初速 v=(1.15,1.35,0)m/s 同时含平行/垂直分量，理论 T≈1.396s、r≈0.300m、螺距 p≈1.606m',
        '粒子只由 Boris q(v×B) 独立通道积分，不进 Rapier 刚体；轨迹线与命中亮斑只读取积分状态，绝不按圈数或相位写位置',
        '匀强磁场盒 x∈[-1.70,4.80]；出场荧光屏 x=4.60m 位于场区内部，stopOnHit=true 记录真实出场时刻/位置/速率后吸收粒子',
        '重力对该粒子关闭；无电场，理想匀强纯磁场不做功，速率应守恒；盒边界是教学理想化而非 fringe field',
      ];
      return doc;
    },
  },


  exbDriftLab: {
    id: 'exbDriftLab', label: 'E×B 漂移实验（电荷/质量无关）',
    desc: '三组带电粒子处于同一对正交匀强 E/B 场：回旋手性与周期随 q/m/符号改变，但引导中心都以同一 vE=E×B/B² 漂移',
    build() {
      const doc = createEmptyDoc('E×B 漂移实验：同一引导中心漂移，不同回旋扰动');
      doc.tags.push('电磁', 'E×B漂移', 'exbDrift', 'crossedFields', '洛伦兹力', 'POE');
      const seq = {};
      // 教学尺度：E=3V/m(+y)、B=5T(+z) → vE=E×B/B²=(0.6,0,0)m/s。
      // 快正/负离子 q/m=±2 C/kg，慢正离子 q/m=1 C/kg；三者同初速 v0=(0.05,0.85,0)，
      // 因而回旋扰动不同，但引导中心漂移若真实由 Boris 积分产生，必须完全同向同速。
      const E0 = 3.0, B0 = 5.0, v0 = [0.05, 0.85, 0];
      const fieldCenter = [0.4, 1.0, 0];
      const fieldHalf = [3.6, 1.05, 1.05];   // x∈[-3.2,4.0]，三组同盒同场，反向场变式也有完整测量窗
      const emitter = createEntity('box', {
        name: 'E×B漂移离子源高压腔',
        transform: { pos: [-1.40, 1.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.34, sy: 0.54, sz: 1.05 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const apertureTop = createEntity('box', {
        name: 'E×B出射准直孔上梁',
        transform: { pos: [-1.06, 1.43, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.20, sz: 1.08 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const apertureBottom = createEntity('box', {
        name: 'E×B出射准直孔下梁',
        transform: { pos: [-1.06, 0.57, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.20, sz: 1.08 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const electric = createEntity('field', {
        name: '匀强电场 E=3V/m +y（E×B漂移）',
        transform: { pos: [...fieldCenter], rot: [0, 0, 0] },
        params: { field: 'electric', vector: [0, E0, 0], bounds: { shape: 'box', halfExtents: [...fieldHalf], center: [...fieldCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const magnetic = createEntity('field', {
        name: '匀强磁场 B=5T +z（E×B漂移）',
        transform: { pos: [...fieldCenter], rot: [0, 0, 0] },
        params: { field: 'magnetic', vector: [0, 0, B0], bounds: { shape: 'box', halfExtents: [...fieldHalf], center: [...fieldCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const mkParticle = ({ name, z0, q, mass, material }) => createEntity('sphere', {
        name,
        transform: { pos: [-0.72, 1.0, z0], rot: [0, 0, 0] },
        params: { radius: 0.042 },
        physics: {
          body: 'dynamic', mass, friction: 0, restitution: 0,
          linvel: [...v0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass, radius: 0.042 },
          integrator: { schema: 1, kind: 'boris', substeps: 16 },
        },
        render: { material },
        measured: true,
        source: 'preset',
      }, seq);
      const positiveFast = mkParticle({ name: '正离子快回旋组 q/m=+2', z0: 0, q: 2e-4, mass: 1e-4, material: 'kleinBlue' });
      const negativeFast = mkParticle({ name: '负离子反手性组 q/m=−2', z0: 0.42, q: -2e-4, mass: 1e-4, material: 'signalOrange' });
      const positiveSlow = mkParticle({ name: '正离子慢回旋组 q/m=+1', z0: -0.42, q: 1e-4, mass: 1e-4, material: 'brass' });
      doc.entities.push(
        emitter, apertureTop, apertureBottom,
        electric, magnetic,
        positiveFast, negativeFast, positiveSlow,
      );
      doc.meta.assumptions = [
        '验证目标：E=(0,3,0)V/m、B=(0,0,5)T 严格垂直且同盒；理论引导中心漂移 vE=E×B/B²=(0.6,0,0)m/s，必须与 q、m、电荷符号无关',
        '三组粒子只由 Boris q(E+v×B) 独立通道积分，不进 Rapier 刚体；轨迹线/引导中心标记/漂移箭头只读取积分状态或位置序列测量，绝不按理论曲线写位置',
        '同场对照：正离子 q/m=+2C/kg、负离子 q/m=−2C/kg、正离子 q/m=+1C/kg；三者初速同为 (0.05,0.85,0)m/s，z 向 ±0.42m 只是可视化错开，不参与动力学',
        '电场对粒子做功，瞬时速率会随回旋相位振荡；本实验测量的是引导中心平均漂移，不声称总速率守恒',
        '匀强场盒 x∈[-3.20,4.00]、y/z 半宽 1.05m；盒边界是教学理想化。测量收官按明确回旋周期数/测量时长判定，不等待永不出现的静止',
      ];
      return doc;
    },
  },

  capacitorDeflectionLab: {
    id: 'capacitorDeflectionLab', label: '平行板电容器偏转实验',
    desc: '带电粒子水平穿过轴对齐平行板电容器；E=V/d 由电压/板间距/介电常数/板尺寸严格派生，真实固定极板可碰撞，屏上闭合偏转测量',
    build() {
      const doc = createEmptyDoc('平行板电容器偏转：a=qV/(md)');
      doc.tags.push('电磁', '平行板电容器', 'capacitorDeflection', '洛伦兹力', 'POE');
      const seq = {};
      // 教学尺度：q/m=1 C/kg。V=0.09V、d=0.40m → E=0.225V/m、a=0.225m/s²；
      // 板长 1.80m、v=2.40m/s → 板内 0.75s、偏移 0.0633m；屏 x=3.30m 总偏移 0.16875m。
      const q = 1e-4, m = 1e-4;
      const voltage = 0.09, d = 0.40, plateLength = 1.80, plateWidth = 0.80, plateThickness = 0.045;
      const eps = 8.8541878128e-12;
      const center = [0.90, 1.00, 0];
      const half = [plateLength / 2, d / 2, plateWidth / 2];
      const posPlate = createEntity('box', {
        name: '下极板（正极，真实碰撞板）',
        transform: { pos: [center[0], center[1] - d / 2 - plateThickness / 2, center[2]], rot: [0, 0, 0] },
        params: { sx: plateLength, sy: plateThickness, sz: plateWidth },
        physics: { body: 'fixed', friction: 0.25, restitution: 0.12 },
        render: { material: 'brass' },
        source: 'preset',
      }, seq);
      const negPlate = createEntity('box', {
        name: '上极板（负极，真实碰撞板）',
        transform: { pos: [center[0], center[1] + d / 2 + plateThickness / 2, center[2]], rot: [0, 0, 0] },
        params: { sx: plateLength, sy: plateThickness, sz: plateWidth },
        physics: { body: 'fixed', friction: 0.25, restitution: 0.12 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const capacitor = createEntity('field', {
        name: '平行板电容器 V=0.090V d=0.400m',
        transform: { pos: [...center], rot: [0, 0, 0] },
        params: {
          field: 'electric',
          // vector 不写手写权威：preset 给出的是与 V/d 严格一致的派生缓存；normalize/runtime 都会重新推导并校验。
          vector: [0, voltage / d, 0],
          bounds: { shape: 'box', halfExtents: half, center: [...center] },
          enabled: true,
          profile: {
            schema: 1,
            kind: 'parallelPlateCapacitor',
            voltage,
            plateSeparation: d,
            plateLength,
            plateWidth,
            plateThickness,
            permittivity: eps,
            normalAxis: '+y',      // 正极板→负极板；下正上负，E 沿 +y
            fringeField: 'ignored',
            plateCollision: 'external-fixed-colliders',
            positivePlateId: posPlate.id,
            negativePlateId: negPlate.id,
          },
        },
        source: 'preset',
      }, seq);
      const particle = createEntity('sphere', {
        name: '正电粒子 q/m=1（水平入射）',
        transform: { pos: [-1.05, 1.00, 0], rot: [0, 0, 0] },
        params: { radius: 0.025 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0.12,
          linvel: [2.40, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass: m, radius: 0.025, restitution: 0.12, collisionMode: 'solid' },
          integrator: { schema: 1, kind: 'boris', substeps: 12 },
        },
        render: { material: 'signalOrange' },
        measured: true,
        source: 'preset',
      }, seq);
      const emitter = createEntity('box', {
        name: '粒子源/准直器（视觉，不在束线上）',
        transform: { pos: [-1.38, 1.00, 0], rot: [0, 0, 0] },
        params: { sx: 0.26, sy: 0.32, sz: 0.48 },
        physics: { body: 'none', friction: 0.3, restitution: 0 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const screen = createEntity('detector', {
        name: '偏转荧光屏 x=3.30m',
        transform: { pos: [3.30, 1.00, 0], rot: [0, Math.PI / 2, 0] },
        params: { sx: 1.05, sy: 1.10, thickness: 0.014, enabled: true, stopOnHit: true, showGrid: true },
        source: 'preset',
      }, seq);
      doc.entities.push(posPlate, negPlate, capacitor, particle, emitter, screen);
      doc.meta.visualization = { fieldLines: true, equipotential: true };
      doc.meta.assumptions = [
        '验证目标：平行板电容器 V=0.090V、d=0.400m、板长 1.800m、板宽 0.800m、ε=ε0；E=V/d=0.225V/m，正电粒子 q/m=1C/kg 以 2.40m/s 垂直于板法向入射',
        'normalAxis=+y 定义为正极板→负极板方向：本装置下极板为正、上极板为负，理想静电场沿 +y；电压反号即极性/电场反向',
        'C=εA/d、Q=CV、U=½CV² 只作为解释派生量；Boris 采样每个子步由 profile 的 V/d/轴重新推导 E，手写 vector 不是第二权威',
        '理想化：fringe field ignored，电场严格限于板间矩形盒，盒外 E=0；初版只支持轴对齐矩形平行板，倾斜极板不支持',
        '两块金属极板是真实 fixed Rapier box collider，id 与电容器 profile 链接并校验中心/尺寸；粒子 collisionMode=solid，高偏转负例会真撞板而不是穿板',
        '粒子只由 Boris 独立通道积分，不进 Rapier 刚体；重力关闭。荧光屏 stopOnHit=true，记录真实命中时刻/位置/速率后吸收粒子',
      ];
      return doc;
    },
  },

  velocitySelector: {
    id: 'velocitySelector', label: '速度选择器（E×B 带电粒子）',
    desc: '互相垂直的匀强电场/磁场中，只有 v=E/B 的带电粒子直线穿过探测屏；快慢对照粒子分别偏转',
    build() {
      const doc = createEmptyDoc('速度选择器：v = E/B 直线穿屏');
      doc.tags.push('电磁', '速度选择器', '洛伦兹力', 'POE');
      const seq = {};
      // 教学尺度：q/m=1 C/kg、E=3 V/m、B=1 T → v0=E/B=3 m/s。
      // E 沿 +y，B 沿 +z，正电荷 v 沿 +x：qE 向上，q(v×B) 向下，v=3 时二力精确抵消。
      const q = 1e-4, m = 1e-4;
      const fieldCenter = [0.5, 1.0, 0];
      const fieldHalf = [1.5, 0.85, 0.75];   // 世界轴对齐盒：x∈[-1,2]，覆盖三条平行束线
      const emitter = createEntity('box', {
        name: '粒子源高压腔',
        transform: { pos: [-1.78, 1.0, 0], rot: [0, 0, 0] },
        params: { sx: 0.36, sy: 0.52, sz: 0.95 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const slitTop = createEntity('box', {
        name: '准直狭缝上梁',
        transform: { pos: [-1.05, 1.53, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.34, sz: 1.1 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const slitBottom = createEntity('box', {
        name: '准直狭缝下梁',
        transform: { pos: [-1.05, 0.47, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.34, sz: 1.1 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const slitSideA = createEntity('box', {
        name: '准直狭缝侧柱 A',
        transform: { pos: [-1.05, 1.0, -0.49], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.8, sz: 0.18 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const slitSideB = createEntity('box', {
        name: '准直狭缝侧柱 B',
        transform: { pos: [-1.05, 1.0, 0.49], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.8, sz: 0.18 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const electric = createEntity('field', {
        name: '匀强电场 E=3V/m ↑',
        transform: { pos: [...fieldCenter], rot: [0, 0, 0] },
        params: { field: 'electric', vector: [0, 3, 0], bounds: { shape: 'box', halfExtents: [...fieldHalf], center: [...fieldCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const magnetic = createEntity('field', {
        name: '匀强磁场 B=1T ⊙',
        transform: { pos: [...fieldCenter], rot: [0, 0, 0] },
        params: { field: 'magnetic', vector: [0, 0, 1], bounds: { shape: 'box', halfExtents: [...fieldHalf], center: [...fieldCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const mkParticle = ({ name, x0, z0, v, material }) => createEntity('sphere', {
        name,
        transform: { pos: [x0, 1.0, z0], rot: [0, 0, 0] },
        params: { radius: 0.045 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [v, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass: m, radius: 0.045 },
          integrator: { schema: 1, kind: 'boris', substeps: 12 },
        },
        render: { material },
        measured: true,
        source: 'preset',
      }, seq);
      // 正确粒子放第一只：录制/解释默认主体就是 v=E/B 的标准束。三条束在 z 向错开，
      // 屏上横向分开，纵向偏转量一目了然（不是三次重放的假对照）。
      const exact = mkParticle({ name: '标准粒子 v=3.0=E/B', x0: -1.48, z0: 0, v: 3.0, material: 'kleinBlue' });
      const fast = mkParticle({ name: '快粒子 v=3.6（磁偏转胜）', x0: -1.48, z0: -0.32, v: 3.6, material: 'signalOrange' });
      const slow = mkParticle({ name: '慢粒子 v=2.4（电偏转胜）', x0: -1.48, z0: 0.32, v: 2.4, material: 'brass' });
      const analyzer = createEntity('detector', {
        name: '分析荧光屏（穿过记录）',
        transform: { pos: [2.7, 1.0, 0], rot: [0, Math.PI / 2, 0] },
        params: { sx: 1.25, sy: 1.45, thickness: 0.012, enabled: true, stopOnHit: false, showGrid: true },
        source: 'preset',
      }, seq);
      const backstop = createEntity('detector', {
        name: '末端吸收屏（停住粒子）',
        transform: { pos: [3.35, 1.0, 0], rot: [0, Math.PI / 2, 0] },
        params: { sx: 1.5, sy: 1.8, thickness: 0.018, enabled: true, stopOnHit: true, showGrid: true },
        source: 'preset',
      }, seq);
      doc.entities.push(
        emitter, slitTop, slitBottom, slitSideA, slitSideB,
        electric, magnetic,
        exact, fast, slow,
        analyzer, backstop,
      );
      doc.meta.visualization = { fieldLines: true, equipotential: true };
      doc.meta.assumptions = [
        '验证目标：E=3 V/m 向上、B=1 T 出纸面（+z），正电荷沿 +x 入射；qE 向上、q(v×B) 向下，v=E/B=3 m/s 时合力 q(E+v×B)=0',
        '标准粒子 v=3.0 m/s 直线穿过 x=2.7m 分析荧光屏中心；快粒子 v=3.6 磁偏转占优向下弯，慢粒子 v=2.4 电偏转占优向上弯',
        '分析屏 stopOnHit=false：只记录穿过时刻/位置/速率，不吸收粒子；末端吸收屏 stopOnHit=true：记录后停住粒子防止飞出世界',
        '带电粒子由 Boris 独立通道积分（q/m=1 C/kg 教学缩放），不进 Rapier 刚体；场区域严格盒形边界，重力对这些粒子关闭',
      ];
      return doc;
    },
  },

  cyclotron: {
    id: 'cyclotron', label: '回旋加速器（窄缝交变电场共振）',
    desc: '正离子在均匀磁场中回旋；只有中心窄缝内存在随时间交变的电场，共振反相时每次穿缝加速，几何半径与动能逐步增长',
    build() {
      const doc = createEmptyDoc('回旋加速器：共振穿缝加速');
      doc.tags.push('电磁', '回旋加速器', 'cyclotron', '洛伦兹力', 'POE');
      const seq = {};
      // 教学尺度 q/m=1 C/kg、B=3T：ωc=qB/m=3rad/s，半周期≈1.047s。
      // 窄缝 E 的驱动角频率同取 3rad/s，t=0 相位 +π/2；正电荷先向 +x 运动，
      // 半个回旋后反向穿缝时正弦场也反号，因此每次穿越都沿运动方向加速。
      const q = 1e-4, m = 1e-4, B0 = 3.0, E0 = 2.5, omega = 3.0;
      const center = [0, 1.0, 0];
      const bHalf = [1.95, 1.95, 0.28];
      const gapHalf = [0.065, 1.85, 0.22];
      const ringR = 1.72;
      const mkFixedBox = (name, pos, dims, rotZ = 0, material = 'brass') => createEntity('box', {
        name,
        transform: { pos, rot: [0, 0, rotZ] },
        params: { sx: dims[0], sy: dims[1], sz: dims[2] },
        physics: { body: 'fixed', friction: 0.2, restitution: 0.02 },
        render: { material },
        source: 'preset',
      }, seq);
      const dees = [];
      // 空心 D 形电极等效几何：左右半圆各 7 段细铜框 + 直面窄缝壁。
      // 它们是“空心电极外壳”的视觉/教学几何，不做实心挡板；Boris 粒子本来就不进 Rapier。
      const nSeg = 7;
      for (const side of [-1, 1]) {
        for (let i = 0; i < nSeg; i++) {
          const a0 = side > 0
            ? -Math.PI / 2 + (i + 0.5) * Math.PI / nSeg
            : Math.PI / 2 + (i + 0.5) * Math.PI / nSeg;
          const px = side * 0 + ringR * Math.cos(a0);
          const py = center[1] + ringR * Math.sin(a0);
          const tangent = a0 + Math.PI / 2;
          dees.push(mkFixedBox(
            `${side < 0 ? '左' : '右'}D形电极铜框 ${i + 1}`,
            [px, py, -0.095],
            [0.53, 0.055, 0.075],
            tangent,
            'brass',
          ));
        }
        // 窄缝直面电极壁：中间留出 0.18m 物理通道，中心 0.13m 是 E 场理想盒。
        dees.push(mkFixedBox(
          `${side < 0 ? '左' : '右'}D形电极窄缝面`,
          [side * 0.09, center[1], -0.095],
          [0.055, 3.30, 0.075],
          0,
          'brass',
        ));
      }
      const source = mkFixedBox('中心离子源背板', [0, center[1], -0.18], [0.24, 0.24, 0.08], 0, 'steelDark');
      const magnetic = createEntity('field', {
        name: '双D匀强磁场 B=3T ⊙',
        transform: { pos: [...center], rot: [0, 0, 0] },
        params: { field: 'magnetic', vector: [0, 0, B0], bounds: { shape: 'box', halfExtents: [...bHalf], center: [...center] }, enabled: true },
        source: 'preset',
      }, seq);
      const gapE = createEntity('field', {
        name: '中心窄缝交变电场 E(t)',
        transform: { pos: [...center], rot: [0, 0, 0] },
        params: {
          field: 'electric',
          vector: [E0, 0, 0],      // 峰值参考向量；runtime 每子步乘 sin(ωt+φ)
          bounds: { shape: 'box', halfExtents: [...gapHalf], center: [...center] },
          enabled: true,
          time: {
            schema: 1,
            waveform: 'sine',
            frequencyHz: omega / (2 * Math.PI),
            angularFrequency: omega,
            phase: Math.PI / 2,
            amplitude: E0,
            direction: [1, 0, 0],
          },
        },
        source: 'preset',
      }, seq);
      const ion = createEntity('sphere', {
        name: '正离子（共振加速）',
        transform: { pos: [0, center[1], 0], rot: [0, 0, 0] },
        params: { radius: 0.055 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0,
          linvel: [1.0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass: m, radius: 0.055 },
          integrator: { schema: 1, kind: 'boris', substeps: 24 },
        },
        render: { material: 'kleinBlue' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(...dees, source, magnetic, gapE, ion);
      doc.meta.assumptions = [
        '这是教学版回旋加速器芯模型：均匀 B 覆盖双 D；理想化假设 D 内 E=0，电场只存在于中心窄缝盒形区域。画面中的 D 形件是空心电极等效框架，不是实心挡板',
        '窄缝 E(t)=E0·sin(ωt+φ) 由 runtime 在每个 Boris 子步中点按真实仿真时间采样，乘峰值参考 vector；没有任何预写螺旋线、速度曲线或能量曲线',
        'box field 边界是突变理想化（边界含端点），不是 fringe field 工程模型；非相对论、无辐射阻尼、无空间电荷，离子重力关闭',
        `理论ωc=|q|B/m=${omega.toFixed(2)}rad/s、半周期≈${(Math.PI / omega).toFixed(3)}s；共振驱动同频率，正负半周交替恰逢反向穿缝`,
      ];
      return doc;
    },
  },

  massSpectrometer: {
    id: 'massSpectrometer', label: '质谱仪（速度选择+磁偏转分析）',
    desc: '三种同位素先经 E×B 速度选择器同速出射，再在纯磁场分析区做不同半径半圆，回到入口平面的有限荧光屏',
    build() {
      const doc = createEmptyDoc('质谱仪：r = mv/(qB) 读出质量比');
      doc.tags.push('电磁', '质谱仪', '速度选择器', '洛伦兹力', 'POE');
      const seq = {};
      // 教学尺度：q=1e-4 C，三种同位素质量 2/3/4×1e-4 kg；
      // E=10 V/m(+y)、B=5 T(+z) → v=E/B=2 m/s。分析区同向同强磁场，
      // 半径 r=mv/(qB)=0.8/1.2/1.6 m，精确质量比 2:3:4。
      const q = 1e-4, masses = [2e-4, 3e-4, 4e-4];
      const v0 = 2.0, E0 = 10.0, B0 = 5.0, y0 = 2.4;
      const selCenter = [-0.8, y0, 0];
      const selHalf = [0.8, 0.65, 0.75];       // x∈[-1.6,0]，只覆盖速度选择区
      const anaCenter = [1.1, 0.65, 0];
      const anaHalf = [1.1, 1.9, 0.8];         // x∈[0,2.2]、y∈[-1.25,2.55]，覆盖全部半圆
      const emitter = createEntity('box', {
        name: '同位素离子源高压腔',
        transform: { pos: [-2.05, y0, 0], rot: [0, 0, 0] },
        params: { sx: 0.36, sy: 0.52, sz: 0.95 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const slitTop = createEntity('box', {
        name: '准直狭缝上梁',
        transform: { pos: [-1.68, y0 + 0.53, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.34, sz: 1.1 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const slitBottom = createEntity('box', {
        name: '准直狭缝下梁',
        transform: { pos: [-1.68, y0 - 0.53, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.34, sz: 1.1 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const slitSideA = createEntity('box', {
        name: '准直狭缝侧柱 A',
        transform: { pos: [-1.68, y0, -0.49], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.8, sz: 0.18 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const slitSideB = createEntity('box', {
        name: '准直狭缝侧柱 B',
        transform: { pos: [-1.68, y0, 0.49], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.8, sz: 0.18 },
        physics: { body: 'fixed', friction: 0.3, restitution: 0.05 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const electric = createEntity('field', {
        name: '选择区匀强电场 E=10V/m ↑',
        transform: { pos: [...selCenter], rot: [0, 0, 0] },
        params: { field: 'electric', vector: [0, E0, 0], bounds: { shape: 'box', halfExtents: [...selHalf], center: [...selCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const selectorB = createEntity('field', {
        name: '选择区匀强磁场 B=5T ⊙',
        transform: { pos: [...selCenter], rot: [0, 0, 0] },
        params: { field: 'magnetic', vector: [0, 0, B0], bounds: { shape: 'box', halfExtents: [...selHalf], center: [...selCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const analyzerB = createEntity('field', {
        name: '分析区纯磁场 B=5T ⊙',
        transform: { pos: [...anaCenter], rot: [0, 0, 0] },
        params: { field: 'magnetic', vector: [0, 0, B0], bounds: { shape: 'box', halfExtents: [...anaHalf], center: [...anaCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const mkParticle = ({ name, mass, z0, material }) => createEntity('sphere', {
        name,
        transform: { pos: [-1.54, y0, z0], rot: [0, 0, 0] },
        params: { radius: 0.045 },
        physics: {
          body: 'dynamic', mass, friction: 0, restitution: 0,
          linvel: [v0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass, radius: 0.045 },
          integrator: { schema: 1, kind: 'boris', substeps: 12 },
        },
        render: { material },
        measured: true,
        source: 'preset',
      }, seq);
      const light = mkParticle({ name: '轻同位素（质量比 2）', mass: masses[0], z0: -0.3, material: 'kleinBlue' });
      const middle = mkParticle({ name: '中同位素（质量比 3）', mass: masses[1], z0: 0, material: 'signalOrange' });
      const heavy = mkParticle({ name: '重同位素（质量比 4）', mass: masses[2], z0: 0.3, material: 'brass' });
      const screen = createEntity('detector', {
        name: '质量分析荧光屏（x=0 吸收）',
        transform: { pos: [0, 0, 0], rot: [0, Math.PI / 2, 0] },
        params: { sx: 1.25, sy: 2.6, thickness: 0.014, enabled: true, stopOnHit: true, showGrid: true },
        source: 'preset',
      }, seq);
      doc.entities.push(
        emitter, slitTop, slitBottom, slitSideA, slitSideB,
        electric, selectorB, analyzerB,
        light, middle, heavy,
        screen,
      );
      doc.meta.assumptions = [
        '验证目标：选择区 E=10 V/m 向上、B=5 T 出纸面（+z），正电荷沿 +x 入射；v=E/B=2 m/s 时 qE 与 q(v×B) 等值反向，三种同位素同速直线穿过选择区',
        '分析区只有同向匀强磁场：qvB=mv²/r → r=mv/(qB)。q=1e-4 C、m=2/3/4×1e-4 kg、v=2 m/s、B=5 T → 理论半径 0.8/1.2/1.6 m，半径比=质量比 2:3:4',
        '几何约定：粒子在 x=0、y=2.4m 以 +x 进入分析区；正电荷在 +z 磁场中向下弯，半圆后回到 x=0，理论命中 y=0.8/0/-0.8m（即 y0−2r）',
        '探测屏是 x=0 处有限矩形（中心 y=0、高 2.6m，覆盖 y∈[-1.3,1.3]），刻意不覆盖入口 y=2.4m，因此初始穿越不计命中；stopOnHit=true 只在半圆返回时吸收粒子',
        '选择区与分析区场盒只在 x=0 边界相切、不正体积交叠；两侧 B 同向同强，runtime 不产生隐藏叠加。带电粒子由 Boris 独立通道积分，不进 Rapier 刚体，重力对这些粒子关闭',
      ];
      return doc;
    },
  },

  rollingInertiaRace: {
    id: 'rollingInertiaRace', label: '转动惯量滚动竞速',
    build() {
      const doc = createEmptyDoc('转动惯量滚动竞速：环/盘/空心球/实心球');
      const seq = {};
      const Lb = 3.0, H = 0.8;
      const hyp = Math.hypot(Lb, H);
      const theta = Math.atan2(H, Lb);
      const nx = H / hyp, ny = Lb / hyp;
      const tx = Lb / hyp, ty = -H / hyp;
      const r = 0.11, mass = 1.0, mu = 0.55;
      const width = 1.55;
      const s0 = 0.18;
      const topX = -Lb / 2, topY = 0.85;
      const surf = (s, z, lift = 0) => [topX + s * tx + lift * nx, topY + s * ty + lift * ny, z];
      const centerAt = (s, z) => surf(s, z, r + 0.0005);

      const ground = createEntity('ground', {
        name: '接地面板',
        transform: { pos: [16, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 40, sy: 0.1, sz: 2.2 },
        physics: { body: 'fixed', friction: mu },
        source: 'preset',
      }, seq);
      const ramp = createEntity('ramp', {
        name: '共享缓坡（≈15°，四道同坡）',
        transform: { pos: [0, 0.05, 0], rot: [0, 0, 0] },
        params: { length: Lb, height: H, width },
        physics: { body: 'fixed', friction: mu },
        source: 'preset',
      }, seq);
      const stripeAt = (name, s, colorShift = 0) => createEntity('box', {
        name,
        transform: { pos: surf(s, 0, 0.012), rot: [0, 0, -theta] },
        params: { sx: 0.035, sy: 0.012, sz: width * 0.92, colorShift, noCollide: true },
        physics: { body: 'fixed', friction: 0, restitution: 0 },
        render: { material: 'signalOrange' },
        source: 'preset',
      }, seq);
      const startLine = stripeAt('共同起跑线（沿坡弧长相同）', s0, 0);
      const finishLine = stripeAt('坡底终点线', hyp - 0.018, 1);

      const commonPhysics = (shape) => ({
        body: 'dynamic', mass, friction: mu, restitution: 0.02,
        linvel: [0, 0, 0], angvel: [0, 0, 0],
        linDamping: 0, angDamping: 0, gravityScale: 1,
        inertia: {
          schema: 1, shape, mass, radius: r,
          axis: [0, 1, 0],   // 轮/柱局部对称轴；球体各向同性，不影响结果
          about: 'com',
        },
      });
      const lane = (type, name, z, shape, extraParams, material, rot) => createEntity(type, {
        name,
        transform: { pos: centerAt(s0, z), rot },
        params: { radius: r, rollingRace: true, phaseMarker: true, ...extraParams },
        physics: commonPhysics(shape),
        render: { material },
        measured: true,
        source: 'preset',
      }, seq);

      // 从快到慢应在终点自然显现：solid sphere β=2/5、disk β=1/2、hollow sphere β=2/3、hoop β=1。
      const sphere = lane('sphere', '实心球 racer β=2/5', -0.57, 'solidSphere', {}, 'chrome', [0, 0, 0]);
      const disk = lane('cylinder', '实心圆盘 racer β=1/2', -0.19, 'disk', { height: 0.105, spokes: 6 }, 'brass', [Math.PI / 2, 0, 0]);
      const hollow = lane('sphere', '空心球 racer β=2/3', 0.19, 'hollowSphere', { shellBands: true }, 'ice', [0, 0, 0]);
      const hoop = lane('cylinder', '薄圆环 racer β=1', 0.57, 'ring', {
        height: 0.052, shell: 'thinHoop', tubeRadius: 0.019, spokes: 4,
      }, 'steelDark', [Math.PI / 2, 0, 0]);
      doc.entities.push(ground, ramp, startLine, finishLine, sphere, disk, hollow, hoop);
      doc.tags = [...new Set([...(doc.tags || []), 'rigid-body', 'rolling', 'inertia', 'r10-o006'])];
      doc.meta.assumptions = [
        '验证目标：同一坡面、同一起跑线、同质量 1kg、同外半径 0.11m 的薄圆环/实心圆盘/空心球/实心球纯滚动竞速；理论 a=g·sinθ/(1+β)，β=I/(mR²)，质量与半径在理想时间比中相消',
        '理想顺序（快到慢）：实心球 β=2/5 → 实心圆盘 β=1/2 → 空心球 β=2/3 → 薄圆环 β=1；同行程时间 t∝√(1+β)，故环/球理论时间比 √(2/1.4)≈1.195，盘/球≈1.035',
        '每个 racer 的 physics.inertia 是显式 COM 惯量模型并通过 setAdditionalMassProperties 注入 Rapier；绝非所有刚体偷偷共用球惯量。轮/柱几何对称轴在 body-local +Y，初始旋转后位于世界 z 滚动轴',
        '薄圆环视觉/碰撞外壳采用与理论同外半径的薄圆柱壳碰撞包络，惯量显式为 ring(I=mR²)；这是刚体壳近似而非 torus 网格碰撞，解释器必须披露。空心球为 hollowSphere(I=2/3mR²)',
        '滚动由 Rapier 刚体接触+Coulomb 摩擦真实产生，无脚本位置/无马达；视觉辐条、赤道带和相位点只是刚体网格子节点，因此姿态满足同一积分状态。摩擦 μ=0.55 远高于 hoop 所需 β/(1+β)·tanθ≈0.134；低摩擦变式若 v/(ωR) 偏离 1 会判 fail，不伪装纯滚动',
        '零滚动阻力、零空气阻尼、固定步长 1/120s。终点线取坡面底缘投影；解释器只用真实轨迹采样测到达时间/加速度/v/(ωR)，不用理论曲线冒充测量',
      ];
      return doc;
    },
  },

  rollRace: {
    id: 'rollRace', label: '滚动竞速（球 vs 圆柱）',
    build() {
      const doc = createEmptyDoc('滚动竞速：球 vs 圆柱');
      const seq = {};
      const Lb = 3.0, H = 0.8;                         // 坡角 atan(0.8/3)≈14.9°≈15°
      const hyp = Math.hypot(Lb, H);
      const nx = H / hyp, ny = Lb / hyp;               // 坡面法向 (sinθ, cosθ)
      const tx = Lb / hyp, ty = -H / hyp;              // 坡面向下方向
      const r = 0.1, s0 = 0.15;                        // 起点距坡顶 0.15 m（坡面弧长）
      const ax = -Lb / 2 + s0 * tx, ay = 0.85 + s0 * ty;   // 坡顶 (−1.5, 0.85)（含 ramp 抬高 0.05）
      const cx = ax + r * nx, cy = ay + r * ny + 0.0005; // 质心 = 表面点 + r·n̂（0.5mm 求解余量，不再从 1cm 高处落入）
      const ground = createEntity('ground', {
        name: '地面板',
        transform: { pos: [16, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 40, sy: 0.1, sz: 2 },            // 坡底出速 ~3.3 m/s，长地面防滚出
        source: 'preset',
      }, seq);
      const ramp = createEntity('ramp', {
        name: '缓坡（≈15°）',
        transform: { pos: [0, 0.05, 0], rot: [0, 0, 0] },
        params: { length: Lb, height: H, width: 0.6 },  // 坡宽 0.6 ≥ 2.2×半径 防侧翻出坡
        physics: { body: 'fixed', friction: 0.5 },      // 与滚动物同 μ（平均合成 0.5，纯滚动充足）
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '实心球 (1kg)',
        transform: { pos: [cx, cy, -0.15], rot: [0, 0, 0] },
        params: { radius: r, rollingRace: true, phaseMarker: true },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.5, restitution: 0.05,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
          inertia: { schema: 1, shape: 'solidSphere', mass: 1, radius: r, axis: [0, 1, 0], about: 'com' },
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const cyl = createEntity('cylinder', {
        name: '实心圆柱 (1kg)',
        transform: { pos: [cx, cy, 0.15], rot: [Math.PI / 2, 0, 0] },   // 轴向放倒沿 z，沿坡滚下
        params: { radius: r, height: 0.2, spokes: 4, rollingRace: true },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.5, restitution: 0.05,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
          inertia: { schema: 1, shape: 'solidCylinder', mass: 1, radius: r, height: 0.2, axis: [0, 1, 0], about: 'com' },
        },
        render: { material: 'brass' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, ramp, ball, cyl);
      doc.tags = [...new Set([...(doc.tags || []), 'rigid-body', 'rolling', 'legacy-pair'])];
      doc.meta.assumptions = [
        '验证目标：同质量（1kg）同外半径（0.1m）的实心球与实心圆柱在同一坡面同时静止释放并纯滚动；理论 a=g·sinθ/(1+β)，球 β=2/5 → a≈1.805m/s² 先到，圆柱 β=1/2 → a≈1.685m/s²',
        '两者 physics.inertia 显式声明并经 setAdditionalMassProperties 注入 Rapier：实心球 I=2/5mR²、实心圆柱绕滚动轴 I=1/2mR²；不是把滚动物当无转动质点，也不是滑动斜面题',
        '纯滚动由 Rapier 刚体接触+Coulomb 摩擦产生，无脚本位置/马达/理论回放。坡角≈15°；圆柱静摩擦需求最大 μmin=β/(1+β)·tanθ≈0.089，μ=0.5 裕量充足',
        '零滚动阻力、零空气阻尼、固定步长 1/120s；同一起跑沿坡坐标 s=0.15m，同外半径。相位点/辐条只是同一刚体网格子节点，v=ωR 必须由真实平动/角速度采样核验',
        '坡宽 0.6m ≥ 2.2×半径，双泳道 z=±0.15m 不互撞；圆柱实心几何高 0.2m，视觉辐条不参与碰撞',
      ];
      return doc;
    },
  },

  frictionLock: {
    id: 'frictionLock', label: '摩擦自锁（临界角）',
    build() {
      const doc = createEmptyDoc('摩擦自锁：tanθ=μ 临界');
      const seq = {};
      const Lb = 1.6, H = 0.8;                         // 坡角 atan(0.8/1.6)=26.57°（tanθ=0.500）
      const th = Math.atan2(H, Lb);
      const hyp = Math.hypot(Lb, H);
      const nx = H / hyp, ny = Lb / hyp;
      const tx = Lb / hyp, ty = -H / hyp;
      const s0 = 0.55, half = 0.12;                    // 方块半高 0.12（0.24³ 块）
      const ax = -Lb / 2 + s0 * tx, ay = 0.85 + s0 * ty;   // 坡面表面点（ramp 抬高 0.05）
      const ground = createEntity('ground', {
        name: '地面板',
        transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 6, sy: 0.1, sz: 3 },
        source: 'preset',
      }, seq);
      const ramp = createEntity('ramp', {
        name: '斜坡（26.57°）',
        transform: { pos: [0, 0.05, 0], rot: [0, 0, 0] },
        params: { length: Lb, height: H, width: 0.5 },  // 默认 1.6×0.8 即 26.57°
        physics: { body: 'fixed', friction: 0.5 },      // 与块同 μ（平均合成得配对值 0.5）
        source: 'preset',
      }, seq);
      const block = createEntity('box', {
        name: '方块 (μ=0.5)',
        transform: {
          pos: [ax + half * nx, ay + half * ny, 0],     // 块心 = 表面点 + (h/2)·n̂
          rot: [0, 0, -th],                             // 贴坡面姿态（局部 y 对齐坡面法向）
        },
        params: { sx: 0.24, sy: 0.24, sz: 0.24 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.5, restitution: 0.05,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'wood' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, ramp, block);
      doc.meta.assumptions = [
        '验证目标：摩擦自锁临界条件 tanθ=μ——坡角 26.57°（tanθ=0.500）恰与 μ=0.5 相等，处于自锁临界',
        '引擎摩擦无静/动摩擦之分（单一动摩擦模型）：临界附近方块会有缓慢蠕变，属数值现象而非物理结论',
        '摩擦按两接触面平均合成：块与坡面同设 μ=0.5；检查器微调坡高跨临界（26.57°±）可观察 静止↔滑动 切换',
      ];
      return doc;
    },
  },

  blockOnBlock: {
    id: 'blockOnBlock', label: '板块模型（滑板叠块）',
    build() {
      const doc = createEmptyDoc('板块模型：地面光滑+叠面摩擦');
      const seq = {};
      const ground = createEntity('ground', {
        name: '光滑地面',
        transform: { pos: [6, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 28, sy: 0.1, sz: 3 },            // 共速 1.33 m/s 长滑行需长地面
        physics: { body: 'fixed', friction: 0, restitution: 0.1 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      // 板 μ=0、滑块 μ=0.8：叠面有效 μ=avg(0,0.8)=0.4，板-地有效 μ=avg(0,0)=0（两侧接触面各取所需）
      const board = createEntity('box', {
        name: '滑板 (2kg, v0=2)',
        transform: { pos: [0, 0.1, 0], rot: [0, 0, 0] },
        params: { sx: 1.2, sy: 0.2, sz: 0.6 },
        physics: {
          body: 'dynamic', mass: 2, friction: 0, restitution: 0,
          linvel: [2, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'wood' },
        measured: true,
        source: 'preset',
      }, seq);
      const slider = createEntity('box', {
        name: '滑块 (1kg)',
        transform: { pos: [0, 0.35, 0], rot: [0, 0, 0] },   // 叠放：板顶 0.2 + 块半高 0.15
        params: { sx: 0.3, sy: 0.3, sz: 0.3 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.8, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, board, slider);
      doc.meta.assumptions = [
        '验证目标：板块模型动量守恒（地面光滑）→ 共速 v′=m板·v0/(m板+m块)=2×2/3≈1.33 m/s',
        '叠面有效摩擦 μ=0.4（引擎取两接触面平均：板 μ=0、滑块 μ=0.8 → 板-地 μ=0 光滑）',
        '摩擦生热 Q=μ·m块·g·d相对≈0.4×9.81×0.34≈1.33 J = 初始动能 4 J − 末动能 2.67 J（能量守恒对照）',
      ];
      return doc;
    },
  },

  weightless: {
    id: 'weightless', label: '失重演示（力传感器）',
    build() {
      const doc = createEmptyDoc('失重演示：力传感器读数');
      const seq = {};
      const ground = createEntity('ground', {
        name: '地面',
        transform: { pos: [4, -0.05, 0], rot: [0, 0, 0] },
        params: { sx: 16, sy: 0.1, sz: 3 },            // 落地弹跳滚动段防滚出
        physics: { body: 'fixed', friction: 0.6, restitution: 0.2 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '抛体球',
        transform: { pos: [0, 1.5, 0], rot: [0, 0, 0] },
        params: { radius: 0.15 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0.4, restitution: 0.2,
          linvel: [1.2, 3, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      // 力传感器：绑定单个动态体（attach:[id]），实时读接触合力（支持力+摩擦）
      const sensor = createEntity('forceSensor', {
        name: '力传感器→抛体球',
        attach: [ball.id],
        transform: { pos: [0.6, 0.03, 0], rot: [0, 0, 0] },
        source: 'preset',
      }, seq);
      doc.entities.push(ground, ball, sensor);
      doc.meta.assumptions = [
        '验证目标：力传感器读接触合力——自由飞行段 ≈0 N（失重：a=g，视重为零），落地静止后 ≈mg=9.81 N',
        '球上抛初速 (1.2, 3) m/s：飞行约 0.91 s，全程失重读数 0',
        '传感器绑定单个动态体（attach 一元数组）；读数口径为支持力+摩擦的接触合力，已做线阻尼补偿（linDamping=0 时精确）',
      ];
      return doc;
    },
  },

  curvedRace: {
    id: 'curvedRace', label: '曲面滑道竞速（形状 vs 时间）',
    build() {
      const doc = createEmptyDoc('曲面滑道竞速：末速相同，耗时不同');
      const seq = {};
      const H = 1.0, drop = 0.825;
      // 左：直坡（26.6°）；右：凹曲面 curveExp=1.6（顶端陡、底端渐平）——同落差同放
      const ground = createEntity('ground', {
        name: '接引地面',
        transform: { pos: [0.2, 0, 0], rot: [0, 0, 0] },
        params: { sx: 12, sy: 0.1, sz: 6 },   // R6-037：9→12+末端挡板（球 4.4m/s 滚出旧地面坠落出画实锤）
        physics: { body: 'fixed', friction: 0.5, restitution: 0.2 },
        render: { material: 'floor' },
        source: 'preset',
      }, seq);
      // R6-037 末端缓冲挡板：滚行球撞停不坠出画（撞击本身也是演示节拍）
      const bumper = createEntity('box', {
        name: '缓冲挡板',
        transform: { pos: [6.0, 0.15, 0], rot: [0, 0, 0] },
        params: { sx: 0.2, sy: 0.3, sz: 6 },
        physics: { body: 'fixed', friction: 0.1, restitution: 0.3 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const ramp = createEntity('ramp', {
        name: '直坡',
        transform: { pos: [-2.2, 0.05, 0], rot: [0, 0, 0] },
        params: { length: 2.0, height: H, width: 0.5 },
        physics: { body: 'fixed', friction: 0, restitution: 0.05 },
        render: { material: 'marble' },
        source: 'preset',
      }, seq);
      const cr = createEntity('curvedRamp', {
        name: '凹曲面滑道',
        transform: { pos: [2.2, 0.05, 0], rot: [0, 0, 0] },
        params: { length: 2.4, height: H, width: 0.5, curveExp: 1.6 },
        physics: { body: 'fixed', friction: 0, restitution: 0.05 },
        render: { material: 'marble' },
        source: 'preset',
      }, seq);
      // 两球落差严格一致（0.825 m）：曲面球 u0=0.1153 → (1−u)^1.6=0.825
      const u0 = 1 - Math.pow(drop / H, 1 / 1.6);
      const ballA = createEntity('sphere', {
        name: '直坡球',
        transform: { pos: [-2.85, 0.05 + 0.825 + 0.1 / Math.cos(Math.atan(0.5)) + 0.005, 0], rot: [0, 0, 0] },
        params: { radius: 0.1 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      const ballB = createEntity('sphere', {
        name: '曲面球',
        transform: { pos: [2.2 - 1.2 + u0 * 2.4, 0.05 + drop + 0.105 + 0.005, 0], rot: [0, 0, 0] },
        params: { radius: 0.1 },
        physics: {
          body: 'dynamic', mass: 1, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'brass' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(ground, bumper, ramp, cr, ballA, ballB);
      doc.meta.assumptions = [
        '验证目标：两球落差相同（0.825 m），坡底末速理论同为 √(2gH)=4.03 m/s——末速与滑道形状无关',
        '耗时不同：凹曲面顶端陡（33°）先获得速度，先到坡底；直坡（26.6°）匀加速后到',
        '光滑接触（双方 friction=0，滑动无滚转）；接触式真实法向力——凹面法向力大于 mg·cosθ',
      ];
      return doc;
    },
  },

  bowlOsc: {
    id: 'bowlOsc', label: '碗中小球（曲面版单摆）',
    build() {
      const doc = createEmptyDoc('碗内曲面震荡：回复力与周期');
      const seq = {};
      const R = 0.8, D = 0.35, r = 0.08;
      const Rs = (R * R + D * D) / (2 * D);          // 1.089 m
      const phi0 = Math.asin(0.44 / Rs);
      const bowl = createEntity('bowl', {
        name: '碗形曲面',
        transform: { pos: [0, 0.02, 0], rot: [0, 0, 0] },
        params: { radius: R, depth: D },
        physics: { body: 'fixed', friction: 0, restitution: 0.05 },
        render: { material: 'marble' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '震荡球',
        transform: { pos: [(Rs - r) * Math.sin(phi0), 0.02 + Rs - (Rs - r) * Math.cos(phi0), 0], rot: [0, 0, 0] },
        params: { radius: r },
        physics: {
          body: 'dynamic', mass: 0.3, friction: 0, restitution: 0,
          linvel: [0, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(bowl, ball);
      doc.meta.assumptions = [
        '验证目标：碗面=球冠（Rs=(R²+D²)/(2D)=1.089 m），微幅周期 T=2π√((Rs−r)/g)≈2.02 s——曲面版单摆',
        '回复力=重力切向分量（光滑碗面 friction=0 滑动）；释放幅度 23.9°，周期略长于微幅公式约 1%',
        '能量往复：最低点动能最大、最高点势能最大，守恒条与曲线图可直接对照',
      ];
      return doc;
    },
  },

  particleCollisionLab: {
    id: 'particleCollisionLab', label: '带电粒子碰撞靶板（磁弯曲对照）',
    desc: 'Boris 带电粒子斜射倾斜金属靶板：连续碰撞产生真实法向冲量，反弹后在匀强磁场中继续弯曲；可对照无场直线',
    build() {
      const doc = createEmptyDoc('带电粒子碰撞靶板：镜面反射后的磁弯曲');
      doc.tags.push('电磁', '粒子碰撞', 'particleCollision', '洛伦兹力', 'POE');
      const seq = {};
      const q = 1e-4, m = 1e-4, B0 = 0.70;
      const emitter = createEntity('box', {
        name: '粒子源高压腔（碰撞实验）',
        transform: { pos: [-1.82, 0.76, 0], rot: [0, 0, 0] },
        params: { sx: 0.30, sy: 0.44, sz: 0.54 },
        physics: { body: 'fixed', mass: 0, friction: 0.3, restitution: 0.05, gravityScale: 0 },
        render: { material: 'steelDark' },
        source: 'preset',
      }, seq);
      const topJaw = createEntity('box', {
        name: '准直孔上梁（碰撞实验）',
        transform: { pos: [-1.49, 1.05, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.16, sz: 0.55 },
        physics: { body: 'fixed', mass: 0, friction: 0.3, restitution: 0.05, gravityScale: 0 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const bottomJaw = createEntity('box', {
        name: '准直孔下梁（碰撞实验）',
        transform: { pos: [-1.49, 0.49, 0], rot: [0, 0, 0] },
        params: { sx: 0.08, sy: 0.16, sz: 0.55 },
        physics: { body: 'fixed', mass: 0, friction: 0.3, restitution: 0.05, gravityScale: 0 },
        render: { material: 'titanium' },
        source: 'preset',
      }, seq);
      const fieldCenter = [0.85, 2.0, 0];
      const fieldHalf = [3.0, 2.30, 1.15];
      const magnetic = createEntity('field', {
        name: '匀强磁场 B=0.70T +z（碰撞后弯曲）',
        transform: { pos: [...fieldCenter], rot: [0, 0, 0] },
        params: { field: 'magnetic', vector: [0, 0, B0], bounds: { shape: 'box', halfExtents: [...fieldHalf], center: [...fieldCenter] }, enabled: true },
        source: 'preset',
      }, seq);
      const plate = createEntity('box', {
        name: '倾斜金属靶板（fixed，e 对照）',
        transform: { pos: [0.70, 1.15, 0], rot: [0, 0, -35 * Math.PI / 180] },
        params: { sx: 0.08, sy: 1.80, sz: 1.50 },
        physics: { body: 'fixed', mass: 0.6, friction: 0, restitution: 0.35, gravityScale: 0 },
        render: { material: 'titanium' },
        measured: false,
        source: 'preset',
      }, seq);
      const ion = createEntity('sphere', {
        name: '碰撞正离子 q/m=1',
        transform: { pos: [-1.40, 0.75, 0], rot: [0, 0, 0] },
        params: { radius: 0.05 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0.82,
          linvel: [2.0, 1.15, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass: m, radius: 0.05, restitution: 0.82, collisionMode: 'solid' },
          integrator: { schema: 1, kind: 'boris', substeps: 12 },
        },
        render: { material: 'kleinBlue' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(emitter, topJaw, bottomJaw, magnetic, plate, ion);
      doc.meta.assumptions = [
        '验证目标：q/m=1 C/kg、B=0.70T 沿 +z，匀强场盒 x∈[-2.15,3.85]m、y∈[-0.30,4.30]m、z∈[-1.15,1.15]m；正离子以 v=(2.00,1.15,0)m/s 斜射倾角 35° 金属靶板，charge.restitution=0.82 是本次粒子碰撞的恢复系数覆盖',
        '粒子不建 Rapier body；每个 Boris 数值弦段先对真实 Rapier collider（fixed/static 或 dynamic）做 shape-cast，命中后按命中时间切分电磁积分并施加无摩擦法向冲量；曲率自适应微细分把弦/弧残差压入 sweepDiscretization 的量化预算，dynamic 靶由 collision-aware lockstep 支持',
        '这是点粒子中心/小球半径扫掠 + 刚性表面 billiard 近似：不建模材料吸收、隧穿、电离、摩擦、热耗散或塑性变形；charge.radius 是碰撞扫掠半径，radius=0 才表示显式点粒子',
        '固定靶板版本靶体反冲动量由外部固定约束承担，不声称系统总动量守恒；dynamic 靶变式使用 contact-point 有效质量、平动+旋转冲量与碰撞前后接触点相对速度恢复率，审计粒子+靶线动量闭合',
        '纯磁场不做功，碰撞后的速率只应被洛伦兹力改变方向；无场对照变式必须退化为反弹后的匀速直线，解释器不得伪报磁弯曲半径',
        '碰撞 end 是测量完成型：必须先有 runtime.particleCollisions 真实事件，再保留至少 1.4s 碰撞后轨迹窗用于曲率/直线对照；不用到达静止或写死动画终点',
      ];
      return doc;
    },
  },

  rutherfordScatteringLab: {
    id: 'rutherfordScatteringLab', label: '卢瑟福散射实验（点源电荷）',
    desc: '正带电粒子以非零碰撞参数掠过一个固定均匀带电球：全空间径向库伦场只经 Boris q(E+v×B) 积分，测量远场偏转角',
    build() {
      const doc = createEmptyDoc('卢瑟福散射：带电粒子掠过固定源电荷');
      doc.gravity = 0;
      doc.tags.push('电磁', '卢瑟福散射', 'rutherfordScattering', 'pointCharge', 'POE');
      doc.meta.visualization = { ...(doc.meta.visualization || {}), fieldLines: true, equipotential: false };
      const seq = {};
      const q = 1e-4, m = 1e-4;
      const eps0 = 8.8541878128e-12;
      const alpha = 0.45;                    // kQq/m，单位 m^3/s^2；q/m=1 时等于 kQ
      const Q = alpha * 4 * Math.PI * eps0;  // ≈5.0069e-11 C
      const a = 0.12;
      const center = [0, 1.05, 0];
      const emitter = createEntity('box', {
        name: '粒子源准直腔（散射）',
        transform: { pos: [-3.42, 1.33, 0], rot: [0, 0, 0] },
        params: { sx: 0.28, sy: 0.40, sz: 0.46 },
        physics: { body: 'fixed', mass: 0, friction: 0.25, restitution: 0.05, gravityScale: 0 },
        render: { material: 'steelDark' }, source: 'preset',
      }, seq);
      const jawTop = createEntity('box', {
        name: '散射准直上梁',
        transform: { pos: [-3.18, 1.49, 0], rot: [0, 0, 0] },
        params: { sx: 0.07, sy: 0.12, sz: 0.48 },
        physics: { body: 'fixed', mass: 0, friction: 0.25, restitution: 0.05, gravityScale: 0 },
        render: { material: 'titanium' }, source: 'preset',
      }, seq);
      const jawBottom = createEntity('box', {
        name: '散射准直下梁',
        transform: { pos: [-3.18, 1.17, 0], rot: [0, 0, 0] },
        params: { sx: 0.07, sy: 0.12, sz: 0.48 },
        physics: { body: 'fixed', mass: 0, friction: 0.25, restitution: 0.05, gravityScale: 0 },
        render: { material: 'titanium' }, source: 'preset',
      }, seq);
      const nucleus = createEntity('sphere', {
        name: '固定均匀带电球源 Q',
        transform: { pos: [...center], rot: [0, 0, 0] },
        params: { radius: a },
        physics: { body: 'fixed', mass: 0, friction: 0, restitution: 0.2, gravityScale: 0 },
        render: { material: 'signalOrange' }, measured: false, source: 'preset',
      }, seq);
      const field = createEntity('field', {
        name: '点源电荷径向电场（全空间）',
        transform: { pos: [...center], rot: [0, 0, 0] },
        params: {
          field: 'electric', vector: [0, 0, 0],
          bounds: { shape: 'allSpace', center: [...center] }, enabled: true,
          profile: {
            schema: 1, kind: 'pointCharge', charge: Q, radius: a,
            permittivity: eps0, center: [...center], sourceEntityId: nucleus.id, boundary: 'unbounded',
          },
        },
        source: 'preset',
      }, seq);
      const alphaParticle = createEntity('sphere', {
        name: '入射正粒子 b=0.28m',
        transform: { pos: [-3.05, 1.33, 0], rot: [0, 0, 0] },
        params: { radius: 0.025 },
        physics: {
          body: 'dynamic', mass: m, friction: 0, restitution: 0.2,
          linvel: [2.0, 0, 0], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 0,
          charge: { schema: 1, q, mass: m, radius: 0.025, restitution: 0.2, collisionMode: 'solid' },
          integrator: { schema: 1, kind: 'boris', substeps: 240 },
        },
        render: { material: 'kleinBlue' }, measured: true, source: 'preset',
      }, seq);
      doc.entities.push(emitter, jawTop, jawBottom, nucleus, field, alphaParticle);
      doc.meta.assumptions = [
        `验证目标：固定均匀带电球 Q=${Q.toExponential(4)}C、a=${a.toFixed(3)}m、ɛ=${eps0.toExponential(4)}F/m，中心 (0,1.05,0)；正粒子 q/m=1C/kg 以 v∞=2.00m/s 沿 +x 入射，碰撞参数 b=0.280m，理论 tan(θ/2)=kQq/(m v∞²b) 得 θ≈42.39°`,
        'pointCharge 是唯一场源：球外 E=kQ rvec/r³、球内 E=kQ rvec/a³，r=a 连续；boundary=unbounded 表示全空间采样，不存在矩形场盒截断或盒外零场伪边界',
        'sourceEntityId 链接真实 fixed sphere mesh/collider；删除/移动/改半径会让 runtime 诊断并 fail-closed 禁用场贡献，不能让漂浮场源与实体源分叉',
        '带电粒子不建 Rapier dynamic body；轨迹只由 Boris q(E+v×B) 在真实位置逐子步采样积分。散射角/能量/角动量测量只读轨迹，理论双曲线不回写位置',
        'finite-radius 模型消除 r=0 点奇异；本预置理论最近距离约 0.395m，大于核半径+粒子半径，正常轨迹不撞核。撞核或核内穿越不是无碰撞 Rutherford 散射，解释必须显式 fail',
      ];
      return doc;
    },
  },

  waveRoad: {
    id: 'waveRoad', label: '波浪路面（不规则地形）',
    build() {
      const doc = createEmptyDoc('波浪路面：波峰跳跃与法向力');
      const seq = {};
      const road = createEntity('waveFloor', {
        name: '波浪路面',
        transform: { pos: [0, 0, 0], rot: [0, 0, 0] },
        params: { sx: 6, sz: 1.2, waveLen: 0.8, waveAmp: 0.05 },
        physics: { body: 'fixed', friction: 0.1, restitution: 0.1 },
        render: { material: 'marble' },
        source: 'preset',
      }, seq);
      const ball = createEntity('sphere', {
        name: '滚球',
        transform: { pos: [-2.4, 0.05 * 1.35 + 0.12 + 0.05, 0], rot: [0, 0, 0] },
        params: { radius: 0.12 },
        physics: {
          body: 'dynamic', mass: 0.8, friction: 0.05, restitution: 0.05,
          linvel: [2.4, 0, 0], angvel: [0, 0, 0],
          linDamping: 0, angDamping: 0.02, gravityScale: 1,
        },
        render: { material: 'chrome' },
        measured: true,
        source: 'preset',
      }, seq);
      doc.entities.push(road, ball);
      doc.meta.assumptions = [
        '验证目标：双频叠加不规则路面（横向 0.7 倍频调制），波峰曲率半径 ρ=1/(A·k²)≈0.32 m',
        '临界脱离速度 √(gρ)≈1.78 m/s < 球速 2.4 m/s → 波峰周期性跳离（颠簸），落回后继续',
        '法向力随坡度连续变化：波谷压紧（N>mg·cosθ）、波峰趋离（N<mg·cosθ）——轨迹速度渐变色可见快慢',
      ];
      return doc;
    },
  },
};

export function getPreset(id) {
  const p = PRESETS[id];
  if (!p) throw new Error(`未知预置: ${id}`);
  return p.build();
}

// PL-43 预置相机位：教学动线的主视角（pos=相机位，target=注视点）。
// 只收主推教学预置；未列出的预置走 focusScene 自动取景（全实体包围盒平滑飞行）。
export const PRESET_CAMERA = {
  incline: { pos: [2.6, 2.1, 6.0], target: [1.5, 0.45, 0] },
  momentum: { pos: [2.1, 1.65, 4.85], target: [0.55, 0.4, 0] },
  momentum2d: { pos: [2.4, 2.0, 3.4], target: [0.2, 0.4, 0] },
  projectile: { pos: [4.6, 2.6, 10.2], target: [4.3, 1.1, 0] },   // R6-037：覆盖弹道+落点（落点 x≈8.8 实测）
  pendulum: { pos: [1.6, 1.8, 3.2], target: [0, 1.0, 0] },
  atwood: null,   // R6-037：改走 focusScene+运动包络（终点出画实锤；authored 位不含行程端）
  newtonCradle: { pos: [0.52, 1.46, 2.05], target: [0, 1.38, 0] },
  ballChain: { pos: [2.2, 2.2, 8.6], target: [1.8, 0.4, 0] },   // 覆盖入射起跑(-1.5)至链球5冲出滚行全径(+5.3)
  collLab: { pos: [2.2, 2.0, 6.2], target: [1.3, 0.4, 0] },
  classic: { pos: [2.0, 2.4, 8.8], target: [1.4, 0.85, 0] },
  threeBody: { pos: [0, 10, 18], target: [0, 0, 0] },
  binaryStar: { pos: [0, 8, 14], target: [0, 0, 0] },
  curvedRace: { pos: [1.4, 2.8, 11.0], target: [1.2, 0.7, 0] },   // R6-037：覆盖滑道+滚行全径（末速 4.4m/s 滚出旧镜头实锤）
  bowlOsc: { pos: [1.3, 1.3, 2.8], target: [0, 0.25, 0] },
  rangeAngles: { pos: [3.2, 2.2, 10.5], target: [3.2, 0.9, 0] },   // R6-037：覆盖三角度落点+滚动（落地后滚出镜头实锤）
  waveRoad: { pos: [0, 2.6, 5.4], target: [0, 0.12, 0] },
  magneticMirrorLab: { pos: [2.65, 2.35, 5.15], target: [0, 1.0, 0] },
  helicalMotionLab: { pos: [1.45, 2.55, 7.4], target: [1.35, 1.0, 0] },
  particleCollisionLab: { pos: [0.55, 2.25, 5.4], target: [0.25, 1.08, 0] },
  rutherfordScatteringLab: { pos: [0.0, 2.25, 7.2], target: [0.05, 1.35, 0] },
  exbDriftLab: { pos: [3.20, 2.45, 5.90], target: [0.65, 1.0, 0] },   // 斜向俯视：x 漂移仍横向可读，z 向三车道错开不再被纯正视投影吞掉
  capacitorDeflectionLab: { pos: [1.05, 2.25, 6.6], target: [1.05, 1.02, 0] },
  velocitySelector: { pos: [0.75, 2.25, 7.2], target: [0.75, 1.0, 0] },
  massSpectrometer: { pos: [0.15, 2.1, 6.3], target: [0, 0.9, 0] },
  cyclotron: { pos: [0, 1.05, 5.25], target: [0, 1.0, 0] },
  torsionPendulum: { pos: [1.65, 1.28, 2.10], target: [0, 0.68, 0] },
  flywheelBrake: { pos: [1.72, 1.34, 2.16], target: [0, 0.69, 0] },
  compoundPendulumLab: { pos: [0, 1.75, 4.8], target: [0, 1.42, 0] },
  leverTorqueLab: { pos: [0, 1.95, 5.15], target: [0, 1.32, 0] },
  rollingInertiaRace: { pos: [0.3, 2.35, 5.2], target: [0.15, 0.55, 0] },  // 四道/起终点/整坡一屏可读
  turntableDrop: { pos: [2.35, 2.25, 3.55], target: [0, 0.45, 0] },   // 俯视带侧角：落点/挡边/盘面旋转同屏可读
  gyroscopePrecession: { pos: [1.55, 2.05, 3.65], target: [0.22, 1.12, 0] },
};

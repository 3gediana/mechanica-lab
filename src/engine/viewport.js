// viewport.js — 中央 3D 视口：相机/灯光/网格/选择/gizmo/聚焦
// 编辑态职责：点选实体、gizmo 平移旋转、吸附、聚焦；运行态只读观察。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createEnvironment, setMaterialQuality } from '../materials.js';
import { interpolateDirectorPose, evalCubicEase } from './director.js';
import { rotationArrowDisplayLength } from './rotation-viz.js';

// U-FLY 漫游键位（e.code 布局无关；Shift 任侧=加速）
const FLY_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight']);

const ACCENT = 0x2563eb;

function _fmtEquipotentialVoltage(x) {
  if (!Number.isFinite(x)) return '缺失';
  const ax = Math.abs(x);
  if (ax > 0 && (ax < 1e-3 || ax >= 1e5)) return x.toExponential(2) + 'V';
  return (+x.toFixed(4)).toString() + 'V';
}

// 叠加层箭头/法线的模块级 scratch（PL-54）：每帧 × 每箭头的 new THREE.Vector3 是
// 稳定 GC 来源；setDirection/normalize 只读传入值，不持有引用，复用安全。
const _sv3 = new THREE.Vector3();
const _rotColorL = new THREE.Color(0x6d28d9);
const _rotColorT = new THREE.Color(0xb45309);
const _sv3b = new THREE.Vector3();
const _zoomN = new THREE.Vector3();   // 平滑缩放光标拉引 scratch
const _zoomV = new THREE.Vector3();
const _ddDelta = new THREE.Vector3(); // 自由搭建直拖位移 scratch
const _ddPos = new THREE.Vector3();
// O-005 接触阴影贴片 scratch：每帧支撑求解不得制造稳定 GC
const _csP = new THREE.Vector3();
const _csSupportP = new THREE.Vector3();
const _csN = new THREE.Vector3();
const _csAlign = new THREE.Quaternion();
const _csYawQ = new THREE.Quaternion();
const _csZ = new THREE.Vector3(0, 0, 1);

export class Viewport {
  // cb: {onSelect(id|null), onGizmoCommit(), onEnvReady()}
  constructor(container, cb) {
    this.container = container;
    this.cb = cb;
    this.raycaster = new THREE.Raycaster();
    this._downPos = null;
    this._highlight = null;
    this.gizmoMode = 'translate';
    this.snap = false;
    this.arrowsOn = false;
    this._arrows = [];
    this._arrowSmooth = [];   // FX-517：速度箭头平滑态（方向/长度/速度）
    this._normViz = [];
    this.trailsVisible = false;
    this._trailLines = [];
    this._exbDriftViz = [];   // E×B 引导中心虚线/箭头/标记池（只读测量结果）
    this._fieldInstr = null;   // 电场线/等势带仪表池（纯只读几何，不写动力学）
    this._fieldInstrLast = null;
    this.strobeOn = false;
    this._strobeGroup = null;
    this._strobeMats = null;
    this._baseTrailLines = [];
    this._baseTrailMat = null;
    this._impacts = [];          // 碰撞时刻标记环（1.5s 淡出）
    this._impactPool = [];       // 环对象池（PL-21：几何共享 + mesh 复用，防碰撞风暴 GC）
    this._impactGeo = null;
    this.boxSelectMode = false;
    this._boxSel = null;         // {x0,y0,x1,y1} 屏幕坐标
    this._highlights = [];       // 多选高亮 BoxHelper 池
    this.highlightIds = [];
    this._bindLookup = null;
    this.forcesOn = false;
    this.decompose = false;      // 受力分解模式（N/f 分列替代接触合力）
    this._forceArrows = [];      // 受力箭头池：3/实体 = 接触合力(绿)+重力(红)+加速度(青)
    this.tensionsOn = false;     // 绳张力箭头随受力开关
    this._tensionArrows = [];    // 张力箭池：2/绳 = 两端琥珀箭（颜色独立，不与摩擦冲突）
    this.springsOn = false;      // 弹簧胡克力箭头随受力开关
    this._springArrows = [];     // 弹力箭池：2/弹簧 = 两端品红箭（第九章「弹力」独立分列）
    this.rotationVizOn = false;  // R10/O-006 转动 L/τ 箭头独立开关（不与速度矢量混叠）
    this._rotVecArrows = [];
    this._rotVecLines = [];
    this._jointVizLines = [];    // 约束关系可视化：选中实体的 joint 连线（虚线到 target）
    this._orthoCam = null;
    this.projection = 'persp';
    this._rubber = document.getElementById('rubber');
    this._directDrag = null;      // 自由搭建直拖会话（左键按住实体=平移实体；Alt/中键/空白=相机）
    // O-005 接触阴影贴片池：不是 SSAO 伪装；契约上明确为 shape/height-aware contact decals
    this._contactShadowPool = [];
    this._contactShadowItems = [];
    this._contactShadowItemCursor = 0;
    this._contactShadowActive = 0;
    this._contactShadowUser = null;   // null=随 qTier 自动；true/false=测试与诊断显式开关
    this._contactShadowTextures = new Map();
  }

  // PL-42：平滑缩放收敛（workbench tick 每帧调用；外部改相机位置安全——OrbitControls
  // 每次 update 从 camera.position 重算 offset）
  tickZoom() {
    // FX-534：缩放终点缓出——距目标越近收得越慢(0.12+0.25·近距比),回弹感替代机械匀速
    if (this._zoomTarget == null) return;
    const cam = this.camera, t = this.controls.target;
    const cur = cam.position.distanceTo(t);
    // FX-534：自适应缓出——距目标越近收得越慢（0.12 基速 + 0.25·近距比），回弹感替代匀速
    const near = Math.min(1, Math.abs(this._zoomTarget - cur) / Math.max(this._zoomTarget, 1e-6));
    const next = cur + (this._zoomTarget - cur) * (0.12 + 0.25 * near);
    const k = (Math.abs(this._zoomTarget - next) < 0.004 * this._zoomTarget) ? this._zoomTarget / cur : next / cur;
    if (Number.isFinite(k) && k > 0) {
      cam.position.sub(t).multiplyScalar(k).add(t);
      this.markDirty();
    }
    if (Math.abs(this._zoomTarget - cam.position.distanceTo(t)) < 0.004 * this._zoomTarget) this._zoomTarget = null;
  }

  // ============ PL-44 选中/hover 三态视觉语言 ============
  // hover=淡灰盒 0.28 / 主选中=琥珀 0.9 / 多选其余=灰 0.45。hover 不抢占选中，仅在编辑态。
  updateHover(clientX, clientY) {
    if (this.boxSelectMode || !this._bindLookup) { this.clearHover(); return; }
    const hit = this.pickDynamic(clientX, clientY);
    const id = hit ? hit.id : null;
    const sel = new Set(this.highlightIds || []);
    if (id && sel.has(id)) { this.clearHover(); return; }   // 已选中体不重复画 hover 态
    if (this._hoverId === id) return;
    this._hoverId = id;
    this.renderer.domElement.style.cursor = id ? 'pointer' : '';   // 可抓取暗示：悬停实体=手型
    if (!this._hoverHelper) {
      this._hoverHelper = new THREE.BoxHelper(this.scene, 0x9aa0a6);
      // 虚线淡灰=临时 hover 反馈；选中态保持实线高亮+gizmo。U-04 的用户困惑核心
      // 是两种框视觉上太像，而不是 hover 允许写 selection（selection 仍只由 pointerdown/click 写）。
      const dashed = new THREE.LineDashedMaterial({ color: 0x9aa0a6, transparent: true, opacity: 0.34, dashSize: 0.055, gapSize: 0.04 });
      this._hoverHelper.material.dispose();
      this._hoverHelper.material = dashed;
      this._hoverHelper.visible = false;
      this.scene.add(this._hoverHelper);
    }
    if (id) {
      const bind = this._bindLookup(id);
      if (bind && bind.mesh) {
        this._hoverHelper.setFromObject(bind.mesh);
        this._hoverHelper.computeLineDistances();   // BoxHelper 更新顶点后需重算虚线相位
        this._hoverHelper.visible = true;
      } else this._hoverHelper.visible = false;
    } else {
      this._hoverHelper.visible = false;
    }
    this.markDirty();
  }

  clearHover() {
    if (this._hoverId != null) {
      this._hoverId = null;
      if (this._hoverHelper) this._hoverHelper.visible = false;
      this.markDirty();
    }
  }

  hoverState() { return { id: this._hoverId || null }; }

  // ============ 选中对象定位：相机 target/距离平滑移向实体（第六章「选中对象定位」） ============
  // 场景全景取景（UI-49）：建场/载入后把相机平滑移到全部实体的包围盒
  setGridVisible(on) {
    this._gridOn = on;
    if (this._grid) this._grid.visible = on;
    if (this._gridMajor) this._gridMajor.visible = on;
    if (this._axes) this._axes.forEach((a) => { a.visible = on; });
    this.markDirty();
  }

  // 雾和裁剪面按实际镜距更新，覆盖拖动、导演切镜、编辑态和子弹时间。
  setBptDepth(ease) {
    if (this._depthEase !== ease) { this._depthEase = ease; this.markDirty(); }
  }

  _syncDepthRange() {
    const d = this.camera.position.distanceTo(this.controls.target);
    const scale = Math.max(1, d / 16);
    if (this.scene.fog) {
      this.scene.fog.near = (26 - 10 * (this._depthEase || 0)) * scale;
      this.scene.fog.far = 68 * scale;
    }
    const far = Math.max(200, 100 * Math.ceil(d * 3 / 100));
    if (far !== this.camera.far) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  focusScene(extraBox) {
    const box = new THREE.Box3();
    let any = false;
    // R6-037 超大地面不主导取景：抛体/伽利略类场景 30m 地面会把相机拉到 40m 外，
    // 主角球缩成芝麻（视觉闸门 C 探针实锤亮像素≈0）。地面只并入动作区 ±2.5m 切片
    const grounds = [];
    for (const m of this.scene.children) {
      if (!m.userData || !m.userData.entityId || !m.visible) continue;
      const eid = m.userData.entityId;
      const isGround = this._groundIds && this._groundIds.has(eid);
      if (isGround) { grounds.push(m); continue; }
      box.expandByObject(m);
      any = true;
    }
    if (any && grounds.length) {
      for (const g of grounds) {
        const gb = new THREE.Box3().setFromObject(g);
        const sl = new THREE.Box3(
          new THREE.Vector3(Math.max(gb.min.x, box.min.x - 2.5), gb.min.y, Math.max(gb.min.z, box.min.z - 2.5)),
          new THREE.Vector3(Math.min(gb.max.x, box.max.x + 2.5), gb.max.y, Math.min(gb.max.z, box.max.z + 2.5)),
        );
        if (sl.max.x > sl.min.x && sl.max.z > sl.min.z) box.union(sl);
      }
    }
    // R6-037 运动包络：调用方可传额外包围盒并入（阿特伍德绳行程端这类「终点在初始
    // 包围盒之外」的场景——按初始包围盒取景，球到终点即出画，用户实锤类）
    if (extraBox) { box.union(extraBox); any = true; }
    if (!any) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = Math.max(box.getSize(new THREE.Vector3()).length(), 1);
    const curDir = this.camera.position.clone().sub(center);
    const elevate = curDir.y < 0.18 * (curDir.length() || 1);
    const aspect = (this.container.clientWidth || 960) / Math.max(240, this.container.clientHeight || 600);
    const aspectScale = aspect < 1.58 ? Math.min(1.36, 1.58 / Math.max(0.85, aspect)) : 1;
    this._poseAnim = null;
    this._breathe = null;
    const dist = Math.max(size * 1.6, 2.2) * aspectScale;
    this.controls.maxDistance = Math.max(100, dist * 1.25);
    this._focusAnim = { target: center, dist, elevate };
  }

  // R8 导演镜头修：focusScene 只沿“当前相机方向”缩放/居中，从不重置方位角——
  // 默认静止总览因此继承了构造器/上一状态的斜 3/4 方位角，宽跨二维装置链
  // （斜坡→环轨→碰撞→弹簧→滑块木板这类主要在 XY 平面展开的场景）被这个
  // 斜角压成一团纵深，PROMPT 明确要求的"近正侧视角"从未生效。
  // 在 focusScene 之前调用：保持当前距离与左右半球，只把方位角/俯角扳回
  // 近正侧（azimuth 很小、elevation 较低），之后 focusScene 的"保留方向、
  // 只调距离"逻辑就会在这个方位角上定住，而不是停在初始斜角上。
  snapNearSideAzimuth(elevation = 0.20, azimuth = 0.035) {
    const t = this.controls.target;
    const dir = this.camera.position.clone().sub(t);
    const dist = Math.max(dir.length(), 1);
    const hemi = dir.x < 0 ? -1 : 1;   // 保留当前左右半球，不做 180° 突跳反转
    const az = hemi * Math.abs(azimuth);
    const cE = Math.cos(elevation);
    this.camera.position.set(
      t.x + dist * cE * Math.sin(az),
      t.y + dist * Math.sin(elevation),
      t.z + dist * cE * Math.cos(az),
    );
  }

  focusOn(mesh) {
    if (!mesh) return;   // 无选中时聚焦是安全空操作（与 focus() 同守卫）
    const box = new THREE.Box3().setFromObject(mesh);
    const size = box.isEmpty() ? 0.6
      : Math.max(box.getSize(new THREE.Vector3()).x, box.getSize(new THREE.Vector3()).y, box.getSize(new THREE.Vector3()).z, 0.4);
    this._poseAnim = null;
    this._breathe = null;
    this._focusAnim = { target: mesh.position.clone(), dist: Math.max(size * 3, 1.2) };
  }

  tickFocus() {
    if (!this._focusAnim) return;
    const a = this._focusAnim;
    const t = this.controls.target;
    t.lerp(a.target, 0.18);
    const dir = this.camera.position.clone().sub(t);
    const curLen = dir.length() || 1;
    if (a.elevate && dir.y < 0.34 * curLen) {
      dir.y += (0.38 * curLen - dir.y) * 0.24;
    }
    const newLen = curLen + (a.dist - curLen) * 0.18;
    this.camera.position.copy(t).add(dir.setLength(newLen));
    const elevDone = !a.elevate || dir.y >= 0.30 * newLen;
    if (elevDone && t.distanceTo(a.target) < 0.02 && Math.abs(newLen - a.dist) < 0.05) this._focusAnim = null;
    this.controls.update();
  }

  // R7-B1 立即收敛取景动画：自检的相机判定必须是确定性的（半途相机=假阳/假阴），
  // 迭代 tickFocus 到收敛，带硬上限兜底直接落位。
  settleFocus() {
    let n = 0;
    while (this._focusAnim && n++ < 400) this.tickFocus();
    if (this._focusAnim) {
      const a = this._focusAnim;
      this.controls.target.copy(a.target);
      const dir = this.camera.position.clone().sub(a.target);
      if (a.elevate && dir.y < 0.34 * (dir.length() || 1)) dir.y = 0.38 * (dir.length() || 1);
      dir.setLength(a.dist);
      this.camera.position.copy(a.target).add(dir);
      this._focusAnim = null;
      this.controls.update();
    }
  }

  // 无动画直接落位到指定观察点/距离（视觉修复 tightframe 用：绕过 focusScene 的
  // 全场景并入——超大静态道具正是「主体小成芝麻」的病因，只框动态主体）
  snapTo(target, dist) {
    this._focusAnim = { target: target.clone(), dist };
    this.settleFocus();
  }

  // ============ 观察点飞行（相机和观察点分类）：平滑移到保存的相机位姿 ============
  flyToPose(pos, target) {
    this._focusAnim = null;
    this._breathe = null;
    this._poseAnim = { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) };
  }

  // 场景切换用硬切：文档已在同一帧替换，不能从旧场景的无关相机位姿“穿过”新实验台。
  snapToPose(pos, target) {
    this._focusAnim = null;
    this._breathe = null;
    this._poseAnim = null;
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    this.controls.update();
  }

  directorCut(poseCfg, durationMs = 760) {
    if (this._userCamOverride || !poseCfg || !Array.isArray(poseCfg.pos) || !Array.isArray(poseCfg.target)) return;
    this._focusAnim = null;
    this._breathe = null;
    const sp = [this.camera.position.x, this.camera.position.y, this.camera.position.z];
    const st = [this.controls.target.x, this.controls.target.y, this.controls.target.z];
    const jump = Math.hypot(poseCfg.pos[0] - sp[0], poseCfg.pos[1] - sp[1], poseCfg.pos[2] - sp[2]);
    const minDur = durationMs ? 220 : 680;
    const dur = Math.max(minDur, Math.min(2200, durationMs || Math.round(780 + jump * 150)));
    this._poseAnim = {
      kind: 'director',
      startPos: sp,
      startTarget: st,
      endPos: [...poseCfg.pos],
      endTarget: [...poseCfg.target],
      startMs: performance.now(),
      durationMs: dur,
      arcRad: poseCfg.arcSweep != null ? poseCfg.arcSweep : 0.03,
      breatheDeg: 0,
      breathePush: 0,
    };
    this.markDirty();
  }

  stopDirectorAnim() {
    if (this._poseAnim && this._poseAnim.kind === 'director') this._poseAnim = null;
    this._breathe = null;
  }

  tickPose() {
    if (this._poseAnim) {
      const a = this._poseAnim;
      if (a.kind === 'director') {
        const u = Math.min(1, (performance.now() - a.startMs) / Math.max(120, a.durationMs));
        const res = interpolateDirectorPose(a.startPos, a.startTarget, a.endPos, a.endTarget, u, a.arcRad);
        this.controls.target.set(res.target[0], res.target[1], res.target[2]);
        this.camera.position.set(res.pos[0], res.pos[1], res.pos[2]);
        this.controls.update();
        if (u >= 1) {
          this._poseAnim = null;
          if ((Math.abs(a.breatheDeg) > 0.2 || Math.abs(a.breathePush) > 0.005) && !this._userCamOverride) {
            this._breathe = {
              centerPos: [...a.endPos],
              target: [...a.endTarget],
              startMs: performance.now(),
              durationMs: 2600,
              breatheDeg: a.breatheDeg,
              breathePush: a.breathePush,
            };
          }
        }
        return;
      }
      this.controls.target.lerp(a.target, 0.16);
      this.camera.position.lerp(a.pos, 0.16);
      if (this.camera.position.distanceTo(a.pos) < 0.02 && this.controls.target.distanceTo(a.target) < 0.02) {
        this.camera.position.copy(a.pos);
        this.controls.target.copy(a.target);
        this._poseAnim = null;
      }
      this.controls.update();
      return;
    }
    if (this._breathe && !this.holdBreathe && !this._focusAnim && !this._userCamOverride) {
      const b = this._breathe;
      const u = Math.min(1, (performance.now() - b.startMs) / b.durationMs);
      const e = evalCubicEase(u);
      const ang = (b.breatheDeg * Math.PI / 180) * Math.sin(e * Math.PI * 0.5);
      const push = 1 - b.breathePush * e;
      const rx = b.centerPos[0] - b.target[0];
      const ry = b.centerPos[1] - b.target[1];
      const rz = b.centerPos[2] - b.target[2];
      const c = Math.cos(ang), s = Math.sin(ang);
      this.controls.target.set(b.target[0], b.target[1], b.target[2]);
      this.camera.position.set(
        b.target[0] + (rx * c + rz * s) * push,
        Math.max(0.22, b.target[1] + ry * push),
        b.target[2] + (-rx * s + rz * c) * push,
      );
      this.controls.update();
      if (u >= 1) this._breathe = null;
    }
  }

  clearUserCamOverride() { this._userCamOverride = false; }
  isUserCamOverridden() { return !!this._userCamOverride; }

  // O-002 统一接管语义（A-07）：用户的任何相机操作（拖拽/滚轮/漫游/视角按钮/双击聚焦）
  // 都算接管——登记同一 override 标记并中断导演/取景/缩放动画，之后由「恢复导演」入口归还。
  // 程序化取景（focusScene/flyPresetCamera/导演 directorCut）不调此函数，不污染接管态。
  markUserCamOverride() {
    this._userCamOverride = true;
    this._focusAnim = null;
    this._poseAnim = null;
    this._breathe = null;
    this._zoomTarget = null;
  }

  // 导演运镜推拉/局部特写：保持用户当前方位角侧（避免 180° 突兀反转），以舒适俯仰角平滑推进
  directFrame(targetArr, dist = 2.4) {
    if (this._userCamOverride || !Array.isArray(targetArr)) return;
    const t = new THREE.Vector3(...targetArr);
    const offset = this.camera.position.clone().sub(this.controls.target);
    let hDir = new THREE.Vector3(offset.x, 0, offset.z);
    if (hDir.lengthSq() < 1e-4) hDir.set(0.35, 0, 1);
    hDir.normalize();
    const d = Math.max(0.95, Math.min(28, dist));
    const elevAngle = 0.34;
    const pos = t.clone()
      .addScaledVector(hDir, d * Math.cos(elevAngle))
      .add(new THREE.Vector3(0, d * Math.sin(elevAngle), 0));
    if (pos.y < 0.25) pos.y = 0.25;
    this._focusAnim = null;
    this._breathe = null;
    this.directorCut({
      pos: [pos.x, pos.y, pos.z],
      target: [t.x, t.y, t.z],
      arcSweep: 0.03,
      breatheDeg: 0,
      breathePush: 0,
    }, 680);
  }

  // 导演平滑跟随（低通临界阻尼跟随，消除周期运动折返时的镜头抽搐）
  followStep(targetPosArr, alpha = 0.06, velArr = null) {
    if (this._userCamOverride || this._focusAnim || !Array.isArray(targetPosArr)) return;
    if (this._poseAnim && this._poseAnim.kind !== 'director') return;
    this._breathe = null;
    let tx = targetPosArr[0], ty = targetPosArr[1], tz = targetPosArr[2];
    if (!this._leadSmooth) this._leadSmooth = [0, 0, 0];
    let lx = 0, ly = 0, lz = 0;
    if (Array.isArray(velArr)) {
      const spd = Math.hypot(velArr[0] || 0, velArr[1] || 0, velArr[2] || 0);
      if (spd > 0.35) {
        const lead = Math.min(0.24, spd * 0.06);
        lx = (velArr[0] / spd) * lead;
        ly = (velArr[1] / spd) * lead * 0.3;
        lz = (velArr[2] / spd) * lead;
      }
    }
    this._leadSmooth[0] += (lx - this._leadSmooth[0]) * 0.08;
    this._leadSmooth[1] += (ly - this._leadSmooth[1]) * 0.08;
    this._leadSmooth[2] += (lz - this._leadSmooth[2]) * 0.08;
    tx += this._leadSmooth[0];
    ty = Math.max(0.2, ty + this._leadSmooth[1]);
    tz += this._leadSmooth[2];
    const desired = new THREE.Vector3(tx, ty, tz);
    if (this._poseAnim && this._poseAnim.kind === 'director') {
      const et = this._poseAnim.endTarget;
      const dx = (desired.x - et[0]) * 0.14;
      const dy = (desired.y - et[1]) * 0.14;
      const dz = (desired.z - et[2]) * 0.14;
      if (dx * dx + dy * dy + dz * dz >= 1e-8) {
        et[0] += dx;
        et[1] += dy;
        et[2] += dz;
        this._poseAnim.endPos[0] += dx;
        this._poseAnim.endPos[1] += dy;
        this._poseAnim.endPos[2] += dz;
        this.markDirty();
      }
      return;
    }
    const curT = this.controls.target;
    const dist = desired.distanceTo(curT);
    const k = Math.min(0.16, Math.max(alpha, dist > 0.65 ? 0.11 : alpha));
    const step = desired.clone().sub(curT).multiplyScalar(k);
    if (step.lengthSq() < 1e-8) return;
    this.controls.target.add(step);
    this.camera.position.add(step);
    this.controls.update();
    this.markDirty();
  }

  // ============ 碰撞时刻标记（关键时刻可视化） ============
  // PL-21 池化：牛顿摆/碰撞链每步碰撞，原先每环 new RingGeometry+材质、1.5s 后 dispose——
  // GPU 缓冲反复建删 + GC。改共享几何 + mesh/材质对象池，只在池空时建新实例。
  spawnImpact(pos) {
    let ring = this._impactPool.pop();
    if (!ring) {
      if (!this._impactGeo) {
        this._impactGeo = new THREE.RingGeometry(0.06, 0.1, 40);
      }
      ring = new THREE.Mesh(
        this._impactGeo,
        new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
      );
    }
    ring.position.set(pos[0], pos[1] + 0.01, pos[2]);
    ring.rotation.x = -Math.PI / 2;
    ring.userData.spawnT = performance.now();
    this.scene.add(ring);
    this._impacts.push(ring);
    this.markDirty();
  }

  tickImpacts(now) {
    for (let i = this._impacts.length - 1; i >= 0; i--) {
      const m = this._impacts[i];
      const age = (now - m.userData.spawnT) / 1000;
      if (age > 1.5) {
        this.scene.remove(m);
        this._impactPool.push(m);      // 几何共享不 dispose；材质随 mesh 回池复用
        this._impacts.splice(i, 1);
        continue;
      }
      m.material.opacity = 0.95 * (1 - age / 1.5);
      const s = 1 + age * 3.5;
      m.scale.set(s, s, s);
    }
  }

  impactCount() { return this._impacts.length; }

  // ============ ghost preview（目录 hover：视口中央半透明预览） ============
  setGhostFactory(fn) { this._ghostFactory = fn; }

  // ghost 跟随鼠标：地面投射 + 吸附档位联动（endpoint/surface/center 吸附 + 琥珀标记）
  setGhostFollow(on) {
    this._ghostFollow = on;
    if (on && this._ghost && this._lastPointer) this._updateGhostFollow(this._lastPointer[0], this._lastPointer[1]);   // FZ-3
    if (!on && this._snapMarker) this._snapMarker.visible = false;
  }

  // FZ-2：放置预览旋转（[ ] 键，Shift=90°）；放置时角度写进 transform.rot
  ghostRotate(deg) {
    if (!this._ghost) return;
    this._ghostRotY = ((this._ghostRotY || 0) + deg * Math.PI / 180) % (Math.PI * 2);
    this._ghost.rotation.y = this._ghostRotY;
    this.markDirty();
  }

  setGhostSnapMode(mode) {
    this._ghostSnapMode = mode;
    if (!this._snapMarker) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.055, 0.085, 24),
        new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      this._snapMarker = m;
    }
  }

  _ghostHalfHeight() {
    if (!this._ghost) return 0.1;
    const box = new THREE.Box3().setFromObject(this._ghost);
    return box.isEmpty() ? 0.1 : Math.max(box.getSize(new THREE.Vector3()).y / 2, 0.02);
  }

  // 在场景实体中找吸附目标（端点=包围盒角点 / 表面=顶面 / 中心=xz 中心）
  _snapCandidate(px, pz, halfH) {
    const mode = this._ghostSnapMode;
    if (!mode || mode === 'off' || mode === 'grid') return null;
    let best = null;
    const consider = (d, x, y, z, kind, cap) => { if (d < cap && (best === null || d < best.d)) best = { d, x, y, z, kind }; };
    for (const o of this.scene.children) {
      if (!o.isMesh && !o.isGroup) continue;
      if (o === this._ghost || o === this._snapMarker) continue;
      if (!o.visible) continue;
      if (o.userData && (o.userData.ghost || o.userData.isHelper)) continue;
      const box = new THREE.Box3().setFromObject(o);
      if (box.isEmpty()) continue;
      const sy = box.max.y - box.min.y;
      if (sy > 12 || sy < 0.01) continue;   // 跳过地面级大平面与异常体
      if (mode === 'endpoint') {
        for (const cx of [box.min.x, box.max.x]) for (const cy of [box.min.y, box.max.y]) for (const cz of [box.min.z, box.max.z]) {
          consider((px - cx) ** 2 + (pz - cz) ** 2, cx, cy + halfH, cz, 'endpoint', 0.09);
        }
      } else if (mode === 'surface') {
        if (px >= box.min.x - 0.05 && px <= box.max.x + 0.05 && pz >= box.min.z - 0.05 && pz <= box.max.z + 0.05) {
          consider(0.02, px, box.max.y + halfH, pz, 'surface', Infinity);
        }
      } else if (mode === 'center') {
        const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
        consider((px - cx) ** 2 + (pz - cz) ** 2, cx, box.max.y + halfH, cz, 'center', 0.09);
      }
    }
    return best;
  }

  _updateGhostFollow(clientX, clientY) {
    if (!this._ghostFollow || !this._ghost) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    this.raycaster.far = Infinity;   // 防御：共享 raycaster 的 far 可能被探针改小（根治外再加一道）
    const denom = this.raycaster.ray.direction.y;
    const t = denom !== 0 ? -this.raycaster.ray.origin.y / denom : -1;
    if (t <= 0) return;
    const pt = this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, t);
    const halfH = this._ghostHalfHeight();
    const hit = this._snapCandidate(pt.x, pt.z, halfH);
    if (hit) {
      this._ghost.position.set(hit.x, hit.y + 0.01, hit.z);
      if (this._snapMarker) {
        this._snapMarker.visible = true;
        this._snapMarker.position.set(hit.x, hit.y - halfH + 0.012, hit.z);
      }
      this._ghostSnapHit = true;
    } else {
      // 自由摆放「指哪放哪」（用户反馈：球要能直接放上斜面）：光标射线直击实体表面
      // → ghost 骑到命中面上（球体沿命中面法线外推，其余竖直托起）；斜视角瞄到空地
      // 才落回 y=0 地面档。骑面位不参与网格吸附——吸附语义只属于地面档。
      const ride = this._surfaceRide(halfH);
      if (ride) {
        this._ghost.position.copy(ride);
        if (this._snapMarker) this._snapMarker.visible = false;
        this._ghostSnapHit = false;
      } else {
        let gx = pt.x, gz = pt.z;
        if (this._ghostSnapMode === 'grid') { gx = Math.round(gx * 2) / 2; gz = Math.round(gz * 2) / 2; }   // 0.5m 网格吸附
        this._ghost.position.set(gx, this._ghostSpawnY ?? this._ghost.position.y, gz);
        if (this._snapMarker) this._snapMarker.visible = false;
        this._ghostSnapHit = false;
      }
    }
    // 放置防穿模：当前位置的碰撞箱穿透探针（节流：位移 >2cm 或旋转变化才重查）→ ghost 红色警示
    const gp = this._ghost.position.toArray();
    const rotY = this._ghostRotY || 0;
    const movedProbe = !this._probeP || (this._probeRot || 0) !== rotY
      || Math.hypot(gp[0] - this._probeP[0], gp[1] - this._probeP[1], gp[2] - this._probeP[2]) > 0.02;
    if (movedProbe) {
      this._probeP = gp; this._probeRot = rotY;
      this._ghostOverlap = this.cb.ghostProbe ? this.cb.ghostProbe(gp, rotY) : false;
    }
    if (this._ghost.material) {
      this._ghost.material.color.set(this._ghostOverlap ? 0xdc2626 : ACCENT);
      this._ghost.material.opacity = this._ghostOverlap ? 0.55 : 0.35;   // UI-610：警示态更醒目
    }
    this.markDirty();
  }

  ghostState() {
    return {
      visible: !!this._ghost && this._ghostFollow,
      snapMode: this._ghostSnapMode || 'grid',
      follow: !!this._ghostFollow,
      snapped: !!this._ghostSnapHit,
      marker: this._snapMarker ? this._snapMarker.visible : false,
      overlap: !!this._ghostOverlap,
      pos: this._ghost ? this._ghost.position.toArray().map((v) => +v.toFixed(3)) : null,
    };
  }
  // 可停靠实体根集合（有 entityId 且非仅视觉的实体；传感器等无碰撞体不可骑不可挡）
  _collidableRoots() {
    const roots = [];
    for (const o of this.scene.children) {
      if (!o.userData || !o.userData.entityId || !o.visible) continue;
      const ob = this._bindLookup ? this._bindLookup(o.userData.entityId) : null;
      if (ob && ob.entity && ob.entity.physics && ob.entity.physics.body === 'none') continue;
      roots.push(o);
    }
    return roots;
  }
  // 光标射线 → 最近实体表面停靠点（ghost 骑面）：球体沿命中面法线外推 halfH+4mm
  // （坡面上=沿坡法线贴住，而非悬在顶点上方）；其余形体不会转体，竖直托起防沉。
  _surfaceRide(halfH) {
    const hits = this.raycaster.intersectObjects(this._collidableRoots(), true)
      .filter((h) => h.object.isMesh);
    if (!hits.length) return null;
    const h = hits[0];
    const p = new THREE.Vector3();
    if (this._ghost && this._ghost.geometry && this._ghost.geometry.type === 'SphereGeometry') {
      const n = h.face
        ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize()
        : new THREE.Vector3(0, 1, 0);
      p.copy(h.point).addScaledVector(n, halfH + 0.004);
    } else {
      // 非球形也按“组件出生高度”骑面，而不是一律抬半个包围盒：斜坡/轨道这类
      //  pivot 在底面的组件，halfH 会把它们悬空半个身高；spawnY 才是该组件
      //  放在水平支撑面上的权威 pivot 偏移。
      const pivotLift = Math.max(0, (this._ghostSpawnY != null ? this._ghostSpawnY - 0.02 : halfH));
      p.set(h.point.x, h.point.y + pivotLift + 0.004, h.point.z);
    }
    return p;
  }

  // ============ 材质选择器真材质预览（用户反馈「材质选择全是纯色图案」） ============
  // 离屏微型渲染器把每个材质渲成 96px 材质球：微型摄影棚 env（渐变天光+两块柔光箱+暗地面，
  // equirect→PMREM 供金属反射）+ 主光/冷轮廓光。主场景光照不受影响；失败向上抛由调用方降级色块。
  async renderMaterialSwatches(mats) {
    const keys = Object.keys(mats).filter((k) => mats[k] && mats[k].isMaterial);
    if (!keys.length) return {};
    const R = 96;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(R, R);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    cam.position.set(0, 0.6, 3.9);
    cam.lookAt(0, 0, 0);
    const ec = document.createElement('canvas');
    ec.width = 512; ec.height = 256;
    const g = ec.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, '#3a3d44'); sky.addColorStop(0.52, '#23252a'); sky.addColorStop(0.62, '#0e0f12'); sky.addColorStop(1, '#0a0a0c');
    g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#d8dce2'; g.fillRect(40, 52, 120, 46);    // 主柔光箱
    g.fillStyle = '#aeb6c2'; g.fillRect(300, 40, 130, 40);   // 副柔光箱
    g.fillStyle = '#6a707a'; g.fillRect(180, 96, 200, 14);   // 地平灯带
    const etex = new THREE.CanvasTexture(ec);
    etex.mapping = THREE.EquirectangularReflectionMapping;
    etex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(etex).texture;
    scene.environment = env;
    const key = new THREE.DirectionalLight(0xfff1dd, 2.4); key.position.set(2.2, 2.8, 1.6); scene.add(key);
    const rim = new THREE.DirectionalLight(0x9db4ff, 1.1); rim.position.set(-2.6, 1.2, -2.2); scene.add(rim);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32));
    scene.add(sphere);
    const out = {};
    try {
      // Keep each opaque preview at the same 96-pixel viewport. Read all of
      // these tiles back once instead of draining the GPU for each PNG.
      // Transmission/alpha/dithering retain their original single-tile target.
      const batch = keys.filter(k => !mats[k].transparent && !mats[k].dithering && !(mats[k].transmission > 0));
      const previews = new Map();
      if (batch.length) {
        const cols = Math.ceil(Math.sqrt(batch.length)), rows = Math.ceil(batch.length / cols);
        const width = cols * R, height = rows * R;
        try {
          renderer.setSize(width, height);
          renderer.setScissorTest(true);
          batch.forEach((k, i) => {
            const x = (i % cols) * R, y = height - R - Math.floor(i / cols) * R;
            renderer.setViewport(x, y, R, R);
            renderer.setScissor(x, y, R, R);
            sphere.material = mats[k];
            renderer.render(scene, cam);
          });
          const atlas = document.createElement('canvas'), tile = document.createElement('canvas');
          atlas.width = width; atlas.height = height; tile.width = tile.height = R;
          const stage = atlas.getContext('2d', { willReadFrequently: true }), cell = tile.getContext('2d', { willReadFrequently: true });
          stage.drawImage(renderer.domElement, 0, 0);
          const image = stage.getImageData(0, 0, width, height);
          batch.forEach((k, i) => {
            const x = (i % cols) * R, y = Math.floor(i / cols) * R; // canvas origin is top-left
            cell.putImageData(image, -x, -y, x, y, R, R);
            previews.set(k, tile.toDataURL('image/png'));
          });
        } catch {
          previews.clear(); // fall back to the exact original per-preview path
        } finally {
          renderer.setScissorTest(false);
          renderer.setSize(R, R);
        }
      }
      for (const k of keys) {
        if (previews.has(k)) { out[k] = previews.get(k); continue; }
        sphere.material = mats[k];
        renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/png');
      }
    } finally {
      pmrem.dispose(); etex.dispose(); env.dispose();
      sphere.geometry.dispose();
      renderer.dispose();
    }
    return out;
  }
  showGhost(component) {
    this.hideGhost();
    if (!this._ghostFactory) return;
    const geo = this._ghostFactory(component);
    if (!geo) return;
    const mat = new THREE.MeshStandardMaterial({ color: 0xd9a441, transparent: true, opacity: 0.35, roughness: 0.6 });
    this._ghost = new THREE.Mesh(geo, mat);
    this._ghostSpawnY = component.spawnY ? component.spawnY(component.defaults.params) + 0.02 : 0.5;   // 地面档停靠高度
    this._ghost.position.set(0, this._ghostSpawnY, 0);
    this._ghost.rotation.y = this._ghostRotY || 0;
    this._ghostComponent = component;
    this.scene.add(this._ghost);
    if (this._lastPointer) this._updateGhostFollow(this._lastPointer[0], this._lastPointer[1]);   // FZ-3
    this.markDirty();
  }
  hideGhost() {
    if (this._ghost) {
      this.scene.remove(this._ghost);
      this._ghost.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      this._ghost = null;
      this._ghostComponent = null;
      this._ghostRotY = 0;
      this.markDirty();
    }
    this._ghostOverlap = false;
    this._probeP = null;
  }

  // ============ 受力/加速度箭头 ============
  // 分解模式：支持力(淡绿 N)+摩擦力(橙 f)+重力(红)+加速度(青)；合力模式：接触合力(绿)+重力(红)+加速度(青)
  setForceArrows(on, decompose = this.decompose) {
    this.forcesOn = on;
    this.decompose = decompose;
    for (const a of this._forceArrows) a.visible = false;
    this.markDirty();
  }

  setForceDecompose(on) {
    this.decompose = on;
  }

  // A2b 教学聚光：contact 时刻受力箭头临时点亮并脉冲闪烁（不受用户叠加层开关影响，
  // 窗口结束自动回到用户自己的开关态）
  setForceFlash(until) { this._forceFlashUntil = until || 0; }
  forceFlashing() { return performance.now() < (this._forceFlashUntil || 0); }

  // items: [{pos, contact, normal, friction, gravity, accel}]  每 tick 驱动
  updateForceArrows(items) {
    const flashing = this.forceFlashing();
    if (!this.forcesOn && !flashing) {
      for (const a of this._forceArrows) a.visible = false;   // 聚光窗结束回到用户开关态
      return;
    }
    const COLORS = this.decompose ? [0x22c55e, 0xf97316, 0xdc2626, 0x06b6d4] : [0x16a34a, 0xdc2626, 0x06b6d4];
    const PER = this.decompose ? 4 : 3;   // 分解: N/f/重力/加速度；合力: 接触/重力/加速度
    if (this._forcePoolPer !== PER) {
      // 模式切换重建池：箭头按 %PER 分色，跨模式复用会颜色错位
      for (const a of this._forceArrows) this.scene.remove(a);
      this._forceArrows.length = 0;
      this._forcePoolPer = PER;
    }
    const need = items.length * PER;
    while (this._forceArrows.length < need) {
      const kind = this._forceArrows.length % PER;
      const a = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.4, COLORS[kind], 0.07, 0.045);
      this.scene.add(a);
      this._forceArrows.push(a);
    }
    let ai = 0;
    for (const it of items) {
      const vecs = this.decompose
        ? [
            { v: it.normal, min: 0.35, maxLen: Infinity, scale: 0.02, max: 1.35 },   // 支持力 N（淡绿）
            { v: it.friction, min: 0.15, maxLen: Infinity, scale: 0.03, max: 1.1 },  // 摩擦力 f（橙）
            { v: it.gravity, min: 0.01, maxLen: Infinity, scale: 0.04, max: 1.1 },   // 重力（红）
            { v: it.accel, min: 0.15, maxLen: 45, scale: 0.055, max: 0.9 },          // 连续加速度（青，滤除刚性碰撞单帧狄拉克冲量尖峰）
          ]
        : [
            { v: it.contact, min: 0.35, maxLen: Infinity, scale: 0.02, max: 1.35 },  // 接触合力（绿）
            { v: it.gravity, min: 0.01, maxLen: Infinity, scale: 0.04, max: 1.1 },   // 重力（红）
            { v: it.accel, min: 0.15, maxLen: 45, scale: 0.055, max: 0.9 },          // 连续加速度（青，滤除刚性碰撞单帧狄拉克冲量尖峰）
          ];
      for (const vd of vecs) {
        const a = this._forceArrows[ai++];
        const len = vd.v ? Math.hypot(vd.v[0], vd.v[1], vd.v[2]) : 0;
        if (vd.v && len > vd.min && len <= vd.maxLen) {
          a.visible = true;
          // A single slope force diagram is an overlay; the block/ramp must not hide its gravity arrow.
          const depth = !it.onTop;
          a.line.material.depthTest = a.cone.material.depthTest = depth;
          a.line.material.depthWrite = a.cone.material.depthWrite = depth;
          a.line.renderOrder = a.cone.renderOrder = depth ? 0 : 5;
          a.position.set(it.pos[0], it.pos[1], it.pos[2]);
          a.setDirection(_sv3.set(vd.v[0], vd.v[1], vd.v[2]).normalize());
          a.setLength(Math.min(0.12 + len * vd.scale, vd.max), 0.07, 0.045);
        } else {
          a.visible = false;
        }
      }
    }
    for (; ai < this._forceArrows.length; ai++) this._forceArrows[ai].visible = false;
    if (flashing) {
      // 聚光脉冲：3Hz 呼吸式闪烁强调「此刻谁在推谁」（只动透明度，不改几何）
      const pulse = 0.55 + 0.45 * Math.sin(performance.now() / 1000 * Math.PI * 2 * 3);
      for (const a of this._forceArrows) {
        if (!a.visible) continue;
        for (const m of [a.line && a.line.material, a.cone && a.cone.material]) {
          if (!m) continue;
          m.transparent = true;
          m.opacity = pulse;
        }
      }
    } else {
      for (const a of this._forceArrows) {
        for (const m of [a.line && a.line.material, a.cone && a.cone.material]) {
          if (m) m.opacity = 1;
        }
      }
    }
  }

  forceArrowStats() {
    return { total: this._forceArrows.length, visible: this._forceArrows.filter((a) => a.visible).length };
  }

  // ============ 弹簧胡克力箭头（专属品红箭池，与张力琥珀区分） ============
  setSpringArrows(on) {
    this.springsOn = on;
    for (const a of this._springArrows) a.visible = false;
    this.markDirty();
  }

  // items: [{aPos, bPos, fA}] fA = A 端弹力向量（拉伸>0 指向 B；B 端取反；F=k·|Δx|，阻尼力不画）
  updateSpringArrows(items) {
    if (!this.springsOn) return;
    const need = items.length * 2;
    while (this._springArrows.length < need) {
      const a = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.4, 0xc7559a, 0.08, 0.05);
      this.scene.add(a);
      this._springArrows.push(a);
    }
    let ai = 0;
    for (const it of items) {
      const mag = Math.hypot(it.fA[0], it.fA[1], it.fA[2]);
      const ends = [[it.aPos, it.fA], [it.bPos, [-it.fA[0], -it.fA[1], -it.fA[2]]]];
      for (const [pos, f] of ends) {
        const a = this._springArrows[ai++];
        if (mag > 0.05) {
          a.visible = true;
          a.position.set(pos[0], pos[1], pos[2]);
          a.setDirection(_sv3.set(f[0], f[1], f[2]).normalize());
          a.setLength(Math.min(0.12 + mag * 0.05, 1.4), 0.08, 0.05);
        } else {
          a.visible = false;
        }
      }
    }
    for (; ai < this._springArrows.length; ai++) this._springArrows[ai].visible = false;
  }

  springArrowStats() {
    return { total: this._springArrows.length, visible: this._springArrows.filter((a) => a.visible).length };
  }

  // ============ 转动角量可视化（L/τ 箭头 + 力臂线段） ============
  // items 来自 engine/rotation-viz.js 的真源采样：vectors 带 kind/torqueMode/exactLabel，
  // lines 是 pivot→质心/作用点的力臂。viewport 只负责稳定缩放与对象池，不改写物理量。
  setRotationViz(on) {
    this.rotationVizOn = !!on;
    if (!this.rotationVizOn) {
      for (const a of this._rotVecArrows) a.visible = false;
      for (const l of this._rotVecLines) l.visible = false;
    }
    this.markDirty();
  }

  updateRotationViz(items) {
    const vectors = items && Array.isArray(items.vectors) ? items.vectors : [];
    const lines = items && Array.isArray(items.lines) ? items.lines : [];
    if (!this.rotationVizOn) {
      for (const a of this._rotVecArrows) a.visible = false;
      for (const l of this._rotVecLines) l.visible = false;
      return;
    }
    while (this._rotVecArrows.length < vectors.length) {
      const a = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.5, 0x6d28d9, 0.065, 0.04);
      a.userData.rotationVector = true;
      this.scene.add(a);
      this._rotVecArrows.push(a);
    }
    for (let i = 0; i < this._rotVecArrows.length; i++) {
      const a = this._rotVecArrows[i];
      const it = vectors[i];
      if (!it || !(it.magnitude > 1e-7)) { a.visible = false; continue; }
      const v = it.vector || [0, 0, 0];
      const mag = Math.hypot(v[0], v[1], v[2]);
      if (!(mag > 1e-10)) { a.visible = false; continue; }
      a.visible = true;
      a.position.set(it.origin[0], it.origin[1], it.origin[2]);
      a.setDirection(_sv3.set(v[0] / mag, v[1] / mag, v[2] / mag));
      const len = rotationArrowDisplayLength(it.magnitude);
      a.setLength(len, Math.min(0.075, len * 0.16), Math.min(0.048, len * 0.095));
      a.setColor(it.kind === 'torque' ? _rotColorT : _rotColorL);
      a.userData.displayLength = len;          // 权威总长（世界单位）：setLength 的唯一输入，不靠 child scale 反推
      a.userData.displayHeadLength = Math.min(0.075, len * 0.16);
      a.userData.rotationVectorKind = it.kind;
      a.userData.torqueMode = it.torqueMode || null;
      a.userData.exactLabel = it.exactLabel || it.label || '';
      a.userData.legendLabel = it.legend || '';
      a.userData.targetKey = it.targetKey || '';
    }

    while (this._rotVecLines.length < lines.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineDashedMaterial({ color: 0x64748b, dashSize: 0.045, gapSize: 0.032, transparent: true, opacity: 0.88, fog: false });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 4;
      line.userData.rotationLeverArm = true;
      this.scene.add(line);
      this._rotVecLines.push(line);
    }
    for (let i = 0; i < this._rotVecLines.length; i++) {
      const line = this._rotVecLines[i];
      const it = lines[i];
      if (!it) { line.visible = false; continue; }
      const attr = line.geometry.attributes.position;
      attr.setXYZ(0, it.from[0], it.from[1], it.from[2]);
      attr.setXYZ(1, it.to[0], it.to[1], it.to[2]);
      attr.needsUpdate = true;
      line.computeLineDistances();
      line.visible = true;
      line.userData.length = it.length;
      line.userData.label = it.label || '';
      line.userData.targetKey = it.targetKey || '';
    }
  }

  rotationVizStats() {
    const vis = this._rotVecArrows.filter((a) => a.visible);
    return {
      on: this.rotationVizOn,
      total: this._rotVecArrows.length,
      visible: vis.length,
      L: vis.filter((a) => a.userData.rotationVectorKind === 'L').length,
      torque: vis.filter((a) => a.userData.rotationVectorKind === 'torque').length,
      torqueModes: [...new Set(vis.filter((a) => a.userData.rotationVectorKind === 'torque').map((a) => a.userData.torqueMode))],
      lengths: vis.map((a) => +(a.userData.displayLength || 0).toFixed(6)),
      headLengths: vis.map((a) => +(a.userData.displayHeadLength || 0).toFixed(6)),
      labels: vis.map((a) => a.userData.exactLabel || ''),
      leverArms: this._rotVecLines.filter((l) => l.visible).length,
    };
  }

  // ============ 约束关系可视化：选中实体的 joint 连线（编辑/运行态都画） ============
  // items: [{from:[x,y,z], to:[x,y,z], ok:true}] —— ok=false 表示 target 缺失（画到自身上方示警）
  updateJointViz(items) {
    const want = items.length;
    while (this._jointVizLines.length < want) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));   // PL-54：定点缓冲复用
      const mat = new THREE.LineDashedMaterial({ color: 0x7ba7d9, dashSize: 0.06, gapSize: 0.04, transparent: true, opacity: 0.85 });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 5;
      this.scene.add(line);
      this._jointVizLines.push(line);
    }
    this._jointVizLines.forEach((line, i) => {
      if (i >= want) { line.visible = false; return; }
      const it = items[i];
      const to = it.ok ? it.to : [it.from[0], it.from[1] + 0.5, it.from[2]];
      const attr = line.geometry.attributes.position;
      attr.setXYZ(0, it.from[0], it.from[1], it.from[2]);
      attr.setXYZ(1, to[0], to[1], to[2]);
      attr.needsUpdate = true;
      line.computeLineDistances();
      line.material.color.setHex(it.ok ? 0x7ba7d9 : 0xc96a5a);
      line.visible = true;
    });
  }

  jointVizCount() { return this._jointVizLines.filter((l) => l.visible).length; }

  // ============ 绳张力箭头（专门箭池：琥珀，避免与摩擦力颜色语义冲突） ============
  setTensionArrows(on) {
    this.tensionsOn = on;
    for (const a of this._tensionArrows) a.visible = false;
    this.markDirty();
  }

  // items: [{aPos, bPos, tA, tB}] tA/tB 为两端张力大小（N）
  updateTensionArrows(items) {
    if (!this.tensionsOn) return;
    const need = items.length * 2;
    while (this._tensionArrows.length < need) {
      const a = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.4, 0xe0b050, 0.08, 0.05);
      this.scene.add(a);
      this._tensionArrows.push(a);
    }
    let ai = 0;
    for (const it of items) {
      _sv3b.set(it.bPos[0] - it.aPos[0], it.bPos[1] - it.aPos[1], it.bPos[2] - it.aPos[2]).normalize();
      for (const [pos, mag, outward] of [[it.aPos, it.tA, -1], [it.bPos, it.tB, 1]]) {
        const a = this._tensionArrows[ai++];
        const len = Math.min(0.15 + mag * 0.05, 1.4);
        a.visible = mag > 0.2;
        a.position.set(pos[0], pos[1], pos[2]);
        a.setDirection(_sv3.set(outward * _sv3b.x, outward * _sv3b.y, outward * _sv3b.z));
        a.setLength(len, 0.08, 0.05);
      }
    }
    for (; ai < this._tensionArrows.length; ai++) this._tensionArrows[ai].visible = false;
  }

  tensionStats() {
    return { total: this._tensionArrows.length, visible: this._tensionArrows.filter((a) => a.visible).length };
  }

  // ============ 透视 / 正交相机切换（唯一入口 toggleProjection；正交视野高固定 6） ============
  toggleProjection() {
    if (this.projection === 'persp') {
      this._perspSaved = this.camera;
      const pos = this.camera.position.clone();
      if (!this._orthoCam) {
        const ar = this.camera.aspect;
        const h = 6;
        this._orthoCam = new THREE.OrthographicCamera(-h * ar / 2, h * ar / 2, h / 2, -h / 2, 0.01, 300);
      }
      const o = this._orthoCam;
      o.position.copy(pos);
      this.controls.object = o;
      this.gizmo.camera = o;
      this.camera = o;
      this.projection = 'ortho';
    } else {
      const pos = this.camera.position.clone();
      const p = this._perspSaved || this.camera;
      this.controls.object = p;
      this.gizmo.camera = p;
      this.camera = p;
      p.position.copy(pos);
      this.projection = 'persp';
    }
    this.controls.update();
    this.markDirty();
    return this.projection;
  }

  // ============ 轨迹线叠加层 ============
  setTrailsVisible(on) {
    this.trailsVisible = on;
    for (const line of this._trailLines) line.visible = on && line.geometry.drawRange.count >= 4;
    this.markDirty();
  }

  // trails: Map<id, [[x,y,z],...]>（runtime.trails），每实体一条线，颜色按序固定。
  // 增量写点（PER-2）：未到 1800 封顶时只 append 新点；封顶后数组每步 shift 滑动，退回全量重写。
  updateTrails(trails) {
    if (!this.trailsVisible) return;
    // FX-515 速度渐变（亮底高对比）：慢=钴蓝(0x2563eb) → 中=琥珀(0xd97706) → 快=红(0xdc2626)
    const _cA = new THREE.Color(0x2563eb), _cB = new THREE.Color(0xd97706), _cC = new THREE.Color(0xdc2626);
    const speedColor = (sp, out) => {
      const t = Math.min(sp / 8, 1);
      if (t < 0.5) out.lerpColors(_cA, _cB, t * 2);
      else out.lerpColors(_cB, _cC, (t - 0.5) * 2);
      return out;
    };
    const _tmpC = new THREE.Color();
    let i = 0;
    for (const [trailId, pts] of trails) {
      let line = this._trailLines[i];
      if (!line) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(1800 * 3), 3));
        geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(1800 * 3), 3));
        geo.setDrawRange(0, 0);
        const mat = new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.85, fog: false });   // 顶点色渐变（数据线不吃雾）
        line = new THREE.Line(geo, mat);
        line.frustumCulled = false;
        line.visible = false;
        line.userData.written = 0;
        this.scene.add(line);
        this._trailLines.push(line);
      }
      const attr = line.geometry.attributes.position;
      const cattr = line.geometry.attributes.color;
      if (!cattr) {   // 旧实例兼容：顶点色属性惰性补挂
        line.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(1800 * 3), 3));
        line.material.vertexColors = true;
        line.material.color.setHex(0xffffff);
        line.material.needsUpdate = true;
      }
      const cmap = line.geometry.attributes.color;
      const angle = this._bindLookup?.(trailId)?.entity?.params?.throwPairAngle;
      const orbit=this._bindLookup?.(trailId)?.entity?.params?.classOrbit;
      const flatOrbit=orbit==='circular'||orbit==='slow';
      const tint = orbit==='circular' ? _cA : orbit==='slow' ? _cB : Number.isFinite(angle) ? (angle < 45 ? _cA : _cB) : null;
      // Plot the actual orbit coordinates above the visual y=0 grid plane.
      // Do not move the samples just to win the coplanar depth test.
      if(line.userData.flatOrbit!==flatOrbit){
        line.userData.flatOrbit=flatOrbit;
        line.material.depthTest=!flatOrbit;
        line.material.depthWrite=!flatOrbit;
        line.renderOrder=flatOrbit?3:0;
      }
      const n = Math.min(pts.length, 1800);
      const w = line.userData.written;
      const full = pts.length >= 1800 || w > n || ((orbit||line.userData.orbit) && line.userData.trailId!==trailId);
      line.userData.trailId=trailId;line.userData.orbit=orbit;
      const k0 = full ? 0 : w;
      for (let k = k0; k < n; k++) {
        const pt = pts[k];
        attr.setXYZ(k, pt[0], pt[1], pt[2]);
        if (tint) _tmpC.copy(tint); else speedColor(pt[3] || 0, _tmpC);
        cmap.setXYZ(k, _tmpC.r, _tmpC.g, _tmpC.b);
      }
      if (line.material.vertexColors !== true) { line.material.vertexColors = true; line.material.color.setHex(0xffffff); line.material.needsUpdate = true; }   // FX-515 升级旧线
      line.userData.written = n;
      if (w !== n || full) {
        attr.needsUpdate = true;
        cmap.needsUpdate = true;
        this.markDirty();
      }
      line.geometry.setDrawRange(0, n);
      line.visible = n >= 2;
      i++;
    }
    for (; i < this._trailLines.length; i++) this._trailLines[i].visible = false;
  }

  trailStats() {
    return this._trailLines.map((l) => l.geometry.drawRange.count).filter((c) => c >= 2).length;
  }

  // ============ 频闪摄影残影（等时虚影对比：Δt 物理间距可视化） ============
  setStrobe(on) {
    this.strobeOn = !!on;
    if (!on) this.clearStrobeGhosts();
    this.markDirty();
  }

  _ensureStrobeGroup() {
    if (!this._strobeGroup) {
      this._strobeGroup = new THREE.Group();
      this._strobeGroup.name = 'strobeGhosts';
      this.scene.add(this._strobeGroup);
    }
    if (!this._strobeMats) {
      this._strobeMats = [
        new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.24, depthWrite: false }),
        new THREE.MeshBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.20, depthWrite: false }),
        new THREE.MeshBasicMaterial({ color: 0x4f46e5, transparent: true, opacity: 0.16, depthWrite: false }),
      ];
    }
  }

  addStrobeGhost(srcMesh, seqIdx = 0) {
    if (!this.strobeOn || !srcMesh) return;
    this._ensureStrobeGroup();
    const mat = this._strobeMats[Math.abs(seqIdx) % this._strobeMats.length];
    let geo = srcMesh.geometry;
    if (!geo && Array.isArray(srcMesh.children)) {
      const sub = srcMesh.children.find((ch) => ch && ch.geometry);
      if (sub) geo = sub.geometry;
    }
    if (!geo) return;
    const ghost = new THREE.Mesh(geo, mat);
    ghost.position.copy(srcMesh.position);
    ghost.quaternion.copy(srcMesh.quaternion);
    ghost.scale.copy(srcMesh.scale);
    ghost.renderOrder = 1;
    this._strobeGroup.add(ghost);
    while (this._strobeGroup.children.length > 36) {
      this._strobeGroup.remove(this._strobeGroup.children[0]);
    }
    this.markDirty();
  }

  clearStrobeGhosts() {
    if (this._strobeGroup) this._strobeGroup.clear();
    this.markDirty();
  }

  strobeCount() {
    return this._strobeGroup ? this._strobeGroup.children.length : 0;
  }

  // ============ 控制变量对照基准轨（保留上一轮灰色虚线轨迹，一眼对比实验参数效应） ============
  setBaselineTrails(ptsList = []) {
    this.clearBaselineTrails();
    if (!Array.isArray(ptsList) || !ptsList.length) return;
    if (!this._baseTrailMat) {
      this._baseTrailMat = new THREE.LineDashedMaterial({
        color: 0x64748b,
        dashSize: 0.14,
        gapSize: 0.08,
        transparent: true,
        opacity: 0.72,
        fog: false,
      });
    }
    for (const pts of ptsList) {
      if (!Array.isArray(pts) || pts.length < 2) continue;
      const arr = new Float32Array(pts.length * 3);
      for (let i = 0; i < pts.length; i++) {
        arr[i * 3] = pts[i][0];
        arr[i * 3 + 1] = pts[i][1];
        arr[i * 3 + 2] = pts[i][2];
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const line = new THREE.Line(geo, this._baseTrailMat);
      line.computeLineDistances();
      line.frustumCulled = false;
      this.scene.add(line);
      this._baseTrailLines.push(line);
    }
    this.markDirty();
  }

  clearBaselineTrails() {
    for (const line of this._baseTrailLines) {
      this.scene.remove(line);
      if (line.geometry) line.geometry.dispose();
    }
    this._baseTrailLines.length = 0;
    this.markDirty();
  }

  baselineTrailCount() {
    return this._baseTrailLines.length;
  }

  // ============ 速度向量叠加层（教学观察层） ============
  setVelocityArrows(on) {
    this.arrowsOn = on;
    if (!on) {
      for (const a of this._arrows) { a.visible = false; }
    }
    this.markDirty();
  }

  // items: [{pos:[x,y,z], vel:[vx,vy,vz]}] 每 tick 由 workbench 用最新遥测驱动
  updateVelocityArrows(items) {
    if (!this.arrowsOn) return;
    while (this._arrows.length < items.length) {
      const a = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, ACCENT, 0.09, 0.055);
      this.scene.add(a);
      this._arrowSmooth.push({ dir: new THREE.Vector3(1, 0, 0), len: 1, speed: 0 });   // FX-517 平滑态
      this._arrows.push(a);
    }
    this._arrows.forEach((a, i) => {
      if (i >= items.length) { a.visible = false; return; }
      const v = items[i].vel;
      const speed = Math.hypot(v[0], v[1], v[2]);
      const sm = this._arrowSmooth[i];
      if (speed < 0.01 && (!sm || sm.speed < 0.01)) { a.visible = false; if (sm) sm.speed = 0; return; }
      a.visible = true;
      const p = items[i].pos;
      a.position.set(p[0], p[1], p[2]);
      // FX-517：方向/长度指数平滑（lerp 0.35）——碰撞帧速度突变不再毛刺跳变
      const k = 0.35;
      const target = _sv3.set(speed > 1e-9 ? v[0] / speed : 1, speed > 1e-9 ? v[1] / speed : 0, speed > 1e-9 ? v[2] / speed : 0);
      // Linear blending then normalization never changes an exactly opposite unit vector
      // while k<0.5 (e.g. a one-axis rebound). Show the measured reversal, not the old sign.
      if (speed >= 0.01 && sm.dir.dot(target) < -0.999) sm.dir.copy(target);
      else sm.dir.lerp(target, k).normalize();
      const tLen = Math.min(0.15 + speed * 0.22, 1.8);
      sm.len += (tLen - sm.len) * k;
      sm.speed += (speed - sm.speed) * k;
      a.setDirection(sm.dir);
      a.setLength(sm.len, 0.09, 0.055);
      // FX-522：箭头速度映射色（与轨迹同源:慢蓝→快琥珀→极快红,8 m/s 满标）
      const t = Math.min(sm.speed / 8, 1);
      const c1 = [0x5b, 0x8d, 0xd9], c2 = [0xd9, 0xa4, 0x41], c3 = [0xc9, 0x6a, 0x5a];
      const mix = (A, B, u) => A.map((x, j) => Math.round(x + (B[j] - x) * u));
      const rgb = t < 0.5 ? mix(c1, c2, t * 2) : mix(c2, c3, (t - 0.5) * 2);
      a.setColor(new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255));
    });
  }

  // 螺旋线速度分解教学箭头（只读 Boris 状态）：青绿=v∥、紫色=v⊥。
  // item: {pos, parallel:[..], perpendicular:[..]}；null/缺省时隐藏。绝不参与积分或写状态。
  updateHelicalDecomposition(item) {
    if (!this._helicalArrows) {
      const aPar = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.5, 0x14b8a6, 0.075, 0.045);
      const aPerp = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.5, 0x8b5cf6, 0.075, 0.045);
      aPar.userData.helicalDecomposition = 'parallel';
      aPerp.userData.helicalDecomposition = 'perpendicular';
      this.scene.add(aPar, aPerp);
      this._helicalArrows = [aPar, aPerp];
    }
    const [aPar, aPerp] = this._helicalArrows;
    if (!item || !Array.isArray(item.pos)) {
      aPar.visible = false; aPerp.visible = false;
      this.markDirty();
      return;
    }
    const put = (arrow, vec, minLen) => {
      const mag = Math.hypot(vec?.[0] || 0, vec?.[1] || 0, vec?.[2] || 0);
      if (!(mag > 1e-5)) { arrow.visible = false; return; }
      arrow.visible = true;
      arrow.position.set(item.pos[0], item.pos[1], item.pos[2]);
      arrow.setDirection(new THREE.Vector3(vec[0] / mag, vec[1] / mag, vec[2] / mag));
      arrow.setLength(Math.max(minLen, Math.min(1.25, 0.18 + mag * 0.32)), 0.075, 0.045);
    };
    put(aPar, item.parallel, 0.22);
    put(aPerp, item.perpendicular, 0.22);
    this.markDirty();
  }

  helicalDecompositionStats() {
    return (this._helicalArrows || []).map((a) => ({ role: a.userData.helicalDecomposition, visible: !!a.visible }));
  }

  // E×B 漂移教学叠加层：彩色真实轨迹保留回旋扰动；本层用白色虚线画
  // 「由位置序列回归得到的引导中心平均路径」，再加同向漂移箭头与中心标记。
  // items: [{id, centerPath:[[x,y,z]..], center:[x,y,z], driftDir:[x,y,z], driftSpeed}]
  updateExbDriftViz(items) {
    const list = Array.isArray(items) ? items : [];
    while (this._exbDriftViz.length < list.length) {
      const idx = this._exbDriftViz.length;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(360 * 3), 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.LineDashedMaterial({ color: 0xf8fafc, dashSize: 0.11, gapSize: 0.075, transparent: true, opacity: 0.88, fog: false, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.renderOrder = 3;
      line.userData.exbDrift = 'measured-guide-center-path';
      const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.62, 0xfff3b0, 0.095, 0.055);
      arrow.userData.exbDrift = 'measured-drift-arrow';
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.038, 14, 10),
        new THREE.MeshBasicMaterial({ color: idx === 0 ? 0xfef3c7 : 0xffffff, transparent: true, opacity: 0.82, depthWrite: false, fog: false }),
      );
      marker.userData.exbDrift = 'measured-guide-center-marker';
      this.scene.add(line, arrow, marker);
      this._exbDriftViz.push({ line, arrow, marker });
    }
    for (let i = 0; i < this._exbDriftViz.length; i++) {
      const viz = this._exbDriftViz[i];
      const it = list[i];
      if (!it || !Array.isArray(it.centerPath) || it.centerPath.length < 2 || !Array.isArray(it.center) || !Array.isArray(it.driftDir)) {
        viz.line.visible = false; viz.arrow.visible = false; viz.marker.visible = false;
        continue;
      }
      const pts = it.centerPath.slice(-360);
      const attr = viz.line.geometry.attributes.position;
      for (let k = 0; k < pts.length; k++) attr.setXYZ(k, pts[k][0], pts[k][1], pts[k][2]);
      attr.needsUpdate = true;
      viz.line.geometry.setDrawRange(0, pts.length);
      viz.line.computeLineDistances();
      viz.line.visible = true;
      const sp = Math.max(0, Number(it.driftSpeed) || 0);
      const dm = Math.hypot(it.driftDir[0], it.driftDir[1], it.driftDir[2]);
      viz.arrow.visible = dm > 1e-8 && sp > 1e-5;
      if (viz.arrow.visible) {
        viz.arrow.position.set(it.center[0], it.center[1], it.center[2]);
        viz.arrow.setDirection(new THREE.Vector3(it.driftDir[0] / dm, it.driftDir[1] / dm, it.driftDir[2] / dm));
        viz.arrow.setLength(Math.max(0.38, Math.min(0.95, 0.20 + sp * 0.42)), 0.095, 0.055);
      }
      viz.marker.visible = true;
      viz.marker.position.set(it.center[0], it.center[1], it.center[2]);
      viz.line.userData.driftSpeed = sp;
      viz.line.userData.driftDir = [...it.driftDir];
    }
    this.markDirty();
  }

  exbDriftVizStats() {
    const rows = this._exbDriftViz || [];
    return {
      total: rows.length,
      lines: rows.filter((x) => x.line.visible).length,
      arrows: rows.filter((x) => x.arrow.visible).length,
      markers: rows.filter((x) => x.marker.visible).length,
      driftSpeeds: rows.filter((x) => x.line.visible).map((x) => x.line.userData.driftSpeed || 0),
    };
  }

  _ensureFieldInstrumentation() {
    if (this._fieldInstr || !this.scene) return this._fieldInstr;
    const group = new THREE.Group();
    group.userData.fieldInstrumentation = 'root';
    this.scene.add(group);
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const edgeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, -0.5, 0),
      new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(-0.5, 0.5, 0),
      new THREE.Vector3(-0.5, -0.5, 0),
    ]);
    // 单位球/单位圆共享几何：每个 pointCharge 等势槽位以 group.scale=物理半径
    // 精确缩放到解析半径。三条正交大圆线框让“球面”在视觉上不可误读为平面圆盘。
    const sphereGeo = new THREE.SphereGeometry(1, 32, 16);
    const ringPts = [];
    for (let i = 0; i < 96; i++) {
      const t = 2 * Math.PI * i / 96;
      ringPts.push(new THREE.Vector3(Math.cos(t), Math.sin(t), 0));
    }
    const sphereRingGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    this._fieldInstr = {
      group,
      lineSlots: [],
      planeSlots: [],
      sphereSlots: [],
      planeGeo,
      edgeGeo,
      sphereGeo,
      sphereRingGeo,
      lineMat: new THREE.LineBasicMaterial({ color: 0x0891b2, transparent: true, opacity: 0.48, depthWrite: false, fog: false }),
      planeMat: new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.085, side: THREE.DoubleSide, depthWrite: false, fog: false }),
      edgeMat: new THREE.LineBasicMaterial({ color: 0x0f766e, transparent: true, opacity: 0.34, depthWrite: false, fog: false }),
      sphereMatPos: new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.070, side: THREE.DoubleSide, depthWrite: false, depthTest: true, fog: false }),
      sphereMatNeg: new THREE.MeshBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0.082, side: THREE.DoubleSide, depthWrite: false, depthTest: true, fog: false }),
      sphereRingMatPos: new THREE.LineBasicMaterial({ color: 0x0f766e, transparent: true, opacity: 0.48, depthWrite: false, depthTest: true, fog: false }),
      sphereRingMatNeg: new THREE.LineBasicMaterial({ color: 0xb45309, transparent: true, opacity: 0.54, depthWrite: false, depthTest: true, fog: false }),
      liveCache: new Map(),
    };
    return this._fieldInstr;
  }

  // pointCharge 的 linked source 可以在运行态被直接移动/删改而不经过文档 commit。
  // 几何计划随物件携带只读 validator（实质是对 runtime sampler 的一致性探针）；每次 GPU 提交前
  // 集中复评一次，失效即摘掉旧球面/径向线，恢复一致后同一几何可恢复。这里不写物理、不改文档。
  _syncFieldInstrumentationLiveValidity() {
    const st = this._fieldInstr;
    if (!st) return false;
    let hasValidator = false;
    for (const slot of st.lineSlots) if (slot.validator) { hasValidator = true; break; }
    if (!hasValidator) for (const slot of st.sphereSlots) if (slot.validator) { hasValidator = true; break; }
    if (!hasValidator) {
      st.anyLiveInvalid = false;
      return false;
    }
    const cache = st.liveCache;
    cache.clear();
    const live = (fn) => {
      if (typeof fn !== 'function') return true;
      if (!cache.has(fn)) {
        let ok = false;
        try { ok = fn() !== false; } catch { ok = false; }
        cache.set(fn, ok);
      }
      return cache.get(fn) === true;
    };
    let changed = false;
    let anyInvalid = false;
    for (const slot of st.lineSlots) {
      const ok = live(slot.validator);
      if (slot.validator && !ok) anyInvalid = true;
      const wantLine = !!slot.baseVisible && ok;
      const wantArrow = !!slot.baseArrowVisible && ok;
      if (slot.line.visible !== wantLine) { slot.line.visible = wantLine; changed = true; }
      if (slot.arrow.visible !== wantArrow) { slot.arrow.visible = wantArrow; changed = true; }
      slot.line.userData.liveHidden = !!slot.validator && !ok;
    }
    for (const slot of st.sphereSlots) {
      const ok = live(slot.validator);
      if (slot.validator && !ok) anyInvalid = true;
      const want = !!slot.baseVisible && ok;
      if (slot.group.visible !== want) { slot.group.visible = want; changed = true; }
      slot.group.userData.liveHidden = !!slot.validator && !ok;
      slot.mesh.userData.liveHidden = !!slot.validator && !ok;
    }
    st.anyLiveInvalid = anyInvalid;
    return changed;
  }

  // workbench 的通用 HUD 文案历史上一阶只覆盖平面匀强场。这里仅在 pointCharge
  // 球面可用/显示时，用计划中的物理元数据改写“说明文字”；不接管按钮状态、不写 undo，
  // 平面场/禁用态仍完全由 workbench 原机制生成。
  _syncFieldInstrumentationDomHint() {
    const st = this._fieldInstr;
    const hint = st?.hudHint;
    if (!hint || typeof document === 'undefined') return;
    const btn = document.getElementById('btnEquipotential');
    const hidden = !!st.anyLiveInvalid;
    if (btn) {
      const next = hidden
        ? hint.titleHidden
        : (hint.mixedSuperposition ? hint.equipTitle : hint.title);
      if (next && btn.title !== next) btn.title = next;
    }
    const bf = document.getElementById('btnFieldLines');
    if (bf && hint.mixedSuperposition && hint.fieldLineTitle && bf.title !== hint.fieldLineTitle) bf.title = hint.fieldLineTitle;
    const hud = document.getElementById('emInstrumentHud');
    if (!hud) return;
    const sec = [...hud.querySelectorAll('.emh-sec')].find((x) => x.querySelector('.emh-title')?.textContent === '电场仪表');
    if (!sec) return;
    const lines = [...sec.querySelectorAll('.emh-line')];
    const flLine = lines.find((x) => x.textContent.startsWith('电场线'));
    if (flLine) {
      // 只在同一 HUD 元素生命周期内保存原句；workbench 重建 HUD 时元素随之更换，
      // 不会因缓存而冻结后续合法计数。live 失效/叠加禁用都不能再报画面不存在的线数或“等待”。
      if (!flLine.dataset.pcOriginalText) flLine.dataset.pcOriginalText = flLine.textContent;
      const next = hidden && hint.fieldLineHidden
        ? hint.fieldLineHidden
        : (hint.mixedSuperposition && hint.fieldLineText ? hint.fieldLineText : flLine.dataset.pcOriginalText);
      if (flLine.textContent !== next) flLine.textContent = next;
    }
    const eqLine = lines.find((x) => x.textContent.startsWith('等势'));
    if (eqLine) {
      const next = hidden
        ? hint.lineHidden
        : (hint.mixedSuperposition ? hint.equipLine : hint.line);
      if (next && eqLine.textContent !== next) eqLine.textContent = next;
    }
    let note = sec.querySelector('.emh-note');
    if (!note) {
      note = document.createElement('div');
      note.className = 'emh-note';
      sec.appendChild(note);
    }
    const nextNote = hidden
      ? hint.noteHidden
      : (hint.mixedSuperposition ? hint.mixedNote : hint.note);
    if (nextNote && note.textContent !== nextNote) note.textContent = nextNote;
  }

  // 电场仪表只读层。plan 来自 em-field-instrumentation.js 的真实采样几何；
  // viewport 只负责画线/小箭头/低透明等势带或三维等势球面，不参与积分、不回写场景。
  updateElectricFieldInstrumentation(plan, opts = {}) {
    const st = this._ensureFieldInstrumentation();
    if (!st) return;
    const showLines = !!(plan && opts.lines !== false && Array.isArray(plan.lines) && plan.lines.length);
    const showEquipotential = !!(plan && opts.equipotential !== false);
    const lineItems = showLines ? plan.lines : [];
    const planeItems = showEquipotential && Array.isArray(plan?.equipotentialPlanes) ? plan.equipotentialPlanes : [];
    const sphereItems = showEquipotential && Array.isArray(plan?.equipotentialSpheres) ? plan.equipotentialSpheres : [];

    while (st.lineSlots.length < lineItems.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * 3), 3));
      geo.setDrawRange(0, 0);
      const line = new THREE.Line(geo, st.lineMat);
      line.frustumCulled = false;
      line.renderOrder = 2;
      line.userData.fieldInstrumentation = 'electric-field-line';
      const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.14, 0x0891b2, 0.055, 0.028);
      arrow.renderOrder = 3;
      arrow.userData.fieldInstrumentation = 'electric-field-direction';
      if (arrow.line?.material) { arrow.line.material.transparent = true; arrow.line.material.opacity = 0.55; arrow.line.material.depthWrite = false; }
      if (arrow.cone?.material) { arrow.cone.material.transparent = true; arrow.cone.material.opacity = 0.62; arrow.cone.material.depthWrite = false; }
      st.group.add(line, arrow);
      st.lineSlots.push({ line, arrow });
    }
    for (let i = 0; i < st.lineSlots.length; i++) {
      const slot = st.lineSlots[i];
      const it = lineItems[i];
      if (!it || !Array.isArray(it.points) || it.points.length < 2) {
        slot.line.visible = false; slot.arrow.visible = false;
        slot.baseVisible = false; slot.baseArrowVisible = false; slot.validator = null;
        continue;
      }
      const n = Math.min(it.points.length, 160);
      const attr = slot.line.geometry.attributes.position;
      for (let k = 0; k < n; k++) attr.setXYZ(k, it.points[k][0], it.points[k][1], it.points[k][2]);
      attr.needsUpdate = true;
      slot.line.geometry.setDrawRange(0, n);
      slot.line.visible = true;
      const end = it.points[n - 1], prev = it.points[n - 2];
      const dx = end[0] - prev[0], dy = end[1] - prev[1], dz = end[2] - prev[2];
      const dm = Math.hypot(dx, dy, dz);
      if (dm > 1e-9) {
        const ux = dx / dm, uy = dy / dm, uz = dz / dm;
        const len = 0.14;
        slot.arrow.visible = true;
        slot.arrow.position.set(end[0] - ux * len, end[1] - uy * len, end[2] - uz * len);
        slot.arrow.setDirection(new THREE.Vector3(ux, uy, uz));
        slot.arrow.setLength(len, 0.055, 0.028);
        slot.arrow.userData.direction = [ux, uy, uz];
      } else slot.arrow.visible = false;
      slot.line.userData.direction = Array.isArray(it.direction) ? [...it.direction] : null;
      slot.line.userData.magnitude = it.magnitude;
      slot.line.userData.entityId = it.entityId;
      slot.line.userData.instantaneous = !!it.instantaneous;
      slot.line.userData.pointCharge = !!it.pointCharge;
      slot.validator = typeof it.validateLive === 'function' ? it.validateLive : null;
      slot.baseVisible = slot.line.visible;
      slot.baseArrowVisible = slot.arrow.visible;
    }

    while (st.planeSlots.length < planeItems.length) {
      const meshGeo = new THREE.BufferGeometry();
      meshGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3));
      meshGeo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
      meshGeo.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(meshGeo, st.planeMat);
      mesh.renderOrder = 1;
      mesh.userData.fieldInstrumentation = 'equipotential-band';
      const edgeGeo = new THREE.BufferGeometry();
      edgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(7 * 3), 3));
      edgeGeo.setDrawRange(0, 0);
      const edge = new THREE.Line(edgeGeo, st.edgeMat);
      edge.renderOrder = 2;
      edge.userData.fieldInstrumentation = 'equipotential-band-edge';
      st.group.add(mesh, edge);
      st.planeSlots.push({ mesh, edge });
    }
    const mu = new THREE.Vector3(), mv = new THREE.Vector3(), mn = new THREE.Vector3(), mm = new THREE.Matrix4();
    for (let i = 0; i < st.planeSlots.length; i++) {
      const slot = st.planeSlots[i];
      const it = planeItems[i];
      const poly = Array.isArray(it?.polygon) ? it.polygon : null;
      if (!it || !poly || poly.length < 3 || poly.length > 6 || !Array.isArray(it.center) || !Array.isArray(it.basisU) || !Array.isArray(it.basisV) || !Array.isArray(it.normal)) {
        slot.mesh.visible = false; slot.edge.visible = false;
        continue;
      }
      const pa = slot.mesh.geometry.attributes.position;
      const ea = slot.edge.geometry.attributes.position;
      for (let k = 0; k < poly.length; k++) {
        pa.setXYZ(k, poly[k][0], poly[k][1], 0);
        ea.setXYZ(k, poly[k][0], poly[k][1], 0);
      }
      ea.setXYZ(poly.length, poly[0][0], poly[0][1], 0);
      pa.needsUpdate = true; ea.needsUpdate = true;
      slot.mesh.geometry.setDrawRange(0, (poly.length - 2) * 3);
      slot.edge.geometry.setDrawRange(0, poly.length + 1);
      mu.set(it.basisU[0], it.basisU[1], it.basisU[2]);
      mv.set(it.basisV[0], it.basisV[1], it.basisV[2]);
      mn.set(it.normal[0], it.normal[1], it.normal[2]);
      mm.makeBasis(mu, mv, mn);
      for (const obj of [slot.mesh, slot.edge]) {
        obj.visible = true;
        obj.position.set(it.center[0], it.center[1], it.center[2]);
        obj.quaternion.setFromRotationMatrix(mm);
        obj.scale.set(1, 1, 1);
      }
      slot.mesh.userData.polygon = poly.map((p) => [...p]);
      slot.mesh.userData.normal = [...it.normal];
      slot.mesh.userData.deltaV = it.deltaV;
      slot.mesh.userData.spacing = it.spacing;
      slot.mesh.userData.offset = it.offset;
      slot.mesh.userData.entityId = it.entityId;
    }

    // pointCharge 真实三维等势球面槽位。组原点=source center，组 scale=解析半径；
    // 三条正交单位大圆随同一 scale 变为半径 r 的圆，绝非把平面圆盘投影成球。
    while (st.sphereSlots.length < sphereItems.length) {
      const sgroup = new THREE.Group();
      sgroup.userData.fieldInstrumentation = 'equipotential-sphere-group';
      const smesh = new THREE.Mesh(st.sphereGeo, st.sphereMatPos);
      smesh.renderOrder = 1;
      smesh.frustumCulled = false;
      smesh.userData.fieldInstrumentation = 'equipotential-sphere-band';
      const rings = [];
      for (let ri = 0; ri < 3; ri++) {
        const ring = new THREE.LineLoop(st.sphereRingGeo, st.sphereRingMatPos);
        if (ri === 1) ring.rotation.x = Math.PI / 2;
        if (ri === 2) ring.rotation.y = Math.PI / 2;
        ring.renderOrder = 2;
        ring.frustumCulled = false;
        ring.userData.fieldInstrumentation = 'equipotential-sphere-ring';
        rings.push(ring);
        sgroup.add(ring);
      }
      sgroup.add(smesh);
      st.group.add(sgroup);
      st.sphereSlots.push({ group: sgroup, mesh: smesh, rings, validator: null, baseVisible: false });
    }
    for (let i = 0; i < st.sphereSlots.length; i++) {
      const slot = st.sphereSlots[i];
      const it = sphereItems[i];
      const okShape = !!(it && Array.isArray(it.center) && it.center.length === 3
        && it.center.every((x) => Number.isFinite(x)) && Number.isFinite(it.radius) && it.radius > 0);
      if (!okShape) {
        slot.group.visible = false;
        slot.baseVisible = false;
        slot.validator = null;
        continue;
      }
      const neg = (it.chargeSign ?? Math.sign(it.charge || 0)) < 0;
      slot.mesh.material = neg ? st.sphereMatNeg : st.sphereMatPos;
      for (const ring of slot.rings) ring.material = neg ? st.sphereRingMatNeg : st.sphereRingMatPos;
      slot.group.position.set(it.center[0], it.center[1], it.center[2]);
      slot.group.scale.setScalar(it.radius);
      slot.group.visible = true;
      const ud = {
        geometry: it.geometry || 'spherical-equipotential-surface',
        center: [...it.center],
        radius: it.radius,
        sourceRadius: it.sourceRadius,
        insideSource: !!it.insideSource,
        potential: it.potential,
        reference: it.reference,
        surfacePotential: it.surfacePotential,
        potentialFraction: it.potentialFraction,
        potentialStep: it.potentialStep,
        equalPotentialSpacing: it.equalPotentialSpacing !== false,
        equalRadialSpacing: false,
        charge: it.charge,
        chargeSign: neg ? -1 : 1,
        radiusLaw: it.radiusLaw,
        model: it.model,
        nonplanar: it.nonplanar !== false,
        ringCount: slot.rings.length,
        entityId: it.entityId,
      };
      Object.assign(slot.group.userData, ud);
      Object.assign(slot.mesh.userData, ud);
      for (const ring of slot.rings) Object.assign(ring.userData, ud);
      slot.validator = typeof it.validateLive === 'function' ? it.validateLive : null;
      slot.baseVisible = true;
    }

    const pcHintSource = sphereItems[0]
      || (plan?.equipotentialSummary?.kind === 'pointCharge-concentric-spheres' ? plan.equipotentialSummary : null);
    const mixedSuperposition = !!(plan?.applicability?.pointChargeSuperposition && plan?.applicability?.fieldLineBlockers?.length);
    const mixedHint = mixedSuperposition ? {
      mixedSuperposition: true,
      fieldLineTitle: '电场线暂不支持：pointCharge 全空间电场与其他电场/点源叠加，合成场线不能按单源径向线或盒形匀强线严格归属；已禁用而非追踪伪线',
      fieldLineText: '电场线暂不支持：叠加电场的合成场线未严格归属，已禁用',
      equipTitle: '等势面暂不支持：pointCharge 全空间势与其他电场/点源叠加，总等势面未严格求解；已禁用而非冒充单源球面或匀强平面',
      equipLine: '等势面暂不支持：叠加电场的总等势面未严格求解，已禁用',
      mixedNote: '叠加电场的场线/等势面暂不支持：runtime 物理仍按合成场积分；仪表禁用不能严格归属的可视化，不把单源径向线、同心球或匀强平面冒充总场。',
    } : null;
    if (pcHintSource) {
      const shown = sphereItems.length > 0;
      const neg = (pcHintSource.chargeSign ?? Math.sign(pcHintSource.charge || 0)) < 0;
      const stepTxt = _fmtEquipotentialVoltage(Math.abs(pcHintSource.potentialStep));
      const signTxt = neg ? '负 Q：琥珀色球面，电势为负' : '正 Q：青绿色球面，电势为正';
      const count = shown ? sphereItems.length : pcHintSource.shellCount;
      const inner = shown ? sphereItems.filter((x) => x.insideSource).length : pcHintSource.insideShellCount;
      st.hudHint = {
        title: `等势球：单源 pointCharge 严格球对称势；${count} 层按等电势间隔 |Δφ|=${stepTxt} 选取（非等半径），电势零点在无穷远；球外 φ=kQ/r、球内 φ=kQ(3a²-r²)/(2a³)。${signTxt}；多源叠加时禁用而不冒充总势`,
        line: shown
          ? `等势球 ${count} 层（含源内 ${inner} 层）· |Δφ|=${stepTxt} · ∞ 为 0 · 等电势间隔/非等半径`
          : `等势球可开启：${count} 层 · |Δφ|=${stepTxt} · ∞ 为 0 · 等电势间隔/非等半径`,
        note: shown
          ? `pointCharge 等势几何是三维同心球面线框/半透明壳，不是平面带：半径由球外 φ=kQ/r、球内 φ=kQ(3a²-r²)/(2a³) 严格反解；${signTxt}。linked source 分叉或多电场叠加时 fail-closed 隐藏。`
          : `pointCharge 等势仪表可用时是三维同心球面线框/半透明壳，不是平面带：半径由球外 φ=kQ/r、球内 φ=kQ(3a²-r²)/(2a³) 严格反解，等电势间隔而非等半径；${signTxt}。`,
        titleHidden: '等势球已隐藏：pointCharge linked source 当前移动/删除或 collider 半径分叉，runtime 采样不再等于该有限均匀带电球',
        lineHidden: '等势球已隐藏：linked source 分叉，runtime fail-closed',
        fieldLineHidden: '电场线已隐藏：linked source 分叉，runtime fail-closed',
        noteHidden: '当前 linked source 中心/半径/collider 与 pointCharge profile 不一致，旧同心球面已摘掉；恢复一致前不把过期球面冒充真实等势面。',
        ...(mixedHint || {}),
      };
    } else if (mixedHint) st.hudHint = mixedHint;
    else st.hudHint = null;

    this._syncFieldInstrumentationLiveValidity();
    this._fieldInstrLast = {
      lines: lineItems.length,
      planes: planeItems.length,
      spheres: sphereItems.length,
      firstDirection: lineItems[0]?.direction ? [...lineItems[0].direction] : null,
      firstMagnitude: lineItems[0]?.magnitude ?? null,
      planeNormal: planeItems[0]?.normal ? [...planeItems[0].normal] : null,
      planeDeltaVs: planeItems.map((x) => x.deltaV),
      planeSpacing: planeItems[0]?.spacing ?? null,
      sphereCenter: sphereItems[0]?.center ? [...sphereItems[0].center] : null,
      sphereRadii: sphereItems.map((x) => x.radius),
      spherePotentials: sphereItems.map((x) => x.potential),
      sphereChargeSign: sphereItems[0]?.chargeSign ?? null,
      instantaneous: lineItems.some((x) => x.instantaneous),
    };
    this.markDirty();
  }

  electricFieldInstrumentationStats() {
    const st = this._fieldInstr;
    return {
      lineObjects: st ? st.lineSlots.filter((x) => x.line.visible).length : 0,
      arrows: st ? st.lineSlots.filter((x) => x.arrow.visible).length : 0,
      planes: st ? st.planeSlots.filter((x) => x.mesh.visible).length : 0,
      spheres: st ? st.sphereSlots.filter((x) => x.group.visible).length : 0,
      directions: st ? st.lineSlots.filter((x) => x.line.visible).map((x) => x.line.userData.direction).filter(Boolean) : [],
      magnitudes: st ? st.lineSlots.filter((x) => x.line.visible).map((x) => x.line.userData.magnitude).filter((x) => Number.isFinite(x)) : [],
      planeData: st ? st.planeSlots.filter((x) => x.mesh.visible).map((x) => ({
        normal: x.mesh.userData.normal, deltaV: x.mesh.userData.deltaV,
        spacing: x.mesh.userData.spacing, offset: x.mesh.userData.offset,
      })) : [],
      sphereData: st ? st.sphereSlots.filter((x) => x.group.visible).map((x) => ({
        center: x.mesh.userData.center ? [...x.mesh.userData.center] : null,
        radius: x.mesh.userData.radius,
        sourceRadius: x.mesh.userData.sourceRadius,
        insideSource: x.mesh.userData.insideSource,
        potential: x.mesh.userData.potential,
        reference: x.mesh.userData.reference,
        potentialFraction: x.mesh.userData.potentialFraction,
        potentialStep: x.mesh.userData.potentialStep,
        equalPotentialSpacing: x.mesh.userData.equalPotentialSpacing,
        equalRadialSpacing: x.mesh.userData.equalRadialSpacing,
        chargeSign: x.mesh.userData.chargeSign,
        radiusLaw: x.mesh.userData.radiusLaw,
        geometry: x.mesh.userData.geometry,
        nonplanar: x.mesh.userData.nonplanar,
        ringCount: x.mesh.userData.ringCount,
        scale: x.group.scale.x,
        position: x.group.position.toArray(),
      })) : [],
      liveInvalid: !!st?.anyLiveInvalid,
      last: this._fieldInstrLast,
    };
  }

  // FX-524：轨迹等时节拍点——每 0.5s 模拟时落一枚 0.02m 小点（疏=快密=慢,肉眼可读速度节奏）
  updateBeatDots(dots) {
    if (!this._beatDots) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.PointsMaterial({ color: 0xe7bd68, size: 0.02, sizeAttenuation: true, transparent: true, opacity: 0.8, fog: false });
      this._beatDots = new THREE.Points(geo, mat);
      this._beatDots.frustumCulled = false;
      this.scene.add(this._beatDots);
    }
    const show = this.trailsVisible && dots && dots.length;
    this._beatDots.visible = !!show;
    if (!show) return;
    const attr = this._beatDots.geometry.attributes.position;
    const n = Math.min(dots.length, 64);
    for (let i = 0; i < n; i++) attr.setXYZ(i, dots[i][0], dots[i][1], dots[i][2]);
    attr.needsUpdate = true;
    this._beatDots.geometry.setDrawRange(0, n);
  }

  arrowStats() {
    return { total: this._arrows.length, visible: this._arrows.filter((a) => a.visible).length };
  }

  // ============ 斜坡法线可视化（Goal 六「是否显示法线」，per-entity） ============
  // items: [{pos:[x,y,z], dir:[nx,ny,nz]}] 每 tick 由 workbench 从 ramp 几何算出
  updateNormalViz(items) {
    if (!items.length) {
      for (const a of this._normViz) a.visible = false;
      return;
    }
    while (this._normViz.length < items.length) {
      const a = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, 0x4fc3f7, 0.07, 0.045);
      this.scene.add(a);
      this._normViz.push(a);
    }
    this._normViz.forEach((a, i) => {
      if (i >= items.length) { a.visible = false; return; }
      a.visible = true;
      const p = items[i].pos;
      a.position.set(p[0], p[1], p[2]);
      const d = items[i].dir;
      a.setDirection(_sv3.set(d[0], d[1], d[2]).normalize());
      a.setLength(0.55, 0.07, 0.045);
    });
  }

  normalVizCount() {
    return this._normViz.filter((a) => a.visible).length;
  }

  async init() {
    const isSw = typeof navigator !== "undefined" && navigator.webdriver;
    const renderer = new THREE.WebGLRenderer({ antialias: !isSw, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    renderer.shadowMap.enabled = true;
    // O-005：r186 移除的是旧 PCFSoft 枚举；保留下来的 PCF 路径已是
    // 5 样本 Vogel disk + 屏幕噪声旋转。显式使用它并按 qTier 调 shadowRadius，
    // 比 VSM 更能保住毫米级绳影（实测 VSM 在低分辨率下把细绳 occluder 方差平均掉）。
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // O-005 第二批克制调色：第一批 1.06 在暖白背景+高环境光下把大部分 canvas 推到
    // 230+ 洗白区。降到 0.95 保留纸面式亮场，同时让金属/石材高光重新分离；
    // UI/DOM 公式不受 WebGL exposure 影响（真实 Chrome 全页证据归档）。
    renderer.toneMappingExposure = 0.95;
    // 启动遮罩还在；先挂载以保留 controls 的 document 事件，但避免浏览器提前读回空画布。
    renderer.domElement.style.visibility = 'hidden';
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    // 背景/远景雾仍是暖白实验台，而不是暗房：只从 244 级降到 226/224/216，
    // 让主体边缘和接触影有可测灰度余量；雾色必须同源，否则远地面会出现洗白 halo。
    scene.background = new THREE.Color(0xe2e0d8);
    scene.fog = new THREE.Fog(0xe2e0d8, 28, 68);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(42, this.container.clientWidth / this.container.clientHeight, 0.05, 200);
    camera.position.set(3.4, 2.6, 5.2);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.5, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.4;
    controls.maxDistance = 100;   // 大场景（天体系）与 5m 刻度档可达
    controls.maxPolarAngle = Math.PI;   // PL-40 放开：允许压到地平线以下仰视（坡底/装置底面检查）
    controls.zoomSpeed = 0.9;           // 近景手感（FZ-45 同款定稿值）
    controls.addEventListener('change', () => this.markDirty());   // 阻尼收尾帧持续置脏，静止后停渲染
    // FZ-47：用户接管相机即中断取景/飞行/导演运镜动画（此前拖一下视角又被动画拽回去）
    controls.addEventListener('start', () => {
      this._userCamOverride = true;
      this._focusAnim = null;
      this._poseAnim = null;
      this._breathe = null;
      this._zoomTarget = null;
    });
    // PL-41/42 平滑光标缩放：容器捕获级接管滚轮（r186 的步进 dolly 无阻尼）——
    // 目标距离指数趋近 + 缩进时 target 向光标点轻拉（zoomToCursor 语义自实现）
    this._zoomTarget = null;
    this.container.addEventListener('wheel', (e) => {
      if (!controls.enableZoom) return;
      e.preventDefault();
      e.stopPropagation();
      // O-002/A-07：滚轮与拖拽一样是明确的用户接管。此前 wheel 被 capture 拦截后
      // OrbitControls 不再派发 start，导演下一拍会把用户刚缩放的机位拽回去。
      this._userCamOverride = true;
      this._focusAnim = null;
      this._poseAnim = null;
      this._breathe = null;
      const cur = this.camera.position.distanceTo(controls.target);
      if (this._zoomTarget == null) this._zoomTarget = cur;
      const factor = Math.exp(e.deltaY * 0.0011);
      this._zoomTarget = Math.max(controls.minDistance, Math.min(controls.maxDistance, this._zoomTarget * factor));
      // 光标拉引：射线与「过 target、⊥视线」平面求交，缩进量的一半拉 target
      if (factor < 1) {
        const hit = this.rayOnPlane(e.clientX, e.clientY, this.camera.getWorldDirection(_zoomN), controls.target);
        if (hit) {
          _zoomV.set(hit[0], hit[1], hit[2]);
          controls.target.lerp(_zoomV, (1 - factor) * 0.5);
        }
      }
      this.markDirty();
    }, { passive: false, capture: true });
    this.controls = controls;

    // 环境：程序化环境球（materials.createEnvironment，暖白光学展台与深石板反射环同源）
    scene.environment = createEnvironment(renderer);
    scene.environmentIntensity = 0.78;   // 保留金属反射，压低无方向环境亮度造成的灰雾感

    const key = new THREE.DirectionalLight(0xfffaf2, 2.02);
    key.position.set(4.5, 7.5, 3.5);
    key.castShadow = true;
    const initShadow = isSw ? 512 : 2048;
    key.shadow.mapSize.set(initShadow, initShadow);
    key.shadow.camera.left = -9; key.shadow.camera.right = 9;
    key.shadow.camera.top = 9; key.shadow.camera.bottom = -9;
    key.shadow.camera.near = 1; key.shadow.camera.far = 24;
    key.shadow.bias = -0.00012;
    key.shadow.normalBias = 0.024;   // 消斜面/球面接触带自阴影 acne；柔化采样下略增防薄壁漏光
    key.shadow.radius = 2.6;
    key.shadow.blurSamples = 12;
    scene.add(key);
    this._keyLight = key;           // 画质档位降/升阴影贴图用（PL-56）
    this._qTier = 2;                // 2=high 1=med 0=low（阴影/分辨率/接触影/程序纹理统一档位）
    this._applyQualityProfile(2);   // 初始化路径：setQualityTier 同档早退，灯光与材质profile必须显式落一次
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.64);
    fill.position.set(-5, 3.5, -4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.42);
    rim.position.set(-3.5, 5.5, -5.5);
    scene.add(rim);
    const hemi = new THREE.HemisphereLight(0xfaf8f2, 0xc7c2b8, 0.24);
    scene.add(hemi);

    // 影 receiving 地面（透明 ShadowMaterial，暖白矿石表面扎实接触投影）
    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ opacity: 0.23 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = 0.001;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    // 工作台网格：细格+主格双频（Blender 式分层，两层各自低不透明度；刻度间距随相机
    // 距离动态重建，见 setGridScale）+ 坐标轴
    this._grid = null;      // 细格层（步距 <0.25m 的密距档不渲染，防摩尔条纹）
    this._gridMajor = null; // 主格层（5×步距）
    this._gridOn = true;
    this._rebuildGrid(1);
    this._gridStep = 1;
    const axisMat = (c) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.48 });
    const xAxis = new THREE.Line(new THREE.BufferGeometry().setFromPoints(
      [new THREE.Vector3(-10, 0.002, 0), new THREE.Vector3(10, 0.002, 0)]), axisMat(0xdc2626));
    const zAxis = new THREE.Line(new THREE.BufferGeometry().setFromPoints(
      [new THREE.Vector3(0, 0.002, -10), new THREE.Vector3(0, 0.002, 10)]), axisMat(0x2563eb));
    scene.add(xAxis, zAxis);
    this._axes = [xAxis, zAxis];   // 网格显隐开关一并管坐标轴

    // gizmo（r186：TransformControls 非 Object3D，挂 getHelper()）
    const gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.setMode('translate');
    gizmo.setSize(0.85);
    gizmo.addEventListener('dragging-changed', (ev) => {
      controls.enabled = !ev.value; this.markDirty();
      // 拖拽会话边界（自由摆放实时碰撞）：起点位姿快照 + 通知 workbench 起止
      if (ev.value) {
        this._dragPose = this.gizmo.object
          ? { pos: this.gizmo.object.position.clone(), rot: this.gizmo.object.rotation.clone() }
          : null;
        if (this.cb.onGizmoDragStart) this.cb.onGizmoDragStart();
      } else {
        this._dragPose = null;
        if (this.cb.onGizmoDragEnd) this.cb.onGizmoDragEnd();
      }
    });
    gizmo.addEventListener('objectChange', () => {
      this.markDirty();
      // 拖拽中实时碰撞（自由摆放=全程有碰撞体积，不等提交才弹回）
      if (this._dragPose && this.cb.onGizmoLive) this.cb.onGizmoLive(this.gizmoMode);
    });
    gizmo.addEventListener('mouseUp', () => this.cb.onGizmoCommit && this.cb.onGizmoCommit());
    gizmo.enabled = false;
    this.gizmo = gizmo;
    scene.add(gizmo.getHelper());

    // 自由搭建直拖：容器捕获级先于 OrbitControls/TransformControls 判定。
    // 命中实体（非地面/非 gizmo 手柄）即独占手势平移物体；否则照常落给相机/框选/ghost。
    this.container.addEventListener('pointerdown', (e) => this._onDirectPointerDown(e), true);
    window.addEventListener('pointermove', (e) => this._onDirectPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onDirectPointerUp(e));
    window.addEventListener('pointercancel', (e) => this._onDirectPointerCancel(e));

    // 双击实体=相机聚焦（比「选中再按 F」少一步；空处双击=全景取景）
    renderer.domElement.addEventListener('dblclick', (e) => {
      this.markUserCamOverride();   // O-002/A-07：双击实体/空处都是用户取景接管；程序化 focus 不污染此标记
      const id = this.pick(e.clientX, e.clientY);   // pick 返回实体 id 或 null
      if (id && this.cb.onSelect) this.cb.onSelect(id, false);
      const bind = id && this._bindLookup ? this._bindLookup(id) : null;
      if (bind && bind.mesh) this.focusOn(bind.mesh);
      else if (!id) this.focusScene();   // 空处双击=全景取景
    });
    renderer.domElement.addEventListener('pointerdown', (e) => {
      this._downPos = [e.clientX, e.clientY];
      if (this.boxSelectMode) {
        this._boxSel = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
        const rb = document.getElementById('rubber');
        rb.style.display = 'block';
        rb.style.left = e.clientX + 'px';
        rb.style.top = e.clientY + 'px';
        rb.style.width = '0px';
        rb.style.height = '0px';
      }
    });
    window.addEventListener('pointermove', (e) => {
      this._lastPointer = [e.clientX, e.clientY];   // FZ-3：ghost 跟随需指针历史（hover 后鼠标静止也能就位）
      if (this._ghostFollow && this._ghost) this._updateGhostFollow(e.clientX, e.clientY);
      if (this.boxSelectMode && this._boxSel) {
        this._boxSel.x1 = e.clientX;
        this._boxSel.y1 = e.clientY;
        const rb = document.getElementById('rubber');
        const rx = Math.min(this._boxSel.x0, e.clientX), ry = Math.min(this._boxSel.y0, e.clientY);
        const rw = Math.abs(this._boxSel.x1 - this._boxSel.x0), rh = Math.abs(this._boxSel.y1 - this._boxSel.y0);
        rb.style.left = rx + 'px';
        rb.style.top = ry + 'px';
        rb.style.width = rw + 'px';
        rb.style.height = rh + 'px';
        // UI-613：框选实时尺寸反馈（框下缘 mono 小签;屏幕像素→世界米,与标尺同口径）
        const tag = document.getElementById('rubberTag');
        if (tag && rw + rh > 30) {
          const cam = this.camera;
          const viewW = cam.isOrthographicCamera
            ? (cam.right - cam.left) / (cam.zoom || 1)
            : 2 * cam.position.distanceTo(this.controls.target) * Math.tan((cam.fov || 42) * Math.PI / 360);
          const mpp = viewW / Math.max(1, this.renderer.domElement.clientWidth);
          tag.style.display = 'block';
          tag.style.left = rx + 'px';
          tag.style.top = (ry + rh + 6) + 'px';
          tag.textContent = `${(rw * mpp).toFixed(1)} × ${(rh * mpp).toFixed(1)} m`;
        } else if (tag) tag.style.display = 'none';
      }
      // PL-44 hover 三态（编辑态、非 ghost/框选期），70ms 节流。
      //  trailing 节流：快速扫过最终停在实体上时，最后一次位置也必须生效——
      //  纯 leading 节流会把 hover 留在 70ms 前的空白处（U-04 排查中实锤的反馈失真）。
      this._hoverPending = [e.clientX, e.clientY];
      const now = performance.now();
      const hoverable = () => this.gizmoEnabled !== false && !this._ghostFollow && !this._directDrag;
      if (now - (this._hoverT || 0) > 70) {
        this._hoverT = now;
        if (hoverable()) this.updateHover(e.clientX, e.clientY);
        else this.clearHover();   // 退出编辑/ghost/直拖后不留灰框残影（避免被误读成选中态）
      } else if (!this._hoverTimer) {
        this._hoverTimer = setTimeout(() => {
          this._hoverTimer = null;
          const p = this._hoverPending;
          this._hoverT = performance.now();
          if (p && hoverable()) this.updateHover(p[0], p[1]);
          else if (!hoverable()) this.clearHover();
        }, 75 - (now - (this._hoverT || 0)));
      }
    });
    renderer.domElement.addEventListener('pointerup', (e) => this._onUp(e));
    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined' && this.container) {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.container);
    }
  }

  _onUp(e) {
    if (!this._downPos) return;
    const dx = e.clientX - this._downPos[0], dy = e.clientY - this._downPos[1];
    this._downPos = null;
    if (e.button !== 0) {   // FZ-35：右/中键松手不触发点选（右键平移松手曾误换选中）
      if (e.button === 2 && this._ghost && this._ghostFollow && dx * dx + dy * dy <= 25) {
        this.cb.onGhostCancel && this.cb.onGhostCancel();   // FZ-13：右键轻点退出放置模式
      }
      return;
    }
    if (this._ghost && this._ghostFollow) {   // FZ-1：ghost 激活期左键轻点=在 ghost 位放置
      if (dx * dx + dy * dy <= 25) this.cb.onGhostPlace && this.cb.onGhostPlace(this._ghost.position.clone());
      return;
    }
    if (this.boxSelectMode && this._boxSel) {
      const sel = this._boxSel;
      this._boxSel = null;
      if (this._rubber) this._rubber.style.display = 'none';
        const _rt = document.getElementById('rubberTag'); if (_rt) _rt.style.display = 'none';
      if (Math.abs(sel.x1 - sel.x0) + Math.abs(sel.y1 - sel.y0) < 6) return;   // 微小拖动=误触，忽略
      const ids = this._idsInScreenRect(sel);
      this.cb.onBoxSelect && this.cb.onBoxSelect(ids);
      return;
    }
    if (dx * dx + dy * dy > 25) return;          // 拖动视角不视为点选
    if (this.gizmo.dragging) return;
    const hit = this.pick(e.clientX, e.clientY);
    this.cb.onSelect && this.cb.onSelect(hit, e.shiftKey === true);
  }

  // 屏幕矩形内（可见、未锁定）的实体 id
  _idsInScreenRect(sel) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const x0 = Math.min(sel.x0, sel.x1), x1 = Math.max(sel.x0, sel.x1);
    const y0 = Math.min(sel.y0, sel.y1), y1 = Math.max(sel.y0, sel.y1);
    const ids = [];
    const v = new THREE.Vector3();
    for (const child of this.scene.children) {
      if (!child.userData || !child.userData.entityId || !child.visible) continue;
      if (child.userData.locked) continue;
      v.copy(child.position).project(this.camera);
      const sx = r.left + ((v.x + 1) / 2) * r.width;
      const sy = r.top + ((1 - v.y) / 2) * r.height;
      if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) ids.push(child.userData.entityId);
    }
    return ids;
  }

  setBoxSelect(on) {
    this.boxSelectMode = on;
    this.controls.enableRotate = !on;            // 框选时左键拖拽归选框，不转视角
    this.renderer.domElement.style.cursor = on ? 'crosshair' : '';
    if (this._rubber) this._rubber.style.display = 'none';
        const _rt = document.getElementById('rubberTag'); if (_rt) _rt.style.display = 'none';
  }

  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const roots = [];
    for (const child of this.scene.children) {
      if (child.userData && child.userData.entityId && child.visible) roots.push(child);
    }
    const hits = this.raycaster.intersectObjects(roots, true);   // 递归：Group 子网格（辐条等）也可点选
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && (!o.userData || !o.userData.entityId)) o = o.parent;
    const id = o ? o.userData.entityId : null;
    if (id && o.userData.locked) return null;                    // 锁定实体不可被视口点选
    return id;
  }

  // ============ 选择与 gizmo ============
  // workbench 注入 id→bind 查询（viewport 不持有 runtime 引用）
  setBindLookup(fn) { this._bindLookup = fn; }

  // ============ 放置/挪动防穿模探测（用户需求「根据碰撞箱阻挡」） ============
  // 26 向射线从假想体质心出射（双面化临时材质），_embedStats 统一产出双口径：
  //   count=嵌入方向数（他面比自己面更近的方向；贴面相切 1e-4 容差不算）
  //   depth=最深嵌入深度 m（同方向自面-他面距离差最大值；体内包覆按 1.0 计）
  // count 口径供「嵌入/不嵌」判定（placementLiftFor/挪动弹回），depth 口径供拖拽实时
  // 碰撞的「不比出发更深」相对判定——坡面贴停的口径噪声下，方向数会同增同减导致
  // 「candN >= curN」恒真、贴坡球完全拖不动；深度差才是稳定的相对量。
  _penDirs = null;
  _probeOthers(mesh, excludeId, isDynamic) {
    const others = [];
    for (const o of this.scene.children) {
      if (!o.userData || !o.userData.entityId || o === mesh || !o.visible) continue;
      if (excludeId != null && o.userData.entityId === excludeId) continue;
      // 拦截规则（与 workbench 同）：固定探针只被动态体阻挡（固定×固定放行）
      const ob = this._bindLookup ? this._bindLookup(o.userData.entityId) : null;
      // revolute/prismatic/fixed joint 的锚接双方常在锚点处几何相接（带质量滑轮轴承、
      // 转盘竖直轴承、铰链座）。这不是碰撞嵌入；若把双方当障碍，自查会把固定轴承座
      // 从轮心搬离，随后 joint 把 dynamic 轮体暴力拉回，制造比原问题严重得多的假物理。
      if (excludeId != null && ob && ob.entity) {
        const sb = this._bindLookup ? this._bindLookup(excludeId) : null;
        const a = sb && sb.entity, b = ob.entity;
        const jointed = a && b && ((Array.isArray(a.joints) && a.joints.some((j) => j && j.target === b.id))
          || (Array.isArray(b.joints) && b.joints.some((j) => j && j.target === a.id)));
        if (jointed) continue;
      }
      const otherDynamic = ob && ob.entity && ob.entity.physics ? ob.entity.physics.body === 'dynamic' : true;
      if (!isDynamic && !otherDynamic) continue;
      // 连接件（绳/弹簧 8 段圆柱 mesh 悬链穿过端物体是常态,无碰撞体）不作为嵌入障碍物
      // ——竖直圆摆正下方球曾被判埋抬飞 1.2m（MOD-504 实锤）
      if (ob && ob.entity && (ob.entity.type === 'rope' || ob.entity.type === 'spring' || ob.entity.type === 'tank')) continue;
      // gyroscope 是 interfaceOnly 降阶刚体通道，没有 Rapier collider；支点与陀螺视觉/方程
      // 在支点处相接是设计结构，不是碰撞嵌入。把它当障碍会诱使自查把支点/陀螺搬离题给支点。
      if (ob && ob.entity && (ob.entity.type === 'gyroscope' || ob.entity.type === 'detector' || ob.entity.type === 'field')) continue;
      // A real fixed photogate has no Rapier collider. Its open-aperture outline is not a wall.
      if(ob?.entity?.type==='timer'&&ob.entity.physics.body==='fixed'&&!ob.collider&&ob.mesh?.userData?.photoWindow)continue;
      // noCollide 实体（铰链摆杆等，连碰撞体都没有）同样不作障碍物——摆杆近端伸进基座是
      // 铰链设计形态，被判嵌会把固定基座抬到静置高（p12 hinge 实锤：基座 2.5m→0.1m 场景报废）
      if (ob && ob.entity && ob.entity.params && ob.entity.params.noCollide) continue;
      others.push(o);
    }
    return others;
  }
  _embedStats(mesh, others) {
    mesh.updateMatrixWorld(true);
    if (!others.length) return { count: 0, depth: 0 };
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());
    const far = box.getSize(new THREE.Vector3()).length() * 4 + 2;
    if (!this._penDirs) {
      this._penDirs = [];
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
        if (!x && !y && !z) continue;
        this._penDirs.push(new THREE.Vector3(x, y, z).normalize());
      }
    }
    const mats = new Set();
    for (const o of [mesh, ...others]) {
      o.traverse((t) => { if (t.isMesh && t.material) { t.material.side = THREE.DoubleSide; mats.add(t.material); } });
    }
    const far0 = this.raycaster.far;   // 共享 raycaster：far 必须还原，否则泄漏污染后续所有射线
    try {
      let embedded = 0, enclosed = 0, depth = 0;
      // RP-FIX：deco 子件（转台辐条等凸出装饰，无碰撞体）不参与嵌入判定——
        // 贴台物体与辐条视觉相交是设计形态，不是嵌入（误判会让自查把滑块搬走）
        const noDeco = (h) => h && !h.object.userData.deco;
        for (const d of this._penDirs) {
        this.raycaster.set(center, d);
        this.raycaster.far = far;
        const sHit = this.raycaster.intersectObject(mesh, true).find(noDeco);
        const oHit = this.raycaster.intersectObjects(others, true).find(noDeco);
        if (!oHit) continue;
        enclosed++;
        // 他面比自己面更近 = 该方向被埋（贴面相切 o≈s 不算，1e-4 容差）
        if (!sHit || oHit.distance < sHit.distance - 1e-4) {
          embedded++;
          const pen = sHit ? sHit.distance - oHit.distance : far;
          if (pen > depth) depth = pen;
        }
      }
      // 体内包覆（≥22 向有他面=封闭体内）按全嵌 26 向 / 1m 深计
      if (enclosed >= 22) return { count: this._penDirs.length, depth: 1.0 };
      return { count: embedded, depth };
    } finally {
      this.raycaster.far = far0;
      for (const m of mats) m.side = THREE.FrontSide;
    }
  }
  meshPenetrates(mesh, excludeId = null, isDynamic = false) {
    return this._embedStats(mesh, this._probeOthers(mesh, excludeId, isDynamic)).count;
  }
  meshPenetrationDepth(mesh, excludeId = null, isDynamic = false) {
    return this._embedStats(mesh, this._probeOthers(mesh, excludeId, isDynamic)).depth;
  }

  // 运行态抓取拾取（层 2）：射线找最近可见实体网格，命中返回 {id, point:[x,y,z]}
  pickDynamic(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const roots = [];
    for (const o of this.scene.children) {
      if (o.userData && o.userData.entityId && o.visible) roots.push(o);
    }
    const hits = this.raycaster.intersectObjects(roots, true);
    if (!hits.length) return null;
    const h = hits[0];
    let o = h.object;
    while (o && !o.userData.entityId) o = o.parent;
    return o ? { id: o.userData.entityId, point: [h.point.x, h.point.y, h.point.z] } : null;
  }

  // ============ 自由搭建直接拖拽（U-03） ============
  // 优先级：实体上左键拖 = 平移实体；gizmo 手柄仍归 TransformControls；
  // Alt+左键 / 中键 / 右键 / 空白处（含地面）拖 = 相机。Ctrl/Meta+直拖 = 纯垂直升降。
  gizmoAxisAt(clientX, clientY) {
    if (!this.gizmo || !this.gizmo.object || this.gizmo.enabled === false) return null;
    const picker = this.gizmo._gizmo && this.gizmo._gizmo.picker
      ? this.gizmo._gizmo.picker[this.gizmo.mode]
      : null;
    if (!picker) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(picker, true);
    return hits.length ? hits[0].object.name : null;
  }

  _directDragTarget(e) {
    if (e.button !== 0 || e.altKey) return null;   // Alt+左键显式保留给 orbit
    if (this.gizmoEnabled === false || this.boxSelectMode || this._ghostFollow) return null;
    if (this._fly && this._fly.on) return null;
    if (this.gizmo && this.gizmo.dragging) return null;
    const gizmoAxis = this.gizmoAxisAt(e.clientX, e.clientY);
    // 手柄手势不劫持；但 translate 的 XYZ 中心picker与「抓物体本体」在视觉上重叠，
    // 直拖优先于这个隐形自由平面柄（箭头/平面柄仍完整保留给 TransformControls）。
    if (gizmoAxis && !(this.gizmo.mode === 'translate' && gizmoAxis === 'XYZ')) return null;
    const hit = this.pickDynamic(e.clientX, e.clientY);
    if (!hit) return null;
    const bind = this._bindLookup ? this._bindLookup(hit.id) : null;
    if (!bind || !bind.mesh || !bind.entity) return null;
    // 地面铺满「空白处」：若可拖会让用户几乎无处 orbit。地面保留为相机/点选空白语义。
    if (bind.entity.type === 'ground') return null;
    if (bind.mesh.userData.locked || bind.entity.locked) return null;
    return { hit, bind, mesh: bind.mesh };
  }

  _suspendGizmoForAltOrbit() {
    if (!this.gizmo || !this.gizmo.enabled || this._altGizmoSuspend) return;
    this.gizmo.enabled = false;   // TransformControls 不识别 Alt；悬挂一轮，Alt+左键才能稳定落到 OrbitControls
    this._altGizmoSuspend = true;
    this.markDirty();
    const restore = () => {
      window.removeEventListener('pointerup', restore, true);
      window.removeEventListener('pointercancel', restore, true);
      this._altGizmoSuspend = false;
      if (this.gizmo) {
        this.gizmo.enabled = this.gizmoEnabled !== false && !!this.gizmo.object;
        this.markDirty();
      }
    };
    window.addEventListener('pointerup', restore, true);
    window.addEventListener('pointercancel', restore, true);
  }

  _onDirectPointerDown(e) {
    if (e.button === 0 && e.altKey) {
      this._suspendGizmoForAltOrbit();
      return;   // 不 stopPropagation：Alt+左键明确归相机
    }
    const target = this._directDragTarget(e);
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();   // 容器捕获级：先于 OrbitControls/TransformControls 独占本轮手势

    const mesh = target.mesh;
    const grabPoint = new THREE.Vector3(target.hit.point[0], target.hit.point[1], target.hit.point[2]);
    const startPos = mesh.position.clone();
    const horizNormal = new THREE.Vector3(0, 1, 0);
    const vertNormal = this.camera.getWorldDirection(new THREE.Vector3());
    vertNormal.y = 0;
    if (vertNormal.lengthSq() < 1e-8) vertNormal.set(0, 0, 1);
    vertNormal.normalize();
    // 拖拽平面统一过物体中心（而不是表面命中点）：球顶/侧面的命中高度不会让
    // 「屏幕上拖到某点」产生额外纵深偏移；起点交点差值保留，物体不会在 pointerdown 瞬跳。
    const planePoint = startPos.clone();
    const h0 = this.rayOnPlane(e.clientX, e.clientY, horizNormal, planePoint);
    const v0 = this.rayOnPlane(e.clientX, e.clientY, vertNormal, planePoint);
    const horizStart = h0 ? new THREE.Vector3(h0[0], h0[1], h0[2]) : grabPoint.clone();
    const vertStart = v0 ? new THREE.Vector3(v0[0], v0[1], v0[2]) : grabPoint.clone();
    const wasSelected = (this.highlightIds || []).includes(target.hit.id);
    this._directDrag = {
      id: target.hit.id,
      mesh,
      pointerId: e.pointerId,
      startClient: [e.clientX, e.clientY],
      startPos,
      planePoint,
      horizStart,
      vertStart,
      horizNormal,
      vertNormal,
      moved: false,
      controlsEnabled: this.controls.enabled,
      additive: e.shiftKey === true,
      wasSelected,
    };
    try { this.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* 捕获失败不致命：window 监听兜底 */ }
    this.controls.enabled = false;
    this.renderer.domElement.style.cursor = 'grabbing';

    // 明确 pointerdown 才改变 selection（hover 永远不会）；直拖与点选共用同一选择入口。
    // 例外：Shift+已选体若在原地点击，可能是「从多选移除」——延迟到未拖动的 release 再切换，
    // 避免刚开始拖动就把自己的 gizmo/选择态撤掉。
    if (this.cb.onSelect && !(e.shiftKey === true && wasSelected)) this.cb.onSelect(target.hit.id, e.shiftKey === true);
    if (this.cb.onDirectDragStart) this.cb.onDirectDragStart(target.hit.id);
  }

  _onDirectPointerMove(e) {
    const d = this._directDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    if ((e.buttons & 1) === 0) return;
    const dx = e.clientX - d.startClient[0], dy = e.clientY - d.startClient[1];
    if (!d.moved && dx * dx + dy * dy <= 16) return;   // 4px 死区：点击选择不判成拖动
    d.moved = true;

    // 默认在过物体中心的水平面内平移（XZ）；Ctrl/Meta 切换为纯垂直（Y）。
    const vertical = e.ctrlKey || e.metaKey;
    const normal = vertical ? d.vertNormal : d.horizNormal;
    const startHit = vertical ? d.vertStart : d.horizStart;
    const p = this.rayOnPlane(e.clientX, e.clientY, normal, d.planePoint);
    if (!p) return;
    _ddDelta.set(p[0] - startHit.x, p[1] - startHit.y, p[2] - startHit.z);
    if (vertical) { _ddDelta.x = 0; _ddDelta.z = 0; }
    else { _ddDelta.y = 0; }
    _ddPos.copy(d.startPos).add(_ddDelta);
    if (this.snap) {
      // 与网格 gizmo 的 0.1m 档一致；端点/表面/中心吸附仍在释放提交时统一修正。
      if (vertical) _ddPos.y = Math.round(_ddPos.y / 0.1) * 0.1;
      else {
        _ddPos.x = Math.round(_ddPos.x / 0.1) * 0.1;
        _ddPos.z = Math.round(_ddPos.z / 0.1) * 0.1;
      }
    }
    d.mesh.position.copy(_ddPos);
    this.markDirty();
    if (this.cb.onDirectDragLive) this.cb.onDirectDragLive(d.id, d.mesh);
  }

  _onDirectPointerUp(e) {
    const d = this._directDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    this._finishDirectDrag(false);
  }

  _onDirectPointerCancel(e) {
    const d = this._directDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    this._finishDirectDrag(true);
  }

  cancelDirectDrag() {
    if (!this._directDrag) return false;
    this._finishDirectDrag(true);
    return true;
  }

  _finishDirectDrag(cancel) {
    const d = this._directDrag;
    if (!d) return;
    this._directDrag = null;
    try { this.renderer.domElement.releasePointerCapture(d.pointerId); } catch { /* 已释放/未捕获 */ }
    this.controls.enabled = d.controlsEnabled && !(this.gizmo && this.gizmo.dragging) && !(this._fly && this._fly.on);
    this.renderer.domElement.style.cursor = '';
    if (cancel) {
      d.mesh.position.copy(d.startPos);
      this.markDirty();
      if (this.cb.onDirectDragEnd) this.cb.onDirectDragEnd(d.id);
      return;
    }
    const moved = d.moved && d.mesh.position.distanceToSquared(d.startPos) > 1e-10;
    if (!d.moved && d.additive && d.wasSelected && this.cb.onSelect) this.cb.onSelect(d.id, true);   // Shift 点已选体=移出多选
    // 只在真拖过且位置有变时提交一次历史；普通点击只保留 pointerdown 选择，不产生 undo 噪声。
    if (moved && this.cb.onDirectDragCommit) this.cb.onDirectDragCommit(d.id, d.mesh);
    if (this.cb.onDirectDragEnd) this.cb.onDirectDragEnd(d.id);
  }

  // 世界点 → 屏幕像素（测试/调试投影用）
  screenPosOf(x, y, z) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return [(v.x + 1) / 2 * r.width + r.left, (-v.y + 1) / 2 * r.height + r.top];
  }

  // 指针射线与平面（normal, point）求交 → 世界坐标拖拽目标
  rayOnPlane(clientX, clientY, normal, planePt) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const denom = this.raycaster.ray.direction.dot(normal);
    if (Math.abs(denom) < 1e-6) return null;
    const t = planePt.clone().sub(this.raycaster.ray.origin).dot(normal) / denom;
    if (t <= 0) return null;
    const p = this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, t);
    return [p.x, p.y, p.z];
  }

  setSelected(mesh) {
    // 兼容旧单选接口：委托 setHighlights（mesh 为空=清空）
    this.setHighlights(mesh ? [mesh.userData.entityId] : []);
  }

  setHighlights(ids) {
    for (const h of this._highlights) {
      this.scene.remove(h);
      h.geometry.dispose();
    }
    this._highlights = [];
    let mainMesh = null;
    for (const id of ids) {
      const bind = this._bindLookup && this._bindLookup(id);
      // No selection box around an all-space field or a spring picture that vanishes on release.
      if (!bind || !bind.mesh || bind.entity?.pointPairField || bind.entity?.params?.recoilContact) continue;
      const main = id === ids[ids.length - 1];
      const h = new THREE.BoxHelper(bind.mesh, main ? ACCENT : 0x64748b);
      h.material.transparent = true;
      h.material.opacity = main ? 0.65 : 0.4;
      this.scene.add(h);
      this._highlights.push(h);
      mainMesh = bind.mesh;
    }
    if (mainMesh && this.gizmoEnabled !== false && this.gizmoMode) {
      this.gizmo.attach(mainMesh);
      this.gizmo.enabled = true;
    } else {
      this.gizmo.detach();
      this.gizmo.enabled = false;
    }
    this.selectedMesh = mainMesh || null;
    this.highlightIds = ids;
    this.markDirty();
  }

  refreshHighlight() {
    for (const h of this._highlights) h.update();
  }

  setGizmoMode(mode) {
    this.gizmoMode = mode;
    this.markDirty();
    // 缩放模式语义=均匀视觉缩放：r186 的 showX/Y/Z=false 会连中心 XYZ 手柄一起隐藏（按名字
    // 联动过滤，实测抓不到手柄），所以轴向手柄保留、松手提交时在 applyGizmoToEntity 统一
    // 均匀化+钳制——拖拽过程中的瞬时异形是可见预览，落点状态总是合理值。
    if (this.selectedMesh && this.gizmoEnabled !== false) {
      this.gizmo.setMode(mode);
      this.gizmo.attach(this.selectedMesh);
      this.gizmo.enabled = true;
    }
  }

  // ============ 自由视角漫游（U-FLY，用户点单：WASD 移动+鼠标转视角+按钮切换） ============
  // OrbitControls 是绕目标点的轨道相机；漫游=第一人称：键持续按住平移、左键拖拽转头。
  // 开启时接管相机（workbench tick 见 updateFly 返回值），gizmo 挂起、Esc/再点按钮退出。
  setFlyMode(on) {
    if (!!this._fly?.on === on) return;
    if (on) {
      const eul = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this._fly = {
        on: true, yaw: eul.y, pitch: eul.x, keys: new Set(), _last: 0,
        speed: Math.min(20, Math.max(0.8, this.camera.position.distanceTo(this.controls.target) * 1.1)),
      };
      this.controls.enabled = false;
      this.setGizmoEnabled(false);
      if (!this._flyKeyDn) {
        this._flyKeyDn = (ev) => this._flyKey(ev, true);
        this._flyKeyUp = (ev) => this._flyKey(ev, false);
        this._flyPtrDn = (ev) => { if (ev.button !== 0) return; this._flyDrag = true; try { this.renderer.domElement.setPointerCapture(ev.pointerId); } catch { /* 捕获失败不致命 */ } };
        this._flyPtrMv = (ev) => this._flyLook(ev);
        this._flyPtrUp = () => { this._flyDrag = false; };
      }
      window.addEventListener('keydown', this._flyKeyDn);
      window.addEventListener('keyup', this._flyKeyUp);
      const el = this.renderer.domElement;
      el.addEventListener('pointerdown', this._flyPtrDn);
      window.addEventListener('pointermove', this._flyPtrMv);
      window.addEventListener('pointerup', this._flyPtrUp);
    } else {
      this._fly.on = false;
      this.controls.enabled = true;
      this.setGizmoEnabled(true);
      window.removeEventListener('keydown', this._flyKeyDn);
      window.removeEventListener('keyup', this._flyKeyUp);
      const el = this.renderer.domElement;
      el.removeEventListener('pointerdown', this._flyPtrDn);
      window.removeEventListener('pointermove', this._flyPtrMv);
      window.removeEventListener('pointerup', this._flyPtrUp);
      // 回轨道模式：目标点放到视线前方 3m，衔接自然
      this.controls.target.copy(this.camera.position).add(
        new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).multiplyScalar(3));
    }
    this.markDirty();
    if (this.onFlyChange) this.onFlyChange(on);
  }

  _flyKey(ev, down) {
    const fly = this._fly;
    if (!fly || !fly.on) return;
    if (ev.code === 'Escape') { this.setFlyMode(false); return; }
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (!FLY_CODES.has(ev.code)) return;
    ev.preventDefault();
    if (down) fly.keys.add(ev.code); else fly.keys.delete(ev.code);
  }

  _flyLook(ev) {
    const fly = this._fly;
    if (!fly || !fly.on || !this._flyDrag) return;
    fly.yaw -= (ev.movementX || 0) * 0.0032;
    fly.pitch = Math.max(-1.45, Math.min(1.45, fly.pitch - (ev.movementY || 0) * 0.0032));
    this.camera.rotation.set(fly.pitch, fly.yaw, 0, 'YXZ');
    this.markDirty();
  }

  // 每帧由 workbench tick 调用：返回 true=漫游态已驱动相机（跳过 controls.update 防阻尼打架）
  updateFly() {
    const fly = this._fly;
    if (!fly || !fly.on) return false;
    const now = performance.now();
    const dt = Math.min(0.05, (now - (fly._last || now)) / 1000);
    fly._last = now;
    this.camera.rotation.set(fly.pitch, fly.yaw, 0, 'YXZ');
    const f = fly.keys.has('KeyW') ? 1 : (fly.keys.has('KeyS') ? -1 : 0);
    const r = fly.keys.has('KeyD') ? 1 : (fly.keys.has('KeyA') ? -1 : 0);
    const u = fly.keys.has('KeyE') ? 1 : (fly.keys.has('KeyQ') ? -1 : 0);
    if (f || r || u) {
      const sp = fly.speed * (fly.keys.has('ShiftLeft') || fly.keys.has('ShiftRight') ? 2.5 : 1);
      const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(fly.pitch, fly.yaw, 0, 'YXZ'));
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      this.camera.position.addScaledVector(dir, f * sp * dt);
      this.camera.position.addScaledVector(right, r * sp * dt);
      this.camera.position.y += u * sp * dt;
      this.markDirty();
    }
    return true;
  }

  setGizmoEnabled(on) {
    this.gizmoEnabled = on;
    if (!on) this.clearHover();   // hover 是临时反馈；编辑入口关掉后不得残留成“像选中”的框
    this.markDirty();
    if (!on || !this.selectedMesh) {
      this.gizmo.detach();
      this.gizmo.enabled = false;
    } else {
      this.gizmo.attach(this.selectedMesh);
      this.gizmo.enabled = true;
    }
  }

  setSnap(on) {
    this.snap = on;
    this.gizmo.setTranslationSnap(on ? 0.1 : null);
    this.gizmo.setRotationSnap(on ? THREE.MathUtils.degToRad(15) : null);
  }

  // ============ 单位标尺动态刻度：按档位重建网格（1 格 = step 米，总覆盖 20m 不变） ============
  setGridScale(step) {
    if (this._gridStep === step) return;
    this._gridStep = step;
    this._rebuildGrid(step);
    this.markDirty();
  }

  // 双频网格（UI 审计 U1）：单层 0.85 不透明度在 0.1m 档=200 条线，掠射角下摩尔条纹把
  // 地面糊成瓦楞钢；拆细格(op .30)+主格(op .52)两层。细格只在步距 ≥0.25m 渲染（密距档
  // 留 0.5m 主格承担参照，读数签仍报真实测量步距）；步距 5m 时主格超地界不画。
  _rebuildGrid(step) {
    for (const k of ['_grid', '_gridMajor']) {
      const g = this[k];
      if (g) {
        this.scene.remove(g);
        g.geometry.dispose();
        g.material.dispose();
        this[k] = null;
      }
    }
    const SIZE = 20;
    if (step >= 0.25) {
      const minor = new THREE.GridHelper(SIZE, Math.round(SIZE / step), 0xdad6cd, 0xdad6cd);
      minor.material.transparent = true;
      minor.material.opacity = 0.58;
      minor.visible = this._gridOn !== false;
      this.scene.add(minor);
      this._grid = minor;
    }
    const majorStep = step * 5;
    if (majorStep <= SIZE) {
      const major = new THREE.GridHelper(SIZE, Math.max(4, Math.round(SIZE / majorStep)), 0xa6a196, 0xa6a196);
      major.material.transparent = true;
      major.material.opacity = 0.46;
      major.visible = this._gridOn !== false;
      this.scene.add(major);
      this._gridMajor = major;
    }
  }

  gridInfo() {
    return { step: this._gridStep || 1, divisions: Math.round(20 / (this._gridStep || 1)) };
  }

  // gizmo/直拖后把 mesh 变换写回（由 workbench 调用，负责文档与历史）
  applyGizmoToEntity(entity, mode = this.gizmoMode) {
    if (!this.selectedMesh || !entity) return;
    entity.transform.pos = this.selectedMesh.position.toArray().map((v) => +v.toFixed(4));
    entity.transform.rot = [
      +this.selectedMesh.rotation.x.toFixed(4),
      +this.selectedMesh.rotation.y.toFixed(4),
      +this.selectedMesh.rotation.z.toFixed(4),
    ];
    // 缩放模式：把视觉缩放写进文档（runtime 重建时会应用），均匀化+钳制到教学合理区间。
    // 语义：只改视觉网格——碰撞体/质量/转动惯量不变（检查器有标注）。
    if (mode === 'scale') {
      const s = this.selectedMesh.scale;
      const avg = (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3 || 1;
      const k = +Math.min(4, Math.max(0.25, avg)).toFixed(3);
      entity.transform.scale = [k, k, k];
      this.selectedMesh.scale.set(k, k, k);
    }
  }

  // ============ 相机 ============
  focus(mesh) {
    if (!mesh) return;
    this._poseAnim = null;   // 程序化聚焦=用户意图：打断飞行动画
    this._zoomTarget = null;
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());
    const size = Math.max(box.getSize(new THREE.Vector3()).length(), 0.25);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, Math.max(size * 2.4, 1.0));
    this.controls.update();
  }

  resetView() {
    this._poseAnim = null;   // 同 setViewPreset：打断动画
    this._breathe = null;
    this._focusAnim = null;
    this._zoomTarget = null;
    this.camera.position.set(3.4, 2.6, 5.2);
    this.controls.target.set(0, 0.5, 0);
    this.controls.update();
  }

  setViewPreset(p) {
    // 程序化视角=用户意图：打断取景/飞行/缩放动画（否则 flyToPose 会把视角拽回去——p29 回归）
    this._poseAnim = null;
    this._breathe = null;
    this._focusAnim = null;
    this._zoomTarget = null;
    const t = this.controls.target;
    const d = this.camera.position.distanceTo(t);
    const dirs = {
      top: [0, 1, 0.0001], front: [0, 0.12, 1], side: [1, 0.12, 0.0001],
    };
    const dir = new THREE.Vector3(...dirs[p]).normalize();
    this.camera.position.copy(t).addScaledVector(dir, d);
    this.controls.update();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!(w > 0 && h > 0)) return;
    if (this.camera.isPerspectiveCamera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    } else if (this._orthoCam) {
      // 正交相机按新纵横比重建 frustum（视野高保持切换时的 6，与 toggleProjection 一致）
      const ar = w / h;
      this._orthoCam.left = -3 * ar;
      this._orthoCam.right = 3 * ar;
      this._orthoCam.top = 3;
      this._orthoCam.bottom = -3;
      this._orthoCam.updateProjectionMatrix();
    }
    this.renderer.setSize(w, h);
    this.markDirty();
  }

  // ============ O-005 接触阴影贴片（明确的 decal 降级，不自称 SSAO） ============
  _contactShadowTexture(size) {
    const key = `radial-${size}`;
    if (this._contactShadowTextures.has(key)) return this._contactShadowTextures.get(key);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size * 2 - 1, ny = (y + 0.5) / size * 2 - 1;
      const d = Math.min(1, Math.hypot(nx, ny));
      const core = Math.pow(Math.max(0, 1 - d), 1.55);
      const a = Math.round(255 * Math.min(0.82, core * 0.86));
      const i = (y * size + x) * 4;
      img.data[i] = 0; img.data[i + 1] = 0; img.data[i + 2] = 0; img.data[i + 3] = a;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 1;
    this._contactShadowTextures.set(key, tex);
    return tex;
  }

  _casterShape(bind) {
    const e = bind.entity, p = e.params || {}, s = bind.mesh.scale || { x: 1, y: 1, z: 1 };
    const ax = Math.abs(s.x || 1), ay = Math.abs(s.y || 1), az = Math.abs(s.z || 1);
    if (e.type === 'sphere' || e.type === 'celestial') {
      const r = (p.radius || 0.15) * Math.max(ax, az);
      return { w: r * 1.62, d: r * 1.62, halfH: (p.radius || 0.15) * ay };
    }
    if (e.type === 'box') {
      return {
        w: Math.max(0.08, (p.sx || 0.3) * ax * 1.02),
        d: Math.max(0.08, (p.sz || 0.3) * az * 1.02),
        halfH: (p.sy || 0.3) * ay * 0.5,
      };
    }
    if (e.type === 'cylinder') {
      const r = (p.radius || 0.12) * Math.max(ax, az);
      return { w: r * 1.7, d: r * 1.7, halfH: (p.height || 0.3) * ay * 0.5 };
    }
    return { w: 0.24, d: 0.24, halfH: 0.12 };
  }

  // 支撑求解：水平 ground/box 顶面 + ramp 解析斜面。返回 item.point/item.normal/clearance。
  // box 支撑同时覆盖「木板承托滑块」；ramp 支撑覆盖球在斜面上的接触斑，不再只有地面水平近似。
  _fillContactSupport(bind, supports, item) {
    const obj = bind.mesh;
    let bestScore = Infinity;
    let found = false;
    for (const sb of supports) {
      if (!sb || sb === bind || !sb.mesh || !sb.entity) continue;
      const se = sb.entity, sp = se.params || {}, sm = sb.mesh;
      let localOk = false;
      if (se.type === 'ground' || se.type === 'box') {
        if (!(sp.sx > 0 && sp.sy > 0 && sp.sz > 0)) continue;
        _csP.copy(obj.position);
        sm.worldToLocal(_csP);
        const mx = sp.sx / 2 + 0.10, mz = sp.sz / 2 + 0.10;
        if (Math.abs(_csP.x) > mx || Math.abs(_csP.z) > mz) continue;
        _csSupportP.set(
          Math.max(-sp.sx / 2, Math.min(sp.sx / 2, _csP.x)),
          sp.sy / 2,
          Math.max(-sp.sz / 2, Math.min(sp.sz / 2, _csP.z)),
        );
        sm.localToWorld(_csSupportP);
        _csN.set(0, 1, 0).applyQuaternion(sm.quaternion).normalize();
        localOk = true;
      } else if (se.type === 'ramp') {
        const L = sp.length || 1.6, H = sp.height || 0.8, W = sp.width || 0.5;
        _csP.copy(obj.position);
        sm.worldToLocal(_csP);
        if (Math.abs(_csP.x) > L / 2 + 0.10 || Math.abs(_csP.z) > W / 2 + 0.10) continue;
        const lx = Math.max(-L / 2, Math.min(L / 2, _csP.x));
        const lz = Math.max(-W / 2, Math.min(W / 2, _csP.z));
        const sy = H * (0.5 - lx / L);   // wedge 顶面：(-L/2,H) → (+L/2,0)
        _csSupportP.set(lx, sy, lz);
        sm.localToWorld(_csSupportP);
        _csN.set(H, L, 0).normalize().applyQuaternion(sm.quaternion).normalize();
        localOk = true;
      }
      if (!localOk) continue;
      _csP.copy(obj.position).sub(_csSupportP);
      const centerDist = _csP.dot(_csN);
      const clearance = centerDist - item.shape.halfH;
      if (centerDist < -0.03 || clearance < -0.075 || clearance > 0.82) continue;
      const score = Math.max(0, clearance) + (se.type === 'ramp' ? 0 : 0.002);
      if (score < bestScore) {
        bestScore = score;
        item.point.copy(_csSupportP);
        item.normal.copy(_csN);
        item.clearance = clearance;
        found = true;
      }
    }
    if (!found) {
      // 没有显式地面实体的教学场景仍落到工作台 y=0；高度衰减会让高空滑轮/天体自然无斑
      item.point.set(obj.position.x, 0, obj.position.z);
      item.normal.set(0, 1, 0);
      item.clearance = obj.position.y - item.shape.halfH;
      if (item.clearance < -0.075 || item.clearance > 0.82) return false;
    }
    return true;
  }

  _contactShadowItem() {
    const n = this._contactShadowItemCursor++;
    if (!this._contactShadowItems[n]) {
      this._contactShadowItems[n] = {
        mesh: null, bind: null, shape: null, point: new THREE.Vector3(), normal: new THREE.Vector3(),
        clearance: 0, opacity: 0, w: 0, d: 0,
      };
    }
    return this._contactShadowItems[n];
  }

  updateContactShadows() {
    const enabled = this._contactShadowUser == null ? this._qTier > 0 : this._contactShadowUser;
    const maxActive = enabled ? [0, 12, 24][this._qTier] : 0;
    let active = 0;
    if (maxActive > 0 && this._bindLookup && this.scene) {
      const supports = [];
      const casters = [];
      for (const root of this.scene.children) {
        const id = root.userData && root.userData.entityId;
        if (!id) continue;
        const bind = this._bindLookup(id);
        if (!bind || !bind.entity || bind.isLink || bind.interfaceOnly || !bind.mesh) continue;
        const e = bind.entity;
        if (e.visible === false) continue;
        if (e.type === 'ground' || e.type === 'box' || e.type === 'ramp') supports.push(bind);
        if (e.physics && e.physics.body === 'dynamic' && !e.params?.noCollide && !e.params?.deco
          && !['ground', 'ramp', 'track', 'curvedRamp', 'waveFloor', 'bowl', 'tank'].includes(e.type)) {
          casters.push(bind);
        }
      }
      this._contactShadowItemCursor = 0;
      for (const bind of casters) {
        const item = this._contactShadowItem();
        item.bind = bind; item.mesh = bind.mesh; item.shape = this._casterShape(bind);
        if (!this._fillContactSupport(bind, supports, item)) {
          item.opacity = 0;
          this._contactShadowItemCursor--;
          continue;
        }
        const clearance = Math.max(0, item.clearance);
        const contact = Math.exp(-clearance * 7.5);
        item.opacity = (this._qTier === 2 ? 0.34 : 0.27) * contact;
        if (item.opacity < 0.022) {
          item.opacity = 0;
          this._contactShadowItemCursor--;
          continue;
        }
        const grow = 1 + clearance * 0.55;
        item.w = item.shape.w * grow;
        item.d = item.shape.d * grow;
      }
      const itemCount = this._contactShadowItemCursor;
      const ordered = itemCount > maxActive
        ? this._contactShadowItems.slice(0, itemCount).sort((a, b) => b.opacity - a.opacity)   // 超出上限才分配小数组
        : this._contactShadowItems;
      active = Math.min(maxActive, itemCount);
      const texSize = [64, 128, 256][this._qTier];
      const tex = this._contactShadowTexture(texSize);
      if (!this._contactShadowGeo) this._contactShadowGeo = new THREE.PlaneGeometry(1, 1);
      while (this._contactShadowPool.length < active) {
        const mat = new THREE.MeshBasicMaterial({
          map: tex, transparent: true, depthWrite: false, depthTest: true,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        const patch = new THREE.Mesh(this._contactShadowGeo, mat);
        patch.renderOrder = 2;
        patch.userData.contactShadow = true;
        patch.frustumCulled = false;
        this.scene.add(patch);
        this._contactShadowPool.push(patch);
      }
      for (let i = 0; i < this._contactShadowPool.length; i++) {
        const patch = this._contactShadowPool[i];
        if (i >= active) { patch.visible = false; continue; }
        const item = ordered[i];
        patch.visible = true;
        patch.material.map = tex;
        patch.material.opacity = item.opacity;
        patch.position.copy(item.point).addScaledVector(item.normal, 0.0055);
        let yaw = 0;
        if (Math.abs(item.normal.y) > 0.65 && item.mesh && item.mesh.matrixWorld) {
          const me = item.mesh.matrixWorld.elements;
          yaw = Math.atan2(-me[2], me[0]);
        }
        _csAlign.setFromUnitVectors(_csZ, item.normal);
        _csYawQ.setFromAxisAngle(item.normal, yaw);
        patch.quaternion.copy(_csYawQ).multiply(_csAlign);
        patch.scale.set(item.w, item.d, 1);
      }
    } else {
      for (const patch of this._contactShadowPool) patch.visible = false;
    }
    this._contactShadowActive = active;
  }

  contactShadowState() {
    const enabled = this._contactShadowUser == null ? this._qTier > 0 : this._contactShadowUser;
    return {
      enabled, override: this._contactShadowUser, tier: this._qTier,
      active: this._contactShadowActive, pool: this._contactShadowPool.length,
      maxActive: enabled ? [0, 12, 24][this._qTier] : 0,
      textureSize: [64, 128, 256][this._qTier],
      implementation: 'shape-height-aware-decal-contact-shadow',
    };
  }

  setContactShadowsEnabled(on) {
    this._contactShadowUser = on == null ? null : !!on;
    this.markDirty();
    this.updateContactShadows();
    return this.contactShadowState();
  }

  ambientOcclusionState() {
    // O-005 第二批实评：本地 vendor/three/addons/postprocessing 只有 EffectComposer/
    // RenderPass/OutputPass/UnrealBloomPass 等，未携带上游 SSAOPass/GTAOPass 与对应 shader。
    // 从零移植不是“低成本接入”：它要求额外深度/法线 target、全屏 AO 与模糊 pass，并穿过
    // 本项目的脏帧停渲染/pixelRatio 降档路径。 contact decal 因此仍是本轮最终降级，
    // 但命名和状态都必须保持诚实——它不是 AO。
    return {
      status: 'not-implemented',
      implemented: false,
      addonAvailable: false,
      evaluated: ['SSAOPass', 'GTAOPass'],
      reason: 'local three addons do not vendor SSAO/GTAO; porting would add depth/normal+AO+blur fullscreen passes and dirty-frame/pixel-ratio integration cost beyond this closure batch',
      fallback: this.contactShadowState().implementation,
      fallbackIsAmbientOcclusion: false,
    };
  }

  lightingState() {
    const key = this._keyLight;
    return {
      shadowMapEnabled: !!(this.renderer && this.renderer.shadowMap.enabled),
      shadowMapType: this.renderer ? this.renderer.shadowMap.type : null,
      shadowMapSize: key ? key.shadow.mapSize.x : 0,
      shadowRadius: key ? key.shadow.radius : 0,
      blurSamples: key ? key.shadow.blurSamples : 0,
      shadowBias: key ? key.shadow.bias : 0,
      normalBias: key ? key.shadow.normalBias : 0,
      toneMapping: this.renderer ? this.renderer.toneMapping : null,
      toneMappingExposure: this.renderer ? this.renderer.toneMappingExposure : null,
      environmentIntensity: this.scene ? this.scene.environmentIntensity : null,
      background: this.scene && this.scene.background ? this.scene.background.getHex() : null,
      contact: this.contactShadowState(),
      ao: this.ambientOcclusionState(),
    };
  }

  _applyQualityProfile(tier) {
    const isSw = typeof navigator !== "undefined" && navigator.webdriver;
    const key = this._keyLight;
    const shadowSize = isSw ? [256, 384, 512][tier] : [512, 1024, 2048][tier];
    if (key) {
      if (key.shadow.mapSize.x !== shadowSize) {
        key.shadow.mapSize.set(shadowSize, shadowSize);
        if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
      }
      key.shadow.radius = [0.9, 1.7, 2.6][tier];
      key.shadow.blurSamples = [4, 8, 12][tier];
    }
    setMaterialQuality(tier, this.renderer);
    this.updateContactShadows();
  }

  // ============ 画质档（PL-56/58 自适应降档的唯一入口） ============
  // O-005 后统一控制：阴影贴图/PCF 柔化采样、画布 pixelRatio、接触阴影贴片、
  // 程序化材质纹理真实分辨率与各向异性、玻璃/水透射 pass。几何与教学叠加层不降质。
  setQualityTier(tier) {
    tier = Math.max(0, Math.min(2, tier | 0));
    if (!this.renderer || this._qTier === tier) return;
    this._qTier = tier;
    this._applyQualityProfile(tier);
    const dpr = window.devicePixelRatio || 1;
    const pr = Math.max(1, Math.min(dpr, [1, 1.5, 2][tier]));
    if (this.renderer.getPixelRatio() !== pr) {
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    }
    this.markDirty();
  }

  qualityTier() { return this._qTier == null ? 2 : this._qTier; }

  // ============ 脏标记（静止帧跳过 GPU 渲染，PER-1） ============
  // 任何可能改变画面的事件都必须 markDirty()；controls/gizmo 在 init 里统一接线。
  // 保险丝：连续跳过最长 500ms——未知置脏源漏网时至多半秒旧画，不会冻结。
  markDirty() { this._dirty = true; }
  consumeDirty(now = performance.now()) {
    // live pointCharge 分叉不能等 500ms 保险丝才发现：consumeDirty 每帧都会跑，
    // 若 validator 翻转立即把本帧标脏；无仪表 validator 时只是两次小数组扫描，零分配。
    if (this._syncFieldInstrumentationLiveValidity()) this._dirty = true;
    if (this._dirty) { this._dirty = false; this._lastRenderAt = now; return true; }
    if (now - (this._lastRenderAt || 0) > 500) { this._lastRenderAt = now; return true; }
    return false;
  }

  render() {
    // controls.update() 由 workbench tick 每帧调用（脏帧与静止帧都要跑，保证阻尼收敛）；
    // 这里只做高亮盒跟随、仪表 live fail-closed 复核与 GPU 提交。
    this.refreshHighlight();
    this.updateContactShadows();
    this._syncFieldInstrumentationLiveValidity();
    this._syncFieldInstrumentationDomHint();
    this._syncDepthRange();
    this.renderer.render(this.scene, this.camera);
    // PL-50：HUD draw calls / 三角数（一次 render pass 的统计，读 info 不触发 GPU 工作）
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
  }
}

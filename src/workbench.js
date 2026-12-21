import { stagedSupportPose, stagedPlatePose,validateStaged,runStaged,example as stagedExample} from './engine/staged-track.mjs';
import { recoverVerifiedRamp, recoverVerifiedSpring, springRelationFault, supportSignature } from './engine/verified-support-repair.mjs';
import { sourceExplanation } from './engine/source-explanation.mjs';
// workbench.js — 工作台主体：文档状态机 + UI 接线
// 单一数据流：UI/Agent → 修改 doc → rebuild（编辑态）→ commit 历史 + 自动保存。
// 运行态只推进物理不重建；重置 = 从文档全量重建回初始态。
import * as THREE from 'three';
import * as registry from './engine/registry.js';
import {
  History, serializeDoc, deserializeDoc, cloneDoc, createEmptyDoc,
  getEntity, addEntity, removeEntity as docRemove, duplicateEntity, updateEntity, newId,
} from './engine/scene-doc.js';
import { Runtime, FIXED_H, attachRegistry, cartImpactParts } from './engine/runtime.js';
import { Viewport } from './engine/viewport.js';
import { hydrostaticSample, submergedVolume, tankLiquidBounds } from './engine/buoyancy.js';
import { recorder } from './engine/recorder.js';
// R7-A 战区教学跃迁纯函数层：A1 简报/A2a 代入行/A2d 变式/A3 时机检测/A4 节奏表
import { briefFromPlan, substitutionLine, deriveVariants, detectTurn, detectLeaveSurface,
  detectEquilibrium, detectSinkFloat, paceFor, sceneFamily, presetInquiryQuestion, idealSpringOscillator, findSpringCradle } from './engine/teaching.js';
import { parseFormulaNodes, drawMathTextFit } from './engine/math-notation.js';
import { getPreset, PRESETS, PRESET_CAMERA } from './engine/presets.js';
import { analyzeSceneAxes, planDirectorPose, nextTransitionBridge,
  calibrateTeachingTimeline, presetDirectorScript, pickSmartCardSlot,
  motionEnvelope, fitDistanceForBox, decideAtTipAction, classifyMotionRegime,
  createEndSentinel, updateEndSentinel, fitCameraDistanceForBox, rutherfordRadialInboundTime, rutherfordEventTimes } from './engine/director.js';
import { createMaterials, setMaterialQuality, materialQualityState } from './materials.js';
import { normalizeParse, planToOverrides, reviewComplementaryThrow, ballOnRamp, pointOnRampAtDistance } from './engine/parse-schema.js';
import { explainRun } from './engine/explain.js';
import { findCompoundPendulums,anglesFromTrail,measurePeriodFromAngles,pendulumAmplitudeModels,samplePendulumAmplitude } from './engine/compound-pendulum.js';
import { slopeGap, slopeContact } from './engine/motion-intent.js';
import { pressurePairSourceConflict, pressurePairBindingReview, linearDragPairSourceConflict, cradleSpringReview, pulleySourceConflict, rodPendulumSourceConflict, rodPendulumPairSourceConflict, rollingPairReview, pendulumAmplitudeReview, classCartImpactReview, cartRecoilSourceConflict, classLeverSourceConflict, classOrbitSourceConflict, pointChargePairSourceConflict, elevatorScaleSourceConflict, buoyantCubeSourceConflict, linearDragInitialConditionConflict, patchIntegrityIssues, textBuildMode } from './engine/plan-integrity.js';
import { findMassSpectrometerLayout, lineBoxEntryDistance, fieldBox } from './engine/em-mass-spec.js';
import { findCyclotronLayout, cyclotronTheory, measureCyclotronSeries, buildCyclotronEnergyReadout } from './engine/em-cyclotron.js';
import { analyzeElectricFieldInstrumentation, buildElectricFieldInstrumentationPlan } from './engine/em-field-instrumentation.js';
import { assessHelicalLayout, isHelicalCandidate, helicalTheory } from './engine/em-helical.js';
import { assessExbDriftLayout, exbDriftTheory, measureExbDriftSeries } from './engine/em-exb-drift.js';
import { assessMagneticMirrorLayout, magneticMirrorTheory, measureMagneticMirrorSeries, isMagneticBottleField, MAGNETIC_BOTTLE_KIND, validateMagneticBottleDefinition } from './engine/em-magnetic-bottle.js';
import { PARALLEL_PLATE_CAPACITOR_KIND, validateParallelPlateCapacitorDefinition, VACUUM_PERMITTIVITY, assessCapacitorLayout, deriveParallelPlateCapacitor, capacitorSceneMarked, isParallelPlateCapacitorField } from './engine/em-capacitor.js';
import { POINT_CHARGE_KIND, VACUUM_PERMITTIVITY_PC, validatePointChargeDefinition, assessRutherfordLayout, measureRutherfordScattering, rutherfordTheory } from './engine/em-point-charge.js';
import { findLeverTorqueAssemblies, analyzeLeverAssembly, compareLeverStation, classLeverWeld } from './engine/lever-torque.js';
import { analyzeRollingInertiaRace, rollingSlopeCoordinate, rollingRaceGeometry } from './engine/rolling-race.js';
import { analyzeRotationViz, buildRotationVisualState, buildRotationVisualItems, unwrapAngleStep } from './engine/rotation-viz.js';
import { auditStatic, auditMotion, summarize, rampGeomFromParams, patchBrief,
  auditVisualNdc, auditVisualCoverage, auditVisualFrame, auditVisualSubject, auditPhysicsCoarse,
  auditRenderPhysics, auditSupportContinuity, formatGivenFidelityValue,
  auditElectromagneticStatic, auditElectromagneticMotion, isCollisionFreeBorisItem } from './engine/agent-verify.js';
import { renderThumb } from './engine/thumbs.js';
import { TRACK_META } from './track-curve.js';
import { PerfMon } from './perfmon.js';
import { SoundEngine } from './sound.js';
import { JuiceFX } from './engine/juice.js';

const $ = (id) => document.getElementById(id);
// 图标钮文案只写 .lab span（直写 textContent 会抹掉内联 svg 图标）
const setBtnText = (id, txt) => {
  const b = $(id);
  if (!b) return;
  const lab = b.querySelector('.lab');
  (lab || b).textContent = txt;
};
const veil = $('veil'), veilStatus = $('veilStatus'), errbar = $('errbar');
veil.addEventListener('transitionend', () => { if (veil.classList.contains('gone')) veil.style.visibility = 'hidden'; });   // UI-586：退场后移出 AT 树

// PL-51 DOM 读数脏检查：textContent 只在文本真变时写（0.15s 节流后仍每帧比较，
// 但相同值零布局/零绘制提交——运行态读数是常驻 DOM 写入源）
function setTxt(el, s) {
  if (el && el.__t !== s) { el.__t = s; el.textContent = s; }
}
// 数学读数显式通道：只用于短公式/单位遥测，不替代全局 setTxt（散文与普通标签不走解析器）。
function setMathTxt(el, s) {
  if (el && el.__mathT !== s) { el.__mathT = s; renderSubLineEl(el, s); }
}
// 同口径的样式脏检查（守恒量条宽度/颜色是另一常驻样式写入源）
function setSt(el, prop, v) {
  const k = '__s' + prop;
  if (el && el[k] !== v) { el[k] = v; el.style[prop] = v; }
}

function setLoad(msg) { veilStatus.textContent = msg; }
// UI-503：场景名输入框多处赋值统一走这里，同步 title——长名截断时悬停可读全名
function setSceneNameInput(v) {
  const el = $('sceneName');
  el.value = v;
  el.title = v;
}
// UI-584：errbar 右端固定 × 钮，出错后可关不再只能刷新；UI-585：可见时 body.erropen 让 toast 下移避让
function showErr(msg) {
  $('errMsg').textContent = msg;
  errbar.style.display = 'flex';
  document.body.classList.add('erropen');
}
function hideErr() {
  errbar.style.display = 'none';
  document.body.classList.remove('erropen');
}
$('errClose').onclick = hideErr;
function fail(msg) {
  veilStatus.textContent = '加载失败：' + msg;
  veilStatus.classList.add('err');
  showErr(msg);
  veil.classList.remove('gone');
  veil.style.visibility = '';   // UI-586：重进可再次可见
  const retry = document.getElementById('btnVeilRetry');   // UI-13
  if (retry) retry.style.display = 'inline-block';
}
let toastTimer = 0;
let toastLastMsg = '', toastLastAt = 0;
// UI-581 长文案（「打开失败: …」「已导出 …csv」）1800ms 读不完 → 时长随字数，上限 4s
const toastMs = (msg) => 1800 + Math.min(2200, msg.length * 45);
function toast(msg, type) {
  const t = $('toast');
  const now = performance.now();
  // 同文案 1.2s 内重复触发（连点/连删）只续期不重弹，避免闪跳
  if (msg === toastLastMsg && now - toastLastAt < 1200) {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), toastMs(msg));
    toastLastAt = now;
    return;
  }
  toastLastMsg = msg; toastLastAt = now;
  t.textContent = msg;
  // UI-582 类型语义：ok/warn/err 左缘色条（缺省中性）；UI-583 已在显示时重放上浮入场，避免文字原地瞬换
  t.classList.toggle('ok', type === 'ok');
  t.classList.toggle('warn', type === 'warn');
  t.classList.toggle('err', type === 'err');
  if (t.classList.contains('on')) {
    t.classList.remove('on');
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('on')));
  } else {
    t.classList.add('on');
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('on'); toastLastMsg = ''; }, toastMs(msg));
}

// UI-589/616：帮助浮层统一开关——记 opener 关时还焦点、开时移焦入卡；? 与 F1 同走这里
let helpOpener = null;
function toggleHelp() {
  const h = $('helpOverlay');
  const opening = !h.classList.contains('on');
  h.classList.toggle('on', opening);
  if (opening) {
    helpOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    h.querySelector('.card').focus();
  } else if (helpOpener) {
    helpOpener.focus();
    helpOpener = null;
  }
}

// ============ 全局状态 ============
let doc = null;                 // 当前场景文档（唯一事实源）
let currentPresetId = null;     // 当前载入的内置预设 ID（匹配导演级预设剧本）
let selectedId = null;          // 主选中（gizmo/检查器对象）
let selectedIds = [];           // 多选集合（末位=主选中）
let mode = 'edit';              // edit | run
let paused = false;
let timeScale = 1;
let appReady = false;
const history = new History();
let playingQuestionSwitchInProgress = null;
let RAPIER, M, runtime, viewport;
let gizmoDragCtx = null;        // 拖拽实时碰撞会话（onGizmoDragStart 建档 / End 清档）
let swatchPreviews = null;      // 材质选择器预览 { key: dataURL }，异步生成完成前色块降级

const AUTOSAVE_KEY = 'mechanica.autosave.v1';

// ============ O-004 场景纪元与异步任务令牌（A-04 竞态防线） ============
// 单真源单调计数器：任何「整文档替换/世界重置」（applyDoc 系/resetSim/undo/redo）都使
// sceneEpoch +1。vivid 建场每一件、motionProbe 每一步、parse/patch/tutor 响应采纳前
// 都必须核对出发时的纪元/令牌——过期任务不得再写 doc/agentPlan/verify，不得执行
// play/reset/setParam，已在飞的 fetch 尽量 abort。webdriver 下 vivid/probe 退化为全同步
// 只是测试节奏巧合，真实浏览器里每个 await 都是竞态窗口，令牌是唯一诚实防线。
let sceneEpoch = 0;
let buildTokenSeq = 0;          // 建场实例序号发行器
let activeBuildToken = 0;       // 当前存活建场实例（同纪元后建压前建）
let sceneInstallPersistence = null;  // 逐件装配和自查是试装；只保存完成后的文档
let verifyRunSeq = 0;           // 自查运行序号发行器
let activeVerifyRunId = 0;      // 当前存活自查实例
const epochAborters = new Set();// 注册进场景纪元的 AbortController：换代即全部 abort（省 key 防覆写）
// 过期丢弃诊断计数：测试用它证明「令牌真的拦截过」，不是零延迟巧合
const staleStats = { buildSteps: 0, buildDrops: 0, probeChunks: 0, verifyDrops: 0, parseDrops: 0, patchDrops: 0, tutorDrops: 0, explainDrops: 0 };
// 测试钩子（仅 MECH.__setRaceHooks 注入；生产默认 null=原行为）：真实定时器延迟/探针分块，
// 让 webdriver 套件也能走出真实竞态窗口——token 检查逻辑与生产完全同源，不是平行实现。
const raceTestHooks = { vividDelayMs: null, probeChunk: null, probeDelayMs: null };
function bumpSceneEpoch() {
  document.getElementById('classroomBuildCue')?.dispatchEvent(new Event('classroom-build-cancel'));
  sceneEpoch++;
  invalidatePhotoEvidence();
  // 换代瞬间夭折所有注册航班：旧场景的解析/修订/导师响应对新场景毫无意义，早死省 key
  for (const ctl of [...epochAborters]) { try { ctl.abort('scene-switch'); } catch { /* 已 aborted */ } }
  epochAborters.clear();
  // 跨代的历史批次/挂起重建属于旧文档：立即摊平。批属主随后会在令牌检查处发现自己过期，
  // 走 abortHistoryBatch 平衡收场，绝不会把新场景文档错记账进「Agent 建场」条目。
  historyBatchDepth = 0;
  rebuildSuspend = 0;
}
function registerEpochAborter(ctl) { epochAborters.add(ctl); return ctl; }
function unregisterEpochAborter(ctl) { epochAborters.delete(ctl); }

// ============ 初始化 ============
(async function init() {
  try {
    setLoad('正在加载物理内核');
    RAPIER = await import('@dimforge/rapier3d-compat');
    await RAPIER.init();

    setLoad('正在初始化视口');
    viewport = new Viewport($('stage'), {
      onSelect: (id, additive) => selectEntity(id, additive),
      // 放置防穿模（用户需求）：ghost 跟随点的碰撞箱穿透探针（viewport 内节流），红色警示用
      ghostProbe: (pos, rotY) => {
        if (mode !== 'edit' || !viewport._ghostComponent) return false;
        const comp = viewport._ghostComponent;
        const isDynamic = comp.defaults.physics?.body === 'dynamic';
        return placementLiftFor(comp.id, comp.defaults.params, pos, rotY, null, isDynamic) !== 0;   // 原位被占=红
      },
      onBoxSelect: (ids) => {
        selectedIds = ids;
        selectedId = ids.length ? ids[ids.length - 1] : null;
        syncSelectionUI();
        if (ids.length) toast('框选 ' + ids.length + ' 个实体');
      },
      onGizmoCommit: () => commitMeshTransform(selectedId, viewport.gizmoMode),
      // 自由摆放实时碰撞（用户需求「自由摆放时就该有碰撞体积」）：拖拽全程钳制，
      // 不等提交才弹回——拖进坡体=贴着坡面滑/停住，旋转嵌入=抬升解算到贴面高度。
      onGizmoDragStart: () => beginTransformDrag(selectedId, viewport.gizmoMode),
      onGizmoLive: (gmode) => liveTransformDrag(gmode),
      onGizmoDragEnd: () => { gizmoDragCtx = null; },
      // 自由搭建直拖（实体本体左键拖拽）与 TransformControls 共用同一碰撞/提交通道：
      // start/live/end 管实时穿模钳制，commit 只在手势结束且位置真变时进 undo。
      onDirectDragStart: (id) => beginTransformDrag(id, 'translate'),
      onDirectDragLive: () => liveTransformDrag('translate'),
      onDirectDragCommit: (id) => commitMeshTransform(id, 'translate'),
      onDirectDragEnd: () => { gizmoDragCtx = null; },
    });
    await viewport.init();

    setLoad('正在加载材质库');
    M = await createMaterials();
    viewport.renderer.domElement.style.removeProperty('visibility');
    setMaterialQuality(qTier, viewport.renderer);   // O-005：启动即按当前 qTier 装贴图尺寸/透射档；切档由 viewport 单一入口接管
    // 材质选择器真材质预览（用户反馈「全是纯色图案」）：离屏渲 12 枚材质球，完成后就地
    // 替换目录色块；生成期/失败期保持色块降级，不阻塞主流程
    viewport.renderMaterialSwatches(M).then((map) => {
      swatchPreviews = map;
      refreshMaterialSwatches();
    }).catch((e) => console.warn('[workbench] 材质预览生成失败，保持色块:', e && e.message));

    setLoad('正在构建场景');
    runtime = new Runtime(RAPIER, M, viewport.scene);
    attachRegistry(runtime, registry);
    viewport.setBindLookup((id) => runtime.binds.get(id));
    viewport.setGhostFactory((c) => {
      try { return c.buildGeometry(c.defaults.params); } catch (e) { return null; }
    });
    viewport.setGhostSnapMode(snapMode);   // ghost 吸附档位与大纲吸附循环同源

    const saved = loadAutosave();
    currentPresetId = saved ? null : 'incline';
    doc = saved || getPreset('incline');
    applyEmVisualizationPrefs();
    if (saved) {
      setSceneNameInput(doc.name);
      queueMicrotask(() => toast(`已恢复上次会话：「${doc.name}」（${doc.entities.length} 实体）——重新开始请点「新建」`));
    }
    rebuildAll();
    // 只保留这次会话的起点，不复活上次会话的撤销/重做链。
    history.commit(() => serializeDoc(doc), saved?'已恢复的初始场景':'初始场景', historyContext());
    bindUI();
    bindRunGrab();
    juice = new JuiceFX(viewport.scene);
    setShake(juice.shakeOn);
    setPerfHud(false);
    setBuildMode(false);
    selectTab('agent');
    refreshAssumpPanel();
    activateSceneTutor(doc, { silent: true });
    setupVariantPanel();
    setupPoePanel(currentPresetId, doc);
    initPodium();
    initRightGrip();
    initGrpFolding();
    syncPodium();   // 启动静默待命：初始场景定律公式已备但不抢镜（auto 仅由推导事件触发）

    appReady = true;
    veil.classList.add('gone');
    tick();
  } catch (err) {
    appReady = false;
    console.error(err);
    const message = '课堂工作台初始化未完成（' + veilStatus.textContent + '）。物理播放和解析尚不可用。';
    fail(message);
    window.dispatchEvent(new CustomEvent('mechanica:startup-failed', {detail:message}));
  }
})();

// ============ gizmo/直拖共用的变换拖拽会话 ============
// TransformControls 与「按住实体本体直接拖」只是两种输入前端；碰撞钳制、吸附、提交、
// undo 历史必须走同一套语义，否则直拖会绕开自由摆放碰撞体积（或产生重复/不一致历史）。
function beginTransformDrag(id, dragMode) {
  gizmoDragCtx = null;
  if (mode !== 'edit') return;   // 运行/暂停态摆姿势保持 PL-14 语义（提交时只拦加深）
  const e = getEntity(doc, id);
  if (!e) return;
  const bind = runtime.binds.get(e.id);
  if (!bind || !bind.mesh) return;
  const mesh = bind.mesh;
  gizmoDragCtx = {
    id: e.id, mesh, mode: dragMode,
    lastGoodPos: mesh.position.clone(),
    lastGoodRot: mesh.rotation.clone(),
    // 出发即嵌入体（如预设贴坡球）：不比出发更深即可（逃逸自由）；干净出发：≤10mm 接触皮
    startDepth: entityPoseDepth(e.id, mesh.position.toArray()),
  };
}

function liveTransformDrag(gmode) {
  const ctx = gizmoDragCtx;
  if (!ctx || ctx.mode !== gmode) return;
  const mesh = ctx.mesh;
  const okDepth = Math.max(ctx.startDepth + 0.004, 0.01);
  if (gmode === 'translate') {
    const p = mesh.position;
    if (entityPoseDepth(ctx.id, p.toArray()) <= okDepth) { ctx.lastGoodPos.copy(p); return; }
    // 整步被挡→滑动分解：先保高度平移、再单轴，能滑就滑（贴墙滑动而非冻死）
    const lg = ctx.lastGoodPos;
    for (const [x, y, z] of [[p.x, p.y, lg.z], [p.x, lg.y, p.z], [lg.x, p.y, p.z], [p.x, lg.y, lg.z], [lg.x, p.y, lg.z], [lg.x, lg.y, p.z]]) {
      if (entityPoseDepth(ctx.id, [x, y, z]) <= okDepth) { p.set(x, y, z); ctx.lastGoodPos.set(x, y, z); return; }
    }
    p.copy(lg);
  } else if (gmode === 'rotate') {
    if (entityPoseDepth(ctx.id, mesh.position.toArray()) <= okDepth) {
      ctx.lastGoodPos.copy(mesh.position); ctx.lastGoodRot.copy(mesh.rotation); return;
    }
    // 旋转嵌入（如地上盒子绕 Z 转出棱角入地）：抬升到新姿态的贴面高度；抬无可抬回滚
    for (const lift of [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.7]) {
      const y = mesh.position.y + lift;
      if (entityPoseDepth(ctx.id, [mesh.position.x, y, mesh.position.z]) <= okDepth) {
        mesh.position.y = y;
        ctx.lastGoodPos.copy(mesh.position); ctx.lastGoodRot.copy(mesh.rotation);
        return;
      }
    }
    mesh.position.copy(ctx.lastGoodPos);
    mesh.rotation.copy(ctx.lastGoodRot);
  }
}

function syncFieldRegionTransform(e, dragMode = '') {
  if (!e || e.type !== 'field' || !e.params || !e.params.bounds) return;
  // center 与 transform.pos 同义：gizmo/方向键直写 transform 后回填机读中心。
  e.params.bounds.center = [...e.transform.pos];
  e.transform.rot = [0, 0, 0];   // 冻结 bounds 无朝向字段：盒区域世界轴对齐
  // 场区域的尺寸权威是 bounds.halfExtents（不是视觉 mesh.scale）。缩放 gizmo 的
  // 均匀视觉缩放在提交时折进 halfExtents 并复位 transform.scale，避免两套尺寸口径。
  if (dragMode === 'scale' && Array.isArray(e.transform.scale)) {
    const k = (Math.abs(e.transform.scale[0] || 1) + Math.abs(e.transform.scale[1] || 1) + Math.abs(e.transform.scale[2] || 1)) / 3 || 1;
    if (Math.abs(k - 1) > 1e-6) {
      e.params.bounds.halfExtents = e.params.bounds.halfExtents.map((v) => +(Math.min(500, Math.max(0.01, v * k))).toFixed(4));
    }
    e.transform.scale = [1, 1, 1];
  }
  e.params = registry.normalizeFieldComponentParams(e.params);
}

function commitMeshTransform(id, dragMode) {
  const e = getEntity(doc, id);
  if (!e) return;
  // 暂停态 gizmo 摆姿势（PL-14）：只写物理体不进文档/undo，重置回初始文档。
  // 挪动=只拦「加深穿透」：候选嵌入方向数 ≥ 当前才弹回——允许朝逃逸方向挪出
  // （授权式嵌入体否则被永久冻结，w1 A4c 实测）
  if (mode === 'run') {
    const bind = runtime.binds.get(id);
    if (bind && bind.mesh && bind.body) {
      const bt = bind.body.translation();
      const curN = entityPoseBlocked(id, [bt.x, bt.y, bt.z]);
      const candN = entityPoseBlocked(id, bind.mesh.position.toArray());
      if (candN > 0 && candN >= curN) {
        bind.mesh.position.set(bt.x, bt.y, bt.z);
        viewport.markDirty();
        toast('不能加深穿透：当前位已与物体重叠');
        return;
      }
      runtime.setLivePose(id, bind.mesh.position.toArray(), [bind.mesh.rotation.x, bind.mesh.rotation.y, bind.mesh.rotation.z]);
      renderInspector();   // UI-535：摆姿势/缩放后检查器读数行同步（此前只写 mesh，面板显示旧值与画面不符）
    }
    return;
  }
  // 平移释放时按当前吸附档位归位（endpoint/surface/center；grid 档由 gizmo/直拖拖动内建吸附）
  const bind = runtime.binds.get(e.id);
  if (dragMode === 'translate' && bind) applySnapToMesh(bind.mesh);
  // 放置防穿模的挪动延伸（用户需求）：释放位比出发位更深嵌入=弹回不提交（深度口径，
  // 与拖拽实时钳制同规则——方向数口径在贴坡等贴面场景会误杀合法贴停）。缩放模式跳过
  // （视觉缩放不改碰撞体/位姿，无穿模含义；弹回须还原 pos+rot+scale 全套，scale 残留
  // 不清会滚雪球成 ±1e7——w1 A4 实测）。
  if (bind && dragMode !== 'scale') {
    const curD = entityPoseDepth(e.id, e.transform.pos);
    const candD = entityPoseDepth(e.id, bind.mesh.position.toArray());
    if (candD > Math.max(curD + 0.004, 0.01)) {
      bind.mesh.position.fromArray(e.transform.pos);
      bind.mesh.rotation.set(...e.transform.rot);
      if (e.transform.scale) bind.mesh.scale.fromArray(e.transform.scale);
      viewport.markDirty();
      toast('不能加深穿透：当前位已与物体重叠');
      return;
    }
  }
  viewport.applyGizmoToEntity(e, dragMode);
  syncFieldRegionTransform(e, dragMode);
  rebuildAll();
  commitChange('移动 ' + e.name);
  renderInspector();
}

function loadAutosave() {
  try {
    const s = localStorage.getItem(AUTOSAVE_KEY);
    if (!s) return null;
    return deserializeDoc(s);
  } catch (e) {
    console.warn('[workbench] 自动保存不可用，忽略', e);
    return null;
  }
}
let _autosaveTimer = null;
let _autosaveWarned = false;   // O-004：自动保存失败降级提示（每段失败 streak 只报一次，恢复后清零重新武装）
function provisionalSceneInstall() {
  return sceneInstallPersistence?.epoch===sceneEpoch ||
    (stagedPending?.doc===doc&&stagedCanvas?.doc!==doc);
}
function writeAutosave() {
  try {
    localStorage.setItem(AUTOSAVE_KEY, serializeDoc(doc));
    _autosaveWarned = false;
    return true;
  } catch {
    if (!_autosaveWarned) {
      _autosaveWarned = true;
      toast('自动保存失败（浏览器存储不可用或已满）——刷新后本次改动将丢失，建议「保存」入库或导出 JSON 备份', 'warn');
    }
    return false;
  }
}
function autosave(immediate=false) {
  if(provisionalSceneInstall())return;
  // 只给同一合法文档尾沿防抖；回调不能把后来切入的试装场景写进旧槽。
  clearTimeout(_autosaveTimer);
  _autosaveTimer=null;
  if(immediate===true)return writeAutosave();
  const expected=doc;
  _autosaveTimer=setTimeout(()=>{
    _autosaveTimer=null;
    if(doc===expected&&!provisionalSceneInstall())writeAutosave();
  },300);
}

// ============ 文档变更主通道 ============
let historyBatchDepth = 0;   // Agent 建场批次：中间 commit 跳过入栈，结束时合并压一个终态快照（单 undo 单元）
let rebuildSuspend = 0;      // Agent 建场批内挂起全量重建：N 实体 N 次 Rapier 世界重建 → 批末一次（PER-5）

// preset provenance 是“从哪个内置实验载入/派生”的通道上下文，不是按实体形状反推的分类标签。
// 因而手工把 incline 改成质谱时绝不能把旧 provenance 继续挂在质谱文档上；这里用
// 数值无关的结构槽纹做兼容闸：组件集合/字段语义/开关键位一旦改变，provenance 立即清空。
// 小参数编辑（质量、场强、位置数值）仍视为同一预置实验的变体，不误清。
const _presetShapeCache = new Map();
function _shapeVal(v, key = '', refs = null) {
  if (Array.isArray(v)) return v.map((x) => _shapeVal(x, key, refs));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = _shapeVal(v[k], k, refs);
    return o;
  }
  if (typeof v === 'number') return '#';
  if (typeof v === 'string' && (refs?.has(v) || /(^id$|Id$|Ids$)/.test(key) || /EntityId$/.test(key))) return '<id-ref>';
  return v ?? null;
}
function presetStructuralShape(d) {
  const refs = new Set((d?.entities || []).map((e) => e.id));
  return JSON.stringify((d?.entities || []).map((e) => ({
    type: e.type || '', body: e.physics?.body || '',
    params: _shapeVal(e.params || {}, '', refs), physics: _shapeVal(e.physics || {}, '', refs),
    joints: (e.joints || []).map((j) => _shapeVal(j || {}, '', refs)).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    attach: Array.isArray(e.attach) ? e.attach.map((x) => (refs.has(x) ? '<id-ref>' : x)).sort() : [],
  })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
}
function canonicalPresetShape(id) {
  if (!_presetShapeCache.has(id)) {
    try { _presetShapeCache.set(id, presetStructuralShape(PRESETS[id]?.build?.() || null)); }
    catch { _presetShapeCache.set(id, null); }
  }
  return _presetShapeCache.get(id);
}
function presetProvenanceCompatible(id, d) {
  const shape = id ? canonicalPresetShape(id) : null;
  return !!(shape && shape === presetStructuralShape(d));
}
function syncPresetProvenance() {
  if (currentPresetId && !presetProvenanceCompatible(currentPresetId, doc)) currentPresetId = null;
}
function historyContext() {
  return { presetId: currentPresetId || null };
}
function restoreHistoryContext(meta) {
  // meta 缺省（旧会话快照）时宁可无 provenance，也不按形状冒认为某预置；
  // POE/教学仍由当前 doc 结构降级识别。
  currentPresetId = meta && typeof meta.presetId === 'string' && presetProvenanceCompatible(meta.presetId, doc)
    ? meta.presetId : null;
}

function commitChange(label) {
  markDirty();
  syncPresetProvenance();
  docEditRevision++;
  markTeachingInvalidIfSemantic();
  queueTeachingContentCheck();
  if (historyBatchDepth > 0) {
    if (!playingQuestionSwitchInProgress) { autosave(); saveSceneSnap(); }
    return;
  }
  history.commit(() => serializeDoc(doc), label, historyContext());
  autosave();
  saveSceneSnap();
  refreshHistoryButtons();
}
function beginHistoryBatch() { historyBatchDepth++; }
function endHistoryBatch(label) {
  historyBatchDepth = Math.max(0, historyBatchDepth - 1);
  if (historyBatchDepth === 0) {
    // 批内某些整文档操作（如 Agent 独立成题清场）直接写 doc、不经过 opUpdateEntity。
    // 批次仍是 teach-affecting commit 边界：批末本身也必须推进文档修订代，并按终态
    // 再对账一次，确保教学卡/POE 与单笔 commit 一样同步失效，不能把批首旧问句保留到 50ms 重算前。
    syncPresetProvenance();
    docEditRevision++;
    markTeachingInvalidIfSemantic();
    queueTeachingContentCheck();
    history.commit(() => serializeDoc(doc), label, historyContext());
    refreshHistoryButtons();
  }
}
// O-004：过期任务的历史批次只平衡深度、绝不记账——批内终态快照属于旧文档，
// 若照常 commit 会把新场景文档错记成「Agent 建场」条目（undo 即灾难）。
// 正常情况下深度已被 bumpSceneEpoch 摊平为 0，这里是防御性平衡。
function abortHistoryBatch() {
  historyBatchDepth = Math.max(0, historyBatchDepth - 1);
}

let strobeOn = false;
let _strobeLastT = -1;
let _strobeSeq = 0;
let stepHoldMode = false;
let _teachHolding = false;
let baselineRun = null;
let _runPeak = { maxV: 0, maxKe: 0, endV: 0, t: 0 };
const _varTrack = new Map();
let _varTrackLastT = -1;
let poeState = null;

function rebuildAll(rerenderInspector = true) {
  if (rebuildSuspend > 0) return;   // 批内挂起：suspendRebuild 收尾统一重建一次
  runtime.rebuild(doc);
  resetRecoilCurve();
  const oldPressureReadout=$('parseMeta')?.querySelector('[data-hydrostatic-readout]');
  if(oldPressureReadout)renderHydrostaticRows(oldPressureReadout);
  updateHydroProjectionReadout();
  updatePhotogateReadout();
  resetEmInstrumentation();   // 电磁仪表采样/几何都随世界纪元清零，绝不拼接旧轨迹
  syncAtwoodRopes();
  viewport._groundIds = new Set(doc.entities.filter((e) => e.type === 'ground').map((e) => e.id));   // R6-037：超大地面不主导自动取景（focusScene 切片用）
  if (juice) juice.clear();         // 瞬时 FX 与计数随场景换代清空
  _strobeLastT = -1;
  _strobeSeq = 0;
  _runPeak = { maxV: 0, maxKe: 0, endV: 0, t: 0 };
  _varTrack.clear();
  _varTrackLastT = -1;
  _envResetOnline();            // O-002：在线运动包络滑窗随世界重建清零（静态包络按 epoch 自动失效）
  viewport.clearStrobeGhosts();
  if (typeof clearVectorHud === 'function') clearVectorHud();
  viewport.markDirty();   // 全量重建=视觉必然变化（静止帧跳渲染必须感知）
  rotationBase = null; momentumBase = null; astroBase = null;   // 基准必须在初始态重采
  selectedIds = selectedIds.filter((x) => runtime.binds.has(x));
  if (selectedId && !selectedIds.includes(selectedId)) {
    selectedId = selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
  }
  viewport.setHighlights(selectedIds);
  refreshRotationVizPlan();
  renderOutline();
  if (rerenderInspector) renderInspector();
  updateSimbarStatic();
}

// 假设与修正记录面板（PHY-61）：折叠收口展示（点击展开，不堆大段灰字墙）
function refreshAssumpPanel() {
  const grp0 = document.getElementById('assumpGrp');
  const body = document.getElementById('assumpBody');
  const sum = document.getElementById('assumpSummary');
  const det = document.getElementById('assumpDetails');
  if (!grp0 || !body) return;
  const asm = (doc.meta && doc.meta.assumptions) || [];
  const cor = (doc.meta && doc.meta.corrections) || [];
  const total = asm.length + cor.length;
  if (!total) { grp0.style.display = 'none'; return; }
  grp0.style.display = 'block';
  if (sum) sum.textContent = `建模条件与物理假设（${total} 条，点击展开）`;
  if (det) det.open = false;
  body.innerHTML = '';
  const mk = (txt, dim) => {
    const d = document.createElement('div');
    d.textContent = txt;
    d.style.color = dim ? 'var(--faint)' : 'var(--dim)';
    body.appendChild(d);
  };
  for (const a of asm.slice(0, 6)) mk('假设: ' + a, false);
  for (const c of cor.slice(-4)) mk(`修正: ${c.field} ${c.from} → ${c.to}`, true);
}

let buildModeOn = false;
function syncGizmoVisibility() {
  if (!viewport) return;
  const allow = buildModeOn && mode === 'edit' && !(viewport._fly && viewport._fly.on);
  viewport.setGizmoEnabled(allow);
}
function syncSolverEmpty() {
  const se = $('solverEmpty');
  if (!se) return;
  const hasInfo = !!agentPlan
    || ($('tutorLaw') && $('tutorLaw').style.display !== 'none')
    || ($('parseResultGrp') && $('parseResultGrp').style.display !== 'none')
    || ($('verifyGrp') && $('verifyGrp').style.display !== 'none')
    || ($('explainGrp') && $('explainGrp').style.display !== 'none');
  se.style.display = hasInfo ? 'none' : 'block';
}
function setCopilotSeg(seg = 'build') {
  const wrap = $('agentWrap');
  if (wrap) wrap.setAttribute('data-seg', seg);
  for (const [id, key] of [['segBuild', 'build'], ['segDirect', 'direct'], ['segTutor', 'tutor']]) {
    const b = $(id);
    if (b) {
      b.classList.toggle('hot', key === seg);
      b.setAttribute('aria-selected', String(key === seg));
    }
  }
}
// 建场/自查闭环完成后进入导播段，并把「运行并生成解释」真实滚入可见区。
// 只改右栏渐进展示，不改任何导演/运镜逻辑。
function advanceCopilotToDirect() {
  setCopilotSeg('direct');
  requestAnimationFrame(() => {
    const grp = $('explainGrp');
    if (grp && grp.style.display !== 'none') grp.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}
function uncollapseSolver() {
  if (document.body.classList.contains('solver-collapsed')) {
    document.body.classList.remove('solver-collapsed');
    if ($('btnCollapseSolver')) $('btnCollapseSolver').textContent = '‹';
    if (viewport) viewport.markDirty();
  }
}
function setCinemaMode(on) {
  const next = typeof on === 'boolean' ? on : !document.body.classList.contains('cinema-mode');
  document.body.classList.toggle('cinema-mode', next);
  const bc = $('btnCinema');
  if (bc) bc.classList.toggle('hot', next);
  updateHydroProjectionReadout();
  if (viewport) {
    viewport.resize();
    viewport.markDirty();
    setTimeout(() => { viewport.resize(); viewport.markDirty(); }, 260);
  }
}
function setBuildMode(on) {
  buildModeOn = !!on;
  if (buildModeOn && document.body.classList.contains('cinema-mode')) setCinemaMode(false);
  document.body.classList.toggle('build-open', buildModeOn);
  if (buildModeOn) {
    // O-003/U-03 入口可发现性：首次展开搭建模式给一次性直拖手势提示
    try {
      if (!localStorage.getItem('mech.dragHint')) {
        localStorage.setItem('mech.dragHint', '1');
        setTimeout(() => toast('左键拖物体=水平移动 · Ctrl+拖=升降 · Alt/空白拖=转视角', 'ok'), 350);
      }
    } catch { /* 隐私模式 */ }
  }
  const b = $('btnToggleBuild');
  if (b) b.classList.toggle('hot', buildModeOn);
  if (!buildModeOn && $('tabInspector') && $('tabInspector').classList.contains('hot')) selectTab('agent');
  syncGizmoVisibility();
  if (viewport) {
    viewport.resize();
    viewport.markDirty();
    setTimeout(() => { viewport.resize(); viewport.markDirty(); }, 240);
  }
}
function toggleMoreTools(force) {
  const pop = $('moreToolsPop');
  const btn = $('btnMoreTools');
  if (!pop || !btn) return;
  const next = typeof force === 'boolean' ? force : !pop.classList.contains('on');
  if (next) {
    const r = btn.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - 332, r.left));
    pop.style.left = left + 'px';
    pop.style.right = 'auto';
  }
  pop.classList.toggle('on', next);
  btn.classList.toggle('hot', next);
  btn.setAttribute('aria-expanded', next ? 'true' : 'false');
}

// ============ O-003 讲台式版面：舞台安全区单真源 + 讲台/右栏面板状态机 ============
// 安全区定义：#stage 元素的实时包围盒。右栏/左栏/讲台均以 CSS alloc 变量「扣减法」布局
// （讲台停靠时 --podium-alloc 直接抬高 #stage 底边），因此舞台矩形本身就是无遮挡可见区。
// 任何面板开合/拖拽都必须调用 emitStageRect 回传导演/卡片系统（O-002 合同接口）。
function stageVisibleRect() {
  const stEl = $('stage');
  if (stEl) {
    const r = stEl.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }
  return { left: 0, top: 44, right: innerWidth, bottom: innerHeight - 46, width: innerWidth, height: innerHeight - 90 };
}
function emitStageRect() {
  const r = stageVisibleRect();
  window.dispatchEvent(new CustomEvent('mech:stagerect', { detail: { ...r } }));
  if (viewport) viewport.markDirty();
}

// ---------- 讲台（讲解台）：长公式/分步推导/误差对照宽排阅读 ----------
// 状态机：hidden（无内容或用户关闭）→ open（停靠展开，拖拽调高）⇄ folded（细条常驻）。
// 高度记忆 mech.podiumH；视图偏好记忆 mech.podiumView(open/folded)；关闭为会话级（新内容自动重开）。
let podiumState = 'hidden';
let podiumClosedByUser = false;
let sceneLawCache = null;   // activateSceneTutor 写入 { law, formula }，供讲台公式带复用

function podiumPrefH() {
  try {
    const v = Number(localStorage.getItem('mech.podiumH'));
    if (v >= 96 && v <= 480) return v;
  } catch { /* 隐私模式 */ }
  return 172;
}
function podiumViewPref() {
  try { return localStorage.getItem('mech.podiumView') === 'folded' ? 'folded' : 'open'; } catch { return 'open'; }
}
function applyPodiumState(next, opts = {}) {
  podiumState = next;
  const el = $('podium'), tab = $('podiumTab');
  document.body.classList.toggle('podium-open', next === 'open');
  document.body.classList.toggle('podium-folded', next === 'folded');
  if (el) el.style.display = (next === 'hidden') ? 'none' : 'flex';
  if (next === 'open') {
    const h = podiumPrefH();
    document.documentElement.style.setProperty('--podium-open-h', h + 'px');
  }
  const hasContent = !!(el && el.dataset.hasContent === '1');
  if (tab) tab.style.display = (next === 'hidden' && hasContent && !document.body.classList.contains('cinema-mode')) ? 'block' : 'none';
  if (!opts.silent) emitStageRect();
  // 面板形变后视口尺寸变化（ResizeObserver 自动接管），此处补一次主动 resize 保险
  if (viewport) { viewport.resize(); }
}
function setPodiumFolded(folded) {
  try { localStorage.setItem('mech.podiumView', folded ? 'folded' : 'open'); } catch { /* 隐私模式 */ }
  applyPodiumState(folded ? 'folded' : 'open');
}
function closePodium() {
  podiumClosedByUser = true;
  applyPodiumState('hidden');
}
function openPodium() {
  podiumClosedByUser = false;
  applyPodiumState(podiumViewPref());
}

// 讲台内容模型：公式带（核心规律/理论式/导师推导，去重）+ 导师 transcript + 分步推导 + 误差对照。
// 注意：误差对照只能来自 explainViewModel(agentExplain) 这一统一数据模型；禁止从右栏 DOM 反向复制。
function podiumModel() {
  const model = { fx: [], steps: [], cmp: [], cmpSummary: '', tutorTurns: [] };
  const seen = new Set();
  const pushFx = (tag, expr) => {
    const key = String(expr || '').replace(/\s+/g, '');
    if (!key || seen.has(key)) return;
    seen.add(key);
    model.fx.push({ tag, expr: String(expr) });
  };
  if (sceneLawCache && sceneLawCache.formula) pushFx('核心规律', sceneLawCache.formula);
  if (agentExplain && agentExplain.supported && agentExplain.theoretical && agentExplain.theoretical.formula) {
    pushFx('理论式', agentExplain.theoretical.formula);
  }
  const lastTurn = tutorHistory.length ? tutorHistory[tutorHistory.length - 1] : null;
  if (lastTurn && lastTurn.formula) pushFx('导师推导', lastTurn.formula);
  model.tutorTurns = tutorHistory.map((t) => ({
    q: t.q, a: t.a, steps: [...(t.steps || [])], formula: t.formula,
    takeaway: t.takeaway, metrics: [...(t.metrics || [])],
  }));
  // 分步推导：导师最新一轮 steps 优先；否则用解题路线 brief（确定性来自 plan+doc）
  if (lastTurn && Array.isArray(lastTurn.steps) && lastTurn.steps.length) {
    model.steps = lastTurn.steps.slice(0, 6).map((s) => String(s || '').replace(/^第[一二三四五1-5]步[：:\s]*/, ''));
  } else {
    const br = (agentPlan || currentPresetId) ? briefFromPlan(agentPlan, doc) : null;
    if (br && Array.isArray(br.route)) model.steps = br.route.slice(0, 6).map((r) => `${r.title}：${r.detail}`);
  }
  if (agentExplain && agentExplain.supported) {
    const vm = explainViewModel(agentExplain);
    model.cmp = vm.rows;
    model.cmpSummary = vm.summary;
  }
  return model;
}

function renderPodiumTutorTurn(turn, idx, isLatest) {
  const det = document.createElement('details');
  det.className = 'pd-tutor-turn' + (isLatest ? ' is-latest' : '');
  det.open = isLatest;
  const sum = document.createElement('summary');
  sum.textContent = `${idx + 1}. 问：${turn.q}${isLatest ? '（最新）' : ''}`;
  sum.title = turn.q;
  det.appendChild(sum);
  const body = document.createElement('div');
  body.className = 'pd-tutor-body';
  if (Array.isArray(turn.metrics) && turn.metrics.length) {
    const ms = document.createElement('div');
    ms.className = 'pd-tutor-metrics';
    for (const m of turn.metrics) {
      const chip = document.createElement('span');
      renderSubLineEl(chip, m);
      ms.appendChild(chip);
    }
    body.appendChild(ms);
  }
  const ans = document.createElement('div');
  ans.className = 'pd-tutor-answer';
  ans.textContent = turn.a || '';
  body.appendChild(ans);
  if (Array.isArray(turn.steps) && turn.steps.length) {
    const ol = document.createElement('ol');
    ol.className = 'pd-tutor-steps';
    for (const st of turn.steps.slice(0, 6)) {
      const li = document.createElement('li');
      renderSubLineEl(li, String(st || '').replace(/^第[一二三四五1-5]步[：:\s]*/, ''));
      ol.appendChild(li);
    }
    body.appendChild(ol);
  }
  if (turn.formula) {
    const fx = document.createElement('div');
    fx.className = 'pd-tutor-formula';
    renderFormulaEl(fx, turn.formula);
    body.appendChild(fx);
  }
  if (turn.takeaway) {
    const tk = document.createElement('div');
    tk.className = 'pd-tutor-takeaway';
    tk.textContent = '核心考点：' + turn.takeaway;
    body.appendChild(tk);
  }
  det.appendChild(body);
  return det;
}

function syncPodium(opts = {}) {
  const el = $('podium'), body = $('podiumBody'), titleEl = $('podiumTitle');
  if (!el || !body) return;
  const m = podiumModel();
  const hasContent = !!(m.fx.length || m.steps.length || m.cmp.length || m.tutorTurns.length);
  el.dataset.hasContent = hasContent ? '1' : '0';
  body.innerHTML = '';
  if (hasContent) {
    if (m.fx.length) {
      const band = document.createElement('div');
      band.className = 'pd-fx-band';
      for (const f of m.fx) {
        const chip = document.createElement('span');
        chip.className = 'pd-fx';
        const tag = document.createElement('span');
        tag.className = 'pd-fx-tag';
        tag.textContent = f.tag;
        chip.appendChild(tag);
        appendFormulaNodes(chip, parseFormulaNodes(f.expr));
        band.appendChild(chip);
      }
      body.appendChild(band);
    }
    const cols = document.createElement('div');
    cols.className = 'pd-cols';
    if (m.tutorTurns.length) {
      const c = document.createElement('div');
      c.className = 'pd-col pd-col-tutor';
      const h = document.createElement('div');
      h.className = 'pd-col-h';
      h.textContent = '导师推导 transcript';
      c.appendChild(h);
      const tr = document.createElement('div');
      tr.className = 'pd-transcript';
      const latestIdx = m.tutorTurns.length - 1;
      for (let i = latestIdx; i >= 0; i--) tr.appendChild(renderPodiumTutorTurn(m.tutorTurns[i], i, i === latestIdx));
      c.appendChild(tr);
      cols.appendChild(c);
    }
    if (m.steps.length) {
      const c = document.createElement('div');
      c.className = 'pd-col pd-col-steps';
      const h = document.createElement('div');
      h.className = 'pd-col-h';
      h.textContent = '分步推导';
      c.appendChild(h);
      m.steps.forEach((sText, i) => {
        const row = document.createElement('div');
        row.className = 'pd-step';
        const n = document.createElement('span');
        n.className = 'n';
        n.textContent = String(i + 1);
        const tx = document.createElement('span');
        tx.className = 'pd-step-tx';
        renderSubLineEl(tx, sText);
        row.append(n, tx);
        c.appendChild(row);
      });
      cols.appendChild(c);
    }
    if (m.cmp.length) {
      const c = document.createElement('div');
      c.className = 'pd-col pd-col-cmp';
      const h = document.createElement('div');
      h.className = 'pd-col-h';
      h.textContent = '误差对照（理论 vs 实测）';
      c.appendChild(h);
      for (const row2 of m.cmp) {
        const r = document.createElement('div');
        r.className = 'pd-cmp-row' + (row2.primary ? ' pd-cmp-primary' : '');
        const k = document.createElement('span');
        k.className = 'k';
        renderSubLineEl(k, row2.k);
        const v = document.createElement('span');
        v.className = 'v' + (row2.acc ? ' acc' : '');
        renderSubLineEl(v, row2.v);
        r.append(k, v);
        c.appendChild(r);
      }
      if (m.cmpSummary) {
        const s = document.createElement('div');
        s.className = 'pd-empty';
        s.textContent = m.cmpSummary;
        c.appendChild(s);
      }
      cols.appendChild(c);
    }
    if (cols.children.length) body.appendChild(cols);
    if (titleEl) {
      titleEl.textContent = m.tutorTurns.length
        ? (m.cmp.length ? '导师推导 · 公式 · 误差对照' : '导师推导与公式')
        : (m.cmp.length ? '推导 · 公式 · 误差对照' : (m.steps.length ? '推导与公式' : '核心公式'));
    }
  }
  // 开合纪律：无内容 → 隐藏归还舞台；opts.auto（新推导事件：解释生成/导师作答）且用户未显式关闭 → 按偏好展开。
  // 场景载入/切换只静默刷新内容不抢镜——运行阶段舞台最大化，讲台按需浮出。
  if (!hasContent) {
    if (podiumState !== 'hidden') applyPodiumState('hidden', { silent: true });
    else {
      const tab = $('podiumTab');
      if (tab) tab.style.display = 'none';
    }
  } else if (opts.auto && podiumState === 'hidden' && !podiumClosedByUser) {
    podiumClosedByUser = false;
    applyPodiumState(podiumViewPref());
  } else {
    // 内容在展开/隐藏态下原地刷新：重应用一次仅刷新细签可见性，不改几何
    applyPodiumState(podiumState, { silent: true });
  }
}

function initPodium() {
  const grip = $('podiumGrip'), foldBtn = $('btnPodiumFold'), closeBtn = $('btnPodiumClose'),
    tab = $('podiumTab'), head = $('podiumHead');
  if (foldBtn) foldBtn.onclick = (ev) => { ev.stopPropagation(); setPodiumFolded(podiumState !== 'folded'); };
  if (closeBtn) closeBtn.onclick = (ev) => { ev.stopPropagation(); closePodium(); };
  if (tab) tab.onclick = () => openPodium();
  if (head) head.addEventListener('click', (ev) => {
    if (podiumState === 'folded' && !ev.target.closest('button')) setPodiumFolded(false);
  });
  if (grip) {
    let drag = null;
    grip.addEventListener('pointerdown', (ev) => {
      drag = { y0: ev.clientY, h0: podiumPrefH() };
      grip.setPointerCapture(ev.pointerId);
      grip.classList.add('active');
      ev.preventDefault();
    });
    grip.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const maxH = Math.min(420, Math.round(innerHeight * 0.42));
      const h = Math.max(96, Math.min(maxH, drag.h0 + (drag.y0 - ev.clientY)));
      document.documentElement.style.setProperty('--podium-open-h', h + 'px');
      document.body.classList.contains('podium-open') && emitStageRect();
    });
    const finish = () => {
      if (!drag) return;
      const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--podium-open-h')) || podiumPrefH();
      try { localStorage.setItem('mech.podiumH', String(Math.round(cur))); } catch { /* 隐私模式 */ }
      drag = null;
      grip.classList.remove('active');
      emitStageRect();
    };
    grip.addEventListener('pointerup', finish);
    grip.addEventListener('pointercancel', finish);
  }
}

// ---------- 右栏宽度拖拽分隔条（偏好记忆 mech.rightW） ----------
function rightWidthPref() {
  try {
    const v = Number(localStorage.getItem('mech.rightW'));
    if (v >= 272 && v <= 560) return v;
  } catch { /* 隐私模式 */ }
  return null;
}
function applyRightWidth(w, opts = {}) {
  const maxW = Math.max(300, Math.min(560, Math.round(innerWidth * 0.42)));
  const cw = Math.max(272, Math.min(maxW, Math.round(w)));
  document.documentElement.style.setProperty('--right-w', cw + 'px');
  document.documentElement.style.setProperty('--right-alloc', (cw + 16) + 'px');
  if (!opts.silent) emitStageRect();
  return cw;
}
function initRightGrip() {
  const grip = $('rightGrip');
  const pref = rightWidthPref();
  if (pref) applyRightWidth(pref, { silent: true });
  if (!grip) return;
  let drag = null;
  grip.addEventListener('pointerdown', (ev) => {
    const cur = $('right') ? $('right').getBoundingClientRect().width : 312;
    drag = { x0: ev.clientX, w0: cur };
    grip.setPointerCapture(ev.pointerId);
    grip.classList.add('active');
    ev.preventDefault();
  });
  grip.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    applyRightWidth(drag.w0 + (drag.x0 - ev.clientX));
    if (viewport) viewport.resize();
  });
  const finish = () => {
    if (!drag) return;
    const cur = $('right') ? $('right').getBoundingClientRect().width : 312;
    try { localStorage.setItem('mech.rightW', String(Math.round(cur))); } catch { /* 隐私模式 */ }
    drag = null;
    grip.classList.remove('active');
    emitStageRect();
    if (viewport) viewport.resize();
  };
  grip.addEventListener('pointerup', finish);
  grip.addEventListener('pointercancel', finish);
  // 窗口缩小时回收超宽右栏，避免窄屏舞台被挤没
  window.addEventListener('resize', () => {
    const cur = $('right') ? $('right').getBoundingClientRect().width : 312;
    const maxW = Math.max(300, Math.min(560, Math.round(innerWidth * 0.42)));
    if (cur > maxW) { applyRightWidth(maxW); if (viewport) viewport.resize(); }
  });
}

// ---------- 副驾分组折叠（点击 grp-h，记忆 mech.grpFold） ----------
function grpFoldMem() {
  try { return JSON.parse(localStorage.getItem('mech.grpFold') || '{}'); } catch { return {}; }
}
function initGrpFolding() {
  const mem = grpFoldMem();
  for (const grp of document.querySelectorAll('#agentWrap .grp')) {
    const h = grp.querySelector(':scope > .grp-h');
    if (!h || !grp.id) continue;
    grp.classList.add('foldable');
    if (!h.querySelector('.grp-caret')) {
      const caret = document.createElement('span');
      caret.className = 'grp-caret';
      caret.textContent = '▾';
      h.insertBefore(caret, h.firstChild);
    }
    if (mem[grp.id]) grp.classList.add('grp-folded');
    h.addEventListener('click', (ev) => {
      if (ev.target.closest('button') && !ev.target.closest('.grp-caret')) return;   // 徽标/按钮不触发折叠
      const folded = grp.classList.toggle('grp-folded');
      const m2 = grpFoldMem();
      if (folded) m2[grp.id] = 1; else delete m2[grp.id];
      try { localStorage.setItem('mech.grpFold', JSON.stringify(m2)); } catch { /* 隐私模式 */ }
    });
  }
}

function applyDoc(doc0, label, opts = {}) {   // 整文档替换（预置/打开/新建/撤销重做）——运行态一并终结
  bumpSceneEpoch();   // O-004：整文档替换=场景换代，在飞的 vivid/probe/parse/patch/tutor 立即过期
  const hadStaged = (stagedCanvas?.doc===doc)||(stagedPending?.doc===doc);
  stagedCanvas=null;
  stagedPending=null;
  const hadAppliedPlan = agentPlanApplied || hadStaged;
  clearTimeout(_teachFreezeTimer);
  _teachHolding = false;
  if (typeof clearTeachHoldChip === 'function') clearTeachHoldChip();
  aiCamDirectOn = false;
  currentPresetId = (opts && opts.presetId !== undefined) ? opts.presetId : null;
  podiumClosedByUser = false;   // O-003：换场景复位讲台关闭意愿，新场景的推导内容可再自动浮出
  if (typeof hideTeachCard === 'function') hideTeachCard(true);
  if (typeof clearBaselineRun === 'function') clearBaselineRun();
  if (typeof clearTutorHistory === 'function' && !(opts && opts.preserveTutor)) clearTutorHistory();
  doc = doc0;
  applyEmVisualizationPrefs();   // 场景文档携带电磁仪表开关意图；适用性由当前场实时判定
  mode = 'edit';
  paused = false;
  camFollowId = null;
  viewport.clearUserCamOverride();
  // 切换独立预置或已建场计划时，彻底清理上一题的建场操作清单与输入折叠态，杜绝串台
  if (hadAppliedPlan || currentPresetId) {
    agentOps.length = 0;
    const opsEl = $('taskOps');
    if (opsEl) opsEl.innerHTML = '';
  }
  if (hadAppliedPlan) {
    resetAgentPanel();
    if ($('agentTextReq')) $('agentTextReq').value = '';
    toast('已切换场景，原解析建场结果已清空');
  }
  else if (currentPresetId && !agentPlan) {
    const ig = $('inputGrp'); if (ig) ig.classList.remove('compact-locked');
    const tf = $('btnToggleInputFold'); if (tf) tf.style.display = 'none';
  }
  syncGizmoVisibility();
  rebuildAll();
  curveData.t.length = 0; curveData.ke.length = 0; curveData.pe.length = 0;
  curveData.byId.clear(); curveData.rot.clear(); curveData.epoch = -1; curveData.legendN = -1;
  if (curvesOn) drawCurves();
  refreshAssumpPanel();
  updateSimbarStatic();
  updateConsbar();
  if(!opts.deferCommit)commitChange(label);
  if (typeof activateSceneTutor === 'function') activateSceneTutor(doc, { silent: true });
  if (typeof setupVariantPanel === 'function') setupVariantPanel();
  if (typeof setupPoePanel === 'function') setupPoePanel(currentPresetId, doc);
}

// ============ 选择（单选 + shift 加选 + 框选多选） ============
function selectEntity(id, additive = false) {
  if (additive && id) {
    const i = selectedIds.indexOf(id);
    if (i >= 0) selectedIds.splice(i, 1); else selectedIds.push(id);
  } else {
    selectedIds = id ? [id] : [];
  }
  selectedId = selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
  syncSelectionUI();
}

function syncSelectionUI() {
  viewport.setHighlights(selectedIds.filter((x) => runtime.binds.has(x)));
  updateOutlineSelection();     // 只刷高亮，不重建（重建会打断行内改名）
  renderInspector();
}

function updateOutlineSelection() {
  let mainRow = null;
  for (const row of $('outline').querySelectorAll('.ol-row')) {
    row.classList.toggle('sel', selectedIds.includes(row.dataset.id));
    if (row.dataset.id === selectedId) mainRow = row;
  }
  // 视口点选/Agent 建场选中后，大纲滚到该行（长场景不找人）
  if (mainRow) mainRow.scrollIntoView({ block: 'nearest' });
  // 成组入口随多选出现/消失（不重建表，避免打断行内改名）
  const box = $('outline');
  let btn = box.querySelector('.ol-group-btn');
  if (selectedIds.length >= 2) {
    if (!btn) {
      btn = document.createElement('div');
      btn.className = 'ol-group-btn';
      btn.style.cssText = 'cursor:pointer;font-size:11px;color:var(--accent-hi);padding:4px 6px;border:1px dashed rgba(37,99,235,.4);margin:4px;border-radius:6px';
      btn.onclick = () => assignGroup([...selectedIds]);
      box.insertBefore(btn, box.firstChild);
    }
    btn.textContent = `⧉ 将 ${selectedIds.length} 个对象成组`;
  } else if (btn) btn.remove();
}

// ============ 实体操作（UI 与 Agent 共用） ============
// 放置防穿模（用户需求「根据物体碰撞箱阻挡」）：探测=viewport.meshPenetrates（26 向射线
// 自表面 vs 他表面相对口径——贴面停放放行、嵌入拦截，纯 three.js 几何、零 Rapier 查询）。
// 返回 0=原位可用；>0=需抬升该高度（放到占位物上方）；null=抬无可抬（拒绝）。
const _plcProbeCache = new Map();   // typeId+params JSON → geometry（探针复用，勿与 ghost 混用）
function placementLiftFor(typeId, params, pos, rotY, excludeId = null, isDynamic = false) {
  const key = typeId + '|' + JSON.stringify(params);
  let geo = _plcProbeCache.get(key);
  if (!geo) {
    const c = registry.getComponent(typeId);
    if (!c || !c.buildGeometry) return 0;
    try { geo = c.buildGeometry(params); } catch { return 0; }
    _plcProbeCache.set(key, geo);
  }
  const probe = new THREE.Mesh(geo);
  probe.position.set(pos[0], pos[1], pos[2]);
  probe.rotation.y = rotY;
  const hit = () => viewport.meshPenetrates(probe, excludeId, isDynamic);
  if (!hit()) return 0;
  for (const lift of [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.7, 0.9, 1.2]) {   // 高阶梯到 1.2m（高坡/墙顶也能解算落顶）
    probe.position.y = pos[1] + lift;
    if (!hit()) return lift;
  }
  return null;
}

// 编辑态挪动（gizmo 拖拽/方向键）的穿模阻挡检查：实体摆到 pos（旋转保持 mesh 现状）
// 走 26 向射线相对口径（viewport.meshPenetrates）——贴面停放放行、嵌入拦截。
function entityPoseBlocked(id, pos, isDynamicOverride = null) {
  const bind = runtime.binds.get(id);
  if (!bind || !bind.mesh) return false;
  // Coincident starts are allowed only for proven noncolliding, independent orbit tracers.
  const orbit=runtime.orbitComparison;
  if(orbit&&(orbit.center.id===id||orbit.ids.includes(id))&&!bind.body&&!bind.collider)return 0;
  if (bind.entity.type === 'gyroscope' || bind.entity.type === 'pressureProbe' || bind.entity.type === 'detector' || bind.entity.type === 'field' || bind.entity.type === 'torsionSpring' || bind.entity.type === 'flywheelBrake' || bind.entity.type === 'doubleRodEM') return 0;   // interfaceOnly/耦合组件无碰撞体
  if (bind.entity.physics?.body === 'dynamic' && doc.entities.some((x) => (x.type === 'torsionSpring' || x.type === 'flywheelBrake') && x.attach?.[1] === id)) return 0;   // 同轴扭簧/制动钳视觉件包绕转子轴心，26向射线会误击自身扭簧导致错误抬升
  // thinHoop 的真实渲染网格是中空 torus+辐条：26 向射线从质心出发大量方向根本打不到
  // 「自己的面」，_embedStats 的相对口径对空心环没有定义，会把贴面出生误判成嵌入并上抛。
  // 这里不是豁免物理审计：Rapier cylinder 碰撞外壳仍参与 intersectionPair/接触/运动审计；
  // 只是不用对空心视觉网格无意义的质心射线算法修位置。
  if (bind.entity.params?.shell === 'thinHoop') return 0;
  if(bind.entity.type==='timer'&&bind.entity.physics.body==='fixed'&&!bind.collider&&bind.mesh.userData.photoWindow)return 0;
  const isDynamic = isDynamicOverride != null ? isDynamicOverride
    : (bind.entity.physics.body === 'dynamic');   // 缺省从实体自身推导：动态体被一切他体阻挡
  const savedP = bind.mesh.position.clone();
  bind.mesh.position.set(pos[0], pos[1], pos[2]);
  let count;
  try { count = viewport.meshPenetrates(bind.mesh, id, isDynamic); }
  finally { bind.mesh.position.copy(savedP); bind.mesh.updateMatrixWorld(true); }
  return count;   // 嵌入方向数（0=不嵌）
}

// 深度口径（拖拽实时碰撞用）：返回当前姿态（位置换成 pos，旋转保持 mesh 现状）对
// 他体的最深嵌入深度 m（0=不嵌）。方向数在贴坡等贴面场景噪声大，深度差才是稳定的
// 「不比出发更深」相对量——见 viewport._embedStats 双口径注释。
function entityPoseDepth(id, pos) {
  const bind = runtime.binds.get(id);
  if (!bind || !bind.mesh) return 0;
  const isDynamic = bind.entity.physics.body === 'dynamic';
  const savedP = bind.mesh.position.clone();
  bind.mesh.position.set(pos[0], pos[1], pos[2]);
  let depth;
  try { depth = viewport.meshPenetrationDepth(bind.mesh, id, isDynamic); }
  finally { bind.mesh.position.copy(savedP); bind.mesh.updateMatrixWorld(true); }
  return depth;
}

// 目录默认槽位的「最近空位」搜索：原位→抬升阶梯→周边 1.2m 环。全占= null（拒绝）。
// 保证「目录加一件」一键可用（槽位被场景体占住时自动挪到最近空位，如斜坡旁）。
// 探测同 placementLiftFor（26 向射线相对口径；固定体×固定体放行由调用方过滤）。
function placementFindSpot(typeId, params, pos, rotY, isDynamic = false) {
  const key = typeId + '|' + JSON.stringify(params);
  let geo = _plcProbeCache.get(key);
  if (!geo) {
    const c = registry.getComponent(typeId);
    if (!c || !c.buildGeometry) return [...pos];
    try { geo = c.buildGeometry(params); } catch { return [...pos]; }
    _plcProbeCache.set(key, geo);
  }
  const probe = new THREE.Mesh(geo);
  probe.rotation.y = rotY;
  const others = [];
  for (const [, bind] of runtime.binds) {
    const e = bind.entity;
    if (!bind.mesh || e.physics.body === 'none' || e.physics.gravitating) continue;
    if (e.params && e.params.noCollide) continue;
    if (!isDynamic && e.physics.body !== 'dynamic') continue;   // 固定×固定放行（与 placementLiftFor 同规则）
    others.push(bind.mesh);
  }
  const rings = [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [1.2, 1.2], [-1.2, 1.2], [1.2, -1.2], [-1.2, -1.2]];
  for (const [dx, dz] of rings) {
    for (const lift of (dx === 0 && dz === 0) ? [0, 0.02, 0.05, 0.1, 0.2, 0.35] : [0]) {
      probe.position.set(pos[0] + dx, pos[1] + lift, pos[2] + dz);
      if (!viewport.meshPenetrates(probe, null)) {
        return [+(pos[0] + dx).toFixed(3), +(pos[1] + lift).toFixed(3), +(pos[2] + dz).toFixed(3)];
      }
    }
  }
  return null;
}
function opAddComponent(typeId, overrides = {}, opts = {}) {
  const c = registry.getComponent(typeId);
  // 观察点（相机和观察点分类）：放置即保存当前相机位姿（位置→transform，注视点→params.target）
  if (c.isViewpoint) {
    const cp = viewport.camera.position, ct = viewport.controls.target;
    const e = registry.createEntity(typeId, {
      source: overrides.source || 'user',
      params: { height: c.defaults.params.height, target: [+ct.x.toFixed(3), +ct.y.toFixed(3), +ct.z.toFixed(3)] },
      transform: { pos: [+cp.x.toFixed(3), +cp.y.toFixed(3), +cp.z.toFixed(3)] },
    });
    addEntity(doc, e);
    rebuildAll();
    commitChange('保存观察点');
    selectEntity(e.id);
    noteRecentUse(typeId);
    toast('观察点已保存（选中后可一键飞回）');
    return e.id;
  }
  // 传感器类（速度传感器/计时器）：选 1 个动态体绑定，读数存 runtime 不进文档
  if (c.isSensor) {
    const submitted=typeId==='timer'&&overrides.source==='agent';
    const selected=submitted?overrides.attach:selectedIds;
    if (!Array.isArray(selected)||selected.length !== 1) { toast('先选中 1 个动态实体，再添加' + c.label); return null; }
    const target = getEntity(doc, selected[0]);
    if (!target || target.physics.body !== 'dynamic') { toast(c.label + ' 需绑定动态实体'); return null; }
    const spawn = c.spawnY ? c.spawnY(c.defaults.params) : 0.5;
    const e = registry.createEntity(typeId, submitted ? {
      name:overrides.name, attach:[target.id], source:'agent',
      transform:overrides.transform, params:overrides.params, physics:{body:'fixed'},
    } : {
      name: c.label + '→' + (target.name || target.type),
      attach: [target.id], source: overrides.source || 'user',
      transform: { pos: [target.transform.pos[0] + 0.6, spawn, target.transform.pos[2]] },
    });
    addEntity(doc, e);
    rebuildAll();
    commitChange('添加 ' + c.label);
    selectEntity(e.id);
    noteRecentUse(typeId);
    return e.id;
  }
  // 测量类（测量尺）：两实体语义（同 isLink），产静态测量标注（无 joint）
  if (c.isMeasure) {
    let attach = overrides.attach || null;
    if (!attach) {
      if (selectedIds.length !== 2) { toast('先选中两个实体，再添加' + c.label); return null; }
      attach = [...selectedIds];
    }
    const ea = getEntity(doc, attach[0]), eb = getEntity(doc, attach[1]);
    if (!ea || !eb) { toast('测量目标不存在'); return null; }
    const pa = ea.transform.pos, pb = eb.transform.pos;
    const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    const e = registry.createEntity(typeId, {
      name: `${c.label} ${len.toFixed(2)}m`,
      attach, source: overrides.source || 'user',
      transform: { pos: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2 + 0.15, (pa[2] + pb[2]) / 2] },
    });
    addEntity(doc, e);
    rebuildAll();
    commitChange('添加 ' + c.label);
    selectEntity(e.id);
    noteRecentUse(typeId);
    return e.id;
  }
  // 连接类（绳/弹簧）：需选中两个实体，自动按当前距离定长
  if (c.isLink) {
    let attach = overrides.attach || null;
    let e;
    if (attach) {
      // 解析/Agent 路径：attach 已给（真实 id）
      const ea = getEntity(doc, attach[0]), eb = getEntity(doc, attach[1]);
      if (!ea || !eb) { toast('连接目标不存在'); return null; }
      const pa = ea.transform.pos, pb = eb.transform.pos;
      const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
      e = registry.createEntity(typeId, {
        name: overrides.params?.recoilContact?'单向压簧':`${c.label} ${len.toFixed(2)}m`,
        params: { length: +len.toFixed(3), restLength: +len.toFixed(3), ...overrides.params },
        attach, source: overrides.source || 'user',
      });
    } else {
      if (selectedIds.length !== 2) { toast('先选中两个实体，再添加' + c.label); return null; }
      const [ida, idb] = selectedIds;
      const ea = getEntity(doc, ida), eb = getEntity(doc, idb);
      if (!ea || !eb) return null;
      const pa = ea.transform.pos, pb = eb.transform.pos;
      const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
      e = registry.createEntity(typeId, {
        name: `${c.label} ${len.toFixed(2)}m`,
        params: { length: +len.toFixed(3), restLength: +len.toFixed(3) },
        attach: [ida, idb],
      });
    }
    addEntity(doc, e);
    rebuildAll();
    commitChange('添加 ' + c.label);
    selectEntity(e.id);
    noteRecentUse(typeId);
    if (forcesOn) viewport.setTensionArrows(true);   // 有绳时受力开=张力箭头也开
    return e.id;
  }
  const n = doc.entities.length;
  const base = { transform: { pos: [((n % 3) - 1) * 0.8, c.spawnY(c.defaults.params) + 0.05, ((Math.floor(n / 3) % 3) - 1) * 0.8] } };
  const e = registry.createEntity(typeId, { ...base, ...overrides });
  // 放置防穿模（仅手动放置通路）：碰撞箱（AABB，2mm 贴面容差）重叠检测。
  // ghost 落点：指哪放哪——被占先试抬到占位物上方，抬无可抬=拒绝并保留红色预览；
  // 目录默认槽位：被占自动搜最近空位（原位→抬升→周边环），保证「目录加一件」一键可用
  if (opts.resolvePlacement && c.buildCollider && e.physics && e.physics.body !== 'none' && !e.physics.gravitating) {
    const rotY = e.transform.rot[1] || 0;
    const isDynamic = e.physics.body === 'dynamic';
    if (opts.ghost) {
      const lift = placementLiftFor(typeId, e.params, e.transform.pos, rotY, null, isDynamic);
      if (lift === null) { toast('放置被阻挡：与现有物体碰撞，换个空位再放'); return null; }
      if (lift > 0) { e.transform.pos = [e.transform.pos[0], +(e.transform.pos[1] + lift).toFixed(3), e.transform.pos[2]]; toast('原位被占，已放在其上方'); }
    } else {
      const spot = placementFindSpot(typeId, e.params, e.transform.pos, rotY, isDynamic);
      if (!spot) { toast('放置被阻挡：与现有物体碰撞，换个空位再放'); return null; }
      if (spot[1] !== e.transform.pos[1] || spot[0] !== e.transform.pos[0] || spot[2] !== e.transform.pos[2]) {
        e.transform.pos = spot;
        toast('原位被占，已放在附近空位');
      }
    }
  }
  addEntity(doc, e);
  rebuildAll();
  commitChange('添加 ' + c.label);
  selectEntity(e.id);
  noteRecentUse(typeId);
  return e.id;
}

// 最近使用（localStorage，cap 5）
const RECENT_KEY = 'mechanica.recent.components';
function noteRecentUse(typeId) {
  try {
    let list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((x) => x !== typeId);
    list.unshift(typeId);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
    renderCatalog();
    $('catalogSearch').value = catalogFilter;   // renderCatalog 后恢复搜索词
  } catch { /* 隐私模式静默 */ }
}
const FAV_KEY = 'mechanica.favorites.components';
function favoriteComponents() {
  try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]').filter((x) => { try { registry.getComponent(x); return true; } catch { return false; } }); }
  catch { return []; }
}
function toggleFavorite(typeId) {
  try {
    let list = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    list = list.includes(typeId) ? list.filter((x) => x !== typeId) : [...list, typeId];
    localStorage.setItem(FAV_KEY, JSON.stringify(list));
    renderCatalog();
  } catch { /* 静默 */ }
}
function recentComponents() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((x) => { try { registry.getComponent(x); return true; } catch { return false; } }); }
  catch { return []; }
}
let catalogFilter = '';
let textReqHistory = [];     // Agent 文字框提交历史（↑ 取回）
let textReqHistPos = null;
function syncCapacitorLinkedPlates(capEnt) {
  const prof = capEnt?.params?.profile;
  if (!prof || prof.kind !== PARALLEL_PLATE_CAPACITOR_KIND || prof.plateCollision !== 'external-fixed-colliders') return;
  const dc = deriveParallelPlateCapacitor(prof);
  if (!dc) return;
  const center = capEnt.params.bounds?.center || capEnt.transform.pos;
  const d = Number(prof.plateSeparation), th = Number(prof.plateThickness ?? 0.04);
  const nAxis = dc.normal.axis;
  const tangential = [0, 1, 2].filter((i) => i !== nAxis);
  const dims = [0, 0, 0];
  dims[nAxis] = th;
  dims[tangential[0]] = Number(prof.plateLength);
  dims[tangential[1]] = Number(prof.plateWidth);
  for (const [key, sgn] of [['positivePlateId', -1], ['negativePlateId', 1]]) {
    const plate = getEntity(doc, prof[key]);
    if (!plate || plate.type !== 'box') continue;
    plate.transform.pos = center.map((x, i) => x + dc.normalUnit[i] * sgn * (d / 2 + th / 2));
    plate.params.sx = dims[0]; plate.params.sy = dims[1]; plate.params.sz = dims[2];
    plate.transform.rot = [0, 0, 0];
    plate.transform.scale = [1, 1, 1];
  }
}

function opUpdateEntity(id, patch, label, { rebuild = true, rerender = true } = {}) {
  const e = getEntity(doc, id);
  if (!e) return false;
  updateEntity(e, patch);
  if (e.type === 'field') {
    // 文档级单口径守护：直接 API/undo/redo/检查器任何入口改 field 后，
    // params.bounds.center 与 transform.pos 都保持同一份世界中心；显式 transform 优先。
    e.params = registry.normalizeFieldComponentParams(e.params);
    if (patch && patch.transform && Array.isArray(patch.transform.pos)) {
      e.params.bounds.center = [...e.transform.pos];
    } else if (patch && patch.params && Array.isArray(e.params.bounds.center)) {
      e.transform.pos = [...e.params.bounds.center];
    }
    e.transform.rot = [0, 0, 0];   // 冻结 bounds 无朝向字段：盒区域世界轴对齐
    e.physics.body = 'none';
    e.physics.mass = 0;
    syncCapacitorLinkedPlates(e);
  }
  if (e.type === 'detector') {
    e.params = registry.normalizeDetectorComponentParams(e.params);
    e.physics.body = 'none';
    e.physics.mass = 0;
  }
  // rerender=false：数值输入编辑中，保住焦点与 DOM（change 在 blur 时才触发，重建会吞掉后续输入）
  if (rebuild) rebuildAll(rerender);
  else renderOutline();
  commitChange(label);
  if (!rebuild && rerender) renderInspector();
  return true;
}
function opRemoveEntity(id) {
  const targets = selectedIds.includes(id) && selectedIds.length > 1 ? [...selectedIds] : [id];
  const names = [];
  const removed = new Set();
  const queue = [...targets];
  // 级联删除（PHY-5）：attach 引用被删实体的绳/弹簧/尺/传感器一并移除（留着必悬空）
  while (queue.length) {
    const tid = queue.shift();
    if (removed.has(tid)) continue;
    const e = getEntity(doc, tid);
    if (!e) continue;
    docRemove(doc, tid);
    removed.add(tid);
    names.push(e.name);
    for (const other of [...doc.entities]) {
      if (Array.isArray(other.attach) && other.attach.includes(tid) && !removed.has(other.id)) queue.push(other.id);
    }
  }
  if (!names.length) return false;
  // 悬空 joints 清理：target 已删除的约束条目剔除（否则重建时报缺目标）
  for (const e of doc.entities) {
    if (Array.isArray(e.joints) && e.joints.some((j) => removed.has(j.target))) {
      e.joints = e.joints.filter((j) => !removed.has(j.target));
    }
  }
  selectedIds = selectedIds.filter((x) => getEntity(doc, x));
  if (!getEntity(doc, selectedId)) selectedId = selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
  rebuildAll();
  commitChange('删除 ' + names.join('、') + (names.length > targets.length ? `（含 ${names.length - targets.length} 个关联对象）` : ''));
  toast(`已删除 ${names.length} 个对象，Ctrl+Z 可撤销`);
  return true;
}
function opDuplicate(id) {
  const copy = duplicateEntity(doc, id);
  if (!copy) return null;
  // 错位摆放（FEEL-2）：与原件完全重叠时副本不可见、拖走会带偏直觉
  copy.transform.pos = [copy.transform.pos[0] + 0.25, copy.transform.pos[1], copy.transform.pos[2]];
  rebuildAll();
  commitChange('复制 ' + copy.name);
  selectEntity(copy.id);
  return copy.id;
}

// ============ 时间节奏（层 4，PL-30..32；收编 FEEL-17/18、FB-25/26 一套状态机） ============
const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4];
let _slowmoSaved = null;       // Shift+Space 互切记忆（原档位）
function setSpeed(v) {
  timeScale = v;
  const sel = $('selSpeed');
  if (sel && sel.value !== String(v)) sel.value = String(v);
  _slowmoSaved = null;         // 手动换档=退出慢动作互切态
  updateSimbarStatic();
}
function speedStep(dir) {
  const i = SPEEDS.indexOf(timeScale);
  const j = Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 3 : i) + dir));
  setSpeed(SPEEDS[j]);
  toast(`时间倍率 ${SPEEDS[j]}x`);
}
function toggleSlowmo() {
  if (_slowmoSaved == null) {
    if (timeScale === 0.1) { toast('已是慢动作（0.1x）'); return; }
    _slowmoSaved = timeScale;
    timeScale = 0.1;
    $('selSpeed').value = '0.1';
    setVectors(true);          // FB-26：切入慢动作自动开速度矢量（退出不关）
    toast('慢动作 0.1x（Shift+Space 恢复）');
  } else {
    setSpeed(_slowmoSaved);
    toast(`已恢复 ${_slowmoSaved}x`);
  }
  updateSimbarStatic();
}
// 4x 需要更多物理步预算（FEEL-18/142）：>2x 时步上限 8→16，仍欠载走既有背压丢步
function maxStepsPerFrame(ts = timeScale) { return ts > 2 ? 16 : 8; }

// ============ 惊喜预算（PL-23）：自动子弹时间 ============
// B 键开关（默认关）。开启后运行态遇强碰撞（强度≥0.45）自动 0.25x 慢放 1.2s 后回原档，
// 2.5s 冷却防连环触发；不碰用户档位（临时覆盖，state().timeScale 报生效值）。
let autoBPT = false;
let _bptUntil = 0, _bptLast = 0;
let _bptEase = 0;                 // FX-581：子弹时间进出缓动 0→1（每帧向目标 lerp 0.12≈0.4s）
let _hitUntil = 0, _hitLast = 0;  // FX-532：强撞 hitstop 微顿（0.35x×60ms，独立 0.8s 冷却）
function effectiveTimeScale() {
  const hit = performance.now() < _hitUntil ? 0.35 : 1;
  return (timeScale + (0.25 - timeScale) * _bptEase) * hit;   // 子弹时间目标 0.25x（缓动过渡）
}
function maybeBulletTime(strength) {
  if (!autoBPT || mode !== 'run' || paused) return;
  const now = performance.now();
  if (now < _bptLast + 2500 || now < _bptUntil) return;   // 冷却中/已在慢放
  if (strength < 0.45 || effectiveTimeScale() !== timeScale || timeScale !== 1) return;
  _bptLast = now;
  _bptUntil = now + 1600;   // 1.2s 全速慢放 + ~0.4s 缓动入出补偿（FX-581）：保证谷底 0.25x 真正停稳
  const chip = $('modeChip');
  chip.textContent += ' · 子弹时间';
  chip.classList.add('grab');       // 同款琥珀高亮（复用 grab 反白样式）
}
// FX-532：强撞微顿——0.7 以上强击瞬间 60ms 0.35x（打击感），与子弹时间互相独立
function maybeHitstop(strength) {
  if (juice && juice.state().reducedMotion) return;   // FX-590 同口径：减动效不顿帧
  const now = performance.now();
  if (strength < 0.7 || now < _hitLast + 800 || mode !== 'run' || paused) return;
  _hitLast = now;
  _hitUntil = now + 60;
}

// ============ 教学讲解（R6-033）：模型拆题→关键事件 tips→场景内卡片+自动慢放 ============
// plan.teaching = 模型按题给的关键教学点（moment 枚举/title/formula/note，normalizeParse 已归一）。
// 事件检测：release=运行首帧、contact/ground=撞击对（ground=对家是地面）、highest/lowest=vy 变号、
// end=模拟 6s 自动收尾或用户暂停时。触发即：场景内卡片（3D 锚定跟随，textContent 防注入）+
// 录屏字幕（recorder.caption，公式进视频）+ 0.25x 教学慢放 1.6s（复用子弹时间缓动，不碰用户档位）。
let teachArmed = [];            // [{moment,title,formula,note,shot,focus,fired,at,sub}]
let teachDocSig = '';           // teachArmed 生成时消费的导演/结构相关文档签名；编辑漂移后绝不续播旧正向卡
let docEditRevision = 0;        // 只在 commit/undo/redo 递增；teachState/play 每次只做整数比对，不按帧序列化大文档
let teachDocRevision = -1;
let teachInvalid = false;       // commit 瞬间同步置位；tick 在重算前只停摆教学卡，绝不播 stale canonical
let _teachDocCheckTimer = 0;
let teachVyPrev = new Map();    // id -> prev vy（变号检测）
let teachVyPeak = new Map();    // id -> { up, down }（迟滞预备态：平滑摆动/振子缓慢过零点不漏检）
let teachFullPrev = new Map();
let teachChainDrive = new Map();  // id -> prev {x,y,z}（A3 turn：vx 变号检测）
let teachGroundPrev = new Map();// id -> prev 接触态（A3 leaveSurface）
let teachStill = new Map();     // id -> {wasMoving, sec}（A3 equilibrium）
let teachVertPrev = new Map();  // id -> {wasMoving}（A3 sinkFloat）
let teachSeen = false;          // release 已发（每轮 play 重置）
let teachT = 0;                 // 模拟秒累计（仅做时刻表基准，绝非无条件谢幕时限）
let camFollowId = null;         // 导演跟随焦点实体 ID
let teachEndSentinel = createEndSentinel();  // O-002：持续静止/周期节拍/终端后效纯状态机
let rutherfordEndWatch = null;          // 卢瑟福散射：近心点/出射远场物理终态观测（非计时器）
let _endDecisionDiag = null;
let slopePeak = 0, slopeLanded = false;
const SHOT_CN = { overview: '全景', oblique: '顶斜视', follow: '跟随', closeup: '特写', pair: '双体同框' };

// 教学合成语义缓存：键是 teachingDocSignature 覆盖的完整 teach-affecting 文档事实。
// forceSynth 为防止编辑后复用旧数值，会绕过 agentPlan；若没有缓存，undo 回精确原文档
// 也只能得到通用 fallback。这里只按“完全同签名”恢复最近一次成功装填的卡片，签名不同
// 永不命中；恢复是纯本地 JSON 复制，不触发模型调用，也不会复活语义不同的旧卡。
const TEACH_SYNTH_CACHE_CAP = 16;
const teachSynthCache = new Map();   // sig -> { teaching: [...] }
function _cleanTipsForSynthCache(tips) {
  return (tips || []).map((t) => {
    const c = JSON.parse(JSON.stringify(t || {}));
    delete c.fired; delete c._wall; delete c.at; delete c.skipped; delete c.skipReason; delete c.sub;
    return c;
  }).filter((t) => t && t.moment && t.title);
}
function rememberTeachingSynthesis(sig, tips) {
  const clean = _cleanTipsForSynthCache(tips);
  if (!sig || !clean.length) return;
  if (teachSynthCache.has(sig)) teachSynthCache.delete(sig);
  teachSynthCache.set(sig, { teaching: clean });
  while (teachSynthCache.size > TEACH_SYNTH_CACHE_CAP) {
    teachSynthCache.delete(teachSynthCache.keys().next().value);
  }
}
function cachedTeachingSynthesis(sig) {
  const hit = sig ? teachSynthCache.get(sig) : null;
  if (!hit) return null;
  // LRU  touch；返回值深复制，后续 fired/skipped 运行态绝不反写缓存。
  teachSynthCache.delete(sig);
  teachSynthCache.set(sig, hit);
  return _cleanTipsForSynthCache(hit.teaching);
}

function defaultShotForTip(tip) {
  const m = tip && tip.moment;
  if (m === 'contact' || m === 'turn' || m === 'ground' || m === 'leaveSurface' || m === 'equilibrium' || m === 'sinkFloat') return 'closeup';
  if (m === 'highest' || m === 'lowest' || m === 'at') return 'follow';
  if (m === 'release') {
    const dynCount = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false).length;
    return dynCount >= 2 ? 'pair' : (dynCount === 1 ? 'follow' : 'overview');
  }
  return 'overview';
}

function springCradleTips(c){
  return [
    {moment:'release',shot:'overview',title:'独立悬挂的摆球',note:'观察碰撞怎样把运动传给接有弹簧的端球；整个装置不是单振子。'},
    {moment:'contact',shot:'closeup',focus:c.ball.name,title:c.ball.name+' · 弹簧实测',formula:'|F弹| = k|ΔL|',
      note:'同一帧读取实际形变与胡克弹力。该力不含阻尼，不是端球合力。',springCradleReadout:true},
    {moment:'end',shot:'overview',title:'对照碰撞与弹簧响应',note:'只比较实际形变、弹力和摆球运动，不套单振子周期。'},
  ];
}
function buildFallbackTeaching(plan, d) {
  if ((plan?.motion === 'projectileToSlope' || plan?.sliding) && plan.teaching?.length) return plan.teaching;
  const dyn = d.entities.filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  const springs = d.entities.filter((e) => e.type === 'spring');
  const pulleys = d.entities.filter((e) => e.type === 'pulley');
  const ropes = d.entities.filter((e) => e.type === 'rope');
  const ramps = d.entities.filter((e) => e.type === 'ramp');
  const rollingRacers = dyn.filter((e) => e.params?.rollingRace === true);
  const emFields = d.entities.filter((e) => e.type === 'field');
  if (plan.emFamily === 'massSpectrometer' || isMassSpectrometerSceneDoc(d)) {
    const firstIon = dyn.find((e) => e.physics?.charge) || dyn[0];
    const detEnt = d.entities.find((e) => e.type === 'detector');
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: firstIon ? firstIon.name : '',
        title: '速度选择区 · 同速直通',
        formula: 'qE = qvB  ⇒  v_0 = E/B',
        note: '正交匀强电场与磁场中，仅速率满足 v₀ = E/B 的同位素受力平衡，沿直线进入分析区',
      },
      {
        moment: 'at',
        atSec: 1.6,
        shot: 'overview',
        focus: '',
        title: '纯磁场分析区 · 半径分离',
        formula: 'qvB = mv²/r  ⇒  r = mv/(|q|B)',
        note: '离开选择区后仅受洛伦兹力提供向心力，同电荷同速下质量越大、半圆偏转半径越大',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: detEnt ? detEnt.name : '',
        title: '荧光屏亮斑 · 质量比核验',
        formula: 'Δy = 2r ∝ m  ·  r_1:r_2:r_3 = m_1:m_2:m_3',
        note: '半圆返回入口平面处有限荧光屏，通过独立亮斑落点间距直接读出同位素质量比',
      },
    ];
  }
  const isVelSel = plan.emFamily === 'velocitySelector'
    || (emFields.some((e) => e.params?.field === 'electric') && emFields.some((e) => e.params?.field === 'magnetic'));
  const convEnt = (doc.entities || []).find((e) => e.type === 'conveyor');
  if (convEnt && dyn.length >= 1) {
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: dyn[0].name || '物块',
        title: '轻放物块 · 滑动摩擦加速',
        formula: 'a = μg',
        note: '物块无初速轻放至传送带，相对带面向后滑动，受向前滑动摩擦力做匀加速直线运动',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: '',
        title: '共速时刻 · 相对划痕与生热',
        formula: 't_1 = v_带/(μg), Δx = v_带²/(2μg), Q = ½mv_带²',
        note: '物块达带速后摩擦力归零随带匀速前进，对照共速时间 t₁、位移 x₁ 与摩擦生热 Q',
      },
    ];
  }
  const gyroEnt = (doc.entities || []).find((e) => e.type === 'gyroscope');
  if (gyroEnt) {
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: gyroEnt.name || '陀螺',
        title: '高速自转与水平重力矩',
        formula: 'τ = r × mg, L = I_s ω_s',
        note: '飞轮高速自转建立沿轴角动量 L，重力对固定支点产生水平力矩 τ',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: '',
        title: '稳态快进动与理论对照',
        formula: 'dL/dt = τ → Ω ≈ mgr / (I_s ω_s)',
        note: '重力矩使角动量矢量 L 水平转向形成圆周进动，对照实测进动率 Ω 与周期 T',
      },
    ];
  }
  const drEnt = (doc.entities || []).find((e) => e.type === 'doubleRodEM');
  if (drEnt) {
    const r1 = dyn.find((e) => e.id === drEnt.attach?.[0]) || dyn[0];
    const r2 = dyn.find((e) => e.id === drEnt.attach?.[1]) || dyn[1];
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: r1 ? r1.name : '',
        title: '双杆起动 · 初始加速度与感应电动势',
        formula: 'a₁(0) = F/m₁, a₂(0) = 0, ε(t) = BL(v₁ - v₂)',
        note: 't=0 时刻两杆速度差为零、安培力为零，主杆 ab 以最大加速度起动，随速度差增大回路产生感应电流',
      },
      {
        moment: 'at',
        atSec: 0.7,
        shot: 'overview',
        focus: r2 ? r2.name : '',
        title: '安培力双向耦合 · a₁ 减小、a₂ 增大',
        formula: 'I(t) = BL(v₁ - v₂)/R, F_A = BIL',
        note: '安培力阻碍主杆 ab、驱动从杆 cd，形成发光闭合电流回路；速度差与电流按时间常数 τ 指数趋近稳态',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: r1 ? r1.name : '',
        title: '稳态共加速与能量守恒核验',
        formula: 'a∞ = F/(m₁+m₂), Δv∞ = FRm₂/[B²L²(m₁+m₂)], W_F = ΔK + Q',
        note: '两杆达到相同加速度做匀加速运动，速度差与感应电流恒定，核验外力做功等于总动能增量与回路焦耳热之和',
      },
    ];
  }
  const fbEnt = (doc.entities || []).find((e) => e.type === 'flywheelBrake');
  if (fbEnt) {
    const rotor = dyn.find((e) => e.id === fbEnt.attach?.[1]) || dyn[0];
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: rotor ? rotor.name : '',
        title: '高速飞轮与盘式制动钳',
        formula: 'I = ½mR², τ_f = μNR_b',
        note: '飞轮绕竖直无摩擦轴承高速旋转，盘式制动钳在有效半径 R_b 处施加恒定反向摩擦阻力矩',
      },
      {
        moment: 'at',
        atSec: 1.5,
        shot: 'overview',
        focus: rotor ? rotor.name : '',
        title: '恒定阻力矩 · 匀角减速',
        formula: 'α = -τ_f/I, ω(t) = ω_0 - (τ_f/I)t',
        note: '角速度随时间线性下降，观察辐条转速放缓与制动钳的持续摩擦耗散',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: rotor ? rotor.name : '',
        title: '停转静止与动能耗散核验',
        formula: 't_stop = Iω_0/τ_f, Δθ = ½ω_0 t_stop, W = ½Iω_0²',
        note: '飞轮减至零角速度后由静摩擦钳定静止不反转，核验停转时间、总转角与摩擦耗散功',
      },
    ];
  }
  const tsEnt = (doc.entities || []).find((e) => e.type === 'torsionSpring');
  if (tsEnt) {
    const rotor = (doc.entities || []).find((e) => e.id === tsEnt.attach?.[1]) || dyn[0];
    const rName = rotor?.name || '圆盘';
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: rName,
        title: '扭转释放 · 最大恢复力矩',
        formula: 'τ_0 = -κ θ_0, α_0 = κ θ_0 / I',
        note: '圆盘从偏离零位 θ₀ 处静止释放，此时扭弹簧形变最大、恢复力矩与角加速度达到峰值',
      },
      {
        moment: 'at',
        atSec: 0.5,
        shot: 'closeup',
        focus: rName,
        title: '过零位 · 最大角速度',
        formula: 'I θ̈ + κ(θ - θ_eq) = 0',
        note: '特写圆盘辐条与橙色零位参考线：经过平衡位置时恢复力矩归零、转动动能最大',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: '',
        title: '实测周期对照扭摆公式',
        formula: 'T = 2π √(I / κ)',
        note: '对照实测过零周期 T 与理论值 2π√(I/κ)，核验转动惯量 I 与扭簧刚度 κ 的定量关系',
      },
    ];
  }
  const tdTable = (doc.entities || []).find((e) => e.params?.turntableDrop === 'table');
  const tdObj = (doc.entities || []).find((e) => e.params?.turntableDrop === 'object');
  if (tdTable && tdObj) {
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: tdTable.name || '转盘',
        title: '转盘稳定自转 · 落物偏心释放',
        formula: 'L_0 = I_0 ω_0',
        note: '转盘绕无摩擦竖直轴承稳定自转，落物从上方静止竖直下落（初始角动量为零）',
      },
      {
        moment: 'contact',
        shot: 'overview',
        focus: tdObj.name || '小物块',
        title: '落盘瞬间 · 摩擦转移角动量',
        formula: 'τ_内 抵消 → L_总 守恒',
        note: '落物触盘后受切向动摩擦力加速，同时对转盘施加反向阻力矩使其减速',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: '',
        title: '共转终态 · 角动量守恒与耗散',
        formula: 'I_0 ω_0 = (I_0 + m r_f² + I_self) ω_f',
        note: '对照末态共同角速度 ω_f 与角动量账 L_f，验证角动量守恒但摩擦生热致 ΔK < 0',
      },
    ];
  }
  if (isVelSel) {
    const mainEm = dyn[0] ? (dyn[0].name || dyn[0].type) : '';
    return [
      {
        moment: 'release',
        shot: 'overview',
        focus: mainEm,
        title: '正交电磁场与入射初速',
        formula: 'F = q(E + v×B), v_0 = E/B',
        note: '电场力 qE 与洛伦兹力 qvB 反向竞争，观察不同初速粒子射入正交场区',
      },
      {
        moment: 'end',
        shot: 'overview',
        focus: '',
        title: '速度筛选与屏上分离',
        formula: 'v = E/B → F_net = 0',
        note: 'v=E/B 粒子合力为零直线穿屏，快慢粒子向相反方向偏转并在分析屏上分离',
      },
    ];
  }
  const main = dyn[0] || null;
  const mainName = main ? (main.name || main.type) : '';
  const multiCompare = !springs.length && !pulleys.length && dyn.length >= 2 && (
    ropes.length === 2 || (!ropes.length && dyn.slice(1).some((b) => Math.hypot(
      (b.transform?.pos?.[0] || 0) - (main?.transform?.pos?.[0] || 0),
      (b.transform?.pos?.[2] || 0) - (main?.transform?.pos?.[2] || 0),
    ) > 0.65))
  );
  const detailShot = multiCompare ? 'overview' : 'closeup';
  const trackShot = multiCompare ? 'overview' : 'follow';
  const obsStr = (plan.observations && plan.observations.length) ? plan.observations.slice(0, 2).join('、') : (plan.goal || '物理过程演化');
  const clipObs = (s, max) => {
    const t = String(s || '').trim();
    if (t.length <= max) return t;
    const head = t.slice(0, max);
    const sep = Math.max(head.lastIndexOf('、'), head.lastIndexOf('，'), head.lastIndexOf('；'));
    if (sep >= Math.floor(max * 0.5)) return head.slice(0, sep);
    return head.slice(0, Math.max(4, max - 1)) + '…';
  };
  const out = [{
    moment: 'release',
    shot: multiCompare ? 'overview' : (pulleys.length || dyn.length >= 2 ? 'pair' : (main ? 'follow' : 'overview')),
    focus: mainName,
    title: '初始条件与求解目标',
    formula: springs.length ? 'F = -kx' : (pulleys.some((p) => p.params?.massivePulley === true) ? 'a = (m_1-m_2)g/(m_1+m_2+I/R²), α = a/R' : (pulleys.length ? 'a = (m_1-m_2)g/(m_1+m_2)' : (rollingRacers.length >= 2 ? 'a = g·sinθ/(1+β), v = ωR' : (ramps.length ? 'a = g(sinθ-μcosθ)' : 'ΣF = ma')))),
    note: rollingRacers.length >= 2
      ? '同坡同起跑线由静止释放，比较不同转动惯量 β 的纯滚动加速度差异'
      : `对照题干已知条件与求解目标（${clipObs(obsStr, 18)}），观察初态启动瞬间`,
  }];
  if (pulleys.length) {
    const isMP = pulleys.some((p) => p.params?.massivePulley === true);
    out.push({
      moment: 'end',
      shot: 'overview',
      focus: '',
      title: isMP ? '转动惯量与张力差总结' : '阿特伍德机加速度总结',
      formula: isMP ? 'T_1 - T_2 = I·α/R' : 'T = 2m_1m_2g/(m_1+m_2)',
      note: isMP
        ? '对照重轻两球位移曲线与滑轮角加速度 α，验证滑轮转动惯量降低系统加速度且 T1 > T2'
        : '对照重轻两球等大反向加速度与绳张力读数，验证连接体牛顿第二定律',
    });
    return out;
  }
  if (springs.length || plan.kind === 'spring') {
    out.push({
      moment: 'turn',
      shot: 'closeup',
      focus: '弹簧',
      title: '弹簧最大形变与折返',
      formula: 'E = 1/2kx² + 1/2mv²',
      note: '局部特写观察弹簧最大伸缩瞬间与速度反向折返细节',
    });
    out.push({
      moment: 'equilibrium',
      shot: 'closeup',
      focus: mainName || '弹簧',
      title: '受力平衡位置',
      formula: 'ΣF = 0',
      note: '观察合力为零时的位置特征，对应题中平衡态条件',
    });
  } else if (ramps.length) {
    // 斜坡题主体通常从持续接触状态起步；contact 表示新碰撞/冲击，
    // 不能把 continuous support 当碰撞节点等待，否则核心教学链永久悬空。
    out.push({
      moment: 'ground',
      shot: detailShot,
      focus: mainName,
      title: rollingRacers.length >= 2 ? '坡底先后到达与无滑核验' : '着地转化瞬间',
      formula: rollingRacers.length >= 2 ? 't ∝ √(1+β), v/(ωR) ≈ 1' : 'v² - v0² = 2ax',
      note: rollingRacers.length >= 2
        ? '观察不同 β 刚体到达坡底的先后顺序，核对纯滚动判据 v/(ωR) ≈ 1'
        : `观察滑到底部/着地瞬间状态，核对求解目标：${clipObs(obsStr, 14)}`,
    });
  } else {
    // onTrack 是持续约束而非碰撞事件；轨道题不得虚设 contact 节点。
    const trackBound = dyn.some((e) => e.physics && e.physics.onTrack);
    if (!trackBound) out.push({
      moment: 'contact',
      shot: detailShot,
      focus: mainName,
      title: '碰撞/接触临界细节',
      formula: 'm1v1+m2v2 = m1v1\'+m2v2\'',
      note: '局部观察接触瞬间的速度突变、反冲与受力转换',
    });
    if (dyn.length >= 1) {
      out.push({
        moment: 'highest',
        shot: trackShot,
        focus: mainName,
        title: '最高点/极值状态',
        formula: 'vy = 0',
        note: '观察物体到达最高点或极值位，对应势能峰值条件',
      });
    }
    out.push({
      moment: 'ground',
      shot: detailShot,
      focus: mainName,
      title: '着地/终态瞬间',
      formula: 'ΔEk + ΔEp = W_其他',
      note: `观察着地或末态瞬间，对照题干所求量：${clipObs(obsStr, 16)}`,
    });
  }
  out.push({
    moment: 'end',
    shot: 'overview',
    focus: '',
    title: '全过程规律总结',
    formula: '',
    note: rollingRacers.length >= 2
      ? '切回全景对照各道轨迹与时间比，验证 a = g·sinθ/(1+β) 纯滚动规律'
      : `切回全景对照轨迹与右侧曲线读数，验证「${clipObs(obsStr, 16)}」`,
  });
  return out.slice(0, 5);
}

function worldPosOfEnt(e) {
  if (!e) return null;
  const b = runtime.binds.get(e.id);
  if (b && b.mesh) {
    const p = b.mesh.position;
    return [p.x, p.y, p.z];
  }
  return (e.transform && Array.isArray(e.transform.pos)) ? [...e.transform.pos] : [0, 0, 0];
}

function estEntSpan(e) {
  if (!e || !e.params) return 0.4;
  const g = e.params;
  if (g.radius) return g.radius * 2;
  if (g.r) return g.r * 2;
  return Math.max(g.sx || 0, g.sy || 0, g.sz || 0, g.width || 0.35, g.height || 0.35, g.depth || 0.35, g.length || 0.35, 0.3);
}

function resolveFocusEntity(focusText, hitIds) {
  const f = String(focusText || '').trim().toLowerCase();
  const vis = doc.entities.filter((e) => e.visible !== false && e.type !== 'spring' && e.type !== 'rope');
  if (f) {
    const exact = vis.find((e) => (e.name || '').trim().toLowerCase() === f);
    if (exact) return exact;
    const part = vis.find((e) => {
      const n = (e.name || '').trim().toLowerCase();
      return n && (n.includes(f) || f.includes(n));
    });
    if (part) return part;
    const byType = vis.find((e) => f.includes(e.type.toLowerCase()));
    if (byType) return byType;
  }
  if (Array.isArray(hitIds) && hitIds.length) {
    const hitEnts = hitIds.map((id) => getEntity(doc, id)).filter((e) => e && e.visible !== false);
    const dynHit = hitEnts.find((e) => e.physics && e.physics.body === 'dynamic');
    if (dynHit) return dynHit;
    if (hitEnts[0]) return hitEnts[0];
  }
  return vis.find((e) => e.physics && e.physics.body === 'dynamic') || vis[0] || null;
}

let aiCamDirectOn = false;
let teachMomentCounts = new Map();
let teachMomentLastT = new Map();
let curActiveTip = null;
let curActiveTipStartMs = 0;
let curBridgeDone = false;
let curShotBeatIdx = 0;

function resolveLinkFocusMid(focusText) {
  const fLow = String(focusText || '').toLowerCase();
  const wantSpring = fLow.includes('弹簧') || fLow.includes('spring');
  const wantRope = fLow.includes('绳') || fLow.includes('rope');
  if (!wantSpring && !wantRope) return null;
  const link = doc.entities.find((e) => (
    (wantSpring ? e.type === 'spring' : e.type === 'rope')
    && Array.isArray(e.attach) && e.attach.length === 2
  )) || doc.entities.find((e) => (e.type === 'spring' || e.type === 'rope') && Array.isArray(e.attach) && e.attach.length === 2);
  if (!link) return null;
  const eA = getEntity(doc, link.attach[0]);
  const eB = getEntity(doc, link.attach[1]);
  const pA = worldPosOfEnt(eA);
  const pB = worldPosOfEnt(eB);
  if (!pA || !pB) return null;
  const mid = [(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2, (pA[2] + pB[2]) / 2];
  return { entity: link, eA, eB, pairIds: [link.attach[0], link.attach[1]], posA: pA, posB: pB, mid };
}

function resolvePairEntities(hitIds, focusText = '') {
  let eA = null, eB = null;
  if ((agentPlan && agentPlan.complexChain) && /木板|plank/i.test(String(focusText || ''))) {
    const ents = doc.entities || [];
    eA = ents.find((e) => (e.name || '').includes('滑块')) || ents.find((e) => e.physics?.frictionPairRole === 'block');
    eB = ents.find((e) => (e.name || '').includes('木板')) || ents.find((e) => e.physics?.frictionPairRole === 'plank');
  }
  if (Array.isArray(hitIds) && hitIds.length >= 2) {
    const hA = getEntity(doc, hitIds[0]), hB = getEntity(doc, hitIds[1]);
    if (hA && hB && hA.type !== 'ground' && hB.type !== 'ground') { eA = hA; eB = hB; }
  }
  if (!eA || !eB) {
    const link = doc.entities.find((e) => (e.type === 'spring' || e.type === 'rope') && Array.isArray(e.attach) && e.attach.length === 2);
    if (link) {
      eA = getEntity(doc, link.attach[0]);
      eB = getEntity(doc, link.attach[1]);
    } else {
      const dyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
      if (dyn.length >= 2) { eA = dyn[0]; eB = dyn[1]; }
      else {
        const pul = doc.entities.find((e) => e.type === 'pulley');
        if (pul && dyn[0]) { eA = pul; eB = dyn[0]; }
      }
    }
  }
  const pA = worldPosOfEnt(eA), pB = worldPosOfEnt(eB);
  if (!eA || !eB || !pA || !pB) return null;
  const mid = [(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2, (pA[2] + pB[2]) / 2];
  return { pairIds: [eA.id, eB.id], posA: pA, posB: pB, mid, span: Math.hypot(pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]) };
}

function resolveTipFocus(tip, eventPos, hitIds) {
  const shot = tip.shot || defaultShotForTip(tip);
  const focusText = String(tip.focus || '');
  const linkInfo = resolveLinkFocusMid(focusText);
  if (shot === 'pair') {
    const pair = resolvePairEntities(hitIds, focusText);
    if (pair) return { aim: pair.mid, focusId: null, pairIds: pair.pairIds, posA: pair.posA, posB: pair.posB, target: null, span: pair.span };
  }
  if (linkInfo) {
    const span = Math.hypot(linkInfo.posB[0] - linkInfo.posA[0], linkInfo.posB[1] - linkInfo.posA[1], linkInfo.posB[2] - linkInfo.posA[2]);
    return { aim: linkInfo.mid, focusId: null, pairIds: linkInfo.pairIds, posA: linkInfo.posA, posB: linkInfo.posB, target: linkInfo.eB || linkInfo.eA, span: Math.max(0.4, span * 0.65) };
  }
  const target = resolveFocusEntity(focusText, hitIds);
  if (shot === 'oblique' && target && target.type === 'track') {
    const pos = worldPosOfEnt(target) || [0, 0, 0];
    const sc = (target.transform && Array.isArray(target.transform.scale)) ? (target.transform.scale[0] || 1) : 1;
    const lc = TRACK_META.loopCenter || [1.15, 0.70];
    const zMid = 0.5 * ((TRACK_META.zIn ?? -0.26) + (TRACK_META.zOut ?? 0));
    return {
      aim: [pos[0] + lc[0] * sc, pos[1] + lc[1] * sc, pos[2] + zMid * sc],
      focusId: null,
      pairIds: null,
      posA: null,
      posB: null,
      target,
      span: (TRACK_META.loopRadiusEff || 0.46) * 2.25 * sc,
    };
  }
  const tp = worldPosOfEnt(target);
  let aim = tp || eventPos || null;
  let pairIds = null;
  if (Array.isArray(hitIds) && hitIds.length >= 2 && tip.moment === 'contact') {
    const hA = getEntity(doc, hitIds[0]), hB = getEntity(doc, hitIds[1]);
    if (hA && hB && hA.type !== 'ground' && hB.type !== 'ground') pairIds = [hA.id, hB.id];
  }
  if (eventPos && tp && (tip.moment === 'contact' || tip.moment === 'ground')) {
    aim = [eventPos[0] * 0.65 + tp[0] * 0.35, eventPos[1] * 0.65 + tp[1] * 0.35, eventPos[2] * 0.65 + tp[2] * 0.35];
  } else if (eventPos && !tp) {
    aim = eventPos;
  }
  let baseSpan = target ? estEntSpan(target) : 0.45;
  const dynList = (doc && doc.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  const hasCoupledLinks = (doc && doc.entities || []).some((e) => e.type === 'spring' || e.type === 'rope' || e.type === 'pulley');
  const chainWide = !!(agentPlan && agentPlan.complexChain);
  if (!chainWide && dynList.length >= 2 && (hasCoupledLinks || tip.moment === 'contact')) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const d of dynList) {
      const p = worldPosOfEnt(d);
      if (!p) continue;
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    const groupSpan = Number.isFinite(minX) ? Math.hypot(maxX - minX, maxY - minY) : 0;
    baseSpan = Math.max(baseSpan, Math.min(0.82, groupSpan * 0.42 + 0.35));
    if (aim && Number.isFinite(minX) && hasCoupledLinks) {
      const gx = (minX + maxX) * 0.5, gy = (minY + maxY) * 0.5;
      aim = [aim[0] * 0.65 + gx * 0.35, aim[1] * 0.7 + gy * 0.3, aim[2]];
    }
  }
  return {
    aim,
    focusId: (!pairIds && target) ? target.id : null,
    pairIds,
    posA: null,
    posB: null,
    target,
    span: baseSpan,
  };
}

// ============ O-002 恢复导演（A-07 唯一归还入口） ============
// 用户接管相机后，舞台下缘浮出「⏯ 恢复导演」；点击=归还控制权并按包络重取景。
// 按钮动态挂载（不动 index.html 布局），可见性由低频轮询同步（拖拽发生在 viewport 内部）。
let _resumeDirBtn = null;
let _resumeDirLastChk = 0;
function updateResumeDirBtn() {
  const st = $('stage');
  if (!st) return;
  const directed = !!(aiCamDirectOn || agentPlanApplied || projectorOn);
  const want = viewport.isUserCamOverridden() && mode === 'run' && directed;
  if (want && !_resumeDirBtn) {
    const b = document.createElement('button');
    b.id = 'btnResumeDir';
    b.type = 'button';
    b.textContent = '⏯ 恢复导演';
    b.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);bottom:12px;z-index:12;'
      + 'padding:5px 14px;border-radius:999px;border:1px solid var(--line-strong);'
      + 'background:rgba(255,255,255,.94);backdrop-filter:blur(8px);color:var(--accent-hi);'
      + 'font-size:12px;font-weight:600;cursor:pointer;box-shadow:var(--shadow-float);font-family:var(--sans)';
    b.onclick = () => {
      viewport.clearUserCamOverride();
      // 恢复的是导演状态机里的「当前/下一镜头」，不是无叙事的全景重置。
      const restoreTip = curActiveTip
        || teachArmed.find((x) => !x.fired && x.moment !== 'end')
        || teachArmed.find((x) => x.moment === 'end' && !x.fired)
        || teachArmed.find((x) => x.moment === 'end' && x.fired);
      if (restoreTip) directCameraForTip(restoreTip, null, null, true);
      else viewport.focusScene();
      toast('已恢复导演运镜');
      updateResumeDirBtn();
    };
    st.appendChild(b);
    _resumeDirBtn = b;
  }
  if (!want && _resumeDirBtn) {
    _resumeDirBtn.remove();
    _resumeDirBtn = null;
  }
}
function pollResumeDirBtn(nowMs) {
  if (nowMs - _resumeDirLastChk < 400) return;
  _resumeDirLastChk = nowMs;
  updateResumeDirBtn();
}

// ============ O-002 运动包络（A-06/A-08 根治） ============
// 静态解析包络（motionEnvelope：绳摆可达域/滑轮行程/弹道外推/装置初始位）
// ∪ 在线滑窗（运行中实测轨迹，坠出世界的点不录入）＝取景与收尾的唯一真源。
// 世界地面线 floorY 以下的体视为「离世」：不进包络、不做收尾焦点（A-08 空场根治）。
let _envStatic = null;        // 静态包络（doc 变更即失效）
let _envStaticKey = '';
let _envOnline = null;        // 在线实测包络 {min,max}
let _envFloorY = null;
let _terminalLoci = new Map();  // id -> 最后在世位置/时刻（end 构图锚，不用空轨迹质心）
let _safetyShotFloor = 0;       // 当前导演镜头的设计最近距离（连续安全重取景只许更保守）

function _envResetOnline() {
  _envOnline = null;
  _terminalLoci = new Map();
  _envStatic = null;
  _envStaticKey = '';
}
function sceneStaticEnvelope() {
  const key = `${runtime.epoch}|${(doc.entities || []).length}`;
  if (_envStatic && _envStaticKey === key) return _envStatic;
  _envStatic = motionEnvelope(doc.entities || [], { gravity: Math.abs(doc.gravity ?? -9.81), horizon: 2.8 });
  _envStaticKey = key;
  if (_envStatic && _envStatic.floorY != null) _envFloorY = _envStatic.floorY;
  else if (_envStatic) _envFloorY = null;
  return _envStatic;
}
function worldFloorY() {
  const env = sceneStaticEnvelope();
  return env && env.floorY != null ? env.floorY : null;
}
// 离世判定：有地面时掉到地面顶面 0.5m 以下即「离开教学世界」（无限坠落不取景）
function isOutOfWorld(pos) {
  const fy = worldFloorY();
  if (fy == null || !Array.isArray(pos)) return false;
  return pos[1] < fy - 0.5;
}
// 在线滑窗录入（tick 节流调用）：只录世界内的位置，坠落段永不进包络
function envTrackOnline() {
  const fy = worldFloorY();
  for (const e of doc.entities || []) {
    if (!e.physics || e.physics.body !== 'dynamic' || e.visible === false) continue;
    const p = worldPosOfEnt(e);
    if (!p) continue;
    if (fy != null && p[1] < fy - 0.35) continue;
    _terminalLoci.set(e.id, { pos: [...p], t: runtime.simT, kind: 'last-in-world' });
    if (!_envOnline) _envOnline = { min: [...p], max: [...p] };
    else {
      for (let k = 0; k < 3; k++) {
        _envOnline.min[k] = Math.min(_envOnline.min[k], p[k]);
        _envOnline.max[k] = Math.max(_envOnline.max[k], p[k]);
      }
    }
  }
}
// 合成包络：静态 ∪（在线∩世界内） ∪ 当前在位实体——收尾取景不追坠体、不含无限坠落段
function sceneMotionBox() {
  const st = sceneStaticEnvelope();
  let min = st ? [...st.min] : null;
  let max = st ? [...st.max] : null;
  const merge = (p) => {
    if (!min) { min = [...p]; max = [...p]; return; }
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
  };
  if (_envOnline) { merge(_envOnline.min); merge(_envOnline.max); }
  // 在世动态体的当前位置并入（跟拍/全景不看尸体——但仍在世界内的必须入画）
  let liveCount = 0;
  for (const e of doc.entities || []) {
    if (!e.physics || e.physics.body !== 'dynamic' || e.visible === false) continue;
    const p = worldPosOfEnt(e);
    if (!p || isOutOfWorld(p)) continue;
    liveCount++;
    merge(p);
  }
  if (!min) return null;
  const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const dx = max[0] - min[0], dy = max[1] - min[1], dz = max[2] - min[2];
  return { min, max, center, span: Math.max(0.8, Math.hypot(dx, dy, dz)), xSpan: dx, ySpan: dy, zSpan: dz, liveCount };
}


function _boxFromPoints(points, pad = 0.12, pointPads = null) {
  const pts = (points || []).filter((p) => Array.isArray(p) && p.every(Number.isFinite));
  if (!pts.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let pi = 0; pi < pts.length; pi++) {
    const q = pts[pi];
    const pp = pad + (pointPads && Number.isFinite(pointPads[pi]) ? pointPads[pi] : 0);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], q[k] - pp); max[k] = Math.max(max[k], q[k] + pp); }
  }
  const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const dx = max[0] - min[0], dy = max[1] - min[1], dz = max[2] - min[2];
  return { min, max, center, span: Math.max(0.35, Math.hypot(dx, dy, dz)), xSpan: dx, ySpan: dy, zSpan: dz };
}
// end 构图锚：在世动态体当前位置 + 离世者最后在世位置 + 非地面装置/支撑件。
// 与历史轨迹包络不同，它锚定“终态在哪里”，不会因空轨迹质心把收官镜头对准空场。
function sceneTerminalBox() {
  const pts = [];
  const pads = [];
  const pushAnchor = (e, p) => {
    pts.push(p);
    // 终态构图同样不是质点构图：spin 转台/大型滑轨的可视半径必须留在安全盒内，
    // 否则 end 后安全框退化成小 padding，相机会重新贴近并让用户看不到完整终态。
    pads.push(Math.max(0.10, estEntSpan(e) * 0.5 + 0.05));
  };
  for (const e of doc.entities || []) {
    if (!e.visible || e.visible === false) continue;
    if (e.physics?.body === 'dynamic') {
      const p = worldPosOfEnt(e);
      const loc = _terminalLoci.get(e.id);
      if (p && !isOutOfWorld(p)) pushAnchor(e, p);
      else if (loc) pushAnchor(e, loc.pos);
    } else if (!['ground', 'rope', 'spring', 'rod'].includes(e.type)) {
      const p = worldPosOfEnt(e);
      if (p) pushAnchor(e, p);
    }
  }
  return _boxFromPoints(pts, 0.12, pads) || sceneMotionBox();
}
// 连续安全框：当前在世核心动态体 + 0.42s 速度前瞻；end 已发则锁定终态/装置锚。
function currentSafetyBox() {
  if (teachArmed.some((x) => x.moment === 'end' && x.fired)) return sceneTerminalBox();
  const pts = [];
  const pads = [];
  for (const e of doc.entities || []) {
    if (!e.physics || e.physics.body !== 'dynamic' || e.visible === false) continue;
    const p = worldPosOfEnt(e);
    if (!p || isOutOfWorld(p)) continue;
    // 核心集不是质点集：大型动态装置（spin 转台）自身的可视半径也必须参与安全取景，
    // 否则连续重取景会把相机拉到「中心在画内、实体占满全屏」的伪安全状态。
    const bodyPad = Math.max(0.10, estEntSpan(e) * 0.5 + 0.04);
    pts.push(p); pads.push(bodyPad);
    const b = runtime.binds.get(e.id);
    // Boris 带电粒子没有 Rapier body；陀螺/自定义积分通道也可能不是刚体。
    // 安全框前瞻必须读当前积分态，不能静默丢前瞻或回读初始 linvel。
    const pv = b && !b.body && b.particle ? b.particle.vel : null;
    const v = b && b.body && b.body.linvel ? b.body.linvel() : (pv ? { x: pv[0], y: pv[1], z: pv[2] } : null);
    if (v) {
      pts.push([p[0] + (v.x ?? 0) * 0.42, p[1] + (v.y ?? 0) * 0.42, p[2] + (v.z ?? 0) * 0.42]);
      pads.push(bodyPad);
    }
  }
  const card = $('teachCard');
  if (card && card.classList.contains('on')) {
    for (const id of [card._focusId, ...(card._pairIds || [])]) {
      const ent = id && getEntity(doc, id);
      const p = ent && worldPosOfEnt(ent);
      if (p) { pts.push(p); pads.push(Math.max(0.10, estEntSpan(ent) * 0.5 + 0.04)); }
    }
  }
  return _boxFromPoints(pts, 0.06, pads);
}

function directorGroupBox() {
  const box = sceneMotionBox();
  if (!box) return null;
  const ents = (doc && doc.entities) || [];
  const dyn = ents.filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  const hasLinks = ents.some((e) => e.type === 'spring' || e.type === 'rope' || e.type === 'pulley');
  return { center: box.center, span: Math.max(1.4, box.span), coupled: hasLinks || dyn.length >= 2, box };
}

function currentStageAspect() {
  const st = $('stage');
  if (!st) return 1.6;
  const w = st.clientWidth || (innerWidth - 356);
  const h = Math.max(240, st.clientHeight || (innerHeight - 90));
  return w / h;
}

// O-002 界面安全区（A-06）：测量常驻 HUD（守恒条/曲线面板/矢量图例/性能表）对舞台四缘的
// 真实遮挡比例，焦点取景按扣除后的可见矩形适配。卡片不入账——卡片已由 pickSmartCardSlot
// 主动避让实体。结果缓存 600ms（面板开关不频繁，逐帧测量浪费）。
let _safeMarginsCache = null;
let _safeMarginsAt = 0;
function stageSafeMargins() {
  const now = performance.now();
  if (_safeMarginsCache && now - _safeMarginsAt < 600) return _safeMarginsCache;
  _safeMarginsAt = now;
  const st = $('stage');
  const out = { x: 0.06, y: 0.10, left: 0.03, right: 0.03, top: 0.04, bottom: 0.06 };
  if (!st) { _safeMarginsCache = out; return out; }
  const r = st.getBoundingClientRect();
  if (!(r.width > 100)) { _safeMarginsCache = out; return out; }
  let ml = 0.02, mr = 0.02, mt = 0.03, mb = 0.05;
  for (const id of ['vecLegend', 'perfHud', 'consbar', 'curvePanel']) {
    const el = $(id);
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || Number(cs.opacity) < 0.05) continue;
    const er = el.getBoundingClientRect();
    if (er.width < 4 || er.height < 4) continue;
    // 与舞台相交才计遮挡；按相交缘换算比例
    const ox1 = Math.max(er.left, r.left), ox2 = Math.min(er.right, r.right);
    const oy1 = Math.max(er.top, r.top), oy2 = Math.min(er.bottom, r.bottom);
    if (ox2 <= ox1 || oy2 <= oy1) continue;
    if (ox1 - r.left < r.width * 0.30) ml = Math.max(ml, (ox2 - r.left) / r.width);
    if (r.right - ox2 < r.width * 0.30) mr = Math.max(mr, (r.right - ox1) / r.width);
    if (oy1 - r.top < r.height * 0.30) mt = Math.max(mt, (oy2 - r.top) / r.height);
    if (r.bottom - oy2 < r.height * 0.35) mb = Math.max(mb, (r.bottom - oy1) / r.height);
  }
  out.left = Math.min(0.3, ml); out.right = Math.min(0.3, mr);
  out.top = Math.min(0.3, mt); out.bottom = Math.min(0.35, mb);
  out.x = Math.min(0.5, out.left + out.right);
  out.y = Math.min(0.55, out.top + out.bottom);
  _safeMarginsCache = out;
  return out;
}

// A focused waterline shot is available only to a concluded one-tank native
// float lesson, not a generic zoom, dual-tank comparison or pressure lesson.
let floatingWindow=null, floatingReadout=null;

function singleFloatingParts(d=doc){
  if(d?.entities?.length!==2||!(d.gravity<0))return null;
  const t=d.entities.find(e=>e.type==='tank'&&e.params?.agentTankHeave);
  const b=d.entities.find(e=>e.type==='sphere'&&e.physics?.body==='dynamic'&&e.params?.agentTankHeave);
  if(!t||!b||[t,b].some(e=>e.transform.scale?.some(x=>x!==1))||t.transform.rot?.some(x=>x!==0))return null;
  const r=b.params.radius,volume=4*Math.PI*r**3/3,rho=t.params.density,m=b.physics.mass;
  if(!(r>0&&m>0&&m<rho*volume))return null;
  const bounds=tankLiquidBounds(t.transform.pos,t.params);
  return {t,b,r,rho,volume,bounds};
}

function floatPose(shot){
  const camera=viewport.camera;
  if(!camera.isPerspectiveCamera||!(camera.aspect>0))return;
  const margins=stageSafeMargins();
  const d=fitCameraDistanceForBox(shot.box,shot.center,shot.dir,{fovDeg:camera.fov,aspect:camera.aspect,
    marginX:Math.max(.13,margins.x||0),marginY:Math.max(.16,margins.y||0),near:camera.near});
  viewport.snapToPose(shot.center.map((v,i)=>v+d*shot.dir[i]),shot.center);
  camFollowId=null;
  shot.aspect=camera.aspect;
}

function buildFloatingWindow(tracks){
  const x=singleFloatingParts();
  if(!x||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return null;
  const tr=tracks.find(t=>t.id===x.b.id);
  if(!tr?.pts.length)return null;
  const pts=[x.b.transform.pos,...tr.pts],lo=pts.reduce((a,p)=>Math.min(a,p[1]-x.r),Infinity);
  const hi=pts.reduce((a,p)=>Math.max(a,p[1]+x.r),-Infinity);
  if(lo<x.bounds.min[1]||pts.some(p=>[0,2].some(k=>p[k]-x.r<x.bounds.min[k]||p[k]+x.r>x.bounds.max[k])))return null;
  const [tx,ty,tz]=x.t.transform.pos,{sx,sy,sz}=x.t.params;
  // Keep the complete lip and liquid surface. Only the unused deep wall below
  // the genuine observed sphere sweep can leave the frame.
  const mn=[tx-sx/2,Math.max(x.bounds.min[1],lo-x.r),tz-sz/2];
  const mx=[tx+sx/2,Math.max(ty+sy/2,hi),tz+sz/2];
  const shot={d:doc,tank:x.t.id,ball:x.b.id,r:x.r,
    tankSig:JSON.stringify([x.t.transform,x.t.params]),ballSig:JSON.stringify([x.b.transform,x.b.params,x.b.physics]),
    box:{min:mn,max:mx},center:mn.map((v,i)=>(v+mx[i])/2),dir:new THREE.Vector3(.17,.17,1).normalize().toArray()};
  floatPose(shot);
  floatingWindow=shot;
  return shot;
}

function holdFloatingWindow(){
  const s=floatingWindow;
  if(!s||s.d!==doc||!viewport.camera.isPerspectiveCamera)return false;
  const t=runtime.binds.get(s.tank),b=runtime.binds.get(s.ball);
  if(!t||!b||JSON.stringify([t.entity.transform,t.entity.params])!==s.tankSig||
    JSON.stringify([b.entity.transform,b.entity.params,b.entity.physics])!==s.ballSig){
    floatingWindow=null;return false;
  }
  const p=b.mesh.position,r=s.r,m=s.box.min,M=s.box.max;
  if([p.x,p.y,p.z].some((v,i)=>v-r<m[i]||v+r>M[i])){
    floatingWindow=null;return false;  // outside the certified context: normal camera safety resumes
  }
  if(viewport.camera.aspect!==s.aspect)floatPose(s);
  return true;
}

function floatingOutlineTrack(track,r){
  // The measured ball is not a massless center curve. Four true surface
  // points in the current camera basis give a conservative outline bound.
  const q=viewport.camera.quaternion;
  const right=new THREE.Vector3(1,0,0).applyQuaternion(q).multiplyScalar(r);
  const up=new THREE.Vector3(0,1,0).applyQuaternion(q).multiplyScalar(r);
  return {...track,pts:track.pts.flatMap(p=>[right,up].flatMap(v=>[-1,1].map(s=>{
    const w=new THREE.Vector3(...p).addScaledVector(v,s);
    return ndcOf(w.toArray());
  })))};
}

function updateFloatingReadout(){
  const out=floatingReadout;
  if(!out?.isConnected)return;
  const x=singleFloatingParts();if(!x)return;
  const b=runtime.binds.get(x.b.id);if(!b)return;
  const frac=submergedVolume('sphere',null,b.mesh.position.toArray(),x.r,x.bounds.min,x.bounds.max)/x.volume;
  setTxt(out,`当前浸没 ${(frac*100).toFixed(1)}% · 平衡预测 ${(x.b.physics.mass/(x.rho*x.volume)*100).toFixed(1)}%`);
}

function directCameraForTip(tip, eventPos, hitIds, forceDirect = false) {
  const info = resolveTipFocus(tip, eventPos, hitIds);
  const meta = { pos: info.aim || eventPos || null, focusId: info.focusId, pairIds: info.pairIds };
  if(!forceDirect&&!viewport.isUserCamOverridden()&&holdFloatingWindow())return meta;
  // 普通「运行」保留讲摩擦所需的坡面与水平基准；显式调用导播并不受限。
  if (!forceDirect && holdSimpleSlopeView()) return meta;
  if (forceDirect) viewport.clearUserCamOverride();
  if (!forceDirect && ((!aiCamDirectOn && !agentPlanApplied) || viewport.isUserCamOverridden())) return meta;
  const shot = tip.shot || defaultShotForTip(tip);
  const axes = analyzeSceneAxes(doc.entities);
  const curCam = [viewport.camera.position.x, viewport.camera.position.y, viewport.camera.position.z];
  const curTgt = [viewport.controls.target.x, viewport.controls.target.y, viewport.controls.target.z];
  let vel = null;
  if (info.target) {
    const rb = runtime.binds.get(info.target.id);
    const pv = rb && !rb.body && rb.particle ? rb.particle.vel : null;
    const lv = (rb && rb.body) ? rb.body.linvel() : pv;
    if (lv) vel = [lv.x ?? lv[0] ?? 0, lv.y ?? lv[1] ?? 0, lv.z ?? lv[2] ?? 0];
  }
  const envBox = tip.moment === 'end' ? sceneTerminalBox() : sceneMotionBox();
  const pose = planDirectorPose({
    shot,
    moment: tip.moment,
    focusPos: info.aim,
    focusSpan: info.span,
    pairPosA: info.posA,
    pairPosB: info.posB,
    velocity: vel,
    currentCamPos: curCam,
    currentTarget: curTgt,
    sceneAxes: axes,
    groupBox: directorGroupBox(),
    stageAspect: currentStageAspect(),
    beatIndex: curShotBeatIdx,
    envelopeBox: envBox,
    safetyBox: currentSafetyBox(),
    safeMargins: stageSafeMargins(),
    fovDeg: viewport.camera && viewport.camera.fov ? viewport.camera.fov : 42,
  });
  window.__directorDebug = {
    moment: tip.moment, shot, focus: tip.focus,
    aim: info.aim, span: info.span, targetName: info.target && info.target.name,
    pairIds: info.pairIds, posA: info.posA, posB: info.posB,
    sceneAxes: axes, groupBox: directorGroupBox(), pose,
    camBefore: [curCam, curTgt], userOverride: viewport.isUserCamOverridden(),
    aiCamDirectOn, agentPlanApplied,
  };
  // O-002/A-06：特写镜头同样跟拍主体（target 贴主体、相机保距随行），不再停格目送主体出画
  camFollowId = ((pose.mode === 'follow' || shot === 'closeup')
    && info.target && info.target.physics && info.target.physics.body === 'dynamic')
    ? info.target.id
    : null;
  const dur = (forceDirect && pose.mode === 'follow') ? 260
    : (pose.mode === 'follow' ? 900 : (pose.shot === 'oblique' ? 1150 : (pose.shot === 'closeup' ? 1350 : 1550)));
  _safetyShotFloor = Math.hypot(pose.pos[0] - pose.target[0], pose.pos[1] - pose.target[1], pose.pos[2] - pose.target[2]);
  viewport.directorCut(pose, dur);
  return meta;
}


// O-002 连续安全重取景：导演镜头不是一次性静态构图。核心动态集合在镜头飞行/停留
// 期间持续膨胀时，目标点与距离每帧做有界修正——不是重启 cut，不打断叙事节奏；
// 透视适配用 director.js 的逐角精确不等式，而不是宽度拍脑袋系数。
function tickDirectorSafety() {
  if (mode !== 'run' || (!aiCamDirectOn && !agentPlanApplied) || viewport.isUserCamOverridden()) return;
  if (viewport._fly || viewport._focusAnim) return;
  if(holdFloatingWindow() || holdSimpleSlopeView() || elevatorScaleRows().length===3 || cartRecoilLive() || classLeverStation() || runtime.orbitComparison)return;
  const sb = currentSafetyBox();
  if (!sb || !Array.isArray(sb.center)) return;
  const cam = viewport.camera, ctrl = viewport.controls;
  const desiredT = new THREE.Vector3(sb.center[0], sb.center[1], sb.center[2]);
  const pa = viewport._poseAnim && viewport._poseAnim.kind === 'director' ? viewport._poseAnim : null;
  if (pa) {
    const et = pa.endTarget;
    const dx = (desiredT.x - et[0]) * 0.10, dy = (desiredT.y - et[1]) * 0.10, dz = (desiredT.z - et[2]) * 0.10;
    if (dx * dx + dy * dy + dz * dz > 1e-8) {
      et[0] += dx; et[1] += dy; et[2] += dz;
      pa.endPos[0] += dx; pa.endPos[1] += dy; pa.endPos[2] += dz;
    }
  }
  const curT = ctrl.target.clone();
  const delta = desiredT.clone().sub(curT);
  const urgency = Math.min(0.22, Math.max(0.055, delta.length() * 0.18));
  const step = delta.multiplyScalar(urgency);
  if (step.lengthSq() > 1e-9) {
    ctrl.target.add(step);
    cam.position.add(step);
  }
  const off = cam.position.clone().sub(ctrl.target);
  const curD = off.length();
  if (!(curD > 1e-5)) return;
  const margins = stageSafeMargins();
  const need = fitCameraDistanceForBox(sb, [ctrl.target.x, ctrl.target.y, ctrl.target.z], [off.x, off.y, off.z], {
    fovDeg: cam.fov || 42,
    aspect: currentStageAspect(),
    marginX: Math.max(0.035, margins.x || 0.06),
    marginY: Math.max(0.045, margins.y || 0.10),
    minDistance: 0.65,
  }) * 1.045;
  const floor = Math.max(0.55, _safetyShotFloor || 0);
  const desiredD = Math.max(need, floor);
  let nextD = curD;
  if (desiredD > curD * 1.006) nextD = curD + (desiredD - curD) * 0.48;       // 出画风险优先，快速拉远
  else if (desiredD < curD * 0.985) nextD = curD + (desiredD - curD) * 0.018;  // 回到安全区只缓慢收复，防呼吸抖动
  if (Math.abs(nextD - curD) > 1e-5) {
    off.normalize().multiplyScalar(nextD);
    cam.position.copy(ctrl.target).add(off);
  }
  // 关键所有权：安全距离必须写回导演动画/呼吸的底层目标，否则下一帧 tickPose/breathe
  // 会把本帧修正抹掉，出现「中心仍在画内但大实体占满全屏」的伪安全（spin 实锤）。
  if (pa && Array.isArray(pa.endPos) && Array.isArray(pa.endTarget)) {
    const eo = [pa.endPos[0] - pa.endTarget[0], pa.endPos[1] - pa.endTarget[1], pa.endPos[2] - pa.endTarget[2]];
    const el = Math.hypot(eo[0], eo[1], eo[2]);
    if (el > 1e-5 && desiredD > el * 1.01) {
      const nd = Math.min(desiredD, Math.max(el * 1.18, el + 0.35));
      pa.endPos = [pa.endTarget[0] + eo[0] / el * nd, pa.endTarget[1] + eo[1] / el * nd, pa.endTarget[2] + eo[2] / el * nd];
    }
  } else if (viewport._breathe) {
    const b = viewport._breathe;
    const bl = Math.hypot(b.centerPos[0] - b.target[0], b.centerPos[1] - b.target[1], b.centerPos[2] - b.target[2]);
    const tl = Math.hypot(b.target[0] - ctrl.target.x, b.target[1] - ctrl.target.y, b.target[2] - ctrl.target.z);
    if ((bl > 1e-5 && desiredD > bl * 1.04) || tl > 0.18) viewport._breathe = null;
  }
  window.__directorSafetyDiag = {
    simT: runtime.simT, curD, need, desiredD, floor,
    center: [...sb.center], span: sb.span,
    anim: !!pa, breathe: !!viewport._breathe,
  };
  ctrl.update();
  viewport.markDirty();
}

function tickDirectorBridge() {
  // 禁用 1550ms 机械中途强拉全景，保持三段式克制导演节奏，避免画面突兀跳切
  if (true) return;
  if (mode !== 'run' || paused || (!aiCamDirectOn && !agentPlanApplied) || viewport.isUserCamOverridden()) return;
  if (!curActiveTip || curBridgeDone) return;
  const remaining = teachArmed.filter((t) => !t.fired && t !== curActiveTip);
  if (!remaining.length) return;
  remaining.sort((a, b) => {
    if (a.moment === 'end' && b.moment !== 'end') return 1;
    if (b.moment === 'end' && a.moment !== 'end') return -1;
    return (a.atSec || 999) - (b.atSec || 999);
  });
  const nextTip = remaining[0];
  const elapsed = performance.now() - curActiveTipStartMs;
  if (nextTransitionBridge(curActiveTip, nextTip, elapsed, !!camFollowId) !== 'pullback') return;
  curBridgeDone = true;
  const axes = analyzeSceneAxes(doc.entities);
  const curCam = [viewport.camera.position.x, viewport.camera.position.y, viewport.camera.position.z];
  const curTgt = [viewport.controls.target.x, viewport.controls.target.y, viewport.controls.target.z];
  const pose = planDirectorPose({
    shot: 'overview',
    moment: 'bridge',
    currentCamPos: curCam,
    currentTarget: curTgt,
    sceneAxes: axes,
    groupBox: directorGroupBox(),
    beatIndex: curShotBeatIdx + 1,
  });
  viewport.directorCut(pose, 1400);
}

// 导演/教学编排只在这些文档事实上失效：几何、场/参数、physics、joint、名称/可见性/来源、
// 文档族标记、重力与实体集合。render/材质/分组/锁扣不改变物理合法性，不会无意义重置用户正在进行的学习进度。
function teachingDocSignature(d) {
  return JSON.stringify({
    name: d?.name || '', tags: d?.tags || [], kind: d?.kind || '', gravity: d?.gravity ?? null, G: d?.G ?? null,
    metaTitle: d?.meta?.title || '', presetId: currentPresetId || '',
    entities: (d?.entities || []).map((e) => ({
      id: e.id, type: e.type, name: e.name || '', visible: e.visible !== false, source: e.source || '',
      transform: e.transform || null, params: e.params || null, physics: e.physics || null,
      joints: e.joints || null, attach: e.attach || null,
    })),
  });
}
function clearPoePanel() {
  // POE 是剧情/结构预测的一部分。教学语义签名变化时必须在同一个 commit/undo/redo
  // 同步边界清空 DOM；50ms 只合并“重建”，绝不能让旧问句在竞态窗口继续可被阅读/点击。
  poeState = null;
  const grp = $('poeGrp'), body = $('poeBody'), badge = $('poeBadge');
  if (body) body.innerHTML = '';
  if (badge) badge.textContent = '';
  if (grp) grp.style.display = 'none';
}
function markTeachingInvalidIfSemantic() {
  // commit 是离散边界，不在帧循环做这份序列化。物理/结构签名一变，立刻隐藏当前卡并进入
  // invalid 保持态；50ms 只延迟“重算”，绝不延迟“失效”。render/材质等签名不变则完全不影响。
  if (teachingDocSignature(doc) !== teachDocSig) {
    teachInvalid = true;
    teachArmed = [];                         // 失效是同步事实，不等 50ms 重算；重算只负责生成新剧本
    curActiveTip = null;
    if (typeof hideTeachCard === 'function') hideTeachCard(true);
    clearPoePanel();
    renderTeachList();
  }
}

function queueTeachingContentCheck() {
  // 编辑是离散事件，不在动画帧重算；50ms 合并同一 commit/连续拖拽微批。applyDoc/variant 会在同一
  // 宏任务内先走自己的 activate/arm 并刷新签名，因此这里到点自然 no-op，不会双重装填。
  clearTimeout(_teachDocCheckTimer);
  _teachDocCheckTimer = setTimeout(() => { _teachDocCheckTimer = 0; ensureTeachingMatchesDoc('commit'); }, 50);
}
function ensureTeachingMatchesDoc(source = 'edit') {
  if (teachDocRevision === docEditRevision && !teachInvalid) return false;
  teachDocRevision = docEditRevision;
  const sig = teachingDocSignature(doc);
  const regenerate = () => {
    clearTimeout(_teachDocCheckTimer);
    _teachDocCheckTimer = 0;
    // 先记签名：即使下游剧本生成异常，也必须把旧 canonical 卡作废为空，而不是下次复活。
    teachDocSig = sig;
    try {
      activateSceneTutor(doc, { silent: true, preserveReply: true, forceSynth: true });
    } catch (err) {
      teachInvalid = false;
      teachArmed = [];
      curActiveTip = null;
      if (typeof hideTeachCard === 'function') hideTeachCard(true);
      renderTeachList();
      console.error('教学编排在实体编辑后重算失败，已作废旧卡', err);
    }
  };
  if (sig === teachDocSig) {
    // render/材质/锁定等 benign commit：不重置教学进度。但若刚才的语义编辑已经同步清空
    // teachArmed、又在 50ms 内撤销/手改回原签名，必须立即按当前文档重建 canonical，不能留下空教学。
    if (!teachInvalid) return false;
    regenerate();
    setupPoePanel(currentPresetId, doc);
    return true;
  }
  regenerate();
  setupPoePanel(currentPresetId, doc);
  return true;
}

function armTeaching(plan, opts = {}) {
  camFollowId = null;
  if (typeof hideTeachCard === 'function') hideTeachCard(true);
  const armSig = teachingDocSignature(doc);
  if (!plan || fixedEndSpringMode(doc) || elevatorScaleRows().length===3 || hasPointChargePair() || cartRecoilLive() || classLeverStation() || runtime.orbitComparison) {
    teachArmed = [];
  } else {
    const slope = teachingSlopeRelease(doc);
    const cradle=findSpringCradle(doc);
    const raw = cradle?springCradleTips(cradle):slope ? [{
      moment: 'release', shot: 'overview', focus: slope.box.name, title: '先判断木块是否会滑',
      formula: 'f_s ≤ μ_s N，ΣF = ma',
      note: '重力竖直，支持力垂直坡面。若静摩擦足以抵消下坡分力，沿坡净力为零；只有开始滑动后才用动摩擦。',
    }] : (Array.isArray(plan.teaching) && plan.teaching.length ? plan.teaching : buildFallbackTeaching(plan, doc));
    const unverifiedSpring=doc.entities.some(e=>e.type==='spring')&&!idealSpringOscillator(doc);
    // A model-provided period line does not certify the installed geometry.
    const inappropriate=t=>/(?:简谐(?:振动|周期)|单(?:弹簧)?振子周期|\bT\s*=\s*2\s*[πp]|√\s*[\({]?\s*(?:m|μ)\s*\/\s*k)/iu.test([t.title,t.formula,t.note].join(' '));
    teachArmed = raw.filter(t=>!unverifiedSpring||cradle||!inappropriate(t)).map((t) => ({ ...t, shot: t.shot || defaultShotForTip(t), fired: false }));
  }
  teachVyPrev = new Map();
  teachVyPeak = new Map();
  teachFullPrev = new Map();
  teachChainDrive = new Map();
  teachGroundPrev = new Map();
  teachStill = new Map();
  teachVertPrev = new Map();
  teachMomentCounts = new Map();
  teachMomentLastT = new Map();
  curActiveTip = null;
  curActiveTipStartMs = 0;
  curBridgeDone = false;
  curShotBeatIdx = 0;
  teachSeen = false;
  teachT = 0;
  teachEndSentinel = createEndSentinel();
  rutherfordEndWatch = null;
  _endDecisionDiag = null;
  slopePeak = 0; slopeLanded = false;
  teachDocSig = armSig;
  teachDocRevision = docEditRevision;
  teachInvalid = false;
  if (teachArmed.length) rememberTeachingSynthesis(armSig, teachArmed);
  renderTeachList();
  if (teachArmed.length && !opts.silent) toast(`已装载教学讲解 ${teachArmed.length} 条：关键事件将自动慢放并运镜特写`);
}
function resetTeachRun() {
  clearTimeout(_teachFreezeTimer);
  camFollowId = null;
  if (typeof hideTeachCard === 'function') hideTeachCard(true);
  teachSeen = false;
  teachT = 0;
  teachEndSentinel = createEndSentinel();
  rutherfordEndWatch = null;
  _endDecisionDiag = null;
  slopePeak = 0; slopeLanded = false;
  teachMarks.length = 0;          // A2b：教学打标随轮次清空
  teachVyPrev.clear();
  teachVyPeak.clear();
  teachFullPrev.clear();
  teachChainDrive.clear();
  teachGroundPrev.clear();
  teachStill.clear();
  teachVertPrev.clear();
  teachMomentCounts.clear();
  teachMomentLastT.clear();
  curActiveTip = null;
  curActiveTipStartMs = 0;
  curBridgeDone = false;
  curShotBeatIdx = 0;
  for (const t of teachArmed) { t.fired = false; delete t._wall; }
  renderTeachList();
}
function teachSlowmo(moment) {
  const pace = paceFor(moment);                     // A4 节奏分级：release 2.1s 轻慢放，极值/折返 3.1s 深度慢放
  const now = performance.now();
  _bptLast = now;                  // 与自动子弹时间共享冷却（防双触发打架）
  const winMs = moment === 'release' ? 2100 : (pace.slow > 0 ? 3100 : 0);
  _bptUntil = now + winMs;
  const chip = $('modeChip');
  if (pace.slow > 0 && chip && !chip.textContent.includes('教学慢放')) chip.textContent += ' · 教学慢放';
  if (chip) chip.classList.add('grab');
  return pace;
}
// A4 定格型时机：真暂停画面 hold ms 后自动续播（用户手动暂停/重置即取消定格——
// 不与用户操作打架；pauseToggle 不动倍率）；放映模式下 hold ×1.4 留课堂阅读时间。
let _teachFreezeTimer = 0;
function clearTeachHoldChip() {
  const chip = $('modeChip');
  if (chip) chip.textContent = chip.textContent.replace(' · 教学定格', '').replace(' · 等待继续', '');
}
function resumeFromTeachHold() {
  clearTimeout(_teachFreezeTimer);
  _teachHolding = false;
  clearTeachHoldChip();
  if (mode === 'run' && paused) {
    _teachFreezing = true;
    pauseToggle();
    _teachFreezing = false;
  }
}
function teachFreeze(holdMs, manualHold = false) {
  const holdForever = stepHoldMode || manualHold;
  if (paused && !holdForever) return;                // 用户已暂停：不抢
  clearTimeout(_teachFreezeTimer);
  _teachHolding = holdForever;
  if (!paused) {
    _teachFreezing = true;
    pauseToggle();                                   // 进定格（不触发 end 讲解）
    _teachFreezing = false;
  }
  clearTeachHoldChip();
  const chip = $('modeChip');
  if (chip) chip.textContent += holdForever ? ' · 等待继续' : ' · 教学定格';
  const card = $('teachCard');
  if (holdForever) {
    if (card) {
      card._until = 0;                               // 逐点/手动定格时贴纸常驻不自动消失
      const hb = card.querySelector('.tt-act-hold');
      if (hb) { hb.textContent = '▶ 继续演示'; hb.classList.add('hot'); }
    }
    return;
  }
  _teachFreezeTimer = setTimeout(() => {
    if (!paused || _teachHolding) return;            // 用户已续播或切换为定格
    clearTeachHoldChip();
    _teachFreezing = true;
    pauseToggle();                                   // 自动续播
    _teachFreezing = false;
  }, holdMs * (projectorOn ? 1.4 : 1));
}
function fireTeach(moment, pos, hitIds, forcedTip = null) {
  // mutation commit 到防抖重算之间，任何路径（定时卡、碰撞流、physics-end 暂停）都只能停播；
  // 不把旧 canonical 卡发出去。重算会重建 teachArmed/触发状态，宁可延后也不播 stale。
  if (teachInvalid) return;
  // end 是教学状态机终点：谢幕之后任何迟到 at/物理事件都不得再抢镜复活。
  if (moment !== 'end' && teachArmed.some((x) => x.moment === 'end' && x.fired)) return;
  let tip = forcedTip;
  if (tip) {
    if (tip.fired) return;
  } else {
    // This particular card is advanced by actual end-ball spring response,
    // not whichever earlier collision the generic event stream delivers.
    if(moment==='contact'&&teachArmed.some(t=>t.springCradleReadout))return;
    if (moment === 'contact' || moment === 'ground') {
      const prevT = teachMomentLastT.get(moment);
      if (prevT != null && (runtime.simT - prevT) < 0.18) return;
      teachMomentLastT.set(moment, runtime.simT);
    }
    const count = (teachMomentCounts.get(moment) || 0) + 1;
    teachMomentCounts.set(moment, count);
    tip = teachArmed.find((x) => x.moment === moment && x.nth === count && !x.fired)
      || teachArmed.find((x) => x.moment === moment && (x.nth == null) && !x.fired);
  }
  if (!tip) return;
  // O-002/A-05：物理时刻表不可被卡片停留改写——at 节点只做 fire/wait/skip 三态诚实调度，
  // atSec 永远不动。迟到超预算宁可跳过，也不让「上滑减速」卡在物块静止后播出。
  if (tip.moment === 'at' && !tip.fired) {
    // 标定一致性：防踩踏墙钟间距 1.25s 必须小于迟到预算（sim 1.6s@1x），
    // 否则 wait 必然拖成 skip、早段 at 节点被 release 卡全部闷杀（p57-T4b 实证）。
    const act = decideAtTipAction({
      atSec: tip.atSec || 0, teachT, nowMs: performance.now(),
      lastTipStartMs: (curActiveTip && curActiveTip !== tip) ? curActiveTipStartMs : 0,
      minGapMs: tip.shot === 'oblique' ? 900 : 500, lateness: 1.6,
    });
    // 物理诚实兜底：主体已静止/离世 = 节点时刻物理上已过去——哪怕时间预算没超也跳过，
    // 绝不让「下滑加速中」卡在物块静止后播出（A-05 合同例证的根治）。
    let physPast = act === 'fire';
    if (physPast) {
      const fe = resolveFocusEntity(tip.focus || '', null);
      if (fe && fe.physics && fe.physics.body === 'dynamic') {
        const fb = runtime.binds.get(fe.id);
        // O-007：Boris 带电粒子没有 Rapier body；若只读 body.linvel 会误判 spd=0 → 所有定时教学卡被当成 phys-past 跳过。
        const fv = fb && fb.body ? fb.body.linvel()
          : (fb && fb.particle ? { x: fb.particle.vel[0], y: fb.particle.vel[1], z: fb.particle.vel[2] } : null);
        const fp = worldPosOfEnt(fe);
        const spd = fv ? Math.hypot(fv.x, fv.y, fv.z) : 0;
        if ((spd < 0.08 && teachT > (tip.atSec || 0) + 0.3) || (fp && isOutOfWorld(fp))) {
          tip.fired = true;
          tip.skipped = true;
          tip.skipReason = 'phys-past';
          tip.at = runtime.simT;
          renderTeachList();
          return;
        }
      }
    }
    if (act === 'wait' || act === 'pending') return;
    if (act === 'skip') {
      tip.fired = true;
      tip.skipped = true;
      tip.skipReason = 'late';
      tip.at = runtime.simT;
      renderTeachList();
      return;
    }
  }
  tip.fired = true;
  tip.at = runtime.simT;
  curActiveTip = tip;
  curActiveTipStartMs = performance.now();
  curBridgeDone = false;
  curShotBeatIdx++;
  // A2a 公式实时代入行：内置预设与 AI 建场一视同仁从当前文档实算实时数值
  const subPlan = agentPlan || { questionType: currentPresetId || sceneFamily(null, doc) || '', goal: doc.name || '' };
  tip.sub = lessonSubstitution(subPlan, doc, moment, tip);
  if (moment === 'end' || runtime.simT >= 1.4) markPoeAutoReveal();
  const camMeta = directCameraForTip(tip, pos, hitIds);
  recorder.caption(`${tip.title}${tip.formula ? '｜' + tip.formula : ''}${tip.sub ? '｜' + tip.sub.replace('代入：', '') : ''}`);   // 公式+代入进录屏字幕
  // 普通「运行」保持 1.0x 物理实速（不强行慢放或定格打断用户观察）；仅在「AI 边演边讲 / 课堂放映 / AI 题解建场 / 逐点定格」启用节奏控制
  const guidePace = aiCamDirectOn || agentPlanApplied || projectorOn || stepHoldMode;
  const pace = guidePace ? teachSlowmo(moment) : { slow: 0, pause: false, hold: 0 };
  const baseHold = tip.holdMs ?? pace.hold ?? 4200;
  const autoHoldMs = (guidePace && pace.pause) ? Math.round((tip.freezeMs ?? baseHold) * (projectorOn ? 1.25 : 1)) : 0;
  const holdCard = (stepHoldMode && moment !== 'release') ? 0
    : Math.max(baseHold, autoHoldMs ? autoHoldMs + 650 : 0);
  showTeachCard(tip, camMeta, holdCard, autoHoldMs);
  if (stepHoldMode && moment !== 'release') teachFreeze(0, true);
  else if (guidePace && pace.pause) teachFreeze(pace.hold, false);
  teachSpotlight(moment);                          // A2b 聚光：矢量闪烁+曲线打标
  renderTeachList();
}
// A2c TTS 旁白已按用户产品决策移除（2026-11-14：合成语音 AI 腔破坏学习欲望，纯视觉讲解）
// A2b 聚光：contact/ground 等时刻让「此刻画面在干嘛」可读——受力箭头闪烁强调 +
// 曲线面板游标跳到该瞬间打标（琥珀竖线，3.4s 后淡出）
function teachSpotlight(moment) {
  if (moment !== 'contact' && moment !== 'ground') return;
  teachMarks.push({ t: runtime.simT, until: performance.now() + 3400 });
  if (teachMarks.length > 6) teachMarks.shift();
  if (!(agentPlan && agentPlan.complexChain)) viewport.setForceFlash(performance.now() + 2400);   // 综合链先保证因果可读，不用巨型力箭头遮挡碰撞主体
}
const teachMarks = [];      // 曲线面板教学标记 [{t, until}]
function hideTeachCard(immediate = false) {
  viewport.holdBreathe = false;
  const card = $('teachCard');
  const svg = $('teachPinSvg');
  if (immediate) {
    if (card) {
      card.style.transition = 'none';
      card.classList.remove('on');
      card._until = 0;
      card._slot = null;
      card.innerHTML = '';
      void card.offsetWidth;
      card.style.transition = '';
    }
    if (svg) {
      svg.style.transition = 'none';
      svg.classList.remove('on');
      void svg.offsetWidth;
      svg.style.transition = '';
    }
    return;
  }
  if (card) { card.classList.remove('on'); card._until = 0; card._slot = null; }
  if (svg) svg.classList.remove('on');
}
function focusEntityInteractive(ent) {
  if (!ent) return;
  selectEntity(ent.id, false);
  const p = worldPosOfEnt(ent);
  if (p) viewport.directFrame(p, Math.max(2.05, estEntSpan(ent) * 3.1 + 1.15));
  viewport.setForceFlash(performance.now() + 2400);
  toast(`已聚焦「${ent.name || ent.type}」并点亮受力/速度矢量`);
}

function appendEntityProbeBar(container) {
  const ents = (doc && doc.entities || []).filter((e) => e.visible !== false && e.type !== 'ground');
  if (!ents.length) return;
  const bar = document.createElement('div');
  bar.className = 'ent-pill-bar';
  const lbl = document.createElement('span');
  lbl.className = 'ent-pill-lbl';
  lbl.textContent = '点按聚焦实体：';
  bar.appendChild(lbl);
  for (const e of ents.slice(0, 5)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ent-focus-pill';
    b.textContent = e.name || e.type;
    b.title = `聚焦 3D 视口中的「${e.name || e.type}」并高亮物理矢量`;
    b.onclick = () => focusEntityInteractive(e);
    bar.appendChild(b);
  }
  container.appendChild(bar);
}

function resolveStickerAnchor(focusId, pairIds, fallbackPos) {
  if (Array.isArray(pairIds) && pairIds.length >= 2) {
    const pA = worldPosOfEnt(getEntity(doc, pairIds[0]));
    const pB = worldPosOfEnt(getEntity(doc, pairIds[1]));
    if (pA && pB) return [(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2, (pA[2] + pB[2]) / 2];
  }
  if (focusId) {
    const live = worldPosOfEnt(getEntity(doc, focusId));
    if (live) return live;
  }
  return fallbackPos || null;
}
function showTeachCard(tip, posOrMeta, holdMs = 4600, freezeMs = 0) {
  const card = $('teachCard');
  if (!card) return;
  viewport.holdBreathe = true;
  const meta = (posOrMeta && !Array.isArray(posOrMeta)) ? posOrMeta : { pos: posOrMeta || null, focusId: null, pairIds: null };
  const shotLabel = SHOT_CN[tip.shot] || '';
  const timeLabel = (tip.atSec != null && tip.atSec > 0)
    ? `@${Number(tip.atSec).toFixed(1)}s`
    : (tip.nth != null && tip.nth > 1 ? `#${tip.nth}` : '');
  const formulaStale = !!(tip.sub && tip.formula && (() => {
    const m = String(tip.formula).match(/=\s*(-?\d+(?:\.\d+)?)\s*(?:m\/s²?|N|J|s)\b/i);
    return m && !String(tip.sub).includes(m[1]);
  })());
  const showFormula = !!(tip.formula && !formulaStale);
  card.innerHTML = '<div class="tt-title"><span class="tt-title-txt"></span><span class="tt-badges">'
    + (timeLabel ? '<span class="tt-time"></span>' : '')
    + (shotLabel ? '<span class="tt-shot"></span>' : '')
    + '<button type="button" class="tt-act-x" title="关闭贴纸">×</button>'
    + '</span></div>'
    + (showFormula ? '<div class="tt-formula"></div>' : '')
    + (tip.sub ? '<div class="tt-sub"></div>' : '')
    + '<div class="tt-foot">'
    + (tip.note ? '<div class="tt-note"></div>' : '')
    + '<button type="button" class="tt-act-hold"></button></div>'
    + '<div class="tt-prog"><div class="tt-prog-fill"></div></div>';
  card.querySelector('.tt-title-txt').textContent = (tip.title || tip.moment);
  if (timeLabel) card.querySelector('.tt-time').textContent = timeLabel;
  if (shotLabel) card.querySelector('.tt-shot').textContent = shotLabel;
  if (showFormula) renderFormulaEl(card.querySelector('.tt-formula'), tip.formula);
  if (tip.sub) renderSubLineEl(card.querySelector('.tt-sub'), tip.sub);
  if (tip.note) card.querySelector('.tt-note').textContent = tip.note;
  const holdBtn = card.querySelector('.tt-act-hold');
  if (holdBtn) {
    const isPausedRun = (mode === 'run' && paused) || freezeMs > 0;
    holdBtn.textContent = isPausedRun ? '▶ 继续演示' : '⏸ 定格细讲';
    holdBtn.classList.toggle('hot', isPausedRun);
    holdBtn.onclick = (ev) => {
      ev.stopPropagation();
      if (mode === 'run' && paused) { resumeFromTeachHold(); hideTeachCard(); }
      else if (mode === 'run') teachFreeze(0, true);
      else toast('请先点击「运行」或「AI 边演边讲」体验定格讲解');
    };
  }
  const closeBtn = card.querySelector('.tt-act-x');
  if (closeBtn) closeBtn.onclick = (ev) => { ev.stopPropagation(); hideTeachCard(); };
  card.classList.remove('on');
  void card.offsetWidth;
  card.classList.add('on');
  const now = performance.now();
  card._pos = meta.pos || null;
  card._focusId = meta.focusId || null;
  card._pairIds = meta.pairIds || null;
  card._bornMs = now;
  card._durMs = freezeMs > 0 ? freezeMs : holdMs;
  card._isFreezeBar = freezeMs > 0;
  card._until = holdMs > 0 ? now + holdMs : 0;
  updateTeachCardPos(card);
}
function _projectStagePt(wx, wy, wz, stRect) {
  const v = new THREE.Vector3(wx, wy, wz).project(viewport.camera);
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z > 1) return null;
  return [
    stRect.left + (v.x * 0.5 + 0.5) * stRect.width,
    stRect.top + (-v.y * 0.5 + 0.5) * stRect.height,
  ];
}
// 卡片避障必须与 p59 判据同口径：不是「中心点±粗略半径」，而是真实 mesh 世界包围盒
// 8 角的透视投影。spin 转台这种扁平大半径旋转体，xz 尺寸会经俯仰角投成屏幕高度；
// 只看 x/y 半径会把实际投影严重估错，进而把卡片放进看似空、实则压主体的区域。
const _cardObsBox = new THREE.Box3();
const _cardObsVec = new THREE.Vector3();
function _projectMeshStageBox(mesh, stRect) {
  if (!mesh) return null;
  let vis = mesh;
  while (vis) { if (vis.visible === false) return null; vis = vis.parent; }
  mesh.updateMatrixWorld(true);
  _cardObsBox.setFromObject(mesh);
  if (_cardObsBox.isEmpty()) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let valid = 0;
  for (const x of [_cardObsBox.min.x, _cardObsBox.max.x]) {
    for (const y of [_cardObsBox.min.y, _cardObsBox.max.y]) {
      for (const z of [_cardObsBox.min.z, _cardObsBox.max.z]) {
        _cardObsVec.set(x, y, z).project(viewport.camera);
        if (!Number.isFinite(_cardObsVec.x) || !Number.isFinite(_cardObsVec.y) || !Number.isFinite(_cardObsVec.z)) continue;
        if (_cardObsVec.z > 1 || _cardObsVec.z < -1) continue;
        valid++;
        const sx = stRect.left + (_cardObsVec.x * 0.5 + 0.5) * stRect.width;
        const sy = stRect.top + (-_cardObsVec.y * 0.5 + 0.5) * stRect.height;
        minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
        minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
      }
    }
  }
  if (!valid || !Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { x1: minX - 4, y1: minY - 4, x2: maxX + 4, y2: maxY + 4 };
}
function updateTeachCardPos(card) {
  const svg = $('teachPinSvg');
  const line = $('teachPinLine');
  const dot = $('teachPinDot');
  const halo = $('teachPinHalo');
  const stRect = stageVisibleRect();   // O-003：面板扣减后的真实可见舞台矩形（单真源）
  const cardW = card.offsetWidth || 356;
  const cardH = card.offsetHeight || 96;

  // 更新卡片底部阅读/定格倒计时进度条
  const progFill = card.querySelector('.tt-prog-fill');
  if (progFill) {
    if (_teachHolding || !card._durMs) {
      progFill.style.transform = 'scaleX(1)';
      progFill.classList.toggle('is-freeze', !!_teachHolding);
    } else {
      const rem = Math.max(0, Math.min(1, 1 - (performance.now() - (card._bornMs || 0)) / Math.max(300, card._durMs)));
      progFill.style.transform = `scaleX(${rem.toFixed(3)})`;
      progFill.classList.toggle('is-freeze', !!card._isFreezeBar && paused);
    }
  }
  const holdBtn = card.querySelector('.tt-act-hold');
  if (holdBtn && mode === 'run') {
    holdBtn.textContent = paused ? '▶ 继续演示' : '⏸ 定格细讲';
    holdBtn.classList.toggle('hot', paused);
  }

  // 收集场景可视实体（含绳/弹簧连接段与刚体全尺寸）屏幕包围盒 + 活跃 HUD 浮层矩形，计算零遮挡最佳槽位
  const bodyBoxes = [];
  for (const e of (doc && doc.entities) || []) {
    if (e.visible === false || e.type === 'ground') continue;
    if ((e.type === 'rope' || e.type === 'spring' || e.type === 'rod') && Array.isArray(e.attach) && e.attach.length === 2) {
      const ea = getEntity(doc, e.attach[0]), eb = getEntity(doc, e.attach[1]);
      const pa = ea ? worldPosOfEnt(ea) : null, pb = eb ? worldPosOfEnt(eb) : null;
      const sa = pa ? _projectStagePt(pa[0], pa[1], pa[2], stRect) : null;
      const sb = pb ? _projectStagePt(pb[0], pb[1], pb[2], stRect) : null;
      if (sa && sb) {
        bodyBoxes.push({
          x1: Math.min(sa[0], sb[0]) - 10,
          y1: Math.min(sa[1], sb[1]) - 6,
          x2: Math.max(sa[0], sb[0]) + 10,
          y2: Math.max(sa[1], sb[1]) + 6,
        });
      }
      continue;
    }
    if (e.type === 'track') {
      const p0 = worldPosOfEnt(e) || [0, 0, 0];
      const sc = (e.transform && Array.isArray(e.transform.scale)) ? (e.transform.scale[0] || 1) : 1;
      const lc = TRACK_META.loopCenter || [1.15, 0.70];
      const lr = (TRACK_META.loopRadiusEff || 0.46) * 1.15 * sc;
      const zMid = 0.5 * ((TRACK_META.zIn ?? -0.26) + (TRACK_META.zOut ?? 0)) * sc;
      const spL = _projectStagePt(p0[0] + lc[0] * sc - lr, p0[1] + lc[1] * sc + lr, p0[2] + zMid, stRect);
      const spR = _projectStagePt(p0[0] + lc[0] * sc + lr, p0[1] + Math.max(0.05, lc[1] * sc - lr), p0[2] + zMid, stRect);
      if (spL && spR) {
        bodyBoxes.push({
          x1: Math.min(spL[0], spR[0]) - 12, y1: Math.min(spL[1], spR[1]) - 12,
          x2: Math.max(spL[0], spR[0]) + 12, y2: Math.max(spL[1], spR[1]) + 12,
        });
      }
      continue;
    }
    const bind = runtime.binds.get(e.id);
    const sb = bind && bind.mesh ? _projectMeshStageBox(bind.mesh, stRect) : null;
    if (sb) bodyBoxes.push(sb);
  }
  const hudBoxes = [];
  for (const id of ['vecLegend', 'perfHud', 'consbar', 'curvePanel']) {
    const el = $(id);
    if (!el) continue;
    const st = getComputedStyle(el);
    if (st.display === 'none' || Number(st.opacity) < 0.05) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) hudBoxes.push({ x1: r.left, y1: r.top, x2: r.right, y2: r.bottom });
  }

  const picked = pickSmartCardSlot(stRect, { w: cardW, h: cardH }, bodyBoxes, hudBoxes, card._slot || null);
  card._slot = picked.slot;
  card.style.right = 'auto';
  card.style.left = picked.x + 'px';
  card.style.top = picked.y + 'px';

  const anchorPos = resolveStickerAnchor(card._focusId, card._pairIds, card._pos);
  if (anchorPos) card._pos = anchorPos;
  if (!anchorPos) {
    if (svg) svg.classList.remove('on');
    return;
  }
  const spAnchor = _projectStagePt(anchorPos[0], anchorPos[1], anchorPos[2], stRect);
  if (!spAnchor) {
    if (svg) svg.classList.remove('on');
    return;
  }
  const [ax, ay] = spAnchor;
  const inStage = ax >= stRect.left + 8 && ax <= stRect.right - 8 && ay >= stRect.top + 8 && ay <= stRect.bottom - 8;
  if (svg && line && dot && halo) {
    if (!inStage) {
      svg.classList.remove('on');
    } else {
      const cx = Math.max(picked.x, Math.min(picked.x + cardW, ax));
      const cy = Math.max(picked.y, Math.min(picked.y + cardH, ay));
      const distPx = Math.hypot(ax - cx, ay - cy);
      if (distPx > 22 && distPx < 440) {
        const ux = (ax - cx) / distPx, uy = (ay - cy) / distPx;
        line.style.display = '';
        line.setAttribute('x1', (cx + ux * 3).toFixed(1));
        line.setAttribute('y1', (cy + uy * 3).toFixed(1));
        line.setAttribute('x2', (ax - ux * 11).toFixed(1));
        line.setAttribute('y2', (ay - uy * 11).toFixed(1));
      } else {
        line.style.display = 'none';
      }
      dot.setAttribute('cx', ax.toFixed(1));
      dot.setAttribute('cy', ay.toFixed(1));
      halo.setAttribute('cx', ax.toFixed(1));
      halo.setAttribute('cy', ay.toFixed(1));
      svg.classList.add('on');
    }
  }
}

// ---- O-002 end sentinel 采样适配（物理真状态 → 纯函数状态机） ----
function endEntityRadiusGuess(e) {
  const pr = e && e.params || {};
  if (Number.isFinite(pr.radius)) return pr.radius;
  if (Number.isFinite(pr.r)) return pr.r;
  if (Number.isFinite(pr.sy)) return pr.sy * 0.5;
  if (Number.isFinite(pr.height)) return pr.height * 0.5;
  return Math.max(0.08, estEntSpan(e) * 0.35);
}
function endEntityConstrained(e) {
  if (!e || !e.physics) return false;
  if (e.physics.onPulley || e.physics.onTrack || Array.isArray(e.joints) && e.joints.length) return true;
  return (doc.entities || []).some((x) => (x.type === 'rope' || x.type === 'spring' || x.type === 'rod')
    && Array.isArray(x.attach) && x.attach.includes(e.id));
}
function endEntitySupported(e, p) {
  if (!e || !Array.isArray(p)) return false;
  if (runtime.contactNormals.has(e.id) || runtime.contactForces.has(e.id)) return true;
  if (endEntityConstrained(e)) return true;
  if (Math.abs(Number(doc.gravity ?? -9.81)) < 0.01 || Math.abs(Number(e.physics?.gravityScale ?? 1)) < 0.01) return true;
  const fy = worldFloorY();
  if (fy != null && p[1] <= fy + endEntityRadiusGuess(e) + 0.24) return true;
  return false;
}
function endOrbitCenterFor(e, dyn) {
  if (!e) return null;
  // R10/turntableDrop：落物并不与转盘 joint（那样会破坏真实接触滑移），但共旋转后
  // 质心确实绕转盘竖直轴承公转。end 相位哨兵只读这个几何中心做「是否完成半圈/整圈」
  // 的物理节拍，不用它改写任何运动；否则永动转盘永远没有 terminal beat。
  if (e.params?.turntableDrop === 'object') {
    const host = (doc.entities || []).find((x) => x.params?.turntableDrop === 'table');
    const hp = host ? worldPosOfEnt(host) : null;
    if (hp) return hp;
  }
  // 转台关节：滑块绕宿主转台中心累计相位（滑槽径向外滑仍有切向回转）
  for (const h of (doc.entities || [])) {
    if (Array.isArray(h.joints) && h.joints.some((j) => j && j.target === e.id)) {
      const hp = worldPosOfEnt(h);
      if (hp) return hp;
    }
  }
  // 绳/杆摆或竖直圆：锚点即回转中心；两端皆动时不设中心，用速度折返节拍兜底
  for (const x of (doc.entities || [])) {
    if ((x.type === 'rope' || x.type === 'rod') && Array.isArray(x.attach) && x.attach.includes(e.id)) {
      const otherId = x.attach[0] === e.id ? x.attach[1] : x.attach[0];
      const other = getEntity(doc, otherId);
      if (other && other.physics?.body !== 'dynamic') {
        const op = worldPosOfEnt(other);
        if (op) return op;
      }
    }
  }
  // 天体/多体：孤立系统质心守恒，初始质量质心就是恒定回转中心；有固定主星则主星即中心
  if (e.type === 'celestial' || doc.kind === 'orbit' || dyn.some((x) => x.type === 'celestial')) {
    const fixedStar = (doc.entities || []).find((x) => x !== e && x.type === 'celestial' && x.physics?.body !== 'dynamic' && x.visible !== false);
    if (fixedStar) {
      const sp = worldPosOfEnt(fixedStar);
      if (sp) return sp;
    }
    let sw = 0, sx = 0, sy = 0, sz = 0;
    for (const d of dyn) {
      const m = Math.max(0.001, Number(d.physics?.mass) || 1);
      const q = d.transform?.pos || [0, 0, 0];
      sx += q[0] * m; sy += q[1] * m; sz += q[2] * m; sw += m;
    }
    if (sw > 0) return [sx / sw, sy / sw, sz / sw];
  }
  return null;
}
// R10/O-006 窄特例：rollingInertiaRace 的 end 不得由通用「回到低位」descent sentinel
// 提前抢跑。坡底低位 margin 本来用于落体/单物体竞速，但多赛车最慢者仍在坡面时，
// 它会把「接近低位」误读成「比赛结束」。这里只认真实刚体当前质心投影越过坡底终点线；
// 不写死秒数，也不影响其它周期/持续运动场景。
function rollingInertiaRaceFinishGate() {
  const marked = (doc.entities || []).filter((e) => e.physics?.body === 'dynamic' && e.params?.rollingRace === true);
  if (marked.length < 2) return null;
  const found = analyzeRollingInertiaRace(doc);
  const st = found.systems && found.systems[0];
  if (!st) return null;   // 结构已坏时不发明新 gate；解释器会按 invalid/unsupported 诚实处理
  const lanes = [];
  for (const racer of st.racers) {
    const ent = getEntity(doc, racer.id);
    const pos = ent ? worldPosOfEnt(ent) : null;
    if (!pos) return { active: true, allFinished: false, lanes, pendingCount: st.racers.length };
    const s = rollingSlopeCoordinate(pos, racer.radius, st.geometry);
    lanes.push({
      id: racer.id,
      name: racer.name,
      s,
      finishS: st.finishS,
      finished: s >= st.finishS - 1e-4,
    });
  }
  const pending = lanes.filter((x) => !x.finished);
  return {
    active: true,
    allFinished: pending.length === 0,
    lanes,
    pendingCount: pending.length,
    maxS: lanes.length ? Math.max(...lanes.map((x) => x.s)) : 0,
  };
}

// E×B 视觉测量层：与解释器同源地调用 measureExbDriftSeries（位置序列+trailTimes 的
// 相位/谐波去回旋拟合），只读 runtime.trails/trailTimes，不回写粒子、不画理论曲线。
// 结果按固定测量窗缓存并只用实测漂移向未来外延；避免普通 OLS 在非整周期把半径级
// 回旋扰动误吸进“引导中心”。
const _exbVizMeasureCache = new Map();
function _exbVizSig(ent, layout) {
  const v = ent.physics?.linvel || [0, 0, 0];
  return [
    ...(layout.E || []), ...(layout.B || []), ...v,
    ent.physics?.charge?.q || 0, ent.physics?.charge?.mass || 0,
    layout.electric?.params?.enabled !== false ? 1 : 0,
    layout.magnetic?.params?.enabled !== false ? 1 : 0,
  ].map((x) => Number(x).toFixed(9)).join('|');
}
function buildExbDriftVizItems() {
  if (!isExbDriftSceneDoc(doc)) return [];
  const layout = assessExbDriftLayout(doc, { enabledOnly: true, returnPartial: true }).layout;
  if (!layout) return [];
  const items = [];
  for (const ent of layout.particles) {
    const pts = runtime.trails.get(ent.id) || [];
    const tm = runtime.trailTimes.get(ent.id) || [];
    if (pts.length < 42 || tm.length < pts.length) continue;
    // 固定测量窗而非尾部滑动窗：cap 后不需要每帧重扫频率，也避免出场后的惯性段污染拟合。
    const n = Math.min(pts.length, 360);
    const sig = _exbVizSig(ent, layout);
    let cache = _exbVizMeasureCache.get(ent.id);
    const cacheValid = cache && cache.sig === sig && cache.measuredCount <= pts.length && cache.measuredCount <= n;
    if (!cacheValid || (n > cache?.measuredCount && n - cache.measuredCount >= 18)) {
      const measured = measureExbDriftSeries(pts.slice(0, n), layout, {
        particleId: ent.id,
        times: tm.slice(0, n),
        minCycles: 0,
      });
      cache = { measuredCount: n, sig, measured };
      _exbVizMeasureCache.set(ent.id, cache);
    }
    const meas = cache?.measured;
    const gc = meas?.measured?.guideCenter;
    const rows = meas?.rows || [];
    if (!gc || rows.length < 2 || !(meas.measured.driftSpeed > 1e-4)) continue;
    const d = meas.measured.driftVector;
    const centerPath = rows.map((r) => [
      gc.start[0] + d[0] * r.t,
      gc.start[1] + d[1] * r.t,
      gc.start[2] + d[2] * r.t,
    ]);
    // 缓存间隔内只用已测得的平均漂移外延当前中心；这不是理论曲线，因为斜率/截距都来自位置拟合。
    const elapsed = Math.max(0, (tm[Math.min(pts.length, tm.length) - 1] ?? rows[rows.length - 1].t) - (tm[0] ?? 0));
    const center = [
      gc.start[0] + d[0] * elapsed,
      gc.start[1] + d[1] * elapsed,
      gc.start[2] + d[2] * elapsed,
    ];
    const lastT = rows[rows.length - 1].t;
    if (elapsed > lastT + 1e-9) centerPath.push(center);
    items.push({ id: ent.id, centerPath, center, driftDir: meas.measured.driftDir, driftSpeed: meas.measured.driftSpeed });
  }
  return items;
}

function collectEndSamples() {
  const dyns = (doc.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  const pairMap = new Map();
  for (const key of (runtime.contactPairs || [])) {
    const [a, b] = String(key).split('|');
    if (!pairMap.has(a)) pairMap.set(a, []);
    if (!pairMap.has(b)) pairMap.set(b, []);
    pairMap.get(a).push(b); pairMap.get(b).push(a);
  }
  const floorY = worldFloorY();
  const _cycLayout = findCyclotronLayout(doc, { enabledOnly: false });
  const _cycCenter = _cycLayout ? [...fieldBox(_cycLayout.magnetic).center] : null;
  // v∥=0 的纯磁平面圆没有机械约束/轨道中心实体。end 的相位闭合只允许读取
  // Boris 状态几何：由当前初始 v⊥、q 与 B 轴推得引导中心，粒子运动仍完全由积分决定。
  // 但 assessHelicalLayout 即使带 issues 也会返回“最佳匹配”layout；质谱这类
  // 3 粒子/2 磁场/含电场场景绝不能被套用单粒子引导中心。只有结构审计零 issue
  // 的已验证纯磁螺旋/平面圆，才允许提供 orbitCenter 作为周期相位证据。
  const _helEndAssess = assessHelicalLayout(doc, { enabledOnly: false });
  const _helEndLayout = (_helEndAssess.layout && !_helEndAssess.issues.length) ? _helEndAssess.layout : null;
  let _helCenter = null;
  if (_helEndLayout && _helEndLayout.Bmag > 1e-9 && _helEndLayout.vPerp > 1e-8) {
    const th = helicalTheory(_helEndLayout);
    const bh = _helEndLayout.bHat, v0 = _helEndLayout.v0;
    const vp = v0[0] * bh[0] + v0[1] * bh[1] + v0[2] * bh[2];
    const w = [v0[0] - bh[0] * vp, v0[1] - bh[1] * vp, v0[2] - bh[2] * vp];
    const cx = w[1] * bh[2] - w[2] * bh[1];
    const cy = w[2] * bh[0] - w[0] * bh[2];
    const cz = w[0] * bh[1] - w[1] * bh[0];
    const sgn = Math.sign(_helEndLayout.q) || 1;
    const rr = th ? th.radius / Math.max(_helEndLayout.vPerp, 1e-9) : 0;
    _helCenter = [
      _helEndLayout.pos0[0] + sgn * cx * rr,
      _helEndLayout.pos0[1] + sgn * cy * rr,
      _helEndLayout.pos0[2] + sgn * cz * rr,
    ];
  }
  const out = [];
  for (const e of dyns) {
    const b = runtime.binds.get(e.id);
    if (!b) continue;
    // O-007：Boris 带电粒子没有 Rapier body——end 裁决若只读 body 会把整场景判成
    // 「空样本永不收官」（速度选择器 end 幕永远不发的实证根因）。粒子真源是 bind.particle：
    // 吸收终态（state='hit'，速度清零）= 停在屏面上，物理上就是受支撑静止；
    // out-of-world 用粒子通道自己的世界包络判定（与 _borisStep 同一事实源）。
    if (!b.body && b.particle) {
      const pp = b.particle;
      out.push({
        id: e.id,
        pos: [pp.pos[0], pp.pos[1], pp.pos[2]],
        vel: [pp.vel[0], pp.vel[1], pp.vel[2]],
        angvel: [0, 0, 0],
        outOfWorld: pp.outOfWorld === true,
        supported: endEntitySupported(e, pp.pos) || pp.state === 'hit',
        measured: !!e.measured,
        floorY,
        radius: endEntityRadiusGuess(e),
        contactIds: [],
        orbitCenter: _cycCenter || _helCenter,
      });
      continue;
    }
    // O-006：固定支点陀螺同样没有 Rapier body。end sentinel 必须读 hybrid-rigid
    // 积分状态本身（COM 位置/速度），支点即真实轨道中心；否则高速进动永远既不算
    // 静止也没有轨道相位，end 幕会缺失（p59 实锤）。这不是视觉/剧本时间触发。
    if (!b.body && b.gyro) {
      // b.gyro 是原始可积状态（q/ω/支点）；comPos/comVel 是每步由同一状态推导的
      // kinematics 缓存 b.gyroKin。sentinel 只读这个事实源，不能从 mesh 或脚本补算。
      const gs = b.gyroKin || b.gyro;
      const com = gs.comPos || [0, 0, 0];
      const cv = gs.comVel || [0, 0, 0];
      const pv = gs.pivot || b.gyro.pivot || [0, 0, 0];
      out.push({
        id: e.id,
        pos: [com[0], com[1], com[2]],
        vel: [cv[0], cv[1], cv[2]],
        angvel: [0, 0, 0],   // 自转角速度不是质心轨道节拍；end 由绕支点相位闭合裁决
        outOfWorld: isOutOfWorld(com),
        supported: true,     // 固定支点平移约束解析成立，不是地面接触伪装
        measured: !!e.measured,
        floorY,
        radius: Math.max(0.1, Number(e.params?.comDistance) || 0.38),
        contactIds: [],
        orbitCenter: [pv[0], pv[1], pv[2]],
      });
      continue;
    }
    const p = worldPosOfEnt(e);
    if (!b.body || !p) continue;
    const lv = b.body.linvel ? b.body.linvel() : { x: 0, y: 0, z: 0 };
    let av = { x: 0, y: 0, z: 0 };
    try { if (b.body.angvel) av = b.body.angvel(); } catch { av = { x: 0, y: 0, z: 0 }; }
    out.push({
      id: e.id,
      pos: [p[0], p[1], p[2]],
      vel: [lv.x ?? lv[0] ?? 0, lv.y ?? lv[1] ?? 0, lv.z ?? lv[2] ?? 0],
      angvel: [av.x ?? av[0] ?? 0, av.y ?? av[1] ?? 0, av.z ?? av[2] ?? 0],
      outOfWorld: isOutOfWorld(p),
      supported: endEntitySupported(e, p),
      measured: !!e.measured,
      floorY,
      radius: endEntityRadiusGuess(e),
      contactIds: pairMap.get(e.id) || [],
      orbitCenter: endOrbitCenterFor(e, dyns),
    });
  }
  return out;
}

function isNegativeBoundaryTeachingChain() {
  // release+end 是唯一两幕、且文本自我声明失配/结构缺前提/不能解释，才启用负向边界收官。
  // 正向双幕 fallback 或仍含 at/contact/turn 等中间教学节的剧本绝不走安全上限。
  const nonEnd = teachArmed.filter((x) => x.moment !== 'end');
  const end = teachArmed.find((x) => x.moment === 'end');
  if (!end || !nonEnd.length || nonEnd.some((x) => x.moment !== 'release')) return false;
  const txt = teachArmed.map((x) => `${x.title || ''} ${x.formula || ''} ${x.note || ''}`).join('\n');
  return /失配|负向|结构前提|前提缺失|不能按|不满足|退化|缺失|关闭|没有库伦|unsupported/i.test(txt);
}

function tickTeach(dtSim) {
  const card = $('teachCard');
  if (card) {
    if (card._until && performance.now() > card._until) hideTeachCard();
    else if (card.classList.contains('on')) updateTeachCardPos(card);
  }
  if (mode !== 'run' || paused) return;
  if (teachInvalid) {
    // 运行中编辑到防抖重算完成的窗口内，教学时间轴整体停摆；宁可晚播/重排，也不把旧
    // canonical 正向卡发出去。理论上 commit 必有 timer；timer 缺失时这里兜底同步重算。
    if (!_teachDocCheckTimer) ensureTeachingMatchesDoc('tick');
    return;
  }
  if (teachArmed.length) {
    teachT = agentPlanApplied && agentPlan?.motion === 'projectileToSlope' ? runtime.simT : teachT + dtSim;
    if (!teachSeen) { teachSeen = true; fireTeach('release', null); }
    const springTip=teachArmed.find(t=>t.springCradleReadout&&!t.fired);
    if(springTip){
      const m=cradleSpringMeasured(doc);
      if(m)fireTeach('contact',m.mid,null,springTip);
    }
    for (const tip of teachArmed) {
      if (tip.fired) continue;
      if (tip.atSec != null && tip.atSec > 0 && teachT >= tip.atSec) {
        // end 不再作为写死时刻的定时炸弹；统一由下方物理/周期节拍 sentinel 裁决。
        if (tip.moment === 'end') continue;
        // 综合装置链的收尾必须发生在“弹簧最大压缩/折返”之后；
        // 真实弹簧折返受碰撞与摩擦影响，不能由模型题的写死秒数抢跑。
        // O-002/A-05：这是物理顺序依赖，跳过本帧即可——时刻表本身永远不被改写。
        if (tip.moment === 'end' && agentPlan && agentPlan.complexChain
          && teachArmed.some((x) => x.moment === 'turn' && !x.fired)) {
          continue;
        }
        fireTeach(tip.moment, null, null, tip);
        break;
      }
    }
    // Boris 粒子-实体碰撞不是 Rapier collisionEvents：contact 教学节拍必须直接读取
    // runtime.particleCollisions 的第一条真实审计账，不能用刚体接触流伪造触发。
    const pcHit0 = (runtime.particleCollisions || [])[0];
    if (pcHit0 && teachArmed.some((x) => x.moment === 'contact' && !x.fired)) {
      fireTeach('contact', pcHit0.position, [pcHit0.particleId, pcHit0.entityId]);
    }
    // O-002/A-08 根治：end 由持续物理状态/周期节拍裁决。连续静止窗显式包含角速度，
    // 弹簧折返的单帧 v≈0 不会误收尾；无界滑动也不会因固定 6s 假装演完。
    if (!teachArmed.some((x) => x.moment === 'end' && x.fired)) {
      const explicitEnd = teachArmed.find((x) => x.moment === 'end' && x.atSec > 0);
      const endSamples = collectEndSamples();
      // 全部主体离世后，未触发事件在物理上不可能再发生；诚实 skip，不让空场永久等节点。
      if (endSamples.length && endSamples.every((x) => x.outOfWorld)) {
        let changed = false;
        for (const tip of teachArmed) {
          if (tip.moment === 'end' || tip.fired) continue;
          tip.fired = true; tip.skipped = true; tip.skipReason = 'all-out-of-world'; tip.at = runtime.simT; changed = true;
        }
        if (changed) renderTeachList();
      }
      const coreDone = teachArmed.filter((x) => x.moment !== 'end' && !x.manual).every((x) => !!x.fired);
      const regime = classifyMotionRegime(doc.entities || []);
      const _helTickAssess = assessHelicalLayout(doc, { enabledOnly: false });
      const _helTickLayout = _helTickAssess.layout;
      const _helTickVerified = !!(_helTickLayout && !_helTickAssess.issues.length);
      const _mirrorTickLayout = isMagneticMirrorSceneDoc(doc) ? assessMagneticMirrorLayout(doc, { enabledOnly: false }).layout : null;
      const _mirrorLive = isMagneticMirrorSceneDoc(doc) ? assessMagneticMirrorLayout(doc, { enabledOnly: true }) : null;
      const _mirrorCanonical = !!(_mirrorTickLayout && _mirrorLive?.layout && !_mirrorLive.issues.length
        && _mirrorTickLayout.bottle?.params?.enabled !== false && _mirrorTickLayout.curvatureK > 0 && _mirrorTickLayout.trappedPredicted);
      const _mirrorNeedT = _mirrorTickLayout ? magneticMirrorNeedT(doc) : 0;
      const _mirrorNegative = !!(_mirrorTickLayout && !_mirrorCanonical);
      const _exbTickLayout = isExbDriftSceneDoc(doc) ? assessExbDriftLayout(doc, { enabledOnly: false, returnPartial: true }).layout : null;
      const _exbLive = _exbTickLayout
        && _exbTickLayout.electric?.params?.enabled !== false
        && _exbTickLayout.magnetic?.params?.enabled !== false
        && Math.hypot(...(_exbTickLayout.electric?.params?.vector || [0, 0, 0])) > 1e-9
        && Math.hypot(...(_exbTickLayout.magnetic?.params?.vector || [0, 0, 0])) > 1e-9;
      const _exbNeedT = _exbTickLayout ? exbDriftNeedT(doc) : 0;
      const _exbStraight = !!(_exbLive && _exbTickLayout?.degenerateStraight);
      const _exbMagOff = !!(_exbTickLayout
        && (_exbTickLayout.magnetic?.params?.enabled === false
          || !(Math.hypot(...(_exbTickLayout.magnetic?.params?.vector || [0, 0, 0])) > 1e-9)));
      _endDecisionDiag = updateEndSentinel(teachEndSentinel, endSamples, {
        dt: dtSim, teachT, coreDone,
        measurementTerminal: !!_exbLive || _mirrorCanonical,
        measurementEndAt: _exbLive ? _exbNeedT : (_mirrorCanonical ? _mirrorNeedT : null),
        measurementTravelMin: _exbLive ? 0.62 : 0,
        measurementUniformDrift: _exbStraight,
        mirrorTerminal: _mirrorCanonical,
        requiredMirrorBeats: 2,
        // 飞轮制动是单调耗散到静止的 terminal 过程；revolute+角速度虽满足通用
        // “可能周期”启发式，但绝不能用折返节拍等待收官。静止窗才是物理 terminal。
        periodicUnbounded: regime.periodicUnbounded && !doc.entities.some((e) => e.type === 'flywheelBrake'),
        // helical 关 B 与 exbDrift 的 v0=vE/关B 明确负向可用持续匀速直线证据；
        // 其它自由飞行/抛体场景不得套用。exB 关B 的匀速段只发生在粒子离开电场盒之后。
        inertialTerminal: (isHelicalSceneDoc(doc) && !!_helTickLayout
          && (_helTickLayout.magnetic?.params?.enabled === false || !(_helTickLayout.Bmag > 1e-9)))
          || _exbStraight || _exbMagOff || _mirrorNegative,
        explicitEarliest: explicitEnd ? explicitEnd.atSec : null,
        terminalBeatDone: teachArmed.some((x) => x.fired && !x.skipped && ['contact', 'ground', 'turn', 'equilibrium', 'sinkFloat', 'highest', 'lowest'].includes(x.moment)),
        negativeBoundaryTerminal: isNegativeBoundaryTeachingChain(),
        // 负向 release+end 链不能把“任意速度变号两次”冒充周期证据。只有场景已被
        // 结构分类为无界周期运动，或通过 helical 零 issue 审计（含无屏纯磁螺旋），
        // sentinel 才允许把相位/折返节拍升级成 negative-boundary-motion-evidence；
        // 质谱/混合场等非周期或复合运动只能走通用 terminal 证据或显式安全上限。
        negativeBoundaryPeriodicEvidence: _helTickVerified
          || (regime.periodicUnbounded
            && !doc.entities.some((e) => e.type === 'flywheelBrake')
            && !doc.entities.some((e) => e.physics?.body === 'dynamic' && Math.abs(e.physics?.charge?.q || 0) > 0)),
        negativeBoundaryMaxSec: 8.0,
        minT: 1.0,
      });
      const rollingRaceGate = rollingInertiaRaceFinishGate();
      if (rollingRaceGate && rollingRaceGate.active && !rollingRaceGate.allFinished && _endDecisionDiag.shouldEnd) {
        _endDecisionDiag = {
          ..._endDecisionDiag,
          shouldEnd: false,
          reason: 'rolling-inertia-race-finish-pending',
          priorReason: _endDecisionDiag.reason,
        };
      }
      const pcSceneEnd = /particleCollision|粒子碰撞/i.test(`${doc.name || ''}${(doc.tags || []).join(' ')}`);
      let particleCollisionGate = null;
      if (pcSceneEnd) {
        const hit = (runtime.particleCollisions || [])[0] || null;
        const ready = !!(hit && runtime.simT >= hit.time + 1.4);
        particleCollisionGate = { active: true, hitTime: hit?.time ?? null, ready, requiredPostWindow: 1.4 };
        if (!ready && _endDecisionDiag.shouldEnd) {
          _endDecisionDiag = { ..._endDecisionDiag, shouldEnd: false, reason: hit ? 'particle-collision-post-window-pending' : 'particle-collision-event-pending', priorReason: _endDecisionDiag.reason };
        } else if (ready && coreDone) {
          _endDecisionDiag = { ..._endDecisionDiag, shouldEnd: true, reason: 'particle-collision-post-window-complete' };
        }
      }
      const capSceneEnd = doc.entities?.some((e) => e.type === 'field' && e.params?.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND);
      let capacitorGate = null;
      if (capSceneEnd) {
        const lay = assessCapacitorLayout(doc, { enabledOnly: false }).layout;
        const recs = lay?.detector && runtime.sensorReadings?.get ? (runtime.sensorReadings.get(lay.detector.id)?.hits || []) : [];
        const hit = recs.find((h) => h && h.particleId === lay?.particle?.id) || null;
        const ready = !!(hit && runtime.simT >= hit.time + 0.25);
        capacitorGate = { active: true, hitTime: hit?.time ?? null, ready, requiredPostWindow: 0.25 };
        if (!ready && _endDecisionDiag.shouldEnd) {
          _endDecisionDiag = { ..._endDecisionDiag, shouldEnd: false, reason: hit ? 'capacitor-post-hit-window-pending' : 'capacitor-detector-hit-pending', priorReason: _endDecisionDiag.reason };
        } else if (ready && coreDone) {
          _endDecisionDiag = { ..._endDecisionDiag, shouldEnd: true, reason: 'capacitor-detector-hit-complete' };
        }
      }
      const ruthSceneEnd = doc.entities?.some((e) => e.type === 'field' && e.params?.profile?.kind === POINT_CHARGE_KIND);
      let rutherfordGate = null;
      if (ruthSceneEnd) {
        const ruthAssess = assessRutherfordLayout(doc, { enabledOnly: false });
        const lay = ruthAssess.layout;
        const th = lay ? rutherfordTheory(lay) : null;
        const positiveRutherford = !!(lay && th && th.repulsive && Math.abs(th.alpha) > 1e-12);
        const fieldEnt = doc.entities.find((e) => e.type === 'field' && e.params?.profile?.kind === POINT_CHARGE_KIND);
        const chargedEnts = (doc.entities || []).filter((e) => e.physics?.body === 'dynamic' && Math.abs(e.physics?.charge?.q || 0) > 0);
        const probeEnt = lay?.particle || (chargedEnts.length === 1 ? chargedEnts[0] : null);
        const bp = probeEnt ? runtime.binds.get(probeEnt.id)?.particle : null;
        if (!rutherfordEndWatch) {
          rutherfordEndWatch = {
            closestR: Infinity, closestT: null, readySince: null,
            negInitialR: null, negInbound: false, negTurned: false, negTurnT: null,
          };
        }
        let ready = false;
        let negativeTerminal = null;
        if (positiveRutherford && bp) {
          const rr = [bp.pos[0] - lay.derived.center[0], bp.pos[1] - lay.derived.center[1], bp.pos[2] - lay.derived.center[2]];
          const rn = Math.hypot(...rr);
          if (rn < rutherfordEndWatch.closestR) {
            rutherfordEndWatch.closestR = rn;
            rutherfordEndWatch.closestT = runtime.simT;
          }
          const radialRate = (rr[0] * bp.vel[0] + rr[1] * bp.vel[1] + rr[2] * bp.vel[2]) / Math.max(rn, 1e-9);
          const farNeed = Math.max(2.15, rutherfordEndWatch.closestR * 2.6, lay.derived.a * 8);
          const farNow = rn >= farNeed && radialRate > 0.05 && rutherfordEndWatch.closestT != null
            && runtime.simT >= rutherfordEndWatch.closestT + 0.65;
          if (farNow && rutherfordEndWatch.readySince == null) rutherfordEndWatch.readySince = runtime.simT;
          ready = rutherfordEndWatch.readySince != null && runtime.simT >= rutherfordEndWatch.readySince + 0.10;
          rutherfordGate = {
            active: true, ready, mode: 'positive-rutherford',
            closestDistance: rutherfordEndWatch.closestR === Infinity ? null : rutherfordEndWatch.closestR,
            closestTime: rutherfordEndWatch.closestT,
            radius: rn, radialRate, requiredFarRadius: farNeed,
          };
        } else if (bp && fieldEnt) {
          // O-009 负向/结构不成立收官：不能等世界边界，也不能按计时器冒充散射。
          // 这里只认三类真实物理证据：撞核/进入有限核、径向 inbound→outbound 转折后离开
          // 以初始半径定义的局部测量域，或从零场/外向初态持续离开该域。它是“负向证据闭合”，
          // 不是 Rutherford 散射测量完成。
          const prof = fieldEnt.params.profile;
          const center = prof.center || fieldEnt.transform?.pos || [0, 0, 0];
          const rr = [bp.pos[0] - center[0], bp.pos[1] - center[1], bp.pos[2] - center[2]];
          const rn = Math.hypot(...rr);
          const radialRate = (rr[0] * bp.vel[0] + rr[1] * bp.vel[1] + rr[2] * bp.vel[2]) / Math.max(rn, 1e-9);
          if (rutherfordEndWatch.negInitialR == null) rutherfordEndWatch.negInitialR = rn;
          if (rn < rutherfordEndWatch.closestR) {
            rutherfordEndWatch.closestR = rn;
            rutherfordEndWatch.closestT = runtime.simT;
          }
          if (radialRate < -0.05) rutherfordEndWatch.negInbound = true;
          if (rutherfordEndWatch.negInbound && radialRate > 0.05
            && rutherfordEndWatch.closestR < rutherfordEndWatch.negInitialR * 0.95
            && !rutherfordEndWatch.negTurned) {
            rutherfordEndWatch.negTurned = true;
            rutherfordEndWatch.negTurnT = runtime.simT;
          }
          const nuclearRadius = Number(prof.radius) || 0;
          const sourceEntityId = prof.sourceEntityId || null;
          const hit = (runtime.particleCollisions || []).find((h) => h && h.particleId === probeEnt.id
            && (!sourceEntityId || h.entityId === sourceEntityId)) || null;
          const insideNucleus = nuclearRadius > 0 && rn < nuclearRadius - 1e-9;
          const initialR = rutherfordEndWatch.negInitialR;
          const farNeed = initialR + Math.max(0.65, initialR * 0.25);
          const outboundEvidence = rn >= farNeed && radialRate > 0.05
            && (!rutherfordEndWatch.negInbound || rutherfordEndWatch.negTurned);
          if (hit) negativeTerminal = 'nuclear-collision';
          else if (insideNucleus) negativeTerminal = 'inner-nuclear-passage';
          else if (outboundEvidence) negativeTerminal = rutherfordEndWatch.negTurned ? 'rebound-or-transit-local-domain-complete' : 'outbound-local-domain-complete';
          ready = !!negativeTerminal;
          rutherfordGate = {
            active: true, ready, mode: 'negative-terminal', structural: !!lay,
            terminalKind: negativeTerminal,
            layoutIssues: ruthAssess.issues || [],
            closestDistance: rutherfordEndWatch.closestR === Infinity ? null : rutherfordEndWatch.closestR,
            closestTime: rutherfordEndWatch.closestT,
            radius: rn, radialRate, initialRadius: initialR, requiredFarRadius: farNeed,
            inboundSeen: rutherfordEndWatch.negInbound, turnedOutbound: rutherfordEndWatch.negTurned,
            nuclearCollision: !!hit, insideNucleus,
          };
        } else {
          rutherfordGate = { active: true, ready: false, mode: 'negative-terminal', structural: false, layoutIssues: ruthAssess.issues || [] };
        }
        if (!ready && _endDecisionDiag.shouldEnd) {
          _endDecisionDiag = { ..._endDecisionDiag, shouldEnd: false, reason: rutherfordGate.closestTime == null ? 'rutherford-periapsis-pending' : 'rutherford-outgoing-far-window-pending', priorReason: _endDecisionDiag.reason };
        } else if (ready && coreDone) {
          _endDecisionDiag = {
            ..._endDecisionDiag,
            shouldEnd: true,
            reason: positiveRutherford ? 'rutherford-outgoing-far-window-complete' : `rutherford-negative-terminal-${rutherfordGate?.terminalKind || 'unresolved'}`,
          };
        }
      }
      if (agentPlanApplied && agentPlan?.motion === 'projectileToSlope') {
        _endDecisionDiag = { ..._endDecisionDiag, shouldEnd: slopeLanded && coreDone, reason: slopeLanded ? 'slope-contact-measured' : 'slope-flight-pending' };
      }
      if (agentPlan?.sliding) {
        const pair = doc.entities.filter(e => e.physics?.slidingPair);
        const plank = pair.find(e => e.physics.frictionPairRole === 'plank'), block = pair.find(e => e.physics.frictionPairRole === 'block');
        const a = plank && runtime.telemetry(plank.id), b = block && runtime.telemetry(block.id);
        if (a && b) {
          const separated = Math.abs(b.pos[0] - a.pos[0]) >= (plank.params.sx + block.params.sx) / 2;
          const together = Math.abs(a.vel[0] - b.vel[0]) < 0.04;
          _endDecisionDiag = { ..._endDecisionDiag, shouldEnd: coreDone && (separated || (!agentPlan.sliding.exit && together)), reason: separated ? 'plank-exit-measured' : 'relative-slide-pending' };
        }
      }
      window.__teachEndDiag = { ..._endDecisionDiag, regime, rollingRaceGate, particleCollisionGate, capacitorGate, rutherfordGate };
      // end 的物理裁决与镜头呈现分离：若上一张教学卡片的导演运镜仍在飞行，
      // 不得用 end cut 同帧抢占/打断它。terminal 条件持续为真，待前一镜头
      // 有界完成后再发收尾镜头；这不是用时间充当结束原因，只是叙事队列防重叠。
      const directorAnimBusy = !!(viewport._poseAnim && viewport._poseAnim.kind === 'director');
      const freezeLanding = slopeLanded && (aiCamDirectOn || projectorOn) && agentPlanApplied && agentPlan?.motion === 'projectileToSlope';
      if (_endDecisionDiag.shouldEnd && (!directorAnimBusy || freezeLanding)) {
        fireTeach('end', null);
        if (freezeLanding && !paused) teachFreeze(0, true);
      }
    }
    const leverBeamIds = new Set(findLeverTorqueAssemblies(doc).assemblies.map((a) => a.beam && a.beam.id));
    for (const [id, b] of runtime.binds) {
      if (!b.body || !b.entity || !b.entity.physics || b.entity.physics.body !== 'dynamic') { teachVyPrev.delete(id); teachVyPeak.delete(id); teachFullPrev.delete(id); continue; }
      const v = b.body.linvel();
      const prev = teachVyPrev.get(id);
      const prevFull = teachFullPrev.get(id);
      const pk = teachVyPeak.get(id) || { up: false, down: false };
      if (v.y > 0.06) pk.up = true;
      if (v.y < -0.06) pk.down = true;
      teachVyPeak.set(id, pk);
      teachVyPrev.set(id, v.y);
      teachFullPrev.set(id, v);
      if (prev == null) continue;
      const p = b.mesh.position;
      if (pk.up && prev > 0 && v.y <= 0) { pk.up = false; fireTeach('highest', [p.x, p.y + 0.3, p.z], [id]); }
      else if (pk.down && prev < 0 && v.y >= 0) { pk.down = false; fireTeach('lowest', [p.x, p.y + 0.3, p.z], [id]); }
      // A3 新时机（检测器纯函数在 teaching.js，这里只喂逐帧速度/接触/浸没状态）：
      // turn=水平折返（vx 变号近水平）；leaveSurface=支撑消失且正在上升（弹起/抛离）
      const chainTurnOnly = agentPlan && agentPlan.complexChain && teachArmed.some((t) => t.moment === 'turn' && !t.fired);
      const isChainBlock = chainTurnOnly && (b.entity.name || '').includes('滑块');
      const chainContactDone = !chainTurnOnly || teachArmed.some((t) => t.moment === 'contact' && t.fired);
      const genericTurn = prevFull && detectTurn(prevFull.x, v.x, v.y);
      // 板块承压接触会有竖直 solver 抖动，|vy|<0.15 的通用判据在木块上经常永远不成立。
      // 综合链里“折返”语义很明确：撞击之后，滑块水平速度由正穿零；不看竖直噪声。
      if (chainTurnOnly && isChainBlock && chainContactDone && v.x > 0.12) teachChainDrive.set(id, true);
      const chainTurn = chainTurnOnly && isChainBlock && chainContactDone && teachChainDrive.get(id) === true
        && prevFull && prevFull.x > 0 && v.x <= 0;
      if (chainTurn) teachChainDrive.set(id, false);
      if ((genericTurn && (!chainTurnOnly || (isChainBlock && chainContactDone))) || chainTurn) fireTeach('turn', [p.x, p.y + 0.3, p.z], [id]);
      const onG = runtime.contactNormals && runtime.contactNormals.has(id);
      const prevG = teachGroundPrev.get(id);
      teachGroundPrev.set(id, !!onG);
      if (prevG != null && detectLeaveSurface(prevG, !!onG, v.y)) fireTeach('leaveSurface', [p.x, p.y + 0.3, p.z], [id]);
      // equilibrium=曾运动过且持续 ≥1s 近静止（静息钳制/悬浮平衡）
      const sp = Math.hypot(v.x, v.y, v.z);
      const st = teachStill.get(id) || { wasMoving: false, sec: 0 };
      if (sp > 0.25) st.wasMoving = true;
      st.sec = sp < 0.04 ? st.sec + dtSim : 0;
      teachStill.set(id, st);
      // 杠杆实验台的 equilibrium 是「初态即物理平衡」而不是运动后停下。
      // 不能只看质心线速度：支点穿过梁质心时，破坏平衡后的高速定轴转动仍有 sp≈0。
      // 因此必须同时用 Rapier 当前角速度与一段真实角位移证据；二者都来自 solver 状态，
      // 不用视觉旋转/脚本角度。窗口内一旦失衡转动，|wz| 与转角 spread 都会迅速越限。
      let leverStaticBalance = false;
      if (b.body && leverBeamIds.has(b.entity.id)) {
        const q = b.body.rotation();
        const av = b.body.angvel();
        const rawRot = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
        const hist = st.leverRot || [];
        const prevR = hist.length ? hist[hist.length - 1] : null;
        let offset = prevR ? prevR.offset : 0;
        let unwrapped = rawRot + offset;
        if (prevR) {
          while (unwrapped - prevR.angle > Math.PI) { offset -= Math.PI * 2; unwrapped = rawRot + offset; }
          while (unwrapped - prevR.angle < -Math.PI) { offset += Math.PI * 2; unwrapped = rawRot + offset; }
        }
        hist.push({ t: runtime.simT, angle: unwrapped, wz: av.z || 0, offset });
        while (hist.length && hist[0].t < runtime.simT - 0.46) hist.shift();
        st.leverRot = hist;
        const win = hist.filter((r) => r.t >= runtime.simT - 0.34);
        const angles = win.map((r) => r.angle);
        const angleSpread = angles.length ? Math.max(...angles) - Math.min(...angles) : Infinity;
        const maxWz = win.reduce((m, r) => Math.max(m, Math.abs(r.wz)), 0);
        leverStaticBalance = st.sec >= 0.35 && sp < 0.02
          && win.length >= 8 && maxWz < 0.035 && angleSpread < 0.006;
      }
      if (detectEquilibrium(st.wasMoving, st.sec, sp) || leverStaticBalance) {
        st.wasMoving = false;                      // 触发一次后重置（再动再报）
        st.sec = 0;
        fireTeach('equilibrium', [p.x, p.y + 0.3, p.z], [id]);
      }
      // sinkFloat=浸入液体且竖直运动趋停（浮沉到达平衡位）——浸没态读 runtime 浮力环的 _vSub
      const imm = (b._vSub || 0) > 0;
      const sv = teachVertPrev.get(id) || { wasMoving: false };
      if (Math.abs(v.y) > 0.3) sv.wasMoving = true;
      teachVertPrev.set(id, sv);
      if (detectSinkFloat(sv.wasMoving, v.y, imm)) {
        sv.wasMoving = false;
        fireTeach('sinkFloat', [p.x, p.y + 0.3, p.z], [id]);
      }
    }
  }
  // 滑轮行程到端自动定格（R6-035/037，全场景）：上升侧抵达滑轮下缘=绳行程用尽。理想约束
  // 不会停——继续跑对体会绕/穿轮飞出画框（用户实锤「球突然飞起来」；预置 atwood 同病：
  // 3s 时两球已 ±25m 出画）。定格即触发收尾讲解（若装填），画面停在终态。
  for (const [, b] of runtime.binds) {
    const e = b.entity;
    const op = e && e.physics && e.physics.onPulley;
    if (!op || op === '__PULLEY__' || !b.body || e.physics.body !== 'dynamic') continue;
    const pe = getEntity(doc, op);
    if (!pe || pe.type !== 'pulley') continue;
    const py = pe.transform.pos[1], R = (pe.params && pe.params.radius) || 0.3;
    const r = (e.params && e.params.radius) || 0.12;
    const y = b.body.translation().y;
    if (y + r >= py - R - 0.03) {
      pauseToggle('physics-end');   // O-002/A-08：物理终态定格=真实谢幕时机
      toast('悬挂体到达滑轮：绳行程到端，演示定格');
      break;
    }
  }
}
const TEACH_MOMENT_CN = { release: '释放', at: '节点时刻', contact: '接触/碰撞', highest: '最高/折返', lowest: '最低点', ground: '落地', end: '收尾',
  turn: '水平折返', leaveSurface: '抛离', equilibrium: '平衡', sinkFloat: '浮沉平衡' };
function renderTeachList() {
  const el = $('teachList');
  if (!el) return;
  if (!teachArmed.length) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML = '<div class="grp-h">教学要点（点击聚焦 · 同步公式）</div>'
    + teachArmed.map((t) => `<div class="teach-item${t.fired && !t.skipped ? ' done' : ''}${t.skipped ? ' skipped' : ''}${t === curActiveTip ? ' active' : ''}" title="点击镜头聚焦该对象并展示当前数值代入"><div class="ti-top"><span class="ti-m"></span><span class="ti-t"></span></div>${t.formula ? '<code class="ti-f"></code>' : ''}</div>`).join('');
  el.querySelectorAll('.teach-item').forEach((div, i) => {
    const t = teachArmed[i];
    let label = TEACH_MOMENT_CN[t.moment] || t.moment;
    if (t.manual) label = '手动讲解';
    else if (t.moment === 'at' && t.atSec > 0) label = `${Number(t.atSec).toFixed(1)}s 时刻`;
    else if (t.nth > 1) label = `${label}#${t.nth}`;
    else if (t.atSec > 0) label = `${label}(${Number(t.atSec).toFixed(1)}s)`;
    // 已播出与已跳过必须可区分：跳过的卡画 ✓ 是把「没播」伪装成「完成」。
    // 跳过不是失败遮掩而是诚实调度结果——原因直接写进清单（phys-past=主体已静止/迟到超预算/全部离世）。
    const SKIP_CN = { 'phys-past': '物理已过', late: '迟到超预算', 'all-out-of-world': '全部离世' };
    div.querySelector('.ti-m').textContent = label + (t.skipped ? ` ⊘跳过（${SKIP_CN[t.skipReason] || t.skipReason || '调度'}）` : (t.fired ? ' ✓' : ''));
    div.querySelector('.ti-t').textContent = t.title;
    const f = div.querySelector('.ti-f');
    if (f) renderFormulaEl(f, t.formula);
    div.onclick = () => {
      const subPlan = agentPlan || { questionType: currentPresetId || sceneFamily(null, doc) || '', goal: doc.name || '' };
      t.sub = lessonSubstitution(subPlan, doc, t.moment, t);
      const camMeta = directCameraForTip(t, null, null, true);
      curActiveTip = t;
      showTeachCard(t, camMeta, (paused || stepHoldMode) ? 0 : 7500);
      renderTeachList();
    };
  });
}
function teachState() {
  ensureTeachingMatchesDoc('teachState');
  // formula 是导演剧本的一等数据（卡片/录屏字幕都读它）——状态读出不得把它藏在 title/note 拼接后面。
  // skipReason 同理：测试/验收必须能区分「真实播出」与「诚实跳过」（phys-past/late/all-out-of-world），
  // 否则跳过的关键卡会在 UI 与测试里被伪装成完成。
  return { armed: teachArmed.length, fired: teachArmed.filter((t) => t.fired).length,
    items: teachArmed.map((t) => ({ moment: t.moment, atSec: t.atSec ?? null, nth: t.nth ?? null, shot: t.shot || null, title: t.title, formula: t.formula || null, note: t.note || null, focus: t.focus || null, fired: t.fired, skipped: !!t.skipped, skipReason: t.skipReason || null, at: t.at ?? null, sub: t.sub || null })),
    marks: teachMarks.length, projector: projectorOn };
}

// ============ A5 课堂放映模式：一键=重置→播放→关键点定格（节奏×1.4）→录屏成片 ============
// 老师拿到能直接放课堂的讲解片：教学 plan 的全部 moment 依次触发（代入行/聚光同源
// 复用），'end' 触发后收尾停录下载 WebM。再点一次/用户重置=提前结束（诚实不硬撑）。
let projectorOn = false;
let _projGuard = 0;
function projectorRun() {
  if (projectorOn) { projectorStop('已提前结束放映'); return; }
  if (!teachArmed.length) { toast('没有已装载的教学要点（先解析题目建场），放映无从谈起', true); return; }
  projectorOn = true;
  document.body.classList.remove('sim-more-open');
  $('btnSimMore').classList.remove('hot');
  const btn = $('btnProjector');
  if (btn) btn.classList.add('hot');
  resetSim(true);
  aiCamDirectOn = true;
  const r = recorder.start(viewport.renderer.domElement);
  if (!r.ok) toast('录屏不可用（' + (r.reason === 'busy' ? '已在录制中' : '此浏览器不支持') + '），将纯放映不出片', true);
  recorder.caption('课堂放映 · 开始');
  play();
  toast('放映中：关键点自动定格，结束后自动保存讲解片');
  // 收尾哨兵：end 卡显示 1.6s 后停录；用户重置随时撤（诚实退出）
  clearInterval(_projGuard);
  _projGuard = setInterval(() => {
    if (!projectorOn) { clearInterval(_projGuard); return; }
    if (mode === 'edit') { projectorStop('场景被重置，放映结束'); return; }
    const endTip = teachArmed.find((t) => t.moment === 'end' && t.fired);
    if (!endTip) return;
    if (!endTip._wall) endTip._wall = performance.now();
    if (performance.now() - endTip._wall > 1600) projectorStop('放映完毕，讲解片已保存');
  }, 250);
}
async function projectorStop(msg) {
  projectorOn = false;
  clearInterval(_projGuard);
  const btn = $('btnProjector');
  if (btn) btn.classList.remove('hot');
  if (mode === 'run' && !paused) pauseToggle();   // 定在终态画面（不重置——老师要看结果）
  if (recorder.active) {
    const blob = await recorder.stop();
    if (blob && blob.size > 1024) {
      const name = recorder.saveBlob(blob);
      toast(`${msg}：${name}（${(blob.size / 1048576).toFixed(1)} MB）`);
      return;
    }
  }
  toast(msg);
}
{ // simbar 接线
  const pb = $('btnProjector');
  if (pb) pb.onclick = () => projectorRun();
}

// ============ A2d 对比变式（一题多变）：从建好的场景文档规则化派生（非模型调用） ============
// 变式只动参数（摩擦/质量/初速），物理链路/教学 plan 原样——切回原题、跑解释，两个数字
// 摆在一起就是「对比结论」。派生规则纯函数在 teaching.js（deriveVariants）。
let variantBase = null;          // 原题 doc 深拷贝（切回用）
let variantList = [];
let _customVariantLabel = '';
function clearBaselineRun() {
  baselineRun = null;
  _customVariantLabel = '';
  viewport.clearBaselineTrails();
  const cmp = $('variantCompare');
  if (cmp) { cmp.style.display = 'none'; cmp.textContent = ''; }
  const btn = $('btnClearBaseline');
  if (btn) btn.style.display = 'none';
}
function renderVariantCompare() {
  const cmp = $('variantCompare');
  const btn = $('btnClearBaseline');
  if (btn) btn.style.display = (baselineRun && viewport.baselineTrailCount() > 0) ? 'inline-flex' : 'none';
  if (!cmp) return;
  if (!baselineRun) { cmp.style.display = 'none'; return; }
  const vg = $('variantGrp');
  if (vg && vg.style.display === 'none') vg.style.display = 'block';
  cmp.style.display = 'block';
  const curName = _customVariantLabel || (_variantNow === -1 ? '原题' : ((variantList[_variantNow] && variantList[_variantNow].label) || '当前变式'));
  const baseTxt = `基准「${baselineRun.label}」峰值 v=${baselineRun.maxV.toFixed(2)} m/s · t=${baselineRun.simT.toFixed(2)}s`;
  if (_runPeak.t > 0.05) {
    const dv = baselineRun.maxV > 0.02
      ? ((_runPeak.maxV - baselineRun.maxV) / baselineRun.maxV) * 100
      : null;
    const pct = dv != null && Number.isFinite(dv) ? `（${dv >= 0 ? '+' : ''}${dv.toFixed(1)}%）` : '';
    cmp.textContent = `${baseTxt}  ｜  当前「${curName}」峰值 v=${_runPeak.maxV.toFixed(2)} m/s${pct} · 灰虚线为基准轨`;
  } else {
    cmp.textContent = `${baseTxt}  ｜  点击「运行」查看「${curName}」对比轨迹与速度差异`;
  }
}
function captureBaselineRun() {
  const srcTrails = runtime.trails.size
    ? [...runtime.trails.values()]
    : [..._varTrack.values()];
  const ptsList = srcTrails
    .filter((pts) => Array.isArray(pts) && pts.length >= 2)
    .map((pts) => pts.map((p) => [p[0], p[1], p[2]]));
  if (runtime.simT <= 0.05 && !ptsList.length) return;
  const label = _variantNow === -1 ? '原题' : ((variantList[_variantNow] && variantList[_variantNow].label) || '上一轮');
  let maxV = _runPeak.maxV;
  if (maxV <= 0 && curveData.byId.size) {
    for (const sr of curveData.byId.values()) {
      for (const v of sr.speed) if (v > maxV) maxV = v;
    }
  }
  const maxKe = Math.max(_runPeak.maxKe, ...(curveData.ke.length ? curveData.ke : [0]));
  baselineRun = { label, maxV, maxKe, simT: runtime.simT, lines: ptsList.length };
  if (ptsList.length) viewport.setBaselineTrails(ptsList);
  renderVariantCompare();
}
function renderPoePanel() {
  const grp = $('poeGrp'), body = $('poeBody'), badge = $('poeBadge');
  if (!grp || !body || !badge) return;
  if (!poeState) {
    grp.style.display = 'none';
    body.innerHTML = '';
    badge.textContent = '';
    return;
  }
  grp.style.display = 'block';
  body.innerHTML = '';
  const qEl = document.createElement('div');
  qEl.className = 'poe-q';
  qEl.textContent = poeState.question;
  body.appendChild(qEl);
  const optsEl = document.createElement('div');
  optsEl.className = 'poe-opts';
  for (const opt of poeState.options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'poe-opt';
    b.dataset.oid = opt.id;
    if (poeState.pickedId === opt.id) b.classList.add('picked');
    if (poeState.revealed) {
      if (opt.id === poeState.correctId) b.classList.add('right');
      else if (poeState.pickedId === opt.id) b.classList.add('wrong');
    }
    b.textContent = opt.label;
    b.onclick = () => {
      poeState.pickedId = opt.id;
      if (!poeState.revealed && mode === 'run' && runtime.simT >= 1.8) poeState.revealed = true;
      renderPoePanel();
    };
    optsEl.appendChild(b);
  }
  body.appendChild(optsEl);
  if (poeState.revealed) {
    const ok = poeState.pickedId === poeState.correctId;
    badge.textContent = poeState.pickedId ? (ok ? '✓ 猜对' : '已揭晓') : '已揭晓';
    const res = document.createElement('div');
    res.className = 'poe-res' + (ok ? ' ok' : '');
    const prefix = poeState.pickedId ? (ok ? '✓ 预测正确：' : '实验结果对照：') : '实验揭晓：';
    res.textContent = prefix + poeState.explain;
    body.appendChild(res);
  } else if (poeState.pickedId) {
    badge.textContent = '已作答 · 待验证';
    const res = document.createElement('div');
    res.className = 'poe-res';
    res.textContent = '已记录猜想，点击「运行」或「AI 边演边讲」验证结果；也可 ';
    const rev = document.createElement('button');
    rev.type = 'button';
    rev.textContent = '立即对照答案';
    rev.style.cssText = 'border:none;background:none;color:var(--accent-hi);font-weight:600;cursor:pointer;padding:0 2px;text-decoration:underline;font-family:inherit;font-size:11.5px';
    rev.onclick = () => revealPoeAnswer();
    res.appendChild(rev);
    body.appendChild(res);
  } else {
    badge.textContent = '先猜后验';
  }
}
function revealPoeAnswer() {
  if (!poeState || poeState.revealed) return;
  poeState.revealed = true;
  renderPoePanel();
}
function markPoeAutoReveal() {
  if (poeState && poeState.pickedId && !poeState.revealed) revealPoeAnswer();
}
function setupPoePanel(presetId, doc0) {
  const dyn = doc0 && Array.isArray(doc0.entities)
    && doc0.entities.some((e) => e.physics && e.physics.body === 'dynamic');
  const slope = dyn && teachingSlopeRelease(doc0);
  const q = slope ? {
    id: 'slope-box-static',
    question: '木块在斜面上停稳时，为什么没有继续下滑？',
    options: [{id:'balance',label:'静摩擦抵消重力的沿坡分力'},{id:'zero',label:'不动了，重力就消失'},{id:'lock',label:'方块被设置成固定体'}],
    correctId: 'balance',
    explain: '若摩擦足够，静摩擦沿上坡，大小等于重力的下坡分力。支持力抵消垂直坡面的分力。降低摩擦后可用同一方块重跑，观察它不再静止。',
  } : (dyn ? presetInquiryQuestion(presetId, doc0, agentPlan) : null);
  if (!q) {
    poeState = null;
    renderPoePanel();
    return;
  }
  poeState = {
    id: q.id,
    question: q.question,
    options: q.options,
    correctId: q.correctId,
    explain: q.explain,
    pickedId: null,
    revealed: false,
  };
  renderPoePanel();
}
function setupVariantPanel() {
  variantBase = JSON.parse(JSON.stringify(doc));
  variantList = deriveVariants(doc);
  const grp = $('variantGrp');
  if (!grp) return;
  if (!variantList.length) { grp.style.display = 'none'; return; }
  grp.style.display = 'block';
  const chips = $('variantChips');
  chips.innerHTML = '';
  const mk = (label, hint, hot, fn) => {
    const b = document.createElement('button');
    b.className = 'tbtn' + (hot ? ' hot' : '');
    b.style.cssText = 'flex:0 0 auto';
    b.textContent = label;
    b.title = hint;
    b.onclick = fn;
    chips.appendChild(b);
  };
  mk('原题', '题面原样', true, () => switchVariantDoc(null));
  variantList.forEach((v, i) => mk(v.label, v.hint, false, () => switchVariantDoc(i)));
  updateVariantChips(-1);
  renderVariantCompare();
}
let _variantNow = -1;            // -1=原题
function updateVariantChips(idx) {
  _variantNow = idx;
  _customVariantLabel = '';
  const chips = $('variantChips');
  if (!chips) return;
  [...chips.children].forEach((b, i) => b.classList.toggle('hot', (i - 1) === idx));
}
function switchVariantDoc(idx) {
  if (idx === _variantNow) return;
  captureBaselineRun();
  const v = idx == null ? null : variantList[idx];
  // 走专用通道而非 applyDoc：变式探索要保留解析 plan 与教学装填（对比结论的前提）
  bumpSceneEpoch();   // O-004：变式切换同样是整文档替换——在飞探针/建场/导师动作写到变式即污染
  doc = v ? v.doc : JSON.parse(JSON.stringify(variantBase));
  mode = 'edit'; paused = false;
  _teachHolding = false;
  clearTeachHoldChip();
  rebuildAll();
  refreshAssumpPanel();   // 变式/原题 assumptions 属文档正文的一部分；切 chip 必须同步替换 canonical 面板
  if (baselineRun && !trailsOn) setTrails(true);
  updateSimbarStatic();
  commitChange(v ? `切换变式：${v.label}` : '切回原题');
  // 变式是新物理文档：绝不能把 agentPlan 里按原题数值写好的 canonical 教学卡整包复用。
  // forceSynth 走当前 doc 的结构识别/通用安全教学；原生 preset 仍优先使用 presetDirectorScript。
  if (typeof activateSceneTutor === 'function') {
    activateSceneTutor(doc, { silent: true, keepPlan: !!agentPlanApplied, preserveReply: true, forceSynth: true });
  }
  setupPoePanel(currentPresetId, doc);
  updateVariantChips(v ? idx : -1);
  renderVariantCompare();
  toast(v ? `已切换到「${v.label}」——灰色虚线为上轮对照轨，运行后直接对比差异` : '已切回原题');
}

// ============ 阿特伍德跨绳可视化（R6-036）：约束是纯 PBD 投影（无绳实体） ============
// 用户实锤「绳子完全看不到」：孤轮+双球在视觉上就是悬浮。每对 pulley+双 onPulley 球画：
// 两侧竖直绳段（球顶→轮缘切点，随球每帧更新）+ 轮顶半弧（跨接两切点）。直接读 doc——
// 编辑态/运行态/预置 atwood 一并可见；无滑轮场景零开销早退。
let _atwGroup = null;
let _atwSig = '';
// 材质库就绪前的极早降级才使用；生产建场统一用共享 rope（微粗糙参数化、全场景同色语义）。
const _atwRopeMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9, metalness: 0 });
function atwoodRopeMaterial() { return (M && M.rope) || _atwRopeMat; }
function syncAtwoodRopes() {
  const pulleys = doc.entities.filter((e) => e.type === 'pulley');
  if (!pulleys.length) {
    if (_atwGroup) { viewport.scene.remove(_atwGroup); _disposeAtw(); }
    return;
  }
  const groups = [];
  for (const pl of pulleys) {
    const balls = doc.entities.filter((e) => e.physics && e.physics.onPulley === pl.id && e.physics.body === 'dynamic');
    if (balls.length !== 2) continue;
    groups.push({ pl, balls });
  }
  const sig = groups.map((g) => g.pl.id + ':' + g.balls.map((b) => b.id).join('+')).join('|');
  if (sig !== _atwSig) {
    if (_atwGroup) { viewport.scene.remove(_atwGroup); _disposeAtw(); }
    if (!groups.length) return;
    _atwGroup = new THREE.Group();
    _atwGroup.name = 'atwoodRopes';
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      const ropeMat = atwoodRopeMaterial();
      const sides = [0, 1].map(() => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), ropeMat);
        m.name = 'atwoodRope';
        m.castShadow = true;   // U-01：跨滑轮绳也是受力构件，必须投影
        _atwGroup.add(m);
        return m;
      });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 8, 32, Math.PI), ropeMat);
      arc.name = 'atwoodRope';
      arc.castShadow = true;   // U-01：轮顶半弧同样投影
      _atwGroup.add(arc);
      _atwGroup.userData.pairs = [...(_atwGroup.userData.pairs || []), { pl: g.pl, balls: g.balls, sides, arc }];
    }
    viewport.scene.add(_atwGroup);
    _atwSig = sig;
  }
  if (!_atwGroup) return;
  for (const pair of _atwGroup.userData.pairs) {
    const [bl, br] = pair.balls;
    const bindOf = (e) => runtime.binds.get(e.id);
    const bL = bindOf(bl), bR = bindOf(br);
    if (!bL || !bR || !bL.mesh || !bR.mesh) continue;
    const p = pair.pl.transform.pos, R = pair.pl.params.radius || 0.3;
    const yTopL = bL.mesh.position.y + (bl.params.radius ?? 0.12);
    const yTopR = bR.mesh.position.y + (br.params.radius ?? 0.12);
    const xL = bl.transform.pos[0], xR = br.transform.pos[0], z = p[2];
    // 两侧竖直段：球顶 → (轨x, 滑轮心高)；球越过切点时夹高度下限防翻转
    const seg = (mesh, x, yTop) => {
      const h = Math.max(0.03, p[1] - yTop);
      mesh.scale.set(1, h, 1);
      mesh.position.set(x, yTop + h / 2, z);
    };
    seg(pair.sides[0], xL, yTopL);
    seg(pair.sides[1], xR, yTopR);
    // 轮顶半弧：半径=两侧轨距的较大者（对称布置下与切点严丝合缝）
    const arcR = Math.max(Math.abs(xL - p[0]), Math.abs(xR - p[0]), 0.05);
    pair.arc.scale.set(arcR, arcR, 1);
    pair.arc.position.set(p[0], p[1], z);
  }
}
function _disposeAtw() {
  if (!_atwGroup) return;
  _atwGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  _atwGroup = null;
  _atwSig = '';
}

// R6-037 阿特伍德运动包络：重球终点 = 2·y0 − 滑轮下缘（行程到端定格处）——终点在初始
// 包围盒之外，按初始取景必出画。返回并入 focusScene 的额外包围盒（无配对返回 null）。
function atwoodEnvelopeBox() {
  let box = null;
  for (const pl of doc.entities) {
    if (pl.type !== 'pulley') continue;
    const balls = doc.entities.filter((e) => e.physics && e.physics.onPulley === pl.id && e.physics.body === 'dynamic');
    if (balls.length !== 2) continue;
    const R = pl.params.radius || 0.3, py = pl.transform.pos[1];
    const bot = py - R;
    const ys = balls.map((b) => b.transform.pos[1]);
    const yEnd = 2 * Math.min(...ys) - bot;   // 行程对称：重球终点
    const xs = balls.map((b) => b.transform.pos[0]).concat(pl.transform.pos[0]);
    const b2 = new THREE.Box3(
      new THREE.Vector3(Math.min(...xs) - 0.3, yEnd - 0.25, -0.5),
      new THREE.Vector3(Math.max(...xs) + 0.3, py + R + 0.25, 0.5),
    );
    box = box ? box.union(b2) : b2;
  }
  return box;
}

// ---------- R10/O-007 卢瑟福散射教学标注（只读可视化） ----------
// 入射渐近线/碰撞参数 b/θ(t) 弧线全部由 layout 初态与 Boris 当前速度方向计算；
// 不使用理论散射角画线，也不回写轨迹。θ 只有在出射远场后才收敛为散射角。
let _ruthViz = null;
function _ruthTextSprite(text) {
  const cv = document.createElement('canvas');
  cv.width = 384; cv.height = 112;
  const tex = new THREE.CanvasTexture(cv);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  spr.scale.set(0.68, 0.20, 1);
  spr.renderOrder = 9;
  spr.userData.rutherfordTextCanvas = cv;
  spr.userData.rutherfordTextTexture = tex;
  return spr;
}
function _ruthSetText(spr, text) {
  if (spr.userData.text === text) return;
  spr.userData.text = text;
  const cv = spr.userData.rutherfordTextCanvas;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = 'rgba(8,18,28,0.72)'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = 'rgba(255,210,138,0.62)'; ctx.lineWidth = 4; ctx.strokeRect(3, 3, cv.width - 6, cv.height - 6);
  drawMathTextFit(ctx, text, cv.width / 2, cv.height / 2, {
    fontSize: 40,
    minFontSize: 29,
    maxWidth: cv.width - 30,
    family: 'system-ui, "Segoe UI", "Microsoft YaHei", sans-serif',
    weight: 'bold',
    color: '#ffe6bd',
    align: 'center',
    valign: 'middle',
  });
  spr.userData.rutherfordTextTexture.needsUpdate = true;
}
function _ruthLine(mat, n = 2) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false; line.renderOrder = 7;
  return line;
}
function _ruthSetLine(line, pts) {
  const attr = line.geometry.attributes.position;
  for (let i = 0; i < pts.length; i++) attr.setXYZ(i, pts[i][0], pts[i][1], pts[i][2]);
  attr.needsUpdate = true;
  line.geometry.setDrawRange(0, pts.length);
}
function updateRutherfordAnnotation() {
  if (!viewport || !runtime || !doc) return;
  const hasPc = (doc.entities || []).some((e) => e.type === 'field' && e.params?.profile?.kind === POINT_CHARGE_KIND);
  const lay = hasPc ? assessRutherfordLayout(doc, { enabledOnly: false }).layout : null;
  if (!lay) {
    if (_ruthViz) _ruthViz.group.visible = false;
    return;
  }
  if (!_ruthViz) {
    const group = new THREE.Group();
    group.userData.rutherfordAnnotation = true;
    const matBeam = new THREE.LineBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.82, depthWrite: false });
    const matB = new THREE.LineBasicMaterial({ color: 0x8fe7ff, transparent: true, opacity: 0.90, depthWrite: false });
    const matArc = new THREE.LineBasicMaterial({ color: 0xff9d66, transparent: true, opacity: 0.95, depthWrite: false });
    const incident = _ruthLine(matBeam, 2);
    const impact = _ruthLine(matB, 2);
    const arc = _ruthLine(matArc, 40);
    const arrIn = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.30, 0xffd28a, 0.09, 0.045);
    const arrOut = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.34, 0xff9d66, 0.10, 0.05);
    arrIn.renderOrder = arrOut.renderOrder = 8;
    const labB = _ruthTextSprite('b');
    const labT = _ruthTextSprite('θ(t)');
    group.add(incident, impact, arc, arrIn, arrOut, labB, labT);
    viewport.scene.add(group);
    _ruthViz = { group, incident, impact, arc, arrIn, arrOut, labB, labT };
  }
  const v = _ruthViz;
  v.group.visible = true;
  const c = lay.derived.center;
  const axis = lay.beam.axis;
  const e2n = Math.hypot(...lay.beam.impactVec) || 1;
  const e2 = lay.beam.impactVec.map((x) => x / e2n);
  const b = e2n;
  const off = [c[0] + e2[0] * b, c[1] + e2[1] * b, c[2] + e2[2] * b];
  _ruthSetLine(v.incident, [
    [off[0] - axis[0] * 0.95, off[1] - axis[1] * 0.95, off[2] - axis[2] * 0.95],
    [off[0] + axis[0] * 0.85, off[1] + axis[1] * 0.85, off[2] + axis[2] * 0.85],
  ]);
  _ruthSetLine(v.impact, [c, off]);
  v.arrIn.position.set(off[0] - axis[0] * 0.52, off[1] - axis[1] * 0.52, off[2] - axis[2] * 0.52);
  v.arrIn.setDirection(new THREE.Vector3(...axis));
  v.arrIn.setLength(0.30, 0.09, 0.045);
  const bp = runtime.binds.get(lay.particle.id)?.particle;
  const vel = bp ? bp.vel : lay.beam.v0;
  const vx = vel[0] * axis[0] + vel[1] * axis[1] + vel[2] * axis[2];
  const vy = vel[0] * e2[0] + vel[1] * e2[1] + vel[2] * e2[2];
  const ang = Math.atan2(vy, vx);
  const R = 0.48;
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const a = ang * i / 39;
    pts.push([
      c[0] + axis[0] * Math.cos(a) * R + e2[0] * Math.sin(a) * R,
      c[1] + axis[1] * Math.cos(a) * R + e2[1] * Math.sin(a) * R,
      c[2] + axis[2] * Math.cos(a) * R + e2[2] * Math.sin(a) * R,
    ]);
  }
  _ruthSetLine(v.arc, pts);
  const vlen = Math.hypot(...vel) || 1;
  const vd = vel.map((x) => x / vlen);
  v.arrOut.position.set(c[0] + vd[0] * 0.50, c[1] + vd[1] * 0.50, c[2] + vd[2] * 0.50);
  v.arrOut.setDirection(new THREE.Vector3(...vd));
  v.arrOut.setLength(0.34, 0.10, 0.05);
  v.labB.position.set((c[0] + off[0]) / 2 + 0.08, (c[1] + off[1]) / 2, (c[2] + off[2]) / 2);
  const thPc = rutherfordTheory(lay);
  const bInf = thPc?.impactParameter;
  _ruthSetText(v.labB, `b₀=${b.toFixed(2)}m${Number.isFinite(bInf) ? ` · b∞=${bInf.toFixed(3)}m` : ''}`);
  const mid = pts[Math.min(19, pts.length - 1)];
  v.labT.position.set(mid[0] + 0.12, mid[1] + 0.04, mid[2]);
  _ruthSetText(v.labT, `θ(t)=${(Math.abs(ang) * 180 / Math.PI).toFixed(1)}°`);
  v.group.userData.impactParameter = b;
  v.group.userData.geometricImpactParameter = b;
  v.group.userData.asymptoticImpactParameter = Number.isFinite(bInf) ? bInf : null;
  v.group.userData.impactParameterSemantics = 'b₀=初始位置相对入射轴的几何碰撞参数；b∞=由同一初态 K+qφ 与 L 外推到无穷远的 Rutherford 理论参数，标注不作理论轨迹写回';
  v.group.userData.currentAngleDeg = Math.abs(ang) * 180 / Math.PI;
  v.group.userData.outgoingDirection = [...vd];
}

// ============ 模拟控制 ============
function fixedEndSpringMode(d) {
  return d?.entities.find(e=>e.type==='spring'&&e.params?.recoilContact==='fixed-end')||null;
}
function blockInvalidFixedEndSpring(){
  const spring=fixedEndSpringMode(doc);
  const bad=spring&&!runtime.binds.get(spring.id)?.recoilSpring?.fixedEnd;
  if(!bad)return false;
  toast('固定端压簧装置未就绪：检查固定支座、光滑轨道、两端高度和有效预压。','warn');return true;
}
function play() {
  if(blockInvalidFixedEndSpring())return;
  if(stagedPending?.doc===doc){toast('分段装置正在搭建；完成后再播放。');return;}
  ensureTeachingMatchesDoc('play');
  if (mode === 'run' && !paused) return;
  if (doc.entities.length === 0) toast('空场景：无实体可演化，从目录添加组件后再运行');
  const freshRun = mode === 'edit';
  if (freshRun) {
    perfMon.reset();   // 运行态重开预算采样窗（启动尖峰不污染）
    viewport.clearUserCamOverride();
    camFollowId = null;
  }
  mode = 'run'; paused = false;
  if (freshRun) {
    resetTeachRun();   // 暂停后恢复保留原有进度
    captureRecoilCurve();
  }
  viewport.setGizmoEnabled(false);
  $('stage').classList.add('running');   // 运行态抓手光标：可抓动态体的暗示
  sound.ui('play');
  updateSimbarStatic();
}
let _teachFreezing = false;   // A4 教学定格中（pauseToggle 不当作用户暂停讲 end）
let _probing = false;         // motionProbe 运行中不触发导演慢放/定格/贴纸
function pauseToggle(source = 'user') {
  if (mode !== 'run') return;
  paused = !paused;
  if (!paused || !_teachFreezing) {
    clearTimeout(_teachFreezeTimer);
    _teachHolding = false;
    clearTeachHoldChip();
  }
  // O-002/A-07 暂停来源分离：用户手动暂停只是观察/检查，不代表演示进入终态；
  // 但「绳行程到端/物理终态自动定格」是真实谢幕时机——时间线被定格截断时由它补触发 end。
  if (paused && source === 'physics-end' && teachArmed.length && !_teachFreezing
    && !teachArmed.some((x) => x.moment === 'end' && x.fired)) {
    fireTeach('end', null);
  }
  // 运行/暂停演示态隐藏 CAD 变换轴（仅在开启自由搭建+编辑态时才展示）
  syncGizmoVisibility();
  sound.ui('pause');
  updateSimbarStatic();
}
function stepOnce() {
  if(blockInvalidFixedEndSpring())return;
  if (mode === 'edit') { mode = 'run'; paused = true; viewport.setGizmoEnabled(false); perfMon.reset(); }
  captureRecoilCurve();   // 单步也有真实步前起点
  runtime.stepOnce();
  if (captureRecoilCurve()) refreshRecoilCurve();
  updateCyclotronInstrumentation(true);
  const ea = analyzeElectricFieldInstrumentation(doc);
  if (emVizDirty || ((fieldLinesOn || equipotentialOn) && ea.timeVaryingCount && runtime.simT - emVizLastRefreshT >= 0.16)) refreshElectricFieldVisualization();
  if (curvesOn) sampleCurves();
  updateSimbarStatic();
}
function restartClassroomRun() {
  resetSim(false, { freshLesson: true });
}
function resetSim(silent = false, opts = {}) {
  if(silent!==true&&playingQuestionSwitchInProgress?.cradlePreview){
    const tx=playingQuestionSwitchInProgress;
    if(tx.acceptCancel) tx.cancelBuild?.();
    else toast('正在核对装置，完成后可重置');
    return;
  }
  ensureTeachingMatchesDoc('reset');
  const isSilent = silent === true;   // DOM click 会把 MouseEvent 作为首参传入，只有显式 true 才是程序化静默重置
  // O-004：世界重置=初始态重采，在飞探针/建场的采样与写作全部失效——换代。
  // 例外：自查探针/运行解释内部的「先归位再采样」是持令牌任务自己的准备工作，
  // 用 keepEpoch 豁免（否则任务一上来就把自己杀死；用户/导师/放映等外部重置不豁免）。
  if (!opts.keepEpoch) bumpSceneEpoch();
  clearTimeout(_teachFreezeTimer);
  _teachHolding = false;
  clearTeachHoldChip();
  aiCamDirectOn = false;
  mode = 'edit'; paused = false;
  camFollowId = null;
  _envResetOnline();             // O-002：运动包络（静态+在线滑窗）随世界重置
  if (typeof hideTeachCard === 'function') hideTeachCard();
  viewport.clearUserCamOverride();
  _beatDots.length = 0; _beatAcc.t = 0;   // FX-524：节拍点随重置清空
  syncGizmoVisibility();
  $('stage').classList.remove('running');
  rebuildAll();                    // 全量重建 = 回到文档初始态
  if(stagedCanvas?.doc===doc){Object.assign(stagedCanvas,{t:0,spring:null,done:false,events:[],visibleEvent:null});stagedPaint(stagedCanvas);}
  if (opts.freshLesson) {
    // Explicit restart begins a new observation, not a different scene or
    // a parameter experiment. Do not show the previous live run as current.
    cartImpactComparison = null;
    viewport.setForceFlash(0);
    viewport.updateForceArrows([]);
    agentExplain = null;
    $('explainBody').replaceChildren();
    $('explainBadge').textContent = '';
    $('explainBadge').classList.remove('given');
    $('btnCopyExplain').disabled = true;
    clearTutorHistory();
    updateConsbar();
  }
  sound.ui('reset');
  updateSimbarStatic();
  renderVariantCompare();
  if (!isSilent) {
    setCopilotSeg('build');   // O-003：用户显式重置/重新审题回到建场段；程序化 silent 重置不打断导播
    toast(opts.freshLesson ? '已回当前装置初态；重新运行后产生新读数' : '已重置到初始态');
  }
}
// Verification owns the temporary world; it resets motion before handing the
// scene back. A learner's Play/Pause/Step must not be accepted and then lost.
function playbackWaitReason() {
  return applyAgentBusy ? '建场和自查完成后可运行' : (verifyBusy ? '自查完成后可运行' : '');
}
function updatePlaybackControls() {
  const hold = playbackWaitReason();
  const playButton = $('btnPlay'), pauseButton = $('btnPause');
  playButton.disabled = !!hold || (mode === 'run' && !paused);
  playButton.title = hold || (mode === 'run' && paused ? '从当前暂停点继续（不重置）' : '从初始态运行');
  setBtnText('btnPlay', hold ? '准备中…' : (mode === 'run' && paused ? '继续' : '运行'));
  playButton.classList.toggle('hot', !hold && mode === 'run' && paused);
  pauseButton.disabled = !!hold || mode !== 'run';
  pauseButton.title = hold || (mode !== 'run' ? '运行后可用' : (paused ? '恢复自动推进' : '暂停模拟（空格同）'));
  setBtnText('btnPause', paused ? '恢复' : '暂停');
  pauseButton.classList.toggle('hot', !hold && mode === 'run' && paused);
  $('btnStep').disabled = !!hold;
  syncPhotogateExportControls();
}
function updateSimbarStatic() {
  const runDis = mode === 'run';   // UI-24：gizmo/框选是编辑态专属，运行态明确禁用
  $('btnModeMove').disabled = runDis;
  $('btnModeRotate').disabled = runDis;
  $('btnModeScale').disabled = runDis;
  $('btnBoxSel').disabled = runDis;
  $('btnSnap').disabled = runDis;
  updatePlaybackControls();
  $('btnReset').disabled = false;
  if (mode !== 'edit' && viewport.boxSelectMode) {
    viewport.setBoxSelect(false);
    $('btnBoxSel').classList.remove('hot');
  }
  const dropped = runtime.dropped > 0.1;   // 性能欠载透明化（UI-61）
  const chip = $('modeChip');
  chip.textContent = (mode === 'edit' ? '编辑态' : (paused ? '暂停态' : '运行态')) + (timeScale !== 1 ? ` ${timeScale}x` : '') + (dropped ? ' ⚠' : '');   // UI-571：欠载加字形不只靠变色
  chip.className = 'chip ' + (mode === 'edit' ? '' : (paused ? 'pause' : 'run')) + (dropped ? ' warn' : '');
  chip.title = dropped
    ? `性能欠载：已丢弃 ${runtime.dropped.toFixed(2)}s 模拟步（可降低时间倍率或关闭叠加层）`
    : '';
  $('inspBody').querySelectorAll('input,select').forEach((el) => { el.disabled = mode === 'run'; });
}

// ============ 顶部工具 ============
function refreshHistoryButtons() {
  $('btnUndo').disabled = !history.canUndo();
  $('btnRedo').disabled = !history.canRedo();
  $('btnUndo').title = history.canUndo() ? '撤销: ' + history.label().undo : '没有可撤销的操作';   // UI-511
  $('btnRedo').title = history.canRedo() ? '重做: ' + history.label().redo : '没有可重做的操作';
  // 撤销/重做回到「与最近一次保存完全一致」的状态 → 脏点熄灭（诚实反映保存态）
  if (lastSavedJson != null) {
    const same = serializeDoc(doc) === lastSavedJson;
    if (same && dirtySinceSave) { dirtySinceSave = false; $('dirtyDot').style.display = 'none'; document.title = `MECHANICA · ${doc.name || '未命名场景'}`; }
    else if (!same && !dirtySinceSave) { dirtySinceSave = true; $('dirtyDot').style.display = 'inline-block'; document.title = `● ${doc.name || '未命名场景'} · MECHANICA`; }
  }
}
let lastSavedJson = null;   // 最近一次入库的正文快照（undo 后对比恢复脏态）
function clearHistoryTopic(oldDoc,nextDoc) {
  if(oldDoc.entities.some(e=>nextDoc.entities.some(n=>n.id===e.id)))return;
  resetAgentPanel();
  mode='edit';paused=false;camFollowId=null;
  stagedPending=null;stagedCanvas=null;
  lastSeries=null;
  for(const id of ['btnExportCSV','btnExportCSV2'])if($(id))$(id).disabled=true;
  $('stage').classList.remove('running');
  syncGizmoVisibility();
  setParseStatus('已切回历史场景的初始布局；上道题的审题结果和读数不再显示。');
}
function undo() {
  if(provisionalSceneInstall()){toast('请完成或取消当前安装后再操作历史');return;}
  const prev = history.undo(() => serializeDoc(doc), historyContext());
  if (!prev) return;
  bumpSceneEpoch();   // O-004：undo 整文档回滚同样是换代——在飞建场/探针写到新栈顶即污染
  const old=doc;docEditRevision++; doc = prev;clearHistoryTopic(old,doc); setSceneNameInput(doc.name); restoreHistoryContext(history.lastMeta); markTeachingInvalidIfSemantic(); applyEmVisualizationPrefs(); autosave(); rebuildAll(); ensureTeachingMatchesDoc('undo'); refreshHistoryButtons();
  const lb = history.label().redo;   // undo 后当前态=被撤销的那一步
  toast('已撤销: ' + (lb || ''));
}
function redo() {
  if(provisionalSceneInstall()){toast('请完成或取消当前安装后再操作历史');return;}
  const next = history.redo(() => serializeDoc(doc), historyContext());
  if (!next) return;
  bumpSceneEpoch();   // O-004：redo 同 undo
  const old=doc;docEditRevision++; doc = next;clearHistoryTopic(old,doc); setSceneNameInput(doc.name); restoreHistoryContext(history.lastMeta); markTeachingInvalidIfSemantic(); applyEmVisualizationPrefs(); autosave(); rebuildAll(); ensureTeachingMatchesDoc('redo'); refreshHistoryButtons();
  toast('已重做: ' + (history.label().undo || ''));
}
// ============ 场景库（SCN）：localStorage 多场景 + 改名/标签/检索/缩略图 ============
const SCENES_KEY = 'mechanica.scenes.v1';
const SCENES_CAP = 40;   // 缩略图 jpeg≈10KB/张，40 场景远在 5MB 配额内

function loadScenes() {
  try { return JSON.parse(localStorage.getItem(SCENES_KEY) || '[]'); } catch { return []; }
}
// O-004 存储诚实化：返回写入成败——调用方绝不允许在失败路径上 markSaved/报喜（A-04 假保存实锤）
function persistScenes(list) {
  try {
    localStorage.setItem(SCENES_KEY, JSON.stringify(list));
    return true;
  } catch {
    toast('场景库写入失败（存储空间不足或被禁用）——改动未持久化，建议立即导出 JSON 备份', 'err');
    return false;
  }
}

// 当前视口截图 → 160×90 jpeg 缩略图（编辑态才有意义；渲染后调用）
function snapshotThumb() {
  try {
    viewport.render();   // WebGL 默认 present 后清背缓冲：先重画一帧再取（同 btnSnapshot 的做法）
    const src = viewport.renderer.domElement;
    const cv = document.createElement('canvas');
    cv.width = 160; cv.height = 90;
    const g = cv.getContext('2d');
    // UI-595：全视口 cover 主体太小——取中央 62%（等效 1.6x 变焦）再 cover，四周留白收掉
    const Z = 0.62;
    const sx = src.width * (1 - Z) / 2, sy = src.height * (1 - Z) / 2;
    const sw = src.width * Z, sh = src.height * Z;
    const k = Math.max(cv.width / sw, cv.height / sh);
    const w = sw * k, h = sh * k;
    g.drawImage(src, sx, sy, sw, sh, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
    return cv.toDataURL('image/jpeg', 0.72);
  } catch { return null; }
}

// Agent 自动标签（用户点名「Agent 给它生成标签」）：从解析计划确定性派生——题型词+实体
// 中文标签+环境/假设关键词。不走 API，零成本可复算；入库/建场时落到 doc.tags。
const TAG_KIND_MAP = { astro: '天体', rotation: '转台', atwood: '阿特伍德', spring: '弹簧', hinge: '复摆' };
const TAG_ENV_WORDS = [['光滑', '光滑'], ['摩擦', '摩擦'], ['弹性碰撞', '弹性碰撞'], ['非弹性', '非弹性碰撞'], ['完全非弹性', '完全非弹性碰撞'], ['恢复系数', '恢复系数'], ['空气阻力', '空气阻力'], ['子弹', '子弹'], ['板块', '板块'], ['传送带', '传送带'], ['椭圆', '椭圆轨道']];
function deriveTagsFromPlan(plan) {
  const tags = [];
  const push = (t) => { if (t && !tags.includes(t) && tags.length < 6) tags.push(t); };
  if (plan.kind && TAG_KIND_MAP[plan.kind]) push(TAG_KIND_MAP[plan.kind]);
  const qt = String(plan.questionType || '');
  for (const w of ['斜面', '抛体', '平抛', '斜抛', '碰撞', '对撞', '动量', '反弹', '自由落体', '上传', '反冲', '滚动', '单摆', '转台', '引力', '轨道', '弹簧', '传送带', '追及']) {
    if (qt.includes(w)) push(w);
  }
  const typeLabels = { ramp: '斜面', sphere: '球', box: '方块', cylinder: '圆柱', celestial: '天体', conveyor: '传送带', pulley: '滑轮' };
  const types = [...new Set(plan.entities.map((e) => e.type))];
  for (const t of types) push(typeLabels[t]);
  const envAll = [plan.environment || '', ...(plan.assumptions || [])].join(' ');
  for (const [w, tag] of TAG_ENV_WORDS) if (envAll.includes(w)) push(tag);
  return tags;
}

// 保存入库：upsert（按 doc.sceneId 绑定）；未入库过→新条目。返回条目 id；写入失败返回 null（O-004）。
function saveToLibrary() {
  if(provisionalSceneInstall()){toast('请等建场自查完成后再保存');return;}
  if (mode !== 'edit') resetSim(true);   // 缩略图要编辑态画面：运行态保存先静默重置
  const previousId = doc.sceneId, previousSavedAt = doc.savedAt;
  if (!doc.sceneId) doc.sceneId = 'scn-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const list = loadScenes();
  const now = Date.now();
  const entry = {
    id: doc.sceneId,
    name: doc.name || '未命名场景',
    tags: [...(doc.tags || [])],
    thumb: snapshotThumb(),
    updatedAt: now,
    entityCount: doc.entities.length,
    source: (doc.meta && doc.meta.source) || 'user',
  };
  const i = list.findIndex((x) => x.id === entry.id);
  if (i >= 0) {
    entry.saveCount = (list[i].saveCount || 0) + 1;
    list[i] = { ...list[i], ...entry };
  } else {
    entry.saveCount = 1;
    list.unshift(entry);
  }
  const removed = list.splice(SCENES_CAP);
  const restoreSavedAt = () => {
    if (previousId === undefined) delete doc.sceneId; else doc.sceneId = previousId;
    if (previousSavedAt === undefined) delete doc.savedAt; else doc.savedAt = previousSavedAt;
  };
  // 场景库先拿到本次正文，再发布卡片并报成功；可刷新的会话槽是独立结果。
  // 写卡片失败时只回退本场景的正文，不触碰其他课件或清理已到上限的旧卡片。
  doc.savedAt = now;
  const body = serializeDoc(doc), snaps = loadSceneSnaps(), previousBody = snaps[entry.id];
  try {
    snaps[entry.id] = body;
    localStorage.setItem(SCENE_SNAPS_KEY, JSON.stringify(snaps));
  } catch {
    restoreSavedAt();
    toast('未存入场景库：正文写入失败。原存档未被替换，请导出当前课件的 JSON 备份。', 'err');
    return null;
  }
  if (!persistScenes(list)) {
    restoreSavedAt();
    try {
      const latest = loadSceneSnaps();
      if (latest[entry.id] === body) {
        if (previousBody === undefined) delete latest[entry.id]; else latest[entry.id] = previousBody;
        localStorage.setItem(SCENE_SNAPS_KEY, JSON.stringify(latest));
      }
    } catch {
      toast('场景库未能保存卡片，也未能恢复旧正文。请导出当前课件的 JSON 备份。', 'err');
    }
    return null;
  }
  if (removed.length) {
    saveSceneSnap();
    toast('场景库超上限，最旧的已让位：' + removed.map((x) => x.name).join('、'));
  }
  markSaved();
  const restored = autosave(true);
  if (restored && entry.name === '未命名场景') setTimeout(() => toast('提示：场景还叫「未命名场景」——顶部点一下名字即可改名'), 1900);
  const tagNote = entry.tags.length ? '，标签 ' + entry.tags.map((t) => '#' + t).join('') : '';
  if (!restored) toast(`「${entry.name}」已存入场景库，但刷新恢复未更新。请用「打开」从库里找回本版。`, 'warn');
  else toast(i >= 0 ? `已更新场景库：「${entry.name}」${tagNote}` : `已存入场景库：「${entry.name}」${tagNote}`);
  return entry.id;
}

// O-004：返回导出成败——序列化/Blob/下载任一环节失败如实 toast，调用方不得再无条件报喜
function exportSceneFile(d = doc) {
  if(playingQuestionSwitchInProgress?.cradlePreview&&d===doc){toast('不能导出尚未确认的建场预览');return;}
  try {
    const blob = new Blob([serializeDoc(d)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (d.name || '场景') + '.mechanica.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);   // 同步 revoke 有抢在下载启动前的风险（与 CSV 通道同口径）
    return true;
  } catch (e) {
    toast('导出失败：' + ((e && e.message) || '浏览器阻止了下载') + '——可改用场景库自动存档恢复', 'err');
    return false;
  }
}

// 相对时间（库卡片 meta 行）：刚刚 / N 分钟前 / N 小时前 / 昨天前 / M月D日
function relTime(ts) {
  const dt = Date.now() - ts;
  if (dt < 60e3) return '刚刚';
  if (dt < 3600e3) return Math.floor(dt / 60e3) + ' 分钟前';
  if (dt < 86400e3) return Math.floor(dt / 3600e3) + ' 小时前';
  if (dt < 7 * 86400e3) return Math.floor(dt / 86400e3) + ' 天前';
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

let libOpen = false, libQuery = '';
let libEditing = false;   // UI-606：行内改名/加标签输入进行中，跳过全量重建（否则输入被排序切换/自动刷新打断）
let libSort = (() => { try { return localStorage.getItem('mech.libSort') || 'recent'; } catch { return 'recent'; } })();   // 记住上次排序偏好
const LIB_SOURCE_LABEL = { user: '', agent: 'Agent', preset: '预置' };
function renderLibrary() {
  if (libEditing) return;
  const grid = $('libGrid');
  const q = libQuery.trim().toLowerCase();
  let list = loadScenes();
  if (q) list = list.filter((x) => x.name.toLowerCase().includes(q) || (x.tags || []).some((t) => t.toLowerCase().includes(q)));
  if (libSort === 'recent') list.sort((a, b) => b.updatedAt - a.updatedAt);
  else if (libSort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  else list.sort((a, b) => (b.entityCount || 0) - (a.entityCount || 0));
  const emptyEl = $('libEmpty');
  if (!list.length) {
    emptyEl.style.display = 'block';
    // UI-594：搜索无匹配不再误报「库里还没有场景」
    emptyEl.textContent = q ? `没有匹配「${libQuery.trim()}」的场景` : '库里还没有场景——布好场景后点「保存」入库（自动生成缩略图与标签）';
  } else {
    emptyEl.style.display = 'none';
  }
  grid.innerHTML = '';
  const curId = doc.sceneId;
  const firstHit = q ? 0 : -1;   // UI-601：搜索时首卡描边=回车目标（list 已按 q 过滤，首位即命中）
  list.forEach((sc, i) => {
    const card = document.createElement('div');
    card.className = 'lib-card' + (sc.id === curId ? ' on' : '') + (i === firstHit ? ' enter-hint' : '');
    const src = LIB_SOURCE_LABEL[sc.source] ? ` · ${LIB_SOURCE_LABEL[sc.source]}` : '';
    card.innerHTML = `
      ${sc.thumb ? `<img class="thumb" alt="" loading="lazy">` : `<div class="thumb" style="display:flex;align-items:center;justify-content:center;color:var(--faint);font-size: 11px">无缩略图</div>`}
      <div class="bd">
        <div class="nm" title="双击改名">${sc.id === curId ? '▶ ' : ''}</div>
        <div class="chips"></div>
        <div class="meta">${sc.entityCount || 0} 实体 · 存过 ${sc.saveCount || 1} 次 · ${relTime(sc.updatedAt)}${src}</div>
        <div class="ops">
          <button class="op-open">打开</button>
          <button class="op-dup" title="复制为一个新场景">副本</button>
          <button class="op-export" title="下载 JSON">导出</button>
          <button class="op-del danger" title="删除（需确认）">删除</button>
        </div>
      </div>`;
    card.ondblclick = (ev) => {
      if (ev.target.closest('button') || ev.target.closest('input') || ev.target.closest('.chips')) return;
      openScene();
    };
    const nm = card.querySelector('.nm');
    nm.appendChild(document.createTextNode(sc.name));
    const img = card.querySelector('img.thumb');
    if (img) { img.src = sc.thumb; img.title = '点击打开「' + sc.name + '」（双击卡片同）'; img.alt = `场景 ${sc.name} 缩略图`; }   // UI-600
    // 标签 chips：x 移除；+加标签（Enter 提交）
    const chips = card.querySelector('.chips');
    for (const t of sc.tags || []) {
      const c = document.createElement('span');
      c.className = 'chip-tag';
      c.textContent = '#' + t;
      const x = document.createElement('span');
      x.className = 'x';
      x.textContent = '×';
      x.title = '移除标签 ' + t;
      x.onclick = () => { sc.tags = sc.tags.filter((y) => y !== t); persistScenes(loadScenes().map((y) => (y.id === sc.id ? sc : y))); if (sc.id === curId) { doc.tags = [...sc.tags]; } renderLibrary(); };
      c.appendChild(x);
      chips.appendChild(c);
    }
    const add = document.createElement('button');
    add.className = 'chip-add';
    add.textContent = '+标签';
    add.title = '给这个场景加标签（Enter 提交）';
    add.onclick = () => {
      const inp = document.createElement('input');
      inp.placeholder = '标签名';
      libEditing = true;   // UI-606：加标签中冻结库重渲
      inp.style.cssText = 'width:64px;background:rgba(0,0,0,.3);border:1px solid rgba(217,164,65,.55);border-radius:2px;color:var(--text);font-size: 11px;padding:1px 4px';
      inp.onkeydown = (ev) => {
        if (ev.key === 'Enter') {
          const v = inp.value.trim().slice(0, 12);
          if (v && !(sc.tags || []).includes(v)) {
            sc.tags = [...(sc.tags || []), v];
            persistScenes(loadScenes().map((y) => (y.id === sc.id ? sc : y)));
            if (sc.id === curId) doc.tags = [...sc.tags];
          }
          libEditing = false;
          renderLibrary();
        } else if (ev.key === 'Escape') { libEditing = false; renderLibrary(); }
      };
      add.replaceWith(inp);
      inp.focus();
    };
    chips.appendChild(add);
    // 操作
    const openScene = () => {
      const full = loadScenes().find((x) => x.id === sc.id);
      const all = loadScenes();
      if (!all.find((x) => x.id === sc.id)) { toast('场景已不在库中'); renderLibrary(); return; }
      openSceneById(sc.id);
    };
    card.querySelector('.op-open').onclick = openScene;
    if (img) img.onclick = openScene;
    card.querySelector('.op-dup').onclick = () => {
      const nid = 'scn-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const all = loadScenes();
      const srcCard = all.find((x) => x.id === sc.id);
      all.unshift({ ...srcCard, id: nid, name: sc.name + ' 副本', updatedAt: Date.now() });
      persistScenes(all);
      toast(`已创建副本「${sc.name} 副本」`);
      renderLibrary();
    };
    card.querySelector('.op-export').onclick = async () => {
      // O-004 诚实化实锤修复：非当前场景的正文是该场景自己的 sceneSnap 快照（按 sceneId 存档），
      // 旧版错用「当前自动存档」——导出的其实是正在编辑的另一个场景，张冠李戴。
      if (sc.id === doc.sceneId) { exportSceneFile(doc); return; }
      const snap = loadSceneSnaps()[sc.id];
      if (!snap) {
        toast(`「${sc.name}」的正文快照缺失（旧条目或快照写入失败）——无法导出；先「打开」再重新保存即可恢复`, 'err');
        return;
      }
      try {
        const d = deserializeDoc(snap);
        exportSceneFile({ ...d, name: sc.name, sceneId: sc.id });
      } catch (e) {
        toast(`「${sc.name}」的正文快照已损坏，导出失败（${(e && e.message) || '解析错误'}）——先「打开」再重新保存`, 'err');
      }
    };
    const del = card.querySelector('.op-del');
    del.onclick = () => {
      if (del.dataset.armed) {
        persistScenes(loadScenes().filter((x) => x.id !== sc.id));
        if (sc.id === doc.sceneId) doc.sceneId = null;
        renderLibrary();
        toast(`已删除「${sc.name}」`);
      } else {
        del.dataset.armed = '1';
        del.textContent = '确认删?';
        setTimeout(() => { if (del.isConnected) { del.dataset.armed = ''; del.textContent = '删除'; } }, 2600);
      }
    };
    // 双击改名（行内输入）
    nm.ondblclick = () => {
      const inp = document.createElement('input');
      inp.value = sc.name;
      libEditing = true;   // UI-606：改名中冻结库重渲
      inp.onkeydown = (ev) => {
        if (ev.key === 'Enter') {
          const v = inp.value.trim().slice(0, 40) || sc.name;
          const all = loadScenes();
          const target = all.find((x) => x.id === sc.id);
          if (target) { target.name = v; persistScenes(all); }
          if (sc.id === curId) { doc.name = v; setSceneNameInput(v); }
          libEditing = false;
          renderLibrary();
        } else if (ev.key === 'Escape') { libEditing = false; renderLibrary(); }
      };
      inp.onblur = () => { libEditing = false; renderLibrary(); };
      nm.textContent = '';
      nm.appendChild(inp);
      inp.focus();
      inp.select();
    };
    grid.appendChild(card);
  });
}
function openSceneById(id) {
  // 库条目只存元数据；正文 = 当前正在编辑的同一场景（sceneId 绑定）→ 已经是它就不动；
  // 否则从场景库正文库（=各场景的自动存档快照）恢复：场景正文快照随每次 autosave 按 sceneId 存
  const snaps = loadSceneSnaps();
  const snap = snaps[id];
  if (snap) {
    applyDoc(deserializeDoc(snap), '打开场景');
    setSceneNameInput(doc.name);
    markSaved();
    closeLibrary();
    toast(`已打开「${doc.name}」（${doc.entities.length} 实体）`);
  } else if (id === doc.sceneId) {
    closeLibrary();
    toast('这就是当前场景');
  } else {
    toast('场景正文缺失（旧条目）——保留元数据，可删除');
  }
}
// 场景正文快照：sceneId → serializeDoc（autosave 时同步写，库的打开才有所指）
const SCENE_SNAPS_KEY = 'mechanica.scene-snaps.v1';
function loadSceneSnaps() {
  try { return JSON.parse(localStorage.getItem(SCENE_SNAPS_KEY) || '{}'); } catch { return {}; }
}
let _snapWarned = false;   // O-004：快照失败降级提示（每段失败 streak 一次，恢复后重新武装）
function saveSceneSnap() {
  if (provisionalSceneInstall() || !doc.sceneId) return true;
  try {
    const snaps = loadSceneSnaps();
    snaps[doc.sceneId] = serializeDoc(doc);
    // 快照库只保留现有场景条目引用的正文（条目删除后正文一并回收）
    const ids = new Set(loadScenes().map((x) => x.id));
    for (const k of Object.keys(snaps)) if (!ids.has(k)) delete snaps[k];
    localStorage.setItem(SCENE_SNAPS_KEY, JSON.stringify(snaps));
    _snapWarned = false;
    return true;
  } catch {
    // O-004：快照静默失败=库内正文与条目脱节（打开旧版/导出错版）——至少一次性降级提示
    if (!_snapWarned) {
      _snapWarned = true;
      toast('场景快照写入失败（存储不足？）——库内该场景正文可能不是最新，建议导出 JSON 备份', 'warn');
    }
    return false;
  }
}

let libOpener = null;   // UI-590：关库还焦点给打开者
function openLibrary() {
  libOpen = true;
  libOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  $('sceneLib').style.display = 'block';
  $('libSearch').value = libQuery;
  renderLibrary();
  $('libSearch').focus();
}
function closeLibrary() {
  libOpen = false;
  $('sceneLib').style.display = 'none';
  if (libOpener) { libOpener.focus(); libOpener = null; }
}
// UI-590：Tab 圈限在弹层内
$('sceneLib').addEventListener('keydown', (ev) => {
  if (ev.key !== 'Tab') return;
  const f = $('sceneLib').querySelectorAll('button, [href], input, select, [tabindex="0"]');
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
  else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
});

// 脏跟踪：任何 commitChange（=文档变了）→ 脏；保存/打开/新建入库动作 → 清
let dirtySinceSave = false;
function markDirty() {
  if (dirtySinceSave) return;
  dirtySinceSave = true;
  $('dirtyDot').style.display = 'inline-block';
  document.title = `● ${doc.name || '未命名场景'} · MECHANICA`;
}
function markSaved() {
  dirtySinceSave = false;
  lastSavedJson = serializeDoc(doc);
  $('dirtyDot').style.display = 'none';
  document.title = `MECHANICA · ${doc.name || '未命名场景'}`;
}

function saveFile() {
  if(provisionalSceneInstall()){toast('请等建场自查完成后再保存');return;}
  const bs = $('btnSave');
  bs.classList.remove('ok-flash');   // 失败不能继承紧邻上一次点击的成功闪烁
  const savedId = saveToLibrary();
  if (!savedId) return;
  // UI-501：图标钮不能 textContent 交换「已存」（会抹掉软盘图标且复原成空）——琥珀脉冲代替
  if (bs.querySelector('svg')) {
    bs.classList.remove('ok-flash');
    void bs.offsetWidth;   // 重启动画
    bs.classList.add('ok-flash');
    setTimeout(() => bs.classList.remove('ok-flash'), 900);
  } else {
    const prev = bs.textContent;
    bs.textContent = '已存';
    setTimeout(() => { bs.textContent = prev; }, 900);
  }
}
function openFile(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      applyDoc(deserializeDoc(String(r.result)), '打开场景');
      setSceneNameInput(doc.name);
      markSaved();
      autosave(); saveSceneSnap();
      toast(`场景已载入：「${doc.name}」（${doc.entities.length} 实体）——「保存」将继续更新它在库里的条目`);
    } catch (e) {
      toast('打开失败: ' + e.message);
    }
  };
  r.readAsText(file);
}

// ============ UI 绑定 ============
function bindUI() {
  $('btnNew').onclick = () => {
    if (curvesOn) setCurves(false);
    applyDoc(createEmptyDoc('未命名场景'), '新建');
    setSceneNameInput(doc.name);
    agentPatchRounds = 0;
    markSaved();
  };
  // 预置下拉单源化（MDL-41）：选项由 PRESETS 自动生成，消除 index.html 手写双份漂移；
  // 分组只做归类，未列出的预置自动落「更多」组
  const PRESET_GROUPS = [
    ['基础经典', ['incline', 'momentum', 'momentum2d', 'projectile', 'classic', 'celestial', 'spin', 'atwood', 'hingePend']],
    ['振动', ['pendulum', 'conical', 'vertCircle', 'springSHM', 'springVert', 'coupled', 'springGun']],
    ['碰撞', ['collLab', 'bulletBlock', 'newtonCradle', 'ballChain', 'bounceCompare', 'blockOnBlock']],
    ['抛体对照', ['galileoDrop', 'rangeAngles']],
    ['转动·摩擦', ['gyroscopePrecession', 'massivePulleyAtwood', 'compoundPendulumLab', 'leverTorqueLab', 'rollingInertiaRace', 'turntableDrop', 'rollRace', 'frictionLock', 'atwoodHeavy']],
    ['电磁', ['capacitorDeflectionLab', 'magneticMirrorLab', 'helicalMotionLab', 'exbDriftLab', 'velocitySelector', 'massSpectrometer', 'cyclotron', 'particleCollisionLab']],
    ['天体', ['binaryStar', 'threeBody']],
  ];
  const selPreset = $('selPreset');
  {
    const grouped = new Map(PRESET_GROUPS.map(([g]) => [g, []]));
    grouped.set('更多', []);
    for (const [id, p] of Object.entries(PRESETS)) {
      if (id === 'empty') continue;                       // 空场景走「新建」，不进下拉
      const g = PRESET_GROUPS.find(([, ids]) => ids.includes(id));
      grouped.get(g ? g[0] : '更多').push([id, p.label]);
    }
    const frag = document.createDocumentFragment();
    const ph = document.createElement('option');
    ph.value = ''; ph.textContent = '预置场景';
    frag.appendChild(ph);
    for (const [g, items] of grouped) {
      if (!items.length) continue;
      const og = document.createElement('optgroup');
      og.label = g;
      for (const [id, label] of items) {
        const o = document.createElement('option');
        o.value = id; o.textContent = label;
        o.title = (PRESETS[id] && PRESETS[id].desc) || label;   // 悬停预览这个预置讲什么
        og.appendChild(o);
      }
      frag.appendChild(og);
    }
    selPreset.innerHTML = '';
    selPreset.appendChild(frag);
  }
  // UI-512：Windows Chrome 关闭态下拉方向键每移一项就触发 change=连续 applyDoc 重建世界。
  // 关闭态方向键只移高亮不载入（弹层打开时按键被弹层吞掉，不会进到这里）；Enter 开弹层原生可用
  $('selPreset').onkeydown = (ev) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    ev.preventDefault();
    const sel = ev.target;
    const opts = sel.options;
    const dir = ev.key === 'ArrowDown' ? 1 : -1;
    let i = sel.selectedIndex + dir;
    while (i >= 0 && i < opts.length && opts[i].disabled) i += dir;
    if (i < 0 || i >= opts.length) return;
    sel.selectedIndex = i;
    if (opts[i].title) sel.title = opts[i].title;
  };
  $('selPreset').onchange = (e) => {
    const picked = e.target.value;
    e.target.value = '';   // 立刻回占位：同一条预置可反复重选（否则选同项不再触发 change）
    if (!picked) return;
    applyDoc(getPreset(picked), '载入预置', { presetId: picked });
    flyPresetCamera(picked);
    markSaved();
    setSceneNameInput(doc.name);
    if (picked === 'momentum') { setVectors(true); setCons(true); }   // 教学默认开叠加层
    if (picked === 'celestial') { setTrails(true); setCons(true); }
    if (picked === 'spin') { setVectors(true); setTrails(true); setCons(true); }
    if (picked === 'classic') { setVectors(true); setTrails(true); setCons(true); }
    if (picked === 'atwood') {
      setVectors(true); setCons(true);
      const pl = doc.entities.find((x) => x.type === 'pulley');   // 滑轮在 y=3，载入后聚焦
      if (pl && runtime.binds.has(pl.id)) viewport.focus(runtime.binds.get(pl.id).mesh);
    }
    // R2 新预置的教学默认叠加层：振动/轨道类开轨迹+守恒，碰撞类开矢量+守恒
    if (/^(pendulum|conical|vertCircle|springSHM|springVert|coupled|galileoDrop|rangeAngles|bounceCompare|binaryStar|threeBody|ballChain|newtonCradle)$/.test(picked)) { setTrails(true); setCons(true); }
    if (picked === 'capacitorDeflectionLab' || picked === 'rutherfordScatteringLab' || picked === 'particleCollisionLab' || picked === 'magneticMirrorLab' || picked === 'helicalMotionLab' || picked === 'exbDriftLab' || picked === 'velocitySelector' || picked === 'massSpectrometer' || picked === 'cyclotron' || picked === 'compoundPendulumLab' || picked === 'leverTorqueLab' || picked === 'massivePulleyAtwood' || picked === 'gyroscopePrecession' || picked === 'rollingInertiaRace' || picked === 'rollRace' || picked === 'turntableDrop' || picked === 'torsionPendulum' || picked === 'flywheelBrake') {
      setTrails(true);   // O-007/R10：束线偏转/半圆半径/复摆角测量对照必须默认可见
      if (picked === 'capacitorDeflectionLab' || picked === 'rutherfordScatteringLab' || picked === 'particleCollisionLab' || picked === 'magneticMirrorLab' || picked === 'helicalMotionLab' || picked === 'exbDriftLab') setVectors(true);   // 电磁分解/漂移教学切片默认显示矢量标注
      $('explainGrp').style.display = 'block';   // 内置电磁预置同样有确定性解释器，不能把 CTA 藏到空 Agent 流程后面
      setCopilotSeg('direct');
    }
    if (rotationVizPlan && rotationVizPlan.active) {
      // 转动教学预置低噪声自动启用：矢量层开；角量页签只在该类预置出现，普通平动场景不变。
      setRotVectors(true, { silent: true });
      curveAutoRotation = !curvesOn;
      setCurves(true);
      setCurveMode('rotation');
    }
    if (/^(collLab|bulletBlock|blockOnBlock)$/.test(picked)) { setVectors(true); setCons(true); }
  };
  $('btnSave').onclick = saveFile;
  $('btnUndo').onclick = undo;
  $('btnRedo').onclick = redo;

  $('btnModeMove').onclick = () => setGizmoMode('translate');
  $('btnModeRotate').onclick = () => setGizmoMode('rotate');
  $('btnModeScale').onclick = () => setGizmoMode('scale');
  $('btnOrtho').onclick = () => {
    const proj = viewport.toggleProjection();
    $('btnOrtho').classList.toggle('hot', proj === 'ortho');
  };
  // 网格显隐（截图/近景演示时不想要背景格）——偏好记忆
  {
    let gridOn = true;
    try { gridOn = localStorage.getItem('mech.grid') !== '0'; } catch { /* 隐私模式默认开 */ }
    const btnGrid = $('btnGrid');
    btnGrid.classList.toggle('hot', gridOn);
    viewport.setGridVisible(gridOn);
    btnGrid.onclick = () => {
      gridOn = !gridOn;
      viewport.setGridVisible(gridOn);
      btnGrid.classList.toggle('hot', gridOn);
      updateScaleReadout();   // UI-604：网格关了读数别再写「1 格 = N m」失真信息
      try { localStorage.setItem('mech.grid', gridOn ? '1' : '0'); } catch { /* 静默 */ }
    };
  }
  $('btnFrameRec').onclick = () => toggleFrameRec();   // 重复 ID 修复：btnRec 是顶栏 WebM 录屏（p47 锁定），帧序列归 btnFrameRec
  $('btnReplay').onclick = () => startReplay();
  // 回放时间轴：拖动中暂停自动推进、松手继续（拖动即逐帧 scrub）
  {
    const bar = $('replayBar');
    bar.addEventListener('input', () => {
      if (!replaying) return;
      scrubbing = true;
      replayIdx = Math.min(+bar.value, runtime.frames.length - 1);
      runtime.applyFrame(replayIdx);
      syncAtwoodRopes();
      updateReplayFrameReadout();   // UI-567：拖动逐帧也有读数
      viewport.markDirty();
    });
    bar.addEventListener('change', () => { scrubbing = false; _replayAcc = 0; });
  }
  $('btnBoxSel').onclick = () => {
    if (mode !== 'edit') { toast('框选仅编辑态可用'); return; }
    const on = !viewport.boxSelectMode;
    viewport.setBoxSelect(on);
    $('btnBoxSel').classList.toggle('hot', on);
  };
  $('btnSnap').onclick = () => cycleSnap();
  // UI-508：视角切换瞬时脉冲反馈（不改布局，hot 样式一闪）
  const viewPulse = (btn, fn) => () => {
    fn();
    btn.classList.add('hot');
    setTimeout(() => btn.classList.remove('hot'), 160);
  };
  // O-002/A-07：程序化视角/聚焦也是用户相机意图——统一登记接管，导演不再抢镜；
  // 「⏯ 恢复导演」按钮（#btnResumeDir，动态挂载于 stage）是唯一归还入口。
  const userCam = (fn) => () => { viewport.markUserCamOverride(); fn(); updateResumeDirBtn(); };
  $('btnViewReset').onclick = viewPulse($('btnViewReset'), userCam(() => viewport.resetView()));
  $('btnViewTop').onclick = viewPulse($('btnViewTop'), userCam(() => viewport.setViewPreset('top')));
  $('btnViewFront').onclick = viewPulse($('btnViewFront'), userCam(() => viewport.setViewPreset('front')));
  $('btnViewSide').onclick = viewPulse($('btnViewSide'), userCam(() => viewport.setViewPreset('side')));
  $('btnFocus').onclick = userCam(() => viewport.focusOn(selectedId ? runtime.binds.get(selectedId).mesh : null));
  // R6-F3：Home 键移除后全景取景的 UI 入口（双击=全部实体入画；单击聚焦不变）
  $('btnFocus').ondblclick = () => { viewport.markUserCamOverride(); viewport.focusScene(); updateResumeDirBtn(); toast('全景取景'); };
  // U-FLY 自由漫游：按钮切换，状态回写热态
  $('btnFly').onclick = () => viewport.setFlyMode(!(viewport._fly && viewport._fly.on));   // 常驻热态由 onFlyChange 管（viewPulse 的 160ms 移除会打架）
  viewport.onFlyChange = (on) => {
    $('btnFly').classList.toggle('hot', on);
    if (on) { viewport.markUserCamOverride(); updateResumeDirBtn(); }   // O-002/A-07：漫游=接管
    if (!on) syncGizmoVisibility();
    toast(on ? '漫游：WASD 平移 / Q E 升降 / 拖拽转视角 / Esc 退出' : '已回到轨道视角');
  };
  $('btnToggleBuild').onclick = () => setBuildMode(!buildModeOn);
  $('btnCinema').onclick = () => setCinemaMode();
  $('btnExitCinema').onclick = () => setCinemaMode(false);
  $('btnSimMore').onclick = (ev) => {
    ev.stopPropagation();
    const open = document.body.classList.toggle('sim-more-open');
    $('btnSimMore').classList.toggle('hot', open);
  };
  const launchStarterLesson = (presetId, opts = {}) => {
    if (document.body.classList.contains('cinema-mode')) setCinemaMode(false);
    applyDoc(getPreset(presetId), '课堂示范课：' + presetId, { presetId });
    flyPresetCamera(presetId);
    setVectors(!!opts.vectors);
    setForces(!!opts.forces);
    viewport.setForceDecompose(!!opts.decompose);
    if ($('btnDecompose')) $('btnDecompose').classList.toggle('hot', !!opts.decompose);
    updateVecLegend();
    setCons(!!opts.cons);
    setTrails(!!opts.trails);
    setStrobe(!!opts.strobe);
    setCurves(!!opts.curves);
    if (opts.curves && opts.curveEnergy) $('curveTabEnergy')?.click();
    setCopilotSeg('direct');
    toast(opts.msg || '示范课已就绪：点击「AI 边演边讲」或「逐点定格讲课」立即开讲');
  };
  $('btnLessonCoupled').onclick = () => launchStarterLesson('coupled', {
    vectors: true, cons: true, curves: true, curveEnergy: true,
    msg: '耦合双振子已就绪：已开启速度矢量、守恒读数与实时能量曲线',
  });
  $('btnLessonIncline').onclick = () => launchStarterLesson('incline', {
    vectors: true, forces: true, decompose: true,
    msg: '斜面受力分解课已就绪：重力正交分解矢量与先猜后验思辨题已展开',
  });
  $('btnLessonAtwood').onclick = () => launchStarterLesson('atwoodHeavy', {
    forces: true, cons: true,
    msg: '阿特伍德连接体课已就绪：左下角实时显示理论与实测张力 T、加速度 a',
  });
  $('btnLessonCradle').onclick = () => launchStarterLesson('newtonCradle', {
    vectors: true, cons: true,
    msg: '牛顿摆动量链已就绪：点击「AI 边演边讲」观察碰撞定格与脉冲传递',
  });
  if ($('btnCollapseSolver')) {
    $('btnCollapseSolver').onclick = () => {
      const col = document.body.classList.toggle('solver-collapsed');
      $('btnCollapseSolver').textContent = col ? '›' : '‹';
      if (viewport) viewport.markDirty();
    };
  }
  $('btnMoreTools').onclick = (ev) => { ev.stopPropagation(); toggleMoreTools(); };
  document.addEventListener('pointerdown', (ev) => {
    const pop = $('moreToolsPop');
    if (pop && pop.classList.contains('on') && !pop.contains(ev.target) && !$('btnMoreTools').contains(ev.target)) {
      toggleMoreTools(false);
    }
    if (document.body.classList.contains('sim-more-open') && !$('btnSimMore').contains(ev.target) && !ev.target.closest('.sgroup-aux')) {
      document.body.classList.remove('sim-more-open');
      $('btnSimMore').classList.remove('hot');
    }
  });
  // R6-F5 内置录屏：REC 切换——主视口 + Agent 字幕 + 原题图角标 合成为 WebM 下载
  $('btnRec').onclick = async () => {
    if (recorder.active) {
      const blob = await recorder.stop();
      if (blob && blob.size > 1024) {
        const name = recorder.saveBlob(blob);
        toast(`录像已保存 ${name}（${(blob.size / 1048576).toFixed(1)} MB）`);
      } else toast('录像为空（时长过短或编码不可用）', true);
      $('btnRec').classList.remove('rec');
      return;
    }
    const r = recorder.start(viewport.renderer.domElement);
    if (!r.ok) { toast(r.reason === 'busy' ? '已在录制中' : '此浏览器不支持内置录屏（需 MediaRecorder/WebM）', true); return; }
    recorder.caption('开始录屏');
    $('btnRec').classList.add('rec');
    toast('开始录屏：再点一次结束并自动下载 WebM');
  };
  // R6-F3：B 键移除后子弹时间的 UI 入口（simbar 开关钮）
  {
    const bb = $('btnBpt');
    if (bb) {
      const syncBpt = () => bb.classList.toggle('hot', autoBPT);
      bb.onclick = () => {
        autoBPT = !autoBPT;
        syncBpt();
        toast(autoBPT ? '自动子弹时间开：强碰撞自动 0.25x 慢放' : '自动子弹时间关');
      };
      syncBpt();
    }
  }

  $('btnPlay').onclick = play;
  $('btnPause').onclick = pauseToggle;
  $('btnStep').onclick = stepOnce;
  $('btnReset').onclick = restartClassroomRun;
  $('selSpeed').onchange = (e) => { setSpeed(parseFloat(e.target.value) || 1); };
  $('btnVectors').onclick = () => setVectors(!vectorsOn);
  $('btnFieldLines').onclick = () => setFieldLines(!fieldLinesOn);
  $('btnEquipotential').onclick = () => setEquipotential(!equipotentialOn);
  $('btnRotVectors').onclick = () => setRotVectors(!rotVecOn);
  $('btnForces').onclick = () => setForces(!forcesOn);
  $('btnDecompose').onclick = () => {
    if (!forcesOn) { toast('先开启"受力"再切换分解'); return; }
    viewport.setForceDecompose(!viewport.decompose);
    $('btnDecompose').classList.toggle('hot', viewport.decompose);
    updateVecLegend();
  };
  $('btnTrails').onclick = () => setTrails(!trailsOn);
  $('btnStrobe').onclick = () => setStrobe(!strobeOn);
  $('btnStepHold').onclick = () => {
    stepHoldMode = !stepHoldMode;
    $('btnStepHold').classList.toggle('hot', stepHoldMode);
    $('btnStepHold').setAttribute('aria-pressed', String(stepHoldMode));
    if (!stepHoldMode && _teachHolding) resumeFromTeachHold();
    toast(stepHoldMode ? '已开启逐点定格：每个讲解要点将保持暂停，等您讲完点继续' : '已切回自动节奏定格（短暂停后自动续播）');
  };
  $('btnClearBaseline').onclick = () => { clearBaselineRun(); toast('已清除对照基准轨迹'); };
  $('btnCurves').onclick = () => { curveAutoRotation = false; setCurves(!curvesOn); };
  $('curveTabMotion').onclick = () => {
    const cp = $('curvePanel'); if (cp) cp.classList.remove('folded');
    const bf = $('btnCurveFold'); if (bf) bf.textContent = '收起';
    setCurveMode('motion');
  };
  $('curveTabEnergy').onclick = () => {
    const cp = $('curvePanel'); if (cp) cp.classList.remove('folded');
    const bf = $('btnCurveFold'); if (bf) bf.textContent = '收起';
    setCurveMode('energy');
  };
  if ($('curveTabRotation')) $('curveTabRotation').onclick = () => {
    const cp = $('curvePanel'); if (cp) cp.classList.remove('folded');
    const bf = $('btnCurveFold'); if (bf) bf.textContent = '收起';
    if (rotationVizPlan && rotationVizPlan.active) setCurveMode('rotation');
    else toast('当前场景没有转动角量通道');
  };
  $('btnCurveCSV').onclick = exportRecoilCurveCSV;
  $('btnPhotogateCSV').onclick = exportPhotogateCSV;
  if ($('btnCurveFold')) {
    $('btnCurveFold').onclick = () => {
      const cp = $('curvePanel');
      if (!cp) return;
      const folded = cp.classList.toggle('folded');
      $('btnCurveFold').textContent = folded ? '展开' : '收起';
    };
  }
  if ($('segBuild')) $('segBuild').onclick = () => setCopilotSeg('build');
  if ($('segDirect')) $('segDirect').onclick = () => setCopilotSeg('direct');
  if ($('segTutor')) $('segTutor').onclick = () => setCopilotSeg('tutor');
  if ($('btnToggleInputFold')) {
    $('btnToggleInputFold').onclick = () => {
      const ig = $('inputGrp');
      if (!ig) return;
      const locked = ig.classList.toggle('compact-locked');
      $('btnToggleInputFold').textContent = locked ? '展开题源' : '收起题源';
    };
  }
  $('curveCanvas').addEventListener('mousemove', onCurveHover);
  $('curveCanvas').addEventListener('mouseleave', () => {
    _curveHoverIdx = -1;
    const tip = $('curveTip');
    if (tip) tip.style.display = 'none';
    if (curvesOn) drawCurves();
  });
  $('btnCons').onclick = () => setCons(!consOn);
  $('btnPerf').onclick = () => setPerfHud(!perfHudOn);
  $('btnSound').onclick = () => { sound.unlock(); setSound(sound.muted); };
  setSound(!sound.muted);
  $('btnShake').onclick = () => setShake(!(juice && juice.shakeOn));
  // 视口截图（PNG）：preserveDrawingBuffer 未开时必须当场渲染一帧再取——渲染即得，不依赖脏区状态
  $('btnSnapshot').onclick = () => {
    viewport.render();   // 当场出一帧（preserveDrawingBuffer 未开，取前必须现渲）
    const url = viewport.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.name || '场景'}-${new Date().toISOString().slice(5, 16).replace('T', '_')}.png`;
    a.click();
    toast('已保存视口截图（下载）');
  };

  $('sceneName').onchange = (e) => { doc.name = e.target.value || '未命名场景'; e.target.value = doc.name; e.target.title = doc.name; autosave(); markDirty(); };   // UI-503 title 同步
  // 改名体验（SCN）：聚焦全选（改名高频，双击手选太磨）；Esc 还原未提交改动；空名回落原名
  $('sceneName').onfocus = (e) => { e.target.dataset.prev = e.target.value; requestAnimationFrame(() => e.target.select()); };
  $('sceneName').onkeydown = (e) => {
    if (e.key === 'Escape') { e.target.value = e.target.dataset.prev || doc.name; e.target.blur(); }
    if (e.key === 'Enter') e.target.blur();   // 回车=提交改名
  };
  $('sceneName').onblur = (e) => { if (e.target.value.trim() === '') e.target.value = doc.name; };
  $('helpOverlay').addEventListener('keydown', (ev) => {   // UI-589：Tab 圈限在弹层内
    if (ev.key !== 'Tab') return;
    const focusables = $('helpOverlay').querySelectorAll('button, [href], input, [tabindex="0"]');
    if (!focusables.length) { ev.preventDefault(); return; }
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  });
  $('dirtyDot').style.cursor = 'pointer';
  $('dirtyDot').onclick = () => saveFile();   // 点脏点=顺手保存（所见即所按）
  $('dirtyDot').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); saveFile(); } };   // UI-505 键盘可达
  $('btnHelpQuick').onclick = () => toggleHelp();

  const osb = document.getElementById('outlineSearch');
  if (osb) {
    osb.oninput = (e) => { outlineQuery = e.target.value; renderOutline(); };
    osb.onkeydown = (e) => {   // UI-603：对齐目录框——Esc 清词，空词再冒泡
      if (e.key === 'Escape' && osb.value) { e.stopPropagation(); osb.value = ''; outlineQuery = ''; renderOutline(); }
    };
  }
  $('catalogSearch').oninput = (e) => {
    catalogFilter = e.target.value;
    const pos = e.target.selectionStart;
    renderCatalog();
    const inp = $('catalogSearch');
    inp.value = catalogFilter;
    inp.setSelectionRange(pos, pos);
  };
  $('catalogSearch').onkeydown = (e) => {
    if (e.key === 'Enter' && catalogFilter.trim()) {
      // 放置第一个命中卡片（点目录行同一条链）；Shift+Enter=收藏它
      const first = $('catalogList').querySelector('.comp-item');
      if (first) {
        first.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
        first.click();
        e.target.blur();
      }
    }
  };
  $('tabInspector').onclick = () => selectTab('inspector');
  $('tabAgent').onclick = () => selectTab('agent');
  bindAgentPanel();

  // 「打开」唯一入口=场景库（文件导入走库内「导入文件」）
  $('btnOpen').onclick = () => openLibrary();
  // 场景库弹层内交互（SCN）
  $('libClose').onclick = closeLibrary;
  $('sceneLib').addEventListener('mousedown', (ev) => { if (ev.target === $('sceneLib')) closeLibrary(); });
  $('libSearch').oninput = (e) => { libQuery = e.target.value; renderLibrary(); };
  $('libSearch').onkeydown = (ev) => {
    if (ev.key === 'Enter') {
      const first = $('libGrid').querySelector('.lib-card .op-open');
      if (first) first.click();
      else toast('没有匹配的场景');
    } else if (ev.key === 'Escape') {
      // 两段式：有词先清词，空词才关库（手滑 Esc 不丢检索语境）
      if ($('libSearch').value) { $('libSearch').value = ''; libQuery = ''; renderLibrary(); }
      else closeLibrary();
    }
  };
  $('libSort').title = '排序方式（偏好会记住）';
  $('libSort').onchange = (e) => { libSort = e.target.value; try { localStorage.setItem('mech.libSort', libSort); } catch { /* 隐私模式 */ } renderLibrary(); };
  $('libExportCurrent').title = '把当前场景下载为 JSON 文件（与库条目无关，随时可用）';
  $('libExportCurrent').onclick = () => { if (exportSceneFile()) toast('已导出当前场景 JSON：' + (doc.name || '未命名场景')); };   // O-004：失败时不报喜（exportSceneFile 自带失败 toast）
  {
    const lfi = document.createElement('input');
    lfi.type = 'file'; lfi.accept = '.json,application/json'; lfi.style.display = 'none';
    lfi.onchange = () => { if (lfi.files[0]) openFile(lfi.files[0]); lfi.value = ''; };
    document.body.appendChild(lfi);
    $('libImport').onclick = () => lfi.click();
  }

  window.addEventListener('keydown', onKey);
  // 滚轮误触防护（FEEL-1）：聚焦 number 输入后滑动滚轮会悄悄改值，教学场景高频误操作
  document.addEventListener('wheel', (ev) => {
    const t = ev.target;
    if (t && t.tagName === 'INPUT' && t.type === 'number') ev.preventDefault();
  }, { passive: false });

  renderCatalog();
  refreshHistoryButtons();
}

// ============ 吸附类型（gizmo 释放时修正位置） ============
let snapMode = 'grid';   // off | grid | endpoint | surface | center
const SNAP_SEQ = ['off', 'grid', 'endpoint', 'surface', 'center'];
const SNAP_LABEL = { off: '吸附:关', grid: '吸附:网格', endpoint: '吸附:端点', surface: '吸附:表面', center: '吸附:中心' };

function cycleSnap() {
  snapMode = SNAP_SEQ[(SNAP_SEQ.indexOf(snapMode) + 1) % SNAP_SEQ.length];
  viewport.setSnap(snapMode === 'grid');
  viewport.setGhostSnapMode(snapMode);   // ghost 跟随联动同一吸附档位
  const btn = $('btnSnap');
  btn.classList.toggle('hot', snapMode !== 'off');
  setBtnText('btnSnap', SNAP_LABEL[snapMode]);
  toast(SNAP_LABEL[snapMode] + '（拖动 gizmo 释放时生效）');
}

function applySnapToMesh(mesh) {
  if (snapMode === 'off' || !mesh) return;
  const p = mesh.position;
  const others = [];
  for (const [id, b] of runtime.binds) {
    if (id === selectedId || !b.mesh) continue;
    others.push({ pos: b.mesh.position, mesh: b.mesh, id });
  }
  if (snapMode === 'endpoint') {
    let best = null, bd = 0.0625;   // 0.25m 平方
    for (const o of others) {
      const box = new THREE.Box3().setFromObject(o.mesh);
      for (const cx of [box.min.x, box.max.x]) for (const cy of [box.min.y, box.max.y]) for (const cz of [box.min.z, box.max.z]) {
        const d = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
        if (d < bd) { bd = d; best = [cx, cy, cz]; }
      }
    }
    if (best) p.set(best[0], best[1], best[2]);
  } else if (snapMode === 'surface') {
    let bestTop = null;
    for (const o of others) {
      const box = new THREE.Box3().setFromObject(o.mesh);
      if (p.x >= box.min.x - 0.05 && p.x <= box.max.x + 0.05 && p.z >= box.min.z - 0.05 && p.z <= box.max.z + 0.05) {
        if (box.max.y <= p.y + 0.05 && (bestTop === null || box.max.y > bestTop)) bestTop = box.max.y;
      }
    }
    if (bestTop !== null) p.y = bestTop + meshHalfHeight(mesh);
  } else if (snapMode === 'center') {
    let best = null, bd = 0.09;   // 0.3m 平方
    for (const o of others) {
      const d = (p.x - o.pos.x) ** 2 + (p.z - o.pos.z) ** 2;
      if (d < bd) { bd = d; best = o.pos; }
    }
    if (best) { p.x = best.x; p.z = best.z; }
  }
}

function meshHalfHeight(mesh) {
  const box = new THREE.Box3().setFromObject(mesh);
  return Math.max((box.max.y - box.min.y) / 2, 0.01);
}

function setGizmoMode(m) {
  if (mode === 'run') return;
  if (!buildModeOn) setBuildMode(true);
  viewport.setGizmoMode(m);
  $('btnModeMove').classList.toggle('hot', m === 'translate');
  $('btnModeRotate').classList.toggle('hot', m === 'rotate');
  $('btnModeScale').classList.toggle('hot', m === 'scale');
}

function onKey(e) {
  const tag = (e.target && e.target.tagName) || '';
  if (!appReady) { _scheduleNextTick(0); return; }
  // 保存/打开是全局应急键：在输入框里打字时也要能用（改完名直接 Ctrl+S 顺手存）
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'o')) {
    e.preventDefault();
    if (e.key.toLowerCase() === 's') saveFile(); else openLibrary();
    return;
  }
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (k === 'y') { e.preventDefault(); redo(); }
    else if (k === 's') { e.preventDefault(); saveFile(); }
    else if (k === 'o') { e.preventDefault(); openLibrary(); }
    else if (k === 'd') { e.preventDefault(); if (selectedId) opDuplicate(selectedId); }
    return;
  }
  if (e.key === '?' || e.key === 'F1') {
    e.preventDefault();
    toggleHelp();   // UI-616：F1 同 ?（教学演示时投影上直接按 F1）
    return;
  }
  if (e.code === 'Escape') {
    if ($('moreToolsPop') && $('moreToolsPop').classList.contains('on')) { toggleMoreTools(false); return; }
    if (document.body.classList.contains('erropen')) { hideErr(); return; }   // UI-615：错误条进 Esc 关闭链（最先；判定走类，inline display 初始是空串不可靠）
    if (libOpen) { closeLibrary(); return; }
    if (document.activeElement === $('catalogSearch') && catalogFilter) { $('catalogSearch').value = ''; catalogFilter = ''; renderCatalog(); return; }
    if (viewport.cancelDirectDrag && viewport.cancelDirectDrag()) return;   // 直拖 Esc 与 gizmo Esc 同语义：回起点、不提交
    if (viewport.gizmo.dragging) { viewport.gizmo.reset(); viewport.markDirty(); return; }   // FZ-57：拖错当场 Esc 弹回，不产生提交
    const help = $('helpOverlay');
    if (help.classList.contains('on')) { toggleHelp(); return; }
    if (viewport.boxSelectMode) { viewport.setBoxSelect(false); $('btnBoxSel').classList.remove('hot'); return; }
    viewport.hideGhost();
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    const hold = playbackWaitReason();
    if (hold) { toast(hold); return; }
    if (e.shiftKey) { if (mode === 'run' && !paused) toggleSlowmo(); }
    else mode === 'run' ? pauseToggle() : play();
    // FX-557：键盘触发与鼠标点击同款按钮反馈（100ms 脉冲——盲操作也能看见状态切了）
    {
      const btn = mode === 'run' && !paused ? $('btnPause') : $('btnPlay');
      if (btn) { btn.classList.add('ok-flash'); setTimeout(() => btn.classList.remove('ok-flash'), 100); }
    }
  }
  else if (e.key === '-' || e.key === '_') { e.preventDefault(); speedStep(-1); }
  else if (e.key === '=' || e.key === '+') { e.preventDefault(); speedStep(1); }
  else if (e.code === 'Period') {
    const hold = playbackWaitReason();
    if (hold) { e.preventDefault(); toast(hold); return; }
    // FEEL-17/112 收编：`.` 单步——运行暂停态直接推进；编辑态与单步按钮同语义
    if (mode !== 'run' || paused) { e.preventDefault(); stepOnce(); }
  }
  else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {   // FZ-2：ghost 放置预览旋转
    if (viewport.ghostState().visible) {
      e.preventDefault();
      viewport.ghostRotate((e.code === 'BracketRight' ? 1 : -1) * (e.shiftKey ? 90 : 15));
    }
  }
  // R6-F3 快捷键收缩：删除 1/2/3 倍率档(selSpeed 下拉与 -/= 已覆盖)、W/E(gizmo 模式按钮
  // 已有)、F(聚焦按钮+双击实体已有)、Home(改为 btnFocus 双击)、B(子弹时间改 simbar 开关
  // 钮)、P(图钉改检查器运行态按钮)。功能全保留——只收敛隐蔽快捷键,发现性走 UI。
  else if (e.code === 'KeyR') restartClassroomRun();
  else if (e.code === 'Delete' || e.code === 'Backspace') {
    if (mode === 'run' && selectedId) {
      // 运行态删除（PL-12）：只拆运行时，重置回初始文档；有关联约束的体拒绝
      if (runtime.removeLive(selectedId)) {
        selectedIds = selectedIds.filter((x) => x !== selectedId);
        selectedId = selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
        viewport.setHighlights(selectedIds);
        toast('已从运行中移除（重置后恢复）');
      } else {
        toast('该实体有绳/弹簧/约束关联，运行中不可移除（可暂停后在编辑态删）');
      }
      return;
    }
    if (selectedId) opRemoveEntity(selectedId);
  }
  else if (e.code.startsWith('Arrow') && selectedId && mode === 'edit') {
    // 方向键微调（FEEL-4）：0.1m 步进，Shift=1m；写回文档走 undo 主通道
    const step = e.shiftKey ? 1 : 0.1;
    const bind = runtime.binds.get(selectedId);
    const ent = getEntity(doc, selectedId);
    if (!bind || !ent) return;
    e.preventDefault();
    const p = bind.mesh.position;
    const cand = [p.x, p.y, p.z];
    if (e.code === 'ArrowLeft') cand[0] -= step;
    else if (e.code === 'ArrowRight') cand[0] += step;
    else if (e.code === 'ArrowUp') cand[2] -= step;
    else if (e.code === 'ArrowDown') cand[2] += step;
    // 放置防穿模的挪动延伸：微调只拦「加深穿透」——允许朝逃逸方向挪出
    const curN = entityPoseBlocked(selectedId, [p.x, p.y, p.z]);
    const candN = entityPoseBlocked(selectedId, cand);
    if (candN > 0 && candN >= curN) { toast(candN >= curN && curN > 0 ? '不能加深穿透：前方与现有物体重叠' : '不能穿模：前方与现有物体重叠'); return; }
    p.set(cand[0], cand[1], cand[2]);
    viewport.applyGizmoToEntity(ent);
    syncFieldRegionTransform(ent, 'translate');
    rebuildAll();
    commitChange('微调 ' + ent.name);
    renderInspector();
  }
}

// ============ 左侧目录 / 大纲 ============
function addCatalogRow(box, c, faved = false) {
  const row = document.createElement('div');
  row.className = 'comp-item';
  row.innerHTML = `<div class="thumbbox"><img class="thumb" alt=""><span class="fav" title="收藏/取消收藏"></span><span class="plus">+</span></div><span class="nm"></span>`;
  {
    const d = c.defaults && c.defaults.params ? c.defaults.params : {};
    const parts = Object.entries(d).slice(0, 3).map(([k, v]) => `${k} ${v}`);
    row.title = `${c.label}——${c.desc || ''}${parts.length ? `（默认：${parts.join(' · ')}）` : ''}`;
  }
  // 缩略图：按组件真实几何离屏渲染（失败时隐藏 img，卡片退化为纯文字）
  const url = renderThumb(registry.getComponent(c.id), M);
  const img = row.querySelector('.thumb');
  if (url) img.src = url; else img.style.display = 'none';
  const fav = row.querySelector('.fav');
  fav.textContent = faved ? '★' : '☆';   // 未收藏只在悬停显形：裸「收」字读作裁断徽标（视觉门 agent/scene 取证）
  fav.classList.toggle('on', faved);
  fav.style.color = faved ? 'var(--accent-hi)' : '';
  fav.onclick = (ev) => { ev.stopPropagation(); toggleFavorite(c.id); };
  row.querySelector('.nm').textContent = c.label;
  // 兼容性提示（Goal 第六章目录条文）：物理行为/放置要求进 tooltip + 两实体类徽标（压缩略图右下角）
  {
    const dp = c.defaults && c.defaults.params ? c.defaults.params : {};
    const parts = Object.entries(dp).slice(0, 3).map(([k, v]) => `${k}=${v}`);
    const nl = String.fromCharCode(10);
    row.title = `${c.desc || c.label}${parts.length ? `${nl}【默认】${parts.join(' · ')}` : ''}` + (c.compat ? `${nl}【兼容性】${c.compat}` : '');
  }
  if (c.isLink || c.isMeasure || c.isSensor) {
    const badge = document.createElement('span');
    badge.className = 'need2';
    badge.textContent = c.isSensor ? '绑 1 实体' : '需两实体';
    row.querySelector('.thumbbox').appendChild(badge);
  }
  row.onclick = () => {
    viewport.hideGhost(); opAddComponent(c.id, {}, { resolvePlacement: true });
    // UX-audit F3：搜索框焦点残留会吃掉 Ctrl+Z（文本撤销抢在场景撤销前）——加件即还焦点
    if (document.activeElement === $('catalogSearch')) $('catalogSearch').blur();
  };
  // ghost preview（Round 27 修复：此前 showGhost 从未被调用=死代码）。
  // sticky 语义：hover 选中组件后 ghost 持续跟随鼠标（吸附档位联动），
  // 直到点击放置（hideGhost）或 hover 其他组件替换——移出目录行不消失
  row.onmouseenter = () => {
    const comp = registry.getComponent(c.id);
    if (!comp || comp.isLink) return;   // 连接类两实体语义无单体预览；保持现有 ghost 不动
    viewport.showGhost(comp);
    viewport.setGhostFollow(true);
    // UI-612：旋转/取消快捷键发现成本高——首次激活提示一次（记忆防骚扰）
    if (!viewport.__ghostHintShown) {
      viewport.__ghostHintShown = true;
      let seen = false;
      try { seen = !!localStorage.getItem('mech.ghostHint'); } catch { /* 隐私模式 */ }
      if (!seen) {
        try { localStorage.setItem('mech.ghostHint', '1'); } catch { /* 隐私模式 */ }
        toast('放置提示：[ ] 旋转预览 · 左键放置 · 右键取消', 'ok');
      }
    }
  };
  // FZ-1/13：ghost 激活期视口左键=在 ghost 位放置（点击落点即所得，不再悄悄落 n%3 槽位）；
  // 右键轻点退出放置。目录行点击仍=默认摆位放置（两条通路并存）
  viewport.cb.onGhostPlace = (pos) => {
    const comp = viewport._ghostComponent;
    if (!comp) return;
    const rot = viewport._ghost ? viewport._ghost.rotation.y : 0;
    const id = opAddComponent(comp.id, {
      transform: { pos: [+pos.x.toFixed(3), +pos.y.toFixed(3), +pos.z.toFixed(3)], rot: [0, +rot.toFixed(3), 0] },
    }, { resolvePlacement: true, ghost: true });
    if (id) {
      viewport.spawnImpact([pos.x, pos.y, pos.z]);   // FZ-4：落点环闪
      toast(`已放置 ${comp.label} @ (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)})`, 'ok');
      viewport.hideGhost();   // 单次放置语义（连续放置 FZ-5 另批实施）
    } else {
      // UI-609：被防穿模拦截不再纯静默（ghost 红色态之外补一句去哪里）
      const now = performance.now();
      if (now - _ghostBlockToastAt > 2500) {
        _ghostBlockToastAt = now;
        toast('该位置被占用（红色预览）——挪到空地再点放置', 'warn');
      }
    }
    // 被阻挡（id=null，放置防穿模）：ghost 留在原地（红色警示态），用户挪到空位再点——不吞掉放置意图
  };
  viewport.cb.onGhostCancel = () => viewport.hideGhost();
  box.appendChild(row);
}
let _ghostBlockToastAt = 0;   // UI-609：防穿模拦截提示节流

// 目录搜索别名（UX-audit F2 首用视角）：教师口语词汇 → 卡片标签。
// 「斜面」搜不到叫「斜坡」的卡片=首用者卡死点；双向都收。
const CATALOG_SEARCH_ALIAS = {
  斜面: ['斜坡'], 斜坡: ['斜面'], 小球: ['球'], 物块: ['方块'], 块: ['方块'],
  定滑轮: ['滑轮'], 滑轮: ['定滑轮'], 绳子: ['绳'], 弹簧绳: ['弹簧', '绳'],
};
function catalogItemMatches(c, q) {
  if (c.label.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)) return true;
  for (const [term, alts] of Object.entries(CATALOG_SEARCH_ALIAS)) {
    if (q.includes(term) && alts.some((a) => c.label.toLowerCase().includes(a))) return true;
  }
  return false;
}

function renderCatalog() {
  const box = $('catalogList');
  const keepTop = box.scrollTop;   // 重渲（搜索/收藏/最近）不跳顶
  box.innerHTML = '';
  const q = catalogFilter.trim().toLowerCase();
  const favs = favoriteComponents();
  // 每个区块（搜索/收藏/最近/分类）的卡片集合包进同一网格容器
  const grid = () => {
    const g = document.createElement('div');
    g.className = 'cat-grid';
    box.appendChild(g);
    return g;
  };
  if (q) {
    // 搜索：跨分类平铺匹配项（带收藏切换）
    const matches = [];
    for (const cat of registry.catalog()) {
      for (const c of cat.items) if (catalogItemMatches(c, q)) matches.push(c);
    }
    const h = document.createElement('div');
    h.className = 'cat-head';
    h.textContent = `搜索结果（${matches.length}）`;   // UI-515：命中计数
    box.appendChild(h);
    const g = grid();
    for (const c of matches) addCatalogRow(g, c, favs.includes(c.id));
    if (!matches.length) {
      const none = document.createElement('div');
      none.className = 'ol-empty';
      none.textContent = '无匹配组件';
      const hint = document.createElement('div');
      hint.className = 'ol-empty';
      hint.style.color = 'var(--faint)';
      hint.textContent = '试试：斜坡 / 球 / 方块 / 弹簧 / 传送带（口语词如「斜面」会自动对上）';
      box.appendChild(none, hint);
      box.appendChild(hint);
    }
    return;
  }
  if (favs.length) {
    const h = document.createElement('div');
    h.className = 'cat-head';
    h.textContent = '收藏';
    box.appendChild(h);
    const g = grid();
    for (const typeId of favs) addCatalogRow(g, registry.getComponent(typeId), true);
  }
  const recent = recentComponents();
  if (recent.length) {
    const h = document.createElement('div');
    h.className = 'cat-head';
    h.textContent = '最近使用';
    box.appendChild(h);
    const g = grid();
    for (const typeId of recent) addCatalogRow(g, registry.getComponent(typeId), favs.includes(typeId));
  }
  for (const cat of registry.catalog()) {
    const h = document.createElement('div');
    h.className = 'cat-head';
    h.textContent = cat.label;
    box.appendChild(h);
    const g = grid();
    for (const c of cat.items) addCatalogRow(g, c, favs.includes(c.id));
  }
  renderCatalogEnvMats(box, grid);
  box.scrollTop = keepTop;
}

// 环境与材质特殊段（Goal 六目录分类建议项）：非放置组件的场景级卡——
// 重力预设改 doc.gravity（世界重建生效），材质卡给选中实体换 render.material
function renderCatalogEnvMats(box, grid) {
  const head = (t) => {
    const h = document.createElement('div');
    h.className = 'cat-head';
    h.textContent = t;
    box.appendChild(h);
  };
  // 环境：重力预设（真实作用=改当前场景重力，世界重建）
  head('环境');
  const gg = grid();
  const grav = (label, g0) => {
    const card = document.createElement('div');
    card.className = 'comp-item';
    card.innerHTML = `<div class="thumbbox"><span class="gval"></span></div><span class="nm"></span>`;
    card.querySelector('.gval').textContent = g0 === 0 ? '0' : g0;
    card.querySelector('.gval').style.cssText = 'display:flex;align-items:center;justify-content:center;height:54px;width:54px;font-family:var(--mono);font-size: 15px;color:var(--accent);background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:3px';
    card.querySelector('.nm').textContent = label;
    card.title = `把当前场景重力设为 ${g0} m/s²（${g0 === 0 ? '完全失重演示' : '行星表面重力'}）`;
    card.onclick = () => {
      window.MECH.setGravity(g0);
      toast(`重力已设为 ${g0} m/s²`);
    };
    gg.appendChild(card);
  };
  grav('地球重力', 9.81);
  grav('月球重力', 1.62);
  grav('火星重力', 3.71);
  grav('零 g', 0);
  // 材质：给选中实体换 render.material（检查器同款材质库）
  head('材质');
  const mg = grid();
  for (const mo of registry.MATERIAL_OPTIONS) {
    const card = document.createElement('div');
    card.className = 'comp-item';
    card.innerHTML = `<div class="thumbbox"><span class="mswatch"></span></div><span class="nm"></span>`;
    const sw = card.querySelector('.mswatch');
    sw.dataset.mat = mo.key;
    // 真材质球预览优先（renderMaterialSwatches 异步产物），色块仅作生成期/失败期降级
    const pv = swatchPreviews && swatchPreviews[mo.key];
    sw.style.cssText = 'display:block;height:54px;width:54px;border-radius:3px;' + (pv
      ? 'border:1px solid var(--line);background:#0c0d0f url(' + pv + ') center/cover no-repeat'
      : 'border:1px dashed var(--line-strong);background:' + (M && M[mo.key] && M[mo.key].color ? '#' + M[mo.key].color.getHexString() : 'rgba(255,255,255,.06)'));   // UI-614 降级虚线
    if (!pv) sw.title = '真实材质预览生成中…';   // UI-614
    card.querySelector('.nm').textContent = mo.label;
    // UI-526：没选中实体先给前置状态（dim+title），不再点了才 toast
    const sel = !!window.MECH.selectionState().main;
    card.classList.toggle('dim', !sel);
    card.title = sel ? `把选中实体的材质换成${mo.label}` : '先选中一个实体（点场景或大纲），再来点材质卡';
    card.onclick = () => {
      const eid = window.MECH.selectionState().main;
      if (!eid) { toast('先选中一个实体，再点材质卡'); return; }
      const e = getEntity(doc, eid);
      if (!e) return;
      e.render.material = mo.key;
      const physTxt = applyMaterialPhysics(e, mo.key);     // U-MAT：材质→物理同源套用
      opUpdateEntity(e.id, { render: e.render, physics: e.physics },
        physTxt ? `换材质为${mo.label}·套用物理（${physTxt}）` : `换材质为${mo.label}`);
      toast(`${e.name} → ${mo.label}` + (physTxt ? '（已套用材质物理）' : ''));
    };
    mg.appendChild(card);
  }
}

// 材质预览异步完成后就地补挂到已渲染的色块上（目录随后重渲时走 renderCatalogEnvMats 同步读缓存）
function refreshMaterialSwatches() {
  if (!swatchPreviews) return;
  for (const el of document.querySelectorAll('.mswatch[data-mat]')) {
    const url = swatchPreviews[el.dataset.mat];
    if (url) el.style.background = '#0c0d0f url(' + url + ') center/cover no-repeat';
  }
}

let outlineEditing = false;   // 大纲行改名中：禁止重建（重建会吞掉正在编辑的 input）

let outlineQuery = '';
function renderOutline() {
  if (outlineEditing) return;
  const box = $('outline');
  const keepTop = box.scrollTop;
  box.innerHTML = '';
  // 大纲搜索（场景对象多时找人）：简单子串匹配，命中行保留、其余隐藏
  const wrap = document.getElementById('outlineWrap');
  const sbox = document.getElementById('outlineSearch');
  if (sbox) sbox.style.display = doc.entities.length > 6 ? 'block' : 'none';
  const oq = outlineQuery.trim().toLowerCase();
  const olPass = (e) => !oq || (e.name || '').toLowerCase().includes(oq) || e.type.includes(oq);
  const olTitle = document.getElementById('olCount');
  if (olTitle) olTitle.textContent = doc.entities.length ? `（${doc.entities.length}）` : '';
  if (!doc.entities.length) {
    const empty = document.createElement('div');
    empty.className = 'ol-empty';
    empty.textContent = '场景为空——从左侧组件目录添加，或在 Agent 页签解析题目自动建场';
    const go = document.createElement('button');   // UI-522：空态给行动入口
    go.className = 'link-btn';
    go.textContent = '打开组件目录';
    go.onclick = () => { const cs = document.getElementById('catalogSearch'); if (cs) { cs.focus(); cs.select(); } };
    empty.appendChild(document.createElement('br'));
    empty.appendChild(go);
    box.appendChild(empty);
    box.scrollTop = keepTop;
    return;
  }
  // 对象分组（Goal 第六章）：按实体 group 字段分桶渲染；「成组」入口由 updateOutlineSelection 统一管理
  const ungrouped = [];
  const groups = new Map();
  for (const e of doc.entities) {
    if (e.group) {
      if (!groups.has(e.group)) groups.set(e.group, []);
      groups.get(e.group).push(e);
    } else ungrouped.push(e);
  }
  for (const e of ungrouped) if (olPass(e)) renderOutlineRow(box, e);
  for (const [gname, members] of groups) {
    const head = document.createElement('div');
    head.className = 'ol-group';
    head.dataset.group = gname;
    head.style.cssText = 'display:flex;align-items:center;gap:6px;padding:3px 6px;margin-top:3px;background:rgba(217,164,65,.08);border-left:2px solid rgba(217,164,65,.55);cursor:pointer;font-size: 12px;color:var(--accent)';
    const nm = document.createElement('span');
    nm.innerHTML = '<svg class="ic" style="width:11px;height:11px;vertical-align:-1px"><use href="#i-box-multiple"/></svg> ';   // UI-524：组头图标归队 sprite
    nm.appendChild(document.createTextNode(gname));
    const cnt = document.createElement('span');
    cnt.style.cssText = 'font-size: 10px;color:var(--faint)';
    cnt.textContent = `${members.length} 个对象`;
    const ungroupBtn = document.createElement('span');
    ungroupBtn.textContent = '解组';
    ungroupBtn.style.cssText = 'margin-left:auto;font-size: 10px;color:var(--faint);cursor:pointer;text-decoration:underline dotted';
    ungroupBtn.onclick = (ev) => { ev.stopPropagation(); ungroupMembers(members.map((m) => m.id)); };
    head.append(nm, cnt, ungroupBtn);
    head.onclick = () => {           // 点组头 = 整组选中
      selectedIds = members.map((m) => m.id);
      selectedId = selectedIds[selectedIds.length - 1];
      renderOutline();
      renderInspector();
    };
    box.appendChild(head);
    for (const e of members) if (olPass(e)) renderOutlineRow(box, e, true);
  }
  box.scrollTop = keepTop;
}

function renderOutlineRow(box, e, inGroup = false) {
    const c = registry.getComponent(e.type);
    const row = document.createElement('div');
    row.dataset.id = e.id;
    row.className = 'ol-row' + (selectedIds.includes(e.id) ? ' sel' : '');
    row.setAttribute('tabindex', '0');   // UI-518：大纲行键盘可达
    row.setAttribute('role', 'button');
    row.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectEntity(e.id); } };
    if (inGroup) row.style.borderLeft = '2px solid rgba(217,164,65,.25)';
    row.innerHTML = `<span class="nm"></span><span class="ty"></span><span class="vis" title="显示/隐藏（仅视觉隐藏，参与物理）"></span><span class="lock" title="锁定（防误选/防拖动）"></span><span class="del" title="删除" role="button" aria-label="删除该对象" tabindex="0">×</span>`;
    const vis = row.querySelector('.vis');
    vis.textContent = e.visible === false ? '隐' : '显';
    vis.style.cssText = 'cursor:pointer;font-size: 11px;color:' + (e.visible === false ? 'var(--danger)' : 'var(--faint)') + ';min-width:16px;display:inline-block;text-align:center';   // UI-521
    vis.onclick = (ev) => {
      ev.stopPropagation();
      opUpdateEntity(e.id, { visible: e.visible === false }, (e.visible === false ? '显示 ' : '隐藏 ') + e.name, { rebuild: false });
      const b = runtime.binds.get(e.id);
      if (b && b.mesh) b.mesh.visible = e.visible !== false;
      viewport.markDirty();
    };
    const nm = row.querySelector('.nm');
    nm.textContent = e.name;
    nm.ondblclick = () => {
      if (mode === 'run') { toast('运行态不可重命名，请先重置'); return; }
      outlineEditing = true;
      const input = document.createElement('input');
      input.type = 'text';
      input.value = e.name;
      input.style.cssText = 'flex:1;min-width:0;background:rgba(255,255,255,.05);border:1px solid rgba(217,164,65,.5);color:var(--text);font-size: 12px;padding:1px 4px;border-radius:var(--r-ctl)';
      nm.replaceWith(input);
      input.focus();
      input.select();
      const commit = () => {
        outlineEditing = false;
        const v = input.value.trim();
        if (v && v !== e.name) opUpdateEntity(e.id, { name: v }, '重命名', { rebuild: false });
        else renderOutline();
      };
      input.onblur = commit;
      input.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); } if (ev.key === 'Escape') { input.value = e.name; input.blur(); } };
    };
    const lock = row.querySelector('.lock');
    lock.textContent = e.locked ? '已锁' : '锁';
    lock.style.cssText = 'cursor:pointer;font-size: 11px;color:' + (e.locked ? 'var(--accent)' : 'var(--faint)') + ';min-width:16px;display:inline-block;text-align:center';   // UI-521
    lock.onclick = (ev) => {
      ev.stopPropagation();
      if (mode === 'run') { toast('运行态不可锁定，请先重置'); return; }
      opUpdateEntity(e.id, { locked: !e.locked }, e.locked ? '解锁 ' + e.name : '锁定 ' + e.name, { rebuild: false });
      const mesh = runtime.binds.get(e.id);
      if (mesh) mesh.mesh.userData.locked = e.locked;   // opUpdate 后 e.locked 即新值
    };
    row.querySelector('.ty').textContent = c.label;
    // 约束关系徽标：joint（prismatic/revolute 滑槽/转轴）与连接（rope/spring）计数
    const nJ = (e.joints || []).length;
    const nL = Array.isArray(e.attach) && e.attach.length === 2 ? 1 : 0;
    const nT = doc.entities.filter((x) => (x.joints || []).some((j) => j.target === e.id)
      || (Array.isArray(x.attach) && x.attach.includes(e.id))).length;
    const nCons = nJ + nL + nT;
    if (nCons > 0) {
      const relNames = [];
      for (const x of doc.entities) {
        if (Array.isArray(x.attach) && x.attach.includes(e.id)) relNames.push(x.name + '→本體');
        if ((x.joints || []).some((j) => j.target === e.id)) relNames.push(x.name + '→本體(关节)');
      }
      if (nJ) relNames.push('自带关节×' + nJ);
      if (nL) relNames.push('连接两端');
      const cb = document.createElement('span');
      cb.className = 'cons-badge';
      cb.title = `约束 ${nCons} 条：${relNames.slice(0, 4).join('、') || '详见检查器'}`;
      cb.textContent = '⌁' + nCons;
      cb.style.cssText = 'font-size: 10px;color:var(--accent);margin-left:2px';
      row.querySelector('.ty').after(cb);
    }
    row.title = `类型 ${c.label} · 来源 ${e.source === 'agent' ? 'Agent 建场' : e.source === 'preset' ? '预置' : '手动添加'}`;
    row.onclick = () => selectEntity(e.id);
    const delBtn = row.querySelector('.del');
    delBtn.onclick = (ev) => { ev.stopPropagation(); opRemoveEntity(e.id); };   // opRemoveEntity 内 toast 自带 [撤销]
    delBtn.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); opRemoveEntity(e.id); } };   // UI-518
    // 选中对象定位：⌖ 把相机 target/距离平滑移向该实体（组内成员与链接实体同样可用）
    const focusBtn = document.createElement('span');
    focusBtn.className = 'focus-btn';
    focusBtn.innerHTML = '<svg class="ic" style="width:11px;height:11px"><use href="#i-focus-2"/></svg>';   // UI-525：字符形归队 sprite
    focusBtn.title = '在视口中定位（相机聚焦）';
    focusBtn.style.cssText = 'cursor:pointer;color:var(--faint);margin-right:2px;display:inline-flex';
    focusBtn.onclick = (ev) => {
      ev.stopPropagation();
      const b = runtime.binds.get(e.id);
      if (b && b.mesh) { viewport.focusOn(b.mesh); selectEntity(e.id); }
    };
    row.insertBefore(focusBtn, row.querySelector('.lock'));
    box.appendChild(row);
  }

// ============ 对象分组（Goal 第六章）：group 字段纯元数据，随场景文档序列化 ============
function assignGroup(ids) {
  if (mode === 'run') { toast('运行态不可分组，请先重置'); return; }
  if (!ids.length) return;
  const existing = new Set(doc.entities.map((e) => e.group).filter(Boolean));
  const groupName = `组${existing.size + 1}`;
  beginHistoryBatch();
  try {
    for (const id of ids) {
      if (getEntity(doc, id)) opUpdateEntity(id, { group: groupName }, '', { rebuild: false });
    }
  } finally {
    endHistoryBatch(`成组「${groupName}」（${ids.length} 个对象）`);
  }
  renderOutline();
  toast(`已成组「${groupName}」`);
}

function ungroupMembers(ids) {
  if (mode === 'run') { toast('运行态不可解组，请先重置'); return; }
  if (!ids.length) return;
  beginHistoryBatch();
  try {
    for (const id of ids) {
      if (getEntity(doc, id)) opUpdateEntity(id, { group: null }, '', { rebuild: false });
    }
  } finally {
    endHistoryBatch(`解组 ${ids.length} 个对象`);
  }
  renderOutline();
  toast('已解组');
}

function renderInspectorOverview(empty) {
  if (!empty) return;
  empty.innerHTML = '';
  const gCur = Math.abs(doc.gravity ?? -9.81);
  const gSec = document.createElement('div');
  gSec.className = 'insp-sec';
  const gh = document.createElement('div');
  gh.className = 'insp-sec-h';
  const ghT = document.createElement('span');
  ghT.textContent = '重力环境快捷切换';
  const ghV = document.createElement('span');
  ghV.style.cssText = 'font-family:var(--mono);color:var(--accent-hi)';
  ghV.textContent = `g = ${gCur.toFixed(2)} m/s²`;
  gh.append(ghT, ghV);
  gSec.appendChild(gh);
  const gp = document.createElement('div');
  gp.className = 'grav-pills';
  for (const [name, gVal] of [['地球', 9.81], ['月球', 1.62], ['火星', 3.72], ['失重', 0]]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'grav-pill' + (Math.abs(gCur - gVal) < 0.05 ? ' hot' : '');
    b.textContent = `${name} (${gVal})`;
    b.onclick = () => {
      if (mode === 'run') { toast('请先点击「重置」回到编辑态再切换重力环境'); return; }
      window.MECH.setGravity(gVal);
      toast(`已切换至${name}重力 g = ${gVal} m/s²`);
    };
    gp.appendChild(b);
  }
  gSec.appendChild(gp);
  empty.appendChild(gSec);

  const listSec = document.createElement('div');
  listSec.className = 'insp-sec';
  const lh = document.createElement('div');
  lh.className = 'insp-sec-h';
  lh.textContent = '场景物理对象（点击选中查看）';
  listSec.appendChild(lh);
  const ents = (doc.entities || []).filter((it) => it.type !== 'ground');
  ents.sort((a, b) => ((b.physics && b.physics.body === 'dynamic') ? 1 : 0) - ((a.physics && a.physics.body === 'dynamic') ? 1 : 0));
  if (!ents.length) {
    const tip = document.createElement('div');
    tip.className = 'hint';
    tip.textContent = '当前为空白舞台，可在左侧积木库添加物体或由「AI 物理导师」直接建场。';
    listSec.appendChild(tip);
  } else {
    for (const ent of ents.slice(0, 12)) {
      const row = document.createElement('div');
      row.className = 'insp-ent';
      const n = document.createElement('span');
      n.className = 'ie-n';
      n.textContent = ent.name || ent.type;
      const s = document.createElement('span');
      s.className = 'ie-s';
      const ph = ent.physics || {};
      const parts = [];
      if (ph.body === 'dynamic' && ph.mass != null) parts.push(`${ph.mass}kg`);
      if (ph.linvel && ph.linvel.some((x) => Math.abs(x) > 0.01)) {
        parts.push(`v0=${Math.hypot(...ph.linvel).toFixed(1)}`);
      }
      if (!parts.length) parts.push(ph.body === 'dynamic' ? '动体' : (ent.type === 'ramp' ? '斜面' : '构件'));
      s.textContent = parts.join(' · ');
      row.append(n, s);
      row.onclick = () => {
        selectEntity(ent.id, false);
        const bm = runtime.binds.get(ent.id);
        if (bm && bm.mesh) viewport.focus(bm.mesh);
      };
      listSec.appendChild(row);
    }
  }
  empty.appendChild(listSec);
}

// ============ 检查器 ============
function renderInspector() {
  _liveEls = null;   // liveGrid 随面板重建，读数元素缓存必须失效（PL-51）
  const box = $('inspBody'), empty = $('inspEmpty');
  const e = selectedId ? getEntity(doc, selectedId) : null;
  if (!e) {
    box.style.display = 'none';
    empty.style.display = 'block';
    renderInspectorOverview(empty);
    return;
  }
  empty.style.display = 'none';
  box.style.display = 'block';
  // UI-620：重建前记焦点（组内 label 文本定位）——paramsRebuild 类参数提交后面板重建不丢焦点
  const prevFocus = document.activeElement;
  let prevLabel = null;
  if (prevFocus instanceof HTMLElement && box.contains(prevFocus) && (prevFocus.tagName === 'INPUT' || prevFocus.tagName === 'SELECT')) {
    const row = prevFocus.closest('.frow, .cell');
    const lab = row ? row.querySelector('label') : null;
    prevLabel = lab ? lab.textContent : null;
  }
  // 面板重建保持滚动位置（UI-75）：参数多的实体在长面板里调参不该跳回顶部
  const rightPane = $('right');
  const keepScroll = rightPane.scrollTop;
  box.innerHTML = '';
  const c = registry.getComponent(e.type);
  const dis = mode === 'run';
  // 运行态横幅（一次说清，替代散在各输入上的 disabled 猜谜）
  if (dis) {
    const banner = document.createElement('div');
    banner.style.cssText = 'margin:0 0 8px;padding:6px 10px;background:rgba(217,164,65,.10);border:1px solid rgba(217,164,65,.35);border-radius:var(--r-ctl);font-size: 12px;color:var(--accent-hi)';   // UI-531 圆角归 token、字色提对比
    banner.textContent = '运行态只读——「重置」回编辑态后可修改参数';
    box.appendChild(banner);
    // R6-F3：P 键移除后图钉的 UI 入口（运行态横幅旁小钮,动态体才显示;物理体级操作,重置即消）
    if (e.physics.body === 'dynamic') {
      const pinBtn = document.createElement('button');
      pinBtn.textContent = runtime.pinned.has(e.id) ? '已图钉 · 点击放开' : '图钉（钉住当前位姿）';
      pinBtn.style.cssText = 'margin:0 0 10px;padding:5px 12px;background:transparent;border:1px solid var(--line-strong);border-radius:var(--r-ctl);color:var(--text);font-size: 12px;cursor:pointer;width:100%';
      pinBtn.onmouseenter = () => { pinBtn.style.borderColor = 'var(--accent)'; };
      pinBtn.onmouseleave = () => { pinBtn.style.borderColor = 'var(--line-strong)'; };
      pinBtn.onclick = () => {
        const pin = runtime.togglePin(e.id);
        pinBtn.textContent = pin ? '已图钉 · 点击放开' : '图钉（钉住当前位姿）';
        pinBtn.style.color = pin ? 'var(--accent-hi)' : 'var(--text)';
        pinBtn.style.borderColor = pin ? 'var(--accent)' : 'var(--line-strong)';
        toast(pin ? '已钉住（重置后恢复）' : '已放开图钉');
      };
      if (runtime.pinned.has(e.id)) { pinBtn.style.color = 'var(--accent-hi)'; pinBtn.style.borderColor = 'var(--accent)'; }
      box.appendChild(pinBtn);
    }
  }

  // 传感器读数（速度/计时/力）：运行态实时显示
  if ((e.type === 'speedSensor' || e.type === 'timer' || e.type === 'forceSensor') && Array.isArray(e.attach) && e.attach.length === 1) {
    const rec = runtime.sensorReadings.get(e.id) || {};
    const rows = [];
    if (e.type === 'speedSensor') {
      rows.push(['目标速度', rec.speed != null ? rec.speed.toFixed(3) + ' m/s' : '等待运行']);
      if (rec.speed != null) rows.push(['分量 vx/vy/vz', [rec.vx, rec.vy, rec.vz].map((v) => v.toFixed(2)).join(' / ') + ' m/s']);
    } else if (e.type === 'forceSensor') {
      rows.push(['目标接触合力', rec.fmag != null ? rec.fmag.toFixed(3) + ' N' : '等待运行']);
      if (rec.f != null) {
        rows.push(['竖直分量 Fy', rec.fy.toFixed(3) + ' N']);
        rows.push(['分量 Fx/Fy/Fz', rec.f.map((v) => v.toFixed(2)).join(' / ') + ' N']);
      }
    } else {
      rows.push(['光门状态', photogateText(rec,e.params?.beamTiming===true)]);
    }
    for (const [k, txt] of rows) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size: 13px';
      const kl = document.createElement('span'); kl.textContent = k; kl.style.color = 'var(--dim)';
      const vl = document.createElement('span'); vl.textContent = txt;
      if(e.type==='timer')vl.dataset.photogateInspector=e.id;
      vl.style.cssText = 'font-family:var(--mono);color:var(--accent)';
      row.append(kl, vl);
      box.appendChild(row);
    }
  }

  if(e.type==='pressureProbe'){
    const rec=runtime.sensorReadings.get(e.id);
    const row=document.createElement('div');
    row.dataset.pressureProbe=e.id;
    row.style.cssText='font-size:14px;padding:8px 0;color:var(--accent);line-height:1.45';
    row.textContent=rec?.status==='wet'?
      `深度 ${rec.depth.toFixed(3)} m · 液体表压 ${rec.gaugePa.toFixed(2)} Pa · ${rec.absolutePa!=null?'绝压 '+rec.absolutePa.toFixed(2)+' Pa':'水面基准未给，不报绝压'}`:
      '测点不在唯一的静液区域内：无液体读数';
    box.appendChild(row);
  }

  // 测量尺：实时两端点距离（运行/编辑态均可读）
  if (e.type === 'ruler' && Array.isArray(e.attach) && e.attach.length === 2) {
    const ba = runtime.binds.get(e.attach[0]), bb = runtime.binds.get(e.attach[1]);
    if (ba?.mesh && bb?.mesh) {
      const d = ba.mesh.position.distanceTo(bb.mesh.position);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size: 13px';
      const k = document.createElement('span'); k.textContent = '两端点距离'; k.style.color = 'var(--dim)';
      const v = document.createElement('span'); v.textContent = d.toFixed(3) + ' m';
      v.style.cssText = 'font-family:var(--mono);color:var(--accent)';
      row.append(k, v);
      box.appendChild(row);
    }
  }

  // 头部：名称 + 可见 + 类型/来源
  const head = document.createElement('div');
  head.className = 'grp';
  head.innerHTML = `
    <div class="frow"><label>名称</label><input type="text" data-k="name" value=""></div>
    <div class="frow"><label>可见</label><input type="checkbox" data-k="visible" style="flex:0"></div>
    <div class="frow"><label>类型</label><span style="font-size: 13px;color:var(--text)"></span>
      <span class="badge src-${e.source}" style="margin-left:auto">${e.source === 'agent' ? 'Agent' : (e.source === 'preset' ? '预置' : '用户')}</span></div>
    <div class="hint"></div>`;
  head.querySelector('.hint').textContent = c.desc;
  const nameInput = head.querySelector('[data-k=name]');
  nameInput.value = e.name;
  nameInput.disabled = dis;
  nameInput.onchange = () => opUpdateEntity(e.id, { name: nameInput.value || e.name }, '重命名', { rebuild: false });
  const visCb = head.querySelector('[data-k=visible]');
  visCb.checked = e.visible !== false;
  visCb.disabled = dis;
  visCb.onchange = () => {
    const mesh = runtime.binds.get(e.id).mesh;
    mesh.visible = visCb.checked;
    viewport.markDirty();
    opUpdateEntity(e.id, { visible: visCb.checked }, visCb.checked ? '显示' : '隐藏', { rebuild: false });
  };
  head.children[2].children[1].textContent = c.label;
  box.appendChild(head);

  // 变换组
  const grpT = grp('变换');
  triRow(grpT, '坐标', 'm', e.transform.pos, 0.1, (vals) => patchTransform(e, { pos: vals }, '移动'));   // U-READ：坐标（分量可负）≠里程（路程,见实时区）
  if (e.type === 'field') {
    const ax = document.createElement('div');
    ax.className = 'hint';
    ax.textContent = '场区域边界为世界轴对齐盒（R10 冻结无朝向字段）；方向由场向量表达。';
    grpT.appendChild(ax);
  } else {
    triRow(grpT, '旋转', '°', e.transform.rot.map((r) => +(r * 180 / Math.PI).toFixed(1)), 1,
      (vals) => patchTransform(e, { rot: vals.map((v) => +(v * Math.PI / 180).toFixed(4)) }, '旋转'));
  }
  // 视觉缩放（缩放 gizmo 写 transform.scale）：只改显示网格，物理参数不变——必须让用户看得见这条边界
  const vs = e.transform.scale || [1, 1, 1];
  const vscaled = Math.abs(vs[0] - 1) > 1e-6 || Math.abs(vs[1] - 1) > 1e-6 || Math.abs(vs[2] - 1) > 1e-6;
  const vsRow = document.createElement('div');
  vsRow.className = 'frow';
  vsRow.innerHTML = e.type === 'field'
    ? `<label>区域尺寸</label><span class="v" style="font-family:var(--mono);font-size: 12px;color:var(--dim)">halfExtents 权威</span>`
    : (e.type === 'detector'
      ? `<label>视觉缩放</label><span class="v" style="font-family:var(--mono);font-size: 12px;color:var(--dim)" title="缩放同步影响可见屏面与命中矩形；无碰撞体">×${vs[0]} · 命中同步</span>`
      : `<label>视觉缩放</label><span class="v" style="font-family:var(--mono);font-size: 12px;color:var(--dim)" title="碰撞体同步缩放（球取均值/盒按轴/柱半径×kz）；质量不变">×${vs[0]} · 碰撞同步</span>`);   // B4：缩放体碰撞一致化后改标注
  vsRow.title = e.type === 'field'
    ? '缩放 gizmo 提交时会折进 bounds.halfExtents；场区域无碰撞体/质量'
    : (e.type === 'detector'
      ? '缩放 gizmo 同步调整可见屏面与命中矩形；探测屏无碰撞体/质量'
      : '缩放 gizmo 同步调整显示大小与碰撞体（0.25–4 倍）；质量不变；要改物理尺寸请编辑下方尺寸参数');
  grpT.appendChild(vsRow);
  box.appendChild(grpT);

  // 参数组（schema 驱动；field 等区域组件可用 path/kind 表达嵌套与非数值参数）
  const grpP = grp('参数');
  if(e.type==='spring'&&e.params?.recoilContact!==true){
    const label=document.createElement('label');label.className='frow';
    const toggle=document.createElement('input');toggle.type='checkbox';toggle.id='fixedEndSpringMode';
    toggle.setAttribute('aria-label','固定端只推');toggle.checked=e.params?.recoilContact==='fixed-end';toggle.disabled=dis;
    label.append('固定端只推',toggle);grpP.append(label);
    const hint=document.createElement('p');hint.className='hint';
    hint.textContent='左侧固定箱形支座，右侧静止箱形车；同轴且无水平阻力。设好预压后运行，弹簧恢复自然长即不再推车。';
    if(toggle.checked&&!runtime.binds.get(e.id)?.recoilSpring?.fixedEnd)
      hint.textContent='装置未就绪：检查固定支座、光滑轨道、同轴箱车及 8–25 cm 预压。';
    grpP.append(hint);
    toggle.onchange=()=>{
      if(toggle.checked&&!runtime.fixedEndSpringSetup(e)){
        toggle.checked=false;
        toast('需光滑水平轨道、左固定箱形支座和右静止箱形车；阻尼设 0，预压 8–25 cm。','warn');return;
      }
      opUpdateEntity(e.id,{params:{recoilContact:toggle.checked?'fixed-end':false}},'切换固定端压簧');
    };
  }
  if(e.type==='timer'){
    const row=document.createElement('label');row.className='frow';
    const dropdown=document.createElement('select');dropdown.id='photogateTimingMode';
    dropdown.setAttribute('aria-label','光电门计时方式');
    dropdown.append(new Option('中心穿过（秒）','center'),new Option('车体遮光时长（毫秒）','beam'));
    dropdown.value=e.params?.beamTiming===true?'beam':'center';
    dropdown.disabled=dis;
    dropdown.onchange=()=>opUpdateEntity(e.id,{params:{beamTiming:dropdown.value==='beam'}},'切换光电门计时方式');
    row.append('计时方式',dropdown);grpP.append(row);
    if(e.params?.beamTiming===true){
      const hint=document.createElement('p');hint.className='hint';
      hint.textContent='横线是理想光束。门与箱形车体端面需沿世界坐标轴对齐；用实际前缘与后缘的入束、离束计时。';
      grpP.append(hint);
    }
  }
  if (e.type === 'field') {
    const diag = (runtime.timeFieldDiagnostics || []).find((x) => x.entityId === e.id);
    const tfErr = e.params?.timeError || diag?.message || '';
    if (tfErr) {
      const warn = document.createElement('div');
      warn.className = 'errmsg';
      warn.style.display = 'block';
      warn.style.margin = '4px 0 6px';
      warn.textContent = `时间交变参数非法：${tfErr}；修正前该场贡献禁用，不会静默按静态场积分`;
      grpP.appendChild(warn);
    }
    const capDiag = (runtime.capacitorDiagnostics || []).find((x) => x.entityId === e.id);
    const pcDiag = (runtime.pointChargeDiagnostics || []).find((x) => x.entityId === e.id);
    if (e.params?.profileError || capDiag?.message || pcDiag?.message) {
      const warn = document.createElement('div');
      warn.className = 'errmsg';
      warn.style.display = 'block';
      warn.style.margin = '4px 0 6px';
      const parts = [];
      if (e.params?.profileError) parts.push(`场 profile 非法：${e.params.profileError}`);
      if (capDiag?.message && capDiag.message !== e.params?.profileError) parts.push(capDiag.message);
      if (pcDiag?.message && pcDiag.message !== e.params?.profileError) parts.push(pcDiag.message);
      warn.textContent = `${parts.join('；')}；修正前该场贡献禁用，不回退匀强场/理想化源场`;
      grpP.appendChild(warn);
    }
  }
  for (const item0 of c.schema) {
    const item = (e.type === 'field' && item0.key === 'vector')
      ? { ...item0, label: item0.timeDependent || e.params?.time ? '峰值场向量' : (e.params?.profile ? '中心 B0 向量' : '场向量') }
      : item0;
    if (item.kind === 'rampAngle') continue;    // 斜坡倾角放最后展示当前值
    const isCapField = e.type === 'field' && e.params?.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND;
    const isPcField = e.type === 'field' && e.params?.profile?.kind === POINT_CHARGE_KIND;
    const pcProfileKeys = new Set(['profile.charge', 'profile.radius', 'profile.permittivity', 'profile.center']);
    if (e.type === 'field' && item.path === 'profile.curvatureK' && e.params?.profile?.kind !== MAGNETIC_BOTTLE_KIND) continue;
    if (e.type === 'field' && item.kind === 'bottleToggle' && (e.params?.field !== 'magnetic' || isCapField || isPcField)) continue;
    if (e.type === 'field' && item.kind === 'capacitorToggle' && (e.params?.field !== 'electric' || isPcField)) continue;
    if (e.type === 'field' && item.kind === 'pointChargeToggle' && (e.params?.field !== 'electric' || isCapField)) continue;
    if (e.type === 'field' && String(item.path || '').startsWith('profile.') && !['profile.curvatureK'].includes(item.path) && !isCapField && !(isPcField && pcProfileKeys.has(item.path))) continue;
    if (isCapField && (item.key === 'vector' || item.path === 'bounds.halfExtents')) continue;  // vector/盒尺寸是 V/d/板尺寸的派生缓存，不可开第二手工权威
    if (isPcField && (item.key === 'vector' || item.path === 'bounds.halfExtents' || item.kind === 'timeToggle' || item.key === 'pcCenter' || String(item.path || '').startsWith('time.'))) continue;  // 点源中心随实体/linked source；vector/截断盒没有时间也没有第二权威
    if (item.kind === 'pointChargeToggle' && e.type === 'field') {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${item.label}</label><input type="checkbox" style="flex:0">`;
      const cb = row.querySelector('input');
      cb.checked = isPcField;
      cb.disabled = dis;
      cb.onchange = () => {
        const draft = JSON.parse(JSON.stringify(e.params || {}));
        if (cb.checked) {
          if (draft.time) {
            cb.checked = false;
            return toast('pointCharge 是静态源电荷切片；时间调制不属于本物理模型，请先关闭时间交变', 'err');
          }
          const candidates = (doc.entities || []).filter((x) => x.type === 'sphere' && x.physics?.body === 'fixed' && Number(x.params?.radius) > 0 && !x.physics?.charge);
          if (!candidates.length) {
            cb.checked = false;
            return toast('点源电荷必须显式链接一个已存在的 fixed sphere 源实体；请先创建固定球，绝不漂浮建场', 'err');
          }
          const fp = e.transform?.pos || [0, 0, 0];
          candidates.sort((a, b) => Math.hypot(...a.transform.pos.map((v, i) => v - fp[i])) - Math.hypot(...b.transform.pos.map((v, i) => v - fp[i])));
          const src = candidates[0];
          const center = [...src.transform.pos];
          draft.field = 'electric';
          draft.vector = [0, 0, 0];
          draft.bounds = { shape: 'allSpace', center: [...center] };
          draft.profile = {
            schema: 1,
            kind: POINT_CHARGE_KIND,
            charge: 5e-11,
            radius: Number(src.params.radius),
            permittivity: VACUUM_PERMITTIVITY_PC,
            center: [...center],
            sourceEntityId: src.id,
            boundary: 'unbounded',
          };
          e.transform.pos = [...center];
        } else {
          delete draft.profile;
          delete draft.profileError;
          draft.vector = [50, 0, 0];
          draft.bounds = { shape: 'box', halfExtents: [1, 1, 1], center: [...(e.transform?.pos || [0, 1, 0])] };
        }
        e.params = registry.normalizeFieldComponentParams(draft);
        if (e.params.profileError) {
          cb.checked = false;
          return toast(`非法 pointCharge 参数：${e.params.profileError}`, 'err');
        }
        opUpdateEntity(e.id, { params: e.params, transform: { pos: [...e.transform.pos], rot: [0, 0, 0], scale: e.transform.scale || [1, 1, 1] } }, `${cb.checked ? '启用' : '关闭'}点源电荷`, { rerender: true });
      };
      grpP.appendChild(row);
      continue;
    }
    if (item.kind === 'capacitorToggle' && e.type === 'field') {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${item.label}</label><input type="checkbox" style="flex:0">`;
      const cb = row.querySelector('input');
      cb.checked = isCapField;
      cb.disabled = dis;
      cb.onchange = () => {
        const draft = JSON.parse(JSON.stringify(e.params || {}));
        if (cb.checked) {
          if (draft.time) {
            cb.checked = false;
            return toast('平行板电容器本切片是静电场；请先关闭时间交变，不能用调制场冒充静电偏转', 'err');
          }
          draft.field = 'electric';
          draft.profile = {
            schema: 1,
            kind: PARALLEL_PLATE_CAPACITOR_KIND,
            voltage: 0.12,
            plateSeparation: 0.4,
            plateLength: Math.max(0.2, 2 * (draft.bounds?.halfExtents?.[0] || 0.9)),
            plateWidth: Math.max(0.2, 2 * (draft.bounds?.halfExtents?.[2] || 0.5)),
            permittivity: VACUUM_PERMITTIVITY,
            normalAxis: '+y',
            fringeField: 'ignored',
            plateCollision: 'none',
            plateThickness: 0.04,
          };
        } else {
          delete draft.profile;
          delete draft.profileError;
        }
        e.params = registry.normalizeFieldComponentParams(draft);
        if (e.params.profileError) {
          cb.checked = false;
          return toast(`非法电容器参数：${e.params.profileError}`, 'err');
        }
        patchParams(e, `${cb.checked ? '启用' : '关闭'}平行板电容器`, true);
      };
      grpP.appendChild(row);
      continue;
    }
    if (item.kind === 'bottleToggle' && e.type === 'field') {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${item.label}</label><input type="checkbox" style="flex:0">`;
      const cb = row.querySelector('input');
      cb.checked = e.params?.profile?.kind === MAGNETIC_BOTTLE_KIND;
      cb.disabled = dis;
      cb.onchange = () => {
        const draft = JSON.parse(JSON.stringify(e.params || {}));
        if (cb.checked) {
          if (draft.time) {
            cb.checked = false;
            return toast('时间交变磁场会感应出电场；本连续磁瓶切片不支持用 time 伪静态调制，请先关闭时间交变', 'err');
          }
          draft.field = 'magnetic';
          const vv = Array.isArray(draft.vector) ? draft.vector : [2, 0, 0];
          const bx = Math.abs(Number(vv[0])) > 1e-12 ? Math.abs(Number(vv[0])) : 2;
          draft.vector = [(Math.sign(vv[0]) || 1) * Math.min(9.5, bx), 0, 0];
          draft.profile = { schema: 1, kind: MAGNETIC_BOTTLE_KIND, curvatureK: 4 };
        } else {
          delete draft.profile;
        }
        e.params = registry.normalizeFieldComponentParams(draft);
        patchParams(e, `${cb.checked ? '启用' : '关闭'}连续二次磁瓶`, true);
      };
      grpP.appendChild(row);
      continue;
    }
    if (item.kind === 'timeToggle' && e.type === 'field') {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${item.label}</label><input type="checkbox" style="flex:0">`;
      const cb = row.querySelector('input');
      cb.checked = !!(e.params.time && typeof e.params.time === 'object');
      cb.disabled = dis;
      cb.onchange = () => {
        if (cb.checked) {
          if (e.params?.profile?.kind === MAGNETIC_BOTTLE_KIND) {
            cb.checked = false;
            return toast('连续二次磁瓶是静态真空场切片；时间调制会缺少感应电场，不能作为同一物理模型开启', 'err');
          }
          const vv = schemaValueAtPath(e.params, { key: 'vector' }) || [1, 0, 0];
          const mag = Math.hypot(...vv) || 1;
          e.params.time = {
            schema: 1, waveform: 'sine', frequencyHz: 1, angularFrequency: 2 * Math.PI,
            phase: 0, amplitude: mag, direction: vv.map((x) => x / mag),
          };
        } else delete e.params.time;
        e.params = registry.normalizeFieldComponentParams(e.params);
        patchParams(e, `${cb.checked ? '启用' : '关闭'}时间交变场`, true);
      };
      grpP.appendChild(row);
      continue;
    }
    if (e.type === 'field' && String(item.path || '').startsWith('time.') && !(e.params.time && typeof e.params.time === 'object')) continue;
    if (item.kind === 'select') {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${item.label}</label><select style="flex:1"></select>`;
      const selKind = row.querySelector('select');
      for (const op of (item.options || [])) {
        const el = document.createElement('option');
        el.value = op.value; el.textContent = op.label;
        if (schemaValueAtPath(e.params, item) === op.value) el.selected = true;
        selKind.appendChild(el);
      }
      selKind.disabled = dis;
      selKind.onchange = () => {
        if (e.type === 'field' && item.key === 'field') {
          if (e.params?.profile?.kind === MAGNETIC_BOTTLE_KIND && selKind.value !== 'magnetic') {
            selKind.value = schemaValueAtPath(e.params, item);
            return toast('该区域是连续二次磁瓶；请先显式关闭「连续二次磁瓶」再改成电场，不能静默丢失 profile', 'err');
          }
          const vv = schemaValueAtPath(e.params, { key: 'vector' }) || [0, 0, 0];
          const mag = Math.hypot(...vv);
          const cap = selKind.value === 'magnetic' ? 10 : 1e6;
          if (mag > cap) {
            const targetLabel = selKind.value === 'magnetic' ? '磁场 10T' : '电场 1e6V/m';
            selKind.value = schemaValueAtPath(e.params, item);
            return toast(`当前场向量 |v|=${mag.toFixed(3)} 超出${targetLabel}上限，请先改向量`);
          }
        }
        const beforeSel = e.type === 'field' ? JSON.parse(JSON.stringify(e.params || {})) : null;
        schemaSetAtPath(e.params, item, selKind.value);
        if (e.type === 'field') {
          e.params = registry.normalizeFieldComponentParams(e.params);
          if (e.params.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND) {
            const vc = validateParallelPlateCapacitorDefinition(e.params.profile, {
              fieldKind: e.params.field, vector: e.params.vector, bounds: e.params.bounds, cap: 1e6,
            });
            if (vc.errors.length) {
              e.params = beforeSel;
              toast(`非法电容器参数：${vc.errors.join('；')}`, 'err');
              renderInspector();
              return;
            }
          }
        }
        patchParams(e, '调参数', true);
      };
      grpP.appendChild(row);
      continue;
    }
    if (item.kind === 'boolean') {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${item.label}</label><input type="checkbox" style="flex:0">`;
      const cb = row.querySelector('input');
      cb.checked = schemaValueAtPath(e.params, item) !== false;
      cb.disabled = dis;
      cb.onchange = () => {
        schemaSetAtPath(e.params, item, cb.checked);
        if (e.type === 'field') e.params = registry.normalizeFieldComponentParams(e.params);
        patchParams(e, `${cb.checked ? '启用' : '停用'}${item.label}`, true);
      };
      grpP.appendChild(row);
      continue;
    }
    if (item.kind === 'vector') {
      const vals = schemaValueAtPath(e.params, item) || [0, 0, 0];
      const tri = triRow(grpP, item.label, item.unit || '', vals, item.step || 0.1, (vv) => {
        if (item.min != null && vv.some((x) => x < item.min)) return toast(`${item.label} 每轴最小 ${item.min}${item.unit || ''}`);
        if (item.max != null && vv.some((x) => x > item.max)) return toast(`${item.label} 每轴最大 ${item.max}${item.unit || ''}`);
        if (e.type === 'field' && item.key === 'vector') {
          const mag = Math.hypot(...vv);
          const cap = schemaValueAtPath(e.params, { key: 'field' }) === 'magnetic' ? 10 : 1e6;
          if (!(mag > 1e-12)) return toast('场向量不能是零向量');
          if (mag > cap) return toast(`场向量量级超限（上限 ${cap}）`);
        }
        // time.direction 是三分量原子值：从 +x 改到 +y 必然经过 [0,0,0] 中间态。
        // 这里先在克隆参数上试规范化；非法中间态只做可编辑草稿并显示错误，绝不写回文档，
        // 待三分量合成非零方向后一次性提交。这样 frequency/phase/amplitude 不会被静默清空。
        if (e.type === 'field' && item.path === 'time.direction') {
          const draft = JSON.parse(JSON.stringify(e.params || {}));
          schemaSetAtPath(draft, item, vv);
          const normalized = registry.normalizeFieldComponentParams(draft);
          const badTime = normalized.timeError || (draft.time && !normalized.time ? 'time 参数非法' : '');
          if (badTime) {
            const msg = `交变方向非法：${badTime}；已保留原时间场，继续编辑到非零方向后才会提交`;
            tri.showError(msg);
            toast(msg, 'err');
            return;
          }
          tri.clearError();
          e.params = normalized;
          patchParams(e, '调参数', true);
          return;
        }
        // 时间场的 vector 与 amplitude×direction 是同一峰值向量的两种展示。
        // 用户直接编辑 vector 时立刻重写分解，避免 normalize 用旧 amplitude 把新 vector 覆盖回去；
        // 反向编辑 amplitude/direction 则由 normalize 同步 vector。
        if (e.type === 'field' && item.key === 'vector' && e.params.time && typeof e.params.time === 'object') {
          const mag = Math.hypot(...vv);
          e.params.time.amplitude = mag;
          e.params.time.direction = vv.map((x) => x / mag);
        }
        const beforeFieldParams = e.type === 'field' ? JSON.parse(JSON.stringify(e.params || {})) : null;
        schemaSetAtPath(e.params, item, vv);
        if (e.type === 'field') {
          e.params = registry.normalizeFieldComponentParams(e.params);
          if (e.params.profile?.kind === MAGNETIC_BOTTLE_KIND) {
            const vp = validateMagneticBottleDefinition(e.params.profile, {
              fieldKind: e.params.field,
              vector: e.params.vector,
              bounds: e.params.bounds,
              cap: 10,
            });
            if (vp.errors.length) {
              // 不提交非法磁瓶：硬边界/反号/超 10T 都不是可静默夹取的样式问题。
              e.params = beforeFieldParams;
              toast(`非法磁瓶参数：${vp.errors.join('；')}`, 'err');
              renderInspector();
              return;
            }
          }
          if (item.path === 'bounds.center') {
            patchTransform(e, { ...e.transform, pos: [...vv] }, '移动场区域中心');
            return;
          }
        }
        patchParams(e, '调参数', true);
      });
      continue;
    }
    if(e.pointPairField&&isPcField&&item.key==='pcCharge'){
      const pair=runtime.sampleChargePairMidpoint();
      const original=e.params.profile.charge*1e9;
      const row=numRow(grpP,item.label,'nC',original,.001,v=>{
        if(!pair||e.pointPairField!=='right'||!setPointPairRightCharge(pair,v*1e-9)){
          toast('此课只改右源的正负号，电荷量与两源坐标需保持不变','warn');
          renderInspector();
        }
      });
      const input=row.querySelector('input');
      input.value=String(original);
      if(e.pointPairField!=='right')input.disabled=true;
      continue;
    }
    numRow(grpP, item.label, item.unit || '', schemaValueAtPath(e.params, item), item.step,
      (v) => {
        const beforeFieldParams = e.type === 'field' ? JSON.parse(JSON.stringify(e.params || {})) : null;
        schemaSetAtPath(e.params, item, v);
        if (e.type === 'field') {
          e.params = registry.normalizeFieldComponentParams(e.params);
          if (e.params.profile?.kind === MAGNETIC_BOTTLE_KIND) {
            const vp = validateMagneticBottleDefinition(e.params.profile, {
              fieldKind: e.params.field,
              vector: e.params.vector,
              bounds: e.params.bounds,
              cap: 10,
            });
            if (vp.errors.length) {
              e.params = beforeFieldParams;
              toast(`非法磁瓶参数：${vp.errors.join('；')}`, 'err');
              renderInspector();
              return;
            }
          }
          if (e.params.profile?.kind === POINT_CHARGE_KIND) {
            const vp = validatePointChargeDefinition(e.params.profile, {
              fieldKind: e.params.field,
              vector: e.params.vector,
              bounds: e.params.bounds,
              cap: 1e6,
            });
            if (vp.errors.length) {
              e.params = beforeFieldParams;
              toast(`非法 pointCharge 参数：${vp.errors.join('；')}`, 'err');
              renderInspector();
              return;
            }
          }
          if (e.params.profile?.kind === PARALLEL_PLATE_CAPACITOR_KIND) {
            const vc = validateParallelPlateCapacitorDefinition(e.params.profile, {
              fieldKind: e.params.field,
              vector: e.params.vector,
              bounds: e.params.bounds,
              cap: 1e6,
            });
            if (vc.errors.length) {
              e.params = beforeFieldParams;
              toast(`非法电容器参数：${vc.errors.join('；')}`, 'err');
              renderInspector();
              return;
            }
          }
        }
        patchParams(e, '调参数', !!c.paramsRebuild);
      }, { min: item.min, max: item.max, schema: item });
  }
  if (c.computed) {
    for (const cv of c.computed(e.params)) {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${cv.label}</label><span class="ro-inline"></span><span class="u">${cv.unit}</span>`;
      row.querySelector('.ro-inline').textContent = cv.value;
      row.querySelector('.ro-inline').style.cssText = 'flex:1;text-align:right;font-family:var(--mono);font-size: 13px;color:var(--accent)';
      grpP.appendChild(row);
    }
  }
  if (c.applySpecial) {
    const angItem = c.schema.find((s) => s.kind === 'rampAngle');
    numRow(grpP, angItem.label, angItem.unit, +(Math.atan2(e.params.height, e.params.length) * 180 / Math.PI).toFixed(1), angItem.step,
      (v) => { c.applySpecial(e.params, 'angle', v); patchParams(e, '调倾角'); }, { min: angItem.min, max: angItem.max, schema: angItem });
  }
  box.appendChild(grpP);

  // 观察组（Goal 六检查器硬清单）：per-entity 记录轨迹/显示速度向量（动态体，默认开）
  if (e.physics.body === 'dynamic' && !c.isLink && !c.isSensor && !c.isMeasure) {
    const grpO = grp('观察');
    const mkObs = (label, key, hint) => {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${label}</label><input type="checkbox" style="flex:0">`;
      const cb = row.querySelector('input');
      cb.checked = e.params[key] !== false;    // 未设置视为开（兼容历史实体）
      cb.disabled = dis;
      cb.title = hint;
      cb.onchange = () => { e.params[key] = cb.checked; patchParams(e, `${cb.checked ? '开启' : '关闭'}${label}`, false); };
      grpO.appendChild(row);
    };
    mkObs('记录轨迹', 'recordTrail', '关闭后该体不采样轨迹线（全局「轨迹」开关仍是总闸）');
    mkObs('显示速度向量', 'showVel', '关闭后该体不画速度箭头（全局「矢量」开关仍是总闸）');
    box.appendChild(grpO);
  }
  // 测量组（Goal 六检查器硬清单，斜坡）：显示法线/参与测量
  if (e.type === 'ramp') {
    const grpMs = grp('测量');
    const mkMea = (label, key, def, hint) => {
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<label>${label}</label><input type="checkbox" style="flex:0">`;
      const cb = row.querySelector('input');
      cb.checked = e.params[key] != null ? e.params[key] : def;
      cb.disabled = dis;
      cb.title = hint;
      cb.onchange = () => { e.params[key] = cb.checked; patchParams(e, `${cb.checked ? '开启' : '关闭'}${label}`, false); };
      grpMs.appendChild(row);
    };
    mkMea('显示法线', 'showNormals', false, '在坡面中心画出坡面法线方向（倾角教学的 θ 与法线）');
    mkMea('参与测量', 'inMeasure', true, '关闭后球在该坡面的接触不再进入受力分解（大场景降噪）');
    box.appendChild(grpMs);
  }

  // 观察点：一键飞回保存的视角（相机和观察点分类）
  if (e.type === 'viewpoint') {
    const grpV = grp('观察点');
    const brow = document.createElement('div');   // UI-537：套全站 btnrow 风格，不再裸 button
    brow.className = 'btnrow';
    const fly = document.createElement('button');
    fly.textContent = '飞到观察点';
    fly.onclick = () => viewport.flyToPose(e.transform.pos, e.params.target || [0, 0.5, 0]);
    brow.appendChild(fly);
    grpV.appendChild(brow);
    box.appendChild(grpV);
  }

  // 物理组
  const grpPh = grp('物理');
  const bodyRow = document.createElement('div');
  bodyRow.className = 'frow';
  bodyRow.innerHTML = `<label>刚体</label><select data-k="body"></select>`;
  const sel = bodyRow.querySelector('select');
  for (const o of registry.BODY_OPTIONS) {
    const op = document.createElement('option');
    op.value = o.key; op.textContent = o.label;
    if (e.physics.body === o.key) op.selected = true;
    sel.appendChild(op);
  }
  sel.disabled = dis || e.type === 'field' || e.type === 'detector';
  if (e.type === 'field' || e.type === 'detector') sel.value = 'none';
  sel.onchange = () => { e.physics.body = sel.value; patchPhysics(e, '切换刚体类型'); renderInspector(); };
  grpPh.appendChild(bodyRow);

  if (e.physics.body !== 'none') {
  numRow(grpPh, '质量', 'kg', e.physics.mass, 0.1, (v) => { e.physics.mass = v; patchPhysics(e, '改质量'); }, { min: 0.01, max: 1000000 });   // 上限与 Agent 评审表单对齐（AG-67）
  numRow(grpPh, '摩擦系数', '', e.physics.friction, 0.05, (v) => { e.physics.friction = v; patchPhysics(e, '改摩擦'); }, { min: 0, max: 2 });
  numRow(grpPh, '弹性系数', '', e.physics.restitution, 0.05, (v) => { e.physics.restitution = v; patchPhysics(e, '改弹性'); }, { min: 0, max: 1 });
  }
  if (e.physics.body === 'dynamic') {
    triRow(grpPh, '初速度', 'm/s', e.physics.linvel, 0.1, (vals) => { e.physics.linvel = vals; patchPhysics(e, '改初速度'); });
    triRow(grpPh, '初角速度', 'rad/s', e.physics.angvel, 0.1, (vals) => { e.physics.angvel = vals; patchPhysics(e, '改初角速度'); });
    numRow(grpPh, '重力缩放', 'x', e.physics.gravityScale, 0.1, (v) => { e.physics.gravityScale = v; patchPhysics(e, '改重力缩放'); }, { min: 0, max: 5 });
    numRow(grpPh, '线性阻尼', '', e.physics.linDamping, 0.01, (v) => { e.physics.linDamping = v; patchPhysics(e, '改阻尼'); }, { min: 0, max: 10 });
  }
  // 隐藏物理标志只读说明（PHY-10）：这些字段由预置/Agent 布局写入，语义必须可见
  const physFlags = [];
  if (e.physics.spinLock) physFlags.push('理想轴承（锁平动、只绕 Y 转）');
  if (e.physics.gravitating) physFlags.push('天体：参与成对引力，不受世界重力');
  if (e.physics.onPulley) physFlags.push('阿特伍德绳约束（onPulley）');
  if (e.physics.onTrack) physFlags.push('管道轨道中心线约束（onTrack，光滑）');
  if (e.type === 'field') {
    const fn = document.createElement('div');
    fn.className = 'hint';
    fn.textContent = '场区域：无碰撞体/无质量，盒形边界可与其他物体自由交叠；Batch-1A 不做场力求解。';
    grpPh.appendChild(fn);
  }
  if (e.physics && e.physics.charge && typeof e.physics.charge === 'object') {
    const ch = e.physics.charge;
    numRow(grpPh, '粒子碰撞半径', 'm', ch.radius !== undefined ? ch.radius : (e.params?.radius || 0), 0.005,
      (v) => { ch.radius = v; patchPhysics(e, '改粒子碰撞半径'); }, { min: 0, max: 2 });
    numRow(grpPh, '粒子恢复系数', '', ch.restitution !== undefined ? ch.restitution : e.physics.restitution, 0.05,
      (v) => { ch.restitution = v; patchPhysics(e, '改粒子恢复系数'); }, { min: 0, max: 1 });
    const cm = document.createElement('div');
    cm.className = 'frow';
    cm.innerHTML = `<label>粒子碰撞模式</label><select data-k="pcolmode"><option value="solid">实体反弹</option><option value="absorb">吸收停止</option><option value="off">关闭碰撞</option></select>`;
    const csel = cm.querySelector('select');
    csel.value = ch.collisionMode || 'off';
    csel.disabled = mode === 'run';
    csel.title = 'off=默认关闭粒子-实体碰撞；solid=对真实 Rapier collider 连续扫掠并施加无摩擦法向冲量；dynamic 靶由 collision-aware lockstep 在事件时刻后积分；absorb=记录实体命中后粒子停止（运行态只读）';
    csel.onchange = () => { ch.collisionMode = csel.value; patchPhysics(e, '改粒子碰撞模式'); };
    grpPh.appendChild(cm);
    const ph = document.createElement('div');
    ph.className = 'hint';
    ph.textContent = '粒子碰撞：dynamic 场景启用 Boris/Rapier collision-aware lockstep；冲量按事件时刻分段进入刚体积分。曲率自适应弦扫误差记录在 sweepDiscretization；刚性表面 billiard 近似，无摩擦/材料吸收/隧穿/电离/热模型。';
    grpPh.appendChild(ph);
  }
  if (e.type === 'detector') {
    const fn = document.createElement('div');
    fn.className = 'hint';
    fn.textContent = '探测屏：无碰撞体/无质量；命中来自 Boris 子步线段与局部 XY 屏面的几何求交，不是 Rapier collision。';
    grpPh.appendChild(fn);
  }
  if (physFlags.length) {
    const fh = document.createElement('div');
    fh.className = 'hint';
    fh.textContent = '物理标志：' + physFlags.join('；');
    grpPh.appendChild(fh);
  }
  box.appendChild(grpPh);

  // 约束组（PHY-3）：e.joints 可见 + 单条删除（悬空由删除级联兜底）
  if (Array.isArray(e.joints) && e.joints.length) {
    const grpJ = grp('约束');
    e.joints.forEach((j, ji) => {
      const row = document.createElement('div');
      row.className = 'frow';
      const tgt = getEntity(doc, j.target);
      const jlabel = j.type === 'revolute' ? '转轴' : (j.type === 'prismatic' ? '滑槽' : j.type);
      row.innerHTML = `<label>${jlabel}</label><span style="flex:1;font-size: 12px;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><button class="danger" style="flex:0 0 auto;appearance:none;background:none;border:1px solid var(--line);border-radius:var(--r-ctl);color:var(--dim);font-size: 11px;padding:2px 8px;cursor:pointer">删除</button>`;
      row.children[1].textContent = '→ ' + (tgt ? tgt.name : j.target);
      row.children[1].title = `axis=[${(j.axis || []).map((x) => +x.toFixed(2))}]`;
      row.querySelector('button').onclick = () => {
        if (mode === 'run') { toast('运行态不可删约束，请先重置'); return; }
        const next = e.joints.filter((_, k) => k !== ji);
        opUpdateEntity(e.id, { joints: next }, '删除' + jlabel + '约束');
        toast('已删除' + jlabel + '约束（Ctrl+Z 可撤销）');
      };
      grpJ.appendChild(row);
    });
    box.appendChild(grpJ);
  }

  // 材质组
  const grpM = grp('外观');
  const mrow = document.createElement('div');
  mrow.className = 'frow';
  mrow.innerHTML = `<label>材质</label><span class="mat-dot" style="width:14px;height:14px;border-radius:50%;flex:none;border:1px solid var(--line-strong);background-size:cover;background-position:center"></span><select data-k="mat"></select>`;
  const msel = mrow.querySelector('select');
  const mdot = mrow.querySelector('.mat-dot');
  const syncMatDot = () => {   // UI-536：材质色点（离屏渲的材质球缩略,未就绪时留空点）
    const pv = swatchPreviews && swatchPreviews[e.render.material];
    mdot.style.backgroundImage = pv ? `url(${pv})` : 'none';
  };
  syncMatDot();
  msel.addEventListener('change', () => { e.render.material = msel.value; syncMatDot(); });
  for (const o of registry.MATERIAL_OPTIONS) {
    const op = document.createElement('option');
    op.value = o.key; op.textContent = o.label;
    if (e.render.material === o.key) op.selected = true;
    msel.appendChild(op);
  }
  msel.disabled = dis;
  msel.onchange = () => {
    e.render.material = msel.value;
    const physTxt = applyMaterialPhysics(e, msel.value);   // U-MAT：材质→物理同源套用
    opUpdateEntity(e.id, { render: e.render, physics: e.physics },
      physTxt ? `换材质·套用物理（${physTxt}）` : '换材质');
  };

  // 检查器既有「操作」组（尾部 grpA）补聚焦按钮——见本函数尾部
  grpM.appendChild(mrow);
  box.appendChild(grpM);

  // 实时遥测区（每帧刷新数字，不重建 DOM）
  const grpR = grp('实时数据');
  const grid = document.createElement('div');
  grid.className = 'ro-grid';
  grid.id = 'liveGrid';
  grid.innerHTML = `
    <div class="cell"><span class="k">速率</span><span class="v" data-lv="speed">--</span></div>
    <div class="cell"><span class="k">高度</span><span class="v" data-lv="height">--</span></div>
    <div class="cell"><span class="k">里程</span><span class="v" data-lv="dist">--</span></div>
    <div class="cell"><span class="k">质量</span><span class="v plain" data-lv="mass">--</span></div>
    <div class="cell"><span class="k">动量</span><span class="v" data-lv="momentum">--</span></div>
    <div class="cell"><span class="k">平动动能</span><span class="v" data-lv="keTrans">--</span></div>
    <div class="cell"><span class="k">角速度</span><span class="v" data-lv="omega">--</span></div>
    <div class="cell"><span class="k">最近碰撞</span><span class="v plain" data-lv="coll">--</span></div>
    <div class="cell"><span class="k">滚动状态</span><span class="v plain" data-lv="roll">--</span></div>
    <div class="cell" style="grid-column:1/-1"><span class="k">速度矢量</span><span class="v plain" data-lv="vel">--</span></div>`;
  if (rotationVizPlan && rotationVizPlan.active) {
    grid.insertAdjacentHTML('beforeend', `
      <div class="cell"><span class="k">角动量|L|</span><span class="v" data-lv="angMom">--</span></div>
      <div class="cell"><span class="k">转动动能</span><span class="v" data-lv="keRot">--</span></div>
      <div class="cell"><span class="k">力矩</span><span class="v plain" data-lv="torque">--</span></div>`);
  }
  if (e.type === 'detector') {
    grid.insertAdjacentHTML('beforeend', `
      <div class="cell"><span class="k">命中次数</span><span class="v plain" data-lv="hits">--</span></div>
      <div class="cell" style="grid-column:1/-1"><span class="k">最近命中</span><span class="v plain" data-lv="hitpos">--</span></div>`);
  }
  if (e.physics && e.physics.charge) {
    grid.insertAdjacentHTML('beforeend', `
      <div class="cell"><span class="k">实体碰撞</span><span class="v plain" data-lv="pcolhits">--</span></div>
      <div class="cell" style="grid-column:1/-1"><span class="k">碰撞审计</span><span class="v plain" data-lv="pcollast">--</span></div>`);
  }
  grpR.appendChild(grid);
  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = '数值由固定步长物理演化实时读出，单位: m/s、m、kg、kg·m/s、J、rad/s';   // UI-540 单位口径统一在 hint
  grpR.appendChild(hint);
  box.appendChild(grpR);

  // 操作
  const grpA = grp('操作');
  const br = document.createElement('div');
  br.className = 'btnrow';
  br.innerHTML = `<button data-a="dup">复制</button><button data-a="focus">聚焦</button><button data-a="del" class="danger">删除</button>`;
  br.querySelector('[data-a=dup]').onclick = () => opDuplicate(e.id);
  br.querySelector('[data-a=focus]').onclick = () => { const b = runtime.binds.get(e.id); if (b && b.mesh) viewport.focusOn(b.mesh); };
  br.querySelector('[data-a=focus]').title = '相机对准该实体（F 同）';
  br.querySelector('[data-a=dup]').title = '复制该实体（Ctrl+D 同）';
  br.querySelector('[data-a=del]').title = '删除该实体（级联删除其连接件；Ctrl+Z 可撤销）';
  br.querySelector('[data-a=del]').onclick = () => opRemoveEntity(e.id);
  grpA.appendChild(br);
  box.appendChild(grpA);
  rightPane.scrollTop = keepScroll;
  // UI-620：还原焦点到同 label 的输入件（重建后 DOM 全新）
  if (prevLabel) {
    const rows = box.querySelectorAll('.frow, .cell');
    for (const r of rows) {
      const lab = r.querySelector('label');
      if (lab && lab.textContent === prevLabel) {
        const inp = r.querySelector('input, select');
        if (inp && !inp.disabled) {
          inp.focus();
          requestAnimationFrame(() => { try { inp.select(); } catch { /* 非文本输入 */ } });
        }
        break;
      }
    }
  }
}

function schemaPathParts(item) { return String(item.path || item.key).split('.'); }
function schemaValueAtPath(obj, item) {
  let cur = obj;
  for (const part of schemaPathParts(item)) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}
function schemaSetAtPath(obj, item, value) {
  const parts = schemaPathParts(item);
  let cur = obj;
  for (const part of parts.slice(0, -1)) {
    if (!cur[part] || typeof cur[part] !== 'object' || Array.isArray(cur[part])) cur[part] = {};
    cur = cur[part];
  }
  cur[parts[parts.length - 1]] = value;
}
function patchTransform(e, t, label) {
  // field 的 bounds.center 与 transform.pos 是同一份世界中心（R10 冻结）；
  // 检查器/gizmo 移动区域时同步机读中心，绝不让两套中心漂移。
  if (e && e.type === 'field' && t && Array.isArray(t.pos) && e.params && e.params.bounds) {
    e.params.bounds.center = [...t.pos];
  }
  opUpdateEntity(e.id, { transform: t, ...(e && e.type === 'field' ? { params: e.params } : {}) }, label, { rerender: false });
}
function patchParams(e, label, rerender = true) { opUpdateEntity(e.id, { params: e.params }, label, { rerender }); }
function patchPhysics(e, label) { opUpdateEntity(e.id, { physics: e.physics }, label, { rerender: false }); }
function patchRender(e, label) { opUpdateEntity(e.id, { render: e.render }, label, { rerender: false }); }

// U-MAT：材质影响物理——换材质自动套用预设（μ/e + 动态体 m=ρV 重算，固定体不重算质量）。
// 返回描述串供历史日志；无预设的材质返回 null（天体/水面等非实体材质）
function applyMaterialPhysics(e, matKey) {
  const mp = registry.MAT_PHYS[matKey];
  if (!mp) return null;
  e.physics.friction = mp.mu;
  e.physics.restitution = mp.e;
  let txt = `μ=${mp.mu} e=${mp.e}`;
  const vol = registry.volumeOf(e.type, e.params);
  if (vol != null && e.physics.body === 'dynamic') {
    const m = Math.max(0.01, +(mp.rho * vol).toFixed(3));
    e.physics.mass = m;
    txt += ` m=${m}kg`;
  }
  return txt;
}

function grp(title) {
  const g = document.createElement('div');
  g.className = 'grp';
  const h = document.createElement('div');
  h.className = 'grp-h';
  h.textContent = title;
  g.appendChild(h);
  return g;
}

// 常用参数的教学提示（悬停即知这个参数物理上管什么；schema 有专门 desc 时优先用 schema 的）
const PARAM_HINTS = {
  radius: '半径：碰撞体与渲染尺寸同步变化',
  mass: '质量：影响惯性（F=ma）与碰撞冲量分配',
  friction: '摩擦因数：0=光滑（冰面），0.5≈木-木，1≈高阻',
  restitution: '弹性系数：0=完全非弹性（碰后不弹），1=完全弹性（无动能损失）',
  height: '高度：碰撞体与渲染同步',
  width: '宽度：碰撞体与渲染同步',
  length: '长度：碰撞体与渲染同步',
  sx: '长（x 方向）', sy: '厚（y 方向）', sz: '宽（z 方向）',
  spokes: '辐条数：>0 时画出辐条，转台转动肉眼可见',
  speed: '带速：正=沿 +x 输运，负=反向',
  stiffness: '劲度系数 k（N/m）：越大弹簧越硬，振动越快',
  restLength: '原长（m）：弹簧不受力时的自然长度',
  damping: '阻尼：0=理想弹簧不耗能，>0 振幅逐渐衰减',
  rollResist: '滚动阻力 μr：纯滚动时的速度衰减强度',
  momentOfInertia: '转动惯量（题给）：角动量 L=Iω 的 I',
  gravityScale: '重力缩放：0=该物体不受重力（悬浮理想化）',
};
// UI(视觉门)：+Number(toFixed) 会把 -0.0004 变 -0，number 输入框显示「-0」破相——负零归零
const fmtNum = (v) => {
  const n = +Number(v).toFixed(3);
  return Object.is(n, -0) ? 0 : n;
};
function numRow(parent, label, unit, value, step, onCommit, { min, max, schema } = {}) {
  const row = document.createElement('div');
  row.className = 'frow';
  row.innerHTML = `<label></label><input type="number"><span class="u"></span>`;
  row.querySelector('label').textContent = label;
  row.querySelector('.u').textContent = unit;
  const input = row.querySelector('input');
  input.value = fmtNum(value);
  input.step = step;
  if (min !== undefined) input.min = min;
  if (max !== undefined) input.max = max;
  input.disabled = mode === 'run';
  {
    const hint = (schema && PARAM_HINTS[schema.key]) || '';
    const range = (min !== undefined || max !== undefined) ? `允许范围 ${min !== undefined ? min : '-∞'} ~ ${max !== undefined ? max : '+∞'}${unit ? ' ' + unit : ''}` : '';
    const ro = mode === 'run' ? '（运行态只读）' : '';
    input.title = [hint, range].filter(Boolean).join('。') + ro;
  }
  input.onfocus = () => { if (input.classList.contains('bad')) clearErr(); requestAnimationFrame(() => input.select()); };   // UI-532：报错态先还原值再全选
  const err = document.createElement('div');
  err.className = 'errmsg';
  parent.appendChild(row);
  parent.appendChild(err);
  // UI-532：校验失败不再 1.6s 静默还原（文案读不完、不知被还原）——保持报错，到下次聚焦时值回填可见
  const clearErr = () => {
    input.classList.remove('bad');
    err.style.display = 'none';
    input.value = fmtNum(value);
  };
  const showNumErr = (msg) => {
    input.classList.add('bad');
    err.textContent = msg;
    err.style.display = 'block';
  };
  const commit = () => {
    if (schema) {
      const r = registry.validate(schema, input.value);
      if (!r.ok) {
        showNumErr(r.msg);
        return;
      }
      onCommit(r.value);
    } else {
      const v = Number(input.value);
      const lo = min !== undefined ? min : -Infinity;
      const hi = max !== undefined ? max : Infinity;
      // min/max 必须进 JS 校验：HTML 属性拦不住 fill/粘贴/科学计数（曾实测 mass=99999999、-5、
      // 溢出清空成 0 质量直入文档——0 质量动态体在物理上灾难性）。
      if (!Number.isFinite(v) || v < lo || v > hi) {
        showNumErr(min !== undefined && max !== undefined ? `允许范围 ${min} ~ ${max}` : '数值无效');
        return;
      }
      onCommit(v);
    }
  };
  input.onchange = commit;
  input.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); commit(); input.blur(); } };
  return row;
}

function triRow(parent, label, unit, values, step, onCommit) {
  const row = document.createElement('div');
  row.className = 'frow';
  row.innerHTML = `<label></label><div class="tri">
    <input type="number"><input type="number"><input type="number"></div><span class="u"></span>`;
  row.querySelector('label').textContent = label;
  row.querySelector('.u').textContent = unit;
  const inputs = [...row.querySelectorAll('input')];
  const AXES = ['X', 'Y', 'Z'];
  const AX_COLORS = ['#c97a6a', '#8fbf7a', '#6a8fbf'];   // 三轴习惯色（X红/Y绿/Z蓝，低饱和配深底）
  inputs.forEach((inp, i) => {
    inp.value = fmtNum(values[i]);
    inp.step = step;
    inp.disabled = mode === 'run';
    inp.title = `${label}·${AXES[i]} 轴${mode === 'run' ? '（运行态只读，重置后可改）' : ''}`;
    inp.style.borderBottom = `2px solid ${AX_COLORS[i]}55`;   // 轴色底标：不看标签也知道在改哪根轴
    inp.onfocus = () => requestAnimationFrame(() => inp.select());   // 双击/Tab 进入即全选，直接输新值
    inp.onchange = () => {
      const vals = inputs.map((x) => Number(x.value));
      if (vals.some((v) => !Number.isFinite(v))) { inputs.forEach((x, j) => { x.value = fmtNum(values[j]); }); return; }
      onCommit(vals);
    };
  });
  const err = document.createElement('div');
  err.className = 'errmsg';
  parent.appendChild(row);
  parent.appendChild(err);
  return {
    row,
    inputs,
    showError(msg) {
      inputs.forEach((x) => x.classList.add('bad'));
      err.textContent = msg;
      err.style.display = 'block';
    },
    clearError() {
      inputs.forEach((x) => x.classList.remove('bad'));
      err.style.display = 'none';
    },
  };
}

// ============ 教学叠加层：速度向量 + 电磁仪表 + 轨迹线 + 守恒量条 ============
let vectorsOn = false;
let fieldLinesOn = false;
let equipotentialOn = false;
let emFieldPlan = null;
let emVizDirty = true;
let emVizLastRefreshT = -Infinity;
let cyclotronInstrLatest = null;
let cyclotronInstrRowCount = 0;
let cyclotronInstrLastComputeT = -Infinity;
let emHudSig = '';
const _emSampleScratch = { E: [0, 0, 0], B: [0, 0, 0] };
let forcesOn = false;
let springForceItems = [];   // 最近一次弹簧胡克力采样（springForceState 数值对照用）
let trailsOn = false;
let consOn = false;
let curvesOn = false;
const CURVE_PALETTE = ['#2563eb', '#059669', '#dc2626', '#d97706', '#7c3aed', '#0891b2'];
const emptyCurveData = () => ({ t: [], byId: new Map(), rot: new Map(), ke: [], pe: [], epoch: -1, legendN: -1 });
let curveData = emptyCurveData();
let curveMode = 'motion';   // 'motion' 速率/高度（双车用有向速度、动量、推力）| 'energy' | 'rotation'
const RECOIL_CURVE_END = 1.2;  // 本课原有一次播放的自动暂停时刻
const RECOIL_COLORS = ['#1646a6','#a44213','#6934a2','#147359'];
const emptyRecoilCurve = () => ({active:false,rows:[],release:null});
let recoilCurve = emptyRecoilCurve();
let rotVecOn = false;
let rotationVizPlan = null;
let rotationVisualState = null;
let rotationVisualItems = { vectors: [], lines: [] };
let curveAutoRotation = false;
let _rotVecSceneKey = '';
const _rotTelemetryScratch = new Map();

function setStrobe(on) {
  strobeOn = !!on;
  _strobeLastT = runtime.simT;
  viewport.setStrobe(strobeOn);
  const b = $('btnStrobe');
  if (b) b.classList.toggle('hot', strobeOn);
}
const _vecHudPool = [];
const _vecHudProj = new THREE.Vector3();
let _vecLegendSig = '';
function clearVectorHud() {
  for (const el of _vecHudPool) el.style.display = 'none';
}

// ---- R10/O-006 转动可视化状态切片 ----
function _mkRotTelemetryOut() {
  return {
    pos: [0, 0, 0], vel: [0, 0, 0], angvel: [0, 0, 0], speed: 0, mass: 0,
    momentum: 0, keTrans: 0, height: 0, dist: 0,
    torque: [0, 0, 0], angularMomentum: [0, 0, 0], constraintTorque: [0, 0, 0],
    quat: [0, 0, 0, 1], keRot: 0, keTotal: 0, power: 0,
  };
}
function rotationTelemetry(id) {
  let out = _rotTelemetryScratch.get(id);
  if (!out) { out = _mkRotTelemetryOut(); _rotTelemetryScratch.set(id, out); }
  return runtime.telemetryInto(id, out);
}
function computeRotationVisualState() {
  if (!rotationVizPlan || !rotationVizPlan.active) {
    rotationVisualState = null;
    rotationVisualItems = { vectors: [], lines: [] };
    return null;
  }
  rotationVisualState = buildRotationVisualState(rotationVizPlan, rotationTelemetry, {
    gravityY: doc.gravity ?? -9.81,
    selectedId,
    simT: runtime.simT,
  });
  rotationVisualItems = buildRotationVisualItems(rotationVisualState);
  return rotationVisualState;
}
function refreshRotationVizPlan() {
  _rotTelemetryScratch.clear();   // rebuild 换代后旧 id 遥测 scratch 不滞留
  rotationVizPlan = analyzeRotationViz(doc);
  const ownLever=doc.entities.length===4&&doc.entities.some(e=>e.params?.classLever==='beam');
  const key = rotationVizPlan.active ? (ownLever?'classLever:':'')+rotationVizPlan.kind : 'none';
  if (key !== _rotVecSceneKey) {
    _rotVecSceneKey = key;
    // The generic beam-only torque/vector is not the whole loaded assembly's torque.
    setRotVectors(rotationVizPlan.active&&!ownLever, { silent: true });
  } else if (!rotationVizPlan.active) {
    setRotVectors(false, { silent: true });
  } else {
    viewport.setRotationViz(rotVecOn);
  }
  const tab = $('curveTabRotation');
  if (tab) tab.style.display = rotationVizPlan.active ? '' : 'none';
  if (!rotationVizPlan.active) {
    if (curveMode === 'rotation') setCurveMode('motion');
    if (curveAutoRotation && curvesOn) setCurves(false);   // 自动打开的转动曲线不污染后续平动场景
    curveAutoRotation = false;
  }
  computeRotationVisualState();
  updateVecLegend();
}
function setRotVectors(on, opts = {}) {
  const want = !!on && !!(rotationVizPlan && rotationVizPlan.active);
  rotVecOn = want;
  viewport.setRotationViz(rotVecOn);
  const b = $('btnRotVectors');
  if (b) {
    b.classList.toggle('hot', rotVecOn);
    b.disabled = false;
    b.title = rotationVizPlan && rotationVizPlan.active
      ? '转动角量矢量：角动量 L、明确类型标注的力矩 τ 与力臂 r'
      : '转动角量矢量：当前不是可识别的转动教学场景';
  }
  if (on && !(rotationVizPlan && rotationVizPlan.active) && !opts.silent) toast('当前场景没有可识别的转动教学结构');
  computeRotationVisualState();
  updateVecLegend();
  if (!rotVecOn && !vectorsOn && !forcesOn && !viewport.forceFlashing()) clearVectorHud();
}
function updateVecLegend() {
  const el = $('vecLegend');
  if (!el) return;
  const fShow = forcesOn || viewport.forceFlashing();
  const rotShow = rotVecOn && rotationVizPlan && rotationVizPlan.active;
  if (!vectorsOn && !fShow && !rotShow) {
    el.classList.remove('on');
    el.innerHTML = '';   // R10/O-006：退出叠加层时旧角量/力矩文案不得残留给下一场景
    _vecLegendSig = '';
    return;
  }
  const hasRope = doc.entities.some((e) => e.type === 'rope');
  const hasSpring = doc.entities.some((e) => e.type === 'spring' || e.type === 'torsionSpring');
  const torqueLegends = rotShow && rotationVisualItems && rotationVisualItems.vectors
    ? [...new Set(rotationVisualItems.vectors.filter((x) => x.kind === 'torque').map((x) => x.legend))]
    : [];
  const hasArm = !!(rotShow && rotationVisualItems && rotationVisualItems.lines && rotationVisualItems.lines.length);
  const sig = `${vectorsOn ? 1 : 0}|${fShow ? 1 : 0}|${viewport.decompose ? 1 : 0}|${hasRope ? 1 : 0}|${hasSpring ? 1 : 0}|${rotShow ? 1 : 0}|${torqueLegends.join(',')}|${hasArm ? 1 : 0}`;
  if (sig === _vecLegendSig) return;
  _vecLegendSig = sig;
  const items = [];
  if (vectorsOn) items.push(['#0284c7', '速度 v']);
  if (fShow) {
    items.push(['#dc2626', '重力 G']);
    if (viewport.decompose) {
      items.push(['#22c55e', '支持力 N'], ['#f97316', '摩擦 f'], ['#06b6d4', '加速度 a']);
    } else {
      items.push(['#16a34a', '接触合力 F'], ['#06b6d4', '加速度 a']);
    }
    if (hasRope) items.push(['#d97706', '绳张力 T']);
    if (hasSpring) items.push(['#c7559a', '弹力 F弹']);
  }
  if (rotShow) {
    items.push(['#6d28d9', '角动量 L']);
    for (const lg of torqueLegends) items.push(['#b45309', lg]);
    if (hasArm) items.push(['#64748b', '力臂 r']);
  }
  el.innerHTML = '';
  for (const [color, text] of items) {
    const it = document.createElement('span');
    it.className = 'vl-i';
    const sw = document.createElement('span');
    sw.className = 'vl-sw';
    sw.style.background = color;
    const lb = document.createElement('span');
    lb.textContent = text;
    it.append(sw, lb);
    el.appendChild(it);
  }
  el.classList.toggle('on', items.length > 0);
}
let _vecPlacedRects = [];
function _placeVecHudBadge(idx, wx, wy, wz, text, color, dx = 0, dy = 0) {
  const layer = $('vecHudLayer');
  if (!layer) return;
  while (_vecHudPool.length <= idx) {
    const d = document.createElement('div');
    d.className = 'vec-lab';
    d.style.display = 'none';
    layer.appendChild(d);
    _vecHudPool.push(d);
  }
  const el = _vecHudPool[idx];
  _vecHudProj.set(wx, wy, wz).project(viewport.camera);
  if (!Number.isFinite(_vecHudProj.x) || !Number.isFinite(_vecHudProj.y) || _vecHudProj.z > 1) {
    el.style.display = 'none';
    return;
  }
  const stRect = stageVisibleRect();   // O-003：面板扣减后的真实可见舞台矩形（单真源）
  const baseX = stRect.left + (_vecHudProj.x * 0.5 + 0.5) * stRect.width + dx;
  const baseY = stRect.top + (-_vecHudProj.y * 0.5 + 0.5) * stRect.height + dy;
  // 数学排版后宽度不再与字符数线性相关（脚本更窄、分式更高）：按生产 DOM 实测并缓存，
  // 避免标签在安全区边缘/彼此避让时用旧估算而误藏或重叠。
  if (el._rawText !== text) {
    el._rawText = text;
    renderSubLineEl(el, text);
    el._mathWidth = 0;
    el._mathHeight = 0;
  }
  if (!el._mathWidth) {
    const prevDisplay = el.style.display;
    const prevVisibility = el.style.visibility;
    el.style.visibility = 'hidden';
    el.style.display = 'block';
    el._mathWidth = el.offsetWidth || 0;
    el._mathHeight = el.offsetHeight || 0;
    el.style.display = prevDisplay;
    el.style.visibility = prevVisibility;
  }
  const halfW = Math.max(30, (el._mathWidth || text.length * 7.2) / 2 + 6);
  const halfH = Math.max(11, (el._mathHeight || 22) / 2 + 3);
  const minX = stRect.left + halfW + 6;
  const maxX = stRect.right - halfW - 6;
  const minY = stRect.top + halfH + 8;
  const maxY = stRect.bottom - halfH - 8;
  if (baseX < minX || baseX > maxX || baseY < minY || baseY > maxY) {
    el.style.display = 'none';
    return;
  }
  let chosenY = null;
  for (const offY of [0, -22, 22, -42]) {
    const cy = baseY + offY;
    if (cy < minY || cy > maxY) continue;
    const x1 = baseX - halfW, y1 = cy - halfH, x2 = baseX + halfW, y2 = cy + halfH;
    const hit = _vecPlacedRects.some((r) => x1 < r.x2 + 4 && x2 > r.x1 - 4 && y1 < r.y2 + 3 && y2 > r.y1 - 3);
    if (!hit) {
      chosenY = cy;
      _vecPlacedRects.push({ x1, y1, x2, y2 });
      break;
    }
  }
  if (chosenY == null) {
    el.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  el.style.left = baseX.toFixed(0) + 'px';
  el.style.top = chosenY.toFixed(0) + 'px';
  el.style.color = color;
  el.style.borderColor = color;
}
// 教学标注只来自已发生的接触与真实轨迹；预估射程只用于给相机留画幅。
function throwPairScene() {
  if(doc.entities.length!==3)return null;
  const floor=doc.entities.find(e=>e.type==='ground'&&e.physics.body==='fixed');
  const balls=doc.entities.filter(e=>e.type==='sphere'&&Number.isFinite(e.params?.throwPairAngle));
  if(!floor||balls.length!==2||balls.some(e=>e.visible===false||e.physics.body!=='dynamic'||
     (e.physics.linDamping??0)!==0||e.physics.gravityScale!==1||e.physics.force?.some(Boolean)||e.physics.loads?.length||e.physics.charge))return null;
  const top=floor.transform.pos[1]+floor.params.sy/2;
  const g=-doc.gravity;
  if(!(g>0)||floor.transform.rot.some(x=>Math.abs(x)>1e-8)||
     balls.some(e=>{
       const [vx,vy,vz]=e.physics.linvel||[];
       const angle=Math.atan2(vy,Math.abs(vx))*180/Math.PI;
       return Math.abs(e.transform.pos[1]-top-e.params.radius)>1e-5||!(vy>0)||!(Math.abs(vz)<1e-8)||
         !Number.isFinite(angle)||Math.abs(angle-e.params.throwPairAngle)>.05;
     }))return null;
  if(Math.abs(Math.hypot(...balls[0].physics.linvel)-Math.hypot(...balls[1].physics.linvel))>.005)return null;
  return {floor,balls,top,g};
}
function throwPairRows(scene) {
  return scene.balls.map(e=>{
    const event=runtime.collisions.find(c=>c.landing?.id===e.id&&(c.a===scene.floor.id||c.b===scene.floor.id));
    const p=event?.landing?.point;
    const x0=e.transform.pos[0],z0=e.transform.pos[2],r=e.params.radius;
    const valid=p&&Math.abs(p[0]-scene.floor.transform.pos[0])+r<=scene.floor.params.sx/2&&
      Math.abs(p[2]-scene.floor.transform.pos[2])+r<=scene.floor.params.sz/2;
    const pts=runtime.trails.get(e.id)||[];
    const peak=pts.reduce((h,q)=>Math.max(h,q[1]-e.transform.pos[1]),0);
    return {e,hit:valid?event:null,range:valid?Math.hypot(p[0]-x0,p[2]-z0):null,peak};
  });
}
function focusThrowPair(scene) {
  if(!scene||viewport.isUserCamOverridden()||!viewport.camera.isPerspectiveCamera)return false;
  const points=scene.balls.flatMap(e=>{
    const p=e.transform.pos,v=e.physics.linvel;
    return [p,[p[0]+2*v[0]*v[1]/scene.g,p[1]+v[1]*v[1]/(2*scene.g),p[2]]];
  });
  const min=[0,1,2].map(k=>Math.min(...points.map(p=>p[k]))-.25);
  const max=[0,1,2].map(k=>Math.max(...points.map(p=>p[k]))+.25);
  const target=min.map((x,i)=>(x+max[i])/2),dir=new THREE.Vector3(.035,.36,1).normalize().toArray();
  const dist=fitCameraDistanceForBox({min,max},target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.25,marginY:.18,minDistance:4});
  viewport.snapToPose(target.map((x,i)=>x+dir[i]*dist),target);
  return true;
}
const throwPairPausedAt=new WeakMap();
let throwHudWasActive=false;
let dropPairHudWasActive=false;
function simpleSlopeBox(entities) {
  if (entities.length < 2 || entities.length > 3 ||
      entities.some(e => !['box', 'ramp', 'ground'].includes(e.type))) return null;
  const box = entities.find(e => e.type === 'box' && e.physics?.body === 'dynamic' && !e.locked && e.visible !== false);
  const ramp = entities.find(e => e.type === 'ramp' && e.physics?.body === 'fixed' && e.visible !== false);
  if (!box || !ramp || entities.some(e => (e !== box && e !== ramp && (e.type !== 'ground' || e.physics?.body !== 'fixed')) ||
      e.attach?.length || e.joints?.length) || ramp.transform.rot.some(x => Math.abs(x) > 1e-6)) return null;
  return { box, ramp };
}
function focusSlopeOverview({ ramp, box }) {
  // 正视坡面与坡底水平线，不把接引地面全算进取景。
  const [x, y, z] = ramp.transform.pos;
  const { length, height, width } = ramp.params;
  const ty = y + Math.max(height, box.transform.pos[1] - y + box.params.sy / 2) * 0.52;
  const dist = Math.max(2.4, Math.hypot(length, height, width) * 1.56);
  viewport.snapToPose([x, ty + dist * 0.035, z + dist], [x, ty, z]);
}
function teachingSlopeRelease(d) {
  const scene = simpleSlopeBox(d.entities);
  if (!scene) return null;
  const { box, ramp } = scene;
  if (box.physics.force?.some(Boolean) || box.physics.loads?.length || box.physics.lockRotation ||
      box.physics.linvel?.some(Boolean) || box.physics.angvel?.some(Boolean)) return null;
  const th = Math.atan2(ramp.params.height, ramp.params.length);
  return Math.abs(box.transform.rot[2] + th) < .02 ? scene : null;
}
function cradleSpringMeasured(d){
  const c=findSpringCradle(d);
  if(!c||d!==doc||_probing||runtime.simT<=0)return null;
  const e=c.spring,bs=e.attach.map(id=>runtime.binds.get(id));
  if(!runtime.binds.get(e.id)?.isLink||bs.some(b=>!b?.body||!b?.mesh))return null;
  const others=new Set(c.balls.filter(x=>x!==c.ball).map(x=>x.id));
  const collision=runtime.collisions.find(q=>q.pairKind==='dyn'&&
    ((q.a===c.ball.id&&others.has(q.b))||(q.b===c.ball.id&&others.has(q.a))));
  if(!collision)return null;
  const [a,b]=bs.map(x=>x.mesh.position);
  const dx=a.distanceTo(b)-runtime.springSurfacePad(e)-e.params.restLength;
  if(!Number.isFinite(dx)||Math.abs(dx)<.002)return null;
  return {t:runtime.simT,dx,force:Math.abs(e.params.stiffness*dx),mid:a.clone().lerp(b,.5).toArray()};
}
function slopeCoulomb(d){
  const q=teachingSlopeRelease(d);if(!q)return null;
  const th=Math.atan2(q.ramp.params.height,q.ramp.params.length), g=Math.abs(d.gravity)*(q.box.physics.gravityScale??1);
  const mass=q.box.physics.mass, mg=mass*g, normal=mg*Math.cos(th), needed=mg*Math.sin(th), crit=Math.tan(th);
  const coeff=[q.box.physics.friction,q.ramp.physics.friction];
  const mu=q.ramp.physics.slopeContactFrictionRule==='min'?Math.min(...coeff):(coeff[0]+coeff[1])/2;
  if(![th,mg,normal,needed,crit,mu,...coeff].every(Number.isFinite)||normal<=0)return null;
  return {...q,th,g,mg,normal,needed,crit,mu,limit:mu*normal,canHold:mu>=crit};
}
function slopeContactEstimate(slope,id) {
  const raw=runtime.contactForces.get(id);
  if(!raw||slope?.box?.id!==id||!runtime.contactPairs.has([id,slope.ramp.id].sort().join('|')))return raw;
  const b=runtime.binds.get(id)?.body;
  if(!b||slope.box.physics.force?.some(Boolean)||slope.box.physics.loads?.length)return raw;
  // The generic velocity difference includes Rapier's retained linear damping.
  // On this isolated slope estimate only the contact contribution, not damping.
  const v=b.linvel(), k=b.mass()*b.linearDamping();
  return [raw[0]+k*v.x,raw[1]+k*v.y,raw[2]+k*v.z];
}
function slopeTutorObservation(question,d){
  const q=slopeCoulomb(d);
  const s=question.normalize('NFKC');
  if(!q||!/静止|静摩擦|摩擦|加速度|受力|下滑/.test(s)||/空气阻力|板块叠放|慢放|特写|演示|倍速|回放|频闪|关闭|隐藏/.test(s))return null;
  const edit=/^(?:请)?(?:只|仅)?(?:把|将|修改|调|降低|提高|增加|减少)/.test(s);
  const model='这里的 Rapier 接触只有一个共同摩擦系数 μ，不能单独修改静摩擦而保持动摩擦系数不变。';
  const pair=[q.box.id,q.ramp.id].sort().join('|'), t=runtime.telemetry(q.box.id), measured=runtime.accels.get(q.box.id);
  const a=measured&&runtime.contactPairs.has(pair)?measured[0]*Math.cos(q.th)-measured[1]*Math.sin(q.th):null;
  const calc='需静摩擦 '+q.needed.toFixed(2)+' N，现上限 '+q.limit.toFixed(2)+' N；临界 μ = tanθ = '+q.crit.toFixed(3)+'。';
  const movement=q.canHold?'静摩擦足以平衡，方块可以保持静止，不是锁死。':
    '静摩擦不足，方块会沿坡滑下；不计阻尼的参考 a∥ = '+(q.g*(Math.sin(q.th)-q.mu*Math.cos(q.th))).toFixed(2)+' m/s²。';
  return {answer:edit?'没有修改画布。'+model+'若要只改这对共同 μ，请在「审题建场」写“只把斜面与木块间的接触摩擦系数降到0.20，其他不变”。':
    calc+movement+(a==null?'':' 当前接触实测 a∥ '+a.toFixed(3)+' m/s²（t='+runtime.simT.toFixed(3)+' s）。'),
    steps:edit?[]:['重力竖直向下，沿坡分力为 '+q.needed.toFixed(2)+' N；支持力垂直坡面，参考 '+q.normal.toFixed(2)+' N。',
      '静摩擦只取平衡所需值，并不总等于 μN；滑动时摩擦逆着沿坡运动。画布按速度差扣除线性阻尼估算接触力。'+model],
    formula:edit?'':(q.canHold?'fₛ = mg sinθ ≤ μN；a∥ = 0':'μ < tanθ；理想 a∥ = g(sinθ − μcosθ)'),
    takeaway:t&&a!=null?'真实接触读数不等于直接抄入的解析值。':'先判断是否会滑，再选择静力式或滑动式。',
    callout:null,actions:!edit&&/打开.*受力|开启.*分解/.test(s)?[{type:'setOverlays',forces:true,decompose:true}]:[],followups:[]};
}
function lessonSubstitution(plan, d, moment, tip=null) {
  if(tip?.springCradleReadout){
    const m=cradleSpringMeasured(d);
    return m?'t='+m.t.toFixed(3)+' s 实测：'+(m.dx<0?'压缩':'伸长')+' '+(100*Math.abs(m.dx)).toFixed(1)+' cm，胡克弹力 '+m.force.toFixed(2)+' N'
      :'尚未测到这一端受撞后的弹簧形变。';
  }
  const slope = slopeCoulomb(d);
  if (!slope) return substitutionLine(plan, d, moment);
  return '若不倾倒：需静摩擦 '+slope.needed.toFixed(2)+' N，上限 '+slope.limit.toFixed(2)+
    ' N；'+(slope.canHold?'可平衡':'不足，会下滑')+'（临界 μ='+slope.crit.toFixed(3)+'）';
}
function holdSimpleSlopeView() {
  if (aiCamDirectOn) return false;
  const scene = simpleSlopeBox(doc.entities);
  if (!scene) return false;
  const { box, ramp } = scene;
  const p = runtime.binds.get(box.id)?.mesh?.position;
  return !!p && Math.abs(p.x - ramp.transform.pos[0]) <= ramp.params.length / 2 + box.params.sx / 2;
}
let rodPairHudWasActive=false,ampPairHudWasActive=false;
function amplitudePendulumLive(row) {
  return !replaying&&!_probing?samplePendulumAmplitude(row,runtime.trails,runtime.trailTimes):null;
}
function focusAmplitudePendulums() {
  const rows=pendulumAmplitudeModels(doc);
  if(rows.length!==2||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return false;
  const [l,r]=rows,L=Math.max(l.length,r.length),z=l.pivot[2];
  const box={min:[l.pivot[0]-l.length*Math.sin(l.theta)-.22*L,Math.min(l.pivot[1]-l.length,r.pivot[1]-r.length)-.16*L,z-.18*L],
    max:[r.pivot[0]+r.length*Math.sin(r.theta)+.22*L,Math.max(l.pivot[1],r.pivot[1])+.26*L,z+.18*L]};
  const target=box.min.map((x,i)=>(x+box.max[i])/2),dir=new THREE.Vector3(.012,.15,1).normalize().toArray();
  const dist=fitCameraDistanceForBox(box,target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.17,marginY:.17});
  return Number.isFinite(dist)&&(viewport.snapToPose(target.map((x,i)=>x+dir[i]*dist),target),true);
}
function rodPairModels() {
  if(doc.entities.length!==4||doc.entities.filter(e=>e.params?.pairedRod===true).length!==2)return [];
  const result=findCompoundPendulums(doc);
  return result.invalid.length||result.pendulums.length!==2?[]:
    result.pendulums.sort((a,b)=>a.pivot[0]-b.pivot[0]);
}
function rodPairLivePeriod(row) {
  if(_probing)return null;
  const track=runtime.trails.get(row.rodId)||[],times=runtime.trailTimes.get(row.rodId)||[];
  return measurePeriodFromAngles(anglesFromTrail(track,row.pivot,row.axis),times,{zeroOnly:true});
}
function focusRodPair() {
  const rows=rodPairModels();
  if(rows.length!==2||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return false;
  const L=Math.max(...rows.map(q=>q.length)), [a,b]=rows.map(q=>q.pivot);
  const box={min:[a[0]-.18*L,a[1]-1.09*L,a[2]-.09*L],max:[b[0]+.18*L,b[1]+.23*L,b[2]+.09*L]};
  const target=box.min.map((x,i)=>(x+box.max[i])/2),dir=new THREE.Vector3(.045,.12,1).normalize().toArray();
  const dist=fitCameraDistanceForBox(box,target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.17,marginY:.18});
  viewport.snapToPose(target.map((x,i)=>x+dir[i]*dist),target);
  return true;
}
let rollingPairHudWasActive=false;
function rollingPairModels() {
  return doc.entities.length===3?doc.entities.filter(e=>e.visible!==false&&e.params?.rollingPair===true):[];
}
function rollingPairProbeWindow() {
  if(rollingPairModels().length!==2)return null;
  const st=analyzeRollingInertiaRace(doc).systems[0];
  return st?Math.max(1.6,.25+Math.max(...st.racers.map(x=>x.theoryTime))):null;
}
function focusRollingPair() {
  if(rollingPairModels().length!==2||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return false;
  const ramp=doc.entities.find(e=>e.type==='ramp'),q=rollingRaceGeometry(ramp);
  if(!q)return false;
  const [x,y,z]=ramp.transform.pos,L=q.L/2,W=ramp.params.width/2,R=Math.max(...rollingPairModels().map(e=>e.params.radius));
  const box={min:[x-L,y,z-W],max:[x+L+R,y+q.H+2.1*R,z+W]};
  const target=box.min.map((a,i)=>(a+box.max[i])/2),dir=new THREE.Vector3(.86,.73,1.45).normalize().toArray();
  const dist=fitCameraDistanceForBox(box,target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.15,marginY:.2});
  viewport.snapToPose(target.map((a,i)=>a+dir[i]*dist),target);
  return true;
}
function rollingPairBadge(e,geometry) {
  const mesh=runtime.binds.get(e.id)?.mesh;
  if(!mesh||!geometry)return null;
  const name=e.physics.inertia.shape==='ring'?'薄圆环':'实心圆柱';
  const rows=_probing?[]:(runtime.rotTrails.get(e.id)||[]);
  // Ignore samples past the slope edge (the first wheel can already be falling).
  const index=rows.findLastIndex(p=>rollingSlopeCoordinate(p.pos,e.params.radius,geometry)<=geometry.hyp);
  const last=rows[index];
  if(!last||last.t<.12)return {at:mesh.position.toArray(),text:name+' · 等待释放'};
  const tangent=geometry.tangent;
  const speed=p=>p.linvel[0]*tangent[0]+p.linvel[1]*tangent[1];
  const first=rows.findLast((p,i)=>i<index&&p.t<=last.t-.22&&p.t>=.32);
  const a=first?(speed(last)-speed(first))/(last.t-first.t):null;
  const v=speed(last),wR=Math.abs(last.wz)*e.params.radius,sliding=v>.25&&Math.abs(v-wR)>.075*v;
  return {at:last.pos,text:name+(sliding?' · 在滑':'')+(a==null?'':' · a '+a.toFixed(2)+' m/s²')+' · v '+v.toFixed(2)+' / ωR '+wR.toFixed(2)+' m/s'};
}
let buoyantCubeHudWasActive=false;
const comparisonPausedAt=new WeakMap();
let elevatorHudWasActive=false;
function elevatorScaleRows(){
  const rows=runtime.elevatorScales;
  if(doc.entities.length!==6||rows?.length!==3||rows.some(q=>!q.load||q.scale.entity.visible===false||q.load.entity.visible===false))return [];
  return rows.slice().sort((a,b)=>a.scale.elevatorDrive.lane-b.scale.elevatorDrive.lane);
}
let recoilHudWasActive=false;
function cartRecoilLive(){
  if(doc.entities.length<4)return null;
  const spring=doc.entities.find(e=>e.type==='spring'&&e.params?.recoilContact===true);
  const bound=spring&&runtime.binds.get(spring.id),st=bound?.recoilSpring;
  const track=doc.entities.find(e=>e.type==='ground'&&e.params?.recoilTrack&&e.physics.friction===0);
  if(!st||!track)return null;
  // Preserve the four-object setup and its existing lesson controls if the
  // teacher adds only real, noncolliding measurement gates for these carts.
  if(doc.entities.length>4&&doc.entities.some(e=>{
    if(e===spring||e===track||st.pair.some(c=>c.entity.id===e.id))return false;
    if(e.type!=='timer'||e.physics.body!=='fixed'||e.joints?.length||e.physics.force||e.physics.loads?.length||
        e.physics.gravitating||e.physics.charge||e.attach?.length!==1||!st.pair.some(c=>c.entity.id===e.attach[0]))return true;
    const g=runtime.binds.get(e.id);
    return !g?.mesh?.userData?.photoWindow||!!g.collider;
  }))return null;
  const carts=st.pair.slice().sort((a,b)=>a.entity.transform.pos[0]-b.entity.transform.pos[0]);
  const rows=carts.map(b=>({b, m:b.body.mass(), p:b.body.translation(),v:b.body.linvel()}));
  const [l,r]=rows, rest=spring.params.restLength;
  const thermalFree=rows.every(x=>x.b.entity.physics.friction===0&&x.b.entity.physics.linDamping===0&&
    !x.b.entity.physics.force&&!x.b.entity.physics.loads?.length&&!x.b.entity.joints?.length);
  if(!thermalFree)return null;
  const x=st.releasedAt==null?Math.max(0,rest-Math.hypot(r.p.x-l.p.x,r.p.y-l.p.y,r.p.z-l.p.z)+bound.springPad):0;
  return {spring,st,x,rows,px:l.m*l.v.x+r.m*r.v.x,
    KE:rows.reduce((acc,q)=>acc+.5*q.m*(q.v.x*q.v.x+q.v.y*q.v.y+q.v.z*q.v.z),0),PE:.5*spring.params.stiffness*x*x};
}
let classOrbitHudWasActive=false;
function classOrbitPeriod(){
  const q=runtime.orbitComparison;
  const e=q&&getEntity(doc,q.ids[0]);
  if(!e)return null;
  const r=Math.hypot(...e.transform.pos);
  return 1.004*2*Math.PI*Math.sqrt(r**3/q.mu);  // one measured circular period + fixed-step margin
}
function focusClassOrbit(){
  const q=runtime.orbitComparison;
  if(!q||!classOrbitPeriod()||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return;
  const e=getEntity(doc,q.ids[0]),r=Math.hypot(...e.transform.pos),c=q.center.pos;
  const bounds={min:[c[0]-1.13*r,c[1]-.1,c[2]-1.13*r],max:[c[0]+1.13*r,c[1]+.4,c[2]+1.13*r]};
  const dir=new THREE.Vector3(.015,1,.16).normalize().toArray(),
    dist=fitCameraDistanceForBox(bounds,c,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.11,marginY:.13});
  viewport.snapToPose(c.map((x,i)=>x+dir[i]*dist),c);
}
function classOrbitRead(){
  const q=runtime.orbitComparison;if(!q)return null;
  const c=q.center.pos;
  const rows=q.ids.map((id,i)=>{
    const e=getEntity(doc,id), o=runtime.telemetry(id);
    if(!e||!o)return null;
    const radius=p=>Math.hypot(p[0]-c[0],p[1]-c[1],p[2]-c[2]);
    const r=radius(o.pos), v=o.speed, r0=radius(e.transform.pos), v0=Math.hypot(...e.physics.linvel);
    const points=runtime.trails.get(id)||[], times=runtime.trailTimes.get(id)||[];
    let lo=null,hi=null,slowT=null,fastT=null, vLo=null,vHi=null,lastA=null,wrap=0;
    for(const [j,pt] of points.entries()){
      const rr=radius(pt);
      if(lo==null||rr<lo){lo=rr;vLo=pt[3];fastT=times[j];}
      if(hi==null||rr>hi){hi=rr;vHi=pt[3];slowT=times[j];}
      const a=Math.atan2(pt[2]-c[2],pt[0]-c[0]);
      if(lastA!=null&&lastA-a>Math.PI)wrap++;
      lastA=a;
    }
    const az=lastA!=null?lastA+wrap*2*Math.PI:0;
    const [rx,rz]=[o.pos[0]-c[0],o.pos[2]-c[2]];
    const h=rx*o.vel[2]-rz*o.vel[0], energy=.5*v*v-q.mu/r, initial=.5*v0*v0-q.mu/r0;
    const ecc=Math.abs(r0*v0*v0/q.mu-1), a=-q.mu/(2*initial);
    return {id,pos:o.pos,r,v,r0,v0,lo,hi,fastT,slowT,vLo,vHi,energy,h,e0:initial,h0:r0*v0,n:points.length,az,
      predictedPeri:a*(1-ecc),predictedApo:a*(1+ecc),eccited:lo!=null?(hi-lo)/(hi+lo):null};
  });
  return rows.every(Boolean)?{mu:q.mu,at:c,rows}:null;
}
function classOrbitCheck(q){
  const [a,b]=q.rows, errors=q.rows.map(r=>Math.abs((r.energy-r.e0)/r.e0));
  const completed=a.az>=2*Math.PI-.025&&b.az>=2*Math.PI-.025&&a.n>=45&&b.n>=45;
  const pass=completed&&a.hi-a.lo<Math.max(.002,a.r0*.002)&&b.r0-b.lo>.1*b.r0&&
    Math.abs(b.lo-b.predictedPeri)<Math.max(.008,b.r0*.008)&&Math.abs(b.hi-b.predictedApo)<.02&&
    errors.every(e=>e<.003)&&q.rows.every(r=>Math.abs(r.h/r.h0-1)<1e-5);
  return {pass,completed,errors};
}
function classOrbitBadges(q,idx){
  const [x,y,z]=q.at, words=['圆轨粒子','亚圆速粒子'], colors=['#1548a1','#99450c'];
  _placeVecHudBadge(idx++,x,y+.15,z,'固定中心 · μ = '+q.mu.toFixed(3)+' m³/s² · 独立试验粒子','#495a7f',0,-12);
  for(const [i,r] of q.rows.entries()){
    const [a,b,c]=r.pos;
    _placeVecHudBadge(idx++,a,b,c,words[i]+' · r '+r.r.toFixed(3)+' m · v '+r.v.toFixed(3)+' m/s',colors[i],0,i?21:-15);
    if(r.n>=12&&r.lo!=null)_placeVecHudBadge(idx++,x-r.r0*.8,y,z+(i?.76:.60)*r.r0,
      words[i]+'已采半径 '+r.lo.toFixed(3)+'–'+r.hi.toFixed(3)+' m',colors[i],0,i?13:-10);
  }
  return idx;
}
let classLeverHudWasActive=false;
function classLeverStation(){
  if(doc.entities.length!==4)return null;
  const [pivot,beam,left,right]=['pivot','beam','left','right'].map(role=>doc.entities.find(e=>e.params?.classLever===role));
  if(!right||!left||!beam||!pivot||[pivot,beam,left,right].some(e=>e.visible===false))return null;
  const bind=e=>runtime.binds.get(e.id), bb=bind(beam)?.body;
  const rev=pivot.joints?.[0], near=(a,b)=>a?.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<1e-7);
  if(pivot.joints?.length!==1||rev?.type!=='revolute'||rev.target!==beam.id||rev.limits||!near(rev.axis,[0,0,1])||
     !near(rev.anchor2,[0,0,0])||!bb?.isDynamic()||!bind(pivot)?.body?.isFixed()||
     runtime.jointFailures.length||runtime.jointStats.created!==3||!beam.joints||beam.joints.length!==2)return null;
  for(const e of [beam,left,right]){
    if(!bind(e)?.body?.isDynamic()||e.physics.lockRotation||e.physics.force||e.physics.loads?.length||
       e.physics.linDamping||e.physics.angDamping||e.physics.gravityScale!==1||e.physics.linvel?.some(v=>v)||e.physics.angvel?.some(v=>v))return null;
  }
  if(!near(beam.transform.rot,[0,0,0])||left.joints?.length||right.joints?.length)return null;
  for(const load of [left,right]){
    const expected=classLeverWeld(beam,load), j=beam.joints.find(x=>x.target===load.id);
    if(j?.type!=='fixed'||!near(j.anchor1,expected.anchor1)||!near(j.anchor2,expected.anchor2)||
      Math.abs(load.transform.pos[1]+load.params.sy/2-beam.transform.pos[1]+beam.params.sy/2)>1e-6)return null;
  }
  const model=analyzeLeverAssembly(doc,pivot,rev);
  if(!model.valid)return null;
  return {pivot,beam,left,right,bb,model,pcs:[bind(left),bind(right)]};
}
function measureClassLever(q){
  return compareLeverStation(q.model,runtime.rotTrails.get(q.beam.id)||[],{alphaWindow:.153});
}
function focusClassLever(){
  const q=classLeverStation();if(!q||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return;
  const [x,y,z]=q.model.pivot,L=q.beam.params.sx/2;
  const box={min:[x-L-.1,y-L-.2,z-.24],max:[x+L+.1,y+.7,z+.23]};
  const target=[x,y-.12,z],dir=new THREE.Vector3(.035,.115,1).normalize().toArray();
  const d=fitCameraDistanceForBox(box,target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.13,marginY:.07});
  viewport.snapToPose(target.map((v,i)=>v+d*dir[i]),target);
}
function classLeverBadge(q,idx){
  const [x,y,z]=q.model.pivot, term=(v,d=3)=>Number(v.toFixed(d))===0?(0).toFixed(d):(v>0?'+':'')+v.toFixed(d);
  let sum=0;
  for(const [i,b] of q.pcs.entries()){
    const p=b.body.translation(),m=b.body.mass(),arm=p.x-x,tau=arm*m*doc.gravity;
    sum+=tau;
    _placeVecHudBadge(idx++,p.x,p.y-.105,p.z,(i?'右':'左')+'砝码 '+m.toFixed(2)+' kg · 水平臂 '+Math.abs(arm).toFixed(3)+' m · τz '+term(tau)+' N·m',i?'#9a3412':'#1d4ed8',0,10);
  }
  const p=q.bb.translation();sum+=(p.x-x)*q.bb.mass()*doc.gravity;
  _placeVecHudBadge(idx++,x,y+.34,z,'中心自由铰支 · 合重力矩 τz '+term(sum)+' N·m','#3730a3',0,-11);
  if(mode==='run'&&runtime.simT>.03){
    const fit=measureClassLever(q).measured;
    const w=q.bb.angvel().z;
    const a=fit?.enough?' · 实测初段 αz '+term(fit.alphaMeas)+' rad/s²':'';
    _placeVecHudBadge(idx++,x,y-.62,z,'ωz '+term(w)+' rad/s'+a,'#0e674d',0,11);
  }
  return idx;
}
function focusCartRecoil(){
  if(!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return false;
  const q=cartRecoilLive();if(!q)return false;
  const [l,r]=q.rows, y=l.b.entity.transform.pos[1], span=.5+q.spring.params.restLength;
  const dx0=Math.max(.08,q.spring.params.restLength+runtime.binds.get(q.spring.id).springPad-
    (r.b.entity.transform.pos[0]-l.b.entity.transform.pos[0]));
  const e0=.5*q.spring.params.stiffness*dx0*dx0;
  const extent=(row)=>span+1.2*Math.sqrt(2*e0/row.m);
  const b={min:[-extent(l),y-.24,-.37],max:[extent(r),y+.64,.37]};
  const target=b.min.map((a,i)=>(a+b.max[i])/2), dir=new THREE.Vector3(.025,.21,1).normalize().toArray();
  const dist=fitCameraDistanceForBox(b,target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.10,marginY:.15});
  viewport.snapToPose(target.map((v,i)=>v+dir[i]*dist),target);
  return true;
}
function focusElevatorScales(){
  const rows=elevatorScaleRows();
  if(rows.length!==3||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return false;
  const [l,,r]=rows.map(q=>q.scale.entity.transform.pos);
  const maxY=Math.max(...rows.map(q=>q.scale.entity.transform.pos[1]+
    (q.scale.elevatorDrive.v0+.5*Math.max(0,q.scale.elevatorDrive.ay)*q.scale.elevatorDrive.duration)*q.scale.elevatorDrive.duration));
  const box={min:[l[0]-.52,Math.min(l[1],r[1])-.25,-.32],max:[r[0]+.52,maxY+.68,.32]};
  const target=box.min.map((x,i)=>(x+box.max[i])/2),dir=new THREE.Vector3(.02,.13,1).normalize().toArray();
  const dist=fitCameraDistanceForBox(box,target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.12,marginY:.12});
  viewport.snapToPose(target.map((x,i)=>x+dir[i]*dist),target);
  return true;
}
function buoyantCubeRows(){
  if(doc.entities.length!==4)return [];
  const blocks=doc.entities.filter(e=>e.visible!==false&&e.type==='box'&&e.params?.buoyantCube);
  const tanks=doc.entities.filter(e=>e.visible!==false&&e.type==='tank'&&e.params?.buoyantCubeTank);
  if(tanks.length!==2||blocks.length!==2)return [];
  return tanks.map(t=>{
    const bounds=tankLiquidBounds(t.transform.pos,t.params);
    const e=blocks.find(b=>[0,2].every(i=>Math.abs(b.transform.pos[i]-t.transform.pos[i])<1e-7));
    if(!e)return null;
    const {sx,sy,sz}=e.params,volume=sx*sy*sz;
    return {t,e,bounds,volume,half:sy/2,rho:t.params.density,m:e.physics.mass};
  }).filter(Boolean);
}
function focusBuoyantCubes(){
  const rows=buoyantCubeRows();
  if(rows.length!==2||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return false;
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const {t} of rows){
    const dims=[t.params.sx,t.params.sy,t.params.sz];
    for(let i=0;i<3;i++){min[i]=Math.min(min[i],t.transform.pos[i]-dims[i]/2);max[i]=Math.max(max[i],t.transform.pos[i]+dims[i]/2);}
  }
  const target=min.map((v,i)=>(v+max[i])/2),dir=new THREE.Vector3(.065,.23,1).normalize().toArray();
  const d=fitCameraDistanceForBox({min,max},target,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.10,marginY:.15});
  viewport.snapToPose(target.map((v,i)=>v+d*dir[i]),target);
  return true;
}
function buoyantCubeBadge(row){
  const b=runtime.binds.get(row.e.id);
  if(!b?.body||!b.mesh)return null;
  const at=b.mesh.position.toArray(),g=Math.abs(doc.gravity),r=_probing?null:b._cubeFluid;
  const name=row.e.name;
  if(_probing||runtime.simT<=0)return {at,text:name+' · 等待释放'};
  if(!r)return {at,text:name+' · 未检测到浸没'};
  if(r.sources.length!==1||r.sources[0]!==row.t.id)return {at,text:name+' · 水槽归属失效'};
  const [vx,vy,vz]=['x','y','z'].map(k=>b.body.linvel()[k]),q=b.body.rotation();
  if(Math.hypot(q.x,q.y,q.z)>.04)return {at,text:name+' · 已倾转，当前不是正放模型'};
  const submerged=r.volume/row.volume, G=b.body.mass()*g;
  const gap=at[1]-row.half-row.bounds.min[1];
  const phase=gap<.01?'触底':vy<-.03?'下沉':vy>.03?'上浮':Math.hypot(vx,vy,vz)<.018&&Math.abs(r.buoyancy-G)<.02*G?'漂浮':'近静止';
  const frac=Math.min(100,submerged*100);
  return {at,text:name+' · '+phase+' · 浸没 '+frac.toFixed(0)+'% · 浮 '+r.buoyancy.toFixed(1)+' N / 重 '+G.toFixed(1)+' N'};
}
let pairChargeArrow=null;
function hasPointChargePair(){
  return doc.entities.length===4&&doc.entities.some(e=>e.pointPairField);
}
function focusChargePair(){
  if(!hasPointChargePair()||!viewport.camera.isPerspectiveCamera||viewport.isUserCamOverridden())return false;
  const q=runtime.sampleChargePairMidpoint();
  if(!q)return false;
  const [l,r]=q.sources.map(row=>row.center),d=r[0]-l[0];
  const box={min:[l[0]-.35*d,l[1]-.44*d,l[2]-.15*d],max:[r[0]+.35*d,r[1]+.32*d,r[2]+.15*d]};
  const dir=new THREE.Vector3(.015,.12,1).normalize().toArray();
  const dist=fitCameraDistanceForBox(box,q.mid,dir,{fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.20,marginY:.20});
  viewport.snapToPose(q.mid.map((v,i)=>v+dir[i]*dist),q.mid);
  return true;
}
function syncChargePairArrow(q){
  const e=q?Math.hypot(...q.E):0,show=e>1e-8;
  if(!show&&!pairChargeArrow)return;
  if(show){
    const len=(q.sources[1].center[0]-q.sources[0].center[0])*.27;
    const sig=[...q.mid,...q.E,len].join(',');
    if(pairChargeArrow?.visible&&pairChargeArrow.userData.staticSample===sig)return;
    const direction=new THREE.Vector3(...q.E).multiplyScalar(1/e);
    if(!pairChargeArrow){
      pairChargeArrow=new THREE.ArrowHelper(direction,new THREE.Vector3(...q.mid),len,0x1d4ed8);
      pairChargeArrow.name='chargePairMidpointE';
      viewport.scene.add(pairChargeArrow);
    }
    pairChargeArrow.position.fromArray(q.mid);
    pairChargeArrow.setDirection(direction);
    pairChargeArrow.setLength(len,len*.33,len*.22);
    pairChargeArrow.userData.staticSample=sig;
  }
  if(pairChargeArrow.visible!==show||show)viewport.markDirty();
  pairChargeArrow.visible=show;
}
function updateVectorHud() {
  const fShow = forcesOn;
  const rotShow = !!(rotVecOn && rotationVisualItems && (rotationVisualItems.vectors.length || rotationVisualItems.lines.length));
  updateVecLegend();
  const pairHud=dropPairBalls().length===2;
  const throwScene=throwPairScene(), throwRows=throwScene?throwPairRows(throwScene):[];
  throwHudWasActive=!!throwScene;
  const amps=pendulumAmplitudeModels(doc), rods=rodPairModels(), rollers=rollingPairModels(), buoy=buoyantCubeRows(), scales=replaying?[]:elevatorScaleRows();
  const chargePair=hasPointChargePair(),charge=chargePair&&!replaying?runtime.sampleChargePairMidpoint():null;
  syncChargePairArrow(charge);
  const recoil=replaying||_probing?null:cartRecoilLive();
  const lever=replaying||_probing?null:classLeverStation();
  const orbits=replaying||_probing?null:classOrbitRead();
  recoilHudWasActive=!!recoil; classLeverHudWasActive=!!lever; classOrbitHudWasActive=!!orbits;
  elevatorHudWasActive=scales.length===3;
  buoyantCubeHudWasActive=buoy.length===2;
  rollingPairHudWasActive=rollers.length===2;
  rodPairHudWasActive=rods.length===2; ampPairHudWasActive=amps.length===2;
  dropPairHudWasActive=pairHud;
  if (!vectorsOn && !fShow && !rotShow && !pairHud && !throwScene && !rods.length && !amps.length && !rollers.length && buoy.length!==2 && !scales.length && !chargePair && !recoil && !lever && !orbits) { clearVectorHud(); return; }
  const dyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  if (!dyn.length && !rotShow && !chargePair) { clearVectorHud(); return; }
  _vecPlacedRects = [];
  for (const hid of ['teachCard', 'vecLegend', 'consbar', 'curvePanel']) {
    const hel = $(hid);
    if (!hel) continue;
    const hst = getComputedStyle(hel);
    if (hst.display === 'none' || Number(hst.opacity) < 0.05) continue;
    const hr = hel.getBoundingClientRect();
    if (hr.width > 4 && hr.height > 4) _vecPlacedRects.push({ x1: hr.left, y1: hr.top, x2: hr.right, y2: hr.bottom });
  }
  // 少于等于3个动体全部标量，多体（如牛顿摆）聚焦选中体+速度最显著2个，避免屏幕贴签拥挤
  const cands = [];
  for (const e of dyn) {
    const b = runtime.binds.get(e.id);
    if (!b || !b.mesh) continue;
    // Boris 粒子必须读 bind.particle.vel 的当前积分态；命中吸收后 vel 已清零，
    // 绝不能借壳 e.physics.linvel 的初始题给值让 HUD 永远显示陈旧速度。
    const pv = (!b.body && b.particle) ? b.particle.vel : null;
    const lv = b.body ? b.body.linvel() : null;
    const sp = pv ? Math.hypot(pv[0], pv[1], pv[2]) : (lv ? Math.hypot(lv.x, lv.y, lv.z) : (e.physics.linvel ? Math.hypot(...e.physics.linvel) : 0));
    const cf = runtime.contactForces.get(e.id);
    const cfMag = cf ? Math.hypot(cf[0], cf[1], cf[2]) : 0;
    cands.push({ e, b, sp, score: (e.id === selectedId ? 1e6 : 0) + sp * 10 + cfMag });
  }
  const chainFocusOnly = !!(agentPlan && agentPlan.complexChain);
  const pick = chainFocusOnly
    ? cands.sort((a, b) => b.score - a.score).slice(0, 1)
    : (cands.length <= 3 ? cands : cands.sort((a, b) => b.score - a.score).slice(0, 2));
  const gMag = Math.abs(doc.gravity ?? -9.81);
  const slopeBox = fShow && viewport.decompose ? simpleSlopeBox(doc.entities) : null;
  const _helHudAssess = vectorsOn ? assessHelicalLayout(doc, { enabledOnly: true }) : null;
  const helHudLayout = (_helHudAssess && !_helHudAssess.issues.length) ? _helHudAssess.layout : null;
  let idx = 0;
  if(lever)idx=classLeverBadge(lever,idx);
  if(orbits)idx=classOrbitBadges(orbits,idx);
  if(charge){
    const [l,r]=charge.sources, span=r.center[0]-l.center[0];
    for(const [i,row] of charge.sources.entries()){
      const sign=row.q<0?'−':'+',name=i?'右源':'左源';
      _placeVecHudBadge(idx++,row.center[0],row.center[1]+.16*span,row.center[2],
        name+' '+sign+Number(Math.abs(row.q)*1e9).toPrecision(4)+' nC',row.q<0?'#b45309':'#1d4ed8',0,-12);
    }
    const [x,y,z]=charge.mid,e=Math.hypot(...charge.E);
    _placeVecHudBadge(idx++,x,y-.16*span,z,(charge.sameSign?'同号':'异号')+' · 中点 E '+e.toFixed(2)+' N/C'+(e>1e-8?'，朝右侧负源':'（无方向）')+' · V '+(Math.abs(charge.V)<1e-8?0:charge.V).toFixed(2)+' V','#1e3a8a',0,8);
    _placeVecHudBadge(idx++,x,y-.26*span,z,'V 以无穷远为零 · 箭头只显示此点 E 的方向','#334155',0,8);
  }else if(chargePair&&!replaying){
    _placeVecHudBadge(idx++,0,1,0,'两固定源未齐或条件已改变 · 不报中点数据','#9a3412',0,-10);
  }
  if(recoil){
    const [l,r]=recoil.rows;
    for(const [i,row] of recoil.rows.entries()){
      const vx=Math.abs(row.v.x)<.0005?'0.000':(row.v.x>0?'+':'−')+Math.abs(row.v.x).toFixed(3);
      _placeVecHudBadge(idx++,row.p.x,row.p.y+.16,row.p.z,(i?'右重车 ':'左轻车 ')+row.m.toFixed(1)+' kg · vₓ '+vx+' m/s',
        i?'#b45309':'#1d4ed8',0,-16);
    }
    const px=Math.abs(recoil.px)<.00005?0:recoil.px;
    const later=recoil.st.releasedAt!=null;
    const phase=runtime.simT===0?'预压缩 · 待运行':later?'已离簧 · 无水平相互作用':'弹簧正推两车';
    _placeVecHudBadge(idx++,0,l.p.y+.49,0,phase+' · 总 pₓ '+px.toFixed(4)+' kg·m/s','#0f172a',0,-10);
    _placeVecHudBadge(idx++,0,l.p.y-.33,0,'弹性势能 '+recoil.PE.toFixed(3)+' J · 两车动能 '+recoil.KE.toFixed(3)+' J','#334155',0,-10);
  }
  for(const [i,r] of amps.entries()){
    const got=amplitudePendulumLive(r), c=i?'#a3480b':'#1d4ed8';
    _placeVecHudBadge(idx++,...r.pivot,(i?'右摆':'左摆')+' · '+r.degrees.toFixed(0)+'° · '+(got?'实测周期 '+got.period.toFixed(3)+' s':'等待同向过最低点'),c,0,-20);
  }
  for(const r of rods){
    const end=Math.abs(r.pivotDistance-r.length/2)<1e-7;
    const result=rodPairLivePeriod(r);
    const txt=(end?'端铰':'杆内铰')+' d='+r.pivotDistance.toFixed(2)+' m'+(result?' · 同向周期 '+result.period.toFixed(3)+' s':' · 等同向过零');
    _placeVecHudBadge(idx++,r.pivot[0],r.pivot[1],r.pivot[2],txt,r.rod.render.material==='kleinBlue'?'#2563eb':'#b45309',0,-20);
  }
  if(buoy.length===2){
    const [l,r]=buoy;
    if(Math.abs(l.bounds.max[1]-r.bounds.max[1])<1e-7)
      _placeVecHudBadge(idx++,(l.t.transform.pos[0]+r.t.transform.pos[0])/2,l.bounds.max[1],l.bounds.max[2],'水面 · 同高','#0369a1',0,-7);
    for(const row of buoy){
      const b=buoyantCubeBadge(row);
      if(b)_placeVecHudBadge(idx++,...b.at,b.text,row.e.render.material==='kleinBlue'?'#1d4ed8':'#b45309',0,-20);
    }
  }
  if(rollers.length===2){
    const geom=rollingRaceGeometry(doc.entities.find(e=>e.type==='ramp'));
    for(const e of rollers){
      const b=rollingPairBadge(e,geom);
      if(b)_placeVecHudBadge(idx++,...b.at,b.text,e.render.material==='kleinBlue'?'#1d4ed8':'#b45309',0,-22);
    }
  }
  for(const [i,q] of scales.entries()){
    const sample=_probing?null:q.sample, p=q.load.mesh.position, color=['#1d4ed8','#334155','#b45309'][i];
    const label=['左','中','右'][i]+'秤';
    const g=q.load.body.mass()*gMag*q.load.body.gravityScale();
    const force=sample?.force;
    const read=force==null?(sample?'等待稳定接触':'等待运行测量'):
      (sample.contact?'':'离面 · ')+force.toFixed(2)+' N';
    _placeVecHudBadge(idx++,p.x,p.y+.18,p.z,label+' '+read+' · 重力 '+g.toFixed(2)+' N',color,0,-16);
    if(sample?.ay!=null){
      const sign=(value,digits)=>Math.abs(value)<.005?(0).toFixed(digits):(value>0?'+':'−')+Math.abs(value).toFixed(digits);
      const phase=sample.active?'':'时段后 · ';
      _placeVecHudBadge(idx++,p.x,p.y-.26,p.z,phase+'vᵧ '+sign(sample.vy,2)+' m/s · aᵧ '+sign(sample.ay,2)+' m/s²',color,0,12);
    }
  }
  for(const q of throwRows){
    const e=q.e,b=runtime.binds.get(e.id);
    if(!b?.mesh)continue;
    const p=q.hit?q.hit.landing.point:b.mesh.position.toArray(),a=e.params.throwPairAngle;
    const label=q.hit?a+'° 首次触地 '+q.range.toFixed(2)+' m · 峰值升高 '+q.peak.toFixed(2)+' m':a+'°'+(p[1]<throwScene.top-e.params.radius?' 未触及地板':'');
    _placeVecHudBadge(idx++,p[0],q.hit?throwScene.top:p[1],p[2],label,a<45?'#2563eb':'#b45309',0,q.hit?0:-18);
  }
  for (const { e, b, sp } of pick) {
    const p = b.mesh.position;
    if(pairHud && e.params?.dragPairSide) {
      const side=e.params.dragPairSide==='left'?'左球':'右球';
      const b=e.params.dragPairB;
      _placeVecHudBadge(idx++,p.x,p.y,p.z,side+' '+(b?'b='+b:'无阻力')+' · '+sp.toFixed(2)+' m/s',
        e.params.dragPairSide==='left'?'#0369a1':'#a16207',0,-28);
    }
    if (vectorsOn && !pairHud && !(e.params && e.params.showVel === false) && sp > 0.05) {
      const lv = b.body ? b.body.linvel() : (b.particle
        ? { x: b.particle.vel[0], y: b.particle.vel[1], z: b.particle.vel[2] }
        : { x: e.physics.linvel?.[0] || 0, y: e.physics.linvel?.[1] || 0, z: e.physics.linvel?.[2] || 0 });
      const inv = 1 / Math.max(sp, 1e-6);
      const vLen = Math.min(0.25 + sp * 0.14, 1.3);
      _placeVecHudBadge(idx++, p.x + lv.x * inv * vLen, p.y + lv.y * inv * vLen, p.z + lv.z * inv * vLen, `v=${sp.toFixed(2)}m/s`, '#0284c7', 0, -30);
      if (helHudLayout && e.id === helHudLayout.particle.id && b.particle) {
        const vv = b.particle.vel;
        const bh = helHudLayout.bHat;
        const vp = vv[0] * bh[0] + vv[1] * bh[1] + vv[2] * bh[2];
        const wp = [vv[0] - bh[0] * vp, vv[1] - bh[1] * vp, vv[2] - bh[2] * vp];
        const wm = Math.hypot(wp[0], wp[1], wp[2]);
        if (Math.abs(vp) > 1e-4) {
          const sgn = vp >= 0 ? 1 : -1;
          const ll = Math.min(1.05, 0.28 + Math.abs(vp) * 0.28);
          _placeVecHudBadge(idx++, p.x + bh[0] * sgn * ll, p.y + bh[1] * sgn * ll, p.z + bh[2] * sgn * ll, `v∥=${Math.abs(vp).toFixed(2)}m/s`, '#0f766e', -28, -12);
        }
        if (wm > 1e-4) {
          const ll = Math.min(1.05, 0.28 + wm * 0.28);
          _placeVecHudBadge(idx++, p.x + wp[0] / wm * ll, p.y + wp[1] / wm * ll, p.z + wp[2] / wm * ll, `v⊥=${wm.toFixed(2)}m/s`, '#7c3aed', 28, -12);
        }
      }
    }
    if (fShow) {
      const m = b.body ? b.body.mass() : (e.physics.mass ?? 1);
      const G = gMag * (e.physics.gravityScale != null ? e.physics.gravityScale : 1) * m;
      if (G > 0.05) {
        const gLen = Math.min(0.18 + G * 0.035, 1.15);
        _placeVecHudBadge(idx++, p.x, p.y - gLen, p.z, `G=${G.toFixed(1)}N`, '#dc2626', 0, 14);
      }
      const cf = slopeContactEstimate(slopeBox,e.id);
      if (cf) {
        const nrm = runtime.contactNormals.get(e.id);
        if (viewport.decompose && nrm) {
          const dot = cf[0] * nrm[0] + cf[1] * nrm[1] + cf[2] * nrm[2];
          if (Math.abs(dot) > 0.05) {
            const nLen = Math.min(0.18 + Math.abs(dot) * 0.035, 1.15);
            const sign = dot >= 0 ? 1 : -1;
            _placeVecHudBadge(idx++, p.x + nrm[0] * sign * nLen, p.y + nrm[1] * sign * nLen, p.z + nrm[2] * sign * nLen, `N=${Math.abs(dot).toFixed(1)}N`, '#15803d', -20, -10);
          }
          const fx = cf[0] - dot * nrm[0], fy = cf[1] - dot * nrm[1], fz = cf[2] - dot * nrm[2];
          const fMag = Math.hypot(fx, fy, fz);
          if (fMag > 0.05) {
            const fLen = Math.min(0.18 + fMag * 0.035, 1.15);
            _placeVecHudBadge(idx++, p.x + (fx / fMag) * fLen, p.y + (fy / fMag) * fLen, p.z + (fz / fMag) * fLen, `f=${fMag.toFixed(1)}N`, '#c2410c', 22, -10);
          }
        } else {
          const cMag = Math.hypot(cf[0], cf[1], cf[2]);
          if (cMag > 0.05) {
            const cLen = Math.min(0.18 + cMag * 0.035, 1.15);
            _placeVecHudBadge(idx++, p.x + (cf[0] / cMag) * cLen, p.y + (cf[1] / cMag) * cLen, p.z + (cf[2] / cMag) * cLen, `F=${cMag.toFixed(1)}N`, '#15803d', 0, -12);
          }
        }
      }
      const acc = runtime.accels.get(e.id);
      if (acc) {
        const aMag = Math.hypot(acc[0], acc[1], acc[2]);
        const onSimpleSlope = slopeBox?.box === e &&
          runtime.contactPairs.has([e.id, slopeBox.ramp.id].sort().join('|'));
        let didShowSlopeAcceleration=false;
        if (onSimpleSlope && aMag < 45) {
          const net=m*aMag, th=Math.atan2(slopeBox.ramp.params.height,slopeBox.ramp.params.length);
          const v=b.body.linvel(), along=(x,y)=>x*Math.cos(th)-y*Math.sin(th);
          const slip=along(v.x,v.y), aDown=along(acc[0],acc[1]);
          const state=net<.01&&Math.abs(slip)<.01?'静摩擦平衡 · 合力 ≈ 0 N':
            slip>.045?'沿坡下滑 · a∥ '+aDown.toFixed(2)+' m/s² · 合力 '+net.toFixed(2)+' N':
            '合力 '+net.toFixed(2)+' N';
          didShowSlopeAcceleration=slip>.045;
          _placeVecHudBadge(idx++,p.x,p.y,p.z,state,'#334155',didShowSlopeAcceleration?185:73,didShowSlopeAcceleration?-4:19);
        }
        if (!didShowSlopeAcceleration && aMag > 0.25 && aMag < 45) {
          _placeVecHudBadge(idx++, p.x, p.y, p.z, `a=${aMag.toFixed(2)}m/s²`, '#0369a1', 36, -24);
        }
      }
    }
  }
  if (fShow && springForceItems.length) {
    for (const s of springForceItems.slice(0, 2)) {
      if (Math.abs(s.F) > 0.05) {
        const mx = (s.aPos[0] + s.bPos[0]) * 0.5, my = (s.aPos[1] + s.bPos[1]) * 0.5, mz = (s.aPos[2] + s.bPos[2]) * 0.5;
        _placeVecHudBadge(idx++, mx, my, mz, `F弹=${Math.abs(s.F).toFixed(1)}N`, '#be185d', 0, -14);
      }
    }
  }
  if (rotShow) {
    for (const it of rotationVisualItems.vectors.slice(0, 5)) {
      if (!it.labelPos) continue;
      const text = it.kind === 'torque' ? (it.exactLabel || it.label) : it.label;
      _placeVecHudBadge(idx++, it.labelPos[0], it.labelPos[1], it.labelPos[2], text, it.kind === 'torque' ? '#b45309' : '#6d28d9', 0, -10);
    }
    for (const arm of rotationVisualItems.lines.slice(0, 4)) {
      if (!arm.labelPos) continue;
      _placeVecHudBadge(idx++, arm.labelPos[0], arm.labelPos[1], arm.labelPos[2], arm.label, '#64748b', 0, -12);
    }
  }
  for (let i = idx; i < _vecHudPool.length; i++) _vecHudPool[i].style.display = 'none';
}

function setVectors(on) {
  vectorsOn = on;
  viewport.setVelocityArrows(on);
  $('btnVectors').classList.toggle('hot', on);
  updateVecLegend();
  if (!vectorsOn && !forcesOn && !viewport.forceFlashing() && !rotVecOn) clearVectorHud();
}
function setForces(on) {
  forcesOn = on;
  viewport.setForceArrows(on, viewport.decompose);
  if (on) { viewport.setTensionArrows(true); viewport.setSpringArrows(true); }   // 有绳/弹簧时张力/弹力箭头随受力开
  $('btnForces').classList.toggle('hot', on);
  $('btnDecompose').disabled = !on;
  if (!on) { viewport.setTensionArrows(false); viewport.setSpringArrows(false); springForceItems = []; }
  updateVecLegend();
  if (!vectorsOn && !forcesOn && !viewport.forceFlashing() && !rotVecOn) clearVectorHud();
}
function posBtoArray(id) {
  const b = runtime.binds.get(id);
  return b && b.mesh ? b.mesh.position.toArray() : null;
}
function setCurves(on) {
  on = !!on;
  if (curvesOn === on) return;
  curvesOn = on;
  $('curvePanel').classList.toggle('on', on);
  $('btnCurves').classList.toggle('hot', on);
  if (on) {
    curveData.t.length = 0; curveData.ke.length = 0; curveData.pe.length = 0;
    curveData.byId.clear(); curveData.rot.clear(); curveData.epoch = -1; curveData.legendN = -1;
    _curveDrawT = 1;               // 开关/换模式立即重绘一次（不等 0.45s 节流拍）
    if (recoilCurve.active) { updateCurveLegend(); syncRecoilCurveControls(); }
    drawCurves();
  }
}
function setCurveMode(m) {
  if (m === 'rotation' && !(rotationVizPlan && rotationVizPlan.active)) return;
  if (curveMode === m) return;
  curveMode = m;
  $('curveTabMotion').classList.toggle('hot', m === 'motion');
  $('curveTabEnergy').classList.toggle('hot', m === 'energy');
  if ($('curveTabRotation')) $('curveTabRotation').classList.toggle('hot', m === 'rotation');
  // 速度与能量通道始终同步采样，切模式保留既有轨迹数据并重绘
  curveData.legendN = -1;
  syncRecoilCurveControls();
  updateCurveLegend();
  drawCurves();
}
function setTrails(on) {
  trailsOn = on;
  runtime.setTrails(on);
  viewport.setTrailsVisible(on);
  $('btnTrails').classList.toggle('hot', on);
}

// ---- R10/O-007 电磁仪表：电场线/静电等势带 + cyclotron 能量读数 ----
function fmtEmNum(x, unit = '') {
  if (!Number.isFinite(x)) return '缺失';
  const ax = Math.abs(x);
  let s;
  if (ax > 0 && (ax < 1e-3 || ax >= 1e5)) {
    s = x.toExponential(2).replace('e-', '×10^-').replace('e+', '×10^');
  } else {
    s = String(+x.toFixed(4));
  }
  return s + unit;
}
function fmtEmSigned(x, unit = '') {
  if (!Number.isFinite(x)) return '缺失';
  return (x >= 0 ? '+' : '') + fmtEmNum(x, unit);
}
function syncEmVisualizationMeta() {
  if (!doc) return;
  if (!doc.meta) doc.meta = {};
  doc.meta.visualization = {
    ...(doc.meta.visualization || {}),
    fieldLines: !!fieldLinesOn,
    equipotential: !!equipotentialOn,
  };
}
function updateEmInstrumentationAvailability() {
  if (!$('btnFieldLines') || !$('btnEquipotential') || !doc) return;
  const a = analyzeElectricFieldInstrumentation(doc);
  const bf = $('btnFieldLines'), be = $('btnEquipotential');
  const pair=hasPointChargePair(),lineReady=a.fieldLinesEligible&&!pair;
  bf.disabled = !lineReady;
  be.disabled = !a.equipotentialEligible;
  bf.classList.toggle('hot', fieldLinesOn && lineReady);
  be.classList.toggle('hot', equipotentialOn && a.equipotentialEligible);
  bf.title = pair?'本课只显示中点的合成电场箭头；不绘制整场叠加场线。':a.fieldLinesEligible
    ? (a.timeVaryingCount
      ? '电场线：显示 runtime 最近刷新时刻的 E(t) 采样相位；方向与疏密不手画'
      : '电场线：方向与疏密由 runtime 静态 E 采样生成；线数是教学密度')
    : `电场线不可用：${a.electricCount ? '当前没有正在贡献的非零电场区域' : '场景中没有电场区域'}`;
  be.title = a.equipotentialEligible
    ? '等势带：静态匀强近似，ΔV=-E·s 相对中心面 V0 标注；低透明平面垂直于 E'
    : `等势带不可用：${a.equipotentialBlockers.join('；') || '没有静电势'}`;
}
function setFieldLines(on, opts = {}) {
  fieldLinesOn = !!on;
  syncEmVisualizationMeta();
  emVizDirty = true;
  updateEmInstrumentationAvailability();
  renderEmInstrumentHud();
  if (opts.commit !== false) commitChange(on ? '开启电场线仪表' : '关闭电场线仪表');
}
function setEquipotential(on, opts = {}) {
  equipotentialOn = !!on;
  syncEmVisualizationMeta();
  emVizDirty = true;
  updateEmInstrumentationAvailability();
  renderEmInstrumentHud();
  if (opts.commit !== false) commitChange(on ? '开启静电等势带' : '关闭静电等势带');
}
function applyEmVisualizationPrefs() {
  const v = doc?.meta?.visualization || {};
  fieldLinesOn = !!v.fieldLines;
  equipotentialOn = !!v.equipotential;
  emVizDirty = true;
  updateEmInstrumentationAvailability();
}
function runtimeElectricSampler(pos, time) {
  return runtime._sampleEmFields(pos, _emSampleScratch, time).E;
}
function refreshElectricFieldVisualization() {
  if (!runtime || !doc) return;
  const a = analyzeElectricFieldInstrumentation(doc);
  const wantLines = fieldLinesOn && a.fieldLinesEligible && !hasPointChargePair();
  const wantEq = equipotentialOn && a.equipotentialEligible;
  if (!wantLines && !wantEq) {
    if (emFieldPlan !== null) viewport.updateElectricFieldInstrumentation(null);
    emFieldPlan = null;
    emVizDirty = false;
    emVizLastRefreshT = runtime.simT;
    renderEmInstrumentHud();
    return;
  }
  emFieldPlan = buildElectricFieldInstrumentationPlan(doc, runtimeElectricSampler, {
    time: runtime.simT,
    includeLines: wantLines,
    includeEquipotential: wantEq,
  });
  viewport.updateElectricFieldInstrumentation(emFieldPlan, { lines: wantLines, equipotential: wantEq });
  emVizDirty = false;
  emVizLastRefreshT = runtime.simT;
  renderEmInstrumentHud();
}
function resetEmInstrumentation() {
  emFieldPlan = null;
  if (viewport) viewport.updateElectricFieldInstrumentation(null);   // 场景换代即摘旧几何，绝不把上一场线/等势带错挂到新场
  emVizDirty = true;
  emVizLastRefreshT = -Infinity;
  cyclotronInstrLatest = null;
  cyclotronInstrRowCount = 0;
  cyclotronInstrLastComputeT = -Infinity;
  emHudSig = '';
  if (runtime) {
    runtime.setEmInstrumentation(null);
    const layout = findCyclotronLayout(doc, { enabledOnly: false });
    if (layout && layout.particles.length === 1) runtime.setEmInstrumentation(layout.particles[0].id);
  }
  updateEmInstrumentationAvailability();
  updateCyclotronInstrumentation();
}
function updateCyclotronInstrumentation(force = false) {
  const layout = findCyclotronLayout(doc, { enabledOnly: false });
  if (!layout || !runtime) {
    cyclotronInstrLatest = null;
    cyclotronInstrRowCount = 0;
    renderEmInstrumentHud();
    return;
  }
  const rows = runtime.emInstrumentationPoints();
  if (rows.length !== cyclotronInstrRowCount || !cyclotronInstrLatest) {
    // HUD 是教学仪表不是逐帧示波器：正常播放 5Hz 重算足够；显式单步/测试强制精确落点。
    if (!force && cyclotronInstrLatest && rows.length >= 20 && runtime.simT - cyclotronInstrLastComputeT < 0.2) return;
    cyclotronInstrRowCount = rows.length;
    cyclotronInstrLastComputeT = runtime.simT;
    const measurement = measureCyclotronSeries(rows, layout);
    cyclotronInstrLatest = {
      layout,
      measurement,
      readout: buildCyclotronEnergyReadout(measurement, layout, { maxRows: 4 }),
      sampleCount: rows.length,
    };
    renderEmInstrumentHud();
  }
}
function renderEmInstrumentHud() {
  const hud = $('emInstrumentHud');
  if (!hud || !doc) return;
  const a = analyzeElectricFieldInstrumentation(doc);
  const sections = [];
  const fieldLines = [];
  let fieldNote = '';
  if(fieldLinesOn&&hasPointChargePair())fieldLines.push('本课不画整场叠加场线，见中点的合成电场方向。');
  else if (fieldLinesOn && a.fieldLinesEligible) {
    const st = emFieldPlan?.stats;
    fieldLines.push(st
      ? `电场线 ${st.lineCount} 条 · ${a.timeVaryingCount ? 'E(t)采样相位' : '静态 E'} · 教学密度`
      : '电场线等待 runtime E 采样');
  }
  if (equipotentialOn) {
    if (a.equipotentialEligible) {
      const p0 = emFieldPlan?.equipotentialPlanes?.find((p) => Math.abs(p.offset) > 1e-9);
      fieldLines.push(p0
        ? `等势带 d=${fmtEmNum(p0.spacing, 'm')} · |ΔV|=${fmtEmNum(Math.abs(p0.deltaV), 'V')} · 中心面 V0=0`
        : '等势带等待静态匀强场采样');
    } else {
      fieldLines.push(`等势带不可用：${a.equipotentialBlockers.join('；') || '无静电势'}`);
    }
  }
  if (a.timeVaryingCount) fieldNote = 'E(t) 时变电场没有唯一静电势；等势带禁用。磁场不画等势。';
  else if (a.equipotentialEligible) fieldNote = '近似披露：理想盒边界、忽略 fringe field；等势值只相对中心面。';
  if (fieldLines.length) sections.push({ title: '电场仪表', lines: fieldLines, note: fieldNote });

  const ci = cyclotronInstrLatest;
  if (ci) {
    const ro = ci.readout;
    const lines = [];
    const full = ro.gapRows.filter((r) => !r.partialStart);
    const recent = full.slice(-3);
    if (!recent.length) lines.push('运行后按真实轨迹逐次穿缝记录 K 与 ΔK');
    for (const r of recent) {
      lines.push(`穿缝#${r.index} K=${fmtEmNum(r.kineticOut, 'J')} ΔK=${fmtEmSigned(r.deltaKinetic, 'J')} W_E=${fmtEmSigned(r.deltaWorkElectric, 'J')}`);
    }
    const h = ro.latestHalfTurn;
    if (h) lines.push(`半圈#${h.halfIndex} K=${fmtEmNum(h.kinetic, 'J')} ΔK=${fmtEmSigned(h.deltaKinetic, 'J')}`);
    if (ro.energyAccount) {
      lines.push(`滑窗账 ΔK=${fmtEmSigned(ro.energyAccount.deltaKinetic, 'J')} · W_E=${fmtEmSigned(ro.energyAccount.electricWork, 'J')} · 闭合差 ${(100 * ro.energyAccount.closureRel).toFixed(2)}%`);
    }
    if (ro.theoryReference?.qUPeak != null) lines.push(`理论对照 qU0=${fmtEmNum(ro.theoryReference.qUPeak, 'J')}（只对照，不作测量）`);
    sections.push({ title: '回旋能量表（实测）', lines, note: `${a.timeVaryingCount ? 'E(t) 时变电场无唯一静电势，等势带禁用；磁场不画等势。' : ''}K 由 ½mv² 按实测速度计算；W_E 来自 Boris 子步功账，与 measureCyclotronSeries 同源；能量账口径为当前保留采样滑窗。` });
  }

  const sig = JSON.stringify(sections);
  if (sig === emHudSig) return;
  emHudSig = sig;
  hud.innerHTML = '';
  for (const sec of sections) {
    const box = document.createElement('div');
    box.className = 'emh-sec';
    const title = document.createElement('div');
    title.className = 'emh-title';
    title.textContent = sec.title;
    box.appendChild(title);
    for (const txt of sec.lines) {
      const row = document.createElement('div');
      row.className = 'emh-line';
      renderSubLineEl(row, txt);
      box.appendChild(row);
    }
    if (sec.note) {
      const note = document.createElement('div');
      note.className = 'emh-note';
      renderSubLineEl(note, sec.note);
      box.appendChild(note);
    }
    hud.appendChild(box);
  }
  hud.classList.toggle('on', sections.length > 0);
}
function setCons(on) {
  consOn = on;
  $('consbar').classList.toggle('on', on);
  $('btnCons').classList.toggle('hot', on);
}

// ---------- 阿特伍德面板（张力 T 与两侧加速度） ----------
function updateAtwoodCons() {
  const a = atwoodInfo();
  if (!a) return;
  const g = Math.abs(doc.gravity || -9.81);
  const aT = Math.abs(a.m1 - a.m2) * g / (a.m1 + a.m2);
  const T = 2 * a.m1 * a.m2 * g / (a.m1 + a.m2);
  const aM = (a.simT >= 0.02 && a.aMeasured > 0) ? a.aMeasured : aT;
  const err = Math.abs(aM - aT) / Math.max(Math.abs(aT), 1e-9) * 100;
  setMathTxt($('cwM'), `${a.m1} : ${a.m2} kg`);
  setMathTxt($('cwT'), `${T.toFixed(2)} N`);
  setMathTxt($('cwAT'), `${aT.toFixed(2)} m/s²`);
  setMathTxt($('cwAM'), `${aM.toFixed(2)} m/s²`);
  setMathTxt($('cwErr'), `${err.toFixed(2)}%`);
  setSt($('cwErr'), 'color', err < 8 ? 'var(--accent)' : 'var(--danger)');
  setMathTxt($('cwTime'), `t=${a.simT.toFixed(1)}s`);
}

// ---------- 天体守恒量（系统 E/Lz + 相对轨道几何） ----------
let astroBase = null;   // 基准 {epoch, E, L}（rebuild 换代即重取）

function astroInfo() {
  const q=classOrbitRead();
  if(q){
    const KE=q.rows.reduce((acc,r)=>acc+.5*r.v*r.v,0), PE=-q.rows.reduce((acc,r)=>acc+q.mu/r.r,0);
    return {G:doc.G,E:KE+PE,KE,PE,Lz:q.rows[0].h+q.rows[1].h,bodies:3,
      rmin:null,rmax:null,ecc:null,period:null,orbitPair:q,orbitCheck:classOrbitCheck(q)};
  }
  const G = doc.G || 6.674e-11;
  const bodies = runtime.getGravState().map((g) => {
    const e = getEntity(doc, g.id);
    return { id: g.id, m: g.m, pos: g.pos, vel: g.vel, name: e ? e.name : g.id };
  });
  if (bodies.length < 2) return null;
  let KE = 0, Lz = 0;
  for (const b of bodies) {
    KE += 0.5 * b.m * (b.vel[0] ** 2 + b.vel[1] ** 2 + b.vel[2] ** 2);
    Lz += b.m * (b.pos[0] * b.vel[2] - b.pos[2] * b.vel[0]);
  }
  let PE = 0;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], c = bodies[j];
      const r = Math.hypot(a.pos[0] - c.pos[0], a.pos[1] - c.pos[1], a.pos[2] - c.pos[2]);
      if (r > 1e-9) PE -= G * a.m * c.m / r;
    }
  }
  const E = KE + PE;
  // 轨道几何：质量最小者绕质量最大者（相对轨迹）
  const sat = bodies.reduce((a, b) => (b.m < a.m ? b : a), bodies[0]);
  const cen = bodies.reduce((a, b) => (b.m > a.m ? b : a), bodies[0]);
  const pts = runtime.trails.get(sat.id);
  const cpt = runtime.trails.get(cen.id);
  let ecc = null, period = null, rmin = null, rmax = null;
  if (pts && cpt && pts.length === cpt.length && pts.length > 10) {
    const rel = pts.map((p, k) => [p[0] - cpt[k][0], p[1] - cpt[k][1], p[2] - cpt[k][2]]);
    const rs = rel.map((d) => Math.hypot(d[0], d[1], d[2]));
    rmin = Math.min(...rs);
    rmax = Math.max(...rs);
    if (rmin > 1e-6) ecc = (rmax - rmin) / (rmax + rmin);
    // 周期：相对方位角每绕完一圈发生 ±π 跳变（顺/逆时针都检测），相邻两次跳变的时间差即周期
    const jumps = [];
    for (let k = 1; k < rel.length; k++) {
      const a0 = Math.atan2(rel[k - 1][2], rel[k - 1][0]);
      const a1 = Math.atan2(rel[k][2], rel[k][0]);
      if (Math.abs(a1 - a0) > Math.PI) jumps.push(k);
    }
    if (jumps.length >= 2 && jumps[jumps.length - 1] > jumps[0]) {
      // 首尾跳变差 / 间隔数 = 单圈周期（跳变每圈一次）
      period = (jumps[jumps.length - 1] - jumps[0]) / (jumps.length - 1) * 2 * FIXED_H;   // 每 trail 点 = 2 步
    }
  }
  return { G, E, KE, PE, Lz, bodies: bodies.length, ecc, period, rmin, rmax };
}

// ---------- 转动守恒量（rotation 模式：转台+径向滑块等绕 y 系统） ----------
let rotationBase = null;   // {epoch, L, KE}
let momentumBase = null;   // {epoch, KE}

function rotationInfo() {
  const items = [];
  for (const b of runtime.binds.values()) {
    if (!b.body || b.entity.physics.body !== 'dynamic') continue;
    const e = b.entity;
    const p = b.body.translation(), v = b.body.linvel(), w = b.body.angvel();
    const m = b.body.mass();
    items.push({
      // O-006：显式 physics.inertia 是质量/惯量权威；registry 几何估算只做未声明实体兜底。
      id: e.id, m, Iself: (b.rigid && b.rigid.inertiaCalc && Number.isFinite(b.rigid.inertiaCalc.axisInertiaCom)
        && Math.abs((b.rigid.inertiaCalc.axis || [0, 1, 0])[1]) > 0.99)
        ? b.rigid.inertiaCalc.axisInertiaCom
        : registry.inertiaYOf(e.type, e.params, m),
      pos: [p.x, p.y, p.z], vel: [v.x, v.y, v.z], wy: w.y,
    });
  }
  if (!items.length) return null;
  let Lz = 0, KE = 0, I = 0, iMax = -1;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    Lz += it.Iself * it.wy + it.m * (it.pos[2] * it.vel[0] - it.pos[0] * it.vel[2]);
    KE += 0.5 * it.m * (it.vel[0] ** 2 + it.vel[1] ** 2 + it.vel[2] ** 2) + 0.5 * it.Iself * it.wy ** 2;
    it.Itot = it.Iself + it.m * (it.pos[0] ** 2 + it.pos[2] ** 2);
    I += it.Itot;
    if (iMax < 0 || it.Iself > items[iMax].Iself) iMax = i;
  }
  const omega = iMax >= 0 ? items[iMax].wy : 0;
  let sliderR = null;
  // 转盘落物没有径向滑块joint；crR 应读落物末态/当前质心偏心半径（与解释器 rf 同口径）。
  const tdObj = doc.entities.find((e) => e.params?.turntableDrop === 'object');
  if (tdObj) {
    const it = items.find((x) => x.id === tdObj.id);
    if (it) sliderR = Math.hypot(it.pos[0], it.pos[2]);
  }
  for (const e of doc.entities) {
    for (const j of (e.joints || [])) {
      const it = items.find((x) => x.id === j.target);
      if (it && sliderR == null) sliderR = Math.hypot(it.pos[0], it.pos[2]);
    }
  }
  return { Lz, KE, I, omega, sliderR, torque: 0, simT: runtime.simT };
}

function rotationWithDrift() {
  const r = rotationInfo();
  if (!r) return null;
  if (!rotationBase || rotationBase.epoch !== runtime.epoch) {
    rotationBase = { epoch: runtime.epoch, L: r.Lz, KE: r.KE, I: r.I, omega: r.omega };
  }
  return {
    ...r,
    L: r.Lz,                                  // 兼容别名（守恒量条/p4 断言用 L）
    driftL: Math.abs(r.Lz - rotationBase.L) / Math.max(Math.abs(rotationBase.L), 1e-12) * 100,
    base: rotationBase,
  };
}

function updateRotationCons() {
  const r = rotationWithDrift();
  if (!r) return;
  updateEnergyBar(r.KE / Math.max(rotationBase.KE, 1e-12));
  const dL = Math.abs(r.Lz - rotationBase.L) / Math.max(Math.abs(rotationBase.L), 1e-12) * 100;
  setMathTxt($('crOmega'), `${r.omega.toFixed(3)} rad/s`);
  setMathTxt($('crI'), `${r.I.toFixed(3)} kg·m²`);
  setMathTxt($('crL'), `${r.Lz.toFixed(3)} kg·m²/s`);
  setMathTxt($('crLdrift'), `${dL.toFixed(3)}%`);
  setSt($('crLdrift'), 'color', dL < 1 ? 'var(--accent)' : 'var(--danger)');
  setMathTxt($('crKE'), `${r.KE.toFixed(3)} J`);
  setMathTxt($('crR'), r.sliderR != null ? `${r.sliderR.toFixed(3)} m` : '--');
  setMathTxt($('crTorque'), '0（无外力矩）');
  setMathTxt($('crTime'), `t=${r.simT.toFixed(1)}s`);
}

function updateEnergyBar(rate, keFrac = 1) {
  const pct = Math.max(0, Math.min(rate, 1.5)) * 100 / 1.5;   // 条量程 0-150%，66.7% 刻度=100%
  // transform 合成器动画（WIG-Anim 不动 width/left）：fill=KE 段压左，fillpe=PE 段平移到 KE 段右侧再展开
  const keW = pct * keFrac, peW = pct * (1 - keFrac);
  setSt($('ebFill'), 'transform', `scaleX(${keW / 100})`);
  setSt($('ebFillPE'), 'transform', `translateX(${keW}%) scaleX(${peW / 100})`);
  setSt($('ebFill'), 'background', rate > 1.02 ? 'var(--text)' : 'var(--accent)');
  setTxt($('ebPct'), (rate * 100).toFixed(1) + '%');
}


let cartImpactComparison=null, cartImpactEnergyActive=false;
function classCartImpactSignature(){
  return JSON.stringify([doc.gravity,doc.entities.map(x=>[x.id,x.type,x.transform,x.physics,x.params,x.joints])]);
}
function classCartImpactState(){
  if(cartImpactParts(doc.entities).length!==3)return null;
  const track=doc.entities.find(x=>x.type==='ground'&&x.params.cartImpactTrack===true&&x.physics.body==='fixed'&&x.physics.friction===0&&x.physics.restitution===0);
  const rows=['left','right'].map(side=>doc.entities.find(x=>x.type==='box'&&x.params.cartImpact===side));
  if(!track||!rows.every(x=>x?.physics.body==='dynamic'&&x.physics.friction===0&&x.physics.linDamping===0&&
        !x.joints?.length&&!x.physics.force&&!x.physics.loads?.length&&!x.locked))return null;
  const e=rows[0].physics.restitution;
  return Number.isFinite(e)&&e>=0&&e<=1&&rows[1].physics.restitution===e?{track,rows,e}:null;
}
function classCartImpactSample(q,checking=false){
  if(!checking&&(replaying||_probing||verifyBusy||applyAgentBusy))return null;
  const ids=q.rows.map(x=>x.id);
  const rep=runtime.collisionReports.find(x=>ids.every(id=>x.pair?.includes(id))&&ids.every(id=>
    Number.isFinite(x.preVels?.[id]?.[0])&&Number.isFinite(x.postVels?.[id]?.[0])));
  if(!rep)return null;
  const [u1,u2]=ids.map(id=>rep.preVels[id][0]),[v1,v2]=ids.map(id=>rep.postVels[id][0]);
  return {e:q.e,t:rep.t,u:[u1,u2],v:[v1,v2],p:[rep.pBefore[0],rep.pAfter[0]],k:[rep.keBefore,rep.keAfter]};
}
function classCartImpactTheory(q,p){
  const [m,n]=q.rows.map(x=>runtime.binds.get(x.id)?.body?.mass());
  if(![m,n].every(x=>Number.isFinite(x)&&x>0)||!p)return null;
  const center=(m*p.u[0]+n*p.u[1])/(m+n), d=q.e*(p.u[0]-p.u[1]);
  const speeds=[center-n*d/(m+n),center+m*d/(m+n)];
  return {speeds,ke:.5*(m*speeds[0]**2+n*speeds[1]**2)};
}
function focusClassCartImpact(){
  if(!classCartImpactState()||viewport.isUserCamOverridden())return;
  const center=[.1,.24,0],dir=new THREE.Vector3(.14,.29,1).normalize().toArray();
  const dist=fitCameraDistanceForBox({min:[-2.45,.06,-.42],max:[2.65,.65,.42]},center,dir,
    {fovDeg:viewport.camera.fov,aspect:viewport.camera.aspect,marginX:.12,marginY:.14});
  if(Number.isFinite(dist))viewport.snapToPose(center.map((x,i)=>x+dir[i]*dist),center);
}
function updateCartImpactReadout(){
  const q=classCartImpactState();
  let panel=$('cartImpactReadout');
  if(!!q!==cartImpactEnergyActive){
    cartImpactEnergyActive=!!q;
    setTxt($('consbar').querySelector('.erow .k'),q?'动能保持':'能量保持');
  }
  if(!q){panel?.remove();return null;}
  if(!panel){
    panel=document.createElement('div');panel.id='cartImpactReadout';
    panel.style.cssText='border-top:1px solid var(--line);margin-top:6px;padding-top:5px;font:600 12px/1.45 var(--sans);white-space:pre-line;color:var(--text);';
    $('consMomentum').after(panel);
  }
  const p=classCartImpactSample(q);
  if(cartImpactComparison?.doc===doc&&cartImpactComparison.revision!==docEditRevision){
    if(cartImpactComparison.signature!==classCartImpactSignature())cartImpactComparison=null;
    else cartImpactComparison.revision=docEditRevision; // an unsuccessful trial did not change this legal setup
  }
  const old=cartImpactComparison?.doc===doc?cartImpactComparison.previous:null;
  const sign=v=>(v<-.0005?'−':v>.0005?'+':'')+Math.abs(Math.abs(v)<.0005?0:v).toFixed(3);
  const row=x=>'左车 '+sign(x.u[0])+' → '+sign(x.v[0])+'　右车 '+sign(x.u[1])+' → '+sign(x.v[1])+' m/s';
  const totals=x=>'总 pₓ '+x.p.map(v=>v.toFixed(3)).join(' → ')+' N·s　K '+x.k.map(v=>v.toFixed(4)).join(' → ')+' J';
  const theory=classCartImpactTheory(q,p);
  setTxt(panel,'共同 e='+q.e.toFixed(2)+(p?' · 真实接触 t='+p.t.toFixed(3)+' s\n'+row(p)+'\n'+totals(p)+
    (theory?'\n解析碰后 vₓ：'+theory.speeds.map(sign).join(' / ')+' m/s':''):' · 尚无此次碰撞实测')+
    (old?'\n上次 e='+old.e.toFixed(2)+' · 实测\n'+row(old)+'\n'+totals(old):''));
  return {...q,sample:p};
}

function updateConsbar() {
  if (!consOn) return;
  const cartImpact=updateCartImpactReadout();
  const astro = doc.entities.some((e) => e.physics.gravitating);
  const atwood = !astro && doc.entities.some((e) => e.type === 'pulley');
  const rotation = !astro && !atwood && (doc.kind === 'rotation' || doc.entities.some((e) => e.physics.spinLock));   // PHY-34
  $('consMomentum').style.display = astro || rotation || atwood ? 'none' : 'grid';
  $('consAstro').style.display = astro ? 'grid' : 'none';
  $('consRotation').style.display = rotation ? 'grid' : 'none';
  $('consAtwood').style.display = atwood ? 'grid' : 'none';
  if (astro) { updateAstroCons(); return; }
  if (rotation) { updateRotationCons(); return; }
  if (atwood) { updateAtwoodCons(); return; }
  const live = runtime.systemTotals();
  if (!momentumBase || momentumBase.epoch !== runtime.epoch) {
    const en0 = runtime.energyTotals();
    momentumBase = { epoch: runtime.epoch, KE: en0.ke, E: en0.ke + en0.pe };
  }
  // 能量保持口径=总机械能 E/E0（energyTotals：KE+重力势+弹性势，与曲线能量模式同源）：
  // 纯 KE/KE0 在斜面类增速场景会飙出荒谬读数（能量保持 3044%——视觉门实测），
  // E 守恒口径天然有界；悬浮对撞场景 PE 恒 0，退化为原 KE 口径不受影响
  const en = runtime.energyTotals();
  if(cartImpact){
    // Refer to the measured pre-contact state, including after a provisional scene rolled back.
    const before=cartImpact.sample?.k[0]??en.ke;
    updateEnergyBar(before>.01?en.ke/before:0,1);
  } else if (momentumBase.E < 0.05) {
    // 初始 E≈0（无动态体/全悬浮静止）：保持率无意义，隐藏比例条数字
    setSt($('ebFill'), 'transform', 'scaleX(0)');
    setTxt($('ebPct'), '基准≈0');
  } else {
    const keFrac = en.ke + en.pe > 0 ? Math.max(0, Math.min(1, en.ke / (en.ke + en.pe))) : 1;
    updateEnergyBar((en.ke + en.pe) / momentumBase.E, keFrac);   // KE/PE 分段随实时占比
  }
  setMathTxt($('cbP'), `${live.p[0].toFixed(3)} N·s`);
  setMathTxt($('cbKE'), `${live.ke.toFixed(3)} J`);
  const rep = runtime.collisionReports[runtime.collisionReports.length - 1];
  if (!rep) {
    setMathTxt($('cbT'), '尚无碰撞');
    setMathTxt($('cbPerr'), '--');
    ['cbPb', 'cbPa', 'cbKEb', 'cbKEa'].forEach((id) => { setMathTxt($(id), '--'); });
    return;
  }
  setMathTxt($('cbT'), `t=${rep.t.toFixed(3)}s`);
  const pB = rep.pBefore[0], pA = rep.pAfter[0];
  const err = Math.abs(pB) > 1e-9 ? Math.abs(pA - pB) / Math.abs(pB) * 100 : 0;
  setMathTxt($('cbPerr'), `${err.toFixed(3)}%`);
  setSt($('cbPerr'), 'color', err < 1 ? 'var(--accent)' : 'var(--danger)');
  setMathTxt($('cbPb'), `${pB.toFixed(3)} N·s`);
  setMathTxt($('cbPa'), `${pA.toFixed(3)} N·s`);
  setMathTxt($('cbKEb'), `${rep.keBefore.toFixed(3)} J`);
  setMathTxt($('cbKEa'), `${rep.keAfter.toFixed(3)} J`);
}

// 阿特伍德遥测：在零初速匀加速前提下用重侧端点位移反解 a=2d/t²；早期样本不足时退化为 v/t，不做最小二乘二次拟合
function atwoodInfo() {
  const pairs = runtime._pulleyPairs || [];
  let a = null, b = null;
  if (pairs.length) {
    [a, b] = pairs[0].balls;
  } else {
    const hasPulley = (doc && doc.entities || []).some((e) => e.type === 'pulley');
    if (!hasPulley) return null;
    const dyn = (doc.entities || [])
      .filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false)
      .map((e) => {
        const bd = runtime.binds.get(e.id);
        return bd && bd.body ? { body: bd.body, m: e.physics.mass || 1, y0: e.transform?.pos?.[1] ?? bd.body.translation().y } : null;
      })
      .filter(Boolean);
    if (dyn.length < 2) return null;
    [a, b] = dyn;
  }
  const pa = a.body.translation(), pb = b.body.translation();
  const va = a.body.linvel(), vb = b.body.linvel();
  const m1 = a.m, m2 = b.m;
  const g = Math.abs(doc.gravity || -9.81);
  const aT = Math.abs(m1 - m2) * g / (m1 + m2);
  const y0Heavy = m1 > m2 ? a.y0 : b.y0;
  const yHeavyNow = m1 > m2 ? pa.y : pb.y;
  const vHeavyNow = m1 > m2 ? -va.y : -vb.y;
  const d = Math.max(y0Heavy - yHeavyNow, 0);
  let aFit = aT;
  if (runtime.simT >= 0.08 && d > 1e-4) {
    aFit = 2 * d / (runtime.simT * runtime.simT);
  } else if (runtime.simT >= 0.015 && Math.abs(vHeavyNow) > 1e-4) {
    aFit = Math.abs(vHeavyNow) / runtime.simT;
  }
  const pair = pairs[0] || null;
  return {
    m1, m2, aMeasured: +aFit.toFixed(4), drop: +d.toFixed(4),
    g, simT: runtime.simT, heavyIsLeft: m1 > m2,
    massive: !!(pair && pair.massive),
    massiveSolver: pair && pair.last ? { ...pair.last } : null,
    pulley: pair ? {
      id: pair.pulleyId,
      radius: pair.R,
      inertia: pair.inertia,
      effectiveMass: pair.inertia / Math.max(1e-12, pair.R * pair.R),
      couplingActive: pair.couplingActive,
      inertiaSource: pair.inertiaSource,
    } : null,
  };
}

function astroWithDrift() {
  const a = astroInfo();
  if (!a) return null;
  if (!astroBase || astroBase.epoch !== runtime.epoch) astroBase = { epoch: runtime.epoch, E: a.E, L: a.Lz };
  return {
    ...a, simT: runtime.simT,
    driftE: Math.abs(a.E - astroBase.E) / Math.max(Math.abs(astroBase.E), 1e-12) * 100,
    driftL: Math.abs(a.Lz - astroBase.L) / Math.max(Math.abs(astroBase.L), 1e-12) * 100,
  };
}

function updateAstroCons() {
  const a = astroWithDrift();
  if (!a) return;
  updateEnergyBar(a.E / astroBase.E, a.KE / Math.max(a.KE + Math.abs(a.PE), 1e-12));   // KE/PE 构成分色
  const dE = Math.abs(a.E - astroBase.E) / Math.max(Math.abs(astroBase.E), 1e-12) * 100;
  const dL = Math.abs(a.Lz - astroBase.L) / Math.max(Math.abs(astroBase.L), 1e-12) * 100;
  setMathTxt($('caE'), `${a.E.toFixed(3)} J`);
  setMathTxt($('caEdrift'), `${dE.toFixed(3)}%`);
  setSt($('caEdrift'), 'color', dE < 2 ? 'var(--accent)' : 'var(--danger)');
  setMathTxt($('caL'), `${a.Lz.toFixed(3)} kg·m²/s`);
  setMathTxt($('caLdrift'), `${dL.toFixed(3)}%`);
  setSt($('caLdrift'), 'color', dL < 2 ? 'var(--accent)' : 'var(--danger)');
  if(a.orbitPair){
    const [p,q]=a.orbitPair.rows;
    setMathTxt($('caEcc'),p.eccited!=null&&q.eccited!=null?p.eccited.toFixed(3)+' / '+q.eccited.toFixed(3):'等采样');
    setMathTxt($('caT'),a.orbitCheck.completed?'两轨均已过一圈':'采样中');
    setMathTxt($('caR'),p.r.toFixed(2)+' / '+q.r.toFixed(2)+' m');
  }else{
    setMathTxt($('caEcc'), a.ecc != null ? a.ecc.toFixed(3) : '--');
    setMathTxt($('caT'), a.period != null ? a.period.toFixed(2)+' s' : '采样中');
    setMathTxt($('caR'), a.rmin != null ? a.rmin.toFixed(2)+' / '+a.rmax.toFixed(2)+' m' : '--');
  }
  setMathTxt($('caTime'), `t=${runtime.simT.toFixed(1)}s`);
}

// ============ 底栏读数 + 检查器实时区 ============
let roTimer = 0;
const _beatAcc = { t: 0 };
let _pcTrailsAuto = false;   // MOD-502：双摆解释临时开的轨迹   // FX-524 节拍累时
const _beatDots = [];        // FX-524 节拍点池(≤64)
function _measuredMainId() {
  for (const e of doc.entities) if (e.measured) return e.id;
  return null;
}
let _seenReports = 0;
let _liveEls = null;      // PL-51：liveGrid 读数元素缓存（原每项每轮 querySelector）
const _livePrev = {};       // FX-553：上一拍数值（变化率检测）
const _liveFlash = {};      // FX-553：脉冲计时器句柄
const _ropeTautT = new Map();   // FX-541：每绳绷紧音冷却时间戳
function liveEls() {
  if (_liveEls) return _liveEls;
  const grid = document.getElementById('liveGrid');
  _liveEls = { grid, map: new Map() };
  if (grid) {
    for (const el of grid.querySelectorAll('[data-lv]')) _liveEls.map.set(el.dataset.lv, el);
  }
  return _liveEls;
}
function photogateText(r,beam=false) {
  if(replaying)return beam?'回放不重新测量':'回放不重新计次';
  if(beam){
    const b=r?.beam;
    if(!b||b.state==='unsupported')return '只支持固定门和箱形车体，且两者端面与世界坐标轴对齐';
    if(b.state==='initial')return '开始时已遮光，未计完整时长';
    if(b.state==='blocked')return '正在遮光，离开光束后显示时长';
    if(!b.last)return '等待遮光';
    const m=b.last, kind=m.kind==='through'?(m.direction<0?'反向':'正向'):m.kind==='return'?'同侧退回':'从侧边离束';
    return '遮光 '+(1000*m.durationS).toFixed(2)+' ms（'+m.startT.toFixed(3)+' → '+m.endT.toFixed(3)+' s，'+kind+'）';
  }
  if(!r)return '需用固定门绑定一个动态体';
  if(!r.count)return '等待穿过';
  const direction=x=>x<0?'反向':'正向';
  const first='首次 '+r.crossedT.toFixed(3)+' s · '+direction(r.direction);
  return r.count<2?first:first+'；第'+r.count+'次 '+r.lastCrossedT.toFixed(3)+' s · '+direction(r.lastDirection);
}

function updatePhotogateReadout() {
  syncPhotogateExportControls();
  let panel=$('photogateReadout');
  const timers=(runtime?._photogates||[]).filter(g=>g.e.visible!==false);
  if(!timers.length||provisionalSceneInstall()){
    if(panel)panel.hidden=true;
    return;
  }
  if(!panel){
    panel=document.createElement('div');panel.id='photogateReadout';
    panel.style.cssText='position:absolute;top:16px;right:12px;z-index:16;max-width:calc(100% - 24px);pointer-events:none;white-space:pre-line;overflow-wrap:anywhere;padding:8px 12px;border:1px solid var(--line-strong);border-radius:var(--r-ctl);background:rgba(255,255,255,.96);color:var(--text);font:600 13px/1.5 var(--sans);font-variant-numeric:tabular-nums;box-shadow:var(--shadow-island)';
    $('stage').append(panel);
  }
  panel.hidden=false;
  const unblockedTitle='光电门 · 只计动体中心穿过开口';
  const hasBeam=timers.some(g=>g.e.params?.beamTiming===true), hasCenter=timers.some(g=>g.e.params?.beamTiming!==true);
  const title=hasBeam?(hasCenter?'光电门 · 理想光束遮光 / 车心过门':'光电门 · 理想光束遮光时长'):unblockedTitle;
  setTxt(panel,title+'\n'+timers.slice(0,4).map(g=>
    g.e.name+'：'+photogateText(runtime.sensorReadings.get(g.e.id),g.e.params?.beamTiming===true)).join('\n'));
  const field=$('inspBody')?.querySelector('[data-photogate-inspector]');
  if(field){
    const id=field.dataset.photogateInspector;
    setTxt(field,photogateText(runtime.sensorReadings.get(id),getEntity(doc,id)?.params?.beamTiming===true));
  }
}

function updateReadouts() {
  updateFloatingReadout();
  updateHydroProjectionReadout();
  updatePhotogateReadout();
  setTxt($('roT'), runtime.simT.toFixed(3));
  setTxt($('roN'), String(doc.entities.length));
  const e = selectedId ? getEntity(doc, selectedId) : null;
  const roSel = $('roSel');
  if (!e) { setTxt(roSel, '未选中'); if (roSel) roSel.title = ''; }
  else {
    const t = runtime.telemetry(e.id);
    // UI-543：动量带单位（与其余读数口径一致）
    const selTxt = t
      ? `${e.name}  v=${t.speed.toFixed(2)}m/s  h=${t.height.toFixed(2)}m  |p|=${t.momentum.toFixed(2)}N·s`
      : `${e.name}  仅视觉`;
    setTxt(roSel, selTxt);
    if (roSel) roSel.title = selTxt;   // UI-542：截断时悬停读全文
    const { grid, map } = liveEls();
    if (grid) {
      // FX-553：数值流动高亮——变化率超阈值的行 150ms 琥珀脉冲（读数「活」了,静止=常态、突变=亮）
      const set = (k, v) => {
        const el = map.get(k);
        if (!el) return;
        setTxt(el, v);
        const pv = _livePrev[k];
        const nv = Number(v);
        if (pv != null && Number.isFinite(nv) && Math.abs(nv - pv) > Math.max(Math.abs(pv) * 0.05, 0.02)) {
          el.style.color = 'var(--accent-hi)';
          clearTimeout(_liveFlash[k]);
          _liveFlash[k] = setTimeout(() => { if (el.isConnected) el.style.color = ''; }, 150);
        }
        if (Number.isFinite(nv)) _livePrev[k] = nv;
      };
      if (t) {
        set('speed', t.speed.toFixed(3));
        set('height', t.height.toFixed(3));
        set('dist', (t.dist || 0).toFixed(3));   // U-READ：累计路程（标量,非位移）
        set('mass', t.mass.toFixed(2));
        set('momentum', t.momentum.toFixed(3));
        set('keTrans', t.keTrans.toFixed(3));
        set('omega', Math.hypot(t.angvel[0], t.angvel[1], t.angvel[2]).toFixed(2));   // UI-540：单位口径统一进格内（.u2）
        set('angMom', (t.angularMomentumMagnitude || 0).toFixed(3));
        set('keRot', (t.keRot || 0).toFixed(3));
        const tqMag = t.torqueMagnitude || 0;
        const tqKind = t.torqueKind === 'gravity' ? '重力矩' : '接口载荷';
        set('torque', `${tqMag.toFixed(3)}·${tqKind}`);
        set('vel', `[${t.vel[0].toFixed(2)}, ${t.vel[1].toFixed(2)}, ${t.vel[2].toFixed(2)}]`);
        if (e.type === 'detector') {
          const rec = runtime.sensorReadings.get(e.id);
          const last = rec && rec.lastHit;
          set('hits', rec ? String(rec.count || 0) : '0');
          set('hitpos', last
            ? `t=${last.time.toFixed(3)}s [${last.pos.map((x) => x.toFixed(2)).join(', ')}] v=${last.speed.toFixed(2)}m/s`
            : '无');
        }
        if (e.physics && e.physics.charge) {
          const part = runtime.binds.get(e.id)?.particle;
          const last = part && part.lastCollision;
          set('pcolhits', String(part ? (part.collisionHitCount || 0) : 0));
          set('pcollast', last
            ? `t=${last.time.toFixed(3)}s ${last.entityName} e=${last.restitution.toFixed(2)} ΔK=${last.kineticEnergyDelta.toExponential(2)}J${last.momentumClosure != null ? ` |Δp|=${last.momentumClosure.toExponential(1)}` : ''}`
            : '无');
        }
        const col = runtime.lastCollisionFor(e.id);
        set('coll', col ? `t=${col.t.toFixed(2)}s` : '无');
        // 滚动状态（Goal 六「滚动或滑动状态」）：|v| vs |ω|r 判定（r 已知且角速度非零才有意义）
        const r = e.params && e.params.radius;
        const w = Math.hypot(t.angvel[0], t.angvel[1], t.angvel[2]);
        if (r > 0 && t.speed > 0.02) {
          const vr = w * r;
          const rel = Math.abs(t.speed - vr) / Math.max(t.speed, vr);
          set('roll', rel < 0.08 ? `纯滚动 (ωr=${vr.toFixed(2)})` : `滑动 (ωr=${vr.toFixed(2)})`);
        } else {
          set('roll', t.speed <= 0.02 ? '静止' : '—');
        }
      } else {
        // UI-539：编辑态「待运行」区别于真零值（运行中无数据仍是 --）
        const nd = mode === 'run' ? '--' : '待运行';
        ['speed', 'height', 'mass', 'momentum', 'keTrans', 'omega', 'angMom', 'keRot', 'torque', 'vel', 'coll', 'roll', 'hits', 'hitpos', 'pcolhits', 'pcollast'].forEach((k) => set(k, nd));
      }
    }
  }
}

// ============ 时间曲线（多实体速率/高度 + 系统KE） ============
// 双车专用通道：与原厂曲线共用面板，但从实际固定步采样而非 0.15s HUD 刷新；
// 压簧力本来就是当前步实际施加的平均值，不能由理想公式或速度反推。
function resetRecoilCurve() {
  const hadCart = recoilCurve.active;
  recoilCurve.active = !!cartRecoilLive();
  recoilCurve.rows.length = 0;
  recoilCurve.release = null;
  if (!hadCart && !recoilCurve.active) return;
  if (curvesOn) {
    curveData.t.length = 0; curveData.ke.length = 0; curveData.pe.length = 0;
    curveData.byId.clear(); curveData.rot.clear(); curveData.epoch = -1; curveData.legendN = -1;
    updateCurveLegend();
  }
  syncRecoilCurveControls();
  if (curvesOn) drawCurves();
}
function captureRecoilCurve() {
  const t = runtime.simT, last = recoilCurve.rows.at(-1);
  if (!recoilCurve.active || replaying || _probing || verifyBusy || applyAgentBusy ||
      t > RECOIL_CURVE_END + 1e-7 || (last && t <= last.t + 1e-7)) return false;
  const q = cartRecoilLive();
  if (!q) return false;
  const [l,r] = q.rows;
  recoilCurve.rows.push({t, leftV:l.v.x, rightV:r.v.x, leftMass:l.m, rightMass:r.m, px:q.px,
    force:last ? q.st.lastForce : null, stepStart:last?.t ?? null});
  recoilCurve.release = q.st.releasedAt;
  return true;
}
function recoilCurveVisible() { return recoilCurve.active && curveMode === 'motion'; }
function syncRecoilCurveControls() {
  const on = recoilCurveVisible(), panel = $('curvePanel'), cv = $('curveCanvas');
  if (panel.classList.contains('cart-motion') !== on) {
    panel.classList.toggle('cart-motion',on);
    cv.height = on ? 157 : 78;
    _curveHoverIdx = -1;
    $('curveTip').style.display = 'none';
  }
  const btn = $('btnCurveCSV'), phase = $('curveCartPhase');
  btn.hidden = phase.hidden = !on;
  btn.disabled = recoilCurve.rows.length < 2;
  const rows = recoilCurve.rows, release = recoilCurve.release;
  const summary = !rows.length ? '点「运行」采集真实数据' :
    release == null ? '正在记录 · 尚未离簧' : '离簧 ' + release.toFixed(3) + ' s · 此后弹簧推力为 0';
  setTxt(phase,summary + ' ｜ 推力为步内平均');
}
function refreshRecoilCurve() {
  if (!curvesOn || !recoilCurveVisible()) return;
  syncRecoilCurveControls();
  drawCurves();
}
function drawRecoilCurves(ctx,W,H) {
  const rows = recoilCurve.rows, n = rows.length;
  const label = (s,x,y,align='left')=>{
    ctx.font='10px ui-sans-serif, sans-serif'; ctx.fillStyle='#344359'; ctx.textAlign=align;
    ctx.fillText(s,x,y);
  };
  if(n<2){label('运行后记录双车曲线',W/2,H/2,'center');return;}
  const t0=rows[0].t, t1=rows[n-1].t, bw=W-12, x=t=>6+(t-t0)*bw/Math.max(t1-t0,1e-6);
  const vMax=Math.max(.10,...rows.map(r=>Math.max(Math.abs(r.leftV),Math.abs(r.rightV))));
  const pMax=Math.max(.01,...rows.map(r=>Math.abs(r.px)));
  const fMax=Math.max(.10,...rows.map(r=>r.force??0));
  const lanes = [[16,46,31,'有向速度 vₓ（m/s）','±'+vMax.toFixed(2)],
    [65,91,78,'总水平动量 pₓ（kg·m/s）','±'+pMax.toFixed(3)],
    [109,139,138,'弹簧推力 |F|（N）','0–'+fMax.toFixed(2)]];
  const release=recoilCurve.release;
  for(const [top,bottom,zero,title,scale] of lanes){
    label(title,6,top-3); label(scale,W-6,top-3,'right');
    ctx.fillStyle='rgba(148,163,184,.13)';ctx.fillRect(6,top,bw,bottom-top);
    ctx.strokeStyle='rgba(38,54,80,.40)';ctx.lineWidth=1;ctx.setLineDash([2,3]);
    ctx.beginPath();ctx.moveTo(6,zero);ctx.lineTo(W-6,zero);ctx.stroke();
    if(release!=null && release>=t0 && release<=t1){
      const cut=x(release);
      ctx.strokeStyle='#854416';ctx.setLineDash([3,2]);ctx.beginPath();ctx.moveTo(cut,top);ctx.lineTo(cut,bottom);ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  const pointTrace = (key,color,zero,range,limit,dashes=[])=>{
    ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.setLineDash(dashes);ctx.beginPath();
    for(let j=0;j<n;j++){
      const r=rows[j], yy=zero-(r[key]/limit)*range;
      if(j)ctx.lineTo(x(r.t),yy);else ctx.moveTo(x(r.t),yy);
    }
    ctx.stroke();ctx.setLineDash([]);
  };
  pointTrace('leftV',RECOIL_COLORS[0],31,13,vMax);
  pointTrace('rightV',RECOIL_COLORS[1],31,13,vMax,[4,2]);
  pointTrace('px',RECOIL_COLORS[2],78,10,pMax);
  // 左闭右开步区间；跨离面步仅该步的有效接触部分参与平均。
  ctx.strokeStyle=RECOIL_COLORS[3];ctx.lineWidth=1.8;ctx.beginPath();
  for(let j=1;j<n;j++){
    const r=rows[j], yy=138-r.force/fMax*26;
    if(j===1)ctx.moveTo(x(r.stepStart),yy);else ctx.lineTo(x(r.stepStart),yy);
    ctx.lineTo(x(r.t),yy);
  }
  ctx.stroke();
  if(_curveHoverIdx>=0&&_curveHoverIdx<n){
    const xx=x(rows[_curveHoverIdx].t);
    ctx.strokeStyle='#344359';ctx.setLineDash([2,2]);ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(xx,16);ctx.lineTo(xx,139);ctx.stroke();ctx.setLineDash([]);
  }
  label(t0.toFixed(2)+' s',6,H-5);label(t1.toFixed(2)+' s',W-6,H-5,'right');
}
function sampleCurves() {
  if (curveData.epoch !== runtime.epoch) {   // rebuild 后重采
    curveData.epoch = runtime.epoch;
    curveData.t.length = 0; curveData.ke.length = 0; curveData.pe.length = 0;
    curveData.byId.clear(); curveData.rot.clear(); curveData.legendN = -1;
  } else if (curveData.t.length && Math.abs(runtime.simT - curveData.t[curveData.t.length - 1]) < 1e-6) {
    return;   // 定格/暂停同一仿真时刻不重复堆点，保留撞击前真值曲线
  }
  curveData.t.push(runtime.simT);
  const en = runtime.energyTotals();
  curveData.ke.push(en.ke);
  curveData.pe.push(en.pe);
  for (const e of doc.entities) {
    if (e.physics.body !== 'dynamic' || e.visible === false) continue;
    let sr = curveData.byId.get(e.id);
    if (!sr) { sr = { name: e.name, speed: [], height: [] }; curveData.byId.set(e.id, sr); }
    const t = runtime.telemetry(e.id);
    sr.speed.push(t ? t.speed : 0);
    sr.height.push(t ? t.height : 0);
  }

  // R10/O-006：角量通道只从 runtime telemetry/rotViz 状态采样，不从 DOM 读数复读。
  // 曲线聚焦一个目标（工位排序保证非平衡/主目标在前，选择可改变焦点），避免多工位线团。
  if (curveMode === 'rotation' && rotationVizPlan && rotationVizPlan.active) {
    const st = computeRotationVisualState();
    const target = st && st.focus;
    if (target) {
      let sr = curveData.rot.get(target.key);
      if (!sr) {
        sr = { key: target.key, name: target.label, omega: [], angle: [], L: [], keRot: [], torque: [], torqueMode: target.torqueMode, torqueLabel: target.torqueLabel, angleState: { prevRaw: NaN, value: NaN } };
        curveData.rot.set(target.key, sr);
      }
      const unwrapped = unwrapAngleStep(sr.angleState, target.angleRaw);
      sr.torqueMode = target.torqueMode;
      sr.torqueLabel = target.torqueLabel;
      sr.omega.push(target.omega);
      sr.angle.push(unwrapped);
      sr.L.push(target.angularMomentumMagnitude);
      sr.keRot.push(target.keRot);
      sr.torque.push(target.torqueAvailable ? target.torqueMagnitude : NaN);
    }
  }
  if (curveData.t.length > 300) {
    curveData.t.shift(); curveData.ke.shift(); curveData.pe.shift();
    for (const sr of curveData.byId.values()) { sr.speed.shift(); sr.height.shift(); }
    for (const sr of curveData.rot.values()) { sr.omega.shift(); sr.angle.shift(); sr.L.shift(); sr.keRot.shift(); sr.torque.shift(); }
  }
  // 图例跟数据走（采样侧即时刷新——PL-52 解耦后画布 0.45s 节流不再携带图例更新）
  const legendKey = curveMode + ':' + curveData.byId.size + ':' + curveData.rot.size;
  if (curveData.legendN !== legendKey) {
    curveData.legendN = legendKey;
    updateCurveLegend();
  }
  // PL-52：采样（0.15s，数据必须连续）与重绘（0.45s，canvas 全幅重画贵）解耦节流
  _curveDrawT += 0.15;
  if (_curveDrawT >= 0.45) { _curveDrawT = 0; drawCurves(); }
}

let _curveDrawT = 1;   // 初值 1：首次采样后立即出图

let _curveHoverIdx = -1;
function onCurveHover(ev) {
  const cv = $('curveCanvas'), tip = $('curveTip');
  const cart = recoilCurveVisible(), n = cart ? recoilCurve.rows.length : curveData.t.length;
  if (!cv || !tip || n < 2) { if (tip) tip.style.display = 'none'; return; }
  const r = cv.getBoundingClientRect();
  const margin = cart ? 6/cv.width*r.width : 4;
  const frac = Math.max(0, Math.min(1, (ev.clientX - r.left - margin) / Math.max(1, r.width - 2*margin)));
  const idx = Math.round(frac * (n - 1));
  _curveHoverIdx = idx;
  if (cart) {
    const q = recoilCurve.rows[idx], force = q.force == null ? '未步进' : q.force.toFixed(4)+' N（上一固定步）';
    tip.textContent = 't = '+q.t.toFixed(4)+' s\n左车 '+q.leftV.toFixed(4)+' / 右车 '+q.rightV.toFixed(4)+' m/s\n总 pₓ '+q.px.toFixed(6)+' kg·m/s\n弹簧推力 '+force;
    tip.style.display = 'block'; drawCurves(); return;
  }
  const t = curveData.t[idx];
  const lines = [`t=${t.toFixed(2)}s`];
  if (curveMode === 'energy') {
    const ke = curveData.ke[idx] || 0, pe = curveData.pe[idx] || 0;
    lines.push(`KE=${ke.toFixed(2)}J  PE=${pe.toFixed(2)}J  E=${(ke + pe).toFixed(2)}J`);
  } else if (curveMode === 'rotation') {
    const sr = [...curveData.rot.values()][0];
    if (sr) {
      const tv = sr.torque[idx];
      lines.push(`${sr.name}: ω=${(sr.omega[idx] || 0).toFixed(3)}rad/s  θ=${(sr.angle[idx] || 0).toFixed(3)}rad`);
      lines.push(`|L|=${(sr.L[idx] || 0).toFixed(3)}kg·m²/s  Krot=${(sr.keRot[idx] || 0).toFixed(3)}J`);
      lines.push(Number.isFinite(tv) ? `${sr.torqueLabel || '力矩'}=${tv.toFixed(3)}N·m` : '力矩不可用');
    }
  } else {
    let k = 0;
    for (const sr of curveData.byId.values()) {
      if (k >= 2) break;
      const base = sr.name.replace(/\s*\([^)]*\)\s*$/, '').trim() || sr.name;
      lines.push(`${base}: v=${(sr.speed[idx] || 0).toFixed(2)}m/s  h=${(sr.height[idx] || 0).toFixed(2)}m`);
      k++;
    }
    lines.push(`系统 KE=${(curveData.ke[idx] || 0).toFixed(2)}J`);
  }
  renderSubLineEl(tip, lines.join(' ｜ '));
  tip.style.display = 'block';
  drawCurves();
}

function drawCurves() {
  const cv = $('curveCanvas');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  if (recoilCurveVisible()) { drawRecoilCurves(ctx,W,H); return; }
  const n = curveData.t.length;
  if (n < 2) {
    // UI-577：空画布给说明
    ctx.fillStyle = 'rgba(71, 85, 105, 0.75)';
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('运行后记录曲线', W / 2, H / 2 + 4);
    return;
  }
  const t0 = curveData.t[0], t1 = curveData.t[n - 1];
  const span = Math.max(t1 - t0, 1e-6);
  // 背景参考网格线（25% / 50% / 75%），方便课堂目测比例
  const topPad = 14, botPad = 6, plotH = Math.max(20, H - topPad - botPad);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 3]);
  for (const frac of [0.25, 0.5, 0.75]) {
    const gy = H - botPad - frac * plotH;
    ctx.beginPath(); ctx.moveTo(4, gy); ctx.lineTo(W - 4, gy); ctx.stroke();
  }
  ctx.setLineDash([]);

  let keMax = 1e-6, eMax = 1e-6, vMax = 1e-6, hMax = 1e-6;
  for (let i = 0; i < n; i++) {
    const ke = Math.abs(curveData.ke[i] || 0);
    if (ke > keMax) keMax = ke;
    if (curveMode === 'energy') {
      const pe = Math.abs(curveData.pe[i] || 0);
      const tot = Math.abs((curveData.ke[i] || 0) + (curveData.pe[i] || 0));
      if (ke > eMax) eMax = ke;
      if (pe > eMax) eMax = pe;
      if (tot > eMax) eMax = tot;
    }
  }
  if (curveMode === 'motion') {
    for (const sr of curveData.byId.values()) {
      for (const v of sr.speed) if (Math.abs(v) > vMax) vMax = Math.abs(v);
      for (const v of sr.height) if (Math.abs(v) > hMax) hMax = Math.abs(v);
    }
  }
  const rotMax = { omega: 1e-6, angle: 1e-6, L: 1e-6, keRot: 1e-6, torque: 1e-6 };
  if (curveMode === 'rotation') {
    for (const sr of curveData.rot.values()) {
      for (const v of sr.omega) if (Math.abs(v) > rotMax.omega) rotMax.omega = Math.abs(v);
      for (const v of sr.angle) if (Math.abs(v) > rotMax.angle) rotMax.angle = Math.abs(v);
      for (const v of sr.L) if (Math.abs(v) > rotMax.L) rotMax.L = Math.abs(v);
      for (const v of sr.keRot) if (Math.abs(v) > rotMax.keRot) rotMax.keRot = Math.abs(v);
      for (const v of sr.torque) if (Number.isFinite(v) && Math.abs(v) > rotMax.torque) rotMax.torque = Math.abs(v);
    }
  }

  const trace = (get, maxVal, color, dash) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.45;
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = ((curveData.t[i] - t0) / span) * (W - 8) + 4;
      const y = H - botPad - (Math.abs(get(i)) / maxVal) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  };

  const traceSigned = (get, maxVal, color, dash) => {
    const zeroY = topPad + plotH * 0.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.45;
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < n; i++) {
      const v = get(i);
      if (!Number.isFinite(v)) { pen = false; continue; }
      const x = ((curveData.t[i] - t0) / span) * (W - 8) + 4;
      const y = zeroY - (v / maxVal) * plotH * 0.46;
      if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  };

  if (curveMode === 'energy') {
    trace((i) => curveData.ke[i], eMax, '#059669');
    trace((i) => curveData.pe[i], eMax, '#2563eb');
    trace((i) => curveData.ke[i] + curveData.pe[i], eMax, '#d97706');
  } else if (curveMode === 'rotation') {
    // signed 通道以图中线为 0；|L|/Krot 用底轴。各量纲独立归一并标注量程。
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(4, topPad + plotH * 0.5); ctx.lineTo(W - 4, topPad + plotH * 0.5); ctx.stroke();
    const rows = [...curveData.rot.values()];
    const sr = rows[0];
    if (sr) {
      traceSigned((j) => sr.omega[j], rotMax.omega, '#2563eb');
      traceSigned((j) => sr.angle[j], rotMax.angle, '#64748b', [3, 3]);
      trace((j) => sr.L[j], rotMax.L, '#7c3aed');
      trace((j) => sr.keRot[j], rotMax.keRot, '#059669');
      if (sr.torque.some((x) => Number.isFinite(x))) trace((j) => sr.torque[j], rotMax.torque, '#b45309');
    }
  } else {
    let i = 0;
    for (const sr of curveData.byId.values()) {
      const c = CURVE_PALETTE[i % CURVE_PALETTE.length];
      trace((j) => sr.speed[j], vMax, c);              // 速率按独立 vMax 归一（不被 KE 压扁）
      trace((j) => sr.height[j], hMax, c, [3, 3]);     // 高度按独立 hMax 归一
      i++;
    }
    trace((j) => curveData.ke[j], keMax, '#059669');   // KE 按独立 keMax 归一
  }
  // 顶部紧凑刻度标注（各量纲分轴量程，不堆 DOM 节点）
  ctx.fillStyle = 'rgba(71, 85, 105, 0.85)';
  ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  const axisLabel = curveMode === 'energy'
    ? `量程 E≤${eMax.toFixed(1)}J`
    : curveMode === 'rotation'
      ? `分轴 ω≤${rotMax.omega.toFixed(1)}  θ≤${rotMax.angle.toFixed(1)}  L≤${rotMax.L.toFixed(1)}  K≤${rotMax.keRot.toFixed(1)}  τ≤${rotMax.torque.toFixed(1)}`
      : `分轴 v≤${vMax.toFixed(1)}m/s  h≤${hMax.toFixed(1)}m  KE≤${keMax.toFixed(1)}J`;
  drawMathTextFit(ctx, axisLabel, 5, 10, {
    fontSize: 9.4,
    minFontSize: 8.2,
    maxWidth: W - 10,
    family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  });

  // 悬停十字准线
  if (_curveHoverIdx >= 0 && _curveHoverIdx < n) {
    const xh = ((curveData.t[_curveHoverIdx] - t0) / span) * (W - 8) + 4;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(xh, 12); ctx.lineTo(xh, H - 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  // FX-554：实时游标——当前时刻竖线+系统KE 末端圆点+最新值文本
  {
    const xNow = ((curveData.t[n - 1] - t0) / span) * (W - 8) + 4;
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xNow, 12); ctx.lineTo(xNow, H - 2);
    ctx.stroke();
    const keNow = curveData.ke[n - 1];
    let yNow = H - botPad - (Math.abs(keNow) / (curveMode === 'energy' ? eMax : keMax)) * plotH;
    let label = curveMode === 'energy'
      ? `E=${(curveData.ke[n - 1] + curveData.pe[n - 1]).toFixed(2)}J`
      : `KE=${keNow.toFixed(2)}J`;
    if (curveMode === 'rotation') {
      const sr = [...curveData.rot.values()][0];
      const lv = sr ? (sr.L[n - 1] || 0) : 0;
      yNow = H - botPad - (Math.abs(lv) / rotMax.L) * plotH;
      label = sr ? `L=${lv.toFixed(2)}kg·m²/s` : '转动通道';
    }
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(xNow, yNow, 3, 0, Math.PI * 2);
    ctx.fill();
    const ly = yNow < 30 ? yNow + 13 : yNow - 6;
    const alignRight = xNow > W - 64;
    drawMathTextFit(ctx, label, xNow + (alignRight ? -5 : 5), Math.max(22, Math.min(H - 6, ly)), {
      fontSize: 10.2,
      minFontSize: 8.8,
      maxWidth: Math.min(118, W - 12),
      family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      align: alignRight ? 'right' : 'left',
    });
  }
  // A2b 教学打标：关键事件时刻的竖线+时刻标签
  {
    const now = performance.now();
    for (let k = teachMarks.length - 1; k >= 0; k--) {
      if (teachMarks[k].until < now) { teachMarks.splice(k, 1); continue; }
      const t = teachMarks[k].t;
      if (t < t0 || t > t1) continue;
      const x = ((t - t0) / span) * (W - 8) + 4;
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, 12); ctx.lineTo(x, H - 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#b45309';
      const markRight = x > W - 40;
      drawMathTextFit(ctx, `t=${t.toFixed(2)}s`, x + (markRight ? -3 : 3), 21, {
        fontSize: 9.4,
        minFontSize: 8.4,
        maxWidth: 58,
        family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        align: markRight ? 'right' : 'left',
      });
    }
  }
}

function updateCurveLegend() {
  const el = $('curveLegend');
  if (!el) return;
  el.innerHTML = '';
  if(recoilCurveVisible()) {
    for(const [i,label] of ['左车 vₓ','右车 vₓ（虚线）','总水平动量','弹簧推力'].entries()) {
      const sp=document.createElement('span');sp.style.color=RECOIL_COLORS[i];sp.textContent=label;el.appendChild(sp);
    }
    return;
  }
  // UI-578：色块用 span::before + currentColor 实现（不增 DOM 节点，p15/p22 的 span 计数与文案断言保持）
  if (curveMode === 'energy') {
    // 能量模式图例（量纲 J；重力势能基准 y=0，天体引力势能口径属守恒量条）
    for (const [txt, c] of [['动能KE', '#059669'], ['势能PE', '#2563eb'], ['总能量E', '#d97706']]) {
      const sp = document.createElement('span');
      sp.style.color = c;
      sp.textContent = txt;
      el.appendChild(sp);
    }
    return;
  }
  if (curveMode === 'rotation') {
    const rows = [...curveData.rot.values()];
    if (!rows.length) {
      const sp = document.createElement('span');
      sp.style.color = '#64748b';
      sp.textContent = '转动通道待采样';
      el.appendChild(sp);
      return;
    }
    const sr = rows[0];
    const entries = [
      [`${sr.name}ω`, '#2563eb'],
      [`${sr.name}角度`, '#64748b'],
      [`${sr.name}|L|`, '#7c3aed'],
      [`${sr.name}转动KE`, '#059669'],
    ];
    if (sr.torque && sr.torque.some((x) => Number.isFinite(x))) entries.push([`${sr.name}${sr.torqueLabel || '力矩'}`, '#b45309']);
    else entries.push([`${sr.name}τ不可用`, '#94a3b8']);
    for (const [txt, c] of entries) {
      const sp = document.createElement('span');
      sp.style.color = c;
      sp.textContent = txt;
      el.appendChild(sp);
    }
    return;
  }
  let i = 0;
  for (const sr of curveData.byId.values()) {
    const c = CURVE_PALETTE[i % CURVE_PALETTE.length];
    // 括号注记（如"入射球 (e=1)"）在图例里是复读噪声：只留主名，速率/高度关键词保留（p22 断言依赖）
    const base = sr.name.replace(/\s*\([^)]*\)\s*$/, '').trim() || sr.name;
    const sp = document.createElement('span');
    sp.style.color = c;
    sp.textContent = `${base}速率`;
    const hp = document.createElement('span');
    hp.style.color = c;
    hp.textContent = `${base}高度`;
    el.append(sp, hp);
    i++;
  }
  const ke = document.createElement('span');
  ke.style.color = '#059669';
  ke.textContent = '系统KE';
  el.appendChild(ke);
}

// ============ 单位标尺动态刻度（档位 0.1/0.5/1/5 m 随视野自适应，网格视觉密度联动） ============
const GRID_STEPS = [0.1, 0.5, 1, 5];
let gridStep = 1;
function updateScaleReadout() {
  const el = $('scaleReadout');
  if (!el) return;
  // UI-611：ghost 跟随期的吸附状态条——独立小签(画布左下角),不占用 scaleReadout
  // (替换式曾让 p10 标尺断言误吃——标尺与吸附是并行的两件事,共存而非顶替)
  {
    const gs = viewport.ghostState();
    let tag = document.getElementById('snapTag');
    if (gs.visible && gs.follow) {
      if (!tag) {
        tag = document.createElement('div');
        tag.id = 'snapTag';
        tag.style.cssText = 'position:fixed;left:12px;bottom:calc(var(--simbar-h) + 12px);z-index:40;font-family:var(--mono);font-size:11px;color:var(--accent-hi);background:rgba(18,20,24,.88);border:1px solid var(--line);border-radius:6px;padding:2px 10px;pointer-events:none;white-space:nowrap';
        document.body.appendChild(tag);
      }
      const LBL = { grid: '网格 0.5m', surface: '表面', endpoint: '端点', center: '质心', off: '关闭' };
      tag.style.display = 'block';
      tag.textContent = `吸附：${LBL[gs.snapMode] || gs.snapMode}${gs.snapped ? ' · 已吸附' : ''}`;
    } else if (tag) tag.style.display = 'none';
  }
  // UI-604：网格隐藏时读数改说真话（网格/轴都被 setGridVisible 关掉）
  if (viewport._gridOn === false) { setTxt(el, '网格已隐藏'); return; }
  const cam = viewport.camera;
  const viewW = cam.isOrthographicCamera
    ? (cam.right - cam.left) / (cam.zoom || 1)
    : 2 * cam.position.distanceTo(viewport.controls.target) * Math.tan((cam.fov || 42) * Math.PI / 360);
  // 档位自适应（逐档收敛；阈值比 42/8=5.25 > 相邻档位比 5 → 无震荡区间）
  const idx = GRID_STEPS.indexOf(gridStep);
  const cells0 = viewW / gridStep;
  if (cells0 > 42 && idx < GRID_STEPS.length - 1) gridStep = GRID_STEPS[idx + 1];
  else if (cells0 < 8 && idx > 0) gridStep = GRID_STEPS[idx - 1];
  viewport.setGridScale(gridStep);
  const cells = viewW / gridStep;
  el.textContent = `网格 1 格 = ${gridStep} m · 视野宽约 ${viewW.toFixed(1)} m ≈ ${cells.toFixed(1)} 格`;   // UI-605：全角分隔换 ·，mono 等宽对齐
}

// ============ 录制 / 回放 ============
let replaying = false;
let replayIdx = 0;
let scrubbing = false;   // 回放时间轴拖动中：暂停自动推进，逐帧由 oninput 驱动
let _replayAcc = 0;      // FEEL-99 收编：帧数据 60Hz 采样（every:2×1/120s），墙钟配速推进——
                         // 旧 round(rawDt*60)+max(1) 钳制在高刷屏变倍速（240Hz=4x）

let _recTimer = 0;   // UI-566：录制时长读数
function toggleFrameRec() {
  if (replaying) { stopReplay(); return; }
  if (runtime.recFrames) {
    runtime.recFrames = false;
    clearInterval(_recTimer);
    $('btnFrameRec').classList.remove('hot');
    setBtnText('btnFrameRec', '录制');
    $('btnReplay').disabled = runtime.frames.length < 2;
    toast(`已录制 ${runtime.frames.length} 帧`);
  } else {
    if (mode !== 'edit') resetSim();
    runtime.frames = [];
    runtime.recFrames = true;
    $('btnFrameRec').classList.add('hot');
    setBtnText('btnFrameRec', '停止录制');
    const recStart = performance.now();
    clearInterval(_recTimer);
    _recTimer = setInterval(() => {   // UI-566：录制中有秒数反馈
      if (!runtime.recFrames) { clearInterval(_recTimer); return; }
      setBtnText('btnFrameRec', `停止 ${((performance.now() - recStart) / 1000).toFixed(0)}s`);
    }, 1000);
    play();
    toast('录制中（最长约 30s）');
  }
}

function startReplay() {
  if (replaying) return;
  if (runtime.recFrames) { toast('正在录制——先点「停止录制」再回放', 'warn'); return; }   // UI-607：录制中回放会互踩
  if (runtime.frames.length < 2) { toast('请先录制'); return; }
  replaying = true;
  replayIdx = 0;
  scrubbing = false;
  _replayAcc = 0;
  mode = 'run';
  paused = false;
  perfMon.reset();
  viewport.setGizmoEnabled(false);
  $('btnReplay').classList.add('hot');
  const bar = $('replayBar');
  bar.max = Math.max(1, runtime.frames.length - 1);
  bar.value = 0;
  bar.style.display = 'block';
  const rf = $('roFrame');
  if (rf) rf.style.display = '';   // UI-567：逐帧检查要有帧号读数
  updateReplayFrameReadout();
  updateSimbarStatic();
  toast('回放中（拖动时间轴可逐帧检查，结束后自动恢复编辑态）');
}

// UI-567：帧号读数（拖动/自动推进共用）
function updateReplayFrameReadout() {
  const rf = $('roFrame');
  if (rf) setTxt(rf, `帧 ${replayIdx + 1}/${runtime.frames.length}`);
}

function stopReplay() {
  replaying = false;
  scrubbing = false;
  $('replayBar').style.display = 'none';
  const rf = $('roFrame');
  if (rf) rf.style.display = 'none';
  mode = 'edit';
  paused = false;
  syncGizmoVisibility();
  $('btnReplay').classList.remove('hot');
  $('btnReplay').disabled = false;
  rebuildAll();
  updateSimbarStatic();
}

// ============ 声音（层 1，PL-1..8） ============
const sound = new SoundEngine();
// autoplay 合规：AudioContext 只在可信手势里创建/resume——评估脚本触发的 play() 保持静默
window.addEventListener('pointerdown', () => sound.unlock());
window.addEventListener('keydown', () => sound.unlock());
function setSound(on) {
  sound.setMuted(!on);
  const btn = $('btnSound');
  btn.classList.toggle('hot', sound.muted === false);
  setBtnText('btnSound', sound.muted ? '静音' : '音效');
  btn.title = sound.muted ? '声音已关——点击开启碰撞/状态音效' : '声音开启中——点击静音（状态会记住）';
}
// 碰撞 juice（层 3，PL-20..22）：粒子池 + 震屏 + 升级碰撞环；场景就绪后在 init 里构造
let juice = null;
function setShake(on) {
  if (juice) juice.setShake(on);
  const btn = $('btnShake');
  if (btn) {
    btn.classList.toggle('hot', juice ? juice.shakeOn === true : false);
    btn.title = juice && juice.shakeOn ? '震屏开启中——点击关闭（重击才抖）' : '震屏已关——点击开启碰撞镜头微震';   // UI-572 对齐 btnSound 动态开关文案
  }
}

// ============ 运行中交互（层 2，PL-10..14） ============
// 抓取：容器捕获级 pointerdown 先于 OrbitControls（canvas 子元素监听）——命中动态体即
// stopPropagation 独占手势；拖拽目标 = 指针射线与「过抓取点、法向=视线」平面的交点。
// 甩出：最近 ~80ms 指针轨迹速度 0.7 + 体当前速度 0.3 混合（按住不动松手=直掉对照组）。
let grab = null;          // {id, planeNormal, planePt}；runtime._grab 持物理态
let _ptrTrail = [];       // [{t, x,y,z}] 80ms 指针世界轨迹环
let lastThrow = null;     // 最近一次松手诊断 {vPtr, vBody, vFinal}（p33 断言/调参用）
const THROW_BLEND = 0.7;
const THROW_VMAX = 14;
function releaseGrabAt() {
  if (!grab) return;
  const g = grab;
  grab = null;
  viewport.container.style.cursor = '';
  document.getElementById('modeChip').classList.remove('grab');
  // 80ms 指针轨迹速度（采样跨度 ≥25ms 才有效；几乎没动=零操作继承，按住不动松手=直掉）
  const now = performance.now() / 1000;
  while (_ptrTrail.length && now - _ptrTrail[0].t > 0.08) _ptrTrail.shift();
  const tel = runtime.telemetry(g.id);
  const vb = tel ? tel.vel : [0, 0, 0];
  let vPtr = null;
  let vThrow = null;
  if (_ptrTrail.length >= 2) {
    const a = _ptrTrail[0], b = _ptrTrail[_ptrTrail.length - 1];
    const dt = b.t - a.t;
    if (dt >= 0.025) {
      const cand = [(b.x - a.x) / dt, (b.y - a.y) / dt, (b.z - a.z) / dt];
      const sp = Math.hypot(cand[0], cand[1], cand[2]);
      if (sp > THROW_VMAX) { const k = THROW_VMAX / sp; vPtr = [cand[0] * k, cand[1] * k, cand[2] * k]; }
      else if (sp >= 0.3) vPtr = cand;
      if (vPtr) vThrow = [0, 1, 2].map((i) => vPtr[i] * THROW_BLEND + vb[i] * (1 - THROW_BLEND));
    }
  }
  _ptrTrail = [];
  lastThrow = { vPtr, vBody: vb, vFinal: vThrow || vb, t: now };
  runtime.releaseGrab(vThrow);
  // 抓取高亮清掉，恢复选中高亮
  viewport.setHighlights(selectedIds.length ? selectedIds : []);
}
function onRunPointerDown(ev) {
  if (mode !== 'run' || paused || ev.button !== 0) return;
  const hit = viewport.pickDynamic(ev.clientX, ev.clientY);
  if (!hit) return;                                  // 空处拖拽=转视角（不拦截）
  const b = runtime.binds.get(hit.id);
  if (!b || !b.body || b.entity.physics.body !== 'dynamic') return;
  if (!runtime.grabBody(hit.id)) return;
  ev.stopPropagation();                              // 独占：本轮拖拽不转相机不触发选择
  ev.preventDefault();
  viewport.controls.enabled = false;
  const n = new THREE.Vector3();
  viewport.camera.getWorldDirection(n);
  const pt = new THREE.Vector3(hit.point[0], hit.point[1], hit.point[2]);
  grab = { id: hit.id, normal: n, planePt: pt };
  _ptrTrail = [];
  viewport.container.style.cursor = 'grabbing';
  document.getElementById('modeChip').classList.add('grab');
  // 沉浸课堂/演示态是给观众看的运行画面，不是编辑器：抓取本身已有手型/物体运动反馈，
  // 不再叠加编辑选择框和 TransformControls。物理抓取、速度伺服与松手投掷完全不变。
  if (!document.body.classList.contains('cinema-mode')) viewport.setHighlights([hit.id]);
  else viewport.setHighlights([]);
  const move = (e2) => {
    if (!grab) return;
    const p = viewport.rayOnPlane(e2.clientX, e2.clientY, grab.normal, grab.planePt);
    if (!p) return;
    runtime.moveGrabTarget(p);
    _ptrTrail.push({ t: performance.now() / 1000, x: p[0], y: p[1], z: p[2] });
    viewport.markDirty();
  };
  const up = (e2) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    viewport.controls.enabled = true;
    releaseGrabAt();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
function bindRunGrab() {
  viewport.container.addEventListener('pointerdown', onRunPointerDown, true);   // 捕获级：先于 canvas 上的 OrbitControls
}

// ============ 叠加层条目池（PL-53/54 零分配） ============
// tick 每帧为各叠加层构建 items——原先每帧 new 数组/对象/Vector3 是 GC 稳定来源，
// 表现为秒级周期性帧尖峰。池条目跨帧复用，帧首 reset、帧尾 trim。
function mkPool(shape) {
  const arr = [];
  let n = 0;
  return {
    list: arr,
    reset() { n = 0; },
    next() { if (n >= arr.length) arr.push(shape()); return arr[n++]; },
    retract() { n--; },                 // next 后发现无效（如遥测缺失）退回槽位
    trim() { arr.length = n; },
  };
}
const POOL_TEL = mkPool(() => ({ pos: [0, 0, 0], vel: [0, 0, 0], angvel: [0, 0, 0], speed: 0, mass: 0, momentum: 0, keTrans: 0, height: 0 }));
const POOL_NORM = mkPool(() => ({ pos: [0, 0, 0], dir: [0, 0, 0] }));
const POOL_FORCE = mkPool(() => ({ pos: null, contact: null, gravity: [0, 0, 0], accel: null, normal: [0, 0, 0], friction: [0, 0, 0], onTop: false }));
const POOL_TENS = mkPool(() => ({ aPos: [0, 0, 0], bPos: [0, 0, 0], tA: 0, tB: 0 }));
const POOL_SPRING = mkPool(() => ({ aPos: [0, 0, 0], bPos: [0, 0, 0], fA: [0, 0, 0], k: 0, len: 0, stretch: 0, F: 0, aName: '', bName: '' }));
const POOL_JOINT = mkPool(() => ({ from: [0, 0, 0], to: [0, 0, 0], ok: true }));
const _ZERO3 = [0, 0, 0];
const _nvN = new THREE.Vector3(), _nvP = new THREE.Vector3();   // 斜坡法线 scratch

// ============ 帧预算仪表（PL-50） + 自适应画质档（PL-56/58） ============
const perfMon = new PerfMon(2400);   // 240Hz 屏 × 10s 全覆盖（30s 采样窗的最近 10s 样本）
let _fps = 60;                  // rAF 实测帧率 EMA
let _perfHudT = 0;
let perfHudOn = false;          // 默认关闭避免教学页面噪点；可随时在更多工具中开启
let qTier = 2;                  // 自适应档（0/1/2），只动分辨率与阴影
let _tierT = 0, _tierUpStreak = 0;
let _bootFrames = 0;            // 启动预热帧计数（前 120 渲染帧不进预算样本）
function setPerfHud(on) {
  perfHudOn = !!on;
  try { localStorage.setItem('mech.perfhud', perfHudOn ? '1' : '0'); } catch (e) { /* 隐私模式忽略 */ }
  const el = $('perfHud');
  if (el) el.style.display = perfHudOn ? 'block' : 'none';
  const btn = $('btnPerf');
  if (btn) btn.classList.toggle('hot', perfHudOn);
}
// 每帧收口：渲染帧提交分段样本；HUD 0.25s 节流拼串（脏检查后才写 DOM）；1s 窗口评估降/升档
function tickPerfHud(rawDt, rendered, phys, ov, rnd, dom) {
  if (rendered) {
    if (_bootFrames < 60) { _bootFrames++; }   // 预热豁免：内核编译/首帧资源不进预算窗（60 帧=60fps 机 1s；弱机 6s 起即见数据）
    else perfMon.commit({ frame: phys + ov + rnd + dom, physics: phys, overlay: ov, render: rnd, dom, calls: viewport.drawCalls, tris: viewport.triangles });
  }
  _perfHudT += rawDt;
  if (_perfHudT < 0.25) return;
  _perfHudT = 0;
  _tierT += 0.25;
  if (_tierT >= 1) {
    _tierT = 0;
    if (mode === 'run' && !paused && perfMon.n > 120) {
      const s = perfMon.summary(240);
      if (s && qTier > 0 && s.frame.p95 > 5) {           // 欠载：降档（先降阴影后降分辨率，setQualityTier 内部实现）
        qTier--; viewport.setQualityTier(qTier); _tierUpStreak = 0;
      } else if (s && qTier < 2 && s.frame.p95 < 2.2 && s.spike8 === 0) {
        if (++_tierUpStreak >= 4) { qTier++; viewport.setQualityTier(qTier); _tierUpStreak = 0; }   // 余量充足 4s 后升档
      } else {
        _tierUpStreak = 0;
      }
    } else if (mode === 'edit' && qTier !== 2) {
      qTier = 2; viewport.setQualityTier(2);             // 编辑态永远满画质
    }
  }
  if (!perfHudOn) return;
  const s = perfMon.summary(600);
  let html;
  if (!s) {
    html = '<div class="ph-sec">PERF</div><div class="ph-row"><span class="k">状态</span><span class="v">待运行采样…</span></div>';
  } else {
    const row = (k, v, cls) => `<div class="ph-row"><span class="k">${k}</span><span class="v${cls || ''}">${v}</span></div>`;
    const spike = s.spike8 ? `<span class="warn">&gt;8ms×${s.spike8}</span>` : '';
    html = `<div class="ph-hd"><b>${Math.round(_fps)}</b><span class="u">FPS</span>${spike}</div>`
      + '<div class="ph-sec">帧预算</div>'
      + row('p50', `<b>${s.frame.p50.toFixed(2)}</b><span class="u2">ms</span>`)
      + row('p95', `<b>${s.frame.p95.toFixed(2)}</b><span class="u2">ms</span>`, s.frame.p95 > 5 ? ' bad' : '')
      + row('1%低', s.frame.low1.toFixed(2) + '<span class="u2">ms</span>')
      + row('峰值', s.frame.max.toFixed(2) + '<span class="u2">ms</span>', s.frame.max > 8 ? ' bad' : '')
      + '<div class="ph-sec">分段 p95</div>'
      + row('物理', s.physics.p95.toFixed(2) + '<span class="u2">ms</span>')
      + row('叠加', s.overlay.p95.toFixed(2) + '<span class="u2">ms</span>')
      + row('渲染', s.render.p95.toFixed(2) + '<span class="u2">ms</span>')
      + row('DOM', s.dom.p95.toFixed(2) + '<span class="u2">ms</span>')
      + (juice ? '<div class="ph-sec">FX</div>'
        + row('瞬时', `粒子 <b>${juice.state().alive}</b> · 环 ${juice.state().rings} · 震 ${juice.state().trauma}`) : '')
      + '<div class="ph-sec">画面</div>'
      + row('Draw', String(s.calls))
      + row('三角', (s.tris / 1000).toFixed(0) + 'k')
      + row('画质档', 'Q' + qTier);
  }
  const el = $('perfHud');
  if (el && el.__t !== html) { el.__t = html; el.innerHTML = html; }
}

// ============ 主循环 ============
let _lastFrameT = performance.now();   // 手动 delta（THREE.Clock r186 起弃用告警，语义等价）
let _tickFallbackTimer = 0;
function _scheduleNextTick(workMs = 0) {
  if (typeof window !== "undefined" && window.__manualTick) return;
  const isWd = typeof navigator !== "undefined" && navigator.webdriver;
  if (isWd || workMs > 12) {
    clearTimeout(_tickFallbackTimer);
    _tickFallbackTimer = setTimeout(tick, 16);
  } else {
    requestAnimationFrame(tick);
  }
}
if (typeof window !== "undefined") {
  window.__enableManualTick = () => {
    window.__manualTick = true;
    clearTimeout(_tickFallbackTimer);
    window.__vNow = performance.now();
    window.performance.now = () => window.__vNow;
  };
  window.__stepFrame = (dtMs = 33.333, steps = 1) => {
    for (let i = 0; i < steps; i++) {
      window.__vNow += dtMs;
      if (viewport) viewport.markDirty();
      tick();
    }
  };
}
function tick() {
  const _now = performance.now();
  const rawDtRaw = (_now - _lastFrameT) / 1000;
  const rawDt = Math.min(rawDtRaw, 0.05);   // sim 步进钳 50ms：maxStepsPerFrame 饱和点不漂（慢放比率标定口径）
  _lastFrameT = _now;
  if (!appReady) return;
  if (rawDt > 0) _fps += (Math.min(1 / rawDt, 240) - _fps) * 0.06;
  const _t0 = performance.now();
  if (replaying) {
    if (!scrubbing) {
      // 墙钟配速用宽钳 100ms：SwiftShader/弱GPU 低至 10fps 仍守 60 帧/s 回放（FEEL-99）；
      // 只影响回放推进（帧数据应用无饱和问题），sim 步进仍走上面 50ms 钳
      _replayAcc += Math.min(rawDtRaw, 0.1) * 60;
      const adv = Math.floor(_replayAcc);
      _replayAcc -= adv;
      if (adv > 0) replayIdx += adv;
    }
    if (replayIdx >= runtime.frames.length) { stopReplay(); }
    else {
      runtime.applyFrame(replayIdx);
      syncAtwoodRopes();
      $('replayBar').value = replayIdx;
      updateReplayFrameReadout();   // UI-567
    }
    viewport.markDirty();
  } else if(stagedCanvas?.doc===doc && mode==='run') {
    if(!paused&&!stagedCanvas.done){stagedCanvas.t+=rawDt*stagedSpeed;stagedPaint(stagedCanvas);}
  } else if (mode === 'run' && !paused && !_probing) {
    // 自查需要分块让 UI 画面更新，但固定步只由 motionProbe 顺序推进。
    // FX-581/531：子弹时间缓动 + 伪景深（雾近距收紧 + vignette 随缓动进出）
    {
      // R6-033：_bptUntil 只由 maybeBulletTime(autoBPT 自查) 与 teachSlowmo 两处合法置位，
      // 此处不再叠 autoBPT 门（否则教学慢放开了窗口缓动也进不去）；mode/paused 守卫保留
      const bptTarget = (mode === 'run' && !paused && performance.now() < _bptUntil) ? 1 : 0;
      _bptEase += (bptTarget - _bptEase) * Math.min(1, rawDtRaw * 6);   // 时间驱动（帧率无关）：~0.5s 收敛，弱机低 fps 也来得及停稳 0.25x
      if (bptTarget === 0 && _bptEase < 0.01) _bptEase = 0;
      else if (bptTarget === 1 && _bptEase > 0.99) _bptEase = 1;
      viewport.setBptDepth(_bptEase);
      const vg = document.getElementById('vignette');
      if (vg) {
        const o = Math.round(_bptEase * 300) / 1000;
        if (vg.__o !== o) { vg.__o = o; vg.style.opacity = o; }
      }
    }
    const tsEff = effectiveTimeScale();
    const watchFlight = !_probing && agentPlanApplied && agentPlan?.motion === 'projectileToSlope'
      && !teachInvalid && !slopeLanded && teachArmed.some(t => t.moment === 'end' && !t.fired);
    const surface = watchFlight && doc.entities.find(e => e.params?.landingSurface);
    const subject = surface && doc.entities.find(e => e.params?.slopeFlight);
    const body = subject && runtime.binds.get(subject.id)?.body;
    const recoilEnd=recoilCurve.active&&runtime.simT<RECOIL_CURVE_END-1e-8&&RECOIL_CURVE_END;
    const comparisonEnd=!_probing&&!replaying&&comparisonPausedAt.get(runtime)!==runtime.epoch&&
      (classOrbitPeriod()??elevatorScaleRows()[0]?.scale.elevatorDrive.duration??(cartRecoilLive()||classLeverStation()?RECOIL_CURVE_END:null));
    let recoilNewSample=false;
    runtime.advance(rawDt * tsEff, maxStepsPerFrame(tsEff), (recoilEnd||comparisonEnd)?()=>{
      if(recoilEnd&&captureRecoilCurve())recoilNewSample=true;
      if(!comparisonEnd || runtime.simT+1e-8<comparisonEnd)return false;
      comparisonPausedAt.set(runtime,runtime.epoch);
      pauseToggle('physics-end');
      return true;
    }:body ? () => {
      const p = body.translation();
      const sample = slopeGap(surface, subject, [p.x, p.y, p.z]);
      slopePeak = Math.max(slopePeak, sample.gap);
      slopeLanded = slopeContact(sample, agentPlan.derived.maxNormalDistance, slopePeak);
      return slopeLanded && (projectorOn || aiCamDirectOn);
    } : null);
    if (recoilNewSample) refreshRecoilCurve();
    if (!_probing) {
      if (strobeOn && (_strobeLastT < 0 || runtime.simT - _strobeLastT >= 0.25)) {
        _strobeLastT = runtime.simT;
        for (const e of doc.entities) {
          if (e.physics.body !== 'dynamic' || e.visible === false) continue;
          const b = runtime.binds.get(e.id);
          if (b && b.mesh) viewport.addStrobeGhost(b.mesh, _strobeSeq);
        }
        _strobeSeq++;
      }
      if (_varTrackLastT < 0 || runtime.simT - _varTrackLastT >= 0.06) {
        const hadPrev = _varTrackLastT >= 0;
        _varTrackLastT = runtime.simT;
        envTrackOnline();   // O-002：在线运动包络滑窗录入（坠出世界的点不录）
        pollResumeDirBtn(_now);   // O-002/A-07：接管态低频同步「恢复导演」入口
        let maxSpNow = _runPeak.maxV;
        for (const e of doc.entities) {
          if (e.physics.body !== 'dynamic' || e.visible === false) continue;
          const b = runtime.binds.get(e.id);
          if (!b || !b.mesh) continue;
          let arr = _varTrack.get(e.id);
          if (!arr) { arr = []; _varTrack.set(e.id, arr); }
          if (arr.length < 320) {
            const p = b.mesh.position;
            arr.push([p.x, p.y, p.z]);
          }
          if (b.body) {
            const lv = b.body.linvel();
            const sp = Math.hypot(lv.x, lv.y, lv.z);
            if (sp > maxSpNow) maxSpNow = sp;
          }
        }
        _runPeak.maxV = maxSpNow;
        _runPeak.t = runtime.simT;
        const keNow = runtime.energyTotals().ke;
        if (keNow > _runPeak.maxKe) _runPeak.maxKe = keNow;
        if (baselineRun && hadPrev && (runtime.simT * 4 | 0) !== (((runtime.simT - 0.06) * 4) | 0)) {
          renderVariantCompare();
        }
      }
      if (poeState && poeState.pickedId && !poeState.revealed && runtime.simT >= 1.4) revealPoeAnswer();
    }
    viewport.markDirty();
    // 子弹时间窗口收尾：恢复徽标
    if (_bptUntil && performance.now() >= _bptUntil) { _bptUntil = 0; updateSimbarStatic(); }
  }
  const _tPhys = performance.now();
  updateRutherfordAnnotation();
  viewport.tickZoom();            // PL-42 平滑缩放收敛（在 controls.update 前，阻尼不冲突）
  if (!viewport.updateFly()) viewport.controls.update();   // 漫游态接管相机；阻尼收敛期持续触发 change→脏
  viewport.tickFocus();
  viewport.tickPose();
  if (mode === 'run' && !paused && !_probing && camFollowId) {
    const fb = runtime.binds.get(camFollowId);
    if (fb && fb.mesh) {
      const isOsc = !(agentPlan && agentPlan.complexChain) && (doc && doc.entities || []).some((e) =>
        e.type === 'spring' || e.type === 'rope' || e.type === 'pulley' || e.type === 'bowl'
        || (Array.isArray(e.joints) && e.joints.length > 0));
      let fp = fb.mesh.position;
      // 对耦合弹簧振子体系跟拍质心，消除单球来回折返引发的视角摇摆
      if (isOsc && (doc && doc.entities || []).some((e) => e.type === 'spring')) {
        const dynBinds = (doc.entities || [])
          .filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false)
          .map((e) => runtime.binds.get(e.id))
          .filter((b) => b && b.mesh);
        if (dynBinds.length >= 2) {
          let sx = 0, sy = 0, sz = 0, sm = 0;
          for (const b of dynBinds) {
            const m = Math.max(0.1, Number(b.entity?.physics?.mass) || 1);
            sx += b.mesh.position.x * m;
            sy += b.mesh.position.y * m;
            sz += b.mesh.position.z * m;
            sm += m;
          }
          fp = { x: sx / sm, y: sy / sm, z: sz / sm };
        }
      }
      const fv = (!isOsc && fb.body) ? fb.body.linvel() : null;
      viewport.followStep([fp.x, fp.y, fp.z], isOsc ? 0.045 : 0.065, fv ? [fv.x, fv.y, fv.z] : null);
    }
  }
  if (!_probing) tickDirectorSafety();
  if (!_probing) {
    tickDirectorBridge();
    if (poeState && poeState.pickedId && !poeState.revealed && mode === 'run' && runtime.simT >= 1.4) markPoeAutoReveal();
  }
  if (viewport._focusAnim || viewport._poseAnim || viewport._breathe || (mode === 'run' && !paused && camFollowId) || (juice && juice.needsFrame()) || ($('teachCard') && $('teachCard').classList.contains('on'))) viewport.markDirty();
  // 叠加层的状态字必须每帧同步（不能落进脏区：静止帧跳过会让 wantContactNormals 停摆）
  // D3 修：leaveSurface 教学检测的接触态读 contactNormals——教学装载了该时机时自动收集
  // （否则只有受力分解模式开着才收集，真实链路永远是死的：R7 完成矩阵「UI 链路未走查」底下的真 bug）
  runtime.wantContactNormals = viewport.decompose
    || (mode === 'run' && teachArmed.length > 0)   // O-002：持续受支撑静止判据离不开真实接触态
    || (mode === 'run' && teachArmed.some((t) => t.moment === 'leaveSurface' && !t.fired));
  // 电磁仪表在渲染脏判定前刷新：E(t) 几何改变本身也是视觉变化；cyclotron 只读采样
  // 由 runtime 固定步记录，workbench 不重放、不补造中间点。
  if (runtime) {
    const emRows = runtime.emInstrumentationPoints();
    if (emRows.length !== cyclotronInstrRowCount) updateCyclotronInstrumentation();
    if (emVizDirty) refreshElectricFieldVisualization();
    else if ((fieldLinesOn || equipotentialOn) && mode === 'run' && !paused) {
      const ea = analyzeElectricFieldInstrumentation(doc);
      if (ea.timeVaryingCount && runtime.simT - emVizLastRefreshT >= 0.16) refreshElectricFieldVisualization();
    }
  }
  // 静止帧跳渲染仅限有焦点的真实窗口：headless/后台页无帧提交会被合成器降频，
  // 连 requestAnimationFrame 都被饿死（实测 p8/w1 物理推进掉到 ~1fps）
  const shouldRender = viewport.consumeDirty();
  if (document.hasFocus() && !shouldRender) {
    // 静止编辑帧：无任何视觉变更，跳过叠加层与 GPU 渲染（PER-1；读数节流照常）
    roTimer += rawDt;
    if (roTimer > 0.15) {
      roTimer = 0;
      updateReadouts();
      updateConsbar();
      if (curvesOn && mode === 'run' && !paused) sampleCurves();
      updateScaleReadout();
    }
    tickPerfHud(rawDt, false, 0, 0, 0, 0);
    _scheduleNextTick(performance.now() - _t0);
    return;
  }
  if (vectorsOn) {
    // 编辑态显示初速度，运行/暂停显示当前速度（遥测即当前世界态）；
    // per-entity「显示速度向量」关闭的体不画（检查器观察组）
    POOL_TEL.reset();
    for (const e of doc.entities) {
      if (e.physics.body !== 'dynamic' || e.visible === false) continue;
      if (e.params && e.params.showVel === false) continue;
      const t = POOL_TEL.next();
      if (!runtime.telemetryInto(e.id, t)) POOL_TEL.retract();
    }
    POOL_TEL.trim();
    viewport.updateVelocityArrows(POOL_TEL.list);
    // 螺旋线专用速度分解箭头：只读取 Boris particle 当前 pos/vel 与文档 B 轴，
    // v∥/v⊥ 是状态投影的教学可视化，不回写位置、相位或速度。
    const _helAssess = assessHelicalLayout(doc, { enabledOnly: true });
    const helLayout = _helAssess.issues.length ? null : _helAssess.layout;
    if (helLayout) {
      const hb = runtime.binds.get(helLayout.particle.id);
      const pp = hb && hb.particle;
      if (pp && pp.state !== 'hit') {
        const v = pp.vel;
        const bHat = helLayout.bHat;
        const vp = v[0] * bHat[0] + v[1] * bHat[1] + v[2] * bHat[2];
        viewport.updateHelicalDecomposition({
          pos: pp.pos,
          parallel: [bHat[0] * vp, bHat[1] * vp, bHat[2] * vp],
          perpendicular: [v[0] - bHat[0] * vp, v[1] - bHat[1] * vp, v[2] - bHat[2] * vp],
        });
      } else viewport.updateHelicalDecomposition(null);
    } else viewport.updateHelicalDecomposition(null);
  } else {
    viewport.updateHelicalDecomposition(null);
  }
  // E×B 引导中心测量叠加层独立于速度箭头开关：彩色轨迹显示回旋扰动，
  // 白色虚线/箭头显示由位置序列回归得到的平均漂移路径（只读测量，不写动力学）。
  viewport.updateExbDriftViz(trailsOn ? buildExbDriftVizItems() : null);
  // 斜坡法线可视化（Goal 六「是否显示法线」per-entity）：坡面中心沿法向青色箭头
  {
    POOL_NORM.reset();
    for (const e of doc.entities) {
      if (e.type !== 'ramp' || e.visible === false) continue;
      if (!(e.params && e.params.showNormals)) continue;
      const b = runtime.binds.get(e.id);
      if (!b || !b.mesh) continue;
      const H = e.params.height, L = e.params.length;
      _nvN.set(H, L, 0).normalize().applyQuaternion(b.mesh.quaternion);
      _nvP.set(0, H / 2, 0);
      b.mesh.localToWorld(_nvP);
      const it = POOL_NORM.next();
      it.pos[0] = _nvP.x; it.pos[1] = _nvP.y; it.pos[2] = _nvP.z;
      it.dir[0] = _nvN.x; it.dir[1] = _nvN.y; it.dir[2] = _nvN.z;
    }
    POOL_NORM.trim();
    viewport.updateNormalViz(POOL_NORM.list);
  }
  if (forcesOn || viewport.forceFlashing()) {   // A2b：聚光窗内即使叠加层没开也算力箭头数据
    // 通用接触法向：Rapier 接触对收集（任意面：地面/斜坡/墙面/曲轨），运行过才有；
    // 绳/弹簧类无接触对 → 不分解、显示接触合力（张力语义），不再依赖斜面几何特判
    // （wantContactNormals 已前移到主循环脏门槛之前，每帧同步）
    POOL_TEL.reset();
    POOL_FORCE.reset();
    const gy = doc.gravity ?? -9.81;                       // 画世界坐标中的重力方向，不是模长
    const gMag = Math.abs(gy);       // 绳张力/阈值用同一帧重力大小（不借 HUD 的局部变量）
    const slopeBox = viewport.decompose ? simpleSlopeBox(doc.entities) : null;
    for (const e of doc.entities) {
      if (e.physics.body !== 'dynamic' || e.visible === false) continue;
      const t = POOL_TEL.next();
      if (!runtime.telemetryInto(e.id, t)) { POOL_TEL.retract(); continue; }
      const it = POOL_FORCE.next();
      it.pos = t.pos;
      it.onTop = slopeBox?.box === e;
      it.contact = slopeContactEstimate(slopeBox,e.id) || null;
      it.gravity[0] = 0;
      it.gravity[1] = gy * (e.physics.gravityScale ?? 1) * t.mass;
      it.gravity[2] = 0;
      it.accel = runtime.accels.get(e.id) || _ZERO3;
      const nrm = runtime.contactNormals.get(e.id);
      it.normal.fill(0);
      it.friction.fill(0); // 池复用；离坡/换场后绝不保留上一步的支持力与摩擦
      if (viewport.decompose && it.contact && nrm) {
        const dot = it.contact[0] * nrm[0] + it.contact[1] * nrm[1] + it.contact[2] * nrm[2];
        it.normal[0] = dot * nrm[0]; it.normal[1] = dot * nrm[1]; it.normal[2] = dot * nrm[2];   // 支持力 = (F·n̂)n̂
        it.friction[0] = it.contact[0] - it.normal[0];
        it.friction[1] = it.contact[1] - it.normal[1];
        it.friction[2] = it.contact[2] - it.normal[2];   // 摩擦类 = F − N
        it.contact = null;                               // 分解模式不显示合力
      }
    }
    POOL_TEL.trim();
    POOL_FORCE.trim();
    viewport.updateForceArrows(POOL_FORCE.list);
    // 绳张力箭头：T = m·|a − g_vec|（轻绳端点物体受力 = 重力 + 张力，加速度差分反推）
    if (viewport.tensionsOn) {
      POOL_TENS.reset();
      for (const e of doc.entities) {
        if (e.type !== 'rope' || !Array.isArray(e.attach) || e.attach.length !== 2) continue;
        const ba = runtime.binds.get(e.attach[0]), bb = runtime.binds.get(e.attach[1]);
        if (!ba || !bb || !ba.mesh || !bb.mesh) continue;
        const t = POOL_TEL.next();
        if (!runtime.telemetryInto(e.attach[0], t)) { POOL_TEL.retract(); continue; }
        const acc = runtime.accels.get(e.attach[0]);
        const T = acc ? t.mass * Math.hypot(acc[0], acc[1] + gMag, acc[2]) : 0;
        // FX-541：绳绷紧音——张力首超 0.8mg 发短「绷」(每绳 0.4s 冷却,松弛绳落体张紧可闻)
        if (sound && t.mass > 0 && T > 0.8 * t.mass * gMag) {
          const now = performance.now();
          const last = _ropeTautT.get(e.id) || 0;
          if (now - last > 400) { _ropeTautT.set(e.id, now); sound.tautTone(T / (t.mass * gMag) - 0.8); }
        } else if (T < 0.3 * t.mass * gMag) _ropeTautT.set(e.id, 0);   // 松弛回落才允许下次触发
        const it = POOL_TENS.next();
        const pa = ba.mesh.position, pb = bb.mesh.position;
        it.aPos[0] = pa.x; it.aPos[1] = pa.y; it.aPos[2] = pa.z;
        it.bPos[0] = pb.x; it.bPos[1] = pb.y; it.bPos[2] = pb.z;
        it.tA = T; it.tB = T;
      }
      POOL_TEL.trim();
      POOL_TENS.trim();
      viewport.updateTensionArrows(POOL_TENS.list);
    }
    // 弹簧胡克力箭头（第九章「弹力」独立分列）：F = k·|Δx| 沿轴，拉=指向对方、压=推离；
    // 阻尼力不画（弹力语义=胡克项）；数据同时供 springForceState 数值对照
    if (viewport.springsOn) {
      POOL_SPRING.reset();
      for (const e of doc.entities) {
        if (e.type !== 'spring' || !Array.isArray(e.attach) || e.attach.length !== 2) continue;
        const ba = runtime.binds.get(e.attach[0]), bb = runtime.binds.get(e.attach[1]);
        if (!ba || !bb || !ba.mesh || !bb.mesh) continue;
        const pa = ba.mesh.position, pb = bb.mesh.position;
        const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
        const len = Math.hypot(dx, dy, dz) || 1e-9;
        const rest = e.params.restLength ?? 0.8;
        const k = e.params.stiffness ?? 20;
        // RP-FIX：stretch 按表面长度口径（与关节静长/线圈渲染一致）
        const pad = runtime.springSurfacePad(e);
        const stretch = len - pad - rest;
        const contact=runtime.binds.get(e.id)?.recoilSpring;
        if(e.params.recoilContact&&(!contact||stretch>=0||contact.releasedAt!=null))continue;
        const F = k * stretch;
        const ux = dx / len, uy = dy / len, uz = dz / len;
        const it = POOL_SPRING.next();
        it.aPos[0] = pa.x; it.aPos[1] = pa.y; it.aPos[2] = pa.z;
        it.bPos[0] = pb.x; it.bPos[1] = pb.y; it.bPos[2] = pb.z;
        it.fA[0] = F * ux; it.fA[1] = F * uy; it.fA[2] = F * uz;
        it.k = k; it.len = len - pad; it.stretch = stretch; it.F = F;
        it.aName = ba.entity.name; it.bName = bb.entity.name;
      }
      POOL_SPRING.trim();
      viewport.updateSpringArrows(POOL_SPRING.list);
      springForceItems = POOL_SPRING.list;
    }
  }
  // 约束关系可视化：选中实体的 joints 连线（编辑/运行态均显示；多选也画）
  {
    POOL_JOINT.reset();
    for (const id of selectedIds.length ? selectedIds : (selectedId ? [selectedId] : [])) {
      const e = getEntity(doc, id);
      const b = runtime.binds.get(id);
      if (!e || !b || !b.mesh) continue;
      for (const j of (e.joints || [])) {
        const tb = runtime.binds.get(j.target);
        const it = POOL_JOINT.next();
        const p = b.mesh.position;
        it.from[0] = p.x; it.from[1] = p.y; it.from[2] = p.z;
        if (tb && tb.mesh) { it.to[0] = tb.mesh.position.x; it.to[1] = tb.mesh.position.y; it.to[2] = tb.mesh.position.z; }
        else { it.to[0] = p.x; it.to[1] = p.y; it.to[2] = p.z; }
        it.ok = !!tb;
      }
    }
    POOL_JOINT.trim();
    viewport.updateJointViz(POOL_JOINT.list);
  }
  if (rotVecOn || (curvesOn && curveMode === 'rotation')) computeRotationVisualState();
  if (rotVecOn) viewport.updateRotationViz(rotationVisualItems);
  const throwLesson=throwPairScene();
  if(throwLesson&&!_probing&&!replaying&&mode==='run'&&!paused&&throwPairPausedAt.get(runtime)!==runtime.epoch&&throwPairRows(throwLesson).every(x=>x.hit)){
    throwPairPausedAt.set(runtime,runtime.epoch);
    pauseToggle('physics-end');
  }
  if (vectorsOn || forcesOn || viewport.forceFlashing() || rotVecOn || dropPairHudWasActive || dropPairBalls().length===2 || throwLesson || throwHudWasActive || agentPlan?.physicalPendulumPair || rodPairHudWasActive || agentPlan?.amplitudePendulum || ampPairHudWasActive || buoyantCubeHudWasActive || (doc.entities.length===4&&doc.entities.some(e=>e.params?.buoyantCube)) || pairChargeArrow?.visible || hasPointChargePair() || recoilHudWasActive || classLeverHudWasActive || classOrbitHudWasActive || runtime.orbitComparison || (doc.entities.length===4&&doc.entities.some(e=>e.params?.classLever)) || doc.entities.some(e=>e.params?.recoilContact===true) || elevatorHudWasActive || runtime.elevatorScales?.length || rollingPairHudWasActive || rollingPairModels().length===2 || (doc.entities.length===4&&doc.entities.some(e=>e.params?.pairedRod))) updateVectorHud();
  else clearVectorHud();
  if (trailsOn) viewport.updateTrails(runtime.trails);
  // FX-524：等时节拍点——主测量体每 0.5s 模拟时落一枚点(疏=快密=慢)
  if (trailsOn) {
    const mb = runtime.binds.get(_measuredMainId());
    if (mb && mb.body) {
      const p = mb.body.translation();
      _beatAcc.t += rawDt;
      if (_beatAcc.t >= 0.5) {
        _beatAcc.t = 0;
        _beatDots.push([p.x, p.y, p.z]);
        if (_beatDots.length > 64) _beatDots.shift();
      }
    }
    viewport.updateBeatDots(_beatDots);
  } else { _beatAcc.t = 0; viewport.updateBeatDots(null); }
  // 声音（层 1）+ 碰撞 juice（层 3）：撞击冲量 → 三音色合成 + 粒子/震屏/升级环。
  // 听点 = 相机 target（pan 按横偏、衰减按距离）；强度与音色两路共用一次冲量换算。
  {
    const nS = runtime.impactSounds.length;
    if (nS) {
      const target = viewport.controls.target;
      const span = Math.max(viewport.camera.position.distanceTo(target) * 0.9, 2);
      for (let i = 0; i < nS; i++) {
        const s = runtime.impactSounds[i];
        const ba = runtime.binds.get(s.a), bb = runtime.binds.get(s.b);
        const matA = ba ? ba.entity.render.material : null;
        const matB = bb ? bb.entity.render.material : null;
        const timbre = SoundEngine.timbreOf(matA, matB);
        const strength = Math.min(1, s.j / 2.2);
        // FX-507 接触法向（两体质心连线）+ FX-545 质量（几何平均）：环定向与音高随质量
        let normal = null, mass = 1;
        if (ba && bb && ba.body && bb.body) {
          const pa = ba.body.translation(), pb = bb.body.translation();
          const dx = pa.x - pb.x, dy = pa.y - pb.y, dz = pa.z - pb.z;
          const len = Math.hypot(dx, dy, dz);
          if (len > 1e-4) normal = [dx / len, dy / len, dz / len];
          try { mass = Math.sqrt(Math.max(0.01, ba.body.mass()) * Math.max(0.01, bb.body.mass())); } catch (e) { /* mass() 不可用不拦音 */ }
        }
        sound.impact({
          j: s.j,
          matA, matB,
          pair: s.a < s.b ? s.a + '|' + s.b : s.b + '|' + s.a,
          pan: (s.pos[0] - target.x) / span,
          att: 1 / (1 + Math.hypot(s.pos[0] - target.x, s.pos[1] - target.y, s.pos[2] - target.z) / (span * 1.2)),
          mass,
          slowFactor: Math.pow(2, -5 * Math.max(0, 1 - effectiveTimeScale())),   // FX-547：0.25x→-5 半音、0.1x→-7,1x 不变
        });
        if (juice) {
          juice.spawnImpact(s.pos, strength, timbre);
          if (strength > 0.08) juice.spawnRing(s.pos, strength, normal);
        }
        // R6-033 教学讲解：撞击事件喂 tips（对家是地面=落地时机，否则接触/碰撞时机）；忽略刚起步静止微颤
        const settleOk = runtime.simT >= 0.08 || strength >= 0.25
          || (ba && ba.entity && ba.entity.physics && ba.entity.physics.body === 'dynamic'
            && bb && bb.entity && bb.entity.physics && bb.entity.physics.body === 'dynamic');
        if (strength > 0.03 && settleOk && !_probing) {
          const onGround = (ba && ba.entity && ba.entity.type === 'ground') || (bb && bb.entity && bb.entity.type === 'ground');
          // 板块承托是持续接触，不是题目里的“撞击事件”；否则开场 0.05s 就把
          // 「出口撞击滑块」教学卡误触发（小球还在斜坡上，叙事完全错位）。
          const roles = [ba?.entity?.physics?.frictionPairRole, bb?.entity?.physics?.frictionPairRole].sort().join('/');
          const plankSupport = roles === 'block/plank';
          const typeA = ba?.entity?.type, typeB = bb?.entity?.type;
          const sceneryContact = ['track', 'ramp', 'curvedRamp', 'waveFloor', 'bowl'].includes(typeA) || ['track', 'ramp', 'curvedRamp', 'waveFloor', 'bowl'].includes(typeB);
          let chainWrongPair = false;
          if (!onGround && agentPlan && agentPlan.complexChain && teachArmed.some((t) => t.moment === 'contact' && !t.fired)) {
            const nm = [ba?.entity?.name || '', bb?.entity?.name || ''].join('|');
            chainWrongPair = !(nm.includes('小球') && nm.includes('滑块'));
          }
          if (!plankSupport && !sceneryContact && !chainWrongPair) fireTeach(onGround ? 'ground' : 'contact', s.pos, [s.a, s.b]);
        }
        maybeBulletTime(strength);
        maybeHitstop(strength);
      }
      runtime.impactSounds.length = 0;
    }
  }
  // FX-539：滚动持续音——纯滚动体(|v|≈ωr)速度和喂共享声部(每帧,~0.1ms 遍历)
  if (sound && mode === 'run' && !paused) {
    let rollSum = 0;
    for (const [, b] of runtime.binds) {
      const e = b.entity;
      if (!b.body || e.physics.body !== 'dynamic' || !e.params || !e.params.radius) continue;
      const v = b.body.linvel(), w = b.body.angvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp < 0.3) continue;
      const wr = Math.hypot(w.x, w.y, w.z) * e.params.radius;
      if (Math.abs(sp - wr) / Math.max(sp, wr) < 0.08) rollSum += sp;   // 纯滚动
    }
    sound.rollLoop(rollSum);
  }
  const _tOv = performance.now();
  syncAtwoodRopes();     // 渲染与录屏前先同步滑轮跨绳，消除滞后 1 帧
  // 卡片避障必须使用本帧最终相机位姿；若只在 render 后 tickTeach 更新，
  // 导演切换/跟拍移动期间会以旧投影摆放一帧，产生可测的瞬时遮挡。
  const preTeachCard = $('teachCard');
  if (preTeachCard && preTeachCard.classList.contains('on')) updateTeachCardPos(preTeachCard);
  const shook = juice ? juice.applyShake(viewport.camera, _tOv / 1000) : false;
  viewport.render();     // tickFocus/tickPose 已在脏门槛前统一调用（FEEL-96/PER-83：此前双调致动画 2 倍速收敛）
  if (shook) juice.revertShake(viewport.camera);
  recorder.frame();      // R6-F5 内置录屏帧合成（未录制时零开销早退）
  if (!_probing) tickTeach(rawDt * effectiveTimeScale());   // R6-033 教学讲解：卡片跟随+事件检测（dt 用模拟秒）
  const _tRnd = performance.now();
  if (juice) {
    juice.tick(rawDt);
    juice.tickRings(_tRnd / 1000);
  }
  roTimer += rawDt;
  if (roTimer > 0.15) {
    roTimer = 0;
    updateReadouts();
    updateConsbar();
    if (curvesOn && mode === 'run' && !paused) sampleCurves();
    updateScaleReadout();
  }
  tickPerfHud(rawDt, true, _tPhys - _t0, _tOv - _tPhys, _tRnd - _tOv, performance.now() - _tRnd);
  _scheduleNextTick(performance.now() - _t0);
}

// ============ Agent 题目解析面板 ============
// 链路：上传/预览 → POST /api/parse-image（key 在服务端）→ normalizeParse 校验 →
// 用户查看/修正（全部可编辑，修改记录进 doc.meta.corrections）→ 确认后经 window.MECH 白名单建实体。
let agentOps = [];       // Agent 建场操作明细 [{op, target, ok}]
let agentPlanApplied = false;   // 当前 plan 是否已建场（换场景作废依据，AG-46）
let agentImageDataUrl = null;
let agentPlan = null;
let agentStandalone = false;   // R6-F5：本计划独立成题？题图/示例通道=true（建场前自清无关旧场景）；文字通道=混合搭建
let agentCorrections = [];
let agentChanges = [];   // 逐条接受/拒绝：待执行变更清单 [{type,idx,label,detail,skipped}]

const PEDIT = {
  conveyor: [
    ['length', '带长', 'm', 2.4, [0.5, 20]],
    ['speed', '带速', 'm/s', 0.8, [-8, 8]],
    ['friction', '带面μ', '', 0.2, [0, 2]],
    ['restitution', '恢复系数', '', 0, [0, 1]],
  ],
  ramp: [
    ['angleDeg', '倾角', '°', 30, [1, 80]],
    ['length', '坡长', 'm', 2.0, [0.1, 12]],
    ['width', '坡宽', 'm', 0.5, [0.05, 6]],
    ['friction', '摩擦', '', 0.4, [0, 2]],
    ['restitution', '恢复系数', '', 0.05, [0, 1]],
  ],
  sphere: [
    ['mass', '质量', 'kg', 1, [0.01, 10000]],
    ['radius', '半径', 'm', 0.15, [0.01, 2]],
    ['friction', '摩擦', '', 0.3, [0, 2]],
    ['restitution', '恢复系数', '', 0.1, [0, 1]],
    ['slopeDistFromBottom', '距坡底', 'm', null, [0, 12], { blankMissing: true }],
    ['upSlopeSpeed', '沿坡上滑速', 'm/s', null, [0, 30], { blankMissing: true }],
  ],
  box: [
    ['mass', '质量', 'kg', 1, [0.01, 10000]],
    ['length', '长', 'm', 0.3, [0.02, 10]],
    ['width', '宽', 'm', 0.3, [0.02, 10]],
    ['height', '高', 'm', 0.3, [0.02, 10]],
    ['friction', '摩擦', '', 0.4, [0, 2]],
    ['restitution', '恢复系数', '', 0.1, [0, 1]],
    ['forceDuration', '恒力时长', 's', 1, [0.05, 30]],
    ['slopeDistFromBottom', '距坡底', 'm', null, [0, 12], { blankMissing: true }],
    ['upSlopeSpeed', '沿坡上滑速', 'm/s', null, [0, 30], { blankMissing: true }],
  ],
  track: [
    ['radius', '圆环半径', 'm', 0.46, [0.2, 3]],
    ['height', '释放高度', 'm', 1.8, [0.3, 8]],
  ],
  cylinder: [
    ['mass', '质量', 'kg', 1, [0.01, 10000]],
    ['radius', '半径', 'm', 0.12, [0.01, 2]],
    ['height', '高', 'm', 0.3, [0.02, 8]],
    ['friction', '摩擦', '', 0.4, [0, 2]],
    ['restitution', '恢复系数', '', 0.2, [0, 1]],
    ['slopeDistFromBottom', '距坡底', 'm', null, [0, 12], { blankMissing: true }],
    ['upSlopeSpeed', '沿坡上滑速', 'm/s', null, [0, 30], { blankMissing: true }],
  ],
  curvedRamp: [
    ['curveExp', '曲率指数', '', 1.4, [0.3, 3]],
    ['length', '底边长', 'm', 2.4, [0.3, 12]],
    ['height', '落差', 'm', 1.0, [0.05, 6]],
    ['width', '宽', 'm', 0.5, [0.1, 6]],
  ],
  bowl: [
    ['radius', '碗口半径', 'm', 0.8, [0.3, 2.5]],
    ['depth', '碗深', 'm', 0.35, [0.05, 1.5]],
  ],
  waveFloor: [
    ['sx', '路长', 'm', 6, [1, 20]],
    ['sz', '路宽', 'm', 1.6, [0.4, 8]],
    ['waveLen', '波长', 'm', 0.8, [0.2, 3]],
    ['waveAmp', '波幅', 'm', 0.05, [0.005, 0.25]],
  ],
  tank: [
    ['density', '液体密度', 'kg/m³', 1000, [500, 3000]],
    ['sy', '水深', 'm', 1.2, [0.2, 4]],
  ],
  ground: [
    ['length', '长度', 'm', 10, [0.5, 40]],
    ['width', '宽度', 'm', 8, [0.5, 40]],
    ['height', '厚度', 'm', 0.1, [0.02, 1]],
    ['friction', '摩擦', '', 0, [0, 2]],
    ['restitution', '恢复系数', '', 0.05, [0, 1]],
  ],
  pulley: [],
  celestial: [
    ['mass', '质量', 'kg', 100, [0.01, 1000000]],
    ['radius', '半径', 'm', 0.5, [0.05, 4]],
  ],
};

// 解析评审补位（O-004）：向量题给用三个真实分量编辑，写入的是 normalize/build
// 共同消费的完整三维数组（position/velocity/angvel），不是只供展示的假控件。
const PEDIT_VECTORS = [
  { key: 'position', label: '位置', unit: 'm', cap: 500, types: '*' },
  { key: 'velocity', label: '初速度', unit: 'm/s', cap: 200, types: ['sphere', 'box', 'cylinder', 'celestial'] },
  { key: 'angvel', label: '初角速度', unit: 'rad/s', cap: 500, types: ['sphere', 'box', 'cylinder'] },
];
const PEDIT_FIXED_TYPES = new Set(['sphere', 'box', 'cylinder']);
function addParseSemanticEditors(grid, e, i) {
  const given = e.given || (e.given = {});
  const inferredKeys = Array.isArray(e.inferred) ? e.inferred : (e.inferred = []);
  const srcBadge = (has, key, absentLabel = '默认') => {
    const src = document.createElement('span');
    const isInferred = has && inferredKeys.includes(key);
    src.className = 'badge' + (has ? ' given' : '');
    src.textContent = isInferred ? '推断' : (has ? '题给' : absentLabel);
    src.title = isInferred ? '推断：模型推算值，建议核对（改动后自动转为题给）'
      : (has ? '题给：题目原文明示或用户评审确认的数值'
        : (absentLabel === '未给' ? '未给：题目未给出该向量，当前不会写入 plan.given' : '默认：题目未给出，按组件/布局缺省语义处理'));
    return src;
  };
  const claimKey = (key) => {
    if (inferredKeys.includes(key)) inferredKeys.splice(inferredKeys.indexOf(key), 1);
  };
  if (PEDIT_FIXED_TYPES.has(e.type)) {
    const cell = document.createElement('div');
    cell.className = 'cell fixed-cell';
    cell.dataset.key = 'fixed';
    const lab = document.createElement('label'); lab.textContent = '固定状态';
    const sel = document.createElement('select');
    sel.dataset.key = 'fixed'; sel.dataset.entityIndex = String(i);
    sel.innerHTML = '<option value="0">非固定</option><option value="1">固定</option>';
    const has = given.fixed !== undefined;
    sel.value = given.fixed ? '1' : '0';
    const src = srcBadge(has, 'fixed');
    sel.onchange = () => {
      const old = given.fixed;
      const v = sel.value === '1' ? 1 : 0;
      recordCorrection(`entities[${i}].fixed`, old, v);
      given.fixed = v;
      claimKey('fixed');
      src.textContent = '题给'; src.className = 'badge given';
    };
    cell.append(lab, sel, src);
    grid.appendChild(cell);
  }
  for (const def of PEDIT_VECTORS) {
    if (def.types !== '*' && !def.types.includes(e.type)) continue;
    const key = def.key;
    const has = given[key] !== undefined;
    const cell = document.createElement('div');
    cell.className = 'cell vec-cell';
    cell.dataset.key = key;
    const lab = document.createElement('label'); lab.textContent = def.label;
    const tri = document.createElement('div'); tri.className = 'tri';
    const curVec = Array.isArray(given[key]) ? given[key] : null;
    const partial = key === 'position' && !curVec
      ? [given.positionX, given.positionY, given.positionZ] : null;
    const inputs = [];
    for (let ax = 0; ax < 3; ax++) {
      const inp = document.createElement('input');
      inp.type = 'number'; inp.step = 'any';
      inp.dataset.vector = key; inp.dataset.axis = String(ax); inp.dataset.entityIndex = String(i);
      inp.placeholder = 'xyz'[ax];
      inp.title = `${def.label} ${'xyz'[ax]} 分量：写入完整三维 ${key} 数组（normalize 与建场同一语义）；未给时其它分量按 0 明示填入`;
      const sv = curVec ? curVec[ax] : (partial && partial[ax] != null ? partial[ax] : null);
      inp.value = sv == null ? '' : fmtNum(sv);
      inputs.push(inp); tri.appendChild(inp);
    }
    const src = srcBadge(has, key, '未给');
    const commit = (ax, inp) => {
      const v = Number(inp.value);
      const reset = () => {
        inp.classList.add('bad');
        setTimeout(() => {
          if (inp.isConnected) {
            inp.classList.remove('bad');
            const now = Array.isArray(given[key]) ? given[key] : null;
            inp.value = now ? fmtNum(now[ax]) : '';
          }
        }, 2200);
      };
      if (!Number.isFinite(v)) { reset(); return; }
      const base = Array.isArray(given[key]) ? [...given[key]] : [0, 0, 0];
      if (key === 'position' && !Array.isArray(given[key])) {
        base[0] = given.positionX ?? 0; base[1] = given.positionY ?? 0; base[2] = given.positionZ ?? 0;
      }
      const old = base[ax];
      base[ax] = v;
      const mag = Math.hypot(base[0], base[1], base[2]);
      if (mag > def.cap) { inp.title = `向量量级上限 ${def.cap}${def.unit}`; reset(); return; }
      inp.classList.remove('bad');
      recordCorrection(`entities[${i}].${key}.${'xyz'[ax]}`, old, v);
      given[key] = base.map((x) => +Number(x).toFixed(5));
      if (key === 'position') {
        // positionX/Y/Z 是模型输入的残缺表示；用户在三分量编辑器确认后统一落成完整 position，
        // 避免 normalize 冲突规则再把分量删掉。
        delete given.positionX; delete given.positionY; delete given.positionZ;
      }
      claimKey(key);
      inputs.forEach((x, j) => { x.value = fmtNum(given[key][j]); });
      src.textContent = '题给'; src.className = 'badge given';
    };
    inputs.forEach((inp, ax) => { inp.onchange = () => commit(ax, inp); });
    cell.append(lab, tri);
    if (def.unit) { const u = document.createElement('span'); u.className = 'u'; u.textContent = def.unit; cell.appendChild(u); }
    cell.appendChild(src);
    grid.appendChild(cell);
  }
}

function selectTab(which) {
  const insp = which === 'inspector';
  $('tabInspector').classList.toggle('hot', insp);
  $('tabAgent').classList.toggle('hot', !insp);
  $('tabInspector').setAttribute('aria-selected', insp ? 'true' : 'false');   // UI-529
  $('tabAgent').setAttribute('aria-selected', insp ? 'false' : 'true');
  $('inspWrap').style.display = insp ? 'block' : 'none';
  $('agentWrap').style.display = insp ? 'none' : 'block';
}
// UI-530：两页签间方向键移动
$('rtabs').addEventListener('keydown', (ev) => {
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
  ev.preventDefault();
  const toAgent = (ev.key === 'ArrowRight') === ($('tabInspector').classList.contains('hot'));
  selectTab(toAgent ? 'agent' : 'inspector');
  (toAgent ? $('tabAgent') : $('tabInspector')).focus();
});

function bindAgentPanel() {
  const fileInput = $('agentFile');
  const dz = $('dropZone');
  // UI-562：字数计数（打满才截断不可见）——>90% 转琥珀提醒
  {
    const req = $('agentTextReq');
    const cnt = document.createElement('div');
    cnt.style.cssText = 'text-align:right;font-size: 10px;color:var(--faint);margin-top:2px;font-family:var(--mono)';
    const syncCnt = () => {
      const n = req.value.length;
      cnt.textContent = `${n}/4000`;
      cnt.style.color = n > 3600 ? 'var(--accent)' : 'var(--faint)';
    };
    req.addEventListener('input', syncCnt);
    req.after(cnt);
    syncCnt();
  }
  dz.onclick = () => fileInput.click();
  // UI-619：键盘可达上传（Enter/Space 触发选文件）
  dz.setAttribute('tabindex', '0');
  dz.setAttribute('role', 'button');
  dz.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fileInput.click(); } };
  // 拖拽上传（UI-3）：教师传题高频路径，drop 与点击同一条 readQuestionImage 链
  dz.addEventListener('dragover', (ev) => { ev.preventDefault(); dz.style.borderColor = 'rgba(217,164,65,.6)'; dz.style.color = 'var(--text)'; dz.style.background = 'rgba(217,164,65,.06)'; });   // UI-557 拖入底色反馈
  dz.addEventListener('dragleave', () => { dz.style.borderColor = ''; dz.style.color = ''; dz.style.background = ''; });
  dz.addEventListener('drop', (ev) => {
    ev.preventDefault();
    dz.style.borderColor = ''; dz.style.color = ''; dz.style.background = '';
    const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { setParseStatus('只支持图片文件（PNG/JPG）', true); return; }
    readQuestionImage(f);
  });
  // Ctrl+V 粘贴截图（UI-3）：截图工具/微信复制图片后直接粘贴
  window.addEventListener('paste', (ev) => {
    const items = ev.clipboardData && ev.clipboardData.items;
    if (!items) return;
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const blob = it.getAsFile();
        if (blob) { readQuestionImage(blob); ev.preventDefault(); }
        return;
      }
    }
  });
  $('btnCamera').onclick = () => startCamera();
  $('btnCapture').onclick = () => captureFrame();
  $('btnCamCancel').onclick = () => { stopCamera(); $('dropZone').style.display = 'block'; setParseStatus('已取消拍照'); };
  $('btnCropMode').onclick = () => toggleCropMode();
  $('btnCropClear').onclick = () => clearCrop();
  $('btnReUpload').onclick = () => fileInput.click();
  fileInput.onchange = () => {
    const f = fileInput.files[0];
    if (f) readQuestionImage(f);
    fileInput.value = '';
  };
  $('btnParse').onclick = () => parseQuestion();
  $('btnParseText').onclick = () => { if (tryLocalAgentCommand($('agentTextReq').value)) return; parseTextQuestion(); };
  bindVoiceInput();
  $('btnRerunVerify').onclick = () => runAgentVerify(false);
  $('agentTextReq').addEventListener('input', ordinaryQuestionDraftEdited);
  $('agentTextReq').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      const ta = $('agentTextReq');
      const txt = ta.value.trim();
      if (txt) {
        textReqHistory = textReqHistory.filter((x) => x !== txt);
        textReqHistory.push(txt);
        if (textReqHistory.length > 20) textReqHistory.shift();
        textReqHistPos = null;
      }
      if (!tryLocalAgentCommand(txt)) parseTextQuestion();
    } else if (ev.key === 'ArrowUp' && !$('agentTextReq').value && textReqHistory.length) {
      ev.preventDefault();
      textReqHistPos = textReqHistPos == null ? textReqHistory.length - 1 : Math.max(0, textReqHistPos - 1);
      $('agentTextReq').value = textReqHistory[textReqHistPos];
      ordinaryQuestionDraftEdited();
    } else if (ev.key === 'ArrowDown' && textReqHistPos != null) {
      ev.preventDefault();
      textReqHistPos = textReqHistPos + 1 >= textReqHistory.length ? null : textReqHistPos + 1;
      $('agentTextReq').value = textReqHistPos == null ? '' : textReqHistory[textReqHistPos];
      ordinaryQuestionDraftEdited();
    }
  });
  $('btnFixtureParse').onclick = () => loadFixtureParse();
  $('btnApplyParse').onclick = () => applyAgentPlan({ vivid: true });
  $('btnClearParse').onclick = () => {
    // UI-545：清空丢解析结果不可逆——两段式确认（2.6s 复原），与库删除钮同款交互
    const b = $('btnClearParse');
    if (b.dataset.armed) {
      delete b.dataset.armed;
      b.textContent = '清空';
      resetAgentPanel();
    } else {
      b.dataset.armed = '1';
      b.textContent = '确认清空?';
      setTimeout(() => { if (b.isConnected && b.dataset.armed) { delete b.dataset.armed; b.textContent = '清空'; } }, 2600);
    }
  };
  $('btnRunExplain').onclick = () => runAndExplain();
  $('btnPreflight').onclick = () => runPreflight();
  $('btnExportCSV').onclick = exportSeriesCSV;
  if ($('btnExportCSV2')) $('btnExportCSV2').onclick = exportSeriesCSV;   // O-003：自查面板内的导出入口（可发现性）
  $('btnCopyExplain').onclick = () => {
    const r = agentExplain;
    if (!r) return;
    const lines = [`MECHANICA 运行解释（${r.kind || 'n/a'}）`, r.summary];
    if (r.theoretical && r.theoretical.value != null) lines.push(`理论: ${r.theoretical.value} m/s`);
    if (r.measured && r.measured.value != null) lines.push(`实测: ${r.measured.value} m/s`);
    navigator.clipboard.writeText(lines.join('\n')).then(
      () => toast('解释结果已复制'),
      () => toast('复制失败（浏览器剪贴板不可用）'),
    );
  };
  bindCropEvents();
  $('btnAiDemo').onclick = () => startAiGuidedDemo();
  if ($('btnTutorClear')) $('btnTutorClear').onclick = () => { clearTutorHistory(); toast('已清空导师对话记录'); };
  $('btnTutorAsk').onclick = () => askAiTutor($('tutorInput').value);
  $('tutorInput').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      askAiTutor($('tutorInput').value);
    }
  });
  setAgentStage('idle', '未开始：上传/拍照题目图片，或用下方示例数据');
  // 无 Key 探针（AG-75）：boot 时问一次服务端，不回显 key 只拿布尔——首用教师不再对着 503 猜
  const statusBootEpoch = sceneEpoch;
  fetch('/api/status').then((r) => r.json()).then((st) => {
    if (st && st.model) serverModelName = st.model;   // R7-006：解析来源徽章随服务端模型走
    const mb = $('tutorModelBadge');
    if (mb) mb.textContent = (st && st.key) ? (serverModelName ? serverModelName.split('/').pop() : 'AI 在线') : '本地导学';
    if (st && st.ok && !st.key && !agentPlanApplied && !teachArmed.length && sceneEpoch === statusBootEpoch) {
      setAgentStage('idle', '未开始：未配置解析 Key，可手动搭建或载入示例数据（配置后可拍照解析）', { passive: true });
    }
  }).catch(() => {
    const mb = $('tutorModelBadge');
    if (mb) mb.textContent = '本地导学';
  });
}

// ============ 课前 2 分钟现场预检（O-004） ============
// 只在教师点击时运行。模型通道做一次极小真实 completion；示例建场走 fixture + 隔离
// Runtime/Scene，绝不触碰当前 doc/history/autosave。恢复文案与状态同屏，教师看到 ✗ 就知道下一步。
const PREFLIGHT_DEFS = [
  { id: 'webgl', name: 'WebGL 3D 渲染', recovery: '刷新页面；仍失败则用最新版 Edge/Chrome，检查显卡驱动与浏览器硬件加速设置。' },
  { id: 'typography', name: '关键字体与根号排版', recovery: '刷新页面；若公式仍错位，换最新版 Edge/Chrome，或安装/启用 Noto Sans SC、Cascadia Code/Consolas 后重开浏览器。' },
  { id: 'storage', name: '本地存储可写', recovery: '退出严格隐私/访客模式，清理站点数据或换浏览器；否则改动无法自动保存，请先导出 JSON 备份。' },
  { id: 'model', name: '当前模型通道', recovery: '确认或重启 tools/serve.py；再检查本机模型服务、代理与服务端密钥，恢复后刷新页面并重跑预检。' },
  { id: 'engine', name: '首次示例建场与自查', recovery: '本地物理引擎异常：刷新页面；仍失败则清场景后重试，或换浏览器/重装应用资源。' },
  { id: 'scene', name: '当前课件零污染', recovery: '若你没有在预检期间手动改场景，请立即刷新并用最近自动保存/导出文件恢复，再联系维护者。' },
];
let preflightBusy = false;
let preflightItems = [];
let preflightLast = null;

function preflightMark(status) {
  return status === 'ok' ? '✓' : status === 'warn' ? '⚠' : status === 'error' ? '✗' : status === 'running' ? '…' : '·';
}
function renderPreflight() {
  const list = $('preflightList');
  const sumEl = $('preflightSummary');
  const badge = $('preflightBadge');
  if (!list || !sumEl || !badge) return;
  list.innerHTML = '';
  for (const it of preflightItems) {
    const row = document.createElement('div');
    row.className = 'pf-row pf-' + it.status;
    row.dataset.check = it.id;
    row.dataset.status = it.status;
    const mk = document.createElement('span'); mk.className = 'pf-mark'; mk.textContent = preflightMark(it.status);
    const nm = document.createElement('span'); nm.className = 'pf-name'; nm.textContent = it.name;
    const ms = document.createElement('span'); ms.className = 'pf-ms'; ms.textContent = it.elapsedMs == null ? '' : `${it.elapsedMs}ms`;
    row.append(mk, nm, ms);
    if (it.detail) {
      const d = document.createElement('div'); d.className = 'pf-detail'; d.textContent = it.detail;
      row.appendChild(d);
    }
    if (it.recovery && (it.status === 'warn' || it.status === 'error')) {
      const r = document.createElement('div'); r.className = 'pf-recovery'; r.textContent = '恢复：' + it.recovery;
      row.appendChild(r);
    }
    list.appendChild(row);
  }
  const done = preflightItems.length && preflightItems.every((x) => x.status === 'ok' || x.status === 'warn' || x.status === 'error');
  const nOk = preflightItems.filter((x) => x.status === 'ok').length;
  const nWarn = preflightItems.filter((x) => x.status === 'warn').length;
  const nErr = preflightItems.filter((x) => x.status === 'error').length;
  if (!preflightItems.length) {
    badge.textContent = '未运行'; badge.className = 'badge'; sumEl.textContent = '';
  } else if (!done) {
    badge.textContent = '预检中'; badge.className = 'badge given';
    sumEl.textContent = `正在检查 ${nOk + nWarn + nErr}/${preflightItems.length} 项；示例建场在隔离临时场景运行，不消耗模型。`;
  } else {
    badge.textContent = nErr ? `需处理 ${nErr} 项` : nWarn ? `可上课 · ${nWarn} 项提醒` : '可以上课';
    badge.className = 'badge' + (nErr ? ' bad' : ' given');
    sumEl.textContent = nErr
      ? `${nOk}✓ ${nWarn}⚠ ${nErr}✗：先按红色项的恢复建议处理，再重跑预检。`
      : nWarn
        ? `${nOk}✓ ${nWarn}⚠：核心链路可用；提醒项不阻断上课，但建议按提示处理。`
        : `${nOk}✓：渲染、排版、存储、模型与本地建场链路就绪。`;
  }
}
async function runPreflightCheck(id, fn) {
  const it = preflightItems.find((x) => x.id === id);
  if (!it) return null;
  it.status = 'running'; it.detail = '检查中…'; it.elapsedMs = null;
  renderPreflight();
  const t0 = performance.now();
  try {
    const r = await fn();
    it.status = r.status || 'ok';
    it.detail = r.detail || '';
    it.recovery = r.recovery || it.recovery;
  } catch (e) {
    it.status = 'error';
    it.detail = '检查执行失败：' + (e && e.message ? e.message : String(e));
  }
  it.elapsedMs = Math.max(1, Math.round(performance.now() - t0));
  renderPreflight();
  return it;
}
function preflightAutosaveSnapshot() {
  try { return { readable: true, value: localStorage.getItem(AUTOSAVE_KEY) }; }
  catch { return { readable: false, value: null }; }
}
async function runPreflight() {
  if (preflightBusy || !appReady) return;
  preflightBusy = true;
  const btn = $('btnPreflight');
  if (btn) { btn.disabled = true; setBtnText('btnPreflight', '预检中…'); }
  const baseline = {
    docJson: serializeDoc(doc),
    autosave: preflightAutosaveSnapshot(),
    epoch: sceneEpoch,
    historyDepth: history.undoStack.length,
    mode,
    count: doc.entities.length,
  };
  preflightItems = PREFLIGHT_DEFS.map((d) => ({ ...d, status: 'pending', elapsedMs: null, detail: '' }));
  renderPreflight();
  const modelPromise = runPreflightCheck('model', checkPreflightModel);
  try {
    await runPreflightCheck('webgl', checkPreflightWebgl);
    await runPreflightCheck('typography', checkPreflightTypography);
    await runPreflightCheck('storage', checkPreflightStorage);
    await runPreflightCheck('engine', checkPreflightEngine);
    await modelPromise;
    await runPreflightCheck('scene', async () => checkPreflightSceneClean(baseline));
    preflightLast = {
      at: Date.now(),
      items: preflightItems.map((x) => ({ ...x })),
      summary: {
        ok: preflightItems.filter((x) => x.status === 'ok').length,
        warn: preflightItems.filter((x) => x.status === 'warn').length,
        error: preflightItems.filter((x) => x.status === 'error').length,
      },
    };
  } finally {
    preflightBusy = false;
    if (btn) { btn.disabled = false; setBtnText('btnPreflight', '重跑课前预检'); }
    renderPreflight();
  }
}

async function checkPreflightModel() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);   // 客户端再兜底；服务端默认 8s 内给结论
  let resp = null;
  try {
    resp = await fetch('/api/preflight-model', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    const aborted = e && e.name === 'AbortError';
    return {
      status: 'error',
      detail: aborted ? '模型预检超过 20 秒未返回（客户端中止）' : '无法连接本地服务：' + (e && e.message ? e.message : String(e)),
      recovery: '确认 tools/serve.py 已在本机启动；刷新页面后重跑，仍失败再检查代理/模型服务。',
    };
  }
  clearTimeout(timer);
  let data = null;
  try { data = await resp.json(); } catch { data = null; }
  const serverMs = data && typeof data.elapsedMs === 'number' ? data.elapsedMs : null;
  if (!resp.ok || !data || data.ok !== true) {
    return {
      status: 'error',
      detail: '模型通道未证实可用：' + ((data && data.error) || ('HTTP ' + resp.status)) + (serverMs != null ? `（服务端 ${serverMs}ms）` : ''),
    };
  }
  const modelName = String(data.model || serverModelName || '主模型').split('/').pop();
  return {
    status: 'ok',
    detail: `真实 completion 打通：${modelName}${serverMs != null ? `，服务端往返 ${serverMs}ms` : ''}（非 /api/status 别名判断）`,
  };
}
function checkPreflightWebgl() {
  const renderer = viewport && viewport.renderer;
  const canvas = renderer && renderer.domElement;
  const gl = renderer && renderer.getContext && renderer.getContext();
  if (!renderer || !canvas || !gl) {
    return { status: 'error', detail: 'WebGL 上下文不存在，3D 舞台无法初始化' };
  }
  viewport.render();   // 真渲一帧：驱动/上下文异常在这里直接暴露
  if (gl.isContextLost && gl.isContextLost()) {
    return { status: 'error', detail: 'WebGL 上下文已丢失（通常由显卡驱动或内存压力触发）' };
  }
  const webgl2 = !!(renderer.capabilities && renderer.capabilities.isWebGL2);
  const detail = `${webgl2 ? 'WebGL2' : 'WebGL1'} 上下文在线，画布 ${canvas.width}×${canvas.height}，试渲染成功`;
  return webgl2
    ? { status: 'ok', detail }
    : { status: 'warn', detail: detail + '；当前不是 WebGL2，复杂光影可能降级', recovery: PREFLIGHT_DEFS[0].recovery };
}
async function checkPreflightTypography() {
  if (document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 700))]);
  }
  const hasFont = (family) => {
    try { return !!(document.fonts && document.fonts.check(`12px "${family}"`)); } catch { return false; }
  };
  const monoOk = ['Cascadia Code', 'Cascadia Mono', 'Consolas', 'Menlo'].some(hasFont);
  const sansOk = ['Noto Sans SC', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI'].some(hasFont);
  const cv = document.createElement('canvas');
  const cx = cv.getContext('2d');
  cx.font = '12px sans-serif';
  const cjkW = cx.measureText('物理根号√').width;
  const blankW = cx.measureText('      ').width;
  const probe = document.createElement('div');
  probe.className = 'pd-fx';
  probe.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none;white-space:nowrap';
  appendFormulaNodes(probe, parseFormulaNodes('v=√(2gh)'));
  document.body.appendChild(probe);
  try {
    await new Promise((r) => requestAnimationFrame(r));
    const sq = probe.querySelector('.fm-sqrt');
    const svg = sq && sq.querySelector('.fm-rad-svg');
    const rad = sq && sq.querySelector('.fm-radicand');
    if (!sq || !svg || !rad) throw new Error('根号 SVG/被开方数节点未生成');
    const refNode = probe.childNodes[0];
    const rr = document.createRange();
    if (refNode) rr.selectNodeContents(refNode);
    const refBox = refNode ? rr.getBoundingClientRect() : probe.getBoundingClientRect();
    let plain = null;
    for (const n of rad.childNodes) {
      if (n.nodeType === 3 && n.textContent.trim()) { plain = n; break; }
    }
    const rt = document.createRange();
    rt.selectNodeContents(plain || rad);
    const radTextBox = rt.getBoundingClientRect();
    const radBox = rad.getBoundingClientRect();
    const svgBox = svg.getBoundingClientRect();
    const baselineDelta = Math.abs(radTextBox.bottom - refBox.bottom);
    const coverOk = radBox.width >= radTextBox.width - 0.5 && radBox.left - svgBox.right <= 1.2;
    const rootOk = svgBox.width > 4 && radBox.width > 8 && baselineDelta <= 1.2 && coverOk;
    const textOk = cjkW > blankW + 1;
    const detail = `根号结构${rootOk ? '正常' : '异常'}（基线差 ${baselineDelta.toFixed(2)}px），中文/符号测量 ${cjkW.toFixed(1)}px，字体：${sansOk ? '中文无衬线可用' : '首选中文字体缺失'} / ${monoOk ? '等宽字体可用' : '首选等宽字体缺失'}`;
    if (!rootOk || !textOk) return { status: 'error', detail };
    if (!monoOk || !sansOk) return { status: 'warn', detail };
    return { status: 'ok', detail };
  } finally {
    probe.remove();
  }
}
function checkPreflightStorage() {
  const key = 'mechanica.preflight.probe';
  const token = 'probe-' + Date.now().toString(36);
  try {
    localStorage.setItem(key, token);
    const roundtrip = localStorage.getItem(key) === token;
    localStorage.removeItem(key);
    if (!roundtrip) throw new Error('写入后读回不一致');
    return { status: 'ok', detail: `localStorage 写入/读回/删除成功；自动保存槽位${localStorage.getItem(AUTOSAVE_KEY) ? '已存在' : '当前为空'}` };
  } catch (e) {
    return { status: 'error', detail: 'localStorage 不可写或配额异常：' + (e && e.message ? e.message : String(e)) };
  }
}
async function checkPreflightEngine() {
  const resp = await fetch('./tools/fixtures/parse-incline.json', { cache: 'no-store' });
  if (!resp.ok) throw new Error('本地斜面 fixture 读取失败（HTTP ' + resp.status + '）');
  const raw = await resp.json();
  const n = normalizeParse(raw);
  if (!n.ok) throw new Error('fixture 规范化失败：' + n.errors.join('; '));
  const tmpDoc = createEmptyDoc('课前预检临时场景');
  tmpDoc.gravity = -Math.abs(n.plan.gravity || 9.81);
  const nameSeq = {};
  for (const ov of planToOverrides(n.plan)) tmpDoc.entities.push(registry.createEntity(ov.type, ov, nameSeq));
  if (tmpDoc.entities.length < 2) throw new Error('fixture 建场实体不足');
  const tmpScene = new THREE.Scene();
  const rt = new Runtime(RAPIER, M, tmpScene);
  attachRegistry(rt, registry);
  try {
    rt.rebuild(tmpDoc);
    if (!rt.world || rt.binds.size !== tmpDoc.entities.length) {
      throw new Error(`隔离 Runtime 绑定不完整（${rt.binds.size}/${tmpDoc.entities.length}）`);
    }
    const items = tmpDoc.entities.map((e) => ({
      id: e.id, type: e.type, name: e.name, params: e.params || {}, pos: [...e.transform.pos],
      rotY: (e.transform.rot || [0, 0, 0])[1] || 0, rotZ: (e.transform.rot || [0, 0, 0])[2] || 0, scale: e.transform.scale ? [...e.transform.scale] : [1, 1, 1],
      physics: { ...(e.physics || {}) }, isDynamic: e.physics && e.physics.body === 'dynamic',
      onTrack: !!(e.physics && e.physics.onTrack), given: {}, inferred: [], planIdx: -1,
    }));
    const rampOv = tmpDoc.entities.find((e) => e.type === 'ramp');
    const penetrations = {};
    for (const it of items) penetrations[it.id] = 0;
    const staticFindings = auditStatic({
      kind: n.plan.kind || '', items, penetrations, attaches: [], jointFailures: [], linkFailures: [],
      ramp: rampOv ? { params: rampOv.params } : null, jointCount: 0,
    });
    const entities = items.filter((e) => e.isDynamic).map((e) => ({
      id: e.id, name: e.name, isDynamic: true, gravitating: false, locked: false, v0: 0,
    }));
    const samples = [], ke = [];
    const total = Math.ceil(1.2 * 120);
    for (let s = 1; s <= total; s++) {
      rt.stepOnce();
      if (s % 12 === 0) {
        const states = {};
        for (const it of entities) {
          const t = rt.telemetry(it.id);
          if (t) states[it.id] = { p: [...t.pos], v: [...t.vel] };
        }
        samples.push({ t: rt.simT, states });
        ke.push(rt.energyTotals().ke);
      }
    }
    const motionFindings = auditMotion({ samples, ke, entities, sceneFlags: { hasGround: tmpDoc.entities.some((e) => e.type === 'ground') } });
    const all = [...staticFindings, ...motionFindings];
    const sum = summarize(all);
    const ball = tmpDoc.entities.find((e) => e.type === 'sphere');
    const bt = ball ? rt.telemetry(ball.id) : null;
    const moved = !!(ball && bt && Math.hypot(bt.pos[0] - ball.transform.pos[0], bt.pos[1] - ball.transform.pos[1], bt.pos[2] - ball.transform.pos[2]) > 0.05);
    const detail = `fixture 斜面隔离建场 ${tmpDoc.entities.length} 实体，静态核对 ${staticFindings.length} 项，运动样本 ${samples.length} 帧，自查 ${sum.ok}✓ ${sum.warn}⚠ ${sum.error}✗，探针末速 ${bt ? bt.speed.toFixed(2) : '0'}m/s`;
    if (sum.error || !moved) {
      return { status: 'error', detail: detail + (moved ? '' : '；小球未产生预期运动') };
    }
    if (sum.warn) return { status: 'warn', detail };
    return { status: 'ok', detail };
  } finally {
    try { rt.clear(); } catch { /* 隔离世界清理失败不影响主场景 */ }
  }
}
function checkPreflightSceneClean(baseline) {
  const afterAuto = preflightAutosaveSnapshot();
  const currentJson = serializeDoc(doc);
  const docSame = currentJson === baseline.docJson;
  const epochSame = sceneEpoch === baseline.epoch;
  const historySame = history.undoStack.length === baseline.historyDepth;
  const modeSame = mode === baseline.mode;
  const countSame = doc.entities.length === baseline.count;
  const storageStateSame = afterAuto.readable === baseline.autosave.readable && afterAuto.value === baseline.autosave.value;
  // 点击预检前刚好有用户编辑的尾沿 autosave 在预检期间落盘，是正常保存而非预检污染；
  // 只要落盘内容等于当前 doc 且 doc/history 未变，也判定干净。若示例场景曾被写入再恢复，二者不会相等。
  const autosaveCaughtUp = afterAuto.readable && afterAuto.value === currentJson;
  const clean = docSame && epochSame && historySame && modeSame && countSame && (storageStateSame || autosaveCaughtUp);
  return {
    status: clean ? 'ok' : 'error',
    detail: clean
      ? '当前场景文档、历史深度、场景纪元与 autosave 均未污染（示例使用隔离 Runtime，已验证）'
      : `检测到场景状态变化：doc=${docSame ? '同' : '异'}，epoch=${epochSame ? '同' : '异'}，history=${historySame ? '同' : '异'}，autosave=${storageStateSame ? '同' : (autosaveCaughtUp ? '正常落盘' : '异')}`,
  };
}

// ============ Agent 面板当前任务（阶段徽标状态机） ============
let agentStageState = null;
function setAgentStage(stage, text, { passive = false } = {}) {
  // The tutor may describe a scene, never supersede a request/action on that same world.
  if (passive && agentStageState?.doc === doc && agentStageState.epoch === sceneEpoch &&
      !agentStageState.passive && agentStageState.stage !== 'idle') return;
  agentStageState = { doc, epoch: sceneEpoch, stage, passive };
  const STAGES = { idle: '未开始', ready: '导师就绪', uploaded: '图片就绪', parsing: '等待解析', parsed: '待确认', building: '建场中', built: '已建场', verifying:'自查中', running:'播放中', patching: '等待修订', explaining: '运行解释中', explained: '已解释', error: '出错' };
  const el = $('taskStage'), tx = $('taskText');
  if (!el) return;
  el.innerHTML = (STAGES[stage] || stage) + (stage === 'parsing' || stage === 'explaining' || stage === 'patching' ? '<span class="spinner"></span>' : '');
  el.className = 'badge' + (stage === 'explained' || stage === 'built' || stage === 'ready' || stage === 'parsing' ? ' given' : (stage === 'error' ? ' bad' : ''));   // UI-546：出错红显
  if (tx) tx.textContent = text || '';
  const opsEl = $('taskOps');
  if (opsEl) {
    opsEl.innerHTML = '';
    for (const o of agentOps.slice(-6)) {
      const li = document.createElement('div');
      li.textContent = (o.ok ? chrOk() : chrBad()) + ' ' + o.op + ': ' + o.target;
      li.style.color = o.ok ? 'var(--dim)' : 'var(--danger)';
      opsEl.appendChild(li);
    }
  }
}

// ============ AI 物理导师工作台（多轮记忆 + 实时场景遥测 + 3D 舞台联动调控与公式排版） ============
let tutorBusy = false;
let tutorHistory = [];

function appendFormulaTextRun(parent, str) {
  const parts = String(str || '').split(/([\u4e00-\u9fa5，。；：（）、]+)/g);
  for (const p of parts) {
    if (!p) continue;
    if (/[\u4e00-\u9fa5]/.test(p)) {
      const sp = document.createElement('span');
      sp.className = 'fm-zh';
      sp.textContent = p;
      parent.appendChild(sp);
    } else {
      parent.appendChild(document.createTextNode(p));
    }
  }
}

function appendFormulaNodes(parent, nodes) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  if (parent && parent.classList) parent.classList.add('fm');
  for (const tk of nodes) {
    if (tk.t === 'frac') {
      const wrap = document.createElement('span');
      wrap.className = 'fm-frac';
      const num = document.createElement('span');
      num.className = 'fm-num';
      appendFormulaNodes(num, tk.num || []);
      const den = document.createElement('span');
      den.className = 'fm-den';
      appendFormulaNodes(den, tk.den || []);
      // 视觉上是横线分式；辅助技术/复制文本仍保留 “分子/分母” 的线性语义。
      const slash = document.createElement('span');
      slash.className = 'fm-sr';
      slash.textContent = '/';
      wrap.append(num, slash, den);
      parent.appendChild(wrap);
    } else if (tk.t === 'sqrt') {
      const wrap = document.createElement('span');
      wrap.className = 'fm-sqrt';
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'fm-rad-svg');
      svg.setAttribute('viewBox', '0 0 11 16');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M0.8 9.9 L3.1 8.9 L5.4 14.9 L10.1 0.9 L13.6 0.9');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.45');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
      const rad = document.createElement('span');
      rad.className = 'fm-radicand';
      appendFormulaNodes(rad, tk.children || []);
      wrap.appendChild(svg);
      wrap.appendChild(rad);
      parent.appendChild(wrap);
    } else if (tk.t === 'sub' || tk.t === 'sup') {
      const node = document.createElement(tk.t);
      if (/[\u4e00-\u9fa5]/.test(tk.s)) node.className = tk.t + '-zh';
      node.textContent = tk.s;
      parent.appendChild(node);
    } else {
      appendFormulaTextRun(parent, tk.s);
    }
  }
}

function renderSubLineEl(el, text) {
  if (!el) return;
  el.textContent = '';
  const raw = String(text || '');
  if (!raw) return;
  const nodes = parseFormulaNodes(raw);
  if (!nodes.length) {
    appendFormulaTextRun(el, raw);
    return;
  }
  appendFormulaNodes(el, nodes);
}

function renderFormulaEl(el, expr) {
  if (!el) return;
  el.textContent = '';
  const nodes = parseFormulaNodes(expr);
  if (!nodes.length) {
    appendFormulaTextRun(el, String(expr || ''));
    return;
  }
  appendFormulaNodes(el, nodes);
}

function clearTutorHistory() {
  tutorHistory = [];
  const box = $('tutorReply');
  if (box) { box.innerHTML = ''; box.style.display = 'none'; }
  const clr = $('btnTutorClear');
  if (clr) clr.style.display = 'none';
  if (typeof syncPodium === 'function') syncPodium();
}
function flyPresetCamera(id) {
  const cam = PRESET_CAMERA[id];
  if (cam) {
    const asp = currentStageAspect();
    const s = asp < 1.60 ? Math.min(1.36, 1.60 / Math.max(0.85, asp)) : 1;
    const pos = [
      cam.target[0] + (cam.pos[0] - cam.target[0]) * s,
      cam.target[1] + (cam.pos[1] - cam.target[1]) * s,
      cam.target[2] + (cam.pos[2] - cam.target[2]) * s,
    ];
    viewport.snapToPose(pos, cam.target);
  } else {
    viewport.focusScene(atwoodEnvelopeBox());
  }
}

function sceneTutorProfile(d, plan) {
  const ents = (d && d.entities) || [];
  if(fixedEndSpringMode(d))return {family:'fixedEndSpring',text:'用「运行」观察小车离簧后通过光电门，再暂停读数。',
    law:'压簧只在接触时向前推。线圈恢复原长后保持在支座上，不再拉回小车。',formula:'F = k·ΔL（接触）；离开后 F = 0',
    chips:[],teaching:[]};
  const ropes = ents.filter((e) => e.type === 'rope');
  const dyn = ents.filter((e) => e.physics && e.physics.body === 'dynamic' && e.visible !== false);
  const spheres = dyn.filter((e) => e.type === 'sphere');
  const firstDyn = dyn[0] ? dyn[0].name : '物体';
  const springCradle=findSpringCradle(d);
  if(springCradle)return {family:'springCradle',text:'观察碰撞传递后，端球连接的弹簧如何压缩或伸长。',
    law:'胡克弹力只是一项局部力；多球、悬绳和碰撞参与运动，不是单振子。',formula:'|F弹| = k|ΔL|',
    chips:[],teaching:springCradleTips(springCradle)};
  if (ropes.length >= 3 && spheres.length >= 4 && !ents.some(e=>e.type==='spring')) {
    return {
      family: 'cradle',
      text: `${d.name || '牛顿摆'}：点击「AI 边演边讲」或下方问题，实时观察等质量弹性碰撞的动量链式传递`,
      law: '核心规律：系统总动量与动能近似守恒，恢复系数 e = 1 的等质量正碰会发生完全速度交换',
      formula: 'm1·v1 + m2·v2 = m1·v1\' + m2·v2\'  ·  Ep = mgL(1 - cosθ)',
      chips: ['为什么只弹出最右球？', '把摆球 1 质量加倍会怎样？', '慢放特写看碰撞瞬间'],
      teaching: [
        { moment: 'release', shot: 'overview', focus: '', title: '左球蓄能待发', formula: 'Ep = mgL(1-cosθ)', note: '左端球被拉高蓄积重力势能，中间及右端 4 球保持静止贴合' },
        { moment: 'contact', shot: 'closeup', focus: spheres[1].name, title: '弹性碰撞链式传递', formula: 'v1\' = 0, v5\' = v1', note: '特写碰撞瞬间：入射球停在原位，冲量穿透中间球将最右球弹起' },
        { moment: 'highest', shot: 'follow', focus: spheres[spheres.length - 1].name, title: '右端球对称等高摆出', formula: 'mgΔh = 1/2mv²', note: '机械能无损传递：远端球摆至与初态对称高度后开始回摆' },
        { moment: 'end', shot: 'overview', focus: '', title: '多周期动量守恒总览', formula: 'Σp = const', note: '切回全景对比往复碰撞规律，也可让导师修改左球质量后再对比' },
      ],
    };
  }
  const fam = sceneFamily(plan || null, d);
  if ((fam === 'projectileToSlope' || fam === 'slidingPair') && plan) return { family: fam, text: plan.motionNote, law: fam === 'projectileToSlope' ? '抛体轨迹与坡面交点' : '相对位移与摩擦生热', formula: fam === 'projectileToSlope' ? 'd=(v_x sinθ+v_y cosθ)t-gt² cosθ/2' : 'Q=f·Δx_{rel}', chips: [], teaching: plan.teaching };
  // 速度选择器导师文案的方向标签必须按真实场/电荷矢量实算——负电荷或旋转取向下
  // 「向上/向下」硬编码会与物理实际直接矛盾（与 teaching.js 路线模板同一口径）。
  const _vsDirs = (() => {
    const ef = ents.find((e) => e.type === 'field' && e.params?.field === 'electric');
    const bf = ents.find((e) => e.type === 'field' && e.params?.field === 'magnetic');
    const part = dyn.find((e) => Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
    if (!ef || !bf || !part) return null;
    const lbl = (v) => {
      const n = Math.hypot(v[0], v[1], v[2]);
      if (!(n > 0)) return '0';
      const u = [v[0] / n, v[1] / n, v[2] / n];
      const names = ['x', 'y', 'z'];
      let bi = 0;
      for (let i = 1; i < 3; i++) if (Math.abs(u[i]) > Math.abs(u[bi])) bi = i;
      return Math.abs(u[bi]) > 0.92 ? (u[bi] >= 0 ? '+' : '−') + names[bi] : `(${v.map((x) => +x.toFixed(2)).join(',')})`;
    };
    const Ev = ef.params.vector || [0, 0, 0], Bv = bf.params.vector || [0, 0, 0];
    const v0 = part.physics.linvel || [0, 0, 0];
    const qs = part.physics.charge.q >= 0 ? 1 : -1;
    const vxb = [v0[1] * Bv[2] - v0[2] * Bv[1], v0[2] * Bv[0] - v0[0] * Bv[2], v0[0] * Bv[1] - v0[1] * Bv[0]];
    return {
      qe: lbl([Ev[0] * qs, Ev[1] * qs, Ev[2] * qs]),
      qvb: lbl([vxb[0] * qs, vxb[1] * qs, vxb[2] * qs]),
    };
  })();
  const MAP = {
    'electromagnetic/helicalMotion': {
      text: '螺旋线运动实验：初速同时含 v⊥ 与 v∥。垂直分量在匀强 B 中回旋，平行分量不受影响并沿轴匀速拉伸；按 Run 观察真实 Boris 三维等距螺旋与出场屏命中。',
      law: '洛伦兹力 + 速度分解',
      formula: 'T=2πm/(|q|B)；r=mv⊥/(|q|B)；p=v∥T',
      chips: [
        { q: '为什么 v∥ 不改变回旋半径？', a: 'v∥ 与 B 平行，v∥×B=0；磁力只作用于垂直分量。半径 r=mv⊥/(|q|B) 不含 v∥，所以 v∥ 只改变螺距 p=v∥T。' },
        { q: '磁场会不会改变粒子速率？', a: '不会。磁力始终垂直速度，不做功；v⊥ 和 v∥ 的大小都守恒，解释器会检查总速率漂移。若速率变化，说明混入了电场或数值/结构前提被破坏。' },
        { q: 'v∥=0 时会怎样？', a: '没有轴向推进，三维螺旋退化为垂直 B 的平面圆，螺距应接近 0；这不是失败动画，而是 helical 的退化极限。' },
        { q: '换成负电荷或反转 B 会怎样？', a: '回旋手性反转，但周期和半径的幅值仍由 |q|B/m 与 v⊥ 决定。解释器用相位展开符号核对真实手性，不硬编码顺/逆时针。' },
      ],
    },
    'electromagnetic/cyclotron': {
      text: '回旋加速器芯模型：均匀 B 让正离子半圆回旋，只有中心窄缝里的 E(t) 做功。驱动频率等于 |q|B/m 时，每次反向穿缝电压也已反相，速率与半径逐步增长。按 Run 观察真实 Boris 扩张半圆链。',
      law: '共振加速 + 回旋频率与速率无关',
      formula: 'ωc=|q|B/m；T/2=πm/(|q|B)；r=mv/(|q|B)；ΔK=q∫E·dl',
      chips: [
        { q: '为什么频率不随速度改变？', a: 'qvB=mv²/r 给出 v/r=|q|B/m，半径和速率同比例增大，角速度相互抵消后不变；这是非相对论匀强磁场近似。' },
        { q: '电场为什么只在窄缝？', a: '理想 D 形电极内部等势、电场近似为零；两 D 之间窄缝才有加速电势差。本场景用盒形突变边界做教学理想化，并明确披露不是工程 fringe field。' },
        { q: '失谐会发生什么？', a: '若 ωdrive≠|q|B/m，穿缝相位逐圈漂移，电场有时正加速有时反加速，净能量增益下降；解释器按真实轨迹判 fail，不用动画掩饰。' },
      ],
    },
    'electromagnetic/massSpectrometer': {
      text: '质谱仪分两段：先在共盒 E/B 选择区筛出同一速率 v=E/B，再进入纯磁场分析区做半圆。q、v、B 相同，因此 r=mv/(qB) 与质量成正比；按 Run 观察三条半圆与 x=0 返回屏亮斑。',
      law: '洛伦兹力 + 圆周运动',
      formula: 'v=E/B；qvB=mv²/r；r=mv/(|q|B)',
      chips: [
        { q: '为什么重同位素落点更远？', a: '速度选择器只筛选速率，不筛选质量。进入纯磁场后 qvB=mv²/r，q、v、B 相同故 r∝m；质量越大半圆半径越大，回到入口平面的命中点离入口越远。' },
        { q: '磁场会改变粒子的速率吗？', a: '不会。磁力始终垂直于速度，不做功，只改变速度方向；所以屏上命中速率应仍等于选择速度 v=E/B。速率若改变，说明混入了电场或其他力。' },
        { q: '为什么入口穿过 x=0 不计命中？', a: '质谱屏是有限矩形并刻意放在入口下方：粒子第一次沿 +x 穿过入口平面时在屏外，不记录；只有完成半圆沿 −x 返回并落在屏面内才形成有效亮斑。' },
        { q: '质量比如何变成半径比？', a: 'r=mv/(qB)。本场景 q、v、B 三者在粒子间相同，因此 r1:r2:r3=m1:m2:m3；屏上入射点到命中点的距离是直径 2r，间距比也反映同一质量比。' },
      ],
    },
    'electromagnetic/velocitySelector': {
      text: `带电粒子入射正交 E/B 场。v=E/B 时 qE 与 q(v×B) 抵消保持直线；快粒子磁力占优向 ${(_vsDirs && _vsDirs.qvb) || 'q(v×B) 方向'} 偏，慢粒子电力占优向 ${(_vsDirs && _vsDirs.qe) || 'qE 方向'} 偏。按 Run，对比轨迹与分析荧光屏落点。`,
      law: '洛伦兹力',
      formula: 'F=q(E+v×B)；v=E/B 时合力为零',
      chips: [
        { q: '为什么 v=E/B 的粒子不偏转？', a: `本场景 qE 沿 ${(_vsDirs && _vsDirs.qe) || '+y'}、q(v×B) 沿 ${(_vsDirs && _vsDirs.qvb) || '−y'}；v=E/B 使 qE 与 q(v×B) 等值反向，横向合力为零，所以横向速度不产生、轨迹保持直线——是二力抵消而非场消失。` },
        { q: '快粒子为什么偏转？方向由什么决定？', a: `v>E/B 时 qvB>qE 磁力占优，净力沿 q(v×B) 方向（本场景 ${(_vsDirs && _vsDirs.qvb) || '−y'}）；速度越大偏差越强。偏转方向由电荷符号与场取向共同决定，不是固定「向下」。` },
        { q: '慢粒子为什么向另一侧偏？', a: `v<E/B 时 qvB<qE，电力 qE 占优（本场景沿 ${(_vsDirs && _vsDirs.qe) || '+y'}），粒子向电力一侧弯。屏上偏转方向可反推速度快慢。` },
        { q: 'E 或 B 翻倍会怎样？', a: '选择速度 v=E/B 同步变化：E 翻倍则选择速度翻倍，B 翻倍则选择速度减半；方向仍需保持正交关系。' },
        { q: '换成负电荷结果变吗？', a: '电力与磁力都随 q 反号，但二者仍互相抵消，平衡速度不变；快慢粒子的偏转方向则整体反转。' },
      ],
    },
    complexChain: {
      law: '四阶段耦合装置链：凹槽机械能守恒过环 → 出轨碰撞传能 → 软弹簧大行程储能 → 光滑地面板块摩擦拖动',
      formula: 'mgh = 1/2mv² · N+mg = mv²/R · 1/2m₂v₂² = 1/2kx² + E_板 + Q_摩',
      chips: ['为什么降低释放高度小球会脱轨？', '把板块间摩擦 μ 改成 0.1 对比拖动变化', '把弹簧劲度系数减半看压缩量变化'],
    },
    track: {
      law: '竖直圆环凹槽轨道：光滑下滑机械能守恒，圆环最高点需单侧向心速度 v ≥ √(gR) 才不脱轨',
      formula: 'mgh = 1/2mv²  ·  N + mg = mv²/R',
      chips: ['为什么释放高度必须大于 2.5R？', '最高点速度刚好等于 √(gR) 时支持力是多少？', '慢放观察过环最高点贴合状态'],
    },
    rollingInertiaRace: {
      law: '刚体纯滚动与转动惯量分配：接触无滑时重力势能同时进入平动与转动，β=I/(mR²) 越小平动加速越快',
      formula: 'v=ωR  ·  a=g·sinθ/(1+β)  ·  t∝√(1+β)',
      chips: [
        { q: '为什么实心球比圆柱/薄环更快？', a: '纯滚动时 mgh=½mv²+½Iω² 且 v=ωR，所以 a=g·sinθ/(1+β)。实心球 β=2/5 最小，分给转动的能量比例最低，平动加速度最大；圆柱 β=1/2、薄环 β=1 更慢。' },
        { q: '这是光滑斜面质点滑动吗？', a: '不是。参赛体是有显式转动惯量的刚体，靠足够静摩擦在 Rapier 接触中真实滚动；解释器核验 v/(ωR)≈1。若摩擦不足产生滑滚，结果必须 fail，不能套用滑动斜面公式。' },
        { q: '质量和半径相同为什么还分先后？', a: '共同质量 m 与外半径 R 在 β=I/(mR²) 中相消，理想排序只由质量分布 β 决定；同行程时间 t∝√(1+β)。' },
        { q: '摩擦是不是越小越好？', a: '不是。纯滚动需要静摩擦提供力矩，需求 μmin=β/(1+β)·tanθ。摩擦低于需求会打滑；在本实验理想化中滚动阻力和空气阻力为零。' },
      ],
    },
    incline: {
      law: '斜面受力分解：重力沿斜面向下的分力与滑动摩擦力共同决定加速度',
      formula: 'a = g(sinθ - μcosθ)  ·  N = mgcosθ',
      chips: ['推导斜面加速度公式', '把摩擦系数改成 0.25 会怎样？', '慢放看下滑加速过程'],
    },
    pendulum: {
      law: '单摆与约束圆周：重力切向分力提供回复力，绳拉力指向圆心提供向心力',
      formula: 'T = 2π√(L/g)  ·  F_合 = mv²/L',
      chips: ['为什么周期与摆球质量无关？', '重力减小到 1.6 会怎样？', '慢放观察最低点速度极值'],
    },
    spring: {
      law: idealSpringOscillator(d)?'胡克定律与简谐振动：轴向回复力与位移成正比且反向':'胡克弹力取决于本弹簧形变；其他约束和外力须单独分析。',
      formula: idealSpringOscillator(d)?'F = -kx  ·  T = 2π√(m/k)':'F = -kx',
      chips: idealSpringOscillator(d)?['如何找弹簧振子的平衡位置？', '劲度系数翻倍周期怎么变？', '慢放看最大形变折返瞬间']:[],
    },
    momentum: {
      law: '系统动量守恒：碰撞瞬间内力远大于外力，动量矢量和保持不变；e=1 时动能同时守恒',
      formula: 'm1·v1 + m2·v2 = m1·v1\' + m2·v2\'',
      chips: ['什么时候碰后两球会交换速度？', '如果恢复系数降为 0.5 会怎样？', '慢放特写看碰撞瞬间'],
    },
    atwood: {
      law: '轻绳连接体：两物块加速度大小相等，联立隔离法可求加速度与绳张力',
      formula: 'a = (m1-m2)g/(m1+m2)  ·  T = 2m1m2g/(m1+m2)',
      chips: ['绳子里的张力为什么小于重球重力？', '两边质量相等会怎样？', '慢放观察双球联动轨迹'],
    },
    projectile: {
      law: '运动的合成与分解：水平方向不受力保持匀速直线运动，竖直方向只受重力做匀变速运动',
      formula: 'x = vx·t  ·  y = vy·t - 1/2gt²',
      chips: ['为什么水平速度和下落时间无关？', '换到月球重力 1.62 射程怎么变？', '跟随抛出物观察全轨迹'],
    },
    celestial: {
      law: '万有引力与开普勒定律：引力提供向心力，面积速度守恒且周期平方与半长轴立方成正比',
      formula: 'F = GMm/r²  ·  T² / a³ = 4π² / GM',
      chips: ['近地点为什么比远地点速度更快？', '机械能和角动量都守恒吗？', '慢放观察轨道加速与减速'],
    },
    rotation: {
      law: '定轴转动与角动量守恒：无外力矩时，转动惯量减小会引起角速度成比例增大',
      formula: 'L = Iω = const  ·  Ek = 1/2Iω²',
      chips: ['转动惯量变化如何影响转速？', '外力矩为零时机械能守恒吗？', '慢放观察旋转状态变化'],
    },
    gyroscopePrecession: {
      law: '定点刚体角动量与重力矩进动：高速自转时重力矩改变角动量方向，形成水平进动而不是直接倒下',
      formula: 'τ = r×mg  ·  dL/dt = τ  ·  Ω ≈ mgr/(I_sω_s)',
      chips: [
        { q: '为什么陀螺转得快反而进动慢？', a: '快旋时 L≈I_sω_s。重力矩大小近似 mgr 固定，dL/dt=τ 要改变更大的角动量方向，所需角速度 Ω=τ/L 反而更小；这就是 Ω≈mgr/(I_sω_s) 的反比关系。' },
        { q: '重力矩为什么不直接把轴掀倒？', a: '当自转角动量很大时，重力矩主要垂直于 L，微小时间内改变的是 L 的方向；于是轴绕竖直方向进动。若 ω_s 很低或为零，快进动近似失效，同一三维方程会表现为倒下/大章动。' },
        { q: '这是完整接触陀螺吗？', a: '不是。本实验台明确采用固定支点降阶三维刚体通道：理想无摩擦球窝/轴承、无接触、无阻尼。它逐步积分 Euler 方程并披露章动/能量漂移，不把 Rapier 接触或理论曲线伪装成物理。' },
        { q: '怎样验证进动不是动画？', a: '把 g、m、r、I_s 或 ω_s 改掉重跑：测量到的方位角斜率必须按 Ω≈mgr/(I_sω_s) 方向变化；ω_s→0 时解释必须失败而不是继续给出稳定进动。' },
      ],
    },
    leverTorque: {
      law: '杠杆力矩与刚体定轴转动：平衡要求对同一支点的合外力矩为零，非零净力矩按转动定律产生角加速度',
      formula: 'ΣM = Σ(r×F)  ·  α = ΣM/I  ·  I = I梁 + Σ(mr²+I块)',
      chips: [
        { q: '为什么右台质量位置不变却会转动？', a: '力臂不是相对梁中心，而是相对真实支点。右台支点向 +x 偏移 0.22m 后，梁与质量块质心整体位于支点一侧，重力矩不再相消，所以 α=τ/I。' },
        { q: '左台为什么不是被脚本锁住？', a: '左台梁和三个质量块都是动态刚体，靠 Rapier revolute/fixed joint 求解；它们仍会产生微小数值残量。解释器用真实角速度/转角采样检查近零扰动，而不是播放静止画面。' },
        { q: '固定 joint 是作弊粘图吗？', a: '不是。fixed joint 是 Rapier 冲量约束，逐步消除梁与质量块间全部相对自由度；质量块有真实质量/惯量并参与净力矩。视觉位置由刚体状态同步，约束残差会造成可测量误差。' },
        { q: '怎样破坏平衡做负向验证？', a: '移动支点座、改 revolute anchor2 或改任一质量块质量/位置，ΣM 都会改变；解释器会重新从场景文档逐项计算 τ 与 I，不会沿用预置答案。' },
      ],
    },
    compoundPendulum: {
      law: '刚体复摆与平行轴定理：支点位置同时改变 I_p 与回复力矩臂 d，质量可约去但质量分布不可忽略',
      formula: 'I_p = I_c + md²  ·  T = 2π√(I_p/(mgd))',
      chips: [
        { q: '为什么 d=L/4 的杆周期更短？', a: '均匀杆 I_c=mL²/12。d=L/2 时 I_p/(mgd)=(mL²/3)/(mgL/2)=2L/(3g)；d=L/4 时变成 7L/(12g)。后者等效摆长更短，因此本对照中 d=L/4 的周期更短。' },
        { q: '质量不是可以约去吗，为什么质量分布还重要？', a: 'T 公式里 m 确实约去；但 I_c=mL²/12 中的 L² 几何分布留下来。若错误地把杆当质点单摆，就会丢失 I_c/md² 这一项。' },
        { q: '支点移到质心会怎样？', a: 'd→0 时重力对支点的回复力矩趋零，杆不再做稳定复摆；T 公式发散，不能硬套有限周期。实验台的解释器会把这种配置明确判为不支持或失败。' },
        { q: '怎样验证不是脚本动画？', a: '改重力 g、杆长 L 或 revolute anchor2 的支点位置，真实 Rapier 铰链动力学给出的周期必须同步改变；解释器只测质心轨迹角过零，不写角度。' },
      ],
    },
    plankFriction: {
      law: '板块叠放恒力模型：先比较外力与临界相对滑动拉力 F_临 = μmg(1+m/M)，超过临界值时两体发生相对滑动，各自按隔离体牛顿第二定律加速',
      formula: 'f = μmg  ·  F_临 = μmg(1+m/M)  ·  a₁ = (F-μmg)/m  ·  a₂ = μmg/M',
      chips: ['为什么拉力大于 F_临 时木板加速度反而不再随 F 增大？', '把动摩擦因数 μ 增大，物块和木板的加速度会怎么变？', '如果把拉力改施在长木板上，临界拉力会变化吗？'],
    },
    conveyor: {
      law: '传送带轻放模型：物块先受滑动摩擦做匀加速运动（a = μg），达到带速后摩擦力归零随带匀速',
      formula: 'a = μg  ·  t_1 = v_带/(μg)  ·  Δx = v_带²/(2μg)  ·  Q = ½mv_带²',
      chips: ['为什么共速后摩擦力变为零？', '增大动摩擦因数 μ 会改变摩擦生热 Q 吗？', '如果传送带更短会发生什么？'],
    },
    doubleRodEM: {
      law: '双杆电磁感应耦合：恒力拉动主杆产生速度差 Δv=v₁-v₂，感应电动势 ε=BLΔv 与安培力 F_A=B²L²Δv/R 使 a₁ 减小、a₂ 增大，最终共加速度 a∞=F/(m₁+m₂) 且 Δv∞、I∞ 恒定',
      formula: 'ε = BL(v₁-v₂)  ·  a∞ = F/(m₁+m₂)  ·  I∞ = Fm₂/[BL(m₁+m₂)]  ·  W_F = ΔK + Q',
      chips: ['为什么最终两杆不是共速，而是保持恒定速度差？', '把磁场 B 增大一倍，稳定速度差 Δv∞ 和稳定电流 I∞ 如何变化？', '外力做的功为什么大于两杆总动能增量？'],
    },
    flywheelBrake: {
      law: '飞轮恒定力矩制动：库仑摩擦制动钳产生恒定阻力矩 τ_f = μNR_b，飞轮匀角减速 α = -τ_f/I，角速度线性衰减至零并停后静止不反转',
      formula: 'τ_f = μNR_b  ·  I = ½mR²  ·  α = -τ_f/I  ·  t_stop = Iω₀/τ_f  ·  Δθ = ½ω₀t_stop',
      chips: ['把正压力 N 加倍，停转时间 t_stop 和总转角 Δθ 如何变化？', '为什么飞轮停下后不会在制动力矩下反向旋转？', '摩擦制动消耗的动能 W 与初动能 ½Iω₀² 有什么关系？'],
    },
    torsionPendulum: {
      law: '扭摆简谐振动：线性扭簧提供恢复力矩 τ = -κ(θ - θ₀)，角频率 ω = √(κ/I)，周期 T = 2π√(I/κ)',
      formula: 'τ = -κ(θ - θ₀)  ·  I = ½mR²  ·  T = 2π√(I/κ)  ·  α₀ = κθ₀/I',
      chips: ['把扭簧刚度 κ 加倍，周期 T 会怎么变？', '把圆盘质量或半径增大，周期为什么变长？', '为什么说小角范围内周期与振幅无关？'],
    },
    turntableDrop: {
      law: '转盘落物角动量转移：系统对竖直轴外力矩为零，总角动量守恒，摩擦生热使机械能减少',
      formula: 'I_0 ω_0 = (I_0 + m r_f² + I_self) ω_f  ·  ΔK < 0',
      chips: ['为什么转盘最终会变慢？', '落物距轴更远时 ω_f 怎么变？', '摩擦过程中机械能损失去哪了？'],
    },
    hinge: {
      law: '刚体定轴摆动（复摆）：重力矩产生角加速度，能量在势能与转动动能间转换',
      formula: 'τ = Iα = -mgd·sinθ  ·  T ≈ 2π√(I/mgd)',
      chips: ['复摆和单摆的周期公式差在哪？', '最高点和最低点哪处角速度最大？', '慢放观察摆动全过程'],
    },
    liquid: {
      law: '阿基米德浮力与沉浮条件：浸入液体的排开体积决定浮力，与重力比较决定加速方向',
      formula: 'F浮 = ρ_液 · g · V_排',
      chips: ['为什么物体密度大于液体就下沉？', '到达液面附近为什么会来回阻尼振荡？', '慢放观察浸没与浮力变化'],
    },
    freefall: {
      law: '自由落体与竖直运动：忽略空气阻力时所有物体下落的重力加速度均为 g，与质量无关',
      formula: 'v = gt  ·  h = 1/2gt²',
      chips: ['为什么轻重不同的球同时落地？', '着地瞬间动能全部怎么来的？', '慢放特写观察落地瞬间'],
    },
  };
  const slope = teachingSlopeRelease(d);
  let info = slope ? {
    law: '斜面木块先判断静摩擦够不够，再判断是否会下滑。',
    formula: 'f_s ≤ μ_s N，N = mg cosθ',
    chips: [{q:'为什么木块静止？',a:'如果静摩擦足够，重力沿斜面向下的分力与静摩擦抵消；支持力抵消重力垂直斜面的分力，合力接近零。木块不是固定体。'}],
  } : MAP[fam] || {
    law: `当前场景共有 ${dyn.length} 个运动物体，可点击「AI 边演边讲」或直接提问探讨其中受力与能量变化`,
    formula: 'ΣF = ma  ·  ΔEk + ΔEp = W_其他',
    chips: [`分析「${firstDyn}」受力情况`, '有哪些能量转化过程？', '慢放观察关键瞬间'],
  };
  // 探测屏是质谱“屏证”叙事/导师追问的结构前提。删除或关闭 detector 后，
  // 右栏导师同样只能给无屏理论边界，不能继续诱导学生问“落点/亮斑”。
  if (fam === 'electromagnetic/massSpectrometer') {
    const msLayout = findMassSpectrometerLayout({ entities: d.entities || [] }, { enabledOnly: false });
    if (msLayout && !(msLayout.activeDetectors || []).length) {
      info = {
        law: '无屏质谱边界：理论半径仍可讨论，但没有启用探测屏就没有命中证据账',
        formula: 'qvB=mv²/r；r=mv/(|q|B)（仅理论边界）',
        chips: [
          { q: '没有探测屏还能比较质量吗？', a: '只能比较 qvB=mv²/r 的理论半径趋势，不能宣称已用屏证分辨同位素；解释器缺少 detector 命中账时必须 unsupported 或负向收官。' },
          { q: '为什么导师不再提示屏上亮斑？', a: '亮斑不是轨迹动画，而是有限探测屏的真实碰撞记录。探测屏缺失/关闭后该证据源不存在，教学文案必须同步降级。' },
          { q: '恢复探测屏后怎样验证质量比？', a: '重新放入并启用有限探测屏，只有返回命中屏内的真实碰撞才构成读数；入口穿越屏外不应误记。' },
        ],
      };
    }
  }
  return {
    family: fam || 'general',
    text: (plan && plan.goal) ? `${d.name || '物理实验'}：${plan.goal}` : `${d.name || '当前实验'}：导师已就绪，点击「AI 边演边讲」同步运镜解析，或随时在下方提问调参`,
    law: info.law,
    formula: info.formula,
    chips: info.chips,
    teaching: null,
  };
}

function renderTutorChips(items, isStarter = false) {
  const box = $('tutorChips');
  if (!box) return;
  box.innerHTML = '';
  for (const label of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tutor-chip';
    b.textContent = label;
    b.onclick = () => {
      if (isStarter) {
        $('agentTextReq').value = label;
        parseTextQuestion();
      } else {
        askAiTutor(label);
      }
    };
    box.appendChild(b);
  }
}

function clipTutorText(txt, maxLen = 128) {
  const s = String(txt || '').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + '…' : s;
}

// 右栏导师区只保留摘要与控制；完整答复/分步推导 transcript 由讲台承载。
function renderTutorHistory(pendingQ = null) {
  const box = $('tutorReply');
  const clr = $('btnTutorClear');
  if (!box) return;
  if (clr) clr.style.display = tutorHistory.length ? 'inline-flex' : 'none';
  if (!tutorHistory.length && !pendingQ) {
    box.innerHTML = '';
    box.style.display = 'none';
    return;
  }
  box.style.display = 'flex';
  box.innerHTML = '';
  const dyn = (doc && doc.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic');
  const fallbackTarget = dyn[0] ? dyn[0].name : '';

  tutorHistory.forEach((turn, idx) => {
    const isLast = !pendingQ && idx === tutorHistory.length - 1;
    const card = document.createElement('div');
    card.className = 'tutor-turn' + (isLast ? ' is-latest' : '');

    const qEl = document.createElement('div');
    qEl.className = 'tr-q';
    qEl.textContent = '问：' + turn.q;
    card.appendChild(qEl);

    if (Array.isArray(turn.metrics) && turn.metrics.length) {
      const mRow = document.createElement('div');
      mRow.className = 'tr-metrics';
      for (const mTxt of turn.metrics.slice(0, 4)) {
        const tag = document.createElement('span');
        tag.className = 'tr-metric';
        renderSubLineEl(tag, mTxt);
        mRow.appendChild(tag);
      }
      card.appendChild(mRow);
    }

    const aEl = document.createElement('div');
    aEl.className = 'tr-ans tr-summary';
    aEl.textContent = clipTutorText(turn.a, isLast ? 132 : 88);
    card.appendChild(aEl);

    const hint = document.createElement('div');
    hint.className = 'tr-podium-hint';
    const bits = [];
    if (turn.steps && turn.steps.length) bits.push(`分步推导 ${turn.steps.length} 步`);
    if (turn.formula) bits.push('公式');
    hint.textContent = (bits.length ? bits.join(' · ') + ' · ' : '') + '完整 transcript 在讲解台';
    card.appendChild(hint);

    if (turn.takeaway) {
      const tEl = document.createElement('div');
      tEl.className = 'tr-tk';
      tEl.textContent = '核心考点：' + turn.takeaway;
      card.appendChild(tEl);
    }

    if (isLast) appendEntityProbeBar(card);

    const acts = Array.isArray(turn.actNotes) ? turn.actNotes.filter(Boolean) : [];
    const pinPayload = turn.callout || (fallbackTarget ? {
      targetName: fallbackTarget,
      title: '导师聚焦解读',
      formula: turn.formula || '',
      note: turn.takeaway || (turn.a || '').slice(0, 36),
    } : null);

    const actBar = document.createElement('div');
    actBar.className = 'tr-acts';
    for (const note of acts) {
      const chip = document.createElement('span');
      chip.className = 'tr-act';
      chip.textContent = chrOk() + ' ' + note;
      actBar.appendChild(chip);
    }
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'tr-pin-btn';
    openBtn.textContent = '讲台读全文';
    openBtn.onclick = () => openPodium();
    actBar.appendChild(openBtn);
    if (pinPayload) {
      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'tr-pin-btn';
      pinBtn.textContent = '在3D舞台标出';
      pinBtn.onclick = () => {
        const ok = applyTutorCallout(pinPayload, true);
        if (ok) toast('已将导师讲解标定到 3D 物体上');
      };
      actBar.appendChild(pinBtn);
    }
    card.appendChild(actBar);

    if (isLast && Array.isArray(turn.followups) && turn.followups.length) {
      const fBox = document.createElement('div');
      fBox.className = 'tr-followups';
      for (const fq of turn.followups.slice(0, 3)) {
        const fTxt = String(fq || '').trim();
        if (!fTxt) continue;
        const fc = document.createElement('button');
        fc.type = 'button';
        fc.className = 'tr-fchip';
        fc.textContent = '追问 · ' + fTxt;
        fc.onclick = () => askAiTutor(fTxt);
        fBox.appendChild(fc);
      }
      if (fBox.children.length) card.appendChild(fBox);
    }

    box.appendChild(card);
  });

  if (pendingQ) {
    const pCard = document.createElement('div');
    pCard.className = 'tutor-turn is-latest';
    const qEl = document.createElement('div');
    qEl.className = 'tr-q';
    qEl.textContent = '问：' + pendingQ;
    const waitEl = document.createElement('div');
    waitEl.className = 'hint';
    waitEl.innerHTML = '导师正在结合实时遥测与多轮语境推导<span class="spinner"></span>';
    pCard.append(qEl, waitEl);
    box.appendChild(pCard);
  }

  box.scrollTop = box.scrollHeight;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderTutorReply(question, res, actionNotes = [], metrics = [], {autoPodium=true} = {}) {
  const actList = Array.isArray(actionNotes) ? actionNotes : (actionNotes ? [actionNotes] : []);
  tutorHistory.push({
    q: question,
    a: String(res.answer || ''),
    steps: Array.isArray(res.steps)
      ? [...new Set(res.steps.map((s) => String(s || '').trim()).filter(Boolean))].slice(0, 6)
      : [],
    formula: String(res.formula || ''),
    takeaway: String(res.takeaway || ''),
    callout: (res.callout && typeof res.callout === 'object') ? res.callout : null,
    followups: Array.isArray(res.followups) ? res.followups.filter(Boolean).map(String) : [],
    actNotes: actList,
    metrics: Array.isArray(metrics) ? metrics : [],
  });
  if (tutorHistory.length > 16) tutorHistory.shift();
  renderTutorHistory();
  syncPodium({ auto: autoPodium }); // 只读问答留在侧栏，不自动改变舞台尺寸。
}

function activateSceneTutor(d, opts = {}) {
  const dyn = (d && d.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic');
  const lawEl = $('tutorLaw');
  const demoBtn = $('btnAiDemo');
  if (!dyn.length) {
    armTeaching(null, { silent: true });   // 删除/fixed 化掉最后动态体也是结构性改文档：旧导演链必须同步作废
    sceneLawCache = null;
    if (lawEl) lawEl.style.display = 'none';
    if (demoBtn) demoBtn.style.display = 'none';
    if (!opts.preserveReply) clearTutorHistory();
    renderTutorChips(['30° 光滑斜面下滑 2kg 小球', '两球弹性正碰动量守恒', '绳长 1m 单摆小角度周期'], true);
    if (!agentPlanApplied && d === doc) setAgentStage('idle', d.entities.length
      ? '可继续添加运动部件，或提交新的题目'
      : '场景为空：描述或上传物理题截图，或点击上方快速生成实验', { passive: true });
    syncSolverEmpty();
    syncPodium();
    return;
  }
  const planForBrief = opts.keepPlan && agentPlan ? agentPlan : null;
  const prof = sceneTutorProfile(d, planForBrief);
  sceneLawCache = { law: prof.law || '', formula: prof.formula || '' };   // O-003：讲台公式带同源复用
  if (lawEl) {
    lawEl.style.display = 'block';
    lawEl.innerHTML = '';
    const d1 = document.createElement('div');
    d1.textContent = prof.law;
    lawEl.appendChild(d1);
    if (prof.formula) {
      const d2 = document.createElement('div');
      d2.className = 'tl-f';
      renderFormulaEl(d2, prof.formula);
      lawEl.appendChild(d2);
    }
  }
  syncSolverEmpty();
  if (demoBtn) demoBtn.style.display = prof.family==='fixedEndSpring'?'none':'inline-flex';
  renderTutorChips(prof.chips, false);
  if (!opts.preserveReply) clearTutorHistory();
  else if (tutorHistory.length) renderTutorHistory();
  if ((!planForBrief && !agentPlanApplied) || opts.forceSynth) {
    // provenance 与结构叙事分开：手工/删改后的文档绝不再冒认 presetId，
    // 但电磁导演脚本本身会重算 layout/issues；因此可按 sceneFamily 选同一结构解释器。
    // 删除 detector 的质谱由此得到“探测证据缺失/负向收官”，而不是退回只会讲落地/最高点的通用卡。
    const structuralPresetKey = currentPresetId || ({
      'electromagnetic/massSpectrometer': 'massSpectrometer',
      'electromagnetic/velocitySelector': 'velocitySelector',
      'electromagnetic/cyclotron': 'cyclotron',
      'electromagnetic/rutherfordScattering': 'rutherfordScatteringLab',
      'electromagnetic/capacitorDeflection': 'capacitorDeflectionLab',
      'electromagnetic/particleCollision': 'particleCollisionLab',
      'electromagnetic/magneticMirror': 'magneticMirrorLab',
      'electromagnetic/helicalMotion': 'helicalMotionLab',
      'electromagnetic/exbDrift': 'exbDriftLab',
    })[prof.family] || null;
    const presetTips = structuralPresetKey ? presetDirectorScript(structuralPresetKey, d) : null;
    const synthSig = teachingDocSignature(d);
    const cachedTips = opts.forceSynth ? cachedTeachingSynthesis(synthSig) : null;
    const synthPlan = {
      questionType: prof.family,
      goal: d.name || '物理过程探究',
      observations: [prof.law],
      // 缓存只按完全相同的 teach-affecting 文档签名命中；否则仍按当前 doc 结构重算，
      // 绝不会把另一个质量/场/几何下的 canonical 数字卡复活。
      teaching: cachedTips || presetTips || prof.teaching || buildFallbackTeaching({ questionType: prof.family, goal: d.name || '', observations: [prof.law] }, d),
    };
    armTeaching(synthPlan, { silent: !!opts.silent });
    if (d === doc) setAgentStage('ready', prof.text, { passive: true });
  }
  syncPodium();
}

function startAiGuidedDemo() {
  setCopilotSeg('direct');
  if (mode === 'run' && !paused) {
    pauseToggle();
    toast('已暂停 AI 演示，可随时点「运行」或再点一次继续');
    return;
  }
  const dyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic');
  if (!dyn.length) { toast('请先载入示例或让 AI 构建物理实验'); return; }
  if (mode !== 'edit' || runtime.simT > 0.05) resetSim(true);
  viewport.clearUserCamOverride();
  aiCamDirectOn = true;
  if (!teachArmed.length) activateSceneTutor(doc, { silent: true, keepPlan: !!agentPlanApplied, preserveReply: true });
  play();
  toast('AI 边演边讲已启动：关键节点将自动特写运镜与公式标注');
}

function captureLiveMetricsSnapshot() {
  const out = [];
  const g = Math.abs(doc.gravity ?? -9.81);
  out.push(`t=${runtime.simT.toFixed(2)}s`);
  out.push(`g=${+g.toFixed(2)} m/s²`);
  const dyn = (doc.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic');
  let best = null;
  for (const e of dyn) {
    const t = runtime.telemetry(e.id);
    if (!t) continue;
    if (!best || t.speed > best.speed) best = { name: e.name || e.type, speed: t.speed, height: t.height };
  }
  if (best && (mode === 'run' || runtime.simT > 0.02 || best.speed > 0.01)) {
    out.push(`${best.name} |v|=${best.speed.toFixed(2)} m/s`);
  }
  if (dyn.length && (mode === 'run' || runtime.simT > 0.02)) {
    const en = runtime.energyTotals();
    out.push(`Ek=${en.ke.toFixed(2)}J · Ep=${en.pe.toFixed(2)}J`);
  }
  if (baselineRun) {
    out.push(`对照基准 v_max=${baselineRun.maxV.toFixed(2)} m/s`);
  }
  return out;
}

function buildSceneSummaryForTutor() {
  const g = Math.abs(doc.gravity ?? -9.81);
  const stateTag = mode === 'edit' ? '未运行(初态)' : (paused ? '运行中(已暂停)' : '实时运行中');
  const ents = doc.entities.slice(0, 14).map((e) => {
    const ph = e.physics || {};
    const ps = e.params || {};
    const bits = [e.name || e.type, `type=${e.type}`, `body=${ph.body || 'none'}`];
    if (ph.mass != null) bits.push(`m=${ph.mass}kg`);
    if (ph.restitution != null) bits.push(`e=${ph.restitution}`);
    if (ph.friction != null && ph.friction > 0) bits.push(`mu=${ph.friction}`);
    if (ph.linvel && ph.linvel.some((x) => Math.abs(x) > 0.01)) bits.push(`v0=[${ph.linvel.map((n) => +n.toFixed(2)).join(',')}]`);
    if (ps.length != null) bits.push(`L=${ps.length}m`);
    if (ps.stiffness != null) bits.push(`k=${ps.stiffness}N/m`);
    if (ps.damping != null) bits.push(`c=${ps.damping}`);
    if (e.type === 'ramp' && ps.length > 0 && ps.height != null) {
      bits.push(`theta=${(Math.atan2(ps.height, ps.length) * 180 / Math.PI).toFixed(1)}deg`);
    } else if (ps.angleDeg != null) {
      bits.push(`theta=${ps.angleDeg}deg`);
    }
    if (ph.body === 'dynamic' && (mode === 'run' || runtime.simT > 0.01)) {
      const tel = runtime.telemetry(e.id);
      if (tel) {
        bits.push(`实时pos=[${tel.pos.map((n) => n.toFixed(2)).join(',')}]`);
        bits.push(`|v|=${tel.speed.toFixed(2)}m/s`);
        bits.push(`ke=${tel.keTrans.toFixed(2)}J`);
      }
    }
    return bits.join(' ');
  });
  const lines = [
    `实验：${doc.name || '物理实验'}，运行态=${stateTag}，倍率=${timeScale}x，g=${g}m/s²，t=${runtime.simT.toFixed(2)}s`,
    `叠加层：矢量=${vectorsOn ? '开' : '关'} 受力=${forcesOn ? '开' : '关'} 分解=${viewport.decompose ? '开' : '关'} 轨迹=${trailsOn ? '开' : '关'} 频闪=${strobeOn ? '开' : '关'} 曲线=${curvesOn ? curveMode : '关'} 守恒条=${consOn ? '开' : '关'}`,
    '物体清单与实时遥测：\n- ' + ents.join('\n- '),
  ];
  if (mode === 'run' || runtime.simT > 0.02) {
    const en = runtime.energyTotals();
    lines.push(`系统能量：KE=${en.ke.toFixed(3)}J, PE=${en.pe.toFixed(3)}J, 总E=${en.e.toFixed(3)}J，本轮峰值 v_max=${_runPeak.maxV.toFixed(2)}m/s`);
  }
  if (runtime.collisionReports.length) {
    const rep = runtime.collisionReports[runtime.collisionReports.length - 1];
    const pNames = (rep.pair || []).map((id) => {
      const oe = getEntity(doc, id);
      return oe ? (oe.name || oe.type) : id;
    }).join(' vs ');
    lines.push(`最近碰撞：t=${rep.t.toFixed(2)}s (${pNames}) KE: ${rep.keBefore.toFixed(2)}J -> ${rep.keAfter.toFixed(2)}J`);
  }
  if (baselineRun) {
    lines.push(`对比基准：「${baselineRun.label}」峰值 v=${baselineRun.maxV.toFixed(2)}m/s (t=${baselineRun.simT.toFixed(2)}s)`);
  }
  return lines.join('\n');
}

function applyTutorCallout(callout, focusDirect = true) {
  if (!callout || typeof callout !== 'object') return false;
  const dyn = (doc.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic');
  const tName = String(callout.targetName || '').trim();
  const matched = tName ? resolveFocusEntity(tName) : null;
  const tEnt = (matched && matched.type !== 'ground' ? matched : null) || dyn[0] || (doc.entities || [])[0];
  if (!tEnt) return false;
  const tp = worldPosOfEnt(tEnt);
  const tTel = tEnt.physics && tEnt.physics.body === 'dynamic' ? runtime.telemetry(tEnt.id) : null;
  const isMovingRun = mode === 'run' && !paused && tTel && tTel.speed > 0.25;
  const sysPair = dyn.length >= 2 && (!matched || /(系统|总动量|总动能|机械能|两球|双体)/.test(`${callout.title || ''}${callout.note || ''}`));
  const tipObj = {
    moment: 'peak',
    shot: sysPair ? 'pair' : (isMovingRun ? 'follow' : 'closeup'),
    focus: tEnt.name || tName || '',
    title: String(callout.title || `${tEnt.name || '物体'} · 现场标定`).slice(0, 18),
    formula: String(callout.formula || ''),
    note: String(callout.note || ''),
  };
  tipObj.sub = callout.sub ? String(callout.sub) : '';
  const meta = directCameraForTip(tipObj, tp, [tEnt.id], !!focusDirect);
  showTeachCard(tipObj, meta, 6800);
  return true;
}

function applyTutorOverlays(cfg) {
  if (!cfg || typeof cfg !== 'object') return [];
  const notes = [];
  if (typeof cfg.vectors === 'boolean') { setVectors(cfg.vectors); notes.push((cfg.vectors ? '开启' : '关闭') + '速度矢量'); }
  if (typeof cfg.forces === 'boolean') { setForces(cfg.forces); notes.push((cfg.forces ? '开启' : '关闭') + '受力箭头'); }
  if (typeof cfg.decompose === 'boolean') {
    if (cfg.decompose && !forcesOn) setForces(true);
    viewport.setForceDecompose(cfg.decompose);
    if ($('btnDecompose')) $('btnDecompose').classList.toggle('hot', cfg.decompose);
    updateVecLegend();
    notes.push((cfg.decompose ? '开启' : '关闭') + '正交分解');
  }
  if (typeof cfg.strobe === 'boolean') { setStrobe(cfg.strobe); notes.push((cfg.strobe ? '开启' : '关闭') + '频闪残影'); }
  if (typeof cfg.trails === 'boolean') { setTrails(cfg.trails); notes.push((cfg.trails ? '开启' : '关闭') + '轨迹'); }
  if (typeof cfg.curves === 'boolean') { setCurves(cfg.curves); notes.push((cfg.curves ? '开启' : '关闭') + '实时曲线'); }
  if (cfg.curveMode === 'energy' || cfg.curveMode === 'motion') {
    if (!curvesOn) setCurves(true);
    setCurveMode(cfg.curveMode);
    notes.push(cfg.curveMode === 'energy' ? '切至能量曲线' : '切至运动曲线');
  }
  if (typeof cfg.cons === 'boolean') { setCons(cfg.cons); notes.push((cfg.cons ? '开启' : '关闭') + '守恒读数'); }
  return notes;
}

function reseatBodiesOnRamp(rampEnt) {
  if (!rampEnt || !rampEnt.params) return;
  const L = rampEnt.params.length || 2.0;
  const H = rampEnt.params.height || 0.8;
  const th = Math.atan2(H, L);
  const rx = rampEnt.transform.pos[0];
  const ry = rampEnt.transform.pos[1];
  for (const e of doc.entities) {
    if (!e.physics || e.physics.body !== 'dynamic') continue;
    const dx = e.transform.pos[0];
    if (dx < rx - L / 2 - 0.1 || dx > rx + L / 2 + 0.1) continue;
    const u = Math.max(0, Math.min(1, (dx - (rx - L / 2)) / L));
    const surfY = ry + H * (1 - u);
    const halfH = e.params.radius != null ? e.params.radius : ((e.params.height ?? e.params.sy ?? 0.3) * 0.5);
    e.transform.pos[1] = +(surfY + halfH / Math.cos(th) + 0.012).toFixed(3);
    if (e.type === 'box' && e.transform.rot) e.transform.rot[2] = +(-th).toFixed(4);
  }
}

function runTutorAction(act) {
  if (!act || !act.type) return '';
  if (act.type === 'play') { play(); return '已开始运行仿真'; }
  if (act.type === 'pause') { if (mode === 'run' && !paused) pauseToggle(); return '已暂停仿真'; }
  if (act.type === 'reset') { resetSim(true); return '已重置回到初始态'; }
  if (act.type === 'demo') {
    if (mode === 'run' && !paused) {
      aiCamDirectOn = true;
      return 'AI 导演运镜已接入当前演示';
    }
    startAiGuidedDemo();
    return '已启动 AI 边演边讲导演模式';
  }
  if (act.type === 'slowmo') {
    resetSim(true);
    aiCamDirectOn = true;
    setSpeed(0.25);
    viewport.clearUserCamOverride();
    if (!teachArmed.length) activateSceneTutor(doc, { silent: true, keepPlan: !!agentPlanApplied, preserveReply: true });
    play();
    return '已开启 0.25x 慢放，正在播放关键细节';
  }
  if (act.type === 'setOverlays') {
    const notes = applyTutorOverlays(act);
    return notes.length ? ('已' + notes.join('、')) : '';
  }
  if (act.type === 'contrast') {
    if (runtime.simT > 0.05 || _varTrack.size) {
      captureBaselineRun();
      if (!trailsOn) setTrails(true);
      if (mode !== 'edit') resetSim(true);
      if (baselineRun && act.label) { baselineRun.label = String(act.label).slice(0, 20); renderVariantCompare(); }
      return '已将上一轮轨迹保存为灰虚线对照基准';
    }
    if (!trailsOn) setTrails(true);
    return '已开启轨迹记录以便下次运行对比';
  }
  if (act.type === 'closeup') {
    const tEnt = resolveFocusEntity(act.targetName || '');
    if (tEnt) {
      const tp = worldPosOfEnt(tEnt);
      if (tp) viewport.directFrame(tp, Math.max(1.85, estEntSpan(tEnt) * 2.9 + 1.15));
      return `镜头已拉近特写「${tEnt.name || tEnt.type}」`;
    }
    return '';
  }
  if (act.type === 'setParam') {
    const pName = act.param;
    const val = Number(act.value);
    if (!Number.isFinite(val)) return '';
    const P_UNIT = { stiffness: 'N/m', mass: 'kg', angleDeg: '°', gravity: 'm/s²', length: 'm' };
    const P_CN = { stiffness: 'k', mass: 'm', friction: 'μ', restitution: 'e', angleDeg: 'θ', gravity: 'g', length: 'L', damping: 'c' };
    _customVariantLabel = `${P_CN[pName] || pName}=${val}${P_UNIT[pName] ? ' ' + P_UNIT[pName] : ''}`;
    if (mode !== 'edit') {
      if (!baselineRun && (runtime.simT > 0.1 || _varTrack.size)) {
        captureBaselineRun();
        if (!trailsOn) setTrails(true);
      }
      resetSim(true);
    }
    renderVariantCompare();
    if (pName === 'gravity') {
      const g = Math.min(50, Math.max(0, Math.abs(val)));
      recordCorrection('gravity', doc.gravity, -g);
      doc.gravity = -g;
      rebuildAll();
      commitChange('AI导师调整重力');
      activateSceneTutor(doc, { silent: true, keepPlan: !!agentPlanApplied, preserveReply: true });
      return act.label || `已将重力加速度设为 ${g} m/s²，可点击运行对比`;
    }
    const dyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic');
    let target = resolveFocusEntity(act.targetName || '') || dyn[0];
    if (pName === 'stiffness' || pName === 'length') {
      target = doc.entities.find((e) => (pName === 'stiffness' ? e.type === 'spring' : (e.type === 'rope' || e.type === 'rod'))) || target;
    } else if (pName === 'angleDeg') {
      target = doc.entities.find((e) => e.type === 'ramp') || target;
    }
    if (!target) return '';
    if (pName === 'mass' && val > 0 && val <= 1000) target.physics.mass = val;
    else if (pName === 'friction' && val >= 0 && val <= 2) {
      const pairEnts = doc.entities.filter((e) => e.physics && e.physics.frictionPair);
      if (pairEnts.length && (target.physics?.frictionPair || /板块|木板|滑块/.test(String(act.label || act.targetName || '')))) {
        for (const pe of pairEnts) pe.physics.frictionPairMu = val;
      } else {
        target.physics.friction = val;
      }
    }
    else if (pName === 'restitution' && val >= 0 && val <= 1) target.physics.restitution = val;
    else if (pName === 'stiffness' && val > 0 && val <= 10000) target.params.stiffness = val;
    else if (pName === 'damping' && val >= 0 && val <= 20) {
      target.physics.linearDamping = val;
      if (target.params && target.type === 'spring') target.params.damping = val;
    } else if (pName === 'length' && val >= 0.1 && val <= 20) target.params.length = val;
    else if (pName === 'angleDeg' && target.type === 'ramp' && val >= 1 && val <= 80) {
      const rampComp = registry.getComponent('ramp');
      if (rampComp && rampComp.applySpecial) rampComp.applySpecial(target.params, 'angle', val);
      else target.params.height = +(Math.tan(val * Math.PI / 180) * target.params.length).toFixed(4);
      reseatBodiesOnRamp(target);
    } else if (pName === 'speed' && val >= -50 && val <= 50) {
      const lv = target.physics.linvel || [0, 0, 0];
      const mag = Math.hypot(lv[0], lv[1], lv[2]);
      if (mag > 0.01) {
        const s = val / mag;
        target.physics.linvel = [+(lv[0] * s).toFixed(3), +(lv[1] * s).toFixed(3), +(lv[2] * s).toFixed(3)];
      } else {
        target.physics.linvel = [val, 0, 0];
      }
    } else {
      return '';
    }
    rebuildAll();
    commitChange(`AI导师调整${target.name || pName}`);
    activateSceneTutor(doc, { silent: true, keepPlan: !!agentPlanApplied, preserveReply: true });
    return act.label || `已更新「${target.name || target.type}」参数，已重置初态供对比运行`;
  }
  return '';
}

function runTutorActions(data) {
  const list = [];
  if (Array.isArray(data.actions)) list.push(...data.actions);
  else if (data.action) list.push(data.action);
  const notes = [];
  for (const act of list.slice(0, 5)) {
    try {
      const n = runTutorAction(act);
      if (n && !notes.includes(n)) notes.push(n);
    } catch (e) {
      console.warn('tutor action skipped:', e && e.message ? e.message : e);
    }
  }
  if (data.callout && typeof data.callout === 'object') {
    try {
      const hasCamAct = list.some((a) => a && (a.type === 'slowmo' || a.type === 'demo'));
      applyTutorCallout(data.callout, !hasCamAct);
    } catch (e) {
      console.warn('tutor callout skipped:', e && e.message ? e.message : e);
    }
  }
  return notes;
}

function detectOverlayCfg(q) {
  const turnOn = !/关闭|隐藏/.test(q);
  const cfg = { type: 'setOverlays' };
  let hit = false;
  if (/分解|正交/.test(q)) { cfg.decompose = turnOn; cfg.forces = turnOn; hit = true; }
  else if (/受力/.test(q)) { cfg.forces = turnOn; hit = true; }
  if (/矢量|速度箭头/.test(q)) { cfg.vectors = turnOn; hit = true; }
  if (/频闪/.test(q)) { cfg.strobe = turnOn; hit = true; }
  if (/轨迹/.test(q)) { cfg.trails = turnOn; hit = true; }
  if (/能量图|能量曲线/.test(q)) { cfg.curves = turnOn; if (turnOn) cfg.curveMode = 'energy'; hit = true; }
  else if (/曲线/.test(q)) { cfg.curves = turnOn; hit = true; }
  if (/守恒/.test(q)) { cfg.cons = turnOn; hit = true; }
  return hit ? cfg : null;
}


// Mentioning the name of a parameter is not permission to edit it or change the camera.
function tutorActionRequested(question) {
  const t=String(question||'').normalize('NFKC').trim();
  if(/只(?:需)?(?:解释|讲解|推导|读数|回答)|(?:不要|别|不|无需|不用)(?:再)?(?:改动|修改|更改|调参|重置|移动|播放|运行|切换)|保持(?:实验|装置|画面|原样)(?:不变)?/u.test(t))return false;
  if(/^(?:请\s*)?(?:如果|假如|假设|要是|若)|(?:会怎样|会如何|会发生什么|会不会|有什么影响|会变成什么)[？?。.]?$/u.test(t))return false;
  const q=t.replace(/^(?:能不能|可以|能否|请|麻烦|帮我|先|只|仅|给我)[，,\s]*/u,'')
    .replace(/^(?:请|帮我|先|只|仅)[，,\s]*/u,'');
  return /^(?:把|将|改成|改为|设为|设置|调高|调低|调大|调小|增加|减少|提高|降低|切换|换成|关闭|隐藏|打开|开启|显示|开始|播放|运行|暂停|重置|继续|恢复(?:正常|播放|运行)|慢放|放慢|特写|边演边讲|导演模式|自动演示|演示一遍)/u.test(q)
    || /^(?:(?:左|右)车(?:的)?)?(?:质量|恢复系数|弹性系数|摩擦|倾角|初速|劲度)(?:减半|加倍|翻倍|改为|改成|调到|设为)/u.test(q);
}
function tutorObservation(q) {
  const reply=(answer,steps,formula,takeaway)=>({answer,steps,formula,takeaway,actions:[],callout:null,followups:[]});
  if(/单摆|摆长|摆幅|小角|摆角|周期/u.test(q)){
    const rows=pendulumAmplitudeModels(doc),got=rows.map(amplitudePendulumLive);
    if(rows.length===2){
      const txt=x=>x.map(v=>v.toFixed(3)).join(' / ')+' s';
      const obs=got.every(Boolean)?'左／右实测周期 '+txt(got.map(x=>x.period))+'。':'尚未测齐两摆周期。点运行，等待各自两次同向过最低点。';
      return reply(obs+'小角理论 '+txt(rows.map(r=>r.small))+'，有限摆幅的理论 '+txt(rows.map(r=>r.finite))+'。大角时 sinθ 小于 θ，实际回复力比小角式预测的弱，因此周期更长。',
        ['实测是各摆两次从同一方向经过最低点的间隔。','有限摆幅理论按初始摆角计算，不使用实测周期回填。'],
        '小角 T≈2π√(L/g)','同样摆长不表示任意摆幅下周期相同。');
    }
  }
  const c=classCartImpactState();
  if(c&&/质量/u.test(q))return reply('当前设备命名：'+c.rows.map(e=>e.name+' '+e.physics.mass+' kg').join('；')+'。这只是解释，没有改任何车。',
    ['相同初速下改一辆车的质量会改变碰前动量与两车碰后速度。画面左右可能随镜头反转，而车名不变。'],
    'pₓ = m左v左 + m右v右','想实际改一辆，明确说车名或按当前画面方向，再确认。');
  if(c&&/碰撞|正碰|恢复系数|动量|动能|速度|实测/u.test(q)){
    const p=classCartImpactSample(c);
    const n=v=>(v>.0005?'+':'')+v.toFixed(3);
    const actual=p?'这次 e='+p.e.toFixed(2)+'，t='+p.t.toFixed(3)+' s 真实接触：左／右车有向速度从 '+p.u.map(n).join(' / ')+' 变为 '+p.v.map(n).join(' / ')+' m/s。总动量 '+p.p.map(v=>v.toFixed(3)).join(' → ')+' kg·m/s；动能 '+p.k.map(v=>v.toFixed(4)).join(' → ')+' J。':
      '当前两车共同 e='+c.e.toFixed(2)+'，还没有这次接触的运行样本；下面是规律，不是已测结果。';
    return reply(actual,['两车之间的冲量等大反向；导轨沿 x 不施加外冲量，因此总水平动量守恒。',
      'e 规定相对分离速度与接近速度之比。e<1 时相对运动的动能减少，不等于系统失去动量。e=0 只说明碰后瞬时共速，并不等于永久粘住。'],
      "e = (v右 − v左)/(u左 − u右)",'同一装置可对照动量和动能，两者不是同一个守恒条件。');
  }
  const probes=doc.entities.filter(e=>e.type==='pressureProbe'&&e.params?.agentPressureProbes);
  if(probes.length===2&&/静压|压强|水压|表压|探头|测点|淡水|海水/u.test(q)){
    const rows=probes.map(e=>{
      const r=runtime.sensorReadings.get(e.id), tank=getEntity(doc,e.params.pressureTankId);
      if(!tank||r?.status!=='wet'||r.tankId!==tank.id)return e.name+'：当前没有本槽液体读数。';
      return tank.name+'探头：水面下 '+r.depth.toFixed(2)+' m，表压 '+r.gaugePa.toFixed(2)+' Pa。';
    });
    return reply('本机当前读数：'+rows.join(' '),['表压相对于各自水面零点，每个测点只按自己绑定的水槽、液体密度与深度计算。','同一 g 下，密度或深度增大都会增大表压；当两探头深度不同，不能只比较密度。'],
      'p表 = ρgh','不要把表压当成含大气压的绝压。');
  }
  if(hasPointChargePair()&&/电场|电势|场强|中点|同号|异号/u.test(q)){
    const p=runtime.sampleChargePairMidpoint();
    if(!p)return reply('当前两源没有构成可核对的中点读数。',[],'','没有把缺失读数当零。');
    const E=Math.hypot(...p.E), direction=E<1e-8?'相互抵消':p.E[0]>0?'沿 +x、指向右侧负源':'沿 −x、指向左侧负源';
    return reply('当前中点：电场 '+E.toFixed(2)+' N/C（'+direction+'），电势 '+p.V.toFixed(2)+' V（无穷远为零）。',
      [p.sameSign?'两个等量同号源离中点等远：电场大小相等、方向相反；两个正电势同号相加。':
        '两个等量异号源离中点等远：电势正负抵消；由正源发出、指向负源的两个电场同向相加。'],
      'E = E左 + E右；V = V左 + V右','电场是矢量，电势是标量。');
  }
  return null;
}

function fallbackTutorAnswer(question, d) {
  const slope=slopeTutorObservation(String(question||''),d);
  if(slope)return slope;
  const q = String(question || '').trim();
  const prof = sceneTutorProfile(d, agentPlanApplied ? agentPlan : null);
  const dyn = (d && d.entities || []).filter((e) => e.physics && e.physics.body === 'dynamic');
  const firstDyn = dyn[0];
  const ramp = (d && d.entities || []).find((e) => e.type === 'ramp');
  const spring = (d && d.entities || []).find((e) => e.type === 'spring');
  const hasPrevRun = runtime.simT > 0.05 || _varTrack.size > 0;
  const ovReq = detectOverlayCfg(q);
  const acting=tutorActionRequested(q);
  const hasParamCmd = /质量|摩擦|光滑|无摩擦|倾角|初速|弹性|恢复系数|劲度|月球|火星|木星|失重|微重力/.test(q);

  if (acting && /边演边讲|自动演示|导演模式|演示一遍/.test(q)) {
    const acts = ovReq ? [ovReq, { type: 'demo' }] : [{ type: 'demo' }];
    return {
      answer: '已为你启动 AI 导演模式，系统会在关键物理时刻自动切换镜头角度、暂停定格并在物体旁弹出公式推导卡片，方便逐步看懂力学因果。',
      steps: ['开场全景建立空间参考系，随后跟随运动主体', '撞击/转折点自动特写慢放或定格，代入实时参数计算', '结束后给出一句话总结考点并开放自由交互'],
      formula: prof.formula,
      takeaway: '边看运动边对照实时公式代入值，最容易建立物理直觉',
      callout: null,
      actions: acts,
      followups: ['打开受力分解看看矢量变化', '对比增大摩擦会发生什么'],
    };
  }

  if (acting && ovReq && !hasParamCmd && !/推导|公式|分析|原理/.test(q)) {
    const isDecomp = !!ovReq.decompose;
    return {
      answer: isDecomp
        ? '已开启受力箭头与正交分解显示！现在可以直观看到重力沿接触面与垂直法向的两个分力，以及摩擦力与支持力如何实时合成合力方向。'
        : '已为你切换对应的教学可视化图层，现在可以直接在画面与曲线中观察对应物理量的动态演变。',
      steps: isDecomp
        ? ['重力分出垂直斜面分量 G·cosθ 与沿斜面下滑分量 G·sinθ', '法向支持力 N 与 G·cosθ 平衡，保证物体不脱离斜面', '沿斜面向下的净合力 m·a 决定加速度大小与速度变化率']
        : ['观察矢量长度与方向随时间的实时比例变化', '若开启频闪残影，相邻残影间距越宽说明速率越快'],
      formula: isDecomp && ramp ? 'G_下滑 = m·g·sinθ ,  N = m·g·cosθ ,  f = μ·N' : prof.formula,
      takeaway: isDecomp ? '正交分解把斜向运动化简为一维合力问题' : '可视化图层帮你看见原本不可见的矢量与能量流动',
      callout: firstDyn ? {
        targetName: firstDyn.name,
        title: isDecomp ? '受力分解聚焦' : '实时状态追踪',
        formula: isDecomp ? 'ΣF = m·a' : prof.formula,
        note: isDecomp ? '观察紫色法向分力与橙色下滑分力矢量比例' : '关注当前主体速度与能量曲线同步变化',
      } : null,
      actions: [ovReq],
      followups: ['解释一下现在的加速度公式怎么推', '把倾角调大到 45° 对比效果'],
    };
  }

  if (acting && /慢放|特写|碰撞瞬间|放慢/.test(q)) {
    return {
      answer: '已为你切换至 0.25x 慢动作并开启速度矢量聚焦关键阶段。碰撞或受力突变瞬间过程极短，减速后可以清晰分辨速度交换、动量传递与能量瞬时转换。',
      steps: ['0.25x 时间尺将原本几十毫秒的接触过程放大四倍', '观察速度箭头在接触瞬间由旧物体向新物体的交接'],
      formula: prof.formula,
      takeaway: '慢放 + 矢量箭头能直观抓住瞬时冲量与峰值时刻',
      callout: firstDyn ? { targetName: firstDyn.name, title: '慢动作细节追踪', formula: prof.formula, note: '重点盯住速度箭头的突然转向或缩短' } : null,
      actions: [{ type: 'slowmo' }, ovReq || { type: 'setOverlays', vectors: true }],
      followups: ['碰撞前后动能为什么变化或不变？', '恢复正常速度再运行一次'],
    };
  }

  if (acting && /月球|火星|木星|失重|微重力/.test(q)) {
    const mapG = /月球/.test(q) ? [1.62, '月球表面'] : (/火星/.test(q) ? [3.72, '火星表面'] : (/木星/.test(q) ? [24.79, '木星重力环境'] : [0, '完全失重']));
    const acts = [];
    if (hasPrevRun) acts.push({ type: 'contrast', label: `地球 g=${Math.abs(doc.gravity ?? -9.81).toFixed(1)}` });
    acts.push({ type: 'setParam', targetName: '', param: 'gravity', value: mapG[0], label: `已将重力切换为${mapG[1]} (g=${mapG[0]} m/s²)` });
    acts.push(ovReq || { type: 'setOverlays', trails: true });
    return {
      answer: `已将环境重力切换为「${mapG[1]}」（g = ${mapG[0]} m/s²）。${mapG[0] === 0 ? '失重环境下重力不再提供下滑分力或回复分力，物体只按惯性保持原有状态或仅受弹力/绳力约束。' : '重力改变会成比例缩放沿斜面的下滑加速度及单摆回复力，可点击运行对照灰虚线原题轨迹！'}`,
      steps: ['控制物体质量、几何尺寸与初条件完全不变', `仅改变全局重力加速度 g -> ${mapG[0]} m/s²`, '点击运行即可看到与原地球环境下的轨迹/周期差异'],
      formula: prof.family === 'pendulum' ? 'T = 2·π·√(L/g)' : 'F_G = m·g ,  a ∝ g',
      takeaway: `重力变化不影响弹簧振子周期（看 k/m），但显著改变摆与斜面`,
      callout: null,
      actions: acts,
      followups: ['点击运行对比刚才的地球轨迹', '切回地球标准重力 9.81'],
    };
  }

  if (acting && hasParamCmd && dyn.length) {
    const acts = [];
    const tgt = /右|末/.test(q) ? dyn[dyn.length - 1] : dyn[0];
    if (hasPrevRun) acts.push({ type: 'contrast', label: '修改前对照' });
    if (/质量/.test(q)) {
      const m0 = tgt.physics.mass || 0.2;
      const m2 = /减半|一半/.test(q) ? +(m0 * 0.5).toFixed(3) : +(m0 * 2).toFixed(3);
      acts.push({ type: 'setParam', targetName: tgt.name, param: 'mass', value: m2, label: `已将「${tgt.name}」质量调整为 ${m2} kg` });
      if (ovReq) acts.push(ovReq);
      return {
        answer: `已将「${tgt.name}」质量从 ${m0} kg 调整为 ${m2} kg${hasPrevRun ? '，并自动保存了上一轮灰虚线对照基准' : ''}。点击运行即可观察惯性改变对运动、动量传递或加速度的影响！`,
        steps: [
          `改变物体质量：${m0} kg -> ${m2} kg（其余参数与初态保持严格一致）`,
          prof.family === 'incline' ? '斜面仅受重力和摩擦时 a = g(sinθ − μcosθ) 与质量 m 无关！' : '动量与能量重分配：质量比变化会显著改变速度交换与加速度大小',
          hasPrevRun ? '灰虚线保留了原参数轨迹，可运行做控制变量对比' : '点击「运行」或开启「矢量/曲线」查看规律验证',
        ],
        formula: prof.formula,
        takeaway: '控制变量对比：只改质量一个量，对比两次灰虚线轨迹是否重合',
        callout: { targetName: tgt.name, title: '质量已变更对比', formula: `m=${m2}kg`, note: '点击运行对比灰虚线原题基准轨迹' },
        actions: acts,
        followups: ['运行并打开速度曲线对比差异', '再把摩擦或重力也改一下看看'],
      };
    }
    if (/摩擦|光滑|无摩擦/.test(q)) {
      const mu0 = tgt.physics.friction ?? 0;
      const muNext = /光滑|无摩擦|归零|变小|减半/.test(q) ? 0 : (mu0 > 0 ? +(mu0 * 2).toFixed(2) : 0.35);
      acts.push({ type: 'setParam', targetName: tgt.name, param: 'friction', value: muNext, label: `摩擦系数调整为 μ=${muNext}` });
      acts.push(ovReq || { type: 'setOverlays', forces: true, decompose: true });
      return {
        answer: `已将滑动摩擦系数调整为 μ = ${muNext}。摩擦属于非保守力：${muNext === 0 ? '光滑表面消除能量耗散，总机械能守恒，加速更快！' : '增大摩擦将显著增加耗散功，使总机械能随位移线性下降并减缓加速！'}`,
        steps: [
          `修改接触摩擦因数：μ = ${mu0} -> ${muNext}`,
          '同步开启「受力分解」与矢量显示，直观对照阻力分量变化',
          '运行后可对比灰色基准轨迹与总机械能曲线斜率',
        ],
        formula: 'f = μ·N = μ·m·g·cosθ  ,  W_f = -f·s',
        takeaway: '摩擦力越大机械能损耗越陡，光滑时机械能严格守恒',
        callout: { targetName: tgt.name, title: `摩擦对比 μ=${muNext}`, formula: 'f = μ·N', note: '观察摩擦力方向与机械能损耗变化' },
        actions: acts,
        followups: ['打开能量曲线看耗散占比', '改回光滑 μ=0 对比末速率'],
      };
    }
    if (/倾角/.test(q) && ramp) {
      const th0 = +(Math.atan2(ramp.params.height, ramp.params.length) * 180 / Math.PI).toFixed(1);
      const mNum = q.match(/(\d+(?:\.\d+)?)\s*[°度]|(?:到|为|成|设|调|=)\s*(\d+(?:\.\d+)?)/);
      const thNext = mNum ? Number(mNum[1] || mNum[2]) : (th0 < 40 ? 45 : 25);
      acts.push({ type: 'setParam', targetName: ramp.name, param: 'angleDeg', value: thNext, label: `斜面倾角调整为 ${thNext}°` });
      acts.push(ovReq || { type: 'setOverlays', strobe: true, trails: true });
      return {
        answer: `已将斜面倾角由 ${th0}° 调整为 ${thNext}° 并重新定位滑块至斜坡表面。倾角增大使沿坡下滑分量 g·sinθ 增大而垂直正压力 g·cosθ 减小，整体下滑加速显著变陡！`,
        steps: [
          `改变几何倾角：${th0}° -> ${thNext}°（自动同步斜坡与滑块接触贴合）`,
          `理论净加速度随之变为 a = g·(sin${thNext}° − μ·cos${thNext}°)`,
          '已为你开启频闪摄影与轨迹，运行即可和灰虚线原坡度同屏对比',
        ],
        formula: 'a = g·(sinθ - μ·cosθ)',
        takeaway: '倾角越大 sinθ 增大且摩擦力 N∝cosθ 减小，双重促进加速',
        callout: { targetName: tgt.name, title: `新倾角 ${thNext}°`, formula: `θ=${thNext}°`, note: '观察灰虚线原轨道与新倾角下滑陡度差异' },
        actions: acts,
        followups: ['打开正交分解比较两个分力比例', '推导当前倾角下的加速度值'],
      };
    }
    if (/弹性|恢复系数/.test(q)) {
      const eNext = /非弹性|0\.5|半/.test(q) ? 0.5 : (/完全非弹性|e=0/.test(q) ? 0 : (/完全弹性|e=1/.test(q) ? 1 : 0.6));
      acts.push({ type: 'setParam', targetName: tgt.name, param: 'restitution', value: eNext, label: `恢复系数调整为 e=${eNext}` });
      acts.push(ovReq || { type: 'setOverlays', vectors: true, cons: true });
      return {
        answer: `已将恢复系数设为 e = ${eNext}。不论恢复系数怎么变，只要没有外力冲量，碰撞前后总动量依然严格守恒；但当 e < 1 时，系统总动能会按比例转化为热和内能！`,
        steps: [
          `调整恢复系数 e = ${eNext}（1=完全弹性无损，0=完全非弹性粘连）`,
          '碰后总动量 p_前 = p_后 保持严格不变',
          '观察碰撞前后的总动能读数差 ΔE_k 与速度矢量长度变化',
        ],
        formula: 'e = |v2\' - v1\'| / |u1 - u2|  ,  Σp = const',
        takeaway: '动量守恒看外合冲量为零，动能守恒才需要 e = 1',
        callout: { targetName: tgt.name, title: `恢复系数 e=${eNext}`, formula: `e = ${eNext}`, note: '观察碰后速度分散程度与能量守恒率' },
        actions: acts,
        followups: ['开启守恒读数看碰撞损耗', '改回 e=1 完全弹性对比'],
      };
    }
  }

  const wantsDerive = /推导|步骤|公式|原理|加速度|张力/.test(q);
  if (!wantsDerive && (/现在|此刻|当前|目前|多少|读数|测得/.test(q) || (runtime.simT > 0.1 && /速率|动能|能量|为什么/.test(q))) && firstDyn) {
    const tel = runtime.telemetry(firstDyn.id);
    const en = runtime.energyTotals();
    const rep = runtime.collisionReports[runtime.collisionReports.length - 1];
    const hasRan = runtime.simT > 0.02 || mode === 'run';
    if (hasRan && tel) {
      return {
        answer: `当前时刻 t = ${runtime.simT.toFixed(2)} s，「${firstDyn.name}」的实时速率为 ${tel.speed.toFixed(2)} m/s（高度 y = ${tel.height.toFixed(2)} m），此刻系统总动能为 ${en.ke.toFixed(2)} J、总势能为 ${en.pe.toFixed(2)} J，机械能合计 ${en.e.toFixed(2)} J。${rep ? `最近一次碰撞发生在 t=${rep.t.toFixed(2)}s，碰撞前后动能由 ${rep.keBefore.toFixed(2)} J 变为 ${rep.keAfter.toFixed(2)} J。` : ''}`,
        steps: [
          `实时读数采样时刻 t = ${runtime.simT.toFixed(2)} s（物理步长精准积分）`,
          `质心动能 E_k = 1/2·m·v^2 现值为 ${en.ke.toFixed(2)} J，势能与动能处于动态转化中`,
          rep ? `碰撞前后系统总能量保留率为 ${((rep.keAfter / Math.max(rep.keBefore, 1e-6)) * 100).toFixed(1)}%` : '可继续点击「运行」或打开下方「曲线」查看全过程变化斜率',
        ],
        formula: 'E_总 = E_k + E_p = 1/2·m·v^2 + m·g·h',
        takeaway: '实时读数精确反映当前能量在动能与势能间的分配比例',
        callout: {
          targetName: firstDyn.name,
          title: `t=${runtime.simT.toFixed(2)}s 实时读数`,
          formula: `|v|=${tel.speed.toFixed(2)}m/s  Ek=${tel.keTrans.toFixed(2)}J`,
          note: `质心高 ${tel.height.toFixed(2)}m · 系统总机械能 ${en.e.toFixed(2)}J`,
        },
        actions: [],
        followups: ['打开能量曲线看全程转化', '系统有没有发生非弹性损耗？'],
      };
    }
  }

  if (/为什么.*只弹|最右球|只动最后一个/.test(q)) {
    return {
      answer: '牛顿摆中每个钢球质量相等且恢复系数近似 e = 1。每对相邻钢球正碰时，动量守恒与动能守恒联立给出唯一解：入射球速度归零、被撞球完美继承全部速度，动量脉冲像接力棒一样穿透静止的中段钢球，最后只让最外端球飞出。',
      steps: ['碰撞瞬间系统水平外冲量可忽略，故总动量严格守恒', '完全弹性碰撞机械能零损耗，两方程联立唯一锁定 v1\'=0, v2\'=v1', '能量经中间静止球逐对无缝转交，直到最右端自由摆出'],
      formula: "v1' = 0 ,  v_n' = v1",
      takeaway: '动量守恒 + 机械能守恒共同锁定「等质量换速」结果',
      callout: firstDyn ? { targetName: dyn[dyn.length - 1].name, title: '等质量脉冲接力', formula: "v_右' ≈ v_左", note: '中间各球动量与速度近乎完整穿透传递到末端' } : null,
      actions: [{ type: 'setOverlays', vectors: true }],
      followups: ['把最左球质量加倍会怎样？', '开启 0.25x 慢放看碰撞瞬间'],
    };
  }

  if (/推导|步骤|公式|原理|受力|解析|分析|动量|动能/.test(q) && firstDyn) {
    if (prof.family === 'incline' && ramp) {
      const thRad = Math.atan2(ramp.params.height, ramp.params.length);
      const thDeg = +(thRad * 180 / Math.PI).toFixed(1);
      const g = Math.abs(doc.gravity ?? -9.81);
      const mu = firstDyn.physics.friction ?? ramp.physics.friction ?? 0;
      const a = g * (Math.sin(thRad) - mu * Math.cos(thRad));
      return {
        answer: `针对当前 ${thDeg}° 斜面场景（摩擦系数 μ=${mu}）：重力竖直向下，经正交分解后沿斜面向下分力推动「${firstDyn.name}」加速，同时垂直坡面分力与支持力抵消并决定摩擦力，理论净加速度约为 ${a.toFixed(2)} m/s²。`,
        steps: [
          `受力分解：沿斜面向下分力 G_x = m·g·sin(${thDeg}°)，垂直坡面 N = m·g·cos(${thDeg}°)` ,
          `动力学列式：合力 ΣF = m·g·sinθ - μ·m·g·cosθ = m·a，质量 m 两边约去`,
          `得出匀加速规律 a = ${a.toFixed(2)} m/s²，速率随位移满足 v^2 = 2·a·s`,
        ],
        formula: 'a = g·(sinθ - μ·cosθ)',
        takeaway: '斜面问题先做正交分解，注意质量 m 在纯重力和滑动摩擦下会消去',
        callout: {
          targetName: firstDyn.name,
          title: `${thDeg}° 斜面受力分解`,
          formula: `a = ${a.toFixed(2)} m/s^2`,
          note: '红色重力正交分解出下滑力与支持力分力，蓝绿色指示摩擦与支持力',
        },
        actions: [{ type: 'setOverlays', forces: true, decompose: true, vectors: true }],
        followups: ['增大摩擦做成对比轨迹看看', '打开频闪照相验证 1:3:5 位移比'],
      };
    }
    if (prof.family === 'atwood' && dyn.length >= 2) {
      const sorted = dyn.slice().sort((x, y) => (y.physics.mass || 1) - (x.physics.mass || 1));
      const m1 = sorted[0].physics.mass ?? 1;
      const m2 = sorted[1].physics.mass ?? 1;
      const g = Math.abs(doc.gravity ?? -9.81);
      const a = ((m1 - m2) * g) / (m1 + m2);
      const T = (2 * m1 * m2 * g) / (m1 + m2);
      return {
        answer: `针对当前阿特伍德机（重侧「${sorted[0].name}」m1=${m1} kg，轻侧「${sorted[1].name}」m2=${m2} kg，g=${g} m/s²）：重侧向下、轻侧向上具有相同大小的加速度 a = ${a.toFixed(2)} m/s²，轻绳各处张力相等且始终为 T = ${T.toFixed(2)} N（m2·g < T < m1·g）。`,
        steps: [
          `隔离重侧 m1=${m1} kg：m1·g - T = m1·a`,
          `隔离轻侧 m2=${m2} kg：T - m2·g = m2·a`,
          `两式相加消去张力：a = (m1 - m2)·g / (m1 + m2) = ${a.toFixed(2)} m/s^2`,
          `回代求绳张力：T = 2·m1·m2·g / (m1 + m2) = ${T.toFixed(2)} N`,
        ],
        formula: 'a = (m1 - m2)·g / (m1 + m2) ,  T = 2·m1·m2·g / (m1 + m2)',
        takeaway: '重侧失重(T<m1g)、轻侧超重(T>m2g)，张力由连接体共加速度联立决定',
        callout: {
          targetName: sorted[0].name,
          title: '受力隔离与张力解算',
          formula: `a=${a.toFixed(2)}m/s^2  T=${T.toFixed(2)}N`,
          note: `重侧向下加速度 ${a.toFixed(2)} m/s² · 绳张力 ${T.toFixed(2)} N`,
        },
        actions: [{ type: 'setOverlays', forces: true, vectors: true }],
        followups: ['切到月球重力 g=1.62 并保留轨迹对照刚才结果', '开启受力箭头对比张力与重力大小'],
      };
    }
    if (prof.family === 'momentum' && dyn.length >= 2) {
      const [bA, bB] = dyn;
      const m1 = bA.physics.mass ?? 1;
      const m2 = bB.physics.mass ?? 1;
      const u1 = (bA.physics.linvel || [0, 0, 0])[0];
      const u2 = (bB.physics.linvel || [0, 0, 0])[0];
      const e = Math.max(0, Math.min(1, ((bA.physics.restitution ?? 1) + (bB.physics.restitution ?? 1)) / 2));
      const v1 = ((m1 - e * m2) * u1 + (1 + e) * m2 * u2) / (m1 + m2);
      const v2 = ((m2 - e * m1) * u2 + (1 + e) * m1 * u1) / (m1 + m2);
      const rep = runtime.collisionReports[runtime.collisionReports.length - 1];
      return {
        answer: `两球在光滑水平面上水平方向不受外力，系统总动量 p = m1·u1 + m2·u2 严格守恒（${(m1 * u1 + m2 * u2).toFixed(2)} kg·m/s）。按恢复系数 e = ${e.toFixed(2)} 联立，碰后理论速率 v1' = ${v1.toFixed(2)} m/s、v2' = ${v2.toFixed(2)} m/s${rep ? `；实测碰撞瞬间动能由 ${rep.keBefore.toFixed(2)} J 变为 ${rep.keAfter.toFixed(2)} J（保留 ${((rep.keAfter / Math.max(rep.keBefore, 1e-6)) * 100).toFixed(1)}%）` : ''}。`,
        steps: [
          `动量守恒：m1·u1 + m2·u2 = m1·v1' + m2·v2' = ${(m1 * u1 + m2 * u2).toFixed(2)} kg·m/s`,
          `恢复系数定义：e = (v2' - v1') / (u1 - u2) = ${e.toFixed(2)}`,
          `联立求碰后速度：v1' = ${v1.toFixed(2)} m/s，v2' = ${v2.toFixed(2)} m/s`,
        ],
        formula: "m1·u1 + m2·u2 = m1·v1' + m2·v2' ,  e = (v2' - v1')/(u1 - u2)",
        takeaway: e >= 0.99 ? '完全弹性碰撞动量与动能双守恒' : '系统总动量严格守恒，但 e<1 时动能部分转化为内能',
        callout: {
          targetName: bB.name,
          title: `e=${e.toFixed(2)} 碰后守恒校验`,
          formula: `v1'=${v1.toFixed(2)}  v2'=${v2.toFixed(2)} m/s`,
          note: `总动量 ${(m1 * u1 + m2 * u2).toFixed(2)} kg·m/s 不变`,
        },
        actions: [{ type: 'setOverlays', vectors: true, cons: true }],
        followups: ['改成 e=1 完全弹性看看能量差', '打开能量曲线看碰撞瞬间阶跃'],
      };
    }
    return {
      answer: `${prof.law}。你可以通过画面中的矢量箭头与上方白板贴纸，对照关键节点瞬间理论式与实验测量值的吻合度。`,
      steps: [
        '明确研究对象与系统内外力边界，判断动量或机械能是否具备守恒条件',
        '列出主导当前阶段的控制方程（如牛顿第二定律或功能关系）',
        '结合实时速率、位置或能量曲线斜率验证理论预测是否一致',
      ],
      formula: prof.formula,
      takeaway: '先定性判定守恒与受力方向，再定量代入物理量校验',
      callout: { targetName: firstDyn.name, title: '主研究对象', formula: prof.formula, note: prof.law },
      actions: [{ type: 'setOverlays', vectors: true, forces: true }],
      followups: ['开启 AI 边演边讲逐步拆解', '运行并打开实时能量曲线'],
    };
  }

  return {
    answer: prof.law + '。你可以直接点开「受力 / 分解 / 频闪 / 能量曲线」，或者点下方引导追问继续改变条件做对照实验。',
    steps: firstDyn ? [
      `当前主研究物体为「${firstDyn.name}」（m = ${firstDyn.physics.mass ?? 1} kg）`,
      '点击「AI 边演边讲」可自动慢放并特写定格关键节点',
      '试试直接提问「把质量加倍对比」或「打开正交分解分析受力」',
    ] : [],
    formula: prof.formula,
    takeaway: '结合实时参数改动做对照实验，最能检验对物理规律的理解',
    callout: null,
    actions: [],
    followups: firstDyn ? ['分析该物体此刻的受力与推导步骤', '开启 AI 边演边讲演示一遍'] : [],
  };
}

async function askAiTutor(rawQ) {
  const question = String(rawQ || '').trim();
  if (!question || tutorBusy) return;
  setCopilotSeg('tutor');
  if(applyAgentBusy||verifyBusy||stagedPending){toast('等装置通过自查再问当前读数');return;}
  const acting=tutorActionRequested(question);
  const typedCartMass=/^(?:请|麻烦)?\s*(?:按|按照)(?:当前)?(?:画面|屏幕|世界(?:坐标)?)[,，、\s]*(?:只|仅)?(?:把|将)/u.test(question)&&
    !/只(?:需)?解释|不要修改|别修改/u.test(question);
  if((acting||typedCartMass)&&offerCartImpactMassEdit(question,true))return;
  const scopeCart=classCartImpactState()&&acting&&/恢复系数|弹性系数/u.test(question)
    ?{answer:'没有调整任何车。两车的共同恢复系数请在「审题建场」输入“只把两车之间的恢复系数改为0.25，其他不变”，核对并确认后再运行。',steps:[],actions:[],callout:null}:null;
  const local=scopeCart||slopeTutorObservation(question,doc)||(!acting?tutorObservation(question):null);
  if(local){
    if($('tutorModelBadge'))$('tutorModelBadge').textContent='本机物理读数';
    renderTutorReply(question,local,acting?runTutorActions(local):[],captureLiveMetricsSnapshot(),{autoPodium:acting});
    if($('tutorInput')?.value.trim()===question)$('tutorInput').value='';
    return;
  }
  const acceptReply=data=>{
    if(acting){
      const answer=data||fallbackTutorAnswer(question,doc);
      if(classCartImpactState()&&[answer.action,...(Array.isArray(answer.actions)?answer.actions:[])].some(a=>a?.type==='setParam'&&a.param==='mass'))
        return {answer:'没有修改两车。请明确告诉我哪一辆和质量（kg），核对所选的车后才按确认。',steps:[],actions:[],callout:null};
      return answer;
    }
    const blocked=!!data&&(data.action||data.actions?.length||
      /已(?:为你)?(?:将|把|改|调|重置|切换|开始|暂停|开启|关闭|添加|删除|移动)/u.test(data.answer));
    if(!data||blocked)data=fallbackTutorAnswer(question,doc);
    return {...data,answer:(blocked?'没有修改装置。':'')+data.answer,actions:[],action:null,callout:null};
  };
  if (acting && mode === 'run' && paused) {
    clearTimeout(_teachFreezeTimer);
    _teachHolding = false;
    clearTeachHoldChip();
  }
  tutorBusy = true;
  // O-004 导师航班令牌：回答针对提问那一刻的场景快照。换代后采纳=把旧场景的
  // play/reset/setParam 动作打进新场景（A-04 实锤）——fetch 即中止，响应/兜底一律不采纳。
  const epoch0 = sceneEpoch, ownerDoc=doc, ownerRevision=docEditRevision;
  const tutorAlive = () => sceneEpoch === epoch0 && doc===ownerDoc && docEditRevision===ownerRevision;
  const btn = $('btnTutorAsk');
  if (btn) { btn.disabled = true; btn.textContent = '推导中…'; }
  renderTutorHistory(question);
  const metrics = captureLiveMetricsSnapshot();
  const histPayload = tutorHistory.slice(-6).map((t) => ({ q: t.q, a: t.a }));
  const ac = new AbortController();
  registerEpochAborter(ac);
  const timer = setTimeout(() => ac.abort(), 60000);
  try {
    const activeTip = teachArmed.filter((t) => t.fired).slice(-1)[0];
    const explainStr = agentExplain && agentExplain.supported ? (agentExplain.summary || '') : '';
    const r = await fetch('/api/tutor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ac.signal,
      body: JSON.stringify({
        question,
        sceneSummary: buildSceneSummaryForTutor(),
        explainSummary: explainStr,
        activeTip: activeTip ? `${activeTip.title} (${activeTip.formula || ''})` : '',
        history: histPayload,
      }),
    });
    const j = await r.json().catch(() => null);
    // O-004：过期导师响应即刻丢弃——动作/回复/气泡都属于提问时的旧场景
    if (!tutorAlive()) { staleStats.tutorDrops++; return; }
    const proposed = (j && j.ok && j.tutor && j.tutor.answer) ? j.tutor : null;
    const data=acceptReply(proposed);
    if($('tutorModelBadge')){
      const model=proposed?.answer===data.answer&&j?.modelUsed?String(j.modelUsed).split('/').pop():null;
      $('tutorModelBadge').textContent=model?(j.elapsedMs?model+' · '+(j.elapsedMs/1000).toFixed(1)+'s':model):'本机说明';
    }
    const actNotes = acting?runTutorActions(data):[];
    renderTutorReply(question, data, actNotes, metrics,{autoPodium:acting});
    if ($('tutorInput') && $('tutorInput').value.trim() === question) $('tutorInput').value = '';
  } catch (err) {
    // O-004：换代中止的航班走这里——兜底动作（含 play/setParam！）同样是旧场景语义，绝不放行
    if (!tutorAlive()) { staleStats.tutorDrops++; return; }
    console.warn('tutor fallback:', err && err.message ? err.message : err);
    const fb = acceptReply(null);
    if($('tutorModelBadge'))$('tutorModelBadge').textContent='本机说明';
    const actNotes = acting?runTutorActions(fb):[];
    renderTutorReply(question, fb, actNotes, metrics,{autoPodium:acting});
    if ($('tutorInput') && $('tutorInput').value.trim() === question) $('tutorInput').value = '';
  } finally {
    clearTimeout(timer);
    unregisterEpochAborter(ac);
    tutorBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = '询问'; }
  }
}
function chrOk() { return String.fromCharCode(10003); }   // 对勾
function chrBad() { return String.fromCharCode(10007); }  // 叉

// ============ 拍照（getUserMedia → canvas 采帧） ============
let agentStream = null;

async function startCamera() {
  try {
    agentStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 } }, audio: false });
    $('camVideo').srcObject = agentStream;
    $('camWrap').style.display = 'block';
    $('dropZone').style.display = 'none';
    $('imgPrevWrap').style.display = 'none';
    setParseStatus('相机已开启，对准题目后点击"捕获此帧"');
  } catch (e) {
    setParseStatus('相机不可用: ' + (e.name === 'NotAllowedError' ? '权限被拒绝' : (e.name || e.message)), true);
  }
}

function stopCamera() {
  if (agentStream) {
    for (const t of agentStream.getTracks()) t.stop();
    agentStream = null;
  }
  $('camWrap').style.display = 'none';
}

function captureFrame() {
  const video = $('camVideo');
  if (!agentStream || !video.videoWidth) { setParseStatus('相机未就绪，请稍候', true); return; }
  const k = Math.min(1, 1400 / Math.max(video.videoWidth, video.videoHeight));
  const cv = document.createElement('canvas');
  cv.width = Math.round(video.videoWidth * k);
  cv.height = Math.round(video.videoHeight * k);
  cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
  setAgentImageFromCanvas(cv, '已捕获相机帧');
  setAgentStage('uploaded', '已拍照，可框选区域后解析');
}

// ============ 题目图片状态（原图 canvas + 归一化选区） ============
let agentImageCanvas = null;
let agentCrop = null;
let cropMode = false;
let cropDragStart = null;
let photoEvidenceRevision=0, photoDecodeTicket=0, photoRouteFlight=null, stagedPhotoReview=null;
function clearPhotoReviewCard(){ $('photoTextReview')?.remove(); }
function invalidatePhotoEvidence(){
  photoEvidenceRevision++; photoDecodeTicket++;
  clearPhotoReviewCard();
  if(stagedPhotoReview){
    $('btnStagedCanvas')?.remove(); stagedReviewRevision++; stagedPhotoReview=null;
  }
  if(photoRouteFlight&&_parseAbort===photoRouteFlight)cancelActiveParse();
  photoRouteFlight=null;
}

function setAgentImageFromCanvas(cv, note = '') {
  invalidatePhotoEvidence(); clearCurveForceCard();
  agentImageCanvas = cv;
  agentImageDataUrl = cv.toDataURL('image/jpeg', 0.85);
  recorder.setPip(agentImageDataUrl);   // R6-F5：原题图进录屏角标
  agentCrop = null;
  stopCamera();
  const ip = $('imgPrev');
  // UI-558：大图解码期给状态底，不白板
  ip.style.background = 'var(--inset)';
  ip.style.opacity = '0.55';
  ip.onload = () => { ip.style.background = ''; ip.style.opacity = ''; };
  ip.src = agentImageDataUrl;
  $('cropRect').style.display = 'none';
  $('cropHint').style.display = 'none';
  $('dropZone').style.display = 'none';
  $('camWrap').style.display = 'none';
  $('imgPrevWrap').style.display = 'block';
  setParseStatus((note || `图片就绪 ${cv.width}x${cv.height}`) + `（${cv.width}x${cv.height}），可框选区域后解析`);
}

function readQuestionImage(file) {
  invalidatePhotoEvidence(); clearCurveForceCard();
  const ticket=photoDecodeTicket;
  agentImageCanvas=null; agentImageDataUrl=null; agentCrop=null;
  $('imgPrev').removeAttribute('src'); $('imgPrevWrap').style.display='none';
  $('cropRect').style.display='none'; $('cropHint').style.display='none';
  setAgentStage('uploaded','读取当前题图'); setParseStatus('读取题图…',false,true);
  const fail=()=>{
    if(ticket!==photoDecodeTicket)return;
    setAgentStage('error','题图读取失败');setParseStatus('图片读取失败，请换一张',true);
  };
  const r = new FileReader();
  r.onerror=fail;
  r.onload = () => {
    if(ticket!==photoDecodeTicket)return;
    const img = new Image();
    img.onload = () => {
      if(ticket!==photoDecodeTicket)return;
      const k = Math.min(1, 1400 / Math.max(img.width, img.height));   // 降采样控请求体
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k);
      cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      setAgentImageFromCanvas(cv, `已上传 ${img.width}x${img.height}`);
      setAgentStage('uploaded', '图片已上传，可框选区域后解析');
    };
    img.onerror=fail;
    img.src = String(r.result);
  };
  r.readAsDataURL(file);
}

// 解析时真正发送的图：有选区则裁剪原图（质量不受显示压缩影响）
function croppedCanvas() {
  if (!agentCrop || !agentImageCanvas) return agentImageCanvas;
  const c = agentImageCanvas;
  const sx = Math.round(agentCrop.x * c.width), sy = Math.round(agentCrop.y * c.height);
  const sw = Math.max(8, Math.round(agentCrop.w * c.width)), sh = Math.max(8, Math.round(agentCrop.h * c.height));
  const cv = document.createElement('canvas');
  cv.width = sw; cv.height = sh;
  cv.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
  return cv;
}

function toggleCropMode() {
  if (!agentImageCanvas) { setParseStatus('请先上传或拍照', true); return; }
  cropMode = !cropMode;
  cropDragStart = null;
  $('imgCropWrap').style.cursor = cropMode ? 'crosshair' : '';
  $('btnCropMode').classList.toggle('hot', cropMode);
  setParseStatus(cropMode ? '框选模式：在图上拖拽框出题目区域' : '框选结束');
}

function clearCrop() {
  invalidatePhotoEvidence(); clearCurveForceCard();
  agentCrop = null;
  $('cropRect').style.display = 'none';
  $('cropHint').style.display = 'none';
  if(agentImageDataUrl)setParseStatus('已清除选区，可解析整张题图');
}

function bindCropEvents() {
  const wrap = $('imgCropWrap'), rect = $('cropRect'), img = $('imgPrev');
  wrap.addEventListener('pointerdown', (e) => {
    if (!cropMode) return;
    const r = img.getBoundingClientRect();
    invalidatePhotoEvidence(); clearCurveForceCard();
    cropDragStart = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => {
    if (!cropMode || !cropDragStart) return;
    const r = img.getBoundingClientRect();
    const cx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const cy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    agentCrop = {
      x: Math.min(cropDragStart.x, cx), y: Math.min(cropDragStart.y, cy),
      w: Math.abs(cx - cropDragStart.x), h: Math.abs(cy - cropDragStart.y),
    };
    rect.style.display = 'block';
    rect.style.left = (agentCrop.x * 100) + '%';
    rect.style.top = (agentCrop.y * 100) + '%';
    rect.style.width = (agentCrop.w * 100) + '%';
    rect.style.height = (agentCrop.h * 100) + '%';
  });
  window.addEventListener('pointerup', () => {
    if (!cropMode || !cropDragStart) return;
    cropDragStart = null;
    cropMode = false;
    wrap.style.cursor = '';
    $('btnCropMode').classList.remove('hot');
    if (agentCrop && agentCrop.w > 0.02 && agentCrop.h > 0.02) {
      $('cropHint').style.display = 'block';
      setParseStatus(`已框选区域 (${Math.round(agentCrop.w * 100)}x${Math.round(agentCrop.h * 100)}%)，点击"解析题目"只发送选区`);
    } else {
      clearCrop();
    }
  });
}

function setParseRecovery(kind = null) {
  const grp = $('parseStatusGrp');
  if (!grp) return;
  let bar = $('parseRecoveryBar');
  if (!kind) {
    if (bar) { bar.classList.remove('on'); bar.replaceChildren(); }
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'parseRecoveryBar';
    grp.appendChild(bar);
  }
  bar.replaceChildren();
  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'primary';
  retryBtn.dataset.action = 'parse-retry';
  retryBtn.textContent = '重试解析';
  retryBtn.onclick = () => { if (kind === 'image') parseQuestion(); else parseTextQuestion(); };
  const sampleBtn = document.createElement('button');
  sampleBtn.type = 'button';
  sampleBtn.dataset.action = 'parse-fallback-fixture';
  sampleBtn.textContent = '改用内置示例';
  sampleBtn.onclick = () => loadFixtureParse();
  bar.append(retryBtn, sampleBtn);
  bar.classList.add('on');
}
function setParseStatus(msg, isErr = false, busy = false, recovery = null) {
  $('parseStatusGrp').style.display = 'block';
  const el = $('parseStatus');
  el.textContent = (isErr ? chrBad() + ' ' : '') + msg;   // UI-561：错误加 ✗ 字形，不只靠颜色
  el.style.color = isErr ? 'var(--danger)' : 'var(--dim)';
  recorder.caption((isErr ? '✗ ' : '') + msg);   // R6-F5：Agent 状态进录屏字幕
  parseBusy = busy;   // 解析互斥（AG-72）：图片/文字/fixture 三通道任一进行中，其余禁点（防双计费）
  $('btnParse').disabled = busy;
  $('btnParseText').disabled = busy;
  $('btnFixtureParse').disabled = busy;
  setParseRecovery(isErr && !busy ? recovery : null);
}
let parseBusy = false;

// 拦截新计划时不把旧题简报、自查或放映脚本留在新题下面。旧画布保持不变。
let curveForceImageRevision = 0;
function clearCurveForceCard() {
  curveForceImageRevision++;
  hideCurveForceCard();
}
function hideCurveForceCard() {
  $('curveForceCard').hidden = true;
  $('curveForceQuestion').removeAttribute('src');
}
function clearQuestionEvidence() {
  clearPhotoReviewCard(); stagedPhotoReview=null; stagedSubmittedText=null;
  stagedReviewRevision++;
  $('btnStagedCanvas')?.remove();
  $('verifiedSupportRecovery')?.remove();
  hideCurveForceCard();
  agentPlan = null; agentPlanApplied = false; agentExplain = null;
  agentVerifyState = null; agentVerifyCtx = null; agentChanges = [];
  armTeaching(null, { silent: true }); clearPoePanel(); variantBase = null;
  for (const id of ['parseResultGrp', 'explainGrp', 'verifyGrp', 'variantGrp']) if ($(id)) $(id).style.display = 'none';
  const ig = $('inputGrp'); if (ig) ig.classList.remove('compact-locked');
  agentCorrections = []; agentPatchRounds = 0; agentOps.length = 0;
  clearTutorHistory();
  $('parseMeta').replaceChildren();
  $('assumpGrp').style.display = 'none';
}
function rejectUnbuildablePlan(reason) {
  clearQuestionEvidence();
  setAgentStage('error', '当前不能自动建场');
  setParseStatus(reason + '；已拒绝创建残缺装置。画布保留原场景，未创建本题。', true);
}

// 服务端解析结果采纳（图片/文字通道共用）：normalize → 渲染 → 变更预览
let stagedCanvas=null, stagedPending=null, stagedReviewRevision=0, stagedSubmittedText=null;
const STAGED_SEED_FIRST=true; // One provisional rebuild, with first ramp already present.
const stagedSpeed=.4;
const STAGED_CREST_MARGIN = .30; // upstream mount margin, not effective slide D
function stagedPaint(S) {
 const q=S.motion,p=q.p,t=S.t, y=.78;
 let xa=0,xb=p.gap+q.offset,ya=y,v=0,plateTravel=0,sample=null;
 if(t<q.t1){const d=.5*q.a*t*t;xa=(d-p.D)*Math.cos(p.theta);ya=y+(p.D-d)*Math.sin(p.theta);v=q.a*t;}
 else if(t<q.t2){xa=(t-q.t1)*q.v;v=q.v;}
 else if(t<q.t3){xa=p.gap+(t-q.t2)*q.u;xb=xa+q.offset;v=q.u;}
 else {
  if(!S.spring)S.spring=q.startSpring();
  const i=Math.min(Math.floor((t-q.t3)/q.dt),S.spring.length-1),z=S.spring[i];
  xa=p.gap+p.gap2+z.x;xb=xa+q.offset;v=z.v;
  sample=z;plateTravel=z.plateX;
  if(i===S.spring.length-1){S.done=true;paused=true;updateSimbarStatic();}
 }
 const contact=!!sample&&sample.totalImpulse>0;
 const key=S.ids;
 const support=stagedSupportPose(xa,p.theta,q.lengths.height+STAGED_CREST_MARGIN*Math.tan(p.theta));
 const incoming=runtime.binds.get(key.incoming)?.mesh;
 if(incoming){incoming.position.set(xa,support.centerY,0);incoming.rotation.z=support.angle;}
 runtime.binds.get(key.waiting)?.mesh?.position.set(xb,y,0);
 const coil=runtime.binds.get(key.spring)?.mesh;
 if(coil){
  const engageX=p.gap+p.gap2+q.offset;
  const platePose=stagedPlatePose(engageX+plateTravel,engageX,.2,p.springRest,contact);
  coil.position.set((platePose.back+platePose.wall)/2,y,0);
  coil.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(1,0,0));
  coil.scale.y=platePose.coilLength;
  let plate=coil.getObjectByName('staged-pressure-plate');
  if(!plate){
   plate=new THREE.Mesh(new THREE.BoxGeometry(.53,1,.64),new THREE.MeshStandardMaterial({color:0x28454e,roughness:.65,metalness:.16}));
   plate.name='staged-pressure-plate'; plate.castShadow=true; plate.receiveShadow=true;
   coil.add(plate);
  }
  // Coil's local +Y follows world +X. Compensate inherited axial scaling so
  // only the spring changes length, never the plate's visible thickness.
  plate.scale.y=platePose.thickness/platePose.coilLength;
  plate.position.y=-.5-.5*plate.scale.y;
 }
 const stage=t<q.t1?0:t<q.t2?1:!contact?2:S.done?4:3;
 if(S.events.at(-1)!==stage)S.events.push(stage);
 if(mode==='run'&&S.visibleEvent!==stage&&S.review===stagedReviewRevision&&!parseBusy){
  S.visibleEvent=stage;
  const lesson=['释放：沿粗坡下滑','入台：B 仍静止','两块已粘连，仍未碰到导向平板','组合块撞上平板，平板开始压簧','平板到达第一次最大压缩，停止'][stage];
  setAgentStage(stage===4?'built':'running',lesson);
  setParseStatus(lesson,false);
 }
 S.state={stage,xa,xb,ya,v,displayY:support.centerY,displayAngle:support.angle,springActive:contact,t,
  compression:plateTravel,contactGap:sample?.gap??(p.gap+p.gap2+q.offset-xb),plateAngle:sample?.angle??0,
  contactImpulse:sample?.impulse??0,accumulatedImpulse:sample?.totalImpulse??0,contactStep:sample?.step??null};
 viewport.markDirty();
}
function restoreStagedPrior(prior,draft=prior.draft) {
  stagedPending=null;stagedCanvas=null;
  applyDoc(prior.doc,'Agent：恢复建场前画布',{deferCommit:true,preserveTutor:true,presetId:prior.preset});
  if(prior.staged?.doc===prior.doc){stagedCanvas=prior.staged;stagedPaint(stagedCanvas);}
  if($('agentTextReq')&&draft!=null)$('agentTextReq').value=draft;
  if(prior.selection.length){selectEntity(prior.selection[0]);for(const id of prior.selection.slice(1))selectEntity(id,true);}
  viewport.snapToPose(prior.camera,prior.target);
}
function yieldStagedToNewQuestion() {
  const trial=stagedPending;
  if(!trial)return;
  stagedPending=null;
  if(trial.doc===doc&&trial.epoch===sceneEpoch&&trial.revision===docEditRevision&&trial.review===stagedReviewRevision)
    restoreStagedPrior(trial.prior,$('agentTextReq')?.value);
}
async function buildStagedCanvas(contract,button,review) {
  if(review!==stagedReviewRevision||stagedPending)return;
  button.disabled=true;
  const q=runStaged(RAPIER),d=createEmptyDoc('分段接触｜示意参数运行');
  d.meta.source='agent';d.meta.origin='受管混合动作契约；计算使用明确自选示意参数';
  d.meta.stagedContract=contract;d.meta.stagedExample=stagedExample;d.gravity=-q.p.g;
  const prior={doc,preset:currentPresetId,staged:stagedCanvas,draft:$('agentTextReq')?.value,
    selection:[...selectedIds],camera:viewport.camera.position.toArray(),target:viewport.controls.target.toArray()};
  const ids={},group=[];
  const labels={ramp:'粗斜坡',table:'光滑台面',incoming:'来块',waiting:'待撞块',spring:'延迟接通弹簧'};
  const make=(role,params,pos,rot=[0,0,0])=>{
    const m=contract.entities[role];
    const e=registry.createEntity(m.type,{name:labels[role]+' · '+m.id,source:'agent',params,physics:{body:'fixed',friction:role==='ramp'?q.p.mu:0},transform:{pos,rot}});
    ids[role]=e.id;addEntity(d,e);group.push(role);
  };
  const L=q.lengths.horizontal,H=q.lengths.height;
  const visualL=L+STAGED_CREST_MARGIN,visualH=H+STAGED_CREST_MARGIN*Math.tan(q.p.theta);
  const ramp=['ramp',{length:visualL,height:visualH,width:1.4},[-visualL/2,.6,0]];
  let row='准备',trial=null,cue=null;
  const owns=()=>trial&&stagedPending===trial&&doc===d&&sceneEpoch===trial.epoch&&docEditRevision===trial.revision&&stagedReviewRevision===trial.review;
  const verifyStageBinding=role=>{
    if(!runtime.binds.get(ids[role])?.mesh)throw Error('组件未绑定：'+role);
    const title='已放入：'+labels[role];
    const note=role==='spring'?'触到压板前，弹簧不接通。':'';
    if(cue)cue.show('entity',group.length,title,note,5);
    else setAgentStage('building',title);
  };
  const waitForNext=()=>cue?cue.wait(130):new Promise(r=>setTimeout(r,130));
  try {
    if(STAGED_SEED_FIRST){row='ramp';make(...ramp);}
    applyDoc(d,'Agent：建立分段接触场景',{deferCommit:true,preserveTutor:true});
    trial={doc:d,epoch:sceneEpoch,revision:docEditRevision,review:stagedReviewRevision,prior};
    stagedPending=trial;
    setAgentStage('building','装配分段装置');
    cue=makeClassroomBuildCue();
    const add=async (...args)=>{
      if(!owns())return false;
      row=args[0];make(...args);rebuildAll();
      verifyStageBinding(row);
      if(row!=='spring')await waitForNext();
      return owns();
    };
    if(STAGED_SEED_FIRST){
      verifyStageBinding('ramp');
      await waitForNext();
      if(!owns())return;
    } else if(!await add(...ramp))return;
    if(!await add('table',{sx:6,sy:.15,sz:1.4},[3,.525,0]))return;
    const atRest=stagedSupportPose(-L,q.p.theta,visualH);
    if(!await add('incoming',{sx:.4,sy:.36,sz:.55},[-L,atRest.centerY,0],[0,0,atRest.angle]))return;
    if(!await add('waiting',{sx:.4,sy:.36,sz:.55},[q.p.gap+q.offset,.78,0]))return;
    if(!await add('spring',{restLength:q.p.springRest,stiffness:q.p.k,damping:0},[3,.78,0]))return;
    if(!Object.values(ids).every(id=>runtime.binds.get(id)?.mesh))throw Error('原画布实体绑定不完整');
    stagedCanvas={doc:d,ids,group,motion:q,t:0,spring:null,done:false,events:[],review:trial.review};
    stagedPaint(stagedCanvas);
    viewport.flyToPose([2.8,3.6,6.2],[2,.7,0]);
    commitChange('Agent：确认分段装置的实体与运行契约');
    if($('agentTextReq'))$('agentTextReq').value=prior.draft;
    setAgentStage('built','五件已绑定，可播放');
    setParseStatus('示意参数：粗坡动摩擦 μ=0.15；弹簧 k=27 N/m，导向平板 0.12 kg。坡面／入台／粘连为解析动作；撞平板阶段由 Rapier 算真实接触，组合块没有挂簧。',false);
  } catch(e) {
    if(owns()||(!trial&&doc===d))restoreStagedPrior(prior);
    else if(trial||doc!==prior.doc)return; // the new document/teacher edit owns the screen
    setAgentStage('error','分段建场未通过，原画布保留');
    setParseStatus('分段建场失败（'+row+'）：'+e.message+'；已保留或恢复原画布。可重新提交题面。',true);
  } finally {
    cue?.close();
    if(stagedPending===trial)stagedPending=null;
  }
}
function stageReview(out, photoTextSource=null, submittedText=null){
 if(out.parse.joint||out.parse.attaches?.length){rejectUnbuildablePlan('分段接触装置不能预先添加挂簧或静态连接');return false;}
 let C;try{C=validateStaged(out.parse.stagedTrack);}catch(e){rejectUnbuildablePlan(e.message);return false;}
 const button=document.createElement('button');button.type='button';button.id='btnStagedCanvas';button.className='hot';button.textContent='确认在原画布建场（示意参数）';
 const review=stagedReviewRevision;
 stagedPhotoReview=photoTextSource;
 stagedSubmittedText=submittedText;
 button.onclick=()=>{
   if(submittedText!=null && !currentQuestionMatches(submittedText)) {
     supersedeAgentReview();
     setParseStatus('文字题面已改变，请重新审题；旧画布保留。',true);
     return;
   }
   if(photoTextSource&&(photoTextSource.revision!==photoEvidenceRevision||$('agentTextReq').value.trim()!==photoTextSource.text)){
     button.remove(); setParseStatus('题图或已确认转写已改变，请重新审题；旧画布保留。',true); return;
   }
   stagedPhotoReview=null; stagedSubmittedText=null; // The confirmed action now owns the build.
   buildStagedCanvas(C,button,review).catch(e=>{if(review===stagedReviewRevision)setParseStatus('分段执行器失败：'+e.message,true);});
 };
 setAgentStage('parsed','分段动作已校验');
 setParseStatus('原题符号：'+Object.values(C.symbols).join('、')+'。确认后使用独立示意参数（有 0.12 kg 导向平板），不把它当成原题答案；弹簧不会预接到物块。',false);
 $('parseStatus').append(document.createElement('br'),button);
 return false;
}
function offerPhotoTextReview(questionImage,draft=''){
  clearPhotoReviewCard();
  const rev=questionImage.photoRevision, epoch=sceneEpoch;
  const panel=document.createElement('section');panel.id='photoTextReview';panel.className='photo-text-review';
  const heading=document.createElement('strong');heading.textContent='对照题图，核对转写';
  const img=document.createElement('img');img.alt='当前送审题图或选区';img.src=questionImage.dataUrl;
  const note=document.createElement('p');
  note.textContent='这类装置不能只凭图片建场。请手动转写关键条件与动作顺序；跨页时补齐其余页，不根据示意图猜数。';
  const text=document.createElement('textarea');text.id='photoTextTranscript';text.rows=4;
  text.maxLength=$('agentTextReq').maxLength;text.placeholder='录入题图可核对的文字';text.value=draft;
  text.setAttribute('aria-label','人工核对的题面转写');
  const label=document.createElement('label');
  const check=document.createElement('input');check.id='photoTextVerified';check.type='checkbox';
  label.append(check,document.createTextNode(' 我已核对本图、物理条件和动作顺序'));
  const go=document.createElement('button');go.id='btnParseVerifiedPhotoText';go.type='button';go.className='hot';
  go.textContent='按已核对的文字审题';
  const update=()=>{go.disabled=!check.checked||!text.value.trim();};
  text.addEventListener('input',()=>{check.checked=false;update();});
  check.addEventListener('change',update);update();
  go.onclick=()=>{
    const verified=text.value.trim();
    if(panel!==$('photoTextReview')||rev!==photoEvidenceRevision||epoch!==sceneEpoch||parseBusy||!check.checked||!verified)return;
    $('agentTextReq').value=verified;
    clearPhotoReviewCard();
    parseTextQuestion(false,{revision:rev,text:verified,questionImage});
  };
  panel.append(heading,img,note,text,label,go);
  $('parseStatusGrp').appendChild(panel);
}
function dragTextConflict(text, plan) {
  const t=text.normalize('NFKC');
  const square=/(?:平方(?:空气)?阻力|阻力.{0,12}(?:速度平方|速度的平方)|F(?:[_ ]?drag|阻力)\s*=\s*[bc]\s*v\s*\^?\s*2\b)/iu.test(t);
  const linear=/(?:线性(?:空气)?阻力|阻力.{0,12}(?:与速度成正比)|F(?:[_ ]?drag|阻力)\s*=\s*b\s*v(?!\s*(?:\^|2)))/iu.test(t);
  if(square&&!/(?:忽略|不计|不讨论)\s*平方(?:空气)?阻力/iu.test(t))
    return '题面使用速度平方阻力，当前竖直落球建场不支持该阻力律，不能用线性阻尼或自由落体代替';
  if(!linear&&!plan.linearDrag)return null;
  if(!linear)return '题面未要求线性阻力，不能自行加上阻尼模型';
  if(!plan.linearDrag)return '题面要求线性阻力，返回却没有线性阻力参数，不能用自由落体代替';
  const b=t.match(/(?:\bb|系数)\s*[=＝]\s*(\d+(?:\.\d+)?)\s*kg\s*\/\s*s\b/iu);
  const m=t.match(/(?:\bm\s*[=＝]\s*|质量\s*)(\d+(?:\.\d+)?)\s*kg\b/iu);
  if(!b||!m)return '原题的质量或线性阻力系数未给数值。可保留符号推导；若要运行，请明确示意 m（kg）及 b（kg/s）';
  if(Math.abs(Number(b[1])-plan.linearDrag.bKgPerSec)>1e-9||Math.abs(Number(m[1])-plan.linearDrag.m)>1e-9)
    return '拟建质量或线性阻力系数 b 与题给不同；请核对 kg 与 kg/s 后再建场';
  return linearDragInitialConditionConflict(t,plan.linearDrag);
}

function requiresNonuniformMagneticField(text) {
  // Work from what the user submitted, not a model paraphrase or fixture title.
  const explicitField = /(?:非均匀|非匀强|不均匀)(?:的)?\s*(?:磁场|B\s*场)|磁场(?:强度|幅值|大小)?\s*(?:随|随着)\s*(?:空间|位置|坐标)|non[\s-]?uniform\s+(?:magnetic\s+field|B\s+field)/iu;
  const effective = text.normalize('NFKC')
    .replace(/(?:忽略|不计|不考虑|不讨论)\s*(?:空间)?(?:非均匀|非匀强|不均匀)(?:的)?\s*(?:磁场|B\s*场)(?:的影响|影响)?/giu, '')
    .replace(/(?:ignore|neglect)\s+(?:the\s+)?non[\s-]?uniform\s+magnetic\s+field/giu, '');
  return explicitField.test(effective);
}
const pressureBindingNotices = new WeakMap();
function adoptServerParse(out, questionImage = null, photoTextSource=null, submittedText=null) {
  clearQuestionEvidence();
  if (out?.parse && Object.hasOwn(out.parse,'stagedTrack')) {
    if(questionImage){
      rejectUnbuildablePlan('分段动作目前只由文字题面建场');
      offerPhotoTextReview(questionImage);return false;
    }
    return stageReview(out,photoTextSource,submittedText);
  }
  let n = normalizeParse(out.parse);
  if (n.ok && submittedText!=null && !questionImage && !photoTextSource && currentQuestionMatches(submittedText)) {
    const swap=pressurePairBindingReview(submittedText,n.plan);
    if(swap?.issue){
      if(!swap.refs||!agentStandalone){rejectUnbuildablePlan(swap.issue);return false;}
      // One local candidate may change only the two relation indices, never
      // names, givens, coordinates, units, or the already running world.
      const repaired=structuredClone(out.parse);
      repaired.pressureTankRefs=swap.refs;
      const checked=normalizeParse(repaired);
      const error=checked.plan?.unsupportedAutoBuild || (checked.errors?.length?checked.errors.join('；'):null) ||
        (checked.ok&&pressurePairSourceConflict(submittedText,checked.plan));
      if(!checked.ok||error){
        rejectUnbuildablePlan('本机复核了 1 次探头归属，仍无法建场：'+(error||swap.issue)+'。可把这只探头的水平位置明确写成「放在自己槽的水平中心，仍从其水面量深度」，再审题');
        return false;
      }
      n=checked;
      const notice='本机校正 1 次，仅改拟建探头绑定：'+swap.labels+'。未改题给坐标、深度或密度；请核对后建场';
      pressureBindingNotices.set(n.plan,notice);
      n.plan.assumptions=[notice,...n.plan.assumptions].slice(0,8);
    }
  }
  if (!n.ok) {
    // 阶段必须流转到出错：否则徽标永远停在「解析中」（噪声图/模型输出无实体实测卡死 150s+）
    setAgentStage('error', '解析失败');
    setParseStatus('解析结果无效：' + n.errors.join('; ') + '（可重试，或改用内置示例）', true, false, questionImage ? 'image' : 'text');
    return false;
  }
  if (questionImage && ['magneticMirror','uniformMagneticHelix'].includes(n.plan.emFamily)) {
    rejectUnbuildablePlan('这两种参数化磁场装置目前只接受完整的文字题面。');
    return false;
  }
  if (n.plan.unsupportedAutoBuild) {
    rejectUnbuildablePlan(n.plan.unsupportedAutoBuild);
    if (n.plan.qualitativeKind === 'horizontal-curve-force' && questionImage?.revision === curveForceImageRevision) {
      $('curveForceQuestion').src = questionImage.dataUrl;
      $('curveForceCard').hidden = false;
    }
    return false;
  }
  if (submittedText != null && n.plan.emFamily === 'uniformMagneticHelix') {
    if ($('agentTextReq').value.trim() !== submittedText) {
      rejectUnbuildablePlan('输入已变化，请按当前题目重新解析');
      return false;
    }
    if (requiresNonuniformMagneticField(submittedText)) {
      rejectUnbuildablePlan('题面要求空间非均匀磁场，但拟建装置是静态匀强磁场；不能用定值场代替。请重新核对场的空间分布');
      return false;
    }
  }
  if(submittedText!=null){
    const impact=classCartImpactReview(submittedText,n.plan);
    const cradle=cradleSpringReview(submittedText,n.plan);
    const throwReview=reviewComplementaryThrow(submittedText,n.plan);
    const rolling=rollingPairReview(submittedText,n.plan);
    const amplitude=pendulumAmplitudeReview(submittedText,n.plan);
    const issue=amplitude?.issue || (amplitude?.spec&&n.errors.length?'单摆方案含不能保真的字段：'+n.errors.join('；'):null) || impact?.issue || (impact?.spec&&n.errors.length?'小车方案含不能保真的字段：'+n.errors.join('；'):null) || classOrbitSourceConflict(submittedText,n.plan) || classLeverSourceConflict(submittedText,n.plan) || cartRecoilSourceConflict(submittedText,n.plan) || pointChargePairSourceConflict(submittedText,n.plan) || elevatorScaleSourceConflict(submittedText,n.plan) || buoyantCubeSourceConflict(submittedText,n.plan) || (n.plan.agentBuoyantCubes&&n.errors.length?'浮沉方案含无法保真的字段：'+n.errors.join('；'):null)
      || rolling?.issue || (rolling?.spec&&n.errors.length?'滚动方案含有无法保真的字段：'+n.errors.join('；'):null)
      || throwReview?.issue || rodPendulumPairSourceConflict(submittedText,n.plan) || pressurePairSourceConflict(submittedText,n.plan) || linearDragPairSourceConflict(submittedText,n.plan) || cradle?.issue || pulleySourceConflict(submittedText,n.plan)
      || (n.plan.physicalPendulumPair?null:rodPendulumSourceConflict(submittedText,n.plan)) || (n.plan.linearDragPair ? null : dragTextConflict(submittedText,n.plan));
    if((issue||n.plan.linearDrag||n.plan.physicalPendulum||n.plan.physicalPendulumPair)&&$('agentTextReq').value.trim()!==submittedText){
      rejectUnbuildablePlan('输入已变化，请按当前题目重新解析');
      return false;
    }
    if(issue){rejectUnbuildablePlan(issue);return false;}
    if(impact?.spec){
      n.plan.classCartImpact=impact.spec;
      n.plan.questionType=impact.spec.gates?'一维小车正碰 · 双光电门':'一维小车正碰';
      n.plan.goal='比较两车碰前、碰后速度、总动量及总动能';
      n.plan.assumptions=['小车按同宽刚体车身示意。沿水平光滑导轨只有 x 向平动，不锁 x、不预填速度；Rapier 根据两车接触解算前后读数。',...n.plan.assumptions].slice(0,8);
      if(impact.spec.gates){
        // Every new device is defined in the complete source. An old scene edit
        // must not silently become a replacement, even if the model proposes one.
        if(/当前场景|这个场景|上一个场景|原场景|维持原|不改原|保留现有/u.test(submittedText)){
          rejectUnbuildablePlan('这是完整双车双门新题；不把给当前装置加门变成替换整场。');return false;
        }
        agentStandalone=true;
        n.plan.assumptions=[...impact.spec.gates.map(g=>gateReviewLine(g,impact.spec)),...n.plan.assumptions].slice(0,8);
      }
    } else if(n.plan.cartPhotogateRefs||n.plan.entities.some(e=>e.type==='timer')){
      rejectUnbuildablePlan('这里的自动光电门只随完整同轨双车正碰文字新题创建。');return false;
    }
    if(amplitude?.spec){
      n.plan.amplitudePendulum=true;
      n.plan.questionType='单摆 · 摆幅与周期';
      n.plan.assumptions=['两球视为质点，轻绳摆长量到球心；无空气阻力。小角式只作参考，有限摆幅理论与运行读数另列。',...n.plan.assumptions].slice(0,8);
    }
    if(throwReview?.spec)n.plan.complementaryThrow=throwReview.spec;
    if(rolling?.spec){
      n.plan.rollingPair=rolling.spec;
      n.plan.assumptions=['仅比较坡上运动；分开的前后车道使用相同圆柱碰撞外形，薄环外缘使用显式理想环惯量。',...n.plan.assumptions].slice(0,8);
    }
    if(cradle) {
      n.plan.cradleSpring=cradle;
      n.plan.assumptions=[cradle.notice,...n.plan.assumptions];
    }
  }else if(n.plan.cartPhotogateRefs||n.plan.entities.some(e=>e.type==='timer')){
    rejectUnbuildablePlan('请用文字明确光电门编号、绑定小车和给定位置。');return false;
  }else if(n.plan.orbitCompare){
    rejectUnbuildablePlan('同一中心的轨道须用文字核对 G、μ、共同半径和两切向速度。');return false;
  }else if(n.plan.leverBalance){
    rejectUnbuildablePlan('自由杠杆须用文字明确中心、水平静止、两质量和左右臂。');return false;
  }else if(n.plan.cartRecoil){
    rejectUnbuildablePlan('两车弹开需文字题面确认两车质量、由静止释放和只推不拉的压簧条件。');
    return false;
  }else if(n.plan.pointChargePair){
    rejectUnbuildablePlan('双点电荷须先在文字题面确认两源的固定坐标和 nC 数值。');
    return false;
  }else if(n.plan.elevatorScale){
    rejectUnbuildablePlan('电梯秤对照目前需要可核对左、中、右和运动参数的文字题面。');
    return false;
  }else if(n.plan.agentBuoyantCubes){
    rejectUnbuildablePlan('双立方块浮沉目前需要可核对左右归属的文字题面。');
    return false;
  }else if(n.plan.linearDrag||n.plan.linearDragPair){
    rejectUnbuildablePlan('线性落球建场需要可核对的文字题面与明确示意量');
    return false;
  }
  agentPlan = n.plan;
  adoptedAgentPlanSignature.set(agentPlan, canonicalAgentPlan(agentPlan));
  if (submittedText!=null && !photoTextSource) adoptedOrdinaryText.set(agentPlan, submittedText);
  agentPlan.autoTags = deriveTagsFromPlan(n.plan);   // Agent 自动标签（入库/建场时落 doc.tags）
  agentPlanApplied = false;
  agentCorrections = [];
  agentPatchRounds = 0;   // 全新计划：修订轮数清零
  // 低置信警示（AG-39）：模型自报置信度低时明确提示逐项核对，不静默放行
  const warnings = [...n.errors];
  if (n.plan.confidence < 0.35) {
    warnings.push(`模型总体置信度低（${(n.plan.confidence * 100).toFixed(0)}%），请逐项核对题给数值后再建场`);
  }
  renderParseResult(warnings);
  setAgentStage('parsed', '解析完成，检查/修正后创建实体');
  setParseStatus('解析完成。请检查/修正下方各项后再创建实体');
  return true;
}

// fetch + 170s 超时 + 单飞取消保护（AG-38 收口；R6-F5 放宽）：
// 服务端最坏 = 直连 90s 超时 + 代理兜底 90s；客户端上限须高于服务端最坏；
// 同时支持上游父 AbortController 在用户重新解析/清空面板时立即中止过期请求，避免竞态覆写。
const supersededAgentReviews = new WeakSet();
const adoptedFixtureDrafts = new WeakMap();
let pendingFixtureReview = null;
function cancelPendingFixtureReview() {
  const old = pendingFixtureReview;
  pendingFixtureReview = null;
  old?.flight.abort('superseded');
}
function currentQuestionMatches(source) {
  return source==null || $('agentTextReq')?.value.trim()===source;
}
function supersedeAgentReview() {
  cancelPendingFixtureReview();
  if (agentPlan) supersededAgentReviews.add(agentPlan);
  // Revoke only draft/confirmation UI here, not the running document or its physics.
  $('btnApplyParse').hidden=true;
  $('btnApplyParse').style.display='none';
  if (!agentPlanApplied) $('parseResultGrp').style.display='none';
  $('btnConfirmPlayingQuestionSwitch')?.remove();
  $('btnCancelPlayingQuestionSwitch')?.remove();
  if ($('btnStagedCanvas')) {
    $('btnStagedCanvas').remove();
    stagedReviewRevision++;
  }
  stagedSubmittedText=null;
}
function ordinaryQuestionDraftEdited() {
  clearCurveForceCard();
  if($('parseStatus')?.querySelector('[data-pressure-side]'))setParseStatus('题面已更改，请按当前文字重新提交；原场景不变。');
  if (applyAgentBusy || playingQuestionSwitchInProgress) return;
  const editedTextFlight = activeTextReview && activeTextReview.flight === _parseAbort
    && !currentQuestionMatches(activeTextReview.text);
  const editedFixtureFlight = pendingFixtureReview && !currentQuestionMatches(pendingFixtureReview.draft);
  const editedAdopted = agentPlan && !supersededAgentReviews.has(agentPlan)
    && !currentQuestionMatches(adoptedOrdinaryText.get(agentPlan) ?? adoptedFixtureDrafts.get(agentPlan));
  const editedStaged = !currentQuestionMatches(stagedSubmittedText);
  if (!editedAdopted && !editedStaged && !editedTextFlight && !editedFixtureFlight) return;
  supersedeAgentReview();
  if (editedTextFlight) cancelActiveParse();
  if (parseBusy && !editedTextFlight) return;
  setAgentStage('idle','题面已更改，需要重新审题');
  setParseStatus(editedTextFlight || editedFixtureFlight
    ? '题面已更改，已取消上次审核。可立即审当前题，原画布不变。'
    : '题面已更改，请重新审题。旧画布保持。');
}
let _parseAbort = null;
let activeTextReview = null;
function cancelActiveParse() {
  activeTextReview = null;
  if (_parseAbort) {
    _parseAbort.abort('cancelled');
    _parseAbort = null;
  }
}

async function fetchParse(url, body, parentSignal = null) {
  if (parentSignal && parentSignal.aborted) throw new DOMException('Aborted', 'AbortError');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('timeout'), 170000);
  const onParentAbort = () => ctrl.abort(parentSignal.reason || 'cancelled');
  if (parentSignal) parentSignal.addEventListener('abort', onParentAbort, { once: true });
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
  }
}

// 上游瞬时失败（502 族：5xx/网关/解析内容异常）自动重试一次；确定性失败（400/413/503 无 key）不重试
function isRetryableParseError(errMsg) {
  return typeof errMsg === 'string' && errMsg.startsWith('解析服务');
}
// AG-593：优先服务端结构化 {retryable}（401=false 绝不白等，429=true+退避），旧响应回退文案前缀判断
function parseRetryable(out) {
  if (!out || out.ok !== false) return { retry: false };
  if (out.retryable === true) return { retry: true, backoffMs: out.retryAfterMs || 0 };
  if (out.retryable === false) return { retry: false };
  return { retry: isRetryableParseError(out.error) };   // 旧版服务端无结构化字段
}
async function readParseJson(res) {
  try {
    const data = await res.json();
    if (data && typeof data === 'object') return data;
  } catch { /* non-JSON upstream/proxy error */ }
  const code = res && typeof res.status === 'number' ? res.status : 0;
  return { ok: false, error: code ? `解析服务返回异常（HTTP ${code}）` : '解析服务返回格式异常', retryable: code >= 500 || code === 429 };
}
async function parseWithRetry(url, body, statusEl, parentSignal = null) {
  const timedFetch = async () => {
    const t=markAgentPerf();
    let out;
    try { out=await readParseJson(await fetchParse(url, body, parentSignal)); return out; }
    finally { recordAgentPerf('fetch',t,{url,upstream:out?.upstream?.waitMeasure??null}); }
  };
  let out=await timedFetch();
  if (parentSignal && parentSignal.aborted) throw new DOMException('Aborted', 'AbortError');
  const r = parseRetryable(out);
  if (r.retry) {
    if (r.backoffMs) await new Promise((res) => setTimeout(res, r.backoffMs));   // 429 退避
    if (parentSignal && parentSignal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (statusEl) setParseStatus(`首次解析波动（${out.error}），自动重试一次…`, false, true);
    out = await timedFetch();
  }
  return out;
}

function formatParseStageStatus(prefix, s) {
  return `等待${prefix || '题目'}解析回复（${s} 秒）…`;
}

async function parseQuestion(retried = false) {
  if (!appReady) return;
  if (parseBusy && !retried) return;
  if (!agentImageDataUrl) { setParseStatus('请先上传或拍照题目图片', true); return; }
  supersedeAgentReview();
  cancelActiveParse();
  const flight = new AbortController();
  _parseAbort = flight; photoRouteFlight=flight;
  registerEpochAborter(flight);   // O-004：场景换代即中止航班——旧场景的解析结果对新场景无意义，早死省 key
  const epoch0 = sceneEpoch;      // O-004：响应采纳前必核对——过期响应不得写 agentPlan/评审面板
  clearCurveForceCard();
  const revision = curveForceImageRevision, photoRevision=photoEvidenceRevision;
  clearPhotoReviewCard();
  const send = croppedCanvas();
  const dataUrl = send ? send.toDataURL('image/jpeg', 0.85) : agentImageDataUrl;
  const tag = agentCrop ? `（仅选区 ${send.width}x${send.height}）` : '';
  setAgentStage('parsing', '等待图片解析回复');
  setParseStatus(`等待图片解析回复${tag}…`, false, true);
  const tParse = performance.now();
  const parseTicker = setInterval(() => {
    const s = Math.round((performance.now() - tParse) / 1000);
    if (sceneEpoch !== epoch0 || _parseAbort !== flight) return;   // 同画布更新题面也暂停旧等待文案
    setParseStatus(formatParseStageStatus('图片', s), false, true);
  }, 5000);
  try {
    const out = await parseWithRetry('/api/parse-image', { image: dataUrl }, true, flight.signal);
    if (flight.signal.aborted || sceneEpoch !== epoch0) { if (sceneEpoch !== epoch0) staleStats.parseDrops++; return; }   // O-004：过期即弃（用户重解析的 cancelled 不算场景债）
    if (!out.ok) { setAgentStage('error', '解析失败'); setParseStatus('解析失败：' + out.error + '（可重试，或改用内置示例）', true, false, 'image'); return; }
    agentStandalone = true;   // R6-F5：题图=独立成题（应用层语义，建场前自清无关旧场景）
    if(photoRevision!==photoEvidenceRevision||_parseAbort!==flight)return;
    adoptServerParse(out, { dataUrl, revision, photoRevision });
  } catch (e) {
    // O-004：航班被 abort 只有两种来源——用户重新解析/清面板（cancelled）或场景换代（scene-switch），
    // 两者语义都是「丢弃」。超时不走这里（内部 ctrl 独立 abort，flight 未动）——自愈重试不受影响。
    if (flight.signal.aborted || sceneEpoch !== epoch0) { if (sceneEpoch !== epoch0) staleStats.parseDrops++; return; }
    // R6-F5 超时自愈：深推理模型实测量级 60~170s 波动，偶发超时自动补一枪（只补一次，不空转烧 key）
    if (e && e.name === 'AbortError' && !retried) {
      parseBusy = false;
      setParseStatus('解析超时（170s），上游偶发慢——自动重试一次…', false, true);
      return parseQuestion(true);
    }
    setAgentStage('error', '解析失败');   // AG-93：异常路径也要流转阶段，徽标不得停在「解析中」
    setParseStatus(e && e.name === 'AbortError'
      ? '解析超时（170s，已自动重试过一次），可再手动重试或换一张更清晰的图'
      : '解析请求失败（网络或服务不可用）。可重试，或改用内置示例', true, false, 'image');
  } finally {
    clearInterval(parseTicker);
    unregisterEpochAborter(flight);
    if (_parseAbort === flight) {
      _parseAbort = null;
      if (parseBusy) {
        parseBusy = false;
        $('btnParse').disabled = false;
        $('btnParseText').disabled = false;
        $('btnFixtureParse').disabled = false;
      }
    }
  }
}

// ============ Agent 本地快速指令（零 API 费的确定性通道，AG-L1） ============
// 文字要求先过本地动词表：运行/暂停/重置/删除/叠加层/倍速/视角等日常操控不烧钱不等待，
// 直接执行并 toast 反馈；未命中（搭建类长句）返回 false 落回 step-5-preview 解析通道。
const LOCAL_TYPE_ALIAS = {
  球: 'sphere', 小球: 'sphere', 钢球: 'sphere', 斜面: 'ramp', 斜坡: 'ramp', 楔块: 'ramp',
  方块: 'box', 滑块: 'box', 木块: 'box', 圆柱: 'cylinder', 转台: 'cylinder',
  地面: 'ground', 地板: 'ground', 滑轮: 'pulley', 天体: 'celestial', 行星: 'celestial', 恒星: 'celestial',
};
// 目标名 → 叠加层开关按钮 id（名称单词直接点按=翻转；配 显示/隐藏 动词走 set* 强制态）
const LOCAL_OVERLAY = {
  矢量: ['btnVectors', (on) => setVectors(on)], 受力: ['btnForces', (on) => setForces(on)],
  分解: ['btnDecompose', null], 轨迹: ['btnTrails', (on) => setTrails(on)],
  曲线: ['btnCurves', (on) => setCurves(on)], 守恒: ['btnCons', (on) => setCons(on)],
  音效: ['btnSound', (on) => setSound(on)], 震屏: ['btnShake', (on) => setShake(on)],
  性能: ['btnPerf', (on) => setPerfHud(on)], 帧率: ['btnPerf', (on) => setPerfHud(on)],
};
function tryLocalAgentCommand(raw) {
  const t = String(raw || '').trim().replace(/[。！!？?～~]+$/g, '');
  if (!t || t.length > 24) return false;               // 长句=搭建要求，交模型
  // 复合句（多步指令）本地通道做不了「先删再建」这类编排，整句交模型走评审链路
  if (/[，,；;：:]/.test(t) || /再|然后|并且|接着|同时|之后/.test(t)) return false;
  const wantsOn = /显示|打开|开启|看看/.test(t);
  const wantsOff = /隐藏|关闭|关掉/.test(t);
  // —— 叠加层 ——
  for (const [nm, [btnId, setFn]] of Object.entries(LOCAL_OVERLAY)) {
    if (!t.includes(nm)) continue;
    if (t.includes('解释')) return false;               // 「运行解释」类是模型通道的活
    if ((wantsOn || wantsOff) && setFn) {
      setFn(wantsOn);
      toast(`${wantsOn ? '显示' : '隐藏'}${nm}`);
    } else {
      if (btnId === 'btnDecompose' && !forcesOn) setForces(true);   // 分解依赖受力，先联动开启
      document.getElementById(btnId).click();           // 裸名称=翻转
    }
    setParseStatus(`本地指令已执行：${t}（未使用模型）`);
    return true;
  }
  // —— 运行控制 ——
  if (/^(运行|开始|跑起来|演示)$/.test(t)) { play(); }
  else if (/^(暂停|停一下|停止)$/.test(t)) { pauseToggle(); }
  else if (/^继续$/.test(t)) { pauseToggle(); }
  else if (/^(重置|复位|回到初始)$/.test(t)) { restartClassroomRun(); }
  else if (/^(单步|下一步)$/.test(t)) { stepOnce(); }
  // —— 倍速 ——
  else if (/慢(动作|放)|慢速/.test(t)) { setSpeed(0.1); toast('时间倍率 0.1x'); }
  else if (/原速|正常速度|一倍速|1倍速/.test(t)) { setSpeed(1); toast('时间倍率 1x'); }
  else if (/快进|加速|最快/.test(t)) { setSpeed(t.includes('最') ? 4 : 2); toast(`时间倍率 ${t.includes('最') ? 4 : 2}x`); }
  else if (/^(\d+(\.\d+)?)\s*倍速$/.test(t)) {
    const v = parseFloat(t) || 1;
    const near = SPEEDS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    setSpeed(near); toast(`时间倍率 ${near}x`);
  }
  // —— 视角 ——
  else if (/全局|总览/.test(t)) { $('btnViewReset').click(); }
  else if (/顶视图?$/.test(t)) { $('btnViewTop').click(); }
  else if (/正视图?$|前视图?$/.test(t)) { $('btnViewFront').click(); }
  else if (/侧视图?$/.test(t)) { $('btnViewSide').click(); }
  else if (/^聚焦/.test(t)) {
    const kw = t.replace(/^聚焦/, '').trim();
    if (kw) {
      const hit = findLocalEntities(kw);
      if (hit.length) { selectEntity(hit[0].id); $('btnFocus').click(); }
      else { toast(`没找到「${kw}」`); setParseStatus(`本地指令：没找到名为「${kw}」的对象`, true); return true; }
    } else if (selectedIds.length) { $('btnFocus').click(); }
    else { toast('先选中一个对象再聚焦'); setParseStatus('本地指令：当前没有选中对象', true); return true; }
  }
  // —— 删除（经 opRemoveEntity 走 undo 栈，可 Ctrl+Z 撤销） ——
  else if (/^(删除|删掉|移除)/.test(t) || /删掉$/.test(t)) {
    if (mode !== 'edit') { toast('运行态不可删除，请先重置'); setParseStatus('本地指令：运行态不可删除，请先重置', true); return true; }
    if (/选中/.test(t)) {
      if (!selectedIds.length) { toast('先选中要删除的对象'); setParseStatus('本地指令：当前没有选中对象', true); return true; }
      const ids = [...selectedIds];
      for (const id of ids) opRemoveEntity(id);
      return true;                                       // opRemoveEntity 自带 toast
    }
    let kw = t.replace(/^(删除|删掉|移除)/, '').replace(/(所有|全部|每个|各个|这个|那个|该)/g, '').replace(/删掉$/, '').trim();
    // 「删除全部/清空场景」（剥完限定词后无具体目标）才清场；「删除全部小球」仍按类型删
    if ((!kw && /全部|所有/.test(t)) || kw === '场景') {
      const all = doc.entities.map((e) => e.id);
      if (!all.length) { toast('场景已是空的'); return true; }
      for (const id of all) opRemoveEntity(id);
      toast(`已清空场景（${all.length} 个，Ctrl+Z 可撤销）`);
      setParseStatus(`本地指令已执行：清空场景（${all.length} 个对象，可撤销）`);
      return true;
    }
    if (!kw) { toast('要删什么？例如「删除小球」或「删除选中」'); return true; }
    const hit = findLocalEntities(kw);
    if (!hit.length) { toast(`没找到「${kw}」`); setParseStatus(`本地指令：没找到名为「${kw}」的对象（类型或名字都不匹配）`, true); return true; }
    for (const e of hit) opRemoveEntity(e.id);
    toast(`已删除 ${hit.length} 个「${kw}」（Ctrl+Z 可撤销）`);
    setParseStatus(`本地指令已执行：删除 ${hit.length} 个「${kw}」（未使用模型，可撤销）`);
    return true;
  }
  else if (/^清空/.test(t)) { $('btnNew').click(); }
  else if (/^(新建|新场景)/.test(t)) { $('btnNew').click(); }
  else if (/^(保存|存档)$/.test(t)) { $('btnSave').click(); }
  else if (/^导出(数据|csv)$/i.test(t)) { exportSeriesCSV(); }
  else if (/^(帮助|快捷键|怎么用)$/.test(t)) { toggleHelp(); }
  else return false;
  setParseStatus(`本地指令已执行：${t}（未使用模型）`);
  return true;
}
function findLocalEntities(kw) {
  const type = LOCAL_TYPE_ALIAS[kw];
  return doc.entities.filter((e) => e.name.includes(kw) || (type && e.type === type));
}

// 语音口述（用户需求「向 Agent 口述题目」）：Web Speech API（浏览器原生，免 key）。
// 识别结果追加进文字框，可再编辑后解析；API 不支持→藏按钮，网络不通/拒权→如实
// toast 并引导键入（境内网络 Google 语音后端可能不可达——降级是常态路径不是异常）。
const voiceState = { rec: null, on: false };
function bindVoiceInput() {
  const btn = $('btnMic');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { btn.style.display = 'none'; return; }
  const stop = (note) => {
    voiceState.on = false;
    try { voiceState.rec && voiceState.rec.stop(); } catch { /* 已停 */ }
    btn.classList.remove('hot');
    btn.classList.remove('listening');
    btn.setAttribute('aria-pressed', 'false');   // UI-560
    btn.title = '点击开始聆听（Web Speech），说完再点一次结束';
    setBtnText('btnMic', '口述');
    const bp = $('btnParseText');
    if (bp) bp.disabled = false;
    $('agentTextReq').placeholder = '例：在现有斜面上放一个质量 2 kg 的小球，光滑无初速，从顶端释放…（Ctrl+Enter 直接解析；也可点「口述」用语音输入）';
    if (note) toast(note);
  };
  btn.onclick = () => {
    if (voiceState.on) { stop('口述已结束——检查文本后点「解析文字要求」'); return; }
    const rec = new SR();
    voiceState.rec = rec;
    rec.lang = 'zh-CN';
    rec.interimResults = false;   // 只收最终结果：textarea 编辑态插 interim 会和用户光标打架
    rec.continuous = true;        // 连续听写：题目一句话常说断，单次模式会听一半停
    rec.onresult = (ev) => {
      let chunk = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) chunk += ev.results[i][0].transcript;
      }
      if (!chunk) return;
      const ta = $('agentTextReq');
      ta.value = (ta.value ? ta.value.replace(/\s+$/, '') + '，' : '') + chunk.trim();
    };
    rec.onerror = (ev) => {
      const msg = {
        'not-allowed': '麦克风权限被拒绝（浏览器地址栏可重授权）',
        'service-not-allowed': '语音识别服务不可用（改用键入或拍照）',
        network: '语音识别服务网络不可达（境内网络常见）——改用键入或拍照',
        'no-speech': '没听到内容——点住「口述」后正常语速念题',
      }[ev.error] || '语音识别出错（' + ev.error + '）——改用键入或拍照';
      stop(msg);
    };
    rec.onend = () => { if (voiceState.on) stop('口述已结束——检查文本后点「解析文字要求」'); };
    if (parseBusy) { toast('正在解析中——等这一步完成再口述'); return; }
    try {
      rec.start();
      voiceState.on = true;
      setBtnText('btnMic', '口述中…（再点结束）');
      btn.setAttribute('aria-pressed', 'true');   // UI-560：聆听态语义（文案受测试保护不能改，状态走 ARIA+title）
      btn.title = '聆听中——点击结束聆听';
      btn.classList.add('hot');
      btn.classList.add('listening');
      $('btnParseText').disabled = true;   // 边听边解析会打架：听写完再解析
      $('agentTextReq').placeholder = '正在聆听…请念题目（识别结果会追加进来）';
      toast('正在聆听——请念题目，说完再点一次「口述中」结束');
    } catch (e) {
      stop('语音识别启动失败——改用键入或拍照');
    }
  };
}

function applyExplicitTextRestitution(out, srcText) {
  const ents = out?.parse?.entities;
  if (!Array.isArray(ents) || !srcText) return;
  const dyn = ents.filter((e) => e && (e.type === 'sphere' || (e.type === 'box' && !(e.given && e.given.fixed)) || e.type === 'cylinder'));
  if (!dyn.length || dyn.some((e) => e.given && e.given.restitution != null)) return;
  // Explicit numeric coefficients are scoped and validated by /api/parse-text.
  // Do not infer from a numeric prefix, discard a sign or override one pair with another.
  const text = srcText.normalize('NFKC').replace(/\s+/g, '');
  if (/(?:恢复系数|弹性系数)|\be=/.test(text)) return;
  const val = /(?<!不)(?<!不是)(?<!并非)完全非弹性(?:正碰|碰撞|对撞)/.test(text) ? 0
    : /(?<!不)(?<!非)(?<!不是)完全弹性(?:正碰|碰撞|对撞)/.test(text) ? 1 : null;
  if (val == null) return;
  for (const e of dyn) { e.given = e.given || {}; e.given.restitution = val; }
}

function offerScopedPressureDepthEdit(text) {
  const prefix=/^(?:只|仅)(?:把|将)\s*(?:静压)?(?:探头|测点)\s*/u;
  const t=text.normalize('NFKC');
  if(!prefix.test(t))return false;
  const m=/^([\p{L}\p{N}_-]{1,20}?)\s*(?:的\s*)?(?:水面下\s*)?深度\s*(?:改为|改成|设为)\s*((?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*(?:m|米)\s*[,;、]?\s*(?:(?:其余|其他)(?:参数|条件)?不变)?[。.!！]?$/iu.exec(t.replace(prefix,''));
  $('btnApplyParse').hidden=true;
  $('btnApplyParse').style.display='none';
  $('btnStagedCanvas')?.remove(); stagedReviewRevision++;
  const fail=msg=>{setParseStatus(msg+'；原场景不变。',true);return true;};
  if(!m)return fail('请只给一个探头和一个深度，例如“只把探头 A 的深度改为 1.75 m，其余不变”');
  if(mode!=='edit'||applyAgentBusy||verifyBusy)return fail('请先重置或等当前操作结束');
  const tanks=doc.entities.filter(e=>e.type==='tank'&&e.params?.agentPressureProbes);
  const probes=doc.entities.filter(e=>e.type==='pressureProbe'&&e.params?.agentPressureProbes);
  if(tanks.length!==1||!probes.length||tanks.length+probes.length!==doc.entities.length)return fail('当前不是一个已验证的敞口静液槽');
  const key=m[1].toUpperCase(), hits=probes.filter(e=>e.name.normalize('NFKC').split(/\s*[·:：(（]\s*/,1)[0].trim().toUpperCase()===key);
  if(hits.length!==1)return fail('不能唯一定位探头 '+key);
  const [target]=hits,[tank]=tanks;
  const before=runtime.sensorReadings.get(target.id), bounds=tankLiquidBounds(tank.transform.pos,tank.params);
  if(before?.status!=='wet'||before.tankId!==tank.id)return fail('探头不在该槽的静液域中');
  const pos=[...target.transform.pos];pos[1]=bounds.max[1]-Number(m[2]);
  const expected=hydrostaticSample(pos,bounds,tank.params.density,-doc.gravity,tank.params.surfacePressure);
  if(!expected)return fail('新深度不在槽液内，不能自动改变槽体');
  if(Math.abs(before.depth-expected.depth)<1e-9){setParseStatus('探头 '+key+' 已在该深度；未重复修改。');return true;}
  const scene=doc,epoch=sceneEpoch,rev=docEditRevision,id=target.id;
  setParseStatus('只移动测点 '+key+'：水面下 '+before.depth.toFixed(3)+' → '+expected.depth.toFixed(3)+' m；其余对象和条件不变。',false);
  const yes=document.createElement('button'),no=document.createElement('button');
  yes.id='btnConfirmScopedPressureDepth';no.id='btnCancelScopedPressureDepth';
  yes.type=no.type='button';yes.className='hot';yes.textContent='只应用这一处';no.textContent='取消修改';
  $('parseStatus').append(document.createElement('br'),yes,' ',no);
  no.onclick=()=>{if(no.isConnected)setParseStatus('已取消，原场景不变。');};
  yes.onclick=()=>{
    if(!yes.isConnected)return;
    if(doc!==scene||sceneEpoch!==epoch||docEditRevision!==rev||text!==$('agentTextReq').value.trim()||parseBusy||applyAgentBusy||verifyBusy||mode!=='edit'){
      fail('题面或画布已变化，请重新确认');return;
    }
    const old=[...target.transform.pos];
    beginHistoryBatch();
    if(!opUpdateEntity(id,{transform:{pos}},'只调整静压测点深度')){abortHistoryBatch();fail('原测点已不存在');return;}
    const actual=runtime.sensorReadings.get(id);
    if(actual?.status!=='wet'||actual.tankId!==tank.id||Math.abs(actual.gaugePa-expected.gaugePa)>1e-8){
      opUpdateEntity(id,{transform:{pos:old}},'恢复原位置');abortHistoryBatch();fail('静压复核失败，已恢复原位置');return;
    }
    endHistoryBatch('只调整静压测点 '+key);
    if(agentPlanApplied&&agentPlan?.agentPressureProbes){
      const entry=agentPlan.entities.find(e=>e.type==='pressureProbe'&&e.name===target.name);
      if(entry){
        if(Array.isArray(entry.given.position))entry.given.position=[...pos];else entry.given.probeDepth=actual.depth;
        adoptedAgentPlanSignature.set(agentPlan,canonicalAgentPlan(agentPlan));
      }
      const brief=$('parseMeta')?.querySelector('.brief-card');
      if(brief){brief.remove();renderBriefCard($('parseMeta'),agentPlan);}
    }
    setParseStatus('只改了测点 '+key+'：实际深度 '+actual.depth.toFixed(3)+' m，表压 '+actual.gaugePa.toFixed(2)+' Pa；保留其余对象。');
  };
  return true;
}

// 双槽静压：相对方位只能绑定当前画布里的原探头，不交模型重建整个装置。
function offerRelativePressurePairEdit(text) {
  const t=text.normalize('NFKC').replace(/\s+/gu,'').replace(/[。.!！]+$/u,'');
  const lead=/^(?:(?:按|按照)(?:当前)?(画面|屏幕|世界(?:坐标)?)[,、]?)?(?:只|仅)?(?:把|将)(.*)$/u.exec(t);
  if(!lead||!/(?:(?:往上|向上|上)(?:提|移)|抬高)/u.test(lead[2])||
     !/^(?:(?:当前)?(?:画面|屏幕|世界(?:坐标)?)(?:上|中|里|的)?)?(?:[左右](?:边|侧)|淡水|海水)/u.test(lead[2]))return false;
  const tanks=doc.entities.filter(e=>e.type==='tank'&&e.params?.agentPressureProbes);
  const probes=doc.entities.filter(e=>e.type==='pressureProbe'&&e.params?.agentPressureProbes);
  if(tanks.length!==2||probes.length!==2)return false;
  supersedeAgentReview();
  const fail=why=>{setParseStatus(why+'；原场景不变。',true);return true;};
  const owners=new Map(tanks.map(e=>[e.id,e]));
  if(doc.entities.length!==4||new Set(probes.map(e=>e.params.pressureTankId)).size!==2||
     !probes.every(e=>owners.has(e.params.pressureTankId)))return fail('两探头必须各自绑定独立的原水箱');
  if(mode!=='edit'||applyAgentBusy||verifyBusy||stagedPending)return fail('请先重置或等当前操作完成，再调整测点');

  const move=/^(.+?)(?:(?:往上|向上|上)(?:提|移)(?:高|动)?|抬高)(\d+(?:\.\d+)?|\.\d+)(厘米|公分|cm|米|m)(?:[,;、](.+))?$/iu.exec(lead[2]);
  if(!move)return fail('请只给一个探头及上移距离，例如“把画面右边那个往上提40厘米，左边别动”');
  const side=/^(?:(?:当前)?(画面|屏幕|世界(?:坐标)?)(?:上|中|里|的)?)?([左右])(?:边|侧)(?:的)?(?:那个|这个|(?:(?:静压)?(?:探头|测点)))?$/u.exec(move[1]);
  const named=/^(淡水|海水)(?:槽)?(?:的)?(?:静压)?(?:探头|测点)$/u.exec(move[1]);
  const frameOf=word=>word?(word.startsWith('世界')?'world':'screen'):null;
  const prefix=frameOf(lead[1]), targetFrame=frameOf(side?.[1]);
  if((!side&&!named)||(prefix&&targetFrame&&prefix!==targetFrame)||(!side&&prefix))return fail('请只按一个方向口径，或直接说淡水/海水探头');
  const frame=targetFrame||prefix;
  const unchanged=move[4], otherSide=side?.[2]==='右'?'左':'右';
  const keeps=unchanged&&/^([左右])(?:边|侧)(?:的)?(?:那个|探头|测点)?(?:别动|不动|不变|保持不变)$/u.exec(unchanged);
  const keepsName=unchanged&&/^(淡水|海水)(?:槽)?(?:的)?(?:探头|测点)(?:别动|不动|不变|保持不变)$/u.exec(unchanged);
  if(unchanged&&!(keeps&&side&&keeps[1]===otherSide)&&!(keepsName&&named&&keepsName[1]!==named[1])&&
     !/^(?:其余|其他|另一边|另一侧|另一个)(?:都|参数|条件)?(?:别动|不动|不变|保持不变)$/u.test(unchanged))
    return fail('只支持改一个探头；不能同时指定另一处变动');
  const delta=Number(move[2])*(/^(?:厘米|公分|cm)$/iu.test(move[3]) ? .01 : 1);
  if(!(delta>0&&Number.isFinite(delta)))return fail('上移距离必须是正数');

  // 同实际画布/视点计算；不可把 x 排序直接当屏幕坐标，也不选出画或隐藏的点。
  const inView=(pos,rect)=>{
    const p=new THREE.Vector3(...pos).project(viewport.camera);
    if(![p.x,p.y,p.z].every(Number.isFinite)||Math.abs(p.x)>=1||Math.abs(p.y)>=1||Math.abs(p.z)>=1)return null;
    const x=rect.left+(p.x+1)*rect.width/2,y=rect.top+(1-p.y)*rect.height/2;
    return x>0&&x<innerWidth&&y>0&&y<innerHeight?x:null;
  };
  const view=()=>{
    if(viewport._poseAnim||viewport._focusAnim||viewport._zoomTarget!=null)return null;
    const rect=viewport.renderer.domElement.getBoundingClientRect();
    viewport.camera.updateMatrixWorld(true);
    const entries=probes.map(e=>{
      const mesh=runtime.binds.get(e.id)?.mesh;
      if(!mesh?.parent)return null;
      for(let o=mesh;o;o=o.parent)if(!o.visible)return null;
      return {e,x:inView(mesh.getWorldPosition(new THREE.Vector3()).toArray(),rect)};
    });
    if(rect.width<=0||entries.some(q=>q?.x==null)||Math.abs(entries[0].x-entries[1].x)<Math.max(18,.025*rect.width))return null;
    const screen=entries.sort((a,b)=>a.x-b.x).map(q=>q.e);
    const world=[...probes].sort((a,b)=>a.transform.pos[0]-b.transform.pos[0]);
    return {screen,world:Math.abs(world[0].transform.pos[0]-world[1].transform.pos[0])>1e-6?world:null,rect};
  };
  const owner={doc,epoch:sceneEpoch,rev:docEditRevision};
  const label=e=>e.name.replace(/\s*·\s*[0-9.]+\s*m\s*$/iu,'');
  const apply=(target,currentView=null)=>{
    const other=probes.find(e=>e!==target),tank=owners.get(target.params.pressureTankId);
    const before=runtime.sensorReadings.get(target.id), untouched=runtime.sensorReadings.get(other.id);
    if(before?.status!=='wet'||before.tankId!==tank.id||untouched?.status!=='wet'||untouched.tankId!==other.params.pressureTankId)
      return fail('原探头有槽外读数，不能自动上移或换槽');
    const old=[...target.transform.pos],pos=[...old];pos[1]+=delta;
    const bounds=tankLiquidBounds(tank.transform.pos,tank.params);
    const expected=hydrostaticSample(pos,bounds,tank.params.density,-doc.gravity,tank.params.surfacePressure);
    if(!expected)return fail('上移会离开本槽液体，不能自动移到槽外或换槽');
    if(currentView&&inView(pos,currentView.rect)==null)return fail('上移后的点会离开当前画面，请先调镜头');
    // 用原文档与运行时重建，但先验真实读数和绑定，再写一条历史，不改原审题方案。
    updateEntity(target,{transform:{pos}});
    rebuildAll();
    const actual=runtime.sensorReadings.get(target.id),still=runtime.sensorReadings.get(other.id);
    if(actual?.tankId!==tank.id||actual.status!=='wet'||!Number.isFinite(actual.gaugePa)||Math.abs(actual.gaugePa-expected.gaugePa)>1e-8||
       JSON.stringify(still)!==JSON.stringify(untouched)){
      updateEntity(target,{transform:{pos:old}});rebuildAll();
      return fail('只改单探头的复核未通过，已恢复该点');
    }
    commitChange('只上提'+label(target));
    setParseStatus('已只上提'+label(target)+' '+delta.toFixed(3)+' m；'+label(other)+'保持不变。下方显示当前表压。');
    return true;
  };
  if(named){
    const hits=probes.filter(e=>label(e).includes(named[1]));
    return hits.length===1?apply(hits[0]):fail('探头名称不能唯一确定');
  }
  const sides=view();
  if(!sides)return fail('当前镜头未稳定，或探头在画面中重合、出框；请调整镜头或直接说探头名称');
  const idx=side[2]==='右'?1:0, screen=sides.screen[idx], world=sides.world?.[idx];
  if(frame==='screen')return apply(screen,sides);
  if(!world)return fail('两个探头的世界左右不可区分，请明确按画面方向或说探头名称');
  if(frame==='world'||screen.id===world.id)return apply(world,sides);

  setParseStatus('同一“'+side[2]+'边”在当前画面是'+label(screen)+'，在世界坐标是'+label(world)+'。按哪一个？尚未移动。');
  for(const [key,target] of [['screen',screen],['world',world]]){
    const btn=document.createElement('button');
    btn.type='button';btn.dataset.pressureSide=key;btn.textContent=(key==='screen'?'按画面：':'按世界坐标：')+label(target);
    btn.onclick=()=>{
      if(!btn.isConnected)return;
      if(owner.doc!==doc||owner.epoch!==sceneEpoch||owner.rev!==docEditRevision||!currentQuestionMatches(text)||
         mode!=='edit'||parseBusy||applyAgentBusy||verifyBusy||stagedPending)return fail('题面或画布已变化，请重新提交');
      const latest=view();
      if(latest?.screen[idx]?.id!==screen.id||latest?.world?.[idx]?.id!==world.id)
        return fail('镜头换向或探头已出框，请按新画面重新提交');
      apply(target,latest);
    };
    $('parseStatus').append(document.createElement('br'),btn);
  }
  return true;
}

// 文字要求通道（混合搭建）：文字 → 真实模型解析 → 与图片通道同一条评审/预览/建场链路
function dropPairBalls() {
  if(doc.entities.length!==2||doc.entities.some(e=>e.type!=='sphere'||e.physics?.body!=='dynamic'))return [];
  const [l,r]=[...doc.entities].sort((a,b)=>a.transform.pos[0]-b.transform.pos[0]);
  if(l.params?.dragPairSide!=='left'||r.params?.dragPairSide!=='right')return [];
  return [l,r];
}
function focusDropPair() {
  const balls=dropPairBalls();
  if(balls.length!==2)return;
  const [l,r]=balls.map(e=>e.transform.pos), g=Math.abs(doc.gravity);
  const center=[(l[0]+r[0])/2,l[1]-g*.29,(l[2]+r[2])/2];
  const distance=Math.max(7.2,g*.99,Math.abs(r[0]-l[0])*2.1);
  viewport.snapToPose([center[0],center[1],center[2]+distance],center);
}
function offerScopedDropPairEdit(text) {
  const s=text.normalize('NFKC');
  const scope=/^(?:只|仅)(?:把|将)\s*(左|右)(?:边|侧|球)(?:的)?\s*(?:线性(?:空气)?阻力|阻力系数|b\b)/iu;
  if(!scope.test(s))return false;
  supersedeAgentReview();
  const fail=msg=>{setParseStatus(msg+'；原装置不变。',true);return true;};
  const match=s.match(/^(?:只|仅)(?:把|将)\s*(左|右)(?:边|侧|球)(?:的)?\s*(?:(?:线性)?(?:空气)?阻力(?:系数)?(?:\s*b)?|b)\s*(?:改为|改成|设为|调到)\s*((?:\d+(?:\.\d+)?|\.\d+))\s*kg\s*\/\s*s\s*[,;、]?\s*(?:(?:其余|其他)(?:都|参数|条件)?不变)?[。.!！]?$/iu);
  if(!match)return fail('请给一侧和一个正系数，例如“只把右边阻力系数 b 改为 2 kg/s，其余不变”');
  if(mode!=='edit'||applyAgentBusy||verifyBusy)return fail('请先重置当前播放');
  const balls=dropPairBalls(), target=balls[match[1]==='左'?0:1], b=Number(match[2]);
  if(!target||!(target.params.dragPairB>0))return fail('只能修改当前已有线性阻力的球；另一球必须保持无阻力');
  if(!(b>0&&b/target.physics.mass<=10))return fail('系数须为正，且 b/m 不超过 10 s⁻¹');
  const oldB=target.params.dragPairB;
  if(b===oldB){setParseStatus('该球已使用此系数；没有修改。');return true;}
  const owner={doc,epoch:sceneEpoch,rev:docEditRevision,id:target.id};
  setParseStatus('只改'+match[1]+'球：b 从 '+oldB+' 到 '+b+' kg/s；另一球的全部条件不变。');
  const yes=document.createElement('button'),no=document.createElement('button');
  yes.type=no.type='button';yes.className='hot';yes.id='btnConfirmDropPairEdit';no.id='btnCancelDropPairEdit';
  yes.textContent='只改这一侧';no.textContent='取消修改';
  $('parseStatus').append(document.createElement('br'),yes,' ',no);
  no.onclick=()=>{if(no.isConnected)setParseStatus('已取消；原装置不变。');};
  yes.onclick=()=>{
    if(!yes.isConnected)return;
    if(doc!==owner.doc||sceneEpoch!==owner.epoch||docEditRevision!==owner.rev||!currentQuestionMatches(text)||
      parseBusy||mode!=='edit'||applyAgentBusy||verifyBusy){fail('题目或画布已变，请重新确认');return;}
    const old=target.physics.linDamping;
    beginHistoryBatch();
    if(!opUpdateEntity(owner.id,{params:{dragPairB:b},physics:{linDamping:b/target.physics.mass}},'只改'+match[1]+'球阻力系数')){
      abortHistoryBatch();fail('原球已不在画布');return;
    }
    const measured=runtime.binds.get(owner.id)?.body?.linearDamping();
    if(!Number.isFinite(measured)||Math.abs(measured-b/target.physics.mass)>1e-6){
      opUpdateEntity(owner.id,{params:{dragPairB:oldB},physics:{linDamping:old}},'恢复阻力系数');
      abortHistoryBatch();fail('运行绑定未通过，已恢复原阻力系数');return;
    }
    endHistoryBatch('只改'+match[1]+'球阻力系数');
    if(agentPlan?.linearDragPair)agentPlan.linearDragPair.bKgPerSec=b;
    focusDropPair();
    setParseStatus('已只修改'+match[1]+'球 b = '+b+' kg/s。另一球不变，点「运行」看速度差。');
  };
  return true;
}

function setPointPairRightCharge(expected,v){
  const q=runtime.sampleChargePairMidpoint(), left=q?.sources[0],right=q?.sources[1];
  if(mode!=='edit'||!q||!expected||right.fieldId!==expected.sources[1].fieldId||right.q!==expected.sources[1].q||
     !Number.isFinite(v)||Math.abs(Math.abs(v)-left.q)>left.q*1e-8)return false;
  if(v===right.q)return true;
  const f=getEntity(doc,right.fieldId);
  if(!f)return false;
  const params={...f.params,profile:{...f.params.profile,charge:v}};
  return opUpdateEntity(right.fieldId,{params},'仅修改双点电荷中的右源符号');
}
function offerPointPairRightEdit(text){
  if(!hasPointChargePair())return false;
  const s=text.normalize('NFKC').replace(/[−–]/gu,'-').trim();
  if(!/^(?:把|将|只改|仅改|修改|移动|新增加?|添加|加上)/u.test(s)||!/电荷|点源|左源|右源|(?:[nµμm]?C\b)/iu.test(s))return false;
  supersedeAgentReview();
  const refuse=why=>{setParseStatus(why+'；旧两源和中点状态保留。',true);return true;};
  const q=runtime.sampleChargePairMidpoint();
  if(!q||mode!=='edit')return refuse('请在完整双点电荷装置的编辑态改符号');
  const m=s.match(/^(?:把|将)(右源|右边|右侧)(?:的)?(?:点)?电荷(?:量)?(?:改为|改成|设为)\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*nC(?:\s*[,，]\s*(?:左源|左边|左侧)(?:不动|别动|不变))?[。.]?$/iu);
  if(!m)return refuse('只接受右源等量±nC的明确变号，不移动左源或增加第三源');
  if(m[1]!=='右源'){
    const [l,r]=q.sources.map(x=>new THREE.Vector3(...x.center).project(viewport.camera));
    if(l.z>=1||r.z>=1||Math.abs(l.x)>1||Math.abs(r.x)>1||!(r.x-l.x>.1))
      return refuse('当前视角的画面右与装置右源不一定相同；请明确说「右源」');
  }
  const [l,r]=q.sources,v=Number(m[2])*1e-9;
  if(!Number.isFinite(v)||Math.abs(Math.abs(v)-l.q)>l.q*1e-8)return refuse('只比较电荷量相同、正负号不同的两种状态，单位须为 nC');
  if(v===r.q){setParseStatus('右源电荷本来就是 '+m[2]+' nC，未改任何对象。');return true;}
  if(!setPointPairRightCharge(q,v))return refuse('右源未找到或状态已改变，不能提交变更');
  setParseStatus('仅右源改为 '+m[2]+' nC；左源和两源的固定坐标未变。');
  return true;
}

function offerClassLeverArmEdit(text) {
  const q=classLeverStation();
  if(!q)return false;
  const s=text.normalize('NFKC').trim();
  if(!/^(?:把|将|只|仅|把右|移动|改变|修改|锁|倾|设|新增)/.test(s)||!/杠杆|砝码|力臂|铰轴|锁杆|把杆/.test(s))return false;
  supersedeAgentReview();
  const fail=why=>{setParseStatus(why+'；原装置保留。',true);return true;};
  const m=s.match(/^(?:只|仅)?(?:把|将)右砝码(?:向支点)?(?:移到|移至|调整到|调到)(?:距|距离)(?:中心|支点|铰轴)\s*(\d+(?:\.\d+)?|\.\d+)\s*(cm|m|厘米|米)[，,]\s*(?:左砝码|左侧)(?:不动|不变|别动)[。.]?$/i);
  if(!m)return fail('本课位置编辑只接受明确「右砝码」的力臂，左砝码、铰轴及梁初态都不修改');
  if(mode!=='edit'||applyAgentBusy||verifyBusy)return fail('先重置到初始态，再修改右砝码的固定位置');
  const d=Number(m[1])*(/cm|厘米/i.test(m[2])?.01:1);
  if(!(d>=.16&&d<=q.beam.params.sx/2-q.right.params.sx/2-.025))return fail('右砝码应位于支点右侧且完全在梁上');
  const prev=[...q.right.transform.pos], next=[q.model.pivot[0]+d,prev[1],prev[2]], old=q.beam.joints;
  if(Math.abs(next[0]-prev[0])<1e-8){setParseStatus('右砝码已在该位置，没有改动。');return true;}
  const owner={doc,rev:docEditRevision,epoch:sceneEpoch};
  setParseStatus('仅右砝码：距支点 '+(prev[0]-q.model.pivot[0]).toFixed(3)+' → '+d.toFixed(3)+' m；两质量、左位置和铰轴不变。');
  const yes=document.createElement('button'),no=document.createElement('button');
  yes.type=no.type='button';yes.id='btnConfirmLeverArm';yes.className='hot';yes.textContent='只移动右砝码';no.textContent='取消';
  $('parseStatus').append(document.createElement('br'),yes,' ',no);
  no.onclick=()=>{if(no.isConnected)setParseStatus('已取消；原装置不变。');};
  yes.onclick=()=>{
    if(!yes.isConnected)return;
    if(doc!==owner.doc||docEditRevision!==owner.rev||sceneEpoch!==owner.epoch||!currentQuestionMatches(text)||
      mode!=='edit'||applyAgentBusy||verifyBusy||parseBusy){fail('画布或题面已变，请重新确认');return;}
    updateEntity(q.right,{transform:{pos:next}});
    updateEntity(q.beam,{joints:old.map(j=>j.target===q.right.id?classLeverWeld(q.beam,q.right):j)});
    rebuildAll();
    if(!classLeverStation()){
      updateEntity(q.right,{transform:{pos:prev}});updateEntity(q.beam,{joints:old});rebuildAll();
      fail('未成功绑定砝码的原梁，已还原');return;
    }
    clearQuestionEvidence();
    commitChange('只移动右砝码及其梁上锚点');setTrails(true);
    setParseStatus('仅右砝码到 '+d.toFixed(3)+' m，左砝码和支点不动。点「运行」实测转向。');
  };
  return true;
}

function cartMassIntent(text){
  const t=String(text||'').normalize('NFKC').trim();
  return /质量/u.test(t)&&/^(?:请|麻烦)?\s*(?:(?:按|按照)(?:当前)?(?:画面|屏幕|世界(?:坐标)?)[，,、 ]*)?(?:只|仅)?(?:把|将|改|调整|调高|调低|如果|若|假如|解释)/u.test(t);
}
function visibleCartOrder(q){
  if(viewport._poseAnim||viewport._focusAnim||viewport._zoomTarget!=null)return null;
  const box=stageVisibleRect();
  viewport.camera.updateMatrixWorld(true);
  const order=q.rows.map(e=>{
    const mesh=runtime.binds.get(e.id)?.mesh;if(!mesh?.parent)return null;
    for(let o=mesh;o;o=o.parent)if(!o.visible)return null;
    const p=mesh.getWorldPosition(new THREE.Vector3()).project(viewport.camera);
    if(![p.x,p.y,p.z].every(v=>Number.isFinite(v)&&Math.abs(v)<1))return null;
    const bounds=new THREE.Box3().setFromObject(mesh), corners=[];
    if(bounds.isEmpty())return null;
    for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])
      corners.push(new THREE.Vector3(x,y,z).project(viewport.camera));
    if(corners.some(p=>![p.x,p.y,p.z].every(v=>Number.isFinite(v)&&Math.abs(v)<1)))return null;
    return {e,x:p.x,lo:Math.min(...corners.map(p=>p.x)),hi:Math.max(...corners.map(p=>p.x))};
  });
  if(order.some(x=>!x))return null;
  order.sort((a,b)=>a.x-b.x);
  if((order[1].lo-order[0].hi)*box.width/2<8)return null;
  return order.map(x=>x.e);
}
function offerCartImpactMassEdit(text,fromTutor=false){
  const q=classCartImpactState();
  if(!q||!cartMassIntent(text))return false;
  if(fromTutor)setCopilotSeg('build');
  supersedeAgentReview();
  const fail=why=>{setParseStatus(why+'；没有修改两车。',true);return true;};
  if(/只(?:需)?解释|(?:不要|别)(?:改动|修改|更改|调参)|^(?:请)?\s*(?:如果|若|假如|解释)/u.test(text.trim()))
    return fail('这是解释或假设，请在导师区查看；这不是调质量确认');
  const s=text.normalize('NFKC').replace(/\s+/gu,'').replace(/[。.!！]+$/u,'');
  const number=String.raw`([+-]?(?:\d+(?:\.\d+)?|\.\d+))`;
  const unit='(?:kg|千克|公斤)';
  const m=new RegExp('^(?:请|麻烦)?(?:(?:按|按照)(?:当前)?(画面|屏幕|世界(?:坐标)?)[,、]?)?(?:只|仅)?(?:把|将)(.+?)质量(?:从'+number+unit+')?(?:改为|改成|设为|调到|调整为)'+number+unit+'(?:[,;、](.+))?$','iu').exec(s);
  if(!m)return fail('请指定一辆车和明确的 kg 数值，例如「把右车质量改为 2.5 kg，左车不动」');
  if(replaying||applyAgentBusy||verifyBusy||stagedPending||(mode==='run'&&!paused))return fail('请先暂停当前碰撞再确认质量');
  const [_,prefix,targetText,oldText,massText,keepText]=m, mass=Number(massText);
  if(!Number.isFinite(mass)||mass<.1||mass>50)return fail('这项小车课堂实验只接受 0.1–50 kg 的质量');
  const frameOf=x=>x?(x.startsWith('世界')?'world':'screen'):null;
  const prefixFrame=frameOf(prefix);
  const nameOf=label=>{
    const named=q.rows.filter(e=>e.name.normalize('NFKC').replace(/\s+/gu,'')===label);
    if(named.length===1)return named[0];
    if(named.length)return null;
    return label==='左车'?q.rows[0]:label==='右车'?q.rows[1]:null;
  };
  const resolve=(text,frame=null)=>{
    const t=text.replace(/的$/u,''), d=/^(?:(?:当前)?(画面|屏幕|世界(?:坐标)?)(?:里|中|上|的)?)?([左右])(?:边|侧)(?:的)?(.*)$/u.exec(t);
    if(!d){
      const e=nameOf(t);
      return e&&!frame?{e}:{issue:'请直接指出左车／右车，或明确按画面、世界坐标选一辆车'};
    }
    const k=d[2]==='左'?0:1, own=frameOf(d[1]), choice=own||frame, tail=d[3];
    if(own&&frame&&own!==frame)return {issue:'画面与世界坐标的说法冲突，请只选一个口径'};
    const namedTail=tail&&!/^(?:那个|这个|那辆(?:小)?车|这辆(?:小)?车|(?:小)?车)$/u.test(tail);
    const named=namedTail?nameOf(tail):null;
    if(namedTail&&!named)return {issue:'无法唯一认领指定的车'};
    const visible=choice!=='world'?visibleCartOrder(q):null;
    const world=q.rows.map(e=>({e,x:runtime.telemetry(e.id)?.pos[0]})).sort((a,b)=>a.x-b.x);
    const spatial=world.every(r=>Number.isFinite(r.x))&&world[1].x-world[0].x>.02?world[k].e:null;
    if(choice==='screen'&&!visible)return {issue:'两车没有清楚地同时出现在画布上，请转开镜头或直接说车名'};
    if(choice==='world'&&!spatial)return {issue:'两车在世界 X 方向无法区分，请直接说车名'};
    if(!choice&&!named&&(!visible||!spatial||visible[k].id!==spatial.id))
      return {issue:visible&&spatial?'画面这侧是「'+visible[k].name+'」，世界这侧是「'+spatial.name+'」。请说按画面、按世界坐标或直接说车名':'左右看不清，请明确方向或直接说车名'};
    const e=choice==='world'?spatial:visible?.[k]??spatial;
    if(named&&choice&&named.id!==e?.id)return {issue:'指明的车名与当前方向不同，请核对后再说'};
    if(named&&!choice&&named.id!==e?.id&&named.id!==spatial?.id)return {issue:'车名与方向不一致，请直接说车名'};
    return {e:named||e,screen:choice==='screen'||(!choice&&!named&&!!visible),index:k};
  };
  const chosen=resolve(targetText,prefixFrame);
  if(chosen.issue)return fail(chosen.issue);
  const e=chosen.e,other=q.rows.find(x=>x.id!==e.id);
  if(keepText&&!/^(?:其他|其余|另一辆(?:车)?|另一个)(?:都|参数|条件)?(?:不动|别动|不变|保持不变)$/u.test(keepText)){
    const keep=/^(.+?)(?:不动|别动|不变|保持不变)$/u.exec(keepText);
    if(!keep||resolve(keep[1]).e?.id!==other.id)return fail('「不动」必须明确指另一辆车，不能和要改的车矛盾');
  }
  const old=e.physics.mass;
  if(oldText!=null&&Math.abs(Number(oldText)-old)>1e-8)return fail('「'+e.name+'」当前是 '+old+' kg，和你写的原质量不同');
  if(Math.abs(mass-old)<1e-8){setParseStatus('「'+e.name+'」已经是 '+mass+' kg，没有修改。');return true;}
  const holder=fromTutor?'tutorInput':'agentTextReq';
  const owner={doc,epoch:sceneEpoch,rev:docEditRevision,t:runtime.simT,mode,paused};
  setParseStatus((fromTutor?'来自导师指令，上方题稿未改。':'')+'已认领「'+e.name+'」'+(chosen.screen?'（按当前画面）':'')+'：质量 '+old+' → '+mass+' kg；「'+other.name+'」不动。确认后从同一轨道原起点再测。');
  const yes=document.createElement('button'), no=document.createElement('button');
  yes.type=no.type='button';yes.id='btnConfirmCartMass';yes.className='hot';yes.textContent='只改「'+e.name+'」质量';no.textContent='取消';
  $('parseStatus').append(document.createElement('br'),yes,' ',no);
  no.onclick=()=>{if(no.isConnected)setParseStatus('已取消，没有修改两车。');};
  yes.onclick=()=>{
    if(!yes.isConnected)return;
    const now=classCartImpactState(), current=$(holder)?.value.trim();
    if(!now||doc!==owner.doc||sceneEpoch!==owner.epoch||docEditRevision!==owner.rev||runtime.simT!==owner.t||
       mode!==owner.mode||paused!==owner.paused||replaying||applyAgentBusy||verifyBusy||parseBusy||current!==text||
       !now.rows.some(r=>r.id===e.id&&r.physics.mass===old)){fail('题面、装置或时刻已变，请重新认领');return;}
    if(chosen.screen&&visibleCartOrder(now)?.[chosen.index]?.id!==e.id){fail('镜头已改变这一侧所指的车，请重新认领或直接说车名');return;}
    e.physics.mass=mass;
    resetSim(true);
    cartImpactComparison=null;
    clearQuestionEvidence();
    commitChange('只改「'+e.name+'」质量');
    setCons(true);updateConsbar();
    setAgentStage('built','同一装置：只改了「'+e.name+'」质量');
    setParseStatus('已只改「'+e.name+'」为 '+mass+' kg；「'+other.name+'」、初速度、轨道和共同 e 不变。回到原起点，点运行再测。');
    if(fromTutor&&$(holder)?.value.trim()===text)$(holder).value='';
  };
  return true;
}

function offerCartImpactRestitutionEdit(text) {
  const candidate=text.normalize('NFKC').trim(), prefix=/^(?:只|仅)(?:把|将|修改?)/u;
  if(!prefix.test(candidate)||!/(?:恢复|弹性)系数|\be\s*=/iu.test(candidate))return false;
  const q=classCartImpactState(), fail=msg=>{supersedeAgentReview();setParseStatus(msg+'；原装置和模拟时刻保持。',true);return true;};
  if(!q)return false;
  const m=candidate.match(/^(?:只|仅)(?:把|将)(?:两辆?小车|两车|小车)(?:之间|碰撞)?(?:的)?(?:共同)?(?:恢复|弹性)系数\s*(?:e\s*)?(?:从\s*([+\-]?(?:\d+(?:\.\d+)?|\.\d+))\s*)?(?:改为|改成|调为|调到|设为|到|为|=)\s*([+\-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:[，,。；;]\s*其他(?:条件)?不变)?[。.!！]?$/iu);
  if(!m)return fail('请明确只改“两车之间共同恢复系数”，不能顺带改质量、初速、轨道或只指定一辆小车');
  const e=Number(m[2]);
  if(e<0||e>1||(m[1]!=null&&Math.abs(Number(m[1])-q.e)>1e-8))return fail('e 必须在 0 到 1，且给出的原值要与当前两车一致');
  if(replaying||applyAgentBusy||verifyBusy||(mode==='run'&&!paused))return fail('请先暂停当前碰撞再确认改参数');
  if(Math.abs(e-q.e)<1e-9){setParseStatus('共同 e 已是这个值，未重跑或修改。');return true;}
  supersedeAgentReview();
  const owner={doc,rev:docEditRevision,epoch:sceneEpoch,t:runtime.simT,a:q.rows.map(x=>x.id)};
  setParseStatus('只改这两车间的共同 e：'+q.e.toFixed(2)+' → '+e.toFixed(2)+'。确认后回同一装置的原始起点，下一次运行再测；质量、初速和轨道不变。');
  const yes=document.createElement('button'),no=document.createElement('button');
  yes.type=no.type='button';yes.id='btnConfirmCartImpactE';yes.className='hot';yes.textContent='只改共同 e 并回原起点';no.textContent='取消';
  $('parseStatus').append(document.createElement('br'),yes,' ',no);
  no.onclick=()=>{if(no.isConnected)setParseStatus('已取消，没有修改两车。');};
  yes.onclick=()=>{
    if(!yes.isConnected)return;
    const now=classCartImpactState();
    if(!now||owner.doc!==doc||owner.rev!==docEditRevision||owner.epoch!==sceneEpoch||owner.t!==runtime.simT||
       replaying||!currentQuestionMatches(text)||applyAgentBusy||verifyBusy||parseBusy||
       (mode==='run'&&!paused)||now.rows.some((x,i)=>x.id!==owner.a[i])){fail('题面、装置或时间已变，请重新确认');return;}
    const previous=classCartImpactSample(now);
    for(const cart of now.rows)cart.physics.restitution=e;
    resetSim(true); // rebuild the same entities and same starting poses; no edited live impulse
    clearQuestionEvidence();
    commitChange('只改双车共同恢复系数');
    cartImpactComparison=previous?{doc,revision:docEditRevision,signature:classCartImpactSignature(),previous}:null;
    focusClassCartImpact();setCons(true);updateConsbar();
    setAgentStage('built','同一装置：只改了共同恢复系数');
    setParseStatus('只改共同 e = '+e.toFixed(2)+'。已回同一装置原起点；点一次「运行」测新碰撞。');
  };
  return true;
}

function offerSlopeFrictionEdit(text) {
  const q=slopeCoulomb(doc), s=text.normalize('NFKC').trim();
  if(!q||!/^(?:请)?(?:只|仅)?(?:把|将|修改|降低|提高|调|设)/.test(s)||!/摩擦系数|摩擦因数|μ/.test(s))return false;
  supersedeAgentReview();
  const fail=why=>{setParseStatus(why+'；旧场景和当前时刻保留。',true);return true;};
  if(/静摩擦(?:系数|因数)|动摩擦(?:系数|因数)|滑动摩擦(?:系数|因数)|μ[sk]/i.test(s))
    return fail('本装置只有一个共同接触 μ；不能只改静摩擦而把动摩擦系数保持原值。若接受共同 μ，请明确写“接触摩擦系数”');
  const m=s.match(/^(?:请)?(?:只|仅)?(?:把|将)(?:斜面(?:与|和)木块间的?|木块(?:与|和)斜面间的?|斜面与方块间的?|两者间的?)?(?:共同)?(?:接触)?摩擦(?:系数|因数)(?:\s*μ)?(?:从\s*(\d+(?:\.\d+)?|\.\d+)\s*)?(?:降到|降为|改成|调到|调整到|改为|设为|升到|提高到)\s*(\d+(?:\.\d+)?|\.\d+)(?:[，,]\s*(?:其他|其它|其余)(?:条件)?不变)?[。.]?$/);
  if(!m)return fail('只接受明确的这一对共同接触 μ；没有调整质量、倾角或其他物体');
  const mu=Number(m[2]), at=runtime.simT, wasRunning=mode==='run', pair=[q.box.id,q.ramp.id].sort().join('|');
  if(!(mu>=0&&mu<=2)||m[1]!=null&&Math.abs(Number(m[1])-q.mu)>1e-6)return fail('共同 μ 要在 0–2，且原值要与当前相符');
  if(applyAgentBusy||verifyBusy||replaying||(wasRunning&&(!paused||!runtime.contactPairs.has(pair))))
    return fail('请先暂停在木块仍接触坡面的时刻，或在初态修改');
  if(Math.abs(q.mu-mu)<1e-8){setParseStatus('接触 μ 已是该值，未改动。');return true;}
  if(mu>q.box.physics.friction+1e-8)return fail('当前方式只改变这一坡面接触；不能超过木块的材料系数');
  const owner={doc,rev:docEditRevision,epoch:sceneEpoch,world:runtime.epoch};
  setParseStatus('只改这一对共同接触 μ：'+q.mu.toFixed(3)+' → '+mu.toFixed(3)+'；临界 '+q.crit.toFixed(3)+
    (wasRunning?'。位置、速度和当前时刻不重置。':'。质量、斜角和起点不变。'));
  const yes=document.createElement('button'), no=document.createElement('button');
  yes.type=no.type='button';yes.id='btnConfirmSlopeFriction';yes.className='hot';yes.textContent='只改共同接触 μ';no.textContent='取消';
  $('parseStatus').append(document.createElement('br'),yes,' ',no);
  no.onclick=()=>{if(no.isConnected)setParseStatus('已取消，没有修改。');};
  yes.onclick=()=>{
    if(!yes.isConnected)return;
    if(doc!==owner.doc||docEditRevision!==owner.rev||sceneEpoch!==owner.epoch||runtime.epoch!==owner.world||
      runtime.simT!==at||replaying||!currentQuestionMatches(text)||applyAgentBusy||verifyBusy||parseBusy||
      (wasRunning?(mode!=='run'||!paused||!runtime.contactPairs.has(pair)):mode!=='edit')){
      fail('题面、画面或时间已变，请重新确认');return;
    }
    if(!runtime.setSlopeContactCoefficient(q.ramp.id,q.box.id,mu)){fail('未成功核对原实体的接触参数');return;}
    clearQuestionEvidence();
    viewport.markDirty();renderInspector();
    commitChange('仅改斜面／木块这一接触对的共同 μ');
    setParseStatus('只改共同接触 μ = '+mu.toFixed(3)+'；'+(wasRunning?'在原时刻继续运行。':'从相同初态运行。'));
  };
  return true;
}
async function parseTextQuestion(retried = false, photoTextSource=null) {
  if (!appReady) return;
  if (playingQuestionSwitchInProgress) { toast('正在核对已确认的新场景，完成后可再次解析'); return; }
  clearCurveForceCard();
  if (parseBusy && !retried) return;
  const text = $('agentTextReq').value.trim();
  if (!text) { setParseStatus('请先输入题目或搭建要求的文字', true); return; }
  if(photoTextSource&&(photoTextSource.revision!==photoEvidenceRevision||photoTextSource.text!==text))return;
  if(!photoTextSource&&(offerCartImpactMassEdit(text)||offerCartImpactRestitutionEdit(text)||offerSlopeFrictionEdit(text)||offerClassLeverArmEdit(text)||offerPointPairRightEdit(text)||offerRelativePressurePairEdit(text)||offerScopedPressureDepthEdit(text)||offerScopedDropPairEdit(text)))return;
  clearPhotoReviewCard();
  yieldStagedToNewQuestion();
  supersedeAgentReview();
  cancelActiveParse();
  const flight = new AbortController();
  _parseAbort = flight; if(photoTextSource)photoRouteFlight=flight;
  activeTextReview = {flight, text};
  registerEpochAborter(flight);   // O-004：场景换代即中止航班
  const epoch0 = sceneEpoch;      // O-004：响应采纳前必核对——过期响应不得写 agentPlan/评审面板
  agentPerf = [];
  setAgentStage('parsing', '等待文字解析回复');
  setParseStatus(/牛顿摆/.test(text)&&/弹簧/.test(text) ? '等待完整审题方案；画布暂不变化，确认后才逐步安装。' : '等待文字解析回复…', false, true);
  const t0 = performance.now();
  const ticker = setInterval(() => {
    const s = Math.round((performance.now() - t0) / 1000);
    if (sceneEpoch !== epoch0 || _parseAbort!==flight) return;   // O-004：换代后进度文案也不许再写
    setParseStatus(formatParseStageStatus('文字题目', s), false, true);
  }, 5000);
  try {
    const out = await parseWithRetry('/api/parse-text', { text }, true, flight.signal);
    if (flight.signal.aborted || sceneEpoch !== epoch0) { if (sceneEpoch !== epoch0) staleStats.parseDrops++; return; }   // O-004：过期即弃（用户重解析的 cancelled 不算场景债）
    if (!currentQuestionMatches(text) || (photoTextSource && photoTextSource.revision!==photoEvidenceRevision)) {
      setAgentStage('idle','题面已更改，需要重新审题');
      setParseStatus('题面与本次送审文字不一致，已忽略旧回复。请按当前题面重新审题；旧画布保留。',true);
      return;
    }
    if (!out.ok) {
      // A rejected question has no current plan. Don't leave the last plan's Apply action attached to it.
      if (out.code === 'explicit-question-mismatch') clearQuestionEvidence();
      setAgentStage('error','文字审题未通过');
      if(photoTextSource&&photoTextSource.revision===photoEvidenceRevision){
        setParseStatus('文字审题未通过：'+out.error+'。原画布保留，可修改转写并重新核对。',true);
        offerPhotoTextReview(photoTextSource.questionImage,text);
      } else setParseStatus('解析失败：'+out.error+'（可重试，或改用内置示例）',true,false,'text');
      return;
    }
    const explanation = sourceExplanation(text);
    if (explanation) { rejectUnbuildablePlan(explanation); return; }
    applyExplicitTextRestitution(out, text);
    agentStandalone = textBuildMode(text) === 'new';
    if (adoptServerParse(out,null,photoTextSource,text)) {
      const mName = (out.modelUsed ? String(out.modelUsed).split('/').pop() : (serverModelName || 'AI 模型'));
      const elSec = ((performance.now() - t0) / 1000).toFixed(1);
      $('parseSrcBadge').textContent = `${mName} · ${elSec}s`;
      const setup=agentPlan?.cradleSpring, cart=agentPlan?.classCartImpact;
      setParseStatus(pressureBindingNotices.get(agentPlan) || (cart?.gates ? cart.gates.map(g=>gateReviewLine(g,cart)).join('；')+'。确认后一起创建；仅计车心穿过开口。' : setup ? `${setup.n} 个摆球，弹簧接${setup.endName}。${setup.notice}`
        : `文字要求解析完成（${mName}，耗时 ${elSec}s）。请检查/修正/勾选变更后再创建实体`));
    }
  } catch (e) {
    // O-004：航班 abort=用户取消或场景换代，语义都是丢弃；超时（内部 ctrl）不进此分支，自愈不受影响
    if (flight.signal.aborted || sceneEpoch !== epoch0) { if (sceneEpoch !== epoch0) staleStats.parseDrops++; return; }
    if (e && e.name === 'AbortError' && !retried) {   // R6-F5 超时自愈（与题图通道同口径）
      parseBusy = false;
      setParseStatus('解析超时（170s），上游偶发慢——自动重试一次…', false, true);
      return parseTextQuestion(true,photoTextSource);
    }
    setAgentStage('error', '解析失败');   // AG-93：同上
    setParseStatus(e && e.name === 'AbortError'
      ? '解析超时（170s，已自动重试过一次），可再手动重试或精简要求描述'
      : '解析请求失败（网络或服务不可用）。可重试，或改用内置示例', true, false, 'text');
  } finally {
    clearInterval(ticker);
    unregisterEpochAborter(flight);
    if (_parseAbort === flight) {
      _parseAbort = null;
      if (activeTextReview?.flight === flight) activeTextReview = null;
      if (parseBusy && sceneEpoch !== epoch0) {
        // This flight still owns the waiting badge: a new review or a full panel reset would have replaced it.
        setAgentStage('idle','画布已切换，旧审核已取消');
        setParseStatus('画布已切换，旧的文字审核已取消。可继续输入新题。');
      } else if (parseBusy) {
        parseBusy = false;
        $('btnParse').disabled = false;
        $('btnParseText').disabled = false;
        $('btnFixtureParse').disabled = false;
      }
    }
  }
}

async function loadFixtureParse() {
  if (parseBusy) return;
  const sel = document.getElementById('fixtureSel');
  loadFixtureData((sel && sel.value) || 'incline');
}

async function loadFixtureData(name) {
  supersedeAgentReview();
  clearCurveForceCard();
  const owner = {epoch:sceneEpoch, draft:$('agentTextReq').value.trim(), flight:new AbortController()};
  pendingFixtureReview = owner;
  registerEpochAborter(owner.flight);
  const owns = () => pendingFixtureReview === owner && !owner.flight.signal.aborted
    && sceneEpoch === owner.epoch && currentQuestionMatches(owner.draft);
  try {
    const resp = await fetch(`./tools/fixtures/parse-${name}.json`, {signal:owner.flight.signal});
    if (!resp.ok) throw new Error('Fixture HTTP '+resp.status);
    const raw = await resp.json();
    if (!owns()) { staleStats.parseDrops++; return null; }
    const sel = document.getElementById('fixtureSel');
    if (sel && [...sel.options].some((o) => o.value === name)) sel.value = name;   // 下拉回显当前 fixture
    const plan = adoptParse(raw, `已载入本地示例解析数据「${raw.questionType || name}」（fixture，非真实模型输出）`);
    if(plan) adoptedFixtureDrafts.set(plan,owner.draft);
    return plan;
  } catch (e) {
    if (owns()) setParseStatus('示例数据读取失败', true);
    return null;
  } finally {
    unregisterEpochAborter(owner.flight);
    if (pendingFixtureReview === owner) pendingFixtureReview = null;
  }
}

// 外部喂入解析结果（真实模型输出回归用）：与 fixture 走同一条 normalizeParse 生产路径
function adoptParse(raw, statusLine, standalone = true) {
  clearQuestionEvidence();
  const n = normalizeParse(raw);
  if (!n.ok) { setParseStatus('解析结果无效：' + n.errors.join('; '), true); return null; }
  if (n.plan.unsupportedAutoBuild) {
    rejectUnbuildablePlan(n.plan.unsupportedAutoBuild);
    return null;
  }
  agentPlan = n.plan;
  adoptedAgentPlanSignature.set(agentPlan, canonicalAgentPlan(agentPlan));
  agentStandalone = standalone;   // R6-F5：示例数据=完整独立题目（与题图通道同语义）；loadParseMixed=文字通道混合语义
  agentPlan.autoTags = deriveTagsFromPlan(n.plan);   // Agent 自动标签
  agentPlanApplied = false;
  agentCorrections = [];
  agentPatchRounds = 0;   // 全新计划：修订轮数清零
  renderParseResult(n.errors);
  setAgentStage('parsed', '解析完成，检查/修正后创建实体');
  setParseStatus(statusLine || '解析结果已载入，请检查/修正后再创建实体');
  return n.plan;
}

// 解析计划的实体匹配（预览与执行共用同一条路径，保证勾选清单与实际一致）
function matchOverrides(overrides) {
  const mixed = !agentStandalone && doc.entities.length > 0;
  const usedIds = new Set();
  return overrides.map((o, idx) => {
    let reuseId = null;
    if (mixed) {
      const cand = doc.entities.find((e) => e.type === o.type && !usedIds.has(e.id)
        && (e.physics.body || 'dynamic') === (o.physics.body || 'dynamic'));
      if (cand) { reuseId = cand.id; usedIds.add(cand.id); }
    }
    return { o, idx, reuseId };
  });
}

// 构建逐条接受/拒绝的变更清单（renderParseResult 尾部调用，agentPlan 三处来源统一覆盖）
function gateReviewLine(g,cart){
  const label={x:'X',y:'Y',z:'Z',width:'开口宽',height:'门高'};
  const fmt=v=>Number(v.toFixed(2))===v?v.toFixed(2):String(v);
  return '光电门 '+g.label+' → '+(g.target===cart.left?'左车':'右车')+
    '，中心 ('+g.pos.map(fmt).join(', ')+') m，开口宽 '+fmt(g.width)+
    ' m，门高 '+fmt(g.height)+' m'+(g.defaults.length?'（默认：'+g.defaults.map(k=>label[k]).join('、')+'）':'');
}

function buildChangePreview() {
  const box = $('changePreview'), list = $('changePreviewList');
  if (!box || !list) return;
  agentChanges = [];
  if (!agentPlan) { box.style.display = 'none'; return; }
  if (!agentPlan.gravityDefault) {
    agentChanges.push({ type: 'gravity', idx: null, label: `调整重力 → ${agentPlan.gravity} m/s²`, skipped: false });
  }
  if (agentPlan.G != null) {
    agentChanges.push({ type: 'G', idx: null, label: `设置场景引力常数 G → ${agentPlan.G}`, skipped: false });
  }
  const matches = matchOverrides(planToOverrides(agentPlan));
  for (const { o, idx, reuseId } of matches) {
    if (reuseId) {
      const e = getEntity(doc, reuseId);
      const diffs = [];
      for (const sect of ['params', 'physics', 'transform']) {
        const oldS = e[sect] || {}, newS = o[sect] || {};
        for (const [k, v] of Object.entries(newS)) {
          if (k === 'linvel' || k === 'angvel') continue;   // 向量太长，摘要略
          const ov = oldS[k];
          if (ov !== undefined && ov !== v && typeof v !== 'object') diffs.push({ k, ov, v });   // AG-548：结构化,渲染层给样式
        }
      }
      agentChanges.push({
        type: 'entity', idx, reuseId,
        label: `更新已有 ${o.type}「${e.name || o.type}」`,
        detail: diffs.length ? '' : '位置/参数按题给重设',
        diffs: diffs.slice(0, 4),   // AG-548：diff 段数组（渲染旧值删除线/新值琥珀）
        skipped: false,
      });
    } else {
      const cart=agentPlan.classCartImpact, g=cart?.gates?.find(x=>x.gate===o.planIdx&&o.type==='timer');
      if(g){agentChanges.push({type:'entity',idx,reuseId:null,label:'新建 '+gateReviewLine(g,cart),skipped:false});continue;}
      agentChanges.push({ type: 'entity', idx, reuseId: null, label: `新建 ${o.type}「${o.name || o.type}」`, skipped: false });
    }
  }
  if (agentPlan.joint && (agentPlan.kind === 'rotation' || agentPlan.kind === 'hinge')) {
    const jn = agentPlan.joint.type === 'revolute' ? '铰链转轴' : '径向滑槽';
    agentChanges.push({
      type: 'joint', idx: null,
      label: `建立${jn}约束（${(agentPlan.entities[agentPlan.joint.from] || {}).name || `实体${agentPlan.joint.from}`} → ${(agentPlan.entities[agentPlan.joint.to] || {}).name || `实体${agentPlan.joint.to}`}）`,
      detail: '所依赖实体被拒绝时自动跳过', skipped: false,
    });
  }
  // 删除类变更（AG-R1）：removals 在建场前执行——「把小球换成方块」类指令先删后建才不会误删新建体
  let rSeq = 0;
  for (const rm of (agentPlan.removals || [])) {
    const hit = findLocalEntities(rm);
    agentChanges.push({
      type: 'remove', idx: rSeq++,
      targetIds: hit.map((e) => e.id),
      label: hit.length
        ? `删除已有 ${hit.length === 1 ? `「${hit[0].name}」` : `${hit.length} 个匹配「${rm}」的对象`}`
        : `删除「${rm}」（当前场景无匹配）`,
      // AG-532：未命中时列场景现有对象候选（前 3）辅助人工改词——「红色的球」类描述不命中时不再只给一句空话
      detail: hit.length ? '' : (() => {
        const cands = (doc.entities || []).slice(0, 8).map((x) => x.name).filter(Boolean).slice(0, 3);
        return cands.length ? `未找到匹配，将跳过。场景现有：${cands.join('、')}` : '未找到匹配对象，将跳过';
      })(),
      skipped: hit.length === 0,
    });
  }
  let aSeq = 0;
  for (const at of (agentPlan.attaches || [])) {
    agentChanges.push({
      type: 'attach', idx: aSeq++,
      label: `连接${at.type === 'rope' ? '绳' : '弹簧'}（`
        + ((agentPlan.entities[at.from] || {}).name || ('实体' + at.from)) + ' → '
        + ((agentPlan.entities[at.to] || {}).name || '（布局自动补墙）')
        + (at.type === 'spring'
          ? ('，k=' + (at.stiffness ?? '—') + ' N/m，原长 ' + (at.restLength ?? '—') + ' m')
          : ('，绳长 ' + (at.length ?? '—') + ' m')) + '）',
      detail: '所依赖实体被拒绝时自动跳过', skipped: false,
    });
  }
  // 渲染勾选清单
  list.innerHTML = '';
  agentChanges.forEach((c, i) => {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;align-items:flex-start;gap:6px;padding:3px 2px;cursor:pointer;font-size: 12px;color:var(--dim)';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !c.skipped;
    // UI-556：取消勾选的行要看得出来（整行降透明），勾回即恢复
    const syncDim = () => { row.style.opacity = cb.checked ? '1' : '.45'; };
    cb.onchange = () => { agentChanges[i].skipped = !cb.checked; syncDim(); };
    const txt = document.createElement('span');
    txt.textContent = c.label;
    if (c.diffs && c.diffs.length) {   // AG-548：旧值删除线灰、新值琥珀（全 textContent 零注入）
      const wrap = document.createElement('span');
      wrap.style.cssText = 'display:inline-flex;flex-wrap:wrap;gap:2px 8px;margin-left:4px';
      for (const d of c.diffs) {
        // 单 span 完整文本「k ov → v」:可选中复制+测试断言可匹配(p18 实锤,拆碎 span 破坏文本完整性)
        const seg = document.createElement('span');
        seg.style.cssText = 'font-family:var(--mono);font-size: 11px;color:var(--dim)';
        seg.textContent = `${d.k} ${d.ov}→${d.v}`;
        wrap.appendChild(seg);
      }
      row.append(cb, txt, wrap);
    } else {
      if (c.detail) txt.textContent += `（${c.detail}）`;
      row.append(cb, txt);
    }
    syncDim();
    list.appendChild(row);
  });
  // 全选/全不选工具行（条目多时逐个点很磨；默认全选语义不变）
  if (agentChanges.length >= 3) {
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:6px;margin-bottom:4px';
    const mkToggle = (txt, on) => {
      const b = document.createElement('button');
      b.textContent = txt;
      b.style.cssText = 'font-size: 11px;padding:1px 8px';
      b.onclick = () => { for (const cb of list.querySelectorAll('input[type=checkbox]')) { cb.checked = on; cb.onchange(); } };
      return b;
    };
    bar.append(mkToggle('全选（全部应用）', true), mkToggle('全不选（都不应用）', false));
    list.appendChild(bar);
  }
  box.style.display = agentChanges.length ? 'block' : 'none';
}

let serverModelName = '';        // /api/status 回传的解析模型名（徽章随实走模型）
function renderParseResult(warnings = []) {
  const plan = agentPlan;
  setCopilotSeg('build');
  $('parseResultGrp').style.display = 'block';
  $('btnApplyParse').hidden = false;
  $('btnApplyParse').style.removeProperty('display');
  if ($('parseEditDetails')) $('parseEditDetails').open = false;
  if ($('parseEditSummary')) $('parseEditSummary').textContent = `已解析实体与参数微调（${plan.entities.length} 个对象，点击展开）`;
  uncollapseSolver();
  syncSolverEmpty();
  const badge = $('parseSrcBadge');
  badge.textContent = plan.fixture ? '示例数据' : '真实模型解析';
  badge.title = plan.fixture ? '未调用模型，本地示例数据' : `真实解析模型：${serverModelName || '未知（服务端未报）'}`;
  badge.className = 'badge' + (plan.fixture ? ' given' : '');

  // 元信息（模型字符串一律 textContent，不做 innerHTML）
  const meta = $('parseMeta');
  meta.innerHTML = '';
  const m1 = document.createElement('div');
  m1.className = 'pmeta';
  const typeCell = mrow('题型');
  const confCell = mrow('置信度');
  m1.append(typeCell, confCell);
  meta.appendChild(m1);
  if (!agentPlanApplied) {
    const modeRow = document.createElement('label');
    modeRow.style.cssText = 'display:flex;gap:6px;align-items:center;margin:5px 0';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'replaceSceneForQuestion';
    cb.checked = agentStandalone;
    cb.onchange = () => { agentStandalone = cb.checked; renderParseResult(warnings); };
    modeRow.append(cb, document.createTextNode(agentStandalone ? '独立新题，创建时替换当前场景（可撤销）' : '修改当前场景，勾选后改为独立新题'));
    meta.appendChild(modeRow);
  }
  typeCell.querySelector('.v').textContent = plan.questionType;
  typeCell.querySelector('.v').title = plan.questionType;
  const confV = confCell.querySelector('.v');
  confV.textContent = (plan.confidence * 100).toFixed(0) + '%';
  confV.title = '模型自报置信度：<70% 红=务必逐项核对，70~85% 建议核对，≥85% 正常';
  // 置信度色阶：<70% 红（逐项核对）、≥70% 正常
  confV.style.color = plan.confidence < 0.7 ? 'var(--danger)' : (plan.confidence < 0.85 ? 'var(--accent-hi)' : 'var(--text)');
  if (plan.readiness === 'schematic' || plan.motionNote) {
    const note = document.createElement('div');
    note.className = 'pgoal-line';
    note.style.whiteSpace = 'normal';
    note.style.color = 'var(--accent-hi)';
    note.textContent = `${plan.readiness === 'schematic' ? '示意场景 · ' : '物理条件 · '}${plan.motionNote || ''}`;
    meta.appendChild(note);
  }
  if (plan.goal) {
    const gv = document.createElement('div');
    gv.className = 'pgoal-line';
    gv.textContent = '目标：' + plan.goal;
    gv.title = plan.goal;
    meta.appendChild(gv);
  }
  // A1 拆题简报：已知量/未知量/考点/解题路线分步条目（teaching.js 确定性构造，非灰字墙）
  renderBriefCard(meta, plan);
  // 重力（可编辑）
  const grow = document.createElement('div');
  grow.className = 'frow';
  grow.innerHTML = `<label style="flex:0 0 auto;font-size: 11px;color:var(--dim)">重力</label>
    <input type="number" step="0.1" min="0" max="50" style="flex:1"><span class="u">m/s²</span>
    <span class="badge" style="margin-left:6px"></span>`;
  const gInput = grow.querySelector('input');
  gInput.value = plan.gravity;
  gInput.onchange = () => {
    const v = Number(gInput.value);
    if (!Number.isFinite(v) || v < 0 || v > 50) {
      // UI-553：重力行同款 .bad 反馈（与 numRow 双标准问题一并收口）
      gInput.classList.add('bad');
      setTimeout(() => { if (gInput.isConnected) { gInput.classList.remove('bad'); gInput.value = plan.gravity; } }, 2200);
      return;
    }
    gInput.classList.remove('bad');
    recordCorrection('gravity', plan.gravity, v);
    plan.gravity = v;
  };
  grow.querySelector('.badge').textContent = plan.gravityDefault ? '默认' : '题给';
  grow.querySelector('.badge').className = 'badge' + (plan.gravityDefault ? '' : ' given');
  // AG-529：国内教材大量题按 g=10 出题——gravityDefault(9.81)时给一键切换,理论对照不再系统性偏 ~2%
  if (plan.gravityDefault) {
    const g10 = document.createElement('button');
    g10.textContent = '按 g=10';
    g10.title = '题目按 g=10 m/s² 出题时一键切换（国内教材常用值），也可直接在输入框改任意值';
    g10.style.cssText = 'flex:none;padding:1px 8px;font-size: 11px;background:transparent;border:1px solid var(--line-strong);border-radius:var(--r-ctl);color:var(--dim);cursor:pointer';
    g10.onmouseenter = () => { g10.style.borderColor = 'var(--accent)'; g10.style.color = 'var(--accent-hi)'; };
    g10.onmouseleave = () => { g10.style.borderColor = 'var(--line-strong)'; g10.style.color = 'var(--dim)'; };
    g10.onclick = () => {
      const v = Number(gInput.value) === 10 ? 9.81 : 10;
      gInput.value = v;
      recordCorrection('gravity', plan.gravity, v);
      plan.gravity = v;
      plan.gravityDefault = false;
      grow.querySelector('.badge').textContent = '题给';
      grow.querySelector('.badge').className = 'badge given';
      toast(`重力按 g=${v} m/s²（理论对照将用此值）`);
    };
    grow.appendChild(g10);
  }
  meta.appendChild(grow);
  // 环境条件（Goal 七：环境条件字段，非空才显示）
  if (plan.environment) {
    const ev = document.createElement('div');
    ev.className = 'pgoal-line';
    ev.textContent = '环境：' + plan.environment;
    ev.title = plan.environment;
    meta.appendChild(ev);
  }
  if (warnings.length) {
    const w = document.createElement('div');
    w.className = 'hint';
    w.style.color = 'var(--danger)';
    w.textContent = '警告: ' + warnings.join('; ');
    meta.appendChild(w);
  }

  // 实体行
  const box = $('parseEntities');
  box.innerHTML = '';
  // 摩擦与恢复系数均属成对属性：与 planToOverrides 建场口径一致，预览同步对齐默认值
  const rampEnt = plan.entities.find((x) => x.type === 'ramp');
  const dynPair = plan.entities.filter((x) => x.type === 'sphere' || (x.type === 'box' && !x.given.fixed) || x.type === 'cylinder');
  const ballEnt0 = plan.entities.find((x) => x.type === 'sphere');
  const pairF = [ballEnt0 ? ballEnt0.given.friction : null, rampEnt ? rampEnt.given.friction : null].filter((v) => v != null);
  const pairFriction = pairF.length ? Math.min(...pairF) : null;
  const pairE = [...new Set(dynPair.map((x) => x.given.restitution).filter((v) => v != null))];
  const pairRestitution = dynPair.length >= 2 && pairE.length === 1 ? pairE[0] : null;
  plan.entities.forEach((e, i) => {
    const row = document.createElement('div');
    row.className = 'pe-row';
    const head = document.createElement('div');
    head.className = 'pe-head';
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = e.name;
    const ty = document.createElement('span');
    ty.className = 'ty';
    ty.style.cssText = 'font-family:var(--mono);font-size: 11px;color:var(--dim)';
    ty.textContent = registry.getComponent(e.type).label;
    const conf = document.createElement('span');
    conf.className = 'conf';
    conf.textContent = e.confidence != null ? (e.confidence * 100).toFixed(0) + '%' : '--';
    // UI-552：单实体置信度复用总体同款色阶，弱项可扫读
    if (e.confidence != null) conf.style.color = e.confidence < 0.7 ? 'var(--danger)' : (e.confidence < 0.85 ? 'var(--accent)' : 'var(--faint)');
    head.append(nm, ty, conf);
    // AG-547：多实体评审折叠——16 实体×4 字段超长难扫;头行点击 toggle,非首实体默认收起
    if (plan.entities.length > 4) {   // >4 才折叠:2~3 实体全展开更好改(p1 实锤),16 实体才需要收起扫读
      head.style.cursor = 'pointer';
      head.title = '点击展开/收起该实体的可编辑字段';
      const caret = document.createElement('span');
      caret.textContent = '▸';
      caret.style.cssText = 'color:var(--faint);font-size: 10px;transition:transform .15s;flex:none';
      head.appendChild(caret);
      const collapsed = i !== 0;
      let open = !collapsed;
      const syncFold = () => {
        grid.style.display = open ? '' : 'none';
        caret.style.transform = open ? 'rotate(90deg)' : 'rotate(0deg)';
      };
      head.onclick = (ev) => {
        if (ev.target.closest('input,select,button')) return;   // 表单控件点击不折叠
        open = !open; syncFold();
      };
      requestAnimationFrame(syncFold);
    }
    row.appendChild(head);
    const grid = document.createElement('div');
    grid.className = 'pgrid';
    for (const [key, label, unit, def, range, opts = {}] of (PEDIT[e.type] || [])) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const lab = document.createElement('label');
      lab.textContent = label;
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.step = 'any';
      const given = plan.entities[i].given;
      const inferredKeys = Array.isArray(plan.entities[i].inferred) ? plan.entities[i].inferred : [];
      const isDynPair = e.type === 'sphere' || (e.type === 'box' && !given.fixed) || e.type === 'cylinder';
      const defVal = (e.type === 'sphere' && key === 'friction' && pairFriction != null) ? pairFriction
        : (isDynPair && key === 'restitution' && pairRestitution != null) ? pairRestitution
        : def;
      const val = given[key] !== undefined ? given[key] : defVal;
      const blankMissing = !!opts.blankMissing && given[key] === undefined;
      inp.value = blankMissing ? '' : fmtNum(val);
      inp.placeholder = blankMissing ? '未给' : '';
      inp.dataset.key = key;
      inp.dataset.entityIndex = String(i);
      const src = document.createElement('span');
      const isInferred = given[key] !== undefined && inferredKeys.includes(key);
      src.className = 'badge' + (given[key] !== undefined ? ' given' : '');
      const absentLabel = opts.blankMissing ? '未给' : '默认';
      src.textContent = isInferred ? '推断' : (given[key] !== undefined ? '题给' : absentLabel);
      // UI-554：归因徽标给教师解释（题给/默认/未给/推断各是什么口径）
      src.title = isInferred ? '推断：模型推算值，建议核对（改动后自动转为题给）'
        : (given[key] !== undefined ? '题给：题目原文明示的数值'
          : (opts.blankMissing ? '未给：题目未给出该语义量；留空不会写入 plan.given' : '默认：组件缺省值（题目未给出）'));
      inp.onchange = () => {
        const resetBad = () => {
          inp.classList.add('bad');
          inp.title = `允许范围 ${range[0]} ~ ${range[1]}${unit ? ' ' + unit : ''}`;
          setTimeout(() => { if (inp.isConnected) { inp.classList.remove('bad'); inp.value = blankMissing && given[key] === undefined ? '' : fmtNum(val); } }, 2200);
        };
        // 可选斜面语义量允许清空：清空=删除 given 键，绝不是把 0 偷偷写回题给。
        if (opts.blankMissing && inp.value.trim() === '') {
          if (given[key] !== undefined) {
            recordCorrection(`entities[${i}].${key}`, val, null);
            delete given[key];
          }
          if (inferredKeys.includes(key)) inferredKeys.splice(inferredKeys.indexOf(key), 1);
          inp.classList.remove('bad');
          src.textContent = '未给';
          src.className = 'badge';
          return;
        }
        const v = Number(inp.value);
        if (!Number.isFinite(v) || v < range[0] || v > range[1]) {
          // UI-553：与检查器 numRow 同款反馈，不再静默还原
          resetBad();
          return;
        }
        inp.classList.remove('bad');
        recordCorrection(`entities[${i}].${key}`, val, v);
        plan.entities[i].given[key] = v;
        if (inferredKeys.includes(key)) inferredKeys.splice(inferredKeys.indexOf(key), 1);   // 用户改过=接管归因
        src.textContent = '题给';
        src.className = 'badge given';
      };
      cell.append(lab, inp);
      if (unit) { const u = document.createElement('span'); u.className = 'u'; u.textContent = unit; cell.appendChild(u); }
      cell.appendChild(src);
      grid.appendChild(cell);
    }
    addParseSemanticEditors(grid, e, i);
    row.appendChild(grid);
    box.appendChild(row);
  });

  // 观察 / 固定点 / 关键点 / 未知 / 无法确定 / 假设（Goal 七字段清单逐项落点）
  const lists = $('parseLists');
  lists.innerHTML = '';
  appendList(lists, '要求观察', plan.observations);
  appendList(lists, '固定点', plan.anchorPoints);
  appendList(lists, '关键点', plan.keyPoints);
  appendList(lists, '未知量', plan.unknowns);
  appendList(lists, '无法确定（需确认）', plan.uncertain);
  appendList(lists, '假设', plan.assumptions);
  buildChangePreview();
}

function mrow(k) {
  const d = document.createElement('div');
  d.innerHTML = `<div class="k"></div><div class="v" style="font-family:var(--mono);font-size: 13px;color:var(--accent)"></div>`;
  d.querySelector('.k').textContent = k;
  return d;
}

function appendList(parent, title, items) {
  if (!items || !items.length) return;
  const t = document.createElement('div');
  t.className = 'k';
  t.style.cssText = 'font-size: 11px;color:var(--faint);margin-top:8px';
  t.textContent = title;
  const ol = document.createElement('ol');
  ol.className = 'plist';
  for (const it of items) {
    const li = document.createElement('li');
    li.textContent = it;
    ol.appendChild(li);
  }
  parent.append(t, ol);
}

// A1 拆题简报卡：已知量（2 列键值网）/考点/解题路线（单行横向公式条）——建场前
// 学生先看懂题再动 Scene。数字全部确定性来自 plan+doc（briefFromPlan），模型不参与。
function hydrostaticProbeReadouts() {
  return doc.entities.filter(e=>e.type==='pressureProbe'&&e.params?.agentPressureProbes).map(e=>({
    e, rec:runtime.sensorReadings.get(e.id), readName:e.name.replace(/\s*·\s*[0-9.]+\s*m\s*$/iu,'')
  }));
}

function updateHydroProjectionReadout() {
  const panel=$('hydroProjectionReadout');
  if(!panel)return;
  // Commit-only HUD: partial plans and readouts from parked worlds are not observations.
  let lines=[];
  if(runtime?.sensorReadings.size>=2&&!provisionalSceneInstall()){
    const probes=hydrostaticProbeReadouts();
    if(probes.length===2&&new Set(probes.map(({e})=>e.params.pressureTankId)).size===2&&
       probes.every(({e,rec})=>e.visible!==false&&rec?.kind==='hydrostatic'&&
         getEntity(doc,e.params.pressureTankId)?.type==='tank'&&
         (rec.status!=='wet'||rec.tankId===e.params.pressureTankId))){
      lines=probes.map(({readName,rec})=>rec.status==='wet'
        ? `${readName} · 水面下 ${rec.depth.toFixed(2)} m · ${rec.gaugePa.toFixed(2)} Pa`
        : `${readName} · 槽外无液体读数`);
    }
  }
  if(panel.hidden!==!lines.length)panel.hidden=!lines.length;
  setTxt(panel,lines.length?'静水表压 · 探头读数\n'+lines.join('\n'):'');
}

function renderHydrostaticRows(table) {
  table.replaceChildren();
  for(const {e,rec,readName} of hydrostaticProbeReadouts()){
    const row=document.createElement('div');
    row.textContent=rec?.status==='wet'?`${readName} · 水面下 ${rec.depth.toFixed(2)} m · 表压 ${rec.gaugePa.toFixed(2)} Pa${rec.absolutePa!=null?` · 绝压 ${rec.absolutePa.toFixed(2)} Pa`:''}`:
      `${e.name} · 槽外无液体读数`;
    table.appendChild(row);
  }
}

function renderBriefCard(parent, plan) {
  const br = briefFromPlan(plan, agentPlanApplied ? doc : null);
  if (!br.known.length && !br.unknown.length && !br.route) return;   // 没料不占版面
  const wrap = document.createElement('div');
  wrap.className = 'brief-card';
  const h = document.createElement('div');
  h.className = 'brief-head';
  const hl = document.createElement('span');
  hl.textContent = '拆题简报';
  h.appendChild(hl);
  if (br.known.length) {
    const hr = document.createElement('span');
    hr.textContent = `${br.known.length} 项已知`;
    h.appendChild(hr);
  }
  wrap.appendChild(h);
  if (br.topics.length) {
    const tp = document.createElement('div');
    tp.className = 'brief-topic';
    tp.textContent = '考点：' + br.topics.join(' · ');
    tp.title = br.topics.join('；');
    wrap.appendChild(tp);
  }
  if(agentPlanApplied&&br.family==='liquid'&&singleFloatingParts()){
    const read=document.createElement('div');
    read.dataset.floatingWindow='';
    read.style.cssText='margin-top:4px;padding:5px 7px;border:1px solid var(--line);border-radius:6px;font-size:13px;line-height:1.4';
    wrap.appendChild(read);
    floatingReadout=read;
    // First render happens before the new card is attached to the document.
    queueMicrotask(updateFloatingReadout);
  }
  if(br.family==='hydrostatic'&&agentPlanApplied){
    const table=document.createElement('div');
    table.dataset.hydrostaticReadout='';
    table.style.cssText='margin-top:4px;padding:5px 7px;background:var(--panel);border:1px solid var(--line);border-radius:6px;font-size:13px;line-height:1.45';
    renderHydrostaticRows(table);
    if(table.children.length)wrap.appendChild(table);
  }
  if (br.known.length) {
    const kv = document.createElement('div');
    kv.className = 'brief-known-grid';
    for (const k of br.known) {
      const cell = document.createElement('div');
      cell.className = 'brief-known-cell';
      cell.title = `${k.label} = ${k.value}`;
      const kk = document.createElement('span');
      kk.className = 'brief-known-k';
      renderSubLineEl(kk, k.label);
      const kvv = document.createElement('span');
      kvv.className = 'brief-known-v';
      renderSubLineEl(kvv, k.value);
      cell.append(kk, kvv);
      kv.appendChild(cell);
    }
    wrap.appendChild(kv);
  }
  if (br.route) {
    const rh = document.createElement('div');
    rh.className = 'brief-head';
    rh.style.marginTop = '2px';
    rh.textContent = '解题路线';
    wrap.appendChild(rh);
    const ol = document.createElement('ol');
    ol.style.cssText = 'list-style:none;margin:2px 0 0;padding-left:0';
    for (let si = 0; si < br.route.length; si++) {
      const step = br.route[si];
      const li = document.createElement('li');
      li.className = 'brief-step';
      const st = document.createElement('div');
      st.className = 'brief-step-t';
      st.textContent = `${si + 1}. ${step.title}`;
      st.title = step.title;
      const sd = document.createElement('div');
      sd.className = 'brief-step-f';
      renderSubLineEl(sd, step.detail);
      sd.title = step.detail;
      li.append(st, sd);
      ol.appendChild(li);
    }
    wrap.appendChild(ol);
  }
  if (agentPlanApplied && doc?.entities?.some((e) => e.source === 'agent')) {
    appendEntityProbeBar(wrap);
  }
  parent.appendChild(wrap);
}

function recordCorrection(field, from, to) {
  if (from === to) return;
  agentCorrections.push({ field, from, to, at: new Date().toISOString() });
}

// 确认建场：全部经 window.MECH 白名单操作（与目录添加/Agent 未来调用同一条路径）。
// opts.vivid（面板「创建场景实体」按钮）：分批落场+分块探针，用户全程看得到搭建过程（AG-V2）；
// 默认（MECH.loadParse 等程序通道）：同步一次落场，行为与历史版本一致（测试兼容）。
let applyAgentBusy = false;   // UX-audit F1：vivid 建场分批 await 期间双击会交错重入（实测双击=双份弹簧）
function offerPlayingQuestionSwitch(opts, source) {
  const prior = {doc, epoch:sceneEpoch, revision:docEditRevision, plan:agentPlan, source};
  if (!source || $('agentTextReq')?.value.trim()!==source) {
    setParseStatus('当前文字与已解析的题目不一致。请重新解析；旧画布保持。', true);
    return;
  }
  setParseStatus('当前场景仍在播放或暂停。是否结束本次运行，并按已审题面创建新场景？取消会保留当前装置和新题方案。', false);
  const yes=document.createElement('button'), no=document.createElement('button');
  yes.id='btnConfirmPlayingQuestionSwitch';no.id='btnCancelPlayingQuestionSwitch';
  yes.type=no.type='button';yes.className='hot';
  yes.textContent='停止并创建新场景';no.textContent='保留当前场景';
  $('parseStatus').append(document.createElement('br'),yes,' ',no);
  yes.onclick=()=>{
    if (!yes.isConnected || prior.epoch!==sceneEpoch || prior.revision!==docEditRevision ||
        prior.doc!==doc || prior.plan!==agentPlan || parseBusy || $('agentTextReq')?.value.trim()!==prior.source) {
      if(yes.isConnected)setParseStatus('确认已过期，请核对当前题目后重新创建；未停止当前场景。',true);
      return;
    }
    yes.disabled=true;no.disabled=true;
    applyAgentPlan({...opts,playingSwitch:prior});
  };
  no.onclick=()=>{
    if(yes.isConnected)setParseStatus('已取消换题：旧场景照常，新题方案仍可确认。', false);
  };
}

function cradleInstalledFault(cradle,d,rt) {
  const balls=d.entities.filter(e=>e.type==='sphere');
  if (balls.length!==cradle.n || d.entities.filter(e=>e.type==='rope').length!==cradle.n ||
      d.entities.filter(e=>e.type==='spring').length!==1 || d.entities.some(e=>e.type==='ground'))
    return '牛顿摆实体或连接件没有全部创建';
  if((rt.linkFailures||[]).length || (agentVerifyCtx?.linkFailures||[]).length)
    return '牛顿摆的物理连接失败，不能保留半套装置';
  for (const {type,names} of cradle.edges) {
    const endIds=names.map(name=>d.entities.find(e=>e.name===name)?.id);
    const edge=d.entities.find(e=>e.type===type&&e.attach?.length===2&&endIds.every(id=>id&&e.attach.includes(id)));
    if(!edge||!rt.binds.get(edge.id)?.mesh||endIds.some(id=>!rt.binds.get(id)?.body))
      return '无法验证牛顿摆的 '+type+' 端点或运行绑定';
  }
  return null;
}

function refreshInstalledWorldCurves() {
  _curveHoverIdx=-1;
  $('curveTip').style.display='none';
  syncRecoilCurveControls();
  if(curvesOn){updateCurveLegend();drawCurves();}
}

// Provisional classroom installation parks the real previous runtime when exact rollback is needed.
// Keep the old solver and its meshes intact rather than approximating a paused frame by re-running it.
function parkCradleWorld(prior) {
  prior.cradlePreview=true;
  prior.mode=mode;prior.paused=paused;prior.follow=camFollowId;prior.userCamera=viewport.isUserCamOverridden();
  prior.zoom=viewport.camera.zoom;prior.cameraQ=viewport.camera.quaternion.toArray();
  prior.engine=runtime;
  prior.pieces=[...runtime.binds.values()].map(b=>b.mesh).concat(runtime._particleCollisionMarkers||[])
    .filter(o=>o?.parent).map(mesh=>({mesh,parent:mesh.parent}));
  bumpSceneEpoch();
  for(const {mesh,parent} of prior.pieces)parent.remove(mesh);
  runtime=new Runtime(RAPIER,M,viewport.scene);
  attachRegistry(runtime,registry);
  // Samples belong to the parked world, just like its time, trails and rigid bodies.
  // The provisional world must neither erase them nor render them under different entities.
  prior.curveSamples={curveData,recoilCurve};
  curveData=emptyCurveData();recoilCurve=emptyRecoilCurve();
  refreshInstalledWorldCurves();
  runtime.trailsOn=prior.engine.trailsOn;
  runtime.wantContactNormals=prior.engine.wantContactNormals;
  clearTimeout(_teachFreezeTimer);_teachHolding=false;clearTeachHoldChip();
  aiCamDirectOn=false;mode='edit';paused=false;camFollowId=null;
  viewport.clearUserCamOverride();
  $('stage').classList.remove('running');
}
function restoreCradleWorld(prior,draft=prior.source) {
  bumpSceneEpoch();
  const trial=runtime;
  runtime=prior.engine;prior.engine=null;
  trial.clear();
  doc=prior.doc;currentPresetId=prior.preset;
  ({curveData,recoilCurve}=prior.curveSamples);prior.curveSamples=null;
  refreshInstalledWorldCurves();
  stagedPending=null;stagedCanvas=prior.staged??null;
  mode=prior.mode;paused=prior.paused;camFollowId=prior.follow;
  for(const {mesh,parent} of prior.pieces)parent.add(mesh);
  selectedIds=[...prior.selection]; selectedId=selectedIds.at(-1)??null;
  $('stage').classList.toggle('running',mode==='run');
  $('agentTextReq').value=draft??'';
  setSceneNameInput(doc.name);
  viewport._groundIds=new Set(doc.entities.filter(e=>e.type==='ground').map(e=>e.id));
  viewport.setHighlights(selectedIds);
  viewport.camera.zoom=prior.zoom;viewport.camera.updateProjectionMatrix();
  const orbit=viewport.controls, damp=orbit.enableDamping, spin=orbit.autoRotate;
  orbit.enableDamping=false;orbit.autoRotate=false;
  viewport.snapToPose(prior.camera,prior.target);  // consume any motion left by the provisional view
  viewport.snapToPose(prior.camera,prior.target);
  viewport.camera.quaternion.fromArray(prior.cameraQ);
  viewport.camera.updateMatrixWorld(true);
  orbit.enableDamping=damp;orbit.autoRotate=spin;
  viewport._userCamOverride=prior.userCamera;
  syncAtwoodRopes();syncGizmoVisibility();viewport.markDirty();
  renderOutline();renderInspector();updateSimbarStatic();
}
function restoreFailedPlayingQuestion(prior, reason) {
  const draft=$('agentTextReq')?.value;
  const changedDraft=prior.cradlePreview&&prior.source!=null&&draft!=null&&draft.trim()!==prior.source;
  if(prior.cradlePreview&&prior.engine)restoreCradleWorld(prior,changedDraft?draft:prior.source);
  else restoreStagedPrior(prior,prior.source);
  agentPlan=prior.plan;
  if(agentPlan.cradleSpring||agentPlan.classCartImpact)agentPlanApplied=false;
  agentStandalone=true;
  // Draft text is not part of the physical transaction; don't undo the next question the teacher typed.
  if(changedDraft){
    agentPlanApplied=false;
    supersedeAgentReview();
    setAgentStage('idle','原装置已恢复，请审当前题面');
    setParseStatus((prior.cancelled?'已取消安装。':'新场景未通过：'+reason+'。')+
      '已恢复旧画布、视角和模拟时刻。保留你正在输入的新题，请重新审题。',!prior.cancelled);
    return;
  }
  renderParseResult([]);
  setAgentStage('parsed','原装置已恢复，新题方案保留');
  if(prior.cradlePreview){
    setParseStatus((prior.cancelled?'已取消安装。':'新场景未通过：'+reason+'。')+
      '已恢复旧画布、视角和模拟时刻；可重新确认建场。',!prior.cancelled);
  } else {
    setParseStatus('新场景未通过：'+reason+'。已恢复旧装置至初始态；新题方案仍可修改或重建。',true);
    autosave();saveSceneSnap();
  }
}

class PressureInstallFailure extends Error {}
class PhotogateInstallFailure extends Error {}

function gateOverrides(o,matches,created){
  const {sensorTargetPlanIdx,planIdx:_,...overrides}=o;
  if(o.type!=='timer')return overrides;
  const idx=matches.find(m=>m.o.planIdx===sensorTargetPlanIdx)?.idx;
  const target=getEntity(doc,created[idx]);
  if(target?.type!=='box'||target.physics.body!=='dynamic'||!target.params?.cartImpact)
    throw new PhotogateInstallFailure('「'+o.name+'」找不到已安装的指定小车');
  return {...overrides,attach:[target.id]};
}

function ensureInstalledGate(o,id,overrides){
  const gate=id&&getEntity(doc,id), bind=id&&runtime.binds.get(id);
  if(o.type==='timer'&&(!gate||gate.attach?.length!==1||gate.attach[0]!==overrides.attach[0]||bind?.collider||
      bind?.mesh?.userData?.photoWindow?.[0]!==o.params.height/2||bind?.mesh?.userData?.photoWindow?.[1]!==o.params.width/2||
      runtime.sensorReadings.get(id)?.kind!=='photogate'||
      gate.transform.pos.some((v,i)=>v!==o.transform.pos[i])||gate.params.width!==o.params.width||gate.params.height!==o.params.height))
    throw new PhotogateInstallFailure('「'+o.name+'」未能按题意绑定到小车和装置开口');
}

async function applyAgentPlan(opts = {}) {
  // agentPatchBusy 通行：patch 重放链自身单飞（agentPatchBusy 守卫），且它由 verify 的
  // finally 同步调度——此刻外层建的锁还没走到 finally 释放（微任务竞态实测吞掉 patch 的
  // apply→verify 不重跑→多烧一轮）。锁只挡用户双击。
  if (applyAgentBusy && !agentPatchBusy) { toast('正在建场，请等这一批完成'); return; }
  if (!agentPlan) { toast('没有可用的解析结果'); return; }
  if (!opts.patch && parseBusy) { toast('解析还没结束，旧场景保持。请等新方案。'); return; }
  if (!opts.patch && (supersededAgentReviews.has(agentPlan) ||
      !currentQuestionMatches(adoptedOrdinaryText.get(agentPlan) ?? adoptedFixtureDrafts.get(agentPlan)))) {
    supersedeAgentReview();
    setParseStatus('上一次审核已过期。请按当前题面重新审题；旧画布保留。',true);
    return;
  }
  if (['magneticMirror','uniformMagneticHelix'].includes(agentPlan.emFamily) && !agentStandalone && doc.entities.length) {
    setParseStatus('纯磁场粒子题不能与现有场景混合；请勾选“独立新题”确认替换，或先打开空画布。', true);
    return;
  }
  if ((agentPlan.physicalPendulum||agentPlan.physicalPendulumPair) && ((!agentStandalone&&doc.entities.length)||agentChanges.some(c=>c.skipped&&['entity','gravity','joint'].includes(c.type)))) {
    setParseStatus('均匀杆复摆需一起确认固定支点、摆杆和重力；不能混入原场景或省掉其中一件。',true);
    return;
  }
  if (agentPlan.contactLatch && ((!agentStandalone && doc.entities.length) ||
      agentChanges.some(c=>c.skipped&&['entity','gravity'].includes(c.type)))) {
    setParseStatus('首次接触后粘连须一起确认两个自由球的条件，不能混入原场景或省去一个球。',true);
    return;
  }
  if ((agentPlan.agentTankHeave||agentPlan.agentPressureProbes) && ((!agentStandalone && doc.entities.length) ||
      agentChanges.some(c=>c.skipped&&['entity','gravity'].includes(c.type)))) {
    setParseStatus(agentPlan.agentPressureProbes
      ? '静水压强需一起确认敞口槽、所有探头和重力；不能混入旧场或只选其中一件。'
      : '独立水槽对照需一起确认各水槽、样球与重力；不能混入旧场或只选其中一件。',true);
    return;
  }
  if(stagedCanvas?.doc===doc&&!agentStandalone){
    setParseStatus('分段物理装置不与另题混建；请确认“独立新题”再创建。',true);return;
  }
  const cradle=agentPlan.cradleSpring, dualPressure=!!agentPlan.pressureTankRefs, dualRod=!!agentPlan.physicalPendulumPair;
  if(cradle) {
    if(!agentStandalone || agentChanges.some(c=>c.skipped&&['entity','attach','gravity'].includes(c.type))) {
      setParseStatus('牛顿摆的摆球、绳、重力和弹簧须一起确认；不能只创建残缺装置。原画布保留。',true);return;
    }
    const recheck=cradleSpringReview(adoptedOrdinaryText.get(agentPlan) || '',agentPlan);
    if(!recheck||recheck.issue) {
      setParseStatus((recheck?.issue || '牛顿摆连接已改变，需重新审核')+'；原画布保留。',true);return;
    }
  }
  if(agentPlan.linearDragPair && (!agentStandalone || agentChanges.some(c=>c.skipped&&['entity','gravity'].includes(c.type)))) {
    setParseStatus('双球、重力和左右阻力必须作为一组确认；原画布保留。',true);return;
  }
  if(dualRod&&(!agentStandalone||rodPendulumPairSourceConflict(adoptedOrdinaryText.get(agentPlan)||'',agentPlan))){
    setParseStatus('双杆的铰点和释放条件必须合题并作为独立新题一起创建；原画布保留。',true);return;
  }
  const pairRoll=!!agentPlan.rollingPair, floatCubes=!!agentPlan.agentBuoyantCubes, impact=!!agentPlan.classCartImpact;
  const amp=!!agentPlan.amplitudePendulum;
  if(amp&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','attach','gravity'].includes(c.type))||
     !pendulumAmplitudeReview(adoptedOrdinaryText.get(agentPlan)||'',agentPlan)?.spec)){
    setParseStatus('两根轻绳与两组释放条件须作为独立新题共同确认；原画布保留。',true);return;
  }
  if(impact&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','gravity'].includes(c.type))||
      JSON.stringify(classCartImpactReview(adoptedOrdinaryText.get(agentPlan)||'',agentPlan)?.spec)!==JSON.stringify(agentPlan.classCartImpact))){
    setParseStatus('双车、唯一轨道和题给光电门须作为同一题共同确认，不能跳过必要部件或改变题给条件；原画布保留。',true);return;
  }
  if(agentPlan.orbitCompare&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','G','gravity'].includes(c.type))||
     classOrbitSourceConflict(adoptedOrdinaryText.get(agentPlan)||'',agentPlan))){
    setParseStatus('中心、两试验粒子、G 和零均匀重力要作为独立新题共同确认；原画布保留。',true);return;
  }
  if(agentPlan.leverBalance&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','joint','gravity'].includes(c.type))||
     classLeverSourceConflict(adoptedOrdinaryText.get(agentPlan)||'',agentPlan))){
    setParseStatus('一个铰支座、一根梁、两个砝码及原重力须作为独立新题共同确认；旧画布保留。',true);return;
  }
  if(agentPlan.cartRecoil&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','attach','gravity'].includes(c.type))||
     cartRecoilSourceConflict(adoptedOrdinaryText.get(agentPlan)||'',agentPlan))){
    setParseStatus('两车、共同轨面、静止释放和唯一压簧须一起确认，原画布保留。',true);return;
  }
  if(agentPlan.pointChargePair&&(!agentStandalone||agentChanges.some(c=>c.skipped&&c.type==='entity')||
     pointChargePairSourceConflict(adoptedOrdinaryText.get(agentPlan)||'',agentPlan))){
    setParseStatus('须一起确认两个固定源和各自的电场，不可混建或删减；原画布保留。',true);return;
  }
  if(agentPlan.elevatorScale&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','gravity'].includes(c.type))||
      elevatorScaleSourceConflict(adoptedOrdinaryText.get(agentPlan)||'',agentPlan))){
    setParseStatus('三个独立秤面、砝码和运动要求必须与题面一致并一起确认；原画布保留。',true);return;
  }
  if(floatCubes&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','gravity'].includes(c.type))||
      buoyantCubeSourceConflict(adoptedOrdinaryText.get(agentPlan)||'',agentPlan))){
    setParseStatus('两槽、两方块与重力须一起核对并创建；原画布保留。',true);return;
  }
  if(pairRoll&&(!agentStandalone||agentChanges.some(c=>c.skipped&&['entity','gravity'].includes(c.type))||
      !rollingPairReview(adoptedOrdinaryText.get(agentPlan)||'',agentPlan)?.spec)){
    setParseStatus('两滚动物、同斜面与重力必须一起审核和创建；原画布保留。',true);return;
  }
  const preview = planToOverrides(agentPlan);
  const priorTanks = new Set(doc.entities.filter(e => e.type === 'tank').map(e => e.id));
  const priorTargets = new Set(doc.entities.filter(e => e.type === 'pressureProbe' &&
    priorTanks.has(e.params?.pressureTankId)).map(e => e.params.pressureTankId));
  const keepPausedTanks = doc.entities.length === 4 && priorTanks.size === 2 && priorTargets.size === 2 &&
    !agentPlan.joint && !agentPlan.attaches.length &&
    preview.filter(o => o.type === 'ramp').length === 1 &&
    preview.filter(o => o.type === 'box' && (o.physics?.body ?? 'dynamic') === 'dynamic').length === 1 &&
    preview.every(o => ['ramp', 'box', 'ground'].includes(o.type)) &&
    preview.length >= 2 && preview.length <= 3;
  const chosen = agentChanges.filter(c => c.type === 'entity');
  if (agentStandalone && !chosen.some(c => !c.skipped)) {
    setParseStatus('没有选中要创建的实体，已保留原场景', true); return;
  }
  if ((agentPlan.complementaryThrow || agentPlan.sliding || agentPlan.motion === 'projectileToSlope' || agentPlan.emFamily || preview.some(o => o.type === 'field'))
      && agentChanges.some(c => c.skipped && ['entity','gravity'].includes(c.type))) {
    setParseStatus('这组物理条件需要一起应用，请保留必要实体与重力设置', true); return;
  }
  if (agentPlan.unsupportedAutoBuild || (!preview.length && !agentPlan.removals?.length)) {
    setParseStatus(agentPlan.unsupportedAutoBuild || '物理条件不完整，无法建场', true); return;
  }
  let playingPrior=null, committedPlayingSwitch=false;
  if (mode !== 'edit') {
    if (parseBusy) { toast('这道题仍在解析；未停止现有场景。'); return; }
    const source=adoptedOrdinaryText.get(agentPlan);
    if (!opts.vivid || opts.patch || !agentStandalone || !source || stagedCanvas?.doc===doc) {
      setParseStatus('当前装置正在播放或暂停；请先重置，或确认独立文字新题。未改动画布。',true);
      return;
    }
    if(!opts.playingSwitch){offerPlayingQuestionSwitch(opts,source);return;}
    const confirmed=opts.playingSwitch;
    if (confirmed.epoch!==sceneEpoch||confirmed.revision!==docEditRevision||
        confirmed.plan!==agentPlan||confirmed.doc!==doc||confirmed.source!==source||
        $('agentTextReq')?.value.trim()!==source) {
      setParseStatus('确认已过期，当前场景保持。请按当前题目重新确认。',true);
      return;
    }
    playingPrior={doc,preset:currentPresetId,staged:stagedCanvas,source,plan:agentPlan,
      selection:[...selectedIds],camera:viewport.camera.position.toArray(),target:viewport.controls.target.toArray()};
    if(cradle||dualPressure||dualRod||pairRoll||floatCubes||impact||amp||keepPausedTanks)parkCradleWorld(playingPrior);
    else resetSim(true);
    playingQuestionSwitchInProgress=playingPrior;
    beginHistoryBatch(); // keep provisional entities out of durable history until verification
  } else if (cradle||dualPressure||dualRod||pairRoll||floatCubes||impact||amp||agentPlan.linearDragPair) {
    playingPrior={doc,preset:currentPresetId,staged:stagedCanvas,source:adoptedOrdinaryText.get(agentPlan),plan:agentPlan,
      selection:[...selectedIds],camera:viewport.camera.position.toArray(),target:viewport.controls.target.toArray()};
    if(cradle||dualPressure||dualRod||pairRoll||floatCubes||impact||amp)parkCradleWorld(playingPrior);
    playingQuestionSwitchInProgress=playingPrior;
    beginHistoryBatch();
  }
  applyAgentBusy = true;
  updatePlaybackControls();
  // O-004 建场令牌：整段建场+自查+收尾的存活判据。跨纪元（切场景/重置/undo）一律过期；
  // 同纪元后建压前建（patch 通行路径下同纪元重叠建场真实存在）同样立即停笔。
  const epoch0 = sceneEpoch;
  const myBuild = ++buildTokenSeq;
  activeBuildToken = myBuild;
  // 保留动作开始前已经产生、但还在防抖窗口里的合法编辑；之后所有试装存储都锁定。
  if(_autosaveTimer!==null&&!provisionalSceneInstall())autosave(true);
  const persistenceOwner={epoch:epoch0};
  sceneInstallPersistence=persistenceOwner;
  const alive = () => sceneEpoch === epoch0 && activeBuildToken === myBuild;
  const ap = $('btnApplyParse');   // UI-544：vivid 分批建场期间禁手+进度文案（双击此前只靠 toast 事后拦）
  if (ap) { ap.disabled = true; setBtnText('btnApplyParse', '建场中…'); }
  try {
    await applyAgentPlanGuarded({...opts,cradlePreview:playingPrior?.cradlePreview?playingPrior:null});
    // O-004 收尾必须在 finally 释放令牌之前检查/执行——释放后 alive() 恒假会误杀自己的收尾
    //（教学装填/导师激活/面板折叠全被跳过，实锤回归）。过期收尾不得落到新场景。
    if (!alive()) { staleStats.buildDrops++; return; }
    const cradleFault=cradle ? cradleInstalledFault(cradle,doc,runtime) : null;
    const pairFault=agentPlan?.linearDragPair&&(dropPairBalls().length!==2||dropPairBalls().some(e=>!runtime.binds.get(e.id)?.body))
      ? '双球未完整绑定至运行装置' : null;
    const ampFault=amp&&pendulumAmplitudeModels(doc).length!==2?'两套单摆的题给几何或绑定没有完整兑现':null;
    const rodFault=dualRod&&(findCompoundPendulums(doc).pendulums.length!==2||runtime.jointStats.created!==2) ? '两根杆的原生水平铰链未完整绑定' : null;
    if (playingPrior && (cradleFault || pairFault || rodFault || ampFault || !doc.entities.length || (!cradle && (agentVerifyState?.summary?.error??0)>0))) {
      const blocked = keepPausedTanks||dualRod||pairRoll||floatCubes||impact||amp ? agentVerifyState?.findings?.find(f => f.sev === 'error')?.msg : null;
      restoreFailedPlayingQuestion(playingPrior,cradleFault||pairFault||rodFault||ampFault||blocked||'建场或物理自查失败');
      return;
    }
    if(impact){focusClassCartImpact();setCons(true);updateConsbar();}
    if(agentPlan?.linearDragPair)focusDropPair();
    if(agentPlan?.orbitCompare)focusClassOrbit();   // frame the full physical orbit, not just the two initially coincident markers
    const ig = $('inputGrp'); if (ig) ig.classList.add('compact-locked');
    const tf = $('btnToggleInputFold'); if (tf) { tf.style.display = 'inline-block'; tf.textContent = '展开题源'; }
    if ($('parseEditDetails')) $('parseEditDetails').open = false;
    armTeaching(agentPlan);   // R6-033：拆题教学点装填（无 teaching 字段=静默无 tips）
    activateSceneTutor(doc, { silent: true, keepPlan: true, preserveReply: true });
    // 无自查项的退化路径（全部跳过/复用未变）也要完成阶段推进；正常路径在 runAgentVerifyInner 收尾后推进。
    if (!(agentVerifyCtx && agentVerifyCtx.items && agentVerifyCtx.items.length)
      && doc.entities.some((e) => e.physics && e.physics.body === 'dynamic')) advanceCopilotToDirect();
    if(playingPrior) {
      endHistoryBatch(cradle ? '校验牛顿摆绳与弹簧后提交建场' : '确认结束播放并换题');
      if(cradle)setParseStatus('已建 '+cradle.n+' 球与 '+cradle.n+' 根悬挂绳，弹簧已接'+cradle.endName+'和独立固定支座。点「运行」观察碰撞传递及弹簧形变。');
      if(agentPlan?.linearDragPair)setParseStatus('已建两个球，没有地面。点一次「运行」，看同一时刻左、右球的速度。');
      if(impact)setParseStatus('已装好两辆自由小车和唯一光滑轨道。点一次运行，守恒卡会显示真实碰撞前后读数。');
      if(dualPressure)setParseStatus('已建两个独立水箱；探头各自绑定其水箱。表压以各自水面为零。');
      if(floatCubes)setParseStatus('两块已在各自水槽同深处就位；点「运行」，看实际浮力、浸没比例与运动方向。');
      if(pairRoll)setParseStatus('两体已从同一坡上起跑线就位。点「运行」，用实测加速度和 v、ωR 比较，不把出坡下落计入测量。');
      if(agentPlan?.classCartImpact?.gates)setParseStatus('两车、轨道与 A/B 两门已绑定。点「运行」，只在对应车心穿过门口后才显示时间。');
      if(amp)setParseStatus('两摆已建好。点一次运行，等待各自两次同向过最低点；画布会给出实测周期。');
      if(dualRod)setParseStatus('已分别装好端铰和杆内铰。点「运行」，用同方向两次通过平衡位的实测间隔比较周期。');
      if(simpleSlopeBox(doc.entities))setParseStatus('已换成斜面和木块。点「运行」并开启「受力」「分解」观察三种力。');
      committedPlayingSwitch=true;
      if(playingQuestionSwitchInProgress===playingPrior)playingQuestionSwitchInProgress=null;
    }
    if(sceneInstallPersistence===persistenceOwner){
      sceneInstallPersistence=null;
      if(!(agentVerifyCtx?.plan===agentPlan&&(agentVerifyState?.summary?.error??0)>0)){
        autosave();
        saveSceneSnap();
      }
    }
  } catch(e) {
    if (!playingPrior || !alive()) throw e;
    restoreFailedPlayingQuestion(playingPrior,(e instanceof PressureInstallFailure||e instanceof PhotogateInstallFailure) ? e.message : '建场中止');
  } finally {
    if (playingPrior) {
      if (!committedPlayingSwitch && alive()) abortHistoryBatch();
      if (playingQuestionSwitchInProgress===playingPrior) playingQuestionSwitchInProgress=null;
      if(playingPrior.engine){playingPrior.engine.clear();playingPrior.engine=null;}
    }
    if(sceneInstallPersistence===persistenceOwner)sceneInstallPersistence=null;
    applyAgentBusy = false;
    updateHydroProjectionReadout();
    updatePhotogateReadout();
    updatePlaybackControls();
    if (activeBuildToken === myBuild) activeBuildToken = 0;   // 只释放自己的令牌，不踩后建实例
    if (ap) { ap.disabled = false; setBtnText('btnApplyParse', '创建场景实体'); }
  }
}

const AGENT_INSTALL_GRAVITY_ON_FIRST_BUILD=true;
async function applyAgentPlanGuarded(opts = {}) {
  const M = window.MECH;
  let installedGravity = null;
  // 只在确认建场后更换文档。清场不单独提交历史，旧文档仍是上一次快照。
  if (agentStandalone) {
    stagedCanvas=null;stagedPending=null;
    currentPresetId = null;
    doc = createEmptyDoc(agentPlan.questionType || '未命名场景');
    doc.meta.source = 'agent';
    setSceneNameInput(doc.name);
    selectedIds = []; selectedId = null;
    // A confirmed environment belongs to the very first empty-world rebuild.
    // Mixed edits and invalid/unchecked fields keep the existing setter path.
    const g=agentPlan.gravity;
    if(AGENT_INSTALL_GRAVITY_ON_FIRST_BUILD && opts.vivid && !agentPlan.gravityDefault &&
       Number.isFinite(g) && g>=0 && g<=50 && !agentChanges.some(c=>c.type==='gravity'&&c.idx==null&&c.skipped)) {
      doc.gravity=g>0?-g:g;
      installedGravity={doc,g};
    }
    applyEmVisualizationPrefs();
    rebuildAll();
  }
  const wasEmpty = doc.entities.length === 0;
  if (!opts.vivid) {
    let batchReused = 0, batchCreated = 0, batchRemoved = 0;
    beginHistoryBatch();
    rebuildSuspend++;   // 批内 N 次 addComponent 不再各自重建 Rapier 世界，收尾一次（PER-5）
    try {
      applyAgentPlanInner(M, (r, c, rm) => { batchReused = r; batchCreated = c; batchRemoved = rm || 0; });
    } finally {
      rebuildSuspend--;
      rebuildAll();
      endHistoryBatch(wasEmpty ? 'Agent 按解析建场' : `Agent 混合建场（更新 ${batchReused}+新增 ${batchCreated}${batchRemoved ? `+删除 ${batchRemoved}` : ''}）`);
    }
    // AG-V：建场完成自动自查（静态→修复→探针→理论），报告进 Agent 页签
    if (agentVerifyCtx && agentVerifyCtx.items.length) runAgentVerify(true);
    return;
  }
  const traceStart=markAgentPerf();
  try { await applyAgentPlanVivid(M, wasEmpty, opts, installedGravity); }
  finally { recordAgentPerf(opts.patch ? 'correction' : 'apply',traceStart); }
}

// vivid 分批建场（AG-V2）：删除先行，实体逐件落场（每件重建→出生下落立刻可见），
// 连接件/关节在共享后处理收尾，整批一条历史。节奏自适应：总量压在 ~1s 内（测试 sleep 兼容）。
// Classroom-only narration; it reports committed edits, never inference or a solved result.
function makeClassroomBuildCue(preview=null) {
  const stage = $('stage');
  if (!stage) return null;
  $('classroomBuildCue')?.dispatchEvent(new Event('classroom-build-cancel'));
  const box = document.createElement('section');
  box.id = 'classroomBuildCue';
  box.setAttribute('aria-label', '建场进度');
  const summary = document.createElement('div');
  summary.setAttribute('role', 'status'); summary.setAttribute('aria-live', 'polite'); summary.setAttribute('aria-atomic', 'true');
  const title = document.createElement('strong'), detail = document.createElement('div');
  title.dataset.field = 'title'; detail.dataset.field = 'detail';
  summary.append(title, detail);
  const foot = document.createElement('div'); foot.className = 'cbc-foot';
  const bar = document.createElement('div'); bar.className = 'cbc-bar';
  const fill = document.createElement('div'); fill.className = 'cbc-fill';
  bar.append(fill);
  const skip = document.createElement('button'); skip.type = 'button'; skip.textContent = '略过节奏';
  skip.dataset.action = 'skip';
  let skipped = false, wake = null;
  const cancel=document.createElement('button');
  cancel.type='button';cancel.dataset.action='cancel';cancel.textContent='取消安装';cancel.hidden=!preview;
  if(preview){
    preview.acceptCancel=true;
    preview.cancelBuild=()=>{if(!preview.acceptCancel||!box.isConnected)return;preview.cancelled=true;cancel.disabled=true;if(wake)wake();};
    cancel.onclick=preview.cancelBuild;
  }
  skip.onclick = () => { skipped = true; skip.hidden = true; if (wake) wake(); };
  box.addEventListener('classroom-build-cancel', () => { box.remove(); if (wake) wake(); }, { once: true });
  foot.append(bar, skip, cancel);
  box.append(summary, foot);
  stage.append(box);
  return {
    show(kind, num, name, note, total = 0, entityId = '') {
      box.dataset.entityId=entityId;
      box.dataset.kind = kind;
      box.dataset.step = String(num);
      title.textContent = name;
      detail.textContent = note;
      if (kind === 'verify') {
        skip.hidden = true;cancel.hidden=true;
        if(preview)preview.acceptCancel=false;
        fill.style.width = '100%';
      } else if (total > 0) {
        fill.style.width = Math.round(Math.min(1, num / total) * 100) + '%';
      }
    },
    wait(ms, afterPaint = false) {
      if (!ms || skipped || !box.isConnected) return Promise.resolve();
      return new Promise((resolve) => {
        let timer, frame;
        const done = () => { clearTimeout(timer); if (frame != null) cancelAnimationFrame(frame); wake = null; resolve(); };
        wake = done;
        timer = setTimeout(done, ms);
        // Two callbacks leave one actual rendering opportunity before advancing
        // the cue; keep the existing timeout as the hidden-tab fallback.
        if (afterPaint) frame = requestAnimationFrame(() => { frame = requestAnimationFrame(done); });
      });
    },
    close() { if(preview){preview.acceptCancel=false;preview.cancelBuild=null;}box.remove(); if (wake) wake(); },
  };
}
function classroomBuildDetail(e) {
  if (!e) return '本步没有创建实体，待检查。';
  if(e.type==='timer')return '已绑定'+(getEntity(doc,e.attach?.[0])?.name||'观测对象')+'，只等车心穿过实物开口。';
  const vel=e.physics?.linvel;
  const speed=Array.isArray(vel) && vel.length===3 && vel.every(Number.isFinite) ? Math.hypot(...vel) : 0;
  if (e.type === 'sphere' && e.physics?.charge && Math.abs(e.physics.charge.q || 0) > 0) {
    const ch = e.physics.charge;
    return `带电离子（q = ${ch.q} C，m = ${ch.mass} kg，v₀ = ${Number(speed.toFixed(2))} m/s）已于选择区入口就位，由 Boris 积分器精确推进。`;
  }
  if (speed>0) return '初速度大小 '+Number(speed.toFixed(2))+' m/s · 此时还未播放';
  if (e.params?.rollingRace === true) {
    const sh = e.physics?.inertia?.shape;
    const betaMap = { solidSphere: 'β = 2/5（质心分布最集中，最快）', solidCylinder:'β = 1/2（均匀实心圆柱）', disk: 'β = 1/2（均匀圆盘）', hollowSphere: 'β = 2/3（空心薄球壳）', ring: 'β = 1（质量集中在外缘，最慢）' };
    return (betaMap[sh] || '纯滚动参赛刚体') + ' · 贴坡起跑线就位，还未开始播放。';
  }
  if (e.type === 'ramp' && Number.isFinite(e.params?.length) && Number.isFinite(e.params?.height)) {
    const deg = (Math.atan2(e.params.height, e.params.length) * 180 / Math.PI).toFixed(0);
    const mu = Number.isFinite(e.physics?.friction) ? `，μ = ${e.physics.friction}` : '';
    return `倾角 ${deg}° 粗糙斜面${mu}，所有参赛体将从顶端同一起跑线出发。`;
  }
  if (e.type === 'field') {
    const vec = Array.isArray(e.params?.vector) ? e.params.vector : null;
    const mag = vec ? Math.hypot(...vec).toFixed(2) : null;
    if (e.params?.field === 'electric') return `匀强电场${mag ? ` E = ${mag} V/m` : ''} · 正交作用盒已就位。`;
    if (e.params?.field === 'magnetic') return `匀强磁场${mag ? ` B = ${mag} T` : ''} · 正交作用盒已就位。`;
  }
  if (e.type === 'detector') {
    if (isMassSpectrometerSceneDoc(doc)) return '质量分析荧光屏已就位（避开入口线），半圆返回的同位素将在此留下独立亮斑读数。';
    return '下游分析探测屏已就位，将记录各束粒子穿屏落点与偏移。';
  }

  if (e.type === 'conveyor') {
    const L = Number.isFinite(e.params?.sx) ? `L = ${e.params.sx} m` : '';
    const vB = Number.isFinite(e.params?.speed) ? `v_带 = ${e.params.speed} m/s` : '';
    const mu = Number.isFinite(e.physics?.friction) ? `μ = ${e.physics.friction}` : '';
    const info = [L, vB, mu].filter(Boolean).join('，');
    return `水平传送带（${info || '匀速运行'}）已就位，带面动摩擦将驱动轻放物块加速至共速。`;
  }
  if (e.type === 'gyroscope') {
    const m = Number.isFinite(e.physics?.mass) ? `m = ${e.physics.mass} kg` : '';
    const Is = Number.isFinite(e.params?.spinInertia) ? `I_s = ${e.params.spinInertia} kg·m²` : '';
    const ws = Number.isFinite(e.params?.spinRate) ? `ω_s = ${e.params.spinRate} rad/s` : '';
    const info = [m, Is, ws].filter(Boolean).join('，');
    return `高速自转陀螺仪（${info || '固定支点水平释放'}）已就位，将由重力矩驱动水平进动。`;
  }
  if (e.params?.turntableDrop === 'bearing') return '固定竖直无摩擦轴承座已就位，只提供轴向支承不施加外力矩。';
  if (e.params?.turntableDrop === 'table') {
    const r = Number.isFinite(e.params?.radius) ? `R = ${e.params.radius} m` : '';
    const Iy = Number.isFinite(e.physics?.inertia?.tensor?.[1]?.[1]) ? `I₀ = ${e.physics.inertia.tensor[1][1]} kg·m²` : '';
    const w0 = Number.isFinite(e.physics?.angvel?.[1]) ? `ω₀ = ${e.physics.angvel[1]} rad/s` : '';
    const info = [r, Iy, w0].filter(Boolean).join('，');
    return `水平转盘（${info || '绕竖直轴自由转动'}）已就位，外周分段挡边防径向滑离。`;
  }
  if (e.params?.turntableDrop === 'object') {
    const m = Number.isFinite(e.physics?.mass) ? `m = ${e.physics.mass} kg` : '';
    const p = e.transform?.pos;
    const rr = Array.isArray(p) ? `r = ${Math.hypot(p[0] || 0, p[2] || 0).toFixed(2)} m` : '';
    const info = [m, rr].filter(Boolean).join('，');
    return `偏心落物（${info || '初始水平速度与角速度为零'}）悬于盘面上方，待静止释放。`;
  }
  if (e.type === 'pulley' && e.params?.massivePulley === true) {
    const m = Number.isFinite(e.physics?.mass) ? `M = ${e.physics.mass} kg` : '';
    const r = Number.isFinite(e.params?.radius) ? `R = ${e.params.radius} m` : '';
    const info = [m, r].filter(Boolean).join('，');
    return `有质量定滑轮（${info || '绳不打滑'}）已就位，转动惯量 I 将参与系统加速。`;
  }
  if (e.params?.landingSurface) return '这是落点所在的斜面，稍后观察在哪里接触。';
  if (e.physics?.body==='fixed' || e.physics?.body==='static') return '固定参照物已就位。';
  if (e.physics?.frictionPairRole === 'plank') {
    const M = Number.isFinite(e.physics?.mass) ? `M = ${e.physics.mass} kg` : '';
    const L = Number.isFinite(e.params?.sx) ? `L = ${e.params.sx} m` : '';
    const mu = Number.isFinite(e.physics?.frictionPairMu) ? `μ = ${e.physics.frictionPairMu}` : '';
    const info = [M, L, mu].filter(Boolean).join('，');
    return `光滑地面长木板（${info || '板块叠放'}）已就位，将通过板面摩擦与上方物块耦合加速。`;
  }
  if (e.physics?.frictionPairRole === 'block') {
    const m = Number.isFinite(e.physics?.mass) ? `m = ${e.physics.mass} kg` : '';
    const F = Array.isArray(e.physics?.force) ? Math.hypot(...e.physics.force) : 0;
    const fStr = F > 1e-6 ? `恒力 F = ${Number(F.toFixed(2))} N` : '无外力';
    const info = [m, fStr].filter(Boolean).join('，');
    return `小物块（${info}）已置于长木板左端面上，释放后对比临界拉力观察相对滑动。`;
  }
  if (e.physics?.body==='dynamic' && doc.entities.some((x) => x.type === 'conveyor')) return `待输送物块（m = ${e.physics.mass ?? 1} kg，v₀ = 0）已轻放于传送带端面，待释放后借滑动摩擦加速。`;
  if (e.physics?.body==='dynamic' && (doc.entities.some((x) => x.type === 'doubleRodEM') || agentPlan?.attaches?.some((a) => a.type === 'doubleRodEM') || agentPlan?.emFamily === 'doubleRodEM')) {
    const m = Number.isFinite(e.physics?.mass) ? `m = ${e.physics.mass} kg` : '';
    const fArr = Array.isArray(e.physics?.force) ? e.physics.force : null;
    const fStr = fArr && Math.hypot(...fArr) > 1e-6 ? `受水平恒力 F = ${Math.hypot(...fArr).toFixed(1)} N` : '初始静止自由运动';
    const info = [m, fStr].filter(Boolean).join('，');
    return `导体杆「${e.name || '导体杆'}」（${info}）已垂直跨放于光滑平行金属导轨上，与另一根导体杆在竖直匀强磁场中构成闭合感应回路。`;
  }
  if (e.physics?.body==='dynamic' && (doc.entities.some((x) => x.type === 'flywheelBrake') || agentPlan?.attaches?.some((a) => a.type === 'flywheelBrake'))) {
    const m = Number.isFinite(e.physics?.mass) ? `m = ${e.physics.mass} kg` : '';
    const r = Number.isFinite(e.params?.radius) ? `R = ${e.params.radius} m` : '';
    const w0 = Array.isArray(e.physics?.angvel) ? `ω₀ = ${Math.hypot(...e.physics.angvel).toFixed(1)} rad/s` : '';
    const info = [m, r, w0].filter(Boolean).join('，');
    return `高速飞轮（${info || '绕竖直中心轴'}）已安装于无摩擦轴承上，盘式制动钳将以恒定摩擦阻力矩使其线性减速至静止。`;
  }
  if (e.physics?.body==='dynamic' && doc.entities.some((x) => x.type === 'torsionSpring')) {
    const m = Number.isFinite(e.physics?.mass) ? `m = ${e.physics.mass} kg` : '';
    const r = Number.isFinite(e.params?.radius) ? `R = ${e.params.radius} m` : '';
    const th0 = Number.isFinite(e.transform?.rot?.[1]) ? `θ₀ = ${e.transform.rot[1]} rad` : '';
    const info = [m, r, th0].filter(Boolean).join('，');
    return `扭转圆盘（${info || '绕竖直中心轴'}）已安装于无摩擦轴承上，由线性扭弹簧驱动简谐扭振。`;
  }
  if (e.physics?.body==='dynamic') return '运动物体已放入场景，还未开始播放。';
  return '场景元素已就位。';
}

async function applyAgentPlanVivid(M, wasEmpty, opts = {}, installedGravity = null) {
  // O-004 令牌捕获：每次 await sleep 都是竞态窗口——真实浏览器里用户在分批落场中途
  // 切预置/新建/打开库场景后，本循环若不停笔会把剩余实体写进新场景（A-04 实锤）。
  const epoch0 = sceneEpoch;
  const myBuild = activeBuildToken;
  const alive = () => sceneEpoch === epoch0 && activeBuildToken === myBuild;
  const rejected = new Set(agentChanges.filter((c) => c.skipped)
    .map((c) => c.type + (c.idx != null ? ':' + c.idx : '')));
  beginHistoryBatch();
  let batchReused = 0, batchCreated = 0, batchRemoved = 0;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tx=opts.cradlePreview;
  const cue=opts.patch ? null : makeClassroomBuildCue(tx);
  const stopIfAbandoned=()=>{if(tx?.cancelled)throw Error('安装已取消');};
  const skiFrame=cue && !reduced && agentStandalone && agentPlan.motion==='projectileToSlope';
  const savedView=skiFrame ? [viewport.camera.position.toArray(),viewport.controls.target.toArray()] : null;
  try {
  try {
    if (!agentPlan.gravityDefault && !rejected.has('gravity') &&
        !(installedGravity?.doc===doc && installedGravity.g===agentPlan.gravity)) M.setGravity(agentPlan.gravity);
    if (agentPlan.G != null && !rejected.has('G')) M.setG(agentPlan.G);
    if (doc.entities.some((e) => e.physics.gravitating) && !trailsOn) setTrails(true);
    if (agentPlan.kind === 'rotation') doc.kind = 'rotation';
    const created = [];
    agentOps.length = 0;
    // 删除先行（AG-R1）：先删后建才不会「换成X」误删新建体
    let nRemoved = 0;
    let remSeq = 0;
    for (const rm of (agentPlan.removals || [])) {
      const c = agentChanges.find((x) => x.type === 'remove' && x.idx === remSeq);
      remSeq++;
      if (!c || c.skipped) continue;
      for (const id of (c.targetIds || [])) {
        const e = getEntity(doc, id);
        if (!e) continue;
        removeInBatch(id);
        nRemoved++;
        agentOps.push({ op: '删除', target: e.name, ok: true });
      }
    }
    if (nRemoved) {
      selectedIds = selectedIds.filter((x) => getEntity(doc, x));
      if (!getEntity(doc, selectedId)) selectedId = selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
      rebuildAll();
    }
    batchRemoved = nRemoved;
    const overrides = planToOverrides(agentPlan);
    const matches = matchOverrides(overrides);
    const mixed = doc.entities.length > 0;
    const dynOverrideCount = overrides.filter((x) => x && x.physics && x.physics.body === 'dynamic' && (x.type === 'sphere' || x.type === 'box' || x.type === 'cylinder')).length;
    const BRAUN_PIGMENTS = ['kleinBlue', 'titanium', 'signalOrange', 'brass'];
    let pigmentSeq = 0;
    let nReused = 0, nCreated = 0;
    const acceptedCount=matches.filter(({idx})=>!rejected.has('entity:'+idx)).length;
    let applied=0;
    // Max 2.7 s of deliberate pause per build, never per physical time step.
    const delay=raceTestHooks.vividDelayMs ?? ((reduced||opts.patch) ? 0 : tx ? 84 : Math.min(900,2700/Math.max(1,acceptedCount)));
    const total=acceptedCount+(tx?(agentPlan.attaches?.length||0)+(agentPlan.pressureTankRefs?.length||0)+(agentPlan.physicalPendulumPair?.length||0)+(agentPlan.leverBalance?2:0):0);
    for (let i = 0; i < matches.length; i++) {
      stopIfAbandoned();
      if (!alive()) {   // O-004：上次 sleep 期间场景已换代/被后建取代——立即停笔，一件都不许再写
        staleStats.buildSteps++;
        break;
      }
      const { o, idx, reuseId } = matches[i];
      if (rejected.has('entity:' + idx)) {
        created.push(null);
        agentOps.push({ op: '跳过 ' + o.type, target: o.name || o.type, ok: true });
        continue;
      }
      let id = null;
      if (reuseId) {
        const cand = getEntity(doc, reuseId);
        if (cand) {
          const patch = { params: o.params, transform: o.transform, physics: o.physics, source: 'agent' };
          if (M.updateEntity(cand.id, patch, `Agent 按「${agentPlan.questionType}」更新 ${cand.name || o.type}（混合）`)) {
            id = cand.id; nReused++;
            agentOps.push({ op: '更新 ' + o.type, target: cand.name || o.type, ok: true });
          } else {
            agentOps.push({ op: '更新 ' + o.type, target: cand.name || o.type, ok: false });
          }
        }
      }
      if (!id) {
        if (!mixed && dynOverrideCount >= 2 && o.physics && o.physics.body === 'dynamic' && (o.type === 'sphere' || o.type === 'box' || o.type === 'cylinder') && !(o.render && o.render.material)) {
          o.render = { ...(o.render || {}), material: BRAUN_PIGMENTS[pigmentSeq % BRAUN_PIGMENTS.length] };
          pigmentSeq++;
        }
        const entityOverrides=gateOverrides(o,matches,created);   // 计划映射不污染场景文档
        if(entityOverrides.pointPairField){
          const side=entityOverrides.pointPairField;
          const src=doc.entities.find(e=>e.pointPairSource===side);
          if(!src)throw Error('双点电荷：缺少'+side+'固定球源');
          entityOverrides.params={...o.params,profile:{...o.params.profile,sourceEntityId:src.id}};
        }
        id = M.addComponent(o.type, entityOverrides);
        ensureInstalledGate(o,id,entityOverrides);
        if (id) { nCreated++; agentOps.push({ op: '创建 ' + o.type, target: o.name || o.type, ok: true }); }
        else agentOps.push({ op: '创建 ' + o.type, target: o.name || o.type, ok: false });
      }
      created.push(id);
      // Successful add/update already rebuilt synchronously before returning.
      // Keep the existing fallback refresh when neither mutation succeeded.
      if (!id) rebuildAll();
      if (id) selectEntity(id);
      const entity=id ? getEntity(doc,id) : null;
      if (skiFrame && entity) {
        viewport.snapNearSideAzimuth();
        if (entity.params?.slopeFlight && Array.isArray(entity.transform?.pos)) {
          const at = new THREE.Vector3(...entity.transform.pos);
          at.x += 2.2; at.y -= 1.0;
          viewport.snapTo(at, 13.5);
        } else {
          viewport.focusScene();
          if (viewport._focusAnim) viewport._focusAnim.dist *= 1.16;
          viewport.settleFocus();
        }
      } else if (cue && !reduced && agentStandalone && entity) {
        viewport.focusScene();
      }
      const physicallyBound=entity&&runtime.binds.get(entity.id)?.mesh;
      const item=String(entity?.name || o.name || o.type).slice(0,22);
      // An independent pressure comparison becomes invalid if even one part is missing.
      // Do not advance the meter or attach other probes after a failed part.
      if(tx&&agentPlan.pressureTankRefs&&!physicallyBound)throw new PressureInstallFailure('「'+item+'」未能安装到画布');
      applied++;
      const action=(physicallyBound?(reuseId?'已更新：':'已放入：'):'未绑定：')+item;
      if(cue)cue.show('entity',applied,action,physicallyBound?classroomBuildDetail(entity):'待自查',total,id||'');
      else setAgentStage('building',action);
      if(delay) { if(cue) await cue.wait(delay, Boolean(tx) || applied === acceptedCount); else await new Promise(r=>setTimeout(r,delay)); }
    }
    stopIfAbandoned();
    batchReused = nReused; batchCreated = nCreated;
    // O-004：循环收尾的最后一次 sleep 之后仍可能换代——后处理（关节/弹簧/meta/标签/自查上下文）
    // 全部是 doc 写入，过期必须整体跳过，宁可本轮建场烂尾在旧文档里（已被场景替换回收）。
    if (alive()) {
      if (savedView) viewport.snapToPose(...savedView);
      if(tx&&cue&&!reduced){
        for(const step of agentPostPassSteps(M, created, rejected, mixed, nReused, nCreated, matches)){
          if(!step.bound){
            if(step.pressureProbeName)throw new PressureInstallFailure('「'+step.pressureProbeName+'」未能连接到自己的水箱');
            throw Error('连接件未绑定');
          }
          cue.show('connection',++applied,step.title,step.note,total,step.id);
          if(delay)await cue.wait(delay,true);
          if(!alive())break;
          stopIfAbandoned();
        }
      } else agentPostPass(M, created, rejected, mixed, nReused, nCreated, matches);
    }
    else staleStats.buildSteps++;
  } finally {
    // O-004：过期批次只平衡深度绝不记账——终态快照属于旧文档，commit 会把新场景错记成建场条目
    if (alive()) {
      endHistoryBatch(opts.patch
        ? `Agent 模型修订重建（第 ${agentPatchRounds} 轮，自查未过自动触发）`
        : (wasEmpty ? 'Agent 按解析建场' : `Agent 混合建场（更新 ${batchReused}+新增 ${batchCreated}${batchRemoved ? `+删除 ${batchRemoved}` : ''}）`));
    } else {
      abortHistoryBatch();
    }
  }
  if (!alive()) { staleStats.buildDrops++; return; }   // O-004：过期建场不自查不取景（writes 全属于旧场景）
  if (agentPlan.physicalPendulum) focusPhysicalPendulum();
  if(agentPlan.physicalPendulumPair){setTrails(true);focusRodPair();}
  if(agentPlan.amplitudePendulum){setTrails(true);focusAmplitudePendulums();}
  if(agentPlan.rollingPair){setTrails(true);focusRollingPair();}
  if(agentPlan.agentBuoyantCubes)focusBuoyantCubes();
  if(agentPlan.elevatorScale)focusElevatorScales();
  if(agentPlan.leverBalance){setTrails(true);focusClassLever();}
  if(agentPlan.orbitCompare){setTrails(true);focusClassOrbit();}
  const slopeOverview = wasEmpty && !viewport.isUserCamOverridden() ? simpleSlopeBox(doc.entities) : null;
  if (slopeOverview) focusSlopeOverview(slopeOverview);
  const initialThrow=throwPairScene();
  if(initialThrow){setTrails(true);focusThrowPair(initialThrow);}
  if (agentVerifyCtx && agentVerifyCtx.items.length) {
    const links=agentVerifyCtx.springLinks||[];
    const plannedSprings=(agentPlan?.attaches||[]).filter(x=>x.type==='spring').length;
    const linked=plannedSprings>0&&links.length===plannedSprings&&links.every(x=>!springRelationFault(x,doc,runtime));
    cue?.show('verify',0,linked?(agentPlan.cartRecoil?'压簧已就位 · 正在自查':'弹簧已连接 · 正在自查'):'正在自查','核对装置与运动。');
    setAgentStage('verifying',!cue&&linked?'弹簧已连接，正在自查':'核对装置与运动');
    await runAgentVerify(true);
  }
  if (!alive()) { staleStats.buildDrops++; return; }   // O-004：自查期间又换代——收尾取景不得抢新场景相机
  // R8-V（D5 学生主路径实锤）：agentPostPass 的 focusScene 算在建场瞬时——vivid 逐件
  // 重建/出生落位的坏帧会把包围盒算爆（实测 target 被拖到 y=-14 的 46m 远景，视口全黑，
  // 学生第一眼看到的就是黑屏）。verify 收敛后世界已落稳，复跑一次取景（幂等）；B2 视觉
  // 修复设置过相机时以修复结果为准，不覆盖。
  if (agentPlan.physicalPendulum) focusPhysicalPendulum();
  const _repaired = agentVerifyState && agentVerifyState.visual && agentVerifyState.visual.repaired;
  const _isVelSelScene = doc.entities.some((e) => e.type === 'field') && doc.entities.some((e) => e.type === 'detector');
  const _onlyOobRepaired = Array.isArray(_repaired) && _repaired.length > 0 && _repaired.every((r) => String(r).includes('出画'));
  const _floatOwned=!viewport.isUserCamOverridden()&&holdFloatingWindow();
  if(_floatOwned) floatPose(floatingWindow);
  const throwFramed=focusThrowPair(throwPairScene()),rodFramed=focusRodPair()||focusAmplitudePendulums(),rollingFramed=focusRollingPair(),buoyFramed=focusBuoyantCubes(),scaleFramed=focusElevatorScales(),chargePairFramed=focusChargePair(),recoilFramed=focusCartRecoil();
  if (!_floatOwned && !throwFramed && !rodFramed && !rollingFramed && !buoyFramed && !scaleFramed && !chargePairFramed && !recoilFramed && !agentPlan.physicalPendulum && (!_repaired || !_repaired.length || (_isVelSelScene && _onlyOobRepaired))) {
    // R8：宽跨二维装置链（斜坡/环轨/碰撞/弹簧链主要摆在 XY 平面）默认总览
    // 必须是近正侧视角，不能继承上一次的斜 3/4 方位角——见 snapNearSideAzimuth。
    const _rrRacers = doc.entities.filter((e) => e.params?.rollingRace === true);
    const _rrRamp = _rrRacers.length >= 2 ? doc.entities.find((e) => e.type === 'ramp') : null;
    if (slopeOverview && !viewport.isUserCamOverridden()) {
      focusSlopeOverview(slopeOverview);
    } else if (_rrRamp) {
      const rp = _rrRamp.params || {};
      const rpos = _rrRamp.transform?.pos || [0, 0, 0];
      const rl = Number(rp.length) || 3.5, rh = Number(rp.height) || 2.0, rw = Number(rp.width) || 1.6;
      const diag = Math.hypot(rl, rh, rw);
      const dist = Math.max(diag * 1.48, 5.8);
      const az = 0.42, el = 0.34;
      const tx = rpos[0] + 0.12, ty = rpos[1] + rh * 0.46, tz = rpos[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else if (isMassSpectrometerSceneDoc(doc)) {
      const ms = findMassSpectrometerLayout(doc, { enabledOnly: false });
      const eb = fieldBox(ms.electric), ab = fieldBox(ms.analyzerB);
      const minX = Math.min(eb.center[0] - eb.half[0], ab.center[0] - ab.half[0]);
      const maxX = Math.max(eb.center[0] + eb.half[0], ab.center[0] + ab.half[0]);
      const minY = Math.min(eb.center[1] - eb.half[1], ab.center[1] - ab.half[1]);
      const maxY = Math.max(eb.center[1] + eb.half[1], ab.center[1] + ab.half[1]);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const span = Math.max(maxX - minX, maxY - minY, 3.8);
      const dist = Math.max(span * 1.62, 6.8);
      viewport.snapToPose([cx + 0.15, cy + 0.45, dist], [cx, cy, 0]);
    } else if (doc.entities.some((e) => e.type === 'box' && e.physics?.frictionPairRole === 'plank')) {
      const plank = doc.entities.find((e) => e.type === 'box' && e.physics?.frictionPairRole === 'plank');
      const pp = plank?.transform?.pos || [0, 0.06, 0];
      const pl = Number(plank?.params?.sx) || 4.0;
      const dist = Math.max(pl * 1.12, 4.2);
      const az = 0.22, el = 0.24;
      const tx = pp[0] + pl * 0.08, ty = pp[1] + 0.18, tz = pp[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else if (doc.entities.some((e) => e.type === 'conveyor')) {
      const belt = doc.entities.find((e) => e.type === 'conveyor');
      const bp = belt?.transform?.pos || [0, 0.08, 0];
      const bl = Number(belt?.params?.sx) || 4.0;
      const bw = Number(belt?.params?.sz) || 0.6;
      const dist = Math.max(bl * 1.16, 4.8);
      const az = 0.24, el = 0.24;
      const tx = bp[0], ty = bp[1] + 0.25, tz = bp[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else if (doc.entities.some((e) => e.type === 'gyroscope')) {
      const g0 = doc.entities.find((e) => e.type === 'gyroscope');
      const gp = g0?.transform?.pos || [0, 1.2, 0];
      const sl = Number(g0?.params?.shaftLength) || 0.72;
      const wr = Number(g0?.params?.wheelRadius) || 0.22;
      const span = Math.max(sl * 2.1, wr * 3.5, 1.4);
      const dist = Math.max(span * 1.38, 2.35);
      const az = 0.44, el = 0.36;
      const tx = gp[0] + sl * 0.18, ty = gp[1] - 0.14, tz = gp[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else if (doc.entities.some((e) => e.type === 'doubleRodEM')) {
      const dr = doc.entities.find((e) => e.type === 'doubleRodEM');
      const r1 = doc.entities.find((e) => e.id === dr?.attach?.[0]);
      const r2 = doc.entities.find((e) => e.id === dr?.attach?.[1]);
      const x1 = r1?.transform?.pos?.[0] ?? -2.5;
      const x2 = r2?.transform?.pos?.[0] ?? -3.6;
      const L = Number(dr?.params?.railLength) || 1.0;
      const cx = 0.5 * (x1 + x2) + 0.9;
      const cy = 0.30;
      const cz = 0;
      const dist = Math.max(4.8, L * 4.5);
      const az = 0.22, el = 0.45;
      const pos = [
        cx + dist * Math.cos(el) * Math.sin(az),
        cy + dist * Math.sin(el),
        cz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [cx, cy, cz]);
    } else if (doc.entities.some((e) => e.type === 'flywheelBrake')) {
      const fb = doc.entities.find((e) => e.type === 'flywheelBrake');
      const rotor = doc.entities.find((e) => e.id === fb?.attach?.[1]) || doc.entities.find((e) => e.physics?.body === 'dynamic');
      const rp = rotor?.transform?.pos || [0, 0.70, 0];
      const rr = Number(rotor?.params?.radius) || 0.36;
      const dist = Math.max(rr * 6.4, 2.2);
      const az = 0.66, el = 0.34;
      const tx = rp[0], ty = rp[1] - 0.03, tz = rp[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else if (doc.entities.some((e) => e.type === 'torsionSpring')) {
      const ts = doc.entities.find((e) => e.type === 'torsionSpring');
      const rotor = doc.entities.find((e) => e.id === ts?.attach?.[1]) || doc.entities.find((e) => e.physics?.body === 'dynamic');
      const rp = rotor?.transform?.pos || [0, 0.5, 0];
      const R = Number(rotor?.params?.radius) || 0.34;
      const dist = Math.max(R * 4.0, 1.45);
      const az = 0.58, el = 0.56;
      const tx = rp[0], ty = rp[1] - 0.02, tz = rp[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else if (doc.entities.some((e) => e.params?.turntableDrop === 'table')) {
      const tbl = doc.entities.find((e) => e.params?.turntableDrop === 'table');
      const obj = doc.entities.find((e) => e.params?.turntableDrop === 'object');
      const tp = tbl?.transform?.pos || [0, 0.35, 0];
      const op = obj?.transform?.pos || [tp[0] + 0.5, tp[1] + 0.4, tp[2]];
      const R = Number(tbl?.params?.radius) || 1.0;
      const topY = Math.max(tp[1] + (Number(tbl?.params?.height) || 0.1) * 0.5, op[1] + (Number(obj?.params?.sy) || 0.12) * 0.5);
      const botY = 0;
      const spanY = Math.max(topY - botY, 1.0);
      const dist = Math.max(Math.hypot(R * 2.1, spanY) * 1.42, 3.8);
      const az = 0.52, el = 0.38;
      const tx = tp[0], ty = (botY + topY) * 0.48, tz = tp[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else if (doc.entities.some((e) => e.type === 'field') && doc.entities.some((e) => e.type === 'detector')) {
      const f0 = doc.entities.find((e) => e.type === 'field');
      const det = doc.entities.find((e) => e.type === 'detector');
      const fc = f0?.params?.bounds?.center || f0?.transform?.pos || [0, 1, 0];
      const he = f0?.params?.bounds?.halfExtents || [1.2, 0.75, 0.7];
      const dp = det?.transform?.pos || [fc[0] + he[0] + 0.25, fc[1], fc[2]];
      const minX = fc[0] - he[0], maxX = Math.max(fc[0] + he[0], dp[0] + 0.1);
      const spanX = Math.max(maxX - minX, 2.2);
      const spanY = Math.max(he[1] * 2, det?.params?.sy || 1.1, 1.2);
      const dist = Math.max(Math.hypot(spanX, spanY) * 1.48, 4.4);
      const az = 0.26, el = 0.16;
      const tx = (minX + maxX) * 0.5, ty = fc[1], tz = fc[2];
      const pos = [
        tx + dist * Math.cos(el) * Math.sin(az),
        ty + dist * Math.sin(el),
        tz + dist * Math.cos(el) * Math.cos(az),
      ];
      viewport.snapToPose(pos, [tx, ty, tz]);
    } else {
      const _axesChk = analyzeSceneAxes(doc.entities);
      if (_axesChk.plane === 'xy' && _axesChk.xSpan >= 4.8 && _axesChk.zSpan <= 1.4) viewport.snapNearSideAzimuth();
      viewport.focusScene(atwoodEnvelopeBox());
      viewport.settleFocus();
    }
  }
  } finally { cue?.close(); }
}

// 批内删除（Agent 建场历史批次专用）：级联 attach/joint 清理，不 rebuild 不进历史（外层 endHistoryBatch 统一记账）
function removeInBatch(id) {
  const removed = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const tid = queue.shift();
    const e = getEntity(doc, tid);
    if (!e) continue;
    docRemove(doc, tid);
    for (const other of [...doc.entities]) {
      if (Array.isArray(other.attach) && other.attach.includes(tid) && !removed.has(other.id)) {
        removed.add(other.id);
        queue.push(other.id);
      }
    }
  }
  for (const e of doc.entities) {
    if (Array.isArray(e.joints) && e.joints.some((j) => removed.has(j.target))) {
      e.joints = e.joints.filter((j) => !removed.has(j.target));
    }
  }
}

function applyAgentPlanInner(M, reportCounts) {
  // 逐条接受/拒绝：用户取消勾选的变更跳过（gravity/G/单条实体/约束）
  const rejected = new Set(agentChanges.filter((c) => c.skipped)
    .map((c) => c.type + (c.idx != null ? ':' + c.idx : '')));
  if (!agentPlan.gravityDefault && !rejected.has('gravity')) M.setGravity(agentPlan.gravity);
  if (agentPlan.G != null && !rejected.has('G')) M.setG(agentPlan.G);
  if (doc.entities.some((e) => e.physics.gravitating) && !trailsOn) setTrails(true);   // 天体场景轨道线是观察必需
  if (agentPlan.kind === 'rotation') doc.kind = 'rotation';
  const overrides = planToOverrides(agentPlan);
  const created = [];
  agentOps.length = 0;
  // 删除类变更先行（AG-R1）：预览阶段解析好的 targetIds 逐一复核存在性（用户可能在评审间隙手动改过场景）。
  // 批内不走 opRemoveEntity（它自带 commitChange/rebuild 会嵌套历史批次），手动做级联清理，收尾统一 rebuild。
  let remSeq = 0;
  let nRemoved = 0;
  for (const rm of (agentPlan.removals || [])) {
    const c = agentChanges.find((x) => x.type === 'remove' && x.idx === remSeq);
    remSeq++;
    if (!c || c.skipped) continue;
    for (const id of (c.targetIds || [])) {
      const e = getEntity(doc, id);
      if (!e) continue;
      removeInBatch(id);
      nRemoved++;
      agentOps.push({ op: '删除', target: e.name, ok: true });
    }
  }
  if (nRemoved) {
    selectedIds = selectedIds.filter((x) => getEntity(doc, x));
    if (!getEntity(doc, selectedId)) selectedId = selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
  }
  // 混合搭建：场景非空时优先复用同类型+同刚体类型的已有实体（尊重用户已有对象，
  // 不推翻重建；保留用户命名与材质，仅按题目更新几何/位姿/物理参数）
  const matches = matchOverrides(overrides);
  const mixed = doc.entities.length > 0;
  const dynOverrideCount = overrides.filter((x) => x && x.physics && x.physics.body === 'dynamic' && (x.type === 'sphere' || x.type === 'box' || x.type === 'cylinder')).length;
  const BRAUN_PIGMENTS = ['kleinBlue', 'titanium', 'signalOrange', 'brass'];
  let pigmentSeq = 0;
  let nReused = 0, nCreated = 0;
  for (const { o, idx, reuseId } of matches) {
    if (rejected.has('entity:' + idx)) {
      created.push(null);
      agentOps.push({ op: '跳过 ' + o.type, target: o.name || o.type, ok: true });
      continue;
    }
    let id = null;
    if (reuseId) {
      const cand = getEntity(doc, reuseId);
      if (cand) {
        const patch = { params: o.params, transform: o.transform, physics: o.physics, source: 'agent' };
        if (M.updateEntity(cand.id, patch, `Agent 按「${agentPlan.questionType}」更新 ${cand.name || o.type}（混合）`)) {
          id = cand.id; nReused++;
          agentOps.push({ op: '更新 ' + o.type, target: cand.name || o.type, ok: true });
        } else {
          agentOps.push({ op: '更新 ' + o.type, target: cand.name || o.type, ok: false });
        }
      }
    }
    if (!id) {
      if (!mixed && dynOverrideCount >= 2 && o.physics && o.physics.body === 'dynamic' && (o.type === 'sphere' || o.type === 'box' || o.type === 'cylinder') && !(o.render && o.render.material)) {
        o.render = { ...(o.render || {}), material: BRAUN_PIGMENTS[pigmentSeq % BRAUN_PIGMENTS.length] };
        pigmentSeq++;
      }
      const overrides=o.type==='timer'?gateOverrides(o,matches,created):o;
      id = M.addComponent(o.type, overrides);
      ensureInstalledGate(o,id,overrides);
      if (id) { nCreated++; agentOps.push({ op: '创建 ' + o.type, target: o.name || o.type, ok: true }); }
      else agentOps.push({ op: '创建 ' + o.type, target: o.name || o.type, ok: false });
    }
    created.push(id);
  }
  reportCounts(nReused, nCreated, nRemoved);
  setAgentStage('building', (mixed
    ? `混合模式：更新 ${nReused} 个已有实体，新增 ${nCreated} 个`
    : '按解析计划创建实体…') + (nRemoved ? `，删除 ${nRemoved} 个` : ''));
  if (mixed) setParseStatus(`混合建场：复用已有同类型实体（保留命名/材质，参数按题给更新）+ 新增 ${nCreated} 个${agentPlan.gravityDefault ? '' : '；重力已按题给调整'}`);
  agentPostPass(M, created, rejected, mixed, nReused, nCreated, matches);
}
// Agent 建场共享后处理（同步/vivid 两路径共用）：滑轮回填、关节、元数据、连接件、
// 自查上下文快照、收尾 UI。连接绳长=端距×1.03（AG-V2，长于端距才有垂坠）：挂重物
// 落下绷紧接住→垂一垂→摆动（rope joint 单侧拉紧不弹射）；模型显式题给绳长忠实不动。
function focusPhysicalPendulum() {
  const bearing=doc.entities.find(e=>e.physics?.body==='fixed'&&e.joints?.some(j=>j.type==='revolute'));
  const rod=bearing&&getEntity(doc,bearing.joints.find(j=>j.type==='revolute').target);
  if(!rod)return;
  const L=rod.params.sy;
  const [x,y,z]=bearing.transform.pos, target=[x,y-.24*L,z];
  // Scale to the object rather than framing this 30cm apparatus as a metre-sized lab.
  viewport.snapToPose([x+.46*L,target[1]+.20*L,z+2.65*L],target);
}

function agentPostPass(...args) {
  for(const _ of agentPostPassSteps(...args)){}
}
function* agentPostPassSteps(M, created, rejected, mixed, nReused, nCreated, matches) {
  // O-004：应用层在 created[]/实体映射阶段失败的 joint/attach，过去只进 agentOps
  // （核对上下文看不见），这里记账并汇入 runtime 的实建失败 facts。
  const jointBuildFailures = [];
  const attachBuildFailures = [];
  // overrides 与 plan 实体不是必然一一同序（专用布局可自动补轴承座/墙/地面）。
  // 一律经 override.planIdx 反查，不能用 plan 下标直接索引 created。
  const createdForPlanIdx = (pi) => {
    const hit = matches.find((m) => Number.isInteger(m.o?.planIdx) && m.o.planIdx === pi);
    return hit ? created[hit.idx] : null;
  };
  if(agentPlan.leverBalance){
    const spec=agentPlan.leverBalance;
    const [pivot,beam,left,right]=['support','beam','left','right'].map(k=>getEntity(doc,createdForPlanIdx(spec[k])));
    const hinge=!!pivot&&!!beam&&M.updateEntity(pivot.id,{joints:[{type:'revolute',target:beam.id,axis:[0,0,1],
      anchor1:[0,beam.transform.pos[1]-pivot.transform.pos[1],-pivot.transform.pos[2]],anchor2:[0,0,0]}]},'中心安装自由铰轴');
    if(!hinge)jointBuildFailures.push({type:'revolute',error:'杠杆未绑定自由铰轴'});
    yield {id:beam?.id,bound:hinge,title:'绑定中心自由铰轴',note:'真实水平铰链，梁可绕 z 转动'};
    const rigid=hinge&&!!left&&!!right&&M.updateEntity(beam.id,{joints:[classLeverWeld(beam,left),classLeverWeld(beam,right)]},'刚接左右砝码');
    if(!rigid||!classLeverStation())jointBuildFailures.push({type:'fixed',error:'杠杆砝码缺少实际刚接'});
    yield {id:right?.id,bound:rigid&&!!classLeverStation(),title:'刚接两侧砝码',note:'砝码随梁转动，不锁住转轴'};
  }
  if(agentPlan.pressureTankRefs)for(const r of agentPlan.pressureTankRefs){
    const probe=getEntity(doc,createdForPlanIdx(r.probe)),tank=getEntity(doc,createdForPlanIdx(r.tank));
    const installed=probe?.type==='pressureProbe'&&tank?.type==='tank'&&
      M.updateEntity(probe.id,{params:{pressureTankId:tank.id}},'绑定静压探头到自己的水箱');
    const gauge=installed?runtime.sensorReadings.get(probe.id):null;
    const bound=gauge?.status==='wet'&&gauge.tankId===tank?.id;
    if(!bound)attachBuildFailures.push({type:'pressureProbe',error:'探头无法读取其绑定水箱'});
    yield {id:probe?.id,bound,pressureProbeName:String(probe?.name||'水压探头').slice(0,22),
      title:'已连接水压测点',note:bound?probe.name+' → '+tank.name+' · '+gauge.gaugePa.toFixed(2)+' Pa':'未绑定原题水箱'};
  }
  for(const p of agentPlan.physicalPendulumPair || (agentPlan.physicalPendulum?[agentPlan.physicalPendulum]:[])){
    const supportId=createdForPlanIdx(p.support), rodId=createdForPlanIdx(p.rod);
    const jd={type:'revolute',target:rodId,axis:[0,0,1],anchor1:[0,0,0],anchor2:[0,p.pivotDistance,0]};
    const ok=!!supportId&&!!rodId&&supportId!==rodId&&M.updateEntity(supportId,{joints:[jd]},'固定水平轴支点');
    if(!ok)jointBuildFailures.push({type:'revolute',target:rodId,error:'复摆支点未能绑定真实实体'});
    agentOps.push({op:'连接固定水平轴',target:'均匀杆',ok});
    if(agentPlan.physicalPendulumPair)yield {id:rodId,bound:ok,title:'已绑定水平铰轴',note:getEntity(doc,rodId)?.name+' · 铰点距质心 '+p.pivotDistance.toFixed(3)+' m'};
  }
  // atwood 类：onPulley 占位符回填真实滑轮 id，并重建使约束收集生效
  if (agentPlan.entities.some((e) => e.type === 'pulley')) {
    const pi = agentPlan.entities.findIndex((e) => e.type === 'pulley');
    const pulleyId = createdForPlanIdx(pi);
    if (pulleyId) {
      for (const e of doc.entities) if (e.physics.onPulley === '__PULLEY__') e.physics.onPulley = pulleyId;
      rebuildAll();
    } else {
      jointBuildFailures.push({ type: 'pulley-link', target: pi, error: '滑轮 override/plan 映射失败，onPulley 占位符无法回填' });
    }
  }
  // R10/O-006：带质量滑轮需要 fixed 轴承座 → dynamic 滑轮的真实 revolute joint。
  // 轻滑轮仍保持旧理想 onPulley 通道；只有题面/模型显式 massivePulley=true 才建轴承。
  const mpj = agentPlan.layoutMeta?.massivePulleyJoint;
  if (mpj && !rejected.has('joint')) {
    const bearingId = created[mpj.bearingOverrideIndex], pulleyId = created[mpj.pulleyOverrideIndex];
    if (bearingId && pulleyId && bearingId !== pulleyId) {
      const jd = { type: 'revolute', target: pulleyId, axis: mpj.axis || [0, 0, 1], anchor1: mpj.anchor1 || [0, 0, 0], anchor2: mpj.anchor2 || [0, 0, 0] };
      const okJoint = M.updateEntity(bearingId, { joints: [jd] }, '建立带质量滑轮轴承');
      if (!okJoint) jointBuildFailures.push({ type: 'revolute', target: pulleyId, error: '带质量滑轮轴承 updateEntity 写入 joints 失败' });
    } else {
      jointBuildFailures.push({ type: 'revolute', target: mpj.pulleyOverrideIndex, error: '带质量滑轮轴承端点映射失败（bearing/pulley override 未创建或被拒绝）' });
    }
  }
  // R10/O-006：转盘落物的竖直轴承。joint 两端是专用布局 override 下标，
  // 不能伪装成普通 prismatic 径向滑槽。
  const tdj = agentPlan.layoutMeta?.turntableDropJoint;
  if (tdj && !rejected.has('joint')) {
    const bearingId = created[tdj.bearingOverrideIndex], tableId = created[tdj.tableOverrideIndex];
    if (bearingId && tableId && bearingId !== tableId) {
      const jd = { type: 'revolute', target: tableId, axis: tdj.axis || [0, 1, 0], anchor1: tdj.anchor1 || [0, 0, 0], anchor2: tdj.anchor2 || [0, 0, 0] };
      const okJoint = M.updateEntity(bearingId, { joints: [jd] }, '建立转盘竖直轴承');
      if (!okJoint) jointBuildFailures.push({ type: 'revolute', target: tableId, error: '转盘轴承 updateEntity 写入 joints 失败' });
    } else {
      jointBuildFailures.push({ type: 'revolute', target: tdj.tableOverrideIndex, error: '转盘轴承端点映射失败（bearing/table override 未创建或被拒绝）' });
    }
  }
  // R10/O-006：扭摆实验台的竖直中心轴承 revolute joint（anchor2=[0,0,0] 必须过转子质心）。
  const tpj = agentPlan.layoutMeta?.torsionPendulumJoint;
  if (tpj && !rejected.has('joint')) {
    const bearingId = created[tpj.bearingOverrideIndex], rotorId = created[tpj.rotorOverrideIndex];
    if (bearingId && rotorId && bearingId !== rotorId) {
      const jd = { type: 'revolute', target: rotorId, axis: tpj.axis || [0, 1, 0], anchor1: tpj.anchor1 || [0, 0, 0], anchor2: tpj.anchor2 || [0, 0, 0] };
      const okJoint = M.updateEntity(bearingId, { joints: [jd] }, '建立扭摆竖直中心轴承');
      if (!okJoint) jointBuildFailures.push({ type: 'revolute', target: rotorId, error: '扭摆轴承 updateEntity 写入 joints 失败' });
    } else {
      jointBuildFailures.push({ type: 'revolute', target: tpj.rotorOverrideIndex, error: '扭摆轴承端点映射失败（bearing/rotor override 未创建或被拒绝）' });
    }
  }
  // R10/O-006：飞轮制动实验台的竖直中心轴承 revolute joint（anchor2=[0,0,0] 过飞轮质心）。
  const fbj = agentPlan.layoutMeta?.flywheelBrakeJoint;
  if (fbj && !rejected.has('joint')) {
    const bearingId = created[fbj.bearingOverrideIndex], rotorId = created[fbj.rotorOverrideIndex];
    if (bearingId && rotorId && bearingId !== rotorId) {
      const jd = { type: 'revolute', target: rotorId, axis: fbj.axis || [0, 1, 0], anchor1: fbj.anchor1 || [0, 0, 0], anchor2: fbj.anchor2 || [0, 0, 0] };
      const okJoint = M.updateEntity(bearingId, { joints: [jd] }, '建立飞轮竖直中心轴承');
      if (!okJoint) jointBuildFailures.push({ type: 'revolute', target: rotorId, error: '飞轮轴承 updateEntity 写入 joints 失败' });
    } else {
      jointBuildFailures.push({ type: 'revolute', target: fbj.rotorOverrideIndex, error: '飞轮轴承端点映射失败（bearing/rotor override 未创建或被拒绝）' });
    }
  }
  // R10/O-006：陀螺 params.pivotSupport 在 parse plan 中是实体下标；建场后必须映射成真实 id，
  // 否则 runtime  correctly refuses to integrate（missing fixed pivot support）。
  const gm = agentPlan.layoutMeta?.gyroscope;
  if (gm) {
    const gyroId = created[gm.gyroOverrideIndex];
    const supportId = created[gm.supportOverrideIndex];
    if (gyroId && supportId) {
      const okPivot = M.updateEntity(gyroId, { params: { pivotSupport: supportId } }, '绑定陀螺固定支点');
      if (!okPivot) jointBuildFailures.push({ type: 'gyroscope-pivot', target: gyroId, error: '陀螺 pivotSupport 回填失败' });
    } else {
      jointBuildFailures.push({ type: 'gyroscope-pivot', target: gm.gyroOverrideIndex, error: '陀螺/支点座 override 映射失败，无法回填 pivotSupport' });
    }
  }
  // rotation/hinge 类：plan.joint 的 from/to 为实体索引，建场后映射为真实 id 建滑槽/铰链约束
  if ((agentPlan.kind === 'rotation' || agentPlan.kind === 'hinge' || agentPlan.joint?.type === 'fixed')
    && !agentPlan.layoutMeta?.torsionPendulumJoint && !agentPlan.layoutMeta?.flywheelBrakeJoint && !agentPlan.layoutMeta?.turntableDropJoint
    && !rejected.has('joint')
    && (agentPlan.joint || (agentPlan.kind === 'hinge' && created.length >= 2))) {
    const jSpec = agentPlan.joint || { type: 'revolute', from: 0, to: 1, axis: [0, 0, 1], anchor1: [0, 0, 0] };
    const fromId = created[jSpec.from], toId = created[jSpec.to];
    if (fromId && toId && fromId !== toId) {
      let jd = null;
      if (jSpec.type === 'fixed') {
        // 刚接约束不做隐式几何修补：anchor/frame 都是物理约束定义的一部分；
        // 初始错位会被 Rapier 真实拉齐（带物理后果），不能用视觉同步掩盖。
        jd = { type: 'fixed', target: toId,
          anchor1: jSpec.anchor1 || [0, 0, 0], anchor2: jSpec.anchor2 || [0, 0, 0],
          frame1: jSpec.frame1 || [0, 0, 0, 1], frame2: jSpec.frame2 || [0, 0, 0, 1] };
      } else if (jSpec.type === 'revolute' || agentPlan.kind === 'hinge') {
        // 铰链锚点 = 杆近端：anchor2 沿杆局部 -x 半长（杆绕近端摆）
        const rodE = getEntity(doc, toId);
        const halfLen = rodE ? (rodE.params.sx || 0.5) / 2 : 0.5;
        jd = { type: 'revolute', target: toId, axis: jSpec.axis || [0, 0, 1],
          anchor1: jSpec.anchor1 || [0, 0, 0], anchor2: [-halfLen, 0, 0] };
      } else {
        // 滑槽锚点：模型常省略 anchor → 按「滑块实际位置−转台位置」推导（即滑块挂点），
        // 缺省 [0,0,0] 会让约束初始错位（猛拉注入能量，L 守恒崩坏）
        const eFrom = getEntity(doc, fromId), eTo = getEntity(doc, toId);
        const p1 = eFrom ? eFrom.transform.pos : [0, 0, 0], p2 = eTo ? eTo.transform.pos : [0, 0, 0];
        const a1 = jSpec.anchor1 && jSpec.anchor1.some((v) => Math.abs(v) > 1e-9)
          ? jSpec.anchor1 : [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]];
        jd = { type: 'prismatic', target: toId, axis: jSpec.axis, limits: jSpec.limits,
          anchor1: a1, anchor2: jSpec.anchor2 || [0, 0, 0] };
      }
      const okJoint = M.updateEntity(fromId, { joints: [jd] },
        jd.type === 'revolute' ? '建立铰链转轴' : (jd.type === 'fixed' ? '建立刚接约束' : '建立径向滑槽约束'));
      if (!okJoint) jointBuildFailures.push({ type: jd.type, target: toId, error: 'updateEntity 写入 joints 失败' });
    } else {
      jointBuildFailures.push({ type: jSpec.type, target: jSpec.to, error: `joint 端点映射失败（plan ${jSpec.from}→${jSpec.to}，created 映射缺失或自连）` });
    }
  }
  M.setAgentMeta({
    assumptions: [...agentPlan.assumptions],
    corrections: [...agentCorrections],
    origin: {
      questionType: agentPlan.questionType,
      goal: agentPlan.goal,
      fixture: agentPlan.fixture,
      observations: [...agentPlan.observations],
      unknowns: [...agentPlan.unknowns],
      confidence: agentPlan.confidence,
      mixed,
      reused: nReused,
      created: nCreated,
      at: new Date().toISOString(),
    },
  });
  refreshAssumpPanel();
  // 综合装置链：弹簧不是 LLM 自由 attach，而是客户端按建场后的真实墙/滑块 id  deterministic 收尾。
  // planToOverrides 的索引序与 created 序一致（matchOverrides 保持 overrides 顺序）。
  if (agentPlan.complexChain) {
    const cc = agentPlan.complexChain;
    const wallId = created[cc.wallIndex], blockId = created[cc.blockIndex];
    if (wallId && blockId) {
      const exists = doc.entities.some((e) => e.type === 'spring' && Array.isArray(e.attach)
        && e.attach.includes(wallId) && e.attach.includes(blockId));
      if (!exists) {
        const sid = M.addComponent('spring', {
          name: '缓冲弹簧', attach: [wallId, blockId],
          params: { stiffness: cc.stiffness ?? 18, restLength: cc.restLength ?? 1.45, damping: cc.damping ?? 0.15 },
          render: { material: 'brass' }, source: 'agent',
        });
        agentOps.push({ op: '连接 缓冲弹簧', target: '弹簧挡墙 与 滑块', ok: !!sid });
      }
    }
  }
  // 连接类（绳/弹簧）：plan.attaches 的 from/to 索引 → 真实 id
  let attachSeq = 0;
  for (const at of (agentPlan.attaches || [])) {
    // R8：复合链场景（agentPlan.complexChain）的弹簧连接由上面 complexChain 专用
    // 分支独立处理（真实挂上去的那根"弹簧 3.07m"就来自那条路径，self-check 0 错误
    // 也证明它工作正常）。模型自己在 plan.attaches 里额外提议的 spring 连接用的是
    // 模型自己数的实体序号，跟 chainLayout 实际产出的 6 个确定性实体顺序对不上
    // （真机实测复现：#4 #6，created[6] 越界），必然失败——这条红 X 不代表任何
    // 真实缺陷（弹簧确实在、确实工作），但混进本该全绿的建场步骤日志里会让人
    // 误以为弹簧没接上，自己骗自己。复合链场景下跳过模型重复提议的 spring 连接。
    if (agentPlan.complexChain && at.type === 'spring') {
      attachSeq++;
      agentOps.push({ op: '跳过 连接 spring（复合链已独立处理）', target: '#' + at.from + ' ' + '#' + at.to, ok: true });
      continue;
    }
    if (rejected.has('attach:' + attachSeq)) {
      attachSeq++;
      agentOps.push({ op: '跳过 连接 ' + at.type, target: '#' + at.from + ' ' + '#' + at.to, ok: true });
      continue;
    }
    attachSeq++;
    const fromId = createdForPlanIdx(at.from) || created[at.from], toId = createdForPlanIdx(at.to) || created[at.to];
    if (!fromId || !toId) {
      attachBuildFailures.push({ type: at.type, error: `attach 端点索引映射失败（plan ${at.from}→${at.to}，created 中无实体）` });
      agentOps.push({ op: '连接 ' + at.type, target: '#' + at.from + ' ' + '#' + at.to, ok: false });
      continue;
    }
    const ea = getEntity(doc, fromId), eb = getEntity(doc, toId);
    if (!ea || !eb) {
      attachBuildFailures.push({ type: at.type, error: `attach 端点实体在文档中缺失（${fromId}→${toId}）` });
      continue;
    }
    // UX-audit F1：同类型+同端对的连接件已存在则跳过——重复应用同一计划（双击/改勾选重放）
    // 不再翻倍弹簧/绳（实测双击 btnApplyParse = 2 根弹簧）
    const dup = doc.entities.find((e) => e.type === at.type && Array.isArray(e.attach) && e.attach.length === 2
      && ((e.attach[0] === fromId && e.attach[1] === toId) || (e.attach[0] === toId && e.attach[1] === fromId)));
    if (dup) { agentOps.push({ op: '连接已存在，跳过 ' + at.type, target: ea.name + ' 与 ' + eb.name, ok: true }); continue; }
    const pa = ea.transform.pos, pb = eb.transform.pos;
    const dist = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    const endHalf = (ent, dVec) => {
      if (ent.type === 'sphere') return ent.params?.radius ?? 0.15;
      if (ent.type === 'box') {
        const hx = (ent.params?.sx ?? 0.3) / 2, hy = (ent.params?.sy ?? 0.3) / 2, hz = (ent.params?.sz ?? 0.3) / 2;
        return Math.abs(dVec[0]) * hx + Math.abs(dVec[1]) * hy + Math.abs(dVec[2]) * hz;
      }
      return 0;
    };
    let springRest = at.restLength ?? +dist.toFixed(3);
    if (at.type === 'spring' && at.restLength != null && dist > 1e-4 && Math.abs(dist - at.restLength) < 0.025) {
      const u = [(pb[0] - pa[0]) / dist, (pb[1] - pa[1]) / dist, (pb[2] - pa[2]) / dist];
      const surfPad = endHalf(ea, u) + endHalf(eb, u);
      if (dist - surfPad > 0.1) springRest = +(dist - surfPad).toFixed(3);
    }
    const params = at.type === 'rope'
      ? { length: at.length ?? +(dist * 1.03).toFixed(3) }   // 默认松弛出生：端距 ×1.03；模型显式题给绳长忠实不动
      : (at.type === 'torsionSpring'
        ? { stiffness: at.stiffness ?? 8, restAngle: at.restAngle ?? 0, axis: at.axis || [0, 1, 0], coils: 5, radius: Math.min(0.22, Math.max(0.12, (eb.params?.radius || 0.34) * 0.52)) }
        : (at.type === 'flywheelBrake'
          ? { frictionCoefficient: at.frictionCoefficient ?? 0.45, normalForce: at.normalForce ?? 8, radius: at.radius ?? 0.30, axis: at.axis || [0, 1, 0], contactAngle: at.contactAngle ?? 0 }
          : (at.type === 'doubleRodEM'
            ? { magneticField: at.magneticField ?? 1.0, railLength: at.railLength ?? 1.0, resistance: at.resistance ?? 1.0, R1: at.R1 ?? 0.5, R2: at.R2 ?? 0.5, driveAxis: [1, 0, 0], fieldAxis: [0, 1, 0] }
            : { stiffness: at.stiffness ?? 20, restLength: springRest, damping: at.damping ?? 0.5 })));
    const linkLabel = at.type === 'rope' ? '绳 ' : (at.type === 'torsionSpring' ? '扭弹簧 ' : (at.type === 'flywheelBrake' ? '制动钳 ' : (at.type === 'doubleRodEM' ? '电磁回路 ' : '弹簧 ')));
    const linkName = at.type === 'torsionSpring'
      ? `线性扭弹簧 κ=${params.stiffness}`
      : (at.type === 'flywheelBrake'
        ? `盘式制动钳 τf=${(params.frictionCoefficient * params.normalForce * params.radius).toFixed(2)}N·m`
        : (at.type === 'doubleRodEM'
          ? `双杆电磁感应回路 B=${params.magneticField}T L=${params.railLength}m R=${params.resistance}Ω`
          : (linkLabel + dist.toFixed(2) + 'm')));
    const extraTransform = at.type === 'torsionSpring'
      ? { transform: { pos: [...pb], rot: [0, 0, 0] }, render: { material: 'brass' } }
      : (at.type === 'flywheelBrake'
        ? { transform: { pos: [...pb], rot: [0, 0, 0] }, render: { material: 'steelDark' } }
        : (at.type === 'doubleRodEM'
          ? { transform: { pos: [0, 0, 0], rot: [0, 0, 0] }, render: { material: 'copper' } }
          : {}));
    const contact=agentPlan.cartRecoil&&at.type==='spring';
    const id = M.addComponent(at.type, { name: contact?'单向压簧':linkName,
      params:contact?{...params,recoilContact:true}:params, attach: [fromId, toId], ...extraTransform, source: 'agent' });
    if (id) { created.push(id); agentOps.push({ op: '连接 ' + at.type, target: ea.name + ' 与 ' + eb.name, ok: true }); }
    else {
      attachBuildFailures.push({ type: at.type, error: `addComponent 创建失败（${ea.name}↔${eb.name}）` });
      agentOps.push({ op: '连接 ' + at.type, target: ea.name + ' 与 ' + eb.name, ok: false });
    }
    const name=at.type==='rope'?'悬挂绳':at.type==='spring'?'弹簧':at.type;
    yield {id,bound:!!id&&!!runtime.binds.get(id)?.mesh&&!runtime.linkFailures.some(x=>x.id===id),
      title:'已接上'+name,note:ea.name+' ↔ '+eb.name+' · 还未播放'};
  }
  // R10/O-006：旋转机构的解释证据全部来自 trails/rotTrails 同一积分采样。
  // 陀螺进动/转盘落物/滚动竞速/带质量滑轮不开轨迹记录会让理论对照只能报“采样不足”，
  // 这等同于把可验证场景降级成不可验证；建场时显式打开（与用户手动开关同一通道）。
  const needsRotationTrails = doc.entities.some((e) => e.type === 'gyroscope' || e.type === 'torsionSpring' || e.type === 'flywheelBrake' || e.type === 'doubleRodEM'
    || e.params?.rollingRace === true || e.params?.turntableDrop || e.params?.massivePulley === true || e.params?.slopeFlight || e.physics?.slidingPair || e.physics?.frictionPairRole === 'plank');
  if (needsRotationTrails && !trailsOn) setTrails(true);
  // Agent 自动标签落场（SCN）：空场景/未命名场景首建时，题型派生标签进 doc（保存入库可检索）
  if ((doc.tags || []).length === 0 && (agentPlan.autoTags || []).length) {
    doc.tags = [...agentPlan.autoTags];
    toast(`已按解析创建 ${created.length} 个实体 · 自动标签 ${doc.tags.map((t) => '#' + t).join('')}`);
  } else {
    toast(`已按解析创建 ${created.length} 个实体${agentPlan.fixture ? '（示例数据）' : ''}`);
  }
  markDirty();
  agentPlanApplied = true;
  const briefCard = $('parseMeta')?.querySelector('.brief-card');
  if (briefCard) {
    briefCard.remove(); renderBriefCard($('parseMeta'), agentPlan);
  }
  const buildModeRow = $('replaceSceneForQuestion')?.parentElement; if (buildModeRow) buildModeRow.remove();
  armTeaching(agentPlan, { silent: true });
  setAgentStage('built', `已建场 ${created.length} 实体，可运行并生成解释`);
  // 建场成功即开放"运行并生成解释"（解释体在运行后填充）。
  // 不再强制跳检查器页签（UI-48）：操作明细就在本页签，跳走会打断核对；相机自动取景代偿（UI-49）
  $('explainGrp').style.display = 'block';
  if ($('parseEditDetails')) $('parseEditDetails').open = false;
  if ($('parseEditSummary')) $('parseEditSummary').textContent = `已建场实体与参数微调（${doc.entities.length} 个对象，点击展开）`;
  // R8：同上——宽跨二维装置链默认总览扳回近正侧视角，不继承斜 3/4 方位角。
  const _axesChk2 = analyzeSceneAxes(doc.entities);
  if (_axesChk2.plane === 'xy' && _axesChk2.xSpan >= 4.8 && _axesChk2.zSpan <= 1.4) viewport.snapNearSideAzimuth();
  viewport.focusScene(atwoodEnvelopeBox());   // R6-037：并入绳行程运动包络（终点出画实锤）

  // 用户手动加的对象不进核对范围）；rewrites 在混合复用时取建场后的实际位姿
  agentVerifyCtx = {
    plan: agentPlan,
    kind: agentPlan.kind || '',
    items: [],
    attaches: [],
    // runtime  facts 反映最终文档实建；BuildFailures 反映从未进文档的应用层失败。两者都入账。
    jointFailures: [...(runtime.jointFailures || []), ...jointBuildFailures],
    linkFailures: [...(runtime.linkFailures || []), ...attachBuildFailures],
  };
  const rampOv = matches.map((m) => m.o).find((o) => o.type === 'ramp');
  agentVerifyCtx.ramp = rampOv ? { params: rampOv.params } : null;
  for (const { o, idx, reuseId } of matches) {
    const id = created[idx];
    const e = id != null ? getEntity(doc, id) : null;
    if (!e) continue;
    // R10/A-03 映射诚实化：专用 layout 可能补墙/地面或重排实体，绝不能再用输出下标
    // 反查题给实体（spring  fixture 曾因此把振子小球 mass=1.5 错贴到自动补的立柱墙上）。
    // 优先显式 planIdx；无显式时只允许「唯一同名实体」反查，查不到就是无题给（given={}），
    // 宁可少报一条保真账，也不许把模板补件判成题给违约或假绿。
    let srcIdx = Number.isInteger(o.planIdx) && o.planIdx >= 0 ? o.planIdx : -1;
    if (srcIdx < 0 && o.name) {
      const sameName = agentPlan.entities
        .map((pe, pi) => ({ pe, pi }))
        .filter(({ pe }) => pe && pe.name === o.name);
      if (sameName.length === 1) srcIdx = sameName[0].pi;
    }
    agentVerifyCtx.items.push({
      id: e.id, type: e.type, name: e.name,
      params: e.params || {}, pos: [...e.transform.pos], rotY: (e.transform.rot || [0, 0, 0])[1] || 0, rotZ: (e.transform.rot || [0, 0, 0])[2] || 0,
      scale: e.transform.scale ? [...e.transform.scale] : [1, 1, 1],
      physics: { ...(e.physics || {}) },
      isDynamic: e.physics.body === 'dynamic', onTrack: !!e.physics.onTrack,
      given: srcIdx >= 0 && agentPlan.entities[srcIdx] ? agentPlan.entities[srcIdx].given : {},
      inferred: agentPlan.entities[srcIdx] ? (agentPlan.entities[srcIdx].inferred || []) : [],
      planIdx: srcIdx,
    });
  }
  // jointCount 必须是实建关节数，不是文档里“希望有”的 joints 条数。
  agentVerifyCtx.jointCount = runtime.jointStats ? runtime.jointStats.created : agentVerifyCtx.items.reduce((n, it) => {
    const e = getEntity(doc, it.id);
    return n + (e && Array.isArray(e.joints) ? e.joints.length : 0);
  }, 0);
  agentVerifyCtx.springLinks=[];
  let avSeq = 0;
  for (const at of (agentPlan.attaches || [])) {
    if ((agentChanges.find((c) => c.type === 'attach' && c.idx === avSeq) || {}).skipped) { avSeq++; continue; }
    avSeq++;
    const ea = getEntity(doc, created[at.from]), eb = getEntity(doc, created[at.to]);
    if (!ea || !eb) continue;
    if(at.type==='spring') {
      const connected=doc.entities.filter(e=>e.type==='spring'&&e.source==='agent'&&e.attach?.length===2&&
        e.attach.includes(ea.id)&&e.attach.includes(eb.id)&&ea.id!==eb.id);
      if(connected.length===1)agentVerifyCtx.springLinks.push({id:connected[0].id,aId:ea.id,bId:eb.id,label:connected[0].name});
    }
    agentVerifyCtx.attaches.push({
      type: at.type, aName: ea.name, bName: eb.name,
      aPos: [...ea.transform.pos], bPos: [...eb.transform.pos],
      length: at.length ?? null, restLength: at.restLength ?? null,
    });
  }
}


// ============ 建场自查（AG-V）：静态核对 → 自动修复 → 运动探针 → 理论对照 ============
// 用户需求：Agent 要能自己发现自己建的系统与题目的误差、自身的 bug（球没放对位置/卡死等）。
// 探针=同步确定性步进（rAF 不介入），跑完重置回初始态，不脏文档不进历史（修复走独立批次）。
let agentVerifyCtx = null;
let agentVerifyState = null;
let verifyBusy = false;
// AG-V3 语义自修正：自查剩余 error 时把报告回喂模型出修订计划→重建→复验。
// 上限 2 轮防打转；失败（网络/无效输出）后钉死轮数，宁可交给手动也不无限烧 API。
let agentPatchBusy = false;
let agentPatchRounds = 0;
let agentPatchTerminal = null;
let lastGoodRampScene = null;
let localSupportResult = null;
function supportPlanSignature(plan) {
  // Verification annotates the review object (e.g. runtime bookkeeping); only
  // buildable overrides decide whether the accepted physical plan has changed.
  return supportSignature({objects:planToOverrides(structuredClone(plan)),attaches:plan.attaches||[]});
}
function rememberVerifiedSupport() {
  $('verifiedSupportRecovery')?.remove();
  if (agentPlan?.readiness === 'schematic') return;
  const springLinks=(agentVerifyCtx?.springLinks||[]).filter(link=>!springRelationFault(link,doc,runtime));
  if (!springLinks.length&&!agentVerifyCtx?.items?.some(it=>it.type==='ramp'&&it.planIdx>=0)) return;
  lastGoodRampScene={epoch:sceneEpoch,plan:agentPlan,planSig:supportPlanSignature(agentPlan),
    doc:structuredClone(doc),springLinks:structuredClone(springLinks)};
}
function offerVerifiedScene(healthy) {
  if($('verifiedSupportRecovery'))return;
  const row=document.createElement('span');row.id='verifiedSupportRecovery';
  const b=document.createElement('button');b.type='button';b.id='btnUseVerifiedSupportScene';
  b.textContent='恢复上次通过自查的场景…';
  const eligible=()=>healthy===lastGoodRampScene&&healthy.epoch===sceneEpoch&&healthy.plan===agentPlan&&mode==='edit'&&!verifyBusy;
  b.onclick=()=>{
    if(!eligible())return;
    const revision=docEditRevision, documentBefore=doc, sig=supportSignature(doc);
    const c=document.createElement('button');c.type='button';c.id='btnConfirmVerifiedSupportScene';
    c.textContent='确认替换（可撤销）';
    const x=document.createElement('button');x.type='button';x.id='btnCancelVerifiedSupportScene';x.textContent='取消';
    x.onclick=()=>row.replaceChildren(b);
    c.onclick=()=>{
      if(!eligible()||revision!==docEditRevision||documentBefore!==doc||sig!==supportSignature(doc)){
        row.replaceChildren(b); setParseStatus('场景已改变，未恢复。重新自查后再决定。',true); return;
      }
      row.remove();
      applyDoc(structuredClone(healthy.doc),'恢复上次通过自查的场景');
    };
    row.replaceChildren(c,x);
  };
  // Verification ordinarily advances to the readout view; unresolved cases need the verification panel visible.
  setCopilotSeg('build');
  row.append(b);
  $('verifyGrp')?.append(row);
}
function hasCheckpointConstraintFault() {
  const h=lastGoodRampScene;
  return h?.epoch===sceneEpoch&&h.plan===agentPlan&&mode==='edit'&&(
    agentVerifyCtx?.items?.some(it=>it.type==='ramp'&&it.planIdx>=0&&!getEntity(doc,it.id))||
    h.springLinks.some(link=>springRelationFault(link,doc,runtime)));
}
async function tryLocalVerifiedSupport(verifyAlive) {
  const h=lastGoodRampScene, ctx=agentVerifyCtx;
  if(!hasCheckpointConstraintFault())return false;
  const editRevision=docEditRevision, doc0=doc;
  const owns=()=>verifyAlive()&&doc===doc0&&docEditRevision===editRevision;
  if (localSupportResult?.plan===agentPlan&&localSupportResult.revision===editRevision&&localSupportResult.epoch===sceneEpoch) return true;
  const choice=h.planSig===supportPlanSignature(agentPlan)?(recoverVerifiedRamp(h.doc,doc,ctx.items)||recoverVerifiedSpring(h.doc,doc,h.springLinks)):null;
  const begin=markAgentPerf();
  const finish=(state,detail)=>{
    localSupportResult={state,detail,epoch:sceneEpoch,revision:docEditRevision,plan:agentPlan};
    recordAgentPerf('local-required-component-repair', begin,{state,detail});
  };
  if (!choice) {
    finish('blocked','nonlocal-change');
    setParseStatus('当前连接或支撑有问题，无法证明只缺一个原件；保留现场与上次通过自查的场景，不整场自动重建。',true);
    offerVerifiedScene(h);
    return true;
  }
  const priorState=agentVerifyState, targetSig=supportSignature(h.doc);
  const {entity,index}=choice;
  const label=entity.type==='spring'?'弹簧':'斜坡';
  doc.entities.splice(index,0,entity);
  const candidateSig=supportSignature(doc);
  const restore=()=>{
    if(!owns()||supportSignature(doc)!==candidateSig)return false;
    const pos=doc.entities.findIndex(x=>x.id===entity.id);
    if(pos<0)return false;
    doc.entities.splice(pos,1);
    rebuildAll();
    refreshAgentVerifyCtxFromDoc(ctx);
    agentVerifyState=priorState;
    renderAgentVerify();
    return true;
  };
  try {
    rebuildAll();
    const check=await runAgentVerifyInner(owns,{positionRepairs:false});
    if(!owns())return true;
    if(check&&agentVerifyState?.summary.error===0&&supportSignature(doc)===targetSig) {
      commitChange('局部恢复必需'+label+'（原 ID；已重跑自查）');
      rememberVerifiedSupport();
      finish('verified',entity.id);
      setAgentStage('built','已恢复原'+label+'，复查通过');
      setParseStatus('只恢复了'+label+'原件，其余对象不动；复查通过，不重新询问模型。',false);
      return true;
    }
    if(restore()){
      finish('rejected','recheck-failed');
      setAgentStage('error','试修未通过，已撤回');
      setParseStatus('局部复查未通过，已撤回试修并保留上次通过自查的场景。',true);
      offerVerifiedScene(h);
    } else {
      finish('blocked','scene-changed');
      setParseStatus('复查过程中场景改变，停止自动修复，当前编辑未被覆盖。',true);
    }
    return true;
  } catch(e) {
    if(!owns())return true;
    const reverted=restore();
    finish('rejected',String(e).slice(0,160));
    setParseStatus('局部恢复异常：'+String(e).slice(0,160)+(reverted?'；已撤回试修。':'；未覆盖当前编辑。'),true);
    offerVerifiedScene(h);
    return true;
  }
}

const adoptedAgentPlanSignature = new WeakMap();
const adoptedOrdinaryText = new WeakMap();
let agentPerf = [];
const markAgentPerf = () => performance.now();
function recordAgentPerf(kind, start, detail = null) {
  agentPerf.push({kind,start,end:performance.now(),detail});
}
function canonicalAgentPlan(plan) {
  const { autoTags, ...normalized } = plan;
  const sortObject = value => Array.isArray(value) ? value.map(sortObject)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,sortObject(v)]))
      : value;
  return JSON.stringify(sortObject(normalized));
}
const AGENT_PATCH_MAX = 2;

async function runAgentVerify(auto = true) {
  if (verifyBusy) return;
  // A second click on exactly the scene just physically reverified is not a new job.
  const h=lastGoodRampScene, local=localSupportResult;
  if(!auto&&h?.epoch===sceneEpoch&&h.plan===agentPlan&&local?.state==='verified'&&
      local.epoch===sceneEpoch&&local.revision===docEditRevision&&local.plan===agentPlan&&
      h.planSig===supportPlanSignature(agentPlan)&&supportSignature(doc)===supportSignature(h.doc)) {
    setParseStatus('装置和可执行计划未改变，保留上次物理复查结果，不重复重建。',false);
    return;
  }

  if (!agentVerifyCtx) { if (!auto) toast('没有可自查的建场记录'); return; }
  verifyBusy = true;
  updatePlaybackControls();
  // O-004 自查令牌：探针跨多次事件循环让帧，期间切场景/重置/undo 则整轮报告作废——
  // 过期报告写进新场景就是「新场景收到旧报告」（A-04 实锤），完成标志位决定是否收尾。
  const epoch0 = sceneEpoch;
  const runId = ++verifyRunSeq;
  activeVerifyRunId = runId;
  const verifyPlan = agentPlan;
  const verifyAlive = () => sceneEpoch === epoch0 && activeVerifyRunId === runId && agentPlan === verifyPlan;
  const rb = $('btnRerunVerify');   // UI-549：自查秒级可完成但可连点 → busy 态禁手
  if (rb) { rb.disabled = true; setBtnText('btnRerunVerify', '自查中…'); }
  let completed = false, localHandled = false;
  const traceStart=markAgentPerf();
  try {
    completed = await runAgentVerifyInner(verifyAlive,{positionRepairs:!hasCheckpointConstraintFault()}) === true;
    if(completed&&verifyAlive()) {
      if(agentVerifyState?.summary.error===0) rememberVerifiedSupport();
      else localHandled=await tryLocalVerifiedSupport(verifyAlive);
    }
  } finally {
    recordAgentPerf('verify',traceStart,{completed});
    verifyBusy = false;
    updatePlaybackControls();
    const aliveNow = verifyAlive();   // 先于令牌释放取样——释放后 verifyAlive 恒假会误杀修订调度
    if (activeVerifyRunId === runId) activeVerifyRunId = 0;
    if (rb) { rb.disabled = false; setBtnText('btnRerunVerify', '重跑自查'); }
    // 修订触发放在 verify 闭周期外：patch 内部会重放完整建场+verify，
    // 若在 verifyBusy=true 时递归会被自锁挡掉（首版设计踩过）。
    // O-004：过期/烂尾轮绝不调度修订——拿着旧场景报告烧新场景的 API 是双重污染。
    if (completed && aliveNow && !localHandled) scheduleAgentPatch();
  }
}

function scheduleAgentPatch() {
  const st = agentVerifyState;
  if (!st || !st.summary.error) return;
  // R7-B1：skipPatch 类 error（视觉·网格/视觉·绳——渲染层问题）回喂模型也救不了，
  // 只有模型可修的 error（放置/参数/题意）才烧修订轮次
  if (!st.findings.some((f) => f.sev === 'error' && !f.skipPatch)) return;
  if (agentPatchBusy || agentPatchRounds >= AGENT_PATCH_MAX || (agentPatchTerminal?.plan === agentPlan && agentPatchTerminal.epoch === sceneEpoch && agentPatchTerminal.revision === docEditRevision)) return;
  if (!agentPlan || agentPlan.cradleSpring || agentPlan.linearDragPair || agentPlan.rollingPair || agentPlan.agentBuoyantCubes || agentPlan.elevatorScale || agentPlan.pointChargePair || agentPlan.cartRecoil || agentPlan.classCartImpact || agentPlan.leverBalance || agentPlan.orbitCompare || parseBusy || mode !== 'edit' || supersededAgentReviews.has(agentPlan)
      || !currentQuestionMatches(adoptedOrdinaryText.get(agentPlan))) return;
  const fixOwner = { doc, epoch: sceneEpoch, plan: agentPlan };
  maybeAgentPatch().catch(() => {
    if (doc !== fixOwner.doc || sceneEpoch !== fixOwner.epoch || agentPlan !== fixOwner.plan) return;
    setAgentStage('built', '自查未过；模型修订失败');
    agentPatchBusy = false;
  });
}

async function maybeAgentPatch() {
  const st = agentVerifyState;
  if (!st || agentPatchBusy || agentPatchRounds >= AGENT_PATCH_MAX) return;
  agentPatchBusy = true;
  // O-004 修订航班令牌：修订链（回喂→采纳→重建→复验）全程绑定出发纪元。
  // 换代后旧报告对新场景毫无意义——fetch 立即中止，响应/重建/再武装一律不写。
  const epoch0 = sceneEpoch;
  let ownedPlan = agentPlan;
  const submittedText=adoptedOrdinaryText.get(ownedPlan);
  const alive = () => sceneEpoch === epoch0 && agentPlan === ownedPlan;
  const flight = new AbortController();
  registerEpochAborter(flight);
  const rnd = agentPatchRounds + 1;
  const fail = (msg) => {
    setAgentStage('built', `自查未过；${msg}`);
    setParseStatus(msg + '（可手动调整后重跑自查）', true);
    agentPatchRounds = AGENT_PATCH_MAX;   // 失败即停：不让静默的重试循环烧 key
  };
  setAgentStage('patching', '发现问题，等待修订回复');
  setParseStatus(`自查发现 ${st.summary.error} 处问题，等待修订回复…`, false, true);
  try {
    const out = await parseWithRetry('/api/parse-patch', {
      text: submittedText ?? ($('agentTextReq')?.value.trim() || ''),
      plan: agentPlan,
      verify: { summary: st.summary, issues: patchBrief(st.findings),
        cycle: { goal: agentPlan.goal, recordedScene: epoch0,
          locked: 'preserve question givens, entity identity, motion, specified constants',
          failed: st.findings.filter(f=>f.sev==='error'&&!f.skipPatch).map(f=>[f.cat,f.item]),
          missingObjects: (agentVerifyCtx?.items || []).filter(it=>it.missingInDoc)
            .map(({name,type,planIdx})=>({name,type, ...(planIdx>=0 ? {planIdx} : {})})),
          next: agentVerifyCtx?.items?.some(it=>it.missingInDoc)
            ? 'ensure missing required objects exist in the complete plan; preserve all question givens'
            : 'change only executable fields supported by the failure; if uncertain keep the plan rather than invent givens' } },
    }, false, flight.signal);
    // O-004：过期修订响应即刻丢弃——不采纳进 agentPlan、不重建、不烧轮数（新场景不该背旧债）
    if (!alive() || flight.signal.aborted) { staleStats.patchDrops++; return; }
    if (supersededAgentReviews.has(ownedPlan) || !currentQuestionMatches(submittedText)) {
      staleStats.patchDrops++;
      setAgentStage('idle','题面已更改，需要重新审题');
      setParseStatus('题面已更改，已忽略上道题的修订回复；旧画布保留。',true);
      return;
    }
    if (!out.ok || !out.parse) { fail('模型修订失败：' + (out.error || '空响应')); return; }
    const n = normalizeParse(out.parse);
    if (!n.ok) { fail('修订计划无效：' + n.errors.join('; ')); return; }
    if (n.plan.unsupportedAutoBuild) { fail(n.plan.unsupportedAutoBuild); return; }
    const integrity = patchIntegrityIssues(agentPlan, n.plan);
    if(submittedText!=null){
      const wrongPressure=pressurePairSourceConflict(submittedText,n.plan);
      if(wrongPressure)integrity.push(wrongPressure);
    }
    if (integrity.length) { fail('已拒绝改变原题条件的修订：' + integrity.join('、')); return; }
    const incomingSignature = canonicalAgentPlan(n.plan);
    const currentSignature = canonicalAgentPlan(agentPlan);
    const adoptedSignature = adoptedAgentPlanSignature.get(agentPlan);
    // Preview/build may annotate the accepted plan. Reuse its immutable adoption signature only
    // if no user correction occurred and its current executable overrides are exactly unchanged.
    const stableOverrides = plan => canonicalAgentPlan({ overrides: planToOverrides(structuredClone(plan)) });
    const noChange = currentSignature === incomingSignature || (
      agentCorrections.length === 0 && adoptedSignature === incomingSignature &&
      stableOverrides(agentPlan) === stableOverrides(n.plan)
    );
    // Same plan can be an actual repair when a required built object went missing;
    // the existing verifier flags this separately from an unchanged failing scene.
    const missingBuiltObject = agentVerifyCtx?.items?.some(it => it.missingInDoc);
    if (noChange && !missingBuiltObject) {
      agentPatchRounds = rnd;
      agentPatchTerminal = {plan:agentPlan,epoch:sceneEpoch,revision:docEditRevision,reason:'no-change'};
      const msg = '模型修订没有改变可执行计划；保留当前场景和自查错误，请改题或手动调整';
      setAgentStage('built', '自查未通过；修订未改变计划');
      setParseStatus(msg, true);
      return;
    }
    ownedPlan = agentPlan = n.plan;
    if(submittedText!=null) adoptedOrdinaryText.set(agentPlan,submittedText);
    adoptedAgentPlanSignature.set(agentPlan, canonicalAgentPlan(agentPlan));
    agentPlan.autoTags = deriveTagsFromPlan(n.plan);
    agentPlanApplied = false;
    agentPatchRounds = rnd;
    renderParseResult([`第 ${rnd} 轮模型修订（自查未过自动触发）`]);
    setAgentStage('building','修订已接收，按新计划建场');
    setParseStatus(`修订计划（第 ${rnd} 轮）已通过题给核对，开始建场复查…`, false, true);
    await applyAgentPlan({ vivid: true, patch: true });   // 尾部自带完整复验→可再触发下一轮
    // O-004：重建期间又换代（用户在 vivid 分批中切场景）——复验收尾文案也不许写
    if (!alive()) { staleStats.patchDrops++; return; }
    // 关互斥（AG-72）：上面那句把 parseBusy 置真后没人收尾，重武装 schedule 会被 parseBusy 卡死（实测）
    setParseStatus(`模型修订第 ${rnd} 轮已重建并复验，结果见自查报告`, false);
  } catch (e) {
    // O-004：换代中止的航班走 abort——静默丢弃，既不是网络失败也不计入轮数
    if (!alive() || flight.signal.aborted) { if (!alive()) staleStats.patchDrops++; return; }
    // AG-599：网络类失败（超时/连接失败）不计入修订轮数——瞬断不该永久放弃修订；
    // 只有模型真的回了话（out.ok=false / 计划无效）才钉死轮数
    const netFail = e && (e.name === 'AbortError' || e.name === 'TypeError');
    if (netFail) {
      setAgentStage('built', '自查未过；修订请求网络失败（未计轮数）');
      setParseStatus('修订请求网络失败（未计入修订轮数）——网络恢复后点「重跑自查」可再试', true);
    } else {
      fail('模型修订请求失败' + (e && e.message ? '：' + String(e.message).slice(0, 120) : ''));
    }
  } finally {
    agentPatchBusy = false;
    unregisterEpochAborter(flight);
    // 再武装：本轮重建后的场景若仍有 error，schedule 在这里补触发（V2 finally 时 busy 还挂着
    // 会被挡掉——不补这条，第 2 轮永远不会来，脏修订计划的封顶路径实测卡死）。轮数上限在
    // schedule 内判定，天然收敛到 ≤AGENT_PATCH_MAX。
    // O-004：过期链不再武装——新场景的报告会走自己的调度，旧场景的债不跟过来。
    if (alive()) scheduleAgentPatch();
  }
}

function auditComplexChainAssembly() {
  if (!(agentPlan && agentPlan.complexChain)) return [];
  const F = [];
  const byName = (frag) => doc.entities.find((e) => (e.name || '').includes(frag));
  const track = byName('环轨') || doc.entities.find((e) => e.type === 'track');
  const ball = byName('小球') || doc.entities.find((e) => e.type === 'sphere');
  const ground = doc.entities.find((e) => e.type === 'ground');
  const plank = byName('木板');
  const block = byName('滑块');
  const wall = byName('挡墙');
  const spring = doc.entities.find((e) => e.type === 'spring');
  const push = (sev, item, msg) => F.push({ sev, cat: '装置·几何', item, msg });
  if (!track || !ball || !ground || !plank || !block || !wall || !spring) {
    push('error', '装置完整性', '综合装置链缺件：轨道/小球/地面/木板/滑块/挡墙/弹簧必须同时存在');
    return F;
  }
  const tol = 0.008;
  const groundTop = ground.transform.pos[1] + (ground.params.sy ?? 0.1) / 2;
  const plankHalf = (plank.params.sy ?? 0.1) / 2;
  const plankBottom = plank.transform.pos[1] - plankHalf;
  const plankTop = plank.transform.pos[1] + plankHalf;
  const blockHalf = (block.params.sy ?? 0.2) / 2;
  const blockBottom = block.transform.pos[1] - blockHalf;
  const wallBottom = wall.transform.pos[1] - (wall.params.sy ?? 0.5) / 2;
  const supportCheck = (item, bottom, top, label) => {
    const d = bottom - top;
    if (Math.abs(d) <= tol) push('ok', item, `${label}贴合支撑面（间隙 ${(d * 1000).toFixed(1)}mm）`);
    else push('error', item, `${label}${d > 0 ? '悬空' : '嵌入支撑面'} ${(Math.abs(d) * 1000).toFixed(1)}mm——肉眼会看到漂浮/穿模`);
  };
  supportCheck('长木板', plankBottom, groundTop, '木板底面与地面');
  supportCheck('滑块', blockBottom, plankTop, '滑块底面与木板上表面');
  const isPortalWall = !!(wall.params && wall.params.portalFrame);
  if (isPortalWall) {
    const legFootY = wall.transform.pos[1] - (wall.params.portalDropY ?? wall.transform.pos[1]);
    supportCheck('弹簧挡墙门架支腿', legFootY, groundTop, '门架支腿底面与地面');
    const clearY = wallBottom - plankTop;
    const halfZ = Number(wall.params.portalHalfZ) || 0;
    const plankHalfZ = (plank.params.sz ?? 0.6) / 2;
    if (clearY >= 0.02 && halfZ >= plankHalfZ + 0.04) {
      push('ok', '挡墙装配', `高架门架挡墙净高出木板 ${(clearY * 100).toFixed(1)}cm、支腿跨骑板外（±${halfZ.toFixed(2)}m），木板可自由穿行`);
    } else {
      push('error', '挡墙装配', `门架挡墙净空不足（竖向 ${(clearY * 100).toFixed(1)}cm / 支腿半跨 ${halfZ.toFixed(2)}m vs 板半宽 ${plankHalfZ.toFixed(2)}m）`);
    }
  } else {
    supportCheck('弹簧挡墙', wallBottom, groundTop, '挡墙底面与地面');
  }
  const sc = (track.transform.scale && track.transform.scale[0]) || 1;
  const endX = track.transform.pos[0] + TRACK_META.end[0] * sc;
  const endY = track.transform.pos[1] + TRACK_META.end[1] * sc;
  const axisDy = Math.abs(endY - block.transform.pos[1]);
  if (axisDy <= 0.025) push('ok', '碰撞轴线', `轨道出口球心高度与滑块中心对齐（Δy=${(axisDy * 1000).toFixed(1)}mm）`);
  else push('error', '碰撞轴线', `轨道出口球心高度 y=${endY.toFixed(3)} 与滑块中心 y=${block.transform.pos[1].toFixed(3)} 错开 ${(axisDy * 1000).toFixed(1)}mm，撞击必然靠运气/擦边`);
  const blockLeft = block.transform.pos[0] - (block.params.sx ?? 0.2) / 2;
  const exitGap = blockLeft - endX;
  if (exitGap >= 0.08 && exitGap <= 0.65) push('ok', '出口间距', `轨道出口到滑块左缘留 ${exitGap.toFixed(2)}m 可读间距`);
  else push('error', '出口间距', `轨道出口到滑块左缘间距 ${exitGap.toFixed(2)}m 不合理（应 0.08~0.65m，避免堵在管口或飞程过长）`);
  if (!isPortalWall) {
    const plankRight = plank.transform.pos[0] + (plank.params.sx ?? 2) / 2;
    const wallLeft = wall.transform.pos[0] - (wall.params.sx ?? 0.15) / 2;
    if (wallLeft >= plankRight - 0.005) push('ok', '挡墙装配', '挡墙位于木板末端之外，未与板体穿插');
    else push('error', '挡墙装配', `挡墙左缘 x=${wallLeft.toFixed(2)} 穿入木板右端 x=${plankRight.toFixed(2)}`);
  }
  const centerDist = wall.transform.pos[0] - block.transform.pos[0];
  const pad = (wall.params.sx ?? 0.15) / 2 + (block.params.sx ?? 0.2) / 2;
  const surfaceLen = centerDist - pad;
  const rest = spring.params.restLength ?? surfaceLen;
  const springErr = Math.abs(surfaceLen - rest);
  if (springErr <= 0.04) push('ok', '弹簧初态', `弹簧初始接近原长（表面长 ${surfaceLen.toFixed(2)}m / 原长 ${rest.toFixed(2)}m）`);
  else push('error', '弹簧初态', `弹簧初始被强制拉压 ${(springErr * 100).toFixed(1)}cm（表面长 ${surfaceLen.toFixed(2)}m / 原长 ${rest.toFixed(2)}m），开场会莫名抽动`);
  return F;
}

// O-004：verifyAlive 由 runAgentVerify 注入（场景纪元+自查实例令牌双判据）。
// 返回 true=整轮完成（报告已落）；false=中途过期烂尾（报告一字不写）。
// 重跑自查必须核对「现在的实建文档」，不能拿建场瞬间的 physics/pos 快照假绿：
// 教师在检查器里改质量/摩擦/位置后再点重跑，题给 vs 实建对账要抓出这次篡改。
function refreshAgentVerifyCtxFromDoc(ctx) {
  if (!ctx) return;
  for (const it of ctx.items || []) {
    const e = getEntity(doc, it.id);
    it.missingInDoc = !e;
    if (!e) continue;
    it.type = e.type;
    it.name = e.name;
    it.params = { ...(e.params || {}) };
    it.pos = [...e.transform.pos];
    it.rotZ=e.transform.rot?.[2]??0;
    it.rotY = (e.transform.rot || [0, 0, 0])[1] || 0;
    it.scale = e.transform.scale ? [...e.transform.scale] : [1, 1, 1];
    it.physics = { ...(e.physics || {}) };
    it.isDynamic = e.physics && e.physics.body === 'dynamic';
    it.onTrack = !!(e.physics && e.physics.onTrack);
  }
  for (const at of ctx.attaches || []) {
    const ea = doc.entities.find((x) => x.name === at.aName);
    const eb = doc.entities.find((x) => x.name === at.bName);
    if (ea) at.aPos = [...ea.transform.pos];
    if (eb) at.bPos = [...eb.transform.pos];
  }
}

async function runAgentVerifyInner(verifyAlive = () => true, {positionRepairs=true} = {}) {
  const ctx = agentVerifyCtx;
  refreshAgentVerifyCtxFromDoc(ctx);
  // 已被教师删除的对象不参与几何/运动核对；但要保留在原始 ctx 映射中，
  // 让 fidelity 的 plan 覆盖账以「题给实体缺失」报红。撤销删除后重跑可恢复入账。
  const auditCtx = { ...ctx, items: (ctx.items || []).filter((it) => !it.missingInDoc) };
  // ---- 1. 静态核对：穿透（26 向射线）+ 坡面语义/题给位置/连接（纯函数） ----
  const penetrations = {};
  for (const it of auditCtx.items) {
    // bowl=开放薄壳：自心 26 向射线必穿自家开口打到腔内物体，误判「碗嵌球」并把碗阶梯
    // 抬成悬空（B5 双次实锤）。凹腔内的球由球自身嵌入核对兜底（球的射线只扫到局部碗壁）。
    // bowl=开放薄壳/绳·弹簧=连接件 mesh(悬链穿过端物体是常态,无碰撞体)——都不参与嵌入口径(MOD-504 竖直圆实锤:正下方球被绳段误判抬飞)
    const isDoubleRodFixture = (ctx.plan?.emFamily === 'doubleRodEM' || doc.entities.some((x) => x.type === 'doubleRodEM')) && (it.type === 'doubleRodEM' || (it.type === 'box' && it.physics?.body === 'fixed'));
    penetrations[it.id] = (it.type === 'bowl' || it.type === 'rope' || it.type === 'spring' || it.type === 'tank' || it.type === 'ground' || it.type === 'track' || it.type === 'ramp' || it.type === 'curvedRamp' || it.type === 'waveFloor' || it.onTrack || isCollisionFreeBorisItem(it) || isDoubleRodFixture) ? 0 : (entityPoseBlocked(it.id, it.pos) || 0);
  }
  let findings = auditStatic({ ...auditCtx, penetrations });
  const liveSpringFindings=(ctx.springLinks||[]).map(link=>{
    const reason=springRelationFault(link,doc,runtime);
    return {sev:reason?'error':'ok',cat:'连接·真实弹簧',item:link.label,id:link.id,
      msg:reason||(agentPlan?.cartRecoil?'已核对单向接触力绑定到两辆实际小车，无弹簧关节。':'已核对题给两端 ID 与实际 Rapier 弹簧')};
  });

  let fidelityRows = findings.fidelityRows || [];
  // 综合装置链的板/块/弹簧/挡墙是确定性紧密装配：通用射线嵌入审计会把设计接触、
  // 弹簧端点没入连接面、管内约束球误报成嵌入。此类场景的空间关系由 chainLayout 保证，
  // 嵌入结论降级为提示，绝不触发自动搬移（此前会把管内小球拉离轨道）。
  if (ctx.plan && ctx.plan.complexChain) {
    // 综合链的板/块/地面是「设计接触」，门架挡墙是「视觉跨骑但碰撞体高架」，
    // 通用 26 向中心射线必然把合法贴合当成嵌入；更糟的是自动修复会把题给墙位
    // 从 y=0.30 搬到 spawnY=0.08，直接制造 A-01 题给位置失真。此处不能用通用探针
    // 判罪，改由下方 auditComplexChainAssembly 的专用几何合同（支撑贴合/门架净空/
    // 碰撞轴线/出口间距/弹簧原长）负责诚实报红。
    const hadEmbedProbe = findings.some((f) => f.cat === '静态·嵌入' && f.sev === 'error');
    findings = findings.filter((f) => !(f.cat === '静态·嵌入' && f.sev === 'error'));
    findings.push({
      sev: 'ok', cat: '静态·嵌入', item: '综合装置链',
      msg: hadEmbedProbe
        ? '通用嵌入探针不适用于设计接触装配，已改用综合链专用几何合同复核（不自动搬移题给件）'
        : '综合装置链采用专用几何合同复核嵌入/贴合',
    });
  }
  findings.push(...auditComplexChainAssembly());
  // O-007：电磁不是实体计数题。静态专项账复核共盒匀强 E/B、charge/Boris 接口、
  // v=E/B 解析抵消与屏对准；不支持的电磁结构在这里诚实亮红/亮黄。
  if(!agentPlan?.pointChargePair)findings.push(...auditElectromagneticStatic(auditCtx));
  findings.push(...liveSpringFindings);
  // ---- 2. 自动修复（一轮 ≤6 处）：嵌入抬升 / 坡面重算落点 / 题给位置还原 ----
  let repaired = 0;
  // RP-FIX（地上钉）：承景类（地面/斜面/曲面/轨道/水槽）不参与抬升修复——嵌入的根源几乎
  // 总是「物体被放进了承景」，抬承景=把地板搬到球头上（竖直上抛实锤：地面被抬 0.3m 压住
  // 上抛球，弹出抵消初速后坠出世界）。承景若真有问题交给模型修订，不动几何。
  const SCENERY = new Set(['ground', 'ramp', 'curvedRamp', 'bowl', 'waveFloor', 'track', 'tank', 'conveyor', 'pulley']);
  const fixables = findings.filter((f) => {
    if (!positionRepairs || f.sev !== 'error' || !f.repair) return false;
    const it = ctx.items.find((x) => x.id === f.id);
    if (it && isCollisionFreeBorisItem(it)) return false;   // P0-3 双保险：无碰撞 Boris 粒子永不抬升/重排 lanes
    return !(it && SCENERY.has(it.type) && f.repair === 'lift');
  });
  if (fixables.length) {
    const fixes = [];
    for (const f of fixables.slice(0, 6)) {
      const it = ctx.items.find((x) => x.id === f.id);
      if (!it) continue;
      let np = null;
      // 修复候选位必须过实机网格口径（entityPoseBlocked，与定罪的同一把尺）才落地——
      // 探针网格/实机网格在斜坡楔体边缘会有分叉，双尺必翻车（complex 场景实测）。
      // 阶梯到 1.2m 管深嵌（方块嵌斜坡要 >0.5m）；环搜搬家兜底（己身占位不干扰）。
      const spotOk = (c) => entityPoseBlocked(it.id, c) === 0;
      if (f.repair === 'lift') {
        // RP-FIX：首选「自然静置高」（球=半径/盒=半高）——题给半埋位被修后落在贴面接触，
        // 而不是 +0.2 悬空（旧阶梯首选 0.02~0.2，嵌得深的球被抬到脱离题意的空中）
        const c = registry.getComponent(it.type);
        const rest = c && c.spawnY ? c.spawnY(it.params || {}) : null;
        const cands = [];
        if (rest != null) cands.push([it.pos[0], +rest.toFixed(3), it.pos[2]]);
        cands.push(...[0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.8, 1.2].map((lift) => [it.pos[0], it.pos[1] + lift, it.pos[2]]));
        const spot = placementFindSpot(it.type, it.params, it.pos, it.rotY, it.isDynamic);
        if (spot) cands.push(spot);
        np = cands.find(spotOk) || null;
      } else if (f.repair === 'onramp' && ctx.ramp) {
        const geom = rampGeomFromParams(ctx.ramp.params);
        const rr = it.type === 'box' ? ((it.params.sy ?? 0.3) / 2) : (it.params.radius ?? 0.15);
        np = it.given && it.given.slopeDistFromBottom != null
          ? pointOnRampAtDistance(geom, rr, it.given.slopeDistFromBottom)
          : ballOnRamp(geom, rr);
        if (!spotOk(np)) {
          const cands = [0.02, 0.05, 0.1, 0.2].map((lift) => [np[0], np[1] + lift, np[2]]);
          np = cands.find(spotOk) || np;
        }
      } else if (f.repair === 'restore' && it.given.position) {
        const gp = [...it.given.position];
        // RP-FIX：题给位本身半埋（y < 静置高）时钳到贴面——原样还原=下一轮自查再定罪死循环
        const cc = registry.getComponent(it.type);
        const restH = cc && cc.spawnY ? cc.spawnY(it.params || {}) : null;
        if (restH != null && gp[1] < restH) gp[1] = +restH.toFixed(3);
        const cands = [gp, ...[0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.8, 1.2].map((lift) => [gp[0], gp[1] + lift, gp[2]])];
        const spot = placementFindSpot(it.type, it.params, gp, it.rotY, it.isDynamic);
        if (spot) cands.push(spot);
        np = cands.find(spotOk) || null;
      }
      if (np) fixes.push({ id: it.id, name: it.name, to: np });
    }
    if (fixes.length) {
      beginHistoryBatch();
      try {
        for (const fx of fixes) {
          opUpdateEntity(fx.id, { transform: { pos: fx.to.map((v) => +v.toFixed(3)) } },
            'Agent 自查修正 ' + fx.name, { rebuild: false, rerender: false });
          const it = ctx.items.find((x) => x.id === fx.id);
          if (it) it.pos = [...fx.to];
        }
      } finally {
        rebuildAll();
        endHistoryBatch(`Agent 自查自动修正 ${fixes.length} 处放置`);
      }
      repaired = fixes.length;
      // 修复后重算静态：修好的不再列（换一条修复注记），没修好的保留原样
      const pen2 = {};
      for (const it of auditCtx.items) pen2[it.id] = (it.type === 'bowl' || it.type === 'rope' || it.type === 'spring' || it.type === 'tank' || it.type === 'ground' || it.type === 'track' || it.type === 'ramp' || it.type === 'curvedRamp' || it.type === 'waveFloor' || it.onTrack) ? 0 : (entityPoseBlocked(it.id, it.pos) || 0);
      const reaudit = auditStatic({ ...auditCtx, penetrations: pen2 });
      fidelityRows = reaudit.fidelityRows || fidelityRows;
      const stillBad = reaudit.filter((f) => f.sev === 'error');
      findings = [
        ...reaudit.filter((f) => f.sev !== 'ok'),
        ...findings.filter((f) => f.sev !== 'error' || !f.repair),
        stillBad.length
          ? { sev: 'warn', cat: '静态·修复', item: '自动修复', msg: `尝试自动修正 ${repaired} 处放置，仍有 ${stillBad.length} 处未解决（可手动调整后重跑自查）` }
          : { sev: 'ok', cat: '静态·修复', item: '自动修复', msg: `已自动修正 ${repaired} 处放置（独立历史条目，Ctrl+Z 可撤销）` },
      ];
    }
  }
  // ---- 3. 视觉预检（R7-B1）：网格覆盖 + 建场定格帧。相机先收敛——半途相机的判定不可信 ----
  viewport.settleFocus();
  syncAtwoodRopes();
  const visBodies = [];
  for (const e of doc.entities) {
    const b = viewport._bindLookup(e.id);
    visBodies.push({ id: e.id, name: e.name, type: e.type, hasMesh: !!(b && b.mesh && b.mesh.visible) });
  }
  let ropeSegs = 0;
  viewport.scene.traverse((o) => { if (o.name === 'atwoodRope' && o.visible) ropeSegs++; });
  findings.push(...auditVisualCoverage({
    bodies: visBodies, ropeSegs,
    hasPulleyPair: doc.entities.some((e) => e.physics && e.physics.onPulley),
  }));
  const t0Stats = frameStats();
  for(const e of doc.entities.filter(x=>x.type==='pressureProbe')){
    const rec=runtime.sensorReadings.get(e.id);
    findings.push({sev:rec?.status==='wet'?'ok':'warn',cat:'物理·静压',item:e.name,
      msg:rec?.status==='wet'?
        `深度 ${rec.depth.toFixed(3)} m，液体表压 ${rec.gaugePa.toFixed(2)} Pa；${rec.absolutePa==null?'水面基准未给，不报绝压。':'绝压 '+rec.absolutePa.toFixed(2)+' Pa。'}`:
        '测点不在唯一静液区域内，不报告水压数值。'});
  }
  if(agentPlan?.pointChargePair){
    const q=runtime.sampleChargePairMidpoint(),tol=1e-8;
    const d=q?q.sources[1].center[0]:0;
    const kQ=q?q.sources[0].q/(4*Math.PI*VACUUM_PERMITTIVITY_PC):0;
    const expectedE=q?.sameSign?0:2*kQ/(d*d),expectedV=q?.sameSign?2*kQ/d:0;
    const ok=q&&Math.abs(q.E[0]-expectedE)<tol&&Math.hypot(q.E[1],q.E[2])<tol&&Math.abs(q.V-expectedV)<tol;
    findings.push({sev:ok?'ok':'error',cat:'物理·静电',item:'两固定源中点',
      msg:ok?'原全空间场叠加：E='+Math.hypot(...q.E).toFixed(2)+' N/C；同一带电球解析势叠加 V='+q.V.toFixed(2)+' V（无穷远零点）。':
      '点源与实际固定球未成对绑定，或中点结果不满足同量两源的对称性。'});
  }
  // ---- 4. 运动探针 + 理论对照 + NDC 出画（理论要在重置前算——报告/碰撞数据活在 runtime） ----
  let worldTracks = [];
  let slopeOutline=null, floatShot=null;
  let skipIds = [];
  let tEndStats = null;
  if (mode !== 'edit') resetSim(true, { keepEpoch: true });   // O-004：持令牌任务自己的归位准备，不是换代
  if (doc.entities.some((e) => e.physics.body === 'dynamic' || e.physics.gravitating)) {
    setAgentStage('verifying', '检查装置运行');
    let probe;
    _probing = true;
    try {
      probe = await motionProbe();
    } finally {
      _probing = false;
    }
    // O-004：探针 null=换代收兵。过期轮一字不写——报告/快照/修正/阶段推进全属于旧场景，
    // 写进新场景就是 A-04 的「新场景收旧报告」。世界姿态由换代动作（applyDoc/reset/undo）自己负责。
    if (!probe || !verifyAlive()) { staleStats.verifyDrops++; return false; }
    snapshotSeries(probe.series, (probe.entities[0] || {}).name, agentVerifyCtx && agentVerifyCtx.plan.questionType);   // DE-1：探针数据也可导出
    if(agentPlan?.classCartImpact){
      const collision=classCartImpactState(), sample=collision&&classCartImpactSample(collision,true);
      const theory=sample&&classCartImpactTheory(collision,sample);
      const ok=theory&&sample.v.every((v,i)=>Math.abs(v-theory.speeds[i])<.012)&&
        Math.abs(sample.p[0]-sample.p[1])<.015&&Math.abs(sample.k[1]-theory.ke)<.025;
      findings.push({sev:ok?'ok':'error',cat:'运动·一维正碰',item:'双车接触实测',
        msg:ok?'两车真实接触，实测有向速度与按题给 e 的解析一致；检查了总水平动量和碰后动能。':
          '未取得符合题给恢复系数的两车接触样本；不把示意箭头当作碰撞。'});
    }
    const moving=auditMotion(probe), lever=agentPlan?.leverBalance&&classLeverStation();
    // A qualified central free hinge with independently measured near-zero rotation
    // is equilibrium, not a generic stuck warning. Every other diagnostic remains.
    const still=lever?.model.balanced&&measureClassLever(lever).pass;
    findings.push(...(still?moving.filter(f=>!(f.cat==='运动·卡滞'&&f.sev==='warn'&&
      [lever.beam,lever.left,lever.right].some(e=>e.name===f.item))):moving));
    findings.push(...auditElectromagneticMotion(probe));
    findings.push(...auditSupportContinuity(probe));
    // RP-AUDIT（渲染-物理一致性）：出生跳变/网格漂移/链接端点贴合/幽灵碰撞——纯计算口径
    findings.push(...auditRenderPhysics(probe.rp || {}));
    // 世界级出界的体不再重复做取景定罪（同一问题一次报告；p37 C 计数口径依赖这条去重）
    skipIds = findings.filter((f) => f.cat === '运动·出界' && f.id != null).map((f) => f.id);
    worldTracks = worldTracksOf(probe);
    slopeOutline = slopeBoxMeshOutline(probe);
    floatShot=buildFloatingWindow(worldTracks);
    const ndcT = projectAuditTracks(worldTracks, slopeOutline);
    findings.push(...auditVisualNdc({ tracks: ndcT, skipIds }));
    const subject=floatShot?worldTracks.map(t=>floatingOutlineTrack(t,floatShot.r)):ndcT;
    findings.push(...auditVisualSubject({ tracks: subject }));
    tEndStats = frameStats();
    const info=coarseDocInfo();
    // Collision above already compared native contact speeds, momentum, and energy
    // with the scoped two-cart theory. The generic two-sphere explainer isn't that test.
    const tf=agentPlan?.classCartImpact?.gates?null:agentPlan?.agentBuoyantCubes?verifyBuoyantCubes(probe):
      agentPlan?.cradleSpring ? verifyCradleMotion(probe,agentPlan.cradleSpring)
      : agentPlan?.linearDragPair ? verifyDropPairMotion(probe) : (info?.topology==='linearDrag' ? null : verifyTheory(probe));
    if (tf) findings.push(tf);
    // 理论通道没接住的题型 → 物理量级粗对账兜底（观察量 vs 闭式预期，30% 口径）
    if (!tf || tf.unsupported) {
      const cf = auditPhysicsCoarse({ samples: probe.samples, docInfo: info });
      if (cf) findings.push(cf);
    }
    for(const tank of doc.entities.filter(e=>e.type==='tank'&&e.params?.agentTankHeave)){
      const [x,,z]=tank.transform.pos,{sx,sz,density}=tank.params;
      const ball=doc.entities.find(e=>e.type==='sphere'&&e.params?.agentTankHeave&&
        Math.abs(e.transform.pos[0]-x)+e.params.radius<=sx/2-.02&&
        Math.abs(e.transform.pos[2]-z)+e.params.radius<=sz/2-.02);
      const b=ball&&runtime.binds.get(ball.id);
      if(!b?.body)continue;
      const vol=4*Math.PI*ball.params.radius**3/3, expected=b.body.mass()/(density*vol);
      const measured=(b._vSub??0)/vol;
      if(expected>=1){
        findings.push({sev:'ok',cat:'物理·浮力',item:tank.name,msg:expected>1?
          '按给定密度不能在表面漂浮：即使全浸，浮力仍小于重力。':
          '密度相同：全浸时浮力等于重力，不必露出液面。'});
      }else{
        const stable=Math.abs(b.body.linvel().y)<.015&&Math.abs(measured-expected)<.002;
        findings.push({sev:stable?'ok':'warn',cat:'物理·浮力',item:tank.name,msg:stable?
          `试跑浸没 ${(measured*100).toFixed(2)}%；密度比预测 ${(expected*100).toFixed(2)}%（体积份额，不是高度比例）。`:
          `样球仍在浮沉；稳定后预测浸没 ${(expected*100).toFixed(2)}%（体积份额）。`});
      }
    }
    const latchBodies=doc.entities.filter(e=>e.params?.contactLatch===true);
    if(latchBodies.length){
      const receipt=runtime.contactLatch?.receipt;
      if(!runtime.contactLatch||runtime.contactLatch.failed){
        findings.push({sev:'error',cat:'物理·粘连',item:'接触关节',msg:'未启用合格的双体原生接触关节；不能确认永久粘连。'});
      }else if(!receipt){
        findings.push({sev:'warn',cat:'物理·粘连',item:'接触关节',msg:'探测窗内未观测到两个本体的首次压缩碰撞；暂不能确认粘连。'});
      }else{
        const s=probe.samples.at(-1)?.states||{};
        const [a,b]=latchBodies.map(e=>s[e.id]?.v);
        const ok=a&&b&&a.every((v,k)=>Math.abs(v-b[k])<.01);
        findings.push({sev:ok?'ok':'error',cat:'物理·粘连',item:'接触关节',
          msg:ok?`实际压缩接触 t=${receipt.t.toFixed(3)} s 才锁定刚性连接；两体同速 ${a[0].toFixed(3)} m/s。`:
          '得到真实碰撞记录，但约束后的速度未核对为一致，不能确认粘连。'});
      }
    }
    if (teachArmed.length && agentVerifyCtx && agentVerifyCtx.plan === agentPlan) {
      const probeDur = probe.samples.length ? probe.samples[probe.samples.length - 1].t : 4.5;
      teachArmed = calibrateTeachingTimeline(teachArmed, { duration: probeDur }).map((t) => ({
        ...t, shot: t.shot || defaultShotForTip(t), fired: false,
      }));
      if (agentPlan && Array.isArray(agentPlan.teaching) && agentPlan.teaching.length) {
        agentPlan.teaching = teachArmed.map(({ fired, sub, at, ...rest }) => rest);
      }
      renderTeachList();
    }
    resetSim(true, { keepEpoch: true });   // 探针跑完回初始态（在理论提取之后——collisionReports 随重置清空）；O-004：持令牌任务内部归位不换代
  }
  findings.push(...auditVisualFrame({ t0: t0Stats, tEnd: tEndStats }));

  // ---- 5. 视觉修复循环（R7-B2）：重取景/包络补拍 ≤2 轮 → 复检。复检用已存世界轨迹
  //      按新相机重投（不重跑模拟）+ 定格帧现渲重采样；修不动就如实保留 error ----
  const visual = { rounds: 0, repaired: [] };
  const initialBadCats = [...new Set(findings.filter((f) => f.sev === 'error'
    && (f.repair === 'reframe' || f.repair === 'tightframe')).map((f) => f.cat))];
  const replaceCat = (cat, fs) => {
    for (let i = findings.length - 1; i >= 0; i--) if (findings[i].cat === cat) findings.splice(i, 1);
    findings.push(...fs);
  };
  const replaceItem = (cat, item, f) => {
    const i = findings.findIndex((x) => x.cat === cat && x.item === item);
    if (i >= 0) findings.splice(i, 1, f); else findings.push(f);
  };
  while (visual.rounds < 2) {
    const bad = findings.find((f) => f.sev === 'error' && (f.repair === 'reframe' || f.repair === 'tightframe'));
    if (!bad) break;
    visual.rounds++;
    setAgentStage('verifying', `自查：视觉修复第 ${visual.rounds} 轮（${bad.repair === 'reframe' ? '轨迹包络重取景' : '主体特写重取景'}）…`);
    let fixedNow = false;
    if (bad.repair === 'reframe') {
      // 包络补拍：动态体全程轨迹包络并入取景（R6-037③ 终点出画的应用内版本）；
      // 包络 >60m 属世界级远走，重取景只会把一切拍成芝麻——不硬救，如实保留
      const box = new THREE.Box3();
      for (const tr of worldTracks) for (const p of tr.pts) box.expandByPoint(new THREE.Vector3(p[0], p[1], p[2]));
      const size = box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length();
      if (size > 0 && size <= 60) {
        viewport.focusScene(box);   // 静态场景与地面切片由 focusScene 自带并入
        viewport.settleFocus();
        fixedNow = true;
      }
    } else {
      // 主体特写：只框「动作」= 动态体网格 ∪ 全程轨迹包络（绕过 focusScene 的全场景
      // 并入——超大静态道具正是病因）。只框初始位姿会让行程终点出画，与出画修复互
      // 相打架（实测两轮振荡），必须一并框住
      const box = new THREE.Box3();
      for (const e of doc.entities) {
        if (e.physics.body !== 'dynamic') continue;
        const b = viewport._bindLookup(e.id);
        if (b && b.mesh && b.mesh.visible) box.expandByObject(b.mesh);
      }
      for (const tr of worldTracks) for (const p of tr.pts) box.expandByPoint(new THREE.Vector3(p[0], p[1], p[2]));
      if (slopeOutline) box.union(slopeOutline.worldBox);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        viewport.snapTo(center, Math.max(box.getSize(new THREE.Vector3()).length() * 1.6, 2.2));
        fixedNow = true;
      }
    }
    if (!fixedNow) { delete bad.repair; break; }
    const reT = projectAuditTracks(worldTracks, slopeOutline);
    const reNdc = auditVisualNdc({ tracks: reT, skipIds })[0];
    replaceCat('视觉·出画', [reNdc]);
    const reSubj = auditVisualSubject({ tracks: floatShot?worldTracks.map(t=>floatingOutlineTrack(t,floatShot.r)):reT })[0];
    replaceCat('视觉·主体', [reSubj]);
    const reFrame = auditVisualFrame({ t0: frameStats() })[0];
    replaceItem('视觉·画面', '建场定格帧', reFrame);
    if (reNdc.sev !== 'error' && reFrame.sev !== 'error' && reSubj.sev !== 'error') break;
  }
  // 记账：开场坏过、循环后已无 error 的类 = 自动修复成功的类（一轮重取景常同时治好出画+主体）
  for (const c of initialBadCats) {
    if (!findings.some((f) => f.cat === c && f.sev === 'error')) visual.repaired.push(c);
  }
  if (visual.repaired.length) {
    findings.push({ sev: 'ok', cat: '视觉·修复', item: '自动重取景', msg: `视觉问题已自动修复（${visual.repaired.join('、')}），共 ${visual.rounds} 轮` });
  } else if (visual.rounds) {
    findings.push({ sev: 'warn', cat: '视觉·修复', item: '自动重取景', msg: `已尝试 ${visual.rounds} 轮重取景仍未全过——建议手动取景（双击聚焦按钮=全景）后重跑自查` });
  }
  // R9：_meshGap 盒-盒真实表面间隙已根治长木板↔滑块 59.6cm 假幽灵碰撞，不再需要任何特例豁免。
  // 复合链已配备专属分段确定性解释器（O-006），理论对照不再强行降级掩盖。
  if (agentPlan && agentPlan.complexChain) {
    for (const f of findings) {
      if (f.cat === '理论对照' && f.sev === 'error' && f.unsupported) {
        f.sev = 'warn';
      }
    }
  }
  if (agentPlan.readiness === 'schematic') findings.push({sev:'warn',cat:'建场范围',item:'示意',msg: agentPlan.motionNote || '当前为示意参数，不验证原题数值答案'});
  agentVerifyState = { findings, summary: summarize(findings), fidelityRows, repaired, visual, at: Date.now(), epoch: sceneEpoch };   // O-004：报告钉上纪元，诊断/测试可核对新鲜度
  renderAgentVerify();
  const s = agentVerifyState.summary;
  agentOps.push({ op: '视觉自检', target: `${s.ok}✓ ${s.warn}⚠ ${s.error}✗${visual.repaired.length ? '（自动修 ' + visual.repaired.length + ' 类）' : ''}`, ok: s.error === 0 });
  setAgentStage('built', `${agentPlan.readiness === 'schematic' ? '示意场景，未验证答案' : '已建场'}，自查 ${s.ok}✓ ${s.warn}⚠ ${s.error}✗`);
  if (doc.entities.some((e) => e.physics && e.physics.body === 'dynamic')) advanceCopilotToDirect();   // O-003：建场闭环后 CTA 真实可见
  setupVariantPanel();   // A2d：自查（含自动修复）后的终态 doc 才做变式基线
  setupPoePanel(currentPresetId, doc);
  toast(s.error ? `自查发现 ${s.error} 处问题（见 Agent 页签）`
    : s.warn ? `基础自查完成，${s.warn} 项仍需核对（见 Agent 页签）` : '自查全部通过');
  return true;   // O-004：整轮完成（报告已落），外层据此决定是否调度模型修订
}

// O-007 速度选择器解释窗口：按几何/初速动态估计而不是魔法常数——
// 慢粒子到达最远探测屏的时间 + 偏转余量。自定义更远屏/更慢束/更大场区不再采样不足。
// 下限 2.0s 保证场区偏转段采足；上限 8s 防异常装置无限等待（粒子未命中飞走时窗口有界）。
function velocitySelectorNeedT(doc) {
  const parts = doc.entities.filter((e) => e.physics?.body === 'dynamic' && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  const dets = doc.entities.filter((e) => e.type === 'detector' && e.params?.enabled !== false);
  let t = 0;
  for (const p of parts) {
    const lv = p.physics.linvel || [0, 0, 0];
    const v = Math.hypot(lv[0], lv[1], lv[2]);
    if (!(v > 0.01)) continue;
    const bm = [lv[0] / v, lv[1] / v, lv[2] / v];
    let far = 0;
    for (const d of dets) {
      const dist = (d.transform.pos[0] - p.transform.pos[0]) * bm[0]
        + (d.transform.pos[1] - p.transform.pos[1]) * bm[1]
        + (d.transform.pos[2] - p.transform.pos[2]) * bm[2];
      if (dist > far) far = dist;
    }
    if (!(far > 0)) far = 5;   // 无屏场景保守 5m 直线飞行估计
    t = Math.max(t, far / v);
  }
  return Math.min(8, Math.max(2.0, (t || 1.5) + 0.55));
}

function isMassSpectrometerSceneDoc(d) {
  return !!findMassSpectrometerLayout(d, { enabledOnly: false });
}

// 质谱仪窗口：选择区直线飞行时间 + 最大半周期 πm/(|q|B)，再留定格/读屏余量。
// 不用魔法常数：改 B、质量或入口距离时采样窗口随真实物理时间变化。
function isCyclotronSceneDoc(d) {
  return !!findCyclotronLayout(d, { enabledOnly: false });
}

// 回旋加速器解释窗：至少 4 个完整回旋（8 次穿缝）+ 收尾余量。
// 频率随 B/q/m 真实变化；不能用 4s 魔法窗，否则改参数后证据采样不足。
function cyclotronNeedT(doc) {
  const layout = findCyclotronLayout(doc, { enabledOnly: false });
  const th = layout ? cyclotronTheory(layout) : null;
  const period = th && Number.isFinite(th.period) && th.period > 0 ? th.period : 2.1;
  return Math.min(12, Math.max(6.5, period * 4.0 + 0.75));
}

function isHelicalSceneDoc(d) {
  return !!isHelicalCandidate(d);
}

// 螺旋线解释窗：至少约 3 个回旋周期，且若出场屏在 v∥ 下游则覆盖真实命中+少量定格。
// 周期/命中时间随 B/q/m/v∥/屏位置实算，不用 5s 魔法窗口。
function helicalNeedT(doc) {
  const layout = assessHelicalLayout(doc, { enabledOnly: false }).layout;
  const th = layout ? helicalTheory(layout) : null;
  const period = th && Number.isFinite(th.period) && th.period > 0 ? th.period : 1.4;
  let tHit = null;
  if (layout && layout.endScreen && Math.abs(layout.vParallel) > 1e-6) {
    const d = layout.endScreen.transform?.pos || null;
    if (d) {
      const axial = (d[0] - layout.pos0[0]) * layout.bHat[0] + (d[1] - layout.pos0[1]) * layout.bHat[1] + (d[2] - layout.pos0[2]) * layout.bHat[2];
      if (axial / layout.vParallel > 0) tHit = axial / layout.vParallel;
    }
  }
  return Math.min(12, Math.max(4.2, period * 3.1 + 0.45, (tHit || 0) + 0.9));   // hit 后多留约一个 stillWindow，end 不等侥幸帧
}

function isMagneticMirrorSceneDoc(d) {
  const lay = assessMagneticMirrorLayout(d, { enabledOnly: false }).layout;
  const marked = /magneticMirror|磁镜|磁瓶/i.test(`${d?.name || ''}${(d?.tags || []).join(' ')}${(d?.entities || []).map((e) => e.name || '').join(' ')}`);
  return !!(lay && (marked || (d?.entities || []).some((e) => isMagneticBottleField(e))));
}

// 磁镜解释窗：第一次转折 + 至少三个相邻端点半往返 + 读数余量。
// 轴向近轴频率按当前 v⊥/k/B0 实算；不是固定 9s 魔法常数。
function magneticMirrorNeedT(doc) {
  const layout = assessMagneticMirrorLayout(doc, { enabledOnly: false }).layout;
  if (!layout || !(layout.curvatureK > 0) || !(layout.B0 > 0)) return 4.8;
  const omegaAx = Math.max(0.2, layout.vPerp0 * Math.sqrt(layout.curvatureK / Math.max(layout.B0, 1e-9)));
  const first = Math.PI / (2 * omegaAx);
  const half = Math.PI / omegaAx;
  return Math.min(11, Math.max(5.2, first + 3.35 * half + 0.65));
}

function isExbDriftSceneDoc(d) {
  const lay = assessExbDriftLayout(d, { enabledOnly: false, returnPartial: true }).layout;
  const marked = /exbDrift|E×B漂移|交叉电磁场漂移/i.test(`${d?.name || ''}${(d?.tags || []).join(' ')}${(d?.entities || []).map((e) => e.name || '').join(' ')}`);
  return !!(marked && lay && lay.particles.length >= 3);
}

// E×B 漂移解释窗：最慢回旋组至少 2.2 个周期 + 读数余量。
// 这是显式测量完成窗，不等待永不出现的静止；窗口随真实 q/B/m 计算。
function exbDriftNeedT(doc) {
  const layout = assessExbDriftLayout(doc, { enabledOnly: false, returnPartial: true }).layout;
  const th = layout ? exbDriftTheory(layout) : null;
  const periods = th ? th.particles.map((p) => p.period).filter((x) => Number.isFinite(x) && x > 0) : [];
  const slowest = periods.length ? Math.max(...periods) : 2.1;
  return Math.min(9, Math.max(4.8, slowest * 2.45 + 0.55));
}

function massSpectrometerNeedT(doc) {
  const layout = findMassSpectrometerLayout(doc, { enabledOnly: false });
  if (!layout) return 4.5;
  const Ba = Math.hypot(...(layout.analyzerB.params?.vector || [0, 0, 0]));
  const ab = fieldBox(layout.analyzerB);
  let t = 0;
  for (const p of layout.particles) {
    const lv = p.physics.linvel || [0, 0, 0];
    const v = Math.hypot(lv[0], lv[1], lv[2]);
    const q = Math.abs(p.physics?.charge?.q || 0);
    const m = Number.isFinite(p.physics?.charge?.mass) ? p.physics.charge.mass : p.physics.mass;
    if (!(v > 0.01) || !(q > 0) || !(m > 0) || !(Ba > 0)) continue;
    const bm = [lv[0] / v, lv[1] / v, lv[2] / v];
    const dEnter = lineBoxEntryDistance(p.transform.pos, bm, ab.center, ab.half);
    const tEnter = Number.isFinite(dEnter) ? dEnter / v : 1.2;
    t = Math.max(t, tEnter + Math.PI * m / (q * Ba));
  }
  return Math.min(8, Math.max(2.2, (t || 3.2) + 0.75));
}

// Atwood 教学窗必须停在绳端几何边界前：轻侧一旦升到滑轮中心/重侧落地，
// 现有 onPulley 理想导轨并没有“绳端到滑轮即止”的端点模型；继续长跑会把
// max(0,绳段) 的视觉审计变成巨大假漂移。这里按同一闭式加速度估计 90% 教学窗，
// 不延长/伪造物理，只是不把已知模型边界之外的状态拿去审计。
function atwoodTeachingWindow(doc, preferred = 1.6) {
  const pl = (doc.entities || []).find((e) => e.type === 'pulley');
  if (!pl) return preferred;
  const balls = (doc.entities || []).filter((e) => e.physics?.onPulley === pl.id && e.physics?.body === 'dynamic');
  if (balls.length !== 2) return preferred;
  const [a, b] = balls.slice().sort((x, y) => (x.transform.pos[0] ?? 0) - (y.transform.pos[0] ?? 0));
  const heavy = (a.physics.mass ?? 1) >= (b.physics.mass ?? 1) ? a : b;
  const light = heavy === a ? b : a;
  const dm = Math.abs((heavy.physics.mass ?? 1) - (light.physics.mass ?? 1));
  if (!(dm > 1e-9)) return preferred;
  const g = Math.abs(doc.gravity ?? -9.81) || 9.81;
  const R = pl.params?.radius ?? 0.3;
  const I = pl.params?.massivePulley === true
    ? (pl.physics?.inertia?.tensor?.[2]?.[2] ?? pl.physics?.inertia?.value ?? 0)
    : 0;
  const meff = (heavy.physics.mass ?? 1) + (light.physics.mass ?? 1) + I / Math.max(1e-9, R * R);
  const acc = dm * g / Math.max(1e-9, meff);
  if (!(acc > 1e-9)) return preferred;
  const py = pl.transform.pos[1] ?? 3;
  const radiusOf = (e) => e.type === 'sphere' ? (e.params?.radius ?? 0.12) : ((e.params?.sy ?? 0.24) / 2);
  // 轻侧球顶抵达滑轮中心高度是 visual rope segment 的硬边界；重侧下方若有地面/轴承台，
  // 落地同样是另一个理想导轨失效边界。保守取更早者。
  const tUp = Math.sqrt(2 * Math.max(0.02, py - radiusOf(light) - light.transform.pos[1]) / acc);
  let tEnd = tUp;
  const ground = (doc.entities || []).find((e) => e.type === 'ground');
  if (ground) {
    const gy = (ground.transform.pos[1] ?? -0.05) + (ground.params?.sy ?? 0.1) / 2;
    const drop = heavy.transform.pos[1] - radiusOf(heavy) - gy;
    if (drop > 0.02) tEnd = Math.min(tEnd, Math.sqrt(2 * drop / acc));
  }
  // 至少需要 0.55s 才能给速度斜率拟合留下可信样本；若题面本身很快到端点，
  // 不为了自查而越过边界，只让解释层诚实报“测量窗口不足”。
  return Math.max(0.28, Math.min(preferred, tEnd * 0.9));
}

// 确定性运动探针：同步步进 needT 秒（照抄 runAndExplain 的题型窗口与预采基准），
// 每 12 步（0.1s）采全体位姿 + 系统动能；解释器主体系列复用 runtime.startRecording。
// O-004：探针是跨几十次事件循环让帧的长任务——每步前核对场景纪元。切场景/重置/undo 后
// 继续步进=污染新世界的物理态、样本混入两个场景（A-04 实锤）；过期立即 null 收兵。
async function motionProbe() {
  const probeEpoch = sceneEpoch;
  const probeAlive = () => sceneEpoch === probeEpoch;
  const hasRamp = doc.entities.some((e) => e.type === 'ramp');
  const isAstro = doc.entities.some((e) => e.physics.gravitating);
  const isRotation = doc.kind === 'rotation';
  const isSpring = doc.entities.some((e) => e.type === 'spring');
  const isTorsionPendulum = doc.entities.some((e) => e.type === 'torsionSpring');
  const isAtwood = doc.entities.some((e) => e.type === 'pulley');
  const isHinge = doc.entities.some((e) => e.joints && e.joints.some((j) => j.type === 'revolute'));
  const hasGround = doc.entities.some((e) => e.type === 'ground');
  // 单摆（MOD-501）：绳连接+恰好一个动态球（须在 momentum 兜底前判）
  const isPendulum = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro
    && doc.entities.some((e) => e.type === 'rope')
    && doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic').length === 1;
  // MOD-502 双摆对照：2 绳 2 球——窗口 5s（≥2 周期）+ 临时开 trails（逐球周期采样依赖）
  const isPendulumCompare = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro
    && doc.entities.filter((e) => e.type === 'rope').length === 2
    && doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic').length === 2;
  if (isPendulumCompare && !trailsOn) { setTrails(true); _pcTrailsAuto = true; }
  // MOD-504 竖直圆周：单球+绳+大水平初速——窗口 6s（≥3 圈）
  const _rope0 = doc.entities.find((e) => e.type === 'rope');
  const _ball0 = doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const _v0h = _ball0.length === 1 && _ball0[0].physics.linvel ? Math.hypot(_ball0[0].physics.linvel[0], _ball0[0].physics.linvel[2]) : 0;
  const isVertCircle = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro && _rope0 && _ball0.length === 1 && _v0h * _v0h >= 4.5 * Math.abs(doc.gravity || 9.81);
  // MOD-505 水平圆周：绳系单球+小水平初速+贴地（有 ground）——窗口 7.5s（≥2 周期）
  const isHorizCircle = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro && _rope0 && _ball0.length === 1
    && _v0h > 0.3 && _v0h * _v0h < 4.5 * Math.abs(doc.gravity || 9.81) && doc.entities.some((e) => e.type === 'ground');
  // MOD-510 弹开双车：双球+弹簧——窗口 2.5s + 临时开 trails（双球差分测速依赖）
  const _springDyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic');
  const isComplexChain = !!(agentPlan && agentPlan.complexChain);
  const isSpringPair = !isComplexChain && isSpring && !hasRamp && !isAtwood && !isHinge && !isAstro
    && _springDyn.length === 2
    && _springDyn.every((e) => e.type === 'sphere' && (!e.physics.linvel || e.physics.linvel.every((v) => Math.abs(v) < 1e-9)));
  const isSpringCoupled = !isComplexChain && isSpring && !hasRamp && !isAtwood && !isHinge && !isAstro
    && _springDyn.length >= 2 && !isSpringPair;
  const isParticleCollision = /particleCollision|粒子碰撞/i.test(`${doc.name || ""}${(doc.tags || []).join(" ")}`);
  const isCyclotron = isCyclotronSceneDoc(doc);
  const isMagneticMirror = !isCyclotron && isMagneticMirrorSceneDoc(doc);
  const isHelical = !isCyclotron && !isMagneticMirror && isHelicalSceneDoc(doc);
  const isExbDrift = !isCyclotron && !isMagneticMirror && !isHelical && isExbDriftSceneDoc(doc);
  const isMassSpectrometer = !isCyclotron && !isMagneticMirror && !isHelical && !isExbDrift && isMassSpectrometerSceneDoc(doc);
  const isVelocitySelector = !isCyclotron && !isMagneticMirror && !isHelical && !isExbDrift && !isMassSpectrometer && doc.entities.some((e) => e.type === 'field' && e.params?.field === 'electric')
    && doc.entities.some((e) => e.type === 'field' && e.params?.field === 'magnetic')
    && doc.entities.some((e) => e.physics?.body === 'dynamic' && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  // R10/O-006：旋转机构解释/测量窗与 runAndExplain 必须同口径。否则 verify 会用
  // 通用 4s 或旧 atwood 1.6s 窗口，把快进动采样不足/绳端越界误报成结构错误。
  const isMassivePulleyScene = doc.entities.some((e) => e.type === 'pulley' && e.params?.massivePulley === true);
  const isGyroscopeScene = doc.entities.some((e) => e.type === 'gyroscope');
  const isRollingRaceScene = doc.entities.filter((e) => e.physics?.body === 'dynamic' && e.params?.rollingRace === true).length >= 2;
  const isTurntableDropScene = doc.entities.some((e) => e.params?.turntableDrop === 'table');
  const isTorsionPendulumScene = doc.entities.some((e) => e.type === 'torsionSpring');
  const isFlywheelBrakeScene = doc.entities.some((e) => e.type === 'flywheelBrake');
  const isDoubleRodEMScene = doc.entities.some((e) => e.type === 'doubleRodEM');
  if ((isParticleCollision || isSpringPair || isSpringCoupled || isComplexChain || isCyclotron || isMagneticMirror || isHelical || isExbDrift || isVelocitySelector || isMassSpectrometer
    || isMassivePulleyScene || isGyroscopeScene || isRollingRaceScene || isTurntableDropScene || isTorsionPendulumScene) && !trailsOn) { setTrails(true); _pcTrailsAuto = true; }
  // 曲面族（B5）：碗震荡 T≈2s 需 ≥2 周期（6s）；曲面下滑 3.5s 够到坡底+捕获。
  // 须在 isProjectile 前摘走——曲面+单球+地面长得像抛体，会被拿去按滞空算窗口
  const isBowl = !isPendulum && doc.entities.some((e) => e.type === 'bowl');
  const isCurved = !isPendulum && (isBowl || doc.entities.some((e) => e.type === 'curvedRamp'));
  const isProjectile = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro && !isPendulum && !isCurved && hasGround
    && doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic').length === 1;
  const throwLesson=throwPairScene();
  // O-007：电磁场对带电粒子持续做功/施力，系统动量/能量根本不守恒——速度选择器
  // 绝不能落入动量兜底类（基线记账/窗口口径全是误配）。
  const isMomentum = !throwLesson && !isCyclotron && !isMagneticMirror && !isHelical && !isExbDrift && !isVelocitySelector && !isMassSpectrometer && !hasRamp && !isAstro && !isRotation && !isSpring && !isAtwood && !isHinge && !isProjectile && !isPendulum && !isCurved;
  // R8：isComplexChain 探针窗口 5.2s→8.5s——真机实测板块摩擦耦合的净漂移要到
  // ~7.5s 才完全显现（块被推+被弹簧弹回的往复要落定），原 5.2s 窗口在缺陷
  // 真正发生之前就已经停止采样，auditSupportContinuity 根本看不到后面的滑落。
  let needT = 4;
  if (isCurved) needT = 3.5;
  if (isBowl) needT = 6;
  if (isPendulum) needT = 5;
  if (isPendulumCompare) needT = 5;
  if (isMomentum) needT = 2.0;
  if (doc.entities.some((e) => e.type === 'box' && e.physics?.frictionPairRole === 'block' && Array.isArray(e.physics?.force) && Math.hypot(...e.physics.force) > 1e-9 && !(e.physics.forceDuration > 0 || e.physics.forceUntil > 0))) needT = 1.4;
  if (isRotation) needT = 3.5;
  if (isAstro) needT = 11;
  if (isSpring) needT = 6.5;
  if (isAtwood) needT = atwoodTeachingWindow(doc, isMassivePulleyScene ? 1.15 : 1.6);
  if (isGyroscopeScene) needT = 6.8;
  if (isRollingRaceScene) needT = rollingPairProbeWindow() ?? 2.65;
  if (isTurntableDropScene) needT = 4.5;
  if (isHinge && !isAtwood && !isTurntableDropScene && !isGyroscopeScene && !isFlywheelBrakeScene && !isTorsionPendulumScene) needT = 5.5;
  if (isTorsionPendulumScene) needT = 6.5;
  if (isFlywheelBrakeScene) needT = 4.8;   // 覆盖 tstop≈3.36s + 停后静止/反向检查窗
  if (isDoubleRodEMScene) needT = 2.4;     // 覆盖 7τ 瞬态指数收敛与稳态共加速段
  if (isProjectile) needT = 2.5;
  if (isSpringCoupled) needT = 2.8;
  if (isSpringPair) needT = 2.5;
  if (isVertCircle) needT = 6;
  if (isHorizCircle) needT = 7.5;
  if (isComplexChain) needT = 8.5;
  if (isParticleCollision) needT = 3.4;
  else if (isCyclotron) needT = cyclotronNeedT(doc);
  else if (isMagneticMirror) needT = magneticMirrorNeedT(doc);
  else if (isHelical) needT = helicalNeedT(doc);
  else if (isExbDrift) needT = exbDriftNeedT(doc);
  else if (isMassSpectrometer) needT = massSpectrometerNeedT(doc);
  else if (isVelocitySelector) needT = velocitySelectorNeedT(doc);
  if (isParticleCollision) needT = 3.4;   // 覆盖 t≈0.9s 碰撞 + ≥1.4s 后碰撞曲率/直线测量窗
  if (isProjectile) {
    // AG-568：抛体固定 2.5s 窗口在低重力/长滞空误判（月面斜抛滞空 6.25s → 理论对照假阳 44.4%）。
    // 窗口按真实滞空动态给：t=(vy0+√(vy0²+2g·h0))/g 再留 35% 采样余量，上限 14s
    const g = Math.max(0.3, Math.abs(doc.gravity) || 9.81);
    const pb = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
    const y0 = pb ? Math.max(0.2, pb.transform.pos[1]) : 1;
    const vy0 = pb && pb.physics.linvel ? pb.physics.linvel[1] : 0;
    const tFly = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * y0)) / g;
    needT = Math.min(14, Math.max(2.5, tFly * 1.35 + 0.4));
  }
  if (agentPlan?.motion === 'projectileToSlope') needT = agentPlan.derived.impactTime + 0.12;
  if (agentPlan?.sliding) { needT = 2.0; if (!trailsOn) setTrails(true); }
  if(agentPlan?.amplitudePendulum)needT=Math.max(4.1,...pendulumAmplitudeModels(doc).map(r=>1.8*r.finite+.2));
  if(agentPlan?.linearDragPair)needT=1.1;
  if(agentPlan?.agentBuoyantCubes)needT=1.7;
  if(agentPlan?.elevatorScale)needT=agentPlan.elevatorScale.duration;
  if(agentPlan?.cartRecoil)needT=1.2;
  if(agentPlan?.leverBalance){needT=1.2;setTrails(true);}
  if(agentPlan?.orbitCompare){needT=classOrbitPeriod()??4.3;setTrails(true);}
  if(throwLesson)needT=Math.max(...throwLesson.balls.map(e=>2*e.physics.linvel[1]/throwLesson.g))+.18;
  if(agentPlan?.physicalPendulumPair){
    if(!trailsOn){setTrails(true);_pcTrailsAuto=true;}
    needT=Math.max(3.6,...rodPairModels().map(r=>2.25*r.theory.period+.24));
  }
  const ball = doc.entities.find((e) => (e.type === 'sphere' || e.type === 'celestial') && e.physics.body === 'dynamic')
    || doc.entities.find((e) => e.physics.body === 'dynamic');
  if (isRotation) rotationWithDrift();
  if (isAstro) { astroWithDrift(); if (!trailsOn) setTrails(true); }
  if (isMomentum) {
    const en0 = runtime.energyTotals();
    if (!momentumBase || momentumBase.epoch !== runtime.epoch) {
      momentumBase = { epoch: runtime.epoch, KE: en0.ke, E: en0.ke + en0.pe };
    }
  }
  if (ball) runtime.startRecording(ball.id,{horizontalLanding:agentPlan?.motion==='projectile'});
  play();
  const entities = [];
  for (const [id] of runtime.binds) {
    const e = getEntity(doc, id);
    if (!e || (e.physics.body !== 'dynamic' && !e.physics.gravitating)) continue;
    // R8：补 frictionPairRole/halfH，供新的支撑连续性自查（auditSupportContinuity）
    // 判断一个"块"在探针全程是否一直被它的摩擦搭档托着，而不是只看出生位，
    // 不新增字段的话被托物体中途滑落/掉地这类缺陷永远不会被自查抓到。
    const halfH = e.params ? ((e.params.sy != null) ? e.params.sy / 2 : (e.params.radius != null ? e.params.radius : null)) : null;
    const xHalf = e.params ? ((e.params.sx != null) ? e.params.sx / 2 : (e.params.radius != null ? e.params.radius : null)) : null;
    const zHalf = e.params ? ((e.params.sz != null) ? e.params.sz / 2 : (e.params.radius != null ? e.params.radius : null)) : null;
    entities.push({
      id, name: e.name,
      expectExit: !!agentPlan?.sliding?.exit && e.physics.slidingPair,
      requiredMotion: e.params?.slopeFlight || !!agentPlan?.sliding && e.physics.frictionPairRole === 'block',
      boundsX: e.params?.slopeFlight ? Math.max(40, Math.abs(e.transform.pos[0]) + agentPlan.derived.horizontalRange * 1.3) : null,
      boundsY: e.params?.slopeFlight ? Math.max(60, e.transform.pos[1] + 10) : null,
      isDynamic: e.physics.body === 'dynamic',
      gravitating: !!e.physics.gravitating,
      locked: !!e.locked,
      v0: e.physics.linvel ? Math.hypot(e.physics.linvel[0], e.physics.linvel[1], e.physics.linvel[2]) : 0,
      frictionPairRole: e.physics.frictionPairRole || null,
      frictionPair: e.physics.frictionPair || null,
      halfH, xHalf, zHalf,
      // R10/O-006：定轴刚体可以「质心不动但真实旋转」。卡滞审计必须拿到类型/角速度，
      // 否则带质量滑轮、转盘这类绕固定轴运动的合法实验会被误报成全程未运动。
      type: e.type,
      fixedAxisRotation: e.params?.massivePulley === true || e.params?.turntableDrop === 'table'
        || e.physics.spinLock === true || (Array.isArray(e.joints) && e.joints.some((j) => j.type === 'revolute')),
      w0: e.physics.angvel ? Math.hypot(e.physics.angvel[0], e.physics.angvel[1], e.physics.angvel[2]) : 0,
      // O-007：电磁运动账需要电荷/积分权威与初始状态；不能用实体类型或视觉存在性替代。
      charge: e.physics.charge ? { ...e.physics.charge } : null,
      integrator: e.physics.integrator ? { ...e.physics.integrator } : null,
      v0vec: e.physics.linvel ? [...e.physics.linvel] : null,
      p0: [...e.transform.pos],
    });
  }
  const samples = [];
  const slopeBoxId = simpleSlopeBox(doc.entities)?.box.id;
  const ke = [];
  const every = 12;
  const total = Math.ceil(needT * 120);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isTest = typeof navigator !== 'undefined' && navigator.webdriver;
  // RP-AUDIT：渲染事实采集——t0（首步前：出生跳变+编辑态链接摆放）、事件帧（碰撞当步：
  // 幽灵间隙必须用事发时刻的网格位置量，事后量会把弹开后的间距误当幽灵）、周期帧
  const rpT0 = runtime.renderAuditFacts(0);
  const rpFrames = [];
  let rpColN = runtime.collisions.length;
  // PTC-FAST（2026-11）：分块粒度 4 步→60 步——真人浏览器探针墙钟提速 ~8×（原每 4 步
  // sleep(8ms)，6.5s 场景探针墙钟 10s+；现在 ~0.5s 模拟一块，长场景也能秒级出自查）。
  // webdriver 路径保持全同步（套件按同步步进写）。
  // O-004 测试钩子：raceTestHooks.probeChunk 注入真实分块让帧（webdriver 也走真实竞态窗口）。
  const probeAsync = raceTestHooks.probeChunk != null ? true : !isTest;
  const chunk = raceTestHooks.probeChunk != null ? raceTestHooks.probeChunk : (isTest ? total : 60);
  for (let s = 1; s <= total; s++) {
    if (!probeAlive()) {   // O-004：换代即刻停步——再多一步都是在新世界身体里写旧场景数据
      staleStats.probeChunks++;
      runtime.stopRecording();   // 收兵也要摘记录器：否则悬挂的 recording 会在新场景运行时可疑续录
      return null;
    }
    runtime.stepOnce();
    if (probeAsync && s % chunk === 0) {   // 分块让帧：进度可见 + 主线程不被饿死
      setAgentStage('verifying', `已检查 ${runtime.simT.toFixed(1)}/${needT} 模拟秒`);
      // O-004：测试钩子注入真实毫秒延迟时探针让帧变真竞态窗口（真实定时器，非零延迟巧合）
      await sleep(raceTestHooks.probeDelayMs != null ? raceTestHooks.probeDelayMs : 0);
    }
    if (runtime.collisions.length > rpColN) {
      rpFrames.push(runtime.renderAuditFacts(rpColN));   // 碰撞当步立即采样
      rpColN = runtime.collisions.length;
    } else if (s % (every * 2) === 0) {
      // 周期帧只查渲染漂移/端点贴合——事件必须用「事发当步」的网格位置量，
      // 事后拿分开后的位置量旧事件会把正常弹开误判成幽灵碰撞（实测 0.11→0.17m 假阳性）
      rpFrames.push(runtime.renderAuditFacts(runtime.collisions.length));
    }
    if (s % every === 0) {
      const states = {};
      for (const it of entities) {
        const t = runtime.telemetry(it.id);   // 全字段遥测（telemetryInto 的 out 有形状契约，直接用分配版）
        if (t) states[it.id] = { p: [...t.pos], v: [...t.vel], w: [...t.angvel] };
        const bind=runtime.binds.get(it.id);
        if(t&&(it.id===slopeBoxId||bind?.entity.params?.buoyantCube))states[it.id].q=[...t.quat];
        if(t&&bind?.entity.params?.buoyantCube)states[it.id].fluid=bind._cubeFluid;
      }
      samples.push({ t: runtime.simT, states });
      ke.push(runtime.energyTotals().ke);
    }
  }
  const projectileLanding=runtime.recording?.projectileLanding??null;
  const series = runtime.stopRecording();
  const flags = { isAstro, isRotation, isHinge, isAtwood };
  // O-007：trails 与场区域快照交给 auditElectromagneticMotion；只拷贝数据壳，
  // 运动判定仍在 agent-verify 纯函数层，不在页内散落物理公式。
  const emFieldSnap = (kind) => {
    const f = doc.entities.find((e) => e.type === 'field' && e.params?.field === kind && e.params.enabled !== false);
    return f ? {
      id: f.id, vector: [...(f.params.vector || [])],
      center: [...(f.params.bounds?.center || f.transform.pos)],
      halfExtents: [...(f.params.bounds?.halfExtents || [])],
    } : null;
  };
  const em = { electric: emFieldSnap('electric'), magnetic: emFieldSnap('magnetic') };
  return { samples, ke, entities, sceneFlags: { hasGround }, series, flags, projectileLanding, rp: { t0: rpT0, frames: rpFrames }, trails: runtime.trails, em };
}

// ============ R7-B1 视觉探针采样（页内侧）：NDC 投影 + 帧像素统计 + 世界轨迹 ============
// 判定纯函数在 agent-verify.js；这里只负责「相机投影/现渲像素/网格清点」这些页内事。
function ndcOf(p) {
  const el = viewport.renderer.domElement;
  const r = el.getBoundingClientRect();
  const [sx, sy] = viewport.screenPosOf(p[0], p[1], p[2]);
  return [+(((sx - r.left) / r.width) * 2 - 1).toFixed(4), +(-(((sy - r.top) / r.height) * 2 - 1)).toFixed(4)];
}

// 现渲一帧并下采样 320×180 灰度统计。主渲染器 preserveDrawingBuffer 未开——读回前
// 必须现渲（p49 同款坑：否则拿到清空后的空缓冲）
function frameStats() {
  viewport.render();
  const src = viewport.renderer.domElement;
  const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 180;
  const ctx = c2.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, 320, 180);
  const d = ctx.getImageData(0, 0, 320, 180).data;
  let sum = 0, bright = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    sum += g;
    if (g >= 40) bright++;
  }
  return { mean: +(sum / (d.length / 4)).toFixed(1), bright };
}

// 探针世界轨迹（NDC 判定与重取景复检共用：相机可换，世界坐标不变）
function worldTracksOf(probe) {
  const tracks = [];
  for (const it of probe.entities) {
    if (!it.isDynamic && !it.gravitating) continue;
    const pts = [];
    for (const s of probe.samples) {
      const st = s.states[it.id];
      if (st) pts.push(st.p);
    }
    if (pts.length) {
      const ent = getEntity(doc, it.id);
      const isFixedAxisRotor = ent && ent.type === 'cylinder' && doc.entities.some((x) => (x.type === 'torsionSpring' || x.type === 'flywheelBrake') && x.attach?.[1] === it.id);
      if (isFixedAxisRotor) {
        const R = Number(ent.params?.radius) || 0.34;
        const p0 = pts[0];
        pts.push([p0[0] + R, p0[1], p0[2]], [p0[0] - R, p0[1], p0[2]], [p0[0], p0[1], p0[2] + R], [p0[0], p0[1], p0[2] - R]);
      }
      if(ent?.params?.buoyantCube){
        const h=[ent.params.sx/2,ent.params.sy/2,ent.params.sz/2],v=new THREE.Vector3(),q=new THREE.Quaternion();
        for(const {states} of probe.samples){
          const f=states[it.id];
          if(!f?.q)continue;
          q.fromArray(f.q);
          for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])
            pts.push(v.set(x*h[0],y*h[1],z*h[2]).applyQuaternion(q).add(new THREE.Vector3(...f.p)).toArray());
        }
      }
      tracks.push({ id: it.id, name: it.name, pts });
    }
  }
  return tracks;
}

// Use the rendered block vertices at real solver poses: a stationary
// centre is not the visible size of the subject.
function slopeBoxMeshOutline(probe) {
  const box = simpleSlopeBox(doc.entities)?.box;
  const mesh = box && runtime.binds.get(box.id)?.mesh;
  const attr = mesh?.geometry?.getAttribute('position');
  if (!mesh?.visible || !mesh.parent || !attr?.count) return null;
  const worldBox = new THREE.Box3(), p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion();
  const frames = [];
  for (const stamp of probe.samples) {
    const pose = stamp.states[box.id];
    if (pose?.q?.length !== 4 || !pose.q.every(Number.isFinite) || !pose.p.every(Number.isFinite)) continue;
    const frame = new Float32Array(attr.count * 3);
    p.fromArray(pose.p);q.fromArray(pose.q);
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i).multiply(mesh.scale).applyQuaternion(q).add(p);
      v.toArray(frame, i * 3);
      worldBox.expandByPoint(v);
    }
    frames.push(frame);
  }
  return frames.length ? { id: box.id, frames, worldBox } : null;
}
function projectAuditTracks(tracks, slopeOutline) {
  if (!slopeOutline) return tracks.map(tr => ({ ...tr, pts: tr.pts.map(ndcOf) }));
  viewport.camera.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  return tracks.map(tr => {
    if (tr.id !== slopeOutline.id) return { ...tr, pts: tr.pts.map(ndcOf) };
    const pts = [];
    for (const frame of slopeOutline.frames) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < frame.length; i += 3) {
        v.fromArray(frame, i).project(viewport.camera);
        if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) {
          pts.push([0, 0, Infinity]); // camera plane, not visible
          continue;
        }
        min[0] = Math.min(min[0], v.x);max[0] = Math.max(max[0], v.x);
        min[1] = Math.min(min[1], v.y);max[1] = Math.max(max[1], v.y);
        min[2] = Math.min(min[2], v.z);max[2] = Math.max(max[2], v.z);
      }
      if (Number.isFinite(min[0])) pts.push(min, max);
    }
    return { ...tr, pts };
  });
}

// 粗对账拓扑：滑轮对（atwoodLike）→ 双侧质量闭式 a=(m1−m2)g/(m1+m2)；
// 单动态球无约束件零初速（freefallLike）→ g 兜底
function coarseDocInfo() {
  const g = doc.gravity ?? -9.81;
  const pair = (runtime._pulleyPairs || [])[0];
  if (pair && pair.balls && pair.balls.length === 2) {
    const [a, b] = pair.balls;
    return {
      g, topology: 'atwoodLike', masses: { [a.id]: a.m, [b.id]: b.m }, pairIds: [a.id, b.id],
      massivePulley: pair.massive ? {
        radius: pair.R,
        inertia: pair.inertia,
        effectiveMass: pair.inertia / Math.max(1e-12, pair.R * pair.R),
        couplingActive: pair.couplingActive,
      } : null,
    };
  }
  const dyn = doc.entities.filter((e) => e.physics.body === 'dynamic');
  const spheres = dyn.filter((e) => e.type === 'sphere');
  const drag=agentVerifyCtx?.plan?.linearDrag, ball=spheres[0];
  if(drag&&spheres.length===1&&doc.entities.length===1){
    const body=runtime.binds.get(ball.id)?.body;
    return {g,topology:'linearDrag',pairIds:[ball.id],
      drag:{b:drag.bKgPerSec,m:body?.mass(),v0:-drag.v[1],damping:ball.physics.linDamping}};
  }
  const constraintTypes = ['rope', 'spring', 'ramp', 'pulley', 'conveyor', 'curvedRamp', 'bowl', 'tank'];
  if (doc.entities.some(e => e.type === 'field' || e.physics?.charge)) return null;
  if (spheres.length === 1 && dyn.length === 1
    && !doc.entities.some((e) => constraintTypes.includes(e.type))
    && !doc.entities.some((e) => e.joints && e.joints.length)
    && !doc.entities.some((e) => e.physics.gravitating)
    && spheres[0].physics.linvel.every((v) => Math.abs(v) < 1e-9)) {
    const sphere=spheres[0],ground=doc.entities.find(e=>e.type==='ground');
    const firstGround=ground&&runtime.collisions.find(e=>(e.a===sphere.id&&e.b===ground.id)||(e.a===ground.id&&e.b===sphere.id));
    return { g, topology: 'freefallLike', masses: {}, pairIds: [sphere.id], firstContactT:firstGround?.t };
  }
  return null;
}

function verifyDropPairMotion(probe) {
  const balls=dropPairBalls(), item='同一时刻的双球速度', cat='运动·下落对照';
  const row=probe.samples.find(x=>x.t>=1-1e-8);
  if(!row||balls.length!==2||balls.some(e=>!row.states[e.id]))return {sev:'error',cat,item,msg:'缺少两球同一模拟步的速度'};
  const actual=balls.map(e=>-row.states[e.id].v[1]);
  const g=Math.abs(doc.gravity),expected=balls.map(e=>{
    const k=e.params.dragPairB/e.physics.mass;
    return k ? g*(-Math.expm1(-k*row.t))/k : g*row.t;
  });
  const ok=actual.every((v,i)=>Math.abs(v-expected[i])<.04);
  return {sev:ok?'ok':'error',cat,item,msg:row.t.toFixed(3)+' s，左/右实测 '+actual.map(v=>v.toFixed(3)).join(' / ')+' m/s；理论 '+expected.map(v=>v.toFixed(3)).join(' / ')+' m/s'};
}
function verifyCradleMotion(probe,cradle) {
  const frames=[probe.rp?.t0,...(probe.rp?.frames||[])];
  const spans=frames.flatMap(x=>x?.springs||[]).filter(x=>Number.isFinite(x.span)&&Number.isFinite(x.restLength));
  const item=cradle.ball+' ↔ '+cradle.anchor, cat='运动·弹簧';
  if(spans.length<3)return {sev:'warn',cat,item,msg:'真实形变样本不足，未判断弹簧响应。'};
  const peak=Math.max(...spans.map(x=>Math.abs(x.span-x.restLength)));
  const travel=Math.max(...spans.map(x=>x.span))-Math.min(...spans.map(x=>x.span));
  if(travel<.005)return {sev:'warn',cat,item,msg:'未观察到明显的弹簧跨度变化；请核对端球是否被释放。'};
  return {sev:'ok',cat,item,msg:'真实弹簧跨度变化 '+(100*travel).toFixed(2)+' cm，采样最大形变 '+(100*peak).toFixed(2)+' cm；不是单振子周期对照。'};
}
function verifyBuoyantCubes(probe){
  const cat='物理·浮力',item='双水槽方块浮沉',rows=buoyantCubeRows().sort((a,b)=>a.m/a.volume-b.m/b.volume);
  const fail=msg=>({sev:'error',cat,item,msg});
  if(rows.length!==2||runtime.collisions.some(c=>c.pairKind==='dyn'))return fail('两块或两槽没有独立绑定，或出现两块接触；不能判定独立浮沉。');
  const [light,heavy]=rows,g=Math.abs(doc.gravity);
  const inRange=(row,s)=>s?.fluid?.sources.length===1&&s.fluid.sources[0]===row.t.id&&
    Math.hypot(s.q[0],s.q[1],s.q[2])<.001&&[0,2].every(i=>Math.abs(s.p[i]-row.t.transform.pos[i])<.005);
  const samples=row=>probe.samples.map(s=>s.states[row.e.id]).filter(s=>inRange(row,s));
  const l=samples(light),h=samples(heavy),steady=l.slice(-3);
  const predicted=light.m/(light.rho*light.volume);
  if(steady.length<3||steady.some(s=>Math.abs(s.v[1])>.018||Math.abs(s.fluid.volume/light.volume-predicted)>.008||
    Math.abs(s.fluid.buoyancy-light.m*g)>.018*light.m*g))return fail('未测得轻块稳定漂浮且排水量与浮力符合题给密度，不能以预测值代替试跑。');
  const falling=h.filter(s=>s.p[1]-heavy.half-heavy.bounds.min[1]>.08&&s.p[1]+heavy.half<heavy.bounds.max[1]-.005&&
    s.v[1]<-.07&&Math.abs(s.fluid.volume/heavy.volume-1)<.002&&s.fluid.buoyancy<heavy.m*g);
  if(falling.length<3||falling[0].p[1]-falling.at(-1).p[1]<.12)
    return fail('未测得重块在完全浸水、尚未触底时持续下降，不能用触底后的静止冒充下沉。');
  return {sev:'ok',cat,item,msg:'轻块稳定浸没 '+(100*steady.at(-1).fluid.volume/light.volume).toFixed(2)+'%，原密度比 '+(100*predicted).toFixed(2)+
    '%；重块完全浸水且未触底期间实测下降 '+(falling[0].p[1]-falling.at(-1).p[1]).toFixed(3)+' m。'};
}
function verifyTheory({ series, flags, projectileLanding }) {
  if(agentVerifyCtx.plan.orbitCompare){
    const q=classOrbitRead(), cat='理论对照',item='固定中心两试验轨道';
    if(!q)return {sev:'error',cat,item,msg:'未绑定同一固定中心的两条独立数值轨道，拒绝展示预画轨迹。'};
    const {pass}=classOrbitCheck(q),[a,b]=q.rows, f=x=>x==null?'未测':x.toFixed(4);
    return {sev:pass?'ok':'error',cat,item,msg:'实际积分：圆轨半径 '+f(a.lo)+'–'+f(a.hi)+' m；亚圆速近心距实测 '+
      f(b.lo)+' / 解析 '+f(b.predictedPeri)+' m。'+(pass?'两粒子均真实绕行一圈。':'轨道、采样或守恒判据未过。')};
  }
  if(agentVerifyCtx.plan.leverBalance){
    const q=classLeverStation(), cat='理论对照',item='自由铰杠杆力矩';
    if(!q)return {sev:'error',cat,item,msg:'缺少实际中心自由铰链或两侧刚接，不能用静态图代替'};
    const c=measureClassLever(q);
    return {sev:c.pass?'ok':'error',cat,item,msg:c.pass?
      (q.model.balanced?'真实自由铰杆实测最大角偏移 '+c.measured.maxAbsAngle.toExponential(2)+' rad；两侧重力矩相消。':
       'αz 理论 '+q.model.alpha0.toFixed(3)+'／实测 '+c.measured.alphaMeas.toFixed(3)+' rad/s²，实际转向一致。'):
      '实测角度/角速度不满足自由铰杆的平衡或定轴转动判据。'};
  }
  if(agentVerifyCtx.plan.cartRecoil){
    const q=cartRecoilLive(),cat='理论对照',item='压簧弹开两车';
    if(!q||q.st.releasedAt==null||q.st.lastForce!==0||runtime.collisions.some(c=>c.pairKind==='dyn'))
      return {sev:'error',cat,item,msg:'未测到明确的压簧接触与脱离，或出现额外车间碰撞。'};
    const [l,r]=q.rows, ratio=Math.abs(l.v.x/r.v.x), E0=.5*q.spring.params.stiffness*agentVerifyCtx.plan.cartRecoil.compression**2;
    const pass=l.v.x<0&&r.v.x>0&&Math.abs(q.px)<.015&&
      Math.abs(ratio/(r.m/l.m)-1)<.02&&Math.abs(q.KE/E0-1)<.03;
    return {sev:pass?'ok':'error',cat,item,msg:'原刚体实测：速率比 '+ratio.toFixed(3)+'，总水平动量 '+q.px.toFixed(5)+
      ' kg·m/s，脱离后动能 '+q.KE.toFixed(4)+' J / 初始压簧 '+E0.toFixed(4)+' J。'};
  }
  if(agentVerifyCtx.plan.elevatorScale){
    const rows=elevatorScaleRows(), cat='理论对照',item='三组独立电梯秤';
    const readings=rows.map(q=>q.sample?.force);
    const own=new Set(rows.map(q=>[q.scale.entity.id,q.load.entity.id].sort().join('|')));
    const crossed=runtime.collisions.some(c=>!own.has([c.a,c.b].sort().join('|')));
    const pass=rows.length===3&&!crossed&&rows.every(q=>{
      const ay=q.scale.elevatorDrive.ay, expected=q.load.body.mass()*(-doc.gravity+ay);
      return q.sample?.active&&q.sample.contact&&Number.isFinite(q.sample.force)&&Number.isFinite(q.sample.ay)&&
        Math.abs(q.sample.ay-ay)<.03&&Math.abs(q.sample.force-expected)<Math.max(.015,expected*.005);
    });
    return {sev:pass?'ok':'error',cat,item,msg:pass?'真实接触冲量均值：'+readings.map(x=>x.toFixed(2)).join(' / ')+' N；与同向加速度下的支持力一致。':
      '未同时测到三组独立的有效支持力，或秤面加速度/量级与题设不符。'};
  }
  if(agentVerifyCtx.plan.complementaryThrow){
    const scene=throwPairScene(), cat='理论对照', item='同高两球首次落地';
    const rows=scene?throwPairRows(scene):[];
    if(rows.length!==2||rows.some(q=>!q.hit)||runtime.collisions.some(c=>c.pairKind==='dyn'))
      return {sev:'error',cat,item,msg:'未观测到两颗独立小球分别首次触及同一水平地面，不能判同程'};
    const expected=rows.map(q=>Math.abs(2*q.e.physics.linvel[0]*q.e.physics.linvel[1]/scene.g));
    const measured=rows.map(q=>q.range);
    const ok=measured.every((x,i)=>Math.abs(x-expected[i])<.09)&&Math.abs(measured[0]-measured[1])<.09;
    return {sev:ok?'ok':'error',cat,item,msg:'真实首次触地 '+measured.map(x=>x.toFixed(3)).join(' / ')+' m；等高理论 '+expected[0].toFixed(3)+' m'};
  }
  // O-004：解释器没跑/不支持/pass=null 都不是“通过”。否则支持矩阵外的题型会白拿绿勾。
  if (!series || series.length < 5) {
    return { sev: agentVerifyCtx.plan.rollingPair?'error':'warn', cat: '理论对照', item: agentVerifyCtx.plan.questionType,
      msg: '理论对照未运行（运动样本不足）——不得按通过计数' };
  }
  if(agentVerifyCtx.plan.rollingPair&&runtime.collisions.some(x=>x.pairKind==='dyn'))
    return {sev:'error',cat:'理论对照',item:'双车道独立性',msg:'两刚体发生了碰撞，不能把受对方影响的加速度作为滚动惯量对照。'};
  const r = explainRun(agentVerifyCtx.plan, doc, series, runtime.collisionReports,
    flags.isAstro ? astroWithDrift() : null,
    flags.isRotation ? rotationWithDrift() : null,
    flags.isAtwood ? atwoodInfo() : null, runtime.trails, runtime.sensorReadings, runtime.rotTrails, runtime.trailTimes, runtime.particleCollisions, runtime.doubleRodEMTrails, projectileLanding);   // MOD-502：双摆对照走全体轨迹通道；O-007：探测屏/多轨迹同步时间戳与粒子碰撞账
  if (r && (agentPlan?.motion === 'projectileToSlope' || agentPlan?.sliding)) { agentExplain = r; renderExplanation(); }
  if (!r) {
    return { sev: 'warn', cat: '理论对照', item: agentVerifyCtx.plan.questionType,
      msg: '理论对照未运行（解释器未返回结果）——不得按通过计数' };
  }
  if (!r.supported) {
    const required = agentVerifyCtx.plan?.motion === 'projectileToSlope' || agentVerifyCtx.plan?.motion === 'slidingPair' || !!agentVerifyCtx.plan.physicalPendulumPair || !!agentVerifyCtx.plan.rollingPair || !!agentVerifyCtx.plan.amplitudePendulum;
    return { sev: required ? 'error' : 'warn', cat: '理论对照', item: '题型', unsupported: true, msg: `${r.reason || '该题型暂无确定性解释器'}——理论对照不支持，不能计通过（仅已做运动健全性检查）` };
  }
  if (r.pass === false) {
    // 「测不出偏差」（errPct=null，如球被挡没走完测量段）≠「与理论不符」——前者提醒后者定罪
    if (r.errPct == null && !agentVerifyCtx.plan.rollingPair) {
      return { sev: 'warn', cat: '理论对照', item: agentVerifyCtx.plan.questionType,
        msg: '无法完成理论对照（预期运动段未走完或测量量缺失），若演示符合题意可忽略' };
    }
    return { sev: 'error', cat: '理论对照', item: agentVerifyCtx.plan.questionType,
      msg: `与题目理论不符（偏差 ${r.errPct?.toFixed(1)??'无法完整测量'}%）——建场可能与题意有出入` };
  }
  if (r.pass == null && r.illustrative) return { sev: 'warn', cat: '理论对照', item: '示意参数', msg: r.summary };
  if (r.pass === true) {
    return { sev: 'ok', cat: '理论对照', item: agentVerifyCtx.plan.questionType,
      msg: `实测与理论吻合（偏差 ${r.errPct != null ? r.errPct.toFixed(2) + '%' : '—'}）` };
  }
  return { sev: 'warn', cat: '理论对照', item: agentVerifyCtx.plan.questionType,
    msg: `理论对照未给出通过判定（pass=null）：${(r.summary || '解释器已运行但无布尔结论').slice(0, 70)}——不得计通过` };
}

// 题给 vs 实建逐项对账表（O-004）：engine 给纯数据 rows，DOM 只在这里组装。
// 错误/警告行直接展开；全绿行真实逐行存在于折叠 details 内，绝不用「其余 N 项正常」冒充。
function renderGivenFidelityTable(parent, rows) {
  if (!rows.length) return;
  const counts = { ok: 0, warn: 0, error: 0 };
  for (const r of rows) counts[r.ok ? 'ok' : (r.severity === 'warn' ? 'warn' : 'error')]++;
  const wrap = document.createElement('details');
  wrap.className = 'fidelity-details';
  wrap.id = 'fidelityDetails';
  wrap.open = true;
  const sum = document.createElement('summary');
  sum.id = 'fidelitySummary';
  sum.textContent = `题给 vs 实建对账表 · ${rows.length} 项（${counts.error} 错 / ${counts.warn} 警 / ${counts.ok} 通过）`;
  wrap.appendChild(sum);
  const table = document.createElement('div');
  table.className = 'ftable';
  table.id = 'fidelityTable';
  const head = document.createElement('div');
  head.className = 'ft-grid ft-head';
  for (const h of ['实体', '参数', '题给', '实建', '状态', '说明']) {
    const c = document.createElement('span'); c.textContent = h; head.appendChild(c);
  }
  table.appendChild(head);
  const fmtExpected = (r) => {
    const base = formatGivenFidelityValue(r.expected, r.kind, r.unit);
    if (r.key === 'upSlopeSpeed' && Number.isFinite(r.givenValue)) return `${r.givenValue} m/s 沿坡 → ${base}`;
    return base;
  };
  const whyText = (r) => {
    if (r.ok) return `一致（容差 ±${r.tol}${r.unit || ''}）`;
    const bits = [];
    if (r.reason === 'missing-actual') bits.push('实建缺少对应物理量，不能按已落实计数');
    else if (r.reason === 'unsupported') bits.push('该键对此实体/布局无物理语义，未纳入实建');
    else if (r.reason === 'entity-missing') bits.push('题给实体在实建场景中缺失');
    else if (r.reason === 'layout-merged') bits.push('专用布局把独立斜面并入轨道，坡长/倾角/落差不能逐项独立满足');
    else if (r.reason === 'constraint-rewrite') bits.push('专用布局/约束求解器改写了题给位置');
    else if (r.reason === 'surface-clamped') bits.push('题给 y 会让物体半埋，实建按物理必要性钳到贴面');
    else if (r.reason === 'mismatch') bits.push('实建参数与题给不一致：可能由布局/模板/默认值改写，也可能是建场后被手动修改');
    else bits.push('专用布局/模板或默认值改写了题给');
    if (r.note && r.note !== '实建值与题给不一致' && !bits.some((x) => r.note.includes(x) || x.includes(r.note))) bits.push(r.note);
    bits.push('处理路径：点右侧「回①修改」回到建场段调整解析参数后重建；或 Ctrl+Z 撤销本次建场/自动修复');
    return bits.join('；');
  };
  const makeRow = (r) => {
    const el = document.createElement('div');
    const st = r.ok ? 'ok' : (r.severity === 'warn' ? 'warn' : 'error');
    el.className = `ft-grid ft-row st-${st}`;
    el.dataset.entity = r.entity || '';
    el.dataset.key = r.key || '';
    el.dataset.status = st;
    el.dataset.reason = r.reason || '';
    const expected = fmtExpected(r);
    const actual = formatGivenFidelityValue(r.actual, r.kind, r.unit);
    const note = whyText(r);
    const cells = [
      ['ent', r.entity || '—'],
      ['key', r.label || r.key || '—'],
      ['exp', expected],
      ['act', actual],
      ['state', st === 'ok' ? '✓' : st === 'warn' ? '⚠' : '✗'],
      ['note', note],
    ];
    for (const [cls, txt] of cells) {
      const c = document.createElement('span');
      c.className = 'ft-' + cls;
      c.textContent = txt;
      c.title = cls === 'exp' ? `题给原值：${txt}` : cls === 'act' ? `实建采用值：${txt}` : (cls === 'note' ? txt : `${r.entity || ''} · ${r.label || r.key || ''}`);
      el.appendChild(c);
      if (cls === 'key') {
        const src = document.createElement('em');
        src.className = 'ft-src' + (r.inferred ? ' inferred' : '');
        src.textContent = r.inferred ? '推' : '题';
        src.title = r.inferred ? '推断值：模型/客户端假设，建议核对' : '题给值：题目原文明示或用户评审确认';
        c.appendChild(src);
      }
    }
    if (!r.ok) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'ft-back';
      back.dataset.action = 'back-build';
      back.textContent = '回①修改';
      back.title = '回到①审题建场段，展开实体参数修改后重新创建；如需撤销本次建场/自动修复可用 Ctrl+Z';
      back.onclick = (ev) => {
        ev.stopPropagation();
        setCopilotSeg('build');
        const de = $('parseEditDetails');
        if (de) de.open = true;
        const ps = $('parseResultGrp');
        if (ps) ps.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        toast('已回到①审题建场段：修改参数后重新创建；Ctrl+Z 可撤销本次建场/自动修复');
      };
      const noteCell = el.querySelector('.ft-note');
      noteCell.appendChild(back);
    }
    return el;
  };
  const badRows = rows.filter((r) => !r.ok);
  const okRows = rows.filter((r) => r.ok);
  for (const r of badRows) table.appendChild(makeRow(r));
  if (okRows.length) {
    const fold = document.createElement('details');
    fold.className = 'ft-okfold';
    fold.id = 'fidelityOkFold';
    const os = document.createElement('summary');
    os.textContent = `通过项 ${okRows.length} 行（点击展开逐项，不用计数冒充明细）`;
    fold.appendChild(os);
    for (const r of okRows) fold.appendChild(makeRow(r));
    table.appendChild(fold);
  }
  wrap.appendChild(table);
  parent.appendChild(wrap);
}

function renderAgentVerify() {
  const grp = $('verifyGrp'), body = $('verifyBody'), badge = $('verifyBadge');
  if (!grp || !agentVerifyState) return;
  const { findings, summary } = agentVerifyState;
  grp.style.display = 'block';
  // UI-547：三计数分色可扫读（绿=过/琥珀=警/红=错），不再一串同色
  badge.innerHTML = '';
  const cOk = document.createElement('span'); cOk.className = 'c-ok'; cOk.textContent = `${summary.ok}✓`;
  const cWa = document.createElement('span'); cWa.className = 'c-warn'; cWa.textContent = ` ${summary.warn}⚠`;
  const cEr = document.createElement('span'); cEr.className = 'c-err'; cEr.textContent = ` ${summary.error}✗`;
  badge.appendChild(cOk); badge.appendChild(cWa); badge.appendChild(cEr);
  badge.className = 'badge ' + (summary.error ? 'given' : summary.warn ? 'given' : '');
  body.innerHTML = '';
  renderGivenFidelityTable(body, agentVerifyState.fidelityRows || []);
  const notable = findings.filter((f) => f.sev !== 'ok');
  const oks = findings.filter((f) => f.sev === 'ok');
  const row = (f) => {
    const el = document.createElement('div');
    el.className = 'vrow v-' + f.sev;
    const mark = f.sev === 'error' ? '✗' : f.sev === 'warn' ? '⚠' : '✓';
    el.innerHTML = `<span class="mk"></span><span class="cat"></span><span class="tx"></span>`;
    el.querySelector('.mk').textContent = mark;
    el.querySelector('.cat').textContent = `[${f.cat}] `;   // UI-548：分类拆弱化色，正文可扫读
    el.querySelector('.tx').textContent = f.msg;
    return el;
  };
  for (const f of notable) body.appendChild(row(f));
  if (oks.length) {
    // 非保真类的 ok findings 也不再用「其余 N 项」冒充：计数只作折叠标题，
    // 每一条正常结论都真实逐行存在于 DOM，教师展开即可核对。
    const fold = document.createElement('details');
    fold.className = 'verify-fold verify-okfold';
    const sum = document.createElement('summary');
    sum.textContent = `其他自查通过项 ${oks.length} 行（点击展开逐项）`;
    fold.appendChild(sum);
    for (const f of oks) fold.appendChild(row(f));
    body.appendChild(fold);
  }
  if (!findings.length) {
    const el = document.createElement('div');
    el.className = 'hint';
    el.textContent = '本次建场没有可核对的 Agent 实体（全部被拒绝或复用未变）。';
    body.appendChild(el);
  }
  syncSolverEmpty();
}

// ============ R7-B3 可注入故障：p49 首跑咬出的真问题类做成可复现故障 ============
// 每个故障对应一类真实用户实锤（编号沿用 R6-038 的 9 类清单），用于验证应用内
// 「自检→规则化修复→复检」闭环。只动相机/取景/网格可见性，不碰物理演化。
function injectFault(name) {
  const vp = viewport;
  const t = vp.controls.target.clone();
  const dir = vp.camera.position.clone().sub(t);
  const setDist = (d) => { vp.camera.position.copy(t).add(dir.clone().setLength(d)); vp.controls.update(); vp.render(); };
  switch (name) {
    case 'ndc-out':       // ②类：取景框住了局部——动态体运动出画（相机级）
      vp.settleFocus();
      setDist(Math.max(0.8, dir.length() * 0.22));
      return '取景过近（动态体将出画）';
    case 'sesame':        // ⑨类：相机拉到 260m——主体小成芝麻/雾外全黑
      vp.settleFocus();
      setDist(260);
      return '取景过远（画面将退化）';
    case 'travel-out':    // ③/⑥类：只按初始包围盒取景——行程终点/落点出画（R6-037③ R6-038⑥ 原案）
      vp.focusScene();    // 撤掉 atwoodEnvelopeBox 的运动包络
      vp.settleFocus();
      setDist(dir.length() * 0.35);
      return '取景未并入运动包络（行程终点将出画）';
    case 'prop-huge':     // ⑨类变体：40m 静态大道具并进取景——主体被压成芝麻（固定体，不参与运动探针）
      window.MECH.addComponent('box', { name: '故障注入·巨墙', params: { sx: 40, sy: 40, sz: 0.5 }, physics: { body: 'fixed' }, transform: { pos: [24, 20, 0] } });
      vp.focusScene();
      vp.settleFocus();
      return '加入 40m 静态道具并重取景（主体将过小）';
    case 'mesh-missing': {   // B 探针类：动态体网格不可见（画面里消失）
      const e = doc.entities.find((x) => x.physics.body === 'dynamic') || doc.entities[0];
      const b = e ? vp._bindLookup(e.id) : null;
      if (b && b.mesh) { b.mesh.visible = false; return `「${e.name}」网格已隐藏`; }
      return '注入失败：找不到可隐藏的网格';
    }
    default:
      return '未知故障：' + name;
  }
}

function resetAgentPanel() {
  clearCurveForceCard();
  cancelActiveParse();
  cancelPendingFixtureReview();
  invalidatePhotoEvidence();
  setParseStatus('请先上传或拍照题目图片，或输入文字要求');
  stopCamera();
  agentImageDataUrl = null;
  recorder.setPip(null);   // R6-F5：摘录屏角标
  agentImageCanvas = null;
  agentCrop = null;
  agentStandalone = false;   // R6-F5：通道语义随面板复位
  agentOps.length = 0;
  const opsEl = $('taskOps'); if (opsEl) opsEl.innerHTML = '';
  const ig = $('inputGrp'); if (ig) ig.classList.remove('compact-locked');
  const tf = $('btnToggleInputFold'); if (tf) tf.style.display = 'none';
  setCopilotSeg('build');
  armTeaching(null);   // R6-033：场景切换摘掉教学 tips
  variantBase = null;   // A2d：变式基线随面板复位
  const vg = $('variantGrp'); if (vg) vg.style.display = 'none';
  clearPoePanel();
  cropMode = false;
  agentPlan = null;
  agentPlanApplied = false;
  agentCorrections = [];
  agentChanges = [];
  agentExplain = null;
  agentVerifyCtx = null;
  agentVerifyState = null;
  $('dropZone').style.display = 'block';
  $('camWrap').style.display = 'none';
  $('imgPrevWrap').style.display = 'none';
  $('parseStatusGrp').style.display = 'none';
  $('parseResultGrp').style.display = 'none';
  $('explainGrp').style.display = 'none';
  $('verifyGrp').style.display = 'none';
  if (typeof clearTutorHistory === 'function') clearTutorHistory();
  setAgentStage('idle', '未开始：上传/拍照题目图片，或用下方示例数据');
  if (doc && doc.entities && doc.entities.length === 0) activateSceneTutor(doc, { silent: true });
  syncSolverEmpty();
}

// ============ 运行后解释（确定性物理计算，非模型生成） ============
let agentExplain = null;
let explainBusy = false;

// Rutherford 解释采样窗按当前源/束流能量账动态给出：必须等到出射远场样本进入
// 测量器最后的 12% 统计窗；负向/结构不完整场景只需短窗证明不支持，避免无限成本。
function rutherfordExplainNeedT(doc) {
  const assessed = assessRutherfordLayout(doc, { enabledOnly: false });
  if (!assessed.layout) return 2.2;
  const th = rutherfordTheory(assessed.layout);
  if (!th || th.repulsive !== true || !(th.closestDistance > 0)) return 2.2;
  const lSpec = Math.abs(th.angularMomentum || 0) / Math.max(th.m, 1e-30);
  const r0 = th.initialRadius;
  const a = Math.abs(assessed.layout.derived?.a || 0);
  const tIn = rutherfordRadialInboundTime(r0, th.closestDistance, th.totalSpecificEnergy, lSpec, th.alpha);
  const farR = Math.max(0.78 * r0, 8 * a, th.closestDistance * 2.6);
  const tOutLeg = farR > th.closestDistance
    ? rutherfordRadialInboundTime(farR, th.closestDistance, th.totalSpecificEnergy, lSpec, th.alpha)
    : 0;
  const tCross = (Number.isFinite(tIn) ? tIn : 0) + Math.max(0, tOutLeg || 0);
  if (!(tCross > 0)) return 2.2;
  // measureRutherfordScattering 用最后 12% 作为出射统计窗；终点至少让 crossing 落在该窗起点，
  // 再加少量记录/插值余量。上限只防异常变式无限跑，不替代表头正负判据。
  const measureNeed = tCross / 0.88 + 0.18;
  // 正向导演最后一张“守恒账审计”卡本身也是测量链的一部分；采样不能只到统计窗数学下限，
  // 否则 production explain 会在核心卡未播完时停止，end gate 虽 ready 却永远 core-beats-pending。
  const directorAudit = rutherfordEventTimes(assessed.layout, th)?.audit;
  // at 卡调度还有 oblique 反踩踏墙钟间距；只排到 audit 时刻会停卡在前一卡的 0.9s 镜头间隙内。
  const teachingNeed = Number.isFinite(directorAudit) ? directorAudit + 0.68 : 0;
  return Math.min(12, Math.max(2.6, +(Math.max(measureNeed, teachingNeed)).toFixed(2)));
}

async function runAndExplain() {
  if (explainBusy) return;
  if(fixedEndSpringMode(doc)){
    toast('固定端只推不是往复振子；请用「运行」、能量曲线和真实光门读数，不使用普通弹簧讲解。');return;
  }
  const isCapacitorDeflection = capacitorSceneMarked(doc) || doc.entities.some((e) => isParallelPlateCapacitorField(e));
  const isRutherfordScattering = doc.entities.some((e) => e.type === 'field' && e.params?.profile?.kind === POINT_CHARGE_KIND);
  const isParticleCollision = !isCapacitorDeflection && !isRutherfordScattering && /particleCollision|粒子碰撞/i.test(`${doc.name || ""}${(doc.tags || []).join(" ")}`);
  const isCyclotron = isCyclotronSceneDoc(doc);
  const isMagneticMirror = !isCyclotron && isMagneticMirrorSceneDoc(doc);
  const isHelical = !isCyclotron && !isMagneticMirror && isHelicalSceneDoc(doc);
  const isExbDrift = !isCyclotron && !isMagneticMirror && !isHelical && isExbDriftSceneDoc(doc);
  const isMassSpectrometer = !isCyclotron && !isMagneticMirror && !isHelical && !isExbDrift && isMassSpectrometerSceneDoc(doc);
  const isVelocitySelector = !isCyclotron && !isMagneticMirror && !isHelical && !isExbDrift && !isMassSpectrometer && doc.entities.some((e) => e.type === 'field' && e.params?.field === 'electric')
    && doc.entities.some((e) => e.type === 'field' && e.params?.field === 'magnetic')
    && doc.entities.some((e) => e.physics?.body === 'dynamic' && Number.isFinite(e.physics?.charge?.q) && Math.abs(e.physics.charge.q) > 0);
  const isEmScene = isCapacitorDeflection || isRutherfordScattering || isParticleCollision || isCyclotron || isMagneticMirror || isHelical || isExbDrift || isVelocitySelector || isMassSpectrometer;
  const isCompoundPendulum = /复摆实验台|支点位置/.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('支点位置'));
  const isLeverTorque = /杠杆力矩实验台|杠杆平衡/.test(doc.name || '') || (Array.isArray(doc.tags) && doc.tags.includes('杠杆平衡'))
    || findLeverTorqueAssemblies(doc).assemblies.length >= 2;
  const isMassivePulleyScene = doc.entities.some((e) => e.type === 'pulley' && e.params?.massivePulley === true);
  const isGyroscopeScene = doc.entities.some((e) => e.type === 'gyroscope');
  const isRollingRaceScene = doc.entities.filter((e) => e.physics?.body === 'dynamic' && e.params?.rollingRace === true).length >= 2;
  const isTurntableDropScene = doc.entities.some((e) => e.params?.turntableDrop === 'table');
  const isTorsionPendulumScene = doc.entities.some((e) => e.type === 'torsionSpring');
  const isFlywheelBrakeScene = doc.entities.some((e) => e.type === 'flywheelBrake');
  const isDoubleRodEMScene = doc.entities.some((e) => e.type === 'doubleRodEM');
  if (!agentPlan && !isEmScene && !isCompoundPendulum && !isLeverTorque && !isMassivePulleyScene && !isGyroscopeScene && !isRollingRaceScene && !isTurntableDropScene && !isTorsionPendulumScene && !isFlywheelBrakeScene && !isDoubleRodEMScene) { toast('请先完成解析并创建场景实体'); return; }
  // 内置电磁/复摆/杠杆/带质量滑轮实验台预设没有 agentPlan，但解释仍是确定性物理计算：给它一个最小教学计划供题型/观察项归因。
  const explainPlan = agentPlan || (isCapacitorDeflection ? {
    questionType: '平行板电容器 charged particle deflection parallel plate capacitor',
    goal: doc.name || '平行板电容器偏转',
    observations: ['带电粒子在平行板间作抛物线偏转，出场后沿直线飞向荧光屏'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isRutherfordScattering ? {
    questionType: '卢瑟福散射 Rutherford scattering point charge source charge',
    goal: doc.name || '卢瑟福散射',
    observations: ['带电粒子受源电荷全空间库伦场偏转，散射角由远场初末速度方向夹角独立测量'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isParticleCollision ? {
    questionType: '带电粒子碰撞靶板 particle collision rigid surface billiard',
    goal: doc.name || '带电粒子碰撞靶板',
    observations: ['无摩擦法向冲量保持切向速度，法向按恢复系数反弹，碰撞后纯磁场继续弯曲轨迹'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isMagneticMirror ? {
    questionType: '磁镜 磁瓶 magnetic mirror magnetic bottle',
    goal: doc.name || '连续磁瓶磁镜实验',
    observations: ['带电粒子在磁瓶两端发生 v∥ 符号反转，转折点 |B| 对照 sin²θ=B0/Bmirror，μ 近似守恒而速率严格守恒'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isExbDrift ? {
    questionType: 'E×B漂移 交叉电磁场 exb drift crossed fields',
    goal: doc.name || 'E×B 交叉场漂移实验',
    observations: ['三组带电粒子引导中心漂移同向同速，回旋周期/半径/手性随 q/m 与符号分化'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isHelical ? {
    questionType: '螺旋线运动 helical motion magnetic field velocity decomposition',
    goal: doc.name || '带电粒子螺旋线运动',
    observations: ['v⊥ 决定回旋半径，v∥ 决定螺距，速率守恒并由出场屏记录端点'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isMassSpectrometer ? {
    questionType: '质谱仪 mass spectrometer',
    goal: doc.name || '质谱仪同位素质量分辨',
    observations: ['同位素在分析区做不同半径半圆并按质量比击中返回屏'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isVelocitySelector ? {
    questionType: '速度选择器 velocity selector',
    goal: doc.name || '电磁速度选择器',
    observations: ['v=E/B 粒子直线穿屏，快慢对照粒子偏转'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isLeverTorque ? {
    questionType: '杠杆力矩 lever torque balance angular acceleration',
    goal: doc.name || '杠杆平衡与净力矩角加速',
    observations: ['近平衡台 ΣM≈0 保持静止，失衡台净力矩产生 α=τ/I 角加速度'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isFlywheelBrakeScene ? {
    questionType: '飞轮制动 flywheel brake coulomb friction rotational energy dissipation',
    goal: doc.name || '飞轮摩擦制动',
    observations: ['高速飞轮在制动钳摩擦扭矩下 ω(t) 近似线性下降，测停止时间/停角/耗散账并检查停后不反转'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isTorsionPendulumScene ? {
    questionType: '扭摆 扭簧 torsion pendulum rotational simple harmonic',
    goal: doc.name || '扭摆扭簧简谐振荡',
    observations: ['圆盘绕竖直中心轴承作小角扭转振荡，实测周期对照 T=2π√(I/κ)'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isGyroscopeScene ? {
    questionType: '陀螺进动 gyroscope precession fixed pivot angular momentum gravity torque',
    goal: doc.name || '固定支点陀螺进动',
    observations: ['高速自转轴在重力矩作用下水平进动而不是直接倒下'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isTurntableDropScene ? {
    questionType: '转盘落物 turntable drop angular momentum friction transfer',
    goal: doc.name || '转盘落物角动量转移',
    observations: ['零角速度落物落到旋转转盘偏心位置，由 Coulomb 接触摩擦带到近共同旋转并使转盘减速'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isRollingRaceScene ? {
    questionType: '转动惯量滚动竞速 rolling inertia race pure rolling time ratio',
    goal: doc.name || '转动惯量滚动竞速',
    observations: ['同一斜面上不同转动惯量刚体纯滚动竞速，比较到达顺序、时间比与 v=ωR'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : isMassivePulleyScene ? {
    questionType: '带质量滑轮阿特伍德 massive pulley Atwood no slip tension difference',
    goal: doc.name || '带质量滑轮阿特伍德机',
    observations: ['滑轮真实转动且绳不打滑，转动惯量降低加速度并造成两侧张力差'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  } : {
    questionType: '复摆实验台 compound pendulum pivot distance',
    goal: doc.name || '复摆支点位置对周期的影响',
    observations: ['两根相同均匀杆从不同支点同角释放，比较理论/实测周期与周期比'],
    gravity: doc.gravity ?? -9.81,
    entities: [],
  });
  const ball = (isMagneticMirror && doc.entities.find((e) => /磁镜正离子|正离子|负离子/.test(e.name || '') && e.physics.body === 'dynamic'))
    || (isExbDrift && doc.entities.find((e) => /正离子快回旋/.test(e.name || '') && e.physics.body === 'dynamic'))
    || (isHelical && doc.entities.find((e) => /正离子|v∥/.test(e.name || '') && e.physics.body === 'dynamic'))
    || (isMassSpectrometer && doc.entities.find((e) => /轻同位素/.test(e.name || '') && e.physics.body === 'dynamic'))
    || (isVelocitySelector && doc.entities.find((e) => /标准粒子/.test(e.name || '') && e.physics.body === 'dynamic'))
    || doc.entities.find((e) => (e.type === 'sphere' || e.type === 'celestial') && e.physics.body === 'dynamic')
    || doc.entities.find((e) => e.physics.body === 'dynamic');
  if (!ball) { setParseStatus('解释器需要场景中存在动态实体，请先创建实体', true); return; }
  const hasRamp = doc.entities.some((e) => e.type === 'ramp');
  const isAstro = doc.entities.some((e) => e.physics.gravitating);
  const isRotation = doc.kind === 'rotation';
  const isSpring = doc.entities.some((e) => e.type === 'spring');
  const isTorsionPendulum = isTorsionPendulumScene;
  const isAtwood = doc.entities.some((e) => e.type === 'pulley');
  const isHinge = doc.entities.some((e) => e.joints && e.joints.some((j) => j.type === 'revolute'));
  const hasGround = doc.entities.some((e) => e.type === 'ground');
  // 单摆（MOD-501）：绳连接+恰好一个动态球（与 motionProbe 同口径）
  const isPendulum = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro
    && doc.entities.some((e) => e.type === 'rope')
    && doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic').length === 1;
  // MOD-502 双摆对照：2 绳 2 球——窗口 5s（≥2 周期）+ 临时开 trails（逐球周期采样依赖）
  const isPendulumCompare = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro
    && doc.entities.filter((e) => e.type === 'rope').length === 2
    && doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic').length === 2;
  if (isPendulumCompare && !trailsOn) { setTrails(true); _pcTrailsAuto = true; }
  // MOD-504 竖直圆周：单球+绳+大水平初速——窗口 6s（≥3 圈）
  const _rope0 = doc.entities.find((e) => e.type === 'rope');
  const _ball0 = doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
  const _v0h = _ball0.length === 1 && _ball0[0].physics.linvel ? Math.hypot(_ball0[0].physics.linvel[0], _ball0[0].physics.linvel[2]) : 0;
  const isVertCircle = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro && _rope0 && _ball0.length === 1 && _v0h * _v0h >= 4.5 * Math.abs(doc.gravity || 9.81);
  // MOD-505 水平圆周：绳系单球+小水平初速+贴地（有 ground）——窗口 7.5s（≥2 周期）
  const isHorizCircle = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro && _rope0 && _ball0.length === 1
    && _v0h > 0.3 && _v0h * _v0h < 4.5 * Math.abs(doc.gravity || 9.81) && doc.entities.some((e) => e.type === 'ground');
  // MOD-510 弹开双车：双球+弹簧——窗口 2.5s + 临时开 trails（双球差分测速依赖）
  const _spDyn = doc.entities.filter((e) => e.physics && e.physics.body === 'dynamic');
  const isComplexChain = !!(agentPlan && agentPlan.complexChain) || (doc.entities.some((e) => e.type === 'track') && isSpring);
  const isSpringPair = !isComplexChain && isSpring && !hasRamp && !isAtwood && !isHinge && !isAstro
    && _spDyn.length === 2
    && _spDyn.every((e) => e.type === 'sphere' && (!e.physics.linvel || e.physics.linvel.every((v) => Math.abs(v) < 1e-9)));
  const isSpringCoupled = !isComplexChain && isSpring && !hasRamp && !isAtwood && !isHinge && !isAstro
    && _spDyn.length >= 2 && !isSpringPair;
  // O-007：速度选择器解释的束线对照（场区偏移/屏落点）依赖全体轨迹——用户即使手动关了轨迹，
  // 解释运行也必须临时打开，否则「数据不足不支持」是自欺欺人。
  const isPlankFrictionScene = doc.entities.some((e) => e.type === 'box' && e.physics?.frictionPairRole === 'plank');
  if ((isSpringPair || isSpringCoupled || isComplexChain || isEmScene || isCompoundPendulum || isTorsionPendulumScene || isFlywheelBrakeScene || isLeverTorque || isMassivePulleyScene || isGyroscopeScene || isRollingRaceScene || isTurntableDropScene || isPlankFrictionScene) && !trailsOn) { setTrails(true); _pcTrailsAuto = true; }
  // 曲面族（B5）：碗震荡 T≈2s 需 ≥2 周期（6s）；曲面下滑 3.5s 够到坡底+捕获。
  // 须在 isProjectile 前摘走——曲面+单球+地面长得像抛体，会被拿去按滞空算窗口
  const isBowl = !isPendulum && doc.entities.some((e) => e.type === 'bowl');
  const isCurved = !isPendulum && (isBowl || doc.entities.some((e) => e.type === 'curvedRamp'));
  const isProjectile = !hasRamp && !isSpring && !isAtwood && !isHinge && !isAstro && !isPendulum && !isCurved
    && hasGround && doc.entities.filter((e) => e.type === 'sphere' && e.physics.body === 'dynamic').length === 1;
  // O-004 解释航班令牌：录制窗口跨数十次 setInterval 让帧，期间切场景/重置/undo 后
  // 终止条件对着新世界空转（simT 归零重新计），收尾的 agentExplain/快照/定格全写错场景。
  const epoch0 = sceneEpoch;
  const explainAlive = () => sceneEpoch === epoch0;
  if (mode !== 'edit') resetSim(false, { keepEpoch: true });   // 持令牌任务自己的归位准备，不是换代

  setCopilotSeg('direct');   // O-003：点击运行解释后保持在导播段（CTA 与结果状态同处）
  setAgentStage('explaining', '运行并记录数据中…');
  explainBusy = true;
  const btn = $('btnRunExplain');
  btn.disabled = true;
  setBtnText('btnRunExplain', '运行并记录中…');
  // O-007：同 motionProbe——速度选择器不是动量题，守恒基线/碰撞终止口径都是误配。
  const isMomentum = !isEmScene && !isGyroscopeScene && !isComplexChain && !hasRamp && !isAstro && !isRotation && !isSpring && !isAtwood && !isHinge && !isProjectile && !isPendulum && !isCurved;
  let needT = 4;
  if (isCurved) needT = 3.5;
  if (isBowl) needT = 6;
  if (isPendulum) needT = 5;
  if (isPendulumCompare) needT = 5;
  if (isMomentum) needT = 2.0;
  if (doc.entities.some((e) => e.type === 'box' && e.physics?.frictionPairRole === 'block' && Array.isArray(e.physics?.force) && Math.hypot(...e.physics.force) > 1e-9 && !(e.physics.forceDuration > 0 || e.physics.forceUntil > 0))) needT = 1.4;
  if (isRotation) needT = 3.5;
  if (isAstro) needT = 11;
  if (isSpring) needT = 6.5;
  if (isAtwood) needT = atwoodTeachingWindow(doc, isMassivePulleyScene ? 1.15 : 1.6);
  if (isHinge && !isAtwood && !isTurntableDropScene && !isGyroscopeScene && !isFlywheelBrakeScene && !isTorsionPendulumScene) needT = 5.5;
  if (isTorsionPendulumScene) needT = 6.5;
  if (isFlywheelBrakeScene) needT = 4.8;   // 覆盖完整制动停止+停后静止/反向检查窗
  if (isProjectile) needT = 2.5;
  if (isSpringCoupled) needT = 2.6;
  if (isSpringPair) needT = 2.5;
  if (isVertCircle) needT = 6;
  if (isHorizCircle) needT = 7.5;
  if (isComplexChain) needT = 4.4;
  if (isCapacitorDeflection) needT = 2.45;   // canonical 屏命中 1.8125s + 命中后直线测量窗；变式由负证矩阵单独审计
  else if (isRutherfordScattering) needT = rutherfordExplainNeedT(doc);   // 按当前 b/v∞/rmin 积到出射远场测量窗；负向场景有 2.2s 成本上限，不再套 canonical 4.15s
  else if (isCyclotron) needT = cyclotronNeedT(doc);
  else if (isMagneticMirror) needT = magneticMirrorNeedT(doc);
  else if (isHelical) needT = helicalNeedT(doc);
  else if (isExbDrift) needT = exbDriftNeedT(doc);
  else if (isVelocitySelector) needT = velocitySelectorNeedT(doc);
  else if (isMassSpectrometer) needT = massSpectrometerNeedT(doc);
  if (isCompoundPendulum) needT = 5.8;
  if (isLeverTorque) needT = 2.4;
  if (isMassivePulleyScene) needT = atwoodTeachingWindow(doc, 1.15);
  if (isGyroscopeScene) needT = 6.8;
  if (isRollingRaceScene) needT = rollingPairProbeWindow() ?? 2.65;
  if (isTurntableDropScene) needT = 4.5;   // 接触→滑移收敛后取 3.7–4.5s 的 0.8s 准稳窗；继续长跑会积累 Rapier 接触数值漂移，不能用普通转台 3.5s 窗口冒充稳定
  if (isDoubleRodEMScene) needT = 2.4;
  if (isProjectile) {
    // AG-568：抛体窗口按真实滞空动态给（同 motionProbe），月面/低重力不再假阳
    const g = Math.max(0.3, Math.abs(doc.gravity) || 9.81);
    const pb = doc.entities.find((e) => e.type === 'sphere' && e.physics.body === 'dynamic');
    const y0 = pb ? Math.max(0.2, pb.transform.pos[1]) : 1;
    const vy0 = pb && pb.physics.linvel ? pb.physics.linvel[1] : 0;
    const tFly = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * y0)) / g;
    needT = Math.min(14, Math.max(2.5, tFly * 1.35 + 0.4));
  }
  if (explainPlan?.motion === 'projectileToSlope') needT = explainPlan.derived.impactTime + 0.12;
  if(explainPlan?.amplitudePendulum)needT=Math.max(4.1,...pendulumAmplitudeModels(doc).map(r=>1.8*r.finite+.2));
  if (explainPlan?.sliding) { needT = 2.0; if (!trailsOn) setTrails(true); }
  const u0 = ball.physics.linvel[0];
  // 运行前预采守恒基准（初始态），避免首采落在演化中
  if (isRotation) rotationWithDrift();
  if (isAstro) { astroWithDrift(); if (!trailsOn) setTrails(true); }   // 周期/偏心率采样依赖轨迹数据
  if (isMomentum) { const en0 = runtime.energyTotals(); if (!momentumBase || momentumBase.epoch !== runtime.epoch) momentumBase = { epoch: runtime.epoch, KE: en0.ke, E: en0.ke + en0.pe }; }
  runtime.startRecording(ball.id,{horizontalLanding:explainPlan?.motion==='projectile'});
  play();
  const ramp = doc.entities.find((e) => e.type === 'ramp');
  const exitX = ramp ? ramp.transform.pos[0] + ramp.params.length / 2 : Infinity;
  await new Promise((resolve) => {
    // 终止条件：斜面=球越过底边；对撞=出现使球速改变的碰撞报告（跳过出生触地）；天体=跑满时长；通用=超时
    const iv = setInterval(() => {
      if (!explainAlive()) { clearInterval(iv); resolve(); return; }   // O-004：换代立即收哨——否则对着新世界空转到 needT
      if (mode === 'run' && !paused) {
        const tt = $('taskText');   // UI-47：长运行（天体 11s）给进度
        if (tt) tt.textContent = `运行并记录数据中… t=${runtime.simT.toFixed(1)}s / 目标约 ${needT}s`;
      }
      const tel = runtime.telemetry(ball.id);
      const done = explainPlan?.motion === 'projectileToSlope' || !!explainPlan?.sliding || isPlankFrictionScene || isEmScene || isLeverTorque || isMassivePulleyScene || isGyroscopeScene || isRollingRaceScene || isTurntableDropScene || isComplexChain || isAstro || isRotation || isHinge || isProjectile || isSpringCoupled
        ? runtime.simT > needT
        : isMomentum
          ? runtime.collisionReports.some((r) => r.postVels && r.postVels[ball.id]
            && Math.abs(r.postVels[ball.id][0] - u0) > 0.05)
          : (!runtime.world || !tel || tel.pos[0] > exitX);
      if (done || runtime.recording?.projectileLanding?.hit || runtime.simT > needT || !runtime.world) {
        clearInterval(iv);
        resolve();
      }
    }, 40);
  });
  if (isMomentum && explainAlive()) await new Promise((res) => setTimeout(res, 300));   // 缓冲几步让报告速度稳定
  // O-004：过期解释一字不写——不停格（新场景的播放态归用户）、不快照、不渲染、不推进阶段；
  // 但按钮/忙锁必须释放（共享 UI，新场景还要用）。记录器也要摘走，理由同探针。
  if (!explainAlive()) {
    staleStats.explainDrops++;
    runtime.stopRecording();
    btn.disabled = false;
    setBtnText('btnRunExplain', '重新运行解释');
    explainBusy = false;
    return;
  }
  if (mode === 'run' && !paused) pauseToggle();
  const projectileLanding=runtime.recording?.projectileLanding??null;
  const series = runtime.stopRecording();
  snapshotSeries(series, ball.name, explainPlan.questionType);   // DE-1：导出数据源快照（重置不丢）
  agentExplain = explainRun(explainPlan, doc, series, runtime.collisionReports,
    isAstro ? astroWithDrift() : null, isRotation ? rotationWithDrift() : null, isAtwood ? atwoodInfo() : null, runtime.trails, runtime.sensorReadings, runtime.rotTrails, runtime.trailTimes, runtime.particleCollisions, runtime.doubleRodEMTrails, projectileLanding);   // MOD-502；O-007：探测屏精确命中账（屏读数权威源）、轨迹时间戳与粒子碰撞账
  renderExplanation();
  syncPodium({ auto: true });   // O-003：误差对照属新推导事件，讲台按需自动浮出
  setAgentStage(agentExplain && agentExplain.supported ? 'explained' : 'built', agentExplain && agentExplain.supported ? '解释已生成' : '暂无该题型解释器');
  $('btnCopyExplain').disabled = !(agentExplain && agentExplain.supported);
  btn.disabled = false;
  setBtnText('btnRunExplain', '重新运行解释');
  explainBusy = false;
}

// ============ 数据导出（DE-1）：最近一次运行/自查探针的采样 → CSV ============
// 解释/探针跑完 runtime 都会重置，recording 随之清空——快照成 lastSeries 才能导出。
let lastSeries = null;   // { points:[{t,pos,vel,speed,rotz}], entityName, label, at }
function snapshotSeries(points, entityName, label) {
  if (!points || !points.length) return;
  lastSeries = {
    points: points.map((p) => ({ t: p.t, pos: [...p.pos], vel: [...(p.vel || [0, 0, 0])], speed: p.speed, rotz: p.rotz })),
    entityName: entityName || '动态体', label: label || '', at: Date.now(),
  };
  const be = $('btnExportCSV');
  if (be) { be.disabled = false; be.title = ''; }   // UI-551：有数据才亮
  const be2 = $('btnExportCSV2');
  if (be2) { be2.disabled = false; be2.title = '导出本次采样数据 CSV'; }   // O-003：自查 panel 内的导出入口同步点亮
}
function exportSeriesCSV() {
  if (!lastSeries || !lastSeries.points.length) {
    toast('还没有可导出的数据——先「运行并生成解释」或建场自查');
    return;
  }
  // O-004：序列化/Blob/下载任一环节失败如实反馈，不再无条件报「已导出」
  try {
    const rows = [['t_s', 'x_m', 'y_m', 'z_m', 'vx_mps', 'vy_mps', 'vz_mps', 'speed_mps', 'rotz_rad']];
    for (const p of lastSeries.points) {
      rows.push([p.t, p.pos[0], p.pos[1], p.pos[2], p.vel[0], p.vel[1], p.vel[2], p.speed, p.rotz ?? '']);
    }
    const filename = `mechanica-${(doc.name ? doc.name.replace(/[\/:*?"<>|]/g, '') + '-' : '')}${(lastSeries.label || 'data').replace(/[\/:*?"<>|]/g, '')}-`
      + `${new Date(lastSeries.at).toISOString().slice(0, 19).replace(/[T:]/g, '')}.csv`;
    downloadCurveCSV(rows,filename,5);
  } catch (e) {
    toast('CSV 导出失败：' + ((e && e.message) || '浏览器阻止了下载') + '——数据仍在内存，可重试', 'err');
  }
}

// CSV 仍走现有的 Blob 下载通道；双车曲线不偷换「自查/解释」导出数据。
function downloadCurveCSV(rows,filename,digits) {
  const csv = '\uFEFF' + rows.map(r=>r.map(v=>typeof v==='number'?+v.toFixed(digits):v??'').join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=filename;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  toast('已导出 '+(rows.length-1)+' 行采样 → '+filename,'ok');
}
// Export the current paused run only, not replay, a build probe or the
// last explanation snapshot. The existing CSV buttons retain their schemas.
function photogateExportTargets(){
  return (runtime?._photogates??[]).flatMap(g=>{
    const e=g.e, target=e.attach?.length===1&&runtime.binds.get(e.attach[0]);
    return e.visible!==false&&target?.body&&target.entity.physics.body==='dynamic' ? [{g,target}] : [];
  });
}
function canExportCurrentPhotogates(){
  return mode==='run'&&paused&&runtime?.simT>0&&!replaying&&!_probing&&!verifyBusy&&!applyAgentBusy&&
    !explainBusy&&!provisionalSceneInstall();
}
function syncPhotogateExportControls(){
  const btn=$('btnPhotogateCSV');
  if(!btn)return;
  btn.hidden=photogateExportTargets().length===0;
  btn.disabled=btn.hidden||!canExportCurrentPhotogates();
  btn.title=btn.disabled?'运行后暂停，再导出本轮光电门测量':'导出本轮光电门测量，不包含旧课或自查数据';
}
function safePhotogateCsvText(v){
  let s=String(v??'');
  // Names can contain commas, quotes, or spreadsheet formula prefixes.
  if(/^\s*[=+@-]|^[\t\r\n]/u.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
function exportPhotogateCSV(){
  if(!canExportCurrentPhotogates())return;
  const gates=photogateExportTargets();if(!gates.length)return;
  const at=new Date().toISOString(), time=runtime.simT, q=cartRecoilLive();
  const fixedSpring=fixedEndSpringMode(doc), fixed=runtime.binds.get(fixedSpring?.id)?.recoilSpring;
  const epoch=runtime.epoch;
  const nums=(v)=>Array.isArray(v)?safePhotogateCsvText(JSON.stringify(v)):null;
  const dir=x=>x>0?'positive':x<0?'negative':'';
  const rows=[[
    'run_epoch','exported_at_utc','observed_from_s','observed_to_s','scene_id',
    'gate_id','gate_name','target_id','target_name','mode','status','completed_events','latest_direction_local_x',
    'first_center_s','latest_center_s','beam_start_s','beam_end_s','beam_duration_ms','beam_avg_speed_m_s','latest_beam_kind',
    'gate_center_xyz_m','gate_euler_xyz_rad','gate_scale_xyz','local_opening_width_m','local_opening_height_m','local_beam_y_m',
    'target_body_length_x_m','target_mass_kg','target_initial_xyz_m','target_initial_velocity_xyz_m_s',
    'spring_initial_preload_m','spring_stiffness_N_m','spring_rest_length_m','spring_release_s',
  ]];
  for(const {g,target} of gates){
    const e=g.e, item=target.entity, r=runtime.sensorReadings.get(e.id);
    const beam=Number.isFinite(g.beamY), b=beam?r?.beam:null, m=b?.last;
    const full=!!(beam&&b?.state==='ready'&&Number.isFinite(m?.startT)&&Number.isFinite(m?.endT)&&
       m?.durationS>0&&m.endT<=time+1e-8);
    const cross=!beam&&r?.count>0&&Number.isFinite(r.crossedT)&&Number.isFinite(r.lastCrossedT)&&r.lastCrossedT<=time+1e-8;
    const status=full||cross?'recorded':beam?(b?.state==='blocked'?'incomplete':b?.state==='initial'?'initially_blocked':
      b?.state==='unsupported'||!b?'unsupported_pose':'waiting'):'waiting';
    const half=target.collider?.shapeType()===runtime.RAPIER.ShapeType.Cuboid?target.collider.halfExtents():null;
    const length=Number.isFinite(half?.x)?2*half.x:null;
    const ownedSpring=q&&q.rows.some(row=>row.b.entity.id===item.id);
    const ownedFixed=fixed?.fixedEnd?.cart===target;
    const spring=ownedSpring?q.spring:ownedFixed?fixedSpring:null;
    const rest=spring?.params.restLength??null;
    const preload=ownedSpring?Math.max(0,rest+runtime.binds.get(q.spring.id).springPad-
      Math.hypot(...q.rows[0].b.entity.transform.pos.map((x,i)=>x-q.rows[1].b.entity.transform.pos[i]))):
      ownedFixed?fixed.fixedEnd.preload:null;
    rows.push([
      epoch,at,0,time,safePhotogateCsvText(doc.sceneId),safePhotogateCsvText(e.id),safePhotogateCsvText(e.name),
      safePhotogateCsvText(item.id),safePhotogateCsvText(item.name),beam?'beam_blockage':'center_crossing',status,
      beam?(b?.count??0):cross?r.count:0,full?dir(m.direction):cross?dir(r.lastDirection):'',
      cross?r.crossedT:null,cross?r.lastCrossedT:null,full?m.startT:null,full?m.endT:null,full?m.durationS*1000:null,
      full&&m.kind==='through'&&length!=null?length/m.durationS:null,full?m.kind:'',
      nums(e.transform.pos),nums(e.transform.rot),nums(e.transform.scale),g.size[1]*2,g.size[0]*2,beam?g.beamY:null,
      length,target.body.mass(),nums(item.transform.pos),nums(item.physics.linvel),
      preload,spring?.params.stiffness??null,rest,(ownedSpring?q.st:ownedFixed?fixed:null)?.releasedAt??null,
    ]);
  }
  try {downloadCurveCSV(rows,'mechanica-photogates-'+at.replace(/[:.]/g,'-')+'.csv',9);}
  catch(e) {toast('光电门 CSV 导出失败：'+(e.message||'浏览器阻止了下载'),'err');}
}

function exportRecoilCurveCSV() {
  if (!recoilCurveVisible() || recoilCurve.rows.length < 2) return;
  const rows=[['t_s','left_mass_kg','right_mass_kg','left_vx_mps','right_vx_mps','total_px_kg_mps','spring_force_step_average_N','force_step_start_s','release_detected_s']];
  let tagged=false;
  for(const r of recoilCurve.rows) {
    const event=!tagged&&recoilCurve.release!=null&&r.stepStart!=null&&r.stepStart+1e-8>=recoilCurve.release;
    rows.push([r.t,r.leftMass,r.rightMass,r.leftV,r.rightV,r.px,r.force,r.stepStart,event?recoilCurve.release:null]);
    if(event)tagged=true;
  }
  try {downloadCurveCSV(rows,'mechanica-cart-recoil-'+new Date().toISOString().slice(0,19).replace(/[T:]/g,'')+'.csv',9);}
  catch (e) {toast('双车 CSV 导出失败：'+(e.message||'浏览器阻止了下载'),'err');}
}

// ============ 运行解释统一视图模型（O-003） ============
// explainViewModel 是解释正文/误差对照的唯一数据模型：讲台渲染完整 rows，右栏只渲染 keyRows+summary。
// 不许再从右栏 DOM 反向抽取表格；两类 UI 仅共享这里派生的结构化数据。
function exRow(k, v, acc = false) { return { k: String(k), v: String(v), acc: !!acc }; }

function explainRowsFor(r) {
  const formatMeasured = (x, unit = '', digits = 3) => Number.isFinite(x) ? `${x.toFixed(digits)} ${unit}` : '未测得';
  if (!r || !r.supported) return [];
  switch (r.kind) {
    case 'projectile-to-slope':
      return [exRow('沿坡距离 · 理论 → 实测', `${formatMeasured(r.theoretical.slopeDistance,'m',2)} → ${formatMeasured(r.measured.slopeDistance,'m',2)}`,true),
        exRow('最大离坡距离 · 理论 → 实测', `${formatMeasured(r.theoretical.maxNormalDistance,'m',2)} → ${formatMeasured(r.measured.maxNormalDistance,'m',2)}`,true),
        exRow('回落时间 · 理论 → 实测', `${formatMeasured(r.theoretical.impactTime,'s',2)} → ${formatMeasured(r.measured.impactTime,'s',2)}`),
        exRow('判定', r.pass === true ? '已测得回落且偏差小于5%' : r.pass === false ? '验证失败' : '示意参数，未验证答案')];
    case 'plank-friction':
      if (r.mode === 'continuous-block') {
        return [
          exRow('滑动摩擦力 f = μmg', formatMeasured(r.theoretical.f, 'N', 3)),
          exRow('临界相对滑动拉力 F_临', formatMeasured(r.theoretical.Fcrit, 'N', 3)),
          exRow('物块加速度 a₁ · 理论 → 实测', `${formatMeasured(r.theoretical.aBlock, 'm/s²', 3)} → ${formatMeasured(r.measured.aBlock, 'm/s²', 3)}`, true),
          exRow('木板加速度 a₂ · 理论 → 实测', `${formatMeasured(r.theoretical.aPlank, 'm/s²', 3)} → ${formatMeasured(r.measured.aPlank, 'm/s²', 3)}`, true),
          exRow('相对加速度 a_rel · 理论 → 实测', `${formatMeasured(r.theoretical.aRel, 'm/s²', 3)} → ${formatMeasured(r.measured.aRel, 'm/s²', 3)}`),
          exRow('判定', r.pass === true ? `双体加速度实测与理论偏差均 < 5%（最大 ${r.errorPct.toFixed(2)}%）` : '偏差超限', true),
        ];
      }
      return [
        exRow('木板加速期 a_M', formatMeasured(r.theoretical.acceleration, 'm/s²', 2)),
        exRow('理论共同速度 v共', formatMeasured(r.theoretical.commonSpeed, 'm/s', 2), true),
        exRow('末端实测速度', formatMeasured(r.measured.value, 'm/s', 2)),
        exRow('总相对滑移 Δx', formatMeasured(r.theoretical.finalRelativeShift, 'm', 2)),
        exRow('判定', r.pass === true ? '板块相对滑移与动量守恒通过' : '偏差超限', true),
      ];
    case 'sliding-pair':
      return [exRow('相对滑动距离',formatMeasured(r.measured.slip,'m',3),true),exRow('滑离时间',formatMeasured(r.measured.exitTime,'s',3)),
        exRow('离板后速度变化',formatMeasured(r.measured.drift,'m/s',3)),exRow('水平动能减少',formatMeasured(r.measured.heat,'J',3)),
        exRow('判定', r.pass === true ? '接触、滑离和动量账通过' : r.pass === false ? '验证失败' : '示意场景，不验证原题数值答案',true)];
    case 'momentum-1d':
      return [
        exRow('恢复系数 e', r.e.toFixed(2)),
        ...r.pairs.map((p) => exRow(`${p.name} 碰后速度`, `${p.vMeasured.toFixed(3)} m/s（理论 ${p.vTheory.toFixed(3)}，偏差 ${p.errPct.toFixed(1)}%）`)),
        exRow('动量 前→后', `${r.momentum.before.toFixed(3)} → ${r.momentum.after.toFixed(3)} N·s（误差 ${r.momentum.errPct.toFixed(2)}%）`, true),
        exRow('动能 前→后', `${r.ke.before.toFixed(3)} → ${r.ke.measuredAfter.toFixed(3)} J（理论 ${r.ke.theoryAfter.toFixed(3)} J）`),
      ];
    case 'momentum-2d':
      return [
        exRow('动量 x 分量', `${r.momentum2d.p0x.toFixed(3)} → ${r.momentum2d.p1x.toFixed(3)} N·s（偏差 ${r.momentum2d.errX.toFixed(2)}%）`, true),
        exRow('动量 z 分量', `${r.momentum2d.p0z.toFixed(3)} → ${r.momentum2d.p1z.toFixed(3)} N·s（偏差 ${r.momentum2d.errZ.toFixed(2)}%）`, true),
        exRow('散开速度', r.pairs.map((p) => `${p.name} ${p.vMeasured.toFixed(2)} m/s`).join('，')),
        exRow('动能变化', `${r.ke.before.toFixed(3)} → ${r.ke.measuredAfter.toFixed(3)} J（损失 ${r.ke.lossPct.toFixed(1)}%——切向分量保持）`),
      ];
    case 'astro':
      return [
        exRow('轨道半长轴 a', r.theoretical.vcirc != null ? `${((r.measured.rmin + r.measured.rmax) / 2).toFixed(3)} m` : '--'),
        exRow('周期（理论 2π√(a³/GM)）', r.theoretical.period != null ? `${r.theoretical.period.toFixed(2)} s` : '--'),
        exRow('周期（实测）', r.measured.period != null ? `${r.measured.period.toFixed(2)} s` : '采样中'),
        exRow('偏心率 e', r.measured.ecc != null ? r.measured.ecc.toFixed(4) : '--'),
        exRow('机械能漂移', r.driftE.toExponential(1), true),
        exRow('角动量漂移', r.driftL.toExponential(1), true),
        exRow('判定', r.pass ? '通过（近圆、闭合、守恒）' : '未通过', true),
      ];
    case 'rotation':
      return [
        exRow('角速度 ω', `${r.omega0.toFixed(3)} → ${r.omegaNow.toFixed(3)} rad/s`),
        exRow('转动惯量 I', `${r.I0.toFixed(3)} → ${r.INow.toFixed(3)} kg·m²`),
        exRow('角动量 L', `${r.L.toFixed(3)} kg·m²/s（漂移 ${r.driftL.toFixed(3)}%）`, true),
        exRow('滑块半径 r', `${r.sliderR.toFixed(3)} m`),
        exRow('ω 理论（L/I(r) 反推）', `${r.theoryOmega.toFixed(3)} rad/s（偏差 ${r.errPct.toFixed(2)}%）`),
        exRow('外力矩', '0（理想轴承）'),
        exRow('判定', r.pass ? '通过' : '未通过', true),
      ];
    case 'flywheel-brake':
      return [
        exRow('制动 μ / N / R / 惯量 I', `${r.theoretical.frictionCoefficient.toFixed(3)} / ${r.theoretical.normalForce.toFixed(2)} N / ${r.theoretical.radius.toFixed(3)} m / ${r.theoretical.inertia.toFixed(5)} kg·m²；理论 τf=${r.theoretical.frictionTorque.toFixed(3)} N·m`),
        exRow('角减速度（实测·ω线性拟合）', `${r.measured.alpha.toFixed(4)} rad/s²（理论 ${r.theoretical.alphaMagnitude.toFixed(4)}，R²=${r.measured.fit.r2.toFixed(5)}，误差 ${r.measured.errors.alphaPct.toFixed(2)}%）`, true),
        exRow('停止时间 理论/实测', `${r.theoretical.stopTime.toFixed(3)} s / ${r.measured.stopTime.toFixed(3)} s（误差 ${r.measured.errors.stopTimePct.toFixed(2)}%）；停止角 ${r.theoretical.stopAngle.toFixed(2)}/${r.measured.stopAngle.toFixed(2)} rad`, true),
        exRow('能量耗散账 理论/实测', `K0=${r.theoretical.initialKeRot.toFixed(3)} J；Wf=μNRθ=${r.measured.energy.brakeWork.toFixed(3)} J，末态 K=${r.measured.energy.keEnd.toExponential(2)} J`, true),
        exRow('停后反向/末态静止', `反向峰值 ${r.measured.reverseOmegaMax.toExponential(2)} rad/s；末段 |ω|=${r.measured.finalMeanAbsOmega.toExponential(2)} rad/s；扭矩律非接触块变形模型`),
        exRow('判定', r.pass ? '通过（ω近似线性停止+耗散账+零反向）' : '未通过', true),
      ];
    case 'torsion-pendulum':
      return [
        exRow('扭簧刚度 κ / 绕竖直轴惯量 I / θ0', `${r.theoretical.stiffness.toFixed(3)} N·m/rad / ${r.theoretical.inertia.toFixed(5)} kg·m² / ${r.theoretical.restAngle.toFixed(3)} rad`),
        exRow('周期（理论 2π√(I/κ)）', `${r.theoretical.period.toFixed(4)} s`),
        exRow('周期（实测·θ零穿越）', `${r.measured.period.toFixed(4)} s（${r.measured.method}，${r.measured.crossings} 个同相位点）`, true),
        exRow('周期误差 / 角振幅', `${r.measured.errPct.toFixed(2)}% / ${r.measured.angularAmplitudeDeg.toFixed(2)}°（初始 ${r.measured.initialAngleDeg.toFixed(2)}°）`, true),
        exRow('模型边界', '线性扭簧 τ=-κ(θ-θ0)；无摩擦轴承/无阻尼，力矩按真实 solver 角状态逐步施加，不写角度或播放理论曲线'),
        exRow('判定', r.pass ? '通过（T=2π√(I/κ) 验证）' : '未通过', true),
      ];
    case 'spring':
      return [
        exRow('劲度系数 k', `${r.theoretical.k} N/m`),
        exRow('振子质量 m', `${r.theoretical.m} kg`),
        exRow('周期（理论 2π√(m/k)）', `${r.theoretical.period.toFixed(3)} s`),
        exRow('周期（实测·峰值间隔法）', r.measured.period != null ? `${r.measured.period.toFixed(3)} s` : '采样中'),
        exRow('周期偏差', r.errPct != null ? `${r.errPct.toFixed(2)}%` : '--', true),
        exRow('观测半峰峰值', `${r.measured.amplitude.toFixed(3)} m`),
        exRow('判定', r.pass ? '通过（T=2π√(m/k) 验证）' : '未通过', true),
      ];
    case 'spring-pair':
      return [
        exRow('速率比（理论 m₂/m₁）', `${r.theoretical.ratio.toFixed(3)}`),
        exRow('速率比（实测 v₁/v₂）', `${r.measured.ratio.toFixed(3)}`),
        exRow('末速 v₁ / v₂', `${r.measured.v1.toFixed(3)} / ${r.measured.v2.toFixed(3)} m/s`),
        exRow('总动量（实测）', `${r.measured.pTotal.toFixed(4)} kg·m/s（≈0）`, true),
        exRow('能量账（势能→动能）', `${r.theoretical.eP.toFixed(2)} → ${r.measured.eK.toFixed(2)} J`),
        exRow('判定', r.pass ? '通过（p 守恒+速率反比质量+储能全转动能）' : '未通过', true),
      ];
    case 'spring-coupled':
      return [
        exRow('耦合规模 / 碰撞', `${r.theoretical.bodies} 体系统 · 捕捉 ${r.theoretical.collisions} 次碰撞`),
        exRow('初态总动量 Σp₀', `${r.theoretical.p0.toFixed(4)} kg·m/s（初动能 ${r.theoretical.ke0.toFixed(2)} J）`),
        exRow('末态实测总动量 Σp₁', `${r.measured.p1.toFixed(4)} kg·m/s`, true),
        exRow('各体末速 (m/s)', r.measured.vList.map((v) => `${v.name}=${v.vEnd.toFixed(2)}`).join(' · ')),
        exRow('动量守恒偏差', `${r.errPct.toFixed(2)}%`, true),
        exRow('判定', r.pass ? '通过（系统内力耦合不改总动量）' : '偏差偏大', true),
      ];
    case 'complex-chain':
      return [
        exRow('① 凹槽过环（出口速率）', `实测 ${r.measured.vExit.toFixed(2)} vs 理论 ${r.theoretical.vExit.toFixed(2)} m/s（偏差 ${r.errPct.toFixed(2)}%）`, true),
        exRow('① 环顶安全余量', `实测 ${r.measured.vTop.toFixed(2)} m/s（临界 √gR = ${r.theoretical.vCrit.toFixed(2)} m/s）`),
        exRow('② 球块碰撞传递', `滑块获速 ${r.measured.v2Post.toFixed(2)} m/s（碰撞瞬间动量偏差 ${r.measured.collErrPct.toFixed(2)}%）`),
        exRow('③ 软弹簧大行程压缩', `压深 ${r.measured.maxCompM.toFixed(3)} m（${r.measured.compPct.toFixed(1)}% 原长 · 蓄能 ${r.measured.epMax.toFixed(2)} J）`),
        exRow('④ 光滑地板块拖动', `摩擦 f=${r.theoretical.fPair.toFixed(2)} N 带动木板滑行 ${r.measured.plankDx.toFixed(3)} m`),
        exRow('分段物理判定', r.pass ? '全部通过（能量/动量/弹簧/摩擦四段自洽）' : '部分阶段未达阈值', true),
      ];
    case 'hooke-static':
      return [
        exRow('劲度 k / 砝码 m', `${r.theoretical.k} N/m / ${r.theoretical.m} kg`),
        exRow('理论伸长（x=mg/k）', `${r.theoretical.x.toFixed(3)} m`),
        exRow('实测伸长（末段均值）', `${r.measured.x.toFixed(3)} m`),
        exRow('偏差', `${r.errPct.toFixed(2)}%`, true),
        exRow('判定', r.pass ? '通过（k=mg/x——弹簧测力计原理）' : '未通过', true),
      ];
    case 'pendulum':
      return [
        exRow('摆长 L', `${r.theoretical.L.toFixed(3)} m`),
        exRow('重力 g', `${r.theoretical.g} m/s²`),
        exRow('周期（理论 2π√(L/g)）', `${r.theoretical.period.toFixed(3)} s`),
        exRow('周期（实测·峰值间隔法）', r.measured.period != null ? `${r.measured.period.toFixed(3)} s` : '采样中'),
        exRow('周期偏差', r.errPct != null ? `${r.errPct.toFixed(2)}%` : '--', true),
        exRow('初始摆角', `${r.measured.angle0deg.toFixed(1)}°`),
        exRow('判定', r.pass ? '通过（T=2π√(L/g) 验证，与质量无关）' : '未通过', true),
      ];
    case 'pendulum-amplitude':
      return [
        exRow('左／右释放角',r.labels),
        exRow('实测 · 同向过最低点',r.measured.map(v=>v.toFixed(3)).join(' / ')+' s',true),
        exRow('有限摆幅理论',r.finite.map(v=>v.toFixed(3)).join(' / ')+' s'),
        exRow('小角近似 · 仅作比较',r.small.map(v=>v.toFixed(3)).join(' / ')+' s'),
      ];
    case 'pendulum-compare':
      return [
        exRow('摆长 L₁ / L₂', `${r.theoretical.L1.toFixed(3)} / ${r.theoretical.L2.toFixed(3)} m`),
        exRow('周期比（理论 √(L₁/L₂)）', `${r.theoretical.ratio.toFixed(4)}`),
        exRow('周期比（实测 T₁/T₂）', `${r.measured.ratio.toFixed(4)}`),
        exRow('各摆实测 T', `${r.measured.T1.toFixed(3)} s / ${r.measured.T2.toFixed(3)} s`),
        exRow('比值偏差', `${r.errPct.toFixed(2)}%`, true),
        exRow('判定', r.pass ? '通过（T∝√L：摆长减半，周期缩到 1/√2）' : '未通过', true),
      ];
    case 'horiz-circle':
      return [
        exRow('半径 r / 初速 v', `${r.measured.rho.toFixed(3)} m / ${r.measured.v.toFixed(2)} m/s`),
        exRow('周期（理论 2πr/v）', `${r.theoretical.period.toFixed(3)} s`),
        exRow('周期（实测·峰值间隔法）', `${r.measured.period.toFixed(3)} s`),
        exRow('周期偏差', `${r.errPct.toFixed(2)}%`, true),
        exRow('向心力 F=mv²/r', `${r.theoretical.F.toFixed(2)} N`),
        exRow('判定', r.pass ? '通过（绳张力维持向心加速度 a=v²/r）' : '未通过', true),
      ];
    case 'vert-circle':
      return [
        exRow('顶点临界速度 √(gL)', `${r.theoretical.vTopCrit.toFixed(2)} m/s`),
        exRow('顶点速度（理论 √(v0²−4gL)）', `${r.theoretical.vTop.toFixed(2)} m/s`),
        exRow('顶点速度（实测·最高点）', `${r.measured.vTop.toFixed(2)} m/s`),
        exRow('过顶判定', r.measured.crossedOver ? `已过顶（最高点 ${r.measured.topY.toFixed(2)} m ≈ L）` : `未过顶（最高点 ${r.measured.topY.toFixed(2)} m < L）`),
        exRow('张力差 T底−T顶=6mg', `${r.theoretical.dT.toFixed(1)} N`),
        exRow('判定', r.pass ? '通过（临界速度过顶,绳保持张紧）' : '未通过', true),
      ];
    case 'conical':
      return [
        exRow('摆长 L / 稳态锥角 θ', `${r.theoretical.L.toFixed(3)} m / ${r.theoretical.thetaDeg.toFixed(1)}°`),
        exRow('周期（理论 2π√(L·cosθ/g)）', `${r.theoretical.period.toFixed(3)} s`),
        exRow('周期（实测·峰值间隔法）', `${r.measured.period.toFixed(3)} s`),
        exRow('稳态水平半径（实测）', `${r.measured.rho.toFixed(3)} m`),
        exRow('向心力 F=mg·tanθ', `${r.theoretical.Fc.toFixed(2)} N`),
        exRow('判定', r.pass ? '通过（周期由 L·cosθ 决定,比同长单摆快）' : '未通过', true),
      ];
    case 'bowl-osc':
      return [
        exRow('球面半径 Rs=(R²+D²)/(2D)', `${r.theoretical.Rs.toFixed(3)} m`),
        exRow('等效摆长 Rs−r', `${(r.theoretical.Rs - r.theoretical.r).toFixed(3)} m`),
        exRow('周期（理论 2π√((Rs−r)/g)）', `${r.theoretical.period.toFixed(3)} s`),
        exRow('周期（实测·峰值间隔法）', r.measured.period != null ? `${r.measured.period.toFixed(3)} s` : '采样中'),
        exRow('周期偏差', r.errPct != null ? `${r.errPct.toFixed(2)}%` : '--', true),
        exRow('释放幅度', `${r.measured.angle0deg.toFixed(1)}°`),
        exRow('判定', r.pass ? '通过（曲面版单摆公式验证）' : '未通过', true),
      ];
    case 'curved-descent':
      return [
        exRow('有效落差 H', `${r.theoretical.drop.toFixed(3)} m`),
        exRow('重力 g', `${r.theoretical.g} m/s²`),
        exRow('坡底速度（理论 √(2gH)）', `${r.theoretical.speed.toFixed(3)} m/s`),
        exRow('坡底速度（实测·能量口径）', r.measured.speed != null ? `${r.measured.speed.toFixed(3)} m/s` : '未捕获'),
        exRow('速度偏差', r.errPct != null ? `${r.errPct.toFixed(2)}%` : '--', true),
        exRow('下滑耗时（实测/理论积分）', r.measured.duration != null && r.theoretical.duration != null
          ? `${r.measured.duration.toFixed(3)} / ${r.theoretical.duration.toFixed(3)} s` : '--'),
        exRow('判定', r.pass ? '通过（末速只由落差决定，与滑道形状无关）' : '未通过', true),
      ];
    case 'atwood':
      return [
        exRow('质量 m1（重侧）/ m2', `${r.theoretical.m1} / ${r.theoretical.m2} kg`),
        exRow('加速度（理论 a=(m1−m2)g/(m1+m2)）', `${r.theoretical.a.toFixed(3)} m/s²`),
        exRow('加速度（实测·位移拟合）', `${r.measured.a.toFixed(3)} m/s²`),
        exRow('加速度偏差', `${r.errPct.toFixed(2)}%`, true),
        exRow('绳张力 T', `${r.theoretical.tension.toFixed(3)} N`),
        exRow('判定', r.pass ? '通过（连接体动力学验证）' : '未通过', true),
      ];
    case 'rolling-inertia-race': {
      const rowsT = Array.isArray(r.theoretical.rows) ? r.theoretical.rows : [];
      const rowsM = Array.isArray(r.measured.rows) ? r.measured.rows : [];
      const fmtT = (x, unit = '', d = 3) => Number.isFinite(x) ? `${x.toFixed(d)}${unit}` : '—';
      const laneBrief = (row, m) => `${row.shapeLabel}: a ${fmtT(row.acceleration, ' m/s²')}/${fmtT(m.acceleration, ' m/s²')}，t ${fmtT(row.arrivalTime, ' s')}/${fmtT(m.arrivalTime, ' s')}，v/(ωR)=${fmtT(m.noSlipRatio, '', 3)}`;
      const shapeShort = { solidSphere: '实心球', disk: '圆盘', hollowSphere: '空心球', ring: '薄圆环' };
      const groupRow = (shapes, fallbackLabel) => {
        const hits = shapes.map((s) => rowsT.findIndex((x) => x.shape === s)).filter((i) => i >= 0);
        if (!hits.length) return exRow(fallbackLabel, '—', true);
        const lbl = '逐道对照：' + hits.map((i) => shapeShort[rowsT[i].shape] || rowsT[i].shapeLabel || rowsT[i].shape).join(' + ');
        const val = hits.map((i) => laneBrief(rowsT[i], rowsM[i] || {})).join('；');
        return exRow(lbl, val, true);
      };
      const usedShapes = new Set(['solidSphere', 'disk', 'hollowSphere', 'ring']);
      const extraRows = rowsT
        .map((row, i) => (!usedShapes.has(row.shape) ? exRow(`逐道对照：${row.shapeLabel || row.shape}`, laneBrief(row, rowsM[i] || {}), true) : null))
        .filter(Boolean);
      return [
        exRow('纯滚动判据/模型边界', `${r.theoretical.formula}；Rapier 接触真实滚动，无脚本/马达/理论回放；hoop=薄圆柱壳碰撞包络+ring 惯量，零滚阻/空气阻尼`, true),
        exRow('顺序 理论/实测 · 时间比/判定', `${(r.theoretical.orderNames || []).join(' → ')} / ${(r.measured.orderNames || []).join(' → ')}；最大时间比误差 ${fmtT(r.measured.ratioErrPct, '%', 2)}；${r.pass ? '通过' : '未通过'}`, true),
        groupRow(['solidSphere', 'disk'], '逐道对照：实心球 + 圆盘'),
        groupRow(['hollowSphere', 'ring'], '逐道对照：空心球 + 薄圆环'),
        ...extraRows,
        exRow('摩擦/无滑证据', `μmin=β/(1+β)·tanθ；各道 median v/(ωR)=${rowsM.map((x) => fmtT(x.noSlipRatio, '', 3)).join(' / ')}，峰值偏离=${rowsM.map((x) => fmtT(x.noSlipWorstDev, '', 3)).join(' / ')}；低摩擦滑滚如实 fail`, true),
      ];
    }
    case 'turntable-drop': {
      const fmt = (x, unit = '', digits = 3) => (Number.isFinite(x) ? `${x.toFixed(digits)}${unit}` : '—');
      const am = r.measured.angularMomentum || {};
      const sl = r.measured.slip || {};
      return [
        exRow('角动量判据/模型边界', `${r.theoretical.formula}；真实 revolute 轴承+自由落体+Coulomb 接触，外周挡边为分段真实碰撞几何；无吸附/马达/理论回放`, true),
        exRow('ω0→ωf · rf', `${fmt(r.measured.omega0, ' rad/s')} → ${fmt(r.measured.omegaF, ' rad/s')}（理论 ${fmt(r.measured.omegaIdeal, ' rad/s')}，偏差 ${fmt(r.measured.omegaErrPct, '%', 2)}）；rf=${fmt(r.measured.rf, ' m')}`, true),
        exRow('角动量账', `L0 ${fmt(am.L0, ' kg·m²/s')}；Lf 盘 ${fmt(am.tableL, '')}+轨道 ${fmt(am.objectOrbitL, '')}+自转 ${fmt(am.objectSpinL, '')}=${fmt(am.Lf, ' kg·m²/s')}（漂移 ${fmt(am.angularMomentumDriftPct, '%', 2)}）`, true),
        exRow('滑移/共旋转证据', `切向滑移 RMS ${fmt(sl.tangentialRms, ' m/s')}（${fmt((sl.ratio || 0) * 100, '%', 1)}）；物块轨道 Ω=${fmt(r.measured.objectOrbitalOmega, ' rad/s')} vs 盘 ωf；末窗径向漂移 ${fmt(sl.radialEnd, ' m')}`),
        exRow('判定', r.pass ? '通过（减速幅度、惯量账与共旋转证据同时成立）' : '未通过（滑出/未共旋转/角动量账超差如实暴露）', true),
      ];
    }
    case 'gyroscope-precession': {
      const fmt = (x, unit = '', digits = 4) => (Number.isFinite(x) ? `${x.toFixed(digits)}${unit}` : '—');
      // 右栏关键行最多五条：这里把 Ω/T、L/τ、守恒/章动、模型边界与判定压成五行，
      // 避免“模型边界”被通用 key-row 压缩算法挤掉；宽排讲台仍可从同一 rows 全部阅读。
      return [
        exRow('Ω 理论/实测', `Ω ${fmt(r.theoretical.precessionRate, ' rad/s')} / ${fmt(r.measured.precessionRate, ' rad/s')}（误差 ${r.errPct != null ? r.errPct.toFixed(2) + '%' : '不可比'}）；T ${fmt(r.theoretical.period, ' s', 3)} / ${fmt(r.measured.period, ' s', 3)}`, true),
        exRow('自转角动量/重力矩 理论/实测', `L ${fmt(r.theoretical.angularMomentum, ' kg·m²/s')} / ${fmt(r.measured.angularMomentum, ' kg·m²/s')}；τ ${fmt(r.theoretical.gravityTorque, ' N·m')} / ${fmt(r.measured.gravityTorque, ' N·m')}`, true),
        exRow('自转/能量/章动漂移', `ω_s=${fmt(r.measured.spinRate, ' rad/s', 3)}，漂移 ${r.measured.spinRateDriftPct != null ? r.measured.spinRateDriftPct.toExponential(2) + '%' : '—'}；E漂移 ${r.measured.energyDriftPct != null ? r.measured.energyDriftPct.toExponential(2) + '%' : '—'}；章动 ${r.measured.nutationAmp != null ? r.measured.nutationAmp.toFixed(4) + ' rad' : '—'}`),
        exRow('模型边界', `降阶固定支点三维刚体：理想无摩擦球窝/轴承、无接触、无阻尼；输入 m=${r.theoretical.mass.toFixed(3)}kg r=${r.theoretical.comDistance.toFixed(3)}m I_s=${r.theoretical.spinInertia.toFixed(5)} I_p(支点)=${r.theoretical.transverseInertia.toFixed(4)}kg·m²（下限 ${r.theoretical.transverseParallelAxisMin != null ? r.theoretical.transverseParallelAxisMin.toFixed(5) : '—'}）ω_s=${r.theoretical.spinRate.toFixed(1)}rad/s`),
        exRow('判定', r.pass ? '通过（实测轨迹进动率符合 mgr/(I_sω_s)，τ=r×mg，dL/dt=τ）' : (r.theoretical.fastSpin ? '未通过' : '低/零自转：不能形成稳定快进动'), true),
      ];
    }
    case 'astro-orbit-pair': {
      return r.rows.map((row,i)=>exRow(i?'亚圆速粒子':'圆轨粒子',
        row.lo==null?'待采样':'实测最小/最大半径 '+row.lo.toFixed(3)+' / '+row.hi.toFixed(3)+' m；解析近心距 '+row.predictedPeri.toFixed(3)+' m',true));
    }
    case 'lever-torque-lab': {
      const rowsT = Array.isArray(r.theoretical.rows) ? r.theoretical.rows : [];
      const rowsM = Array.isArray(r.measured.rows) ? r.measured.rows : [];
      return [
        exRow('杠杆判据', r.theoretical.formula, true),
        ...rowsT.map((row, i) => {
          const m = rowsM[i] || {};
          return exRow(
            `${row.label}${row.balanced ? '（平衡台）' : '（失衡台）'}`,
            row.balanced
              ? `ΣM=${Number(row.torqueZ).toExponential(2)} N·m；最大角偏移 ${Number(m.maxAbsAngle || 0).toExponential(2)} rad，ωmax=${Number(m.maxAbsOmega || 0).toExponential(2)} rad/s`
              : `ΣM=${Number(row.torqueZ).toFixed(3)} N·m，I=${Number(row.inertiaZ).toFixed(3)} kg·m²；α 理论/实测 ${Number(row.alpha).toFixed(3)} / ${Number(m.alpha || 0).toFixed(3)} rad/s²，误差 ${Number(m.alphaErrPct || 0).toFixed(2)}%`,
            true,
          );
        }),
        exRow('转动来源', 'Rapier revolute 支点 + fixed 刚接质量块；无脚本角度/视觉同步', true),
        exRow('判定', r.pass ? '通过（ΣM=0 平衡与 α=τ/I 失衡对照同时成立）' : '未通过', true),
      ];
    }
    case 'physical-pendulum-bottom':
      return [
        exRow('最低点角速度 理论 / 实测', r.theoretical.omega.toFixed(3)+' / '+r.measured.omega.toFixed(3)+' rad/s',true),
        exRow('模型', r.theoretical.formula+'；用能量核对，不使用小角周期公式。'),
        exRow('原生铰链核验', r.pass?'通过':'未通过',true),
      ];
    case 'compound-pendulum-lab': {
      const rows = Array.isArray(r.measured.rows) ? r.measured.rows : [];
      return [
        exRow('复摆公式', 'T=2π√(I_p/(mgd))；I_p=I_c+md²（I_c=mL²/12）', true),
        ...rows.map((row) => exRow(
          `${row.name.replace(/^均匀刚性杆\s*/, '').replace(/（.*$/, '')} 周期 理论/实测`,
          `${(r.theoretical.rows.find((x) => Math.abs(x.d - row.d) < 1e-8 && row.name === x.name)?.period ?? 0).toFixed(3)} / ${row.period.toFixed(3)} s；d=${row.d.toFixed(3)}m，误差 ${row.errPct.toFixed(2)}%`,
        )),
        exRow('周期比 理论/实测', `${r.theoretical.ratio.toFixed(4)} / ${r.measured.ratio.toFixed(4)}（比值误差 ${r.measured.ratioErrPct.toFixed(2)}%）`, true),
        exRow('质量观', 'm 在 T 中约去；但质量分布 I_c 与支点距离 d 不可忽略'),
        exRow('判定', r.pass ? '通过（真实铰链角过零周期符合复摆公式）' : '未通过/不适用小角公式', true),
      ];
    }
    case 'hinge':
      return [
        exRow('杆长 L', `${r.theoretical.L} m`),
        exRow('周期（理论 2π√(2L/(3g))）', `${r.theoretical.period.toFixed(3)} s`),
        exRow('周期（实测·角位置峰间隔）', r.measured.period != null ? `${r.measured.period.toFixed(3)} s` : '采样中'),
        exRow('周期偏差', r.errPct != null ? `${r.errPct.toFixed(2)}%` : '--', true),
        exRow('摆角幅度', `${r.measured.swing.toFixed(3)} rad`),
        exRow('判定', r.pass ? '通过（复摆公式验证）' : '未通过', true),
      ];
    case 'exb-drift': {
      const fmt = (x, unit = '', n = 3) => x == null || !Number.isFinite(Number(x)) ? '缺失' : `${Number(x).toFixed(n)}${unit}`;
      const fmtV = (v) => Array.isArray(v) ? `(${v.map((x) => x.toFixed(3)).join(',')})` : '缺失';
      const rows = Array.isArray(r.measured.rows) ? r.measured.rows : [];
      return [
        exRow('理论漂移 vE=E×B/B²', `${fmtV(r.theoretical.driftVelocity)} m/s，|vE|=${fmt(r.theoretical.driftSpeed, ' m/s', 4)}；式中不含 q、m、电荷符号`, true),
        ...rows.map((row) => exRow(
          `${row.label} 漂移 实测/理论`,
          `${fmtV(row.driftMeasured)} / ${fmtV(row.driftTheory)} m/s；偏差 ${fmt(row.driftErrPct, '%', 3)}，方向差 ${fmt(row.dirErrDeg, '°', 3)}`,
          true,
        )),
        ...rows.map((row) => exRow(
          `${row.label} 回旋 T/r`,
          `T ${fmt(row.periodMeasured, ' s')} / 理论 ${fmt(row.periodTheory, ' s')}；r ${fmt(row.radiusMeasured, ' m')} / 理论 ${fmt(row.radiusTheory, ' m')}；手性 ${row.handedness > 0 ? '+' : '−'}`,
        )),
        exRow('同漂移/回旋分化', `两两漂移最大差 ${fmt(r.measured.maxPairwiseDeviation, ' m/s', 4)}、方向差 ${fmt(r.measured.maxPairwiseAngleDeg, '°', 3)}；手性相反=${r.measured.chiralityOpposite ? '是' : '否'}，q/m 频率分化=${r.measured.qmFrequencyContrast ? '是' : '否'}`, true),
        exRow('能量/速率口径', `电场做功，瞬时速率振荡；最大速率变化 ${fmt(Math.max(...rows.map((x) => x.speedVariationPct ?? 0)), '%', 1)}。这是引导中心平均漂移实验，不声称总速率守恒`, true),
        exRow('测量链/收官', `位置序列相位展开+谐波联合拟合；慢组 ${fmt(Math.min(...rows.map((x) => x.cycles ?? Infinity)), ' 圈', 2)}；测量完成型收官，不等待静止`, true),
        exRow('判定', r.pass ? '通过（三组共享 E×B 平均漂移，回旋周期/半径/手性分化）' : '未通过', true),
      ];
    }
    case 'helical-motion': {
      const fmt = (x, unit = '', n = 4) => x == null || !Number.isFinite(Number(x)) ? '缺失' : `${Number(x).toFixed(n)}${unit}`;
      return [
        exRow('周期 理论/实测（相位展开）', `${fmt(r.theoretical.period, ' s')} / ${fmt(r.measured.period, ' s')}；${fmt(r.measured.turns, ' 圈', 2)}，误差 ${r.measured.period != null ? (Math.abs(r.measured.period - r.theoretical.period) / r.theoretical.period * 100).toFixed(2) + '%' : '缺失'}`, true),
        exRow('半径 理论/实测（⊥B 圆拟合）', `${fmt(r.theoretical.radius, ' m')} / ${fmt(r.measured.radius, ' m')}；r 只由 v⊥=${fmt(r.theoretical.vPerp, ' m/s', 3)} 决定`, true),
        exRow('螺距 理论/实测（轴向回归）', `${fmt(r.theoretical.pitch, ' m')} / ${fmt(r.measured.pitch, ' m')}；v∥ ${fmt(r.theoretical.vParallel, ' m/s', 3)} → ${fmt(r.measured.parallelSpeed, ' m/s')}`, true),
        exRow('速率守恒/手性/引导中心', `速率漂移 ${fmt(r.measured.speedDriftPct, '%', 3)}；手性测量 ${r.measured.handedness > 0 ? '+' : '−'} vs 理论 ${r.theoretical.handedness > 0 ? '+' : '−'}；横向中心漂移 ${fmt(r.measured.centerDriftPct, '%', 2)}`, true),
        exRow('出场屏端点', r.measured.endpointHit ? `t=${fmt(r.measured.endpointHit.time, ' s', 3)}，速率 ${fmt(r.measured.endpointHit.speed, ' m/s')}，位置 (${r.measured.endpointHit.pos.map((x) => x.toFixed(3)).join(',')})` : '未命中/无 detector 端点账', true),
        exRow('判定', r.pass ? '通过（圆拟合 r + 相位 T + 轴向 p 独立闭环）' : '未通过（周期/半径/螺距/速率/端点至少一项失败）', true),
      ];
    }
    case 'cyclotron': {
      const fmt = (x, unit = '', n = 3) => x == null || !Number.isFinite(x) ? '缺失' : `${x.toFixed(n)}${unit}`;
      return [
        exRow('回旋频率理论/驱动', `ωc=${fmt(r.theoretical.omega, ' rad/s')}，f=${fmt(r.theoretical.frequencyHz, ' Hz')}；ωdrive=${fmt(r.theoretical.driveOmega, ' rad/s')}，失谐 ${fmt(r.measured.resonanceErrPct, '%', 2)}`, true),
        exRow('半周期理论/实测', `${fmt(r.theoretical.halfPeriod, ' s')} / ${fmt(r.measured.halfPeriod, ' s')}（偏差 ${r.errPct == null ? '缺失' : r.errPct.toFixed(2) + '%'}；前/后 ${fmt(r.measured.earlyHalfPeriod, ' s')}/${fmt(r.measured.lateHalfPeriod, ' s')}）`, true),
        exRow('初末速率/动能增长', `${fmt(r.measured.speedInitial, ' m/s')} → ${fmt(r.measured.speedFinal, ' m/s')}；v×${fmt(r.measured.speedRatio, '', 2)}，K×${fmt(r.measured.kineticEnergyRatio, '', 2)}`, true),
        exRow('几何半径增长', `${fmt(r.measured.radiusInitial, ' m')} → ${fmt(r.measured.radiusFinal, ' m')}（×${fmt(r.measured.radiusRatio, '', 2)}；相邻缝中心过零点直径/2）`, true),
        exRow('穿缝加速证据', `${r.measured.gapCount} 次窄缝驻留，${r.measured.gapPositiveCount} 次出口加速（${fmt(r.measured.gapPositivePct, '%', 0)}）；平均净增益 ${fmt(r.measured.meanGapSpeedGain, ' m/s')}`, true),
        exRow('能量账 ΔK/电场功', `${r.measured.deltaKinetic == null ? '缺失' : r.measured.deltaKinetic.toExponential(2)} / ${r.measured.electricWork == null ? '缺失' : r.measured.electricWork.toExponential(2)} J；残差 ${r.measured.energyUnaccounted == null ? '缺失' : r.measured.energyUnaccounted.toExponential(2)} J（闭合差 ${fmt(r.measured.energyClosurePct, '%', 2)}）`, true),
        exRow('判定', r.pass ? '通过（共振加速 + 频率不随速率改变 + 半径增长）' : '未通过（共振/加速/半周期判据至少一项失败）', true),
      ];
    }
    case 'mass-spectrometer': {
      const rows = Array.isArray(r.measured.rows) ? r.measured.rows : [];
      const fmtP = (p) => (p ? `(${p.map((x) => x.toFixed(3)).join(',')})` : '未命中');
      return [
        exRow('选择速度 v=E/B', `${r.theoretical.vSel.toFixed(3)} m/s（E=${r.theoretical.E.toFixed(2)} V/m，B选=${r.theoretical.BSelector.toFixed(2)} T）`, true),
        exRow('分析区磁场', `${r.theoretical.BAnalyzer.toFixed(3)} T（公式 r=mv/(|q|B)）`),
        ...rows.map((row) => exRow(
          `${row.name.replace(/[（(].*$/, '')} r 理论/实测`,
          `${row.rTheory.toFixed(4)} / ${row.rMeasured == null ? '未命中' : row.rMeasured.toFixed(4)} m；路径前伸 ${row.maxAlong.toFixed(4)} m；屏读数 ${row.hitTime == null ? '缺失' : `t=${row.hitTime.toFixed(3)}s pos=${fmtP(row.hitPos)} v=${row.hitSpeed.toFixed(3)}m/s`}`,
        )),
        exRow('实测半径比/比值误差', `${rows.map((x) => x.measuredRatio == null ? '—' : x.measuredRatio.toFixed(3)).join(':')} / ${r.measured.ratioErrPct == null ? '缺失' : r.measured.ratioErrPct.toFixed(3) + '%'}`, true),
        exRow('半径路径误差', `${r.measured.pathErrPct == null ? '缺失' : r.measured.pathErrPct.toFixed(3) + '%'}（屏半径误差 ${r.measured.radiusErrPct == null ? '缺失' : r.measured.radiusErrPct.toFixed(3) + '%'}）`, true),
        exRow('判定', r.pass ? '通过（半径比=质量比，命中屏读数验证）' : '未通过', true),
      ];
    }
    case 'velocity-selector': {
      // 偏差格式化与 explain.js 同口径：精确零不写 0.00e+0 科学计数空壳。
      // 屏偏移是 q 调整后的有符号投影（相对无场直通点）——取向/电荷符号泛化，不再是 y 硬编码。
      const fmtD = (x) => (x === 0 ? '0.000' : (Math.abs(x) < 0.005 ? x.toExponential(2) : x.toFixed(3)));
      const beamRows = Array.isArray(r.measured.rows) ? r.measured.rows : [];
      const hasContrast = beamRows.some((row) => row.cls === 'fast' || row.cls === 'slow');
      const hasExactBeamRow = beamRows.some((row) => row.cls === 'exact');
      const spreadNote = hasContrast && Number.isFinite(r.measured.screenSpread) ? `，屏上快慢分离 ${r.measured.screenSpread.toFixed(3)} m` : '';
      return [
        exRow('直通速度 v=E/B', `${r.theoretical.vSel.toFixed(3)} m/s（E=${r.theoretical.E.toFixed(2)} V/m，B=${r.theoretical.B.toFixed(2)} T）`, true),
        ...(!hasExactBeamRow ? [exRow('标准粒子场区偏移', `${fmtD(r.measured.exactDeviation)} m（屏偏移 ${r.measured.exactScreenDev == null ? '未命中' : fmtD(r.measured.exactScreenDev) + ' m'}${r.measured.exactHitSpeed != null ? `，穿屏速率 ${r.measured.exactHitSpeed.toFixed(3)} m/s` : ''}）`, true)] : []),
        ...beamRows.map((row) => exRow(
          row.cls === 'exact' ? '标准束 v=E/B' : row.cls === 'fast' ? '快束 v>E/B' : '慢束 v<E/B',
          `v=${row.v0.toFixed(2)} m/s，场区偏移 ${row.maxDev >= 0 ? '+' : ''}${fmtD(row.maxDev)} m，屏偏移 ${row.screenDev == null ? '未命中' : (row.screenDev >= 0 ? '+' : '') + row.screenDev.toFixed(3) + ' m'}${row.hitTime != null ? `，t=${row.hitTime.toFixed(3)}s` : ''}${row.hitSpeed != null ? `，速率 ${row.hitSpeed.toFixed(3)} m/s` : ''}`,
          true,
        )),
        exRow('判定', r.pass ? `通过（只有 v=E/B 直线穿屏${spreadNote || '；单束证据较弱'}）` : '未通过', true),
      ];
    }
    case 'projectile':
      if (r.sceneTheory) {
        const landing = ({ flightTime, range }) => `${formatMeasured(flightTime, 's')} / ${formatMeasured(range, 'm')}`;
        const pointTheory=exRow('质点题解 · 理论', landing(r.theoretical), true);
        const finiteTheory=exRow('有限半径球 · 场景理论', landing(r.sceneTheory), true);
        const tail=[
          exRow('场景对照 · 水平位移偏差', r.errPct != null ? `${r.errPct.toFixed(2)}%` : '未测得', true),
          exRow('判定', r.pass ? '通过（用有限半径场景理论比对实测）' : '未通过', true),
        ];
        const maxHeight=exRow('最大高度 · 理论／实测',
          `${formatMeasured(r.theoretical.maxHeight,'m')} / ${formatMeasured(r.measured.maxHeight,'m')}`);
        if(r.measured.landingX==null)return [pointTheory,finiteTheory,
          exRow('有限半径球 · 轨迹实测',landing(r.measured),true),...tail,maxHeight];
        const measured=exRow('板面首个接触冲量步 · 实测',
          `${formatMeasured(r.measured.flightTime,'s')} · Δx ${formatMeasured(r.measured.range,'m')}`,true);
        const geometry=exRow('球底释放高度 · 落点 X',
          `${formatMeasured(r.measured.releaseGap,'m')} · ${formatMeasured(r.measured.landingX,'m')}`,true);
        // The table starts with the two measurements rather than clipping the
        // rows below the fold. The same row objects also feed the sidebar.
        return [{...measured,primary:true},geometry,finiteTheory,...tail,pointTheory,maxHeight];
      }
      return [
        exRow('理论最大高度', `${r.theoretical.maxHeight.toFixed(3)} m`),
        exRow('实测最大高度', `${r.measured.maxHeight.toFixed(3)} m`),
        exRow('理论射程', `${r.theoretical.range.toFixed(3)} m`),
        exRow('实测射程（落点 x）', `${r.measured.range.toFixed(3)} m`),
        exRow('射程偏差', r.errPct != null ? `${r.errPct.toFixed(2)}%` : '--', true),
        exRow('判定', r.pass ? '通过（抛体运动学验证）' : '未通过', true),
      ];
    case 'conveyor': {
      const t1T = r.theoretical?.value, t1M = r.measured?.value;
      const d1T = r.theoretical?.slideDistance;
      const vCo = r.measured?.coSpeed;
      const err = r.errorPct;
      return [
        exRow('共速时间 t₁（理论/实测）', `${Number.isFinite(t1T) ? t1T.toFixed(3) : '—'} s / ${Number.isFinite(t1M) ? t1M.toFixed(3) : '未达共速'} s`, true),
        exRow('匀加速位移/相对划痕', `x₁ = Δx = ${Number.isFinite(d1T) ? d1T.toFixed(3) : '—'} m（${r.theoretical?.formula || 't₁ = v带/(μg)'}）`, true),
        exRow('共速段实测速率', Number.isFinite(vCo) ? `${vCo.toFixed(3)} m/s` : '—', true),
        exRow('时间偏差', Number.isFinite(err) ? `${err.toFixed(2)}%` : '—', true),
        exRow('判定', r.pass ? '通过（先匀加速滑动后共速匀速）' : '未通过', true),
      ];
    }
    default: {
      if (!r.theoretical || !r.measured || !r.energy) return [];
      const rows = [
        exRow('观察项', r.observation || ''),
        exRow('理论值', `${r.theoretical.value.toFixed(3)} m/s`),
        exRow('实测值', `${r.measured.value.toFixed(3)} m/s`),
        exRow('偏差', `${r.errorPct.toFixed(2)}%`, true),
        exRow('判定', r.pass ? '通过(<3%)' : '未通过', true),
        exRow('机械能初', `${r.energy.initial.toFixed(2)} J`),
        exRow('机械能末', `${r.energy.final.toFixed(2)} J`),
        exRow('守恒漂移', `${r.energy.driftPct.toFixed(2)}%`, true),
      ];
      if (r.reference) rows.push(exRow(r.reference.label, `${r.reference.value.toFixed(3)} m/s (H=${r.reference.h.toFixed(3)} m)`));
      if (r.theoretical.formula) rows.push(exRow('公式', `${r.theoretical.formula}（h = ${r.theoretical.h.toFixed(3)} m）`));
      if (Array.isArray(r.checks) && r.checks.length) rows.push(exRow('假设核对', r.checks.map((c) => `${c.ok ? '成立' : '不成立'}: ${c.text}`).join('；')));
      return rows;
    }
  }
}

function pickExplainKeyRows(rows) {
  const picked = new Set();
  rows.forEach((row, i) => { if (/判定/.test(row.k)) picked.add(i); });
  rows.forEach((row, i) => { if (picked.size < 4 && /偏差|误差|漂移/.test(row.k)) picked.add(i); });
  rows.forEach((row, i) => { if (picked.size < 4 && /理论|实测/.test(row.k)) picked.add(i); });
  rows.forEach((row, i) => { if (picked.size < 5) picked.add(i); });
  return [...picked].sort((a, b) => a - b).slice(0, 5).map((i) => rows[i]);
}

function explainViewModel(r) {
  const rows = explainRowsFor(r);
  return {
    supported: !!(r && r.supported),
    kind: r && r.kind ? r.kind : '',
    rows,
    keyRows: rows[0]?.primary ? rows.slice(0,5) : pickExplainKeyRows(rows),
    summary: String((r && r.summary) || ''),
    reason: String((r && r.reason) || ''),
  };
}

// 右栏解释区：只保留短状态、关键数值与操作；完整正文/误差对照同步到讲台。
function renderExplanation() {
  const r = agentExplain;
  const grp = $('explainGrp');
  grp.style.display = 'block';
  const vm = explainViewModel(r);
  const badge = $('explainBadge');
  badge.textContent = r?.illustrative ? '示意参数 · 未验证答案' : vm.supported ? '确定性计算' : '验证证据不足';
  badge.classList.toggle('given', !!vm.supported);
  const box = $('explainBody');
  box.innerHTML = '';
  if (!vm.supported) {
    const p = document.createElement('div');
    p.className = 'hint';
    p.style.color = 'var(--danger)';
    p.textContent = vm.reason;
    box.appendChild(p);
    const s = document.createElement('div');
    s.className = 'hint';
    s.textContent = vm.summary;
    box.appendChild(s);
    return;
  }
  if (vm.keyRows.length) {
    const grid = document.createElement('div');
    grid.className = 'ro-grid explain-key-grid';
    for (const row of vm.keyRows) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.style.gridColumn = '1/-1';
      const k = document.createElement('span');
      k.className = 'k';
      renderSubLineEl(k, row.k);
      const v = document.createElement('span');
      v.className = 'v' + (row.acc ? ' acc' : ' plain');
      renderSubLineEl(v, row.v);
      cell.append(k, v);
      grid.appendChild(cell);
    }
    box.appendChild(grid);
  }
  const sum = document.createElement('div');
  sum.className = 'hint';
  sum.style.marginTop = '7px';
  sum.textContent = vm.summary;
  box.appendChild(sum);
  const note = document.createElement('div');
  note.className = 'explain-compact-note';
  const h = document.createElement('div');
  h.className = 'hint';
  h.textContent = '完整推导与误差对照在下方讲解台宽排阅读';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'link-btn explain-open-podium';
  open.textContent = '讲台查看';
  open.onclick = () => openPodium();
  note.append(h, open);
  box.appendChild(note);
}

// ============ Agent / 自动化只读接口（白名单操作的编程入口，P1 复用） ============
window.MECH = {
  ready: () => appReady,
  doc: () => cloneDoc(doc),
  presetId: () => currentPresetId,
  entities: () => doc.entities.map((e) => ({ id: e.id, type: e.type, name: e.name, source: e.source })),
  selectedId: () => selectedId,
  select: (id, additive) => selectEntity(id, additive),
  addComponent: (type, overrides) => opAddComponent(type, overrides),
  updateEntity: (id, patch, label) => opUpdateEntity(id, patch, label || 'Agent 修改'),
  removeEntity: (id) => opRemoveEntity(id),
  duplicate: (id) => opDuplicate(id),
  play, pause: pauseToggle, step: stepOnce, resetSim,
  saveFile, openLibrary, closeLibrary, exportSceneFile,
  undo, redo,
  loadPreset: (id) => {
    applyDoc(getPreset(id), '载入预置', { presetId: id });
    flyPresetCamera(id);
    if (id === 'capacitorDeflectionLab' || id === 'particleCollisionLab' || id === 'magneticMirrorLab' || id === 'helicalMotionLab' || id === 'exbDriftLab' || id === 'velocitySelector' || id === 'massSpectrometer' || id === 'cyclotron' || id === 'rutherfordScatteringLab' || id === 'compoundPendulumLab' || id === 'leverTorqueLab' || id === 'massivePulleyAtwood' || id === 'gyroscopePrecession' || id === 'rollingInertiaRace' || id === 'rollRace' || id === 'turntableDrop' || id === 'torsionPendulum' || id === 'flywheelBrake') {
      setTrails(true);
      if (id === 'exbDriftLab') setVectors(true);   // 与 DOM dropdown 路径一致：漂移箭头/测量叠加层默认可见
      $('explainGrp').style.display = 'block';
      setCopilotSeg('direct');
    }
    if (rotationVizPlan && rotationVizPlan.active) {
      setRotVectors(true, { silent: true });
      curveAutoRotation = !curvesOn;
      setCurves(true);
      setCurveMode('rotation');
    }
  },
  // 重力用正数表示向下的模长（存 doc.gravity 为负）；越界抛错由调用方处理
  setG: (g) => {
    const v = Number(g);
    if (!Number.isFinite(v) || v <= 0 || v > 1e6) throw new Error('引力常数无效: ' + g);
    doc.G = v;
    rebuildAll();
    commitChange('设引力常数 G=' + v);
    return doc.G;
  },
  setGravity: (g) => {
    const v = Number(g);
    if (!Number.isFinite(v) || v < 0 || v > 50) throw new Error('重力值无效: ' + g);
    doc.gravity = v > 0 ? -v : v;
    rebuildAll();
    commitChange('设重力 ' + v);
    return doc.gravity;
  },
  setAgentMeta: ({ assumptions, corrections, origin }) => {
    doc.meta.source = 'agent';
    if (assumptions) doc.meta.assumptions = assumptions;
    if (corrections) doc.meta.corrections = corrections;
    if (origin) doc.meta.origin = origin;
    autosave();
    commitChange('记录 Agent 解析元数据');
    return cloneDoc(doc.meta);
  },
  state: () => ({ mode, paused, simT: runtime.simT, timeScale: effectiveTimeScale(), timeScaleBase: timeScale, autoBPT, bptEase: +_bptEase.toFixed(2), bptMsLeft: Math.max(0, _bptUntil - performance.now()) | 0, hitMsLeft: Math.max(0, _hitUntil - performance.now()) | 0, count: doc.entities.length, fixedH: FIXED_H }),
  teachState: () => teachState(),   // R6-033：教学讲解状态（p47/p48 断言用）
  cameraState: () => ({
    pos: viewport.camera.position.toArray(),
    target: viewport.controls.target.toArray(),
    followId: camFollowId,
    breathing: !!viewport._breathe,
    poseAnimating: !!viewport._poseAnim,
    userOverridden: viewport.isUserCamOverridden(),
  }),
  telemetry: (id) => runtime.telemetry(id || selectedId),
  stepOnce: () => stepOnce(),   // 诊断通道（p46 逐步采样用）
  accel: (id) => runtime.accels.get(id || selectedId) || null,
  collisions: () => [...runtime.collisions],
  agentState: () => ({
    hasPlan: !!agentPlan,    fixture: agentPlan ? agentPlan.fixture : null,
    gravity: agentPlan ? agentPlan.gravity : null,
    correctionCount: agentCorrections.length,
    entities: agentPlan ? agentPlan.entities.map((e) => ({ type: e.type, given: { ...e.given } })) : [],
    // Goal 七结构化解析字段清单（逐项可断言）
    questionType: agentPlan ? agentPlan.questionType : null,
    readiness: agentPlan ? (agentPlan.readiness || 'ready') : null,
    motion: agentPlan ? (agentPlan.motion || null) : null,
    motionNote: agentPlan ? (agentPlan.motionNote || null) : null,
    derived: agentPlan?.derived ? { ...agentPlan.derived } : null,
    goal: agentPlan ? agentPlan.goal : null,
    environment: agentPlan ? agentPlan.environment : null,
    anchorPoints: agentPlan ? [...agentPlan.anchorPoints] : [],
    keyPoints: agentPlan ? [...agentPlan.keyPoints] : [],
    observations: agentPlan ? [...agentPlan.observations] : [],
    unknowns: agentPlan ? [...agentPlan.unknowns] : [],
    uncertain: agentPlan ? [...agentPlan.uncertain] : [],
    assumptions: agentPlan ? [...agentPlan.assumptions] : [],
    confidence: agentPlan ? agentPlan.confidence : null,
    joint: agentPlan && agentPlan.joint ? { type: agentPlan.joint.type, from: agentPlan.joint.from, to: agentPlan.joint.to } : null,
    attaches: agentPlan ? agentPlan.attaches.map((a) => ({ ...a })) : [],
  }),
  agentOpsState: () => ({ ops: agentOps.map((o) => ({ ...o })) }),
  explainState: () => {
    if (!agentExplain) return null;
    const out = JSON.parse(JSON.stringify(agentExplain));
    const vm = explainViewModel(agentExplain);
    out._view = { rowCount: vm.rows.length, keyRowCount: vm.keyRows.length, rows: vm.rows.map((r) => ({ k: r.k, v: r.v })) };
    return out;
  },
  consState: () => ({
    live: runtime.systemTotals(),
    reports: runtime.collisionReports.map((r) => ({
      t: r.t, pBefore: r.pBefore, pAfter: r.pAfter, keBefore: r.keBefore, keAfter: r.keAfter, postVels: r.postVels,
    })),
  }),
  vectorState: () => ({ on: vectorsOn, ...viewport.arrowStats(), helical: viewport.helicalDecompositionStats(), exbDrift: viewport.exbDriftVizStats() }),
  selectionState: () => ({ ids: [...selectedIds], main: selectedId }),
  impactCount: () => (juice ? juice.state().rings : 0),
  juiceState: () => (juice ? juice.state() : null),
  setShake: (on) => { setShake(!!on); return juice ? juice.shakeOn : null; },
  get __juice() { return juice; },   // 诊断通道（同步直测 juice 机制用）
  // PL-50 帧预算仪表（p34-perf 断言通道）：分段分位摘要 + 原始样本
  perf: (win) => {
    const s = perfMon.summary(win || 600);
    return s ? { ...s, fps: Math.round(_fps), tier: qTier } : null;
  },
  perfSamples: (key, win) => perfMon.samples(key || 'frame', win || 1200),
  setQualityTier: (t) => { qTier = Math.max(0, Math.min(2, t | 0)); viewport.setQualityTier(qTier); return qTier; },
  qualityTier: () => qTier,
  lightingState: () => viewport.lightingState(),
  materialQualityState: () => materialQualityState(),
  materials: () => M,
  contactShadowState: () => viewport.contactShadowState(),
  setContactShadows: (on) => viewport.setContactShadowsEnabled(on),
  perfHud: (on) => setPerfHud(on == null ? !perfHudOn : !!on),
  // 层1 声音（p33 断言通道）：引擎状态含 voices 最近发声记录（strength/gain/timbre/pan）
  soundState: () => sound.state(),
  juiceState: () => (juice ? juice.state() : null),
  clearSoundLog: () => sound.clearLog(),
  // 离线渲染撞击样本（听感机器代理 + wav 导出，与实时同路径）
  renderSample: (timbre, j) => sound.renderSample(timbre, j),
  // 层2 运行中交互（p33 断言通道）
  grabState: () => {
    const g = runtime.grabState();
    return g ? { ...g, trailN: _ptrTrail.length, trailSpan: _ptrTrail.length > 1 ? +(_ptrTrail[_ptrTrail.length - 1].t - _ptrTrail[0].t).toFixed(3) : 0 } : null;
  },
  lastThrowState: () => lastThrow ? { vPtr: lastThrow.vPtr, vBody: lastThrow.vBody, vFinal: lastThrow.vFinal } : null,
  pinState: () => runtime.pinState(),
  togglePin: (id) => runtime.togglePin(id || selectedId),
  // 测试/证据建场通道：编辑态精确放置，返回实体对象本身（大量 p 系测试依赖实体引用而非 id 二次查找）
  spawn: (type, x = 0, y = 0.5, z = 0, overrides = {}) => {
    const id = opAddComponent(type, {
      ...overrides,
      transform: { pos: [x, y, z], rot: [0, 0, 0], ...(overrides.transform || {}) },
    });
    return id ? getEntity(doc, id) : null;
  },
  liveAdd: (type, overrides) => {
    // 运行态增量添加（PL-11）：直接建进现有世界，不重建不进 undo；重置即消
    const e = registry.createEntity(type, overrides || {});
    return runtime.addLive(e) ? e.id : null;
  },
  liveRemove: (id) => runtime.removeLive(id || selectedId),
  // 层4/5 断言通道
  setAutoBPT: (on) => { autoBPT = !!on; return autoBPT; },
  hoverState: () => viewport.hoverState(),
  setMuted: (m) => { sound.setMuted(!!m); setSound(!sound.muted); return sound.state().muted; },
  tensionState: () => ({ on: viewport.tensionsOn, ...viewport.tensionStats() }),
  forceState: () => ({ on: forcesOn, decompose: viewport.decompose, normals: runtime.contactNormals.size, ...viewport.forceArrowStats() }),
  springForceState: () => ({
    on: viewport.springsOn, ...viewport.springArrowStats(),
    springs: springForceItems.map((s) => ({ k: s.k, len: +s.len.toFixed(4), stretch: +s.stretch.toFixed(4), F: +s.F.toFixed(4), a: s.aName, b: s.bName })),
  }),
  jointVizState: () => ({ lines: viewport.jointVizCount() }),
  groups: () => doc.entities.map((e) => ({ id: e.id, name: e.name, group: e.group || null })),
  cameraTarget: () => viewport.controls.target.toArray(),
  scaleState: () => ({ step: gridStep, ...viewport.gridInfo(),
    text: document.getElementById('scaleReadout') ? document.getElementById('scaleReadout').textContent : '' }),
  ghostState: () => viewport.ghostState(),
  materialSwatchState: () => ({ ready: !!swatchPreviews, n: swatchPreviews ? Object.keys(swatchPreviews).length : 0 }),
  poseBlocked: (id, pos) => entityPoseBlocked(id || selectedId, pos),   // 挪动防穿模探针
  poseDepth: (id, pos) => entityPoseDepth(id || selectedId, pos),       // 深度口径探针（测试/调试）
  // AG-V 建场自查通道（p37 断言用）
  agentVerifyState: () => agentVerifyState,
  runAgentVerify: () => runAgentVerify(false),
  // R7-A 教学跃迁通道（p50 断言用）：教学状态/简报/变式/放映
  teachState: () => teachState(),
  teachBrief: () => briefFromPlan(agentPlan, doc),
  teachPace: (m) => paceFor(m),
  variantState: () => ({ base: !!variantBase, list: variantList.map((v) => v.id), now: _variantNow }),
  switchVariant: (idx) => switchVariantDoc(idx == null ? null : idx),
  projectorState: () => ({ on: projectorOn }),
  projectorRun: () => projectorRun(),
  strobeState: () => ({ on: strobeOn, ghosts: viewport.strobeCount() }),
  setStrobe: (on) => setStrobe(on),
  baselineState: () => ({ has: !!baselineRun, label: baselineRun ? baselineRun.label : null, lines: viewport.baselineTrailCount() }),
  poeState: () => poeState ? { id: poeState.id, pickedId: poeState.pickedId, revealed: poeState.revealed, correctId: poeState.correctId } : null,
  vecHudState: () => ({
    legendOn: $('vecLegend') ? $('vecLegend').classList.contains('on') : false,
    labels: $('vecHudLayer') ? [...$('vecHudLayer').children].filter((el) => el.style.display !== 'none').map((el) => el.textContent) : [],
  }),
  stepHoldState: () => ({ on: stepHoldMode, holding: _teachHolding }),
  // R7-B2/B3：自检自修通道（等收敛后回报告）+ 可注入故障（把 p49 首跑咬出的真问题
  // 做成可复现故障，验证「检出→修复→复检」闭环；仅测试用，不在 UI 暴露）
  selfCheck: async () => { await runAgentVerify(false); return agentVerifyState; },
  __injectFault: (name) => injectFault(name),
  localSupportState: () => localSupportResult&&localSupportResult.epoch===sceneEpoch&&localSupportResult.plan===agentPlan?{
    state:localSupportResult.state,detail:localSupportResult.detail,
    checkpointCount:lastGoodRampScene?.doc.entities.length??0}:null,
  stagedTrackState: () => stagedCanvas?.doc===doc ? {ids:{...stagedCanvas.ids},events:[...stagedCanvas.events],build:[...stagedCanvas.group],state:{...stagedCanvas.state},positions:Object.fromEntries(Object.entries(stagedCanvas.ids).map(([role,id])=>[role,runtime.binds.get(id)?.mesh?.position.toArray()])),diagnostics:{pxBefore:stagedCanvas.motion.pxBefore,pxAfter:stagedCanvas.motion.pxAfter,energyBefore:stagedCanvas.motion.energyBefore,energyAfter:stagedCanvas.motion.energyAfter,rapierPlate:stagedCanvas.spring?.contact??null}} : null,
  agentBusy: () => verifyBusy || agentPatchBusy || applyAgentBusy || !!stagedPending,   // 建场分批/自查探针/模型修订进行中，测试屏障用（O-004 补 applyAgentBusy：注释一直声称覆盖建场，实现漏了）
  agentPatchState: () => ({ rounds: agentPatchRounds, busy: agentPatchBusy, max: AGENT_PATCH_MAX,
    terminalReason: agentPatchTerminal?.plan===agentPlan&&agentPatchTerminal.epoch===sceneEpoch&&agentPatchTerminal.revision===docEditRevision ? agentPatchTerminal.reason : null }),
  agentPerfState: () => agentPerf.map(e=>({...e})),    // AG-V3 修订轮次（测试断言用）
  // O-004 场景纪元/令牌诊断（p60 竞态门禁断言用）：stale 计数>0 是「令牌真的拦截过」的实锤，
  // 没有它测试只能证明零延迟巧合下没出事
  sceneSyncState: () => ({ epoch: sceneEpoch, buildToken: activeBuildToken, verifyRunId: activeVerifyRunId, stale: { ...staleStats } }),
  preflightState: () => ({
    busy: preflightBusy,
    items: preflightItems.map((x) => ({ ...x })),
    last: preflightLast ? { ...preflightLast, items: preflightLast.items.map((x) => ({ ...x })) } : null,
  }),
  // O-004 竞态测试钩子（仅测试用）：给 vivid 建场注入真实毫秒延迟、给探针注入真实分块让帧——
  // webdriver 默认零延迟全同步只是节奏巧合，真实浏览器每个 await 都是竞态窗口
  __setRaceHooks: (h) => {
    if (!h || typeof h !== 'object') { raceTestHooks.vividDelayMs = null; raceTestHooks.probeChunk = null; raceTestHooks.probeDelayMs = null; }
    else {
      if ('vividDelayMs' in h) raceTestHooks.vividDelayMs = (h.vividDelayMs == null) ? null : Math.max(0, Number(h.vividDelayMs) || 0);
      if ('probeChunk' in h) raceTestHooks.probeChunk = (h.probeChunk == null) ? null : Math.max(1, Number(h.probeChunk) || 1);
      if ('probeDelayMs' in h) raceTestHooks.probeDelayMs = (h.probeDelayMs == null) ? null : Math.max(0, Number(h.probeDelayMs) || 0);
    }
    return { ...raceTestHooks };
  },
  __recDump: () => runtime.recording && runtime.recording.points.map((p) => +p.pos[0].toFixed(4)),   // TEMP-DEBUG
  lastSeriesInfo: () => lastSeries && { n: lastSeries.points.length, entityName: lastSeries.entityName, label: lastSeries.label },   // DE-1
  // 放置防穿模测试探针：已存在实体按其 type/params/位姿重建假想体，返回当前穿透深度（0=不嵌）

  sensorState: (id) => runtime.sensorReadings.get(id) || null,
  __rollDbg: () => runtime._rollLast || null,
  get __vp() { return viewport; },   // 诊断通道（非 Agent 白名单，实时引用）
  get __rt() { return runtime; },    // 诊断通道（非 Agent 白名单，实时引用）
  cameraPos: () => viewport.camera.position.toArray(),
  forceDecompose: (id) => {
    // 斜面场景支持力/摩擦力数值（理论对照：N=mg·cosθ, f=μN 或实测差分）
    const b = runtime.binds.get(id || selectedId);
    const ramp = doc.entities.find((e) => e.type === 'ramp');
    if (!b || !b.body || !ramp) return null;
    const th = Math.atan2(ramp.params.height, ramp.params.length);
    const m = b.body.mass();
    const c = slopeContactEstimate(simpleSlopeBox(doc.entities),id || selectedId) || [0, 0, 0];
    const nrm = [Math.sin(th), Math.cos(th), 0];
    const dot = c[0] * nrm[0] + c[1] * nrm[1] + c[2] * nrm[2];
    const N = [dot * nrm[0], dot * nrm[1], dot * nrm[2]];
    const f = [c[0] - N[0], c[1] - N[1], c[2] - N[2]];
    const gMag = Math.abs(doc.gravity ?? -9.81);            // PAR-1：理论值随场景重力卡
    return {
      thetaDeg: +(th * 180 / Math.PI).toFixed(2),
      N: { measured: +Math.hypot(...N).toFixed(4), theory: +(m * gMag * Math.cos(th)).toFixed(4) },
      f: { measured: +Math.hypot(...f).toFixed(4), muEff: +(Math.hypot(...f) / Math.max(dot, 1e-9)).toFixed(4) },
      gravity: +(m * gMag).toFixed(4),
      contactMag: +Math.hypot(c[0], c[1], c[2]).toFixed(4),
    };
  },
  rotationVisualState: () => {
    const st = computeRotationVisualState();
    return {
      active: !!(st && st.active), enabled: rotVecOn, kind: rotationVizPlan && rotationVizPlan.kind,
      label: rotationVizPlan && rotationVizPlan.label,
      targets: st && st.targets ? st.targets.map((t) => ({
        key: t.key, label: t.label, torqueMode: t.torqueMode, torqueAvailable: t.torqueAvailable,
        torqueHonesty: t.torqueHonesty, angularMomentumReference: t.angularMomentumReference,
        leverArms: t.leverArms.map((a) => ({ entityId: a.entityId, length: a.length })),
        omega: t.omega, L: t.angularMomentumMagnitude, keRot: t.keRot, torqueMagnitude: t.torqueMagnitude,
      })) : [],
      items: rotationVisualItems,
      viewport: viewport.rotationVizStats(),
    };
  },
  setRotationVectors: (on) => { setRotVectors(!!on); return rotVecOn; },
  curveState: () => ({
    on: curvesOn, mode: curveMode, samples: curveData.t.length, entities: [...curveData.byId.keys()],
    recoil: recoilCurve.active ? {samples:recoilCurve.rows.length, release:recoilCurve.release,
      first:recoilCurve.rows.length?{...recoilCurve.rows[0]}:null,last:recoilCurve.rows.length?{...recoilCurve.rows.at(-1)}:null} : null,
    rotationKeys: [...curveData.rot.keys()],
    rotation: curveMode === 'rotation' && curveData.rot.size
      ? [...curveData.rot.values()].map((sr) => ({
        key: sr.key, name: sr.name, torqueMode: sr.torqueMode, torqueLabel: sr.torqueLabel,
        samples: sr.omega.length,
        omega0: sr.omega[0] || 0, omega1: sr.omega[sr.omega.length - 1] || 0,
        angle0: sr.angle[0] || 0, angle1: sr.angle[sr.angle.length - 1] || 0,
        L1: sr.L[sr.L.length - 1] || 0, keRot1: sr.keRot[sr.keRot.length - 1] || 0,
        torque0: sr.torque[0], torquePeak: Math.max(0, ...sr.torque.map((x) => (Number.isFinite(x) ? Math.abs(x) : 0))), torque1: sr.torque[sr.torque.length - 1],
      }))
      : [],
    energy: curveMode === 'energy' && curveData.ke.length
      ? { ke: +curveData.ke[curveData.ke.length - 1].toFixed(4), pe: +curveData.pe[curveData.pe.length - 1].toFixed(4),
          e0: +curveData.ke[0].toFixed(4) + +curveData.pe[0].toFixed(4),
          e1: +(curveData.ke[curveData.ke.length - 1] + curveData.pe[curveData.pe.length - 1]).toFixed(4) }
      : null,
  }),
  frameState: () => ({ recording: runtime.recFrames, frames: runtime.frames.length, replaying }),
  setFieldLines: (on) => setFieldLines(!!on),
  setEquipotential: (on) => setEquipotential(!!on),
  emInstrumentationState: () => {
    const a = analyzeElectricFieldInstrumentation(doc);
    return {
      fieldLines: {
        requested: fieldLinesOn,
        eligible: a.fieldLinesEligible,
        active: fieldLinesOn && a.fieldLinesEligible && !hasPointChargePair(),
        disabled: $('btnFieldLines')?.disabled ?? null,
        title: $('btnFieldLines')?.title || '',
      },
      equipotential: {
        requested: equipotentialOn,
        eligible: a.equipotentialEligible,
        active: equipotentialOn && a.equipotentialEligible,
        disabled: $('btnEquipotential')?.disabled ?? null,
        blockers: [...a.equipotentialBlockers],
        title: $('btnEquipotential')?.title || '',
      },
      applicability: {
        electricCount: a.electricCount,
        activeCount: a.activeCount,
        staticUniformCount: a.staticUniformCount,
        timeVaryingCount: a.timeVaryingCount,
        malformedCount: a.malformedCount,
        notes: [...a.notes],
      },
      plan: emFieldPlan ? {
        stats: { ...emFieldPlan.stats },
        approximations: [...emFieldPlan.approximations],
        time: emFieldPlan.time,
      } : null,
      viewport: viewport.electricFieldInstrumentationStats(),
      cyclotron: cyclotronInstrLatest ? {
        sampleCount: cyclotronInstrLatest.sampleCount,
        measurementIssues: [...cyclotronInstrLatest.measurement.measurementIssues],
        readout: cyclotronInstrLatest.readout,
      } : null,
      hudText: $('emInstrumentHud')?.textContent || '',
      hudVisible: !!$('emInstrumentHud')?.classList.contains('on'),
    };
  },
  trailState: () => ({ on: trailsOn, lines: viewport.trailStats(), points: [...runtime.trails.values()].map((a) => a.length) }),
  trailsDump: () => [...runtime.trails.entries()].map(([id, pts]) => ({ id, pts: pts.map((p) => [...p]) })),
  agentImageState: () => ({
    hasImage: !!agentImageDataUrl,
    hasCrop: !!agentCrop,
    crop: agentCrop ? { ...agentCrop } : null,
    src: agentImageCanvas ? { w: agentImageCanvas.width, h: agentImageCanvas.height } : null,
  }),
  loadFixture: (name) => loadFixtureData(name || 'incline'),
  loadParse: (obj) => (obj && typeof obj === 'object') ? adoptParse(obj, '已载入外部解析结果（回归用，走生产 normalizeParse 路径）') : null,
  // R7：混合语义回归通道——fixture 走文字通道语义（不清场景，matchOverrides 复用既有实体），
  // p16/p18 的混合复用验收在 R6-F5（示例=独立成题）后需要它保持可测
  loadParseMixed: (obj) => (obj && typeof obj === 'object') ? adoptParse(obj, '已载入解析结果（混合语义，复用既有实体）', false) : null,
  // R8-V 诊断通道：取景包围盒取证（focusScene 垃圾盒定位用，D5 黑屏排查）
  __sceneBoxes: () => {
    const out = [];
    const box = new THREE.Box3();
    for (const m of viewport.scene.children) {
      if (!m.userData || !m.userData.entityId || !m.visible) continue;
      box.setFromObject(m);
      out.push({
        eid: m.userData.entityId, kind: m.type,
        pos: [+m.position.x.toFixed(2), +m.position.y.toFixed(2), +m.position.z.toFixed(2)],
        min: [+box.min.x.toFixed(2), +box.min.y.toFixed(2), +box.min.z.toFixed(2)],
        max: [+box.max.x.toFixed(2), +box.max.y.toFixed(2), +box.max.z.toFixed(2)],
        children: m.children.length,
      });
    }
    return out;
  },
  astroState: () => astroWithDrift(),
  rotationState: () => rotationWithDrift(),
  atwoodState: () => atwoodInfo(),
  setCinemaMode: (on) => setCinemaMode(on),
  // O-003 版面断言通道（p58）：安全区单真源 + 讲台/右栏状态
  stageVisibleRect: () => stageVisibleRect(),
  layoutState: () => ({
    podium: podiumState,
    copilotSeg: ($('agentWrap') && $('agentWrap').dataset.seg) || '',
    podiumHasContent: ($('podium') && $('podium').dataset.hasContent === '1') || false,
    podiumAllocPx: (() => { const p = $('podium'); if (!p || getComputedStyle(p).display === 'none') return 0; return +p.getBoundingClientRect().height.toFixed(1); })(),
    rightW: $('right') ? +$('right').getBoundingClientRect().width.toFixed(1) : 0,
    rightAllocPx: (() => { const v = getComputedStyle(document.documentElement).getPropertyValue('--right-alloc').trim(); return parseFloat(v) || 0; })(),
    foldedGrps: [...document.querySelectorAll('#agentWrap .grp.grp-folded')].map((g) => g.id),
  }),
  podiumSet: (st) => {   // 'open' | 'folded' | 'hidden'（测试/调试通道）
    if (st === 'hidden') closePodium();
    else if (st === 'folded') setPodiumFolded(true);
    else { podiumClosedByUser = false; applyPodiumState('open'); }
    return podiumState;
  },
  podiumSync: () => { syncPodium(); return podiumState; },
  // U-02 公式排版探针：把任意公式串按生产路径渲染进讲台公式带末位（测试用），返回元素是否存在
  renderFormulaProbe: (expr) => {
    const body = $('podiumBody');
    if (!body) return false;
    let band = body.querySelector('.pd-fx-band');
    if (!band) { band = document.createElement('div'); band.className = 'pd-fx-band'; body.prepend(band); }
    let probe = band.querySelector('.pd-fx-probe');
    if (!probe) {
      probe = document.createElement('span');
      probe.className = 'pd-fx pd-fx-probe';
      band.appendChild(probe);
    }
    probe.textContent = '';
    appendFormulaNodes(probe, parseFormulaNodes(String(expr || '')));
    return true;
  },
  clearFormulaProbe: () => {
    const probe = document.querySelector('.pd-fx-probe');
    if (!probe) return false;
    probe.remove();
    syncPodium();
    return true;
  },
  // v12 数学排版几何探针：同一生产 DOM 路径下检查结构脚本位移、字号比例与分式横线。
  formulaTypographyProbe: (expr) => {
    const src = String(expr || 'v₀² E/B');
    if (!window.MECH.renderFormulaProbe(src)) return null;
    const probe = document.querySelector('.pd-fx-probe');
    if (!probe) return null;
    // 讲台隐藏时 getBoundingClientRect 全 0。探针仍走同一生产节点/类与字体，
    // 仅在测量瞬间移到一个屏幕外 fixed 宿主，测完原样插回，不改变讲台状态。
    const probeParent = probe.parentNode;
    const probeNext = probe.nextSibling;
    const probeCss = probe.style.cssText;
    const needsOffscreenMeasure = probe.getBoundingClientRect().width === 0 && probe.getBoundingClientRect().height === 0;
    if (needsOffscreenMeasure) {
      document.body.appendChild(probe);
      probe.style.cssText = probeCss + ';position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none';
    }
    const restoreProbeHost = () => {
      if (!needsOffscreenMeasure) return;
      if (probeParent) probeParent.insertBefore(probe, probeNext);
      probe.style.cssText = probeCss;
    };
    const rectOf = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    };
    let ref = null;
    for (const n of probe.childNodes) {
      if (n.nodeType === 3 && n.textContent.trim()) { ref = n; break; }
      if (n.nodeType === 1 && n.tagName !== 'SUB' && n.tagName !== 'SUP' && n.textContent.trim()) { ref = n; break; }
    }
    let refBox = null;
    if (ref) {
      const range = document.createRange();
      range.selectNodeContents(ref);
      const rr = range.getBoundingClientRect();
      refBox = { left: rr.left, right: rr.right, top: rr.top, bottom: rr.bottom, width: rr.width, height: rr.height, cx: rr.left + rr.width / 2, cy: rr.top + rr.height / 2 };
    }
    const sub = probe.querySelector('sub');
    const sup = probe.querySelector('sup');
    const frac = probe.querySelector('.fm-frac');
    const num = frac && frac.querySelector('.fm-num');
    const den = frac && frac.querySelector('.fm-den');
    const subBox = rectOf(sub), supBox = rectOf(sup), numBox = rectOf(num), denBox = rectOf(den);
    const probeFont = parseFloat(getComputedStyle(probe).fontSize) || 0;
    const subFont = sub ? parseFloat(getComputedStyle(sub).fontSize) : 0;
    const supFont = sup ? parseFloat(getComputedStyle(sup).fontSize) : 0;
    const numStyle = num ? getComputedStyle(num) : null;
    const result = {
      ok: true,
      text: probe.textContent,
      counts: {
        sub: probe.querySelectorAll('sub').length,
        sup: probe.querySelectorAll('sup').length,
        frac: probe.querySelectorAll('.fm-frac').length,
        sqrt: probe.querySelectorAll('.fm-sqrt').length,
      },
      sub: subBox && refBox ? {
        fontRatio: +(subFont / Math.max(1e-6, probeFont)).toFixed(3),
        centerDeltaY: +(subBox.cy - refBox.cy).toFixed(2),
        rightOfBaseStart: +(subBox.left - refBox.left).toFixed(2),
      } : null,
      sup: supBox && refBox ? {
        fontRatio: +(supFont / Math.max(1e-6, probeFont)).toFixed(3),
        centerDeltaY: +(supBox.cy - refBox.cy).toFixed(2),
        rightOfBaseStart: +(supBox.left - refBox.left).toFixed(2),
      } : null,
      frac: frac && numBox && denBox ? {
        ruleWidth: numStyle ? parseFloat(numStyle.borderBottomWidth) : 0,
        numeratorWidth: +numBox.width.toFixed(2),
        denominatorWidth: +denBox.width.toFixed(2),
        numAboveDen: +(denBox.top - numBox.bottom).toFixed(2),
        fractionHeight: +frac.getBoundingClientRect().height.toFixed(2),
      } : null,
    };
    restoreProbeHost();
    return result;
  },
  // v12 canvas 数学排版探针：真实 Canvas2D 执行 recorder/sprite 共用路径，返回 AST、缩放与像素横线证据。
  canvasMathProbe: (expr) => {
    const src = String(expr || 'v₀² E/B');
    const cv = document.createElement('canvas');
    cv.width = 420; cv.height = 150;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const drawn = drawMathTextFit(ctx, src, 18, 82, {
      fontSize: 28,
      minFontSize: 20,
      maxWidth: 380,
      family: 'ui-monospace, SFMono-Regular, Consolas, "Microsoft YaHei", monospace',
      color: '#ffffff',
      valign: 'middle',
    });
    const countNodes = (nodes, acc = { sub: 0, sup: 0, frac: 0, sqrt: 0 }) => {
      for (const n of nodes || []) {
        if (n.t === 'sub') acc.sub++;
        else if (n.t === 'sup') acc.sup++;
        else if (n.t === 'frac') acc.frac++;
        else if (n.t === 'sqrt') acc.sqrt++;
        countNodes(n.num || [], acc);
        countNodes(n.den || [], acc);
        countNodes(n.children || [], acc);
      }
      return acc;
    };
    const img = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let ink = 0, bestRun = 0, bestRunRow = -1;
    for (let y = 0; y < cv.height; y++) {
      let run = 0;
      for (let x = 0; x < cv.width; x++) {
        const on = img[(y * cv.width + x) * 4 + 3] > 12;
        if (on) {
          ink++;
          run++;
          if (run > bestRun) { bestRun = run; bestRunRow = y; }
        } else run = 0;
      }
    }
    return {
      width: +drawn.width.toFixed(2), drawnWidth: +drawn.drawnWidth.toFixed(2), fontSize: +drawn.fontSize.toFixed(2), scaleX: +drawn.scaleX.toFixed(3),
      counts: countNodes(drawn.nodes),
      inkPixels: ink,
      longestContinuousInkRun: bestRun,
      longestContinuousInkRow: bestRunRow,
    };
  },
  dbg: () => ({
    joints: runtime.world ? runtime.world.impulseJoints.len() : -1, epoch: runtime.epoch,
    jointFailures: [...runtime.jointFailures],
    bodies: [...runtime.binds.entries()].map(([id, b]) => ({
      id, name: b.entity.name,
      pos: b.body ? b.body.translation() : null,
      rot: b.body ? b.body.rotation() : null,
      w: b.body ? b.body.angvel() : null,
    })),
  }),
  tutorRenderProbe: (question, answer) => {   // p58：以生产 renderTutorReply 路径注入确定性结构化 turn（不访问外部 LLM）
    renderTutorReply(String(question || ''), answer || {}, [], []);
    return tutorHistory.length;
  },
  tutorState: () => ({
    turns: tutorHistory.length,
    busy: tutorBusy,
    history: tutorHistory.map((t) => ({ q: t.q, a: t.a, steps: t.steps, formula: t.formula, acts: t.actNotes, hasCallout: !!t.callout })),
  }),
  // 物理自检：UI 同路径构造斜面场景，同步步进 5s，验证真实演化（非预录）
  selftest() {
    const prev = cloneDoc(doc);
    try {
      applyDocQuiet(getPreset('incline'));
      const ball = doc.entities.find((x) => x.type === 'sphere');
      const y0 = runtime.telemetry(ball.id).height;
      for (let i = 0; i < 600; i++) runtime.stepOnce();   // 5s 模拟
      const t = runtime.telemetry(ball.id);
      const dropped = y0 - t.height > 0.5;                // 高度显著下降
      const moved = t.pos[0] > 0.8;                       // 已离开斜坡（坡底在 x=0.8）
      const hadSpeed = t.speed > 0.5;
      const physicsRan = runtime.simT >= 5 - 1e-6;
      return {
        pass: dropped && moved && hadSpeed && physicsRan,
        checks: { dropped, moved, hadSpeed, physicsRan },
        y0, final: t,
      };
    } finally {
      applyDocQuiet(prev);
    }
  },
};

function applyDocQuiet(d) {   // 内部切换，不进历史（自检用）
  bumpSceneEpoch();   // O-004：整文档替换即换代（自检同步执行，但令牌语义不例外）
  doc = d;
  applyEmVisualizationPrefs();
  rebuildAll();
}

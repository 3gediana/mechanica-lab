// em-time-field.js — 时间依赖电磁场的唯一机读 schema/波形求值纯函数层。
// 设计冻结：params.vector 仍是「峰值/参考场向量」；time.amplitude+time.direction
// 是同一向量的分解表达（parse-schema 严格校验一致），time 只额外提供标量波形
// w(t)∈[-1,1]。runtime 每个子步按真实时间求 w(t) 后乘 vector——静态场无 time
// 键时完全走旧路径，行为零回归。
export const TIME_FIELD_WAVEFORMS = Object.freeze(['sine', 'square']);
export const TIME_FIELD_LIMITS = Object.freeze({
  angularFrequencyMax: 1e5,     // rad/s；教学缩放上限，防数值/输入失控
  frequencyHzMax: 1e5 / (2 * Math.PI),
  phaseMax: 1e6,
});

function finiteNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
export function timeVec3(v) {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const a = v.map((x) => Number(x));
  return a.every(Number.isFinite) ? a : null;
}
function normalizeWaveform(v) {
  const s = String(v ?? 'sine').trim().toLowerCase();
  if (s === 'sin' || s === 'sinusoid' || s === 'sinusoidal' || s === 'sine') return 'sine';
  if (s === 'square' || s === 'squarewave' || s === 'square-wave' || s === '方波') return 'square';
  if (s === '正弦' || s === '正弦波') return 'sine';
  return null;
}

// normalizeTimeFieldSpec(raw, cap) → { spec, errors }。
// cap 与场类型单位一致（electric V/m / magnetic T）。频率与角频率允许任写其一；
// 若两者都写，必须自洽（0.1% 容差），否则拒绝，防止 Agent 双权威输入。
export function normalizeTimeFieldSpec(raw, cap = Infinity) {
  if (raw == null) return { spec: null, errors: [] };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { spec: null, errors: ['time 必须是对象（waveform/frequencyHz或angularFrequency/phase/amplitude/direction）'] };
  }
  const errors = [];
  const waveform = normalizeWaveform(raw.waveform);
  if (!waveform) errors.push(`time.waveform 必须是 sine|square，实际 ${String(raw.waveform)}`);

  const fIn = finiteNumber(raw.frequencyHz ?? raw.frequency ?? raw.frequency_hz);
  const wIn = finiteNumber(raw.angularFrequency ?? raw.omega ?? raw.omegaRad ?? raw.omegaRadPerSec);
  let omega = null;
  if (fIn == null && wIn == null) {
    errors.push('time 必须给 frequencyHz 或 angularFrequency');
  } else {
    if (fIn != null && !(fIn > 0 && fIn <= TIME_FIELD_LIMITS.frequencyHzMax)) errors.push(`time.frequencyHz 必须在 0~${TIME_FIELD_LIMITS.frequencyHzMax}Hz 内`);
    if (wIn != null && !(wIn > 0 && wIn <= TIME_FIELD_LIMITS.angularFrequencyMax)) errors.push(`time.angularFrequency 必须在 0~${TIME_FIELD_LIMITS.angularFrequencyMax}rad/s 内`);
    const wf = fIn != null && fIn > 0 ? 2 * Math.PI * fIn : null;
    if (wf != null && wIn != null && wIn > 0) {
      const rel = Math.abs(wf - wIn) / Math.max(wf, wIn);
      if (rel > 1e-3) errors.push(`time.frequencyHz 与 angularFrequency 不自洽（2πf=${wf}，ω=${wIn}）`);
      else omega = (wf + wIn) / 2;
    } else omega = wf ?? wIn;
  }

  let phase = finiteNumber(raw.phase ?? raw.phaseRad ?? raw.phaseRadians);
  if (phase == null) phase = 0;
  if (!Number.isFinite(phase) || Math.abs(phase) > TIME_FIELD_LIMITS.phaseMax) errors.push('time.phase 必须是有限弧度值');

  const amplitude = finiteNumber(raw.amplitude ?? raw.amp);
  if (amplitude == null || !(amplitude > 0)) errors.push('time.amplitude 必须是正有限 number（峰值场强）');
  else if (amplitude > cap) errors.push(`time.amplitude 超过场强上限 ${cap}`);

  const d0 = timeVec3(raw.direction);
  let direction = null;
  if (!d0) errors.push('time.direction 必须是三维有限非零向量');
  else {
    const n = Math.hypot(d0[0], d0[1], d0[2]);
    if (!(n > 1e-12)) errors.push('time.direction 不能是零向量');
    else direction = [d0[0] / n, d0[1] / n, d0[2] / n];
  }
  if (errors.length) return { spec: null, errors };
  const spec = {
    schema: 1,
    waveform,
    frequencyHz: omega / (2 * Math.PI),
    angularFrequency: omega,
    phase,
    amplitude,
    direction,
  };
  return { spec, errors };
}

export function timeFieldPeakVector(spec) {
  if (!spec) return null;
  return [
    spec.direction[0] * spec.amplitude,
    spec.direction[1] * spec.amplitude,
    spec.direction[2] * spec.amplitude,
  ];
}

// w(t)：sine=sin(ωt+φ)；square=sign(sin(ωt+φ))（过零瞬间按 +1，测度零不影响积分）。
// canonical normalize 输出总带 angularFrequency；runtime 直喂文档允许只给 frequencyHz，
// 仍按同一物理源换算，避免绕过 parse/registry 时静默退成静态场。
export function timeFieldScalar(spec, time) {
  if (!spec) return 1;
  const omega = Number.isFinite(spec.angularFrequency)
    ? spec.angularFrequency
    : (Number.isFinite(spec.frequencyHz) ? 2 * Math.PI * spec.frequencyHz : NaN);
  if (!Number.isFinite(omega)) return 1;
  const x = omega * (Number.isFinite(time) ? time : 0) + (spec.phase || 0);
  const s = Math.sin(x);
  if (spec.waveform === 'square') return s >= 0 ? 1 : -1;
  return s;
}

export function validRuntimeTimeSpec(spec) {
  const omega = spec && (Number.isFinite(spec.angularFrequency)
    ? spec.angularFrequency
    : (Number.isFinite(spec.frequencyHz) ? 2 * Math.PI * spec.frequencyHz : NaN));
  return !!(spec && TIME_FIELD_WAVEFORMS.includes(spec.waveform)
    && Number.isFinite(omega) && omega > 0
    && Number.isFinite(spec.phase)
    && Number.isFinite(spec.amplitude) && spec.amplitude > 0
    && Array.isArray(spec.direction) && spec.direction.length === 3
    && spec.direction.every((x) => Number.isFinite(x)));
}

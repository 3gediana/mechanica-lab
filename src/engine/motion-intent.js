// 物理条件与显示参数分开。推导量不写回 given，修改输入时由同一函数重算。
const description = p => [p.questionType, p.goal, p.environment, ...p.keyPoints, ...p.observations].join(' ');
const positive = x => Number.isFinite(x) && x > 0;
const fail = reason => ({ reason });
const round = x => +x.toFixed(3);

export function solveSlope(plan) {
  const ramps = plan.entities.filter(e => e.type === 'ramp');
  const balls = plan.entities.filter(e => e.type === 'sphere' && !e.given.fixed);
  const ramp = ramps[0], ball = balls[0], flight = plan.flight || {};
  if (ramps.length !== 1 || balls.length !== 1 || plan.entities.length !== 2 || plan.attaches.length || plan.joint || ball.given.force || ball.physics || ramp.given.position)
    return fail('落坡模型需要一个质点和一块直斜面，暂不支持额外约束或外力');
  const deg = ramp.given.angleDeg, g = plan.gravity;
  if (!(deg > 0 && deg < 90 && positive(g))) return fail('请补充斜面倾角和重力加速度');
  const rad = deg * Math.PI / 180;
  let sin = flight.sin ?? Math.sin(rad), cos = flight.cos ?? Math.cos(rad);
  if (!positive(sin) || !positive(cos) || Math.abs(Math.hypot(sin, cos) - 1) > 0.01 || Math.abs(Math.atan2(sin, cos) - rad) > 0.0025)
    return fail('题面三角函数值与倾角不一致，请核对角度');
  const norm = Math.hypot(sin, cos);
  sin /= norm; cos /= norm;
  const v = ball.given.velocity;
  if (v && (Math.abs(v[2]) > 1e-8 || (flight.horizontal && Math.abs(v[1]) > 1e-8))) return fail('请核对初速度方向，当前仅支持沿坡向的二维抛射');
  if (!v && !(flight.horizontal && positive(flight.time))) return fail('请给出初速度，或水平抛出后落回同一斜面的飞行时间');
  // d(t) = (vx sinθ + vy cosθ)t − g cosθ t²/2，第二个零点是回落时刻。
  const vx = v ? v[0] : g * flight.time * cos / (2 * sin), vy = v?.[1] ?? 0;
  const t = 2 * (vx * sin / cos + vy) / g;
  if (!(vx > 0 && vx <= 200 && t >= 0.1 && t <= 14)) return fail('无法在当前仿真范围内形成离坡、回落过程，请核对方向与单位');
  if (flight.time != null && (!positive(flight.time) || Math.abs(t - flight.time) > 0.01 * t)) return fail('给定飞行时间与初速度、重力或倾角矛盾');
  const x = vx * t, distance = x / cos;
  const length = ramp.given.length ?? (ramp.given.height != null ? ramp.given.height / sin : distance * 1.08);
  if (length + 1e-6 < distance || length > 250 || (ramp.given.height != null && Math.abs(length * sin - ramp.given.height) > 0.01)) return fail('斜面尺寸与推导落点不相容或超出场景范围，请核对坡长和高度');
  return { launchSpeed: vx, vy, sin, cos, horizontalRange: x, slopeDistance: distance,
    maxNormalDistance: g * cos * t * t / 8, maxDistanceTime: t / 2, impactTime: t, length };
}

export function prepareMotion(plan, raw = {}) {
  const text = description(plan);
  // Recognize the diagram task by its physics, not the parser's render template.
  const curve = /曲线(?:路径|轨迹|轨道|运动)|波(?:形|浪)(?:形)?轨道/.test(text);
  const gainsEnergy = /动能(?:一直|持续|不断|始终)增加/.test(text);
  const asksForceDirection = /判断|选(?:出|择|项|哪)|哪个图|可能方向/.test(plan.goal)
    && /合力(?:的)?(?:方向|箭头)|合力[^。；]{0,8}方向/.test(plan.goal);
  if (curve && gainsEnergy && asksForceDirection) {
    // A horizontal launch or the mere presence of a flat floor is not a horizontal path.
    const horizontal = /水平(?:地面|平面|面)(?:上|内)(?:的)?(?:[^。；，, ]{0,8})?(?:轨道|路径|轨迹|运动)|沿水平(?:地面|平面|面)[^。；，, ]{0,8}(?:轨道|路径|轨迹)|俯视(?:图|平面)/.test(text);
    const vertical = /竖直(?:平面|面)(?:内|上)|竖直(?:回环|环形|圆环|轨道)|沿[^。；，, ]{0,12}(?:曲面|斜坡|斜面)(?:下滑|上滑)/.test(text);
    if (horizontal && !vertical) {
      plan.unsupportedAutoBuild = '这是水平面上的曲线合力方向题，不能用竖直波浪路面或曲面代替。动能增加时，合力切向分量沿速度方向，法向分量指向曲率中心；请据原图判断，不需补造数值';
      plan.qualitativeKind = 'horizontal-curve-force';
      return;
    }
    if (!vertical || horizontal) {
      plan.unsupportedAutoBuild = '曲线合力方向判断题的运动平面尚未确认。请据原图核对轨迹位于水平面内还是竖直面内；暂不采用解析的场景模板';
      return;
    }
  }
  const boxes = plan.entities.filter(e => e.type === 'box' && !e.given.fixed);
  const hasRamp = plan.entities.some(e => e.type === 'ramp');
  const projectile = /平抛|斜抛|水平(?:方向)?(?:飞出|抛出)|抛体/.test(text) || raw.motion === 'projectile';
  if (raw.motion === 'projectileToSlope' || (projectile && hasRamp && /斜面|斜坡/.test(text))) {
    plan.motion = 'projectileToSlope';
    const f = raw.flight || {};
    plan.flight = { horizontal: f.horizontal === true || /平抛|水平(?:方向)?(?:飞出|抛出)/.test(text) };
    for (const k of ['time', 'sin', 'cos']) if (f[k] != null) plan.flight[k] = Number.isFinite(f[k]) ? f[k] : 0;
    refreshMotion(plan);
  } else if (projectile && !hasRamp && !plan.attaches.length && plan.entities.filter(e => e.type === 'sphere').length === 1) {
    plan.motion = 'projectile';
    if (!plan.entities.find(e => e.type === 'sphere').given.velocity?.some(x => Math.abs(x) > 1e-8)) plan.unsupportedAutoBuild = '抛体缺少非零初速度，请补充初始条件';
  } else if (raw.motion === 'slidingPair' || (boxes.length === 2 && /板块|木板|长板/.test(text) && /滑动|滑出|滑离|相对运动|离开/.test(text))) {
    // 外力驱动的板块保留原来的分阶段解，复合装置不套双体模板。
    if (boxes.some(e => e.given.force) || plan.entities.some(e => !['box','ground'].includes(e.type))) return;
    const plank = boxes.find(e => /板|plank/i.test(e.name)) || boxes.find(e => e.given.length && !e.given.velocity);
    if (boxes.length !== 2 || !plank || plan.attaches.length || plan.joint || plan.entities.length !== boxes.length + Number(plan.entities.some(e => e.type === 'ground'))) {
      plan.unsupportedAutoBuild = '板块相对滑动需要明确的自由长板和板上滑块'; return;
    }
    plan.motion = 'slidingPair';
    plan.sliding = { plank: plan.entities.indexOf(plank), exit: /滑出|离开|滑离|滑落|脱离/.test(text) };
    if (plan.symbolic) {
      plan.readiness = 'schematic';
      plan.sceneDefaults = { plankMass: 4, blockMass: 1, plankLength: 2.4, blockSize: 0.22, frictionForce: 0.6, launchSpeed: 3 };
      // 纯字母题中模型自行填入的数值无来源，不参与题给对账。
      for (const e of boxes) e.given = {};
    }
    refreshMotion(plan);
  } else if (/定性/.test(plan.goal) && !/(?:求|计算|算出|给出).{0,8}(?:数值|大小|周期|功的值)/.test(plan.goal)
      && /单摆/.test(text) && /行星/.test(text) && /(?:引力|重力)做功/.test(text)
      && /(?:做功|表面\s*g).{0,8}(?:更小|较小|减小)|W_\w+\s*<\s*W_\w+/i.test(text)
      && /弹性绳|绳.{0,8}(?:拉力|张力).{0,5}(?:伸缩|伸长)/.test(text)
      && /周期/.test(text) && /可能.{0,8}(?:长|增大).{0,12}(?:短|减小)/.test(text)) {
    plan.unsupportedAutoBuild = '这是定性比较，不需要补数值。对长度与释放角不变的摆，下降高度相同，重力做功 W=mgΔh；在表面重力较弱的行星上，做功较小。换用略有弹性的绳，较强重力倾向缩短小角摆的周期，较大张力拉长绳则倾向延长周期；哪种作用更强取决于伸长量。不能用一个固定长度的数值场景代表这些情形';
  } else if (plan.symbolic && hasRamp && plan.attaches.some(a => a.type === 'spring')
      && /摩擦(?:可忽略|忽略不计)|无摩擦/.test(text)
      && /x\s*=\s*0\s*释放/i.test(text)
      && /x\s*=\s*8D\s*(?:初次|首次|开始)?接触(?:未压缩)?弹簧/i.test(text)
      && /x\s*=\s*12D\s*(?:瞬间停下|首次停止|瞬时静止)/i.test(text)
      && Array.isArray(raw.teaching) && raw.teaching.some(t => /坡顶静止释放/.test(t?.title ?? ''))) {
    plan.unsupportedAutoBuild = '这是分段能量题，不需要补数值。8D 首次接触，之前弹簧力为零；12D 瞬停并转向。½k(4D)²=12MgD sinθ，所以 k=3Mg sinθ/(2D)。令 q=x/D、E₀=MgD sinθ：总能为 12E₀，重力势能为 (12−q)E₀，弹性势能为 ¾max(q−8,0)²E₀；0 和 6D 处三能量柱 (K,Ug,Us)/E₀ 为 (0,12,0) 和 (6,6,0)。8D、9D 的动能为 8E₀、8.25E₀，故 9D 更快。常接弹簧不能代替该装置';
  } else if (plan.symbolic) plan.unsupportedAutoBuild = '符号题缺少数值条件，请补充物理参数后再仿真';
}

export function refreshMotion(plan) {
  if (plan.motion === 'projectileToSlope') {
    const a = solveSlope(plan);
    if (a.reason) return (plan.unsupportedAutoBuild = a.reason);
    plan.derived = a;
    const ball = plan.entities.find(e => e.type === 'sphere');
    const ramp = plan.entities.find(e => e.type === 'ramp');
    const actor = /运动员|选手|跳伞者|滑雪者|运动者|人$/.test(ball.name);
    plan.sceneDefaults = { actorVisual: actor, rampLength: a.length };
    if (plan.gravityDefault) plan.readiness = 'schematic';
    plan.motionNote = `${plan.gravityDefault ? '示意，采用默认重力。' : ''}${ball.given.velocity ? '初速水平分量' : '由飞行时间推导水平初速'} ${round(a.launchSpeed)} m/s。${ramp.given.length == null ? '显示坡长 ' + round(a.length) + ' m，仅用于容纳落点。' : ''}${actor ? '人物按质点计算，外形仅供示意。' : ''}`;
    const focus = ball.name;
    plan.teaching = [
      { moment: 'release', title: '离坡抛出', focus, shot: 'overview', formula: 'x=v_x t', note: '水平速度不变，竖直速度随重力改变。' },
      { moment: 'at', atSec: a.maxDistanceTime, timeSource: 'derived', title: '离坡最远', focus, shot: 'overview', formula: 'v_n=0', note: '此刻速度平行斜面，沿法线量取距离。' },
      { moment: 'end', title: '回落到斜面', focus, shot: 'overview', formula: 's=x/cosθ', note: '比较沿坡距离与垂直于坡面的最大距离。' },
    ];
  } else if (plan.sliding) {
    const plank = plan.entities[plan.sliding.plank];
    const block = plan.entities.find(e => e.type === 'box' && e !== plank);
    const ground = plan.entities.find(e => e.type === 'ground');
    const b = block.given, p = plank.given;
    if ((ground?.given.friction ?? 0) !== 0 || [b,p].some(q => q.velocity?.slice(1).some(Boolean)) || [block,plank].some(e => e.physics)) return (plan.unsupportedAutoBuild = '当前板块演示仅支持光滑水平地面与直线平动');
    if (!plan.symbolic && (!(p.length && p.mass && b.mass) || (b.friction ?? p.friction) == null || !(Math.abs((b.velocity?.[0] ?? 0) - (p.velocity?.[0] ?? 0)) > 0))) return (plan.unsupportedAutoBuild = '请补充板长、质量、板块摩擦系数和相对初速度');
    if (plan.gravityDefault) plan.readiness = 'schematic';
    if (plan.symbolic && (!positive(plan.gravity) || plan.sceneDefaults.frictionForce / (plan.sceneDefaults.blockMass * plan.gravity) > 2)) return (plan.unsupportedAutoBuild = '重力与示意参数不兼容');
    plan.motionNote = plan.symbolic ? '示意参数 · M=4 kg，m=1 kg，板长 2.4 m，初速 3 m/s，滑动摩擦力 0.6 N。原题只给符号，画面不验证数值答案。' : '板块仅作水平平动，摩擦力作用于接触期间。';
    plan.teaching = [
      { moment: 'release', title: plan.symbolic ? '示意 · 板上滑动' : '板上滑动', focus: block.name, shot: 'pair', formula: 'Δp_x=0', note: '水平外力为零，两物体受到的摩擦力等大反向。' },
      { moment: 'end', title: '相对位移与热量', focus: plank.name, shot: 'overview', formula: 'Q=f·Δx_{rel}', note: '摩擦生热取决于相对滑动距离。离开木板后两者间的摩擦消失。' },
    ];
  }
  return null;
}

export function slopeLayout(plan) {
  const ramp = plan.entities.find(e => e.type === 'ramp'), ball = plan.entities.find(e => e.type === 'sphere');
  const a = plan.derived, actor = plan.sceneDefaults.actorVisual;
  const base = a.length * a.cos, height = a.length * a.sin;
  const r = ball.given.radius ?? Math.min(actor ? 0.85 : 0.55, Math.max(0.04, a.length * 0.012));
  const width = ramp.given.width ?? Math.min(6, Math.max(0.6, 4 * r));
  const origin = ball.given.position || [-base / 2, height + r / a.cos + 0.05, 0];
  const center = [origin[0] + base / 2, origin[1] - height - r / a.cos, origin[2]];
  return [
    { type: 'ramp', name: ramp.name, source: 'agent', planIdx: plan.entities.indexOf(ramp), params: { length: base, height, width, landingSurface: true },
      transform: { pos: center, rot: [0,0,0] }, physics: { body: 'fixed', friction: ramp.given.friction ?? 0, restitution: ramp.given.restitution ?? 0 } },
    { type: 'sphere', name: ball.name, source: 'agent', planIdx: plan.entities.indexOf(ball), params: { radius: r, actorVisual: actor, slopeFlight: true, slopeAngle: Math.atan2(a.sin, a.cos) },
      transform: { pos: [...origin], rot: [0,0,0] }, physics: { body: 'dynamic', mass: ball.given.mass ?? 1, friction: ball.given.friction ?? 0,
        restitution: ball.given.restitution ?? 0, linvel: [a.launchSpeed, a.vy, 0], linDamping: 0, angDamping: 0, gravityScale: 1 },
      render: { material: 'signalOrange' }, measured: true },
  ];
}

export function slidingLayout(plan) {
  const boxes = plan.entities.filter((e) => e.type === 'box' && !e.given.fixed);
  if (boxes.length !== 2) return [];
  const plank = plan.entities[plan.sliding.plank];
  const block = boxes.find((e) => e !== plank);
  const d = plan.sceneDefaults || {};
  const L = plank.given.length ?? d.plankLength ?? 2.4;
  const sb = block.given.length ?? block.given.width ?? d.blockSize ?? 0.22;
  const hp = plank.given.height ?? 0.12, hb = block.given.height ?? sb;
  const M = plank.given.mass ?? d.plankMass ?? 4, m = block.given.mass ?? d.blockMass ?? 1;
  const g = plan.gravity;
  const mu = block.given.friction ?? plank.given.friction ?? d.frictionForce / (m * g);
  const v = block.given.velocity || [d.launchSpeed ?? 0, 0, 0];
  const ground = plan.entities.find((e) => e.type === 'ground');
  const bp = plank.given.position || [0, hp / 2 + 0.004, 0];
  const blockPos = block.given.position || [bp[0] - Math.sign(v[0] - (plank.given.velocity?.[0] || 0)) * (L - sb) / 2, bp[1] + (hp + hb) / 2 + 0.001, bp[2] || 0];
  const pair = { frictionPairMu: mu, slidingPair: true, illustrative: plan.readiness === 'schematic' };
  return [
    { type: 'ground', name: ground?.name || '光滑水平桌面', source: 'agent', ...(ground ? { planIdx: plan.entities.indexOf(ground) } : {}), params: { sx: Math.max(20, L + 12), sy: 0.1, sz: 3 }, transform: { pos: [0, -0.05, 0], rot: [0, 0, 0] }, physics: { body: 'fixed', friction: 0, restitution: 0 } },
    { type: 'box', name: plank.name || '木板', source: 'agent', planIdx: plan.entities.indexOf(plank), params: { sx: L, sy: hp, sz: plank.given.width ?? 0.72 }, transform: { pos: [...bp], rot: [0, 0, 0] }, physics: { body: 'dynamic', mass: M, friction: 0, restitution: 0, linvel: [...(plank.given.velocity || [0, 0, 0])], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1, lockRotation: true, frictionPair: block.name || '小物块', frictionPairRole: 'plank', ...pair }, render: { material: 'wood' }, measured: true },
    { type: 'box', name: block.name || '小物块', source: 'agent', planIdx: plan.entities.indexOf(block), params: { sx: sb, sy: hb, sz: block.given.width ?? sb }, transform: { pos: [...blockPos], rot: [0, 0, 0] }, physics: { body: 'dynamic', mass: m, friction: 0, restitution: 0, linvel: [...v], angvel: [0, 0, 0], linDamping: 0, angDamping: 0, gravityScale: 1, lockRotation: true, frictionPair: plank.name || '木板', frictionPairRole: 'block', ...pair }, render: { material: 'signalOrange' }, measured: true },
  ];
}

// 用有限斜面的真实世界坐标测量，不从理论时刻截取轨迹，也不拿最后一个采样点当落点。
export function slopeGap(ramp, ball, pos) {
  const { length, height, width } = ramp.params;
  const [x, y, z] = ramp.transform.pos;
  const L = Math.hypot(length, height);
  const dx = pos[0] - x + length / 2, dy = pos[1] - y - height;
  const radius = ball.params.radius;
  const gap = (height * dx + length * dy) / L - radius;
  const along = (length * dx - height * dy) / L;
  return { gap, along, inside: Math.abs(pos[2] - z) <= width / 2 && along >= -radius && along <= L + 0.002 };
}

// 每个物理步监测有限斜面，只有确实离开过表面才允许收尾。
export function slopeContact(sample, maxGap, peak) {
  const tol = Math.min(0.015, maxGap * 0.04);
  return peak > 2 * tol && sample.inside && sample.gap <= tol && sample.gap > -0.03;
}

function unmeasured(reason) {
  return { supported: false, pass: false, reason, summary: reason, requiredEvidence: true };
}

export function measureSlope(plan, doc, series) {
  const ball = doc.entities.find(e => e.params?.slopeFlight && e.physics.body === 'dynamic');
  const ramp = doc.entities.find(e => e.params?.landingSurface);
  const a = plan?.derived;
  if (!ball || !ramp || !a || series.length < 5 || doc.entities.length !== 2 || ramp.physics.body !== 'fixed'
      || [ball,ramp].some(e => e.transform.scale?.some(x => x !== 1)) || ramp.transform.rot?.some(Boolean))
    return unmeasured('斜面或抛体已改变，无法按原题校验落点');
  const origin = ball.transform.pos;
  const start = slopeGap(ramp, ball, origin);
  if (Math.abs(start.gap) > 0.01 || !start.inside) return unmeasured('起点与斜面不相切，无法测量离坡过程');
  let peak = 0, peakTime = 0, impact, previous, beforePrevious;
  const noBracket = '已观察到接触，但缺少有效的离坡过零夹点，无法测量准确落点';
  for (const row of series) {
    const sample = slopeGap(ramp, ball, row.pos);
    const { gap } = sample;
    if (!Number.isFinite(gap) || !Number.isFinite(row.t) || (previous && row.t <= previous.row.t))
      return unmeasured('轨迹存在无效采样');
    if (gap > peak) { peak = gap; peakTime = row.t; }
    if (gap <= 0 && slopeContact(sample, a.maxNormalDistance, peak)) {
      // Rapier resolves normal penetration by clamping the first contact sample near the plane.
      // Recover that step's pre-response gap from the last airborne slope and gravity, but only
      // after an actual positive-to-nonpositive finite-surface bracket has been observed.
      if (!(beforePrevious?.gap > 0 && previous?.gap > 0 && beforePrevious.gap > previous.gap))
        return unmeasured(noBracket);
      const dt = row.t - previous.row.t;
      const priorDt = previous.row.t - beforePrevious.row.t;
      const normalGravity = Math.abs(doc.gravity) * ramp.params.length / Math.hypot(ramp.params.length, ramp.params.height);
      const preContactGap = previous.gap + (previous.gap - beforePrevious.gap) * dt / priorDt
        - 0.5 * normalGravity * dt * (priorDt + dt);
      const denominator = previous.gap - preContactGap;
      if (!Number.isFinite(denominator) || denominator <= 0 || preContactGap > 0)
        return unmeasured(noBracket);
      const alpha = previous.gap / denominator;
      const pos = previous.row.pos.map((v, i) => v + alpha * (row.pos[i] - v));
      const crossing = slopeGap(ramp, ball, pos);
      if (!crossing.inside || !Number.isFinite(crossing.along)) return unmeasured(noBracket);
      impact = { t: previous.row.t + alpha * dt, slopeDistance: Math.abs(crossing.along - start.along) };
      break;
    }
    beforePrevious = previous;
    previous = { gap, row };
  }
  if (!impact) return unmeasured('轨迹中没有检测到离坡后重新接触有限斜面，请检查坡长、方向及飞行时间');
  const measured = { impactTime: impact.t, slopeDistance: impact.slopeDistance, maxNormalDistance: peak, maxDistanceTime: peakTime };
  const errPct = Math.max(...Object.keys(measured).map(k => 100 * Math.abs(measured[k] - a[k]) / a[k]));
  const illustrative = plan.readiness === 'schematic';
  return { kind: 'projectile-to-slope', supported: true, illustrative, requiredEvidence: true,
    pass: errPct >= 5 ? false : illustrative ? null : true, errPct, measured, theoretical: { ...a }, simT: series.at(-1).t,
    summary: `${illustrative ? '示意参数下，' : ''}沿坡距离理论 ${round(a.slopeDistance)} m，实测 ${round(measured.slopeDistance)} m。最大法向间距理论 ${round(a.maxNormalDistance)} m，实测 ${round(peak)} m。实测回落时刻 ${round(impact.t)} s。` };
}

// 两个刚体必须使用同一物理步的记录。仅核对水平方向，滑离后的竖直落差不属于摩擦功。
export function measureSliding(plan, doc, trails) {
  const find = role => doc.entities.find(e => e.physics?.slidingPair && e.physics.frictionPairRole === role);
  const plank = find('plank'), block = find('block');
  const P = trails?.get(plank?.id), B = trails?.get(block?.id);
  if (!plank || !block || !P || P.length < 5 || P.length !== B?.length) return unmeasured('缺少板与块同步的速度轨迹');
  const M = plank.physics.mass, m = block.physics.mass;
  const V = plank.physics.linvel[0], v = block.physics.linvel[0];
  const p0 = M * V + m * v, K0 = (M * V * V + m * v * v) / 2;
  const force = block.physics.frictionPairMu * m * Math.abs(doc.gravity);
  const offset = block.transform.pos[0] - plank.transform.pos[0];
  const limit = (plank.params.sx + block.params.sx) / 2;
  let shift = 0, slip = 0, drift = 0, maxDp = 0, exit = null, heat = 0;
  for (let i = 0; i < P.length; i++) {
    const x = B[i].pos[0] - P[i].pos[0], u = B[i].linvel[0], U = P[i].linvel[0];
    if (Math.abs(P[i].t - B[i].t) > 1e-6 || ![x,u,U].every(Number.isFinite)) return unmeasured('板块采样不同步或数值无效');
    shift = Math.max(shift, Math.abs(x - offset));
    maxDp = Math.max(maxDp, Math.abs(M * U + m * u - p0));
    if (!exit) {
      slip = Math.abs(x - offset);
      heat = K0 - (M * U * U + m * u * u) / 2;
      if (Math.abs(x) >= limit && (x - offset) * (v - V) > 0) exit = { t: P[i].t, u, U };
    } else if (P[i].t - exit.t > 0.025) drift = Math.max(drift, Math.abs(U - exit.U), Math.abs(u - exit.u));
  }
  if (shift < 0.002 || (plan?.sliding?.exit && (!exit || P.at(-1).t - exit.t < 0.05))) return unmeasured('未测到必要的相对滑动或滑离后的独立运动');
  const errPct = 100 * Math.max(maxDp / Math.max(0.01, M*Math.abs(V) + m*Math.abs(v)),
    Math.abs(heat - force * slip) / Math.max(0.01, K0), drift / Math.max(0.01, Math.abs(v - V)));
  const illustrative = !!block.physics.illustrative;
  return { kind: 'sliding-pair', supported: true, illustrative, requiredEvidence: true, simT: P.at(-1).t,
    pass: errPct >= 5 ? false : illustrative ? null : true, errPct, theoretical: { frictionWork: force * slip },
    measured: { slip, exitTime: exit?.t ?? null, drift, maxDp, heat },
    summary: `${illustrative ? '仅作示意，原题没有给出这些数值。' : ''}接触期间相对滑动 ${round(slip)} m，水平动能减少 ${round(heat)} J。${exit ? `在 ${round(exit.t)} s 滑离，此后水平速度变化最大 ${round(drift)} m/s。` : '采样期间未滑离。'}` };
}

// math-notation.js — 产品内轻量数学排版单真源。
// 设计边界：不是 KaTeX/MathJax；只服务当前物理 UI 的受控 ASCII/Unicode 混排公式。
// 同一 AST 同时供 DOM（workbench）与 canvas/WebGL sprite/recorder 使用：
//   txt/sub/sup/sqrt/frac。所有节点均为纯数据，渲染层只允许 textContent/fillText，零 HTML 注入面。

export const MATH_TYPESET = Object.freeze({
  scriptScale: 0.68,
  supRaise: 0.34,
  subDrop: 0.24,
  fracScale: 0.88,
  fracAxis: 0.15,
  fracGap: 0.16,
  fracSide: 0.18,
  sqrtTopPad: 0.15,
  sqrtRightPad: 0.10,
});

const UNICODE_SUBSCRIPT = Object.freeze({
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=',
  'ₐ': 'a', 'ₑ': 'e', 'ₕ': 'h', 'ᵢ': 'i', 'ⱼ': 'j', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₒ': 'o',
  'ₚ': 'p', 'ᵣ': 'r', 'ₛ': 's', 'ₜ': 't', 'ᵤ': 'u', 'ᵥ': 'v', 'ₓ': 'x',
});
const UNICODE_SUPERSCRIPT = Object.freeze({
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', 'ⁱ': 'i', 'ⁿ': 'n', 'ᵗ': 't',
  'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ᶠ': 'f', 'ᵍ': 'g', 'ʰ': 'h', 'ʲ': 'j', 'ᵏ': 'k',
  'ˡ': 'l', 'ᵐ': 'm', 'ᵒ': 'o', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵘ': 'u', 'ᵛ': 'v', 'ʷ': 'w', 'ˣ': 'x',
  'ʸ': 'y', 'ᶻ': 'z',
});
const VULGAR_FRACTIONS = Object.freeze({
  '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3',
});

// 当前产品语料里已确定语义的连写角标。刻意使用闭词表：宁可少转，不把普通英文/单位/散文猜坏。
const SEMANTIC_SCRIPT_WORDS = Object.freeze({
  'Krot': 'K_{rot}', 'K0': 'K_{0}', 'Kf': 'K_{f}',
  'rmin': 'r_{min}', 'rmax': 'r_{max}', 'rf': 'r_{f}', 'r0': 'r_{0}', 'r1': 'r_{1}', 'r2': 'r_{2}',
  'vf': 'v_{f}', 'vE': 'v_{E}', 'Lf': 'L_{f}', 'L0': 'L_{0}',
  'Iself': 'I_{self}', 'Iobject': 'I_{object}', 'Bmirror': 'B_{mirror}', 'B0': 'B_{0}',
  'qU0': 'qU_{0}', 'b∞': 'b_{∞}', 'v∞': 'v_{∞}', 'mrf': 'mr_{f}',
  'ωdrive': 'ω_{drive}', 'ωmax': 'ω_{max}', 'ωmin': 'ω_{min}', 'ωc': 'ω_{c}', 'ωf': 'ω_{f}', 'ω0': 'ω_{0}',
  'θ0': 'θ_{0}', 'τf': 'τ_{f}',
});
const SEMANTIC_SCRIPT_RE = new RegExp(
  `(?<![A-Za-z0-9_{}])(${Object.keys(SEMANTIC_SCRIPT_WORDS).sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z0-9_{}])`,
  'gu',
);

function replaceUnicodeScriptRuns(s) {
  let out = '', sub = '', sup = '';
  const flush = () => {
    if (sub) { out += '_{' + sub + '}'; sub = ''; }
    if (sup) { out += '^{' + sup + '}'; sup = ''; }
  };
  for (const ch of s) {
    if (UNICODE_SUBSCRIPT[ch] != null) {
      if (sup) flush();
      sub += UNICODE_SUBSCRIPT[ch];
    } else if (UNICODE_SUPERSCRIPT[ch] != null) {
      if (sub) flush();
      sup += UNICODE_SUPERSCRIPT[ch];
    } else {
      flush();
      out += ch;
    }
  }
  flush();
  return out;
}

/**
 * 公式输入标准化：统一 ASCII/Unicode 两种作者习惯，输出仍是无格式纯文本。
 * 标准化是幂等的；parse/tokenize 可重复调用而不叠加花括号。
 */
export function normalizeFormulaNotation(expr, opts = {}) {
  const src = String(expr ?? '');
  let norm = (opts.preserveEdges ? src : src.trim())
    .replace(/\bsqrt\s*\(/gi, '√(')
    .replace(/<->/g, '↔')
    .replace(/->/g, '→')
    .replace(/>=/g, '≥')
    .replace(/<=/g, '≤')
    .replace(/!=/g, '≠')
    .replace(/~=/g, '≈')
    .replace(/\btheta\b/gi, 'θ')
    .replace(/\balpha\b/gi, 'α')
    .replace(/\bbeta\b/gi, 'β')
    .replace(/\bgamma\b/g, 'γ')
    .replace(/\bomega\b/g, 'ω')
    .replace(/\bOmega\b/g, 'Ω')
    .replace(/\bDelta\b/g, 'Δ')
    .replace(/\bdelta\b/g, 'δ')
    .replace(/\bmu\b/gi, 'μ')
    .replace(/\bpi\b/gi, 'π')
    .replace(/\bphi\b/gi, 'φ')
    .replace(/(?<![A-Za-z0-9_.])((?:\d+(?:\.\d*)?|\.\d+))[eE]([+-]?\d+)(?![\d.])/g, '$1×10^{$2}')
    .replace(/[½¼¾⅓⅔]/g, (ch) => VULGAR_FRACTIONS[ch] || ch)
    .replace(/\s*\*\s*/g, '·');
  norm = replaceUnicodeScriptRuns(norm);
  norm = norm.replace(SEMANTIC_SCRIPT_RE, (m) => SEMANTIC_SCRIPT_WORDS[m] || m);
  // 希腊字母不是英文单词/单位的一部分：即使在连乘链 I0ω0 中，ω0 也明确是 ω 的下标 0。
  norm = norm.replace(/([ωθτ])([0-9]{1,2})(?![0-9.])/g, (m, base, digits) => `${base}_{${digits}}`);
  return norm;
}

/**
 * 将 ASCII/混排物理公式安全拆分为文本/下标/上标 Token（供 DOM textContent + sub/sup 渲染，零 HTML 注入风险）。
 * 注意：这是扁平 token 层；根号/分式结构由 parseFormulaNodes 在上一层组织。
 */
export function tokenizePhysicsFormula(expr) {
  const norm = normalizeFormulaNotation(expr, { preserveEdges: true });
  if (!norm) return [];

  const out = [];
  const push = (t, s) => {
    if (!s) return;
    if (t === 'txt' && out.length && out[out.length - 1].t === 'txt') {
      out[out.length - 1].s += s;
    } else {
      out.push({ t, s });
    }
  };

  const re = /\^(?:\{([^}]+)\}|(-?[0-9a-zA-Z]+))|([A-Za-z\u0391-\u03C9]{1,2})_(?:\{([^}]+)\}|([0-9A-Za-z\u4e00-\u9fa5]{1,8}))|(px|py|pz|vx|vy|vz|[FEvupTmVNfaLWPhrI\u0391-\u03C9])(等效|弹|拉|合|支|摩|浮|排|液|物|总|初|末|损|前|后|左|右|底|顶|出|上|下|反|入|恒|均|直|曲|传|绳|板|块|球|共|带)|(?<![0-9.A-Za-z])(F)(max|min|[Nf012])(?![A-Za-z0-9.])|(?<![0-9.A-Za-z])(E)([kpg012])(?![A-Za-z0-9.])|(?<![0-9.A-Za-z])(W)([fG012])(?![A-Za-z0-9.])|(?<![0-9.A-Za-z])(v)(max|min|x|y|z|c|[012])(?![A-Za-z0-9.])|([mvupxFaETLM])([ABC])(?![A-Za-z0-9.])|(?<![0-9.A-Za-z])([mphxytakLTNMIωvuR])([0-9]{1,2})(?![A-Za-z0-9.])/g;
  let last = 0;
  let m;
  while ((m = re.exec(norm)) !== null) {
    if (m.index > last) push('txt', norm.slice(last, m.index));
    if (m[1] != null || m[2] != null) {
      push('sup', String(m[1] ?? m[2]).replace(/^-/, '−'));
    } else if (m[3] != null) {
      push('txt', m[3]);
      push('sub', m[4] ?? m[5]);
    } else {
      const base = m[6] ?? m[8] ?? m[10] ?? m[12] ?? m[14] ?? m[16] ?? m[18];
      const sub = m[7] ?? m[9] ?? m[11] ?? m[13] ?? m[15] ?? m[17] ?? m[19];
      push('txt', base);
      push('sub', sub);
    }
    last = re.lastIndex;
  }
  if (last < norm.length) push('txt', norm.slice(last));
  return out;
}

// ---------- 受控分式识别 ----------
// 目标不是把每个 `/` 都堆成分式：单位 m/s、rad/s、kg·m²/s 与中文编辑斜线保持原样；
// 只在分子/分母均为数学原子、受控乘法链或括号表达式时生成 frac AST。

const MATH_ATOM_CHAR_RE = /^[A-Za-z0-9_.^'′∞\u0391-\u03ff\u4e00-\u9fff]$/u;
const isSpace = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
const isMul = (ch) => ch === '·' || ch === '×' || ch === '*';
const isAtomChar = (ch) => !!ch && MATH_ATOM_CHAR_RE.test(ch);

function findOpeningBackward(s, endExclusive, open, close) {
  let depth = 0;
  for (let i = endExclusive - 1; i >= 0; i--) {
    if (s[i] === close) depth++;
    else if (s[i] === open) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findClosingForward(s, start, open, close) {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === open) depth++;
    else if (s[i] === close) {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function scanAtomBackward(s, pos) {
  let i = pos;
  let consumed = false;
  while (i > 0) {
    const ch = s[i - 1];
    if (ch === '}') {
      const open = findOpeningBackward(s, i, '{', '}');
      if (open < 0) break;
      i = open;
      if (i > 0 && (s[i - 1] === '^' || s[i - 1] === '_')) i--;
      consumed = true;
      continue;
    }
    if (ch !== '{' && ch !== '}' && isAtomChar(ch)) {
      i--;
      consumed = true;
      continue;
    }
    break;
  }
  return consumed ? i : pos;
}

function scanBackwardFactor(s, pos) {
  if (pos <= 0) return -1;
  const ch = s[pos - 1];
  if (ch === ')') return findOpeningBackward(s, pos, '(', ')');
  if (ch === ']') return findOpeningBackward(s, pos, '[', ']');
  if (ch === '|') {
    const open = s.lastIndexOf('|', pos - 2);
    return open >= 0 ? open : -1;
  }
  const st = scanAtomBackward(s, pos);
  return st < pos ? st : -1;
}

function scanMathNumerator(s, slashIdx) {
  let end = slashIdx;
  while (end > 0 && isSpace(s[end - 1])) end--;
  if (end <= 0) return null;
  let i = end;
  let saw = false;
  for (let guard = 0; i > 0 && guard < 80; guard++) {
    const factorStart = scanBackwardFactor(s, i);
    if (factorStart < 0 || factorStart >= i) break;
    i = factorStart;
    saw = true;

    let k = i;
    let hadSpace = false;
    while (k > 0 && isSpace(s[k - 1])) { k--; hadSpace = true; }
    if (k > 0 && isMul(s[k - 1])) {
      i = k - 1;
      while (i > 0 && isSpace(s[i - 1])) i--;
      continue;
    }
    // 紧贴的括号/绝对值/原子是并列乘法：(m1−m2)g、2π、x^{2}(y+1)。
    if (!hadSpace && k === i && k > 0) {
      const prev = s[k - 1];
      if (prev === ')' || prev === ']' || prev === '|' || prev === '}' || isAtomChar(prev)) continue;
    }
    break;
  }
  if (!saw) return null;
  while (i < end && isSpace(s[i])) i++;
  return i < end ? { start: i, end } : null;
}

function scanAtomForward(s, start) {
  let i = start;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '^' || ch === '_') {
      if (s[i + 1] === '{') {
        const close = findClosingForward(s, i + 1, '{', '}');
        if (close < 0) break;
        i = close;
      } else {
        i++;
        if (s[i] === '+' || s[i] === '-') i++;
      }
      continue;
    }
    if (ch !== '{' && ch !== '}' && isAtomChar(ch)) {
      i++;
      continue;
    }
    break;
  }
  return i;
}

function scanPostfixScripts(s, pos) {
  let i = pos;
  for (;;) {
    if (s[i] !== '^' && s[i] !== '_') break;
    if (s[i + 1] === '{') {
      const close = findClosingForward(s, i + 1, '{', '}');
      if (close < 0) break;
      i = close;
      continue;
    }
    let j = i + 1;
    if (s[j] === '+' || s[j] === '-') j++;
    const atomEnd = scanAtomForward(s, j);
    if (atomEnd === j) break;
    i = atomEnd;
  }
  return i;
}

function scanMathDenominator(s, slashIdx, numeratorText) {
  let start = slashIdx + 1;
  while (start < s.length && isSpace(s[start])) start++;
  if (start >= s.length) return null;
  let end = -1;
  const ch = s[start];
  if (ch === '(') end = findClosingForward(s, start, '(', ')');
  else if (ch === '[') end = findClosingForward(s, start, '[', ']');
  else if (ch === '|') {
    const close = s.indexOf('|', start + 1);
    end = close > start ? close + 1 : -1;
  } else {
    // 物理排版约定 1/2mv² = (1/2)mv²；纯数字斜线只把数字部分纳入分式，
    // 避免把紧随其后的变量误吞进分母。括号写法 (1)/(2mv) 仍按括号完整捕获。
    if (/^\d+(?:\.\d+)?$/.test(numeratorText) && /[0-9.]/.test(ch)) {
      const m = s.slice(start).match(/^\d+(?:\.\d+)?/);
      end = m ? start + m[0].length : -1;
    } else {
      end = scanAtomForward(s, start);
    }
  }
  if (end > start) end = scanPostfixScripts(s, end);
  return end > start ? { start, end } : null;
}

function canonicalUnitExpr(x) {
  return String(x || '')
    .replace(/\s+/g, '')
    .replace(/[×*]/g, '·')
    .replace(/\^\{(-?\d+)\}/g, '^$1')
    .replace(/\^(-?\d+)/g, '^$1');
}
const UNIT_ATOM = '(?:kg|rad|sr|Hz|Pa|N|J|V|T|C|A|W|g|m|s)';
const UNIT_EXPR_RE = new RegExp(`^${UNIT_ATOM}(?:\\^-?\\d+)?(?:·${UNIT_ATOM}(?:\\^-?\\d+)?)*$`);
const isUnitLike = (x) => UNIT_EXPR_RE.test(canonicalUnitExpr(x));
const isPureCjkLabel = (x) => /[\u4e00-\u9fff]/.test(x) && !/[0-9A-Za-z\u0391-\u03ff∞|]/.test(x);

function stripOuterGrouping(x) {
  let out = String(x || '').trim();
  // 分式横线本身已经是分组符号；(a+b)/(c+d) 排成分子 a+b、分母 c+d，
  // 不再保留整层冗余括号。像 (m1−m2)g 这种括号后还有因子的形式则必须保留。
  for (;;) {
    if (!(out.startsWith('(') && out.endsWith(')'))) break;
    const close = findClosingForward(out, 0, '(', ')');
    if (close !== out.length) break;
    const inner = out.slice(1, -1).trim();
    if (!inner) break;
    out = inner;
  }
  return out;
}

function analyzeFractionAt(s, slashIdx) {
  const nr = scanMathNumerator(s, slashIdx);
  if (!nr) return null;
  const num = s.slice(nr.start, nr.end).trim();
  if (!num) return null;
  const dr = scanMathDenominator(s, slashIdx, num);
  if (!dr) return null;
  const den = s.slice(dr.start, dr.end).trim();
  if (!den) return null;
  if (num.length > 96 || den.length > 96) return null;
  const joined = num + '/' + den;
  if (!/[0-9A-Za-z\u0391-\u03ff∞]/.test(joined)) return null;
  if (/[，。；：、；]/.test(joined)) return null;
  if (/[=<>≈≤≥→↔]/.test(num) || /[=<>≈≤≥→↔]/.test(den)) return null;
  if (isPureCjkLabel(num) || isPureCjkLabel(den)) return null;
  // 单位斜线（m/s、rad/s、kg·m²/s、N·m/rad、V/m、J/T）保持国际单位制惯用写法。
  // 判定要求分子分母同时像单位；qE/m、L/g、E/B 这类变量式不受影响。
  if (isUnitLike(num) && isUnitLike(den)) return null;
  // “步长/帧率 1/120s”这类工程写法不是教学公式分式；若排成 1/120 + 尾随 s，
  // 读感像量纲错误。只豁免多位整数采样率/时间步，绝不影响 1/2mv² 这类系数分式。
  if (/^\d+(?:\.\d+)?$/.test(num) && /^\d{2,}(?:\.\d+)?$/.test(den) && s[dr.end] === 's') return null;
  return { start: nr.start, end: dr.end, num: stripOuterGrouping(num), den: stripOuterGrouping(den), slash: slashIdx };
}

function findFractionSpans(s) {
  const spans = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '/') continue;
    const cand = analyzeFractionAt(s, i);
    if (!cand) continue;
    if (spans.some((sp) => cand.start < sp.end && cand.end > sp.start)) continue;
    spans.push(cand);
  }
  return spans.sort((a, b) => a.start - b.start);
}

function nodesFromPlainSegment(seg) {
  const spans = findFractionSpans(seg);
  if (!spans.length) return tokenizePhysicsFormula(seg);
  const out = [];
  let pos = 0;
  for (const sp of spans) {
    if (sp.start > pos) out.push(...tokenizePhysicsFormula(seg.slice(pos, sp.start)));
    out.push({
      t: 'frac',
      num: parseFormulaNodes(sp.num),
      den: parseFormulaNodes(sp.den),
    });
    pos = sp.end;
  }
  if (pos < seg.length) out.push(...tokenizePhysicsFormula(seg.slice(pos)));
  return out;
}

/**
 * 将含根号 √(...) / sqrt(...) 与受控分式的物理公式解析为嵌套 AST。
 * AST 形状：
 *   {t:'txt'|'sub'|'sup', s} | {t:'sqrt', children} | {t:'frac', num, den}
 */
export function parseFormulaNodes(expr) {
  const norm = normalizeFormulaNotation(expr);
  if (!norm) return [];
  const out = [];
  let buf = '';
  const flushBuf = () => {
    if (!buf) return;
    out.push(...nodesFromPlainSegment(buf));
    buf = '';
  };
  for (let i = 0; i < norm.length; ) {
    if (norm[i] === '√') {
      if (norm[i + 1] === '(') {
        let depth = 0, j = i + 1;
        for (; j < norm.length; j++) {
          if (norm[j] === '(') depth++;
          else if (norm[j] === ')') {
            depth--;
            if (depth === 0) break;
          }
        }
        if (depth === 0 && j < norm.length) {
          flushBuf();
          const inner = norm.slice(i + 2, j);
          out.push({ t: 'sqrt', children: parseFormulaNodes(inner) });
          i = j + 1;
          continue;
        }
      } else {
        const rest = norm.slice(i + 1);
        const m = rest.match(/^[0-9A-Za-z\u0391-\u03C9·×/\^_{}]+/);
        if (m && m[0]) {
          flushBuf();
          out.push({ t: 'sqrt', children: parseFormulaNodes(m[0]) });
          i += 1 + m[0].length;
          continue;
        }
      }
    }
    buf += norm[i++];
  }
  flushBuf();
  return out;
}

// ---------- Canvas 2D 数学排版 ----------
// 与 DOM 使用同一 AST 与同一组比例常数。Canvas 不关心 CSS 的 inline box；
// 这里建立最小 box model：width/ascent/descent + baseline draw closure。

function canvasFont(size, opts) {
  const weight = opts.weight ? String(opts.weight) + ' ' : '';
  const style = opts.italic ? 'italic ' : '';
  return `${style}${weight}${size}px ${opts.family}`;
}

function textMetricsFor(ctx, text, size, opts) {
  ctx.font = canvasFont(size, opts);
  const w = ctx.measureText(text).width;
  // fontBoundingBox* 在部分 canvas 实现缺失/随字体回退跳动；排版结构需要稳定，
  // 因此采用拉丁/中文混排常用经验 ascent/descent， rather than per-glyph clipping metrics.
  return { width: w, ascent: size * 0.78, descent: size * 0.24 };
}

function makeCanvasBox(width, ascent, descent, draw, kind = 'box', info = null) {
  return {
    width, ascent, descent, draw, kind, info: info || {},
    get height() { return ascent + descent; },
  };
}

function layoutCanvasText(ctx, text, size, opts, kind = 'txt') {
  const tm = textMetricsFor(ctx, text, size, opts);
  return makeCanvasBox(tm.width, tm.ascent, tm.descent, (x, baseline) => {
    ctx.font = canvasFont(size, opts);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, baseline);
  }, 'text', { text, kind });
}

function layoutCanvasScript(ctx, text, size, opts, kind) {
  const scriptSize = Math.max(6.4, size * MATH_TYPESET.scriptScale);
  const tm = textMetricsFor(ctx, text, scriptSize, opts);
  const shift = size * (kind === 'sup' ? MATH_TYPESET.supRaise : MATH_TYPESET.subDrop);
  const ascent = kind === 'sup' ? shift + tm.ascent : tm.ascent - shift;
  const descent = kind === 'sub' ? shift + tm.descent : tm.descent - shift;
  return makeCanvasBox(tm.width, Math.max(0, ascent), Math.max(0, descent), (x, baseline) => {
    ctx.font = canvasFont(scriptSize, opts);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, baseline + (kind === 'sup' ? -shift : shift));
  }, kind, { text, scriptSize, shift });
}

function layoutCanvasSequence(ctx, nodes, size, opts) {
  const parts = [];
  let x = 0;
  let ascent = size * 0.78;
  let descent = size * 0.24;
  for (const node of nodes || []) {
    const box = layoutCanvasNode(ctx, node, size, opts);
    parts.push({ x, box });
    x += box.width;
    ascent = Math.max(ascent, box.ascent);
    descent = Math.max(descent, box.descent);
  }
  return makeCanvasBox(x, ascent, descent, (x0, baseline) => {
    for (const p of parts) p.box.draw(x0 + p.x, baseline);
  }, 'hbox');
}

function layoutCanvasSqrt(ctx, node, size, opts) {
  const child = layoutCanvasSequence(ctx, node.children || [], size, opts);
  const radW = size * 0.58;
  const gap = size * 0.055;
  const topPad = size * MATH_TYPESET.sqrtTopPad;
  const rightPad = size * MATH_TYPESET.sqrtRightPad;
  const width = radW + gap + child.width + rightPad;
  const ascent = Math.max(size * 0.78, child.ascent + topPad);
  const descent = Math.max(size * 0.24, child.descent + size * 0.05);
  return makeCanvasBox(width, ascent, descent, (x0, baseline) => {
    const childX = x0 + radW + gap;
    child.draw(childX, baseline);
    const yTop = baseline - child.ascent - topPad;
    const yMid = baseline + size * 0.03;
    const yBot = baseline + child.descent + size * 0.03;
    const x1 = x0 + radW * 0.10;
    const x2 = x0 + radW * 0.36;
    const x3 = x0 + radW * 0.56;
    const x4 = x0 + radW * 0.90;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = Math.max(1, size * 0.065);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, yMid);
    ctx.lineTo(x2, yMid + size * 0.08);
    ctx.lineTo(x3, yBot);
    ctx.lineTo(x4, yTop);
    ctx.lineTo(x0 + width, yTop);
    ctx.stroke();
    ctx.restore();
  }, 'sqrt');
}

function layoutCanvasFraction(ctx, node, size, opts) {
  const childSize = Math.max(6.8, size * MATH_TYPESET.fracScale);
  const num = layoutCanvasSequence(ctx, node.num || [], childSize, opts);
  const den = layoutCanvasSequence(ctx, node.den || [], childSize, opts);
  const rule = Math.max(1, size * 0.055);
  const axis = size * MATH_TYPESET.fracAxis;
  const gap = size * MATH_TYPESET.fracGap;
  const side = size * MATH_TYPESET.fracSide;
  const width = Math.max(num.width, den.width) + 2 * side;
  const ruleCenter = -axis;
  const ruleTop = ruleCenter - rule / 2;
  const ruleBottom = ruleCenter + rule / 2;
  const numBaseRel = ruleTop - gap - num.descent;
  const denBaseRel = ruleBottom + gap + den.ascent;
  const ascent = Math.max(size * 0.35, -numBaseRel + num.ascent);
  const descent = Math.max(size * 0.25, denBaseRel + den.descent);
  const numX = (width - num.width) / 2;
  const denX = (width - den.width) / 2;
  return makeCanvasBox(width, ascent, descent, (x0, baseline) => {
    num.draw(x0 + numX, baseline + numBaseRel);
    den.draw(x0 + denX, baseline + denBaseRel);
    ctx.fillRect(x0, baseline + ruleCenter - rule / 2, width, rule);
  }, 'frac', { rule, axis, gap, side });
}

function layoutCanvasNode(ctx, node, size, opts) {
  if (!node) return layoutCanvasText(ctx, '', size, opts);
  if (node.t === 'sub' || node.t === 'sup') return layoutCanvasScript(ctx, node.s || '', size, opts, node.t);
  if (node.t === 'sqrt') return layoutCanvasSqrt(ctx, node, size, opts);
  if (node.t === 'frac') return layoutCanvasFraction(ctx, node, size, opts);
  return layoutCanvasText(ctx, node.s || '', size, opts, node.t || 'txt');
}

function mathCanvasOpts(options = {}) {
  return {
    family: options.family || options.fontFamily || 'ui-monospace, SFMono-Regular, Consolas, "Microsoft YaHei", monospace',
    weight: options.weight || '',
    italic: !!options.italic,
  };
}

/** 测量（不改变调用者 canvas 状态）：返回 width/ascent/descent/height 与 AST。 */
export function measureMathText(ctx, input, options = {}) {
  const size = Number(options.fontSize || options.size || 12);
  const nodes = Array.isArray(input) ? input : parseFormulaNodes(input);
  ctx.save();
  let box;
  try {
    box = layoutCanvasSequence(ctx, nodes, size, mathCanvasOpts(options));
  } finally {
    ctx.restore();
  }
  return {
    width: box.width,
    ascent: box.ascent,
    descent: box.descent,
    height: box.height,
    nodes,
    box,
  };
}

/**
 * 绘制数学文本。x/y 默认是左端基线；align=left/center/right，valign=alphabetic/middle/top/bottom。
 * maxWidth 只做最后兜底横向压缩（等价旧 fillText maxWidth 行为）；调用方应先缩小字号。
 */
export function drawMathText(ctx, input, x, y, options = {}) {
  const measured = measureMathText(ctx, input, options);
  const box = measured.box;
  const align = options.align || 'left';
  const valign = options.valign || options.baseline || 'alphabetic';
  let dx = x;
  if (align === 'center') dx = x - box.width / 2;
  else if (align === 'right') dx = x - box.width;
  let baseline = y;
  if (valign === 'middle' || valign === 'center') baseline = y + (box.ascent - box.descent) / 2;
  else if (valign === 'top' || valign === 'hanging') baseline = y + box.ascent;
  else if (valign === 'bottom' || valign === 'ideographic') baseline = y - box.descent;

  ctx.save();
  if (options.color) ctx.fillStyle = options.color;
  const maxWidth = Number(options.maxWidth || 0);
  const sx = maxWidth > 0 && box.width > maxWidth ? maxWidth / box.width : 1;
  if (sx !== 1) {
    ctx.translate(dx, 0);
    ctx.scale(sx, 1);
    box.draw(0, baseline);
  } else {
    box.draw(dx, baseline);
  }
  ctx.restore();
  return {
    width: box.width,
    drawnWidth: box.width * sx,
    ascent: box.ascent,
    descent: box.descent,
    height: box.height,
    x: dx,
    baseline,
    scaleX: sx,
    nodes: measured.nodes,
  };
}

/** 先按比例缩字号，最后才允许 maxWidth 横向压缩；面向录屏字幕/世界空间 sprite。 */
export function drawMathTextFit(ctx, input, x, y, options = {}) {
  const maxWidth = Number(options.maxWidth || 0);
  const baseSize = Number(options.fontSize || options.size || 12);
  let fontSize = baseSize;
  let measured = measureMathText(ctx, input, { ...options, fontSize });
  if (maxWidth > 0 && measured.width > maxWidth) {
    const minSize = Number(options.minFontSize || Math.max(6.8, baseSize * 0.72));
    fontSize = Math.max(minSize, baseSize * (maxWidth / measured.width));
    measured = measureMathText(ctx, input, { ...options, fontSize });
  }
  const drawn = drawMathText(ctx, input, x, y, { ...options, fontSize, maxWidth });
  return { ...drawn, fontSize, measuredWidth: measured.width };
}

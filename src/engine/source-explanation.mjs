import { toyUnwindConcept } from './toy-concept.mjs';
// Dispatcher consumes only the immutable submitted text.
export function sourceExplanation(text) {
  if (typeof text !== 'string') return null;
  const s=text.normalize('NFKC');
  if (/要求(?:创建|搭建)|(?:请|要求)(?:仿真|模拟)/.test(s)) return null;
  const toy=toyUnwindConcept(text);
  const hits=[pendulum(s),spring(s),toy ? toy.points.join(' ')+' '+toy.reason : null].filter(Boolean);
  if (hits.length > 1) return '题意同时匹配多个定性能力范围，请人工核对题目，不自动建场';
  return hits[0] ?? null;
}

function pendulum(s) {
  if (/小角|小偏角/.test(s) && /行星/.test(s)
      && /(?:质量与地球相同|与地球质量相同)[^。；]{0,24}半径更大/.test(s)
      && /(?:与地球半径相同|半径与地球相同)[^。；]{0,24}质量更大/.test(s)
      && /(?:长度不变|不可伸长)/.test(s) && /(?:拉力|张力)[^。；]{0,10}(?:伸缩|伸长)/.test(s)
      && /(?:说明|解释)为什么[^。；]{0,32}(?:做功|W_\w+)[^。；]{0,14}(?:小于|较小)/.test(s)
      && /(?:说明|解释)为什么[^。；]{0,55}周期[^。；]{0,35}可能[^。；]{0,20}长[^。；]{0,20}短/.test(s)
      && !/(?:求|计算|算出)[^。；]{0,10}(?:数值|实际值)/.test(s)) {
    return '这是定性比较，不需要补数值。因为 g=GM/R²，同质量而半径更大使 X 的重力加速度更小；等长、等释放角的摆下降高度相同，因此 W=mgΔh 较小。Y 半径相同而质量更大，重力倾向缩短小角摆的周期，较高张力使绳变长则倾向延长周期；哪种作用更强取决于伸长量。不能用固定绳长的场景代替';
  }
  return null;
}

function spring(s) {
  if (!/直斜坡|直斜面/.test(s) || !/摩擦可忽略|摩擦忽略不计|无摩擦/.test(s)
      || !/x\s*=\s*0\s*从静止释放/.test(s)
      || !/补画[^。；]{0,50}能量柱/.test(s) || !/推导\s*k\b/i.test(s)
      || !/重力势能为零/.test(s)) return null;
  const a = s.match(/x\s*=\s*([1-9]\d{0,1})D\s*(?:才|首次)接触[^。；]{0,20}未压缩弹簧/i);
  const b = s.match(/x\s*=\s*([1-9]\d{0,1})D\s*(?:瞬间停下|瞬时静止)/i);
  const zero = s.match(/以\s*x\s*=\s*([1-9]\d{0,1})D\s*的重力势能为零/i);
  const bars = s.match(/补画\s*x\s*=\s*0\s*和\s*([1-9]\d{0,1})D\s*的三根能量柱/i);
  const speed = s.match(/比较\s*([1-9]\d{0,1})D\s*与\s*([1-9]\d{0,1})D\s*处的速度大小/i);
  if (!a || !b || !zero || !bars || !speed || b[1] !== zero[1]) return null;
  const [c,t,p,u,v] = [a,b,bars,...[speed.slice(0,2),speed.slice(1,3)]].map(m=>Number(m[1]));
  if (!(p<c && c<t && u>c && u<t && v===c)) return null;
  const f=x=>Number(x.toFixed(6));
  const elastic = t/(t-c)**2;
  const K = u-elastic*(u-c)**2;
  return `这是分段能量题，不需要补数值。令 q=x/D、E₀=MgD sinθ：${c}D 首次接触前弹簧力为零；${t}D 瞬停，故 ½k(${t-c}D)²=${t}E₀，k=2×${t}Mg sinθ/(${(t-c)**2}D)。总能 E=${t}E₀；重力势能 Ug=(${t}−q)E₀，弹性势能 Us=[${t}/${(t-c)**2}]max(q−${c},0)²E₀。0、${p}D 三能量柱 (K,Ug,Us)/E₀ 为 (0,${t},0) 与 (${p},${t-p},0)。${u}D 动能约 ${f(K)}E₀，${v}D 动能为 ${v}E₀；${Math.abs(K-v)<1e-9?'两处一样快':(K>v?u:v)+'D 处更快'}。常接弹簧不能代替该装置`;
}

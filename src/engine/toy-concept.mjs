// Opt-in pure semantic gate; never applies to a model plan or writes to the scene.
export function toyUnwindConcept(input) {
  if (typeof input !== 'string') return null;
  const t=input.normalize('NFKC').replace(/\s+/g,'');
  const facts=[
    /玩具X[、,和与]Y/, /竖直轴/, /无明显摩擦|摩擦可忽略|无摩擦/,
    /半径均为r0/, /长度[lℓ]0的绳分别完全卷/,
    /I_Y=I_X\/2/, /两者初始静止/, /大小为F0的恒定水平力/,
    /绳不打滑/, /绳刚完全解绕.{0,8}脱离/
  ];
  if (!facts.every(x=>x.test(t)) || /有滑动|会打滑|摩擦不可忽略|初始角速度不同/.test(t)) return null;
  return {
    canBuild:false,
    reason:'当前不模拟绳在特定转角完全解绕和脱离，不能以普通持续扭矩动画替代。',
    points:[
      '两玩具均从静止开始；每根绳完全解绕前经过同样长度 ℓ₀，拉力相同，所以各做功 W=F₀ℓ₀。',
      '由功—能定理，½I_Xω_X²=F₀ℓ₀，故 ω_X=√(2F₀ℓ₀/I_X)。',
      '在同样转动能量下，转动惯量更小的玩具角速度更大。I_Y=I_X/2，所以 ω_Y/ω_X=√2；这不要求同一个解绕时间。',
      '无滑动时，绳端条件为 Δφ=ℓ₀/r₀；真实仿真必须在每个玩具各自达到条件时停止施加拉绳扭矩。'
    ]
  };
}

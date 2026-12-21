// materials.js — 3D 物理沙盘材质库（暗色摄影棚 · 仪器级高级感）
// 约定：全部 MeshPhysicalMaterial，参数取 PBR 实测量级（metalness 金属度 / roughness 微表面
// 粗糙度 0 镜面→1 哑光 / envMapIntensity 环境反射倍率）；贴图逐张独立降级，单张失败不 throw。
// O-005 第一批：程序化细节贴图统一走可降级管线（分辨率 + 各向异性随 qTier），
// 金属拉丝/石材/橡胶塑料微粗糙/水纹全部确定性生成（A/B 与永久测试可复现）。
import * as THREE from 'three';

const TEX = './assets/textures/'; // 贴图根路径，文件名为跨代理固定契约

// repeat 约定：marble 滑道细长，(4,2) 平铺防纹理拉伸；wood 块料 (1,1) 保持原比例
const REPEAT_MARBLE = { x: 4, y: 2 };
const REPEAT_WOOD = { x: 1, y: 1 };
const ANISOTROPY = 8; // 高档各向异性过滤 8：斜视角下高光纹理更锐利，画质/性能平衡值（上限 16）
const QUALITY_SIZE_SCALE = [0.25, 0.5, 1.0];   // q0/q1/q2 程序化贴图边长比例
const QUALITY_ANISO_SCALE = [0.125, 0.5, 1.0]; // q0 保底 1，q1 半采样，q2 全采样

// ----------  deterministic value noise（A/B 证据不得被 Math.random 抖动污染） ----------
function hash2i(x, y, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 974711391)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967295;
}
function smooth01(t) { return t * t * (3 - 2 * t); }
function valueNoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = smooth01(fx), sy = smooth01(fy);
  const a = hash2i(ix, iy, seed), b = hash2i(ix + 1, iy, seed);
  const c = hash2i(ix, iy + 1, seed), d = hash2i(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y, seed, octaves = 4) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / Math.max(1e-6, norm);
}
function clamp01(v) { return Math.min(1, Math.max(0, v)); }
function makeCanvas(S) {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  return [c, c.getContext('2d')];
}
function bakeManagedCanvas(entry, S) {
  const [c, ctx] = makeCanvas(S);
  entry.paint(ctx, S);
  return c;
}

// 高度场 → tangent-space 法线图。边缘按环绕采样，repeat 平铺不产生接缝亮线。
function putNormalMap(ctx, S, heightAt, strength) {
  const img = ctx.createImageData(S, S);
  const h = (x, y) => heightAt((x + S) % S, (y + S) % S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
    const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1);
    const i = (y * S + x) * 4;
    img.data[i] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
    img.data[i + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
    img.data[i + 2] = Math.round(((inv) * 0.5 + 0.5) * 255);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// ---------- 可降级程序化贴图注册表 ----------
// entry.variants 只在切档时按需烘焙；image 替换后 needsUpdate 让 WebGL 重新分配真实尺寸，
// 因此 q0 是真实 1/4 边长（1/16 像素量），不是“只改参数自称降载”。
const managedTextures = [];
let materialQualityTier = 2;
function managedTexture(name, baseSize, paint, { srgb = false, repeat = null, anisotropy = ANISOTROPY } = {}) {
  const entry = { name, baseSize, paint, variants: new Map(), baseAnisotropy: anisotropy, tex: null };
  const image = bakeManagedCanvas(entry, baseSize);
  entry.variants.set(baseSize, image);
  const tex = new THREE.CanvasTexture(image);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  if (repeat) tex.repeat.set(repeat.x, repeat.y);
  entry.tex = tex;
  managedTextures.push(entry);
  return tex;
}

function proceduralQualityState() {
  return managedTextures.map((e) => ({
    name: e.name,
    baseSize: e.baseSize,
    width: e.tex.image && e.tex.image.width,
    height: e.tex.image && e.tex.image.height,
    anisotropy: e.tex.anisotropy,
    variants: [...e.variants.keys()].sort((a, b) => a - b),
  }));
}

function configureTransmissive(mat, cfg) {
  if (!mat) return;
  mat.transmission = cfg.transmission;
  mat.thickness = cfg.thickness || 0;
  mat.ior = cfg.ior || mat.ior;
  mat.transparent = cfg.transparent;
  mat.opacity = cfg.opacity;
  mat.depthWrite = false;
  if (cfg.attenuationColor != null) mat.attenuationColor = new THREE.Color(cfg.attenuationColor);
  if (cfg.attenuationDistance != null) mat.attenuationDistance = cfg.attenuationDistance;
  mat.needsUpdate = true;   // transmission/transparent 都进 shader define，切档必须重编译一次
  mat.userData.o005Transmission = cfg.transmission > 0;
}

// qTier 单一入口：阴影/分辨率由 viewport 管，程序化贴图尺寸、各向异性、玻璃/水透射在这里管。
export function setMaterialQuality(tier = 2, renderer = null) {
  tier = Math.max(0, Math.min(2, tier | 0));
  materialQualityTier = tier;
  const maxAniso = renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy
    ? renderer.capabilities.getMaxAnisotropy() : ANISOTROPY;
  for (const entry of managedTextures) {
    const target = Math.max(32, Math.round(entry.baseSize * QUALITY_SIZE_SCALE[tier]));
    if (!entry.variants.has(target)) entry.variants.set(target, bakeManagedCanvas(entry, target));
    const image = entry.variants.get(target);
    if (entry.tex.image !== image) {
      entry.tex.image = image;
      entry.tex.needsUpdate = true;
    }
    entry.tex.anisotropy = Math.max(1, Math.min(maxAniso, Math.round(entry.baseAnisotropy * QUALITY_ANISO_SCALE[tier])));
  }
  if (shared) {
    // 玻璃：高档真实 transmission（three 会启用高成本透射 pass）；低档显式回退传统 alpha，
    // 不是隐藏物体，而是保留可读性的低成本近似。
    configureTransmissive(shared.glass, tier > 0 ? {
      // hybrid glass：保留 alpha 让内部透明水体参与排序，同时 transmission 提供真实薄片折射。
      // 不能把 glass 改成 opaque transmission——three 的 transmission framebuffer 不含 transparent 水体，
      // 视觉上会把水槽内部整片糊成白板（O-005 AFTER 审查实测）。
      transmission: tier === 2 ? 0.22 : 0.12,
      thickness: 0.018, ior: 1.5, transparent: true, opacity: tier === 2 ? 0.17 : 0.15,
      attenuationColor: 0xd9eef5, attenuationDistance: 1.6,
    } : { transmission: 0, thickness: 0, transparent: true, opacity: 0.14, attenuationColor: 0xdfe9ee, attenuationDistance: 2.4 });
    // 水体：透射+少量 alpha 混合的 Hybrid。真正折射由 glass/transmission 承担，水体在高档补体积 attenuation，
    // 低档回到原 alpha 合约，保证排序和性能都有明确降级路径。
    configureTransmissive(shared.water, tier > 0 ? {
      transmission: tier === 2 ? 0.24 : 0.12,
      thickness: 0.42, ior: 1.333, transparent: true, opacity: tier === 2 ? 0.56 : 0.50,
      attenuationColor: 0x5db7d7, attenuationDistance: 0.86,
    } : { transmission: 0, thickness: 0, transparent: true, opacity: 0.42, attenuationColor: 0x2f7fae, attenuationDistance: 0.86 });
  }
  return materialQualityState();
}

export function materialQualityState() {
  return {
    tier: materialQualityTier,
    proceduralCount: managedTextures.length,
    textures: proceduralQualityState(),
    glass: shared && shared.glass ? {
      transmission: shared.glass.transmission, thickness: shared.glass.thickness,
      transparent: shared.glass.transparent, opacity: shared.glass.opacity,
      enabled: !!shared.glass.userData.o005Transmission,
    } : null,
    water: shared && shared.water ? {
      transmission: shared.water.transmission, thickness: shared.water.thickness,
      transparent: shared.water.transparent, opacity: shared.water.opacity,
      enabled: !!shared.water.userData.o005Transmission,
    } : null,
  };
}

// ---------- 程序化贴图画笔 ----------
function paintGrayNoise(ctx, S, seed, base, amp, scale) {
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = x / S, ny = y / S;
    const n = fbm(nx * scale, ny * scale, seed, 4);
    const fine = (hash2i(x, y, seed + 31) - 0.5) * 0.20;
    const v = Math.round(255 * clamp01(base + (n - 0.5) * amp + fine * amp));
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function paintBrushedRoughness(ctx, S, seed, base = 0.39, spread = 0.22) {
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = x / S, ny = y / S;
    const band = fbm(0.13, ny * 30, seed, 3);
    const scratch = (hash2i(y, Math.floor(nx * 10), seed + 11) - 0.5) * 0.11;
    const fine = (fbm(nx * 92, ny * 7, seed + 5, 2) - 0.5) * 0.045;
    const v = Math.round(255 * clamp01(base + (band - 0.5) * spread + scratch + fine));
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function brushedHeight(x, y, S, seed) {
  const nx = x / S, ny = y / S;
  return fbm(0.2, ny * 34, seed, 3) * 0.78 + fbm(nx * 92, ny * 5, seed + 7, 2) * 0.22;
}
function noiseHeight(scale, seed) {
  return (x, y, S) => fbm((x / S) * scale, (y / S) * scale, seed, 4);
}
function waterHeight(x, y, S) {
  const nx = x / S, ny = y / S;
  return 0.48
    + 0.18 * Math.sin((nx * 5.0 + ny * 1.7) * Math.PI * 2)
    + 0.13 * Math.sin((nx * -2.4 + ny * 6.2) * Math.PI * 2 + 0.8)
    + 0.20 * (fbm(nx * 7, ny * 7, 913, 3) - 0.5);
}
function paintStoneAlbedo(ctx, S) {
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = x / S, ny = y / S;
    const mineral = fbm(nx * 8, ny * 8, 431, 4);
    const pore = fbm(nx * 42, ny * 42, 432, 2);
    const vein = Math.pow(1 - Math.abs(fbm(nx * 4.5, ny * 4.5, 433, 3) - 0.5) * 2, 18);
    const v = 238 + (mineral - 0.5) * 12 + (pore - 0.5) * 5 - vein * 8;
    const i = (y * S + x) * 4;
    img.data[i] = Math.round(clamp01((v + 2) / 255) * 255);
    img.data[i + 1] = Math.round(clamp01((v + 1) / 255) * 255);
    img.data[i + 2] = Math.round(clamp01((v - 2) / 255) * 255);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function paintWoodFallback(ctx, S) {
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = x / S, ny = y / S;
    const wobble = fbm(nx * 2.2, ny * 5.2, 771, 3);
    const ring = 0.5 + 0.5 * Math.sin((nx * 11 + wobble * 2.8) * Math.PI * 2);
    const pore = fbm(nx * 55, ny * 9, 772, 2);
    const t = clamp01(0.28 + ring * 0.34 + (pore - 0.5) * 0.18);
    const i = (y * S + x) * 4;
    img.data[i] = Math.round(105 + 92 * t);
    img.data[i + 1] = Math.round(64 + 61 * t);
    img.data[i + 2] = Math.round(34 + 35 * t);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function paintSunGranulation(ctx, S) {
  // 经纬度展开的太阳米粒组织：经度采样先映射到单位圆，噪声在 UV 横向天然周期连续，
  // 不会像第一批“贴图空间圆斑”那样在球面 UV 上留下错误经缝。明暗只表示米粒/亮网，
  // 真正的视角临边昏暗由材质 shader 按 N·V 计算（见 applySunLimbDarkening）。
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = x / S, ny = y / S;
    const th = nx * Math.PI * 2;
    const cx = Math.cos(th), sx = Math.sin(th);
    const large = fbm((cx + 1.31) * 2.15, ny * 3.1 + sx * 0.72, 501, 4);
    const cells = fbm((cx + 2.17) * 9.4, ny * 11.2 + sx * 2.05, 502, 4);
    const fine = hash2i(x, y, 503) - 0.5;
    const granule = Math.pow(clamp01((cells - 0.30) * 1.85), 1.35);
    const brightNetwork = Math.pow(1 - Math.abs(large - 0.5) * 2, 5);
    const v = 164 + 74 * granule + 28 * brightNetwork + fine * 9;
    const q = Math.round(255 * clamp01(v / 255));
    const i = (y * S + x) * 4;
    img.data[i] = q;
    img.data[i + 1] = Math.round(q * 0.965);
    img.data[i + 2] = Math.round(q * 0.91);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// 恒星临边昏暗是视角相关现象，不可能由静态经纬贴图正确表达。这里只给 sun 材质
// 增加 8 行 shader：在标准光照材质的 emissive 合成后按 N·V 衰减，仍走 three 原管线，
// 无后处理 pass、无额外 draw call；q0 不需要特殊降级（成本不足一条纹理采样）。
function applySunLimbDarkening(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        float o005SunNdV = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float o005SunLimb = mix(0.56, 1.0, pow(o005SunNdV, 0.62));
        totalEmissiveRadiance *= o005SunLimb;
      }`
    );
  };
  mat.customProgramCacheKey = () => 'o005-sun-view-limb-v1';
  mat.userData.o005SunViewLimb = true;
  mat.userData.o005CelestialUpgrade = 'procedural-granulation+view-dependent-limb-darkening';
}

// 逐张加载：失败只 console.warn 并返回 null，由上层降级为程序化材质
async function loadTex(url, { srgb = false, repeat = null } = {}) {
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace; // 颜色图必须 sRGB 解码，否则整体偏亮发灰
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; // 环绕平铺，repeat 才能无缝拼接
    tex.anisotropy = ANISOTROPY;
    if (repeat) tex.repeat.set(repeat.x, repeat.y);
    return tex;
  } catch {
    console.warn(`[materials] 贴图缺失，已降级: ${url}`);
    return null;
  }
}

// 程序化环境球（用户实锤：铬球反射的是网图 HDRI 摄影棚——柔光箱/白反光板/暗房间在场景里
// 都不存在，两张皮）。env 内容按主视口真实三灯位生成：主光暖柔光箱 (4.5,7.5,3.5)、
// 冷灰补光 (-5,3.5,-4)、冷色轮廓条 (-3.5,5.5,-5.5)、石墨地面微回弹、0x0b0c0e 暗幕。
// 金属/清漆反射的都是「场景里真存在的光」，主视口与缩略图共用同一份。
let sharedEnv = null;
export function createEnvironment(renderer) {
  if (sharedEnv) return sharedEnv;
  const env = new THREE.Scene();
  env.background = new THREE.Color(0xf4f2ec);
  const panel = (w, h, color, intensity, pos) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
    return m;
  };
  // Dieter Rams 暖白光学展台：顶置高亮柔光箱 + 腰部深石板地平线反射带，令金属球在浅色背景上拥有锐利深色轮廓边
  panel(8.5, 5.5, 0xfffdf8, 3.3, [4.5, 8.2, 3.5]);    // 主暖白柔光箱
  panel(6.8, 4.4, 0xdbeafe, 1.75, [-5.5, 4.8, -4]);   // 冷天光侧补光板
  panel(7.4, 2.4, 0xfef3c7, 1.45, [3.2, 5.8, -5.8]);  // 暖调背光轮廓柔带
  { // 360° 腰部深石墨地平线反射环：赋予铬钢/黄铜/清漆球体清晰菲涅耳边缘，彻底根治浅底泛白隐身
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(26, 26, 5.6, 40, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x1e2533, side: THREE.BackSide })
    );
    band.position.y = 0.7;
    env.add(band);
  }
  { // 暖矿石地面漫反射回弹
    const g = new THREE.Mesh(new THREE.PlaneGeometry(38, 38),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xcbc6bc).multiplyScalar(0.75) }));
    g.rotation.x = Math.PI / 2; g.position.y = -3.6; env.add(g);
  }
  { // 暖灰白画廊天穹
    const shell = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xeae6dc).multiplyScalar(1.05), side: THREE.BackSide }));
    env.add(shell);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  sharedEnv = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  return sharedEnv;
}

// 单例缓存（MAT-68）：registry.celestial 的环 mesh 需跨模块复用这里的 saturnRing；
// workbench/legacy 各自 await 一次，重复调用幂等返回同一份（材质全 app 生命周期只读共享）
let shared = null;

// 同步取已构建的材质表；createMaterials() 完成前为 null，下游按"缺贴图跳过"契约降级
export function getSharedMaterials() {
  return shared;
}

export async function createMaterials() {
  if (shared) return shared;
  const [marbleC, marbleR, marbleN, woodC, woodR, woodN, saturnC, jupiterC, marsC, ringC] = await Promise.all([
    loadTex(`${TEX}marble/color.jpg`, { srgb: true, repeat: REPEAT_MARBLE }),
    loadTex(`${TEX}marble/roughness.jpg`, { repeat: REPEAT_MARBLE }), // 粗糙度/法线图保持默认线性色彩空间
    loadTex(`${TEX}marble/normal.jpg`, { repeat: REPEAT_MARBLE }),
    loadTex(`${TEX}wood/color.jpg`, { srgb: true, repeat: REPEAT_WOOD }),
    loadTex(`${TEX}wood/roughness.jpg`, { repeat: REPEAT_WOOD }),
    loadTex(`${TEX}wood/normal.jpg`, { repeat: REPEAT_WOOD }), // MAT-66：法线图，线性色彩空间
    loadTex(`${TEX}planet/saturn_color.jpg`, { srgb: true }),
    loadTex(`${TEX}planet/jupiter_color.jpg`, { srgb: true }), // MAT-67：盘上已有、此前未加载
    loadTex(`${TEX}planet/mars_color.jpg`, { srgb: true }),    // MAT-67：同上
    loadTex(`${TEX}planet/saturn_ring.png`, { srgb: true }),
  ]);

  // O-005 程序化细节组：全部 256² 高档母版，q1/q0 由 setMaterialQuality 真降到 128²/64²。
  const steelBrushR = managedTexture('steel-brushed-roughness', 256, (ctx, S) => paintBrushedRoughness(ctx, S, 101, 0.40, 0.24));
  const steelBrushN = managedTexture('steel-brushed-normal', 256, (ctx, S) => putNormalMap(ctx, S, (x, y) => brushedHeight(x, y, S, 102), 2.8));
  const brassBrushR = managedTexture('brass-brushed-roughness', 256, (ctx, S) => paintBrushedRoughness(ctx, S, 121, 0.30, 0.18));
  const rubberR = managedTexture('rubber-micro-roughness', 256, (ctx, S) => paintGrayNoise(ctx, S, 211, 0.93, 0.12, 34));
  const microN = managedTexture('micrograin-normal', 256, (ctx, S) => {
    const hf = noiseHeight(36, 212);
    putNormalMap(ctx, S, (x, y) => hf(x, y, S), 1.35);
  });
  const plasticR = managedTexture('plastic-micro-roughness', 256, (ctx, S) => paintGrayNoise(ctx, S, 221, 0.58, 0.15, 28));
  const stoneC = managedTexture('limestone-albedo', 256, (ctx, S) => paintStoneAlbedo(ctx, S), { srgb: true, repeat: { x: 9, y: 9 } });
  const stoneR = managedTexture('limestone-roughness', 256, (ctx, S) => paintGrayNoise(ctx, S, 231, 0.82, 0.16, 18), { repeat: { x: 9, y: 9 } });
  const stoneN = managedTexture('limestone-normal', 256, (ctx, S) => {
    const hf = noiseHeight(22, 232);
    putNormalMap(ctx, S, (x, y) => hf(x, y, S), 1.15);
  }, { repeat: { x: 9, y: 9 } });
  const waterN = managedTexture('water-ripple-normal', 256, (ctx, S) => putNormalMap(ctx, S, (x, y) => waterHeight(x, y, S), 1.6), { repeat: { x: 2.5, y: 2.5 } });
  const sunSurface = managedTexture('sun-granulation-equirect', 256, (ctx, S) => paintSunGranulation(ctx, S), { srgb: true, anisotropy: 2 });
  const woodFallbackC = managedTexture('wood-fallback-albedo', 256, (ctx, S) => paintWoodFallback(ctx, S), { srgb: true, repeat: REPEAT_WOOD });

  const mats = {
    // 铬钢球（主角）：抛光铬实测反射率 ≈0.9，metalness 1 + roughness 0.06 得锐利镜面高光；
    // 刻意不加拉丝贴图——它是 p64 的“普通平滑金属”负向对照。
    chrome: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06, envMapIntensity: 1.25 }),
    // 暗钢支架：metalness 0.78 模拟表面微氧化层；确定性方向拉丝 roughness+normal 驱动高光，
    // anisotropy 让高光沿机加纹理方向拉伸（与 chrome 的各向同性镜面形成可测负向对照）。
    steelDark: new THREE.MeshPhysicalMaterial({
      color: 0x526072, metalness: 0.78, roughness: 1.0, envMapIntensity: 1.0,
      roughnessMap: steelBrushR, normalMap: steelBrushN, normalScale: new THREE.Vector2(0.28, 0.28),
      anisotropy: 0.78, anisotropyRotation: Math.PI / 2,
    }),

    // 抛光大理石滑道：有图时 color 置白防染色（map 与 color 相乘），roughness 1.0 交由贴图全权驱动
    marble: new THREE.MeshPhysicalMaterial({
      color: marbleC ? 0xffffff : 0xe8e5df, // 降级基色取卡拉拉白米色调
      roughness: marbleR ? 1.0 : 0.18, // 无粗糙度贴图时 0.18 ≈ 抛光石材实测
      ...(marbleC && { map: marbleC }),
      ...(marbleR && { roughnessMap: marbleR }),
      ...(marbleN && { normalMap: marbleN, normalScale: new THREE.Vector2(0.68, 0.68) }), // normalScale 抑制法线强度防凹凸过假
      metalness: 0, // 石材为电介质，无金属反射
      clearcoat: 1.0, clearcoatRoughness: 0.055, // 清漆层模拟大理石打蜡抛光面，反光滑道质感关键
      envMapIntensity: 1.0,
    }),

    // 橡木块：木料为电介质；normal.jpg + 轻清漆表现木蜡油半哑光表面。
    // 缺图降级不再是纯色：程序化木纹 color + 可降级的粗糙度变化。
    wood: new THREE.MeshPhysicalMaterial({
      color: woodC ? 0xffffff : 0xffffff,
      roughness: woodR ? 1.0 : 0.72,
      ...(woodC ? { map: woodC } : { map: woodFallbackC }),
      ...(woodR ? { roughnessMap: woodR } : { roughnessMap: plasticR }),
      ...(woodN && { normalMap: woodN, normalScale: new THREE.Vector2(0.58, 0.58) }),
      clearcoat: 0.16, clearcoatRoughness: 0.42,
      envMapIntensity: 0.58,
    }),

    // 橡胶球：近全哑光电介质；微粗糙 + 微法线颗粒，近景不再是平滑塑料球
    rubber: new THREE.MeshPhysicalMaterial({
      color: 0x334155, roughness: 1.0, metalness: 0,
      roughnessMap: rubberR, normalMap: microN, normalScale: new THREE.Vector2(0.20, 0.20),
    }),

    // 哑光塑料：粗糙度不再是恒定常数，微起伏保留教学器材外壳的半哑光均匀感
    mattePlastic: new THREE.MeshPhysicalMaterial({
      color: 0x9aa0a6, roughness: 1.0, metalness: 0, clearcoat: 0.06,
      roughnessMap: plasticR, normalMap: microN, normalScale: new THREE.Vector2(0.10, 0.10),
    }),

    // 粉笔：0xd8d5cf 暖白近全哑光，矿物质微颗粒
    chalk: new THREE.MeshPhysicalMaterial({
      color: 0xd8d5cf, roughness: 1.0, metalness: 0,
      roughnessMap: rubberR, normalMap: microN, normalScale: new THREE.Vector2(0.15, 0.15),
    }),

    // 黄铜展台：抛光黄铜反射率 ≈0.8，细拉丝 roughness + 各向异性缎面高光
    brass: new THREE.MeshPhysicalMaterial({
      color: 0xb4883e, metalness: 0.94, roughness: 1.0, envMapIntensity: 1.18,
      roughnessMap: brassBrushR, normalMap: steelBrushN, normalScale: new THREE.Vector2(0.16, 0.16),
      anisotropy: 0.55, anisotropyRotation: Math.PI / 2,
      clearcoat: 0.22, clearcoatRoughness: 0.3,
    }),

    // 博朗工业实色教具材质（Dieter Rams 展台多体高辨识度错色）
    kleinBlue: new THREE.MeshPhysicalMaterial({
      color: 0x1d4ed8, metalness: 0.28, roughness: 1.0, envMapIntensity: 0.95,
      roughnessMap: plasticR, clearcoat: 0.48, clearcoatRoughness: 0.18,
    }),
    signalOrange: new THREE.MeshPhysicalMaterial({
      color: 0xea580c, metalness: 0.12, roughness: 1.0, envMapIntensity: 0.85,
      roughnessMap: plasticR, clearcoat: 0.56, clearcoatRoughness: 0.16,
    }),
    titanium: new THREE.MeshPhysicalMaterial({
      color: 0x334155, metalness: 0.72, roughness: 1.0, envMapIntensity: 1.05,
      roughnessMap: steelBrushR, normalMap: steelBrushN, normalScale: new THREE.Vector2(0.22, 0.22),
      anisotropy: 0.68, anisotropyRotation: Math.PI / 2,
      clearcoat: 0.22, clearcoatRoughness: 0.28,
    }),

    // 恒星（天体场景）：自发光为主，经纬连续程序化米粒组织随质量档真实降分辨率；
    // 视角相关临边昏暗由 applySunLimbDarkening 在标准管线内计算。
    sun: new THREE.MeshStandardMaterial({
      color: 0xffc46b, emissive: 0xff9a2a, emissiveIntensity: 1.38, roughness: 1, metalness: 0,
      map: sunSurface, emissiveMap: sunSurface,
    }),

    // 土星本体：气态行星以漫射为主，roughness 0.95 消除镜面高光
    saturn: new THREE.MeshPhysicalMaterial({
      color: saturnC ? 0xffffff : 0xc9b38a, // 降级为云带米金色
      roughness: 0.95, metalness: 0,
      envMapIntensity: 0.35,
      ...(saturnC && { map: saturnC }),
    }),

    // 木星本体：条带云层 + 大红斑贴图，降级米棕条带色
    jupiter: new THREE.MeshPhysicalMaterial({
      color: jupiterC ? 0xffffff : 0xc8a678,
      roughness: 0.95, metalness: 0,
      envMapIntensity: 0.35,
      ...(jupiterC && { map: jupiterC }),
    }),

    // 火星本体：锈红氧化铁表面贴图，降级铁锈红
    mars: new THREE.MeshPhysicalMaterial({
      color: marsC ? 0xffffff : 0xb5623c,
      roughness: 0.95, metalness: 0,
      envMapIntensity: 0.35,
      ...(marsC && { map: marsC }),
    }),

    // 土星环：PNG 自带 alpha 故 transparent；depthWrite false 防半透明环片深度排序错误；双面可见
    saturnRing: ringC ? new THREE.MeshPhysicalMaterial({
      map: ringC, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.85, metalness: 0,
    }) : null, // 契约：环图缺失返回 null，下游跳过渲染环

    // 反光地板覆层：legacy 暗色摄影棚专用，O-005 不改动 classic 视觉合约
    floorOverlay: new THREE.MeshPhysicalMaterial({ color: 0x0a0a0c, roughness: 0.5, metalness: 0, transparent: true, opacity: 0.9 }),

    // 水（U-LIQ 液体）：微波动法线 + 档位化透射/体积 attenuation；depthWrite 关闭防透明排序吃面
    water: new THREE.MeshPhysicalMaterial({
      color: 0x2f7fae, roughness: 0.075, metalness: 0, transparent: true, opacity: 0.42,
      depthWrite: false, envMapIntensity: 1.05, clearcoat: 0.45, clearcoatRoughness: 0.08,
      normalMap: waterN, normalScale: new THREE.Vector2(0.16, 0.16),
    }),

    // 玻璃（U-LIQ 水槽壁/底）：高档 transmission 物理透射，低档 alpha 降级（setMaterialQuality 统一切换）
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xdfe9ee, roughness: 0.035, metalness: 0, transparent: true, opacity: 0.14,
      depthWrite: false, envMapIntensity: 1.25, clearcoat: 0.22, clearcoatRoughness: 0.04,
    }),

    // 冰：淡冰蓝近镜面+清漆膜，微法线破除完全均匀的塑料感
    ice: new THREE.MeshPhysicalMaterial({
      color: 0xd7ecf4, roughness: 0.08, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.12,
      normalMap: microN, normalScale: new THREE.Vector2(0.08, 0.08), envMapIntensity: 1.1,
    }),

    // 绳：深暖亚麻棕全哑光，在暖白展台背景高对比清晰可见；微米级纤维粗糙/法线
    // 复用确定性程序纹理，避免绳索成为材质库内最后的未参数化纯色孤岛。
    rope: new THREE.MeshPhysicalMaterial({
      color: 0x6b5335, roughness: 1.0, metalness: 0,
      roughnessMap: plasticR, normalMap: microN, normalScale: new THREE.Vector2(0.18, 0.18),
    }),

    // Dieter Rams 暖矿石实验台面板：程序化石灰岩 albedo/粗糙度/法线，近景有细腻矿物颗粒
    floor: new THREE.MeshPhysicalMaterial({
      color: 0xddd9d0, roughness: 1.0, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.48,
      map: stoneC, roughnessMap: stoneR, normalMap: stoneN, normalScale: new THREE.Vector2(0.20, 0.20),
    }),
  };
  applySunLimbDarkening(mats.sun);
  shared = mats;
  setMaterialQuality(materialQualityTier);   // 无 renderer 时先按当前档装配材质结构；aniso 随后由 viewport 精确封顶
  return mats;
}

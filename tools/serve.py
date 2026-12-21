#!/usr/bin/env python3
"""开发服务器：静态托管（补 .mjs MIME + 禁缓存）+ POST /api/parse-question（兼容别名 /api/parse-image）题图解析代理。

密钥纪律：key 只从环境变量 MECHANICA_STEP_KEY 或本地未跟踪文件 tools/server/step_key.txt 读取；
不写日志、不回显、不进错误消息。解析失败返回可展示的普通错误文案。
"""
import http.server, sys, json, os, time, urllib.request, urllib.error, re, tempfile
from pathlib import Path
from staged_track_contract import prompt as staged_track_prompt, validate as validate_staged_track
from explicit_text_contract import validate_explicit_text_plan

ROOT = Path(__file__).resolve().parent.parent
# 模型通道（支持环境变量覆盖以接入本地 Ollama / vLLM 等完全离线模型，默认连接本机 15730 模型池）：
# 实测路由优先级：文字/修订/导师/题图统一走 DeepSeek v4.1 Flash（jk/deepseek-v4-1-flash-261017），
# 异常时自动容灾回退至 glm / ark / step 备用链。
STEP_URL = os.environ.get("MECHANICA_LLM_URL", "http://127.0.0.1:15730/v1/chat/completions").strip()


def _dedupe_model_chain(items):
    """fallback 链统一语义：保序去重（第一次出现的位置即唯一链位）。
    原始 env 若误写 m,m，不形成第二次隐藏重试；/api/status、usageMeta 与
    agent-eval harness 都使用这同一条规范化链，避免记账口径分叉。"""
    out, seen = [], set()
    for x in items:
        m = str(x or "").strip()
        if m and m not in seen:
            seen.add(m)
            out.append(m)
    return out


TEXT_MODELS = _dedupe_model_chain(os.environ.get(
    "MECHANICA_TEXT_MODELS",
    "jk/deepseek-v4-1-flash-261017,zhipu-glm/glm-5.3,volc-ark/ark-code-latest,stepfun/step-5"
).split(","))
VISION_MODELS = _dedupe_model_chain(os.environ.get(
    "MECHANICA_VISION_MODELS",
    "jk/deepseek-v4-1-flash-261017,volc-ark/ark-code-latest,stepfun/step-5"
).split(","))
STEP_MODEL = TEXT_MODELS[0] if TEXT_MODELS else "jk/deepseek-v4-1-flash-261017"
MAX_BODY = 8 * 1024 * 1024          # 8MB 图片上限
FAST_TIMEOUT = 28                    # 极速主力模型单次尝试超时 s
CALL_TIMEOUT = 90                    # 代理兜底尝试超时 s
DIRECT_TIMEOUT = 70                  # 深度推理兜底模型直连超时 s

PARSE_PROMPT = """你是大学物理题解析器。看图中的物理题，输出严格 JSON（不要 markdown 代码块，不要解释文字），schema：
{
 "questionType": "题型短语",
 "kind": "题型类别：斜面/抛体类留空，两球碰撞留空，天体引力填 astro，转台/角动量/转动惯量/转盘落物类填 rotation，定滑轮/阿特伍德/两侧悬挂类填 atwood，弹簧振子/胡克定律类填 spring，铰链/复摆/刚性杆摆类填 hinge，陀螺进动类填 gyroscope",
 "emFamily": "电磁题族：共盒匀强E/B速度选择器填 velocitySelector；速度选择+纯磁场偏转双区质谱仪填 massSpectrometer；其它情况填 null 或省略",
 "goal": "实验或求解目标",
 "motion": "projectileToSlope（从坡面起飞再落回同一斜面）|slidingPair（板上相对滑动）|projectile（抛体）|其他省略",
 "flight": {"horizontal":是否水平飞出, "time":题给飞行秒数, "sin":题给倾角正弦, "cos":题给倾角余弦},
 "symbolic": "只给字母未给数值的定量题填布尔 true，其他省略",
 "gravity": 数值m/s2 或 null,
 "linearDragPair": "双球从同高同时静止竖直下落，题面明示一侧无阻力、另一侧正线性阻力且给出系数时，填 {schema:1,law:linear,resisted:left或right,bKgPerSec:题给系数}。只返回两个可动球，明确给位置、相同质量、零初速度和重力；不要加地面、第二阻力、外力。左右世界 x 从小到大，不按实体数组顺序。与单球 linearDrag 互斥。",
 "linearDrag": "仅文字明确指定单球竖直下落、正线性阻力 F_d=bv（并给 m、g、b、初位置与初速度）时填 {schema:1,law:linear,bKgPerSec:题给系数}；否则省略",
 "removals": ["要从当前场景删除的既有对象名称或类型（用户明确要求删除/去掉/拿走时才给），没有则空数组"],
 "entities": [
   {"type": "ramp|sphere|box|cylinder|ground|tank|pressureProbe|celestial|pulley|conveyor|track|curvedRamp|bowl|waveFloor|gyroscope|field|detector|timer",
    "name": "实体名",
    "given": {"angleDeg":数值, "length":数值m, "height":数值m, "width":数值m, "radius":数值m, "mass":数值kg, "density":数值kg/m³, "friction":数值, "restitution":数值, "velocity":[vx,vy,vz], "force":[fx,fy,fz], "forceDuration":秒, "angvel":[wx,wy,wz], "position":[x,y,z], "fixed":1或0},
    "params": "可选机读结构/区域参数对象：field 写电磁场区域、detector 写探测屏、旋转机构按下述规则填写；未知键会被客户端拒绝",
    "physics": "可选机读物理接口对象：带电粒子必须写 charge 与 integrator=boris；旋转刚体写 inertia/integrator",
    "confidence": 0到1}
 ],
 "observations": ["要求观察或求解的量"],
 "anchorPoints": ["固定点/支撑点/悬挂点描述，没有则空数组"],
 "keyPoints": ["题目关键点（关键位置/时刻/事件），没有则空数组"],
 "environment": "环境条件短语（如：光滑水平面、不计空气阻力），没有则空字符串",
 "unknowns": ["图中未给出的量（不要编造数值）"],
 "teaching": [{"moment":"教学触发时机（枚举）：release=释放/启动瞬间|contact=碰撞/接触/绳绷紧|highest=最高点/折返点|lowest=最低点|ground=落地/触底|turn=水平折返/弹簧最大伸缩|leaveSurface=脱离接触抛离|equilibrium=达到平衡静止|sinkFloat=浮沉平衡|at=指定秒数节点|end=收尾总结", "atSec":"仅题面给出明确时刻时填秒数并写 timeSource=given，否则省略", "nth":"可选整数（1起）：如第1次/第2次碰撞、第2次折返", "title":"场景贴纸标题（≤10字）", "formula":"此刻对应的纯符号物理公式（如 a=(m_1-m_2)g/(m_1+m_2) 或 1/2*m_A*v_0^2 = 1/2*k*Δx^2 + 1/2*m_A*v_A^2 + 1/2*m_B*v_B^2，下标统一用英文字母或数字如 v_A, E_k, x_max，严禁把中文词组写进公式或下标）", "note":"此刻场景内看什么、对应题干哪个条件或求解量（≤40字）", "shot":"语义镜头意图（仅限枚举）：overview=全景总览|follow=跟随主体|closeup=局部微距特写|pair=双体/连接件同框（严禁输出相机坐标或角度）", "focus":"贴纸锚点与镜头焦点（必填实体名或弹簧/绳部件名）"}],
 "uncertain": ["题图未明示、你按惯例处理但需用户确认的内容，没有则空数组"],
 "joint": {"type":"revolute或prismatic","from": 实体索引, "to": 实体索引, "axis": [1,0,0], "limits": [0.15, 1.05], "anchor1": [0,0.14,0], "anchor2": [0,0,0]},
 "attaches": [{"type":"spring","from":实体索引,"to":实体索引,"stiffness":数值N/m,"restLength":数值m,"damping":数值}],
 "assumptions": ["你做的假设"],
 "confidence": 0到1
}
规则补充：
- kind 填 "rotation" 时给 joint：from=转台索引、to=滑块索引；axis 是单位向量（径向滑槽用 [1,0,0]）；limits 单位 m（默认 [0.15,1.05]）；anchor 相对体心（默认 [0,0,0]）。
- 转台初始角速度写在其 given.angvel = [0, ω, 0]。
- 复摆/铰链摆（kind 填 hinge）：摆杆写 box（given.length=杆长），悬点/锚点写 box 或 ground（given.position=锚点坐标，不可与摆杆同索引），joint 写 type:"revolute", from:悬点索引, to:摆杆索引, axis:[0,0,1]。
- 抛体用 sphere。抛体落斜面须保留 ramp 和角度，写 motion 和 flight，只填题给量。只在题给初速度时填 velocity；给飞行时间反求初速时不填。不得将落点距离当坡长，不得将下落高度当世界坐标。人物用原名，按质点建模。
- 混合搭建里用户要求"删除/去掉/拿走"某对象：把对象名或类型写进 removals（如 ["小球"]），不要假装它不存在。
- 线性落球写恰好一个 sphere，given.mass/position/velocity 与 gravity 按明确给定写，静止为 [0,0,0]，向下为负 vy。b 的单位 kg/s，不能拿 kg/m 的平方阻力替代；符号题、参数未给或平方律不得用假定线性阻尼或无阻力场替代。
- 同一固定引力中心的圆轨/亚圆速对照：恰好3个 celestial，给教学 G、gravity:0，orbitCompare:{schema:1,mode:"test-particles",center:中心索引,circular:圆轨索引,slow:较慢索引}。中心 given:{fixed:1,mass:题给中心质量kg,position:[0,0,0],velocity:[0,0,0]}；两试验粒子 given:{fixed:0,position:[共同半径m,0,0],velocity:[0,0,题给切速m/s]}，试验粒子不设质量、不互相引力、不跟中心反冲；不补写地板、额外力或理论坐标，不隐式改初速。G、μ、初速与半径须明确。
- 自静止的水平自由铰杠杆：中心水平铰轴，左/右各一个砝码，恰好4个 box（固定支座 given:{fixed:1}；梁、左、右给 {fixed:0,mass:题给质量kg,velocity:[0,0,0]}）。leverBalance:{schema:1,mode:"center-hinge",support:支座索引,beam:梁索引,left:左砝码索引,right:右砝码索引,armM:[左臂米数,右臂米数]}；不加普通 joint/attaches，工作台创建实际自由转轴与砝码刚接。不要改题面的中心/初角/左右位置、补未确认质量或预填求解。
- 一维双小车正碰：entities 恰含名为左车、右车的两个 box（given 各只有 mass、fixed:0、friction:0、restitution:题给共同值、velocity:[vx,0,0]），以及唯一水平 ground（given:{fixed:1,friction:0,restitution:0}）。左车沿 +x，右车静止；不返额外 params、physics、位置、关节、连接或碰撞结果。由工作台建真实轨道及两车碰撞。
- 只有文字正碰题明确要求两只固定光电门时，在上述三实体外附两条 type:"timer"，name 统一为「光电门 A」「光电门 B」。顶层 cartPhotogateRefs=[{gate:门A索引,target:它监测的小车索引},{gate:门B索引,target:它监测的小车索引}]；绝不按列表或画面方向猜。门的 given 仅可含 fixed:1、题面明说的 positionX/positionY/positionZ（或明示的完整三维 position，二者不可并存）、width（开口宽）、height（门高），一律用 SI 米。没给的量全部省略，由用户在审核中看到标明的默认。若没说监测哪辆车，在 uncertain 提醒澄清，绝不预填穿越时间、挡光结果、外力、绑成物理关节或把门变成挡板。
- 双车弹开（理想轻压簧只推不拉）：entities 只含左/右 box（given:{mass:题给kg, fixed:0,friction:0,velocity:[0,0,0]}）和唯一光滑水平 ground（given:{fixed:1,friction:0}）。cartRecoil:{schema:1,mode:"compression-only",left:左车索引,right:右车索引,track:轨面索引,compression:题给压缩米数}，attaches 恰为一个 {type:"spring",from:左车索引,to:右车索引,restLength:题给原长米数,stiffness:题给N/m,damping:0}；这只指定作用两端，不是永久连接。不给额外外力、初速、绳子或第二地面，勿预填题解。
- 双点电荷中点对照：两个固定 sphere，given 各仅 fixed:1 和世界三维 position，真空同量正电荷，左右沿 x 等距且中点无试探体。用 pointChargePair:{schema:1,left:左球索引,right:右球索引,chargeC:[左电荷,右电荷]}，chargeC 必须是库仑数值（1 nC=1e-9 C）；不要返回额外 field、粒子、地面、连接或预填电场/电势结果，由工作台创建与固定球关联的全空间场。只写题给坐标，缺量不猜。
- 电梯中的秤仅支持明确的左/中/右三组独立同期对照：同质量砝码、共同向上初速、左加速度朝上/中匀速/右加速度朝下、给定观察时长。entities 恰好六个 box；秤面的 given:{}，各砝码的 given:{mass:题给千克数}，不写 physics/params。用顶层 elevatorScale:{schema:1,v0:共同向上初速(m/s),duration:观察秒数,rows:[{scale:左秤面索引,load:左砝码索引,ay:正值},{scale:中秤面索引,load:中砝码索引,ay:0},{scale:右秤面索引,load:右砝码索引,ay:负值}]}。gravity 用题给重力模长；无地板、焊接、外力或教学预填读数。单部电梯分阶段不是这个布局，不猜补。
- 只做结构化提取，不解题，不复述推理，不判断选项。题面有多道独立题且目标不明时在 uncertain 指明需裁剪，不能拼接题目。不要猜图片被截断。
- teaching 可省略或最多3条简短事件提示，优先 release/contact/end，不估算时刻，不补剧本。无关、空值、空数组字段可省略。flight 仅抛体题使用。
- 纯符号题须保留符号到 unknowns，不能套用示例数值。电磁题若场区、粒子参数不全，只保留实体类型名称，列出缺项。滑块和木板分列，光滑地面只影响 ground。
示例五（速度选择器，参数以题为准；本例数值不得照抄）：{"questionType":"速度选择器","kind":"","emFamily":"velocitySelector","goal":"观察哪束粒子直线通过","gravity":null,"entities":[{"type":"field","name":"匀强电场","given":{"position":[0,1,0]},"params":{"schema":1,"field":"electric","vector":[0,2.7,0],"bounds":{"shape":"box","halfExtents":[1.2,0.75,0.7],"center":[0,1,0]},"enabled":true},"confidence":0.95},{"type":"field","name":"匀强磁场","given":{"position":[0,1,0]},"params":{"schema":1,"field":"magnetic","vector":[0,0,1.2],"bounds":{"shape":"box","halfExtents":[1.2,0.75,0.7],"center":[0,1,0]},"enabled":true},"confidence":0.95},{"type":"sphere","name":"标准粒子","given":{"radius":0.04,"position":[-1.05,1,0],"velocity":[2.25,0,0]},"physics":{"charge":{"schema":1,"q":0.00008,"mass":0.00004},"integrator":{"schema":1,"kind":"boris","substeps":8}},"confidence":0.9},{"type":"detector","name":"分析屏","given":{"position":[1.45,1,0]},"params":{"schema":1,"sx":0.9,"sy":1.1,"thickness":0.012,"enabled":true,"stopOnHit":false,"showGrid":true},"confidence":0.9}],"observations":["v=E/B 粒子直线穿屏"],"anchorPoints":[],"keyPoints":[],"environment":"忽略重力","unknowns":[],"uncertain":[],"joint":null,"attaches":[],"assumptions":[],"confidence":0.9}
输出纪律（不要在思考过程里起草完整 JSON，直接给最终结果）：所有数值必须是 JSON 数字（不要字符串、不要带单位）；实体不超过 16 个，无关实体一律不列；确需舍弃实体时保留与 observations 直接相关的，被舍弃的写进 unknowns 说明。
示例二（弹簧题，注意 attaches）：{"questionType":"弹簧振子","kind":"spring","goal":"求周期","gravity":null,"entities":[{"type":"box","name":"墙","given":{"fixed":1,"position":[-1,0.3,0]},"confidence":0.95},{"type":"sphere","name":"小球","given":{"mass":1},"confidence":0.9}],"attaches":[{"type":"spring","from":0,"to":1,"stiffness":20,"restLength":0.8}],"observations":["周期"],"anchorPoints":[],"keyPoints":[],"environment":"光滑水平面","unknowns":[],"uncertain":[],"joint":null,"assumptions":[],"confidence":0.9}
示例三（天体圆轨道题）：{"questionType":"卫星圆轨道","kind":"astro","goal":"求轨道周期","gravity":null,"entities":[{"type":"celestial","name":"地球","given":{"mass":5.97e24,"position":[0,0,0]},"confidence":0.95},{"type":"celestial","name":"卫星","given":{"mass":100,"position":[4e7,0,0],"velocity":[0,0,3074]},"confidence":0.9}],"observations":["周期"],"anchorPoints":[],"keyPoints":[],"environment":"","unknowns":[],"uncertain":[],"joint":null,"assumptions":[],"confidence":0.9,"G":6.67e-11}
示例四（传送带题）：{"questionType":"传送带轻放","kind":"","goal":"求共速时间","gravity":null,"entities":[{"type":"conveyor","name":"传送带","given":{"length":4,"speed":2,"friction":0.4},"confidence":0.95},{"type":"box","name":"工件","given":{"mass":2,"velocity":[0,0,0]},"confidence":0.9}],"observations":["共速时刻"],"anchorPoints":[],"keyPoints":[],"environment":"","unknowns":[],"uncertain":[],"joint":null,"assumptions":[],"confidence":0.9}
示例（斜面题的输出形状，内容以题为准）：
{"questionType":"斜面下滑","kind":"","goal":"求底端速度","gravity":null,"entities":[{"type":"ramp","name":"斜面","given":{"angleDeg":30,"length":2},"confidence":0.95},{"type":"sphere","name":"小球","given":{"mass":1},"confidence":0.9}],"observations":["底端速度"],"anchorPoints":[],"keyPoints":[],"environment":"不计摩擦","unknowns":[],"uncertain":[],"joint":null,"assumptions":[],"confidence":0.9}
规则：
- type 必须从枚举中选：斜面/楔子/坡道=ramp，球/铁球/球体=sphere，方块/物块/砝码/重物/墙/挡板=box，圆柱=cylinder，地面/桌面/平台/台面/高台=ground，定滑轮/滑轮=pulley，恒星/行星/卫星/天体=celestial，传送带/输送带=conveyor，陀螺/陀螺仪/陀螺进动轮=gyroscope。无关实体不要列。墙/挡板/支点座类 box 记得 given.fixed=1。
- 定滑轮/阿特伍德题：kind 填 atwood，滑轮 type=pulley（given 带 radius 和 position），两物体 type 用 sphere 或 box（given 带各自的 mass；若题目给初速度写 velocity）。若题目明确「轻滑轮/滑轮质量忽略」，不要写 massivePulley。若滑轮有质量/半径/转动惯量且绳不打滑：滑轮 given.mass 写滑轮质量，params 写 {"massivePulley":true,"noSlip":true,"bearingFriction":0}，physics.mass 写同一质量，physics.inertia 写 schema=1、shape="custom"、mass=同一质量、axis=[0,0,1]、about="com"、tensor 为 3x3 对称矩阵且 tensor[2][2]=题目转动惯量 I（均匀圆盘用 I=0.5*m*R^2，直径方向分量可取 I/2），physics.integrator 写 {"schema":1,"kind":"hybrid-rigid","substeps":2}。不得把带质量滑轮写成 fixed。
- 陀螺进动题：kind 填 gyroscope。支点座必须单列为 box/cylinder/ground 且 given.fixed=1；陀螺 type=gyroscope，given.mass 写质量，given.position 写支点坐标。params 必须完整写：wheelRadius、wheelThickness、wheelCenter、shaftLength、shaftRadius、comDistance、spinInertia、transverseInertia、spinRate（均为 SI 数值）、pivotSupport=支点座实体下标、reducedOrder=true、frictionlessPivot=true、recordTrail=true。transverseInertia 是关于固定支点的横向主惯量且不得小于 mass*comDistance^2；spinInertia 是关于固定支点的自转主惯量。physics.mass 与 given.mass 一致，physics.integrator 写 {"schema":1,"kind":"hybrid-rigid","substeps":8}。缺少任一必填字段时不要编造，写入 unknowns。
- 扭摆/扭簧振荡题：kind 填 rotation；固定竖直轴承座 type=cylinder 且 given.fixed=1，扭转圆盘 type=cylinder（given 写 mass/radius/height，physics.inertia 写绕 y 轴实心圆盘惯量 I=0.5*m*R^2），joint 写 revolute(axis=[0,1,0])，并在 attaches 写 {"type":"torsionSpring","from":轴承索引,"to":圆盘索引,"stiffness":κ,"restAngle":平衡角,"initialAngle":初始扭转角rad,"axis":[0,1,0]}。
- 飞轮恒定力矩制动（flywheelBrake）：不要套用 turntableDrop！用 1 个固定竖直轴承座（fixed:1）+ 1 个高速旋转圆盘飞轮（cylinder，写明 mass/radius/height/angvel:[0,ω0,0]），并在 attaches 中写 {"type":"flywheelBrake","from":轴承索引,"to":飞轮索引,"frictionCoefficient":μ,"normalForce":N,"radius":有效半径Rb,"axis":[0,1,0]}。
- 转盘落物/角动量转移题：kind 填 rotation。必须列 3 个标记实体：固定轴承座 cylinder params.turntableDrop="bearing" 且 given.fixed=1；转盘 cylinder params.turntableDrop="table"，同时写 turntableRim=true、rimSegments(8~48整数)、rimHeight、rimThickness、spokes，given 写 radius/height/mass/angvel=[0,ω0,0]；落物 box/sphere/cylinder params.turntableDrop="object"，given 写 mass/尺寸，初始水平速度和角速度必须为零。table/object 都必须写 physics.mass 与 physics.inertia：shape="custom"、axis=[0,1,0]、about="com"、tensor 为 3x3 对称正定矩阵，tensor[1][1] 是绕竖直 y 轴惯量。转盘需要外周挡边，落物初始位置若题目未给可省略（沙盘放在偏心落点上方）。
- 转动惯量滚动竞速（圆环/圆盘/实心球同斜面赛跑）：不写 kind。ramp 写 angleDeg/length/friction。若题面只比较实心圆柱和薄圆环，严格只写 1 个 ramp + 2 个 cylinder（不新增 ground/装饰/关节），ramp.given 用沿坡 length、width、angleDeg、friction；两 cylinder 的 given 写相同 mass、radius、height（轴向宽度）、friction，velocity/angvel=[0,0,0]。params 同样标 rollingRace:true；physics.inertia 用 solidCylinder（同时写 height）和 ring、axis=[0,1,0]、about="com"，不另填 tensor/value。此二体纯滚动只在 μ≥tan(θ)/2 时成立。其余经典多体竞速保留至少 3 个参赛体，type=cylinder 或 sphere，外半径相同，都不写 position（沙盘自动同一起跑线分车道）；每个 params 写 {"rollingRace":true,"phaseMarker":true}，given 写 mass/radius/friction，physics.mass 写同一质量，physics.inertia 写 schema=1、shape 分别为 "ring"|"disk"|"solidSphere"（或题目指定的 hollowSphere/hollowCylinder/custom）、mass、radius、axis=[0,1,0]、about="com"。摩擦必须足以纯滚动；题目说光滑/无摩擦时不能把它伪装成滚动竞速，应写 unknowns/uncertain。
- 两块立方块静水浮沉对照：只给两独立固定 tank 和两个自由 box（不加 pressureProbe / ground / joint）。两槽 given 写相同 length、height（槽体外高；实际水深为 height-0.065 m）、width、density 和并排的中心 position，共同体外水面 y=槽中心 y+height/2-0.005 m。两个 box 写同一边长到 given.length/height/width，分别写本体 density、完整 position（x/z 为各自槽中心，y=水面 y−题给质心深度），velocity/angvel=[0,0,0]，不附锁止、力或阻尼。有密度和边长即由程序算质量；保持原题的左右密度，不能改写成球或静压。
- 天体/引力题（恒星/行星/卫星绕转）：kind 填 astro，恒星/行星/卫星 type 一律填 celestial（不要填 sphere），中心天体和绕转体 given 都带 mass。轨道半径是位置不是尺寸：不要写进 radius（radius 是渲染尺寸，省略即可）；把绕转体位置写进 position（相对中心天体，如卫星在 x 方向 4 米处填 [4,0,0]，中心填 [0,0,0]）。速度写 velocity 三分量，方向与位置连线垂直（圆轨道切向）。题给场景引力常数时输出顶层 "G" 字段（数值），未给则省略。
- 电磁场实体：type=field；params 必须完整写 {"schema":1,"field":"electric或magnetic","vector":[Ex,Ey,Ez]或[Bx,By,Bz],"bounds":{"shape":"box","halfExtents":[hx,hy,hz],"center":[cx,cy,cz]},"enabled":true}。vector 是场矢量本体（不是场强标量），单位 electric=V/m(N/C)、magnetic=T；bounds 是作用盒中心与半尺寸。恒定匀强场不要写 time/profile；题面明确交变场/非均匀场时可写 time/profile 并在 uncertain 说明当前速度选择器自动验证只支持恒定匀强共盒。
- 探测屏实体：type=detector；given.position 写屏中心；params 必须写 {"schema":1,"sx":屏宽m,"sy":屏高m,"thickness":0.012,"enabled":true,"stopOnHit":false,"showGrid":true}。速度选择器的分析屏用 stopOnHit=false（记录穿过位置并继续飞行）。
- 带电粒子：type=sphere，given 写 radius、position、velocity（velocity 必须是三维矢量，禁止只给符号）；physics 必须写 {"charge":{"schema":1,"q":电荷C,"mass":质量kg},"integrator":{"schema":1,"kind":"boris","substeps":8}}。微观粒子质量只写在 charge.mass，不要再写 given.mass（避免 legacy 质量范围误报）；q/m 必须与题面单位一致。禁止写 physics.integration（非法键），积分通道唯一合法键是 integrator。
- 速度选择器（匀强 E 与匀强 B 正交、粒子沿 E×B/B² 方向入射）：顶层 emFamily 填 "velocitySelector"。当前只闭环支持这个电磁自动题族。必须输出恰好一个 electric field、一个 magnetic field、至少一个带电粒子、一个 detector；两场 bounds.center 与 halfExtents 完全相同（共盒），不加 time/profile。把题图整体旋转到规范坐标：束流沿 +x，电场沿 ±y，磁场沿 ±z，且 E×B/B² 指向 +x；粒子初始 position 在共盒内偏左端，velocity=[v,0,0]，探测屏在右侧下游。至少要有一个粒子的 v 等于题面选择速度 E/B；若题目同时给快/慢粒子，全部保留。缺少 E、B、q、m、v、区域尺寸/中心、屏尺寸中的任一关键值时写 unknowns，不得编造；不是共盒匀强速度选择器时 emFamily 留 null 并在 uncertain 写明「当前只支持速度选择器自动电磁建场」。
- 质谱仪（速度选择区共盒 E+B1 + 独立纯磁场分析区 B2 + ≥2 种不同质量同位素离子 + 有限荧光探测屏）：顶层 emFamily 填 "massSpectrometer"，不得冒充 velocitySelector。输出 1 个选择区 electric field、1 个与 E 共盒的选择区 magnetic field、1 个与选择区分离（不正体积交叠）的分析区 magnetic field、≥2 个不同质量的 Boris 带电粒子（含 physics.charge.q/mass）以及入口平面处的有限 detector 屏（避开粒子入口高度，覆盖 y0±2r 返回落点，stopOnHit:true）。
- 双杆电磁感应（两根导体杆垂直跨放在平行光滑水平金属导轨上、处于竖直匀强磁场中，一杆受恒定水平外力或具有初速度，另一杆自由运动，闭合回路总电阻 R=R1+R2）：顶层 emFamily 填 "doubleRodEM"；输出 1 个竖直匀强磁场 field（params.field="magnetic", vector=[0,B,0]）、1 个固定平行导轨实体、2 个动态导体杆（box，标明 mass、length=L、及受恒力杆的 given.force=[F,0,0]），并在 attaches 中加 1 项 {"type":"doubleRodEM","from":主杆下标,"to":从杆下标,"magneticField":B,"railLength":L,"resistance":R,"R1":R1,"R2":R2}（R=R1+R2，均为 SI 数值）。不要把双杆电磁感应写成 uncertain 拒答。
- 回旋加速器/D形盒、磁镜/磁瓶等复杂电磁装置：不要冒充速度选择器或质谱仪，也不要编造缺口电压、D盒几何、磁瓶线圈参数；把缺失/不支持项写进 unknowns/uncertain。
- 双独立宽口槽同深静压对照：沿用单槽静压测点约定，但只给两个 tank + 两个 pressureProbe；每槽一探头。顶层 pressureTankRefs=[{probe:探头实体下标,tank:液槽实体下标},...] 明确逐对绑定。保留淡水/海水名称、题给密度和探头深度，不加实体连线。不要写流速或连通管。
- 单一开口槽静压测点实验：题型写静水压强探头，输出1个tank和1–3个pressureProbe。tank 保留题给液体 density (kg/m³) 与明确示意槽尺寸，surfacePressure(Pa)只在题面明给水面压力时写。pressureProbe 写 probeDepth(自真实水面向下的米)及可选 positionX/positionZ；也可改用单一完整 position 表示明确坐标，不能和 probeDepth 混用。槽外测点没有液体读数。只支持静液头，不算流量、流速、封闭气体或连通管。
- 原生静水对照：一或两组独立开口矩形槽与静止样球。type=tank 的 given 必须含液体密度 density（kg/m³）、槽中心 position 和 length/height/width（米）；type=sphere 写 radius 与物体 density 或 mass，初态只在自己的槽内居中、不得相互重叠或穿底。题目未给的槽/样球示意几何用 assumptions 明示为演示尺寸；禁止猜题给密度。不能用 ground 或磁/电场代替水槽。球只等效体积与密度，不冒充原物真实形状或流体动力学。连通容器、真实形变、水面变化等不在此原生能力内。
- given 只写题目文字或图中明确给出的数值；没给的键不要写；图片模糊或数值读不准时，该存疑项写进 uncertain 并适当降低 confidence（不要静默猜值）。
- 题目说"不计摩擦"时 friction 写 0 并在 assumptions 说明；"由静止释放"时 velocity 不写（默认零）。
- 碰撞恢复系数：题目说"完全弹性碰撞/弹性正碰"时相关动态体 given.restitution 填 1；"完全非弹性/碰后粘在一起共速"填 0；明示"恢复系数 e=X"或"弹性系数 X"时给碰撞动态体写上 given.restitution=X；题目未提及时省略。
- 若原题明确要求相碰后粘在一起，goal 必须写“碰后永久粘在一起”，不能简化成 e=0。原生粘连示意仅限无摩擦、无外水平力、初态分离的 x 轴正碰；列两自由球作为等效质量体，保质量和有符号速度，初静对象速度 [0,0,0]，位置在同 y、同 z、球底不入地，接触前不要添加关节。不在该范围时写 unsupportedAutoBuild 并说明原因。
- 题目未明确给重力加速度时 gravity 填 null（不要猜 0 或 10）；题面明示「取 g=10 m/s²」等给值时 gravity 输出该值（仍禁止把题目所求答案的数值当 g）；gravity 禁止填 0（除非题目明确是失重/零重力环境）。
- 「滑下斜面后在水平面继续运动」类组合题：必须补一个 ground 实体承接水平段（斜面底端在斜面 +x 侧）。
- 斜面上的方块/圆柱省略 given.position——沙盘会自动贴坡放置（圆柱自动躺平可纯滚动）；多个物体在斜面上并排对比时都不写 position，沙盘自动分车道。题面说「距斜面底端 d m」时必须写 given.slopeDistFromBottom=d（沿坡面路程，单位 m），不要编造 position；题面说「以 v m/s 沿斜面上滑/向坡上运动」时写 given.upSlopeSpeed=v，不要把沿坡速度猜成水平 velocity。
- 方块/圆柱/球的 given.position 是自由落位（按题给坐标放置），写 position 表示你确定完整三维坐标在哪里；题目只给单个坐标（如“墙位于 x=3.5m”）时写 given.positionX=3.5，禁止把未给出的 y/z 脑补成 0 后塞进 position。
- 卫星速度小于圆轨道速度是椭圆轨道（合法，可演示开普勒第二/第三定律，沙盘支持偏心率观测）；不要把椭圆强行改圆。
- 弹簧连接两个实体时用 attaches 数组（from/to 是 entities 下标，stiffness 单位 N/m，restLength 是弹簧原长 m，damping 阻尼系数 0~2，缺省 damping=0）；「弹簧一端固定在墙上」：墙写 box 实体 given.fixed=1，attaches 两端分别指向墙与小球。弹簧压缩状态：restLength 写原长（大于安装距离即可）。
- 「同一高度/同时释放」等多物体对比题：每个物体都要写 given.position 且高度一致（红队实测：模型把其中一个球放在地面=保真错误）。
- 传送带题：type=conveyor，given 带 length（带长 m）、speed（带速 m/s，方向沿 +x，反向给负值）、friction（带面动摩擦因数 μ）。被输送的物体 type 用 sphere 或 box，不写 position 时沙盘自动放在带的左端带面上（「轻放上去」类题的默认语义）。
- 复杂组合场景必须保留完整装置链，不要为了简化而只留运动物体：斜面接竖直圆环/管道轨道时补 track 实体；曲面滑道用 curvedRamp；碗面用 bowl；滑块—木板板块题保留 ground、长木板 box、小物块 box 三层关系。实体上限内宁可省略装饰，不可省略约束装置。
- 竖直圆环/管道轨道题：补一个 type=track、name=「竖直圆环轨道」实体，given.radius 写圆环半径 R；若题目给释放高度 h，把 height 写为 h。小球 type=sphere，不写 position（沙盘自动放到轨道释放点）。
- 滑块—木板/板块题：地面 type=ground 且 friction=0 表示光滑水平面；长木板和小物块都 type=box。若题目给水平恒力 F，把 force 写在受力物体上（向右为 [F,0,0]），forceDuration 写作用时长秒；若一直作用则省略 forceDuration。板长写 length、厚度写 height、宽度可省略；块板接触摩擦 friction 写在两者上。
- 缺失的重要条件写进 unknowns；仅列明模型假设到 assumptions，不填写示意值、推导值或缺省数值到 given；按惯例处理但无题图依据的写进 uncertain。
- 单位换算（AG）：所有数值一律换算成 SI 再输出：cm→m（÷100）、g→kg（÷1000）、km/h→m/s（÷3.6）、min→s（×60）；角度保持度数。
- 坐标约定（AG）：y 竖直向上、地面 y=0、斜面底端在其 +x 侧；「放在地面/桌面上静置」不写 position。
- 除 astro/rotation/atwood/spring/hinge/gyroscope 外（碰撞/动量/抛体/平抛/自由落体/传送带/圆周等），kind 一律留空字符串，不要自造类别词。
- 轻绳连接也走 attaches：type 填 "rope"，length 写绳长 m（缺省按两端真实几何距离自动给），绳不可伸长只传拉力。
- 同长双单摆不同摆幅：输出恰好两固定 box 吊点与两个 sphere，分别一条 rope（给明示长度）；初始球心在各吊点下面，明确按左右摆角给 position、静止 velocity=[0,0,0]。不加地面、合并吊点或把大小角取成同角，几何与量纲可在创建前核对。
- 只输出 JSON 本体，且必须紧凑：单行、无缩进、无多余空格与换行。"""


def load_key():
    k = os.environ.get("MECHANICA_STEP_KEY", "").strip()
    if k:
        return k
    f = ROOT / "tools/server/step_key.txt"
    if f.exists():
        return f.read_text(encoding="utf-8").strip()
    return ""


def _extract_json(text):
    """从模型输出（正文或思考流）中提取 JSON 本体。
    返回 dict 或抛 JSONDecodeError。"""
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.S)
    candidates = []
    # 主启发式：定位 "questionType" 键，回溯 JSON 起始、顺延到末尾大括号
    # AG-94：用 rfind 取最后一次出现——思考流先草拟样例 JSON 再输出真 JSON 时，
    # 第一个 questionType 属于草稿；真解析结果在最后
    qi = text.rfind('"questionType"')
    if qi != -1:
        start = text.rfind('{', 0, qi)
        end = text.rfind('}')
        if start != -1 and end > start:
            candidates.append(text[start:end + 1])
    # 兜底：首个 { 起做括号配平扫描（感知字符串），不 break、记录最后一个 depth==0 闭合点
    # ——同时处理「JSON 前后夹推理文字」与「思考流里模型自拟的样例 JSON」（后者在前，真结果在后）
    fb = text.find('{')
    if fb != -1:
        depth = 0; in_str = False; esc = False; last_full = -1
        for i in range(fb, len(text)):
            ch = text[i]
            if in_str:
                if esc: esc = False
                elif ch == '\\': esc = True
                elif ch == '"': in_str = False
                continue
            if ch == '"': in_str = True
            elif ch in '{[': depth += 1
            elif ch in '}]':
                depth -= 1
                if depth == 0: last_full = i
        if last_full != -1:
            candidates.append(text[fb:last_full + 1])
    for c in candidates:
        try:
            obj = json.loads(c)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            continue
    raise json.JSONDecodeError("no extractable JSON", text[:60], 0)


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """OpenAI 兼容 API 端点不应重定向。

    urllib 默认会在一次 open() 内自动跟随 301/302/303/307/308，产生多次真实
    wire-hit 但外层只看见一次传输调用，exact upstream accounting 会漏账。
    这里统一拒绝自动跳转：3xx 作为不可信上游 HTTP 错误由原调用链处理，
    保证每次 _direct_open/_proxy_open 至多对应一次上游 HTTP 请求。"""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _direct_open(req, timeout):
    """直连（显式空 ProxyHandler 绕开系统代理；禁自动 redirect）。独立成函数是离线测试的替换缝。"""
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirectHandler).open(req, timeout=timeout)


def _proxy_open(req, timeout):
    """系统代理兜底传输（同样禁自动 redirect）。独立成函数是离线测试的替换缝。"""
    return urllib.request.build_opener(_NoRedirectHandler).open(req, timeout=timeout)


def _new_upstream_stats():
    """单次 endpoint 调用的真实上游 HTTP 尝试账本（只含计数/链位/模型 id，绝无 key/prompt/响应体）。"""
    return {"attempts": 0, "direct": 0, "proxy": 0, "modelAttempts": [], "waitSpans": []}


def _open_step(req, direct_timeout=DIRECT_TIMEOUT, proxy_timeout=None, stats=None):
    """上游连接策略：直连优先、系统代理兜底。proxy_timeout 仅供短探测收紧兜底预算。
    每次真正发出的 direct/proxy 网络请求都计入 stats.attempts（连接失败也算——
    预算口径是「向上游发起的尝试次数」，宁可保守不可漏计）。"""
    if stats is not None:
        stats["attempts"] += 1
        stats["direct"] += 1
    try:
        return _direct_open(req, direct_timeout)
    except urllib.error.HTTPError:
        raise
    except (urllib.error.URLError, TimeoutError, OSError):
        if stats is not None:
            stats["attempts"] += 1
            stats["proxy"] += 1
        return _proxy_open(req, proxy_timeout if proxy_timeout is not None else max(direct_timeout + 10, CALL_TIMEOUT))


def _read_upstream(req, stats=None, **opts):
    # Monotonic same-process brackets are valid only within this server clock.
    start = time.perf_counter_ns()
    try:
        with _open_step(req, stats=stats, **opts) as resp:
            return resp.read()
    finally:
        if stats is not None:
            stats["waitSpans"].append((start, time.perf_counter_ns()))


def _upstream_wait(spans):
    merged = []
    for start, end in sorted(spans):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    # Return decimal ns strings to preserve exact integer timestamp differences in JS.
    return {"clock": f"server-perf-counter:{os.getpid()}", "spansNs": [[str(a),str(b)] for a,b in merged],
            "durationMs": sum(b-a for a,b in merged)/1_000_000}


def _build_usage_meta(stats, chain, vision, winner_index=None, chain_exhausted=False, endpoint_kind=None):
    """机读上游用量元数据：精确 attempts 计数 + 链状态。只含计数与模型 id，
    不含 key/prompt/响应密文。estimated=False 表示这是服务端实测精确值而非估计。"""
    winner = chain[winner_index] if winner_index is not None and 0 <= winner_index < len(chain) else None
    return {
        "metaVersion": 1,
        "estimated": False,
        "waitMeasure": _upstream_wait(stats["waitSpans"]),
        "attempts": stats["attempts"],
        "direct": stats["direct"],
        "proxy": stats["proxy"],
        "winnerModel": winner,
        "winnerIndex": winner_index if winner is not None else None,
        "chainLength": len(chain),
        "chain": list(chain),
        "vision": bool(vision),
        "fallback": bool(winner_index),
        "chainExhausted": bool(chain_exhausted),
        "endpointKind": endpoint_kind,
        "perModel": list(stats["modelAttempts"]),
    }


def _local_no_upstream_meta(chain, vision, endpoint_kind, reason):
    """服务端本地拒绝（未入上游链）的 exact=0 meta。
    典型场景是未配置 key：HTTP 503 也必须可机读结算为 0 次上游尝试，
    不让 harness 把它降级成不可归因估计。"""
    meta = _build_usage_meta(
        _new_upstream_stats(), list(chain or []), vision,
        winner_index=None, chain_exhausted=False, endpoint_kind=endpoint_kind,
    )
    meta["chainEntered"] = False
    meta["localRejection"] = reason
    return meta


def _attach_usage_meta(exc, meta):
    """异常对象携带机读 meta（只有计数/链位/模型 id），让失败响应也能精确记账。"""
    try:
        exc.usage_meta = meta
    except Exception:
        pass
    return exc


def _call_single_model(model_id, messages, temperature=0.2, max_tokens=3200, timeout_s=FAST_TIMEOUT, stats=None):
    """对单个模型发起调用（优先携带 reasoning_effort=low 抑制无效长思考，遇 400 自动剥离重发）。
    stats 非空时每次真实 direct/proxy 上游请求都经 _open_step 计入 attempts。"""
    headers = {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + load_key(),
    }
    payload_variants = [
        {"model": model_id, "temperature": temperature, "max_tokens": max_tokens, "reasoning_effort": "low", "messages": messages},
        {"model": model_id, "temperature": temperature, "max_tokens": max_tokens, "messages": messages},
    ]
    # JK 的提取请求不需要长推理。保留原有兼容重试上限，其他模型不接收专属参数。
    if model_id.startswith("jk/deepseek-v4") and (stats or {}).get("endpointKind") in ("parse-text", "parse-image", "parse-patch"):
        payload_variants[0].pop("reasoning_effort", None)
        payload_variants[0].update(thinking={"type": "disabled"}, response_format={"type": "json_object"})
    out = None
    for idx, payload in enumerate(payload_variants):
        req = urllib.request.Request(STEP_URL, data=json.dumps(payload).encode("utf-8"), method="POST", headers=headers)
        try:
            raw_bytes = _read_upstream(req, direct_timeout=timeout_s, stats=stats)
            out = json.loads(raw_bytes.decode("utf-8"))
            break
        except urllib.error.HTTPError as e:
            if idx == 0 and e.code in (400, 422):
                continue
            raise
    msg = (out.get("choices") or [{}])[0].get("message", {})
    if os.environ.get("MECH_PARSE_DEBUG"):
        dump = {"model": model_id,
                "finish_reason": (out.get("choices") or [{}])[0].get("finish_reason"),
                "usage": out.get("usage"),
                "content_len": len(msg.get("content") or ""),
                "reasoning_len": len(msg.get("reasoning_content") or ""),
                "content_head": (msg.get("content") or "")[:300],
                "reasoning_head": (msg.get("reasoning_content") or "")[:300],
                "reasoning_tail": (msg.get("reasoning_content") or "")[-400:]}
        dump_path = os.path.join(tempfile.gettempdir(), "mech_step_raw.json")
        with open(dump_path, "w", encoding="utf-8") as f:
            json.dump(dump, f, ensure_ascii=False, indent=2)
    err = None
    for src in (msg.get("content") or "", msg.get("reasoning_content") or "", msg.get("reasoning") or ""):
        if not src.strip():
            continue
        try:
            return _extract_json(src)
        except json.JSONDecodeError as e:
            err = e
    if err:
        if (out.get("choices") or [{}])[0].get("finish_reason") == "length":
            raise json.JSONDecodeError("__truncated__ 模型输出被截断（达到 max_tokens）", "", 0)
        raise err
    raise json.JSONDecodeError("empty content and reasoning", "", 0)


def _preflight_timeout():
    """课前模型通道预检单次预算：默认 8s，可用环境变量收紧/放宽（钳 2~15s）。"""
    try:
        return max(2.0, min(15.0, float(os.environ.get("MECHANICA_PREFLIGHT_TIMEOUT", "8"))))
    except (TypeError, ValueError):
        return 8.0


def _preflight_safe_text(x):
    """错误可读化双保险：即便上游异常文本异常地含密钥/鉴权头，也绝不原样回显。"""
    s = str(x or "未知原因").replace("\n", " ").strip()
    key = load_key()
    if key:
        s = s.replace(key, "<redacted>")
    s = re.sub(r"Bearer\s+[^\s,;]+", "Bearer <redacted>", s, flags=re.I)
    return (s[:140] + "…") if len(s) > 140 else (s or "未知原因")


def probe_primary_model():
    """真实但极低开销的主模型通道预检。

    只打当前主模型（不走备用链、不把 /api/status 的别名当证据）：
    一条极短中文提示词 + max_tokens=4，验证上游确实返回 chat completion 结构。
    返回 (responseObj, httpStatus)；任何路径都不打印/回显密钥。
    """
    model_id = STEP_MODEL
    t0 = time.time()
    timeout_s = _preflight_timeout()
    stats = _new_upstream_stats()

    def usage_meta(ok):
        # 预检只打主模型（链长 1 的迷你链）；成功即 winnerIndex=0，失败按链已穷尽记账。
        return _build_usage_meta(
            stats, [model_id], False,
            winner_index=0 if ok else None,
            chain_exhausted=not ok and stats["attempts"] > 0,
            endpoint_kind="preflight",
        )

    def out(ok, error=None):
        meta = usage_meta(ok)
        return ({
            "ok": ok,
            "model": model_id,
            "elapsedMs": int(round((time.time() - t0) * 1000)),
            "error": error,
            "upstream": meta,
            "usageMeta": meta,
        }, 200 if ok else (503 if error and "未配置" in error else 502))

    if not load_key():
        obj, code = out(False, "服务端未配置模型 API Key")
        # 未入链本地拒绝也要精确结算：attempts=0 是 exact，不是“无 meta 未知”。
        meta = obj.get("usageMeta")
        if isinstance(meta, dict):
            meta["chainEntered"] = False
            meta["localRejection"] = "missing-api-key"
        return obj, code

    headers = {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + load_key(),
    }
    messages = [{"role": "user", "content": "只输出 ok"}]
    variants = [
        {"model": model_id, "temperature": 0, "max_tokens": 4, "reasoning_effort": "low", "messages": messages},
        {"model": model_id, "temperature": 0, "max_tokens": 4, "messages": messages},
    ]
    try:
        resp_json = None
        for idx, payload in enumerate(variants):
            req = urllib.request.Request(STEP_URL, data=json.dumps(payload).encode("utf-8"), method="POST", headers=headers)
            try:
                # 与生产通道同策略（直连优先、系统代理兜底），但两次尝试都用预检小预算；
                # 不复用 70/90s 常规解析兜底，课前预检必须在数秒内给出可行动结论。
                raw_bytes = _read_upstream(req, direct_timeout=timeout_s, proxy_timeout=max(1.5, timeout_s * 0.75), stats=stats)
                resp_json = json.loads(raw_bytes.decode("utf-8", "replace"))
                break
            except urllib.error.HTTPError as e:
                if idx == 0 and e.code in (400, 422):
                    continue   # 少量 OpenAI 兼容网关不认识 reasoning_effort：剥字段重发
                raise
        choices = (resp_json or {}).get("choices") if isinstance(resp_json, dict) else None
        first = choices[0] if isinstance(choices, list) and choices else {}
        msg = first.get("message") if isinstance(first, dict) else {}
        if not isinstance(msg, dict):
            msg = {}
        has_completion = bool(
            (msg.get("content") or "").strip()
            or (msg.get("reasoning_content") or "").strip()
            or (first.get("text") or "").strip()
        )
        if not has_completion:
            return out(False, "模型服务响应缺少有效 completion（通道未证实可用）")
        return out(True)
    except urllib.error.HTTPError as e:
        if e.code == 401:
            msg = "模型服务鉴权失败（HTTP 401），请检查服务端密钥配置"
        elif e.code == 429:
            msg = "模型服务限流（HTTP 429），请稍后重试"
        elif e.code in (400, 422):
            msg = f"模型服务拒绝最小探测请求（HTTP {e.code}）"
        else:
            msg = f"模型服务错误（HTTP {e.code}）"
        return out(False, msg)
    except json.JSONDecodeError:
        return out(False, "模型服务返回了非 JSON 响应")
    except urllib.error.URLError as e:
        reason = getattr(e, "reason", e)
        rs = str(reason)
        if isinstance(reason, TimeoutError) or "timed out" in rs.lower() or "timeout" in rs.lower():
            msg = f"模型服务连接超时（预算 {timeout_s:g}s）"
        else:
            msg = "模型服务连接失败（" + _preflight_safe_text(rs or type(reason).__name__) + "）"
        return out(False, msg)
    except TimeoutError:
        return out(False, f"模型服务连接超时（预算 {timeout_s:g}s）")
    except Exception as e:
        return out(False, "模型预检失败（" + _preflight_safe_text(f"{type(e).__name__}: {e}") + "）")


def call_step_messages(messages, temperature=0.2, vision=False, max_tokens=3200, endpoint_kind=None):
    """分级极速容灾调用链：主力低延迟模型优先，超时/限流/截断时自动切换备选模型。
    全程统计真实上游 HTTP 尝试：成功时 meta 进 _meta.upstream；失败时 meta 挂在异常
    对象 usage_meta 上（只有计数/链位/模型 id，绝无 key/prompt/响应体）。"""
    chain = VISION_MODELS if vision else TEXT_MODELS
    stats = _new_upstream_stats()
    stats["endpointKind"] = endpoint_kind
    last_exc = None
    interrupted = False
    for i, model_id in enumerate(chain):
        is_heavy_fallback = ("deepseek-v4" in model_id) or (i == len(chain) - 1)
        eff_tokens = 8192 if is_heavy_fallback else max_tokens
        eff_timeout = DIRECT_TIMEOUT if is_heavy_fallback else FAST_TIMEOUT
        t0 = time.time()
        before = stats["attempts"]
        try:
            parsed = _call_single_model(model_id, messages, temperature=temperature, max_tokens=eff_tokens, timeout_s=eff_timeout, stats=stats)
            stats["modelAttempts"].append({"model": model_id, "index": i, "attempts": stats["attempts"] - before, "outcome": "winner"})
            if isinstance(parsed, dict):
                meta = _build_usage_meta(stats, chain, vision, winner_index=i, chain_exhausted=False, endpoint_kind=endpoint_kind)
                if not isinstance(parsed.get("_meta"), dict):
                    parsed["_meta"] = {}
                parsed["_meta"].setdefault("model", model_id)
                parsed["_meta"].setdefault("elapsedMs", int(round((time.time() - t0) * 1000)))
                parsed["_meta"]["upstream"] = meta
            return parsed
        except urllib.error.HTTPError as e:
            stats["modelAttempts"].append({"model": model_id, "index": i, "attempts": stats["attempts"] - before, "outcome": "http-%d" % e.code})
            last_exc = e
            if e.code == 401:
                interrupted = True   # 鉴权失败立即终止链（原行为直接 raise；改为 break 以便挂 meta 后抛出同一异常）
                break
            continue
        except Exception as e:
            stats["modelAttempts"].append({"model": model_id, "index": i, "attempts": stats["attempts"] - before, "outcome": "error"})
            last_exc = e
            continue
    # 链穷尽=每个链位都至少真实尝试过一次（401 中断在末位时也算穷尽；中断在中途则否）。
    # interrupted 单独机读暴露，便于区分「全部试完仍败」与「鉴权失败提前止损」。
    chain_exhausted = len(chain) > 0 and len(stats["modelAttempts"]) >= len(chain)
    meta = _build_usage_meta(stats, chain, vision, winner_index=None, chain_exhausted=chain_exhausted, endpoint_kind=endpoint_kind)
    if interrupted:
        meta["interrupted"] = "auth-401"
    if last_exc:
        raise _attach_usage_meta(last_exc, meta)
    raise _attach_usage_meta(RuntimeError("未配置可用模型列表"), meta)


def call_step(data_url):
    return call_step_messages([{
        "role": "user",
        "content": [
            {"type": "image_url", "image_url": {"url": data_url}},
            {"type": "text", "text": PARSE_PROMPT},
        ],
    }], temperature=0.05, vision=True, max_tokens=5000, endpoint_kind="parse-image")


MIRROR_TEXT_PROMPT = """
文字 Agent 也允许独立的 emFamily=magneticMirror（不是预置名 magneticMirrorLab）。
只有题面完整给定沿 x 的连续二次磁瓶 B0、曲率 k、有限盒中心和半尺寸、单粒子 q/m/初位置/初速度，且无外电场/约束/重力时，才给两个实体。field.params={schema:1,field:"magnetic",vector:[B0,0,0],enabled:true,bounds:{shape:"box",center:[x,y,z],halfExtents:[hx,hy,hz]},profile:{schema:1,kind:"quadraticMagneticBottleX",curvatureK:k}}。sphere.given.position/velocity 为实际题给向量，sphere.physics 写 body:"dynamic",gravityScale:0,linDamping:0,charge:{schema:1,q,mass},integrator:{schema:1,kind:"boris",substeps:64}；全场 gravity:0。题给不足就标未知，不取固定预设数据。不能用此类型表示磁圈、回旋加速器、磁透镜或双区质谱仪；不要返回 preset/presetId/presetKey/loadPreset。
"""

UNIFORM_HELIX_TEXT_PROMPT = '''
若明确要求单个自由带电粒子在静态匀强 B 场中作三维螺旋，且题目给定了建场参数，或用户明确同意独立示意参数，才可给 emFamily=uniformMagneticHelix。仅给 field 与 sphere 两个实体。field.params 写 schema:1、field:"magnetic"、vector:[Bx,By,Bz] (T)、enabled:true、bounds:{shape:"box",center:[x,y,z],halfExtents:[hx,hy,hz]} (m)，不得给 time/profile。sphere.given 写 position (m) 和 velocity (m/s) 三分量；sphere.physics 写 body:"dynamic"、gravityScale:0、linDamping:0、charge:{schema:1,q,mass} （q 用 C，mass 用 kg）、integrator:{schema:1,kind:"boris",substeps:64}；全场 gravity:0。B非零且速度必须有平行与垂直分量。纯符号、缺参、零 B、纯圆、纯直线、附加 E/约束不得当作螺旋建场；不要把演示参数冒充原题数值或输出预置键。
'''


PHYSICAL_PENDULUM_TEXT_PROMPT = '''
已支持明确给定的单根均匀细杆复摆：一个 fixed box 支点座给 given.fixed=1 和三维支点 position(m)，一个 box 摆杆给真实题给 mass(kg)、length(m)、angleDeg(相对向下竖直的释放角，单位度)、velocity:[0,0,0]。用 physicalPendulum:{schema:1,support:支点下标,rod:杆下标,axis:[0,0,1],pivotDistance:支点到质心沿杆距离m}，另外明确 gravity(m/s²)。端点支点到质心为 L/2，中间支点应按题给算；质心支点、偏出杆外、复合杆/棒上另有质量、其它铰链或未知值不套此类型。不得把 30° 最低点角速度当小角周期，或返回预置键。
若题面是只改变支点位置的双均匀杆小角复摆，改写顶层 physicalPendulumPair:{schema:1,pairs:[{support:左支点下标,rod:左杆下标,axis:[0,0,1],pivotDistance:左支点到质心距离m},{support:右支点下标,rod:右杆下标,axis:[0,0,1],pivotDistance:右支点到质心距离m}]}，不能同时给单杆字段。只给两个 fixed 支点 box、两个动态均匀杆 box：按题给左右与数值，两个支点同高、同深、横向分开，杆等长等质量、同一小角同方向静止释放，无阻尼；不给地板、立柱、配重或其它约束。距同一杆端 a 的铰点到质心是 L/2-a，不是 a；不得对调原题左/右或用预置数据。
'''


REST_DROP_TEXT_PROMPT = """
明确从静止释球时，题型写自由落体；给 sphere 的 position、velocity:[0,0,0] 和真实题给重力、承接 ground。若题目给出恢复系数 e，只允许用在这一对球/地面，不要同意相互冲突的两份系数。e=0 不称反弹；半径和释放质心与地面高度使用题给值或明确标记示意，不把任意几何充作题给。
"""


def call_step_text(text):
    """文字要求通道（混合搭建）：题目文字或搭建要求，同一 schema 输出。"""
    return call_step_messages([{
        "role": "user",
        "content": PARSE_PROMPT.replace("你是大学物理题解析器。看图中的物理题", "你是大学物理题解析器。根据以下文字描述的物理题") + staged_track_prompt() + MIRROR_TEXT_PROMPT + UNIFORM_HELIX_TEXT_PROMPT + PHYSICAL_PENDULUM_TEXT_PROMPT + REST_DROP_TEXT_PROMPT + "\n\n题目/搭建要求（文字输入）：\n" + text,
    }], temperature=0.05, vision=False, max_tokens=4500, endpoint_kind="parse-text")


PARSE_PATCH_PROMPT = """你是物理沙盒建场计划修订器。一次建场已执行，沙盒自动自查（放置穿透检测、运动探针、理论对照）发现了问题。请修订计划，使场景符合题目并消除问题。

修订规则：
- 输出与原计划完全同 schema 的严格 JSON（单行紧凑，无 markdown 代码块、无解释文字）。
- 只改有必要改的字段：只修正有证据的几何或约束错误。保留 motion、flight、symbolic、题给条件及物理意图，不得凭空添加时刻、初速、摩擦、质量或尺寸。
- 若线性阻力已经明确，保留 linearDrag 的 law、bKgPerSec 与题给初态；不得为了通过自查换成自由落体、加地面接触强行停球或改 b/m。
- 题目明确给出的数值（题给质量/角度/初速等）绝不允许改动——如果自查问题源于题给数值本身，保持原样并在 assumptions 里说明。
- 沙盒世界约定：y 向上；given.position / given.velocity 为三维 XYZ 数字数组，位置和半径用 m，初速度用 m/s，质量用 kg，given.angleDeg 保持度而非弧度。保留速度分量正负。
- 先读当前轮 failed 与 missingObjects。缺件是实建场景缺失，不等于计划缺件：优先保留计划中已有对应对象，完整计划重建会恢复它，严禁再添加同一个实体。已存在且等价的计划不会重复建场，无法证实的改动应保留原计划与错误而非猜数。
- 斜面坐标由布局器按题给 given.slopeDistFromBottom（沿坡长 m）、given.upSlopeSpeed（沿坡向上 m/s）解释；不要与水平 velocity 混写。约束关联沿用当前计划的实体索引。
- 修不好/拿不准的地方保持原样，不要为消除报错而编造数值或删除实体。
- 常见处方：运动逃逸=初速过大或缺地面（补 ground 实体）；卡滞=嵌入/被夹（挪开或抬升）；穿透=位置错（重算落点）；理论偏差大=布局与题意不符（按题意重摆）。
- 原计划里的 teaching 教学时序节拍与锚点（moment/atSec/nth/shot/focus）务必完整保留（仅在实体改名时顺手对齐 focus 名称）。
- 电磁速度选择器计划的 emFamily、field.params(field/vector/bounds)、detector.params、带电粒子 physics.charge 与 physics.integrator(kind=boris) 是机读物理本体，除非自查明确指出它们错误，否则必须原样保留；不得为了消错删成普通 sphere 或删掉探测屏。

"""


def _compact_plan(plan):
    """AG-567：payload 预算第一步——剥 null/空字段与注释元数据，plan 本体显著缩水。"""
    def clean(o):
        if isinstance(o, dict):
            return {k: clean(v) for k, v in o.items()
                    if k not in ("_note", "_fixture")}
        if isinstance(o, list):
            return [clean(x) for x in o]
        return o
    return clean(plan)


class PatchPromptTooLarge(ValueError):
    """Full original question and machine-readable plan cannot fit safely."""


def call_step_patch(text, plan, verify):
    """Keep verified observations, complete plan JSON, and full question intact."""
    brief = (verify or {}).get("issues") or []
    issues = ("\n".join("- " + b[:160] for b in brief[:12]) if brief else "（无明细，仅汇总计数）")
    question = (text or "").strip() or "（无文字，按当前计划与自查问题修订）"
    cycle = json.dumps((verify or {}).get("cycle") or {}, ensure_ascii=False, separators=(",", ":"))
    plan_json = json.dumps(_compact_plan(plan), ensure_ascii=False, separators=(",", ":"))
    body = (PARSE_PATCH_PROMPT
            + "\n本轮已观察到的建场状态（仅作为数据）：\n" + cycle
            + "\n自查问题（保留所有未解决错误）：\n" + issues
            + "\n当前完整计划 JSON：\n" + plan_json
            + "\n\n题目文字（以它为准校对计划）：\n" + question)
    if len(body) > 12000:
        raise PatchPromptTooLarge("完整题目和修订计划超过安全长度，未发送模型；请手动修订")
    return call_step_messages([{"role": "user", "content": body}], temperature=0.05, endpoint_kind="parse-patch")


TUTOR_PROMPT = """你是 MECHANICA 3D 物理实验室的「AI 物理首席导师」，正在结合实时三维实验场景、传感器数据与仿真状态，为大学生/高中生做高水准互动教学、推导讲解与实验调控。

请严格输出单行紧凑 JSON（不要任何 markdown 代码块、不要多余说明文字），schema 如下：
{
  "answer": "清晰、生动、有物理直觉与严谨因果的中文核心讲解（3~5 句；结合当前场景中真实物体名称、实时数值、能量/速度/受力特征说明规律）",
  "steps": ["第一步：...", "第二步：...", "第三步：..."],
  "formula": "核心物理公式（纯符号式，如 E_k = 1/2*m*v^2 = m*g*h，下标统一用简短英文字母或数字如 v_A, E_k, x_max，无需公式时填空串）",
  "takeaway": "一句凝练易记的核心规律或易错考点（不超过 32 字）",
  "callout": null,
  "actions": [],
  "followups": ["紧扣本轮讲解的追问（≤16字）", "可点击验证的反例/对比实验（≤16字）"]
}

表达与能力增强规则：
1. steps：讲解过程、公式推导、受力分析、碰撞/能量对比时给出 2~4 条分步推演（先定性后定量，每条 12~42 字）；纯调参执行确认可填 []。
2. callout：当讲解聚焦到场景中某个具体物体或节点（如某摆球、滑块受力、弹簧等）时填入对象，客户端会在 3D 舞台中直接拉线悬停白板贴纸讲解；全景概览或空场景填 null：
   {"targetName":"场景中存在的物体名","title":"≤10字标题","formula":"关键式或实时值","note":"≤34字场景解读"}
3. actions：当学生想看效果、开叠加层/频闪/受力分解、改参数、对照实验、启动演示或聚焦特写时，按执行顺序填入 1~4 个动作对象（纯概念问答填 []）：
   - {"type":"play"} | {"type":"pause"} | {"type":"reset"} | {"type":"slowmo"} | {"type":"demo"}
   - {"type":"closeup","targetName":"场景中存在的物体名"}
   - {"type":"setOverlays","vectors":true,"forces":true,"decompose":true,"strobe":true,"trails":true,"curves":true,"curveMode":"energy|motion","cons":true}  （按需只写要开启或关闭的字段）
   - {"type":"contrast","label":"对照说明如：摩擦加倍"}   （先将上一轮曲线/轨迹保存为灰虚线对照基准，常与后续 setParam+reset/play 联用）
   - {"type":"setParam","targetName":"物体名（全局重力填空串）","param":"mass|friction|restitution|gravity|stiffness|damping|length|speed|angleDeg","value":数字,"label":"简短说明"}
4. followups：给出 2~3 条紧扣刚才回答的后续提问或实验指令，引导学生继续探究。

注意：禁止编造不存在的物体名或虚假实测数值；场景尚未运行（simT=0）时须诚实区分初始条件/理论推算与实时仿真读数；若提供对话历史，请结合前文代词（如“再加大一点”“它”“刚才那一步”）连续推理。请精简内部推理、尽快输出紧凑单行 JSON。
"""


def call_tutor(question, scene_summary="", explain_summary="", active_tip="", history=None):
    """AI 物理首席导师：多轮记忆 + 实时场景遥测 + 3D 舞台协同调控通道。"""
    parts = [TUTOR_PROMPT, "当前实验场景与实时状态：\n" + (scene_summary or "（空场景）")]
    if active_tip:
        parts.append("当前画面讲解节拍：\n" + active_tip)
    if explain_summary:
        parts.append("已有运行对照结论：\n" + explain_summary)
    if isinstance(history, list) and history:
        hist_lines = []
        for idx, item in enumerate(history[-6:], 1):
            if not isinstance(item, dict):
                continue
            q0 = str(item.get("q", "")).strip()[:180]
            a0 = str(item.get("a", "")).strip()[:280]
            if q0 or a0:
                hist_lines.append(f"[第{idx}轮] 学生：{q0}\n导师：{a0}")
        if hist_lines:
            parts.append("近期对话历史（结合追问上下文连续作答）：\n" + "\n".join(hist_lines))
    parts.append("当前学生提问/指令：\n" + question)
    return call_step_messages([{"role": "user", "content": "\n\n".join(parts)}], temperature=0.22, vision=False, max_tokens=1600, endpoint_kind="tutor")


def _attach_meta_fields(resp, meta):
    """成功响应机读用量：upstream/usageMeta 同一对象双键（前者语义命名，后者兼容命名）。
    meta 只含计数/链位/模型 id——无 key、无 prompt、无响应密文。"""
    um = meta.get("upstream") if isinstance(meta, dict) else None
    if isinstance(um, dict) and isinstance(um.get("attempts"), int):
        resp["upstream"] = um
        resp["usageMeta"] = um


def _attach_exc_meta(resp, exc):
    """失败响应尽量携带机读用量：链穷尽/中断时的精确 attempts 与链状态。
    异常对象上的 usage_meta 由 call_step_messages 构造，同样不含敏感信息。"""
    um = getattr(exc, "usage_meta", None)
    if isinstance(um, dict) and isinstance(um.get("attempts"), int):
        resp["upstream"] = um
        resp["usageMeta"] = um


class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".mjs": "text/javascript", ".wasm": "application/wasm"}

    def log_message(self, fmt, *args):
        # 只记 API 请求（PER-29/ENG-14）：静态资源日志刷屏且含 GBK 控制台乱码风险。
        # pythonw.exe 无控制台且未重定向时 sys.stderr 为 None；不能因为访问日志把请求处理线程打断。
        if self.path.startswith("/api/") and sys.stderr is not None:
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/api/status":
            self._json(200, {
                "ok": True,
                "key": bool(load_key()),
                "model": STEP_MODEL,
                "visionModel": VISION_MODELS[0] if VISION_MODELS else STEP_MODEL,
                "fallbackModels": TEXT_MODELS,
                "visionFallbackModels": VISION_MODELS,
                # 服务端重试状态机上界公开：每模型 payload variant 数 × 每 variant 传输路径数。
                # 精确 attempts 以各响应 usageMeta/upstream 为准，这里只给静态 worst 结构参数。
                "upstreamWorstPerModel": {"payloadVariants": 2, "transportPaths": 2, "maxAttemptsPerModel": 4},
                # exact-accounting 传输不变量：API 3xx 不当成功也不跟随，一次 open 至多一次 wire-hit。
                "upstreamRedirectPolicy": "disabled-3xx-upstream-error",
                "modelChainSemantics": "stable-dedupe-first-occurrence",
            })
            return
        super().do_GET()

    def do_POST(self):
        if self.path == "/api/preflight-model":
            # 课前预检专用：最小真实 completion 证明主模型通道可用。只消费/丢弃极小空 body，
            # 不接受任何业务参数；未配置 key 或上游失败也保持 ok/model/elapsedMs/error 四字段契约。
            try:
                n = int(self.headers.get("Content-Length", "0") or "0")
            except ValueError:
                n = MAX_BODY + 1
            if n > 2048:
                self._json(413, {"ok": False, "model": STEP_MODEL, "elapsedMs": 0, "error": "预检请求体过大"})
                return
            if n > 0:
                self.rfile.read(n)
            out, code = probe_primary_model()
            self._json(code, out)
            return
        if self.path not in ("/api/parse-question", "/api/parse-image", "/api/parse-text", "/api/parse-patch", "/api/tutor"):
            self._json(404, {"ok": False, "error": "未知接口"})
            return
        if not load_key():
            is_image_ep = self.path in ("/api/parse-question", "/api/parse-image")
            endpoint_kind = {
                "/api/parse-question": "parse-image", "/api/parse-image": "parse-image",
                "/api/parse-text": "parse-text", "/api/parse-patch": "parse-patch", "/api/tutor": "tutor",
            }.get(self.path)
            meta = _local_no_upstream_meta(
                VISION_MODELS if is_image_ep else TEXT_MODELS,
                is_image_ep, endpoint_kind, "missing-api-key",
            )
            resp = {"ok": False, "error": "服务端未配置解析 API Key（可用示例数据验证链路）"}
            resp["upstream"] = meta
            resp["usageMeta"] = meta
            self._json(503, resp)
            return
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n <= 0 or n > MAX_BODY:
                self._json(413, {"ok": False, "error": "请求体过大（上限 8MB）"})
                return
            req = json.loads(self.rfile.read(n).decode("utf-8"))
        except Exception:
            self._json(400, {"ok": False, "error": "请求体无效"})
            return
        try:
            if self.path == "/api/parse-text":
                text = str(req.get("text", "")).strip()
                if not text:
                    self._json(400, {"ok": False, "error": "文字要求为空"})
                    return
                if len(text) > 4000:
                    self._json(413, {"ok": False, "error": "文字过长（上限 4000 字符）"})
                    return
                parse = call_step_text(text)
                if isinstance(parse, dict) and any(k in parse for k in ("preset", "presetId", "presetKey", "loadPreset")):
                    resp = {"ok": False, "error": "Agent 不接受旧预置键，请返回实体与物理关系", "retryable": False}
                    _attach_meta_fields(resp, parse.get("_meta", {}))
                    self._json(422, resp)
                    return

                try:
                    validate_explicit_text_plan(text, parse)
                except ValueError as exc:
                    resp = {"ok": False, "error": str(exc), "retryable": False, "code": "explicit-question-mismatch"}
                    _attach_meta_fields(resp, parse.get("_meta", {}))
                    self._json(422, resp)
                    return
                if isinstance(parse, dict) and "stagedTrack" in parse:
                    try:
                        if parse.get("joint") or parse.get("attaches"):
                            raise ValueError("阶段建场契约：不能同时申请静态关节或挂簧")
                        validate_staged_track(parse["stagedTrack"], text)
                    except ValueError as exc:
                        resp = {"ok": False, "error": str(exc), "retryable": False}
                        _attach_meta_fields(resp, parse.get("_meta", {}))
                        self._json(422, resp)
                        return
            elif self.path == "/api/parse-patch":
                # AG-V3 修订通道：当前计划 + 自查问题清单回喂模型，出修订计划（同 schema）
                plan = req.get("plan")
                if not isinstance(plan, dict) or not plan.get("entities"):
                    self._json(400, {"ok": False, "error": "修订请求缺少有效计划"})
                    return
                try:
                    parse = call_step_patch(str(req.get("text", "")).strip(), plan, req.get("verify"))
                except PatchPromptTooLarge as e:
                    self._json(413, {"ok": False, "error": str(e)})
                    return
            elif self.path == "/api/tutor":
                question = str(req.get("question", "")).strip()
                if not question:
                    self._json(400, {"ok": False, "error": "请先输入你想问导师的问题"})
                    return
                if len(question) > 1500:
                    self._json(413, {"ok": False, "error": "提问过长（上限 1500 字符）"})
                    return
                raw_hist = req.get("history")
                hist = raw_hist if isinstance(raw_hist, list) else []
                tutor = call_tutor(
                    question,
                    str(req.get("sceneSummary", ""))[:3600],
                    str(req.get("explainSummary", ""))[:1500],
                    str(req.get("activeTip", ""))[:400],
                    history=hist,
                )
                meta = tutor.pop("_meta", {}) if isinstance(tutor, dict) else {}
                resp = {"ok": True, "tutor": tutor, "modelUsed": meta.get("model", STEP_MODEL), "elapsedMs": meta.get("elapsedMs", 0)}
                _attach_meta_fields(resp, meta)
                self._json(200, resp)
                return
            else:
                data_url = req.get("image", "")
                if not data_url.startswith("data:image/") or "," not in data_url:
                    self._json(400, {"ok": False, "error": "图片格式无效"})
                    return
                b64 = data_url.split(",", 1)[1]
                if len(b64) * 3 / 4 > MAX_BODY:
                    self._json(413, {"ok": False, "error": "图片过大（上限 8MB）"})
                    return
                parse = call_step(data_url)
            meta = parse.pop("_meta", {}) if isinstance(parse, dict) else {}
            resp = {"ok": True, "parse": parse, "modelUsed": meta.get("model", STEP_MODEL), "elapsedMs": meta.get("elapsedMs", 0)}
            _attach_meta_fields(resp, meta)
            self._json(200, resp)
        except urllib.error.HTTPError as e:
            # 不透传上游响应体（可能含 key 相关信息），只给状态码归类；
            # retryable=结构化重试信号（AG-593）：401 鉴权失败绝不重试，429 退避后可重试
            if e.code == 401:
                resp = {"ok": False, "error": "解析服务鉴权失败", "retryable": False}
            elif e.code == 429:
                resp = {"ok": False, "error": "解析服务限流，请稍后重试", "retryable": True, "retryAfterMs": 3000}
            else:
                resp = {"ok": False, "error": f"解析服务错误(HTTP {e.code})", "retryable": True}
            _attach_exc_meta(resp, e)
            self._json(502, resp)
        except json.JSONDecodeError as e:
            if "__truncated__" in str(getattr(e, "msg", "")):
                resp = {"ok": False, "error": "模型输出被截断（达到 max_tokens 上限），请重试", "retryable": True}   # AG-508
            else:
                resp = {"ok": False, "error": "解析服务返回了无法解析的内容，请重试", "retryable": True}
            _attach_exc_meta(resp, e)
            self._json(502, resp)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            return
        except Exception as e:
            msg = "解析服务连接失败" + ("（超时）" if isinstance(e, TimeoutError) else "")
            try:
                resp = {"ok": False, "error": msg, "retryable": True}
                _attach_exc_meta(resp, e)
                self._json(502, resp)
            except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                return


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8721
    class QuietThreadingHTTPServer(http.server.ThreadingHTTPServer):
        # 浏览器加载 ES module 图会瞬时并发十几个静态资源；默认 listen backlog=5
        # 在 Windows 上偶发把真实资源请求打成 ERR_CONNECTION_REFUSED（p54/p37 曾因此假红）。
        request_queue_size = 64
        daemon_threads = True

    QuietThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()

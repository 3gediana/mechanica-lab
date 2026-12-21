"""Optional text Agent capability. Mirrors the bounded canvas executor."""
import json
import re

ROLES = {"ramp": "ramp", "table": "ground", "incoming": "box",
         "waiting": "box", "spring": "spring"}
LINKS = [("exit-ramp", "ramp", "incoming"), ("stick", "incoming", "waiting"),
         ("activate-spring", "waiting", "spring")]
REGIONS = {"ramp": "kinetic-friction", "table": "smooth"}
INITIAL = {"incoming": "rest-on-ramp", "waiting": "rest-on-table"}
SYMBOLS = ("mIncoming", "mWaiting", "theta", "D", "muRamp", "k", "xCompression")

def prompt():
    shape = dict(kind="staged-track@1", entities=[
        dict(role=r, type=t, id=r, evidence="<题干连续原文>") for r, t in ROLES.items()
    ], actions=[dict(kind=k, **{"from": a, "to": b}, evidence="<题干连续原文>")
                for k, a, b in LINKS], regions=REGIONS, initial=INITIAL,
        symbols={k: "<题干变量原记号>" for k in SYMBOLS})
    return """\n文字 Agent 的可选建场能力（仅在题意明确匹配时填写 stagedTrack）：
- 仅在单一直斜坡上物块由静止沿粗糙坡滑下、进入光滑水平桌面、与桌上静止的另一块完全非弹性粘连，组合体再沿同一直线碰到未预压的固定理想弹簧时，才返回此能力。顺序必须原样，否则省略 stagedTrack，不把多事件拆伪成静态连接。
- 顶层仍输出 JSON，保留 questionType，并把下面的结构放在可选顶层 stagedTrack；不得同时搭静态 joint/attaches。每个 evidence 必须是提交文字的连续原文，分别支持此角色/动作；ID 由你选唯一短 ASCII 标识，所有引用必须对上。symbols 是题面符号的原字符串；不得补数值、时间、初始焊接或预先挂簧。示意参数只在用户单独同意后由画布处理，不是题面答案。信息不足、事件不全、路线或物理约束不匹配时省略 stagedTrack，按普通题或不确定题处理。
- stagedTrack 的形状（占位内容严禁直接照抄）：""" + json.dumps(shape, ensure_ascii=False)

def validate(raw, question):
    def reject(message):
        raise ValueError("阶段建场契约：" + message)

    def keys(obj, expected):
        return isinstance(obj, dict) and set(obj) == set(expected)

    def evidence(value):
        return isinstance(value, str) and 2 <= len(value.strip()) <= 250 and value.strip() in question

    if not keys(raw, ("kind", "entities", "actions", "regions", "initial", "symbols")) or raw["kind"] != "staged-track@1":
        reject("版本或结构无效")
    entities, actions = raw["entities"], raw["actions"]
    if not isinstance(entities, list) or len(entities) != len(ROLES):
        reject("需五个角色")
    if not isinstance(actions, list) or len(actions) != len(LINKS):
        reject("需三个事件")
    ids = {}
    for e in entities:
        if not keys(e, ("role", "type", "id", "evidence")):
            reject("实体结构无效")
        r, i = e["role"], e["id"]
        if (not isinstance(r, str) or r not in ROLES or r in ids or e["type"] != ROLES[r]
                or not isinstance(i, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,30}", i) or i in ids.values()):
            reject("实体角色、组件类型或 ID 无效")
        if not evidence(e["evidence"]):
            reject("实体缺题干原文证据")
        ids[r] = i
    if raw["regions"] != REGIONS or raw["initial"] != INITIAL:
        reject("摩擦区或初始状态不匹配")
    for a, (kind, src, dst) in zip(actions, LINKS):
        if not keys(a, ("kind", "from", "to", "evidence")) or (a["kind"], a["from"], a["to"]) != (kind, ids[src], ids[dst]):
            reject("事件顺序或对象 ID 不匹配")
        if not evidence(a["evidence"]):
            reject("事件缺题干原文证据")
    s = raw["symbols"]
    if not keys(s, SYMBOLS) or any(not isinstance(v, str) or not 1 <= len(v.strip()) <= 32
            or v.strip() not in question or not any(c.isalpha() for c in v) for v in s.values()):
        reject("原题符号不齐，不补数")

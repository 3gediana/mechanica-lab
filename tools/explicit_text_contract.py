"""Two literal question-to-plan checks; not a topic classifier or solver."""
import re
import unicodedata
from decimal import Decimal

NUMBER = r"(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)"
PAIR = re.compile(r"(?:两(?:颗|个)?(?:小)?球|二(?:颗|个)?(?:小)?球|2(?:颗|个)?(?:小)?球|two (?:small )?(?:balls|spheres))", re.I)
HEADON = re.compile(r"正碰|对撞|head[- ]on", re.I)
E_PREFIX = (r"(?:(?:恢复系数|弹性系数|coefficient\s+of\s+restitution)\s*"
            r"(?:e\s*=\s*|[=:]\s*|(?:取值为|取为|为|是|取|is)\s*)?|(?<![A-Za-z0-9_])e\s*=\s*)")
E_LITERAL = re.compile(E_PREFIX + r"([+\-−]?" + NUMBER
                       + r")(?![A-Za-z0-9_]|\.[0-9]|\s*(?:[/／*^%～~±+−-]|或|至|到|以上|以下|之间))", re.I)
DEPTH_PAIR = re.compile(r"(?:水面|液面)下\s*(" + NUMBER + r")\s*(?:m(?![a-z])|米)\s*(?:和|与|及|、|,)\s*(?:(?:水面|液面)下\s*)?(" + NUMBER + r")\s*(?:m(?![a-z])|米)", re.I)


def values(raw):
    return raw if isinstance(raw, dict) else {}


def number(raw):
    if isinstance(raw, bool) or not isinstance(raw, (int, float, str)):
        return None
    value = str(raw).strip()
    return Decimal(value) if re.fullmatch(r"[+-]?" + NUMBER + r"(?:[eE][+-]?[0-9]{1,3})?", value) else None


def validate_explicit_text_plan(raw_text, plan):
    # Only defend positive, simple single-scene relations stated in the source.
    # Quoted/alternative values and general derivations are outside this guard.
    text = unicodedata.normalize("NFKC", raw_text)
    if not isinstance(plan, dict):
        return
    entities = [e for e in plan["entities"] if isinstance(e, dict)] if isinstance(plan.get("entities"), list) else []

    found_e = list(E_LITERAL.finditer(text))
    if (PAIR.search(text) and HEADON.search(text) and len(found_e) == 1
            and not re.search(r"(?:不要|不能|不是|并非|不应|不|别|\bnot)\s*(?:使用|用|取|按|设成|设)?\s*$",
                              text[:found_e[0].start()], re.I)):
        expected_e = Decimal(found_e[0].group(1).replace("−", "-"))
        if not 0 <= expected_e <= 1:
            raise ValueError("原题写明的正碰恢复系数不在可搭建的 [0,1]；不会代填默认值。")
        invalid_layout = (plan.get("joint") or plan.get("attaches") or plan.get("stagedTrack"))
        balls = [e for e in entities if e.get("type") in {"sphere", "球"}]
        if (len(balls) != 2 or any(e.get("type") not in {"sphere", "球", "ground", "地面"} for e in entities)
                or invalid_layout
                or any(values(e.get("given")).get("fixed") in (1, True, "1")
                       or values(e.get("physics")).get("body") in ("fixed", "none")
                       or values(e.get("given")).get("restitution") is not None
                          and number(values(e.get("given")).get("restitution")) != expected_e
                       for e in balls)):
            raise ValueError(f"原题的两球正碰恢复系数 e={expected_e}，当前方案未把该值一致绑定给两个可动球；未更新画布。")
        # Only fill omissions from the one matched original scalar. Never
        # overwrite a different explicit coefficient or a contradictory layout.
        for ball in balls:
            if values(ball.get("given")).get("restitution") is None:
                ball["given"] = {**values(ball.get("given")), "restitution": float(expected_e)}

    pair = DEPTH_PAIR.search(text)
    if pair and re.search(r"静液|静止液体|静水", text) and re.search(r"表压|静水压强|静液压强", text):
        depths = sorted(Decimal(x) for x in pair.groups())
        tanks = [e for e in entities if e.get("type") in {"tank", "水槽", "液槽"}]
        probes = [e for e in entities if e.get("type") in {"pressureProbe", "水压探头"}]
        given_depths = [number(values(e.get("given")).get("probeDepth")) for e in probes]
        if (len(tanks) != 1 or len(probes) != 2 or len(entities) != 3
                or None in given_depths or sorted(given_depths) != depths):
            raise ValueError("原题要求同一静液内两点静压；方案须有一个液槽和两个明确绑定原题深度的静压探头，不能用别的场景或编造深度。")

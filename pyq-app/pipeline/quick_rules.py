"""Measure the popular rules of thumb on the bank, so a Quick solve can quote a trick only with its real record.

Writes data/solve-rules.json: for each rule, how often it held over all years (2016 onwards) and over the last
five papers. Statement rules use the statements the bank stores with a truth (a rough word match on each
statement's text); option rules use the official keys of GS direct and code questions.
Usage (from pyq-app/): python pipeline/quick_rules.py
"""
import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
bank = json.loads((ROOT / "public" / "data" / "bank.json").read_text(encoding="utf-8"))
qs = [q for q in bank["questions"] if q["answer"] and q["answerStatus"] != "dropped"]
LAST = max(q["year"] for q in qs) - 4

WORD_RULES = [
    ("only", r"\bonly\b", "A statement with \"only\" is false"),
    ("all", r"\ball\b", "A statement with \"all\" is false"),
    ("every-always-never", r"\b(every|always|never)\b", "A statement with \"every\", \"always\" or \"never\" is false"),
    ("cannot", r"\bcannot\b", "A statement with \"cannot\" is false"),
    ("no-none", r"\b(no|none)\b", "A statement with \"no\" or \"none\" is false"),
    ("must-shall", r"\b(must|shall)\b", "A statement with \"must\" or \"shall\" is false"),
    ("can-may", r"\b(can|may)\b", "A statement with \"can\" or \"may\" is true"),
    ("first", r"\bfirst\b", "A statement with \"first\" is false"),
    ("number", r"\d", "A statement with a number or year in it is false"),
]


def share(pairs):
    hits = [ok for _, ok in pairs]
    return {"held": sum(hits), "of": len(hits), "pct": round(100 * sum(hits) / len(hits)) if hits else None}


def record(pairs):
    return {"all": share(pairs), "last5": share([(y, ok) for y, ok in pairs if y >= LAST])}


rules = []
statements = []
for q in qs:
    st = q.get("statements")
    if q["paper"] != "gs" or not st or st.get("kind") not in ("statements", "pairs"):
        continue
    for it in st["items"]:
        if isinstance(it.get("truth"), bool):
            statements.append((q["year"], it["text"], it["truth"]))

rules.append({"id": "base-false", "rule": "Any one statement is false",
              **record([(y, not t) for y, _, t in statements])})
for rid, pat, text in WORD_RULES:
    want_true = rid == "can-may"
    pairs = [(y, t == want_true) for y, tx, t in statements if re.search(pat, tx, re.I)]
    rules.append({"id": rid, "rule": text, **record(pairs)})

# options
all_code, longest, letter = [], [], defaultdict(list)
for q in qs:
    if q["paper"] != "gs":
        continue
    st = q.get("statements")
    if q["format"] == "statements-code" and st and st.get("implies"):
        imp = st["implies"]
        alls = [o for o, v in imp.items() if isinstance(v, dict) and v and all(x is True for x in v.values())]
        if alls:
            all_code.append((q["year"], q["answer"] in alls))
    if q["format"] == "direct":
        lens = {k: len(v) for k, v in q["options"].items()}
        top = max(lens.values())
        tops = [k for k, v in lens.items() if v == top]
        if len(tops) == 1 and top >= 1.25 * sorted(lens.values())[-2]:
            longest.append((q["year"], q["answer"] == tops[0]))
rules.append({"id": "all-code", "rule": "Where a code question offers \"all of them\", it is the answer (chance: 25%)", **record(all_code)})
rules.append({"id": "longest-option", "rule": "In a direct GS question, a clearly longest option is the answer (chance: 25%)", **record(longest)})

out = {"note": "Made by pipeline/quick_rules.py. A rough word match; a hint, never a proof.",
       "lastFiveFrom": LAST, "rules": rules}
(ROOT / "data" / "solve-rules.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
for r in rules:
    a, l = r["all"], r["last5"]
    print(f"{r['rule'][:78]:80s} all {a['pct']}% of {a['of']}   last five {l['pct']}% of {l['of']}")

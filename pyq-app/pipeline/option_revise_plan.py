"""Plan a repair pass over an accepted year: which questions to reshape so the answer pattern stops being a tell.

Reads the year's accepted questions, works out each one's shape (statements, how many are correct) and gives a
share of the over-used shapes a new target, following the limits in OPTION-QUESTIONS-SPEC.md ("Vary the shape").
Also marks questions that share no key word with their source item, for the reviser to look at first.

Writes  pipeline/work/option-questions/revise/<year>/<group>-plan.json
Usage:  python option_revise_plan.py <year>
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

from option_items import GROUPS

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data" / "option-questions"
W = ROOT / "work" / "option-questions"

COUNT = {"none": 0, "only one": 1, "only two": 2, "only three": 3, "only four": 4,
         "all three": 3, "all the three": 3, "all four": 4, "all the four": 4, "all five": 5}
# what to do with each over-used "3 statements, 2 correct" code question, in turn
CODE_CYCLE = ["keep", "code 2 statements, 1 correct", "keep", "code 2 statements, both correct",
              "code 3 statements, 1 correct", "keep", "code 4 statements, 3 correct", "code 2 statements, 1 correct",
              "keep", "code 3 statements, all correct", "code 2 statements, both correct", "keep",
              "code 3 statements, 1 correct", "keep", "code 4 statements, 2 correct", "code 2 statements, 1 correct",
              "keep", "code 2 statements, both correct", "code 3 statements, 1 correct", "keep",
              "code 3 statements, all correct", "code 4 statements, all correct", "keep",
              "code 2 statements, neither correct"]
# and with each "Only two" how-many question
HOW_CYCLE = ["how-many: None", "keep", "how-many: Only one", "how-many: None", "keep", "how-many: Only one",
             "keep", "how-many: None", "how-many: Only one"]
STOP = set("which following statements correct their there about under being would other these those where while "
           "after before between through should india indian government state states country countries first within "
           "without against during since because include includes including".split())


def labels(text):
    return set(re.findall(r"\b(?:\d+|[IVX]+)\b", text))


def shape(q):
    """-> ('code'|'how', statements, correct) or None."""
    opts = q["options"]
    if q["format"].endswith("how-many"):
        n = COUNT.get(re.sub(r"[^a-z ]", "", opts[q["answer"]].lower()).strip())
        rows = len(re.findall(r"^\s*(?:\|\s*)?(?:\d+|[IVX]+)\.", q["stem"], re.M))
        return ("how", rows, n) if n is not None else None
    if q["format"] in ("statements-code", "pairs-code"):
        every = set().union(*(labels(v) for v in opts.values()))
        ans = opts[q["answer"]].lower()
        n = 0 if "neither" in ans else len(every) if "both" in ans else len(labels(opts[q["answer"]]))
        return ("code", len(every), n)
    return None


def words(s):
    return {w for w in re.findall(r"[a-z]{5,}", re.sub(r"[*_]", "", s.lower())) if w not in STOP}


def main():
    year = sys.argv[1]
    qs = json.loads((DATA / f"{year}-gs.json").read_text(encoding="utf-8"))["questions"]
    group_of = {s: g for g, subs in GROUPS.items() for s in subs}
    dest = W / "revise" / year
    dest.mkdir(parents=True, exist_ok=True)
    ci = hi = 0
    plans = {g: [] for g in GROUPS}
    for q in sorted(qs, key=lambda q: q["id"]):
        sh = shape(q)
        todo = "keep"
        if sh == ("code", 3, 2):
            todo = CODE_CYCLE[ci % len(CODE_CYCLE)]
            ci += 1
        elif sh and sh[0] == "how" and sh[2] == 2:
            todo = HOW_CYCLE[hi % len(HOW_CYCLE)]
            hi += 1
        item, body = words(q["itemText"]), words(q["stem"] + " " + " ".join(q["options"].values()))
        rec = {"todo": todo, "shape": list(sh) if sh else None,
               "checkFidelity": bool(item) and not (item & body), **q}
        plans[group_of[q["subject"]]].append(rec)
    for g, recs in plans.items():
        (dest / f"{g}-plan.json").write_text(json.dumps(recs, ensure_ascii=False, indent=1), encoding="utf-8")
        c = Counter(r["todo"] for r in recs)
        print(f"{g:16} {len(recs):3} questions  reshape {len(recs) - c['keep']:3}  "
              f"look at fidelity {sum(r['checkFidelity'] for r in recs)}")
    print("targets:", dict(Counter(r["todo"] for recs in plans.values() for r in recs).most_common()))


if __name__ == "__main__":
    main()

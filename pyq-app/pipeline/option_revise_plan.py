"""Plan a repair pass over an accepted year: which questions to reshape so the answer pattern stops being a tell.

Reads the year's accepted questions, works out each one's shape (statements, how many are correct) and gives a
share of the over-used shapes a new target, following the limits in OPTION-QUESTIONS-SPEC.md ("Vary the shape"):

  code questions      the over-used "3 statements, 2 correct" shape is spread over the other shapes (CODE_CYCLE)
  how-many questions  for each number of rows (3, 4, 5): an answer that is right far more often than its even
                      share gives its surplus, spread evenly through the paper, to the answers that are short

Also marks questions that share no key word with their source item, for the reviser to look at first.

Writes  pipeline/work/option-questions/revise/<year>/<group>-plan.json
        (with --round <name>: revise/<year>/<name>/<group>-plan.json, so an earlier pass's files stay as its record)
Usage:  python option_revise_plan.py <year> [--round <name>]
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))  # so sibling scripts import under `python -I` too
from option_balance import COUNT, count_label, how_many_sets, labels, shape  # noqa: E402,F401
from option_items import GROUPS  # noqa: E402

DATA = ROOT.parent / "data" / "option-questions"
W = ROOT / "work" / "option-questions"

# what to do with each over-used "3 statements, 2 correct" code question, in turn
CODE_CYCLE = ["keep", "code 2 statements, 1 correct", "keep", "code 2 statements, both correct",
              "code 3 statements, 1 correct", "keep", "code 4 statements, 3 correct", "code 2 statements, 1 correct",
              "keep", "code 3 statements, all correct", "code 2 statements, both correct", "keep",
              "code 3 statements, 1 correct", "keep", "code 4 statements, 2 correct", "code 2 statements, 1 correct",
              "keep", "code 2 statements, both correct", "code 3 statements, 1 correct", "keep",
              "code 3 statements, all correct", "code 4 statements, all correct", "keep",
              "code 2 statements, neither correct"]
STOP = set("which following statements correct their there about under being would other these those where while "
           "after before between through should india indian government state states country countries first within "
           "without against during since because include includes including".split())


def words(s):
    return {w for w in re.findall(r"[a-z]{5,}", re.sub(r"[*_]", "", s.lower())) if w not in STOP}


def round_arg(argv):
    return argv[argv.index("--round") + 1] if "--round" in argv else None


def how_many_targets(questions, year):
    """{id: "how-many: <answer>"} for the questions of one year that should change so each set evens out.

    For every number of rows: an answer that is right more than 1.3 times as often as an even split would make it
    comes down to the even share (+1); the questions to change are taken evenly through the paper (by id), and
    each gets the answer that is then furthest below its share. A set already close to even is left alone."""
    todo = {}
    for (scope, rows), s in how_many_sets(questions).items():
        if scope != year or s["n"] < 8:
            continue
        even = s["n"] / len(s["offered"])
        have = dict(s["counts"])
        for k in s["offered"]:
            if have[k] <= 1.3 * even:
                continue
            surplus = have[k] - int(even + 1)
            ids = sorted(s["ids"].get(k, []))
            step = len(ids) / surplus
            for j in range(surplus):
                short = min((x for x in s["offered"] if x != k), key=lambda x: (have[x], x))
                if have[short] >= even:
                    break
                todo[ids[int(j * step)]] = f"how-many: {count_label(rows, short)}"
                have[short] += 1
                have[k] -= 1
    return todo


def main():
    year = sys.argv[1]
    rnd = round_arg(sys.argv)
    qs = json.loads((DATA / f"{year}-gs.json").read_text(encoding="utf-8"))["questions"]
    group_of = {s: g for g, subs in GROUPS.items() for s in subs}
    dest = W / "revise" / year / rnd if rnd else W / "revise" / year
    dest.mkdir(parents=True, exist_ok=True)
    how = how_many_targets(qs, int(year))
    code = Counter(sh[1:] for sh in map(shape, qs) if sh and sh[0] == "code")
    # the code cycle is for a year whose "3 statements, 2 correct" shape is over the spec's limit (35%)
    spread_code = sum(code.values()) and code[(3, 2)] / sum(code.values()) > 0.35
    ci = 0
    plans = {g: [] for g in GROUPS}
    for q in sorted(qs, key=lambda q: q["id"]):
        sh = shape(q)
        todo = how.get(q["id"], "keep")
        if spread_code and sh == ("code", 3, 2):
            todo = CODE_CYCLE[ci % len(CODE_CYCLE)]
            ci += 1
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
    print("plans ->", dest)


if __name__ == "__main__":
    main()

"""Leak check: does an option question give away the answer to the UPSC question it was made from?

A student may meet an option question before sitting its source paper as a mock. A stem that states the fact the
UPSC question asked for ("the Nature Restoration Law of the European Union" for "Which organization enacted the
Nature Restoration Law?") spoils that question. The rule and the three levels (outright, partial, none) are in
OPTION-QUESTIONS-SPEC.md, "Leak check". A leak is recorded, not rejected.

  python option_leak.py <year>      write check/<year>/<group>-leak.json: every accepted question's stem and
                                    options beside its source question, that question's key and the truth of
                                    each of its statements, for a checker agent to judge
  python option_leak.py --report    count the verdicts for the questions now in data/option-questions

Verdicts are read from check/<year>/**/<group>-leak-verdicts.json ([{"id", "leak", "why"}]) and from the "leak"
field of any other *verdicts.json there (the checker of a new or revised question records it in its verdict).
Writes  pipeline/work/option-questions/leak-report.json
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))  # so sibling scripts import under `python -I` too
from option_items import GROUPS  # noqa: E402

APP = ROOT.parent
DATA = APP / "data" / "option-questions"
W = ROOT / "work" / "option-questions"
LEVELS = ("outright", "partial", "none")


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def source_row(s):
    """A UPSC question as the leak check needs it: stem, options, key, and the truth of each statement."""
    src = {"qid": s["id"], "stem": s["stem"], "options": s["options"], "answer": s["answer"]}
    if s.get("statements"):
        src["truth"] = {i["label"]: i["truth"] for i in s["statements"]["items"]}
    return src


def write_inputs(year):
    bank = {q["id"]: q for q in load(APP / "public" / "data" / "bank.json")["questions"]}
    group_of = {s: g for g, subs in GROUPS.items() for s in subs}
    rows = {g: [] for g in GROUPS}
    for q in load(DATA / f"{year}-gs.json")["questions"]:
        rows[group_of[q["subject"]]].append({"id": q["id"], "stem": q["stem"], "options": q["options"],
                                             "source": source_row(bank[q["sourceQid"]])})
    dest = W / "check" / str(year)
    dest.mkdir(parents=True, exist_ok=True)
    for g, r in rows.items():
        (dest / f"{g}-leak.json").write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{g:16} {len(r)} questions")


def verdicts(year):
    """id -> (leak, why) for the questions as they are now.

    The year's own files come first (the audit and the first checks). Then each later round's folder, whose
    verdicts are filed under the id the question had when it was checked: where that round replaced the question,
    the verdict belongs to the new id (rejected/<year>-revise-<round>.json has the map)."""
    found = {}

    def take(path, rename):
        d = load(path)
        for v in d if isinstance(d, list) else d.get("verdicts", []):
            if isinstance(v, dict) and v.get("leak") in LEVELS:
                found[rename.get(v["id"], v["id"])] = (v["leak"], v.get("why") or "")

    base = W / "check" / str(year)
    for f in sorted(base.glob("*verdicts.json")):
        take(f, {})
    rounds = []
    for folder in (d for d in base.iterdir() if d.is_dir()):
        log = W / "rejected" / f"{year}-revise-{folder.name}.json"
        done = load(log) if log.exists() else {}
        rounds.append((done.get("acceptedAt", ""), folder.name, folder, done.get("replaced", {})))
    for _, _, folder, rename in sorted(rounds, key=lambda r: r[:2]):  # in the order the rounds were accepted
        for f in sorted(folder.glob("*verdicts.json")):
            take(f, rename)
    return found


def report():
    out = {"years": {}, "flagged": [], "notJudged": []}
    total = Counter()
    for path in sorted(DATA.glob("*-gs.json"), reverse=True):
        year = path.stem.split("-")[0]
        got = verdicts(year)
        c = Counter()
        for q in load(path)["questions"]:
            leak, why = got.get(q["id"], ("not judged", ""))
            c[leak] += 1
            if leak in ("outright", "partial"):
                out["flagged"].append({"id": q["id"], "leak": leak, "why": why})
            elif leak == "not judged":
                out["notJudged"].append(q["id"])
        out["years"][year] = dict(c)
        total.update(c)
        n = sum(c.values())
        print(f"{year}: {n} questions; " + ", ".join(f"{k} {c[k]}" for k in (*LEVELS, "not judged") if c[k]))
    n = sum(total.values())
    flagged = total["outright"] + total["partial"]
    print(f"all: {n} questions; the leak check flags {flagged} ({flagged * 100 // max(1, n)}%): "
          f"{total['outright']} outright, {total['partial']} partial; not judged {total['not judged']}")
    out["all"] = dict(total)
    (W / "leak-report.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("report ->", W / "leak-report.json")


if __name__ == "__main__":
    if "--report" in sys.argv:
        report()
    elif len(sys.argv) == 2 and sys.argv[1].isdigit():
        write_inputs(int(sys.argv[1]))
    else:
        sys.exit(__doc__)

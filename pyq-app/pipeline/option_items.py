"""List the source items (named options, statements, pairs) of one year's GS paper, for writing option questions.

An item is one piece of knowledge UPSC printed in a question:
  - direct questions: each option (a)-(d) that names something (codes, numbers and "None of the above" skipped)
  - statement / pair / Statement-I-II questions: each statement or row, from data/statements.json;
    questions missing there are passed whole with role "split", for the writer to split.
Items already covered by a newer year (same normalised text in data/option-questions/registry.json) are marked
`covered` so the writer only records the extra appearance.

Writes  pipeline/work/option-questions/items/<year>/<group>.json  one file per subject group
Usage:  python option_items.py <year>
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT.parent
DATA = APP / "data"
GROUPS = {
    "polity": ["polity"],
    "history-culture": ["history-ancient", "history-medieval", "history-modern", "art-culture"],
    "economy": ["economy"],
    "env-geo": ["environment", "geography"],
    "sci-tech": ["science-tech"],
    "current-ir": ["current-ir"],
}
CODE = re.compile(
    r"^\s*(?:[0-9IVX,\s]+|only|and|both|neither|nor|none|all|of|the|above|one|two|three|four|five|six|seven|"
    r"statements?|pairs?|is|are|correct|[A-D]\s*-\s*\d[,\s]*)+\s*\.?$",
    re.I,
)


def norm(s):
    s = re.sub(r"[*_`]", "", s or "").lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()


def main():
    year = int(sys.argv[1])
    bank = json.loads((APP / "public" / "data" / "bank.json").read_text(encoding="utf-8"))
    statements = json.loads((DATA / "statements.json").read_text(encoding="utf-8"))
    reg_path = DATA / "option-questions" / "registry.json"
    registry = json.loads(reg_path.read_text(encoding="utf-8")) if reg_path.exists() else {"items": {}}
    covered = registry["items"]

    out = {g: [] for g in GROUPS}
    group_of = {s: g for g, subs in GROUPS.items() for s in subs}
    seen = Counter()
    for q in bank["questions"]:
        if q["paper"] != "gs" or q["year"] != year:
            continue
        g = group_of[q["subject"]]
        ctx = {"qid": q["id"], "subject": q["subject"], "topic": q["topic"], "stem": q["stem"],
               "options": q["options"], "answer": q["answer"], "explanation": (q.get("explanation") or "")[:900]}
        items = []
        if q["format"] == "direct":
            for k, v in q["options"].items():
                if CODE.match(v) or norm(v) in ("none of the above", "all of the above", "") or len(norm(v)) < 2:
                    continue
                items.append({"key": f"{q['id']}:{k}", "label": k, "text": v,
                              "role": "correct-option" if k == q["answer"] else "wrong-option"})
        elif q["id"] in statements:
            st = statements[q["id"]]
            for it in st["items"]:
                items.append({"key": f"{q['id']}:{it['label']}", "label": it["label"], "text": it["text"],
                              "role": "true-statement" if it["truth"] else "false-statement", "why": it.get("why", "")})
        else:
            items.append({"key": f"{q['id']}:*", "label": "*", "text": "", "role": "split"})
        for it in items:
            n = norm(it["text"])
            seen[n] += 1
            if n and n in covered:
                it["covered"] = covered[n]
            elif n and seen[n] > 1:
                it["duplicateInYear"] = True
        out[g].append({**ctx, "items": items})

    dest = ROOT / "work" / "option-questions" / "items" / str(year)
    dest.mkdir(parents=True, exist_ok=True)
    for g, qs in out.items():
        (dest / f"{g}.json").write_text(json.dumps(qs, ensure_ascii=False, indent=1), encoding="utf-8")
        n = sum(len(q["items"]) for q in qs)
        split = sum(1 for q in qs for i in q["items"] if i["role"] == "split")
        cov = sum(1 for q in qs for i in q["items"] if i.get("covered"))
        print(f"{g:16} {len(qs):3} questions  {n:4} items  ({split} to split, {cov} already covered)")


if __name__ == "__main__":
    main()

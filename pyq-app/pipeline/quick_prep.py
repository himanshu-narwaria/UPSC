"""Make the Quick solve working files for one year (pipeline/QUICK-SOLVE-SPEC.md).

  python pipeline/quick_prep.py <year>           writer inputs: work/quick-solve/<year>/<group>/input.json
  python pipeline/quick_prep.py <year> --blind [group ...]
                                                 checker blind files: work/quick-solve/<year>/<group>/blind.json
                                                 (run for a group only after its writer has finished)
  python pipeline/quick_prep.py mock-2027        the same for a mock set: mock-2027 (GS) + mock-2027-csat;
                                                 mock-2027-2 is the second 2027 GS and CSAT papers
Dropped questions are left out: they get no card (quick_accept.py logs them).
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import quick_check as qc  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "pipeline" / "work" / "quick-solve"

GROUPS = {
    "gs-polity-history": ("gs", {"polity", "history-ancient", "history-medieval", "history-modern", "art-culture"}),
    "gs-economy": ("gs", {"economy"}),
    "gs-env-geo": ("gs", {"environment", "geography"}),
    "gs-sci-current": ("gs", {"science-tech", "current-ir"}),
    "csat-comprehension": ("csat", {"comprehension"}),
    "csat-maths-data": ("csat", {"numeracy", "data-interpretation", "decision-making"}),
    "csat-reasoning": ("csat", {"reasoning"}),
}


def group_of(q):
    for g, (paper, subjects) in GROUPS.items():
        if q["paper"] == paper and q["subject"] in subjects:
            return g
    raise SystemExit(f"{q['id']}: subject {q['subject']} is in no group")


def passage_of(bank, q):
    if not q.get("passageId"):
        return None
    p = bank["passages"][q["passageId"]]
    text = p["text"]
    if "](" in text and ".png" in text:
        text += "\n\n(The passage is an image: open the file named above in data/figures/ and read it there.)"
    return {"id": p["id"], "directions": p.get("directions", ""), "text": text}


def statements_of(q):
    st = q.get("statements")
    if not st:
        return None
    kind, imp, _labels = qc.implies_for(q)
    out = []
    for it in st["items"]:
        row = {"label": it["label"], "text": it["text"], "truth": it.get("truth"), "why": it.get("why", "")}
        lab = qc.norm_label(it["label"])
        if kind == "truth" and imp and isinstance(it.get("truth"), bool):
            row["cuts"] = sum(1 for o in imp if lab in imp[o] and imp[o][lab] != it["truth"])
        out.append(row)
    return out


def questions_of(bank, run):
    """A UPSC year ("2025"), or a mock set ("mock-2027": mock-2027 and mock-2027-csat; "mock-2027-2": the second
    2027 GS and CSAT papers)."""
    if run.isdigit():
        return [q for q in bank["questions"] if not q.get("mock") and q["year"] == int(run)]
    qs = [q for q in bank["questions"] if q.get("set") == run]
    if not qs:
        raise SystemExit(f"no year or mock set called {run}")
    return qs


def main():
    run = sys.argv[1]
    blind = "--blind" in sys.argv
    only = [a for a in sys.argv[2:] if not a.startswith("--")]
    bank, _ = qc.load_bank()
    qs = [q for q in questions_of(bank, run) if q["answerStatus"] != "dropped" and q["answer"]]
    by_group = {g: [] for g in GROUPS}
    for q in qs:
        by_group[group_of(q)].append(q)
    for g, items in by_group.items():
        if only and g not in only:
            continue
        if not items:
            continue
        folder = WORK / run / g
        folder.mkdir(parents=True, exist_ok=True)
        rows = []
        for q in items:
            row = {"id": q["id"], "paper": q["paper"], "format": q["format"], "topic": q["topic"],
                   "stem": q["stem"], "options": q["options"], "passage": passage_of(bank, q)}
            if not blind:
                row.update({
                    "subject": q["subject"], "answer": q["answer"], "alsoAccepted": q.get("alsoAccepted"),
                    "answerStatus": q["answerStatus"], "answerNote": q.get("answerNote"),
                    "explanation": q.get("explanation", ""), "maxWords": max(qc.words(q.get("explanation", "")), 45),
                    "statements": statements_of(q), "needsTime": q["paper"] == "csat" and q["subject"] != "comprehension",
                    "needsJudge": q["format"] in qc.CODE_FORMATS | qc.HOW_MANY_FORMATS | {qc.SR_FORMAT},
                    # a mock question's checked facts with their sources, and a CSAT key's verified working
                    "facts": q.get("facts"), "working": q.get("working"),
                })
            rows.append({k: v for k, v in row.items() if v is not None})
        name = "blind.json" if blind else "input.json"
        (folder / name).write_text(json.dumps({"group": g, "run": run, "questions": rows}, ensure_ascii=False, indent=1),
                                   encoding="utf-8")
        print(f"{g}: {len(rows)} questions -> {folder / name}")


if __name__ == "__main__":
    main()

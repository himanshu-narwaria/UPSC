"""Fix doubtful lines in existing explanations: one agent rewrites, a different agent checks, only accepted fixes go in.

Usage:
  python explain_fix.py prep             build work/explain-fix/<batch>.json from the Quick solve notes and "(check this)"
  python explain_fix.py apply [--dry-run] write every fix whose checker verdict is accept into the data files

Inputs:  pipeline/work/quick-solve/*/report.json (explanationErrors), data/explanations/*.json,
         data/papers, data/answers, data/mock-papers (explanations of mock questions live in the mock file)
Agents:  <batch>-fixes.json    [{"id", "action": "rewrite"|"keep", "explanation", "changed", "sources"}]
         <batch>-verdicts.json [{"id", "verdict": "accept"|"reject", "why", "sources"}]
Output:  data/explanations/<key>.json or data/mock-papers/<mock>.json, and work/explain-fix/applied.json
"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"
W = ROOT / "work" / "explain-fix"
QS = ROOT / "work" / "quick-solve"


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def save(p, obj):
    Path(p).write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def batch_of(qid):
    if qid.startswith("mk-"):
        return "csat" if "-csat-" in qid else "gs-new"
    year, paper = qid.split("-")[:2]
    if paper == "csat":
        return "csat"
    return "gs-old" if int(year) <= 2020 else "gs-new"


def mock_files():
    out = {}
    for f in sorted((DATA / "mock-papers").glob("mock-*.json")):
        m = load(f)
        for q in m.get("questions", []):
            out[q["id"]] = (f, m, q)
    return out


def collect():
    notes = defaultdict(list)
    for f in sorted(QS.glob("*/report.json")):
        for e in load(f).get("explanationErrors") or []:
            notes[e["id"]].append({"by": e.get("by"), "note": e.get("note")})
    flagged = set()
    for f in sorted((DATA / "explanations").glob("*.json")):
        d = load(f)
        for n, t in d["items"].items():
            if "check this" in t:
                flagged.add(f"{d['key']}-{int(n):03d}")
    return notes, flagged


def entry(qid, notes, flagged, mocks):
    if qid in mocks:
        f, m, q = mocks[qid]
        passage = next((p for p in m.get("passages", []) if p.get("id") == q.get("passageId")), None)
        return {"id": qid, "file": f"data/mock-papers/{f.name}", "stem": q["stem"], "options": q["options"],
                "passage": passage, "answer": q["answer"], "answerSource": "mock paper key (AI-written, checked)",
                "explanation": q.get("explanation", ""), "notes": notes.get(qid, []), "checkThis": "check this" in q.get("explanation", "")}
    key, num = qid.rsplit("-", 1)
    paper = load(DATA / "papers" / f"{key}.json")
    q = next(x for x in paper["questions"] if x["number"] == int(num))
    passage = next((p for p in paper.get("passages", []) if p.get("id") == q.get("passageId")), None)
    a = load(DATA / "answers" / f"{key}.json")["answers"].get(str(int(num)))
    expl = load(DATA / "explanations" / f"{key}.json")["items"].get(str(int(num)), "")
    return {"id": qid, "file": f"data/explanations/{key}.json", "stem": q["stem"], "options": q["options"],
            "figures": [x["file"] for x in q.get("figures", [])], "passage": passage, "answer": a,
            "answerSource": "UPSC key (see data/answers)", "explanation": expl,
            "notes": notes.get(qid, []), "checkThis": qid in flagged}


def prep():
    notes, flagged = collect()
    mocks = mock_files()
    ids = sorted(set(notes) | flagged)
    batches = defaultdict(list)
    for qid in ids:
        batches[batch_of(qid)].append(entry(qid, notes, flagged, mocks))
    W.mkdir(parents=True, exist_ok=True)
    for b, rows in sorted(batches.items()):
        save(W / f"{b}.json", rows)
        print(f"{b:8} {len(rows):3} questions -> {W / (b + '.json')}")
    print(f"total    {len(ids):3}")


def apply(dry):
    mocks = mock_files()
    applied, skipped = [], []
    edits = defaultdict(dict)  # file -> {id: new explanation}
    for fx in sorted(W.glob("*-fixes.json")):
        b = fx.name[: -len("-fixes.json")]
        vp = W / f"{b}-verdicts.json"
        verdicts = {v["id"]: v for v in load(vp)} if vp.exists() else {}
        for f in load(fx):
            v = verdicts.get(f["id"])
            if f.get("action") != "rewrite":
                skipped.append({"id": f["id"], "why": "kept: " + (f.get("changed") or ""), "verdict": (v or {}).get("verdict")})
                continue
            if not v or v.get("verdict") != "accept":
                skipped.append({"id": f["id"], "why": "not accepted: " + ((v or {}).get("why") or "no verdict")})
                continue
            text = f["explanation"].strip()
            if "check this" in text.lower():
                skipped.append({"id": f["id"], "why": "rewrite still says (check this)"})
                continue
            target = f"data/mock-papers/{mocks[f['id']][0].name}" if f["id"] in mocks else f"data/explanations/{f['id'].rsplit('-', 1)[0]}.json"
            edits[target][f["id"]] = text
            applied.append({"id": f["id"], "changed": f.get("changed", ""), "sources": f.get("sources", []), "checker": v.get("why", "")})
    for target, byid in edits.items():
        p = ROOT.parent / target
        d = load(p)
        if target.startswith("data/mock-papers/"):
            for q in d["questions"]:
                if q["id"] in byid:
                    q["explanation"] = byid[q["id"]]
        else:
            for qid, text in byid.items():
                d["items"][str(int(qid.rsplit("-", 1)[1]))] = text
        if not dry:
            save(p, d)
    if not dry:
        log = load(W / "applied.json") if (W / "applied.json").exists() else []
        done = {x["id"] for x in log}
        save(W / "applied.json", log + [x for x in applied if x["id"] not in done])
    print(f"{'would apply' if dry else 'applied'} {len(applied)}; left as they are {len(skipped)}")
    for s in skipped:
        print(f"  {s['id']}: {s['why'][:140]}")
    print("files: " + ", ".join(sorted(edits)))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "prep":
        prep()
    elif cmd == "apply":
        apply("--dry-run" in sys.argv)
    else:
        print(__doc__)

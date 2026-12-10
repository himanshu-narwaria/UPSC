"""Turn writer drafts and checker verdicts into the shipped Quick solve files (pipeline/QUICK-SOLVE-SPEC.md).

  python pipeline/quick_accept.py <year>        or a mock set: mock-2027, mock-2027-2 (quick_prep.py)

Reads   work/quick-solve/<year>/<group>/draft.json, blind-answers.json, verdicts.json
Writes  data/quick-solve/<year>-gs.json and <year>-csat.json (checked cards only, by question number; a mock
        paper's in data/mock-papers/quick-solve/<mock>.json),
        work/quick-solve/<year>/none.json (every question without a card, with the reason),
        work/quick-solve/<year>/report.json (counts, cards the checker changed, blind misses, explanation errors).
Optional   work/quick-solve/<year>/third-reader.json: wording edits by the session running the stage, applied last
           ("items"), and cards it withholds ("withhold": {id: why}).
Optional   work/quick-solve/<year>/added-lines.json: lines added to finished cards in a later checked round (written
           by one agent, checked by another, e.g. the December 2026 "If you are not sure" lines), applied after that.
A card ships only with an accept, fix or replace verdict and only if quick_check passes on the shipped version.
"""
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import quick_check as qc  # noqa: E402
from quick_prep import GROUPS, questions_of  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "pipeline" / "work" / "quick-solve"
CARD_KEYS = ("kind", "start", "steps", "needs", "watch", "unsure", "moves", "time", "judge", "basis")


def load(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def main():
    year = sys.argv[1]  # a year, or a mock set such as mock-2027 (quick_prep.py)
    bank, byid = qc.load_bank()
    moves = qc.load_moves()
    keys = sorted({qc.paper_key(q) for q in questions_of(bank, year)})
    shipped = {k: {} for k in keys}
    none = {k: {} for k in keys}
    report = {"run": year, "groups": {}, "changedByChecker": [], "blindMisses": [], "explanationErrors": [],
              "writerDoubts": [], "rejected": [], "changedByThirdReader": [], "withheldByThirdReader": [], "addedLater": []}
    # wording edits by the session running the stage, after reading every card a checker changed (spec, "Accepting")
    third_file = load(WORK / year / "third-reader.json", {}) or {}
    third = third_file.get("items", {})
    withheld = third_file.get("withhold", {})  # qid -> why no card ships (the route would lean on the key)
    for qid, err in (third_file.get("explanationErrors") or {}).items():
        report["explanationErrors"].append({"id": qid, "by": "third reader", "note": err})
    added = (load(WORK / year / "added-lines.json", {}) or {}).get("items", {})

    for q in questions_of(bank, year):
        if q["answerStatus"] == "dropped" or not q["answer"]:
            none[qc.paper_key(q)][str(q["number"])] = "dropped by UPSC: no quick solve"

    for group in GROUPS:
        folder = WORK / year / group
        draft = load(folder / "draft.json")
        if draft is None:
            print(f"{group}: no draft yet")
            continue
        verdicts = load(folder / "verdicts.json", {})
        blind = load(folder / "blind-answers.json", {})
        counts = Counter()
        for qid, reason in (draft.get("none") or {}).items():
            q = byid[qid]
            none[qc.paper_key(q)][str(q["number"])] = f"writer: {reason}"
            counts["writer none"] += 1
        for qid, doubt in (draft.get("doubts") or {}).items():
            report["writerDoubts"].append({"id": qid, "doubt": doubt})
        for qid, err in (draft.get("explanationErrors") or {}).items():
            report["explanationErrors"].append({"id": qid, "by": "writer", "note": err})
        for qid, card in (draft.get("items") or {}).items():
            q = byid[qid]
            key, num = qc.paper_key(q), str(q["number"])
            b = blind.get(qid)
            if b and b.get("answer") not in {q["answer"], *(q.get("alsoAccepted") or [])}:
                report["blindMisses"].append({"id": qid, "checker": b.get("answer"), "key": q["answer"],
                                              "route": b.get("route", "")})
                counts["blind miss"] += 1
            v = verdicts.get(qid)
            if not v:
                none[key][num] = "not checked"
                counts["unchecked"] += 1
                continue
            if v.get("explanationError"):
                report["explanationErrors"].append({"id": qid, "by": "checker", "note": v["explanationError"]})
            verdict = v.get("verdict")
            if verdict == "reject":
                none[key][num] = f"checker rejected: {v.get('why', '')}"
                report["rejected"].append({"id": qid, "why": v.get("why", "")})
                counts["rejected"] += 1
                continue
            if verdict in ("fix", "replace"):
                new = v.get("card")
                if not isinstance(new, dict):
                    none[key][num] = f"checker said {verdict} but gave no card"
                    counts["rejected"] += 1
                    continue
                report["changedByChecker"].append({"id": qid, "verdict": verdict, "why": v.get("why", ""),
                                                   "before": card, "after": new})
                card = new
                counts[verdict] += 1
            elif verdict == "accept":
                counts["accept"] += 1
            else:
                none[key][num] = f"unknown verdict {verdict!r}"
                counts["rejected"] += 1
                continue
            if qid in withheld:
                none[key][num] = f"third reader: {withheld[qid]}"
                report["withheldByThirdReader"].append({"id": qid, "why": withheld[qid], "card": card})
                counts["withheld"] += 1
                continue
            if qid in third:
                report["changedByThirdReader"].append({"id": qid, "before": card, "edit": third[qid]})
                card = {**card, **third[qid]}
            if qid in added:
                report["addedLater"].append({"id": qid, "edit": added[qid]})
                card = {**card, **added[qid]}
            card = {k: card[k] for k in CARD_KEYS if k in card}
            errs, _warns = qc.check_card(q, card, moves, qc.words(q.get("explanation", "")))
            if errs:
                none[key][num] = "failed quick_check: " + "; ".join(errs)
                counts["failed check"] += 1
                continue
            shipped[key][num] = {**card, "status": "checked"}
        report["groups"][group] = dict(counts)
        print(f"{group}: {dict(counts)}")

    for key, items in shipped.items():
        items = dict(sorted(items.items(), key=lambda kv: int(kv[0])))
        qc.card_path(key).parent.mkdir(exist_ok=True)
        qc.card_path(key).write_text(json.dumps({"key": key, "items": items}, ensure_ascii=False, indent=1) + "\n",
                                         encoding="utf-8")
        print(f"{key}: {len(items)} cards shipped, {len(none[key])} without")
    (WORK / year / "none.json").write_text(json.dumps(none, ensure_ascii=False, indent=1), encoding="utf-8")
    report["shipped"] = {p: len(v) for p, v in shipped.items()}
    report["moves"] = dict(Counter(m for items in shipped.values() for c in items.values() for m in c["moves"]))
    (WORK / year / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()

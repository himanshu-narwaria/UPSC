"""Turn students' error reports on option questions into a repair round.

In the app a student can press "Report an error" under any question; Me -> "Export flags" saves them as
prelims-pyq-flags-<date>.json. Until now nothing read that file for the AI-written option questions (ids starting
"op-"). This script feeds them to the repair step that already exists (OPTION-QUESTIONS-SPEC.md, "Revising an
accepted year" and "Flags from students"):

  1. python option_flags.py <flags.json> [<more files> ...] [--round flags-2027-01-15] [--dry-run]
       reads one or more exported flags files (a progress backup works too: its optionPractice flags are read)
       and writes, for each year with a flagged question,
         work/option-questions/revise/<year>/<round>/<group>-plan.json   the flagged questions in full, each with
                                                                         todo "flagged" and the students' notes
       A flag on a question that a later round has since rewritten is carried to the question that replaced it
       (the note says which version it was written on). Flags on ids that no longer exist go to
       revise/<year>/<round>/unknown.json. Flags on UPSC questions are counted and left alone.
  2. a reviser agent works through the plans (the spec says how) and writes revise/<year>/<round>/<group>.json
  3. python option_revise_accept.py <year> --round <round> --blind      then a checker agent, as for any revision
  4. python option_revise_accept.py <year> --round <round>              then  python build_options.py --strict
  5. python option_flags.py --outcome <round>
       writes work/option-questions/flags/<round>-outcome.json: for every flag, what was done and why
       (corrected, rewritten under a new id, left as it is with the reason, removed), to tell the student.

The default round name is flags-<today's date>.
"""
import json
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))  # so sibling scripts import under `python -I` too
from option_balance import shape  # noqa: E402
from option_items import GROUPS  # noqa: E402

DATA = ROOT.parent / "data" / "option-questions"
W = ROOT / "work" / "option-questions"


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def read_flags(path):
    """-> [{"id", "note", "flaggedAt"}] from an exported flags file or a progress backup."""
    d = load(path)
    out = []
    if isinstance(d, list):  # Me -> Export flags
        for f in d:
            if isinstance(f, dict) and isinstance(f.get("id"), str):
                out.append({"id": f["id"], "note": str(f.get("note") or "Flagged"), "flaggedAt": f.get("flaggedAt") or ""})
    elif isinstance(d, dict):  # Me -> Export progress: UPSC flags in q, option-question flags in optionPractice.q
        for states in (d.get("q") or {}, (d.get("optionPractice") or {}).get("q") or {}):
            for qid, s in states.items():
                flag = s.get("flag") if isinstance(s, dict) else None
                if isinstance(flag, dict) and flag.get("text"):
                    out.append({"id": qid, "note": str(flag["text"]), "flaggedAt": flag.get("t") or ""})
    else:
        sys.exit(f"{path}: not a flags file or a progress backup")
    return out


def replaced_by():
    """old id -> the id that replaced it, from every round's record."""
    m = {}
    for log in sorted((W / "rejected").glob("*-revise*.json")):
        d = load(log)
        if isinstance(d, dict):
            m.update(d.get("replaced") or {})
    return m


def current_id(qid, moved, known):
    seen = set()
    while qid not in known and qid in moved and qid not in seen:
        seen.add(qid)
        qid = moved[qid]
    return qid if qid in known else None


def year_of(qid):
    parts = qid.split("-")
    return parts[1] if len(parts) > 1 and parts[1].isdigit() else "unknown"


def plan(paths, rnd, dry):
    questions = {}
    for p in sorted(DATA.glob("*-gs.json")):
        for q in load(p)["questions"]:
            questions[q["id"]] = q
    moved = replaced_by()
    group_of = {s: g for g, subs in GROUPS.items() for s in subs}
    by_q, unknown, upsc = defaultdict(list), defaultdict(list), 0
    for path in paths:
        for f in read_flags(path):
            if not f["id"].startswith("op-"):
                upsc += 1
                continue
            now = current_id(f["id"], moved, questions)
            if not now:
                unknown[year_of(f["id"])].append({**f, "why": "no such question now (removed, or never existed)"})
                continue
            note = {"note": f["note"], "flaggedAt": f["flaggedAt"]}
            if now != f["id"]:
                note["onVersion"] = f["id"]  # written about the text before it was rewritten
            if note not in by_q[now]:
                by_q[now].append(note)

    plans = defaultdict(lambda: defaultdict(list))
    for qid, notes in sorted(by_q.items()):
        q = questions[qid]
        sh = shape(q)
        plans[str(q["year"])][group_of[q["subject"]]].append(
            {"todo": "flagged", "flags": notes, "shape": list(sh) if sh else None, **q})

    summary = {"round": rnd, "flaggedQuestions": len(by_q), "flags": sum(len(v) for v in by_q.values()),
               "carriedToNewId": sorted(q for q, notes in by_q.items() if any("onVersion" in n for n in notes)),
               "unknown": sum(len(v) for v in unknown.values()), "upscFlagsLeftAlone": upsc, "files": []}
    for year in sorted(set(plans) | set(unknown)):
        dest = W / "revise" / year / rnd
        for g, recs in sorted(plans.get(year, {}).items()):
            summary["files"].append(str((dest / f"{g}-plan.json").relative_to(ROOT)).replace("\\", "/"))
            if not dry:
                dest.mkdir(parents=True, exist_ok=True)
                (dest / f"{g}-plan.json").write_text(json.dumps(recs, ensure_ascii=False, indent=1), encoding="utf-8")
        if unknown.get(year):
            summary["files"].append(str((dest / "unknown.json").relative_to(ROOT)).replace("\\", "/"))
            if not dry:
                dest.mkdir(parents=True, exist_ok=True)
                (dest / "unknown.json").write_text(json.dumps(unknown[year], ensure_ascii=False, indent=1), encoding="utf-8")
    if dry:
        summary["plans"] = {y: {g: [{"id": r["id"], "flags": r["flags"]} for r in recs] for g, recs in gs.items()}
                            for y, gs in plans.items()}
        print(json.dumps(summary, ensure_ascii=False, indent=1))
        return
    print(f"{summary['flags']} flags on {summary['flaggedQuestions']} option questions "
          f"({len(summary['carriedToNewId'])} carried to the question that replaced the flagged one); "
          f"{summary['unknown']} on ids that no longer exist; {upsc} on UPSC questions, left alone")
    for f in summary["files"]:
        print("   ", f)
    if by_q:
        print(f"Next: a reviser agent on these plans (spec: 'Flags from students'), then for each year\n"
              f"  python option_revise_accept.py <year> --round {rnd} --blind   -> checker agent\n"
              f"  python option_revise_accept.py <year> --round {rnd}\n"
              f"  python build_options.py --strict\n"
              f"  python option_flags.py --outcome {rnd}")


def outcome(rnd):
    rows = []
    for ydir in sorted((W / "revise").iterdir()):
        folder = ydir / rnd
        if not folder.is_dir():
            continue
        year = ydir.name
        log_path = W / "rejected" / f"{year}-revise-{rnd}.json"
        log = load(log_path) if log_path.exists() else None
        unchanged, drift, revised = {}, {}, set()
        for f in folder.glob("*.json"):
            if f.stem.endswith("-plan") or f.stem == "unknown":
                continue
            d = load(f)
            unchanged.update({x["id"]: x.get("why", "") for x in d.get("unchanged", [])})
            drift.update({x["id"]: x.get("why", "") for x in d.get("drift", [])})
            revised |= {q["id"] for q in d.get("revised", [])}
        kept = {x["id"]: x["reason"] for x in (log or {}).get("keptOld", [])}
        removed = {x["id"]: x.get("why", "") for x in (log or {}).get("removedAsDrift", [])}
        for f in sorted(folder.glob("*-plan.json")):
            for rec in load(f):
                qid = rec["id"]
                if log and qid in log.get("replaced", {}):
                    result = f"rewritten: now {log['replaced'][qid]} (old answers to it no longer count)"
                elif log and qid in log.get("sameId", []):
                    result = "corrected (explanation or sources; the question itself is unchanged)"
                elif qid in removed or (log and qid in drift):
                    result = "removed: " + (removed.get(qid) or drift.get(qid, ""))
                elif qid in kept:
                    result = "not changed yet: the checker did not accept the correction (" + kept[qid][:200] + "); needs another look"
                elif qid in unchanged:
                    result = "left as it is: " + unchanged[qid]
                elif qid in revised:
                    result = "a correction is written but not yet checked and accepted"
                else:
                    result = "not handled yet"
                for flag in rec["flags"]:
                    rows.append({"id": qid, **flag, "result": result})
        unk = folder / "unknown.json"
        if unk.exists():
            rows += [{"id": x["id"], "note": x["note"], "flaggedAt": x["flaggedAt"], "result": x["why"]} for x in load(unk)]
    if not rows:
        sys.exit(f"no plans found for round {rnd}")
    dest = W / "flags"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / f"{rnd}-outcome.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    for r in rows:
        print(f"{r['id']}: \"{r['note'][:60]}\" -> {r['result'][:120]}")
    open_ = sum(1 for r in rows if r["result"].startswith(("not handled", "a correction is written", "not changed yet")))
    print(f"{len(rows)} flags; {open_} still open. Record -> {dest / (rnd + '-outcome.json')}")


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--outcome" in args:
        outcome(args[args.index("--outcome") + 1])
    else:
        rnd = f"flags-{date.today().isoformat()}"
        if "--round" in args:
            i = args.index("--round")
            rnd = args[i + 1]
            del args[i:i + 2]
        dry = "--dry-run" in args
        paths = [a for a in args if not a.startswith("--")]
        if not paths:
            sys.exit(__doc__)
        plan(paths, rnd, dry)

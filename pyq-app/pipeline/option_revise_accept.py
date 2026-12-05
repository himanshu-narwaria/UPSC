"""Blind files for, and acceptance of, a repair pass over an accepted year.

  python option_revise_accept.py <year> --blind    write check/<year>/<group>-rev-blind.json (stem and options only)
                                                   and <group>-rev-sources.json (the source UPSC questions, for pass 2)
  python option_revise_accept.py <year>            put accepted revisions into data/option-questions/<year>-gs.json
  ... --round <name>                               a later pass with its own folders (see below)

A revised question replaces the accepted one only when its checker's verdict is accept or fix and the checker's
blind answer equals the final key (same rule as new questions; check/<year>/overrides.json applies). Otherwise the
accepted question stays as it was. A replaced question gets a new id (the next free number for its item), because
its text changed and old answers to it must not count for the new text; the registry is updated to match.
When only the explanation, the sources or the "as of" date changed (stem, options and key are the same), the
question keeps its id, so the student's answers, notes and flags stay with it.
A question the reviser listed under "drift" (off its item, no fair rewrite) is removed, and so is any question
listed with a reason in check/<year>/remove.json (a reviewed finding that every version of it is wrong).

Rounds. The first repair of a year used the folders below directly. Every later pass (a review's fixes, a batch of
student flags) is a round with a name, e.g. --round r3 or --round flags-2027-01-15, and keeps its own files in a
sub-folder of that name, so the earlier passes stay as the record of what they did:

Reads   pipeline/work/option-questions/revise/<year>[/<round>]/<group>.json,
        check/<year>[/<round>]/<group>-rev-verdicts.json (and overrides.json, remove.json there)
Writes  data/option-questions/<year>-gs.json, registry.json,
        pipeline/work/option-questions/rejected/<year>-revise[-<round>].json
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))  # so sibling scripts import under `python -I` too
from option_accept import NEAR, full  # noqa: E402
from option_balance import shape  # noqa: E402

APP = ROOT.parent
OUT = APP / "data" / "option-questions"
W = ROOT / "work" / "option-questions"
FIELDS = ("subject", "topic", "format", "stem", "options", "answer", "explanation", "facts", "asOf")


def sub(folder, year, rnd):
    """revise/<year> or check/<year>, or that folder's sub-folder for a named round."""
    return W / folder / year / rnd if rnd else W / folder / year


def revised_files(year, rnd=None):
    return [f for f in sorted(sub("revise", year, rnd).glob("*.json"))
            if not f.stem.endswith("-plan") and f.stem not in ("unknown", "outcome")]


def blind(year, rnd=None):
    from option_leak import source_row

    dest = sub("check", year, rnd)
    dest.mkdir(parents=True, exist_ok=True)
    bank = {q["id"]: q for q in json.loads((APP / "public" / "data" / "bank.json").read_text(encoding="utf-8"))["questions"]}
    for f in revised_files(year, rnd):
        d = json.loads(f.read_text(encoding="utf-8"))
        rows = [{"id": q["id"], "format": q["format"], "stem": q["stem"], "options": q["options"]} for q in d["revised"]]
        (dest / f"{f.stem}-rev-blind.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
        # for pass 2 only (leak check, "never recreate"): each revised question's source UPSC question and its key
        srcs = {q["id"]: source_row(bank[q["sourceQid"]]) for q in d["revised"] if q.get("sourceQid") in bank}
        (dest / f"{f.stem}-rev-sources.json").write_text(json.dumps(srcs, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{f.stem:16} {len(rows)} revised questions")


def accept(year, rnd=None):
    from datetime import datetime, timezone
    from difflib import SequenceMatcher

    log = W / "rejected" / (f"{year}-revise-{rnd}.json" if rnd else f"{year}-revise.json")
    if rnd and log.exists() and "--again" not in sys.argv:
        sys.exit(f"Round {rnd} of {year} was already accepted ({log.name} exists). Running it again would only "
                 "overwrite that record: the replaced questions have new ids now. Use a new round name, or "
                 "--again if the round was not finished.")

    path = OUT / f"{year}-gs.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    by_id = {q["id"]: q for q in data["questions"]}
    before = Counter(tuple(shape(q) or ()) for q in data["questions"])
    bank = json.loads((APP / "public" / "data" / "bank.json").read_text(encoding="utf-8"))
    pyq_full = {q["id"]: full(q) for q in bank["questions"] if q["paper"] == "gs"}
    ovpath = sub("check", year, rnd) / "overrides.json"
    overrides = json.loads(ovpath.read_text(encoding="utf-8")) if ovpath.exists() else {}
    registry = json.loads((OUT / "registry.json").read_text(encoding="utf-8"))
    used = set(by_id)
    renamed, same_id, kept_old, removed = {}, [], [], []

    for f in revised_files(year, rnd):
        d = json.loads(f.read_text(encoding="utf-8"))
        vpath = sub("check", year, rnd) / f"{f.stem}-rev-verdicts.json"
        verdicts = {}
        if vpath.exists():
            v = json.loads(vpath.read_text(encoding="utf-8"))
            verdicts = {x["id"]: x for x in (v if isinstance(v, list) else v.get("verdicts", []))}
        for q in d["revised"]:
            old = by_id.get(q["id"])
            if not old:
                kept_old.append({"id": q["id"], "reason": "no such accepted question"})
                continue
            v = verdicts.get(q["id"])
            if v and q["id"] in overrides:
                v = {**v, **{k: val for k, val in overrides[q["id"]].items() if k != "reason"}}
            reason = None
            if not v:
                reason = "revision not checked"
            elif v.get("verdict") not in ("accept", "fix"):
                reason = "checker rejected the revision: " + (v.get("problems") or "")
            else:
                if v["verdict"] == "fix":
                    for k, val in (v.get("fixed") or {}).items():
                        if k in FIELDS:
                            q[k] = val
                if v.get("blindAnswer") != q["answer"]:
                    reason = f"checker answered {v.get('blindAnswer')}, key is {q['answer']}: " + (v.get("problems") or "")
            if not reason:
                fq = full(q)
                tq = set(fq.split())
                for i, t in pyq_full.items():
                    ts = set(t.split())
                    if len(tq & ts) / max(1, len(tq | ts)) >= 0.45 and SequenceMatcher(None, fq, t).ratio() >= NEAR:
                        reason = f"revision too close to UPSC {i}"
                        break
            if reason:
                kept_old.append({"id": q["id"], "reason": reason, "revision": q})
                continue
            status = "checked-web" if v.get("web") else "checked"
            if all(q.get(k) == old.get(k) for k in ("stem", "options", "answer")):
                # only the explanation, sources or date changed: the same question, so it keeps its id
                by_id[q["id"]] = {**old, **{k: q[k] for k in FIELDS if k in q}, "status": status}
                same_id.append(q["id"])
                continue
            # next free id for the same item
            m = re.fullmatch(r"(op-\d{4}-gs-\d{3}-\w+)-(\d+)", q["id"])
            n = int(m.group(2)) + 1
            while f"{m.group(1)}-{n}" in used:
                n += 1
            new_id = f"{m.group(1)}-{n}"
            used.add(new_id)
            renamed[q["id"]] = new_id
            new = {**old, **{k: q[k] for k in FIELDS if k in q}, "id": new_id, "status": status}
            by_id[q["id"]] = new
        for x in d.get("drift", []):
            if x["id"] in by_id and x["id"] not in renamed:
                removed.append(x)
                del by_id[x["id"]]

    # questions a reviewed checker finding showed to be wrong in every version (check/<year>/remove.json)
    rmpath = sub("check", year, rnd) / "remove.json"
    for qid, why in (json.loads(rmpath.read_text(encoding="utf-8")) if rmpath.exists() else {}).items():
        if qid in by_id and qid not in renamed:
            removed.append({"id": qid, "why": why})
            del by_id[qid]

    out = sorted(by_id.values(), key=lambda r: (r["sourceQid"], r["id"]))
    data["questions"] = out
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    gone = {x["id"] for x in removed}
    for e in registry["items"].values():
        e["questions"] = [renamed.get(i, i) for i in e["questions"] if i not in gone]
    (OUT / "registry.json").write_text(json.dumps(registry, ensure_ascii=False, indent=1), encoding="utf-8")
    rdir = W / "rejected"
    rdir.mkdir(parents=True, exist_ok=True)
    log.write_text(
        json.dumps({"acceptedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "replaced": renamed,
                    "sameId": same_id, "keptOld": kept_old, "removedAsDrift": removed},
                   ensure_ascii=False, indent=1), encoding="utf-8")

    after = Counter(tuple(shape(q) or ()) for q in out)
    print(f"{year}: {len(renamed)} questions replaced by their revision, {len(same_id)} corrected in place "
          f"(same id), {len(kept_old)} kept as they were, {len(removed)} removed; {len(out)} questions now")
    for x in kept_old:
        print("   kept old:", x["id"], "|", x["reason"][:110])
    code = {k: v for k, v in after.items() if k and k[0] == "code"}
    total = max(1, sum(code.values()))
    print("  code shapes (statements, correct): " + ", ".join(
        f"{k[1]},{k[2]}: {v} ({v * 100 // total}%)" for k, v in sorted(code.items())))
    print("    was: " + ", ".join(f"{k[1]},{k[2]}: {v}" for k, v in sorted(before.items()) if k and k[0] == "code"))
    how = Counter(k[2] for k, v in after.items() if k and k[0] == "how" for _ in range(v))
    print("  how-many, number correct:", dict(sorted(how.items())),
          "| was:", dict(sorted(Counter(k[2] for k, v in before.items() if k and k[0] == "how" for _ in range(v)).items())))
    print("  answers:", dict(sorted(Counter(r["answer"] for r in out).items())))


if __name__ == "__main__":
    year = sys.argv[1]
    rnd = sys.argv[sys.argv.index("--round") + 1] if "--round" in sys.argv else None
    blind(year, rnd) if "--blind" in sys.argv else accept(year, rnd)

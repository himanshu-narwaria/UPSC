"""Blind files for, and acceptance of, a repair pass over an accepted year.

  python option_revise_accept.py <year> --blind    write check/<year>/<group>-rev-blind.json (stem and options only)
  python option_revise_accept.py <year>            put accepted revisions into data/option-questions/<year>-gs.json

A revised question replaces the accepted one only when its checker's verdict is accept or fix and the checker's
blind answer equals the final key (same rule as new questions; check/<year>/overrides.json applies). Otherwise the
accepted question stays as it was. A replaced question gets a new id (the next free number for its item), because
its text changed and old answers to it must not count for the new text; the registry is updated to match.
A question the reviser listed under "drift" (off its item, no fair rewrite) is removed, and so is any question
listed with a reason in check/<year>/remove.json (a reviewed finding that every version of it is wrong).

Reads   pipeline/work/option-questions/revise/<year>/<group>.json, check/<year>/<group>-rev-verdicts.json
Writes  data/option-questions/<year>-gs.json, registry.json, pipeline/work/option-questions/rejected/<year>-revise.json
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

from option_accept import NEAR, full
from option_revise_plan import shape

ROOT = Path(__file__).resolve().parent
APP = ROOT.parent
OUT = APP / "data" / "option-questions"
W = ROOT / "work" / "option-questions"
FIELDS = ("subject", "topic", "format", "stem", "options", "answer", "explanation", "facts", "asOf")


def revised_files(year):
    return [f for f in sorted((W / "revise" / year).glob("*.json")) if not f.stem.endswith("-plan")]


def blind(year):
    dest = W / "check" / year
    dest.mkdir(parents=True, exist_ok=True)
    for f in revised_files(year):
        d = json.loads(f.read_text(encoding="utf-8"))
        rows = [{"id": q["id"], "format": q["format"], "stem": q["stem"], "options": q["options"]} for q in d["revised"]]
        (dest / f"{f.stem}-rev-blind.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{f.stem:16} {len(rows)} revised questions")


def accept(year):
    from difflib import SequenceMatcher

    path = OUT / f"{year}-gs.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    by_id = {q["id"]: q for q in data["questions"]}
    before = Counter(tuple(shape(q) or ()) for q in data["questions"])
    bank = json.loads((APP / "public" / "data" / "bank.json").read_text(encoding="utf-8"))
    pyq_full = {q["id"]: full(q) for q in bank["questions"] if q["paper"] == "gs"}
    ovpath = W / "check" / year / "overrides.json"
    overrides = json.loads(ovpath.read_text(encoding="utf-8")) if ovpath.exists() else {}
    registry = json.loads((OUT / "registry.json").read_text(encoding="utf-8"))
    used = set(by_id)
    renamed, kept_old, removed = {}, [], []

    for f in revised_files(year):
        d = json.loads(f.read_text(encoding="utf-8"))
        vpath = W / "check" / year / f"{f.stem}-rev-verdicts.json"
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
            # next free id for the same item
            m = re.fullmatch(r"(op-\d{4}-gs-\d{3}-\w+)-(\d+)", q["id"])
            n = int(m.group(2)) + 1
            while f"{m.group(1)}-{n}" in used:
                n += 1
            new_id = f"{m.group(1)}-{n}"
            used.add(new_id)
            renamed[q["id"]] = new_id
            new = {**old, **{k: q[k] for k in FIELDS if k in q}, "id": new_id,
                   "status": "checked-web" if v.get("web") else "checked"}
            by_id[q["id"]] = new
        for x in d.get("drift", []):
            if x["id"] in by_id and x["id"] not in renamed:
                removed.append(x)
                del by_id[x["id"]]

    # questions a reviewed checker finding showed to be wrong in every version (check/<year>/remove.json)
    rmpath = W / "check" / year / "remove.json"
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
    (rdir / f"{year}-revise.json").write_text(
        json.dumps({"keptOld": kept_old, "removedAsDrift": removed}, ensure_ascii=False, indent=1), encoding="utf-8")

    after = Counter(tuple(shape(q) or ()) for q in out)
    print(f"{year}: {len(renamed)} questions replaced by their revision, {len(kept_old)} kept as they were, "
          f"{len(removed)} removed as off their item; {len(out)} questions now")
    for x in kept_old:
        print("   kept old:", x["id"], "|", x["reason"][:110])
    code = {k: v for k, v in after.items() if k and k[0] == "code"}
    total = sum(code.values())
    print("  code shapes (statements, correct): " + ", ".join(
        f"{k[1]},{k[2]}: {v} ({v * 100 // total}%)" for k, v in sorted(code.items())))
    print("    was: " + ", ".join(f"{k[1]},{k[2]}: {v}" for k, v in sorted(before.items()) if k and k[0] == "code"))
    how = Counter(k[2] for k, v in after.items() if k and k[0] == "how" for _ in range(v))
    print("  how-many, number correct:", dict(sorted(how.items())),
          "| was:", dict(sorted(Counter(k[2] for k, v in before.items() if k and k[0] == "how" for _ in range(v)).items())))
    print("  answers:", dict(sorted(Counter(r["answer"] for r in out).items())))


if __name__ == "__main__":
    year = sys.argv[1]
    blind(year) if "--blind" in sys.argv else accept(year)

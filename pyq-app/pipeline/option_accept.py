"""Accept one year's checked option questions into data/option-questions/<year>-gs.json.

A draft question ships only when its checker's verdict is accept or fix AND the checker's blind answer equals the
final key. A fix may change the key only when the checker's blind answer is that new key. check/<year>/overrides.json
records any reviewed correction to a checker's record (e.g. a mistyped blind answer), with the reason. Everything else goes to
the rejected log with its reason. Near-copies of a UPSC question (or of another option question) are rejected too.

Also maintains data/option-questions/registry.json: each normalised item -> where UPSC printed it and which
option questions were made from it. Items of this year already covered by a newer year are recorded as further
appearances, and the newer questions get them in `alsoIn`.

Reads   pipeline/work/option-questions/drafts/<year>/*.json, check/<year>/*-verdicts.json, items/<year>/*.json
Writes  data/option-questions/<year>-gs.json, data/option-questions/registry.json,
        pipeline/work/option-questions/rejected/<year>.json
Usage:  python option_accept.py <year>
"""
import json
import re
import sys
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT.parent
DATA = APP / "data"
W = ROOT / "work" / "option-questions"
OUT = DATA / "option-questions"
NEAR = 0.82


def norm(s):
    s = re.sub(r"[*_`]", "", s or "").lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()


def full(q):
    return norm(q["stem"]) + " || " + " | ".join(norm(q["options"].get(k, "")) for k in "abcd")


PLAIN = [  # how a source note reads to a student: the page and the date stay, who in the pipeline opened it goes
    (r",? as read by the (?:writer|critic|checker)\b", ""),
    (r"\(the writer's source, opened", "(opened"),
    (r" \(the writer's source\)", ""),
    (r"; the writer's source was the ", "; also the "),
    (r"\bthe critic read the ", "also read in the "),
    (r"\bdid not answer the checker\b", "did not answer"),
    (r"\bThe checker confirmed the same points on\b", "The same points were confirmed on"),
    (r"\brefused the checker's connection\b", "could not be opened"),
    (r"\brests on the writer's reading\b", "rests on an earlier reading of the site"),
    (r"\bthe critic's reasoning\b", "reasoning"),
    (r"\bwriter's standard knowledge\b", "general knowledge"),
    (r" by the (?:writer|critic|checker)\b,?", ""),
    (r" with a browser User-Agent", ""),
]


def plain_facts(facts):
    """Sources are shown to students: drop who in the pipeline opened a page, keep the page and the date."""
    def tidy(b):
        for a, c in PLAIN:
            b = re.sub(a, c, b or "")
        return b
    return [{**f, "basis": tidy(f.get("basis"))} for f in facts]


def main():
    year = int(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    bank = json.loads((APP / "public" / "data" / "bank.json").read_text(encoding="utf-8"))
    pyq = {q["id"]: q for q in bank["questions"]}
    reg_path = OUT / "registry.json"
    registry = json.loads(reg_path.read_text(encoding="utf-8")) if reg_path.exists() else {"items": {}}

    # item texts by key (from the item lists, plus items the writers split themselves)
    item_text, item_role = {}, {}
    covered_here = []
    for f in (W / "items" / str(year)).glob("*.json"):
        for q in json.loads(f.read_text(encoding="utf-8")):
            for it in q["items"]:
                item_text[it["key"]] = it["text"]
                item_role[it["key"]] = it["role"]
                if it.get("covered"):
                    covered_here.append((it["key"], norm(it["text"])))

    accepted, rejected = [], []
    for f in sorted((W / "drafts" / str(year)).glob("*.json")):
        draft = json.loads(f.read_text(encoding="utf-8"))
        for s in draft.get("splitItems", []):
            item_text.setdefault(s["key"], s["text"])
            item_role.setdefault(s["key"], s.get("role", ""))
        ovpath = W / "check" / str(year) / "overrides.json"
        overrides = json.loads(ovpath.read_text(encoding="utf-8")) if ovpath.exists() else {}
        vpath = W / "check" / str(year) / f"{f.stem}-verdicts.json"
        verdicts = {}
        if vpath.exists():
            v = json.loads(vpath.read_text(encoding="utf-8"))
            for x in v if isinstance(v, list) else v.get("verdicts", []):
                verdicts[x["id"]] = x
        for q in draft["questions"]:
            v = verdicts.get(q["id"])
            if v and q["id"] in overrides:
                # a reviewed correction of the checker's record (reason kept in overrides.json)
                v = {**v, **{k: val for k, val in overrides[q["id"]].items() if k != "reason"}}
            reason = None
            if not v:
                reason = "not checked"
            elif v.get("verdict") not in ("accept", "fix"):
                reason = "checker rejected: " + (v.get("problems") or "")
            else:
                if v["verdict"] == "fix":
                    for k, val in (v.get("fixed") or {}).items():
                        if k in ("stem", "options", "answer", "explanation", "facts", "asOf", "format", "topic"):
                            q[k] = val
                if v.get("blindAnswer") != q["answer"]:
                    reason = f"checker answered {v.get('blindAnswer')}, key is {q['answer']}: " + (v.get("problems") or "")
            if reason:
                rejected.append({"id": q["id"], "reason": reason, "question": q})
                continue
            q["_web"] = bool(v.get("web"))
            accepted.append(q)

    # near-copies of UPSC questions or of each other
    pyq_full = {i: full(q) for i, q in pyq.items() if q["paper"] == "gs"}
    pyq_tok = {i: set(t.split()) for i, t in pyq_full.items()}
    kept, seen_full = [], []
    for q in accepted:
        fq = full(q)
        tq = set(fq.split())
        hit = None
        for i, t in pyq_tok.items():
            if len(tq & t) / max(1, len(tq | t)) < 0.45:
                continue
            r = SequenceMatcher(None, fq, pyq_full[i]).ratio()
            if r >= NEAR:
                hit = f"too close to UPSC {i} ({r:.2f})"
                break
        if not hit:
            for oid, of in seen_full:
                if SequenceMatcher(None, fq, of).ratio() >= NEAR:
                    hit = f"too close to {oid}"
                    break
        if hit:
            rejected.append({"id": q["id"], "reason": hit, "question": q})
            continue
        seen_full.append((q["id"], fq))
        kept.append(q)

    out = []
    for q in kept:
        primary = q["primary"]
        src, label = primary.split(":", 1)
        rec = {
            "id": q["id"], "year": year, "sourceQid": src, "item": label,
            "itemText": q.get("itemText") or item_text.get(primary, ""),
            "role": q.get("role") or item_role.get(primary, ""),
            "subject": q["subject"], "topic": q["topic"], "format": q["format"],
            "stem": q["stem"], "options": q["options"], "answer": q["answer"],
            "explanation": q["explanation"], "facts": plain_facts(q.get("facts", [])), "asOf": q.get("asOf"),
            "status": "checked-web" if q["_web"] else "checked",
        }
        out.append(rec)
        n = norm(rec["itemText"])
        if n:
            e = registry["items"].setdefault(n, {"text": rec["itemText"], "appearances": [], "questions": []})
            if primary not in e["appearances"]:
                e["appearances"].append(primary)
            if rec["id"] not in e["questions"]:
                e["questions"].append(rec["id"])
    out.sort(key=lambda r: (r["sourceQid"], r["id"]))

    # rerun of an accepted year: forget questions since withdrawn, keep the appearances older years added
    live = {r["id"] for r in out}
    for e in registry["items"].values():
        e["questions"] = [i for i in e["questions"] if not i.startswith(f"op-{year}-") or i in live]
    before = OUT / f"{year}-gs.json"
    if before.exists():
        also = {r["id"]: r["alsoIn"] for r in json.loads(before.read_text(encoding="utf-8"))["questions"] if r.get("alsoIn")}
        for r in out:
            if r["id"] in also:
                r["alsoIn"] = also[r["id"]]

    # older appearances of items already covered by newer years
    touched = defaultdict(list)
    for key, n in covered_here:
        e = registry["items"].get(n)
        if not e:
            continue
        if key not in e["appearances"]:
            e["appearances"].append(key)
        for qid in e["questions"]:
            touched[int(qid.split("-")[1])].append((qid, key.split(":")[0]))
    for y, pairs in touched.items():
        p = OUT / f"{y}-gs.json"
        if not p.exists() or y == year:
            continue
        d = json.loads(p.read_text(encoding="utf-8"))
        for r in d["questions"]:
            for qid, src in pairs:
                if r["id"] == qid and src != r["sourceQid"]:
                    r.setdefault("alsoIn", [])
                    if src not in r["alsoIn"]:
                        r["alsoIn"].append(src)
        p.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")

    (OUT / f"{year}-gs.json").write_text(
        json.dumps({"year": year, "questions": out}, ensure_ascii=False, indent=1), encoding="utf-8")
    reg_path.write_text(json.dumps(registry, ensure_ascii=False, indent=1), encoding="utf-8")
    rdir = W / "rejected"
    rdir.mkdir(parents=True, exist_ok=True)
    (rdir / f"{year}.json").write_text(json.dumps(rejected, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"{year}: {len(out)} accepted, {len(rejected)} rejected")
    print("  by subject:", dict(Counter(r["subject"] for r in out).most_common()))
    print("  by format: ", dict(Counter(r["format"] for r in out).most_common()))
    print("  answers:   ", dict(sorted(Counter(r["answer"] for r in out).items())))
    print("  web-checked:", sum(r["status"] == "checked-web" for r in out))
    reasons = Counter(re.sub(r":.*", "", x["reason"]).split(" (")[0] for x in rejected)
    print("  reject reasons:", dict(reasons.most_common()))


if __name__ == "__main__":
    main()

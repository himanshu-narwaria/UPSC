"""Check data/answers/<key>.json against its paper.

Usage: python check_answers.py [key ...]   (no keys = every answers file)
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"
STATUSES = {"official", "provisional", "cross-checked", "single-source", "unverified", "dropped"}


def check(key):
    errs = []
    paper = json.loads((DATA / "papers" / f"{key}.json").read_text(encoding="utf-8"))
    path = DATA / "answers" / f"{key}.json"
    if not path.exists():
        return [f"missing {path}"], Counter()
    a = json.loads(path.read_text(encoding="utf-8"))
    if a.get("key") != key:
        errs.append(f"key field is {a.get('key')!r}")
    if a.get("series") != paper["series"]:
        errs.append(f"series {a.get('series')!r} differs from the paper's {paper['series']!r}")
    srcs = a.get("sources") or []
    if not srcs:
        errs.append("no sources listed")
    for s in srcs:
        if not s.get("name") or s.get("kind") not in ("official", "coaching", "other"):
            errs.append(f"bad source entry {s}")
    answers = a.get("answers") or {}
    want = {str(q["number"]) for q in paper["questions"]}
    if set(answers) != want:
        errs.append(f"missing {sorted(want - set(answers), key=int)}; extra {sorted(set(answers) - want)}")
    counts = Counter()
    has_official = any(s.get("kind") == "official" for s in srcs)
    for n, v in answers.items():
        st = v.get("status")
        counts[st] += 1
        if st not in STATUSES:
            errs.append(f"Q{n}: bad status {st!r}")
        if st == "dropped":
            if v.get("answer") is not None:
                errs.append(f"Q{n}: dropped but has answer")
        elif v.get("answer") not in ("a", "b", "c", "d"):
            errs.append(f"Q{n}: bad answer {v.get('answer')!r}")
        if st in ("official", "provisional", "dropped") and not has_official:
            errs.append(f"Q{n}: status {st} but no official source listed")
        if st == "unverified" and not v.get("note"):
            errs.append(f"Q{n}: unverified needs a note")
    dist = Counter(v.get("answer") for v in answers.values() if v.get("answer"))
    return errs, counts, dist


def main():
    keys = sys.argv[1:] or sorted(f.stem for f in (DATA / "answers").glob("*.json"))
    bad = 0
    for key in keys:
        errs, counts, *rest = check(key)
        dist = rest[0] if rest else {}
        if errs:
            bad += 1
            print(f"{key}: FAILED")
            for e in errs:
                print("   ", e)
        else:
            print(f"{key}: OK  " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items()))
                  + "  | letters " + " ".join(f"{k}:{dist[k]}" for k in "abcd"))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

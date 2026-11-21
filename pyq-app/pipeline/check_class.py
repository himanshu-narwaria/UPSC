"""Check data/classification/<key>.json against the taxonomy and its paper.

Usage: python check_class.py [key ...]   (no keys = every classification file)
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"


def main():
    tax = json.loads((DATA / "taxonomy.json").read_text(encoding="utf-8"))
    subjects = {s["id"]: s for s in tax["subjects"]}
    formats = {f["id"] for f in tax["formats"]}
    keys = sys.argv[1:] or sorted(f.stem for f in (DATA / "classification").glob("*.json"))
    bad = 0
    for key in keys:
        errs = []
        paper = json.loads((DATA / "papers" / f"{key}.json").read_text(encoding="utf-8"))
        path = DATA / "classification" / f"{key}.json"
        if not path.exists():
            print(f"{key}: FAILED\n    missing {path}")
            bad += 1
            continue
        items = json.loads(path.read_text(encoding="utf-8")).get("items", {})
        want = {str(q["number"]) for q in paper["questions"]}
        if set(items) != want:
            errs.append(f"missing {sorted(want - set(items), key=int)}; extra {sorted(set(items) - want)}")
        counts = Counter()
        for n, c in items.items():
            s = subjects.get(c.get("subject"))
            if not s:
                errs.append(f"Q{n}: unknown subject {c.get('subject')!r}")
                continue
            if s["paper"] != paper["paper"]:
                errs.append(f"Q{n}: subject {s['id']} belongs to the other paper")
            if c.get("topic") not in {t["id"] for t in s["topics"]}:
                errs.append(f"Q{n}: topic {c.get('topic')!r} is not under {s['id']}")
            if c.get("format") not in formats:
                errs.append(f"Q{n}: unknown format {c.get('format')!r}")
            counts[s["short"]] += 1
        if errs:
            bad += 1
            print(f"{key}: FAILED")
            for e in errs:
                print("   ", e)
        else:
            print(f"{key}: OK  " + ", ".join(f"{k} {v}" for k, v in counts.most_common()))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

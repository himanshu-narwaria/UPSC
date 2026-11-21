"""Check data/explanations/<key>.json: one note per question, sensible length, flags counted.

Usage: python check_explain.py [key ...]   (no keys = every explanations file)
"""
import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"


def main():
    keys = sys.argv[1:] or sorted(f.stem for f in (DATA / "explanations").glob("*.json"))
    bad = 0
    for key in keys:
        paper = json.loads((DATA / "papers" / f"{key}.json").read_text(encoding="utf-8"))
        path = DATA / "explanations" / f"{key}.json"
        if not path.exists():
            print(f"{key}: missing")
            bad += 1
            continue
        items = json.loads(path.read_text(encoding="utf-8")).get("items", {})
        want = {str(q["number"]) for q in paper["questions"]}
        errs = []
        if set(items) != want:
            errs.append(f"missing {sorted(want - set(items), key=int)}; extra {sorted(set(items) - want)}")
        words = {n: len(re.findall(r"\w+", t or "")) for n, t in items.items()}
        short = [n for n, w in words.items() if w < 12]
        long_ = [n for n, w in words.items() if w > 320]
        disputed = [n for n, t in items.items() if "**Disputed:**" in (t or "")]
        # does the note's own conclusion name the keyed answer? (ignores the Disputed paragraph)
        ans_path = DATA / "answers" / f"{key}.json"
        answers = json.loads(ans_path.read_text(encoding="utf-8")).get("answers", {}) if ans_path.exists() else {}
        mismatch = []
        for n, t in items.items():
            a = answers.get(n, {})
            accepted = {x for x in [a.get("answer"), *(a.get("alt") or [])] if x}
            if not accepted:
                continue
            body = (t or "").split("**Disputed:**")[0]
            said = re.findall(r"answer is \(?([a-d])\)", body)
            if said and said[-1] not in accepted:
                mismatch.append(f"{n}:{said[-1]}≠{'/'.join(sorted(accepted))}")
        check = [n for n, t in items.items() if "(check this" in (t or "")]
        if errs:
            bad += 1
            print(f"{key}: FAILED " + "; ".join(errs))
            continue
        avg = sum(words.values()) / max(len(words), 1)
        print(f"{key}: OK  avg {avg:.0f} words | disputed {len(disputed)} {disputed} | check-this {len(check)} {check}"
              + (f" | very short {short}" if short else "") + (f" | very long {long_}" if long_ else "")
            + (f" | ANSWER MISMATCH {mismatch}" if mismatch else ""))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

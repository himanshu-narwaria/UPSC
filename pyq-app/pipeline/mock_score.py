"""After the real paper: how close was the mock?

    python mock_score.py 2027                    # the mock for 2027 against the real 2027 paper
    python mock_score.py 2027 --mock mock-2028   # another mock against the same paper
    python mock_score.py 2027 --all              # the three mocks together against the paper

Needs the real paper in public/data/bank.json (transcribed, answered, classified, and its questions added to
the repeated-concept groups in data/concepts.json, see the README's "Rebuilding the data").

It prints, out of the real paper's 100 questions:
  - subject, topic and format: how many the mock put in the right box (sum of the smaller count per box);
  - concept: how many sat on a repeated concept that a mock question was written on;
  - near in wording: real questions with a mock question close enough to read side by side. These are written
    to work/mock-papers/score-<year>.json for an agent or a person to judge: did the mock question, or its
    explanation and "Also learn" line, state the fact the real question asked? Put the verdicts in
    work/mock-papers/score-<year>-verdicts.json as [{"real": id, "mock": id, "verdict": "same-fact" |
    "same-concept" | "unrelated", "why": "..."}] and run the script again to see the count.

This number goes on the first page of the next year's papers. It is the only claim the papers may make.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK = ROOT / "public" / "data" / "bank.json"
DATA = ROOT / "data" / "mock-papers"
WORK = ROOT / "pipeline" / "work" / "mock-papers"

STOP = set("the a an of in on at to for and or is are was were be been by with as that this which following "
           "consider statements statement given above correct how many only one two three four all none both "
           "neither nor not from it its into than then their there these those what who whom whose when where "
           "pairs pair select answer using code below reference regard respect india indian".split())


def read(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def tokens(text):
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP and len(w) > 2}


def overlap(a: Counter, b: Counter) -> int:
    return sum(min(a[k], b[k]) for k in set(a) | set(b))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    year = int(args[0])
    bank = read(BANK)
    real = [q for q in bank["questions"] if q["paper"] == "gs" and q["year"] == year]
    if not real:
        sys.exit(f"the {year} GS paper is not in the bank yet")
    if "--all" in sys.argv:
        mocks = sorted(p.stem for p in DATA.glob("mock-*.json"))
    elif "--mock" in sys.argv:
        mocks = [sys.argv[sys.argv.index("--mock") + 1]]
    else:
        mocks = [f"mock-{year}"]
    mq = []
    for m in mocks:
        p = DATA / f"{m}.json"
        if not p.exists():
            sys.exit(f"no accepted paper {p.name}")
        mq += read(p)["questions"]
    scale = len(mq) / 100          # three mocks together are three papers' worth of boxes

    print(f"real paper: {year} GS, {len(real)} questions; mock(s): {', '.join(mocks)} ({len(mq)} questions)\n")
    for name, fn in (("subject", lambda q: q["subject"]),
                     ("topic", lambda q: q["subject"] + "/" + q["topic"]),
                     ("format", lambda q: q["format"])):
        r = Counter(map(fn, real))
        m = Counter(map(fn, mq))
        if scale == 1:
            print(f"{name:8s} {overlap(r, m):3d} of {len(real)} in the right box")
        else:
            covered = sum(n for k, n in r.items() if m[k])
            print(f"{name:8s} {covered:3d} of {len(real)} fall in a box the mocks used")

    # concept
    q2c = {}
    for theme in bank["concepts"]:
        for c in theme.get("concepts", []):
            for qid in c["questions"]:
                q2c.setdefault(qid, set()).add(c["id"])
    grouped = [q for q in real if q["id"] in q2c]
    mock_concepts = {q["concept"] for q in mq if q.get("concept")}
    if not grouped:
        print("concept    not known yet: add this paper's questions to data/concepts.json first")
    else:
        hit = [q for q in grouped if q2c[q["id"]] & mock_concepts]
        print(f"concept  {len(hit):3d} of {len(real)} sat on a concept a mock question was written on "
              f"({len(grouped)} of the paper's questions are on a repeated concept at all)")

    # near in wording: candidates for a person or an agent to judge
    mtok = [(q, tokens(q["stem"] + " " + " ".join(q["options"].values()) + " " + q.get("explanation", ""))) for q in mq]
    pairs = []
    for q in real:
        t = tokens(q["stem"] + " " + " ".join(q["options"].values()))
        if not t:
            continue
        best = sorted(((len(t & mt) / len(t), m) for m, mt in mtok), key=lambda x: -x[0])[:2]
        for score, m in best:
            if score >= 0.33:
                pairs.append({"real": q["id"], "mock": m["id"], "share": round(score, 2),
                              "realStem": q["stem"], "realOptions": q["options"], "realAnswer": q.get("answer"),
                              "mockStem": m["stem"], "mockOptions": m["options"], "mockAnswer": m["answer"],
                              "mockExplanation": m["explanation"]})
    out = WORK / f"score-{year}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(pairs, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"\nnear in wording: {len({p['real'] for p in pairs})} real questions have a mock question to compare "
          f"({len(pairs)} pairs) -> {out.relative_to(ROOT)}")
    vp = WORK / f"score-{year}-verdicts.json"
    if vp.exists():
        v = read(vp)
        best = {}
        rank = {"same-fact": 2, "same-concept": 1, "unrelated": 0}
        for r in v:
            if rank.get(r["verdict"], 0) > rank.get(best.get(r["real"], "unrelated"), 0):
                best[r["real"]] = r["verdict"]
        c = Counter(best.values())
        print(f"judged: {c['same-fact']} real questions asked a fact a mock question or its explanation stated; "
              f"{c['same-concept']} more were on the same concept with another fact")
    else:
        print(f"not judged yet: have each pair judged and save {vp.name} (format at the top of this script)")


if __name__ == "__main__":
    main()

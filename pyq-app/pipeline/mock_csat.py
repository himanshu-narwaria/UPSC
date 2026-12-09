"""CSAT (GS Paper II) mock papers for coming Prelims: plan, blind files, acceptance.

    python mock_csat.py plan             # work/mock-papers/csat/plan/<group>.json, one per writer
    python mock_csat.py blind [group ...]  # check/<group>-blind.json: passages, stems, options, no keys;
                                           # make it only after that group's writer has finished
    python mock_csat.py accept           # data/mock-papers/mock-2027-csat.json, with every check
    python mock_csat.py status           # what is written, checked and accepted so far

    Add --paper 27b, --paper 28 or --paper 29 to any command for the later papers (December 2026): the second
    mock for 2027 and the mocks for 2028 and 2029. Each keeps its plan, drafts and checks in its own folder
    (work/mock-papers/csat-27b/ and so on) and is defined in mock_csat_papers.py.

The rules the writers and checkers follow are in MOCK-CSAT-SPEC.md. The counts below are the 2022-2026 papers
as the spec measures them. The first paper, 80 questions: 26 on 13 passages, 31 numeracy, 20 reasoning,
2 decision making, 1 data interpretation.
"""
from __future__ import annotations

import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from mock_csat_papers import KIND, MORE  # noqa: E402  (the papers after the first)

BANK = ROOT / "public" / "data" / "bank.json"
DATA = ROOT / "data" / "mock-papers"
SEED = 20261207

PAPER = {
    "mock": "mock-2027-csat", "paper": "csat", "label": "Mock for Prelims 2027", "examYear": 2027, "idPart": "2027",
    "reading": "Parts as in 2022-2026: {comprehension} comprehension questions on {passages} short passages, "
               "{numeracy} basic numeracy, {reasoning} reasoning, and the decision-making questions that came in "
               "with 2026.",
    "parts": {"comprehension": 26, "numeracy": 31, "reasoning": 20, "decision-making": 2, "data-interpretation": 1},
}

# comprehension: passages with the question types asked on each; one spare passage per writer
COMP = {
    "compA": {
        "passages": [
            ("Farm water use and crop choice", ["central-idea", "assumption"]),
            ("Cities and informal work", ["inference", "assumption"]),
            ("Paying for climate adaptation", ["central-idea", "statement-check"]),
            ("Antibiotic resistance and everyday medicine", ["assumption", "inference"]),
            ("Schooling versus learning", ["central-idea", "statement-check"]),
            ("Data, convenience and privacy", ["inference", "assumption"]),
            ("Forests, wildlife and the people who live beside them", ["central-idea", "statement-check"]),
        ],
        "spare": ("Clean energy and the jobs it moves", ["central-idea", "assumption"]),
    },
    "compB": {
        "passages": [
            ("What States can and cannot pay for", ["central-idea", "assumption"]),
            ("Honesty and rules in public service", ["inference", "statement-check"]),
            ("An ageing society", ["central-idea", "assumption"]),
            ("Groundwater under growing cities", ["inference", "statement-check"]),
            ("Growth that leaves people behind", ["central-idea", "assumption", "inference"]),
            ("Why people trust or distrust science", ["statement-check"]),
        ],
        "spare": ("Migrants and the money they send home", ["inference", "central-idea"]),
    },
}
NUMERACY = (["number-system"] * 11 + ["counting-probability"] * 4 + ["algebra"] * 3 + ["time-speed-distance"] * 3
            + ["ratio-mixtures"] * 3 + ["percentage-profit"] * 2 + ["time-work", "averages-ages",
            "geometry-mensuration", "sequences", "interest"])
NUMERACY_SPARE = ["number-system", "counting-probability", "algebra", "percentage-profit"]
REASONING = ([("reasoning", "data-sufficiency")] * 6 + [("reasoning", "series-coding")] * 4
             + [("reasoning", t) for t in ("arrangements-ranking", "arrangements-ranking", "clocks-calendars",
                "clocks-calendars", "syllogism-statements", "puzzles", "directions", "blood-relations",
                "logical-deduction", "sets-venn")]
             + [("decision-making", "communication"), ("decision-making", "decision-making"),
                ("data-interpretation", "tables")])
REASONING_SPARE = [("reasoning", "data-sufficiency"), ("reasoning", "puzzles"), ("reasoning", "series-coding")]
# difficulty: about 25 easy, 40 medium, 15 hard in 80
DIFF = ["easy", "medium", "medium", "hard", "medium", "easy", "medium", "medium", "hard", "medium",
        "easy", "medium", "medium", "easy", "medium", "hard"]

DIRECTIONS = ("Directions for the following {n} ({w}) item{s}:\n\nRead the following passage and answer the item{s} "
              "that follow{v}. Your answers to these items should be based on the passage only.")
WORDS = {1: "one", 2: "two", 3: "three", 4: "four"}
GROUPS = ["compA", "compB", "numeracy", "reasoning"]

# the first paper, as it was built on 7 December 2026, and the later ones
PAPERS = {"27": {**PAPER, "work": "csat", "prefix": "cs27", "seed": SEED, "checkedOn": "7 December 2026",
                 "comp": COMP, "numeracy": NUMERACY, "numeracySpare": NUMERACY_SPARE,
                 "reasoning": REASONING, "reasoningSpare": REASONING_SPARE}, **MORE}
ARGS = list(sys.argv[1:])
KEY = "27"
if "--paper" in ARGS:
    _i = ARGS.index("--paper")
    KEY = ARGS[_i + 1] if _i + 1 < len(ARGS) else ""
    del ARGS[_i:_i + 2]
if KEY not in PAPERS:
    sys.exit(f"unknown paper {KEY!r}: one of {', '.join(PAPERS)}")
PAPER = PAPERS[KEY]
SEED = PAPER["seed"]
WORK = ROOT / "pipeline" / "work" / "mock-papers" / PAPER["work"]


def entry(e):
    """A numeracy or reasoning entry as (subject, topic, angle, format): the first paper gives a topic or a
    (subject, topic) pair, the later papers all four."""
    if isinstance(e, str):
        return ("numeracy", e, None, None)
    return tuple(e) + (None,) * (4 - len(e))


def single(slot, e, difficulty, spare):
    subject, topic, angle, fmt = entry(e)
    s = {"slot": slot, "subject": subject, "topic": topic, "difficulty": difficulty, "spare": spare}
    if fmt:
        s["format"] = fmt
    if angle:
        s["angle"] = angle
    return s


def read(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def write(p, data):
    p = Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def plan():
    rng = random.Random(SEED)
    d = iter(DIFF * 10)
    out = {}
    pre = PAPER["prefix"]
    head = {"spec": "pipeline/MOCK-CSAT-SPEC.md", "paper": PAPER["mock"]}
    if PAPER.get("passageWords"):
        head["passageWords"] = PAPER["passageWords"]
    for g, spec in PAPER["comp"].items():
        slots = []
        for i, (theme, kinds) in enumerate(spec["passages"] + [spec["spare"]], 1):
            spare = i > len(spec["passages"])
            pid = f"{pre}-{g}-p{i:02d}"
            for j, k in enumerate(kinds, 1):
                topic, fmt, ask = KIND[k]
                s = {"slot": f"{pid}-q{j}", "passage": pid, "theme": theme, "subject": "comprehension",
                     "topic": topic, "format": fmt, "difficulty": next(d), "spare": spare}
                if ask:
                    s["ask"] = ask
                slots.append(s)
        out[g] = {"group": g, **head, "questions": sum(len(k) for _, k in spec["passages"]), "slots": slots}
    nums = list(PAPER["numeracy"])
    rng.shuffle(nums)
    out["numeracy"] = {"group": "numeracy", "spec": head["spec"], "paper": head["paper"],
                       "questions": len(nums),
                       "slots": [single(f"{pre}-numeracy-{i:02d}", e, next(d), False) for i, e in enumerate(nums, 1)]
                       + [single(f"{pre}-numeracy-s{i}", e, "medium", True)
                          for i, e in enumerate(PAPER["numeracySpare"], 1)]}
    out["reasoning"] = {"group": "reasoning", "spec": head["spec"], "paper": head["paper"],
                        "questions": len(PAPER["reasoning"]),
                        "slots": [single(f"{pre}-reasoning-{i:02d}", e, next(d), False)
                                  for i, e in enumerate(PAPER["reasoning"], 1)]
                        + [single(f"{pre}-reasoning-s{i}", e, "medium", True)
                           for i, e in enumerate(PAPER["reasoningSpare"], 1)]}
    for g, p in out.items():
        write(WORK / "plan" / f"{g}.json", p)
        print(f"{g:10s} {p['questions']:3d} questions + {sum(1 for s in p['slots'] if s['spare'])} spares;",
              dict(Counter(s["difficulty"] for s in p["slots"] if not s["spare"])))
    total = sum(p["questions"] for p in out.values())
    assert total == 80, total


def load_drafts():
    out = {}
    for g in GROUPS:
        p = WORK / "drafts" / f"{g}.json"
        if p.exists():
            out[g] = read(p)
    return out


def blind():
    only = [a for a in ARGS[1:] if not a.startswith("--")]
    for g, d in load_drafts().items():
        if only and g not in only:
            continue
        passages = {p["id"]: p["text"] for p in d.get("passages", [])}
        rows = [{"slot": q["slot"], "subject": q["subject"], "format": q["format"],
                 "passage": passages.get(q.get("passage")) if q.get("passage") else None,
                 "stem": q["stem"], "options": q["options"]} for q in d["questions"]]
        if not g.startswith("comp"):
            random.Random(SEED + len(g)).shuffle(rows)
        write(WORK / "check" / f"{g}-blind.json", rows)
        print(f"{g:10s} {len(rows):3d} questions -> check/{g}-blind.json")


def load_verdicts():
    """A re-check (check/<group>-recheck-verdicts.json, a fresh checker on questions changed after their first
    check) replaces the first verdict for the slots it covers."""
    out = {}
    for g in GROUPS:
        for name in (f"{g}-verdicts.json", f"{g}-recheck-verdicts.json"):
            p = WORK / "check" / name
            if p.exists():
                for v in read(p):
                    out[v["slot"]] = v
    return out


def status():
    drafts, verdicts = load_drafts(), load_verdicts()
    print("group      planned written  accept fix reject  (blind answers)")
    for g in GROUPS:
        pp = WORK / "plan" / f"{g}.json"
        planned = len(read(pp)["slots"]) if pp.exists() else 0
        qs = drafts.get(g, {}).get("questions", [])
        vs = Counter(verdicts[q["slot"]]["verdict"] for q in qs if q["slot"] in verdicts)
        ba = WORK / "check" / f"{g}-blind-answers.json"
        nb = len(read(ba)) if ba.exists() else 0
        print(f"{g:10s} {planned:7d} {len(qs):7d}  {vs['accept']:6d} {vs['fix']:3d} {vs['reject']:6d}  ({nb})")


def text_of(problems):
    """A checker's problems as one line, whether it wrote a string or a list."""
    if isinstance(problems, list):
        return "; ".join(map(str, problems)) or "reject"
    return problems or "reject"


def check_question(q, tax, formats):
    errs = []
    opts = q.get("options") or {}
    if sorted(opts) != ["a", "b", "c", "d"] or any(not str(v).strip() for v in opts.values()):
        errs.append("needs four non-empty options a-d")
    if q.get("answer") not in ("a", "b", "c", "d"):
        errs.append("answer is not a-d")
    if len(set(str(v).strip() for v in opts.values())) < 4:
        errs.append("two options are the same")
    if (q.get("subject"), q.get("topic")) not in tax:
        errs.append(f"topic {q.get('subject')}/{q.get('topic')} is not in the taxonomy")
    if q.get("format") not in formats:
        errs.append(f"unknown format {q.get('format')}")
    if len(q.get("explanation") or "") < 150:
        errs.append("explanation is too short")
    if q.get("subject") != "comprehension" and not q.get("working"):
        errs.append("no working: how the key was checked")
    return errs


def order_paper(units, rng):
    """UPSC mixes the parts: passages in among runs of numeracy and reasoning, never all of a kind together."""
    passages = [u for u in units if u[0] == "passage"]
    singles = [u for u in units if u[0] == "single"]
    rng.shuffle(passages)
    rng.shuffle(singles)
    runs, i = [], 0
    while i < len(singles):
        n = rng.choice([2, 3, 3, 4, 5])
        runs.append(singles[i:i + n])
        i += n
    out = []
    # interleave: a run, a passage, a run, ...
    while runs or passages:
        if runs:
            out += runs.pop()
        if passages:
            out.append(passages.pop())
        if passages and rng.random() < 0.3:
            out.append(passages.pop())
    return out


def accept():
    sys.path.insert(0, str(ROOT / "pipeline"))
    from mock_papers import near_copies  # same near-copy test as the GS papers
    strict = "--draft" not in ARGS
    bank = read(BANK)
    tax = {(s["id"], t["id"]) for s in bank["taxonomy"]["subjects"] for t in s["topics"]}
    formats = {f["id"] for f in bank["taxonomy"]["formats"]}
    drafts, verdicts = load_drafts(), load_verdicts()
    over_p = WORK / "check" / "overrides.json"
    overrides = read(over_p) if over_p.exists() else {}
    problems, rejected = [], []
    chosen = []          # (group, q, passage text or None)
    for g in GROUPS:
        pp = WORK / "plan" / f"{g}.json"
        if not pp.exists():
            problems.append(f"{g}: no plan")
            continue
        p = read(pp)
        plan_slots = {s["slot"]: s for s in p["slots"]}
        d = drafts.get(g, {"questions": [], "passages": []})
        ptext = {x["id"]: x["text"] for x in d.get("passages", [])}
        passed = []
        for q in d["questions"]:
            slot = q.get("slot")
            v, ov = verdicts.get(slot), overrides.get(slot, {})
            if slot not in plan_slots:
                rejected.append({"slot": slot, "why": "slot not in the plan"})
                continue
            if ov.get("exclude"):
                rejected.append({"slot": slot, "why": "excluded: " + ov["exclude"]})
                continue
            if not v:
                rejected.append({"slot": slot, "why": "not checked yet"})
                continue
            if v.get("verdict") not in ("accept", "fix"):
                rejected.append({"slot": slot, "why": "checker: " + text_of(v.get("problems")) , "question": q})
                continue
            q = dict(q)
            text = ptext.get(q.get("passage"))
            if v["verdict"] == "fix":
                for k, val in (v.get("fixed") or {}).items():
                    if k in ("stem", "options", "answer", "explanation", "working", "topic", "format"):
                        q[k] = val
                    if k == "passageText" and q.get("passage"):
                        ptext[q["passage"]] = text = val
            if v.get("difficulty") in ("easy", "medium", "hard"):
                q["difficulty"] = v["difficulty"]
            if v.get("blindAnswer") != q.get("answer") and not ov.get("allow"):
                rejected.append({"slot": slot, "question": q,
                                 "why": f"checker answered {v.get('blindAnswer')} blind, key is {q.get('answer')}"})
                continue
            errs = check_question(q, tax, formats)
            if q.get("subject") == "comprehension" and not text:
                errs.append("passage missing")
            if errs:
                rejected.append({"slot": slot, "why": "; ".join(errs), "question": q})
                continue
            q["spare"] = bool(plan_slots[slot].get("spare"))
            q["status"] = "checked"
            passed.append((q, text))
        # passage fixes apply to every question on that passage
        passed = [(q, ptext.get(q.get("passage")) if q.get("passage") else None) for q, _ in passed]
        passed.sort(key=lambda qt: (qt[0]["spare"], qt[0]["slot"]))
        take = passed[: p["questions"]]
        if len(take) < p["questions"]:
            problems.append(f"{g}: {len(take)} of {p['questions']} questions passed")
        chosen += [(g, q, t) for q, t in take]

    # near-copies of UPSC CSAT questions and passages, and of the other CSAT mocks (a student may sit them all)
    cs = [q for q in bank["questions"] if q["paper"] == "csat"]
    other_p = []
    for f in sorted(DATA.glob("mock-*-csat*.json")):
        if f.stem != PAPER["mock"]:
            om = read(f)
            cs += [{"id": q["id"], "stem": q["stem"], "options": q["options"]} for q in om["questions"]]
            other_p += [(p["id"], p) for p in om.get("passages", [])]
    copies = near_copies([q for _, q, _ in chosen], cs)
    copy_slots = {c[0] for c in copies if not overrides.get(c[0], {}).get("allow")}
    for c in copies:
        print("near-copy to look at:", c)
    tok = lambda s: set(re.findall(r"[a-z]{4,}", (s or "").lower()))
    bank_p = [(pid, tok(p.get("text"))) for pid, p in list(bank["passages"].items()) + other_p]
    for t in {t for _, _, t in chosen if t}:
        mine = tok(t)
        for pid, other in bank_p:
            if other and len(mine & other) / len(mine | other) > 0.45:
                problems.append(f"a passage is close to passage {pid}")
    chosen = [c for c in chosen if c[1]["slot"] not in copy_slots]

    parts = Counter(q["subject"] for _, q, _ in chosen)
    for s, n in PAPER["parts"].items():
        if parts[s] != n:
            print(f"  note: {s} has {parts[s]} questions, planned {n}")
    for s in set(parts) - set(PAPER["parts"]):
        print(f"  note: {s} has {parts[s]} questions, planned 0")
    if len(chosen) != 80:
        problems.append(f"{len(chosen)} questions, not 80")

    # units: a passage with its questions, or a single question
    rng = random.Random(SEED)
    by_passage = defaultdict(list)
    units = []
    for g, q, t in chosen:
        if q.get("passage"):
            if q["passage"] not in by_passage:
                units.append(("passage", q["passage"], t))
            by_passage[q["passage"]].append(q)
        else:
            units.append(("single", q))
    ordered = order_paper(units, rng)
    out_q, out_p, n = [], [], 0
    for u in ordered:
        if u[0] == "single":
            n += 1
            out_q.append((n, u[1], None))
        else:
            qs = sorted(by_passage[u[1]], key=lambda q: q["slot"])
            pid = f"mk-{PAPER['idPart']}-csat-p{len(out_p) + 1:02d}"
            k = len(qs)
            out_p.append({"id": pid, "directions": DIRECTIONS.format(n=k, w=WORDS[k], s="s" if k > 1 else "",
                                                                     v="" if k > 1 else "s"),
                          "text": u[2], "slot": u[1]})
            for q in qs:
                n += 1
                out_q.append((n, q, pid))
    # the key must not stand out by length: in UPSC's 2022-2026 direct questions it is the longest option
    # about one time in eight, and 30% or more longer than every other option one time in twenty
    wc = lambda s: len(str(s).split())
    direct = [q for _, q, _ in out_q if q["format"] == "direct"]
    longest = clearly = 0
    for q in direct:
        others = max(wc(v) for k, v in q["options"].items() if k != q["answer"])
        if wc(q["options"][q["answer"]]) > others:
            longest += 1
            clearly += wc(q["options"][q["answer"]]) >= 1.3 * others
    if direct and (longest / len(direct) > 0.30 or clearly / len(direct) > 0.12):
        problems.append(f"the key is the longest option in {longest} of {len(direct)} direct questions "
                        f"({clearly} clearly longer than every other)")
    letters = Counter(q["answer"] for _, q, _ in out_q)
    for k, c in letters.items():
        if out_q and c / len(out_q) > 0.30:
            problems.append(f"answer ({k}) is the key in {c} of {len(out_q)}")
    recs = []
    for num, q, pid in out_q:
        rec = {"id": f"mk-{PAPER['idPart']}-csat-{num:03d}", "number": num, "passageId": pid}
        for k in ("slot", "subject", "topic", "format", "difficulty", "stem", "options", "answer", "explanation",
                  "working", "status"):
            rec[k] = q.get(k)
        recs.append(rec)
    report = {"questions": len(recs), "passages": len(out_p), "parts": dict(parts),
              "topics": dict(Counter(f"{q['subject']}/{q['topic']}" for q in recs)),
              "answers": dict(sorted(letters.items())), "difficulty": dict(Counter(q["difficulty"] for q in recs)),
              "formats": dict(Counter(q["format"] for q in recs)),
              "keyLongest": f"{longest} of {len(direct)} direct ({clearly} clearly)",
              "sparesUsed": sum(1 for _, q, _ in out_q if q.get("spare"))}
    write(WORK / "rejected.json", rejected)
    write(WORK / "accept-report.json", {"paper": report, "problems": problems})
    print(json.dumps(report, indent=1))
    print(f"\nrejected or not ready: {len(rejected)}")
    for r in rejected:
        print("  ", r["slot"], "-", r["why"][:160])
    if problems:
        print("\nPROBLEMS:")
        for p in problems:
            print("  ", p)
        if strict:
            sys.exit(1)
    # the cover line says what the accepted paper holds, not what was planned
    # (a part's count wins where a topic has the same id, as "decision-making" does)
    held = defaultdict(int, {**Counter(q["topic"] for q in recs), **parts, "passages": len(out_p)})
    write(DATA / f"{PAPER['mock']}.json", {
        "mock": PAPER["mock"], "paper": "csat", "label": PAPER["label"], "examYear": PAPER["examYear"],
        "reading": PAPER["reading"].format_map(held), "factsCheckedOn": PAPER["checkedOn"],
        "builtFrom": "UPSC CSAT papers 2022-2026 (" + str(sum(1 for q in bank["questions"] if q["paper"] == "csat"
                                                              and q["year"] >= 2022)) + " questions)",
        "passages": [{k: v for k, v in p.items() if k != "slot"} for p in out_p],
        "questions": recs,
    })
    print(f"\nwritten: data/mock-papers/{PAPER['mock']}.json")


if __name__ == "__main__":
    cmd = ARGS[0] if ARGS else ""
    if cmd == "plan":
        if (WORK / "drafts").exists() and any((WORK / "drafts").glob("*.json")) and "--force" not in ARGS:
            sys.exit("drafts exist: a new plan would orphan them. Use --force only for a fresh round.")
        plan()
    elif cmd == "blind":
        blind()
    elif cmd == "status":
        status()
    elif cmd == "accept":
        accept()
    else:
        print(__doc__)

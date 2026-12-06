"""Mock papers for coming Prelims (GS Paper 1): plan, blind files, acceptance.

    python mock_papers.py plan      # work/mock-papers/plan/<group>.json, one per writer
    python mock_papers.py blind [group ...]   # work/mock-papers/check/<group>-blind.json, for the checkers'
                                              # first pass; make it only after that group's writer has finished
    python mock_papers.py accept    # data/mock-papers/<mock>.json from drafts + verdicts, with every check
    python mock_papers.py status    # what is written, checked and accepted so far

    Add --round r2 to any command for the second round (a second paper for 2027, December 2026). A round
    keeps its plan, drafts and checks in its own folder (work/mock-papers/r2/), so the first round's record
    stays as it was.

The rules the writers and checkers follow are in MOCK-PAPERS-SPEC.md. The numbers the plan rests on come
from mock_pattern.py (run it first; it writes data/mock-papers/pattern.json).

A mock is 100 questions. About three in four sit on a concept UPSC has asked before and ask a fact it has
not asked yet; the rest are new ground, as in every real paper. The three mocks never share a concept.
The second round's paper shares no concept with the first 2027 paper. It may take a concept that a 2028 or
2029 paper carries, and then its plan shows the writer that paper's question, so the fact asked is a new one.
"""
from __future__ import annotations

import json
import math
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK = ROOT / "public" / "data" / "bank.json"
PATTERN = ROOT / "data" / "mock-papers" / "pattern.json"
DATA = ROOT / "data" / "mock-papers"
WORK = ROOT / "pipeline" / "work" / "mock-papers"

SUBJECT_ORDER = ["history-ancient", "history-medieval", "history-modern", "art-culture", "polity",
                 "geography", "economy", "environment", "science-tech", "current-ir"]

# Three papers, three readings of the same record.
#  - subjects: the 2027 paper takes the backtested forecast as it stands; the other two lean each way
#    inside the range UPSC has actually used, because the subject split has moved by 13 questions in a
#    year on average and nobody can say which way.
#  - formats: the least predictable thing in the paper (2023 broke with everything before it, 2026 went
#    back). So one paper is written in each regime and one in between.
MOCKS = {
    "mock-2027": {
        "label": "Mock for Prelims 2027", "year": 2027,
        "reading": "Subjects as forecast; formats as in 2026 (answer codes dominate, lists to match).",
        "subjects": [6, 2, 6, 4, 13, 13, 18, 14, 12, 12],
        "formats": {"direct": 23, "statements-code": 58, "statements-how-many": 6, "pairs-code": 7,
                    "pairs-how-many": 2, "statement-reason": 4},
    },
    "mock-2028": {
        "label": "Mock for Prelims 2028", "year": 2028,
        "reading": "Polity and modern history heavier (as in 2017, 2018, 2024); formats midway.",
        "subjects": [4, 3, 8, 3, 16, 11, 19, 15, 11, 10],
        "formats": {"direct": 26, "statements-code": 46, "statements-how-many": 12, "pairs-code": 3,
                    "pairs-how-many": 5, "statement-reason": 8},
    },
    "mock-2029": {
        "label": "Mock for Prelims 2029", "year": 2029,
        "reading": "Environment and geography heavier (as in 2021, 2024); formats as in 2023-2025 "
                   "(how many are correct, Statement I / II).",
        "subjects": [5, 2, 5, 5, 12, 15, 16, 17, 13, 10],
        "formats": {"direct": 20, "statements-code": 36, "statements-how-many": 20, "pairs-code": 2,
                    "pairs-how-many": 9, "statement-reason": 13},
    },
}

# The second round: one more paper for the next exam, so a student can sit two before it. Another reading
# inside UPSC's range: subjects close to the forecast with ancient history and environment a little up;
# formats between 2025 and 2026 (answer codes still most, some how-many and Statement I / II).
MOCKS_R2 = {
    "mock-2027-2": {
        "label": "Second mock for Prelims 2027", "year": 2027, "idPart": "2027b",
        "reading": "Subjects close to the forecast, ancient history and environment a little heavier; formats "
                   "between 2025 and 2026 (answer codes most, some how-many and Statement I / II).",
        "subjects": [7, 2, 6, 4, 13, 12, 17, 16, 12, 11],
        "formats": {"direct": 22, "statements-code": 50, "statements-how-many": 10, "pairs-code": 6,
                    "pairs-how-many": 4, "statement-reason": 8},
    },
}
ROUNDS = {
    "r1": {"work": WORK, "mocks": MOCKS, "tags": {"mock-2027": "27", "mock-2028": "28", "mock-2029": "29"}},
    "r2": {"work": WORK / "r2", "mocks": MOCKS_R2, "tags": {"mock-2027-2": "27b"},
           # concepts of these papers are not used again; the hooks of every earlier round are taken
           "excludeConceptsOf": ["mock-2027"], "after": ["r1"]},
}
ROUND = "r1"
for _i, _a in enumerate(sys.argv):
    if _a == "--round" and _i + 1 < len(sys.argv):
        ROUND = sys.argv[_i + 1]
if ROUND not in ROUNDS:
    sys.exit(f"unknown round {ROUND}: one of {', '.join(ROUNDS)}")
R = ROUNDS[ROUND]
RWORK = R["work"]
HOOKS = WORK / "hooks"

GROUPS = {
    "history-culture": ["history-ancient", "history-medieval", "history-modern", "art-culture"],
    "polity": ["polity"],
    "economy": ["economy"],
    "environment": ["environment"],
    "geography": ["geography"],
    "science-tech": ["science-tech"],
    "current-ir": ["current-ir"],
}
GROUP_OF = {s: g for g, ss in GROUPS.items() for s in ss}
SPARES = 2          # extra questions per writer per mock, so a rejected question has a replacement
NEW_YEARS = 5       # the share of new ground per subject is measured over the last five papers
SEED = 20261206


def read(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def write(p, data):
    p = Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def load_bank():
    bank = read(BANK)
    gs = {q["id"]: q for q in bank["questions"] if q["paper"] == "gs"}
    return bank, gs


# ---------- plan ----------

def new_share(bank, gs):
    """Per subject: share of the last five papers' questions that sat on no concept asked earlier."""
    cq = defaultdict(list)
    for theme in bank["concepts"]:
        for c in theme.get("concepts", []):
            for qid in c["questions"]:
                if qid in gs:
                    cq[qid].append(c)
    last = max(q["year"] for q in gs.values())
    tot, new = Counter(), Counter()
    for q in gs.values():
        if q["year"] <= last - NEW_YEARS:
            continue
        tot[q["subject"]] += 1
        earlier = any(gs[x]["year"] < q["year"] for c in cq[q["id"]] for x in c["questions"] if x in gs)
        if not earlier:
            new[q["subject"]] += 1
    return {s: new[s] / tot[s] if tot[s] else 0.25 for s in SUBJECT_ORDER}


def subject_format_weights(gs):
    """How often each subject has carried each format since the formats changed (2022 on)."""
    w = defaultdict(Counter)
    for q in gs.values():
        if q["year"] >= 2022:
            w[q["format"]][q["subject"]] += 1
    return w


def deal_formats(mock, alloc, weights, rng):
    """Give each of the mock's 100 slots a format: exact totals per format, subjects weighted by habit."""
    left = dict(alloc)                       # subject -> slots without a format yet
    out = defaultdict(Counter)               # subject -> format -> n
    formats = sorted(mock["formats"].items(), key=lambda kv: kv[1])  # rarest first, they have least room
    for i, (fmt, n) in enumerate(formats):
        last = i == len(formats) - 1
        for _ in range(n):
            subs = [s for s in SUBJECT_ORDER if left.get(s, 0) > 0]
            if last:
                ws = [left[s] for s in subs]
            else:
                # habit, but never let one subject take a format whole
                ws = [(weights[fmt][s] + 1) * left[s] / (1 + 2 * out[s][fmt]) for s in subs]
            s = rng.choices(subs, weights=ws)[0]
            out[s][fmt] += 1
            left[s] -= 1
    return out


def majority_topic(c, gs, subject, valid):
    """The topic most of a concept's questions carry, among topics that belong to the slot's subject.

    A theme can hold questions labelled under another subject (Sangam poems sit under ancient history in
    the bank and under a medieval theme in the concepts), so the commonest topic alone can give a pair
    that is not in the taxonomy. None means: the writer sets the topic by content.
    """
    own = Counter(gs[x]["topic"] for x in c["questions"] if x in gs and gs[x]["subject"] == subject)
    if own:
        return own.most_common(1)[0][0]
    fits = Counter(gs[x]["topic"] for x in c["questions"] if x in gs and (subject, gs[x]["topic"]) in valid)
    return fits.most_common(1)[0][0] if fits else None


def plan():
    bank, gs = load_bank()
    pattern = read(PATTERN)
    rng = random.Random(SEED)
    share_new = new_share(bank, gs)
    weights = subject_format_weights(gs)
    topic_fc = pattern["forecast"]["topics"]          # "subject/topic" -> expected questions
    valid = {(sub["id"], t["id"]) for sub in bank["taxonomy"]["subjects"] for t in sub["topics"]}

    # concepts by subject, likeliest first
    details = {}
    for theme in bank["concepts"]:
        for c in theme.get("concepts", []):
            details[c["id"]] = (theme, c)
    by_subject = defaultdict(list)
    for r in pattern["dueConcepts"]:
        if r["name"] and r["id"] in details:
            by_subject[r["subject"]].append(r)

    plans = {g: {"group": g, "subjects": ss, "spec": "pipeline/MOCK-PAPERS-SPEC.md", "round": ROUND, "mocks": {}}
             for g, ss in GROUPS.items()}
    used = set()
    # a later round: leave out the concepts of the papers it must not repeat, show the writer what the
    # other accepted papers already ask about a concept, and list the hooks earlier rounds have taken
    in_other = defaultdict(list)
    hooks_taken = set()
    for earlier in R.get("after", []):
        ew = ROUNDS[earlier]["work"]
        for g in GROUPS:
            pf = ew / "plan" / f"{g}.json"
            if pf.exists():
                for mid, pm in read(pf)["mocks"].items():
                    if mid in R.get("excludeConceptsOf", []):
                        used.update(s["concept"]["id"] for s in pm["slots"] if s.get("concept"))
            df = ew / "drafts" / f"{g}.json"
            if df.exists():
                hooks_taken.update(q["hook"] for q in read(df).get("questions", []) if q.get("hook"))
        for mid in ROUNDS[earlier]["mocks"]:
            pf = DATA / f"{mid}.json"
            if pf.exists():
                for q in read(pf)["questions"]:
                    if q.get("concept"):
                        in_other[q["concept"]].append({"paper": mid, "stem": q["stem"], "options": q["options"],
                                                       "answer": q["answer"], "newFact": q.get("newFact")})
    excluded = len(used)
    summary = []
    for mid, mock in R["mocks"].items():
        alloc = dict(zip(SUBJECT_ORDER, mock["subjects"]))
        assert sum(alloc.values()) == 100 and sum(mock["formats"].values()) == 100, mid
        fmts = deal_formats(mock, alloc, weights, rng)
        for g in GROUPS:
            plans[g]["mocks"][mid] = {"label": mock["label"], "examYear": mock["year"], "questions": 0,
                                      "spares": SPARES, "formats": Counter(), "slots": []}
        for s in SUBJECT_ORDER:
            g = GROUP_OF[s]
            pm = plans[g]["mocks"][mid]
            n = alloc[s]
            n_new = min(n, max(0, round(n * share_new[s])))
            n_concept = n - n_new
            pm["questions"] += n
            pm["formats"].update(fmts[s])

            # concepts: likeliest first, no topic taking more than its forecast share allows
            pool = [r for r in by_subject[s] if r["id"] not in used]
            sub_total = sum(v for k, v in topic_fc.items() if k.startswith(s + "/")) or 1
            picked, per_topic = [], Counter()

            def take(limit, capped):
                for r in pool:
                    if len(picked) >= limit:
                        return
                    if r["id"] in used:
                        continue
                    topic = majority_topic(details[r["id"]][1], gs, s, valid)
                    cap = max(1, math.ceil(n_concept * topic_fc.get(f"{s}/{topic}", 0) / sub_total * 1.6))
                    if capped and per_topic[topic] >= cap:
                        continue
                    picked.append((r, topic))
                    per_topic[topic] += 1
                    used.add(r["id"])

            take(n_concept, True)
            take(n_concept, False)
            short = n_concept - len(picked)
            n_new += short                     # a subject with too few repeated concepts gets new ground
            for r, topic in picked:
                theme, c = details[r["id"]]
                pm["slots"].append({
                    "kind": "concept", "subject": s, "topic": topic,
                    "concept": {
                        "id": c["id"], "name": c["name"], "theme": theme["name"], "strength": c.get("strength"),
                        "askedIn": r["years"], "core": c["core"], "twist": c["twist"],
                        "pyqs": [{"id": x, "year": gs[x]["year"], "format": gs[x]["format"], "stem": gs[x]["stem"],
                                  "options": gs[x]["options"], "answer": gs[x]["answer"]}
                                 for x in c["questions"] if x in gs],
                    },
                })
            # new ground: topics by forecast, so the paper's new questions fall where UPSC's do
            topics = sorted(((v, k.split("/")[1]) for k, v in topic_fc.items() if k.startswith(s + "/")), reverse=True)
            for i in range(n_new):
                pm["slots"].append({"kind": "new", "subject": s,
                                    "topicHint": topics[i % len(topics)][1] if topics else None})
            summary.append((mid, s, n, n - n_new, n_new))

        # spares: the next concepts in line for the group
        for g, ss in GROUPS.items():
            pm = plans[g]["mocks"][mid]
            pool = sorted((r for s in ss for r in by_subject[s] if r["id"] not in used),
                          key=lambda r: -r["chance"])
            for r in pool[:SPARES]:
                used.add(r["id"])
                theme, c = details[r["id"]]
                pm["slots"].append({
                    "kind": "concept", "spare": True, "subject": r["subject"],
                    "topic": majority_topic(c, gs, r["subject"], valid),
                    "concept": {
                        "id": c["id"], "name": c["name"], "theme": theme["name"], "strength": c.get("strength"),
                        "askedIn": r["years"], "core": c["core"], "twist": c["twist"],
                        "pyqs": [{"id": x, "year": gs[x]["year"], "format": gs[x]["format"], "stem": gs[x]["stem"],
                                  "options": gs[x]["options"], "answer": gs[x]["answer"]}
                                 for x in c["questions"] if x in gs],
                    },
                })
            if len(pool) < SPARES:
                for _ in range(SPARES - len(pool)):
                    pm["slots"].append({"kind": "new", "spare": True, "subject": ss[0], "topicHint": None})

    tag = R["tags"]
    for g, p in plans.items():
        if hooks_taken:
            p["hooksTaken"] = sorted(hooks_taken)
        for mid, pm in p["mocks"].items():
            pm["formats"] = {k: v for k, v in pm["formats"].items() if v}
            for i, slot in enumerate(pm["slots"], 1):
                slot["slot"] = f"mk{tag[mid]}-{g}-{i:02d}"
                c = slot.get("concept")
                if c and in_other.get(c["id"]):
                    c["inOtherMocks"] = in_other[c["id"]]
            # put the slot id first for readability
            pm["slots"] = [{"slot": s["slot"], **{k: v for k, v in s.items() if k != "slot"}} for s in pm["slots"]]
        write(RWORK / "plan" / f"{g}.json", p)
    if excluded:
        print(f"round {ROUND}: {excluded} concepts left out (used by {', '.join(R['excludeConceptsOf'])}); "
              f"{len(hooks_taken)} hooks already taken")

    print("share of new ground by subject (last five papers):",
          {s: round(v, 2) for s, v in share_new.items()})
    print("\nmock        subject            total concept new")
    for mid, s, n, c, nw in summary:
        print(f"{mid}  {s:18s} {n:4d} {c:6d} {nw:4d}")
    print()
    for g, p in plans.items():
        tot = sum(len(pm["slots"]) for pm in p["mocks"].values())
        print(f"{g:16s} {tot:3d} questions to write:",
              {mid: (pm["questions"], pm["formats"]) for mid, pm in p["mocks"].items()})
    print("\nconcepts used:", len(used), "of", sum(len(v) for v in by_subject.values()))


# ---------- drafts, blind files, verdicts ----------

def load_drafts():
    out = {}
    for g in GROUPS:
        p = RWORK / "drafts" / f"{g}.json"
        if p.exists():
            out[g] = read(p).get("questions", [])
    return out


def load_plan_slots():
    """{slot id: (group, mock id, slot)}"""
    out = {}
    for g in GROUPS:
        p = RWORK / "plan" / f"{g}.json"
        if not p.exists():
            continue
        for mid, pm in read(p)["mocks"].items():
            for s in pm["slots"]:
                out[s["slot"]] = (g, mid, s)
    return out


def blind():
    """Stems and options only, for the checker's first pass. Shuffled, so slot order tells nothing."""
    only = [a for a in sys.argv[2:] if not a.startswith("--")]
    for g, qs in load_drafts().items():
        if only and g not in only:
            continue
        rng = random.Random(SEED + len(g))
        rows = [{"slot": q["slot"], "mock": q["mock"], "subject": q["subject"], "format": q["format"],
                 "stem": q["stem"], "options": q["options"]} for q in qs]
        rng.shuffle(rows)
        write(RWORK / "check" / f"{g}-blind.json", rows)
        print(f"{g:16s} {len(rows):3d} questions -> check/{g}-blind.json")


def load_verdicts():
    out = {}
    for g in GROUPS:
        p = RWORK / "check" / f"{g}-verdicts.json"
        if p.exists():
            for v in read(p):
                out[v["slot"]] = v
    # A question changed after its check goes to a fresh checker; that verdict replaces the first one.
    p = RWORK / "check" / "recheck-verdicts.json"
    if p.exists():
        for v in read(p):
            out[v["slot"]] = v
    return out


def status():
    slots = load_plan_slots()
    drafts = load_drafts()
    verdicts = load_verdicts()
    print("group            planned written  accept fix reject  (blind answers)")
    for g in GROUPS:
        planned = sum(1 for s in slots.values() if s[0] == g)
        qs = drafts.get(g, [])
        vs = Counter(verdicts[q["slot"]]["verdict"] for q in qs if q["slot"] in verdicts)
        ba = RWORK / "check" / f"{g}-blind-answers.json"
        nb = len(read(ba)) if ba.exists() else 0
        print(f"{g:16s} {planned:7d} {len(qs):7d}  {vs['accept']:6d} {vs['fix']:3d} {vs['reject']:6d}  ({nb})")


# ---------- acceptance ----------

STOP = set("the a an of in on at to for and or is are was were be been by with as that this which following "
           "consider statements statement given above correct how many only one two three four all none both "
           "neither nor not from it its into than then their there these those what who whom whose when where "
           "pairs pair select answer using code below reference regard respect".split())


def tokens(text):
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP and len(w) > 2}


def q_text(q):
    return q["stem"] + " " + " ".join(q["options"].values())


def near_copies(new, old, jaccard=0.62):
    """Pairs (new question, old question id, overlap) whose wording is close enough to need a human look."""
    from difflib import SequenceMatcher
    out = []
    old_tok = [(o["id"], tokens(q_text(o)), q_text(o)) for o in old]
    for q in new:
        t = tokens(q_text(q))
        if not t:
            continue
        for oid, ot, otext in old_tok:
            if not ot:
                continue
            j = len(t & ot) / len(t | ot)
            if j >= jaccard:
                r = SequenceMatcher(None, q_text(q).lower(), otext.lower()).ratio()
                if r >= 0.6:
                    out.append((q["slot"], oid, round(j, 2), round(r, 2)))
    return out


HOW_MANY = {"none": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}


def how_many_answer(q):
    words = re.findall(r"[a-z]+", q["options"][q["answer"]].lower())
    for w in words:
        if w in HOW_MANY:
            return HOW_MANY[w]
    return None


def rows_in(q):
    """Number of numbered statements or table rows in a stem."""
    table = [l for l in q["stem"].splitlines() if re.match(r"^\|\s*(\d+|[A-Z])\.", l.strip())]
    if table:
        return len(table)
    return len(re.findall(r"(?m)^\s*(?:\d+|[IVX]+)\.\s", q["stem"]))


def code_true_count(q):
    """How many statements the keyed option of a code question names, or None when it cannot be read."""
    ans = q["options"][q["answer"]].lower()
    if "neither" in ans or "none" in ans:
        return 0
    if "both" in ans:
        return 2
    if re.search(r"[a-d]-\d", ans):          # lists to match
        return None
    return len(re.findall(r"\d+|\b[ivx]+\b", ans)) or None


def check_question(q, tax_topics, formats):
    errs = []
    opts = q.get("options") or {}
    if sorted(opts) != ["a", "b", "c", "d"] or any(not str(v).strip() for v in opts.values()):
        errs.append("needs four non-empty options a-d")
    if q.get("answer") not in ("a", "b", "c", "d"):
        errs.append("answer is not a-d")
    if len(set(map(str.strip, map(str, opts.values())))) < 4:
        errs.append("two options are the same")
    if (q.get("subject"), q.get("topic")) not in tax_topics:
        errs.append(f"topic {q.get('subject')}/{q.get('topic')} is not in the taxonomy")
    if q.get("format") not in formats:
        errs.append(f"unknown format {q.get('format')}")
    if len(q.get("explanation") or "") < 200:
        errs.append("explanation is too short")
    if "also learn" not in (q.get("explanation") or "").lower():
        errs.append("explanation has no 'Also learn' line")
    if not q.get("facts"):
        errs.append("no facts with a basis")
    if q.get("asOf") and not any("http" in (f.get("basis") or "") for f in q.get("facts", [])):
        errs.append("dated fact without a source link")
    if errs:
        return errs
    f = q["format"]
    if f in ("statements-how-many", "pairs-how-many"):
        n, t = rows_in(q), how_many_answer(q)
        if t is None:
            errs.append("how-many answer does not name a count")
        elif n and t > n:
            errs.append("how-many answer is larger than the number of rows")
    if f == "statement-reason" and "Statement I" not in q["stem"]:
        errs.append("Statement I / II layout missing")
    return errs


def order_paper(qs, rng):
    """UPSC prints a subject in short runs, not sorted and not fully mixed. Do the same."""
    by = defaultdict(list)
    for q in qs:
        by[q["subject"]].append(q)
    chunks = []
    for s, items in by.items():
        rng.shuffle(items)
        i = 0
        while i < len(items):
            n = rng.choice([1, 2, 2, 3, 3, 4])
            chunks.append(items[i:i + n])
            i += n
    rng.shuffle(chunks)
    return [q for c in chunks for q in c]


def accept():
    strict = "--draft" not in sys.argv     # --draft: build what has passed so far, to look at it
    bank, gs = load_bank()
    tax_topics = {(s["id"], t["id"]) for s in bank["taxonomy"]["subjects"] for t in s["topics"]}
    formats = {f["id"] for f in bank["taxonomy"]["formats"]}
    slots = load_plan_slots()
    drafts = load_drafts()
    verdicts = load_verdicts()
    over_p = RWORK / "check" / "overrides.json"
    overrides = read(over_p) if over_p.exists() else {}     # {slot: {"exclude": reason} | {"allow": reason}}

    passed, rejected = defaultdict(list), []
    for g, qs in drafts.items():
        seen = set()
        for q in qs:
            slot = q.get("slot")
            if slot not in slots or slot in seen:
                rejected.append({"slot": slot, "group": g, "why": "slot not in the plan, or written twice"})
                continue
            seen.add(slot)
            _, mid, plan_slot = slots[slot]
            v = verdicts.get(slot)
            ov = overrides.get(slot, {})
            if ov.get("exclude"):
                rejected.append({"slot": slot, "group": g, "why": "excluded: " + ov["exclude"], "question": q})
                continue
            if not v:
                rejected.append({"slot": slot, "group": g, "why": "not checked yet"})
                continue
            if v.get("verdict") not in ("accept", "fix"):
                rejected.append({"slot": slot, "group": g, "why": "checker: " + (v.get("problems") or "reject"),
                                 "question": q})
                continue
            q = dict(q)
            if v["verdict"] == "fix":
                for k, val in (v.get("fixed") or {}).items():
                    if k in ("stem", "options", "answer", "explanation", "asOf", "topic", "subject", "format",
                             "facts", "whyLikely", "newFact"):
                        q[k] = val
            if v.get("difficulty") in ("easy", "medium", "hard"):
                q["difficulty"] = v["difficulty"]
            if v.get("blindAnswer") != q.get("answer") and not ov.get("allow"):
                rejected.append({"slot": slot, "group": g, "question": q,
                                 "why": f"checker answered {v.get('blindAnswer')} blind, key is {q.get('answer')}"})
                continue
            errs = check_question(q, tax_topics, formats)
            if errs:
                rejected.append({"slot": slot, "group": g, "why": "; ".join(errs), "question": q})
                continue
            q["mock"] = mid
            q["spare"] = bool(plan_slot.get("spare"))
            q["status"] = "checked-web" if v.get("web") else "checked"
            q["checkerNote"] = v.get("problems") or ""
            passed[(mid, g)].append(q)

    # near-copies of UPSC questions, of From-the-options questions, and of each other
    everything = [q for qs in passed.values() for q in qs]
    old = list(gs.values())
    ob = ROOT / "public" / "data" / "options-bank.json"
    if ob.exists():
        d = read(ob)
        old += d["questions"] if isinstance(d, dict) else d
    for earlier in R.get("after", []):
        for emid in ROUNDS[earlier]["mocks"]:
            pf = DATA / f"{emid}.json"
            if pf.exists():
                old += [{"id": q["id"], "stem": q["stem"], "options": q["options"]} for q in read(pf)["questions"]]
    copies = near_copies(everything, old)
    own = [{"id": q["slot"], "stem": q["stem"], "options": q["options"]} for q in everything]
    copies += [c for c in near_copies(everything, own, jaccard=0.7) if c[0] != c[1]]
    copy_slots = {c[0] for c in copies if not overrides.get(c[0], {}).get("allow")}
    for c in copies:
        print("near-copy to look at:", c, "(allowed)" if c[0] not in copy_slots else "")

    problems = []
    plan_files = {g: read(RWORK / "plan" / f"{g}.json") for g in GROUPS}
    rng = random.Random(SEED)
    report = {}
    for mid, mock in R["mocks"].items():
        chosen = []
        for g in GROUPS:
            need = plan_files[g]["mocks"][mid]["questions"]
            have = [q for q in passed[(mid, g)] if q["slot"] not in copy_slots]
            have.sort(key=lambda q: (q["spare"], q["slot"]))
            # a spare may stand in for a rejected question of the same writer; subjects stay as planned
            take = have[:need]
            if len(take) < need:
                problems.append(f"{mid}: {g} has {len(take)} of {need} questions")
            chosen += take
        ordered = order_paper(chosen, rng)
        letters = Counter(q["answer"] for q in ordered)
        for k, n in letters.items():
            if ordered and n / len(ordered) > 0.30:
                problems.append(f"{mid}: answer ({k}) is the key in {n} of {len(ordered)}")
        code = Counter()
        for q in ordered:
            if q["format"] in ("statements-code", "pairs-code"):
                t = code_true_count(q)
                if t is not None:
                    code[(rows_in(q), t)] += 1
        ncode = sum(code.values())
        for shape, n in code.items():
            if ncode >= 12 and n / ncode > 0.35:
                problems.append(f"{mid}: {n} of {ncode} code questions have shape {shape} (rows, correct)")
        hm = defaultdict(Counter)
        for q in ordered:
            if q["format"] in ("statements-how-many", "pairs-how-many"):
                hm[rows_in(q)][how_many_answer(q)] += 1
        # UPSC's own how-many questions are not even: with four rows "Only two" was the answer in 15 of 27
        # (2023-2026), so a paper may lean the same way. Past 60% the count is a tell.
        for rows, c in hm.items():
            tot = sum(c.values())
            for ans, n in c.items():
                if tot >= 8 and n / tot > 0.60:
                    problems.append(f"{mid}: with {rows} rows, '{ans} correct' is the answer in {n} of {tot}")
        # reported, not enforced: how often the key is the longest option of a direct question (UPSC 2022-2026:
        # 14%, and 30% longer than every other option 7%)
        wc = lambda s: len(str(s).split())
        direct = [q for q in ordered if q["format"] == "direct"]
        longest = sum(1 for q in direct
                      if wc(q["options"][q["answer"]]) > max(wc(v) for k, v in q["options"].items() if k != q["answer"]))
        out_q = []
        for i, q in enumerate(ordered, 1):
            rec = {"id": f"mk-{mock.get('idPart', mock['year'])}-gs-{i:03d}", "number": i}
            for k in ("slot", "kind", "concept", "hook", "subject", "topic", "format", "difficulty", "stem",
                      "options", "answer", "explanation", "whyLikely", "newFact", "facts", "asOf", "status"):
                rec[k] = q.get(k)
            out_q.append(rec)
        report[mid] = {
            "questions": len(out_q),
            "subjects": dict(Counter(q["subject"] for q in out_q)),
            "formats": dict(Counter(q["format"] for q in out_q)),
            "answers": dict(sorted(letters.items())),
            "status": dict(Counter(q["status"] for q in out_q)),
            "difficulty": dict(Counter(q["difficulty"] for q in out_q)),
            "kind": dict(Counter(q["kind"] for q in out_q)),
            "sparesUsed": sum(1 for q in ordered if q["spare"]),
            "keyLongest": f"{longest} of {len(direct)} direct questions",
            "codeShapes": {f"{r} rows, {t} correct": n for (r, t), n in sorted(code.items())},
            "howMany": {f"{r} rows": {str(a): n for a, n in sorted(c.items(), key=lambda kv: str(kv[0]))}
                        for r, c in sorted(hm.items())},
        }
        if len(out_q) != 100:
            problems.append(f"{mid}: {len(out_q)} questions, not 100")
        if strict and any(p.startswith(mid) for p in problems):
            continue
        write(DATA / f"{mid}.json", {
            "mock": mid, "label": mock["label"], "examYear": mock["year"], "reading": mock["reading"],
            "factsCheckedOn": "6 December 2026",
            "builtFrom": read(PATTERN)["madeFrom"],
            "questions": out_q,
        })

    write(RWORK / "rejected.json", rejected)
    write(RWORK / "accept-report.json", {"papers": report, "problems": problems,
                                        "rejected": Counter(r["why"].split(":")[0] for r in rejected)})
    for mid, r in report.items():
        print(f"\n{mid}: {r['questions']} questions, spares used {r['sparesUsed']}")
        for k in ("subjects", "formats", "answers", "status", "difficulty", "kind", "codeShapes", "howMany", "keyLongest"):
            print(f"  {k}: {r[k]}")
    print(f"\nrejected or not ready: {len(rejected)}")
    for r in rejected:
        print("  ", r["slot"], "-", r["why"][:160])
    if problems:
        print("\nPROBLEMS:")
        for p in problems:
            print("  ", p)
        if strict:
            sys.exit(1)
    else:
        print(f"\nall {len(report)} papers of round {ROUND} pass")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "plan":
        if (RWORK / "drafts").exists() and any((RWORK / "drafts").glob("*.json")) and "--force" not in sys.argv:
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

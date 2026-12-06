"""Measure the pattern of UPSC Prelims GS Paper 1 (2016-2026) and test how well it predicts a paper.

    python mock_pattern.py            # prints the report, writes data/mock-papers/pattern.json
    python mock_pattern.py --quiet    # writes the file only

Everything here is counted from public/data/bank.json. Nothing is typed in by hand, so the numbers can be
re-made after a new paper is added: add the paper, rebuild the bank, run this again.

Two parts:

1. The pattern: questions per subject, topic and format in each year; answer letters; the shape of
   statement questions (how many statements, how many of them true); how often a concept comes back.
2. The backtest: for each year from 2021, forecast it from the years before it only, then count how
   many of that year's 100 questions the forecast placed correctly, at four levels: subject, topic,
   format and concept. This is the honest ceiling for any "predicted paper".
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK = ROOT / "public" / "data" / "bank.json"
OUT = ROOT / "data" / "mock-papers" / "pattern.json"

FIRST_TEST_YEAR = 2021  # a forecast needs at least five earlier papers


def load():
    bank = json.loads(BANK.read_text(encoding="utf-8"))
    gs = [q for q in bank["questions"] if q["paper"] == "gs"]
    return bank, gs


def years_of(gs):
    return sorted({q["year"] for q in gs})


def table(gs, field):
    """{value: {year: count}}"""
    t = defaultdict(Counter)
    for q in gs:
        t[q[field]][q["year"]] += 1
    return t


def topic_key(q):
    return q["subject"] + "/" + q["topic"]


# ---------- forecasting a share from earlier years ----------

def forecast(counts_by_year: dict, year: int, method: str, keys) -> dict:
    """Forecast the number of questions (out of 100) for each key in `year` from earlier years only."""
    prev = sorted(y for y in counts_by_year if y < year)
    if method == "last":
        use, w = prev[-1:], [1]
    elif method == "mean3":
        use = prev[-3:]
        w = [1] * len(use)
    elif method == "mean5":
        use = prev[-5:]
        w = [1] * len(use)
    elif method == "all":
        use = prev
        w = [1] * len(use)
    elif method == "recent":  # every earlier year counts, a year counts 0.7 times the year after it
        use = prev
        w = [0.7 ** (prev[-1] - y) for y in prev]
    else:
        raise ValueError(method)
    tot = sum(w)
    return {k: sum(counts_by_year[y].get(k, 0) * wi for y, wi in zip(use, w)) / tot for k in keys}


def overlap(pred: dict, actual: dict) -> float:
    """Questions out of 100 that the forecast put in the right box: sum of min(forecast, actual)."""
    return sum(min(pred.get(k, 0), actual.get(k, 0)) for k in set(pred) | set(actual))


def by_year(gs, keyfn):
    out = defaultdict(Counter)
    for q in gs:
        out[q["year"]][keyfn(q)] += 1
    return out


METHODS = ["last", "mean3", "mean5", "all", "recent"]


def backtest_level(gs, keyfn):
    cy = by_year(gs, keyfn)
    keys = sorted({k for c in cy.values() for k in c})
    res = {}
    for m in METHODS:
        per = {}
        for y in sorted(cy):
            if y < FIRST_TEST_YEAR:
                continue
            per[y] = round(overlap(forecast(cy, y, m, keys), cy[y]), 1)
        res[m] = {"byYear": per, "mean": round(sum(per.values()) / len(per), 1)}
    return res


# ---------- concepts: does a paper re-ask what earlier papers asked? ----------

def concept_index(bank, gs):
    """Every GS question belongs to one or more concepts. A question in no repeated concept is its own."""
    ids = {q["id"] for q in gs}
    q2c = defaultdict(list)
    meta = {}
    for theme in bank["concepts"]:
        for c in theme.get("concepts", []):
            qs = [x for x in c["questions"] if x in ids]
            if not qs:
                continue
            meta[c["id"]] = {"name": c["name"], "subject": theme["subject"], "theme": theme["name"],
                             "strength": c.get("strength"), "questions": qs}
            for x in qs:
                q2c[x].append(c["id"])
    for q in gs:
        if q["id"] not in q2c:
            cid = "single--" + q["id"]
            meta[cid] = {"name": None, "subject": q["subject"], "theme": None, "strength": "single",
                         "questions": [q["id"]]}
            q2c[q["id"]].append(cid)
    return q2c, meta


def concept_backtest(bank, gs):
    q2c, meta = concept_index(bank, gs)
    qyear = {q["id"]: q["year"] for q in gs}
    years = years_of(gs)
    out = {}
    for y in years:
        if y < FIRST_TEST_YEAR:
            continue
        paper = [q for q in gs if q["year"] == y]
        # what was known before this paper: each concept's earlier asks
        known = {}
        for cid, m in meta.items():
            before = sorted(qyear[x] for x in m["questions"] if qyear[x] < y)
            if before:
                known[cid] = before
        reasked = [q for q in paper if any(c in known for c in q2c[q["id"]])]

        # rank what was known, by three simple scores, and see how many of the paper's questions the
        # top K concepts would have covered
        def score_freq(b):      # asked in more years = more likely
            return len(set(b))

        def score_recent(b):    # asked more, and more recently
            return sum(0.8 ** (y - 1 - yy) for yy in set(b))

        ranks = {
            "byFrequency": sorted(known, key=lambda c: (-score_freq(known[c]), -max(known[c]), c)),
            "byRecency": sorted(known, key=lambda c: (-score_recent(known[c]), c)),
        }
        hits = {}
        for name, order in ranks.items():
            hits[name] = {}
            for k in (100, 200, 300, 500):
                top = set(order[:k])
                hits[name][str(k)] = sum(1 for q in paper if any(c in top for c in q2c[q["id"]]))
        # concepts already asked in two or more earlier years: the "proven repeaters"
        proven = {c for c, b in known.items() if len(set(b)) >= 2}
        out[y] = {
            "questions": len(paper),
            "reaskedConcept": len(reasked),
            "knownConcepts": len(known),
            "provenRepeaters": len(proven),
            "hitByProvenRepeaters": sum(1 for q in paper if any(c in proven for c in q2c[q["id"]])),
            "topK": hits,
        }
    return out


def concept_gaps(bank, gs):
    """Years between one ask of a repeated concept and the next."""
    q2c, meta = concept_index(bank, gs)
    qyear = {q["id"]: q["year"] for q in gs}
    gaps = Counter()
    for cid, m in meta.items():
        ys = sorted({qyear[x] for x in m["questions"]})
        for a, b in zip(ys, ys[1:]):
            gaps[b - a] += 1
    return dict(sorted(gaps.items()))


def histories(bank, gs):
    """{concept id: sorted years it was asked}, and the concept's details."""
    q2c, meta = concept_index(bank, gs)
    qyear = {q["id"]: q["year"] for q in gs}
    return {cid: sorted({qyear[x] for x in m["questions"]}) for cid, m in meta.items()}, meta, q2c


def cell(n, k):
    """Group concepts by how many years they were asked in so far (1, 2, 3, 4+) and how long ago (1..5+)."""
    return min(n, 4), min(k, 5)


def reask_rates(hist, upto, first_year):
    """How often a concept was asked again in a paper, given its record before that paper.

    Counted over every paper from the bank's third up to (not including) `upto`, so a forecast for a year
    never sees that year. Returns {cell: (asked, chances)}.
    """
    seen = defaultdict(lambda: [0, 0])
    for t in range(first_year + 2, upto):
        for cid, ys in hist.items():
            before = [y for y in ys if y < t]
            if not before:
                continue
            c = cell(len(before), t - before[-1])
            seen[c][1] += 1
            if t in ys:
                seen[c][0] += 1
    return seen


def rate(seen, c, base):
    asked, chances = seen.get(c, (0, 0))
    return (asked + 5 * base) / (chances + 5)  # pulled a little toward the overall rate when a cell is thin


def rank_for(hist, year, first_year):
    seen = reask_rates(hist, year, first_year)
    tot_a = sum(v[0] for v in seen.values())
    tot_c = sum(v[1] for v in seen.values()) or 1
    base = tot_a / tot_c
    rows = []
    for cid, ys in hist.items():
        before = [y for y in ys if y < year]
        if before:
            rows.append((rate(seen, cell(len(before), year - before[-1]), base), cid, before))
    rows.sort(key=lambda r: (-r[0], -r[2][-1], r[1]))
    return rows, seen, base


def model_backtest(bank, gs):
    """Rank every concept known before a paper by its measured re-ask rate; count the paper's questions hit."""
    hist, meta, q2c = histories(bank, gs)
    first = min(q["year"] for q in gs)
    out = {}
    for y in years_of(gs):
        if y < FIRST_TEST_YEAR:
            continue
        rows, _, _ = rank_for(hist, y, first)
        paper = [q for q in gs if q["year"] == y]
        res = {"expectedInTop100": round(sum(r[0] for r in rows[:100]), 1)}
        for k in (100, 200, 300):
            top = {r[1] for r in rows[:k]}
            res[str(k)] = sum(1 for q in paper if any(c in top for c in q2c[q["id"]]))
        # same fact re-asked / same concept with a new fact / new to the bank
        sf = sc = 0
        for q in paper:
            kinds = set()
            for c in q2c[q["id"]]:
                if any(yy < y for yy in hist[c]):
                    kinds.add(meta[c]["strength"])
            if "same-fact" in kinds:
                sf += 1
            elif kinds:
                sc += 1
        res.update({"sameFact": sf, "sameConceptNewFact": sc, "newToTheBank": len(paper) - sf - sc})
        out[y] = res
    return out


def due_concepts(bank, gs, target_year):
    """Concepts ranked by their chance of being asked in `target_year`, measured from every paper so far."""
    hist, meta, _ = histories(bank, gs)
    first = min(q["year"] for q in gs)
    last = max(q["year"] for q in gs)
    # the rates come from all papers; for a target beyond the next paper the gap simply grows
    rows, seen, base = rank_for(hist, last + 1, first)
    table = {f"{n}x,{k}y": {"asked": a, "chances": c, "rate": round(rate(seen, (n, k), base), 3)}
             for (n, k), (a, c) in sorted(seen.items())}
    out = []
    for _, cid, before in rows:
        m = meta[cid]
        n, k = len(before), target_year - before[-1]
        out.append({"id": cid, "name": m["name"], "subject": m["subject"], "theme": m["theme"],
                    "strength": m["strength"], "years": before, "timesAsked": n, "yearsSinceLast": k,
                    "chance": round(rate(seen, cell(n, k), base), 3),
                    "questions": m["questions"]})
    out.sort(key=lambda r: (-r["chance"], r["yearsSinceLast"], r["id"]))
    return out, table, round(base, 3)


# ---------- shape of statement questions ----------

def shapes(gs):
    code = defaultdict(Counter)      # year -> (n statements, n true)
    howmany = defaultdict(Counter)   # year -> (n rows, n true)
    reason = defaultdict(Counter)    # year -> answer letter
    for q in gs:
        f = q["format"]
        if q.get("answerStatus") == "dropped" or not q.get("answer"):
            continue
        if f == "statement-reason":
            reason[q["year"]][q["answer"]] += 1
            continue
        if f in ("statements-how-many", "pairs-how-many"):
            # the keyed option says how many are true; the last option says how many rows there are
            shape = how_many_shape(q)
            if shape:
                howmany[q["year"]][shape] += 1
            continue
        st = q.get("statements")
        if not st or not st.get("items"):
            continue
        items = st["items"]
        if any(i.get("truth") is None for i in items):
            continue
        n = len(items)
        t = sum(1 for i in items if i["truth"])
        if st.get("polarity") == "negative":
            # "which is NOT correct": the keyed statements are the false ones
            t = n - t
        if f in ("statements-code", "pairs-code"):
            code[q["year"]][(n, t)] += 1
    return code, howmany, reason


WORDS = {"none": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}


def how_many_shape(q):
    """(rows, true) for a "how many of the above" question, read from its options."""
    def num(text):
        t = re.sub("[^a-z0-9 ]", "", text.lower())
        if "none" in t or "neither" in t or "no correct" in t:
            return 0
        for w, v in WORDS.items():
            if w in t.split():
                return v
        m = re.search("[0-9]", t)
        return int(m.group()) if m else None
    true = num(q["options"][q["answer"]])
    if true is None:
        return None
    # rows: the split statements when the bank has them, otherwise the "All three / All four" option
    st = q.get("statements") or {}
    rows = len(st.get("items") or []) or None
    if rows is None:
        for v in q["options"].values():
            if v.lower().startswith("all"):
                rows = num(v)
    if rows is None or true > rows:
        return None
    return rows, true


def pooled(tbl, years):
    c = Counter()
    for y in years:
        c.update(tbl.get(y, {}))
    return c


# ---------- the forecast for a coming paper ----------

def round_to_100(shares: dict, total=100) -> dict:
    """Largest-remainder rounding so the boxes add up to the paper's 100 questions."""
    floor = {k: int(v) for k, v in shares.items()}
    left = total - sum(floor.values())
    order = sorted(shares, key=lambda k: -(shares[k] - floor[k]))
    for k in order[:left]:
        floor[k] += 1
    return floor


def main():
    quiet = "--quiet" in sys.argv
    bank, gs = load()
    years = years_of(gs)
    last = years[-1]
    P = (lambda *a, **k: None) if quiet else print

    subj_names = {s["id"]: s["name"] for s in bank["taxonomy"]["subjects"]}
    topic_names = {s["id"] + "/" + t["id"]: t["name"] for s in bank["taxonomy"]["subjects"] for t in s["topics"]}
    fmt_names = {f["id"]: f["short"] for f in bank["taxonomy"]["formats"]}
    gs_subjects = [s["id"] for s in bank["taxonomy"]["subjects"] if s["paper"] == "gs"]

    P(f"GS Paper 1, {years[0]}-{last}: {len(gs)} questions in {len(years)} papers\n")

    # 1. subject by year
    sy = by_year(gs, lambda q: q["subject"])
    P("## Questions per subject, by year")
    P("subject".ljust(20) + " ".join(str(y)[2:].rjust(3) for y in years) + "   min max mean  sd")
    subj_stats = {}
    for s in gs_subjects:
        row = [sy[y].get(s, 0) for y in years]
        mean = sum(row) / len(row)
        sd = (sum((x - mean) ** 2 for x in row) / len(row)) ** 0.5
        subj_stats[s] = {"byYear": dict(zip(map(str, years), row)), "min": min(row), "max": max(row),
                         "mean": round(mean, 1), "sd": round(sd, 1)}
        P(subj_names[s][:19].ljust(20) + " ".join(str(x).rjust(3) for x in row)
          + f"   {min(row):3d} {max(row):3d} {mean:4.1f} {sd:4.1f}")

    # 2. format by year
    fy = by_year(gs, lambda q: q["format"])
    P("\n## Questions per format, by year")
    P("format".ljust(22) + " ".join(str(y)[2:].rjust(3) for y in years))
    fmt_stats = {}
    for f in fmt_names:
        row = [fy[y].get(f, 0) for y in years]
        fmt_stats[f] = dict(zip(map(str, years), row))
        P(fmt_names[f][:21].ljust(22) + " ".join(str(x).rjust(3) for x in row))

    # 3. answers
    ay = by_year(gs, lambda q: q["answer"] if q.get("answerStatus") != "dropped" else "dropped")
    P("\n## Answer letters, by year")
    ans_stats = {}
    for y in years:
        ans_stats[str(y)] = dict(ay[y])
        P(str(y), " ".join(f"{k}:{ay[y].get(k, 0):2d}" for k in "abcd"),
          ("dropped:" + str(ay[y]["dropped"])) if ay[y].get("dropped") else "")

    # 4. shapes
    code, howmany, reason = shapes(gs)
    recent = [y for y in years if y >= last - 3]
    P(f"\n## Shape of statement questions, {recent[0]}-{recent[-1]} (statements, of which true): count")
    pc, ph, pr = pooled(code, recent), pooled(howmany, recent), pooled(reason, recent)
    P("answer codes: ", ", ".join(f"{n} with {t} true: {c}" for (n, t), c in sorted(pc.items())))
    P("how many:     ", ", ".join(f"{n} with {t} true: {c}" for (n, t), c in sorted(ph.items())))
    P("Statement I/II answers:", dict(sorted(pr.items())))
    P("how many, by year:")
    for y in recent:
        P("  ", y, ", ".join(f"{n}/{t}:{c}" for (n, t), c in sorted(howmany.get(y, {}).items())))

    # 5. backtest
    P(f"\n## Backtest: forecast each paper from the papers before it ({FIRST_TEST_YEAR}-{last})")
    P("Number of that year's 100 questions the forecast put in the right box.")
    levels = {"subject": lambda q: q["subject"], "topic": topic_key, "format": lambda q: q["format"]}
    bt = {}
    for name, fn in levels.items():
        bt[name] = backtest_level(gs, fn)
        P(f"\n{name}:")
        ys = sorted(bt[name][METHODS[0]]["byYear"])
        P("  method   " + " ".join(str(y).rjust(5) for y in ys) + "   mean")
        for m in METHODS:
            r = bt[name][m]
            P("  " + m.ljust(8) + " " + " ".join(f"{r['byYear'][y]:5.1f}" for y in ys) + f"  {r['mean']:5.1f}")

    cb = concept_backtest(bank, gs)
    P("\nconcept (was this idea asked in an earlier paper in the bank?):")
    P("  year  re-asked  known-before  proven-repeaters->hits   top100 top200 top300 top500 (by recency)")
    for y, r in cb.items():
        t = r["topK"]["byRecency"]
        P(f"  {y}   {r['reaskedConcept']:3d}        {r['knownConcepts']:4d}          "
          f"{r['provenRepeaters']:3d} -> {r['hitByProvenRepeaters']:2d}            "
          f"{t['100']:3d}    {t['200']:3d}    {t['300']:3d}    {t['500']:3d}")
    mb = model_backtest(bank, gs)
    P("\nconcept, split three ways, and what a paper built on the 100/200/300 likeliest concepts would have hit:")
    P("  year  same fact  same concept,new fact  new   top100 (expected)  top200  top300")
    for y, r in mb.items():
        P(f"  {y}     {r['sameFact']:2d}            {r['sameConceptNewFact']:2d}            {r['newToTheBank']:2d}     "
          f"{r['100']:3d}   ({r['expectedInTop100']:4.1f})      {r['200']:3d}     {r['300']:3d}")
    gaps = concept_gaps(bank, gs)
    P("\nyears between one ask of a repeated concept and the next:", gaps)

    # 6. forecast for the coming papers
    best_subject = min(METHODS, key=lambda m: -bt["subject"][m]["mean"])
    best_topic = min(METHODS, key=lambda m: -bt["topic"][m]["mean"])
    best_format = min(METHODS, key=lambda m: -bt["format"][m]["mean"])
    P(f"\nbest method by backtest: subject={best_subject}, topic={best_topic}, format={best_format}")
    nxt = last + 1
    f_subj = forecast(sy, nxt, best_subject, gs_subjects)
    ty = by_year(gs, topic_key)
    f_topic = forecast(ty, nxt, best_topic, sorted(topic_names))
    f_fmt = forecast(fy, nxt, best_format, list(fmt_names))
    alloc_subj = round_to_100(f_subj)
    P(f"\n## Forecast for the next paper ({nxt}): questions per subject (range seen {years[0]}-{last})")
    for s in gs_subjects:
        P(f"  {subj_names[s][:22].ljust(23)} {alloc_subj[s]:3d}   ({subj_stats[s]['min']}-{subj_stats[s]['max']})")
    P("\n## Forecast: topics expected to carry 1.5 or more questions")
    for k, v in sorted(f_topic.items(), key=lambda kv: -kv[1]):
        if v >= 1.5:
            P(f"  {v:4.1f}  {topic_names[k]}  [{k}]")
    P("\n## Forecast: formats")
    for k, v in sorted(f_fmt.items(), key=lambda kv: -kv[1]):
        P(f"  {v:4.1f}  {fmt_names[k]}")

    due, rate_table, base = due_concepts(bank, gs, nxt)
    P(f"\n## How often a concept is asked again (all papers; overall {base:.3f})")
    P("  asked in N years so far, last asked K years ago -> share asked again that year")
    for key, v in rate_table.items():
        P(f"  {key:8s} {v['asked']:3d} of {v['chances']:4d}  = {v['rate']:.2f}")
    named = [r for r in due if r["name"]]
    P(f"\n## Concepts most likely to return in {nxt} ({len(named)} repeated, {len(due) - len(named)} asked once); top 40")
    for r in named[:40]:
        P(f"  {r['chance']:.2f}  {r['timesAsked']}x {r['years']}  {r['subject']}: {r['name']}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "madeFrom": f"GS Paper 1, {years[0]}-{last}, {len(gs)} questions",
        "years": years,
        "subjects": subj_stats,
        "formats": fmt_stats,
        "answers": ans_stats,
        "shapes": {
            "years": recent,
            "code": [{"statements": n, "true": t, "count": c} for (n, t), c in sorted(pc.items())],
            "howMany": [{"rows": n, "true": t, "count": c} for (n, t), c in sorted(ph.items())],
            "statementReason": dict(sorted(pr.items())),
        },
        "backtest": {"firstYear": FIRST_TEST_YEAR, "levels": bt, "concept": {str(k): v for k, v in cb.items()},
                     "conceptModel": {str(k): v for k, v in mb.items()},
                     "conceptGaps": {str(k): v for k, v in gaps.items()}},
        "forecast": {
            "year": nxt,
            "methods": {"subject": best_subject, "topic": best_topic, "format": best_format},
            "subjects": {s: round(f_subj[s], 1) for s in gs_subjects},
            "subjectQuestions": alloc_subj,
            "topics": {k: round(v, 2) for k, v in sorted(f_topic.items(), key=lambda kv: -kv[1])},
            "formats": {k: round(v, 1) for k, v in f_fmt.items()},
        },
        "reaskRates": {"overall": base, "cells": rate_table},
        "dueConcepts": due,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    P(f"\nwrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

"""Answer-pattern balance of the option questions: is the pattern, not the fact, giving the answer away?

In a "how many of the above" question the number of correct statements IS the answer, so if "Only three" is right
in 19 of 32 four-statement questions a student scores by always marking it. This module works out each question's
shape and judges every set of questions that share one set of answer choices:

  how-many questions with 3 rows, with 4 rows, with 5 rows (statements and pairs together), for each year and for
  all years together:
    - a set of 12 or more: no answer may be right in more than 40% of it
    - a set of 20 or more: every answer on offer must be right in at least 10% of it
  code questions, for each year and for all years: no single (statements, number correct) shape above 35% of them
    (the limit in OPTION-QUESTIONS-SPEC.md, "Vary the shape")
  answer letters, for each year: no letter above 35%

Statement-I/II answers are reported with a warning above 45%, not failed.
Used by build_options.py (which fails under --strict) and option_revise_plan.py (which sets repair targets).
Run it alone to print the table:  python option_balance.py
"""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data" / "option-questions"

COUNT = {"none": 0, "only one": 1, "only two": 2, "only three": 3, "only four": 4,
         "all three": 3, "all the three": 3, "all four": 4, "all the four": 4, "all five": 5, "all the five": 5}
MIN_SET = 12        # smaller sets are listed, not judged
MAX_SHARE = 0.40    # no how-many answer may be right more often than this in a set
MIN_SHARE = 0.10    # in a set of FULL_SET or more, every answer on offer is right at least this often
FULL_SET = 20
MAX_CODE_SHAPE = 0.35
MAX_LETTER = 0.35
WATCH_REASON = 0.45


def labels(text):
    return set(re.findall(r"\b(?:\d+|[IVX]+)\b", text))


def count_of(option):
    """'Only two' -> 2, 'None' -> 0; None when the option is not a count."""
    return COUNT.get(re.sub(r"[^a-z ]", "", str(option).lower()).strip())


def shape(q):
    """-> ('code'|'how', statements, correct) or None."""
    opts = q["options"]
    if q["format"].endswith("how-many"):
        n = count_of(opts[q["answer"]])
        rows = len(re.findall(r"^\s*(?:\|\s*)?(?:\d+|[IVX]+)\.", q["stem"], re.M))
        return ("how", rows, n) if n is not None else None
    if q["format"] in ("statements-code", "pairs-code"):
        every = set().union(*(labels(v) for v in opts.values()))
        ans = opts[q["answer"]].lower()
        n = 0 if "neither" in ans else len(every) if "both" in ans else len(labels(opts[q["answer"]]))
        return ("code", len(every), n)
    return None


def count_label(rows, n):
    if n == 0:
        return "None"
    if n == rows:
        return "All " + {3: "three", 4: "four", 5: "five"}.get(rows, str(rows))
    return "Only " + {1: "one", 2: "two", 3: "three", 4: "four"}.get(n, str(n))


def how_many_sets(questions):
    """{(scope, rows): {"n", "counts": {number correct: questions}, "offered": [numbers on offer]}}
    scope is a year or "all"."""
    sets = defaultdict(lambda: {"n": 0, "counts": Counter(), "offered": Counter(), "ids": defaultdict(list)})
    for q in questions:
        sh = shape(q)
        if not sh or sh[0] != "how":
            continue
        offered = {count_of(v) for v in q["options"].values()} - {None}
        for scope in (q["year"], "all"):
            s = sets[(scope, sh[1])]
            s["n"] += 1
            s["counts"][sh[2]] += 1
            s["offered"].update(offered)
            s["ids"][sh[2]].append(q["id"])
    out = {}
    for key, s in sets.items():
        # an answer is "on offer" in the set when most of its questions print it
        offered = sorted(k for k, v in s["offered"].items() if v * 2 >= s["n"])
        out[key] = {"n": s["n"], "counts": {k: s["counts"].get(k, 0) for k in offered}, "offered": offered,
                    "ids": dict(s["ids"])}
    return out


def check(questions):
    """-> (report lines, problems, warnings)."""
    lines, problems, warnings = [], [], []
    sets = how_many_sets(questions)
    for (scope, rows), s in sorted(sets.items(), key=lambda kv: (str(kv[0][0]), kv[0][1])):
        n = s["n"]
        spread = ", ".join(f"{count_label(rows, k)} {v}" for k, v in s["counts"].items())
        name = f"how-many, {rows} rows, {scope}"
        note = ""
        if n >= MIN_SET:
            for k, v in s["counts"].items():
                if v / n > MAX_SHARE:
                    problems.append(f"{name}: '{count_label(rows, k)}' is the answer in {v} of {n} "
                                    f"({v * 100 // n}%, limit {int(MAX_SHARE * 100)}%)")
                if n >= FULL_SET and v / n < MIN_SHARE:
                    problems.append(f"{name}: '{count_label(rows, k)}' is the answer in only {v} of {n} "
                                    f"(under {int(MIN_SHARE * 100)}%)")
        else:
            note = "  (too few to judge)"
        lines.append(f"{name}: {n} questions; {spread}{note}")

    for scope in sorted({q["year"] for q in questions}, reverse=True) + ["all"]:
        qs = [q for q in questions if scope == "all" or q["year"] == scope]
        code = Counter(sh[1:] for sh in map(shape, qs) if sh and sh[0] == "code")
        total = sum(code.values())
        if total:
            lines.append(f"code, {scope}: {total} questions; (statements, correct) " + ", ".join(
                f"{k[0]},{k[1]}: {v}" for k, v in sorted(code.items())))
            if total >= MIN_SET:
                for k, v in code.items():
                    if v / total > MAX_CODE_SHAPE:
                        problems.append(f"code, {scope}: {v} of {total} questions ({v * 100 // total}%) have "
                                        f"{k[0]} statements with {k[1]} correct (limit {int(MAX_CODE_SHAPE * 100)}%)")
        reason = Counter(q["answer"] for q in qs if q["format"] == "statement-reason")
        total = sum(reason.values())
        if total:
            lines.append(f"Statement-I/II, {scope}: {total} questions; answers " + ", ".join(
                f"{k} {reason[k]}" for k in "abcd"))
            for k, v in reason.items():
                if total >= MIN_SET and v / total > WATCH_REASON:
                    warnings.append(f"Statement-I/II, {scope}: ({k}) is the answer in {v} of {total}")
        if scope != "all":
            letters = Counter(q["answer"] for q in qs)
            for k, v in letters.items():
                if len(qs) >= MIN_SET and v / len(qs) > MAX_LETTER:
                    problems.append(f"answer letters, {scope}: ({k}) is the answer in {v} of {len(qs)}")
    return lines, problems, warnings


def load_all():
    qs = []
    for p in sorted(DATA.glob("*-gs.json"), reverse=True):
        qs += json.loads(p.read_text(encoding="utf-8"))["questions"]
    return qs


if __name__ == "__main__":
    lines, problems, warnings = check(load_all())
    print("\n".join(lines))
    for w in warnings:
        print("watch:", w)
    for p in problems:
        print("PROBLEM:", p)
    sys.exit(1 if problems else 0)

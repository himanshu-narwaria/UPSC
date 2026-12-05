"""Check the accepted option questions and write the app's separate file for them.

Checks every question in data/option-questions/<year>-gs.json: id prefix and uniqueness (and no clash with a UPSC
id), four non-empty options, an answer a-d, a source that is a real UPSC GS question, a valid subject/topic/format,
a shipping status, the fixed option wording of how-many and Statement-I/II formats, a readable "as of" date, and
the answer-pattern balance (option_balance.py): in "how many" questions of every size (3, 4, 5 rows) no answer may
be right in more than 40% of a set, per year and overall; code shapes and answer letters have their limits too.

Writes  public/data/options-bank.json and options-bank.js (window.__PYQ_OPTIONS__), kept apart from bank.js
Usage:  python build_options.py [--strict]     (--strict: stop on any problem)
"""
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))  # so sibling scripts import under `python -I` too
from option_balance import check as balance_check, shape  # noqa: E402

APP = ROOT.parent
DATA = APP / "data"
PUBLIC = APP / "public" / "data"
SR = [
    "Both Statement I and Statement II are correct and Statement II explains Statement I",
    "Both Statement I and Statement II are correct but Statement II does not explain Statement I",
    "Statement I is correct but Statement II is not correct",
    "Statement I is not correct but Statement II is correct",
]
HOW_MANY = {"only one", "only two", "only three", "only four", "all three", "all four", "all the three", "all the four",
            "all five", "all the five", "none", "none of the above"}


def main():
    strict = "--strict" in sys.argv
    bank = json.loads((PUBLIC / "bank.json").read_text(encoding="utf-8"))
    pyq = {q["id"]: q for q in bank["questions"]}
    tax = json.loads((DATA / "taxonomy.json").read_text(encoding="utf-8"))
    topics = {s["id"]: {t["id"] for t in s["topics"]} for s in tax["subjects"] if s["paper"] == "gs"}
    formats = {f["id"] for f in tax["formats"]}
    problems, questions, ids = [], [], set()

    for path in sorted((DATA / "option-questions").glob("*-gs.json"), reverse=True):
        d = json.loads(path.read_text(encoding="utf-8"))
        letters = Counter()
        for q in d["questions"]:
            i = q.get("id", "?")
            bad = lambda m: problems.append(f"{i}: {m}")  # noqa: E731
            if not re.fullmatch(r"op-\d{4}-gs-\d{3}-[\w]+-\d+", i):
                bad("id does not look like op-<year>-gs-<nnn>-<item>-<n>")
            if i in ids or i in pyq:
                bad("duplicate id")
            ids.add(i)
            opts = q.get("options") or {}
            if sorted(opts) != ["a", "b", "c", "d"] or any(not str(v).strip() for v in opts.values()):
                bad("needs four non-empty options a-d")
            if q.get("answer") not in ("a", "b", "c", "d"):
                bad(f"bad answer {q.get('answer')!r}")
            src = pyq.get(q.get("sourceQid"))
            if not src or src["paper"] != "gs" or src["year"] != q.get("year"):
                bad(f"source {q.get('sourceQid')!r} is not a GS question of {q.get('year')}")
            if q.get("subject") not in topics or q.get("topic") not in topics.get(q.get("subject"), set()):
                bad(f"bad subject/topic {q.get('subject')}/{q.get('topic')}")
            if q.get("format") not in formats:
                bad(f"bad format {q.get('format')!r}")
            if q.get("status") not in ("checked", "checked-web"):
                bad(f"status {q.get('status')!r} may not ship")
            if not (q.get("explanation") or "").strip():
                bad("no explanation")
            if q.get("format") == "statement-reason" and [opts.get(k) for k in "abcd"] != SR:
                bad("Statement-I/II options are not the standard four")
            if q.get("format", "").endswith("how-many"):
                got = {re.sub(r"[^a-z ]", "", str(v).lower()).strip() for v in opts.values()}
                if not got <= HOW_MANY:
                    bad(f"how-many options not standard: {sorted(got)}")
                sh = shape(q) if q.get("answer") in opts and q.get("stem") else None
                if not sh or not 2 <= sh[1] <= 6 or sh[2] > sh[1]:
                    bad(f"how-many question whose rows and answer do not fit: {sh}")
            if q.get("asOf") is not None and not re.fullmatch(
                    r"(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d",
                    str(q["asOf"])):
                bad(f"asOf {q.get('asOf')!r} is not '<Month> <year>' (option_sources.py could not age it)")
            letters[q.get("answer")] += 1
            questions.append(q)
        if d["questions"]:
            n = len(d["questions"])
            spread = ", ".join(f"{k} {letters[k]}" for k in "abcd")
            lop = max(letters[k] for k in "abcd") / n
            print(f"{path.stem}: {n} questions; answers {spread}" + ("  (unbalanced)" if lop > 0.35 else ""))

    # the answer pattern must not give answers away (every how-many set size, code shapes, letters)
    lines, unbalanced, watch = balance_check(questions)
    print("answer patterns:")
    for line in lines:
        print("   ", line)
    for w in watch:
        print("    watch:", w)
    problems += ["answer pattern: " + u for u in unbalanced]

    out = {"builtAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "questions": questions}
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    (PUBLIC / "options-bank.json").write_text(text, encoding="utf-8")
    script = text.replace(chr(0x2028), "\\u2028").replace(chr(0x2029), "\\u2029")
    (PUBLIC / "options-bank.js").write_text("window.__PYQ_OPTIONS__=" + script + ";\n", encoding="utf-8")
    print(f"{len(questions)} option questions -> {PUBLIC / 'options-bank.js'} ({len(text) / 1e6:.2f} MB)")
    if problems:
        print(f"{len(problems)} problems")
        for p in problems[:60]:
            print("   ", p)
        if strict:
            sys.exit(1)


if __name__ == "__main__":
    main()

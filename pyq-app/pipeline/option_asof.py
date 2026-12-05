"""Date the time-bound facts, so the upkeep check can find them again.

option_sources.py re-lists a question for a web check once its "as of" date is six months old, but only if it has
a date. A question written about something that changes (a rate, a count of members, "the latest", who runs what,
a project's status) with asOf left empty is never looked at again.

  python option_asof.py --scan              list the questions with no date whose text has time-bound signals
                                            (amounts, counts, "latest", ranks, office-holders, targets): a first
                                            sieve only; an agent then reads every undated question, decides, and
                                            web-checks the time-bound ones (OPTION-QUESTIONS-SPEC.md, "Dating facts")
  python option_asof.py <review.json>       set asOf on the questions a review found time-bound, checked on the web
                                            and still correct

A review file (kept in work/option-questions/asof/) is
  {"asOf": "December 2026", "items": [{"id", "timeBound", "what", "verified", "stillCorrect", "source", "note"}]}
Only items with timeBound, verified and stillCorrect all true are dated, and only where asOf is empty. A question
found stale (stillCorrect false) is not dated here: it goes through a repair round, which sets its date.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data" / "option-questions"

SIGNALS = {
    "recent year": r"\b20(1[5-9]|2\d)\b",
    "money": r"₹|\bRs\.?\s?\d|\bcrore\b|\blakh\b|\bbillion\b|\bmillion\b|\btrillion\b|US\$",
    "now": r"\b(latest|currently|current|at present|as of|so far|to date|till date|recently|now has|ongoing|"
           r"upcoming|newest|most recent|presently|still being|yet to)\b",
    "members": r"\b(member states?|member countries|members|signator(y|ies)|parties to|ratified)\b",
    "count": r"\b(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(members|countries|states|sites|"
             r"reserves|parks|satellites|languages|tags|banks|districts|schedules|minerals)\b",
    "rank": r"\b(rank(s|ed|ing)?|largest|biggest|highest|longest|busiest|top (producer|exporter|importer)|"
            r"leading (producer|exporter|importer)|share of)\b",
    "office": r"\b(chair(man|person|ed)? (is|of)|headed by|secretary-general|director-general|presidency|"
              r"hosted|summit|COP\s?\d+)\b",
    "rate or target": r"\b(repo rate|CRR|SLR|MSP|tax rate|interest rate|inflation target|fiscal deficit|"
                      r"target of|by 20(2[7-9]|[3-7]\d))\b",
}


def files():
    return sorted(DATA.glob("*-gs.json"), reverse=True)


def scan():
    n = hits = 0
    for path in files():
        for q in json.loads(path.read_text(encoding="utf-8"))["questions"]:
            if q.get("asOf"):
                continue
            n += 1
            # the closing "Made from ... UPSC 2026 GS Q.." line names a year in every question: leave it out
            body = "\n".join([q["stem"], *q["options"].values(), re.sub(r"\*Made from[^\n]*$", "", q["explanation"].strip())])
            found = [k for k, rx in SIGNALS.items() if re.search(rx, body, re.I)]
            if found:
                hits += 1
                print(f"{q['id']:22} {q['subject']:16} {', '.join(found)}")
    print(f"{n} questions have no 'as of' date; {hits} of them have time-bound signals. "
          "Every undated question still needs a reader: the signals miss facts that carry no number or key word.")


def apply(review_path):
    review = json.loads(Path(review_path).read_text(encoding="utf-8"))
    as_of = review["asOf"]
    ok = {i["id"]: i for i in review["items"]
          if i.get("timeBound") and i.get("verified") and i.get("stillCorrect") is True}
    stale = [i["id"] for i in review["items"] if i.get("stillCorrect") is False]
    unverified = [i["id"] for i in review["items"] if i.get("timeBound") and not i.get("verified")]
    changed, already, seen = [], [], set()
    for path in files():
        d = json.loads(path.read_text(encoding="utf-8"))
        for q in d["questions"]:
            if q["id"] not in ok:
                continue
            seen.add(q["id"])
            if q.get("asOf"):
                already.append(q["id"])
            else:
                q["asOf"] = as_of
                changed.append(q["id"])
        path.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"dated '{as_of}': {len(changed)} questions; already dated: {len(already)}")
    for i in changed:
        print("   ", i, "|", ok[i].get("what", "")[:100])
    gone = sorted(set(ok) - seen)
    if gone:
        print(f"not in the data any more (replaced or removed since the review): {gone}")
    if stale:
        print(f"found stale, to be fixed in a repair round, not dated here: {stale}")
    if unverified:
        print(f"time-bound but not verified, left undated: {unverified}")
    print("Now rebuild: python build_options.py --strict")


if __name__ == "__main__":
    if "--scan" in sys.argv:
        scan()
    elif len(sys.argv) == 2:
        apply(sys.argv[1])
    else:
        sys.exit(__doc__)

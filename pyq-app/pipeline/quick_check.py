"""Check Quick solve cards (pipeline/QUICK-SOLVE-SPEC.md).

What a script can decide, it decides here: the shape of each card, its length, its moves, a CSAT time, words that
must never appear, that the route ends on the key, and, for statement, pair and Statement-I/II questions, a replay of
every judgement through the answer codes (the options said to be left must be exactly those left, and the last one
standing must be the key). Where the bank stores a statement's truth, the card's judgement must agree with it.

Usage (from pyq-app/):
  python pipeline/quick_check.py 2025-gs 2025-csat        accepted files in data/quick-solve/ (coverage too)
  python pipeline/quick_check.py mock-2027 mock-2027-csat a mock paper's, in data/mock-papers/quick-solve/
  python pipeline/quick_check.py --file <draft.json>      a draft or the samples: {"items": {"<question id>": card}}
Exit code 1 if anything fails. Warnings (a judgement the script cannot replay) do not fail.
"""
import itertools
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
WORK = ROOT / "pipeline" / "work" / "quick-solve"

CODE_FORMATS = {"statements-code", "pairs-code"}
HOW_MANY_FORMATS = {"statements-how-many", "pairs-how-many"}
SR_FORMAT = "statement-reason"
FORBIDDEN = [
    r"\(check this", r"always works", r"guarantee", r"100\s*%", r"sure[- ]shot", r"never fails",
    r"\bvision ias\b", r"\bvajiram\b", r"\bdrishti\b", r"\bpendulum\b", r"\badda\s?247\b", r"\bpmf\b",
    r"\binsights ?ias\b", r"\bforum ias\b", r"\bclear ?ias\b", r"\btestbook\b", r"\bshankar ias\b", r"coaching",
    r"answer key",
]
TEXT_FIELDS = ("start", "steps", "needs", "watch", "unsure")
ROMAN = {"I": "1", "II": "2", "III": "3", "IV": "4", "V": "5", "VI": "6", "VII": "7"}
NUMBER_WORDS = {"none": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}


def words(text):
    return len(re.findall(r"\w+", text or ""))


def card_words(card):
    return sum(words(" ".join(card[f]) if isinstance(card.get(f), list) else card.get(f, "")) for f in TEXT_FIELDS)


def norm_label(label):
    s = str(label).strip()
    s = re.sub(r"(?i)^(statement|pair|assumption|conclusion)[\s-]*", "", s).strip(" .()")
    s = re.sub(r"^([A-Za-z])\s*[-–]\s*(\d+)$", r"\1-\2", s)  # a match-list pair such as "B-4"
    return ROMAN.get(s.upper(), s.upper())


MATCH_PAIR = re.compile(r"\b([A-Z])\s*[-–]\s*(\d+)\b")


def match_code(options):
    """For match-the-list codes ("A-3, B-2, C-4, D-1"): each option's set of pairs, else None."""
    out = {}
    for k, v in options.items():
        pairs = MATCH_PAIR.findall(v)
        if not pairs or MATCH_PAIR.sub("", v).strip(" ,;") != "":
            return None
        out[k] = {f"{a}-{b}" for a, b in pairs}
    return out


MOCKS = DATA / "mock-papers"
TRUTH_LINE = re.compile(r"\*\*(?:Statement[\s-]*|Pair\s+)?(\d+|I{1,3}|IV)\b[^*\n]{0,40}?\b(?:is|are)\s+"
                        r"(not correctly matched|incorrectly matched|correctly matched|not correct|incorrect|correct)\b", re.I)


def mock_statements(q):
    """A mock question stores no statement truths, but its explanation says "**1 is correct.**", "**Pair 2 is not
    correctly matched.**", "**Statement II is correct.**". Read those, only when every statement is covered, so the
    replay can hold a card to them as it does to the bank's stored truths."""
    if q["format"] == "direct":
        return None
    said = {}
    for m in TRUTH_LINE.finditer(q.get("explanation", "")):
        lab = norm_label(m.group(1))
        truth = not re.search(r"not|incorrect", m.group(2), re.I)
        if said.get(lab, truth) != truth:
            return None  # the explanation reads both ways: leave it to the checker
        said[lab] = truth
    if q["format"] == SR_FORMAT:
        labels = sorted({norm_label(x) for x in re.findall(r"Statement[\s-]*(III|II|I)\b", q["stem"])})
        text = {}
    else:
        rows = re.findall(r"(?m)^\s*(?:\|\s*)?(\d+|I{1,3}|IV)\.\s+(.*)$", q["stem"])
        labels = [norm_label(l) for l, _ in rows]
        text = {norm_label(l): t.replace("|", " ").strip() for l, t in rows}
    if not labels or any(l not in said for l in labels):
        return None
    return {"items": [{"label": l, "text": text.get(l, ""), "truth": said[l], "why": "as the explanation says"}
                      for l in labels]}


def load_mocks(bank):
    """Add the mock papers' questions (data/mock-papers/mock-<year>[-...].json) to the bank, shaped like UPSC
    questions: paper, year, answerStatus, and `mock` (the paper, e.g. mock-2027-csat) and `set` (the mock pair a run
    covers, e.g. mock-2027 = mock-2027 + mock-2027-csat; mock-2027-2 = mock-2027-2 + mock-2027-csat-2)."""
    for path in sorted(MOCKS.glob("mock-*.json")):
        if not re.fullmatch(r"mock-\d{4}(-[a-z0-9]+)*", path.stem):
            continue
        d = json.loads(path.read_text(encoding="utf-8"))
        paper = "csat" if d.get("paper") == "csat" else "gs"
        for p in d.get("passages") or []:
            bank["passages"][p["id"]] = p
        for q in d["questions"]:
            q = dict(q, paper=paper, year=d["examYear"], mock=d["mock"], set=d["mock"].replace("-csat", ""),
                     answerStatus="final")
            st = mock_statements(q)
            if st:
                q["statements"] = st
            bank["questions"].append(q)


def load_bank():
    bank = json.loads((ROOT / "public" / "data" / "bank.json").read_text(encoding="utf-8"))
    load_mocks(bank)
    return bank, {q["id"]: q for q in bank["questions"]}


def paper_key(q):
    """The file a question's card goes in: 2025-gs, or the mock paper (mock-2027-csat)."""
    return q["mock"] if q.get("mock") else f"{q['year']}-{q['paper']}"


def card_path(key):
    """Accepted cards: data/quick-solve/<year>-<paper>.json; a mock paper's in data/mock-papers/quick-solve/."""
    return (MOCKS / "quick-solve" if key.startswith("mock-") else DATA / "quick-solve") / f"{key}.json"


def set_of(key):
    """The working folder (work/quick-solve/<set>/) a paper's cards came from: the year, or the mock set."""
    return key.replace("-csat", "") if key.startswith("mock-") else key.split("-")[0]


def load_moves():
    data = json.loads((DATA / "solve-moves.json").read_text(encoding="utf-8"))
    return {m["id"]: m for m in data["moves"]}


ALL = "*all*"


def option_labels(text):
    """Statement labels named in a code option such as "1, 2 and 3 only", "Both I and II", "Neither 1 nor 2",
    "P and R only"; "All the three" names every statement (ALL)."""
    t = text.strip()
    if re.match(r"(?i)^\s*(neither|none)\b", t):
        return set()
    if re.match(r"(?i)^\s*all\b", t):
        return {ALL}
    # labels: numbers, roman numerals, letters (P, Q), or ordered letter pairs such as "SP" (2024-csat-074)
    return {norm_label(x) for x in re.findall(r"\b(\d+|I{1,3}|IV|VI{0,3}|V|[A-HJ-UW-Z]{1,2})\b", t)}


def stem_labels(stem):
    found = re.findall(r"(?m)^\s*(?:\|\s*)?(\d+|I{1,3}|IV|VI{0,3}|V|[A-HJ-UW-Z])\.\s", stem)
    return [norm_label(x) for x in found]


NEGATIVE_ASK = re.compile(r"\bnot\b[^.?\n]{0,60}\b(correct|valid|true|right|follow|reflect|support|infer)|\bincorrect\b"
                          r"|\binvalid\b"
                          r"|\bnot\b\W{0,4}(do|be)\b"
                          r"|\bcannot\b[^.?\n]{0,30}\b(drawn|inferred|follow|concluded|assumed)\b", re.I)  # 2019-csat-032  # "which would it not do?" (2020-gs-057)


def negative_ask(stem):
    """A "which is NOT correct" question: the asking line before the numbered statements says so."""
    parts = re.split(r"(?m)^\s*(?:\|\s*)?(?:\d+|I{1,3}|IV|V)\.\s", stem)
    lines = [x for x in parts[0].replace("*", "").split("\n") if x.strip()]
    if lines and NEGATIVE_ASK.search(lines[-1]):
        return True
    # the asking line can come after the statements ("Which of the above statements are not correct?", 2022-csat-008):
    # the last line of the stem, when it is not itself a statement
    if len(parts) > 1:
        tail = [x for x in parts[-1].replace("*", "").split("\n") if x.strip()]
        return len(tail) > 1 and bool(NEGATIVE_ASK.search(tail[-1]))
    return False


def sr_implies(options):
    """Statement-I/II options in the usual two-statement form, as truths of 1, 2 and 'because'."""
    out = {}
    for k, v in options.items():
        t = re.sub(r"\s+", " ", v.lower().replace("*", "")).replace("statement-", "statement ")
        if re.search(r"statement (iii|3)\b", t):
            return None  # the three-statement form: left to the checker
        t = re.sub(r"statement (ii|2)\b", "statement2", t)
        t = re.sub(r"statement (i|1)\b", "statement1", t)
        if re.search(r"statement1 is correct,? but statement2 is (incorrect|not correct)", t):
            out[k] = {"1": True, "2": False}
        elif re.search(r"statement1 is (incorrect|not correct),? but statement2 is correct", t):
            out[k] = {"1": False, "2": True}
        elif "both" in t and re.search(r"explain|explanation", t) and re.search(r"statement2 (is|does|explains|is not)", t):
            out[k] = {"1": True, "2": True, "BECAUSE": not re.search(r"\bnot\b", t)}
        else:
            return None
    return out


def conclusion_options(options, labels):
    """The 2026 "which conclusion is correct" form: "There are two correct statements, that include statement 2",
    "... that are statements 1 and 3", "There is no correct statement". Each option becomes a test on a full
    true/false assignment of the statements; None if an option cannot be read."""
    words = dict(NUMBER_WORDS, no=0)
    tests = {}
    for k, v in options.items():
        t = v.lower()
        if re.match(r"\s*all\b", t):
            count = len(labels)
        else:
            m = re.search(r"\b(no|none|one|two|three|four|five|six|\d+)\b", t)
            if not m:
                return None
            count = int(m.group(1)) if m.group(1).isdigit() else words[m.group(1)]
        tail = re.search(r"statements?\s+(\d[\d,\sand]*)", t)
        named = set(re.findall(r"\d+", tail.group(1))) if tail else set()
        exact = bool(named) and not re.search(r"\binclud", t)
        tests[k] = (count, named, exact)
    return tests


def conclusion_holds(test, truths):
    count, named, exact = test
    true_set = {l for l, t in truths.items() if t}
    if len(true_set) != count:
        return False
    return true_set == named if exact else named <= true_set


def implies_for(q):
    """(kind, implies, labels) for the replay, or (kind, None, labels) when the options cannot be read."""
    fmt = q["format"]
    st = q.get("statements")
    labels = [norm_label(i["label"]) for i in st["items"]] if st else stem_labels(q["stem"])
    if fmt == SR_FORMAT and not st:
        labels = sorted({norm_label(x) for x in re.findall(r"Statement[\s-]*(III|II|I|3|2|1)\b", q["stem"])})
    if fmt in HOW_MANY_FORMATS and any(re.search(r"(?i)\bstatements?\s+\d", v) for v in q["options"].values()):
        conds = conclusion_options(q["options"], labels)
        return ("conclusion", conds, labels) if conds else ("count", None, labels)
    if fmt in HOW_MANY_FORMATS:
        counts = {}
        for k, v in q["options"].items():
            t = v.lower()
            if t.strip().isdigit():  # bare-number options: "1", "2", ...
                counts[k] = int(t.strip())
                continue
            m = re.search(r"\b(none|one|two|three|four|five|six)\b", t)
            if not m:
                return "count", None, labels
            counts[k] = len(labels) if t.strip().startswith("all") else NUMBER_WORDS[m.group(1)]
        return "count", counts, labels
    if fmt == SR_FORMAT:
        imp = sr_implies(q["options"])
        if imp is None:
            return "truth", None, labels
        return "truth", imp, labels
    pairs = match_code(q["options"]) if fmt in CODE_FORMATS else None
    if pairs:
        # a judged pair such as "B-4" is true when it is a right match; an option keeps only if it agrees
        universe = sorted(set().union(*pairs.values()))
        return "truth", {k: {p: p in v for p in universe} for k, v in pairs.items()}, universe
    if st and st.get("implies") and all(isinstance(v, dict) and "count" not in v for v in st["implies"].values()):
        imp = {k: {norm_label(l): t for l, t in v.items()} for k, v in st["implies"].items()}
        return "truth", imp, labels
    imp = {}
    universe = set(labels)
    for k, v in q["options"].items():
        universe |= option_labels(v) - {ALL}
    # an option names the statements it picks: correct ones, or in a "which is NOT correct" question the wrong ones
    negative = negative_ask(q["stem"])
    for k, v in q["options"].items():
        named = option_labels(v)
        if ALL in named:
            named = set(universe)
        imp[k] = {l: (l in named) != negative for l in universe}
    return "truth", imp, sorted(universe) if not labels else labels


def replay(q, card):
    """Errors and warnings from replaying card['judge'] through the options."""
    errors, warnings = [], []
    judge = card.get("judge")
    fmt = q["format"]
    needs_judge = fmt in CODE_FORMATS | HOW_MANY_FORMATS | {SR_FORMAT}
    if not judge:
        if needs_judge and card.get("kind") == "route":
            errors.append("a statement, pair or Statement-I/II question needs its judgements in 'judge'")
        return errors, warnings
    kind, imp, labels = implies_for(q)
    if imp is None:
        warnings.append("options not in a form the script can replay; the checker's reading stands")
        return errors, warnings
    stored = {}
    for item in (q.get("statements") or {}).get("items", []):
        if isinstance(item.get("truth"), bool):
            stored[norm_label(item["label"])] = item["truth"]
    left = sorted(q["options"])
    judged = {}
    for n, step in enumerate(judge, 1):
        label = norm_label(step.get("label", ""))
        truth = step.get("truth")
        if not isinstance(truth, bool):
            errors.append(f"judge step {n}: truth must be true or false")
            continue
        if label in stored and stored[label] != truth:
            errors.append(f"judge step {n}: statement {label} judged {truth}, the bank stores {stored[label]}")
        if label != "BECAUSE" and labels and label not in labels:
            errors.append(f"judge step {n}: no statement {label} in this question (has {', '.join(labels)})")
        if label in judged:
            errors.append(f"judge step {n}: statement {label} judged twice")
        judged[label] = truth
        if kind == "conclusion":
            open_labels = [l for l in labels if l not in judged]
            def possible(test):
                for bits in itertools.product([True, False], repeat=len(open_labels)):
                    if conclusion_holds(test, {**judged, **dict(zip(open_labels, bits))}):
                        return True
                return False
            left = [o for o in sorted(q["options"]) if possible(imp[o])]
        elif kind == "count":
            # "How many pairs are NOT correctly matched?" (2022-gs-070) counts the false ones
            counted = not negative_ask(q["stem"])
            true_so_far = sum(1 for v in judged.values() if v == counted)
            open_ = len(labels) - len(judged)
            left = [o for o in sorted(q["options"]) if true_so_far <= imp[o] <= true_so_far + open_]
        else:
            left = [o for o in sorted(q["options"]) if all(l in imp[o] and imp[o][l] == t for l, t in judged.items())]
        said = sorted(step.get("left") or [])
        if said != left:
            errors.append(f"judge step {n} ({label} {'true' if truth else 'false'}): says {said} left, the codes leave {left}")
    accepted = {q["answer"], *(q.get("alsoAccepted") or [])}
    if card.get("kind") == "route" and (len(left) != 1 or left[0] not in accepted):
        errors.append(f"the judgements end with {left} standing, not the key ({q['answer']})")
    return errors, warnings


def check_card(q, card, moves, explanation_words=None):
    errors, warnings = [], []
    if not isinstance(card, dict):
        return ["not an object"], []
    kind = card.get("kind")
    if kind not in ("route", "recall"):
        errors.append("kind must be 'route' or 'recall'")
    for f in ("start", "needs"):
        if not isinstance(card.get(f), str) or not card[f].strip():
            errors.append(f"'{f}' is missing")
    steps = card.get("steps")
    if not isinstance(steps, list) or not 1 <= len(steps) <= 4 or not all(isinstance(s, str) and s.strip() for s in steps):
        errors.append("'steps' must be 1 to 4 non-empty lines")
        steps = []
    for f in ("watch", "unsure"):
        if f in card and (not isinstance(card[f], str) or not card[f].strip()):
            errors.append(f"'{f}' is empty: leave it out instead")
    mv = card.get("moves")
    if not isinstance(mv, list) or not 1 <= len(mv) <= 2:
        errors.append("'moves' must name one move and at most one more")
    else:
        for m in mv:
            if m not in moves:
                errors.append(f"unknown move '{m}'")
            elif moves[m]["paper"] not in (q["paper"], "both"):
                errors.append(f"move '{m}' is a {moves[m]['paper'].upper()} move, this is a {q['paper'].upper()} question")
    if kind == "recall" and mv and "recall" not in mv:
        errors.append("a recall card names the move 'recall'")
    timed = q["paper"] == "csat" and q["subject"] != "comprehension"
    if timed:
        t = card.get("time")
        if not (t == "second-round" or (isinstance(t, int) and 10 <= t <= 240)):
            errors.append("a CSAT maths, reasoning or data card needs 'time': seconds (10 to 240) or \"second-round\"")
    elif "time" in card:
        errors.append("'time' is only for CSAT maths, reasoning and data questions")
    if q["paper"] == "gs" and not (card.get("unsure") or "").strip():
        warnings.append("every GS card needs an 'unsure' line (If you are not sure)")
    # what a guess is worth: GS 2 marks, a third off (+0.67 between two, +0.22 among three); CSAT 2.5 marks and 0.83
    # off (+0.83 between two, +0.28 among three). December 2026: six CSAT cards had shipped with the GS figure.
    wrong_paper = {"gs": r"\+\s*0?\.(83|28)\b", "csat": r"\+\s*0?\.(67|22)\b"}[q["paper"]]
    if re.search(wrong_paper, card.get("unsure", "") + " " + " ".join(steps)):
        right = "+0.67 between two, +0.22 among three" if q["paper"] == "gs" else "+0.83 between two, +0.28 among three"
        errors.append(f"a guess on this paper is worth {right}")
    text = " ".join([card.get("start", ""), *steps, card.get("needs", ""), card.get("watch", ""), card.get("unsure", "")])
    for pat in FORBIDDEN:
        if re.search(pat, text, re.I):
            errors.append(f"forbidden wording: /{pat}/")
    n = card_words(card)
    limit = max(explanation_words or 0, 45) if explanation_words is not None else 110
    if n < 15:
        errors.append(f"only {n} words")
    if n > min(limit, 110):
        errors.append(f"{n} words; the limit here is {min(limit, 110)} (the explanation has {explanation_words})")
    accepted = {x for x in [q["answer"], *(q.get("alsoAccepted") or [])] if x}
    if steps:
        named = re.findall(r"\(([a-d])\)", steps[-1])
        if not named or named[-1] not in accepted:
            errors.append(f"the last step must end on the key, written ({q['answer']})")
    if "basis" in card:
        b = card["basis"]
        if not isinstance(b, list) or not all(isinstance(x, dict) and x.get("fact") and x.get("source") for x in b):
            errors.append("'basis' is a list of {fact, source}")
    e, w = replay(q, card)
    return errors + e, warnings + w


def check_items(items, byid, moves, label):
    bad = 0
    warned = 0
    for qid, card in items.items():
        q = byid.get(qid)
        if not q:
            print(f"  ✗ {label} {qid}: no such question")
            bad += 1
            continue
        if q["answerStatus"] == "dropped" or not q["answer"]:
            print(f"  ✗ {qid}: dropped or unanswered questions get no quick solve")
            bad += 1
            continue
        errs, warns = check_card(q, card, moves, words(q.get("explanation", "")))
        for e in errs:
            print(f"  ✗ {qid}: {e}")
        for w in warns:
            print(f"  ! {qid}: {w}")
        bad += bool(errs)
        warned += bool(warns)
    return bad, warned


def main():
    args = sys.argv[1:]
    bank, byid = load_bank()
    moves = load_moves()
    failed = 0
    if args and args[0] == "--file":
        for path in args[1:]:
            data = json.loads(Path(path).read_text(encoding="utf-8"))
            items = data.get("items", {})
            bad, warned = check_items(items, byid, moves, path)
            print(f"{path}: {len(items)} cards, {bad} failing, {warned} with warnings")
            failed += bad
        sys.exit(1 if failed else 0)
    keys = args or sorted(p.stem for d in (DATA / "quick-solve", MOCKS / "quick-solve") for p in d.glob("*.json"))
    prefix = {}  # a mock paper's question ids: mk-2027b-csat-001, not <key>-001
    for q in bank["questions"]:
        prefix.setdefault(paper_key(q), q["id"].rsplit("-", 1)[0])
    for key in keys:
        path = card_path(key)
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("key") != key:
            print(f"{key}: the file's key is {data.get('key')}")
            failed += 1
        items = {}
        for num, card in data["items"].items():
            if card.get("status") != "checked":
                print(f"  ✗ {key} Q{num}: status {card.get('status')!r}; only 'checked' ships")
                failed += 1
            items[f"{prefix.get(key, key)}-{int(num):03d}"] = {k: v for k, v in card.items() if k not in ("status",)}
        bad, warned = check_items(items, byid, moves, key)
        failed += bad
        # every question has a checked card or a logged reason for having none
        none_path = WORK / set_of(key) / "none.json"
        none = json.loads(none_path.read_text(encoding="utf-8")).get(key, {}) if none_path.exists() else {}
        qs = [q for q in bank["questions"] if paper_key(q) == key]
        missing = [q["number"] for q in qs if str(q["number"]) not in data["items"] and str(q["number"]) not in none]
        both = [n for n in data["items"] if n in none]
        if missing:
            print(f"  ✗ {key}: no card and no logged reason for Q{', Q'.join(map(str, missing))}")
            failed += 1
        if both:
            print(f"  ✗ {key}: both a card and a 'none' reason for Q{', Q'.join(both)}")
            failed += 1
        recall = sum(1 for c in data["items"].values() if c.get("kind") == "recall")
        avg = sum(card_words(c) for c in data["items"].values()) / max(1, len(data["items"]))
        print(f"{key}: {len(data['items'])} cards ({recall} pure recall), {len(none)} without, avg {avg:.0f} words,"
              f" {bad} failing, {warned} with warnings")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()

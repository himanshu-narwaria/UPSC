"""Split GS statement and pair questions into single statements, each with its truth and a one-line reason.

Truth comes from two independent places and must agree where both exist:
  - the answer key: for coded questions ("1 and 3 only") and Statement-I/II questions the keyed option
    says exactly which items are correct (inverted when the question asks which are NOT correct);
  - the explanation: its per-item verdict ("**2. Incorrect.**", "- **Pair 1 is correct.**", ...).
For "how many" questions only the explanation names the items, and the keyed count must match it.
A question where the two disagree, or where either cannot be read, is left out rather than guessed.

Writes  data/statements.json        {qid: {kind, polarity, lead, items: [{label, text, truth, why}], source, disputed}}
        pipeline/work/statements-report.json   every question left out, and why
Overrides in data/statements-overrides.json win over both. Each is "exclude", or an object with any of:
  {label: true|false}            the truth of one item
  "polarity": "positive"|"negative"   when the "not / cannot" test misreads the question
                                      (e.g. "which animals cannot be hunted" asks for the TRUE items)
  "why": {label: "reason"}       a reason the explanation does not give in a readable form

Usage: python build_statements.py
"""
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"

ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7}
LABEL = r"(?:\d{1,2}|VII|VI|IV|V|III|II|I)"
WORDNUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "none": 0}


def norm_label(s):
    s = s.strip().rstrip(".")
    return str(ROMAN[s]) if s in ROMAN else s


def plain(md):
    return re.sub(r"[*_`]", "", md or "").strip()


# ---------------------------------------------------------------- stem
def split_stem(stem):
    """-> (lead, items [(label, text)], closing, shape) or None."""
    lines = stem.split("\n")
    sr = list(re.finditer(r"\*\*\s*Statement[\s-]*(I{1,3}|1|2|3)\s*:?\s*\*\*\s*:?\s*\n?(.+?)(?=\n\s*\n|\Z)", stem, re.S))
    if len(sr) >= 2:
        items = [(norm_label(m.group(1)), plain(m.group(2).replace("  \n", " ").replace("\n", " "))) for m in sr]
        return stem[: sr[0].start()].strip(), items, stem[sr[-1].end():].strip(), "statement-reason"
    items, first, last = [], None, None
    for i, line in enumerate(lines):
        t = line.strip()
        found = None
        if t.startswith("|"):
            cells = [c.strip() for c in t.strip("|").split("|")]
            if cells and re.fullmatch(LABEL + r"\.?", cells[0]):
                found = (norm_label(cells[0]), " – ".join(plain(c) for c in cells[1:] if c.strip()))
        else:
            mm = re.match(r"^(" + LABEL + r")\.\s+(.+)$", t)
            if mm:
                found = (norm_label(mm.group(1)), plain(mm.group(2)))
        if found:
            items.append(found)
            first = i if first is None else first
            last = i
    if len(items) < 2:
        return None
    if [l for l, _ in items] != [str(n) for n in range(1, len(items) + 1)]:
        return None
    lead = "\n".join(l for l in lines[:first] if not l.strip().startswith("|")).strip()
    closing = "\n".join(lines[last + 1:]).strip()
    return lead, items, closing, "list"


NEGATIVE_QUESTION = re.compile(
    r"\b(not correct|incorrect|not correctly|wrong|not true|false|not valid|cannot|is not|are not|does not|do not)\b"
)


def negative(closing, lead=""):
    """Does the question ask for the items that are NOT correct? Its question sentence can sit below or above the list."""
    sentences = re.split(r"(?<=[.?:])\s+", plain(lead))
    question = " ".join(x for x in sentences if re.search(r"\?|which|how many|select", x, re.I))
    return bool(NEGATIVE_QUESTION.search((plain(closing) + " " + question).lower()))


# ---------------------------------------------------------------- options
def option_set(text, labels):
    """Code option -> set of labels it names, or None if it is not a plain code."""
    t = plain(text)
    tl = t.lower()
    if re.fullmatch(r"none of the above.*|none", tl):
        return set()
    if tl.startswith("all of the above"):
        return set(labels)
    if re.fullmatch(r"neither\s+" + LABEL + r"\s+nor\s+" + LABEL + r"(?:\s+nor\s+" + LABEL + r")?", t, re.I):
        return set()
    t2 = re.sub(r"^both\s+", "", t, flags=re.I)
    t2 = re.sub(r"\s+only$", "", t2, flags=re.I)
    out = set()
    for part in re.split(r"\s*,\s*|\s+and\s+", t2):
        part = part.strip()
        if not re.fullmatch(LABEL, part):
            return None
        out.add(norm_label(part))
    return out if out <= set(labels) else None


def option_count(text, n):
    tl = plain(text).lower()
    if tl.startswith("none"):
        return 0
    if re.match(r"all\b", tl):
        return n
    m = re.match(r"only\s+(one|two|three|four|five|six)", tl)
    return WORDNUM[m.group(1)] if m else None


def option_sr(text):
    """Statement-I/II option -> (truth I, truth II) or None."""
    t = plain(text).lower()
    if t.startswith("both"):
        return (True, True)
    m = re.match(r"statement[\s-]*(?:i|1)\s+is\s+(not correct|incorrect|correct)", t)
    if m:
        first = m.group(1) == "correct"
        return (first, not first)
    return None


# ---------------------------------------------------------------- explanation
NEG_WORDS = re.compile(r"\b(not|no|incorrect(?:ly)?|wrong(?:ly)?|false|invalid|cannot|mismatch(?:ed)?|unsupported)\b")
# a verdict phrase must say something like this; a bare name in bold ("**Groundnut**") is not a verdict
POS_WORDS = re.compile(
    r"\b(correct(?:ly)?|true|yes|valid|right|supports?|applies|apply|accepted|covered|feature|matched|fits?|"
    r"exclusive|included|holds?|is|are|was|were|can|does|do|has|have|used|found|member|eligible|allowed|required|qualifies)\b"
)
LABEL_PREFIX = re.compile(r"^(?:statement|pair|row|item)?[\s-]*" + LABEL + r"\b[.:]?\s*(?:is\s+|are\s+)?", re.I)
LEADING_VERDICT = re.compile(r"^[:.,;]?\s*(?:(?:correct|incorrect|wrong|true|false|yes|no|valid|not valid|not correct)\s*[.:]\s*)?", re.I)


def verdict_of(phrase):
    """True / False / None for a short verdict phrase such as 'Correct', 'not exclusive', 'yes', 'is wrong'."""
    p = phrase.strip().strip(".:;,").lower()
    if not p or len(p) > 45:
        return None
    if NEG_WORDS.search(p):
        return False
    return True if POS_WORDS.search(p) else None


def explanation_verdicts(expl, labels, kind=None):
    """label -> (truth, reason) from the explanation's per-item lines; only labels it states clearly."""
    out = {}
    body = (expl or "").split("**Disputed:**")[0]
    for line in body.split("\n"):
        t = line.strip()
        if not t:
            continue
        m = re.match(r"^(\d{1,2})\.\s+(.*)$", t)  # numbered list item: its number is the label
        if m:
            lab, rest = m.group(1), m.group(2)
        else:
            m = re.match(r"^[-*]\s+(.*)$", t)
            if not m:
                continue
            rest = m.group(1)
            mm = re.match(r"^\*\*\s*(?:Statement|Pair|Row|Item)?[\s-]*(" + LABEL + r")\b", rest)
            if not mm:
                continue
            lab = norm_label(mm.group(1))
        if lab not in labels:
            continue
        bold = re.match(r"^\*\*(.+?)\*\*\s*(.*)$", rest)
        if not bold:
            continue
        head, after = plain(bold.group(1)), bold.group(2)
        # the verdict: after the last colon in the bold head, else the head minus its label,
        # else the first words just after the bold head ("**I.** Wrong. ...")
        if ":" in head and head.rsplit(":", 1)[1].strip(" ."):
            phrase = head.rsplit(":", 1)[1]
        else:
            phrase = LABEL_PREFIX.sub("", head.rstrip(":").strip(), count=1)
            if not phrase.strip(" .:"):
                first = re.match(r"^[:.]?\s*([^.]{1,40})\.", plain(after))
                phrase = first.group(1) if first else ""
        truth = verdict_of(phrase)
        if truth is None or lab in out:
            continue
        why = LEADING_VERDICT.sub("", after, count=1).strip().lstrip(",;: ").strip()
        # a scrap such as ", under the Act." or "under these regulations as framed in 2011." is no reason at all
        if why and (why[0].islower() or len(why.split()) < 4):
            why = ""
        out[lab] = (truth, why)
    return out


def table_columns(stem):
    """The two column headings of a match-the-pair table ("Community ... | In the affairs of"), so a single
    pair shown alone in the drill still says what is being matched with what."""
    for line in stem.split("\n"):
        t = line.strip()
        if not t.startswith("|") or re.match(r"^\|[\s|:-]+\|$", t):
            continue
        cells = [plain(c).strip() for c in t.strip("|").split("|")]
        named = [c for c in cells if c and not re.match(r"^(s\.?\s*no\.?|sl\.?\s*no\.?|no\.?|#)$", c, re.I)]
        # the first table row is the header; a row starting with a number is already data
        if re.match(r"^\d", cells[0] if cells else ""):
            return None
        return named if len(named) in (2, 3) else None
    return None


def explanation_reasons(expl, items, truth):
    """Second pass, for items still without a reason: label -> reason from per-item lines that give no
    verdict word the first pass can read ("**1. Gharial: protected.** A critically endangered ...",
    "**Undernourishment**: share of the population ..."). The truth already comes from the key; a line
    whose wording clearly says the opposite is never used."""
    out = {}
    body = (expl or "").split("**Disputed:**")[0]
    by_text = {re.sub(r"\W+", " ", plain(text)).strip().lower(): lab for lab, text in items}
    labels = {lab for lab, _ in items}
    for line in body.split("\n"):
        t = line.strip()
        m = re.match(r"^(?:(\d{1,2})\.\s+|[-*]\s+)(.*)$", t)
        if not m:
            continue
        lab, rest = m.group(1), m.group(2)
        bold = re.match(r"^\*\*(.+?)\*\*\s*(.*)$", rest)
        if not bold:
            continue
        head, after = plain(bold.group(1)).strip(), bold.group(2)
        named = None
        if lab is None:
            mm = re.match(r"^(?:Statement|Pair|Row|Item)?[\s-]*(" + LABEL + r")\b[.:)]?", head)
            if mm and norm_label(mm.group(1)) in labels:
                lab = norm_label(mm.group(1))
            else:
                # a line headed by the item itself: "**Undernourishment**: ..."
                named = head.split(":")[0].strip()
                lab = by_text.get(re.sub(r"\W+", " ", named).strip().lower())
        if lab not in labels or lab in out:
            continue
        # what the head says after its label or name ("protected", "not associated"), kept as the opening
        phrase = head.rsplit(":", 1)[1].strip(" .") if ":" in head else ""
        said = verdict_of(phrase) if phrase else None
        if said is not None and said != truth[lab]:
            continue
        why = plain(after).strip().lstrip(":;,. ").strip()
        if said is None and why:
            said = verdict_of(why.split(".")[0])
            if said is not None and said != truth[lab]:
                continue
        why = re.sub(r"^and \d{1,2}[.:]\s*", "", why).rstrip(";, ")
        if named is None:
            # a numbered line: a short item ("Cassava") can name itself
            text = dict(items)[lab]
            if len(plain(text).split()) <= 5:
                named = plain(text).strip()
        # a scrap that starts mid-sentence and is too short to explain anything
        if len(why.split()) < 4 or re.match(r"^(under|as|in|for|by|with|and|but|which|from|of|to|so|or)\b", why):
            continue
        if why.startswith("="):
            # "= revenue expenditure − revenue receipts = ..." under "Revenue deficit is ₹20,000 crores."
            why = plain(dict(items)[lab]).split(" is ")[0].strip() + " " + why
        if re.match(r"^(is|are|was|were|has|have)\b", why):
            # "Is allowed as a starch-containing material" under "**Cassava**": name the item
            why = (named + " " if named else "It ") + why[0].lower() + why[1:]
        why = why[0].upper() + why[1:]
        if (
            phrase
            and len(phrase.split()) <= 4
            and not re.match(r"^(correct|incorrect|true|false|right|wrong)$", phrase, re.I)
            # "His." or "and 5" says nothing on its own
            and not re.match(r"^(his|her|its|their|and\b|\d)", phrase, re.I)
        ):
            why = phrase[0].upper() + phrase[1:] + ". " + why
        out[lab] = why
    return out


BOILERPLATE = re.compile(r"select the (?:correct )?answer using the codes? given below[.:]?", re.I)


def question_sentence(closing, lead):
    """The sentence that asks the question, without the 'Select the correct answer using the code' line."""
    text = BOILERPLATE.sub("", plain(closing)).strip()
    if not text:
        sentences = re.split(r"(?<=[.?:])\s+", plain(lead))
        asks = [x for x in sentences if "?" in x]
        text = asks[-1] if asks else ""
    return re.sub(r"\s+", " ", text).strip()


def implications(q, labels, shape, fmt, neg):
    """What each option says about the items, so the app can rule options out as the student marks items.
    Coded and Statement-I/II options: {label: true|false}. "How many" options: {"count": n}."""
    out = {}
    for letter, text in q["options"].items():
        if shape == "statement-reason":
            sr = option_sr(text)
            if sr is not None:
                out[letter] = {labels[0]: sr[0], labels[1]: sr[1]}
        elif fmt in ("statements-code", "pairs-code"):
            chosen = option_set(text, labels)
            if chosen is not None:
                out[letter] = {l: ((l in chosen) != neg) for l in labels}
        else:
            n = option_count(text, len(labels))
            if n is not None:
                out[letter] = {"count": n}
    return out


# ---------------------------------------------------------------- main
def main():
    bank = json.loads((ROOT.parent / "public" / "data" / "bank.json").read_text(encoding="utf-8"))
    over_path = DATA / "statements-overrides.json"
    overrides = json.loads(over_path.read_text(encoding="utf-8")) if over_path.exists() else {}
    out, report = {}, {}
    stats = Counter()
    for q in bank["questions"]:
        fmt = q["format"]
        if q["paper"] != "gs" or fmt == "direct":
            continue
        qid = q["id"]
        stats["candidates"] += 1

        def skip(reason):
            report[qid] = reason
            stats["skip: " + reason.split(" on ")[0]] += 1

        if overrides.get(qid) == "exclude":
            skip("excluded by override")
            continue
        if q["answer"] is None or q["answerStatus"] == "dropped":
            skip("dropped by UPSC")
            continue
        if q.get("passageId") or "![" in q["stem"]:
            skip("has a passage or figure")
            continue
        sp = split_stem(q["stem"])
        if not sp:
            skip("could not split the statements")
            continue
        lead, items, closing, shape = sp
        labels = [l for l, _ in items]
        neg = negative(closing, lead) if shape == "list" else False
        manual = overrides.get(qid)
        if isinstance(manual, dict) and manual.get("polarity") in ("positive", "negative"):
            neg = manual["polarity"] == "negative"
        expl = explanation_verdicts(q.get("explanation"), set(labels))

        key_truth = None
        if shape == "statement-reason":
            if len(items) != 2:
                skip("statement-reason without two statements")
                continue
            sr = option_sr(q["options"][q["answer"]])
            if sr is None:
                skip("could not read the statement-reason option")
                continue
            key_truth = {labels[0]: sr[0], labels[1]: sr[1]}
        elif fmt in ("statements-code", "pairs-code"):
            chosen = option_set(q["options"][q["answer"]], labels)
            if chosen is None or not all(option_set(v, labels) is not None for v in q["options"].values()):
                skip("options are not plain codes")
                continue
            key_truth = {l: ((l in chosen) != neg) for l in labels}
        elif fmt in ("statements-how-many", "pairs-how-many"):
            if neg:
                skip("negative how-many question")
                continue
            count = option_count(q["options"][q["answer"]], len(items))
            if count is None or not all(option_count(v, len(items)) is not None for v in q["options"].values()):
                skip("options are not plain counts")
                continue
            if set(expl) != set(labels):
                skip("explanation does not rule on every item")
                continue
            if sum(1 for l in labels if expl[l][0]) != count:
                skip("explanation verdicts disagree with the keyed count")
                continue
        else:
            skip("unsupported shape for " + fmt)
            continue

        source = "answer" if key_truth else "explanation"
        if key_truth:
            spoken = [l for l in labels if l in expl]
            clash = [l for l in spoken if expl[l][0] != key_truth[l]]
            if clash:
                skip("explanation contradicts the key on " + ",".join(clash))
                continue
            if spoken:
                source = "both"
            truth = key_truth
        else:
            truth = {l: expl[l][0] for l in labels}
        why_over = {}
        if isinstance(manual, dict):
            labelled = {k: bool(v) for k, v in manual.items() if k in labels}
            if labelled:
                truth.update(labelled)
                source = "override"
            why_over = manual.get("why") or {}
        missing = [(l, text) for l, text in items if not why_over.get(l) and not (l in expl and expl[l][1])]
        if missing:
            found = explanation_reasons(q.get("explanation"), missing, truth)
            why_over = {**found, **why_over}
            stats["reasons from the second pass"] += len(found)

        entry = {
            "kind": "pairs" if fmt.startswith("pairs") else ("sr" if shape == "statement-reason" else "statements"),
            "polarity": "negative" if neg else "positive",
            "lead": plain(lead),
            "ask": question_sentence(closing, lead),
            "items": [
                {"label": l, "text": text, "truth": truth[l], "why": why_over.get(l) or (expl[l][1] if l in expl else "")}
                for l, text in items
            ],
            "source": source,
            "implies": implications(q, labels, shape, fmt, neg),
        }
        if "**Disputed:**" in (q.get("explanation") or ""):
            entry["disputed"] = True
        cols = table_columns(q["stem"]) if fmt.startswith("pairs") else None
        if cols:
            entry["columns"] = cols
        out[qid] = entry
        stats["kept"] += 1
        stats["source: " + source] += 1
        stats["statements"] += len(items)

    (DATA / "statements.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    (ROOT / "work" / "statements-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for k, v in sorted(stats.items()):
        print(f"{k:55} {v}")


if __name__ == "__main__":
    main()

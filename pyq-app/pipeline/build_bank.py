"""Assemble the app's question bank from the pipeline's data files.

Reads   data/taxonomy.json, data/papers/, data/answers/, data/classification/, data/explanations/,
        data/statements.json, data/concepts.json, data/quick-solve/, data/solve-moves.json
Writes  public/data/bank.json (everything; tests and the other pipeline scripts read this) and the two scripts
        the app loads: bank.js (what the first screen needs) and bank-more.js (explanations, Quick solve cards and the long
        concept notes, fetched once the first screen is up); public/figures/, public/pages/<key>/pNN.webp

Usage: python build_bank.py [--strict] [--no-pages]
  --strict    fail if any question lacks an answer or a valid classification
  --no-pages  skip converting page images (faster while developing)
"""
import json
import re
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
APP = ROOT.parent
DATA = APP / "data"
PUBLIC = APP / "public"
STATUSES = {"official", "provisional", "cross-checked", "single-source", "unverified", "dropped"}
PAGE_W = 1100


HEADING = re.compile(r"^(\*{1,3}[A-Z][^*\n]{0,40}:\*{1,3})[ \t]*\n(?!\n)", re.M)


def norm(text):
    """A bold label line such as 'Statement-I:' or 'Question:' followed by a single newline gets a hard line break."""
    return HEADING.sub(lambda m: m.group(1) + "  \n", text or "")


def load(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def split(bank):
    """Cut the bank in two so a phone on a weak connection reaches the first screen sooner.

    The first part (bank.js) keeps everything needed to choose, show and mark questions. The second part
    (bank-more.js) is the reading that only matters once a question is answered or a concept is opened:
    explanations, the reason given for each statement, each concept's two notes and each theme's summary.
    The app puts them back onto the same objects when the second file arrives (src/lib/bankMore.ts), and
    src/lib/bankMore.test.ts checks that the two parts add up to bank.json exactly.
    """
    more = {"builtAt": bank["builtAt"], "explanations": {}, "why": {}, "concepts": {}, "themes": {}, "quick": {}}
    questions = []
    for q in bank["questions"]:
        q = dict(q)
        if "explanation" in q:
            more["explanations"][q["id"]] = q.pop("explanation")
        if "quick" in q:
            more["quick"][q["id"]] = q.pop("quick")
        st = q.get("statements")
        if st:
            more["why"][q["id"]] = [item["why"] for item in st["items"]]
            q["statements"] = {**st, "items": [{k: v for k, v in item.items() if k != "why"} for item in st["items"]]}
        questions.append(q)
    themes = []
    for t in bank["concepts"]:
        more["themes"][t["id"]] = t["summary"]
        concepts = []
        for c in t["concepts"]:
            if c["id"] in more["concepts"]:
                raise SystemExit(f"concepts: the id {c['id']} is used twice, so its notes cannot be split out")
            more["concepts"][c["id"]] = [c["core"], c["twist"]]
            concepts.append({k: v for k, v in c.items() if k not in ("core", "twist")})
        themes.append({**{k: v for k, v in t.items() if k != "summary"}, "concepts": concepts})
    return {**bank, "lean": True, "questions": questions, "concepts": themes}, more


def as_script(name, value):
    """The value as a script that sets window.<name>: a script tag loads where fetch cannot (file://)."""
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    # U+2028/2029 are legal in JSON but end a line in older JavaScript engines
    return f"window.{name}=" + text.replace(chr(0x2028), "\\u2028").replace(chr(0x2029), "\\u2029") + ";\n"


def main():
    strict = "--strict" in sys.argv
    do_pages = "--no-pages" not in sys.argv
    taxonomy = load(DATA / "taxonomy.json")
    topics = {s["id"]: ({t["id"] for t in s["topics"]}, s["paper"]) for s in taxonomy["subjects"]}
    formats = {f["id"] for f in taxonomy["formats"]}
    problems = []

    # single statements split out by build_statements.py (which reads the bank this script writes, so
    # after changing answers or explanations run: build_bank, build_statements, build_bank)
    statements = load(DATA / "statements.json", {}) or {}
    papers, passages, questions = [], {}, []
    for path in sorted((DATA / "papers").glob("*.json")):
        p = load(path)
        key = p["key"]
        ans = load(DATA / "answers" / f"{key}.json", {}) or {}
        cls = (load(DATA / "classification" / f"{key}.json", {}) or {}).get("items", {})
        exp = (load(DATA / "explanations" / f"{key}.json", {}) or {}).get("items", {})
        # Quick solve cards (pipeline/QUICK-SOLVE-SPEC.md): only checked ones ship; judge and basis stay in data/
        quick = (load(DATA / "quick-solve" / f"{key}.json", {}) or {}).get("items", {})
        papers.append({
            "key": key, "year": p["year"], "paper": p["paper"], "series": p["series"],
            "bookletCode": p.get("bookletCode", ""), "questionCount": len(p["questions"]),
            "answerSources": [
                {k: s[k] for k in ("name", "url", "kind") if s.get(k)} for s in ans.get("sources", [])
            ],
        })
        for ps in p["passages"]:
            passages[ps["id"]] = {
                "id": ps["id"], "directions": ps.get("directions", ""),
                "label": ps.get("label", ""), "text": norm(ps.get("text", "")),
            }
        for q in p["questions"]:
            n = str(q["number"])
            a = ans.get("answers", {}).get(n)
            c = cls.get(n, {})
            out = {
                "id": q["id"], "year": p["year"], "paper": p["paper"], "number": q["number"],
                "page": q["page"], "passageId": q.get("passageId"),
                "stem": norm(q["stem"]), "options": q["options"],
            }
            if a is None:
                out["answer"], out["answerStatus"] = None, "missing"
                problems.append(f"{q['id']}: no answer")
            else:
                status = a.get("status")
                answer = a.get("answer")
                if status not in STATUSES:
                    problems.append(f"{q['id']}: bad answer status {status!r}")
                if status != "dropped" and answer not in ("a", "b", "c", "d"):
                    problems.append(f"{q['id']}: bad answer {answer!r}")
                out["answer"] = answer if answer in ("a", "b", "c", "d") else None
                out["answerStatus"] = status
                alt = [x for x in a.get("alt") or [] if x in ("a", "b", "c", "d") and x != answer]
                if alt:
                    out["alsoAccepted"] = alt
                if a.get("note"):
                    out["answerNote"] = a["note"]
            subject, topic, fmt = c.get("subject"), c.get("topic"), c.get("format")
            if subject not in topics or topic not in topics[subject][0] or topics[subject][1] != p["paper"]:
                problems.append(f"{q['id']}: bad classification {subject!r}/{topic!r}")
                subject, topic = subject or "unclassified", topic or "unclassified"
            if fmt not in formats:
                problems.append(f"{q['id']}: bad format {fmt!r}")
                fmt = fmt or "direct"
            out.update(subject=subject, topic=topic, format=fmt)
            if exp.get(n):
                out["explanation"] = exp[n]
            if n in quick:
                card = quick[n]
                if card.get("status") != "checked":
                    problems.append(f"{q['id']}: quick solve with status {card.get('status')!r}")
                elif out["answerStatus"] == "dropped":
                    problems.append(f"{q['id']}: quick solve on a dropped question")
                else:
                    # a card must land on the key it was checked against; a changed key (final key, tribunal) fails here
                    named = re.findall(r"\(([a-d])\)", (card.get("steps") or [""])[-1])
                    if not named or named[-1] not in {out["answer"], *out.get("alsoAccepted", [])}:
                        problems.append(f"{q['id']}: quick solve ends on {named[-1] if named else 'no answer'}, the key is "
                                        f"{out['answer']}: redo the card (pipeline/QUICK-SOLVE-SPEC.md, 'When a key changes')")
                    out["quick"] = {k: v for k, v in card.items() if k not in ("status", "judge", "basis")}
            if q["id"] in statements:
                out["statements"] = statements[q["id"]]
            if q.get("needsReview"):
                out["needsReview"] = True
            if q.get("reviewNote"):
                out["reviewNote"] = q["reviewNote"]
            questions.append(out)

        if do_pages:
            dest = PUBLIC / "pages" / key
            dest.mkdir(parents=True, exist_ok=True)
            for page in p["englishPages"]:
                target = dest / f"p{page:02d}.webp"
                if target.exists():
                    continue
                img = Image.open(ROOT / "work" / "pages" / key / f"p{page:02d}.jpg")
                if img.width > PAGE_W:
                    img = img.resize((PAGE_W, round(img.height * PAGE_W / img.width)), Image.LANCZOS)
                img.save(target, "WEBP", quality=45, method=6)

    figs = PUBLIC / "figures"
    figs.mkdir(parents=True, exist_ok=True)
    for f in (DATA / "figures").glob("*.png"):
        if not (figs / f.name).exists() or (figs / f.name).stat().st_mtime < f.stat().st_mtime:
            shutil.copy2(f, figs / f.name)

    # repeated concepts across years, made by merge_concepts.py
    concepts = load(DATA / "concepts.json", {"themes": []}) or {"themes": []}
    known = {q["id"] for q in questions}
    for t in concepts["themes"]:
        for c in t["concepts"]:
            for i in c["questions"]:
                if i not in known:
                    problems.append(f"concepts: {c['id']}: unknown question {i}")

    moves = (load(DATA / "solve-moves.json", {"moves": []}) or {"moves": []})["moves"]
    move_ids = {m["id"] for m in moves}
    for q in questions:
        for m in (q.get("quick") or {}).get("moves", []):
            if m not in move_ids:
                problems.append(f"{q['id']}: quick solve names an unknown move {m!r}")

    bank = {
        "builtAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "taxonomy": taxonomy, "papers": papers, "passages": passages, "questions": questions,
        "concepts": concepts["themes"], "solveMoves": moves,
    }
    out = PUBLIC / "data" / "bank.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(bank, ensure_ascii=False, separators=(",", ":"))
    out.write_text(text, encoding="utf-8")
    first, more = split(bank)
    first_js, more_js = out.parent / "bank.js", out.parent / "bank-more.js"
    first_js.write_text(as_script("__PYQ_BANK__", first), encoding="utf-8", newline="\n")
    more_js.write_text(as_script("__PYQ_BANK_MORE__", more), encoding="utf-8", newline="\n")
    print(f"{len(papers)} papers, {len(questions)} questions, {len(passages)} passages -> {out} "
          f"({out.stat().st_size / 1e6:.2f} MB); the app loads {first_js.name} "
          f"({first_js.stat().st_size / 1e6:.2f} MB) first, then {more_js.name} ({more_js.stat().st_size / 1e6:.2f} MB)")
    if problems:
        print(f"{len(problems)} problems" + ("" if strict else " (not strict, continuing)"))
        for line in problems[: 40 if strict else 5]:
            print("   ", line)
        if strict:
            sys.exit(1)


if __name__ == "__main__":
    main()

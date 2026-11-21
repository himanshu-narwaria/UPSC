"""Assemble the app's question bank from the pipeline's data files.

Reads   data/taxonomy.json, data/papers/, data/answers/, data/classification/, data/explanations/,
        data/statements.json, data/concepts.json
Writes  public/data/bank.json and bank.js (same data as a script), public/figures/, public/pages/<key>/pNN.webp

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

    bank = {
        "builtAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "taxonomy": taxonomy, "papers": papers, "passages": passages, "questions": questions,
        "concepts": concepts["themes"],
    }
    out = PUBLIC / "data" / "bank.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(bank, ensure_ascii=False, separators=(",", ":"))
    out.write_text(text, encoding="utf-8")
    # U+2028/2029 are legal in JSON but end a line in older JavaScript engines
    script = text.replace(chr(0x2028), "\\u2028").replace(chr(0x2029), "\\u2029")
    (out.parent / "bank.js").write_text("window.__PYQ_BANK__=" + script + ";\n", encoding="utf-8")
    print(f"{len(papers)} papers, {len(questions)} questions, {len(passages)} passages -> {out} "
          f"({out.stat().st_size / 1e6:.2f} MB)")
    if problems:
        print(f"{len(problems)} problems" + ("" if strict else " (not strict, continuing)"))
        for line in problems[: 40 if strict else 5]:
            print("   ", line)
        if strict:
            sys.exit(1)


if __name__ == "__main__":
    main()

"""Apply a critic's review to a writer's draft, before the checker sees it.

A critic agent (OPTION-QUESTIONS-SPEC.md, "Critic") reads each draft question and returns keep / improve / drop.
This script keeps the writer's draft as it was, writes the improved draft the checker will check, and writes a
change log the checker reads in pass 2, so every line the critic changed is checked as hard as the writer's doubts.

Reads   pipeline/work/option-questions/drafts/<year>/<group>.json       (the writer's draft, first run)
        pipeline/work/option-questions/critic/<year>/<group>.json       (the critic's review)
Writes  pipeline/work/option-questions/critic/<year>/<group>-writer.json (the writer's draft, kept once)
        pipeline/work/option-questions/drafts/<year>/<group>.json       (the improved draft)
        pipeline/work/option-questions/check/<year>/<group>-critic-changes.md
Usage:  python option_critic.py <year> [<group> ...]      (all groups with a review when none is named)

Re-running is safe: it always starts again from the kept writer's draft.
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))  # so sibling scripts import under `python -I` too
from option_balance import check  # noqa: E402

W = ROOT / "work" / "option-questions"
FIELDS = {"stem", "options", "answer", "format", "explanation", "facts", "asOf", "alsoUses", "topic", "subject"}
FORMATS = {"direct", "statements-code", "statements-how-many", "statement-reason", "pairs-code", "pairs-how-many"}
SCORES = ("onItem", "upscLike", "distractors", "answerClean", "teaching")


def load(p):
    return json.loads(p.read_text(encoding="utf-8"))


def apply(year, group):
    crit_dir = W / "critic" / year
    draft_p = W / "drafts" / year / f"{group}.json"
    writer_p = crit_dir / f"{group}-writer.json"
    review = load(crit_dir / f"{group}.json")
    if not writer_p.exists():
        writer_p.write_text(draft_p.read_text(encoding="utf-8"), encoding="utf-8")
    draft = load(writer_p)
    by_id = {r["id"]: r for r in review.get("reviews", [])}
    ids = [q["id"] for q in draft["questions"]]
    unknown = sorted(set(by_id) - set(ids))
    if unknown:
        sys.exit(f"{group}: the review names questions not in the draft: {', '.join(unknown)}")
    unreviewed = [i for i in ids if i not in by_id]

    out, log, errors = [], [], []
    skipped = list(draft.get("skipped", []))
    verdicts = Counter()
    before = {s: [] for s in SCORES}
    for q in draft["questions"]:
        r = by_id.get(q["id"], {"verdict": "keep"})
        v = r.get("verdict", "keep")
        verdicts[v] += 1
        for s in SCORES:
            if isinstance(r.get("scores", {}).get(s), (int, float)):
                before[s].append(r["scores"][s])
        if v == "drop":
            skipped.append({"key": q["primary"], "reason": f"critic dropped {q['id']}: {r.get('problems', '')}".strip()})
            log.append(f"- **{q['id']}: dropped.** {r.get('problems', '')}")
            continue
        if v == "improve":
            changes = {k: val for k, val in (r.get("changes") or {}).items() if k in FIELDS}
            extra = sorted(set(r.get("changes") or {}) - FIELDS)
            if extra:
                errors.append(f"{q['id']}: cannot change {', '.join(extra)}")
            if not changes:
                errors.append(f"{q['id']}: 'improve' with no changes")
            q = {**q, **changes}
            keyed = "answer" in changes or "options" in changes or "stem" in changes or "format" in changes
            log.append(
                f"- **{q['id']}: {', '.join(sorted(changes))} changed**"
                + (" (the question itself changed)" if keyed else "")
                + f". {r.get('problems', '')}"
            )
        if q["format"] not in FORMATS:
            errors.append(f"{q['id']}: unknown format {q['format']}")
        if sorted(q["options"]) != ["a", "b", "c", "d"] or q["answer"] not in q["options"]:
            errors.append(f"{q['id']}: options must be a-d and the answer one of them")
        out.append(q)
    if errors:
        sys.exit(f"{group}: not applied:\n  " + "\n  ".join(errors))

    draft_p.write_text(json.dumps({**draft, "questions": out, "skipped": skipped}, ensure_ascii=False, indent=1), encoding="utf-8")
    cl = W / "check" / year / f"{group}-critic-changes.md"
    cl.parent.mkdir(parents=True, exist_ok=True)
    head = (
        f"# Critic's changes, {group} {year}\n\n"
        "A critic reviewed the writer's draft before you. These questions were changed or dropped. Check every changed "
        "line as hard as the writer's doubts: the critic's facts are as unproven as the writer's.\n\n"
    )
    cl.write_text(head + ("\n".join(log) if log else "None.") + "\n", encoding="utf-8")
    avg = {s: round(sum(v) / len(v), 2) for s, v in before.items() if v}
    print(f"{group:16} {len(ids)} reviewed: keep {verdicts['keep']}, improve {verdicts['improve']}, drop {verdicts['drop']}"
          f" -> {len(out)} questions" + (f"; {len(unreviewed)} not reviewed (kept)" if unreviewed else ""))
    if avg:
        print(" " * 17 + "scores of the writer's draft (1-5): " + ", ".join(f"{k} {v}" for k, v in avg.items()))
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    year = sys.argv[1]
    groups = sys.argv[2:] or sorted(p.stem for p in (W / "critic" / year).glob("*.json") if not p.stem.endswith("-writer"))
    for g in groups:
        apply(year, g)
    # the answer pattern of the year so far (every group's current draft)
    qs = []
    for p in sorted((W / "drafts" / year).glob("*.json")):
        qs += [{**q, "year": int(year)} for q in load(p)["questions"]]
    lines, problems, warnings = check(qs)
    letters = Counter(q["answer"] for q in qs)
    print(f"\nall drafts of {year}: {len(qs)} questions; letters " + ", ".join(f"{k} {letters[k]}" for k in "abcd"))
    print(f"formats: " + ", ".join(f"{k} {v}" for k, v in Counter(q['format'] for q in qs).most_common()))
    for line in lines:
        if f", {year}" in line or "all" not in line:
            print(line)
    for w in warnings:
        print("watch:", w)
    for p in problems:
        print("PROBLEM:", p)


if __name__ == "__main__":
    main()

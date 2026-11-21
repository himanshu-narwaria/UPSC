"""Merge the repeated-concept groupings into data/concepts.json, checking them against the bank.

Each input file is one subject group's grouping, made by following pipeline/CONCEPTS-SPEC.md:
  {"group": ..., "themes": [{"name", "summary", "concepts": [{"name", "core", "twist", "strength", "questions": [ids]}]}]}

Checks (a concept that fails is dropped and reported, never silently fixed):
  - every question id exists in the bank
  - a concept's questions come from at least 2 different years
  - a question sits in at most 2 concepts (later ones lose it; the concept is re-checked)
Each theme is assigned to the subject most of its questions belong to.

Writes  data/concepts.json   {"themes": [{id, subject, name, summary, concepts: [{id, name, core, twist, strength, questions}]}]}

Concept names listed in data/concepts-drop.json are left out.

Usage: python merge_concepts.py <folder with the group .json files>
"""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"
BANK = ROOT.parent / "public" / "data" / "bank.json"
STRENGTHS = {"same-fact", "same-concept", "same-method"}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:60]


def main():
    src = Path(sys.argv[1])
    bank = json.loads(BANK.read_text(encoding="utf-8"))
    qs = {q["id"]: q for q in bank["questions"]}
    uses = Counter()
    themes, problems = [], []
    drop = set((json.loads((DATA / "concepts-drop.json").read_text(encoding="utf-8")) if (DATA / "concepts-drop.json").exists() else {}).get("names", []))

    for path in sorted(src.glob("*.json")):
        group = json.loads(path.read_text(encoding="utf-8"))
        for t in group["themes"]:
            concepts = []
            for c in t["concepts"]:
                if c["name"].strip() in drop:
                    problems.append(f"{path.stem}: left out '{c['name']}' (data/concepts-drop.json)")
                    continue
                ids = []
                for i in c["questions"]:
                    if i not in qs:
                        problems.append(f"{path.stem}: {c['name']}: unknown id {i}")
                    elif i in ids:
                        continue
                    elif uses[i] >= 2:
                        problems.append(f"{path.stem}: {c['name']}: {i} already in 2 concepts, left out here")
                    else:
                        ids.append(i)
                years = {qs[i]["year"] for i in ids}
                if len(years) < 2:
                    problems.append(f"{path.stem}: dropped '{c['name']}' (only {sorted(years)})")
                    continue
                for i in ids:
                    uses[i] += 1
                ids.sort(key=lambda i: (qs[i]["year"], qs[i]["paper"], qs[i]["number"]))
                strength = c.get("strength") if c.get("strength") in STRENGTHS else "same-concept"
                concepts.append({
                    "name": c["name"].strip(), "core": c["core"].strip(), "twist": c["twist"].strip(),
                    "strength": strength, "questions": ids,
                })
            if not concepts:
                problems.append(f"{path.stem}: dropped theme '{t['name']}' (no concept left)")
                continue
            subj = Counter(qs[i]["subject"] for c in concepts for i in c["questions"]).most_common(1)[0][0]
            themes.append({"subject": subj, "name": t["name"].strip(), "summary": t.get("summary", "").strip(),
                           "concepts": concepts})

    # ids: unique per subject
    seen = defaultdict(int)
    for t in themes:
        base = f"{t['subject']}--{slug(t['name'])}"
        seen[base] += 1
        t["id"] = base if seen[base] == 1 else f"{base}-{seen[base]}"
        local = defaultdict(int)
        for c in t["concepts"]:
            cb = f"{t['id']}--{slug(c['name'])}"
            local[cb] += 1
            c["id"] = cb if local[cb] == 1 else f"{cb}-{local[cb]}"
        t["concepts"].sort(key=lambda c: (-len({qs[i]['year'] for i in c['questions']}), -len(c["questions"])))
    themes.sort(key=lambda t: (t["subject"], -len({i for c in t["concepts"] for i in c["questions"]})))
    ordered = [{"id": t["id"], "subject": t["subject"], "name": t["name"], "summary": t["summary"],
                "concepts": [{k: c[k] for k in ("id", "name", "core", "twist", "strength", "questions")}
                             for c in t["concepts"]]} for t in themes]

    out = DATA / "concepts.json"
    out.write_text(json.dumps({"themes": ordered}, ensure_ascii=False, indent=1), encoding="utf-8")
    grouped = {i for t in ordered for c in t["concepts"] for i in c["questions"]}
    n_concepts = sum(len(t["concepts"]) for t in ordered)
    print(f"{len(ordered)} themes, {n_concepts} concepts, {len(grouped)} of {len(qs)} questions grouped -> {out}")
    by_subject = Counter(t["subject"] for t in ordered)
    for s in bank["taxonomy"]["subjects"]:
        sq = [q for q in qs.values() if q["subject"] == s["id"]]
        g = sum(1 for q in sq if q["id"] in grouped)
        print(f"   {s['id']:22} themes {by_subject[s['id']]:3}  grouped {g:3}/{len(sq)}")
    if problems:
        print(f"{len(problems)} problems:")
        for p in problems:
            print("   ", p)


if __name__ == "__main__":
    main()

"""Merge work/parts/<key>/*.json into data/papers/<key>.json.

Usage: python merge_parts.py <key>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"


def main(key):
    parts_dir = ROOT / "work" / "parts" / key
    meta = json.loads((parts_dir / "meta.json").read_text(encoding="utf-8"))
    year, kind = key.split("-")
    passages, questions = [], []
    for part in sorted(parts_dir.glob("part-*.json")):
        data = json.loads(part.read_text(encoding="utf-8"))
        passages += data.get("passages", [])
        questions += data.get("questions", [])
    questions.sort(key=lambda q: q["number"])
    name = "GS-Paper-1" if kind == "gs" else "CSAT-Paper-2"
    out = {
        "key": key,
        "year": int(year),
        "paper": kind,
        "series": meta.get("series", ""),
        "bookletCode": meta.get("bookletCode", ""),
        "sourcePdf": f"UPSC-Prelims-PYQ/{year}/UPSC-CSE-Prelims-{year}-{name}.pdf",
        "englishPages": meta.get("englishPages", []),
        "passages": passages,
        "questions": questions,
    }
    dest = DATA / "papers" / f"{key}.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{key}: {len(questions)} questions, {len(passages)} passages -> {dest}")


if __name__ == "__main__":
    main(sys.argv[1])

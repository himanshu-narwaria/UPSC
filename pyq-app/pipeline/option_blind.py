"""Make the checker's blind files: each draft question with its answer, explanation and facts removed.

Reads   pipeline/work/option-questions/drafts/<year>/<group>.json
Writes  pipeline/work/option-questions/check/<year>/<group>-blind.json
Usage:  python option_blind.py <year>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
W = ROOT / "work" / "option-questions"


def main():
    year = sys.argv[1]
    dest = W / "check" / year
    dest.mkdir(parents=True, exist_ok=True)
    for f in sorted((W / "drafts" / year).glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        blind = [{"id": q["id"], "format": q["format"], "stem": q["stem"], "options": q["options"]} for q in d["questions"]]
        (dest / f"{f.stem}-blind.json").write_text(json.dumps(blind, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{f.stem:16} {len(blind)} questions")


if __name__ == "__main__":
    main()

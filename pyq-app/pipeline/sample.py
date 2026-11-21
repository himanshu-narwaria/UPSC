"""Pick a reproducible random sample of questions per paper for independent proofreading.

Usage: python sample.py <n> key [key ...]
Prints, per paper, the question numbers and pages to check.
"""
import json
import random
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"

n = int(sys.argv[1])
for key in sys.argv[2:]:
    p = json.loads((DATA / "papers" / f"{key}.json").read_text(encoding="utf-8"))
    rng = random.Random(f"proofread-{key}")
    qs = sorted(rng.sample(p["questions"], n), key=lambda q: q["number"])
    print(key, " ".join(f"Q{q['number']}(p{q['page']})" for q in qs))

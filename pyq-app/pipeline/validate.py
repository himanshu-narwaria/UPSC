"""Validate extracted papers in data/papers/.

Usage: python validate.py [key ...]     (no keys = every paper found)
Exit code 0 and "OK" per paper when clean; lists every problem otherwise.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"
EXPECTED = {"gs": 100, "csat": 80}
IMG = re.compile(r"!\[[^\]]*\]\(([^)]+)\)")
SUSPICIOUS = re.compile(r"[�~|]{2,}|�|\\\(|\\frac|\$[^$]+\$")


def check(key):
    errs, warns = [], []
    path = DATA / "papers" / f"{key}.json"
    if not path.exists():
        return [f"missing file {path}"], []
    p = json.loads(path.read_text(encoding="utf-8"))
    kind = p.get("paper")
    if p.get("key") != key:
        errs.append(f"key field is {p.get('key')!r}")
    if p.get("series") not in ("A", "B", "C", "D"):
        errs.append(f"series is {p.get('series')!r}, expected A-D")
    pages = set(p.get("englishPages") or [])
    if not pages:
        errs.append("englishPages is empty")

    qs = p.get("questions", [])
    want = EXPECTED.get(kind)
    if len(qs) != want:
        errs.append(f"{len(qs)} questions, expected {want}")
    nums = [q.get("number") for q in qs]
    if nums != list(range(1, len(qs) + 1)):
        missing = sorted(set(range(1, (want or 0) + 1)) - set(nums))
        dupes = sorted({n for n in nums if nums.count(n) > 1})
        errs.append(f"numbering broken; missing {missing}, duplicated {dupes}")

    passage_ids = set()
    figure_files = set()

    def figures_of(item, label):
        text = item.get("stem", "") + item.get("text", "") + "".join((item.get("options") or {}).values())
        declared = {f["file"] for f in item.get("figures", []) or []}
        used = set(IMG.findall(text))
        for f in item.get("figures", []) or []:
            bbox = f.get("bbox", [])
            if len(bbox) != 4 or not all(0 <= v <= 1 for v in bbox) or bbox[0] >= bbox[2] or bbox[1] >= bbox[3]:
                errs.append(f"{label}: bad bbox {bbox}")
            if not (DATA / "figures" / f["file"]).exists():
                errs.append(f"{label}: figure file {f['file']} not cropped yet")
            if f["file"] in figure_files:
                errs.append(f"{label}: figure file {f['file']} used twice")
            figure_files.add(f["file"])
        if used - declared:
            errs.append(f"{label}: image referenced but not in figures: {sorted(used - declared)}")
        if declared - used:
            errs.append(f"{label}: figure declared but not placed in text: {sorted(declared - used)}")

    for ps in p.get("passages", []):
        pid = ps.get("id", "")
        if not re.fullmatch(rf"{key}-p\d{{2}}", pid):
            errs.append(f"bad passage id {pid!r}")
        if pid in passage_ids:
            errs.append(f"duplicate passage id {pid}")
        passage_ids.add(pid)
        if not (ps.get("text") or ps.get("directions")):
            errs.append(f"{pid}: empty passage")
        figures_of(ps, pid)

    used_passages = set()
    for q in qs:
        qid = q.get("id", "?")
        n = q.get("number")
        if isinstance(n, int) and qid != f"{key}-{n:03d}":
            errs.append(f"{qid}: id does not match number {n}")
        if not (q.get("stem") or "").strip():
            errs.append(f"{qid}: empty stem")
        opts = q.get("options") or {}
        if sorted(opts) != ["a", "b", "c", "d"]:
            errs.append(f"{qid}: options keys are {sorted(opts)}")
        for k, v in opts.items():
            if not isinstance(v, str) or not v.strip():
                errs.append(f"{qid}: option {k} is empty")
            elif re.match(r"^\(?[a-dA-D]\)\s", v):
                errs.append(f"{qid}: option {k} still has its label")
        vals = [v.strip() for v in opts.values() if isinstance(v, str)]
        if len(set(vals)) != len(vals):
            warns.append(f"{qid}: two options have identical text")
        if q.get("page") not in pages:
            errs.append(f"{qid}: page {q.get('page')} not in englishPages")
        pid = q.get("passageId")
        if pid is not None:
            if pid not in passage_ids:
                errs.append(f"{qid}: passageId {pid} does not exist")
            used_passages.add(pid)
        if re.match(r"^\s*\d+\.\s", q.get("stem", "")) and "\n" not in q.get("stem", "").strip():
            warns.append(f"{qid}: stem starts with a number; question number left in?")
        text = q.get("stem", "") + " ".join(vals)
        if SUSPICIOUS.search(text):
            warns.append(f"{qid}: suspicious characters")
        if q.get("needsReview") and not q.get("reviewNote"):
            errs.append(f"{qid}: needsReview without a reviewNote")
        figures_of(q, qid)

    for pid in sorted(passage_ids - used_passages):
        errs.append(f"{pid}: no question refers to this passage")
    if kind == "csat" and not passage_ids:
        warns.append("CSAT paper with no passages")
    return errs, warns


def main():
    keys = sys.argv[1:] or sorted(f.stem for f in (DATA / "papers").glob("*.json"))
    bad = 0
    for key in keys:
        errs, warns = check(key)
        for w in warns:
            print(f"{key}: warning: {w}")
        if errs:
            bad += 1
            print(f"{key}: FAILED ({len(errs)} problems)")
            for e in errs:
                print("   ", e)
        else:
            print(f"{key}: OK")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

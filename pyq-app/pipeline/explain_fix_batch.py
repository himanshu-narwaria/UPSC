"""Put one checked correction batch into the app's data (work/explain-fix/<batch>/), and nothing else.

explain_fix.py re-applies every older batch when it runs; this applies a single one, and also covers mock papers,
Quick solve cards, concept notes and "From the options" questions.

Reads   work/explain-fix/<batch>/items.json (the texts as they stood), fixes.json, verdicts.json (another agent's)
Writes  data/explanations, data/quick-solve, data/mock-papers, data/concepts.json; and for op-* questions
        work/option-questions/check/<year>/overrides.json (then run option_accept.py <year>)
A fix goes in only if its verdict is accept, the blind answer equals the key for AI-written questions, and the text
in the app is still the one the fixer saw.
Usage:  python explain_fix_batch.py <batch> [--dry-run]
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"
OPT = ROOT / "work" / "option-questions"


def load(p):
    return json.loads(p.read_text(encoding="utf-8"))


def main():
    batch, dry = sys.argv[1], "--dry-run" in sys.argv
    b = ROOT / "work" / "explain-fix" / batch
    items = {x["id"]: x for x in load(b / "items.json")}
    fixes = {x["id"]: x for x in load(b / "fixes.json")}
    verdicts = {x["id"]: x for x in load(b / "verdicts.json")} if (b / "verdicts.json").exists() else {}
    if not verdicts and not dry:
        sys.exit("no verdicts.json: nothing is applied unchecked")
    docs, stopped, done = {}, [], []

    def doc(p):
        if p not in docs:
            docs[p] = load(p)
        return docs[p]

    def put(holder, key, old, new, i):
        if holder.get(key) != old:
            stopped.append(f"{i}: {key} in the app is no longer the text the fixer saw")
            return
        holder[key] = new

    for i, f in fixes.items():
        it, v = items[i], verdicts.get(i)
        if f["action"] != "rewrite":
            stopped.append(f"{i}: action {f['action']}, handle by hand")
            continue
        if verdicts and (not v or v["verdict"] != "accept"):
            stopped.append(f"{i}: not accepted by the checker")
            continue
        if verdicts and it["kind"] in ("mock", "option-question") and v.get("blindAnswer") != it["answer"]:
            stopped.append(f"{i}: blind answer {v.get('blindAnswer')}, key {it['answer']}")
            continue
        old, new = it["fields"], f["fields"]
        if it["kind"] == "upsc-explanation":
            key, n = i.rsplit("-", 1)
            n = str(int(n))
            if "explanation" in new:
                put(doc(DATA / "explanations" / f"{key}.json")["items"], n, old["explanation"], new["explanation"], i)
            if "quickSolve" in new:
                put(doc(DATA / "quick-solve" / f"{key}.json")["items"], n, old["quickSolve"], new["quickSolve"], i)
        elif it["kind"] == "mock":
            path = ROOT.parent / it["file"]
            q = next(q for q in doc(path)["questions"] if q["id"] == i)
            for k, val in new.items():
                if k == "quickSolve":
                    cards = doc(DATA / "mock-papers" / "quick-solve" / path.name)["items"]
                    put(cards, str(int(i[-3:])), old[k], val, i)
                else:
                    put(q, k, old.get(k), val, i)
        elif it["kind"] == "concept-note":
            o = doc(DATA / "concepts.json")
            *parts, last = i.split(":", 1)[1].split("/")
            for p in parts:
                o = o[int(p)] if isinstance(o, list) else o[p]
            put(o, last, old["text"], new["text"], i)
        else:
            year = i.split("-")[1]
            q = next(q for q in load(DATA / "option-questions" / f"{year}-gs.json")["questions"] if q["id"] == i)
            if any(q.get(k) != old.get(k) for k in new):
                stopped.append(f"{i}: the text in the app is no longer the one the fixer saw")
                continue
            prev = {}
            for vp in (OPT / "check" / year).glob("*-verdicts.json"):
                vs = load(vp)
                prev.update({x["id"]: x for x in (vs if isinstance(vs, list) else vs["verdicts"])})
            op = OPT / "check" / year / "overrides.json"
            ov = doc(op) if op.exists() else docs.setdefault(op, {})
            was = ov.get(i, {})
            fixed = {**(prev[i].get("fixed") or {}), **(was.get("fixed") or {}), **new}
            reason = "; ".join(x for x in (was.get("reason"), f"corrected in {batch}: {f['changed']}") if x)
            ov[i] = {**was, "verdict": "fix", "fixed": fixed, "reason": reason}
        done.append(i)

    for p, d in docs.items():
        raw = p.read_text(encoding="utf-8") if p.exists() else ""
        indent = 1
        for n in (1, 2, None):
            if raw.rstrip("\n") and json.dumps(json.loads(raw), ensure_ascii=False, indent=n) == raw.rstrip("\n"):
                indent = n
                break
        text = json.dumps(d, ensure_ascii=False, indent=indent) + ("\n" if raw.endswith("\n") else "")
        a, c = raw.splitlines(), text.splitlines()
        print(f"{p.relative_to(ROOT.parent)}: {sum(x != y for x, y in zip(a, c)) if len(a) == len(c) else f'{len(a)} -> {len(c)} lines'}")
        if not dry:
            p.write_text(text, encoding="utf-8")
    print(f"{len(done)} of {len(fixes)} {'would go' if dry else 'went'} in")
    for s in stopped:
        print("  stopped:", s)


if __name__ == "__main__":
    main()

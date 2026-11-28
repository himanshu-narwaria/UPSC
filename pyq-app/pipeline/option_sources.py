"""Keep the option questions' sources honest over time.

For every accepted question it (1) opens each source link once and sorts it into working, blocked to scripts
(the site answers 401/403/429: fine in a browser, cannot be judged here) or broken (404/410, no such site), and
(2) lists questions whose dated facts ("as of <month year>") are older than --months (default 6), which should
go back through a web check before the next exam season.

Writes  pipeline/work/option-questions/sources-report.json
Usage:  python option_sources.py [--months 6] [--no-links]
"""
import json
import re
import ssl
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data" / "option-questions"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
          "november", "december"]


def probe(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*"})
    for ctx in (None, ssl._create_unverified_context()):  # some government sites have incomplete certificate chains
        try:
            with urllib.request.urlopen(req, timeout=25, context=ctx) as res:
                return "ok" if res.status < 400 else f"http {res.status}"
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 405, 406, 429, 503):
                return "blocked"
            return "broken" if e.code in (404, 410) else f"http {e.code}"
        except ssl.SSLError:
            continue
        except Exception as e:  # noqa: BLE001
            reason = str(getattr(e, "reason", e))
            if "CERTIFICATE" in reason.upper() and ctx is None:
                continue
            return "broken" if "getaddrinfo" in reason or "Name or service" in reason else "unreachable"
    return "unreachable"


def find_urls(text):
    """Links in a source line. A closing bracket ends the link only when the link has no opening one."""
    out = []
    for u in re.findall(r"https?://[^\s\]>\"']+", text):
        u = u.rstrip(".,;")
        while u.endswith(")") and u.count("(") < u.count(")"):
            u = u[:-1].rstrip(".,;")
        out.append(u)
    return out


def age_months(as_of, today):
    m = re.search(r"([A-Za-z]+)\s+(\d{4})", as_of or "")
    if not m or m.group(1).lower() not in MONTHS:
        return None
    return (today.year - int(m.group(2))) * 12 + today.month - (MONTHS.index(m.group(1).lower()) + 1)


def main():
    months = int(sys.argv[sys.argv.index("--months") + 1]) if "--months" in sys.argv else 6
    today = date.today()
    questions = []
    for p in sorted(DATA.glob("*-gs.json")):
        questions += json.loads(p.read_text(encoding="utf-8"))["questions"]

    urls = {}
    for q in questions:
        for f in q.get("facts", []):
            for u in find_urls(f.get("basis", "")):
                urls.setdefault(u, []).append(q["id"])
    status = {}
    if "--no-links" not in sys.argv:
        with ThreadPoolExecutor(max_workers=12) as pool:
            for u, s in zip(urls, pool.map(probe, urls)):
                status[u] = s
    by = {}
    for u, s in status.items():
        by.setdefault(s if s in ("ok", "blocked", "broken", "unreachable") else "other", []).append(u)

    stale = sorted(
        ({"id": q["id"], "asOf": q["asOf"], "months": age_months(q["asOf"], today)} for q in questions if q.get("asOf")),
        key=lambda x: -(x["months"] or 0),
    )
    due = [x for x in stale if x["months"] is not None and x["months"] >= months]
    report = {
        "checkedOn": today.isoformat(),
        "questions": len(questions),
        "links": {k: len(v) for k, v in by.items()},
        "broken": [{"url": u, "questions": sorted(set(urls[u]))} for u in by.get("broken", [])],
        "unreachable": [{"url": u, "questions": sorted(set(urls[u]))} for u in by.get("unreachable", []) + by.get("other", [])],
        "datedFacts": len(stale),
        "recheckDue": due,
    }
    out = ROOT / "work" / "option-questions" / "sources-report.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(questions)} questions, {len(urls)} different source links")
    if status:
        print("  links:", ", ".join(f"{k} {len(v)}" for k, v in sorted(by.items())))
        for x in report["broken"]:
            print("   broken:", x["url"], "<-", ", ".join(x["questions"][:3]))
    print(f"  dated facts: {len(stale)} questions; older than {months} months: {len(due)}")
    print("report ->", out)


if __name__ == "__main__":
    main()

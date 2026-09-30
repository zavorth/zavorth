#!/usr/bin/env python3
"""Registry fetcher scaffolds with normalized output and entity resolution.

Each fetcher knows one source's endpoint contract, returns normalized rows,
and keeps an entity-resolution scorer for cross-source linkage. Fetches and
resolutions stay behind per-source, audit-friendly commands.
"""
import argparse
import csv
import json
import sys
import urllib.parse
import urllib.request
from difflib import SequenceMatcher
from pathlib import Path

UA = "research-agent/1.0 (public-records)"
SCHEMA = 1


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read().decode("utf-8"))


def sec_edgar_company(company: str) -> list[dict]:
    url = (
        "https://www.sec.gov/files/company_tickers.json"
        if company == "__index__"
        else "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany"
        + "&company=" + urllib.parse.quote(company)
        + "&type=&dateb=&owner=include&count=40&output=json"
    )
    try:
        data = fetch_json(url)
    except Exception:
        return []
    rows = []
    if company == "__index__":
        items = data.values() if isinstance(data, dict) else []
        for item in items:
            rows.append({
                "source": "sec_edgar",
                "name": item.get("title", ""),
                "identifier": str(item.get("cik_str", "")),
                "aliases": [item.get("ticker", "")],
                "jurisdiction": "US",
            })
        return rows
    return rows


def usa_spending_awards(recipient: str) -> list[dict]:
    url = "https://api.usaspending.gov/api/v2/search/spending_by_award/"
    payload = json.dumps({
        "filters": {"award_type_codes": ["A", "B", "C", "D",
                                          "02", "03", "04", "05",
                                          "06", "07", "08", "09", "10"]},
        "limit": 50,
        "page": 1,
        "subawards": False,
        "fields": ["Award ID", "Recipient Name", "Award Amount",
                   "Start Date", "Awarding Agency"],
    }).encode("utf-8")
    req = urllib.request.Request(
        url, data=payload,
        headers={"User-Agent": UA, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            data = json.loads(res.read().decode("utf-8"))
    except Exception:
        return []
    rows = []
    for item in data.get("results", []):
        rows.append({
            "source": "usa_spending",
            "name": item.get("Recipient Name", ""),
            "identifier": item.get("Award ID", ""),
            "amount": item.get("Award Amount", 0),
            "date": item.get("Start Date", ""),
            "jurisdiction": "US",
            "meta": {"awardingAgency": item.get("Awarding Agency", "")},
        })
    return rows


FETCHERS = {
    "sec_edgar": sec_edgar_company,
    "usa_spending": usa_spending_awards,
}


def normalize_rows(source: str, rows: list[dict]) -> list[dict]:
    out = []
    for row in rows:
        out.append({"source": source,
                    "name": row.get("name", ""),
                    "identifier": row.get("identifier", ""),
                    "date": row.get("date", ""),
                    "amount": row.get("amount", 0),
                    "jurisdiction": row.get("jurisdiction", "")})
    return out


def score_name(a: str, b: str) -> tuple[str, float]:
    ta = a.strip().lower()
    tb = b.strip().lower()
    if ta == tb:
        return "exact", 1.0
    sim = SequenceMatcher(None, ta, tb).ratio()
    tokens_a = set(ta.split())
    tokens_b = set(tb.split())
    overlap = len(tokens_a & tokens_b) / max(len(tokens_a | tokens_b), 1)
    if sim >= 0.9:
        return "fuzzy", sim
    return "token-overlap", overlap


def cmd_fetch(source: str, query: str, out: Path) -> None:
    if source not in FETCHERS:
        print(json.dumps({"ok": False,
                          "error": f"unknown source: {source}",
                          "sources": sorted(FETCHERS)}))
        sys.exit(2)
    rows = normalize_rows(source, FETCHERS[source](query))
    if rows:
        out.parent.mkdir(parents=True, exist_ok=True)
        with out.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(
                fh, fieldnames=["source", "name", "identifier", "date",
                                "amount", "jurisdiction"])
            writer.writeheader()
            writer.writerows(rows)
    print(json.dumps({"ok": True, "source": source, "rows": len(rows),
                      "out": str(out)}))


def cmd_resolve(paths: list[Path]) -> None:
    chain = []
    for path in paths:
        with path.open(newline="", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                chain.append(row)
    report = []
    for i, a in enumerate(chain):
        for b in chain[i + 1:]:
            if a["source"] == b["source"]:
                continue
            kind, score = score_name(a["name"], b["name"])
            if score < 0.6:
                continue
            report.append({
                "left": {"source": a["source"], "name": a["name"],
                         "identifier": a["identifier"]},
                "right": {"source": b["source"], "name": b["name"],
                          "identifier": b["identifier"]},
                "tier": kind, "confidence": round(score, 4),
            })
    print(json.dumps({"ok": True, "pairs": len(report), "links": report},
                     indent=2, ensure_ascii=False))


def main() -> int:
    ap = argparse.ArgumentParser(description="Public-record registry tools.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    f = sub.add_parser("fetch")
    f.add_argument("--source", required=True)
    f.add_argument("--query", required=True)
    f.add_argument("--out", required=True)

    r = sub.add_parser("resolve")
    r.add_argument("--inputs", nargs="+", required=True)

    args = ap.parse_args()
    if args.cmd == "fetch":
        cmd_fetch(args.source, args.query, Path(args.out))
        return 0
    if args.cmd == "resolve":
        cmd_resolve([Path(p) for p in args.inputs])
        return 0
    raise SystemExit(2)


if __name__ == "__main__":
    sys.exit(main())

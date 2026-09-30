#!/usr/bin/env python3
"""Keyless arXiv-style query helper (stdlib HTTP via urllib).

Emits a JSON array of records with stable ids and version metadata so a
writer can cite what it saw, version pinned.
"""
import argparse
import json
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

A = "{http://www.w3.org/2005/Atom}"
BASE = "https://export.arxiv.org/api/query"


def query(term: str, max_results: int = 5, delay: float = 3.0) -> list[dict]:
    params = urllib.parse.urlencode({
        "search_query": f"all:{term}",
        "start": 0,
        "max_results": max_results,
        "sortBy": "relevance",
    })
    time.sleep(delay)  # polite rate-limit spacing
    with urllib.request.urlopen(f"{BASE}?{params}", timeout=30) as res:
        root = ET.fromstring(res.read())
    records = []
    for entry in root.findall(f"{A}entry"):
        link = entry.findtext(f"{A}id") or ""
        title = " ".join((entry.findtext(f"{A}title") or "").split())
        authors = [a.findtext(f"{A}name") or "" for a in
                   entry.findall(f"{A}author")]
        published = entry.findtext(f"{A}published") or ""
        updated = entry.findtext(f"{A}updated") or ""
        summary = " ".join((entry.findtext(f"{A}summary") or "").split())
        cats = [c.get("term", "") for c in
                entry.findall(f"{A}category")]
        records.append({
            "id": link.rsplit("/", 1)[-1] if link else "",
            "url": link,
            "title": title,
            "authors": authors,
            "abstract": summary,
            "published": published,
            "updated": updated,
            "categories": cats,
        })
    return records


def main() -> int:
    ap = argparse.ArgumentParser(description="Search the arXiv Atom API.")
    ap.add_argument("--query", required=True)
    ap.add_argument("--max", type=int, default=5)
    ap.add_argument("--delay", type=float, default=3.0,
                    help="seconds to wait before the HTTP call")
    args = ap.parse_args()
    try:
        records = query(args.query, args.max, args.delay)
    except urllib.error.URLError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 2
    print(json.dumps({"ok": True, "count": len(records), "results": records},
                     indent=2, ensure_ascii=False))
    return 0 if records else 1


if __name__ == "__main__":
    sys.exit(main())

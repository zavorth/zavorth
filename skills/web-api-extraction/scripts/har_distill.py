#!/usr/bin/env python3
"""Distill a HAR capture into a replayable endpoint shape report.

Keeps only data-plane requests, groups by (method, path template), emits
the param/header/body shape plus redaction hints, and warns loudly on
secret-bearing headers. No third-party dependencies.
"""
import argparse
import json
import re
import sys
import urllib.parse
from pathlib import Path

DATA_MIME = ("json", "javascript", "x-www-form-urlencoded", "xml", "text/plain")
SECRET_HEADERS = {"authorization", "cookie", "set-cookie",
                  "x-session-token", "x-auth-token", "x-access-token"}


def load_har(path: Path) -> dict:
    text = path.read_text(encoding="utf-8", errors="replace")
    return json.loads(text)


def is_data_entry(entry: dict) -> bool:
    mime = (entry.get("response", {}).get("content", {})
            .get("mimeType", "") or "").lower()
    return any(m in mime for m in DATA_MIME)


def path_template(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    parts = re.sub(r"/\d+($|/)", r"/{id}\1", parsed.path or "/")
    return f"{parsed.scheme}://{parsed.netloc}{parts}".rstrip("/")


def entry_shape(entry: dict) -> dict:
    req = entry["request"]
    parsed = urllib.parse.urlparse(req["url"])
    headers = {h["name"].lower(): h["value"] for h in req.get("headers", [])}
    secrets = [k for k in headers if k in SECRET_HEADERS]
    body = req.get("postData", {}).get("text", "")
    return {
        "method": req.get("method", ""),
        "template": path_template(req["url"]),
        "status": entry.get("response", {}).get("status", 0),
        "mime": (entry.get("response", {}).get("content", {})
                 .get("mimeType", "")),
        "query": sorted(k for k, _ in urllib.parse.parse_qsl(parsed.query, keep_blank_values=True))
                 if parsed.query else [],
        "headers": sorted(headers.keys()),
        "hasBody": bool(body),
        "bodyPreview": body[:200] if body else "",
        "secretsPresent": secrets,
    }


def summarize(path: Path) -> dict:
    try:
        har = load_har(path)
    except (OSError, json.JSONDecodeError) as exc:
        return {"ok": False, "error": str(exc)}

    entries = har.get("log", {}).get("entries", [])
    groups: dict[str, list[dict]] = {}
    for entry in entries:
        if not is_data_entry(entry):
            continue
        shape = entry_shape(entry)
        key = f"{shape['method']} {shape['template']}"
        groups.setdefault(key, []).append(shape)

    report = []
    for key, items in sorted(groups.items()):
        report.append({
            "endpoint": key,
            "calls": len(items),
            "statuses": sorted({i["status"] for i in items}),
            "mimes": sorted({i["mime"] for i in items if i["mime"]}),
            "queryParams": sorted({q for i in items for q in i["query"]}),
            "headers": sorted({h for i in items for h in i["headers"]}),
            "anyBody": any(i["hasBody"] for i in items),
            "secretsPresent": sorted({s for i in items
                                      for s in i["secretsPresent"]}),
        })

    return {
        "ok": True,
        "totalEntries": len(entries),
        "dataEntries": sum(len(v) for v in groups.values()),
        "endpoints": report,
        "warn": ("redact sessions/cookies before wiring a replay client"
                 if any(g["secretsPresent"] for g in report) else ""),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Distill a HAR into endpoint shapes.")
    ap.add_argument("har")
    args = ap.parse_args()
    result = summarize(Path(args.har))
    print(json.dumps(result, indent=2, ensure_ascii=False, default=list))
    return 0 if result["ok"] else 2


if __name__ == "__main__":
    sys.exit(main())

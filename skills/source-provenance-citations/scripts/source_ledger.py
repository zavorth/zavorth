#!/usr/bin/env python3
"""Ledger for fetched sources, keyed by a stable integer id.

The ledger owns the url -> id mapping so answers only ever cite numbers
that have been fetched and recorded in this run.
"""
import argparse
import json
import sys
import time
from pathlib import Path

SCHEMA = 1


def init_store() -> dict:
    return {"schema": SCHEMA, "nextId": 1, "rows": [], "createdAt": time.time()}


def load(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("schema") != SCHEMA:
        raise SystemExit(f"ledger schema mismatch in {path}")
    return data


def store(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def cmd_init(path: Path) -> dict:
    if path.exists():
        data = load(path)
        return {"ok": True, "path": str(path), "rows": len(data["rows"]),
                "reused": True}
    data = init_store()
    store(path, data)
    return {"ok": True, "path": str(path), "rows": 0, "reused": False}


def cmd_add(path: Path, url: str, note: str, evidence: str, unverified: bool) -> dict:
    data = load(path)
    for row in data["rows"]:
        if row["url"] == url:
            return {"ok": True, "id": row["id"], "dedup": True}
    rid = data["nextId"]
    data["rows"].append({
        "id": rid,
        "url": url,
        "note": note,
        "evidence": evidence,
        "unverified": unverified,
        "addedAt": time.time(),
    })
    data["nextId"] += 1
    store(path, data)
    return {"ok": True, "id": rid, "dedup": False}


def render_block(data: dict) -> str:
    lines = []
    for row in data["rows"]:
        tag = " [unverified]" if row["unverified"] else ""
        rid = row["id"]
        url = row["url"]
        note = row["note"]
        lines.append(f"[{rid}{tag}] {url} - {note}")
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(description="Source ledger commands.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("init", "list", "render"):
        sub.add_parser(name).add_argument("--path", required=True)
    add = sub.add_parser("add")
    add.add_argument("--path", required=True)
    add.add_argument("--url", required=True)
    add.add_argument("--note", default="")
    add.add_argument("--evidence", default="")
    add.add_argument("--unverified", action="store_true")
    ver = sub.add_parser("verify")
    ver.add_argument("--path", required=True)
    ver.add_argument("--assert-support", type=int, default=0,
                     help="require at least N rows with non-empty evidence")
    args = ap.parse_args()
    p = Path(args.path)

    if args.cmd == "init":
        print(json.dumps(cmd_init(p)))
        return 0
    if args.cmd == "add":
        print(json.dumps(cmd_add(p, args.url, args.note, args.evidence, args.unverified)))
        return 0

    data = load(p)
    if args.cmd == "list":
        print(json.dumps({"ok": True, "rows": data["rows"]}, indent=2))
        return 0
    if args.cmd == "render":
        print(render_block(data))
        return 0
    if args.cmd == "verify":
        supported = sum(1 for r in data["rows"] if r["evidence"].strip())
        result = {"ok": supported >= args.assert_support,
                  "supported": supported, "required": args.assert_support}
        print(json.dumps(result))
        return 0 if result["ok"] else 1

    raise SystemExit(2)


if __name__ == "__main__":
    sys.exit(main())

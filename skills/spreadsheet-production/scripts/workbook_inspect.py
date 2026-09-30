#!/usr/bin/env python3
"""Structure inspector for OOXML .xlsx workbooks (stdlib only).

Summarizes sheets, cells, and formulas. Formula strings and cached values
are kept separate in the report so callers can tell what was evaluated.
"""
import argparse
import json
import sys
import xml.etree.ElementTree as ET
import zipfile

SS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def open_zip(path: str) -> zipfile.ZipFile:
    try:
        zf = zipfile.ZipFile(path)
        if zf.testzip() is not None:
            raise ValueError("corrupt zip member")
        return zf
    except zipfile.BadZipFile as exc:
        raise ValueError(f"not a valid OOXML zip: {exc}") from exc


def sheet_files(zf: zipfile.ZipFile) -> list[str]:
    return sorted(n for n in zf.namelist()
                  if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))


def summarize(path: str) -> dict:
    try:
        with open_zip(path) as zf:
            entries = zf.namelist()
            sheets = []
            total_cells = 0
            total_formulas = 0
            for name in sheet_files(zf):
                root = ET.fromstring(zf.read(name))
                cells = root.findall(f".//{SS}c")
                formulas = [c for c in cells if c.find(f"{SS}f") is not None]
                cached = [c for c in formulas if c.find(f"{SS}v") is not None]
                sheets.append({
                    "file": name,
                    "cells": len(cells),
                    "formulas": len(formulas),
                    "formulasWithCachedValue": len(cached),
                })
                total_cells += len(cells)
                total_formulas += len(formulas)
            return {
                "ok": True,
                "path": path,
                "sheets": len(sheets),
                "sheetDetails": sheets,
                "cells": total_cells,
                "formulas": total_formulas,
                "presentCoreEntries": all(e in entries for e in
                                         ("xl/workbook.xml", "[Content_Types].xml")),
                "hasSharedStrings": "xl/sharedStrings.xml" in entries,
            }
    except (OSError, ValueError, ET.ParseError) as exc:
        return {"ok": False, "path": path, "error": str(exc)}


def main() -> int:
    ap = argparse.ArgumentParser(description="Inspect an .xlsx workbook.")
    ap.add_argument("path")
    ap.add_argument("--count", action="append", default=[],
                    help="key=N assertion over numeric top-level fields")
    args = ap.parse_args()

    summary = summarize(args.path)
    if not summary.get("ok"):
        print(json.dumps(summary))
        return 2

    failures: list[str] = []
    for assertion in args.count:
        key, sep, raw = assertion.partition("=")
        value = summary.get(key)
        if not sep or not isinstance(value, int) or value != int(raw):
            failures.append(f"--count {key}={raw} failed (got {value})")

    summary["assertions"] = failures
    summary["ok"] = not failures
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())

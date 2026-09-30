#!/usr/bin/env python3
"""Structure inspector for OOXML .docx files.

Reads a Word document without any third-party dependency, prints a JSON
summary of its structure, and exits non-zero when user assertions fail.
"""
import argparse
import json
import sys
import xml.etree.ElementTree as ET
import zipfile

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def load_entries(path: str) -> list[str]:
    try:
        with zipfile.ZipFile(path) as zf:
            bad = zf.testzip()
            if bad is not None:
                raise ValueError(f"corrupt zip member: {bad}")
            return zf.namelist()
    except zipfile.BadZipFile as exc:
        raise ValueError(f"not a valid OOXML zip: {exc}") from exc


def extract_body_xml(path: str) -> bytes:
    with zipfile.ZipFile(path) as zf:
        return zf.read("word/document.xml")


def summarize(path: str) -> dict:
    entries = load_entries(path)
    root = ET.fromstring(extract_body_xml(path))
    paragraphs = root.findall(f".//{W}p")
    tables = root.findall(f".//{W}tbl")
    texts = ["".join(t.text or "" for t in p.findall(f".//{W}t")) for p in paragraphs]
    styles = sorted({(p.find(f".//{W}pStyle") or ET.Element("x")).get(f"{W}val", "")
                     for p in paragraphs}) - {""}
    return {
        "ok": True,
        "path": path,
        "paragraphs": len(paragraphs),
        "tables": len(tables),
        "nonEmptyParagraphs": sum(1 for t in texts if t.strip()),
        "styles": styles,
        "presentCoreEntries": all(e in entries for e in
                                 ("word/document.xml", "[Content_Types].xml")),
        "text": "\n".join(t for t in texts if t.strip()),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Inspect a .docx file.")
    ap.add_argument("path")
    ap.add_argument("--contains", action="append", default=[],
                    help="text that must appear; repeatable")
    ap.add_argument("--count", action="append", default=[],
                    help="key=N assertion over numeric fields")
    args = ap.parse_args()

    try:
        summary = summarize(args.path)
    except (OSError, ValueError, ET.ParseError) as exc:
        print(json.dumps({"ok": False, "path": args.path, "error": str(exc)}))
        return 2

    failures: list[str] = []
    for needle in args.contains:
        if needle not in summary["text"]:
            failures.append(f"missing --contains {needle!r}")
    summary.pop("text", None)
    for assertion in args.count:
        key, sep, raw = assertion.partition("=")
        value = summary.get(key)
        if not sep or value is None or int(value) != int(raw):
            failures.append(f"--count {key}={raw} failed (got {value})")

    summary["assertions"] = failures
    summary["ok"] = not failures
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())

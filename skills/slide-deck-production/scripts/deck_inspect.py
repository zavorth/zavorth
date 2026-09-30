#!/usr/bin/env python3
"""Structure inspector for OOXML .pptx decks (stdlib only)."""
import argparse
import json
import sys
import xml.etree.ElementTree as ET
import zipfile

D = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"


def open_zip(path: str) -> zipfile.ZipFile:
    try:
        zf = zipfile.ZipFile(path)
        if zf.testzip() is not None:
            raise ValueError("corrupt zip member")
        return zf
    except zipfile.BadZipFile as exc:
        raise ValueError(f"not a valid OOXML zip: {exc}") from exc


def summarize(path: str) -> dict:
    try:
        with open_zip(path) as zf:
            entries = zf.namelist()
            slide_files = sorted(n for n in entries
                                 if n.startswith("ppt/slides/slide")
                                 and n.endswith(".xml"))
            total_pics = 0
            total_charts = 0
            per_slide = []
            for name in slide_files:
                root = ET.fromstring(zf.read(name))
                texts = [t.text or "" for t in root.findall(f".//{D}t")]
                pics = len(root.findall(f".//{P}pic"))
                charts = sum(1 for e in entries if e.startswith("ppt/charts/")
                             and e.endswith(".xml"))
                per_slide.append({"file": name, "textRuns": sum(1 for t in texts if t.strip())})
                total_pics += pics
            per_slide.sort(key=lambda s: s["file"])
            return {
                "ok": True,
                "path": path,
                "slides": len(slide_files),
                "slideDetails": per_slide,
                "pictures": total_pics,
                "chartParts": sum(1 for e in entries
                                  if e.startswith("ppt/charts/") and e.endswith(".xml")),
                "presentCoreEntries": all(e in entries for e in
                                         ("ppt/presentation.xml", "[Content_Types].xml")),
            }
    except (OSError, ValueError, ET.ParseError) as exc:
        return {"ok": False, "path": path, "error": str(exc)}


def main() -> int:
    ap = argparse.ArgumentParser(description="Inspect a .pptx deck.")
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

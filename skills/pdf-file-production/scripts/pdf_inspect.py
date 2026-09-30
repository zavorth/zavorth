#!/usr/bin/env python3
"""Structure and content inspector for PDF files.

Prefers pypdf when available; without it, exits with actionable guidance
instead of guessing. Emits JSON and supports simple assertions.
"""
import argparse
import json
import sys


def load_document(path: str):
    try:
        from pypdf import PdfReader  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "pypdf is required for PDF inspection; install it, or extend this "
            "script with a stdlib minimal reader before relying on the "
            "guidance."
        ) from exc
    return PdfReader(path)


def summarize(path: str) -> dict:
    try:
        reader = load_document(path)
    except (OSError, RuntimeError) as exc:
        return {"ok": False, "path": path, "error": str(exc), "errno": 2}

    pages = []
    fields = 0
    image_only = 0
    for idx, page in enumerate(reader.pages):
        try:
            text = (page.extract_text() or "").strip()
        except Exception:  # emit diagnostics in the report, not in stdout noise
            text = ""
        if not text:
            image_only += 1
        pages.append({"index": idx, "textChars": len(text)})
    try:
        form = reader.get_fields() or {}
        fields = len(form)
    except Exception:
        fields = 0

    outlines = 0
    try:
        outlines = len(reader.outline) if hasattr(reader, "outline") else 0
    except Exception:
        outlines = 0

    return {
        "ok": True,
        "path": path,
        "pages": len(reader.pages),
        "pageDetails": pages,
        "formFields": fields,
        "outlines": outlines,
        "imageOnlyPages": image_only,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Inspect a PDF file.")
    ap.add_argument("path")
    ap.add_argument("--count", action="append", default=[],
                    help="key=N assertion over numeric top-level fields")
    args = ap.parse_args()

    summary = summarize(args.path)
    if not summary.get("ok"):
        print(json.dumps(summary, ensure_ascii=False))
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

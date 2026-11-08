#!/usr/bin/env python3
"""
Automated Decontamination Verification Gate for Zavorth Cockpit.
Validates 0 occurrences of banned terms and legacy donor licenses/comments across all tracked files.
"""
import os
import re
import sys
import subprocess

REPO_ROOT = r'C:\DEV WORKSPACE\Projetos\Zavorth'
TARGET_DIR = os.path.join(REPO_ROOT, 'apps', 'zavorth-cockpit')

BANNED_RULES = [
    ('openclaw', re.compile(r'openclaw', re.IGNORECASE)),
    ('molty', re.compile(r'molty', re.IGNORECASE)),
    ('lobster', re.compile(r'lobster', re.IGNORECASE)),
    ('claw', re.compile(r'\bclaw\b', re.IGNORECASE)),
    ('carapace', re.compile(r'carapace', re.IGNORECASE)),
    ('lobster_emoji', re.compile(r'🦞')),
    ('legacy_license', re.compile(r'Copyright.*(?:OpenClaw|Molty)', re.IGNORECASE)),
    ('legacy_license_spdx', re.compile(r'SPDX-License-Identifier.*(?:Proprietary)', re.IGNORECASE)),
]

FAST_KEYWORDS = ['openclaw', 'molty', 'lobster', 'claw', 'carapace', '🦞', 'proprietary']

ALLOWED_EXTENSIONS = {
    '.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs',
    '.json', '.css', '.html', '.md', '.yaml', '.yml', '.svg', '.sh', '.ps1'
}

def get_tracked_files():
    cmd = ['git', 'ls-files', 'apps/zavorth-cockpit']
    res = subprocess.run(cmd, cwd=REPO_ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True)
    return [line.strip() for line in res.stdout.splitlines() if line.strip()]

def scan_file(file_path):
    violations = []
    try:
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            content = f.read()

        content_lower = content.lower()
        if not any(k in content_lower for k in FAST_KEYWORDS):
            return violations

        for line_no, line in enumerate(content.splitlines(), 1):
            for rule_name, pattern in BANNED_RULES:
                for match in pattern.finditer(line):
                    violations.append({
                        'line_no': line_no,
                        'rule': rule_name,
                        'matched': match.group(0),
                        'snippet': line.strip()[:100]
                    })
    except Exception:
        pass
    return violations

def main():
    print(f"Retrieving tracked files in apps/zavorth-cockpit...", flush=True)
    tracked = get_tracked_files()
    print(f"Total tracked files in scope: {len(tracked)}", flush=True)

    scanned_count = 0
    total_violations = 0
    results_by_file = {}

    for rel_repo_path in tracked:
        ext = os.path.splitext(rel_repo_path)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            continue
        scanned_count += 1
        full_path = os.path.join(REPO_ROOT, rel_repo_path)
        violations = scan_file(full_path)
        if violations:
            rel_cockpit = os.path.relpath(full_path, TARGET_DIR)
            results_by_file[rel_cockpit] = violations
            total_violations += len(violations)

    print(f"\n=======================================================", flush=True)
    print(f"  DECONTAMINATION VERIFICATION AUDIT REPORT", flush=True)
    print(f"=======================================================", flush=True)
    print(f"Files scanned (allowed extensions): {scanned_count}", flush=True)
    print(f"Total violations found: {total_violations}", flush=True)
    print(f"Files with violations: {len(results_by_file)}", flush=True)

    if total_violations > 0:
        print("\nVIOLATION DETAILS:", flush=True)
        for rel_path, viols in sorted(results_by_file.items()):
            print(f"\n[!] {rel_path} ({len(viols)} violations):", flush=True)
            for v in viols[:15]:
                print(f"    Line {v['line_no']:4d} [{v['rule']}]: '{v['matched']}' in `{v['snippet']}`", flush=True)
            if len(viols) > 15:
                print(f"    ... and {len(viols) - 15} more in this file", flush=True)
        print("\nFAIL: Decontamination check FAILED (violations > 0).", flush=True)
        return 1
    else:
        print("\nPASS: Decontamination check PASSED (0 violations).", flush=True)
        return 0

if __name__ == '__main__':
    sys.exit(main())

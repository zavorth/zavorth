#!/usr/bin/env python3
"""
Similarity analysis between Zavorth Cockpit UI and donor OpenClaw UI.
Measures token, AST sequence, and diff similarity.
"""
import os
import difflib
import re

donor_root = r'C:\DEV WORKSPACE\Projetos\Terceiros\openclaw\ui'
target_root = r'C:\DEV WORKSPACE\Projetos\Zavorth\apps\zavorth-cockpit\ui'

def tokenize(code):
    # Strip comments and strings, keep identifiers and keywords
    code = re.sub(r'//.*', '', code)
    code = re.sub(r'/\*[\s\S]*?\*/', '', code)
    tokens = re.findall(r'[a-zA-Z_$][a-zA-Z0-9_$]*', code)
    return tokens

def ast_shape_tokens(code):
    # Extract syntactic structure keywords/tokens
    keywords = {
        'function', 'return', 'const', 'let', 'var', 'if', 'else', 'switch', 'case',
        'break', 'continue', 'for', 'while', 'do', 'try', 'catch', 'finally', 'throw',
        'class', 'extends', 'import', 'export', 'default', 'from', 'as', 'async', 'await',
        'type', 'interface', 'implements', 'new', 'typeof', 'instanceof', 'void', 'delete'
    }
    tokens = tokenize(code)
    return [t for t in tokens if t in keywords]

def jaccard(set_a, set_b):
    if not set_a and not set_b:
        return 1.0
    u = len(set_a | set_b)
    if u == 0:
        return 0.0
    return len(set_a & set_b) / u

def compare_file(rel_path):
    donor_path = os.path.join(donor_root, rel_path)
    target_path = os.path.join(target_root, rel_path)
    if not os.path.exists(donor_path) or not os.path.exists(target_path):
        return None
    try:
        with open(donor_path, 'r', encoding='utf-8', errors='ignore') as f:
            donor_text = f.read()
        with open(target_path, 'r', encoding='utf-8', errors='ignore') as f:
            target_text = f.read()

        # 1. Diff similarity (SequenceMatcher)
        diff_sim = difflib.SequenceMatcher(None, donor_text.splitlines(), target_text.splitlines()).ratio()

        # 2. Token Jaccard similarity
        donor_tokens = tokenize(donor_text)
        target_tokens = tokenize(target_text)
        token_sim = jaccard(set(donor_tokens), set(target_tokens))

        # 3. AST keyword sequence similarity
        donor_ast = ast_shape_tokens(donor_text)
        target_ast = ast_shape_tokens(target_text)
        ast_sim = difflib.SequenceMatcher(None, donor_ast, target_ast).ratio() if donor_ast and target_ast else 0.0

        return {
            'diff': diff_sim,
            'token': token_sim,
            'ast': ast_sim,
            'composite': (diff_sim * 0.4) + (token_sim * 0.3) + (ast_sim * 0.3)
        }
    except Exception:
        return None

# Test on a sample of core files in ui/src
sample_files = [
    'src/app-route-paths.ts',
    'src/app-routes.ts',
    'src/components/solid/settings-ui.tsx',
    'src/pages/about/view.tsx',
    'src/pages/chat/route.ts',
    'src/pages/config/route.ts',
    'src/pages/activity/route.ts',
    'src/pages/terminal/route.tsx',
    'vite.config.ts',
    'package.json'
]

print("=== SAMPLE SIMILARITY COMPARISON (Zavorth Cockpit UI vs OpenClaw UI) ===")
for sf in sample_files:
    res = compare_file(sf)
    if res:
        print(f"\nFile: {sf}")
        print(f"  Diff Similarity : {res['diff']*100:.1f}%")
        print(f"  Token Similarity: {res['token']*100:.1f}%")
        print(f"  AST Similarity  : {res['ast']*100:.1f}%")
        print(f"  Composite       : {res['composite']*100:.1f}%")
    else:
        print(f"\nFile: {sf} -> Not found in donor or target")

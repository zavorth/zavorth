import os
import hashlib
import sys

def hash_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()

zavorth_src = r'C:\DEV WORKSPACE\Projetos\Zavorth\apps\zavorth-desktop\src'
hermes_src = r'C:\DEV WORKSPACE\Projetos\Zavorth\apps\zavorth-desktop\node_modules\hermes\src'

results = {}

for root, dirs, files in os.walk(zavorth_src):
    dirs[:] = [d for d in dirs if d not in ('node_modules', '.git', 'dist', 'build', 'fonts')]
    for file in files:
        z_path = os.path.join(root, file)
        rel = os.path.relpath(z_path, zavorth_src)
        h_path = os.path.join(hermes_src, rel)
        top_dir = rel.split(os.sep)[0]
        if top_dir not in results:
            results[top_dir] = {'identical': [], 'different': [], 'only_zavorth': []}
        
        if os.path.exists(h_path):
            try:
                sz_z = os.path.getsize(z_path)
                sz_h = os.path.getsize(h_path)
                if sz_z != sz_h:
                    results[top_dir]['different'].append(rel)
                else:
                    if hash_file(z_path) == hash_file(h_path):
                        results[top_dir]['identical'].append(rel)
                    else:
                        results[top_dir]['different'].append(rel)
            except Exception as e:
                results[top_dir]['different'].append(rel)
        else:
            results[top_dir]['only_zavorth'].append(rel)

print('=== AUDIT SUMMARY BY TOP DIR ===', flush=True)
total_identical = 0
for d, counts in sorted(results.items()):
    n_id = len(counts['identical'])
    n_diff = len(counts['different'])
    n_only = len(counts['only_zavorth'])
    total_identical += n_id
    print(f'{d:15}: {n_id:3} identical | {n_diff:3} different | {n_only:3} unique to zavorth', flush=True)

print(f'\nTOTAL IDENTICAL REMAINING: {total_identical}', flush=True)

if total_identical > 0:
    print('\nBreakdown of identical files by directory:', flush=True)
    for d, counts in sorted(results.items()):
        id_list = counts['identical']
        if id_list:
            print(f"-- {d} ({len(id_list)} files):", flush=True)
            for f in id_list[:10]:
                print(f"   {f}", flush=True)
            if len(id_list) > 10:
                print(f"   ... and {len(id_list) - 10} more", flush=True)

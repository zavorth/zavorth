import fs from 'fs';
import path from 'path';

const DOCS_ROOT = path.resolve(__dirname, '../..');

const REQUIRED_DOCS: Array<{ file: string; sections: string[] }> = [
  {
    file: 'docs/architecture/model-runtime.md',
    sections: ['## Layers', '## Contracts', '## Runtime behavior guarantees', '## Surfaces & loops', '## Provider plugins & future providers', '## Diagnostics & observability'],
  },
  {
    file: 'docs/architecture/capabilities-index.md',
    sections: ['## Capability fields', '## Evidence model', '## Where capabilities surface', '## Adding capabilities'],
  },
  {
    file: 'docs/runbooks/provider-onboarding.md',
    sections: ['## 1. Built-in or OpenAI-compatible provider', '## 3. Custom OpenAI-compatible endpoint', '## 4. Provider plugin', '## 5. Verification checklist'],
  },
  {
    file: 'docs/runbooks/model-runtime-troubleshooting.md',
    sections: ['## Reading the report', '## Failure classes', '## Symptom quick table', '## Receipt forensics', '## Safety rules that never relax'],
  },
  {
    file: 'docs/release/model-runtime-production-checklist.md',
    sections: ['## Go-live checklist', '## Migration notes', '## Remaining known limitations'],
  },
  {
    file: 'docs/release/model-runtime-certification-report.md',
    sections: ['## Certification gate results', '## Controlled cleanup performed', '## No competing runtimes (final audit)', '## Explicit remaining physical limitations', '## Rollback (documented, surgical)'],
  },
];

function markdownLinks(content: string): string[] {
  const out: string[] = [];
  const pattern = /\]\(([^)#][^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    const target = String(match[1] || '').trim();
    if (!target || target.startsWith('http://') || target.startsWith('https://') || target.startsWith('mailto:')) {
      continue;
    }
    out.push(target);
  }
  return out;
}

describe('Model runtime documentation sanity (Phase 11)', () => {
  it('ships every required runtime document with its operational sections', () => {
    for (const doc of REQUIRED_DOCS) {
      const absolute = path.join(DOCS_ROOT, doc.file);
      expect(fs.existsSync(absolute)).toBe(true);
      const content = fs.readFileSync(absolute, 'utf8');
      for (const section of doc.sections) {
        expect(content).toContain(section);
      }
    }
  });

  it('keeps every relative markdown link resolving to a real file', () => {
    for (const doc of REQUIRED_DOCS) {
      const absolute = path.join(DOCS_ROOT, doc.file);
      const content = fs.readFileSync(absolute, 'utf8');
      for (const link of markdownLinks(content)) {
        const resolved = path.resolve(path.dirname(absolute), link);
        expect({ file: doc.file, link, exists: fs.existsSync(resolved) }).toEqual({
          file: doc.file,
          link,
          exists: true,
        });
      }
    }
  });

  it('documents are free of secret-looking material', () => {
    for (const doc of REQUIRED_DOCS) {
      const content = fs.readFileSync(path.join(DOCS_ROOT, doc.file), 'utf8');
      expect(content).not.toMatch(/sk-[A-Za-z0-9-]{16,}/);
      expect(content).not.toMatch(/AKIA[0-9A-Z]{16}/);
    }
  });

  it('records the unification in the changelog under Unreleased', () => {
    const changelog = fs.readFileSync(path.join(DOCS_ROOT, 'CHANGELOG.md'), 'utf8');
    expect(changelog).toContain('### model-runtime');
    expect(changelog).toContain('Canonical runtime unification');
  });
});

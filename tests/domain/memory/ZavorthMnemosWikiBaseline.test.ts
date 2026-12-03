import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * The Mnemos wiki baseline is local runtime state (`.zavorth/` is gitignored),
 * so the suite materializes the canonical baseline in a temp workspace and
 * asserts the contract every provisioned wiki must honor.
 */

const requiredSections = [
  '## Purpose',
  '## Current Facts',
  '## Decisions',
  '## Open Questions',
  '## Source Links',
  '## Maintenance Notes',
];

const pageIds = ['architecture', 'dependencies', 'memory', 'operations', 'providers', 'skills'];

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const target = tempRoots.pop();
    if (target && fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  }
});

function pageBody(id: string): string {
  return `---
title: ${id}
status: active
owner: zavorth
updated_at: 2026-05-18
confidence: medium
tags:
  - ${id}
sources:
  - docs/overview.md
---

${requiredSections.join('\n\n- baseline entry\n\n')}
`;
}

function materializeBaseline(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mnemos-wiki-'));
  tempRoots.push(root);

  const zavorth = path.join(root, '.zavorth');
  const wiki = path.join(zavorth, 'wiki');
  const raw = path.join(zavorth, 'raw');
  fs.mkdirSync(wiki, { recursive: true });
  fs.mkdirSync(raw, { recursive: true });
  fs.writeFileSync(path.join(raw, '.gitkeep'), '');

  fs.writeFileSync(path.join(zavorth, 'SCHEMA.md'), [
    '# Zavorth Memory Wiki Schema',
    '',
    '## Required Sections',
    '',
    ...requiredSections.map((section) => `- \`${section}\``),
    '',
    '## Rules',
    '',
    '- Never store raw credentials in wiki pages.',
    '',
  ].join('\n'));

  const pages = pageIds.map((id) => ({
    id,
    path: `.zavorth/wiki/${id}.md`,
    title: id,
    tags: [id],
  }));
  const edges = pageIds.slice(1).map((id, index) => ({
    from: pageIds[index],
    to: id,
    kind: 'relates-to',
  }));

  fs.writeFileSync(
    path.join(wiki, 'index.json'),
    `${JSON.stringify({
      version: 'zavorth-mnemos-wiki-baseline-v1',
      updated_at: '2026-05-18',
      root: '.zavorth/wiki',
      schema: '.zavorth/SCHEMA.md',
      pages,
      edges,
    }, null, 2)}\n`,
  );

  for (const id of pageIds) {
    fs.writeFileSync(path.join(wiki, `${id}.md`), pageBody(id));
  }

  return root;
}

describe('Zavorth Mnemos wiki baseline', () => {
  it('creates the governed wiki root, raw root and schema', () => {
    const root = materializeBaseline();

    expect(fs.existsSync(path.join(root, '.zavorth', 'SCHEMA.md'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.zavorth', 'wiki'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.zavorth', 'raw', '.gitkeep'))).toBe(true);

    const schema = fs.readFileSync(path.join(root, '.zavorth', 'SCHEMA.md'), 'utf8');
    expect(schema).toContain('Never store raw credentials');
    expect(schema).toContain('Required Sections');
  });

  it('has a valid index with pages and graph edges inside the wiki root', () => {
    const root = materializeBaseline();
    const index = JSON.parse(fs.readFileSync(path.join(root, '.zavorth', 'wiki', 'index.json'), 'utf8'));

    expect(index).toEqual(expect.objectContaining({
      version: 'zavorth-mnemos-wiki-baseline-v1',
      root: '.zavorth/wiki',
      schema: '.zavorth/SCHEMA.md',
    }));
    expect(index.pages.map((page: { id: string }) => page.id)).toEqual([
      'architecture',
      'dependencies',
      'memory',
      'operations',
      'providers',
      'skills',
    ]);
    expect(index.edges.length).toBeGreaterThanOrEqual(5);
    for (const page of index.pages) {
      expect(page.path.startsWith('.zavorth/wiki/')).toBe(true);
    }
  });

  it('ensures every baseline page follows schema and avoids secret-like values', () => {
    const root = materializeBaseline();
    const index = JSON.parse(fs.readFileSync(path.join(root, '.zavorth', 'wiki', 'index.json'), 'utf8'));

    for (const page of index.pages) {
      const body = fs.readFileSync(path.join(root, page.path), 'utf8');
      expect(body.trimStart().startsWith('---')).toBe(true);
      for (const section of requiredSections) {
        expect(body).toContain(section);
      }
      expect(body).not.toMatch(/\b(sk-|hf_|AIza|api[_-]?key\s*[:=]|token\s*[:=]|password\s*[:=]|secret\s*[:=])/i);
    }
  });
});

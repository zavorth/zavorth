import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SkillRemoteCatalogService } from "../../src/domain/ecosystem/infrastructure/skills/SkillRemoteCatalogService.js";

describe('SkillRemoteCatalogService bundled curated catalog', () => {
  it('loads the bundled official catalog alongside local and remote sources', () => {
    const service = new SkillRemoteCatalogService({ projectRoot: process.cwd() });
    const result = service.list({ includeRemote: false });

    const curated = result.entries.find((entry) => entry.id === 'sales-pack');
    expect(curated).toBeDefined();
    expect(curated?.name).toBe('Zavorth Sales Amplifier');
    expect(result.sources.some((source) => source.path.includes('zavorth-curated.json'))).toBe(true);
  });

  it('bundled catalog is optional - missing file produces no entries', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-nocatalog-'));
    const service = new SkillRemoteCatalogService({ projectRoot: root });
    // Re-root points to a temp dir without the bundled file: entry list absent
    const result = service.list({ includeRemote: false, includeExample: false });
    expect(result.entries).toHaveLength(0);
  });

  it('query filter works against bundled entries', () => {
    const service = new SkillRemoteCatalogService({ projectRoot: process.cwd() });
    const result = service.list({ query: 'sales' });

    expect(result.entries.some((entry) => entry.id === 'sales-pack')).toBe(true);
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PluginOsAgentSurfaceService } from "../../src/domain/ecosystem/infrastructure/plugins/PluginOsAgentSurfaceService.js";

const BUNDLED_ENTRY = {
  id: 'f4-demo-pack',
  name: 'F4 Demo Pack',
  version: '1.0.0',
  summary: 'Temporary entry used by the F4 agent surface test.',
  category: 'test',
  tags: ['f4', 'test'],
  tier: 'first-party',
  source: 'skill-library/native',
  hash: 'sha256:local',
};

function makeRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f4-surface-'));
  const catalogDir = path.join(root, 'plugins', 'catalog');
  fs.mkdirSync(catalogDir, { recursive: true });
  fs.writeFileSync(
    path.join(catalogDir, 'zavorth-curated.json'),
    JSON.stringify({
      schemaVersion: 'zavorth.plugin-catalog.v1',
      entries: [BUNDLED_ENTRY],
    }),
    'utf8',
  );
  return root;
}

describe('PluginOsAgentSurfaceService with bundled native catalog (F4)', () => {
  it('exposes bundled first-party entries on the agent surface', () => {
    const root = makeRoot();
    const service = new PluginOsAgentSurfaceService({ projectRoot: root });
    const surface = service.buildSurface({ root });

    const entry = surface.firstPartyCatalog.find((item) => item.id === 'f4-demo-pack');
    expect(entry).toBeDefined();
    expect(entry?.name).toBe('F4 Demo Pack');
    expect(entry?.enabled).toBe(false);
    expect(entry?.tags).toEqual(['f4', 'test']);
    expect(surface.promptBlock).toContain('f4-demo-pack');
    expect(surface.recommendHints.some((hint) => hint.includes('native-catalog'))).toBe(true);
  });

  it('keeps working when the bundled catalog file is absent', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f4-nocatalog-'));
    const service = new PluginOsAgentSurfaceService({ projectRoot: root });
    const surface = service.buildSurface({ root });

    expect(surface.firstPartyCatalog).toEqual([]);
    expect(surface.promptBlock).toContain('Zavorth Plugin OS');
  });

  it('survives a bundled catalog with an unknown schema', () => {
    const root = makeRoot();
    fs.writeFileSync(
      path.join(root, 'plugins', 'catalog', 'zavorth-curated.json'),
      JSON.stringify({ schemaVersion: 'legacy.v0', entries: [] }),
      'utf8',
    );
    const service = new PluginOsAgentSurfaceService({ projectRoot: root });
    expect(() => service.buildSurface({ root })).not.toThrow();
  });
});

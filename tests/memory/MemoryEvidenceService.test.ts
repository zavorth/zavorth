import os from 'node:os';
import path from 'node:path';

import { Database } from '../../src/shared/infrastructure/storage/Database.js';
import { MemoryService } from '../../src/domain/memory/infrastructure/persistence/MemoryService.js';
import {
  MemoryEvidenceService,
  extractPathTokens,
  isPathInside,
} from '../../src/domain/memory/infrastructure/workspace/MemoryEvidenceService.js';

const PROJECT_ROOT = path.join(os.tmpdir(), 'zavorth-evidence-project');
const OTHER_ROOT = path.join(os.tmpdir(), 'zavorth-evidence-other');

const SCOPE = 'project:p1/proj-api@anchor';

describe('Memory evidence (Fase 1.4 — what the system knows before it decides)', () => {
  let db: Database;

  beforeAll(async () => {
    // The schema is the production one: the evidence reads the same tables
    // the memory plane writes.
    await new MemoryService().init();
    db = await Database.getInstance();
  });

  beforeEach(() => {
    db.run('DELETE FROM user_memory WHERE user_id LIKE ?', ['evidence-user-%']);
    db.run('DELETE FROM mcc_nodes WHERE id LIKE ?', ['evidence-fixture/%']);
  });

  const service = (fileExists: (absolutePath: string) => boolean = () => true) =>
    new MemoryEvidenceService(() => Promise.resolve(db), { fileExists });

  const indexFile = (relativePath: string): void => {
    db.run(
      "INSERT OR REPLACE INTO mcc_nodes (id, name, type, content, updated_at) VALUES (?, ?, 'file', ?, ?)",
      [relativePath, path.basename(relativePath), 'fixture', new Date().toISOString()],
    );
  };

  const writeMemory = (userId: string, key: string, scopeId: string): void => {
    // The production schema requires provenance on every durable fact.
    const citation = JSON.stringify({
      origin: 'system',
      eventIds: [`fixture-event:${key}`],
      references: [scopeId],
    });
    db.run(
      `INSERT INTO user_memory (user_id, scope_id, scope_identity, scope_label, key, value, category, created_at, updated_at, citation_json)
       VALUES (?, ?, ?, ?, ?, ?, 'general', ?, ?, ?)`,
      [
        userId,
        scopeId,
        scopeId,
        scopeId,
        key,
        'value',
        new Date().toISOString(),
        new Date().toISOString(),
        citation,
      ],
    );
  };

  describe('structural binding', () => {
    it('binds the write when the text names a path of the project', async () => {
      const inside = path.join(PROJECT_ROOT, 'src', 'server.ts').replace(/\\/g, '/');

      const entities = await service().boundEntitiesFor({
        scopeId: SCOPE,
        projectRoot: PROJECT_ROOT,
        text: `The fix belongs in ${inside}`,
      });

      expect(entities).toEqual([{ id: inside, kind: 'structural' }]);
    });

    it('does not bind the write when the text names a path of another project', async () => {
      const outside = path.join(OTHER_ROOT, 'src', 'server.ts').replace(/\\/g, '/');

      const entities = await service().boundEntitiesFor({
        scopeId: SCOPE,
        projectRoot: PROJECT_ROOT,
        text: `The fix belongs in ${outside}`,
      });

      expect(entities).toEqual([]);
    });

    it('does not bind the write when the project root is unknown', async () => {
      const inside = path.join(PROJECT_ROOT, 'src', 'server.ts').replace(/\\/g, '/');

      const entities = await service().boundEntitiesFor({
        scopeId: SCOPE,
        projectRoot: null,
        text: `The fix belongs in ${inside}`,
      });

      expect(entities).toEqual([]);
    });
  });

  describe('graph binding', () => {
    it('binds the write when the project graph knows the named file', async () => {
      indexFile('evidence-fixture/server.ts');

      const entities = await service().boundEntitiesFor({
        scopeId: SCOPE,
        projectRoot: PROJECT_ROOT,
        text: 'evidence-fixture/server.ts is the one that breaks',
      });

      expect(entities).toEqual([{ id: 'evidence-fixture/server.ts', kind: 'graph' }]);
    });

    it('does not bind the write when the graph does not know the named file', async () => {
      const entities = await service().boundEntitiesFor({
        scopeId: SCOPE,
        projectRoot: PROJECT_ROOT,
        text: 'evidence-fixture/unknown.ts is not indexed',
      });

      expect(entities).toEqual([]);
    });

    it('does not bind the write when the file is not on the disk', async () => {
      indexFile('evidence-fixture/ghost.ts');

      const entities = await service(() => false).boundEntitiesFor({
        scopeId: SCOPE,
        projectRoot: PROJECT_ROOT,
        text: 'evidence-fixture/ghost.ts is indexed but gone',
      });

      expect(entities).toEqual([]);
    });
  });

  describe('accumulated use', () => {
    it('counts the distinct anchors where the key was already written', async () => {
      writeMemory('evidence-user-reuse', 'deploy_window', SCOPE);
      writeMemory('evidence-user-reuse', 'deploy_window', 'project:p1/proj-web@anchor');
      // Another key of the same anchor: a third row, but not a third anchor.
      writeMemory('evidence-user-reuse', 'other_key', SCOPE);

      const count = await service().distinctAnchorsFor({
        userId: 'evidence-user-reuse',
        key: 'deploy_window',
      });

      expect(count).toBe(2);
    });

    it('does not count the memories of another operator', async () => {
      writeMemory('evidence-user-other', 'deploy_window', SCOPE);

      const count = await service().distinctAnchorsFor({
        userId: 'evidence-user-reuse',
        key: 'deploy_window',
      });

      expect(count).toBe(0);
    });

    it('counts nothing for an unknown key', async () => {
      const count = await service().distinctAnchorsFor({
        userId: 'evidence-user-reuse',
        key: 'never_written',
      });

      expect(count).toBe(0);
    });
  });

  describe('the path primitives', () => {
    it('recognizes a path written with either separator', () => {
      const tokens = extractPathTokens('see src/server.ts and C:\\work\\api\\src\\index.ts');

      expect(tokens).toContain('src/server.ts');
      expect(tokens).toContain('C:/work/api/src/index.ts');
    });

    it('treats a path of another tree as outside the project', () => {
      expect(isPathInside(PROJECT_ROOT, path.join(PROJECT_ROOT, 'src', 'a.ts'))).toBe(true);
      expect(isPathInside(PROJECT_ROOT, path.join(OTHER_ROOT, 'src', 'a.ts'))).toBe(false);
      expect(isPathInside(PROJECT_ROOT, 'not-an-absolute-path')).toBe(false);
    });
  });
});

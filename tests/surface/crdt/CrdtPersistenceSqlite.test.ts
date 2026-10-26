import Database from 'better-sqlite3';
import * as Y from 'yjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { YjsSqlitePersistenceAdapter } from '../../../src/domain/channels/collab/YjsSqlitePersistenceAdapter.js';

describe('YjsSqlitePersistenceAdapter (PLANO-N Frente 2 / Passo 2)', () => {
  let db: Database.Database;
  let adapter: YjsSqlitePersistenceAdapter;

  beforeEach(() => {
    db = new Database(':memory:');
    adapter = new YjsSqlitePersistenceAdapter({
      db,
      compactionPolicy: {
        compactIntervalMs: 60_000,
        maxUpdateCountBeforeCompaction: 3,
        enabled: true,
      },
    });
  });

  afterEach(() => {
    if (adapter) adapter.close();
    if (db) db.close();
  });

  it('stores binary delta updates and recovers identical state in a new Y.Doc', () => {
    const docName = 'tenant_main/doc_canvas_01';
    const docA = new Y.Doc();
    const mapA = docA.getMap('meta');
    const textA = docA.getText('content');

    // 1. Initial state
    mapA.set('title', 'Initial Design');
    const update1 = Y.encodeStateAsUpdate(docA);
    adapter.storeUpdate(docName, update1, docA);

    // 2. Incremental update
    textA.insert(0, 'Hello Collaborative World');
    const update2 = Y.encodeStateAsUpdate(docA);
    adapter.storeUpdate(docName, update2, docA);

    expect(adapter.getStoredUpdatesCount(docName)).toBe(2);

    // 3. Load into a fresh Y.Doc
    const docB = new Y.Doc();
    adapter.loadDocument(docName, docB);

    expect(docB.getMap('meta').get('title')).toBe('Initial Design');
    expect(docB.getText('content').toString()).toBe('Hello Collaborative World');
  });

  it('Safeguard 3: performs automatic state compaction (Tombstone GC) when threshold is reached', () => {
    const docName = 'tenant_main/doc_canvas_compaction';
    const doc = new Y.Doc();
    const array = doc.getArray('nodes');

    // Store update 1
    array.push(['node_1']);
    adapter.storeUpdate(docName, Y.encodeStateAsUpdate(doc), doc);
    expect(adapter.getStoredUpdatesCount(docName)).toBe(1);
    expect(adapter.hasStoredSnapshot(docName)).toBe(false);

    // Store update 2
    array.push(['node_2']);
    adapter.storeUpdate(docName, Y.encodeStateAsUpdate(doc), doc);
    expect(adapter.getStoredUpdatesCount(docName)).toBe(2);
    expect(adapter.hasStoredSnapshot(docName)).toBe(false);

    // Store update 3 -> reaches threshold (3), should trigger auto-compaction
    array.push(['node_3']);
    adapter.storeUpdate(docName, Y.encodeStateAsUpdate(doc), doc);

    // Compaction should have collapsed delta updates into 1 snapshot BLOB and wiped delta rows
    expect(adapter.hasStoredSnapshot(docName)).toBe(true);
    expect(adapter.getStoredUpdatesCount(docName)).toBe(0);

    // Verify fresh document loads cleanly from compacted snapshot
    const recoveredDoc = new Y.Doc();
    adapter.loadDocument(docName, recoveredDoc);

    expect(recoveredDoc.getArray('nodes').toArray()).toEqual(['node_1', 'node_2', 'node_3']);
  });

  it('survives process restart with disk-backed SQLite file', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-crdt-test-'));
    const dbPath = path.join(tempDir, 'collab-restart.sqlite');

    try {
      const docName = 'tenant_local/doc_persistent';

      // --- Generation 1 ---
      const adapter1 = new YjsSqlitePersistenceAdapter({ dbPath });
      const doc1 = new Y.Doc();
      doc1.getText('body').insert(0, 'Gen 1 Content');
      adapter1.storeUpdate(docName, Y.encodeStateAsUpdate(doc1), doc1);
      adapter1.compactDocument(docName, doc1);
      adapter1.close();

      // --- Generation 2 (after restart) ---
      const adapter2 = new YjsSqlitePersistenceAdapter({ dbPath });
      const doc2 = new Y.Doc();
      adapter2.loadDocument(docName, doc2);
      expect(doc2.getText('body').toString()).toBe('Gen 1 Content');

      // Append more in Gen 2
      doc2.getText('body').insert(doc2.getText('body').length, ' + Gen 2 Delta');
      adapter2.storeUpdate(docName, Y.encodeStateAsUpdate(doc2), doc2);
      adapter2.close();

      // --- Generation 3 ---
      const adapter3 = new YjsSqlitePersistenceAdapter({ dbPath });
      const doc3 = new Y.Doc();
      adapter3.loadDocument(docName, doc3);
      expect(doc3.getText('body').toString()).toBe('Gen 1 Content + Gen 2 Delta');
      adapter3.close();
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

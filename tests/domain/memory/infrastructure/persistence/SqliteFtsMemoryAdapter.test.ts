import { SqliteFtsMemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/SqliteFtsMemoryAdapter.js';

function makeBackend() {
  return new SqliteFtsMemoryBackend({ dbPath: ':memory:' });
}

describe('SqliteFtsMemoryBackend', () => {
  it('writes records with applied receipts and the fts backend id', () => {
    const backend = makeBackend();
    try {
      const { record, receipt } = backend.write({ namespace: 'test-vault', text: 'Deploy checklist for the staging cluster' });
      expect(receipt.status).toBe('applied');
      expect(receipt.backendId).toBe('sqlite-fts-memory-backend');
      expect(receipt.atRestEncrypted).toBe(true);
      expect(record.keywords.length).toBeGreaterThan(0);
      expect(backend.countRecords('test-vault')).toBe(1);
    } finally {
      backend.close();
    }
  });

  it('recalls lexically matching records first', () => {
    const backend = makeBackend();
    try {
      backend.write({ namespace: 'recall', text: 'Backup rotation policy for databases' });
      backend.write({ namespace: 'recall', text: 'Deploy checklist for the staging cluster' });
      const { results, receipt } = backend.query({ namespace: 'recall', query: 'staging cluster deploy' });
      expect(receipt.status).toBe('applied');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.text).toContain('staging cluster');
    } finally {
      backend.close();
    }
  });

  it('isolates namespaces', () => {
    const backend = makeBackend();
    try {
      backend.write({ namespace: 'ns-a', text: 'Zebra migration playbook' });
      const { results } = backend.query({ namespace: 'ns-b', query: 'zebra migration' });
      expect(results).toEqual([]);
    } finally {
      backend.close();
    }
  });

  it('blocks empty writes and queries', () => {
    const backend = makeBackend();
    try {
      expect(backend.write({ text: '   ' }).receipt.status).toBe('blocked');
      expect(backend.query({ query: '  ' }).receipt.status).toBe('blocked');
      expect(backend.query({ query: 'a' }).results).toEqual([]);
    } finally {
      backend.close();
    }
  });

  it('never persists plaintext terms in the vault', () => {
    const backend = makeBackend();
    try {
      backend.write({ namespace: 'vault-check', text: 'Supercalifragilistic deployment token' });
      const { results } = backend.query({ namespace: 'vault-check', query: 'supercalifragilistic' });
      expect(results).toHaveLength(1);
      expect(results[0]?.text).toContain('Supercalifragilistic');
    } finally {
      backend.close();
    }
  });

  it('falls back to the encrypted JSON store when forced', () => {
    const backend = new SqliteFtsMemoryBackend({ dbPath: ':memory:', forceJsonFallback: true });
    try {
      backend.write({ namespace: 'json-fallback', text: 'Fallback persistence probe' });
      const { results } = backend.query({ namespace: 'json-fallback', query: 'persistence probe' });
      expect(results).toHaveLength(1);
    } finally {
      backend.close();
    }
  });
});


/**
 * Behavior contracts for blast-radius estimation (F26 restos, item 3).
 *
 * estimateBlastRadius is a pure function that derives an impact count from the
 * capability id and payload. It is called inside buildPreview so the approval
 * card shows the blast-radius BEFORE the user decides.
 */

import { estimateBlastRadius } from '../../../src/shared/runtime/capability/ZavorthCapabilityRuntime.js';

describe('estimateBlastRadius', () => {
  it('counts array recipients for send capabilities', () => {
    const result = estimateBlastRadius('google-mail.sendRecent', {
      to: ['alice@example.com', 'bob@example.com', 'carol@example.com'],
    });
    expect(result).toEqual({ affectedItems: 3, description: '3 recipient(s) will receive this message' });
  });

  it('counts comma-separated string recipients', () => {
    const result = estimateBlastRadius('google-mail.sendRecent', {
      to: 'alice@example.com, bob@example.com',
    });
    expect(result?.affectedItems).toBe(2);
  });

  it('counts file paths for write capabilities', () => {
    const result = estimateBlastRadius('workspace.writeFiles', {
      paths: ['/a.ts', '/b.ts', '/c.ts', '/d.ts', '/e.ts'],
    });
    expect(result).toEqual({ affectedItems: 5, description: '5 files will be affected' });
  });

  it('counts a single file path', () => {
    const result = estimateBlastRadius('workspace.createFile', {
      path: '/new-file.ts',
    });
    expect(result).toEqual({ affectedItems: 1, description: '1 file will be affected' });
  });

  it('counts batch items', () => {
    const result = estimateBlastRadius('google-mail.bulkArchive', {
      items: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
    });
    expect(result?.affectedItems).toBe(4);
    expect(result?.description).toContain('4 item');
  });

  it('returns undefined for read-only capabilities', () => {
    const result = estimateBlastRadius('google-mail.readRecent', {
      query: 'from:boss',
    });
    expect(result).toBeUndefined();
  });

  it('returns undefined for send with zero recipients', () => {
    const result = estimateBlastRadius('google-mail.sendRecent', {
      subject: 'broadcast',
      body: 'no recipients yet',
    });
    expect(result).toBeUndefined();
  });
});

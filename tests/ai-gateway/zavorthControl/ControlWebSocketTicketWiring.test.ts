import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';


const zavorthControlDir = join(
  __dirname,
  '../../../src/ai-gateway/app/(zavorthControl)/control',
);

function listZavorthControlSourceFiles(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('__')) continue;
    const entryPath = join(dir, entry);
    if (statSync(entryPath).isDirectory()) {
      listZavorthControlSourceFiles(entryPath, files);
    } else if (/\.(ts|tsx)$/.test(entryPath)) {
      files.push(entryPath);
    }
  }
  return files;
}

function readZavorthControlSources(dir: string): string {
  return listZavorthControlSourceFiles(dir)
    .map((entryPath) => readFileSync(entryPath, 'utf8'))
    .join('\n');
}

/** Files under the ZavorthControl app that open browser WebSocket sessions. */
function filesOpeningWebSocketSessions(dir: string): string[] {
  return listZavorthControlSourceFiles(dir)
    .filter((entryPath) => readFileSync(entryPath, 'utf8').includes('new WebSocket'))
    .map((entryPath) => relative(zavorthControlDir, entryPath).replace(/\\/g, '/'));
}

describe('ZavorthControl browser transport security', () => {
  it('does not expose gateway tokens or open browser WebSocket sessions from the ZavorthControl app', () => {
    const sources = readZavorthControlSources(zavorthControlDir);

    expect(sources).not.toContain('/api/auth/ticket');
    expect(sources).not.toContain('url.searchParams.set("token"');
    expect(sources).not.toContain('url.searchParams.set("ticket"');

    // The canvas collaboration bridge is the single sanctioned browser WebSocket
    // channel (Yjs awareness presence over the collaboration endpoint); every
    // other surface must stay free of client-side WebSocket sessions.
    expect(filesOpeningWebSocketSessions(zavorthControlDir)).toEqual([
      'zavorth-control/collab/CanvasCollabClient.ts',
    ]);
  });
});

import { describe, expect, test, beforeEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { attachCompanionVigilanceSources, CompanionServiceTokens } from '../../../src/bootstrap/companionComposition.js';
import { ServiceRegistry } from '../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../src/bootstrap/ServiceTokens.js';
import type { IVigilanceSource } from '../../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';

describe('attachCompanionVigilanceSources — born-connected vigilance', () => {
  let registered: IVigilanceSource[];
  let originalCwd: string;

  beforeEach(() => {
    registered = [];
    originalCwd = process.cwd();
  });

  test('registers sources ONLY for connected servers; the on-connect hook activates the rest live and idempotently', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-born-'));
    fs.mkdirSync(path.join(dir, 'config'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'config', 'vigilance-sources.json'),
      JSON.stringify([
        { sourceId: 'gmail.unread', mcpServer: 'gmail', collectTool: 'gmail_list_unread' },
        { sourceId: 'gdrive.recent', mcpServer: 'gdrive', collectTool: 'search' },
      ]),
    );

    const mcpRuntime = {
      readSnapshot: () => ({
        entries: [
          { id: 'gmail', status: 'connected' },
          { id: 'gdrive', status: 'disabled' },
        ],
      }),
    };
    const vigilance = {
      registerSource: (source: IVigilanceSource) => {
        registered.push(source);
      },
    };
    ServiceRegistry.register(ServiceTokens.FoundationMcpRuntimeService, mcpRuntime as never, { allowOverride: true });

    process.chdir(dir);
    try {
      attachCompanionVigilanceSources(vigilance);
    } finally {
      process.chdir(originalCwd);
    }

    expect(registered.map((source) => source.sourceId)).toEqual(['gmail.unread']);

    expect(ServiceRegistry.has(CompanionServiceTokens.ConnectorVigilanceOnConnect)).toBe(true);
    const onConnect = ServiceRegistry.get(CompanionServiceTokens.ConnectorVigilanceOnConnect) as (serverId: string) => void;

    onConnect('gdrive');
    expect(registered.map((source) => source.sourceId)).toEqual(['gmail.unread', 'gdrive.recent']);

    onConnect('gdrive');
    expect(registered).toHaveLength(2);
  });
});

import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../../../../../../src/shared/config/index';
import { Database } from '../../../../../../../src/shared/infrastructure/storage/Database';
import { MemoryService } from '../../../../../../../src/domain/memory/infrastructure/persistence/MemoryService';
import { SnippetService } from '../../../../../../../src/application/services/SnippetService.js';
import { ChannelCommandParser } from '../../../../../../../src/domain/channels/application/commands/ChannelCommandParser';
import { TelegramChainController } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramChainController';
import { memoryScopeProvider } from '../../../../../../../src/domain/memory/application/scope/MemoryScopeProvider.js';
import { createMemoryCitation } from '../../../../../../../src/domain/memory/domain/MemoryCitation.js';

const CITATION = createMemoryCitation({
  origin: 'owner',
  eventIds: ['test-event'],
  references: ['test:memory'],
});

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


// resolveChainTemplates constructs its own SQLite-backed MemoryService and
// SnippetService internally, so the real database must be exercised here
// (no seam exists to inject fixtures). First-use database creation plus
// migrations on Windows CI regularly approach the 5s default under parallel
// load; this suite only needs a bounded wait, never coverage removal.
jest.setTimeout(30000);

describe('TelegramChainController', () => {
  const originalDbPath = config.dbPath;
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-chain-'));
    (asPartial(config)).dbPath = path.join(tempDir, 'chain.db');
  });

  afterEach(() => {
    ((asPartial(Database)).instance as Database | null)?.close?.();
    (asPartial(config)).dbPath = originalDbPath;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function createController() {
    return new TelegramChainController({
      parser: new ChannelCommandParser(),
      processTextMessage: jest.fn().mockResolvedValue(undefined),
      truncateForTelegram: (content: string) => content,
    });
  }

  it('supports aliases, memory and snippet placeholders across chain steps', async () => {
    const memory = new MemoryService();
    const snippets = new SnippetService();
    // The controller reads the scopes of the runtime profile, so the fixture
    // is written in one of them: a memory in another scope is invisible by
    // design, not by accident.
    const [scopeId] = await memoryScopeProvider().recallScopeIds();
    await memory.remember('42', 'workspace_preferido', 'C:/workspace/zavorth', 'workspace', {
      scopeId,
      citation: CITATION,
    });
    await snippets.save('42', 'saudacao', 'ola mundo');

    const controller = createController();
    const artifacts = [
      {
        index: 1,
        alias: 'search',
        command: '/research zavorth',
        output: 'Detailed summary of Zavorth',
        summary: 'Short summary of Zavorth',
      },
    ];

    const resolved = await controller.resolveChainTemplates(
      '/snippet save contexto {{var:pesquisa}} | {{memory:workspace_preferido}} | {{snippet:saudacao}} | {{step1.summary}}',
      artifacts,
      '42',
    );

    expect(resolved).toContain('Short summary of Zavorth');
    expect(resolved).toContain('C:/workspace/zavorth');
    expect(resolved).toContain('ola mundo');
    expect(resolved).toContain('Short summary of Zavorth');
  });

  it('parses aliases declared with =>', () => {
    const controller = createController();

    expect(controller.parseChainSegment('/research zavorth => pesquisa')).toEqual({
      command: '/research zavorth',
      alias: 'pesquisa',
    });
  });
});

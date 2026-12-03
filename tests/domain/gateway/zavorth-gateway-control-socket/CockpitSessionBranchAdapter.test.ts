import { CockpitDatabase } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/cockpit/CockpitDatabase.js';
import { CockpitSessionBranchAdapter } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/cockpit/CockpitSessionBranchAdapter.js';

describe('CockpitSessionBranchAdapter', () => {
  let db: CockpitDatabase;

  beforeEach(() => {
    db = new CockpitDatabase({ dbPath: ':memory:' });
  });

  afterEach(() => {
    db.close();
  });

  it('normalizes external tool result messages to the canonical tool transcript role', () => {
    const adapter = new CockpitSessionBranchAdapter({
      db,
      now: () => 1_700_000_000_000,
    });

    adapter.syncExternalMessages('session-external', [
      { id: 'assistant-1', role: 'assistant', content: 'Calling a tool' },
      { id: 'tool-result-1', role: 'toolResult', content: 'Tool output' },
      { id: 'tool-1', role: 'tool', content: 'Existing tool message' },
    ]);

    expect(
      adapter.getActiveMessages('session-external').map((message) => ({
        id: message.id,
        role: message.role,
      })),
    ).toEqual([
      { id: 'assistant-1', role: 'assistant' },
      { id: 'tool-result-1', role: 'tool' },
      { id: 'tool-1', role: 'tool' },
    ]);
  });
});

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { SessionPersistenceService } from '../../../src/storage/SessionPersistenceService.js';
import { AutonomousMemorySessionLifecycleBridge } from '../../../src/domain/memory/application/domain/memory/application/services/AutonomousMemorySessionLifecycleBridge.js';
import { AutonomousMemoryConsolidationService } from '../../../src/domain/memory/application/domain/memory/application/services/AutonomousMemoryConsolidationService.js';

describe('AutonomousMemorySessionLifecycle', () => {
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-lifecycle-test-'));
    SessionPersistenceService.resetForTesting();
    AutonomousMemorySessionLifecycleBridge.teardown();
  });

  afterEach(() => {
    AutonomousMemorySessionLifecycleBridge.teardown();
    SessionPersistenceService.resetForTesting();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  it('emits lifecycle events for created, updated, and closed sessions', () => {
    const events: string[] = [];
    const unsubscribe = SessionPersistenceService.onLifecycle((event, session) => {
      events.push(`${event}:${session.id}`);
    });

    const session = SessionPersistenceService.createSession({ title: 'Test Lifecycle' });
    expect(events).toContain(`created:${session.id}`);

    SessionPersistenceService.updateSession(session.id, { title: 'Updated Title' });
    expect(events).toContain(`updated:${session.id}`);

    SessionPersistenceService.closeSession(session.id);
    expect(events).toContain(`closed:${session.id}`);

    unsubscribe();
  });

  it('triggers autonomous memory consolidation in background when session is closed', async () => {
    const consolidateSpy = jest.spyOn(AutonomousMemoryConsolidationService.prototype, 'consolidate');

    AutonomousMemorySessionLifecycleBridge.initialize(tempRoot);

    const session = SessionPersistenceService.createSession({
      title: 'Session With Engineering Decisions',
      messages: [
        {
          role: 'user',
          content: 'We must use strict TypeScript with no any for all API endpoints.',
        },
      ],
    });

    SessionPersistenceService.closeSession(session.id);

    // Wait for setImmediate to execute background consolidation
    await new Promise((resolve) => setImmediate(resolve));

    expect(consolidateSpy).toHaveBeenCalled();
    consolidateSpy.mockRestore();
  });
});

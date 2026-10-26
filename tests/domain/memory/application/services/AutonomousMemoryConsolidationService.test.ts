import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { AutonomousMemoryConsolidationService } from '../../../../../src/domain/memory/application/services/AutonomousMemoryConsolidationService.js';
import { ProjectEvolutionMemoryService } from '../../../../../src/shared/infrastructure/storage/ProjectEvolutionMemoryService.js';
import { SessionPersistenceService, type StoredSession } from '../../../../../src/shared/infrastructure/storage/SessionPersistenceService.js';

describe('AutonomousMemoryConsolidationService', () => {
  let service: AutonomousMemoryConsolidationService;
  let tempRoot: string;
  const ses1 = 'ses_dream_test_1';
  const ses2 = 'ses_dream_test_2';
  const ses3 = 'ses_dream_contradict_1';
  const ses4 = 'ses_dream_contradict_2';

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dream-test-'));
    service = new AutonomousMemoryConsolidationService({ projectRoot: tempRoot });

    const s1: StoredSession = {
      id: ses1,
      title: 'Session 1',
      createdAt: Date.now() - 5000,
      updatedAt: Date.now(),
      messages: [
        { role: 'user', content: 'We must adhere to domain-driven design and strict typescript.' },
      ],
      todos: [],
    };

    const s2: StoredSession = {
      id: ses2,
      title: 'Session 2',
      createdAt: Date.now() - 2000,
      updatedAt: Date.now(),
      messages: [
        { role: 'user', content: 'Remember that DDD boundary checks and strict typescript are mandatory.' },
      ],
      todos: [],
    };

    SessionPersistenceService.saveSession(s1);
    SessionPersistenceService.saveSession(s2);
  });

  afterEach(() => {
    SessionPersistenceService.deleteSession(ses1);
    SessionPersistenceService.deleteSession(ses2);
    SessionPersistenceService.deleteSession(ses3);
    SessionPersistenceService.deleteSession(ses4);
    ProjectEvolutionMemoryService.clearRules();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Cleanup fail-safe
    }
  });

  it('scans past sessions, consolidates recurring facts, and updates MEMORY.md', () => {
    const report = service.consolidate({
      minOccurrences: 2,
      minConfidence: 0.6,
      projectRoot: tempRoot,
    });

    expect(report.sessionsScanned).toBeGreaterThanOrEqual(2);
    expect(report.factsExtracted.length).toBeGreaterThan(0);

    const dddFact = report.factsExtracted.find((f) => f.rule.includes('Domain-Driven Design'));
    expect(dddFact).toBeDefined();
    expect(dddFact?.occurrenceCount).toBeGreaterThanOrEqual(2);

    expect(fs.existsSync(report.memoryFilePath)).toBe(true);
    const mdContent = fs.readFileSync(report.memoryFilePath, 'utf8');
    expect(mdContent).toContain('Project Consolidated Long-Term Memory');
    expect(mdContent).toContain('Domain-Driven Design');
  });

  it('archives contradicted rules on disk without deleting them when no graphStore is injected', () => {
    ProjectEvolutionMemoryService.clearRules();
    const initialRule = ProjectEvolutionMemoryService.addRule(
      'testing',
      'Use Jest for testing desktop frontend components and backend services.',
    );

    const s3: StoredSession = {
      id: ses3,
      title: 'Session Vitest A',
      createdAt: Date.now() - 4000,
      updatedAt: Date.now(),
      messages: [{ role: 'user', content: 'We must use vitest for desktop frontend components.' }],
      todos: [],
    };
    const s4: StoredSession = {
      id: ses4,
      title: 'Session Vitest B',
      createdAt: Date.now() - 1000,
      updatedAt: Date.now(),
      messages: [{ role: 'user', content: 'Vitest desktop testing is now the standard for all UI work.' }],
      todos: [],
    };
    SessionPersistenceService.saveSession(s3);
    SessionPersistenceService.saveSession(s4);

    const report = service.consolidate({
      minOccurrences: 2,
      minConfidence: 0.6,
      projectRoot: tempRoot,
    });

    expect(report.factsSuperseded).toBeGreaterThanOrEqual(1);

    // Contradicted rule remains on disk, archived with a successor chain
    const allRules = ProjectEvolutionMemoryService.listRules({ includeSuperseded: true });
    const archived = allRules.find((r) => r.id === initialRule.id);
    expect(archived).toBeDefined();
    expect(archived?.status).toBe('superseded');
    expect(archived?.supersededBy).toBeDefined();
    expect(archived?.supersededAt).toBeDefined();

    // Default listing excludes the archived rule; the successor is active
    const activeRules = ProjectEvolutionMemoryService.listRules();
    expect(activeRules.some((r) => r.id === initialRule.id)).toBe(false);
    const vitestRule = activeRules.find((r) => r.rule.toLowerCase().includes('vitest'));
    expect(vitestRule).toBeDefined();
    expect(archived?.supersededBy).toBe(vitestRule?.id);
  });
});

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DialectLearningService } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/DialectLearningService.js';
import { DialectPackRegistry } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/DialectPackRegistry.js';
import { ZavorthUniversalToolCallingAdapterService } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';

const UNRECOGNIZED = 'Sure, calling: {"ferramenta": "read_file", "parametros": {"path": "a.txt", "secret": "API_KEY_123", "personalNote": "user private data"}}';

describe('DialectLearningService (privacy-safe, local-only)', () => {
  let dir: string;
  let stateFile: string;
  let learnedDir: string;

  beforeEach(() => {
    DialectLearningService.resetForTests();
    DialectPackRegistry.resetForTests();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dialect-learn-'));
    stateFile = path.join(dir, 'learning.json');
    learnedDir = path.join(dir, 'learned');
  });

  afterEach(() => {
    DialectLearningService.resetForTests();
    DialectPackRegistry.resetForTests();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const service = () => DialectLearningService.getInstance({
    stateFilePath: stateFile,
    learnedDir,
    promotionThreshold: 3,
  });

  it('records only the key signature, never argument values or surrounding text', () => {
    const learner = service();
    learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });
    learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });

    const persisted = fs.readFileSync(stateFile, 'utf8');
    expect(persisted).toContain('ferramenta');
    expect(persisted).toContain('parametros');
    // privacy invariants: values and surrounding prose must not be persisted
    expect(persisted).not.toContain('read_file');
    expect(persisted).not.toContain('a.txt');
    expect(persisted).not.toContain('API_KEY_123');
    expect(persisted).not.toContain('secret');
    expect(persisted).not.toContain('personalNote');
    expect(persisted).not.toContain('user private data');
    expect(persisted).not.toContain('Sure, calling');
  });

  it('does not promote before the threshold', () => {
    const learner = service();
    expect(learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED })).toBeNull();
    expect(learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED })).toBeNull();
    expect(learner.getStats().observedSignatures).toBe(1);
    expect(learner.getStats().promotedSignatures).toBe(0);
    expect(fs.existsSync(learnedDir)).toBe(false);
  });

  it('promotes to a learned pack at threshold and extraction understands it from then on', async () => {
    const learner = service();
    learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });
    learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });
    const promotedId = learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });

    expect(promotedId).toMatch(/^learned-[a-f0-9]{12}$/);
    expect(learner.getStats().promotedSignatures).toBe(1);

    const packFile = path.join(learnedDir, `${promotedId}.json`);
    expect(fs.existsSync(packFile)).toBe(true);
    const packContent = fs.readFileSync(packFile, 'utf8');
    expect(packContent).toContain('"ferramenta"');
    expect(packContent).not.toContain('API_KEY_123');
    expect(packContent).not.toContain('user private data');

    // registry hot-loads the learned pack into extraction
    const registry = DialectPackRegistry.getInstance({ packsDir: null, learnedDir });
    const adapter = new ZavorthUniversalToolCallingAdapterService();
    const result = adapter.extractToolInvocations(UNRECOGNIZED, {
      offeredTools: ['read_file'],
      packRegistry: registry,
    });
    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0].name).toBe('read_file');
    expect(result.dialects).toContain(`pack:${promotedId}`);
  });

  it('does not double-promote across process restarts', () => {
    service().recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });
    service().recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });
    service().recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED });

    DialectLearningService.resetForTests();
    const learner2 = service();
    expect(learner2.getStats().promotedSignatures).toBe(1);
    expect(learner2.recordObservation({ providerName: 'p', modelName: 'm', rawText: UNRECOGNIZED })).toBeNull();
    expect(fs.readdirSync(learnedDir)).toHaveLength(1);
  });

  it('ignores text without a plausible tool-invocation shape', () => {
    const learner = service();
    expect(learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: 'just a normal answer' })).toBeNull();
    expect(learner.recordObservation({ providerName: 'p', modelName: 'm', rawText: '{"count": 42}' })).toBeNull();
    expect(learner.getStats().observedSignatures).toBe(0);
  });
});

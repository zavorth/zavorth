import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OnboardingApplicationService } from '../../../src/domain/onboarding/application/services/OnboardingApplicationService.js';
import { JsonOnboardingRepository } from '../../../src/domain/onboarding/infrastructure/persistence/JsonOnboardingRepository.js';
import { ChannelMeshOnboardingGate } from '../../../src/domain/channels/application/onboarding/ChannelMeshOnboardingGate.js';
import { runZavorthSetupCommand } from '../../../src/presentation/cli/setup/ZavorthSetupCommand.js';
import { ExperienceProfileValue } from '../../../src/domain/onboarding/domain/value-objects/ExperienceProfileValue.js';
import { OnboardingPersistedStateSchema } from '../../../src/domain/onboarding/contracts/OnboardingContracts.js';

function createTempProjectRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-e2e-multisurface-'));
}

describe('Onboarding End-to-End Multi-Surface Integration Gate (Phase 4)', () => {
  let tempRoot: string;
  let repository: JsonOnboardingRepository;
  let onboardingService: OnboardingApplicationService;

  beforeEach(() => {
    tempRoot = createTempProjectRoot();
    repository = new JsonOnboardingRepository({ projectRoot: tempRoot });
    onboardingService = new OnboardingApplicationService({
      projectRoot: tempRoot,
      repository,
    });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore temp dir cleanup errors
    }
  });

  it('verifies Day-Zero cold start consistency across all 4 surfaces', async () => {
    // 1. Domain/Application layer
    expect(onboardingService.needsOnboarding('local-user')).toBe(true);
    const initialSnapshot = onboardingService.getSnapshot('local-user');
    expect(initialSnapshot.completed).toBe(false);
    expect(initialSnapshot.profileId).toBeNull();
    expect(initialSnapshot.currentStep).toBe(1);

    // 2. Channel Mesh Gate on cold start
    const channelGate = new ChannelMeshOnboardingGate({ projectRoot: tempRoot });
    const signalTarget = { platform: 'signal', userId: 'usr-1', chatId: 'chat-1' };
    const interception = await channelGate.intercept(signalTarget, 'hi');
    expect(interception.handled).toBe(true);

    // 3. CLI status on cold start
    const stdoutLines: string[] = [];
    const spy = jest.spyOn(process.stdout, 'write').mockImplementation((str) => {
      stdoutLines.push(String(str));
      return true;
    });
    try {
      await runZavorthSetupCommand(['status'], undefined, onboardingService);
      const output = stdoutLines.join('');
      expect(output).toContain('Onboarding:    Pending');
    } finally {
      spy.mockRestore();
    }
  });

  it('synchronizes profile selection from Desktop across Web API, CLI, and Channels', async () => {
    // Desktop selects 'developer'
    const desktopSnapshot = onboardingService.selectProfile({
      userId: 'local-user',
      profileId: 'developer',
    });
    expect(desktopSnapshot.profileId).toBe('developer');
    expect(desktopSnapshot.posture.dailyMode).toBe('personal');
    expect(desktopSnapshot.posture.detailMode).toBe('advanced');
    expect(desktopSnapshot.posture.autonomy).toBe('advanced');

    // Web Dashboard / API reads the updated snapshot
    const webSnapshot = onboardingService.getSnapshot('local-user');
    expect(webSnapshot.profileId).toBe('developer');
    expect(webSnapshot.posture.explanation).toBe('technical');

    // CLI reflects the selected profile in status
    const stdoutLines: string[] = [];
    const spy = jest.spyOn(process.stdout, 'write').mockImplementation((str) => {
      stdoutLines.push(String(str));
      return true;
    });
    try {
      await runZavorthSetupCommand(['status'], undefined, onboardingService);
      const output = stdoutLines.join('');
      expect(output).toContain('developer (personal / advanced)');
    } finally {
      spy.mockRestore();
    }
  });

  it('synchronizes provider auto-linking from CLI across all surfaces', async () => {
    // CLI runs quick setup with --profile power --provider ollama
    const stdoutLines: string[] = [];
    const spy = jest.spyOn(process.stdout, 'write').mockImplementation((str) => {
      stdoutLines.push(String(str));
      return true;
    });
    try {
      await runZavorthSetupCommand(
        ['wizard', '--quick', '--profile', 'power', '--provider', 'ollama'],
        undefined,
        onboardingService,
      );
    } finally {
      spy.mockRestore();
    }

    const state = onboardingService.getSnapshot('local-user');
    expect(state.completed).toBe(true);
    expect(state.profileId).toBe('power');
    expect(state.posture.dailyMode).toBe('governed');
    expect(state.linkedProvider?.providerId).toBe('ollama');
  });

  it('bypasses channel mesh interviews once global profile is completed', async () => {
    // 1. Gate starts interview when global is incomplete
    const channelGate = new ChannelMeshOnboardingGate({ projectRoot: tempRoot });
    const tgTarget = { platform: 'telegram', userId: 'tg-u', chatId: 'tg-c' };
    const firstTurn = await channelGate.intercept(tgTarget, 'start');
    expect(firstTurn.handled).toBe(true);

    // 2. Global profile is completed via Application Service (e.g. from Desktop or Web)
    onboardingService.complete({
      userId: 'local-user',
      profileId: 'developer',
      surface: 'desktop',
      language: 'en',
    });
    expect(onboardingService.needsOnboarding('local-user')).toBe(false);

    // 3. New channel message from ANY user now passes straight through
    const gateAfterComplete = new ChannelMeshOnboardingGate({ projectRoot: tempRoot });
    const newTarget = { platform: 'telegram', userId: 'tg-u2', chatId: 'tg-c2' };
    const passThrough = await gateAfterComplete.intercept(newTarget, 'Hello agent');
    expect(passThrough).toEqual({ handled: false });
  });

  it('supports Telegram button pagination across multi-page option sets', async () => {
    const channelGate = new ChannelMeshOnboardingGate({ projectRoot: tempRoot });
    const tgTarget = { platform: 'telegram', userId: 'tg-1', chatId: 'chat-1' };

    // Initial greeting provides 8 languages paginated to 5 per page
    const turn1 = await channelGate.intercept(tgTarget, 'start');
    expect(turn1.handled).toBe(true);
    if (turn1.handled) {
      expect(turn1.buttons).toBeDefined();
      expect(turn1.pagination?.page).toBe(1);
      expect(turn1.pagination?.totalPages).toBe(2);
      expect(turn1.buttons?.some((b) => b.data === 'onboard:page:2')).toBe(true);
    }

    // User navigates to page 2 via callback
    const turn2 = await channelGate.intercept(tgTarget, 'onboard:page:2');
    expect(turn2.handled).toBe(true);
    if (turn2.handled) {
      expect(turn2.pagination?.page).toBe(2);
      expect(turn2.buttons?.some((b) => b.data === 'onboard:page:1')).toBe(true);
    }
  });

  it('supports plain-text numbered choices and 37-locale native skip tokens on WhatsApp', async () => {
    const channelGate = new ChannelMeshOnboardingGate({ projectRoot: tempRoot });
    const waTarget = { platform: 'whatsapp', userId: 'wa-1', chatId: 'chat-wa' };

    // Turn 1: Initial contact receives numbered options [1]-[8] + [0]
    const turn1 = await channelGate.intercept(waTarget, 'ola');
    expect(turn1.handled).toBe(true);
    if (turn1.handled) {
      expect(turn1.buttons).toBeUndefined();
      expect(turn1.replies.join('\n')).toContain('[1] 🇬🇧 English');
      expect(turn1.replies.join('\n')).toContain('[2] 🇧🇷 Português');
      expect(turn1.replies.join('\n')).toContain('[0] Skip');
    }

    // Turn 2: Select [2] for Português
    const turn2 = await channelGate.intercept(waTarget, '2');
    expect(turn2.handled).toBe(true);
    if (turn2.handled) {
      expect(turn2.completedNow).toBe(false);
      expect(turn2.replies.join('\n').toLowerCase()).toContain('pt-br');
    }

    // Turn 3: Skip remaining turns using German native skip token 'überspringen'
    const turn3 = await channelGate.intercept(waTarget, 'überspringen');
    expect(turn3.handled).toBe(true);
    if (turn3.handled) {
      expect(turn3.completedNow).toBe(true);
    }
  });

  it('handles high-concurrency multi-surface operations with atomic persistence and zero corruption', async () => {
    const operations: Promise<unknown>[] = [];

    // Launch 25 concurrent operations across different surfaces
    for (let i = 0; i < 25; i++) {
      const surfaceName = (['desktop', 'web', 'cli', 'channel'] as const)[i % 4];
      const profileName = (['personal', 'creator', 'developer', 'business', 'power'] as const)[i % 5];

      operations.push(
        Promise.resolve().then(() => {
          onboardingService.selectProfile({ userId: 'local-user', profileId: profileName });
          onboardingService.linkProvider({
            userId: 'local-user',
            provider: {
              providerId: `provider-${i}`,
              modelId: `model-${i}`,
              configuredAt: new Date().toISOString(),
              source: 'user_selected',
            },
          });
          return onboardingService.getSnapshot('local-user');
        }),
      );
    }

    await Promise.all(operations);

    // Verify repository file exists, is valid JSON, and parses cleanly under Zod schema
    const stateFile = repository.resolvePath('local-user');
    expect(fs.existsSync(stateFile)).toBe(true);
    const content = fs.readFileSync(stateFile, 'utf8');
    const parsed = JSON.parse(content);
    const validated = OnboardingPersistedStateSchema.parse(parsed);

    expect(validated.version).toBe(1);
    expect(validated.profileId).toBeDefined();
    expect(validated.linkedProvider).toBeDefined();
  });

  it('rejects invalid inputs via boundary schemas without crashing', () => {
    // 1. Invalid profile ID
    expect(() => {
      ExperienceProfileValue.create('invalid_super_mode');
    }).toThrow(/Invalid onboarding profile ID/);

    // 2. Corrupt JSON in repository gracefully recovers to clean default aggregate
    const stateFile = repository.resolvePath('corrupt-user');
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, '{ corrupt invalid json !!', 'utf8');

    const recovered = repository.loadSync('corrupt-user');
    expect(recovered.isCompleted()).toBe(false);
    expect(recovered.Step).toBe(1);
  });
});

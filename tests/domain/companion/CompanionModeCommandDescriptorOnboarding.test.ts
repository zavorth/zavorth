import { afterAll, describe, expect, jest, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ServiceRegistry } from '../../../src/bootstrap/ServiceRegistry.js';
import { CompanionOnboardingToken } from '../../../src/bootstrap/companionOnboardingToken.js';
import { CompanionOnboardingService } from '../../../src/domain/channels/companion/application/services/CompanionOnboardingService.js';
import { CompanionProfileService } from '../../../src/domain/channels/companion/application/services/CompanionProfileService.js';
import type {
  CompanionDiscoveryCandidate,
  ICompanionDiscoverySource,
} from '../../../src/domain/channels/companion/contracts/CompanionProfileContracts.js';
import { CompanionModeCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/CompanionModeCommandDescriptor.js';

const tempRoots: string[] = [];

function makeStorageRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-onboarding-cmd-'));
  tempRoots.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

class StaticDiscoverySource implements ICompanionDiscoverySource {
  public constructor(
    public readonly sourceKind: CompanionDiscoveryCandidate['kind'],
    private readonly entries: readonly { readonly id: string; readonly label: string }[],
  ) {}

  public async discover(): Promise<CompanionDiscoveryCandidate[]> {
    return this.entries.map((entry) => ({ kind: this.sourceKind, id: entry.id, label: entry.label }));
  }
}

function makeOnboarding(storageRoot: string): CompanionOnboardingService {
  return new CompanionOnboardingService({
    profileService: new CompanionProfileService({ storageRoot }),
    discoverySources: [
      new StaticDiscoverySource('connector', [
        { id: 'gmail', label: 'gmail' },
        { id: 'slack', label: 'slack' },
      ]),
      new StaticDiscoverySource('repository', [{ id: 'repos/zavorth', label: 'zavorth' }]),
    ],
    now: () => new Date('2026-10-26T09:00:00.000Z'),
  });
}

describe('CompanionModeCommandDescriptor onboarding verbs (U0.5)', () => {
  test('without the booted composition, setup and apply fail with SERVICE_UNAVAILABLE', async () => {
    const descriptor = new CompanionModeCommandDescriptor();

    const setup = await descriptor.execute({ _: ['setup'] });
    expect(setup.success).toBe(false);
    expect(setup.error).toBe('SERVICE_UNAVAILABLE');
    expect(setup.message).toBe('Thea onboarding requires the booted companion composition.');

    const apply = await descriptor.execute({ action: 'apply' });
    expect(apply.success).toBe(false);
    expect(apply.error).toBe('SERVICE_UNAVAILABLE');
  });

  test('setup returns the proposal card from the registered onboarding service', async () => {
    const storageRoot = makeStorageRoot();
    const disposer = ServiceRegistry.registerDisposable(
      CompanionOnboardingToken,
      makeOnboarding(storageRoot),
    );
    try {
      const descriptor = new CompanionModeCommandDescriptor();

      const result = await descriptor.execute({ _: ['setup'] });

      expect(result.success).toBe(true);
      expect(result.message).toBe('Thea setup proposal ready.');
      expect(result.formattedOutput).toContain('Thea companion setup proposal');
      expect(result.formattedOutput).toContain('Watch: 2 connectors (gmail, slack), 1 repository (zavorth)');
      expect(result.formattedOutput).toContain(
        'Say yes (or run /companion apply) to save; override anything in your reply.',
      );
    } finally {
      disposer();
    }
  });

  test('apply maps the command args into applyProposal and returns the saved summary', async () => {
    const storageRoot = makeStorageRoot();
    const onboarding = makeOnboarding(storageRoot);
    const applySpy = jest.spyOn(onboarding, 'applyProposal');
    const disposer = ServiceRegistry.registerDisposable(CompanionOnboardingToken, onboarding);
    try {
      const descriptor = new CompanionModeCommandDescriptor();

      const result = await descriptor.execute({ _: ['apply'], briefTime: '09:30' });

      expect(applySpy).toHaveBeenCalledTimes(1);
      const mappedArgs = applySpy.mock.calls[0]?.[0];
      expect(mappedArgs).toMatchObject({ briefTime: '09:30' });
      expect(mappedArgs?.watchSources).toBeUndefined();

      expect(result.success).toBe(true);
      expect(result.formattedOutput).toContain('watching 3 source(s)');
      expect(result.formattedOutput).toContain('daily brief at 09:30');
      expect(result.formattedOutput).toContain('quiet hours 23:00 - 07:00');

      const persisted = JSON.parse(fs.readFileSync(path.join(storageRoot, 'profile.json'), 'utf8'));
      expect(persisted.briefTime).toBe('09:30');
      expect(persisted.watchSources).toEqual(['gmail', 'slack', 'repos/zavorth']);
    } finally {
      applySpy.mockRestore();
      disposer();
    }
  });

  test('apply surfaces the typed validation error as INVALID_PROFILE', async () => {
    const storageRoot = makeStorageRoot();
    const disposer = ServiceRegistry.registerDisposable(
      CompanionOnboardingToken,
      makeOnboarding(storageRoot),
    );
    try {
      const descriptor = new CompanionModeCommandDescriptor();

      const result = await descriptor.execute({ action: 'apply', briefTime: '25:00' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('INVALID_PROFILE');
      expect(result.message).toContain('briefTime');
      expect(fs.existsSync(path.join(storageRoot, 'profile.json'))).toBe(false);
    } finally {
      disposer();
    }
  });

  test('existing actions keep working beside the new verbs', async () => {
    const storageRoot = makeStorageRoot();
    const descriptor = new CompanionModeCommandDescriptor({ storageRoot });

    const status = await descriptor.execute({ action: 'status' });
    expect(status.success).toBe(true);
    expect(status.message).toContain('Thea');

    const activated = await descriptor.execute({ _: ['on'] });
    expect(activated.success).toBe(true);
    expect(activated.formattedOutput).toContain('Thea companion mode: ACTIVE');
  });
});

import { afterAll, describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CompanionOnboardingService } from '../../../src/domain/channels/companion/application/services/CompanionOnboardingService.js';
import { CompanionProfileService } from '../../../src/domain/channels/companion/application/services/CompanionProfileService.js';
import {
  CompanionProfileValidationError,
  DEFAULT_BRIEF_TIME,
  DEFAULT_QUIET_HOURS,
  type CompanionDiscoveryCandidate,
  type ICompanionDiscoverySource,
} from '../../../src/domain/channels/companion/contracts/CompanionProfileContracts.js';

const tempRoots: string[] = [];

function makeStorageRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-onboarding-'));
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

class ThrowingDiscoverySource implements ICompanionDiscoverySource {
  public readonly sourceKind: CompanionDiscoveryCandidate['kind'] = 'connector';

  public async discover(): Promise<CompanionDiscoveryCandidate[]> {
    throw new Error('discovery source exploded');
  }
}

function fixedNow(): Date {
  return new Date('2026-10-26T09:00:00.000Z');
}

describe('CompanionOnboardingService (U0.5)', () => {
  test('every source runs, a failing source is isolated, and candidates are deduped by kind and id', async () => {
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot: makeStorageRoot() }),
      discoverySources: [
        new StaticDiscoverySource('connector', [{ id: 'gmail', label: 'gmail' }]),
        new StaticDiscoverySource('connector', [
          { id: 'gmail', label: 'gmail duplicate' },
          { id: 'slack', label: 'slack' },
        ]),
        new StaticDiscoverySource('repository', [{ id: 'repos/zavorth', label: 'zavorth' }]),
        new ThrowingDiscoverySource(),
      ],
    });

    const proposal = await onboarding.buildProposal();

    expect(proposal.candidates).toEqual([
      { kind: 'connector', id: 'gmail', label: 'gmail' },
      { kind: 'connector', id: 'slack', label: 'slack' },
      { kind: 'repository', id: 'repos/zavorth', label: 'zavorth' },
    ]);
    expect(proposal.questions).toEqual([]);
    expect(proposal.card).toContain('Thea companion setup proposal');
    expect(proposal.card).toContain('Watch: 2 connectors (gmail, slack), 1 repository (zavorth)');
    expect(proposal.card).toContain(`Daily brief at ${DEFAULT_BRIEF_TIME}`);
    expect(proposal.card).toContain(`Quiet hours ${DEFAULT_QUIET_HOURS.start} - ${DEFAULT_QUIET_HOURS.end}`);
    expect(proposal.card).toContain('Say yes (or run /companion apply) to save; override anything in your reply.');
    expect(proposal.card).not.toContain('Question:');
  });

  test('zero discovered connectors: the connector question is asked', async () => {
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot: makeStorageRoot() }),
      discoverySources: [
        new StaticDiscoverySource('repository', [{ id: 'repos/zavorth', label: 'zavorth' }]),
      ],
    });

    const proposal = await onboarding.buildProposal();

    expect(proposal.questions).toEqual(['Which tools or connectors do you open every day?']);
    expect(proposal.card).toContain('Question: Which tools or connectors do you open every day?');
  });

  test('zero discovered repositories: the repository question is asked', async () => {
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot: makeStorageRoot() }),
      discoverySources: [
        new StaticDiscoverySource('connector', [{ id: 'gmail', label: 'gmail' }]),
      ],
    });

    const proposal = await onboarding.buildProposal();

    expect(proposal.questions).toEqual(['Which project should Thea follow closely?']);
    expect(proposal.card).toContain('Question: Which project should Thea follow closely?');
  });

  test('no sources at all: exactly the two ladder questions, cap enforced', async () => {
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot: makeStorageRoot() }),
      discoverySources: [],
    });

    const proposal = await onboarding.buildProposal();

    expect(proposal.questions).toEqual([
      'Which tools or connectors do you open every day?',
      'Which project should Thea follow closely?',
    ]);
    expect(proposal.questions).toHaveLength(2);
    expect(proposal.card.split('\n').filter((line) => line.startsWith('Question: '))).toHaveLength(2);
    expect(proposal.card).toContain('Watch: 0 connectors (none), 0 repositories (none)');
  });

  test('applyProposal with no arguments fills every discovered candidate id and the default schedule', async () => {
    const storageRoot = makeStorageRoot();
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot }),
      discoverySources: [
        new StaticDiscoverySource('connector', [
          { id: 'gmail', label: 'gmail' },
          { id: 'slack', label: 'slack' },
        ]),
        new StaticDiscoverySource('repository', [{ id: 'repos/zavorth', label: 'zavorth' }]),
      ],
      now: fixedNow,
    });

    const profile = await onboarding.applyProposal();

    expect(profile).toEqual({
      version: 1,
      watchSources: ['gmail', 'slack', 'repos/zavorth'],
      briefTime: DEFAULT_BRIEF_TIME,
      quietHours: { start: DEFAULT_QUIET_HOURS.start, end: DEFAULT_QUIET_HOURS.end },
      onboardedAt: '2026-10-26T09:00:00.000Z',
    });
  });

  test('applyProposal honors explicit overrides and notes', async () => {
    const storageRoot = makeStorageRoot();
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot }),
      discoverySources: [
        new StaticDiscoverySource('connector', [{ id: 'gmail', label: 'gmail' }]),
      ],
      now: fixedNow,
    });

    const profile = await onboarding.applyProposal({
      watchSources: ['only-gmail'],
      briefTime: '09:30',
      quietStart: '22:00',
      quietEnd: '06:00',
      notes: { operator: 'early riser' },
    });

    expect(profile.watchSources).toEqual(['only-gmail']);
    expect(profile.briefTime).toBe('09:30');
    expect(profile.quietHours).toEqual({ start: '22:00', end: '06:00' });
    expect(profile.notes).toEqual({ operator: 'early riser' });
  });

  test('invalid times are rejected with every bad field listed and nothing is written', async () => {
    const storageRoot = makeStorageRoot();
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot }),
      discoverySources: [],
      now: fixedNow,
    });

    let caught: unknown;
    try {
      await onboarding.applyProposal({ briefTime: '25:00', quietStart: '9am', quietEnd: '24:00' });
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(CompanionProfileValidationError);
    const validation = caught as CompanionProfileValidationError;
    expect(validation.issues).toHaveLength(3);
    expect(validation.issues.some((issue) => issue.startsWith('briefTime'))).toBe(true);
    expect(validation.issues.some((issue) => issue.startsWith('quietStart'))).toBe(true);
    expect(validation.issues.some((issue) => issue.startsWith('quietEnd'))).toBe(true);
    expect(fs.existsSync(path.join(storageRoot, 'profile.json'))).toBe(false);
  });

  test('a profile written by applyProposal is readable through a fresh profile service', async () => {
    const storageRoot = makeStorageRoot();
    const onboarding = new CompanionOnboardingService({
      profileService: new CompanionProfileService({ storageRoot }),
      discoverySources: [
        new StaticDiscoverySource('connector', [{ id: 'gmail', label: 'gmail' }]),
      ],
      now: fixedNow,
    });

    const saved = await onboarding.applyProposal({ briefTime: '07:15' });

    expect(new CompanionProfileService({ storageRoot }).getProfile()).toEqual(saved);
    expect(onboarding.getProfile()).toEqual(saved);
  });
});

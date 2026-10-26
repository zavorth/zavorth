import { afterAll, describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CompanionProfileService } from '../../../src/domain/channels/companion/application/services/CompanionProfileService.js';
import {
  CompanionProfileValidationError,
  DEFAULT_BRIEF_TIME,
  DEFAULT_QUIET_HOURS,
  type CompanionProfile,
} from '../../../src/domain/channels/companion/contracts/CompanionProfileContracts.js';

const tempRoots: string[] = [];

function makeStorageRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-profile-'));
  tempRoots.push(dir);
  return dir;
}

function profileFilePath(storageRoot: string): string {
  return path.join(storageRoot, 'profile.json');
}

function validProfile(overrides: Partial<CompanionProfile> = {}): CompanionProfile {
  return {
    version: 1,
    watchSources: ['gmail', 'repos/zavorth'],
    briefTime: DEFAULT_BRIEF_TIME,
    quietHours: { start: DEFAULT_QUIET_HOURS.start, end: DEFAULT_QUIET_HOURS.end },
    onboardedAt: '2026-10-26T08:00:00.000Z',
    ...overrides,
  };
}

afterAll(() => {
  for (const dir of tempRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CompanionProfileService (U0.5)', () => {
  test('missing profile file: getProfile returns null and nothing is written', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionProfileService({ storageRoot });

    expect(service.getProfile()).toBeNull();
    expect(fs.readdirSync(storageRoot)).toEqual([]);
  });

  test('saveProfile validates, persists atomically, and round-trips through getProfile', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionProfileService({ storageRoot });
    const profile = validProfile({ notes: { operator: 'prefers short briefs' } });

    const saved = service.saveProfile(profile);

    expect(saved).toEqual(profile);
    expect(service.getProfile()).toEqual(profile);
    expect(fs.readdirSync(storageRoot)).toEqual(['profile.json']);
    expect(JSON.parse(fs.readFileSync(profileFilePath(storageRoot), 'utf8'))).toEqual(profile);
  });

  test('schema-invalid input is rejected with the typed error and the file stays untouched', () => {
    const storageRoot = makeStorageRoot();
    const service = new CompanionProfileService({ storageRoot });

    let caught: unknown;
    try {
      service.saveProfile(
        validProfile({
          briefTime: '25:00',
          watchSources: [''],
          quietHours: { start: '99:99', end: 'nope' },
        }),
      );
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(CompanionProfileValidationError);
    const validation = caught as CompanionProfileValidationError;
    expect(validation.issues.some((issue) => issue.includes('briefTime'))).toBe(true);
    expect(validation.issues.some((issue) => issue.includes('watchSources'))).toBe(true);
    expect(validation.issues.some((issue) => issue.includes('quietHours'))).toBe(true);
    expect(fs.existsSync(profileFilePath(storageRoot))).toBe(false);
  });

  test('corrupt profile file: getProfile returns null, logs loudly, and never rewrites', () => {
    const storageRoot = makeStorageRoot();
    const corrupt = '{ this is not json';
    fs.writeFileSync(profileFilePath(storageRoot), corrupt, 'utf8');

    const service = new CompanionProfileService({ storageRoot });

    expect(service.getProfile()).toBeNull();
    expect(fs.readFileSync(profileFilePath(storageRoot), 'utf8')).toBe(corrupt);
  });

  test('schema-invalid profile file: treated as absent and never rewritten', () => {
    const storageRoot = makeStorageRoot();
    const invalid = JSON.stringify({
      version: 1,
      watchSources: [],
      briefTime: '25:99',
      quietHours: { start: 'x', end: 'y' },
      onboardedAt: 'z',
      surprise: true,
    });
    fs.writeFileSync(profileFilePath(storageRoot), invalid, 'utf8');

    const service = new CompanionProfileService({ storageRoot });

    expect(service.getProfile()).toBeNull();
    expect(fs.readFileSync(profileFilePath(storageRoot), 'utf8')).toBe(invalid);
  });

  test('a saved profile survives a fresh service instance over the same storage root', () => {
    const storageRoot = makeStorageRoot();
    new CompanionProfileService({ storageRoot }).saveProfile(validProfile({ briefTime: '09:30' }));

    const reloaded = new CompanionProfileService({ storageRoot });

    expect(reloaded.getProfile()).toEqual(validProfile({ briefTime: '09:30' }));
  });
});

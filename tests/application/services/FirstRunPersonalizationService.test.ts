import fs from 'fs';
import os from 'os';
import path from 'path';
import { FirstRunPersonalizationService } from '../../../src/application/services/FirstRunPersonalizationService.js';

describe('FirstRunPersonalizationService', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-personalization-'));
    fs.writeFileSync(path.join(tempDir, 'IDENTITY.md'), [
      '# IDENTITY.md - Canonical Identity',
      '',
      '- **Primary name:** Zavorth',
      '- **Short name:** Zavorth',
      '- **How you introduce yourself:** Zavorth',
      '',
    ].join('\n'), 'utf8');
    fs.writeFileSync(path.join(tempDir, 'USER.md'), [
      '# USER.md - Human Profile',
      '',
      '## Identity',
      '',
      '- **Name:**',
      '- **What to call them:**',
      '- **Primary language:**',
      '',
      '## Communication defaults',
      '',
      '- **Preferred tone from the agent:**',
      '- **Default response density:**',
      '',
      '## Collaboration style',
      '',
      '- **Initiative level:**',
      '- **Candor level:**',
      '- **How much challenge they want:**',
      '- **External action posture:**',
      '',
    ].join('\n'), 'utf8');
    fs.writeFileSync(path.join(tempDir, 'SOUL.md'), [
      '# SOUL.md - Zavorth Personality',
      '',
      '## Baseline character',
      '',
      'You are calm.',
      '',
      '## User Calibration',
      '',
      '- **Preferred tone:** legacy tone',
      '- **Response density:** legacy density',
      '- **Initiative:** legacy initiative',
      '- **Candor:** legacy candor',
      '- **Challenge:** legacy challenge',
      '- **External action posture:** legacy posture',
      '- **Primary language:** en-US',
      '',
    ].join('\n'), 'utf8');
    fs.writeFileSync(path.join(tempDir, 'BOOTSTRAP.md'), 'pending\n', 'utf8');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('requires UI language without requiring legacy language or agent-tone fields', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    const status = service.getStatus();

    expect(status.pending).toBe(true);
    expect(status.bootstrapExists).toBe(true);
    expect(status.missingUserFields).toEqual(expect.arrayContaining([
      'Name',
      'What to call them',
      'UI language',
    ]));
    expect(status.missingUserFields).not.toContain('Primary language');
    expect(status.missingUserFields).not.toContain('Preferred tone from the agent');
  });

  it('writes identity, user and soul calibration without removing bootstrap unless approved', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    const result = service.applyAnswers({
      agentName: 'Zavorth',
      userName: 'Ermeson',
      preferredAddress: 'Ermeson',
      primaryLanguage: 'en-US',
      preferredTone: 'calm, technical, lightly playful',
      responseDensity: 'balanced',
      initiativeLevel: 'proactive internally; ask before risky action',
      candorLevel: 'honest and respectful',
      challengePreference: 'call out weak ideas early',
      externalActionPosture: 'ask before public or irreversible action',
    });

    expect(result.removedBootstrap).toBe(false);
    expect(fs.existsSync(path.join(tempDir, 'BOOTSTRAP.md'))).toBe(true);
    expect(fs.readFileSync(path.join(tempDir, 'USER.md'), 'utf8')).toContain('- **What to call them:** Ermeson');
    expect(fs.readFileSync(path.join(tempDir, 'SOUL.md'), 'utf8')).toContain('## User Calibration');
    expect(fs.readFileSync(path.join(tempDir, 'SOUL.md'), 'utf8')).toContain('calm, technical, lightly playful');
  });

  it('persists primaryLanguage as a UI-language preference and removes legacy USER fields', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    const result = service.applyAnswers({
      preferredAddress: 'Ermeson',
      primaryLanguage: 'en-US',
      preferredTone: 'articulate, direct, dryly witty',
    });
    const userContent = fs.readFileSync(path.join(tempDir, 'USER.md'), 'utf8');

    expect(userContent).toContain('- **UI language:** en-US');
    expect(userContent).not.toMatch(/^- \*\*Primary language:\*\*/m);
    expect(userContent).not.toMatch(/^- \*\*Preferred tone from the agent:\*\*/m);
    expect(result.summary).toContain('UI language: en-US');
    expect(result.summary).not.toContain('Language: en-US');
  });

  it('keeps preferred tone only in SOUL calibration', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    service.applyAnswers({
      preferredAddress: 'Ermeson',
      primaryLanguage: 'en-US',
      preferredTone: 'articulate, direct, dryly witty',
    });
    const userContent = fs.readFileSync(path.join(tempDir, 'USER.md'), 'utf8');
    const soulContent = fs.readFileSync(path.join(tempDir, 'SOUL.md'), 'utf8');

    expect(userContent).not.toContain('Preferred tone');
    expect(userContent).not.toContain('articulate, direct, dryly witty');
    expect(soulContent).toContain('- **Preferred tone:** articulate, direct, dryly witty');
  });

  it('regenerates SOUL calibration without a primary-language policy', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    service.applyAnswers({
      preferredAddress: 'Ermeson',
      primaryLanguage: 'en-US',
    });
    const soulContent = fs.readFileSync(path.join(tempDir, 'SOUL.md'), 'utf8');

    expect(soulContent).not.toMatch(/^- \*\*Primary language:\*\*/m);
    expect(soulContent).not.toContain('legacy density');
  });

  it('keeps a bounded snapshot of persona files before rewriting them', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });
    const originalIdentity = fs.readFileSync(path.join(tempDir, 'IDENTITY.md'), 'utf8');
    const answers = {
      agentName: 'Astra',
      preferredAddress: 'Ermeson',
      primaryLanguage: 'en-US',
      preferredTone: 'sober, direct',
    };

    service.applyAnswers(answers);

    const snapshotDir = path.join(tempDir, '.zavorth', 'persona-snapshots');
    const snapshots = fs
      .readdirSync(snapshotDir)
      .filter((entry) => entry.startsWith('IDENTITY.md.') && entry.endsWith('.bak'));
    expect(snapshots).toHaveLength(1);
    expect(fs.readFileSync(path.join(snapshotDir, snapshots[0]!), 'utf8')).toBe(originalIdentity);

    // Re-applying identical answers must not create noise in the history.
    service.applyAnswers(answers);
    expect(
      fs
        .readdirSync(snapshotDir)
        .filter((entry) => entry.startsWith('IDENTITY.md.') && entry.endsWith('.bak')),
    ).toHaveLength(1);
  });

  it('snapshots BOOTSTRAP.md before removing it', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    service.applyAnswers({ preferredAddress: 'Ermeson' }, { completeBootstrap: true });

    const snapshotDir = path.join(tempDir, '.zavorth', 'persona-snapshots');
    const snapshots = fs
      .readdirSync(snapshotDir)
      .filter((entry) => entry.startsWith('BOOTSTRAP.md.') && entry.endsWith('.bak'));
    expect(snapshots).toHaveLength(1);
    expect(fs.readFileSync(path.join(snapshotDir, snapshots[0]!), 'utf8')).toBe('pending\n');
  });

  it('persists a typed avatar and keeps it when a later apply omits it', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    service.applyAnswers({
      agentName: 'Zavorth',
      preferredAddress: 'Ermeson',
      avatar: 'emoji:🦊',
    });
    const identityPath = path.join(tempDir, 'IDENTITY.md');
    expect(fs.readFileSync(identityPath, 'utf8')).toContain('- **Avatar:** emoji:🦊');
    expect(service.getAvatar()).toBe('emoji:🦊');

    service.applyAnswers({
      agentName: 'Zavorth',
      preferredAddress: 'Ermeson',
    });
    expect(fs.readFileSync(identityPath, 'utf8')).toContain('- **Avatar:** emoji:🦊');
    expect(service.getAvatar()).toBe('emoji:🦊');
  });

  it('sets the avatar through setAvatar and reports the previous and current value', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });
    const identityPath = path.join(tempDir, 'IDENTITY.md');

    const first = service.setAvatar('preset:aurora');

    expect(first).toEqual({ previous: null, current: 'preset:aurora' });
    expect(fs.readFileSync(identityPath, 'utf8')).toContain('- **Avatar:** preset:aurora');
    expect(service.getAvatar()).toBe('preset:aurora');

    const second = service.setAvatar('emoji:🦊');

    expect(second).toEqual({ previous: 'preset:aurora', current: 'emoji:🦊' });
    expect(fs.readFileSync(identityPath, 'utf8')).toContain('- **Avatar:** emoji:🦊');
    expect(service.getAvatar()).toBe('emoji:🦊');
  });

  it('removes the avatar field when the avatar is set to null', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });
    const identityPath = path.join(tempDir, 'IDENTITY.md');
    service.setAvatar('preset:aurora');

    const result = service.setAvatar(null);

    expect(result).toEqual({ previous: 'preset:aurora', current: null });
    expect(fs.readFileSync(identityPath, 'utf8')).not.toContain('- **Avatar:**');
    expect(service.getAvatar()).toBeNull();
  });

  it('clears the avatar through clearAvatar without touching the other identity fields', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });
    const identityPath = path.join(tempDir, 'IDENTITY.md');
    service.setAvatar('image:avatar-01HXYZ');

    const result = service.clearAvatar();

    expect(result).toEqual({ previous: 'image:avatar-01HXYZ', current: null });
    const identityContent = fs.readFileSync(identityPath, 'utf8');
    expect(identityContent).not.toContain('- **Avatar:**');
    expect(identityContent).toContain('- **Primary name:** Zavorth');
  });

  it('rejects an invalid avatar without corrupting the identity file', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });
    const identityPath = path.join(tempDir, 'IDENTITY.md');
    service.setAvatar('emoji:🦊');
    const identityBefore = fs.readFileSync(identityPath, 'utf8');

    expect(() => service.setAvatar('https://example.com/avatar.png')).toThrow();
    expect(() => service.setAvatar('emoji:\n🦊')).toThrow();
    expect(() => service.setAvatar('data:image/png;base64,AAAA')).toThrow();
    expect(() => service.setAvatar('image:OPENAI_API_KEY')).toThrow();

    expect(fs.readFileSync(identityPath, 'utf8')).toBe(identityBefore);
    expect(service.getAvatar()).toBe('emoji:🦊');
  });

  it('marks personalization complete when bootstrap removal is explicitly approved', () => {
    const service = new FirstRunPersonalizationService({ projectRoot: tempDir });

    const result = service.applyAnswers({
      preferredAddress: 'Ermeson',
      preferredTone: 'sober, warm, direct',
      responseDensity: 'balanced',
      initiativeLevel: 'proactive internally; ask before risky action',
      candorLevel: 'honest and respectful',
      externalActionPosture: 'ask before public or irreversible action',
    }, { completeBootstrap: true });

    expect(result.removedBootstrap).toBe(true);
    expect(fs.existsSync(path.join(tempDir, 'BOOTSTRAP.md'))).toBe(false);
    expect(result.status.pending).toBe(false);
  });
});

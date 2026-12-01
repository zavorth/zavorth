import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PersonalizationConfigSchemaService } from '../../../../src/domain/infrastructure/application/PersonalizationConfigSchemaService.js';

describe('PersonalizationConfigSchemaService', () => {
  let root = '';

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-personalization-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('accepts a user profile with UI language and without legacy language or agent-tone fields', () => {
    const profile = path.join(root, '.zavorth', 'profile');
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(profile, 'identity.md'), '- **Primary name:** Zavorth\n- **Role:** Agent\n- **Core promise:** Governed action\n', 'utf8');
    fs.writeFileSync(path.join(profile, 'user.md'), '- **What to call them:** User\n- **UI language:** en-US\n', 'utf8');
    fs.writeFileSync(path.join(profile, 'soul.md'), '## Baseline character\nCalm.\n', 'utf8');

    const result = new PersonalizationConfigSchemaService({ projectRoot: root }).validate();

    expect(result.ok).toBe(true);
    expect(result.resolvedFiles.identity).toContain('.zavorth');
    expect(result.findings.filter((finding) => finding.severity === 'error')).toEqual([]);
  });

  it('requires UI language without requiring Primary language or Preferred tone from the agent', () => {
    const profile = path.join(root, '.zavorth', 'profile');
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(profile, 'identity.md'), '- **Primary name:** Zavorth\n- **Role:** Agent\n- **Core promise:** Governed action\n', 'utf8');
    fs.writeFileSync(path.join(profile, 'user.md'), '- **What to call them:** User\n', 'utf8');
    fs.writeFileSync(path.join(profile, 'soul.md'), '## Baseline character\nCalm.\n', 'utf8');

    const result = new PersonalizationConfigSchemaService({ projectRoot: root }).validate();
    const errorMessages = result.findings
      .filter((finding) => finding.severity === 'error')
      .map((finding) => finding.message);

    expect(result.ok).toBe(false);
    expect(errorMessages).toContain('user.md does not define UI language.');
    expect(errorMessages).not.toContain('user.md does not define Primary language.');
    expect(errorMessages).not.toContain('user.md does not define Preferred tone from the agent.');
  });
});

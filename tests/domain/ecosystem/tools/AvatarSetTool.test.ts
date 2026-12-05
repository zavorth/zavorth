import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AvatarSetTool } from '../../../../src/domain/ecosystem/tools/AvatarSetTool.js';
import { FirstRunPersonalizationService } from '../../../../src/application/services/FirstRunPersonalizationService.js';

describe('AvatarSetTool', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-avatar-set-'));
    fs.writeFileSync(
      path.join(tempDir, 'IDENTITY.md'),
      [
        '# IDENTITY.md - Canonical Identity',
        '',
        '- **Primary name:** Zavorth',
        '',
      ].join('\n'),
      'utf8',
    );
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function createTool(): AvatarSetTool {
    return new AvatarSetTool({
      service: new FirstRunPersonalizationService({ projectRoot: tempDir }),
    });
  }

  function readIdentity(): string {
    return fs.readFileSync(path.join(tempDir, 'IDENTITY.md'), 'utf8');
  }

  it('is exposed as the snake_case avatar_set tool and never generates an image', () => {
    const tool = createTool();
    const definition = tool.getDefinition();

    expect(definition.name).toBe('avatar_set');
    expect(Object.keys(definition.parameters.properties ?? {})).toEqual(['action', 'value']);
    expect(definition.description).toContain('generate_image');
  });

  it('applies a valid avatar value and reports the previous and current value', async () => {
    const tool = createTool();

    const receipt = await tool.execute({ action: 'apply', value: 'emoji:🦊' });

    expect(receipt).toContain('Avatar applied.');
    expect(receipt).toContain('Previous avatar: none');
    expect(receipt).toContain('Current avatar: emoji:🦊');
    expect(receipt).toContain('To undo');
    expect(readIdentity()).toContain('- **Avatar:** emoji:🦊');
  });

  it('reports the previous value so an undo is a second apply', async () => {
    const tool = createTool();
    await tool.execute({ action: 'apply', value: 'emoji:🦊' });

    const receipt = await tool.execute({ action: 'apply', value: 'preset:aurora' });

    expect(receipt).toContain('Previous avatar: emoji:🦊');
    expect(receipt).toContain('Current avatar: preset:aurora');
    expect(receipt).toContain('value "emoji:🦊"');
    expect(readIdentity()).toContain('- **Avatar:** preset:aurora');
  });

  it('resets the avatar and reports the value it removed', async () => {
    const tool = createTool();
    await tool.execute({ action: 'apply', value: 'preset:aurora' });

    const receipt = await tool.execute({ action: 'reset' });

    expect(receipt).toContain('Avatar cleared.');
    expect(receipt).toContain('Previous avatar: preset:aurora');
    expect(receipt).toContain('Current avatar: none');
    expect(receipt).toContain('value "preset:aurora"');
    expect(readIdentity()).not.toContain('- **Avatar:**');
  });

  it('keeps the current avatar and reports an unchanged receipt for an invalid value', async () => {
    const tool = createTool();
    await tool.execute({ action: 'apply', value: 'emoji:🦊' });

    const receipt = await tool.execute({
      action: 'apply',
      value: 'https://example.com/avatar.png',
    });

    expect(receipt).toContain('Avatar unchanged.');
    expect(receipt).toContain('Current avatar: emoji:🦊');
    expect(readIdentity()).toContain('- **Avatar:** emoji:🦊');
  });

  it('rejects an apply without a value and changes nothing', async () => {
    const tool = createTool();
    await tool.execute({ action: 'apply', value: 'emoji:🦊' });

    const receipt = await tool.execute({ action: 'apply' });

    expect(receipt).toContain('Avatar unchanged.');
    expect(receipt).toContain('Current avatar: emoji:🦊');
    expect(readIdentity()).toContain('- **Avatar:** emoji:🦊');
  });

  it('reports a persistence failure and keeps the current avatar', async () => {
    const tool = new AvatarSetTool({
      service: {
        getAvatar: () => 'emoji:🦊',
        setAvatar: () => {
          throw new Error('the persona file is read-only');
        },
      },
    });

    const receipt = await tool.execute({ action: 'apply', value: 'preset:aurora' });

    expect(receipt).toContain('Avatar unchanged.');
    expect(receipt).toContain('the persona file is read-only');
    expect(receipt).toContain('Current avatar: emoji:🦊');
  });
});

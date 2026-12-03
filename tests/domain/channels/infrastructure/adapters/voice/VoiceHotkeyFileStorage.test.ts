import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  VoiceHotkeyFileStorage,
  createVoiceHotkeyFileStorage,
} from '../../../../../../src/domain/channels/infrastructure/adapters/voice/VoiceHotkeyFileStorage.js';

describe('VoiceHotkeyFileStorage (the shortcut outlives the process)', () => {
  let root: string;
  let filePath: string;
  let storage: VoiceHotkeyFileStorage;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-hotkey-store-'));
    filePath = path.join(root, 'hotkeys.json');
    storage = new VoiceHotkeyFileStorage(filePath);
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reports no override when nothing was stored yet', () => {
    expect(storage.load()).toEqual({});
  });

  it('round-trips an override', () => {
    storage.save({ 'island.dictate': 'F9' });

    expect(storage.load()).toEqual({ 'island.dictate': 'F9' });
  });

  it('keeps the override of the other actions when one changes', () => {
    storage.save({ 'island.dictate': 'F9' });
    storage.save({ 'island.dictate': 'CommandOrControl+Alt+D' });

    expect(storage.load()).toEqual({ 'island.dictate': 'CommandOrControl+Alt+D' });
  });

  it('reads a broken file as no override instead of failing', () => {
    fs.writeFileSync(filePath, '{ this is not json', 'utf8');

    expect(storage.load()).toEqual({});
  });

  it('reads a file that carries something else as no override', () => {
    fs.writeFileSync(filePath, JSON.stringify({ version: 'voice-hotkey/v1' }), 'utf8');

    expect(storage.load()).toEqual({});
  });

  it('drops an override that is not an accelerator', () => {
    fs.writeFileSync(
      filePath,
      JSON.stringify({ version: 'voice-hotkey/v1', overrides: { 'island.dictate': 'Control+Shift' } }),
      'utf8',
    );

    expect(storage.load()).toEqual({});
  });

  it('drops an override of an action the registry does not know', () => {
    fs.writeFileSync(
      filePath,
      JSON.stringify({ version: 'voice-hotkey/v1', overrides: { 'island.unknown': 'F9' } }),
      'utf8',
    );

    expect(storage.load()).toEqual({});
  });

  it('writes the version of the format beside the overrides', () => {
    storage.save({ 'island.dictate': 'F9' });

    const persisted = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      version: string;
      overrides: Record<string, string>;
    };

    expect(persisted.version).toBe('voice-hotkey/v1');
    expect(persisted.overrides).toEqual({ 'island.dictate': 'F9' });
  });

  it('creates the directory of the file when it is missing', () => {
    const nested = new VoiceHotkeyFileStorage(path.join(root, 'data', 'runtime', 'voice', 'hotkeys.json'));

    nested.save({ 'island.dictate': 'F9' });

    expect(nested.load()).toEqual({ 'island.dictate': 'F9' });
  });

  it('leaves no temporary file behind after a write', () => {
    storage.save({ 'island.dictate': 'F9' });

    expect(fs.readdirSync(root)).toEqual(['hotkeys.json']);
  });

  it('keeps the shortcuts in the runtime data of the machine', () => {
    const created = createVoiceHotkeyFileStorage(root);

    expect(created.getFilePath()).toBe(
      path.join(root, 'data', 'runtime', 'voice', 'hotkeys.json'),
    );
  });
});

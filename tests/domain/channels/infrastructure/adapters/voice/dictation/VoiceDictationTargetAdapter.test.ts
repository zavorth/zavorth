import { describe, it, expect } from '@jest/globals';

import {
  VoiceDictationTargetAdapter,
  type VoiceClipboardPort,
  type VoicePastePort,
} from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationTargetAdapter.js';

function createPorts(options: { pasteFails?: boolean } = {}) {
  const calls: string[] = [];
  const clipboard: VoiceClipboardPort = {
    writeText: async (text: string) => {
      calls.push(`clipboard:${text}`);
    },
  };
  const paste: VoicePastePort = {
    pasteIntoFocusedField: async () => {
      calls.push('paste');
      if (options.pasteFails) {
        throw new Error('the foreground application refused the keystroke');
      }
    },
  };
  return { calls, clipboard, paste };
}

describe('VoiceDictationTargetAdapter (the port bound to the machine)', () => {
  it('copies the text and pastes it into the focused field', async () => {
    const { calls, clipboard, paste } = createPorts();
    const adapter = new VoiceDictationTargetAdapter({ clipboard, paste });

    await adapter.write('texto transcrito');

    expect(calls).toEqual(['clipboard:texto transcrito', 'paste']);
  });

  it('writes the exact text, without trimming what the operator said', async () => {
    const { calls, clipboard, paste } = createPorts();
    const adapter = new VoiceDictationTargetAdapter({ clipboard, paste });

    await adapter.write('  texto com espaços  ');

    expect(calls[0]).toBe('clipboard:  texto com espaços  ');
  });

  it('leaves the text in the clipboard when the foreground application refuses it', async () => {
    const { calls, clipboard, paste } = createPorts({ pasteFails: true });
    const adapter = new VoiceDictationTargetAdapter({ clipboard, paste });

    await expect(adapter.write('texto transcrito')).rejects.toThrow(/refused the keystroke/);
    expect(calls).toContain('clipboard:texto transcrito');
  });

  it('keeps the text in the clipboard without pasting it', async () => {
    const { calls, clipboard, paste } = createPorts();
    const adapter = new VoiceDictationTargetAdapter({ clipboard, paste });

    await adapter.keep('texto transcrito');

    expect(calls).toEqual(['clipboard:texto transcrito']);
  });

  it('fails when the clipboard itself refuses the text', async () => {
    const { clipboard, paste } = createPorts();
    const refusingClipboard: VoiceClipboardPort = {
      writeText: async () => {
        throw new Error('the clipboard is locked');
      },
    };
    const adapter = new VoiceDictationTargetAdapter({ clipboard: refusingClipboard, paste });

    await expect(adapter.write('texto transcrito')).rejects.toThrow(/the clipboard is locked/);
  });
});

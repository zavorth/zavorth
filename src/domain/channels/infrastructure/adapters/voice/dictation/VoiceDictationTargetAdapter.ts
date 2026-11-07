/**
 * Voice dictation target adapter — the port of the dictation core bound to
 * the clipboard and to the focused field of the foreground application.
 *
 * The machine belongs to the host: it can write the clipboard and it can send
 * the keystroke, and the adapter asks for both. Writing into another
 * application is a copy followed by a paste — the clipboard carries the text,
 * the keystroke decides where it lands.
 */

import type { VoiceDictationTargetPort } from '../../../../../../contracts/voice/VoiceDictationContract.js';

/** The clipboard of the machine. */
export type VoiceClipboardPort = {
  writeText: (text: string) => Promise<void>;
};

/** The keystroke that pastes the clipboard into the focused field. */
export type VoicePastePort = {
  pasteIntoFocusedField: () => Promise<void>;
};

export type VoiceDictationTargetAdapterOptions = {
  clipboard: VoiceClipboardPort;
  paste: VoicePastePort;
};

export class VoiceDictationTargetAdapter implements VoiceDictationTargetPort {
  private readonly clipboard: VoiceClipboardPort;
  private readonly paste: VoicePastePort;

  constructor(options: VoiceDictationTargetAdapterOptions) {
    this.clipboard = options.clipboard;
    this.paste = options.paste;
  }

  /**
   * Writes the text into the field the operator was typing in.
   *
   * The text reaches the clipboard first and the paste happens after it: an
   * application that refuses the keystroke still leaves the transcript
   * reachable, which is what the core falls back to.
   */
  public async write(text: string): Promise<void> {
    await this.clipboard.writeText(text);
    await this.paste.pasteIntoFocusedField();
  }

  /** Keeps the text reachable when the foreground application refuses it. */
  public async keep(text: string): Promise<void> {
    await this.clipboard.writeText(text);
  }
}

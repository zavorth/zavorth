import {
  resolveImageInputMode,
  decideImageDelivery,
  isImageInlineData,
  messagesContainImages,
  buildImageNote,
} from '../../../src/domain/providers/infrastructure/vision/ImageInputRouter.js';
import type { ChatMessage } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

describe('ImageInputRouter', () => {
  describe('resolveImageInputMode', () => {
    it('defaults to auto when the env var is absent or empty', () => {
      expect(resolveImageInputMode({})).toBe('auto');
      expect(resolveImageInputMode({ ZAVORTH_IMAGE_INPUT_MODE: '' })).toBe('auto');
      expect(resolveImageInputMode({ ZAVORTH_IMAGE_INPUT_MODE: '   ' })).toBe('auto');
    });

    it('accepts valid modes case-insensitively and trims whitespace', () => {
      expect(resolveImageInputMode({ ZAVORTH_IMAGE_INPUT_MODE: 'native' })).toBe('native');
      expect(resolveImageInputMode({ ZAVORTH_IMAGE_INPUT_MODE: 'TEXT' })).toBe('text');
      expect(resolveImageInputMode({ ZAVORTH_IMAGE_INPUT_MODE: ' Auto ' })).toBe('auto');
    });

    it('falls back to auto for invalid values', () => {
      expect(resolveImageInputMode({ ZAVORTH_IMAGE_INPUT_MODE: 'strict' })).toBe('auto');
      expect(resolveImageInputMode({ ZAVORTH_IMAGE_INPUT_MODE: '1' })).toBe('auto');
    });
  });

  describe('decideImageDelivery', () => {
    it('forces native in native mode regardless of capabilities', () => {
      expect(decideImageDelivery('native', false)).toBe('native');
      expect(decideImageDelivery('native', true)).toBe('native');
    });

    it('forces text in text mode regardless of capabilities', () => {
      expect(decideImageDelivery('text', true)).toBe('text');
      expect(decideImageDelivery('text', false)).toBe('text');
    });

    it('routes by capability in auto mode', () => {
      expect(decideImageDelivery('auto', true)).toBe('native');
      expect(decideImageDelivery('auto', false)).toBe('text');
    });
  });

  describe('image detection', () => {
    const image = { mimeType: 'image/png', data: 'aGVsbG8=' };
    const audio = { mimeType: 'audio/mpeg', data: 'aGVsbG8=' };

    it('detects image mime types case-insensitively', () => {
      expect(isImageInlineData(image)).toBe(true);
      expect(isImageInlineData({ mimeType: 'IMAGE/JPEG', data: 'x' })).toBe(true);
      expect(isImageInlineData(audio)).toBe(false);
    });

    it('finds images across messages and ignores audio-only content', () => {
      const withImage: ChatMessage[] = [{ role: 'user', content: 'look', inlineData: [image] }];
      const withAudio: ChatMessage[] = [{ role: 'user', content: 'hear', inlineData: [audio] }];
      const textOnly: ChatMessage[] = [{ role: 'user', content: 'read' }];

      expect(messagesContainImages(withImage)).toBe(true);
      expect(messagesContainImages(withAudio)).toBe(false);
      expect(messagesContainImages(textOnly)).toBe(false);
      expect(messagesContainImages([])).toBe(false);
    });
  });

  describe('buildImageNote', () => {
    it('wraps the description with the describer label', () => {
      const note = buildImageNote('  A red square.  ', 'gemini/gemini-2.5-flash');
      expect(note).toContain('A red square.');
      expect(note).toContain('gemini/gemini-2.5-flash');
      expect(note.startsWith('[Image attached by the user.')).toBe(true);
      expect(note).not.toContain('  A red square.  ');
    });
  });
});

import { describe, it, expect } from '@jest/globals';
import { CompanionAttachment } from '../../../../src/domain/surface/companion/domain/entities/CompanionAttachment.js';

describe('CompanionAttachment Entity', () => {
  it('should create screen capture attachment with proper defaults', () => {
    const fakeBuffer = Buffer.from('fake-png-binary-stream');
    const attachment = CompanionAttachment.createScreenCapture(fakeBuffer, 'data:image/png;base64,abc');

    expect(attachment.id).toBeDefined();
    expect(attachment.kind).toBe('screen_capture');
    expect(attachment.mimeType).toBe('image/png');
    expect(attachment.byteSize).toBe(fakeBuffer.length);
    expect(attachment.fileName).toBe('screen_capture.png');
    expect(attachment.thumbnailDataUrl).toBe('data:image/png;base64,abc');
    expect(Object.isFrozen(attachment)).toBe(true);
  });

  it('should create file attachment with specified metadata', () => {
    const fakeBuffer = Buffer.from('console.log("hello");');
    const attachment = CompanionAttachment.createFileAttachment('index.ts', 'text/typescript', fakeBuffer);

    expect(attachment.kind).toBe('file');
    expect(attachment.fileName).toBe('index.ts');
    expect(attachment.mimeType).toBe('text/typescript');
    expect(attachment.byteSize).toBe(fakeBuffer.length);
  });

  it('should reject attachment with empty buffer', () => {
    expect(() => CompanionAttachment.createScreenCapture(Buffer.alloc(0))).toThrow('non-empty data');
  });
});

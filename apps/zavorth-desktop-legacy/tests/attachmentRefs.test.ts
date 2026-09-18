import { describe, expect, it } from 'vitest';
import {
  appendMentionTrigger,
  parseAttachmentRefs,
  removeAttachmentRef,
} from '../src/composer/attachmentRefs';

describe('parseAttachmentRefs', () => {
  it('returns no attachments for plain text', () => {
    expect(parseAttachmentRefs('hello world')).toEqual([]);
  });

  it('parses a file ref with its basename', () => {
    const [attachment] = parseAttachmentRefs('look at @file:"src/index.ts" please');
    expect(attachment.kind).toBe('file');
    expect(attachment.target).toBe('src/index.ts');
    expect(attachment.name).toBe('index.ts');
    expect(attachment.ref).toBe('@file:"src/index.ts"');
  });

  it('parses pasted image payloads without inventing a name', () => {
    const [attachment] = parseAttachmentRefs('@image:"data:image/png;base64,AAA"');
    expect(attachment.kind).toBe('image');
    expect(attachment.isDataUrl).toBe(true);
    expect(attachment.name).toBe('');
  });

  it('parses several refs in order', () => {
    const attachments = parseAttachmentRefs('@file:"a.ts" and @file:"b.ts"');
    expect(attachments.map((item) => item.target)).toEqual(['a.ts', 'b.ts']);
  });
});

describe('removeAttachmentRef', () => {
  it('removes one chip occurrence and tidies spaces', () => {
    expect(removeAttachmentRef('look at @file:"a.ts" please', '@file:"a.ts"')).toBe('look at please');
  });

  it('leaves text untouched when the ref is absent', () => {
    expect(removeAttachmentRef('hello', '@file:"a.ts"')).toBe('hello');
  });
});

describe('appendMentionTrigger', () => {
  it('appends @ after words so the file picker opens', () => {
    expect(appendMentionTrigger('hello')).toBe('hello @');
  });

  it('keeps an in-progress mention as is', () => {
    expect(appendMentionTrigger('hello @sr')).toBe('hello @sr');
  });
});

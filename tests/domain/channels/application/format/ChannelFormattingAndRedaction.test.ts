import { splitIntoSemanticChunks } from '../../../../../src/domain/channels/application/format/ChannelSemanticChunker.js';
import { adaptMarkdownTables } from '../../../../../src/domain/channels/application/format/ChannelTableFormatAdapter.js';
import { ChannelPiiRedactionService } from '../../../../../src/domain/channels/infrastructure/security/ChannelPiiRedactionService.js';

describe('Channel Formatting & Redaction', () => {
  describe('ChannelSemanticChunker', () => {
    it('returns single chunk when text fits within maxChunkLength', () => {
      const text = 'Hello world, this is a short message.';
      const chunks = splitIntoSemanticChunks(text, { maxChunkLength: 100 });
      expect(chunks).toEqual([text]);
    });

    it('splits at paragraph boundaries without cutting sentences', () => {
      const p1 = 'First paragraph with some content that takes a bit of space.';
      const p2 = 'Second paragraph with another sentence.';
      const text = `${p1}\n\n${p2}`;

      const chunks = splitIntoSemanticChunks(text, { maxChunkLength: 70 });
      expect(chunks.length).toBe(2);
      expect(chunks[0]).toBe(p1);
      expect(chunks[1]).toBe(p2);
    });

    it('preserves code fences across split chunks by closing and reopening the fence', () => {
      const codeBlock = [
        '```typescript',
        'const a = 1;',
        'const b = 2;',
        'const c = 3;',
        'const d = 4;',
        '```',
      ].join('\n');

      const chunks = splitIntoSemanticChunks(codeBlock, { maxChunkLength: 45 });
      expect(chunks.length).toBeGreaterThan(1);
      // First chunk must end with closing code fence ```
      expect(chunks[0].trimEnd().endsWith('```')).toBe(true);
      // Next chunk must start with reopening code fence ```typescript
      expect(chunks[1].trimStart().startsWith('```typescript')).toBe(true);
    });
  });

  describe('ChannelTableFormatAdapter', () => {
    const sampleTable = [
      '| Feature | Status | Tier |',
      '| :--- | :---: | ---: |',
      '| Buttons | Active | Core |',
      '| Voice | Beta | Premium |',
    ].join('\n');

    it('preserves tables on platforms with native markdown table support', () => {
      expect(adaptMarkdownTables(sampleTable, 'web')).toBe(sampleTable);
      expect(adaptMarkdownTables(sampleTable, 'desktop')).toBe(sampleTable);
      expect(adaptMarkdownTables(sampleTable, 'terminal')).toBe(sampleTable);
    });

    it('adapts tables into hierarchical lists on platforms without native table support', () => {
      const adapted = adaptMarkdownTables(sampleTable, 'chat-surface');
      expect(adapted).not.toContain('| :--- |');
      expect(adapted).toContain('• Feature: Buttons | Status: Active | Tier: Core');
      expect(adapted).toContain('• Feature: Voice | Status: Beta | Tier: Premium');
    });

    it('formats 2-column tables simply as key-value pairs', () => {
      const twoCol = [
        '| Setting | Value |',
        '| --- | --- |',
        '| Model | gpt-4o |',
        '| Port | 8080 |',
      ].join('\n');

      const adapted = adaptMarkdownTables(twoCol, 'sms-surface');
      expect(adapted).toContain('• Model: gpt-4o');
      expect(adapted).toContain('• Port: 8080');
    });
  });

  describe('ChannelPiiRedactionService', () => {
    it('redacts various API keys and Bearer tokens', () => {
      const message = [
        'Here is my key: sk-abcdef1234567890abcdef1234567890',
        'And Google key: AIzaSyA12345678901234567890123456789012',
        'And Bearer token: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.secret',
      ].join('\n');

      const redacted = ChannelPiiRedactionService.redactForChannel(message);
      expect(redacted).not.toContain('sk-abcdef1234567890');
      expect(redacted).not.toContain('AIzaSyA1234567890');
      expect(redacted).not.toContain('eyJhbGciOiJIUzI1Ni');
      expect(redacted).toContain('[redacted-secret]');
    });

    it('redacts Windows and Linux user home paths', () => {
      const winPath = 'Found artifact at C:\\Users\\ermys\\Desktop\\project\\file.txt';
      const linPath = 'Found config at /home/developer/.config/zavorth/config.json';

      const winRedacted = ChannelPiiRedactionService.redactForChannel(winPath);
      expect(winRedacted).not.toContain('C:\\Users\\ermys');
      expect(winRedacted).toContain('[REDACTED_USER_PATH]\\Desktop\\project\\file.txt');

      const linRedacted = ChannelPiiRedactionService.redactForChannel(linPath);
      expect(linRedacted).not.toContain('/home/developer');
      expect(linRedacted).toContain('[REDACTED_USER_PATH]/.config/zavorth/config.json');
    });

    it('preserves clean text without false positives', () => {
      const safeText = 'Run `git status` to verify your branch is clean and ready.';
      expect(ChannelPiiRedactionService.redactForChannel(safeText)).toBe(safeText);
    });
  });
});

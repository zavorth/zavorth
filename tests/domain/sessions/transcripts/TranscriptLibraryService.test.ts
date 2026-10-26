import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { TranscriptLibraryService } from '../../../../src/domain/sessions/transcripts/TranscriptLibraryService.js';

describe('TranscriptLibraryService', () => {
  let tempDir: string;
  let service: TranscriptLibraryService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-transcripts-test-'));
    service = new TranscriptLibraryService({ storageDir: tempDir });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('indexes sessions and appends conversational turns', () => {
    const updated = service.appendTurn(
      'session-alpha',
      { senderName: 'Alice', content: 'What is the deployment status?' },
      { content: 'All services are operational in staging.' },
      { platform: 'telegram', title: 'Deployment Status Chat' },
    );

    expect(updated.sessionId).toBe('session-alpha');
    expect(updated.title).toBe('Deployment Status Chat');
    expect(updated.messageCount).toBe(2);
    expect(updated.participants).toContain('Alice');
    expect(updated.participants).toContain('Zavorth');

    const retrieved = service.getSession('session-alpha');
    expect(retrieved?.messages.length).toBe(2);
    expect(retrieved?.messages[0].content).toBe('What is the deployment status?');
  });

  it('searches across transcripts by keyword', () => {
    service.appendTurn(
      'session-1',
      { senderName: 'Bob', content: 'We need to migrate Postgres to Aurora.' },
      { content: 'Migration plan created.' },
      { title: 'Database Migration' },
    );
    service.appendTurn(
      'session-2',
      { senderName: 'Carol', content: 'Fixing the frontend CSS stylesheet.' },
      { content: 'Styles updated.' },
      { title: 'UI Polish' },
    );

    const results = service.search('Postgres');
    expect(results.length).toBe(1);
    expect(results[0].sessionId).toBe('session-1');
    expect(results[0].matchedSnippets[0]).toContain('Postgres');
  });

  it('exports transcripts into Markdown, JSON, and text formats', () => {
    service.appendTurn(
      'session-export',
      { senderName: 'Dave', content: 'Generate quarterly metrics.' },
      { content: 'Here are the Q3 numbers.' },
      { title: 'Metrics Review' },
    );

    const md = service.exportTranscript('session-export', 'markdown');
    expect(md).toContain('# Transcript: Metrics Review');
    expect(md).toContain('Dave');
    expect(md).toContain('Generate quarterly metrics.');

    const json = service.exportTranscript('session-export', 'json');
    const parsed = JSON.parse(json);
    expect(parsed.sessionId).toBe('session-export');
  });
});

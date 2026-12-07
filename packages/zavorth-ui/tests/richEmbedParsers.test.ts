import { describe, expect, it } from 'vitest';
import {
  compareTableCells,
  parseAudioEmbedPayload,
  parseHttpInspectorPayload,
  parseTableEmbedPayload,
  parseUnifiedDiff,
  serializeTableToCsv,
} from '../src/features/chat/embeds/richEmbedParsers';

describe('Rich Embeds v2 boundary parsers', () => {
  it('parses valid zv-audio payloads and rejects malformed ones', () => {
    const valid = parseAudioEmbedPayload(
      JSON.stringify({
        title: 'Voice Summary',
        src: 'https://example.com/audio.mp3',
        durationSec: 42,
        peaks: [20, 80, 120],
        transcript: [{ startSec: 0, endSec: 5, speaker: 'Zavorth', text: 'Deployment ready.' }],
      }),
    );
    expect(valid).not.toBeNull();
    expect(valid?.peaks).toEqual([20, 80, 100]);
    expect(valid?.transcript).toHaveLength(1);

    expect(parseAudioEmbedPayload('{invalid')).toBeNull();
    expect(parseAudioEmbedPayload('{}')).toBeNull();
  });

  it('parses zv-table, sorts numeric cells properly, and escapes RFC-4180 CSV', () => {
    const table = parseTableEmbedPayload(
      JSON.stringify({
        title: 'Latency',
        headers: ['Service', 'Latency'],
        rows: [
          ['Gateway', '120'],
          ['Worker, "A"', '45'],
        ],
      }),
    );
    expect(table?.rows).toHaveLength(2);
    expect(compareTableCells('$1,250.50', '$95.00')).toBeGreaterThan(0);
    expect(compareTableCells('12%', '4%')).toBeGreaterThan(0);

    const csv = serializeTableToCsv(table!.headers, table!.rows);
    expect(csv).toBe('Service,Latency\nGateway,120\n"Worker, ""A""",45');
  });

  it('parses unified diffs into discrete hunks and rejects plain text', () => {
    const diff = parseUnifiedDiff(
      [
        'diff --git a/src/app.ts b/src/app.ts',
        '--- a/src/app.ts',
        '+++ b/src/app.ts',
        '@@ -10,3 +10,4 @@ export function boot()',
        ' const mode = "local";',
        '-const retries = 1;',
        '+const retries = 3;',
        '+const timeoutMs = 5000;',
      ].join('\n'),
    );
    expect(diff).not.toBeNull();
    expect(diff?.files).toEqual(['src/app.ts']);
    expect(diff?.totalAdded).toBe(2);
    expect(diff?.totalRemoved).toBe(1);
    expect(diff?.hunks).toHaveLength(1);

    expect(parseUnifiedDiff('plain text without diff markers')).toBeNull();
  });

  it('parses zv-http payloads with headers/status and raw JSON payloads', () => {
    const http = parseHttpInspectorPayload(
      JSON.stringify({
        method: 'post',
        url: '/api/v1/forge/bundles',
        status: 201,
        durationMs: 18,
        headers: { 'content-type': 'application/json' },
        body: { ok: true, id: 'focus-pill' },
      }),
    );
    expect(http?.method).toBe('POST');
    expect(http?.status).toBe(201);
    expect(http?.headers?.['content-type']).toBe('application/json');

    const rawJson = parseHttpInspectorPayload('[{"id":1}]');
    expect(rawJson?.body).toEqual([{ id: 1 }]);
    expect(parseHttpInspectorPayload('not json')).toBeNull();
  });
});

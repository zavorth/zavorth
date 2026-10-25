/**
 * The design export upload tool - the connected hand to Slides and Canva.
 *
 * These tests prove the connection contract: not connected answers with
 * the exact connect steps (never a silent failure), a connected Google
 * Slides receives the branded deck as a real multipart upload carrying
 * the PPTX bytes, Canva is told the truth about needing a hosted URL,
 * and an import is submitted with the operator's link. Cloud stays
 * opt-in: nothing is reachable without a token in the connectors file.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { DesignExportUploadTool } from '../../../../src/domain/ecosystem/tools/DesignExportUploadTool.js';

let connectorsPath: string;

function writeConnectors(content: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(connectorsPath), { recursive: true });
  fs.writeFileSync(connectorsPath, JSON.stringify(content, null, 2), 'utf-8');
}

function lastUploadBody(init: RequestInit | undefined): Buffer {
  return Buffer.from(init?.body as Uint8Array);
}

beforeEach(() => {
  connectorsPath = path.join(os.tmpdir(), `zavorth-connectors-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  writeConnectors({});
});

afterEach(() => {
  try {
    fs.unlinkSync(connectorsPath);
  } catch {
    // already gone
  }
});

describe('the design export upload tool', () => {
  it('answers with the connect steps when Google Slides is not connected', async () => {
    const tool = new DesignExportUploadTool({ connectorsPath });
    const result = await tool.execute({ service: 'google-slides', title: 'Launch Plan', markdown_text: 'hello' });
    expect(result).toContain('not connected yet');
    expect(result).toContain('connection card');
    expect(result).toContain('straight to the runtime');
  });

  it('answers with the connect steps when Canva is not connected', async () => {
    const tool = new DesignExportUploadTool({ connectorsPath });
    const result = await tool.execute({ service: 'canva', title: 'Launch Plan' });
    expect(result).toContain('not connected yet');
    expect(result).toContain('canva.dev');
  });

  it('refuses an unknown service by name', async () => {
    const tool = new DesignExportUploadTool({ connectorsPath });
    const result = await tool.execute({ service: 'sparkol', title: 'Launch Plan' });
    expect(result).toContain('"sparkol" is not one of');
  });

  it('uploads the branded deck to Google Slides as a multipart convert upload', async () => {
    writeConnectors({ googleSlides: { accessToken: 'test-token' } });
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fetchImpl: typeof fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(JSON.stringify({ id: 'deck-123', webViewLink: 'https://docs.google.com/presentation/d/deck-123/edit' }), { status: 200 });
    };
    const tool = new DesignExportUploadTool({ connectorsPath, fetchImpl });

    const result = await tool.execute({ service: 'google-slides', title: 'Launch Plan', markdown_text: 'hello world' });

    expect(result).toContain('https://docs.google.com/presentation/d/deck-123/edit');
    expect(capturedUrl).toContain('https://www.googleapis.com/upload/drive/v3/files');
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-token');
    expect(headers['Content-Type']).toContain('multipart/related; boundary=');

    const body = lastUploadBody(capturedInit);
    expect(body.subarray(0, 4).toString('latin1')).not.toBe('%PDF');
    const bodyText = body.toString('latin1');
    expect(bodyText).toContain('application/vnd.google-apps.presentation');
    const pptxSignature = body.indexOf(Buffer.from([0x50, 0x4b]));
    expect(pptxSignature).toBeGreaterThan(0);
  });

  it('tells the truth about Canva needing a hosted URL before importing', async () => {
    writeConnectors({ canva: { accessToken: 'test-token' } });
    const tool = new DesignExportUploadTool({ connectorsPath });
    const result = await tool.execute({ service: 'canva', title: 'Launch Plan' });
    expect(result).toContain('public URL');
    expect(result).toContain('share');
  });

  it('submits the Canva import with the operator link when one is provided', async () => {
    writeConnectors({ canva: { accessToken: 'test-token' } });
    let capturedBody = '';
    const fetchImpl: typeof fetch = async (_url, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ job: { id: 'job-77', status: 'created' } }), { status: 200 });
    };
    const tool = new DesignExportUploadTool({ connectorsPath, fetchImpl });

    const result = await tool.execute({
      service: 'canva',
      title: 'Launch Plan',
      public_url: 'https://share.example.com/decks/launch-plan',
    });

    expect(result).toContain('job-77');
    expect(result).toContain('Launch Plan');
    expect(JSON.parse(capturedBody)).toEqual({ asset: { url: 'https://share.example.com/decks/launch-plan' } });
  });
});

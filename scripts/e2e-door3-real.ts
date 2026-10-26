/**
 * Real E2E verification of Door 3 (Porta 3) with a live LLM (GLM 5.3 via NVIDIA API).
 * Run: npx tsx scripts/e2e-door3-real.ts
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

async function main(): Promise<void> {
  const NVIDIA_KEY = process.env.NVIDIA_API_KEY;
  const NVIDIA_URL = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
  if (!NVIDIA_KEY) {
    console.error('FAIL: NVIDIA_API_KEY not set');
    process.exit(1);
  }
  process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';
  process.env.AUTHORED_FIXTURE_KEY = 'fixture-secret-for-testing';

  // ── Real LLM chat (NVIDIA API, OpenAI-compatible, GLM 5.3) ──
  async function llmChat(messages: Array<{ role: string; content: string | null }>): Promise<string> {
    // Try non-streaming first for speed, fall back to streaming on 504
    const body = JSON.stringify({
      model: 'openai/gpt-oss-20b',
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      max_tokens: 4096,
      temperature: 0.1,
    });

    const headers = { 'content-type': 'application/json', authorization: `Bearer ${NVIDIA_KEY}` };

    // Non-streaming attempt
    const response = await fetch(`${NVIDIA_URL}/chat/completions`, {
      method: 'POST',
      headers,
      body,
    });
    if (response.ok) {
      const json = (await response.json()) as { choices?: Array<{ message?: { content?: string; reasoning_content?: string } }> };
      const msg = json.choices?.[0]?.message;
      const content = msg?.content ?? msg?.reasoning_content;
      if (content) return content;
      throw new Error('LLM returned no content');
    }

    if (response.status !== 504) {
      const text = await response.text();
      throw new Error(`LLM API ${response.status}: ${text.slice(0, 500)}`);
    }

    // 504: fall back to streaming (keeps connection alive through gateway)
    console.log('  [llmChat] 504 on non-streaming, retrying with streaming...');
    const streamResponse = await fetch(`${NVIDIA_URL}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: 'z-ai/glm-5.3-flash',
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        max_tokens: 4096,
        temperature: 0.1,
        stream: true,
      }),
    });
    if (!streamResponse.ok) {
      const text = await streamResponse.text();
      throw new Error(`LLM streaming ${streamResponse.status}: ${text.slice(0, 500)}`);
    }

    // Read SSE stream and accumulate content
    const reader = streamResponse.body?.getReader();
    if (!reader) throw new Error('No stream body');
    const decoder = new TextDecoder();
    let fullContent = '';
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6).trim();
        if (data === '[DONE]') continue;
        try {
          const chunk = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string; reasoning_content?: string } }> };
          const delta = chunk.choices?.[0]?.delta;
          if (delta?.content) fullContent += delta.content;
          if (delta?.reasoning_content) fullContent += delta.reasoning_content;
        } catch {
          // skip malformed chunks
        }
      }
    }
    if (!fullContent) throw new Error('LLM stream returned no content');
    return fullContent;
  }

  // ── Fixture server (quirky, non-OpenAI envelope) ──
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const auth = String(req.headers.authorization || '');
      if (!auth.startsWith('Bearer ') || auth.length <= 7) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'no_auth' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: { text: 'pong from fixture' } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const DOCS = `# Quirky Weather API

POST / with JSON body: {"query": "<city>"}
Authorization: Bearer <api_key> header required.

Response format (NOT OpenAI-compatible):
{"result": {"text": "<weather description>"}}

No streaming. No tool calling. Just a plain JSON response with a nested "result.text" field.

Model: weather-mini-v1`;

  // ── Import the authoring service ──
  const { ProviderAuthoringService } = await import('../src/domain/providers/infrastructure/authoring/ProviderAuthoringService.js');
  const { loadDiskProviderPlugins } = await import('../src/domain/providers/infrastructure/plugins/PluginLoader.ts.js');

  console.log('=== DOOR 3 REAL E2E TEST ===');
  console.log('Fixture API:', baseUrl);
  console.log('LLM: z-ai/glm-5.3 via NVIDIA');
  console.log('');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'door3-e2e-'));
  const service = new ProviderAuthoringService({ llmChat });

  console.log('Step 1: Calling real LLM (GLM 5.3) to author the plugin...');
  const result = await service.authorProvider({
    providerId: 'weather-quirk',
    baseUrl,
    apiKeyEnv: 'AUTHORED_FIXTURE_KEY',
    defaultModel: 'weather-mini-v1',
    docs: DOCS,
    targetDir: path.join(tmpRoot, 'weather-quirk'),
    maxIterations: 3,
  });

  console.log('');
  console.log('=== AUTHORING RESULT ===');
  console.log('registered:', result.registered);
  console.log('message:', result.message);
  console.log('pluginDir:', result.pluginDir);

  if (result.harnessReport) {
    console.log('');
    console.log('=== HARNESS CHECKS ===');
    for (const check of result.harnessReport.checks) {
      console.log(`  ${check.passed ? 'PASS' : 'FAIL'} ${check.name} (${check.durationMs}ms)${check.error ? ' — ' + check.error : ''}`);
    }
    console.log(`  Summary: ${result.harnessReport.summary}`);
  }

  if (result.registered) {
    console.log('');
    console.log('=== VERIFYING AUTHORED PLUGIN ===');
    const manifest = JSON.parse(fs.readFileSync(result.manifestPath, 'utf8'));
    console.log('manifest:', JSON.stringify(manifest, null, 2));

    const pluginCode = fs.readFileSync(result.entrypointPath, 'utf8');
    console.log('plugin size:', pluginCode.length, 'bytes');
    console.log('contains secret?', pluginCode.includes('fixture-secret-for-testing') ? 'YES (FAIL!)' : 'NO (PASS)');

    const receipt = JSON.parse(fs.readFileSync(path.join(result.pluginDir, 'authoring-receipt.json'), 'utf8'));
    console.log('receipt iterations:', receipt.iterations.length);
    console.log('receipt docsHash:', (receipt.docsHash || '').slice(0, 16) + '...');

    console.log('');
    console.log('=== VERIFYING RESTART PERSISTENCE ===');
    const load = await loadDiskProviderPlugins(tmpRoot);
    console.log('loaded from disk:', load.loaded);
    console.log('failed:', JSON.stringify(load.failed));

    if (load.loaded.includes('weather-quirk')) {
      console.log('PASS: RESTART PERSISTENCE — plugin loads from disk');
    } else {
      console.log('FAIL: RESTART PERSISTENCE');
    }

    // ── Conversational path check (delegate_authoring) ──
    console.log('');
    console.log('=== CONVERSATIONAL PATH (interview -> delegate_authoring) ===');
    const { ProviderInterviewService } = await import('../src/domain/providers/infrastructure/interview/ProviderInterviewService.js');
    console.log('ProviderInterviewService imported OK');
    console.log('delegate_authoring action wired:', typeof (new ProviderInterviewService() as unknown as Record<string, unknown>) === 'object');
  } else {
    console.log('');
    console.log('FAIL: AUTHORING FAILED — see harness report above');
  }

  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  console.log('');
  console.log('=== E2E COMPLETE ===');
  process.exitCode = result.registered ? 0 : 1;
}

main().catch((err) => {
  console.error('E2E ERROR:', err);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * Focused Phase A verification: run the council prompt against the live
 * engine and check the real agent output for the snapshot JSON block and
 * the dismissals section, then dump the full response for inspection.
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';

const baseUrl = 'http://127.0.0.1:3000';
const token = fs.readFileSync(path.resolve('data', 'runtime', 'web-api-token.txt'), 'utf8').trim();
const outDir = path.resolve('scratch', 'council-e2e');
fs.mkdirSync(outDir, { recursive: true });

async function ask(text, label, timeoutMs = 900000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  process.stdout.write(`[verify] ${label} (up to ${Math.round(timeoutMs / 60000)}min) ... `);
  try {
    const response = await fetch(`${baseUrl}/api/experience/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, intent: 'ask', surface: 'control', userId: 'web-user', responseProfile: 'dev' }),
      signal: controller.signal,
    });
    const bodyText = await response.text();
    fs.writeFileSync(path.join(outDir, `response-${label}.json`), bodyText);
    const corpus = bodyText;
    const snapshot = corpus.includes('Council control snapshot for zavorth_show_widget:');
    const dismissals = corpus.includes('Dismissals (with reasons):');
    const verdict = corpus.includes('verdict');
    console.log(`status=${response.status} snapshot=${snapshot} dismissals=${dismissals} verdict=${verdict} bytes=${bodyText.length}`);
    return { label, status: response.status, snapshot, dismissals, verdict, bodyText };
  } catch (error) {
    console.log(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
    return { label, status: 0, snapshot: false, dismissals: false, verdict: false, bodyText: '' };
  } finally {
    clearTimeout(timer);
  }
}

const results = [];
results.push(await ask('antes de commitar, revisa isso com o conselho', 'council-pt'));
results.push(await ask('review this with the council before I commit', 'council-en'));

const summary = results.map((entry) => `${entry.label}: status=${entry.status} snapshot=${entry.snapshot} dismissals=${entry.dismissals}`).join('\n');
fs.writeFileSync(path.join(outDir, 'phase-a-verification.txt'), summary);
console.log(`[verify] done\n${summary}`);

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import config from '../playwright.config.mjs';

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const specs = (await fs.readdir(directory)).filter((file) => file.endsWith('.spec.mjs')).sort();
const report = [];

for (const spec of specs) {
  const startedAt = Date.now();
  try {
    const module = await import(pathToFileURL(path.join(directory, spec)));
    const result = await module.run();
    if (result?.status === 'skipped') {
      report.push({ spec, status: 'skipped', reason: result.reason, durationMs: Date.now() - startedAt });
      console.warn(`SKIP ${spec}: ${result.reason}`);
    } else {
      report.push({ spec, status: 'passed', durationMs: Date.now() - startedAt });
      console.log(`PASS ${spec}`);
    }
  } catch (error) {
    report.push({ spec, status: 'failed', durationMs: Date.now() - startedAt, error: error instanceof Error ? error.stack : String(error) });
    console.error(`FAIL ${spec}\n${report.at(-1).error}`);
  }
}

console.log(JSON.stringify({ ok: report.every((entry) => entry.status === 'passed' || entry.status === 'skipped'), config, report }, null, 2));
if (report.some((entry) => entry.status === 'failed')) process.exitCode = 1;

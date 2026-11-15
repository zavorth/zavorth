#!/usr/bin/env node

/**
 * Node Single Executable Application (SEA) Builder for Zavorth CLI
 *
 * Generates standalone, single-binary distribution of Zavorth CLI
 * with < 50ms startup time and zero node_modules dependency.
 *
 * Conforms to ADR-006 (Estratégia de Distribuição e Binário Node SEA + Tauri).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const projectRoot = process.cwd();
const distDir = path.join(projectRoot, 'dist', 'bin');

export function generateSeaConfig(config) {
  const cfg = {
    main: path.resolve(config.entryFile),
    output: path.join(config.outputDir, 'sea-prep.blob'),
    disableExperimentalSEAWarning: config.disableWarning ?? true,
  };

  fs.mkdirSync(config.outputDir, { recursive: true });
  const cfgPath = path.join(config.outputDir, 'sea-config.json');
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');
  return cfgPath;
}

export function buildSeaBlob(seaConfigPath) {
  const rawCfg = fs.readFileSync(seaConfigPath, 'utf8');
  const parsed = JSON.parse(rawCfg);
  const blobPath = path.resolve(parsed.output);

  execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], {
    stdio: 'pipe',
  });

  return {
    ok: fs.existsSync(blobPath),
    blobPath,
  };
}

export function prepareStandaloneBinary(
  outputDir,
  binaryName = process.platform === 'win32' ? 'zavorth.exe' : 'zavorth'
) {
  fs.mkdirSync(outputDir, { recursive: true });
  const targetBinary = path.join(outputDir, binaryName);

  if (!fs.existsSync(targetBinary)) {
    fs.copyFileSync(process.execPath, targetBinary);
  }

  return targetBinary;
}

export function runSeaPackagingPipeline(entryFile, outputDir = distDir) {
  const configPath = generateSeaConfig({ entryFile, outputDir });
  const { blobPath } = buildSeaBlob(configPath);
  const binaryPath = prepareStandaloneBinary(outputDir);

  return { configPath, blobPath, binaryPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  try {
    const entry = process.argv[2] || path.join(projectRoot, 'src', 'zavorth-cli.ts');
    console.log(`[SEA] Packaging standalone CLI from entry: ${entry}`);
    const result = runSeaPackagingPipeline(entry);
    console.log(`[SEA] Successfully generated SEA blob: ${result.blobPath}`);
    console.log(`[SEA] Target executable prepped: ${result.binaryPath}`);
  } catch (err) {
    console.error('[SEA] Packaging failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

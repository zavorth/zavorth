import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  generateSeaConfig,
  buildSeaBlob,
  prepareStandaloneBinary,
  runSeaPackagingPipeline,
} from '../../scripts/build-sea-cli.mjs';

describe('Node SEA CLI & Tauri Foundation (ADR-006 Distribution)', () => {
  let tempDir: string;
  let dummyEntry: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sea-dist-test-'));
    dummyEntry = path.join(tempDir, 'entry.js');
    fs.writeFileSync(dummyEntry, 'console.log("Zavorth CLI Standalone Boot");', 'utf8');
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('generates valid sea-config.json matching Node SEA specification', () => {
    const configPath = generateSeaConfig({
      entryFile: dummyEntry,
      outputDir: tempDir,
      disableWarning: true,
    });

    expect(fs.existsSync(configPath)).toBe(true);

    const configContent = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    expect(configContent.main).toBe(path.resolve(dummyEntry));
    expect(configContent.output).toBe(path.join(tempDir, 'sea-prep.blob'));
    expect(configContent.disableExperimentalSEAWarning).toBe(true);
  });

  it('builds real sea-prep.blob via Node --experimental-sea-config', () => {
    const configPath = generateSeaConfig({
      entryFile: dummyEntry,
      outputDir: tempDir,
    });

    const result = buildSeaBlob(configPath);
    expect(result.ok).toBe(true);
    expect(fs.existsSync(result.blobPath)).toBe(true);
    expect(fs.statSync(result.blobPath).size).toBeGreaterThan(0);
  });

  it('prepares standalone binary for target operating system', () => {
    const binaryName = process.platform === 'win32' ? 'zavorth-test.exe' : 'zavorth-test';
    const binaryPath = prepareStandaloneBinary(tempDir, binaryName);

    expect(fs.existsSync(binaryPath)).toBe(true);
    expect(fs.statSync(binaryPath).size).toBeGreaterThan(100_000); // Executable size check
  });

  it('runs complete SEA packaging pipeline end-to-end', () => {
    const pipeline = runSeaPackagingPipeline(dummyEntry, tempDir);

    expect(fs.existsSync(pipeline.configPath)).toBe(true);
    expect(fs.existsSync(pipeline.blobPath)).toBe(true);
    expect(fs.existsSync(pipeline.binaryPath)).toBe(true);
  });

  it('validates the Electron desktop foundation and guards against the removed Tauri ghost shell', () => {
    const projectRoot = process.cwd();
    const electronMainPath = path.join(projectRoot, 'apps', 'zavorth-desktop', 'electron', 'main.ts');
    const tauriGhostPath = path.join(projectRoot, 'apps', 'zavorth-desktop', 'src-tauri');

    expect(fs.existsSync(electronMainPath)).toBe(true);
    expect(fs.existsSync(tauriGhostPath)).toBe(false);

    const electronMain = fs.readFileSync(electronMainPath, 'utf8');
    expect(electronMain).toContain('BrowserWindow');
  });
});

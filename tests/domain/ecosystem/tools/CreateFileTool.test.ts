
import fs from 'fs';
import os from 'os';
import path from 'path';
import { CreateFileTool } from '../../../../src/domain/ecosystem/tools/CreateFileTool.js';
import { Database } from '../../../../src/shared/infrastructure/storage/Database.js';


describe('CreateFileTool', () => {
  const originalCwd = path.resolve(__dirname, '../../../../');
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-output-'));
    process.chdir(tempDir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    // The file-lock guard opens the project database lazily; on Windows the
    // open handle blocks removing the temp workspace, so close it first.
    Database.resetForTests();
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('creates files inside output/', async () => {
    const tool = new CreateFileTool();
    const response = JSON.parse(await tool.execute({ filepath: 'docs/test.md', content: '# ok' }));

    expect(response.success).toBe(true);
    expect(response.policy).toEqual({
      access: 'write',
      scope: 'workspace_output',
    });
    expect(fs.existsSync(path.join(tempDir, 'output', 'docs', 'test.md'))).toBe(true);
  });

  it('blocks sibling-prefix escapes outside output/', async () => {
    const tool = new CreateFileTool();
    const response = JSON.parse(await tool.execute({ filepath: '../output-evil/pwned.txt', content: 'nope' }));

    expect(response.error).toContain('output/');
    expect(fs.existsSync(path.join(tempDir, 'output-evil', 'pwned.txt'))).toBe(false);
  });

  it('rejects overwriting an existing binary file with text', async () => {
    const tool = new CreateFileTool();
    const outputDir = path.join(tempDir, 'output');
    fs.mkdirSync(outputDir, { recursive: true });
    const binaryFilePath = path.join(outputDir, 'sample.bin');

    // Create a binary file containing null bytes and non-printable bytes
    const binaryData = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0x00, 0x10]);
    fs.writeFileSync(binaryFilePath, binaryData);

    const response = JSON.parse(await tool.execute({ filepath: 'sample.bin', content: 'new text content' }));
    expect(response.error).toContain('Cannot overwrite binary file');
    // Verify file was NOT overwritten
    const currentBytes = fs.readFileSync(binaryFilePath);
    expect(currentBytes.equals(binaryData)).toBe(true);
  });

  it('verifies byte integrity on valid UTF-8 writes', async () => {
    const tool = new CreateFileTool();
    const response = JSON.parse(await tool.execute({ filepath: 'utf8-test.txt', content: 'Hello 🚀 World \u00A9 2026' }));
    expect(response.success).toBe(true);
    expect(response.size).toContain('bytes');

    const written = fs.readFileSync(path.join(tempDir, 'output', 'utf8-test.txt'), 'utf-8');
    expect(written).toBe('Hello 🚀 World \u00A9 2026');
  });
});

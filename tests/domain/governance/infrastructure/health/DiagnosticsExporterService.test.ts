import fs from 'fs';
import os from 'os';
import path from 'path';
import { DiagnosticsExporterService } from '../../../../../src/domain/governance/infrastructure/health/DiagnosticsExporterService';
import { Database } from '../../../../../src/shared/infrastructure/storage/Database.js';

describe('DiagnosticsExporterService', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('gathers, sanitizes, and exports diagnostics to a target file', async () => {
    const root = createWorkspace();
    const outputPath = path.join(root, 'exports', 'diagnostics.json');

    // Create a mock .env file with sensitive and non-sensitive keys for multiple providers
    fs.writeFileSync(
      path.join(root, '.env'),
      [
        'ZAVORTH_DEFAULT_PROVIDER=gemini',
        'GEMINI_API_KEY=mock-gemini-key',
        'OPENAI_API_KEY=mock-openai-key',
        'ANTHROPIC_API_KEY=mock-anthropic-key',
        'DEEPSEEK_API_KEY=mock-deepseek-key',
        'SLACK_BOT_TOKEN=mock-slack-token',
        'ZAVORTH_WEB_AUTH_TOKEN=secretTokenValue',
        'USER_PROFILE_DIR=C:\\Users\\john-doe\\project',
        'PROJECT_NAME=ZavorthTest',
      ].join('\n'),
      'utf8',
    );

    // Initialize Database to ensure it can run diagnostics queries
    const db = await Database.getInstance();
    expect(db).toBeDefined();

    const service = new DiagnosticsExporterService();
    const report = await service.export({
      projectRoot: root,
      outputPath,
    });

    expect(report.contractVersion).toBe('zavorth-diagnostics-export/1');
    expect(report.projectRoot).toContain('[REDACTED_PATH]');
    
    // Verify file output
    expect(fs.existsSync(outputPath)).toBe(true);
    const fileContent = fs.readFileSync(outputPath, 'utf8');
    const parsed = JSON.parse(fileContent);

    expect(parsed.contractVersion).toBe('zavorth-diagnostics-export/1');
    expect(parsed.env.GEMINI_API_KEY).toBe('[redacted-secret]');
    expect(parsed.env.OPENAI_API_KEY).toBe('[redacted-secret]');
    expect(parsed.env.ANTHROPIC_API_KEY).toBe('[redacted-secret]');
    expect(parsed.env.DEEPSEEK_API_KEY).toBe('[redacted-secret]');
    expect(parsed.env.SLACK_BOT_TOKEN).toBe('[redacted-secret]');
    expect(parsed.env.ZAVORTH_WEB_AUTH_TOKEN).toBe('[redacted-secret]');
    expect(parsed.env.PROJECT_NAME).toBe('ZavorthTest');
    expect(parsed.env.USER_PROFILE_DIR).toContain('[REDACTED_PATH]');
    expect(fileContent).not.toContain('mock-gemini-key');
    expect(fileContent).not.toContain('mock-openai-key');
    expect(fileContent).not.toContain('mock-anthropic-key');
    expect(fileContent).not.toContain('mock-deepseek-key');
    expect(fileContent).not.toContain('mock-slack-token');
    expect(fileContent).not.toContain('secretTokenValue');
    expect(fileContent).not.toContain('john-doe');
  });

  function createWorkspace(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-diagnostics-'));
    tempDirs.push(root);
    return root;
  }
});

import { describe, expect, it } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { DocumentGenerateTool } from '../../../src/domain/ecosystem/tools/DocumentGenerateTool.js';
import { DocumentSubsystem } from '../../../src/domain/documents/application/DocumentSubsystem.js';
import { SystemConfigTool } from '../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';

describe('DocumentGenerateTool', () => {
  const tmpDir = path.join(os.tmpdir(), `zavorth_doc_test_${Date.now()}`);

  it('generates a docx file through the tool execution interface', async () => {
    const tool = new DocumentGenerateTool();
    expect(tool.name).toBe('document_generate');
    expect(tool.description).toContain('DOCX');

    const resultStr = await tool.execute({
      title: 'Monthly Summary',
      format: 'docx',
      content: '# Monthly Summary\n\nAll targets reached.\n- Goal A achieved\n- Goal B achieved',
      output_dir: tmpDir,
      file_name: 'monthly_summary.docx',
    });

    const result = JSON.parse(resultStr);
    expect(result.status).toBe('success');
    expect(result.file_name).toBe('monthly_summary.docx');
    expect(result.format).toBe('docx');
    expect(result.byte_length).toBeGreaterThan(500);
    expect(fs.existsSync(result.file_path)).toBe(true);

    // Clean up
    try {
      fs.unlinkSync(result.file_path);
      fs.rmdirSync(tmpDir);
    } catch {
      // Ignore cleanup error
    }
  });

  it('gracefully handles and returns structured error for unsupported target format', async () => {
    const tool = new DocumentGenerateTool();
    const resultStr = await tool.execute({
      title: 'Bad Format Test',
      format: 'unsupported_binary_format_xyz',
    });

    const parsed = JSON.parse(resultStr);
    expect(parsed.success).toBe(false);
    expect(parsed.code).toBe('VALIDATION_ERROR');
  });
});

describe('DocumentSubsystem via SystemConfigTool', () => {
  it('allows meta-tools to inspect and configure document plane defaults', async () => {
    const registry = new SubsystemRegistry();
    const docSubsystem = new DocumentSubsystem();
    registry.register(docSubsystem);

    const configTool = new SystemConfigTool({ registry });

    // 1. List
    const listResStr = await configTool.execute({ action: 'list' });
    const listRes = JSON.parse(listResStr);
    expect(listRes.subsystems.some((s: { id: string }) => s.id === 'document-plane')).toBe(true);

    // 2. Get current state
    const getResStr = await configTool.execute({ action: 'get', subsystemId: 'document-plane' });
    const getRes = JSON.parse(getResStr);
    expect(getRes.subsystemId).toBe('document-plane');
    expect(getRes.state.config.defaultFormat).toBe('docx');

    // 3. Configure through meta-tool
    const configResStr = await configTool.execute({
      action: 'configure',
      subsystemId: 'document-plane',
      change: {
        defaultFormat: 'pdf',
        defaultAuthor: 'Zavorth Autonomous Agent',
      },
    });

    const configRes = JSON.parse(configResStr);
    expect(configRes.status).toBe('applied');

    // Verify changed state
    expect(docSubsystem.getConfig().defaultFormat).toBe('pdf');
    expect(docSubsystem.getConfig().defaultAuthor).toBe('Zavorth Autonomous Agent');

    // 4. Test validation failure
    const invalidResStr = await configTool.execute({
      action: 'configure',
      subsystemId: 'document-plane',
      change: {
        defaultFormat: 'invalid_format_foo',
      },
    });
    const invalidRes = JSON.parse(invalidResStr);
    expect(invalidRes.status).toBe('invalid');

    // 5. Test snapshot and restore
    const snapshot = docSubsystem.snapshot();
    await docSubsystem.apply({ defaultFormat: 'xlsx' });
    expect(docSubsystem.getConfig().defaultFormat).toBe('xlsx');
    await docSubsystem.restore(snapshot);
    expect(docSubsystem.getConfig().defaultFormat).toBe('pdf');
  });
});

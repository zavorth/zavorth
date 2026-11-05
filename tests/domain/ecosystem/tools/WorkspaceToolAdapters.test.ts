
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ToolRuntimeService } from '../../../../src/domain/ecosystem/tools/tools/ToolRuntimeService.js';
import { Database } from '../../../../src/shared/infrastructure/storage/Database.js';

import { WorkspaceListTool } from '../../../../src/domain/ecosystem/tools/workspace/WorkspaceListTool.js';
import { WorkspaceReadTool } from '../../../../src/domain/ecosystem/tools/workspace/WorkspaceReadTool.js';
import { WorkspaceWriteTool } from '../../../../src/domain/ecosystem/tools/workspace/WorkspaceWriteTool.js';

describe('Workspace tool adapters', () => {
  const originalCwd = path.resolve(__dirname, '../../../../');
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-workspace-adapters-'));
    fs.mkdirSync(path.join(tempDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'README.md'), '# ok', 'utf8');
    process.chdir(tempDir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    // The write tool opens the shared SQLite store, which the artifacts place
    // inside the current workspace and keeps the file open for the singleton's
    // lifetime. Close it, otherwise Windows refuses to remove the directory.
    Database.resetForTests();
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('exposes workspace adapter names through the existing runtime catalog', () => {
    const tools = [
      new WorkspaceReadTool(),
      new WorkspaceListTool(),
      new WorkspaceWriteTool(),
    ];
    const runtime = new ToolRuntimeService(
      {
        getToolDefinitions: jest.fn().mockReturnValue([]),
        getAllTools: jest.fn().mockReturnValue(tools),
        getTool: jest.fn((name: string) => tools.find((tool) => tool.name === name)),
      } as unknown as import('../../../../src/domain/ecosystem/tools/ToolRegistry.ts').ToolRegistry,
      {
        executeTool: jest.fn(),
      } as unknown as import('../../../../src/domain/execution/infrastructure/executors/ToolExecutor.ts').ToolExecutor,
    );

    expect(runtime.listToolsByGroup('workspace').map((tool) => tool.id)).toEqual([
      'workspace.read',
      'workspace.list',
      'workspace.write',
    ]);
  });

  it('delegates read, list and write behavior to the current legacy aliases', async () => {
    const readTool = new WorkspaceReadTool();
    const listTool = new WorkspaceListTool();
    const writeTool = new WorkspaceWriteTool();

    await expect(readTool.execute({ filePath: 'README.md' })).resolves.toBe('# ok');
    await expect(listTool.execute({ dirPath: '.' })).resolves.toContain('[FILE] README.md');

    const writeResult = JSON.parse(await writeTool.execute({
      filepath: 'notes/result.md',
      content: 'done',
    }));
    expect(writeResult).toEqual(expect.objectContaining({
      success: true,
      policy: {
        access: 'write',
        scope: 'workspace_output',
      },
    }));
    expect(fs.existsSync(path.join(tempDir, 'output', 'notes', 'result.md'))).toBe(true);
  });
});

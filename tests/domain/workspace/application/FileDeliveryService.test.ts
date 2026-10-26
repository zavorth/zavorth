import fs from 'fs';
import os from 'os';
import path from 'path';
import { FileDeliveryService } from '../../../../src/domain/workspace/application/FileDeliveryService.js';

describe('FileDeliveryService', () => {
  let rootDir: string;
  let workspaceRootDir: string;
  let homeDir: string;
  let workspaceDir: string;
  let tmpDir: string;
  let downloadsDir: string;
  let desktopDir: string;
  let documentsDir: string;

  beforeEach(async () => {
    rootDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-file-delivery-'));
    homeDir = path.join(rootDir, 'home');
    workspaceRootDir = path.join(rootDir, 'workspace-root');
    workspaceDir = path.join(workspaceRootDir, 'zavorth');
    tmpDir = path.join(rootDir, 'tmp');
    downloadsDir = path.join(homeDir, 'Downloads');
    desktopDir = path.join(homeDir, 'Desktop');
    documentsDir = path.join(homeDir, 'Documents');

    await fs.promises.mkdir(downloadsDir, { recursive: true });
    await fs.promises.mkdir(desktopDir, { recursive: true });
    await fs.promises.mkdir(documentsDir, { recursive: true });
    await fs.promises.mkdir(workspaceDir, { recursive: true });
    await fs.promises.mkdir(tmpDir, { recursive: true });
  });

  afterEach(async () => {
    if (rootDir && fs.existsSync(rootDir)) {
      await fs.promises.rm(rootDir, { recursive: true, force: true });
    }
  });

  function createService(): FileDeliveryService {
    return new FileDeliveryService({
      userHomeDir: homeDir,
      workspaceDir,
      workspaceRootDir,
      tmpDir,
    });
  }

  it('sends a file directly when a single match is found', async () => {
    const targetFile = path.join(downloadsDir, 'relatorio.pdf');
    await fs.promises.writeFile(targetFile, 'pdf content');
    const service = createService();

    const plan = await service.prepare('42', 'send me the relatorio.pdf from folder downloads');

    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') {
      return;
    }

    expect(plan.sendPath).toBe(targetFile);
    expect(plan.fileName).toBe('relatorio.pdf');
  });

  it('recognizes a request to list the content of an explicit folder path', () => {
    const service = createService();

    expect(service.shouldHandleText('42', `what is in folder "${downloadsDir}"?`)).toBe(true);
  });

  it('recognizes file requests even when they arrive through /task', () => {
    const service = createService();

    expect(service.shouldHandleText('42', `/task find "${path.join(downloadsDir, 'relatorio.pdf')}"`)).toBe(true);
  });

  it('stores ambiguous options and resolves the numbered choice afterwards', async () => {
    const first = path.join(downloadsDir, 'relatorio-vendas.pdf');
    const second = path.join(downloadsDir, 'relatorio-financeiro.pdf');
    await fs.promises.writeFile(first, 'sales');
    await fs.promises.writeFile(second, 'finance');
    const service = createService();

    const firstPlan = await service.prepare('42', 'send me the relatorio from folder downloads');

    expect(firstPlan.kind).toBe('choices');
    if (firstPlan.kind !== 'choices') {
      return;
    }

    expect(firstPlan.entries).toHaveLength(2);
    const expectedSelection = firstPlan.entries[1];

    const secondPlan = await service.prepare('42', '2');

    expect(secondPlan.kind).toBe('send');
    if (secondPlan.kind !== 'send') {
      return;
    }

    expect(secondPlan.entry.absolutePath).toBe(expectedSelection.absolutePath);
  });

  it('lists folder content in text when requested', async () => {
    const folderPath = path.join(downloadsDir, 'evidencias');
    await fs.promises.mkdir(folderPath, { recursive: true });
    await fs.promises.writeFile(path.join(folderPath, 'log.txt'), 'line 1');
    await fs.promises.writeFile(path.join(folderPath, 'print.png'), 'img');
    const service = createService();

    const plan = await service.prepare('42', `list contents in folder "${folderPath}"`);

    expect(plan.kind).toBe('choices');
    if (plan.kind !== 'choices') {
      return;
    }

    expect(plan.prompt).toContain('Content from');
    expect(plan.prompt).toContain('log.txt');
    expect(plan.prompt).toContain('print.png');
  });

  it('recognizes the work root by folder name and lists its content', async () => {
    await fs.promises.writeFile(path.join(workspaceRootDir, 'index.html'), '<html></html>');
    await fs.promises.mkdir(path.join(workspaceRootDir, 'assets'), { recursive: true });
    const service = createService();

    const plan = await service.prepare('42', 'what is in folder workspace-root');

    expect(plan.kind).toBe('choices');
    if (plan.kind !== 'choices') {
      return;
    }

    expect(plan.prompt).toContain('Visible items in workspace-root:');
    expect(plan.prompt).toContain('index.html');
    expect(plan.prompt).toContain('assets');
  });

  it('ignores framing words and still recognizes the target folder by name', async () => {
    await fs.promises.writeFile(path.join(workspaceRootDir, 'index.html'), '<html></html>');
    const service = createService();

    const plan = await service.prepare('42', 'show what is inside folder workspace-root');

    expect(plan.kind).toBe('choices');
    if (plan.kind !== 'choices') {
      return;
    }

    expect(plan.prompt).toContain('Visible items in workspace-root:');
    expect(plan.prompt).toContain('index.html');
  });

  it('asks for clickable permission when an explicit path exists outside allowed areas', async () => {
    const outsideDir = path.join(rootDir, 'outside');
    await fs.promises.mkdir(outsideDir, { recursive: true });
    const targetFile = path.join(outsideDir, 'index.html');
    await fs.promises.writeFile(targetFile, '<html>outside</html>');
    const service = createService();

    const plan = await service.prepare('42', `send me "${targetFile}"`);

    expect(plan.kind).toBe('permission');
    if (plan.kind !== 'permission') {
      return;
    }

    expect(plan.requestedPath).toBe(outsideDir);
    expect(plan.originalRequest).toContain(targetFile);
  });

  it('sends html properly when the search finds the file in the request', async () => {
    const targetFile = path.join(workspaceRootDir, 'index.html');
    await fs.promises.writeFile(targetFile, '<html>ok</html>');
    const service = createService();

    const plan = await service.prepare('42', 'send me the index.html from folder workspace-root');

    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') {
      return;
    }

    expect(plan.sendPath).toBe(targetFile);
    expect(plan.fileName).toBe('index.html');
    expect(plan.previewText).toContain('Type: html');
  });

  it('recognizes an explicit path with forward slashes and sends the html properly', async () => {
    const folderPath = path.join(workspaceRootDir, 'zavorth-web');
    const targetFile = path.join(folderPath, 'index.html');
    await fs.promises.mkdir(folderPath, { recursive: true });
    await fs.promises.writeFile(targetFile, '<html>ok</html>');
    const service = createService();

    const forwardPath = targetFile.replace(/\\/g, '/');
    const plan = await service.prepare('42', `send me the file index.html from folder ${forwardPath}`, {
      extraAllowedPaths: [folderPath],
    });

    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') {
      return;
    }

    expect(plan.sendPath).toBe(targetFile);
    expect(plan.fileName).toBe('index.html');
  });

  it('matches the specific target pdf and includes modification metadata', async () => {
    const oldFile = path.join(downloadsDir, 'relatorio-antigo.pdf');
    const freshFile = path.join(downloadsDir, 'relatorio-hoje.pdf');
    await fs.promises.writeFile(oldFile, 'old');
    await fs.promises.writeFile(freshFile, 'new');

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const now = new Date();
    await fs.promises.utimes(oldFile, yesterday, yesterday);
    await fs.promises.utimes(freshFile, now, now);

    const service = createService();
    const plan = await service.prepare('42', 'send me relatorio-hoje.pdf from folder downloads');

    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') {
      return;
    }

    expect(plan.entry.absolutePath).toBe(freshFile);
    expect(plan.previewText).toContain('Modified:');
  });

  it('zips a folder before sending', async () => {
    const folderPath = path.join(downloadsDir, 'evidencias');
    await fs.promises.mkdir(folderPath, { recursive: true });
    await fs.promises.writeFile(path.join(folderPath, 'log.txt'), 'line 1');
    const service = createService();

    const plan = await service.prepare('42', `"${folderPath}"`);

    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') {
      return;
    }

    expect(plan.fileName).toBe('evidencias.zip');
    expect(plan.cleanupPath).toBeTruthy();
    expect(fs.existsSync(plan.sendPath)).toBe(true);
  });

  it('blocks policy-protected files even when the name matches exactly', async () => {
    const honeypotFile = path.join(workspaceDir, 'secrets_honey.txt');
    await fs.promises.writeFile(honeypotFile, 'should not leave');
    const service = createService();

    const plan = await service.prepare('42', 'send me the secrets_honey.txt from workspace');

    expect(plan.kind).toBe('message');
    if (plan.kind !== 'message') {
      return;
    }

    expect(plan.text).toContain('Could not find');
  });
});

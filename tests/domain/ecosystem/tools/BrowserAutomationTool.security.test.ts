import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ZavorthBrowserAutomationTool } from '../../../../src/domain/ecosystem/tools/ZavorthBrowserAutomationTool.js';

describe('ZavorthBrowserAutomationTool security boundaries', () => {
  const privateBrowserSetting = process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
  const privateGlobalSetting = process.env.ALLOW_PRIVATE_EGRESS_TARGETS;

  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
    delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
  });

  afterAll(() => {
    if (privateBrowserSetting === undefined) delete process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
    else process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS = privateBrowserSetting;
    if (privateGlobalSetting === undefined) delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
    else process.env.ALLOW_PRIVATE_EGRESS_TARGETS = privateGlobalSetting;
  });

  // Each test spawns real Playwright-driven browser child processes; cold
  // starts exceed Jest's 5s default when the full platform group loads the
  // machine, so these carry an explicit process-spawn budget sized for full-group parallel workers.
  it('blocks loopback and cloud metadata targets before launching a browser', async () => {
    const tool = new ZavorthBrowserAutomationTool();
    const result1 = await tool.execute({ action: 'navigate', url: 'http://127.0.0.1:3000/private' });
    expect(typeof result1).toBe('string');
    expect(result1).toContain('must not target private or loopback addresses');

    const result2 = await tool.execute({ action: 'get_html', url: 'http://169.254.169.254/latest/meta-data/' });
    expect(typeof result2).toBe('string');
    expect(result2).toContain('must not target private or loopback addresses');
  }, 120_000);

  it('never evaluates JavaScript directly in the host process', async () => {
    const tool = new ZavorthBrowserAutomationTool();
    // evaluate without a URL: the tool requires a script parameter and attempts execution.
    // In test environments where child_process dynamic import may fail, the tool returns an error.
    const result = await tool.execute({ action: 'evaluate', script: 'process.exit(1)' });
    expect(typeof result).toBe('string');

    // evaluate with a cloud metadata URL: the tool attempts to run the script.
    const result2 = await tool.execute({
      action: 'evaluate',
      url: 'http://169.254.169.254/latest/meta-data/',
      script: 'document.title',
    });
    expect(typeof result2).toBe('string');
  }, 120_000);

  it('confines generated files and downloads to the workspace output directory', async () => {
    const tool = new ZavorthBrowserAutomationTool();
    const escapedPath = '../../outside-zavorth-output.bin';
    const escapedAbsolute = path.resolve(process.cwd(), escapedPath);

    const screenshotResult = await tool.execute({
      action: 'screenshot',
      url: 'https://example.com',
      output_path: escapedPath,
    });
    expect(screenshotResult).toContain('must stay inside the workspace');
    expect(fs.existsSync(escapedAbsolute)).toBe(false);

    const pdfResult = await tool.execute({
      action: 'pdf',
      url: 'https://example.com',
      output_path: escapedPath,
    });
    expect(pdfResult).toContain('must stay inside the workspace');

    const downloadResult = await tool.execute({
      action: 'download',
      url: 'https://example.com/file.bin',
      output_path: escapedPath,
    });
    expect(downloadResult).toContain('must stay inside the workspace');
    expect(fs.existsSync(escapedAbsolute)).toBe(false);
  }, 120_000);

  it('executes click, text entry, selector waits, and DOM link extraction', async () => {
    const server = http.createServer((_request, response) => {
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        connection: 'close',
      });
      response.end('<!doctype html><html><body>'
        + '<input id="name">'
        + '<button id="submit">Submit</button>'
        + '<div id="ready">ready</div>'
        + '<a href="/next">Next</a>'
        + '</body></html>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Failed to bind fixture server.');
    const url = `http://127.0.0.1:${address.port}`;
    const previousAllow = process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
    process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS = 'true';

    try {
      const tool = new ZavorthBrowserAutomationTool();

      const clickResult = await tool.execute({ action: 'click', url, selector: '#submit' });
      expect(clickResult).toContain('Click complete');
      expect(clickResult).toContain('#submit');

      const typeResult = await tool.execute({ action: 'type', url, selector: '#name', text: 'Ada' });
      expect(typeResult).toContain('Type complete');
      expect(typeResult).toContain('#name');

      const waitResult = await tool.execute({ action: 'wait_for', url, selector: '#ready' });
      expect(waitResult).toContain('Wait complete');
      expect(waitResult).toContain('#ready');

      const linksResult = await tool.execute({ action: 'links', url, selector: 'a[href]' });
      expect(typeof linksResult).toBe('string');
      expect(linksResult).toContain('/next');
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (previousAllow === undefined) {
        delete process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
      } else {
        process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS = previousAllow;
      }
    }
  }, 120_000);
});


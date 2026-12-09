import { describe, expect, it } from '@jest/globals';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs';
import {
  CliTransportProbe,
  rankWindowsBinaryCandidates,
} from '../../../src/shared/infrastructure/external-agents/CliTransportProbe.js';
import { ExternalAgentConnectService } from '../../../src/application/external-agents/ExternalAgentConnectService.js';

describe('Universal CliTransportProbe & ExternalAgentConnectService', () => {
  it('ranks Windows native executables and batch wrappers ahead of extensionless POSIX shims', () => {
    const candidates = [
      'C:\\Users\\dev\\AppData\\Roaming\\npm\\any-agent',
      'C:\\Users\\dev\\AppData\\Roaming\\npm\\any-agent.ps1',
      'C:\\Users\\dev\\AppData\\Roaming\\npm\\any-agent.cmd',
      'C:\\Tools\\any-agent.exe',
    ];
    const ranked = rankWindowsBinaryCandidates(candidates);
    expect(ranked).toEqual([
      'C:\\Tools\\any-agent.exe',
      'C:\\Users\\dev\\AppData\\Roaming\\npm\\any-agent.cmd',
      'C:\\Users\\dev\\AppData\\Roaming\\npm\\any-agent.ps1',
    ]);
  });

  it('keeps an extensionless candidate when no Windows wrapper exists in the same directory', () => {
    const candidates = ['C:\\CustomBin\\standalone-tool'];
    expect(rankWindowsBinaryCandidates(candidates)).toEqual(['C:\\CustomBin\\standalone-tool']);
  });

  it('probes any real local CLI binary (node) non-interactively without hanging', async () => {
    const probe = new CliTransportProbe();
    const detail = await probe.probe({ command: 'node' }, 5000);
    expect(detail.kind).toBe('cli');
    expect(detail.status).toBe('ok');
    expect(detail.metadata.path).toBeTruthy();
    expect(detail.error).toBeNull();
  });

  it('negotiates preview and governed registration through ExternalAgentConnectService', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ext-agent-'));
    const registryFile = path.join(tmpDir, 'external-agents.json');
    try {
      const service = new ExternalAgentConnectService({
        projectRoot: tmpDir,
        registryFile,
      });

      const noConsent = await service.connect({
        id: 'generic-cli-agent',
        command: 'node',
        consent: false,
        approvalGranted: false,
        enableLive: false,
      });
      expect(noConsent.status).toBe('consent-required');

      const preview = await service.connect({
        id: 'generic-cli-agent',
        label: 'Generic CLI Agent',
        command: 'node',
        consent: true,
        approvalGranted: false,
        enableLive: false,
      });
      expect(preview.status).toBe('preview');
      expect(preview.chain?.transports[0]?.kind).toBe('cli');
      expect(preview.accepted.length).toBeGreaterThanOrEqual(1);

      const registered = await service.connect({
        id: 'generic-cli-agent',
        label: 'Generic CLI Agent',
        command: 'node',
        isolation: 'local-supervised',
        consent: true,
        approvalGranted: true,
        enableLive: true,
      });
      expect(registered.status).toBe('registered');
      expect(registered.receipt).not.toBeNull();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

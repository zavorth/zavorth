import { MnemosScopeConsentService } from '../../../../src/domain/memory/application/MnemosScopeConsentService.js';
import os from 'os';
import path from 'path';

describe('MnemosScopeConsentService', () => {
  const service = new MnemosScopeConsentService();
  // Scope inputs are host-local paths. Build them with the host path API so
  // the suite exercises the real behavior on every CI operating system.
  const cwd = path.join(os.tmpdir(), 'zavorth-core', 'Zavorth');
  const homeDir = path.join(os.tmpdir(), 'operator-home');

  it('turns a Documents request into an explicit confirmable scope', () => {
    const proposal = service.createProposal({
      userText: 'Pode procurar na minha pasta documentos',
      cwd,
      homeDir,
    });

    expect(proposal.ok).toBe(true);
    expect(proposal.scanDirs).toContain(path.join(homeDir, 'Documents'));
    expect(proposal.risk).toBe('low');
    expect(proposal.requiresConfirmation).toBe(true);
    expect(proposal.enableMnemosArgs.wide_scope_confirmed).toBe(false);
  });

  it('marks whole computer requests as critical and warns before confirmation', () => {
    const proposal = service.createProposal({
      userText: 'Pode procurar no meu PC inteiro',
      cwd,
      homeDir,
    });

    expect(proposal.ok).toBe(true);
    expect(proposal.wholeComputerRequested).toBe(true);
    expect(proposal.risk).toBe('critical');
    expect(proposal.scanDirs).toEqual([path.parse(homeDir).root]);
    expect(proposal.warnings.join('\n')).toContain('Whole-computer search');
  });

  it('asks for a folder when the text has no usable scope', () => {
    const proposal = service.createProposal({
      userText: 'configure o mnemos',
      cwd,
      homeDir,
    });

    expect(proposal.ok).toBe(false);
    expect(proposal.scanDirs).toEqual([]);
    expect(proposal.nextSafeAction).toContain('Ask the user');
  });

  it('recognizes natural approval text', () => {
    expect(service.isApprovalText('Aprovo, pode continuar')).toBe(true);
    expect(service.isApprovalText('nao ainda')).toBe(false);
  });
});

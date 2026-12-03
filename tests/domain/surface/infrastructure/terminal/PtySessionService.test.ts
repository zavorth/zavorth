import { PtySessionService } from '../../../../../src/domain/surface/infrastructure/terminal/PtySessionService';
import { HostPowerModeService } from '../../../../../src/application/services/HostPowerModeService.js';
import * as nodePty from 'node-pty';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


// Mock node-pty behavior
jest.mock('node-pty', () => {
  return {
    spawn: jest.fn().mockImplementation(() => ({
      onData: jest.fn(),
      onExit: jest.fn(),
      kill: jest.fn(),
      write: jest.fn()
    }))
  };
});

describe('PtySessionService', () => {
  let service: PtySessionService;

  beforeEach(() => {
    // Force a fresh instance if possible, or just use the singleton
    service = PtySessionService.getInstance();
  });

  afterEach(async () => {
    await service.terminateAllForWorkspace('ws-test');
  });

  it('fails closed when node-pty is unavailable', () => {
    // The singleton might already have loaded node-pty, let's mock the availability
    (asPartial(service)).isAvailable = false;
    expect(service.getIsAvailable()).toBe(false);
    expect(service.startSession('s1', 'ws1')).rejects.toThrow('PTY_UNAVAILABLE');
    (asPartial(service)).isAvailable = true; // restore
  });

  it('starts session calling node-pty spawn', async () => {
    const pty = nodePty;
    // The service allowlists a different shell set per host; using the host
    // shell keeps the test about spawning, not about the allowlist.
    const shell = process.platform === 'win32' ? 'powershell.exe' : 'bash';
    (asPartial(service)).pendingSessionData.set('s2', { cwd: '.', shell });
    
    // We mock HostPowerMode to true
    jest.spyOn(HostPowerModeService.getInstance(), 'isHostPowerModeEnabled').mockReturnValue(true);
    
    // We mock approval to return something
    jest.spyOn(service['approvalService'], 'getApprovedSession').mockResolvedValue(asPartial({}));

    await service.startSession('s2', 'ws-test');
    
    expect(pty.spawn).toHaveBeenCalled();
  });

  it('kills process on terminate', async () => {
    const ptyProcess = { kill: jest.fn(), onData: jest.fn(), onExit: jest.fn(), write: jest.fn() };
    (asPartial(service)).activeSessions.set('s3', ptyProcess);
    
    await service.terminateSession('s3', 'ws-test');
    expect(ptyProcess.kill).toHaveBeenCalled();
  });

  it('generates output chunks with monotonic seq', () => {
    (asPartial(service)).sessionOutputBuffers.set('s4', []);
    (asPartial(service)).sessionSequenceNumbers.set('s4', 0);
    
    (asPartial(service)).handlePtyOutput('s4', 'hello');
    (asPartial(service)).handlePtyOutput('s4', 'world');
    
    const output = service.getOutput('s4', 0);
    expect(output.length).toBe(2);
    expect(output[0].seq).toBe(1);
    expect(output[0].chunk).toBe('hello');
    expect(output[1].seq).toBe(2);
    expect(output[1].chunk).toBe('world');

    const outputAfter1 = service.getOutput('s4', 1);
    expect(outputAfter1.length).toBe(1);
    expect(outputAfter1[0].seq).toBe(2);
  });
});


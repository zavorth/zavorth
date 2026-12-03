import fs from 'fs';
import os from 'os';
import path from 'path';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { CliSynthesisAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/tts/transports/CliSynthesisAdapter.js';
import { parseTtsConfig } from '../SpeechProviderConfigTestUtils.js';

class FakeReadable extends EventEmitter {
  readonly setEncoding = jest.fn();
}

function fakeChildProcess(code = 0): ChildProcess & EventEmitter {
  const child = new EventEmitter() as ChildProcess & EventEmitter;
  const stderrEmitter = new FakeReadable();
  (child as unknown as { stderr?: EventEmitter }).stderr = stderrEmitter;
  child.kill = jest.fn() as unknown as ChildProcess['kill'];
  setTimeout(() => {
    child.emit('close', code);
  }, 5);
  return child;
}

const WAV_BYTES = Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);

describe('CliSynthesisAdapter', () => {
  it('runs the platform command and returns the produced audio file', async () => {
    const spawnImpl = jest.fn().mockImplementation((_cmd: string, args: string[]) => {
      const child = fakeChildProcess(0);
      const outputIndex = args.indexOf('-o');
      const outputPath = outputIndex >= 0 ? args[outputIndex + 1] : null;
      setTimeout(() => {
        if (outputPath) fs.writeFileSync(outputPath, WAV_BYTES);
      }, 2);
      return child;
    });
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-cli-test-'));
    const config = parseTtsConfig({
      providerId: 'local',
      transport: 'cli',
      command: 'say',
      args: ['--model', '{model}', '-o', '{output}', '{text}'],
      outputFormat: 'wav',
      responseContentType: 'audio/wav',
      modelId: 'default-model',
      rateMode: 'multiply',
      rateBase: 175,
    });
    const adapter = new CliSynthesisAdapter(config, { spawn: spawnImpl, tempDir });
    const output = await adapter.synthesize({ text: 'hello world', speed: 1.0, modelId: 'meeting-model' });
    expect(output.format).toBe('wav');
    expect(output.contentType).toBe('audio/wav');
    expect(output.audio.equals(WAV_BYTES)).toBe(true);
    expect(output.providerEvidence.modelId).toBe('meeting-model');
    const [, args] = spawnImpl.mock.calls[0] as [string, string[]];
    expect(args).toEqual(expect.arrayContaining(['--model', 'meeting-model']));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('writes a textFile placeholder and passes it to a script-style command', async () => {
    const spawnImpl = jest.fn().mockImplementation(() => fakeChildProcess(1));
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-cli-test-'));
    const config = parseTtsConfig({
      providerId: 'win',
      transport: 'cli',
      command: 'powershell',
      args: ['-Command', "Write-Host (Get-Content '{textFile}')"],
      outputFormat: 'wav',
      rateMode: 'delta',
      rateBase: 10,
    });
    const adapter = new CliSynthesisAdapter(config, { spawn: spawnImpl, tempDir });
    await expect(adapter.synthesize({ text: "it's a test", speed: 1.5 })).rejects.toThrow('exited');
    const [cmd, args] = spawnImpl.mock.calls[0] as [string, string[]];
    expect(cmd).toBe('powershell');
    const script = args.join(' ');
    expect(script).toContain('.txt');
    expect(script).not.toContain("it's a test");
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('injects voiceArgs before the text arg when a voice is requested', async () => {
    const spawnImpl = jest.fn().mockImplementation(() => fakeChildProcess(1));
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-cli-test-'));
    const config = parseTtsConfig({
      providerId: 'local',
      transport: 'cli',
      command: 'say',
      args: ['-o', '{output}', '{text}'],
      platformCommands: {
        // The assertion is platform-independent: every platform override must
        // carry its own voiceArgs, so define one for each supported platform.
        win32: { command: 'powershell', args: ['-o', '{output}', '{text}'], voiceArgs: ['-v', '{voice}'], rateMode: 'multiply', rateBase: 200 },
        darwin: { command: 'say', args: ['-o', '{output}', '{text}'], voiceArgs: ['-v', '{voice}'], rateMode: 'multiply', rateBase: 175 },
        linux: { command: 'say', args: ['-o', '{output}', '{text}'], voiceArgs: ['-v', '{voice}'], rateMode: 'multiply', rateBase: 175 },
      },
      outputFormat: 'wav',
      rateMode: 'multiply',
      rateBase: 175,
    });
    const adapter = new CliSynthesisAdapter(config, { spawn: spawnImpl, tempDir });
    await expect(adapter.synthesize({ text: 'hi', voiceId: 'Samantha' })).rejects.toThrow('exited');
    const [, args] = spawnImpl.mock.calls[0] as [string, string[]];
    expect(args).toContain('-v');
    expect(args).toContain('Samantha');
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('throws when the command exits non-zero with stderr context', async () => {
    const spawnImpl = jest.fn().mockImplementation(() => {
      const child = fakeChildProcess(1);
      setTimeout(() => {
        (child as unknown as { stderr?: EventEmitter }).stderr?.emit('data', 'boom');
      }, 1);
      return child;
    });
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-cli-test-'));
    const config = parseTtsConfig({
      providerId: 'local',
      transport: 'cli',
      command: 'say',
      args: ['{text}'],
    });
    const adapter = new CliSynthesisAdapter(config, { spawn: spawnImpl, tempDir });
    await expect(adapter.synthesize({ text: 'x' })).rejects.toThrow('exited with 1');
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('kills the child process on cancellation and removes temporary files', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-cli-abort-'));
    const child = new EventEmitter() as ChildProcess & EventEmitter;
    const stderrEmitter = new FakeReadable();
    (child as unknown as { stderr?: EventEmitter }).stderr = stderrEmitter;
    child.kill = jest.fn() as unknown as ChildProcess['kill'];
    let spawned!: () => void;
    const started = new Promise<void>((resolve) => {
      spawned = resolve;
    });
    const spawnImpl = jest.fn().mockImplementation(() => {
      spawned();
      return child;
    });
    const config = parseTtsConfig({
      providerId: 'local',
      transport: 'cli',
      command: 'say',
      args: ['-o', '{output}', '{text}'],
      outputFormat: 'wav',
      timeoutMs: 60_000,
    });
    const adapter = new CliSynthesisAdapter(config, { spawn: spawnImpl, tempDir });
    const controller = new AbortController();
    const pending = adapter.synthesize({ text: 'interrupt', signal: controller.signal });
    await started;

    controller.abort(new Error('Stop local TTS.'));
    await expect(pending).rejects.toThrow('Stop local TTS.');
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(tempDir)).toEqual([]);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
});

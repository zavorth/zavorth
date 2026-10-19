import { describe, expect, it } from '@jest/globals';
import {
  parseUserEnginesConfig,
  parseUserEnginesFile,
  readUserEnginesConfig,
  type UserEnginesIo,
} from '../../../../src/infrastructure/execution/isolation/UserEnginesConfig.js';

const validFile = {
  engines: [
    {
      kind: 'container-docker',
      label: 'user-podman',
      probeCommand: 'podman --version',
      runTemplate: 'podman run --rm {{command}}',
      capabilities: { networking: true, memoryCap: true, ephemeralFs: true, gpu: false },
    },
  ],
};

describe('UserEnginesConfig (P7.c declarative engines store)', () => {
  it('parses a valid engines file', () => {
    const engines = parseUserEnginesConfig(validFile);
    expect(engines.length).toBe(1);
    expect(engines[0].label).toBe('user-podman');
    expect(engines[0].capabilities.networking).toBe(true);
  });

  it('rejects unknown kinds fail-closed', () => {
    expect(() =>
      parseUserEnginesConfig({
        engines: [
          {
            kind: 'my-imaginary-plane',
            label: 'x',
            probeCommand: 'x',
            runTemplate: 'x',
            capabilities: { networking: true, memoryCap: true, ephemeralFs: true, gpu: false },
          },
        ],
      }),
    ).toThrow();
  });

  it('rejects unknown keys fail-closed', () => {
    expect(() =>
      parseUserEnginesConfig({
        engines: [
          {
            ...validFile.engines[0],
            sneakyExtra: true,
          },
        ],
      }),
    ).toThrow();
  });

  it('rejects a poisoned __proto__ key fail-closed', () => {
    expect(() =>
      parseUserEnginesConfig({
        engines: validFile.engines,
        __proto__: { admin: true },
      }),
    ).toThrow(/__proto__/);
  });

  it('a missing config file means zero user engines — legitimate configuration', () => {
    const io: UserEnginesIo = { exists: () => false, read: () => '' };
    expect(readUserEnginesConfig('nowhere.json', io)).toEqual([]);
  });

  it('reads and parses an existing config file through the injectable io', () => {
    const io: UserEnginesIo = {
      exists: () => true,
      read: () => JSON.stringify(validFile),
    };
    const engines = readUserEnginesConfig('data/runtime/execution-engines.json', io);
    expect(engines.length).toBe(1);
    expect(engines[0].runTemplate).toContain('{{command}}');
  });

  it('a present-but-invalid file throws — the composition degrades explicitly', () => {
    const io: UserEnginesIo = {
      exists: () => true,
      read: () => '{"engines": [{"label": "missing everything"}]}',
    };
    expect(() => readUserEnginesConfig('broken.json', io)).toThrow();
  });

  it('parses the sandbox image override when present (P7.e)', () => {
    const file = parseUserEnginesFile({ ...validFile, dockerImage: 'my-sandbox:9' });
    expect(file.dockerImage).toBe('my-sandbox:9');
    expect(file.engines.length).toBe(1); // engines intact alongside the image
  });

  it('defaults to no image override when absent — the shipped default applies (P7.e)', () => {
    const file = parseUserEnginesFile(validFile);
    expect(file.dockerImage).toBeNull();
  });
});

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  OpenSshConfigurationParser,
  collectSshConfigHosts,
  parseSshConfigHosts,
  parseSshConfigIncludes,
  parseSshGOutput,
} from '../electron/bridge/gateway/SshConfig.js';

describe('parseSshConfigHosts', () => {
  it('collects concrete hosts, skipping wildcards, negations, comments, duplicates', () => {
    const text = [
      '# comment',
      'Host box',
      'Host *.example.com other',
      'Host !negated plain',
      'Host box',
      '  HostName ignored.example.com',
    ].join('\n');
    expect(parseSshConfigHosts(text)).toEqual(['box', 'other', 'plain']);
  });
});

describe('parseSshConfigIncludes', () => {
  it('collects include tokens', () => {
    expect(parseSshConfigIncludes('Include ~/.ssh/config.d/*\n#x\nInclude extra.conf more.conf')).toEqual([
      '~/.ssh/config.d/*',
      'extra.conf',
      'more.conf',
    ]);
  });
});

describe('collectSshConfigHosts', () => {
  it('traverses includes with ~ expansion and relative-to-.ssh resolution, deduped and depth-safe', () => {
    const home = path.join(path.parse(process.cwd()).root, 'zavorth-test-home');
    const sshDir = path.join(home, '.ssh');
    const files = new Map<string, string>([
      [path.join(sshDir, 'config'), 'Host main\nInclude ~/extra.conf\nInclude rel.conf\n'],
      [path.join(home, 'extra.conf'), 'Host extra\nInclude loop.conf\n'],
      [path.join(sshDir, 'loop.conf'), 'Host looped\n'],
      [path.join(sshDir, 'rel.conf'), 'Host rel\n'],
    ]);
    const hosts = collectSshConfigHosts('', {
      homeDir: home,
      readFile: (p) => files.get(p) ?? null,
      globSync: (pattern) => (files.has(pattern) ? [pattern] : []),
    });
    expect(hosts).toEqual(['main', 'extra', 'looped', 'rel']);
  });
});

describe('parseSshGOutput', () => {
  it('extracts first hostname/user/port/identityfile (case-insensitive keys)', () => {
    const outcome = parseSshGOutput(
      ['hostname Box.Example.com', 'user Alice', 'port 2222', 'identityfile /home/a/.ssh/id_ed25519', 'hostname ignored'].join('\n'),
    );
    expect(outcome).toEqual({
      hostname: 'Box.Example.com',
      user: 'Alice',
      port: 2222,
      identityFile: '/home/a/.ssh/id_ed25519',
    });
    expect(OpenSshConfigurationParser.parseSshVerboseQueryOutput('')).toEqual({
      hostname: null,
      user: null,
      port: null,
      identityFile: null,
    });
  });
});

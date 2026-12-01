import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '../../../');
// A real Node require: the plugin hosts must load under plain Node, not only
// inside the Jest module registry.
const requireFromTest = createRequire(__filename);

describe('canonical Meeting plugin host loaders', () => {
  it('registers a provider through the adapter host without a compiled artifact', async () => {
    const workspacePath = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-meeting-host-'));
    const host = requireFromTest(path.join(PROJECT_ROOT, 'plugins/meeting-adapter-host.cjs'));
    const registered: Array<{ id: string; capabilityId: string }> = [];

    try {
      const runtime = host.registerMeetingPlugin(
        {
          getWorkspacePath: () => workspacePath,
          getConfig: () => ({}),
          registerMeetingAdapter: (adapter: { id: string; capabilityId: string }) =>
            registered.push(adapter),
          registerHook: () => {},
        },
        'google-meet',
      );

      expect(typeof runtime.join).toBe('function');
      expect(registered.map((adapter) => adapter.id)).toEqual(['google-meet']);
      expect(registered.map((adapter) => adapter.capabilityId)).toEqual([
        'meeting.google-meet.runtime',
      ]);
      await runtime.close();
    } finally {
      fs.rmSync(workspacePath, { recursive: true, force: true });
    }
  });

  it('creates the canonical realtime providers from the compiled artifact or source', () => {
    const host = requireFromTest(path.join(PROJECT_ROOT, 'plugins/meeting-realtime-host.cjs'));

    expect(host.createOpenAiVoiceProvider()).toBeDefined();
    expect(host.createOpenAiTranscriptionProvider()).toBeDefined();
  });
});

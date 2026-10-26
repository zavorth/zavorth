import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CONFIG_SETTINGS_REGISTRY,
  configSettingsSchemaForLlm,
  writeConfigSetting,
} from '../../src/shared/config/configSettings.js';
import { ConfigAuditLedger } from '../../src/shared/config/configAuditLedger.js';

function makeRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-config-cert-'));
}

describe('Config governance certification matrix', () => {
  it('every registered setting has a schema, description, sensitivity and read/write path', () => {
    expect(CONFIG_SETTINGS_REGISTRY.length).toBeGreaterThanOrEqual(4);
    for (const setting of CONFIG_SETTINGS_REGISTRY) {
      expect(setting.id).toMatch(/^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/u);
      expect(['normal', 'sensitive']).toContain(setting.sensitivity);
      expect(setting.description.length).toBeGreaterThan(20);
      expect(typeof setting.read).toBe('function');
      expect(typeof setting.write).toBe('function');
      expect(setting.schema).toBeDefined();
    }
  });

  it('exposes a complete model-facing contract without language-specific aliases', () => {
    const contract = configSettingsSchemaForLlm();
    expect(contract).toHaveLength(CONFIG_SETTINGS_REGISTRY.length);
    for (const setting of contract) {
      expect(setting.acceptedValues.length).toBeGreaterThan(0);
      expect(setting.description).not.toMatch(/usar|rodar|utiliser|contenedor|conteneur|comando/iu);
    }
  });

  it.each(['conversation', 'cli', 'dashboard', 'api'] as const)(
    'normal settings apply on the %s surface and leave an auditable entry',
    (channel) => {
      const root = makeRoot();
      try {
        const setting = CONFIG_SETTINGS_REGISTRY.find((entry) => entry.sensitivity === 'normal');
        expect(setting).toBeDefined();
        const value = setting?.id === 'trust.sandboxDefault' ? 'worktree' : 'container';
        const outcome = writeConfigSetting({
          root,
          settingId: setting!.id,
          value,
          channel,
          origin: channel === 'conversation' ? 'agent' : 'operator',
          actorId: `cert:${channel}`,
          sourceSurface: `certification:${channel}`,
        });
        expect(outcome.ok).toBe(true);
        expect(new ConfigAuditLedger({ projectRoot: root }).verify().valid).toBe(true);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    },
  );

  it.each(['conversation', 'cli', 'dashboard', 'api'] as const)(
    'sensitive settings follow the explicit %s channel rule',
    (channel) => {
      const root = makeRoot();
      try {
        const setting = CONFIG_SETTINGS_REGISTRY.find((entry) => entry.sensitivity === 'sensitive');
        expect(setting).toBeDefined();
        const outcome = writeConfigSetting({
          root,
          settingId: setting!.id,
          value: setting!.id === 'trust.approvalMode' ? 'smart' : true,
          channel,
          origin: channel === 'conversation' ? 'agent' : 'operator',
          actorId: `cert:${channel}`,
          sourceSurface: `certification:${channel}`,
          approvalTicketId: channel === 'conversation' ? null : undefined,
        });
        if (channel === 'conversation') {
          expect(outcome.status).toBe('blocked');
          expect(outcome.rule).toBe('config-setting/sensitive-requires-out-of-band');
        } else {
          expect(outcome.ok).toBe(true);
        }
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    },
  );

  it('unknown and invalid values fail closed without touching disk', () => {
    const root = makeRoot();
    try {
      const unknown = writeConfigSetting({ root, settingId: 'unknown.setting', value: 'x', channel: 'cli', origin: 'operator' });
      expect(unknown.status).toBe('invalid');
      const invalid = writeConfigSetting({ root, settingId: 'trust.sandboxDefault', value: 'not-a-mode', channel: 'cli', origin: 'operator' });
      expect(invalid.status).toBe('invalid');
      expect(fs.existsSync(path.join(root, '.zavorth', 'cli-config.json'))).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

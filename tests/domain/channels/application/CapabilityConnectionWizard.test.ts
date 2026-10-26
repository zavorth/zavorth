import { CapabilityConnectionWizardService } from '../../../../src/domain/channels/application/CapabilityConnectionWizardService.js';
describe('CapabilityConnectionWizardService (F26.2)', () => {
  it('drives a schema-first config wizard with secrets stored as vault refs', () => {
    const secrets = new Map<string, string>();
    const wizard = new CapabilityConnectionWizardService({
      secureStorage: {
        readSecret: (name: string) => secrets.get(name) || null,
        writeSecret: (name: string, value: string | null | undefined) => {
          if (value) secrets.set(name, value);
          return true;
        },
      },
    });

    wizard.start({
      serverId: 'my-mcp',
      label: 'My MCP',
      schema: {
        type: 'object',
        required: ['api_token'],
        properties: {
          host: { type: 'string', title: 'Host', description: 'server URL' },
          api_token: { type: 'string', title: 'API Token', description: 'token goes to vault' },
        },
      },
    });

    const before = wizard.snapshot('my-mcp');
    expect(before?.steps.map((step) => step.field.name)).toEqual(['host', 'api_token']);
    expect(before?.steps.find((step) => step.field.name === 'api_token')?.field.type).toBe('secret');

    wizard.answer('my-mcp', 'host', 'https://api.example.com');
    wizard.answer('my-mcp', 'api_token', 'super-secret');

    const plan = wizard.finish('my-mcp');
    expect(plan.secrets).toHaveLength(1);
    expect(plan.secrets[0].ref).toMatch(/^vault:\/\/capability\/my-mcp\//);
    expect(plan.save.config).toEqual({
      host: 'https://api.example.com',
      api_token: plan.secrets[0].ref,
    });
  });

  it('blocks finish when required steps are missing and dry-run reports pretty', () => {
    const wizard = new CapabilityConnectionWizardService();
    wizard.start({
      serverId: 'x',
      schema: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', title: 'Name' },
        },
      },
    });

    const dryRun = wizard.dryRun('x', {});
    expect(dryRun.ok).toBe(false);
    expect(dryRun.missing).toEqual(['name']);

    expect(() => wizard.finish('x')).toThrow(/wizard not finished/);
  });

  it('reveals no plain secret in the saved config', () => {
    const wizard = new CapabilityConnectionWizardService();
    wizard.start({
      serverId: 'secure',
      schema: {
        type: 'object',
        required: ['token'],
        properties: {
          token: { type: 'string', title: 'Token', description: 'it is a secret' },
        },
      },
    });
    wizard.answer('secure', 'token', 'SEC');
    const plan = wizard.finish('secure');
    expect(JSON.stringify(plan.save.config)).not.toContain('SEC');
    expect(JSON.stringify(plan.save.config)).toContain('vault://');
  });
});

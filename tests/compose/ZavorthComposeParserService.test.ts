import * as path from 'node:path';
import { ZavorthComposeParserService } from '../../src/domain/surface/application/services/compose/ZavorthComposeParserService.js';

describe('ZavorthComposeParserService', () => {
  it('parses a valid YAML compose configuration string', () => {
    const yamlContent = `
version: '2.0'
name: test-stack
services:
  agentRuntime:
    model: claude-fable-5
    provider: anthropic
    temperature: 0.3
  swarm:
    isolation: worktree
    maxConcurrency: 3
  tools:
    builtin:
      - filesystem
      - shell
`;
    const result = ZavorthComposeParserService.parse(yamlContent);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.config?.name).toBe('test-stack');
    expect(result.config?.services.agentRuntime?.model).toBe('claude-fable-5');
    expect(result.config?.services.swarm?.isolation).toBe('worktree');
  });

  it('rejects configuration missing required fields', () => {
    const invalidYaml = `
version: '2.0'
# missing name and services
`;
    const result = ZavorthComposeParserService.parse(invalidYaml);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('loads and validates the root zavorth.compose.yml file', () => {
    const rootComposePath = path.join(process.cwd(), 'zavorth.compose.yml');
    const result = ZavorthComposeParserService.loadFromFile(rootComposePath);
    expect(result.valid).toBe(true);
    expect(result.config?.name).toBe('zavorth-production-stack');
    expect(result.config?.services.agentRuntime?.model).toBe('claude-fable-5');
    expect(result.config?.services.swarm?.isolation).toBe('worktree');
  });
});

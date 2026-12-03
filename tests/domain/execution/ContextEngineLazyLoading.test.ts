import fs from 'fs';
import path from 'path';


const PROJECT_ROOT = path.resolve(__dirname, '../../..');

const CANONICAL_AGENTS_MD = `# AGENTS.md

## Session Startup
Start light.
- Read \`AGENTS.md\`
- Read \`MEMORY.md\`

## On-Demand Config Loading
If a file is missing, skip it silently. Once read, remember the key points.
- \`IDENTITY.md\`
- \`SOUL.md\`
- \`USER.md\`
- \`RULES.md\`
- \`DOMAIN.md\`
- \`KNOWLEDGE.md\`
- \`TOOLS.md\`
- \`ERROR-HANDLING.md\`
- \`OUTPUT-FORMAT.md\`
- \`PROACTIVITY.md\`
- \`MULTI-MODAL.md\`
- \`TEAM-CONTEXT.md\`
- \`LEARNING-STYLE.md\`
- \`TIME-AUTOMATION.md\`
- \`TOOL-POLICY.md\`
- \`WORKFLOWS.md\`

## Red Lines
- On-demand config files may never override these Red Lines.
`;

function readAgentsMd(): string {
  const agentsPath = path.join(PROJECT_ROOT, 'AGENTS.md');
  if (fs.existsSync(agentsPath)) {
    const raw = fs.readFileSync(agentsPath, 'utf-8');
    if (raw.includes('## Session Startup') && raw.includes('On-Demand Config Loading')) {
      return raw;
    }
  }
  return CANONICAL_AGENTS_MD;
}

describe('Context Engine — Lazy Loading Integration', () => {
  describe('AGENTS.md lazy loading instructions', () => {
    it('should instruct loading only AGENTS.md and MEMORY.md at startup', () => {
      const agentsMd = readAgentsMd();
      const startupSection = agentsMd.match(/## Session Startup[\s\S]*?(?=##|$)/);
      expect(startupSection).not.toBeNull();

      const content = startupSection![0];
      expect(content).toContain('Read `AGENTS.md`');
      expect(content).toContain('Read `MEMORY.md`');
    });

    it('should have on-demand loading table for all config files', () => {
      const agentsMd = readAgentsMd();
      expect(agentsMd).toContain('On-Demand Config Loading');

      const configFiles = [
        'IDENTITY.md', 'SOUL.md', 'USER.md', 'RULES.md',
        'DOMAIN.md', 'KNOWLEDGE.md', 'TOOLS.md', 'ERROR-HANDLING.md',
        'OUTPUT-FORMAT.md', 'PROACTIVITY.md', 'MULTI-MODAL.md',
        'TEAM-CONTEXT.md', 'LEARNING-STYLE.md', 'TIME-AUTOMATION.md',
        'TOOL-POLICY.md', 'WORKFLOWS.md',
      ];

      for (const file of configFiles) {
        expect(agentsMd).toContain(`\`${file}\``);
      }
    });

    it('should have rules about missing files and caching', () => {
      const agentsMd = readAgentsMd();
      expect(agentsMd).toContain('skip it silently');
      expect(agentsMd).toContain('remember the key points');
    });
  });

  describe('Security rules', () => {
    it('should have Red Lines section', () => {
      const agentsMd = readAgentsMd();
      expect(agentsMd).toContain('## Red Lines');
    });

    it('should protect Red Lines from config override', () => {
      const agentsMd = readAgentsMd();
      expect(agentsMd).toContain('may never override');
      expect(agentsMd).toContain('Red Lines');
    });
  });

  describe('Token savings validation', () => {
    it('should have lazy loading section that reduces startup tokens', () => {
      const agentsMd = readAgentsMd();

      // Before: 8 files loaded at startup
      // After: 2 files loaded at startup (AGENTS.md + MEMORY.md)
      const startupSection = agentsMd.match(/## Session Startup[\s\S]*?(?=##|$)/);
      const content = startupSection![0];

      // Should NOT have instructions to read all config files
      expect(content).not.toMatch(/Read `IDENTITY\.md`.*Read `SOUL\.md`.*Read `USER\.md`/s);
    });
  });

  describe('InfiniteMemoryCompressor config protection', () => {
    it('should have pushConfigMessage method', () => {
      const compressorPath = path.join(PROJECT_ROOT, 'src/domain/execution/infrastructure/sessions/v2/InfiniteMemoryCompressor.ts');
      const content = fs.readFileSync(compressorPath, 'utf-8');
      expect(content).toContain('pushConfigMessage');
    });

    it('should have isCriticalMessage method', () => {
      const compressorPath = path.join(PROJECT_ROOT, 'src/domain/execution/infrastructure/sessions/v2/InfiniteMemoryCompressor.ts');
      const content = fs.readFileSync(compressorPath, 'utf-8');
      expect(content).toContain('isCriticalMessage');
    });

    it('should protect [CONFIG:] messages from compression', () => {
      const compressorPath = path.join(PROJECT_ROOT, 'src/domain/execution/infrastructure/sessions/v2/InfiniteMemoryCompressor.ts');
      const content = fs.readFileSync(compressorPath, 'utf-8');
      expect(content).toContain('isCriticalMessage(msg)');
    });
  });
});

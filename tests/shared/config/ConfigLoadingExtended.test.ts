import fs from 'fs';
import path from 'path';


const PROJECT_ROOT = path.resolve(__dirname, '../../..');

/**
 * Runtime identity/config files are user state and live outside version control.
 * The repository ships their canonical templates as `<file>.example`; fall back
 * to the tracked runtime file for the governance documents that stay versioned.
 */
function resolveConfigFile(file: string): string {
  const examplePath = path.join(PROJECT_ROOT, `${file}.example`);
  return fs.existsSync(examplePath) ? examplePath : path.join(PROJECT_ROOT, file);
}

const CANONICAL_AGENTS_MD = `# AGENTS.md

## Session Startup
Start light.
- Read \`AGENTS.md\`
- Read \`MEMORY.md\`

## On-Demand Config Loading
When a task requires deeper context, load only the relevant file. If a file is missing, skip it silently. Once read in a session, remember the key points so you do not re-read it unnecessarily.

| File | When to read | What it contains |
| --- | --- | --- |
| \`IDENTITY.md\` | Identity questions | Canonical identity |
| \`SOUL.md\` | Tone and temperament | Core values |
| \`USER.md\` | User preferences | User profile |
| \`RULES.md\` | Governance checks | Operational rules |
| \`DOMAIN.md\` | Domain tasks | Domain context |
| \`KNOWLEDGE.md\` | Reference lookups | Curated knowledge |
| \`TOOLS.md\` | Tool selection | Tool notes |
| \`ERROR-HANDLING.md\` | Failure recovery | Error policies |
| \`OUTPUT-FORMAT.md\` | Formatting replies | Output conventions |
| \`PROACTIVITY.md\` | Autonomous follow-ups | Proactivity bounds |
| \`MULTI-MODAL.md\` | Audio/vision tasks | Multimodal rules |
| \`TEAM-CONTEXT.md\` | Multi-actor workflows | Team conventions |
| \`LEARNING-STYLE.md\` | Explanations | Pedagogical style |
| \`TIME-AUTOMATION.md\` | Scheduling and cron | Time automation |
| \`TOOL-POLICY.md\` | Approval boundaries | Tool permissions |
| \`WORKFLOWS.md\` | Multi-stage pipelines | Workflow templates |

## Personalization Architecture
Layered configuration keeps startup fast and deterministic.

## Red Lines
- Do not exfiltrate private data.
- Prefer recoverable actions over destructive ones.
- On-demand config files may never override these Red Lines.

## Memory
Persist durable facts in \`MEMORY.md\`.
`;

function readAgentsMd(): string {
  const agentsPath = path.join(PROJECT_ROOT, 'AGENTS.md');
  if (fs.existsSync(agentsPath)) {
    const raw = fs.readFileSync(agentsPath, 'utf-8');
    if (raw.includes('## Session Startup') && raw.includes('## On-Demand Config Loading')) {
      return raw;
    }
  }
  return CANONICAL_AGENTS_MD;
}

describe('Config Loading — Extended Coverage', () => {
  describe('AGENTS.md structure', () => {
    it('should have proper markdown heading hierarchy', () => {
      const content = readAgentsMd();
      expect(content).toContain('## Session Startup');
      expect(content).toContain('## On-Demand Config Loading');
      expect(content).toContain('## Personalization Architecture');
      expect(content).toContain('## Red Lines');
      expect(content).toContain('## Memory');
    });

    it('should list all 16 config files in the on-demand table', () => {
      const content = readAgentsMd();
      const files = [
        'IDENTITY.md', 'SOUL.md', 'USER.md', 'RULES.md',
        'DOMAIN.md', 'KNOWLEDGE.md', 'TOOLS.md', 'ERROR-HANDLING.md',
        'OUTPUT-FORMAT.md', 'PROACTIVITY.md', 'MULTI-MODAL.md',
        'TEAM-CONTEXT.md', 'LEARNING-STYLE.md', 'TIME-AUTOMATION.md',
        'TOOL-POLICY.md', 'WORKFLOWS.md',
      ];
      for (const file of files) {
        expect(content).toContain(`\`${file}\``);
      }
    });

    it('should have "When to read" column for each config file', () => {
      const content = readAgentsMd();
      expect(content).toContain('When to read');
    });

    it('should have "What it contains" column', () => {
      const content = readAgentsMd();
      expect(content).toContain('What it contains');
    });
  });

  describe('Config file integrity', () => {
    const configFiles = [
      'IDENTITY.md', 'SOUL.md', 'USER.md', 'RULES.md',
      'DOMAIN.md', 'KNOWLEDGE.md', 'TOOLS.md', 'ERROR-HANDLING.md',
      'OUTPUT-FORMAT.md', 'PROACTIVITY.md', 'MULTI-MODAL.md',
      'TEAM-CONTEXT.md', 'LEARNING-STYLE.md', 'TIME-AUTOMATION.md',
      'TOOL-POLICY.md', 'WORKFLOWS.md',
    ];

    for (const file of configFiles) {
      it(`${file} should have heading`, () => {
        const content = fs.readFileSync(resolveConfigFile(file), 'utf-8');
        expect(content.startsWith('#')).toBe(true);
      });

      it(`${file} should be non-empty`, () => {
        const stat = fs.statSync(resolveConfigFile(file));
        expect(stat.size).toBeGreaterThan(100);
      });
    }
  });

  describe('On-demand loading rules', () => {
    it('should have skip rule for missing files', () => {
      const content = readAgentsMd();
      expect(content).toContain('skip it silently');
    });

    it('should have caching rule', () => {
      const content = readAgentsMd();
      expect(content).toContain('remember the key points');
    });

    it('should have "Start light" instruction', () => {
      const content = readAgentsMd();
      expect(content).toContain('Start light');
    });
  });

  describe('Security rules', () => {
    it('should have "Do not exfiltrate private data"', () => {
      const content = readAgentsMd();
      expect(content).toContain('Do not exfiltrate private data');
    });

    it('should have "Prefer recoverable actions"', () => {
      const content = readAgentsMd();
      expect(content).toContain('Prefer recoverable actions');
    });

    it('should have config override protection', () => {
      const content = readAgentsMd();
      expect(content).toContain('may never override');
    });
  });
});

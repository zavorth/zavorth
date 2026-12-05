import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebAppRuntimeLearningGraphService } from '../../../../src/domain/surface/presentation/web-app/WebAppRuntimeLearningGraphService.js';

describe('WebAppRuntimeLearningGraphService', () => {
  const createdDirs: string[] = [];

  afterEach(() => {
    for (const dir of createdDirs) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    createdDirs.length = 0;
  });

  it('builds graph nodes and edges from skills and memory sources', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-graph-test-'));
    createdDirs.push(tmpRoot);
    const prevCwd = process.cwd();
    try {
      const skillDir = path.join(tmpRoot, 'skills', 'clean-code-rule');
      fs.mkdirSync(skillDir, { recursive: true });
      fs.writeFileSync(
        path.join(skillDir, 'SKILL.md'),
        [
          '---',
          'name: Clean Code Architecture',
          'category: architecture',
          'related_skills: [strict-typing-rule]',
          '---',
          'Modular decoupled adapters and clean code.',
        ].join('\n'),
        'utf8',
      );

      const skillDir2 = path.join(tmpRoot, 'skills', 'strict-typing-rule');
      fs.mkdirSync(skillDir2, { recursive: true });
      fs.writeFileSync(
        path.join(skillDir2, 'SKILL.md'),
        [
          '---',
          'name: Strict Typing Boundary',
          'category: architecture',
          '---',
          'Boundary validation with strict schemas.',
        ].join('\n'),
        'utf8',
      );

      process.chdir(tmpRoot);
      const service = new WebAppRuntimeLearningGraphService();
      const graph = service.buildGraph([
        {
          title: 'Clean Code Preference',
          source: 'memory',
          content: 'Modular decoupled adapters and clean code architecture.',
        },
      ]);

      expect(graph.nodes.some((n) => n.id === 'clean-code-rule')).toBe(true);
      expect(graph.nodes.some((n) => n.id === 'strict-typing-rule')).toBe(true);
      expect(graph.nodes.some((n) => n.kind === 'memory')).toBe(true);
      expect(
        graph.edges.some(
          (e) =>
            (e.source === 'clean-code-rule' && e.target === 'strict-typing-rule') ||
            (e.target === 'clean-code-rule' && e.source === 'strict-typing-rule'),
        ),
      ).toBe(true);

      const detail = service.getNodeDetail('clean-code-rule');
      expect(detail?.ok).toBe(true);
      expect(detail?.content).toContain('Clean Code Architecture');

      const edited = service.editNode('clean-code-rule', '# Updated Skill Content');
      expect(edited.ok).toBe(true);
      expect(service.getNodeDetail('clean-code-rule')?.content).toBe('# Updated Skill Content');

      const archived = service.archiveSkillNode('strict-typing-rule');
      expect(archived.ok).toBe(true);
      expect(service.getNodeDetail('strict-typing-rule')).toBeNull();
    } finally {
      process.chdir(prevCwd);
    }
  });
});

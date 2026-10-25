import { BaseTool } from './BaseTool.js';
import {
  SkillPackageService,
  SKILL_PACKAGE_MUTATION_ACTIONS,
  type SkillMutationReview,
} from '../../../domain/ecosystem/skills/skills/SkillPackageService.js';

export interface SkillsToolsetDeps {
  service?: SkillPackageService;
}

function resolveService(deps?: SkillsToolsetDeps): SkillPackageService {
  return deps?.service ?? SkillPackageService.getDefault();
}

export class SkillsListTool extends BaseTool {
  public readonly name = 'skills_list';
  public readonly description =
    'List every skill in the unified registry across all roots, with name, description, version, root, enabled state, and duplicate flags. Optional query filters by name or description.';
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      query: { type: 'string', description: 'Optional filter by name or description' },
    },
  };

  private readonly service: SkillPackageService;

  constructor(deps: SkillsToolsetDeps = {}) {
    super();
    this.service = resolveService(deps);
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const query = typeof args.query === 'string' ? args.query : undefined;
    const skills = this.service.listSkills(query);
    return JSON.stringify({ count: skills.length, skills });
  }
}

export class SkillsViewTool extends BaseTool {
  public readonly name = 'skills_view';
  public readonly description =
    'Read one skill in full: frontmatter metadata, SKILL.md content, revision history, and its declarative UPC package view.';
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      id: { type: 'string', description: 'Skill id (directory name)' },
    },
    required: ['id'],
  };

  private readonly service: SkillPackageService;

  constructor(deps: SkillsToolsetDeps = {}) {
    super();
    this.service = resolveService(deps);
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const id = String(args.id ?? '').trim();
    if (!id) {
      return JSON.stringify({ error: 'The id field is required.' });
    }
    const skill = this.service.readSkill(id);
    if (!skill) {
      return JSON.stringify({ error: `Skill "${id}" was not found.` });
    }
    const packageView = this.service.buildUpcSkillPackage(id);
    return JSON.stringify({
      id: skill.id,
      metadata: skill.metadata,
      content: skill.content,
      revisions: this.service.listRevisions(id).length,
      package: packageView,
    });
  }
}

export class SkillsManageTool extends BaseTool {
  public readonly name = 'skills_manage';
  public readonly description =
    'Mutate one skill: edit its SKILL.md, enable or disable it, promote it from the library to the curated root, or roll back the last revision. Every mutation requires a review (author and reviewNote) and is recorded with hashes and a restorable snapshot.';
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: { type: 'string', description: 'One of: edit, enable, disable, promote, rollback, revisions' },
      id: { type: 'string', description: 'Skill id' },
      content: { type: 'string', description: 'New SKILL.md content for the edit action' },
      author: { type: 'string', description: 'Review author' },
      reviewNote: { type: 'string', description: 'Review note explaining the mutation' },
    },
    required: ['action', 'id'],
  };

  private readonly service: SkillPackageService;

  constructor(deps: SkillsToolsetDeps = {}) {
    super();
    this.service = resolveService(deps);
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? '').trim();
    const id = String(args.id ?? '').trim();
    if (!id) {
      return JSON.stringify({ error: 'The id field is required.' });
    }

    if (action === 'revisions') {
      const revisions = this.service.listRevisions(id);
      return JSON.stringify({ id, count: revisions.length, revisions });
    }
    if (!(SKILL_PACKAGE_MUTATION_ACTIONS as readonly string[]).includes(action)) {
      return JSON.stringify({ error: `Unknown action "${action}". Use one of: ${SKILL_PACKAGE_MUTATION_ACTIONS.join(', ')}, revisions.` });
    }

    const review: SkillMutationReview = {
      author: typeof args.author === 'string' ? args.author : '',
      reviewNote: typeof args.reviewNote === 'string' ? args.reviewNote : '',
    };
    try {
      if (action === 'edit') {
        const content = typeof args.content === 'string' ? args.content : '';
        if (!content.trim()) {
          return JSON.stringify({ error: 'The edit action requires content.' });
        }
        const revision = await this.service.editSkill(id, content, review);
        return JSON.stringify({ mutated: id, action, revision: { ...revision, snapshot: undefined } });
      }
      if (action === 'enable') {
        const revision = await this.service.enableSkill(id, review);
        return JSON.stringify({ mutated: id, action, revision: { ...revision, snapshot: undefined } });
      }
      if (action === 'disable') {
        const revision = await this.service.disableSkill(id, review);
        return JSON.stringify({ mutated: id, action, revision: { ...revision, snapshot: undefined } });
      }
      if (action === 'promote') {
        const revision = await this.service.promoteSkill(id, review);
        return JSON.stringify({ mutated: id, action, revision: { ...revision, snapshot: undefined } });
      }
      const revision = await this.service.rollbackSkill(id, review);
      return JSON.stringify({ mutated: id, action, revision: { ...revision, snapshot: undefined } });
    } catch (err: unknown) {
      return JSON.stringify({ error: err instanceof Error ? err.message : String(err) });
    }
  }
}

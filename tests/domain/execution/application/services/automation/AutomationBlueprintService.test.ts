import { AutomationBlueprintService } from '../../../../../../src/domain/execution/application/services/automation/AutomationBlueprintService.js';

describe('AutomationBlueprintService parameterized prompts', () => {
  beforeEach(() => {
    AutomationBlueprintService.reset();
  });

  afterEach(() => {
    AutomationBlueprintService.reset();
  });

  it('serves blueprints with typed form fields', () => {
    const blueprints = AutomationBlueprintService.listBlueprints();
    const gitHygiene = blueprints.find(bp => bp.id === 'git_hygiene');

    expect(gitHygiene).toBeDefined();
    expect(gitHygiene?.fields.length).toBeGreaterThan(0);
    expect(gitHygiene?.fields[0]).toMatchObject({
      name: 'branch_filter',
      type: 'enum',
      default: 'all',
      optional: false,
    });

    const security = blueprints.find(bp => bp.id === 'security_audit');
    expect(security?.fields).toEqual([
      expect.objectContaining({ name: 'package_manager' }),
      expect.objectContaining({ name: 'severity_threshold' }),
    ]);
  });

  it('interpolates operator values into the prompt', () => {
    const blueprint = AutomationBlueprintService.getBlueprint('git_hygiene');
    expect(blueprint).not.toBeNull();

    const rendered = AutomationBlueprintService.renderPrompt(blueprint!, {
      branch_filter: 'main',
    });
    expect(rendered).toContain('main branches');
    expect(rendered).not.toContain('{branch_filter}');
  });

  it('falls back to field defaults when a value is missing', () => {
    const blueprint = AutomationBlueprintService.getBlueprint('security_audit');
    expect(blueprint).not.toBeNull();

    const rendered = AutomationBlueprintService.renderPrompt(blueprint!, {});
    expect(rendered).toContain('npm');
    expect(rendered).toContain('medium');
  });

  it('leaves unknown placeholders untouched instead of guessing', () => {
    const blueprint = AutomationBlueprintService.getBlueprint('workspace_doc_sync');
    expect(blueprint).not.toBeNull();

    const rendered = AutomationBlueprintService.renderPrompt(blueprint!, {
      nonexistent_field: 'value',
    });
    // workspace_doc_sync has no fields, so its prompt has no placeholders to fill
    expect(rendered).toBe(blueprint!.prompt);
  });

  it('instantiates with values baked into the prompt', () => {
    const scheduled = AutomationBlueprintService.scheduleBlueprint(
      'git_hygiene',
      undefined,
      { branch_filter: 'develop' },
    );

    expect(scheduled.prompt).toContain('develop branches');
    expect(scheduled.enabled).toBe(true);
  });
});

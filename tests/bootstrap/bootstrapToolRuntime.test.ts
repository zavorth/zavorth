import { createBootstrapToolRuntime } from '../../src/bootstrap/bootstrapToolRuntime.js';
import { DynamicModelCatalogService } from '../../src/domain/providers/catalog/DynamicModelCatalogService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('bootstrapToolRuntime & ToolRegistry integration', () => {
  beforeAll(() => {
    // The bootstrap verifies tool registration, not catalog contents. Keep it
    // independent from the host's ~/.cache/zavorth/models.json.
    jest.spyOn(DynamicModelCatalogService, 'loadCatalog').mockReturnValue(new Map());
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  it('should register all new dynamic tools into ToolRegistry during runtime bootstrap', () => {
    const mockLogRepo = {
      save: jest.fn(),
      getLogs: jest.fn(),
    };

    const runtime = createBootstrapToolRuntime(asPartial(mockLogRepo));
    expect(runtime.toolRegistry).toBeDefined();

    const registeredToolNames = runtime.toolRegistry.getAllTools().map((t: unknown) => t.name);

    // Verify all 9 tools from recent packages are physically registered in the active registry
    expect(registeredToolNames).toContain('zavorth_macro');
    expect(registeredToolNames).toContain('zavorth_checkpoint');
    expect(registeredToolNames).toContain('zavorth_bm25_search');
    expect(registeredToolNames).toContain('zavorth_lsp_diagnostics');
    expect(registeredToolNames).toContain('zavorth_power_lock');
    expect(registeredToolNames).toContain('zavorth_blueprint');
    expect(registeredToolNames).toContain('zavorth_context_meter');
    expect(registeredToolNames).toContain('zavorth_mcp_doctor');
    expect(registeredToolNames).toContain('zavorth_stealth_browse');
    expect(registeredToolNames).toContain('zavorth_scheduler');
    expect(registeredToolNames).toContain('zavorth_plugin_sdk');
    expect(registeredToolNames).toContain('zavorth_worktree');
    expect(registeredToolNames).toContain('zavorth_memory_graph');
    expect(registeredToolNames).toContain('zavorth_self_repair');
    expect(registeredToolNames).toContain('avatar_set');

    const commandToolNames = [
      'checkpoint_manage',
      'patch_apply_anchored',
      'stagnation_diagnose',
      'diagram_render_mermaid',
      'session_timeline_navigate',
      'terminal_diff_view',
      'memory_consolidate',
      'skill_lifecycle_curate',
      'tool_batch_codemode',
      'command_security_scan',
      'prompt_cache_optimize',
      'satellite_device_pair',
    ];
    for (const commandToolName of commandToolNames) {
      expect(registeredToolNames).toContain(commandToolName);
      expect(runtime.toolRegistry.getToolSecurityDefinition(commandToolName)?.source).toBe('explicit');
    }

    const studioToolNames = [
      'zavorth_design_generate',
      'zavorth_design_comment',
      'zavorth_design_tweak',
      'zavorth_design_direct_edit',
      'zavorth_design_critique',
      'zavorth_design_share',
      'zavorth_design_tokens',
      'zavorth_sandbox_serve',
    ];
    for (const studioToolName of studioToolNames) {
      expect(registeredToolNames).toContain(studioToolName);
      expect(runtime.toolRegistry.getToolSecurityDefinition(studioToolName)?.source).toBe('explicit');
    }

    // Mid-turn semantic capability activation meta-tool is a real runtime
    // registration (bootstrap completed -> registry contains it, with an
    // explicit security catalog definition).
    expect(registeredToolNames).toContain('activate_capabilities');
    expect(runtime.toolRegistry.getToolSecurityDefinition('activate_capabilities')?.source).toBe('explicit');
    expect(runtime.toolRegistry.getToolSecurityDefinition('activate_capabilities')).toEqual(
      expect.objectContaining({
        defaultRisk: 'safe',
        requiresConfirmation: false,
      }),
    );

    if (typeof runtime.dispose === 'function') {
      runtime.dispose();
    }
  });
});

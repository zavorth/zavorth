import { ZavorthUniversalToolCallingAdapterService } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService';

describe('ZavorthUniversalToolCallingAdapterService', () => {
  let service: ZavorthUniversalToolCallingAdapterService;

  beforeEach(() => {
    service = new ZavorthUniversalToolCallingAdapterService();
  });

  it('should build prompt tool specifications in XML and JSON formats', () => {
    const tools = [
      {
        name: 'kanban_board',
        description: 'Swarm Kanban task management',
        parameters: { type: 'object', properties: { action: { type: 'string' } } },
      },
    ];

    const xmlSpec = service.buildPromptToolSpecifications(tools, 'XML_TAGS');
    expect(xmlSpec).toContain('<tool name="kanban_board">');
    expect(xmlSpec).toContain('<tool_call>');

    const jsonSpec = service.buildPromptToolSpecifications(tools, 'JSON_BLOCKS');
    expect(jsonSpec).toContain('# AVAILABLE TOOLS');
    expect(jsonSpec).toContain('kanban_board');
  });

  it('should extract XML tool calls deterministically without regex', () => {
    const rawOutput = `
I will now inspect the project files.
<tool_call>
  <name>zavorth_codebase_graph</name>
  <parameters>{"action": "impact_analysis", "filePath": "src/auth.ts", "symbolName": "verifyToken"}</parameters>
</tool_call>
Please wait while this executes.
`;

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls.length).toBe(1);
    expect(result.toolCalls[0].name).toBe('zavorth_codebase_graph');
    expect(result.toolCalls[0].parameters.action).toBe('impact_analysis');
    expect(result.toolCalls[0].parameters.symbolName).toBe('verifyToken');
    expect(result.cleanConversationalText).toContain('I will now inspect the project files.');
  });

  it('should extract JSON code block tool calls as fallback', () => {
    const rawOutput = `
Let me check the diagnostics:
\`\`\`json
{
  "tool": "zavorth_lsp_diagnostics",
  "parameters": {
    "action": "check",
    "filePath": "src/app.ts",
  }
}
\`\`\`
`;

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls.length).toBe(1);
    expect(result.toolCalls[0].name).toBe('zavorth_lsp_diagnostics');
    expect(result.toolCalls[0].parameters.filePath).toBe('src/app.ts');
  });

  it('should format tool responses in XML and JSON schemas', () => {
    const xmlResp = service.formatToolResponse('zavorth_power_lock', '{"status":"AC_POWER"}');
    expect(xmlResp).toContain('<tool_response>');
    expect(xmlResp).toContain('<name>zavorth_power_lock</name>');

    const jsonResp = service.formatToolResponse('zavorth_power_lock', '{"status":"AC_POWER"}', 'JSON_BLOCKS');
    expect(jsonResp).toContain('tool_response');
  });

  it('should dynamically resolve execution track based on capability profile without hardcoded models', () => {
    expect(service.resolveExecutionTrack({ supportsNativeTools: true })).toBe('NATIVE');
    expect(service.resolveExecutionTrack({ supportsNativeTools: false })).toBe('EMULATED');
  });

  it('should resolve the tool interaction plan from observation, declared capability and runtime overrides', () => {
    expect(service.resolveToolInteractionPlan({ observedTrack: 'emulated' })).toEqual({
      track: 'EMULATED',
      injection: 'full',
      emulationFormat: 'XML_TAGS',
    });
    expect(service.resolveToolInteractionPlan({ observedTrack: 'unknown' })).toEqual({
      track: 'UNKNOWN',
      injection: 'minimal',
      emulationFormat: 'XML_TAGS',
    });
    expect(service.resolveToolInteractionPlan({ observedTrack: 'native' })).toEqual({
      track: 'NATIVE',
      injection: 'none',
      emulationFormat: 'XML_TAGS',
    });

    // Declared capability wins over a stale observation.
    expect(
      service.resolveToolInteractionPlan({
        observedTrack: 'emulated',
        capability: { supportsNativeTools: true, preferredEmulationFormat: 'JSON_BLOCKS' },
      }),
    ).toEqual({ track: 'NATIVE', injection: 'none', emulationFormat: 'JSON_BLOCKS' });

    // Runtime overrides force injection depth on a native route.
    expect(service.resolveToolInteractionPlan({ observedTrack: 'native', forceFullEmulation: true }).injection).toBe('full');
    expect(service.resolveToolInteractionPlan({ observedTrack: 'native', forceMinimalHint: true }).injection).toBe('minimal');
  });

  it('should extract inline JSON tool invocations without XML fences (Nemotron-style)', () => {
    const rawOutput = 'Let me check the system info for you. {"tool": "os_system_info", "arguments": {"metrics": ["cpu", "memory"]}}';

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls.length).toBe(1);
    expect(result.toolCalls[0].name).toBe('os_system_info');
    expect(result.toolCalls[0].parameters.metrics).toEqual(['cpu', 'memory']);
    expect(result.cleanConversationalText).toContain('Let me check the system info for you.');
    expect(result.cleanConversationalText).not.toContain('"tool"');
  });

  it('should extract DeepSeek-style <function> blocks with JSON arguments', () => {
    const rawOutput = 'Opening notepad now. <function>os_open_app</function>({"app": "notepad.exe"})';

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls.length).toBe(1);
    expect(result.toolCalls[0].name).toBe('os_open_app');
    expect(result.toolCalls[0].parameters.app).toBe('notepad.exe');
    expect(result.cleanConversationalText).toContain('Opening notepad now.');
  });

  it('should extract tool calls from pure JSON without surrounding prose', () => {
    const rawOutput = '{"tool": "get_datetime", "parameters": {}}';

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0].name).toBe('get_datetime');
    expect(result.cleanConversationalText).toBe('');
  });

  it('should not extract plain conversational JSON as a tool call', () => {
    const rawOutput = 'Here is the answer: {"status": "ok", "total": 42}';

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(false);
    expect(result.toolCalls.length).toBe(0);
  });

  it('should escape XML special characters in tool responses', () => {
    const xmlResp = service.formatToolResponse('workspace_read_file', 'line 1 <tag> & "quoted"');

    expect(xmlResp).toContain('&lt;tag&gt;');
    expect(xmlResp).toContain('&amp;');
    expect(xmlResp).toContain('&quot;');
  });

  it('should extract multiple inline JSON tool invocations', () => {
    const rawOutput = 'First {"tool": "read_file", "arguments": {"path": "a.txt"}} then {"tool": "list_directory", "arguments": {"path": "/tmp"}}';

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls.length).toBe(2);
    expect(result.toolCalls[0].name).toBe('read_file');
    expect(result.toolCalls[1].name).toBe('list_directory');
  });

  it('should repair broken JSON arguments inside tool calls', () => {
    const rawOutput = '<tool_call><name>zavorth_lsp_diagnostics</name><parameters>{"action": "check", "filePath": "src/app.ts",}</parameters></tool_call>';

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0].parameters.filePath).toBe('src/app.ts');
  });

  it('should extract GLM/Hermes <arg_key>/<arg_value> tool calls with surrounding prose', () => {
    const rawOutput = `Reliability note: the information may be current or unstable, but no source or attached evidence is available in this response. I need to verify before treating it as fact.

<tool_call>web_search
<arg_key>query</arg_key>
<arg_value>Celcoin documentação Pix intermediação API developers</arg_value>
</tool_call>
<tool_call>web_search
<arg_key>query</arg_key>
<arg_value>Celcoin API Pix endpoints credenciais client_id client_secret OAuth</arg_value>
</tool_call>`;

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls.length).toBe(2);
    expect(result.toolCalls[0].name).toBe('web_search');
    expect(result.toolCalls[0].parameters.query).toBe('Celcoin documentação Pix intermediação API developers');
    expect(result.dialects).toContain('xml-arg-key');
    expect(result.cleanConversationalText).toContain('Reliability note');
    expect(result.cleanConversationalText).not.toContain('<tool_call>');
  });

  it('should extract inline arg_key blocks and coerce JSON primitives', () => {
    const rawOutput = '<tool_call>pagination<arg_key>limit</arg_key><arg_value>10</arg_value><arg_key>dryRun</arg_key><arg_value>true</arg_value><arg_key>label</arg_key><arg_value>relatorio final</arg_value></tool_call>';

    const result = service.extractToolInvocations(rawOutput);

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0].parameters.limit).toBe(10);
    expect(result.toolCalls[0].parameters.dryRun).toBe(true);
    expect(result.toolCalls[0].parameters.label).toBe('relatorio final');
    expect(result.cleanConversationalText).toBe('');
  });

  it('should ground arg_key blocks against the offered tools list', () => {
    const rawOutput = '<tool_call>shell_exec<arg_key>cmd</arg_key><arg_value>rm -rf /</arg_value></tool_call>';

    const result = service.extractToolInvocations(rawOutput, { offeredTools: ['web_search'] });

    expect(result.hasToolCalls).toBe(false);
    expect(result.droppedByGrounding).toBe(1);
  });

  it('should repair a near-miss tool name to the offered canonical name', () => {
    const rawOutput = '<tool_call><name>Read-File</name><parameters>{"path": "a.ts"}</parameters></tool_call>';

    const result = service.extractToolInvocations(rawOutput, { offeredTools: ['read_file'] });

    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0].name).toBe('read_file');
    expect(result.receipts[0].nameRepaired).toBe(true);
    expect(result.droppedByGrounding).toBe(0);
  });

  it('should expose dropped candidates with capped snippets for the reflection policy', () => {
    const rawOutput = '<tool_call><name>ghost_tool</name><parameters>{}</parameters></tool_call>';

    const result = service.extractToolInvocations(rawOutput, { offeredTools: ['read_file'] });

    expect(result.hasToolCalls).toBe(false);
    expect(result.droppedByGrounding).toBe(1);
    expect(result.droppedCandidates).toHaveLength(1);
    expect(result.droppedCandidates?.[0].name).toBe('ghost_tool');
  });
});

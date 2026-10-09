/**
 * Structured tool hints and explicit canonical tool identifiers only.
 * Free-text natural language is never scanned for keywords — the LLM chooses tools.
 */

export type UniversalAgentToolInferenceInput = {
  text: string;
  capabilityIds?: string[] | null;
  fallbackTool?: string | null;
};

const CANONICAL_TECHNICAL_TOOL_IDS = [
  'write_file',
  'read_file',
  'workspace.read',
  'filesystem.write',
  'shell.exec',
  'network_fetch',
  'web.search',
  'pdf.generate',
  'get_datetime',
  'memory.read',
  'swarm.run',
  'swarm.scale',
  'agent_consensus_engine',
  'echo_hands',
  'watchmode.control',
  'selfmod.preview',
  'selfmod.apply',
  'selfmod.rollback',
  'zavorth_action',
  'zavorth_delegate',
  'zavorth_design_generate',
  'zavorth_design_comment',
  'zavorth_design_tweak',
  'zavorth_design_direct_edit',
  'zavorth_design_critique',
  'zavorth_design_share',
  'zavorth_design_tokens',
  'zavorth_sandbox_serve',
] as const;

export function inferUniversalAgentRequestedTools(input: UniversalAgentToolInferenceInput): string[] {
  const tools = new Set<string>();
  const normalizedText = String(input.text || '').toLowerCase();

  for (const toolId of CANONICAL_TECHNICAL_TOOL_IDS) {
    if (normalizedText.includes(toolId)) {
      tools.add(toolId);
    }
  }

  for (const capabilityId of input.capabilityIds || []) {
    const id = String(capabilityId || '').trim();
    if (id) {
      if (id === 'zavorth-studio' || id === 'studio-design' || id === 'design-studio') {
        tools.add('zavorth_design_generate');
        tools.add('zavorth_design_tweak');
        tools.add('zavorth_design_direct_edit');
        tools.add('zavorth_design_critique');
      } else {
        tools.add(id);
      }
    }
  }

  const fallback = String(input.fallbackTool || '').trim();
  if (fallback) tools.add(fallback);

  return Array.from(tools);
}


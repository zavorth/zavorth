/**
 * Structured tool hints and explicit canonical tool identifiers only.
 * Free-text natural language is never scanned for keywords ÔÇö the LLM chooses tools.
 */

export type UniversalAgentToolInferenceInput = {
  text: string;
  capabilityIds?: string[] | null;
  fallbackTool?: string | null;
};

export function inferUniversalAgentRequestedTools(input: UniversalAgentToolInferenceInput): string[] {
  const tools = new Set<string>();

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


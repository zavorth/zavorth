/**
 * Declarative, versioned prompt templates exposed over MCP prompts/*.
 * Drop new templates here; they surface via `prompts/list` and `prompts/get`
 * on the MCP plugin tools server without any additional wiring.
 */

export type McpPromptMessage = {
  role: 'user' | 'assistant' | 'system';
  content: { type: 'text'; text: string };
};

export type McpPromptTemplate = {
  name: string;
  description: string;
  arguments: Array<{
    name: string;
    description: string;
    required?: boolean;
  }>;
  render(args: Record<string, string>): McpPromptMessage[];
};

function surfaceText(base: string, args: Record<string, string>): string {
  return Object.entries(args).reduce(
    (text, [key, value]) => text.replaceAll(`{{${key}}}`, value),
    base,
  );
}

export const MCP_PROMPT_TEMPLATES: readonly McpPromptTemplate[] = [
  {
    name: 'capability.preview',
    description: 'Render a governed preview of any capability before execution.',
    arguments: [
      { name: 'connectionId', description: 'Connection identifier to preview against.', required: true },
      { name: 'capabilityId', description: 'Capability identifier (e.g. google-mail.send).', required: true },
      { name: 'argsSummary', description: 'Short human summary of the payload.', required: false },
    ],
    render: (args) => [
      {
        role: 'user',
        content: {
          type: 'text',
          text: surfaceText(
            'Show a receipt-style preview for capability {{capabilityId}} on connection {{connectionId}}. Explain payload: {{argsSummary}}. Require approval before execution.',
            args,
          ),
        },
      },
    ],
  },
  {
    name: 'capability.execute-guarded',
    description: 'Execute a capability after approval, returning the governed receipt.',
    arguments: [
      { name: 'connectionId', description: 'Connection identifier.', required: true },
      { name: 'capabilityId', description: 'Capability identifier.', required: true },
      { name: 'approvalId', description: 'Approval id granted by the approval plane.', required: false },
    ],
    render: (args) => [
      {
        role: 'user',
        content: {
          type: 'text',
          text: surfaceText(
            'Execute capability {{capabilityId}} on connection {{connectionId}} using approval {{approvalId}}. Return the governed receipt only: status, provider method, and redacted payload summary.',
            args,
          ),
        },
      },
    ],
  },
  {
    name: 'capability.safety-review',
    description: 'Inspect safety guarantees enforced for a capability call.',
    arguments: [
      { name: 'capabilityId', description: 'Capability identifier.', required: true },
    ],
    render: (args) => [
      {
        role: 'user',
        content: {
          type: 'text',
          text: surfaceText(
            'Summarize the safety profile of capability {{capabilityId}}: risk class, approval requirement, and secret redaction scope.',
            args,
          ),
        },
      },
    ],
  },
];

export function findMcpPrompt(name: string): McpPromptTemplate | null {
  return MCP_PROMPT_TEMPLATES.find((template) => template.name === name) || null;
}

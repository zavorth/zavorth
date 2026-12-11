import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';


const root = resolve(__dirname, '../../../');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('ZavorthControl Zavorth-native advanced surface', () => {
  it('wires the zavorthControl projection, cards, queue and reconnect affordances', () => {
    const contract = read('src/ai-gateway/app/(zavorthControl)/control/zavorth-control/contracts/zavorthControlAdvancedInteractionContracts.ts');
    const panel = read('src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlAdvancedInteractionPanel.tsx');
    const chat = read('src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.tsx');
    const hook = read('src/ai-gateway/app/(zavorthControl)/control/useControlPageClient.ts');
    const shell = read('src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlControlShell.tsx');
    const css = read('src/ai-gateway/app/(zavorthControl)/control/zavorth-control/styles/zavorthControl.css');

    const registry = read('src/contracts/registry.ts');
    expect(registry).toContain("ADVANCED_INTERACTION: 'zavorth-control-advanced-interaction/v1'");
    expect(contract).toContain('CONTRACTS.ADVANCED_INTERACTION');
    expect(contract).toContain('ADVANCED_INTERACTION_CONTRACT_VERSION');
    expect(contract).toContain('ZavorthControlAdvancedInteractionToolCallCard');
    expect(contract).toContain('ZavorthControlAdvancedInteractionSubagentCard');
    expect(contract).toContain('ZavorthControlAdvancedInteractionContextMeter');
    expect(contract).toContain('ZavorthControlAdvancedInteractionMermaidDiagram');
    expect(contract).toContain('ZavorthControlAdvancedInteractionMessageQueueItem');

    expect(panel).toContain('buildZavorthControlAdvancedInteractionProjection');
    expect(panel).toContain('ZavorthControlToolCallCards');
    expect(panel).toContain('ZavorthControlSubagentCards');
    expect(panel).toContain('ZavorthControlRichApprovalCards');
    expect(panel).toContain('ZavorthControlMermaidRenderer');
    expect(panel).toContain('ZavorthControlMessageQueue');

    expect(chat).toContain('<ZavorthControlAdvancedInteractionPanel');
    expect(chat).toContain('bcc-suggestion-chips');
    expect(chat).toContain('Message actions');
    expect(shell).toContain('wsReconnectAttempt={model.wsReconnectAttempt}');
    expect(hook).toContain('scheduleReconnect');
    expect(hook).toContain('reconnectTimeoutRef');
    expect(css).toContain('.bcc-advanced-interaction');
    expect(css).toContain('.bcc-context-meter');
    expect(css).toContain('.bcc-mermaid-render');
  });
});

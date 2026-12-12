import { describe, expect, it } from 'vitest';
import {
  buildDefaultToolEffectDescriptors,
  ToolEffectRegistry,
} from '../../src/domain/ecosystem/tools/governance/ToolEffectRegistry.js';
import { McpToolBridgeAdapter } from '../../src/shared/infrastructure/external-agents/harness/McpToolBridgeAdapter.js';
import { ProgressiveDisclosureService } from '../../src/domain/sessions/application/ProgressiveDisclosureService.js';

describe('Wave R3: ToolEffectRegistry, MCP Probe & ProgressiveDisclosure', () => {
  it('classifies zavorth_show_widget as safe presentation observation tool', () => {
    const registry = new ToolEffectRegistry();
    const widgetDescriptor = registry.resolve('zavorth_show_widget');
    expect(widgetDescriptor.level).toBe('presentation');
    expect(widgetDescriptor.toolName).toBe('zavorth_show_widget');
  });

  it('McpToolBridgeAdapter.probe returns reachable: false for non-existent binary command', async () => {
    const adapter = new McpToolBridgeAdapter();
    const res = await adapter.probe({ command: 'nonexistent-zavorth-mcp-binary-xyz-999' });
    expect(res.reachable).toBe(false);
  });

  it('ProgressiveDisclosureService.getLevel reads persisted state via getState', () => {
    const service = new ProgressiveDisclosureService();
    expect(service.getLevel('user-r3-test')).toBe('basic');
  });
});

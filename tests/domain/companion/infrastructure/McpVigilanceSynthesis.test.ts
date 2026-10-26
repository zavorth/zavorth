import { describe, expect, test } from '@jest/globals';
import { synthesizeVigilanceSource } from '../../../../src/domain/channels/companion/infrastructure/McpVigilanceManifest.js';

describe('synthesizeVigilanceSource (born-vigilant)', () => {
  test('picks the most list-like read-only tool as the collect surface', () => {
    const entry = synthesizeVigilanceSource('stripe', [
      'create_charge',
      'list_charges',
      'update_customer',
      'get_balance',
    ]);
    expect(entry).not.toBeNull();
    expect(entry?.sourceId).toBe('stripe.auto');
    expect(entry?.collectTool).toBe('list_charges');
    expect(entry?.mcpServer).toBe('stripe');
    expect(entry?.riskClass).toBe('low');
  });

  test('refuses to watch through mutating tools - vigilance only ever reads', () => {
    const entry = synthesizeVigilanceSource('mail', ['send_message', 'create_draft', 'delete_all']);
    expect(entry).toBeNull();
  });

  test('empty surface (fresh connector, tools still quarantined) is honest silence', () => {
    expect(synthesizeVigilanceSource('filesystem', [])).toBeNull();
  });

  test('get/read/search patterns qualify when no list exists', () => {
    const entry = synthesizeVigilanceSource('github', ['create_issue', 'search_issues']);
    expect(entry?.collectTool).toBe('search_issues');
  });
});

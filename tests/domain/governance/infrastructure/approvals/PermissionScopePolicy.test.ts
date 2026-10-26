import {
  parseApprovalScopeWord,
  resolveApprovalScopes,
} from '../../../../../src/domain/governance/infrastructure/approvals/PermissionScopePolicy.js';

describe('PermissionScopePolicy', () => {
  it('offers workspace and persistent scopes for agent bindings', () => {
    expect(resolveApprovalScopes({ executor: 'external_executor', kind: 'agent_binding' })).toEqual({
      scopes: ['workspace', 'persistent'],
      context: 'binding',
    });
  });

  it('offers once and workspace for read-only workspace access executors', () => {
    for (const executor of ['external_executor', 'file_delivery']) {
      expect(resolveApprovalScopes({ executor, kind: 'workspace_access' })).toEqual({
        scopes: ['once', 'workspace'],
        context: 'readonly',
      });
    }
  });

  it('offers once and workspace for aistudio tool and service access', () => {
    for (const kind of ['builtin_tool_access', 'service_access']) {
      expect(resolveApprovalScopes({ executor: 'aistudio', kind })).toEqual({
        scopes: ['once', 'workspace'],
        context: 'readonly',
      });
    }
  });

  it('offers session and once for the bridge ui permission', () => {
    expect(resolveApprovalScopes({ executor: 'zavorthBridge', kind: 'ui_permission' })).toEqual({
      scopes: ['session', 'once'],
      context: 'ui',
    });
  });

  it('offers the standard once, session and persistent scopes by default', () => {
    expect(resolveApprovalScopes({ executor: 'selfmod', kind: 'apply' })).toEqual({
      scopes: ['once', 'session', 'persistent'],
      context: 'standard',
    });
  });

  it('parses exact scope words and rejects anything else as note material', () => {
    expect(parseApprovalScopeWord('once')).toBe('once');
    expect(parseApprovalScopeWord('session')).toBe('session');
    expect(parseApprovalScopeWord('  Workspace ')).toBe('workspace');
    expect(parseApprovalScopeWord('persistent')).toBe('persistent');
    expect(parseApprovalScopeWord('forever')).toBeNull();
    expect(parseApprovalScopeWord('')).toBeNull();
    expect(parseApprovalScopeWord('approve the thing please')).toBeNull();
  });
});

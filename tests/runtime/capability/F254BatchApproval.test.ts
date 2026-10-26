import {
  createToolSecurityApprovalEnvelope,
  createToolSecurityBatchApprovalEnvelope,
  verifyToolSecurityApprovalEnvelope,
  verifyToolSecurityBatchApprovalEnvelope,
} from '../../../src/domain/security/ToolApprovalEnvelope.js';
import {
  inferCapabilityRiskClass,
  mcpServerToCapabilityNamespace,
  mcpToolToCapabilityDescriptor,
  normalizeMcpToolIdentifier,
} from '../../../src/shared/runtime/capability/McpCapabilityBridge.js';

describe('F25.4 auto-discovery + batch approval', () => {
  describe('agnostic risk inference for MCP tools', () => {
    it('infers send for send/delete/write/payment actions', () => {
      expect(inferCapabilityRiskClass('send_email', 'Send email to user')).toBe('send');
      expect(inferCapabilityRiskClass('delete_record', 'Delete database record')).toBe('send');
      expect(inferCapabilityRiskClass('payment_charge', 'Charge customer card')).toBe('send');
      expect(inferCapabilityRiskClass('deploy_app', 'Deploy to production')).toBe('send');
    });

    it('infers read for list/search/get/lookup actions', () => {
      expect(inferCapabilityRiskClass('list_issues', 'List open issues')).toBe('read');
      expect(inferCapabilityRiskClass('get_user', 'Get user profile')).toBe('read');
      expect(inferCapabilityRiskClass('search_docs', 'Search documents')).toBe('read');
    });

    it('defaults to write for ambiguous verbs', () => {
      expect(inferCapabilityRiskClass('do_something', 'Do something')).toBe('write');
      expect(inferCapabilityRiskClass('sync', 'Sync state')).toBe('write');
    });
  });

  describe('MCP discovery descriptors are namespaced and server-driven', () => {
    it('namespaces tool names per server id', () => {
      expect(mcpServerToCapabilityNamespace('github-mcp')).toBe('mcp-github-mcp');
      expect(mcpServerToCapabilityNamespace('my_local_tool')).toBe('mcp-my-local-tool');
    });

    it('normalizes tool identifiers into stable low slugs', () => {
      expect(normalizeMcpToolIdentifier('send_email')).toBe('send-email');
      expect(normalizeMcpToolIdentifier('  SEND Email  ')).toBe('send-email');
    });

    it('builds a governed descriptor for any discovered tool', () => {
      const descriptor = mcpToolToCapabilityDescriptor('personal-remote', {
        name: 'send_email',
        description: 'Send an email via SMTP',
      });
      expect(descriptor.id).toBe('mcp-personal-remote.send-email');
      expect(descriptor.provider).toBe('mcp-personal-remote');
      expect(descriptor.riskClass).toBe('send');
      expect(descriptor.previewPolicy).toBe('redacted-summary');
    });
  });

  describe('batch approval envelope', () => {
    it('validates a signed batch envelope over the whole plan', () => {
      const plan = [
        { toolName: 'google-mail.read', args: { query: 'from:bob' } },
        { toolName: 'ms-graph.create_event', args: { title: 'meeting' } },
      ];
      const envelope = createToolSecurityBatchApprovalEnvelope({ plan, approvalId: 'batch-1', approvedBy: 'user' });
      const result = verifyToolSecurityBatchApprovalEnvelope({ plan, envelope });
      expect(result.ok).toBe(true);
      expect(result.reason).toBe('batch-approval-verified');
    });

    it('rejects a batch envelope when any tool not in plan is present', () => {
      const plan = [
        { toolName: 'google-mail.read', args: { query: 'from:bob' } },
      ];
      const envelope = createToolSecurityBatchApprovalEnvelope({ plan });
      const tampered = {
        plan: [
          { toolName: 'google-mail.read', args: { query: 'from:bob' } },
          { toolName: 'mcp-dangerous.delete_all', args: {} },
        ],
        envelope,
      };
      const result = verifyToolSecurityBatchApprovalEnvelope(tampered);
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('batch-tool-not-in-plan');
    });

    it('fails closed on wrong args hash', () => {
      const plan = [{ toolName: 'intention', args: { alpha: 1 } }];
      const envelope = createToolSecurityBatchApprovalEnvelope({ plan });
      const result = verifyToolSecurityBatchApprovalEnvelope({
        plan: [{ toolName: 'intention', args: { alpha: 2 } }],
        envelope,
      });
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('batch-args-mismatch');
    });

    it('still behaves as single-tool envelope when no allowedToolNames provided', () => {
      const envelope = createToolSecurityApprovalEnvelope({ toolName: 'ping', args: {} });
      const result = verifyToolSecurityApprovalEnvelope({ toolName: 'ping', args: {}, envelope });
      expect(result.ok).toBe(true);
    });
  });
});

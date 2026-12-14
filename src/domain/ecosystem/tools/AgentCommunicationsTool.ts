import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { AgentCommunicationsHub } from '../../agent-communications/application/AgentCommunicationsHub.js';

export interface AgentCommunicationsToolOptions {
  readonly hub: AgentCommunicationsHub;
  readonly defaultAgentId?: string | undefined;
}

/**
 * AgentCommunicationsTool — Native agent tool (`agent_comms`) backed by
 * AgentCommunicationsHub so agents can use their user-assigned email and
 * phone number under per-agent approval policies.
 */
export class AgentCommunicationsTool extends BaseTool {
  public readonly name = 'agent_comms';
  public readonly description =
    'Operates the agent user-assigned communication channels (email, SMS, voice calls) via agnostic provider adapters, respecting per-agent outbound approval policies.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: [
          'inspect_identity',
          'read_inbox',
          'send_email',
          'send_sms',
          'place_call',
          'send_dtmf',
          'list_pending',
          'reject',
        ],
        description: 'Communication action to execute.',
      },
      agentId: {
        type: 'string',
        description: 'Target agent identifier (defaults to active agent or shared "*").',
      },
      to: {
        type: 'string',
        description: 'Recipient email address (comma-separated for multiple) or E.164 phone number.',
      },
      subject: {
        type: 'string',
        description: 'Email subject (for send_email).',
      },
      body: {
        type: 'string',
        description: 'Message body (for send_email or send_sms).',
      },
      purpose: {
        type: 'string',
        description: 'Voice call objective (for place_call).',
      },
      callId: {
        type: 'string',
        description: 'Active call identifier (for send_dtmf).',
      },
      digits: {
        type: 'string',
        description: 'DTMF tone digits (for send_dtmf).',
      },
      approvalId: {
        type: 'string',
        description: 'Pending approval identifier (for reject).',
      },
      limit: {
        type: 'number',
        description: 'Maximum inbox messages to fetch (for read_inbox).',
      },
    },
    required: ['action'],
  };

  private readonly hub: AgentCommunicationsHub;
  private readonly defaultAgentId: string;

  constructor(options: AgentCommunicationsToolOptions) {
    super();
    this.hub = options.hub;
    this.defaultAgentId = options.defaultAgentId ?? '*';
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : '';
    const agentId =
      typeof args.agentId === 'string' && args.agentId.trim()
        ? args.agentId.trim()
        : this.defaultAgentId;

    switch (action) {
      case 'inspect_identity': {
        const identity = this.hub.resolveIdentity(agentId);
        return JSON.stringify({ ok: true, agentId, identity }, null, 2);
      }
      case 'read_inbox': {
        const limit = typeof args.limit === 'number' ? args.limit : 10;
        return JSON.stringify(await this.hub.readInbox(agentId, limit), null, 2);
      }
      case 'send_email': {
        const to =
          typeof args.to === 'string'
            ? args.to
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [];
        const subject = typeof args.subject === 'string' ? args.subject : '';
        const body = typeof args.body === 'string' ? args.body : '';
        return JSON.stringify(await this.hub.sendEmail(agentId, { to, subject, body }), null, 2);
      }
      case 'send_sms': {
        const to = typeof args.to === 'string' ? args.to.trim() : '';
        const body = typeof args.body === 'string' ? args.body : '';
        return JSON.stringify(await this.hub.sendSms(agentId, { to, body }), null, 2);
      }
      case 'place_call': {
        const to = typeof args.to === 'string' ? args.to.trim() : '';
        const purpose = typeof args.purpose === 'string' ? args.purpose : '';
        return JSON.stringify(await this.hub.placeCall(agentId, { to, purpose }), null, 2);
      }
      case 'send_dtmf': {
        const callId = typeof args.callId === 'string' ? args.callId : '';
        const digits = typeof args.digits === 'string' ? args.digits : '';
        return JSON.stringify(await this.hub.sendDtmf(agentId, callId, digits), null, 2);
      }
      case 'list_pending':
        return JSON.stringify({ ok: true, pending: this.hub.listPendingApprovals() }, null, 2);
      case 'approve':
        return JSON.stringify({
          ok: false,
          error:
            'Self-approval via agent_comms is forbidden; pending outbound communications must be approved by a human operator through the approval surface.',
        });
      case 'reject': {
        const approvalId = typeof args.approvalId === 'string' ? args.approvalId.trim() : '';
        return JSON.stringify({ ok: this.hub.rejectPendingAction(approvalId), approvalId }, null, 2);
      }
      default:
        return JSON.stringify({ ok: false, error: `Unsupported agent_comms action "${action}".` });
    }
  }
}

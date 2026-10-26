/**
 * ExternalAgentOpsCommandService (Phase P1.a part 3) — canonical,
 * channel-neutral dispatch for the global `/agentes` operational command.
 *
 * Every surface (Telegram, WhatsApp, CLI, Web) invokes THIS single dispatch
 * point; channels are thin renderers that format the canonical envelope for
 * their native capabilities. The service consumes the shared gateway from
 * the composition root, so all surfaces share one gateway state. The
 * gateway dependency is a structural port (Pick) for testability.
 */
import { getSharedExternalAgentGateway } from '../../domain/execution/application/ExternalAgentGatewayCompositionRoot.js';
import type { ZavorthExternalAgentGatewayService } from '../../domain/execution/application/ZavorthExternalAgentGatewayService.js';

export const EXTERNAL_AGENT_OPS_ACTIONS = ['list', 'health', 'invoke', 'inspect'] as const;
export type ExternalAgentOpsAction = (typeof EXTERNAL_AGENT_OPS_ACTIONS)[number];

/** Structural port so tests can stub the gateway without touching real state. */
export type ExternalAgentOpsGatewayPort = Pick<
  ZavorthExternalAgentGatewayService,
  'buildRegistrySnapshot' | 'renderRegistryText' | 'invoke' | 'renderReceiptText'
>;

export type ExternalAgentOpsCommandInput = {
  readonly action: ExternalAgentOpsAction;
  readonly targetId?: string | null;
  readonly prompt?: string | null;
  readonly approved?: boolean;
  readonly requestedBy?: string | null;
  /** Origin label for tracing only — never changes the canonical output. */
  readonly channelOrigin?: string | null;
};

export type ExternalAgentOpsEnvelope = {
  readonly action: ExternalAgentOpsAction;
  readonly status: 'ok' | 'error';
  readonly text: string;
  readonly invocationId?: string | null;
  readonly channelOrigin: string | null;
};

export class ExternalAgentOpsCommandService {
  private readonly gateway: ExternalAgentOpsGatewayPort;

  constructor(gateway: ExternalAgentOpsGatewayPort = getSharedExternalAgentGateway()) {
    this.gateway = gateway;
  }

  public async dispatch(input: ExternalAgentOpsCommandInput): Promise<ExternalAgentOpsEnvelope> {
    const origin = input.channelOrigin ?? null;
    switch (input.action) {
      case 'list':
        return {
          action: 'list',
          status: 'ok',
          text: this.gateway.renderRegistryText(this.gateway.buildRegistrySnapshot()),
          channelOrigin: origin,
        };
      case 'health': {
        const snapshot = this.gateway.buildRegistrySnapshot();
        const count = snapshot.profiles.length;
        return {
          action: 'health',
          status: 'ok',
          text: `External agent registry health: ${count} profile(s) registered.\n${this.gateway.renderRegistryText(snapshot)}`,
          channelOrigin: origin,
        };
      }
      case 'inspect': {
        const targetId = (input.targetId ?? '').trim();
        if (!targetId) {
          return this.error('inspect', origin, 'inspect requires a target agent id.');
        }
        const snapshot = this.gateway.buildRegistrySnapshot();
        const match = snapshot.profiles.find(
          (profile) => (profile as { id?: unknown }).id === targetId,
        );
        if (!match) {
          return this.error('inspect', origin, `No external agent profile found for '${targetId}'.`);
        }
        return {
          action: 'inspect',
          status: 'ok',
          text: `External agent '${targetId}':\n${JSON.stringify(match, null, 2)}`,
          channelOrigin: origin,
        };
      }
      case 'invoke': {
        const targetId = (input.targetId ?? '').trim();
        const prompt = (input.prompt ?? '').trim();
        if (!targetId || !prompt) {
          return this.error('invoke', origin, 'invoke requires targetId and prompt.');
        }
        const receipt = await this.gateway.invoke({
          profileId: targetId,
          prompt,
          approvalGranted: input.approved === true,
          dryRun: input.approved !== true,
          requestedBy: input.requestedBy ?? 'external-agent-ops',
        });
        const receiptId = (receipt as { id?: string }).id ?? null;
        return {
          action: 'invoke',
          status: 'ok',
          text: this.gateway.renderReceiptText(receipt),
          invocationId: receiptId,
          channelOrigin: origin,
        };
      }
      default:
        return this.error(input.action, origin, `Unknown action '${String(input.action)}'; expected one of: ${EXTERNAL_AGENT_OPS_ACTIONS.join(', ')}.`);
    }
  }

  private error(
    action: ExternalAgentOpsAction,
    origin: string | null,
    message: string,
  ): ExternalAgentOpsEnvelope {
    return { action, status: 'error', text: `External agent ops error: ${message}`, channelOrigin: origin };
  }
}

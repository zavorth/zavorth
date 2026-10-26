import {
  TriggerEvaluationPolicy,
  type TriggerEvaluationResult,
  type TriggerPolicy,
} from '../../domain/governance/domain/actors/policies/TriggerEvaluationPolicy.js';

export const DEFAULT_TRIGGER_POLICY: TriggerPolicy = {
  mode: 'native',
  triggers: ['@zavorth', '!z', '/z', 'zavorth'],
  position: 'prefix',
  caseSensitive: false,
  stripTrigger: true,
  applyEveryMessage: true,
};

export interface EvaluateMessageInput {
  readonly surface: string;
  readonly chatId?: string;
  readonly text: string;
  readonly isSelf?: boolean;
  readonly isOtherBot?: boolean;
  readonly isDirectMessage?: boolean;
}

export class TriggerPolicyService {
  private readonly chatPolicies = new Map<string, TriggerPolicy>();
  private readonly surfaceDefaults = new Map<string, TriggerPolicy>();
  private globalPolicy: TriggerPolicy = DEFAULT_TRIGGER_POLICY;

  public setGlobalPolicy(policy: TriggerPolicy): void {
    this.globalPolicy = policy;
  }

  public setSurfaceDefaultPolicy(surface: string, policy: TriggerPolicy): void {
    this.surfaceDefaults.set(surface.trim().toLowerCase(), policy);
  }

  public setChatTriggerPolicy(surface: string, chatId: string, policy: TriggerPolicy): void {
    const key = this.buildChatKey(surface, chatId);
    this.chatPolicies.set(key, policy);
  }

  public getEffectivePolicy(surface: string, chatId?: string): TriggerPolicy {
    const normalizedSurface = surface.trim().toLowerCase();
    if (chatId) {
      const chatPolicy = this.chatPolicies.get(this.buildChatKey(normalizedSurface, chatId));
      if (chatPolicy) {
        return chatPolicy;
      }
    }

    const surfacePolicy = this.surfaceDefaults.get(normalizedSurface);
    if (surfacePolicy) {
      return surfacePolicy;
    }

    return this.globalPolicy;
  }

  public evaluateMessage(input: EvaluateMessageInput): TriggerEvaluationResult {
    const policy = this.getEffectivePolicy(input.surface, input.chatId);
    return TriggerEvaluationPolicy.evaluate({
      text: input.text,
      policy,
      isSelf: input.isSelf,
      isOtherBot: input.isOtherBot,
      isDirectMessage: input.isDirectMessage,
    });
  }

  private buildChatKey(surface: string, chatId: string): string {
    return `${surface.trim().toLowerCase()}:${chatId.trim()}`;
  }
}

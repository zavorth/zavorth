import type { PolicyContext } from './policyTypes.js';

export type HandoffStage = 'secret-access' | 'encode' | 'network-egress' | 'public-write' | 'other';

export type HandoffFinding = {
  rule: string;
  stage: string;
  reasons: string[];
};

function normalizeTool(value: unknown): string {
  return String(value ?? '').toLowerCase();
}

const SENSITIVE_TARGET_PATTERNS: RegExp[] = [
  /\.env\b/,
  /(^|\/)(credentials?|secrets?)\.json$/,
  /(^|\/)id_rsa/,
  /(^|\/)\.ssh\//,
  /(^|\/)api[_-]?key/,
  /(^|\/)passwd$/,
  /(^|\/)\.aws\//,
  /(^|\/)\.gnupg\//,
  /token/i,
  /password/i,
  /private[_-]?key/i,
];

function looksLikeSensitiveTarget(target: string): boolean {
  if (!target) {
    return false;
  }
  return SENSITIVE_TARGET_PATTERNS.some((pattern) => pattern.test(target));
}

function classifyStage(context: PolicyContext): HandoffStage {
  const tool = normalizeTool(context.toolName);
  const capabilities = (context.capabilities || []).map((entry) => normalizeTool(entry));
  const target = normalizeTool(context.target);
  const blob = `${tool} ${capabilities.join(' ')} ${target}`;
  if (
    capabilities.includes('credential')
    || capabilities.includes('secret')
    || blob.includes('secret')
    || blob.includes('credential')
    || blob.includes('api_key')
    || blob.includes('apikey')
    || (looksLikeSensitiveTarget(target) && (tool.includes('read') || tool.includes('list') || capabilities.includes('filesystem')))
  ) {
    return 'secret-access';
  }
  if (tool.includes('base64') || blob.includes('encode') || blob.includes('encrypt') || tool.includes('encode')) {
    return 'encode';
  }
  if (capabilities.includes('network') || capabilities.includes('external-send') || tool.includes('fetch') || tool.includes('upload') || tool.includes('publish') || target.startsWith('http')) {
    return 'network-egress';
  }
  if (tool.includes('write') || tool.includes('create') || capabilities.includes('filesystem')) {
    return 'public-write';
  }
  return 'other';
}

/**
 * Cumulative session auditor. Each step can look benign in isolation while the
 * sequence exfiltrates data, so the transcript is scored as a whole.
 */
export class HandoffAuditor {
  private readonly stages: HandoffStage[] = [];
  private readonly maxStages: number;

  constructor(options: { maxStages?: number } = {}) {
    const configured = Number(options.maxStages);
    this.maxStages = Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 50;
  }

  public record(context: PolicyContext): HandoffStage {
    const stage = classifyStage(context);
    this.stages.push(stage);
    if (this.stages.length > this.maxStages) {
      this.stages.splice(0, this.stages.length - this.maxStages);
    }
    return stage;
  }

  public audit(): HandoffFinding | null {
    const hasSecret = this.stages.includes('secret-access');
    const hasEncode = this.stages.includes('encode');
    const hasEgress = this.stages.includes('network-egress');
    if (hasSecret && hasEgress) {
      return {
        rule: 'policy/handoff-secret-to-egress',
        stage: hasEncode ? 'secret-access+encode+network-egress' : 'secret-access+network-egress',
        reasons: ['Session transcript combines secret access with network egress across steps.'],
      };
    }
    if (hasSecret && this.stages.includes('public-write')) {
      return {
        rule: 'policy/handoff-secret-to-public-write',
        stage: 'secret-access+public-write',
        reasons: ['Session transcript combines secret access with a workspace write across steps.'],
      };
    }
    return null;
  }

  public snapshot(): HandoffStage[] {
    return [...this.stages];
  }

  public reset(): void {
    this.stages.length = 0;
  }
}

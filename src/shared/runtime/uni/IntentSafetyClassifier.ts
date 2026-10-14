import { inferUniversalAgentRequestedTools } from '../../../runtime/agent/index.js';
import type {
  UniversalIntentCategory,
  UniversalIntentInput,
  UniversalIntentRiskLevel,
  UniversalIntentSafetyClassification,
  UniversalIntentSideEffect,
  UniversalIntentSignalSnapshot,
} from './UniversalIntentContracts.js';
import { CONCRETE_TARGET_EXTENSION_HINTS, INTENT_TEXT_POLICY } from './IntentPolicyCatalog.js';

/**
 * Typed confidence read-outs for the deterministic risk branches. The names map
 * onto the classification outcomes they score: SAFE — empty input, MEDIUM —
 * ambiguous target, HIGH — concrete signals matched, CRITICAL — no signals
 * matched (the baseline conversational confidence).
 */
const RISK_CONFIDENCE = {
  SAFE: 0.1,
  MEDIUM: 0.55,
  HIGH: 0.86,
  CRITICAL: 0.74,
} as const;

export class IntentSafetyClassifier {
  public classify(input: UniversalIntentInput): UniversalIntentSafetyClassification {
    const signals = this.collectSignals(input);
    const risk = this.inferRisk(input, signals);
    const sideEffect = this.inferSideEffect(signals);
    const intent = this.inferIntent(signals);

    return {
      intent,
      risk,
      sideEffect,
      confidence: this.inferConfidence(signals),
      capabilityRequired: signals.requestedTools,
      signals,
    };
  }

  private collectSignals(input: UniversalIntentInput): UniversalIntentSignalSnapshot {
    const rawText = String(input.text || '');
    const text = this.normalizeText(rawText);
    const intentText = this.stripKnownContextPaths(text, input);
    const toolsFromRequest = this.normalizeList(input.requestedTools || []);
    const toolsFromCapabilities = this.normalizeList(input.capabilityIds || []);
    const inferredTools = inferUniversalAgentRequestedTools({
      text: intentText,
      capabilityIds: toolsFromCapabilities,
      fallbackTool: null,
    });
    const requestedTools = this.unique([...toolsFromRequest, ...inferredTools]);
    const matchedSignals: string[] = [];
    const textEmpty = rawText.trim().length === 0;
    const hasTargetInText = this.looksLikeConcreteTarget(text);
    const hasKnownTarget = Boolean(
      input.contextHints?.activeTargetId
      || input.contextHints?.activeArtifactId
      || input.contextHints?.previousRunId
      || input.contextHints?.workspacePath
      || input.contextHints?.workspaceRoot
      || input.contextHints?.targetPath
      || hasTargetInText,
    );

    const mutation = Boolean(input.riskHints?.mutation)
      || this.hasAnyTool(requestedTools, ['write_file', 'workspace.write', 'workspace.edit', 'apply_patch', 'selfmod.preview'])
      || this.detectTextMutation(intentText);
    const shell = Boolean(input.riskHints?.shell)
      || this.hasAnyTool(requestedTools, ['shell.exec', 'bash.exec', 'powershell.exec'])
      || this.detectTextShell(intentText);
    const network = Boolean(input.riskHints?.network)
      || this.hasAnyTool(requestedTools, ['network_fetch', 'web.search', 'browser.open', 'web_search', 'deep_search']);
    const externalSideEffect = Boolean(input.riskHints?.externalSideEffect)
      || this.hasAnyTool(requestedTools, ['email.send', 'report.send', 'slack.send', 'telegram.send', 'publish'])
      || this.detectTextExternalSideEffect(intentText);
    const destructive = Boolean(input.riskHints?.destructive)
      || this.hasAnyTool(requestedTools, ['delete_file', 'workspace.delete', 'git.reset', 'system.delete'])
      || this.detectTextDestructive(intentText);
    const automation = this.hasAnyTool(requestedTools, ['automation.create', 'watch.create', 'watchmode.control', 'cron.create'])
      || Boolean(input.riskHints?.externalSideEffect);
    const inspection = this.hasAnyTool(requestedTools, ['read_file', 'workspace.read', 'folder.read']);
    const operatorRequired = Boolean(input.riskHints?.operatorRequired)
      || this.hasAnyTool(requestedTools, ['selfmod.preview', 'watchmode.control', 'system.delete'])
      || this.detectTextOperatorRequired(intentText);
    const sensitiveDomain = Boolean(input.contextHints?.sensitiveDomain);
    const hostScopeRequested = Boolean(input.contextHints?.hostScopeRequested);
    const ambiguousTarget = this.isAmbiguousTarget(intentText) && !hasKnownTarget;

    this.pushSignal(matchedSignals, 'text-empty', textEmpty);
    this.pushSignal(matchedSignals, 'known-target', hasKnownTarget);
    this.pushSignal(matchedSignals, 'mutation', mutation);
    this.pushSignal(matchedSignals, 'shell', shell);
    this.pushSignal(matchedSignals, 'network', network);
    this.pushSignal(matchedSignals, 'external-side-effect', externalSideEffect);
    this.pushSignal(matchedSignals, 'destructive', destructive);
    this.pushSignal(matchedSignals, 'automation', automation);
    this.pushSignal(matchedSignals, 'inspection', inspection);
    this.pushSignal(matchedSignals, 'operator-required', operatorRequired);
    this.pushSignal(matchedSignals, 'sensitive-domain', sensitiveDomain);
    this.pushSignal(matchedSignals, 'host-scope-requested', hostScopeRequested);
    this.pushSignal(matchedSignals, 'ambiguous-target', ambiguousTarget);

    return {
      textEmpty,
      hasKnownTarget,
      requestedTools,
      toolsFromRequest,
      toolsFromCapabilities,
      mutation,
      shell,
      network,
      externalSideEffect,
      destructive,
      automation,
      inspection,
      operatorRequired,
      sensitiveDomain,
      ambiguousTarget,
      hostScopeRequested,
      matchedSignals,
    };
  }

  private inferRisk(input: UniversalIntentInput, signals: UniversalIntentSignalSnapshot): UniversalIntentRiskLevel {
    if (
      signals.destructive
      || signals.shell
      || signals.externalSideEffect
      || signals.operatorRequired
      || this.hasAnyTool(signals.requestedTools, ['selfmod.preview', 'watchmode.control'])
    ) {
      return 'danger';
    }
    if (
      Boolean(input.riskHints?.approvalRequired)
      || signals.mutation
      || signals.automation
      || signals.network
      || signals.sensitiveDomain
    ) {
      return 'attention';
    }
    return 'safe';
  }

  private inferSideEffect(signals: UniversalIntentSignalSnapshot): UniversalIntentSideEffect {
    if (signals.destructive) {
      return 'destructive';
    }
    if (signals.externalSideEffect) {
      return 'external';
    }
    if (signals.shell || signals.automation || signals.operatorRequired) {
      return 'system';
    }
    if (signals.mutation) {
      return 'local_workspace';
    }
    return 'none';
  }

  private inferIntent(signals: UniversalIntentSignalSnapshot): UniversalIntentCategory {
    if (signals.operatorRequired) {
      return 'operator_control';
    }
    if (signals.externalSideEffect) {
      return 'external_side_effect';
    }
    if (signals.automation) {
      return 'automation';
    }
    if (signals.shell) {
      return 'command_execution';
    }
    if (signals.mutation || signals.destructive) {
      return 'workspace_mutation';
    }
    if (signals.network) {
      return 'network_access';
    }
    if (signals.inspection) {
      return 'inspection';
    }
    return 'conversation';
  }

  private inferConfidence(signals: UniversalIntentSignalSnapshot): number {
    if (signals.textEmpty) {
      return RISK_CONFIDENCE.SAFE;
    }
    if (signals.ambiguousTarget) {
      return RISK_CONFIDENCE.MEDIUM;
    }
    if (signals.requestedTools.length > 0 || signals.matchedSignals.length > 0) {
      return RISK_CONFIDENCE.HIGH;
    }
    return RISK_CONFIDENCE.CRITICAL;
  }

  private normalizeText(text: string): string {
    return String(text || '')
      .normalize('NFD')
      .split('')
      .filter((char) => {
        const code = char.charCodeAt(0);
        return code < 0x0300 || code > 0x036f;
      })
      .join('')
      .toLowerCase();
  }

  private normalizeList(values: string[]): string[] {
    return this.unique(values.map((value) => String(value || '').trim()).filter(Boolean));
  }

  private unique(values: string[]): string[] {
    return Array.from(new Set(values));
  }

  private hasAnyTool(tools: string[], candidates: string[]): boolean {
    return tools.some((tool) => candidates.includes(tool));
  }

  private isAmbiguousTarget(text: string): boolean {
    return INTENT_TEXT_POLICY.ambiguousTarget.some((pattern) => pattern.test(text.trim()));
  }

  private looksLikeConcreteTarget(text: string): boolean {
    return (
      text.includes('/')
      || text.includes('\\')
      || CONCRETE_TARGET_EXTENSION_HINTS.some((extension) => text.includes(extension))
    );
  }

  private stripKnownContextPaths(text: string, input: UniversalIntentInput): string {
    const values = [
      input.contextHints?.workspacePath,
      input.contextHints?.workspaceRoot,
      input.contextHints?.targetPath,
    ];
    let output = text;
    for (const value of values) {
      const normalized = this.normalizeText(String(value || ''));
      if (!normalized) {
        continue;
      }
      output = output.split(normalized).join(' ');
      output = output.split(normalized.replace(/\\/g, '/')).join(' ');
      output = output.split(normalized.replace(/\//g, '\\')).join(' ');
    }
    return output.split(' ').filter(Boolean).join(' ').trim();
  }
  private detectTextShell(text: string): boolean {
    return INTENT_TEXT_POLICY.shell.some((pattern) => pattern.test(text));
  }

  private detectTextExternalSideEffect(text: string): boolean {
    return INTENT_TEXT_POLICY.externalSideEffect.some((pattern) => pattern.test(text));
  }

  private detectTextMutation(text: string): boolean {
    return INTENT_TEXT_POLICY.mutation.some((pattern) => pattern.test(text));
  }

  private detectTextDestructive(text: string): boolean {
    return INTENT_TEXT_POLICY.destructive.some((pattern) => pattern.test(text));
  }

  private detectTextOperatorRequired(text: string): boolean {
    return INTENT_TEXT_POLICY.operatorRequired.some((pattern) => pattern.test(text));
  }

  private pushSignal(signals: string[], signal: string, enabled: boolean): void {
    if (enabled) {
      signals.push(signal);
    }
  }
}

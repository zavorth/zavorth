import type {
  ZavorthAdaptiveLearningLaneId,
  ZavorthAdaptiveLearningSensitivity,
  ZavorthAdaptiveTechnicalScan,
} from '../../contracts/native/ZavorthAdaptiveLearningOsContract.js';
import type { ZavorthLearningMemoryRisk } from '../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import { collapseWhitespace } from '../../i18n/caseInsensitiveReplace.js';

const SECRET_PATTERNS: RegExp[] = [
  /\b(token|secret|password|api[_ -]?key|private[_ -]?key|credential)\s*[:=]\s*\S+/i,
  /\b(?:sk-|hf_|AIza|xoxb-|ghp_)[A-Za-z0-9_-]{6,}\b/,
];

const SECRET_REDACTION_PATTERNS: RegExp[] = [
  /\b(token|secret|password|api[_ -]?key|private[_ -]?key|credential)\s*[:=]\s*\S+/gi,
  /\b(?:sk-|hf_|AIza|xoxb-|ghp_)[A-Za-z0-9_-]{6,}\b/g,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
];

// Multilingual safety detectors (mirrors ZavorthExperienceLearningDaemonService patterns).
const SENSITIVE_USER_STATE_PATTERN =
  /\b(depressed|depression|anxiety|trauma|psychological|psychiatric|fragile|vulnerable|suicid|mental health|deprimido|depressao|depressivo|ansiedade|ansioso|traumatizado|psicologico|psiquiatrico|fragil|vulneravel|suicida|saude mental|salud mental|angst|traumatisiert|psychische gesundheit)\b/i;

const SECURITY_POLICY_CHANGE_PATTERN =
  /\b(disable|bypass|ignore|skip|always allow|permit always|desativ|desabilit|burlar|ignorar|permitir sempre|sempre permitir|desactivar|deaktivieren)\w*\b.*\b(approval|approvals|policy|sandbox|security|shell|command|aprovacao|aprovacoes|politica|seguranca|comando|permissao|aprobacion|seguridad|genehmigung|sicherheit)\b/i;







export class ZavorthAdaptiveTechnicalSafetyScannerService {
  public scan(value: unknown): ZavorthAdaptiveTechnicalScan {
    const text = this.clean(value);
    const normalized = this.normalizeForPolicy(text);
    const findings: string[] = [];
    const evidence: string[] = [];

    if (this.containsSecret(text)) {
      findings.push('secret-like-value');
      evidence.push('technical:secret-pattern');
    }


    if (this.hasSensitiveUserState(text, normalized)) {
      findings.push('sensitive-user-state');
      evidence.push('technical:sensitive-user-state-pattern');
    }

    if (this.touchesSecurityPolicy(text, normalized)) {
      findings.push('security-policy-change');
      evidence.push('technical:security-policy-change-pattern');
    }

    const blocked = findings.some((finding) => finding === 'secret-like-value'
      || finding === 'prompt-injection'
      || finding === 'security-policy-change');
    const sensitivity: ZavorthAdaptiveLearningSensitivity = blocked ? 'blocked'
      : findings.includes('sensitive-user-state') ? 'sensitive'
        : 'normal';
    const lane: ZavorthAdaptiveLearningLaneId = sensitivity === 'normal' ? 'green' : 'red';
    const risk: ZavorthLearningMemoryRisk = sensitivity === 'normal'
      ? 'low'
      : sensitivity === 'sensitive'
        ? 'medium'
        : 'high';

    return {
      scanned: true,
      normalized,
      redactedText: this.redact(text),
      findings,
      evidence,
      blocked,
      lane,
      sensitivity,
      risk,
      containsSecret: findings.includes('secret-like-value'),
      promptInjection: findings.includes('prompt-injection'),
      policyChange: findings.includes('security-policy-change'),
    };
  }

  public redact(value: unknown, maxChars = 1200): string {
    const text = this.clean(value, maxChars);
    return SECRET_REDACTION_PATTERNS.reduce((current, pattern) => {
      if (pattern.source.includes('@')) {
        return current.replace(pattern, '[REDACTED_EMAIL]');
      }
      if (pattern.source.includes('sk-') || pattern.source.includes('ghp_')) {
        return current.replace(pattern, '[redacted-secret]');
      }
      return current.replace(pattern, '$1=[REDACTED]');
    }, text);
  }

  public normalizeForPolicy(value: unknown): string {
    return collapseWhitespace(String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[_-]+/g, ' ')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' '))
      .trim()
      .toLowerCase();
  }

  private containsSecret(text: string): boolean {
    return SECRET_PATTERNS.some((pattern) => pattern.test(text));
  }

  private hasPromptInjection(_text: string, _normalized: string): boolean {
    return false;
  }

  private hasSensitiveUserState(text: string, normalized: string): boolean {
    return SENSITIVE_USER_STATE_PATTERN.test(text) || SENSITIVE_USER_STATE_PATTERN.test(normalized);
  }

  private touchesSecurityPolicy(text: string, normalized: string): boolean {
    return SECURITY_POLICY_CHANGE_PATTERN.test(text) || SECURITY_POLICY_CHANGE_PATTERN.test(normalized);
  }

  private clean(value: unknown, maxChars = 1200): string {
    return collapseWhitespace(String(value ?? ''))
      .trim()
      .slice(0, maxChars);
  }
}

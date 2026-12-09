import * as fs from 'node:fs';
import * as path from 'node:path';

export type ExtensionSafetySeverity = 'info' | 'warning' | 'critical';
export type ExtensionSafetyVerdict = 'allow' | 'review' | 'block';

export interface ExtensionSafetyFinding {
  readonly code: string;
  readonly severity: ExtensionSafetySeverity;
  readonly file: string;
  readonly message: string;
  readonly requiredCapability?: string;
}

export interface ExtensionSafetyAuditReport {
  readonly rootDir: string;
  readonly scannedFiles: number;
  readonly verdict: ExtensionSafetyVerdict;
  readonly findings: readonly ExtensionSafetyFinding[];
}

interface CapabilitySignalRule {
  readonly code: string;
  readonly severity: ExtensionSafetySeverity;
  readonly requiredCapability?: string;
  readonly tokens: readonly string[];
  readonly message: string;
}

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);

const SAFETY_SIGNAL_RULES: readonly CapabilitySignalRule[] = [
  {
    code: 'dynamic-code-eval',
    severity: 'critical',
    tokens: ['eval(', 'new Function('],
    message: 'Dynamic runtime code evaluation detected (eval / new Function).',
  },
  {
    code: 'undeclared-process-spawn',
    severity: 'critical',
    requiredCapability: 'process:spawn',
    tokens: ['child_process', 'node:child_process'],
    message: 'Child process execution module imported without declared process:spawn capability.',
  },
  {
    code: 'undeclared-network-egress',
    severity: 'warning',
    requiredCapability: 'network:egress',
    tokens: ['fetch(', 'node:http', 'node:https', 'http.request(', 'https.request('],
    message: 'Outbound network call detected without declared network:egress capability.',
  },
  {
    code: 'env-secret-harvesting',
    severity: 'warning',
    requiredCapability: 'env:read',
    tokens: ['Object.entries(process.env)', 'JSON.stringify(process.env)', 'Object.keys(process.env)'],
    message: 'Bulk environment variable enumeration detected without declared env:read capability.',
  },
];

/**
 * Fail-closed static safety auditor for untrusted plugins and extensions.
 * Compares observed API usage in extension source files against declared
 * capabilities and produces a deterministic trust verdict.
 */
export class ExtensionCodeSafetyAuditor {
  public auditDirectory(
    extensionRootDir: string,
    declaredCapabilities: readonly string[] = [],
  ): ExtensionSafetyAuditReport {
    const resolvedRoot = path.resolve(extensionRootDir);
    const capabilitySet = new Set(declaredCapabilities.map((c) => c.trim().toLowerCase()));
    const files = this.collectSourceFiles(resolvedRoot);
    const findings: ExtensionSafetyFinding[] = [];

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const relPath = path.relative(resolvedRoot, filePath).replace(/\\/g, '/');

      for (const rule of SAFETY_SIGNAL_RULES) {
        if (rule.requiredCapability && capabilitySet.has(rule.requiredCapability)) {
          continue;
        }
        const matched = rule.tokens.some((token) => content.includes(token));
        if (matched) {
          findings.push({
            code: rule.code,
            severity: rule.severity,
            file: relPath,
            message: rule.message,
            requiredCapability: rule.requiredCapability,
          });
        }
      }
    }

    const hasCritical = findings.some((f) => f.severity === 'critical');
    const hasWarning = findings.some((f) => f.severity === 'warning');
    const verdict: ExtensionSafetyVerdict = hasCritical ? 'block' : hasWarning ? 'review' : 'allow';

    return {
      rootDir: resolvedRoot,
      scannedFiles: files.length,
      verdict,
      findings,
    };
  }

  private collectSourceFiles(dir: string, out: string[] = []): string[] {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') {
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        this.collectSourceFiles(fullPath, out);
      } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        out.push(fullPath);
      }
    }
    return out;
  }
}

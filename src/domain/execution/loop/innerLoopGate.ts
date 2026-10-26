import ts from 'typescript';
import { GovernanceMetricsLedger, sharedGovernanceMetrics } from '../../../domain/observability/governanceMetrics.js';
import { resolvePolicyBundle } from '../../../domain/governance/policy/policyBundle.js';

export type FastRejectVerdict = {
  rejected: boolean;
  rule: string;
  reasons: string[];
  suggestion: string;
};

export type InnerLoopGateOptions = {
  maxContentBytes?: number;
  maxReportedErrors?: number;
  metrics?: GovernanceMetricsLedger | null;
};

const FULL_FILE_WRITERS: ReadonlySet<string> = new Set(['create_file', 'workspace.write']);

const PATH_KEYS: ReadonlyArray<string> = ['filepath', 'filePath', 'path', 'target'];
const CONTENT_KEYS: ReadonlyArray<string> = ['content', 'text', 'data', 'body'];

const SCRIPT_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

function readStringField(args: Record<string, unknown>, keys: ReadonlyArray<string>): string | null {
  for (const key of keys) {
    const value = args[key];
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }
  return null;
}

function extensionOf(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const dot = normalized.lastIndexOf('.');
  if (dot < 0) return '';
  const slash = normalized.lastIndexOf('/');
  return dot > slash ? normalized.slice(dot) : '';
}

function checkJson(content: string): string[] {
  try {
    JSON.parse(content);
    return [];
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return [`Invalid JSON: ${message}`];
  }
}

function checkScript(filePath: string, content: string, maxErrors: number): string[] {
  let outcome: ts.TranspileOutput;
  try {
    outcome = ts.transpileModule(content, {
      compilerOptions: {
        allowJs: true,
        checkJs: false,
        target: ts.ScriptTarget.Latest,
        jsx: ts.JsxEmit.Preserve,
      },
      reportDiagnostics: true,
      fileName: filePath,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return [`Could not parse ${filePath}: ${message}`];
  }
  const errors = (outcome.diagnostics || []).filter(
    (diagnostic: ts.Diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  );
  return errors.slice(0, maxErrors).map((diagnostic: ts.Diagnostic) => {
    const file = diagnostic.file;
    const position = file && typeof diagnostic.start === 'number'
      ? file.getLineAndCharacterOfPosition(diagnostic.start)
      : null;
    const location = position ? `${position.line + 1}:${position.character + 1}` : 'unknown';
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
    return `${filePath}(${location}): TS${diagnostic.code}: ${message}`;
  });
}

/**
 * Inner-loop fast reject. Catches malformed full-file writes locally before
 * they consume a model round, a security review, or disk I/O. Fail-open by
 * design: unknown tools, fragments, and oversized payloads always pass.
 */
export class InnerLoopGate {
  private readonly maxContentBytes: number;
  private readonly maxReportedErrors: number;
  private readonly metrics: GovernanceMetricsLedger;

  constructor(options: InnerLoopGateOptions = {}) {
    const bundle = resolvePolicyBundle().innerLoop;
    const maxBytes = Number(options.maxContentBytes ?? bundle.maxContentBytes);
    this.maxContentBytes = Number.isFinite(maxBytes) && maxBytes > 0
      ? Math.min(4 * 1024 * 1024, Math.floor(maxBytes))
      : 512 * 1024;
    const maxErrors = Number(options.maxReportedErrors ?? bundle.maxReportedErrors);
    this.maxReportedErrors = Number.isFinite(maxErrors) && maxErrors > 0
      ? Math.min(10, Math.floor(maxErrors))
      : 3;
    this.metrics = options.metrics || sharedGovernanceMetrics();
  }

  public fastReject(toolName: string, args: Record<string, unknown>): FastRejectVerdict | null {
    try {
      const verdict = this.evaluate(toolName, args);
      if (verdict) {
        this.metrics.recordFastReject();
      }
      return verdict;
    } catch {
      return null;
    }
  }

  private evaluate(toolName: string, args: Record<string, unknown>): FastRejectVerdict | null {
    if (!FULL_FILE_WRITERS.has(String(toolName || '').toLowerCase())) {
      return null;
    }
    const filePath = readStringField(args, PATH_KEYS);
    const content = readStringField(args, CONTENT_KEYS);
    if (!filePath || content === null) {
      return null;
    }
    if (Buffer.byteLength(content, 'utf8') > this.maxContentBytes) {
      return null;
    }
    const extension = extensionOf(filePath);
    const errors = extension === '.json'
      ? checkJson(content)
      : SCRIPT_EXTENSIONS.has(extension)
        ? checkScript(filePath, content, this.maxReportedErrors)
        : null;
    if (!errors || errors.length === 0) {
      return null;
    }
    return {
      rejected: true,
      rule: 'inner-loop/syntax-reject',
      reasons: errors,
      suggestion: 'Fix the syntax errors above and retry with the corrected full content. Do not retry unchanged.',
    };
  }
}

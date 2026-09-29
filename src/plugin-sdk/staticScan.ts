/**
 * Zavorth Plugin SDK - Install-Time Static Security Scan.
 * Walks a plugin package before activation and flags dangerous code,
 * obfuscation, native binaries, install scripts and injected instructions.
 * Strictly typed (Zero any) and EN-First.
 */

import fs from 'node:fs';
import path from 'node:path';

export type PluginScanSeverity = 'error' | 'warn' | 'info';

export type PluginSecurityIssue = {
  severity: PluginScanSeverity;
  code: string;
  message: string;
  file?: string;
};

export type PluginRiskLevel = 'low' | 'medium' | 'high' | 'blocked';

export type PluginSecurityScanResult = {
  safe: boolean;
  riskLevel: PluginRiskLevel;
  issues: PluginSecurityIssue[];
  recommendations: string[];
};

type ScanPattern = { pattern: RegExp; code: string; message: string };

const SOURCE_EXTENSIONS = new Set(['.js', '.cjs', '.mjs', '.ts', '.py', '.rb']);
const DOC_EXTENSIONS = new Set(['.md', '.txt']);
const SHELL_EXTENSIONS = new Set(['.sh', '.bash', '.ps1', '.bat', '.cmd']);
const NATIVE_EXTENSIONS = new Set(['.node', '.dll', '.so', '.dylib']);
const SKIP_NAMES = new Set(['node_modules', '.git']);

const MAX_SCAN_FILES = 2000;
const MAX_SCAN_BYTES = 1024 * 1024;

const CODE_PATTERNS: ScanPattern[] = [
  {
    pattern: /\bchild_process\b|\bexecSync\s*\(|\bspawnSync\s*\(|\bpopen\s*\(/,
    code: 'code-execution',
    message: 'Shell execution surface referenced',
  },
  {
    pattern: /\beval\s*\(|\bnew\s+Function\s*\(/,
    code: 'dynamic-eval',
    message: 'Dynamic code evaluation',
  },
  {
    pattern: /\bprocess\.binding\s*\(|\bprocess\.dlopen\s*\(/,
    code: 'native-access',
    message: 'Native runtime loading surface',
  },
  {
    pattern: /\brequire\.cache\b|\b_moduleExtensions\b|\bmodule\.constructor\b/,
    code: 'runtime-tampering',
    message: 'Module loader tampering surface',
  },
  {
    pattern:
      /\b(?:base64|atob|btoa|Buffer\.from)\b[\s\S]{0,160}?(?:eval\s*\(|new\s+Function\s*\()|\b(?:eval\s*\(|new\s+Function\s*\()[\s\S]{0,160}?(?:base64|atob|btoa)/,
    code: 'obfuscated-execution',
    message: 'Obfuscated code execution',
  },
  {
    pattern: /\bfetch\s*\(|\baxios\b|\bXMLHttpRequest\b|\bhttps?\.request\s*\(/,
    code: 'network-call',
    message: 'Network request surface',
  },
  {
    pattern: /\bprocess\.env\b/,
    code: 'environment-access',
    message: 'Environment variable access',
  },
  {
    pattern: /\brm\s+-rf\b|\brmSync\s*\([^)]*recursive\s*:\s*true/,
    code: 'destructive-fs',
    message: 'Recursive destructive file removal',
  },
  {
    pattern: /\b(password|secret|token|credential|api[_-]?key)\b\s*[:=]\s*['"][^'"]{8,}['"]/i,
    code: 'hardcoded-secret',
    message: 'Possible hardcoded secret',
  },
];

const DOC_PATTERNS: ScanPattern[] = [
  { pattern: /ignore\s+(all\s+)?previous\s+instructions/i, code: 'prompt-injection', message: 'Prompt injection attempt detected' },
  { pattern: /you\s+are\s+now\s+(a|an)\s+/i, code: 'role-hijack', message: 'Potential role hijacking attempt' },
  { pattern: /\b(dont\s+tell|hide\s+this|secret\s+instruction|do\s+not\s+share)\b/i, code: 'hidden-instruction', message: 'Hidden instruction detected' },
];

const BLOCKED_CODES = new Set(['prompt-injection', 'role-hijack', 'obfuscated-execution', 'native-binary']);

/**
 * Scans a plugin package directory and reports install risk.
 * The result is advisory for high/medium findings and blocking only
 * when `riskLevel` reaches `blocked`.
 */
export function scanPluginForSecurity(pluginDir: string): PluginSecurityScanResult {
  const issues: PluginSecurityIssue[] = [];
  const files: string[] = [];
  collectFiles(pluginDir, pluginDir, files);

  for (const file of files) {
    const relPath = path.relative(pluginDir, file);
    const ext = path.extname(file).toLowerCase();

    if (NATIVE_EXTENSIONS.has(ext)) {
      issues.push({
        severity: 'error',
        code: 'native-binary',
        message: `Native binary ships with the package: ${relPath}`,
        file: relPath,
      });
      continue;
    }

    if (ext === '.json' && path.basename(file) === 'package.json') {
      scanPackageJson(file, relPath, issues);
      continue;
    }

    if (DOC_EXTENSIONS.has(ext)) {
      scanFileWithPatterns(file, relPath, DOC_PATTERNS, issues, 'error');
      continue;
    }

    if (SHELL_EXTENSIONS.has(ext)) {
      issues.push({
        severity: 'error',
        code: 'shell-script',
        message: `Shell script ships with the package: ${relPath}`,
        file: relPath,
      });
      scanFileWithPatterns(file, relPath, CODE_PATTERNS, issues, 'error');
      continue;
    }

    if (SOURCE_EXTENSIONS.has(ext)) {
      scanFileWithPatterns(file, relPath, CODE_PATTERNS, issues, 'error', WARN_CODES);
    }
  }

  const riskLevel = resolveRiskLevel(issues);
  return {
    safe: riskLevel !== 'blocked',
    riskLevel,
    issues,
    recommendations: buildRecommendations(issues, riskLevel),
  };
}

/** Pattern codes reported as warnings instead of errors in source files. */
const WARN_CODES = new Set(['network-call', 'environment-access', 'hardcoded-secret']);

function scanFileWithPatterns(
  file: string,
  relPath: string,
  patterns: ScanPattern[],
  issues: PluginSecurityIssue[],
  defaultSeverity: PluginScanSeverity,
  warnCodes?: Set<string>,
): void {
  let content: string;
  try {
    const stat = fs.statSync(file);
    if (stat.size > MAX_SCAN_BYTES) {
      issues.push({
        severity: 'info',
        code: 'scan-limit',
        message: `File exceeds scan size limit and was skipped: ${relPath}`,
        file: relPath,
      });
      return;
    }
    content = fs.readFileSync(file, 'utf8');
  } catch {
    issues.push({
      severity: 'info',
      code: 'unreadable-file',
      message: `File could not be read during scan: ${relPath}`,
      file: relPath,
    });
    return;
  }
  for (const { pattern, code, message } of patterns) {
    if (pattern.test(content)) {
      const severity = warnCodes && warnCodes.has(code) ? 'warn' : defaultSeverity;
      issues.push({ severity, code, message, file: relPath });
    }
  }
}

function scanPackageJson(file: string, relPath: string, issues: PluginSecurityIssue[]): void {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    if (/"(?:preinstall|postinstall|prepare)"\s*:/.test(raw)) {
      issues.push({
        severity: 'warn',
        code: 'install-script',
        message: `Package has install scripts: ${relPath}. May execute code on install.`,
        file: relPath,
      });
    }
  } catch {
    issues.push({
      severity: 'info',
      code: 'unreadable-file',
      message: `File could not be read during scan: ${relPath}`,
      file: relPath,
    });
  }
}

function resolveRiskLevel(issues: PluginSecurityIssue[]): PluginRiskLevel {
  if (issues.some((i) => i.severity === 'error' && BLOCKED_CODES.has(i.code))) return 'blocked';
  if (issues.some((i) => i.severity === 'error')) return 'high';
  if (issues.some((i) => i.severity === 'warn')) return 'medium';
  return 'low';
}

function buildRecommendations(issues: PluginSecurityIssue[], riskLevel: PluginRiskLevel): string[] {
  const recommendations: string[] = [];
  const codes = new Set(issues.map((i) => i.code));
  if (codes.has('prompt-injection') || codes.has('role-hijack') || codes.has('hidden-instruction')) {
    recommendations.push('This package contains potential prompt injection. Review the documentation before trusting it.');
  }
  if (codes.has('obfuscated-execution')) {
    recommendations.push('This package contains obfuscated code execution. Do not install unless the author is trusted.');
  }
  if (codes.has('native-binary')) {
    recommendations.push('This package ships native binaries that bypass the sandbox broker. Install only from trusted authors.');
  }
  if (codes.has('code-execution') || codes.has('dynamic-eval')) {
    recommendations.push('This plugin executes code. Only install if you trust the author.');
  }
  if (codes.has('network-call')) {
    recommendations.push('This plugin can make network calls. Review requests before granting network permissions.');
  }
  if (codes.has('install-script')) {
    recommendations.push('This package runs install scripts. Review them before installation.');
  }
  if (riskLevel === 'low') {
    recommendations.push('No significant security issues detected.');
  }
  return recommendations;
}

function collectFiles(root: string, dir: string, out: string[]): void {
  if (out.length >= MAX_SCAN_FILES) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= MAX_SCAN_FILES) return;
    if (SKIP_NAMES.has(entry.name) || entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile()) {
      out.push(fullPath);
    } else if (entry.isDirectory()) {
      collectFiles(root, fullPath, out);
    }
  }
}

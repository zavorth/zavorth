import type { ExecutionIsolation, ExecutionRequest } from '../../../../contracts/runtime/ExecutionContract.js';
import type { SandboxLanguage, SandboxSecurityLevel } from './ISandboxRuntime.js';
import { collapseWhitespace } from '../../../../i18n/caseInsensitiveReplace.js';


const JAVASCRIPT_COMMAND_PATTERNS = [
  /\bnpm\b/i,
  /\bpnpm\b/i,
  /\byarn\b/i,
  /\bnode\b/i,
  /\bjest\b/i,
  /\bvitest\b/i,
];

const PYTHON_COMMAND_PATTERNS = [
  /\bpython(?:3)?\b/i,
  /\bpytest\b/i,
  /\bpip(?:3)?\b/i,
];

/**
 * Code patterns indicating medium risk (container/gVisor).
 * Network operations, package installation, system manipulation.
 */
const SENSITIVE_CODE_PATTERNS = [
  /\brm\s+-rf\b/i,
  /\bdel\s+\/[sqf]+\b/i,
  /\bformat\s+[a-z]:\b/i,
  /\bcurl\b/i,
  /\bwget\b/i,
  /\binvoke-webrequest\b/i,
  /\bnpm\s+install\b/i,
  /\bpnpm\s+install\b/i,
  /\bpip\s+install\b/i,
  /\bapt(-get)?\s+install\b/i,
  /\bdocker\b/i,
];

/**
 * Code patterns indicating CRITICAL risk (microvm/Firecracker).
 * Kernel access, process manipulation, raw network, exploit-like.
 */
const HIGH_RISK_CODE_PATTERNS = [
  // Direct access to devices and kernel
  /\/dev\/(mem|kmem|sda|vda|null|zero|random)/i,
  /\bmodprobe\b/i,
  /\binsmod\b/i,
  /\brmmod\b/i,
  /\bmount\b/i,
  /\bumount\b/i,
  /\bchroot\b/i,
  /\bnsenter\b/i,
  /\bunshare\b/i,

  // Raw network and sniffing
  /\btcpdump\b/i,
  /\bnmap\b/i,
  /\bnetcat\b/i,
  /\bnc\s+-/i,
  /\bsocat\b/i,
  /\biptables\b/i,
  /\bip6tables\b/i,

  // Privilege escalation
  /\bsudo\b/i,
  /\bsu\s+-/i,
  /\bchmod\s+[0-7]*s/i,
  /\bsetuid\b/i,
  /\bsetgid\b/i,
  /\bcapsh\b/i,

  // Compilation and injection (potential exploit)
  /\bgcc\b/i,
  /\bg\+\+\b/i,
  /\bmake\b/i,
  /\bld\b/i,
  /\bas\b\s/i,

  // CryptoMining indicators
  /\bxmrig\b/i,
  /\bcpuminer\b/i,
  /stratum\+tcp/i,

  // Execution of unknown binaries
  /\bchmod\s+\+x\b/i,
  /\.\/[a-z]/i,

  // Fork bombs and denial of service
  /:\(\)\s*\{/,
  /\bfork\b/i,
  /\bwhile\s+true\b/i,
  /\bfor\s*\(\s*;\s*;\s*\)/,

  // Python-specific high-risk
  /\bos\.system\b/,
  /\bsubprocess\.Popen\b/,
  /\bctypes\b/,
  /\b__import__\b/,
  /\beval\s*\(/,
  /\bexec\s*\(/,
  /\bimport\s+socket\b/,
  /\bimport\s+paramiko\b/,

  // JS-specific high-risk
  /\bchild_process\b/,
  /\brequire\(\s*['"]fs['"]\s*\)/,
  /\bprocess\.env\b/,
  /\bprocess\.exit\b/,

  // Anti-obfuscation and evasion patterns
  /\\[xX][0-9a-fA-F]{2}/, // Hex escape sequences
  /\\u[0-9a-fA-F]{4}/, // Unicode escape sequences
  /\bBuffer\.from\b.*\bbase64\b/i, // JS base64 decode
  /\bb64decode\b/i, // Python base64 decode
  /\bgetattr\b/i, // Python getattr reflection
  /\bglobals\s*\(\)/i, // Python globals() reflection
  /\blocals\s*\(\)/i, // Python locals() reflection
  /\b(eval|exec|require)\s*\(\s*[^)]*['"]\s*\+\s*['"]/i, // String concatenation inside eval/exec/require
  /\batob\s*\(/i, // JS base64 decode (atob)
  /\bbtoa\s*\(/i, // JS base64 encode (btoa)
  /\bString\.fromCharCode\s*\(/i, // Dynamic string construction from char codes
  /\bprocess\.binding\s*\(/i, // Node.js internal C++ binding access
  /\bimport\.meta\b/i, // ESM import.meta (potential URL/resolve bypass)
];

export type CodeSandboxPolicy = {
  securityLevel: SandboxSecurityLevel;
  reason: string;
  /**
   * Operator authorization to degrade microvm isolation to a container when
   * the Firecracker driver is unavailable. Security decision: absent or false
   * fails closed and the downgrade is blocked. Governed by
   * ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK=true.
   */
  allowFallback?: boolean;
};

export class SandboxPolicyService {
  private canUseLocalJail(): boolean {
    return process.env.ZAVORTH_ALLOW_LOCAL_JAIL_SANDBOX === 'true';
  }

  private canAllowIsolationFallback(): boolean {
    return process.env.ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK === 'true';
  }

  /**
   * Resolve a sandbox policy with 3 security levels:
   *
   *   1. local-jail   - Lightweight experiments, trusted code, no network
   *   2. container    - Sensitive code running in Docker + gVisor
   *   3. microvm      - High-risk or untrusted code in a Firecracker MicroVM
   *
   * The preferredLevel parameter can enforce any level, but never downgrades
   * security when code is detected as dangerous.
   */
  public resolveCodeExecutionPolicy(
    language: SandboxLanguage,
    code: string,
    preferredLevel: 'auto' | 'local-jail' | 'wasm' | 'container' | 'microvm' = 'auto',
    options: { allowTrustedLocalJail?: boolean } = {},
  ): CodeSandboxPolicy {
    // If the user explicitly requested microvm, always respect it
    if (preferredLevel === 'microvm') {
      return {
        securityLevel: 'microvm',
        reason: 'MicroVM Firecracker explicitly requested',
        allowFallback: this.canAllowIsolationFallback(),
      };
    }

    // High-risk code detection -> ALWAYS goes to microvm
    // Even if the user requested container or local-jail.
    const highRiskMatch = HIGH_RISK_CODE_PATTERNS.find((pattern) => pattern.test(code));
    if (highRiskMatch) {
      return {
        securityLevel: 'microvm',
        reason: `Code with high-risk pattern detected (${highRiskMatch.source}). Maximum isolation via MicroVM.`,
        allowFallback: this.canAllowIsolationFallback(),
      };
    }

    // If the user explicitly requested container
    if (preferredLevel === 'container') {
      return {
        securityLevel: 'container',
        reason: 'container explicitly requested',
      };
    }

    if (language === 'wasm') {
      return {
        securityLevel: 'wasm',
        reason: preferredLevel === 'wasm'
          ? 'Wasm module explicitly requested'
          : 'Literal and controlled WebAssembly module',
      };
    }

    // Shell scripts always go to container at minimum
    if (language === 'shell') {
      return {
        securityLevel: 'container',
        reason: 'Shell scripts require strong sandbox by default',
      };
    }

    // Sensitive code detection -> container (gVisor)
    if (SENSITIVE_CODE_PATTERNS.some((pattern) => pattern.test(code))) {
      return {
        securityLevel: 'container',
        reason: 'Code with sensitive or network commands',
      };
    }

    // Regex is only a scheduling heuristic, never a security barrier.
    // If the code was not recognized as dangerous, it still remains in
    // container by default. local-jail requires explicit operational opt-in.
    if (preferredLevel === 'local-jail' && (this.canUseLocalJail() || options.allowTrustedLocalJail === true)) {
      return {
        securityLevel: 'local-jail',
        reason: options.allowTrustedLocalJail === true ? 'local jail approved by a governed low-risk envelope'
          : 'local-jail explicitly requested and enabled by trusted local policy',
      };
    }

    return {
      securityLevel: 'container',
      reason: 'dynamic code without known risk still requires a container; pattern checks are not a security boundary',
    };
  }

  /**
   * Reads the producer-declared isolation envelope from the request metadata.
   * Metadata is an untyped record, so the shape is validated before use.
   */
  private readDeclaredIsolation(request: ExecutionRequest): ExecutionIsolation | null {
    const raw = request.metadata?.isolation;
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const candidate = raw as ExecutionIsolation;
    const requirement = candidate.requirement;
    if (
      requirement !== 'microvm' &&
      requirement !== 'container' &&
      requirement !== 'none'
    ) {
      return null;
    }
    return {
      requirement,
      basis: typeof candidate.basis === 'string' ? candidate.basis : undefined,
    };
  }

  private isLocalExecutor(executor: string): boolean {
    return executor === 'local' || executor === 'local_executor';
  }

  /**
   * Resolves the isolation tier an ExecutionRequest requires.
   *
   * Isolation is a harness/execution-tools concern: it protects the host when
   * Zavorth runs arbitrary code. It is deliberately NOT derived from the
   * transport surface (chat channel, web, api) that delivered the request —
   * a chat channel must never impose an isolation requirement.
   *
   * Fails closed: an undeterminable requirement resolves to `container`, never
   * to `null` (no isolation). `null` requires every instruction to be strictly
   * safe and a local executor.
   */
  public resolveIsolationForExecution(request: ExecutionRequest): {
    level: 'microvm' | 'container' | null;
    reason: string;
  } {
    const metadata = request.metadata;

    // Untrusted content and unsupervised autonomous execution always demand
    // maximum isolation, whatever the producer declared.
    if (metadata?.untrustedContent === true) {
      return { level: 'microvm', reason: 'execution carries untrusted content' };
    }
    if (metadata?.godModeAutonomous === true) {
      return { level: 'microvm', reason: 'autonomous execution without human supervision' };
    }

    const declared = this.readDeclaredIsolation(request);
    if (declared?.requirement === 'microvm') {
      return {
        level: 'microvm',
        reason: `producer declared microvm isolation${declared.basis ? ` (${declared.basis})` : ''}`,
      };
    }
    if (declared?.requirement === 'container') {
      return {
        level: 'container',
        reason: `producer declared container isolation${declared.basis ? ` (${declared.basis})` : ''}`,
      };
    }
    // `none` is a scheduling hint, never a security barrier: fall through to
    // the content checks below instead of trusting it.

    // High-risk command content always demands maximum isolation.
    if (request.instructions.some((instruction) =>
      HIGH_RISK_CODE_PATTERNS.some((pattern) => pattern.test(instruction)),
    )) {
      return { level: 'microvm', reason: 'instructions match high-risk execution patterns' };
    }

    // Explicit harness escalation.
    if (metadata?.sandboxRequired === true) {
      return { level: 'container', reason: 'execution is marked as requiring a sandbox' };
    }

    // Local isolation tiers do not apply to remote executors.
    if (!this.isLocalExecutor(request.executor)) {
      return {
        level: null,
        reason: 'execution is delegated to a remote executor; local isolation tiers do not apply',
      };
    }

    // Fail closed on dynamic code: anything not positively proven strictly
    // safe stays in a container. Pattern checks are not a security boundary.
    const allStrictlySafe = request.instructions.every((instruction) =>
      this.isStrictlySafeCommand(instruction),
    );
    if (allStrictlySafe) {
      return { level: null, reason: 'all instructions are strictly safe read-only commands' };
    }

    return {
      level: 'container',
      reason: 'dynamic code without known risk still requires a container; pattern checks are not a security boundary',
    };
  }

  /**
   * Determines whether an ExecutionRequest requires a container or MicroVM.
   */
  public requiresContainerForExecution(request: ExecutionRequest): boolean {
    return this.resolveIsolationForExecution(request).level === 'container';
  }

  private isStrictlySafeCommand(command: string): boolean {
    const normalized = collapseWhitespace(String(command || '').trim());
    if (!normalized) {
      return false;
    }

    // Only these exact commands (without additional dangerous arguments or injection)
    const SAFE_EXACT_COMMANDS = [
      /^pwd$/i,
      /^whoami$/i,
      /^hostname$/i,
      /^git status$/i,
      /^git diff$/i,
      /^git diff --stat$/i,
      /^node -v$/i,
      /^node --version$/i,
      /^npm -v$/i,
      /^npm --version$/i,
      /^pnpm -v$/i,
      /^pnpm --version$/i,
      /^yarn -v$/i,
      /^yarn --version$/i,
      /^python -v$/i,
      /^python --version$/i,
      /^python3 --version$/i,
      /^py -V$/i,
      /^py --version$/i,
    ];

    if (SAFE_EXACT_COMMANDS.some((regex) => regex.test(normalized))) {
      return true;
    }

    // Permits ls/dir/cd/where/which only with simple, safe arguments
    if (/^(ls|dir|cd|where|which)(?:\s+[^;&|><`$]+)?$/i.test(normalized)) {
      if (/[$-]/.test(normalized) && !/^ls\s+-[a-zA-Z]+$/i.test(normalized) && !/^dir\s+\/[a-zA-Z]+$/i.test(normalized)) {
        if (!/^(ls\s+-[a-zA-Z]+|dir\s+\/[a-zA-Z]+|cd\s+[a-zA-Z0-9_\-./\\]+)$/i.test(normalized)) {
          return false;
        }
      }
      return true;
    }

    return false;
  }

  /**
   * Determines whether an ExecutionRequest needs the MAXIMUM isolation level (MicroVM).
   * Returns true for untrusted content, autonomous God-Mode tasks, or high-risk
   * command content — never because of the transport surface it arrived on.
   */
  public requiresMicrovmForExecution(request: ExecutionRequest): boolean {
    return this.resolveIsolationForExecution(request).level === 'microvm';
  }

  /**
   * Infers the sandbox language from the command.
   */
  public inferExecutionSandboxLanguage(command: string): SandboxLanguage {
    if (JAVASCRIPT_COMMAND_PATTERNS.some((pattern) => pattern.test(command))) {
      return 'javascript';
    }

    if (PYTHON_COMMAND_PATTERNS.some((pattern) => pattern.test(command))) {
      return 'python';
    }

    return 'shell';
  }

  public isPortAllowed(port: number): boolean {
    if (!Number.isInteger(port) || port <= 1024 || port > 65535) {
      return false;
    }
    const blockedPorts = new Set([
      1433, 1521, 2049, 2375, 2376, 3306, 3389, 4369, 5000, 5432, 5900, 6379, 8080, 8443, 9042, 9092, 11211, 27017, 28017,
    ]);
    return !blockedPorts.has(port);
  }

  public validateServePolicy(request: {
    port: number;
    host?: string;
    userApproved?: boolean;
    command?: string;
  }): { allowed: boolean; reason?: string } {
    const host = request.host || '127.0.0.1';
    if (host !== '127.0.0.1' && host !== 'localhost') {
      return {
        allowed: false,
        reason: 'Publish host must be bound to 127.0.0.1 only (binding to 0.0.0.0 or external interface is prohibited).',
      };
    }

    if (!this.isPortAllowed(request.port)) {
      return {
        allowed: false,
        reason: `Port ${request.port} is outside the allowed non-privileged unreserved port range (1025-65535 excluding database and infrastructure ports).`,
      };
    }

    if (request.userApproved !== true) {
      return {
        allowed: false,
        reason: 'Explicit user approval is required to escalate beyond StaticHtmlRuntime to SandboxProcessRuntime.',
      };
    }

    if (request.command) {
      const isHighRisk = HIGH_RISK_CODE_PATTERNS.some((pattern) => pattern.test(request.command!));
      if (isHighRisk) {
        return {
          allowed: false,
          reason: 'Command contains critical high-risk execution patterns rejected by SandboxPolicyService.',
        };
      }
    }

    return { allowed: true };
  }
}

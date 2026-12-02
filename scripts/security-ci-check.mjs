import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const npmCli = process.env.npm_execpath;
const npmCommand = npmCli && existsSync(npmCli) ? process.execPath : process.platform === "win32" ? "npm.cmd" : "npm";
const npmArgs = npmCli && existsSync(npmCli) ? [npmCli] : [];
const bunCommand = process.platform === "win32" ? "bun.exe" : "bun";
const jestCli = resolve(root, "node_modules", "jest", "bin", "jest.js");
const tsxCli = [
  resolve(root, "node_modules", "tsx", "dist", "cli.mjs"),
  resolve(root, "node_modules", "tsx", "dist", "cli.cjs"),
].find((candidate) => existsSync(candidate));
if (!tsxCli) {
  console.error("[security-ci] tsx CLI not found under node_modules/tsx/dist");
  process.exit(1);
}
const securityNodeOptions = mergeNodeOptions(process.env.NODE_OPTIONS, "--max-old-space-size=4096");

const requiredSecurityTests = [
  "tests/security/SupplyChainGuard.test.ts",
  "tests/domain/security/AgentSecurityInventory.test.ts",
  "tests/domain/security/SecurityProfile.test.ts",
  "tests/domain/security/SecurityPolicyBroker.test.ts",
  "tests/domain/security/SecurityPolicyOverlay.test.ts",
  "tests/domain/security/SecurityOperationalPreset.test.ts",
  "tests/domain/security/OperationalSecurityDoctor.test.ts",
  "tests/domain/security/ContinuousSecurityMonitor.test.ts",
  "tests/domain/security/application/HighRiskConfirmationService.test.ts",
  "tests/application/services/SecureStorageService.test.ts",
  "tests/domain/security/application/WebAppSecurityService.test.ts",
  "tests/zavorth-control/api/AuthBoundary.security.test.ts",
  "tests/ai-gateway/zavorthControl/ControlWebSocketTicketWiring.test.ts",
  "tests/domain/ecosystem/tools/RemoteShellTool.test.ts",
  "tests/domain/ecosystem/tools/ToolRegistrySecurityCatalog.test.ts",
  "tests/execution/LocalExecutor.test.ts",
  "tests/execution/ToolExecutor.security-policy.test.ts",
  "tests/domain/governance/infrastructure/sandbox/SandboxPolicyService.test.ts",
  "tests/domain/ecosystem/mcp/AutomaticBrowserTool.test.ts",
  "tests/security/TrustPlaneTextSanitizer.test.ts",
  "tests/domain/security/UntrustedContent.test.ts",
  "tests/domain/security/LlmEgressGuard.test.ts",
  "tests/domain/security/ToolOutputTrust.test.ts",
  "tests/security/PromptInjectionHardening.test.ts",
  "tests/domain/providers/infrastructure/llm/LlmRuntimeService.test.ts",
  "tests/domain/memory/application/context-engine/ContextEngine.test.ts",
  "tests/domain/memory/application/context-engine/EpisodicMemoryBridge.security.test.ts",
  "tests/runtime/agent/SkillSnapshotAssembler.test.ts",
  "tests/domain/security/privacy/PrivacyRedactor.test.ts",
  "tests/privacy/LoggerPrivacy.test.ts",
  "tests/runtime/agent/AgentRunEvidenceStore.privacy.test.ts",
  "tests/agents/ZavorthBridgeExtension.test.ts",
  "tests/application/services/ZavorthBridgePublicTunnelService.test.ts",
];

const auditWorkspaces = [
  { label: "zavorth", cwd: root, required: true },
  { label: "zavorth-agent", cwd: resolve(root, "agent"), required: true },
  { label: "docs-client", cwd: resolve(root, "..", "docs-client"), required: false },
];

function run(label, command, args, options = {}) {
  console.log(`\n[security-ci] ${label}`);
  const useWindowsCmdShim = process.platform === "win32"
    && npmArgs.length === 0
    && command === npmCommand;
  const spawnCommand = useWindowsCmdShim ? process.env.ComSpec || "cmd.exe" : command;
  const spawnArgs = useWindowsCmdShim ? ["/d", "/s", "/c", command, ...args] : args;
  const result = spawnSync(spawnCommand, spawnArgs, {
    cwd: options.cwd ?? root,
    env: {
      ...process.env,
      CI_SECURITY: "1",
      NODE_ENV: process.env.NODE_ENV ?? "test",
      NODE_OPTIONS: securityNodeOptions,
    },
    shell: false,
    stdio: "inherit",
  });

  if (result.error) {
    console.error(`[security-ci] ${label} failed to start: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`[security-ci] ${label} failed with exit code ${result.status}`);
    process.exit(result.status ?? 1);
  }
}

function mergeNodeOptions(current, required) {
  const tokens = String(current || "").split(/\s+/).filter(Boolean);
  return tokens.some((token) => token.startsWith("--max-old-space-size="))
    ? tokens.join(" ")
    : [...tokens, required].join(" ");
}

function assertRequiredSecurityTests() {
  const missing = requiredSecurityTests.filter((testPath) => !existsSync(resolve(root, testPath)));
  if (missing.length > 0) {
    console.error("[security-ci] Missing required security regression tests:");
    for (const testPath of missing) {
      console.error(`- ${testPath}`);
    }
    process.exit(1);
  }
}

function runDependencyAudits() {
  for (const workspace of auditWorkspaces) {
    const packageJson = resolve(workspace.cwd, "package.json");
    const npmLockfile = resolve(workspace.cwd, "package-lock.json");
    const bunLockfile = resolve(workspace.cwd, "bun.lock");
    const hasNpmLockfile = existsSync(npmLockfile);
    const hasBunLockfile = existsSync(bunLockfile);
    if (!existsSync(packageJson) || (!hasNpmLockfile && !hasBunLockfile)) {
      const message = `[security-ci] ${workspace.label}: package.json plus package-lock.json or bun.lock not found`;
      if (workspace.required) {
        console.error(message);
        process.exit(1);
      }
      console.log(`${message}; skipping optional sibling workspace.`);
      continue;
    }

    if (hasBunLockfile && !hasNpmLockfile) {
      run(`${workspace.label} bun audit`, bunCommand, ["audit", "--audit-level=moderate"], {
        cwd: workspace.cwd,
      });
    } else {
      run(`${workspace.label} npm audit`, npmCommand, [...npmArgs, "audit", "--audit-level=moderate"], {
        cwd: workspace.cwd,
      });
    }
  }
}

assertRequiredSecurityTests();
run("secret guard", npmCommand, [...npmArgs, "run", "security:secrets", "--silent"]);
run("supply-chain guard", npmCommand, [...npmArgs, "run", "security:supply-chain", "--silent"]);
runDependencyAudits();
run("continuous security monitor", process.execPath, [
  tsxCli,
  "scripts/security-continuous.ts",
  "--strict",
  "--require-baseline",
]);
run("runtime typecheck", npmCommand, [...npmArgs, "run", "runtime:check", "--silent"]);
run("focused security regression suite", process.execPath, [
  jestCli,
  ...requiredSecurityTests,
  "--runInBand",
]);

console.log("\n[security-ci] All security gates passed.");

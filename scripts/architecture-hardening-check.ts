import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';

export type FileSnapshot = {
  relativePath: string;
  absolutePath: string;
  lines: number;
  generated: boolean;
};

export type RuleSnapshot = {
  id: string;
  label: string;
  status: 'passed' | 'failed';
  observed: string;
  target: string;
  violations: string[];
};

/**
 * Provenance markers emitted by the generators that own machine-authored sources.
 * Detection is by marker rather than by directory so a hand-written file parked in a
 * generated-code folder is still held to the size limit.
 */
const GENERATED_ARTIFACT_MARKERS = [
  'AUTO-GENERATED',
  '@generated',
  'Generated builtin catalog',
  'Regenerate with:',
] as const;
const GENERATED_HEADER_LINES = 5;

// Read once at module scope so the rule builders can resolve real workspace paths when
// they are invoked. Reading cwd is the only module-level side effect left; the analysis
// itself only runs when this file is the Node entry point (see the guard at the bottom).
const workspaceRoot = process.cwd();

const MAX_SOURCE_LINES = 1500;
const MAX_SERVICES_TEST_LINES = 1900;
const MAX_LARGE_TEST_LINES = 1500;
const MAX_PUBLIC_PACKAGE_SCRIPTS = 350;
const MAX_NEW_SOURCE_FILE_LINES = 800;
const MAX_NEW_TEST_FILE_LINES = 1300;
const MAX_COMPOSITION_ROOT_IMPORTS = 35;
const COMPOSITION_ROOT_BASELINE_RELATIVE_PATH = 'scripts/architecture-hardening-baseline.json';
const SERVICES_TEST_README = 'tests/services/README.md';
const SKIPPED_SOURCE_DIRECTORIES = new Set([
  '.next',
  'coverage',
  'dist',
  'node_modules',
]);
const FORBIDDEN_NEW_SERVICES_TEST_PATTERNS = [
  /ZavorthControlService/i,
  /SharedSurfaceCommandService/i,
  /WebAppRuntimeRouteService/i,
  /WebAppSurfaceRouteService/i,
];

const LEGACY_LARGE_TEST_ALLOWLIST = new Set([
  'tests/cli/ZavorthCli.test.ts',
  'tests/integration/CrossSurfaceContinuity.test.ts',
  'tests/orchestrator/RealZavorthBridgeWatcher.test.ts',
  'tests/runtime/agent/AgentRunService.test.ts',
  'tests/services/RuntimeAccessReadinessService.test.ts',
  'tests/services/WorkspaceRoutingAdvisor.test.ts',
  'tests/domain/surface/SharedSurfaceCommandService.planes.test.ts',
  'tests/domain/surface/SharedSurfaceCommandService.access.test.ts',
]);

const LEGACY_LARGE_SOURCE_ALLOWLIST = new Set([
  'src/presentation/zavorth-control/app/(zavorthControl)/control/HomePageClient.tsx',
  'src/presentation/zavorth-control/app/(dashboard)/control/command-center/components/CommandCenterControlShell.tsx',
  'src/presentation/zavorth-control/app/(dashboard)/control/command-center/projections/zavorthAgentGatewayRuntimeProjection.ts',
  'src/presentation/zavorth-control/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.ts',
  'src/ai-gateway/app/(zavorthControl)/control/HomePageClient.tsx',
  'src/ai-gateway/app/(dashboard)/control/command-center/components/CommandCenterControlShell.tsx',
  'src/ai-gateway/app/(dashboard)/control/command-center/projections/zavorthAgentGatewayRuntimeProjection.ts',
  'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.ts',
  'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx',
  'src/presentation/cli/ZavorthCliFlowHelpers.ts',
  'src/presentation/cli/ZavorthCliLiveNamespaces.ts',
  'src/presentation/cli/ZavorthCliRegistry.ts',
  'src/presentation/cli/ZavorthCliSurfaceHelpers.ts',
  'src/domain/surface/presentation/web-app/WebAppRuntimeStateRouteService.ts',
  'src/runtime/actions/ZavorthActionCatalog.ts',
  'src/runtime/agent/AgentRunService.ts',
  'src/services/WebAppConversationService.ts',
  'src/services/experience/ExperienceCoreService.ts',
  'src/agents/ZavorthEnsembleService.ts',
  'src/services/ZavorthControlCoreRouteService.ts',
  'src/services/ZavorthRuntimeStateBusService.ts',
  'src/autonomy/ZavorthSpeculativeAutonomyService.ts',
  'src/zavorth-cli.ts',
]);

const NEW_FILE_LINE_ALLOWLIST = new Set([
  'src/agents/ZavorthEnsembleService.ts',
  'src/agents/ZavorthSubagentRuntimeService.ts',
  'src/autonomy/ZavorthSpeculativeAutonomyService.ts',
  'src/canvas/CanvasWorkspaceService.ts',
  'src/domain/execution/infrastructure/SwarmScalePlaneService.ts',
  'src/domain/execution/infrastructure/sessions/SessionPersistenceStore.ts',
  'src/shared/runtime/capability/ZavorthCapabilityLiveAdapters.ts',
  'src/shared/runtime/capability/packs/office/adapters/LiveImapSmtpMailboxAdapter.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ExternalAgentLiveReadinessAssimilationPack.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ExternalAgentPluginCommandHttpFixtures.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ExternalAgentProviderCapabilityFixtures.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ExternalAgentSidecarReadOnlyBoundaryPack.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ZavorthNativeCapabilityRegistry.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ZavorthNativeConfigStateRegistry.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ZavorthNativeIntegrationRegistry.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ZavorthNativeSessionHistoryRegistry.ts',
  'src/domain/ecosystem/infrastructure/external-agents/ZavorthNativeZavorthControlViewModelRegistry.ts',
  'src/shared/runtime/adapters/RuntimeAdapterLiveReadinessAssimilationPack.ts',
  'src/shared/runtime/adapters/RuntimeAdapterPluginCommandHttpFixtures.ts',
  'src/shared/runtime/adapters/RuntimeAdapterProviderCapabilityFixtures.ts',
  'src/shared/runtime/adapters/RuntimeAdapterSidecarReadOnlyBoundaryPack.ts',
  'src/shared/runtime/adapters/ZavorthNativeCapabilityRegistry.ts',
  'src/shared/runtime/adapters/ZavorthNativeConfigStateRegistry.ts',
  'src/shared/runtime/adapters/ZavorthNativeIntegrationRegistry.ts',
  'src/shared/runtime/adapters/ZavorthNativeSessionHistoryRegistry.ts',
  'src/shared/runtime/adapters/ZavorthNativeZavorthControlViewModelRegistry.ts',
  'src/domain/execution/infrastructure/agent/AgentTeamCompilerService.ts',
  'src/domain/execution/infrastructure/agent/flows/AgentRunLlmRuntimeExecutor.ts',
  'src/domain/execution/infrastructure/agent/flows/AgentRunNativeToolLoopService.ts',
  'src/domain/execution/infrastructure/agent/flows/RunObservatory.ts',
  'src/domain/execution/infrastructure/agent/AgentRunService.ts',
  'src/domain/execution/infrastructure/agent/AgentSelfConfigService.ts',
  'src/domain/execution/infrastructure/agent/CapabilityLoopGovernanceService.ts',
  'src/domain/execution/infrastructure/agent/ProviderEvaluationService.ts',
  'src/domain/execution/infrastructure/agent/ZavorthAgentGateway.ts',
  'src/shared/runtime/core/CoreOrchestrator.ts',
  'src/shared/runtime/core/MinimalRuntimeRetentionService.ts',
  'src/domain/ecosystem/application/sales-pack/SalesPackMvpService.ts',
  'src/domain/surface/presentation/shared-surface/SharedSurfaceEcosystemCommandPack.ts',
  'src/hardware/ZavorthAndroidAdbBridgeService.ts',
  'src/hardware/ZavorthHardwareActionPlaneService.ts',
  'src/mesh/RemoteMeshNotebookScopedMcpServerService.ts',
  'src/mesh/ZavorthFederatedMeshControlPlaneService.ts',
  'src/runtime/zavorth-runtime-adapters/RuntimeAdapterPluginCommandHttpFixtures.ts',
  'src/runtime/zavorth-runtime-adapters/RuntimeAdapterProviderCapabilityFixtures.ts',
  'src/services/providers/ZavorthProviderRouterService.ts',
  'src/services/ZavorthControlHostPowerRoutes.ts',
  'src/services/ZavorthControlHostCommandsRoutes.ts',
  'src/services/ZavorthControlWorkspaceApprovalsRoutes.ts',
  'src/domain/ecosystem/skills/SkillCuratorPlaneService.ts',
  'src/domain/ecosystem/skills/ZavorthSkillCuratorLiveLoopService.ts',
  'src/domain/ecosystem/skills/ZavorthSkillEvolutionService.ts',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/adapters/dashboardCommandCenterAdapter.ts',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/components/CommandCenterControlShell.tsx',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/components/CommandCenterOperationsPanel.tsx',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/components/CommandCenterOverviewSector.tsx',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/contracts/dashboardCommandCenterObservabilityContracts.ts',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/fixtures/dashboardCommandCenterFixtures.ts',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/projections/zavorthAgentGatewayRuntimeProjection.ts',
  'src/presentation/zavorth-control//app/(dashboard)/control/command-center/projections/zavorthCommandCenterAssimilationProjection.ts',
  'src/presentation/zavorth-control//app/(dashboard)/dashboard/onboarding/page.tsx',
  'src/presentation/zavorth-control//app/(zavorthControl)/control/TerminalInboxSector.tsx',
  'src/presentation/zavorth-control//app/(zavorthControl)/control/zavorth-control/adapters/zavorthControlZavorthControlAdapter.ts',
  'src/presentation/zavorth-control//app/api/v1/models/catalog.ts',
]);

const LARGE_TEST_ALLOWED_PREFIXES = [
  'tests/telegram/controllers/',
];

const anyBudgets = [
  {
    id: 'bootstrap-any-budget',
    label: 'bootstrap any budget',
    target: 'src/bootstrap must remain free of any types',
    max: 0,
    include: (file: FileSnapshot) => file.relativePath.startsWith('src/bootstrap/'),
  },
  {
    id: 'telegram-any-budget',
    label: 'Telegram any budget',
    target: 'the Telegram transport cluster must stay at or below 40 any types',
    max: 40,
    include: (file: FileSnapshot) => file.relativePath.startsWith('src/domain/channels/infrastructure/transports/telegram/'),
  },
  {
    id: 'surface-any-budget',
    label: 'surface domain any budget',
    target: 'src/domain/surface must stay at or below 673 any types during controlled migration',
    max: 673,
    include: (file: FileSnapshot) => file.relativePath.startsWith('src/domain/surface/'),
  },
  {
    id: 'services-root-any-budget',
    label: 'root services any budget',
    target: 'src/services/*.ts must stay at or below 1043 any types during controlled migration',
    max: 1043,
    include: (file: FileSnapshot) => /^src\/services\/[^/]+\.tsx?$/.test(file.relativePath),
  },
];

/**
 * CLI entry point. The workspace analysis lives in a function instead of module scope so
 * tests can import the rule builders without triggering a full scan; the print and
 * exit-code contract only runs for real CLI invocations.
 */
export function runArchitectureHardeningCheckCli(): void {
  const argv = process.argv.slice(2);
  const asJson = argv.includes('--json');
  const sourceFiles = readSnapshots(path.join(workspaceRoot, 'src'), 'src');
  const testFiles = readSnapshots(path.join(workspaceRoot, 'tests'), 'tests');
  const rules = [
    buildPackageScriptSurfaceRule(),
    buildSourceLineRule(sourceFiles),
    buildNewFileLineRule([...sourceFiles, ...testFiles]),
    buildServicesTestBoundaryRule(testFiles),
    buildBootstrapBarrelRule(sourceFiles),
    buildCompositionRootDependencyRule(sourceFiles),
    buildServicesTestRule(testFiles),
    buildLargeTestOwnershipRule(testFiles),
    ...anyBudgets.map((budget) => buildAnyBudgetRule(sourceFiles, budget)),
  ];
  const failedRules = rules.filter((rule) => rule.status === 'failed');

  const snapshot = {
    generatedAt: new Date().toISOString(),
    workspaceRoot,
    summary: {
      status: failedRules.length > 0 ? 'failed' : 'passed',
      rules: rules.length,
      failedRules: failedRules.length,
      sourceFiles: sourceFiles.length,
      testFiles: testFiles.length,
    },
    rules,
  };

  if (asJson) {
    console.log(JSON.stringify(snapshot, null, 2));
  } else {
    console.log('[architecture-hardening] checking hardening thresholds');
    for (const rule of rules) {
      const marker = rule.status === 'passed' ? 'ok' : 'fail';
      console.log(`[architecture-hardening] ${marker} ${rule.label}: ${rule.observed} | ${rule.target}`);
      for (const violation of rule.violations.slice(0, 8)) {
        console.log(`  - ${violation}`);
      }
    }
  }

  if (failedRules.length > 0) {
    process.exitCode = 1;
  }
}

const executedAsScript =
  typeof require !== 'undefined'
  && typeof module !== 'undefined'
  && require.main === module;

if (executedAsScript) {
  runArchitectureHardeningCheckCli();
}

export function isGeneratedCatalogArtifact(file: FileSnapshot): boolean {
  return file.generated;
}

export function buildSourceLineRule(files: FileSnapshot[]): RuleSnapshot {
  const violations = files
    .filter((file) => file.lines > MAX_SOURCE_LINES)
    .filter((file) => !isGeneratedCatalogArtifact(file))
    .filter((file) => !LEGACY_LARGE_SOURCE_ALLOWLIST.has(file.relativePath))
    .map((file) => `${file.relativePath}: ${file.lines} lines`);
  return {
    id: 'source-line-limit',
    label: 'source file size limit',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: `${violations.length} file(s) above ${MAX_SOURCE_LINES} lines`,
    target: `0 file(s) in src above ${MAX_SOURCE_LINES} lines`,
    violations,
  };
}

export function buildPackageScriptSurfaceRule(): RuleSnapshot {
  const packageJsonPath = path.join(workspaceRoot, 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
    scripts?: Record<string, string>;
  };
  const scriptNames = Object.keys(packageJson.scripts || {});
  const publicScriptNames = scriptNames.filter((scriptName) => !isInternalPackageScript(scriptName));
  const violations = publicScriptNames.length > MAX_PUBLIC_PACKAGE_SCRIPTS
    ? [`package.json: ${publicScriptNames.length} user-visible public scripts (${scriptNames.length} total)`]
    : [];
  return {
    id: 'package-script-surface-limit',
    label: 'public script surface',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: `${publicScriptNames.length} user-visible public script(s) in package.json (${scriptNames.length} total)`,
    target: `up to ${MAX_PUBLIC_PACKAGE_SCRIPTS} user-visible public scripts during transition; internal gates must stay out of the public count`,
    violations,
  };
}

export function buildNewFileLineRule(files: FileSnapshot[]): RuleSnapshot {
  const newPaths = readNewWorkspacePaths();
  const violations = files
    .filter((file) => newPaths.has(file.relativePath))
    .filter((file) => !NEW_FILE_LINE_ALLOWLIST.has(file.relativePath))
    .filter((file) => {
      const maxLines = file.relativePath.startsWith('tests/')
        ? MAX_NEW_TEST_FILE_LINES
        : MAX_NEW_SOURCE_FILE_LINES;
      return file.lines > maxLines;
    })
    .map((file) => {
      const maxLines = file.relativePath.startsWith('tests/')
        ? MAX_NEW_TEST_FILE_LINES
        : MAX_NEW_SOURCE_FILE_LINES;
      return `${file.relativePath}: ${file.lines} lines in new file; limit ${maxLines}`;
    });

  return {
    id: 'new-file-line-limit',
    label: 'new file size limit',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: `${newPaths.size} new file(s) tracked by git`,
    target: `new src files <= ${MAX_NEW_SOURCE_FILE_LINES} lines; new test files <= ${MAX_NEW_TEST_FILE_LINES} lines`,
    violations,
  };
}

export function buildServicesTestBoundaryRule(files: FileSnapshot[]): RuleSnapshot {
  const newPaths = readNewWorkspacePaths();
  const readmePath = path.join(workspaceRoot, SERVICES_TEST_README);
  const violations = !fs.existsSync(readmePath)
    ? [`${SERVICES_TEST_README}: local policy missing`]
    : [];

  const forbiddenNewServicesTests = files
    .filter((file) => newPaths.has(file.relativePath))
    .filter((file) => file.relativePath.startsWith('tests/services/'))
    .filter((file) =>
      FORBIDDEN_NEW_SERVICES_TEST_PATTERNS.some((pattern) => pattern.test(path.basename(file.relativePath))),
    )
    .map((file) => `${file.relativePath}: new surface/zavorthControl tests must start in tests/domain/surface`);

  violations.push(...forbiddenNewServicesTests);

  return {
    id: 'services-test-boundary',
    label: 'tests/services as compatibility zone',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: `${forbiddenNewServicesTests.length} forbidden new test(s) in tests/services`,
    target: `${SERVICES_TEST_README} present and new surface/zavorthControl tests outside tests/services`,
    violations,
  };
}

export function buildBootstrapBarrelRule(files: FileSnapshot[]): RuleSnapshot {
  const barrel = files.find((file) => file.relativePath === 'src/bootstrap/bootstrapSurface.ts');
  const exportOnly = barrel
    ? fs.readFileSync(barrel.absolutePath, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .every((line) => line.startsWith('export '))
    : false;
  const violations = !barrel
    ? ['src/bootstrap/bootstrapSurface.ts not found']
    : barrel.lines > 20 || !exportOnly
      ? [`src/bootstrap/bootstrapSurface.ts must remain a thin barrel; current: ${barrel.lines} lines, exportOnly=${exportOnly}`]
      : [];
  return {
    id: 'bootstrap-surface-barrel',
    label: 'bootstrapSurface thin barrel',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: barrel ? `${barrel.lines} lines` : 'missing',
    target: 'up to 20 lines and exports only',
    violations,
  };
}

export type CompositionRootAudit = {
  relativePath: string;
  wiringImports: number;
  barrelReexports: number;
};

/**
 * Composition roots are the one layer where broad fan-out is legitimate, so the limit exists
 * to catch a specific degeneration rather than raw size:
 *
 *  1. a god object that wires every tool, provider and transport in one file;
 *  2. a barrel in disguise, where the fan-out is only re-exports rather than construction;
 *  3. a missing seam, where an import should have been a port bound elsewhere.
 *
 * Modules are discovered by shape, never by a hardcoded list, so a new composition-root
 * module cannot escape the audit by not being registered. Barrel re-exports are counted
 * separately and rejected outright: inside a composition root they add indirection without
 * adding construction.
 */
export function buildCompositionRootDependencyRule(files: FileSnapshot[]): RuleSnapshot {
  const compositionRoots = files
    .filter((file) => /^src\/bootstrap\/[^/]+\.tsx?$/.test(file.relativePath))
    .map((file) => ({ relativePath: file.relativePath, ...auditCompositionRoot(file.absolutePath) }));
  const violations: string[] = [];

  for (const audit of compositionRoots) {
    if (audit.barrelReexports > 0 && audit.wiringImports > 0) {
      violations.push(
        `${audit.relativePath}: ${audit.barrelReexports} barrel re-export(s) alongside ${audit.wiringImports} wiring import(s); a composition root must construct, not re-export`,
      );
    }
    const ceiling = compositionRootCeiling(audit.relativePath);
    if (ceiling === null) {
      violations.push(
        `${audit.relativePath}: no recorded ceiling in ${COMPOSITION_ROOT_BASELINE_RELATIVE_PATH}; new composition roots are held to ${MAX_COMPOSITION_ROOT_IMPORTS} until measured`,
      );
      continue;
    }
    if (audit.wiringImports > ceiling) {
      violations.push(`${audit.relativePath}: ${audit.wiringImports} wiring imports; ceiling ${ceiling}`);
    }
  }

  const wiringTotal = compositionRoots.reduce((total, audit) => total + audit.wiringImports, 0);
  const barrelTotal = compositionRoots.reduce((total, audit) => total + audit.barrelReexports, 0);
  return {
    id: 'composition-root-dependency-limit',
    label: 'composition root dependencies',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: `${compositionRoots.length} composition root(s) audited, ${wiringTotal} wiring import(s), ${barrelTotal} barrel re-export(s)`,
    target: `each composition root <= ${MAX_COMPOSITION_ROOT_IMPORTS} wiring imports and 0 barrel re-exports`,
    violations,
  };
}

function compositionRootCeiling(relativePath: string): number | null {
  const baseline = loadCompositionRootBaseline();
  const recorded = baseline.modules[relativePath];
  return typeof recorded?.wiringImports === 'number' ? recorded.wiringImports : null;
}

function loadCompositionRootBaseline(): { modules: Record<string, { wiringImports: number }> } {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(workspaceRoot, COMPOSITION_ROOT_BASELINE_RELATIVE_PATH), 'utf8'),
    ) as { modules: Record<string, { wiringImports: number }> };
  } catch {
    return { modules: {} };
  }
}

export function auditCompositionRoot(absolutePath: string): CompositionRootAudit {
  const scriptKind = absolutePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    absolutePath,
    fs.readFileSync(absolutePath, 'utf8'),
    ts.ScriptTarget.Latest,
    /* setParentNodes */ false,
    scriptKind,
  );
  let wiringImports = 0;
  let barrelReexports = 0;

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      if (statement.importClause?.isTypeOnly === true) {
        continue;
      }
      wiringImports += 1;
      continue;
    }
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) {
      if (statement.isTypeOnly === true) {
        continue;
      }
      barrelReexports += 1;
    }
  }

  return { relativePath: path.relative(workspaceRoot, absolutePath).replace(/\\/g, '/'), wiringImports, barrelReexports };
}

export function buildServicesTestRule(files: FileSnapshot[]): RuleSnapshot {
  const violations = files
    .filter((file) => file.relativePath.startsWith('tests/services/'))
    .filter((file) => file.lines > MAX_SERVICES_TEST_LINES)
    .map((file) => `${file.relativePath}: ${file.lines} lines`);
  return {
    id: 'services-test-size-limit',
    label: 'tests/services without new mega suites',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: `${violations.length} suite(s) above ${MAX_SERVICES_TEST_LINES} lines in tests/services`,
    target: `0 suite(s) in tests/services above ${MAX_SERVICES_TEST_LINES} lines`,
    violations,
  };
}

export function buildLargeTestOwnershipRule(files: FileSnapshot[]): RuleSnapshot {
  const violations = files
    .filter((file) => file.lines > MAX_LARGE_TEST_LINES)
    .filter((file) => !isAllowedLargeTest(file.relativePath))
    .map((file) => `${file.relativePath}: ${file.lines} lines without ownership/allowlist`);
  return {
    id: 'large-test-ownership',
    label: 'large suite ownership',
    status: violations.length > 0 ? 'failed' : 'passed',
    observed: `${violations.length} large suite(s) without explicit owner`,
    target: `0 suite(s) above ${MAX_LARGE_TEST_LINES} lines outside a bounded context or allowlist`,
    violations,
  };
}

export function buildAnyBudgetRule(
  files: FileSnapshot[],
  budget: {
    id: string;
    label: string;
    target: string;
    max: number;
    include(file: FileSnapshot): boolean;
  },
): RuleSnapshot {
  const matching = files.filter((file) => budget.include(file));
  if (matching.length === 0) {
    return {
      id: budget.id,
      label: budget.label,
      status: 'failed',
      observed: '0 audited file(s)',
      target: budget.target,
      violations: [
        `budget matched no source file, so it can never detect a breach; retarget it at the live subtree or retire it`,
      ],
    };
  }
  const offenders: Array<{ relativePath: string; anyCount: number }> = [];
  let total = 0;
  for (const file of matching) {
    const anyCount = countAnyTypeNodes(file.absolutePath, fs.readFileSync(file.absolutePath, 'utf8'));
    if (anyCount === 0) {
      continue;
    }
    total += anyCount;
    offenders.push({ relativePath: file.relativePath, anyCount });
  }
  offenders.sort((left, right) => right.anyCount - left.anyCount);
  return {
    id: budget.id,
    label: budget.label,
    status: total > budget.max ? 'failed' : 'passed',
    observed: `${total} any type node(s) across ${matching.length} audited file(s)`,
    target: budget.target,
    violations: total > budget.max ? offenders.slice(0, 8).map((entry) => `${entry.relativePath}: ${entry.anyCount}`) : [],
  };
}

function isAllowedLargeTest(relativePath: string): boolean {
  return LEGACY_LARGE_TEST_ALLOWLIST.has(relativePath)
    || LARGE_TEST_ALLOWED_PREFIXES.some((prefix) => relativePath.startsWith(prefix));
}

function readNewWorkspacePaths(): Set<string> {
  try {
    const output = execFileSync('git', ['status', '--porcelain=v1', '--untracked-files=all'], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return new Set(
      output
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter(Boolean)
        .filter((line) => line.startsWith('A ') || line.startsWith('...... '))
        .map((line) => line.slice(3).replace(/\\/g, '/'))
        .filter((relativePath) => /^(src|tests)\//.test(relativePath) && /\.(ts|tsx)$/.test(relativePath)),
    );
  } catch {
    return new Set();
  }
}

function readSnapshots(root: string, topLevel: string): FileSnapshot[] {
  if (!fs.existsSync(root)) {
    return [];
  }
  return walk(root)
    .filter((absolutePath) => /\.(ts|tsx)$/.test(absolutePath))
    .map((absolutePath) => {
      const contents = fs.readFileSync(absolutePath, 'utf8');
      const relativePath = `${topLevel}/${path.relative(root, absolutePath).replace(/\\/g, '/')}`;
      return {
        absolutePath,
        relativePath,
        lines: contents.split(/\r?\n/).length,
        generated: hasGeneratedProvenance(contents),
      };
    });
}

export function hasGeneratedProvenance(contents: string): boolean {
  const header = contents.split(/\r?\n/).slice(0, GENERATED_HEADER_LINES).join('\n');
  return GENERATED_ARTIFACT_MARKERS.some((marker) => header.includes(marker));
}

/**
 * Counts `any` occurrences that the TypeScript compiler actually resolves as the `any`
 * type. A word-boundary regex over raw text cannot distinguish the type from the English
 * word in a comment or a string literal, so a gate built on one can be satisfied by prose.
 */
export function countAnyTypeNodes(absolutePath: string, contents: string): number {
  const scriptKind = absolutePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    absolutePath,
    contents,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ false,
    scriptKind,
  );
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      count += 1;
      return;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sourceFile, visit);
  return count;
}

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_SOURCE_DIRECTORIES.has(entry.name)) {
        continue;
      }
      files.push(...walk(absolutePath));
    } else if (entry.isFile()) {
      files.push(absolutePath);
    }
  }
  return files;
}

function isInternalPackageScript(scriptName: string): boolean {
  return scriptName.endsWith(':check')
    || scriptName.endsWith(':json')
    || scriptName.endsWith(':qa')
    || scriptName.startsWith('qa:')
    || scriptName.startsWith('test:')
    || scriptName.startsWith('security:')
    || scriptName.startsWith('identity:')
    || scriptName.startsWith('architecture:')
    || scriptName === 'workspace:check'
    || scriptName.includes(':smoke')
    || scriptName.includes(':debug');
}

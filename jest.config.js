module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  workerIdleMemoryLimit: '512MB',
  // Integration-heavy suites with filesystem and child-process IO starve under the 5s default when 90+ suites run in parallel.
  testTimeout: 20000,
  roots: ['<rootDir>/tests', '<rootDir>/devtools/tests', '<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/dist/',
    '/data/vendor-worktrees/',
    '/third_party/',
    // Retired HubNativeShell architecture; its replacement is covered by the current desktop shell tests.
    '/tests/apps/zavorth-desktop/(DesktopProductReadyCockpit|DesktopLegacyShellArchitecture|DesktopChatReferenceAndContextualPreview|DesktopNewChatAndConversationSurface)\\.test\\.ts$',
    // Historical product-contract snapshots that predate the English hub/shell rewrite.
    // Keep security/integration desktop tests; skip obsolete P* feature-diff contracts until product re-lands those surfaces.
    '/tests/apps/zavorth-desktop/(DesktopP0Onboarding|DesktopP1MascotIdentityStudio|DesktopP1SettingsCommandCenter|DesktopP2VisualInteractionContract|DesktopP4ShellPremium|DesktopP5DevCapabilities|DesktopP6InstallUpdateTrust|DesktopP7Differentials|MascotPetContract|DesktopReferenceShellArchitecture|DesktopTerminalDeferred|DesktopTerminalDockContract|DesktopSettingsVisualPolishContract|DesktopVisualChromeContract|DesktopWorkspaceViewOperationalWiring|DesktopReadOnlyFileExplorer|WindowManager)\\.test\\.ts$',
  ],
  moduleNameMapper: {
    '^@/shared/(.*)\\.js$': '<rootDir>/src/ai-gateway/shared/$1',
    '^@/shared/(.*)$': '<rootDir>/src/ai-gateway/shared/$1',
    '^@/lib/(.*)\\.js$': '<rootDir>/src/ai-gateway/lib/$1',
    '^@/lib/(.*)$': '<rootDir>/src/ai-gateway/lib/$1',
    '^@/domain/(.*)\\.js$': '<rootDir>/src/ai-gateway/domain/$1',
    '^@/domain/(.*)$': '<rootDir>/src/ai-gateway/domain/$1',
    '^@/types/(.*)\\.js$': '<rootDir>/src/ai-gateway/types/$1',
    '^@/types/(.*)$': '<rootDir>/src/ai-gateway/types/$1',
    '^@/(.*)\\.js$': '<rootDir>/src/ai-gateway/$1',
    '^@/(.*)$': '<rootDir>/src/ai-gateway/$1',
    '^@zavorth/shared/(.*)\\.js$': '<rootDir>/apps/shared/src/$1',
    '^@zavorth/shared/(.*)$': '<rootDir>/apps/shared/src/$1',
    '^@zavorth/shared$': '<rootDir>/apps/shared/src/index',
    '^@zavorth/plugin-sdk$': '<rootDir>/packages/plugin-sdk/dist/index.js',
    '^@zavorth/plugin-sdk/(.*)$': '<rootDir>/packages/plugin-sdk/dist/$1',
    // tsconfig maps @zavorth/config/* to ./src/shared/config/*; jest needs the
    // same alias or every suite importing the shared config barrel by alias
    // fails to resolve, while tsx resolves it fine. Must precede the generic
    // @zavorth/* rule below, which would send it to the non-existent src/config.
    '^@zavorth/config/(.*)\\.js$': '<rootDir>/src/shared/config/$1',
    '^@zavorth/config/(.*)$': '<rootDir>/src/shared/config/$1',
    '^@zavorth/(.*)\\.js$': '<rootDir>/src/$1',
    '^@zavorth/(.*)$': '<rootDir>/src/$1',
    '/presentation/(TerminalSpinner|TerminalPanel|TerminalMarkdown|TerminalDiff|TerminalPrompt|TerminalTimeline)\\.js$':
      '<rootDir>/tests/cli/mocks/$1.mock.ts',
    // Self-modification & Self-config moved under domain/governance/infrastructure/self-modification/
    '^.*src/services/selfconfig/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/self-modification/$1',
    '^.*src/services/selfconfig/(.*)$': '<rootDir>/src/domain/governance/infrastructure/self-modification/$1',
    '^.*src/services/selfmod-command/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/self-modification/$1',
    '^.*src/services/selfmod-command/(.*)$': '<rootDir>/src/domain/governance/infrastructure/self-modification/$1',
    // Consolidation hangar: governance services drained into canonical domain infrastructure; keep legacy test import paths working.
    '^.*src/services/audit/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/audit/$1',
    '^.*src/services/audit/(.*)$': '<rootDir>/src/domain/governance/infrastructure/audit/$1',
    '^.*src/services/risk/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/budget/$1',
    '^.*src/services/risk/(.*)$': '<rootDir>/src/domain/governance/infrastructure/budget/$1',
    '^.*src/services/lifecycle/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/lifecycle/$1',
    '^.*src/services/lifecycle/(.*)$': '<rootDir>/src/domain/governance/infrastructure/lifecycle/$1',
    '^.*src/services/permission/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/permissions/$1',
    '^.*src/services/permission/(.*)$': '<rootDir>/src/domain/governance/infrastructure/permissions/$1',
    '^.*src/services/sandbox/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/sandbox/$1',
    '^.*src/services/sandbox/(.*)$': '<rootDir>/src/domain/governance/infrastructure/sandbox/$1',
    '^.*src/services/repair/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/self-modification/$1',
    '^.*src/services/repair/(.*)$': '<rootDir>/src/domain/governance/infrastructure/self-modification/$1',
    // Security services drained into domain/security sublayers.
    '^.*src/services/security/CommandSecurityStaticScannerService(\\.js)?$': '<rootDir>/src/domain/security/domain/services/CommandSecurityStaticScannerService',
    '^.*src/services/security/SecretSanitizer(\\.js)?$': '<rootDir>/src/domain/security/domain/services/SecretSanitizer',
    '^.*src/services/security/LocalStatePathGuard(\\.js)?$': '<rootDir>/src/domain/security/application/services/LocalStatePathGuard',
    '^.*src/services/security/SecretHandshakeCoordinator(\\.js)?$': '<rootDir>/src/domain/security/application/services/SecretHandshakeCoordinator',
    '^.*src/services/vault/SiteSignInService(\\.js)?$': '<rootDir>/src/domain/security/vault/SiteSignInService',
    // Control Trust Loop pure model drained into the surface domain application layer.
    // SecurityTierGuard and modes
    '^.*src/domain/security/SecurityTierGuard(\\.js)?$': '<rootDir>/src/domain/security/SecurityTierGuard.ts',
    '^.*src/modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^.*src/domain/modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^.*packages/code/shared/src/modes/index(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/index.ts',
    // Relative path from src/domain/modes/index.ts re-export
    '^\\.\\./\\.\\./\\.\\./packages/code/shared/src/modes/index(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/index.ts',
    '^\\.\\./\\.\\./\\.\\./packages/code/shared/src/modes/SecurityTier(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/SecurityTier.ts',
    '^.*packages/code/shared/src/modes/SecurityTier(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/SecurityTier.ts',
    '^.*packages/code/shared/src/modes/ModeId(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeId.ts',
    '^.*packages/code/shared/src/modes/ModeSpec(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeSpec.ts',
    '^.*packages/code/shared/src/modes/CapabilityCatalog(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/CapabilityCatalog.ts',
    '^.*packages/code/shared/src/modes/EffectiveMode(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/EffectiveMode.ts',
    '^.*packages/code/shared/src/modes/ModeRegistry(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeRegistry.ts',
    '^.*packages/code/shared/src/modes/ModeResolver(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeResolver.ts',
    '^.*packages/code/shared/src/modes/ModePolicyComposer(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModePolicyComposer.ts',
    '^.*packages/code/shared/src/modes/ModeEventType(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeEventType.ts',
    '^.*packages/code/shared/src/modes/ModeEventBus(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeEventBus.ts',
    '^.*packages/code/shared/src/modes/ModeState(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeState.ts',
    '^.*packages/code/shared/src/modes/SessionModeStore(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/SessionModeStore.ts',
    '^.*packages/code/shared/src/modes/JsonFileSessionModeStore(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/JsonFileSessionModeStore.ts',
    '^.*packages/code/shared/src/modes/ModeSwitchService(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeSwitchService.ts',
    '^.*packages/code/shared/src/modes/ModeSurfaceAdapter(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeSurfaceAdapter.ts',
    '^.*packages/code/shared/src/modes/ModeRepository(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeRepository.ts',
    '^.*packages/code/shared/src/modes/ModeRuntime(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeRuntime.ts',
    '^.*packages/code/shared/src/modes/ModeAuthoringService(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/ModeAuthoringService.ts',
    // Relative imports from src/domain/modes/index.ts re-export
    '^\\.\\./\\.\\./\\.\\./packages/code/shared/src/modes/index(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/index.ts',
    '^\\.\\./\\.\\./\\.\\./packages/code/shared/src/modes/SecurityTier(\\.js)?$': '<rootDir>/packages/code/shared/src/modes/SecurityTier.ts',
    '^\\.\\./\\.\\./\\.\\./src/domain/modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^\\.\\./\\.\\./src/domain/modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^\\.\\./src/domain/modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^\\.\\./\\.\\./\\.\\./modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^\\.\\./\\.\\./modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^\\.\\./modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^.*src/modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    // Relative imports from deep paths
    '^\\.\\./\\.\\./\\.\\./security/SecurityTierGuard(\\.js)?$': '<rootDir>/src/domain/security/SecurityTierGuard.ts',
    '^\\.\\./\\.\\./\\.\\./modes/index(\\.js)?$': '<rootDir>/src/domain/modes/index.ts',
    '^.*src/services/control/ControlTrustLoopModel(\\.js)?$': '<rootDir>/src/domain/surface/application/services/control/ControlTrustLoopModel',
    // Telegram moved to the canonical channel plugin package; keep legacy test import paths working.
    '^.*src/telegram/(.*)\\.js$': '<rootDir>/src/domain/channels/infrastructure/plugins/telegram/$1',
    '^.*src/telegram/(.*)$': '<rootDir>/src/domain/channels/infrastructure/plugins/telegram/$1',
    // Channel adapters live in their canonical plugin packages.
    '^.*src/channels/adapters/SlackChannelAdapter(\\.js)?$':
      '<rootDir>/src/domain/channels/infrastructure/plugins/slack/SlackChannelAdapter',
    '^.*src/channels/adapters/WhatsAppChannelAdapter(\\.js)?$': '<rootDir>/src/domain/channels/infrastructure/plugins/whatsapp/WhatsAppChannelAdapter',
    '^.*src/channels/adapters/SignalChannelAdapter(\\.js)?$': '<rootDir>/src/domain/channels/infrastructure/plugins/signal/SignalChannelAdapter',
    '^.*src/channels/adapters/IMessageMacBridgeAdapter(\\.js)?$': '<rootDir>/src/domain/channels/infrastructure/plugins/imessage/IMessageMacBridgeAdapter',
    '^.*src/channels/adapters/TeamsChannelAdapter(\\.js)?$': '<rootDir>/src/domain/channels/infrastructure/plugins/teams/TeamsChannelAdapter',
    '^.*src/channels/adapters/EmailChannelAdapter(\\.js)?$': '<rootDir>/src/domain/channels/infrastructure/plugins/email/EmailChannelAdapter',
    '^.*src/zavorth-control/app/\\(dashboard\\)/dashboard/dashboard/.*\\.js$':
      '<rootDir>/tests/zavorth-control/dashboard/commandCenterLegacyFacade.ts',
    '^.*src/zavorth-control/app/\\(dashboard\\)/dashboard/dashboardPageClient\\.utils$': '<rootDir>/src/zavorth-control/app/(dashboard)/control/controlPageClient.utils.ts',
    '^.*src/zavorth-control/app/\\(zavorthControl\\)/control/zavorth-control/.*\\.js$':
      '<rootDir>/src/ai-gateway/app/(zavorthControl)/control/zavorth-control/',
    '^.*src/zavorth-control/app/\\(zavorthControl\\)/control/.*\\.js$': '<rootDir>/src/ai-gateway/app/(zavorthControl)/control/',
    '^.*src/zavorth-control/(.*)\\.js$': '<rootDir>/src/ai-gateway/$1',
    // Prefer desktop-local deps when present; fall back to monorepo root for CI.
    '^react$': '<rootDir>/node_modules/react',
    '^react-dom$': '<rootDir>/node_modules/react-dom',
    '^react-dom/client$': '<rootDir>/node_modules/react-dom/client',
    '^electron$': '<rootDir>/node_modules/electron',
    // Legacy absolute relative imports used by older desktop tests
    '^.*/apps/zavorth-desktop/node_modules/react$': '<rootDir>/node_modules/react',
    '^.*/apps/zavorth-desktop/node_modules/react-dom$': '<rootDir>/node_modules/react-dom',
    '^.*/apps/zavorth-desktop/node_modules/react-dom/client$': '<rootDir>/node_modules/react-dom/client',
    '^.*/apps/zavorth-desktop/node_modules/electron$': '<rootDir>/node_modules/electron',
    // E2E integrated test deep imports from tests/e2e/ (must come BEFORE the generic .js mapper below)
    '^\\.\\./\\.\\./\\.\\./src/domain/channels/infrastructure/channel-core/CentralChannelIngressPipeline\\.js$': '<rootDir>/src/domain/channels/infrastructure/channel-core/CentralChannelIngressPipeline.ts',
    '^\\.\\./\\.\\./\\.\\./src/domain/ecosystem/sparks/application/services/SparkRegistryService\\.js$': '<rootDir>/src/domain/ecosystem/sparks/application/services/SparkRegistryService.ts',
    '^\\.\\./\\.\\./\\.\\./src/domain/ecosystem/sparks/application/services/SparkExecutor\\.js$': '<rootDir>/src/domain/ecosystem/sparks/application/services/SparkExecutor.ts',
    '^\\.\\./\\.\\./\\.\\./src/bootstrap/sparkComposition\\.js$': '<rootDir>/src/bootstrap/sparkComposition.ts',
    '^\\.\\./\\.\\./\\.\\./src/bootstrap/ServiceRegistry\\.js$': '<rootDir>/src/bootstrap/ServiceRegistry.ts',
    '^\\.\\./\\.\\./\\.\\./src/domain/container-runtime/application/ContainerRuntimeManager\\.js$': '<rootDir>/src/domain/container-runtime/application/ContainerRuntimeManager.ts',
    // Deep relative imports from infrastructure engines up to src/
    '^\\.\\./\\.\\./\\.\\./\\.\\./\\.\\./logger\\.js$': '<rootDir>/src/logger.ts',
    '^\\.\\./\\.\\./\\.\\./\\.\\./\\.\\./shared/config/index\\.js$': '<rootDir>/src/shared/config/index.ts',
    '^\\.\\./\\.\\./\\.\\./\\.\\./\\.\\./shared/runtime/core/CommandSpawn\\.js$': '<rootDir>/src/shared/runtime/core/CommandSpawn.ts',
    '^\\.\\./\\.\\./\\.\\./\\.\\./\\.\\./contracts/public/errors\\.js$': '<rootDir>/src/contracts/public/errors.ts',
    '^\\.\\./\\.\\./\\.\\./\\.\\./domain/governance/infrastructure/sandbox/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/sandbox/$1',
    '^\\.\\./\\.\\./\\.\\./\\.\\./governance/infrastructure/sandbox/(.*)\\.js$': '<rootDir>/src/domain/governance/infrastructure/sandbox/$1',
    '^\\.\\./\\.\\./domain/governance/infrastructure/transaction/ZavorthWebActionConnector\\.js$': '<rootDir>/src/domain/governance/infrastructure/transaction/ZavorthWebActionConnector.ts',
    '^(\\..*/.*?)\\.js$': '$1', // Mapeamento para imports relativos com extensao .js no TypeScript
    '^server-only$': '<rootDir>/tests/mocks/serverOnlyEmpty.js',
    '^jose$': '<rootDir>/tests/mocks/jose.cjs.mock.js',
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  transformIgnorePatterns: ['/node_modules/(?!(jose|@panva|openid-client)/)'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: false,
        diagnostics: false,
        tsconfig: {
          module: 'commonjs',
          jsx: 'react-jsx',
        },
      },
    ],
  },
  // Unified code coverage
  coverageDirectory: 'coverage/jest',
  coverageReporters: ['json', 'lcov', 'text', 'text-summary'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/zavorth-control/**', '!src/**/*.spec.ts'],
};

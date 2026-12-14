module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/tests/setup/restoreCwdBeforeAll.ts'],
  workerIdleMemoryLimit: '512MB',
  // Integration-heavy suites with filesystem and child-process IO starve under the 5s default when 90+ suites run in parallel.
  testTimeout: 20000,
  roots: ['<rootDir>/tests', '<rootDir>/devtools/tests', '<rootDir>/devtools', '<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/dist/',
    '/data/vendor-worktrees/',
    '/third_party/',
    // Vitest-only suites shipped inside the standalone Next.js gateway app.
    // They target legacy app internals and are not part of the Jest harness.
    '/src/ai-gateway/.*/__tests__/',
    // Retired HubNativeShell architecture; its replacement is covered by the current desktop shell tests.
    '/tests/apps/zavorth-desktop/(DesktopProductReadyCockpit|DesktopLegacyShellArchitecture|DesktopChatReferenceAndContextualPreview|DesktopNewChatAndConversationSurface)\\.test\\.ts$',
    // Historical product-contract snapshots that predate the English hub/shell rewrite.
    // Keep security/integration desktop tests; skip obsolete P* feature-diff contracts until product re-lands those surfaces.
    '/tests/apps/zavorth-desktop/(DesktopP0Onboarding|DesktopP1MascotIdentityStudio|DesktopP1SettingsCommandCenter|DesktopP2VisualInteractionContract|DesktopP4ShellPremium|DesktopP5DevCapabilities|DesktopP6InstallUpdateTrust|DesktopP7Differentials|MascotPetContract|DesktopReferenceShellArchitecture|DesktopTerminalDeferred|DesktopTerminalDockContract|DesktopSettingsVisualPolishContract|DesktopVisualChromeContract|DesktopWorkspaceViewOperationalWiring|DesktopReadOnlyFileExplorer|WindowManager)\\.test\\.ts$',
  ],
  moduleNameMapper: {
    // Test helpers - handle relative imports from tests/gateway to tests/helpers.
    // Explicit names only: a broad ../helpers/* pattern also rewrites the
    // internal relative imports of dependencies such as jsdom.
    '^\\.\\./helpers/testLogRepoUtils\\.js$': '<rootDir>/tests/helpers/testLogRepoUtils.ts',
    '^\\.\\./helpers/dashboardWebTestUtils\\.js$': '<rootDir>/tests/helpers/dashboardWebTestUtils.ts',
    '^\\.\\./helpers/zavorthControlWebTestUtils\\.js$': '<rootDir>/tests/helpers/zavorthControlWebTestUtils.ts',
    '^tests/helpers/(.*)\\.js$': '<rootDir>/tests/helpers/$1.ts',
    '^tests/helpers/(.*)$': '<rootDir>/tests/helpers/$1.ts',
    // Test helpers from tests/ folder - explicit file mappings (single dot = same dir)
    '^\\./testLogRepoUtils\\.js$': '<rootDir>/tests/helpers/testLogRepoUtils.ts',
    '^\\./dashboardWebTestUtils\\.js$': '<rootDir>/tests/helpers/dashboardWebTestUtils.ts',
    '^\\./zavorthControlWebTestUtils\\.js$': '<rootDir>/tests/helpers/zavorthControlWebTestUtils.ts',
    // @devtools/ imports - explicit mapping for devtools services
    '^@devtools/(.*)\\.js$': '<rootDir>/devtools/$1.ts',
    '^@devtools/(.*)$': '<rootDir>/devtools/$1.ts',
    // The desktop consumes the shared Gateway client as source; the tests that
    // exercise it resolve the same map the desktop's type checker and bundler use.
    '^@zavorth/gateway-client/protocol$':
      '<rootDir>/packages/gateway-client/src/protocol-client.ts',
    '^@zavorth/gateway-client/device-auth$':
      '<rootDir>/packages/gateway-client/src/device-auth.ts',
    '^@zavorth/gateway-client/connect-auth$':
      '<rootDir>/packages/gateway-client/src/connect-auth.ts',
    '^@zavorth/gateway-protocol$':
      '<rootDir>/packages/gateway-protocol/src/index.ts',
    '^@zavorth/gateway-protocol/(.*)$':
      '<rootDir>/packages/gateway-protocol/src/$1.ts',
    // The desktop's shared Gateway client is consumed as source by the Electron
    // main process and by the renderer; the tests resolve the same map.
    '^@zavorth/gateway-client-core$':
      '<rootDir>/packages/gateway-client-core/src/index.ts',
    '^@zavorth/gateway-client-core/(.*)$':
      '<rootDir>/packages/gateway-client-core/src/$1.ts',
    '^@zavorth/ui$': '<rootDir>/packages/zavorth-ui/src/index.ts',
    '^@zavorth/ui/(.*)$': '<rootDir>/packages/zavorth-ui/src/$1',
    '^@zavorth/normalization-core/(.*)$':
      '<rootDir>/packages/normalization-core/src/$1.ts',
    '^@zavorth/retry$': '<rootDir>/packages/retry/src/index.ts',
    '^@/core/(.*)$': '<rootDir>/apps/zavorth-desktop/src/core/$1',
    '^@/presentation/(.*)$': '<rootDir>/apps/zavorth-desktop/src/presentation/$1',
    '^@/shared/(.*)$': '<rootDir>/src/ai-gateway/shared/$1',
    '^@/lib/(.*)\\.js$': '<rootDir>/src/ai-gateway/lib/$1',
    '^@/lib/(.*)$': '<rootDir>/src/ai-gateway/lib/$1',
    '^@/domain/(.*)\\.js$': '<rootDir>/src/ai-gateway/domain/$1',
    '^@/domain/(.*)$': '<rootDir>/src/ai-gateway/domain/$1',
    '^@/types/(.*)\\.js$': '<rootDir>/src/ai-gateway/types/$1',
    '^@/types/(.*)$': '<rootDir>/src/ai-gateway/types/$1',
    '^@/(.*)\\.js$': '<rootDir>/src/ai-gateway/$1',
    '^@/(.*)$': '<rootDir>/src/ai-gateway/$1',
    // Circuit tests import @zavorth/shared/config/* but configs live in src/shared/config (NOT apps/shared)
    '^@zavorth/shared/config/(.*)\\.js$': '<rootDir>/src/shared/config/$1',
    '^@zavorth/shared/config/(.*)$': '<rootDir>/src/shared/config/$1',
    '^@zavorth/shared/config$': '<rootDir>/src/shared/config/index',
    '^@zavorth/session-url-contract$':
      '<rootDir>/packages/session-url-contract/src/index.ts',
    '^@zavorth/session-url-contract/(.*)$':
      '<rootDir>/packages/session-url-contract/src/$1.ts',
    '^@zavorth/shared/(.*)\\.js$': '<rootDir>/apps/shared/src/$1',
    '^@zavorth/shared/(.*)$': '<rootDir>/apps/shared/src/$1',
    '^@zavorth/shared$': '<rootDir>/apps/shared/src/index',
    '^@zavorth/plugin-sdk$': '<rootDir>/packages/plugin-sdk/dist/index.js',
    '^@zavorth/plugin-sdk/(.*)$': '<rootDir>/packages/plugin-sdk/dist/$1',
    // tsconfig paths declare @zavorth/config as src/shared/config; keep jest aligned.
    '^@zavorth/config/(.*)\\.js$': '<rootDir>/src/shared/config/$1',
    '^@zavorth/config/(.*)$': '<rootDir>/src/shared/config/$1',
    // @zavorth/core is the workspace package consumed by @zavorth/ui and the
    // desktop renderer; its exports map points at TypeScript sources. Map it
    // before the generic @zavorth/* -> src/* fallback, which has no core package.
    '^@zavorth/core/(.*)\\.js$': '<rootDir>/packages/zavorth-core/src/$1',
    '^@zavorth/core$': '<rootDir>/packages/zavorth-core/src/index.ts',
    '^@zavorth/core/domain/effort$': '<rootDir>/packages/zavorth-core/src/domain/effort/index.ts',
    '^@zavorth/core/domain/approval$': '<rootDir>/packages/zavorth-core/src/domain/approval/index.ts',
    '^@zavorth/core/domain/agents$': '<rootDir>/packages/zavorth-core/src/domain/agents/index.ts',
    '^@zavorth/core/domain/marketplace$': '<rootDir>/packages/zavorth-core/src/domain/marketplace/index.ts',
    '^@zavorth/core/domain/failure$': '<rootDir>/packages/zavorth-core/src/domain/failure/index.ts',
    '^@zavorth/core/domain/actions$': '<rootDir>/packages/zavorth-core/src/domain/actions/index.ts',
    '^@zavorth/core/domain/keybinds$': '<rootDir>/packages/zavorth-core/src/domain/keybinds/index.ts',
    '^@zavorth/core/domain/system-prompt$': '<rootDir>/packages/zavorth-core/src/domain/system-prompt/index.ts',
    '^@zavorth/core/domain/execution-contracts$': '<rootDir>/packages/zavorth-core/src/domain/execution-contracts/index.ts',
    '^@zavorth/core/infrastructure/gateway$': '<rootDir>/packages/zavorth-core/src/infrastructure/gateway/index.ts',
    '^@zavorth/core/contracts$': '<rootDir>/packages/zavorth-core/src/contracts/index.ts',
    '^@zavorth/core/(.*)$': '<rootDir>/packages/zavorth-core/src/$1',
    '^@zavorth/connectors-core/(.*)\\.js$': '<rootDir>/src/core/$1',
    '^@zavorth/connectors-core/(.*)$': '<rootDir>/src/core/$1',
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
    '^.*src/services/control/ControlTrustLoopModel(\\.js)?$': '<rootDir>/src/domain/surface/application/services/control/ControlTrustLoopModel',
    // Telegram moved to the canonical channel plugin package; keep legacy test import paths working.
    '^.*src/telegram/(.*)\\.js$': '<rootDir>/src/domain/channels/infrastructure/plugins/telegram/$1',
    '^.*src/telegram/(.*)$': '<rootDir>/src/domain/channels/infrastructure/plugins/telegram/$1',
    // Channel adapters live in their canonical plugin packages.
    '^.*src/channels/adapters/SlackChannelAdapter(\\.js)?$':
      '<rootDir>/src/domain/channels/infrastructure/plugins/slack/SlackChannelAdapter',
    '^.*src/channels/adapters/WhatsAppChannelAdapter(\\.js)?$': '<rootDir>/src/domain/channels/infrastructure/plugins/whatsapp/WhatsAppChannelAdapter',
    '^.*src/channels/adapters/SignalChannelAdapter(\\.js)?$': '<rootDir>/src/domain/channels/infrastructure/plugins/slack/SignalChannelAdapter',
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
    '^electron$': '<rootDir>/tests/mocks/electron.cjs.js',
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
    '^\\.\\./\\.\\./contracts/core/LiveReadinessContract\\.js$': '<rootDir>/src/contracts/core/LiveReadinessContract.ts',
    '^\\.\\./\\.\\./domain/channels/application/mesh/ChannelMeshConsistencyService\\.js$': '<rootDir>/src/domain/channels/application/mesh/ChannelMeshConsistencyService.ts',
    '^\\.\\./\\.\\./domain/channels/application/plugins/ChannelPluginManifest\\.js$': '<rootDir>/src/domain/channels/application/plugins/ChannelPluginManifest.ts',
    '^\\.\\./\\.\\./domain/commands/ChannelLocalCommandRegistry\\.js$': '<rootDir>/src/domain/channels/domain/commands/ChannelLocalCommandRegistry.ts',
    '^\\.\\./ecosystem/application/(.*)\\.js$': '<rootDir>/src/domain/ecosystem/application/$1.ts',
    '^\\.\\./providers/application/services/(.*)\\.js$': '<rootDir>/src/domain/providers/application/services/$1.ts',
    '^\\.\\./infrastructure/application/(.*)\\.js$': '<rootDir>/src/domain/infrastructure/application/$1.ts',
    '^\\.\\./providers/catalog/(.*)\\.js$': '<rootDir>/src/domain/providers/catalog/$1.ts',
    '^\\.\\./\\.\\./shared/config/index\\.js$': '<rootDir>/src/shared/config/index.ts',
    '^(\\..*/.*?)\\.js$': '$1',
    '^server-only$': '<rootDir>/tests/mocks/serverOnlyEmpty.cjs',
    '^.*swarm-overlay\\.css\\?raw$': '<rootDir>/tests/mocks/swarmOverlayRawCss.ts',
    // Brand icon libraries are declared by `@zavorth/ui` but only linked at
    // build time; the grouped Jest run resolves them to deterministic stubs.
    '^simple-icons$': '<rootDir>/tests/mocks/simpleIconsMock.cjs',
    '^@lobehub/icons-static-svg/icons/.*\\.svg$': '<rootDir>/tests/mocks/lobehubStaticSvg.cjs',
    '^.+\\.css\\?raw$': '<rootDir>/tests/mocks/emptyStyleMock.js',
    '^.+\\.svg$': '<rootDir>/tests/mocks/svgMock.js',
    '\\.(css|less|scss|sass)$': '<rootDir>/tests/mocks/emptyStyleMock.js',
    '^jose$': '<rootDir>/tests/mocks/jose.cjs',
    '^vitest$': '<rootDir>/tests/mocks/vitestShim.ts',
    '^nanostores$': '<rootDir>/tests/mocks/nanostores.cjs.js',
    '^@nanostores/react$': '<rootDir>/tests/mocks/nanostores-react.cjs.js',
    // `@iconify-icons/*` is ESM-only and cannot run under Jest's CommonJS runtime.
    '^@iconify-icons/(.*)$': '<rootDir>/tests/mocks/iconifyIcons.cjs',
    // `@exodus/bytes` (a jsdom dependency) is ESM-only. Jest treats files in
    // `"type": "module"` packages as ESM regardless of the transformer, so map
    // the CJS requires to a shim built on Node's native encoding primitives.
    '^@exodus/bytes/encoding\\.js$': '<rootDir>/tests/mocks/exodusBytes/encoding.cjs',
    '^@exodus/bytes/encoding-lite\\.js$': '<rootDir>/tests/mocks/exodusBytes/encoding.cjs',
    '^@exodus/bytes/base64\\.js$': '<rootDir>/tests/mocks/exodusBytes/base64.cjs',
    // ESM packages loaded through Node's native require(esm) bridge because
    // Jest's CommonJS runtime does not support it before Node 24.9.
    '^@agentclientprotocol/sdk$': '<rootDir>/tests/mocks/agentClientProtocolSdk.cjs',
    'strip-non-code\\.mjs$': '<rootDir>/tests/mocks/stripNonCodeBridge.cjs',
    // The first-party WhatsApp plugin requires this ESM-only package; Node's
    // native require(esm) loads the real implementation under Jest.
    '^@whiskeysockets/baileys$': '<rootDir>/tests/mocks/baileysBridge.cjs',
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  transformIgnorePatterns: ['/node_modules/(?!(jose|@panva|openid-client)/)'],
  transform: {
    '^.+\\.tsx?$': [
      '<rootDir>/tests/transformers/tsWithImportMeta.cjs',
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
  // Custom resolver for @devtools/ imports and .js -> .ts for relative imports
  resolver: '<rootDir>/jest.resolver.js',
  // Unified code coverage
  coverageDirectory: 'coverage/jest',
  coverageReporters: ['json', 'lcov', 'text', 'text-summary'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/zavorth-control/**', '!src/**/*.spec.ts'],
};
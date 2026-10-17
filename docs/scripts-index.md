# Zavorth NPM Scripts Index

This index provides a categorized overview of all 794 npm scripts defined in `package.json`.
Generated automatically by `scripts/generate-scripts-index.ts`.

## Runtime & Execution (7)

| Script Name | Command |
| --- | --- |
| `npm run agent-team-compiler:check` | `node scripts/agent-team-compiler-check.mjs` |
| `npm run agent:smartness:check` | `npx jest tests/services/honesty/AgentSmartnessService.test.ts --runInBand && node scripts/agent-smartness-check.mjs` |
| `npm run agent:smartness:live` | `npx tsx scripts/agent-smartness-live-run.ts` |
| `npm run runtime-api-v1:check` | `jest tests/api/public/RuntimeApiV1GuiReadiness.test.ts tests/services/CanonicalPublicApiService.test.ts tests/services/PublicRuntimeEventService.test.ts tests/services/ZavorthControlContractAdapterService.test.ts tests/services/ZavorthDailyUseGuiCertificationService.test.ts tests/ai-gateway/zavorthControl/ZavorthControlDailyUseGuiCertification.test.ts --runInBand` |
| `npm run runtime:build` | `node --max-old-space-size=4096 node_modules/typescript/bin/tsc` |
| `npm run runtime:check` | `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit` |
| `npm run start:supervised` | `node -r ./scripts/register-zavorth-paths.cjs dist/src/host.js` |

## Certification & Verification (12)

| Script Name | Command |
| --- | --- |
| `npm run qa:capability-autopilot-canary-promotion` | `npx tsx scripts/capability-autopilot-canary-promotion.ts --require-pass` |
| `npm run qa:zavorth-channel-live-canary` | `npx jest tests/services/ZavorthChannelLiveCanaryService.test.ts --runInBand && node scripts/zavorth-channel-live-canary-check.mjs` |
| `npm run qa:zavorth-universal-skill-approved-zavorthControl-canary` | `node scripts/zavorth-universal-skill-approved-zavorthControl-canary-check.mjs` |
| `npm run zavorth:channel-live-canary` | `npx tsx scripts/zavorth-channel-live-canary.ts` |
| `npm run zavorth:channel-live-canary:check` | `node scripts/zavorth-channel-live-canary-check.mjs` |
| `npm run zavorth:channel-live-canary:json` | `npx tsx scripts/zavorth-channel-live-canary.ts --json` |
| `npm run zavorth:provider-live-canary` | `npx tsx scripts/zavorth-provider-live-canary.ts` |
| `npm run zavorth:provider-live-canary:check` | `node scripts/zavorth-provider-live-canary-check.mjs` |
| `npm run zavorth:provider-live-canary:json` | `npx tsx scripts/zavorth-provider-live-canary.ts --json` |
| `npm run zavorth:universal-skill-approved-zavorthControl-canary` | `npx tsx scripts/zavorth-universal-skill-approved-zavorthControl-canary.ts` |
| `npm run zavorth:universal-skill-approved-zavorthControl-canary:check` | `node scripts/zavorth-universal-skill-approved-zavorthControl-canary-check.mjs` |
| `npm run zavorth:universal-skill-approved-zavorthControl-canary:json` | `npx tsx scripts/zavorth-universal-skill-approved-zavorthControl-canary.ts --json` |

## Testing & Quality Assurance (30)

| Script Name | Command |
| --- | --- |
| `npm run coverage:collect` | `npx jest --coverage --runInBand` |
| `npm run coverage:merge` | `npx tsx scripts/merge-coverage.ts` |
| `npm run test` | `node scripts/run-jest-ci-groups.mjs` |
| `npm run test:changed` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --onlyChanged --maxWorkers=50% --passWithNoTests --bail=1` |
| `npm run test:channels:smoke` | `npx tsx scripts/channel-provider-doctor.ts` |
| `npm run test:ci` | `node scripts/run-jest-ci-groups.mjs` |
| `npm run test:ci:ai-gateway` | `node scripts/run-jest-ci-groups.mjs --group=zavorth-control` |
| `npm run test:ci:api` | `node scripts/run-jest-ci-groups.mjs --group=api` |
| `npm run test:ci:channels` | `node scripts/run-jest-ci-groups.mjs --group=channels` |
| `npm run test:ci:domain-shared` | `node scripts/run-jest-ci-groups.mjs --group=domain-shared` |
| `npm run test:ci:domain-web` | `node scripts/run-jest-ci-groups.mjs --group=domain-web` |
| `npm run test:ci:domain-zavorthControl` | `node scripts/run-jest-ci-groups.mjs --group=domain-zavorthControl` |
| `npm run test:ci:e2e` | `node scripts/run-jest-ci-groups.mjs --group=e2e` |
| `npm run test:ci:integration` | `node scripts/run-jest-ci-groups.mjs --group=integration` |
| `npm run test:ci:platform` | `node scripts/run-jest-ci-groups.mjs --group=platform` |
| `npm run test:ci:runtime-agent` | `node scripts/run-jest-ci-groups.mjs --group=runtime-agent` |
| `npm run test:ci:runtime-other` | `node scripts/run-jest-ci-groups.mjs --group=runtime-other` |
| `npm run test:ci:runtime-sessions` | `node scripts/run-jest-ci-groups.mjs --group=runtime-sessions` |
| `npm run test:ci:security` | `node scripts/run-jest-ci-groups.mjs --group=security` |
| `npm run test:ci:services` | `node scripts/run-jest-ci-groups.mjs --group=services` |
| `npm run test:ci:telegram` | `node scripts/run-jest-ci-groups.mjs --group=telegram` |
| `npm run test:cross-surface` | `jest tests/integration/CrossSurfaceContinuity.test.ts --runInBand` |
| `npm run test:nodes:smoke` | `npx tsx scripts/node-mesh-smoke.ts` |
| `npm run test:overlord:smoke` | `npx tsx scripts/system-overlord-smoke.ts` |
| `npm run test:quick` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --maxWorkers=50% --passWithNoTests --bail=1` |
| `npm run test:smoke:flows` | `node scripts/smoke-suite.mjs` |
| `npm run test:telegram:smoke` | `npm run test:ci:telegram --silent` |
| `npm run test:transports:smoke` | `npx tsx scripts/remote-transport-doctor.ts` |
| `npm run test:web:smoke` | `npx tsx scripts/web-app-smoke.ts` |
| `npm run test:zavorth-control:e2e` | `node apps/zavorth-control-vite-shell/e2e/run-e2e.mjs` |

## Linting & Code Hygiene (2)

| Script Name | Command |
| --- | --- |
| `npm run check` | `npm run runtime:check --silent` |
| `npm run lint` | `eslint src scripts tests --ext .ts --ext .tsx` |

## Build & Compilation (3)

| Script Name | Command |
| --- | --- |
| `npm run build` | `npm run runtime:build --silent && npm run surfaces:check --silent && npm run product:launchers:build --silent` |
| `npm run build:cli` | `npx esbuild src/cli/main.ts --bundle --platform=node --format=esm --outfile=dist/cli/main.js --packages=external` |
| `npm run compile` | `node scripts/zavorth-compile.mjs` |

## Operations & Tooling (12)

| Script Name | Command |
| --- | --- |
| `npm run ops:access` | `npx tsx scripts/access-readiness.ts` |
| `npm run ops:install` | `npx tsx scripts/ops-go.ts --trust-local --launcher --open-best` |
| `npm run ops:qa` | `npx tsx scripts/zavorth-qa.ts` |
| `npm run ops:ready` | `npx tsx scripts/ops-go.ts --allow-readonly` |
| `npm run ops:remote:keepalive` | `npm run build --silent && npx tsc --module NodeNext --moduleResolution NodeNext --target ES2022 --outDir dist-ops scripts/ops-remote-keepalive.ts scripts/node-mesh-host.ts scripts/start-ai-gateway.ts && node dist-ops/scripts/ops-remote-keepalive.js` |
| `npm run ops:remote:official` | `npx tsx scripts/ops-remote.ts` |
| `npm run ops:repo:doctor` | `npx tsx scripts/repo-doctor.ts` |
| `npm run ops:signing:check` | `node scripts/ops-signing-readiness.mjs` |
| `npm run ops:skill-registry` | `node scripts/skill-registry-ops-smoke.mjs` |
| `npm run ops:start` | `npx tsx scripts/ops-up.ts --open-best` |
| `npm run ops:up` | `npx tsx scripts/ops-up.ts` |
| `npm run setup` | `npx tsx scripts/setup-v3.ts` |

## Miscellaneous & Utility (728)

| Script Name | Command |
| --- | --- |
| `npm run acp:live-bridge` | `npx tsx scripts/acp-live-bridge.ts` |
| `npm run acp:live-bridge:check` | `node scripts/acp-live-bridge-check.mjs` |
| `npm run acp:live-bridge:json` | `npx tsx scripts/acp-live-bridge.ts --json` |
| `npm run acp:live-session` | `npx tsx scripts/acp-live-session.ts` |
| `npm run acp:live-session:check` | `node scripts/acp-live-session-check.mjs` |
| `npm run acp:live-session:json` | `npx tsx scripts/acp-live-session.ts --json` |
| `npm run ai-gateway:check` | `node scripts/check-surface-syntax.mjs --target=ai-gateway` |
| `npm run anyone` | `npx tsx scripts/zavorth-anyone-agent-path.ts` |
| `npm run architecture:activation` | `npx tsx scripts/capability-activation-doctor.ts --strict` |
| `npm run architecture:activation-ledger` | `npx tsx scripts/capability-activation-ledger-doctor.ts --strict` |
| `npm run architecture:activation-replay` | `npx tsx scripts/capability-activation-replay-doctor.ts --strict` |
| `npm run architecture:boundaries` | `npx tsx scripts/architecture-boundary-check.ts` |
| `npm run architecture:contracts` | `npx tsx scripts/runtime-contract-doctor.ts --strict` |
| `npm run architecture:ddd:check` | `node scripts/ddd-boundary-check.mjs` |
| `npm run architecture:event-first` | `npx tsx scripts/event-first-check.ts` |
| `npm run architecture:hardening` | `npx tsx scripts/architecture-hardening-check.ts` |
| `npm run architecture:lazy-loading` | `npx tsx scripts/lazy-loading-check.ts` |
| `npm run architecture:retention` | `npx tsx scripts/runtime-retention-doctor.ts --strict` |
| `npm run architecture:risk-single-source` | `node scripts/risk-rule-single-source-check.mjs` |
| `npm run blueprint-completion:check` | `node scripts/blueprint-completion-check.mjs` |
| `npm run bridge:doctor` | `node scripts/bridge-root-doctor.mjs` |
| `npm run browser:sidecar` | `npx tsx scripts/browser-sidecar-server.ts` |
| `npm run capability-activation-flow` | `npx tsx scripts/capability-activation-flow.ts` |
| `npm run capability-activation-flow:check` | `node scripts/capability-activation-flow-check.mjs` |
| `npm run capability-console` | `npx tsx scripts/capability-console.ts` |
| `npm run capability-hub` | `npx tsx scripts/capability-hub.ts` |
| `npm run capability-hub:check` | `node scripts/capability-hub-check.mjs` |
| `npm run capability-import` | `npx tsx scripts/capability-import.ts` |
| `npm run capability-import:check` | `node scripts/capability-import-check.mjs` |
| `npm run capability-pack-readiness` | `npx tsx scripts/capability-pack-readiness.ts` |
| `npm run capability-pack-readiness:check` | `node scripts/capability-pack-readiness-check.mjs` |
| `npm run capability-packs` | `npx tsx scripts/capability-packs.ts` |
| `npm run capability-packs:check` | `node scripts/capability-packs-check.mjs` |
| `npm run capability-setup-executor` | `npx tsx scripts/capability-setup-executor.ts` |
| `npm run capability-setup-executor:check` | `node scripts/capability-setup-executor-check.mjs` |
| `npm run capability-setup-guide` | `npx tsx scripts/capability-setup-guide.ts` |
| `npm run capability-setup-guide:check` | `node scripts/capability-setup-guide-check.mjs` |
| `npm run capability-setup-queue` | `npx tsx scripts/capability-setup-queue.ts` |
| `npm run capability-setup-queue:check` | `node scripts/capability-setup-queue-check.mjs` |
| `npm run channel-experience-certification` | `npx tsx scripts/channel-experience-certification.ts` |
| `npm run channel-experience-certification:check` | `node scripts/channel-experience-certification-check.mjs` |
| `npm run channel-long-tail-activation` | `npx tsx scripts/channel-long-tail-activation.ts` |
| `npm run channel-long-tail-activation:check` | `node scripts/channel-long-tail-activation-check.mjs` |
| `npm run channel-mesh-consistency:check` | `node scripts/channel-mesh-consistency-check.mjs` |
| `npm run channels:install` | `npx tsx scripts/channel-install.ts` |
| `npm run cli` | `npm run build --silent && node bin/zavorth.js` |
| `npm run code:build` | `bun run --cwd packages/code/cli build --single --skip-install` |
| `npm run code:capabilities:smoke` | `node scripts/smoke-cli-capabilities.mjs` |
| `npm run code:cutover:smoke` | `node scripts/smoke-code-cutover.mjs` |
| `npm run code:dev` | `bun run --cwd packages/code dev` |
| `npm run code:dispatch:smoke` | `node scripts/smoke-code-dispatch.mjs` |
| `npm run code:ensure` | `node scripts/ensure-code-runtime.mjs` |
| `npm run code:entry:smoke` | `node scripts/smoke-entry-tui.mjs` |
| `npm run code:export` | `node scripts/sync-zavorth-code-from-sibling.mjs --export` |
| `npm run code:gateway:smoke` | `node scripts/smoke-product-gateway-routing.mjs` |
| `npm run code:install` | `bun install --cwd packages/code --ignore-scripts` |
| `npm run code:packaging:smoke` | `node scripts/smoke-code-packaging.mjs` |
| `npm run code:policy:smoke` | `node scripts/smoke-product-policy.mjs` |
| `npm run code:release:assemble` | `node scripts/assemble-code-binaries.mjs` |
| `npm run code:runtime-bridge:smoke` | `node scripts/smoke-runtime-bridge.mjs` |
| `npm run code:single-bin:smoke` | `node scripts/smoke-single-bin.mjs` |
| `npm run code:smoke` | `bun run --cwd packages/code scripts/smoke-code-workspace.mjs` |
| `npm run code:sync` | `node scripts/sync-zavorth-code-from-sibling.mjs` |
| `npm run code:toolchain:check` | `node scripts/check-code-toolchain.mjs` |
| `npm run code:typecheck` | `node scripts/code-typecheck.mjs` |
| `npm run code:typecheck:full` | `node scripts/code-typecheck.mjs --full` |
| `npm run codex-runtime-certification:check` | `node scripts/codex-runtime-certification-check.mjs` |
| `npm run command` | `node scripts/zavorth-command.mjs` |
| `npm run command:list` | `node scripts/zavorth-command.mjs --list` |
| `npm run companion:start` | `node apps/zavorth-companion/index.js` |
| `npm run cost-savings` | `node -e "const {CostSavingsDashboardService}=require('./dist/src/services/CostSavingsDashboardService.js'); console.log(JSON.stringify(new CostSavingsDashboardService().buildSnapshot(),null,2))"` |
| `npm run daily:certify` | `npm run zavorth:documentation-repo-final:check --silent` |
| `npm run dev` | `npx nodemon --watch src --ext ts --exec "npx tsx src/index.ts"` |
| `npm run dev:supervised` | `npx tsx src/host.ts` |
| `npm run doctor` | `npx tsx scripts/ops-doctor.ts` |
| `npm run dogfood:day0` | `node scripts/run-day0-dogfood-session.mjs` |
| `npm run dogfood:hermetic` | `node scripts/run-hermetic-dogfood-matrix.mjs` |
| `npm run dogfood:live:llm` | `node scripts/probe-live-llm.mjs` |
| `npm run effect-boundary:check` | `node scripts/effect-boundary-invariants-check.mjs` |
| `npm run go` | `npx tsx scripts/ops-go.ts` |
| `npm run governance-recipes` | `npx tsx scripts/governance-recipes.ts` |
| `npm run governance-recipes:check` | `node scripts/governance-recipes-check.mjs` |
| `npm run headless-mode:check` | `node scripts/headless-mode-check.mjs` |
| `npm run i18n:check` | `node scripts/i18n-check.mjs` |
| `npm run i18n:placeholder-check` | `node scripts/i18n-placeholder-check.mjs` |
| `npm run i18n:safety-check` | `node scripts/i18n-safety-check.mjs` |
| `npm run i18n:glossary-check` | `node scripts/i18n-glossary-check.mjs` |
| `npm run i18n:tm-check` | `node scripts/i18n-tm-check.mjs` |
| `npm run i18n:coverage` | `node scripts/i18n-coverage.mjs` |
| `npm run i18n:session-locale-test` | `node scripts/i18n-session-locale-test.mjs` |
| `npm run i18n:natural-aliases-test` | `node scripts/i18n-natural-aliases-test.mjs` |
| `npm run i18n:sync-gateway-catalogs` | `node scripts/sync-gateway-i18n-catalogs.mjs` |
| `npm run identity:hygiene` | `node scripts/zavorth-native-hygiene-check.mjs` |
| `npm run identity:public` | `node scripts/zavorth-public-identity-scan.mjs` |
| `npm run identity:single-root` | `node scripts/zavorth-single-root-check.mjs` |
| `npm run inspect-command:check` | `node scripts/inspect-command-check.mjs` |
| `npm run install-smoke:docker` | `bash scripts/zavorth-install-smoke-docker.sh` |
| `npm run installer-readiness:check` | `node scripts/installer-readiness-check.mjs` |
| `npm run installer-release:check` | `node scripts/installer-release-manifest.mjs --check` |
| `npm run installer-release:manifest` | `node scripts/installer-release-manifest.mjs --write` |
| `npm run knowledge:golden-path` | `npx tsx scripts/learned-knowledge-golden-path.ts` |
| `npm run knowledge:golden-path:check` | `node scripts/learned-knowledge-golden-path-check.mjs` |
| `npm run launch:live-cells` | `node scripts/launch-live-cells-record.mjs` |
| `npm run launch:ready:check` | `node scripts/launch-ready-check.mjs` |
| `npm run launch:ready:full` | `node scripts/launch-ready-check.mjs --require-full` |
| `npm run live-readiness-certification:check` | `node scripts/live-readiness-certification-check.mjs` |
| `npm run live-readiness-certify` | `npx tsx scripts/live-readiness-certify.ts` |
| `npm run live-readiness-certify:json` | `npx tsx scripts/live-readiness-certify.ts --json` |
| `npm run managed-config:check` | `node scripts/managed-config-check.mjs` |
| `npm run maturity:production-readiness` | `node scripts/maturity-production-readiness.mjs` |
| `npm run maturity:production-readiness:json` | `node scripts/maturity-production-readiness.mjs --json` |
| `npm run maturity:production-readiness:strict` | `node scripts/maturity-production-readiness.mjs --strict` |
| `npm run mcp` | `npx tsx scripts/zavorth-mcp.ts` |
| `npm run mcp:browser:doctor` | `npx tsx scripts/mcp-browser-doctor.ts` |
| `npm run memory-artifact-consistency:check` | `node scripts/memory-artifact-consistency-check.mjs` |
| `npm run mnemos:certify` | `npx tsx scripts/zavorth-mnemos-certification.ts` |
| `npm run mnemos:certify:check` | `node scripts/zavorth-mnemos-certification-check.mjs` |
| `npm run mnemos:certify:json` | `npx tsx scripts/zavorth-mnemos-certification.ts --json` |
| `npm run mnemos:dream-cycle` | `npx tsx scripts/mnemos-dream-cycle.ts` |
| `npm run mnemos:dream-cycle:check` | `npx jest tests/services/ZavorthDynamicMissionHarnessAndDreamCycle.test.ts --runInBand && node scripts/zavorth-dynamic-mission-dream-cycle-check.mjs` |
| `npm run mnemos:dream-cycle:json` | `npx tsx scripts/mnemos-dream-cycle.ts --json` |
| `npm run mnemos:fts` | `npx tsx scripts/zavorth-mnemos-fts-index.ts` |
| `npm run mnemos:ingest` | `npx tsx scripts/zavorth-mnemos-ingest.ts` |
| `npm run mnemos:ingest:check` | `node scripts/zavorth-mnemos-ingest-check.mjs` |
| `npm run mnemos:lifecycle` | `npx tsx scripts/zavorth-mnemos-lifecycle-hook.ts` |
| `npm run mnemos:lifecycle:check` | `node scripts/zavorth-mnemos-lifecycle-hooks-check.mjs` |
| `npm run mnemos:lint` | `npx tsx scripts/zavorth-mnemos-lint.ts` |
| `npm run mnemos:lint:check` | `node scripts/zavorth-mnemos-lint-check.mjs` |
| `npm run mnemos:procedural` | `npx tsx scripts/zavorth-mnemos-procedural-memory.ts` |
| `npm run mnemos:procedural:check` | `node scripts/zavorth-mnemos-procedural-memory-check.mjs` |
| `npm run mnemos:query` | `npx tsx scripts/zavorth-mnemos-query.ts` |
| `npm run mnemos:query:check` | `node scripts/zavorth-mnemos-query-check.mjs` |
| `npm run mnemos:query:json` | `npx tsx scripts/zavorth-mnemos-query.ts --json` |
| `npm run mnemos:ux` | `npx tsx scripts/zavorth-mnemos-memory-ux.ts` |
| `npm run mnemos:ux:check` | `node scripts/zavorth-mnemos-memory-ux-check.mjs` |
| `npm run natural-setup` | `npx tsx scripts/natural-setup.ts` |
| `npm run natural-setup:check` | `node scripts/natural-setup-check.mjs` |
| `npm run nodes:host` | `npx tsx scripts/node-mesh-host.ts` |
| `npm run openshell-sandbox-certification:check` | `node scripts/openshell-sandbox-certification-check.mjs` |
| `npm run operational-readiness-tooling:check` | `node scripts/operational-readiness-tooling-check.mjs` |
| `npm run phase3:check` | `npx tsc -p apps/zavorth-control-vite-shell/tsconfig.json --noEmit && npx jest --config jest.phase3.config.cjs --runInBand tests/services/PluginOsHttpApiService.test.ts tests/services/SkillRegistryOpsHttpApiService.test.ts && npm run test:zavorth-control:e2e && npm run zavorth-control-vite:build --silent` |
| `npm run phase4:check` | `npx tsc -p apps/zavorth-control-vite-shell/tsconfig.json --noEmit && npx jest --config jest.phase3.config.cjs --runInBand tests/services/media/ZavorthMediaUnfurlPipeline.test.ts tests/services/WebAppRuntimeInteractionRouteService.test.ts -t "media unfurl\|SSRF" && npm run phase3:check --silent` |
| `npm run phase5:check` | `npx tsc -p apps/zavorth-control-vite-shell/tsconfig.json --noEmit && npx jest --config jest.phase3.config.cjs --runInBand tests/services/CanvasWorkspaceHttpRoute.test.ts tests/services/CanvasWorkspaceService.test.ts tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts && npm run test:zavorth-control:e2e && npm run zavorth-control-vite:build --silent` |
| `npm run plugin-os:create` | `node bin/create-zavorth-plugin.js` |
| `npm run plugin-os:export-marketplace` | `node scripts/export-plugin-marketplace-remote.mjs` |
| `npm run postinstall` | `node scripts/ensure-code-runtime.mjs \|\| true` |
| `npm run premium-distribution:qa` | `node scripts/premium-distribution-qa-check.mjs` |
| `npm run product:launchers:build` | `npx tsc -p tsconfig.ops.json` |
| `npm run productization:check` | `node scripts/productization-contract-check.mjs` |
| `npm run provider-channel-smoke-proof:check` | `node scripts/provider-channel-smoke-proof-check.mjs` |
| `npm run provider-long-tail-activation` | `npx tsx scripts/provider-long-tail-activation.ts` |
| `npm run provider-long-tail-activation:check` | `node scripts/provider-long-tail-activation-check.mjs` |
| `npm run provider-mesh-readiness:check` | `node scripts/provider-mesh-readiness-check.mjs` |
| `npm run provider-mesh:check` | `node scripts/provider-mesh-check.mjs` |
| `npm run purity:hygiene` | `npx jest tests/hygiene/FreeTextFeatureRoutingHygiene.test.ts tests/services/honesty/FreeTextFeatureActivationResiduals.test.ts tests/services/honesty/UserExperienceIntentRouter.test.ts --no-coverage` |
| `npm run purity:package-c` | `npm run purity:hygiene` |
| `npm run qa:acp-live-bridge` | `node scripts/acp-live-bridge-check.mjs` |
| `npm run qa:acp-live-session` | `node scripts/acp-live-session-check.mjs` |
| `npm run qa:agent-team-compiler` | `node scripts/agent-team-compiler-check.mjs` |
| `npm run qa:architecture` | `npx tsx scripts/zavorth-architecture-scorecard.ts --require-pass` |
| `npm run qa:bench` | `npm run qa:bench:boot --silent && npm run qa:bench:runtime --silent && npm run qa:bench:sidecars --silent` |
| `npm run qa:bench:boot` | `npx tsx scripts/qa-benchmark.ts boot` |
| `npm run qa:bench:runtime` | `npx tsx scripts/qa-benchmark.ts runtime` |
| `npm run qa:bench:sidecars` | `npx tsx scripts/qa-benchmark.ts sidecars` |
| `npm run qa:blueprint-completion` | `node scripts/blueprint-completion-check.mjs` |
| `npm run qa:capability-activation-flow` | `node scripts/capability-activation-flow-check.mjs` |
| `npm run qa:capability-hub` | `node scripts/capability-hub-check.mjs` |
| `npm run qa:capability-import` | `node scripts/capability-import-check.mjs` |
| `npm run qa:capability-pack-readiness` | `node scripts/capability-pack-readiness-check.mjs` |
| `npm run qa:capability-packs` | `node scripts/capability-packs-check.mjs` |
| `npm run qa:capability-setup-executor` | `node scripts/capability-setup-executor-check.mjs` |
| `npm run qa:capability-setup-guide` | `node scripts/capability-setup-guide-check.mjs` |
| `npm run qa:capability-setup-queue` | `node scripts/capability-setup-queue-check.mjs` |
| `npm run qa:channel-experience-certification` | `node scripts/channel-experience-certification-check.mjs` |
| `npm run qa:channel-long-tail-activation` | `node scripts/channel-long-tail-activation-check.mjs` |
| `npm run qa:channel-mesh-consistency` | `node scripts/channel-mesh-consistency-check.mjs` |
| `npm run qa:check` | `node scripts/qa-check.mjs` |
| `npm run qa:ci:core` | `npm run security:secrets --silent && npm run build --silent && npm run qa:zavorthControl --silent && npm run qa:architecture && npm run architecture:hardening && npm run ops:qa -- --require-pass` |
| `npm run qa:codex-runtime-certification` | `node scripts/codex-runtime-certification-check.mjs` |
| `npm run qa:governance-recipes` | `node scripts/governance-recipes-check.mjs` |
| `npm run qa:i18n` | `npm run i18n:check` |
| `npm run qa:installer-readiness` | `node scripts/installer-readiness-check.mjs` |
| `npm run qa:installer-release` | `node scripts/installer-release-manifest.mjs --check` |
| `npm run qa:live-readiness-certification` | `node scripts/live-readiness-certification-check.mjs` |
| `npm run qa:memory-artifact-consistency` | `node scripts/memory-artifact-consistency-check.mjs` |
| `npm run qa:natural-setup` | `node scripts/natural-setup-check.mjs` |
| `npm run qa:openshell-sandbox-certification` | `node scripts/openshell-sandbox-certification-check.mjs` |
| `npm run qa:operational-readiness-tooling` | `node scripts/operational-readiness-tooling-check.mjs` |
| `npm run qa:plugin-os` | `node scripts/plugin-os-qa.mjs` |
| `npm run qa:productization` | `node scripts/productization-contract-check.mjs` |
| `npm run qa:provider-channel-smoke-proof` | `node scripts/provider-channel-smoke-proof-check.mjs` |
| `npm run qa:provider-long-tail-activation` | `node scripts/provider-long-tail-activation-check.mjs` |
| `npm run qa:provider-mesh` | `node scripts/provider-mesh-check.mjs` |
| `npm run qa:provider-mesh-readiness` | `node scripts/provider-mesh-readiness-check.mjs` |
| `npm run qa:regression` | `npx tsx scripts/qa-critical-regression.ts` |
| `npm run qa:release-certification` | `node scripts/release-certification-check.mjs` |
| `npm run qa:release-channels` | `node scripts/release-channels-check.mjs` |
| `npm run qa:run-observatory` | `node scripts/run-observatory-check.mjs` |
| `npm run qa:satellite-app-consistency` | `node scripts/satellite-app-consistency-check.mjs` |
| `npm run qa:skill-worker-mesh` | `node scripts/skill-worker-mesh-qa.mjs` |
| `npm run qa:source-agent-runtime-bridge` | `node scripts/source-agent-runtime-bridge-check.mjs` |
| `npm run qa:source-memory-document-terminal-pack` | `npx jest tests/services/SourceMemoryDocumentTerminalPackService.test.ts --runInBand && node scripts/source-memory-document-terminal-pack-check.mjs` |
| `npm run qa:speech-voice-live-plane` | `node scripts/speech-voice-live-plane-check.mjs` |
| `npm run qa:zavorth-active-mission-ux` | `node scripts/zavorth-active-mission-ux-check.mjs` |
| `npm run qa:zavorth-adaptive-learning-os` | `npm run runtime:check --silent && node scripts/zavorth-adaptive-learning-os-check.mjs` |
| `npm run qa:zavorth-agent-kernel` | `npm run runtime:check --silent && npx jest tests/services/ZavorthIntentDecisionService.test.ts tests/services/ZavorthPerformanceMemoryService.test.ts tests/services/ZavorthAgentKernelSnapshotService.test.ts tests/runtime/agent/AgentRunKernelSnapshotBinding.test.ts --runInBand && node scripts/zavorth-agent-kernel-check.mjs && npm run zavorth:home-clean-install:check --silent` |
| `npm run qa:zavorth-approval-action-cards-ux` | `node scripts/zavorth-approval-action-cards-ux-check.mjs` |
| `npm run qa:zavorth-apps-satellite-nodes` | `node scripts/zavorth-apps-satellite-nodes-check.mjs` |
| `npm run qa:zavorth-capability-absorption` | `node scripts/zavorth-capability-absorption-check.mjs` |
| `npm run qa:zavorth-capability-usage-docs` | `npm run runtime:check --silent && npx jest tests/services/ZavorthCapabilityUsageDocsService.test.ts tests/services/ZavorthCapabilityActionSurfaceService.test.ts --runInBand && npm run zavorth:capability-usage-docs:check --silent` |
| `npm run qa:zavorth-channel-deepening` | `node scripts/zavorth-channel-deepening-check.mjs` |
| `npm run qa:zavorth-cli-final-product-polish` | `node scripts/zavorth-cli-final-product-polish-check.mjs` |
| `npm run qa:zavorth-control-final-product-polish` | `node scripts/zavorth-control-final-product-polish-check.mjs` |
| `npm run qa:zavorth-daily-product-quiet-autonomy` | `npm run runtime:check --silent && npx jest tests/services/ZavorthDailyProductQuietAutonomyService.test.ts tests/services/ZavorthAgentKernelSnapshotService.test.ts tests/cli/hud/ZavorthCliHudCommand.test.ts --runInBand && npm run zavorth:daily-product:check --silent` |
| `npm run qa:zavorth-ensemble` | `node scripts/zavorth-ensemble-official-check.mjs` |
| `npm run qa:zavorth-ensemble-benchmark` | `node scripts/zavorth-ensemble-scale-benchmark-check.mjs` |
| `npm run qa:zavorth-extension-plugin-sdk` | `node scripts/zavorth-extension-plugin-sdk-check.mjs` |
| `npm run qa:zavorth-golden-path` | `node scripts/zavorth-golden-path.mjs` |
| `npm run qa:zavorth-governed-subagents` | `node scripts/zavorth-governed-subagents-check.mjs` |
| `npm run qa:zavorth-large-skill-absorption` | `node scripts/zavorth-large-skill-absorption-check.mjs` |
| `npm run qa:zavorth-learned-knowledge-golden-path` | `npx tsx scripts/learned-knowledge-golden-path.ts` |
| `npm run qa:zavorth-native-capability-certification` | `npm run runtime:check --silent && npx jest tests/services/ZavorthNativeCapabilityCertificationService.test.ts tests/cli/ZavorthDailyOpsCommand.test.ts --runInBand && npm run zavorth:native-capability-certification:check --silent` |
| `npm run qa:zavorth-native-companion-device-pack` | `node scripts/zavorth-native-companion-device-pack-check.mjs` |
| `npm run qa:zavorth-native-convergence` | `npm run runtime:check --silent && npx jest tests/services/ZavorthNativeConvergenceService.test.ts tests/runtime/actions/ZavorthActionHarness.test.ts tests/cli/ZavorthActionHarnessCommand.test.ts tests/services/ProviderLongTailActivationService.test.ts tests/services/ChannelLongTailActivationService.test.ts tests/services/ZavorthMnemosFtsIndexService.test.ts tests/services/ZavorthNativeLearningLoopService.test.ts tests/services/SkillCuratorPlaneService.test.ts tests/services/SwarmScalePlaneService.test.ts tests/services/SandboxExecutionReceiptService.test.ts tests/services/VoiceWakeRuntimeService.test.ts --runInBand && node scripts/zavorth-native-convergence-check.mjs && node scripts/zavorth-native-convergence-hygiene-check.mjs` |
| `npm run qa:zavorth-native-intelligence-pack` | `node scripts/zavorth-native-intelligence-pack-check.mjs` |
| `npm run qa:zavorth-native-learning-loop` | `node scripts/zavorth-native-learning-loop-check.mjs` |
| `npm run qa:zavorth-natural-action-harness` | `npm run runtime:check --silent && npx jest tests/runtime/actions/ZavorthActionHarness.test.ts tests/tools/ZavorthActionTool.test.ts tests/cli/ZavorthActionHarnessCommand.test.ts tests/cli/ZavorthSkillsGovernanceCommand.test.ts tests/services/ChannelGovernanceEnvelopeService.test.ts tests/bootstrap/bootstrapToolRuntime.test.ts tests/cognitive-firewall/ToolGatekeeper.test.ts tests/runtime/agent/ToolGroupCatalog.test.ts --runInBand` |
| `npm run qa:zavorth-operational-refinement` | `npm run runtime:check --silent && npx jest tests/services/ZavorthOperationalRefinementService.test.ts --runInBand && node scripts/zavorth-operational-refinement-check.mjs` |
| `npm run qa:zavorth-perception-device-control-completion` | `node scripts/zavorth-perception-device-control-completion-check.mjs` |
| `npm run qa:zavorth-product-certification` | `npm run runtime:check --silent && npm run release:scan --silent && npm run qa:zavorth-agent-kernel --silent && npm run qa:zavorth-channel-live-canary --silent && npm run zavorth:cli-hud:check --silent && npm run qa:zavorthControl-streaming-e2e --silent && npx jest tests/services/ZavorthProductCertificationService.test.ts --runInBand && node scripts/zavorth-product-certification-check.mjs` |
| `npm run qa:zavorth-product-demo` | `node scripts/zavorth-product-demo-check.mjs` |
| `npm run qa:zavorth-product-excellence` | `npm run runtime:check --silent && npx jest tests/services/ZavorthProductExcellenceService.test.ts tests/services/ZavorthNativeCapabilityCertificationService.test.ts tests/services/ZavorthA2UIService.test.ts tests/services/ZavorthAppsSatelliteNodesService.test.ts tests/services/VoiceWakeRuntimeService.test.ts --runInBand && npm run zavorth:product-excellence:check --silent` |
| `npm run qa:zavorth-product-hardening` | `npm run runtime:check --silent && npx jest tests/services/ZavorthProductHardeningService.test.ts tests/services/ZavorthOperationalRefinementService.test.ts tests/services/ZavorthNativeConvergenceService.test.ts tests/cli/setup-studio/ZavorthSetupStudioCommand.test.ts --runInBand && node scripts/zavorth-product-hardening-check.mjs && npm run zavorth-control-vite:check --silent` |
| `npm run qa:zavorth-product-qa-live` | `node scripts/zavorth-product-qa-live-check.mjs` |
| `npm run qa:zavorth-provider-model-catalog` | `node scripts/zavorth-provider-model-catalog-check.mjs` |
| `npm run qa:zavorth-provider-readiness` | `node scripts/zavorth-provider-readiness-matrix-check.mjs` |
| `npm run qa:zavorth-release-hardening` | `node scripts/zavorth-release-hardening-check.mjs` |
| `npm run qa:zavorth-sandbox-lifecycle` | `node scripts/zavorth-sandbox-lifecycle-check.mjs` |
| `npm run qa:zavorth-sensitive-action-flow-ux` | `node scripts/zavorth-sensitive-action-flow-ux-check.mjs` |
| `npm run qa:zavorth-setup-demo` | `node scripts/zavorth-setup-demo-check.mjs` |
| `npm run qa:zavorth-skill-curator-live-loop` | `node scripts/zavorth-skill-curator-live-loop-check.mjs` |
| `npm run qa:zavorth-skill-ecosystem-pack` | `node scripts/zavorth-skill-ecosystem-pack-check.mjs` |
| `npm run qa:zavorth-swarm-scale-plane` | `npm run runtime:check --silent && npx jest tests/services/SwarmScalePlaneService.test.ts tests/runtime/agent/SwarmWorkloadAssessmentService.test.ts tests/runtime/agent/AgentRunServiceSwarmEscalation.test.ts tests/domain/surface/presentation/web-app/WebAppRuntimeRouteService.experimental.test.ts --runInBand && node scripts/zavorth-swarm-scale-plane-check.mjs` |
| `npm run qa:zavorth-terminal-backends` | `node scripts/zavorth-terminal-backends-check.mjs` |
| `npm run qa:zavorth-transaction-approval` | `node scripts/zavorth-transaction-approval-gate-check.mjs` |
| `npm run qa:zavorth-transaction-certification` | `node scripts/zavorth-transaction-certification-matrix-check.mjs` |
| `npm run qa:zavorth-transaction-connector` | `node scripts/zavorth-transaction-connector-registry-check.mjs` |
| `npm run qa:zavorth-transaction-credential` | `node scripts/zavorth-transaction-credential-vault-check.mjs` |
| `npm run qa:zavorth-transaction-intent` | `node scripts/zavorth-transaction-intent-model-check.mjs` |
| `npm run qa:zavorth-transaction-live-activation-review` | `node scripts/zavorth-transaction-activation-review-check.mjs` |
| `npm run qa:zavorth-transaction-live-candidate` | `node scripts/zavorth-transaction-live-candidate-check.mjs` |
| `npm run qa:zavorth-transaction-live-executor-gate` | `node scripts/zavorth-transaction-live-executor-gate-check.mjs` |
| `npm run qa:zavorth-transaction-live-micro-rollout-certification` | `node scripts/zavorth-transaction-micro-rollout-check.mjs` |
| `npm run qa:zavorth-transaction-preview` | `node scripts/zavorth-transaction-preview-engine-check.mjs` |
| `npm run qa:zavorth-transaction-runtime` | `node scripts/zavorth-transaction-runtime-gateway-check.mjs` |
| `npm run qa:zavorth-transaction-sandbox-adapter-certification` | `node scripts/zavorth-transaction-sandbox-adapter-check.mjs` |
| `npm run qa:zavorth-transaction-sandbox-controlled-executor` | `node scripts/zavorth-transaction-controlled-executor-check.mjs` |
| `npm run qa:zavorth-transaction-surface` | `node scripts/zavorth-transaction-surface-controls-check.mjs` |
| `npm run qa:zavorth-universal-skill-bridge` | `node scripts/zavorth-universal-skill-bridge-check.mjs` |
| `npm run qa:zavorth-universal-skill-bridge-activation` | `node scripts/zavorth-universal-skill-bridge-activation-check.mjs` |
| `npm run qa:zavorth-universal-skill-bridge-registry` | `node scripts/zavorth-universal-skill-bridge-registry-check.mjs` |
| `npm run qa:zavorth-universal-skill-expansion` | `node scripts/zavorth-universal-skill-expansion-check.mjs` |
| `npm run qa:zavorth-universal-skill-expansion-qa` | `node scripts/zavorth-universal-skill-expansion-qa-check.mjs` |
| `npm run qa:zavorth-universal-skill-import` | `node scripts/zavorth-universal-skill-import-check.mjs` |
| `npm run qa:zavorth-universal-skill-intake` | `node scripts/zavorth-universal-skill-intake-check.mjs` |
| `npm run qa:zavorth-universal-skill-real-source-onboarding` | `node scripts/zavorth-universal-skill-real-source-onboarding-check.mjs` |
| `npm run qa:zavorth-universal-skill-scale-hardening` | `node scripts/zavorth-universal-skill-scale-hardening-check.mjs` |
| `npm run qa:zavorthControl` | `npm run zavorth-control:check --silent && npm run ai-gateway:check --silent && npm run runtime-api-v1:check --silent && npm run qa:zavorthControl-response-cortex --silent && npm run qa:zavorthControl-provider-cockpit-visual --silent && npm run qa:zavorthControl-provider-cockpit-live --silent && npm run qa:zavorthControl-chat-visual --silent && npm run qa:zavorthControl-composer-affordances --silent && npm run qa:zavorthControl-browser-preview --silent && npm run qa:zavorthControl-dashboard-visual --silent && npm run qa:zavorthControl-real --silent && npm run qa:zavorthControl-cockpit --silent && npm run qa:zavorthControl-cockpit-memory-e2e --silent && npm run qa:zavorthControl-consolidated-e2e --silent` |
| `npm run qa:zavorthControl-browser-preview` | `npx tsx scripts/zavorthControl-browser-preview.ts --fixture=all --out=.tmp/zavorthControl-browser-preview && npx jest tests/ai-gateway/zavorthControl/ZavorthControlBrowserPreview.test.ts --runInBand` |
| `npm run qa:zavorthControl-chat-visual` | `npx tsx scripts/zavorthControl-chat-visual-qa.ts --require-pass` |
| `npm run qa:zavorthControl-cockpit` | `npm run ai-gateway:check --silent && jest tests/services/ZavorthControlFinalProductPolishService.test.ts tests/services/ZavorthControlVisualQaService.test.ts --runInBand` |
| `npm run qa:zavorthControl-cockpit-memory-e2e` | `npm run zavorth-control-vite:build --silent && node scripts/zavorth-control-cockpit-memory-e2e-check.mjs` |
| `npm run qa:zavorthControl-composer-affordances` | `npm run ai-gateway:check --silent` |
| `npm run qa:zavorthControl-consolidated-e2e` | `npm run zavorth-control-vite:build --silent && node scripts/zavorth-control-consolidated-e2e-check.mjs` |
| `npm run qa:zavorthControl-dashboard-visual` | `npm run zavorth-control-vite:build --silent && node scripts/zavorth-control-responsive-visual-qa-check.mjs` |
| `npm run qa:zavorthControl-live-chat` | `npx tsx scripts/zavorthControl-live-chat-qa.ts --allow-send --require-live --require-pass` |
| `npm run qa:zavorthControl-live-composer` | `npx tsx scripts/dashboard-live-composer-affordances-qa.ts --allow-send --require-live --require-pass` |
| `npm run qa:zavorthControl-live-visual` | `npx tsx scripts/zavorthControl-live-visual-qa.ts --require-pass` |
| `npm run qa:zavorthControl-provider-cockpit-live` | `npx tsx scripts/zavorthControl-provider-live-smoke.ts --require-pass` |
| `npm run qa:zavorthControl-provider-cockpit-visual` | `npx tsx scripts/zavorthControl-provider-visual-qa.ts --require-pass` |
| `npm run qa:zavorthControl-real` | `npx tsx scripts/dashboard-real-flow-qa.ts --require-pass && npx jest tests/ai-gateway/zavorthControl/ZavorthControlVisualRealQa.test.ts --runInBand` |
| `npm run qa:zavorthControl-response-cortex` | `npm run runtime-api-v1:check --silent` |
| `npm run qa:zavorthControl-streaming-e2e` | `npm run zavorth-control-vite:build --silent && npx tsx scripts/zavorth-control-streaming-e2e.ts --require-pass` |
| `npm run release-certification:check` | `node scripts/release-certification-check.mjs` |
| `npm run release-certify` | `npx tsx scripts/release-certify.ts` |
| `npm run release-certify:json` | `npx tsx scripts/release-certify.ts --json` |
| `npm run release-channels:check` | `node scripts/release-channels-check.mjs` |
| `npm run release-readiness-doctor` | `npx tsx scripts/release-readiness-doctor.ts` |
| `npm run release-readiness-doctor:json` | `npx tsx scripts/release-readiness-doctor.ts --json` |
| `npm run release:check` | `node scripts/zavorth-release-check.mjs` |
| `npm run release:scan` | `npx tsx scripts/release-hygiene-scan.ts` |
| `npm run retention:check` | `node scripts/retention-log.mjs --check` |
| `npm run retention:day1` | `node scripts/schedule-day1-retention.mjs` |
| `npm run run-observatory:check` | `node scripts/run-observatory-check.mjs` |
| `npm run sandbox:doctor` | `npx tsx scripts/zavorth-sandbox.ts --doctor` |
| `npm run sandbox:doctor:smoke` | `npx tsx scripts/zavorth-sandbox.ts --doctor --smoke --require-pass` |
| `npm run satellite-app-consistency:check` | `node scripts/satellite-app-consistency-check.mjs` |
| `npm run sdk:exports` | `node scripts/generate-package-exports.mjs --write` |
| `npm run security:audit` | `node scripts/security-ci-check.mjs` |
| `npm run security:baseline` | `npx tsx scripts/security-continuous.ts --update-baseline` |
| `npm run security:ci` | `node scripts/security-ci-check.mjs` |
| `npm run security:continuous` | `npx tsx scripts/security-continuous.ts` |
| `npm run security:doctor` | `npx tsx scripts/security-doctor.ts` |
| `npm run security:hooks:install` | `node scripts/install-git-security-hooks.mjs --install` |
| `npm run security:precommit` | `npm run security:secrets --silent && npm run security:supply-chain --silent` |
| `npm run security:prepush` | `npm run security:ci` |
| `npm run security:preset` | `npx tsx scripts/security-preset.ts` |
| `npm run security:secrets` | `node scripts/secret-guard-check.mjs` |
| `npm run security:supply-chain` | `node scripts/supply-chain-guard.mjs` |
| `npm run sidecars:bootstrap` | `npx tsx scripts/sidecar-docker-bootstrap.ts` |
| `npm run skill-registry:ops` | `node scripts/skill-registry-ops-smoke.mjs` |
| `npm run skill-registry:ops:test` | `npx jest tests/services/SkillRegistryOpsService.test.ts tests/services/SkillRegistryOpsHttpApiService.test.ts --forceExit --testPathIgnorePatterns=[] --runInBand` |
| `npm run source-agent-runtime-bridge` | `npx tsx scripts/source-agent-runtime-bridge.ts` |
| `npm run source-agent-runtime-bridge:check` | `node scripts/source-agent-runtime-bridge-check.mjs` |
| `npm run source-agent-runtime-bridge:json` | `npx tsx scripts/source-agent-runtime-bridge.ts --json` |
| `npm run source-memory-document-terminal-pack` | `npx tsx scripts/source-memory-document-terminal-pack.ts` |
| `npm run source-memory-document-terminal-pack:check` | `node scripts/source-memory-document-terminal-pack-check.mjs` |
| `npm run source-memory-document-terminal-pack:json` | `npx tsx scripts/source-memory-document-terminal-pack.ts --json` |
| `npm run speech-voice-live-plane` | `npx tsx scripts/speech-voice-live-plane.ts` |
| `npm run speech-voice-live-plane:check` | `node scripts/speech-voice-live-plane-check.mjs` |
| `npm run standalone:build` | `npx tsx scripts/build-standalone.ts` |
| `npm run status` | `npx tsx scripts/access-readiness.ts` |
| `npm run surfaces:check` | `node scripts/check-surface-syntax.mjs` |
| `npm run terminal-presentation:check` | `node scripts/terminal-presentation-check.mjs` |
| `npm run typecheck` | `npm run runtime:check --silent` |
| `npm run update:rollback:check` | `node scripts/check-update-rollback.mjs` |
| `npm run value:code-loop` | `npx tsx scripts/code-daily-loop-run.ts` |
| `npm run value:continuity` | `npx tsx scripts/continuity-return-run.ts` |
| `npm run value:killer` | `npx tsx scripts/killer-missions-run.ts` |
| `npm run value:memory-drafts` | `npx tsx scripts/memory-drafts-run.ts` |
| `npm run value:test-all` | `node scripts/value-test-all.mjs` |
| `npm run value:ttfu` | `npx tsx scripts/value-ttfu-run.ts` |
| `npm run whatsapp-bridge` | `npx tsx scripts/zavorth-whatsapp-bridge.ts` |
| `npm run whatsapp-bridge:start` | `npx tsx scripts/zavorth-whatsapp-bridge.ts start` |
| `npm run whatsapp-bridge:status` | `npx tsx scripts/zavorth-whatsapp-bridge.ts status --json` |
| `npm run workspace:check` | `npm run runtime:check && npm run runtime-api-v1:check && npm run security:secrets && npm run effect-boundary:check && npm run identity:public && npm run identity:single-root && npm run productization:check && npm run zavorth:productization-protected-runtime:check && npm run zavorth:gateway-spine:check && npm run zavorth:unified-onboarding:check && npm run zavorth:experience-profiles:check && npm run zavorth:conversational-setup:check && npm run zavorth:guided-missions:check && npm run zavorth:capability-store:check && npm run zavorth:do-it-with-me:check && npm run zavorth:trust-panel:check && npm run zavorth:autonomy-slider:check && npm run zavorth:model-cost-guard:check && npm run zavorth:effort-control:check && npm run zavorth:dynamic-workflows:check && npm run zavorth:sensitive-action-flow:check && npm run zavorth:sensitive-action-flow-ux:check && npm run zavorth:active-mission-ux:check && npm run zavorth:approval-action-cards-ux:check && npm run zavorth:zavorthControl-daily-use-polish:check && npm run zavorth:user-ready-surface:check && npm run zavorth:zavorthControl-responsive-visual-qa:check && npm run zavorth:provider-readiness:check && npm run zavorth:provider-cockpit:check && npm run zavorth:provider-selection:check && npm run zavorth:provider-preference:check && npm run zavorth:provider-zavorthControl-ux:check && npm run zavorth:visual-receipts:check && npm run zavorth:visual-receipts-v2:check && npm run zavorth:satellite-approval-companion:check && npm run zavorth:natural-runtime-questions:check && npm run zavorth:zavorthControl-experience-home:check && npm run zavorth:personal-flow:check && npm run zavorth:developer-flow:check && npm run zavorth:business-flow:check && npm run zavorth:product-qa:check && npm run zavorth:cli-experience-consistency:check && npm run zavorth:experience-layer-daily-use-certification:check && npm run zavorth:zavorthControl-visual-approval:check && npm run zavorth:provider-cockpit-visual:check && npm run capability-hub:check && npm run governance-recipes:check && npm run natural-setup:check && npm run capability-import:check && npm run capability-activation-flow:check && npm run capability-packs:check && npm run capability-pack-readiness:check && npm run capability-setup-guide:check && npm run capability-setup-queue:check && npm run capability-setup-executor:check && node scripts/capability-console-check.mjs && node scripts/capability-natural-operator-check.mjs && node scripts/capability-hub-completion-check.mjs && node scripts/intelligence-fabric-check.mjs && node scripts/practical-agency-check.mjs && node scripts/agent-os-check.mjs && node scripts/operational-maturity-check.mjs && npm run zavorth:maturity:check --silent && npm run zavorth:live-host:check --silent && npm run zavorth:provider-live-canary:check --silent && npm run zavorth:model-provider-experience:check --silent && npm run zavorth:data-lifecycle:check --silent && npm run zavorth:zavorthControl-visual-qa:check --silent && npm run zavorth:hallucination-mitigation:check --silent && npm run zavorth:native-intelligence-pack:check --silent && npm run zavorth:governed-subagents:check --silent && npm run zavorth:large-skill-absorption:check --silent && npm run zavorth:subagents:check --silent && npm run zavorth:natural-invocation:check --silent && npm run zavorth:skill-absorption-materialize:check --silent && npm run zavorth:agent-skill-capability-certification:check --silent && npm run zavorth:subagent-skill-live-completion:check --silent && npm run zavorth:scheduler-perception-device-live-completion:check --silent && npm run zavorth:perception-device-control-completion:check --silent && npm run zavorth:zavorthControl-final-product-polish:check --silent && npm run zavorth:cli-final-product-polish:check --silent && npm run zavorth:live-certification-matrix:check --silent && npm run zavorth:documentation-repo-final:check --silent && npm run zavorth:sandbox-lifecycle:check --silent && npm run zavorth:end-to-end-mission-flow-public-runtime-certification:check --silent && npm run zavorth:live-readiness-evidence-proof-pack:check --silent && node scripts/zavorth-agent-capability-assimilation-check.mjs && node scripts/zavorth-reasoning-action-patterns-check.mjs && node scripts/zavorth-context-recovery-assimilation-check.mjs && node scripts/zavorth-tool-orchestration-verification-check.mjs && node scripts/zavorth-cross-surface-runtime-projection-check.mjs && node scripts/zavorth-operational-rollout-eval-check.mjs && node scripts/zavorth-ux-rollout-evidence-canary-check.mjs && node scripts/zavorth-live-canary-adapter-review-check.mjs && node scripts/zavorth-live-canary-apply-gate-check.mjs && node scripts/zavorth-live-canary-executor-check.mjs && node scripts/zavorth-channel-capability-awareness-check.mjs && npm run zavorth:channel-connection-playbook:check --silent && npm run zavorth:session-command-backends:check --silent && npm run zavorth:setup-playbooks:check --silent && npm run zavorth:native-evolution-runtime-mcp:check --silent && npm run zavorth:daily-capability-flow:check --silent && npm run zavorth:daily-product-experience:check --silent && npm run zavorth:native-autonomy-spine:check --silent && node scripts/zavorth-governed-scheduled-tasks-check.mjs && node scripts/zavorth-scheduled-task-runtime-check.mjs && node scripts/zavorth-scheduled-task-persistence-check.mjs && node scripts/zavorth-scheduled-task-surfaces-check.mjs && node scripts/zavorth-scheduled-task-operational-guard-check.mjs && node scripts/zavorth-scheduled-task-live-tick-certification-check.mjs && node scripts/zavorth-scheduled-task-daily-ops-readiness-check.mjs && node scripts/zavorth-temporal-autonomy-daily-use-certification-check.mjs && node scripts/zavorth-vision-control-plane-check.mjs && node scripts/zavorth-browser-vision-bridge-check.mjs && node scripts/zavorth-computer-control-plane-check.mjs && node scripts/zavorth-android-adb-bridge-check.mjs && node scripts/zavorth-perception-invocation-check.mjs && node scripts/zavorth-perception-certification-check.mjs && npm run zavorth:universal-skill-intake:check --silent && npm run zavorth:universal-skill-import:check --silent && npm run zavorth:universal-skill-bridge:check --silent && npm run zavorth:universal-skill-bridge-registry:check --silent && npm run zavorth:universal-skill-bridge-activation:check --silent && npm run zavorth:universal-skill-expansion:check --silent && npm run zavorth:universal-skill-expansion-qa:check --silent && npm run zavorth:universal-skill-real-source-onboarding:check --silent && npm run zavorth:universal-skill-scale-hardening:check --silent && npm run zavorth:universal-skill-approved-zavorthControl-canary:check --silent && node scripts/sales-pack-productization-check.mjs && npm run identity:hygiene && npm run surfaces:check && npm run architecture:boundaries && npm run architecture:ddd:check && npm run architecture:hardening && npm run architecture:lazy-loading && npm run architecture:event-first && npm run architecture:contracts && npm run architecture:activation && npm run architecture:activation-ledger && npm run architecture:activation-replay && npm run architecture:retention && npm run zavorth:memory-learning-loop:check --silent` |
| `npm run zavorth-control-vite:build` | `npm run zavorth-control-vite:sync --silent && vite build --config apps/zavorth-control-vite-shell/vite.config.mjs && node scripts/sync-zavorth-control-vite-assets.mjs --after-build` |
| `npm run zavorth-control-vite:check` | `npm run zavorth-control-vite:build --silent && npm run zavorth:zavorthControl-design-system:check --silent` |
| `npm run zavorth-control-vite:sync` | `node scripts/sync-zavorth-control-vite-assets.mjs` |
| `npm run zavorth-control:check` | `node scripts/check-surface-syntax.mjs --target=zavorth-control` |
| `npm run zavorth-desktop:build` | `npm --prefix apps/zavorth-desktop run build --silent` |
| `npm run zavorth-desktop:check` | `npm run zavorth-desktop:build --silent && node scripts/zavorth-desktop-setup-check.mjs` |
| `npm run zavorth-desktop:dev` | `npm --prefix apps/zavorth-desktop run dev --silent` |
| `npm run zavorth-ensemble:benchmark` | `npx tsx scripts/zavorth-ensemble-scale-benchmark.ts` |
| `npm run zavorth-ensemble:benchmark:check` | `node scripts/zavorth-ensemble-scale-benchmark-check.mjs` |
| `npm run zavorth-ensemble:benchmark:json` | `npx tsx scripts/zavorth-ensemble-scale-benchmark.ts --json` |
| `npm run zavorth-ensemble:check` | `node scripts/zavorth-ensemble-official-check.mjs` |
| `npm run zavorth-native-companion-device-pack` | `npx tsx scripts/zavorth-native-companion-device-pack.ts` |
| `npm run zavorth-native-companion-device-pack:check` | `node scripts/zavorth-native-companion-device-pack-check.mjs` |
| `npm run zavorth-native-companion-device-pack:json` | `npx tsx scripts/zavorth-native-companion-device-pack.ts --json` |
| `npm run zavorth-setup:build` | `npm --prefix apps/zavorth-setup run build --silent` |
| `npm run zavorth-setup:check` | `npm run zavorth-setup:build --silent` |
| `npm run zavorth-setup:dev` | `npm --prefix apps/zavorth-setup run dev --silent` |
| `npm run zavorth-skill-ecosystem-pack` | `npx tsx scripts/zavorth-skill-ecosystem-pack.ts` |
| `npm run zavorth-skill-ecosystem-pack:check` | `node scripts/zavorth-skill-ecosystem-pack-check.mjs` |
| `npm run zavorth-skill-ecosystem-pack:json` | `npx tsx scripts/zavorth-skill-ecosystem-pack.ts --json` |
| `npm run zavorth:active-mission-ux:check` | `node scripts/zavorth-active-mission-ux-check.mjs` |
| `npm run zavorth:adaptive-learning-os` | `npx tsx scripts/zavorth-adaptive-learning-os.ts` |
| `npm run zavorth:adaptive-learning-os:check` | `node scripts/zavorth-adaptive-learning-os-check.mjs` |
| `npm run zavorth:adaptive-learning-os:json` | `npx tsx scripts/zavorth-adaptive-learning-os.ts --json` |
| `npm run zavorth:agent-kernel:json` | `npx tsx scripts/zavorth-agent-kernel.ts --json` |
| `npm run zavorth:agent-review` | `npx tsx scripts/zavorth-agent-review.ts` |
| `npm run zavorth:agent-review:check` | `node scripts/zavorth-agent-review-check.mjs` |
| `npm run zavorth:agent-skill-capability-certification` | `npx tsx scripts/zavorth-agent-skill-capability-certification.ts` |
| `npm run zavorth:agent-skill-capability-certification:check` | `node scripts/zavorth-agent-skill-capability-certification-check.mjs` |
| `npm run zavorth:approval-action-cards-ux:check` | `node scripts/zavorth-approval-action-cards-ux-check.mjs` |
| `npm run zavorth:apps-satellite-nodes:check` | `node scripts/zavorth-apps-satellite-nodes-check.mjs` |
| `npm run zavorth:autonomy-slider:check` | `node scripts/zavorth-autonomy-slider-check.mjs` |
| `npm run zavorth:batch-workload:check` | `npx jest tests/services/ZavorthBatchWorkloadService.test.ts --runInBand` |
| `npm run zavorth:business-flow:check` | `node scripts/zavorth-business-flow-check.mjs` |
| `npm run zavorth:capability-absorption` | `npx tsx scripts/zavorth-capability-absorption.ts` |
| `npm run zavorth:capability-absorption:check` | `node scripts/zavorth-capability-absorption-check.mjs` |
| `npm run zavorth:capability-absorption:json` | `npx tsx scripts/zavorth-capability-absorption.ts --json` |
| `npm run zavorth:capability-action-exposure` | `npx tsx scripts/zavorth-capability-action-exposure.ts` |
| `npm run zavorth:capability-action-surface` | `npx tsx scripts/zavorth-capability-action-surface.ts` |
| `npm run zavorth:capability-adapters` | `npx tsx scripts/zavorth-capability-adapters.ts` |
| `npm run zavorth:capability-adapters:check` | `node scripts/zavorth-capability-adapters-check.mjs` |
| `npm run zavorth:capability-atlas:json` | `npx tsx scripts/zavorth-capability-atlas.ts --json` |
| `npm run zavorth:capability-candidates` | `npx tsx scripts/zavorth-capability-candidates.ts` |
| `npm run zavorth:capability-certification` | `npx tsx scripts/zavorth-capability-certification.ts` |
| `npm run zavorth:capability-certification:check` | `node scripts/zavorth-capability-certification-check.mjs` |
| `npm run zavorth:capability-mesh` | `npx tsx scripts/zavorth-capability-mesh.ts` |
| `npm run zavorth:capability-mesh:check` | `node scripts/zavorth-capability-mesh-check.mjs` |
| `npm run zavorth:capability-mesh:json` | `npx tsx scripts/zavorth-capability-mesh.ts --json` |
| `npm run zavorth:capability-prototypes` | `npx tsx scripts/zavorth-capability-prototypes.ts` |
| `npm run zavorth:capability-provider-registry` | `npx tsx scripts/zavorth-capability-provider-registry.ts` |
| `npm run zavorth:capability-provider-registry:check` | `node scripts/zavorth-capability-provider-registry-check.mjs` |
| `npm run zavorth:capability-provider-registry:json` | `npx tsx scripts/zavorth-capability-provider-registry.ts --json` |
| `npm run zavorth:capability-store:check` | `node scripts/zavorth-capability-store-check.mjs` |
| `npm run zavorth:capability-usage-docs:check` | `node scripts/zavorth-capability-usage-docs-check.mjs` |
| `npm run zavorth:capability-verification` | `npx tsx scripts/zavorth-capability-verification.ts` |
| `npm run zavorth:channel-capability-atlas:json` | `npx tsx scripts/zavorth-channel-capability-atlas.ts --json` |
| `npm run zavorth:channel-connection-playbook` | `npx tsx scripts/zavorth-channel-connection-playbook.ts` |
| `npm run zavorth:channel-connection-playbook:check` | `node scripts/zavorth-channel-connection-playbook-check.mjs` |
| `npm run zavorth:channel-connection-playbook:json` | `npx tsx scripts/zavorth-channel-connection-playbook.ts --json` |
| `npm run zavorth:channel-deepening` | `npx tsx scripts/zavorth-channel-deepening.ts` |
| `npm run zavorth:channel-deepening:check` | `node scripts/zavorth-channel-deepening-check.mjs` |
| `npm run zavorth:channel-deepening:json` | `npx tsx scripts/zavorth-channel-deepening.ts --json` |
| `npm run zavorth:channel-messaging-bridge` | `npx tsx scripts/zavorth-channel-messaging-bridge.ts` |
| `npm run zavorth:channel-messaging-bridge:check` | `node scripts/zavorth-channel-messaging-bridge-check.mjs` |
| `npm run zavorth:channel-messaging-bridge:json` | `npx tsx scripts/zavorth-channel-messaging-bridge.ts --json` |
| `npm run zavorth:cli-approval-diff:check` | `npx jest tests/cli/approval-diff/ZavorthCliApprovalDiffCommand.test.ts --runInBand` |
| `npm run zavorth:cli-experience-consistency:check` | `node scripts/zavorth-cli-experience-certification-check.mjs` |
| `npm run zavorth:cli-final-product-polish` | `npx tsx scripts/zavorth-cli-final-product-polish.ts` |
| `npm run zavorth:cli-final-product-polish:check` | `node scripts/zavorth-cli-final-product-polish-check.mjs` |
| `npm run zavorth:cli-final-product-polish:json` | `npx tsx scripts/zavorth-cli-final-product-polish.ts --json` |
| `npm run zavorth:cli-happy-path:check` | `npx jest tests/cli/ZavorthCliHappyPathCommands.test.ts --runInBand` |
| `npm run zavorth:cli-hatch:check` | `npx jest tests/cli/hatch/ZavorthCliHatchCommand.test.ts --runInBand` |
| `npm run zavorth:cli-headless:check` | `npx jest tests/cli/headless/ZavorthHeadlessCommand.test.ts --runInBand` |
| `npm run zavorth:cli-help-premium:check` | `npx jest tests/cli/help/ZavorthCliPremiumHelp.test.ts --runInBand` |
| `npm run zavorth:cli-home:check` | `npx jest tests/cli/home/ZavorthCliHomeCommand.test.ts --runInBand` |
| `npm run zavorth:cli-hud:check` | `npx jest tests/cli/hud/ZavorthCliHudCommand.test.ts --runInBand` |
| `npm run zavorth:cli-inspect:check` | `npx jest tests/cli/inspect/ZavorthInspectCommand.test.ts --runInBand` |
| `npm run zavorth:cli-managed-config:check` | `npx jest tests/cli/managed-config/ZavorthManagedConfigCommand.test.ts --runInBand` |
| `npm run zavorth:cli-quickstart:check` | `npx jest tests/cli/quickstart/ZavorthCliQuickStartCommand.test.ts --runInBand` |
| `npm run zavorth:cloud-workspace-backends:check` | `npx jest tests/services/ZavorthCloudWorkspaceBackendsService.test.ts --runInBand` |
| `npm run zavorth:connectors` | `npx tsx scripts/zavorth-connectors.ts doctor` |
| `npm run zavorth:connectors:doctor` | `npx tsx scripts/zavorth-connectors.ts doctor` |
| `npm run zavorth:conversational-setup:check` | `node scripts/zavorth-conversational-setup-check.mjs` |
| `npm run zavorth:daily-capability-flow` | `npx tsx scripts/zavorth-daily-capability-flow.ts` |
| `npm run zavorth:daily-capability-flow:check` | `npx jest tests/services/ZavorthDailyCapabilityFlowService.test.ts --runInBand && node scripts/zavorth-daily-capability-flow-check.mjs` |
| `npm run zavorth:daily-capability-flow:json` | `npx tsx scripts/zavorth-daily-capability-flow.ts --json` |
| `npm run zavorth:daily-product-experience` | `npx tsx scripts/zavorth-daily-product-experience.ts` |
| `npm run zavorth:daily-product-experience:check` | `npx jest tests/services/honesty/ZavorthDailyProductExperienceService.test.ts --runInBand && node scripts/zavorth-daily-product-experience-check.mjs` |
| `npm run zavorth:daily-product-experience:json` | `npx tsx scripts/zavorth-daily-product-experience.ts --json` |
| `npm run zavorth:daily-product:check` | `npx tsx scripts/zavorth-daily-product.ts --strict` |
| `npm run zavorth:daily-product:json` | `npx tsx scripts/zavorth-daily-product.ts --json` |
| `npm run zavorth:daily-use-scenario-test` | `npx tsx scripts/zavorth-daily-use-scenario-test.ts` |
| `npm run zavorth:daily-use-scenario-test:check` | `node scripts/zavorth-daily-use-scenario-test-check.mjs` |
| `npm run zavorth:daily-use-scenario-test:json` | `npx tsx scripts/zavorth-daily-use-scenario-test.ts --json` |
| `npm run zavorth:daily-use-trail-docs:check` | `npx jest tests/docs/ZavorthDailyUseTrailDocs.test.ts --runInBand` |
| `npm run zavorth:dashboard-setup-checklist` | `npx tsx scripts/zavorth-dashboard-setup-checklist.ts` |
| `npm run zavorth:dashboard-setup-checklist:check` | `npx jest tests/services/ZavorthSetupPlaybooksService.test.ts --runInBand && node scripts/zavorth-setup-playbooks-check.mjs` |
| `npm run zavorth:data-lifecycle` | `npx tsx scripts/zavorth-data-lifecycle.ts` |
| `npm run zavorth:data-lifecycle:check` | `node scripts/zavorth-data-lifecycle-check.mjs` |
| `npm run zavorth:data-lifecycle:json` | `npx tsx scripts/zavorth-data-lifecycle.ts --json` |
| `npm run zavorth:delegated-worker-bridge` | `npx tsx scripts/zavorth-delegated-worker-bridge.ts` |
| `npm run zavorth:delegated-worker-bridge:check` | `node scripts/zavorth-delegated-worker-bridge-check.mjs` |
| `npm run zavorth:delegated-worker-bridge:json` | `npx tsx scripts/zavorth-delegated-worker-bridge.ts --json` |
| `npm run zavorth:demo` | `npx tsx scripts/zavorth-product-demo.ts` |
| `npm run zavorth:demo:browser` | `npx tsx scripts/zavorth-product-demo.ts browser` |
| `npm run zavorth:demo:check` | `node scripts/zavorth-product-demo-check.mjs` |
| `npm run zavorth:demo:doctor` | `npx tsx scripts/zavorth-product-demo.ts doctor` |
| `npm run zavorth:demo:json` | `npx tsx scripts/zavorth-product-demo.ts --json` |
| `npm run zavorth:desktop-setup:check` | `npm run zavorth-desktop:check --silent && npm run zavorth-setup:check --silent` |
| `npm run zavorth:developer-flow:check` | `node scripts/zavorth-developer-flow-check.mjs` |
| `npm run zavorth:do-it-with-me:check` | `node scripts/zavorth-do-it-with-me-check.mjs` |
| `npm run zavorth:doctor-premium:check` | `npx jest tests/cli/doctor/ZavorthDoctorPremiumCommand.test.ts --runInBand` |
| `npm run zavorth:documentation-repo-final` | `npx tsx scripts/zavorth-documentation-repo-final.ts` |
| `npm run zavorth:documentation-repo-final:check` | `node scripts/zavorth-documentation-repo-final-check.mjs` |
| `npm run zavorth:documentation-repo-final:json` | `npx tsx scripts/zavorth-documentation-repo-final.ts --json` |
| `npm run zavorth:dynamic-mission-harness` | `npx tsx scripts/zavorth-dynamic-mission-harness.ts` |
| `npm run zavorth:dynamic-mission-harness:check` | `npx jest tests/services/ZavorthDynamicMissionHarnessAndDreamCycle.test.ts --runInBand && node scripts/zavorth-dynamic-mission-dream-cycle-check.mjs` |
| `npm run zavorth:dynamic-mission-harness:json` | `npx tsx scripts/zavorth-dynamic-mission-harness.ts --json` |
| `npm run zavorth:dynamic-workflows:check` | `node scripts/zavorth-dynamic-workflows-check.mjs` |
| `npm run zavorth:effort-control:check` | `node scripts/zavorth-effort-control-check.mjs` |
| `npm run zavorth:end-to-end-mission-flow-public-runtime-certification` | `npx tsx scripts/zavorth-end-to-end-mission-flow-public-runtime-certification.ts` |
| `npm run zavorth:end-to-end-mission-flow-public-runtime-certification:check` | `node scripts/zavorth-end-to-end-mission-flow-public-runtime-certification-check.mjs` |
| `npm run zavorth:end-to-end-mission-flow-public-runtime-certification:json` | `npx tsx scripts/zavorth-end-to-end-mission-flow-public-runtime-certification.ts --json` |
| `npm run zavorth:execution-backend-playbook` | `npx tsx scripts/zavorth-execution-backend-playbook.ts` |
| `npm run zavorth:execution-backend-playbook:check` | `npx jest tests/services/ZavorthSetupPlaybooksService.test.ts --runInBand && node scripts/zavorth-setup-playbooks-check.mjs` |
| `npm run zavorth:execution-backends` | `npx tsx scripts/zavorth-execution-backends.ts` |
| `npm run zavorth:experience-layer-daily-use-certification:check` | `node scripts/zavorth-experience-layer-daily-use-certification-check.mjs` |
| `npm run zavorth:experience-profiles:check` | `node scripts/zavorth-experience-profiles-check.mjs` |
| `npm run zavorth:extension-plugin-sdk:check` | `node scripts/zavorth-extension-plugin-sdk-check.mjs` |
| `npm run zavorth:external-agent-gateway` | `npx tsx scripts/zavorth-external-agent-gateway.ts` |
| `npm run zavorth:external-agent-gateway:check` | `node scripts/zavorth-external-agent-gateway-check.mjs` |
| `npm run zavorth:external-agent-migration-pack` | `npx tsx scripts/zavorth-external-agent-migration-pack.ts` |
| `npm run zavorth:external-agent-migration-pack:check` | `node scripts/zavorth-external-agent-migration-pack-check.mjs` |
| `npm run zavorth:external-agent-onboarding` | `npx tsx scripts/zavorth-external-agent-onboarding.ts` |
| `npm run zavorth:external-agent-onboarding:check` | `node scripts/zavorth-external-agent-onboarding-check.mjs` |
| `npm run zavorth:external-agent-onboarding:json` | `npx tsx scripts/zavorth-external-agent-onboarding.ts --json` |
| `npm run zavorth:external-capability-inventory` | `npx tsx scripts/zavorth-external-capability-inventory.ts` |
| `npm run zavorth:external-capability-inventory:check` | `node scripts/zavorth-external-capability-inventory-check.mjs` |
| `npm run zavorth:external-capability-inventory:json` | `npx tsx scripts/zavorth-external-capability-inventory.ts --json` |
| `npm run zavorth:external-contract-layer` | `npx tsx scripts/zavorth-external-contract-layer.ts` |
| `npm run zavorth:external-contract-layer:check` | `node scripts/zavorth-external-contract-layer-check.mjs` |
| `npm run zavorth:external-contract-layer:json` | `npx tsx scripts/zavorth-external-contract-layer.ts --json` |
| `npm run zavorth:external-runtime-bridge` | `npx tsx scripts/zavorth-external-runtime-bridge.ts` |
| `npm run zavorth:external-runtime-bridge:check` | `node scripts/zavorth-external-runtime-bridge-check.mjs` |
| `npm run zavorth:external-runtime-bridge:json` | `npx tsx scripts/zavorth-external-runtime-bridge.ts --json` |
| `npm run zavorth:external-sidecar-adapter` | `npx tsx scripts/zavorth-external-sidecar-adapter.ts` |
| `npm run zavorth:external-sidecar-adapter:check` | `node scripts/zavorth-external-sidecar-adapter-check.mjs` |
| `npm run zavorth:external-sidecar-adapter:json` | `npx tsx scripts/zavorth-external-sidecar-adapter.ts --json` |
| `npm run zavorth:gateway-matrix` | `npx tsx scripts/zavorth-gateway-matrix.ts` |
| `npm run zavorth:gateway-spine:check` | `node scripts/gateway-spine-check.mjs` |
| `npm run zavorth:golden-path` | `node scripts/zavorth-golden-path.mjs` |
| `npm run zavorth:governed-subagents` | `npx tsx scripts/zavorth-governed-subagents.ts` |
| `npm run zavorth:governed-subagents:check` | `node scripts/zavorth-governed-subagents-check.mjs` |
| `npm run zavorth:governed-subagents:json` | `npx tsx scripts/zavorth-governed-subagents.ts --json` |
| `npm run zavorth:guided-missions:check` | `node scripts/zavorth-guided-missions-check.mjs` |
| `npm run zavorth:hallucination-mitigation:check` | `node scripts/zavorth-hallucination-mitigation-check.mjs` |
| `npm run zavorth:handoff-envelope:check` | `node scripts/zavorth-handoff-envelope-check.mjs` |
| `npm run zavorth:home-clean-install:check` | `node scripts/zavorth-home-clean-install-smoke.mjs` |
| `npm run zavorth:innovation-radar` | `npx tsx scripts/zavorth-innovation-radar.ts` |
| `npm run zavorth:innovation-radar:check` | `node scripts/zavorth-innovation-radar-check.mjs` |
| `npm run zavorth:innovation-radar:json` | `npx tsx scripts/zavorth-innovation-radar.ts --json` |
| `npm run zavorth:integration-connectors:json` | `npx tsx scripts/zavorth-integration-connectors.ts --json` |
| `npm run zavorth:large-skill-absorption` | `npx tsx scripts/zavorth-large-skill-absorption.ts` |
| `npm run zavorth:large-skill-absorption:check` | `node scripts/zavorth-large-skill-absorption-check.mjs` |
| `npm run zavorth:large-skill-absorption:json` | `npx tsx scripts/zavorth-large-skill-absorption.ts --json` |
| `npm run zavorth:live-certification-matrix` | `npx tsx scripts/zavorth-live-certification-matrix.ts` |
| `npm run zavorth:live-certification-matrix:check` | `node scripts/zavorth-live-certification-matrix-check.mjs` |
| `npm run zavorth:live-certification-matrix:json` | `npx tsx scripts/zavorth-live-certification-matrix.ts --json` |
| `npm run zavorth:live-host` | `npx tsx scripts/zavorth-live-host-certification.ts` |
| `npm run zavorth:live-host:check` | `node scripts/zavorth-live-host-certification-check.mjs` |
| `npm run zavorth:live-host:json` | `npx tsx scripts/zavorth-live-host-certification.ts --json` |
| `npm run zavorth:live-readiness-evidence-proof-pack` | `npx tsx scripts/zavorth-live-readiness-evidence-proof-pack.ts` |
| `npm run zavorth:live-readiness-evidence-proof-pack:check` | `node scripts/zavorth-live-readiness-evidence-proof-pack-check.mjs` |
| `npm run zavorth:live-readiness-evidence-proof-pack:json` | `npx tsx scripts/zavorth-live-readiness-evidence-proof-pack.ts --json` |
| `npm run zavorth:marketplace-index-rebuild` | `npx tsx scripts/zavorth-marketplace-index-rebuild.ts` |
| `npm run zavorth:maturity` | `npx tsx scripts/zavorth-maturity.ts` |
| `npm run zavorth:maturity:check` | `node scripts/zavorth-maturity-check.mjs` |
| `npm run zavorth:maturity:json` | `npx tsx scripts/zavorth-maturity.ts --json` |
| `npm run zavorth:mcp-ecosystem-intake` | `npx tsx scripts/zavorth-mcp-ecosystem-intake.ts` |
| `npm run zavorth:mcp-ecosystem-intake:check` | `npx jest tests/services/ZavorthNativeEvolutionRuntimeMcpService.test.ts --runInBand && node scripts/zavorth-native-evolution-runtime-mcp-check.mjs` |
| `npm run zavorth:mcp-ecosystem-intake:json` | `npx tsx scripts/zavorth-mcp-ecosystem-intake.ts --json` |
| `npm run zavorth:mcp-install` | `npx tsx scripts/zavorth-mcp-install.ts` |
| `npm run zavorth:memory-encryption:check` | `node scripts/zavorth-memory-encryption-check.mjs` |
| `npm run zavorth:memory-encryption:sqlcipher-smoke` | `node scripts/zavorth-memory-encryption-sqlcipher-smoke.mjs` |
| `npm run zavorth:memory-learning-loop:check` | `node scripts/zavorth-memory-learning-loop-check.mjs` |
| `npm run zavorth:mnemos-memory-os:check` | `node scripts/zavorth-mnemos-memory-os-check.mjs` |
| `npm run zavorth:mnemos-wiki-baseline:check` | `node scripts/zavorth-mnemos-wiki-baseline-check.mjs` |
| `npm run zavorth:model-cost-guard:check` | `node scripts/zavorth-model-cost-guard-check.mjs` |
| `npm run zavorth:model-provider-experience` | `npx tsx scripts/zavorth-model-provider-experience.ts` |
| `npm run zavorth:model-provider-experience:check` | `node scripts/zavorth-model-provider-experience-check.mjs` |
| `npm run zavorth:model-provider-experience:json` | `npx tsx scripts/zavorth-model-provider-experience.ts --json` |
| `npm run zavorth:native-autonomy-spine` | `npx tsx scripts/zavorth-native-autonomy-spine.ts` |
| `npm run zavorth:native-autonomy-spine:check` | `npx jest tests/services/ZavorthNativeAutonomySpineService.test.ts tests/services/ZavorthDynamicMissionHarnessAndDreamCycle.test.ts tests/services/ZavorthLearningPlaneService.test.ts tests/services/experience/ExperienceCoreService.test.ts tests/runtime/agent/AgentRunService.test.ts --runInBand && node scripts/zavorth-native-autonomy-spine-check.mjs && node scripts/zavorth-dynamic-mission-dream-cycle-check.mjs` |
| `npm run zavorth:native-autonomy-spine:json` | `npx tsx scripts/zavorth-native-autonomy-spine.ts --json` |
| `npm run zavorth:native-browser-computer-use` | `npx tsx scripts/zavorth-native-browser-computer-use.ts` |
| `npm run zavorth:native-browser-computer-use:check` | `node scripts/zavorth-native-browser-computer-use-check.mjs` |
| `npm run zavorth:native-capability-certification:check` | `npx tsx scripts/zavorth-native-capability-certification.ts --strict` |
| `npm run zavorth:native-convergence` | `npx tsx scripts/zavorth-native-convergence.ts` |
| `npm run zavorth:native-convergence:check` | `node scripts/zavorth-native-convergence-check.mjs` |
| `npm run zavorth:native-convergence:json` | `npx tsx scripts/zavorth-native-convergence.ts --json` |
| `npm run zavorth:native-engine-absorption` | `npx tsx scripts/zavorth-native-engine-absorption.ts` |
| `npm run zavorth:native-engine-absorption:check` | `node scripts/zavorth-native-engine-absorption-check.mjs` |
| `npm run zavorth:native-engine-absorption:json` | `npx tsx scripts/zavorth-native-engine-absorption.ts --json` |
| `npm run zavorth:native-evolution-runtime-mcp:check` | `npx jest tests/services/ZavorthNativeEvolutionRuntimeMcpService.test.ts --runInBand && node scripts/zavorth-native-evolution-runtime-mcp-check.mjs` |
| `npm run zavorth:native-intelligence-pack` | `npx tsx scripts/zavorth-native-intelligence-pack.ts` |
| `npm run zavorth:native-intelligence-pack:check` | `node scripts/zavorth-native-intelligence-pack-check.mjs` |
| `npm run zavorth:native-intelligence-pack:json` | `npx tsx scripts/zavorth-native-intelligence-pack.ts --json` |
| `npm run zavorth:native-learning-loop` | `npx tsx scripts/zavorth-native-learning-loop.ts` |
| `npm run zavorth:native-learning-loop:check` | `node scripts/zavorth-native-learning-loop-check.mjs` |
| `npm run zavorth:native-learning-loop:json` | `npx tsx scripts/zavorth-native-learning-loop.ts --json` |
| `npm run zavorth:native-replacement-decommission` | `npx tsx scripts/zavorth-native-replacement-decommission.ts` |
| `npm run zavorth:native-replacement-decommission:check` | `node scripts/zavorth-native-replacement-decommission-check.mjs` |
| `npm run zavorth:native-replacement-decommission:json` | `npx tsx scripts/zavorth-native-replacement-decommission.ts --json` |
| `npm run zavorth:natural-invocation` | `npx tsx scripts/zavorth-natural-invocation.ts` |
| `npm run zavorth:natural-invocation:check` | `node scripts/zavorth-natural-invocation-check.mjs` |
| `npm run zavorth:natural-invocation:json` | `npx tsx scripts/zavorth-natural-invocation.ts --json` |
| `npm run zavorth:natural-runtime-questions:check` | `node scripts/zavorth-natural-runtime-questions-check.mjs` |
| `npm run zavorth:operational-refinement` | `npx tsx scripts/zavorth-operational-refinement.ts` |
| `npm run zavorth:operational-refinement:check` | `node scripts/zavorth-operational-refinement-check.mjs` |
| `npm run zavorth:operator-check` | `npx tsx scripts/zavorth-one-command-operator-check.ts` |
| `npm run zavorth:perception-device-control-completion` | `npx tsx scripts/zavorth-perception-device-control-completion.ts` |
| `npm run zavorth:perception-device-control-completion:check` | `node scripts/zavorth-perception-device-control-completion-check.mjs` |
| `npm run zavorth:perception-device-control-completion:json` | `npx tsx scripts/zavorth-perception-device-control-completion.ts --json` |
| `npm run zavorth:personal-flow:check` | `node scripts/zavorth-personal-flow-check.mjs` |
| `npm run zavorth:product-certification:json` | `npx tsx scripts/zavorth-product-certification.ts --json` |
| `npm run zavorth:product-excellence:check` | `npx tsx scripts/zavorth-product-excellence.ts --strict` |
| `npm run zavorth:product-hardening` | `npx tsx scripts/zavorth-product-hardening.ts` |
| `npm run zavorth:product-hardening:check` | `node scripts/zavorth-product-hardening-check.mjs` |
| `npm run zavorth:product-hardening:json` | `npx tsx scripts/zavorth-product-hardening.ts --json` |
| `npm run zavorth:product-qa-live` | `npx tsx scripts/zavorth-product-qa-live.ts` |
| `npm run zavorth:product-qa-live:check` | `node scripts/zavorth-product-qa-live-check.mjs` |
| `npm run zavorth:product-qa-live:json` | `npx tsx scripts/zavorth-product-qa-live.ts --json` |
| `npm run zavorth:product-qa:check` | `node scripts/zavorth-product-qa-check.mjs` |
| `npm run zavorth:product-readiness:check` | `node scripts/zavorth-product-certification-check.mjs` |
| `npm run zavorth:productization-protected-runtime:check` | `node scripts/zavorth-productization-protected-runtime-check.mjs` |
| `npm run zavorth:prompt-evolution-lab` | `npx tsx scripts/zavorth-prompt-evolution-lab.ts` |
| `npm run zavorth:prompt-evolution-lab:check` | `npx jest tests/services/ZavorthNativeEvolutionRuntimeMcpService.test.ts --runInBand && node scripts/zavorth-native-evolution-runtime-mcp-check.mjs` |
| `npm run zavorth:prompt-evolution-lab:json` | `npx tsx scripts/zavorth-prompt-evolution-lab.ts --json` |
| `npm run zavorth:provider-activation` | `npx tsx scripts/zavorth-provider-activation.ts` |
| `npm run zavorth:provider-activation:json` | `npx tsx scripts/zavorth-provider-activation.ts --json` |
| `npm run zavorth:provider-activation:live-configured` | `npx tsx scripts/zavorth-provider-activation.ts --live-configured --all` |
| `npm run zavorth:provider-capability-catalog` | `npx tsx scripts/zavorth-provider-capability-catalog.ts` |
| `npm run zavorth:provider-capability-catalog:json` | `npx tsx scripts/zavorth-provider-capability-catalog.ts --json` |
| `npm run zavorth:provider-capability-matrix:json` | `npx tsx scripts/zavorth-provider-capability-matrix.ts --json` |
| `npm run zavorth:provider-certification` | `npx tsx scripts/zavorth-provider-certification.ts` |
| `npm run zavorth:provider-cockpit-visual:check` | `node scripts/zavorth-provider-cockpit-visual-check.mjs` |
| `npm run zavorth:provider-cockpit:check` | `node scripts/zavorth-control-provider-cockpit-check.mjs` |
| `npm run zavorth:provider-connection-playbook` | `npx tsx scripts/zavorth-provider-connection-playbook.ts` |
| `npm run zavorth:provider-connection-playbook:check` | `npx jest tests/services/ZavorthSetupPlaybooksService.test.ts --runInBand && node scripts/zavorth-setup-playbooks-check.mjs` |
| `npm run zavorth:provider-connection-playbook:json` | `npx tsx scripts/zavorth-provider-connection-playbook.ts --json` |
| `npm run zavorth:provider-live-matrix` | `npx tsx scripts/zavorth-provider-readiness-matrix.ts live` |
| `npm run zavorth:provider-model-catalog` | `npx tsx scripts/zavorth-provider-model-catalog.ts` |
| `npm run zavorth:provider-model-catalog:check` | `node scripts/zavorth-provider-model-catalog-check.mjs` |
| `npm run zavorth:provider-model-catalog:json` | `npx tsx scripts/zavorth-provider-model-catalog.ts --json` |
| `npm run zavorth:provider-preference:check` | `node scripts/zavorth-provider-preference-persistence-check.mjs` |
| `npm run zavorth:provider-readiness` | `npx tsx scripts/zavorth-provider-readiness-matrix.ts` |
| `npm run zavorth:provider-readiness:check` | `node scripts/zavorth-provider-readiness-matrix-check.mjs` |
| `npm run zavorth:provider-selection` | `npx tsx scripts/zavorth-provider-selection-ux.ts` |
| `npm run zavorth:provider-selection:check` | `node scripts/zavorth-provider-selection-ux-check.mjs` |
| `npm run zavorth:provider-zavorthControl-ux:check` | `node scripts/zavorth-provider-zavorthControl-ux-check.mjs` |
| `npm run zavorth:ready-to-go` | `npx tsx scripts/zavorth-ready-to-go.ts` |
| `npm run zavorth:release-hardening` | `node scripts/zavorth-release-hardening-check.mjs` |
| `npm run zavorth:runtime-guided-fixes` | `npx tsx scripts/zavorth-runtime-guided-fixes.ts` |
| `npm run zavorth:runtime-profile-playbook` | `npx tsx scripts/zavorth-runtime-profile-playbook.ts` |
| `npm run zavorth:runtime-profile-playbook:check` | `npx jest tests/services/ZavorthNativeEvolutionRuntimeMcpService.test.ts --runInBand && node scripts/zavorth-native-evolution-runtime-mcp-check.mjs` |
| `npm run zavorth:runtime-profile-playbook:json` | `npx tsx scripts/zavorth-runtime-profile-playbook.ts --json` |
| `npm run zavorth:runtime-readiness` | `npx tsx scripts/zavorth-runtime-readiness.ts` |
| `npm run zavorth:runtime-readiness:check` | `node scripts/zavorth-runtime-readiness-check.mjs` |
| `npm run zavorth:sandbox-lifecycle` | `npx tsx scripts/zavorth-sandbox-lifecycle.ts` |
| `npm run zavorth:sandbox-lifecycle:check` | `node scripts/zavorth-sandbox-lifecycle-check.mjs` |
| `npm run zavorth:sandbox-lifecycle:json` | `npx tsx scripts/zavorth-sandbox-lifecycle.ts --json` |
| `npm run zavorth:satellite-approval-companion` | `npx tsx scripts/zavorth-satellite-approval-companion.ts` |
| `npm run zavorth:satellite-approval-companion:check` | `node scripts/zavorth-satellite-approval-companion-check.mjs` |
| `npm run zavorth:satellite-approval-companion:json` | `npx tsx scripts/zavorth-satellite-approval-companion.ts --json` |
| `npm run zavorth:scheduler-perception-device-live-completion` | `npx tsx scripts/zavorth-scheduler-perception-device-live-completion.ts` |
| `npm run zavorth:scheduler-perception-device-live-completion:check` | `node scripts/zavorth-scheduler-perception-device-live-completion-check.mjs` |
| `npm run zavorth:scheduler-perception-device-live-completion:json` | `npx tsx scripts/zavorth-scheduler-perception-device-live-completion.ts --json` |
| `npm run zavorth:sensitive-action-flow-ux:check` | `node scripts/zavorth-sensitive-action-flow-ux-check.mjs` |
| `npm run zavorth:sensitive-action-flow:check` | `node scripts/zavorth-sensitive-action-flow-check.mjs` |
| `npm run zavorth:session-command-backends:check` | `node scripts/zavorth-session-command-backends-check.mjs` |
| `npm run zavorth:session-memory-continuation` | `npx tsx scripts/zavorth-session-memory-continuation.ts` |
| `npm run zavorth:session-memory-continuation:check` | `node scripts/zavorth-session-memory-continuation-check.mjs` |
| `npm run zavorth:session-memory-continuation:json` | `npx tsx scripts/zavorth-session-memory-continuation.ts --json` |
| `npm run zavorth:setup-demo` | `npx tsx scripts/zavorth-setup-demo.ts` |
| `npm run zavorth:setup-demo:check` | `node scripts/zavorth-setup-demo-check.mjs` |
| `npm run zavorth:setup-demo:json` | `npx tsx scripts/zavorth-setup-demo.ts --json` |
| `npm run zavorth:setup-playbooks:check` | `npx jest tests/services/ZavorthSetupPlaybooksService.test.ts --runInBand && node scripts/zavorth-setup-playbooks-check.mjs` |
| `npm run zavorth:setup-studio-command:check` | `npx jest tests/cli/setup-studio/ZavorthSetupStudioCommand.test.ts --runInBand` |
| `npm run zavorth:setup-studio-premium:check` | `npx jest tests/cli/setup-studio/ZavorthSetupStudioFlow.test.ts --runInBand` |
| `npm run zavorth:skill-absorption-materialize` | `npx tsx scripts/zavorth-skill-absorption-materialize.ts` |
| `npm run zavorth:skill-absorption-materialize:check` | `node scripts/zavorth-skill-absorption-materialize-check.mjs` |
| `npm run zavorth:skill-curator-live-loop` | `npx tsx scripts/zavorth-skill-curator-live-loop.ts` |
| `npm run zavorth:skill-curator-live-loop:check` | `node scripts/zavorth-skill-curator-live-loop-check.mjs` |
| `npm run zavorth:skill-ecosystem:check` | `node scripts/zavorth-skill-ecosystem-pack-check.mjs` |
| `npm run zavorth:skill-expansion-pack` | `npx tsx scripts/zavorth-skill-expansion-pack.ts` |
| `npm run zavorth:skill-expansion-pack:check` | `node scripts/zavorth-skill-expansion-pack-check.mjs` |
| `npm run zavorth:skills-curator-plane:check` | `npx jest tests/services/SkillCuratorPlaneService.test.ts --runInBand` |
| `npm run zavorth:smart-commands` | `npx tsx scripts/zavorth-smart-commands.ts` |
| `npm run zavorth:smart-commands:check` | `node scripts/zavorth-smart-commands-check.mjs` |
| `npm run zavorth:start` | `npx tsx scripts/zavorth-product-demo.ts start` |
| `npm run zavorth:stay-online` | `npx tsx scripts/zavorth-stay-online.ts` |
| `npm run zavorth:subagent-skill-live-completion` | `npx tsx scripts/zavorth-subagent-skill-live-completion.ts` |
| `npm run zavorth:subagent-skill-live-completion:check` | `node scripts/zavorth-subagent-skill-live-completion-check.mjs` |
| `npm run zavorth:subagent-skill-live-completion:json` | `npx tsx scripts/zavorth-subagent-skill-live-completion.ts --json` |
| `npm run zavorth:subagents` | `npx tsx scripts/zavorth-subagents.ts` |
| `npm run zavorth:subagents:check` | `node scripts/zavorth-subagents-check.mjs` |
| `npm run zavorth:swarm-scale-plane` | `npx tsx scripts/zavorth-swarm-scale-plane.ts` |
| `npm run zavorth:swarm-scale-plane:check` | `node scripts/zavorth-swarm-scale-plane-check.mjs` |
| `npm run zavorth:swarm-scale-plane:json` | `npx tsx scripts/zavorth-swarm-scale-plane.ts --json` |
| `npm run zavorth:terminal-backends:check` | `node scripts/zavorth-terminal-backends-check.mjs` |
| `npm run zavorth:trajectory-export` | `npx tsx scripts/zavorth-trajectory-export.ts` |
| `npm run zavorth:trajectory-export:check` | `npx jest tests/services/ZavorthTrajectoryExportService.test.ts --runInBand` |
| `npm run zavorth:transaction-approval` | `npx tsx scripts/zavorth-transaction-approval.ts` |
| `npm run zavorth:transaction-approval:check` | `node scripts/zavorth-transaction-approval-gate-check.mjs` |
| `npm run zavorth:transaction-approval:json` | `npx tsx scripts/zavorth-transaction-approval.ts --json` |
| `npm run zavorth:transaction-certification` | `npx tsx scripts/zavorth-transaction-certification.ts` |
| `npm run zavorth:transaction-certification:check` | `node scripts/zavorth-transaction-certification-matrix-check.mjs` |
| `npm run zavorth:transaction-certification:json` | `npx tsx scripts/zavorth-transaction-certification.ts --json` |
| `npm run zavorth:transaction-connector` | `npx tsx scripts/zavorth-transaction-connector.ts` |
| `npm run zavorth:transaction-connector:check` | `node scripts/zavorth-transaction-connector-registry-check.mjs` |
| `npm run zavorth:transaction-connector:json` | `npx tsx scripts/zavorth-transaction-connector.ts --json` |
| `npm run zavorth:transaction-credential` | `npx tsx scripts/zavorth-transaction-credential.ts` |
| `npm run zavorth:transaction-credential:check` | `node scripts/zavorth-transaction-credential-vault-check.mjs` |
| `npm run zavorth:transaction-credential:json` | `npx tsx scripts/zavorth-transaction-credential.ts --json` |
| `npm run zavorth:transaction-intent` | `npx tsx scripts/zavorth-transaction-intent.ts` |
| `npm run zavorth:transaction-intent:check` | `node scripts/zavorth-transaction-intent-model-check.mjs` |
| `npm run zavorth:transaction-intent:json` | `npx tsx scripts/zavorth-transaction-intent.ts --json` |
| `npm run zavorth:transaction-live-activation-review` | `npx tsx scripts/zavorth-transaction-live-activation-review.ts` |
| `npm run zavorth:transaction-live-activation-review:check` | `node scripts/zavorth-transaction-activation-review-check.mjs` |
| `npm run zavorth:transaction-live-activation-review:json` | `npx tsx scripts/zavorth-transaction-live-activation-review.ts --json` |
| `npm run zavorth:transaction-live-candidate` | `npx tsx scripts/zavorth-transaction-live-candidate.ts` |
| `npm run zavorth:transaction-live-candidate:check` | `node scripts/zavorth-transaction-live-candidate-check.mjs` |
| `npm run zavorth:transaction-live-candidate:json` | `npx tsx scripts/zavorth-transaction-live-candidate.ts --json` |
| `npm run zavorth:transaction-live-executor-gate` | `npx tsx scripts/zavorth-transaction-live-executor-gate.ts` |
| `npm run zavorth:transaction-live-executor-gate:check` | `node scripts/zavorth-transaction-live-executor-gate-check.mjs` |
| `npm run zavorth:transaction-live-executor-gate:json` | `npx tsx scripts/zavorth-transaction-live-executor-gate.ts --json` |
| `npm run zavorth:transaction-live-micro-rollout-certification` | `npx tsx scripts/zavorth-transaction-live-micro-rollout-certification.ts` |
| `npm run zavorth:transaction-live-micro-rollout-certification:check` | `node scripts/zavorth-transaction-micro-rollout-check.mjs` |
| `npm run zavorth:transaction-live-micro-rollout-certification:json` | `npx tsx scripts/zavorth-transaction-live-micro-rollout-certification.ts --json` |
| `npm run zavorth:transaction-plane` | `npx tsx scripts/zavorth-transaction-plane.ts` |
| `npm run zavorth:transaction-plane:check` | `node scripts/zavorth-transaction-security-contract-check.mjs` |
| `npm run zavorth:transaction-plane:json` | `npx tsx scripts/zavorth-transaction-plane.ts --json` |
| `npm run zavorth:transaction-preview` | `npx tsx scripts/zavorth-transaction-preview.ts` |
| `npm run zavorth:transaction-preview:check` | `node scripts/zavorth-transaction-preview-engine-check.mjs` |
| `npm run zavorth:transaction-preview:json` | `npx tsx scripts/zavorth-transaction-preview.ts --json` |
| `npm run zavorth:transaction-runtime` | `npx tsx scripts/zavorth-transaction-runtime.ts` |
| `npm run zavorth:transaction-runtime:check` | `node scripts/zavorth-transaction-runtime-gateway-check.mjs` |
| `npm run zavorth:transaction-runtime:json` | `npx tsx scripts/zavorth-transaction-runtime.ts --json` |
| `npm run zavorth:transaction-sandbox-adapter-certification` | `npx tsx scripts/zavorth-transaction-sandbox-adapter-certification.ts` |
| `npm run zavorth:transaction-sandbox-adapter-certification:check` | `node scripts/zavorth-transaction-sandbox-adapter-check.mjs` |
| `npm run zavorth:transaction-sandbox-adapter-certification:json` | `npx tsx scripts/zavorth-transaction-sandbox-adapter-certification.ts --json` |
| `npm run zavorth:transaction-sandbox-controlled-executor` | `npx tsx scripts/zavorth-transaction-sandbox-controlled-executor.ts` |
| `npm run zavorth:transaction-sandbox-controlled-executor:check` | `node scripts/zavorth-transaction-controlled-executor-check.mjs` |
| `npm run zavorth:transaction-sandbox-controlled-executor:json` | `npx tsx scripts/zavorth-transaction-sandbox-controlled-executor.ts --json` |
| `npm run zavorth:transaction-surface` | `npx tsx scripts/zavorth-transaction-surface.ts` |
| `npm run zavorth:transaction-surface:check` | `node scripts/zavorth-transaction-surface-controls-check.mjs` |
| `npm run zavorth:transaction-surface:json` | `npx tsx scripts/zavorth-transaction-surface.ts --json` |
| `npm run zavorth:trust-panel:check` | `node scripts/zavorth-trust-panel-check.mjs` |
| `npm run zavorth:unified-onboarding:check` | `node scripts/zavorth-unified-onboarding-check.mjs` |
| `npm run zavorth:universal-skill-bridge` | `npx tsx scripts/zavorth-universal-skill-bridge.ts` |
| `npm run zavorth:universal-skill-bridge-activation` | `npx tsx scripts/zavorth-universal-skill-bridge-activation.ts` |
| `npm run zavorth:universal-skill-bridge-activation:check` | `node scripts/zavorth-universal-skill-bridge-activation-check.mjs` |
| `npm run zavorth:universal-skill-bridge-registry` | `npx tsx scripts/zavorth-universal-skill-bridge-registry.ts` |
| `npm run zavorth:universal-skill-bridge-registry:check` | `node scripts/zavorth-universal-skill-bridge-registry-check.mjs` |
| `npm run zavorth:universal-skill-bridge:check` | `node scripts/zavorth-universal-skill-bridge-check.mjs` |
| `npm run zavorth:universal-skill-expansion` | `npx tsx scripts/zavorth-universal-skill-expansion.ts` |
| `npm run zavorth:universal-skill-expansion-qa` | `npx tsx scripts/zavorth-universal-skill-expansion-qa.ts` |
| `npm run zavorth:universal-skill-expansion-qa:check` | `node scripts/zavorth-universal-skill-expansion-qa-check.mjs` |
| `npm run zavorth:universal-skill-expansion-qa:json` | `npx tsx scripts/zavorth-universal-skill-expansion-qa.ts --json` |
| `npm run zavorth:universal-skill-expansion:check` | `node scripts/zavorth-universal-skill-expansion-check.mjs` |
| `npm run zavorth:universal-skill-import` | `npx tsx scripts/zavorth-universal-skill-import.ts` |
| `npm run zavorth:universal-skill-import:check` | `node scripts/zavorth-universal-skill-import-check.mjs` |
| `npm run zavorth:universal-skill-intake` | `npx tsx scripts/zavorth-universal-skill-intake.ts` |
| `npm run zavorth:universal-skill-intake:check` | `node scripts/zavorth-universal-skill-intake-check.mjs` |
| `npm run zavorth:universal-skill-intake:json` | `npx tsx scripts/zavorth-universal-skill-intake.ts --json` |
| `npm run zavorth:universal-skill-real-source-onboarding` | `npx tsx scripts/zavorth-universal-skill-real-source-onboarding.ts` |
| `npm run zavorth:universal-skill-real-source-onboarding:check` | `node scripts/zavorth-universal-skill-real-source-onboarding-check.mjs` |
| `npm run zavorth:universal-skill-real-source-onboarding:json` | `npx tsx scripts/zavorth-universal-skill-real-source-onboarding.ts --json` |
| `npm run zavorth:universal-skill-scale-hardening` | `npx tsx scripts/zavorth-universal-skill-scale-hardening.ts` |
| `npm run zavorth:universal-skill-scale-hardening:check` | `node scripts/zavorth-universal-skill-scale-hardening-check.mjs` |
| `npm run zavorth:universal-skill-scale-hardening:json` | `npx tsx scripts/zavorth-universal-skill-scale-hardening.ts --json` |
| `npm run zavorth:user-ready-surface:check` | `npm run zavorth:zavorthControl-daily-flow-cards:check --silent && npm run zavorth:cli-happy-path:check --silent && npm run zavorth:daily-use-trail-docs:check --silent` |
| `npm run zavorth:visual-receipts-v2:check` | `node scripts/zavorth-visual-receipts-v2-check.mjs` |
| `npm run zavorth:visual-receipts:check` | `node scripts/zavorth-visual-receipts-ux-check.mjs` |
| `npm run zavorth:zavorth-control-advanced-interaction:check` | `node scripts/zavorth-control-advanced-interaction-check.mjs` |
| `npm run zavorth:zavorthControl-daily-flow-cards:check` | `npx jest tests/ai-gateway/zavorthControl/ZavorthControlDailyCapabilityFlowCards.test.ts --runInBand` |
| `npm run zavorth:zavorthControl-daily-use-polish:check` | `node scripts/zavorth-control-daily-use-polish-check.mjs` |
| `npm run zavorth:zavorthControl-design-system:check` | `node scripts/zavorth-control-design-system-check.mjs` |
| `npm run zavorth:zavorthControl-experience-home:check` | `node scripts/zavorth-control-experience-home-check.mjs` |
| `npm run zavorth:zavorthControl-final-product-polish` | `npx tsx scripts/zavorth-control-final-product-polish.ts` |
| `npm run zavorth:zavorthControl-final-product-polish:check` | `node scripts/zavorth-control-final-product-polish-check.mjs` |
| `npm run zavorth:zavorthControl-final-product-polish:json` | `npx tsx scripts/zavorth-control-final-product-polish.ts --json` |
| `npm run zavorth:zavorthControl-responsive-visual-qa:check` | `node scripts/zavorth-control-responsive-visual-qa-check.mjs` |
| `npm run zavorth:zavorthControl-visual-approval:check` | `node scripts/zavorth-control-visual-approval-pack-check.mjs` |
| `npm run zavorth:zavorthControl-visual-qa` | `npx tsx scripts/zavorth-control-visual-qa.ts` |
| `npm run zavorth:zavorthControl-visual-qa:check` | `node scripts/zavorth-control-visual-qa-check.mjs` |
| `npm run zavorth:zavorthControl-visual-qa:json` | `npx tsx scripts/zavorth-control-visual-qa.ts --json` |
| `npm run zavorthControl` | `node bin/zavorth.js zavorthControl` |
| `npm run zavorthControl:preview` | `npx tsx scripts/zavorthControl-browser-preview.ts` |

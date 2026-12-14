# Zavorth NPM Scripts Index

This index provides a categorized overview of all 198 npm scripts defined in `package.json`.
Generated automatically by `scripts/generate-scripts-index.ts`.

## Runtime & Execution (3)

| Script Name | Command |
| --- | --- |
| `npm run runtime:build` | `node packages/zavorth-core/scripts/build.mjs && node --max-old-space-size=8192 node_modules/typescript/bin/tsc -p tsconfig.core.json && node packages/zavorth-core/scripts/build.mjs --dist-package-types` |
| `npm run runtime:check` | `node --max-old-space-size=4096 node_modules/typescript/bin/tsc -p tsconfig.check-core.json --noEmit` |
| `npm run start:supervised` | `node -r ./scripts/register-zavorth-paths.cjs dist/src/host.js` |

## Certification & Verification (2)

| Script Name | Command |
| --- | --- |
| `npm run canary-execution-approval-ledger` | `npx tsx scripts/canary-execution-approval-ledger.ts` |
| `npm run canary-execution-approval-ledger:json` | `npx tsx scripts/canary-execution-approval-ledger.ts --json` |

## Testing & Quality Assurance (57)

| Script Name | Command |
| --- | --- |
| `npm run i18n:coverage` | `node scripts/i18n-coverage-diff.mjs` |
| `npm run i18n:coverage:runtime` | `node scripts/i18n-coverage.mjs` |
| `npm run test` | `node scripts/run-jest-ci-groups.mjs` |
| `npm run test:approval` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/domain/governance/infrastructure/approvals/` |
| `npm run test:apps` | `node scripts/run-app-tests.mjs` |
| `npm run test:apps:list` | `node scripts/run-app-tests.mjs --list` |
| `npm run test:area` | `node scripts/run-area-tests.mjs` |
| `npm run test:area:list` | `node scripts/run-area-tests.mjs --list` |
| `npm run test:changed` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --onlyChanged --maxWorkers=50% --passWithNoTests --bail=1` |
| `npm run test:changed:lite` | `node --max-old-space-size=2048 --experimental-vm-modules node_modules/jest/bin/jest.js --onlyChanged --runInBand --passWithNoTests --bail=1` |
| `npm run test:ci` | `node scripts/run-jest-ci-groups.mjs` |
| `npm run test:ci:ai-gateway` | `node scripts/run-jest-ci-groups.mjs --group=zavorth-control` |
| `npm run test:ci:api` | `node scripts/run-jest-ci-groups.mjs --group=api` |
| `npm run test:ci:channels` | `node scripts/run-jest-ci-groups.mjs --group=channels` |
| `npm run test:ci:domain-services` | `node scripts/run-jest-ci-groups.mjs --group=domain-services` |
| `npm run test:ci:domain-shared` | `node scripts/run-jest-ci-groups.mjs --group=domain-shared` |
| `npm run test:ci:domain-web` | `node scripts/run-jest-ci-groups.mjs --group=domain-web` |
| `npm run test:ci:domain-zavorthControl` | `node scripts/run-jest-ci-groups.mjs --group=domain-zavorthControl` |
| `npm run test:ci:e2e` | `node scripts/run-jest-ci-groups.mjs --group=e2e` |
| `npm run test:ci:integration` | `node scripts/run-jest-ci-groups.mjs --group=integration` |
| `npm run test:ci:memory` | `node scripts/run-jest-ci-groups.mjs --group=memory` |
| `npm run test:ci:memory-bench` | `node scripts/run-jest-ci-groups.mjs --group=memory-bench` |
| `npm run test:ci:platform` | `node scripts/run-jest-ci-groups.mjs --group=platform` |
| `npm run test:ci:runtime-agent` | `node scripts/run-jest-ci-groups.mjs --group=runtime-agent` |
| `npm run test:ci:runtime-other` | `node scripts/run-jest-ci-groups.mjs --group=runtime-other` |
| `npm run test:ci:runtime-sessions` | `node scripts/run-jest-ci-groups.mjs --group=runtime-sessions` |
| `npm run test:ci:security` | `node scripts/run-jest-ci-groups.mjs --group=security` |
| `npm run test:ci:services` | `node scripts/run-jest-ci-groups.mjs --group=services` |
| `npm run test:ci:telegram` | `node scripts/run-jest-ci-groups.mjs --group=telegram` |
| `npm run test:core` | `npm --prefix packages/zavorth-core run test` |
| `npm run test:coverage` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --coverage` |
| `npm run test:cross-surface` | `jest tests/integration/CrossSurfaceContinuity.test.ts --runInBand` |
| `npm run test:desktop` | `npm --prefix apps/zavorth-desktop run test` |
| `npm run test:desktop:canary` | `node scripts/run-desktop-test-canary.mjs` |
| `npm run test:desktop:inventory` | `node scripts/inventory-desktop-tests.mjs` |
| `npm run test:fast` | `node scripts/run-jest-ci-groups.mjs --fast` |
| `npm run test:fast:jest` | `node --experimental-vm-modules node_modules/jest/bin/jest.js -c jest.config.fast.js --maxWorkers=50%` |
| `npm run test:governance` | `node scripts/test-governance/cli.mjs analyze` |
| `npm run test:group` | `node scripts/run-jest-ci-groups.mjs --group` |
| `npm run test:groups` | `node scripts/run-jest-ci-groups.mjs --list` |
| `npm run test:integration` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --testPathPattern=tests/integration` |
| `npm run test:lite` | `node scripts/run-jest-ci-groups.mjs --fast --lite` |
| `npm run test:nodes:smoke` | `npx tsx scripts/node-mesh-smoke.ts` |
| `npm run test:nodes:unit` | `node --max-old-space-size=4096 --experimental-vm-modules node_modules/jest/bin/jest.js tests/application/services/LiveNodeRegistryService.test.ts tests/application/services/NodeHeartbeatService.test.ts tests/application/services/NodeInvocationStoreService.test.ts tests/application/services/NodeInvokeService.test.ts tests/application/services/NodeMeshRecoveryService.test.ts tests/application/services/NodePairingService.test.ts tests/application/services/NodeRegistryService.test.ts tests/application/services/ZavorthNodeMeshService.test.ts tests/application/services/ZavorthControlNodeMeshTransport.test.ts tests/scripts/node-mesh-host.test.ts --runInBand --forceExit` |
| `npm run test:parity` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/domain/governance/infrastructure/approvals/CrossSurfaceApprovalParity.test.ts` |
| `npm run test:quick` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --maxWorkers=50% --passWithNoTests --bail=1` |
| `npm run test:safe` | `node --max-old-space-size=4096 --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand --no-coverage` |
| `npm run test:slow` | `node scripts/run-jest-ci-groups.mjs --group=slow` |
| `npm run test:smoke:flows` | `node scripts/smoke-suite.mjs` |
| `npm run test:target` | `node --max-old-space-size=8192 node_modules/jest/bin/jest.js` |
| `npm run test:time-ratchet` | `node scripts/test-time-ratchet.mjs --report=coverage/test-time-report.json` |
| `npm run test:trust` | `node --experimental-vm-modules node_modules/jest/bin/jest.js "tests/domain/security/application/.*Trust.*"` |
| `npm run test:ui` | `cd packages/zavorth-ui && npx vitest run --configLoader runner` |
| `npm run test:unit` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --testPathPattern=tests/(unit\|domain\|application)` |
| `npm run test:web:qa` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/domain/surface/presentation/dashboard --runInBand` |
| `npm run test:web:smoke` | `node scripts/web-app-smoke.mjs` |
| `npm run zavorth:i18n:coverage:check` | `node scripts/zavorth-i18n-coverage.mjs` |

## Linting & Code Hygiene (3)

| Script Name | Command |
| --- | --- |
| `npm run check:ai-gateway` | `node --max-old-space-size=8192 node_modules/typescript/bin/tsc -p tsconfig.check-ai-gateway.json --noEmit` |
| `npm run lint` | `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js src scripts tests --ext .ts --ext .tsx --ext .mjs` |
| `npm run lint:fix` | `eslint src scripts tests --ext .ts --ext .tsx --ext .mjs --fix` |

## Build & Compilation (4)

| Script Name | Command |
| --- | --- |
| `npm run build` | `npm run runtime:build --silent && npm run surfaces:check --silent && npm run product:launchers:build --silent` |
| `npm run build:dist` | `node scripts/build-dist.mjs` |
| `npm run build:installer` | `pwsh scripts/build-installer.ps1` |
| `npm run build:standalone` | `node scripts/build-standalone.mjs` |

## Miscellaneous & Utility (129)

| Script Name | Command |
| --- | --- |
| `npm run ai-gateway:check` | `node scripts/check-surface-syntax.mjs --target=ai-gateway` |
| `npm run android:version` | `node --import tsx scripts/android-version.ts` |
| `npm run android:version:check` | `node --import tsx scripts/android-sync-versioning.ts --check` |
| `npm run android:version:pin` | `node --import tsx scripts/android-pin-version.ts` |
| `npm run android:version:sync` | `node --import tsx scripts/android-sync-versioning.ts --write` |
| `npm run channel-experience-certification` | `npx tsx scripts/channel-experience-certification.ts` |
| `npm run channel-experience-certification:check` | `node scripts/channel-experience-certification-check.mjs` |
| `npm run cli` | `npm run build --silent && node bin/zavorth.js` |
| `npm run cli-commands:check` | `npx tsx scripts/generate-cli-command-table.ts --check` |
| `npm run cli-commands:generate` | `npx tsx scripts/generate-cli-command-table.ts` |
| `npm run code:capabilities:smoke` | `node scripts/smoke-cli-capabilities.mjs` |
| `npm run code:cutover:smoke` | `node scripts/smoke-code-cutover.mjs` |
| `npm run code:entry:smoke` | `node scripts/smoke-entry-tui.mjs` |
| `npm run code:gateway:smoke` | `node scripts/smoke-product-gateway-routing.mjs` |
| `npm run code:packaging:smoke` | `node scripts/smoke-code-packaging.mjs` |
| `npm run code:policy:smoke` | `node scripts/smoke-product-policy.mjs` |
| `npm run code:runtime-bridge:smoke` | `node scripts/smoke-runtime-bridge.mjs` |
| `npm run code:single-bin:smoke` | `node scripts/smoke-single-bin.mjs` |
| `npm run code:toolchain:check` | `node scripts/check-code-toolchain.mjs` |
| `npm run ddd-boundary:check` | `node scripts/ddd-boundary-check.mjs` |
| `npm run dev` | `npx nodemon --watch src --ext ts --exec "npx tsx src/index.ts"` |
| `npm run dev:supervised` | `npx tsx src/host.ts` |
| `npm run devtools:setup-demo` | `npx tsx devtools/cli/zavorth-setup-demo.ts` |
| `npm run devtools:setup-demo:json` | `npx tsx devtools/cli/zavorth-setup-demo.ts --json` |
| `npm run dist:freshness` | `node scripts/check-dist-freshness.mjs` |
| `npm run docs:check` | `npx tsx scripts/generate-living-docs.ts --check` |
| `npm run docs:generate` | `npx tsx scripts/generate-living-docs.ts` |
| `npm run docs:scripts:check` | `npx tsx scripts/generate-scripts-index.ts --check` |
| `npm run docs:scripts:generate` | `npx tsx scripts/generate-scripts-index.ts` |
| `npm run effect-boundary:check` | `node scripts/effect-boundary-invariants-check.mjs` |
| `npm run final-absorption-certify` | `npx tsx scripts/final-absorption-certify.ts` |
| `npm run final-absorption-certify:json` | `npx tsx scripts/final-absorption-certify.ts --json` |
| `npm run gate` | `npm run typecheck && npm run verify:product-fast && npm run verify:arch` |
| `npm run gate:full` | `npm run verify:product-fast && npm run verify:arch && npm run verify:full` |
| `npm run guard:hygiene` | `node scripts/guard-code-hygiene.mjs` |
| `npm run guard:ui-design-system` | `node scripts/guard-ui-design-system.mjs` |
| `npm run i18n:all` | `npm run i18n:dup-keys && npm run i18n:icu && npm run i18n:placeholders && npm run i18n:safety && npm run i18n:ratchet && npm run i18n:glossary && npm run i18n:tm && npm run i18n:check && npm run i18n:coverage && npm run i18n:bin-table` |
| `npm run i18n:bin-table` | `npx tsx scripts/generate-bin-i18n-table.ts --check` |
| `npm run i18n:check` | `node scripts/i18n-english-bleed-check.mjs` |
| `npm run i18n:dup-keys` | `node scripts/i18n-check.mjs` |
| `npm run i18n:fill` | `npx tsx scripts/zavorth-i18n-fill.ts` |
| `npm run i18n:fill:check` | `npx tsx scripts/zavorth-i18n-fill.ts --dry-run` |
| `npm run i18n:glossary` | `node scripts/i18n-glossary-check.mjs` |
| `npm run i18n:icu` | `node scripts/i18n-icu-check.mjs` |
| `npm run i18n:inventory` | `node scripts/i18n-inventory.mjs` |
| `npm run i18n:natural-aliases-test` | `node scripts/i18n-natural-aliases-test.mjs` |
| `npm run i18n:placeholders` | `node scripts/i18n-placeholder-check.mjs` |
| `npm run i18n:ratchet` | `node scripts/i18n-ratchet.mjs` |
| `npm run i18n:safety` | `node scripts/i18n-safety-check.mjs` |
| `npm run i18n:session-locale-test` | `node scripts/i18n-session-locale-test.mjs` |
| `npm run i18n:sync-gateway-catalogs` | `node scripts/sync-gateway-i18n-catalogs.mjs` |
| `npm run i18n:tm` | `node scripts/i18n-tm-check.mjs` |
| `npm run install-smoke:docker` | `bash scripts/zavorth-install-smoke-docker.sh` |
| `npm run installer-readiness:check` | `node scripts/installer-readiness-check.mjs` |
| `npm run installer-release:check` | `node scripts/installer-release-manifest.mjs` |
| `npm run launch:live-cells` | `node scripts/launch-live-cells-record.mjs` |
| `npm run launch:ready:check` | `node scripts/launch-ready-check.mjs` |
| `npm run maturity:production-readiness` | `node scripts/maturity-production-readiness.mjs` |
| `npm run maturity:production-readiness:json` | `node scripts/maturity-production-readiness.mjs --json` |
| `npm run maturity:production-readiness:strict` | `node scripts/maturity-production-readiness.mjs --strict` |
| `npm run memory:legacy-purge:check` | `node --import tsx scripts/check-memory-legacy-purge.ts` |
| `npm run memory:schema:receipt` | `npx tsx scripts/memory-schema-receipt.ts` |
| `npm run module-sdk-export:check` | `node scripts/module-sdk-export-check.mjs` |
| `npm run postinstall` | `node scripts/ensure-code-runtime.mjs \|\| true && node scripts/ensure-native-deps.mjs \|\| true` |
| `npm run product:launchers:build` | `node --max-old-space-size=4096 node_modules/typescript/bin/tsc -p tsconfig.ops.json` |
| `npm run qa:installer-readiness` | `node scripts/installer-readiness-check.mjs` |
| `npm run qa:installer-release` | `node scripts/installer-release-manifest.mjs` |
| `npm run qa:module-sdk-export` | `node scripts/module-sdk-export-check.mjs` |
| `npm run qa:release-channels` | `node scripts/release-channels-check.mjs` |
| `npm run qa:system-supervisor-smoke` | `node --import tsx scripts/system-supervisor-smoke.ts` |
| `npm run qa:web-app-polish` | `npx tsx scripts/web-app-polish.ts --require-pass` |
| `npm run qa:web-remote-device-live-plane` | `node scripts/web-remote-device-live-plane-check.mjs` |
| `npm run qa:zavorth-capability-usage-docs` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/domain/ecosystem/application/ZavorthCapabilityUsageDocsService.test.ts tests/domain/surface/application/ZavorthCapabilityActionSurfaceService.test.ts --runInBand && node scripts/zavorth-capability-usage-docs-check.mjs` |
| `npm run qa:zavorth-native-capability-certification` | `npx tsx scripts/zavorth-native-capability-certification.ts` |
| `npm run qa:zavorth-natural-action-harness` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/runtime/actions/ZavorthActionHarness.test.ts tests/cli/ZavorthActionHarnessCommand.test.ts tests/cli/ZavorthSkillsGovernanceCommand.test.ts tests/domain/channels/application/policies/ChannelGovernanceEnvelopeService.test.ts tests/bootstrap/bootstrapToolRuntime.test.ts tests/cognitive-firewall/ToolGatekeeper.test.ts tests/runtime/agent/ToolGroupCatalog.test.ts --runInBand --forceExit` |
| `npm run qa:zavorth-product-hardening` | `node scripts/zavorth-product-hardening-check.mjs` |
| `npm run release-certify` | `npx tsx scripts/release-certify.ts` |
| `npm run release-certify:json` | `npx tsx scripts/release-certify.ts --json` |
| `npm run release-channels:check` | `node scripts/release-channels-check.mjs` |
| `npm run release:check` | `node scripts/zavorth-release-check.mjs` |
| `npm run security:audit` | `node scripts/security-ci-check.mjs` |
| `npm run security:ci` | `node scripts/security-ci-check.mjs` |
| `npm run security:continuous` | `npx tsx scripts/security-continuous.ts` |
| `npm run security:doctor` | `npx tsx scripts/security-doctor.ts` |
| `npm run security:hooks:install` | `node scripts/install-git-security-hooks.mjs --install` |
| `npm run security:precommit` | `npm run security:secrets --silent && npm run security:supply-chain --silent` |
| `npm run security:prepush` | `npm run security:ci` |
| `npm run security:preset` | `npx tsx scripts/security-preset.ts` |
| `npm run security:runtime-parity:check` | `npx tsx scripts/check-source-runtime-parity.ts` |
| `npm run security:secrets` | `node scripts/secret-guard-check.mjs` |
| `npm run security:supply-chain` | `node scripts/supply-chain-guard.mjs` |
| `npm run surfaces:check` | `node scripts/check-surface-syntax.mjs` |
| `npm run typecheck` | `node --max-old-space-size=4096 node_modules/typescript/bin/tsc -p tsconfig.check-core.json --noEmit` |
| `npm run typecheck:build` | `node --max-old-space-size=8192 node_modules/typescript/bin/tsc -p tsconfig.core.json --noEmit && node --max-old-space-size=4096 node_modules/typescript/bin/tsc -b tsconfig.json` |
| `npm run typecheck:packages-code:ratchet` | `node --import tsx scripts/typecheck-packages-code-ratchet.ts` |
| `npm run typecheck:skip` | `node --max-old-space-size=8192 node_modules/typescript/bin/tsc -p tsconfig.check-core.json --noEmit --skipLibCheck` |
| `npm run typecheck:tests` | `node --max-old-space-size=6144 node_modules/typescript/bin/tsc -p tsconfig.typecheck.json` |
| `npm run typecheck:tests:ratchet` | `node --import tsx scripts/typecheck-tests-ratchet.ts` |
| `npm run verify:arch` | `node scripts/check-gate-manifest.mjs && node scripts/check-composition.mjs && node scripts/check-complexity-baseline.mjs && node scripts/check-contract-registry.mjs && node scripts/check-untrusted-wrappers.mjs && node scripts/check-memory-citation-gate.mjs && node scripts/check-owner-authority-gate.mjs && node --import tsx scripts/check-memory-legacy-purge.ts && node scripts/zavorth-tokens-check.mjs && npm run docs:scripts:check --silent` |
| `npm run verify:fast` | `node scripts/phase-scope-ratchet.mjs --staged && node scripts/secret-guard-check.mjs && node scripts/check-import-integrity.mjs && node scripts/supply-chain-guard.mjs && node scripts/ddd-boundary-check.mjs && node scripts/ci/check-platform-footguns.mjs && node scripts/agnostic-ratchet.mjs && node scripts/env-boundary-ratchet.mjs && node scripts/guard-ui-design-system.mjs && node scripts/guard-packages-code-ui-design-system.mjs && node scripts/guard-wave2-hygiene.mjs && node scripts/guard-parity-matrix.mjs && node scripts/guard-desktop-boundaries.mjs && node scripts/check-remediation-baseline.mjs && node scripts/zavorth-tokens-check.mjs && node scripts/zavorth-i18n-coverage.mjs && npm run test:core && npm run test:ui && npm run test:desktop` |
| `npm run verify:formats` | `npx tsx scripts/verify-format-versions.ts` |
| `npm run verify:full` | `npm run verify:arch && npm run typecheck && npm run typecheck:tests:ratchet && npm run dist:freshness && npm run check:ai-gateway && npm run i18n:all` |
| `npm run verify:packages-code` | `npm run typecheck:packages-code:ratchet && npx jest tests/scripts/packages-code-ddd-ratchet.test.ts tests/scripts/packages-code-agnostic-ratchet.test.ts tests/scripts/packages-code-env-boundary-ratchet.test.ts tests/scripts/packages-code-ui-design-ratchet.test.ts --runInBand` |
| `npm run verify:product-fast` | `npm run cli-commands:check --silent && npm run memory:schema:receipt --silent && npm run zavorth:setup-playbooks:check --silent && npm run zavorth:channel-connection-playbook:check --silent && npm run zavorth:provenance:check --silent && npm run test:parity` |
| `npm run verify:ratchets` | `node scripts/secret-guard-check.mjs && node scripts/check-import-integrity.mjs && node scripts/supply-chain-guard.mjs && node scripts/ddd-boundary-check.mjs && node scripts/ci/check-platform-footguns.mjs && node scripts/agnostic-ratchet.mjs && node scripts/env-boundary-ratchet.mjs && node scripts/guard-ui-design-system.mjs && node scripts/guard-packages-code-ui-design-system.mjs && node scripts/zavorth-tokens-check.mjs && node scripts/zavorth-i18n-coverage.mjs` |
| `npm run web-remote-device-live-plane` | `npx tsx scripts/web-remote-device-live-plane.ts` |
| `npm run web-remote-device-live-plane:check` | `node scripts/web-remote-device-live-plane-check.mjs` |
| `npm run web-surface:check` | `node scripts/check-surface-syntax.mjs --target=web-components` |
| `npm run zavorth:channel-connection-playbook:check` | `node scripts/zavorth-channel-connection-playbook-check.mjs` |
| `npm run zavorth:config-canonical:check` | `node scripts/config-canonical-check.mjs` |
| `npm run zavorth:data-lifecycle` | `npx tsx scripts/zavorth-data-lifecycle.ts` |
| `npm run zavorth:data-lifecycle:check` | `node scripts/zavorth-data-lifecycle-check.mjs` |
| `npm run zavorth:gateway:transport:check` | `node scripts/gateway-transport-check.mjs` |
| `npm run zavorth:home-clean-install:check` | `node scripts/zavorth-home-clean-install-smoke.mjs` |
| `npm run zavorth:i18n:curate` | `npx tsx scripts/zavorth-locale-curation.ts` |
| `npm run zavorth:i18n:seed` | `npx tsx scripts/zavorth-locale-seed.ts` |
| `npm run zavorth:live-host` | `npx tsx scripts/zavorth-live-host-certification.ts` |
| `npm run zavorth:live-host:check` | `node scripts/zavorth-live-host-certification-check.mjs` |
| `npm run zavorth:maturity` | `npx tsx scripts/zavorth-maturity.ts` |
| `npm run zavorth:maturity:check` | `node scripts/zavorth-maturity-check.mjs` |
| `npm run zavorth:memory-encryption:check` | `node scripts/zavorth-memory-encryption-check.mjs` |
| `npm run zavorth:memory-encryption:sqlcipher-smoke` | `node scripts/zavorth-memory-encryption-sqlcipher-smoke.mjs` |
| `npm run zavorth:product-hardening` | `npx tsx scripts/zavorth-product-hardening.ts` |
| `npm run zavorth:provenance:check` | `node --max-old-space-size=3072 scripts/provenance-ratchet.mjs` |
| `npm run zavorth:scheduled-task-operational-guard:check` | `node scripts/zavorth-scheduled-task-operational-guard-check.mjs` |
| `npm run zavorth:setup-playbooks:check` | `node scripts/zavorth-setup-playbooks-check.mjs` |
| `npm run zavorth:tokens:check` | `node scripts/zavorth-tokens-check.mjs` |
| `npm run zavorth:zavorthControl-visual-qa` | `npx tsx scripts/zavorth-control-visual-qa.ts` |
| `npm run zavorth:zavorthControl-visual-qa:check` | `node scripts/zavorth-control-visual-qa-check.mjs` |

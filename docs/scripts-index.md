# Zavorth NPM Scripts Index

This index provides a categorized overview of all 103 npm scripts defined in `package.json`.
Generated automatically by `scripts/generate-scripts-index.ts`.

## Runtime & Execution (3)

| Script Name | Command |
| --- | --- |
| `npm run runtime:build` | `node --max-old-space-size=4096 node_modules/typescript/bin/tsc` |
| `npm run runtime:check` | `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit` |
| `npm run start:supervised` | `node -r ./scripts/register-zavorth-paths.cjs dist/src/host.js` |

## Certification & Verification (2)

| Script Name | Command |
| --- | --- |
| `npm run canary-execution-approval-ledger` | `npx tsx scripts/canary-execution-approval-ledger.ts` |
| `npm run canary-execution-approval-ledger:json` | `npx tsx scripts/canary-execution-approval-ledger.ts --json` |

## Testing & Quality Assurance (33)

| Script Name | Command |
| --- | --- |
| `npm run i18n:coverage` | `node scripts/i18n-coverage-diff.mjs` |
| `npm run test` | `node scripts/run-jest-ci-groups.mjs` |
| `npm run test:approval` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/services/approval/` |
| `npm run test:changed` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --onlyChanged --maxWorkers=50% --passWithNoTests --bail=1` |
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
| `npm run test:ci:platform` | `node scripts/run-jest-ci-groups.mjs --group=platform` |
| `npm run test:ci:runtime-agent` | `node scripts/run-jest-ci-groups.mjs --group=runtime-agent` |
| `npm run test:ci:runtime-other` | `node scripts/run-jest-ci-groups.mjs --group=runtime-other` |
| `npm run test:ci:runtime-sessions` | `node scripts/run-jest-ci-groups.mjs --group=runtime-sessions` |
| `npm run test:ci:security` | `node scripts/run-jest-ci-groups.mjs --group=security` |
| `npm run test:ci:services` | `node scripts/run-jest-ci-groups.mjs --group=services` |
| `npm run test:ci:telegram` | `node scripts/run-jest-ci-groups.mjs --group=telegram` |
| `npm run test:coverage` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --coverage` |
| `npm run test:cross-surface` | `jest tests/integration/CrossSurfaceContinuity.test.ts --runInBand` |
| `npm run test:integration` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --testPathPattern=tests/integration` |
| `npm run test:parity` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/domain/governance/infrastructure/approvals/CrossSurfaceApprovalParity.test.ts` |
| `npm run test:quick` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --maxWorkers=50% --passWithNoTests --bail=1` |
| `npm run test:safe` | `node --max-old-space-size=4096 --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand --no-coverage` |
| `npm run test:smoke:flows` | `node scripts/smoke-suite.mjs` |
| `npm run test:target` | `node --max-old-space-size=8192 node_modules/jest/bin/jest.js` |
| `npm run test:trust` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/services/trust/` |
| `npm run test:unit` | `node --experimental-vm-modules node_modules/jest/bin/jest.js --testPathPattern=tests/(unit\|services\|domain)` |
| `npm run test:web:qa` | `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/domain/surface/presentation/dashboard --runInBand` |
| `npm run test:web:smoke` | `node scripts/web-app-smoke.mjs` |

## Linting & Code Hygiene (3)

| Script Name | Command |
| --- | --- |
| `npm run check:ai-gateway` | `node --max-old-space-size=8192 node_modules/typescript/bin/tsc -p tsconfig.check-ai-gateway.json --noEmit` |
| `npm run lint` | `eslint src scripts tests --ext .ts --ext .tsx` |
| `npm run lint:fix` | `eslint src scripts tests --ext .ts --ext .tsx --fix` |

## Build & Compilation (2)

| Script Name | Command |
| --- | --- |
| `npm run build` | `npm run runtime:build --silent && npm run surfaces:check --silent && npm run product:launchers:build --silent` |
| `npm run build:cli` | `npx esbuild src/presentation/cli/main.ts --bundle --platform=node --format=esm --outfile=dist/cli/main.js --packages=external` |

## Miscellaneous & Utility (60)

| Script Name | Command |
| --- | --- |
| `npm run channel-experience-certification` | `npx tsx scripts/channel-experience-certification.ts` |
| `npm run channel-experience-certification:check` | `node scripts/channel-experience-certification-check.mjs` |
| `npm run cli` | `npm run build --silent && node bin/zavorth.js` |
| `npm run cli-commands:check` | `npx tsx scripts/generate-cli-command-table.ts --check` |
| `npm run cli-commands:generate` | `npx tsx scripts/generate-cli-command-table.ts` |
| `npm run dev` | `npx nodemon --watch src --ext ts --exec "npx tsx src/index.ts"` |
| `npm run dev:supervised` | `npx tsx src/host.ts` |
| `npm run devtools:setup-demo` | `npx tsx devtools/cli/zavorth-setup-demo.ts` |
| `npm run devtools:setup-demo:json` | `npx tsx devtools/cli/zavorth-setup-demo.ts --json` |
| `npm run dist:freshness` | `node scripts/check-dist-freshness.mjs` |
| `npm run final-absorption-certify` | `npx tsx scripts/final-absorption-certify.ts` |
| `npm run final-absorption-certify:json` | `npx tsx scripts/final-absorption-certify.ts --json` |
| `npm run gate` | `npm run typecheck && npm run dist:freshness && npm run cli-commands:check --silent && npm run i18n:all --silent && npm run test:parity && npm run check:ai-gateway` |
| `npm run i18n:all` | `npm run i18n:dup-keys && npm run i18n:icu && npm run i18n:placeholders && npm run i18n:safety && npm run i18n:ratchet && npm run i18n:glossary && npm run i18n:tm && npm run i18n:check && npm run i18n:bin-table` |
| `npm run i18n:bin-table` | `npx tsx scripts/generate-bin-i18n-table.ts --check` |
| `npm run i18n:check` | `node scripts/i18n-english-bleed-check.mjs` |
| `npm run i18n:dup-keys` | `node scripts/i18n-check.mjs` |
| `npm run i18n:glossary` | `node scripts/i18n-glossary-check.mjs` |
| `npm run i18n:icu` | `node scripts/i18n-icu-check.mjs` |
| `npm run i18n:placeholders` | `node scripts/i18n-placeholder-check.mjs` |
| `npm run i18n:ratchet` | `node scripts/i18n-ratchet.mjs` |
| `npm run i18n:safety` | `node scripts/i18n-safety-check.mjs` |
| `npm run i18n:tm` | `node scripts/i18n-tm-check.mjs` |
| `npm run maturity:production-readiness` | `node scripts/maturity-production-readiness.mjs` |
| `npm run maturity:production-readiness:json` | `node scripts/maturity-production-readiness.mjs --json` |
| `npm run maturity:production-readiness:strict` | `node scripts/maturity-production-readiness.mjs --strict` |
| `npm run module-sdk-export:check` | `node scripts/module-sdk-export-check.mjs` |
| `npm run postinstall` | `node scripts/ensure-code-runtime.mjs \|\| true` |
| `npm run product:launchers:build` | `node --max-old-space-size=4096 node_modules/typescript/bin/tsc -p tsconfig.ops.json` |
| `npm run qa:module-sdk-export` | `node scripts/module-sdk-export-check.mjs` |
| `npm run qa:web-app-polish` | `npx tsx scripts/web-app-polish.ts --require-pass` |
| `npm run qa:zavorth-native-capability-certification` | `npx tsx scripts/zavorth-native-capability-certification.ts` |
| `npm run qa:zavorth-product-hardening` | `node scripts/zavorth-product-hardening-check.mjs` |
| `npm run release-certify` | `npx tsx scripts/release-certify.ts` |
| `npm run release-certify:json` | `npx tsx scripts/release-certify.ts --json` |
| `npm run security:audit` | `node scripts/security-ci-check.mjs` |
| `npm run security:ci` | `node scripts/security-ci-check.mjs` |
| `npm run security:continuous` | `npx tsx scripts/security-continuous.ts` |
| `npm run security:doctor` | `npx tsx scripts/security-doctor.ts` |
| `npm run security:hooks:install` | `node scripts/install-git-security-hooks.mjs --install` |
| `npm run security:precommit` | `npm run security:secrets --silent && npm run security:supply-chain --silent` |
| `npm run security:prepush` | `npm run security:ci` |
| `npm run security:preset` | `npx tsx scripts/security-preset.ts` |
| `npm run security:secrets` | `node scripts/secret-guard-check.mjs` |
| `npm run security:supply-chain` | `npx tsx scripts/supply-chain-check.ts` |
| `npm run surfaces:check` | `node scripts/check-surface-syntax.mjs` |
| `npm run typecheck` | `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit` |
| `npm run typecheck:skip` | `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit --skipLibCheck` |
| `npm run verify:formats` | `npx tsx scripts/verify-format-versions.ts` |
| `npm run web-surface:check` | `node scripts/check-surface-syntax.mjs --target=web-components` |
| `npm run zavorth:data-lifecycle` | `npx tsx scripts/zavorth-data-lifecycle.ts` |
| `npm run zavorth:data-lifecycle:check` | `node scripts/zavorth-data-lifecycle-check.mjs` |
| `npm run zavorth:home-clean-install:check` | `node scripts/zavorth-home-clean-install-smoke.mjs` |
| `npm run zavorth:live-host` | `npx tsx scripts/zavorth-live-host-certification.ts` |
| `npm run zavorth:live-host:check` | `node scripts/zavorth-live-host-certification-check.mjs` |
| `npm run zavorth:maturity` | `npx tsx scripts/zavorth-maturity.ts` |
| `npm run zavorth:maturity:check` | `node scripts/zavorth-maturity-check.mjs` |
| `npm run zavorth:product-hardening` | `npx tsx scripts/zavorth-product-hardening.ts` |
| `npm run zavorth:zavorthControl-visual-qa` | `npx tsx scripts/zavorth-control-visual-qa.ts` |
| `npm run zavorth:zavorthControl-visual-qa:check` | `node scripts/zavorth-control-visual-qa-check.mjs` |

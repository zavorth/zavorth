#!/usr/bin/env node
/**
 * Smoke: Code CLI cutover — monorepo is source of truth; single public bin.
 *
 *   node scripts/smoke-code-cutover.mjs
 *   npm run code:cutover:smoke
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function fail(msg) {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function pass(msg) {
  console.log(`PASS: ${msg}`)
}

const sot = path.join(root, "packages/code/SOURCE-OF-TRUTH.md")
if (!fs.existsSync(sot)) fail("SOURCE-OF-TRUTH.md missing")
const sotText = fs.readFileSync(sot, "utf8")
if (!/source of truth/i.test(sotText) || !/packages\/code/i.test(sotText)) {
  fail("SOURCE-OF-TRUTH.md content incomplete")
}
pass("SOURCE-OF-TRUTH.md present")

const manifestPath = path.join(root, "packages/code/SYNC-MANIFEST.json")
if (fs.existsSync(manifestPath)) {
  const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  if (m.sourceOfTruth !== "monorepo") {
    fail(`SYNC-MANIFEST sourceOfTruth=${m.sourceOfTruth}`)
  }
  if (m.binaryPolicy?.separateCodingBin === true) {
    fail("manifest still claims separate coding bin")
  }
  pass("SYNC-MANIFEST.json cutover fields")
} else {
  pass("SYNC-MANIFEST.json optional until first --check write")
}

const indexTs = path.join(root, "packages/code/cli/src/index.ts")
if (!fs.existsSync(indexTs)) fail("packages/code/cli/src/index.ts missing")
pass("Code CLI entrypoint present")

const cliPkgPath = path.join(root, "packages/code/cli/package.json")
if (fs.existsSync(cliPkgPath)) {
  const cli = JSON.parse(fs.readFileSync(cliPkgPath, "utf8"))
  if (cli.bin && Object.keys(cli.bin).length > 0) {
    fail("@zavorth/cli must not declare a public bin (single-bin policy)")
  }
  pass("single public bin policy")
}

console.log("code cutover smoke ok")

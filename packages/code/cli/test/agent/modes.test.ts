import { describe, expect, test } from "bun:test"
import { CORE_BUILD_SPEC, CORE_PLAN_SPEC } from "@zavorth/shared/modes/index"
import { deriveHardPermission, NATIVE_AGENT_SPECS } from "../../src/agent/modes"

describe("cli agent modes derive from the shared mode domain", () => {
  test("plan invariants equal the shared core/plan spec (no restated rules)", () => {
    const derived = deriveHardPermission(CORE_PLAN_SPEC, [
      ".zavorth/plans/*.md",
      "plans/plan.md",
    ])
    expect(derived).toEqual({
      bash: { "*": "deny" },
      edit: { "*": "deny", ".zavorth/plans/*.md": "allow", "plans/plan.md": "allow" },
      change_directory: { "*": "deny" },
      workflow: { "*": "deny" },
    })
  })

  test("plan derivation without the carve-out capability would still deny shell and edit", () => {
    const stripped = {
      ...CORE_PLAN_SPEC,
      capabilities: {
        ...CORE_PLAN_SPEC.capabilities,
        allow: CORE_PLAN_SPEC.capabilities.allow.filter((c) => c !== "write_plan_file"),
      },
    }
    const derived = deriveHardPermission(stripped)
    expect(derived.edit).toEqual({ "*": "deny" })
    expect(derived.bash).toEqual({ "*": "deny" })
  })

  test("build derives no invariants — its spec grants write and execute", () => {
    expect(deriveHardPermission(NATIVE_AGENT_SPECS.build)).toEqual({})
    expect(deriveHardPermission(CORE_BUILD_SPEC)).toEqual({})
  })

  test("compose is not derived yet (documented divergence), but the spec itself gates", () => {
    // The shared core/orchestrator spec is workspace-tier: no direct shell,
    // no direct writes. The CLI compose agent does not consume this yet —
    // aligning it is a behavior decision (see agent/modes.ts).
    const orchestratorDerived = deriveHardPermission(NATIVE_AGENT_SPECS.compose)
    expect(orchestratorDerived.bash).toEqual({ "*": "deny" })
    expect(orchestratorDerived.edit).toEqual({ "*": "deny" })
  })
})

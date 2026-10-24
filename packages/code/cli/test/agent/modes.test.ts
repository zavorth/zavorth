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

  test("compose derives the orchestrator invariants from the shared spec", () => {
    // The shared core/orchestrator spec: orchestrators delegate execution
    // (bash denied non-relaxably) and write only plan/workflow artifacts
    // (the write_plan_file carve-out).
    const derived = deriveHardPermission(NATIVE_AGENT_SPECS.compose, ["/plans/*.md"])
    expect(derived).toEqual({
      bash: { "*": "deny" },
      edit: { "*": "deny", "/plans/*.md": "allow" },
    })
  })

  test("the orchestrator spec authorizes its own write tool via write_plan_file", () => {
    // Self-consistency: tools.allow includes 'write', so the capability that
    // authorizes it must exist — and it is the plan-file carve-out only.
    expect(NATIVE_AGENT_SPECS.compose.capabilities.allow).toContain("write_plan_file")
    expect(NATIVE_AGENT_SPECS.compose.capabilities.allow).not.toContain("write_files")
    expect(NATIVE_AGENT_SPECS.compose.capabilities.deny).toContain("execute_commands")
  })
})

import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { MARK } from "../status"
import { ZavorthReadyToGoService } from "@zavorth/application/services/ZavorthReadyToGoService"
import type { ZavorthReadyToGoSnapshot } from "@zavorth/application/services/ZavorthReadyToGoService"

function renderReadyTable(snapshot: ZavorthReadyToGoSnapshot): string {
  const { summary, channels, provider, guidedFixes } = snapshot
  const lines: string[] = []

  lines.push("")
  lines.push("  ┌─ Readiness ─────────────────────────────────────────────────────────┐")
  lines.push("  │                                                                      │")

  const statusIcon = (ready: boolean) => (ready ? MARK.ok : MARK.fail)
  const checks = [
    { label: "Runtime", ready: summary.runtimeReady },
    { label: "Provider", ready: summary.providerReady },
    { label: "Gateway", ready: summary.zavorthControlReady },
    { label: "Channels", ready: channels.zavorthControl === "ready" || channels.telegram === "ready" },
    { label: "Approvals", ready: summary.approvalsReady },
  ]

  for (const check of checks) {
    lines.push(`  │  ${statusIcon(check.ready)} ${check.label.padEnd(12)} ${check.ready ? "Ready" : "Attention"}                                    │`)
  }

  lines.push("  │                                                                      │")
  lines.push("  └──────────────────────────────────────────────────────────────────────┘")
  lines.push("")

  if (guidedFixes.length > 0) {
    lines.push(`  ${MARK.warn} Guided fixes available:`)
    for (const fix of guidedFixes.slice(0, 3)) {
      lines.push(`     • ${fix.title}`)
    }
    if (guidedFixes.length > 3) {
      lines.push(`     … and ${guidedFixes.length - 3} more`)
    }
    lines.push("")
  }

  const overall = snapshot.status === "ready" ? `${MARK.ok} Ready for remote use` :
                  snapshot.status === "attention" ? `${MARK.warn} Attention needed` : `${MARK.fail} Not ready`
  lines.push(`  ${overall}`)
  lines.push("")

  return lines.join("\n")
}

export const ReadyCommand = cmd({
  command: "ready",
  describe: "Runtime readiness gate — provider, memory, gateway, channels, approvals",
  builder: (yargs) =>
    yargs
      .option("json", {
        type: "boolean",
        describe: "Output machine-readable JSON",
      })
      .option("wait", {
        type: "boolean",
        describe: "Wait until ready (poll)",
      })
      .option("timeout", {
        type: "number",
        describe: "Timeout in seconds for --wait",
        default: 300,
      })
      .option("refresh-providers", {
        type: "boolean",
        describe: "Refresh provider live status",
      })
      .option("require-pass", {
        type: "boolean",
        describe: "Exit with error if not ready",
      }),
  handler: async (args) => {
    const service = new ZavorthReadyToGoService()

    const snapshot = await service.buildSnapshot({
      refreshProviders: args["refresh-providers"] === true,
      includeAdvancedProviders: false,
      userId: "local-user",
      sessionId: "ready-check",
      workspaceHint: process.cwd(),
    })

    if (args.json) {
      const output: Record<string, unknown> = {
        ready: snapshot.status === "ready",
        status: snapshot.status,
        timestamp: snapshot.generatedAt,
        checks: {
          runtime: snapshot.summary.runtimeReady,
          provider: snapshot.summary.providerReady,
          gateway: snapshot.summary.zavorthControlReady,
          channels: snapshot.channels.zavorthControl === "ready" || snapshot.channels.telegram === "ready",
          approvals: snapshot.summary.approvalsReady,
        },
        headline: snapshot.headline,
        guidedFixes: snapshot.guidedFixes.map((f: { title: string; status: string }) => ({ title: f.title, status: f.status })),
      }
      console.log(JSON.stringify(output, null, 2))
      process.exitCode = snapshot.status === "ready" ? 0 : 1
      return
    }

    const output = renderReadyTable(snapshot)
    UI.println(output)

    const exitCode = snapshot.status === "ready" ? 0 : (args["require-pass"] ? 1 : 0)
    process.exitCode = exitCode
  },
})
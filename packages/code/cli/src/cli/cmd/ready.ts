import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { MARK } from "../status"
import { ReadinessService } from "@zavorth/domain/governance/application/ReadinessService"

export const ReadyCommand = cmd({
  command: "ready",
  describe: "Runtime readiness gate — provider, memory, gateway, channels, approvals",
  builder: (yargs) =>
    yargs
      .option("json", { type: "boolean", describe: "JSON output" })
      .option("wait", { type: "boolean", describe: "Wait until ready" })
      .option("timeout", { type: "number", describe: "Timeout seconds", default: 300 }),
  handler: async (argv) => {
    const service = new ReadinessService()
    const result = await service.check({ wait: argv.wait, timeout: argv.timeout })
    if (argv.json) {
      console.log(JSON.stringify(result, null, 2))
    } else {
      const status = result.ready ? `${MARK.ok} Ready` : `${MARK.fail} Not Ready`
      console.log(status)
      for (const check of result.checks) {
        const icon = check.pass ? MARK.ok : MARK.fail
        console.log(`  ${icon} ${check.name}: ${check.message}`)
      }
    }
    process.exitCode = result.ready ? 0 : 1
  },
})
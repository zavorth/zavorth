import { cmd } from "@/cli/cmd/cmd"
import { ResetService } from "@zavorth/domain/system/application/ResetService"

export const ResetCommand = cmd({
  command: "reset <subcommand>",
  describe: "Reset local caches, transient state, and logs",
  builder: (yargs) =>
    yargs
      .command(
        "cache",
        "Reset cache",
        () => {},
        async () => {
          const service = new ResetService()
          await service.resetCache()
          console.log("Cache reset")
        }
      )
      .command(
        "logs",
        "Reset logs",
        () => {},
        async () => {
          const service = new ResetService()
          await service.resetLogs()
          console.log("Logs reset")
        }
      )
      .command(
        "state",
        "Reset state",
        () => {},
        async () => {
          const service = new ResetService()
          await service.resetState()
          console.log("State reset")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
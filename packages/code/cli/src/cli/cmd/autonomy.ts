import { cmd } from "@/cli/cmd/cmd"
import { AutonomyService } from "@zavorth/domain/operator/application/AutonomyService"

export const AutonomyCommand = cmd({
  command: "autonomy <subcommand>",
  describe: "Manage quiet autonomy mode and background runs",
  builder: (yargs) =>
    yargs
      .command(
        "enable",
        "Enable autonomy",
        () => {},
        async () => {
          const service = new AutonomyService()
          await service.enable()
          console.log("Autonomy enabled")
        }
      )
      .command(
        "disable",
        "Disable autonomy",
        () => {},
        async () => {
          const service = new AutonomyService()
          await service.disable()
          console.log("Autonomy disabled")
        }
      )
      .command(
        "status",
        "Autonomy status",
        () => {},
        async () => {
          const service = new AutonomyService()
          const status = await service.getStatus()
          console.log(`Autonomy: ${status.enabled ? "enabled" : "disabled"}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
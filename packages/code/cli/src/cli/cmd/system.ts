import { cmd } from "@/cli/cmd/cmd"
import { SystemService } from "@zavorth/domain/system/application/SystemService"

export const SystemCommand = cmd({
  command: "system <subcommand>",
  describe: "Overall system diagnostic overview",
  builder: (yargs) =>
    yargs
      .command(
        "status",
        "System status",
        () => {},
        async () => {
          const service = new SystemService()
          const status = await service.status()
          console.log(JSON.stringify(status, null, 2))
        }
      )
      .command(
        "info",
        "System info",
        () => {},
        async () => {
          const service = new SystemService()
          const info = await service.info()
          console.log(JSON.stringify(info, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { MnemosService } from "@zavorth/domain/memory/application/MnemosService"

export const MnemosCommand = cmd({
  command: "mnemos <subcommand>",
  describe: "Mnemos memory controls",
  builder: (yargs) =>
    yargs
      .command(
        "status",
        "Mnemos status",
        () => {},
        async () => {
          const service = new MnemosService()
          const status = await service.status()
          console.log(JSON.stringify(status, null, 2))
        }
      )
      .command(
        "compact",
        "Compact memory",
        () => {},
        async () => {
          const service = new MnemosService()
          await service.compact()
          console.log("Memory compacted")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
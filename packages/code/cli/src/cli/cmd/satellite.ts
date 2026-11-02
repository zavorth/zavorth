import { cmd } from "@/cli/cmd/cmd"
import { SatelliteService } from "@zavorth/domain/operator/application/SatelliteService"

export const SatelliteCommand = cmd({
  command: "satellite <subcommand>",
  describe: "Satellite controls",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List satellites",
        () => {},
        async () => {
          const service = new SatelliteService()
          const satellites = await service.list()
          for (const s of satellites) {
            console.log(`${s.id}: ${s.status}`)
          }
        }
      )
      .command(
        "connect <id>",
        "Connect satellite",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SatelliteService()
          await service.connect(argv.id)
          console.log(`Satellite ${argv.id} connected`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
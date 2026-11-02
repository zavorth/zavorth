import { cmd } from "@/cli/cmd/cmd"
import { DeviceService } from "@zavorth/domain/system/application/DeviceService"

export const DevicesCommand = cmd({
  command: "devices <subcommand>",
  describe: "List and verify registered companion devices",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List devices",
        () => {},
        async () => {
          const service = new DeviceService()
          const devices = await service.list()
          for (const d of devices) {
            console.log(`${d.id}: ${d.name} (${d.status})`)
          }
        }
      )
      .command(
        "verify <id>",
        "Verify device",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new DeviceService()
          await service.verify(argv.id)
          console.log(`Device ${argv.id} verified`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
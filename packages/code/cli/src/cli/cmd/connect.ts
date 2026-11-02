import { cmd } from "@/cli/cmd/cmd"
import { ChannelService } from "@zavorth/domain/channels/application/ChannelService"

export const ConnectCommand = cmd({
  command: "connect <subcommand>",
  describe: "Connect external mailboxes, calendars, channels, and payment rails",
  builder: (yargs) =>
    yargs
      .command(
        "add <type>",
        "Add connection",
        (yargs) =>
          yargs
            .positional("type", { type: "string", demandOption: true })
            .option("config", { type: "string", describe: "Config JSON" }),
        async (argv) => {
          const service = new ChannelService()
          await service.connect(argv.type, argv.config ? JSON.parse(argv.config) : {})
          console.log(`Connection ${argv.type} added`)
        }
      )
      .command(
        "list",
        "List connections",
        () => {},
        async () => {
          const service = new ChannelService()
          const conns = await service.listConnections()
          for (const c of conns) {
            console.log(`${c.id}: ${c.type} (${c.status})`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
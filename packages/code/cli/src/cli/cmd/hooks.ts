import { cmd } from "@/cli/cmd/cmd"
import { HooksService } from "@zavorth/domain/system/application/HooksService"

export const HooksCommand = cmd({
  command: "hooks <subcommand>",
  describe: "Inspect and configure lifecycle event hooks",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List hooks",
        () => {},
        async () => {
          const service = new HooksService()
          const hooks = await service.list()
          for (const h of hooks) {
            console.log(`${h.event}: ${h.command}`)
          }
        }
      )
      .command(
        "add <event> <command>",
        "Add hook",
        (yargs) =>
          yargs
            .positional("event", { type: "string", demandOption: true })
            .positional("command", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new HooksService()
          await service.add(argv.event, argv.command)
          console.log("Hook added")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
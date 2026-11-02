import { cmd } from "@/cli/cmd/cmd"
import { ActionHarnessService } from "@zavorth/domain/operator/application/ActionHarnessService"

export const ActionsCommand = cmd({
  command: "actions <subcommand>",
  describe: "Action harness",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List actions",
        () => {},
        async () => {
          const service = new ActionHarnessService()
          const actions = await service.list()
          for (const a of actions) {
            console.log(`${a.id}: ${a.description}`)
          }
        }
      )
      .command(
        "run <name>",
        "Run action",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ActionHarnessService()
          await service.run(argv.name)
          console.log(`Action ${argv.name} executed`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
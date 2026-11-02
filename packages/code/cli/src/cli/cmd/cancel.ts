import { cmd } from "@/cli/cmd/cmd"
import { TaskService } from "@zavorth/domain/task/application/TaskService"

export const CancelCommand = cmd({
  command: "cancel <subcommand>",
  describe: "Cancel work",
  builder: (yargs) =>
    yargs
      .command(
        "run <id>",
        "Cancel work",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new TaskService()
          await service.cancel(argv.id)
          console.log(`Work ${argv.id} cancelled`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
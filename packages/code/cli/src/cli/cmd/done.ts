import { cmd } from "@/cli/cmd/cmd"
import { TaskService } from "@zavorth/domain/task/application/TaskService"

export const DoneCommand = cmd({
  command: "done <subcommand>",
  describe: "Complete work",
  builder: (yargs) =>
    yargs
      .command(
        "mark <id>",
        "Mark done",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new TaskService()
          await service.complete(argv.id)
          console.log(`Work ${argv.id} completed`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
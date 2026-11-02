import { cmd } from "@/cli/cmd/cmd"
import { TaskService } from "@zavorth/domain/task/application/TaskService"

export const RetryCommand = cmd({
  command: "retry <subcommand>",
  describe: "Retry work",
  builder: (yargs) =>
    yargs
      .command(
        "run <id>",
        "Retry work",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new TaskService()
          await service.retry(argv.id)
          console.log(`Work ${argv.id} retried`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
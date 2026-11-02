import { cmd } from "@/cli/cmd/cmd"
import { TaskService } from "@zavorth/domain/task/application/TaskService"

export const LaterCommand = cmd({
  command: "later <subcommand>",
  describe: "Defer work",
  builder: (yargs) =>
    yargs
      .command(
        "add <text>",
        "Defer work",
        (yargs) => yargs.positional("text", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new TaskService()
          await service.defer(argv.text)
          console.log(`Work deferred: ${argv.text}`)
        }
      )
      .command(
        "list",
        "List deferred work",
        () => {},
        async () => {
          const service = new TaskService()
          const deferred = await service.listDeferred()
          for (const d of deferred) {
            console.log(`${d.id}: ${d.text}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
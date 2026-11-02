import { cmd } from "@/cli/cmd/cmd"
import { TaskService } from "@zavorth/domain/task/application/TaskService"

export const TasksCommand = cmd({
  command: "tasks <subcommand>",
  describe: "Task plane",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List tasks",
        () => {},
        async () => {
          const service = new TaskService()
          const tasks = await service.list()
          for (const t of tasks) {
            console.log(`${t.id}: ${t.title} (${t.status})`)
          }
        }
      )
      .command(
        "create <title>",
        "Create task",
        (yargs) => yargs.positional("title", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new TaskService()
          await service.create(argv.title)
          console.log(`Task created`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
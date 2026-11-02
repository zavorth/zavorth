import { cmd } from "@/cli/cmd/cmd"
import { TaskService } from "@zavorth/domain/task/application/TaskService"

export const WorkCommand = cmd({
  command: "work <subcommand>",
  describe: "Active work",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List active work",
        () => {},
        async () => {
          const service = new TaskService()
          const work = await service.listActive()
          for (const w of work) {
            console.log(`${w.id}: ${w.title}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
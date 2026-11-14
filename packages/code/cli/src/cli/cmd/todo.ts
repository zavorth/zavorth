import { cmd } from "@/cli/cmd/cmd"
import { MARK } from "../status"
import { TaskService } from "@zavorth/domain/task/application/TaskService"

export const TodoCommand = cmd({
  command: "todo <subcommand>",
  describe: "Todo / work queue",
  builder: (yargs) =>
    yargs
      .command(
        "add <text>",
        "Add todo",
        (yargs) => yargs.positional("text", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new TaskService()
          await service.addTodo(argv.text)
          console.log(`Todo added: ${argv.text}`)
        }
      )
      .command(
        "list",
        "List todos",
        () => {},
        async () => {
          const service = new TaskService()
          const todos = await service.listTodos()
          for (const t of todos) {
            console.log(`${t.status === "done" ? MARK.ok : MARK.pending} ${t.text}`)
          }
        }
      )
      .command(
        "done <id>",
        "Mark todo done",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new TaskService()
          await service.completeTodo(argv.id)
          console.log(`Todo ${argv.id} completed`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { MARK } from "../status"
import { TaskStore } from "@zavorth/domain/task/application/TaskStore"

export const TaskCommand = cmd({
  command: "task <subcommand>",
  describe: "Task/kanban management",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List tasks",
        () => {},
        async () => {
          const store = new TaskStore()
          const tasks = await store.list()
          for (const task of tasks) {
            const status = task.completed ? MARK.ok : task.inProgress ? "→" : MARK.pending
            console.log(`${status} ${task.id}: ${task.title}`)
          }
        }
      )
      .command(
        "create <title>",
        "Create a new task",
        (yargs) => yargs.positional("title", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new TaskStore()
          const task = await store.create(argv.title)
          console.log(`Created task ${task.id}: ${task.title}`)
        }
      )
      .command(
        "done <id>",
        "Mark task as done",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new TaskStore()
          await store.done(argv.id)
          console.log(`Task ${argv.id} marked as done`)
        }
      )
      .command(
        "cancel <id>",
        "Cancel a task",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new TaskStore()
          await store.cancel(argv.id)
          console.log(`Task ${argv.id} cancelled`)
        }
      )
      .command(
        "retry <id>",
        "Retry a task",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new TaskStore()
          await store.retry(argv.id)
          console.log(`Task ${argv.id} queued for retry`)
        }
      )
      .command(
        "defer <id>",
        "Defer a task",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new TaskStore()
          await store.defer(argv.id)
          console.log(`Task ${argv.id} deferred`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {}, // Handled by subcommands
})
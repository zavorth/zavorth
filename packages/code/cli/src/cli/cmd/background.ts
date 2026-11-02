import { cmd } from "@/cli/cmd/cmd"
import { BackgroundService } from "@zavorth/domain/operator/application/BackgroundService"

export const BackgroundCommand = cmd({
  command: "background <subcommand>",
  describe: "Control background tasks and scheduled tasks",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List background tasks",
        () => {},
        async () => {
          const service = new BackgroundService()
          const tasks = await service.list()
          for (const t of tasks) {
            console.log(`${t.id}: ${t.status}`)
          }
        }
      )
      .command(
        "cancel <id>",
        "Cancel background task",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new BackgroundService()
          await service.cancel(argv.id)
          console.log(`Task ${argv.id} cancelled`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
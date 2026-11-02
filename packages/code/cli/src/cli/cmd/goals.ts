import { cmd } from "@/cli/cmd/cmd"
import { GoalsService } from "@zavorth/domain/operator/application/GoalsService"

export const GoalsCommand = cmd({
  command: "goals <subcommand>",
  describe: "Define, track, and execute autonomous agent goals",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List goals",
        () => {},
        async () => {
          const service = new GoalsService()
          const goals = await service.list()
          for (const g of goals) {
            console.log(`${g.id}: ${g.description} (${g.status})`)
          }
        }
      )
      .command(
        "create <description>",
        "Create goal",
        (yargs) => yargs.positional("description", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new GoalsService()
          await service.create(argv.description)
          console.log("Goal created")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
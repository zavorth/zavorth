import { cmd } from "@/cli/cmd/cmd"
import { DiffService } from "@zavorth/domain/operator/application/DiffService"

export const DiffCommand = cmd({
  command: "diff <subcommand>",
  describe: "Sandbox diff before approval",
  builder: (yargs) =>
    yargs
      .command(
        "show <id>",
        "Show diff",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new DiffService()
          const diff = await service.show(argv.id)
          console.log(JSON.stringify(diff, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
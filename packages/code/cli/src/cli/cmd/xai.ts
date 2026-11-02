import { cmd } from "@/cli/cmd/cmd"
import { XAIService } from "@zavorth/domain/providers/application/XAIService"

export const XAICommand = cmd({
  command: "xai <subcommand>",
  describe: "Inspect explainability logs and model decision traces",
  builder: (yargs) =>
    yargs
      .command(
        "show <id>",
        "Show explainability",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new XAIService()
          const xai = await service.show(argv.id)
          console.log(JSON.stringify(xai, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { ChangePreviewService } from "@zavorth/domain/governance/application/ChangePreviewService"

export const ChangePreviewCommand = cmd({
  command: "change-preview <subcommand>",
  describe: "Counterfactual change preview before approve",
  builder: (yargs) =>
    yargs
      .command(
        "run <change>",
        "Run preview",
        (yargs) => yargs.positional("change", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ChangePreviewService()
          const preview = await service.preview(argv.change)
          console.log(JSON.stringify(preview, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { InferenceService } from "@zavorth/domain/providers/application/InferenceService"

export const InferCommand = cmd({
  command: "infer <subcommand>",
  describe: "Run direct inference test queries against configured providers",
  builder: (yargs) =>
    yargs
      .command(
        "run <prompt>",
        "Run inference",
        (yargs) =>
          yargs
            .positional("prompt", { type: "string", demandOption: true })
            .option("model", { type: "string", describe: "Model override" }),
        async (argv) => {
          const service = new InferenceService()
          const result = await service.run(argv.prompt, { model: argv.model })
          console.log(result)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
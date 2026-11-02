import { cmd } from "@/cli/cmd/cmd"
import { CompletionService } from "@zavorth/domain/config/application/CompletionService"

export const CompletionsCommand = cmd({
  command: "completions <subcommand>",
  describe: "Generate and install shell auto-completion scripts for bash, zsh, and fish",
  builder: (yargs) =>
    yargs
      .command(
        "generate <shell>",
        "Generate completions",
        (yargs) => yargs.positional("shell", { type: "string", demandOption: true, choices: ["bash", "zsh", "fish"] }),
        async (argv) => {
          const service = new CompletionService()
          const script = await service.generate(argv.shell)
          console.log(script)
        }
      )
      .command(
        "install",
        "Install completions",
        () => {},
        async () => {
          const service = new CompletionService()
          await service.install()
          console.log("Completions installed")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
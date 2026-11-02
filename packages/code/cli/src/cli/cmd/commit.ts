import { cmd } from "@/cli/cmd/cmd"
import { CommitService } from "@zavorth/domain/operator/application/CommitService"

export const CommitCommand = cmd({
  command: "commit <subcommand>",
  describe: "Commit helpers",
  builder: (yargs) =>
    yargs
      .command(
        "create <message>",
        "Create commit",
        (yargs) => yargs.positional("message", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new CommitService()
          await service.create(argv.message)
          console.log("Commit created")
        }
      )
      .command(
        "amend",
        "Amend commit",
        () => {},
        async () => {
          const service = new CommitService()
          await service.amend()
          console.log("Commit amended")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
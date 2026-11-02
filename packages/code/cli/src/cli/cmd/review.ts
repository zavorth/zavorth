import { cmd } from "@/cli/cmd/cmd"
import { ReviewService } from "@zavorth/domain/operator/application/ReviewService"

export const ReviewCommand = cmd({
  command: "review <subcommand>",
  describe: "Governed review",
  builder: (yargs) =>
    yargs
      .command(
        "create <target>",
        "Create review",
        (yargs) => yargs.positional("target", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ReviewService()
          await service.create(argv.target)
          console.log(`Review created for ${argv.target}`)
        }
      )
      .command(
        "list",
        "List reviews",
        () => {},
        async () => {
          const service = new ReviewService()
          const reviews = await service.list()
          for (const r of reviews) {
            console.log(`${r.id}: ${r.target} (${r.status})`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
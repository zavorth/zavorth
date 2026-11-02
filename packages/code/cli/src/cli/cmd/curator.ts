import { cmd } from "@/cli/cmd/cmd"
import { CuratorService } from "@zavorth/domain/operator/application/CuratorService"

export const CuratorCommand = cmd({
  command: "curator <subcommand>",
  describe: "Curator",
  builder: (yargs) =>
    yargs
      .command(
        "run",
        "Run curator",
        () => {},
        async () => {
          const service = new CuratorService()
          await service.run()
          console.log("Curator run completed")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
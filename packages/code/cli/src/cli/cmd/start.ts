import { cmd } from "@/cli/cmd/cmd"
import { RuntimeService } from "@zavorth/domain/runtime/application/RuntimeService"

export const StartCommand = cmd({
  command: "start <subcommand>",
  describe: "Start or resume local runtime",
  builder: (yargs) =>
    yargs
      .command(
        "resume",
        "Resume runtime",
        () => {},
        async () => {
          const service = new RuntimeService()
          await service.resume()
          console.log("Runtime resumed")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
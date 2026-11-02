import { cmd } from "@/cli/cmd/cmd"
import { DailyService } from "@zavorth/domain/system/application/DailyService"

export const DailyCommand = cmd({
  command: "daily <subcommand>",
  describe: "Daily operational summary and agent telemetry",
  builder: (yargs) =>
    yargs
      .command(
        "show",
        "Show daily summary",
        () => {},
        async () => {
          const service = new DailyService()
          const summary = await service.getSummary()
          console.log(JSON.stringify(summary, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
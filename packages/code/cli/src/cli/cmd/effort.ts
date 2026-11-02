import { cmd } from "@/cli/cmd/cmd"
import { EffortService } from "@zavorth/domain/operator/application/EffortService"

export const EffortCommand = cmd({
  command: "effort <subcommand>",
  describe: "Effort level",
  builder: (yargs) =>
    yargs
      .command(
        "set <level>",
        "Set effort level",
        (yargs) => yargs.positional("level", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new EffortService()
          await service.setLevel(argv.level)
          console.log(`Effort level set to ${argv.level}`)
        }
      )
      .command(
        "show",
        "Show effort level",
        () => {},
        async () => {
          const service = new EffortService()
          const level = await service.getLevel()
          console.log(`Effort level: ${level}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
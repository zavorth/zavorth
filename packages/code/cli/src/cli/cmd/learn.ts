import { cmd } from "@/cli/cmd/cmd"
import { LearningService } from "@zavorth/domain/operator/application/LearningService"

export const LearnCommand = cmd({
  command: "learn <subcommand>",
  describe: "Learning / narrative surfaces",
  builder: (yargs) =>
    yargs
      .command(
        "record <topic>",
        "Record learning",
        (yargs) => yargs.positional("topic", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new LearningService()
          await service.record(argv.topic)
          console.log(`Learning recorded: ${argv.topic}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
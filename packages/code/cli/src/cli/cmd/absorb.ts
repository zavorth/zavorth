import { cmd } from "@/cli/cmd/cmd"
import { AbsorbService } from "@zavorth/domain/governance/application/AbsorbService"

export const AbsorbCommand = cmd({
  command: "absorb <subcommand>",
  describe: "Absorb skill/plugin/MCP under quarantine with risk report",
  builder: (yargs) =>
    yargs
      .command(
        "analyze <id>",
        "Analyze capability",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new AbsorbService()
          const report = await service.analyze(argv.id)
          console.log(JSON.stringify(report, null, 2))
        }
      )
      .command(
        "approve <id>",
        "Approve capability",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new AbsorbService()
          await service.approve(argv.id)
          console.log(`Capability ${argv.id} approved`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
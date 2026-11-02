import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { InspectService } from "@zavorth/domain/observability/application/InspectService"

export const InspectCommand = cmd({
  command: "inspect <subcommand>",
  describe: "System inspection",
  builder: (yargs) =>
    yargs
      .command(
        "run",
        "Run inspection",
        (yargs) =>
          yargs.option("deep", { type: "boolean", describe: "Deep inspection" }),
        async (argv) => {
          const service = new InspectService()
          const result = await service.inspect({ deep: argv.deep })
          console.log(JSON.stringify(result, null, 2))
        }
      )
      .command(
        "export",
        "Export inspection",
        () => {},
        async () => {
          const service = new InspectService()
          const result = await service.export()
          console.log(JSON.stringify(result, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
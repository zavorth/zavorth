import { cmd } from "@/cli/cmd/cmd"
import { SkinService } from "@zavorth/domain/config/application/SkinService"

export const SkinCommand = cmd({
  command: "skin <subcommand>",
  describe: "List, inspect, and apply terminal UI skins and themes",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List skins",
        () => {},
        async () => {
          const service = new SkinService()
          const skins = await service.list()
          for (const s of skins) {
            console.log(`${s.name}: ${s.description}`)
          }
        }
      )
      .command(
        "apply <name>",
        "Apply skin",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SkinService()
          await service.apply(argv.name)
          console.log(`Skin ${argv.name} applied`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
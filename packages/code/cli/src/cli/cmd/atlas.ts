import { cmd } from "@/cli/cmd/cmd"
import { AtlasService } from "@zavorth/domain/operator/application/AtlasService"

export const AtlasCommand = cmd({
  command: "atlas <subcommand>",
  describe: "Explore capability atlas and catalog categorization",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List atlas entries",
        () => {},
        async () => {
          const service = new AtlasService()
          const entries = await service.list()
          for (const e of entries) {
            console.log(`${e.id}: ${e.category}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
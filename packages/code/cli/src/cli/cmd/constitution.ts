import { cmd } from "@/cli/cmd/cmd"
import { ConstitutionService } from "@zavorth/domain/governance/application/ConstitutionService"

export const ConstitutionCommand = cmd({
  command: "constitution <subcommand>",
  describe: "Project constitution",
  builder: (yargs) =>
    yargs
      .command(
        "show",
        "Show constitution",
        () => {},
        async () => {
          const service = new ConstitutionService()
          const constitution = await service.get()
          console.log(JSON.stringify(constitution, null, 2))
        }
      )
      .command(
        "edit",
        "Edit constitution",
        () => {},
        async () => {
          const service = new ConstitutionService()
          await service.edit()
          console.log("Constitution editor opened")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
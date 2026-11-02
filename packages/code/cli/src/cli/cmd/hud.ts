import { cmd } from "@/cli/cmd/cmd"
import { HUDService } from "@zavorth/domain/operator/application/HUDService"

export const HUDCommand = cmd({
  command: "hud <subcommand>",
  describe: "HUD / operator chrome",
  builder: (yargs) =>
    yargs
      .command(
        "toggle",
        "Toggle HUD",
        () => {},
        async () => {
          const service = new HUDService()
          await service.toggle()
          console.log("HUD toggled")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
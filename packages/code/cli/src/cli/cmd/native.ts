import { cmd } from "@/cli/cmd/cmd"
import { NativeCapabilityService } from "@zavorth/domain/operator/application/NativeCapabilityService"

export const NativeCommand = cmd({
  command: "native <subcommand>",
  describe: "Native capability catalog",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List native capabilities",
        () => {},
        async () => {
          const service = new NativeCapabilityService()
          const caps = await service.list()
          for (const c of caps) {
            console.log(`${c.id}: ${c.description}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
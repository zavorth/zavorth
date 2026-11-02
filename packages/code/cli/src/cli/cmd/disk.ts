import { cmd } from "@/cli/cmd/cmd"
import { DiskGateService } from "@zavorth/domain/governance/application/DiskGateService"

export const DiskCommand = cmd({
  command: "disk <subcommand>",
  describe: "Disk mutation gate",
  builder: (yargs) =>
    yargs
      .command(
        "check",
        "Check disk",
        () => {},
        async () => {
          const service = new DiskGateService()
          const result = await service.check()
          console.log(`Disk: ${result.healthy ? "OK" : "ISSUES"}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
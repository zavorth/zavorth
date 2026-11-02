import { cmd } from "@/cli/cmd/cmd"
import { LocalGatewayService } from "@zavorth/domain/operator/application/LocalGatewayService"

export const LocalGatewayCommand = cmd({
  command: "local-gateway <subcommand>",
  describe: "Mock gateway helper",
  builder: (yargs) =>
    yargs
      .command(
        "start",
        "Start local gateway",
        () => {},
        async () => {
          const service = new LocalGatewayService()
          await service.start()
          console.log("Local gateway started")
        }
      )
      .command(
        "stop",
        "Stop local gateway",
        () => {},
        async () => {
          const service = new LocalGatewayService()
          await service.stop()
          console.log("Local gateway stopped")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
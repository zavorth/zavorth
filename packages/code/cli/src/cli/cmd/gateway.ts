import { cmd } from "@/cli/cmd/cmd"
import { GatewayService } from "@zavorth/domain/channels/application/GatewayService"

export const GatewayCommand = cmd({
  command: "gateway <subcommand>",
  describe: "Control gateway server and listener processes",
  builder: (yargs) =>
    yargs
      .command(
        "start",
        "Start gateway",
        () => {},
        async () => {
          const service = new GatewayService()
          await service.start()
          console.log("Gateway started")
        }
      )
      .command(
        "stop",
        "Stop gateway",
        () => {},
        async () => {
          const service = new GatewayService()
          await service.stop()
          console.log("Gateway stopped")
        }
      )
      .command(
        "status",
        "Gateway status",
        () => {},
        async () => {
          const service = new GatewayService()
          const status = await service.status()
          console.log(`Gateway: ${status.running ? "running" : "stopped"}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { ProxyService } from "@zavorth/domain/system/application/ProxyService"

export const ProxyCommand = cmd({
  command: "proxy <subcommand>",
  describe: "Proxy service status, capture, and debug",
  builder: (yargs) =>
    yargs
      .command(
        "status",
        "Proxy status",
        () => {},
        async () => {
          const service = new ProxyService()
          const status = await service.status()
          console.log(`Proxy: ${status.running ? "running" : "stopped"}`)
        }
      )
      .command(
        "capture",
        "Capture traffic",
        () => {},
        async () => {
          const service = new ProxyService()
          await service.capture()
          console.log("Traffic capture started")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
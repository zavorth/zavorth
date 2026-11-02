import { cmd } from "@/cli/cmd/cmd"
import { DaemonService } from "@zavorth/domain/runtime/application/DaemonService"

export const DaemonCommand = cmd({
  command: "daemon <subcommand>",
  describe: "Control background daemon processes and services",
  builder: (yargs) =>
    yargs
      .command(
        "start",
        "Start daemon",
        () => {},
        async () => {
          const service = new DaemonService()
          await service.start()
          console.log("Daemon started")
        }
      )
      .command(
        "stop",
        "Stop daemon",
        () => {},
        async () => {
          const service = new DaemonService()
          await service.stop()
          console.log("Daemon stopped")
        }
      )
      .command(
        "status",
        "Daemon status",
        () => {},
        async () => {
          const service = new DaemonService()
          const status = await service.status()
          console.log(`Daemon: ${status.running ? "running" : "stopped"}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { DNSService } from "@zavorth/domain/system/application/DNSService"

export const DNSCommand = cmd({
  command: "dns <subcommand>",
  describe: "Inspect network discovery and proxy status",
  builder: (yargs) =>
    yargs
      .command(
        "scan",
        "Scan DNS",
        () => {},
        async () => {
          const service = new DNSService()
          await service.scan()
          console.log("DNS scan completed")
        }
      )
      .command(
        "list",
        "List DNS entries",
        () => {},
        async () => {
          const service = new DNSService()
          const entries = await service.list()
          for (const e of entries) {
            console.log(`${e.name}: ${e.ip}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
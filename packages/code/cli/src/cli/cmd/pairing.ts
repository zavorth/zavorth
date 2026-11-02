import { cmd } from "@/cli/cmd/cmd"
import { PairingService } from "@zavorth/domain/channels/application/PairingService"

export const PairingCommand = cmd({
  command: "pairing <subcommand>",
  describe: "Manage device and client authentication pairing",
  builder: (yargs) =>
    yargs
      .command(
        "create",
        "Create pairing",
        (yargs) => yargs.option("device", { type: "string", describe: "Device ID" }),
        async (argv) => {
          const service = new PairingService()
          await service.create(argv.device)
          console.log("Pairing created")
        }
      )
      .command(
        "list",
        "List pairings",
        () => {},
        async () => {
          const service = new PairingService()
          const pairings = await service.list()
          for (const p of pairings) {
            console.log(`${p.id}: ${p.device}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
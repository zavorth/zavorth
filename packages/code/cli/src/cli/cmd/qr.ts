import { cmd } from "@/cli/cmd/cmd"
import { QRService } from "@zavorth/domain/channels/application/QRService"

export const QRCommand = cmd({
  command: "qr <subcommand>",
  describe: "Render QR code for mobile client connection pairing",
  builder: (yargs) =>
    yargs
      .command(
        "generate <data>",
        "Generate QR",
        (yargs) => yargs.positional("data", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new QRService()
          const qr = await service.generate(argv.data)
          console.log(qr)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { ChannelService } from "@zavorth/domain/channels/application/ChannelService"

export const MessageCommand = cmd({
  command: "message <subcommand>",
  describe: "Send direct messages across registered channel gateways",
  builder: (yargs) =>
    yargs
      .command(
        "send <text>",
        "Send message",
        (yargs) =>
          yargs
            .positional("text", { type: "string", demandOption: true })
            .option("channel", { type: "string", describe: "Channel ID" }),
        async (argv) => {
          const service = new ChannelService()
          await service.sendMessage(argv.channel || "default", argv.text)
          console.log("Message sent")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
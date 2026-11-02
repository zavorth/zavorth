import { cmd } from "@/cli/cmd/cmd"
import { ChannelService } from "@zavorth/domain/channels/application/ChannelService"

export const WebhooksCommand = cmd({
  command: "webhooks <subcommand>",
  describe: "Manage inbound webhook receiver configurations",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List webhooks",
        () => {},
        async () => {
          const service = new ChannelService()
          const hooks = await service.listWebhooks()
          for (const h of hooks) console.log(`${h.id}: ${h.url}`)
        }
      )
      .command(
        "add <url>",
        "Add webhook",
        (yargs) => yargs.positional("url", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ChannelService()
          await service.addWebhook(argv.url)
          console.log("Webhook added")
        }
      )
      .command(
        "remove <id>",
        "Remove webhook",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ChannelService()
          await service.removeWebhook(argv.id)
          console.log("Webhook removed")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
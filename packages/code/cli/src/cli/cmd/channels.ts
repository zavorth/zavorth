import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { MARK } from "../status"
import { ChannelService } from "@zavorth/domain/channels/application/ChannelService"

export const ChannelsCommand = cmd({
  command: "channels <subcommand>",
  describe: "Channel management",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List channels",
        () => {},
        async () => {
          const service = new ChannelService()
          const channels = await service.list()
          for (const c of channels) {
            const status = c.connected ? MARK.ok : MARK.fail
            console.log(`${status} ${c.id}: ${c.type} (${c.label})`)
          }
        }
      )
      .command(
        "connect <type>",
        "Connect channel",
        (yargs) =>
          yargs
            .positional("type", { type: "string", demandOption: true })
            .option("config", { type: "string", describe: "Config JSON" }),
        async (argv) => {
          const service = new ChannelService()
          await service.connect(argv.type, argv.config ? JSON.parse(argv.config) : {})
          console.log(`Channel ${argv.type} connected`)
        }
      )
      .command(
        "message <text>",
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
      .command(
        "gateway",
        "Gateway control",
        (yargs) =>
          yargs
            .command("start", "Start gateway", () => {}, async () => {
              const service = await import("@zavorth/domain/channels/application/ChannelService").then(m => m.ChannelService)
              const gateway = new service()
              await gateway.startGateway()
              console.log("Gateway started")
            })
            .command("stop", "Stop gateway", () => {}, async () => {
              const service = await import("@zavorth/domain/channels/application/ChannelService").then(m => m.ChannelService)
              const gateway = new service()
              await gateway.stopGateway()
              console.log("Gateway stopped")
            })
            .command("status", "Gateway status", () => {}, async () => {
              const service = await import("@zavorth/domain/channels/application/ChannelService").then(m => m.ChannelService)
              const gateway = new service()
              const status = await gateway.gatewayStatus()
              console.log(`Gateway: ${status.running ? "running" : "stopped"}`)
            })
            .demandCommand(1),
        async () => {}
      )
      .command(
        "webhooks",
        "Manage webhooks",
        (yargs) =>
          yargs
            .command("list", "List webhooks", () => {}, async () => {
              const service = new ChannelService()
              const hooks = await service.listWebhooks()
              for (const h of hooks) console.log(`${h.id}: ${h.url}`)
            })
            .command("add <url>", "Add webhook", (y) => y.positional("url", { type: "string", demandOption: true }), async (argv) => {
              const service = new ChannelService()
              await service.addWebhook(argv.url)
              console.log("Webhook added")
            })
            .command("remove <id>", "Remove webhook", (y) => y.positional("id", { type: "string", demandOption: true }), async (argv) => {
              const service = new ChannelService()
              await service.removeWebhook(argv.id)
              console.log("Webhook removed")
            })
            .demandCommand(1),
        async () => {}
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
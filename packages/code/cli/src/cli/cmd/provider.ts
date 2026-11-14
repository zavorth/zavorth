import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { MARK } from "../status"
import { ProviderPort } from "@zavorth/domain/providers/ports/ProviderPort"

export const ProviderCommand = cmd({
  command: "provider <subcommand>",
  describe: "Provider management",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List providers",
        () => {},
        async (argv) => {
          const providerPort = await import("@zavorth/domain/providers/ports/ProviderPort").then(m => m.ProviderPort)
          const providers = await providerPort.list()
          for (const p of providers) {
            const status = p.configured ? MARK.ok : MARK.fail
            console.log(`${status} ${p.id}: ${p.label} (${p.defaultModel || "no model"})`)
          }
        }
      )
      .command(
        "add <name>",
        "Add provider",
        (yargs) =>
          yargs
            .positional("name", { type: "string", demandOption: true })
            .option("key", { type: "string", describe: "API key" }),
        async (argv) => {
          const providerPort = await import("@zavorth/domain/providers/ports/ProviderPort").then(m => m.ProviderPort)
          await providerPort.add(argv.name, { key: argv.key })
          console.log(`Provider ${argv.name} added`)
        }
      )
      .command(
        "models",
        "List models for provider",
        (yargs) =>
          yargs.positional("provider", { type: "string", demandOption: true }),
        async (argv) => {
          const providerPort = await import("@zavorth/domain/providers/ports/ProviderPort").then(m => m.ProviderPort)
          const models = await providerPort.listModels(argv.provider)
          for (const m of models) {
            console.log(`${m.id}: ${m.name}`)
          }
        }
      )
      .command(
        "remove <name>",
        "Remove provider",
        (yargs) =>
          yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const providerPort = await import("@zavorth/domain/providers/ports/ProviderPort").then(m => m.ProviderPort)
          await providerPort.remove(argv.name)
          console.log(`Provider ${argv.name} removed`)
        }
      )
      .command(
        "doctor",
        "Check provider health",
        (yargs) =>
          yargs.positional("provider", { type: "string" }).optional(),
        async (argv) => {
          const providerPort = await import("@zavorth/domain/providers/ports/ProviderPort").then(m => m.ProviderPort)
          const health = await providerPort.healthCheck(argv.provider)
          for (const [id, status] of Object.entries(health)) {
            const icon = status.healthy ? MARK.ok : MARK.fail
            console.log(`${icon} ${id}: ${status.message || "OK"}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
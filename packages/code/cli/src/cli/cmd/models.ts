import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { ModelRegistryService } from "@zavorth/domain/providers/application/ModelRegistryService"

export const ModelsCommand = cmd({
  command: "models <subcommand>",
  describe: "Model management",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List available models",
        (yargs) =>
          yargs.option("provider", { type: "string", describe: "Filter by provider" }),
        async (argv) => {
          const service = new ModelRegistryService()
          const models = await service.list(argv.provider)
          for (const m of models) {
            console.log(`${m.provider}/${m.id}: ${m.name} (${m.capabilities?.join(", ") || "chat"})`)
          }
        }
      )
      .command(
        "search <query>",
        "Search models",
        (yargs) =>
          yargs.positional("query", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ModelRegistryService()
          const models = await service.search(argv.query)
          for (const m of models) {
            console.log(`${m.provider}/${m.id}: ${m.name}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
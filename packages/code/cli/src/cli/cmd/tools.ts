import { cmd } from "@/cli/cmd/cmd"
import { ToolRegistryService } from "@zavorth/domain/operator/application/ToolRegistryService"

export const ToolsCommand = cmd({
  command: "tools <subcommand>",
  describe: "Inspect available runtime tools and capabilities",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List tools",
        () => {},
        async () => {
          const service = new ToolRegistryService()
          const tools = await service.list()
          for (const t of tools) {
            console.log(`${t.name}: ${t.description}`)
          }
        }
      )
      .command(
        "info <name>",
        "Tool info",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new ToolRegistryService()
          const tool = await service.get(argv.name)
          console.log(JSON.stringify(tool, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
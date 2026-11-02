import { cmd } from "@/cli/cmd/cmd"
import { PluginService } from "@zavorth/domain/plugins/application/PluginService"

export const PluginsCommand = cmd({
  command: "plugins <subcommand>",
  describe: "Manage, install, develop, and verify plugins",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List plugins",
        () => {},
        async () => {
          const service = new PluginService()
          const plugins = await service.list()
          for (const p of plugins) {
            console.log(`${p.name}: ${p.status}`)
          }
        }
      )
      .command(
        "install <source>",
        "Install plugin",
        (yargs) => yargs.positional("source", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new PluginService()
          await service.install(argv.source)
          console.log("Plugin installed")
        }
      )
      .command(
        "remove <name>",
        "Remove plugin",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new PluginService()
          await service.remove(argv.name)
          console.log("Plugin removed")
        }
      )
      .command(
        "develop",
        "Develop plugin",
        () => {},
        async () => {
          const service = new PluginService()
          await service.develop()
          console.log("Plugin development mode")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
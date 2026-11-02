import { cmd } from "@/cli/cmd/cmd"
import { PackageService } from "@zavorth/domain/plugins/application/PackageService"

export const PackageCommand = cmd({
  command: "package <subcommand>",
  describe: "Search, install, publish, verify and configure packages from one catalog",
  builder: (yargs) =>
    yargs
      .command(
        "search <query>",
        "Search packages",
        (yargs) => yargs.positional("query", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new PackageService()
          const pkgs = await service.search(argv.query)
          for (const p of pkgs) {
            console.log(`${p.name}: ${p.description}`)
          }
        }
      )
      .command(
        "install <name>",
        "Install package",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new PackageService()
          await service.install(argv.name)
          console.log(`Package ${argv.name} installed`)
        }
      )
      .command(
        "publish <path>",
        "Publish package",
        (yargs) => yargs.positional("path", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new PackageService()
          await service.publish(argv.path)
          console.log(`Package published`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
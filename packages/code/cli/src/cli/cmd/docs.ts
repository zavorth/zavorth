import { cmd } from "@/cli/cmd/cmd"
import { DocsService } from "@zavorth/domain/system/application/DocsService"

export const DocsCommand = cmd({
  command: "docs <subcommand>",
  describe: "Generate and serve system documentation",
  builder: (yargs) =>
    yargs
      .command(
        "generate",
        "Generate documentation",
        (yargs) =>
          yargs.option("output", { type: "string", describe: "Output directory" }),
        async (argv) => {
          const service = new DocsService()
          await service.generate(argv.output)
          console.log("Documentation generated")
        }
      )
      .command(
        "serve",
        "Serve documentation",
        (yargs) =>
          yargs.option("port", { type: "number", default: 8080 }),
        async (argv) => {
          const service = new DocsService()
          await service.serve(argv.port)
          console.log(`Docs server running on port ${argv.port}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { WorkspaceImportService } from "@zavorth/domain/governance/application/WorkspaceImportService"

export const ImportWorkspaceCommand = cmd({
  command: "import-workspace <subcommand>",
  describe: "Universal workspace import + optional migration profiles",
  builder: (yargs) =>
    yargs
      .command(
        "analyze <path>",
        "Analyze workspace",
        (yargs) => yargs.positional("path", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new WorkspaceImportService()
          const report = await service.analyze(argv.path)
          console.log(JSON.stringify(report, null, 2))
        }
      )
      .command(
        "import <path>",
        "Import workspace",
        (yargs) => yargs.positional("path", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new WorkspaceImportService()
          await service.import(argv.path)
          console.log("Workspace imported")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
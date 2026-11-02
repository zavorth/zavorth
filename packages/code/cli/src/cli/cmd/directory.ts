import { cmd } from "@/cli/cmd/cmd"
import { DirectoryService } from "@zavorth/domain/system/application/DirectoryService"

export const DirectoryCommand = cmd({
  command: "directory <subcommand>",
  describe: "Inspect workspace directory structures and manifests",
  builder: (yargs) =>
    yargs
      .command(
        "scan",
        "Scan directory",
        () => {},
        async () => {
          const service = new DirectoryService()
          await service.scan()
          console.log("Directory scan completed")
        }
      )
      .command(
        "list",
        "List directory",
        () => {},
        async () => {
          const service = new DirectoryService()
          const entries = await service.list()
          for (const e of entries) {
            console.log(`${e.path}: ${e.type}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
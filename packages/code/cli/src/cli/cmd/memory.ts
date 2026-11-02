import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { MemoryService } from "@zavorth/domain/memory/application/MemoryService"

export const MemoryCommand = cmd({
  command: "memory <subcommand>",
  describe: "Memory plane",
  builder: (yargs) =>
    yargs
      .command(
        "search <query>",
        "Search memory",
        (yargs) => yargs.positional("query", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new MemoryService()
          const results = await service.search(argv.query)
          for (const r of results) {
            console.log(`${r.id}: ${r.content.slice(0, 80)}...`)
          }
        }
      )
      .command(
        "forget <id>",
        "Forget memory entry",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new MemoryService()
          await service.forget(argv.id)
          console.log(`Memory ${argv.id} forgotten`)
        }
      )
      .command(
        "privacy",
        "Memory Privacy OS",
        () => {},
        async () => {
          const service = new MemoryService()
          const report = await service.privacyReport()
          console.log(JSON.stringify(report, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
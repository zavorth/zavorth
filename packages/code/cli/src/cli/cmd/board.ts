import { cmd } from "@/cli/cmd/cmd"
import { BoardService } from "@zavorth/domain/operator/application/BoardService"

export const BoardCommand = cmd({
  command: "board <subcommand>",
  describe: "Inspect task boards and operational kanban",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List boards",
        () => {},
        async () => {
          const service = new BoardService()
          const boards = await service.list()
          for (const b of boards) {
            console.log(`${b.id}: ${b.name}`)
          }
        }
      )
      .command(
        "show <id>",
        "Show board",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new BoardService()
          const board = await service.get(argv.id)
          console.log(JSON.stringify(board, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { NodeService } from "@zavorth/domain/operator/application/NodeService"

export const NodesCommand = cmd({
  command: "nodes <subcommand>",
  describe: "List and inspect node cluster participants",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List nodes",
        () => {},
        async () => {
          const service = new NodeService()
          const nodes = await service.list()
          for (const n of nodes) {
            console.log(`${n.id}: ${n.status}`)
          }
        }
      )
      .command(
        "show <id>",
        "Show node",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new NodeService()
          const node = await service.get(argv.id)
          console.log(JSON.stringify(node, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
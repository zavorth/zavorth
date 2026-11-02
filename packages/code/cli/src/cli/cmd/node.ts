import { cmd } from "@/cli/cmd/cmd"
import { NodeService } from "@zavorth/domain/operator/application/NodeService"

export const NodeCommand = cmd({
  command: "node <subcommand>",
  describe: "Node host control and peer management",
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
        "connect <id>",
        "Connect node",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new NodeService()
          await service.connect(argv.id)
          console.log(`Node ${argv.id} connected`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
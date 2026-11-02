import { cmd } from "@/cli/cmd/cmd"
import { SwarmService } from "@zavorth/domain/operator/application/SwarmService"

export const SwarmCommand = cmd({
  command: "swarm <subcommand>",
  describe: "Swarm controls",
  builder: (yargs) =>
    yargs
      .command(
        "tree",
        "Show swarm tree",
        () => {},
        async () => {
          const service = new SwarmService()
          const tree = await service.getTree()
          console.log(JSON.stringify(tree, null, 2))
        }
      )
      .command(
        "bg <task>",
        "Background swarm task",
        (yargs) => yargs.positional("task", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SwarmService()
          await service.runBackground(argv.task)
          console.log("Swarm task started")
        }
      )
      .command(
        "tasks",
        "List swarm tasks",
        () => {},
        async () => {
          const service = new SwarmService()
          const tasks = await service.listTasks()
          for (const t of tasks) {
            console.log(`${t.id}: ${t.status} - ${t.description}`)
          }
        }
      )
      .command(
        "run <task>",
        "Run swarm",
        (yargs) => yargs.positional("task", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SwarmService()
          await service.run(argv.task)
          console.log("Swarm completed")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
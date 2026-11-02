import { cmd } from "@/cli/cmd/cmd"
import { WorkflowService } from "@zavorth/domain/operator/application/WorkflowService"

export const WorkflowsCommand = cmd({
  command: "workflows <subcommand>",
  describe: "Workflow controls",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List workflows",
        () => {},
        async () => {
          const service = new WorkflowService()
          const workflows = await service.list()
          for (const w of workflows) {
            console.log(`${w.id}: ${w.name} (${w.status})`)
          }
        }
      )
      .command(
        "run <name>",
        "Run workflow",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new WorkflowService()
          await service.run(argv.name)
          console.log(`Workflow ${argv.name} completed`)
        }
      )
      .command(
        "create <name>",
        "Create workflow",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new WorkflowService()
          await service.create(argv.name)
          console.log(`Workflow ${argv.name} created`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
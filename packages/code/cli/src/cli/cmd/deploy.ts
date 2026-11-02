import { cmd } from "@/cli/cmd/cmd"
import { DeployService } from "@zavorth/domain/runtime/application/DeployService"

export const DeployCommand = cmd({
  command: "deploy <subcommand>",
  describe: "Deploy 24/7 resident daemon on cloud or VPS hosts",
  builder: (yargs) =>
    yargs
      .command(
        "create <name>",
        "Create deployment",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new DeployService()
          await service.create(argv.name)
          console.log(`Deployment ${argv.name} created`)
        }
      )
      .command(
        "list",
        "List deployments",
        () => {},
        async () => {
          const service = new DeployService()
          const deployments = await service.list()
          for (const d of deployments) {
            console.log(`${d.id}: ${d.status}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
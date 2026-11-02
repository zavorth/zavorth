import { cmd } from "@/cli/cmd/cmd"
import { InstanceService } from "@zavorth/domain/operator/application/InstanceService"

export const InstanceCommand = cmd({
  command: "instance <subcommand>",
  describe: "Instance controls",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List instances",
        () => {},
        async () => {
          const service = new InstanceService()
          const instances = await service.list()
          for (const i of instances) {
            console.log(`${i.id}: ${i.status}`)
          }
        }
      )
      .command(
        "start <id>",
        "Start instance",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new InstanceService()
          await service.start(argv.id)
          console.log(`Instance ${argv.id} started`)
        }
      )
      .command(
        "stop <id>",
        "Stop instance",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new InstanceService()
          await service.stop(argv.id)
          console.log(`Instance ${argv.id} stopped`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { BranchService } from "@zavorth/domain/operator/application/BranchService"

export const BranchCommand = cmd({
  command: "branch <subcommand>",
  describe: "Branch helpers",
  builder: (yargs) =>
    yargs
      .command(
        "create <name>",
        "Create branch",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new BranchService()
          await service.create(argv.name)
          console.log(`Branch ${argv.name} created`)
        }
      )
      .command(
        "list",
        "List branches",
        () => {},
        async () => {
          const service = new BranchService()
          const branches = await service.list()
          for (const b of branches) {
            console.log(`${b.name} ${b.current ? "*" : ""}`)
          }
        }
      )
      .command(
        "switch <name>",
        "Switch branch",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new BranchService()
          await service.switch(argv.name)
          console.log(`Switched to ${argv.name}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
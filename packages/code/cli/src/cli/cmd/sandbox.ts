import { cmd } from "@/cli/cmd/cmd"
import { SandboxService } from "@zavorth/domain/operator/application/SandboxService"

export const SandboxCommand = cmd({
  command: "sandbox <subcommand>",
  describe: "Sandbox controls",
  builder: (yargs) =>
    yargs
      .command(
        "create",
        "Create sandbox",
        () => {},
        async () => {
          const service = new SandboxService()
          const sandbox = await service.create()
          console.log(`Sandbox created: ${sandbox.id}`)
        }
      )
      .command(
        "destroy <id>",
        "Destroy sandbox",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SandboxService()
          await service.destroy(argv.id)
          console.log(`Sandbox ${argv.id} destroyed`)
        }
      )
      .command(
        "diff <id>",
        "Sandbox diff",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SandboxService()
          const diff = await service.diff(argv.id)
          console.log(JSON.stringify(diff, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
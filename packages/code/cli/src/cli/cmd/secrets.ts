import { cmd } from "@/cli/cmd/cmd"
import { SecretsService } from "@zavorth/domain/system/application/SecretsService"

export const SecretsCommand = cmd({
  command: "secrets <subcommand>",
  describe: "Inspect secret storage status and rotation metadata",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List secrets",
        () => {},
        async () => {
          const service = new SecretsService()
          const secrets = await service.list()
          for (const s of secrets) {
            console.log(`${s.name}: ${s.status}`)
          }
        }
      )
      .command(
        "rotate <name>",
        "Rotate secret",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SecretsService()
          await service.rotate(argv.name)
          console.log(`Secret ${argv.name} rotated`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
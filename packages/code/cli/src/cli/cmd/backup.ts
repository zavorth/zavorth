import { cmd } from "@/cli/cmd/cmd"
import { BackupService } from "@zavorth/domain/system/application/BackupService"

export const BackupCommand = cmd({
  command: "backup <subcommand>",
  describe: "Create and list system backup archives",
  builder: (yargs) =>
    yargs
      .command(
        "create",
        "Create backup",
        () => {},
        async () => {
          const service = new BackupService()
          const backup = await service.create()
          console.log(`Backup created: ${backup.id}`)
        }
      )
      .command(
        "list",
        "List backups",
        () => {},
        async () => {
          const service = new BackupService()
          const backups = await service.list()
          for (const b of backups) {
            console.log(`${b.id}: ${b.date} (${b.size})`)
          }
        }
      )
      .command(
        "restore <id>",
        "Restore backup",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new BackupService()
          await service.restore(argv.id)
          console.log(`Backup ${argv.id} restored`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
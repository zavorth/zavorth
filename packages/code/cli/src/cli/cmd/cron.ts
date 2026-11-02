import { cmd } from "@/cli/cmd/cmd"
import { CronService } from "@zavorth/domain/system/application/CronService"

export const CronCommand = cmd({
  command: "cron <subcommand>",
  describe: "Manage scheduled cron tasks and recurrence rules",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List cron jobs",
        () => {},
        async () => {
          const service = new CronService()
          const jobs = await service.list()
          for (const j of jobs) {
            console.log(`${j.id}: ${j.schedule} -> ${j.command}`)
          }
        }
      )
      .command(
        "add <schedule> <command>",
        "Add cron job",
        (yargs) =>
          yargs
            .positional("schedule", { type: "string", demandOption: true })
            .positional("command", { type: "string", demandOption: true }),
        async (argv) => {
          const service = await import("@zavorth/domain/system/application/CronService").then(m => new m.CronService())
          await service.add(argv.schedule, argv.command)
          console.log("Cron job added")
        }
      )
      .command(
        "remove <id>",
        "Remove cron job",
        (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = await import("@zavorth/domain/system/application/CronService").then(m => new m.CronService())
          await service.remove(argv.id)
          console.log("Cron job removed")
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
import { cmd } from "@/cli/cmd/cmd"
import { LocaleService } from "@zavorth/domain/config/application/LocaleService"

export const LocaleCommand = cmd({
  command: "locale <subcommand>",
  describe: "Inspect and configure system and user locale preferences",
  builder: (yargs) =>
    yargs
      .command(
        "set <locale>",
        "Set locale",
        (yargs) => yargs.positional("locale", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new LocaleService()
          await service.setLocale(argv.locale)
          console.log(`Locale set to ${argv.locale}`)
        }
      )
      .command(
        "list",
        "List locales",
        () => {},
        async () => {
          const service = new LocaleService()
          const locales = await service.list()
          for (const l of locales) {
            console.log(`${l.code}: ${l.name}`)
          }
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
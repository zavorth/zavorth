import { cmd } from "@/cli/cmd/cmd"
import { ConfigStore } from "@zavorth/domain/config/application/ConfigStore"

export const ConfigCommand = cmd({
  command: "config <subcommand>",
  describe: "View and manage system configuration keys",
  builder: (yargs) =>
    yargs
      .command(
        "get <key>",
        "Get config value",
        (yargs) => yargs.positional("key", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new ConfigStore()
          const value = await store.get(argv.key)
          console.log(`${argv.key} = ${JSON.stringify(value)}`)
        }
      )
      .command(
        "set <key> <value>",
        "Set config value",
        (yargs) =>
          yargs
            .positional("key", { type: "string", demandOption: true })
            .positional("value", { type: "string", demandOption: true }),
        async (argv) => {
          const store = new ConfigStore()
          await store.set(argv.key, argv.value)
          console.log(`Config ${argv.key} set`)
        }
      )
      .command(
        "locale",
        "Manage locale",
        (yargs) =>
          yargs
            .command("set <locale>", "Set locale", (y) => y.positional("locale", { type: "string", demandOption: true }), async (argv) => {
              const service = await import("@zavorth/domain/config/application/LocaleService").then(m => new m.LocaleService())
              await service.setLocale(argv.locale)
              console.log(`Locale set to ${argv.locale}`)
            })
            .command("list", "List locales", () => {}, async () => {
              const service = await import("@zavorth/domain/config/application/LocaleService").then(m => new m.LocaleService())
              const locales = await service.list()
              for (const l of locales) console.log(`${l.code}: ${l.name}`)
            })
            .demandCommand(1),
        async () => {}
      )
      .command(
        "completions",
        "Manage completions",
        (yargs) =>
          yargs
            .command("generate <shell>", "Generate completions", (y) => y.positional("shell", { type: "string", choices: ["bash", "zsh", "fish"] }), async (argv) => {
              const service = await import("@zavorth/domain/config/application/CompletionService").then(m => new m.CompletionService())
              const script = await service.generate(argv.shell)
              console.log(script)
            })
            .command("install", "Install completions", () => {}, async () => {
              const service = await import("@zavorth/domain/config/application/CompletionService").then(m => new m.CompletionService())
              await service.install()
              console.log("Completions installed")
            })
            .demandCommand(1),
        async () => {}
      )
      .command(
        "skin",
        "Manage skin/theme",
        (yargs) =>
          yargs
            .command("list", "List skins", () => {}, async () => {
              const service = await import("@zavorth/domain/config/application/SkinService").then(m => new m.SkinService())
              const skins = await service.list()
              for (const s of skins) console.log(`${s.name}: ${s.description}`)
            })
            .command("apply <name>", "Apply skin", (y) => y.positional("name", { type: "string", demandOption: true }), async (argv) => {
              const service = await import("@zavorth/domain/config/application/SkinService").then(m => new m.SkinService())
              await service.apply(argv.name)
              console.log(`Skin ${argv.name} applied`)
            })
            .demandCommand(1),
        async () => {}
      )
      .command(
        "doctor",
        "Run diagnostics",
        (yargs) =>
          yargs
            .command("fix", "Auto-fix", (y) => y.option("fix", { type: "boolean" }), async (argv) => {
              const service = await import("@zavorth/domain/governance/application/ZavorthUnifiedDoctorService").then(m => new m.ZavorthUnifiedDoctorService())
              const result = await service.runAudit({ fix: argv.fix })
              console.log(`Doctor: ${result.overallStatus}`)
            })
            .command("json", "JSON output", (y) => y.option("json", { type: "boolean" }), async (argv) => {
              const service = await import("@zavorth/domain/governance/application/ZavorthUnifiedDoctorService").then(m => new m.ZavorthUnifiedDoctorService())
              const result = await service.runAudit({})
              console.log(JSON.stringify(result, null, 2))
            })
            .demandCommand(1),
        async () => {}
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
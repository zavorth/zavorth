import { cmd } from "@/cli/cmd/cmd"
import { SkillService } from "@zavorth/domain/plugins/application/SkillService"

export const SkillsCommand = cmd({
  command: "skills <subcommand>",
  describe: "Discover, install, verify, and execute skills",
  builder: (yargs) =>
    yargs
      .command(
        "list",
        "List skills",
        () => {},
        async () => {
          const service = new SkillService()
          const skills = await service.list()
          for (const s of skills) {
            console.log(`${s.name}: ${s.description}`)
          }
        }
      )
      .command(
        "install <name>",
        "Install skill",
        (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SkillService()
          await service.install(argv.name)
          console.log(`Skill ${argv.name} installed`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
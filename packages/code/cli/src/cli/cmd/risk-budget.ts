import { cmd } from "@/cli/cmd/cmd"
import { RiskBudgetService } from "@zavorth/domain/governance/application/RiskBudgetService"

export const RiskBudgetCommand = cmd({
  command: "risk-budget <subcommand>",
  describe: "Risk Budget OS — observer / operator / autopilot ceilings",
  builder: (yargs) =>
    yargs
      .command(
        "show",
        "Show risk budget",
        () => {},
        async () => {
          const service = new RiskBudgetService()
          const budget = await service.getBudget()
          console.log(JSON.stringify(budget, null, 2))
        }
      )
      .command(
        "set",
        "Set risk budget",
        (yargs) => yargs.option("level", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new RiskBudgetService()
          await service.setBudget(argv.level)
          console.log(`Risk budget set to ${argv.level}`)
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
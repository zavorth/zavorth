import { cmd } from "@/cli/cmd/cmd"
import { AgentRuntimeService } from "@zavorth/domain/providers/application/AgentRuntimeService"

export const AskCommand = cmd({
  command: "ask <prompt>",
  describe: "One-shot governed request (agent runtime)",
  builder: (yargs) =>
    yargs
      .positional("prompt", { type: "string", demandOption: true })
      .option("model", { type: "string", alias: "m", describe: "Model override" })
      .option("session", { type: "string", alias: "s", describe: "Session ID" }),
  handler: async (argv) => {
    const service = new AgentRuntimeService()
    const result = await service.oneShot(argv.prompt, { model: argv.model, sessionId: argv.session })
    console.log(result)
  },
})
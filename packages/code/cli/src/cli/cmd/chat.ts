import { cmd } from "@/cli/cmd/cmd"
import { UI } from "@/cli/ui"
import { AgentRuntimeService } from "@zavorth/domain/providers/application/AgentRuntimeService"

export const ChatCommand = cmd({
  command: "chat [prompt]",
  describe: "Interactive chat with agent (REPL) or one-shot",
  builder: (yargs) =>
    yargs
      .option("oneshot", {
        type: "boolean",
        alias: "o",
        describe: "One-shot mode (no REPL)",
      })
      .option("model", {
        type: "string",
        alias: "m",
        describe: "Model override (provider/model)",
      })
      .option("session", {
        type: "string",
        alias: "s",
        describe: "Resume session ID",
      })
      .option("agent", {
        type: "string",
        alias: "a",
        describe: "Agent to use",
      })
      .positional("prompt", {
        type: "string",
        describe: "Prompt for one-shot mode",
      }),
  handler: async (argv) => {
    const service = new AgentRuntimeService()
    if (argv.oneshot || argv.prompt) {
      const result = await service.oneShot(argv.prompt, { model: argv.model, sessionId: argv.session })
      console.log(result)
    } else {
      await service.startRepl({ model: argv.model, sessionId: argv.session, agent: argv.agent })
    }
  },
})
import yargs from "yargs"
import { hideBin } from "yargs/helpers"
import { RunCommand } from "./cli/cmd/run"
import { GenerateCommand } from "./cli/cmd/generate"
import { Log } from "./util"
import { ConsoleCommand } from "./cli/cmd/account"
import { ProvidersCommand } from "./cli/cmd/providers"
import { AgentCommand } from "./cli/cmd/agent"
import { UpgradeCommand } from "./cli/cmd/upgrade"
import { UninstallCommand } from "./cli/cmd/uninstall"
import { ModelsCommand } from "./cli/cmd/models"
import { UI } from "./cli/ui"
import { Installation } from "./installation"
import { InstallationVersion } from "./installation/version"
import { NamedError } from "@zavorth/shared/util/error"
import { FormatError } from "./cli/error"
import { ServeCommand } from "./cli/cmd/serve"
import { Filesystem } from "./util"
import { DebugCommand } from "./cli/cmd/debug"
import { StatsCommand } from "./cli/cmd/stats"
import { McpCommand } from "./cli/cmd/mcp"
import { GithubCommand } from "./cli/cmd/github"
import { ExportCommand } from "./cli/cmd/export"
import { ImportCommand } from "./cli/cmd/import"
import { AttachCommand } from "./cli/cmd/tui/attach"
import { TuiThreadCommand } from "./cli/cmd/tui/thread"
import { AcpCommand } from "./cli/cmd/acp"
import { ReadyCommand } from "./cli/cmd/ready"
import { EOL } from "os"
import { PrCommand } from "./cli/cmd/pr"
import { SessionCommand } from "./cli/cmd/session"
import { DbCommand } from "./cli/cmd/db"
import path from "path"
import { Global } from "./global"
import { JsonMigration } from "./storage"
import { Database } from "./storage"
import { ClaudeImport } from "./session/claude-import"
import { errorMessage } from "./util/error"
import { PluginCommand } from "./cli/cmd/plug"
import { Heap } from "./cli/heap"
import { ChatCommand } from "./cli/cmd/chat"
import { TaskCommand } from "./cli/cmd/task"
import { ProviderCommand } from "./cli/cmd/provider"
import { ModelsCommand } from "./cli/cmd/models"
import { ChannelsCommand } from "./cli/cmd/channels"
import { ApproveCommand } from "./cli/cmd/approve"
import { TrustCommand } from "./cli/cmd/trust"
import { InspectCommand } from "./cli/cmd/inspect"
import { MemoryCommand } from "./cli/cmd/memory"
import { MnemosCommand } from "./cli/cmd/mnemos"
import { ProofCommand } from "./cli/cmd/proof"
import { MemoryPrivacyCommand } from "./cli/cmd/memory-privacy"
import { AbsorbCommand } from "./cli/cmd/absorb"
import { ImportWorkspaceCommand } from "./cli/cmd/import-workspace"
import { RiskBudgetCommand } from "./cli/cmd/risk-budget"
import { ChangePreviewCommand } from "./cli/cmd/change-preview"
import { ApprovalCommand } from "./cli/cmd/approval"
import { AskCommand } from "./cli/cmd/ask"
import { StartCommand } from "./cli/cmd/start"
import { ActionsCommand } from "./cli/cmd/actions"
import { SwarmCommand } from "./cli/cmd/swarm"
import { WorkflowsCommand } from "./cli/cmd/workflows"
import { EffortCommand } from "./cli/cmd/effort"
import { SandboxCommand } from "./cli/cmd/sandbox"
import { SatelliteCommand } from "./cli/cmd/satellite"
import { HUDCommand } from "./cli/cmd/hud"
import { NativeCommand } from "./cli/cmd/native"
import { DiffCommand } from "./cli/cmd/diff"
import { LearnCommand } from "./cli/cmd/learn"
import { ConstitutionCommand } from "./cli/cmd/constitution"
import { DiskCommand } from "./cli/cmd/disk"
import { BranchCommand } from "./cli/cmd/branch"
import { CommitCommand } from "./cli/cmd/commit"
import { ReviewCommand } from "./cli/cmd/review"
import { TasksCommand } from "./cli/cmd/tasks"
import { CuratorCommand } from "./cli/cmd/curator"
import { InstanceCommand } from "./cli/cmd/instance"
import { TodoCommand } from "./cli/cmd/todo"
import { LaterCommand } from "./cli/cmd/later"
import { WorkCommand } from "./cli/cmd/work"
import { DoneCommand } from "./cli/cmd/done"
import { RetryCommand } from "./cli/cmd/retry"
import { CancelCommand } from "./cli/cmd/cancel"
import { LocalGatewayCommand } from "./cli/cmd/local-gateway"
import { PackageCommand } from "./cli/cmd/package"
import { ConnectCommand } from "./cli/cmd/connect"
import { MessageCommand } from "./cli/cmd/message"
import { GatewayCommand } from "./cli/cmd/gateway"
import { WebhooksCommand } from "./cli/cmd/webhooks"
import { LocaleCommand } from "./cli/cmd/locale"
import { CompletionsCommand } from "./cli/cmd/completions"
import { SkinCommand } from "./cli/cmd/skin"
import { AtlasCommand } from "./cli/cmd/atlas"
import { AutonomyCommand } from "./cli/cmd/autonomy"
import { BackgroundCommand } from "./cli/cmd/background"
import { BackupCommand } from "./cli/cmd/backup"
import { BoardCommand } from "./cli/cmd/board"
import { CertifyCommand } from "./cli/cmd/certify"
import { CommitmentsCommand } from "./cli/cmd/commitments"
import { ConfigCommand } from "./cli/cmd/config"
import { CronCommand } from "./cli/cmd/cron"
import { DailyCommand } from "./cli/cmd/daily"
import { DaemonCommand } from "./cli/cmd/daemon"
import { DeployCommand } from "./cli/cmd/deploy"
import { DevicesCommand } from "./cli/cmd/devices"
import { DNSCommand } from "./cli/cmd/dns"
import { DirectoryCommand } from "./cli/cmd/directory"
import { DocsCommand } from "./cli/cmd/docs"
import { ExecPolicyCommand } from "./cli/cmd/exec-policy"
import { GoalsCommand } from "./cli/cmd/goals"
import { HooksCommand } from "./cli/cmd/hooks"
import { InferCommand } from "./cli/cmd/infer"
import { MessageCommand } from "./cli/cmd/message"
import { ToolsCommand } from "./cli/cmd/tools"
import { NodeCommand } from "./cli/cmd/node"
import { NodesCommand } from "./cli/cmd/nodes"
import { PairingCommand } from "./cli/cmd/pairing"
import { PluginsCommand } from "./cli/cmd/plugins"
import { ProxyCommand } from "./cli/cmd/proxy"
import { QRCommand } from "./cli/cmd/qr"
import { ResetCommand } from "./cli/cmd/reset"
import { StateCommand } from "./cli/cmd/state"
import { SecretsCommand } from "./cli/cmd/secrets"
import { SessionsCommand } from "./cli/cmd/sessions"
import { SkillsCommand } from "./cli/cmd/skills"
import { SystemCommand } from "./cli/cmd/system"
import { WebhooksCommand } from "./cli/cmd/webhooks"
import { XAICommand } from "./cli/cmd/xai"
import { getCLICommands } from "@zavorth/shared/command-registry"
import { drizzle } from "drizzle-orm/bun-sqlite"
import { ensureProcessMetadata } from "./util/zavorth-process"

const processMetadata = ensureProcessMetadata("main")

process.on("unhandledRejection", (e) => {
  Log.Default.error("rejection", {
    e: errorMessage(e),
  })
})

process.on("uncaughtException", (e) => {
  Log.Default.error("exception", {
    e: errorMessage(e),
  })
})

const args = hideBin(process.argv)

function show(out: string) {
  const text = out.trimStart()
  if (!text.startsWith("zavorth ")) {
    process.stderr.write(UI.logo() + EOL + EOL)
    process.stderr.write(text)
    return
  }
  process.stderr.write(out)
}

const cli = yargs(args)
  .parserConfiguration({ "populate--": true })
  .scriptName("zavorth")
  .wrap(100)
  .help("help", "show help")
  .alias("help", "h")
  .version("version", "show version number", InstallationVersion)
  .alias("version", "v")
  .option("print-logs", {
    describe: "print logs to stderr",
    type: "boolean",
  })
  .option("log-level", {
    describe: "log level",
    type: "string",
    choices: ["DEBUG", "INFO", "WARN", "ERROR"],
  })
  .option("pure", {
    describe: "run without external plugins",
    type: "boolean",
  })
  .middleware(async (opts) => {
    if (opts.pure) {
      process.env.zavorth_PURE = "1"
    }

    await Log.init({
      print: process.argv.includes("--print-logs"),
      dev: Installation.isLocal(),
      level: (() => {
        if (opts.logLevel) return opts.logLevel as Log.Level
        if (Installation.isLocal()) return "DEBUG"
        return "INFO"
      })(),
    })

    Heap.start()

    process.env.AGENT = "1"
    process.env.zavorth = "1"
    process.env.zavorth_PID = String(process.pid)

    Log.Default.info("zavorth", {
      version: InstallationVersion,
      args: process.argv.slice(2),
      process_role: processMetadata.processRole,
      run_id: processMetadata.runID,
    })

    const marker = path.join(Global.Path.data, "zavorth.db")
    if (!(await Filesystem.exists(marker))) {
      const tty = process.stderr.isTTY
      process.stderr.write("Performing one time database migration, may take a few minutes..." + EOL)
      const width = 36
      const orange = "\x1b[38;5;214m"
      const muted = "\x1b[0;2m"
      const reset = "\x1b[0m"
      let last = -1
      if (tty) process.stderr.write("\x1b[?25l")
      try {
        await JsonMigration.run(drizzle({ client: Database.Client().$client }), {
          progress: (event) => {
            const percent = Math.floor((event.current / event.total) * 100)
            if (percent === last && event.current !== event.total) return
            last = percent
            if (tty) {
              const fill = Math.round((percent / 100) * width)
              const bar = `${"■".repeat(fill)}${"･".repeat(width - fill)}`
              process.stderr.write(
                `\r${orange}${bar} ${percent.toString().padStart(3)}%${reset} ${muted}${event.label.padEnd(12)} ${event.current}/${event.total}${reset}`,
              )
              if (event.current === event.total) process.stderr.write("\n")
            } else {
              process.stderr.write(`sqlite-migration:${percent}${EOL}`)
            }
          },
        })
      } finally {
        if (tty) process.stderr.write("\x1b[?25h")
        else {
          process.stderr.write(`sqlite-migration:done${EOL}`)
        }
      }
      process.stderr.write("Database migration complete." + EOL)
    }

    if (!process.env.zavorth_DISABLE_CLAUDE_IMPORT && !process.env.zavorth_CLAUDE_IMPORTED) {
      process.env.zavorth_CLAUDE_IMPORTED = "1"
      try {
        await ClaudeImport.run()
      } catch (e) {
        Log.Default.warn("claude-import failed", { e: errorMessage(e) })
      }
    }
  })
  .usage("")
  .completion("completion", "generate shell completion script")
  .command(AcpCommand)
  .command(McpCommand)
  .command(TuiThreadCommand)
  .command(AttachCommand)
  .command(RunCommand)
  .command(GenerateCommand)
  .command(DebugCommand)
  .command(ConsoleCommand)
  .command(ProvidersCommand)
  .command(AgentCommand)
  .command(UpgradeCommand)
  .command(UninstallCommand)
  .command(ServeCommand)
  .command(ModelsCommand)
  .command(StatsCommand)
  .command(ExportCommand)
  .command(ImportCommand)
  .command(GithubCommand)
  .command(PrCommand)
  .command(SessionCommand)
  .command(PluginCommand)
  .command(DbCommand)
  .command(ReadyCommand)
  .command(ChatCommand)
  .command(TaskCommand)
  .command(ProviderCommand)
  .command(ModelsCommand)
  .command(ChannelsCommand)
  .command(ApproveCommand)
  .command(TrustCommand)
  .command(InspectCommand)
  .command(MemoryCommand)
  .command(MnemosCommand)
  .command(ProofCommand)
  .command(MemoryPrivacyCommand)
  .command(AbsorbCommand)
  .command(ImportWorkspaceCommand)
  .command(RiskBudgetCommand)
  .command(ChangePreviewCommand)
  .command(ApprovalCommand)
  .command(AskCommand)
  .command(StartCommand)
  .command(ActionsCommand)
  .command(SwarmCommand)
  .command(WorkflowsCommand)
  .command(EffortCommand)
  .command(SandboxCommand)
  .command(SatelliteCommand)
  .command(HUDCommand)
  .command(NativeCommand)
  .command(DiffCommand)
  .command(LearnCommand)
  .command(ConstitutionCommand)
  .command(DiskCommand)
  .command(BranchCommand)
  .command(CommitCommand)
  .command(ReviewCommand)
  .command(TasksCommand)
  .command(CuratorCommand)
  .command(InstanceCommand)
  .command(TodoCommand)
  .command(LaterCommand)
  .command(WorkCommand)
  .command(DoneCommand)
  .command(RetryCommand)
  .command(CancelCommand)
  .command(LocalGatewayCommand)
  .command(PackageCommand)
  .command(ConnectCommand)
  .command(MessageCommand)
  .command(GatewayCommand)
  .command(WebhooksCommand)
  .command(LocaleCommand)
  .command(CompletionsCommand)
  .command(SkinCommand)
  .command(AtlasCommand)
  .command(AutonomyCommand)
  .command(BackgroundCommand)
  .command(BackupCommand)
  .command(BoardCommand)
  .command(CertifyCommand)
  .command(CommitmentsCommand)
  .command(ConfigCommand)
  .command(CronCommand)
  .command(DailyCommand)
  .command(DaemonCommand)
  .command(DeployCommand)
  .command(DevicesCommand)
  .command(DNSCommand)
  .command(DirectoryCommand)
  .command(DocsCommand)
  .command(ExecPolicyCommand)
  .command(GoalsCommand)
  .command(HooksCommand)
  .command(InferCommand)
  .command(MessageCommand)
  .command(ToolsCommand)
  .command(NodeCommand)
  .command(NodesCommand)
  .command(PairingCommand)
  .command(PluginsCommand)
  .command(ProxyCommand)
  .command(QRCommand)
  .command(ResetCommand)
  .command(StateCommand)
  .command(SecretsCommand)
  .command(SessionsCommand)
  .command(SkillsCommand)
  .command(SystemCommand)
  .command(WebhooksCommand)
  .command(XAICommand)
  .fail((msg, err) => {
    if (
      msg?.startsWith("Unknown argument") ||
      msg?.startsWith("Not enough non-option arguments") ||
      msg?.startsWith("Invalid values:")
    ) {
      if (err) throw err
      cli.showHelp(show)
    }
    if (err) throw err
    process.exit(1)
  })
  .strict()

try {
  if (args.includes("-h") || args.includes("--help")) {
    await cli.parse(args, (err: Error | undefined, _argv: unknown, out: string) => {
      if (err) throw err
      if (!out) return
      show(out)
    })
  } else {
    await cli.parse()
  }
} catch (e) {
  let data: Record<string, any> = {}
  if (e instanceof NamedError) {
    const obj = e.toObject()
    Object.assign(data, {
      ...obj.data,
    })
  }

  if (e instanceof Error) {
    Object.assign(data, {
      name: e.name,
      message: e.message,
      cause: e.cause?.toString(),
      stack: e.stack,
    })
  }

  if (e instanceof ResolveMessage) {
    Object.assign(data, {
      name: e.name,
      message: e.message,
      code: e.code,
      specifier: e.specifier,
      referrer: e.referrer,
      position: e.position,
      importKind: e.importKind,
    })
  }
  Log.Default.error("fatal", data)
  const formatted = FormatError(e)
  if (formatted) UI.error(formatted)
  if (formatted === undefined) {
    UI.error("Unexpected error, check log file at " + Log.file() + " for more details" + EOL)
    process.stderr.write(errorMessage(e) + EOL)
  }
  process.exitCode = 1
} finally {
  process.exit()
}
// Legacy zavorthbot command namespace kept for QR/linking aliases.
import type { Command } from "commander";
import { formatDocsHelp } from "./help-format.js";
import { registerQrCli } from "./qr-cli.js";

export function registerZavorthbotCli(program: Command) {
  const zavorthbot = program
    .command("zavorthbot")
    .description("Legacy zavorthbot command aliases")
    .addHelpText("after", () => formatDocsHelp("/cli/zavorthbot"));
  registerQrCli(zavorthbot);
}

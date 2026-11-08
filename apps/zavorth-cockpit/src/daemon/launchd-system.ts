/** Detects system-domain launchd ownership before mutating a user LaunchAgent. */
import fs from "node:fs/promises";
import path from "node:path";
import { quoteCliArg } from "../cli/quote-cli-arg.js";
import { hasErrnoCode } from "../infra/errno.js";
import { isMissingPathError } from "../infra/errors.js";
import {
  execLaunchctl,
  formatLaunchctlResultDetail,
  isLaunchctlNotLoaded,
  launchctlInspectionReason,
  type LaunchctlResult,
} from "./launchd-exec.js";
import { decodeLaunchdPlistMetadata } from "./launchd-plist.js";
import {
  ServiceOwnershipRefusalError,
  type ServiceInspectionReason,
} from "./service-inspection-error.js";
import { formatServiceInspectionDetail } from "./service-runtime.js";

const SYSTEM_LAUNCH_DAEMON_DIR = "/Library/LaunchDaemons";

type SystemLaunchDaemonOwnership =
  | { status: "absent"; serviceTarget: string }
  | { status: "loaded"; serviceTarget: string }
  | { status: "installed"; serviceTarget: string; plistPath: string }
  | {
      status: "unverifiable";
      serviceTarget: string;
      operation: "launchctl" | "filesystem";
      detail: string;
      reason?: ServiceInspectionReason;
    };

type SystemLaunchDaemonConflict = Exclude<SystemLaunchDaemonOwnership, { status: "absent" }>;

/**
 * Renders the package-independent ownership probe used by detached restart helpers.
 * The caller must refuse activation when `zavorth_system_launchd_conflict` is non-empty.
 */
export function renderSystemLaunchDaemonOwnershipShellProbe(label: string): string {
  const serviceTarget = `system/${label}`;
  return `zavorth_system_launchd_conflict=""
zavorth_system_launchd_detail=""
zavorth_system_launchd_target=${quoteCliArg(serviceTarget)}
zavorth_system_launchd_dir=${quoteCliArg(SYSTEM_LAUNCH_DAEMON_DIR)}
zavorth_system_launchd_label=${quoteCliArg(label)}
zavorth_query_system_launchd() {
  zavorth_system_launchd_probe=$(launchctl print "$zavorth_system_launchd_target" 2>&1)
  zavorth_system_launchd_probe_status=$?
  # POSIX shell status 126/127 means execution failed; >128 can represent a signal.
  # Partial absence output cannot establish that the ownership query completed.
  if [ "$zavorth_system_launchd_probe_status" -eq 0 ]; then
    zavorth_system_launchd_conflict="$zavorth_system_launchd_target"
    zavorth_system_launchd_detail="loaded system LaunchDaemon $zavorth_system_launchd_target"
  elif [ "$zavorth_system_launchd_probe_status" -eq 126 ] || [ "$zavorth_system_launchd_probe_status" -eq 127 ] || [ "$zavorth_system_launchd_probe_status" -gt 128 ] ||
       ! printf '%s' "$zavorth_system_launchd_probe" | /usr/bin/grep -Eiq 'could not find service|no such process|not found'; then
    zavorth_system_launchd_conflict="$zavorth_system_launchd_target"
    zavorth_system_launchd_detail="could not verify $zavorth_system_launchd_target (exit $zavorth_system_launchd_probe_status): $zavorth_system_launchd_probe"
  fi
}
zavorth_query_system_launchd
if [ -z "$zavorth_system_launchd_conflict" ]; then
  if [ ! -e "$zavorth_system_launchd_dir" ]; then
    :
  elif [ ! -r "$zavorth_system_launchd_dir" ] || [ ! -x "$zavorth_system_launchd_dir" ]; then
    zavorth_system_launchd_conflict="$zavorth_system_launchd_dir"
    zavorth_system_launchd_detail="could not inspect $zavorth_system_launchd_dir"
  else
    zavorth_system_launchd_entries=""
    if zavorth_system_launchd_entries=$(/usr/bin/mktemp "\${TMPDIR:-/tmp}/zavorth-launchd-scan.XXXXXX" 2>&1); then
      if /usr/bin/find "$zavorth_system_launchd_dir" -mindepth 1 -maxdepth 1 -name '*.plist' -print0 >"$zavorth_system_launchd_entries"; then
        while IFS= read -r -d '' zavorth_system_launchd_plist; do
          # Unreadable plists are treated as foreign: loaded same-label daemons are caught by the
          # bracketing launchctl checks; an unloaded unreadable same-label plist is an accepted operator-created edge (#120481).
          if [ ! -r "$zavorth_system_launchd_plist" ]; then
            continue
          fi
          # Preserve exact string labels, including trailing newlines, on both parser paths.
          # plutil documents exit 1 for parse failure. Signals/execution errors cannot
          # establish a missing Label, even if a later lint accepts the same plist.
          if zavorth_system_launchd_plist_label=$(/usr/bin/plutil -extract Label raw -expect string -n -o - -- "$zavorth_system_launchd_plist" 2>&1; zavorth_system_launchd_parse_status=$?; printf '.'; exit "$zavorth_system_launchd_parse_status"); then
            zavorth_system_launchd_plist_label=\${zavorth_system_launchd_plist_label%.}
            if [ "$zavorth_system_launchd_plist_label" != "$zavorth_system_launchd_label" ]; then
              continue
            fi
            zavorth_system_launchd_conflict="$zavorth_system_launchd_plist"
            zavorth_system_launchd_detail="installed same-label system LaunchDaemon plist $zavorth_system_launchd_plist"
            break
          elif [ "$?" -eq 1 ] && /usr/bin/plutil -lint -- "$zavorth_system_launchd_plist" >/dev/null 2>&1; then
            continue
          else
            # Endpoint protection can deny plutil while allowing a real read. The system
            # Perl reader survives package swaps and classifies errno, not diagnostic text.
            zavorth_system_launchd_snapshot=$(/usr/bin/mktemp "\${TMPDIR:-/tmp}/zavorth-launchd-plist.XXXXXX")
            if [ -n "$zavorth_system_launchd_snapshot" ]; then
              /usr/bin/perl -e '
use strict;
use Fcntl qw(O_RDONLY O_NONBLOCK);
use Errno qw(EACCES EPERM ENOENT ENOTDIR);
sub read_failed {
  my $code = 0 + $!;
  exit(($code == EACCES || $code == EPERM) ? 77 :
       ($code == ENOENT || $code == ENOTDIR) ? 66 : 74);
}
$SIG{ALRM} = sub { exit 74; };
alarm 5;
sysopen(my $file, $ARGV[0], O_RDONLY | O_NONBLOCK) or read_failed();
-f $file or exit 74;
# Inherited PERL_UNICODE must not turn binary plist input into a UTF-8 handle.
binmode $file;
binmode STDOUT;
my $total = 0;
while (1) {
  my $count = sysread($file, my $bytes, 65536);
  defined($count) or read_failed();
  last if !$count;
  $total += $count;
  $total <= 1048576 or exit 75;
  print STDOUT $bytes or exit 74;
}
close($file) or read_failed();
close(STDOUT) or exit 74;
' "$zavorth_system_launchd_plist" >"$zavorth_system_launchd_snapshot" 2>/dev/null
              zavorth_system_launchd_read_status=$?
              if [ "$zavorth_system_launchd_read_status" -eq 77 ] || [ "$zavorth_system_launchd_read_status" -eq 66 ]; then
                /bin/rm -f "$zavorth_system_launchd_snapshot"
                continue
              elif [ "$zavorth_system_launchd_read_status" -eq 0 ]; then
                # The sentinel preserves label newlines through command substitution.
                if zavorth_system_launchd_plist_label=$(/usr/bin/plutil -extract Label raw -expect string -n -o - -- - <"$zavorth_system_launchd_snapshot" 2>/dev/null; zavorth_system_launchd_parse_status=$?; printf '.'; exit "$zavorth_system_launchd_parse_status"); then
                  zavorth_system_launchd_plist_label=\${zavorth_system_launchd_plist_label%.}
                  /bin/rm -f "$zavorth_system_launchd_snapshot"
                  if [ "$zavorth_system_launchd_plist_label" != "$zavorth_system_launchd_label" ]; then
                    continue
                  fi
                  zavorth_system_launchd_conflict="$zavorth_system_launchd_plist"
                  zavorth_system_launchd_detail="installed same-label system LaunchDaemon plist $zavorth_system_launchd_plist"
                  break
                elif [ "$?" -eq 1 ] && /usr/bin/plutil -lint -- - <"$zavorth_system_launchd_snapshot" >/dev/null 2>&1; then
                  /bin/rm -f "$zavorth_system_launchd_snapshot"
                  continue
                fi
              fi
              /bin/rm -f "$zavorth_system_launchd_snapshot"
            fi
            zavorth_system_launchd_conflict="$zavorth_system_launchd_plist"
            zavorth_system_launchd_detail="could not inspect system LaunchDaemon plist $zavorth_system_launchd_plist: $zavorth_system_launchd_plist_label"
            break
          fi
        done <"$zavorth_system_launchd_entries"
      else
        zavorth_system_launchd_conflict="$zavorth_system_launchd_dir"
        zavorth_system_launchd_detail="could not enumerate $zavorth_system_launchd_dir"
      fi
      /bin/rm -f "$zavorth_system_launchd_entries"
    else
      zavorth_system_launchd_conflict="$zavorth_system_launchd_dir"
      zavorth_system_launchd_detail="could not create a secure system LaunchDaemon scan snapshot: $zavorth_system_launchd_entries"
    fi
  fi
fi
`;
}

function classifySystemLaunchDaemonQuery(
  serviceTarget: string,
  result: LaunchctlResult,
): SystemLaunchDaemonOwnership {
  if (result.code === 0) {
    return { status: "loaded", serviceTarget };
  }
  return isLaunchctlNotLoaded(result)
    ? { status: "absent", serviceTarget }
    : {
        status: "unverifiable",
        serviceTarget,
        operation: "launchctl",
        detail: formatLaunchctlResultDetail(result) || `exit code ${result.code}`,
        reason: launchctlInspectionReason(result, serviceTarget),
      };
}

export async function inspectSystemLaunchDaemonOwnership(
  label: string,
  options: { scanInstalledPlists?: boolean; timeoutMs?: number } = {},
): Promise<SystemLaunchDaemonOwnership> {
  const serviceTarget = `system/${label}`;
  if (process.platform !== "darwin") {
    return { status: "absent", serviceTarget };
  }

  const initialQuery = classifySystemLaunchDaemonQuery(
    serviceTarget,
    await execLaunchctl(["print", serviceTarget], options.timeoutMs),
  );
  if (initialQuery.status !== "absent") {
    return initialQuery;
  }
  if (options.scanInstalledPlists === false) {
    return { status: "absent", serviceTarget };
  }

  let entries: string[];
  try {
    entries = await fs.readdir(SYSTEM_LAUNCH_DAEMON_DIR);
  } catch (error) {
    if (isMissingPathError(error)) {
      return { status: "absent", serviceTarget };
    }
    return {
      status: "unverifiable",
      serviceTarget,
      operation: "filesystem",
      detail: formatServiceInspectionDetail(error),
    };
  }

  for (const entry of entries.filter((candidate) => candidate.endsWith(".plist")).toSorted()) {
    const plistPath = path.posix.join(SYSTEM_LAUNCH_DAEMON_DIR, entry);
    try {
      const contents = await fs.readFile(plistPath).catch((error: unknown) => {
        // Unreadable plists are foreign: the initial query catches loaded same-label daemons;
        // an unloaded unreadable same-label plist is an accepted edge (#120481).
        if (
          isMissingPathError(error) ||
          hasErrnoCode(error, "EACCES") ||
          hasErrnoCode(error, "EPERM")
        ) {
          return null;
        }
        throw error;
      });
      if (contents === null) {
        continue;
      }
      const plist = await decodeLaunchdPlistMetadata(contents);
      if (plist?.Label === label) {
        return { status: "installed", serviceTarget, plistPath };
      }
    } catch (error) {
      return {
        status: "unverifiable",
        serviceTarget,
        operation: "filesystem",
        detail: `${plistPath}: ${formatServiceInspectionDetail(error)}`,
      };
    }
  }
  // Concurrent root installers are best effort; activation performs its own check.
  return { status: "absent", serviceTarget };
}

export function formatSystemLaunchDaemonOwnershipSummary(
  ownership: SystemLaunchDaemonConflict,
): string {
  switch (ownership.status) {
    case "loaded":
      return `System LaunchDaemon ${ownership.serviceTarget} already owns this gateway label.`;
    case "installed":
      return `System LaunchDaemon plist ${ownership.plistPath} already owns this gateway label.`;
    case "unverifiable":
      return `System LaunchDaemon ownership for ${ownership.serviceTarget} could not be verified: ${ownership.detail}`;
    default: {
      const exhaustive: never = ownership;
      throw new Error(`Unexpected system LaunchDaemon ownership: ${String(exhaustive)}`);
    }
  }
}

function formatSystemLaunchDaemonOwnershipError(ownership: SystemLaunchDaemonConflict): string {
  const recovery =
    ownership.status === "loaded"
      ? `Keep it as the sole gateway manager, or unload it with \`sudo launchctl bootout ${ownership.serviceTarget}\` and remove its plist before retrying.`
      : ownership.status === "installed"
        ? `Keep it as the sole gateway manager, or remove or relocate ${quoteCliArg(ownership.plistPath)} before retrying.`
        : "Fix the reported launchctl or filesystem access error, then retry.";
  return [
    formatSystemLaunchDaemonOwnershipSummary(ownership),
    "Refusing to create or activate a user LaunchAgent for the same label because duplicate KeepAlive managers can restart-loop the gateway.",
    "Zavorth does not manage system LaunchDaemons, and --force does not override system ownership.",
    recovery,
  ].join("\n");
}

class SystemLaunchDaemonOwnershipError extends ServiceOwnershipRefusalError {
  readonly code = "SYSTEM_LAUNCH_DAEMON_OWNERSHIP";

  constructor(readonly ownership: SystemLaunchDaemonConflict) {
    super("launchd-system-owned", formatSystemLaunchDaemonOwnershipError(ownership));
    this.name = "SystemLaunchDaemonOwnershipError";
  }
}

export function isSystemLaunchDaemonOwnershipError(
  error: unknown,
): error is SystemLaunchDaemonOwnershipError {
  return error instanceof SystemLaunchDaemonOwnershipError;
}

export async function assertNoSystemLaunchDaemonOwnership(label: string): Promise<void> {
  const ownership = await inspectSystemLaunchDaemonOwnership(label);
  if (ownership.status !== "absent") {
    // System-domain ownership is host-wide. A gui-domain manager with the same
    // label can create two independent KeepAlive loops for one gateway port.
    throw new SystemLaunchDaemonOwnershipError(ownership);
  }
}

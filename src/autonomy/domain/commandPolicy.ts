export type CommandPolicyInput = {
  customValidator?: (command: string) => boolean;
  allowedPrefixes?: readonly string[];
  forbiddenShellChars?: readonly string[];
};

function stripSurroundingQuotes(token: string): string {
  if (token.length >= 2) {
    const first = token[0];
    const last = token[token.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return token.substring(1, token.length - 1);
    }
  }
  return token;
}

function headToken(command: string): string {
  const trimmed = command.trim();
  if (!trimmed) return '';
  const quote = trimmed[0];
  if (quote === '"' || quote === "'") {
    const closing = trimmed.indexOf(quote, 1);
    if (closing === -1) return trimmed;
    return trimmed.substring(0, closing + 1);
  }
  const space = trimmed.indexOf(' ');
  return space === -1 ? trimmed : trimmed.substring(0, space);
}

/**
 * Single-source command allowlist check. Quote-aware so quoted executable
 * paths match prefix entries. Product defaults live with the caller.
 */
export function isCommandAllowedByPolicy(command: string, policy?: CommandPolicyInput): boolean {
  const trimmed = command.trim();
  if (!trimmed) return false;
  if (policy?.customValidator) {
    return policy.customValidator(trimmed);
  }
  const forbidden = policy?.forbiddenShellChars ?? [];
  if (forbidden.some((char) => trimmed.includes(char))) {
    return false;
  }
  const allowed = policy?.allowedPrefixes ?? [];
  if (allowed.length === 0) return false;
  const head = stripSurroundingQuotes(headToken(trimmed));
  return allowed.some((prefix) => trimmed.startsWith(prefix) || head.startsWith(prefix) || head === prefix.trim());
}

/**
 * Deterministic procedural subagent identity generator for the Zavorth CLI.
 * Mirrors `@zavorth/core`'s `proceduralSubagentName` so CLI, Backend, and Desktop
 * resolve the exact same codename for any `(sessionId, roleId)`.
 */

const ONSETS = ["V", "S", "K", "C", "Ar", "Z", "N", "Th", "M", "R", "L", "T", "B", "D", "F", "G"] as const
const NUCLEI = ["al", "ol", "ael", "yr", "ion", "or", "ov", "en", "is", "an", "er", "el", "um", "ar"] as const
const CODAS = ["en", "or", "is", "on", "ar", "os", "us", "ik", "ath", "el", "ix", ""] as const

function stableHash(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash | 0
}

export namespace SubagentIdentity {
  export function proceduralName(seedInput: string | number): string {
    const numSeed =
      typeof seedInput === "number"
        ? Math.abs(Math.trunc(seedInput))
        : Math.abs(stableHash(String(seedInput)))
    const onset = ONSETS[numSeed % ONSETS.length]!
    const nucleus = NUCLEI[Math.floor(numSeed / ONSETS.length) % NUCLEI.length]!
    const coda = CODAS[Math.floor(numSeed / (ONSETS.length * NUCLEI.length)) % CODAS.length]!
    return `${onset}${nucleus}${coda}`
  }

  export function allocateActorID(
    sessionID: string,
    agentType: string,
    existingActorIDs: readonly string[],
  ): string {
    const existing = new Set(existingActorIDs)
    const cleanRole = String(agentType || "agent").trim().toLowerCase() || "agent"
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const seed = attempt === 0 ? `${sessionID}:${cleanRole}` : `${sessionID}:${cleanRole}:${attempt}`
      const codename = proceduralName(seed).toLowerCase()
      const candidate = `${codename}-${cleanRole}`
      if (!existing.has(candidate)) return candidate
    }
    return `${proceduralName(`${sessionID}:${cleanRole}:${existing.size + 1}`).toLowerCase()}-${cleanRole}-${existing.size + 1}`
  }

  export function displayLabel(actorID: string, agentType: string, sessionID: string): string {
    const cleanAgent = String(agentType || "Subagent").trim()
    const titledRole = cleanAgent ? cleanAgent.charAt(0).toUpperCase() + cleanAgent.slice(1) : "Subagent"
    const dashIndex = actorID.indexOf("-")
    const prefix = dashIndex > 0 ? actorID.slice(0, dashIndex) : ""
    const isNumericRolePrefix = actorID.startsWith(`${cleanAgent.toLowerCase()}-`)
    const codename =
      prefix && !isNumericRolePrefix
        ? prefix.charAt(0).toUpperCase() + prefix.slice(1)
        : proceduralName(`${sessionID}:${actorID || cleanAgent}`)
    return `${codename} (${titledRole})`
  }
}

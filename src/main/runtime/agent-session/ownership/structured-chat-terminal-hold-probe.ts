// Local: whether a terminal has a chat's conversation, for code the journal workers also bundle.
// The holds module fills it in the main process; the workers, whose size limit has no room for the
// hold store, never admit commands, so they keep the empty answer.
let probe: ((sessionId: string) => boolean) | null = null

export function setStructuredChatTerminalHoldProbe(next: (sessionId: string) => boolean): void {
  probe = next
}

export function structuredChatHeldForTerminal(sessionId: string): boolean {
  return probe?.(sessionId) ?? false
}

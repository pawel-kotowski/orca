// A chat that took a closed chat's conversation over keeps that chat's scratch folder, also after the
// old chat is deleted (chat-scratch-inheritance.ts).

export type ScratchSourceDeps = {
  /** The chat whose folder a chat uses: its own, or the one whose conversation it took over. */
  scratchSource?: (sessionId: string) => string
}

/** The held chats plus the chats whose folders they inherited. */
export function folderOwners(
  held: readonly string[],
  { scratchSource }: ScratchSourceDeps
): readonly string[] {
  return scratchSource ? [...new Set([...held, ...held.map(scratchSource)])] : held
}

/** Whether another held chat still uses `sessionId`'s scratch folder. */
export function scratchInheritedCheck(
  deps: ScratchSourceDeps & { listHeldSessionIds: () => readonly string[] | null }
): (sessionId: string) => boolean {
  return (sessionId) => {
    const source = deps.scratchSource
    if (!source) {
      return false
    }
    // An untrusted roster cannot prove nobody inherited it; a later sweep removes a real orphan.
    const held = deps.listHeldSessionIds()
    return !held || held.some((id) => id !== sessionId && source(id) === sessionId)
  }
}

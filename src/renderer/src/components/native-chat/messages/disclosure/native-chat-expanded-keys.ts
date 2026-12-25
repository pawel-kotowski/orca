/** How many turns or sections a reader can hold open; past it the oldest closes. */
const MAX_EXPANDED_KEYS = 128

/** Opens or closes `key`, dropping the oldest open one when the set is full. */
export function toggleNativeChatExpandedKey(
  current: ReadonlySet<string>,
  key: string
): ReadonlySet<string> {
  const next = new Set(current)
  if (next.has(key)) {
    next.delete(key)
  } else {
    if (next.size >= MAX_EXPANDED_KEYS) {
      const oldest = next.values().next().value
      if (oldest) {
        next.delete(oldest)
      }
    }
    next.add(key)
  }
  return next
}

/**
 * The turns drawn open. Folded by default, they are the ones the reader opened; open by default
 * (Show every tool step), the reader's toggles name the turns they closed instead.
 */
export function nativeChatOpenTurnKeys(
  turnKeys: readonly (string | undefined)[],
  toggled: ReadonlySet<string>,
  openByDefault: boolean
): ReadonlySet<string> {
  if (!openByDefault) {
    return toggled
  }
  const open = new Set<string>()
  for (const key of turnKeys) {
    if (key !== undefined && !toggled.has(key)) {
      open.add(key)
    }
  }
  return open
}

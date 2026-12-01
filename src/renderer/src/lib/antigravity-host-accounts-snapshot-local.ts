import type { AntigravityAccountState } from '../../../shared/agent-accounts/antigravity/antigravity-account-types'

// Why: upstream no longer mirrors saved Antigravity accounts into rate limits, so synchronous
// readers (browser profile routing) read the last `accounts.antigravityList` answer kept here.
const snapshots = new Map<string, AntigravityAccountState>()

/** `local` or `environment:<id>`. */
export function rememberHostAntigravityAccounts(
  hostKey: string,
  state: AntigravityAccountState | null
): void {
  if (state) {
    snapshots.set(hostKey, state)
  }
}

/** The host's last known saved Antigravity accounts; null until a list answer arrived. */
export function hostAntigravityAccountsSnapshot(hostKey: string): AntigravityAccountState | null {
  return snapshots.get(hostKey) ?? null
}

export function clearHostAntigravityAccountsSnapshotsForTests(): void {
  snapshots.clear()
}

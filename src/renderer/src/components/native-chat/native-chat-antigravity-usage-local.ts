import { useEffect, useSyncExternalStore } from 'react'
import { translate } from '@/i18n/i18n'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import type {
  AntigravityAccountState,
  AntigravityAccountSummary
} from '../../../../shared/agent-accounts/antigravity/antigravity-account-types'
import { claudeAccountOrgName } from '../../../../shared/agent-accounts/claude-account-org-name'
import type {
  AntigravityAccountUsage,
  ProviderRateLimits,
  RateLimitBucket,
  RateLimitWindow
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'

const FIVE_HOUR_MINUTES = 300
const WEEKLY_MINUTES = 10_080

type BucketWithOptionalId = RateLimitBucket & { id?: string }

function bucketId(bucket: RateLimitBucket): string | null {
  const id = (bucket as BucketWithOptionalId).id
  return typeof id === 'string' && id.length > 0 ? id : null
}

function isGeminiBucket(bucket: RateLimitBucket): boolean {
  const id = bucketId(bucket)
  if (id && /gemini/i.test(id)) {
    return true
  }
  if (typeof bucket.group === 'string' && /gemini/i.test(bucket.group)) {
    return true
  }
  return !bucket.group && /gemini/i.test(bucket.name)
}

function isFiveHourBucket(bucket: RateLimitBucket): boolean {
  const id = bucketId(bucket)
  if (id && /(?:^|[-_])(5h|five[-_]?hour)(?:$|[-_])/i.test(id)) {
    return true
  }
  if (bucket.windowMinutes === FIVE_HOUR_MINUTES) {
    return true
  }
  if (
    typeof bucket.windowName === 'string' &&
    /5\s*-?\s*h|five\s*-?\s*hour/i.test(bucket.windowName)
  ) {
    return true
  }
  return /5\s*-?\s*h|five\s*-?\s*hour/i.test(bucket.name)
}

function isWeeklyBucket(bucket: RateLimitBucket): boolean {
  const id = bucketId(bucket)
  if (id && /(?:^|[-_])(weekly|7d|seven[-_]?day)(?:$|[-_])/i.test(id)) {
    return true
  }
  if (bucket.windowMinutes === WEEKLY_MINUTES) {
    return true
  }
  if (
    typeof bucket.windowName === 'string' &&
    /week|7\s*-?\s*d|seven\s*-?\s*day/i.test(bucket.windowName)
  ) {
    return true
  }
  return /week|7\s*-?\s*d|seven\s*-?\s*day/i.test(bucket.name)
}

/**
 * Extracts the Gemini 5h and Weekly windows from an Antigravity rate-limits reading.
 * Prefers Gemini-grouped pools over 3P model pools, falling back to top-level session/weekly windows.
 */
export function extractGeminiUsageWindows(limits: ProviderRateLimits | null | undefined): {
  session: RateLimitWindow | null
  weekly: RateLimitWindow | null
} {
  if (!limits) {
    return { session: null, weekly: null }
  }
  const buckets = limits.buckets ?? []
  const geminiBuckets = buckets.filter(isGeminiBucket)
  if (geminiBuckets.length > 0) {
    return {
      session: geminiBuckets.find(isFiveHourBucket) ?? null,
      weekly: geminiBuckets.find(isWeeklyBucket) ?? null
    }
  }
  return {
    session: limits.session ?? null,
    weekly: limits.weekly ?? null
  }
}

/** Short label for an Antigravity account: org domain / "personal" when email is known, else auth method. */
export function antigravityAccountLabel(
  email: string | null | undefined,
  authMethod?: string | null
): string {
  const trimmed = email?.trim()
  if (trimmed) {
    return (
      claudeAccountOrgName(trimmed) ??
      translate('components.native-chat.account.personal', 'personal')
    )
  }
  if (authMethod === 'gemini-api-key') {
    return translate('components.native-chat.account.antigravityApiKey', 'API key')
  }
  if (authMethod === 'agent-platform') {
    return translate('components.native-chat.account.antigravityGcloud', 'gcloud')
  }
  return translate('components.native-chat.account.antigravityDefault', 'Antigravity')
}

export type AntigravitySavedAccountOption = {
  id: string
  email: string | null
  authMethod: string
  usage?: ProviderRateLimits | null
}

export type ChatAntigravityUsage = {
  name: string
  email: string | null
  authMethod: string | null
  currentAccountId: string | null
  accounts: readonly AntigravitySavedAccountOption[]
  session: RateLimitWindow | null
  weekly: RateLimitWindow | null
}

function toSavedOptions(
  accountState: AntigravityAccountState | null,
  rateLimitAccounts: readonly AntigravityAccountUsage[]
): AntigravitySavedAccountOption[] {
  if (accountState && accountState.accounts.length > 0) {
    return accountState.accounts.map((entry: AntigravityAccountSummary) => ({
      id: entry.id,
      email: entry.email,
      authMethod: entry.authMethod,
      usage: entry.usage
    }))
  }
  return rateLimitAccounts.map((entry) => ({
    id: entry.accountId,
    email: entry.email,
    authMethod: 'oauth',
    usage: entry.rateLimits
  }))
}

/** Resolves the Antigravity account label, saved roster, and Gemini 5h/weekly pools for a chat. */
export function resolveChatAntigravityUsage(input: {
  accountState: AntigravityAccountState | null
  rateLimits: ProviderRateLimits | null
  rateLimitAccounts: readonly AntigravityAccountUsage[]
  workspaceAccountId: string | null
  authMethod?: string | null
}): ChatAntigravityUsage {
  const accounts = toSavedOptions(input.accountState, input.rateLimitAccounts)
  const hostActiveId =
    input.accountState?.activeAccountId ??
    input.accountState?.selectedAccountId ??
    input.rateLimitAccounts.find((entry) => entry.active)?.accountId ??
    input.rateLimits?.usageMetadata?.account?.id ??
    null
  const workspaceMatch = input.workspaceAccountId
    ? (accounts.find((entry) => entry.id === input.workspaceAccountId) ?? null)
    : null
  const currentAccountId = workspaceMatch?.id ?? hostActiveId
  const matchedAccount = currentAccountId
    ? (accounts.find((entry) => entry.id === currentAccountId) ?? null)
    : null
  const email =
    matchedAccount?.email ??
    input.accountState?.currentAccount?.email ??
    input.rateLimitAccounts.find((entry) => entry.active)?.email ??
    input.rateLimits?.usageMetadata?.account?.email ??
    null
  const authMethod =
    input.authMethod ??
    matchedAccount?.authMethod ??
    input.accountState?.currentAccount?.authMethod ??
    null
  const isHostActive = !currentAccountId || !hostActiveId || currentAccountId === hostActiveId
  const matchedRateLimitUsage = currentAccountId
    ? (input.rateLimitAccounts.find((entry) => entry.accountId === currentAccountId)?.rateLimits ??
      null)
    : null
  const effectiveLimits = isHostActive
    ? (input.rateLimits ?? matchedAccount?.usage ?? matchedRateLimitUsage ?? null)
    : (matchedAccount?.usage ?? matchedRateLimitUsage ?? null)
  const { session, weekly } = extractGeminiUsageWindows(effectiveLimits)
  return {
    name: antigravityAccountLabel(email, authMethod),
    email,
    authMethod,
    currentAccountId,
    accounts,
    session,
    weekly
  }
}

type CacheEntry = {
  state: AntigravityAccountState | null
  fetchedAt: number
  inFlight: boolean
}

const entries = new Map<string, CacheEntry>()
const listeners = new Set<() => void>()
const REFRESH_MS = 2 * 60 * 1000

function hostCacheKey(owner: RuntimeClientTarget): string {
  return owner.kind === 'local' ? 'local' : `environment:${owner.environmentId}`
}

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function setCachedHostAntigravityAccounts(
  owner: RuntimeClientTarget,
  state: AntigravityAccountState
): void {
  entries.set(hostCacheKey(owner), {
    state,
    fetchedAt: window.performance.now(),
    inFlight: false
  })
  notify()
}

export async function refreshHostAntigravityAccounts(
  owner: RuntimeClientTarget,
  force = false
): Promise<AntigravityAccountState | null> {
  const key = hostCacheKey(owner)
  const previous = entries.get(key)
  if (!force && previous?.inFlight) {
    return previous.state
  }
  entries.set(key, {
    state: previous?.state ?? null,
    fetchedAt: previous?.fetchedAt ?? Number.NEGATIVE_INFINITY,
    inFlight: true
  })
  let next = previous?.state ?? null
  try {
    next = await callAntigravityAccounts(owner, { runtime: 'host', wslDistro: null }, 'List')
  } catch {
    // Keep last known snapshot if the host cannot answer or lacks the capability.
  }
  entries.set(key, { state: next, fetchedAt: window.performance.now(), inFlight: false })
  notify()
  return next
}

/** Reads a local or remote host's saved Antigravity accounts via `accounts.antigravityList`. */
export function useHostAntigravityAccounts(
  owner: RuntimeClientTarget | null
): AntigravityAccountState | null {
  const key = owner ? hostCacheKey(owner) : null
  const state = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (key ? (entries.get(key)?.state ?? null) : null)
  )
  const ownerKind = owner?.kind ?? null
  const environmentId = owner?.kind === 'environment' ? owner.environmentId : null
  useEffect(() => {
    if (!ownerKind) {
      return
    }
    const target: RuntimeClientTarget =
      ownerKind === 'environment' && environmentId
        ? { kind: 'environment', environmentId }
        : { kind: 'local' }
    const entry = entries.get(hostCacheKey(target))
    if (entry?.inFlight || (entry && window.performance.now() - entry.fetchedAt < REFRESH_MS)) {
      return
    }
    void refreshHostAntigravityAccounts(target)
  }, [ownerKind, environmentId])
  return state
}

export function clearHostAntigravityAccountsCacheForTests(): void {
  entries.clear()
}

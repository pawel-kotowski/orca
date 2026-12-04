/* eslint-disable max-lines -- Why: local-build patches on top of upstream push this file past its line limit; split it when upstream next reshapes it. */
import { useEffect, useSyncExternalStore } from 'react'
import { translate } from '@/i18n/i18n'
import { rememberHostAntigravityAccounts } from '@/lib/antigravity-host-accounts-snapshot-local'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import type {
  AntigravityAccountState,
  AntigravityAccountSummary
} from '../../../../shared/agent-accounts/antigravity/antigravity-account-types'
import { claudeAccountOrgName } from '../../../../shared/agent-accounts/claude-account-org-name'
import type {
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

/** One saved Antigravity account and the last quota reading seen while it was agy's login. */
export type AntigravityAccountUsage = {
  accountId: string
  email: string | null
  /** True when this account is agy's login right now. */
  active: boolean
  /** Null until a reading was seen while this account was agy's login. */
  rateLimits: ProviderRateLimits | null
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

// Why: upstream's meter reads only agy's current login and no longer names the account, so the
// renderer keeps each saved account's last reading itself, attributed to the host's active account.
const lastReadingByAccount = new Map<string, ProviderRateLimits>()

function readingKey(hostKey: string, accountId: string): string {
  return `${hostKey}\u0000${accountId}`
}

function hasQuota(limits: ProviderRateLimits): boolean {
  return (
    limits.status === 'ok' &&
    (limits.session !== null || limits.weekly !== null || (limits.buckets?.length ?? 0) > 0)
  )
}

/** The saved account agy is signed in as right now, when the host knows it. */
function hostActiveAccountId(accountState: AntigravityAccountState | null): string | null {
  if (!accountState) {
    return null
  }
  if (accountState.currentAccount?.unread) {
    return null
  }
  return accountState.activeAccountId ?? null
}

/** Each saved account with the latest reading seen while it was agy's login on this host. */
export function resolveAntigravityAccountUsages(input: {
  hostKey: string
  accountState: AntigravityAccountState | null
  rateLimits: ProviderRateLimits | null
}): AntigravityAccountUsage[] {
  const accounts = input.accountState?.accounts ?? []
  if (accounts.length === 0) {
    return []
  }
  const activeId = hostActiveAccountId(input.accountState)
  if (activeId && input.rateLimits && hasQuota(input.rateLimits)) {
    const key = readingKey(input.hostKey, activeId)
    const previous = lastReadingByAccount.get(key)
    if (!previous || previous.updatedAt <= input.rateLimits.updatedAt) {
      lastReadingByAccount.set(key, input.rateLimits)
    }
  }
  return accounts.map((entry: AntigravityAccountSummary) => ({
    accountId: entry.id,
    email: entry.email,
    active: entry.id === activeId,
    rateLimits: lastReadingByAccount.get(readingKey(input.hostKey, entry.id)) ?? null
  }))
}

function toSavedOptions(
  accountState: AntigravityAccountState | null,
  usages: readonly AntigravityAccountUsage[]
): AntigravitySavedAccountOption[] {
  if (!accountState) {
    return []
  }
  return accountState.accounts.map((entry: AntigravityAccountSummary) => ({
    id: entry.id,
    email: entry.email,
    authMethod: entry.authMethod,
    usage: usages.find((usage) => usage.accountId === entry.id)?.rateLimits ?? null
  }))
}

/** Resolves the Antigravity account label, saved roster, and Gemini 5h/weekly pools for a chat. */
export function resolveChatAntigravityUsage(input: {
  accountState: AntigravityAccountState | null
  rateLimits: ProviderRateLimits | null
  /** `local` or `environment:<id>`; keeps each host's per-account readings apart. */
  hostKey?: string
  workspaceAccountId: string | null
  authMethod?: string | null
}): ChatAntigravityUsage {
  const usages = resolveAntigravityAccountUsages({
    hostKey: input.hostKey ?? 'local',
    accountState: input.accountState,
    rateLimits: input.rateLimits
  })
  const accounts = toSavedOptions(input.accountState, usages)
  const hostActiveId = hostActiveAccountId(input.accountState)
  const hostSelectedId = hostActiveId ?? input.accountState?.selectedAccountId ?? null
  const workspaceMatch = input.workspaceAccountId
    ? (accounts.find((entry) => entry.id === input.workspaceAccountId) ?? null)
    : null
  const currentAccountId = workspaceMatch?.id ?? hostSelectedId
  const matchedAccount = currentAccountId
    ? (accounts.find((entry) => entry.id === currentAccountId) ?? null)
    : null
  const email = matchedAccount?.email ?? input.accountState?.currentAccount?.email ?? null
  const authMethod =
    input.authMethod ??
    matchedAccount?.authMethod ??
    input.accountState?.currentAccount?.authMethod ??
    null
  // Why: the live reading is agy's current login, so it only describes the chat's account when
  // that account is the one agy is signed in as (or no saved account is known either way).
  const isHostActive = !currentAccountId || !hostActiveId || currentAccountId === hostActiveId
  const effectiveLimits = isHostActive
    ? (input.rateLimits ?? matchedAccount?.usage ?? null)
    : (matchedAccount?.usage ?? null)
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

/** The per-account readings cache key for a host. */
export function antigravityHostKey(owner: RuntimeClientTarget | null | undefined): string {
  return !owner || owner.kind === 'local' ? 'local' : `environment:${owner.environmentId}`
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
  return antigravityHostKey(owner)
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
  rememberHostAntigravityAccounts(hostCacheKey(owner), state)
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
  rememberHostAntigravityAccounts(key, next)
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
  lastReadingByAccount.clear()
}

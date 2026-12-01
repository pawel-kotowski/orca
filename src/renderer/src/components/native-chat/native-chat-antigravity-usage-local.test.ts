import { beforeEach, describe, expect, it } from 'vitest'
import type { AntigravityAccountState } from '../../../../shared/agent-accounts/antigravity/antigravity-account-types'
import type {
  ProviderRateLimits,
  RateLimitBucket
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  antigravityAccountLabel,
  clearHostAntigravityAccountsCacheForTests,
  extractGeminiUsageWindows,
  resolveAntigravityAccountUsages,
  resolveChatAntigravityUsage
} from './native-chat-antigravity-usage-local'

beforeEach(() => {
  clearHostAntigravityAccountsCacheForTests()
})

type BucketWithId = RateLimitBucket & { id?: string }

function limitsWithBuckets(
  buckets: BucketWithId[],
  overrides: Partial<ProviderRateLimits> = {}
): ProviderRateLimits {
  return {
    provider: 'antigravity',
    session: { usedPercent: 95, windowMinutes: 300, resetsAt: 5000, resetDescription: null },
    weekly: { usedPercent: 99, windowMinutes: 10_080, resetsAt: 9000, resetDescription: null },
    buckets,
    updatedAt: 1000,
    error: null,
    status: 'ok',
    ...overrides
  }
}

describe('Antigravity footer usage parsing and account resolution', () => {
  it('picks Gemini 5h and weekly buckets and ignores 3P model pools', () => {
    const gemini5h: BucketWithId = {
      id: 'gemini-5h',
      name: 'Gemini models · 5-Hour',
      group: 'Gemini models',
      windowName: '5-Hour Limit Remaining',
      usedPercent: 18,
      windowMinutes: 300,
      resetsAt: 2_000,
      resetDescription: null
    }
    const geminiWeekly: BucketWithId = {
      id: 'gemini-weekly',
      name: 'Gemini models · Weekly',
      group: 'Gemini models',
      windowName: 'Weekly Limit Remaining',
      usedPercent: 42,
      windowMinutes: 10_080,
      resetsAt: 8_000,
      resetDescription: null
    }
    const thirdParty5h: BucketWithId = {
      id: '3p-5h',
      name: 'Claude and GPT models · 5-Hour',
      group: 'Claude and GPT models',
      windowName: '5-Hour Limit Remaining',
      usedPercent: 95,
      windowMinutes: 300,
      resetsAt: 5_000,
      resetDescription: null
    }
    const thirdPartyWeekly: BucketWithId = {
      id: '3p-weekly',
      name: 'Claude and GPT models · Weekly',
      group: 'Claude and GPT models',
      windowName: 'Weekly Limit Remaining',
      usedPercent: 99,
      windowMinutes: 10_080,
      resetsAt: 9_000,
      resetDescription: null
    }
    const limits = limitsWithBuckets([thirdParty5h, thirdPartyWeekly, gemini5h, geminiWeekly])
    const extracted = extractGeminiUsageWindows(limits)
    expect(extracted.session).toEqual(gemini5h)
    expect(extracted.weekly).toEqual(geminiWeekly)
  })

  it('matches Gemini pools by group and windowName even without bucket ids or minutes', () => {
    const gemini5h: RateLimitBucket = {
      name: 'Gemini Pro · 5h',
      group: 'Gemini',
      windowName: '5-Hour Limit Remaining',
      usedPercent: 10,
      windowMinutes: 0,
      resetsAt: 3_000,
      resetDescription: null
    }
    const geminiWeekly: RateLimitBucket = {
      name: 'Gemini Pro · Weekly',
      group: 'Gemini',
      windowName: 'Weekly Limit Remaining',
      usedPercent: 30,
      windowMinutes: 0,
      resetsAt: 6_000,
      resetDescription: null
    }
    const extracted = extractGeminiUsageWindows(limitsWithBuckets([gemini5h, geminiWeekly]))
    expect(extracted.session).toEqual(gemini5h)
    expect(extracted.weekly).toEqual(geminiWeekly)
  })

  it('falls back to top-level session and weekly windows when no Gemini buckets exist', () => {
    const limits = limitsWithBuckets([])
    const extracted = extractGeminiUsageWindows(limits)
    expect(extracted.session).toEqual(limits.session)
    expect(extracted.weekly).toEqual(limits.weekly)
    expect(extractGeminiUsageWindows(null)).toEqual({ session: null, weekly: null })
  })

  it('formats short account labels for org emails, personal emails, and non-OAuth methods', () => {
    expect(antigravityAccountLabel('pawel@moshealth.com')).toBe('moshealth')
    expect(antigravityAccountLabel('pawel@gmail.com')).toBe('personal')
    expect(antigravityAccountLabel(null, 'gemini-api-key')).toBe('API key')
    expect(antigravityAccountLabel(null, 'agent-platform')).toBe('gcloud')
    expect(antigravityAccountLabel(null, null)).toBe('Antigravity')
  })

  it('resolves local and remote Antigravity accounts and prefers workspace account override', () => {
    const personalUsage = limitsWithBuckets([
      {
        id: 'gemini-5h',
        name: 'Gemini models · 5-Hour',
        group: 'Gemini models',
        usedPercent: 12,
        windowMinutes: 300,
        resetsAt: 100,
        resetDescription: null
      },
      {
        id: 'gemini-weekly',
        name: 'Gemini models · Weekly',
        group: 'Gemini models',
        usedPercent: 25,
        windowMinutes: 10_080,
        resetsAt: 200,
        resetDescription: null
      }
    ])
    const workUsage = limitsWithBuckets([
      {
        id: 'gemini-5h',
        name: 'Gemini models · 5-Hour',
        group: 'Gemini models',
        usedPercent: 65,
        windowMinutes: 300,
        resetsAt: 300,
        resetDescription: null
      }
    ])
    const accountState: AntigravityAccountState = {
      accounts: [
        {
          id: 'acct-personal',
          email: 'pawel@gmail.com',
          subject: 'sub-1',
          authMethod: 'oauth',
          createdAt: 0,
          updatedAt: 0
        },
        {
          id: 'acct-work',
          email: 'pawel@moshealth.com',
          subject: 'sub-2',
          authMethod: 'oauth',
          createdAt: 0,
          updatedAt: 0
        }
      ],
      activeAccountId: 'acct-personal',
      selectedAccountId: 'acct-personal',
      currentAccount: {
        email: 'pawel@gmail.com',
        subject: 'sub-1',
        authMethod: 'oauth',
        identityKnown: true
      }
    }
    // agy's meter reads only its current login: see work's quota while it was active, then personal's.
    resolveChatAntigravityUsage({
      accountState: {
        ...accountState,
        activeAccountId: 'acct-work',
        selectedAccountId: 'acct-work'
      },
      rateLimits: workUsage,
      workspaceAccountId: null
    })

    const active = resolveChatAntigravityUsage({
      accountState,
      rateLimits: personalUsage,
      workspaceAccountId: null
    })
    expect(active.name).toBe('personal')
    expect(active.email).toBe('pawel@gmail.com')
    expect(active.currentAccountId).toBe('acct-personal')
    expect(active.session?.usedPercent).toBe(12)
    expect(active.weekly?.usedPercent).toBe(25)

    const overridden = resolveChatAntigravityUsage({
      accountState,
      rateLimits: personalUsage,
      workspaceAccountId: 'acct-work'
    })
    expect(overridden.name).toBe('moshealth')
    expect(overridden.email).toBe('pawel@moshealth.com')
    expect(overridden.currentAccountId).toBe('acct-work')
    expect(overridden.session?.usedPercent).toBe(65)
    expect(overridden.weekly).toBeNull()
  })

  it('keeps each saved account last reading per host and marks the agy login active', () => {
    const reading = limitsWithBuckets([], { updatedAt: 2000 })
    const accountState: AntigravityAccountState = {
      accounts: [
        {
          id: 'a1',
          email: 'a@x.com',
          subject: null,
          authMethod: 'oauth',
          createdAt: 0,
          updatedAt: 0
        },
        {
          id: 'a2',
          email: 'b@y.com',
          subject: null,
          authMethod: 'oauth',
          createdAt: 0,
          updatedAt: 0
        }
      ],
      activeAccountId: 'a1',
      selectedAccountId: 'a1',
      currentAccount: { email: 'a@x.com', subject: null, authMethod: 'oauth', identityKnown: true }
    }
    const local = resolveAntigravityAccountUsages({
      hostKey: 'local',
      accountState,
      rateLimits: reading
    })
    expect(local.map((entry) => [entry.accountId, entry.active, entry.rateLimits])).toEqual([
      ['a1', true, reading],
      ['a2', false, null]
    ])
    // Another host's same account id has its own readings.
    const remote = resolveAntigravityAccountUsages({
      hostKey: 'environment:box',
      accountState,
      rateLimits: null
    })
    expect(remote[0].rateLimits).toBeNull()
    // A failed read keeps the last good one; an unread login attributes nothing.
    const failed = resolveAntigravityAccountUsages({
      hostKey: 'local',
      accountState: {
        ...accountState,
        activeAccountId: null,
        currentAccount: {
          email: null,
          subject: null,
          authMethod: 'oauth',
          identityKnown: false,
          unread: true
        }
      },
      rateLimits: limitsWithBuckets([], { status: 'error', error: 'x', updatedAt: 3000 })
    })
    expect(failed[0]).toMatchObject({ active: false, rateLimits: reading })
  })

  it('shows remote host usage from rateLimits when the account list has not loaded yet', () => {
    const remoteLimits = limitsWithBuckets([
      {
        id: 'gemini-5h',
        name: 'Gemini models · 5-Hour',
        group: 'Gemini models',
        usedPercent: 33,
        windowMinutes: 300,
        resetsAt: 400,
        resetDescription: null
      }
    ])
    const usage = resolveChatAntigravityUsage({
      accountState: null,
      rateLimits: remoteLimits,
      hostKey: 'environment:box',
      workspaceAccountId: null,
      authMethod: 'oauth'
    })
    expect(usage.name).toBe('Antigravity')
    expect(usage.email).toBeNull()
    expect(usage.currentAccountId).toBeNull()
    expect(usage.session?.usedPercent).toBe(33)
  })
})

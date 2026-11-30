import { useCallback, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import type { ProspectiveWorkspace } from '@/lib/agent-session/launch/routing/agent-launch-route-input'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseRoutableExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { saveProjectDefaultAntigravityAccount } from '@/lib/workspace-antigravity-account-local'
import { useHostAntigravityAccounts } from '@/components/native-chat/native-chat-antigravity-usage-local'
import { useRemoteProviderAccounts } from '@/components/native-chat/native-chat-remote-claude-usage'
import {
  projectDefaultAntigravityAccountId,
  type AntigravityWorkspaceAccountSettings
} from '../../../../shared/antigravity-workspace-account'
import type { AntigravityAccountState } from '../../../../shared/agent-accounts/antigravity/antigravity-account-types'
import type {
  AntigravityAccountUsage,
  ProviderRateLimits
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { ComposerAntigravityAccountFieldProps } from './ComposerAntigravityAccountField'

const NO_RATE_LIMIT_ACCOUNTS: readonly AntigravityAccountUsage[] = []

export type ComposerAntigravityAccount = {
  /** Absent when Antigravity is not selected or no repo is chosen. */
  field: ComposerAntigravityAccountFieldProps | undefined
  /** The account id the new workspace saves as its own; null follows the host selection. */
  accountId: string | null
}

export function resolveComposerAntigravityOwner(
  workspace: ProspectiveWorkspace | undefined
): RuntimeClientTarget | null {
  if (!workspace) {
    return null
  }
  if (workspace.runtimeEnvironmentId) {
    return { kind: 'environment', environmentId: workspace.runtimeEnvironmentId }
  }
  const parsed = parseRoutableExecutionHostId(workspace.executionHostId ?? LOCAL_EXECUTION_HOST_ID)
  if (!parsed || parsed.kind === 'ssh') {
    return null
  }
  return parsed.kind === 'runtime'
    ? { kind: 'environment', environmentId: parsed.environmentId }
    : { kind: 'local' }
}

export function resolveComposerAntigravityAccounts(input: {
  accountState: AntigravityAccountState | null
  rateLimitAccounts: readonly AntigravityAccountUsage[]
  rateLimits: ProviderRateLimits | null
  settings: AntigravityWorkspaceAccountSettings | null | undefined
  repoId: string | null
  onThisMachine: boolean
  picked: { repoId: string; accountId: string | null } | null
}): {
  accounts: { id: string; email: string | null }[]
  accountId: string | null
  projectDefault: string | null
  globalAccountEmail: string | null
  globalAuthMethod: string | null
} {
  const accounts =
    input.accountState && input.accountState.accounts.length > 0
      ? input.accountState.accounts.map((entry) => ({ id: entry.id, email: entry.email }))
      : input.rateLimitAccounts.map((entry) => ({ id: entry.accountId, email: entry.email }))
  const knownIds = accounts.length > 0 ? new Set(accounts.map((entry) => entry.id)) : undefined
  const projectDefault =
    input.onThisMachine && input.settings
      ? projectDefaultAntigravityAccountId(input.settings, input.repoId, knownIds)
      : null
  const validPick =
    input.picked &&
    input.picked.repoId === input.repoId &&
    (input.picked.accountId === null || !knownIds || knownIds.has(input.picked.accountId))
      ? input.picked
      : null
  const accountId =
    accounts.length > 1 ? (validPick ? validPick.accountId : projectDefault) : projectDefault
  const activeId =
    input.accountState?.activeAccountId ??
    input.accountState?.selectedAccountId ??
    input.rateLimitAccounts.find((entry) => entry.active)?.accountId ??
    input.rateLimits?.usageMetadata?.account?.id ??
    null
  const globalAccountEmail =
    accounts.find((entry) => entry.id === activeId)?.email ??
    input.accountState?.currentAccount?.email ??
    input.rateLimitAccounts.find((entry) => entry.active)?.email ??
    input.rateLimits?.usageMetadata?.account?.email ??
    null
  const globalAuthMethod = input.accountState?.currentAccount?.authMethod ?? null
  return {
    accounts,
    accountId,
    projectDefault,
    globalAccountEmail,
    globalAuthMethod
  }
}

/** Preselects the project's default Antigravity account when creating a workspace with Antigravity. */
export function useComposerAntigravityAccount(input: {
  workspace: ProspectiveWorkspace | undefined
  projectName: string
  agent: TuiAgent | null
}): ComposerAntigravityAccount {
  const settings = useAppStore((s) => s.settings)
  const repoId = input.workspace?.repoId ?? null
  const owner = useMemo(() => resolveComposerAntigravityOwner(input.workspace), [input.workspace])
  const applies = repoId !== null && input.agent === 'antigravity'
  const onThisMachine = owner?.kind === 'local'
  const remoteId = applies && owner?.kind === 'environment' ? owner.environmentId : null
  const accountState = useHostAntigravityAccounts(applies ? owner : null)
  const remoteSnapshot = useRemoteProviderAccounts(remoteId)
  const localRateLimits = useAppStore((s) =>
    applies && onThisMachine ? s.rateLimits.antigravity : null
  )
  const localRateLimitAccounts = useAppStore((s) =>
    applies && onThisMachine ? s.rateLimits.antigravityAccounts : NO_RATE_LIMIT_ACCOUNTS
  )
  const [pick, setPick] = useState<{ repoId: string; accountId: string | null } | null>(null)

  const resolved = resolveComposerAntigravityAccounts({
    accountState,
    rateLimitAccounts: remoteId
      ? (remoteSnapshot?.rateLimits?.antigravityAccounts ?? NO_RATE_LIMIT_ACCOUNTS)
      : localRateLimitAccounts,
    rateLimits: remoteId ? (remoteSnapshot?.rateLimits?.antigravity ?? null) : localRateLimits,
    settings,
    repoId,
    onThisMachine,
    picked: pick
  })

  const onValueChange = useCallback(
    (next: string | null) => {
      if (repoId) {
        setPick({ repoId, accountId: next })
      }
    },
    [repoId]
  )

  const targetDefaultId =
    resolved.accounts.length === 1 ? resolved.accounts[0].id : resolved.accountId
  const onSetProjectDefault = useCallback(() => {
    if (repoId && onThisMachine) {
      void saveProjectDefaultAntigravityAccount(repoId, targetDefaultId).catch((error: unknown) => {
        console.warn('composer: could not save the project Antigravity account', repoId, error)
      })
    }
  }, [repoId, onThisMachine, targetDefaultId])

  if (!applies) {
    return { field: undefined, accountId: null }
  }

  return {
    field: {
      accounts: resolved.accounts,
      value: resolved.accountId,
      onValueChange,
      globalAccountEmail: resolved.globalAccountEmail,
      globalAuthMethod: resolved.globalAuthMethod,
      projectName: input.projectName,
      isProjectDefault:
        resolved.accounts.length === 1
          ? resolved.projectDefault === resolved.accounts[0].id
          : resolved.accountId === resolved.projectDefault,
      onSetProjectDefault,
      canSetProjectDefault: onThisMachine
    },
    accountId: resolved.accountId
  }
}

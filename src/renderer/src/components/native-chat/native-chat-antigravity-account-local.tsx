import { useMemo, useState } from 'react'
import { Check, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useResetCountdownClock } from '@/components/status-bar/usage/useResetCountdownClock'
import { useTranslate } from '@/i18n/use-translate'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { runtimeRpcTargetForAuthorityKey } from '@/runtime/rpc/targets/runtime-client-target'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import { openAntigravitySignInSettings } from '@/components/provider-accounts/open-antigravity-sign-in-settings'
import { saveWorkspaceAntigravityAccount } from '@/lib/workspace-antigravity-account-local'
import { workspaceAntigravityAccountId } from '../../../../shared/antigravity-workspace-account'
import { formatRateLimitWindowChipLabel } from '../../../../shared/agent-usage/rate-limits/rate-limit-window-label'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { NativeChatAccountScope } from './native-chat-account-scope'
import { useNativeChatAntigravityAuth } from './antigravity-auth/native-chat-antigravity-auth'
import {
  refreshRemoteProviderAccounts,
  useRemoteProviderAccounts
} from './native-chat-remote-claude-usage'
import { UsageBar, worktreeIdForTab } from './native-chat-account-usage'
import { NativeChatStructuredPlanSwitch } from './native-chat-structured-plan-switch-local'
import {
  antigravityAccountLabel,
  antigravityHostKey,
  refreshHostAntigravityAccounts,
  resolveChatAntigravityUsage,
  setCachedHostAntigravityAccounts,
  useHostAntigravityAccounts,
  type ChatAntigravityUsage
} from './native-chat-antigravity-usage-local'

const NAME_STYLE = { color: 'var(--chat-hue-blue, var(--chat-foreground-faint))' }

type ResolvedAntigravityScope = {
  owner: RuntimeClientTarget | null
  worktreeId: string | null
  usage: ChatAntigravityUsage
}

export function useChatAntigravityUsage(
  scope: NativeChatAccountScope | null
): ResolvedAntigravityScope | null {
  const active = scope !== null && scope.agent === 'antigravity'
  const terminalTabId = active && scope.kind === 'terminal' ? scope.terminalTabId : ''
  const terminalWorktreeId = useAppStore((state) =>
    terminalTabId ? worktreeIdForTab(state.tabsByWorktree, terminalTabId) : null
  )
  const worktreeId = active
    ? scope.kind === 'structured'
      ? scope.worktreeId
      : terminalWorktreeId
    : null
  const terminalOwnerKey = useAppStore((state) => {
    if (!active || scope.kind !== 'terminal') {
      return ''
    }
    const target = runtimeRpcTargetForAuthorityKey(getExecutionHostIdForWorktree(state, worktreeId))
    return target === null ? '' : target.kind === 'environment' ? target.environmentId : 'local'
  })
  const ownerKey = !active
    ? ''
    : scope.kind === 'structured'
      ? scope.target.kind === 'environment'
        ? scope.target.environmentId
        : 'local'
      : terminalOwnerKey
  const owner = useMemo<RuntimeClientTarget | null>(() => {
    if (!ownerKey) {
      return null
    }
    return ownerKey === 'local'
      ? { kind: 'local' }
      : { kind: 'environment', environmentId: ownerKey }
  }, [ownerKey])
  const remoteId = owner?.kind === 'environment' ? owner.environmentId : null
  const remoteSnapshot = useRemoteProviderAccounts(remoteId)
  const accountState = useHostAntigravityAccounts(owner)
  const localRateLimits = useAppStore((state) =>
    ownerKey === 'local' ? state.rateLimits.antigravity : null
  )
  const workspaceAccountId = useAppStore((state) =>
    ownerKey === 'local' && state.settings
      ? workspaceAntigravityAccountId(state.settings, worktreeId)
      : null
  )
  const auth = useNativeChatAntigravityAuth()

  if (!active) {
    return null
  }
  const rateLimits = remoteId ? (remoteSnapshot?.rateLimits?.antigravity ?? null) : localRateLimits
  const usage = resolveChatAntigravityUsage({
    accountState,
    rateLimits,
    hostKey: antigravityHostKey(owner),
    workspaceAccountId,
    authMethod: auth?.detection?.method ?? null
  })
  return { owner, worktreeId, usage }
}

/** Antigravity subscription and Gemini 5h/weekly meters on the quiet line under the message box. */
export function AntigravityAccountUsageChip({
  scope
}: {
  scope: NativeChatAccountScope
}): React.JSX.Element | null {
  const t = useTranslate()
  const resolved = useChatAntigravityUsage(scope)
  const [switching, setSwitching] = useState(false)
  const session = resolved?.usage.session ?? null
  const weekly = resolved?.usage.weekly ?? null
  const now = useResetCountdownClock([session?.resetsAt, weekly?.resetsAt])
  if (!resolved) {
    return null
  }
  const { owner, worktreeId, usage } = resolved
  const sessionLabel = t('components.native-chat.account.sessionShort', '5h')
  const weekLabel = t('components.native-chat.account.week', 'wk')
  const detail = [
    usage.email
      ? t('components.native-chat.account.antigravityDetail', 'Antigravity account {{email}}', {
          email: usage.email
        })
      : t('components.native-chat.account.antigravityDetailMethod', 'Antigravity ({{name}})', {
          name: usage.name
        }),
    session
      ? t(
          'components.native-chat.account.antigravityGeminiSession',
          'Gemini (5 h): {{used}}% used, resets in {{reset}}',
          {
            used: Math.round(session.usedPercent),
            reset: formatRateLimitWindowChipLabel(session, now)
          }
        )
      : null,
    weekly
      ? t(
          'components.native-chat.account.antigravityGeminiWeekly',
          'Gemini weekly: {{used}}% used, resets in {{reset}}',
          {
            used: Math.round(weekly.usedPercent),
            reset: formatRateLimitWindowChipLabel(weekly, now)
          }
        )
      : null,
    !session && !weekly ? t('components.native-chat.account.noUsage', 'Usage not loaded yet') : null
  ].filter((line): line is string => line !== null)

  const handleSelectAccount = async (accountId: string, email: string | null): Promise<void> => {
    if (!owner || switching) {
      return
    }
    setSwitching(true)
    try {
      const next = await callAntigravityAccounts(
        owner,
        { runtime: 'host', wslDistro: null },
        'Select',
        accountId
      )
      setCachedHostAntigravityAccounts(owner, next)
      if (worktreeId && owner.kind === 'local') {
        await saveWorkspaceAntigravityAccount(worktreeId, accountId)
      }
      if (owner.kind === 'local') {
        void useAppStore.getState().refreshRateLimits()
      }
      toast.success(
        t(
          'components.native-chat.account.antigravitySwitched',
          'Switched Antigravity to {{name}}',
          {
            name: antigravityAccountLabel(email)
          }
        )
      )
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t(
              'components.native-chat.account.antigravitySwitchFailed',
              'Could not switch Antigravity account.'
            )
      )
    } finally {
      setSwitching(false)
    }
  }

  return (
    <span
      data-native-chat-account-usage=""
      className="flex items-center gap-2.5 whitespace-nowrap text-2xs tabular-nums text-chat-foreground-faint"
    >
      {scope.kind === 'structured' ? (
        <NativeChatStructuredPlanSwitch
          scope={scope}
          name={usage.name}
          antigravityAuthMethod={usage.authMethod}
          onOpenRefresh={() => {
            if (owner?.kind === 'local' && !session && !weekly) {
              void useAppStore.getState().refreshRateLimits()
            }
          }}
        />
      ) : (
        <DropdownMenu
          modal={false}
          onOpenChange={(open) => {
            if (open && owner) {
              void refreshHostAntigravityAccounts(owner, true)
              if (owner.kind === 'environment') {
                void refreshRemoteProviderAccounts(owner.environmentId, !session && !weekly)
              } else if (!session && !weekly) {
                void useAppStore.getState().refreshRateLimits()
              }
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={switching}
              className="cursor-pointer rounded font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
              style={NAME_STYLE}
              aria-label={t(
                'components.native-chat.account.antigravitySwitchLabel',
                'Antigravity account {{name}}: manage or switch',
                { name: usage.name }
              )}
            >
              {usage.name}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-56">
            <DropdownMenuLabel>
              {usage.accounts.length > 1
                ? t('components.native-chat.account.switchTitle', 'Run this chat on')
                : t('components.native-chat.account.antigravityMenuTitle', 'Antigravity account')}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {usage.accounts.length > 1 ? (
              usage.accounts.map((account) => {
                const current = account.id === usage.currentAccountId
                const shortName = antigravityAccountLabel(account.email, account.authMethod)
                return (
                  <DropdownMenuItem
                    key={account.id}
                    disabled={switching || current}
                    onSelect={() => void handleSelectAccount(account.id, account.email)}
                  >
                    <Check className={current ? 'size-3.5' : 'size-3.5 opacity-0'} />
                    <span className="font-medium">{shortName}</span>
                    <span className="ml-auto truncate pl-3 text-muted-foreground">
                      {account.email ??
                        t(
                          'auto.components.status.bar.antigravity.unknownAccount',
                          'Google account'
                        )}
                    </span>
                  </DropdownMenuItem>
                )
              })
            ) : (
              <DropdownMenuItem disabled>
                <Check className="size-3.5" />
                <span className="font-medium">{usage.name}</span>
                {usage.email ? (
                  <span className="ml-auto truncate pl-3 text-muted-foreground">{usage.email}</span>
                ) : null}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openAntigravitySignInSettings(owner ?? undefined)}>
              <Settings2 className="size-3.5" />
              {t('auto.components.status.bar.StatusBar.75ded02687', 'Manage Accounts…')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {session || weekly ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="flex items-center gap-2.5">
              {session ? <UsageBar label={sessionLabel} window={session} now={now} /> : null}
              {weekly ? <UsageBar label={weekLabel} window={weekly} now={now} /> : null}
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4} className="whitespace-pre-line">
            {detail.join('\n')}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  )
}

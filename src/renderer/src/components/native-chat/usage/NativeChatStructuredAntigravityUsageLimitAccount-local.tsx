import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Check } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { ProviderAccountChatButton } from '@/components/status-bar/accounts/ProviderAccountChatButton'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { runtimeRpcTargetForAuthorityKey } from '@/runtime/rpc/targets/runtime-client-target'
import { saveWorkspaceAntigravityAccount } from '@/lib/workspace-antigravity-account-local'
import { workspaceAntigravityAccountId } from '../../../../../shared/antigravity-workspace-account'
import type { AntigravityAccountUsage } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useNativeChatAccountScope } from '../native-chat-account-scope'
import { AccountSwitchMenu } from '../native-chat-account-switch'
import { worktreeIdForTab } from '../native-chat-account-usage'
import {
  antigravityAccountLabel,
  resolveChatAntigravityUsage,
  setCachedHostAntigravityAccounts,
  useHostAntigravityAccounts
} from '../native-chat-antigravity-usage-local'
import type { NativeChatOrcaStopView } from '../messages/notices/native-chat-orca-stop-context'

const NO_RATE_LIMIT_ACCOUNTS: readonly AntigravityAccountUsage[] = []

/**
 * Usage-limit row account switch for structured Antigravity chats on hosts with >1 saved account.
 * Returns null when 0-1 accounts exist so Antigravity auth-method recovery remains undisturbed.
 */
export function useStructuredAntigravityUsageLimitAccount(
  offered: boolean,
  view: NativeChatOrcaStopView
): React.JSX.Element | null {
  const t = useTranslate()
  const scope = useNativeChatAccountScope()
  const chat =
    offered && scope?.kind === 'structured' && scope.agent === 'antigravity' ? scope : null
  const accountState = useHostAntigravityAccounts(chat ? chat.target : null)
  const localRateLimits = useAppStore((s) =>
    chat?.target.kind === 'local' ? s.rateLimits.antigravity : null
  )
  const localRateLimitAccounts = useAppStore((s) =>
    chat?.target.kind === 'local' ? s.rateLimits.antigravityAccounts : NO_RATE_LIMIT_ACCOUNTS
  )
  const workspaceAccountId = useAppStore((s) =>
    chat?.target.kind === 'local' && s.settings
      ? workspaceAntigravityAccountId(s.settings, chat.worktreeId)
      : null
  )
  const [moving, setMoving] = useState(false)
  const latest = useRef<NativeChatOrcaStopView | null>(view)
  useLayoutEffect(() => {
    latest.current = view
    return () => {
      latest.current = null
    }
  }, [view])

  if (!chat) {
    return null
  }
  const usage = resolveChatAntigravityUsage({
    accountState,
    rateLimits: localRateLimits,
    rateLimitAccounts: localRateLimitAccounts,
    workspaceAccountId
  })
  if (usage.accounts.length < 2) {
    return null
  }

  const moveAndContinue = async (accountId: string, email: string | null): Promise<void> => {
    const cut = view.usageLimitTurnItemId
    const name = antigravityAccountLabel(email)
    setMoving(true)
    try {
      const next = await callAntigravityAccounts(
        chat.target,
        { runtime: 'host', wslDistro: null },
        'Select',
        accountId
      )
      setCachedHostAntigravityAccounts(chat.target, next)
      if (chat.worktreeId && chat.target.kind === 'local') {
        await saveWorkspaceAntigravityAccount(chat.worktreeId, accountId)
      }
      if (chat.target.kind === 'local') {
        void useAppStore.getState().refreshRateLimits()
      }
      toast.success(
        t(
          'components.native-chat.account.antigravitySwitched',
          'Switched Antigravity to {{name}}',
          {
            name
          }
        )
      )
      if (cut !== null && latest.current?.usageLimitTurnItemId === cut) {
        latest.current.continueUsageLimit()
      }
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
      setMoving(false)
    }
  }

  const choices = usage.accounts.map((account) => {
    const current = account.id === usage.currentAccountId
    return {
      key: account.id,
      name: antigravityAccountLabel(account.email, account.authMethod),
      email:
        account.email ??
        t('auto.components.status.bar.antigravity.unknownAccount', 'Google account'),
      current,
      disabled: moving || current,
      onSelect: () => {
        void moveAndContinue(account.id, account.email)
      }
    }
  })

  if (!choices.some(({ disabled }) => !disabled)) {
    return null
  }

  return (
    <AccountSwitchMenu
      name=""
      title={t('components.native-chat.usageLimitActions.continueOn', 'Continue this chat on')}
      trigger={
        <ProviderAccountChatButton
          provider="antigravity"
          target={chat.target}
          disabled={moving}
          busy={moving}
        />
      }
      choices={choices}
    />
  )
}

/** Usage-limit row account switch for terminal-backed Antigravity chats on hosts with >1 saved account. */
export function NativeChatTerminalAntigravityUsageLimitAccountMenu({
  terminalTabId,
  onSwitched
}: {
  terminalTabId: string
  onSwitched: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const [moving, setMoving] = useState(false)
  const worktreeId = useAppStore((s) => worktreeIdForTab(s.tabsByWorktree, terminalTabId))
  const ownerKey = useAppStore((s) => {
    const target = runtimeRpcTargetForAuthorityKey(getExecutionHostIdForWorktree(s, worktreeId))
    return target === null ? '' : target.kind === 'environment' ? target.environmentId : 'local'
  })
  const owner = useMemo<RuntimeClientTarget | null>(() => {
    if (!ownerKey) {
      return null
    }
    return ownerKey === 'local'
      ? { kind: 'local' }
      : { kind: 'environment', environmentId: ownerKey }
  }, [ownerKey])
  const accountState = useHostAntigravityAccounts(owner)
  const localRateLimits = useAppStore((s) =>
    ownerKey === 'local' ? s.rateLimits.antigravity : null
  )
  const localRateLimitAccounts = useAppStore((s) =>
    ownerKey === 'local' ? s.rateLimits.antigravityAccounts : NO_RATE_LIMIT_ACCOUNTS
  )
  const workspaceAccountId = useAppStore((s) =>
    ownerKey === 'local' && s.settings
      ? workspaceAntigravityAccountId(s.settings, worktreeId)
      : null
  )
  if (!owner) {
    return null
  }
  const usage = resolveChatAntigravityUsage({
    accountState,
    rateLimits: localRateLimits,
    rateLimitAccounts: localRateLimitAccounts,
    workspaceAccountId
  })
  if (usage.accounts.length < 2) {
    return null
  }
  const handleSwitch = async (accountId: string, email: string | null): Promise<void> => {
    setMoving(true)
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
      onSwitched()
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
      setMoving(false)
    }
  }
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="xs" className="w-full" disabled={moving}>
          <ArrowLeftRight />
          <span className="truncate">
            {t('components.native-chat.usageLimitActions.switchAccount', 'Switch Account')}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="min-w-56">
        <DropdownMenuLabel>
          {t('components.native-chat.usageLimitActions.continueOn', 'Continue this chat on')}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {usage.accounts.map((account) => {
          const current = account.id === usage.currentAccountId
          return (
            <DropdownMenuItem
              key={account.id}
              disabled={moving || current}
              onSelect={() => void handleSwitch(account.id, account.email)}
            >
              <Check className={current ? 'size-3.5' : 'size-3.5 opacity-0'} />
              <span className="font-medium">
                {antigravityAccountLabel(account.email, account.authMethod)}
              </span>
              <span className="ml-auto truncate pl-3 text-muted-foreground">
                {account.email ??
                  t('auto.components.status.bar.antigravity.unknownAccount', 'Google account')}
              </span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

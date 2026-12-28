import { useMemo, useState } from 'react'
import { Check, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { openAntigravitySignInSettings } from '@/components/provider-accounts/open-antigravity-sign-in-settings'
import { translate } from '@/i18n/i18n'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { saveWorkspaceAntigravityAccount } from '@/lib/workspace-antigravity-account-local'
import { saveWorkspaceClaudeAccount } from '@/lib/workspace-claude-account'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import { useAppStore } from '@/store'
import { isTuiAgentEnabled } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import { isHostClaudeAccount } from '../../../../shared/claude-workspace-account'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  clearNativeChatComposerDraftIfUnchanged,
  readNativeChatComposerDraft
} from '../../store/native-chat/drafts/native-chat-composer-draft-store'
import { structuredAgentSessionDraftScopeKey } from '../../store/native-chat/drafts/native-chat-draft-scope'
import {
  useNativeChatStructuredEmpty,
  type NativeChatStructuredAccountScope
} from './native-chat-account-scope'
import { accountShortName } from './native-chat-account-usage'
import {
  antigravityAccountLabel,
  antigravityHostKey,
  refreshHostAntigravityAccounts,
  resolveChatAntigravityUsage,
  setCachedHostAntigravityAccounts,
  useHostAntigravityAccounts
} from './native-chat-antigravity-usage-local'
import {
  refreshRemoteProviderAccounts,
  useRemoteProviderAccounts
} from './native-chat-remote-claude-usage'
import {
  moveStructuredClaudeAccount,
  toastStructuredClaudeMove
} from './native-chat-structured-claude-account'
import type { StructuredClaudeUsage } from './native-chat-structured-claude-usage'
import {
  buildStructuredClaudePlanOptions,
  type StructuredClaudePlanOption
} from './native-chat-structured-plan-options-local'

const NAME_STYLE = { color: 'var(--chat-hue-blue, var(--chat-foreground-faint))' }

function launchStructuredAgentSwitch(args: {
  scope: NativeChatStructuredAccountScope
  targetAgent: 'claude' | 'antigravity'
  replaceEmpty: boolean
}): boolean {
  const { scope, targetAgent, replaceEmpty } = args
  if (!scope.worktreeId) {
    return false
  }
  const draftKey = structuredAgentSessionDraftScopeKey(scope.sessionId)
  const draft = readNativeChatComposerDraft(draftKey)
  const prompt = draft.text.trim().length > 0 ? draft.text : undefined
  const outcome = launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    agent: targetAgent,
    worktreeId: scope.worktreeId,
    ...(scope.groupId ? { groupId: scope.groupId } : {}),
    requestedSurface: 'chat',
    ...(prompt ? { prompt, promptDelivery: 'draft' as const } : {}),
    launchSource: 'native_chat'
  })
  if (!outcome || 'refused' in outcome) {
    return false
  }
  if (replaceEmpty) {
    clearNativeChatComposerDraftIfUnchanged(draftKey, draft)
    useAppStore.getState().closeUnifiedTab(scope.tabId)
  }
  return true
}

/**
 * Unified plan & agent switcher under the chat input for structured chats:
 * lets Paweł see and switch between Claude plans and Antigravity in one dropdown.
 */
export function NativeChatStructuredPlanSwitch({
  scope,
  name,
  currentClaudeAccountId = null,
  structuredClaudeUsage,
  antigravityAuthMethod = null,
  onOpenRefresh
}: {
  scope: NativeChatStructuredAccountScope
  name: string
  currentClaudeAccountId?: string | null
  structuredClaudeUsage?: StructuredClaudeUsage
  antigravityAuthMethod?: string | null
  onOpenRefresh?: () => void
}): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const isClaude = scope.agent === 'claude'
  const isAntigravity = scope.agent === 'antigravity'
  const isEmptyChat = useNativeChatStructuredEmpty()
  const remoteId = scope.target.kind === 'environment' ? scope.target.environmentId : null
  const isRemote = remoteId !== null
  const settings = useAppStore((state) => state.settings)
  const localRateLimits = useAppStore((state) => (!isRemote ? state.rateLimits.antigravity : null))
  const remoteSnapshot = useRemoteProviderAccounts(remoteId)
  const antigravityState = useHostAntigravityAccounts(scope.target)

  const canSwitchAgent = Boolean(scope.worktreeId && !scope.botName)
  const claudeEnabled =
    isClaude || (canSwitchAgent && isTuiAgentEnabled('claude', settings?.disabledTuiAgents))
  const antigravityEnabled =
    isAntigravity ||
    (canSwitchAgent && isTuiAgentEnabled('antigravity', settings?.disabledTuiAgents))

  const localClaudeAccounts = useMemo(
    () =>
      (settings?.claudeManagedAccounts ?? []).filter((account) =>
        isHostClaudeAccount(settings ?? {}, account.id)
      ),
    [settings]
  )

  const claudeOptions = useMemo(
    () =>
      claudeEnabled
        ? buildStructuredClaudePlanOptions({
            isClaude,
            currentAccountId:
              structuredClaudeUsage?.shown.accountId ?? currentClaudeAccountId ?? null,
            structuredUsage: structuredClaudeUsage,
            localAccounts: localClaudeAccounts,
            remoteAccounts: remoteSnapshot?.claude.accounts ?? [],
            remoteSystemEmail:
              remoteSnapshot?.claude.systemDefaultEmail ??
              remoteSnapshot?.claude.systemLoginEmail ??
              null,
            isRemote
          })
        : [],
    [
      claudeEnabled,
      currentClaudeAccountId,
      isClaude,
      isRemote,
      localClaudeAccounts,
      remoteSnapshot,
      structuredClaudeUsage
    ]
  )

  const antigravityUsage = useMemo(
    () =>
      resolveChatAntigravityUsage({
        accountState: antigravityState,
        rateLimits: isRemote ? (remoteSnapshot?.rateLimits?.antigravity ?? null) : localRateLimits,
        hostKey: antigravityHostKey(scope.target),
        workspaceAccountId: null,
        authMethod: antigravityAuthMethod
      }),
    [
      antigravityAuthMethod,
      antigravityState,
      isRemote,
      localRateLimits,
      remoteSnapshot,
      scope.target
    ]
  )

  const movingTo =
    isClaude && structuredClaudeUsage?.movingTo?.email
      ? accountShortName(structuredClaudeUsage.movingTo.email)
      : null
  const shown = movingTo ? `${name} \u2192 ${movingTo}` : name

  const handleSelectClaude = async (option: StructuredClaudePlanOption): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      if (isClaude) {
        if (structuredClaudeUsage && option.accountId) {
          const result = await moveStructuredClaudeAccount(scope, option.accountId, option.name)
          if (result) {
            toastStructuredClaudeMove(result.outcome, option.name)
          }
          return
        }
        if (!isRemote && scope.worktreeId && option.accountId) {
          await saveWorkspaceClaudeAccount(scope.worktreeId, option.accountId)
          toast.success(
            translate('components.native-chat.account.switching', 'Moving this chat to {{name}}', {
              name: option.name
            })
          )
        }
        return
      }
      if (!isRemote && scope.worktreeId && option.accountId) {
        await saveWorkspaceClaudeAccount(scope.worktreeId, option.accountId)
      }
      launchStructuredAgentSwitch({ scope, targetAgent: 'claude', replaceEmpty: isEmptyChat })
    } finally {
      setBusy(false)
    }
  }

  const handleSelectAntigravity = async (
    accountId: string | null,
    email: string | null
  ): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      if (accountId && accountId !== antigravityUsage.currentAccountId) {
        try {
          const next = await callAntigravityAccounts(
            scope.target,
            { runtime: 'host', wslDistro: null },
            'Select',
            accountId
          )
          setCachedHostAntigravityAccounts(scope.target, next)
          if (scope.worktreeId && !isRemote) {
            await saveWorkspaceAntigravityAccount(scope.worktreeId, accountId)
          }
          if (!isRemote) {
            void useAppStore.getState().refreshRateLimits()
          }
        } catch (error) {
          toast.error(
            error instanceof Error && error.message
              ? error.message
              : translate(
                  'components.native-chat.account.antigravitySwitchFailed',
                  'Could not switch Antigravity account.'
                )
          )
          return
        }
      }
      if (isAntigravity) {
        toast.success(
          translate(
            'components.native-chat.account.antigravitySwitched',
            'Switched Antigravity to {{name}}',
            { name: antigravityAccountLabel(email) }
          )
        )
        return
      }
      launchStructuredAgentSwitch({ scope, targetAgent: 'antigravity', replaceEmpty: isEmptyChat })
    } finally {
      setBusy(false)
    }
  }

  const totalActionable =
    claudeOptions.length + (antigravityEnabled ? Math.max(1, antigravityUsage.accounts.length) : 0)

  if (totalActionable < 2 && !isAntigravity) {
    return (
      <span className="inline-flex items-center gap-1 font-medium" style={NAME_STYLE}>
        <AgentTypeIcon agentType={isAntigravity ? 'antigravity' : 'claude'} size={12} />
        <span>{shown}</span>
      </span>
    )
  }

  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (!open) {
          return
        }
        onOpenRefresh?.()
        void refreshHostAntigravityAccounts(scope.target, true)
        if (remoteId) {
          void refreshRemoteProviderAccounts(remoteId, false)
        }
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          className="inline-flex cursor-pointer items-center gap-1 rounded font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
          style={NAME_STYLE}
          aria-label={translate(
            'components.native-chat.account.switchPlanLabel',
            'Agent plan {{name}}: switch',
            { name: shown }
          )}
        >
          <AgentTypeIcon agentType={isAntigravity ? 'antigravity' : 'claude'} size={12} />
          <span>{shown}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="min-w-60">
        {claudeOptions.length > 0 ? (
          <>
            <DropdownMenuLabel className="flex items-center gap-1.5">
              <AgentTypeIcon agentType="claude" size={12} />
              <span>Claude</span>
            </DropdownMenuLabel>
            {claudeOptions.map((option) => (
              <DropdownMenuItem
                key={option.key}
                disabled={busy || option.disabled}
                onSelect={() => void handleSelectClaude(option)}
              >
                <Check className={option.current ? 'size-3.5' : 'size-3.5 opacity-0'} />
                <span className="font-medium">{option.name}</span>
                {option.why || option.email ? (
                  <span className="ml-auto truncate pl-3 text-muted-foreground">
                    {option.why ?? option.email}
                  </span>
                ) : null}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {claudeOptions.length > 0 && antigravityEnabled ? <DropdownMenuSeparator /> : null}
        {antigravityEnabled ? (
          <>
            <DropdownMenuLabel className="flex items-center gap-1.5">
              <AgentTypeIcon agentType="antigravity" size={12} />
              <span>Antigravity</span>
            </DropdownMenuLabel>
            {antigravityUsage.accounts.length > 0 ? (
              antigravityUsage.accounts.map((account) => {
                const current = isAntigravity && account.id === antigravityUsage.currentAccountId
                const shortName = antigravityAccountLabel(account.email, account.authMethod)
                return (
                  <DropdownMenuItem
                    key={account.id}
                    disabled={busy || current}
                    onSelect={() => void handleSelectAntigravity(account.id, account.email)}
                  >
                    <Check className={current ? 'size-3.5' : 'size-3.5 opacity-0'} />
                    <span className="font-medium">{shortName}</span>
                    <span className="ml-auto truncate pl-3 text-muted-foreground">
                      {account.email ??
                        translate(
                          'auto.components.status.bar.antigravity.unknownAccount',
                          'Google account'
                        )}
                    </span>
                  </DropdownMenuItem>
                )
              })
            ) : (
              <DropdownMenuItem
                disabled={busy || isAntigravity}
                onSelect={() => void handleSelectAntigravity(null, antigravityUsage.email)}
              >
                <Check className={isAntigravity ? 'size-3.5' : 'size-3.5 opacity-0'} />
                <span className="font-medium">{antigravityUsage.name}</span>
                {antigravityUsage.email ? (
                  <span className="ml-auto truncate pl-3 text-muted-foreground">
                    {antigravityUsage.email}
                  </span>
                ) : null}
              </DropdownMenuItem>
            )}
          </>
        ) : null}
        {isAntigravity ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openAntigravitySignInSettings(scope.target)}>
              <Settings2 className="size-3.5" />
              {translate('auto.components.status.bar.StatusBar.75ded02687', 'Manage Accounts…')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

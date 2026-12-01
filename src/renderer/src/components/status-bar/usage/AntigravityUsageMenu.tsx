import React, { useState } from 'react'
import { toast } from 'sonner'
import { Power } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import {
  antigravityHostKey,
  resolveAntigravityAccountUsages,
  setCachedHostAntigravityAccounts,
  useHostAntigravityAccounts,
  type AntigravityAccountUsage
} from '@/components/native-chat/native-chat-antigravity-usage-local'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { AccountSwitchList } from '../accounts/AccountSwitchList'
import { AccountSwitchRowItem } from '../accounts/AccountSwitchRowItem'
import { InlineUsageBars } from './InlineProviderUsage'
import { ProviderDetailsMenu } from './ProviderDetailsMenu'
import { formatTimeAgo } from './provider-usage-panel'

/** Antigravity details submenu with a quiet risk note and a one-click off switch. Local build: with
 *  saved accounts it also lists each one's last reading (taken while it was agy's login) and switches
 *  to it on click; agy is never switched just to read one. */
export function AntigravityUsageMenu({
  antigravity,
  triggerContent,
  onManageAccounts,
  owner,
  onAccountSwitched,
  onDisable
}: {
  antigravity: ProviderRateLimits
  triggerContent: React.ReactNode
  onManageAccounts: () => void
  owner?: AccountOwner | null
  onAccountSwitched?: () => void
  onDisable?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null)
  // Why: the host's saved-account list is per host, not per WSL distro, so a distro shows none.
  const accountOwner = owner && owner.wslHostDistro === null ? owner.target : null
  const accountState = useHostAntigravityAccounts(accountOwner)
  const accounts = accountOwner
    ? resolveAntigravityAccountUsages({
        hostKey: antigravityHostKey(accountOwner),
        accountState,
        rateLimits: antigravity
      })
    : []
  const ariaLabel = t(
    'auto.components.status.bar.UsageRosterPanel.openDetails',
    'Open usage details'
  )
  const handleSelectAccount = async (entry: AntigravityAccountUsage): Promise<void> => {
    if (entry.active || switchingAccountId !== null) {
      return
    }
    if (!owner) {
      onManageAccounts()
      return
    }
    setSwitchingAccountId(entry.accountId)
    try {
      const next = await callAntigravityAccounts(
        owner.target,
        {
          runtime: owner.wslHostDistro ? 'wsl' : 'host',
          wslDistro: owner.wslHostDistro
        },
        'Select',
        entry.accountId
      )
      if (owner.wslHostDistro === null) {
        setCachedHostAntigravityAccounts(owner.target, next)
      }
      onAccountSwitched?.()
      toast.success(
        t(
          'auto.components.status.bar.antigravity.switched',
          'Switched Antigravity to {{account}}',
          {
            account:
              entry.email ??
              t('auto.components.status.bar.antigravity.unknownAccount', 'Google account')
          }
        )
      )
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t(
              'auto.components.status.bar.antigravity.switchFailed',
              'Could not switch Antigravity account.'
            )
      )
    } finally {
      setSwitchingAccountId(null)
    }
  }
  const hasAccounts = accounts.length > 0
  const account = accounts.find((entry) => entry.active)
  return (
    <ProviderDetailsMenu
      provider={antigravity}
      asSubmenu
      triggerContent={triggerContent}
      ariaLabel={ariaLabel}
      {...(hasAccounts
        ? {
            variant: 'account' as const,
            accountLabel: account
              ? (account.email ??
                t('auto.components.status.bar.antigravity.unknownAccount', 'Google account'))
              : undefined
          }
        : {})}
    >
      {hasAccounts ? (
        <AccountSwitchList
          heading={t(
            'auto.components.status.bar.antigravity.accounts',
            'Saved Antigravity Accounts'
          )}
        >
          {accounts.map((entry) => (
            <AccountSwitchRowItem
              key={entry.accountId}
              label={
                entry.email ??
                t('auto.components.status.bar.antigravity.unknownAccount', 'Google account')
              }
              detail={
                entry.rateLimits
                  ? t('auto.components.status.bar.antigravity.readAgo', 'Read {{time}}', {
                      time: formatTimeAgo(entry.rateLimits.updatedAt, t)
                    })
                  : t(
                      'auto.components.status.bar.antigravity.notRead',
                      'Usage unknown: not read yet'
                    )
              }
              active={entry.active}
              disabled={switchingAccountId !== null || (Boolean(owner) && entry.active)}
              onSelect={() => void handleSelectAccount(entry)}
            >
              {entry.rateLimits ? (
                <InlineUsageBars limits={entry.rateLimits} isFetching={false} />
              ) : null}
            </AccountSwitchRowItem>
          ))}
        </AccountSwitchList>
      ) : null}
      <p className="px-2 py-1 text-[11.5px] leading-snug text-muted-foreground">
        {t(
          'antigravity.usage.submenuNote',
          'Not officially supported. Enabled at your discretion.'
        )}
      </p>
      <DropdownMenuSeparator />
      {onDisable ? (
        <DropdownMenuItem onSelect={onDisable}>
          <Power className="size-3.5 text-muted-foreground" />
          {t('antigravity.usage.turnOff', 'Turn off usage')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem onSelect={onManageAccounts}>
        {t('auto.components.status.bar.StatusBar.75ded02687', 'Manage Accounts…')}
      </DropdownMenuItem>
    </ProviderDetailsMenu>
  )
}

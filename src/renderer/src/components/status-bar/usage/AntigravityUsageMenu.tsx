import React, { useState } from 'react'
import { toast } from 'sonner'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import { setCachedHostAntigravityAccounts } from '@/components/native-chat/native-chat-antigravity-usage-local'
import type {
  AntigravityAccountUsage,
  ProviderRateLimits
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { AccountSwitchList } from '../accounts/AccountSwitchList'
import { AccountSwitchRowItem } from '../accounts/AccountSwitchRowItem'
import { InlineUsageBars } from './InlineProviderUsage'
import { ProviderDetailsMenu } from './ProviderDetailsMenu'
import { formatTimeAgo } from './provider-usage-panel'

/** Antigravity details plus each saved account's last verified reading; agy is never switched to read one. */
export function AntigravityUsageMenu({
  antigravity,
  accounts,
  triggerContent,
  onManageAccounts,
  owner,
  onAccountSwitched
}: {
  antigravity: ProviderRateLimits
  accounts: readonly AntigravityAccountUsage[]
  triggerContent: React.ReactNode
  onManageAccounts: () => void
  owner?: AccountOwner | null
  onAccountSwitched?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null)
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
  if (accounts.length === 0) {
    return (
      <ProviderDetailsMenu
        provider={antigravity}
        asSubmenu
        triggerContent={triggerContent}
        ariaLabel={ariaLabel}
      />
    )
  }
  const account = antigravity.usageMetadata?.account
  return (
    <ProviderDetailsMenu
      provider={antigravity}
      asSubmenu
      triggerContent={triggerContent}
      ariaLabel={ariaLabel}
      variant="account"
      accountLabel={
        account
          ? (account.email ??
            t('auto.components.status.bar.antigravity.unknownAccount', 'Google account'))
          : undefined
      }
    >
      <AccountSwitchList
        showResetColumn
        heading={t('auto.components.status.bar.antigravity.accounts', 'Saved Antigravity Accounts')}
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
                : t('auto.components.status.bar.antigravity.notRead', 'Usage unknown: not read yet')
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
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onManageAccounts}>
        {t('auto.components.status.bar.StatusBar.75ded02687', 'Manage Accounts…')}
      </DropdownMenuItem>
    </ProviderDetailsMenu>
  )
}

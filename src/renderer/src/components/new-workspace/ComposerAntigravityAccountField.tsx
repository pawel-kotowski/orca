import React from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { antigravityAccountLabel } from '@/components/native-chat/native-chat-antigravity-usage-local'

/** Select needs a non-empty value; this one means "follow the host's active account". */
const FOLLOW_GLOBAL = '__follow-global__'

export type ComposerAntigravityAccountFieldProps = {
  accounts: readonly { id: string; email: string | null }[]
  /** null follows the host's currently selected Antigravity account. */
  value: string | null
  onValueChange: (accountId: string | null) => void
  /** Email of the host's active Antigravity account, if known. */
  globalAccountEmail: string | null
  /** Auth method reported by the host when no email is known. */
  globalAuthMethod?: string | null
  projectName: string
  isProjectDefault: boolean
  onSetProjectDefault: () => void
  /** Only local projects persist a per-project default in this app's settings. */
  canSetProjectDefault?: boolean
}

export function formatAntigravityAccountOption(
  email: string | null | undefined,
  authMethod?: string | null
): string {
  const trimmed = email?.trim()
  if (trimmed) {
    return `${antigravityAccountLabel(trimmed, authMethod)} (${trimmed})`
  }
  return antigravityAccountLabel(null, authMethod)
}

export function ComposerAntigravityAccountField({
  accounts,
  value,
  onValueChange,
  globalAccountEmail,
  globalAuthMethod = null,
  projectName,
  isProjectDefault,
  onSetProjectDefault,
  canSetProjectDefault = true
}: ComposerAntigravityAccountFieldProps): React.JSX.Element {
  const t = useTranslate()
  const showDefaultControl = canSetProjectDefault && projectName.length > 0 && accounts.length >= 1
  const hostSummary = formatAntigravityAccountOption(globalAccountEmail, globalAuthMethod)
  const followLabel = t(
    'components.newWorkspace.antigravityAccountFollowHost',
    'Host account ({{value0}})',
    { value0: hostSummary }
  )

  return (
    <div className="min-w-0 space-y-1" data-testid="composer-antigravity-account">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-muted-foreground">
          {t('components.newWorkspace.antigravityAccount', 'Antigravity account')}
        </label>
        {showDefaultControl ? (
          isProjectDefault ? (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Check className="size-3" />
              {t('components.newWorkspace.claudeAccountIsDefault', 'Default for {{value0}}', {
                value0: projectName
              })}
            </span>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onSetProjectDefault}
              tabIndex={-1}
              className="h-5 px-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              {t('components.newWorkspace.claudeAccountSetDefault', 'Make default for {{value0}}', {
                value0: projectName
              })}
            </Button>
          )
        ) : null}
      </div>
      {accounts.length > 1 ? (
        <Select
          value={value ?? FOLLOW_GLOBAL}
          onValueChange={(next) => onValueChange(next === FOLLOW_GLOBAL ? null : next)}
        >
          <SelectTrigger
            className="h-9 w-full min-w-0 text-sm"
            aria-label={t('components.newWorkspace.antigravityAccount', 'Antigravity account')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={FOLLOW_GLOBAL}>{followLabel}</SelectItem>
            {accounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {formatAntigravityAccountOption(account.email)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <div
          data-testid="composer-antigravity-account-summary"
          className="flex h-9 w-full min-w-0 items-center rounded-md border border-input bg-muted/30 px-3 text-sm text-muted-foreground"
        >
          <span className="truncate">
            {accounts.length === 1
              ? formatAntigravityAccountOption(accounts[0].email, globalAuthMethod)
              : followLabel}
          </span>
        </div>
      )}
    </div>
  )
}

import { accountShortName } from './native-chat-account-usage'
import type { StructuredClaudeUsage } from './native-chat-structured-claude-usage'
import { structuredSwitchChoices } from './native-chat-account-switch'

export type StructuredClaudePlanOption = {
  key: string
  accountId: string | null
  name: string
  email: string
  current: boolean
  disabled: boolean
  why?: string
}

/** Resolves the Claude plan rows shown in the unified structured chat switcher. */
export function buildStructuredClaudePlanOptions(args: {
  isClaude: boolean
  currentAccountId: string | null
  structuredUsage?: StructuredClaudeUsage
  localAccounts: readonly { id: string; email: string }[]
  remoteAccounts: readonly { id: string; email: string }[]
  remoteSystemEmail: string | null
  isRemote: boolean
}): StructuredClaudePlanOption[] {
  if (args.isClaude && args.structuredUsage) {
    return structuredSwitchChoices(args.structuredUsage, () => undefined).map((choice) => ({
      key: choice.key,
      accountId: choice.key === 'running' ? null : choice.key,
      name: choice.name,
      email: choice.email,
      current: choice.current,
      disabled: choice.disabled,
      why: choice.why
    }))
  }
  const source = args.isRemote ? args.remoteAccounts : args.localAccounts
  if (source.length > 0) {
    return source.map((account) => {
      const current = args.isClaude && account.id === args.currentAccountId
      return {
        key: account.id,
        accountId: account.id,
        name: accountShortName(account.email),
        email: account.email,
        current,
        disabled: current
      }
    })
  }
  if (args.isRemote && args.remoteSystemEmail) {
    return [
      {
        key: 'remote-system',
        accountId: null,
        name: accountShortName(args.remoteSystemEmail),
        email: args.remoteSystemEmail,
        current: args.isClaude,
        disabled: args.isClaude
      }
    ]
  }
  return [
    {
      key: 'claude-default',
      accountId: null,
      name: 'Claude',
      email: '',
      current: args.isClaude,
      disabled: args.isClaude
    }
  ]
}

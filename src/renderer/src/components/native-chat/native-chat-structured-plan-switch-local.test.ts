import { describe, expect, it } from 'vitest'
import { buildStructuredClaudePlanOptions } from './native-chat-structured-plan-options-local'

describe('buildStructuredClaudePlanOptions', () => {
  const accounts = [
    { id: 'acc-personal', email: 'p.kotowski89@gmail.com' },
    { id: 'acc-mos', email: 'pawel.kotowski@moshealth.com' },
    { id: 'acc-kyotu', email: 'pawel.kotowski@kyotutechnology.com' }
  ]

  it('marks the active Claude plan current and disabled in a Claude chat before the host session starts', () => {
    const options = buildStructuredClaudePlanOptions({
      isClaude: true,
      currentAccountId: 'acc-mos',
      localAccounts: accounts,
      remoteAccounts: [],
      remoteSystemEmail: null,
      isRemote: false
    })

    expect(
      options.map((o) => ({ name: o.name, current: o.current, disabled: o.disabled }))
    ).toEqual([
      { name: 'personal', current: false, disabled: false },
      { name: 'moshealth', current: true, disabled: true },
      { name: 'kyotutechnology', current: false, disabled: false }
    ])
  })

  it('leaves every Claude plan clickable when switching from an Antigravity chat', () => {
    const options = buildStructuredClaudePlanOptions({
      isClaude: false,
      currentAccountId: null,
      localAccounts: accounts,
      remoteAccounts: [],
      remoteSystemEmail: null,
      isRemote: false
    })

    expect(options.every((o) => !o.current && !o.disabled)).toBe(true)
    expect(options.map((o) => o.name)).toEqual(['personal', 'moshealth', 'kyotutechnology'])
  })

  it('falls back to a remote host system login when no managed accounts exist there', () => {
    const options = buildStructuredClaudePlanOptions({
      isClaude: true,
      currentAccountId: null,
      localAccounts: [],
      remoteAccounts: [],
      remoteSystemEmail: 'pawel.kotowski@robotec.ai',
      isRemote: true
    })

    expect(options).toEqual([
      {
        key: 'remote-system',
        accountId: null,
        name: 'robotec',
        email: 'pawel.kotowski@robotec.ai',
        current: true,
        disabled: true
      }
    ])
  })
})

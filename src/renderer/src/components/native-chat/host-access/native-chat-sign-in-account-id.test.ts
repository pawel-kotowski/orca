import { describe, expect, it } from 'vitest'
import type { ClaudeManagedAccount } from '../../../../../shared/agent-accounts/managed-account-types'
import type { AgentSessionClaudeAccount } from '../../../../../shared/agent-session/lifecycle/accounts/agent-session-claude-account'
import {
  nativeChatSignInAccountId,
  type NativeChatSignInAccountSettings
} from './native-chat-sign-in-account-id'

const host = (id: string) => ({ id, email: `${id}@example.com` }) as ClaudeManagedAccount
const wsl = (id: string) =>
  ({ id, email: `${id}@example.com`, managedAuthRuntime: 'wsl' }) as ClaudeManagedAccount

// Worktree ids are `<repoId>::<path>`.
const WORKTREE = 'repo-1::/work/chat'

function settings(
  extra: Partial<NativeChatSignInAccountSettings> = {}
): NativeChatSignInAccountSettings {
  return {
    claudeManagedAccounts: [host('personal'), host('kyotu'), host('mos'), wsl('wsl-acct')],
    activeClaudeManagedAccountIdsByRuntime: { host: 'kyotu', wsl: {} },
    activeClaudeManagedAccountId: 'kyotu',
    ...extra
  }
}

function hostSays(accountId: string | null): AgentSessionClaudeAccount {
  return {
    status: 'ok',
    running: null,
    next: { configDir: '/x', accountId, email: null, organizationName: null, limits: null },
    choices: []
  }
}

describe('nativeChatSignInAccountId', () => {
  it('signs in the account the host says the chat launches on, not the host-wide one', () => {
    expect(
      nativeChatSignInAccountId(settings(), {
        hostAccount: hostSays('personal'),
        worktreeId: WORKTREE
      })
    ).toBe('personal')
  })

  it("before the host answers, signs in the workspace's own account", () => {
    const own = settings({ claudeAccountByWorktreeId: { [WORKTREE]: 'personal' } })
    expect(nativeChatSignInAccountId(own, { hostAccount: null, worktreeId: WORKTREE })).toBe(
      'personal'
    )
    expect(
      nativeChatSignInAccountId(own, {
        hostAccount: { status: 'unknown_chat' },
        worktreeId: WORKTREE
      })
    ).toBe('personal')
  })

  it("a folder workspace's own account, under its folder key", () => {
    const folder = settings({ claudeAccountByWorktreeId: { 'folder:floating': 'personal' } })
    expect(
      nativeChatSignInAccountId(folder, { hostAccount: null, worktreeId: 'folder:floating' })
    ).toBe('personal')
  })

  it("falls back to the project's default account", () => {
    const project = settings({ claudeAccountDefaultByRepoId: { 'repo-1': 'mos' } })
    expect(nativeChatSignInAccountId(project, { hostAccount: null, worktreeId: WORKTREE })).toBe(
      'mos'
    )
  })

  it('falls back to the host-wide selection, and then the legacy one', () => {
    expect(nativeChatSignInAccountId(settings(), { hostAccount: null, worktreeId: WORKTREE })).toBe(
      'kyotu'
    )
    expect(
      nativeChatSignInAccountId(
        settings({
          activeClaudeManagedAccountIdsByRuntime: { host: null, wsl: {} },
          activeClaudeManagedAccountId: 'mos'
        }),
        { hostAccount: null, worktreeId: null }
      )
    ).toBe('mos')
  })

  it('ignores an answer naming no host account of this machine', () => {
    const own = settings({ claudeAccountByWorktreeId: { [WORKTREE]: 'personal' } })
    for (const named of ['wsl-acct', 'removed', null]) {
      expect(
        nativeChatSignInAccountId(own, { hostAccount: hostSays(named), worktreeId: WORKTREE })
      ).toBe('personal')
    }
  })

  it('names none before settings load', () => {
    expect(nativeChatSignInAccountId(null, { hostAccount: null, worktreeId: WORKTREE })).toBeNull()
  })
})

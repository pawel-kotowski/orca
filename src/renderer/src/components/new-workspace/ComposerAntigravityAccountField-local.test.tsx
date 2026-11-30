// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ComposerAntigravityAccountField,
  formatAntigravityAccountOption
} from './ComposerAntigravityAccountField'
import {
  resolveComposerAntigravityAccounts,
  resolveComposerAntigravityOwner
} from './use-composer-antigravity-account-local'

afterEach(() => {
  cleanup()
})

describe('ComposerAntigravityAccountField and workspace default resolution', () => {
  it('shows a clean read-only account summary when 0 or 1 saved account exists', () => {
    const onSetDefault = vi.fn()
    const { rerender } = render(
      <ComposerAntigravityAccountField
        accounts={[{ id: 'ag-1', email: 'pawel@gmail.com' }]}
        value={null}
        onValueChange={vi.fn()}
        globalAccountEmail="pawel@gmail.com"
        projectName="orca"
        isProjectDefault={false}
        onSetProjectDefault={onSetDefault}
      />
    )
    expect(screen.getByTestId('composer-antigravity-account-summary').textContent).toBe(
      'personal (pawel@gmail.com)'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Make default for orca' }))
    expect(onSetDefault).toHaveBeenCalledTimes(1)

    rerender(
      <ComposerAntigravityAccountField
        accounts={[]}
        value={null}
        onValueChange={vi.fn()}
        globalAccountEmail={null}
        projectName="orca"
        isProjectDefault={false}
        onSetProjectDefault={vi.fn()}
      />
    )
    expect(screen.getByTestId('composer-antigravity-account-summary').textContent).toBe(
      'Host account (Antigravity)'
    )
  })

  it('renders a selectable dropdown and default indicator when >1 saved accounts exist', () => {
    render(
      <ComposerAntigravityAccountField
        accounts={[
          { id: 'ag-1', email: 'pawel@gmail.com' },
          { id: 'ag-2', email: 'pawel@moshealth.com' }
        ]}
        value="ag-2"
        onValueChange={vi.fn()}
        globalAccountEmail="pawel@gmail.com"
        projectName="mos"
        isProjectDefault
        onSetProjectDefault={vi.fn()}
      />
    )
    expect(screen.getByRole('combobox', { name: 'Antigravity account' })).toBeTruthy()
    expect(screen.getByText('Default for mos')).toBeTruthy()
    expect(formatAntigravityAccountOption('pawel@moshealth.com')).toBe(
      'moshealth (pawel@moshealth.com)'
    )
  })

  it('resolves project default, user pick, and local/remote owners accurately', () => {
    const resolvedDefault = resolveComposerAntigravityAccounts({
      accountState: {
        accounts: [
          {
            id: 'ag-1',
            email: 'pawel@gmail.com',
            subject: 's1',
            authMethod: 'oauth',
            createdAt: 0,
            updatedAt: 0
          },
          {
            id: 'ag-2',
            email: 'pawel@moshealth.com',
            subject: 's2',
            authMethod: 'oauth',
            createdAt: 0,
            updatedAt: 0
          }
        ],
        activeAccountId: 'ag-1',
        selectedAccountId: 'ag-1',
        currentAccount: {
          email: 'pawel@gmail.com',
          subject: 's1',
          authMethod: 'oauth',
          identityKnown: true
        }
      },
      rateLimitAccounts: [],
      rateLimits: null,
      settings: { antigravityAccountDefaultByRepoId: { 'repo-mos': 'ag-2' } },
      repoId: 'repo-mos',
      onThisMachine: true,
      picked: null
    })
    expect(resolvedDefault.accountId).toBe('ag-2')
    expect(resolvedDefault.projectDefault).toBe('ag-2')
    expect(resolvedDefault.globalAccountEmail).toBe('pawel@gmail.com')

    const resolvedPick = resolveComposerAntigravityAccounts({
      accountState: null,
      rateLimitAccounts: [
        { accountId: 'ag-1', email: 'pawel@gmail.com', active: true, rateLimits: null },
        { accountId: 'ag-2', email: 'pawel@moshealth.com', active: false, rateLimits: null }
      ],
      rateLimits: null,
      settings: { antigravityAccountDefaultByRepoId: { 'repo-mos': 'ag-2' } },
      repoId: 'repo-mos',
      onThisMachine: true,
      picked: { repoId: 'repo-mos', accountId: 'ag-1' }
    })
    expect(resolvedPick.accountId).toBe('ag-1')

    expect(
      resolveComposerAntigravityOwner({ kind: 'git-worktree', executionHostId: 'local' })
    ).toEqual({ kind: 'local' })
    expect(
      resolveComposerAntigravityOwner({ kind: 'git-worktree', runtimeEnvironmentId: 'box-1' })
    ).toEqual({ kind: 'environment', environmentId: 'box-1' })
  })
})

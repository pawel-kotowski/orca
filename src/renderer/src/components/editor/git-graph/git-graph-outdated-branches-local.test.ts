// A branch its open PR has left behind reads as its own name, not as the PR (2026-12-03: #1612
// showed twice, its rebased head and a local branch still on the commits from before).
import { describe, expect, it } from 'vitest'
import type { GitHistoryItem } from '../../../../../shared/git/history/git-history-types'
import type { GitGraphPullRequest } from './git-graph-pr-cache'
import { gitGraphOutdatedBranches, gitGraphOutdatedKey } from './use-git-graph-pull-requests'

const commit = (id: string, parentIds: string[], refs: [string, string][] = []): GitHistoryItem =>
  ({
    id,
    parentIds,
    subject: id,
    references: refs.map(([name, category]) => ({ id: name, name, category }))
  }) as unknown as GitHistoryItem

const pr = {
  number: 1612,
  state: 'open',
  headSha: 'new2',
  branchName: 'feature'
} as GitGraphPullRequest
const byBranch = new Map([['feature', [pr]]])

describe('outdated PR branches', () => {
  // dev <- new1 <- new2 (origin/feature, the rebased PR); dev0 <- old1 (feature, from before).
  const items = [
    commit('new2', ['new1'], [['origin/feature', 'remote branches']]),
    commit('new1', ['dev']),
    commit('old1', ['dev0'], [['feature', 'branches']]),
    commit('dev', ['dev0'], [['development', 'branches']]),
    commit('dev0', [])
  ]

  it('marks a copy from before a rebase, not the PR head', () => {
    const outdated = gitGraphOutdatedBranches(items, byBranch, ['development'])
    expect([...outdated]).toEqual([gitGraphOutdatedKey('feature', 'old1')])
  })

  it('keeps a copy ahead of its PR head (commits not pushed yet)', () => {
    const ahead = [
      commit('local3', ['new2'], [['feature', 'branches']]),
      ...items.slice(0, 2),
      ...items.slice(3)
    ]
    expect(gitGraphOutdatedBranches(ahead, byBranch, ['development']).size).toBe(0)
  })

  it('leaves merged PRs alone', () => {
    const merged = new Map([['feature', [{ ...pr, state: 'merged' }]]])
    expect(gitGraphOutdatedBranches(items, merged as never, ['development']).size).toBe(0)
  })
})

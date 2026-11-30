// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  GitHistoryItemRef,
  GitHistoryRefs,
  GitHistoryResult
} from '../../../../../shared/git/history/git-history-types'

const getRuntimeGitHistory = vi.fn()
const getRuntimeGitRefs = vi.fn()

vi.mock('@/runtime/source-control/git/runtime-git-status-client', () => ({
  getRuntimeGitHistory: (...args: unknown[]) => getRuntimeGitHistory(...args),
  getRuntimeGitRefs: (...args: unknown[]) => getRuntimeGitRefs(...args)
}))
vi.mock('@/lib/workspace/ownership/connection-context', () => ({ getConnectionId: () => null }))

const worktreeRecord = {
  repoId: 'repo-1',
  path: '/repo',
  branch: 'refs/heads/no-pr-branch'
}
const ownerTarget = { kind: 'environment' as const, environmentId: 'box' }
vi.mock('@/store/workspaces/selection/use-selected-worktree', () => ({
  useWorktreeById: () => worktreeRecord
}))
vi.mock('@/components/right-sidebar/source-control/sync/worktree-git-owner-target', () => ({
  useWorktreeGitOwnerTarget: () => ownerTarget,
  requireGitOwnerTarget: (target: unknown) => target
}))
vi.mock('@/store', () => {
  const state = { gitStatusHeadByWorktree: {} }
  return { useAppStore: (select: (s: typeof state) => unknown) => select(state) }
})

import { useClassicGitGraphHistory } from './use-git-graph-history-local'
import { useGitGraphRefs } from './use-git-graph-jump'
import { useGitGraphBranchStateFilter, useGitGraphPrFilterRefs } from './git-graph-pr-branches'
import type { GitGraphPullRequests } from './use-git-graph-pull-requests'

const ref = (
  name: string,
  category: 'branches' | 'remote branches' = 'branches'
): GitHistoryItemRef => ({
  id: category === 'branches' ? `refs/heads/${name}` : `refs/remotes/${name}`,
  name,
  category,
  revision: `${name}-sha`
})

const prs: GitGraphPullRequests = {
  on: true,
  byNumber: new Map([
    [
      1,
      { number: 1, title: 'PR 1', state: 'open', url: '', branchName: 'feat-pr', baseName: 'main' }
    ]
  ]),
  byBranch: new Map([
    [
      'feat-pr',
      [
        {
          number: 1,
          title: 'PR 1',
          state: 'open',
          url: '',
          branchName: 'feat-pr',
          baseName: 'main'
        }
      ]
    ]
  ]),
  pinned: ['main'],
  loading: false,
  error: null,
  list: [
    { number: 1, title: 'PR 1', state: 'open', url: '', branchName: 'feat-pr', baseName: 'main' }
  ],
  settled: true
}

const queueFull = Object.assign(
  new Error('Remote runtime call queue is full; retry after current calls finish.'),
  { code: 'runtime_rpc_queue_overloaded' }
)

let seq = 0
const nextWorktree = (): string => `wt-stable-${++seq}`

describe('git graph PR filter stability', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.setItem(
      'orca.gitGraph.prStates',
      JSON.stringify(['open', 'draft', 'merged', 'closed'])
    )
    getRuntimeGitHistory.mockReset()
    getRuntimeGitRefs.mockReset()
  })
  afterEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('settles without looping when HEAD has no PR and No PR is filtered out', async () => {
    const allRefs = [ref('main'), ref('feat-pr'), ref('no-pr-branch'), ref('other-no-pr')]
    let tokenSeq = 0
    getRuntimeGitRefs.mockResolvedValue(allRefs)
    getRuntimeGitHistory.mockImplementation(
      async (_target: unknown, opts: { refs?: GitHistoryRefs }): Promise<GitHistoryResult> => ({
        items: [
          {
            id: 'c1',
            parentIds: [],
            subject: 'commit',
            message: 'commit',
            references: [ref('feat-pr')]
          }
        ],
        currentRef: ref('no-pr-branch'),
        hasIncomingChanges: false,
        hasOutgoingChanges: false,
        hasMore: true,
        limit: 200,
        refs: opts.refs,
        historyToken: `tok-${++tokenSeq}`
      })
    )

    const worktreeId = nextWorktree()
    const { result } = renderHook(() => {
      const prFilter = useGitGraphPrFilterRefs('all', worktreeId)
      const history = useClassicGitGraphHistory(worktreeId, prFilter.historyRefs)
      const { refs, settled: refsReady } = useGitGraphRefs({
        worktreeId,
        worktreePath: history.worktreePath,
        ownerTarget,
        reloadKey: `${history.head ?? ''}:0`,
        items: history.items
      })
      useGitGraphBranchStateFilter({
        states: prFilter.states,
        refs,
        refsReady,
        prs,
        trunks: ['main'],
        headRefId: history.result?.currentRef?.id ?? worktreeRecord.branch,
        headReady: true,
        initialRefs: prFilter.prRefs,
        onRefs: prFilter.setPrRefs
      })
      return { prFilter, history, refs, refsReady }
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })

    // Narrowed once (including HEAD, excluding other-no-pr); git.refs asked once, never re-fired
    // by the PR filter narrowing historyRefs.
    expect(result.current.refsReady).toBe(true)
    expect(result.current.prFilter.historyRefs).toEqual([
      'refs/heads/feat-pr',
      'refs/heads/main',
      'refs/heads/no-pr-branch'
    ])
    expect(getRuntimeGitRefs).toHaveBeenCalledTimes(1)
    expect(getRuntimeGitHistory).toHaveBeenCalledTimes(2)
  })

  it('keeps loaded git.refs and retries on a transient queue-full error instead of wiping them', async () => {
    const allRefs = [ref('main'), ref('feat-pr')]
    getRuntimeGitRefs
      .mockResolvedValueOnce(allRefs)
      .mockRejectedValueOnce(queueFull)
      .mockResolvedValueOnce([...allRefs, ref('new-branch')])

    const worktreeId = nextWorktree()
    const { result, rerender } = renderHook(
      ({ reloadKey }: { reloadKey: number }) =>
        useGitGraphRefs({
          worktreeId,
          worktreePath: '/repo',
          ownerTarget,
          reloadKey,
          items: [
            {
              id: 'c1',
              parentIds: [],
              subject: 'c1',
              message: 'c1',
              references: [ref('only-on-commit')]
            }
          ]
        }),
      { initialProps: { reloadKey: 0 } }
    )

    expect(result.current.settled).toBe(false)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.settled).toBe(true)
    expect(result.current.refs).toEqual(allRefs)

    // Refresh hits a full queue: keeps the previously loaded refs instead of falling back to commit refs.
    rerender({ reloadKey: 1 })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.settled).toBe(true)
    expect(result.current.refs).toEqual(allRefs)

    // Backoff retry succeeds with the updated ref list.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(result.current.refs).toHaveLength(3)
  })
})

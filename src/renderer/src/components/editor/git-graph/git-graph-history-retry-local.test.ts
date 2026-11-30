// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getRuntimeGitHistory = vi.fn()

vi.mock('@/runtime/source-control/git/runtime-git-status-client', () => ({
  getRuntimeGitHistory: (...args: unknown[]) => getRuntimeGitHistory(...args)
}))
vi.mock('@/lib/workspace/ownership/connection-context', () => ({ getConnectionId: () => null }))
// Stable objects, as the real store hands back: a new one per render would reload every render.
const worktreeRecord = { path: '/repo' }
const ownerTarget = { kind: 'environment', environmentId: 'box' }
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
import {
  gitGraphHistoryRetryDelayMs,
  isRetryableGitGraphHistoryError
} from './git-graph-history-retry-local'

const page = {
  items: [{ id: 'a', parentIds: [], subject: 'first' }],
  hasMore: false,
  historyToken: 't'
}
const queueFull = Object.assign(
  new Error('Remote runtime call queue is full; retry after current calls finish.'),
  { code: 'runtime_rpc_queue_overloaded' }
)

let worktree = 0
const nextWorktree = (): string => `wt-${++worktree}`

describe('classic git graph history retry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    getRuntimeGitHistory.mockReset()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('retries passing remote errors, not real failures', () => {
    expect(isRetryableGitGraphHistoryError(queueFull)).toBe(true)
    // IPC can strip the code; the message alone still counts.
    expect(isRetryableGitGraphHistoryError(new Error(queueFull.message))).toBe(true)
    expect(isRetryableGitGraphHistoryError(new Error('fatal: not a git repository'))).toBe(false)
    expect([0, 1, 2, 3, 9].map(gitGraphHistoryRetryDelayMs)).toEqual([1000, 2000, 4000, 8000, 8000])
  })

  it('keeps loading through a full queue and shows the commits once it frees', async () => {
    getRuntimeGitHistory.mockRejectedValueOnce(queueFull).mockResolvedValueOnce(page)
    const id = nextWorktree()
    const { result } = renderHook(() => useClassicGitGraphHistory(id, 'all'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.error).toBeNull()
    expect(result.current.loading).toBe(true)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(getRuntimeGitHistory).toHaveBeenCalledTimes(2)
    expect(result.current.items).toHaveLength(1)
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('shows a real failure and does not retry it', async () => {
    getRuntimeGitHistory.mockRejectedValue(new Error('fatal: bad revision'))
    const id = nextWorktree()
    const { result } = renderHook(() => useClassicGitGraphHistory(id, 'all'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(result.current.error).toBe('fatal: bad revision')
    expect(getRuntimeGitHistory).toHaveBeenCalledTimes(1)
  })

  it('stops asking once the graph closes', async () => {
    getRuntimeGitHistory.mockRejectedValue(queueFull)
    const id = nextWorktree()
    const { unmount } = renderHook(() => useClassicGitGraphHistory(id, 'all'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    unmount()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(getRuntimeGitHistory).toHaveBeenCalledTimes(1)
  })
})

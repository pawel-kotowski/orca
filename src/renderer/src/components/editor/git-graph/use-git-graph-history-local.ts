// Local (glass build): pages a workspace's commit history for the classic Git Graph view
// (GitGraphView); Orca's own Git Graph tab pages through use-git-graph-history.ts.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import { useWorktreeById } from '@/store/workspaces/selection/use-selected-worktree'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { getRuntimeGitHistory } from '@/runtime/source-control/git/runtime-git-status-client'
import {
  requireGitOwnerTarget,
  useWorktreeGitOwnerTarget
} from '@/components/right-sidebar/source-control/sync/worktree-git-owner-target'
import type {
  GitHistoryItem,
  GitHistoryRefs,
  GitHistoryResult
} from '../../../../../shared/git/history/git-history-types'
import {
  gitGraphHistoryRetryDelayMs,
  isRetryableGitGraphHistoryError
} from './git-graph-history-retry-local'

export const GIT_GRAPH_PAGE_SIZE = 200

export type GitGraphHistoryState = {
  loading: boolean
  error: string | null
  /** The first page's facts (current ref, upstream); items are every page so far. */
  result: GitHistoryResult | null
  items: GitHistoryItem[]
  hasMore: boolean
}

// The tab remounts when its group splits or moves; keep what it loaded so a remount neither
// flashes empty nor drops pages already scrolled through. Keyed by workspace and scope.
const loadedByKey = new Map<string, GitGraphHistoryState & { head: string | null }>()

const EMPTY: GitGraphHistoryState = {
  loading: true,
  error: null,
  result: null,
  items: [],
  hasMore: false
}

export function useClassicGitGraphHistory(
  worktreeId: string,
  /** 'all', or the full names of the branches and tags to draw. */
  refs: GitHistoryRefs
): GitGraphHistoryState & {
  worktreePath: string | null
  head: string | null
  refresh: () => void
  loadMore: () => void
} {
  const worktree = useWorktreeById(worktreeId)
  const worktreePath = worktree?.path ?? null
  const ownerTarget = useWorktreeGitOwnerTarget(worktreeId)
  const head = useAppStore((s) => s.gitStatusHeadByWorktree[worktreeId] ?? null)
  const refsKey = typeof refs === 'string' ? refs : JSON.stringify(refs)
  const cacheKey = `${worktreeId}|${refsKey}`
  const [state, setState] = useState<GitGraphHistoryState>(() => loadedByKey.get(cacheKey) ?? EMPTY)
  const [stateScope, setStateScope] = useState({ cacheKey, worktreeId })
  if (stateScope.cacheKey !== cacheKey) {
    const sameWorktree = stateScope.worktreeId === worktreeId
    setStateScope({ cacheKey, worktreeId })
    const cached = loadedByKey.get(cacheKey)
    if (cached) {
      setState(cached)
    } else if (sameWorktree) {
      // Same workspace, narrower or wider branch pick: keep the current graph and HEAD visible
      // while page 1 loads, rather than wiping result to null (which would drop headRefId and
      // bounce the PR filter between including and excluding HEAD).
      setState((prev) => ({ ...prev, loading: true, error: null, hasMore: false }))
    } else {
      setState(EMPTY)
    }
  }
  const requestRef = useRef(0)
  // A busy or reconnecting box: the graph stays "Loading" and asks again by itself.
  const retryRef = useRef<{ timer?: ReturnType<typeof setTimeout>; attempt: number }>({
    attempt: 0
  })
  const stateRef = useRef(state)
  stateRef.current = state

  const load = useCallback(
    async (append: boolean): Promise<void> => {
      if (!worktreePath) {
        return
      }
      const requestId = ++requestRef.current
      clearTimeout(retryRef.current.timer)
      const skip = append ? stateRef.current.items.length : 0
      // Why the first page's token: later pages walk the same revisions it pinned on the host.
      const historyToken = append ? stateRef.current.result?.historyToken : undefined
      setState((prev) => ({ ...prev, loading: true, error: null }))
      try {
        const page = await getRuntimeGitHistory(
          {
            target: requireGitOwnerTarget(ownerTarget),
            worktreeId,
            worktreePath,
            connectionId: getConnectionId(worktreeId) ?? undefined
          },
          {
            limit: GIT_GRAPH_PAGE_SIZE,
            skip,
            // Read back from refsKey, so a new array naming the same refs never reloads.
            refs: (refsKey.startsWith('[') ? JSON.parse(refsKey) : refsKey) as GitHistoryRefs,
            ...(historyToken ? { historyToken } : {}),
            wakeWslDistro: true
          }
        )
        if (requestRef.current !== requestId) {
          return
        }
        if (append && page.historyChanged) {
          // The pinned revisions expired or moved: start over from the top.
          void loadRef.current(false)
          return
        }
        retryRef.current.attempt = 0
        setState((prev) => {
          const next = {
            loading: false,
            error: null,
            result: append && prev.result ? prev.result : page,
            items: append ? [...prev.items, ...page.items] : page.items,
            // The graph pages by itself: an empty page ends it.
            hasMore: page.hasMore && page.items.length > 0
          }
          loadedByKey.set(cacheKey, { ...next, head })
          return next
        })
      } catch (error) {
        if (requestRef.current !== requestId) {
          return
        }
        if (isRetryableGitGraphHistoryError(error)) {
          const retry = retryRef.current
          retry.timer = setTimeout(
            () => {
              if (requestRef.current === requestId) {
                void loadRef.current(append)
              }
            },
            gitGraphHistoryRetryDelayMs(retry.attempt++)
          )
          return
        }
        retryRef.current.attempt = 0
        setState((prev) => ({
          ...prev,
          loading: false,
          error: error instanceof Error ? error.message : String(error)
        }))
      }
    },
    [refsKey, cacheKey, head, ownerTarget, worktreeId, worktreePath]
  )
  const loadRef = useRef(load)
  loadRef.current = load

  // Reload from the top when the scope changes or the workspace's HEAD moves; a remount over a
  // history loaded at this HEAD keeps it (Refresh still reloads).
  useEffect(() => {
    const cached = loadedByKey.get(cacheKey)
    if (cached && cached.head === head && !cached.error) {
      requestRef.current += 1
      clearTimeout(retryRef.current.timer)
      retryRef.current.attempt = 0
      return
    }
    void load(false)
  }, [cacheKey, head, load])

  useEffect(() => () => clearTimeout(retryRef.current.timer), [])

  const refresh = useCallback(() => void load(false), [load])
  const loadMore = useCallback(() => {
    if (!stateRef.current.loading && stateRef.current.hasMore) {
      void load(true)
    }
  }, [load])

  return { ...state, worktreePath, head, refresh, loadMore }
}

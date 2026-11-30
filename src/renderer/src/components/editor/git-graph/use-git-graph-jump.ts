// Local (glass build): jumping the Git Graph to a branch (Paweł, 2026-11-17: "I also want easy way
// to jump to main and to development"). The repo's branches come from git itself, so a branch
// whose tip is not loaded yet can still be picked: the graph pages on until its tip loads, and
// leaves Current branch scope for All branches when the branch is not on HEAD's history.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { getRuntimeGitRefs } from '@/runtime/source-control/git/runtime-git-status-client'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  GitHistoryItem,
  GitHistoryItemRef,
  GitHistoryRefs,
  GitHistoryResult
} from '../../../../../shared/git/history/git-history-types'
import { gitGraphBranchName } from './git-graph-lane-names'
import {
  gitGraphHistoryRetryDelayMs,
  isRetryableGitGraphHistoryError
} from './git-graph-history-retry-local'

/** How far the graph pages looking for a branch before saying it is too far back. */
const MAX_JUMP_COMMITS = 6000

export type GitGraphJumpTarget = {
  /** What the button says: `main`, or `origin/main` for a remote-only trunk. */
  label: string
  revision: string
  ref?: GitHistoryItemRef
}

const MAIN_NAMES = ['main', 'master', 'trunk']
const DEVELOP_NAMES = ['develop', 'development', 'dev']

/** The repo's trunk among its refs: a local branch first, else the same name on a remote. */
export function findGitGraphTrunk(
  refs: readonly GitHistoryItemRef[],
  names: readonly string[]
): GitGraphJumpTarget | undefined {
  for (const name of names) {
    const local = refs.find((ref) => ref.category === 'branches' && ref.name === name)
    if (local?.revision) {
      return { label: name, revision: local.revision, ref: local }
    }
  }
  for (const name of names) {
    const remote =
      refs.find((ref) => ref.category === 'remote branches' && ref.name === `origin/${name}`) ??
      refs.find((ref) => ref.category === 'remote branches' && gitGraphBranchName(ref) === name)
    if (remote?.revision) {
      return { label: remote.name, revision: remote.revision, ref: remote }
    }
  }
  return undefined
}

function refsOfItems(items: readonly GitHistoryItem[]): GitHistoryItemRef[] {
  const refs = new Map<string, GitHistoryItemRef>()
  for (const item of items) {
    for (const ref of item.references ?? []) {
      if (!refs.has(ref.id)) {
        refs.set(ref.id, { ...ref, revision: ref.revision ?? item.id })
      }
    }
  }
  return [...refs.values()]
}

// Kept across tab remounts (group split/move) so a reopened tab does not fall back to the partial
// refs on loaded commits while git.refs is in flight.
const refsByWorktree = new Map<string, GitHistoryItemRef[]>()

/**
 * The repo's branches and tags, read from git: the branch picker, the jumps and the pinned-lane
 * defaults use them. Read again only when the repo's refs may have changed (HEAD move, Refresh,
 * Fetch) — never on a branch-filter change, which only changes which commits are drawn.
 */
export function useGitGraphRefs({
  worktreeId,
  worktreePath,
  ownerTarget,
  reloadKey,
  historyToken,
  items
}: {
  worktreeId: string
  worktreePath: string | null
  ownerTarget: RuntimeClientTarget | null
  reloadKey?: string | number
  historyToken?: string
  items: readonly GitHistoryItem[]
}): { refs: GitHistoryItemRef[]; settled: boolean } {
  const [refState, setRefState] = useState<{
    worktreeId: string
    status: 'loading' | 'loaded' | 'fallback'
    refs: GitHistoryItemRef[] | null
  }>(() => {
    const cached = refsByWorktree.get(worktreeId)
    return cached
      ? { worktreeId, status: 'loaded', refs: cached }
      : { worktreeId, status: 'loading', refs: null }
  })
  if (refState.worktreeId !== worktreeId) {
    const cached = refsByWorktree.get(worktreeId)
    setRefState(
      cached
        ? { worktreeId, status: 'loaded', refs: cached }
        : { worktreeId, status: 'loading', refs: null }
    )
  }
  const triggerKey = reloadKey ?? historyToken
  const ownerKey = ownerTarget
    ? ownerTarget.kind === 'environment'
      ? `env:${ownerTarget.environmentId}`
      : 'local'
    : null
  const ownerTargetRef = useRef(ownerTarget)
  ownerTargetRef.current = ownerTarget
  useEffect(() => {
    const target = ownerTargetRef.current
    if (!worktreePath || !target || !ownerKey) {
      return
    }
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempt = 0
    const fetchRefs = (): void => {
      getRuntimeGitRefs({
        target,
        worktreeId,
        worktreePath,
        connectionId: getConnectionId(worktreeId) ?? undefined
      })
        .then((loaded) => {
          if (!live) {
            return
          }
          refsByWorktree.set(worktreeId, loaded)
          setRefState((prev) =>
            prev.worktreeId === worktreeId && prev.status === 'loaded' && prev.refs === loaded
              ? prev
              : { worktreeId, status: 'loaded', refs: loaded }
          )
        })
        .catch((error: unknown) => {
          if (!live) {
            return
          }
          // A busy or reconnecting box: keep any refs we already have and ask again with backoff,
          // rather than falling back to the partial refs on loaded commits.
          if (isRetryableGitGraphHistoryError(error)) {
            timer = setTimeout(fetchRefs, gitGraphHistoryRetryDelayMs(attempt++))
            return
          }
          // A host too old for `git.refs`: the refs on loaded commits stand in.
          refsByWorktree.delete(worktreeId)
          setRefState((prev) =>
            prev.worktreeId === worktreeId && prev.status === 'fallback' && prev.refs === null
              ? prev
              : { worktreeId, status: 'fallback', refs: null }
          )
        })
    }
    fetchRefs()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [triggerKey, ownerKey, worktreeId, worktreePath])
  const refs = useMemo(() => refState.refs ?? refsOfItems(items), [refState.refs, items])
  return { refs, settled: refState.status !== 'loading' }
}

/** Backwards-compatible wrapper returning only the ref list. */
export function useGitGraphRefList(
  args: Parameters<typeof useGitGraphRefs>[0]
): GitHistoryItemRef[] {
  return useGitGraphRefs(args).refs
}

export function useGitGraphJump({
  refs,
  pinned,
  result,
  items,
  hasMore,
  loading,
  loadMore,
  refsFilter,
  showAllRefs,
  reveal
}: {
  refs: readonly GitHistoryItemRef[]
  /** The pinned lanes, leftmost first: the first two are the m and d jumps. */
  pinned: readonly string[]
  result: GitHistoryResult | null
  items: readonly GitHistoryItem[]
  hasMore: boolean
  loading: boolean
  loadMore: () => void
  refsFilter: GitHistoryRefs
  showAllRefs: () => void
  reveal: (id: string) => void
}) {
  const head: GitGraphJumpTarget | undefined = result?.currentRef?.revision
    ? {
        label: result.currentRef.name,
        revision: result.currentRef.revision,
        ref: result.currentRef
      }
    : undefined
  const [firstPin, secondPin] = pinned
  const main = useMemo(
    () => findGitGraphTrunk(refs, firstPin ? [firstPin] : MAIN_NAMES),
    [firstPin, refs]
  )
  const develop = useMemo(
    () => findGitGraphTrunk(refs, secondPin ? [secondPin] : DEVELOP_NAMES),
    [refs, secondPin]
  )

  const [pending, setPending] = useState<GitGraphJumpTarget | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const loaded = useMemo(() => new Set(items.map((item) => item.id)), [items])

  const jump = useCallback(
    (target: GitGraphJumpTarget) => {
      setNotice(null)
      if (loaded.has(target.revision)) {
        reveal(target.revision)
        return
      }
      if (Array.isArray(refsFilter) && !(target.ref && refsFilter.includes(target.ref.id))) {
        showAllRefs()
      }
      setPending(target)
    },
    [loaded, refsFilter, reveal, showAllRefs]
  )

  useEffect(() => {
    if (!pending) {
      return
    }
    if (loaded.has(pending.revision)) {
      setPending(null)
      reveal(pending.revision)
      return
    }
    if (loading) {
      return
    }
    if (hasMore && items.length < MAX_JUMP_COMMITS) {
      loadMore()
      return
    }
    setPending(null)
    setNotice(
      hasMore
        ? `${pending.label} is more than ${MAX_JUMP_COMMITS} commits back`
        : `${pending.label} is not in this graph`
    )
  }, [hasMore, items.length, loadMore, loaded, loading, pending, reveal])

  return {
    refs,
    head,
    main,
    develop,
    jump,
    pending,
    notice,
    clearNotice: () => setNotice(null)
  }
}

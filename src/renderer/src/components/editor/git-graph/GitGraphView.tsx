/* eslint-disable max-lines -- Why: the tab wires every Git Graph part together; the landed-title switch added the last few lines. */
// Local (glass build): the Git Graph tab — every branch's history as a full-size graph. Three ways
// to read it (Detailed: full messages and branch names, rows as tall as they need; Compact: one
// line per commit; Branches: only tips, merges and fork points, each opening the commits it stands
// for). Lanes are coloured and placed by branch, pinned branches (main, development) leftmost; a
// picker chooses which branches are drawn; one-click jumps go to HEAD, main and development; in
// Detailed and Compact a followed branch fades every commit off its line. A clicked commit's
// details open under its row, and their files open as diffs beside the graph.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { useWorktreeById } from '@/store/workspaces/selection/use-selected-worktree'
import { useWorktreeGitOwnerTarget } from '@/components/right-sidebar/source-control/sync/worktree-git-owner-target'
import { useGitHistoryCommitActions } from '@/components/right-sidebar/source-control/sync/use-git-history-commit-actions'
import type { GitHistoryRefs } from '../../../../../shared/git/history/git-history-types'
import { useClassicGitGraphHistory } from './use-git-graph-history-local'
import { GitGraphHeaderRow } from './git-graph-row'
import { useGitGraphColumns } from './git-graph-columns'
import { useGitGraphJump, useGitGraphRefs } from './use-git-graph-jump'
import { GitGraphToolbar, useGitGraphDensity, useGitGraphZoom } from './git-graph-toolbar'
import { useGitGraphLandedRows } from './git-graph-landed-toggle'
import { useGitGraphPrContextValue } from './use-git-graph-pr-context-value'
import { GitGraphPullRequestsProvider } from './use-git-graph-pull-requests'
import { useGitGraphKeys } from './use-git-graph-keys'
import { GitGraphAuthorHuesProvider } from './git-graph-author-color'
import { GitGraphBranchColoursProvider } from './git-graph-branch-colour-context'
import { drawnGitGraphPinnedLanes, useGitGraphPinnedLanes } from './use-git-graph-pinned-lanes'
import { GitGraphShapeControls, useGitGraphStackNames } from './git-graph-shape-controls'
import { nextGitGraphMark, useGitGraphMergeMarks } from './use-git-graph-merge-marks'
import { findGitGraphCommit } from './git-graph-find'
import { useGitGraphRows } from './use-git-graph-rows'
import { GitGraphList } from './git-graph-list'
import { useGitGraphThemeColours } from './use-git-graph-theme-colours'
import { useGitGraphFetch } from './use-git-graph-fetch'
import { useGitGraphOpenRefresh } from './use-git-graph-open-refresh'
import { useGitGraphAutoPage } from './use-git-graph-auto-page'
import { useGitGraphHoverGuard } from './use-git-graph-hover-guard'
import { GitGraphRowSpacingProvider, useGitGraphRowSpacing } from './git-graph-row-spacing'
import { useGitGraphPrFilterRefs, useGitGraphPullRequestsAndFilter } from './git-graph-pr-branches'

// Selection, scroll and the drawn branches survive the tab remounting (a split beside it moves
// its group).
const viewByWorktree = new Map<
  string,
  { selectedId: string | null; scrollTop: number; refs: GitHistoryRefs }
>()

/** Runs after React has drawn the next state (a view switch re-renders every row first). */
function afterPaint(run: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(run))
}

export function GitGraphView({ worktreeId }: { worktreeId: string }): React.JSX.Element {
  const saved = viewByWorktree.get(worktreeId)
  const [refsFilter, setRefsFilter] = useState<GitHistoryRefs>(saved?.refs ?? 'all')
  const [density, setDensity] = useGitGraphDensity()
  const [landedChoice, toggleLanded] = useGitGraphLandedRows()
  const landed = landedChoice && density === 'branches'
  const [zoom, stepZoom] = useGitGraphZoom()
  // The branch picker's PR filter narrows the branches drawn once the PRs load (git-graph-pr-branches.ts).
  const prFilter = useGitGraphPrFilterRefs(refsFilter, worktreeId)
  const history = useClassicGitGraphHistory(worktreeId, prFilter.historyRefs)
  const ownerTarget = useWorktreeGitOwnerTarget(worktreeId)
  const repoKey = useWorktreeById(worktreeId)?.repoId ?? null
  const [selectedId, setSelectedId] = useState<string | null>(saved?.selectedId ?? null)
  const [openCommitId, setOpenCommitId] = useState<string | null>(null)
  useEffect(() => {
    const previous = viewByWorktree.get(worktreeId)
    viewByWorktree.set(worktreeId, {
      scrollTop: previous?.scrollTop ?? 0,
      selectedId,
      refs: refsFilter
    })
  }, [refsFilter, selectedId, worktreeId])
  const [query, setQuery] = useState('')
  const [focusedBranch, setFocusedBranch] = useState<string | null>(null)
  const [flashId, setFlashId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLDivElement>(null)
  const [listWidth, setListWidth] = useState(1200)
  useEffect(() => {
    const el = columnRef.current
    if (!el) {
      return
    }
    const observer = new ResizeObserver(([entry]) => setListWidth(entry!.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const restoredScrollRef = useRef(false)
  const hasRows = history.items.length > 0
  useLayoutEffect(() => {
    if (restoredScrollRef.current || !hasRows || !listRef.current) {
      return
    }
    restoredScrollRef.current = true
    listRef.current.scrollTop = viewByWorktree.get(worktreeId)?.scrollTop ?? 0
  }, [hasRows, worktreeId])
  const { handleCommitAction } = useGitHistoryCommitActions({
    activeWorktreeId: worktreeId,
    worktreePath: history.worktreePath,
    activeRepoTarget: ownerTarget,
    resolveSplitTargetGroupId: () => undefined
  })

  const result = history.result
  const fetcher = useGitGraphFetch({
    worktreeId,
    worktreePath: history.worktreePath,
    ownerTarget,
    // A fetch or Refresh reads the refs and PRs again too (git-graph-pr-cache.ts).
    onFetched: () => prFilter.withPrs(history.refresh)
  })
  // Each showing reloads what it shows at once, then fetches and reloads again.
  useGitGraphOpenRefresh(worktreeId, Boolean(history.worktreePath && ownerTarget), () => {
    if (history.items.length > 0) {
      history.refresh()
    }
    fetcher.fetch()
  })
  // Branch colours from the terminal theme's palette (Gruvbox's for Paweł).
  const themeColours = useGitGraphThemeColours()
  const { refs, settled: refsReady } = useGitGraphRefs({
    worktreeId,
    worktreePath: history.worktreePath,
    ownerTarget,
    reloadKey: `${history.head ?? ''}:${prFilter.reloadSeq}`,
    items: history.items
  })
  const lanes = useGitGraphPinnedLanes(repoKey, refs)
  // A pinned branch the repo has and the branch picker draws keeps its column before it loads.
  const drawnPinned = useMemo(
    () => drawnGitGraphPinnedLanes(lanes.pinned, refs, refsFilter),
    [lanes.pinned, refs, refsFilter]
  )
  // `items`: a branch the filter hides loses its name too where it sits on a commit still drawn.
  const { prNames, stateRule, items } = useGitGraphPullRequestsAndFilter({
    density,
    worktreeId,
    repoId: repoKey,
    items: history.items,
    pinned: lanes.pinned,
    result,
    refs,
    refsReady,
    prFilter
  })
  const [rowSpacing, setRowSpacing] = useGitGraphRowSpacing()
  const model = useGitGraphRows({
    items,
    result,
    density,
    pinned: lanes.pinned,
    drawnPinned
  })
  const prContext = useGitGraphPrContextValue(prNames.pullRequests, history.items, model, landed)
  const marks = useGitGraphMergeMarks()
  const [stackNames, toggleStackNames] = useGitGraphStackNames()

  const { layout, setWidth, resetWidth, toggleColumn } = useGitGraphColumns(
    listWidth,
    model.graphWidth + 8
  )

  // In Branches a selected commit that folded into a row opens that row, at the commit; moving
  // between views keeps the commit you were on. `openCommitId` is only for a row's own commit.
  const branches = density === 'branches'
  const foldedOwner = branches && selectedId ? model.rowOf.get(selectedId) : undefined
  const expandedRow = foldedOwner ?? selectedId
  const openCommit = branches ? (foldedOwner ? selectedId : openCommitId) : null
  const openCommitInRow = (commit: string | null): void => {
    setSelectedId(commit ?? expandedRow)
    setOpenCommitId(commit && !model.rowOf.has(commit) ? commit : null)
  }

  const scrollTo = useCallback((id: string, block: ScrollLogicalPosition = 'nearest') => {
    const list = listRef.current
    list?.querySelector('[data-git-graph-details]')?.scrollIntoView({ block: 'nearest' })
    const target =
      list?.querySelector(`[data-git-graph-commit-line="${CSS.escape(id)}"]`) ??
      list?.querySelector(`[data-git-graph-commit="${CSS.escape(id)}"]`)
    target?.scrollIntoView({ block })
  }, [])

  // Shows a commit: its row's details, or in Branches the row it belongs to, opened at it.
  const selectCommit = useCallback(
    (id: string, block: ScrollLogicalPosition = 'nearest') => {
      setSelectedId(id)
      setOpenCommitId(density === 'branches' ? id : null)
      afterPaint(() => scrollTo(id, block))
    },
    [density, scrollTo]
  )

  const toggleRow = (id: string): void => {
    if (id === expandedRow) {
      setSelectedId(null)
      setOpenCommitId(null)
    } else if (branches) {
      setSelectedId(id)
      setOpenCommitId(null)
    } else {
      selectCommit(id)
    }
  }

  const flashTimer = useRef<number | undefined>(undefined)
  const reveal = useCallback(
    (id: string) => {
      setFlashId(id)
      window.clearTimeout(flashTimer.current)
      flashTimer.current = window.setTimeout(() => setFlashId(null), 1600)
      if (density === 'branches' && model.rowOf.has(id)) {
        selectCommit(id, 'center')
        return
      }
      afterPaint(() => {
        scrollTo(id, 'center')
        listRef.current?.focus({ preventScroll: true })
      })
    },
    [density, model.rowOf, scrollTo, selectCommit]
  )
  useEffect(() => () => window.clearTimeout(flashTimer.current), [])

  const jumps = useGitGraphJump({
    refs,
    pinned: lanes.pinned,
    result,
    items: history.items,
    hasMore: history.hasMore,
    loading: history.loading,
    loadMore: history.loadMore,
    refsFilter,
    showAllRefs: () => setRefsFilter('all'),
    reveal
  })

  const moveSelection = (step: number): void => {
    const index = model.rows.findIndex((row) => row.historyItem.id === expandedRow)
    const next = model.rows[Math.max(0, Math.min(model.rows.length - 1, index + step))]
    if (next) {
      if (density === 'branches') {
        setSelectedId(next.historyItem.id)
        setOpenCommitId(null)
        afterPaint(() => scrollTo(next.historyItem.id))
      } else {
        selectCommit(next.historyItem.id)
      }
    }
  }

  // Find searches every loaded commit, folded or not, from the selected one on.
  const findNext = (): void => {
    const found = findGitGraphCommit(history.items, query, openCommit ?? selectedId)
    if (found) {
      selectCommit(found)
    }
  }

  const followBranch = useCallback((name: string) => {
    setFocusedBranch((current) => (current === name ? null : name))
  }, [])

  const onKeyDown = useGitGraphKeys({
    density,
    setDensity,
    jumps,
    moveSelection,
    // n / Shift+N: the next or previous highlighted merge.
    onNextMark: (step) => {
      const target = nextGitGraphMark(model.rows, model.laneNames, marks.targets, expandedRow, step)
      if (target) {
        setSelectedId(target)
        setOpenCommitId(null)
        reveal(target)
      }
    },
    onEscape: () => {
      if (marks.targets.length > 0) {
        marks.clear()
      } else if (focusedBranch) {
        setFocusedBranch(null)
      } else if (openCommit) {
        openCommitInRow(null)
      } else {
        setSelectedId(null)
      }
    }
  })

  const pageNearEnd = useGitGraphAutoPage({
    listRef,
    rowCount: model.rows.length,
    items: history.items,
    hasMore: history.hasMore,
    loading: history.loading,
    error: history.error,
    loadMore: history.loadMore
  })
  const hoverGuard = useGitGraphHoverGuard()
  const onScroll = (event: React.UIEvent<HTMLDivElement>): void => {
    const el = event.currentTarget
    hoverGuard.hideHover(el)
    const previous = viewByWorktree.get(worktreeId)
    viewByWorktree.set(worktreeId, {
      selectedId,
      scrollTop: el.scrollTop,
      refs: previous?.refs ?? refsFilter
    })
    pageNearEnd()
  }

  // A host that predates named refs draws only HEAD's history whatever is asked.
  const hostIgnoresRefs = !!result && (result.refs === undefined || result.refs === 'head')

  const shapeProps = {
    refs,
    refsFilter,
    onRefsFilter: setRefsFilter,
    headRefId: result?.currentRef?.id,
    pinned: lanes.pinned,
    customPinned: lanes.custom,
    onPinned: lanes.setPinned,
    onResetPinned: lanes.reset,
    model,
    mergeTargets: marks.targets,
    onToggleMerge: marks.toggle,
    stackNames,
    onToggleStackNames: toggleStackNames,
    branchStates: prFilter.states,
    onBranchStates: prFilter.setStates,
    stateRule,
    rowSpacing,
    onRowSpacing: setRowSpacing
  }

  return (
    // The graph sits on Orca's side panel colour (Paweł, 2026-11-17: "cant you use sidepanel color
    // of orca", after a black overlay read too dark and then too faint): the theme's own surface,
    // a step darker than its base in dark themes, in light ones too.
    <div className="h-full min-h-0 bg-sidebar" style={themeColours}>
      <div className="flex h-full min-h-0 flex-col text-foreground">
        <GitGraphToolbar
          controls={<GitGraphShapeControls {...shapeProps} />}
          mergeControls={<GitGraphShapeControls {...shapeProps} part="merges" />}
          density={density}
          onDensity={setDensity}
          names={prNames.names}
          onNames={prNames.setNames}
          landed={landedChoice}
          onToggleLanded={toggleLanded}
          pullRequestStatus={prNames.status}
          zoom={zoom}
          onZoom={stepZoom}
          loading={history.loading}
          onRefresh={() => prFilter.withPrs(history.refresh)}
          fetching={fetcher.fetching}
          onFetch={fetcher.fetch}
          head={jumps.head}
          main={jumps.main}
          develop={jumps.develop}
          refs={refs}
          onJump={jumps.jump}
          pendingJump={jumps.pending}
          notice={fetcher.error ? `Fetch failed: ${fetcher.error}` : jumps.notice}
          onClearNotice={fetcher.error ? fetcher.clearError : jumps.clearNotice}
          focusedBranch={density === 'branches' ? null : focusedBranch}
          onClearFocus={() => setFocusedBranch(null)}
          query={query}
          onQuery={setQuery}
          onFindNext={findNext}
          commitCount={history.items.length}
          hasMore={history.hasMore}
        />
        {hostIgnoresRefs && (
          <div className="shrink-0 border-b border-border px-3 py-1 text-xs text-muted-foreground">
            {translate(
              'local.gitGraph.olderHost',
              "This workspace's machine runs an older Orca, so only the current branch shows until it updates."
            )}
          </div>
        )}
        <GitGraphAuthorHuesProvider value={model.authorHues}>
          <GitGraphBranchColoursProvider value={model.branchColour}>
            <GitGraphPullRequestsProvider value={prContext}>
              <GitGraphRowSpacingProvider value={rowSpacing}>
                <div className="flex min-h-0 flex-1" style={{ zoom }}>
                  <div ref={columnRef} className="flex min-w-0 flex-1 flex-col">
                    <GitGraphHeaderRow
                      layout={layout}
                      onResize={setWidth}
                      onReset={resetWidth}
                      onToggleColumn={toggleColumn}
                      descriptionLabel={density === 'branches' ? 'Branches and merges' : undefined}
                    />
                    <div
                      ref={listRef}
                      role="grid"
                      tabIndex={0}
                      data-git-graph-list
                      className="min-h-0 flex-1 overflow-y-auto outline-none scrollbar-sleek"
                      onScroll={onScroll}
                      onPointerMove={hoverGuard.onPointerMove}
                      onKeyDown={onKeyDown}
                    >
                      {history.error && (
                        <div className="px-3 py-2 text-xs text-destructive">{history.error}</div>
                      )}
                      {!history.error && history.loading && model.rows.length === 0 && (
                        <div className="px-3 py-2 text-xs text-muted-foreground">
                          Loading graph…
                        </div>
                      )}
                      <GitGraphList
                        model={model}
                        layout={layout}
                        density={density}
                        worktreeId={worktreeId}
                        worktreePath={history.worktreePath}
                        repoId={repoKey}
                        ownerTarget={ownerTarget}
                        currentRefId={result?.currentRef?.id}
                        selectedId={expandedRow}
                        openCommitId={openCommit}
                        flashId={flashId}
                        focusedBranch={focusedBranch}
                        mergeTargets={marks.targets}
                        stackNames={stackNames}
                        onToggleRow={toggleRow}
                        onSelectCommit={selectCommit}
                        onOpenCommit={openCommitInRow}
                        onCloseCommit={() => setSelectedId(null)}
                        onFocusBranch={followBranch}
                        onCommitAction={handleCommitAction}
                      />
                      {history.hasMore && model.rows.length > 0 && (
                        <div className="px-3 py-2 text-xs text-muted-foreground">
                          {history.error ? (
                            <Button variant="ghost" size="xs" onClick={history.loadMore}>
                              {translate('local.gitGraph.retryPage', 'Try again')}
                            </Button>
                          ) : (
                            translate('local.gitGraph.loadingMore', 'Loading older commits…')
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </GitGraphRowSpacingProvider>
            </GitGraphPullRequestsProvider>
          </GitGraphBranchColoursProvider>
        </GitGraphAuthorHuesProvider>
      </div>
    </div>
  )
}

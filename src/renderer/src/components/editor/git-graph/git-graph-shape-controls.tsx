// Local (glass build): the Git Graph toolbar's controls over which branches it draws and how:
// the branch picker, the Left lanes menu, the "Merges into" toggles (Paweł, 2026-11-17: "a way to
// quickly highlight all merges to development and to main") and Stack names (Paweł: "a way to
// hide all branch names if more than one belong in one position").
import React, { useCallback, useEffect, useState } from 'react'
import { GitMerge, Layers, Rows2, Rows3, Rows4 } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { graphColor } from '@/components/right-sidebar/source-control/sync/git-history-graph-svg'
import type {
  GitHistoryItemRef,
  GitHistoryRefs
} from '../../../../../shared/git/history/git-history-types'
import { GitGraphBranchSelect } from './git-graph-branch-select'
import { GitGraphLaneOrder } from './git-graph-lane-order'
import { gitGraphBranchName } from './git-graph-lane-names'
import { isGitGraphMergeInto } from './use-git-graph-merge-marks'
import type { GitGraphRows } from './use-git-graph-rows'
import { GIT_GRAPH_ROW_SPACINGS } from './git-graph-row-spacing'
import type { GitGraphBranchState, GitGraphBranchStateRule } from './git-graph-pr-branches'

const STACK_STORAGE_KEY = 'orca.gitGraph.stackNames'

/** Several names on one commit show as one, with "+N" (on until turned off). */
export function useGitGraphStackNames(): [boolean, () => void] {
  const [stack, setStack] = useState(() => {
    try {
      return window.localStorage.getItem(STACK_STORAGE_KEY) !== 'false'
    } catch {
      return true
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem(STACK_STORAGE_KEY, String(stack))
    } catch {
      // Storage unavailable: the choice lasts for this tab only.
    }
  }, [stack])
  const toggle = useCallback(() => setStack((current) => !current), [])
  return [stack, toggle]
}

function Toggle({
  on,
  title,
  onClick,
  children
}: {
  on: boolean
  title: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs whitespace-nowrap',
        on
          ? 'border-ring bg-accent text-accent-foreground'
          : 'border-border text-foreground/85 hover:text-foreground'
      )}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** More lines in the icon, closer rows: Close 4, Wide 3, Wider 2. */
function RowSpacingIcon({ space }: { space: number }): React.JSX.Element {
  const Icon = space >= 16 ? Rows2 : space >= 8 ? Rows3 : Rows4
  return <Icon className="size-3.5" />
}

export function GitGraphShapeControls({
  refs,
  refsFilter,
  onRefsFilter,
  headRefId,
  pinned,
  customPinned,
  onPinned,
  onResetPinned,
  model,
  mergeTargets,
  onToggleMerge,
  stackNames,
  onToggleStackNames,
  branchStates,
  onBranchStates,
  stateRule,
  rowSpacing,
  onRowSpacing,
  part = 'shape'
}: {
  refs: readonly GitHistoryItemRef[]
  refsFilter: GitHistoryRefs
  onRefsFilter: (next: GitHistoryRefs) => void
  headRefId?: string
  pinned: string[]
  customPinned: boolean
  onPinned: (names: string[]) => void
  onResetPinned: () => void
  /** The graph's rows, lane names and colours: merges into each pinned branch are counted here. */
  model: Pick<GitGraphRows, 'rows' | 'laneNames' | 'colourOf'>
  mergeTargets: string[]
  onToggleMerge: (branch: string) => void
  stackNames: boolean
  onToggleStackNames: () => void
  /** The branch picker's PR filter (git-graph-pr-branches.ts). */
  branchStates: GitGraphBranchState[]
  onBranchStates: (next: GitGraphBranchState[]) => void
  stateRule: GitGraphBranchStateRule
  /** Space between commit rows (git-graph-row-spacing.ts). */
  rowSpacing: number
  onRowSpacing: (spacing: number) => void
  /** `shape`: which branches and how (the first toolbar line); `merges`: the "Merges into" toggles. */
  part?: 'shape' | 'merges'
}): React.JSX.Element {
  const colourOf = model.colourOf
  if (part === 'merges') {
    // Loaded merges into each pinned branch.
    const mergeCounts = new Map(
      pinned.map((branch) => [
        branch,
        model.rows.filter((row) => isGitGraphMergeInto(row, model.laneNames, [branch])).length
      ])
    )
    return (
      <>
        {pinned.length > 0 && (
          <span className="inline-flex items-center gap-1 text-xs text-foreground/80">
            <GitMerge className="size-3.5" />
            Merges into
            {pinned.map((branch) => (
              <Toggle
                key={branch}
                on={mergeTargets.includes(branch)}
                title={`Highlight every merge into ${branch}: merge commits and pull requests squashed onto it. n and Shift+N step through them`}
                onClick={() => onToggleMerge(branch)}
              >
                <span
                  aria-hidden
                  className="size-1.5 rounded-full"
                  style={{ background: graphColor(colourOf(branch)) }}
                />
                {branch}
                <span className="tabular-nums opacity-70">{mergeCounts.get(branch) ?? 0}</span>
              </Toggle>
            ))}
          </span>
        )}
      </>
    )
  }
  const branchNames = [
    ...new Set(refs.map((ref) => gitGraphBranchName(ref)).filter((name) => !!name))
  ] as string[]
  return (
    <>
      <GitGraphBranchSelect
        refs={refs}
        value={refsFilter}
        pinned={pinned}
        headRefId={headRefId}
        onChange={onRefsFilter}
        states={branchStates}
        onStates={onBranchStates}
        stateRule={stateRule}
      />
      <GitGraphLaneOrder
        pinned={pinned}
        custom={customPinned}
        branches={branchNames}
        colourOf={colourOf}
        onChange={onPinned}
        onReset={onResetPinned}
      />
      {/* Icons, not words (Paweł, 2026-12-03: "some buttons with text can be icons"), so the
          toolbar fits two lines; the tooltip names each. */}
      <Toggle
        on={stackNames}
        title="Stack names: several branch names on one commit show as one name and +N"
        onClick={onToggleStackNames}
      >
        <Layers className="size-3.5" />
      </Toggle>
      <span className="inline-flex shrink-0 items-center text-xs text-foreground/80">
        <span
          role="group"
          aria-label="Space between commit rows"
          className="flex items-center rounded-md border border-border p-0.5"
        >
          {GIT_GRAPH_ROW_SPACINGS.map((spacing) => (
            <button
              key={spacing.space}
              type="button"
              aria-pressed={rowSpacing === spacing.space}
              aria-label={`Rows: ${spacing.label}`}
              title={`Rows: ${spacing.label}. ${spacing.title}`}
              className={cn(
                'flex h-5 items-center rounded px-1',
                rowSpacing === spacing.space
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              onClick={() => onRowSpacing(spacing.space)}
            >
              <RowSpacingIcon space={spacing.space} />
            </button>
          ))}
        </span>
      </span>
    </>
  )
}

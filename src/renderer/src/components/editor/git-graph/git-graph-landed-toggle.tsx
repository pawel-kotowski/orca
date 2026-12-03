// Local (glass build): the Branches view's switch between one row per landed PR and every line as
// drawn (Paweł, 2026-12-03: a PR merged with a merge commit showed twice, its merge and its
// branch's tip; then "add one button that switches between your proposal 1 and current view").
// On, a merge whose taken-in line is only that PR's commits draws no line to them; they fold into
// the merge's row (git-graph-outline.ts), and merged PRs' branches are left out as if Merged were
// unticked, so a squash-merged PR is its squash commit alone. Off until turned on.
import React, { useCallback, useState } from 'react'
import { FoldVertical } from 'lucide-react'
import { cn } from '@/lib/class-names'

const STORAGE_KEY = 'orca.gitGraph.landedRows'

export function useGitGraphLandedRows(): [boolean, () => void] {
  const [landed, setLanded] = useState(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const toggle = useCallback(() => {
    setLanded((current) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, String(!current))
      } catch {
        // The choice lasts for this tab only.
      }
      return !current
    })
  }, [])
  return [landed, toggle]
}

export function GitGraphLandedToggle({
  on,
  onToggle
}: {
  on: boolean
  onToggle: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="One row per landed PR"
      title={
        on
          ? 'One row per landed PR: a merged PR is the one row where it landed, its commits behind its count; merged PR branches are hidden. Click to draw every line again'
          : 'Every line as drawn. Click for one row per landed PR: a merged PR becomes the one row where it landed, its commits behind its count'
      }
      className={cn(
        'flex h-7 shrink-0 items-center rounded-md border px-1.5',
        on
          ? 'border-ring bg-accent text-accent-foreground'
          : 'border-border text-muted-foreground hover:text-foreground'
      )}
      onClick={onToggle}
    >
      <FoldVertical className="size-3.5" />
    </button>
  )
}

// Local (glass build): the Branches view's switch for showing each landed PR's title once (Paweł,
// 2026-12-03: a PR merged with a merge commit read twice, its merge and its branch's tip, and a
// squash-merged one twice, its squash and its leftover branch; "add one button that switches", then
// "i meant redundant text rather, lines can stay"). On, every line stays drawn; a merged PR's
// branch reads "#N" alone where the row it landed on is in view (use-git-graph-pr-context-value.ts).
// Off until turned on.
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
      aria-label="Each landed PR's title once"
      title={
        on
          ? "Each landed PR's title once: a merged PR's branch reads #N, its title on the row where it landed. Click to show every title"
          : "Every title shown. Click to show each landed PR's title once: a merged PR's branch reads #N, its title on the row where it landed"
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

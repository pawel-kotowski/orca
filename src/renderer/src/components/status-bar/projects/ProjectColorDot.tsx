// Local (glass build): a project's colour as the status bar's project buttons draw it.
import React from 'react'
import { cn } from '@/lib/class-names'
import type { Repo } from '../../../../../shared/repository/repo-types'

/** The project's own badge colour (Settings → project), as a filled dot. */
export function ProjectColorDot({
  repo,
  className
}: {
  repo: Pick<Repo, 'badgeColor'>
  className?: string
}): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      data-status-bar-project-dot=""
      className={cn('block size-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: repo.badgeColor }}
    />
  )
}

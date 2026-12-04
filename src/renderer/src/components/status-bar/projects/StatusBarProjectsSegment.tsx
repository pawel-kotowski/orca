// Local (glass build): the status bar's project buttons. Each pinned Git project is a button that opens
// its Git Graph; one list button holds every project, with a pin toggle per row and the display choice.
import React, { useState } from 'react'
import { GitGraph } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { openProjectGitGraph } from '@/lib/source-control/graph/project-git-graph-local'
import { statusBarProjectKey } from '../../../../../shared/status-bar/status-bar-projects-local'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../composition/status-bar-context-menu-policy'
import { StatusBarProjectsList } from './StatusBarProjectsList'
import { useStatusBarProjects } from './use-status-bar-projects-local'
import { ProjectColorDot } from './ProjectColorDot'

function PinnedProjectButton({
  repo,
  colorOnly
}: {
  repo: Repo
  colorOnly: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('local.statusBarProjects.openGraph', 'Git Graph of {{project}}', {
    project: repo.displayName
  })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-status-bar-project={statusBarProjectKey(repo)}
          className={cn(
            'inline-flex shrink-0 cursor-pointer items-center rounded text-muted-foreground outline-none hover:bg-accent/70 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring',
            colorOnly ? 'size-4 justify-center' : 'gap-1.5 px-1 py-0.5'
          )}
          onClick={() => void openProjectGitGraph(repo)}
        >
          <ProjectColorDot repo={repo} className={colorOnly ? 'size-2.5' : undefined} />
          {colorOnly ? null : <span className="text-xs">{repo.displayName}</span>}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

export function StatusBarProjectsSegment(): React.JSX.Element | null {
  const t = useTranslate()
  const projects = useStatusBarProjects()
  const [open, setOpen] = useState(false)
  if (!projects.shown || projects.all.length === 0) {
    return null
  }
  const colorOnly = projects.display === 'color'
  const count = projects.unpinned.length
  const listLabel =
    count > 0
      ? t('local.statusBarProjects.listCount', 'Projects: {{count}} more', { count })
      : t('local.statusBarProjects.list', 'Projects')
  return (
    <div
      role="group"
      aria-label={t('local.statusBarProjects.title', 'Project Git Graphs')}
      data-status-bar-projects=""
      className={cn('inline-flex items-center', colorOnly ? 'gap-1' : 'gap-0.5')}
    >
      {projects.pinned.map((repo) => (
        <PinnedProjectButton key={statusBarProjectKey(repo)} repo={repo} colorOnly={colorOnly} />
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={listLabel}
                data-status-bar-projects-list-button=""
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-muted-foreground outline-none hover:bg-accent/70 focus-visible:ring-1 focus-visible:ring-ring"
              >
                <GitGraph className="size-3" />
                {count > 0 ? <span className="text-2xs tabular-nums">{count}</span> : null}
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6}>
            {listLabel}
          </TooltipContent>
        </Tooltip>
        <PopoverContent
          {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
          side="top"
          align="start"
          sideOffset={8}
          wheelScroll
          className="flex max-h-[min(32rem,calc(100vh-4rem))] w-[min(20rem,calc(100vw-1rem))] flex-col p-1"
        >
          <StatusBarProjectsList projects={projects} onOpened={() => setOpen(false)} />
        </PopoverContent>
      </Popover>
    </div>
  )
}

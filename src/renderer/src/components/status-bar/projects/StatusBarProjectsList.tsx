// Local (glass build): the list behind the status bar's projects button. Every Git project in the project
// list's order: a click on a row opens its Git Graph, the pin pins or unpins it without opening anything,
// and the footer picks how pinned projects show in the bar.
import React from 'react'
import { Pin } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { openProjectGitGraph } from '@/lib/source-control/graph/project-git-graph-local'
import {
  statusBarProjectKey,
  type StatusBarProjectsDisplay
} from '../../../../../shared/status-bar/status-bar-projects-local'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { ProjectColorDot } from './ProjectColorDot'
import type { StatusBarProjects } from './use-status-bar-projects-local'

function ProjectRow({
  repo,
  pinned,
  onOpen,
  onPin
}: {
  repo: Repo
  pinned: boolean
  onOpen: () => void
  onPin: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const pinLabel = pinned
    ? t('local.statusBarProjects.unpin', 'Unpin {{project}} from the status bar', {
        project: repo.displayName
      })
    : t('local.statusBarProjects.pin', 'Pin {{project}} to the status bar', {
        project: repo.displayName
      })
  return (
    <div
      data-status-bar-projects-row={statusBarProjectKey(repo)}
      data-pinned={pinned ? '' : undefined}
      className="group flex items-center gap-1 rounded-sm hover:bg-accent/70"
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={onOpen}
      >
        <ProjectColorDot repo={repo} className="size-2.5" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{repo.displayName}</span>
      </button>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={pinLabel}
            aria-pressed={pinned}
            data-status-bar-projects-pin=""
            className={cn(
              'mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring',
              pinned ? 'text-foreground' : 'text-muted-foreground/60 hover:text-foreground'
            )}
            onClick={onPin}
          >
            <Pin className={cn('size-3.5', pinned && 'fill-current')} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={6}>
          {pinLabel}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

function DisplayChoice({
  display,
  onChange
}: {
  display: StatusBarProjectsDisplay
  onChange: (display: StatusBarProjectsDisplay) => void
}): React.JSX.Element {
  const t = useTranslate()
  const choices: { value: StatusBarProjectsDisplay; label: string }[] = [
    { value: 'name', label: t('local.statusBarProjects.displayName', 'Name and colour') },
    { value: 'color', label: t('local.statusBarProjects.displayColor', 'Colour only') }
  ]
  return (
    <div
      role="radiogroup"
      aria-label={t('local.statusBarProjects.display', 'Pinned projects show')}
      className="flex items-center gap-2 px-2 py-1.5"
    >
      <span className="text-xs text-muted-foreground">
        {t('local.statusBarProjects.displayShort', 'Show')}
      </span>
      <div className="flex flex-1 rounded-md border border-border p-0.5">
        {choices.map((choice) => (
          <button
            key={choice.value}
            type="button"
            role="radio"
            aria-checked={display === choice.value}
            data-status-bar-projects-display={choice.value}
            className={cn(
              'flex-1 cursor-pointer rounded-sm px-2 py-0.5 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring',
              display === choice.value
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
            onClick={() => onChange(choice.value)}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function StatusBarProjectsList({
  projects,
  onOpened
}: {
  projects: StatusBarProjects
  onOpened: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const pinnedKeys = new Set(projects.pinned.map(statusBarProjectKey))
  return (
    <>
      <div className="px-2 pt-1.5 pb-1 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
        {t('local.statusBarProjects.title', 'Project Git Graphs')}
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        {projects.all.map((repo) => {
          const pinned = pinnedKeys.has(statusBarProjectKey(repo))
          return (
            <ProjectRow
              key={statusBarProjectKey(repo)}
              repo={repo}
              pinned={pinned}
              onOpen={() => {
                onOpened()
                void openProjectGitGraph(repo)
              }}
              onPin={() => projects.setPinned(repo, !pinned)}
            />
          )
        })}
      </div>
      <div className="mt-1 border-t border-border pt-1">
        <DisplayChoice display={projects.display} onChange={projects.setDisplay} />
      </div>
    </>
  )
}

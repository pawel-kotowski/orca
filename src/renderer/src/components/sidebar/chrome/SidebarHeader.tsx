import React, { Suspense, useId } from 'react'
import { toggleActivityView } from '@/lib/activity-workbench-visibility'
import { useTranslation } from 'react-i18next'
import { ActivityCardPartsBarToggle, SidebarNavToggle } from '../sidebar-nav-visibility'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { useAgentBucketCounts } from '@/components/dashboard/bucket-counts/useAgentBucketCounts'
import { SidebarHeaderActions } from './sidebar-header-actions'
import { SidebarSectionHeader } from '../SidebarSectionHeader'
import { PROJECTS_SECTION_GROUP_KEY } from '../../../../../shared/sidebar-list/sections/group-keys'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Bell } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { resolveWorkspaceGroupBy } from '../../../../../shared/workspace-view/workspace-view-options'

const LazyAgentsSidebarIntroPopoverContent = lazyWithRetry(
  () =>
    import('./AgentsSidebarIntroPopoverContent').then((module) => ({
      default: module.AgentsSidebarIntroPopoverContent
    })),
  { reloadKey: 'agents-sidebar-intro-popover-content' }
)

type SidebarHeaderProps = {
  /** Rail on: Activity opens from the rail, so the header has no bell and is titled Activity while it shows. */
  activityInbox?: boolean
  activityBadgeTarget?: React.Ref<HTMLSpanElement>
  /** Receives the activity summary ("Needs You: 3") while the bell's tooltip is open. */
  activityTooltipTarget?: React.Ref<HTMLSpanElement>
  onWorkspaceBoardMenuOpenChange: (open: boolean) => void
  activityOptionsTarget?: React.Ref<HTMLDivElement>
  /** Rail on: Activity portals its row count here, after the title. */
  activityCountTarget?: React.Ref<HTMLSpanElement>
  /** Only with Bots present, so the sidebar never folds down to nothing. */
  collapsible?: boolean
  projectsCollapseTarget?: React.Ref<HTMLDivElement>
}

const SidebarHeader = React.memo(function SidebarHeader({
  activityInbox = false,
  activityBadgeTarget,
  activityTooltipTarget,
  onWorkspaceBoardMenuOpenChange,
  activityOptionsTarget,
  activityCountTarget,
  collapsible = false,
  projectsCollapseTarget
}: SidebarHeaderProps) {
  const t = useTranslate()
  // Subscribe this memoized header to locale changes before using translate().
  useTranslation()
  const sidebarBody = useAppStore((s) => s.sidebarBody ?? 'workspaces')
  const groupBy = useAppStore(resolveWorkspaceGroupBy)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const agentsViewActive = sidebarBody === 'agents'
  // Why (local build): only the bell's ring reads these; the badge counts come from the Activity list.
  const counts = useAgentBucketCounts()
  const activityBadgeId = useId()
  const agentsSidebarIntroShown = useAppStore((s) => s.settings?.agentsSidebarIntroShown === true)
  const migratedFromExperimental = useAppStore(
    (s) => s.settings?.agentsSidebarMigratedFromExperimental === true
  )
  const introTitleId = useId()
  const introDescriptionId = useId()
  // Existing users who opted into the former Experimental Agents view get one explanation.
  const introOpen = migratedFromExperimental && !agentsSidebarIntroShown && !activityInbox
  const hasOpenedIntro = useLatchedOpen(introOpen)
  const acknowledgeIntro = React.useCallback(() => {
    void updateSettings?.({ agentsSidebarIntroShown: true })
  }, [updateSettings])
  const projectsCollapsed = useAppStore(
    (s) => collapsible && s.collapsedGroups.has(PROJECTS_SECTION_GROUP_KEY)
  )
  const toggleCollapsedGroup = useAppStore((s) => s.toggleCollapsedGroup)
  const inboxShowing = activityInbox && agentsViewActive
  const sidebarTitle = inboxShowing
    ? t('appRail.activity', 'Activity')
    : groupBy === 'repo'
      ? t('dashboard.sidebar.projects', 'Projects')
      : t('dashboard.sidebar.workspaces', 'Workspaces')
  const activityLabel = t(
    agentsViewActive ? 'dashboard.sidebar.closeActivity' : 'dashboard.sidebar.openActivity',
    agentsViewActive ? 'Turn off activity view' : 'View activity'
  )

  const fold = collapsible
    ? {
        collapsed: projectsCollapsed,
        label: projectsCollapsed
          ? t('sidebar.projectsSection.expand', 'Expand {{title}}', { title: sidebarTitle })
          : t('sidebar.projectsSection.collapse', 'Collapse {{title}}', {
              title: sidebarTitle
            }),
        onToggle: () => toggleCollapsedGroup(PROJECTS_SECTION_GROUP_KEY)
      }
    : undefined

  return (
    <SidebarSectionHeader
      title={sidebarTitle}
      sectionId={inboxShowing ? 'activity' : groupBy === 'repo' ? 'projects' : 'workspaces'}
      fold={fold}
      tourTarget={groupBy === 'repo' && !inboxShowing ? 'projects-collapse-all' : undefined}
      // WorktreeList portals the collapse-all toggle here; it owns the rendered project rows.
      titleAccessory={
        <>
          <SidebarNavToggle />
          {agentsViewActive ? <ActivityCardPartsBarToggle /> : null}
          <div
            ref={projectsCollapseTarget}
            className="relative flex shrink-0 items-center empty:hidden"
          />
        </>
      }
      summary={
        inboxShowing ? (
          <span ref={activityCountTarget} className="flex shrink-0 items-center empty:hidden" />
        ) : undefined
      }
      actions={
        <>
          {activityInbox ? null : (
            <Popover
              open={introOpen}
              onOpenChange={(open) => {
                if (!open) {
                  acknowledgeIntro()
                }
              }}
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex shrink-0">
                    <PopoverAnchor asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className={cn(
                          'w-8 text-muted-foreground',
                          agentsViewActive &&
                            'bg-foreground/10 text-foreground hover:bg-foreground/15 dark:hover:bg-foreground/15'
                        )}
                        aria-label={activityLabel}
                        aria-pressed={agentsViewActive}
                        aria-describedby={activityBadgeId}
                        onClick={() => toggleActivityView()}
                      >
                        <span className="relative h-5 w-6 shrink-0">
                          {/* Why: the bell rings while an agent needs you. */}
                          <Bell
                            className={cn(
                              'absolute left-0 top-1 size-3',
                              counts.attention > 0 && 'agent-bell-ring'
                            )}
                          />
                          <span
                            id={activityBadgeId}
                            ref={activityBadgeTarget}
                            className="pointer-events-none absolute inset-0"
                          />
                        </span>
                      </Button>
                    </PopoverAnchor>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" sideOffset={6}>
                  {activityLabel}
                  <span ref={activityTooltipTarget} className="block empty:hidden" />
                </TooltipContent>
              </Tooltip>
              {hasOpenedIntro ? (
                <Suspense fallback={null}>
                  <LazyAgentsSidebarIntroPopoverContent
                    introTitleId={introTitleId}
                    introDescriptionId={introDescriptionId}
                    onAcknowledge={acknowledgeIntro}
                  />
                </Suspense>
              ) : null}
            </Popover>
          )}
          <SidebarHeaderActions
            onWorkspaceBoardMenuOpenChange={onWorkspaceBoardMenuOpenChange}
            agentsViewActive={agentsViewActive}
            inboxShowing={inboxShowing}
            activityOptionsTarget={activityOptionsTarget}
          />
        </>
      }
    />
  )
})

export default SidebarHeader

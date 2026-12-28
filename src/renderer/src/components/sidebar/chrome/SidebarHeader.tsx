import { showsThreadListOnly } from '#shared/settings/unified-sidebar-view'
import React, { useId } from 'react'
import { toggleActivityView } from '@/lib/activity-workbench-visibility'
import { ActivityCardPartsBarToggle, SidebarNavToggle } from '../sidebar-nav-visibility'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { useAgentBucketCounts } from '@/components/dashboard/bucket-counts/useAgentBucketCounts'
import { SidebarHeaderActions } from './sidebar-header-actions'
import { cancelPendingProjectsReveal } from '../worktree-list/navigation/pending-reveal-inputs'
import { SidebarSectionHeader } from '../SidebarSectionHeader'
import { PROJECTS_SECTION_GROUP_KEY } from '../../../../../shared/sidebar-list/sections/group-keys'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { preloadSidebarActivityList } from '@/components/activity/sidebar/sidebar-activity-list-preload'
import { Bell } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { lazyWithPreload } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { appStoreActions } from '@/store/actions'

const LazyAgentsSidebarIntroPopoverContent = lazyWithPreload(
  () =>
    import('./AgentsSidebarIntroPopoverContent').then((module) => ({
      default: module.AgentsSidebarIntroPopoverContent
    })),
  { reloadKey: 'agents-sidebar-intro-popover-content' }
)

type SidebarHeaderProps = {
  activityOnly?: boolean
  hideActivityBell?: boolean
  /** Rail on: Activity opens from the rail, so the header has no bell and is titled Activity while it shows. */
  activityInbox?: boolean
  activityBadgeTarget?: React.Ref<HTMLSpanElement>
  /** Receives the activity summary ("Needs You: 3") while the bell's tooltip is open. */
  activityTooltipTarget?: React.Ref<HTMLSpanElement>
  onWorkspaceBoardMenuOpenChange: (open: boolean) => void
  activityOptionsTarget?: React.Ref<HTMLDivElement>
  /** Rail on: Activity portals its row count here, after the title. */
  activityCountTarget?: React.Ref<HTMLSpanElement>
  /** Only with Bots present in main, or in popped-out windows where the header stays visible when folded. */
  collapsible?: boolean
  /** Enables dragging to reorder top-level sections; defaults to `collapsible`. */
  reorderable?: boolean
  /** Omit top margin when sitting directly under a popped-out window toolbar. */
  flushTop?: boolean
  projectsCollapseTarget?: React.Ref<HTMLDivElement>
  /** True inside a project window: fixes + creation to this project. */
  projectScoped?: boolean
  /** True inside a popped-out workspace or project window: hides app-wide controls (Activity bell, Add project). */
  windowScoped?: boolean
}

const SidebarHeader = React.memo(function SidebarHeader({
  activityOnly = false,
  hideActivityBell = false,
  activityInbox = false,
  activityBadgeTarget,
  activityTooltipTarget,
  onWorkspaceBoardMenuOpenChange,
  activityOptionsTarget,
  activityCountTarget,
  collapsible = false,
  reorderable,
  flushTop = false,
  projectsCollapseTarget,
  projectScoped = false,
  windowScoped = false
}: SidebarHeaderProps) {
  const t = useTranslate()
  const scopedWindow = projectScoped || windowScoped
  const sidebarBody = useAppStoreKey('sidebarBody', (sidebarBody) =>
    scopedWindow ? 'workspaces' : (sidebarBody ?? 'workspaces')
  )
  const groupBy = useAppStoreKey('groupBy')
  const updateSettings = appStoreActions.updateSettings
  const unified = useAppStoreKey(
    'settings',
    (settings) => !scopedWindow && settings?.experimentalUnifiedSidebar === true
  )
  const threadListOnly = useAppStoreKey(
    'settings',
    (settings) => !scopedWindow && showsThreadListOnly(settings)
  )
  const agentsViewActive = (!unified || activityInbox) && sidebarBody === 'agents'
  // Why (local build): only the bell's ring reads these; the badge counts come from the Activity list.
  const counts = useAgentBucketCounts()
  const activityBadgeId = useId()
  const agentsSidebarIntroShown = useAppStoreKey(
    'settings',
    (settings) => settings?.agentsSidebarIntroShown === true
  )
  const migratedFromExperimental = useAppStoreKey(
    'settings',
    (settings) => settings?.agentsSidebarMigratedFromExperimental === true
  )
  const introTitleId = useId()
  const introDescriptionId = useId()
  // Existing users who opted into the former Experimental Agents view get one explanation.
  const introOpen =
    !unified &&
    migratedFromExperimental &&
    !agentsSidebarIntroShown &&
    !activityInbox &&
    !scopedWindow
  const hasOpenedIntro = useLatchedOpen(introOpen)
  const acknowledgeIntro = React.useCallback(() => {
    void updateSettings?.({ agentsSidebarIntroShown: true })
  }, [updateSettings])
  const projectsCollapsed = useAppStoreKey(
    'collapsedGroups',
    (collapsedGroups) => collapsible && collapsedGroups.has(PROJECTS_SECTION_GROUP_KEY)
  )
  const toggleCollapsedGroup = appStoreActions.toggleCollapsedGroup
  const inboxShowing = !scopedWindow && activityInbox && agentsViewActive
  const sidebarTitle = inboxShowing
    ? t('appRail.activity', 'Activity')
    : threadListOnly
      ? t('threads.title', 'Threads')
      : scopedWindow && groupBy !== 'repo'
        ? t('dashboard.sidebar.workspaces', 'Workspaces')
        : t('dashboard.sidebar.projects', 'Projects')
  const activityLabel = t(
    agentsViewActive ? 'dashboard.sidebar.closeActivity' : 'dashboard.sidebar.openActivity',
    agentsViewActive ? 'Turn off activity view' : 'View activity'
  )

  const activityBell =
    unified || activityInbox || scopedWindow || hideActivityBell ? null : (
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
                  variant={agentsViewActive ? 'muted-field-icon' : 'ghost-muted'}
                  size="icon-xs"
                  className="relative"
                  onPointerEnter={preloadSidebarActivityList}
                  onFocus={preloadSidebarActivityList}
                  aria-label={activityLabel}
                  aria-pressed={agentsViewActive}
                  aria-describedby={activityBadgeId}
                  // Local: the activity button goes straight back to the tabs view (activity-workbench-visibility).
                  onClick={() => toggleActivityView()}
                >
                  {/* Why (local build): the bell rings while an agent needs you. */}
                  <Bell className={cn('size-3.5', counts.attention > 0 && 'agent-bell-ring')} />
                  <span
                    id={activityBadgeId}
                    ref={activityBadgeTarget}
                    className="pointer-events-none absolute inset-0"
                  />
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
          <LazyAgentsSidebarIntroPopoverContent.WithFallback
            fallback={null}
            recoveryEnabled={introOpen}
            introTitleId={introTitleId}
            introDescriptionId={introDescriptionId}
            onAcknowledge={acknowledgeIntro}
          />
        ) : null}
      </Popover>
    )
  if (activityOnly) {
    return activityBell
  }

  const fold = collapsible
    ? {
        collapsed: projectsCollapsed,
        label: projectsCollapsed
          ? t('sidebar.projectsSection.expand', 'Expand {{title}}', { title: sidebarTitle })
          : t('sidebar.projectsSection.collapse', 'Collapse {{title}}', {
              title: sidebarTitle
            }),
        onToggle: () => {
          if (!projectsCollapsed) {
            cancelPendingProjectsReveal()
          }
          toggleCollapsedGroup(PROJECTS_SECTION_GROUP_KEY)
        }
      }
    : undefined

  return (
    <SidebarSectionHeader
      customizeSection={scopedWindow || agentsViewActive ? undefined : 'projects'}
      title={sidebarTitle}
      sectionId={inboxShowing ? 'activity' : groupBy === 'repo' ? 'projects' : 'workspaces'}
      // Local build: sections keep their places (Bots at the bottom), so dragging only when asked.
      reorderable={reorderable}
      flushTop={flushTop}
      fold={fold}
      tourTarget={groupBy === 'repo' && !inboxShowing ? 'projects-collapse-all' : undefined}
      // Removing the portal target also dismisses the collapse-all tour when folded.
      titleAccessory={
        <>
          <SidebarNavToggle />
          {agentsViewActive ? <ActivityCardPartsBarToggle /> : null}
          {projectsCollapsed ? null : (
            <div
              ref={projectsCollapseTarget}
              className="relative flex shrink-0 items-center empty:hidden"
            />
          )}
        </>
      }
      summary={
        inboxShowing ? (
          <span ref={activityCountTarget} className="flex shrink-0 items-center empty:hidden" />
        ) : undefined
      }
      actions={
        <SidebarHeaderActions
          onWorkspaceBoardMenuOpenChange={onWorkspaceBoardMenuOpenChange}
          agentsViewActive={agentsViewActive}
          inboxShowing={inboxShowing}
          activityOptionsTarget={activityOptionsTarget}
          projectScoped={projectScoped}
          windowScoped={scopedWindow}
          activityBell={activityBell}
          createInSearchRow={unified}
          threadListOnly={threadListOnly}
          folded={projectsCollapsed}
        />
      }
    />
  )
})

export default SidebarHeader

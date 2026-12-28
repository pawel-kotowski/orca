import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { PROJECTS_SECTION_GROUP_KEY } from '#shared/sidebar-list/sections/group-keys'
import type { SidebarSection } from '#shared/sidebar-section-order'
import { sidebarSectionVisibility } from './sidebar-section-visibility'

// Local build: sections keep fixed places (Projects, Threads, Bots) and nothing is draggable.
const FIXED_ORDER: SidebarSection[] = ['projects', 'threads', 'bots']

/** Which of Bots, Projects and Threads the sidebar shows, in what order, and which one stands alone. */
export function useSidebarSectionLayout({
  settings,
  popoutWindow,
  showingAgents
}: {
  settings: GlobalSettings | null
  /** Project, tab and secondary windows ignore the section choices. */
  popoutWindow: boolean
  showingAgents: boolean
}) {
  const botsEnabled = useAppStoreFields(['settings', 'orcaProfileAuthStatus'], selectBotsEnabled)
  const chosen = sidebarSectionVisibility(settings, botsEnabled)
  const sectionsShown = !popoutWindow && !showingAgents
  // Local build: Bots sits at the bottom of the activity view too; a popped-out window never shows it.
  const botsShown = !popoutWindow && chosen.bots
  const threadsShown = sectionsShown && chosen.threads
  const projectsHidden = sectionsShown && !chosen.projects
  // Projects folds only when Bots is shown, so turning bots off always brings the list back.
  const projectsCollapsed = useAppStoreKey(
    'collapsedGroups',
    (groups) =>
      projectsHidden || (botsShown && !showingAgents && groups.has(PROJECTS_SECTION_GROUP_KEY))
  )
  return {
    order: FIXED_ORDER,
    projectsFirst: true,
    bots: { shown: botsShown, standalone: projectsHidden && !threadsShown },
    projects: {
      turnedOff: !popoutWindow && !chosen.projects,
      hidden: projectsHidden,
      collapsed: projectsCollapsed
    },
    threads: {
      /** Turned on, so its history stays mounted even while Agents covers the sections. */
      enabled: !popoutWindow && chosen.threads,
      shown: threadsShown,
      standalone: projectsHidden && !botsShown,
      /** Threads sits under Projects in the fixed order. */
      belowOpenSection: true
    }
  }
}

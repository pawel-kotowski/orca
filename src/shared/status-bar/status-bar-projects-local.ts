// Local (glass build): the status bar's project buttons. Each Git project Paweł pins is a button that
// opens its Git Graph; the rest sit in a list behind one button. Paweł, 2026-12-04: "add to my orca
// build buttons to bottom bar to git repos of my projects, with option to select which to pin, rest
// stays in expandable list, should go to git graph, with option to show name and be colored by project
// or just color".
import { getRepoHostIdentity } from '../repository/repo-host-identity'
import { isFolderRepo } from '../repository/repo-kind'
import type { Repo } from '../repository/repo-types'

/** `name`: a dot in the project colour and the name; `color`: the dot alone, the name in its tooltip. */
export type StatusBarProjectsDisplay = 'name' | 'color'

export type StatusBarProjectsSettings = {
  /** The segment is hidden from the bar (status bar right-click menu); absent = shown. */
  hidden?: boolean
  /** Pinned projects, by host-qualified repo identity (one machine's registration of a repo). */
  pinned?: string[]
  display?: StatusBarProjectsDisplay
}

export type StatusBarProjectsGlobalSettings = {
  statusBarProjects?: StatusBarProjectsSettings
}

type Settings = StatusBarProjectsGlobalSettings | null | undefined

/** One project's key in `pinned`: the same repo id on two machines pins separately. */
export function statusBarProjectKey(
  repo: Pick<Repo, 'id' | 'connectionId' | 'executionHostId'>
): string {
  return getRepoHostIdentity(repo)
}

/** Git projects in the order of Orca's project list; a plain folder has no graph. */
export function statusBarGitProjects(repos: readonly Repo[]): Repo[] {
  return repos.filter((repo) => !isFolderRepo(repo))
}

export function statusBarProjectsShown(settings: Settings): boolean {
  return settings?.statusBarProjects?.hidden !== true
}

export function statusBarProjectsDisplay(settings: Settings): StatusBarProjectsDisplay {
  return settings?.statusBarProjects?.display === 'color' ? 'color' : 'name'
}

export function statusBarPinnedKeys(settings: Settings): ReadonlySet<string> {
  const pinned = settings?.statusBarProjects?.pinned
  return new Set(Array.isArray(pinned) ? pinned.filter((key) => typeof key === 'string') : [])
}

/** Pinned and unpinned Git projects, each in the project list's order. */
export function splitStatusBarProjects(
  repos: readonly Repo[],
  settings: Settings
): { pinned: Repo[]; unpinned: Repo[] } {
  const keys = statusBarPinnedKeys(settings)
  const pinned: Repo[] = []
  const unpinned: Repo[] = []
  for (const repo of statusBarGitProjects(repos)) {
    ;(keys.has(statusBarProjectKey(repo)) ? pinned : unpinned).push(repo)
  }
  return { pinned, unpinned }
}

/**
 * The settings write that pins or unpins one project. Keys of projects Orca does not list right now
 * stay: a remote machine's projects drop out while it is offline and must come back pinned.
 */
export function statusBarProjectsPinUpdate(
  settings: Settings,
  repo: Pick<Repo, 'id' | 'connectionId' | 'executionHostId'>,
  pinned: boolean
): StatusBarProjectsGlobalSettings {
  const key = statusBarProjectKey(repo)
  const rest = [...statusBarPinnedKeys(settings)].filter((candidate) => candidate !== key)
  return {
    statusBarProjects: {
      ...settings?.statusBarProjects,
      pinned: pinned ? [...rest, key] : rest
    }
  }
}

export function statusBarProjectsDisplayUpdate(
  settings: Settings,
  display: StatusBarProjectsDisplay
): StatusBarProjectsGlobalSettings {
  return { statusBarProjects: { ...settings?.statusBarProjects, display } }
}

export function statusBarProjectsShownUpdate(
  settings: Settings,
  shown: boolean
): StatusBarProjectsGlobalSettings {
  return { statusBarProjects: { ...settings?.statusBarProjects, hidden: !shown } }
}

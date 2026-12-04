// Local (glass build): what the status bar's project buttons read and write. Pins, the display mode and
// the segment's visibility live in Orca's settings (`statusBarProjects`), so they survive restarts.
import { useMemo } from 'react'
import { useAppStore } from '@/store'
import {
  splitStatusBarProjects,
  statusBarGitProjects,
  statusBarProjectsDisplay,
  statusBarProjectsDisplayUpdate,
  statusBarProjectsPinUpdate,
  statusBarProjectsShown,
  statusBarProjectsShownUpdate,
  type StatusBarProjectsDisplay
} from '../../../../../shared/status-bar/status-bar-projects-local'
import type { Repo } from '../../../../../shared/repository/repo-types'

export type StatusBarProjects = {
  shown: boolean
  display: StatusBarProjectsDisplay
  /** Every Git project, in the project list's order. */
  all: Repo[]
  pinned: Repo[]
  unpinned: Repo[]
  setPinned: (repo: Repo, pinned: boolean) => void
  setDisplay: (display: StatusBarProjectsDisplay) => void
  setShown: (shown: boolean) => void
}

/** Writes read the store's settings at call time, so two quick clicks never undo each other. */
function writeSettings(
  update: (settings: ReturnType<typeof useAppStore.getState>['settings']) => object
): void {
  const state = useAppStore.getState()
  void state.updateSettings(update(state.settings))
}

const NO_REPOS: Repo[] = []

export function useStatusBarProjects(): StatusBarProjects {
  // Why the fallback: some tests mock the store without a project list.
  const repos = useAppStore((state) => state.repos) ?? NO_REPOS
  const settings = useAppStore((state) => state.settings)
  return useMemo(() => {
    const { pinned, unpinned } = splitStatusBarProjects(repos, settings)
    return {
      shown: statusBarProjectsShown(settings),
      display: statusBarProjectsDisplay(settings),
      all: statusBarGitProjects(repos),
      pinned,
      unpinned,
      setPinned: (repo, next) =>
        writeSettings((current) => statusBarProjectsPinUpdate(current, repo, next)),
      setDisplay: (display) =>
        writeSettings((current) => statusBarProjectsDisplayUpdate(current, display)),
      setShown: (shown) => writeSettings((current) => statusBarProjectsShownUpdate(current, shown))
    }
  }, [repos, settings])
}

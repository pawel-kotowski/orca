// Local (glass build): opening a project's Git Graph from outside its workspace (status bar project
// buttons, the bot Home's Git Graph button) must end with the graph on screen, whatever hid the main
// area: Escape in the activity view, the activity view as it opens, a click on the open workspace's
// card in the Projects view, or the floating workspace over it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../shared/repository/repo-types'

const state = vi.hoisted(() => ({
  sidebarBody: 'agents' as 'agents' | 'workspaces',
  activeWorktreeId: null as string | null,
  repos: [] as unknown[],
  worktreesByRepo: {} as Record<string, unknown[]>,
  floatingVisible: false
}))
const calls = vi.hoisted(() => ({
  activate: vi.fn(),
  openGitGraph: vi.fn(async (_id: string) => true),
  hideFloating: vi.fn(),
  toastError: vi.fn()
}))

vi.mock('@/store', () => ({
  useAppStore: Object.assign(() => undefined, { getState: () => state })
}))
vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorktree: calls.activate
}))
vi.mock('@/lib/source-control/graph/git-graph-tab', () => ({
  openGitGraph: calls.openGitGraph,
  gitGraphUpdateMessage: () => 'Update Orca on host'
}))
vi.mock('@/store/workspaces/floating/floating-workspace-panel-reveal', () => ({
  hideFloatingWorkspacePanel: () => {
    calls.hideFloating()
    state.floatingVisible = false
  }
}))
vi.mock('@/store/workspaces/floating/floating-workspace-panel-selector', () => ({
  selectFloatingWorkspacePanelVisible: () => state.floatingVisible
}))
vi.mock('sonner', () => ({ toast: { error: calls.toastError } }))

import { openProjectGitGraph } from './project-git-graph-local'
import { openBotMainProjectGitGraph } from '@/components/bots/main-project/bot-main-project-local'
import {
  activityHidesWorkbench,
  projectsHidesWorkbench,
  setActivityHidesWorkbench,
  setProjectsHidesWorkbench,
  toggleActivityView
} from '@/lib/activity-workbench-visibility'

const orca: Repo = {
  id: 'orca',
  path: '/p/orca',
  displayName: 'orca',
  badgeColor: '#f00',
  addedAt: 0
}

beforeEach(() => {
  vi.clearAllMocks()
  state.sidebarBody = 'agents'
  state.activeWorktreeId = null
  state.repos = [orca]
  state.worktreesByRepo = { orca: [{ id: 'orca::main', isMainWorktree: true }] }
  state.floatingVisible = false
  setActivityHidesWorkbench(false)
  setProjectsHidesWorkbench(false)
})
afterEach(() => {
  setActivityHidesWorkbench(false)
  setProjectsHidesWorkbench(false)
})

describe('opening a project Git Graph shows it', () => {
  it('after Escape hid the workspace in the activity view', async () => {
    state.activeWorktreeId = 'mos::main'
    setActivityHidesWorkbench(true)
    expect(await openProjectGitGraph(orca)).toBe('opened')
    expect(calls.openGitGraph).toHaveBeenCalledWith('orca::main')
    expect(activityHidesWorkbench()).toBe(false)
  })

  it('in the activity view right after it opens, before any card', async () => {
    state.sidebarBody = 'workspaces'
    ;(state as { setSidebarBody?: (b: 'agents') => void }).setSidebarBody = (body) => {
      state.sidebarBody = body
    }
    toggleActivityView()
    expect(activityHidesWorkbench()).toBe(true)
    await openProjectGitGraph(orca)
    expect(activityHidesWorkbench()).toBe(false)
  })

  it('when the project is the open workspace whose tabs a card click hid (Projects view)', async () => {
    state.sidebarBody = 'workspaces'
    state.activeWorktreeId = 'orca::main'
    setProjectsHidesWorkbench(true)
    await openProjectGitGraph(orca)
    expect(projectsHidesWorkbench()).toBe(false)
  })

  it('closes the floating workspace over the main area in the activity view', async () => {
    state.floatingVisible = true
    await openProjectGitGraph(orca)
    expect(calls.hideFloating).toHaveBeenCalledTimes(1)
    expect(activityHidesWorkbench()).toBe(false)
  })

  it('a project with no workspace leaves the view as it was', async () => {
    state.worktreesByRepo = {}
    setActivityHidesWorkbench(true)
    expect(await openProjectGitGraph(orca)).toBe('no-workspace')
    expect(activityHidesWorkbench()).toBe(true)
    expect(calls.toastError).toHaveBeenCalledWith('orca has no workspace open in Orca')
  })

  it("the bot Home's Git Graph button shows it too", async () => {
    setActivityHidesWorkbench(true)
    await openBotMainProjectGitGraph({ id: 'bot', hostId: 'local', mainProject: 'orca' })
    expect(calls.openGitGraph).toHaveBeenCalledWith('orca::main')
    expect(activityHidesWorkbench()).toBe(false)
  })
})

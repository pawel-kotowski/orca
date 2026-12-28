// Local (glass build): the bot Home's Git Graph button opens its main project's graph in that
// project's main workspace, and without a main project opens the setting instead.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  repos: [] as unknown[],
  worktreesByRepo: {} as Record<string, unknown[]>,
  setRightSidebarTab: vi.fn()
}))
const calls = vi.hoisted(() => ({
  activate: vi.fn(),
  openGitGraph: vi.fn(async () => true),
  place: vi.fn(),
  toastError: vi.fn()
}))

vi.mock('@/store', () => ({
  useAppStore: Object.assign((select: (s: typeof state) => unknown) => select(state), {
    getState: () => state
  })
}))
vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorktree: calls.activate
}))
vi.mock('@/lib/source-control/graph/git-graph-tab', () => ({
  openGitGraph: calls.openGitGraph,
  gitGraphUpdateMessage: () => 'Update Orca on host'
}))
vi.mock('../../../lib/bots/settings/bot-settings-place', () => ({
  setBotSettingsPlace: calls.place,
  botSettingsKey: (bot: { id: string }) => bot.id
}))
vi.mock('sonner', () => ({ toast: { error: calls.toastError } }))

import {
  botMainProject,
  botMainProjectChoices,
  botMainProjectWorkspace,
  openBotMainProjectGitGraph
} from './bot-main-project-local'

const repo = (id: string, kind?: 'git' | 'folder') => ({
  id,
  path: `/p/${id}`,
  displayName: id,
  badgeColor: '#000',
  addedAt: 0,
  ...(kind ? { kind } : {})
})
const worktree = (id: string, isMainWorktree: boolean) => ({ id, isMainWorktree })

beforeEach(() => {
  vi.clearAllMocks()
  state.repos = [repo('mac'), repo('notes', 'folder')]
  state.worktreesByRepo = {
    mac: [worktree('mac::feature', false), worktree('mac::main', true)]
  }
})

describe('bot main project', () => {
  it('offers Git projects only and reads an unknown or folder id as none', () => {
    expect(botMainProjectChoices(state.repos as never).map((r) => r.id)).toEqual(['mac'])
    expect(botMainProject({ mainProject: 'mac' }, state.repos as never)?.id).toBe('mac')
    expect(botMainProject({ mainProject: 'notes' }, state.repos as never)).toBeNull()
    expect(botMainProject({ mainProject: 'gone' }, state.repos as never)).toBeNull()
    expect(botMainProject({}, state.repos as never)).toBeNull()
  })

  it("picks the project's main checkout, else its first workspace", () => {
    expect(botMainProjectWorkspace(state.worktreesByRepo.mac as never)?.id).toBe('mac::main')
    expect(botMainProjectWorkspace([worktree('a', false)] as never)?.id).toBe('a')
    expect(botMainProjectWorkspace(undefined)).toBeNull()
  })

  it('shows the main checkout and opens its Git Graph', async () => {
    await openBotMainProjectGitGraph({ id: 'b1', hostId: 'local', mainProject: 'mac' })
    expect(calls.activate).toHaveBeenCalledWith('mac::main')
    expect(calls.openGitGraph).toHaveBeenCalledWith('mac::main')
    expect(calls.place).not.toHaveBeenCalled()
  })

  it('without a main project opens the setting with its picker open', async () => {
    await openBotMainProjectGitGraph({ id: 'b1', hostId: 'local' })
    expect(calls.place).toHaveBeenCalledWith('panel', {
      botKey: 'b1',
      page: null,
      focus: 'main-project'
    })
    expect(state.setRightSidebarTab).toHaveBeenCalledWith('bot-activity')
    expect(calls.openGitGraph).not.toHaveBeenCalled()
  })

  it('says so when the project has no workspace, and when the graph cannot open', async () => {
    state.worktreesByRepo = {}
    await openBotMainProjectGitGraph({ id: 'b1', hostId: 'local', mainProject: 'mac' })
    expect(calls.toastError).toHaveBeenCalledWith('mac has no workspace open in Orca')
    state.worktreesByRepo = { mac: [worktree('mac::main', true)] }
    calls.openGitGraph.mockResolvedValueOnce(false)
    await openBotMainProjectGitGraph({ id: 'b1', hostId: 'local', mainProject: 'mac' })
    expect(calls.toastError).toHaveBeenLastCalledWith('Update Orca on host')
  })
})

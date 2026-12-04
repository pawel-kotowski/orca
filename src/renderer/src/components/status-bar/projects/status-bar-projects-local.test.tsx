// @vitest-environment happy-dom
// Local (glass build): the status bar's project buttons. Pinned projects are buttons in the project
// list's order, the rest wait behind the list button, a click opens the project's Git Graph in its main
// workspace, and the display mode switches between name + colour and colour only.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { StatusBarProjectsSettings } from '../../../../../shared/status-bar/status-bar-projects-local'

const state = vi.hoisted(() => ({
  repos: [] as unknown[],
  worktreesByRepo: {} as Record<string, unknown[]>,
  settings: {} as { statusBarProjects?: StatusBarProjectsSettings },
  updateSettings: vi.fn(async (_update: object) => {})
}))
const calls = vi.hoisted(() => ({
  activate: vi.fn(),
  openGitGraph: vi.fn(async (_id: string) => true),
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
vi.mock('sonner', () => ({ toast: { error: calls.toastError } }))

import { TooltipProvider } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { StatusBarProjectsSegment } from './StatusBarProjectsSegment'
import { StatusBarProjectsMenuItems } from './StatusBarProjectsMenuItems'
import { statusBarProjectKey } from '../../../../../shared/status-bar/status-bar-projects-local'

const repo = (id: string, color: string, extra: Partial<Repo> = {}): Repo => ({
  id,
  path: `/p/${id}`,
  displayName: id,
  badgeColor: color,
  addedAt: 0,
  ...extra
})
const repos = [
  repo('orca', '#ff0000'),
  repo('notes', '#00ff00', { kind: 'folder' }),
  repo('mos', '#0000ff'),
  repo('aikros', '#ffaa00'),
  repo('empty', '#888888')
]
const key = (id: string): string => statusBarProjectKey(repos.find((r) => r.id === id)!)
const worktree = (id: string, isMainWorktree: boolean) => ({ id, isMainWorktree })

let container: HTMLDivElement
let root: Root

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => root.render(<TooltipProvider>{node}</TooltipProvider>))
}
const q = <T extends Element = HTMLElement>(selector: string): T[] => [
  ...document.body.querySelectorAll<T>(selector)
]
const barButtons = () =>
  q<HTMLButtonElement>('[data-status-bar-project]').map((b) => b.getAttribute('aria-label'))
/** Applies the last settings write to the mocked store, as the real store does. */
function applyLastWrite(): void {
  const update = state.updateSettings.mock.calls.at(-1)?.[0] as typeof state.settings
  state.settings = { ...state.settings, ...update }
}

beforeEach(() => {
  vi.clearAllMocks()
  state.repos = repos
  state.settings = {}
  state.worktreesByRepo = {
    orca: [worktree('orca::feature', false), worktree('orca::main', true)],
    mos: [worktree('mos::only', false)],
    aikros: [worktree('aikros::main', true)]
  }
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

describe('status bar project buttons', () => {
  it('with nothing pinned shows only the list button with the count of Git projects', async () => {
    await render(<StatusBarProjectsSegment />)
    expect(barButtons()).toEqual([])
    const list = q('[data-status-bar-projects-list-button]')
    expect(list).toHaveLength(1)
    expect(list[0]!.textContent).toBe('4')
    expect(list[0]!.getAttribute('aria-label')).toBe('Projects: 4 more')
  })

  it('shows pinned projects in the project list order, each with its name and colour dot', async () => {
    state.settings = { statusBarProjects: { pinned: [key('aikros'), key('orca')] } }
    await render(<StatusBarProjectsSegment />)
    expect(barButtons()).toEqual(['Git Graph of orca', 'Git Graph of aikros'])
    const first = q('[data-status-bar-project]')[0]!
    expect(first.textContent).toBe('orca')
    expect(
      first.querySelector<HTMLElement>('[data-status-bar-project-dot]')!.style.backgroundColor
    ).toMatch(/#ff0000|rgb\(255, 0, 0\)/)
    expect(q('[data-status-bar-projects-list-button]')[0]!.textContent).toBe('2')
  })

  it('colour only shows the dot alone, the name in its label', async () => {
    state.settings = { statusBarProjects: { pinned: [key('mos')], display: 'color' } }
    await render(<StatusBarProjectsSegment />)
    const button = q('[data-status-bar-project]')[0]!
    expect(button.textContent).toBe('')
    expect(button.getAttribute('aria-label')).toBe('Git Graph of mos')
    expect(button.querySelector('[data-status-bar-project-dot]')).not.toBeNull()
  })

  it("a pinned button opens the project's Git Graph in its main workspace", async () => {
    state.settings = { statusBarProjects: { pinned: [key('orca'), key('mos')] } }
    await render(<StatusBarProjectsSegment />)
    await act(async () => q<HTMLButtonElement>('[data-status-bar-project]')[0]!.click())
    expect(calls.activate).toHaveBeenCalledWith('orca::main')
    expect(calls.openGitGraph).toHaveBeenCalledWith('orca::main')
    // A project without a main checkout opens its first workspace.
    await act(async () => q<HTMLButtonElement>('[data-status-bar-project]')[1]!.click())
    expect(calls.openGitGraph).toHaveBeenLastCalledWith('mos::only')
  })

  it('a project with no workspace creates nothing and says so', async () => {
    state.settings = { statusBarProjects: { pinned: [key('empty')] } }
    await render(<StatusBarProjectsSegment />)
    await act(async () => q<HTMLButtonElement>('[data-status-bar-project]')[0]!.click())
    expect(calls.activate).not.toHaveBeenCalled()
    expect(calls.openGitGraph).not.toHaveBeenCalled()
    expect(calls.toastError).toHaveBeenCalledWith('empty has no workspace open in Orca')
  })

  it('the list holds every Git project; its pin pins and unpins without opening anything', async () => {
    state.settings = { statusBarProjects: { pinned: [key('mos')] } }
    await render(<StatusBarProjectsSegment />)
    await act(async () =>
      q<HTMLButtonElement>('[data-status-bar-projects-list-button]')[0]!.click()
    )
    const rows = q('[data-status-bar-projects-row]')
    expect(rows.map((r) => r.textContent)).toEqual(['orca', 'mos', 'aikros', 'empty'])
    expect(rows.map((r) => r.hasAttribute('data-pinned'))).toEqual([false, true, false, false])

    const pin = (i: number) =>
      q('[data-status-bar-projects-row]')[i]!.querySelector<HTMLButtonElement>(
        '[data-status-bar-projects-pin]'
      )!
    expect(pin(0).getAttribute('aria-label')).toBe('Pin orca to the status bar')
    await act(async () => pin(0).click())
    expect(state.updateSettings).toHaveBeenLastCalledWith({
      statusBarProjects: { pinned: [key('mos'), key('orca')] }
    })
    applyLastWrite()
    await render(<StatusBarProjectsSegment />)
    expect(barButtons()).toEqual(['Git Graph of orca', 'Git Graph of mos'])

    expect(pin(1).getAttribute('aria-label')).toBe('Unpin mos from the status bar')
    await act(async () => pin(1).click())
    applyLastWrite()
    await render(<StatusBarProjectsSegment />)
    expect(barButtons()).toEqual(['Git Graph of orca'])
    expect(calls.openGitGraph).not.toHaveBeenCalled()
    // The list stays open for more pins.
    expect(q('[data-status-bar-projects-row]')).toHaveLength(4)
  })

  it("a click on a list row closes the list and opens that project's Git Graph", async () => {
    await render(<StatusBarProjectsSegment />)
    await act(async () =>
      q<HTMLButtonElement>('[data-status-bar-projects-list-button]')[0]!.click()
    )
    const aikros = q('[data-status-bar-projects-row]')[2]!.querySelector('button')!
    await act(async () => aikros.click())
    expect(calls.openGitGraph).toHaveBeenCalledWith('aikros::main')
    expect(q('[data-status-bar-projects-row]')).toHaveLength(0)
  })

  it("the list's footer switches the display mode", async () => {
    state.settings = { statusBarProjects: { pinned: [key('orca')] } }
    await render(<StatusBarProjectsSegment />)
    await act(async () =>
      q<HTMLButtonElement>('[data-status-bar-projects-list-button]')[0]!.click()
    )
    const choice = (v: string) =>
      q<HTMLButtonElement>(`[data-status-bar-projects-display="${v}"]`)[0]!
    expect(choice('name').getAttribute('aria-checked')).toBe('true')
    await act(async () => choice('color').click())
    expect(state.updateSettings).toHaveBeenLastCalledWith({
      statusBarProjects: { pinned: [key('orca')], display: 'color' }
    })
    applyLastWrite()
    await render(<StatusBarProjectsSegment />)
    expect(q('[data-status-bar-project]')[0]!.textContent).toBe('')
    expect(choice('color').getAttribute('aria-checked')).toBe('true')
  })

  it('hides itself when hidden from the menu or when there are no Git projects', async () => {
    state.settings = { statusBarProjects: { hidden: true } }
    await render(<StatusBarProjectsSegment />)
    expect(q('[data-status-bar-projects]')).toHaveLength(0)
    state.settings = {}
    state.repos = [repos[1]]
    await render(<StatusBarProjectsSegment />)
    expect(q('[data-status-bar-projects]')).toHaveLength(0)
  })

  it('the status bar menu shows or hides the segment and picks the display mode', async () => {
    await render(
      <DropdownMenu open modal={false}>
        <DropdownMenuTrigger />
        <DropdownMenuContent>
          <StatusBarProjectsMenuItems />
        </DropdownMenuContent>
      </DropdownMenu>
    )
    const toggle = q('[data-status-bar-projects-toggle]')[0]!
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    const radios = q('[role="menuitemradio"]')
    expect(radios.map((r) => r.textContent)).toEqual(['Name and colour', 'Colour only'])
    await act(async () => radios[1]!.click())
    expect(state.updateSettings).toHaveBeenLastCalledWith({
      statusBarProjects: { display: 'color' }
    })
    await act(async () => toggle.click())
    expect(state.updateSettings).toHaveBeenLastCalledWith({
      statusBarProjects: { hidden: true }
    })
  })
})

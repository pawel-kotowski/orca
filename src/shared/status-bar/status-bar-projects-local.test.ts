// Local (glass build): pins, order and display mode of the status bar's project buttons.
import { describe, expect, it } from 'vitest'
import {
  splitStatusBarProjects,
  statusBarGitProjects,
  statusBarProjectKey,
  statusBarProjectsDisplay,
  statusBarProjectsDisplayUpdate,
  statusBarProjectsPinUpdate,
  statusBarProjectsShown,
  statusBarProjectsShownUpdate
} from './status-bar-projects-local'
import type { Repo } from '../repository/repo-types'

const repo = (id: string, extra: Partial<Repo> = {}): Repo => ({
  id,
  path: `/p/${id}`,
  displayName: id,
  badgeColor: '#123456',
  addedAt: 0,
  ...extra
})

const repos = [
  repo('orca'),
  repo('notes', { kind: 'folder' }),
  repo('mos'),
  repo('aikros', { executionHostId: 'runtime:robo' }),
  repo('mac')
]
const key = (id: string): string => statusBarProjectKey(repos.find((r) => r.id === id)!)

describe('status bar projects', () => {
  it('lists Git projects only, in the project list order, remote ones included', () => {
    expect(statusBarGitProjects(repos).map((r) => r.id)).toEqual(['orca', 'mos', 'aikros', 'mac'])
  })

  it('pins nothing by default', () => {
    const split = splitStatusBarProjects(repos, {})
    expect(split.pinned).toEqual([])
    expect(split.unpinned.map((r) => r.id)).toEqual(['orca', 'mos', 'aikros', 'mac'])
  })

  it('keeps pinned buttons in the project list order, not the order they were pinned', () => {
    let settings = statusBarProjectsPinUpdate({}, repos[4], true)
    settings = statusBarProjectsPinUpdate(settings, repos[0], true)
    settings = statusBarProjectsPinUpdate(settings, repos[3], true)
    const split = splitStatusBarProjects(repos, settings)
    expect(split.pinned.map((r) => r.id)).toEqual(['orca', 'aikros', 'mac'])
    expect(split.unpinned.map((r) => r.id)).toEqual(['mos'])
  })

  it('unpins symmetrically and keeps the other settings', () => {
    const start = {
      statusBarProjects: { display: 'color' as const, pinned: [key('orca'), key('mos')] }
    }
    const next = statusBarProjectsPinUpdate(start, repos[0], false)
    expect(next.statusBarProjects).toEqual({ display: 'color', pinned: [key('mos')] })
    expect(splitStatusBarProjects(repos, next).pinned.map((r) => r.id)).toEqual(['mos'])
    // Pinning twice stores the key once.
    expect(statusBarProjectsPinUpdate(next, repos[2], true).statusBarProjects?.pinned).toEqual([
      key('mos')
    ])
  })

  it('keeps the pin of a project Orca does not list right now (its machine is offline)', () => {
    const settings = { statusBarProjects: { pinned: [key('aikros')] } }
    const online = repos.filter((r) => r.id !== 'aikros')
    expect(splitStatusBarProjects(online, settings).pinned).toEqual([])
    const next = statusBarProjectsPinUpdate(settings, repos[0], true)
    expect(next.statusBarProjects?.pinned).toEqual([key('aikros'), key('orca')])
  })

  it('pins one machine of a repo registered on two', () => {
    const local = repo('orca')
    const box = repo('orca', { executionHostId: 'runtime:devbox' })
    const settings = statusBarProjectsPinUpdate({}, box, true)
    const split = splitStatusBarProjects([local, box], settings)
    expect(split.pinned).toEqual([box])
    expect(split.unpinned).toEqual([local])
  })

  it('shows name and colour by default and colour only when chosen', () => {
    expect(statusBarProjectsDisplay(undefined)).toBe('name')
    expect(statusBarProjectsDisplay({})).toBe('name')
    const color = statusBarProjectsDisplayUpdate({ statusBarProjects: { pinned: ['x'] } }, 'color')
    expect(color.statusBarProjects).toEqual({ pinned: ['x'], display: 'color' })
    expect(statusBarProjectsDisplay(color)).toBe('color')
    expect(statusBarProjectsDisplay(statusBarProjectsDisplayUpdate(color, 'name'))).toBe('name')
  })

  it('shows the segment unless it was hidden from the menu', () => {
    expect(statusBarProjectsShown(null)).toBe(true)
    const hidden = statusBarProjectsShownUpdate({ statusBarProjects: { pinned: ['x'] } }, false)
    expect(hidden.statusBarProjects).toEqual({ pinned: ['x'], hidden: true })
    expect(statusBarProjectsShown(hidden)).toBe(false)
    expect(statusBarProjectsShown(statusBarProjectsShownUpdate(hidden, true))).toBe(true)
  })
})

import { afterEach, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { makeWorktree } from '../../../store/slices/worktrees/worktree.test-fixture'

vi.mock('@/store/index', async () => {
  const { createEditorTabsStore } =
    await import('../../../store/slices/editor/editor-slice-test-harness')
  return { useAppStore: createEditorTabsStore() }
})

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeRpcClientWithLayoutApply(await importOriginal())
)
vi.mock('@/runtime/workspace-layout/frames/runtime-layout-client', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeLayoutClientWithTestFrames(await importOriginal())
)

// Local (glass build): the tab's open request to a graph already shown (git-graph-open-event.ts).
const { announceGitGraphOpened } = vi.hoisted(() => ({ announceGitGraphOpened: vi.fn() }))
vi.mock('./git-graph-open-event', () => ({ announceGitGraphOpened }))

const { useAppStore: store } = await import('@/store/index')
const { drawTabsFromMain } = await import('@/store/slices/tabs/tabs-drawn-from-main.test-fixture')
const { openGitGraph } = await import('./git-graph-tab')

const CHILD = 'repo-1::/repo'
const OTHER_CHILD = 'repo-2::/other'

function repo(id: string, path: string): Repo {
  return { id, path, displayName: id, badgeColor: '#000000', addedAt: 0 }
}

let main: Awaited<ReturnType<typeof drawTabsFromMain>> | undefined

afterEach(() => main?.close())

async function seedFolder(): Promise<void> {
  store.setState(store.getInitialState(), true)
  store.setState({
    activeWorktreeId: 'folder:F',
    startPages: [],
    repos: [repo('repo-1', '/repo'), repo('repo-2', '/other')],
    worktreesByRepo: {
      'repo-1': [makeWorktree({ id: CHILD, repoId: 'repo-1', path: '/repo' })],
      'repo-2': [makeWorktree({ id: OTHER_CHILD, repoId: 'repo-2', path: '/other' })]
    }
  })
  main = await drawTabsFromMain(store)
}

/** Opens the graph, then waits for main's answer and the frame that draws it. */
async function open(...args: Parameters<typeof openGitGraph>): Promise<void> {
  await openGitGraph(...args)
  await main?.settle()
}

it('asks a graph that is already open to load again and fetch, and only that one', async () => {
  await seedFolder()
  announceGitGraphOpened.mockClear()
  await open(CHILD)
  // A new tab mounts and loads by itself; nothing to announce.
  expect(announceGitGraphOpened).not.toHaveBeenCalled()
  await open(CHILD)
  expect(announceGitGraphOpened).toHaveBeenCalledTimes(1)
  expect(announceGitGraphOpened).toHaveBeenCalledWith(CHILD)
})

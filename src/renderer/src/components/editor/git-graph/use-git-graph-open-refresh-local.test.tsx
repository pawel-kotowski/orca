// @vitest-environment happy-dom
// Local (glass build): the Git Graph loads again and fetches each time it is shown and each time
// it is opened while already shown, only for its own workspace, and once it can fetch.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { announceGitGraphOpened } from '@/lib/source-control/graph/git-graph-open-event'
import { useGitGraphOpenRefresh } from './use-git-graph-open-refresh'

function Harness({ ready, onOpen }: { ready: boolean; onOpen: () => void }): null {
  useGitGraphOpenRefresh('w', ready, onOpen)
  return null
}

it('runs when shown once ready, and again on an open request for its own workspace', async () => {
  const onOpen = vi.fn()
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Harness ready={false} onOpen={onOpen} />))
  expect(onOpen).not.toHaveBeenCalled()
  await act(async () => root.render(<Harness ready onOpen={onOpen} />))
  expect(onOpen).toHaveBeenCalledTimes(1)
  await act(async () => announceGitGraphOpened('other'))
  expect(onOpen).toHaveBeenCalledTimes(1)
  await act(async () => announceGitGraphOpened('w'))
  expect(onOpen).toHaveBeenCalledTimes(2)
  await act(async () => root.unmount())
  announceGitGraphOpened('w')
  expect(onOpen).toHaveBeenCalledTimes(2)
})

it('uses the newest callback, so a fetch sees the current graph', async () => {
  const first = vi.fn()
  const second = vi.fn()
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Harness ready onOpen={first} />))
  await act(async () => root.render(<Harness ready onOpen={second} />))
  await act(async () => announceGitGraphOpened('w'))
  expect(first).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledTimes(1)
  await act(async () => root.unmount())
})

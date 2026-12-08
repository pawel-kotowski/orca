// Local (glass build): the Git Graph is up to date whenever it comes into view. It used to load
// once and reload only when the workspace's own HEAD moved, so commits on other branches and
// worktrees and anything pushed to the remote stayed out of it until Refresh or Fetch, and a click
// on the status bar's project button over an open graph only focused it (2026-12-08). Now each
// showing (the tab mounts: opened, switched to, restored) and each open request for a graph already
// shown (git-graph-open-event.ts) runs `onOpen`: reload what is loaded and fetch from the remote.
import { useEffect, useRef } from 'react'
import { GIT_GRAPH_OPENED_EVENT } from '@/lib/source-control/graph/git-graph-open-event'

export function useGitGraphOpenRefresh(
  worktreeId: string,
  /** The workspace's path and owner are known, so a fetch can run. */
  ready: boolean,
  onOpen: () => void
): void {
  const onOpenRef = useRef(onOpen)
  onOpenRef.current = onOpen
  useEffect(() => {
    if (ready) {
      onOpenRef.current()
    }
  }, [ready, worktreeId])
  useEffect(() => {
    const listen = (event: Event): void => {
      if (event instanceof CustomEvent && event.detail === worktreeId) {
        onOpenRef.current()
      }
    }
    window.addEventListener(GIT_GRAPH_OPENED_EVENT, listen)
    return () => window.removeEventListener(GIT_GRAPH_OPENED_EVENT, listen)
  }, [worktreeId])
}

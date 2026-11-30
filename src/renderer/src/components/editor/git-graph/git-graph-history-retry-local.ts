// Local (glass build): the classic Git Graph (use-git-graph-history-local.ts) on a remote box
// keeps loading, and asks again by itself, when the box was only busy or reconnecting. Paweł, 2026-11-30, saw a graph stuck on "0 commits" under "Remote runtime
// call queue is full; retry after current calls finish." That error clears as soon as the calls
// ahead of it finish, but the graph showed it once and never asked again until Refresh.
import {
  isRecoverableRemoteRuntimeConnectionError,
  toRemoteRuntimeClientErrorLike
} from '../../../../../shared/remote-runtime/remote-runtime-client-error-classification'

/** True for an error that goes away on its own: a full call queue, a reconnect, a timeout. */
export function isRetryableGitGraphHistoryError(cause: unknown): boolean {
  return isRecoverableRemoteRuntimeConnectionError(toRemoteRuntimeClientErrorLike(cause))
}

/** 1 s, 2 s, 4 s, then every 8 s while the graph stays open. */
export function gitGraphHistoryRetryDelayMs(attempt: number): number {
  return 1000 * 2 ** Math.min(Math.max(attempt, 0), 3)
}

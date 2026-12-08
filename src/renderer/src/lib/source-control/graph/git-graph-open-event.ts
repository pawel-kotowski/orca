// Local (glass build): a Git Graph opened again while its tab is already shown (the status bar's
// project button, a bot Home's Git Graph button, the create menu) asks the shown graph to load
// again and fetch, as a freshly mounted one does (use-git-graph-open-refresh.ts).
export const GIT_GRAPH_OPENED_EVENT = 'orca:git-graph-opened'

export function announceGitGraphOpened(worktreeId: string): void {
  window.dispatchEvent(new CustomEvent(GIT_GRAPH_OPENED_EVENT, { detail: worktreeId }))
}

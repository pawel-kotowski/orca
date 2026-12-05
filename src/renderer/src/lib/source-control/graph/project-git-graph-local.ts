// Local (glass build): open a project's Git Graph from outside its workspace. Shared by the bot Home's
// Git Graph button and the status bar's project buttons: both show the project's main workspace and
// open its graph tab there (the local graph view, `openGitGraph`), with the main area shown.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { showWorkbenchForBot } from '@/lib/activity-workbench-visibility'
import { gitGraphUpdateMessage, openGitGraph } from '@/lib/source-control/graph/git-graph-tab'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  getRepoExecutionHostId,
  getWorktreeExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { getRepoRegistrationHostIds } from '../../../../../shared/repository/repo-host-identity'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'

/** The workspace whose Git Graph shows the project: its main checkout, else its first workspace. */
export function projectGitGraphWorkspace(
  worktrees: readonly Worktree[] | undefined
): Worktree | null {
  const list = worktrees ?? []
  return list.find((worktree) => worktree.isMainWorktree) ?? list[0] ?? null
}

/** The project's workspaces; when the same repo id is registered on several machines, only this one's. */
export function projectWorkspaces(
  repo: Repo,
  repos: readonly Repo[],
  worktreesByRepo: Readonly<Record<string, readonly Worktree[] | undefined>> | undefined
): Worktree[] {
  const list = [...(worktreesByRepo?.[repo.id] ?? [])]
  if (getRepoRegistrationHostIds(repos, repo.id).size < 2) {
    return list
  }
  const hostId = getRepoExecutionHostId(repo)
  return list.filter((worktree) => getWorktreeExecutionHostId(worktree, repo) === hostId)
}

export type ProjectGitGraphResult = 'opened' | 'no-workspace' | 'failed'

/** Shows the project's main workspace and opens its Git Graph; with no workspace it creates nothing. */
export async function openProjectGitGraph(repo: Repo): Promise<ProjectGitGraphResult> {
  const state = useAppStore.getState()
  const worktree = projectGitGraphWorkspace(
    projectWorkspaces(repo, state.repos, selectWorktreesByRepo(state))
  )
  if (!worktree) {
    toast.error(
      translate('local.projectGitGraph.noWorkspace', '{{project}} has no workspace open in Orca', {
        project: repo.displayName
      })
    )
    return 'no-workspace'
  }
  // Why: the main area may be hidden (Escape or the activity view itself hides it, a click on the open
  // workspace's card in the Projects view, the floating workspace over it); a graph opened behind it
  // would show nothing. Bring it back as a card or a bot's chat does; Escape hides it again.
  showWorkbenchForBot()
  activateAndRevealWorktree(worktree.id)
  if (!(await openGitGraph(worktree.id))) {
    toast.error(gitGraphUpdateMessage(worktree.id))
    return 'failed'
  }
  return 'opened'
}

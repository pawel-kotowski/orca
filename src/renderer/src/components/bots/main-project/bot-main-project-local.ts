// Local (glass build): a bot's main project, set in its settings, and the Git Graph its Home's header
// opens for it. Paweł, 2026-12-01: "in bots home view add a button always visible to open git graph of
// main bot project. main project should be set in bot settings view."
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { gitGraphUpdateMessage, openGitGraph } from '@/lib/source-control/graph/git-graph-tab'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { Bot } from '../../../../../shared/bot-types'
import { setBotSettingsPlace } from '../settings-view/bot-settings-place'

/** Projects a bot's main project can be: Git projects only, since a plain folder has no graph. */
export function botMainProjectChoices(repos: readonly Repo[]): Repo[] {
  return repos.filter((repo) => !isFolderRepo(repo))
}

/** The bot's main project as Orca knows it now; null when unset, removed, or a plain folder. */
export function botMainProject(bot: Pick<Bot, 'mainProject'>, repos: readonly Repo[]): Repo | null {
  const id = bot.mainProject
  return id ? (botMainProjectChoices(repos).find((repo) => repo.id === id) ?? null) : null
}

export function useBotMainProject(bot: Pick<Bot, 'mainProject'>): Repo | null {
  return useAppStore((state) => botMainProject(bot, state.repos))
}

/** The workspace whose Git Graph shows the project: its main checkout, else its first workspace. */
export function botMainProjectWorkspace(
  worktrees: readonly Worktree[] | undefined
): Worktree | null {
  const list = worktrees ?? []
  return list.find((worktree) => worktree.isMainWorktree) ?? list[0] ?? null
}

/** Opens the bot's settings in its panel with the Main project picker open. */
export function openBotMainProjectSetting(bot: Pick<Bot, 'id'>): void {
  setBotSettingsPlace('panel', { botId: bot.id, page: null, focus: 'main-project' })
  useAppStore.getState().setRightSidebarTab('bot-activity')
}

/** Shows the project's workspace and opens its Git Graph there; without a main project, its setting. */
export async function openBotMainProjectGitGraph(
  bot: Pick<Bot, 'id' | 'mainProject'>
): Promise<void> {
  const state = useAppStore.getState()
  const repo = botMainProject(bot, state.repos)
  if (!repo) {
    openBotMainProjectSetting(bot)
    return
  }
  const worktree = botMainProjectWorkspace(selectWorktreesByRepo(state)?.[repo.id])
  if (!worktree) {
    toast.error(
      translate('local.bots.mainProject.noWorkspace', '{{project}} has no workspace open in Orca', {
        project: repo.displayName
      })
    )
    return
  }
  activateAndRevealWorktree(worktree.id)
  if (!(await openGitGraph(worktree.id))) {
    toast.error(gitGraphUpdateMessage(worktree.id))
  }
}

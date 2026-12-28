// Local (glass build): a bot's main project, set in its settings, and the Git Graph its Home's header
// opens for it. Paweł, 2026-12-01: "in bots home view add a button always visible to open git graph of
// main bot project. main project should be set in bot settings view."
import { useAppStore } from '@/store'
import {
  openProjectGitGraph,
  projectGitGraphWorkspace
} from '@/lib/source-control/graph/project-git-graph-local'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { Bot } from '../../../../../shared/bot-types'
import { botSettingsKey, setBotSettingsPlace } from '../../../lib/bots/settings/bot-settings-place'
import type { BotRef } from '@/lib/bot-hosts'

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
  return projectGitGraphWorkspace(worktrees)
}

/** Opens the bot's settings in its panel with the Main project picker open. */
export function openBotMainProjectSetting(bot: BotRef): void {
  setBotSettingsPlace('panel', { botKey: botSettingsKey(bot), page: null, focus: 'main-project' })
  useAppStore.getState().setRightSidebarTab('bot-activity')
}

/** Shows the project's workspace and opens its Git Graph there; without a main project, its setting. */
export async function openBotMainProjectGitGraph(
  bot: BotRef & Pick<Bot, 'mainProject'>
): Promise<void> {
  const state = useAppStore.getState()
  const repo = botMainProject(bot, state.repos)
  if (!repo) {
    openBotMainProjectSetting(bot)
    return
  }
  await openProjectGitGraph(repo)
}

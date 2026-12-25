// Which chat of a bot an activity card is. A bot runs several chats at once (its Home Chat, an
// automation's run, Look around), each its own agent with its own card, and every one of them lives
// in the bot's home workspace, so the workspace name alone (the bot's name) drew them as duplicates
// (Paweł, 2026-12-06: "3 same entries"). The card names the chat on a line of its own.
import { useBots } from '@/lib/bot-catalog'
import { findBotByWorkspace } from '@/components/bots/workspaces/bot-workspace'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { BOT_HOME_NAME } from '../../../../shared/bots/bot-home-of'
import { structuredAgentSessionIdOfTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { stripLeadingAgentTitleDecoration } from '../../../../shared/agent-status/title/agent-title-decoration'
import type { AgentPaneThread } from './threads/activity-thread-types'

function comparable(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * The chat's name as the bot's chat list shows it ("Home Chat", "agents-setup-consistency-bot run
 * 207", "Look around"), or null when the card is no chat of a bot, or its title says nothing the
 * bot's name does not.
 */
export function botChatCardTitle(
  thread: Pick<AgentPaneThread, 'tab' | 'paneTitle'>,
  botName: string | null,
  t: Translate = translate
): string | null {
  if (!botName || structuredAgentSessionIdOfTab(thread.tab.id) === null) {
    return null
  }
  const title =
    thread.tab.customTitle?.trim() ||
    stripLeadingAgentTitleDecoration(thread.tab.title ?? '').trim() ||
    thread.paneTitle.trim()
  if (!title || comparable(title) === comparable(botName)) {
    return null
  }
  // Why: the Home tab is titled "Home"; the bot's chat list and Inbox call it Home Chat.
  return title === BOT_HOME_NAME ? t('bots.chats.home', 'Home Chat') : title
}

/** The same for a card in React: the bot is the one whose home workspace the card's agent runs in. */
export function useBotChatCardTitle(
  thread: Pick<AgentPaneThread, 'tab' | 'paneTitle' | 'worktree'>,
  t: Translate = translate
): string | null {
  const bots = useBots()
  const isChat = structuredAgentSessionIdOfTab(thread.tab.id) !== null
  const bot = isChat ? findBotByWorkspace(bots, thread.worktree.id, thread.worktree.hostId) : null
  return botChatCardTitle(thread, bot?.name ?? null, t)
}

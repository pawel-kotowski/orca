// Local-only (glass build): three chats of one bot running at once, as the Working section shows
// them; each card names its chat under the bot's name (activity-bot-chat-title).
import { defineFixture } from '../../component-fixtures/component-fixture'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { useAppStore } from '@/store'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { ActivityThreadRow } from './thread-list/activity-thread-row'
import type { AgentPaneThread } from './threads/activity-thread-types'

const bot = { ...fixtureCos, name: 'agents-setup-consistency' }
const home = folderWorkspaceKey(bot.folderWorkspaceId)

function chat(id: string, title: string, minutesAgo: number, preview: string): AgentPaneThread {
  const tabId = structuredAgentSessionTabId(id)
  return {
    paneKey: `${tabId}:session-${id}`,
    paneTitle: title,
    worktree: {
      id: home,
      repoId: '',
      path: '/Users/me/.orca/bots/agents-setup-consistency',
      head: '',
      branch: '',
      isBare: false,
      isMainWorktree: false,
      displayName: bot.name,
      comment: '',
      linkedIssue: null,
      linkedPR: null,
      linkedLinearIssue: null,
      isArchived: false,
      isUnread: false,
      isPinned: false,
      sortOrder: 0,
      lastActivityAt: 0
    },
    repo: null,
    tab: {
      id: tabId,
      ptyId: null,
      worktreeId: home,
      title,
      customTitle: title,
      color: null,
      sortOrder: 0,
      createdAt: 0
    },
    agentType: 'claude',
    currentAgentState: 'working',
    currentAgentEntry: null,
    responsePreview: preview,
    latestTimestamp: Date.now() - minutesAgo * 60_000,
    latestEvent: null,
    events: [],
    unread: false
  }
}

const chats = [
  chat('home', 'Home', 0, 'Answering you about the three cards.'),
  chat(
    'run-207',
    'agents-setup-consistency-bot run 207',
    0,
    'Checking the setup on every machine.'
  ),
  chat('look', 'Look around', 0, '')
]

function Cards({ compactMode = false }: { compactMode?: boolean }) {
  return (
    <div className="space-y-2 bg-background p-2 text-foreground">
      {chats.map((entry) => (
        <ActivityThreadRow
          key={entry.paneKey}
          thread={entry}
          selected={false}
          compactMode={compactMode}
          canJump
          previewSuppressed
          onSelect={() => {}}
          onJump={() => {}}
          onMarkRead={() => {}}
        />
      ))}
    </div>
  )
}

/** The card parts Paweł keeps: the top line's conversation name and the prompts hidden. */
function seed(hidden: string[] | null): () => void {
  return () => {
    stubBots([bot])
    useAppStore.setState((state) => ({
      settings:
        hidden === null
          ? null
          : ({
              ...state.settings,
              nativeChatAppearance: {
                ...state.settings?.nativeChatAppearance,
                activityCardHidden: hidden
              }
            } as typeof state.settings)
    }))
  }
}

export const conversationCards = defineFixture({
  width: 300,
  setup: seed(['firstPrompt', 'latestPrompt', 'conversation']),
  render: () => <Cards />
})

export const conversationCardsAllParts = defineFixture({
  width: 300,
  setup: seed([]),
  render: () => <Cards />
})

export const compactCards = defineFixture({
  width: 300,
  setup: seed(null),
  render: () => <Cards compactMode />
})

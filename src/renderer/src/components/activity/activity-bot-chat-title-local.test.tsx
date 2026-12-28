// @vitest-environment happy-dom

import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Local-only (glass build): every activity card of a bot names its chat. A bot runs several chats
// at once (Home Chat, an automation's run, Look around), each its own agent in the bot's home
// workspace, so cards that named only the workspace read as duplicates (Paweł, 2026-12-06: "3 same
// entries"). Keep this through merges.

const BOT_HOME = 'folder:bot-home'
const BOT_NAME = 'agents-setup-consistency'

vi.mock('@/lib/bot-catalog', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useBots: () => [{ id: 'bot-1', name: BOT_NAME }]
}))
vi.mock('@/lib/bots/workspaces/bot-workspace', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  findBotByWorkspace: (bots: readonly { name: string }[], workspaceId: string | null) =>
    workspaceId === BOT_HOME ? (bots[0] ?? null) : null
}))

import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { botChatCardTitle } from './activity-bot-chat-title'
import { _resetActivityHoverCardIntentForTest } from './thread-preview/activity-thread-hover-card-intent'
import { ActivityThreadRow } from './thread-list/activity-thread-row'
import type { AgentPaneThread } from './threads/activity-thread-types'
import { makeTab, makeWorktree } from './development/activity-test-fixtures-local'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function botChat(chatId: string, title: string, workspaceId = BOT_HOME): AgentPaneThread {
  const tabId = structuredAgentSessionTabId(chatId)
  return {
    paneKey: `${tabId}:session-${chatId}`,
    tab: {
      ...makeTab(),
      id: tabId,
      ptyId: null,
      worktreeId: workspaceId,
      title,
      customTitle: title
    },
    worktree: { ...makeWorktree(), id: workspaceId, branch: '', displayName: BOT_NAME },
    repo: null,
    agentType: 'claude',
    latestEvent: null,
    currentAgentState: 'working',
    currentAgentEntry: null,
    events: [],
    unread: false,
    paneTitle: title,
    responsePreview: '',
    latestTimestamp: 1700000000000
  }
}

const THREE_CHATS = [
  botChat('home', 'Home'),
  botChat('run-207', 'agents-setup-consistency-bot run 207'),
  botChat('look', 'Look around')
]

describe('botChatCardTitle', () => {
  it('names each chat of a bot as its chat list does', () => {
    expect(THREE_CHATS.map((thread) => botChatCardTitle(thread, BOT_NAME))).toEqual([
      'Home Chat',
      'agents-setup-consistency-bot run 207',
      'Look around'
    ])
  })

  it('names nothing for a card that is no chat of a bot', () => {
    // A terminal agent in the bot's folder (a worker), and a chat outside any bot's home.
    expect(botChatCardTitle({ tab: makeTab(), paneTitle: 'Fix it' }, BOT_NAME)).toBeNull()
    expect(botChatCardTitle(botChat('x', 'Look around'), null)).toBeNull()
  })

  it('names nothing when the chat title only repeats the bot name', () => {
    expect(botChatCardTitle(botChat('x', 'agents setup consistency'), BOT_NAME)).toBeNull()
  })
})

function Card({ thread }: { thread: AgentPaneThread }): ReactElement {
  return (
    <ActivityThreadRow
      thread={thread}
      selected={false}
      onSelect={vi.fn()}
      onJump={vi.fn()}
      onMarkRead={vi.fn()}
      canJump={false}
      compactMode={false}
    />
  )
}

describe('a bot chat activity card', () => {
  let container: HTMLDivElement
  let root: Root
  const initialSettings = useAppStore.getState().settings

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    _resetActivityHoverCardIntentForTest()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.replaceChildren()
    useAppStore.setState({ settings: initialSettings })
    vi.useRealTimers()
  })

  async function renderThree(): Promise<void> {
    await act(async () => {
      root.render(
        <TooltipProvider>
          {THREE_CHATS.map((thread) => (
            <Card key={thread.paneKey} thread={thread} />
          ))}
        </TooltipProvider>
      )
    })
  }

  // Paweł's cards follow the conversation with the top line's conversation name and the prompts hidden:
  // the cards showed only the bot's name, the time and the spinner.
  it('tells three running chats of one bot apart on the conversation card', async () => {
    useAppStore.setState({
      settings: {
        ...initialSettings,
        nativeChatAppearance: {
          activityCardHidden: ['firstPrompt', 'latestPrompt', 'conversation']
        }
      } as typeof initialSettings
    })
    await renderThree()

    const cards = [...container.querySelectorAll('[data-activity-thread-pane-key]')]
    expect(cards).toHaveLength(3)
    const lines = cards.map(
      (card) => card.querySelector('[data-activity-bot-chat-title]')?.textContent
    )
    expect(lines).toEqual(['Home Chat', 'agents-setup-consistency-bot run 207', 'Look around'])
    // The bot's name still leads each card, once.
    for (const card of cards) {
      const named = [...card.querySelectorAll('*')].filter(
        (el) => el.children.length === 0 && el.textContent === BOT_NAME
      )
      expect(named).toHaveLength(1)
    }
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      `${BOT_NAME}: Home Chat`,
      `${BOT_NAME}: agents-setup-consistency-bot run 207`,
      `${BOT_NAME}: Look around`
    ])
  })

  it('names the chat once when the conversation piece is shown', async () => {
    useAppStore.setState({
      settings: { ...initialSettings, nativeChatAppearance: {} } as typeof initialSettings
    })
    await renderThree()
    const home = container.querySelector('[data-activity-thread-pane-key]')
    expect(home?.textContent?.split('Home Chat').length).toBe(2)
    expect(home?.querySelector('[data-activity-bot-chat-title]')?.textContent).toBe('Home Chat')
  })

  it('leads the compact card with the chat name', async () => {
    useAppStore.setState({ settings: null as unknown as typeof initialSettings })
    await renderThree()
    const titles = [...container.querySelectorAll('[data-activity-thread-pane-key] button')]
      .map((button) => button.textContent)
      .filter((text) => text && text.length > 0)
    expect(titles).toEqual(
      expect.arrayContaining(['Home Chat', 'agents-setup-consistency-bot run 207', 'Look around'])
    )
  })
})

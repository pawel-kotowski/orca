// Local-only (glass build): two bot Home chats (structured chats) after turns that ended with only
// NO_REPLY, shaped as the real ones were on 2026-12-29. Their status rows and transcripts go through
// the real event, section and conversation-summary code, so the label shows where each card sits
// and the card shows the text it would.
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import { summarizeNativeChatConversation } from '../../../../shared/native-chat/transcript/native-chat-conversation-summary'
import { resolveAgentStatusLiveEntryStateHistory } from '../../../../shared/agent-status/lifecycle/agent-status-live-entry-state-history'
import { makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { buildActivityEvents } from './events/activity-event-builder'
import { buildAgentPaneThreads } from './threads/activity-thread-builder'
import { activityThreadSection, isActivityThreadStandingBy } from './activity-inbox-sections'
import { ActivityThreadConversationBody } from './activity-thread-conversation-body'
import { makeRepo, makeTabWithIds, makeWorktree } from './development/activity-test-fixtures-local'
import type { AgentPaneThread } from './threads/activity-thread-types'

const NOW = Date.now()
const minutesAgo = (minutes: number): number => NOW - minutes * 60_000
const worktree = makeWorktree()
const LEAF = {
  mac: '11111111-1111-4111-8111-111111111111',
  daw: '22222222-2222-4222-8222-222222222222'
}

const said = (id: string, role: NativeChatMessage['role'], text: string): NativeChatMessage => ({
  id,
  role,
  blocks: [{ type: 'text', text }],
  timestamp: 1,
  source: 'transcript'
})
const tool = (id: string): NativeChatMessage => ({
  id,
  role: 'assistant',
  blocks: [{ type: 'tool-call', name: 'Bash', input: { command: 'orca bot item show 9' } }],
  timestamp: 1,
  source: 'transcript'
})

const MAC_ANSWER = 'All of this is finished: both chatbot fixes are live on the test site.'
const DAW_ANSWER = 'Good morning. The assistant in the chat now writes files and runs Python.'

/** The status row a structured chat publishes: done with an earlier line, the turn marked quiet. */
function quietRun(
  previous: AgentStatusEntry,
  at: number,
  line: string,
  workers = false
): AgentStatusEntry {
  const working = resolveAgentStatusLiveEntryStateHistory(previous, { state: 'working' }, at)
  const workingEntry: AgentStatusEntry = {
    ...previous,
    state: 'working',
    prompt: '[Orca sent this automation run. No person sent a new message.]',
    updatedAt: at,
    stateStartedAt: at,
    stateHistory: working.history,
    lastCompletedAssistantMessage: working.lastCompletedAssistantMessage,
    mainAgent: { state: 'working', stateStartedAt: at }
  }
  const doneAt = at + 30_000
  const state = workers ? 'working' : 'done'
  const done = resolveAgentStatusLiveEntryStateHistory(workingEntry, { state }, doneAt)
  return {
    ...workingEntry,
    state,
    ...(workers ? { workingMode: 'monitoring' as const } : {}),
    updatedAt: doneAt,
    stateStartedAt: doneAt,
    stateHistory: done.history,
    lastCompletedAssistantMessage: done.lastCompletedAssistantMessage,
    lastAssistantMessage: line,
    mainAgent: { state: 'done' as const, stateStartedAt: doneAt, outcome: 'success' as const },
    quietTurn: true as const
  }
}

function answered(tab: keyof typeof LEAF, prompt: string, at: number, reply: string) {
  return {
    state: 'done',
    prompt,
    updatedAt: at,
    stateStartedAt: at,
    paneKey: makePaneKey(tab, LEAF[tab]),
    stateHistory: [],
    agentType: 'claude',
    mainAgent: { state: 'done', stateStartedAt: at, outcome: 'success' },
    lastAssistantMessage: reply
  } satisfies AgentStatusEntry
}

const CASES = [
  {
    tab: 'mac' as const,
    label: 'mac-chatbot-development, a scheduled run',
    entry: quietRun(
      answered('mac', 'Ship both fixes to test.', minutesAgo(400), MAC_ANSWER),
      minutesAgo(2),
      'No comments and no edits since 1 December, so there are no new answers.'
    ),
    working: false,
    messages: [
      said('u1', 'user', 'Ship both fixes to test.'),
      said('a1', 'assistant', MAC_ANSWER),
      said('u2', 'user', '[Orca sent this automation run. No person sent a new message.]'),
      tool('a2'),
      said('a3', 'assistant', 'No comments and no edits since 1 December, so no new answers.'),
      tool('a4'),
      said('a5', 'assistant', 'NO_REPLY')
    ]
  },
  {
    tab: 'daw' as const,
    label: 'daw-products-development, workers running',
    entry: quietRun(
      answered('daw', 'Make the assistant work with code.', minutesAgo(60), DAW_ANSWER),
      minutesAgo(3),
      DAW_ANSWER,
      true
    ),
    working: true,
    messages: [
      said('u1', 'user', 'Make the assistant work with code.'),
      said('a1', 'assistant', DAW_ANSWER),
      said('u2', 'user', '──── From: structworker_7df0 (worker_done) ────\nSubject: Landed'),
      tool('a2'),
      said('a3', 'assistant', 'NO_REPLY'),
      said('s1', 'system', 'Stop hook feedback: Your turn ended while work you started runs'),
      said('a4', 'assistant', 'NO_REPLY'),
      said('s2', 'system', '<task-notification>\n<task-id>b46wautjv</task-id>'),
      tool('a5')
    ]
  }
]

function threads(): AgentPaneThread[] {
  const repo = makeRepo()
  const { events } = buildActivityEvents({
    chatNames: new Map(),
    agentStatusByPaneKey: acceptedAgentStatuses(
      CASES.map(({ entry }) => [entry.paneKey, entry] as const)
    ),
    tabsByWorktree: {
      [worktree.id]: CASES.map(({ tab, label }) => ({
        ...makeTabWithIds(tab, worktree.id, label),
        customTitle: label
      }))
    },
    worktreeMap: new Map([[worktree.id, worktree]]),
    repoMap: new Map([[repo.id, repo]]),
    acknowledgedAgentsByPaneKey: {},
    // Both earlier answers were read: only a new event could bring the cards back.
    activityClearedAtByPaneKey: Object.fromEntries(
      CASES.map(({ entry }) => [entry.paneKey, minutesAgo(30)])
    ),
    now: NOW
  })
  return buildAgentPaneThreads({
    events,
    liveAgentByPaneKey: {},
    paneEntryByPaneKey: Object.fromEntries(CASES.map(({ entry }) => [entry.paneKey, entry]))
  })
}

function sectionOf(thread: AgentPaneThread): string {
  return isActivityThreadStandingBy(thread, {}, null, NOW)
    ? 'Standing by'
    : activityThreadSection(thread) === 'inbox'
      ? 'Inbox'
      : 'Working'
}

function Cards() {
  const built = threads()
  return (
    <div className="space-y-3 bg-background p-2 text-foreground">
      {CASES.map(({ tab, label, messages, working }) => {
        const thread = built.find((each) => each.paneKey.startsWith(`${tab}:`))
        const summary = summarizeNativeChatConversation(messages, {
          working,
          startsAtFirstMessage: true
        })
        return (
          <div key={tab} className="space-y-1">
            <div className="text-xs text-muted-foreground">
              {label}:{' '}
              <span className="font-semibold text-foreground">
                {thread ? sectionOf(thread) : 'not listed'}
              </span>
              {thread?.unread ? ' · unread (bell)' : ' · read'}
            </div>
            {thread ? (
              <div className="rounded-lg border border-border p-2">
                <ActivityThreadConversationBody
                  thread={thread}
                  conversation={{ summary }}
                  workspaceLabel={label.split(',')[0]!}
                  chatTitle="Home Chat"
                  agentLabel="Claude"
                  compactMode={false}
                  attentionLine={null}
                  corner={null}
                  actions={null}
                  onActivate={() => {}}
                />
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export const quietStructuredChats = defineFixture({
  width: 340,
  render: () => <Cards />
})

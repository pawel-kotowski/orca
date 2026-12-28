// Local-only (glass build): where a bot's card sits after a turn that ended with only NO_REPLY.
// The cards come through the real status history, event, thread and section code.
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'
import { resolveAgentStatusLiveEntryStateHistory } from '../../../../shared/agent-status/lifecycle/agent-status-live-entry-state-history'
import { makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { buildActivityEvents } from './events/activity-event-builder'
import { buildAgentPaneThreads } from './threads/activity-thread-builder'
import { activityThreadSection, isActivityThreadStandingBy } from './activity-inbox-sections'
import { ActivityThreadRow } from './thread-list/activity-thread-row'
import { makeRepo, makeTabWithIds, makeWorktree } from './development/activity-test-fixtures-local'
import type { AgentPaneThread } from './threads/activity-thread-types'

const NOW = Date.now()
const minutesAgo = (minutes: number): number => NOW - minutes * 60_000
const worktree = makeWorktree()
const LEAF_IDS: Record<string, string> = {
  'silent-only': '11111111-1111-4111-8111-111111111111',
  'after-answer': '22222222-2222-4222-8222-222222222222',
  'real-answer': '33333333-3333-4333-8333-333333333333'
}

function answered(tabId: string, prompt: string, at: number, reply: string): AgentStatusEntry {
  return {
    state: 'done',
    prompt,
    updatedAt: at,
    stateStartedAt: at,
    paneKey: makePaneKey(tabId, LEAF_IDS[tabId]!),
    stateHistory: [],
    agentType: 'claude',
    lastAssistantMessage: reply
  }
}

/** The bot's next wake: it works, then ends its turn with `reply`. */
function nextTurn(previous: AgentStatusEntry, at: number, reply: string): AgentStatusEntry {
  const working = resolveAgentStatusLiveEntryStateHistory(previous, { state: 'working' }, at)
  const workingEntry: AgentStatusEntry = {
    ...previous,
    state: 'working',
    prompt: 'Hourly wake: check the setup on every machine.',
    updatedAt: at,
    stateStartedAt: at,
    stateHistory: working.history,
    lastCompletedAssistantMessage: working.lastCompletedAssistantMessage,
    lastAssistantMessage: undefined
  }
  const doneAt = at + 60_000
  const done = resolveAgentStatusLiveEntryStateHistory(workingEntry, { state: 'done' }, doneAt)
  return {
    ...workingEntry,
    state: 'done',
    updatedAt: doneAt,
    stateStartedAt: doneAt,
    stateHistory: done.history,
    lastCompletedAssistantMessage: done.lastCompletedAssistantMessage,
    lastAssistantMessage: reply
  }
}

const CASES = [
  {
    tabId: 'silent-only',
    label: 'Silent turns, no earlier answer',
    entry: nextTurn(
      nextTurn(
        answered('silent-only', 'Start watching', minutesAgo(300), 'NO_REPLY'),
        minutesAgo(120),
        'NO_REPLY'
      ),
      minutesAgo(10),
      'NO_REPLY'
    )
  },
  {
    tabId: 'after-answer',
    label: 'Silent turns after an answer you have not cleared',
    entry: nextTurn(
      nextTurn(
        answered(
          'after-answer',
          'Check the boxes',
          minutesAgo(200),
          'robo-pc-107 needs a reboot: its disk is full.'
        ),
        minutesAgo(120),
        'NO_REPLY'
      ),
      minutesAgo(10),
      '**NO_REPLY**'
    )
  },
  {
    tabId: 'real-answer',
    label: 'A real answer after a silent turn',
    entry: nextTurn(
      nextTurn(
        answered('real-answer', 'Watch CI', minutesAgo(200), 'NO_REPLY'),
        minutesAgo(120),
        'NO_REPLY'
      ),
      minutesAgo(10),
      'CI on main failed twice in the type check; I opened an issue.'
    )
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
      [worktree.id]: CASES.map(({ tabId, label }) => ({
        ...makeTabWithIds(tabId, worktree.id, label),
        customTitle: label
      }))
    },
    worktreeMap: new Map([[worktree.id, worktree]]),
    repoMap: new Map([[repo.id, repo]]),
    acknowledgedAgentsByPaneKey: {},
    activityClearedAtByPaneKey: {},
    now: NOW
  })
  return buildAgentPaneThreads({
    events,
    liveAgentByPaneKey: {},
    // As the app passes it: each pane's own status row, here the silent turn.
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
      {CASES.map(({ tabId, label }) => {
        const thread = built.find((each) => each.paneKey.startsWith(`${tabId}:`))
        return (
          <div key={tabId} className="space-y-1">
            <div className="text-xs text-muted-foreground">
              {label}:{' '}
              <span className="font-semibold text-foreground">
                {thread ? sectionOf(thread) : 'not listed'}
              </span>
              {thread?.unread ? ' · unread' : ' · read'}
            </div>
            {thread ? (
              <ActivityThreadRow
                thread={thread}
                selected={false}
                compactMode={false}
                canJump
                onSelect={() => {}}
                onJump={() => {}}
                onMarkRead={() => {}}
              />
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export const quietBotTurns = defineFixture({
  width: 340,
  render: () => <Cards />
})

import { describe, expect, it } from 'vitest'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { AgentStateHistoryEntry } from '../../../../../shared/agent-status/lifecycle/agent-state-history'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { buildActivityEvents } from './activity-event-builder'
import { resolveAgentStatusLiveEntryStateHistory } from '../../../../../shared/agent-status/lifecycle/agent-status-live-entry-state-history'
import { statusPreviewForEntry } from '../threads/activity-thread-presentation'
import {
  makeRepo,
  makeTab,
  makeWorktree,
  PANE_KEY
} from '../development/activity-test-fixtures-local'

// Local (glass build): a cleared open agent stays listed under Standing by (397ab27fcf), so its
// events at or before the cutoff collapse into one cleared stand-in instead of vanishing.

function historyEntry(
  startedAt: number,
  state: AgentStateHistoryEntry['state']
): AgentStateHistoryEntry {
  return { state, prompt: `prompt-${startedAt}`, startedAt }
}

function build(args: {
  entries: Record<string, AgentStatusEntry>
  activityClearedAtByPaneKey: Record<string, number>
}) {
  const repo = makeRepo()
  const worktree = makeWorktree()
  const tab = makeTab()
  return buildActivityEvents({
    chatNames: new Map(),
    agentStatusByPaneKey: acceptedAgentStatuses(Object.entries(args.entries)),
    tabsByWorktree: { [worktree.id]: [tab] },
    worktreeMap: new Map([[worktree.id, worktree]]),
    repoMap: new Map([[repo.id, repo]]),
    acknowledgedAgentsByPaneKey: {},
    activityClearedAtByPaneKey: args.activityClearedAtByPaneKey,
    now: 100_000
  })
}

describe('buildActivityEvents cleared cutoff (local)', () => {
  const doneEntry: AgentStatusEntry = {
    state: 'done',
    prompt: 'finish it',
    updatedAt: 2_000,
    stateStartedAt: 2_000,
    paneKey: PANE_KEY,
    stateHistory: [historyEntry(1_000, 'done')],
    agentType: 'claude'
  }

  it('replaces an open agent events at or before the cutoff with one cleared stand-in', () => {
    const { events } = build({
      entries: { [PANE_KEY]: doneEntry },
      activityClearedAtByPaneKey: { [PANE_KEY]: 2_000 }
    })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ state: 'done', cleared: true, unread: false })
  })

  it('keeps events newer than the cutoff', () => {
    const { events } = build({
      entries: { [PANE_KEY]: doneEntry },
      activityClearedAtByPaneKey: { [PANE_KEY]: 1_000 }
    })
    expect(events.map((event) => event.timestamp)).toEqual([2_000])
  })
})

// Local (glass build): a bot turn that ends with only NO_REPLY is no news. It brings no card to the
// Inbox, makes nothing unread and never shows its marker; the answer before it stays the card's.
describe('buildActivityEvents silent turns (local)', () => {
  const answer = 'The report is ready.'
  const answered: AgentStatusEntry = {
    state: 'done',
    prompt: 'write the report',
    updatedAt: 1_000,
    stateStartedAt: 1_000,
    paneKey: PANE_KEY,
    stateHistory: [],
    agentType: 'claude',
    lastAssistantMessage: answer
  }

  // The bot's next wake: it works, then ends with only the marker.
  function silentTurnAfter(previous: AgentStatusEntry, at: number): AgentStatusEntry {
    const working = resolveAgentStatusLiveEntryStateHistory(previous, { state: 'working' }, at)
    const workingEntry: AgentStatusEntry = {
      ...previous,
      state: 'working',
      prompt: 'hourly wake',
      updatedAt: at,
      stateStartedAt: at,
      stateHistory: working.history,
      lastCompletedAssistantMessage: working.lastCompletedAssistantMessage,
      lastAssistantMessage: undefined
    }
    const done = resolveAgentStatusLiveEntryStateHistory(workingEntry, { state: 'done' }, at + 500)
    return {
      ...workingEntry,
      state: 'done',
      updatedAt: at + 500,
      stateStartedAt: at + 500,
      stateHistory: done.history,
      lastCompletedAssistantMessage: done.lastCompletedAssistantMessage,
      lastAssistantMessage: 'NO_REPLY'
    }
  }

  it('keeps the uncleared answer before two silent turns as the card, unread as it was', () => {
    const entry = silentTurnAfter(silentTurnAfter(answered, 2_000), 3_000)
    const { events } = build({ entries: { [PANE_KEY]: entry }, activityClearedAtByPaneKey: {} })
    expect(events.map((event) => [event.timestamp, event.unread])).toEqual([[1_000, true]])
    expect(statusPreviewForEntry(events[0]!.entry, events[0]!.state)).toBe(answer)
  })

  it('stands an agent with only silent turns by, read and without the marker', () => {
    const silent = silentTurnAfter({ ...answered, lastAssistantMessage: 'NO_REPLY' }, 2_000)
    const { events } = build({ entries: { [PANE_KEY]: silent }, activityClearedAtByPaneKey: {} })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ cleared: true, unread: false })
    expect(statusPreviewForEntry(events[0]!.entry, events[0]!.state)).not.toContain('NO_REPLY')
  })

  it('still lists a real answer after a silent turn', () => {
    const silent = silentTurnAfter(answered, 2_000)
    const next = resolveAgentStatusLiveEntryStateHistory(silent, { state: 'working' }, 3_000)
    const entry: AgentStatusEntry = {
      ...silent,
      state: 'done',
      updatedAt: 3_500,
      stateStartedAt: 3_500,
      stateHistory: [...next.history, { state: 'working', prompt: 'next', startedAt: 3_000 }],
      lastCompletedAssistantMessage: next.lastCompletedAssistantMessage,
      lastAssistantMessage: 'New findings.'
    }
    const { events } = build({ entries: { [PANE_KEY]: entry }, activityClearedAtByPaneKey: {} })
    expect(events.map((event) => event.timestamp)).toEqual([3_500, 1_000])
    expect(statusPreviewForEntry(entry, 'done')).toBe('New findings.')
  })
})

// Local (glass build): a bot's Home chat is a structured chat. Its host shows an earlier line in
// place of the marker and marks the turn quiet instead (structured-status-ingest.ts), as a real
// scheduled run's row did on 2026-12-29: the row alone looked like a fresh answer.
describe('buildActivityEvents silent structured chat turns (local)', () => {
  const answer = 'All of this is finished: both chatbot fixes are live on the test site.'
  const narration = 'No comments and no edits since 1 December. Renewing the reminder.'
  const answered: AgentStatusEntry = {
    state: 'done',
    prompt: 'Ship both fixes to test.',
    updatedAt: 1_000,
    stateStartedAt: 1_000,
    paneKey: PANE_KEY,
    stateHistory: [],
    agentType: 'claude',
    mainAgent: { state: 'done', stateStartedAt: 1_000, outcome: 'success' },
    lastAssistantMessage: answer
  }

  function quietRunAfter(previous: AgentStatusEntry, at: number): AgentStatusEntry {
    const working = resolveAgentStatusLiveEntryStateHistory(previous, { state: 'working' }, at)
    const workingEntry: AgentStatusEntry = {
      ...previous,
      state: 'working',
      prompt: '[Orca sent this automation run. No person sent a new message.]',
      updatedAt: at,
      stateStartedAt: at,
      stateHistory: working.history,
      lastCompletedAssistantMessage: working.lastCompletedAssistantMessage,
      lastAssistantMessage: 'Checking the ticket.',
      mainAgent: { state: 'working', stateStartedAt: at }
    }
    const done = resolveAgentStatusLiveEntryStateHistory(workingEntry, { state: 'done' }, at + 500)
    return {
      ...workingEntry,
      state: 'done',
      updatedAt: at + 500,
      stateStartedAt: at + 500,
      stateHistory: done.history,
      lastCompletedAssistantMessage: done.lastCompletedAssistantMessage,
      lastAssistantMessage: narration,
      mainAgent: { state: 'done', stateStartedAt: at + 500, outcome: 'success' },
      quietTurn: true
    }
  }

  it('keeps the earlier answer, unread as it was, through two quiet runs', () => {
    const entry = quietRunAfter(quietRunAfter(answered, 2_000), 3_000)
    const { events } = build({ entries: { [PANE_KEY]: entry }, activityClearedAtByPaneKey: {} })
    expect(events.map((event) => [event.timestamp, event.unread])).toEqual([[1_000, true]])
    expect(statusPreviewForEntry(events[0]!.entry, events[0]!.state)).toBe(answer)
  })

  it('brings a read answer back to nothing after a quiet run', () => {
    const entry = quietRunAfter(answered, 2_000)
    const { events } = build({
      entries: { [PANE_KEY]: entry },
      activityClearedAtByPaneKey: { [PANE_KEY]: 1_000 }
    })
    expect(events).toHaveLength(1)
    // The card keeps the answer's time: a silent run moves no clock.
    expect(events[0]).toMatchObject({ cleared: true, unread: false, timestamp: 1_000 })
    expect(statusPreviewForEntry(entry, 'done')).not.toBe(narration)
  })

  it('still lists a failed run', () => {
    const entry: AgentStatusEntry = {
      ...quietRunAfter(answered, 2_000),
      mainAgent: { state: 'done', stateStartedAt: 2_500, outcome: 'failure' }
    }
    const { events } = build({ entries: { [PANE_KEY]: entry }, activityClearedAtByPaneKey: {} })
    expect(events.map((event) => event.timestamp)).toEqual([2_500, 1_000])
  })
})

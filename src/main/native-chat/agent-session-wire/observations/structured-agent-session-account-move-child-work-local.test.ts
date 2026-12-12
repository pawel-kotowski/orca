import { describe, expect, it } from 'vitest'
import type { AgentChildWorkEvidence } from '../../../../shared/agent-status/child-work/agent-status-child-work-evidence'
import type { AgentChildWorkKind } from '../../../../shared/agent-status/child-work/agent-status-child-work'
import { childWorkHoldsAccountMove } from './structured-agent-session-account-move-child-work-local'
import { StructuredAgentSessionOpenChildWork } from './structured-agent-session-open-child-work'

const live = (id: string, kind: AgentChildWorkKind): AgentChildWorkEvidence => ({
  type: 'live',
  observedAt: 1,
  child: {
    handle: { idKind: 'task_id', id, runId: `${id}-r` },
    kind,
    residency: 'background',
    state: 'working',
    stoppable: true
  }
})
const ended = (id: string): AgentChildWorkEvidence => ({
  type: 'ended',
  observedAt: 2,
  handle: { idKind: 'task_id', id, runId: `${id}-r` },
  outcome: 'succeeded'
})

describe('open work through an account move', () => {
  it('lets background shells and monitors go, and holds for a subagent on an account not spent', () => {
    expect(childWorkHoldsAccountMove([], false)).toBe(false)
    expect(childWorkHoldsAccountMove(['command', 'monitor'], false)).toBe(false)
    expect(childWorkHoldsAccountMove(['command', 'agent'], false)).toBe(true)
    expect(childWorkHoldsAccountMove(['workflow'], false)).toBe(true)
    expect(childWorkHoldsAccountMove(['unknown'], false)).toBe(true)
    // A spent account: nothing on it can go on, so nothing holds the move.
    expect(childWorkHoldsAccountMove(['agent', 'workflow', 'unknown'], true)).toBe(false)
  })

  it('knows the kind of each open piece of work, and forgets it when it ends', () => {
    const tracker = new StructuredAgentSessionOpenChildWork()
    tracker.observe('s', [live('watch', 'command'), live('helper', 'agent')])
    expect(tracker.openKinds('s').sort()).toEqual(['agent', 'command'])
    tracker.observe('s', [ended('helper')])
    expect(tracker.openKinds('s')).toEqual(['command'])
    expect(tracker.hasOpen('s')).toBe(true)
    tracker.observe('s', [ended('watch')])
    expect(tracker.openKinds('s')).toEqual([])
    expect(tracker.openKinds('other')).toEqual([])
  })
})

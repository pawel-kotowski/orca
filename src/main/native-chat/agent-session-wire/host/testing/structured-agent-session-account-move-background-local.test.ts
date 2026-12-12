// A chat moved to another account while its agent left background work running: a shell or a
// monitor never keeps the agent on the old account once its turn is over; a subagent does, unless
// the old account is spent. Reproduces a chat stopped at its usage limit whose background disk
// watcher kept every account switch ("after its work ends") and every "continue" on the spent one.
import { afterEach, expect, it } from 'vitest'
import type { AgentChildWorkEvidence } from '../../../../../shared/agent-status/child-work/agent-status-child-work-evidence'
import type { AgentChildWorkKind } from '../../../../../shared/agent-status/child-work/agent-status-child-work'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from './structured-agent-session-queued-message-rig.test-fixture'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION
} from './structured-agent-session-host-test-data.test-fixture'
import { eventually } from './structured-agent-session-queued-message-rig-provider.test-fixture'
import { appendUsageLimitedTurn } from './structured-agent-session-usage-limited-turn.test-fixture'
import { releaseIdleChatsOnOtherAccount } from '../structured-agent-session-account-switch'

let rig: QueuedMessageTestRig | undefined
afterEach(async () => rig?.dispose())

const home = (path: string) => ({ variable: 'CLAUDE_CONFIG_DIR', path })

function openWork(id: string, kind: AgentChildWorkKind): AgentChildWorkEvidence {
  return {
    type: 'live',
    observedAt: NOW,
    child: {
      handle: { idKind: 'task_id', id, runId: `${id}-run` },
      kind,
      residency: 'background',
      state: kind === 'monitor' ? 'monitoring' : 'working',
      stoppable: true
    }
  }
}

/** A Claude chat with one finished turn on account A, whose agent starts under the selected folder. */
async function idleChat() {
  let selected = '/homes/a'
  const current = await createQueuedMessageTestRig({
    agent: 'claude',
    restartable: true,
    acquiredAccountHome: () => home(selected)
  })
  rig = current
  current.host.deps.launchAccountHome = async () => home(selected)
  await current.settleAccepted(await current.workingSend(), 'one')
  await eventually(() => {
    const { conversationDelivery, sessions } = current.host.collaboratorsForTests()
    expect(conversationDelivery.loop.isRunning(SESSION)).toBe(false)
    expect(sessions.get(SESSION)?.activityRead).toBeUndefined()
  })
  const session = () => current.host.collaboratorsForTests().sessions.get(SESSION)!
  return {
    rig: current,
    host: current.host,
    child: () => session().child,
    select: (path: string) => {
      selected = path
    },
    leaveRunning: (id: string, kind: AgentChildWorkKind) =>
      current.host.publishChildWorkEvidence(SESSION, [openWork(id, kind)]),
    hitUsageLimit: () =>
      appendUsageLimitedTurn(session().journal, {
        fence: session().child!.fence,
        resetsAt: NOW + 60_001,
        name: 'spent',
        at: NOW + 1
      }),
    /** "continue", as the usage-limit row's Continue or a typed message sends it. */
    sendContinue: async () => {
      const fence = current.store.getConversation(SESSION)!.currentFence
      const { id, result } = current.send('continue', undefined, { fence })
      expect(await result).toMatchObject({ ok: true })
      await eventually(async () =>
        expect((await current.submission(id))?.handedOverAt).toBeDefined()
      )
    }
  }
}

it('reads a background shell as open work, as the live chat did', async () => {
  const chat = await idleChat()
  chat.leaveRunning('disk-watch', 'command')
  expect(await chat.host.sessionOwesWork(SESSION)).toBe(true)
})

it('moves a usage-limited chat with a background shell to the new account on "continue"', async () => {
  const chat = await idleChat()
  await chat.hitUsageLimit()
  chat.leaveRunning('disk-watch', 'command')
  chat.select('/homes/b')
  // The chat's own switch: the move is not held for the watcher.
  expect(await chat.host.sessionOwesWorkForAccountMove(SESSION)).toBe(false)
  await chat.sendContinue()
  await eventually(() => expect(chat.child()?.accountHome).toEqual(home('/homes/b')))
})

it('moves a usage-limited chat even with a subagent running, which cannot go on there either', async () => {
  const chat = await idleChat()
  await chat.hitUsageLimit()
  chat.leaveRunning('helper', 'agent')
  chat.select('/homes/b')
  expect(await chat.host.sessionOwesWorkForAccountMove(SESSION)).toBe(false)
  expect(await chat.host.stopAgentBetweenTurns(SESSION)).toBe(true)
  expect(chat.child()).toBeNull()
})

it('`orca chat login` stops an idle agent at once under a background shell or monitor', async () => {
  const chat = await idleChat()
  chat.leaveRunning('disk-watch', 'command')
  chat.leaveRunning('log-tail', 'monitor')
  expect(await chat.host.stopAgentBetweenTurns(SESSION)).toBe(true)
  expect(chat.child()).toBeNull()
})

it('an idle agent with a subagent running on an account not spent waits for it', async () => {
  const chat = await idleChat()
  chat.leaveRunning('helper', 'agent')
  const idle = chat.child()
  expect(await chat.host.sessionOwesWorkForAccountMove(SESSION)).toBe(true)
  expect(await chat.host.stopAgentBetweenTurns(SESSION)).toBe(false)
  chat.select('/homes/b')
  await releaseIdleChatsOnOtherAccount(chat.host, 'claude', () => true)
  expect(chat.child()).toBe(idle)
})

it("the chat's account switch stops an idle agent under a background shell", async () => {
  const chat = await idleChat()
  chat.leaveRunning('disk-watch', 'command')
  chat.select('/homes/b')
  await releaseIdleChatsOnOtherAccount(chat.host, 'claude', () => true)
  expect(chat.child()).toBeNull()
})

it('keeps the background shell on a plain "continue" that stays on the same account', async () => {
  const chat = await idleChat()
  await chat.hitUsageLimit()
  chat.leaveRunning('disk-watch', 'command')
  const kept = chat.child()
  await chat.sendContinue()
  expect(chat.child()).toBe(kept)
})

import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../native-chat-types'
import { summarizeNativeChatConversation } from './native-chat-conversation-summary'

function user(id: string, text: string, timestamp: number, extra = {}): NativeChatMessage {
  return {
    id,
    role: 'user',
    blocks: [{ type: 'text', text }],
    timestamp,
    source: 'transcript',
    ...extra
  }
}

describe('summarizeNativeChatConversation: the person’s own last prompt', () => {
  it('skips task notifications, Orca mail and other agents when naming the last prompt and its time', () => {
    const summary = summarizeNativeChatConversation(
      [
        user('u1', 'ship it', 100),
        user('u2', '<task-notification><status>completed</status></task-notification>', 200),
        user('u3', 'You have 1 orchestration message. Run `orca orchestration check`.', 300),
        user('u4', 'worker report', 400, {
          from: { kind: 'agent', senders: [] }
        })
      ],
      { working: false, startsAtFirstMessage: true }
    )
    expect(summary.lastPrompt).toBe('ship it')
    expect(summary.lastPromptAt).toBe(100)
  })
})

// Local (glass build): a bot turn whose last words are only NO_REPLY is no news. The rows below
// follow two real bot Home chats as Orca decodes their Claude transcripts (2026-12-29).
describe('summarizeNativeChatConversation: silent bot turns', () => {
  const said = (
    id: string,
    text: string,
    timestamp: number,
    role: NativeChatMessage['role']
  ): NativeChatMessage => ({
    id,
    role,
    blocks: [{ type: 'text', text }],
    timestamp,
    source: 'transcript'
  })
  const tool = (id: string, timestamp: number): NativeChatMessage[] => [
    {
      id,
      role: 'assistant',
      blocks: [{ type: 'tool-call', name: 'Bash', input: { command: 'orca bot item show 9' } }],
      timestamp,
      source: 'transcript'
    },
    {
      id: `${id}:result`,
      role: 'tool',
      blocks: [{ type: 'tool-result', output: 'ok' }],
      timestamp: timestamp + 1,
      source: 'transcript'
    }
  ]
  const answer = 'All of this is finished: both chatbot fixes are live on the test site.'

  // mac-chatbot-development: a scheduled run calls tools, says one line, then only NO_REPLY.
  const scheduledRun: NativeChatMessage[] = [
    said('u1', 'Ship both fixes to test.', 100, 'user'),
    ...tool('a1', 110),
    said('a2', answer, 120, 'assistant'),
    said('s1', 'Context compacted', 130, 'system'),
    said('u2', '<command-name>/compact</command-name>', 131, 'user'),
    said(
      'u3',
      '[Orca sent this automation run. No person sent a new message.]\n\nItem 9',
      200,
      'user'
    ),
    ...tool('a3', 210),
    said('r1', 'I’m skipping the comments and checking the description.', 220, 'reasoning'),
    ...tool('a4', 230),
    said(
      'a5',
      'No comments and no edits since 1 December, so no new answers. Renewing the reminder.',
      240,
      'assistant'
    ),
    ...tool('a6', 250),
    said('a7', 'NO_REPLY', 260, 'assistant')
  ]

  it('keeps the answer before a scheduled silent run, with its prompt', () => {
    const summary = summarizeNativeChatConversation(scheduledRun, {
      working: false,
      startsAtFirstMessage: true
    })
    expect(summary).toMatchObject({
      lastPrompt: 'Ship both fixes to test.',
      finalAnswer: answer,
      steps: []
    })
  })

  // daw-products-development: worker mail, task notices and stop-hook rows each end with NO_REPLY
  // while its workers run, so the card reads as working.
  it('never shows the marker while silent turns follow each other and workers run', () => {
    const messages: NativeChatMessage[] = [
      said('u1', 'Make the assistant work with code.', 100, 'user'),
      said('a1', 'Good morning. The assistant in the chat now writes files.', 110, 'assistant'),
      said(
        'u2',
        '[Orca sent this automation run. No person sent a new message.]\n\nHourly wake.',
        200,
        'user'
      ),
      ...tool('a2', 210),
      said('a3', 'NO_REPLY', 220, 'assistant'),
      said(
        's1',
        'Stop hook feedback: Your turn ended while work you started is still running',
        221,
        'system'
      ),
      said('a4', 'NO_REPLY', 222, 'assistant'),
      said('s2', '<task-notification>\n<task-id>bsip42sxv</task-id>', 300, 'system'),
      ...tool('a5', 310),
      said('a6', 'NO_REPLY', 320, 'assistant'),
      said('u3', '──── From: structworker_7df0 (worker_done) ────\nSubject: Landed', 400, 'user'),
      said('r1', 'I’m noting the windows being white is fine.', 410, 'reasoning'),
      ...tool('a7', 420),
      said('a8', 'NO_REPLY', 430, 'assistant'),
      said('s3', '<task-notification>\n<task-id>b46wautjv</task-id>', 500, 'system'),
      ...tool('a9', 510)
    ]
    const summary = summarizeNativeChatConversation(messages, {
      working: true,
      startsAtFirstMessage: true
    })
    expect(JSON.stringify(summary)).not.toContain('NO_REPLY')
    expect(summary).toMatchObject({
      lastPrompt: 'Make the assistant work with code.',
      finalAnswer: 'Good morning. The assistant in the chat now writes files.'
    })
  })

  it('keeps a real answer that a later silent task turn followed', () => {
    const messages: NativeChatMessage[] = [
      said('u1', 'Check the deploy.', 100, 'user'),
      said('a1', 'The deploy is live.', 110, 'assistant'),
      said('s1', '<task-notification>\n<task-id>b1</task-id>', 200, 'system'),
      said('a2', 'NO_REPLY', 210, 'assistant')
    ]
    expect(
      summarizeNativeChatConversation(messages, { working: false, startsAtFirstMessage: true })
    ).toMatchObject({ lastPrompt: 'Check the deploy.', finalAnswer: 'The deploy is live.' })
  })
})

describe('summarizeNativeChatConversation: words right before the marker', () => {
  it('reads them as the answer, as the bot host does, without the marker', () => {
    const messages: NativeChatMessage[] = [
      user('u1', 'Check the deploy.', 100),
      {
        id: 'a1',
        role: 'assistant',
        blocks: [
          { type: 'text', text: 'The deploy is live.' },
          { type: 'text', text: 'NO_REPLY' }
        ],
        timestamp: 110,
        source: 'transcript'
      }
    ]
    expect(
      summarizeNativeChatConversation(messages, { working: false, startsAtFirstMessage: true })
    ).toMatchObject({
      lastPrompt: 'Check the deploy.',
      finalAnswer: 'The deploy is live.',
      steps: []
    })
  })
})

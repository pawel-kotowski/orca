import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../../../shared/native-chat/native-chat-types'
import {
  findInTerminalChatRows,
  findInTerminalChatTranscript,
  terminalChatFindRows
} from './terminal-chat-transcript-find-local'

function message(id: string, order: number, role: 'user' | 'assistant', text: string) {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the find reads only id, role, order and text blocks.
  return { id, role, transcriptOrder: order, blocks: [{ type: 'text', text }] } as NativeChatMessage
}

const rows = terminalChatFindRows([
  message('u1', 10, 'user', 'Deploy the **worker** please'),
  message('a1', 20, 'assistant', 'The worker is deployed. Worker logs are clean.'),
  message('u2', 30, 'user', 'And the web app?'),
  message('a2', 40, 'assistant', 'No worker change there.')
])

describe('terminal chat Find over the whole transcript (local)', () => {
  it('counts the text each message draws, markdown removed, case folded', () => {
    expect(rows.map((row) => row.itemId)).toEqual(['u1', 'a1', 'u2', 'a2'])
    expect(findInTerminalChatRows(rows, { query: 'Worker' })).toMatchObject({
      totalMatches: 4,
      complete: true,
      match: { itemId: 'u1', sequence: 10, occurrence: 0, index: 0 }
    })
  })

  it('lists the drawn range and counts what lies before it', () => {
    const result = findInTerminalChatRows(rows, { query: 'worker', range: { from: 30, to: 40 } })
    expect(result.before).toBe(3)
    expect(result.covered).toEqual([
      { itemId: 'u2', sequence: 30, count: 0, startIndex: 3 },
      { itemId: 'a2', sequence: 40, count: 1, startIndex: 3 }
    ])
  })

  it('answers a match by its place, for Next and Previous past the drawn rows', () => {
    expect(findInTerminalChatRows(rows, { query: 'worker', index: 2 }).match).toEqual({
      itemId: 'a1',
      sequence: 20,
      occurrence: 1,
      index: 2
    })
    expect(findInTerminalChatRows(rows, { query: 'worker', index: 9 }).match).toBeNull()
  })

  it('matches smart quotes and a final sigma as upstream Find does', () => {
    const quoted = terminalChatFindRows([
      message('a3', 50, 'assistant', 'It\u2019s done, \u03bb\u03cc\u03b3\u03bf\u03c2')
    ])
    expect(findInTerminalChatRows(quoted, { query: "it's" }).totalMatches).toBe(1)
    expect(
      findInTerminalChatRows(quoted, { query: '\u03bb\u03cc\u03b3\u03bf\u03c3' }).totalMatches
    ).toBe(1)
  })

  it('finds the first hit from the anchor, wrapping to the top', () => {
    expect(
      findInTerminalChatRows(rows, { query: 'deploy', anchor: 30, firstOnly: true }).match
    ).toMatchObject({ itemId: 'u1', sequence: 10, index: -1 })
  })
})

describe('reading the transcript file', () => {
  let dir: string | undefined
  afterEach(async () => {
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('searches every line of a Claude transcript, older pages included', async () => {
    dir = await mkdtemp(join(tmpdir(), 'orca-find-'))
    const path = join(dir, 'session-1.jsonl')
    const line = (uuid: string, type: 'user' | 'assistant', text: string) =>
      JSON.stringify({
        type,
        uuid,
        sessionId: 'session-1',
        timestamp: '2026-12-05T10:00:00.000Z',
        message:
          type === 'user'
            ? { role: 'user', content: text }
            : { role: 'assistant', id: `m-${uuid}`, content: [{ type: 'text', text }] }
      })
    const lines = [line('u-old', 'user', 'find the needle early')]
    for (let at = 0; at < 300; at++) {
      lines.push(line(`a-${at}`, 'assistant', `filler reply ${at}`))
    }
    lines.push(line('u-new', 'user', 'one more needle at the end'))
    await writeFile(path, `${lines.join('\n')}\n`)
    const result = await findInTerminalChatTranscript(
      { agent: 'claude', sessionId: 'session-1', transcriptPath: path },
      { query: 'needle' }
    )
    expect(result.totalMatches).toBe(2)
    expect(result.complete).toBe(true)
    expect(result.match?.sequence).toBeLessThan(
      (
        await findInTerminalChatTranscript(
          { agent: 'claude', sessionId: 'session-1', transcriptPath: path },
          { query: 'needle', index: 1 }
        )
      ).match!.sequence
    )
  })
})

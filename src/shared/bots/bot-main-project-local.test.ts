// Local (glass build): a bot's main project is saved, cleared, and kept through a load and save.
import { describe, expect, it } from 'vitest'
import { makeTestBot } from '../../main/bots/core/bot.test-fixture'
import { partitionPersistedBots } from '../bot-types'
import { applyBotUpdates } from '../rpc-contract/bots-params'
import { BotUpdate } from '../rpc-contract/bots-lifecycle-params'

describe('bot main project', () => {
  it('is set by an update and cleared by null', () => {
    const bot = makeTestBot()
    const set = applyBotUpdates(bot, { mainProject: 'repo-1' })
    expect(set.mainProject).toBe('repo-1')
    const cleared = applyBotUpdates(set, { mainProject: null })
    expect('mainProject' in cleared).toBe(false)
    // Another setting's edit leaves it as it was.
    expect(applyBotUpdates(set, { paused: true }).mainProject).toBe('repo-1')
  })

  it('passes the update schema, with null to clear, and refuses an empty id', () => {
    const edit = (mainProject: unknown) =>
      BotUpdate.safeParse({ botId: 'b1', updates: { mainProject } })
    expect(edit('repo-1').success).toBe(true)
    expect(edit(null).success).toBe(true)
    expect(edit('').success).toBe(false)
  })

  it('survives a load and save of the saved bots', () => {
    const saved = JSON.parse(JSON.stringify([makeTestBot({ mainProject: 'repo-1' })]))
    const [loaded] = partitionPersistedBots(saved, []).bots
    expect(loaded?.mainProject).toBe('repo-1')
  })
})

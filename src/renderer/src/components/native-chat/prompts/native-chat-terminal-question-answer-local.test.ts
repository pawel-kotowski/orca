// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hydrateNativeChatComposerDrafts } from '@/store/native-chat/drafts/native-chat-composer-draft-load'
import {
  flushNativeChatComposerDrafts,
  nativeChatComposerDraftWritesSettled
} from '@/store/native-chat/drafts/native-chat-composer-draft-persistence'
import {
  createMemoryNativeChatComposerDraftStorage,
  setNativeChatComposerDraftStorageForTests
} from '@/store/native-chat/drafts/native-chat-composer-draft-storage'
import { clearNativeChatComposerDraftsForTests } from '@/store/native-chat/drafts/native-chat-draft-reset'
import { NativeChatInteractiveCard } from './NativeChatInteractiveCard'

const PANE = 'tab-1:11111111-1111-4111-8111-111111111111'
let storage = createMemoryNativeChatComposerDraftStorage()

function ask(question: string, onDismiss = vi.fn()) {
  render(
    createElement(NativeChatInteractiveCard, {
      card: {
        kind: 'question',
        prompt: { questions: [{ question, multiSelect: false, options: [{ label: 'Short' }] }] }
      },
      answerPaneKey: PANE,
      onDismiss,
      send: {
        sendAnswer: () => ({ settleAfterMs: 0 }),
        sendRaw: () => {},
        sendRawVerified: async () => true,
        cancelPending: () => {},
        cancelAsk: async () => true,
        cancel: () => {}
      }
    })
  )
  return { field: screen.getByRole<HTMLTextAreaElement>('textbox'), onDismiss }
}

async function reloadWindow(): Promise<void> {
  flushNativeChatComposerDrafts()
  await nativeChatComposerDraftWritesSettled()
  cleanup()
  clearNativeChatComposerDraftsForTests()
  setNativeChatComposerDraftStorageForTests(storage)
  await hydrateNativeChatComposerDrafts()
}

beforeEach(async () => {
  storage = createMemoryNativeChatComposerDraftStorage()
  await reloadWindow()
})

afterEach(() => {
  cleanup()
  clearNativeChatComposerDraftsForTests()
})

it("keeps a terminal question's typed answer over a reload until the question is settled", async () => {
  fireEvent.change(ask('Which name?').field, { target: { value: 'half an answer' } })
  await reloadWindow()
  expect(ask('Another question?').field.value).toBe('')
  cleanup()
  const { field, onDismiss } = ask('Which name?')
  expect(field.value).toBe('half an answer')
  fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
  await vi.waitFor(() => expect(onDismiss).toHaveBeenCalled())
  await reloadWindow()
  expect(ask('Which name?').field.value).toBe('')
})

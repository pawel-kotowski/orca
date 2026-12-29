import { nativeChatAskDismissKey } from '../../../../../shared/native-chat/input/questions/native-chat-ask-dismiss-key'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { InteractivePromptCard } from '../../../../../shared/native-chat/input/native-chat-interactive-prompt'
import { NativeChatQuestionCard } from './NativeChatQuestionCard'
import { NativeChatTerminalQuestionCard } from './NativeChatTerminalQuestionCard'
import { NativeChatApprovalCard } from './NativeChatApprovalCard'
import type { NativeChatInteractiveSend } from '../session/terminal/send/use-native-chat-interactive-send'
import { fingerprintString } from '#shared/text/string-fingerprint'
import { writeNativeChatQuestionAnswerDraft } from './native-chat-question-answer-draft'

/** Dismiss only after acknowledged delivery; unmount cancels scheduled writes and ignores late results, but cannot recall issued writes. */
export function NativeChatInteractiveCard({
  card,
  send,
  onDismiss,
  onCollapse,
  requiresTerminal = false,
  onAnswerInTerminal,
  shouldFocus = false,
  answerInputRef,
  answerPaneKey
}: {
  card: NonNullable<InteractivePromptCard>
  send: NativeChatInteractiveSend
  /** Hide this occurrence after its answer write was acknowledged. */
  onDismiss: () => void
  /** Fold this occurrence to a strip above the composer, writing nothing. */
  onCollapse?: () => void
  requiresTerminal?: boolean
  onAnswerInTerminal?: () => void
  /** Take focus when the card takes the input region from the composer. */
  shouldFocus?: boolean
  /** Paste target while the prompt card replaces the composer. */
  answerInputRef?: React.RefObject<HTMLTextAreaElement | null>
  /** Local: the pane whose saved drafts keep a question's unsent answer across a window reload. */
  answerPaneKey?: string
}): React.JSX.Element {
  const { sendAnswer, sendRawVerified, cancelPending, cancelAsk } = send
  // Keep paced multi-step answers visible until delivery settles; block duplicate submissions meanwhile.
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const activeRef = useRef(true)
  const attemptRef = useRef(0)
  const cancellingRef = useRef(false)
  const [cancelling, setCancelling] = useState(false)
  const settle = useCallback((): void => {
    submittingRef.current = false
    setSubmitting(false)
    cancellingRef.current = false
    setCancelling(false)
  }, [])
  const askKey = card.kind === 'question' ? nativeChatAskDismissKey(card.prompt) : null
  const savedAnswer = useMemo(() => {
    if (!answerPaneKey || askKey === null) {
      return undefined
    }
    const asked = fingerprintString(askKey)
    return { sessionId: answerPaneKey, promptKey: asked, asked }
  }, [answerPaneKey, askKey])
  const dismissAnswered = (): void => {
    if (savedAnswer) {
      writeNativeChatQuestionAnswerDraft(savedAnswer, null)
    }
    onDismiss()
  }
  // Retire callbacks during commit; an already-issued write may still settle later.
  useLayoutEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
      attemptRef.current += 1
      cancelPending()
    }
  }, [cancelPending])

  if (card.kind === 'question') {
    if (requiresTerminal) {
      return (
        <NativeChatTerminalQuestionCard
          prompt={card.prompt}
          onAnswerInTerminal={onAnswerInTerminal}
        />
      )
    }
    return (
      <NativeChatQuestionCard
        key={askKey}
        prompt={card.prompt}
        savedAnswer={savedAnswer}
        isSubmitting={submitting}
        isCancelling={cancelling}
        answerInputRef={answerInputRef}
        onAnswer={(selections) => {
          if (submittingRef.current) {
            return
          }
          submittingRef.current = true
          const attempt = ++attemptRef.current
          const result = sendAnswer(card.prompt, selections, (delivered) => {
            if (!activeRef.current || attempt !== attemptRef.current) {
              return
            }
            settle()
            if (delivered) {
              dismissAnswered()
            }
          })
          if (result.settleAfterMs <= 0) {
            // Keep the card retryable if its PTY disappeared before submission.
            settle()
            return
          }
          setSubmitting(true)
        }}
        onCollapse={onCollapse}
        shouldFocus={shouldFocus}
        onCancel={() => {
          if (card.prompt.replyAsMessage) {
            // The agent is not waiting on this card, and Escape would interrupt its turn.
            dismissAnswered()
            return
          }
          if (cancellingRef.current) {
            return
          }
          settle()
          const attempt = ++attemptRef.current
          cancellingRef.current = true
          setCancelling(true)
          submittingRef.current = true
          setSubmitting(true)
          void cancelAsk()
            .catch(() => false)
            .then((delivered) => {
              if (!activeRef.current || attempt !== attemptRef.current) {
                return
              }
              settle()
              if (delivered) {
                dismissAnswered()
              }
            })
        }}
      />
    )
  }
  const choose = (raw: string): void => {
    if (submittingRef.current) {
      return
    }
    submittingRef.current = true
    const attempt = ++attemptRef.current
    setSubmitting(true)
    void sendRawVerified(raw, card.approval.startupDialog)
      .catch(() => false)
      .then((delivered) => {
        if (!activeRef.current || attempt !== attemptRef.current) {
          return
        }
        // The dialog stays up until its status settles; keep the lock so no message types into it.
        if (delivered && card.approval.startupDialog) {
          return
        }
        settle()
        if (delivered) {
          onDismiss()
        }
      })
  }
  return (
    <NativeChatApprovalCard
      approval={card.approval}
      shouldFocus={shouldFocus}
      isSubmitting={submitting}
      onChoose={choose}
      onCollapse={onCollapse}
      onOpenTerminal={onAnswerInTerminal}
      parsedFromTerminal
    />
  )
}

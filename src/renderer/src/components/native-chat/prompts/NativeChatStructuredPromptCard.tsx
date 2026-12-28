import type { RefObject } from 'react'
import { Collapse } from '@/components/ui/collapse'
import {
  KEPT_PROMPT_VIEWS,
  useNativeChatViewState
} from '../pane/ownership/native-chat-view-memory'
import { agentSessionPromptQuestions } from '../../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { structuredQuestionCard } from '../../../../../shared/native-chat/input/questions/structured-agent-question-card'
import {
  chatApprovalFromJournal,
  type InteractivePromptCard
} from '../../../../../shared/native-chat/input/native-chat-interactive-prompt'
import { sayNativeChatApprovalTranslated } from './native-chat-interactive-prompt'
import { NativeChatApprovalCard } from './NativeChatApprovalCard'
import { NativeChatStructuredQuestionCard } from './NativeChatStructuredQuestionCard'
import { NativeChatPromptStrip } from './NativeChatPromptCollapse'
import {
  NativeChatDockDetachedCardSlot,
  useNativeChatDockJoinedCard
} from '../pane/dock/native-chat-dock-joined-card'
import type { useStructuredPromptResponseHold } from './use-structured-prompt-response-hold'
import type { useStructuredPromptCollapse } from './use-structured-prompt-collapse'
import type { NativeChatQuestionAttachTo } from './use-native-chat-question-attachments'
import { useNativeChatApprovalDeclineWords } from './use-native-chat-approval-decline-words'
import type { NativeChatApprovalDeclineReply } from './use-native-chat-approval-decline-words'

type PromptResponse = ReturnType<typeof useStructuredPromptResponseHold>
type PromptItem = Parameters<PromptResponse['holds']>[0]

/** The chat's own open prompt in the slot above the message box: an approval or a question card,
 *  or its strip while folded. */
export function NativeChatStructuredPromptCard({
  prompt,
  promptResponse,
  collapse,
  stripTakesFocus = false,
  awaitingAuthority = false,
  onCancel,
  shouldFocus,
  answerInputRef,
  attachTo,
  declineReply
}: {
  prompt: PromptItem | null
  promptResponse: PromptResponse
  /** Local: the caller's per-session fold, which gives the message box back. Without it the fold
   *  is kept with the chat tab, as upstream's is. */
  collapse?: ReturnType<typeof useStructuredPromptCollapse>
  /** No message box shows below the fold (a subagent's view is open), so the strip takes focus. */
  stripTakesFocus?: boolean
  /** True while history stands in for the host's first currentRequests answer: keep card mounted, disable actions. */
  awaitingAuthority?: boolean
  declineReply?: NativeChatApprovalDeclineReply
  onCancel: () => void
  shouldFocus: boolean
  answerInputRef: RefObject<HTMLTextAreaElement | null>
  attachTo?: NativeChatQuestionAttachTo
}): React.JSX.Element | null {
  const joined = useNativeChatDockJoinedCard('prompt')
  const declineWords = useNativeChatApprovalDeclineWords(prompt, promptResponse, declineReply)
  const promptKey = prompt ? `${prompt.itemId}:${prompt.revision}` : undefined
  // Kept with the chat tab: a released chat returns with the question folded if the reader folded it.
  const [viewCollapsed, setViewCollapsed] = useNativeChatViewState(
    collapse || promptKey === undefined ? undefined : `prompt-collapsed:${promptKey}`,
    false,
    KEPT_PROMPT_VIEWS
  )
  if (prompt?.body.kind !== 'approval' && prompt?.body.kind !== 'question') {
    return null
  }
  const fold = collapse ?? {
    collapsed: viewCollapsed,
    collapse: () => setViewCollapsed(true),
    expand: () => setViewCollapsed(false)
  }
  const { collapsed } = fold
  // Upstream's own fold keeps the message box away, so its strip stands alone like a subagent view's.
  const stripStandsAlone = stripTakesFocus || !collapse
  const common = {
    memoryKey: promptKey,
    isSubmitting: awaitingAuthority || promptResponse.holds(prompt),
    onCancel: awaitingAuthority ? () => {} : onCancel,
    onCollapse: fold.collapse,
    shouldFocus: shouldFocus && !collapsed
  }
  let card: React.JSX.Element
  let strip: NonNullable<InteractivePromptCard>
  // An approval never fuses with a joined card; an open question card wears it on its top.
  let joinsCard = false
  if (prompt.body.kind === 'approval') {
    const approval = chatApprovalFromJournal(prompt.body, sayNativeChatApprovalTranslated)
    strip = { kind: 'approval', approval }
    card = (
      <NativeChatApprovalCard
        {...common}
        approval={approval}
        onChoose={(optionId) =>
          awaitingAuthority || void promptResponse.respond(prompt, { kind: 'option', optionId })
        }
        declineWords={
          declineWords && awaitingAuthority
            ? { ...declineWords, disabled: true, onSend: () => {} }
            : declineWords
        }
      />
    )
  } else {
    const questions = agentSessionPromptQuestions(prompt.body)
    strip = { kind: 'question', prompt: structuredQuestionCard(questions).prompt }
    joinsCard = !collapsed
    card = (
      <NativeChatStructuredQuestionCard
        {...common}
        questions={questions}
        onAnswer={(response) => awaitingAuthority || void promptResponse.respond(prompt, response)}
        // Detached while collapsed so a paste cannot edit the hidden draft.
        answerInputRef={collapsed ? undefined : answerInputRef}
        joinedAbove={joinsCard ? joined : null}
        attachTo={attachTo}
        collapsed={collapsed}
      />
    )
  }
  return (
    <>
      {joinsCard ? null : <NativeChatDockDetachedCardSlot card={joined} />}
      {/* Folded, the card stays mounted, so a partly answered question survives. */}
      <div data-native-chat-dock-contents className="contents">
        <Collapse open={!collapsed} keepMounted flexColumn className="min-h-0 shrink">
          {card}
        </Collapse>
      </div>
      <div data-native-chat-dock-contents className="contents">
        <Collapse open={collapsed} className="shrink-0">
          {/* With no message box below (a subagent's view is open), the strip keeps the card's bottom gutter. */}
          <div className={stripStandsAlone ? 'shrink-0 bg-chat-pane pb-4' : undefined}>
            <NativeChatPromptStrip
              card={strip}
              onExpand={fold.expand}
              takeFocus={stripStandsAlone}
            />
          </div>
        </Collapse>
      </div>
    </>
  )
}

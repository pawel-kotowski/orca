import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { NativeChatActivityCell } from './NativeChatActivityLine'
import {
  BotChatOpenQuestionCard,
  type BotChatOpenQuestionsProp
} from './bot-items/BotChatOpenQuestionCard'

/**
 * Local: a bot chat's open questions as cells of their own line above the message box. Upstream
 * moved them from the transcript into its running-work pill (#57491); the one-line strips stand in
 * for that pill, so each question is named here and a click opens upstream's own question card.
 */
export function nativeChatBotQuestionCells(
  questions: BotChatOpenQuestionsProp | undefined
): NativeChatActivityCell[] {
  if (!questions) {
    return []
  }
  return questions.items.map((item, index) => ({
    key: `question:${item.uid}:${item.question?.eventId ?? ''}`,
    node: <BotQuestionCell questions={questions} index={index} />
  }))
}

function BotQuestionCell({
  questions,
  index
}: {
  questions: BotChatOpenQuestionsProp
  index: number
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(index)
  const item = questions.items[index]
  const title = item?.title ?? ''
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setActiveIndex(index)
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          data-native-chat-bot-question=""
          title={title}
          className="flex h-4 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded px-0.5 text-left outline-none hover:bg-foreground/[0.06] focus-visible:ring-1 focus-visible:ring-ring"
        >
          <CircleHelp aria-hidden="true" className="size-3 shrink-0 text-agent-question" />
          <span className="shrink-0 text-chat-warning">
            {t('components.native-chat.runningWork.needsYou', 'Needs you')}
          </span>
          <span className="min-w-0 flex-1 truncate font-medium text-chat-foreground">{title}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-[min(36.25rem,calc(100vw-2rem))] p-0 pb-2"
      >
        <BotChatOpenQuestionCard
          bot={questions.bot}
          items={questions.items}
          activeIndex={activeIndex}
          onActiveIndexChange={setActiveIndex}
          onAnswered={(answered, eventId) => {
            questions.onAnswered(answered.uid, eventId)
            if (questions.items.length <= 1) {
              setOpen(false)
            }
          }}
          onAnswerFailed={(answered, eventId) => questions.onAnswerFailed?.(answered.uid, eventId)}
        />
      </PopoverContent>
    </Popover>
  )
}

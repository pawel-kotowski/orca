// Keep mounted for fading; hidden state is inert and excluded from assistive technology.
// Local: it sits in the message box's corner row, drawn like the box; upstream's glass circle
// position (centred, 8px above a worker pill or its open card via --native-chat-worker-jump-lift,
// stepping aside in a pane too short for both) is kept for the fallback without a message box.

import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown } from 'lucide-react'
import { useNativeChatCornerSlot } from '../../native-chat-corner-slot'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { keepFocusOnPress } from './native-chat-floating-button'

// Why: small and drawn like the message box (native-chat-appearance.css, data-native-chat-jump)
// (Paweł, 2026-11-09: "make go down button smaller and in style with input box").
const JUMP_BUTTON =
  'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-chat-foreground-faint hover:text-chat-foreground'

const READING_BACK_SETTLE_MS = 250
const READING_BACK_HOLD_MS = 600

/** The floating row over the transcript's foot, centred above a worker pill or its open card. */
const FLOATING_ROW =
  'pointer-events-none absolute inset-x-0 bottom-[max(calc(var(--spacing)*3),var(--native-chat-worker-jump-lift,0px))] flex items-end justify-center gap-2 px-12 @max-lg:px-3'

export function NativeChatJumpToLatest({
  visible,
  onJump,
  label: labelProp,
  beside
}: {
  visible: boolean
  onJump: () => void
  /** Jump to latest by default; names the button and its tooltip. */
  label?: string
  /** Another floating button sharing its row, before it. */
  beside?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const label = labelProp ?? t('components.native-chat.jumpToLatest', 'Jump to latest')
  const anchorRef = useRef<HTMLSpanElement>(null)
  const slot = useNativeChatCornerSlot(anchorRef)
  // Why: shown means the reader scrolled back; the message box halves while they read
  // (native-chat-appearance.css) and returns when they reach the end or start typing.
  // Why: resizing the box moves the transcript's end, which can flip "scrolled back" again; a
  // switch waits until the state has held (SETTLE) and never follows the last one too soon (HOLD),
  // so scrolling near the end cannot make the box flicker.
  const settleRef = useRef<{ timer: number | undefined; lastSwitchAt: number }>({
    timer: undefined,
    lastSwitchAt: Number.NEGATIVE_INFINITY
  })
  useEffect(() => {
    const root = anchorRef.current?.closest<HTMLElement>('[data-native-chat-root="true"]')
    if (!root) {
      return
    }
    const settle = settleRef.current
    const wanted = visible ? 'true' : 'false'
    if (root.dataset.nativeChatReadingBack === wanted) {
      return
    }
    const sinceSwitch = window.performance.now() - settle.lastSwitchAt
    const delay = Math.max(READING_BACK_SETTLE_MS, READING_BACK_HOLD_MS - sinceSwitch)
    settle.timer = window.setTimeout(() => {
      root.dataset.nativeChatReadingBack = wanted
      settle.lastSwitchAt = window.performance.now()
    }, delay)
    return () => window.clearTimeout(settle.timer)
  }, [visible])
  useEffect(() => {
    const root = anchorRef.current?.closest<HTMLElement>('[data-native-chat-root="true"]')
    return () => {
      if (root) {
        delete root.dataset.nativeChatReadingBack
      }
    }
  }, [])
  if (slot) {
    // Why: in the message box's corner row it takes no room while hidden, so the row stays put.
    return (
      <>
        <span ref={anchorRef} hidden />
        {beside ? <div className={FLOATING_ROW}>{beside}</div> : null}
        {visible
          ? createPortal(
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={label}
                    onMouseDown={keepFocusOnPress}
                    onClick={onJump}
                    data-native-chat-jump=""
                    data-native-chat-jump-latest=""
                    className={cn(
                      JUMP_BUTTON,
                      'animate-in fade-in-0 slide-in-from-bottom-1 duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:animate-none'
                    )}
                  >
                    <ArrowDown className="size-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={4}>
                  {label}
                </TooltipContent>
              </Tooltip>,
              slot
            )
          : null}
      </>
    )
  }
  // Without a message box (a launch prompt) it keeps its own corner over the transcript.
  return (
    <div data-native-chat-jump-latest="" className={FLOATING_ROW}>
      <span ref={anchorRef} hidden />
      {beside}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label}
            data-shown={visible}
            inert={!visible}
            aria-hidden={!visible || undefined}
            onMouseDown={keepFocusOnPress}
            onClick={onJump}
            data-native-chat-jump=""
            className={cn(
              JUMP_BUTTON,
              'pointer-events-auto transition-[opacity,translate] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none [[data-worker-dock-cramped]_&]:invisible data-[shown=false]:pointer-events-none data-[shown=false]:absolute data-[shown=false]:translate-y-1 data-[shown=false]:opacity-0'
            )}
          >
            <ArrowDown className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

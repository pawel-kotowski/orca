import React from 'react'
import { cn } from '@/lib/class-names'
import { observeOffscreenAnimation } from '@/lib/window-activity/offscreen-animation-pause'
import { handleSpinnerAnimationStart } from '@/components/ui/shared-animation-clock'

// Offscreen rings drop their animation; the restart on reveal re-anchors phase via animationstart.
function observeSpinner(el: HTMLSpanElement): () => void {
  return observeOffscreenAnimation(el)
}

// Why no border or reduced-motion fill (local build): the comet ring is drawn by main.css
// (`.agent-working-spinner`), and it keeps turning under reduced motion. Only the diameter is set here.
const BASE_CLASS = 'agent-working-spinner block shrink-0 rounded-full'

// Scale standard diameters with the UI spacing token, including native chat’s size setting.
const PRESET_CLASS: Record<number, string> = {
  7: `${BASE_CLASS} size-[7px]`,
  8: `${BASE_CLASS} size-2`,
  10: `${BASE_CLASS} size-2.5`,
  12: `${BASE_CLASS} size-3`,
  14: `${BASE_CLASS} size-3.5`
}

/** The one agent "working" mark: an arc over a faint track, rotated on the compositor (CSS) so it
 *  costs no JS input-thread work. Callers pick the diameter (or omit it to size via className). */
export const AgentWorkingSpinner = React.memo(function AgentWorkingSpinner({
  size,
  className
}: {
  /** Outer diameter in px at the default UI size. Omit to size via className (e.g. inset ring). */
  size?: number
  className?: string
}): React.JSX.Element {
  const preset = size === undefined ? undefined : PRESET_CLASS[size]
  return (
    <span
      ref={observeSpinner}
      aria-hidden="true"
      onAnimationStart={handleSpinnerAnimationStart}
      data-agent-spinner=""
      style={
        size !== undefined && preset === undefined ? { width: size, height: size } : undefined
      }
      className={
        className === undefined ? (preset ?? BASE_CLASS) : cn(preset ?? BASE_CLASS, className)
      }
    />
  )
})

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
const BASE_CLASS = 'agent-working-spinner block size-full rounded-full'

// Scale standard diameters with the UI spacing token, including native chat’s size setting.
const PRESET_SIZE_CLASS: Record<number, string> = {
  7: 'size-[7px]',
  8: 'size-2',
  10: 'size-2.5',
  12: 'size-3',
  14: 'size-3.5'
}

/** The one agent "working" mark: an arc over a faint track, rotated on the compositor (CSS) so it
 *  costs no JS input-thread work. Callers pick the diameter (or omit it to size via className). */
export const AgentWorkingSpinner = React.memo(function AgentWorkingSpinner({
  size,
  className,
  ringClassName
}: {
  /** Outer diameter in px at the default UI size. Omit to size via className (e.g. inset ring). */
  size?: number
  /** Positions the ring's box. */
  className?: string
  /** Styles the ring itself. */
  ringClassName?: string
}): React.JSX.Element {
  const presetSize = size === undefined ? undefined : PRESET_SIZE_CLASS[size]
  return (
    <span
      aria-hidden="true"
      style={
        size !== undefined && presetSize === undefined ? { width: size, height: size } : undefined
      }
      className={cn('spinner-layer-bounds block shrink-0', presetSize, className)}
    >
      <span
        ref={observeSpinner}
        onAnimationStart={handleSpinnerAnimationStart}
        data-agent-spinner=""
        className={cn(BASE_CLASS, ringClassName)}
      />
    </span>
  )
})

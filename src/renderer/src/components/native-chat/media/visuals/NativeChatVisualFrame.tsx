import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { openHttpLink } from '@/lib/browser/navigation/http-link-routing'
import {
  NATIVE_CHAT_VISUAL_FRAME_NAME_PREFIX,
  NATIVE_CHAT_VISUAL_PONG_TIMEOUT_MS,
  buildNativeChatVisualDocument,
  nativeChatVisualPingMessage,
  newNativeChatVisualChannel,
  nativeChatVisualThemeMessage,
  readNativeChatVisualFrameMessage,
  readNativeChatVisualPong
} from '../../../../../../shared/native-chat/visuals/native-chat-visual-shell'
import type { NativeChatVisualDocument } from './native-chat-visual-read-client'
import {
  nativeChatVisualNotesMessage,
  readNativeChatVisualNoteMessage,
  type NativeChatVisualNoteMessage,
  type NativeChatVisualNotePin
} from '../../../../../../shared/native-chat/visuals/native-chat-visual-note-bridge'
import type { CodeLineRange } from '../../../../../../shared/native-chat/native-chat-code-range'
import { createNativeChatVisualHeightGovernor } from '../../../../../../shared/native-chat/visuals/native-chat-visual-height-governor'
import type { ReaderGesture } from '../../viewport/scroll/native-chat-autoscroll'
import { useNativeChatVisualTheme } from './use-native-chat-visual-theme'
import { useWebviewDragPassthroughActive } from '../../../browser-pane/host-guest/drag/use-webview-drag-passthrough-active'

/** Height reserved before a visual reports its own, so the reply below does not jump far. */
export const NATIVE_CHAT_VISUAL_RESERVED_HEIGHT = 160
const KEPT_VISUAL_HEIGHTS = 64
const keptVisualHeights = new Map<string, number>()

function rememberVisualHeight(revision: string, height: number): void {
  keptVisualHeights.delete(revision)
  keptVisualHeights.set(revision, height)
  while (keptVisualHeights.size > KEPT_VISUAL_HEIGHTS) {
    const oldest = keptVisualHeights.keys().next().value
    if (oldest === undefined) {
      break
    }
    keptVisualHeights.delete(oldest)
  }
}
// Allow one link per Chromium activation window so one click cannot open multiple pages.
const LINK_COOLDOWN_MS = 5_000
// One click shows one range; a quick second click on another part of a diagram is still welcome.
const SHOW_CODE_COOLDOWN_MS = 300

/** Use an opaque script-only frame and restyle in place; unanswered later loads retire it as a tripwire, not a security boundary. */
export function NativeChatVisualFrame({
  document: visual,
  title,
  themeScope,
  onRetired,
  onReaderGesture,
  onShowCode,
  fit = 'content',
  notePins,
  commentMode = false,
  onNoteMessage
}: {
  document: NativeChatVisualDocument
  title: string
  /** An element already mounted where the frame sits, so the first paint wears that scope's theme. */
  themeScope: RefObject<Element | null>
  onRetired: () => void
  /** Uncancelled input; the transcript owner checks whether the conversation moved. */
  onReaderGesture?: (gesture: ReaderGesture) => void
  /** A `data-orca-show` element was clicked; the location is validated already. */
  onShowCode?: (location: CodeLineRange) => void
  /** 'fill': the page fills its box and scrolls itself (a popped-out tab); default grows to fit. */
  fit?: 'content' | 'fill'
  /** Notes to pin on the page's parts. */
  notePins?: readonly NativeChatVisualNotePin[]
  /** A click picks a part to comment on instead of acting on it. */
  commentMode?: boolean
  /** Picks and pin clicks need the user's own click in this frame; anchors and cancels do not. */
  onNoteMessage?: (message: NativeChatVisualNoteMessage) => void
}): React.JSX.Element {
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const theme = useNativeChatVisualTheme(themeScope)
  // Why: a frame takes the pointer stream from Orca's document, so a tab dragged over it could not drop here.
  const dragPassthrough = useWebviewDragPassthroughActive()
  // The latest theme for the next document build and the load-time post, without rebuilding on it.
  const themeRef = useRef(theme)
  const onReaderGestureRef = useRef(onReaderGesture)
  const onShowCodeRef = useRef(onShowCode)
  const onNoteMessageRef = useRef(onNoteMessage)
  const notesRef = useRef({ pins: notePins ?? [], commentMode })
  const revisionRef = useRef(visual.revision)
  useLayoutEffect(() => {
    themeRef.current = theme
    onReaderGestureRef.current = onReaderGesture
    onShowCodeRef.current = onShowCode
    onNoteMessageRef.current = onNoteMessage
    notesRef.current = { pins: notePins ?? [], commentMode }
    revisionRef.current = visual.revision
  }, [commentMode, notePins, onNoteMessage, onReaderGesture, onShowCode, theme, visual.revision])
  const [height, setHeight] = useState(
    () => keptVisualHeights.get(visual.revision) ?? NATIVE_CHAT_VISUAL_RESERVED_HEIGHT
  )
  const loadsRef = useRef(0)
  // The latest later load still awaiting an answer, and the timer that retires the frame.
  const unansweredRef = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null)

  // Fail closed: only visuals explicitly verified to have no host-resolved local images get CDN access.
  const allowExternalOrigins = visual.hasLocalImages === false
  const staticLinksRef = useRef(visual.staticLinks)
  const allowExternalOriginsRef = useRef(allowExternalOrigins)
  useLayoutEffect(() => {
    staticLinksRef.current = visual.staticLinks
    allowExternalOriginsRef.current = allowExternalOrigins
  }, [allowExternalOrigins, visual.staticLinks])

  // Built once per revision: the theme at build time paints first, later themes arrive by message.
  const built = useMemo(() => {
    const channel = newNativeChatVisualChannel()
    return {
      channel,
      srcDoc: buildNativeChatVisualDocument({
        html: visual.html,
        channel,
        theme: themeRef.current,
        fit,
        allowExternalOrigins
      })
    }
  }, [allowExternalOrigins, fit, visual.html])

  // Attach before paint so an early postMessage from srcDoc cannot land before the listener exists.
  useLayoutEffect(() => {
    const frame = frameRef.current
    const remembered = keptVisualHeights.get(revisionRef.current)
    if (remembered !== undefined) {
      setHeight(remembered)
    }
    loadsRef.current = 0
    const governor = createNativeChatVisualHeightGovernor()
    let deferred: ReturnType<typeof setTimeout> | null = null
    let latestReported: number | null = null
    let lastLinkAt = -Infinity
    let lastShowAt = -Infinity
    const applyHeight = (): void => {
      deferred = null
      if (latestReported === null) {
        return
      }
      const decision = governor.decide(latestReported, performance.now())
      if (decision.kind === 'apply') {
        rememberVisualHeight(revisionRef.current, decision.height)
        setHeight(decision.height)
      } else if (decision.kind === 'defer') {
        deferred = setTimeout(applyHeight, decision.retryInMs)
      }
    }
    const onMessage = (event: MessageEvent): void => {
      if (!frame || event.source !== frame.contentWindow) {
        return
      }
      const pong = readNativeChatVisualPong(event.data, built.channel)
      if (pong !== null) {
        if (pong === unansweredRef.current?.id) {
          clearTimeout(unansweredRef.current.timer)
          unansweredRef.current = null
        }
        return
      }
      const noteMessage = readNativeChatVisualNoteMessage(event.data, built.channel)
      if (noteMessage) {
        const acted =
          window.document.activeElement === frame && navigator.userActivation?.isActive === true
        if (acted || noteMessage.kind === 'note-anchors' || noteMessage.kind === 'note-cancel') {
          onNoteMessageRef.current?.(noteMessage)
        }
        return
      }
      const message = readNativeChatVisualFrameMessage(event.data, built.channel)
      if (!message) {
        return
      }
      if (message.kind === 'size') {
        if (fit === 'fill') {
          return
        }
        latestReported = message.height
        if (!deferred) {
          applyHeight()
        }
        return
      }
      if (message.kind === 'reader-scroll') {
        onReaderGestureRef.current?.(
          message.input === 'wheel'
            ? { kind: 'wheel', deltaY: message.deltaY, zoom: false }
            : message.input === 'press'
              ? { kind: 'content-press' }
              : { kind: 'touch-drag' }
        )
        return
      }
      const now = performance.now()
      const userActed =
        window.document.activeElement === frame && navigator.userActivation?.isActive === true
      if (message.kind === 'show-code') {
        if (userActed && now - lastShowAt >= SHOW_CODE_COOLDOWN_MS) {
          lastShowAt = now
          onShowCodeRef.current?.(message.location)
        }
        return
      }
      // Require recent input in this focused frame; this blocks load-time opens but cannot prove the gesture named this link.
      // When isolated, restrict opens to static <a href> URLs from the pre-inlining HTML to prevent forged dynamic URLs
      // (static-anchor selection still requires a user gesture and opens a visible system browser tab).
      if (!allowExternalOriginsRef.current && !staticLinksRef.current?.has(message.url)) {
        return
      }
      if (
        window.document.activeElement !== frame ||
        navigator.userActivation?.isActive !== true ||
        now - lastLinkAt < LINK_COOLDOWN_MS
      ) {
        return
      }
      lastLinkAt = now
      openHttpLink(message.url, { forceSystemBrowser: true })
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      if (deferred) {
        clearTimeout(deferred)
      }
    }
  }, [built.channel, fit])

  // A frame rebuilt for a new revision, hidden, or unmounted owes no answer.
  useEffect(
    () => () => {
      if (unansweredRef.current) {
        clearTimeout(unansweredRef.current.timer)
        unansweredRef.current = null
      }
    },
    [built.channel]
  )

  useEffect(() => {
    if (loadsRef.current > 0) {
      frameRef.current?.contentWindow?.postMessage(
        nativeChatVisualThemeMessage(theme, built.channel),
        '*'
      )
    }
  }, [built.channel, theme])

  useEffect(() => {
    if (loadsRef.current > 0) {
      frameRef.current?.contentWindow?.postMessage(
        nativeChatVisualNotesMessage(built.channel, notePins ?? [], commentMode),
        '*'
      )
    }
  }, [built.channel, commentMode, notePins])

  return (
    <div
      className={fit === 'fill' ? 'size-full' : 'w-full'}
      style={fit === 'fill' ? undefined : { height }}
    >
      <iframe
        key={built.channel}
        ref={frameRef}
        name={`${NATIVE_CHAT_VISUAL_FRAME_NAME_PREFIX}${built.channel}`}
        title={title}
        srcDoc={built.srcDoc}
        // Never allow-same-origin: the opaque origin keeps the page away from Orca's own.
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        className="block size-full border-0 bg-transparent"
        style={{
          colorScheme: theme.colorScheme,
          pointerEvents: dragPassthrough ? 'none' : undefined
        }}
        onLoad={(event) => {
          loadsRef.current += 1
          const frameWindow = event.currentTarget.contentWindow
          if (loadsRef.current > 1) {
            // A tripwire for a frame gone blank or to another page (WebKit also loads on `#x`).
            if (unansweredRef.current) {
              clearTimeout(unansweredRef.current.timer)
            }
            unansweredRef.current = {
              id: loadsRef.current,
              timer: setTimeout(onRetired, NATIVE_CHAT_VISUAL_PONG_TIMEOUT_MS)
            }
            frameWindow?.postMessage(
              nativeChatVisualPingMessage(loadsRef.current, built.channel),
              '*'
            )
          }
          // Covers a theme change that landed while the page loaded.
          frameWindow?.postMessage(
            nativeChatVisualThemeMessage(themeRef.current, built.channel),
            '*'
          )
          frameWindow?.postMessage(
            nativeChatVisualNotesMessage(
              built.channel,
              notesRef.current.pins,
              notesRef.current.commentMode
            ),
            '*'
          )
        }}
      />
    </div>
  )
}

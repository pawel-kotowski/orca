import { useCallback, useRef, useState, type RefObject } from 'react'
import {
  closeLinkActionRequest,
  type LinkActionRequest
} from '@/components/link-actions/link-action-request'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { routeNativeChatHref } from '../../../../../../shared/native-chat/file-access/native-chat-href-routing'
import { useAppStore } from '../../../../store/index'
import type { AppState } from '@/store/types'
import type { NativeChatFileLinkContext } from './native-chat-file-link-context'
import { resolveNativeChatHttpLinkRouting } from './native-chat-link-target-actions'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { translate } from '@/i18n/i18n'
import { handleNativeChatWebLink, openNativeChatWebLink } from './native-chat-web-link-actions'
import { httpLinkDirectClickDestination } from '@/lib/browser/navigation/http-link-destinations'
import {
  isTerminalLinkActionActivation,
  isTerminalLinkDirectActivation
} from '@/components/terminal-pane/links/gestures/terminal-link-activation'
import { nativeChatPlainLinkClickBehavior } from './native-chat-link-click-behavior'
import { nativeChatLinkPlainClick } from '../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import {
  useNativeChatExplicitFileOpener,
  useNativeChatFileLinkClick,
  type NativeChatFileOpener
} from './use-native-chat-file-link-click'
import { accountShortName, useNativeChatClaudeIdentity } from '../../native-chat-account-usage'
import { projectDefaultClaudeAccount } from '@/lib/project-default-claude-identity'

export type NativeChatLinkActions = {
  onLinkClick: CommentMarkdownLinkClickHandler | undefined
  /** Explicit open buttons' file actions, which bypass link-click settings. */
  openFile: NativeChatFileOpener | undefined
  linkActionRequest: LinkActionRequest | null
  /** Shows the popover for a click this hook's own context did not handle. */
  requestLinkActions: (request: LinkActionRequest) => void
  closeLinkActions: (dismissed?: LinkActionRequest) => void
}

export type NativeChatWebLinkSource = Pick<
  NativeChatFileLinkContext,
  'worktreeId' | 'sourceTabId' | 'openWebInOwnerWindow'
>

/** Where a web link opens from, when it should not open from the transcript's own context. */
export type NativeChatWebLinkSourceResolver = (state: AppState) => NativeChatWebLinkSource | null

/** Match terminal destination popovers: files open in Orca/default app, HTTP(S) links in a browser. */
export function useNativeChatLinkActions(
  context: NativeChatFileLinkContext | null,
  rootRef: RefObject<HTMLElement | null>,
  scope: {
    sessionId: string | null
    isVisible: boolean
    resolveWebLinkSource?: NativeChatWebLinkSourceResolver
  }
): NativeChatLinkActions {
  const [linkActionRequest, setLinkActionRequest] = useState<LinkActionRequest | null>(null)
  const openFile = useNativeChatExplicitFileOpener(context)
  const scopeKey = JSON.stringify([
    context?.worktreeId,
    context?.runtimeEnvironmentId,
    scope.sessionId
  ])
  const [previousScopeKey, setPreviousScopeKey] = useState(scopeKey)
  if (previousScopeKey !== scopeKey || (!scope.isVisible && linkActionRequest !== null)) {
    setPreviousScopeKey(scopeKey)
    setLinkActionRequest(null)
  }
  const closeLinkActions = useCallback((dismissed?: LinkActionRequest) => {
    setLinkActionRequest((current) => closeLinkActionRequest(current, dismissed))
  }, [])

  const onLinkClick = useNativeChatLinkClick(
    context,
    setLinkActionRequest,
    rootRef,
    scope.resolveWebLinkSource
  )
  return {
    onLinkClick,
    openFile,
    linkActionRequest,
    requestLinkActions: setLinkActionRequest,
    closeLinkActions
  }
}

/** One transcript's link clicks; `request` shows the shared destination popover. A group room
 *  has one popover and a link context per member, so it calls this once per member. */
export function useNativeChatLinkClick(
  context: NativeChatFileLinkContext | null,
  request: (request: LinkActionRequest) => void,
  rootRef: RefObject<HTMLElement | null>,
  resolveWebLinkSource?: NativeChatWebLinkSourceResolver
): CommentMarkdownLinkClickHandler | undefined {
  const openFileLink = useNativeChatFileLinkClick(context, request, rootRef)
  // Read at click time, like the settings below.
  const identity = useNativeChatClaudeIdentity()
  const identityRef = useRef(identity)
  identityRef.current = identity
  const onLinkClick = useCallback<CommentMarkdownLinkClickHandler>(
    (event, href) => {
      if (!context) {
        return
      }
      const route = routeNativeChatHref(href)
      if (route.kind === 'file') {
        openFileLink?.(event, href)
        return
      }
      if (context.wslMove) {
        // The chat itself runs here, so its web links keep the anchor's own open.
        return
      }
      if (route.kind === 'web' && /^mailto:/i.test(route.url)) {
        const openMailto = window.api.shell.openMailto
        if (!openMailto || isWebClientLocation()) {
          return
        }
        const behavior = nativeChatPlainLinkClickBehavior(useAppStore.getState().settings)
        const direct = isTerminalLinkDirectActivation(event)
        if (!direct && !(isTerminalLinkActionActivation(event) && behavior !== 'none')) {
          return
        }
        event.preventDefault()
        const run = (): void => void openMailto(route.url).catch(() => undefined)
        if (direct || behavior === 'open') {
          run()
          return
        }
        const anchor = event.currentTarget
        request({
          anchorX: event.detail === 0 ? anchor.getBoundingClientRect().left : event.clientX,
          anchorY: event.detail === 0 ? anchor.getBoundingClientRect().bottom : event.clientY,
          destination: route.url,
          kind: 'url',
          restoreFocus: () =>
            (anchor.isConnected ? anchor : rootRef.current)?.focus({ preventScroll: true }),
          primary: {
            external: true,
            label: translate(
              'auto.components.terminal.pane.TerminalLinkActionPopover.openLink',
              'Open link'
            ),
            run
          }
        })
        return
      }
      if (route.kind !== 'web' || !/^https?:/i.test(route.url)) {
        return
      }
      // Why: a plain click opens the link in Orca's browser, whose tabs take the project's account
      // profile, and Cmd/Ctrl-click in the Chrome profile of the project's default subscription, or
      // the reverse when Settings says so (Paweł, 2026-11-18: "reverse it", then a setting for it). The Chrome profile
      // is the project's, whatever account this chat runs on (Paweł, 2026-11-10: "I always have to
      // open chrome in profile that is default for given project"); a project without one is the
      // owner's own, so a Claude chat there opens Chrome's first profile, never the chat's account
      // (Paweł, 2026-11-10: a personal project's link opened in a client's profile because its
      // chat ran on that client's subscription). Shift and Alt keep Orca's own link actions.
      const projectAccount = projectDefaultClaudeAccount(useAppStore.getState(), context.worktreeId)
      const chromeAccount = projectAccount
        ? { email: projectAccount.email, name: accountShortName(projectAccount.email) }
        : identityRef.current
          ? { email: null, name: null, owner: true }
          : null
      const leftButton = (event.button ?? 0) === 0
      const plain =
        leftButton && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
      const primary = isTerminalLinkDirectActivation(event) && !event.shiftKey
      // Settings → Chat → Link click opens: which of the two the plain click takes.
      const plainOpensChrome =
        nativeChatLinkPlainClick(useAppStore.getState().settings) === 'chrome'
      const chromeClick = plainOpensChrome ? plain : primary
      const orcaClick = plainOpensChrome ? primary : plain
      if (chromeClick && chromeAccount) {
        event.preventDefault()
        void window.api.shell.openUrl(route.url, chromeAccount)
        return
      }
      if (orcaClick) {
        event.preventDefault()
        const state = useAppStore.getState()
        // A bot item's link opens where the bot's Home lives, as upstream's own click path does.
        const source = resolveWebLinkSource?.(state) ?? context
        const routing = resolveNativeChatHttpLinkRouting(state, source.worktreeId, route.url)
        openNativeChatWebLink(
          route.url,
          {
            worktreeId: source.worktreeId,
            sourceTabId: source.sourceTabId,
            openWebInOwnerWindow: source.openWebInOwnerWindow,
            ...routing
          },
          httpLinkDirectClickDestination(routing.destinations, false)
        )
        return
      }
      // Read at click time: settings and workspace ownership must not re-render the transcript.
      const state = useAppStore.getState()
      const source = resolveWebLinkSource?.(state) ?? context
      const plainClickBehavior = nativeChatPlainLinkClickBehavior(state.settings)
      const anchor = event.currentTarget
      handleNativeChatWebLink(event, route.url, {
        worktreeId: source.worktreeId,
        sourceTabId: source.sourceTabId,
        openWebInOwnerWindow: source.openWebInOwnerWindow,
        ...resolveNativeChatHttpLinkRouting(state, source.worktreeId, route.url),
        actionsEnabled: plainClickBehavior === 'actions',
        plainClickBehavior,
        restoreFocus: () =>
          (anchor.isConnected ? anchor : rootRef.current)?.focus({ preventScroll: true }),
        request
      })
    },
    [context, openFileLink, request, rootRef, resolveWebLinkSource]
  )

  return context ? onLinkClick : undefined
}

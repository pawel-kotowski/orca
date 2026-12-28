import { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { useWorkerAutoClose } from '@/runtime/agent-orchestration/worker-auto-close'
import { useTranslate } from '@/i18n/use-translate'
import { PaneTopBanner } from '../../terminal-pane/appearance/pane-top-banner/PaneTopWarningBanner'
import { workerAutoCloseBannerProps } from '../../terminal-pane/worker-lifetime/worker-auto-close-banner'
import { useNativeChatTabOwnerWorktreeId } from '../../../lib/agent-session/tab-identity/use-native-chat-tab-owner'

/** A temporary orchestration worker's terminal, in Chat UI: when it closes, with Keep open.
 *  The pane's own banner (WorkerAutoCloseBanner) sits under the chat's cover, so this shows
 *  only while the chat does; both read one published state by the same pane key. */
export function NativeChatTerminalWorkerLifetimeStrip({
  terminalTabId,
  paneKey,
  isVisible
}: {
  terminalTabId: string
  paneKey: string
  isVisible: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const worktreeId = useNativeChatTabOwnerWorktreeId(terminalTabId)
  const environmentId = useAppStore((state) =>
    runtimeEnvironmentIdOrLocalUnlessTwin(state, worktreeId)
  )
  const target = useMemo(
    () =>
      environmentId !== null
        ? { kind: 'environment' as const, environmentId }
        : { kind: 'local' as const },
    [environmentId]
  )
  const subject = useMemo(() => ({ paneKey }), [paneKey])
  const { state, nowMs, keepOpen } = useWorkerAutoClose(target, subject, paneKey, isVisible)
  // The same banner a structured worker chat shows (upstream's NativeChatWorkerAutoCloseBanner).
  const banner = workerAutoCloseBannerProps(state, nowMs, keepOpen, t, environmentId)
  return banner ? (
    <PaneTopBanner {...banner} className="shrink-0 px-2 font-(family-name:--font-sans)" />
  ) : null
}

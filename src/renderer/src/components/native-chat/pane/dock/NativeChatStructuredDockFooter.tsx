import type { ReactNode, RefObject } from 'react'
import { BotServerOutageCard } from '@/components/bots/BotServerOutageCard'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { NativeChatComposer } from '../../composer/NativeChatComposer'
import type { NativeChatComposerHandle } from '../../composer/native-chat-composer-types'
import { NativeChatInstallSlot } from '../../host-access/NativeChatInstallSlot'
import type { NativeChatStructuredViewProps } from '../../native-chat-view-types'
import { NativeChatQueuedMessageList } from '../../queue/NativeChatQueuedMessageList'
import { NativeChatDockStandaloneJoinedCardSlot } from './native-chat-dock-joined-card'

type ComposerProps = Parameters<typeof NativeChatComposer>[0]

/** Bottom of a structured chat's dock: standalone joined card (when no joinable surface is shown),
 *  bot server outage recovery, agent install slot, and the chat composer. */
export function NativeChatStructuredDockFooter({
  pane,
  paneKey,
  composerRef,
  composerShown,
  botServerDown,
  hostOutage,
  install,
  agentLabel,
  setupFailedInCard,
  composerStopControls,
  steerHead,
  transport,
  notices,
  messages,
  recallCommands,
  queued,
  belowQueue
}: {
  pane: Omit<NativeChatStructuredViewProps, 'mode'>
  paneKey: string
  composerRef: RefObject<NativeChatComposerHandle | null>
  composerShown: boolean
  botServerDown: boolean
  hostOutage: Parameters<typeof BotServerOutageCard>[0]['outage'] | null
  install: Parameters<typeof NativeChatInstallSlot>[0]['install'] & {
    unavailableHint?: string
  }
  agentLabel: string
  setupFailedInCard: boolean
  composerStopControls: Partial<ComposerProps>
  steerHead: ComposerProps['steerHead']
  transport: ComposerProps['structuredTransport']
  notices: ComposerProps['notices']
  messages: NonNullable<ComposerProps['recallSource']>['messages']
  /** Local: slash commands this chat sent, which Up recalls beside its messages. */
  recallCommands?: NonNullable<ComposerProps['recallSource']>['commands']
  queued: Omit<Parameters<typeof NativeChatQueuedMessageList>[0], 'agentName' | 'editAttachTo'>
  /** Local: what sits between the queued cards and the message box (the running-work lines). */
  belowQueue?: ReactNode
}): React.JSX.Element {
  return (
    <>
      <NativeChatQueuedMessageList
        {...queued}
        agentName={agentLabel}
        editAttachTo={
          transport ? { terminalTabId: pane.tabId, agent: pane.agent, transport } : undefined
        }
      />
      {belowQueue}
      <NativeChatDockStandaloneJoinedCardSlot />
      {botServerDown && hostOutage ? (
        <BotServerOutageCard key={hostOutage.environmentId} outage={hostOutage} />
      ) : null}
      {composerShown && (
        <NativeChatInstallSlot
          install={install}
          agentLabel={agentLabel}
          inCard={setupFailedInCard}
        />
      )}
      {composerShown ? (
        <NativeChatComposer
          ref={composerRef}
          terminalTabId={pane.tabId}
          paneKey={paneKey}
          draftScopeKey={structuredAgentSessionDraftScopeKey(pane.sessionId)}
          targetPtyId={null}
          agent={pane.agent}
          {...composerStopControls}
          unavailableHint={install.unavailableHint}
          steerHead={steerHead}
          structuredTransport={transport}
          notices={notices}
          recallSource={{ messages, commands: recallCommands, withoutImageMarkers: true }}
        />
      ) : null}
    </>
  )
}

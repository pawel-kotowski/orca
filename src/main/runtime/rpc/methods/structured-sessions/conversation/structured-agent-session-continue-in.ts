// `orca chat continue`: a chat's conversation goes on in another chat of its workspace, any agent.
import { AgentSessionContinueInParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-chat-control-params'
import type { AgentSessionConversationView } from '../../../../../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import { clearedInto } from '../../../../orchestration/addressing/session-lineage/structured-session-lineage'
import { clearCommandFields } from '../../../../../native-chat/agent-session-wire/operations/structured-conversation-command'
import { defineMethod } from '../../../core'
import {
  requireInstalledStructuredHost,
  structuredCallerFor
} from '../creation/structured-agent-session-gate'
import { chatOf, envelope, refusedMessage } from './structured-agent-session-chat-control'

type ContinueRecord = Pick<
  AgentSessionConversationView,
  'sessionId' | 'location' | 'conversationCommand'
>

/** Why a chat's conversation cannot go on in `to`; null when it can. Same host and workspace, a
 *  chat that has not gone on elsewhere itself, and no loop back. */
export function continueInRefusal(
  from: ContinueRecord | null,
  to: ContinueRecord | null
): string | null {
  if (!from) {
    return 'agent_session_identity_required: no chat with this session id'
  }
  if (!to) {
    return 'agent_session_identity_required: no chat with the --to session id'
  }
  if (from.sessionId === to.sessionId) {
    return 'invalid_argument: a chat cannot go on in itself'
  }
  if (clearedInto(from)) {
    return `invalid_argument: this chat already went on in ${clearedInto(from)}`
  }
  if (clearedInto(to)) {
    return `invalid_argument: the --to chat already went on in ${clearedInto(to)}`
  }
  if (
    from.location.executionHostId !== to.location.executionHostId ||
    from.location.workspaceId !== to.location.workspaceId
  ) {
    return 'invalid_argument: the --to chat is in another workspace or on another host'
  }
  return null
}

export const STRUCTURED_AGENT_SESSION_CONTINUE_IN_METHOD = defineMethod({
  name: 'agentSession.continueIn',
  callers: { phone: 'refused', teammate: 'refused' },
  permission: 'workspace',
  share: 'not-shared',
  params: AgentSessionContinueInParams,
  handler: async (params, ctx) => {
    const sessionId = chatOf(params, ctx)
    const host = await requireInstalledStructuredHost(ctx, sessionId)
    const refusal = continueInRefusal(
      host.deps.store.getConversation(sessionId),
      host.deps.store.getConversation(params.to)
    )
    if (refusal) {
      throw new Error(refusal)
    }
    // A /clear whose committed record names the chat it went on in: the lineage every worker,
    // mail and dispatch lookup already walks. Refused while its agent is in a turn.
    const fields = clearCommandFields({
      command: 'clear',
      continuedIn: params.to
    })
    const result = await host.conversationCommand(structuredCallerFor(ctx), {
      command: 'clear',
      continuedIn: params.to,
      envelope: envelope(host, sessionId, 'agentSession.conversationCommand', fields)
    })
    if (!result.ok) {
      throw new Error(refusedMessage(result.refusal))
    }
    return { sessionId, continuedIn: params.to }
  }
})

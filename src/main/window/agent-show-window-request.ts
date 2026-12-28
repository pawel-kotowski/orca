import type { AgentShowResult } from '../../shared/agent-show/agent-show-contract'
import type {
  AgentShowWindowReply,
  AgentShowWindowRequest
} from '../../shared/agent-show/agent-show-window-relay'
import { requestRendererReply } from './renderer-relays/renderer-reply-request'
import type {
  RendererRelayWindow,
  RendererReplySource
} from './renderer-relays/renderer-reply-source'

// Why 20s: showing code may wait for an editor to mount and lay out before it reports visibility.
const AGENT_SHOW_TIMEOUT_MS = 20_000

export async function requestAgentShowFromRenderer(
  mainWindow: RendererRelayWindow,
  request: AgentShowWindowRequest,
  replySource: RendererReplySource
): Promise<AgentShowResult> {
  const reply = await requestRendererReply<AgentShowWindowReply>(mainWindow, {
    requestChannel: 'agentShow:request',
    replyChannel: 'agentShow:reply',
    replySource,
    payload: request,
    timeoutMs: AGENT_SHOW_TIMEOUT_MS,
    timeoutError: 'agent_show_timeout'
  })
  return reply.result
}

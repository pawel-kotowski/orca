// A bot or group header's second line: on a paired server it starts with that server, then the status.
import { Server } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHostDown } from '@/lib/bot-host-views'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { useBotHostLabel } from '../hosts/use-bot-host-label'
import { botHostDownText } from '../sidebar/rows/BotRowActivityLine'

const LINE = 'text-xs leading-4 text-muted-foreground'
const WRAP = 'min-w-0 [overflow-wrap:anywhere]'

/**
 * `children(compact)` is the status; `compact` asks for its short form, which the host's name makes room
 * for. A down server's line says so instead of a stale status. This computer's bots keep today's line.
 */
export function BotPanelHostLine({
  hostId,
  offline,
  title,
  children
}: {
  hostId: ExecutionHostId
  offline: boolean
  title?: string
  children: (compact: boolean) => React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const host = useBotHostLabel(hostId)
  const down = useBotHostDown(hostId)
  // Local (glass build): the line wraps instead of cutting off (Paweł: text is shown whole, never
  // with an ellipsis); a long unbroken word breaks anywhere.
  if (!host) {
    return (
      <div className={`${WRAP} ${LINE}`} title={title}>
        {children(false)}
      </div>
    )
  }
  const runsOn = t('bots.panel.runsOn', 'Runs on {{host}}', { host })
  const status =
    down === 'connecting' || down === 'full'
      ? botHostDownText(t, down)
      : offline
        ? t('bots.panel.disconnected', 'Disconnected')
        : children(true)
  return (
    <div className={`${WRAP} ${LINE}`}>
      <span title={runsOn}>
        <Server className="mr-1 inline size-3 align-[-2px]" aria-hidden />
        <span aria-hidden>{host}</span>
        <span className="sr-only">{runsOn}</span>
      </span>
      {status == null ? null : (
        <>
          <span aria-hidden> · </span>
          <span title={offline ? undefined : title}>{status}</span>
        </>
      )}
    </div>
  )
}

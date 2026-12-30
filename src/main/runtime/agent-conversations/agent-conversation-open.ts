import {
  clearedInto,
  type AgentSessionRecordReader
} from '../orchestration/addressing/session-lineage/structured-session-lineage'

/** Whether a chat is open, from its saved tabs: right from the first answer after a start, before
 *  its status rows are back. Its conversation counts whole: every session a `/clear` or `orca chat
 *  continue` moved it through, since the tab may still name an earlier one. Open: one of them has a
 *  tab or works on with none. Closed: each was proven closed. Null: Orca can't tell yet. */
export function agentChatOpen(store: AgentSessionRecordReader, rootId: string): boolean | null {
  const lineage = new Set<string>()
  let complete = true
  for (let id: string | null = rootId; id && !lineage.has(id);) {
    lineage.add(id)
    const record = store.getRecord(id)
    complete &&= record !== null
    id = record && clearedInto(record)
  }
  const sessions = [...lineage]
  if (sessions.some((id) => store.isSessionTabVisible?.(id) || store.isSessionInBackground?.(id))) {
    return true
  }
  return complete && sessions.every((id) => store.isSessionExplicitlyClosed?.(id) === true)
    ? false
    : null
}

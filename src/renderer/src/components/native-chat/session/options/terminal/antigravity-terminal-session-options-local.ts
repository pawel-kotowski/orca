import { ANTIGRAVITY_LEVEL_SUFFIX } from '../../../../../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-antigravity'
import type { CatalogModel } from '../../../../../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-types'
import { setBoundedScopeCacheEntry } from '../../../../../../../shared/native-chat/input/composer/native-chat-scope-cache'
import type {
  NativeChatStatusReport,
  NativeChatStatusReportMemory
} from '../../../../../../../shared/native-chat/input/session-options/native-chat-status-session-options'

const ANTIGRAVITY_CATALOG_EFFORTS = new Set(['low', 'medium', 'high'])

/** Derive effort from an `agy` leveled model slug like `gemini-4-neon-high`. */
export function antigravityEffortFromModelId(modelId: string): string | undefined {
  const level = ANTIGRAVITY_LEVEL_SUFFIX.exec(modelId.trim())?.[2]
  return level && ANTIGRAVITY_CATALOG_EFFORTS.has(level) ? level : undefined
}

/**
 * Report live Antigravity model and effort for a terminal-backed chat, falling back to the
 * transcript's newest `PLANNER_RESPONSE` model when status hooks do not carry one.
 */
export function takeAntigravityTerminalSessionReport(
  memory: NativeChatStatusReportMemory,
  scopeKey: string,
  models: readonly CatalogModel[],
  input: {
    reportedModel?: string | null
    transcriptModel?: string | null
    reportedEffort?: string | null
    sessionId?: string | null
  }
): NativeChatStatusReport | null {
  const rawModel = input.reportedModel?.trim() || input.transcriptModel?.trim()
  if (!rawModel) {
    return null
  }
  const exact = models.find((model) => model.id === rawModel)?.id
  const model = exact ?? rawModel
  const effort = input.reportedEffort?.trim() || antigravityEffortFromModelId(model)
  const sessionId = input.sessionId ?? null
  const facts = {
    model: JSON.stringify(['antigravity', sessionId, model]),
    effort: JSON.stringify(['antigravity', sessionId, effort ?? null])
  }
  const applied = memory.get(scopeKey)
  const modelIsNew = applied?.rawModel !== facts.model
  const effortIsNew = applied?.effort !== facts.effort
  if (!modelIsNew && !effortIsNew) {
    return null
  }
  // Same memory entry shape as upstream's status report, so both readers of a pane agree.
  setBoundedScopeCacheEntry(memory, scopeKey, {
    agent: 'antigravity',
    rawModel: facts.model,
    resolvedModel: model,
    effort: facts.effort,
    effortApplied: true,
    sessionId
  })
  const known = effort !== undefined ? { effort } : undefined
  const fresh = effortIsNew ? known : undefined
  if (modelIsNew) {
    return { values: { model, ...fresh }, ...(known ? { forNewModel: known } : {}) }
  }
  return fresh ? { values: fresh } : null
}

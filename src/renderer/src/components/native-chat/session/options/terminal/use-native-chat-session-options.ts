import { useAgentStatusSelector } from '@/runtime/agent-status/use-agent-status'
import { useShallow } from '@/store/shallow'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { AgentType } from '../../../../../../../shared/agent-status/contracts/agent-status-types'
import { getAgentSessionOptionCatalog } from '../../../../../../../shared/agent-session/options/agent-session-option-catalog'
import {
  expiresAgentModelListing,
  scopesListedModelsByWorkspace
} from '../../../../../../../shared/agent-session/options/model-catalog/agent-model-catalog-ownership'
import {
  takeNativeChatStatusReport,
  type NativeChatStatusReportMemory
} from '../../../../../../../shared/native-chat/input/session-options/native-chat-status-session-options'
import type {
  SessionOptionDescriptor,
  SessionOptionValue
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import { sayNativeChatSessionOptionTranslated } from '../controls/native-chat-session-option-labels-text'
import {
  createNativeChatPtySessionOptions,
  type NativeChatPtySessionOptionsSurface
} from '../../../../../../../shared/native-chat/input/session-options/native-chat-pty-session-options'
import type { NativeChatSessionOptionDispatchCommand } from '../../../../../../../shared/native-chat/input/session-options/native-chat-session-option-dispatch'
import {
  ensureNativeChatModelEnrichment,
  nativeChatModelListKey,
  readNativeChatEnrichedModels,
  subscribeNativeChatEnrichedModels
} from '../catalog/native-chat-session-option-enrichment'
import {
  resolveNativeChatModelDiscoveryContext,
  startNativeChatCatalogModelDiscovery,
  usesLocalHostModelCatalog
} from '../catalog/native-chat-session-option-discovery'

import {
  claudeTranscriptSessionValues,
  readClaudeSessionOptionsFromTerminalScreen
} from './claude-terminal-session-options'
import {
  claudeSessionValuesToReport,
  claudeVersionedModelId
} from './claude-terminal-model-identity'
import { useClaudeTerminalSessionStart } from './use-claude-terminal-session-start'
import { takeAntigravityTerminalSessionReport } from './antigravity-terminal-session-options-local'

const EMPTY_SNAPSHOT: SessionOptionDescriptor[] = []
const subscribeEmpty = (): (() => void) => () => {}
const getEmptySnapshot = (): SessionOptionDescriptor[] => EMPTY_SNAPSHOT

// Kept across chat remounts, as on the phone: the same agent session repeating its model is not
// fresh evidence, and reapplying it would revert a newer pick.
const appliedReportByPty: NativeChatStatusReportMemory = new Map()

export function useNativeChatSessionOptions(args: {
  agent: AgentType
  terminalTabId: string
  targetPtyId: string | null
  dispatchCommand: NativeChatSessionOptionDispatchCommand
  onAgentPicker?: () => void
  /** The pane whose agent status reports the session's model and effort, as it does on the phone. */
  paneKey?: string
  /** Claude's terminal frame: the model and effort its startup screen names. */
  readTerminalScreen?: () => string | null
  /** Claude: the model id of the transcript's newest reply, for when the frame scrolled away. */
  transcriptModel?: string | null
}): {
  surface: NativeChatPtySessionOptionsSurface | null
  snapshot: SessionOptionDescriptor[]
} {
  const {
    agent,
    terminalTabId,
    targetPtyId,
    dispatchCommand,
    onAgentPicker,
    readTerminalScreen,
    paneKey,
    transcriptModel = null
  } = args
  // Claude's hook-reported effort, and the model and effort its session started with.
  const { hookEffort, start: claudeStart } = useClaudeTerminalSessionStart(
    agent === 'claude' ? paneKey : undefined
  )
  const { reportedModel, reportingSessionId, reportedEffort, canSwitchOmpModel } =
    useAgentStatusSelector(
      targetPtyId ? paneKey : null,
      useShallow((entry) => ({
        reportedModel: entry?.model,
        reportingSessionId: entry?.providerSession?.id,
        reportedEffort: entry?.providerSession?.effort,
        canSwitchOmpModel: entry?.modelSwitchCommand === 'orca-model'
      }))
    )
  // Host discovery can resolve a reported id the seed families only matched by family.
  const [discoveredModelsRevision, setDiscoveredModelsRevision] = useState(0)
  // Cache parsed screen text so late discovery can resolve real host model IDs.
  const reportedScreenRef = useRef<{ surface: object; screen: string } | null>(null)
  const discoveryContext = useMemo(
    () => resolveNativeChatModelDiscoveryContext(terminalTabId),
    [terminalTabId]
  )
  const modelListKey = discoveryContext
    ? nativeChatModelListKey(agent, discoveryContext.hostKey, discoveryContext.runtime.worktreeId)
    : null
  const usesHostCatalog = discoveryContext
    ? usesLocalHostModelCatalog(agent, discoveryContext.runtime, discoveryContext.hostKey)
    : false
  const requestEnrichment = useCallback(
    (refreshOnDemand: boolean) => {
      if (!discoveryContext || modelListKey === null) {
        return
      }
      ensureNativeChatModelEnrichment({
        agent,
        hostKey: modelListKey,
        usesHostCatalog,
        refreshOnDemand,
        discover: (callbacks) =>
          startNativeChatCatalogModelDiscovery(
            agent,
            discoveryContext.runtime,
            discoveryContext.hostKey,
            callbacks
          )
      })
    },
    [agent, discoveryContext, modelListKey, usesHostCatalog]
  )
  const surface = useMemo(() => {
    // Chat attaches after startup is queued, so a draft picker could no longer change its command.
    if (!targetPtyId) {
      return null
    }
    const scopeKey = targetPtyId ?? terminalTabId
    const discoveredModels =
      modelListKey === null ? null : readNativeChatEnrichedModels(agent, modelListKey)
    const demandModelCatalog =
      discoveryContext &&
      ((usesHostCatalog && expiresAgentModelListing(agent)) || scopesListedModelsByWorkspace(agent))
        ? () => requestEnrichment(true)
        : undefined
    return createNativeChatPtySessionOptions({
      agent,
      scopeKey,
      ...(targetPtyId ? { fallbackScopeKey: terminalTabId } : {}),
      // Version-neutral family seeds keep the picker available while host discovery runs or fails.
      ...(discoveryContext ? { initialModels: discoveredModels ?? undefined } : {}),
      mode: targetPtyId ? 'live' : 'draft',
      modelLabel: sayNativeChatSessionOptionTranslated('model'),
      dispatchCommand,
      canSwitchOmpModel,
      onAgentPicker,
      ...(demandModelCatalog ? { demandModelCatalog } : {})
    })
  }, [
    agent,
    canSwitchOmpModel,
    dispatchCommand,
    discoveryContext,
    modelListKey,
    onAgentPicker,
    requestEnrichment,
    targetPtyId,
    terminalTabId,
    usesHostCatalog
  ])

  useEffect(() => {
    // Claude uses terminal-frame evidence; other agents report model IDs in status hooks (or transcript for Antigravity).
    if (!surface || agent === 'claude' || !targetPtyId) {
      return
    }
    const catalog = getAgentSessionOptionCatalog(agent)
    if (!catalog) {
      return
    }
    const models =
      (modelListKey === null ? null : readNativeChatEnrichedModels(agent, modelListKey)) ??
      catalog.models
    if (agent === 'antigravity') {
      const report = takeAntigravityTerminalSessionReport(appliedReportByPty, targetPtyId, models, {
        reportedModel,
        transcriptModel,
        reportedEffort,
        sessionId: reportingSessionId
      })
      if (report) {
        surface.reportSessionOptions(report.values, report.forNewModel)
      }
      return
    }
    if (!reportedModel && !reportedEffort) {
      return
    }
    const currentModelDescriptor = surface.getSnapshot().find((row) => row.id === 'model')
    const selectedModelId =
      currentModelDescriptor?.kind.type === 'select'
        ? (currentModelDescriptor.kind.currentValue ?? null)
        : null
    // A new agent or session in the same terminal reports afresh, even the same model.
    const report = takeNativeChatStatusReport(
      appliedReportByPty,
      targetPtyId,
      agent,
      catalog,
      models,
      {
        model: reportedModel,
        providerSession: { id: reportingSessionId, effort: reportedEffort }
      },
      selectedModelId
    )
    if (report) {
      surface.reportSessionOptions(report.values, report.forNewModel)
    }
  }, [
    agent,
    discoveredModelsRevision,
    modelListKey,
    reportedEffort,
    reportedModel,
    reportingSessionId,
    surface,
    targetPtyId,
    transcriptModel
  ])

  useEffect(() => {
    if (!surface || agent !== 'claude') {
      return
    }
    let cancelled = false
    const cachedScreen =
      reportedScreenRef.current?.surface === surface ? reportedScreenRef.current.screen : null
    const reportCurrentValues = async (): Promise<void> => {
      let authoritativeScreen: string | null = null
      if (targetPtyId && window.api?.pty?.getMainBufferSnapshot) {
        try {
          const snapshot = await window.api.pty.getMainBufferSnapshot(targetPtyId, {
            scrollbackRows: 0
          })
          // Main-buffer snapshots are stale during alternate-screen TUIs; use mounted xterm then.
          authoritativeScreen = snapshot?.alternateScreen ? null : (snapshot?.data ?? null)
        } catch {
          // The mounted renderer buffer remains a transport-neutral fallback.
        }
      }
      if (cancelled) {
        return
      }
      const models = discoveryContext
        ? readNativeChatEnrichedModels(agent, discoveryContext.hostKey)
        : null
      let found: Record<string, SessionOptionValue> | null = null
      // Why the cached screen: the model frame scrolls away before late discovery resolves ids.
      for (const screen of [authoritativeScreen, readTerminalScreen?.() ?? null, cachedScreen]) {
        found = readClaudeSessionOptionsFromTerminalScreen(screen, models ?? undefined)
        if (found && screen) {
          reportedScreenRef.current = { surface, screen }
          break
        }
      }
      // Why: the screen names an alias; report the versioned id the host catalog resolves it to (the local build's rule).
      if (found && typeof found.model === 'string') {
        found = { ...found, model: claudeVersionedModelId(found.model, models) }
      }
      // Why: the startup frame scrolls away or a resumed session never draws it; the newest
      // reply still names the model. Past that, the model the session started on: the pill
      // always names a model and an effort, never a bare "Model" (Paweł, 2026-11-14).
      const values = claudeSessionValuesToReport({
        found: found ?? claudeTranscriptSessionValues(transcriptModel, models ?? undefined, null),
        snapshot: surface.getSnapshot(),
        models,
        hookEffort,
        start: claudeStart
      })
      if (values) {
        surface.reportSessionOptions(values)
      }
    }
    void reportCurrentValues()
    return () => {
      cancelled = true
    }
  }, [
    agent,
    claudeStart,
    discoveredModelsRevision,
    discoveryContext,
    hookEffort,
    readTerminalScreen,
    surface,
    targetPtyId,
    transcriptModel
  ])

  useEffect(() => {
    if (!surface || modelListKey === null) {
      return
    }
    const unsubscribe = subscribeNativeChatEnrichedModels(agent, modelListKey, (models) => {
      surface.replaceModels(models)
      setDiscoveredModelsRevision((revision) => revision + 1)
    })
    requestEnrichment(false)
    return unsubscribe
  }, [agent, modelListKey, requestEnrichment, surface])

  const snapshot = useSyncExternalStore(
    surface?.subscribe ?? subscribeEmpty,
    surface?.getSnapshot ?? getEmptySnapshot,
    surface?.getSnapshot ?? getEmptySnapshot
  )
  return { surface, snapshot }
}

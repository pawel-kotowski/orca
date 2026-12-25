/* eslint-disable max-lines -- Why: upstream's host sits at the limit; local features (Inbox, account
   and terminal moves) add one delegate line each, and moving upstream's own out would fork it. */
import * as usageLimit from '../recovery/structured-agent-session-host-background'
import { createStructuredAgentSessionConversationReads } from './structured-agent-session-conversation-reads'
import { createStructuredAgentSessionHostContexts } from './structured-agent-session-host-contexts'
import { continuationContextReader as contextReader } from '../recovery/structured-agent-session-continuation-context'
import { structuredAgentStartJournal } from '../acquisition/structured-agent-start-journal'
import { StructuredConversationCommandController as CommandController } from '../operations/structured-conversation-command-controller'

import { createStartupRecovery } from '../recovery/structured-agent-session-restart-reconcile'
import { StructuredAgentSessionTaskQueue } from './structured-agent-session-task-queue'
import { StructuredAgentSessionHostRuntimeState } from './structured-agent-session-host-runtime-state'
import { structuredAgentSessionEntryDelegates } from '../acquisition/structured-agent-session-entry-delegates'
import {
  claimStructuredAgentSessionAgent as claimAgent,
  startStructuredAgentSessionAgentForOperation as startAgent
} from '../startup/structured-agent-session-agent-start'
import type { StructuredChatReturn } from '../../../runtime/agent-session/ownership/structured-chat-returns'
import {
  returnedChatSend,
  wakeReturnedStructuredChat
} from '../delivery/structured-agent-session-returned-chat'
import * as mutationWiring from './structured-agent-session-host-mutation-wiring'
import * as lifetime from '../termination/structured-agent-session-conversation-lifetime'
import { stopAgentBetweenTurns } from '../../launch-profiles/chat-login-move'
import { createStructuredAgentSessionTabSurface as createTabs } from './structured-agent-session-host-tabs'
import { flushStructuredAgentSessionHost } from '../termination/structured-agent-session-host-teardown'
import type * as HostTypes from './structured-agent-session-host-types'
import { StructuredAgentSessionEventRecovery as EventRecovery } from '../termination/structured-agent-session-event-recovery'
import { StructuredAgentSessionBackgroundTaskChannel as Background } from '../publication/subscribers/structured-agent-session-background-task-channel'
import { StructuredAgentSessionClientDelivery } from '../publication/subscribers/structured-agent-session-client-delivery'
import { createStructuredAgentSessionPublicationWiring } from './structured-agent-session-publication-wiring'
import * as resume from '../recovery/structured-agent-session-restart-resume-host'
import { structuredAgentSessionHostRestartResumeSurfaces } from '../recovery/structured-agent-session-restart-resume-wiring'
import * as conversation from '../delivery/structured-agent-session-host-delivery'
import { wireStructuredAgentSessionQueuedMessages as wireQueuedMessages } from '../delivery/structured-agent-session-queued-wiring'
import * as sessionLogger from './structured-agent-session-logger'
import { createStructuredAgentSessionWorkspaceSleeper } from '../termination/structured-agent-session-workspace-sleep'
import { assessUpdateChats } from '../termination/structured-agent-session-update'
import { createStructuredAgentSessionRewindCheckpoints as createCheckpoints } from '../../checkpoints/rewind-checkpoint-host'

export class StructuredAgentSessionHost {
  private readonly conversationCommands = new CommandController(() => this.mutationContext(), this)
  private readonly sessions = createStructuredAgentSessionPublicationWiring({
    client: () => this.clientDelivery,
    delivery: () => this.conversationDelivery,
    opened: (id) => usageLimit.opened(this.usageLimitContinue, this.queued, id),
    workChanged: (id) => this.runtimeState.refreshActivity(id),
    deps: () => this.deps,
    now: () => this.now(),
    observeRows: () =>
      this.rewindCheckpoints.wrapObserveCommittedRows(this.deps.observeCommittedRows)
  })
  private readonly queued = wireQueuedMessages(this.sessions, () => this.mutationContext())
  // Journal publication renews idle activity.
  private readonly clientDelivery = new StructuredAgentSessionClientDelivery(
    this.sessions,
    () => this.now(),
    () => this.deps,
    this.queued,
    (sessionId) => this.restartResume.onAgentStarted(sessionId),
    (sessionId) => {
      this.background.publish(sessionId)
      const pending = this.conversationDelivery?.hasPendingOffAccount(sessionId)
      if (pending && !this.clientDelivery.childWorkOpen(sessionId)) {
        this.conversationDelivery.retryOffAccount(sessionId)
      }
    },
    (sessionId) => this.background.read(sessionId),
    (sessionId) => this.runtimeState?.startFlights.projectsStarting(sessionId) ?? false,
    this.sessions,
    usageLimit.deliveryHooks(this),
    (id, readers) => this.runtimeState?.currentEventSink(id)?.liveText(readers) ?? []
  )
  private readonly tasks = new StructuredAgentSessionTaskQueue()
  private readonly runtimeState: StructuredAgentSessionHostRuntimeState
  private readonly startup: ReturnType<typeof createStartupRecovery>
  readonly reconcileRestartLeases = () => this.startup.reconcileRestartLeases()
  private readonly lifetime: HostTypes.StructuredAgentSessionConversationLifetime
  private readonly conversationDelivery: conversation.StructuredAgentSessionConversationDelivery
  readonly eventRecovery: EventRecovery
  private readonly background: Background
  private readonly rewindCheckpoints = createCheckpoints(() => this.collaborators())
  readonly restartResume: ReturnType<typeof resume.createStructuredAgentSessionRestartResume>

  readonly usageLimitContinue: ReturnType<typeof usageLimit.start>

  constructor(readonly deps: HostTypes.StructuredAgentSessionHostDeps) {
    // Collaborators share a logger wrapper that cannot fail the operation it reports.
    this.deps = deps = sessionLogger.withNeverThrowingLogger(deps)
    deps.rewindCheckpoints = this.rewindCheckpoints
    this.clientDelivery.watchAtRestCommands(deps.adapter)
    this.background = new Background(
      deps,
      this.sessions,
      this.clientDelivery.subscribers,
      (sessionId) => this.lifetime.conversation(sessionId),
      this.clientDelivery.readCurrentWork,
      this.clientDelivery,
      () => this.lifetime.signal
    )
    this.runtimeState = new StructuredAgentSessionHostRuntimeState(
      deps,
      this.sessions,
      (id, e) => this.eventRecovery.recoverAfterSinkFailure(id, e),
      (expired) => this.lifetime.expireStartup(expired),
      (id) => this.conversationDelivery?.loop.isRunning(id) ?? false,
      this.clientDelivery,
      (id) => this.conversationDelivery?.retryOffAccount(id)
    )
    this.conversationDelivery = conversation.createStructuredAgentSessionConversationDelivery({
      deps,
      runtimeState: this.runtimeState,
      sessions: this.sessions,
      serialize: (sessionId, task) => this.serialize(sessionId, task),
      // Quit drains tracked starts before eviction so their children are stopped.
      trackStart: (start) => this.tasks.trackAttach(start),
      startProviderChild: (id, submission) =>
        claimAgent(this.attachContext(), id, submission.clientMessageId),
      readiness: (id, child) => this.runtimeState.startupAttempts.readiness(id, child),
      stopAgent: (id, ending) => this.lifetime.stopAgent(id, ending),
      clientDelivery: this.clientDelivery,
      captureTurnBaseline: this.rewindCheckpoints.captureTurnBaseline
    })
    this.startup = createStartupRecovery(deps, this.runtimeState.reconcileLeases, this.runtimeState)
    this.eventRecovery = new EventRecovery({
      deps,
      store: deps.store,
      sessions: this.sessions,
      flushLifecycle: (sessionId) => this.runtimeState.lifecycleBarrier(sessionId),
      publishStatus: this.clientDelivery.publishStatusAndSettlement,
      generationEnded: this.clientDelivery.publishGenerationEnded,
      serialize: (sessionId, task) => this.tasks.trackAttach(this.serialize(sessionId, task)),
      now: () => this.now(),
      runtimeState: this.runtimeState,
      wakeDelivery: (sessionId) => this.conversationDelivery.loop.wake(sessionId),
      failStartingChild: (...args) => this.lifetime.failStartingChild(...args),
      trackOpen: (open) => this.tasks.trackAttach(open)
    })
    this.restartResume = resume.createStructuredAgentSessionRestartResume(
      deps,
      this.sessions,
      structuredAgentSessionHostRestartResumeSurfaces(this, this.clientDelivery, this.now)
    )
    this.lifetime = lifetime.createStructuredAgentSessionConversationLifetime({
      context: () => this.lifetimeContext(),
      sessions: this.sessions,
      serialize: (sessionId, task) => this.serialize(sessionId, task),
      open: (id) => this.conversationDelivery.open(id, { signal: this.lifetime.signal }),
      // In-flight starts count as execution before a child is indexed.
      deliveryActive: (id) => this.runtimeState.hasDeliveryWork(id),
      closeStatus: usageLimit.closeStatus(() => this.usageLimitContinue, this.tabs),
      childWorkOpen: this.clientDelivery.childWorkOpen,
      viewed: (sessionId) => this.clientDelivery.subscribers.subscriberCount(sessionId) > 0
    })
    this.continuationContext = contextReader(deps, this.lifetime.conversation)
    this.usageLimitContinue = usageLimit.start(this.mutationContext(), this, this.collaborators())
    this.runtimeState.startLeaseRenewal()
    this.lifetime.idleSweep.start()
  }

  private now = (): number => this.deps.now?.() ?? Date.now()

  hasSession = (sessionId: string): boolean => this.sessions.has(sessionId)
  loadedSessionIds = this.sessions.loadedSessionIds
  startingSessionIds = (): string[] => [
    ...new Set([
      ...this.runtimeState.startFlights.startingSessionIds(),
      ...this.runtimeState.acquireAborts.activeSessionIds()
    ])
  ]
  chatSessionCount = (): number => this.runtimeState.startFlights.countWith(this.loadedSessionIds())
  assessUpdateChats = (stillFenced?: () => boolean, allowRestartResume?: boolean) =>
    assessUpdateChats(this.collaborators(), stillFenced, allowRestartResume)
  private readonly contexts = createStructuredAgentSessionHostContexts(() => ({
    deps: this.deps,
    tasks: this.tasks,
    lifetime: this.lifetime,
    sessions: this.sessions,
    conversationDelivery: this.conversationDelivery,
    runtimeState: this.runtimeState,
    clientDelivery: this.clientDelivery,
    eventRecovery: this.eventRecovery,
    serialize: this.serialize,
    now: () => this.now()
  }))
  readonly reads = createStructuredAgentSessionConversationReads(this.contexts.readsContext)
  sessionAgent = this.reads.sessionAgent
  attentionReads = this.reads.attentionReads
  readModelCatalog = this.reads.readModelCatalog
  childAccountHome = this.reads.childAccountHome
  agentRunning = this.reads.agentRunning
  releaseOffAccount = (...a: [string, () => boolean]) => this.conversationDelivery.offAccount(...a)

  handleAdapterEvent = (e: Parameters<EventRecovery['handle']>[0]) => this.eventRecovery.handle(e)

  private lifetimeContext = this.contexts.lifetimeContext
  private attachContext = this.contexts.attachContext
  /** Release resources; user-close cancels cut turns, while eviction leaves their failure reportable. */
  close: typeof this.lifetime.close = (...args) => this.lifetime.close(...args)

  /** Stop a finished background run's agent now, as the idle sweep would; owed work keeps it, and
   *  so does a viewer unless `anyway`. */
  releaseIdleSession = (...a: [string, boolean?, string?]) => this.lifetime.idleSweep.release(...a)

  /** Local: a move to another login (`orca chat login`) stops the agent now when its turn has ended,
   *  open dispatch or not (a worker between turns, or stopped at its usage limit); the next send
   *  resumes it there. A turn, or a subagent on an account not spent, keeps it; background shells
   *  and monitors stop with it. */
  stopAgentBetweenTurns = (id: string): Promise<boolean> =>
    stopAgentBetweenTurns(id, {
      serialize: this.serialize,
      child: (sessionId) => this.sessions.get(sessionId)?.child,
      childWorkHoldsMove: this.childWorkHoldsAccountMove,
      working: async (sessionId) => (await this.currentWork(sessionId))?.working() === true,
      stop: (sessionId) => this.lifetime.stopAgent(sessionId, { cause: 'evict', resting: true })
    })

  /** Local: start an agent at rest, which reads in the turns a terminal added. */
  startSessionAgent = (id: string) => startAgent(this.attachContext(), id)

  /** Local: a start in flight has no indexed child yet. */
  sessionStarting = (id: string) => this.runtimeState.startFlights.has(id)

  /** Local: a terminal gave the chat back: what waited for it goes out, also after a restart. */
  wakeReturnedSession = (id: string, hold: StructuredChatReturn) =>
    wakeReturnedStructuredChat(this.deps.store, id, hold, {
      open: this.conversation,
      working: async () => (await this.currentWork(id))?.working() === true,
      asleep: (workspaceId) =>
        this.deps.usageLimitAutoContinue?.isWorkspaceAsleep(workspaceId) === true,
      send: (messageId) =>
        this.queued.queuedMessageSend(...returnedChatSend(this.deps, id, messageId)),
      cancelUsageLimitContinue: async () => {
        const cut = await this.clientDelivery.readUsageLimitCut(id)
        if (cut) {
          const { turnItemId, resetsAt } = cut
          await this.usageLimitContinue.cancel({ sessionId: id, turnItemId, resetsAt })
        }
      },
      refresh: () => this.queued.refresh(id),
      wakeDelivery: () => void this.conversationDelivery.loop.wake(id)
    })

  sessionOwesWork = (id: string) => this.lifetime.idleSweep.sessionOwesWork(id)

  /** Local: open work that keeps the agent when the chat moves to another account; nothing does
   *  once the agent stopped at its usage limit. */
  private childWorkHoldsAccountMove = async (id: string): Promise<boolean> => {
    const spent = (await this.clientDelivery.readUsageLimitCut(id).catch(() => null)) != null
    return this.clientDelivery.childWorkHoldsAccountMove(id, spent)
  }

  /** Local: `sessionOwesWork` for an account move (the chat's switch): background shells and
   *  monitors owe nothing then (see `childWorkHoldsAccountMove`). */
  sessionOwesWorkForAccountMove = async (id: string): Promise<boolean> => {
    const holds = await this.childWorkHoldsAccountMove(id)
    return this.lifetime.idleSweep.sessionOwesWork(id, () => holds)
  }

  /** Stop hidden children too, using one bounded host snapshot. */
  sleepWorkspace = createStructuredAgentSessionWorkspaceSleeper(() => this.collaborators())

  serializeCreateIntent = this.tasks.serializeCreateIntent.bind(this.tasks)

  supportsCreate = this.reads.supportsCreate
  knownAgentIds = this.reads.knownAgentIds

  private recoverStartup = (ids: readonly string[]) => this.startup.recover(ids)
  readonly tabs = createTabs(this, this.sessions, this.clientDelivery, this.recoverStartup)
  listSessionTabs = this.tabs.listSessionTabs
  isSessionTabVisible = this.tabs.isSessionTabVisible
  getPersistedVisibleSessionTabIndex = this.tabs.getPersistedVisibleSessionTabIndex
  getSessionTabId = this.tabs.getSessionTabId
  finishHiddenSessionTabs = this.tabs.finishHiddenSessionTabs
  showSessionTabs = this.tabs.showSessionTabs
  setSessionTabVisibility = this.tabs.setSessionTabVisibility
  notifySessionTabHidden = this.tabs.notifySessionTabHidden
  /** Includes unreadable chat records. */
  holdsSessions = this.reads.holdsSessions
  onSessionsHeld = this.reads.onSessionsHeld

  seedSessionTabs = this.tabs.seedSessionTabs

  drainStatusWrites = this.clientDelivery.drainStatusWrites

  revealSession = this.reads.revealSession

  /** The chat's conversation lane: opens, attaches and creates hold it, so open-or-absent is exact. */
  serialize = this.tasks.serialize.bind(this.tasks)
  withForkSourceAdmission = this.serialize

  private readonly entry = structuredAgentSessionEntryDelegates(() => this.attachContext())
  attach = this.entry.attach
  create = this.entry.create

  /** Barrier for streamed event writes; `landed` waits for admitted writes only (relay acks). */
  flushStreamedEvents = (id: string, landed?: true) => this.runtimeState.flushEventSink(id, landed)

  /** Quit stops delivery and queued-card handover. */
  stopDelivery = () => {
    this.clientDelivery.stopDelivery()
    ;[this.conversationDelivery, this.queued.drain, this.background].forEach((d) => d.dispose())
    ;[this.usageLimitContinue, this.idleCompaction].forEach((background) => background.dispose())
  }

  async flushAllStreamedEvents(options?: { trigger?: 'quit' | 'update' }): Promise<void> {
    this.stopDelivery()
    await flushStructuredAgentSessionHost({
      ...this.lifetimeContext(),
      idleSweep: this.lifetime,
      tasks: this.tasks,
      restartResume: this.restartResume,
      serialize: this.serialize,
      trigger: options?.trigger ?? 'quit'
    }).finally(() => this.clientDelivery.closeAll())
  }

  private mutationContext = () =>
    mutationWiring.createStructuredAgentSessionHostMutationContext({
      ...this.collaborators(),
      queued: this.queued,
      attachContext: () => this.attachContext(),
      trackProviderOperation: (operation) => this.tasks.trackAttach(operation)
    })

  send = this.conversationCommands.send

  queuedMessageSend = this.queued.queuedMessageSend
  queuedMessagesSendAll = this.queued.queuedMessagesSendAll
  queuedMessageDelete = this.queued.queuedMessageDelete
  queuedMessageMove = this.queued.queuedMessageMove
  queuedMessagesResume = this.queued.queuedMessagesResume
  queuedMessageUpdate = this.queued.queuedMessageUpdate
  queuedMessageEditHold = this.queued.queuedMessageEditHold

  waitForSendSettlement = this.clientDelivery.waitForSendSettlement

  readonly mutations = mutationWiring.structuredAgentSessionMutationDelegates(
    this.mutationContext,
    this.attachContext
  )
  cancel = this.mutations.cancel
  respondToPrompt = this.mutations.respondToPrompt
  approveAutoReviewDenial = this.mutations.approveAutoReviewDenial
  setOption = this.mutations.setOption
  changeThreadGoal = this.mutations.changeThreadGoal
  readOptions = this.mutations.readOptions

  rewind = this.mutations.rewind
  checkRewindCheckpoint = this.rewindCheckpoints.checkRewindCheckpoint
  deleteSessionCheckpoints = this.rewindCheckpoints.deleteSessionCheckpoints

  conversationCommand = this.conversationCommands.run
  readCommands = this.reads.readCommands

  handoffStatus = (sessionId: string) => this.background.handoffStatus(sessionId)

  history: Background['history'] = (...args) => this.background.history(...args)

  readonly continuationContext: ReturnType<typeof contextReader>

  /** Opens the conversation at rest, starting no agent; Orca's own notes write through it. */
  conversation = (sessionId: string) => this.lifetime.conversation(sessionId)
  observeConversationPublications = this.sessions.observeConversationPublications
  forkBoundary: Background['forkBoundary'] = (...a) => this.background.forkBoundary(...a)
  savedContent = (sessionId: string) => this.background.savedContent(sessionId)
  /** A conversation's bounded journal reads, opened at rest. */
  journalReads = async (id: string) => (await this.conversation(id)).journal.reads
  historyItem = (id: string, itemId: string) => this.background.historyItem(id, itemId)
  conversationOutline = (sessionId: string) => this.background.conversationOutline(sessionId)
  namingPrompt = this.reads.namingPrompt
  approvalPrompt = this.reads.approvalPrompt
  automationRun = this.reads.automationRun
  queuedSendAnswer = this.reads.queuedSendAnswer
  sendAnswer = this.reads.sendAnswer
  mailObservation = this.reads.mailObservation
  holdMailSources = this.reads.holdMailSources
  wakeQueuedMessages = this.queued.refresh

  private readonly startJournal = structuredAgentStartJournal(() => this.deps, this.conversation)
  captureAgentStartDestination = this.startJournal.captureAgentStartDestination
  appendAgentStart = this.startJournal.appendAgentStart

  currentWork = this.clientDelivery.readCurrentWork
  currentWorkAtRest = this.reads.currentWorkAtRest
  readCurrentRequests: Background['currentRequests'] = (req) => this.background.currentRequests(req)

  observeJournalPublications = this.clientDelivery.observeJournalPublications

  subscribe: Background['subscribe'] = (i) => this.reads.subscribe(i, this.background)

  settleLateDispatch = this.mutations.settleLateDispatch
  publishWorkChanged: (sessionId: string) => void = this.clientDelivery.publishGenerationEnded
  publishBackgroundTasks = (sessionId: string): void => this.background.publish(sessionId)
  commandDetail: Background['commandDetail'] = (...a) => this.background.commandDetail(...a)

  publishChildWorkEvidence = this.clientDelivery.publishChildWork
  hasChildWorkOpen = this.clientDelivery.childWorkOpen
  publishPromptSuggestion: StructuredAgentSessionClientDelivery['subscribers']['promptSuggestions']['publish'] =
    (id, s) => this.clientDelivery.subscribers.promptSuggestions.publish(id, s)
  unsubscribe = (id: string, key: string): void => this.clientDelivery.subscribers.close(id, key)

  subscribeStatus = this.clientDelivery.subscribeStatus
  publishConversationName = this.clientDelivery.publishConversationName
  regenerateConversationName = this.reads.regenerateConversationName
  setUserConversationName = this.reads.setUserConversationName
  skipAsyncQuestions = this.reads.skipAsyncQuestions

  subscribeTurnCompletions = this.clientDelivery.subscribeTurnCompletions
  private readonly idleCompaction = usageLimit.startIdleCompaction(this.mutationContext, this)
  readStatusSummary = this.clientDelivery.readStatusSummary
  willAskAgain = this.clientDelivery.turnCompletionFeed.reopened.willAsk
  /** The usage-limit continue as the journal stands now, ahead of the next status publish. */
  readUsageLimitContinue = async (id: string) =>
    this.usageLimitContinue.readState(id, await this.clientDelivery.readUsageLimitCut(id, true))
  readUsageLimitCut = this.clientDelivery.readUsageLimitCut
  publishedWork = this.clientDelivery.readPublishedWork

  private collaborators = this.contexts.collaborators
  collaboratorsForTests = this.collaborators
}

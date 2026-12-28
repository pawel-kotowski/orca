// Local (glass build): when the call queue for one remote machine is full, write which calls
// filled it to logs/glass-diagnostics.log. Paweł, 2026-11-30, hit "Remote runtime call queue is
// full" on a Git Graph; by the time anyone looked, the burst was over and nothing said which
// calls had filled the queue.
import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import { RUNTIME_RPC_QUEUE_OVERLOAD_CODE } from '../../../../shared/remote-runtime/rpc/runtime-rpc-call-queue'

/** Calls enqueued and not yet settled, per machine and method. */
const inFlight = new Map<string, Map<string, number>>()
const lastLoggedAt = new Map<string, number>()
// One line per machine per burst is enough to name its source.
const LOG_EVERY_MS = 10_000

function bump(selector: string, method: string, by: 1 | -1): void {
  const methods = inFlight.get(selector) ?? new Map<string, number>()
  const next = (methods.get(method) ?? 0) + by
  if (next > 0) {
    methods.set(method, next)
  } else {
    methods.delete(method)
  }
  if (methods.size) {
    inFlight.set(selector, methods)
  } else {
    inFlight.delete(selector)
  }
}

export function describeRuntimeCallsInFlight(selector: string): string {
  const methods = [...(inFlight.get(selector) ?? new Map<string, number>())].sort(
    (a, b) => b[1] - a[1]
  )
  return methods.map(([method, count]) => `${method}×${count}`).join(' ')
}

function logOverload(selector: string, method: string, error: { scope?: unknown }): void {
  const now = Date.now()
  if (now - (lastLoggedAt.get(selector) ?? 0) < LOG_EVERY_MS) {
    return
  }
  lastLoggedAt.set(selector, now)
  let dir: string
  try {
    dir = join(getAppEnvironment().getPath('userData'), 'logs')
  } catch {
    return
  }
  const line = `${new Date(now).toISOString()} runtime-queue-full ${JSON.stringify({
    environment: selector,
    refused: method,
    scope: error.scope
  })} in flight: ${describeRuntimeCallsInFlight(selector)}\n`
  void mkdir(dir, { recursive: true })
    .then(() => appendFile(join(dir, 'glass-diagnostics.log'), line))
    .catch(() => undefined)
}

/** Counts a call while it waits or runs, and logs what was in flight if the queue refuses it. */
export function trackRuntimeCall<T>(selector: string, method: string, call: () => Promise<T>) {
  bump(selector, method, 1)
  return call().then(
    (value) => {
      bump(selector, method, -1)
      return value
    },
    (error: unknown) => {
      bump(selector, method, -1)
      if (
        error &&
        typeof error === 'object' &&
        (error as { code?: unknown }).code === RUNTIME_RPC_QUEUE_OVERLOAD_CODE
      ) {
        logOverload(selector, method, error as { scope?: unknown })
      }
      throw error
    }
  )
}

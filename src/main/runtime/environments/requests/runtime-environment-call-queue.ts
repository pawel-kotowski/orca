import { RuntimeRpcCallQueuePool } from '#shared/remote-runtime/rpc/runtime-rpc-call-queue'
import { trackRuntimeCall } from './runtime-call-queue-overload-log-local'

export const runtimeCallQueuePool = new RuntimeRpcCallQueuePool()

export function enqueueRuntimeCall<T>(
  selector: string,
  method: string,
  run: () => Promise<T>,
  signal?: AbortSignal,
  params?: unknown,
  chatImage?: boolean
): Promise<T> {
  // Local: a full queue logs which calls filled it (runtime-call-queue-overload-log-local.ts).
  return trackRuntimeCall(selector, method, () =>
    runtimeCallQueuePool.enqueue(selector, method, run, 0, signal, params, chatImage)
  )
}

// Local test helper: upstream replaced `registerPtyHandlers(window, runtime, …)` with a
// process-lifetime `installPtyIpc` plus `attachMainPtyWindow` (#63447). The local PTY IPC suites
// register afresh per case, so this drops the previous session first, as a re-registration did.
import {
  attachMainPtyWindow,
  disposePtyIpc,
  installPtyIpc,
  type InstallPtyIpcArgs
} from '../register-handlers'
import type { PtyRendererDelivery } from '../../../runtime/terminal/pty/pty-host-bindings'

export function registerPtyHandlers(
  mainWindow?: PtyRendererDelivery,
  runtime?: InstallPtyIpcArgs['runtime'],
  getSelectedCodexHomePath?: InstallPtyIpcArgs['getSelectedCodexHomePath'],
  getSettings?: InstallPtyIpcArgs['getSettings'],
  prepareClaudeAuth?: InstallPtyIpcArgs['prepareClaudeAuth'],
  store?: InstallPtyIpcArgs['store'],
  options?: InstallPtyIpcArgs['options']
): void {
  disposePtyIpc()
  installPtyIpc({
    runtime,
    getSelectedCodexHomePath,
    getSettings,
    prepareClaudeAuth,
    store,
    options
  })
  if (mainWindow) {
    attachMainPtyWindow(mainWindow)
  }
}

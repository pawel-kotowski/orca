import type { GlobalSettings } from './global-settings-types'

/** Local build: off unless switched on, so the working mark stays the comet ring (upstream: on). */
export function newAgentLoaderEnabled(
  settings: Pick<GlobalSettings, 'experimentalNewAgentLoader'> | null | undefined
): boolean {
  return settings?.experimentalNewAgentLoader === true
}

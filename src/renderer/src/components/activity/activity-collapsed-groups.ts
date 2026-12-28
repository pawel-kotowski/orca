import { useEffect } from 'react'
import { useAppStore } from '@/store'
import { readViewLayout, writeViewLayout } from './view-layout-memory'

// Why module-wide: the saved view is applied once per launch, not again when the sidebar remounts.
let sidebarBodyRestored = false

/**
 * Which view the sidebar shows (activity or workspaces), saved in settings. Upstream restores the
 * main view at launch but always opened the sidebar on workspaces (Paweł, 2026-11-16: "all my
 * settings should be remembered ... same for workspace view").
 */
export function useRememberedSidebarBody(): void {
  const loaded = useAppStore((state) => state.settings !== null && state.settings !== undefined)
  const sidebarBody = useAppStore((state) => state.sidebarBody ?? 'workspaces')
  useEffect(() => {
    if (!loaded) {
      return
    }
    if (!sidebarBodyRestored) {
      sidebarBodyRestored = true
      const saved = readViewLayout('sidebarBody')
      if ((saved === 'agents' || saved === 'workspaces') && saved !== sidebarBody) {
        useAppStore.getState().setSidebarBody(saved)
        return
      }
    }
    if (readViewLayout('sidebarBody') !== sidebarBody) {
      writeViewLayout('sidebarBody', sidebarBody)
    }
  }, [loaded, sidebarBody])
}

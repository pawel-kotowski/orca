import React, { useMemo } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { resolveDocumentTheme } from '@/app-shell/appearance/document-theme'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { useSettingsDarkTheme } from '@/hooks/theme/use-document-dark-theme'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { usePluginTerminalThemes, usePluginThemes } from '@/store/plugins/appearance/plugin-themes'
import { terminalThemeUpdate } from '../plugins/state/plugin-theme-apply'
import { pluginAppThemeSlotUpdate } from '../../../../shared/plugins/appearance/plugin-theme-settings'
import type { PluginThemeRegistration } from '../../../../shared/plugins/artifacts/plugin-theme-artifact'
import type { PluginTerminalThemeRegistration } from '../../../../shared/plugins/artifacts/plugin-terminal-theme-artifact'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from './composition/status-bar-context-menu-policy'

/** Picks installed dark Dusk themes (Dusk first, then variants like Dusk Brown, Dusk Green). */
export function selectDuskThemes(
  themes: readonly PluginThemeRegistration[]
): PluginThemeRegistration[] {
  return themes
    .filter((theme) => theme.base === 'dark' && /^dusk\b/i.test(theme.label.trim()))
    .sort((a, b) => {
      const aBase = a.label.trim().toLowerCase() === 'dusk' ? 0 : 1
      const bBase = b.label.trim().toLowerCase() === 'dusk' ? 0 : 1
      if (aBase !== bBase) {
        return aBase - bBase
      }
      return a.label.localeCompare(b.label)
    })
}

/** Builds the settings patch that activates a Dusk app theme and its matching terminal theme. */
export function duskThemeSwitchSettingsUpdate(
  settings: GlobalSettings,
  theme: PluginThemeRegistration,
  terminalThemes: readonly PluginTerminalThemeRegistration[]
): Partial<GlobalSettings> {
  const currentlyDark = resolveDocumentTheme(settings.theme)
  const matchingTerminal = terminalThemes.find((candidate) => candidate.id === theme.id)
  let next: Partial<GlobalSettings> = {
    ...pluginAppThemeSlotUpdate('dark', theme.id),
    ...(currentlyDark ? {} : { theme: 'dark' as const })
  }
  if (matchingTerminal) {
    next = {
      ...next,
      ...terminalThemeUpdate({ ...settings, ...next }, matchingTerminal, true, terminalThemes)
    }
  }
  return next
}

/** Single-icon color swatches in the status bar to switch between installed Dusk themes. */
export function DuskThemeSwitcherSegment(): React.JSX.Element | null {
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const isDark = useSettingsDarkTheme()
  const pluginThemes = usePluginThemes()
  const pluginTerminalThemes = usePluginTerminalThemes()
  const duskThemes = useMemo(() => selectDuskThemes(pluginThemes), [pluginThemes])

  if (isPairedWebClientWindow() || !settings || duskThemes.length < 2) {
    return null
  }

  return (
    <div
      {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
      role="group"
      aria-label="Dusk themes"
      data-dusk-theme-switcher=""
      className="inline-flex items-center gap-1"
    >
      {duskThemes.map((theme) => {
        const active = isDark && settings.pluginAppThemeDark === theme.id
        const primary = theme.tokens['--primary'] ?? '#c38bff'
        const surface = theme.tokens['--card'] ?? theme.tokens['--background'] ?? '#1d1533'
        return (
          <Tooltip key={theme.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
                aria-label={theme.label}
                aria-pressed={active}
                data-dusk-theme-id={theme.id}
                className={cn(
                  'inline-flex size-4 cursor-pointer items-center justify-center rounded-full outline-none transition-transform focus-visible:ring-1 focus-visible:ring-ring',
                  active ? 'scale-105' : 'opacity-75 hover:scale-110 hover:opacity-100'
                )}
                onClick={() => {
                  void updateSettings(
                    duskThemeSwitchSettingsUpdate(settings, theme, pluginTerminalThemes)
                  )
                }}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'block size-2.5 rounded-full border border-white/20',
                    active &&
                      'ring-[1.5px] ring-foreground ring-offset-1 ring-offset-[var(--status-bar,var(--bg-titlebar,var(--card)))]'
                  )}
                  style={{
                    background: `linear-gradient(135deg, ${primary} 55%, ${surface} 55%)`
                  }}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6}>
              {theme.label}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

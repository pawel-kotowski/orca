/* eslint-disable max-lines -- Why: the local build's chat colours, Light text and custom text and
   bubble colours sit beside upstream's font-size and line-height settings in this one style build. */
import './native-chat-appearance.css'
import '../native-chat-colors.css'
import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import { useShallow } from '@/store/shallow'
import {
  DEFAULT_NATIVE_CHAT_FONT_SIZE,
  DEFAULT_NATIVE_CHAT_LINE_HEIGHT,
  nativeChatColors,
  nativeChatLightText,
  resolveNativeChatAppearanceSettings,
  resolveNativeChatFontSizes,
  type NativeChatAppearanceSettings
} from '../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import { DEFAULT_APP_FONT_FAMILY } from '../../../../../shared/app-lifecycle/appearance/app-font-family'
import {
  resolveConfiguredTerminalColors,
  resolveTerminalPalette
} from '../../../../../shared/terminal-themes/terminal-theme-selection'
import { MATCH_TERMINAL_APP_THEME } from '../../../../../shared/plugins/appearance/plugin-theme-settings'
import { buildFontFamily } from '../../../../../shared/styles/monospace-font-family'
import { buildAppFontFamily } from '@/app-shell/appearance/app-font-family'
import { resolveEditorFontStack } from '../../../../../shared/editor/editor-typography'
import { getSystemPrefersDark } from '@/lib/terminal/appearance/terminal-theme'
import { isTerminalBackgroundLight } from '../../../../../shared/terminal-themes/terminal-title-contrast'
import { useSystemPrefersDark } from '../../../hooks/theme/use-system-prefers-dark'
import { terminalChatSelectionMix } from '@/app-shell/appearance/chat-selection-mix'
import {
  CHAT_FAINT_MIX,
  CHAT_HINT_MIX_TOKEN,
  TERMINAL_CHAT_MUTED_MIX,
  terminalChatHintMix
} from '@/app-shell/appearance/chat-hint-mix'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'

function appendWindowsCodeFallbacksBeforeMonospace(stack: string): string {
  const lower = stack.toLowerCase()
  const extra = [
    !/cascadia mono|cascadia code|consolas/.test(lower) &&
      '"Cascadia Mono", "Cascadia Code", Consolas',
    !/microsoft yahei|meiryo|malgun gothic/.test(lower) &&
      '"Microsoft YaHei", "Meiryo", "Malgun Gothic"'
  ]
    .filter(Boolean)
    .join(', ')
  return !extra
    ? stack
    : /(?:^|,\s*)monospace\s*$/i.test(stack)
      ? stack.replace(
          /(,\s*)?monospace\s*$/i,
          (_, sep?: string) => `${sep ?? ''}${extra}, monospace`
        )
      : `${stack}, ${extra}, monospace`
}

export const NATIVE_CHAT_APPEARANCE_ROOT_CLASS = 'native-chat-appearance bg-chat-canvas'
// One fixed 32px bottom gap under the last row; rail padding covers its 34px macOS overlay.
/**
 * A subagent sheet's header already tops its transcript, so it pads like the sheet's body.
 * Its `@container` lets wide markdown blocks size against the whole transcript.
 */
export function nativeChatTranscriptOuterClass(inSheet = false): string {
  // The end keeps room for the worker chip floating over it (0 without one) plus the dock extension.
  return inSheet
    ? '@container overflow-x-clip px-4 py-3'
    : '@container native-chat-transcript-inset overflow-x-clip px-3 sm:px-4 pt-10 pb-[calc(var(--spacing)*8+var(--native-chat-worker-chip-room,0px)+var(--native-chat-viewport-bottom-inset,0px))]'
}
export const NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS =
  'mx-auto flex w-full max-w-(--chat-content-max-width) flex-col gap-4 px-[5px]'
/** A group chat's column clips sideways with no gutter around it, so reply actions keep their first
 *  button inside it rather than pulling its glyph onto the reply's edge, where the clip cuts its ring. */
export const BOT_GROUP_TRANSCRIPT_COLUMN_CLASS =
  'space-y-6 overflow-x-clip py-6 [&_[data-native-chat-reply-actions]]:ml-0'

export type NativeChatAppearanceStyle = CSSProperties &
  Record<`--${string}`, string | number> & {
    '--chat-font-size': string
    '--chat-ui-font-size': string
    '--chat-line-height': string
    '--chat-prose-line-height': string
    '--chat-code-font-size': string
    '--chat-content-max-width': string
    '--chat-inline-code-ratio': string
    '--chat-estimated-line-height': number
    '--chat-estimated-chars-per-line': number
    '--chat-estimated-spacing-scale': number
    '--chat-text-color-light'?: string
    '--chat-text-color-dark'?: string
    '--chat-user-bubble-light'?: string
    '--chat-user-bubble-dark'?: string
  }

// Width buckets keep a pixel-by-pixel resize from re-deriving the entire transcript.
export function nativeChatColumnWidthBucket(width: number | null | undefined): number | null {
  return typeof width === 'number' && Number.isFinite(width) && width > 0
    ? Math.max(1, Math.floor(width / 32) * 32)
    : null
}

/** The chat's own default face; a chosen chat or IDE font replaces it. */
const NATIVE_CHAT_SYSTEM_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'

/** Labels, icons and spacing keep their 14px size at the 13px default; elsewhere they stay in 12–20. */
function nativeChatUiFontSize(fontSize: number): number {
  return fontSize === DEFAULT_NATIVE_CHAT_FONT_SIZE ? 14 : Math.max(12, Math.min(20, fontSize))
}

export function usesNativeChatSystemFont(
  settings: Partial<GlobalSettings> | null | undefined
): boolean {
  const appFont = settings?.appFontFamily?.trim() ?? ''
  return !appFont || appFont.toLowerCase() === DEFAULT_APP_FONT_FAMILY.toLowerCase()
}

export type NativeChatAppearanceStyleSettings = Partial<GlobalSettings> & {
  readonly windowNativeChatFontSize?: number | null
}

/** Overlay a secondary window's per-window chat font size onto global chat appearance. */
export function withWindowNativeChatFontSize(
  appearance: NativeChatAppearanceSettings | undefined,
  windowFontSize: number | null | undefined
): NativeChatAppearanceSettings | undefined {
  return typeof windowFontSize === 'number' && Number.isFinite(windowFontSize)
    ? { ...appearance, fontSize: windowFontSize }
    : appearance
}

export function selectNativeChatAppearanceSettings(
  settings: NativeChatAppearanceStyleSettings | null | undefined,
  windowNativeChatFontSize?: number | null
) {
  return {
    theme: settings?.theme,
    terminalThemeDark: settings?.terminalThemeDark,
    terminalThemeLight: settings?.terminalThemeLight,
    terminalUseSeparateLightTheme: settings?.terminalUseSeparateLightTheme,
    terminalCustomThemes: settings?.terminalCustomThemes,
    terminalPluginPalettes: settings?.terminalPluginPalettes,
    pluginSystemEnabled: settings?.pluginSystemEnabled,
    disabledPlugins: settings?.disabledPlugins,
    terminalColorOverrides: settings?.terminalColorOverrides,
    terminalColorOverridesLight: settings?.terminalColorOverridesLight,
    pluginAppThemeDark: settings?.pluginAppThemeDark,
    pluginAppThemeLight: settings?.pluginAppThemeLight,
    appFontFamily: settings?.appFontFamily,
    editorFontFamily: settings?.nativeChatAppearance?.matchTerminalInterface
      ? undefined
      : settings?.editorFontFamily,
    terminalFontFamily: settings?.terminalFontFamily,
    terminalFontSize: settings?.nativeChatAppearance?.matchTerminalInterface
      ? settings.terminalFontSize
      : undefined,
    nativeChatAppearance: settings?.nativeChatAppearance,
    windowNativeChatFontSize:
      windowNativeChatFontSize !== undefined
        ? windowNativeChatFontSize
        : (settings?.windowNativeChatFontSize ?? null)
  }
}

/** Body text mix: 88% at 100; 50 and 150 keep their earlier ends. */
export function nativeChatContrastMix(contrast: number, light: boolean): number {
  const value = Number.isFinite(contrast) ? Math.min(150, Math.max(50, contrast)) : 100
  const lowest = light ? 64 : 56
  return value < 100 ? 88 - ((100 - value) * (88 - lowest)) / 50 : 88 + ((value - 100) * 12) / 50
}

/** Chat surfaces in the terminal's colors; the app theme already paints them under Match Terminal. */
function applyTerminalChatColors(
  style: NativeChatAppearanceStyle,
  input: {
    background: string
    foreground: string
    light: boolean
    font: string
    appMatchesTerminal: boolean
  }
): void {
  const { background, foreground, light, font, appMatchesTerminal } = input
  const mode = light ? 'light' : 'dark'
  style.colorScheme = mode
  style['--chat-font-family'] = font
  if (!appMatchesTerminal) {
    // Ghost controls inherit a color, so remapping the token alone leaves the app's color in place.
    style.color = 'var(--foreground)'
    const surface = { foreground, background }
    Object.assign(style, {
      '--background': 'var(--chat-canvas)',
      '--foreground': 'var(--chat-foreground-strong)',
      '--muted-foreground': 'var(--chat-source-muted-foreground)',
      '--accent': 'color-mix(in srgb, var(--chat-source-foreground) 9%, var(--chat-canvas))',
      '--muted': 'color-mix(in srgb, var(--chat-source-foreground) 7%, var(--chat-canvas))',
      '--popover': 'color-mix(in srgb, var(--chat-source-foreground) 4%, var(--chat-canvas))',
      '--popover-foreground': 'var(--chat-foreground-strong)',
      '--accent-foreground': 'var(--chat-foreground-strong)',
      '--border': 'color-mix(in srgb, var(--chat-source-foreground) 7%, var(--chat-canvas))',
      '--input': 'color-mix(in srgb, var(--chat-source-foreground) 7%, var(--chat-canvas))',
      '--card': 'color-mix(in srgb, var(--chat-source-foreground) 4%, var(--chat-canvas))',
      '--card-foreground': 'var(--chat-foreground-strong)',
      '--primary': 'var(--chat-foreground-strong)',
      '--primary-foreground': 'var(--chat-canvas)',
      '--secondary': 'var(--muted)',
      '--secondary-foreground': 'var(--chat-foreground-strong)',
      '--ring': 'color-mix(in srgb, var(--chat-source-foreground) 44%, var(--chat-canvas))',
      // Why: the terminal palette owns a matching chat, so a plugin theme's chat colors yield too.
      '--chat-user-message': 'initial',
      '--chat-bold-foreground': 'initial',
      '--chat-muted-foreground': 'initial',
      '--chat-inline-code': 'initial',
      '--chat-inline-code-foreground': 'initial',
      '--chat-inline-code-border': 'initial',
      '--chat-code-block': 'initial',
      '--chat-selection': 'initial',
      '--chat-selection-foreground': 'initial',
      '--text-link': 'initial',
      '--chat-source-background': background,
      '--chat-source-foreground': foreground,
      '--chat-source-muted-foreground': `color-mix(in srgb, var(--chat-source-foreground) ${TERMINAL_CHAT_MUTED_MIX}%, var(--chat-canvas))`,
      // Why only here: under the Match Terminal app theme the root already carries a checked mix.
      '--chat-selection-mix': `${terminalChatSelectionMix(surface, mode)}%`,
      [CHAT_HINT_MIX_TOKEN]: `${terminalChatHintMix(surface, mode)}%`
    })
  }
  Object.assign(style, {
    '--chat-canvas-mix': '0%',
    '--chat-faint-mix': `${CHAT_FAINT_MIX[mode]}%`,
    '--chat-user-mix': light ? '4%' : '7%',
    '--chat-user-border-mix': light ? '7%' : '6%',
    '--chat-code-mix': light ? '2%' : '3.5%',
    '--chat-code-base': light ? 'var(--chat-canvas)' : 'transparent',
    '--chat-inline-code-mix': light ? '4%' : '6%',
    '--chat-inline-code-base': light ? 'var(--chat-canvas)' : 'transparent',
    '--chat-inline-code-border-mix': light ? '9%' : '8%',
    '--chat-composer-mix': light ? '0%' : '4%',
    '--chat-composer-base': light ? 'var(--chat-canvas)' : 'transparent',
    '--chat-composer-border-mix': light ? '11%' : '9%',
    '--question-card-border-mix': light ? '14%' : '16%',
    '--question-option-border-mix': light ? '16%' : '12%'
  })
}

type PaletteTheme = ReturnType<typeof resolveTerminalPalette>['theme']
const CHAT_HUES = ['red', 'green', 'yellow', 'blue', 'magenta', 'cyan'] as const

/**
 * The chat's colours come from the terminal theme's own palette, so they match the terminal and
 * follow any theme (native-chat-colors.css). The bright variants read better on a dark canvas;
 * a light theme's plain ones are already its darker, readable set.
 */
function applyChatPaletteHues(style: NativeChatAppearanceStyle, theme: PaletteTheme): void {
  if (!theme) {
    return
  }
  const dark = theme.background ? !isTerminalBackgroundLight(theme.background) : true
  for (const hue of CHAT_HUES) {
    const bright = `bright${hue[0]!.toUpperCase()}${hue.slice(1)}` as const
    const value = (dark ? (theme[bright] ?? theme[hue]) : (theme[hue] ?? theme[bright])) as
      | string
      | undefined
    if (value) {
      style[`--chat-hue-${hue}`] = value
    }
  }
  // Inline code's chip (native-chat-colors.css): in a dark theme the theme's background darkened,
  // below the chat's own surface, so the cyan words stand out (Paweł, 2026-11-15: "not distinct
  // enough ... background should be a bit darker", then 72% was "a bit too dark"); in a light one,
  // lifted toward the text colour.
  // Set only while the chat is in colour.
  if (theme.foreground && theme.background) {
    style['--chat-code-chip-surface'] = dark
      ? `color-mix(in oklab, ${theme.background} 86%, black)`
      : `color-mix(in oklab, ${theme.foreground} 8%, ${theme.background})`
    style['--chat-code-chip-border'] =
      `color-mix(in oklab, ${theme.foreground} ${dark ? 18 : 16}%, ${theme.background})`
  }
}

export function nativeChatAppearanceStyle(
  settings: NativeChatAppearanceStyleSettings | null | undefined,
  measuredColumnWidthPx?: number | null,
  systemPrefersDark = getSystemPrefersDark()
): NativeChatAppearanceStyle {
  const effectiveNativeChatAppearance = withWindowNativeChatFontSize(
    settings?.nativeChatAppearance,
    settings?.windowNativeChatFontSize
  )
  const appearance = resolveNativeChatAppearanceSettings(effectiveNativeChatAppearance)
  const { width, textColorLight, textColorDark, userBubbleColorLight, userBubbleColorDark } =
    appearance
  const { fontSize, codeFontSize, lineHeightPx, matching } = resolveNativeChatFontSizes(
    settings ? { ...settings, nativeChatAppearance: effectiveNativeChatAppearance } : settings
  )
  // Message text can scale up to 28px; labels, controls and spacing stay in the chat's 12–20 range.
  const uiFontSize = matching
    ? Math.max(12, Math.min(20, fontSize))
    : nativeChatUiFontSize(fontSize)
  const maxWidthPx = width === 'wide' ? 960 : width === 'full' ? Number.POSITIVE_INFINITY : 736
  const measuredWidth = nativeChatColumnWidthBucket(measuredColumnWidthPx)
  const columnWidthPx = Math.min(measuredWidth ?? (width === 'wide' ? 960 : 736), maxWidthPx)
  const proseLineHeightPx =
    appearance.lineHeight === DEFAULT_NATIVE_CHAT_LINE_HEIGHT
      ? lineHeightPx
      : Math.round(fontSize * appearance.lineHeight)
  const font = buildFontFamily(settings?.terminalFontFamily ?? '')
  // Keep Windows CJK glyphs in chat code/command output off SimSun (Song serif) without changing xterm's canvas stack (#58476).
  const codeFont = appendWindowsCodeFallbacksBeforeMonospace(
    matching ? font : resolveEditorFontStack(settings)
  )
  const style: NativeChatAppearanceStyle = {
    '--chat-font-size': `${fontSize}px`,
    '--chat-ui-font-size': `${uiFontSize}px`,
    '--chat-line-height': `${lineHeightPx}px`,
    '--chat-prose-line-height': `${proseLineHeightPx}px`,
    '--chat-code-font-size': `${codeFontSize}px`,
    '--chat-content-max-width': width === 'full' ? 'none' : width === 'wide' ? '60rem' : '46rem',
    // Inline code sits in a sentence, so it scales with the message text: at the default sizes it is
    // 12/14 of the words around it, and the code size setting moves it from there. Dividing by the
    // message size instead pinned it to the code size (Paweł, 2026-11-13: "backticked doesnt get
    // bigger with font size change").
    '--chat-inline-code-ratio': `${matching ? 1 : codeFontSize / DEFAULT_NATIVE_CHAT_FONT_SIZE}em`,
    '--chat-estimated-line-height':
      ((22 * fontSize) / DEFAULT_NATIVE_CHAT_FONT_SIZE) * (proseLineHeightPx / lineHeightPx),
    '--chat-estimated-chars-per-line': Math.max(
      1,
      Math.floor((((96 * columnWidthPx) / 736) * 14) / fontSize)
    ),
    '--chat-estimated-spacing-scale': uiFontSize / 14,
    '--chat-code-font-family': codeFont,
    // Read only over a theme background image (native-chat-appearance.css).
    '--chat-image-overlay-opacity': appearance.imageOverlayOpacity / 100,
    ...(appearance.fontFamily
      ? { '--chat-font-family': buildAppFontFamily(appearance.fontFamily) }
      : usesNativeChatSystemFont(settings)
        ? { '--chat-font-family': NATIVE_CHAT_SYSTEM_FONT_FAMILY }
        : {}),
    // Light text: words at 300, bold at 500, code at 400 so it stays crisp (native-chat-appearance.css).
    ...(nativeChatLightText(settings)
      ? { '--chat-text-weight': 300, '--chat-strong-weight': 500, '--chat-code-weight': 400 }
      : {}),
    ...(textColorLight ? { '--chat-text-color-light': textColorLight } : {}),
    ...(textColorDark ? { '--chat-text-color-dark': textColorDark } : {}),
    ...(userBubbleColorLight ? { '--chat-user-bubble-light': userBubbleColorLight } : {}),
    ...(userBubbleColorDark ? { '--chat-user-bubble-dark': userBubbleColorDark } : {})
  }
  let light = settings?.theme === 'light' || (settings?.theme === 'system' && !systemPrefersDark)
  const appMatchesTerminal =
    (light ? settings?.pluginAppThemeLight : settings?.pluginAppThemeDark) ===
    MATCH_TERMINAL_APP_THEME
  const paletteSettings = {
    theme: settings?.theme ?? 'dark',
    terminalThemeDark: settings?.terminalThemeDark ?? '',
    terminalThemeLight: settings?.terminalThemeLight ?? '',
    terminalUseSeparateLightTheme: settings?.terminalUseSeparateLightTheme ?? false,
    terminalCustomThemes: settings?.terminalCustomThemes,
    terminalPluginPalettes: settings?.terminalPluginPalettes,
    pluginSystemEnabled: settings?.pluginSystemEnabled,
    disabledPlugins: settings?.disabledPlugins,
    terminalColorOverrides: settings?.terminalColorOverrides,
    terminalColorOverridesLight: settings?.terminalColorOverridesLight
  }
  if (nativeChatColors(settings)) {
    applyChatPaletteHues(style, resolveTerminalPalette(paletteSettings, systemPrefersDark).theme)
  }
  if (matching || appMatchesTerminal) {
    const colors = resolveConfiguredTerminalColors(paletteSettings, systemPrefersDark)
    const readable = Boolean(colors.background && colors.foreground)
    const background = readable ? colors.background! : '#000000'
    const foreground = readable ? colors.foreground! : '#fafafa'
    // Why also for the app theme: Match Terminal can paint the mode the setting doesn't ask for;
    // an unreadable palette keeps the requested mode, as the app does.
    light = readable || matching ? isTerminalBackgroundLight(background) : light
    if (matching) {
      applyTerminalChatColors(style, { background, foreground, light, font, appMatchesTerminal })
    }
  }
  const bodyMix = matching ? 100 : nativeChatContrastMix(appearance.contrast, light)
  style['--chat-foreground-mix'] = `${bodyMix}%`
  // The lift hover, in-progress and the user bubble brighten to; chat bold text stays body-colored.
  style['--chat-strong-mix'] = `${Math.min(100, bodyMix + 10)}%`
  return style
}

export function useNativeChatAppearanceStyle(
  settings: NativeChatAppearanceStyleSettings | null | undefined,
  measuredColumnWidthPx?: number | null
): NativeChatAppearanceStyle {
  const selectInputs = useShallow(selectNativeChatAppearanceSettings)
  const inputs = selectInputs(settings)
  const systemPrefersDark = useSystemPrefersDark()
  const measuredWidth = nativeChatColumnWidthBucket(measuredColumnWidthPx)
  return useMemo(
    () => nativeChatAppearanceStyle(inputs, measuredWidth, systemPrefersDark),
    [inputs, measuredWidth, systemPrefersDark]
  )
}
